/**
 * 입법예고 검토(의견조회 회신) 정답지(골든셋) 채점 — 사례마다 지어 만든 입법예고안(개정문 + 신ㆍ구조문대비표)과
 * 작은 기관(자치법규 몇 건)을 꾸려, 검토 한 번(src/pipeline/review.js runReview)이 하는 일을 그대로 돌린다:
 *   의안 나누기(splitBill) → 개정문 읽기(parseAmendment) → 대비표 읽기·대조(parseCompareTables·verifyBill)
 *   → 영향 자치법규 찾기(findImpact) → 의견 초안(writeOpinion, AI 없음) → 회신 판정(report/html.js verdict)
 * 한글 파일에서 글을 뽑는 단계(extractBlocks)만 건너뛴다 — 실제 입법예고 파일은 저장소에 넣지 않는다.
 *
 * 정답지: test/gold/opinion/*.json  { group(묶음 이름), basis(묶음 근거), law?(묶음 기본 법령 이름), lib?: { 열쇠: 자치법규 }, cases: [사례…] }
 * 사례: id, title, basis(근거 — 행정절차법ㆍ지방자치법 조항, 법제처 「법령 입안ㆍ심사 기준」, 「자치법규 입안 길라잡이」 쪽. 근거가 없으면 “우리 판단”), expect, 그리고
 *   home?: 기관(기본 ‘대전광역시’)
 *   bill: { law?(없으면 묶음의 law), kind?: '일부'(기본) | '전부' | '제정' | '폐지', lines: [개정문 줄 | { box: [줄…] }(한 칸 표에 담긴 본문)…],
 *           title?(의안 제목), head?(개정문 머리 줄 — 일괄개정안의 “제1조(○○법의 개정) ○○법 일부를 다음과 같이 개정한다.”),
 *           table?: [[현행 줄들, 개정안 줄들]…]  신ㆍ구조문대비표 행(없으면 바뀌지 않는 조 한 줄만 든 표를 붙인다 — 대비표 없는 파일은 검토가 건너뛰므로),
 *           noTable?: true(대비표 없이), addenda?: [부칙 줄…], reason?: [제안이유 줄…], promulgated?: '법률 제12345호'(이미 공포된 개정) }
 *   ords: [자치법규…]  이 사례의 기관이 가진 자치법규(법제처 본문검색 후보 노릇)
 *     '열쇠'                묶음 lib의 자치법규
 *     { name, org?(기본 기관), articles: [{ label?(없으면 제1조부터), title, text }] }
 *     { real: '대전광역시 ○○ 조례' }  받아 둔 저장본의 실제 자치법규 — 저장본이 없으면 사례를 건너뛴다
 *   laws?: { 법령 이름: { articles: [{ label, title, text }] } }  법령 현행 본문(getLaw 대신 — 시행령 별표를 정한 조를 찾을 때). 없으면 getLaw는 null
 *   deadline?: { text, noticedAt?, want: 'YYYY-MM-DD' | null }  입법예고 글에서 의견 제출 기한 읽기(src/law/notices.js deadlineIn) — bill 대신
 *   expect:
 *     ops: [{ type, loc?, to?, part?, pairs?, body?(정규식), bodyNot?(정규식) }]  개정문을 이 동작들로 읽어야 한다(수도 같아야 한다. opsLoose: true면 더 있어도 됨)
 *          type: replace 글 바꿈(문구 삭제는 새 글이 빈 글) | delete | insert | rewrite 고쳐 씀 | move 번호 이동 | rename 제명 | annex 별표ㆍ서식 | unknown
 *     notOps: [{ … }]   이렇게 읽으면 안 된다
 *     impact:
 *       has: [{ ord(자치법규 이름 정규식), art?(그 조례의 조), grade: '높음' | '중간' | '낮음', reason?(정규식) }]
 *            그 등급 이상으로 짚어야 한다. 못 짚으면 ‘놓침’, 낮게 짚으면 ‘놓침(낮게 짚음)’ — 놓침 금지
 *       notHigh: [{ ord, art? }]  ‘높음’(인용 문구를 고쳐야 함)으로 뜨면 오탐 — 중간ㆍ낮음으로 낮춰 보이는 것은 허용
 *       notFlag: [{ ord, art? }]  ‘중간’ 이상으로 뜨면 오탐 — 낮음ㆍ무관은 허용
 *       absent: [{ ord }]         이 법을 인용하지 않은 자치법규 — 영향 목록에 아예 없어야 한다
 *     local:  지방자치단체에 닿는 개정 조항(조례 위임, 사무ㆍ재정 부담) — 회신 의견ㆍ참고ㆍ‘지자체를 직접 언급하는 조항’ 어디든 보여야 한다
 *       has: [{ loc(개정 조항), text?(정규식), todo?(정규식 — 할 일을 알리는 글: 조례 제정ㆍ정비 등) }]  못 보이면 ‘놓침’, 보였으나 todo 글이 없으면 ‘할 일 안 알림’
 *       none: true   지방자치단체와 상관없는 개정 — 이런 항목이 하나도 없어야 한다(있으면 ‘오탐(지자체 언급)’)
 *     opinion:  회신 의견 초안(서식에 들어갈 행)
 *       rows: [{ text(정규식), label? }]  이런 의견 행이 있어야 한다(없으면 ‘의견 빠짐’)
 *       rowsNot: [{ text }]              의견 행에 이런 글이 있으면 안 된다
 *       noRows: true                     회신 의견이 없어야 한다(있으면 ‘헛의견’)
 *       verdict: 'reply' 회신 필요 | 'check' 회신 여부 확인 | 'none' 의견 없음 | 'done' 공포됨  (배열이면 그 가운데 하나)
 *       skipped: 정규식                   안내 글(“의견 없음 — 회신 불필요” 등)
 *     자구 지적(오기ㆍ대비표 불일치ㆍ깨진 글자)이 의견 행에 섞이면 사례마다 늘 실패로 본다(‘자구 섞임’) — 회신 의견에는 내용만.
 *
 * 네트워크는 막고(fetch 차단) AI는 부르지 않는다. 법제처 조회는 test/gold/opinion-api.js가 대신한다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as nodeModule from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.env.LAW_CACHE_ANY ??= '1';
process.env.ELIS = '0';
process.env.JURISDICTION ??= '대전광역시';
globalThis.fetch = async () => { throw new Error('정답지 채점은 네트워크를 쓰지 않습니다(저장본에 없음)'); };

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const GOLD_DIR = path.join(HERE, 'opinion');
const REAL = pathToFileURL(path.join(HERE, '..', '..', 'src', 'law', 'api.js')).href;
const MOCK = pathToFileURL(path.join(HERE, 'opinion-api.js')).href;
if (nodeModule.registerHooks) {
  nodeModule.registerHooks({ resolve(spec, ctx, next) { const r = next(spec, ctx); return r.url === REAL && ctx.parentURL !== MOCK ? { ...r, url: MOCK } : r; } });
} else {
  nodeModule.register('data:text/javascript,' + encodeURIComponent(`
    const REAL = ${JSON.stringify(REAL)}, MOCK = ${JSON.stringify(MOCK)};
    export async function resolve(spec, ctx, next) {
      const r = await next(spec, ctx);
      return r.url === REAL && ctx.parentURL !== MOCK ? { ...r, url: MOCK } : r;
    }`));
}

const { splitBill } = await import('../../src/bill/sections.js');
const { readBill, reviewable } = await import('../../src/analyze.js');
const { locKey } = await import('../../src/bill/location.js');
const { findImpact } = await import('../../src/impact/index.js');
const { writeOpinion } = await import('../../src/opinion/index.js');
const { verdict } = await import('../../src/report/html.js');
const { resolveHome } = await import('../../src/home.js');
const { deadlineIn } = await import('../../src/law/notices.js');
const realApi = await import('../../src/law/api.js');

/** 정답지 파일을 모두 읽어 사례 목록으로 — 묶음의 group·basis·law·lib를 사례가 물려받는다 */
export function loadCases(dir = GOLD_DIR) {
  const out = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const g = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const c of g.cases ?? []) {
      const ords = (c.ords ?? []).map((o) => { if (typeof o !== 'string') return o; if (!g.lib?.[o]) throw new Error(`${c.id}: 묶음 lib에 없는 자치법규 열쇠 ${o}`); return g.lib[o]; });
      out.push({ group: g.group, ...c, ords, bill: c.bill ? { law: g.law, ...c.bill } : undefined, basis: c.basis ?? g.basis, file: f });
    }
  }
  const seen = new Set();
  for (const c of out) { if (seen.has(c.id)) throw new Error(`정답지 사례 번호가 겹칩니다: ${c.id}`); seen.add(c.id); }
  return out;
}

/** 지금은 통과하지 못한다고 알고 있는 사례 { id: 까닭 } — 전체 시험에서는 todo로 둔다 */
export const knownFails = () => JSON.parse(fs.readFileSync(path.join(GOLD_DIR, '..', 'opinion-known-fail.json'), 'utf8')).fails;

const re = (s) => new RegExp(s);
const short = (s, n = 160) => { const t = String(s).replace(/\n/g, '⏎'); return t.length > n ? t.slice(0, n) + '…' : t; };
const key = (s) => String(s ?? '').replace(/[\s·‧∙•ㆍ]/g, '');
const KO = { high: '높음', medium: '중간', low: '낮음', none: '무관' };
const RANK = { 높음: 3, 중간: 2, 낮음: 1, 무관: 0 };
const AUTHOR = { org: '대전광역시', dept: '정답지과', rank: '', name: '○○○', phone: '000-0000-0000' };
// 자구 지적으로 보는 글 — 회신 의견 행에 섞이면 실패
const WORDING = /깨진 글자|문구가 서로 다름|오기로 보임|오탈자|맞춤법|띄어쓰기|신·구조문대비표|신ㆍ구조문대비표|대비표와/;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'gold-opinion-'));
process.on('exit', () => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 남아도 된다 */ } });

const para = (text) => ({ type: 'para', text });
const FILL_TABLE = [[['제1조(목적) (생  략)'], ['제1조(목적) (현행과 같음)']]];

/** 사례의 의안 → 한글 파일에서 뽑은 것과 같은 꼴의 글 덩이 목록(문단·표) */
export function billBlocks(b) {
  const kind = b.kind ?? '일부';
  const decree = /(시행령|규정)$/.test(b.law);
  const tail = decree ? '령안' : '법률안';
  const title = b.title ?? (kind === '제정' ? `${b.law}안` : kind === '폐지' ? `${b.law} 폐지${tail}` : `${b.law} ${kind}개정${tail}`);
  const blocks = [para(title), para('제안이유'), ...(b.reason ?? ['제도의 운영상 나타난 일부 미비점을 개선ㆍ보완하려는 것임.']).map(para)];
  blocks.push(para(b.promulgated ?? `${decree ? '대통령령' : '법률'} 제      호`), para(title));
  if (b.head) blocks.push(para(b.head));
  else if (kind === '일부' || kind === '전부') blocks.push(para(`${b.law} ${kind}를 다음과 같이 개정한다.`));
  // 줄이 { box: [줄…] }이면 한 칸 표(실제 의안 서식이 신설ㆍ개정 본문을 글상자에 담은 꼴 — 10-실제예고.json)
  blocks.push(...b.lines.map((l) => (typeof l === 'string' ? para(l) : { type: 'table', rows: l.box.map((t) => [[t]]) })), para('부칙'), ...(b.addenda ?? ['이 법은 공포 후 6개월이 경과한 날부터 시행한다.']).map(para));
  if (!b.noTable && (b.table || kind === '일부' || kind === '전부')) {
    blocks.push(para('신ㆍ구조문대비표'));
    blocks.push({ type: 'table', rows: [[['현 행'], ['개 정 안']], ...(b.table ?? FILL_TABLE)] });
  }
  return blocks;
}

const realLists = new Map();
const realListOf = (home) => { if (!realLists.has(home.org)) realLists.set(home.org, realApi.listOrgOrdinances(home.org, home.sidoKey)); return realLists.get(home.org); };

/** 사례 → 기관의 자치법규(본문검색 후보) */
async function buildState(c, home) {
  const ords = new Map(), list = [];
  let n = 0;
  for (const o of c.ords ?? []) {
    n++;
    if (o.real) {
      const hit = (await realListOf(home)).find((x) => key(x.name) === key(o.real));
      if (!hit) throw new Error(`「${o.real}」가 저장한 목록에 없음`);
      const r = await realApi.getOrdinance(hit.mst);
      ords.set(String(r.mst), r); list.push({ mst: r.mst, name: r.name, kind: r.kind, org: r.org });
      continue;
    }
    const mst = `gold-${c.id}-${n}`, org = o.org ?? home.org;
    ords.set(mst, {
      mst, chapters: [], name: o.name, kind: /규칙$/.test(o.name) ? '규칙' : '조례', org, effective: '2020-01-01', promulgated: '2019-12-31', promulgationNo: '1',
      department: '정답지과', annexes: [], addenda: [], link: '',
      articles: (o.articles ?? []).map((a, i) => { const label = a.label ?? `제${i + 1}조`; const m = label.match(/^제(\d+)조(?:의(\d+))?$/); return { jo: +m[1], joSub: +(m[2] ?? 0), label, title: a.title ?? '', text: /^제\d+조/.test(a.text) ? a.text : `${label}(${a.title ?? ''}) ${a.text}` }; }),
    });
    list.push({ mst, name: o.name, kind: /규칙$/.test(o.name) ? '규칙' : '조례', org });
  }
  // 사례가 적어 둔 법령 현행 본문(laws: { 법령 이름: { articles: [{ label, title, text }] } }) — 모법 고리(src/impact/parent.js)가 시행령 별표를 정한 조를 찾을 때
  const laws = new Map(Object.entries(c.laws ?? {}).map(([name, L]) => [key(name), { name, articles: (L.articles ?? []).map((a) => { const m = a.label.match(/^제(\d+)조(?:의(\d+))?$/); return { jo: +m[1], joSub: +(m[2] ?? 0), label: a.label, title: a.title ?? '', text: /^제\d+조/.test(a.text) ? a.text : `${a.label}(${a.title ?? ''}) ${a.text}` }; }) }]));
  return { home, list, ords, laws };
}

const bare = (l) => (l ? locKey({ ...l, doc: null }) : '');
const rowText = (r) => [r.label, r.provision, r.revision, r.reason].filter(Boolean).join(' ｜ ');
const atLoc = (where, loc) => new RegExp(`^${loc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![의\\d])`).test(key(where));

/** 검토 한 번 — runReview(src/pipeline/review.js)가 파일 하나에 하는 일과 같은 차례 */
async function review(c, home) {
  const bill = splitBill(billBlocks(c.bill));
  // runReview: 개정문도 대비표도 없는 파일은 서식 등으로 보고 건너뛴다(제정안ㆍ폐지안, 대비표 없이 개정문만 있는 안은 받는다 — analyze.js reviewable)
  const { amend, table, check } = readBill(bill); // analyzeFile과 같은 읽기(전부개정ㆍ제정ㆍ폐지 포함)
  if (!reviewable(bill, amend)) return { skippedFile: '개정문도 신ㆍ구조문대비표도 없어 검토에서 건너뜀', lawName: bill.lawName, ops: [], impact: [], local: [], rows: [], notes: [], verdict: null, skipped: null };
  const dir = fs.mkdtempSync(path.join(TMP, 'c-'));
  const r = { file: 'bill.hwpx', path: path.join(dir, 'bill.hwpx'), format: 'hwpx', bill, amend, table, check };
  if (bill.lawName) {
    try { r.impact = await findImpact(r, { home, scope: 'all' }); } catch (e) { r.impact = { error: e.message, ordinances: [], local: [] }; }
  }
  r.opinion = await writeOpinion(r, path.join(dir, 'out'), AUTHOR, { llm: null });
  return {
    lawName: bill.lawName, mode: check.summary.mode, promulgated: bill.meta?.promulgated ?? null,
    ops: amend.ops.map((o) => ({ type: o.type, ...(o.loc ? { loc: bare(o.loc) } : {}), ...(o.loc?.doc ? { doc: o.loc.doc } : {}), ...(o.to ? { to: bare(o.to) } : {}), part: o.part ?? null, ...(o.pairs ? { pairs: o.pairs } : {}), ...(o.body ? { body: o.body.join('\n') } : {}), ...(o.type === 'unknown' ? { why: o.why, text: o.text } : {}) })),
    impactNote: r.impact?.skipped ?? r.impact?.error ?? null,
    impact: (r.impact?.ordinances ?? []).map((o) => ({ name: o.name, org: o.org, level: KO[o.level] ?? o.level, cites: o.citations.map((ct) => ({ art: ct.article.label, level: KO[ct.level] ?? ct.level, at: ct.kind === 'decree' ? '시행령·시행규칙' : ct.locs.map((l) => l.annex ?? bare(l)).join(', ') || '법 전체', reasons: ct.reasons ?? [] })) })),
    local: (r.impact?.local ?? []).map((l) => ({ where: bare(l.loc) + (l.part ? ` ${l.part}` : ''), text: `${l.keywords.join(', ')} ｜ ${l.snippet}` })),
    rows: r.opinion.rows.map((x) => ({ kind: x.kind, where: x.label ?? '', text: rowText(x) })),
    notes: r.opinion.notes.map((x) => ({ kind: x.kind, where: x.label ?? '', text: rowText(x) })),
    verdict: verdict(r).key, skipped: r.opinion.skipped ?? null,
  };
}

const opMatch = (g, e) => g.type === e.type && (!e.loc || g.loc === e.loc) && (!e.to || g.to === e.to)
  && (e.type === 'rename' || e.type === 'annex' || e.type === 'unknown' || (e.part ?? null) === (g.part ?? null))
  && (!e.pairs || JSON.stringify(e.pairs) === JSON.stringify(g.pairs)) && (!e.body || re(e.body).test(g.body ?? '')) && (!e.bodyNot || !re(e.bodyNot).test(g.body ?? ''));
const opText = (o) => [o.type, o.loc, o.to ? `→ ${o.to}` : '', o.part ?? '', o.pairs ? JSON.stringify(o.pairs) : '', o.body ? `본문 /${o.body}/` : '', o.why ? `(${o.why})` : ''].filter(Boolean).join(' ');

/**
 * 사례 하나 채점
 * @returns { id, status: '통과' | '실패' | '건너뜀', fails: [{ kind, detail }], got }
 */
export async function runCase(c) {
  const fails = [];
  const ex = c.expect ?? {};
  if (c.deadline) {
    const got = deadlineIn(c.deadline.text, c.deadline.noticedAt ?? '');
    if (got !== (c.deadline.want ?? null)) fails.push({ kind: '기한 다름', detail: `${c.deadline.want ?? '없음'}이어야 하는데 ${got ?? '없음'}` });
    return { id: c.id, status: fails.length ? '실패' : '통과', fails, got: { deadline: got } };
  }
  let got = null;
  try {
    const home = resolveHome(c.home ?? '대전광역시');
    let st;
    try { st = await buildState(c, home); } catch (e) { return { id: c.id, status: '건너뜀', fails: [{ kind: '저장본 없음', detail: short(e.message, 120) }], got: null }; }
    globalThis.__opinionGold = st;
    got = await review(c, home);
  } catch (e) {
    return { id: c.id, status: '실패', fails: [{ kind: '채점 중 오류', detail: short(e.stack ?? e.message, 300) }], got: null };
  } finally { globalThis.__opinionGold = null; }

  // 개정문 읽기
  if (ex.ops) {
    const left = [...got.ops];
    for (const e of ex.ops) {
      const i = left.findIndex((g) => opMatch(g, e));
      if (i >= 0) { left.splice(i, 1); continue; }
      fails.push({ kind: '못 읽음', detail: `${opText(e)} — 실제: ${short(got.ops.map(opText).join(' ／ ') || got.skippedFile || '(없음)', 200)}` });
    }
    if (!ex.opsLoose && left.length) fails.push({ kind: left.some((g) => g.type === 'unknown') ? '못 읽음' : '헛읽기', detail: `정답에 없는 동작: ${short(left.map(opText).join(' ／ '), 200)}` });
  }
  for (const e of ex.notOps ?? []) { const hit = got.ops.find((g) => opMatch(g, e)); if (hit) fails.push({ kind: '헛읽기', detail: opText(hit) }); }

  // 영향받는 자치법규
  const im = ex.impact ?? {};
  const find = (w) => got.impact.filter((o) => re(w.ord).test(o.name));
  const levelOf = (o, w) => (w.art ? o.cites.filter((x) => x.art === w.art).reduce((a, x) => Math.max(a, RANK[x.level] ?? 0), -1) : RANK[o.level] ?? 0);
  for (const h of im.has ?? []) {
    const hits = find(h);
    const best = hits.reduce((a, o) => Math.max(a, levelOf(o, h)), -1);
    const whereTxt = `${h.ord}${h.art ? ' ' + h.art : ''}`;
    if (best < 0) { fails.push({ kind: '놓침', detail: `${whereTxt} — 영향 목록에 없음${got.skippedFile ? `(${got.skippedFile})` : got.impactNote ? `(${got.impactNote})` : ''}` }); continue; }
    if (best < RANK[h.grade]) { fails.push({ kind: best === 0 ? '놓침' : '놓침(낮게 짚음)', detail: `${whereTxt} — ${h.grade} 이상이어야 하는데 ${Object.keys(RANK).find((k) => RANK[k] === best)}` }); continue; }
    if (h.reason && !hits.some((o) => o.cites.some((x) => (!h.art || x.art === h.art) && x.reasons.some((s) => re(h.reason).test(s))))) fails.push({ kind: '까닭 글 다름', detail: `${whereTxt} — “${h.reason}”` });
  }
  for (const w of im.notHigh ?? []) { const o = find(w).find((x) => levelOf(x, w) >= 3); if (o) fails.push({ kind: '오탐(높음)', detail: short(`${o.name}${w.art ? ' ' + w.art : ''} — ${o.cites.filter((x) => x.level === '높음').map((x) => `${x.art}: ${x.reasons.join(' / ')}`).join(' ｜ ')}`, 170) }); }
  for (const w of im.notFlag ?? []) { const o = find(w).find((x) => levelOf(x, w) >= 2); if (o) fails.push({ kind: levelOf(o, w) >= 3 ? '오탐(높음)' : '오탐(중간)', detail: short(`${o.name}${w.art ? ' ' + w.art : ''} — ${o.cites.filter((x) => RANK[x.level] >= 2).map((x) => `${x.art}: ${x.reasons.join(' / ')}`).join(' ｜ ')}`, 170) }); }
  for (const w of im.absent ?? []) { const o = find(w)[0]; if (o) fails.push({ kind: RANK[o.level] >= 3 ? '오탐(높음)' : RANK[o.level] >= 2 ? '오탐(중간)' : '오탐(인용 안 함)', detail: short(`${o.name} — ${o.level}: ${o.cites.map((x) => `${x.art} ${x.at}`).join(', ')}`, 170) }); }

  // 지방자치단체에 닿는 개정 조항(조례 위임·사무·재정)
  const surfaces = [...got.rows.map((x) => ({ ...x, on: '의견' })), ...got.notes.filter((x) => x.kind !== '자구').map((x) => ({ ...x, on: '참고' })), ...got.local.map((x) => ({ ...x, on: '지자체 언급' }))];
  for (const h of ex.local?.has ?? []) {
    const hits = surfaces.filter((x) => atLoc(x.where, h.loc) && (!h.text || re(h.text).test(x.text)));
    if (!hits.length) { fails.push({ kind: '놓침', detail: `안 ${h.loc}${h.text ? ` “${h.text}”` : ''} — 지자체에 닿는 조항으로 보이지 않음${got.skippedFile ? `(${got.skippedFile})` : ''}` }); continue; }
    if (h.todo && !hits.some((x) => x.on !== '지자체 언급' && re(h.todo).test(x.text))) fails.push({ kind: '할 일 안 알림', detail: `안 ${h.loc} — “${h.todo}” 꼴의 안내가 없음: ${short(hits.find((x) => x.on !== '지자체 언급')?.text ?? hits[0].text, 110)}` });
  }
  if (ex.local?.none) { const hit = surfaces.find((x) => x.on !== '의견' || x.kind !== '영향'); if (hit) fails.push({ kind: '오탐(지자체 언급)', detail: short(`${hit.where} ${hit.text}`, 150) }); }

  // 회신 의견 초안
  const op = ex.opinion ?? {};
  for (const w of op.rows ?? []) if (!got.rows.some((x) => (!w.label || x.where === w.label) && re(w.text).test(x.text))) fails.push({ kind: '의견 빠짐', detail: `“${w.text}” — 실제 의견 ${got.rows.length}건${got.rows.length ? ': ' + short(got.rows.map((x) => x.text).join(' ／ '), 140) : ''}` });
  for (const w of op.rowsNot ?? []) { const hit = got.rows.find((x) => re(w.text).test(x.text)); if (hit) fails.push({ kind: '의견에 섞임', detail: short(hit.text, 150) }); }
  if (op.noRows && got.rows.length) fails.push({ kind: '헛의견', detail: short(got.rows.map((x) => x.text).join(' ／ '), 170) });
  if (op.verdict && ![op.verdict].flat().includes(got.verdict)) fails.push({ kind: '회신 판정 다름', detail: `${[op.verdict].flat().join('·')}이어야 하는데 ${got.verdict ?? '판정 없음'}${got.skipped ? ` (${short(got.skipped, 80)})` : ''}` });
  if (op.skipped && !re(op.skipped).test(got.skipped ?? '')) fails.push({ kind: '안내 글 다름', detail: `“${op.skipped}” — 실제: ${got.skipped ?? '(없음)'}` });
  const wording = got.rows.find((x) => x.kind === '자구' || WORDING.test(x.text));
  if (wording) fails.push({ kind: '자구 섞임', detail: short(wording.text, 150) });

  return { id: c.id, status: fails.length ? '실패' : '통과', fails, got };
}
