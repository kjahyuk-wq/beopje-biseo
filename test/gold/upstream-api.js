/**
 * 법령 개정 감시 정답지 채점용 — 법제처 조회(src/law/api.js)를 사례가 적어 둔 자치법규·법령(지금 판·지난 판·시행 예정 판·신구법 비교)으로 바꿔 끼운다.
 *
 * test/gold/upstream-run.js가 모듈 불러오기 고리로 src 안의 '../law/api.js'를 이 파일로 돌린다. 엔진(src/)은 고치지 않는다.
 * 사례가 적지 않은 법령은 진짜 조회 함수로 넘겨 받아 둔 응답(out/.cache)에서 읽고, 못 읽은 것은 misses에 적는다(test/gold/checkup-api.js와 같은 방법).
 *
 * 사례 상태(globalThis.__upstreamGold):
 *   { org, list, ords: Map(mst → 자치법규), laws: Map(이름(빈칸 뺌) → null | { law, renamedFrom?, abbrev?, wholeRevision? }),
 *     specs: Map(지금 판 mst → { past: [법령…], upcoming: [법령…], diff: 신구법 비교 | null, since? }), versions: Map(판 mst → 법령),
 *     status: Map, admin: Set, dirs: [훈령…], misses: [] }
 */
import * as real from '../../src/law/api.js';
export * from '../../src/law/api.js';

const S = () => globalThis.__upstreamGold ?? null;
const key = (s) => String(s ?? '').replace(/[\s·‧∙•ㆍ]/g, '');
const fixture = (name) => { const s = S(); return s && s.laws.has(key(name)) ? s.laws.get(key(name)) : undefined; };
const made = (law) => String(law?.mst ?? '').startsWith('gold-');
const specOf = (law) => S()?.specs.get(String(law?.mst)) ?? null;
async function viaCache(what, hard, fn) {
  try { return await fn(); } catch (e) { S()?.misses.push({ what, hard, message: String(e.message ?? e).slice(0, 120) }); throw e; }
}

export const listOrgOrdinances = async (org, region, opt) => (S() && org === S().org ? S().list : viaCache(`${org} 자치법규 목록`, true, () => real.listOrgOrdinances(org, region, opt)));
export const getOrdinance = async (mst) => S()?.ords.get(String(mst)) ?? viaCache(`자치법규 ${mst}`, true, () => real.getOrdinance(mst));
export const ordinanceVersions = async (name, org, opt) => {
  const o = S() && [...S().ords.values()].find((x) => key(x.name) === key(name));
  return o ? [{ mst: o.mst, effective: o.effective ?? '', revision: '' }] : viaCache(`「${name}」 지난 판`, false, () => real.ordinanceVersions(name, org, opt));
};
export const searchOrdinanceByTitle = async (...a) => { try { return await real.searchOrdinanceByTitle(...a); } catch { return []; } };
export const searchOrdinanceCandidates = async (lawName, opt) => { const s = S(); if (!s) return real.searchOrdinanceCandidates(lawName, opt); const out = [...s.list]; out.total = out.length; out.truncated = null; return out; };

export const findLaw = async (name) => { const f = fixture(name); return f !== undefined ? f : viaCache(`「${name}」`, true, () => real.findLaw(name)); };
export const findExactLaw = async (name) => { const f = fixture(name); return f !== undefined ? (f && !f.renamedFrom && !f.abbrev ? f.law : null) : viaCache(`「${name}」(꼭 그 이름)`, false, () => real.findExactLaw(name)); };
export const findAdminRule = async (name) => {
  if (S()?.admin.has(key(name))) return { name, kind: '고시', ministry: '' };
  return fixture(name) !== undefined ? null : viaCache(`행정규칙 「${name}」`, true, () => real.findAdminRule(name));
};
export const collectiveLaws = async (name) => (fixture(name) !== undefined ? [] : real.collectiveLaws(name));
export const lawStatus = async (name) => { const f = fixture(name); return f !== undefined ? (S().status.get(key(name)) ?? { past: [], upcoming: null }) : viaCache(`「${name}」 연혁`, true, () => real.lawStatus(name)); };
export const similarLaws = async (name, n) => (fixture(name) !== undefined ? [] : real.similarLaws(name, n).catch(() => []));
export const similarAdminRules = async (name, n) => (fixture(name) !== undefined ? [] : real.similarAdminRules(name, n).catch(() => []));

// 사례가 적은 법령(mst가 gold-로 시작)의 지난 판·시행 예정 판 — 사례가 적어 둔 것만
const verRow = (v) => ({ mst: v.mst, name: v.name, lawId: v.lawId, effective: v.effective, promulgated: v.promulgated, kind: v.kind });
export const upcomingVersions = async (law, today = real.kstDate?.(Date.now()) ?? new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)) =>
  (made(law) ? (specOf(law)?.upcoming ?? []).filter((v) => v.effective > today).sort((a, b) => a.effective.localeCompare(b.effective)).slice(0, 3)
    : viaCache(`「${law.name}」 시행 예정 판`, false, () => real.upcomingVersions(law, today)));
export const pastVersions = async (law) =>
  (made(law) ? (specOf(law)?.past ?? []).filter((v) => !law.effective || v.effective < law.effective).map(verRow).sort((a, b) => b.effective.localeCompare(a.effective))
    : viaCache(`「${law.name}」 지난 판`, false, () => real.pastVersions(law)));
export const loadVersion = async (v) => S()?.versions.get(String(v.mst)) ?? viaCache(`「${v.name}」 ${v.effective} 판`, false, () => real.loadVersion(v));

/** 기간 안에 공포·시행된 법령 판 — 사례가 적은 법령(지금 판·지난 판·시행 예정 판)에서만 고른다 */
const KIND_CODE = { 300201: '제정', 300202: '일부개정', 300203: '전부개정', 300204: '폐지', 300205: '폐지제정', 300206: '타법개정' };
export const recentLaws = async ({ from, to, by = 'anc', kind = null } = {}) => {
  const s = S();
  if (!s) return real.recentLaws({ from, to, by, kind });
  const all = new Map();
  for (const f of s.laws.values()) if (f?.law) all.set(f.law.mst, f.law);
  for (const v of s.versions.values()) all.set(v.mst, v);
  return [...all.values()].filter((v) => { const d = by === 'ef' ? v.effective : v.promulgated; return d >= from && d <= to && (!kind || v.kind === KIND_CODE[kind]); })
    .map((v) => ({ name: v.name, mst: v.mst, lawId: v.lawId, effective: v.effective, promulgated: v.promulgated, kind: v.kind }));
};

/** 법제처 신구법 비교 —사례가 적은 법령은 사례의 것(없으면 null: 법제처가 신구법을 주지 않는 법령) */
export const getOldAndNew = async (name, lawId = null) => {
  const f = fixture(name);
  if (f === undefined) return viaCache(`「${name}」 신구법 비교`, false, () => real.getOldAndNew(name, lawId));
  if (!f?.law) return null;
  return specOf(f.law)?.diff ?? null;
};
/** 그 날짜 뒤에 시행된 개정 수 — 사례가 since를 적었으면 그 수, 아니면 지금 판과 지난 판의 시행일로 센다 */
export const revisionsSince = async (name, lawId, date) => {
  const f = fixture(name);
  if (f === undefined) return viaCache(`「${name}」 연혁`, false, () => real.revisionsSince(name, lawId, date));
  if (!f?.law) return 0;
  const sp = specOf(f.law);
  if (sp?.since != null) return sp.since;
  return [f.law, ...(sp?.past ?? []), ...(sp?.upcoming ?? [])].filter((v) => v.effective > String(date ?? '')).length;
};
