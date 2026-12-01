/**
 * 과태료 금액을 상위법 시행령의 과태료 부과기준 별표와 맞대기 — 건강검진의 ‘조례 안 인용·충돌’ 칸에 덧붙인다(2026. 11. 30.)
 *
 * fines.js는 법률이 정한 상한(“○○만원 이하의 과태료”)만 본다. 시행령은 별표에서 위반행위마다, 차수(1차·2차·3차 이상)마다 금액을 정해 둔다.
 * 조례가 같은 위반행위에 다른 금액을 적었으면 시행령 개정이 반영되지 않았거나 맡기지 않은 것을 달리 정한 것일 수 있다.
 *   1) 맞대는 경우 — 과태료를 적은 조례 조문이
 *        ㉮ 시행령의 별표나 과태료 조를 인용했거나(“영 별표 8”, “영 제55조에 따른”)
 *        ㉯ 법률의 과태료 조를 인용했으면(“법 제34조제1항에 따른 과태료”) 그 법 이름에 “시행령”을 붙인 법령의 과태료 별표
 *        약칭 “법”·“영”을 풀지 못한 조문은 그 자치법규가 다른 조에서 인용한 법률로 본다(그 조가 과태료 조인 법이 하나뿐일 때, 이름이 자치법규 이름에 든 법)
 *   2) 조례 쪽 금액 — 조문이 가리킨 조례 별표(과태료 별표일 때만)의 줄, 없으면 본문의 호마다 적은 금액(“1. … 한 자: 100만원”), 그것도 없으면 “○원의 과태료”로 못박은 금액
 *   3) 줄 짝짓기 — 근거 법조문(조·항·호)이 같은 줄 → 여럿이면 위반행위 글이 가장 닮은 줄(아랫줄끼리는 아랫줄 글). 근거 칸이 없으면 위반행위 글로만.
 *        근거 조문이 옛 번호여도 위반행위 글이 뚜렷이 닮은 줄이 있으면 그 줄과 맞댄다. 시행령에 없는 위반행위(조례 고유)는 견주지 않는다
 *   4) 견주기 — 차수가 같은 칸끼리. 시행령이 “○원 이상 ○원 이하”면 그 범위 안인지.
 *        계산식(“○원을 더한 금액”)·“조례로 정하는 금액”·“제3호에 따른 금액”인 줄, 그런 줄이 짝 후보에 섞여 어느 줄이 짝인지 모르는 줄은 견주지 않는다
 *   5) 판정 — 모두 ‘확인할 것’. 지방자치단체가 달리 정할 수 있게 맡긴 범위인지는 사람이 본다(법의 과태료 조가 “조례로 정하는 바에 따라” 부과하게 했으면 그렇다고 함께 알린다).
 *        짝이 분명하지 않은 줄(글이 조금만 닮은 줄, 같은 근거의 시행령 줄이 여럿인데 어느 금액과도 다른 줄)도 빼지 않고 ‘확인할 것’으로 낸다(놓치지 않기)
 *   6) 같은 위반행위인지 분명하지 않은 줄은 한 단계 낮춰 알린다(2026. 11. 30. 전국 저장본 표본 30줄 원문 대조) — 빼지 않는다. 금액이 다르다고 단정하지 않고 까닭을 붙인다
 *        ㉮ 시행령 줄이 특정 중앙행정기관의 처분·검사 전용인데(“보건복지부 소속 공무원의 검사”) 조례 줄에는 그 기관이 없거나 다른 주체가 적힌 줄
 *        ㉯ 조례 줄이 법을 준용하거나(“제18조에 따라 준용하는 법 제34조”) 조례 자체 조문을 위반한 행위인 줄 — 조례가 따로 둔 과태료일 수 있다
 *        ㉰ 근거 조문 번호만 같고 위반행위 글이 전혀 다른 줄 — 법 개정으로 번호가 바뀐 것일 수 있다
 *        ㉱ 본문 금액 뒤의 단서(“단, … 「○○법」 … 에 따라 과태료를 부과한다”)에서야 인용한 법 — 본문 금액이 그 법의 과태료가 아닐 수 있다
 * 법률 상한을 넘는 것은 fines.js가 그대로 낸다. 시행령 금액이 법률 상한 안인지는 보지 않는다(당연하므로).
 * 감경 금액은 과태료로 보지 않는다(감경·체납·가산 칸과 표는 fines.js의 규칙으로 뺀다).
 * 법제처 조회 — 시행령 본문은 조례가 이미 인용해 받아 둔 것을 쓰고(없을 때만 이름으로 한 번 찾는다), 과태료 별표 한글 파일과 조례의 그 별표 파일만 새로 받는다.
 */
import { snippet } from '../bill/text.js';
import { fineWon, parseWon, hanWon } from '../enact/check.js';
import { lawFineCap, amountCols, isHeadRow, cellText, WON_CELL, NUM_CELL, BASIS_HEAD, EXEMPT_ONLY, EXCLUDED, ownAnnexRef, ownAnnexOf, won } from './fines.js';

const WON_TOKEN = /\d[\d,]*(?:\s*(?:억|천|백|만)\s*(?:\d[\d,]*)?)*\s*원/g;
// 계산식 — “80만원+…0.5㎡당 8만원을 더한 금액”, “①의 금액에 1제곱미터마다 10만원 추가”, “100분의 50”
const FORMULA = /더한|더하여|추가|가산|마다|퍼센트|%|％|분의|배(?:를|의|로|\s|$)|곱한|\+|×/;
const LOCAL = /조례로?\s*정/;
const LOC = /제\s*(\d+)\s*조(?:\s*의\s*(\d+))?(?:\s*제\s*(\d+)\s*항)?(?:\s*제\s*(\d+)\s*호(?:\s*의\s*(\d+))?)?/g;
const MORE_HO = /^\s*(?:및|와|과|또는|ㆍ|·|,|、)\s*제\s*(\d+)\s*호(?:\s*의\s*(\d+))?/;
// 이 법의 조문이 아닌 근거 — 조례·규칙 자기 조문, 시행령·시행규칙 조문
const NOT_LAW = /(?:조례|규칙|영|령|규정)\s*」?\s*(?:\([^()]*\)\s*)?$/;

/** 근거 칸의 법 조문들 — [{ jo, joSub, hang, ho, hoSub }] (“법 제20조제1항제1호 및 제1호의2”는 둘) */
export function basisLocs(cell) {
  const s = String(cell ?? ''), out = [];
  for (const m of s.matchAll(LOC)) {
    if (NOT_LAW.test(s.slice(0, m.index))) continue;
    const base = { jo: +m[1], joSub: +(m[2] || 0), hang: +(m[3] || 0) };
    out.push({ ...base, ho: +(m[4] || 0), hoSub: +(m[5] || 0) });
    let rest = s.slice(m.index + m[0].length), k;
    while (m[4] && (k = rest.match(MORE_HO))) { out.push({ ...base, ho: +k[1], hoSub: +(k[2] || 0) }); rest = rest.slice(k[0].length); }
  }
  return out;
}
// 덜 자세히 적은 쪽은 더 자세한 쪽을 품는다 — “법 제34조제2항”은 “법 제34조제2항제1호”와 같은 근거로 본다
const sameBasis = (a, b) => a.jo === b.jo && a.joSub === b.joSub && (!a.hang || !b.hang || a.hang === b.hang) && (!a.ho || !b.ho || (a.ho === b.ho && a.hoSub === b.hoSub));
const exactBasis = (a, b) => a.jo === b.jo && a.joSub === b.joSub && a.hang === b.hang && a.ho === b.ho && a.hoSub === b.hoSub;

/**
 * 금액 칸 하나 읽기
 * @returns null(금액 없음) | { local: true }(조례로 정하는 금액) | { complex: true }(계산식 등 — 견주지 않는다) | { min, max }(한 금액이면 min === max)
 */
export function cellAmount(raw, unit = 0) {
  const c = hanWon(cellText(raw));
  if (!c || /^[-–—‐]+$/.test(c)) return null;
  if (LOCAL.test(c)) return { local: true };
  if (NUM_CELL.test(c)) return unit ? { min: Math.round(parseFloat(c.replace(/,/g, '')) * unit), max: Math.round(parseFloat(c.replace(/,/g, '')) * unit) } : null;
  const toks = [...c.matchAll(WON_TOKEN)].map((m) => parseWon(m[0]));
  if (!toks.length) return null;
  if (FORMULA.test(c)) return { complex: true };
  if (toks.length === 1) {
    if (WON_CELL.test(c) || new RegExp(`^[가-힣\\s]{0,8}${WON_CELL.source.slice(1)}`).test(c)) return { min: toks[0], max: toks[0] }; // “50만원”, “장당 5만원”
    if (/이하|이내|미만|까지/.test(c)) return { min: 0, max: toks[0] };
    return { complex: true };
  }
  if (toks.length === 2 && /이상|초과/.test(c) && /이하|미만/.test(c)) return { min: Math.min(...toks), max: Math.max(...toks) };
  // 한 칸에 아랫줄 금액을 줄줄이 적은 것 — “67만원 117만원 217만원 400만원”, “장당 8천원 장당 17천원 장당 25천원”: 가장 작은 것~가장 큰 것으로 본다
  if (new RegExp(`^(?:(?:[가-힣]당|1?회)?\\s*${WON_TOKEN.source}\\s*)+$`).test(c)) return { min: Math.min(...toks), max: Math.max(...toks), multi: true };
  return { complex: true };
}

const allSame = (r, width) => { const first = cellText(r[0]); return width > 1 && !!first && r.every((c) => cellText(c) === first); };
const VIOLATION_HEAD = /위\s*반|행\s*위|내\s*용|사\s*항/;
const SUB_MARK = /^\s*(?:\d+\)|[가-하]\)|[①-⑳]|[-‧·◦○ㆍ]|\(\d+\)|\([가-하]\))/;
/**
 * 과태료 별표(조례·시행령 공통)를 줄로 읽기
 * @param annex loadAnnexTables의 한 별표 { label, header, title, paras, tables }
 * @returns [{ text: 위반행위 글(아랫줄이면 윗줄 글을 앞에 붙임), basis: [조문], cells: [{ key: 'n1'(1차)·'c0'(차수 없는 금액 칸 순서), label: 칸 머리, min, max | complex | local }] }]
 */
export function fineRows(annex) {
  const around = [annex.header, annex.title, ...(annex.paras ?? [])].join(' ');
  const out = [];
  for (const table of annex.tables ?? []) {
    const width = Math.max(0, ...table.map((r) => r.length));
    const { cols, unitOf, notFine } = amountCols(table, around);
    if (notFine || !cols.length) continue;
    // 머리 줄 — 표 맨 위의 제목·일반기준 줄(모든 칸이 같은 글)은 건너뛰고, 금액도 조문도 없는 줄 세 줄까지
    const heads = [];
    let i = 0;
    for (; i < Math.min(table.length, 8); i++) {
      if (allSame(table[i], width)) { if (heads.length) break; continue; }
      if (heads.length === 3 || !isHeadRow(table[i])) break;
      heads.push(table[i]);
    }
    const headOf = (j) => heads.map((r) => cellText(r[j])).filter(Boolean).join(' ');
    const basisCol = cols.length ? [...Array(width).keys()].find((j) => !cols.includes(j) && heads.some((r) => BASIS_HEAD.test(r[j] ?? ''))) : undefined;
    const textCol = [...Array(width).keys()].find((j) => j !== basisCol && !cols.includes(j) && VIOLATION_HEAD.test(headOf(j).replace(/\s/g, ''))) ?? [...Array(width).keys()].find((j) => j !== basisCol && !cols.includes(j)) ?? 0;
    // 칸 열쇠 — 머리에 “1차·2회”가 있으면 차수, 없으면 금액 칸 순서
    let plain = 0;
    const keys = new Map(cols.map((j) => { const m = headOf(j).match(/(\d)\s*[차회]/); return [j, m ? `n${m[1]}` : `c${plain++}`]; }));
    let lastBasis = '', parent = '', lastText = '', header = null;
    // 가로로 합친 칸 표시(loadAnnexTables가 달아 둔 cont — 앞 칸과 이어진 칸이면 참). 없으면(시험의 맨 표) 칸마다 따로 본다
    const cont = table.cont;
    const order = [...new Set(keys.values())];
    for (const [k, row] of table.slice(i).entries()) {
      const merged = cont?.[i + k];
      if (allSame(row, width)) continue; // 표 안의 “비고” 줄
      const own = cellText(row[basisCol ?? -1] ?? '');
      const t = cellText(row[textCol] ?? '');
      if (basisCol != null && own) { lastBasis = own; parent = t; }
      else if (basisCol == null && t && !SUB_MARK.test(t)) parent = t;
      const text = !t ? lastText : (t !== parent && parent && (SUB_MARK.test(t) || (basisCol != null && !own))) ? `${parent} ${t}` : t;
      if (t) lastText = text;
      let cells = [];
      if (merged) {
        // 합친 칸은 열마다 같은 글이 되풀이돼 온다 — 칸이 시작하는 열의 머리(차수)로 읽는다.
        //   머리 칸과 금액 칸의 합친 너비가 어긋나도(「도로법 시행령」 별표 7: 머리 “1회|2회 2회|3회 3회”, 금액 “100 100|150 150|200”) 1회 100·2회 150·3회 200으로 읽힌다
        //   여러 차수에 걸쳐 합친 칸(“1만원 초과 10만원 이하”)은 시작 칸이 없는 차수에도 같은 금액으로 채운다
        //   합친 칸을 하나로 센 금액 칸 수가 차수 수와 같으면 차례대로 짝짓는다 — 머리 “1차 1차|2차 2차|3차”, 금액 “80|200 200|500 500”은
        //   1차 80·2차 200·3차 500이다(동작구 옥외광고물 조례 별표 6 — 시작 열의 머리로 읽으면 2차 500이 된다)
        const got = new Map(), cover = [];
        const segs = cols.filter((j) => !(merged[j] && cols.includes(j - 1)));
        if (segs.length === order.length && order.length > 1) {
          segs.forEach((j, n) => { const a = cellAmount(row[j], unitOf(j)); if (a) got.set(order[n], { key: order[n], label: headOf(cols.find((c) => keys.get(c) === order[n])), ...a }); });
        } else for (const j of cols) {
          if (merged[j] && cols.includes(j - 1)) continue;
          const a = cellAmount(row[j], unitOf(j));
          if (!a) continue;
          if (!got.has(keys.get(j))) got.set(keys.get(j), { key: keys.get(j), label: headOf(j), ...a });
          for (let n = j + 1; merged[n] && cols.includes(n); n++) cover.push([keys.get(n), a, headOf(n)]);
        }
        for (const [key, a, label] of cover) if (!got.has(key) && key.startsWith('n')) got.set(key, { key, label, ...a });
        cells = order.filter((key) => got.has(key)).map((key) => got.get(key));
      } else {
        let prev = null;
        for (const j of cols) {
          // 차수 머리가 없는 금액 칸에 같은 글이 이어지면 합친 칸으로 보고 한 번만 읽는다
          const raw = cellText(row[j] ?? '');
          if (prev != null && raw && raw === prev && keys.get(j).startsWith('c')) continue;
          prev = raw;
          const a = cellAmount(row[j], unitOf(j));
          if (a) cells.push({ key: keys.get(j), label: headOf(j), ...a });
        }
      }
      if (basisCol != null && own) header = null;
      if (!cells.length) {
        // 금액을 읽지 못한 줄(“제3호에 따른 금액”)도 짝 찾기에는 쓴다 — 빼 두면 조례 줄이 엉뚱한 줄과 짝지어진다(「도로법 시행령」 별표 7 나·다목).
        //   아랫줄들의 머리 줄(“바. 금연구역에서 흡연을 한 경우” 아래 1)~4))은 줄이 아니다 — 금액 있는 아랫줄이 오면 뺀다
        if (basisCol != null && own && t) { header = { text, own: t, basis: basisLocs(own), cells: [] }; out.push(header); }
        continue;
      }
      if (header && !own) { out.splice(out.indexOf(header), 1); header = null; }
      out.push({ text, own: t, basis: basisCol != null ? basisLocs(own || lastBasis) : [], cells });
    }
  }
  return out;
}

const MARK_ROW = /^\[?\s*별표\s*(\d+)(?:\s*의\s*(\d+))?\s*\]?/;
/**
 * “[별표 7]” 머리가 표의 첫 줄(가로로 합친 칸)에 들어 있는 첨부 — 한 파일에 별표 1~7을 함께 넣고 머리를 표 안에 둔 조례(논산시 옥외광고물 조례)
 *   loadAnnexTables는 문단의 머리로만 별표를 나누므로, 표 안의 머리로 한 번 더 나눈 별표를 덧붙인다(이미 있는 이름은 그대로 둔다)
 */
export function withMarkedTables(list) {
  const have = new Set(list.map((x) => x.label)), extra = [];
  for (const x of list) {
    let cur = null;
    for (const table of x.tables ?? []) {
      const width = Math.max(0, ...table.map((r) => r.length));
      let seg = [], segCont = [];
      // 나눈 표에도 가로로 합친 칸 표시(cont)를 이어 준다
      const flush = () => { if (cur && seg.length) cur.tables.push(table.cont ? Object.defineProperty(seg, 'cont', { value: segCont, enumerable: false }) : seg); seg = []; segCont = []; };
      table.forEach((row, i) => {
        const first = cellText(row[0]);
        const m = (width === 1 || allSame(row, width)) && first.length < 40 ? first.match(MARK_ROW) : null;
        if (!m) { seg.push(row); segCont.push(table.cont?.[i] ?? []); return; }
        flush();
        const next = table[i + 1];
        cur = { label: `별표 ${m[1]}${m[2] ? '의' + m[2] : ''}`, header: first, title: next && allSame(next, width) ? cellText(next[0]) : '', paras: [...(x.paras ?? [])], tables: [] };
        if (!have.has(cur.label)) { extra.push(cur); have.add(cur.label); }
      });
      flush();
    }
  }
  return extra.length ? [...list, ...extra.filter((x) => x.tables.length)] : list;
}

// 위반행위 글 닮음 — 띄어쓰기·번호·문장부호를 지운 두 글자 묶음이 겹치는 비율(0~1)
const norm = (s) => String(s ?? '').replace(/^\s*(?:\d+|[가-하])[.)]\s*/, '').replace(/하지\s*아니/g, '않').replace(/하지\s*않/g, '않').replace(/[^가-힣0-9]/g, '');
const grams = (s) => { const g = new Map(); for (let i = 0; i < s.length - 1; i++) g.set(s.slice(i, i + 2), (g.get(s.slice(i, i + 2)) ?? 0) + 1); return g; };
export function similar(a, b) {
  const x = grams(norm(a)), y = grams(norm(b));
  let hit = 0, nx = 0, ny = 0;
  for (const [k, n] of x) { nx += n; hit += Math.min(n, y.get(k) ?? 0); }
  for (const n of y.values()) ny += n;
  return nx + ny ? (2 * hit) / (nx + ny) : 0;
}

// 자치법규 이름이 법 이름을 품었나 — 법 이름(끝의 “법·법률” 뺌)의 두 글자 묶음 가운데 6할 이상이 자치법규 이름에 있다
export function nameCovers(ordName, lawName) {
  const law = norm(String(lawName).replace(/(?:에\s*관한\s*)?(?:특별)?법률?$/, '')), ord = norm(ordName);
  if (law.length < 2) return false;
  let hit = 0;
  for (let i = 0; i < law.length - 1; i++) if (ord.includes(law.slice(i, i + 2))) hit++;
  return hit / (law.length - 1) >= 0.6;
}

// 특정 중앙행정기관의 처분·검사 — “보건복지부 소속 공무원의 검사”, “환경부장관의 명령”, “국가유산청장이 정한”
//   시장·군수·구청장, 시·도지사, 지방자치단체는 조례의 주체이므로 보지 않는다(“구청장”은 앞 글자가 한 자라 걸리지 않는다)
const AGENCY = /([가-힣]{2,10}(?:부|처|청|위원회))\s*(?:(?:장관|위원장|장)\s*)?소속\s*(?:공무원|직원)|([가-힣]{2,10}부)\s*장관(?=[이가의에은는과와]|\s|$)|([가-힣]{2,10}(?:처|청))장(?=[이가의에은는과와]|\s|$)/g;
const NOT_AGENCY = /본부$|(?<!복)지부$|구청$|교육청$/; // 소방본부·협회 지부·자치구청·교육청은 중앙행정기관이 아니다(“보건복지부”는 지부가 아니다)
// 조례 줄에 적힌 다른 주체 — “지방자치단체 소속 공무원”, “시장 소속 공무원”처럼 소속 공무원으로 적은 것만(“전통시장”의 시장을 주체로 읽지 않게)
const LOCAL_ACTOR = /(?:지방\s*자치\s*단체(?:의\s*장)?|(?<![가-힣])(?:[가-힣]{1,4}\s*)?(?:시장|도지사|군수|구청장|교육감))\s*소속\s*(?:공무원|직원)/;
/** 글에 적힌 중앙행정기관 주체들 — [{ name: ‘보건복지부’, shown: ‘보건복지부 소속 공무원’ }] */
export function agenciesIn(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(AGENCY)) {
    const name = m[1] ?? m[2] ?? m[3];
    if (NOT_AGENCY.test(name) || out.some((x) => x.name === name)) continue;
    out.push({ name, shown: m[0].replace(/\s+/g, ' ').trim() });
  }
  return out;
}
const eulo = (w) => ((w.charCodeAt(w.length - 1) - 0xac00) % 28 && (w.charCodeAt(w.length - 1) - 0xac00) % 28 !== 8 ? '으로' : '로');
/**
 * 같은 위반행위인지 분명하지 않은 까닭 — 있으면 그 줄을 한 단계 낮춰 알린다(빼지 않는다)
 *   ㉮ 시행령 줄(짝 후보 모두)이 특정 중앙행정기관의 처분·검사 전용인데 조례 줄에 그 기관이 없다
 *      (조례 줄에 다른 중앙행정기관 이름이 있으면 옛 부처 이름으로 적은 것일 수 있어 같은 주체로 본다)
 *   ㉯ 조례 줄이 법을 준용하거나 조례 자체 조문을 위반한 행위다
 * @returns '' | 안내 글
 */
export function scopeNote(o, ds) {
  if (!o?.text || !ds?.length) return '';
  const each = ds.map((d) => agenciesIn(d.text));
  if (each.every((a) => a.length) && !agenciesIn(o.text).length) {
    const a = each[0].find((x) => each.every((list) => list.some((y) => y.name === x.name)));
    if (a && !o.text.replace(/\s/g, '').includes(a.name)) {
      const local = o.text.match(LOCAL_ACTOR)?.[0].replace(/\s+/g, ' ').replace(/지방 ?자치 ?단체/, '지방자치단체').trim();
      return `시행령 줄은 ‘${a.shown}’의 처분·검사에만 적용되는 줄일 수 있습니다(조례 줄에는 ${local ? `‘${local}’${eulo(local)} 적혀 있습니다` : '그 기관이 적혀 있지 않습니다'}) — 같은 위반행위인지 확인하세요`;
    }
  }
  const JUNYONG = /준용하는\s*(?:법|「)/;
  if (JUNYONG.test(o.text) && !ds.some((d) => JUNYONG.test(d.text))) return '조례 줄은 법을 준용해 조례가 따로 둔 의무를 위반한 행위일 수 있습니다 — 시행령 금액이 그대로 적용되는 위반행위인지 확인하세요';
  if (/제\s*\d+\s*조/.test(o.text) && !/(?:법률?|영|령|」)\s*제\s*\d+\s*조/.test(o.text) && ds.every((d) => /법\s*제\s*\d+\s*조/.test(d.text))) return '조례 줄은 조례 자체 조문을 위반한 행위로 적혀 있습니다 — 시행령 줄과 같은 위반행위인지 확인하세요';
  return '';
}

const one = (c) => (c.min === c.max ? won(c.max) : c.multi ? `${won(c.min)}~${won(c.max)}` : c.min ? `${won(c.min)} 이상 ${won(c.max)} 이하` : `${won(c.max)} 이하`);
// 짝 후보 여러 줄의 금액 범위 — 칸 열쇠마다 가장 작은 것~가장 큰 것. 계산식 칸이 낀 열쇠는 뺀다
function envelope(rows) {
  const by = new Map();
  for (const d of rows) for (const c of d.cells) {
    const e = by.get(c.key) ?? { key: c.key, label: c.label, min: Infinity, max: 0, bad: false };
    if (c.max == null) e.bad = true; else { e.min = Math.min(e.min, c.min); e.max = Math.max(e.max, c.max); }
    by.set(c.key, e);
  }
  return { text: '', basis: [], cells: [...by.values()].filter((e) => !e.bad).map(({ bad, ...e }) => e) };
}
const cellLabel = (c) => (/^n(\d)/.test(c.key) ? `${c.key.slice(1)}차 ` : '');
export const rowAmounts = (r) => r.cells.map((c) => `${cellLabel(c)}${c.local ? '조례로 정하는 금액' : c.complex ? '계산식' : one(c)}`).join('·');
const nums = (r) => r.cells.filter((c) => c.max != null);
// 낮춰 알리는 줄 — 짝이 분명하지 않음(unsure), 같은 위반행위인지 확인 필요(scope)
const LOW = new Set(['unsure', 'scope']);
const FAR_NOTE = '근거 조문 번호는 같지만 위반행위 글이 다릅니다 — 법 개정으로 조문 번호가 바뀌었는지, 같은 위반행위인지 확인하세요';

/**
 * 조례 줄 하나와 시행령 줄 하나 견주기
 * @returns null(같음·견줄 수 없음) | { type: 'over'(시행령보다 큼) | 'under'(작음) | 'mixed'(크기도 작기도) | 'shape'(차수 구조가 다름) }
 */
export function compareRow(o, d) {
  if (d.cells.some((c) => c.local)) return null; // 조례로 정하게 맡긴 줄
  const oa = nums(o), da = nums(d);
  if (!oa.length || !da.length) return null;
  const staged = (cs) => cs.some((c) => c.key.startsWith('n'));
  let over = false, under = false, shape = false;
  // 조례가 “○원 이하”로만 적은 칸(min 0)은 위쪽만 본다 — 상한을 옮겨 적은 것이라 ‘작다’고 하지 않는다
  const cmp = (a, b) => { if (a.max > b.max) over = true; if (a.min > 0 && a.min < b.min) under = true; };
  if (staged(oa) === staged(da) && staged(oa)) {
    // 차수가 같은 칸끼리 — 한쪽에만 있는 차수는 구조가 다른 것(시행령의 계산식 칸은 뺀다)
    for (const a of oa) { const b = d.cells.find((c) => c.key === a.key); if (!b) shape = true; else if (b.max != null) cmp(a, b); }
    for (const b of da) if (!o.cells.some((c) => c.key === b.key)) shape = true;
  } else if (staged(oa) === staged(da)) {
    // 둘 다 차수 없음 — 칸 수가 같으면 차례로, 다르면 조례 금액마다 시행령의 어느 칸 안에 드는지
    if (oa.length === da.length && o.cells.length === d.cells.length) oa.forEach((a, k) => cmp(a, da[k]));
    else for (const a of oa) if (!da.some((b) => a.max <= b.max && (!a.min || a.min >= b.min))) { if (a.max > Math.max(...da.map((b) => b.max))) over = true; else if (a.min && a.min < Math.min(...da.map((b) => b.min))) under = true; else shape = true; }
  } else {
    // 한쪽만 차수로 나눔 — 나눈 쪽 금액이 모두 같고 나누지 않은 쪽과 같으면 같은 것
    const [multi, single] = staged(oa) ? [oa, da] : [da, oa];
    const flat = multi.every((c) => c.min === multi[0].min && c.max === multi[0].max);
    if (flat && single.every((c) => c.min === single[0].min && c.max === single[0].max)) cmp(oa[0], da[0]);
    else if (oa.some((c) => c.multi)) {
      // 조례가 차수별 금액을 한 칸에 줄줄이 적은 것(“가. 연 1회 80만원 나. 연 2회 200만원 …”) — 구조가 다른 것이 아니다. 시행령 금액 범위를 벗어나는지만 본다
      const lo = Math.min(...da.map((c) => c.min)), hi = Math.max(...da.map((c) => c.max));
      for (const a of oa) { if (a.max > hi) over = true; if (a.min > 0 && a.min < lo) under = true; }
    } else {
      shape = true;
      // 시행령의 어느 차수보다도 크거나 작으면 그쪽으로 알린다
      const top = Math.max(...oa.map((c) => c.max));
      if (top > Math.max(...da.map((c) => c.max))) over = true;
      else if (oa.every((c) => c.min > 0) && top < Math.min(...da.map((c) => c.min))) under = true;
    }
  }
  if (over && under) return { type: 'mixed' };
  if (over) return { type: 'over' };
  if (under) return { type: 'under' };
  return shape ? { type: 'shape' } : null;
}

// 윗줄 글을 이어받은 아랫줄인가 — “가. 광고물을 표시한 경우” 아래의 “1) 입간판 …”
const lined = (r) => !!r.own && r.own !== r.text;
// 위반행위를 글로 적은 줄인가 — 숫자와 구간·차수 말(“이상·미만·1차 위반·경우”)을 빼고도 여덟 자 이상 남는다
const wordy = (s) => norm(s).replace(/\d/g, '').replace(/이상|이하|미만|초과|이내|위반|경우|차|회/g, '').length >= 8;

/**
 * 조례 줄 하나의 짝(시행령 줄) 찾기 — 아래 차례로 본다
 *   ① 근거 법조문이 같은 줄들(조·항·호가 꼭 같은 줄이 있으면 그 줄들만)
 *   ② 위반행위 글이 뚜렷이 닮은 줄(0.6 이상, 둘째와 0.08 이상 차이)이 ①에 없으면 그 줄 하나로 — 근거 번호가 옛 것인 조례
 *   ③ ①도 ②도 없으면 조금 닮은 줄(0.4 이상)을 분명하지 않은 짝으로, 그것도 없으면 짝 없음(조례 고유 위반행위)
 *   ④ 금액을 한 칸에 줄줄이 적은 조례 줄은 짝의 형제 줄(근거가 같은 줄)까지 모은다 — 시행령의 아랫줄 여럿과 짝이다
 *   ⑤ 여럿이면 글이 가장 닮은 줄로 좁힌다(아랫줄끼리는 아랫줄 글로). 좁히지 못하면 여럿인 채로 둔다
 *   ⑥ 근거만 걸치고(조만 같고) 글이 전혀 다르면 짝 없음, 글이 조금만 닮았으면 분명하지 않은 짝
 *   ⑦ 근거 조문 번호(조·항·호)는 꼭 같은데 위반행위 글이 전혀 다르면(0.2 미만) 분명하지 않은 짝 — 법 개정으로 번호가 바뀐 것일 수 있다
 *      (영도구 전통시장 조례: 법 제74조제2항제2호가 자료 제출 거부에서 온누리상품권 결제 거절로 바뀜)
 * @returns null(짝 없음) | { cand: [시행령 줄], sure: 짝이 분명한가, far: 근거 번호만 같고 글이 전혀 다른가 }
 */
function pairFor(o, decRows) {
  const multi = nums(o).some((c) => c.multi);
  // 시행령의 아랫줄(“가. 법 제8조를 위반하여 … 버린 경우” 아래 “나) 비닐봉지 … 를 이용하여 생활폐기물을 버린 경우”)은 아랫줄 글만으로도 견준다 —
  //   윗줄 글이 길면 조례 줄(“2. 간이보관기구(비닐봉지 …)를 이용하여 폐기물을 버리는 행위”)과 닮은 정도가 묻혀 짝을 놓친다(진안군 폐기물 조례 별표 3). “1) 1차 위반” 같은 짧은 아랫줄은 뺀다
  //   면적·기간 구간만 적은 아랫줄(“- 8㎡ 이상 10㎡ 미만”, “3) 180일 이상 1년 미만”)끼리는 구간 말만 닮아 엉뚱한 줄이 짝지어진다 — 위반행위를 글로 적은 아랫줄만 본다
  //   (연수구 옥외광고물 조례 별표 6: 벽보·전단 “8㎡ 이상 10㎡ 미만” 줄이 시행령의 변경등록 “180일 이상 1년 미만” 줄과 맞대어졌다)
  const mineOwn = lined(o) ? o.own : o.text;
  const ownSim = (d) => (lined(d) && wordy(d.own) && wordy(mineOwn) ? similar(mineOwn, d.own) : 0);
  const sims = decRows.map((d) => ({ d, s: Math.max(similar(o.text, d.text), ownSim(d)) })).sort((a, b) => b.s - a.s);
  // 근거 조문만 걸친 후보가 글이 전혀 다를 때 — 글이 조금 닮은 줄(0.4 이상)이 따로 있으면 그 줄을 분명하지 않은 짝으로(놓치지 않기), 없으면 짝 없음
  //   조례가 옛 호 번호를 적어 엉뚱한 줄이 근거로 걸린 경우다(제주 지적측량업 조례 별표 4: “법 제111조제1항제17호” → 지금은 제2항제4호)
  const weakPair = () => (sims[0] && sims[0].s >= 0.4 ? { cand: [sims[0].d], sure: false, far: false } : null);
  const simOf = (d) => sims.find((x) => x.d === d)?.s ?? 0;
  const top = sims[0];
  // ①
  let cand = o.basis.length ? decRows.filter((d) => d.basis.some((b) => o.basis.some((a) => sameBasis(a, b)))) : [];
  const exact = cand.filter((d) => d.basis.some((b) => o.basis.some((a) => exactBasis(a, b))));
  if (exact.length) cand = exact;
  let sure = true;
  // ② ③
  if (top && top.s >= 0.6 && !cand.includes(top.d) && (sims.length < 2 || top.s - sims[1].s >= 0.08)) cand = [top.d];
  else if (!cand.length) {
    if (!top || top.s < 0.4) return null;
    cand = [top.d]; sure = false;
  }
  // ④
  if (multi && cand.length === 1 && cand[0].basis.length) {
    const sib = decRows.filter((d) => d.basis.some((b) => cand[0].basis.some((a) => exactBasis(a, b))));
    if (sib.length > 1) cand = sib;
  }
  // ⑦
  const far = !!o.text && exact.length > 0 && cand.every((d) => exact.includes(d) && d.text) && Math.max(...cand.map(simOf)) < 0.2;
  if (far) sure = false;
  if (cand.length > 1) {
    if (multi) return { cand, sure, far };
    // ⑤
    const score = (d) => (lined(o) && lined(d) ? similar(o.own, d.own) : simOf(d));
    const ranked = cand.map((d) => ({ d, s: score(d) })).sort((a, b) => b.s - a.s);
    if (ranked[0].s >= 0.5 && ranked[0].s - ranked[1].s >= 0.08) return { cand: [ranked[0].d], sure, far };
    // ⑥ 위반행위 글이 있는데 근거만 걸친 후보 가운데 닮은 줄이 하나도 없다
    if (o.text && !exact.length && Math.max(...cand.map(simOf)) < 0.2) return weakPair();
    return { cand, sure, far };
  }
  // ⑥ 짝이 하나 — 글을 견줄 수 있을 때만 본다
  if (o.text && cand[0].text) {
    const s = simOf(cand[0]);
    // 글이 가장 닮은 줄이 따로 있으면 조금 더 엄하게 본다
    const [none, weak] = cand[0] !== top?.d ? [0.2, exact.length ? 0.3 : 0.4] : [0.2, exact.length ? 0.15 : 0.2];
    if (!exact.length && s < none) return weakPair();
    if (s < weak) sure = false;
  }
  return { cand, sure, far };
}

/**
 * 조례 줄들을 시행령 줄들과 짝지어 다른 줄만
 *   같은 위반행위인지 분명하지 않은 줄은 type을 ‘scope’로 낮추고 까닭(note)과 낮추기 전 판정(was)을 붙인다 — 빼지 않는다
 * @returns { diffs: [{ type, o, ds: [짝(여럿이면 후보들)], note?, was? }], compared: 견준 줄 수, unmatched: 짝을 찾지 못했거나 견줄 수 없는 줄 수 }
 */
export function compareRows(ordRows, decRows) {
  const found = [];
  const diffs = { push: ({ far, ...x }) => {
    const note = far ? FAR_NOTE : scopeNote(x.o, x.ds);
    found.push(note ? { ...x, type: 'scope', was: x.type, note } : x);
  } };
  let compared = 0, unmatched = 0;
  for (const o of ordRows) {
    if (!nums(o).length) continue;
    const pair = pairFor(o, decRows);
    if (!pair) { unmatched++; continue; } // 시행령에 없는 위반행위(조례 고유) — 견줄 것이 없다
    const { cand, sure, far } = pair;
    if (cand.length === 1) {
      if (!nums(cand[0]).length) { unmatched++; continue; } // 짝은 찾았지만 시행령 줄이 금액을 따로 정함(계산식·“제3호에 따른 금액”) — 견줄 수 없다
      compared++;
      const r = compareRow(o, cand[0]);
      if (r) diffs.push({ type: sure ? r.type : 'unsure', o, ds: cand, far });
      continue;
    }
    // 짝 후보가 여럿 — 조례로 정하게 맡긴 줄이 있으면 다르다고 하지 않는다. 계산식이거나 금액을 읽지 못한 줄이 섞였으면 어느 줄이 짝인지 모르는 채로는 견줄 수 없다
    if (cand.some((d) => d.cells.some((c) => c.local))) { compared++; continue; }
    if (cand.some((d) => !nums(d).length || d.cells.some((c) => c.complex))) { unmatched++; continue; }
    compared++;
    // 후보 모두의 금액 범위를 벗어나면 어느 줄과 짝이든 다른 것이다(큼·작음). 범위 안인데 어느 줄과도 같지 않으면 ‘짝이 분명하지 않음’
    const out = compareRow(o, envelope(cand));
    if (out && out.type !== 'shape') { diffs.push({ type: sure ? out.type : 'unsure', o, ds: cand, far }); continue; }
    if (nums(o).some((c) => c.multi) || cand.some((d) => !compareRow(o, d))) continue;
    diffs.push({ type: 'unsure', o, ds: cand, far });
  }
  // 단정해 알리는 줄을 앞에, 낮춘 줄을 뒤에(그 안의 차례는 그대로)
  return { diffs: found.map((x, i) => [x, i]).sort((a, b) => LOW.has(a[0].type) - LOW.has(b[0].type) || a[1] - b[1]).map(([x]) => x), compared, unmatched };
}

/** 시행령의 과태료 부과기준 별표 — law.annexes: [{ label: '별표 8', title, download }] 가운데 제목에 “과태료”가 있는 것(이름을 댔으면 그 가운데서) */
export function decreeFineAnnexes(law, labels = null) {
  const fine = (law?.annexes ?? []).filter((a) => /과태료/.test(a.title ?? '') && !/삭제/.test(a.title ?? ''));
  const named = labels?.size ? fine.filter((a) => labels.has(a.label)) : [];
  return named.length ? named : fine;
}

/**
 * 조문 본문의 호마다 적은 과태료 금액 — “1. 의료원과 유사한 명칭을 사용한 자: 100만원2. 검사를 거부한 자: 200만원”
 *   호 글에 금액이 꼭 하나이고 그 금액으로 끝나는 호만. “○○만원 이하”는 상한으로(위쪽만 견준다)
 */
export function bodyRows(text, basis = []) {
  const t = hanWon(String(text ?? ''));
  const cuts = [];
  let want = 1;
  for (const m of t.matchAll(/(?<![\d제])(\d{1,2})\.\s*(?=[가-힣「])/g)) if (+m[1] === want) { cuts.push(m.index); want++; }
  const out = [];
  // 호를 이끄는 문장이 과태료를 매기는 문장일 때만 — “다음 각 호의 사실을 신고한 사람에게 포상금을 지급할 수 있다. 1. … 신고: 20만원”은 과태료가 아니다
  const lead = cuts.length ? t.slice(0, cuts[0]).split(/[①-⑳]/).pop() : '';
  if (!/과태료/.test(lead) || /포상금|보상금|수수료|사용료/.test(lead)) return [];
  cuts.forEach((at, k) => {
    const piece = t.slice(at, cuts[k + 1] ?? t.length).split(/\n|[②-⑳]/)[0].trim();
    const toks = [...piece.matchAll(WON_TOKEN)];
    if (toks.length !== 1 || FORMULA.test(piece)) return;
    const tail = piece.slice(toks[0].index + toks[0][0].length);
    if (!/^\s*(?:이하|이내)?\s*(?:의\s*과태료)?\s*[.)]?\s*$/.test(tail)) return;
    const v = parseWon(toks[0][0]);
    out.push({ text: piece.slice(0, toks[0].index).replace(/[:：]\s*$/, ''), basis, cells: [{ key: 'c0', label: '', min: /이하|이내/.test(tail) ? 0 : v, max: v }] });
  });
  return out;
}

/**
 * 법의 과태료 조가 금액을 조례에 맡겼는지 — “과태료는 지방자치단체의 조례로 정하는 바에 따라 … 부과ㆍ징수한다”
 * @param locs 조례가 인용한 조문들(없으면 제목에 “과태료”가 있는 조 모두)
 * @returns 그 조 이름(“제29조”) | ''
 */
export function leftToOrdinance(law, locs = null) {
  for (const [key, a] of Object.entries(law?.structure ?? {})) {
    const [jo, joSub] = key.split('-').map(Number);
    if (locs ? !locs.some((l) => l.jo === jo && (l.joSub || 0) === joSub) : !/과태료/.test(a.title ?? '')) continue;
    if (Object.values(a.texts ?? {}).some((t) => /과태료[^.。]{0,80}조례로\s*정하는\s*바에\s*따라|조례로\s*정하는\s*바에\s*따라[^.。]{0,80}과태료/.test(t))) return `제${jo}조${joSub ? '의' + joSub : ''}`;
  }
  return '';
}

/**
 * 법이 시·도(시·군·구) 몫 과태료를 조례로 정하게 했는지 — “과태료는 대통령령 또는 조례로 정하는 바에 따라 국가유산청장 또는 시ㆍ도지사가 부과ㆍ징수한다”
 *   (무형유산법 제58조제2항, 2026. 12. 1.) 시행령 별표는 중앙행정기관 몫이고, 지방자치단체 몫 금액은 조례가 법 상한 안에서 따로 정할 수 있다
 * @returns { at: '제58조제2항', cap: 법 상한(원) } | null
 */
export function localShare(law, locs = null) {
  for (const [key, a] of Object.entries(law?.structure ?? {})) {
    const [jo, joSub] = key.split('-').map(Number);
    if (locs ? !locs.some((l) => l.jo === jo && (l.joSub || 0) === joSub) : !/과태료/.test(a.title ?? '')) continue;
    for (const [hk, t] of Object.entries(a.texts ?? {})) {
      if (!/조례로\s*정하는\s*바에\s*따라[^.。]{0,60}?(?:시ㆍ도지사|시·도지사|시장ㆍ군수ㆍ구청장|시장·군수·구청장|시장|군수|구청장|지방자치단체의\s*장)[^.。]{0,20}?부과/.test(t)) continue;
      const hang = hk.match(/^(\d+)-/)?.[1];
      const cap = lawFineCap(law, { jo, joSub, hang: 0 })?.won ?? 0;
      return { at: `제${jo}조${joSub ? `의${joSub}` : ''}${hang ? `제${hang}항` : ''}`, cap };
    }
  }
  return null;
}

const TYPE_TEXT = { over: '시행령보다 큼', under: '시행령보다 작음', mixed: '시행령보다 큰 칸과 작은 칸이 섞임', shape: '차수 구조가 다름', unsure: '짝이 분명하지 않음', scope: '같은 위반행위인지 확인 필요' };
/**
 * 본문 금액 뒤의 단서에서야 인용한 법인가 — “5만원의 과태료를 부과ㆍ징수 한다. 단, … 「문화유산의 보존 및 활용에 관한 법률」 제103조제5항 … 에 따라 과태료를 부과ㆍ징수한다”
 *   본문 금액(5만원)은 앞 문장의 과태료이고, 그 법의 과태료는 금액을 적지 않고 법령에 맡긴 것일 수 있다(성주군 금연 조례)
 * @param amountAt 본문 금액이 적힌 자리
 */
export function citedInProviso(text, lawName, amountAt) {
  const t = String(text ?? '');
  const at = t.search(new RegExp(String(lawName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')));
  if (at < 0 || amountAt < 0 || at < amountAt) return false;
  return /(?:^|[.\s])(?:다만|단)\s*,|[.\s]다만\s/.test(t.slice(amountAt, at));
}
const short = (s, n = 48) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

/**
 * @param cites [{ ord: meta, c: citedLaws 한 건, law }] — fineLawItems와 같은 것
 * @param fineTexts Map(mst → { arts: Map(조 label → 조문 글), ord })
 * @param loadAnnexes async (ord) → loadAnnexTables 결과 — 조례 별표에도, 시행령 별표({ annexes: [{ title, kind: '별표', download }] })에도 쓴다
 * @param findDecree async (법 이름) → 그 법의 시행령(law) | null — law.annexes가 있어야 한다. 이미 받은 법령이면 새로 받지 않게 부르는 쪽이 챙긴다
 * @returns { items: Map(mst → [{ kind: 'fineDecree', … verdict: 'check', low?: 모든 줄이 낮춘 줄(짝이 분명하지 않음·같은 위반행위인지 확인 필요)인가, rows: [줄마다 다른 점 { type, was?: 낮추기 전 판정, note?: 낮춘 까닭 }] }]), stats: { articles, decrees, annexes, compared, unmatched, unavailable: [받지 못한 시행령·별표] } }
 */
export async function fineDecreeItems(cites, fineTexts, loadAnnexes = async () => [], findDecree = async () => null, trace = () => {}) {
  const items = new Map();
  const stats = { articles: 0, decrees: 0, annexes: 0, compared: 0, unmatched: 0, unavailable: [] };
  const ordAnnexes = new Map(), decreeOf = new Map(), rowsOf = new Map();
  const miss = (what) => { if (!stats.unavailable.includes(what)) stats.unavailable.push(what); };
  const decree = async (lawName) => {
    if (!decreeOf.has(lawName)) {
      const d = await findDecree(lawName).catch(() => undefined);
      if (d === undefined) miss(`「${lawName} 시행령」`);
      else if (d) stats.decrees++;
      decreeOf.set(lawName, d ?? null);
    }
    return decreeOf.get(lawName);
  };
  const decreeRows = async (law, a) => {
    const key = `${law.name}|${a.label}`;
    if (!rowsOf.has(key)) {
      let rows = null;
      try {
        const got = await loadAnnexes({ name: law.name, annexes: [{ no: '', title: `[${a.label}] ${a.title}`, kind: '별표', download: a.download }] });
        if (got.length) { rows = got.flatMap(fineRows); stats.annexes++; }
      } catch { /* 아래에서 받지 못한 것으로 */ }
      if (!rows) miss(`「${law.name}」 ${a.label}`);
      rowsOf.set(key, rows);
    }
    return rowsOf.get(key);
  };
  // 과태료를 적은 조문마다 한 번 — 그 조문이 인용한 법령을 모아 본다. 자치법규마다 인용한 법률도 모아 둔다(약칭 “법”을 풀지 못한 조문에 쓴다)
  const byArticle = new Map(), lawsOf = new Map(), metaOf = new Map();
  for (const x of cites) {
    if (!x.law?.name || !fineTexts.has(x.ord.mst)) continue;
    metaOf.set(x.ord.mst, x.ord);
    if (/(?:법|법률)$/.test(x.law.name)) lawsOf.set(x.ord.mst, (lawsOf.get(x.ord.mst) ?? new Map()).set(x.law.name, x.law));
    const key = `${x.ord.mst}|${x.c.article?.label}`;
    byArticle.set(key, [...(byArticle.get(key) ?? []), x]);
  }
  const articles = [];
  for (const [mst, f] of fineTexts) for (const [label, text] of f.arts) if (metaOf.has(mst)) articles.push({ ord: metaOf.get(mst), label, text, list: byArticle.get(`${mst}|${label}`) ?? [] });
  for (const { ord, label, text, list: cited } of articles) {
    const article = cited[0]?.c.article ?? { label, title: text.match(/^\s*제\d+조(?:의\d+)?\s*\(([^)\n]*)\)/)?.[1] ?? '' };
    const mine = fineWon(text);
    if (!mine && EXEMPT_ONLY(text)) continue;
    // 맞댈 시행령 — Map(시행령 이름 → { law, labels: 조례가 댄 별표 이름 })
    const targets = new Map();
    const bodyBasis = []; // 본문 금액을 맞댈 때 쓰는 법 조문(과태료 조)
    let list = cited;
    // “법 제58조에 따른 과태료”의 “법”을 풀지 못한 조문 — 이 자치법규가 인용한 법률 가운데 그 조가 과태료 조인 법이 하나뿐이면 그 법으로 본다
    if (!list.some((x) => /(?:법|법률)$/.test(x.law.name) && (x.c.locs ?? []).some((l) => lawFineCap(x.law, l)))) {
      const bare = [...text.matchAll(/(?<![가-힣」])법률?\s*(제\s*\d+\s*조(?:\s*의\s*\d+)?(?:\s*제\s*\d+\s*항)?(?:\s*제\s*\d+\s*호)?)/g)].flatMap((m) => basisLocs(m[1]));
      const hits = [...(lawsOf.get(ord.mst)?.values() ?? [])].filter((law) => bare.some((l) => lawFineCap(law, l)));
      if (bare.length && hits.length === 1) list = [...list, { c: { locs: bare }, law: hits[0] }];
    }
    // “영 제55조에 따른 과태료”, “영 별표 8”의 “영”을 풀지 못한 조문 — 이 자치법규가 인용한 법률의 시행령으로 본다(그 조가 과태료 조이거나 별표를 댔을 때만 아래에서 쓴다)
    if (!list.some((x) => /시행령$/.test(x.law.name))) {
      const bare = [...text.matchAll(/(?<![가-힣」])(?:영|시행령)\s*(?:(제\s*\d+\s*조(?:\s*의\s*\d+)?)(?:[^.。]{0,12}?(별표\s*\d*(?:\s*의\s*\d+)?))?|(별표\s*\d*(?:\s*의\s*\d+)?))/g)];
      const locs = bare.flatMap((m) => [...(m[1] ? basisLocs(m[1]) : []), ...[m[2], m[3]].filter(Boolean).map((a) => ({ annex: a.replace(/\s+/g, '').replace(/^별표(?=\d)/, '별표 ') }))]);
      //   인용한 법률이 여럿이면 자치법규 이름에 그 법 이름이 든 것만(「지하수법」 ↔ ○○군 지하수 조례) — 관계없는 법의 시행령까지 찾아 받지 않게
      const mine = [...(lawsOf.get(ord.mst)?.values() ?? [])].filter((p, _, all) => all.length === 1 || nameCovers(ord.name, p.name));
      if (locs.length) for (const p of mine) { const d = await decree(p.name); if (d) list = [...list, { c: { locs }, law: d }]; }
    }
    for (const { c, law } of list) {
      if (/시행령$/.test(law.name)) {
        // ㉮ 시행령을 인용 — 별표를 댔거나, 과태료 조를 댔을 때만
        const labels = new Set((c.locs ?? []).filter((l) => l.annex).map((l) => String(l.annex).replace(/\s+/g, ' ')));
        const fineJo = (c.locs ?? []).some((l) => { const a = law.structure?.[`${l.jo}-${l.joSub || 0}`]; return a && (/과태료/.test(a.title ?? '') || Object.values(a.texts ?? {}).some((t) => /과태료/.test(t))); });
        if (!labels.size && !fineJo) continue;
        const parent = [...(lawsOf.get(ord.mst)?.values() ?? [])].find((p) => `${p.name} 시행령` === law.name);
        const t = targets.get(law.name) ?? { law, labels: new Set(), left: parent ? leftToOrdinance(parent) : '', share: parent ? localShare(parent) : null };
        for (const l of labels) t.labels.add(l);
        targets.set(law.name, t);
      } else if (/(?:법|법률)$/.test(law.name)) {
        // ㉯ 법률의 과태료 조를 인용 — 그 법의 시행령
        const locs = (c.locs ?? []).filter((l) => !EXCLUDED(text, l) && lawFineCap(law, l));
        if (!locs.length) continue;
        bodyBasis.push(...locs.map((l) => ({ jo: l.jo, joSub: l.joSub || 0, hang: l.hang || 0, ho: l.ho || 0, hoSub: l.hoSub || 0 })));
        const d = await decree(law.name);
        if (d && !targets.has(d.name)) targets.set(d.name, { law: d, labels: new Set(), left: leftToOrdinance(law, locs), share: localShare(law, locs) });
        else if (d && !targets.get(d.name).left) Object.assign(targets.get(d.name), { left: leftToOrdinance(law, locs), share: localShare(law, locs) });
      }
    }
    if (!targets.size) { trace(`${ord.name} ${article.label}: 맞댈 시행령 없음`); continue; }
    // 조례 쪽 줄 — 조례 별표를 가리켰으면 그 별표의 줄, 아니면 본문 금액 하나
    const ref = ownAnnexRef(text);
    let ax = null;
    if (ref) {
      // 첨부 제목에 그 별표 번호가 있으면(“[별표 6] 과태료 부과기준”) 그 첨부만 받는다 — 별표마다 파일이 따로인 조례에서 나머지 별표까지 받지 않게.
      //   없으면(한 파일에 “별표 1-7”) 모두 받는다
      const info = fineTexts.get(ord.mst).ord;
      const re = ref[1] ? new RegExp(`별\\s*표\\s*${ref[1]}${ref[2] ? `\\s*의\\s*${ref[2]}` : '(?!\\s*의\\s*\\d|\\d|\\s*[-~∼]\\s*\\d)'}`) : null;
      const named = re ? (info.annexes ?? []).filter((a) => re.test(a.title ?? '')) : [];
      const key = `${ord.mst}|${named.length ? ref[0].replace(/\s/g, '') : ''}`;
      if (!ordAnnexes.has(key)) ordAnnexes.set(key, await loadAnnexes(named.length ? { ...info, annexes: named } : info).catch(() => []));
      ax = ownAnnexOf(ref, ordAnnexes.get(key)) ?? ownAnnexOf(ref, withMarkedTables(ordAnnexes.get(key)));
      // 가리킨 조례 별표를 받지 못했거나 찾지 못했으면 맞대지 못한 것으로 적어 둔다(조용히 넘어가지 않게)
      if (!ax) miss(`${ord.name} ${ref[0].replace(/\s+/g, ' ').trim()}`);
    }
    // 과태료 별표일 때만 — 같은 조문이 가리킨 포상금·수수료 별표의 금액을 과태료로 읽지 않게(제목·표 머리에 “과태료”)
    const fineAnnex = ax && /과태료/.test([ax.header, ax.title, ...(ax.paras ?? []).slice(0, 3), ...(ax.tables ?? []).flatMap((t) => t.slice(0, 4).flat())].join(' '));
    let ordRows = fineAnnex ? fineRows(ax) : [];
    const from = ordRows.length ? ax.label : '';
    // 본문의 호마다 적은 금액 — “1. 유사한 명칭을 사용한 자: 100만원”
    if (!ordRows.length && !ref) ordRows = bodyRows(text, bodyBasis);
    if (!ordRows.length) {
      // 본문 금액 하나 — 근거 조문(항·호)을 밝혔을 때만. “○○만원 이하의 과태료”는 상한을 옮겨 적은 것이라 위쪽만 본다
      //   “5만원의 과태료를 부과한다”처럼 금액을 못박은 문장만 — “200만원 이하의 과태료”, “50만원을 넘을 수 없다”는 상한이라 법 상한 쪽(fines.js)에서 본다
      const fixed = hanWon(text).match(new RegExp(`(${WON_TOKEN.source})\\s*의\\s*과태료`));
      if (!fixed || ref || !bodyBasis.some((b) => b.hang || b.ho)) { trace(`${ord.name} ${article.label}: 조례 쪽 금액 줄 없음(별표 ${ref ? (ax ? '줄 0' : '못 읽음') : '없음'}, 본문 금액 ${mine})`); continue; }
      const v = parseWon(fixed[1]);
      ordRows = [{ text: '', basis: bodyBasis, cells: [{ key: 'c0', label: '', min: v, max: v }], body: true, won: v, at: hanWon(text).indexOf(fixed[0]) }];
    }
    stats.articles++;
    for (const { law, labels, left, share } of targets.values()) {
      if (!decreeFineAnnexes(law, labels).length) trace(`${ord.name} ${article.label}: ${law.name}에 과태료 별표 없음`);
      for (const a of decreeFineAnnexes(law, labels)) {
        const decRows = await decreeRows(law, a);
        if (!decRows?.length) { trace(`${ord.name} ${article.label}: ${law.name} ${a.label} 줄 없음`); continue; }
        const { diffs: raw, compared, unmatched } = compareRows(ordRows, decRows);
        // 본문 금액 뒤의 단서에서야 인용한 법 — 본문 금액이 이 법의 과태료가 아닐 수 있다. 빼지 않고 낮춰 알린다
        const lawName = law.name.replace(/\s*시행령$/, '');
        const aside = ordRows[0]?.body && citedInProviso(hanWon(text), lawName, ordRows[0].at);
        const diffs = !aside ? raw : raw.map((x) => (x.type === 'scope' ? x : { ...x, type: 'scope', was: x.type, note: `본문 금액은 앞 문장의 과태료이고 「${lawName}」은 그 뒤 단서에서 따로 인용했습니다 — 본문 금액이 이 법에 따른 과태료인지 확인하세요` }));
        stats.compared += compared; stats.unmatched += unmatched;
        trace(`${ord.name} ${article.label}${from ? "·" + from : ""} ↔ ${law.name} ${a.label}: 조례 ${ordRows.length}줄, 시행령 ${decRows.length}줄, 견줌 ${compared}, 짝 없음 ${unmatched}, 다름 ${diffs.length}`);
        if (!diffs.length) continue;
        const n = (t) => diffs.filter((x) => x.type === t).length;
        const counts = ['over', 'under', 'mixed', 'shape', 'unsure', 'scope'].filter(n).map((t) => `${TYPE_TEXT[t]} ${n(t)}줄`).join(', ');
        const show = (x) => `${x.o.body ? '본문' : `“${short(x.o.text)}”`}: 조례 ${rowAmounts(x.o)} / 시행령 ${x.ds.slice(0, 3).map((d) => `${rowAmounts(d)}${x.ds.length > 1 ? `(“${short(d.text, 24)}”)` : ''}`).join(' 또는 ')}${x.ds.length > 3 ? ` 등 ${x.ds.length}줄` : ''} — ${TYPE_TEXT[x.type]}${x.note && !shared ? `(${x.note.split(' — ')[0]})` : ''}`;
        // 낮춘 까닭이 줄마다 같으면 한 번만 적는다
        const notes = [...new Set(diffs.filter((x) => x.note).map((x) => x.note.split(' — ')[0]))];
        const shared = notes.length === 1 ? notes[0] : '';
        // 모든 줄이 낮춘 줄이면 금액이 다르다고 단정하지 않는다 — 같은 위반행위인지부터 보게 한다
        const allLow = diffs.every((x) => LOW.has(x.type)), someScope = diffs.some((x) => x.type === 'scope');
        const tail = left ? `법 ${left}가 과태료를 조례로 정하는 바에 따라 부과하도록 하고 있어 조례로 달리 정할 수 있는 범위일 수 있습니다. 시행령 금액과 다르게 둔 까닭이 있는지 확인하세요` : '시행령 개정이 반영되지 않은 것인지, 조례로 달리 정할 수 있게 맡긴 범위인지 확인하세요';
        const where = `「${law.name}」 ${a.label}`;
        // 법이 지방자치단체 몫 과태료를 조례로 정하게 했고(무형유산법 제58조제2항) 조례 금액이 모두 법 상한 안이면 시행령 금액에 묶이지 않는다 — 빼지 않고 ‘참고’로
        const cells = ordRows.flatMap((r) => r.cells);
        //   맞댄 시행령 줄이 중앙행정기관 몫(“보건복지부 소속 공무원의 검사”)이면 그 줄은 시행령 금액을 따른다 — 낮추지 않는다
        const inCap = share?.cap > 0 && cells.length && cells.every((c) => !c.complex && !c.local && (c.max ?? 0) > 0 && c.max <= share.cap)
          && diffs.every((x) => !x.note && x.ds.every((d) => !agenciesIn(d.text).length));
        const shareNote = inCap ? `법 ${share.at}${/항$/.test(share.at) ? "이" : "가"} 지방자치단체 몫 과태료를 조례로 정하게 했습니다 — 조례 금액이 법 상한(${won(share.cap)}) 안이라 시행령 금액에 묶이지 않습니다. ` : '';
        const item = {
          kind: 'fineDecree', where: article.label + (from ? `·${from}` : ''), title: article.title || '', text: snippet(text, Math.max(0, text.indexOf('과태료'))),
          cite: ordRows[0]?.body ? `과태료 ${won(ordRows[0].won)}` : `과태료 ${diffs.length}${from ? '줄' : '곳'}`, target: `${where}(${short(a.title, 30)})`, targetLink: law.link, verdict: 'check',
          reason: `${shareNote}조례 ${from || '본문'}의 과태료가 ${where}의 금액과 ${allLow ? '다를 수 있습니다' : '다릅니다'}(${counts}). 예) ${diffs.slice(0, 2).map(show).join(' / ')}${diffs.length > 2 ? ` 외 ${diffs.length - 2}줄` : ''} — ${allLow && someScope ? `${shared ? `${shared}. ` : ''}시행령 줄과 같은 위반행위인지 먼저 확인하세요. 같은 위반행위라면 ${tail}` : someScope ? `${tail}. ‘같은 위반행위인지 확인 필요’로 표시한 줄은 ${shared ? `${shared} — ` : ''}시행령 줄과 같은 위반행위인지부터 확인하세요` : tail}`,
          ...(left ? { left } : {}),
          ...(allLow || inCap ? { low: true } : {}),
          ...(inCap ? { share: share.at, shareCap: share.cap } : {}),
          rows: diffs.map((x) => ({ type: x.type, ...(x.was ? { was: x.was } : {}), ...(x.note ? { note: x.note } : {}), text: x.o.text, mine: rowAmounts(x.o), theirs: x.ds.map((d) => ({ text: d.text, amounts: rowAmounts(d) })) })),
        };
        items.set(ord.mst, [...(items.get(ord.mst) ?? []), item]);
      }
    }
  }
  return { items, stats };
}
