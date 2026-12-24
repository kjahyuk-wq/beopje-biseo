/**
 * 자치법규정보시스템(ELIS, www.elis.go.kr) — 지자체 훈령·예규
 * 법제처 자치법규 API에는 지자체 훈령·예규가 들어 있지 않다(knd 30003 훈령·30004 예규 모두 0건, 2026. 10. 26. 대전 실측).
 * ELIS는 공식 OPEN API가 없어 화면과 같은 폼 요청(세션 쿠키 + CSRF 토큰)으로 목록·본문을 읽는다. 인증키는 필요 없다.
 * 화면 구조가 바뀌면 읽기가 실패할 수 있어, 실패해도 건강검진 본 결과에는 영향이 없게 따로 다룬다 (ELIS=0이면 아예 안 씀).
 *
 * 캐시·저장본은 법제처 조회와 같은 규칙: out/.cache/elis/<sha1>.json(12시간), LAW_CACHE_ANY=1이면 오래돼도,
 * LAW_OFFLINE=1이거나 법제처 키가 없으면 지난 조회·묶음 저장본(snapshot/elis.json.gz)만, LAW_RECORD=1이면 쓴 열쇠를 out/law-record.txt에 “elis:” 붙여 적는다.
 * 접속이 안 되면 10분 동안 다시 시도하지 않는다(바깥 요청이 막힌 기관망에서 본문마다 기다리지 않게).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { lawOc, charOf } from './api.js';
import { writeWhole, readWhole } from '../config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CACHE_DIR = path.join(process.env.LAW_CACHE_DIR ? path.resolve(process.env.LAW_CACHE_DIR) : path.join(ROOT, 'out', '.cache'), 'elis');
const CACHE_TTL = 12 * 60 * 60 * 1000;
const HOST = 'https://www.elis.go.kr';
const UA = 'regulation-agent/0.1';
export const ELIS_SNAPSHOT = path.join(ROOT, 'snapshot', 'elis.json.gz');
const RECORD_FILE = path.join(ROOT, 'out', 'law-record.txt');

/** ELIS 시·도 코드 (검색 화면의 시·도 선택값, 2026. 10. 26. 실측) — 열쇠는 api.js REGIONS와 같다 */
const ELIS_CTPV = { 서울: '11', 전남광주: '12', 부산: '26', 대구: '27', 인천: '28', 대전: '30', 울산: '31', 세종: '36', 경기: '41', 강원: '42', 충북: '43', 충남: '44', 전북: '52', 경북: '47', 경남: '48', 제주: '50' };
/** 자치법규 종류 라디오(ordnRuleSe) 값 */
const KIND_CODE = { 훈령: '02', 예규: '03' };

export const elisEnabled = () => process.env.ELIS !== '0';
/** 저장본에 없는 조회 — 검진 보고서는 이 말로 “다시 해 보세요”가 아니라 “저장본에 없음”을 안내한다 */
const NOT_SAVED = '이 PC의 훈령·예규 저장본에 없습니다 — 키 없이 도는 PC는 저장본(대전광역시·충청북도)만 씁니다';

let snap;
function snapshot() {
  if (snap !== undefined) return snap;
  try { snap = JSON.parse(zlib.gunzipSync(fs.readFileSync(ELIS_SNAPSHOT)).toString('utf8')); } catch { snap = null; }
  return snap;
}
/** 저장본 날짜 (없으면 null) */
export const elisSnapshotDay = () => snapshot()?.date ?? null;

/** 화면 HTML 조각 → 글자 (블록 끝은 줄바꿈) */
function htmlText(html) {
  const ent = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', middot: '·', hellip: '…' };
  return String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<\/(p|div|tr|li)>|<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, d) => charOf(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => charOf(parseInt(h, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ent[n] ?? m)
    .split('\n').map((l) => l.replace(/[ \t ]+/g, ' ').trim()).filter(Boolean).join('\n');
}

// 세션: 쿠키 + CSRF 토큰. 10분 지나거나 오류 안내 페이지가 오면 다시 연다
const session = { cookies: new Map(), csrf: null, openedAt: 0 };
const cookieHeader = () => [...session.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
function absorb(res) {
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const pair = c.split(';')[0], i = pair.indexOf('=');
    if (i > 0) session.cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
}
let last = 0;
// 공공 누리집이라 요청 간격 0.6초
async function throttle() {
  const wait = last + 600 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
}
// 접속이 안 되면(바깥 요청이 막힌 기관망 등) 10분 동안은 다시 시도하지 않고 바로 저장본으로 — 본문마다 기다리면 수십 분이 걸린다
let downUntil = 0;
async function open(force = false) {
  if (Date.now() < downUntil) throw new Error('ELIS에 닿지 않습니다 — 인터넷·기관망 설정을 확인하세요');
  if (!force && session.csrf && Date.now() - session.openedAt < 10 * 60 * 1000) return;
  await throttle();
  let res;
  try {
    res = await fetch(HOST + '/allalr/allAlrList', { headers: { 'User-Agent': UA, 'Accept-Language': 'ko' }, signal: AbortSignal.timeout(8000) });
  } catch (e) {
    downUntil = Date.now() + 10 * 60 * 1000;
    throw new Error(`ELIS에 닿지 않습니다 — ${e.name === 'TimeoutError' ? '응답 없음' : e.message}`);
  }
  if (!res.ok) throw new Error(`ELIS 접속 실패: HTTP ${res.status}`);
  absorb(res);
  const m = (await res.text()).match(/name="_csrf"\s+value="([^"]+)"/);
  if (!m) throw new Error('ELIS 화면에서 CSRF 토큰을 찾지 못했습니다 — 사이트 구조가 바뀌었을 수 있습니다');
  session.csrf = m[1];
  session.openedAt = Date.now();
}
const broken = (html) => /자치법규정보시스템 오류안내/.test(html) || !/name="_csrf"/.test(html);
// 요청은 한 줄로 세운다 — 여러 작업(두 기관 검진)이 함께 돌아도 0.6초 간격을 지키고,
// 한쪽이 세션을 다시 여는(open(true)) 사이 다른 쪽 요청이 바뀐 CSRF 토큰으로 나가지 않게 (법제처 쪽 api.js gate와 같은 방식)
let line = Promise.resolve();
function request(method, pathname, form) {
  const turn = line.then(() => requestNow(method, pathname, form));
  line = turn.catch(() => {});
  return turn;
}
async function requestNow(method, pathname, form) {
  for (let attempt = 0; attempt < 2; attempt++) {
    await open(attempt > 0);
    await throttle();
    const headers = { 'User-Agent': UA, Referer: HOST + '/allalr/allAlrList', Cookie: cookieHeader() };
    let url = HOST + pathname, body;
    if (method === 'POST') {
      Object.assign(headers, { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-CSRF-TOKEN': session.csrf });
      body = new URLSearchParams({ _csrf: session.csrf, ...form });
    } else url += '?' + new URLSearchParams(form);
    const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`ELIS 조회 실패: HTTP ${res.status}`);
    absorb(res);
    const html = await res.text();
    // 세션이 끊기면 HTTP 200으로 오류 안내 페이지를 준다 — 빈 결과로 읽지 않게 세션을 새로 열어 한 번 더
    if (!broken(html)) return html;
  }
  throw new Error('ELIS가 오류 안내 페이지를 돌려줬습니다 — 잠시 뒤 다시 해 보세요');
}

/** 캐시·저장본을 거쳐 parse(html) 결과를 돌려준다 */
async function cached(key, fetchHtml, parse) {
  const sha = crypto.createHash('sha1').update(key).digest('hex');
  if (process.env.LAW_RECORD) { fs.mkdirSync(path.dirname(RECORD_FILE), { recursive: true }); fs.appendFileSync(RECORD_FILE, 'elis:' + sha + '\n'); }
  const file = path.join(CACHE_DIR, sha + '.json');
  // 법제처 키가 없는 PC도 저장본만 — ELIS는 키가 없어도 닿지만, 키 없는 PC의 건강검진은 법제처 저장본(대전)으로 돌므로
  // 훈령·예규도 같은 저장본으로 맞춘다(문서의 숫자와 같게, 인터넷 사정에 따라 오래 걸리지 않게)
  const offline = !!process.env.LAW_OFFLINE || !lawOc();
  const st = !process.env.LAW_OFFLINE && fs.statSync(file, { throwIfNoEntry: false });
  if (st && (process.env.LAW_CACHE_ANY || Date.now() - st.mtimeMs < CACHE_TTL)) { const kept = readWhole(file); if (kept !== undefined) return kept; }
  const saved = () => (st ? readWhole(file) : undefined) ?? snapshot()?.data[sha] ?? null;
  if (offline) {
    const s = saved();
    if (s) return s;
    throw new Error(NOT_SAVED);
  }
  try {
    const out = parse(await fetchHtml());
    writeWhole(file, JSON.stringify(out));
    return out;
  } catch (e) {
    const s = saved();
    if (s) return s;
    throw e;
  }
}

/** 목록 표의 행 — fnSrchDtls('자치법규번호','이력번호')가 있는 줄만 (검색 폼 표와 가르려고) */
export function parseList(html) {
  // “총 N건”이 없으면 목록 화면이 아니다(화면 구조가 바뀜) — 0건으로 읽어 “훈령·예규 없음”처럼 보이지 않게, 캐시에도 쓰지 않게 오류로
  const totalM = html.match(/총\s*<span>([\d,]+)<\/span>\s*건/);
  if (!totalM) throw new Error('ELIS 목록 화면을 읽지 못했습니다 — 화면 구조가 바뀌었을 수 있습니다');
  const total = Number(totalM[1].replace(/,/g, ''));
  const rows = [];
  for (const m of html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const tr = m[1];
    const link = tr.match(/fnSrchDtls\('([^']*)','([^']*)'\)/);
    if (!link) continue;
    const td = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((t) => htmlText(t[1]).replace(/\n/g, ' '));
    const name = tr.match(/fnSrchDtls\([^)]*\);\s*return false;">([\s\S]*?)<\/a>/);
    rows.push({
      alrNo: link[1], histNo: link[2], org: td[0] ?? '', name: name ? htmlText(name[1]).replace(/\n/g, ' ') : td[1] ?? '',
      revisedAt: td[2] ?? '', kind: td[3] ?? '', revision: td[4] ?? '', department: td[5] ?? '',
      current: /class="tagset[^"]*">현</.test(tr),
    });
  }
  if (total > 0 && !rows.length) throw new Error('ELIS 목록에서 훈령·예규 줄을 읽지 못했습니다 — 화면 구조가 바뀌었을 수 있습니다');
  return { total, rows };
}

/** 여는 <div> 바로 뒤 글에서 짝이 맞는 </div>까지 — 조문 안에 표를 감싼 <div>가 있으면 그 뒤 항ㆍ호가 잘리던 것(2026. 12. 24.) */
function innerDiv(s) {
  let depth = 1;
  for (const m of s.matchAll(/<(\/?)div\b[^>]*>/gi)) { depth += m[1] ? -1 : 1; if (!depth) return s.slice(0, m.index); }
  return s.split('</div>')[0]; // 짝이 안 맞는 화면 — 예전처럼 첫 </div>까지
}
/** 본문 화면 → 조문 (자치법규 본문과 같은 모양: 조 머리 “제3조(구성)”부터 조 끝까지) */
export function parseBody(html) {
  const head = html.match(/<div class="title-area">\s*<strong class="tit">([\s\S]*?)<\/strong>/);
  const articles = [];
  for (const c of html.split(/<div class="txt" id="\d+">/).slice(1)) {
    const inner = innerDiv(c);
    const text = htmlText(inner);
    if (!text) continue;
    const label = htmlText(inner.match(/<strong class="color-jo">([\s\S]*?)<\/strong>/)?.[1] ?? '');
    const no = label.match(/^제\s*(\d+)\s*조(?:\s*의\s*(\d+))?/);
    if (!no) continue; // 장·절 제목, 부칙 머리
    const jo = +no[1], joSub = +(no[2] ?? 0);
    articles.push({ jo, joSub, label: `제${jo}조${joSub ? '의' + joSub : ''}`, title: label.match(/\(([^)]*)\)/)?.[1] ?? '', text: text.replace(/\n/g, ' ') });
  }
  if (!articles.length) {
    // 본문 화면 대신 첫 화면을 돌려주는 문서가 있다(「대전광역시 비상대비훈련 예규」 — 비공개로 보임). 본문 화면인데 조문이 없으면 구조가 바뀐 것
    if (!/<title>[^<]*자치법규 본문/.test(html)) return { name: '', articles: [], hidden: true };
    throw new Error('ELIS 본문 화면에서 조문을 찾지 못했습니다 — 화면 구조가 바뀌었을 수 있습니다');
  }
  return { name: head ? htmlText(head[1]).replace(/\n/g, ' ') : '', articles };
}

/**
 * 한 기관의 현행 훈령·예규 목록
 * @param home { org, sidoKey }
 * @returns [{ alrNo, histNo, name, kind, org, revisedAt, department }] — 그 시·도가 ELIS에 없으면 null
 */
export async function listOrgDirectives(home) {
  const ctpv = ELIS_CTPV[home.sidoKey];
  if (!ctpv) return null;
  const out = new Map();
  for (const [kind, se] of Object.entries(KIND_CODE)) {
    for (let page = 1; page <= 200; page++) {
      // nwYn 1 = 현행만, 개정일 역순. 시·도 코드만 주면 소속 시·군·구 것까지 오므로 기관명으로 거른다
      const form = { ctpvCd: ctpv, sggCd: '', ordnRuleSe: se, srchTabSe: 'alrNm', srchKwd: '', jrsdDeptNm: '', pageSize: '100', curPage: String(page), nwYn: '1', sortSe: 'rvsn_ymd', sortType: 'desc', menuNm: 'allAlr' };
      const { total, rows } = await cached('list|' + JSON.stringify(form), () => request('POST', '/allalr/allAlrList', form), parseList);
      for (const r of rows) {
        if (!r.current || r.org.replace(/\s+/g, '') !== home.org.replace(/\s+/g, '') || out.has(r.alrNo)) continue;
        out.set(r.alrNo, { alrNo: r.alrNo, histNo: r.histNo, name: r.name, kind, org: r.org, revisedAt: r.revisedAt, department: r.department });
      }
      if (!rows.length || page * 100 >= total) break;
    }
  }
  return [...out.values()];
}

/**
 * ELIS 본문은 법령 이름·조 번호를 고리로 감싸며 띄어쓰기를 덧붙인다 — “「 지방공무원 복무규정」 제7조의6 에 따른”.
 * 개정문·대비표에 그대로 실리지 않게 낫표 안쪽 빈칸과 조·항·호 번호 뒤 조사 앞 빈칸만 뺀다(“및” 같은 낱말 앞 빈칸은 둔다)
 */
export const tidyElis = (t) => String(t ?? '')
  .replace(/「\s+/g, '「').replace(/\s+」/g, '」')
  .replace(/((?:제\d+(?:조|항|호|목)(?:의\d+)?)+)\s+(?=(?:에서|에는|에도|에|의|를|을|과|와|으로|로|부터|까지|은|는)(?=[\s,.)」]|$))/g, '$1');

/** 훈령·예규 본문 — getOrdinance와 같은 모양 (mst는 “elis:자치법규번호”) */
export async function getDirective(item) {
  const form = { alrNo: item.alrNo, histNo: item.histNo, menuNm: 'allAlr', curPage: '1', listCnt: '10' };
  const body = await cached(`body|${item.alrNo}|${item.histNo}`, () => request('GET', '/allalr/selectAlrBdtOne', form), parseBody);
  return {
    mst: 'elis:' + item.alrNo, name: body.name || item.name, kind: item.kind, org: item.org, department: item.department ?? '',
    effective: item.revisedAt ?? '', articles: body.articles.map((a) => ({ ...a, text: tidyElis(a.text) })), hidden: !!body.hidden, chapters: [], annexes: [], addenda: [], source: 'ELIS',
    link: `${HOST}/allalr/selectAlrBdtOne?alrNo=${item.alrNo}&histNo=${item.histNo}&menuNm=allAlr`,
  };
}

/**
 * 우리 기관 훈령·예규를 제명으로 찾기 — 조례 검색 결과와 같은 모양(mst는 “elis:자치법규번호”), 정확히 같은 제명 먼저
 * 화면의 ‘조례 고치기’에서 훈령도 고를 수 있게(2026. 12. 8.)
 */
export async function searchOrgDirectives(query, home, { limit = 10 } = {}) {
  if (!elisEnabled()) return [];
  const list = (await listOrgDirectives(home)) ?? [];
  const key = String(query ?? '').replace(/\s+/g, '');
  if (!key) return [];
  const flat = (s) => s.replace(/\s+/g, '');
  return list.filter((x) => flat(x.name).includes(key))
    .sort((a, b) => (flat(b.name) === key) - (flat(a.name) === key))
    .slice(0, limit)
    .map((x) => ({ mst: 'elis:' + x.alrNo, name: x.name, org: x.org, kind: x.kind, effective: x.revisedAt ?? '', department: x.department ?? '', directive: true }));
}

// ── 훈령·예규의 별표·별지 첨부(2026. 12. 11.) ────────────────────────────────────────────
// 법제처에는 훈령·예규 첨부가 없다. ELIS 본문 화면의 첨부 목록 fnAttListDown('자치법규번호','이력번호','001')과
// 화면과 같은 2단계 내려받기(attListDownAajx 사전 확인 → attListDown)로 한글 파일을 받는다(daejeon-law-mcp와 같은 방법).
// 본문 캐시(body|…)는 그대로 두고 첨부 목록은 따로 캐시한다 — 저장본·지난 캐시와 열쇠가 섞이지 않게

/** 본문 화면의 첨부 목록 — [{ seq, title }] (ELIS 이름표 “[서식 ] 별지 2”의 앞 구분 표시는 뗀다) */
export function parseAttachments(html) {
  // 화면에 같은 첨부 고리가 두 번(목록·버튼) 걸려 있다 — 순번으로 한 번만(학칙 실측, 2026. 12. 11.)
  const out = [];
  for (const m of String(html).matchAll(/fnAttListDown\('([^']+)','([^']*)','([^']+)'\)[^>]*>([\s\S]*?)<\/a>/g)) {
    if (out.some((x) => x.seq === m[3])) continue;
    out.push({ seq: m[3], title: htmlText(m[4]).replace(/\n/g, ' ').replace(/^\[[^\]]*\]\s*/, '') || '별표' });
  }
  return out;
}

/** ELIS 주소(ord.link)에서 자치법규번호·이력번호 */
const idsOf = (ord) => {
  const alrNo = String(ord?.mst ?? '').replace(/^elis:/, '');
  const histNo = String(ord?.link ?? '').match(/histNo=(\d+)/)?.[1] ?? '';
  return alrNo && histNo ? { alrNo, histNo } : null;
};

/**
 * 훈령·예규의 첨부(별표·별지) — 법제처 조례의 ord.annexes와 같은 모양 [{ title, kind, download: 'elis:번호/이력/순번' }]
 * ELIS 본문이 아니거나 목록을 못 읽으면 빈 배열
 */
export async function directiveAttachments(ord) {
  const ids = idsOf(ord);
  if (!ids || !elisEnabled()) return [];
  const form = { alrNo: ids.alrNo, histNo: ids.histNo, menuNm: 'allAlr', curPage: '1', listCnt: '10' };
  const list = await cached(`att|${ids.alrNo}|${ids.histNo}`, () => request('GET', '/allalr/selectAlrBdtOne', form), parseAttachments).catch(() => []);
  return list.map((x) => ({ title: x.title, kind: /^별\s*표/.test(x.title) ? '별표' : '서식', download: `elis:${ids.alrNo}/${ids.histNo}/${x.seq}` }));
}


/** 첨부 파일 받기 — “elis:번호/이력/순번”. 받은 파일은 캐시(out/.cache/elis/att-*.bin), 인터넷을 쓰지 않는 설정이면 캐시만 */
export async function getElisAttachment(ref) {
  const m = String(ref).match(/^elis:(\d+)\/(\d+)\/(\d+)$/);
  if (!m) throw new Error('ELIS 첨부 주소가 아닙니다');
  const [, alrNo, histNo, seq] = m;
  const file = path.join(CACHE_DIR, `att-${alrNo}-${histNo}-${seq}.bin`);
  if (fs.existsSync(file)) return fs.readFileSync(file);
  if (process.env.LAW_OFFLINE || !elisEnabled()) throw new Error('이 첨부 파일은 저장본에 없습니다 (인터넷으로 받지 않음)');
  const run = line.then(async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      await open(attempt > 0);
      await throttle();
      const pre = await fetch(HOST + '/allalr/attListDownAajx', {
        method: 'POST', signal: AbortSignal.timeout(30000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-CSRF-TOKEN': session.csrf, 'X-Requested-With': 'XMLHttpRequest', Referer: HOST + '/allalr/allAlrList', 'User-Agent': UA, Cookie: cookieHeader() },
        body: new URLSearchParams({ _csrf: session.csrf, alrNo, histNo, attlistSn: seq }),
      });
      absorb(pre);
      const ok = (await pre.text()).trim();
      if (!pre.ok || !ok || /^(false|null)$/i.test(ok) || broken(ok) && /<html/i.test(ok)) { if (attempt) throw new Error('ELIS가 첨부 내려받기를 허용하지 않았습니다'); continue; }
      await throttle();
      const res = await fetch(HOST + '/allalr/attListDown?' + new URLSearchParams({ alrNo, histNo, attlistSn: seq, chkTime: chkTime() }), { headers: { Referer: HOST + '/allalr/allAlrList', 'User-Agent': UA, Cookie: cookieHeader() }, signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error('ELIS 첨부 내려받기 실패: HTTP ' + res.status);
      absorb(res);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 20 * 1024 * 1024) throw new Error('첨부 파일이 너무 큽니다');
      if (/^\s*</.test(buf.subarray(0, 64).toString('latin1'))) throw new Error('ELIS가 파일 대신 화면을 돌려줬습니다');
      writeWhole(file, buf);
      return buf;
    }
    throw new Error('ELIS 첨부를 받지 못했습니다');
  });
  line = run.catch(() => {});
  return run;
}

/** “elis:자치법규번호” → 본문(getDirective) — 차수(histNo)는 우리 기관 목록에서 찾는다 */
export async function getDirectiveByMst(mst, home) {
  const alrNo = String(mst).replace(/^elis:/, '');
  const item = ((await listOrgDirectives(home)) ?? []).find((x) => x.alrNo === alrNo);
  if (!item) throw new Error(`${home.org} 훈령·예규에서 ${alrNo}번을 찾지 못했습니다.`);
  return getDirective(item);
}

/** 입법예고 모아보기(src/law/notices.js)가 같은 세션·요청 줄을 쓴다 — 0.6초 간격과 세션 다시 열기를 함께 지키려고 */
export { request as elisRequest, htmlText as elisText };

/** ELIS 화면의 fnMakeIntervalDate()와 같은 꼴: 'chkTime_' + 연월일시분초 */
const chkTime = () => { const d = new Date(); return 'chkTime_' + d.getFullYear() + (d.getMonth() + 1) + d.getDate() + d.getHours() + d.getMinutes() + d.getSeconds(); };
/**
 * 입법예고 붙임 파일 받기 — 화면과 같은 두 단계: 확인(attListDownAajx) → 파일(attFileDown.do). 요청 줄을 함께 쓴다.
 * adFileNm·realFileNm은 상세 화면의 fnFileDown('보이는 이름','저장 이름') 그대로. 너무 큰 파일(10MB 넘음)은 받지 않는다
 */
export function elisNoticeFile(adFileNm, realFileNm) {
  const turn = line.then(async () => {
    await open();
    await throttle();
    const pre = await fetch(HOST + '/lgsltntc/attListDownAajx', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-CSRF-TOKEN': session.csrf, 'X-Requested-With': 'XMLHttpRequest', 'User-Agent': UA, Referer: HOST + '/lgsltntc/lgsltNtcDtl', Cookie: cookieHeader() },
      body: new URLSearchParams({ _csrf: session.csrf, adFileNm, realFileNm }), signal: AbortSignal.timeout(15000),
    });
    absorb(pre);
    const ok = (await pre.text()).trim();
    if (!pre.ok || !ok || /^(?:false|null)$/i.test(ok)) throw new Error('ELIS가 붙임 내려받기를 허용하지 않았습니다');
    await throttle();
    const res = await fetch(`${HOST}/lgsltntc/attFileDown.do?${new URLSearchParams({ adFileNm, realFileNm, chkTime: chkTime() })}`, { headers: { 'User-Agent': UA, Referer: HOST + '/lgsltntc/lgsltNtcDtl', Cookie: cookieHeader() }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`ELIS 붙임 내려받기 실패: HTTP ${res.status}`);
    absorb(res);
    if (+(res.headers.get('content-length') ?? 0) > 10 * 1024 * 1024) throw new Error('붙임이 너무 큽니다');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 10 * 1024 * 1024) throw new Error('붙임이 너무 큽니다');
    return buf;
  });
  line = turn.catch(() => {});
  return turn;
}
