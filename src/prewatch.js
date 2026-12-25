/**
 * 예고 중인 상위법 — 알림판 ‘법이 바뀌었습니다’ 옆 칸 (서버 AI 없음)
 * 국회 본회의를 통과했지만 아직 공포되지 않은 법률 가운데 우리 자치법규가 인용한 것을 미리 보여 준다.
 * 공포되면(공포일이 들어오면) 목록에서 빠지고 기존 감시(src/law-watch.js, ‘법이 바뀌었습니다’)가 받는다.
 *
 * 자료
 *   국회 목록     열린국회정보 본회의 처리안건(가결, 공포일 빈 것)과 본회의 부의안건(참고) — src/law/assembly.js
 *   우리 법령     저장된 검진 결과의 lawVersions(기존 감시와 같은 목록). 이름은 lawKey로 맞춘다(띄어쓰기ㆍ가운뎃점 차이 없앰)
 *   인용한 곳     영향 지도와 같은 역방향 색인(src/mcp/impact.js buildIndex)
 *   바뀌는 조     국회 의안 원문(위원회제출안 등)을 의견조회 검토와 같은 읽기(src/analyze.js analyzeFile)로 읽고,
 *                 입법예고 검토와 같은 맞대기(src/impact/assess.js billChanges, assessCitation)로 판단한다
 * 놓치지 않기: 원문을 못 받았거나 못 읽은 안은 빼지 않고 ‘원문 확인 필요’로 둔다. 전부개정ㆍ폐지안은 인용한 곳 모두 ‘확인’.
 * 부칙 타법개정: 의안 부칙의 “② ○○법 일부를 다음과 같이 개정한다”(의안 해석기 src/bill/sections.js가 others로 따로 담는다)도 본다.
 *                그 ○○법을 인용한 조례도 영향 대상 — 본 법을 우리가 인용하지 않는 안도 원문을 읽어 부칙을 본다(2026. 12. 17.)
 * 이름 맞추기: 의안의 법령 이름이 우리 인용과 꼭 같지 않고 비슷하기만 하면(꼬리말만 다름, 같은 법령의 옛 이름) 빼지 않고 ‘확인 필요’로 낮춘다.
 *                놓침보다 확인 필요가 낫다(2026. 12. 17. 사용자 결정)
 * 정부 입법예고(국민참여입법센터)는 인증키 승인 뒤에 붙인다 — 지금은 화면에 자리만 둔다.
 * 정비안ㆍ개정안은 만들지 않는다(2026. 12. 11. 사용자 결정).
 *
 * 파일: out/law-watch/<기관>.pre.json — 하루 한 번(새벽 작업 scripts/prewatch.js)
 */
import fs from 'node:fs';
import path from 'node:path';
import { lawKey } from './law/api.js';
import { kstToday, ROOT, writeWhole } from './config.js';
import { locKey, within } from './bill/location.js';
import { billChanges, assessCitation, withRename, withWhole, withUnsure } from './impact/assess.js';
import { parseAmendment } from './bill/amend-text.js';

// 법령 개정 감시(src/law-watch.js)와 같은 곳 — 그 파일을 불러오지 않는 것은 MCP 도구(src/mcp/changes.js)가 이 파일을 읽어 서로 물리지 않게
export const WATCH_DIR = process.env.LAW_WATCH_DIR || path.join(ROOT, 'out', 'law-watch');
const safe = (s) => String(s).replace(/[\\/:*?"<>|]/g, '_');
export const preFile = (org, dir = WATCH_DIR) => path.join(dir, `${safe(org)}.pre.json`);
export const addDays = (day, n) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// 국회 자료의 날짜 — “2026-12-11”, “20261211”, “2026.12.11”, “2026. 12. 11.”
// 달력에 없는 날(2026. 2. 30., 2026. 13. 1.)은 날짜로 보지 않는다 — 공포 기한 셈이 다음 달로 넘어가지 않게
const realDay = (d) => { const t = new Date(d + 'T00:00:00Z'); return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d; };
export const day = (s) => { const m = String(s ?? '').trim().match(/^(\d{4})(?:-(\d{2})-(\d{2})|(\d{2})(\d{2})(?!\d)|\s*[./]\s*(\d{1,2})\s*[./]\s*(\d{1,2}))/); if (!m) return null; const s2 = `${m[1]}-${(m[2] ?? m[4] ?? m[6]).padStart(2, '0')}-${(m[3] ?? m[5] ?? m[7]).padStart(2, '0')}`; return DAY.test(s2) && realDay(s2) ? s2 : null; };
const once = (rows) => [...new Map((rows ?? []).map((r) => [r.BILL_NO ?? r.BILL_ID ?? r, r])).values()]; // 쪽을 넘기는 사이 목록이 바뀌면 같은 안이 두 번 온다
/** 「대한민국헌법」 제53조제1항 — 정부에 이송된 법률안은 15일 이내에 공포한다 */
export const PROMULGATE_DAYS = 15;
const GONE_DAYS = 7;
/** 부칙 타법개정을 보려고 원문을 받는 안(본 법은 우리가 인용하지 않는 안) — 하루 이만큼까지 */
const ADDENDA_MAX = 80;

/**
 * 의안명 → 고치는 법령 이름과 종류. 꼬리(“(대안)”, “(교육위원장)”, “(홍길동의원 등 10인)”, “(정부)”)를 떼고 “일부개정법률안” 같은 말을 뗀다.
 * 법령 이름은 법제처 제명 그대로 남긴다(띄어쓰기는 lawKey로 맞춘다). 못 읽으면 null
 * @returns { law, kind: '일부개정'|'전부개정'|'폐지'|'제정' }
 */
export function billLawName(billName) {
  let s = String(billName ?? '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 4 && /\)\s*$/.test(s); i++) {
    const m = s.match(/\s*\((?:[^()]|\([^()]*\))*\)\s*$/); // “(홍길동의원 등 10인(재발의))”처럼 겹친 괄호도
    if (!m) break;
    s = s.slice(0, m.index).trim();
  }
  s = s.replace(/(법률안)에\s*대한\s*수정안$/, '$1');
  let m = s.match(/^(.+?)\s*(일부|전부)\s*개정\s*법률안$/);
  if (m) return { law: m[1].trim(), kind: `${m[2]}개정` };
  m = s.match(/^(.+?)\s*폐지\s*법률안$/);
  if (m) return { law: m[1].trim(), kind: '폐지' };
  m = s.match(/^(.+(?:법|법률))안$/);
  if (m) return { law: m[1].trim(), kind: '제정' };
  return null;
}

/**
 * 부칙ㆍ개정문 머리에서 뗀 법령 이름 다듬기 — 앞에 붙은 항 번호(“① ”, “<25> ”), 조 머리(“제3조(다른 법률의 개정) ”),
 * “법률 제21446호 ”, 꼬리 “일부개정법률”, 낫표(「」)를 뗀다. 법령 이름 자체는 그대로
 */
export function cleanLawName(s) {
  let t = String(s ?? '').replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 4; i++) t = t.replace(/^(?:제\s*\d+\s*조(?:의\s*\d+)?\s*\([^)]*\)\s*|[①-⑳㉑-㉟㊱-㊿]\s*|<\s*\d+\s*>\s*|법률\s*제\s*\d+\s*호\s*)/, '').trim();
  return t.replace(/\s*(?:일부|전부)\s*개정\s*법률$/, '').replace(/^「(.+)」$/, '$1').trim();
}

// 꼬리말 — “○○에 관한 법률”ㆍ“○○에 관한 법”ㆍ“○○법률”ㆍ“○○법”은 같은 몸통(○○)으로 본다. 기본법ㆍ특별법은 다른 법이라 떼지 않는다
const TAIL = /(?:에관한법률|에관한법|법률|법)$/;
const LAWISH = /(?:법|법률)$/;
/** 법령 이름의 몸통 — 띄어쓰기ㆍ가운뎃점(lawKey)과 꼬리말을 뗀 것 */
export const lawCore = (s) => lawKey(cleanLawName(s)).replace(TAIL, '');

/**
 * 같은 법령으로 확인된 이름 묶음 — 검진 결과 lawVersions는 조례가 인용한 이름과 법제처 현행 이름(이름이 바뀐 법령의 옛 이름ㆍ틀린 이름 포함)을
 * 같은 판 식별값으로 싣는다. 법령ID(id)가 있으면 그것으로, 없으면 판(v)으로 묶는다 → Map(lawKey → 묶음 열쇠)
 */
export function lawGroups(lawVersions) {
  const g = new Map();
  for (const [k, v] of Object.entries(lawVersions ?? {})) if (/^m/.test(String(v?.v ?? ''))) g.set(lawKey(k), String(v.id ?? v.v));
  return g;
}

/**
 * 의안이 고치는 법령 이름 → 우리 인용과 맞는 열쇠들
 *   정확히 같음(exact) — 우리 법령 목록(lawVersions)이나 인용 색인에 같은 이름(lawKey)이 있다
 *   비슷함(similar) — 같은 법령의 다른 이름(검진이 같은 법령으로 확인한 옛 이름 등)이나 꼬리말만 다른 이름. 빼지 않고 ‘확인 필요’로 낮춘다
 * @param ctx { cited: Set(lawKey), keys: 색인 열쇠(lawKey) 배열, groups: lawGroups, names: Map(lawKey → 조례에 적힌 이름) }
 * @returns [{ key, match: 'exact'|'similar', why }]
 */
export function matchLaw(name, { cited = new Set(), keys = [], groups = new Map(), names = new Map() } = {}) {
  const want = lawKey(cleanLawName(name));
  if (!want) return [];
  const all = new Set([...cited, ...keys]);
  const out = [];
  const seen = new Set();
  const shown = (k) => names.get(k) ?? k;
  const add = (key, match, why) => { if (!seen.has(key)) { seen.add(key); out.push({ key, match, why }); } };
  if (all.has(want)) add(want, 'exact', '');
  const g = groups.get(want);
  if (g) for (const [k, gg] of groups) if (gg === g && k !== want) add(k, 'similar', `조례는 같은 법령의 다른 이름(옛 이름 등) 「${shown(k)}」으로 인용`);
  const core = lawCore(want);
  if (core.length >= 3 && LAWISH.test(want)) {
    for (const k of all) if (k !== want && LAWISH.test(k) && lawCore(k) === core) add(k, 'similar', `조례는 꼬리말만 다른 이름 「${shown(k)}」으로 인용`);
  }
  return out;
}

/**
 * 의안 부칙의 다른 법률 개정(“② ○○법 일부를 다음과 같이 개정한다.”) → [{ law, kind: '일부'|'전부', ops, jos }]
 * 의안 해석기가 부칙에서 따로 담은 것(bill.others, from: 'addenda')을 개정 지시로 읽는다. jos는 고치는 조(정답지 채점용)
 */
export function addendaTargets(res) {
  const out = [];
  for (const o of res?.bill?.others ?? []) {
    if (o.from !== 'addenda') continue;
    const law = cleanLawName(o.lawName);
    if (!law) continue;
    const ops = parseAmendment(o.amendLines ?? []).ops ?? [];
    const jos = [...new Set(billChanges(ops.filter((op) => op.loc), null).map((ch) => `제${ch.loc.jo}조${ch.loc.joSub ? '의' + ch.loc.joSub : ''}`))];
    out.push({ law, kind: o.amendKind ?? '일부', ops, jos });
  }
  return out;
}

/** 부칙 타법개정 하나를 compareBill이 읽는 꼴로 */
const addendaRes = (t) => ({ bill: { lawName: t.law, amendKind: t.kind }, amend: { ops: t.ops } });

/**
 * 부칙이 고치는 법(target)을 인용한 곳 판단 — 정답지 채점(test/gold/prewatch-run.js)에서도 쓴다. 부칙에 그 법이 없으면 빈 줄
 */
export function compareAddenda(res, target, entries) {
  const t = addendaTargets(res).find((x) => lawKey(x.law) === lawKey(cleanLawName(target)));
  if (!t) return { rows: [], whole: null };
  const cmp = compareBill(addendaRes(t), t.law, entries);
  return { ...cmp, rows: cmp.rows.map((r) => tagAddenda(r, t.law)) };
}
const tagAddenda = (r, law) => ({ ...r, law: `「${law}」 ${r.law}`, via: '부칙 타법개정', target: law });

/** 이름이 비슷하기만 한 인용의 줄 — 높음을 ‘확인’으로 낮추고 까닭 앞에 이름 확인을 붙인다 */
const soften = (r, h) => ({ ...r, level: r.level === '높음' ? '확인' : r.level, name: '확인 필요', why: `법령 이름 확인 필요(${h.why})${r.why ? ` · ${r.why}` : ''}` });

/**
 * 맞는 열쇠마다 compareBill → 줄 합치기(같은 조례ㆍ조문ㆍ바뀌는 조는 한 줄). 비슷한 이름의 줄은 낮춘다
 * @param mk 줄 고치기(부칙 타법개정 표시 등)
 */
function compareHits(res, lawName, hits, byKey, mk = (r) => r) {
  const rows = [];
  let whole = null;
  for (const h of hits) {
    const cmp = compareBill(res, lawName, byKey.get(h.key) ?? []);
    whole = whole ?? cmp.whole;
    for (const r0 of cmp.rows) {
      const r = mk(h.match === 'similar' ? soften(r0, h) : r0);
      if (!rows.some((x) => x.link === r.link && x.at === r.at && x.law === r.law)) rows.push(r);
    }
  }
  const rank = { 높음: 0, 확인: 1, 참고: 2 };
  rows.sort((x, y) => rank[x.level] - rank[y.level] || x.ord.localeCompare(y.ord, 'ko'));
  return { rows, whole };
}

/** 2026-12-10 → 12. 10. */
export const md = (d) => (DAY.test(String(d ?? '')) ? `${+d.slice(5, 7)}. ${+d.slice(8, 10)}.` : '');
/** 단계 한 줄 — “12. 10. 본회의 가결 · 12. 11. 정부이송 · 늦어도 12. 26. 공포” (이송 전이면 “아직 정부이송 전”) */
export const stageText = (x) => [x.voted ? `${md(x.voted)} 본회의 가결` : '본회의 가결', x.trans ? `${md(x.trans)} 정부이송` : '아직 정부이송 전', ...(x.due ? [`늦어도 ${md(x.due)} 공포`] : [])].join(' · ');

/** 우리가 인용한 법령 — lawVersions의 법령(m…) 열쇠 */
export const citedKeys = (r) => new Set(Object.entries(r?.lawVersions ?? {}).filter(([, v]) => /^m/.test(String(v?.v ?? ''))).map(([k]) => lawKey(k)));

const LEVEL = { high: '높음', medium: '확인', low: '참고' };
const isPassed = (x) => /가결/.test(String(x ?? ''));
const isGone = (x) => /부결|폐기|철회/.test(String(x ?? '')) && !/대안반영|수정안반영/.test(String(x ?? ''));

/**
 * 의안 원문 해석 결과(analyzeFile)와 우리 인용 → 판단 줄
 * @param res analyzeFile 결과, entries 색인의 그 법 인용 [{ ord, c }]
 * @returns { rows: [{ law: 바뀌는 조, ord, at, link, level: 높음|확인|참고, why }], whole }
 */
export function compareBill(res, lawName, entries) {
  const kind = res.bill.amendKind ?? null;
  const ops = (res.amend?.ops ?? []).filter((op) => op.loc);
  const changes = billChanges(ops, null);
  const rename = (res.amend?.ops ?? []).find((op) => op.type === 'rename');
  const rows = [];
  for (const { ord, c } of entries) {
    const cite = { kind: 'law', article: c.article, locs: c.locs ?? [], context: c.context, unsure: !!c.unsure };
    const joLocs = cite.locs.filter((l) => l.jo);
    const a = withUnsure(withWhole(withRename(assessCitation(cite, changes, []), rename, cite), kind, cite), cite);
    if (a.level === 'none') continue;
    // 법 전체ㆍ목적 조ㆍ별표 인용의 ‘참고’는 칸이 넘치지 않게 뺀다(조 안 신설만 참고로) — 제명 변경ㆍ전부개정ㆍ폐지는 아래에서 높음ㆍ확인으로 온다
    if (a.level === 'low' && !joLocs.length) continue;
    const touched = [...new Set(changes.filter((ch) => joLocs.some((l) => within(l, ch.loc) || within(ch.loc, l))).map((ch) => locKey(ch.loc) + (ch.kind === 'delete' ? ' 삭제' : ch.kind === 'move' ? ` → ${locKey(ch.to)}` : ch.kind === 'insert' ? ' 신설' : '')))];
    const law = kind === '폐지' ? '법 폐지' : kind === '전부' ? '전부개정' : [...(rename ? ['제명'] : []), ...touched.slice(0, 3)].join(', ') || joLocs.map(locKey).join(', ');
    const key = `${ord.link}|${c.article.label}|${law}`;
    if (rows.some((x) => x.key === key)) continue;
    // 맞닿은 조(정답지 채점용) — 인용한 조 가운데 이 안이 고치는 조
    const jos = [...new Set(joLocs.filter((l) => changes.some((ch) => ch.loc.jo === l.jo && (ch.loc.joSub || 0) === (l.joSub || 0))).map((l) => `제${l.jo}조${l.joSub ? '의' + l.joSub : ''}`))];
    rows.push({ key, law, ord: ord.name, at: c.article.label, cited: joLocs.map(locKey).join(', '), link: ord.link, level: LEVEL[a.level], why: a.reasons?.[0] ?? '', jos });
  }
  const rank = { 높음: 0, 확인: 1, 참고: 2 };
  rows.sort((x, y) => rank[x.level] - rank[y.level] || x.ord.localeCompare(y.ord, 'ko'));
  return { rows: rows.map(({ key, ...x }) => x), whole: ['전부', '폐지'].includes(kind) ? kind : null };
}

/** 의안 원문 받아 읽기 — 위원회제출안부터 두 개까지. 못 받거나 못 읽으면 { error } */
async function readBillText(api, billId) {
  let docs;
  try { docs = api.pickDocs(await api.billDocs(billId)); } catch (e) { return { error: `의안 문서 목록을 받지 못했습니다(${e.message})` }; }
  if (!docs.length) return { error: '의안 상세 화면에 원문 파일이 없습니다' };
  let err = null;
  for (const d of docs.slice(0, 2)) {
    for (const url of [d.hwp, d.pdf].filter(Boolean)) {
      try {
        const res = api.analyzeFile(await api.billFile(url));
        if (res.bill?.lawName && ((res.amend?.ops?.length ?? 0) > 0 || ['전부', '폐지', '제정'].includes(res.bill.amendKind))) return { res, doc: { title: d.title.replace(/^.*심사정보\s*/, ''), url } };
        err = '원문에서 개정 지시를 읽지 못했습니다';
      } catch (e) { err = `원문을 받지 못했습니다(${e.message})`; }
    }
  }
  return { error: err };
}

const DEFAULT_API = async () => {
  const asm = await import('./law/assembly.js');
  const { analyzeFile } = await import('./analyze.js');
  const { batchResult } = await import('./checkup/stats.js');
  const { buildIndex } = await import('./mcp/impact.js');
  const { homeOf } = await import('./mcp/common.js');
  return { ...asm, analyzeFile, batchResult, buildIndex, homeOf, today: kstToday };
};

/** 저장해 둔 것 */
export function readPre(org, { dir = WATCH_DIR } = {}) {
  try { return JSON.parse(fs.readFileSync(preFile(org, dir), 'utf8')); } catch { return null; }
}

/**
 * 계산해서 파일로 — 국회 목록 두세 번, 우리 법령에 걸린 의안만 상세ㆍ원문을 받는다
 * @param api 시험에서 가짜로 바꿔 넣는다
 */
export async function buildPre(org, { dir = WATCH_DIR, api = null } = {}) {
  api = api ?? await DEFAULT_API();
  const today = api.today();
  const r = api.batchResult(org);
  if (!r?.lawVersions) throw new Error(`“${org}”의 검진 결과(법령 시행일 기록)가 없습니다. 건강검진을 먼저 돌려 주세요.`);
  const cited = citedKeys(r);
  const home = api.homeOf(org);
  const src = await api.buildIndex(home);
  const byKey = new Map();
  const names = new Map();
  for (const [k, list] of src.idx) { const lk = lawKey(k); byKey.set(lk, [...(byKey.get(lk) ?? []), ...list]); if (!names.has(lk)) names.set(lk, k); }
  const ctx = { cited, keys: [...byKey.keys()], groups: lawGroups(r.lawVersions), names };
  const ordsOf = (keys) => [...new Map(keys.flatMap((key) => byKey.get(key) ?? []).map((e) => [e.ord.link, e.ord.name])).values()];
  const allOrds = new Set();
  const prev = readPre(org, { dir });
  const age = api.assemblyAge(today);
  const notes = [];

  const passed = await api.passedBills(age);
  // 국회 대수가 바뀐 직후 — 앞 대수 막바지에 가결되어 아직 공포되지 않은 법률이 새 대수 목록에는 없다(이송 뒤 15일 안에 공포). 45일 동안은 함께 본다
  const before = api.assemblyAge(addDays(today, -45));
  if (before !== age) {
    try {
      const old = await api.passedBills(before), have = new Set(passed.rows.map((x) => String(x.BILL_NO)));
      passed.rows = [...passed.rows, ...old.rows.filter((x) => !have.has(String(x.BILL_NO)))];
    } catch (e) { notes.push(`제${before}대 국회 막바지에 가결된 법률은 보지 못했습니다(${e.message}). 아직 공포되지 않은 것이 있는지 확인하세요.`); }
  }
  if (!passed.keyed) notes.push('열린국회정보 인증키가 없어 국회 목록을 최근 5건만 보았습니다. .env에 ASSEMBLY_KEY를 넣으면 모두 봅니다.');
  else if (passed.partial) notes.push(`국회 목록이 많아 ${passed.rows.length}건까지만 보았습니다(모두 ${passed.total}건).`);

  // 한 건 세부 — 공포일이 목록보다 먼저 들어올 수 있다. 공포됐으면 null
  const stageOf = async (row) => {
    let one = null;
    try { one = await api.billInfo(row.BILL_NO); } catch { one = null; }
    if (one && day(one.PROM_DT)) return null;
    const voted = day(row.RGS_PROC_DT) ?? day(one?.RGS_RSLN_DT);
    const trans = day(one?.GVRN_TRSF_DT) ?? day(row.CURR_TRANS_DT);
    return { voted, trans, due: trans ? addDays(trans, PROMULGATE_DAYS) : null };
  };
  /** 항목 하나 — name은 바뀌는 법(우리가 인용한 법), hits는 그 법과 맞는 우리 인용 열쇠 */
  const newItem = (row, st, name, kind, hits, extra = {}) => {
    const ords = ordsOf(hits.map((h) => h.key));
    ords.forEach((o) => allOrds.add(o));
    // 인용이 실제로 걸린 열쇠로 판단한다 — lawVersions는 법제처 현행 이름도 싣기 때문에, 조례는 옛 이름으로만 인용했어도 현행 이름이 ‘같음’으로 걸린다
    const used = hits.filter((h) => byKey.get(h.key)?.length);
    const basis = used.length ? used : hits;
    const match = basis.some((h) => h.match === 'exact') ? 'exact' : 'similar';
    const item = { stage: null, billNo: String(row.BILL_NO), billId: row.BILL_ID, name, kind, billName: row.BILL_NM, result: row.PROC_RESULT_CD, ...st, ords: ords.length, ordNames: ords.slice(0, 20), link: row.LINK_URL, rows: [], cand: 0, status: 'check', doc: null, note: null, match, ...extra };
    item.stage = stageText(item);
    if (match === 'similar') item.nameNote = `의안의 법령 이름 「${name}」이 우리 조례가 인용한 이름과 꼭 같지 않습니다(${basis.filter((h) => h.match === 'similar').map((h) => h.why).join('; ')}). 같은 법인지 확인하세요.`;
    return item;
  };
  /** 판단 줄을 넣고 상태를 정한다 — 이름이 비슷하기만 한 항목은 고칠 곳 후보가 있어도 ‘확인 필요’ */
  const settle = (item, cmp, doc) => {
    item.rows = cmp.rows;
    item.doc = doc;
    item.cand = cmp.rows.filter((x) => x.level !== '참고').length;
    item.status = item.match === 'similar' ? 'check' : item.cand ? 'fix' : 'none';
    if (cmp.whole) item.note = [item.note, `${cmp.whole === '폐지' ? '폐지' : '전부개정'}안이라 조 번호로 맞댈 수 없어 인용한 곳을 모두 확인 대상으로 두었습니다.`].filter(Boolean).join(' ');
  };
  const finish = (item) => { item.note = [item.nameNote, item.note].filter(Boolean).join(' ') || null; delete item.nameNote; items.push(item); };
  const lateNote = (item) => { if (item.due && item.due < today) item.note = [item.note, '공포 기한이 지났는데 국회 자료에 공포일이 아직 없습니다. 법제처에서 공포 여부를 확인하세요.'].filter(Boolean).join(' '); };
  /** 부칙 타법개정 → 항목들(우리가 인용한 법마다 하나) */
  const addendaItems = (row, st, carrier, t) => {
    const out = [];
    for (const target of addendaTargets(t.res)) {
      if (lawKey(target.law) === lawKey(carrier)) continue;
      const hits = matchLaw(target.law, ctx);
      if (!hits.length) continue;
      const item = newItem(row, st, target.law, '부칙 타법개정', hits, { via: '부칙 타법개정', carrier });
      item.note = `「${carrier}」 개정안의 부칙이 이 법을 함께 고칩니다(부칙 타법개정).`;
      lateNote(item);
      settle(item, compareHits(addendaRes(target), target.law, hits, byKey, (r) => tagAddenda(r, target.law)), t.doc);
      out.push(item);
    }
    return out;
  };

  const items = [], gone = [], later = [];
  for (const row of once(passed.rows)) {
    const nm = billLawName(row.BILL_NM);
    if (!nm) continue;
    const hits = matchLaw(nm.law, ctx);
    if (isGone(row.PROC_RESULT_CD)) {
      const d = day(row.RGS_PROC_DT);
      if (hits.length && d && d >= addDays(today, -GONE_DAYS)) gone.push({ billNo: String(row.BILL_NO), name: nm.law, billName: row.BILL_NM, result: row.PROC_RESULT_CD, date: d, link: row.LINK_URL });
      continue;
    }
    if (!isPassed(row.PROC_RESULT_CD) || day(row.ANNOUNCE_DT)) continue;
    // 본 법은 우리가 인용하지 않는 안 — 부칙 타법개정만 뒤에서 본다
    if (!hits.length) { later.push({ row, nm }); continue; }
    const st = await stageOf(row);
    if (!st) continue;
    const item = newItem(row, st, nm.law, nm.kind, hits);
    lateNote(item);
    const t = await readBillText(api, row.BILL_ID);
    if (t.error) item.note = [`${t.error}. 원문을 직접 보세요.`, item.note].filter(Boolean).join(' ');
    else {
      settle(item, compareHits(t.res, nm.law, hits, byKey), t.doc);
      for (const x of addendaItems(row, st, nm.law, t)) finish(x);
    }
    finish(item);
  }

  // 부칙 타법개정 — 본 법은 우리가 인용하지 않아도 부칙이 우리가 인용한 법을 고칠 수 있다. 원문을 받아 부칙만 본다
  let unread = 0;
  for (const [i, { row, nm }] of later.entries()) {
    if (i >= ADDENDA_MAX) { notes.push(`부칙 타법개정은 공포를 기다리는 안 ${later.length}건 가운데 ${ADDENDA_MAX}건까지만 보았습니다.`); break; }
    const st = await stageOf(row);
    if (!st) continue;
    const t = await readBillText(api, row.BILL_ID);
    if (t.error) { unread++; continue; }
    for (const x of addendaItems(row, st, nm.law, t)) finish(x);
  }
  if (unread) notes.push(`원문을 읽지 못해 부칙에서 다른 법을 함께 고치는지 확인하지 못한 안이 ${unread}건 있습니다(본 법은 우리가 인용하지 않는 안).`);
  const order = { fix: 0, check: 1, none: 2 };
  items.sort((a, b) => order[a.status] - order[b.status] || String(a.due ?? '9').localeCompare(String(b.due ?? '9')) || a.name.localeCompare(b.name, 'ko'));

  // 참고: 상임위ㆍ법사위만 통과한 법률(본회의 전) — 바뀔 수 있어 원문은 받지 않는다
  const pending = [];
  try {
    const p = await api.pendingBills(age);
    for (const row of once(p.rows)) {
      if (day(row.PROC_DT)) continue;
      const nm = billLawName(row.BILL_NAME ?? row.BILL_NM);
      const hits = nm ? matchLaw(nm.law, ctx) : [];
      if (!hits.length) continue;
      pending.push({ billNo: String(row.BILL_NO), name: nm.law, kind: nm.kind, billName: row.BILL_NAME ?? row.BILL_NM, stage: day(row.LAW_PROC_DT) ? '법사위 통과' : '상임위 통과', date: day(row.LAW_PROC_DT) ?? day(row.CMT_PRESENT_DT) ?? day(row.COMMITTEE_RESULT), ords: ordsOf(hits.map((h) => h.key)).length, ...(hits.some((h) => h.match === 'exact') ? {} : { match: 'similar' }), link: `https://likms.assembly.go.kr/bill/billDetail.do?billId=${encodeURIComponent(row.BILL_ID)}` });
    }
    if (!p.keyed && p.total > p.rows.length) notes.push(`본회의를 기다리는 법률도 ${p.total}건 가운데 5건만 보았습니다.`);
  } catch (e) { notes.push(`본회의를 기다리는 법률 목록을 받지 못했습니다(${e.message}).`); }

  // 어제까지 보이던 안이 부결ㆍ폐기되면 한 주 동안 ‘폐기됨’으로
  const seen = new Set(gone.map((g) => g.billNo));
  for (const g of prev?.gone ?? []) if (!seen.has(g.billNo) && g.date >= addDays(today, -GONE_DAYS)) { gone.push(g); seen.add(g.billNo); }

  const out = {
    org, day: today, source: '국회', age, keyed: !!passed.keyed,
    items, pending, gone,
    counts: { items: items.length, ords: allOrds.size, fix: items.filter((x) => x.status === 'fix').length, check: items.filter((x) => x.status === 'check').length },
    notes,
  };
  fs.mkdirSync(dir, { recursive: true });
  writeWhole(preFile(org, dir), JSON.stringify(out));
  return out;
}

/**
 * MCP 도구 recent_law_changes에 붙이는 ‘예고 중’ 묶음 — 저장해 둔 파일만 읽는다(국회를 새로 부르지 않는다)
 * @param only 이 이름이 든 법률만, per 법률마다 고칠 곳 후보 몇 줄까지
 */
export function preForMcp(pre, { only = '', per = 5 } = {}) {
  if (!pre) return null;
  const pick = (x) => !only || lawKey(x.name).includes(lawKey(only));
  const items = (pre.items ?? []).filter(pick), pending = (pre.pending ?? []).filter(pick), gone = (pre.gone ?? []).filter(pick);
  if (!items.length && !pending.length && !gone.length && !(pre.notes ?? []).length) return null;
  const verdict = (x) => (x.status === 'fix' ? `고칠 곳 후보 ${x.cand}곳` : x.status === 'check' ? (x.match === 'similar' && x.doc ? `확인 필요(법령 이름이 비슷함${x.cand ? `, 고칠 곳 후보 ${x.cand}곳` : ''})` : '원문 확인 필요') : '고칠 곳 없음');
  return {
    확인일: pre.day,
    보는_법: '국회 본회의를 통과했지만 아직 공포되지 않은 법률 가운데 우리 자치법규가 인용한 것입니다(다른 법 개정안의 부칙이 함께 고치는 것 포함, 법령 이름이 비슷하기만 하면 확인 필요로 표시). 공포되면 위 법령 목록(바뀐 법령)으로 옮겨집니다. 판단은 국회 의안 원문의 개정 지시와 조례 인용을 글자 규칙으로 맞댄 것입니다(우리 판단).',
    법률: items.map((x) => ({
      법률: x.name, 개정_구분: x.kind, ...(x.via ? { 경로: `「${x.carrier}」 개정안의 부칙 타법개정` } : {}), 단계: x.stage ?? stageText(x), 우리_자치법규_수: x.ords, 판단: verdict(x),
      ...(x.rows?.length ? { 고칠_곳_후보: x.rows.slice(0, per).map((r) => ({ 바뀌는_조: r.law, 자치법규: r.ord, 조문: r.at, 판단: r.level, ...(r.name ? { 이름: r.name } : {}), 까닭: r.why, 원문주소: r.link })), ...(x.rows.length > per ? { 더_있음: `${x.rows.length - per}곳 더 있습니다.` } : {}) } : {}),
      ...(x.note ? { 알림: x.note } : {}),
      근거: x.doc ? `국회 의안 원문(${x.doc.title})` : '국회 의안 원문을 읽지 못함',
      의안_원문: x.link,
    })),
    ...(pending.length ? { 참고_상임위나_법사위만_통과: pending.map((x) => `${x.name}(${x.stage}${x.date ? ` ${md(x.date)}` : ''}${x.match === 'similar' ? ', 법령 이름 확인 필요' : ''})`) } : {}),
    ...(gone.length ? { 폐기됨: gone.map((x) => `${x.name}(${x.result}, ${md(x.date)})`) } : {}),
    ...((pre.notes ?? []).length ? { 알림: pre.notes } : {}),
    정부_입법예고: '시행령과 시행규칙 예고(국민참여입법센터)는 인증키 승인 뒤에 함께 봅니다.',
  };
}
