/**
 * 검진 결과의 줄을 세 칸 가운데 어디에 둘지 — 이 함수들만 정한다(보고서·앱 숫자·의견 해제 셈이 모두 이 값을 쓴다).
 *   1 고쳐야 할 것: 틀린 것이 확인된 곳   2 확인이 필요한 것: 틀렸는지 사람이 봐야 하는 곳   3 참고: 급하지 않은 곳
 * 판정 규칙은 건드리지 않는다. 판정이 낸 등급(level·verdict·tier)을 칸으로 옮길 뿐이다.
 * (2026. 12. 1. 사용자 승인: 위임 공백 ‘의무’는 1, 의무·불이익 1·2단은 2, 훈령·예규는 같은 기준으로 섞음)
 * (2026. 12. 1. 의무·불이익은 전수 점검 전이라 1(고쳐야 함)에 두지 않는다 — 가장 높은 칸이 2(확인 필요))
 * (2026. 12. 1. 사용자 결정: 의무·불이익 2단은 대전·서구 전수 점검에서 대부분 오탐이라 ‘확인 필요’ 숫자에서 빼고
 *  그 칸 아래 접힌 ‘더 보기 (정확도 낮음)’에 둔다. 칸 번호는 2 그대로, 지우지 않고 의견·해제 열쇠도 그대로)
 * (2026. 12. 1. 사용자 원칙: 확실한 것과 자동으로 가리기 어려운 것은 분명히 나눈다 — 검사 종류마다 ‘확실도 등급’(CERTAINTY)을 두고,
 *  등급이 unsure인 종류의 ‘고쳐야 할 것·확인이 필요한 것’ 줄은 세 칸 숫자에 세지 않고 넷째 칸 ‘자동 판정이 어려운 것’에 따로 둔다.
 *  의무·불이익은 1단·2단 모두 그 칸으로 간다. ‘더 보기 (정확도 낮음)’은 그 칸에 합쳤다. 원 판정 칸 번호(2)와 의견·해제 열쇠는 그대로)
 */
import { rightsTierOf } from './rights.js';

/** 인용 오류(조례·규칙, 훈령·예규) — 등급 그대로 */
export const issueBucket = (level) => (level === 'high' ? 1 : level === 'low' ? 3 : 2);
/** 위임 공백의 갈래 — 규칙에만 있는 것(ruleOnly)은 따로 */
export const gapKind = (g) => (g.ruleOnly ? 'rule' : g.optional ? (g.residual ? 'rest' : 'opt') : g.ask ? 'ask' : g.other ? (g.otherName ? 'alias' : 'other') : 'must');
export const gapBucketNo = (g) => ({ must: 1, alias: 2, ask: 2, other: 2, rule: 2, rest: 3, opt: 3 }[gapKind(g)]);
/** 용어·충돌, 조례 안 인용(과태료 포함) — 틀림은 1, 짝이 분명하지 않아 한 단 내려 적은 줄(low)은 3, 나머지는 2 */
export const rowBucket = (x) => (x?.verdict === 'sure' ? 1 : x?.low ? 3 : 2);
/** 주민 의무·불이익 — 1단·2단은 2, 3단은 3. 1(고쳐야 함)은 쓰지 않는다 */
export const rightsBucket = (x) => (rightsTierOf(x) === 3 ? 3 : 2);
/**
 * 검사 종류별 확실도 등급 — 열쇠는 보고서의 종류 묶음(src/report/checkup-items.js KINDS).
 *   sure   원문 대조로 정확도를 확인한 검사: 판정대로 세 칸(고쳐야 할 것 / 확인이 필요한 것 / 참고)에 둔다
 *   unsure 자동 판정이 자주 틀리는 검사: ‘고쳐야 할 것·확인이 필요한 것’으로 판정한 줄을 세 칸 숫자에 세지 않고 ‘자동 판정이 어려운 것’ 칸에 둔다
 *          (‘참고’로 판정한 줄은 그대로 참고 칸)
 * 여기에 적지 않은 종류는 unsure다 — 새 검사는 처음에 ‘자동 판정이 어려운 것’ 칸으로 들어간다.
 * 원문 대조로 정확도를 확인하면 그 종류를 sure로 한 줄 바꿔 위 칸으로 올린다.
 */
export const CERTAINTY = {
  cite: 'sure',     // 법령 인용 오류
  gap: 'sure',      // 위임 공백
  org: 'sure',      // 옛 기관·부처 이름
  term: 'sure',     // 용어·충돌
  self: 'sure',     // 조례 안 인용
  fine: 'sure',     // 과태료·벌칙
  rights: 'unsure', // 권리 제한·의무 — 대전·서구 전수 대조(2026. 12. 1.)에서 맞는 것이 절반에 못 미침
};
export const certaintyOf = (cat) => (CERTAINTY[cat] === 'sure' ? 'sure' : 'unsure');
/** 이 줄을 ‘자동 판정이 어려운 것’ 칸에 둘 것인가 — 종류(cat)의 등급이 unsure이고 판정 칸(bucket)이 참고(3)가 아닐 때 */
export const inUnsureBox = (cat, bucket) => certaintyOf(cat) === 'unsure' && bucket !== 3;
/** 의무·불이익 — 1단·2단은 ‘자동 판정이 어려운 것’ 칸에 두고, 칸 숫자(요약·세 칸 합·첫 화면·해제 뺄 수)에는 세지 않는다 */
export const rightsFold = (x) => inUnsureBox('rights', rightsBucket(x));
