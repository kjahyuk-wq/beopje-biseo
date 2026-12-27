/**
 * 제정안 점검 — LLM이 쓴 조문을 규칙으로 확인한다.
 *   번호: 항(①②)·호(1. 2.)가 이어지는지
 *   참조: 이 조례 안의 “제N조”가 실제 조를 가리키는지, “제N항”이 그 조에 있는지
 *   인용: 「법령명」이 실제로 있는지 (법제처 조회)
 *   위임: 형벌·과징금은 법률 근거가 있어야 하고(오류), 과태료는 1천만원 이하(제34조), 권리 제한·의무 부과는 확인 필요(경고) — 지방자치법 제28조
 *   반영: 상위법이 조례로 정하라고 한 사항을 인용했는지
 *   표절: 다른 시·도 조례 문장을 그대로 옮겼는지 (지역명만 바꾼 경우 포함)
 */
import { CIRCLED, compact, escRe as esc } from '../bill/text.js';
import { parseArticle } from '../ordinance/structure.js';
import { REGIONS, getLaw } from '../law/api.js';
import { locKey } from '../bill/location.js';
import { ANNEX_ARTICLE, maskExternal, internalCites, hoUnder } from '../ordinance/xref.js';
import { kstToday } from '../config.js';
import { resolveHome, getHome } from '../home.js';
import { checkCitations } from '../ordinance/cite-check.js';
import { eulReul, euroRo, iGa } from '../ordinance/josa.js';
import { enactTextPlaces } from '../ordinance/place-check.js';
import { draftDeptNotes } from '../ordinance/dept-name.js';
import { draftDelegateNotes } from '../ordinance/delegate-head.js';

// 문장 비교 전에 지역 이름·단체장 명칭을 같은 표시로 바꾼다 — “서울특별시장” “경기도 수원시장” “대전광역시장” → “@장”
const SIDO = Object.values(REGIONS).map((R) => R.name).concat(['광주광역시', '전라남도', '전라북도', '강원도']);
// 도 소속 시·군 조례는 시·도 없이 “수원시장” “수원시 청년”처럼 쓴다 — 단체장 앞이나 띄어 쓴 시·군 이름도 지역 이름으로 본다
const OLD_SIDO = { 강원도: '강원특별자치도', 전라북도: '전북특별자치도' };
// “건강도시”, “행정기구”, “1인가구”는 시ㆍ군ㆍ구 이름이 아니다(2026. 12. 24.)
export const NOT_SIGUNGU = '(?!(?!평택시|영도구)[가-힣]*(?:도시|택시|지구|기구|가구|도구|특구|항구|예비군)(?![가-힣]))';
export const REGION_NAMES = new RegExp(`(?:${SIDO.join('|')})(?:\\s*${NOT_SIGUNGU}[가-힣]{1,4}[시군구](?![가-힣]))?|[가-힣]{1,3}(?:시(?=장)|군(?=수)|구(?=청장))|${NOT_SIGUNGU}[가-힣]{2,3}[시군](?=\\s)`, 'g');
export const HEADS = /@?(?:도지사|시장|군수|구청장|장)(?![가-힣])|@(?:수|청장)/g;

// 시장ㆍ군수로만 남은 다른 곳 이름(“청주시장은”) — “전통시장은”ㆍ“도매시장은”과 갈리게 실제 이름만 본다
const CITIES = '수원|성남|의정부|안양|부천|광명|평택|동두천|안산|고양|과천|구리|남양주|오산|시흥|군포|의왕|하남|용인|파주|이천|안성|김포|화성|광주|양주|포천|여주|춘천|원주|강릉|동해|태백|속초|삼척|청주|충주|제천|천안|공주|보령|아산|서산|논산|계룡|당진|전주|군산|익산|정읍|남원|김제|목포|여수|순천|나주|광양|포항|경주|김천|안동|구미|영주|영천|상주|문경|경산|창원|진주|통영|사천|김해|밀양|거제|양산|제주|서귀포|서울|부산|대구|인천|대전|울산|세종';
const COUNTIES = '연천|가평|양평|홍천|횡성|영월|평창|정선|철원|화천|양구|인제|고성|양양|보은|옥천|영동|증평|진천|괴산|음성|단양|금산|부여|서천|청양|홍성|예산|태안|완주|진안|무주|장수|임실|순창|고창|부안|담양|곡성|구례|고흥|보성|화순|장흥|강진|해남|영암|무안|함평|영광|장성|완도|진도|신안|의성|청송|영양|영덕|청도|고령|성주|칠곡|예천|봉화|울진|울릉|의령|함안|창녕|남해|하동|산청|함양|거창|합천|기장|달성|군위|강화|옹진|울주';
const LOCAL_CHIEF = new RegExp(`(?<![가-힣ㆍ·])(?:(${CITIES})시장|(${COUNTIES})군수)(?=(?:은|는|이|가|에게|의|을|를)\\s)`, 'g');

/**
 * 우리 기관 것이 아닌 시ㆍ도 이름과 단체장(“서울특별시장은”, “충청북도에 거주하는”, 광역시 안의 “도지사는”).
 * 「…」 안의 이름, 기관ㆍ단체 이름의 앞부분(“충청북도교육청”), 여러 시ㆍ도를 나란히 적은 것(“대전광역시ㆍ세종특별자치시”)은 뺀다 — 협약ㆍ권역 조례의 제 글이다
 */
export function otherRegionNames(draft, home) {
  const own = home?.sidoName ?? home?.org, out = [];
  if (!own) return out;
  for (const a of draft.articles ?? []) {
    const text = String(a.text ?? '').replace(/「[^」]*」/g, '');
    const hits = new Set();
    for (const name of SIDO) {
      if (own.startsWith(name) || name === own || OLD_SIDO[name] === own) continue; // 강원특별자치도의 “강원도”는 옛 이름이지 남의 이름이 아니다
      for (const m of text.matchAll(new RegExp(`(?<![가-힣ㆍ·])${name}(장|지사)?(?:은|는|이|가|에|의|을|를)(?=\\s)`, 'g'))) if (!/[ㆍ·,]\s*$|(?:과|와|및|또는)\s*$/.test(text.slice(0, m.index))) hits.add(m[0].replace(/(?:은|는|이|가|에|의|을|를)$/, ''));
    }
    if (!/도$/.test(own) && /(?<![가-힣ㆍ·])도지사(?:는|가|의|에게)/.test(text)) hits.add('도지사');
    // “서울특별시 마을정원위원회를 둔다” — 이름 뒤에 조사 없이 기구가 이어진 것
    for (const name of SIDO) if (!own.startsWith(name) && OLD_SIDO[name] !== own) for (const m of text.matchAll(new RegExp(`(?<![가-힣ㆍ·])${name}\\s*[가-힣]{2,20}(?:위원회|협의회|심의회)(?=(?:\\([^)]*\\))?\\s*(?:를|을)\\s*(?:둔다|둘\\s*수|설치))`, 'g'))) hits.add(m[0]);
    // 시ㆍ군을 둔 도는 관할 시장ㆍ군수를 적을 수 있고, 광역시도 관할 군이 있다 — 도는 보지 않고, 광역시는 시장만
    if (!(home.level === 'sido' && /도$/.test(own))) for (const m of text.matchAll(LOCAL_CHIEF)) if (!`${home.org ?? own}`.includes(m[1] ?? m[2]) && (m[1] || home.level !== 'sido') && !/[ㆍ·,]\s*$|(?:과|와|및|또는)\s*$/.test(text.slice(0, m.index))) hits.add(m[0]);
    if (hits.size) out.push({ title: `다른 지자체의 이름이 있습니다(${[...hits].join(', ')})`, detail: `우리 기관은 ${home.org}입니다 — 다른 곳 조례에서 옮긴 글이면 고치고, 뜻이 있어 적은 것이면 그대로 두세요`, article: a.label ?? joName(a) });
  }
  return out;
}

// 금액 표기: “1,000만원” “2천만원” “1천500만원” “1억5천만원” “500000원”
const WON = /\d[\d,]*(?:\.\d+)?(?:\s*(?:억|천|백|만)\s*(?:\d[\d,]*)?)*\s*원/g;

/** 금액 글자 → 원. 천·백은 그 자리 안에서 더하고, 만·억에서 자리를 올린다 (“1천500만” = 1,500 × 1만) */
export function parseWon(s) {
  let total = 0, section = 0, num = null;
  for (const m of s.replace(/[,\s원]/g, '').matchAll(/(\d+(?:\.\d+)?)|([억만천백])/g)) {
    if (m[1]) { if (num != null) section += num; num = +m[1]; continue; }
    const u = m[2];
    if (u === '천' || u === '백') { section += (num ?? 1) * (u === '천' ? 1e3 : 1e2); num = null; continue; }
    section += num ?? 0; num = null;
    total += (section || 1) * (u === '억' ? 1e8 : 1e4);
    section = 0;
  }
  return Math.round(total + section + (num ?? 0));
}

/** 한글 숫자로 쓴 금액(“일천오백만원”·“삼백만원”·“오십만 원”)을 아라비아 숫자 금액으로 — 천·백·십·만·억이 하나라도 있어야 금액으로 봄(“사원”은 아님) */
const HAN_DIGIT = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
const hanSection = (s) => {
  let t = 0, n = null;
  for (const c of s) {
    if (HAN_DIGIT[c]) { n = HAN_DIGIT[c]; continue; }
    t += (n ?? 1) * { 천: 1000, 백: 100, 십: 10 }[c]; n = null;
  }
  return t + (n ?? 0);
};
export function hanWon(text) {
  const D = '[일이삼사오육칠팔구천백십]';
  return text.replace(new RegExp(`(?<![가-힣\\d,.])(?:(${D}+)억\\s*)?(?:(${D}+)만\\s*)?(${D}*)\\s*원`, 'g'), (m, eok, man, rest) => {
    if (!eok && !man && !/[천백십]/.test(rest)) return m;
    return `${(eok ? hanSection(eok) * 1e8 : 0) + (man ? hanSection(man) * 1e4 : 0) + hanSection(rest)}원`;
  });
}

/** 글 속 가장 큰 금액(원) */
export function maxWon(text) {
  let max = 0;
  for (const m of text.matchAll(WON)) max = Math.max(max, parseWon(m[0]));
  return max;
}

// 과태료 아닌 금액 명사 — 과태료 한도 읽기(fineWon)와 안전망(fineSafetyWon)이 함께 쓴다
const SUFFIX = String.raw`(?:\s*(?:의\s*)?(?:부과\s*)?(?:금액|총액|합계액?|부과액|한도(?:금액|액)?|상한액?|최고액?))?`;
const OTHER_NOUNS = [
  '과징금', '이행강제금', '벌금', '수수료', '이용료', '사용료', '임대료', '부담금', '분담금', '가산금', '지원액', '지원금', '지원\\s*금액',
  '보조금', '출연금', '매출액?', '위반\\s*금액', '계약\\s*금액', '거래\\s*(?:금액|가액)', '손해액', '피해\\s*금액', '보증금', '예치금',
  '재산', '(?<![가-힣])시가', '공사비', '사업비', '기금', '적립(?:금|액)?', '재원', '수입', '납부할\\s*금액', '대금', '가격', '가액',
  '소득', '자산', '체납액', '(?:손해)?배상(?:금|액)', '보상금', '포상금', '장려금', '지급\\s*(?:상한액?|한도(?:금액|액)?|총액|금액|액)',
];
// 하한·조건 — 금액 바로 뒤가 “이상·초과·부터·을 넘는”, “미만(이하)으로 감경할 수 없다”, “이하인·미만인·에 해당하는”
const LOW = new RegExp(String.raw`^\s*(?:이상|초과(?!하지|할|하여)|부터|(?:을|를)\s*(?:넘[는은]|초과(?:하는|한))|(?:미만|이하)?\s*으?로\s*(?:감경|낮추|줄이)|(?:미만|이하)\s*으?로\s*(?:정|부과|감경)?할?\s*수\s*없|(?:이하|미만|이내|이상|초과)?\s*인(?![가-힣])|(?:이하|미만|이내)?\s*에\s*해당)`);

/**
 * 과태료 안전망에서 볼 1천만원 넘는 금액 — 과태료와 무관한 금액(기금 재원·보조금·사업비·예산·보증금·매출·피해액·기금 적립)은 뺀다
 *   - 조 제목이 과태료면 조문 전체, 아니면 “과태료”가 든 문장·마디(“다.”·줄바꿈·①②, “…하며,”·“…하고,”)만
 *   - 그 안에서도 하한·조건 금액(“1억원 이하인 경우”·“1억원을 초과하는”)과
 *     바로 앞에 다른 금액 명사가 붙은 금액(“사업비 2천만원”·“보증금(2천만원)”·“연 매출 10억원”·“징수한 과태료는 연 3천만원”)은 뺀다
 */
export function fineSafetyWon(title, text) {
  const body = hanWon(text);
  const titleFine = /과태료/.test(title ?? '');
  const OTHER = new RegExp(String.raw`(?:(?:징수(?:한|된)|체납(?:된|한)?|미납(?:된|한)?)\s*과태료${SUFFIX}|과태료\s*(?:의\s*)?(?:수입|징수액|세입|적립(?:금|액)?)|(?:${OTHER_NOUNS.join('|')})${SUFFIX})`, 'g');
  const out = [];
  let from = 0;
  const cuts = [...body.matchAll(/다\.|\n|(?<=[며고])\s*,|(?=[①-⑳])/g)].map((m) => m.index + m[0].length);
  for (const to of [...cuts, body.length]) {
    const clause = body.slice(from, to), start = from;
    from = to;
    if (!titleFine && !/과태료/.test(clause)) continue;
    for (const m of clause.matchAll(WON)) {
      if (parseWon(m[0]) <= 10_000_000 || LOW.test(clause.slice(m.index + m[0].length))) continue;
      const before = body.slice(start, start + m.index);
      const other = [...before.matchAll(OTHER)].pop();
      if (other && /^\s*[(（]?\s*[은는이가의]?\s*(?:연간?|월|총|최고|최대)?\s*$/.test(before.slice(other.index + other[0].length))) continue;
      out.push(m[0].replace(/\s+/g, ''));
    }
  }
  return [...new Set(out)];
}

/**
 * 과태료 한도(원) — 조문 본문의 금액마다 “이 금액이 무엇의 금액인가”를 한 원리로 가려 과태료 쪽 금액 중 가장 큰 것.
 * 없으면 0(별표에만 금액이 있는 경우 등)
 *   0. 조 제목 “제20조(과태료)”는 빼고 본문만 본다.
 *   1. 하한·조건은 뺀다 — 금액 바로 뒤가 “이상·초과·부터·을 넘는”, “미만(이하)으로 감경할 수 없다”, “이하인·미만인·에 해당하는”
 *   2. 금액 바로 뒤가 “이하·이내·까지·미만의 (범위에서) 과태료”(“을 넘지 아니하는 범위에서 과태료”)면 앞말과 상관없이 한도
 *      — 단 “과태료 수입·징수·세입·적립·중”은 부과 한도가 아님
 *   3. 그 밖에는 금액의 주어 — 같은 문장(“다.”·줄바꿈·①② 경계) 안에서 금액 앞쪽으로 가장 가까운 금액 명사 중
 *      주격·보조사(은·는·이·가)가 붙었거나 금액 바로 앞에 붙은 것 — 를 찾는다
 *      (“위반 금액에 따라”·“소득 수준에 따라”·“과태료를”처럼 주어가 아닌 명사는 건너뜀)
 *        과태료·과태료 금액·과태료의 상한(한도·최고액·총액) → 한도 후보
 *        그 금액·금액·총액·총 부과액·합계(액)·부과액·한도·상한·최고 → 앞쪽(문장 밖도) 가장 가까운 금액 명사가 과태료면 한도 후보
 *        다른 금액 명사(과징금·이행강제금·벌금·수수료·사용료·매출액·위반금액·보증금·사업비·기금·징수한 과태료·과태료 수입 …,
 *          목록에 없는 “○○ 금액”) → 뺌
 *        주어가 없으면 뺌(“1억원 이내에서 손해를 배상하게 하고”)
 *      겹친 명사는 긴 쪽(“징수한 과태료” > “과태료”, “과징금 총액” > “총액”, “과태료 금액” > “금액”)
 *      주어는 뒤에 올 수도 있다 — “N원을 과태료로 부과한다”·“N원 이하를 부과금액으로 한다”(“X는 N원으로 한다”와 같은 뜻)
 *      주어 바로 뒤 괄호 속 금액(“과태료(1천만원 이하)는”), 정의 “…금액”이란 N원을 말한다(앞에 금액 명사가 없으면 조 제목으로 가름)
 *      늘어놓은 금액(“1차 500만원 이하, 2차 1천만원 이하, 3차 1천500만원 이하를 부과금액으로”)은 뒤 금액의 주어를 따름
 *      “N원의 범위(내)에서 … 의 과태료에·를”은 그 마디의 머리가 과태료라 한도
 *   4. 과태료 호 — “과태료”와 “다음 각 호”가 함께 있는 줄(“각 호의 구분·기준에 따라 과태료”, “각 호의 어느 하나에 해당하는 자에게
 *      과태료를 부과”) 아래 호는 줄 끝 금액(“…한 자: 300만원”, “…한 경우 400만원 이상 500만원 이하”, 덧붙인 <개정 …>은 떼고 봄)
 *      — 그 호 안 주어가 다른 금액 명사면 뺌
 */
export function fineWon(text) {
  const head = text.match(/^\s*제\d+조(?:의\d+)?\s*\([^)\n]*\)/)?.[0] ?? '';
  const body = hanWon(' '.repeat(head.length) + text.slice(head.length));
  const titleFine = /과태료/.test(head);
  const WS = WON.source;
  // 금액 명사 — [종류, 우선순위(같은 자리면 높은 쪽), 정규식]. fine: 과태료 쪽, ref: 앞 금액 명사를 가리킴, other: 다른 금액
  const NOUNS = [
    ['other', 1, String.raw`(?:징수(?:한|된)|체납(?:된|한)?|미납(?:된|한)?)\s*과태료${SUFFIX}|과태료\s*(?:의\s*)?(?:수입|징수액|세입|적립(?:금|액)?)`],
    ['other', 1, `(?:${OTHER_NOUNS.join('|')})${SUFFIX}`],
    //   목록에 없는 “○○ 금액” — 매김꼴(“따른·정한·부과할 금액”)은 아님
    ['other', 0, String.raw`(?<![가-힣])(?!그\s|총\s|부과|과태료)[가-힣]*[가-힣](?<![는른한된할던운인])\s?금액`],
    ['fine', 3, `과태료${SUFFIX}`],
    ['ref', 2, String.raw`(?:(?<![가-힣])(?:그|총)\s*)?(?:부과할?\s*)?(?:금액|총액|합계액?|부과액|한도(?:금액|액)?|상한액?|최고액?)`],
  ];
  let nouns = [];
  for (const [kind, prio, src] of NOUNS) for (const m of body.matchAll(new RegExp(src, 'g'))) nouns.push({ kind, prio, s: m.index, e: m.index + m[0].length });
  // 겹치면 긴 쪽, 같은 자리면 우선순위
  nouns = nouns.filter((a) => !nouns.some((b) => b !== a && b.s <= a.s && b.e >= a.e && (b.e - b.s > a.e - a.s || b.prio > a.prio)));
  nouns.sort((a, b) => a.e - b.e);
  // ref 명사가 가리키는 것 — 그 앞 가장 가까운 ref 아닌 금액 명사
  //   앞에 금액 명사가 없으면 조 제목(“제9조(과태료) “…조례로 정하는 금액”이란 3만원을 말한다”)
  const resolve = (n) => n.kind !== 'ref' ? n.kind : (nouns.filter((b) => b.kind !== 'ref' && b.e <= n.s).pop()?.kind ?? (titleFine ? 'fine' : 'none'));

  const TIGHT = new RegExp(String.raw`^\s*(?:(?:이하|이내|까지|미만)\s*(?:의|에서|로)?|(?:을|를)\s*(?:넘지|초과하지)\s*(?:아니하|않)는|의)?\s*(?:범위(?:에서|\s*안에서)?\s*)?(?:(?:규칙|조례)으?로\s*정하는\s*)?과태료(?!\s*(?:의\s*)?(?:수입|징수|세입|적립|중(?![가-힣])))`);
  // 문장 경계 — “다.”·줄바꿈·①②
  const starts = [0, ...[...body.matchAll(/다\.|\n/g)].map((m) => m.index + m[0].length), ...[...body.matchAll(/[①-⑳]/g)].map((m) => m.index)];
  const sentenceStart = (i) => Math.max(...starts.filter((s) => s <= i));
  // 금액의 주어 — 같은 문장 안, 주격·보조사가 붙었거나 금액 바로 앞에 붙은 가장 가까운 금액 명사
  const subjectOf = (i, from) => {
    for (let k = nouns.length - 1; k >= 0; k--) {
      const n = nouns[k];
      if (n.e > i || n.s < from) continue;
      const rest = body.slice(n.e, i);
      if (/^\s*\(?\s*$/.test(rest)) return resolve(n);
      if (/^\s*[”"’']?\s*(?:은|는|이|가|이란|란)(?![가-힣])/.test(rest)) {
        // 조건 마디의 주어는 건너뜀 — “과태료는 … 매출액이 5천만원 미만인 경우에는 100만원”의 “매출액이”는 “경우”에서 끝난다
        const kind = resolve(n);
        if (kind !== 'fine' && /(?:경우|때)\s*(?:에는|에|는)?(?![가-힣])/.test(rest)) continue;
        return kind;
      }
    }
    return 'none';
  };
  // 목적어 꼴 — “과태료를 (최고) N원 이하에서·이하로·까지·이내에서·의 범위에서 부과한다”(“과태료를 1회 500만원, 2회 1천만원 …으로 부과”)
  //   금액 앞 가장 가까운 금액 명사가 “과태료를”이고 그 사이에 금액·횟수 말고 다른 말이 없으며, 같은 문장 뒤에 “부과”가 있을 때
  const objectFine = (i, end, from) => {
    const n = nouns.filter((x) => x.e <= i && x.s >= from).pop();
    if (!n || resolve(n) !== 'fine') return false;
    const rest = body.slice(n.e, i).replace(new RegExp(WS, 'g'), '').replace(/\d+\s*(?:회|차)(?:\s*위반)?|최고|최대|금|이하|이내|까지/g, '');
    if (!/^\s*[을를][\s,]*$/.test(rest)) return false;
    return /^[^.\n]*?부과/.test(body.slice(end));
  };
  // 뒤에 오는 주어 — “N원(이하)을 X(으)로 한다·부과한다”
  const complementOf = (end) => {
    const m = body.slice(end).match(/^\s*\)?\s*(?:이하|이내|까지|미만)?\s*(?:을|를)\s*/);
    if (!m) return 'none';
    const n = nouns.find((x) => x.s === end + m[0].length);
    return n && /^\s*으?로(?![가-힣])/.test(body.slice(n.e)) ? resolve(n) : 'none';
  };
  // “N원의 범위(내)에서 … 의 과태료에·를” — 그 마디의 머리가 과태료
  const rangeFine = (after) => {
    const m = after.match(/^\s*(?:이하|이내)?\s*의?\s*범위\s*(?:내|안)?\s*에서/);
    if (!m) return false;
    const clause = after.slice(m[0].length).split(/,|다\.|\n/)[0];
    return !/하고|하며|하여|하되/.test(clause) && /(?<!(?:징수(?:한|된)|체납|미납)\s*)과태료\s*(?:를|을|에|로|가)(?![가-힣])/.test(clause);
  };

  let max = 0;
  const amounts = [...body.matchAll(new RegExp(WS, 'g'))];
  // 뒤에서부터 — 늘어놓은 금액(“…, ”)은 주어가 없으면 같은 문장 뒤 금액의 판단을 따른다
  let next = null;
  for (let k = amounts.length - 1; k >= 0; k--) {
    const m = amounts[k], end = m.index + m[0].length, after = body.slice(end), sent = sentenceStart(m.index);
    let fine = false;
    if (!LOW.test(after)) {
      const subj = subjectOf(m.index, sent);
      fine = TIGHT.test(after) || subj === 'fine' || complementOf(end) === 'fine' || rangeFine(after) || objectFine(m.index, end, sent)
        || (subj === 'none' && /^\s*(?:이하|이내|까지)?\s*,/.test(after) && next?.sent === sent && next.fine);
    }
    if (fine) max = Math.max(max, parseWon(m[0]));
    next = { fine, sent };
  }
  // 과태료 금액표 아래 호 — 줄 끝 금액
  const lines = body.split('\n');
  let off = 0;
  const lineStart = lines.map((l) => { const s = off; off += l.length + 1; return s; });
  lines.forEach((l, i) => {
    // “과태료의 부과기준은 다음과 같다.”도 그 아래 호가 과태료 금액표
    if (!/과태료/.test(l) || !/다음\s*각\s*호|(?:과태료|기준)\S*\s*다음과\s*같다/.test(l)) return;
    for (let j = i + 1; j < lines.length && /^\s*(?:\d+(?:의\d+)?\.|[가나다라마바사아자차카타파하]\.)\s/.test(lines[j]); j++) {
      // 덧붙인 <개정 …>·(신설 …)·[본조신설 …]은 떼고 줄 끝을 봄
      const line = lines[j].replace(/(?:\s*(?:<[^<>]*>|\((?:개정|신설|본조)[^()]*\)|\[[^[\]]*\]))+\s*$/, '');
      const m = line.match(new RegExp(String.raw`(${WS})\s*(?:이하|이내|까지)?\s*(?:으로\s*한다)?\.?\s*$`));
      if (m && subjectOf(lineStart[j] + m.index, lineStart[j]) !== 'other') max = Math.max(max, parseWon(m[1]));
    }
  });
  return max;
}

// 조문이 법률(시행령) 조항을 들어 과태료를 말하는가 — “「○○법」(이하 “법”이라 한다) 제50조제3항에 따른 과태료”, “법 제20조를 위반한 … 과태료”
//   이때 과태료 한도는 그 법률의 상한이다(길라잡이 279~280쪽 마. — 지방자치법 제34조제1항의 1천만원은 조례 위반 과태료의 한도)
//   「지방자치법」 제34조와 「질서위반행위규제법」은 조례 위반 과태료의 한도ㆍ절차를 정한 것이라 상한의 근거로 치지 않는다 — 적었다고 1천만원 초과가 확인으로 내려가지 않게(2026. 12. 22.)
const FINE_FRAME = /「\s*(?:지방자치법\s*」\s*(?:\([^()]*\)\s*)?제34조|질서위반행위\s*규제법\s*」\s*(?:\([^()]*\)\s*)?제\d+조)(?:의\d+)?(?:제\d+항)?/g;
export const fineByLaw = (text) => /(?:「[^」]+」\s*(?:\([^()]*\)\s*)?|(?<![가-힣])(?:법|영)\s*|같은\s*법\s*)제\d+조[^.\n]{0,60}?과태료/.test(String(text).replace(FINE_FRAME, ''));

// 형벌인 금고만 — “시 금고”, “금고의 지정”은 공금 보관 기관이다
const PENAL = /벌금|징역|금고에\s*처|이하의\s*(?:징역\s*(?:또는|이나)\s*)?금고|(?<![가-힣])구류|(?<![가-힣])과료(?![가-힣]{2})/;
// 형벌을 새로 정하는 문장 — “… 벌금에 처한다”, “구류 또는 과료에 처한다”, “벌금을 부과한다”, “벌금은 100만원으로 한다”.
//   “벌금 등을 체납한 자”, “벌금 이상의 형이 확정된 경우”, “징역형의 집행유예 기간 중”은 사유로 든 말이다(2026. 12. 22.)
const IMPOSE_PENAL = /(?:벌금|징역|금고|구류|과료)(?:형)?(?:에|으로|로)\s*처벌?(?:한다|하고|하며|하되|하여야|할\s*수)|(?:벌금|과료)(?:형)?(?:\s*[\d,천백십만억]+\s*원)?(?:\s*이하)?(?:을|를)?\s*(?:부과|병과|징수|과|물)(?:ㆍ징수)?(?:한다|하고|하며|하되|하여야|할\s*수|린다|릴\s*수)|(?:벌금|과료)(?:액)?(?:은|의\s*금액은)\s[^.\n]{0,40}?원/;
// 이미 받은 형벌ㆍ과징금을 결격ㆍ해촉 사유로 든 말(“벌금 이상의 형을 선고받고”, “벌금형을 선고받은”, “과징금을 부과받은 경우”) — 이 조례가 새로 정한 제재가 아니다
const PAST_PENAL = /(?:벌금|징역|금고)(?:형)?(?:\s*[\d,천백십만억]+\s*원)?(?:\s*(?:이상|이하))?(?:의)?\s*(?:형벌|형사처벌|형)?(?:을|를)?\s*(?:선고\s*(?:를|을)?\s*)?받(?:은|고|아|았|거나|지|을|는|게|으면|으며)/g;
// 다른 행정청이 법에 따라 벌금을 매기는 경우를 조건으로 든 말(“관계 행정청이 과태료 또는 벌금을 부과하는 경우” — 신고포상금)
const OTHERS_PENAL = /관계\s*(?:행정청|행정기관|기관)[^.\n]{0,30}?(?:벌금|징역)[^.\n]{0,12}?(?:경우|때)/g;
// 법률 조항을 들어 적은 과징금(“「식품위생법」 제82조에 따라 징수한 과징금” — 기금 재원)은 근거가 그 법률에 있다
const SURCHARGE_BY_LAW = /(?:「[^」]+」\s*(?:\([^()]*\)\s*)?|(?<![가-힣])(?:법|영)\s*|같은\s*법\s*)제\d+조[^.\n]{0,60}?(?:과징금|이행강제금)/;
// “과징금 또는 이행강제금을 체납하고 있는 자”도 사유로 든 말(2026. 12. 22.)
const PAST_SURCHARGE = /(?:과징금|이행강제금)(?:\s*(?:또는|및|ㆍ|·|,|이나|과)\s*(?:과징금|이행강제금|과태료|벌금|지방세|부담금))*(?:\s*(?:처분|등))?(?:을|를)?\s*(?:(?:부과\s*)?받(?:은|고|아|았)|체납|미납|(?:납부하지|내지)\s*(?:아니|않))/g;

// 이 조례 밖을 가리키는 조 인용 — 「법령」 제N조, 약칭(이하 “법”이라 한다) 제N조, 법·영·같은 법 시행령 제N조, “제N조부터 제M조까지”
const ART = '제\\s*\\d+\\s*조(?:의\\d+)?(?:\\s*제\\d+항)?(?:\\s*제\\d+호(?:의\\d+)?)?';
// 법 이름의 가운뎃점(“시·도”ㆍ“시‧도”ㆍ“시ㆍ도”)과 띄어쓰기 차이는 같은 이름 — 분명히 인용한 법을 “인용하지 않았습니다”라고 했다(2026. 12. 26.)
const DOTS = /[·‧∙•・･⋅ㆍ]/;
export const nameKeyOf = (s) => compact(String(s ?? '')).replace(/(?<=\d)\.(?=\d)/g, 'ㆍ').replace(new RegExp(DOTS.source, 'g'), 'ㆍ');
// 숫자 사이는 마침표로도 적는다 — 「5.18민주유공자예우 …」
export const nameReOf = (s) => { const k = [...nameKeyOf(s)]; return k.map((c, i) => (c === 'ㆍ' ? (/\d/.test(k[i - 1] ?? '') && /\d/.test(k[i + 1] ?? '') ? `(?:${DOTS.source}|\\.)` : DOTS.source) : esc(c))).join('\\s*'); };
const SAME_LAW = '같은\\s*(?:법|영|규칙)(?:\\s*시행(?:령|규칙))?\\s*';
const SAME = `(?:${SAME_LAW})?`;
// 조 없이 이어 적은 항ㆍ호(“제35조제2항 및 제3항”)도 앞 조의 것
const TAIL = '제\\d+(?:항(?:\\s*제\\d+호(?:의\\d+)?)?|호(?:의\\d+)?)';
const CHAIN = `${ART}(?:\\s*(?:및|ㆍ|·|‧|,|부터|내지|와|과|또는)\\s*${SAME}${ART})*(?:\\s*까지)?`;
const PART_OF = '(?:\\s*(?:본문|단서|전단|후단|각\\s*호(?:\\s*외의\\s*부분(?:\\s*(?:본문|단서|전단|후단))?)?)(?=\\s*(?:및|ㆍ|·|,|와|과|또는)))?'; // “제5조제1항 후단 및 제3항”
const CHAIN_TAIL = `${ART}${PART_OF}(?:\\s*(?:까지\\s*)?(?:및|ㆍ|·|‧|,|부터|내지|와|과|또는)\\s*(?:${SAME}${ART}|${TAIL})${PART_OF})*(?:\\s*까지)?`;
/**
 * 「법령」(이하 “법”이라 한다) — 약칭 → 법령명
 * “같은 법 시행령(이하 “영”이라 한다)”은 바로 앞에 적은 법의 시행령 — 「분산에너지 활성화 특별법」(이하 “법”) 제38조제2항 및 같은 법 시행령(이하 “영”) 제50조제2항
 */
export function lawAbbrs(text) {
  const out = new Map();
  let last = null;
  // 반각 낫표ㆍ뒤집힌 따옴표도 같은 것으로, 낫표 없이 쓴 “건축법(이하 "법"이라 한다)”ㆍ“법 시행령(이하 "영"이라 한다)”도 읽는다(2026. 12. 22.)
  text = String(text ?? '').replace(/(\(\s*이하\s*)이\s*[조항호장절]에서(?:는)?\s*(?=[“”"‘’'″])/g, '$1').replace(/｢/g, '「').replace(/｣/g, '」').replace(/(\(\s*이하\s*)[“”"‘’'″]([^“”"‘’'″()]{1,30})[“”"‘’'″]/g, '$1“$2”')
    .replace(/「([^「」()]+)(\(\s*이하\s*“[^”]+”\s*(?:이)?라\s*한다\s*\))\s*」/g, '「$1」$2') // 「장애인복지법(이하 “법”이라 한다)」
    .replace(/(?<![가-힣])동\s*법(?=\s*시행(?:령|규칙))/g, '같은 법')
    .replace(/(?<![가-힣」「]|같은\s*|(?:관한|위한|및|등)\s+)([가-힣]+(?:법|법률))(\s*시행(?:령|규칙))?(?=\s*\(\s*이하\s*“(?:법|영|령|규칙|시행령|시행규칙)”)/g, '「$1$2」')
    .replace(/(?<![가-힣]|같은\s*)법(\s*시행(?:령|규칙)\s*\(\s*이하)/g, '같은 법$1');
  for (const m of text.matchAll(/「\s*([^」]+?)\s*」(?:\s*\(\s*이하\s*[“"‘'”]([^”"’']+)[”"’']\s*(?:이)?라\s*한다\s*\))?|(?:같은|동)\s*법\s*(시행령|시행규칙)\s*\(\s*이하\s*[“"‘'”]([^”"’']+)[”"’']\s*(?:이)?라\s*한다\s*\)/g)) {
    if (m[1]) { last = m[1].trim(); if (m[2]) out.set(m[2].trim(), last); }
    else if (last) out.set(m[4].trim(), `${last} ${m[3]}`);
  }
  return out;
}
const OLD_ART = new RegExp(`종전(?:의)?\\s*(?:(?:규정|조례|규칙)(?:의|에\\s*따른)?\\s*)?${CHAIN_TAIL}`, 'g');
/** chain: false면 이어 적은 조(“및 제29조”)는 빼고 바로 붙은 조까지만 */
export function externalCite(abbrs, { chain = true } = {}) {
  const names = [...abbrs.keys()].map(esc);
  const word = `(?<![가-힣])(?!(?<=(?<![가-힣)」])[이본]\\s*)(?:(?:시행)?규칙|조례))(?:${[...names, '부칙', '[가-힣]*(?:(?<!(?<![예소])방)법|법률|령|영|규칙|정관|규약)', '[가-힣]+(?:규정|조례)', '(?<!\\d)[가-힣]{2,}(?:시|(?<=[북남기원치주])도|군|구)\\s(?:[가-힣ㆍ·]+\\s){1,8}(?:규정|조례|규칙)'].join('|')})(?:\\s*시행(?:령|규칙))?\\s*(?:\\(\\s*이하[^()]*\\)\\s*)?`; // 낫표 없이 “평생교육법(이하 “법”이라 한다) 제20조의2”, “수당규정 제17조의3”도(“대전광역시 주민참여예산 운영 조례 제12조”처럼 띄어 쓴 것도, “이 규정 제3조”는 이 훈령의 조, “지급 방법 제3조”의 방법은 법이 아니다)
  // “같은 법 시행령(이하 “영”이라 한다) 제50조”처럼 약칭을 정한 괄호가 사이에 와도
  return new RegExp(`(?:[「『｢][^」』｣]+[」』｣]\\s*(?:\\([^()]*\\)\\s*)?|${SAME_LAW}(?:\\([^()]*\\)\\s*)?|${word})${chain ? CHAIN_TAIL : ART}`, 'g');
}
/**
 * 문장 s가 이 법의 시행령 조항을 인용하는가 — “영 제21조의4”, 「노후계획도시 정비 및 지원에 관한 특별법 시행령」·「노후계획도시특별법 시행령」 제N조,
 * 앞서 이 법을 인용한 뒤의 “같은 법 시행령 제N조” (26차 1-1). 다른 법의 시행령 준용(「도시 및 주거환경정비법 시행령」)은 아니다.
 */
function ownDecreeCited(s, articleText, lawName, abbrs) {
  if (/(?<![가-힣])영\s*제\d+조/.test(s)) return true;
  const law = compact(lawName);
  // 제명 그대로이거나 줄인 이름(첫 글자가 같고 글자 차례가 제명 안에 그대로 있는 “○○법”)
  const same = (name) => { const c = compact(name); if (c === law || compact(abbrs.get(name.trim()) ?? '') === law) return true; let i = 0; for (const ch of law) if (ch === c[i]) i++; return c[0] === law[0] && /법$/.test(c) && i === c.length; };
  for (const [k, v] of abbrs) if (compact(v) === `${law}시행령` && new RegExp(`(?<![가-힣])${esc(k)}\\s*제\\d+조`).test(s)) return true;
  if ([...s.matchAll(/「\s*([^」]+?)\s*시행령\s*」/g)].some((m) => same(m[1]))) return true;
  const at = s.search(/(?:같은|동)\s*법\s*시행령/);
  if (at < 0) return false;
  // “같은 법”은 그 앞에서 마지막으로 인용한 법 — 앞에 없으면 이 법으로 본다
  const before = articleText.slice(0, Math.max(0, articleText.indexOf(s)) + at);
  const prev = [...before.matchAll(/「\s*([^」]+?)\s*」/g)].map((m) => m[1]).filter((n) => !/시행(?:령|규칙)$/.test(n)).pop();
  return !prev || same(prev);
}
/** 「법령」 또는 그 약칭 뒤에 인용한 조 번호(범위 “제5조부터 제12조까지”는 그 사이 조 모두) */
export function citedArticles(text, lawName, abbrs) {
  const out = new Set();
  for (const chain of citedChains(text, lawName, abbrs)) {
    const parts = [...chain.matchAll(/제(\d+)조(?:의(\d+))?|부터/g)];
    parts.forEach((p, i) => {
      if (p[0] === '부터') {
        const a = parts[i - 1], b = parts[i + 1];
        if (a?.[1] && b?.[1]) for (let k = +a[1]; k <= Math.min(+b[1], +a[1] + 2000); k++) out.add(`제${k}조`);
        return;
      }
      out.add(`제${p[1]}조${p[2] ? '의' + p[2] : ''}`);
    });
  }
  return out;
}
/** 「법령」 또는 그 약칭 바로 뒤에 이어 적은 조문 줄(“제28조제2항 및 제34조, 같은 법 제99조”) — 그 법령 몫만. 다른 법령 뒤의 조문은 들지 않는다 */
export const citedChains = (text, lawName, abbrs) => citedChainSpans(text, lawName, abbrs).map((s) => s.chain);
/** 글의 at 자리에 적은 “같은 법”이 이 법인가 — 그 앞에서 마지막으로 인용한 법(「○○법」, 또는 조문을 붙인 약칭 “법 제5조”). 앞에 인용한 법이 없으면 이 법으로 본다 */
// 앞의 인용은 글마다 한 번만 훑는다 — “같은 법”마다 앞글 전체를 다시 훑으면 2만 자에 1분이 넘게 걸렸다(2026. 12. 24.)
function lawMentions(text, abbrs) {
  const out = [];
  for (const m of text.matchAll(/「([^「」]+)」|(?<![가-힣])([가-힣]*(?:법|영))\s*제\d+조/g)) {
    if (m[2] && afterSame(text, m.index)) continue; // 앞의 “같은 법”은 새로 인용한 법이 아니다
    const name = (m[1] ?? abbrs.get(m[2]) ?? m[2]).trim().replace(/\s*시행(?:령|규칙)$/, '');
    if (/(?:법|법률)$/.test(name) && name !== '법') out.push({ end: m.index + m[0].length, name: nameKeyOf(name) });
  }
  return out;
}
// at 바로 앞이 “같은”ㆍ“동”인가
const afterSame = (text, at) => /(?:같은|(?<![가-힣])동)\s*$/.test(text.slice(Math.max(0, at - 60), at));
function sameLaw(mentions, at, lawName) {
  let lo = 0, hi = mentions.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (mentions[mid].end <= at) lo = mid + 1; else hi = mid; }
  return !lo || mentions[lo - 1].name === nameKeyOf(lawName);
}
/**
 * citedChains와 같되 글에서 그 줄이 끝난 자리(end)도 — 뒤에 이어진 “및 제3항”을 보려는 쪽(관계법령 발췌)이 쓴다.
 * 법을 볼 때 “… 및 같은 법 시행령 제13조제1항”의 시행령 조문은 그 법 몫이 아니다 — 거기서 끊는다(cut: true, 2차 검토 6).
 * 끊은 뒤 다시 이 법 몫이 이어지면(“및 같은 법 제99조”) 그 줄은 따로 한 건으로 낸다.
 */
export function citedChainSpans(text, lawName, abbrs) {
  const keys = [...abbrs].filter(([, v]) => nameKeyOf(v) === nameKeyOf(lawName)).map(([k]) => `(?<![가-힣])${esc(k)}`);
  // 「X법」 다음의 “같은 법 시행령(…)” — 시행령을 볼 때 (약칭을 정하지 않은 꼴도)
  const sub = lawName.match(/^(.+?)\s*(시행령|시행규칙)$/);
  if (sub && new RegExp(`「\\s*${nameReOf(sub[1])}\\s*」`).test(text)) keys.push(`(?:같은|동)\\s*법\\s*${sub[2]}\\s*(?:\\([^()]*\\)\\s*)?`);
  // 법을 볼 때 「X법」 제8조의2에 따른 사람이 같은 법 제8조의3제1항 … — 말이 끼어 줄이 끊긴 “같은 법”도
  if (/(?:법|법률)$/.test(lawName.trim())) keys.push('(?:같은|동)\\s*법');
  const re = new RegExp(`(?:「\\s*${nameReOf(lawName)}\\s*」\\s*(?:\\([^()]*\\)\\s*)?${keys.length ? '|' + keys.join('|') : ''})\\s*(${CHAIN})`, 'g');
  // 줄 안의 조문을 하나씩 보며 이 법 몫만 남긴다 (3차 검토 1)
  //   · “같은 법 시행령·시행규칙 제○조”는 그 시행령·시행규칙 몫 — 법(과 다른 영·규칙)을 볼 때는 거기서 끊는다
  //   · “같은 영·같은 규칙 제○조”는 법률(이름이 법·법률로 끝남)을 볼 때만 끊는다 — 「지방공무원 임용령」 제38조의16 및 같은 영 제38조의18은 그 영 그대로
  //   · 끊은 뒤 “및 같은 법 제99조”가 오면 다시 법 몫 — 「시험법」 제28조, 같은 법 시행령 제13조 및 같은 법 제99조 → 법: 제28조·제99조, 시행령: 제13조
  const isAct = /(?:법|법률)$/.test(lawName.trim());
  const item = new RegExp(`(\\s*(?:및|ㆍ|·|,|부터|와|과|또는)\\s*)?(?:같은\\s*(법|영|규칙)(?:\\s*시행(령|규칙))?\\s*)?(${ART})`, 'g');
  const owner = (word, decree, mine) => {
    if (!word) return mine;                                  // 앞 조문과 같은 법령
    if (decree) return !!sub && sub[2] === `시행${decree}` && word === '법'; // 같은 법 시행령 — 그 시행령을 볼 때만
    if (word === '법') return sub ? false : isAct ? true : mine; // 같은 법 — 시행령을 볼 때는 법 몫
    return sub ? (sub[2] === '시행령') === (word === '영') : isAct ? false : mine; // 같은 영·같은 규칙
  };
  const spans = [];
  let mentions = null;
  for (const m of text.matchAll(re)) {
    // “같은 법 (시행령) 제○조”는 바로 앞에서 인용한 법의 것 — 그 법이 이 법령(의 모법)일 때만. 약칭 “법”도 앞에 “같은”이 붙으면 마찬가지
    if ((/^(?:같은|동)\s*법/.test(m[0]) || (/^법/.test(m[0]) && afterSame(text, m.index))) && !sameLaw(mentions ??= lawMentions(text, abbrs), m.index, sub ? sub[1] : lawName)) continue;
    const base = m.index + m[0].length - m[1].length;
    let mine = true, run = null;
    const close = (cut) => { if (run) spans.push({ chain: m[1].slice(run.from, cut ? run.to : m[1].length), end: base + (cut ? run.to : m[1].length), cut }); run = null; };
    for (const it of m[1].matchAll(item)) {
      mine = owner(it[2], it[3], mine);
      const from = it.index + it[0].length - it[4].length, to = it.index + it[0].length;
      if (!mine) close(true);
      else if (run) run.to = to;
      else run = { from, to };
    }
    close(false);
  }
  return spans;
}

// 의무·제한을 받는 쪽 — 주민·사업자·이용자·단체 등(“사업자”·“위탁받은 자”처럼 “…자”), 시장·위원장 같은 기관은 빼고
const ACTOR = /(주민|시민|사업자|사용자|이용자|신청인|단체|법인|누구든지)[은는이가]/;
// “…자”(사업자·소유자) 말고도 “…인”(임대인·임차인·대리인)·“…주”(건축주·사업주)도 주민 쪽 — “임대인은 … 거부하여서는 아니 된다”를 놓치던 것(34차 2-4)
// “이용하는 사람은”, 도민ㆍ군민ㆍ구민, 수탁기관, 관리주체, 업체ㆍ기업, “소유자등”도(2026. 12. 22.)
const ACTOR_TOPIC = /^(?:[주시도군구]민|사람|단체|법인|기관|수탁(?:기관|단체|법인|업체)|[가-힣]*(?:관리주체|업체|기업)|[가-힣]*자등?|[가-힣]+인등?|[가-힣]+주)$/;
const INSTITUTION = /^(?:[가-힣]*(?:시장|군수|구청장|도지사|교육감|위원장|센터장)|시|도|군|구|지방자치단체(?:의\s*장)?|[가-힣]*위원회|부(?:시장|군수|구청장|지사)|[가-힣]*(?:국장|과장|실장|팀장|담당관|공무원)|(?:당직|비상)(?:근무)?자|인계자|조사책임자|임[용명]권자|(?:허가|인가|지정|승인|사용검사|처분|계약|발주|징수)권자|(?:계약|업무|사무|회계)?담당자|공사감독자|대변인|[가-힣]*(?:협의회|심의회))$/;
// 끝 글자만 “인ㆍ자ㆍ주”인 물건ㆍ일 — “공인은 항상 견고한 용기에 넣어 두어야 하며”, “가이드라인은”, “융자는”(2026. 12. 25.)
const NOT_PERSON = /^(?:[가-힣]*(?:공인|관인|직인)|날인|승인|확인|원인|할인|이자|[가-힣]*(?:디자인|라인|융자|투자|글자|문자|숫자))$/;
// 문장·절의 첫 “○○은·는”이 주민·단체 쪽인가 — 기관이 먼저면 기관의 의무
const actorFirst = (t) => {
  for (const { 1: w, index } of t.matchAll(/([가-힣]+)(?:은|는)\s/g)) {
    // “개발사업의 시행자 또는 인가ㆍ허가권자는” — 사업자도 함께 의무를 진다
    if (/권자$/.test(w) && /(?:시행|사업|소유|관리)자\s*(?:또는|및)\s*[가-힣ㆍ]*$/.test(t.slice(0, index))) return true;
    if (INSTITUTION.test(w)) return false;
    if (w === '인수자' && /인계|사무|직무|출납/.test(t)) return false; // 사무 인계인수의 인수자 — 사업을 넘겨받은 민간 인수자는 주민 쪽(2026. 12. 22.)
    if (w === '사람' && /위원|(?:위촉|임명|선임|채용|파견|공무원|직원)[^.]{0,15}$/.test(t.slice(0, index))) return false; // “위원으로 위촉된 사람은”, “위원, 간사와 그 밖에 위원회의 업무에 관여한 사람은” — 주민의 의무가 아니다
    if (NOT_PERSON.test(w)) return false;
    if (ACTOR_TOPIC.test(w)) return true;
  }
  return false;
};
/**
 * 그 위임이 우리 단위가 아닌 곳의 조례에 맡긴 것인지 — 시·도 조례에 시·군·구 평생학습관(평생교육법 제21조④)·읍면동 센터·교육감 소관을,
 * 시·군·구 조례에 시·도 협의회를 “반영 확인”으로 띄우지 않는다 (24차 L12)
 */
export function otherUnit(lines, refs) {
  const level = resolveHome(refs.home ?? '대전광역시').level;
  // “도시ㆍ군계획조례”의 “시ㆍ군”은 단위가 아니고, “교육감과 협의하여”는 교육청 몫이라는 말이 아니다(2026. 12. 22.)
  const t = lines.join(' ').replace(/도시[ㆍ·]군(?=[가-힣]*계획)/g, '도시').replace(/교육감(?:과|의)\s*(?:미리\s*)?(?:협의|협력|의견)/g, '');
  const sido = /시ㆍ도|특별시|광역시|특별자치시|특별자치도|도(?:의)?\s*조례/.test(t);
  const sigungu = /시ㆍ군ㆍ구|시ㆍ군|군ㆍ구|자치구|읍ㆍ면ㆍ동|읍ㆍ면|시장ㆍ군수ㆍ구청장/.test(t);
  const edu = /교육감|교육청/.test(t);
  return level === 'sido' ? (sigungu || edu) && !sido : (sido || edu) && !sigungu;
}
/** 정의 조 글 → Map(용어 → 뜻) — “1. “디지털역량”이란 … 말한다” */
function definitions(text) {
  const out = new Map();
  // 괄호 속 “(… 기기 및 소프트웨어를 말한다. 이하 같다)”에서 끊지 않게 괄호는 먼저 뺀다
  let t = String(text);
  for (let prev; prev !== t;) { prev = t; t = t.replace(/\([^()]*\)|\{[^{}]*\}/g, ''); }
  for (const m of t.matchAll(/[“"]([^”"]{2,30})[”"](?:이란|란)\s*([^\n]*?)(?:을|를)\s*말한다/g)) if (!out.has(m[1])) out.set(m[1], m[2]);
  return out;
}
/**
 * 법률 조문에서 “…은 대통령령으로 정한다”의 주어 가운데 뚜렷한 것만 — “동의자 수 산정 방법ㆍ절차 …에 필요한 사항” → “동의자 수 산정”
 * “지정 방법”“업무 범위”처럼 짧은 말은 조례가 다른 뜻으로 흔히 쓰므로 뺀다
 */
export function reservedToDecree(articles) {
  const out = [];
  for (const a of articles) {
    for (const m of a.text.matchAll(/([^.\n]*?)(?:에\s*관하여\s*)?(?:에\s*필요한\s*사항|에\s*관한\s*사항)?\s*[은는]\s*대통령령으로\s*정한다/g)) {
      const subject = m[1].replace(/^.*?[①-⑳]\s*/, '').replace(/(?:제\d+(?:조(?:의\d+)?)?(?:\s*제\d+)?[항호]?\s*(?:및|또는|ㆍ)\s*)*제\d+(?:조(?:의\d+)?)?(?:\s*제\d+)?[항호]?(?:에\s*따른|의)\s*/g, '').replace(/\s*등$/, '');
      for (const part of subject.split(/\s*(?:및|ㆍ|·|,|또는)\s*/)) {
        // “○○ 산정 방법”“○○ 기준”처럼 셈·판단의 방식만 — 기관·절차 이름(“사업시행자”“지정 제안의 절차”)은 조례가 다룰 수 있다
        if (!/(?:방법|기준)$/.test(part)) continue;
        // “이 경우”“그 구체적인” 같은 머리말은 떼고, “범위와 산정”처럼 두 말이 묶인 것, “제1항에 따라 …”“평가를 위한”처럼 말이 덜 끝난 것은 쓰지 않는다 (26차 1-3)
        const core = part.replace(/(?:방법|기준)$/, '').trim().split(/(?<=[가-힣])의\s+/).pop().trim().replace(/^이\s*경우\s*/, '').replace(/^(?:그\s*(?=구체|세부))?(?:구체적인?|세부적인?|세부)?\s*/, '');
        if (compact(core).length >= 5 && !/필요한|관하여|관한|위하여|외에|그\s*밖|등|[가-힣][과와]\s|[의과와]$|제\d+[조항호]|규정에|각\s*호|[(“"]|(?:위한|하는|대한|관련된|하기|구체적인|세부적인)$|\s그$/.test(core) && !out.some(([, x]) => x === core)) out.push([a.label, core]);
      }
    }
  }
  return out;
}

/** 두 글의 비슷한 정도(글자 둘씩 겹침, 0~1) — 띄어쓰기·가운뎃점은 무시 */
function similarity(a, b) {
  const grams = (s) => { const c = compact(s).replace(/[ㆍ·,]/g, ''); const g = new Map(); for (let i = 0; i < c.length - 1; i++) g.set(c.slice(i, i + 2), (g.get(c.slice(i, i + 2)) ?? 0) + 1); return g; };
  const A = grams(a), B = grams(b);
  let both = 0, total = 0;
  for (const [k, v] of A) { both += Math.min(v, B.get(k) ?? 0); total += v; }
  for (const v of B.values()) total += v;
  return total ? (2 * both) / total : 1;
}

// 조 이름 — 가지조는 “제5조의2”, 제목 없는 옛 꼴 조는 괄호 없이(35차 1-3)
// 호 번호 빠짐·겹침 — 항마다 1부터 다시 세므로, 1이 나오면 새로 센다(35차 1-4)
function hoDetail(nums) {
  const miss = [], dup = [];
  let prev = 0;
  for (const k of nums) {
    if (k === 1) { prev = 1; continue; }
    if (k === prev) dup.push(k);
    else if (k > prev + 1) { if (k - prev > 50) return `제${prev}호 다음이 제${k}호`; for (let j = prev + 1; j < k; j++) miss.push(j); }
    prev = k;
  }
  if (miss.length) return `제${miss.join('·')}호가 빠짐`;
  if (dup.length) return `제${dup.join('·')}호가 두 번 나옴`;
  return null;
}
const joName = (a) => `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}${a.title ? `(${a.title})` : ''}`;

// 규칙안에서 “조례 제18조제2항”, “같은 조례 제95조 및 제96조”는 모(母)조례의 조 — 이 안의 조로 세지 않는다
const PARENT_ORD = new RegExp(`(?<!(?<![가-힣])이\\s*|[가-힣])(?:같은\\s*|동\\s*)?조례\\s*${CHAIN_TAIL}`, 'g');

export async function checkEnactment(draft, refs, { verifyCitations = true, citeLookups = {} } = {}) {
  const issues = [];
  // 한 조에서 같은 곳을 두 번 가리켜도 지적은 한 번만(2026. 12. 27.)
  const add = (level, title, detail, article) => { if (!issues.some((x) => x.level === level && x.title === title && x.detail === detail && x.article === article)) issues.push({ level, title, detail, article }); };
  // 없는 조 판정은 마지막 조 번호로 — 삭제 조(“제7조 삭제”)·가지조가 있어도 번호는 그대로(35차 1-1)
  const n = Math.max(0, ...draft.articles.map((a) => a.jo));
  const deleted = new Set(draft.articles.filter((a) => a.deleted).map((a) => `${a.jo}-${a.joSub || 0}`));
  const parsed = draft.articles.map((a) => parseArticle({ text: `${joName(a)} ${a.text}` }));
  const goneUnits = new Set(parsed.flatMap((p) => p.units.filter((u) => u.deleted && u.level !== 'jo').map((u) => locKey(u.loc))));
  const all = draft.articles.map((a) => a.text).join('\n');
  const abbrs = lawAbbrs(all); // 목적 조 등에서 정한 약칭은 조례 전체에 쓴다
  const external = externalCite(abbrs);
  const byRule = /규칙(?:\s*\(?\s*안\s*\)?)?$/.test(String(draft.title ?? '').trim());

  draft.articles.forEach((a, i) => {
    if (a.deleted) return;
    const label = joName(a);
    const units = parsed[i].units;
    // 항·호 번호
    const circled = [...a.text].filter((c) => CIRCLED.includes(c)).length;
    const hangNums = units.filter((u) => u.level === 'hang').map((u) => u.loc.hang);
    const hangs = hangNums.length, maxHang = Math.max(0, ...hangNums);
    // 구조화는 번호 하나가 빠진 것(①·③)을 건너뛰고 읽으므로, 읽힌 번호가 1부터 빈틈없이 이어지는지도 본다
    // ①을 빠뜨리고 ②부터 적은 조(충북 무형유산 조례 제30조) — 항으로 읽히지 않아도 줄머리에 적힌 번호는 있는 것이다(2026. 12. 27.)
    const headHangs = hangs ? [] : [...a.text.matchAll(/(?:^|\n|다\.\s*|\d[.)>\]]?\s+)([①-⑳])\s*(?=[가-힣「“])/g)].map((m) => CIRCLED.indexOf(m[1]) + 1);
    const lostHang = headHangs.length && !headHangs.includes(1) && headHangs.every((k, i) => k === i + 2) ? headHangs : [];
    const missing = lostHang.length ? [1] : hangs ? Array.from({ length: maxHang }, (_, i) => i + 1).filter((n) => !hangNums.includes(n)) : [];
    // 원문자보다 더 많이 읽힌 것은 “ⓛ”ㆍ“➃” 같은 비슷한 글자를 항 번호로 바로 읽은 것이다(이어지지 않은 것이 아니다)
    if (circled && (circled > hangs || missing.length)) add('error', '항 번호가 이어지지 않습니다', missing.length ? `${missing.map((n) => CIRCLED[n - 1]).join('·')}${missing.length > 1 ? '가' : '이'} 빠짐 (본문의 원문자 ${circled}개)` : `①부터 차례로 ${hangs}개까지만 읽힘 (본문의 원문자 ${circled}개)`, label);
    const hoNums = a.text.split('\n').filter((l) => !/^\s*\d{4}\.\s*\d{1,2}\.\s*\d{1,2}\./.test(l)).map((l) => l.match(/^\s*(\d+)(?:의\d+)?\.(?:\s|$)/)?.[1]).filter(Boolean).map(Number);
    const hoLines = hoNums.length;
    const hos = units.filter((u) => u.level === 'ho').length;
    // 줄머리 번호보다 더 많이 읽힌 것은 줄바꿈 없이 붙은 호(“…사항7. …”)까지 읽은 것 — 차례가 끊긴 것이 아니다(실제 조례 716개 조의 오탐, 2026. 12. 23.)
    const hoRead = new Set(units.filter((u) => u.level === 'ho').map((u) => u.loc.ho));
    if (hoLines && (hoLines > hos || hoNums.some((k) => !hoRead.has(k)))) add('error', '호 번호가 이어지지 않습니다', hoDetail(hoNums) ?? `줄머리 번호 ${hoLines}개 중 ${Math.min(hos, hoLines)}개만 차례로 읽힘`, label);
    else if (hoLines) {
      // 줄바꿈 없이 붙은 호에서 번호가 빠진 것(“3. 조사4. 연구6. 그 밖의 사업”)
      const maxHo = Math.max(0, ...hoRead), lastHo = units.filter((u) => u.level === 'ho').at(-1);
      const skip = maxHo && String(lastHo?.text ?? '').match(/[가-힣)](\d{1,2})\.\s(?=[가-힣「])/);
      if (skip && lastHo.loc.ho === maxHo && +skip[1] > maxHo + 1 && +skip[1] <= maxHo + 3) add('warn', '호 번호가 이어지지 않는 것으로 보입니다', `제${maxHo}호 다음에 제${skip[1]}호가 이어 적혀 있음`, label);
    }
    // 호를 한 줄에 붙여 쓴 초안(“… 다음 각 호와 같다. 1. … 2. … 2. … 4. …”) — 줄머리 번호가 없어 위 점검이 통째로 비켜 갔다(2026. 12. 23.)
    //   한 번호씩 겹치거나 빠진 것만 본다 — 크게 뛰는 것은 글 속 숫자(“100분의 82.”)나 호가 두 묶음인 조다
    if (!hoLines) for (const part of a.text.split(/\n|(?=[①-⑳])/)) {
      const at = part.search(/각\s*호/);
      if (at < 0) continue;
      const nums = [...part.slice(at).replace(/[\[<＜〔](?=[^\]>＞〕]*\d{4}\s*\.)[^\]>＞〕]*[\]>＞〕]|〈[^〉]*〉/g, ')').replace(/\d{4}\.\s*\d{1,2}\.\s*\d{1,2}\.?/g, '').matchAll(/(?<=[.)」”\]］〕』’가-힣]\s*)(?<!(?<![가-힣])제|별표\s*|\d의)(\d{1,2})\.(?:\s*(?=[가-힣A-Za-z「“"'‘(｢『])|\s+(?=\d))/g)].map((m) => +m[1]);
      if (nums.length > 1 && nums[0] === 1 && nums.some((k, i) => k !== i + 1) && nums.every((k, i) => !i || (k >= nums[i - 1] && k <= nums[i - 1] + 2))) add('warn', '호 번호가 이어지지 않습니다', hoDetail(nums) ?? `한 줄에 적은 호 번호: ${nums.join(', ')}`, label);
    }
    // 목 번호 — 가. 나. 다. 차례(길라잡이 345쪽 4. 가. 4)). 항·호가 바뀌면 다시 “가.”부터
    // 호를 “1)”·“2)”로 씀 — 호는 “1.”, “1)”은 목을 다시 나눌 때 쓴다(길라잡이 345쪽 4. 가. 3)·5)). 목 아래가 아닌 “1)” 줄만 확인으로
    {
      const MOK = '가나다라마바사아자차카타파하';
      let prev = -1, under = null; // under: 바로 위 번호 줄의 종류(ho·mok)
      const miss = [];
      let paren = null;
      for (const l of a.text.split('\n')) {
        if (/^\s*[①-⑳]/.test(l) || /^\s*\d+(?:의\d+)?\.(?:\s|$)/.test(l)) { prev = -1; under = 'ho'; continue; }
        const mk = l.match(/^\s*([가-하])\.\s/);
        if (mk && MOK.includes(mk[1])) {
          const k = MOK.indexOf(mk[1]);
          if (k > prev + 1) for (let j = prev + 1; j < k; j++) miss.push(MOK[j]);
          prev = k; under = 'mok'; continue;
        }
        if (/^\s*\d+\)\s/.test(l) && under !== 'mok' && !paren) paren = l.trim().slice(0, 40);
      }
      if (miss.length) add('error', '목 번호가 이어지지 않습니다', `${miss.map((x) => `${x}목`).join('·')}이 빠짐`, label);
      if (paren) add('warn', '호는 “1.”, “2.”로 씁니다 — “1)”, “2)”는 목을 다시 나눌 때 씁니다(길라잡이 345쪽)', paren, label);
    }

    // 조례 안 참조: 「법령」 제N조 / 같은 법 제N조는 외부 인용이라 제외
    // (약칭 “법 제N조”·“같은 법 시행령 제N조”·“제5조부터 제12조까지”도 외부 인용)
    // “영 제24조제2항에 따라 … 같은 조 제3항”처럼 한 문장 안에서 앞서 인용한 조를 “같은 조”로 받으면 그 항은 이 조의 항이 아니다
    // (충청북도 노후계획도시 예시 제13조 — 시행령 제24조제3항을 이 조의 없는 제3항으로 읽었음)
    // “[종전 제3항에서 이동]” 같은 연혁 표시는 가리키는 말이 아니다
    const ownText = (byRule ? a.text.replace(PARENT_ORD, '') : a.text).replace(/\[(?:[^\[\]\n]*(?:에서|으로|로)\s*이동|(?:본조|종전|전문|제목|조)[^\[\]\n]*|(?:신설|개정|전부개정|일부개정)[\s\d.,ㆍ]*)[^\[\]\n]{0,20}\]/g, '').replace(/｢/g, '「').replace(/｣/g, '」').replace(ANNEX_ARTICLE, '$1').split(/(?<=다\.)/).map((s, i, all) => s.replace(/같은\s*조\s*제\d+항(?:\s*(?:및|ㆍ|·|,|와|과|또는|부터)\s*제\d+항)*/g, (m, k) => (/제\d+조/.test((/^\s*(?:이\s*경우|다만)/.test(s) ? all[i - 1] ?? '' : '') + s.slice(0, k)) ? '' : m))).join(''); // “이 경우 같은 조 제4항”은 앞 문장에서 인용한 조
    const internal = ownText.replace(external, '').replace(/「[^」]+」\s*(?:제\d+조(?:의\d+)?(?:제\d+항)?(?:제\d+호)?(?:\s*(?:및|ㆍ|,)\s*(?:같은\s*(?:법|영)\s*)?제\d+조(?:의\d+)?(?:제\d+항)?)*)?/g, '').replace(/같은\s*(?:법|영|규칙)\s*제\d+조/g, '');
    // 바깥 법령을 인용한 문장에서 뒤이어 조 번호만 적은 것 — “법 제35조에 따른 열람, 제36조에 따른 정정”의 제36조는 그 법의 조일 수 있어 오류로 단정하지 않는다
    const carried = new Set(ownText.split(/\n|(?<=다\.)/).flatMap((s) => { const ats = [s.search(external), s.search(/「[^」]+」/)].filter((x) => x >= 0), at = ats.length ? Math.min(...ats) : -1; return at < 0 ? [] : [...s.slice(at).replace(external, '').matchAll(/제(\d+)조/g)].map((m) => m[1]); }));
    for (const m of internal.matchAll(/제(\d+)조(?:의(\d+))?/g)) {
      if (+m[1] > n && carried.has(m[1])) add('warn', `제${m[1]}조가 어느 법령의 조인지 확인하세요 — 이 안에는 없는 조입니다`, `이 안은 제${n}조까지. 같은 문장 앞에 적은 법령의 조이면 그대로 두고, 이 안의 조를 가리킨 것이면 번호를 고치세요`, label);
      else if (+m[1] > n || +m[1] < 1) add('error', `없는 조(제${m[1]}조)를 가리킵니다`, `이 안은 제${n}조까지`, label);
      // 본조는 있는데 그 가지조(제2조의2)가 없음
      else if (m[2] && !draft.articles.some((x) => x.jo === +m[1] && (x.joSub || 0) === +m[2])) add(carried.has(m[1]) ? 'warn' : 'error', carried.has(m[1]) ? `${m[0]}${iGa(m[0])} 어느 법령의 조인지 확인하세요 — 이 안에는 없는 조입니다` : `없는 조(${m[0]})를 가리킵니다`, `이 안에는 ${m[0]}${iGa(m[0])} 없음`, label);
      // 삭제한 조를 가리키면 확인(36차 1-4) — “제33조부터 제44조까지”의 끝 번호는 범위라 뺀다
      else if (deleted.has(`${m[1]}-${m[2] ?? 0}`) && !/^\s*(?:부터|까지)/.test(internal.slice(m.index + m[0].length))) add('warn', `삭제한 조(${m[0]})를 가리킵니다`, '삭제된 조이니 인용을 고치거나 빼세요', label);
    }
    // 다른 조의 없는 항(“제7조제3항에 따라” — 제7조는 제2항까지)도(전반검토3 페이블 21)
    for (const m of internal.matchAll(/제(\d+)조(?:의(\d+))?제(\d+)항/g)) {
      const k = draft.articles.findIndex((x) => x.jo === +m[1] && (x.joSub || 0) === +(m[2] ?? 0) && !x.deleted);
      if (k < 0) continue;
      const hangsThere = parsed[k].units.filter((u) => u.level === 'hang').length;
      if (+m[3] > Math.max(hangsThere, 1)) add('warn', `제${m[1]}조${m[2] ? `의${m[2]}` : ''}에 없는 제${m[3]}항을 가리킵니다`, `제${m[1]}조${m[2] ? `의${m[2]}` : ''}는 ${hangsThere ? `제${hangsThere}항까지` : '항이 없음'}`, label);
    }
    // 이 안의 조ㆍ항에 없는 호(“제5조제1항제9호” — 호는 6개뿐, 2026. 12. 23.)
    for (const m of internal.matchAll(/제(\d+)조(?:의(\d+))?(?:제(\d+)항)?제(\d+)호(?!의)/g)) {
      const k = draft.articles.findIndex((x) => x.jo === +m[1] && (x.joSub || 0) === +(m[2] ?? 0) && !x.deleted);
      if (k < 0 || carried.has(m[1]) || /(?:같은|종전의?|개정\s*전의?)\s*(?:조례|규칙)\s*$/.test(internal.slice(0, m.index))) continue;
      const hosThere = parsed[k].units.filter((u) => u.level === 'ho' && (!m[3] || (u.loc.hang || 1) === +m[3])).map((u) => u.loc.ho);
      const where = `제${m[1]}조${m[2] ? `의${m[2]}` : ''}${m[3] ? `제${m[3]}항` : ''}`;
      if (hosThere.length && !hosThere.includes(+m[4]) && !new RegExp(`(?<!\\d)${m[4]}\\.`).test(draft.articles[k].text)) add('warn', `${where}에 없는 제${m[4]}호를 가리킵니다`, `${where}의 호는 제${Math.max(...hosThere)}호까지`, label);
    }
    // 같은 조 안의 없는 호(“제1항제7호” — 제1항은 5호까지) — 바깥 법령을 적은 문장은 그 법의 호일 수 있어 보지 않는다(2026. 12. 25.)
    for (const s of ownText.split(/\n|(?<=다\.)/)) {
      if (/「/.test(s) || s.search(external) >= 0 || /같은\s*(?:조|항|법|영)|준용/.test(s)) continue;
      for (const m of s.matchAll(/(?<!조|의\d{1,3})제(\d+)항제(\d+)호(?!의)/g)) {
        const have = units.filter((u) => u.level === 'ho' && u.loc.hang === +m[1]).map((u) => u.loc.ho);
        if (have.length && +m[2] > Math.max(...have) && !new RegExp(`${m[2]}\\.\\s*[가-힣「“(]`).test(a.text)) add('warn', `이 조 제${m[1]}항에 없는 제${m[2]}호를 가리킵니다`, `제${m[1]}항의 호는 제${Math.max(...have)}호까지`, label);
      }
    }
    // “② 삭제”, “2. 삭제”로 지운 항ㆍ호를 가리킴 — 번호는 있어 ‘없는 항ㆍ호’에 걸리지 않던 것(2026. 12. 27.). 범위(“제1항부터 제3항까지”)에 든 것은 뺀다
    if (goneUnits.size) for (const u of units) {
      if (u.deleted || !u.text) continue;
      // “별지 제4호서식”의 제4호는 서식 번호다
      const masked = maskExternal(u.text, external).replace(/(?:별지\s*(?:제\s*)?\d+\s*호(?:\s*의\s*\d+)?|제\s*\d+\s*호(?:\s*의\s*\d+)?(?=\s*서식))/g, (m) => ' '.repeat(m.length));
      for (const c of internalCites(masked, u.loc, { hoHere: hoUnder(units, u.loc) })) {
        const k = locKey({ ...c.loc, mok: 0 }), up = c.loc.ho ? locKey({ ...c.loc, ho: 0, hoSub: 0, mok: 0 }) : k;
        const gone = goneUnits.has(k) ? k : goneUnits.has(up) ? up : null;
        if (!gone || /^\s*(?:부터|까지)/.test(masked.slice(c.index + c.len)) || /(?:종전의?|개정\s*전의?)\s*$/.test(masked.slice(0, c.index))) continue;
        add('warn', `삭제한 ${c.loc.ho && gone === k ? '호' : '항'}(${gone})${gone.endsWith('호') ? '를' : '을'} 가리킵니다`, `${c.text} — 지운 자리이니 인용을 고치거나 빼세요`, label);
      }
    }
    // “다음 각 호와 같다”면서 호가 하나도 없음
    if (/다음\s*각\s*호/.test(a.text) && !hoLines && !hos && !/\d{1,2}\s*[.)]|별표|[가-하]\.\s/.test(a.text.replace(/\d{4}\.\s*\d{1,2}\.\s*\d{1,2}\.?/g, ''))) add('warn', '“다음 각 호”라고 했는데 호가 없습니다', '호를 적거나 문장을 고치세요', label);
    // 받침과 맞지 않는 조사 — 자주 쓰는 말만(“위원회을”, “시장는”)
    const wrong = a.text.match(/(?<![가-힣])[가-힣]{0,12}(?:위원회|조례|센터|협의회)(?:을|은|이(?=\s))(?![가-힣])|(?<![가-힣])(?:시장|군수|구청장|도지사|위원장|센터장|규칙)(?:는|를|가)(?![가-힣])/g)?.find((w) => !/(?:군수|도지사)(?:는|를|가)$/.test(w));
    if (wrong) add('warn', `조사가 맞지 않습니다(“${wrong}”)`, null, label);
    if (!byRule && /이\s*규칙(?:의|은|에서)\s/.test(a.text) && /조례(?:\s*\(?\s*안\s*\)?)?$/.test(String(draft.title ?? '').trim())) add('warn', '조례안인데 “이 규칙”이라고 적었습니다', a.text.match(/.{0,10}이\s*규칙(?:의|은|에서)\s.{0,20}/)[0], label);
    // “10명 이상 5명 이내”
    for (const m of a.text.matchAll(/(\d+)\s*명\s*이상\s*(\d+)\s*명\s*(?:이내|이하)/g)) if (+m[1] > +m[2]) add('error', '인원의 아래 한도가 위 한도보다 큽니다', m[0], label);

    // “법 제55조제2항부터 제4항까지”의 끝 항은 앞 조의 항 — 앞 조를 외부 인용으로 지운 뒤 남은 “부터 제4항”은 보지 않는다
    for (const m of internal.replace(new RegExp(CHAIN_TAIL, 'g'), '').replace(/(?<!제\d+항)부터\s*제\d+항/g, '').matchAll(/(?<!조|의\d{1,3})제(\d+)항/g)) if (+m[1] > Math.max(maxHang, 1, ...lostHang)) add('warn', `이 조에 없는 제${m[1]}항을 가리킵니다`, '다른 조의 항이면 “제N조제M항”으로 쓰세요', label);

    // 위원회를 “둔다”면서 같은 조에서 “다른 위원회가 대신한다”고 함 — 둘 것인지 갈음할 것인지 정해야 한다(38차 1-1)
    // “다만, … 대신할 수 있다”처럼 조건부·임의로 대체하는 단서는 위원회 정비 지침의 흔한 꼴이라 뺀다 — 단정(“대신한다”)일 때만(39차 1-1)
    // 단정 대체 꼴: “…위원회가 대신한다/갈음한다”, “위원회의 기능은 ○○위원회가 수행한다”, “○○위원회(의 심의)로 갈음한다”(40차 1-1)
    const REPLACE = /위원회가\s*(?:그\s*기능을\s*)?(?:대신|갈음)한다|기능은[^.]{0,60}?위원회가\s*수행한다|위원회(?:의\s*심의)?로\s*갈음한다/;
    const replaced = /위원회[^.]{0,30}?(?:를|을)\s*둔다/.test(a.text) && a.text.split(/\n|(?<=다\.)\s*/).find((s) => REPLACE.test(s) && !/^\s*(?:[①-⑳]\s*)?다만|경우(?:에는|에)/.test(s));
    if (replaced) add('warn', '위원회를 두면서 다른 위원회가 대신한다고 합니다 — 새로 둘지, 기존 위원회 심의로 갈음할지 정하세요', replaced.trim().slice(0, 120), label);

    // 위임
    // 제재 종류마다 근거가 다르다
    //   형벌(벌금·징역·금고): 법률의 위임 필수 (지방자치법 제28조제1항 단서) — 없으면 오류
    //   과징금·이행강제금: 법률에 근거 필요 — 없으면 오류
    //   과태료: 조례 위반에 대해 조례로 1천만원 이하 (제34조) — 한도를 넘으면 오류, 아니면 확인
    const quote = (re) => a.text.match(new RegExp(`.{0,30}(${re.source}).{0,20}`))[0];
    const inLaw = (re) => refs.laws.some((l) => l.provisions.some((p) => re.test(p.text)));
    if (PENAL.test(a.text)) {
      const ok = inLaw(/벌칙|벌금|징역|금고|구류|과료/);
      const own = a.text.replace(PAST_PENAL, '').replace(OTHERS_PENAL, '');
      if (!PENAL.test(own) || !(IMPOSE_PENAL.test(own) || /벌칙|벌금|징역/.test(a.title ?? ''))) add('warn', '형벌을 받은 사실을 사유로 든 문장인지 확인하세요 — 이 조례로 벌금ㆍ징역을 정하는 것이면 법률의 위임이 있어야 합니다 (지방자치법 제28조제1항)', quote(PENAL), label);
      else add(ok ? 'warn' : 'error', ok ? '형벌 조항 — 상위법 위임 범위인지 확인 (지방자치법 제28조)' : '벌금·징역 등 형벌은 법률의 위임이 있어야 합니다 (지방자치법 제28조제1항)', quote(PENAL), label);
    }
    if (/과징금|이행강제금/.test(a.text)) {
      // 기구규칙의 분장사무(“12. 과징금 부과ㆍ징수에 관한 사항”)는 맡은 일을 적은 것이지 새로 정한 제재가 아니다 — 각 호에만 나오고 부과한다는 문장이 없을 때 확인으로
      const duties = /(?:사무|업무)[^.]{0,20}(?:분장|관장|처리|담당)|분장/.test(`${a.title ?? ''} ${a.text}`)
        && a.text.split(/\n|(?=(?<![\d제])\d{1,3}\.\s)/).filter((s) => /과징금|이행강제금/.test(s)).every((s) => /^\s*(?:\d{1,3}(?:의\d+)?\.|[가-하]\.)\s/.test(s) && !/다\.?\s*$/.test(s));
      // 이 안의 다른 조에서 “법 제4조의7에 따라 부과되는” 과징금이라 정해 두었으면 법률이 매긴 것이다(대덕산업단지 공공폐수처리시설 조례 제2조, 2026. 12. 23.)
      //   다른 조의 것은 이름이 같은 과징금(“오염총량초과과징금”)일 때만 — 세입 조에 든 법률의 과징금이 새로 매기는 과징금의 근거가 되지는 않는다
      const defined = draft.articles.some((x) => String(x.text ?? '').split(/\n|(?<=다\.)|(?=(?<![\d제])\d{1,3}\.\s)/).some((s) => {
        const m = s.match(/(?:법|」|한다\))\s*제\d+조(?:의\d+)?(?:제\d+항)?에\s*따(?:라|른)[^.]*?([가-힣]*(?:과징금|이행강제금))/);
        const names = m ? [m[1], s.match(/[“"]([^”"]*(?:과징금|이행강제금))[”"]\s*이?란/)?.[1]] : [];
        return m && (x === a || names.some((n) => n && !/^(?:과징금|이행강제금)$/.test(n) && a.text.includes(n)));
      }));
      // 제목이 “이행강제금의 부과”이고 글이 “법 제80조제1항 …에 따라”로 근거를 밝힌 조(영동군 건축 조례 제37조)
      const cited = /과징금|이행강제금/.test(a.title ?? '') && /(?<![가-힣])(?:법|영)\s*제\d+조[^.\n]{0,60}에\s*따|」\s*제\d+조[^.\n]{0,60}에\s*따/.test(a.text);
      const named = duties || defined || cited || inLaw(/과징금|이행강제금/) || SURCHARGE_BY_LAW.test(a.text) || !/과징금|이행강제금/.test(a.text.replace(PAST_SURCHARGE, ''));
      // 매기는 문장이 아니면(재원ㆍ보상 사유ㆍ납부 사실로 든 말) 확인으로만(2026. 12. 22.)
      const ok = named || !(/과징금|이행강제금/.test(a.title ?? '') || /(?:과징금|이행강제금)(?:\s*처분)?(?:을|를|이|가)?\s*(?:[^.\n]{0,30}?\s)?(?:(?:부과|징수|납부|처분)(?:\s*(?:[ㆍ·,]|및|또는)\s*(?:부과|징수|납부))*(?:을|를)?\s*(?:한다|할\s*수|하여야|하고|하며|하되|된다)|(?:물|매)(?:린다|릴\s*수|긴다|길\s*수)|내야\s*한다)|(?:과징금|이행강제금)(?:의)?\s*(?:부과\s*)?(?:금액|액수|요율|부과기준)?(?:은|는)\s[^.\n]{0,60}?(?:원|퍼센트|%|비율|배)/.test(a.text));
      add(ok ? 'warn' : 'error', ok ? '과징금·이행강제금 — 상위법 근거 범위인지 확인' : '과징금·이행강제금은 법률에 근거가 있어야 합니다', quote(/과징금|이행강제금/), label);
    }
    // 제목만 과태료인 조는 벌금 문장을 빼고도 금액이 남을 때 — 벌금 조항에 과태료 확인이 붙지 않게
    const nonPenal = a.text.split(/(?<=다\.)\s*|\n/).filter((s) => !PENAL.test(s)).join(' ');
    if (/과태료/.test(a.text) || (/과태료/.test(a.title ?? '') && (!PENAL.test(a.text) || /\d[\d,]*\s*(?:천만|백만|십만|만|억)?\s*원/.test(nonPenal)))) {
      // 조 제목이 과태료면 “금액은 N원으로 한다”의 금액도 과태료로 읽는다
      const won = fineWon(`${label} ${a.text}`);
      const over = won > 10_000_000;
      // 법률이 과태료(부과기준)를 조례에 맡긴 경우 — 한도는 그 법률의 상한이고, 1천만원(지방자치법 제34조제1항)은 “조례를 위반한 행위”의 한도다
      //   (길라잡이 279~280쪽 마. — 법률 위임 과태료는 법률 상한 안에서). 조문이 법률 조항을 들어 과태료를 말할 때만 낮추고, 법률 상한을 넘으면 오류
      if (over && fineByLaw(a.text)) {
        const cap = Math.max(0, ...refs.laws.flatMap((l) => l.provisions.filter((p) => /과태료/.test(p.text)).map((p) => fineWon(p.text))));
        if (cap && won > cap) add('error', `법률이 정한 과태료 상한(${(cap / 10_000).toLocaleString()}만원)을 넘습니다`, quote(/과태료/), label);
        else add('warn', `과태료 — 법률이 위임한 과태료면 그 법률의 상한 안인지 확인 (1천만원 한도(지방자치법 제34조)는 조례 위반 과태료에만 적용)${cap ? '' : ' — 근거 법률 조항을 받지 못해 상한을 견주지 못함'}`, quote(/과태료/), label);
      } else {
      // 안전망 — 한도를 못 읽었거나(0) 1천만원 이하로 읽었는데 과태료 쪽 금액 중 1천만원을 넘는 것이 있으면 놓치지 않게 확인을 띄운다
      //   (과태료와 무관한 금액 — 기금 재원·보조금·사업비·예산·보증금·매출·피해액 등은 보지 않음)
      const big = over ? [] : fineSafetyWon(a.title, a.text);
      const where = /과태료/.test(a.text) ? quote(/과태료/) : a.text.slice(0, 60);
      if (big.length) add('warn', `과태료 한도를 확실히 읽지 못했습니다 — 조문에 1천만원을 넘는 금액(${big.join('·')})이 있어 지방자치법 제34조 한도를 확인하세요`, where, label);
      else add(over ? 'error' : 'warn', over ? '조례로 정하는 과태료는 1천만원 이하여야 합니다 (지방자치법 제34조제1항)' : '과태료 — 조례 위반 행위에 1천만원 이하인지, 다른 법률이 따로 정한 과태료와 겹치지 않는지 확인 (지방자치법 제34조)', where, label);
      }
    }
    // 주민 등의 의무·권리 제한 — 문장마다
    //   의무(“하여야 한다”·“갖추어야 한다”·“하여서는 아니 된다”)는 그 문장의 주어(첫 “○○은·는”)가 주민·사업자 등일 때만
    //     (“시장은 … 시민이 … 이용할 수 있도록 … 마련하여야 한다”는 시장의 의무 — 문장 어딘가의 “시민이”로 걸지 않는다)
    //   금지·제한(“금지한다”·“제한할 수 있다”)은 주어가 시장이어도 주민의 권리를 줄이므로 주민 등이 나오면
    const duty = a.text.split(/(?<=다\.)\s*|\n/).find((sen) => {
      const body = sen.replace(/^\s*(?:[①-⑳]|\d+(?:의\d+)?\.|[가-하]\.)\s*/, '');
      // 이용·출입·사용을 막는 말은 주민이라는 낱말이 없어도 주민의 권리를 줄인다(“1년 동안 이용을 제한할 수 있다”, 전반검토3 페이블 23 — 우리 판단, 확인으로만)
      if (/(?:이용|출입|사용|입장)(?:을|를)?\s*(?:[가-힣]+\s*)?(?:제한|금지|정지)(?:할\s*수\s*있다|한다|하여야\s*한다)/.test(body)) return true;
      if (/금지한다|제한(?:할\s*수\s*있다|한다|하여야\s*한다)/.test(body)) return ACTOR.test(body) || /(?:자|업체|기업|사람|단체|법인)(?:등)?(?:에\s*대하여|에\s*대해|에게)\s/.test(body);
      // 장소에서의 금지 — “금연구역에서는 흡연할 수 없다”
      if (/(?:구역|장소|시설|공원|정원|광장|도로|하천)(?:\s*[안내])?에서는?\s[^.]{0,60}?수\s*없다/.test(body)) return true;
      // 처분 명령 — “…한 자에게 원상복구를 명할 수 있다”는 주어가 시장이어도 주민 등에게 의무를 지운다
      //   (지방자치법 제28조제1항 단서, 길라잡이 49쪽 — 명령을 의무 부과로 보는 것은 우리 판단, 확인으로만)
      if (/(?<![가-힣])명(?:령)?(?:할\s*수\s*있다|하여야\s*한다|한다)/.test(body) && [...body.matchAll(/([가-힣]+)에게/g)].some(([, w]) => !INSTITUTION.test(w) && !/공무원|직원|소속|기관장|부서/.test(w))) return true;
      // 금지는 “하여서는 아니 된다”뿐 아니라 알기 쉬운 문체 “버려서는 안 된다”도 같은 뜻(우리 판단)
      // “주차장 출입구의 설치를 하여서는 아니 되며, 허가권자는 …” — 앞 절에 주어가 없는 금지는 주민에게 하는 말이다
      if (/^(?:(?!(?:은|는)\s)[^.])*서는\s*(?:아니|안)\s*되며/.test(body)) return true;
      if (/(?:것|행위|경우|말)(?:을|를)\s*말한다\.?\s*$/.test(body)) return false; // 뜻풀이 — “…차별을 해서는 안된다는 것을 말한다”
      // “소유자는 정당한 사유 없이 거부하거나 방해할 수 없다”도 금지다
      if (!/서는\s*(?:아니|안)\s*된다|[가-힣]야\s*한다/.test(body)) return /(?:거부|방해|양도|전대|대여|설치|사용|반입|출입)할\s*수\s*없다/.test(body) && actorFirst(body);
      // “○○은·는”을 앞에서부터 — 기관(시장·위원회 …)이 먼저면 기관의 의무, 주민·단체·“…자”가 먼저면 그쪽 의무
      //   (“설치ㆍ운영하는 사업자는”의 “운영하는”, “위탁받은 기관 또는 단체는”의 “위탁받은”처럼 꾸미는 말은 어느 쪽도 아니라 건너뛴다)
      // “시장은 누구든지 … 이용할 수 있도록 노력하여야 하며”의 누구든지는 의무를 지는 쪽이 아니다
      if (/누구든지/.test(body) && !/(?:시장|군수|구청장|도지사)(?:은|는)\s[^.]{0,40}?누구든지[^.]*?도록/.test(body)) return true;
      // “보조금을 지원받은 자가 … 반환하여야 한다” — 주격 “가”. 다른 주어(은ㆍ는)가 없을 때만
      //   조건ㆍ꾸밈절의 “…자가 사망한 경우”, “고령자가 … 하도록”은 아니다 — 돌려주고 내는 일은 조건이 끼어도 그 사람 몫이다
      const byGa = body.match(/^(?:제\d+조(?:의\d+)?\([^)]*\)\s*)?(?:(?!은\s|는\s)[^.]){0,40}?(?:받은|하는|한|된|려는)\s*자가\s([^.]*)야\s*한다/)?.[1];
      if (byGa !== undefined && !/(?:장|수|사|회|시|도|군|구|기관|센터|자|인|주|단체|법인|사람|\))(?:은|는)\s/.test(body) && (/(?:반환|납부|변상|배상)하여$/.test(byGa) || !/경우|때|도록|려면|\d+\s*명|포함/.test(byGa))) return true;
      // “당사자는 기피 신청을 할 수 있고, 위원회는 의결로 결정하여야 한다” — 의무를 진 절의 주어로 본다(2026. 12. 22.)
      const rest = body.match(/^(?:(?!야\s*한다|서는\s*(?:아니|안)\s*된다)[^.])*?수\s*있(?:고|으며|으나|지만),?\s+(.+)$/s)?.[1];
      const lead = rest?.match(/([가-힣]+)(?:은|는)\s/)?.[1];
      if (!(lead && INSTITUTION.test(lead)) && actorFirst(body)) return true;
      // 앞 절의 주어가 시장이어도 뒤 절이 주민의 의무일 수 있다 — “시장은 …하여야 하며, 사업자는 …에 협조하여야 한다”(새 눈 4회 3)
      return body.split(/(?<=[가-힣][며고]),?\s+(?!있)/).slice(1).some((c) => /서는\s*(?:아니|안)\s*된다|[가-힣]야\s*한다/.test(c) && actorFirst(c));
    });
    if (duty) add('warn', '주민 등에게 의무를 지우거나 권리를 제한하는 문장 — 법률 위임 여부 확인 (지방자치법 제28조)', duty.trim().slice(-80), label);
    // 오기
    const typo = a.text.match(/.{0,10}대통령으로\s*정(?:하|한|함).{0,6}/);
    if (typo) add('warn', '“대통령령으로”의 오기로 보입니다', typo[0], label);
  });
  if (!/목적/.test(draft.articles[0]?.title ?? '')) add('warn', '제1조가 목적 조항이 아닙니다', draft.articles[0]?.title, '제1조');
  // 조 번호 — 제1조부터 빠짐·겹침 없이(가지조 “제5조의2”는 본조 뒤에 붙으므로 빈칸으로 세지 않는다, 34차 2-2)
  {
    const mains = draft.articles.map((a) => a.jo);
    const seen = new Set(), dup = new Set();
    for (const a of draft.articles) { const k = `${a.jo}-${a.joSub || 0}`; if (seen.has(k)) dup.add(`제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}`); seen.add(k); }
    const gap = []; // 빈 번호 — 길게 비면 “제2조~제99조”로 줄인다(번호를 하나씩 세면 큰 번호에서 멈춘다)
    let last = 0;
    for (const j of [...new Set(mains)].sort((x, y) => x - y)) { if (j - last > 4) gap.push(`제${last + 1}조~제${j - 1}조`); else for (let k = last + 1; k < j; k++) gap.push(`제${k}조`); last = j; }
    if (gap.length) add('error', '조 번호가 이어지지 않습니다', `${gap.length > 20 ? `${gap.slice(0, 20).join('·')} 등` : gap.join('·')}가 없음`, null);
    const back = draft.articles.find((a, i) => { const p = draft.articles[i - 1]; return p && (a.jo < p.jo || (a.jo === p.jo && (a.joSub || 0) < (p.joSub || 0))); });
    if (back) add('error', '조 번호 차례가 맞지 않습니다', `${joName(back)}가 더 큰 번호의 조 뒤에 있음`, joName(back));
    const subs = draft.articles.filter((a) => a.joSub > 2 && !draft.articles.some((x) => x.jo === a.jo && x.joSub === a.joSub - 1));
    if (subs.length) add('warn', '가지조 번호가 이어지지 않습니다', subs.map((a) => `제${a.jo}조의${a.joSub} 앞에 제${a.jo}조의${a.joSub - 1}${iGa(a.joSub - 1)} 없음`).slice(0, 10).join(', '), null);
    if (dup.size) add('error', '같은 조 번호가 두 번 나옵니다', [...dup].join('·'), null);
    // 올린 초안의 제목 없는 옛 꼴 조(37차 1-1)
    const untitled = draft.source === 'file' ? draft.articles.filter((a) => !a.deleted && !a.title) : [];
    if (untitled.length) add('warn', '조 제목이 없습니다', `${untitled.map((a) => `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}`).join('·')} — 입안 기준상 조마다 제목을 붙이세요`, null);
  }
  // 부칙 — 시행일 문장이 없으면 언제 시행하는지 알 수 없다. 이미 지난 날짜도 확인(34차 2-3)
  // (부칙 목록을 받은 때만 — 제정안·초안 검사는 늘 넘긴다. 조문만 넘긴 점검은 부칙을 보지 않는다)
  if (Array.isArray(draft.addenda)) {
    const text = draft.addenda.join('\n');
    // “…시행하되, …”·“… 부터 시행” 꼴도 시행일이 있는 것(35차 1-2)
    if (!/시행(?:한다|하되|합니다)|부터\s*시행/.test(text)) add('error', '시행일이 없습니다', '“이 조례는 공포한 날부터 시행한다.”처럼 시행일을 정하세요', '부칙');
    // “2026. 1. 1.부터”도, 단서에 적은 조별 시행일도 모두 본다
    for (const d of text.matchAll(/(\d{4})(?:년\s*|\.\s*)(\d{1,2})(?:월\s*|\.\s*)(\d{1,2})(?:일|\.)\s*(?:부터\s*|에\s*)?시행/g)) {
      const iso = `${d[1]}-${d[2].padStart(2, '0')}-${d[3].padStart(2, '0')}`, t = new Date(`${iso}T00:00:00Z`);
      if (Number.isNaN(+t) || t.toISOString().slice(0, 10) !== iso) add('error', '시행일이 달력에 없는 날짜입니다', d[0], '부칙');
      else if (iso < kstToday()) add('warn', '시행일이 이미 지났습니다', d[0], '부칙');
    }
  }
  // 시행일이 서로 다름 — “이 조례는 공포한 날부터 시행한다.”와 “이 조례는 2027년 7월 1일부터 시행한다.”가 함께 있는 것. 조별 시행일(“다만, 제5조는 …”)은 뺀다(2026. 12. 26.)
  if (Array.isArray(draft.addenda)) {
    const days = new Set();
    for (const [i, l] of draft.addenda.flatMap((x) => String(x).split('\n')).entries()) {
      if (i && /^\s*부\s*칙\s*[<〈＜(\[]/.test(l)) break; // 종전 부칙이 이어 붙은 안
      for (const m of l.matchAll(/(?:^|[\s)①-⑳.])이\s*(?:조례|규칙)(?:안)?는\s*([^.]*(?:\d+\s*\.[^.]*)*?)(?:부터|에)\s*시행(?:한다|하되)/g)) days.add(m[1].replace(/\s/g, ''));
    }
    if (days.size > 1) add('warn', '시행일이 서로 다릅니다', `${[...days].join(' / ')} — 하나로 맞추고, 조마다 다르면 “다만, 제○조는 …부터 시행한다.”로 적으세요`, '부칙');
  }
  // “전항”ㆍ“전조”가 가리킬 앞 항ㆍ조가 없음 — 옮겨 적거나 항을 지우며 남은 것(2026. 12. 26.)
  draft.articles.forEach((a, i) => {
    if (a.deleted) return;
    const t = String(a.text ?? '').replace(/「[^」]*」/g, (x) => ' '.repeat(x.length));
    for (const m of t.matchAll(/(?<![가-힣])(전항|전조)(?=의|에|과|을|에서|제|\s)/g)) {
      const before = (t.slice(0, m.index).match(/[①-⑳]/g) ?? []).length;
      if (m[1] === '전항' ? before < 2 : !draft.articles.slice(0, i).some((x) => !x.deleted)) { add('warn', `“${m[1]}”이 가리킬 앞 ${m[1] === '전항' ? '항' : '조'}이 없습니다 — 가리키려던 번호로 고치세요`.replace('전조”이', '전조”가').replace('앞 조이', '앞 조가'), t.slice(Math.max(0, m.index - 15), m.index + 25).trim(), joName(a)); return; }
    }
  });
  // 같은 조 제목이 둘 이상 — 장ㆍ절로 나눈 안은 장마다 같은 제목(“구성”ㆍ“설치”)을 쓰므로 참고로만(2026. 12. 26.)
  {
    const same = new Map();
    for (const a of draft.articles) if (!a.deleted && compact(a.title ?? '')) { const k = compact(a.title); same.set(k, [...(same.get(k) ?? []), joName(a).replace(/\(.*$/, '')]); }
    if (!draft.chapters?.length) for (const [k, l] of same) if (new Set(l).size > 1) add('info', `조 제목이 같은 조가 있습니다(${l.join(', ')})`, `“${draft.articles.find((a) => compact(a.title ?? '') === k).title}” — 내용을 알 수 있게 제목을 나누세요`, l[1]);
  }
  // 본문이 가리킨 별표가 올린 파일에 없음 — 「법령」ㆍ법ㆍ영의 별표는 이 안의 것이 아니다(2026. 12. 26.)
  if (draft.source === 'file' && Array.isArray(draft.annexes)) {
    const have = new Set(draft.annexes.map((x) => compact(x.label ?? '').match(/별표(\d*(?:의\d+)?)/)?.[1] ?? '')), miss = new Map();
    for (const a of draft.articles) for (const m of String(a.text ?? '').matchAll(/별표\s*(\d+(?:의\s*\d+)?)?/g)) {
      const no = compact(m[1] ?? '');
      if (/(?:」|법|영|시행령|시행규칙|규칙|조례|기준|규정)(?:\([^)]*\))?\s*(?:(?:제\d+조(?:의\d+)?|제\d+항|제\d+호)\s*)*(?:및\s*)?(?:관련\s*)?\[?$/.test(a.text.slice(0, m.index))) continue;
      if (!have.has(no) && !(no === '' && have.has('1')) && !(no === '1' && have.has(''))) miss.set(`별표${no ? ` ${no}` : ''}`, joName(a));
    }
    if (miss.size) add(have.size ? 'warn' : 'info', `올린 파일에 없는 별표를 가리킵니다(${[...miss.keys()].sort((x, y) => x.localeCompare(y, 'ko', { numeric: true })).join(', ')})`, '별표를 함께 붙였는지, 번호가 맞는지 확인하세요', [...miss.values()][0]);
  }
  // 부칙 조 번호 겹침ㆍ건너뜀(“제1조(시행일)” 둘). 다른 자치법규를 고치는 글(“제9조를 다음과 같이 한다.” 뒤)과 종전 부칙이 함께 붙은 안은 세지 않는다
  if (Array.isArray(draft.addenda)) {
    const nos = [];
    let quoted = false;
    for (const l of draft.addenda.flatMap((x) => String(x).split('\n'))) {
      if (/^\s*부\s*칙\s*[<〈＜(\[]/.test(l) && nos.length) break; // 종전 부칙이 이어 붙은 안 — 첫 부칙만 본다
      const m = l.match(/^\s*제(\d+)조\s*\([^)]*\)(?!(?:은|는|이|가|을|를|의|에|부터|까지|제\d)(?![가-힣]))/);
      // 고치는 글 안의 조는 남의 조문이다 — 바로 다음 부칙 조 번호가 나올 때까지 건너뛴다
      if (m && (!quoted || +m[1] === nos.at(-1) + 1)) { nos.push(+m[1]); quoted = false; }
      if (/다음과\s*같이\s*(?:한다|신설한다|개정한다|고친다)/.test(l)) quoted = true;
    }
    if (nos.length > 1 && nos[0] === 1 && nos.some((k, i) => k !== i + 1)) add('warn', '부칙의 조 번호가 이어지지 않습니다', `부칙 조 번호: ${nos.map((k) => `제${k}조`).join(', ')}`, '부칙');
  }
  // 다른 시ㆍ도의 이름ㆍ단체장 — 남의 조례를 옮겨 적고 덜 고친 것(2026. 12. 23.)
  if (refs.home) for (const x of otherRegionNames(draft, resolveHome(refs.home))) add('warn', x.title, x.detail, x.article);
  // 규칙안(“… 조례 시행규칙”·“… 규칙”)은 다시 하위 시행규칙을 두지 않는다 — 안내를 내지 않는다(전반검토3 안티그래비티 21, 지방자치법 제29조: 규칙은 단체장이 정함)
  if (!/규칙$/.test(String(draft.title ?? '').trim()) && !draft.articles.some((a) => /규칙으로\s*정한다/.test(a.text))) add('info', '시행규칙 위임 조항이 없습니다', '세부 사항을 규칙으로 정할 필요가 있으면 마지막에 “시행규칙” 조를 두세요');
  // 과 이름을 적은 장(“교학과장”) — 조직개편으로 과 이름이 바뀌면 함께 고쳐야 한다. 참고로만(우리 판단, src/ordinance/dept-name.js)
  for (const x of draftDeptNotes(draft)) add('info', x.title, x.detail, x.article);
  // “원장이 따로 정한다”처럼 장에게 맡기는 문장 — 그 내용은 훈령ㆍ예규로 발령해야 한다. 참고로만(법제처 「행정규칙 입안ㆍ심사기준」, src/ordinance/delegate-head.js)
  for (const x of draftDelegateNotes(draft)) add('info', x.title, x.detail, x.article);

  // 부칙이 없는 조를 가리킴 — “제2조(유효기간) 제9조의 규정은 …” (다섯 조뿐인 안, 전반검토3 안티그래비티 8)
  //   근거: 법제처 「자치법규 입안 길라잡이」 부칙 작성 — 부칙의 유효기간·적용례·경과조치는 본칙 조를 가리킨다
  //   「법령」 제N조·같은 법 제N조·약칭 인용·“부칙 제N조”는 이 안 본칙이 아니라 뺀다
  //   다른 자치법규를 고치는 부칙(“… 조례 일부를 다음과 같이 개정한다. 제5조 중 …”)의 조는 그 조례의 조일 수 있어 확인으로 낮춘다(놓침 금지)
  if (Array.isArray(draft.addenda) && draft.addenda.length) {
    const parts = draft.addenda.join('\n').split(/\n(?=\s*제\d+조(?:의\d+)?\s*\()/);
    const seen = new Set();
    for (const part of parts) {
      const body = part.replace(/^\s*제\d+조(?:의\d+)?\s*\([^)\n]*\)\s*/, '');
      const otherAmend = /개정한다|다음과\s*같이/.test(body);
      // “종전의 제15조”(전부개정 부칙)는 고치기 전 조례의 조다
      const own = body.replace(OLD_ART, '').replace(external, '')
        .replace(/「[^」]+」\s*(?:제\d+조(?:의\d+)?(?:제\d+항)?(?:제\d+호)?(?:\s*(?:및|ㆍ|,)\s*제\d+조(?:의\d+)?(?:제\d+항)?)*)?/g, '')
        .replace(/같은\s*(?:법|영|규칙|조례)\s*제\d+조/g, '')
        .replace(/부칙\s*제\d+조(?:의\d+)?/g, '');
      for (const m of own.matchAll(/제(\d+)조(?:의(\d+))?/g)) {
        if ((+m[1] <= n && +m[1] >= 1) || seen.has(m[0])) continue;
        seen.add(m[0]);
        add(otherAmend ? 'warn' : 'error', `부칙이 없는 조(${m[0]})를 가리킵니다${otherAmend ? ' — 다른 자치법규를 고치는 부칙이면 그 조례의 조인지 확인' : ''}`, `이 안은 제${n}조까지 — ${part.trim().slice(0, 80)}`, '부칙');
      }
    }
  }

  // 같은 약칭을 두 번 정의 — 약칭은 처음 나오는 곳에서 한 번만 정한다(법제처 「자치법규 입안 길라잡이」 용어의 약칭, 전반검토3 안티그래비티 8)
  {
    const firstDef = new Map();
    for (const a of draft.articles) {
      if (a.deleted) continue;
      for (const m of String(a.text ?? '').matchAll(/\(\s*이하\s*[“"‘']([^”"’']+)[”"’']\s*(?:이)?라\s*한다\s*\)/g)) {
        const term = m[1].trim();
        if (!firstDef.has(term)) { firstDef.set(term, joName(a)); continue; }
        add('warn', `약칭 “${term}”${eulReul(term)} 두 번 정의합니다 — 처음 정의한 ${firstDef.get(term)}에서만 정하고 여기서는 “${term}”만 쓰세요`, a.text.slice(Math.max(0, m.index - 30), m.index + m[0].length), joName(a));
      }
    }
  }

  // (현행 조례에도 흔한 문장 다듬기라 참고로)
  // 약칭을 정하기 전에 씀 — 제3조에서 “지원위원회(이하 “위원회”라 한다)”로 정했는데 제2조에서 이미 “위원회는”이라고 적은 것(2026. 12. 26.)
  {
    const live = draft.articles.filter((a) => !a.deleted), done = new Set();
    const plain = (t) => String(t ?? '').replace(/「[^」]*」|“[^”]*”|\([^()]*\)/g, (x) => ' '.repeat(x.length));
    live.forEach((a, i) => {
      for (const m of String(a.text ?? '').matchAll(/\(\s*이하\s*(?:이\s*조례에서\s*)?[“"‘']([가-힣]{2,12})[”"’']\s*(?:이)?라\s*한다\s*\)/g)) {
        const term = m[1];
        if (done.has(term)) continue;
        done.add(term);
        // 기관ㆍ위원회ㆍ계획 이름만 — “공무원”ㆍ“사업”ㆍ“당사자”는 약칭으로 정하기 전에도 보통말로 쓴다. 전통시장 조례의 “시장”은 장터다
        if (!/^(?:시장|도지사|군수|구청장)$|(?:위원회|협의회|심의회|센터|계획)$/.test(term) || (term === '시장' && /시장|상점가/.test(draft.title ?? ''))) continue;
        const use = new RegExp(`(?:^|[\\s)①-⑳])${term}(?:은|는|이|가|을|를|의|에게|에)(?=\\s)`);
        const at = [...live.slice(0, i).filter((x) => !/목적|정의/.test(x.title ?? '')), { ...a, text: a.text.slice(0, m.index) }].find((x) => use.test(plain(x.text)));
        if (at) add('info', `약칭 “${term}”${eulReul(term)} 정하기 전에 썼습니다 — 처음 쓰는 곳에서 정하세요`, `${joName(a)}에서 정함`, joName(at));
      }
    });
  }

  // 약칭을 정하지 않고 줄여 씀 — “마을정원심의위원회를 둔다”만 적고 뒤에서 “위원회는”이라 한 것. 위촉 위원을 두면서 임기를 적지 않은 것도(2026. 12. 26.)
  //   현행 조례에도 흔해 참고로. 분과ㆍ실무ㆍ특별위원회처럼 딸린 위원회의 이름은 약칭 대상으로 보지 않는다
  {
    const live = draft.articles.filter((a) => !a.deleted);
    const bodyOf = (a) => String(a.text ?? '').replace(/「[^」]*」/g, ' ').replace(/^\s*제\d+조(?:의\d+)?\s*\([^)]*\)/, '');
    const plain = live.map(bodyOf).join('\n');
    for (const w of ['위원회', '협의회', '심의회', '협의체', '센터']) {
      if (new RegExp(`[“"‘'”″]\\s*${w}\\s*[”"’'“″]`).test(all)) continue;
      const full = [...plain.matchAll(new RegExp(`([가-힣]{2,}${w})\\s*(?:를|을)\\s*(?:둔다|둘\\s*수|설치)`, 'g'))].map((m) => m[1]).filter((x) => !/^(?:분과|실무|특별|소|전문|상임|운영분과)/.test(x));
      const at = new Set(full).size === 1 && live.find((a) => new RegExp(`(?:^|[\\s)①-⑳])${w}(?:은|는|의|에|를|을)\\s`).test(bodyOf(a)));
      if (at) add('info', `약칭을 정하지 않고 “${w}”라고 줄여 썼습니다 — 「${full[0]}」를 처음 쓰는 곳에 (이하 “${w}”라 한다)를 붙이세요`.replace(/[「」]/g, (c) => (c === '「' ? '“' : '”')), null, joName(at));
    }
    // 안건이 있을 때만 여는 비상설 위원회, 다른 조례를 따르게 한 위원회는 임기를 적지 않는다
    const seat = live.find((a) => /위원/.test(a.text) && /위촉(?:한다|하거나|하는|하며|하고|하되)/.test(a.text) && /위원회|협의회|심의회/.test(a.text));
    if (seat && /(?:위원회|협의회|심의회)(?:\([^)]*\))?\s*를\s*(?:둔다|둘\s*수|설치)/.test(plain) && !/임기/.test(all)
      && !/비상설|안건(?:이|을)?\s*(?:있|발생|심의)|그때마다|때마다|(?:심의|심사|의결|활동)[^.]{0,20}(?:끝|종료|종결|완료)|해산|해촉된\s*것으로/.test(all) && !/위원회[^」]{0,30}조례」[^.]{0,20}(?:따른다|준용)/.test(all))
      add('info', '위촉 위원의 임기가 없습니다 — 임기와 연임 횟수, 보궐위원의 임기를 정하세요', '안건이 있을 때만 여는 위원회면 그렇게 적고, 임기를 상위법이 정했으면 그대로 두세요', joName(seat));
  }

  // 위원 수ㆍ임기ㆍ정족수가 조마다 다름 — 위원회를 하나만 두는 안에서만 맞댄다(둘 이상이면 서로 다른 것이 당연하다, 2026. 12. 26.)
  {
    const sents = draft.articles.filter((a) => !a.deleted).flatMap((a) => String(a.text ?? '').split(/\n|(?<=다\.)\s*/).map((s) => ({ s, at: joName(a) })));
    const size = [], term = [], quorum = [];
    const bodies = new Set(draft.articles.flatMap((a) => [...String(a.title ?? '').replace(/\s/g, '').matchAll(/[가-힣]*?(?:위원회|협의회|심의회|협의체|자문단|추진단)/g)].map((m) => m[0])));
    for (const { s, at } of sents) {
      for (const m of s.matchAll(/([가-힣]*(?:위원회|협의회|심의회|협의체|자문단|추진단))(?:를|을)\s*(?:둔다|둘\s*수|설치)/g)) bodies.add(m[1]);
      const n = s.match(/([가-힣]*(?:위원회|협의회|심의회|협의체|자문단|추진단))(?:은|는|의\s*위원은)\s[^.]{0,20}?위원장[^.]{0,40}?포함(?:하여|한)\s*(?:\d+\s*명\s*이상\s*)?(\d+)\s*명\s*(?:이내|이하)/);
      if (n) { size.push({ v: `${n[2]}명`, at }); bodies.add(n[1]); }
      const t = s.match(/((?:위촉|민간|당연)?(?:직|된)?\s*위원)(?:의)?\s*임기는\s*(\d+)\s*년/);
      if (t && !/보궐|전임/.test(s.slice(0, t.index))) term.push({ k: compact(t[1]), v: `${t[2]}년`, at });
      const q = s.match(/재적\s*위원\s*(과반수|\d+분의\s*\d+\s*이상|전원)의?\s*출석으로\s*개의/);
      if (q && !/해임|해촉|제명|개정/.test(s)) quorum.push({ v: compact(q[1]), at });
    }
    const names = new Set([...bodies].map((b) => b.replace(/^.*(?=위원회|협의회|심의회|협의체|자문단|추진단)/, '')));
    const subs = [...bodies].filter((b) => b !== [...names][0]);
    if (names.size === 1 && subs.length <= 1 && !sents.some(({ s }) => /(?:소|분과|실무|전문)\s*(?:위원회|협의회)/.test(s))) {
      const clash = (what, list) => { const vs = new Map(list.map((x) => [x.v, x.at])); if (vs.size > 1) add('warn', `${what}가 조마다 다릅니다(${[...vs].map(([v, at]) => `${at} ${v}`).join(', ')})`, '하나로 맞추세요', list.at(-1).at); };
      clash('위원 수', size);
      for (const k of new Set(term.map((x) => x.k))) clash(`${k} 임기`, term.filter((x) => x.k === k));
      clash('개의 정족수', quorum);
    }
  }

  // 목적 조항에서 약칭을 정함 — “목적조항에서는 약칭을 사용하지 않기로 한다”(길라잡이 414쪽 4. 가. 2)). 확인으로
  {
    const p = draft.articles.find((a) => !a.deleted && /목적/.test(a.title ?? ''));
    const m = p && String(p.text ?? '').match(/\(\s*이하\s*[“"‘']([^”"’']+)[”"’']\s*(?:이)?라\s*한다\s*\)/);
    if (m) add('warn', `목적 조항에서 약칭 “${m[1].trim()}”${eulReul(m[1].trim())} 정했습니다 — 목적 조항에서는 약칭을 쓰지 않고, ${/」\s*$/.test(p.text.slice(0, m.index)) ? '그 법령을 처음 인용하는' : '그 말을 처음 쓰는'} 다음 조에서 정하세요(길라잡이 414쪽)`, p.text.slice(Math.max(0, m.index - 30), m.index + m[0].length), joName(p));
  }
  // 약칭을 정하지 않고 “법 제5조”·“영 제3조” — 다른 법령 조항은 제명과 함께 적고, 약칭은 처음 나오는 곳에서 정한다(길라잡이 409쪽 3. 나., 413쪽)
  //   “같은 법”·「…」 뒤·“○○법 제N조”는 아니다. 약칭 “법”·“영”을 어디서든 정했으면 넘긴다
  // 낫표 없이 적은 긴 법 이름(“…에 관한 법률(이하 “법”이라 한다)”)이나 “한다.)”로 끝난 괄호도 약칭을 정한 것이다
  const defd = (w) => abbrs.has(w) || new RegExp(`\\(\\s*이하\\s*[“"‘'”″]${w}[”"’'“″]`).test(all);
  for (const a of draft.articles) {
    if (a.deleted) continue;
    const m = [...String(a.text ?? '').matchAll(/(?<![가-힣」])(법|영|시행령|시행규칙)\s*제\d+조/g)].find((x) => !defd(x[1]) && !/(?:같은|동|이)\s*$|(?:법|률|」)\s*$/.test(a.text.slice(0, x.index)) && !(/^시행/.test(x[1]) && /[가-힣]\s*$/.test(a.text.slice(0, x.index))));
    if (m) add('warn', `약칭을 정하지 않고 “${m[0]}”로 인용했습니다 — 어느 법령인지 「법령명」 ${m[0].replace(/^\S+\s*/, '')}처럼 제명을 쓰거나, 처음 인용할 때 (이하 “${m[1]}”이라 한다)로 약칭을 정하세요(길라잡이 409·413쪽)`, a.text.slice(Math.max(0, m.index - 20), m.index + m[0].length + 10), joName(a));
  }
  // 정의 조에서 같은 용어를 두 번 정의 — 뜻이 둘이 되어 해석이 갈린다(길라잡이 90쪽 정의규정의 의의 — 두 번 정의를 짚는 것은 우리 판단)
  for (const a of draft.articles.filter((x) => !x.deleted && /(?<![가-힣])정의/.test(x.title ?? ''))) {
    let t = String(a.text ?? '');
    for (let prev; prev !== t;) { prev = t; t = t.replace(/\([^()]*\)/g, ''); }
    const seen = new Set(), twice = new Set();
    for (const m of t.matchAll(/[“"]([^”"]{1,30})[”"]\s*(?:이란|란)(?![가-힣])/g)) { const k = m[1].trim(); if (seen.has(k)) twice.add(k); seen.add(k); }
    for (const k of twice) add('warn', `정의 조에서 “${k}”${eulReul(k)} 두 번 정의합니다 — 뜻을 하나로 합치세요`, k, joName(a));
  }
  // 제명에 지방자치단체 이름 — “원칙적으로 해당 지방자치단체의 명칭을 조례의 제명에 포함시키는 것이 바람직하다”(길라잡이 341~342쪽 2. 가. 4)). 확인으로
  {
    const t = String(draft.title ?? '').trim();
    let homeNames = [], sidoKey = null;
    try { const h = resolveHome(refs.home ?? '대전광역시'); homeNames = [h.org, h.ordPrefix, h.sigungu, h.short].filter(Boolean); sidoKey = h.sidoKey; } catch { /* 기관을 모르면 시·도 이름만 */ }
    const named = SIDO.some((x) => t.includes(x)) || homeNames.some((x) => t.includes(x)) || /^(?!도시\s)[가-힣]{1,4}[시군구]\s/.test(t);
    // “대전관광공사 조례”, “충북개발공사 조례”처럼 줄인 지역 이름이 든 기관ㆍ시설 이름 — 우리 시ㆍ도의 이름일 때만
    const inst = new RegExp(`^(?:재단법인\\s*)?(?:${sidoKey ?? Object.keys(REGIONS).join('|')})[가-힣]{2,}`).test(t);
    if (t && !named && !inst) add('warn', `제명에 지방자치단체 이름이 없습니다 — “${homeNames[1] ?? '○○시'} ${t.replace(/(?:안|\(안\))$/, '')}”처럼 쓰세요(길라잡이 341~342쪽)`, t, null);
  }

  // 별표의 과태료 금액 — 본문이 “별표 1의 기준에 따라 과태료를 부과한다”처럼 별표에 금액을 맡기면 별표 글도 한도를 본다(전반검토3 안티그래비티 9)
  //   근거: 「지방자치법」 제34조제1항(조례 위반 과태료는 1천만원 이하)
  //   과태료를 맡긴 별표(본문이 가리킨 번호)면 오류, 그 밖에 별표 글에 “과태료”가 있으면 확인 — 다른 금액(사용료·보증금 등)은 fineSafetyWon이 뺀다
  if (Array.isArray(draft.annexes) && draft.annexes.length) {
    const fineAnnex = new Set();
    let anyFineRef = false, byLaw = false;
    for (const a of draft.articles) {
      if (a.deleted || !/과태료/.test(`${a.title ?? ''} ${a.text}`)) continue;
      if (fineByLaw(a.text)) byLaw = true; // 법률이 맡긴 과태료 기준표면 법률 상한 — 오류 대신 확인(길라잡이 279~280쪽 마.)
      for (const m of a.text.matchAll(/별표\s*(\d*)/g)) { anyFineRef = true; if (m[1]) fineAnnex.add(+m[1]); }
    }
    for (const ax of draft.annexes) {
      const no = +(String(ax.label ?? '').match(/별표\s*(\d+)/)?.[1] ?? 0);
      const linked = (no && fineAnnex.has(no)) || (!no && anyFineRef);
      if (!linked && !/과태료/.test(ax.text)) continue;
      // “(단위: 만원)” 표는 숫자만 적는다 — 단위를 붙여 읽는다
      const unit = String(ax.text).match(/단위\s*[:：]?\s*(백만|만|천)\s*원/)?.[1];
      const big = fineSafetyWon('과태료', unit ? String(ax.text).replace(/(?<![\d.,제])(\d{1,3}(?:,\d{3})+|\d+)(?![\d,]|\s*(?:원|만|천|억|차|호|조|항|목|개|일|년|월|회|명|배|분|퍼|%|\.|미터|제곱|㎡|톤|kg))/g, `$1${unit}원`) : ax.text);
      if (big.length) add(linked && !byLaw ? 'error' : 'warn', `별표에 1천만원을 넘는 과태료 금액(${big.join('·')})이 있습니다 — 조례로 정하는 과태료는 1천만원 이하여야 합니다 (지방자치법 제34조제1항)${!linked ? ' — 과태료 금액인지 확인' : byLaw ? ' — 법률이 위임한 과태료면 그 법률의 상한 안인지 확인' : ''}`, String(ax.text).slice(0, 80), ax.label ?? '별표');
    }
  }

  // 상위법 위임 반영 — 직접 지정한 조항이거나 초안이 근거로 댄 조항만 (법 전체를 지정하면 무관한 위임까지 잡히므로)
  const usedIds = new Set(draft.articles.flatMap((a) => a.basis));
  for (const l of refs.laws) {
    // 「법령」 제N조 그대로, 또는 「법령」(이하 “법”이라 한다) 제N조·법 제N조·제N조부터 제M조까지
    const citedHere = citedArticles(all, l.name, abbrs);
    for (const p of l.provisions.filter((x) => x.delegation.length && (x.asked || usedIds.has(x.id)) && !otherUnit(x.delegation, refs))) {
      const cited = new RegExp(`「\\s*${l.name.replace(/\s+/g, '\\s*')}\\s*」\\s*${p.label}`).test(all) || citedHere.has(p.label);
      if (!cited) add('warn', `위임 조항 반영 확인: 「${l.name}」 ${p.label}(${p.title})`, p.delegation[0], null);
    }
  }
  // 요건이 붙은 임의 위임(“특화지역이 소재하는 시ㆍ도는 … 조례로 정할 수 있다”)을 “위임에 따라”처럼 적음 — 근거가 과하다는 지적을 받는다(36차 2-1)
  const said = [draft.reason ?? '', ...(draft.mainPoints ?? []), ...draft.articles.map((a) => a.text)].join('\n').split(/\n|(?<=\.)\s+/);
  const warned = new Set();
  for (const l of refs.laws) for (const p of l.provisions) for (const d of p.delegation ?? []) {
    const cond = d.match(/[^.,]{0,25}(?:소재하는|지정된|지정받은|있는\s*경우|경우에는)/);
    if (!cond || !/조례로\s*정할\s*수\s*있다/.test(d)) continue;
    const hang = CIRCLED.indexOf(d.trim()[0]) + 1;
    const label = `${p.label}${hang ? `제${hang}항` : ''}`;
    const s = said.find((x) => new RegExp(`${label}(?!\\d)`).test(x) && /위임/.test(x) && !/경우|지정되면/.test(x));
    if (!s || warned.has(label)) continue;
    warned.add(label);
    add('warn', `요건이 붙은 임의 위임을 근거로 적었습니다 — 「${l.name}」 ${label}은 “${cond[0].trim().replace(/^[①-⑳]\s*/, '')} … 조례로 정할 수 있다”입니다. “위임에 따라” 대신 요건을 갖춘 경우에 적용되도록 쓰세요`, s.trim().slice(0, 120), null);
  }

  // 법률이 “…은 대통령령으로 정한다”고 못 박은 사항을 조례가 다시 정함 — 시행령 기준과 어긋나기 쉽다 (25차 1-1: 충북 노후계획도시 제13조②의 동의자 수 산정)
  const decreeSaid = new Map();
  if (verifyCitations) for (const l of refs.laws.filter((x) => !x.ordinance && !/시행(?:령|규칙)$/.test(x.name))) {
    let law;
    try { law = await getLaw(l.name); } catch { continue; }
    for (const [label, item] of reservedToDecree(law?.articles ?? [])) {
      const loose = (x) => [...compact(x)].map(esc).join('\\s*');
      // “동의자 수 산정 방법 … 준용한다”처럼 그 방법·기준을 정하는 문장만 — 위원회 심의 사항 “지정해제 신청에 관한 사항”은 아니다
      const res = [new RegExp(`${loose(item)}\\s*(?:의\\s*)?(?:방법|기준)[^.\\n]*?(?:준용한다|정한다|따른다|산정한다)`)];
      // “동의자 수는 … 산정한다”처럼 방법·기준이라는 말 없이 정한 것도 (26차 1-2)
      // 셈(산정·계산·산출·환산)만 — “대상자는 … 선정한다”“포상금은 … 지급한다”는 조례가 흔히 쓰는 절차 문장이다
      const [, head, verb] = item.match(/^(.+\S)\s+(산정|계산|산출|환산)$/) ?? [];
      if (head) res.push(new RegExp(`${loose(head)}\\s*[은는][^.\\n]*?${loose(verb)}한다`));
      for (const a of draft.articles) {
        const s = a.text.split(/\n|(?<=다\.)\s*/).find((x) => res.some((re) => re.test(x)));
        // 이 법의 시행령을 따르라고 한 문장(“영 제21조의4에 따른”“같은 법 시행령 제21조의4”)은 괜찮다
        if (!s || ownDecreeCited(s, a.text, l.name, abbrs)) continue;
        // 같은 문장을 근거 법마다 따로 지적하지 않는다(대전 노후계획도시 조례 제8조 — 두 법이 모두 “동의자 수 산정”을 대통령령에 맡김)
        const spot = `${joName(a)}|${item}|${s}`, was = decreeSaid.get(spot);
        if (was) { was.detail += ` (「${l.name}」 ${label}도 대통령령에 맡겼습니다)`; continue; }
        add('warn', `상위법이 대통령령에 맡긴 사항을 조례가 정합니다 — 「${l.name}」 ${label}: “${item}”은 대통령령으로 정합니다. 시행령 조항을 따르게 고치거나 빼세요`, s.trim().slice(0, 120), `${joName(a)}`);
        decreeSaid.set(spot, issues.at(-1));
      }
    }
  }

  // 상위법을 조문에서 한 번도 인용하지 않음 —근거 법을 지정했는데 조례가 그 법을 따르지 않으면 법제심사에서 “상위법 미인용” (24차 L2)
  for (const l of refs.laws) {
    if (!citedArticles(all, l.name, abbrs).size && !new RegExp(`「\\s*${nameReOf(l.name)}\\s*」`).test(all)) add('warn', `상위법 「${l.name}」${eulReul(l.name)} 조문에서 인용하지 않았습니다 — 목적·정의·사무 조에 근거를 밝히세요`, null, null);
  }
  // 상위법이 정의한 용어를 조례가 다른 뜻으로 정의함 — 같은 용어인데 상위법을 인용하지 않고 글이 많이 다르면 (24차 L2: “디지털취약계층”)
  const baseOf = (n) => n.replace(/\s*시행(?:령|규칙)$/, '');
  const purposeText = nameKeyOf((draft.articles.find((x) => /목적/.test(x.title ?? '')) ?? draft.articles[0])?.text ?? '');
  const isRoot = (n) => {
    const b = nameKeyOf(baseOf(n));
    if (purposeText.includes(`「${b}`)) return true;
    const stem = b.replace(/(?:등)?에관한(?:특별|특례)?(?:법률|법)$|(?:특별법|기본법|촉진법|진흥법|육성법|법률|법)$/, '').replace(/의(?=육성|지원|진흥|보호|활성화)/g, '');
    // 제명 낱말이 둘 이상 겹치면 근거 법 — 소방공무원등 보건안전 및 복지 조례 ↔ 「소방공무원 보건안전 및 복지 기본법」
    const words = (x) => new Set(String(x).split(/[^가-힣]+/).map((w) => w.replace(/(?<=..)(?:의|등)$/, '')).filter((w) => w.length >= 2 && !/^(?:지원|육성|진흥|보호|활성화|촉진|설치|운영|관리|이용|보급|기본|기본법|관한|대한|위한|법률|특별법|조례|시행|및|예방|향상|개발|지역)$/.test(w)));
    const mine = words(draft.title);
    if ([...words(baseOf(n))].filter((w) => mine.has(w)).length >= 2) return true;
    return stem.length >= 3 && nameKeyOf(draft.title).replace(/의(?=육성|지원|진흥|보호|활성화)/g, '').includes(stem);
  };
  for (const l of refs.laws) for (const p of l.provisions.filter((x) => x.role === 'definition')) {
    for (const [term, lawDef] of definitions(p.text)) {
      for (const a of draft.articles.filter((x) => /정의/.test(x.title ?? ''))) {
        const mine = definitions(a.text).get(term);
        if (/「[^」]+」\s*제\d+조[^.]{0,30}?따른/.test(lawDef)) continue; // 상위법도 다른 법의 정의를 빌린 것(노인복지법의 “치매”)
        if (!mine || /「[^」]+」\s*제\d+조/.test(mine) || /따른|따라/.test(mine.slice(0, 40))) continue;
        // “법 제2조제3호의 서비스를 말한다”, “「○○법 시행령」에서 정하는 것”, 각 목에 그 법을 인용한 정의는 법을 따른 것이다(2026. 12. 27.)
        if (/「[^」]+」\s*(?:에서|별표|에\s*따)/.test(mine) || [...abbrs.keys()].some((k) => new RegExp(`(?<![가-힣])${esc(k)}\\s*제\\d+조`).test(mine))) continue;
        const from = a.text.search(new RegExp(`[“"]\\s*${esc(term)}\\s*[”"]`));
        if (/다음\s*각/.test(mine) && new RegExp(`「\\s*${nameReOf(baseOf(l.name))}`).test(a.text.slice(from).split(/말한다/).slice(1, 2).join('').split(/\d+\.\s*[“"]/)[0])) continue;
        // 목적 조에도 제명에도 없는 법은 이 조례의 근거가 아닐 수 있다 — 청년 기본 조례의 “청년” ↔ 「청년고용촉진 특별법」. 법을 아예 인용하지 않은 안은 그대로 짚는다
        const aside = new RegExp(`「\\s*${nameReOf(baseOf(l.name))}`).test(all) && !isRoot(l.name);
        if (similarity(mine, lawDef) < 0.6 && aside) add('info', `“${term}”의 정의가 「${l.name}」 ${p.label}의 정의와 다릅니다 — 이 조례의 근거 법이 아니면 그대로 두어도 됩니다`, `법: ${lawDef.slice(0, 80)}`, `${joName(a)}`);
        else if (similarity(mine, lawDef) < 0.6) add('warn', `“${term}”의 정의가 상위법(「${l.name}」 ${p.label})과 다릅니다 — 상위법 정의를 따르거나 “「${l.name}」 ${p.label}에 따른 ${term}”${euroRo(term)} 쓰세요`, `법: ${lawDef.slice(0, 80)}`, `${joName(a)}`);
      }
    }
  }
  // 우리 기관에 같은 제명의 조례가 있음 — 새로 제정하면 같은 조례가 둘. 제정이유가 “근거가 없다”면 사실과 다름 (24차 L1)
  // 전부개정안(초안 검사에서 제명 꼬리로 가림)은 현행 조례가 있는 것이 당연하다 — 안내하지 않는다(전반검토3 안티그래비티 9)
  if (refs.existing?.length && draft.kind !== '전부개정') {
    const wrongReason = /근거[^.]{0,40}(?:없|마련되어\s*있지\s*않|미비)/.test(draft.reason ?? '');
    add(wrongReason ? 'error' : 'warn', wrongReason ? `현행 조례(${refs.existing.join(', ')})가 있는데 제정이유가 “근거가 없다”고 합니다 — 사실과 다릅니다` : refs.existingSame
      ? `우리 기관에 같은 이름의 현행 조례가 있습니다(${(refs.existingSameNames ?? refs.existing).join(', ')}) — 새로 제정할 것이 아니라 개정·전부개정 대상`
      : `우리 기관에 같은 주제의 현행 조례가 있습니다(${refs.existing.join(', ')}) — 제정이 아니라 개정·전부개정인지 확인`, null, null);
  }

  if (refs.existingUnknown && draft.kind !== '전부개정') add('warn', '우리 기관에 같은 이름의 현행 조례가 있는지 확인하지 못했습니다 — 법제처에서 직접 찾아보세요', refs.existingUnknown, null);

  // 인용 법령·자치법규 실존, 「법령」 제N조(제M항·제K호)가 현행에 있는지 — 개정안의 새 문구도 같은 점검 (ordinance/cite-check.js)
  if (verifyCitations) {
    const home = refs.home ? resolveHome(refs.home) : getHome();
    // 부칙의 「…」 인용(“「대전광역시 ○○ 조례」는 폐지한다”)도 실존을 본다(전반검토3 안티그래비티 8)
    const items = draft.articles.map((a) => ({ label: `${joName(a)}`, title: a.title, text: a.text }));
    if (Array.isArray(draft.addenda) && draft.addenda.length) items.push({ label: '부칙', title: '', text: draft.addenda.join('\n') });
    const found = await checkCitations(items, { home, known: refs.laws.map((l) => l.name), lookups: citeLookups });
    for (const x of found) add(x.level, x.title, x.detail, x.article);
  }

  // 다른 시·도 조례 문장 그대로 옮김
  const norm = (s) => compact(s.replace(REGION_NAMES, '@').replace(HEADS, '@장'));
  const home = resolveHome(refs.home ?? '대전광역시');
  const refTexts = refs.similar.map((s) => ({ id: s.id, name: s.name, t: norm(s.text) }));
  draft.articles.forEach((a) => {
    for (const sen of a.text.split(/(?<=다\.)\s*/)) {
      const c = norm(sen);
      if (c.length < 30) continue; // “이 조례는 공포한 날부터 시행한다.” 같은 짧은 상투 문장은 제외
      const hit = refTexts.find((r) => r.t.includes(c));
      if (hit) { add('info', `다른 지자체 조례 문장과 같습니다 (「${hit.name}」) — 표준 문구면 괜찮으나 ${home.short} 실정에 맞는지 확인`, sen.slice(0, 60) + '…', `${joName(a)}`); break; }
    }
  });

  // 주요내용·제정이유가 없는 조를 말하면(“위원회를 설치함(안 제99조)” — 다섯 조뿐인 안) 오류로(전반검토3 Codex 9)
  {
    for (const x of enactTextPlaces({ articles: draft.articles, parsed, mainPoints: draft.mainPoints ?? [], reason: draft.reason ?? '' })) {
      if (x.at === x.jo) add('error', `${x.where}가 ${x.jo}를 말하는데 안에 그 조가 없습니다 — 의안 글을 고치세요`, x.text.slice(0, 80), null);
      else add('warn', `${x.where}가 ${x.at}을 말하는데 안에 그 항이 없습니다 — 의안 글을 고치세요`, x.text.slice(0, 80), null);
    }
  }

  const count = (lv) => issues.filter((x) => x.level === lv).length;
  return { issues, parsed, summary: { articles: draft.articles.filter((a) => !a.deleted).length, errors: count('error'), warnings: count('warn'), infos: count('info') } };
}
