/**
 * 건강검진 정답지 채점용 — 법제처 조회(src/law/api.js)를 사례가 적어 둔 자치법규·법령으로 바꿔 끼운다.
 *
 * test/gold/checkup-run.js가 모듈 불러오기 고리(module.register)로 src 안의 '../law/api.js'를 이 파일로 돌린다.
 * 엔진(src/)은 고치지 않는다. 사례가 적지 않은 법령은 진짜 조회 함수로 넘겨 받아 둔 응답(out/.cache)에서 읽고,
 * 저장본에 없어 읽지 못한 것은 globalThis.__checkupGold.misses에 적어 그 사례를 건너뛰게 한다.
 *
 * 사례 상태(globalThis.__checkupGold): { list, ords: Map(mst → 자치법규), laws: Map(이름(빈칸 뺌) → null | { law, renamedFrom?, … }), admin: Set, misses: [] }
 */
import * as real from '../../src/law/api.js';
export * from '../../src/law/api.js';

const S = () => globalThis.__checkupGold ?? null;
const key = (s) => String(s ?? '').replace(/[\s·‧∙•ㆍ]/g, '');
const fixture = (name) => { const s = S(); return s && s.laws.has(key(name)) ? s.laws.get(key(name)) : undefined; };
/** 저장본에서 읽기 — 못 읽으면 적어 두고 그대로 던진다(hard: 판정이 달라지는 조회) */
async function viaCache(what, hard, fn) {
  try { return await fn(); } catch (e) { S()?.misses.push({ what, hard, message: String(e.message ?? e).slice(0, 120) }); throw e; }
}

export const listOrgOrdinances = async (org, region, opt) => (S() && org === S().org ? S().list : viaCache(`${org} 자치법규 목록`, true, () => real.listOrgOrdinances(org, region, opt)));
export const getOrdinance = async (mst) => S()?.ords.get(String(mst)) ?? viaCache(`자치법규 ${mst}`, true, () => real.getOrdinance(mst));
// 지난 판 — 사례가 적은 자치법규는 지금 판 하나뿐(옛 기관 이름은 그 부칙에서 읽는다)
export const ordinanceVersions = async (name, org, opt) => {
  const o = S() && [...S().ords.values()].find((x) => key(x.name) === key(name));
  return o ? [{ mst: o.mst, effective: o.effective ?? '', revision: '' }] : viaCache(`「${name}」 지난 판`, false, () => real.ordinanceVersions(name, org, opt));
};
export const searchOrdinanceByTitle = async (...a) => { try { return await real.searchOrdinanceByTitle(...a); } catch { return []; } };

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
// 사례가 적은 법령(mst가 gold-로 시작)은 지난 판·시행 예정 판이 없다
const made = (law) => String(law?.mst ?? '').startsWith('gold-');
export const upcomingVersions = async (law, today) => (made(law) ? [] : viaCache(`「${law.name}」 시행 예정 판`, false, () => real.upcomingVersions(law, today)));
export const pastVersions = async (law) => (made(law) ? [] : viaCache(`「${law.name}」 지난 판`, false, () => real.pastVersions(law)));
export const loadVersion = async (v) => viaCache(`「${v.name}」 ${v.effective} 판`, false, () => real.loadVersion(v));
