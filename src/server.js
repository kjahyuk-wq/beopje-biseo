/**
 * 웹 화면 — npm start → http://localhost:3000
 *
 *   GET  /                      화면 (public/)
 *   GET  /api/status            AI 모델·법제처 연결·담당자 정보
 *   GET  /api/ordinances?q=     우리 기관 조례·규칙 검색 (시·도면 본청+소속 시·군·구)
 *   GET  /api/sigungu?sido=경기  시·도 소속 시·군·구 목록 (설정 탭)
 *   GET  /api/ordinance/:mst     조례 본문 (조·항·호·목, 부칙, 별표 목록) — 조례 개정 탭의 “조문 보기”
 *   GET  /api/ordinance/:mst/annex/:i  별표·별지 한 건 (한글 첨부를 받아 문단·표로)
 *   GET  /api/ordinance/:mst/upstream  상위법 확인 (인용 법령이 조례 뒤에 바뀌었는지)
 *   GET  /api/admin             기관 설정 보기 (누구나) · POST /api/admin/* 고치기 (관리자 암호 — src/admin.js)
 *   POST /api/delegate-kit      조례 만들기 도우미 { law, at?, on? } → 맡긴 일·다른 지자체·초안·점검과 네 칸 화면 조각 (AI 쓰지 않음, 단추를 눌렀을 때만)
 *   POST /api/jobs              작업 시작 { type: review|amend|enact|delegation|checkup|fix, params, files: [{ path, data(base64) }] }
 *                               — 같은 요청이 진행 중이면 그 작업 번호를 돌려준다 ({ id, same: true })
 *   GET  /api/jobs              작업 기록 (out/jobs/<id>/job.json — 서버를 다시 켜도 남음, 이 PC 안에만)
 *   GET  /api/jobs/:id          진행 상황·결과
 *   DELETE /api/jobs/:id        기록과 결과 파일 지우기
 *   GET  /jobs/:id/<파일>        결과 파일 (보고서·한글)
 *
 *   의견·해제 (src/opinions.js) — 건강검진 항목에 담당자가 의견을 내고 총괄이 ‘검토 완료(해당 없음)’로 해제·반려
 *   GET  /api/opinions[?item=]   의견·결정이 있었던 항목과 지금 상태 (누구나)
 *   POST /api/opinions           의견 한 건 { item, reason, text, dept? } (누구나 — 본문 4KB, 같은 접속지 1분 10건·하루 100건)
 *   POST /api/opinions/decide    { item, action: approve|reject|undo, why } (관리자 암호로 연 사람만 — 이름이 이력에 남는다)
 *   GET  /api/opinions/log[.csv] 이력 (누구나, ?kind= 로 거르기). 고치거나 지우는 주소는 없다
 *
 *   POST /api/ai/test           내 AI 키 연결 확인 (요청 머리 x-ai-key 등 — 짧은 요청 하나, 키는 저장하지 않음. BYOK=off면 받지 않음)
 *
 * 서버의 API 키는 서버(.env)에만 있고 브라우저로 보내지 않는다. 서버 AI를 끈 서버(AI_MODE=off)에서는 쓰는 사람이 자기 키를
 * 작업을 시작할 때 요청 머리로 보낸다 — 그 작업이 도는 동안 메모리에만 두고 파일·기록·응답에 적지 않는다 (src/llm/personal.js). 기본은 이 PC에서만 접속(127.0.0.1) — HOST=0.0.0.0이면 내부망 공유.
 */
import { verdict } from './report/html.js';
import { h as escHtml } from './report/style.js';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { exec } from 'node:child_process';
import { AsyncResource } from 'node:async_hooks';
import { ROOT, loadEnv, kstToday, writeWhole } from './config.js';
import { keepDays, keepSince, keepTicked, expiries, pruneJobs, pruneOrphans, pruneAnswers } from './keep.js';
import { llmCacheDir } from './llm/cache.js';
import { otpEnabled, accessLogOn, shouldLog, writeAccess, pruneAccess, requestAllowed, clientIp, weakAdminKey } from './security.js';
import { llmFromEnv, llmFrom } from './llm/index.js';
import { searchOrgDirectives } from './law/elis.js';
import { withEveryday } from './law/everyday.js';
import { dotDate, lawOc, snapshotInfo, lawFallback, trackFallback, searchOwnOrdinances, listSigungu, getOrdinance, getAnnex, REGIONS, trackDataRange, warmSnapshot } from './law/api.js';
import { structureOrdinance } from './ordinance/structure.js';
import { getHome, resolveHome } from './home.js';
import { readWatch, buildWatch, checkupDayOf } from './law-watch.js';
import { readPre, buildPre } from './prewatch.js';
import { loadAuthor, opinionRecord, rewriteOpinions } from './opinion/index.js';
import { runReview } from './pipeline/review.js';
import { aiModeLine } from './llm/replay.js';
import { jobNeedsAi } from '../public/needs-ai.js';
import { runAmend } from './amend-cli.js';
import { toEdit } from './ordinance/draft.js';
import { revertRequest } from './ordinance/place-check.js';
import { runEnact } from './enact-cli.js';
import { runDraftCheck } from './enact/inspect.js';
import { runSelfCheckAll } from './enact/selfcheck-all.js';
import { ITEMS as SELF_ITEMS } from './enact/selfcheck.js';
import { runDelegation } from './delegation/index.js';
import { runCheckup, placeKey } from './checkup/index.js';
import { selfRefCount } from './checkup/selfref.js';
import { termCount } from './checkup/terms.js';
import { renderCheckupReport, renderFixReport } from './report/checkup-html.js';
import { deptSheetXlsx } from './checkup/dept-sheet.js';
import { refreshMandatory, loadMandatory, mandatoryView, placeOfHome } from './law/mandatory.js';
import { refreshNotices, loadNotices, queryNotices, noticePlaces, noticesRss, noticesIcs, noticeMatcher } from './law/notices.js';
import { loadDepts, parseDeptSheet, saveDepts, clearDepts, withDepts, replyOf, replyCount } from './checkup/dept-map.js';
import { fixPlaces } from './checkup/fix.js';
import { runFixInWorker } from './checkup/fix-worker.js';
import { buildStats, batchResult, localCoverage, snapshotSigungu } from './checkup/stats.js';
import { saveHistory, backfillHistory, freshMarks, weeklyChanges } from './checkup/history.js';
import { ALL_REGIONS, defaultRegions } from './enact/reference.js';
import { orgSettings, orgSetting, singleOrg, saveSettings, saveOrg, setOrgKey, keyedOrgs, canEditOrg, adminEnabled, login, logout, adminOf, adminPeek, checkBasics, BASICS, checkProcedure, checkLlm, checkHours, llmPublic, usage, DEFAULT_HOURS } from './admin.js';
import { runWithContext, currentContext, runWithAi, currentAi, runAsExample } from './context.js';
import { aiOffBy, byokOff, byokBases, readPersonalAi, personalProvider, testAi, redactor, plainAiError, DEFAULT_MODEL } from './llm/personal.js';
import { runCheckupInWorker } from './checkup/worker.js';
import { loadOrgProcedure, defaultOrgProcedure } from './procedure/org-rules.js';
import { shownSteps } from './procedure/index.js';
import { validNoticeDate } from './notice/index.js';
import { pointsWithout } from './ordinance/place-check.js';
import { upstreamCheck } from './upstream/index.js';
import { jobFingerprint, sameRunningJob } from './job-key.js';
import { REASONS, KIND_LABEL, LIMITS, itemsOf, rateOk, submitOpinion, decide, syncRevive, overlayFor, listFor, logRows, toCsv } from './opinions.js';
import { injectOpinions } from './report/opinion-overlay.js';
import { checkupItems, bucketCounts } from './report/checkup-items.js';
import { delegateKit, kitView, runDelegateKit } from './delegate/index.js';
import { kitHtml } from './report/delegate-html.js';

loadEnv();
const PORT = +(process.env.PORT || 3000);
// 윈도우 cmd의 `set HOST=0.0.0.0 && npm start`는 값 끝에 빈칸이 붙는다 — 떼고 쓴다
const HOST = (process.env.HOST || '').trim() || '127.0.0.1';
const PUBLIC = path.join(ROOT, 'public');
// 요청과 다르게 잡은 곳의 근거(법제처 책자 쪽까지 확인한 것만) — src/ordinance/place-check.js
const DRAFTING_BASIS = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'drafting-basis.json'), 'utf8')); } catch { return {}; } })();
// 수정 지시 한 줄 이름 — 화면의 ‘뺄 지시’ 목록과 요청 기록에
const EDIT_KIND = { replace: '문구 수정', rewrite: '전부 고쳐 씀', insert: '신설', delete: '삭제', title: '제목 수정', name: '제명 수정', form_replace: '문구 수정', form_insert: '신설' };
// 별표 행·열, 서식 고칠 곳도 — 같은 글자 바꾸기가 두 행에 있으면 둘이 똑같이 보였다(전반검토3 Codex 6)
const editLabel = (e) => `${e.target ?? ''}${[e.row && `${e.row}란`, e.col && `${e.col}열`, e.where].filter(Boolean).map((x) => ` ${clipText(x, 20)}`).join('')} ${EDIT_KIND[e.type] ?? (String(e.type).startsWith('annex') ? '별표 수정' : e.type)}${e.find ? ` “${clipText(e.find)}”${e.replace != null ? ` → “${clipText(e.replace)}”` : ''}` : ''}`.trim();
const clipText = (s, n = 24) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n)}…` : t; };
// 작업 폴더 — 자동 시험은 JOBS_DIR로 임시 폴더를 준다(저장소 out/jobs에 시험 작업을 남기지 않게)
const JOBS = process.env.JOBS_DIR ? path.resolve(process.env.JOBS_DIR) : path.join(ROOT, 'out', 'jobs');
const MAX_BODY = 60 * 1024 * 1024;
const MAX_RUNNING = 3;
const jobs = new Map();
// 파일 이름에 쓰는 글자만 (기관 이름 등이 경로를 벗어나지 않게)
const fileSafe = (s) => String(s).replace(/[\\/:*?"<>|.]+/g, '').trim().replace(/\s+/g, '_') || '결과';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.hwpx': 'application/hwp+zip', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.pdf': 'application/pdf', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

// 글(HTMLㆍJSㆍCSSㆍJSON)은 압축해 보낸다 — 첫 화면 376KB를 날것으로 보내 내부망ㆍ원격에서 느렸다(2026. 12. 23.). 이미 압축된 한글ㆍ엑셀ㆍ그림은 그대로
const GZIP_TYPE = /^(?:text\/|application\/json|image\/svg)/;
const takesGzip = (req) => /(?:^|,)\s*gzip\s*(?:;\s*q=(?!0(?:\.0*)?\s*(?:,|$))[\d.]+\s*)?(?:,|$)/i.test(String(req?.headers?.['accept-encoding'] ?? ''));
function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
  if (GZIP_TYPE.test(type) && takesGzip(res.req)) {
    const raw = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body) ?? '');
    body = raw;
    // 큰 보고서(수십 MB)는 뒤에서 압축한다 — 누르는 동안 다른 요청이 멈추지 않게
    if (raw.length > 2e6) { zlib.gzip(raw, { level: 5 }, (e, z) => finishSend(res, status, e ? raw : z, type, e ? extra : { ...extra, 'content-encoding': 'gzip', vary: 'accept-encoding' })); return; }
    if (raw.length > 1400) { body = zlib.gzipSync(raw, { level: 5 }); extra = { ...extra, 'content-encoding': 'gzip', vary: 'accept-encoding' }; }
  }
  finishSend(res, status, body, type, extra);
}
function finishSend(res, status, body, type, extra) {
  if (res.destroyed) return;
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...SAFE_HEAD, ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req, limit = MAX_BODY) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    // 너무 크면 더 쌓지 않고 끝까지 흘려보낸 뒤 오류로 답한다 (연결을 끊으면 화면이 “진행 중”에 멈춘다)
    req.on('data', (c) => { size += c.length; if (size <= limit) chunks.push(c); });
    req.on('end', () => {
      if (size > limit) return reject(new Error(limit === MAX_BODY ? '올린 파일이 너무 큽니다 (모두 합쳐 60MB 이하)' : '요청이 너무 큽니다'));
      let body = null;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { /* 아래에서 */ }
      if (!body || typeof body !== 'object') return reject(new Error('요청 형식 오류')); // null·숫자·글자 하나만 온 것도
      resolve(body);
    });
    req.on('error', reject);
  });
}
/**
 * 큰 파일이 든 작업 요청은 본문을 받기 전에 자리를 본다 — 도는 작업과 받는 중인 큰 요청을 합쳐 MAX_RUNNING까지.
 * 자리가 없으면 본문을 쌓지 않고 흘려보낸 뒤 알린다(메모리를 쓰지 않게). 작은 요청은 지금처럼 createJob에서 센다
 */
const BIG_BODY = 1024 * 1024;
let receiving = 0;
async function readJobBody(req) {
  const len = Number(req.headers['content-length']);
  if (Number.isFinite(len) && len <= BIG_BODY) return readBody(req);
  const running = [...jobs.values()].filter((j) => j.status === 'running').length;
  if (running + receiving >= MAX_RUNNING) {
    await readBody(req, 0).catch(() => {});
    throw new Error('진행 중이거나 파일을 받는 작업이 많습니다. 하나가 끝난 뒤 다시 시작해 주세요.');
  }
  receiving++;
  try { return await readBody(req); } finally { receiving--; }
}
/** 알림판이 뒤에서 하는 계산은 한꺼번에 2개까지 — 여러 기관이 함께 열어도 PC와 법제처 조회가 몰리지 않게 */
const BACK_MAX = 2, backQueue = [];
let backBusy = 0;
function backJob(fn) {
  return new Promise((resolve, reject) => {
    const run = AsyncResource.bind(() => { // 줄을 섰다 돌아도 처음 부른 요청의 기관 설정으로
      backBusy++;
      Promise.resolve().then(fn).then(resolve, reject).finally(() => { backBusy--; backQueue.shift()?.(); });
    });
    if (backBusy < BACK_MAX) run(); else backQueue.push(run);
  });
}
/** base 안의 경로만 허용 */
function inside(base, rel) {
  const p = path.resolve(base, rel.replace(/^[/\\]+/, ''));
  return p.startsWith(path.resolve(base) + path.sep) || p === path.resolve(base) ? p : null;
}
/**
 * 결과 보고서(HTML)는 이 화면과 떨어진 출처로 연다 — 새 창으로 열어도 보고서 안 스크립트가 이 화면의 저장소(localStorage의 내 AI 키·기관 설정)를
 * 읽거나 이 서버에 내 이름으로 요청하지 못한다. 화면 안 틀(index.html의 iframe sandbox)과 같은 허용 범위:
 * 스크립트(줄 고르기·찾기·메모)·새 창 링크(법제처 원문)·내려받기(한글 파일).
 */
const REPORT_SANDBOX = { 'content-security-policy': 'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads' };
/**
 * 화면(public)의 보안 머리말 — 이 서버의 파일만 불러오고, 다른 곳으로 보내지 못하게 한다(2026. 12. 24.)
 * style만 'unsafe-inline': 화면 글과 매뉴얼 그림의 번호 자리가 style 속성을 쓴다. 스크립트는 파일로만(인라인 금지)
 * 만든 보고서는 스크립트가 파일 안에 들어 있어 이것 대신 위의 REPORT_SANDBOX(떨어진 출처)를 쓴다
 */
const APP_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'";
// 모든 응답에 — 형식 추측 금지, 다른 사이트 틀 금지, 바깥 링크(법제처 등)를 누를 때 이 서버의 주소를 알리지 않음
const SAFE_HEAD = { 'x-content-type-options': 'nosniff', 'x-frame-options': 'SAMEORIGIN', 'referrer-policy': 'no-referrer' };
const SANDBOXED_EXT = new Set(['.html', '.htm', '.svg', '.xml', '.xhtml']);
function serveFile(res, file, { download = false, sandbox = false } = {}) {
  if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, { error: '없는 파일' });
  const ext = path.extname(file).toLowerCase();
  const extra = download || ext === '.hwpx' ? { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(file))}` } : {};
  // 브라우저가 문서로 여는 형식만(HTML·SVG) — PDF·한글 파일은 그대로
  if (sandbox && SANDBOXED_EXT.has(ext)) Object.assign(extra, REPORT_SANDBOX);
  send(res, 200, fs.readFileSync(file), TYPES[ext] ?? 'application/octet-stream', extra);
}

/**
 * 화면 파일(public) — 압축한 것을 메모리에 두고, 브라우저가 가진 것과 같으면 304로 답한다.
 * no-cache는 ‘쓰기 전에 꼭 물어보라’는 뜻이라 새 판을 올리면 바로 새 파일을 받는다. 보고서ㆍ결과 파일은 예전처럼 저장하지 않는다(no-store)
 */
const publicCache = new Map();
function servePublic(req, res, file) {
  const st = file && fs.statSync(file, { throwIfNoEntry: false });
  if (!st?.isFile()) return send(res, 404, { error: '없는 파일' });
  let c = publicCache.get(file);
  if (!c || c.mtimeMs !== st.mtimeMs || c.size !== st.size) {
    const raw = fs.readFileSync(file), type = TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
    c = { mtimeMs: st.mtimeMs, size: st.size, raw, type, gz: GZIP_TYPE.test(type) && raw.length > 1400 ? zlib.gzipSync(raw, { level: 9 }) : null, etag: `W/"${crypto.createHash('sha1').update(raw).digest('hex').slice(0, 20)}"` };
    publicCache.set(file, c);
  }
  const head = { 'content-type': c.type, 'cache-control': 'no-cache', etag: c.etag, vary: 'accept-encoding', ...SAFE_HEAD, ...(SANDBOXED_EXT.has(path.extname(file).toLowerCase()) ? { 'content-security-policy': APP_CSP } : {}) };
  if (String(req.headers['if-none-match'] ?? '').split(',').some((x) => x.trim() === c.etag)) { res.writeHead(304, head); return res.end(); }
  const gz = c.gz && takesGzip(req);
  res.writeHead(200, gz ? { ...head, 'content-encoding': 'gzip' } : head);
  res.end(gz ? c.gz : c.raw);
}

function status() {
  let llm = null, llmError = null;
  try { const l = llmFromEnv(); if (l) llm = { provider: l.name, model: l.model }; } catch (e) { llmError = e.message; }
  const a = loadAuthor();
  const home = getHome();
  return {
    llm, llmError,
    // 서버 AI 끄기('env'|'setting'|null)와 내 AI 키에 쓸 수 있는 것 — 화면이 AI 단추를 끄고 ‘내 키 연결하기’를 보인다
    aiOff: aiOffBy(), replayOnly: !!process.env.LLM_REPLAY, byok: { off: byokOff(), defaultModel: DEFAULT_MODEL, bases: byokOff() ? [] : byokBases() },
    lawOc: !!lawOc(), lawSnapshot: snapshotInfo(), lawFallback: lawOc() ? lawFallback() : null, author: a.missing ? null : a,
    orgFixed: !!home.fixed,
    home: { org: home.org, level: home.level, sidoKey: home.sidoKey, sigungu: home.sigungu, local: home.local, note: home.note ?? null, invalid: home.invalid ?? null },
    sidos: ALL_REGIONS.map((k) => ({ key: k, name: REGIONS[k].name })),
    regions: defaultRegions(home),
    operator: operatorOf(home.org),
  };
}
/** 화면 맨 아래 한 줄: 운영 기관·책임 부서·문의처(관리자 화면 ‘기관 기본값’) — 다 비었으면 null(줄을 숨김) */
function operatorOf(org) {
  const o = orgSetting(org);
  const v = { org: o.operator ?? null, dept: o.operatorDept ?? null, contact: o.contact ?? null };
  return v.org || v.dept || v.contact ? v : null;
}

/* ── 작업 ─────────────────────────────────────────── */

// 결과 화면의 의견 고르기 — 법안마다 의견 한 줄씩(번호는 opinions.json의 차례)
const opinionList = (list, drop = new Set()) => list.map((b, i) => ({ title: b.name ?? b.title, rows: b.rows.map((r, k) => ({ id: `${i}-${k}`, ...(drop.has(`${i}-${k}`) ? { off: true } : {}), label: String(r.label ?? '').trim() || clip(r.provision ?? '', 40), what: clip(r.revision ?? '', 90), why: clip(r.reason ?? '', 160) })) }));
function listOutputs(dir, id) {
  const out = [];
  const walk = (d) => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p); else out.push(p); } };
  if (fs.existsSync(dir)) walk(dir);
  return out.map((p) => ({ name: path.basename(p), url: `/jobs/${id}/${path.relative(dir, p).split(path.sep).map(encodeURIComponent).join('/')}`, kind: path.extname(p).slice(1), group: path.relative(dir, p).split(path.sep)[0] }));
}

// 꼴만 보던 것을 실제 있는 날짜까지 — “2026-13-45”가 들어오면 입법예고문 기간에 NaN이 찍히던 것 (시연 점검 2026. 11. 21., 명령줄과 같은 검사)
const validDate = (s) => validNoticeDate(s);
const hwpxFile = (p, url) => ({ name: path.basename(p), url: url(p), kind: 'hwpx' });
// 의회 소관이면 보고서와 같은 의회 절차 (procedure/index.js shownSteps)
/** 훈령·예규 발령 절차(화면 ‘이후 절차’) — 입법예고·심의회 없음. 단계는 우리 판단, 보고서 ‘발령 절차 안내’와 같음 */
const RULE_STEPS = [{ title: '기관 훈령·예규 관리 규정 확인(법무 부서 검토·협의)', need: 'must' }, { title: '개정규정안 결재 뒤 발령', need: 'must' }, { title: '자치법규정보시스템 등록·내부 공지', need: 'must' }];
const stepsBrief = (pr, notice) => shownSteps(pr, notice?.council).map((s) => ({ title: s.title, need: s.need }));

/* 기록 — 작업마다 out/jobs/<id>/job.json. 서버를 다시 켜도 목록이 남는다 (이 PC 안에만) */
// ai: 이 작업이 AI를 무엇으로 썼나 — 'mine'(내 키) · 'server'(서버 키) · 'saved'(저장된 AI 답) · null(AI 안 씀). 키 글자는 어디에도 적지 않는다
const META = ['id', 'type', 'title', 'org', 'owner', 'status', 'log', 'result', 'error', 'started', 'finished', 'ai'];
function saveJob(job) {
  try { writeWhole(path.join(job.dir, 'job.json'), JSON.stringify(Object.fromEntries(META.map((k) => [k, job[k]])))); } catch { /* 기록 실패는 작업에 영향 없음 */ }
}
function loadJobs() {
  if (!fs.existsSync(JOBS)) return;
  for (const id of fs.readdirSync(JOBS)) {
    const f = path.join(JOBS, id, 'job.json');
    if (!/^[a-f0-9]+$/.test(id) || !fs.existsSync(f)) continue;
    try {
      const j = JSON.parse(fs.readFileSync(f, 'utf8'));
      const cut = j.status === 'running';
      jobs.set(id, { ...j, dir: path.join(JOBS, id), status: cut ? 'error' : j.status, error: cut ? '서버가 꺼져 중단됨' : j.error, ...(cut ? { finished: j.finished ?? fs.statSync(f).mtimeMs } : {}) }); // 중단된 작업의 걸린 시간이 볼 때마다 늘지 않게 마지막 기록 때를 끝으로
    } catch { /* 깨진 기록은 건너뜀 */ }
  }
}

async function runJob(job, params, inputDir, { noLlm = false, scrub = (m) => m } = {}) {
  const outDir = path.join(job.dir, 'output');
  const log = (m) => { job.log.push({ t: Date.now(), m: scrub(m) }); };
  // 진행 막대용 — 어느 단계의 몇 번째인지(건강검진·자가진단처럼 오래 걸리는 작업만 알린다). 저장하지 않고 도는 동안만 화면에 준다
  const progressOf = (kind) => (stage, done = 0, total = 0, part = null) => { job.progress = { kind, stage, done, total, ...(part ? { part } : {}) }; };
  const url = (p) => `/jobs/${job.id}/${path.relative(outDir, p).split(path.sep).map(encodeURIComponent).join('/')}`;
  if (job.type === 'review' && params.base) {
    // 고른 의견으로 다시 만들기 — 앞 작업이 남긴 의견(opinions.json)으로 서식만 다시 채운다(AI 안 부름). 앞 작업은 그대로 남는다
    const from = jobs.get(String(params.base));
    const list = JSON.parse(fs.readFileSync(path.join(from.dir, 'opinions.json'), 'utf8'));
    const drop = new Set((Array.isArray(params.drop) ? params.drop : []).map(String).filter((x) => /^\d+-\d+$/.test(x)));
    // 서식 파일을 이 작업 폴더로 옮겨 적는다 — 앞 작업을 지워도 또 다시 만들 수 있게
    for (const b of list) { const to = inside(inputDir, b.form), src = inside(path.join(from.dir, 'input'), b.form); if (!to || !src) throw new Error('검토의견 서식을 찾지 못했습니다'); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(src, to); }
    const made = rewriteOpinions(list, inputDir, path.join(outDir, 'opinions'), { drop });
    const files = made.filter(Boolean);
    const gone = list.flatMap((b, i) => b.rows.filter((_, k) => drop.has(`${i}-${k}`)).map((r) => (list.length > 1 ? `${b.name ?? b.title} ` : '') + (String(r.label ?? '').trim() || clip(r.provision ?? '', 40))));
    const kept = list.reduce((n, b) => n + b.rows.length, 0) - gone.length;
    // 의견은 모두 남긴다 — 뺀 것도 다음에 다시 넣을 수 있게
    writeWhole(path.join(job.dir, 'opinions.json'), JSON.stringify(list));
    log(`의견 ${kept}건으로 검토의견서 ${files.length}개를 다시 만들었습니다${gone.length ? ` (뺀 의견: ${gone.join(', ')})` : ''}`);
    // 보고서와 나머지 파일은 옮겨 적고 주소를 이 작업으로 — 앞 작업을 지워도 열린다
    const old = from.result ?? {}, fromOut = path.join(from.dir, 'output');
    const here = (u) => String(u ?? '').replaceAll(`/jobs/${from.id}/`, `/jobs/${job.id}/`);
    if (fs.existsSync(fromOut)) fs.cpSync(fromOut, outDir, { recursive: true, filter: (p) => p !== path.join(fromOut, 'opinions') });
    // 처음 보고서는 따로 둔다 — 몇 번을 다시 만들어도 처음 것에서 고친다
    const base = [path.join(from.dir, 'report.base.html'), path.join(fromOut, 'report.html')].find((f) => fs.existsSync(f));
    if (base) {
      let page = here(fs.readFileSync(base, 'utf8'));
      fs.writeFileSync(path.join(job.dir, 'report.base.html'), page);
      list.forEach((b, i) => {
        if (!b.out) return;
        const was = escHtml(url(path.join(outDir, 'opinions', b.out)));
        const link = `<a href="${was}" download>${escHtml(b.out)}</a>`;
        page = page.replaceAll(link, () => (made[i] ? `<a data-op href="${escHtml(url(made[i]))}" download>${escHtml(path.basename(made[i]))}</a>` : '의견을 모두 빼 만들지 않음'));
      });
      const say = `담당자가 고른 의견 ${kept}건으로 회신 파일을 다시 만들었습니다(${kstToday().replace(/^(\d+)-0?(\d+)-0?(\d+).*$/, '$1. $2. $3.')}).${gone.length ? ` 뺀 의견 ${gone.length}건: ${gone.join(', ')}. 아래 목록에는 뺀 의견도 남아 있습니다.` : ''}`;
      page = page.replace(page.includes('<main') ? /<main\b[^>]*>/ : /<body\b[^>]*>/, (m) => `${m}<p style="margin:12px 0;padding:10px 14px;border:1px solid #bfd0ec;background:#edf3fc">${escHtml(say)}</p>`);
      fs.writeFileSync(path.join(outDir, 'report.html'), page);
    }
    const bills = (old.bills ?? []).map((b, n) => {
      const i = list.findIndex((x) => x.n === n);
      if (i < 0) return b;
      const left = list[i].rows.filter((_, k) => !drop.has(`${i}-${k}`)).length;
      return { ...b, verdict: left ? `회신 필요 ${left}건` : '의견을 모두 뺌' };
    });
    job.title = `${String(from.title).replace(/ \(다시 만듦\)$/, '')} (다시 만듦)`;
    job.result = { report: base ? here(old.report) : null, files: [...files.map((f) => hwpxFile(f, url)), ...(old.files ?? []).filter((f) => !/^\[검토의견\]/.test(f.name)).map((f) => ({ ...f, url: here(f.url) }))], bills, opinions: opinionList(list, drop) };
  } else if (job.type === 'review') {
    const results = await runReview({
      target: inputDir, impact: params.impact === false ? null : (params.scope ?? 'all'), amend: !!params.amend,
      opinionDir: params.opinion === false ? null : path.join(outDir, 'opinions'), amendDir: path.join(outDir, 'amend'),
      htmlOut: path.join(outDir, 'report.html'), fileUrl: url, screen: true, log, useLlm: !noLlm,
    });
    // 읽은 의안이 없으면 ‘완료 · 법안 0건’이 아니라 실패로 — 읽지 못한 까닭을 함께(30차)
    if (!results.length) {
      const bad = job.log.map((x) => x.m).filter((m) => m.startsWith('✗ ')).map((m) => m.slice(2));
      throw new Error(`올린 파일에서 의안원문을 찾지 못했습니다 — 신·구조문대비표가 있는 부처 의안원문 한글 파일(.hwpx·.hwp)을 올리세요${bad.length ? ` (${clip(bad.join(' / '), 160)})` : ''}`);
    }
    const kept = opinionRecord(results, inputDir);
    if (kept.length) writeWhole(path.join(job.dir, 'opinions.json'), JSON.stringify(kept));
    const fails = (r) => [r.impact?.error && `영향 조례 찾기 — ${r.impact.error}`, (r.opinion?.ai?.error ?? r.opinion?.error) && `의견 초안 — ${r.opinion.ai?.error ?? r.opinion.error}`].filter(Boolean);
    job.result = {
      report: `/jobs/${job.id}/report.html`,
      files: listOutputs(outDir, job.id).filter((f) => f.kind === 'hwpx' || (f.group === 'amend' && f.kind === 'html')),
      bills: results.map((r) => ({ title: r.bill.title ?? r.file, verdict: r.opinion?.rows?.length ? `회신 필요 ${r.opinion.rows.length}건` : r.bill.meta?.promulgated ? '공포됨' : fails(r).length ? '확인 필요 — 일부 단계 실패' : r.check.summary.mode === 'guideline' ? '대조 안 함 (개정문 없는 지침·행정규칙형)' : verdict(r).key === 'check' ? '회신 여부 확인' : '의견 없음', ordinances: r.impact?.ordinances?.length ?? 0, fail: fails(r) })),
      ...(kept.length ? { opinions: opinionList(kept) } : {}),
    };
    if (results.length) job.title = `의견조회 ${results[0].bill.title ?? results[0].bill.lawName ?? results[0].file}${results.length > 1 ? ` 외 ${results.length - 1}건` : ''}`;
  } else if (job.type === 'amend') {
    const billFile = params.billFile ? inside(inputDir, params.billFile) : null;
    // 이어서 고치기 — 앞서 만든 개정안의 수정 지시(edits.json)를 두고 이번 요청만 더한다(작업을 만들 때 내 것인지 확인함)
    const baseJob = params.base ? jobs.get(String(params.base)) : null;
    let base = baseJob ? JSON.parse(fs.readFileSync(path.join(baseJob.dir, 'edits.json'), 'utf8')) : null;
    // 뺄 지시(화면에서 고른 번호) — 앞선 지시에서 먼저 뺀다
    const drop = new Set((Array.isArray(params.drop) ? params.drop : []).filter((x) => /^\d+$/.test(String(x))).map(Number));
    const dropped = base ? base.edits.filter((_, i) => drop.has(i)) : [];
    if (base && drop.size) base = { ...base, edits: base.edits.filter((_, i) => !drop.has(i)) };
    if (dropped.length) log(`이어서 고치기: 앞선 지시 ${dropped.length}건을 뺐습니다`);
    if (base && !base.edits.length && !params.intent?.trim()) throw new Error('지시를 모두 빼면 개정안이 남지 않습니다. 남길 지시를 하나 이상 두거나, 새로 고칠 것을 적어 주세요.');
    // 빼기만 하면 AI를 부르지 않는다 — 남은 지시로 다시 만든다
    const onlyDrop = base && !params.intent?.trim();
    const edits = onlyDrop ? { edits: base.edits, summary: base.summary, reason: base.reason, addenda: base.addenda, mainPoints: pointsWithout(base.mainPoints, base.edits, dropped) } : params.edits ?? null;
    const { st, draft, pkg } = await runAmend({ dropped, query: params.ordinance, intent: onlyDrop ? '' : params.intent ?? '', billPath: billFile, upstream: params.upstream ? String(params.upstream).slice(0, 120) : null, edits, ...(onlyDrop ? { editsFrom: '이어서 고치기(지시 빼기)' } : { base }), outDir, noticeDate: validDate(params.noticeDate) ?? validDate(base?.noticeDate), log });
    // 요청 기록 — 요청마다 무엇이 바뀌었는지 한 줄
    const mi = draft.mergeInfo;
    const note = onlyDrop ? `${dropped.length}건 뺌 · 남은 지시 ${draft.edits.length}건`
      : base ? `${mi?.fresh ?? 0}건 더하거나 바꿈${mi?.replaced ? `(앞선 지시 ${mi.replaced}건 바뀜)` : ''}${dropped.length ? ` · ${dropped.length}건 뺌` : ''} · 앞선 ${mi?.kept ?? 0}건 그대로`
      : `수정 지시 ${draft.edits?.length ?? 0}건 만듦`;
    const asked = onlyDrop ? `지시 빼기: ${dropped.map(editLabel).join(', ')}` : params.upstream ? `「${clip(params.upstream, 40)}」 개정 반영` : clip(params.intent ?? '', 300) || (params.edits ? '수정 지시 파일' : '');
    const history = [...(base?.history ?? []), { asked, note }];
    // 다음에 이어서 고칠 수 있게 이번 수정 지시를 남긴다
    if (pkg) writeWhole(path.join(job.dir, 'edits.json'), JSON.stringify({ ordinance: params.ordinance, edits: draft.edits.map(toEdit), reason: draft.reason ?? '', summary: draft.summary ?? '', addenda: draft.addenda ?? [], mainPoints: draft.mainPoints ?? [], history, noticeDate: validDate(params.noticeDate) ?? validDate(base?.noticeDate) ?? null }));
    const deviations = (draft.deviations ?? []).map((d) => ({ ...d, basis: DRAFTING_BASIS[d.rule] ?? null, revert: revertRequest(d) }));
    // 같은 조례를 두 번 고쳐도 구분되게 — 요청 앞부분(상위법 반영이면 그 법)을 붙인다
    const what = params.upstream ? `「${clip(params.upstream, 30)}」 개정 반영` : clip(params.intent || draft?.summary || '');
    job.title = `${st.name} 개정${base ? ' 이어서' : ''}${what ? ` — ${what}` : ''}`;
    job.result = pkg
      ? { canContinue: true, history, deviations, editList: draft.edits.map(editLabel), report: url(pkg.files.html), files: [hwpxFile(pkg.files.hwpx, url), ...(pkg.noNotice ? [] : [hwpxFile(pkg.files.notice, url)])], warnings: pkg.warnings, summary: draft.summary, procedure: pkg.noNotice ? RULE_STEPS : stepsBrief(pkg.procedure, pkg.notice), rejected: draft.rejected.map((r) => `${r.edit.type} ${r.edit.target}: ${r.message}`), related: pkg.xrefCount ?? 0 }
      : { summary: draft.summary, noChange: true, rejected: draft.rejected.map((r) => `${r.edit.type} ${r.edit.target}: ${r.message}`) };
  } else if (job.type === 'enact' && params.selfcheckAll) {
    // 필수 위임조례 자가진단을 우리 기관 지금 자치법규 전체에 — 후보 목록 (enact/selfcheck-all.js)
    const { result: r, file } = await runSelfCheckAll({ outDir, log, progress: progressOf('selfcheck') });
    job.title = `${r.org} 위임조례 자가진단(조례 전체)`;
    const checks = SELF_ITEMS.filter((it) => r.counts[it.no]).map((it) => `자가진단 ${it.no}번 · ${it.title} — ${r.counts[it.no]}건`);
    job.result = { report: url(file), summary: `자치법규 ${r.total}건 중 위임 근거를 인용한 ${r.delegated}건을 보고, 후보가 나온 ${r.ordinances.length}건을 보고서에 적었습니다 — 모두 후보이니 원문을 열어 확인하세요`, checks };
  } else if (job.type === 'enact' && params.delegate) {
    // 조례 만들기 도우미 — 뼈대 초안을 기존 제정안 서식 한글 파일로(AI 쓰지 않음, src/delegate/index.js)
    const d = params.delegate;
    const { kit, files } = await runDelegateKit({ law: String(d.law ?? ''), at: d.at ? String(d.at) : null, on: Array.isArray(d.on) ? d.on.map(String).slice(0, 200) : null, outDir, noticeDate: validDate(params.noticeDate), log });
    if (kit.noDelegation) throw new Error(kit.mandate.note);
    job.title = `${kit.draft.title} 제정(도우미)`;
    const checks = kit.check.issues.filter((x) => x.level === 'error' || x.level === 'warn').map((x) => `${x.level === 'error' ? '오류' : '확인'} · ${x.article ? `${x.article} — ` : ''}${x.title}`);
    for (const c of kit.cover.filter((x) => x.cover && x.cover !== '담음')) checks.push(`맡긴 일 ${c.cover} · ${c.at} — ${c.why}`);
    job.result = { report: url(files.html), files: [hwpxFile(files.hwpx, url), hwpxFile(files.notice, url)], summary: `${kit.draft.articles.length}개 조 · 점검 오류 ${kit.check.summary.errors} · 확인할 것 ${kit.check.summary.warnings} · 파일 끝 붙임(참고한 조례와 확인할 곳)은 결재 전에 떼어 내세요`, existing: kit.peers.existingAll?.length ? kit.peers.existingAll : null, existingSame: false, checks };
  } else if (job.type === 'enact' && params.inspect) {
    // 초안 검사 — 올린 조례안을 만들지 않고 제정안 점검 규칙으로 검사만 (enact/inspect.js)
    const file = fs.readdirSync(inputDir, { recursive: true }).map((n) => path.join(inputDir, n)).find((x) => /\.(hwpx|hwp)$/i.test(x));
    if (!file) throw new Error('검사할 조례안 한글 파일(.hwpx·.hwp)을 올려 주세요');
    const { draft, check, refs, self, files } = await runDraftCheck({ file, outDir, log });
    job.title = `${draft.title}안 초안 검사`;
    // 올린 초안은 조 순서대로 읽는 게 편하다 (점검은 규칙 종류별로 낸다)
    const joOf = (x) => +(x.article?.match(/제(\d+)조/)?.[1] ?? 9999);
    const checks = check.issues.filter((x) => x.level === 'error' || x.level === 'warn').sort((a, b) => joOf(a) - joOf(b)).map((x) => `${x.level === 'error' ? '오류' : '확인'} · ${x.article ? `${x.article} — ` : ''}${x.title}`);
    // 필수 위임조례 자가진단에서 고칠 것으로 본 항목도 한 줄씩 (체크리스트 번호 그대로)
    for (const x of self.items.filter((i) => i.ok === false)) checks.push(`자가진단 ${x.no}번 · ${x.title} — ${x.found[0]?.article ? `${x.found[0].article} ` : ''}고칠 것`);
    const bad = self.items.filter((i) => i.ok === false).length, open = self.items.filter((i) => i.answer == null).length;
    job.result = { report: url(files.html), files: [hwpxFile(files.checklist, url)], inspect: true, summary: `「${draft.title}안」 ${draft.articles.length}개 조 · 오류 ${check.summary.errors} · 확인할 것 ${check.summary.warnings} · 자가진단 고칠 것 ${bad} · 담당자 확인 ${open}`, existing: refs.existing, existingSame: !!refs.existingSame, checks };
  } else if (job.type === 'enact') {
    const laws = (params.laws ?? []).map((s) => s.trim()).filter(Boolean);
    const regions = params.regions?.length ? params.regions : undefined;
    const { draft, check, refs, files, procedure, notice } = await runEnact({ name: params.name.trim().replace(/안$/, ''), purpose: params.purpose, laws, regions, outDir, noticeDate: validDate(params.noticeDate), log });
    job.title = `${draft.title} 제정`;
    // 확인할 것은 숫자만이 아니라 한 줄씩 — 화면에서 “확인할 것 4”라면서 1줄만 보이던 것(24차 D18). 문구는 점검이 낸 그대로
    const checks = check.issues.filter((x) => x.level === 'error' || x.level === 'warn').map((x) => `${x.level === 'error' ? '오류' : '확인'} · ${x.article ? `${x.article} — ` : ''}${x.title}`);
    job.result = { report: url(files.html), files: [hwpxFile(files.hwpx, url), hwpxFile(files.notice, url)], procedure: stepsBrief(procedure, notice), summary: `${draft.articles.length}개 조 · 점검 오류 ${check.summary.errors} · 확인할 것 ${check.summary.warnings}`, existing: refs.existing, existingSame: !!refs.existingSame, checks };
  } else if (job.type === 'checkup') {
    // 실제로 쓴 법제처 자료의 날짜 (일괄 검진 src/checkup-batch.js와 같게) — 저장본으로만 했으면 보고서에 “법제처 저장본(…) 기준”
    // 판정 계산이 서버를 붙잡지 않게 따로 돌린다(src/checkup/worker.js) — 결과는 같은 runCheckup
    const { result: r, range, fallback: wfb } = await runCheckupInWorker({ ctx: currentContext(), log, progress: progressOf('checkup') });
    progressOf('checkup')('report');
    if (wfb?.count > 0) log(`⚠ 법제처에 닿지 못해 ${wfb.count}건을 지난 조회·저장본으로 답했습니다 — 결과가 최신이 아닐 수 있습니다 (${wfb.error})`);
    if (range) { r.dataFrom = range.from; r.dataTo = range.to; r.dataMain = range.main; if (range.snapshot) r.dataSnapshot = range.snapshot; }
    fs.mkdirSync(outDir, { recursive: true });
    const html = path.join(outDir, `${fileSafe(r.home.org)}_조례건강검진_${r.date}.html`);
    // 바뀐 것 알림 — 지난 검진 기록과 견줘 새로 생긴 곳에 ‘새로’ 표시를 달고, 이번 결과를 기록에 남긴다(out/stats/history)
    backfillHistory(r.home.org, { jobsDir: JOBS });
    // 부서별 배정표(엑셀)도 같은 폴더에 — 보고서의 ‘부서별 배정표’ 단추가 이 파일을 가리킨다
    // 항목 변환은 한 번만 — 엑셀·보고서·숫자 칸이 함께 쓴다
    const fresh = freshMarks(r), local = localCoverage(r), items = withDepts(checkupItems(r, { fresh, local, places: fixPlaces(r) }), loadDepts(r.home.org));
    const deptName = `${fileSafe(r.home.org)}_부서별배정표_${r.date}.xlsx`;
    try { fs.writeFileSync(path.join(outDir, deptName), deptSheetXlsx(r, { items })); } catch (e) { log(`부서별 배정표를 만들지 못했습니다 — ${e.message}`); }
    fs.writeFileSync(html, renderCheckupReport(r, { local, fresh, items, deptHref: encodeURIComponent(deptName), noticesFor: noticeMatcher(loadNotices(), { exceptOrg: r.home?.org }) }));
    fs.writeFileSync(path.join(outDir, 'checkup.json'), JSON.stringify(r));
    saveHistory(r, { via: 'job', jobId: job.id });
    // 의견·해제 — 해제해 둔 항목의 근거 법령이 그 뒤 바뀌었으면 해제를 풀어 다시 올린다(이력에 ‘자동 되살림’)
    syncRevive(r.home.org, r);
    job.title = `${r.home.org} 조례 건강검진`;
    const s = r.summary, t = s.byType;
    // 화면 숫자 칸은 보고서 맨 위 세 칸과 같은 수 — 같은 항목 변환으로 센다(src/report/checkup-items.js)
    const bc = bucketCounts(items);
    job.result = {
      report: url(html),
      ...(fs.existsSync(path.join(outDir, deptName)) ? { files: [{ kind: 'xlsx', name: deptName, url: url(path.join(outDir, deptName)) }] } : {}),
      checkup: { buckets: { 1: bc[1], 2: bc[2], 3: bc[3] }, unsure: bc.fold, snapshot: !!r.dataSnapshot, ordinances: r.ordinances, kinds: r.kinds ?? null, citations: r.citations, laws: r.laws, high: s.high, medium: s.medium, gaps: s.gaps, gapsMust: s.gapsMust, gapsAsk: s.gapsAsk ?? 0, gapsOtherName: s.gapsOtherName ?? 0, gapsRest: s.gapsRest ?? 0, ordinancesHit: s.ordinancesHit, renamed: t.renamed, notFound: t.notFound, articles: t.missingArticle + t.deletedArticle + t.deletedPart + t.missingPart + (t.changedPart ?? 0) + (t.changedArticle ?? 0) + (t.movedPart ?? 0), local: t.localMissing, fixable: s.fixable ?? 0, partial: !!r.home.partial, truncated: !!r.truncated, selfRefs: selfRefCount(r.selfRefs) /* 조례 안 인용(참고) — 위 숫자와 따로 */, terms: termCount(r.terms) /* 용어·충돌(규칙) — 위 숫자와 따로 */, directives: !r.directives ? null : r.directives.error ? { error: true } : { count: r.directives.count, places: r.directives.issues.length ? new Set(r.directives.issues.map(placeKey)).size : 0 } /* 훈령·예규(ELIS) — 위 숫자와 따로 */ },
    };
  } else if (job.type === 'fix') {
    // from: 'batch' — 새벽 예약 검진(저장된 결과)으로. 알림판 ‘법이 바뀌었습니다’의 정비안 단추(src/law-watch.js)
    const src = params.from === 'batch' ? null : jobs.get(params.from);
    const file = src && path.join(src.dir, 'output', 'checkup.json');
    const checkup = params.from === 'batch' ? batchResult(getHome().org) : file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    if (!checkup) throw new Error('건강검진 결과를 찾지 못했습니다. 검진을 먼저 하세요.');
    job.title = `${checkup.home.org} 조례 정비안 (${dotDate(checkup.date)} 검진)`; // 작업 제목은 사람이 읽는 꼴 — 파일 이름(아래)은 그대로
    // 의회에 한 번에 올리는 일괄개정조례안(조례·규칙 따로) + 자치법규마다 따로 만든 정비안
    // 한글 파일을 만드는 동안 서버가 멈추지 않게 따로 돌린다(src/checkup/fix-worker.js)
    const { bulk, fix, fallback: ffb } = await runFixInWorker(checkup, { ctx: currentContext(), bulkDir: path.join(outDir, '일괄개정안'), fixDir: path.join(outDir, '정비안'), noticeDate: validDate(params.noticeDate), log });
    if (ffb?.count > 0) log(`⚠ 법제처에 닿지 못해 ${ffb.count}건을 지난 조회·저장본으로 답했습니다 — 결과가 최신이 아닐 수 있습니다 (${ffb.error})`);
    const html = path.join(outDir, `${fileSafe(checkup.home.org)}_조례정비안_${checkup.date}.html`);
    fs.writeFileSync(html, renderFixReport(fix, checkup, url, bulk, { law: typeof params.law === 'string' && params.law ? params.law.slice(0, 120) : null }));
    job.result = {
      report: url(html),
      from: params.from, // 정비안을 만든 건강검진 작업 — 결과 화면의 ‘건강검진 결과로 돌아가기’
      files: [...bulk.flatMap((b) => [hwpxFile(b.files.hwpx, url), hwpxFile(b.files.notice, url)]), ...fix.packages.flatMap((p) => [hwpxFile(p.files.hwpx, url), hwpxFile(p.files.notice, url)])],
      fix: { packages: fix.packages.length, review: fix.packages.filter((p) => p.warnings.length).length, manual: new Set(fix.manual.map(placeKey)).size, failed: fix.failed.length + (bulk.failed?.length ?? 0), bulk: bulk.map((b) => ({ kind: b.kind, count: b.count, rows: b.rows, review: b.review })), council: bulk.council?.length ?? 0, councilReview: (bulk.council ?? []).reduce((n, c) => n + (c.review ?? 0), 0) },
    };
  } else if (job.type === 'delegation') {
    const file = fs.readdirSync(inputDir).map((n) => path.join(inputDir, n)).find((f) => /\.xlsx$/i.test(f));
    if (!file) throw new Error('위임사항 목록(엑셀 .xlsx)을 올려 주세요');
    const { result, files } = await runDelegation({ file, outDir, log });
    const sent = path.basename(file).match(/(\d{4})-(\d{2})-(\d{2})/);
    job.title = `위임사항 ${result.items.length}건${sent ? ` (${+sent[2]}. ${+sent[3]}. 통보)` : ''}`;
    // 화면에서 바로 개정·제정 탭으로 넘길 수 있게 항목마다 판정과 다음 할 일을 넘긴다
    job.result = {
      report: url(files.html),
      failed: result.items.filter((x) => x.error).length,
      delegation: result.items.map((x) => ({ no: x.no, law: x.law, article: x.article, articleTitle: x.articleTitle, verdict: x.verdict, level: x.level, why: x.why, dday: x.dday, required: x.required, action: x.action ?? null, hint: clip(x.sentences?.[0] ?? x.text ?? '', 60) })),
    };
  }
}

/**
 * 이 브라우저의 표(x-owner) — 화면이 처음 열릴 때 만들어 이 브라우저에만 두는 무작위 글자. 로그인 대신 “누가 만든 작업인가”를 가린다
 * (같은 기관을 고른 다른 사람이 내가 올린 조례안·개정안을 보거나 지우지 못하게, 2026. 12. 9.). 형식이 틀리면 없는 것으로
 */
const ownerOf = (req) => { const v = String(req.headers['x-owner'] ?? ''); return /^[a-f0-9]{32}$/.test(v) ? v : null; };
/**
 * 내가 볼 수 있는 작업인가 — 우리 기관 작업이면서, 내가 만든 것(표가 같음). 건강검진은 공개 자료라 기관 안에서 함께 본다.
 * 표가 적히지 않은 예전 작업은 기관 안에서 모두에게, 기관이 적히지 않은 더 예전 작업은 모두에게
 */
const canSee = (j, owner) => (!j.org || j.org === getHome().org) && (!j.owner || j.type === 'checkup' || j.owner === owner);
/**
 * 작업 번호로 찾기 — 작업 번호를 알아도 다른 기관·다른 사람 작업은 열거나 지울 수 없다.
 * 결과 파일 주소(/jobs/<번호>/…)는 링크·화면 안 틀이라 요청 머리(표)를 실을 수 없어 무작위 번호 자체가 열쇠다 — 번호를 아는 사람은 파일을 연다
 */
const visibleJob = (id, owner = null) => { const j = jobs.get(id); return j && canSee(j, owner) ? j : null; };

/**
 * 바뀐 것 알림(알림판·건강검진 화면) — 우리 기관의 가장 최근 검진을 7일 전 무렵 검진과 견준 것(최근 7일 누적) (src/checkup/history.js)
 * 줄을 누르면 열 보고서: 화면에서 돌린 검진이면 그 작업, 새벽 예약 검진(일괄)이면 저장된 결과로 그때 만드는 보고서
 */
function changesFor(org) {
  backfillHistory(org, { jobsDir: JOBS });
  const c = weeklyChanges(org);
  const j = c.jobId ? visibleJob(c.jobId) : null;
  const { jobId, ...rest } = c;
  // 새벽 예약 검진인지 — 일괄 검진으로 한국 시간 아침 9시 전에 끝난 것
  const dawn = c.via === 'batch' && c.at ? new Date(new Date(c.at).getTime() + 9 * 3600e3).getUTCHours() < 9 : false;
  return { ...rest, dawn, source: j?.status === 'done' ? { kind: 'job', id: j.id } : { kind: 'batch', report: `/stats/report/${encodeURIComponent(org)}` } };
}

/**
 * 법령 개정 감시(알림판 ‘법이 바뀌었습니다’) — 새벽 검진 뒤 scripts/law-watch.js가 계산해 둔 파일을 읽는다.
 * 오늘 것이 없으면(서버를 낮에 켰거나 새벽 작업이 실패) 뒤에서 한 번 계산하고, 그동안은 { pending } — 법제처 신구법 비교를 불러 1분 안팎
 */
const watching = new Map(), watchErr = new Map();
function lawWatchFor(org) {
  const checkupDay = checkupDayOf(org);
  if (!checkupDay) return { none: true };
  const w = readWatch(org, { checkupDay });
  if (w) return w;
  const e = watchErr.get(org);
  if (e && e.key === kstToday() + checkupDay) return { error: e.message };
  if (!watching.has(org)) {
    watching.set(org, backJob(() => buildWatch(org, { checkupDay }))
      .catch((x) => { watchErr.set(org, { key: kstToday() + checkupDay, message: x.message }); })
      .finally(() => watching.delete(org)));
  }
  return { pending: true };
}

/**
 * 예고 중인 상위법(국회 본회의 통과, 공포 전) — 새벽 작업 scripts/prewatch.js가 계산해 둔 파일(src/prewatch.js)을 읽는다.
 * 오늘 것이 없으면 하루 한 번만 뒤에서 계산하고, 그동안은 지난 것(있으면)을 { pending }과 함께 — 국회 목록 몇 번과 걸린 의안 원문만 받는다
 * 법제처 저장본만 쓰는 PC(LAW_OFFLINE)에서는 국회를 부르지 않는다
 */
const preBuilding = new Map(), preTried = new Map();
function preWatchFor(org) {
  const w = readPre(org);
  if (w?.day === kstToday()) return w;
  if (!process.env.LAW_OFFLINE && preTried.get(org) !== kstToday() && !preBuilding.has(org)) {
    preTried.set(org, kstToday());
    preBuilding.set(org, backJob(() => buildPre(org))
      .catch((x) => console.error(`예고 중인 상위법을 계산하지 못함: ${x.message}`))
      .finally(() => preBuilding.delete(org)));
  }
  return w ? { ...w, pending: preBuilding.has(org) } : { pending: preBuilding.has(org), none: !preBuilding.has(org) };
}

const EXAMPLE_FILES = {
  review: path.join(ROOT, 'examples', '의견조회_재한외국인처우기본법'),
  delegation: path.join(ROOT, 'examples', '위임사항통보_목록_2026-09-22.xlsx'),
  enact: path.join(ROOT, 'examples', '초안검사_지역돌봄통합지원조례안.hwpx'), // ② 초안 검사
};
/** 예시 파일을 올린 파일과 같은 꼴로 [{ path, data(base64) }] */
function exampleFiles(type) {
  const p = EXAMPLE_FILES[type];
  if (fs.statSync(p).isFile()) return [{ path: path.basename(p), data: fs.readFileSync(p).toString('base64') }];
  return fs.readdirSync(p).filter((n) => /\.(hwpx|hwp)$/i.test(n)).map((n) => ({ path: `${path.basename(p)}/${n}`, data: fs.readFileSync(path.join(p, n)).toString('base64') }));
}

/** 작업 기록에 보일 제목 — 끝난 뒤 내용으로 (같은 조례 개정 둘을 구분하고, 서식 파일 이름이 앞에 서지 않게 — 24차 D23) */
const clip = (s, n = 24) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** 이 작업이 AI를 부르는가 — 화면도 같은 규칙으로 내 AI 키를 실을지 정한다 (public/needs-ai.js) */
const needsAi = jobNeedsAi;
// 내 AI 키도 받지 않는 서버(BYOK=off)에서는 키를 넣으라고 하지 않는다
const AI_OFF_NOTE = () => (byokOff() ? '이 서버는 AI를 쓰지 않습니다. ‘예시 넣기’로 넣은 예시와 규칙 기능(건강검진, 초안 검사 등)만 됩니다.' : '이 서버는 AI를 꺼 두었습니다 — 이 기능은 설정 › 내 AI 키에 본인 키를 연결해야 쓸 수 있습니다 (‘예시 넣기’로 넣은 예시는 키 없이 됩니다).');
/**
 * 이 작업의 AI — { ai: 'mine'|'server'|'saved'|null, noLlm }
 * 예시(예시로 해 보기·예시 넣기 그대로)는 내 키나 서버 키가 있어도 저장된 AI 답으로만 돈다 — 실제 AI를 부르지 않는다.
 * 서버 AI를 끈 서버에서 내 키 없이 온 AI 작업은 받지 않는다. 예시(저장된 AI 답으로만 도는 것)와
 * 의견조회의 규칙 부분(의안 대조·영향 조례·규칙으로 뽑는 의견)은 그대로 된다.
 */
function planAi(type, p, example) {
  if (type === 'review' && p.base != null) return { ai: null, noLlm: false }; // 고른 의견으로 서식만 다시 채운다
  if (!needsAi(type, p)) return { ai: null, noLlm: false };
  if (process.env.LLM_REPLAY || (example && !process.env.LLM_RECORD)) return { ai: 'saved', noLlm: false };
  if (currentAi()) return { ai: 'mine', noLlm: false };
  if (aiOffBy()) {
    if (example) return { ai: 'saved', noLlm: false };
    if (type !== 'review') throw new Error(AI_OFF_NOTE());
    if (p.amend) throw new Error(byokOff() ? '이 서버는 AI를 쓰지 않아 ‘영향받는 조례마다 고칠지 판단’은 할 수 없습니다. 체크를 풀면 의안 대조·영향 조례 찾기는 그대로 됩니다.' : '이 서버는 AI를 꺼 두었습니다 — ‘영향받는 조례마다 고칠지 판단’은 설정 › 내 AI 키에 본인 키를 연결해야 쓸 수 있습니다. 체크를 풀면 의안 대조·영향 조례 찾기는 그대로 됩니다.');
    return { ai: null, noLlm: true };
  }
  try { const l = llmFromEnv(); return { ai: !l ? null : l.name === 'replay' ? 'saved' : 'server', noLlm: false }; } catch { return { ai: null, noLlm: false }; }
}

/** 결과 안의 글자 값만 하나씩 가린다 — JSON 글로 바꾼 채 가리면 키 글자가 묶음표·따옴표와 겹칠 때 결과가 깨져 서버가 멈춘다 */
const scrubValues = (v, scrub) => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'string' ? scrub(x) : x)));

/** 요청 형식 — 틀린 꼴이 안쪽까지 들어가 영문 오류나 실패한 작업 기록을 남기지 않게 만들기 전에 거른다 */
const NOT_FORM = '요청 형식이 맞지 않습니다.';
function checkJobForm(body) {
  const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  if (!obj(body) || (body.params != null && !obj(body.params)) || (body.files != null && !Array.isArray(body.files))) throw new Error(NOT_FORM);
  const p = body.params ?? {};
  for (const k of ['name', 'purpose', 'intent', 'billFile', 'upstream']) if (p[k] != null && typeof p[k] !== 'string') throw new Error(NOT_FORM);
  if (p.delegate != null && (!obj(p.delegate) || (p.delegate.law != null && typeof p.delegate.law !== 'string'))) throw new Error(NOT_FORM);
  if (p.ordinance != null && !['string', 'number'].includes(typeof p.ordinance)) throw new Error(NOT_FORM);
  for (const k of ['laws', 'regions']) if (p[k] != null && !(Array.isArray(p[k]) && p[k].every((x) => typeof x === 'string'))) throw new Error(NOT_FORM);
  if (p.edits != null && (typeof p.edits !== 'object' || !Array.isArray(p.edits.edits) || p.edits.edits.some((e) => !e || typeof e !== 'object'))) throw new Error(NOT_FORM);
  const seen = new Set();
  for (const f of body.files ?? []) {
    if (!obj(f)) throw new Error(NOT_FORM);
    const parts = String(f.path ?? f.name ?? 'file').split(/[/\\]/).filter((x) => x && x !== '.');
    if (parts.some((x) => /[\u0000-\u001f\u007f]/.test(x))) throw new Error('파일 이름에 쓸 수 없는 글자가 있습니다.');
    // 리눅스 서버는 이름 하나가 255바이트(한글 85자)까지다
    const long = parts.find((x) => Buffer.byteLength(x) > 240);
    if (long) throw new Error(`파일 이름이 너무 깁니다(한글 80자까지) — 이름을 줄여 다시 올려 주세요: ${long.slice(0, 30)}…`);
    seen.add(parts.join('/'));
  }
  for (const a of seen) if ([...seen].some((b) => b.startsWith(`${a}/`))) throw new Error('같은 이름의 파일과 폴더가 함께 있습니다 — 이름을 바꿔 다시 올려 주세요.');
}

async function createJob(body, owner = null) {
  checkJobForm(body);
  const type = body.type;
  if (!['review', 'amend', 'enact', 'delegation', 'checkup', 'fix'].includes(type)) throw new Error('알 수 없는 작업');
  const p = body.params ?? {};
  // 연도를 덜 친 날짜(0202-07-11)가 예고문에 그대로 찍히지 않게(2026. 12. 24.)
  if (p.noticeDate) {
    const d = validDate(p.noticeDate), y = new Date(Date.now() + 9 * 3600e3).getUTCFullYear();
    if (!d || Math.abs(+d.slice(0, 4) - y) > 2) throw new Error('입법예고 예정일을 확인해 주세요. 연도까지 네 자리로 적어야 합니다.');
  }
  // ③·④ ‘예시로 해 보기’ — 서버에 있는 examples 파일을 그대로 쓴다(정해 둔 파일만, 함께 온 파일은 무시 — 24차 D22)
  if (body.example === true && EXAMPLE_FILES[type]) body = { ...body, files: exampleFiles(type) };
  // 같은 요청(기관·종류·입력·올린 파일이 모두 같음)이 이미 진행 중이면 새로 만들지 않고 그 작업을 돌려준다 —
  // 파일을 읽는 사이 단추를 두 번 눌러 같은 작업(개정이면 AI 호출)이 둘 생기지 않게 (24차 K7)
  const fingerprint = jobFingerprint(getHome().org, body);
  // 내가 볼 수 있는 작업 가운데서만 — 다른 사람이 같은 것을 돌리는 중이면 그 번호를 받아도 열 수 없다(없는 작업)
  const same = sameRunningJob(new Map([...jobs].filter(([, j]) => canSee(j, owner))), fingerprint);
  if (same) return { id: same.id, same: true };
  // 건강검진은 기관마다 한 번에 하나 (다른 기관 검진 때문에 막히지 않게)
  if (type === 'checkup' && [...jobs.values()].some((j) => j.type === 'checkup' && j.status === 'running' && j.org === getHome().org)) throw new Error('조례 건강검진이 이미 진행 중입니다.');
  if (type === 'fix') {
    // 작업을 만들기 전에 확인 — 틀린 요청이 실패한 작업 기록·폴더를 남기지 않게
    // 'batch' = 새벽 예약 검진 결과(우리 기관 것만)
    if (p.from === 'batch') {
      if (!batchResult(getHome().org)) throw new Error('새벽 검진 결과가 없습니다. 검진을 먼저 하세요.');
    } else {
      const src = /^[a-f0-9]+$/.test(String(p.from ?? '')) ? visibleJob(String(p.from), owner) : null;
      if (!src || src.type !== 'checkup' || src.status !== 'done' || !fs.existsSync(path.join(src.dir, 'output', 'checkup.json'))) throw new Error('건강검진 결과를 찾지 못했습니다. 검진을 먼저 하세요.');
    }
  }
  if (type === 'review' && p.base != null) {
    const src = /^[a-f0-9]+$/.test(String(p.base)) ? visibleJob(String(p.base), owner) : null;
    const file = src ? path.join(src.dir, 'opinions.json') : null;
    if (!src || src.type !== 'review' || src.status !== 'done' || !fs.existsSync(file)) throw new Error('다시 만들 의견조회를 찾지 못했습니다. 의안원문을 다시 올려 주세요.');
    const list = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (list.some((b) => !fs.existsSync(path.join(src.dir, 'input', b.form)))) throw new Error('앞서 올린 검토의견 서식 파일이 남아 있지 않습니다. 의안원문과 서식을 다시 올려 주세요.');
    const all = list.flatMap((b, i) => b.rows.map((_, k) => `${i}-${k}`));
    const drop = new Set((Array.isArray(p.drop) ? p.drop : []).map(String));
    if (all.every((x) => drop.has(x))) throw new Error('넣을 의견을 하나 이상 골라 주세요. 의견이 없으면 회신하지 않습니다.');
  }
  if (type === 'review' && p.base == null && !body.files?.length) throw new Error('의안원문 한글 파일을 올려 주세요');
  if (type === 'delegation' && !(body.files ?? []).some((f) => /\.xlsx$/i.test(String(f.path ?? f.name ?? '')))) throw new Error('위임사항 목록(엑셀 .xlsx)을 올려 주세요');
  if (type === 'amend' && p.base != null) {
    // 이어서 고치기 — 내가 만든(볼 수 있는) 개정안만. 조례는 그 개정안 것을 그대로 쓴다
    const src = /^[a-f0-9]+$/.test(String(p.base)) ? visibleJob(String(p.base), owner) : null;
    const file = src ? path.join(src.dir, 'edits.json') : null;
    if (!src || src.type !== 'amend' || src.status !== 'done' || !fs.existsSync(file)) throw new Error('이어서 고칠 개정안을 찾지 못했습니다. 개정안을 다시 만들어 주세요.');
    if (!p.intent?.trim() && !(Array.isArray(p.drop) && p.drop.length)) throw new Error('더 고치거나 바꿀 것을 적거나 뺄 지시를 골라 주세요');
    p.ordinance = JSON.parse(fs.readFileSync(file, 'utf8')).ordinance;
  }
  if (type === 'amend' && !p.ordinance) throw new Error('고칠 조례를 골라 주세요');
  if (type === 'amend' && !p.intent?.trim() && !p.billFile && !p.edits && !p.upstream && !(p.base != null && p.drop?.length)) throw new Error('무엇을 고칠지 적거나 상위법 의안원문을 올려 주세요');
  if (type === 'enact' && p.delegate && !String(p.delegate.law ?? '').trim()) throw new Error('상위법 이름을 적어 주세요');
  if (type === 'enact' && !p.inspect && !p.selfcheckAll && !p.delegate && (!p.name?.trim() || !p.purpose?.trim())) throw new Error('조례 제명과 제정 목적을 적어 주세요');
  if (type === 'enact' && p.inspect && !(body.files ?? []).some((f) => /\.(hwpx|hwp)$/i.test(String(f.path ?? f.name ?? '')))) throw new Error('검사할 조례안 한글 파일(.hwpx·.hwp)을 올려 주세요');
  // 서버 AI 끄기: 내 키 없이 온 AI 작업은 여기서 돌려보낸다 (작업 기록·폴더를 남기지 않게 만들기 전에)
  // 예시 작업 — ‘예시로 해 보기’(example) 또는 ‘예시 넣기’로 넣은 입력 그대로(화면이 demo로 알린다)
  const example = body.example === true || p.demo === true;
  const plan = planAi(type, p, example);
  // 내 키는 이 작업이 도는 동안만 — 로그·오류 글에 섞여 들어와도 가린다
  const mineKey = currentAi()?.apiKey;
  const scrub = mineKey ? redactor(mineKey) : (m) => m;
  // AI를 부르는 작업이 한꺼번에 몰리지 않게 — 동시에 도는 작업 수 제한
  const running = [...jobs.values()].filter((j) => j.status === 'running').length;
  if (running >= MAX_RUNNING) throw new Error(`진행 중인 작업이 ${running}개입니다. 하나가 끝난 뒤 다시 시작해 주세요.`);
  const id = crypto.randomBytes(16).toString('hex'); // 결과 파일은 이 번호만 알면 열린다 — 짐작할 수 없게 16바이트(2026. 12. 24. 전의 짧은 번호도 그대로 열린다)
  const dir = path.join(JOBS, id);
  const inputDir = path.join(dir, 'input');
  fs.mkdirSync(inputDir, { recursive: true });
  let saved = 0;
  try {
    for (const f of body.files ?? []) {
      const dest = inside(inputDir, String(f.path ?? f.name ?? 'file'));
      // 받는 파일: 한글(의안·서식), 위임사항 목록만 엑셀
      if (!dest || typeof f.data !== 'string' || !(type === 'delegation' ? /\.xlsx$/i : /\.(hwpx|hwp)$/i).test(dest)) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, Buffer.from(f.data, 'base64'));
      saved++;
    }
    // 공포 전 개정안으로 한글 파일이 아닌 것을 올리면 저장되지 않는다 — 작업을 시작하기 전에 알린다
    if (type === 'amend' && p.billFile) { const f = inside(inputDir, String(p.billFile)); if (!f || !fs.existsSync(f)) throw new Error('상위법 개정안은 한글 파일(.hwpx·.hwp)만 받습니다'); }
    if ((type === 'review' && p.base == null || type === 'delegation') && !saved) throw new Error(type === 'review' ? '의안원문 한글 파일(.hwpx·.hwp)을 올려 주세요' : '위임사항 목록(엑셀 .xlsx)을 올려 주세요');
  } catch (e) {
    fs.rmSync(dir, { recursive: true, force: true }); // 형식이 틀린 요청에 빈 작업 폴더를 남기지 않는다
    throw e;
  }
  // 서식 파일(검토의견_양식 등)은 제목에서 뺀다 — 끝나면 법안 이름으로 바꾼다(runJob)
  const folders = [...new Set((body.files ?? []).map((f) => String(f.path ?? f.name ?? '').split('/')[0]))].filter((n, _, all) => all.length < 2 || !/양식|서식/.test(n));
  const title = type === 'review' && p.base != null ? String(jobs.get(String(p.base))?.title ?? '의견조회') : type === 'review' ? `의견조회 ${folders.slice(0, 2).join(', ')}${folders.length > 2 ? ` 외 ${folders.length - 2}건` : ''}`
    : type === 'delegation' ? `위임사항 통보 ${folders[0] ?? ''}`.trim()
    : type === 'checkup' ? `${getHome().org} 조례 건강검진`
    : type === 'fix' ? '조례 정비안'
      : type === 'amend' ? `${String(p.ordinanceName ?? '').trim() || String(jobs.get(String(p.base ?? ''))?.title ?? '').replace(/ 개정(?: 이어서)?(?: — .*)?$/, '') || p.ordinance} 개정` : p.selfcheckAll ? `${getHome().org} 위임조례 자가진단(조례 전체)` : p.inspect ? `초안 검사 ${folders[0] ?? ''}`.trim() : p.delegate ? `「${String(p.delegate.law).slice(0, 60)}」 조례 만들기 도우미` : `${p.name} 제정`;
  // 작업마다 기관을 적어 둔다 — 기록은 자기 기관 것만 보이고, 사용 현황도 기관별로 센다
  const job = { id, type, title, org: getHome().org, owner, dir, status: 'running', log: [], result: null, error: null, started: Date.now(), fingerprint, ai: plan.ai };
  jobs.set(id, job);
  saveJob(job);
  // 응답을 먼저 보내고 일을 시작한다 — 저장본으로 도는 검진은 첫 조회부터 CPU만 쓰는 구간이 길어, 바로 시작하면 “작업 시작” 응답이 그만큼 늦는다
  // 대체 응답 수는 이 작업 안에서 생긴 것만 센다 (동시에 도는 다른 작업 것이 섞이지 않게 — trackFallback)
  if (plan.noLlm) job.log.push({ t: Date.now(), m: `※ 서버 AI 꺼짐 — AI 검토의견은 쓰지 않고 규칙으로 뽑는 의견만 씁니다${byokOff() ? '' : ' (AI를 쓰려면 설정 › 내 AI 키)'}` });
  setImmediate(() => trackFallback(() => runAsExample(example, () => runJob(job, p, inputDir, { noLlm: plan.noLlm, scrub })))
    .then(({ fallback }) => {
      // 인증키가 있는데 법제처에 닿지 못해 옛 자료로 답한 조회가 있으면 알린다 (결과의 시행일·현행 조문이 최신이 아닐 수 있음)
      const fb = fallback.count;
      if (fb > 0) { job.log.push({ t: Date.now(), m: `⚠ 법제처에 닿지 못해 ${fb}건을 지난 조회·저장본으로 답했습니다 — 결과가 최신이 아닐 수 있습니다 (${fallback.error})` }); if (job.result) (job.result.warnings ??= []).push(`법제처 연결 실패로 지난 조회·저장본을 쓴 조회 ${fb}건`); }
      job.status = 'done'; job.log.push({ t: Date.now(), m: '완료' });
    })
    .catch((e) => { job.status = 'error'; job.error = e?.syscall && e?.path ? `파일을 읽거나 쓰지 못했습니다 (${e.code})` : scrub(e.message); job.log.push({ t: Date.now(), m: `오류: ${job.error}` }); })
    // 결과 안 글(실패 사유 등)에도 키가 섞이지 않게 저장 전에 한 번 더
    .finally(() => { job.finished = Date.now(); if (job.status === 'error') { try { fs.rmSync(inputDir, { recursive: true, force: true }); } catch { /* 90일 정리 때 지운다 */ } } // 실패한 작업의 올린 파일은 남기지 않는다
      if (mineKey && job.result) job.result = scrubValues(job.result, scrub); saveJob(job); }));
  return { id };
}

/* ── 의견·해제 ─────────────────────────────────────── */
// 검진 결과 파일은 크다(수 MB) — 파일이 바뀌지 않았으면 읽어 둔 것을 쓴다
const resultFiles = new Map(); // 파일 → { sig, r }
function readResult(file) {
  const st = fs.statSync(file, { throwIfNoEntry: false });
  if (!st) return null;
  const sig = `${st.mtimeMs}|${st.size}`, hit = resultFiles.get(file);
  if (hit?.sig === sig) return hit.r;
  let r = null;
  try { r = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { r = null; }
  if (resultFiles.size > 20) resultFiles.clear();
  resultFiles.set(file, { sig, r });
  return r;
}
const itemsBy = new WeakMap(); // 검진 결과 → 항목들
const itemsFor = (r) => { let m = itemsBy.get(r); if (!m) itemsBy.set(r, m = itemsOf(r)); return m; };
const judgedDay = (r) => r?.judgedAt ?? r?.date ?? null;
/** 기관의 가장 최근 검진 결과 — 이 서버에서 돌린 검진과 일괄 검진·저장본 가운데 나중 것. 의견을 받을 항목과 해제 근거(법령 판)를 여기서 읽는다 */
function latestCheckup(org) {
  const job = [...jobs.values()].filter((j) => j.type === 'checkup' && j.status === 'done' && j.org === org).sort((a, b) => (b.finished ?? 0) - (a.finished ?? 0))[0];
  const a = job ? readResult(path.join(job.dir, 'output', 'checkup.json')) : null;
  let b = null;
  try { b = batchResult(org); } catch { b = null; }
  if (a?.summary && (!b || (judgedDay(a) ?? '') >= (judgedDay(b) ?? ''))) return a;
  return b ?? (a?.summary ? a : null);
}
/** 의견·해제 요청의 기관 — 단독 설치면 그 기관, 주소에 org가 있으면 그 기관(기록 내려받기 링크), 없으면 화면이 보낸 우리 기관 */
function opinionOrg(u) {
  const home = getHome();
  const q = (u.searchParams.get('org') ?? '').trim().slice(0, 60);
  if (home.fixed || process.env.JURISDICTION || !q) return home.org;
  return resolveHome(q).org;
}
/** 내보내는 건강검진 보고서에 지금 의견·해제 상태를 겹친다(보고서 파일은 그대로 — 원 판정 보존) */
/** 저장된 검진 결과의 보고서ㆍ배정표가 함께 쓰는 것 — 새로 생긴 것, 산하 현황, 항목(정비안 대상, 담당자가 올린 소관 부서까지) */
function savedView(r) {
  const fresh = freshMarks(r), local = localCoverage(r);
  return { fresh, local, items: withDepts(checkupItems(r, { fresh, local, places: fixPlaces(r) }), loadDepts(r.home.org)) };
}
const withOpinions = (html, r) => { try { return injectOpinions(html, overlayFor(r.home.org, r, { items: itemsFor(r) })); } catch { return html; } };

/* ── 라우팅 ───────────────────────────────────────── */

/**
 * 요청 출처 확인
 *   Host: 이 서버 이름으로 온 요청만 (DNS 리바인딩 — 외부 도메인이 127.0.0.1을 가리키게 해 들어오는 것을 막음).
 *         기본은 localhost·127.0.0.1·[::1], HOST=0.0.0.0(내부망 공유)이면 IP 주소로 온 요청과 ALLOWED_HOSTS(쉼표)도
 *   POST·DELETE: JSON 본문 + (있으면) 같은 출처 Origin만 — 다른 사이트가 몰래 작업을 돌리거나 설정을 덮지 못하게(CSRF)
 */
const ALLOWED_HOSTS = new Set((process.env.ALLOWED_HOSTS ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
const OPEN_HOST = ['0.0.0.0', '::', '[::]'].includes(HOST); // 모든 주소로 받는 켜기
function hostOk(host) {
  const h = String(host ?? '').toLowerCase();
  const name = h.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  if (['localhost', '127.0.0.1', '::1'].includes(name) || ALLOWED_HOSTS.has(h) || ALLOWED_HOSTS.has(name)) return true;
  if (!OPEN_HOST && name === HOST.toLowerCase().replace(/^\[|\]$/g, '')) return true; // HOST에 이 PC의 주소 하나를 적어 켠 경우 그 주소
  return OPEN_HOST && (/^(\d{1,3}\.){3}\d{1,3}$/.test(name) || (HOST !== '0.0.0.0' && /^[0-9a-f:]+$/.test(name) && name.includes(':')));
}
function writeOk(req) {
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '') && req.method !== 'DELETE') return false;
  const origin = req.headers.origin;
  if (!origin) return true; // 명령줄·스크립트 호출
  try { return new URL(origin).host.toLowerCase() === String(req.headers.host ?? '').toLowerCase(); } catch { return false; }
}

/**
 * 요청한 사람의 기관·담당자 — 화면이 x-home(기관 이름)·x-author(담당자 JSON)로 보낸다 (둘 다 encodeURIComponent)
 * 보내지 않은 요청(명령줄 스크립트·예전 화면)은 서버 설정(author.json)을 쓰되, 담당자 정보는 이 PC에서 온 요청에만 준다
 * (여러 기관이 함께 쓰는 서버에서 다른 사람에게 서버 주인의 이름·전화가 가지 않게)
 */
/** 이 PC에서 직접 온 요청인지 — 같은 PC의 중계 서버(nginx 등)를 거친 요청(x-forwarded-for·forwarded·x-real-ip)은 아니다 */
function isLocal(req) {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && !req.headers['x-forwarded-for'] && !req.headers.forwarded && !req.headers['x-real-ip'];
}
function contextOf(req) {
  const dec = (v) => { try { return decodeURIComponent(String(v ?? '')); } catch { return ''; } };
  const want = dec(req.headers['x-home']).slice(0, 60).trim();
  let home = null;
  if (want) { try { home = resolveHome(want); } catch { home = null; } }
  let author = null;
  try {
    const a = JSON.parse(dec(req.headers['x-author']) || 'null');
    if (a && typeof a === 'object') author = Object.fromEntries(['org', 'dept', 'rank', 'name', 'phone', 'fax', 'email', 'address'].map((k) => [k, String(a[k] ?? '').slice(0, 80).trim()]));
  } catch { author = null; }
  const local = isLocal(req);
  // 화면이 기관을 보냈거나 다른 PC에서 온 요청이면 요청별 값만 (없으면 기본값), 이 PC의 명령줄·예전 화면이면 서버 설정
  return home || author || !local ? { home, author } : null;
}

const mandatoryFail = new Map(); // 시·도 → 받기에 실패한 날(그날은 저절로 다시 부르지 않는다)

// 접속 기록(1년 넘게 보관) — 언제·어디서·무엇을·결과·관리자 이름 (src/security.js)
const ACCESS_DIR = path.join(ROOT, 'out', 'access-log');
const server = http.createServer((req, res) => {
  if (accessLogOn() && shouldLog(req.url)) {
    const at = new Date();
    res.on('finish', () => writeAccess(ACCESS_DIR, { at, ip: clientIp(req), method: req.method, url: req.url, status: res.statusCode, admin: adminPeek(req) }));
  }
  const ctx = contextOf(req);
  return ctx ? runWithContext(ctx, () => handle(req, res)) : handle(req, res);
});
async function handle(req, res) {
  try {
    if (!hostOk(req.headers.host)) return send(res, 421, { error: '허용되지 않은 주소로 접속했습니다' });
    if ((req.method === 'POST' || req.method === 'DELETE') && !writeOk(req)) return send(res, 403, { error: '다른 사이트에서 온 요청은 받지 않습니다' });
    // 주소 해석도 try 안에서 — 잘못된 % 인코딩(/%E0) 한 번에 서버가 죽지 않게
    const u = new URL(req.url, 'http://x');
    let p;
    try { p = decodeURIComponent(u.pathname); } catch { return send(res, 400, { error: '주소가 올바르지 않습니다' }); }
    if (p.includes('\0')) return send(res, 400, { error: '주소가 올바르지 않습니다' });
    if (req.method === 'GET' && p === '/api/status') return send(res, 200, status());
    // ── 기관 설정 ── 보기는 누구나. 고치기는 그 기관 관리자 암호(그 기관 항목만) 또는 운영자 암호(모든 기관 + 서버 전체 항목)
    //    고치는 대상 기관 = 지금 화면의 우리 기관 (운영자는 우리 기관을 바꿔 가며 여러 기관을 고친다)
    if (p.startsWith('/api/admin')) {
      const s = orgSettings();
      const home = getHome();
      const o = orgSetting(home.org);
      if (req.method === 'GET' && p === '/api/admin') {
        const proc = loadOrgProcedure(home.org);
        const last = (s.audit ?? []).find((x) => x.org === home.org);
        return send(res, 200, {
          enabled: adminEnabled(), otp: otpEnabled(), org: home.org, single: singleOrg(), hasOrgKey: !!s.keys?.[home.org],
          legalReviewer: o.legalReviewer ?? null, noticeHead: o.noticeHead ?? null, officeAddress: o.officeAddress ?? null,
          operator: o.operator ?? null, operatorDept: o.operatorDept ?? null, contact: o.contact ?? null,
          procedure: proc?.stages?.length ? { org: home.org, source: proc.source, stages: proc.stages.length, rows: proc.schedule?.rows?.length ?? 0, edited: !!o.procedure } : null,
          llm: llmPublic(s.llm), aiOff: aiOffBy(), updated: last ? { at: last.at, who: last.who, what: last.what } : null,
        });
      }
      if (req.method === 'POST' && p === '/api/admin/login') {
        const b = await readBody(req, 4 * 1024);
        const r = login(String(b?.key ?? ''), b?.who, clientIp(req), home.org, String(b?.otp ?? ''), requestAllowed(req));
        return send(res, r.error ? 401 : 200, r);
      }
      const ses = adminOf(req);
      if (!ses) return send(res, 401, { error: '법제 담당자만 할 수 있습니다 — 관리자 암호로 다시 여세요.' });
      const who = ses.who;
      if (req.method === 'POST' && p === '/api/admin/logout') { logout(String(req.headers['x-admin-token'])); return send(res, 200, { ok: true }); }
      const operator = ses.role === 'operator';
      // 기관 암호로 연 사람이 우리 기관을 다른 기관으로 바꾸면 그 기관은 고칠 수 없다
      const mine = canEditOrg(ses, home.org);
      if (req.method === 'GET' && p === '/api/admin/detail') {
        const empty = { org: home.org, source: '', note: '', stages: [], schedule: { rows: [] } };
        const all = [...jobs.values()];
        return send(res, 200, {
          who, role: ses.role, org: ses.org, home: home.org, canEdit: mine,
          depts: ((m) => ({ n: Object.keys(m.names).length, replies: mine ? replyCount(m) : 0, at: mine ? m.at ?? null : null, who: mine ? m.who ?? null : null }))(loadDepts(home.org)),
          procedure: (o.procedure ?? defaultOrgProcedure(home.org)) ?? empty,
          // 사용 현황: 운영자는 서버 전체와 이 기관, 기관 담당자는 자기 기관만
          usage: usage(all.filter((j) => j.org === (operator ? home.org : ses.org)), { ...DEFAULT_HOURS, ...s.hours }), usageOrg: operator ? home.org : ses.org,
          usageAll: operator ? usage(all, { ...DEFAULT_HOURS, ...s.hours }) : null,
          orgsUsing: operator ? [...new Set(all.map((j) => j.org).filter(Boolean))].length : null,
          keyedOrgs: operator ? keyedOrgs() : null,
          audit: (s.audit ?? []).filter((x) => operator || x.org === ses.org).slice(0, 40),
        });
      }
      // 소관 부서 대응표 — 부서 칸을 채운 배정표(엑셀)를 올린다. 엑셀이라 아래 설정들보다 크게 받는다
      if (req.method === 'POST' && p === '/api/admin/depts') {
        const d = await readBody(req, 8 * 1024 * 1024);
        if (!mine) return send(res, 403, { error: `이 암호는 ${ses.org} 기관 것이라 ${home.org} 설정은 고칠 수 없습니다.` });
        // 받은 회신을 채운 배정표 — 내부 사정이 적힐 수 있어 법제 담당자에게만 준다
        if (d?.sheet === true) {
          const r = latestCheckup(home.org);
          if (!r) return send(res, 404, { error: '이 기관의 건강검진 결과가 없습니다. 먼저 건강검진을 돌리세요.' });
          return send(res, 200, { ok: true, name: `${fileSafe(r.home?.org ?? home.org)}_부서별배정표_회신포함_${r.date}.xlsx`, data: deptSheetXlsx(r, { items: savedView(r).items, reply: replyOf(loadDepts(home.org)) }).toString('base64') });
        }
        if (d?.reset === true) { clearDepts(home.org); saveOrg(home.org, {}, { who, what: '소관 부서 대응표를 지움' }); return send(res, 200, { ok: true, n: 0 }); }
        try {
          const got = parseDeptSheet(Buffer.from(String(d?.data ?? ''), 'base64'));
          const next = saveDepts(home.org, got, { who });
          saveOrg(home.org, {}, { who, what: `소관 부서 대응표 (조례 ${Object.keys(got.names).length}건${got.replies.length ? `, 회신 ${got.replies.length}건` : ''})` });
          return send(res, 200, { ok: true, added: Object.keys(got.names).length, blank: got.blank, bad: got.bad, dropped: got.drop.length, n: Object.keys(next.names).length, got: got.replies.length, replies: replyCount(next) });
        } catch (e) { return send(res, 400, { error: /[가-힣]/.test(e.message) ? e.message : '엑셀(.xlsx) 파일을 읽지 못했습니다. 부서별 배정표를 채워 .xlsx로 저장해 올리세요.' }); }
      }
      const raw = await readBody(req, 256 * 1024);
      const b = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}; // 본문이 null·배열이어도 내부 오류를 드러내지 않게
      const bad = (errors) => send(res, 400, { error: errors[0], errors });
      const onlyOperator = () => send(res, 403, { error: '서비스 운영자(운영자 암호)만 할 수 있습니다.' });
      const notMine = () => send(res, 403, { error: `이 암호는 ${ses.org} 기관 것이라 ${home.org} 설정은 고칠 수 없습니다 — 위 ‘우리 기관’을 ${ses.org}(으)로 두세요.` });
      if (req.method === 'POST' && p === '/api/admin/basics') {
        if (!mine) return notMine();
        const { value, errors } = checkBasics(b, resolveHome);
        if (errors.length) return bad(errors);
        saveOrg(home.org, Object.fromEntries(BASICS.filter((k) => Object.hasOwn(b, k)).map((k) => [k, value[k]])) /* 보낸 칸만 — 다른 사람이 고친 칸을 지우지 않게 */, { who, what: '기관 기본값' });
        return send(res, 200, { ok: true });
      }
      if (req.method === 'POST' && p === '/api/admin/procedure') {
        if (!mine) return notMine();
        if (b.reset) { saveOrg(home.org, { procedure: null }, { who, what: '절차·심의회 일정을 기본값으로' }); return send(res, 200, { ok: true }); }
        const { value, errors } = checkProcedure(b.procedure, home.org);
        if (errors.length) return bad(errors);
        saveOrg(home.org, { procedure: value }, { who, what: `절차·심의회 일정 (${value.stages.length}단계, 심의회 ${value.schedule.rows.length}차례)` });
        return send(res, 200, { ok: true });
      }
      // ── 여기부터 서버 전체 항목: 운영자만 ──
      if (!operator) return onlyOperator();
      if (req.method === 'POST' && p === '/api/admin/single') {
        // 단독 설치: 이 서버를 한 기관만 쓰게 (모든 접속이 그 기관) — 풀면 여러 기관이 함께 쓰는 서버
        if (b.single) { let org; try { org = resolveHome(String(b.single).slice(0, 60)).org; } catch (e) { return bad([e.message]); } saveSettings({ single: org }, { who, what: `단독 설치: ${org}만 씀` }); }
        else saveSettings({ single: null }, { who, what: '단독 설치를 풂 — 여러 기관이 함께 씀' });
        return send(res, 200, { ok: true });
      }
      if (req.method === 'POST' && p === '/api/admin/orgkey') {
        let org; try { org = resolveHome(String(b.org ?? '').slice(0, 60)).org; } catch (e) { return bad([e.message]); }
        const pw = String(b.password ?? '');
        if (pw && pw.length < 8) return bad(['기관 관리자 암호는 8자 이상으로 정해 주세요.']);
        setOrgKey(org, pw || null, { who });
        return send(res, 200, { ok: true, org });
      }
      if (req.method === 'POST' && p === '/api/admin/llm' || req.method === 'POST' && p === '/api/admin/llm-test') {
        if (b.reset) { saveSettings({ llm: null }, { who, what: 'AI 모델을 .env 기본값으로' }); return send(res, 200, { ok: true }); }
        const { value, errors } = checkLlm(b, s.llm);
        if (errors.length) return bad(errors);
        if (p === '/api/admin/llm-test') {
          // 서버 AI를 꺼 둔 동안에는 시험도 서버 키를 부르지 않는다 — 꺼 둔 뜻(서버 키로는 한 번도 부르지 않음)을 지킨다
          if (aiOffBy()) return send(res, 200, { ok: false, off: true, error: `서버 AI를 꺼 두어 연결 시험을 하지 않았습니다(서버 키를 쓰지 않음) — 시험하려면 ${aiOffBy() === 'env' ? '.env의 AI_MODE=off 줄을 지우고 서버를 다시 켠' : '‘서버 AI 끄기’를 푼'} 뒤 다시 누르세요. 설정 저장은 그대로 됩니다.` });
          // 짧은 요청 하나로 연결·형식(JSON)을 확인한다
          const t = Date.now();
          try {
            const llm = llmFrom(value);
            const r = await Promise.race([
              llm.generateJson({ system: '연결 시험입니다.', user: '{"ok":"네"} 형식으로 “네”라고만 답하세요.', schema: { type: 'object', properties: { ok: { type: 'string' } }, required: ['ok'], additionalProperties: false }, name: 'connection_test', effort: 'low' }),
              new Promise((_, no) => setTimeout(() => no(new Error('60초 안에 답이 없습니다')), 60_000)),
            ]);
            return send(res, 200, { ok: true, model: r.model, ms: Date.now() - t });
          } catch (e) {
            // 주소로 닿지 못한 것은 알아듣게 (Ollama 등이 꺼져 있거나 주소가 틀림)
            const msg = /fetch failed|연결하지 못했습니다|ECONNREFUSED|ENOTFOUND|EAI_AGAIN/i.test(e.message + (e.cause?.code ?? '')) ? `${value.baseURL ?? '서버'}에 닿지 못했습니다 — 주소가 맞는지, 그 서버(예: Ollama)가 켜져 있는지 확인하세요` : e.message.split(/\s*[—:]\s*(?=[{<])/)[0].slice(0, 160); // 상대 서버가 돌려준 본문은 보이지 않게
            return send(res, 200, { ok: false, error: msg });
          }
        }
        saveSettings({ llm: value }, { who, what: `AI 모델: ${value.provider} ${value.model || '(기본 모델)'}` });
        return send(res, 200, { ok: true });
      }
      if (req.method === 'POST' && p === '/api/admin/ai-mode') {
        // 서버 AI 끄기 — 서버 키를 쓰지 않고, 자기 키를 연결한 사람만 AI 기능을 쓴다 (.env의 AI_MODE=off면 화면에서 켤 수 없다)
        if (!b.off && aiOffBy() === 'env') return bad(['.env의 AI_MODE=off로 꺼져 있어 화면에서는 켤 수 없습니다 — .env에서 그 줄을 지우고 서버를 다시 켜세요.']);
        saveSettings({ aiOff: b.off ? true : null }, { who, what: b.off ? `서버 AI 끔${byokOff() ? '' : ' — 내 키를 연결한 사람만 AI 사용'}` : '서버 AI 켬' });
        return send(res, 200, { ok: true, aiOff: aiOffBy() });
      }
      if (req.method === 'POST' && p === '/api/admin/hours') {
        const { value, errors } = checkHours(b.hours);
        if (errors.length) return bad(errors);
        saveSettings({ hours: value }, { who, what: '사용 현황 기준 시간' });
        return send(res, 200, { ok: true });
      }
      return send(res, 404, { error: '없는 기관 설정 기능' });
    }
    if (req.method === 'GET' && p === '/api/ordinances') {
      const q = (u.searchParams.get('q') ?? '').trim();
      if (q.length < 2) return send(res, 200, []);
      const home = getHome();
      // 우리 기관 것 먼저 — 시·도는 본청 것이 시·군 조례에 밀려 빠지지 않게
      // 훈령·예규(ELIS)도 뒤에 붙인다 — ‘조례 고치기’에서 학칙 같은 훈령도 고를 수 있게(2026. 12. 8.). ELIS를 못 읽어도 조례 검색은 그대로
      const [ords, dirs] = await Promise.all([searchOwnOrdinances(q, home, { limit: 30 }), searchOrgDirectives(q, home).catch(() => [])]);
      // “킥보드”처럼 주민이 쓰는 말이면 제명 낱말(“개인형 이동장치”)로 찾은 것을 뒤에 붙인다(2026. 12. 14.)
      // 확장 조회는 법제처 1쪽만(검색 한 번에 조회가 최대 3번 더) — 코덱스ㆍ안티그래비티 검토 2026. 12. 15.
      const more = await withEveryday(q, ords, (t) => searchOwnOrdinances(t, home, { limit: 100, maxPages: 1 }));
      return send(res, 200, [...more, ...dirs]);
    }
    // mst: 법제처 자치법규일련번호, 훈령·예규는 “elis:자치법규번호”(getOrdinance가 ELIS에서 읽음)
    const am = p.match(/^\/api\/ordinance\/((?:elis:)?\d+)\/annex\/(\d+)$/);
    if (req.method === 'GET' && am) {
      // 별표·별지 한 건 — 한글 첨부를 받아 문단·표로
      const a = (await getOrdinance(am[1])).annexes[+am[2]];
      if (!a) return send(res, 404, { error: '없는 별표' });
      if (!a.download) return send(res, 200, { title: a.title, blocks: a.text ? [{ type: 'para', text: a.text }] : [] });
      return send(res, 200, { title: a.title, blocks: await getAnnex(a.download), download: a.download });
    }
    // 상위법 확인 — 이 조례가 인용한 법령이 조례 시행일 뒤에 바뀌었는지 (법제처 신구법 비교)
    const um = p.match(/^\/api\/ordinance\/((?:elis:)?\d+)\/upstream$/);
    if (req.method === 'GET' && um) return send(res, 200, await upstreamCheck(um[1]));
    const om = p.match(/^\/api\/ordinance\/((?:elis:)?\d+)$/);
    if (req.method === 'GET' && om) {
      // 조례 본문 보기 — 조·항·호·목으로 나눈 조문
      const ord = await getOrdinance(om[1]);
      const st = structureOrdinance(ord, { glued: true }); // 개정안 만들기와 같은 번호로 보이게
      return send(res, 200, {
        // 별표 본문은 화면이 별표 주소(/api/ordinance/:mst/annex/:i)로 따로 받는다 — 목록에는 이름만
        org: st.org, effective: st.effective, link: st.link,
        annexes: ord.annexes.map((a, i) => ({ i, title: a.title, kind: a.kind })),
        addenda: ord.addenda,
        articles: st.articles.map((a) => ({
          label: `제${a.jo}조${a.joSub ? '의' + a.joSub : ''}`, title: a.title, deleted: a.deleted,
          units: a.units.map((u) => ({ level: u.level, lead: u.lead, text: u.text })),
        })),
      });
    }
    if (req.method === 'GET' && p === '/api/sigungu') {
      const k = u.searchParams.get('sido') ?? '';
      if (!Object.hasOwn(REGIONS, k)) return send(res, 400, { error: '알 수 없는 시·도' });
      // 인증키가 없거나 조회가 안 되면 전국 저장본의 시·군·구 이름으로 (키 없는 PC에서 오류 대신 목록 — 20차 N13)
      if (!lawOc()) return send(res, 200, snapshotSigungu(REGIONS[k].name));
      const live = await listSigungu(k).catch(() => []);
      return send(res, 200, live.length ? live : snapshotSigungu(REGIONS[k].name));
    }
    if (req.method === 'GET' && p === '/api/jobs') {
      // 여러 기관이 함께 쓰는 서버: 우리 기관 작업만 (기관이 적히지 않은 예전 작업은 모두에게)
      const owner = ownerOf(req);
      const exp = expiries([...jobs.values()], { since: keepSince(JOBS) }); // 보관 기간이 지나 지울 때 — 화면이 미리 알린다
      const list = [...jobs.values()].filter((j) => canSee(j, owner)).sort((a, b) => b.started - a.started)
        .map((j) => ({ id: j.id, type: j.type, title: j.title, status: j.status, started: j.started, files: j.result?.files?.length ?? 0, ai: j.ai ?? null, expires: exp.get(j.id) ?? null }));
      return send(res, 200, list);
    }
    const dm = p.match(/^\/api\/jobs\/([a-f0-9]+)$/);
    if (req.method === 'DELETE' && dm) {
      const j = visibleJob(dm[1], ownerOf(req));
      if (!j) return send(res, 404, { error: '없는 작업' });
      // 건강검진은 기관 안에서 함께 보지만 지우는 것은 돌린 사람(표가 같음)이나 그 기관 관리자만
      if (j.owner && j.owner !== ownerOf(req) && !canEditOrg(adminOf(req), j.org)) return send(res, 403, { error: '이 건강검진을 돌린 사람이나 관리자만 지울 수 있습니다' });
      if (j.status === 'running') return send(res, 409, { error: '진행 중인 작업은 지울 수 없습니다' });
      fs.rmSync(j.dir, { recursive: true, force: true });
      jobs.delete(j.id);
      return send(res, 200, { ok: true });
    }
    // 내 AI 키(x-ai-key 등)는 작업을 시작하는 요청과 연결 확인에서만 읽는다 — 그 작업 안에서만 쓰이고 어디에도 적지 않는다
    if (req.method === 'POST' && (p === '/api/jobs' || p === '/api/ai/test')) {
      if (p === '/api/ai/test' && byokOff()) { await readBody(req, 4 * 1024); return send(res, 403, { error: '이 서버는 내 AI 키를 받지 않습니다(운영자 설정).' }); }
      const mine = readPersonalAi(req.headers);
      if (mine.error) return send(res, 400, { error: mine.error });
      if (p === '/api/jobs') { const body = await readJobBody(req); return send(res, 200, await runWithAi(mine.value, () => createJob(body, ownerOf(req)))); }
      await readBody(req, 4 * 1024);
      if (!mine.value) return send(res, 400, { error: '키를 먼저 넣어 주세요.' });
      if (process.env.LLM_REPLAY) return send(res, 200, { ok: false, error: '이 서버는 저장된 AI 답만 쓰는 상태(LLM_REPLAY)라 내 키를 쓰지 않습니다.' });
      try { return send(res, 200, { ok: true, ...(await testAi(personalProvider(mine.value))) }); }
      catch (e) { return send(res, 200, { ok: false, error: redactor(mine.value.apiKey)(/초 안에 답이 없습니다/.test(e.message) ? plainAiError(new Error('ETIMEDOUT')) : e.message) }); }
    }
    const jm = p.match(/^\/api\/jobs\/([a-f0-9]+)$/);
    if (req.method === 'GET' && jm) {
      const j = visibleJob(jm[1], ownerOf(req));
      if (!j) return send(res, 404, { error: '없는 작업' });
      return send(res, 200, { id: j.id, type: j.type, title: j.title, status: j.status, log: j.log, result: j.result, error: j.error, ai: j.ai ?? null, progress: j.status === 'running' ? j.progress ?? null : null, started: j.started, elapsed: (j.finished ?? Date.now()) - j.started });
    }
    // ── 의견·해제 ── 의견 내기·기록 보기는 누구나, 결정(해제·반려·되돌리기)은 관리자 암호로 연 사람만
    if (p === '/api/opinions' || p.startsWith('/api/opinions/')) {
      const org = opinionOrg(u);
      const latest = latestCheckup(org);
      const items = latest ? itemsFor(latest) : new Map();
      if (req.method === 'GET' && p === '/api/opinions') {
        const only = u.searchParams.get('item');
        return send(res, 200, { org, reasons: REASONS, kinds: KIND_LABEL, limits: { text: LIMITS.text, dept: LIMITS.dept, why: LIMITS.why }, adminEnabled: adminEnabled(), checkup: latest ? { date: latest.date, judged: judgedDay(latest) } : null, items: listFor(org, { items, only: only ? String(only).slice(0, 20) : null }) });
      }
      // 화면(검진 결과 숫자 칸)이 그 작업의 숫자에서 뺄 곳 수를 묻는다
      if (req.method === 'GET' && p === '/api/opinions/summary') {
        const id = u.searchParams.get('job') ?? '';
        const j = /^[a-f0-9]+$/.test(id) ? visibleJob(id, ownerOf(req)) : null;
        const r = j?.type === 'checkup' ? readResult(path.join(j.dir, 'output', 'checkup.json')) : latest;
        if (!r?.summary) return send(res, 200, { org, minus: {}, minus3: {}, done: 0, pending: 0 });
        const o = overlayFor(r.home.org, r, { items: itemsFor(r) });
        // 해제한 것을 뺀 세 칸 — 건수와 함께 조례 수도 다시 센다
        const buckets = o.done ? bucketCounts(checkupItems(r).filter((x) => !o.items[x.id]?.done)) : null;
        return send(res, 200, { org: o.org, minus: o.minus, minus3: o.minus3, done: o.done, pending: o.pending, buckets });
      }
      if (req.method === 'GET' && p === '/api/opinions/log') return send(res, 200, { org, kinds: KIND_LABEL, rows: logRows(org, { kind: Object.hasOwn(KIND_LABEL, u.searchParams.get('kind') ?? '') ? u.searchParams.get('kind') : '' }) });
      if (req.method === 'GET' && p === '/api/opinions/log.csv') {
        const kind = Object.hasOwn(KIND_LABEL, u.searchParams.get('kind') ?? '') ? u.searchParams.get('kind') : '';
        return send(res, 200, toCsv(logRows(org, { kind })), 'text/csv; charset=utf-8', { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${fileSafe(org)}_의견_해제_기록.csv`)}` });
      }
      if (req.method === 'POST' && p === '/api/opinions') {
        const b = await readBody(req, 4 * 1024);
        if (!rateOk(clientIp(req))) return send(res, 429, { error: '의견을 너무 자주 보냈습니다. 잠시 뒤 다시 보내 주세요.' });
        const e = submitOpinion(org, b, { items });
        return send(res, 200, { ok: true, at: e.at });
      }
      if (req.method === 'POST' && p === '/api/opinions/decide') {
        const b = await readBody(req, 4 * 1024);
        const ses = adminOf(req);
        if (!ses) return send(res, 401, { error: '총괄만 결정할 수 있습니다 — 관리자 암호로 다시 여세요.' });
        if (!canEditOrg(ses, org)) return send(res, 403, { error: `이 암호는 ${ses.org} 기관 것이라 ${org}의 의견은 결정할 수 없습니다.` });
        const out = decide(org, b, { who: ses.who, items, asOf: judgedDay(latest) });
        return send(res, 200, { ok: true, kind: out.event.kind, ...(out.note ? { note: out.note } : {}) });
      }
      return send(res, 404, { error: '없는 의견 기능' });
    }
    // 전국 현황: 지금까지 검진한 지자체 결과를 모은 숫자 (저장된 결과만 셈, 법제처 조회 없음)
    // 입법예고 모아보기 — 모아 둔 목록(out/notices)을 거른다. 구독 주소(RSS)·달력(ics)도 같은 조건 (src/law/notices.js)
    if (req.method === 'GET' && (p === '/api/notices' || p === '/notices.rss' || p === '/notices.ics')) {
      const g = (k, n = 40) => String(u.searchParams.get(k) ?? '').slice(0, n).trim();
      const data = loadNotices();
      const f = { sido: g('sido', 10), sigungu: g('sigungu', 20), q: g('q', 60), same: g('same', 80), except: g('except', 40), status: u.searchParams.has('status') ? g('status', 10) : 'open', kind: g('kind', 4) };
      const list = queryNotices(data, { ...f, limit: p === '/notices.ics' ? 2000 : 301 });
      const label = `입법예고 ${[f.sido || '전국', f.sigungu, f.q && `‘${f.q}’`].filter(Boolean).join(' ')}`;
      if (p === '/notices.rss') return send(res, 200, noticesRss(list, { title: label, link: `http://${req.headers.host}/notices.html` }), 'application/rss+xml; charset=utf-8');
      if (p === '/notices.ics') return send(res, 200, noticesIcs(list, { title: label }), 'text/calendar; charset=utf-8', { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(label.replace(/[‘’]/g, '') + '.ics')}` });
      return send(res, 200, { updated: data.updated, places: noticePlaces(data), ...(process.env.LAW_OFFLINE || process.env.ELIS === '0' || process.env.NOTICES_AUTO === '0' ? { off: true } : {}), list: list.slice(0, 300), more: list.length > 300 });
    }
    if (req.method === 'GET' && p === '/api/stats') return send(res, 200, buildStats(undefined, { org: getHome().org }));
    // 한꺼번에 검진한 지자체(화면 보고서가 없는 것)의 보고서는 저장된 결과로 그때 만든다
    const sm = p.match(/^\/stats\/report\/(.+)$/);
    if (req.method === 'GET' && sm) {
      const r = batchResult(sm[1]);
      if (!r) return send(res, 404, { error: '그 지자체의 검진 결과가 없습니다' });
      return send(res, 200, withOpinions(renderCheckupReport(r, { ...savedView(r), deptHref: `/stats/dept/${encodeURIComponent(r.home.org)}`, noticesFor: noticeMatcher(loadNotices(), { exceptOrg: r.home.org }) }), r), TYPES['.html'], REPORT_SANDBOX);
    }
    // 부서별 배정표(엑셀) — 저장된 검진 결과로 그때 만든다(src/checkup/dept-sheet.js)
    const dpm = p.match(/^\/stats\/dept\/(.+)$/);
    if (req.method === 'GET' && dpm) {
      const r = batchResult(dpm[1]);
      if (!r) return send(res, 404, { error: '그 지자체의 검진 결과가 없습니다' });
      const name = `${fileSafe(r.home.org)}_부서별배정표_${r.date}.xlsx`;
      return send(res, 200, deptSheetXlsx(r, { items: savedView(r).items }), TYPES['.xlsx'], { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` });
    }
    // 바뀐 것 알림: 우리 기관의 가장 최근 검진을 7일 전 무렵 검진과 견준 것 (저장된 기록만 견줌, 법제처 조회 없음)
    // 조례 만들기 도우미 — 누를 때만 계산한다(새벽 작업에 넣지 않음). 같은 날 다시 부르면 다른 지자체 조회는 저장한 결과를 쓴다
    if (req.method === 'POST' && p === '/api/delegate-kit') {
      const b = await readBody(req, 16 * 1024);
      if (b?.law != null && typeof b.law !== 'string') return send(res, 400, { error: NOT_FORM });
      const law = String(b?.law ?? '').slice(0, 120).trim();
      if (!law) return send(res, 400, { error: '상위법 이름을 적어 주세요' });
      try {
        const kit = kitView(await delegateKit({ law, at: b?.at ? String(b.at).slice(0, 20) : null, on: Array.isArray(b?.on) ? b.on.map(String).slice(0, 200) : null, home: getHome() }));
        return send(res, 200, { kit: { law: kit.law, at: kit.at, noDelegation: !!kit.noDelegation, existing: kit.peers?.existing ?? null, title: kit.draft?.title ?? null, reason: kit.draft?.reason ?? null, laws: kit.mandate.laws, on: kit.mandate.items.filter((x) => x.on).map((x) => ({ id: x.id, law: x.law, at: x.at })) }, html: kitHtml(kit, { app: true }) });
      } catch (e) { return send(res, 400, { error: e.message }); }
    }
    // 필수 자치법규 마련현황(법제처) — 저장본을 보여 주고, 오늘 받은 것이 아니면 하루 한 번 뒤에서 받는다. ‘다시 받기’는 POST (src/law/mandatory.js)
    if (p === '/api/mandatory' && (req.method === 'GET' || req.method === 'POST')) {
      const home = getHome();
      const want = String(u.searchParams.get('place') ?? '').slice(0, 20).trim();
      const place = want || placeOfHome(home);
      const out = (data, extra = {}) => ({ home: home.org, view: data ? mandatoryView(data, place) : null, ...extra });
      if (req.method === 'POST') {
        const had = loadMandatory(home.sidoKey);
        if (had && Date.now() - Date.parse(had.fetchedAt) < 10 * 60e3) return send(res, 200, out(had, { recent: true })); // 10분 안에 받은 것이 있으면 다시 부르지 않음
        try { return send(res, 200, out(await refreshMandatory(home.sidoKey, { force: true }))); }
        catch (e) { mandatoryFail.set(home.sidoKey, kstToday()); return send(res, 200, out(loadMandatory(home.sidoKey), { error: e.message })); }
      }
      let data = null;
      try { data = loadMandatory(home.sidoKey); } catch { data = null; }
      const fetching = !data?.fetchedDay || data.fetchedDay !== kstToday();
      if (fetching && mandatoryFail.get(home.sidoKey) !== kstToday() && process.env.MANDATORY !== '0' && !process.env.LAW_OFFLINE) {
        refreshMandatory(home.sidoKey).catch((e) => { mandatoryFail.set(home.sidoKey, kstToday()); console.error(`필수 자치법규 마련현황을 받지 못함: ${e.message}`); });
        return send(res, 200, out(data, { fetching: true }));
      }
      return send(res, 200, out(data, mandatoryFail.get(home.sidoKey) === kstToday() && !data ? { error: '오늘은 법제처에서 받지 못했습니다. ‘다시 받기’를 눌러 보세요.' } : {}));
    }
    if (req.method === 'GET' && p === '/api/changes') return send(res, 200, changesFor(getHome().org));
    // 법령 개정 감시: 새벽에 계산해 둔 것. 없으면 뒤에서 계산을 시작하고 ‘준비 중’ (정비안·개정안은 만들지 않음)
    if (req.method === 'GET' && p === '/api/law-watch') return send(res, 200, lawWatchFor(getHome().org));
    // 예고 중인 상위법: 새벽에 계산해 둔 것(국회 본회의 통과, 공포 전). 정비안은 만들지 않음
    if (req.method === 'GET' && p === '/api/law-watch-pre') return send(res, 200, preWatchFor(getHome().org));
    const fm = p.match(/^\/jobs\/([a-f0-9]+)\/(.+)$/);
    if (req.method === 'GET' && fm) {
      const file = inside(path.join(JOBS, fm[1], 'output'), fm[2]);
      // 건강검진 보고서는 지금 의견·해제 상태를 겹쳐 내보낸다 — 파일은 그대로 두고 내보낼 때만
      if (file && /조례건강검진_[^/\\]*\.html$/.test(file) && fs.existsSync(file)) {
        const r = readResult(path.join(JOBS, fm[1], 'output', 'checkup.json'));
        if (r?.home?.org) return send(res, 200, withOpinions(fs.readFileSync(file), r), TYPES['.html'], REPORT_SANDBOX);
      }
      return serveFile(res, file, { sandbox: true });
    }
    if (req.method === 'GET') return servePublic(req, res, inside(PUBLIC, p === '/' ? 'index.html' : p));
    send(res, 405, { error: '지원하지 않는 요청' });
  } catch (e) {
    // 파일을 읽고 쓰다 난 오류에는 서버 안 경로가 들어 있다 — 화면에는 내보내지 않고 서버 기록에만
    if (e?.syscall && e.path) { console.error(e.message); return send(res, 400, { error: '서버에서 파일을 읽거나 저장하지 못했습니다. 관리자에게 알려 주세요.' }); }
    send(res, 400, { error: e.message });
  }
}

/** OPEN_BROWSER=1(start.bat·start.command)이면 켜진 뒤 기본 브라우저로 연다 */
function openBrowser() {
  if (!process.env.OPEN_BROWSER) return;
  const url = `http://localhost:${PORT}`;
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

// 검진·작업 계산으로 서버가 몇 초 바쁘면, 끝난 직후 쉬던 연결을 닫다가 그 사이 들어온 다음 요청을 끊는다(ECONNRESET).
// 연결 유지 시간을 넉넉히 두어 화면의 진행 확인 요청이 끊기지 않게 한다.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
loadJobs();
// 입법예고 모아보기 — 켤 때 자료가 하루 넘게 묵었으면 받고, 그 뒤로는 한 시간마다 보아 한국 시각 새벽 5시가 지났는데 오늘 받지 않았으면 받는다
// 시험(LAW_OFFLINE)·ELIS=0·NOTICES_AUTO=0이면 받지 않는다
let noticesBusy = false;
async function noticesTick() {
  if (noticesBusy || process.env.LAW_OFFLINE || process.env.ELIS === '0' || process.env.NOTICES_AUTO === '0') return;
  const kst = new Date(Date.now() + 9 * 3600e3);
  const today = kst.toISOString().slice(0, 10);
  const last = loadNotices().updated;
  const lastKst = last ? new Date(new Date(last).getTime() + 9 * 3600e3).toISOString().slice(0, 10) : null;
  const stale = !last || Date.now() - new Date(last).getTime() > 24 * 3600e3;
  if (!stale && (lastKst === today || kst.getUTCHours() < 5)) return;
  noticesBusy = true;
  try { const r = await refreshNotices({ days: last ? 45 : 60 }); console.log(`입법예고 ${r.count}건 모음(목록 ${r.fetched}, 본문 ${r.detailed})`); }
  catch (e) { console.log(`입법예고를 모으지 못했습니다 — ${e.message}`); }
  finally { noticesBusy = false; }
}
// 보관 기간(기본 13개월)이 지난 접속 기록은 켤 때와 하루에 한 번 지운다
const pruneTick = () => { if (accessLogOn()) for (const n of pruneAccess(ACCESS_DIR)) console.log(`보관 기간이 지난 접속 기록을 지웠습니다 — ${n}`); };
setTimeout(pruneTick, 60_000).unref();
setInterval(pruneTick, 24 * 3600_000).unref();
// 보관 기간(기본 90일)이 지난 작업과 받은 AI 답 — src/keep.js. 저장된 답만 쓰는 서버(LLM_REPLAY)나 따로 정한 폴더(LLM_CACHE_DIR)의 답은 지우지 않는다
const keepTick = () => {
  if (keepTicked(JOBS)) console.log('지난번에 확인한 뒤 14일 넘게 지났습니다. 보관 기간이 지난 작업은 14일 뒤부터 지웁니다(PC 날짜가 맞는지 확인하세요)');
  const since = keepSince(JOBS), n = pruneJobs(jobs, JOBS, { since }) + pruneOrphans(jobs, JOBS, { since });
  const m = process.env.LLM_REPLAY || process.env.LLM_CACHE_DIR ? 0 : pruneAnswers(['llm', 'llm-amend', 'llm-enact'].map(llmCacheDir), { since });
  if (n || m) console.log(`보관 기간(${keepDays()}일)이 지난 작업 ${n}건, 받은 AI 답 ${m}개를 지웠습니다`);
};
setTimeout(keepTick, 60_000).unref();
setInterval(keepTick, 3600_000).unref();
setTimeout(noticesTick, 30_000).unref();
setInterval(noticesTick, 3600_000).unref();
server.on('error', (e) => {
  if (e.code !== 'EADDRINUSE') throw e;
  // 이미 켜져 있으면(두 번 실행) 새로 켜지 않고 화면만 연다 — 단, 그 포트를 쓰는 것이 이 프로그램인지 먼저 확인
  fetch(`http://127.0.0.1:${PORT}/api/status`, { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).then((j) => {
    if (!j || !('lawOc' in j)) throw new Error('다른 프로그램');
    console.log(`이미 실행 중입니다 — http://localhost:${PORT}`);
    openBrowser();
  }).catch(() => {
    console.error(`${PORT}번 포트를 다른 프로그램이 쓰고 있습니다. 다른 포트로 켜세요: PORT=${PORT + 1} npm start (윈도우 명령 프롬프트: set PORT=${PORT + 1} 후 npm start 또는 start.bat)`);
    process.exitCode = 1;
  }).finally(() => setTimeout(() => process.exit(process.exitCode ?? 0), 500));
});
server.listen(PORT, HOST, () => {
  openBrowser();
  const s = status();
  console.log(`법제비서(규정 제·개정 에이전트) — http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(s.aiOff ? `  AI: 서버 AI 꺼짐(${s.aiOff === 'env' ? '.env AI_MODE=off' : '기관 설정'}) — 서버 키는 쓰지 않음 · ${byokOff() ? '' : '화면에서 내 키를 연결한 사람만 AI 사용 · '}예시는 저장된 AI 답` : `  ${s.llm ? aiModeLine({ name: s.llm.provider, model: s.llm.model }) : `AI: 미설정${s.llmError ? ` (${s.llmError})` : ''} — 규칙 기능만`}`);
  console.log(`  법제처 API: ${s.lawOc ? '연결 키 있음' : s.lawSnapshot ? `키 없음 — 저장본(${dotDate(s.lawSnapshot.date)} 기준)으로 대전광역시·충청북도 예시 흐름만 동작` : '키 없음 (.env LAW_OC) — 영향·조례 기능 제한'}`);
  if (byokOff()) console.log('  내 AI 키: 받지 않음(.env BYOK=off) — 화면에서 내 AI 키 칸을 감춤');
  const weak = weakAdminKey();
  if (weak) console.warn(`  ⚠ ${weak}`);
  if (HOST === '0.0.0.0') lanNotice();
  // 키 없는 PC: 첫 작업(검진)이 저장본 36MB를 푸느라 6초쯤 멈추지 않게 켜질 때 미리 풀어 둔다
  if (!s.lawOc && s.lawSnapshot) setImmediate(warmSnapshot);
});

/**
 * 내부망 공유(HOST=0.0.0.0)로 켰을 때 — 다른 PC가 열 주소(이 PC의 IPv4)와 방화벽 안내
 * 다른 PC는 IP 주소로 열어야 한다(hostOk가 IP 모양 Host만 받음). 컴퓨터 이름으로 열려면 ALLOWED_HOSTS에 그 이름
 */
function lanNotice() {
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter((a) => a && (a.family === 'IPv4' || a.family === 4) && !a.internal && !a.address.startsWith('169.254.'))
    .map((a) => a.address);
  if (ips.length) for (const ip of [...new Set(ips)]) console.log(`  다른 PC에서: http://${ip}:${PORT}`);
  else console.log('  다른 PC에서: 이 PC의 내부망 IP 주소를 찾지 못했습니다 — 망 연결을 확인하세요 (윈도우는 ipconfig로 IPv4 주소 확인)');
  console.log('  ※ 로그인이 없어 같은 망의 누구나 쓸 수 있습니다 — 신뢰할 수 있는 내부망에서만 쓰세요');
  if (adminEnabled() && !String(process.env.ADMIN_ALLOW_IPS ?? '').trim() && !otpEnabled()) console.log('  ※ 관리자 기능을 암호만으로 열 수 있습니다 — .env에 ADMIN_ALLOW_IPS(관리자 PC)를 적거나 npm run admin-otp로 2단계 인증을 켜세요');
  console.log(`  ※ 다른 PC에서 안 열리면 방화벽 때문일 수 있습니다 — 윈도우는 처음 켤 때 뜨는 “Windows 보안 경고”에서 Node.js를 ‘개인 네트워크’로 허용(또는 전산 담당에게 ${PORT}번 포트 허용 요청)`);
  console.log(`  ※ 주소는 IP 숫자로 엽니다 — 컴퓨터 이름(http://이름:${PORT})으로 열려면 .env에 ALLOWED_HOSTS=이름`);
}
