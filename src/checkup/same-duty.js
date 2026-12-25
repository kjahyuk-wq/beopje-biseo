/**
 * 없는 우리 자치법규를 인용한 곳에, 이름은 닮지 않았어도 같은 일을 정한 현행 자치법규를 후보로 붙인다.
 *   「수원시 재무회계 규칙」 → 「수원시 회계관리에 관한 규칙」
 *   「○○군 위원회 실비변상 조례」 → 「○○군 각종 위원회 설치 및 운영 조례」(수당ㆍ여비 조가 있을 때만)
 *   「구미시 사무의 민간위탁에 관한 조례」 → 「구미시 사무위탁 조례」
 * 전국 현황에서 후보 없이 남던 것이 몰린 세 갈래만 둔다. 이름으로 짐작한 것이라 점수를 자동 정비 기준(0.8)보다 낮게 두어 사람이 확인하게 한다.
 */
const flat = (s) => String(s ?? '').replace(/[\sㆍ·‧・･]/g, '');

const FAMILIES = [
  {
    duty: '회계 사무',
    cited: /^(?:예산및(?:기금의)?)?(?:재무)?회계(?:관리|사무(?:처리)?)?(?:등)?(?:에관한)?규칙$/,
    own: /^(?:예산및(?:기금의)?|재무및)?(?:재무)?회계(?:관리|사무(?:처리)?)?(?:등)?(?:에관한)?규칙$/,
  },
  {
    duty: '위원회 위원의 수당ㆍ여비',
    cited: /^(?:의회)?(?:소속|각종)?위원회(?:의)?(?:위원)?(?:등)?(?:의)?(?:참석)?(?:실비변상|수당|여비)/,
    own: /^(?:의회)?(?:소속|각종)?위원회(?:의)?(?:위원)?(?:등)?(?:의)?(?:(?:참석)?(?:실비변상|수당|여비)|(?:설치|구성|운영))/,
    // 이름에 수당ㆍ실비가 없는 “각종 위원회 설치 및 운영 조례”는 그 내용을 정한 조가 있어야 후보로 본다
    named: /실비변상|수당|여비/,
    title: /수당|실비|여비/,
  },
  {
    duty: '사무의 위탁',
    cited: /^(?:행정|소관)?사무(?:의)?민간위탁|^민간위탁|^(?:행정|소관)?사무(?:의)?위탁/,
    own: /^(?:행정|소관)?사무(?:의)?민간위탁|^민간위탁|^(?:행정|소관)?사무(?:의)?위탁(?!.*(?:공공기관|공공단체))/,
  },
];

/** 자동으로 고치지 않는 점수 — fix.js의 자동 정비 기준보다 낮게 */
const SCORE = 0.7;

/**
 * @param law 인용한 이름, own 현행 자치법규 [{ name, mst }](종류ㆍ의회 여부가 같은 것만), prefixes 기관 이름(띄어쓰기 없음)
 * @param titlesOf (자치법규) => 조 제목들. 읽지 못한 것은 빈 배열
 * @returns [{ name, score, via: 'duty', duty }] 최대 둘
 */
export function sameDuty(law, own, prefixes = [], titlesOf = () => []) {
  const heads = prefixes.map(flat).filter(Boolean).sort((a, b) => b.length - a.length);
  const bare = (n) => { const f = flat(n), p = heads.find((x) => f.startsWith(x)); return p ? f.slice(p.length) : f; };
  const want = bare(law);
  const fam = FAMILIES.find((x) => x.cited.test(want));
  if (!fam) return [];
  const hits = own.map((o) => ({ o, n: bare(o.name) })).filter(({ n }) => n !== want && fam.own.test(n) && !/시행규칙$/.test(n));
  const strong = hits.filter(({ n }) => !fam.named || fam.named.test(n));
  const use = strong.length ? strong : hits.filter(({ o }) => titlesOf(o).some((t) => fam.title.test(t ?? '')));
  return use.slice(0, 2).map(({ o }) => ({ name: o.name, score: SCORE, via: 'duty', duty: fam.duty }));
}
