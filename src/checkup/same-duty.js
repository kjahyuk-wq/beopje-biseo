/**
 * 없는 우리 자치법규를 인용한 곳에, 이름은 닮지 않았어도 같은 일을 정한 현행 자치법규를 후보로 붙인다.
 *   「수원시 재무회계 규칙」 → 「수원시 회계관리에 관한 규칙」
 *   「○○군 위원회 실비변상 조례」 → 「○○군 각종 위원회 설치 및 운영 조례」(수당ㆍ여비 조가 있을 때만)
 *   「구미시 사무의 민간위탁에 관한 조례」 → 「구미시 사무위탁 조례」
 * 전국 현황에서 후보 없이 남던 것이 몰린 갈래만 둔다. 이름으로 짐작한 것이라 점수를 자동 정비 기준(0.8)보다 낮게 두어 사람이 확인하게 한다.
 */
import { nameSimilarity } from '../law/api.js';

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
  {
    // 사회단체보조금은 「지방재정법」ㆍ「지방자치단체 보조금 관리에 관한 법률」에 맞춰 지방보조금 관리 조례로 합친 곳이 많다
    duty: '보조금 관리',
    cited: /^(?:사회단체|민간단체)?보조금(?:의)?(?:예산|관리|지원|집행)/,
    own: /^(?:지방)?보조금(?:의)?(?:예산및)?관리/,
  },
  {
    // 「도로명주소법」이 전부개정된 뒤 조례 이름을 “주소정보”로 바꾼 곳이 많다
    duty: '주소정보',
    cited: /^도로명주소/,
    own: /^(?:주소정보|도로명주소)/,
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

/** 어느 조례에나 붙는 말 — 이것만 겹친 것은 닮은 것이 아니다. 낱말 자리를 끊어 두어 떨어진 글자가 이어져 겹치지 않게 한다 */
const COMMON = /설치|설립|건립|운영|운용|관리|지원|육성|조성|촉진|활성화|추진|지정|구성|징수|부과|사용료?|시설|센터|기금|위원회|협의회|시범|실시|구현|위한|대한|관한|의한|에게|및|등|기본|조례|이용|개방|보호|예방|진흥|보상|심의|환경|피해자?|방지|[대소]규모|만들기|사회적|지방공무원|공무원/g;
const chunks = (s) => flat(s).replace(COMMON, '|').split('|').map((x) => x.replace(/^(?:에|의|을|를)|(?:에|의|을|를)$/g, '')).filter((x) => x.length >= 2);
/** 두 이름의 핵심 낱말에서 이어서 겹치는 가장 긴 글자 수. 두 글자 낱말은 통째로 같을 때만(“경관”) */
function overlap(a, b) {
  let best = 0;
  for (const x of a) for (const y of b) {
    if (x === y) best = Math.max(best, x.length);
    for (let i = 0; i + 3 <= x.length; i++) for (let n = Math.max(3, best + 1); i + n <= x.length; n++) { if (!y.includes(x.slice(i, i + n))) break; best = n; }
  }
  return best;
}

/**
 * 시행규칙만 남고 근거 조례가 이름을 바꾼 것 — 「여수시 지역정보화 조례 시행규칙」의 조례는 지금 「여수시 지능정보화 조례」.
 * 자기 이름의 시행규칙이 따로 있는 조례는 짝이 이미 있으니 뺀다. 핵심 낱말이 겹치는 것만 보이고 자동 정비에는 넣지 않는다.
 * @param own 현행 자치법규 이름들(의회 여부가 같은 것만), core 기관 이름ㆍ꼬리말을 뗀 핵심어를 돌려주는 함수
 */
export function parentCandidates(law, own, core) {
  const have = new Set(own.map(flat)), want = chunks(core(law));
  return own.filter((n) => /조례$/.test(flat(n)) && !have.has(`${flat(n)}시행규칙`))
    .map((n) => ({ name: n, hit: overlap(want, chunks(core(n))), sim: nameSimilarity(core(law), core(n)) }))
    .filter((x) => x.hit).sort((a, b) => b.hit - a.hit || b.sim - a.sim).slice(0, 2)
    .map((x) => ({ name: x.name, score: Math.min(x.sim, SCORE), via: 'parent' }));
}
