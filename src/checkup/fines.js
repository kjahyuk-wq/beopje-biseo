/**
 * 과태료 금액을 개별 법의 상한과 맞대기 — 건강검진의 ‘조례 안 인용·충돌’ 칸에 덧붙인다(2026. 11. 26., 결선 뒤 새 기능)
 *
 * 지금까지는 지방자치법 제34조 한도(1천만원)만 봤다. 개별 법이 과태료를 정하고 금액 일부를 조례에 맡긴 경우
 * (산불 근처 소각 — 법 50만원 이하인데 조례 75만원, 2020 정부 「불합리한 자치법규 정비방안」 위임범위 일탈 사례) 조례 금액이 법 상한을 넘으면 안 된다.
 *   1) 과태료를 적은 조례 조문이 인용한 법 조문 가운데 과태료 조(제목에 “과태료”, 또는 “과태료를 부과한다”)만 본다
 *      — 위반 행위의 근거로 인용한 조(“법 제10조를 위반한 자”)는 상한이 없으니 맞대지 않는다
 *   2) 그 조(항을 밝혔으면 그 항)의 “○○만원 이하의 과태료” 가운데 가장 큰 금액을 법 상한으로 — 항마다 금액이 다르면 넉넉한 쪽
 *   3) 조례 조문 본문의 과태료 금액(가장 큰 것)이 법 상한을 넘으면 ‘확인할 것’
 *   4) 본문에 금액이 없고 “별표 N”을 가리키면 조례 별표 N의 금액 칸(머리에 금액·과태료·1차·1회·부과)에서 가장 큰 금액
 *      — “(단위: 만원)”이면 그 칸의 맨 숫자에 1만을, “(단위: 천원)”이면 1천을 곱한다. 표 머리에 적은 단위가 별표 글의 단위보다 먼저다
 * 시행령 별표(부과기준)의 위반 행위별 금액과 맞대는 일은 fines-decree.js가 한다(2026. 11. 30.) — 여기의 법 상한 판정은 그대로다.
 */
import { snippet } from '../bill/text.js';
import { fineWon, parseWon, hanWon } from '../enact/check.js';

export const won = (n) => (n >= 10_000 && n % 10_000 === 0 ? `${(n / 10_000).toLocaleString()}만원` : `${n.toLocaleString()}원`);

/**
 * 법 조문의 과태료 상한 — 과태료 조가 아니면 null
 * @param law findLaw 결과의 law (structure: { 'jo-joSub': { title, texts: { '항-': 글, '항-호': 글 } } })
 */
export function lawFineCap(law, loc) {
  if (!loc?.jo || loc.annex || loc.inRange) return null;
  const a = law?.structure?.[`${loc.jo}-${loc.joSub || 0}`];
  if (!a || a.deleted || a.moved) return null;
  const hangTexts = Object.entries(a.texts ?? {}).filter(([k]) => /^\d+-$/.test(k)).map(([, t]) => t);
  if (!/과태료/.test(a.title ?? '') && !hangTexts.some((t) => /과태료를?\s*부과/.test(t))) return null;
  // 항을 밝혔으면 그 항 — 호 금액이 그 항 글(“다음 각 호의 … 과태료”)에 함께 있다
  const texts = loc.hang && a.texts?.[`${loc.hang}-`] ? [a.texts[`${loc.hang}-`]] : hangTexts;
  const cap = Math.max(0, ...texts.map((t) => fineWon(t)));
  return cap > 0 ? { won: cap, title: a.title ?? '' } : null;
}

export const WON_CELL = /^\d[\d,]*(?:\s*(?:억|천|백|만)\s*(?:\d[\d,]*)?)*\s*원$/;
const AMOUNT_HEAD = /금액|과태료|\d\s*[차회]|부과/;
const NOT_AMOUNT_HEAD = /위반\s*행위|근거|법조문|조문|순번|번호|비고|대상/;
// 과태료 금액이 아닌 칸 — 부과 건수, 가산율(%), 감경 한도 금액, 체납 과태료 금액, 가산금, 1회 사용료 … (3차 검토 2·3)
//   머리 어느 줄에든 이 말이 있으면 그 칸은 금액 칸이 아니다(위아래로 합친 머리 “과태료 / 가산율(%)”)
const OTHER_HEAD = /건수(?!\s*별)|[율률]\s*(?:\(|$)|%|％|퍼센트|가산|감경|경감|체납|사용료|수수료|이용료|점용료|대부료/;
// 감경·체납·가산·사용료·수수료 기준만 적은 별표 — 제목에 “부과”가 함께 있으면(과태료 부과 및 감경 기준) 과태료 별표다
const OTHER_CAPTION = /감경|경감|체납|가산|사용료|수수료/;
const UNIT_MAN = /단위\s*[:：]?\s*만\s*원|\(\s*만\s*원\s*\)/;
const UNIT_BAENGMAN = /단위\s*[:：]?\s*백\s*만\s*원|\(\s*백\s*만\s*원\s*\)/;
const UNIT_CHEON = /단위\s*[:：]?\s*천\s*원|\(\s*천\s*원\s*\)/;
const UNIT_WON = /단위\s*[:：]?\s*원|\(\s*원\s*\)/;
// 글에 적힌 단위 — 만원 1만, 천원 1천, 원 1, 적지 않았으면 null
const unitIn = (t) => (UNIT_BAENGMAN.test(t) ? 1e6 : UNIT_MAN.test(t) ? 1e4 : UNIT_CHEON.test(t) ? 1e3 : UNIT_WON.test(t) ? 1 : null);
export const cellText = (c) => String(c ?? '').trim();
// 금액 칸 글 — “금 500,000원정”의 앞뒤 말을 뗀다
const wonText = (cell) => hanWon(String(cell ?? '').trim()).replace(/^(?:일)?금\s*(?=\d)/, '').replace(/원\s*정$/, '원');
// 합계 줄 — 위반 행위 하나의 금액이 아니다
const SUM_ROW = /^(?:합\s*계|총\s*계|소\s*계|계)$/;
/**
 * 표의 금액 칸과 단위 (3차 검토 2·3)
 *   금액 칸 — 칸 머리(금액도 조문도 없는 위 세 줄까지)에 금액·과태료·1차·1회·부과가 있고, 위반 행위·근거 칸도 건수·가산율·감경·체납·사용료 칸도 아닌 것
 *   단위 — 표 머리에 적은 단위(그 칸 머리 → 표 머리의 다른 칸)가 먼저다. “(원)·금액(원)·(단위: 원)”도 단위를 적은 것.
 *          표 머리에 없을 때만 별표 글의 단위를 쓴다 — 별표 글의 “(단위: 천원)”은 사용료 표의 것일 수 있다
 * @returns { cols: 금액 칸 번호들, other: 금액이 아닌 칸 번호들, unitOf: (칸) → 맨 숫자에 곱할 값(0이면 맨 숫자는 읽지 않는다) }
 */
export function amountCols(table, around) {
  const width = Math.max(0, ...table.map((r) => r.length));
  // 표 맨 위에 함께 들어온 별표 제목·일반기준 줄(가로로 합친 줄 — 모든 칸이 같은 글)은 칸 머리가 아니다.
  //   “과태료의 부과기준(제26조 관련) 1. 일반기준 … 줄여 부과 … 체납 …”이 칸마다 되풀이돼 온다(원주시 옥외광고물 조례 별표 6)
  const caps = [], head = [];
  for (const r of table.slice(0, 8)) {
    const first = cellText(r[0]);
    if (width > 1 && first && r.every((c) => cellText(c) === first)) { if (head.length) break; caps.push(first); continue; }
    if (head.length === 3 || !isHeadRow(r)) break;
    head.push(r);
  }
  const all = [...Array(width).keys()];
  const other = all.filter((j) => head.some((r) => OTHER_HEAD.test(cellText(r[j]))));
  const cols = all.filter((j) => !other.includes(j) && head.some((r) => AMOUNT_HEAD.test(r[j] ?? '') && !NOT_AMOUNT_HEAD.test(r[j] ?? '')));
  const inHead = unitIn([...head.flat(), ...caps].join(' ')), outside = unitIn(around);
  // 단위가 원이면 맨 숫자는 읽지 않는다(예전 그대로) — “300,000”에 천·만을 곱하지만 않는다
  const unitOf = (j) => { const u = unitIn(head.map((r) => r[j] ?? '').join(' ')) ?? inHead ?? outside ?? 0; return u === 1 ? 0 : u; };
  // 표 제목 줄이 수수료·사용료·감경 표라고 적었으면(“광고물등의 허가ㆍ신고 수수료”) 과태료 표가 아니다
  const title = caps.map((c) => c.slice(0, 60)).join(' ');
  return { cols, other, unitOf, notFine: OTHER_CAPTION.test(title) && !/부과|과태료|위반/.test(title) };
}
/**
 * 조례 별표 하나의 과태료 금액(원) 가운데 가장 큰 것 — 금액 칸이 없으면 0
 *   “○○원”은 금액이 아닌 칸(가산금·감경 한도 금액·사용료 …)만 빼고 읽는다. 맨 숫자는 금액 칸에서만, 단위(천원·만원)가 있을 때만.
 * @param annex loadAnnexTables의 한 별표 { header, title, paras, tables: [[[칸 글자]]] }
 * @param fineOnly 참이면 과태료 표만 — 머리에 금액 칸이 있는 표의 금액 칸만 읽고, 감경·체납·가산·사용료 별표는 읽지 않는다(근거 칸 없는 표를 예전 방식으로 볼 때)
 */
export function annexFineWon(annex, fineOnly = false) {
  const around = [annex.header, annex.title, ...(annex.paras ?? [])].join(' ');
  const caption = [annex.header, annex.title].join(' ');
  if (fineOnly && OTHER_CAPTION.test(caption) && !/부과/.test(caption)) return 0;
  let max = 0;
  for (const table of annex.tables ?? []) {
    const { cols, other, unitOf, notFine } = amountCols(table, around);
    if (notFine) continue;
    for (const row of table) {
      if (SUM_ROW.test(cellText(row.find((c) => cellText(c))))) continue;
      row.forEach((cell, j) => {
        const c = wonText(cell);
        if (WON_CELL.test(c)) { if (fineOnly ? cols.includes(j) : !other.includes(j)) max = Math.max(max, parseWon(c)); }
        else if (cols.includes(j) && unitOf(j) && /^\d[\d,]*(?:\.\d+)?$/.test(c)) max = Math.max(max, Math.round(parseFloat(c.replace(/,/g, '')) * unitOf(j)));
      });
    }
  }
  return max;
}

export const NUM_CELL = /^\d[\d,]*(?:\.\d+)?$/;
// 머리 줄 — 금액(○○원·맨 숫자)도, 조문(제○조)도 없는 줄
export const isHeadRow = (row) => !row.some((cell) => { const c = wonText(cell); return WON_CELL.test(c) || NUM_CELL.test(c) || LOC_IN.test(c); });
export const BASIS_HEAD = /근거|법\s*조문|해당\s*조문|관련\s*조문/;
const LOC_IN = /제\s*(\d+)\s*조(?:\s*의\s*(\d+))?(?:\s*제\s*(\d+)\s*항)?/;
/**
 * 별표에 줄마다 근거 법조문 칸이 있으면 줄마다 그 조문의 상한과 맞댄다 (2026. 11. 27. 전국 시·군·구 오탐에서)
 *   예) 완주군 지역보건법 과태료 조례 — 본문은 옛 항 번호(제34조제2항, 지금은 300만원 항)를 들었지만
 *       별표 줄은 “「지역보건법」 제34조”이고 첫 줄(정보 파기)은 ①(3천만원 이하) 몫
 * 줄마다 보느라 놓치지 않게 (2026. 11. 27. 2차 검토):
 *   · 근거 칸의 조문을 모두 본다 — “조례 제9조, 법 제34조제2항”. “조례·규칙 제○조”, “영·시행령·시행규칙 제○조”는 이 법의 조문이 아니다
 *   · 근거 칸이 금액 없는 항(부과ㆍ징수 항 “법 제34조제3항”)을 가리키면 그 조 전체의 상한(항 가운데 가장 큰 금액)과 맞댄다
 *   · 표가 여럿이면 근거 칸이 없는 표는 예전처럼 그 표의 가장 큰 금액을 인용한 조문의 상한(fallback)과 맞댄다 — 과태료 표(머리에 금액 칸)만
 * @param fallback { won, loc } — 조례 조문이 인용한 법 조문의 상한(근거 칸이 없는 표에 쓴다). 없으면 그런 표는 보지 않는다
 * @returns undefined — 근거 칸으로 볼 줄이 없음(예전처럼 별표 전체의 가장 큰 금액), null — 넘는 줄 없음, { won, cap, loc } — 가장 많이 넘은 줄
 */
export function annexRowsOver(annex, law, jo, fallback = null) {
  let found = null, matched = 0;
  const over = (amt, cap, loc) => { if (amt > cap && (!found || amt - cap > found.won - found.cap)) found = { won: amt, cap, loc }; };
  // 이 법의 조문이 아닌 근거 — 조례·규칙 자기 조문, 시행령·시행규칙 조문(법 자체가 시행령·시행규칙이면 그것은 뺀다)
  const other = new RegExp(`(?:조례|${/시행규칙$/.test(law?.name ?? '') ? '' : '규칙|'}${/시행령$/.test(law?.name ?? '') ? '' : '영|령|'}규정)\\s*」?\\s*(?:\\([^()]*\\)\\s*)?$`);
  const plain = [];
  for (const table of annex.tables ?? []) {
    // 머리 줄 — 맨 위(세 줄까지)에서 금액도 조문도 없는 줄. 근거 칸은 머리 줄에서만 찾는다
    //   (위반 행위 칸의 “정당한 근거 없이 …”를 근거 칸으로 잡지 않게, 근거 칸이 빈 데이터 줄을 머리로 잡지 않게)
    let n = 0;
    while (n < Math.min(3, table.length) && isHeadRow(table[n])) n++;
    const heads = table.slice(0, n);
    const width = Math.max(0, ...table.map((r) => r.length));
    const basis = [...Array(width).keys()].find((j) => heads.some((r) => BASIS_HEAD.test(r[j] ?? '')));
    if (basis == null) { plain.push(table); continue; }
    let last = '';
    for (const row of table.slice(n)) {
      // 세로로 병합된 근거 칸은 둘째 줄부터 빈 칸으로 온다 — 바로 위 줄의 근거를 이어받는다
      const cell = String(row[basis] ?? '').trim() || last;
      last = cell;
      // 칸에 적은 조문을 모두 — “조례 제9조, 법 제34조제2항”
      const locs = [...cell.matchAll(new RegExp(LOC_IN, 'g'))]
        .filter((m) => +m[1] === jo && !other.test(cell.slice(0, m.index)))
        .map((m) => ({ jo: +m[1], joSub: m[2] ? +m[2] : 0, hang: m[3] ? +m[3] : 0 }));
      if (!locs.length) continue;
      matched++;
      // 여러 조문이면 넉넉한 쪽. 금액 없는 항만 가리켰으면 그 조 전체의 상한
      let caps = locs.map((loc) => ({ loc, cap: lawFineCap(law, loc) })).filter((x) => x.cap);
      if (!caps.length) caps = [{ ...locs[0], hang: 0 }].map((loc) => ({ loc, cap: lawFineCap(law, loc) })).filter((x) => x.cap);
      if (!caps.length) continue;
      const top = caps.reduce((m, x) => (x.cap.won > m.cap.won ? x : m));
      over(annexFineWon({ ...annex, tables: [[...heads, row]] }), top.cap.won, top.loc);
    }
  }
  // 근거 칸은 있는데 인용한 조와 맞는 줄이 하나도 없으면(근거 칸에 조례 조문만 적은 별표 등) 줄마다 볼 수 없다 — 예전 방식으로
  if (!matched) return undefined;
  // 근거 칸이 없는 표 — 예전처럼 그 표의 가장 큰 금액과 인용한 조문의 상한. 과태료 표일 때만(3차 검토 3):
  //   머리에 금액 칸이 있고 감경·체납·가산·사용료 표가 아닌 것 — “체납 과태료 금액 100만원”, “감경 한도 금액 100만원”은 과태료 금액이 아니다
  if (fallback) for (const table of plain) over(annexFineWon({ ...annex, tables: [table] }, true), fallback.won, fallback.loc);
  return found;
}
// 과태료를 매기지 않는다는 문장(면제·감경)만 있는 조 — “법 제20조제2항에 따른 과태료를 부과하지 아니할 수 있다”(옥외광고물 조례 교육 불참)
//   매기는 문장(“부과한다·부과할 수 있다·부과ㆍ징수한다”, “부과기준은 별표와 같다”)이 함께 있으면 면제만 있는 조가 아니다.
//   “별표에 따라 부과하되(부과하며·부과하고), 경미하면 면제할 수 있다”도 매기는 조다 — 조례 별표의 기준·금액으로 매긴다고 적은 것은 모두(2차 검토)
//   “별표 2에 해당하는 사람이 … 과태료를 부과하지 아니할 수 있다”, “별표 2의 기준에 따라 감경할 수 있다”는 매기는 문장이 아니다
//   금액을 스스로 적은 조는 fineLawItems에서 건너뛰지 않는다 — 그 금액은 맞대야 한다
const IMPOSE_VERB = '부과\\s*(?:한다|할\\s*수\\s*있다|하여야|하되|하며|하고(?!자)|[ㆍ·\\u318D\\u00B7\\u30FB]\\s*징수)';
const IMPOSE = new RegExp(`과태료(?:를|는|의)?[^.。\\n]{0,40}?${IMPOSE_VERB}|과태료(?:의|를)?\\s*부과\\s*기준|과태료\\s*금액|별표[^.。\\n]{0,15}(?:와|과)\\s*같다|별표[^.。\\n]{0,30}?(?:${IMPOSE_VERB}|부과\\s*(?:기준|금액))`);
// 저장본 조문은 호가 한 줄로 붙어 온다(“… 부과ㆍ징수한다.1. … 자: 100만원2. … 자: 500만원”) — 호마다 줄을 나눠 금액표로 읽는다(2026. 12. 22.)
const hoLines = (t) => String(t).replace(/(?<=[다.:원함자]|호)\s*(?=\d{1,2}(?:의\d+)?\.\s*[가-힣「“])/g, '\n');
export const EXEMPT_ONLY = (t) => /과태료(?:를|의)?[^.。\n]{0,30}?(?:부과하지\s*(?:아니|않)|면제|감경|경감)/.test(t) && !IMPOSE.test(t);
// “법 제49조제5항을 제외한 이 조례 위반 행위에 대하여” — 그 조문은 이 과태료의 근거가 아니다(동두천시)
export const EXCLUDED = (t, l) => new RegExp(`제\\s*${l.jo}\\s*조${l.joSub ? `\\s*의\\s*${l.joSub}` : ''}${l.hang ? `\\s*제\\s*${l.hang}\\s*항` : ''}\\s*(?:을|를)?\\s*제외`).test(t);
export const locText = (l) => `제${l.jo}조${l.joSub ? '의' + l.joSub : ''}${l.hang ? `제${l.hang}항` : ''}${l.ho ? `제${l.ho}호` : ''}`;
const ANNEX_REF = /별표\s*(\d+)?(?:\s*의\s*(\d+))?/;
// 조문이 가리킨 조례 자신의 별표 — “영 제51조제1항 별표 4”처럼 법령 별표를 가리킨 것은 조례 별표가 아니다
export const ownAnnexRef = (text) => [...text.matchAll(new RegExp(ANNEX_REF, 'g'))].find((m) => !/(?:영|시행령|시행규칙|」)\s*(?:제\s*\d+\s*조(?:의\s*\d+)?(?:제\s*\d+\s*항)?\s*(?:에\s*따른\s*)?)?$/.test(text.slice(Math.max(0, m.index - 30), m.index)));
// 번호를 적었으면 그 별표, 번호 없이 “별표”라고만 했으면 별표가 하나뿐일 때 그것
export const ownAnnexOf = (ref, list) => { const label = ref[1] ? `별표 ${ref[1]}${ref[2] ? '의' + ref[2] : ''}` : null; return (label ? list.find((a) => a.label === label) : list.length === 1 ? list[0] : null) ?? null; };
/**
 * @param cites [{ ord: meta, c: citedLaws 한 건, law }] — law는 findLaw로 찾은 현행 법령(못 찾았으면 뺀다)
 * @param fineTexts Map(mst → { arts: Map(조 label → 조문 글), ord }) — 과태료를 적은 조가 있는 자치법규만
 * @param loadAnnexes async (ord) → loadAnnexTables 결과 (별표 금액을 볼 때만 부른다)
 * @returns Map(mst → [{ kind: 'fineLaw', where, title, text, cite, target, targetLink, verdict, reason }])
 */
export async function fineLawItems(cites, fineTexts, loadAnnexes = async () => []) {
  const out = new Map();
  const seen = new Set();
  const annexCache = new Map();
  for (const { ord, c, law } of cites) {
    const f = fineTexts.get(ord.mst);
    const text = f?.arts.get(c.article?.label);
    if (!text || !law?.structure) continue;
    // 인용한 과태료 조 가운데 상한이 가장 넉넉한 것
    const caps = (c.locs ?? []).filter((l) => !EXCLUDED(text, l)).map((l) => ({ l, cap: lawFineCap(law, l) })).filter((x) => x.cap);
    if (!caps.length) continue;
    const best = caps.reduce((m, x) => (x.cap.won > m.cap.won ? x : m));
    let mine = fineWon(hoLines(text)), from = '', capOver = null;
    // 면제·감경만 적은 조 — 스스로 적은 금액이 없을 때만 건너뛴다(금액이 있으면 그 금액은 맞대야 한다)
    if (!mine && EXEMPT_ONLY(text)) continue;
    // 조례 별표를 가리켰으면 그 금액도 — 본문 금액과 큰 쪽으로. “영 제51조제1항 별표 4”처럼 법령 별표를 가리킨 것은 조례 별표가 아니다
    const ref = ownAnnexRef(text);
    if (ref) {
      if (!annexCache.has(ord.mst)) annexCache.set(ord.mst, await loadAnnexes(f.ord).catch(() => []));
      const ax = ownAnnexOf(ref, annexCache.get(ord.mst));
      // 별표 줄마다 근거 조문이 적혀 있으면 줄마다 그 조문의 상한과 — 없으면 예전처럼 별표 전체의 가장 큰 금액과 인용한 조문의 상한
      const rows = ax ? annexRowsOver(ax, law, best.l.jo, { won: best.cap.won, loc: best.l }) : undefined;
      if (rows === undefined) {
        const inAnnex = ax ? annexFineWon(ax) : 0;
        if (inAnnex > mine) { mine = inAnnex; from = ax.label; }
      // 본문에 금액을 적었어도 넘는 줄은 알린다 — 본문 금액이 인용한 조문의 상한을 넘으면 그쪽을 먼저(2차 검토: “3천만원 이하 … 별표와 같다” + 50만원 항의 줄 100만원)
      } else if (rows && !(mine > best.cap.won)) { mine = rows.won; from = ax.label; capOver = rows; }
    }
    const capWon = capOver ? capOver.cap : best.cap.won, capLoc = capOver ? capOver.loc : best.l;
    if (!mine || mine <= capWon) continue;
    const key = `${ord.mst}|${c.article.label}|${law.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const where = `「${law.name}」 ${locText(capLoc)}`;
    const item = {
      kind: 'fineLaw', where: c.article.label + (from ? `·${from}` : ''), title: c.article.title || '', text: snippet(text, text.indexOf('과태료')),
      cite: `과태료 ${won(mine)}`, target: `${where}(${won(capWon)} 이하)`, targetLink: law.link, verdict: 'check',
      reason: `조례 과태료${from ? `(${from}의 가장 큰 금액 ${won(mine)})` : `(${won(mine)})`}가 인용한 ${where}의 상한(${won(capWon)} 이하)보다 큽니다 — 법이 정한 범위를 넘은 것인지(위임범위 일탈), 다른 근거의 과태료인지 확인하세요`,
    };
    out.set(ord.mst, [...(out.get(ord.mst) ?? []), item]);
  }
  return out;
}
