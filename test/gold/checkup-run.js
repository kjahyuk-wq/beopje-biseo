/**
 * 조례 건강검진 정답지(골든셋) 채점 — 사례마다 작은 기관을 꾸려 runCheckup(src/checkup/index.js)을 그대로 돌리고,
 * 보고서 항목(checkupItems — src/report/checkup-items.js)의 칸(고쳐야 할 것·확인이 필요한 것·참고)을 정답과 견준다.
 *
 * 정답지: test/gold/checkup/*.json  { group(묶음 이름), basis(묶음 근거), cases: [사례…] }
 * 사례: id, title, basis(근거 — 지방자치법 조항·「자치법규 입안 길라잡이」 쪽·법제처 의견제시 번호, 근거가 없으면 “우리 판단”), expect, 그리고
 *   home?: 기관(기본 ‘대전광역시’)
 *   ords: [자치법규…]  이 사례의 기관이 가진 자치법규 전부(여기에 채움용 자치법규 100건이 더해진다 — 목록이 100건 미만이면 검진이 멈춘다)
 *     { name, articles: [{ label?(없으면 제1조부터), title, text }], addenda?: [글…], effective?, department? }
 *     { real: '대전광역시 ○○ 조례', only?: ['제3조'…] }  받아 둔 저장본의 실제 자치법규(only: 그 조만) — 저장본이 없으면 사례를 건너뛴다
 *   laws?: { 법령 이름: null(현행에 없음) | 'admin'(고시·지침으로 있음) | { … } }   적지 않은 법령은 저장본에서 읽는다(없으면 건너뜀)
 *     { articles: [{ label: '제5조의2', title, text(줄마다 항 ①…, 호 1.…, 목 가.…), deleted? }], renamedFrom?: 옛 이름, abbrev?, wholeRevision?, effective? }
 *     { past: [{ number, promulgated }], upcoming?: { name, number, promulgated, effective } }   현행에는 없고 지난 판·시행 예정 판만 있는 이름
 *   orgNames?: true   옛 기관 이름 찾기를 켠다(행정기구 조례의 부칙을 읽는다)
 *   mandatory?: [{ law, at, title }]   법제처 필수 자치법규 마련현황의 미마련 줄(없으면 끔 — 이 PC 저장본을 쓰지 않는다)
 *   expect:
 *     has: [{ cat, tag?, grade?: '고칠 것' | '확인'(기본) | '참고', where?: 정규식(“자치법규 이름 조”), text?: 정규식(항목 글) }]
 *          그 등급 이상으로 짚어야 한다. 못 짚으면 ‘놓침’, 더 낮은 칸으로만 짚으면 ‘놓침(낮게 짚음)’ — 놓침 금지
 *     notFix: [{ cat?, tag?, where?, text? }]   ‘고쳐야 할 것’으로 뜨면 ‘오탐(고칠 것)’ — 확인·참고로 낮춘 것은 허용한다
 *     notFlag: [{ … }]  고쳐야 할 것·확인이 필요한 것 어느 쪽으로도 뜨면 안 된다(참고는 허용) — 뚜렷이 바른 글에 쓴다.
 *                       권리 제한·의무(rights)는 가장 높은 칸이 ‘확인’이라 오탐 사례를 이것으로 잰다
 *     none: [{ … }]     참고로도 뜨면 안 된다
 *   cat(종류 묶음): cite 법령 인용 오류 | gap 위임 공백 | org 옛 기관·부처 이름 | term 용어·충돌 | self 조례 안 인용 | fine 과태료·벌칙 | rights 권리 제한·의무
 *   tag(세부 종류): renamed, deletedArticle, missingArticle, notFound, localMissing, missingPart, … (src/report/checkup-items.js TAGS)
 *
 * 네트워크는 막고(fetch 차단) 받아 둔 응답만 쓴다. AI는 부르지 않는다. 훈령·예규(ELIS)는 보지 않는다.
 * 법제처 조회는 test/gold/checkup-api.js가 대신한다(엔진은 고치지 않고 불러오기 고리로 바꿔 끼운다).
 */
import fs from 'node:fs';
import path from 'node:path';
import * as nodeModule from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

process.env.LAW_CACHE_ANY ??= '1';
process.env.ELIS = '0';
globalThis.fetch = async () => { throw new Error('정답지 채점은 네트워크를 쓰지 않습니다(저장본에 없음)'); };

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const GOLD_DIR = path.join(HERE, 'checkup');
const REAL = pathToFileURL(path.join(HERE, '..', '..', 'src', 'law', 'api.js')).href;
const MOCK = pathToFileURL(path.join(HERE, 'checkup-api.js')).href;
// src 안에서 부르는 law/api.js만 채점용으로 돌린다(채점용 파일이 부르는 진짜는 그대로)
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

const { runCheckup } = await import('../../src/checkup/index.js');
const { checkupItems } = await import('../../src/report/checkup-items.js');
const { resolveHome } = await import('../../src/home.js');
const realApi = await import('../../src/law/api.js');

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
export const knownFails = () => JSON.parse(fs.readFileSync(path.join(GOLD_DIR, '..', 'checkup-known-fail.json'), 'utf8')).fails;

const re = (s) => new RegExp(s);
const short = (s, n = 160) => { const t = String(s).replace(/\n/g, '⏎'); return t.length > n ? t.slice(0, n) + '…' : t; };
const key = (s) => String(s ?? '').replace(/[\s·‧∙•ㆍ]/g, '');
export const GRADES = { 1: '고칠 것', 2: '확인', 3: '참고' };
const GRADE_NO = { '고칠 것': 1, 확인: 2, 참고: 3 };
const FILL = '정답지 채움';
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
const MOK = '가나다라마바사아자차카타파하';

/**
 * 사례가 적은 법령 → 조회 함수가 돌려주는 꼴(src/law/api.js loadLaw와 같은 칸: articles·structure)
 * 조문 글은 줄마다 항(①), 호(1. 3의2.), 목(가.) — “삭제”만 적힌 항·호는 삭제된 것으로, 조에 deleted: true면 삭제된 조
 */
export function makeLaw(name, spec) {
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
    articles.push({ jo, joSub, label: a.label, title: a.title ?? '', text: a.deleted ? `${a.label} 삭제` : [head, ...lines].join(lines.length && !CIRCLED.includes(lines[0][0]) ? ' ' : '\n').replace(/^(\S+) /, '$1 ') });
    structure[`${jo}-${joSub}`] = { deleted: !!a.deleted, title: a.title ?? '', hangs, deletedParts, moks, texts };
  }
  const id = 'gold-' + key(name);
  return { name, mst: id, lawId: id, effective: spec.effective ?? '2020-01-01', promulgated: spec.promulgated ?? '2019-12-31', kind: '일부개정', ministry: '', articles, structure, annexes: [], articleStarts: {}, addenda: [], previousName: spec.renamedFrom ?? null, link: `https://www.law.go.kr/법령/${encodeURIComponent(name)}` };
}

const realLists = new Map();
/** 저장본의 실제 자치법규 목록(기관마다 한 번만 읽는다) */
const realListOf = (home) => { if (!realLists.has(home.org)) realLists.set(home.org, realApi.listOrgOrdinances(home.org, home.sidoKey)); return realLists.get(home.org); };
/** 저장본의 실제 자치법규(이름으로) */
async function realOrdinance(name, home) {
  const hit = (await realListOf(home)).find((o) => key(o.name) === key(name));
  if (!hit) throw new Error(`「${name}」가 저장한 목록에 없음`);
  return realApi.getOrdinance(hit.mst);
}

/** 사례 → 기관(자치법규 목록)과 법령 */
async function buildState(c, home) {
  const ords = new Map(), list = [];
  const put = (o) => { ords.set(String(o.mst), o); list.push({ mst: o.mst, name: o.name, kind: o.kind, org: home.org, effective: o.effective }); };
  let n = 0;
  for (const o of c.ords ?? []) {
    n++;
    if (o.real) {
      const r = await realOrdinance(o.real, home);
      put(o.only ? { ...r, articles: r.articles.filter((a) => o.only.includes(a.label)) } : r);
      continue;
    }
    const mst = `gold-${c.id}-${n}`;
    put({
      mst, chapters: [], name: o.name, kind: /규칙$/.test(o.name) ? '규칙' : '조례', org: home.org, effective: o.effective ?? '2020-01-01', promulgated: '2019-12-31', promulgationNo: '1',
      department: o.department ?? '정답지과', annexes: [], addenda: o.addenda ?? [], link: '',
      articles: (o.articles ?? []).map((a, i) => { const label = a.label ?? `제${i + 1}조`; const m = label.match(/^제(\d+)조(?:의(\d+))?$/); return { jo: +m[1], joSub: +(m[2] ?? 0), label, title: a.title ?? '', text: /^제\d+조/.test(a.text) ? a.text : `${label}(${a.title ?? ''}) ${a.text}` }; }),
    });
  }
  // 실제 자치법규를 쓰는 사례: 그 기관의 실제 목록을 뒤에 붙이고 앞의 사례 몫만 읽는다(limit) — 다른 우리 조례를 인용한 곳이 ‘없는 자치법규’로 뜨지 않게.
  // 이때는 검진이 위임 공백을 보지 않는다(목록을 일부만 읽으면 판단하지 않는 엔진 규칙 그대로)
  const limit = (c.ords ?? []).some((o) => o.real) ? list.length : 0;
  if (limit) { const have = new Set(list.map((o) => key(o.name))); for (const o of await realListOf(home)) if (!have.has(key(o.name))) list.push(o); }
  // 그 밖의 사례: 목록이 100건 미만이면 검진이 멈춘다 — 아무것도 걸리지 않는 채움용 자치법규로 채운다
  for (let i = 1; !limit && i <= 100; i++) put({ mst: `gold-fill-${i}`, chapters: [], name: `${home.ordPrefix ?? home.org} ${FILL} 제${i}호 조례`, kind: '조례', org: home.org, effective: '2020-01-01', department: '', annexes: [], addenda: [], link: '', articles: [{ jo: 1, joSub: 0, label: '제1조', title: '목적', text: '제1조(목적) 이 조례는 채점 목록의 수를 채우는 데 쓴다.' }] });
  const laws = new Map(), status = new Map(), admin = new Set();
  for (const [name, spec] of Object.entries(c.laws ?? {})) {
    if (spec === 'admin') { admin.add(key(name)); laws.set(key(name), null); continue; }
    if (!spec || !spec.articles) { laws.set(key(name), null); if (spec) status.set(key(name), { past: spec.past ?? [], upcoming: spec.upcoming ?? null }); continue; }
    const law = makeLaw(name, spec);
    laws.set(key(name), { law, renamedFrom: null, ...(spec.wholeRevision ? { wholeRevision: true } : {}) });
    if (spec.renamedFrom) laws.set(key(spec.renamedFrom), { law, renamedFrom: spec.renamedFrom, wholeRevision: !!spec.wholeRevision });
    if (spec.abbrev) laws.set(key(spec.abbrev), { law, renamedFrom: null, abbrev: spec.abbrev });
  }
  return { org: home.org, list, ords, laws, status, admin, misses: [], limit, names: new Set([...ords.values()].map((o) => key(o.name))) };
}

const itemText = (x) => [x.prob, x.sub, ...(x.basis ?? []).map((b) => (Array.isArray(b) ? b.join(' ') : b)), x.todo, ...(x.more ?? []).map((m) => (typeof m === 'string' ? m : JSON.stringify(m)))].filter(Boolean).join(' ｜ ');
const match = (x, w) => (!w.cat || x.cat === w.cat) && (!w.tag || x.tag === w.tag) && (!w.where || re(w.where).test(x.at)) && (!w.text || re(w.text).test(x.text));
const want = (w) => [w.cat, w.tag, w.where ? `@${w.where}` : '', w.text ? `“${w.text}”` : ''].filter(Boolean).join(' ');

/**
 * 사례 하나 채점
 * @returns { id, status: '통과' | '실패' | '건너뜀', fails: [{ kind, detail }], got: { items, misses } }
 */
export async function runCase(c) {
  const fails = [];
  let st = null, got = null;
  try {
    const home = resolveHome(c.home ?? '대전광역시');
    try { st = await buildState(c, home); } catch (e) { return { id: c.id, status: '건너뜀', fails: [{ kind: '저장본 없음', detail: short(e.message, 120) }], got: null }; }
    globalThis.__checkupGold = st;
    if (st.limit && [...(c.expect?.has ?? []), ...(c.expect?.notFix ?? [])].some((w) => w.cat === 'gap')) throw new Error('실제 자치법규를 쓰는 사례는 위임 공백을 잴 수 없습니다(목록을 일부만 읽음)');
    // 법제처 필수 자치법규 마련현황은 사례가 적은 것만(mandatory: [{ law, at, title }]) — 이 PC의 저장본(대전)이 다른 사례에 섞이지 않게
    const r = await runCheckup({ home, limit: st.limit, orgNamesOn: !!c.orgNames, mandatory: c.mandatory ?? null });
    // 사례의 자치법규에서 난 줄만 본다(위임 공백은 법령 쪽 줄이라 그대로) — 저장해 둔 별표 요금처럼 기관 전체에서 읽어 오는 줄은 사례와 상관없다
    const items = checkupItems(r).filter((x) => (x.src === 'gap' && x.tag !== 'annexFee') || st.names.has(key(x.group?.name))).map((x) => ({
      cat: x.cat, tag: x.tag, grade: GRADES[x.bucket] ?? String(x.bucket), bucket: x.bucket, ...(x.fold ? { fold: true } : {}),
      at: `${x.group?.name ?? ''} ${x.where ?? ''}`.trim(), text: itemText(x),
    }));
    got = { items, errors: r.errors, misses: st.misses };
  } catch (e) {
    if (st?.misses.length) return { id: c.id, status: '건너뜀', fails: [{ kind: '저장본 없음', detail: short(st.misses.map((m) => m.what).join(', '), 120) }], got: null };
    return { id: c.id, status: '실패', fails: [{ kind: '채점 중 오류', detail: short(e.stack ?? e.message, 300) }], got: null };
  } finally { globalThis.__checkupGold = null; }

  const ex = c.expect ?? {};
  for (const h of ex.has ?? []) {
    const need = GRADE_NO[h.grade ?? '확인'];
    const hits = got.items.filter((x) => match(x, h));
    if (hits.some((x) => x.bucket <= need)) continue;
    const best = hits.sort((a, b) => a.bucket - b.bucket)[0];
    fails.push(best ? { kind: '놓침(낮게 짚음)', detail: `${h.grade ?? '확인'} 이상이어야 하는데 ${best.grade}: ${short(`${best.at} ${best.text}`, 110)}` } : { kind: '놓침', detail: want(h) });
  }
  for (const w of ex.notFix ?? []) { const hit = got.items.find((x) => x.bucket === 1 && match(x, w)); if (hit) fails.push({ kind: '오탐(고칠 것)', detail: short(`[${hit.tag}] ${hit.at} ${hit.text}`, 150) }); }
  for (const w of ex.notFlag ?? []) { const hit = got.items.find((x) => x.bucket <= 2 && match(x, w)); if (hit) fails.push({ kind: hit.bucket === 1 ? '오탐(고칠 것)' : '오탐(확인)', detail: short(`[${hit.tag}] ${hit.at} ${hit.text}`, 150) }); }
  for (const w of ex.none ?? []) { const hit = got.items.find((x) => match(x, w)); if (hit) fails.push({ kind: hit.bucket === 1 ? '오탐(고칠 것)' : hit.bucket === 2 ? '오탐(확인)' : '오탐(참고)', detail: short(`[${hit.tag}] ${hit.at} ${hit.text}`, 150) }); }
  // 저장본에서 못 읽은 조회가 있으면 판정이 달라졌을 수 있다 — 틀렸거나, ‘짚지 않아야 한다’는 정답(못 읽어서 안 짚었을 수 있음)이 있으면 건너뛴다.
  // 짚어야 할 것을 다 짚었으면 못 읽은 것이 있어도 통과다
  const lost = [...new Set([...st.misses.map((m) => m.what), ...(got.errors ?? []).filter((e) => /조회 실패/.test(e))])];
  const negative = (ex.notFix?.length ?? 0) + (ex.notFlag?.length ?? 0) + (ex.none?.length ?? 0) > 0;
  if (lost.length && (fails.length || negative)) return { id: c.id, status: '건너뜀', fails: [{ kind: '저장본 없음', detail: short(lost.join(', '), 140) }], got };
  return { id: c.id, status: fails.length ? '실패' : '통과', fails, got };
}
