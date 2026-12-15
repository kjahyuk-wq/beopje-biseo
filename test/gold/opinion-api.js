/**
 * 입법예고 검토 정답지 채점용 — 법제처 조회(src/law/api.js)를 사례가 적어 둔 자치법규로 바꿔 끼운다.
 *
 * test/gold/opinion-run.js가 모듈 불러오기 고리로 src 안의 '../law/api.js'를 이 파일로 돌린다. 엔진(src/)은 고치지 않는다.
 * 사례 상태(globalThis.__opinionGold): { home, list: [{ mst, name, kind, org }], ords: Map(mst → 자치법규) }
 *   법령 본문(getLaw)은 사례의 laws만 준다(없으면 null).
 *   본문검색(searchOrdinanceCandidates)은 사례의 자치법규를 모두 후보로 돌려준다 — 실제 본문검색도 낱말만 겹친 후보를 섞어 주고,
 *   엔진이 조문에서 실제 인용을 다시 가린다. 같은 시·도 것만, 범위가 ‘본청만’이면 본청 것만 준다.
 *   사례가 적지 않은 자치법규(저장본의 실제 조례)는 진짜 조회 함수로 받아 둔 응답(out/.cache)에서 읽는다.
 */
import * as real from '../../src/law/api.js';
export * from '../../src/law/api.js';

const S = () => globalThis.__opinionGold ?? null;

export const searchOrdinanceCandidates = async (lawName, opt = {}) => {
  const s = S();
  if (!s) return real.searchOrdinanceCandidates(lawName, opt);
  const out = s.list.filter((o) => (opt.only ? o.org === opt.only : opt.scope === 'city' ? o.org === s.home.org : o.org.startsWith(s.home.sidoName)));
  out.total = out.length;
  out.truncated = null;
  return out;
};
export const getOrdinance = async (mst) => S()?.ords.get(String(mst)) ?? real.getOrdinance(mst);
// 법령 현행 본문 — 사례가 적어 둔 것(laws)만. 채점은 네트워크ㆍ저장본을 쓰지 않으므로 없으면 null
const key = (s) => String(s ?? '').replace(/[\s·‧∙•ㆍ]/g, '');
export const getLaw = async (name) => { const s = S(); return s ? s.laws?.get(key(name)) ?? null : real.getLaw(name); };
// 주제어로 찾는 조례는 AI 근거용이다 — 채점에서는 AI를 부르지 않으므로 쓰이지 않는다
export const searchOrdinanceByTitle = async (...a) => (S() ? [] : real.searchOrdinanceByTitle(...a));
