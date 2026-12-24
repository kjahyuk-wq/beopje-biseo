/**
 * 위임조례 만들기 도우미 — 같은 위임으로 만든 다른 지자체 조례 찾기와 고르기(설계 3장)
 *
 * 이름이 비슷한 조례가 아니라 “같은 위임 조문을 인용했는가”로 찾는다(위임조례의 목적 조에는 근거 법령과 조를 적는다 — 길라잡이 87쪽, 473쪽).
 *   등급 가: 맡긴 그 조를 인용(조만 적어도 그 조로 본다)
 *   등급 나: 그 조는 아니지만 그 법(또는 시행령)을 인용 — 목적 조든 다른 조든
 *   등급 다: 그 법을 인용하지 않고 이름만 비슷 — 기본 목록에 넣지 않고 ‘이름만 비슷한 조례’로 접어 둔다(지우지 않음)
 * 고르는 차례(설계 3.2): 같은 급 → 등급 → 상위법 개정 뒤 고친 것 → 최근 → 같은 유형. 1번은 법령 문언, 나머지는 우리 판단
 * 우리 기관에 같은 주제 조례가 이미 있으면 맨 먼저 알리고 개정으로 안내한다(길라잡이 454쪽 체크리스트 ②).
 *
 * 법제처 호출 상한(설계 3.3): 지역마다 이름 검색 2번 이하, 본문 검색 1쪽만, 조문을 받는 조례는 모두 합쳐 40건 이하.
 * 같은 법ㆍ같은 찾는 말ㆍ같은 지역으로 그날 다시 부르면 out/delegate/.cache에 둔 결과를 쓴다(조회가 실패한 결과는 두지 않음).
 * 한 번의 도우미 실행은 budget(newBudget)을 함께 써서 여러 맡긴 사항이 40건 상한과 받은 조례를 나눠 쓴다. 하루 상한 오류가 나면 멈춘다.
 * 우리 기관 조례도 조문을 받아 그 법 인용을 본다(다른 지자체 후보가 없어도 개정 안내).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { findCitations } from '../impact/citations.js';
import { titleKey, sameTitle, ALL_REGIONS } from '../enact/reference.js';
import { NOT_SIGUNGU } from '../enact/check.js';
import { baseLawName } from './decree.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PEER_CACHE = path.join(ROOT, 'out', 'delegate', '.cache');
export const LIMITS = { titleQueries: 2, bodyPages: 1, fetch: 40, perRegion: 3, pick: 5, own: 5 };
export const PEER_BASIS = '길라잡이 87쪽, 473쪽(위임조례 목적 조에 근거 법령과 조를 적음) — 인용으로 찾음. 등급과 고르는 차례 2~5번은 우리 판단';
export const EXISTING_BASIS = '길라잡이 454쪽(부록 1 입안 체크리스트 ② 관련 자치법규가 이미 있는지)';
export const OLD_FLAG = '상위법이 바뀌기 전에 마지막으로 고친 조례';

const key = (s) => String(s ?? '').replace(/\s+/g, '').replace(/·/g, 'ㆍ');
const joOf = (at) => String(at ?? '').match(/^제\d+조(?:의\d+)?/)?.[0] ?? '';
const TIER_RANK = { 가: 0, 나: 1, 다: 2 };

/** 조례 이름에서 기관 이름을 뗀 주제 — “서울특별시 고향사랑 기부금 … 조례” → “고향사랑 기부금 … 조례” */
// “노후계획도시 정비 …”의 ‘노후계획도시’, “지하도 상가 …”의 ‘지하도’는 기관 이름이 아니다 — 시ㆍ도는 이름으로, 시ㆍ군ㆍ구는 넉 자까지만 기관으로 본다(2026. 12. 24.)
const SIDO_WORD = '(?:[가-힣]{2,}?(?:특별시|광역시|특별자치시|특별자치도)|(?:경기|강원|제주|충청[남북]|전라[남북]|경상[남북])도)';
const SIGUNGU_WORD = `${NOT_SIGUNGU}[가-힣]{1,4}[시군구]`;
const PLACE_WORD = new RegExp(`^(?:${SIDO_WORD}(?:\\s*${SIGUNGU_WORD})?\\s+|${SIGUNGU_WORD}\\s+)`); // 붙여 쓴 “부산광역시동래구”도
export const topicOf = (name) => String(name ?? '').trim().replace(PLACE_WORD, '').trim();
/** 기관 유형 — 같은 유형끼리 먼저(우리 판단) */
const orgType = (org) => { const o = String(org ?? '').trim(); return /\s\S+구$/.test(o) ? '구' : /\s\S+군$/.test(o) ? '군' : /\s\S+시$/.test(o) ? '시' : /(?:특별시|광역시|특별자치시)$/.test(o) ? '광역시' : /도$/.test(o) ? '도' : ''; };

/** 후보의 등급 — mandate: { law, at } */
export function tierOf(cand, mandate) {
  const law = key(mandate.law), base = key(baseLawName(mandate.law));
  const family = (n) => { const k = key(n); return k === base || k === `${base}시행령` || k === `${base}시행규칙`; };
  const jo = joOf(mandate.at);
  const cites = cand.cites ?? [];
  if (cites.some((c) => key(c.law) === law && c.at && joOf(c.at) === jo)) return '가';
  if (cites.some((c) => family(c.law))) return '나';
  return '다';
}

/**
 * 고르기 — 법제처를 부르지 않는다(후보는 gatherPeers나 시험이 준다)
 * @param ours [이름 | { name, cites }] 우리 기관 자치법규
 * @param candidates [{ org, level: 'sido'|'sigungu', name, effective, cites: [{ law, at?, purpose? }], articles?, link? }]
 * @param mandates [{ law, at }] 맡긴 조가 여럿일 때(가장 앞선 등급으로 봄). 없으면 [mandate]
 * @returns { existing, existingAll, action: 'amend'|'enact', listed, more, folded, total, firstMade, direct, similar, message }
 */
export function pickPeers({ home, mandate, mandates = null, ours = [], candidates = [], lawEffective = null, max = LIMITS.pick }) {
  const myType = orgType(home.org);
  // 맡긴 조가 여럿이면(도우미 한 번에 여러 조) 그 가운데 가장 앞선 등급으로 본다
  const all = mandates?.length ? mandates : [mandate];
  const bestTier = (c) => all.map((m) => tierOf(c, m)).sort((a, b) => TIER_RANK[a] - TIER_RANK[b])[0];
  const rows = candidates.map((c) => {
    const tier = bestTier(c);
    const old = !!lawEffective && !!c.effective && c.effective < lawEffective;
    return { ...c, tier, ...(old ? { flag: OLD_FLAG } : {}) };
  });
  const sameLevel = (c) => (c.level ?? (/\s/.test(c.org) ? 'sigungu' : 'sido')) === home.level;
  const order = (a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier]
    || (a.flag ? 1 : 0) - (b.flag ? 1 : 0)
    || String(b.effective ?? '').localeCompare(String(a.effective ?? ''))
    || (orgType(a.org) === myType ? 0 : 1) - (orgType(b.org) === myType ? 0 : 1);
  const pool = rows.filter((c) => sameLevel(c) && c.tier !== '다').sort(order);
  const folded = [
    ...rows.filter((c) => c.tier === '다').map((c) => ({ ...c, why: '이름만 비슷한 조례(그 법을 인용하지 않음)' })),
    ...rows.filter((c) => c.tier !== '다' && !sameLevel(c)).map((c) => ({ ...c, why: '다른 급 조례(맡은 사무가 다를 수 있음)' })),
  ];
  // 우리 기관에 같은 주제 조례가 있는가 — 이름(주제)이 같거나, 그 법을 인용한 조례
  const mine = ours.map((o) => (typeof o === 'string' ? { name: o } : o));
  const topics = rows.filter((c) => c.tier !== '다').map((c) => titleKey(topicOf(c.name)));
  const existingAll = mine.filter((o) => topics.some((t) => sameTitle(t, titleKey(topicOf(o.name)))) || (o.cites && bestTier(o) !== '다')).map((o) => o.name);
  const existing = existingAll[0] ?? null;
  const listed = pool.slice(0, max), more = pool.slice(max);
  // 같은 급에서 같은 법을 인용한 조례가 하나도 없으면 처음 만드는 조례다. 이름만 닮은 조례와 다른 급 조례는
  // 근거가 달라 가져오지 않고 ‘비슷한 조례’로 참고만 보인다(지우지 않음 — 놓침 금지, 우리 판단)
  const firstMade = !pool.length;
  const direct = pool.some((c) => c.tier === '가');
  const similar = firstMade ? folded.map((c) => ({ org: c.org, name: c.name, effective: c.effective ?? null, link: c.link ?? null, tier: c.tier, why: c.tier === '다' ? '이름이 비슷한 조례(이 법을 인용하지 않음)' : '같은 법을 인용한 다른 급 조례' })) : [];
  const message = existing
    ? `${home.org}에 이미 「${existing}」가 있습니다. 새로 만들기보다 이 조례를 고치는 일일 수 있습니다.`
    : firstMade ? FIRST_MADE
      : `같은 법을 근거로 만든 조례가 ${pool.length}곳에 있습니다.${direct ? '' : ' 맡긴 그 조를 직접 인용한 조례는 없어 같은 법의 다른 조를 근거로 만든 조례를 보였습니다.'}`;
  return { existing, existingAll, action: existing ? 'amend' : 'enact', listed, more, folded, total: pool.length, firstMade, direct, similar, message, basis: existing ? EXISTING_BASIS : PEER_BASIS };
}
export const FIRST_MADE = '아직 이 위임으로 만든 조례가 없습니다. 처음 만드는 조례입니다.';

/** 조례 본문에서 그 법(과 시행령) 인용 — [{ law, at?, purpose? }] */
export function citesOf(ord, lawName) {
  const base = baseLawName(lawName);
  const out = [];
  for (const c of findCitations(ord, base)) {
    const purpose = /목적/.test(c.article.title ?? '') || c.article.label === '제1조';
    if (c.kind === 'law') {
      if (!c.locs.length) out.push({ law: base, ...(purpose ? { purpose: true } : {}) });
      for (const l of c.locs) if (l.jo) out.push({ law: base, at: `제${l.jo}조${l.joSub ? `의${l.joSub}` : ''}${l.hang ? `제${l.hang}항` : ''}${l.ho ? `제${l.ho}호` : ''}`, ...(purpose ? { purpose: true } : {}) });
    } else {
      const m = c.context.match(/(?:영|시행령」?)\s*제(\d+)조(?:의(\d+))?(?:\s*제(\d+)항)?/);
      out.push({ law: `${base} 시행령`, ...(m ? { at: `제${m[1]}조${m[2] ? `의${m[2]}` : ''}${m[3] ? `제${m[3]}항` : ''}` } : {}), ...(purpose ? { purpose: true } : {}) });
    }
  }
  const seen = new Set();
  return out.filter((c) => { const k = `${c.law}|${c.at ?? ''}|${c.purpose ? 1 : 0}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

/** 찾는 말 — 법 이름의 주제어 하나와 맡긴 조 제목의 주제어 하나(지역마다 이름 검색 2번 이하) */
export function peerQueries(lawName, title = '') {
  const WEAK = /^(?:법률|법|특별법|시행령|시행규칙|관한|등의|및|지원|촉진|진흥|활성화|관리|운영|설치|육성|기본)$/;
  const words = (s) => String(s).replace(/에\s*관한|등의|및|ㆍ|·/g, ' ').split(/\s+/).map((w) => w.replace(/(?:의|에|법|법률)$/, '')).filter((w) => w.length >= 2 && !WEAK.test(w));
  const law = words(baseLawName(lawName)).sort((a, b) => b.length - a.length)[0];
  const t = words(String(title).replace(/\s*등$/, '')).sort((a, b) => b.length - a.length)[0];
  return [...new Set([law, t].filter(Boolean))].slice(0, LIMITS.titleQueries);
}

const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

/**
 * 다른 지자체 후보 모으기 — 법제처 조회(lookups로 바꿔 끼울 수 있다)
 * @param lookups { searchOrdinanceByTitle, searchOrdinanceCandidates, getOrdinance, searchOwnOrdinances }
 * @returns { candidates, ours, notes, fetched, day }
 */
export const CACHE_VERSION = 2;
/** 한 번의 도우미 실행이 함께 쓰는 조회 예산 — 여러 맡긴 사항이 같이 쓴다(Codex 검토 15) */
export const newBudget = (fetch = LIMITS.fetch) => ({ fetch, ords: new Map(), capped: false });
// 법제처 하루 상한(원격 MCP)에 닿았다는 오류 — 그 뒤로는 부르지 않는다(Codex 검토 17)
const CAPPED = /상한|한도|limit|429/i;

export async function gatherPeers({ law, at, title = '', home, lookups, regions = null, cacheDir = PEER_CACHE, day = today(), budget = null }) {
  const base = baseLawName(law);
  const queries = peerQueries(law, title);
  const sido = home.level === 'sido';
  regions = [...new Set(regions ?? (sido ? ALL_REGIONS.filter((r) => r !== home.sidoKey) : [home.sidoKey]))];
  // 저장 열쇠 — 결과를 바꾸는 것만: 법, 찾는 말, 지역, 기관, 날, 저장 꼴 판(항ㆍ호는 결과를 바꾸지 않아 빼서 같은 조는 함께 쓴다 — Codex 검토 15ㆍ16)
  const ck = crypto.createHash('sha1').update(JSON.stringify([CACHE_VERSION, base, queries, [...regions].sort(), home.org, day])).digest('hex');
  const cf = cacheDir ? path.join(cacheDir, `${ck}.json`) : null;
  if (cf && fs.existsSync(cf)) { try { return { ...JSON.parse(fs.readFileSync(cf, 'utf8')), cached: true }; } catch { /* 다시 모음 */ } }
  budget ??= newBudget();
  const notes = [];
  let failed = 0;
  const call = async (what, fn) => {
    if (budget.capped) return null;
    try { return await fn(); } catch (e) {
      failed++;
      const msg = String(e?.message ?? e);
      notes.push(`${what} 실패: ${msg.slice(0, 80)}`);
      if (CAPPED.test(msg)) { budget.capped = true; notes.push('법제처 조회 상한에 닿아 나머지 조회를 멈췄습니다 — 다른 지자체 조례가 더 있을 수 있습니다.'); }
      return null;
    }
  };
  const found = new Map(); // 기관+이름 → 목록 줄
  const add = (r, how) => {
    if (!/조례$/.test(r.name ?? '') || r.org === home.org) return;
    const k = `${r.org}|${key(r.name)}`;
    const old = found.get(k);
    if (!old || String(r.effective) > String(old.effective)) found.set(k, { ...r, how: old?.how === 'title' ? 'title' : how });
  };
  for (const region of regions) {
    const scope = sido ? { region, scope: 'city' } : { region, scope: 'all' };
    for (const q of queries) for (const r of (await call(`${region} 이름 검색(${q})`, () => lookups.searchOrdinanceByTitle(q, { ...scope, limit: 10, maxPages: 1 }))) ?? []) add(r, 'title');
    for (const r of (await call(`${region} 본문 검색`, () => lookups.searchOrdinanceCandidates(base, { ...scope, maxPages: LIMITS.bodyPages }))) ?? []) add(r, 'body');
  }
  // 조문 받기 — 같은 실행에서 이미 받은 조례(mst)는 다시 받지 않고, 예산(모두 40건)을 함께 쓴다
  const fetchOrd = async (r) => {
    if (budget.ords.has(r.mst)) return budget.ords.get(r.mst);
    if (budget.fetch <= 0) return null;
    budget.fetch--;
    const ord = await call(`「${r.name}」 조문 받기`, () => lookups.getOrdinance(r.mst));
    if (ord) budget.ords.set(r.mst, ord);
    return ord;
  };
  // 조문을 받을 것 — 지역마다 3건, 모두 40건. 이름 검색에 걸린 것을 먼저
  const perOrg = new Map();
  const pick = [...found.values()].sort((a, b) => (a.how === 'title' ? 0 : 1) - (b.how === 'title' ? 0 : 1) || String(b.effective).localeCompare(String(a.effective)))
    .filter((r) => { const n = perOrg.get(r.org) ?? 0; if (n >= LIMITS.perRegion) return false; perOrg.set(r.org, n + 1); return true; }).slice(0, LIMITS.fetch);
  const candidates = [];
  let fetched = 0;
  for (const r of pick) {
    const had = budget.ords.has(r.mst);
    const ord = await fetchOrd(r);
    if (!ord) continue;
    if (!had) fetched++;
    candidates.push({ org: r.org, level: /\s/.test(r.org) ? 'sigungu' : 'sido', name: ord.name ?? r.name, effective: ord.effective ?? r.effective, mst: r.mst, link: ord.link ?? null, cites: citesOf(ord, base), articles: (ord.articles ?? []).map((a) => ({ label: a.label, title: a.title, text: a.text })) });
  }
  if (found.size > candidates.length) notes.push(`후보 ${found.size}건 가운데 ${candidates.length}건만 조문을 받아 인용을 확인했습니다(법제처 호출 상한).`);
  // 우리 기관 것 — 이름 검색과 본문 검색(그 법을 인용한 조례)으로 찾고, 조문을 받아 인용을 본다(Codex 검토 13)
  //   다른 지자체 후보가 없어도 우리 기관에 같은 위임을 이행하는 조례가 있으면 개정으로 안내해야 한다
  const own = new Map();
  for (const q of queries) for (const r of (await call(`${home.org} 자치법규 검색`, () => lookups.searchOwnOrdinances?.(q, home) ?? []) ?? [])) if (r.org === home.org && /조례$/.test(r.name ?? '')) own.set(r.mst ?? r.name, r);
  const ownScope = sido ? { region: home.sidoKey, scope: 'city' } : { region: home.sidoKey, scope: 'all' };
  for (const r of (await call(`${home.org} 본문 검색`, () => lookups.searchOrdinanceCandidates(base, { ...ownScope, maxPages: LIMITS.bodyPages }))) ?? []) if (r.org === home.org && /조례$/.test(r.name ?? '')) own.set(r.mst ?? r.name, r);
  const ours = [];
  for (const r of [...own.values()].slice(0, LIMITS.own)) {
    const ord = r.mst ? await fetchOrd(r) : null;
    ours.push({ name: r.name, mst: r.mst, ...(ord ? { cites: citesOf(ord, base) } : {}) });
  }
  for (const r of [...own.values()].slice(LIMITS.own)) ours.push({ name: r.name, mst: r.mst });
  const out = { candidates, ours, notes, fetched, day, queries, regions };
  // 조회가 하나라도 실패하거나 상한에 닿았으면 저장하지 않는다 — 실패한 0건을 하루 동안 쓰지 않게(Codex 검토 16)
  if (cf && !failed && !budget.capped) { try { fs.mkdirSync(cacheDir, { recursive: true }); fs.writeFileSync(cf, JSON.stringify(out)); } catch { /* 저장 못 해도 결과는 그대로 */ } }
  return out;
}

/** 모으고 고르기 — lawEffective: 맡긴 조문의 지금 내용 시행일 */
export async function findPeers({ law, at, title = '', home, lookups, lawEffective = null, regions = null, cacheDir = PEER_CACHE, day = today(), budget = null }) {
  const g = await gatherPeers({ law, at, title, home, lookups, regions, cacheDir, day, budget });
  const r = pickPeers({ home, mandate: { law, at }, ours: g.ours, candidates: g.candidates, lawEffective });
  return { ...r, notes: g.notes, fetched: g.fetched, queries: g.queries, cached: !!g.cached, regions: g.regions };
}
