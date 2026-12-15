/**
 * 법령 개정 감시(알림판 ‘법이 바뀌었습니다’ · 상위법 확인) 정답지(골든셋) 채점
 * 사례마다 작은 기관(자치법규 몇 건)과 지어 만든 법령(지금 판·지난 판·시행 예정 판)을 꾸려, 새벽 작업이 하는 일을 그대로 돌린다:
 *   건강검진(runCheckup) → 바뀐 법령 고르기(src/mcp/changes.js recentLawChanges — 최근 30일, 법령 10개, 법령마다 5건: buildWatch와 같은 값)
 *   → 화면 꼴로 줄이기(src/law-watch.js shapeWatch) = 알림판 ‘법이 바뀌었습니다’에 보이는 것
 * 그리고 조례 하나의 ‘상위법 확인’(src/upstream/index.js upstreamCheck)도 정답이 있으면 함께 잰다.
 * 파일로 저장하는 일(buildWatch)과 지난 검진 비교(weeklyChanges — 기록이 없는 것으로 둔다)만 건너뛴다.
 *
 * 정답지: test/gold/upstream/*.json  { group(묶음 이름), basis(묶음 근거), cases: [사례…] }
 * 날짜: “@-10”은 오늘에서 10일 전, “@+60”은 60일 뒤, “@0”은 오늘(채점하는 날 기준으로 바꿔 읽는다 — 감시는 ‘최근 30일’을 본다).
 * 사례: id, title, basis(근거 — 「자치법규 입안 길라잡이」 쪽·지방자치법 조항·법제처 자료, 근거가 없으면 “우리 판단”), expect, 그리고
 *   home?: 기관(기본 ‘대전광역시’)
 *   ords: [{ name, effective?(기본 2023-01-01), articles: [{ label?(없으면 제1조부터), title, text }], addenda? }]  (채움용 자치법규 100건이 더해진다)
 *   dirs?: [{ name, kind?: '훈령'(기본) | '예규', articles }]  훈령·예규(자치법규정보시스템 몫)
 *   laws: { 법령 이름(지금 이름): null(현행에 없음) | 'admin' | {
 *       effective(지금 판 시행일), kind?(지금 판 제개정구분 — 기본 ‘일부개정’), renamedFrom?: 옛 이름 | [옛 이름…], abbrev?, wholeRevision?,
 *       articles: [{ label, title, text(줄마다 항 ①…, 호 1.…, 목 가.…), deleted? }]            지금(시행 중인) 판
 *       past?: [{ effective, kind?, name?, articles }]       지난 판(늦게 시행된 것부터)
 *       upcoming?: [{ effective, promulgated?, kind?, name?, articles }]   공포되어 시행을 기다리는 판
 *       diff?: 없으면 지난 판이 있을 때 past[0] → 지금 판을 견줘 만든다(법제처 신구법 비교 노릇) | 'upcoming'(지금 판 → upcoming[0]: 시행 전 개정)
 *              | null(신구법 없음) | { before, after?, kind?, articles: [{ label, title?, old, new }] }
 *       since?: 조례 시행 뒤 개정 수 } }
 *   expect:
 *     has: [{ law(법령 이름 정규식 — 지금 이름·옛 이름), ord?(자치법규 이름 정규식), at?(그 자치법규의 조 ‘제3조’), grade: '고쳐야 함' | '확인' | '참고',
 *             text?(정규식 — 엔진이 쓴 글: 문제·할 일·한 줄 요약·판단. 법령 본문 글(바뀐 조문 전·후)은 보지 않는다), hit?(‘제5조’ — 바뀐 조를 인용한 곳으로 짚어야 함) }]
 *          그 등급 이상으로 짚어야 한다. 못 짚으면 ‘놓침’, 낮게 짚으면 ‘놓침(낮게 짚음)’ — 놓침 금지.
 *          ord가 없으면 법령 줄의 등급(위임 공백처럼 자치법규가 없는 할 일), ord가 있으면 그 자치법규의 등급:
 *            고쳐야 함 = 검진 항목 칸 ‘고쳐야 할 것’, 확인 = ‘확인이 필요한 것’, 참고 = 참고 칸·바뀐 조를 인용한 곳·영향받는 자치법규 목록(화면 이름표로는 ‘대조’)
 *     law: [{ law, old?(옛 이름 정규식), kind?(개정 구분), eff?(시행일), changed?: [{ label, kind: '신설'|'삭제'|'개정' }], future?: true(시행 전임을 엔진 글이 밝혀야 함), text? }]
 *     total: [{ law, fix: n }]   그 법령의 ‘고쳐야 할 것’이 n곳 이상으로 세어지고, 화면에 다 보이거나 ‘더 있음’ 알림이 있어야 한다
 *     notFix: [{ law, ord?, at? }]   ‘고쳐야 함’으로 뜨면 오탐 — 확인·참고는 허용
 *     notFlag: [{ law, ord?, at? }]  ‘확인’ 이상으로 뜨면 오탐 — 참고는 허용
 *     notOrd: [{ law, ord }]        이 법령을 인용하지 않은 자치법규 — 그 법령 줄 어디에도 없어야 한다(‘오탐(인용 안 함)’)
 *     absent: [{ law }]             감시 목록(자세히·나머지)에 없어야 하는 법령(우리가 인용하지 않았거나 최근에 바뀌지 않음)
 *     upstream: [{ ord, law, status?: 'broken'|'cited'|'changed'|'renamed'|'same' | […], notStatus?: […], renamedFrom?(정규식), broken?: [정규식…],
 *                  cited?: ['제5조'…](조례가 인용한 조가 바뀐 것으로 표시), movedTo?: { label, to(정규식) }, future?: true|false, since?: n, absent?: true }]
 *          상위법 확인(조례 하나) — broken 인용한 곳이 지금 법에 없음 · cited 인용한 조가 바뀜 · changed 조례 뒤 개정 · renamed 이름만 바뀜 · same 그대로
 *
 * 네트워크는 막고(fetch 차단) AI는 부르지 않는다. 법제처 조회는 test/gold/upstream-api.js, 훈령은 test/gold/upstream-elis.js가 대신한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import * as nodeModule from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.env.LAW_CACHE_ANY ??= '1';
process.env.JURISDICTION ??= '대전광역시';
globalThis.fetch = async () => { throw new Error('정답지 채점은 네트워크를 쓰지 않습니다(저장본에 없음)'); };

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const GOLD_DIR = path.join(HERE, 'upstream');
const urlOf = (...p) => pathToFileURL(path.join(HERE, ...p)).href;
const SWAP = { [urlOf('..', '..', 'src', 'law', 'api.js')]: urlOf('upstream-api.js'), [urlOf('..', '..', 'src', 'law', 'elis.js')]: urlOf('upstream-elis.js') };
const MOCKS = Object.values(SWAP);
if (nodeModule.registerHooks) {
  nodeModule.registerHooks({ resolve(spec, ctx, next) { const r = next(spec, ctx); return SWAP[r.url] && !MOCKS.includes(ctx.parentURL) ? { ...r, url: SWAP[r.url] } : r; } });
} else {
  nodeModule.register('data:text/javascript,' + encodeURIComponent(`
    const SWAP = ${JSON.stringify(SWAP)}, MOCKS = Object.values(SWAP);
    export async function resolve(spec, ctx, next) {
      const r = await next(spec, ctx);
      return SWAP[r.url] && !MOCKS.includes(ctx.parentURL) ? { ...r, url: SWAP[r.url] } : r;
    }`));
}

const { runCheckup } = await import('../../src/checkup/index.js');
const { recentLawChanges } = await import('../../src/mcp/changes.js');
const { buildIndex, clearImpactIndex } = await import('../../src/mcp/impact.js');
const { shapeWatch, WATCH_DAYS } = await import('../../src/law-watch.js');
const { upstreamCheck } = await import('../../src/upstream/index.js');
const { resolveHome } = await import('../../src/home.js');
const { kstToday } = await import('../../src/config.js');
const mockApi = await import('./upstream-api.js');

/** “@-10” → 오늘에서 10일 전 날짜 (사례 안의 모든 글에서) */
const addDays = (day, n) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function withDates(v, today) {
  if (typeof v === 'string') return /^@[+-]?\d+$/.test(v) ? addDays(today, +v.slice(1)) : v;
  if (Array.isArray(v)) return v.map((x) => withDates(x, today));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, withDates(x, today)]));
  return v;
}

/** 정답지 파일을 모두 읽어 사례 목록으로 — 묶음의 group·basis를 사례가 물려받는다 */
export function loadCases(dir = GOLD_DIR) {
  const out = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const g = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const c of g.cases ?? []) out.push({ group: g.group, ...c, basis: c.basis ?? g.basis, file: f });
  }
  const seen = new Set();
  for (const c of out) { if (seen.has(c.id)) throw new Error(`정답지 사례 번호가 겹칩니다: ${c.id}`); seen.add(c.id); }
  return out;
}

/** 지금은 통과하지 못한다고 알고 있는 사례 { id: 까닭 } — 전체 시험에서는 todo로 둔다 */
export const knownFails = () => JSON.parse(fs.readFileSync(path.join(GOLD_DIR, '..', 'upstream-known-fail.json'), 'utf8')).fails;

const re = (s) => new RegExp(s);
const short = (s, n = 160) => { const t = String(s).replace(/\n/g, '⏎'); return t.length > n ? t.slice(0, n) + '…' : t; };
const key = (s) => String(s ?? '').replace(/[\s·‧∙•ㆍ]/g, '');
const GRADE_NO = { '고쳐야 함': 1, 확인: 2, 참고: 3 };
const GRADE = { 1: '고쳐야 함', 2: '확인', 3: '참고', 9: '안 짚음' };
const BOX_NO = { '고쳐야 할 것': 1, '확인이 필요한 것': 2 };
const FILL = '정답지 채움';
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
const MOK = '가나다라마바사아자차카타파하';

/** 사례가 적은 법령 한 판 → 조회 함수가 돌려주는 꼴(test/gold/checkup-run.js makeLaw와 같은 규칙) */
export function makeLaw(name, spec, id) {
  const articles = [], structure = {};
  for (const a of spec.articles ?? []) {
    const m = String(a.label).match(/^제(\d+)조(?:의(\d+))?$/);
    if (!m) throw new Error(`법령 조 이름을 읽지 못함: ${a.label}`);
    const jo = +m[1], joSub = +(m[2] ?? 0);
    const lines = a.deleted ? [] : String(a.text ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
    const hangs = {}, deletedParts = [], moks = {}, texts = {};
    let hang = 0, ho = null;
    const gone = (s) => /^(?:[①-⑳]|\d+(?:의\d+)?\.|[가-하]\.)?\s*삭제\s*(?:<[^>]*>)?$/.test(s);
    for (const l of lines) {
      const h = CIRCLED.indexOf(l[0]) + 1, o = l.match(/^(\d+(?:의\d+)?)\./), k = l.match(/^([가-하])\./);
      if (h) { hang = h; ho = null; hangs[h] ??= []; if (gone(l)) deletedParts.push(`${h}-`); texts[`${h}-`] = l; }
      else if (o) { ho = o[1]; (hangs[hang] ??= []).push(ho); if (gone(l)) deletedParts.push(`${hang}-${ho}`); texts[`${hang}-${ho}`] = l; if (hang) texts[`${hang}-`] += '\n' + l; moks[`${hang}-${ho}`] = []; }
      else if (k && ho) { const n = MOK.indexOf(k[1]) + 1; moks[`${hang}-${ho}`].push(n); if (gone(l)) deletedParts.push(`${hang}-${ho}-${n}`); texts[`${hang}-${ho}`] += '\n' + l; if (hang) texts[`${hang}-`] += '\n' + l; }
      else if (hang) texts[`${hang}-`] += '\n' + l;
    }
    const head = `${a.label}${a.title ? `(${a.title})` : ''}`;
    articles.push({ jo, joSub, label: a.label, title: a.title ?? '', text: a.deleted ? `${a.label} 삭제` : [head, ...lines].join(lines.length && !CIRCLED.includes(lines[0][0]) ? ' ' : '\n') });
    structure[`${jo}-${joSub}`] = { deleted: !!a.deleted, title: a.title ?? '', hangs, deletedParts, moks, texts };
  }
  return { name, mst: id, lawId: id, effective: spec.effective ?? '2020-01-01', promulgated: spec.promulgated ?? spec.effective ?? '2019-12-31', kind: spec.kind ?? '일부개정', ministry: '', articles, structure, annexes: [], articleStarts: {}, addenda: [], previousName: [spec.renamedFrom].flat().filter(Boolean)[0] ?? null, link: `https://www.law.go.kr/법령/${encodeURIComponent(name)}` };
}

/** 두 판을 견줘 신구법 비교 꼴로 — 바뀐 조만(법제처 신구법 비교처럼 조 머리부터 전·후 글) */
function diffOf(before, after) {
  const B = new Map(before.articles.map((a) => [a.label, a])), A = new Map(after.articles.map((a) => [a.label, a]));
  const labels = [...new Set([...B.keys(), ...A.keys()])].sort((x, y) => { const p = (l) => l.match(/\d+/g).map(Number); const [a, a2 = 0] = p(x), [b, b2 = 0] = p(y); return a - b || a2 - b2; });
  const articles = [];
  for (const label of labels) {
    const o = B.get(label), n = A.get(label);
    if (o && n && o.text === n.text) continue;
    const m = label.match(/^제(\d+)조(?:의(\d+))?$/);
    articles.push({ jo: +m[1], joSub: +(m[2] ?? 0), label, title: (n ?? o).title ?? '', old: o?.text ?? '', new: n ? (/삭제$/.test(n.text) ? `${n.text} <${after.effective.split('-').map(Number).join('. ')}.>` : n.text) : `${label} 삭제 <${after.effective.split('-').map(Number).join('. ')}.>` });
  }
  const info = (v) => ({ effective: v.effective, promulgation: null, kind: v.kind });
  return { lawId: after.lawId, name: after.name, before: info(before), after: info(after), overlap: false, articles };
}

function ordOf(o, mst, home, extra = {}) {
  return {
    mst, chapters: [], name: o.name, kind: o.kind ?? (/규칙$/.test(o.name) ? '규칙' : '조례'), org: home.org, effective: o.effective ?? '2023-01-01', promulgated: '2022-12-31', promulgationNo: '1',
    department: o.department ?? '정답지과', annexes: [], addenda: o.addenda ?? [], link: `https://gold.invalid/${encodeURIComponent(o.name)}`,
    articles: (o.articles ?? []).map((a, i) => { const label = a.label ?? `제${i + 1}조`; const m = label.match(/^제(\d+)조(?:의(\d+))?$/); return { jo: +m[1], joSub: +(m[2] ?? 0), label, title: a.title ?? '', text: /^제\d+조/.test(a.text) ? a.text : `${label}(${a.title ?? ''}) ${a.text}` }; }),
    ...extra,
  };
}

/** 사례 → 기관(자치법규 목록)과 법령(지금 판·지난 판·시행 예정 판·신구법) */
function buildState(c, home) {
  const ords = new Map(), list = [];
  const put = (o) => { ords.set(String(o.mst), o); list.push({ mst: o.mst, name: o.name, kind: o.kind, org: home.org, effective: o.effective }); };
  (c.ords ?? []).forEach((o, i) => put(ordOf(o, `gold-${c.id}-${i + 1}`, home)));
  for (let i = 1; i <= 100; i++) put(ordOf({ name: `${home.ordPrefix ?? home.org} ${FILL} 제${i}호 조례`, department: '', articles: [{ title: '목적', text: '이 조례는 채점 목록의 수를 채우는 데 쓴다.' }] }, `gold-fill-${i}`, home));
  const dirs = (c.dirs ?? []).map((d, i) => ordOf(d, `elis:gold${i + 1}`, home, { kind: d.kind ?? '훈령', source: 'ELIS', hidden: false }));
  const laws = new Map(), status = new Map(), admin = new Set(), specs = new Map(), versions = new Map();
  for (const [name, spec] of Object.entries(c.laws ?? {})) {
    if (spec === 'admin') { admin.add(key(name)); laws.set(key(name), null); continue; }
    if (!spec || !spec.articles) { laws.set(key(name), null); if (spec) status.set(key(name), { past: spec.past ?? [], upcoming: spec.upcoming ?? null }); continue; }
    const id = 'gold-' + key(name);
    const law = makeLaw(name, spec, id);
    const ver = (v, tag, i) => { const x = makeLaw(v.name ?? name, { kind: '일부개정', ...v }, `${id}-${tag}${i}`); x.lawId = id; versions.set(x.mst, x); return x; };
    const past = (spec.past ?? []).map((v, i) => ver(v, 'p', i)), upcoming = (spec.upcoming ?? []).map((v, i) => ver(v, 'u', i));
    let diff = null;
    if (spec.diff === 'upcoming') diff = upcoming[0] ? diffOf(law, upcoming[0]) : null;
    else if (spec.diff === undefined) diff = past[0] ? diffOf(past[0], law) : null;
    else if (spec.diff) { const d = spec.diff; diff = { lawId: id, name, before: { effective: d.before, promulgation: null, kind: null }, after: { effective: d.after ?? law.effective, promulgation: null, kind: d.kind ?? law.kind }, overlap: false, articles: d.articles.map((a) => { const m = a.label.match(/^제(\d+)조(?:의(\d+))?$/); return { jo: +m[1], joSub: +(m[2] ?? 0), label: a.label, title: a.title ?? '', old: a.old ?? '', new: a.new ?? '' }; }) }; }
    specs.set(id, { past, upcoming, diff, since: spec.since ?? null });
    laws.set(key(name), { law, renamedFrom: null, ...(spec.wholeRevision ? { wholeRevision: true } : {}) });
    for (const old of [spec.renamedFrom].flat().filter(Boolean)) laws.set(key(old), { law, renamedFrom: old, wholeRevision: !!spec.wholeRevision });
    if (spec.abbrev) laws.set(key(spec.abbrev), { law, renamedFrom: null, abbrev: spec.abbrev });
  }
  return { org: home.org, list, ords, dirs, laws, specs, versions, status, admin, misses: [], names: new Set([...ords.values(), ...dirs].map((o) => key(o.name))) };
}

const atOk = (have, want) => !want || [have].flat().some((h) => String(h ?? '').split(/[,\s]+/).some((p) => p === want || new RegExp(`^${want}(?![의\\d])`).test(p)));
const lawHit = (L, w) => re(w.law).test(L.name) || (L.old ?? []).some((o) => re(w.law).test(o));

/** 그 법령 줄에서 자치법규(조)가 짚인 등급 — 1 고쳐야 함, 2 확인, 3 참고(참고 칸·바뀐 조 인용·영향 목록), 9 안 짚음 */
function ordLevel(L, w) {
  const R = re(w.ord);
  const items = L.items.filter((x) => R.test(x.ord) && atOk(x.at, w.at));
  let lv = items.reduce((m, x) => Math.min(m, BOX_NO[x.box] ?? 3), 9);
  if (L.hits.some((h) => R.test(h.ord) && atOk(h.at, w.at))) lv = Math.min(lv, 3);
  if (L.ords.some((o) => R.test(o.name) && (!w.at || o.at.some((a) => atOk(a, w.at))))) lv = Math.min(lv, 3);
  return { lv, items };
}
const lawTexts = (L) => [L.what, L.verdict, L.changedNote, L.ordsMore, L.fresh?.reason].filter(Boolean);
const itemTexts = (items) => items.map((x) => `${x.ord} ${x.at ?? ''} ｜ ${x.prob} ${x.todo}`); // 자치법규·조(위임 공백은 “「법」 제9조”)와 문제·할 일 — 모두 엔진이 쓴 글

/** 감시 한 번 — 새벽 작업(dawn-checkup → scripts/law-watch.js)이 하는 차례 */
async function watchOnce(c, home, st, today) {
  clearImpactIndex();
  const r = await runCheckup({ home, limit: 0, orgNamesOn: !!c.orgNames });
  const res = { ...r, judgedAt: today };
  const api = { batchResult: () => res, buildIndex: (h) => buildIndex(h), getOldAndNew: mockApi.getOldAndNew, recentLaws: mockApi.recentLaws, findLaw: mockApi.findLaw, weeklyChanges: () => ({ has: false }), today: () => today };
  const out = await recentLawChanges({ jurisdiction: home.org, days: WATCH_DAYS, max_laws: 10, max_items: 5 }, api);
  const w = shapeWatch(out, { org: home.org, day: today, checkupDay: today });
  const mine = (n) => st.names.has(key(n));
  return {
    inForce: w.inForce, cited: w.cited, toFix: w.toFix, note: w.note, stale: w.stale,
    laws: w.laws.map((L) => ({ name: L.name, old: L.old, eff: L.eff, kind: L.kind, level: L.level, verdict: L.verdict, what: L.what, renamedOnly: L.renamedOnly, counts: L.counts,
      ords: L.ords, ordsMore: L.ordsMore, items: L.items, hits: L.hits.map((h) => ({ ord: h.ord, at: h.at, law: h.law })), changed: L.changed.map((a) => ({ label: a.label, kind: a.kind })), changedNote: L.changedNote })),
    rest: w.rest, errors: (r.errors ?? []).filter((e) => !/채움/.test(e)), checkup: { issues: (r.issues ?? []).filter((x) => mine(x.ordinance?.name)).map((x) => `${x.type} ${x.ordinance.name} ${x.article?.label ?? x.article ?? ''} 「${x.law}」 ${x.where ?? ''}`), gaps: (r.gaps ?? []).map((g) => `${g.law} ${g.label}${g.optional ? '(임의)' : ''}`) },
  };
}

/**
 * 사례 하나 채점
 * @returns { id, status: '통과' | '실패' | '건너뜀', fails: [{ kind, detail }], got: { watch, upstream } }
 */
export async function runCase(c0) {
  const fails = [];
  const today = kstToday();
  const c = withDates(c0, today);
  let st = null, got = null;
  try {
    const home = resolveHome(c.home ?? '대전광역시');
    st = buildState(c, home);
    globalThis.__upstreamGold = st;
    const watch = await watchOnce(c, home, st, today);
    const upstream = {};
    for (const u of c.expect?.upstream ?? []) {
      const o = [...st.ords.values()].find((x) => re(u.ord).test(x.name));
      if (!o) throw new Error(`상위법 확인: 사례에 없는 자치법규 ${u.ord}`);
      if (!upstream[o.name]) {
        const r = await upstreamCheck(o.mst);
        upstream[o.name] = r.laws.map((l) => ({ name: l.name, cited: l.cited, status: l.status, renamedFrom: l.renamedFrom ?? null, broken: l.broken ?? [], minor: l.minor ?? [], revision: l.revision ?? null, since: l.since ?? 0, error: l.error ?? null,
          changes: (l.changes ?? []).map((x) => ({ label: x.label, cited: x.cited, movedTo: x.movedTo })) }));
      }
    }
    got = { watch, upstream, misses: st.misses };
  } catch (e) {
    return { id: c.id, status: '실패', fails: [{ kind: '채점 중 오류', detail: short(e.stack ?? e.message, 300) }], got: null };
  } finally { globalThis.__upstreamGold = null; }

  const ex = c.expect ?? {};
  const W = got.watch;
  const lawsOf = (w) => W.laws.filter((L) => lawHit(L, w));
  const restOf = (w) => W.rest.filter((x) => re(w.law).test(x.name));
  const tag = (w) => `「${w.law}」${w.ord ? ` → ${w.ord}${w.at ? ' ' + w.at : ''}` : ''}`;

  for (const h of ex.has ?? []) {
    const need = GRADE_NO[h.grade];
    const Ls = lawsOf(h);
    if (!Ls.length) { fails.push({ kind: '놓침', detail: `${tag(h)} — 감시 목록에 이 법령이 없음${restOf(h).length ? '(나머지 줄에만 있음)' : ''}${W.note ? ` (${short(W.note, 60)})` : ''}` }); continue; }
    let best = 9, texts = [], hitOk = !h.hit;
    for (const L of Ls) {
      if (h.ord) { const o = ordLevel(L, h); if (o.lv < best) best = o.lv; texts.push(...itemTexts(o.items), ...(o.lv < 9 ? lawTexts(L) : [])); if (h.hit && L.hits.some((x) => re(h.ord).test(x.ord) && atOk(x.at, h.at) && x.law === h.hit)) hitOk = true; }
      else { best = Math.min(best, L.level); texts.push(...lawTexts(L), ...itemTexts(L.items)); if (h.hit && L.hits.some((x) => x.law === h.hit)) hitOk = true; }
    }
    if (best > need) { fails.push({ kind: best === 9 ? '놓침' : '놓침(낮게 짚음)', detail: `${tag(h)} — ${h.grade} 이상이어야 하는데 ${GRADE[best]}${best !== 9 ? `: ${short(Ls[0].what, 80)}` : ''}` }); continue; }
    if (!hitOk) fails.push({ kind: '바뀐 조 인용 못 짚음', detail: `${tag(h)} — 법 ${h.hit}를 인용한 곳으로 보이지 않음(바뀐 조 인용: ${short(Ls.flatMap((L) => L.hits.map((x) => `${x.ord} ${x.at}→${x.law}`)).join(', ') || '없음', 90)})` });
    if (h.text && !texts.some((t) => re(h.text).test(t))) fails.push({ kind: '글 다름', detail: `${tag(h)} — “${h.text}” 꼴의 글이 없음: ${short(texts.join(' ／ '), 120)}` });
  }
  for (const w of ex.law ?? []) {
    const Ls = lawsOf(w);
    if (!Ls.length) { fails.push({ kind: '놓침', detail: `「${w.law}」 — 감시 목록에 이 법령이 없음${restOf(w).length ? '(나머지 줄에만 있음)' : ''}` }); continue; }
    const L = Ls[0];
    if (w.old && !L.old.some((o) => re(w.old).test(o))) fails.push({ kind: '옛 이름 안 보임', detail: `「${w.law}」 — 옛 이름 “${w.old}”: ${L.old.join(', ') || '없음'}` });
    if (w.kind && L.kind !== w.kind) fails.push({ kind: '개정 구분 다름', detail: `「${w.law}」 — ${w.kind}이어야 하는데 ${L.kind ?? '없음'}` });
    if (w.eff && L.eff !== w.eff) fails.push({ kind: '시행일 다름', detail: `「${w.law}」 — ${w.eff}이어야 하는데 ${L.eff}` });
    for (const ch of w.changed ?? []) if (!L.changed.some((a) => a.label === ch.label && (!ch.kind || a.kind === ch.kind))) fails.push({ kind: '바뀐 조문 다름', detail: `「${w.law}」 — ${ch.label} ${ch.kind ?? ''}: ${short(L.changed.map((a) => `${a.label} ${a.kind}`).join(', ') || L.changedNote || '없음', 90)}` });
    const texts = [...lawTexts(L), ...itemTexts(L.items)];
    if (w.future && !texts.some((t) => /시행 예정|시행 전|시행을 기다|공포(?:만|되어|된)/.test(t))) fails.push({ kind: '시행 전 표시 없음', detail: `「${w.law}」 — ${short(texts.join(' ／ '), 120)}` });
    if (w.text && !texts.some((t) => re(w.text).test(t))) fails.push({ kind: '글 다름', detail: `「${w.law}」 — “${w.text}”: ${short(texts.join(' ／ '), 120)}` });
  }
  for (const w of ex.total ?? []) {
    const L = lawsOf(w)[0];
    if (!L) { fails.push({ kind: '놓침', detail: `「${w.law}」 — 감시 목록에 이 법령이 없음` }); continue; }
    const n = L.counts?.['고쳐야 할 것'] ?? 0;
    if (n < w.fix) fails.push({ kind: '놓침', detail: `「${w.law}」 — 고쳐야 할 것 ${w.fix}곳이어야 하는데 ${n}곳으로 셈` });
    const shown = new Set(L.items.filter((x) => x.box === '고쳐야 할 것').flatMap((x) => String(x.ord).split(/,\s*/)));
    if (shown.size < w.fix && !L.ordsMore && !L.items.some((x) => /외 \d+|더 있/.test(`${x.ord} ${x.prob} ${x.todo}`))) fails.push({ kind: '놓침(알림 없이 잘림)', detail: `「${w.law}」 — 고쳐야 할 자치법규 ${w.fix}건 가운데 ${shown.size}건만 보이고 ‘더 있음’ 알림이 없음` });
  }
  const worst = (w) => lawsOf(w).reduce((m, L) => Math.min(m, w.ord ? ordLevel(L, w).lv : L.level), 9);
  const why = (w) => short(lawsOf(w).flatMap((L) => (w.ord ? ordLevel(L, w).items : L.items).filter((x) => BOX_NO[x.box]).map((x) => `${x.ord} ${x.at ?? ''} [${x.box}] ${x.prob}`)).join(' ｜ ') || lawsOf(w).map((L) => L.verdict).join(' ｜ '), 170);
  for (const w of ex.notFix ?? []) if (worst(w) === 1) fails.push({ kind: '오탐(고쳐야 함)', detail: `${tag(w)} — ${why(w)}` });
  for (const w of ex.notFlag ?? []) { const lv = worst(w); if (lv <= 2) fails.push({ kind: lv === 1 ? '오탐(고쳐야 함)' : '오탐(확인)', detail: `${tag(w)} — ${why(w)}` }); }
  for (const w of ex.notOrd ?? []) { const lv = worst(w); if (lv < 9) fails.push({ kind: lv === 1 ? '오탐(고쳐야 함)' : '오탐(인용 안 함)', detail: `${tag(w)} — ${GRADE[lv]}으로 짚음` }); }
  for (const w of ex.absent ?? []) { const L = lawsOf(w)[0]; if (L || restOf(w).length) fails.push({ kind: L?.level === 1 ? '오탐(고쳐야 함)' : '오탐(바뀌지 않은 법령)', detail: `「${w.law}」 — 감시 목록에 있음${L ? `: ${short(L.what, 100)}` : ''}` }); }

  // 상위법 확인(조례 하나)
  for (const u of ex.upstream ?? []) {
    const name = Object.keys(got.upstream).find((n) => re(u.ord).test(n));
    const l = got.upstream[name].find((x) => re(u.law).test(x.name) || re(u.law).test(x.cited));
    const t = `상위법 확인 ${u.ord} 「${u.law}」`;
    if (u.absent) { if (l) fails.push({ kind: l.status === 'broken' ? '오탐(고쳐야 함)' : '오탐(인용 안 함)', detail: `${t} — ${l.status}` }); continue; }
    if (!l) { fails.push({ kind: '놓침', detail: `${t} — 인용 법령 목록에 없음` }); continue; }
    if (l.status === 'error') { fails.push({ kind: '채점 중 오류', detail: `${t} — ${short(l.error, 120)}` }); continue; }
    if (u.status && ![u.status].flat().includes(l.status)) fails.push({ kind: ['same', 'changed', 'notFound'].includes(l.status) ? '놓침' : '상위법 확인 판정 다름', detail: `${t} — ${[u.status].flat().join('·')}이어야 하는데 ${l.status}` });
    if (u.notStatus && u.notStatus.includes(l.status)) fails.push({ kind: l.status === 'broken' ? '오탐(고쳐야 함)' : '오탐(확인)', detail: `${t} — ${l.status}${l.broken.length ? `: ${l.broken.map((b) => `${b.where}(${b.why})`).join(', ')}` : ''}` });
    if (u.renamedFrom && !re(u.renamedFrom).test(l.renamedFrom ?? '')) fails.push({ kind: '옛 이름 안 보임', detail: `${t} — ${l.renamedFrom ?? '없음'}` });
    for (const b of u.broken ?? []) if (!l.broken.some((x) => re(b).test(`${x.where} ${x.why}`))) fails.push({ kind: '놓침', detail: `${t} — 지금 법에 없는 인용 “${b}”: ${l.broken.map((x) => `${x.where}(${x.why})`).join(', ') || '없음'}` });
    for (const lab of u.cited ?? []) if (!l.changes.some((x) => x.label === lab && x.cited)) fails.push({ kind: '바뀐 조 인용 못 짚음', detail: `${t} — ${lab}: ${short(l.changes.map((x) => `${x.label}${x.cited ? '(인용)' : ''}`).join(', ') || '바뀐 조 없음', 90)}` });
    if (u.movedTo && !l.changes.some((x) => x.label === u.movedTo.label && re(u.movedTo.to).test(x.movedTo ?? ''))) fails.push({ kind: '옮겨 간 곳 못 짚음', detail: `${t} — ${u.movedTo.label} → ${u.movedTo.to}: ${short(l.changes.map((x) => `${x.label}→${x.movedTo ?? '-'}`).join(', ') || '바뀐 조 없음', 90)}` });
    if (u.future != null && !!l.revision?.future !== u.future) fails.push({ kind: u.future ? '시행 전 표시 없음' : '시행 전으로 잘못 표시', detail: `${t} — ${l.revision ? `${l.revision.effective} 시행` : '개정 정보 없음'}` });
    if (u.since != null && l.since !== u.since) fails.push({ kind: '개정 횟수 다름', detail: `${t} — ${u.since}번이어야 하는데 ${l.since}` });
  }
  return { id: c.id, status: fails.length ? '실패' : '통과', fails, got };
}
