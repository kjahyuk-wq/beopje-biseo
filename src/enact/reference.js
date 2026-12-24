/**
 * 제정 근거 수집
 *   L#  상위법 근거 조항 — 지정한 법령의 조문 + 그 법령에서 “조례로 정한다”류 문구를 자동으로 찾은 것
 *       + 법 전체를 지정했으면 정의 조와 지방자치단체(의 장)·시ㆍ도지사가 주어인 조(책무·계획·실태조사·비용 등) — 위임 조항이 없는 법도
 *         조례가 법의 정의·사무를 따르게 (24차 L2: 「디지털포용법」은 위임 조항이 없어 본문이 하나도 넘어가지 않았다)
 *   S#  다른 시·도의 같은 주제 조례 — 조문 목차와 주요 조문 (우리 기관이 시·군·구면 다른 시·군·구 조례까지)
 * 우리 기관에 이미 같은 이름의 조례가 있으면 알린다 (새로 만들 게 아니라 개정일 수 있음).
 */
import { getLaw, searchOrdinanceByTitle, getOrdinance, REGIONS } from '../law/api.js';
import { structureOrdinance } from '../ordinance/structure.js';
import { getHome, homeOnly } from '../home.js';

const DELEGATION = /(조례로\s*정(?:한다|하는|할|하여야)|조례에\s*따라|조례로\s*규정|조례로\s*위임)/;
// 지자체가 주어인 조 — “지방자치단체의 장은 … 수립ㆍ시행하여야 한다”, “시ㆍ도지사는 … 할 수 있다”
const LOCAL_DUTY = /(?:지방자치단체(?:의\s*장)?|시ㆍ도지사|시장ㆍ군수ㆍ구청장)(?:은|는|이|가)\s/;
const MAX_LOCAL = 12; // 법 하나에서 더 넘기는 정의·지자체 조 (AI 입력이 지나치게 길어지지 않게)
const GENERIC = new Set(['조례', '관한', '에', '등', '및', '운영', '설치', '관리', '의', '위한']);

/** 유사 조례를 찾을 시·도 — 전국 광역 16곳 중 우리 시·도를 뺀 곳 (시·군·구면 같은 시·도의 다른 시·군·구도 본다) */
export const ALL_REGIONS = Object.keys(REGIONS);
export const defaultRegions = (home = getHome()) => (home.level === 'sido' ? ALL_REGIONS.filter((r) => r !== home.sidoKey) : ALL_REGIONS);

/** 이름 앞의 기관명 떼기 — 우리 기관 이름, 아니면 시·도 이름 (띄어쓰기가 달라도) */
function stripHome(name, home) {
  // 도 소속 시·군 조례는 “수원시 ○○ 조례”처럼 시·도 없이 쓴다 — 긴 이름부터 맞춰 본다
  const prefixes = [...new Set([home.org, home.ordPrefix, home.sigungu, home.sidoName].filter(Boolean))].sort((a, b) => b.length - a.length);
  for (const p of prefixes) {
    const key = p.replace(/\s+/g, '');
    if (!name.replace(/\s+/g, '').startsWith(key)) continue;
    let i = 0, n = 0;
    while (n < key.length) { if (!/\s/.test(name[i])) n++; i++; }
    return name.slice(i).trim();
  }
  return name;
}

/** 조례 이름의 핵심어: “대전광역시 경계선지능인 평생교육 지원 조례” → [경계선지능인, 평생교육, 지원] */
export function coreTerms(name, home = getHome()) {
  return stripHome(name, home).replace(/\s*조례(?:\s*시행규칙)?\s*(?:안|\(안\))?$/, '')
    .split(/\s+|에\s*관한|ㆍ|·/).map((t) => (t.length > 2 ? t.replace(/(에|의)$/, '') : t).trim()).filter((t) => t.length >= 2 && !GENERIC.has(t));
}

// 조례 이름에 흔히 붙는 일반어 — 주제를 가르지 못한다(“디지털 포용 촉진”의 “촉진”이 「산업 디지털 전환 촉진 조례」를 같은 점수로 올리던 것, 24차 L4)
const WEAK = new Set(['촉진', '지원', '육성', '진흥', '활성화', '증진', '보호', '개선', '조성', '관한', '설치', '운영']);
const weight = (t) => t.length * (WEAK.has(t) ? 0.3 : 1);

/** 이름 유사도: 핵심어가 후보 이름에 들어 있는 비율 (긴 말일수록, 주제어일수록 무겁게) */
export function nameScore(target, candidate, home = getHome()) {
  const terms = coreTerms(target, home);
  const c = candidate.replace(/\s+/g, '');
  const total = terms.reduce((n, t) => n + weight(t), 0) || 1;
  return terms.reduce((n, t) => n + (c.includes(t.replace(/\s+/g, '')) ? weight(t) : 0), 0) / total;
}

/** "평생교육법 제12조", "평생교육법" → { law, articles } */
function parseLawSpec(spec) {
  // 항ㆍ호와 “부터 … 까지”가 붙어도 조만 읽는다 — “「평생교육법」 제12조제2항”, “제12조부터 제14조까지”(2026. 12. 22.)
  spec = String(spec).replace(/제\s*(\d+)\s*([조항호])(?:\s*의\s*(\d+)(?!\d))?/g, (_, n, u, s) => `제${n}${u}${s ? `의${s}` : ''}`); // 띄어 쓴 “제 12 조의 2”
  const m = spec.trim().match(/^「?(.+?)」?\s*(제\d+조(?:의\d+)?(?![가-힣]*법).*)?$/);
  const labels = [];
  for (const x of (m?.[2] ?? '').matchAll(/제(\d+)조(?:의(\d+))?(?:(?:\s*제\d+[항호](?:의\d+)?)*\s*(?:부터\s*제(\d+)조(?!의)(?=(?:제\d+[항호](?:의\d+)?)*\s*까지)|내지\s*제(\d+)조(?!의)))?/g)) {
    labels.push(`제${x[1]}조${x[2] ? '의' + x[2] : ''}`);
    const to = +(x[3] ?? x[4] ?? 0); // “제12조 내지 제14조”도 범위(2026. 12. 22.)
    if (to > +x[1] && to - +x[1] <= 30) for (let k = +x[1] + 1; k <= to; k++) labels.push(`제${k}조`);
  }
  return { name: (m?.[1] ?? spec).trim(), labels };
}

const tocOf = (st) => st.articles.filter((a) => !a.deleted).map((a) => ({ label: `제${a.jo}조${a.joSub ? '의' + a.joSub : ''}`, title: a.title }));

// 상위 조례가 규칙에 맡긴 문구 — 시행규칙을 만들 때(“…은 규칙으로 정한다”)
const RULE_DELEGATION = /(규칙으로\s*정(?:한다|하는|할|하여야)|규칙에\s*따라|규칙으로\s*규정|규칙으로\s*위임)/;

/**
 * 상위 조례(“대전광역시 청년 기본 조례”) — 법제처 법령 조회로는 나오지 않으므로 우리 기관 자치법규에서 찾는다(전반검토3 안티그래비티 21)
 * 시행규칙 제정 때 근거가 되는 조례. 법령과 같은 꼴 { name, effective, link, articles: [{ label, title, text }] }로 돌려준다. 못 찾으면 null
 */
async function getOwnOrdinance(name, home, L) {
  const key = (x) => String(x).replace(/[\s·ㆍ]/g, '');
  const found = await L.searchOrdinanceByTitle(name, homeOnly(home));
  const hit = found.find((f) => key(f.name) === key(name));
  if (!hit) return null;
  const st = structureOrdinance(await L.getOrdinance(hit.mst), { glued: true });
  return {
    name: st.name, effective: st.effective, link: st.link, ordinance: true,
    articles: st.articles.filter((a) => !a.deleted).map((a) => ({
      label: `제${a.jo}조${a.joSub ? '의' + a.joSub : ''}`, title: a.title,
      text: a.units.map((u) => (u.level === 'jo' ? u.text : `${u.lead} ${u.text}`)).join('\n'),
    })),
  };
}

/** “지방자치법 제28조 및 같은 법 시행령 제5조” → 두 법령으로 */
//   “평생교육법 제12조, 초ㆍ중등교육법 제5조”처럼 다른 법을 이어 적은 것도 나눈다(뒤 법의 조를 앞 법에서 찾던 것, 2026. 12. 22.)
const NEXT_LAW = /(?<=(?:[조항호]|[조호]의\d+|까지))\s*(?:및|,|ㆍ|와|과)\s*(?=「|(?!같은|동\s*법)[가-힣][가-힣ㆍ·\s]*?(?:법|법률|령|규칙|규정|조례)(?:\s*제\d+조|\s*$))/;
const splitSpecs = (all) => String(all).replace(/제\s*(\d+)\s*(?=[조항호])/g, '제$1').split(NEXT_LAW).flatMap((spec) => {
  const [head, ...rest] = String(spec).split(/\s*(?:및|,|ㆍ|와|과)?\s*같은\s*법\s*(?=시행(?:령|규칙))/);
  const base = parseLawSpec(head).name.replace(/\s*시행(?:령|규칙)$/, '');
  return [head, ...rest.map((r) => `${base} ${r}`)];
});

export async function collectReferences({ name, laws = [], regions, maxSimilar = 5, home = getHome(), lookups = {} }) {
  const L = { getLaw, searchOrdinanceByTitle, getOrdinance, ...lookups };
  regions ??= defaultRegions(home);
  const out = { laws: [], similar: [], existing: null, warnings: [], home: home.org };
  let n = 0;

  for (const spec of laws.flatMap(splitSpecs)) {
    const { name: lawName, labels } = parseLawSpec(spec);
    let law;
    // 이름이 “조례”로 끝나면 상위 조례 — 우리 기관 자치법규에서 찾는다(시행규칙 제정)
    const isOrd = /조례$/.test(lawName);
    try { law = isOrd ? await getOwnOrdinance(lawName, home, L) : await L.getLaw(lawName); } catch (e) { out.warnings.push(`「${lawName}」 조회 실패: ${e.message}`); continue; }
    if (!law) { out.warnings.push(isOrd ? `「${lawName}」을(를) ${home.org} 현행 자치법규에서 찾지 못함 — 조례 이름을 확인하세요` : `「${lawName}」을(를) 법제처에서 찾지 못함 — 법령명을 확인하세요`); continue; }
    const DELEG = law.ordinance ? RULE_DELEGATION : DELEGATION;
    const picked = new Map();
    let local = 0;
    for (const a of law.articles) {
      const asked = labels.includes(a.label);
      const deleg = a.text.split('\n').filter((l) => DELEG.test(l));
      // 조를 지정하지 않았으면(법 전체) 정의 조와 지자체가 주어인 조도
      const role = asked ? 'asked' : deleg.length ? 'delegation' : labels.length ? null : /정의/.test(a.title ?? '') ? 'definition' : LOCAL_DUTY.test(a.text) && local < MAX_LOCAL ? 'local' : null;
      if (role === 'local') local++;
      if (role) picked.set(a.label, { id: `L${++n}`, law: law.name, label: a.label, title: a.title, text: a.text, delegation: deleg, asked, role });
    }
    for (const l of labels) if (!picked.has(l)) out.warnings.push(`「${law.name}」 ${l}을(를) 찾지 못함`);
    out.laws.push({ name: law.name, effective: law.effective, link: law.link, provisions: [...picked.values()], ...(law.ordinance ? { ordinance: true } : {}) });
  }

  // 우리 기관에 같은 조례가 이미 있는지 — 제명을 붙여 쓰면(“청년기본조례”) 낱말 단위인 제명 검색에 걸리지 않아 “없음”이 된다. 흔한 말 앞뒤를 띄워 찾는다(2026. 12. 24.)
  const typed = name;
  const bareName = stripHome(String(name).trim(), home).replace(/\s*조례(?:\s*시행규칙)?\s*(?:안|\(안\))?$/, '');
  //   ‘진흥원’, ‘교육감’, ‘운영위원회’처럼 더 긴 말의 앞부분이면 떼지 않는다. 이미 띄어 쓴 제명은 그대로
  if (bareName.length >= 4 && !/[가-힣]\s+[가-힣]/.test(stripHome(String(name).trim(), home))) {
    const parts = bareName.replace(/및/g, ' 및 ').replace(/(에관한|기본|활성화|(?:지원|육성|진흥|증진|촉진|보호|조성|설립|설치|운영|운용|관리|개선|예방|교육)(?!원|회|감|청|장|생|자|소|단|비|금|센터|재단|공단|공사|위원회|구역|지원청|기관|시설))/g, ' $1 ');
    name = `${parts.replace(/\s+/g, ' ').trim()} 조례${/시행규칙\s*(?:안|\(안\))?$/.test(name) ? ' 시행규칙' : ''}`;
  }
  const terms = coreTerms(name, home);
  const key = [...terms].sort((a, b) => b.length - a.length)[0] ?? name;
  try {
    const mine = (await L.searchOrdinanceByTitle(key, homeOnly(home))).filter((f) => nameScore(name, f.name, home) >= 0.8);
    if (mine.length) {
      out.existing = mine.map((f) => f.name);
      // 제명이 글자까지(띄어쓰기·가운뎃점 빼고) 같으면 ‘비슷한’ 조례가 아니라 같은 조례 — 안내 문구를 가른다(2026. 11. 23.)
      const bare = (s) => String(s).replace(/[\s·ㆍ]/g, '').replace(/안$/, '');
      const same = mine.filter((f) => bare(f.name) === bare(typed) || bare(stripHome(f.name, home)) === bare(typed));
      out.existingSame = same.length > 0;
      if (same.length) out.existingSameNames = same.map((f) => f.name);
      // 이미 있는 우리 기관 조례는 LLM 근거에 넣지 않고(블라인드), 보고서에서 초안과 조문 구성을 나란히 비교하는 데만 쓴다
      const st = structureOrdinance(await L.getOrdinance((same[0] ?? mine[0]).mst), { glued: true });
      out.existingOrd = { name: st.name, effective: st.effective, link: st.link, toc: tocOf(st) };
    }
  } catch (e) { if (!out.existing) out.existingUnknown = e.message; } // 못 찾은 것과 못 찾아본 것은 다르다 — 점검에서 알린다

  // 다른 곳의 같은 주제 조례 — 가장 긴 핵심어로 찾고 이름 유사도로 순위
  //   시·도: 다른 시·도 본청끼리 / 시·군·구: 기초 조례까지 (우리 기관 것은 뺀다)
  // 찾는 말: 가장 긴 핵심어와 그다음 말, 주제어가 둘 이상이면 붙여 쓴 말도 — 제명 검색은 낱말 단위라
  //   “포용”으로는 「경기도 디지털포용 조례」가 나오지 않는다(24차 L4)
  const strong = terms.filter((t) => !WEAK.has(t));
  const queries = [...new Set([...(strong.length >= 2 ? [strong.join('')] : []), key, ...terms.filter((x) => x !== key)].slice(0, strong.length >= 2 ? 3 : 2))];
  const cands = [];
  for (const r of regions) {
    const R = REGIONS[r];
    if (!R) continue;
    for (const t of queries) {
      let found = [];
      try { found = await L.searchOrdinanceByTitle(t, { region: r, scope: home.level === 'sido' ? 'city' : 'all' }); } catch { continue; }
      for (const f of found) {
        if (f.org === home.org || cands.some((c) => c.mst === f.mst)) continue;
        const label = f.org === R.name ? r : `${r} ${f.org.slice(R.name.length).trim()}`;
        cands.push({ ...f, region: label, score: nameScore(name, f.name, home) });
      }
    }
  }
  const best = new Map(); // 기관마다 가장 비슷한 한 건
  // 주제어가 덜 맞으면(일반어만 같거나 주제어 하나만 같음) 고르지 않는다 — 다른 주제 조례가 AI 근거로 들어가지 않게(24차 L4)
  for (const c of cands.filter((x) => x.score >= 0.7).sort((a, b) => b.score - a.score)) if (!best.has(c.region)) best.set(c.region, c);
  let s = 0;
  for (const c of [...best.values()].sort((a, b) => b.score - a.score).slice(0, maxSimilar)) {
    try {
      const st = structureOrdinance(await L.getOrdinance(c.mst)); // 붙은 호 번호는 나누지 않는다 — AI에 보내는 글이 달라지면 저장된 답(예시)을 못 찾는다. 줄만 안 나뉠 뿐 내용은 같다
      out.similar.push({
        id: `S${++s}`, region: c.region, name: st.name, effective: st.effective, link: st.link, score: c.score,
        toc: tocOf(st),
        text: st.articles.filter((a) => !a.deleted).map((a) => a.units.map((u) => (u.level === 'jo' ? `제${a.jo}조${a.joSub ? '의' + a.joSub : ''}(${a.title}) ${u.text}` : `  ${u.lead} ${u.text}`)).join('\n')).join('\n'),
      });
    } catch { /* 한 건 실패는 건너뜀 */ }
  }
  return out;
}

/** 유사 조례 조문 구성 비교표: 조 제목을 비슷한 것끼리 묶어 시·도별 유무 */
/**
 * 조 제목 맞추기 열쇠 — 띄어 쓴 낱말 경계의 “의”·“등”·“에 관한”·“및”만 뺀다
 * (“위원회의 구성 및 운영” → “위원회구성운영”). 낱말 가운데 글자는 그대로 — “정의”·“의견수렴”·“평등”이 “정”·“견수렴”·“평”이 되던 것(24차 L3)
 */
export const titleKey = (t) => String(t ?? '').replace(/의(?=\s)/g, '').replace(/\s등(?=\s|$)/g, '').replace(/\s*에\s*관한\s*/g, ' ').replace(/\s및\s/g, ' ').replace(/\s+/g, '');
/** 두 제목이 같은 조인가 — 열쇠가 같거나, 둘 다 3글자 넘고 한쪽이 다른 쪽을 품을 때(“기본계획” ⊂ “기본계획수립”). 짧은 제목(정의·목적)은 똑같을 때만 */
export const sameTitle = (a, b) => a === b || (Math.min(a.length, b.length) >= 3 && (a.includes(b) || b.includes(a)));

export function tocMatrix(similar) {
  const rows = [];
  for (const s of similar) {
    const free = (r) => !(s.id in r.cells);
    const loose = [];
    // 제목이 똑같은 조를 모두 먼저 짝짓고, 닮은 제목은 남은 줄에 — 앞의 닮은 조가 똑같은 제목의 줄을 먼저 차지하던 것(2026. 12. 22.)
    for (const a of s.toc) {
      const k = titleKey(a.title), row = k && rows.find((r) => r.key === k && free(r));
      if (row) row.cells[s.id] = a.label; else if (k) loose.push([a, k]);
    }
    for (const [a, k] of loose) {
      // 한 조례의 두 조가 한 줄에 겹치면 뒤의 조가 표에서 사라진다 — 제목이 똑같은 줄부터, 그 칸이 빈 줄에만 넣는다(2026. 12. 22.)
      let row = rows.find((r) => sameTitle(r.key, k) && free(r));
      if (!row) { row = { key: k, title: a.title, cells: {} }; rows.push(row); }
      row.cells[s.id] = a.label;
    }
  }
  return rows.map((r) => ({ ...r, count: Object.keys(r.cells).length })).sort((a, b) => b.count - a.count || rows.indexOf(a) - rows.indexOf(b));
}
