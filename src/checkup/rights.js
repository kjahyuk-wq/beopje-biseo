/**
 * 법률 위임 없는 권리 제한·의무 부과 — 건강검진에 덧붙이는 묶음(2026. 11. 30.)
 *
 * 근거: 지방자치법 제28조제1항 단서 “주민의 권리 제한 또는 의무 부과에 관한 사항이나 벌칙을 정할 때에는 법률의 위임이 있어야 한다.”
 * 조례 본문에서 주민·사업자 같은 제3자에게 의무를 지우거나 권리를 제한하는 문장을 찾고, 그 조례에 법률 근거가 보이는지를 함께 적는다.
 * 판정은 규칙만 쓴다(AI 없음). 결과는 r.rights에 따로 담는다(issues·summary·정비안·전국 현황에는 넣지 않는다).
 *
 * 찾는 문장(주체가 행정기관이 아닌 것)
 *   의무        “사업자는 … 신고하여야 한다”
 *   금지·제한   “누구든지 … 하여서는 아니 된다”, “… 할 수 없다”, “시장은 … 통행을 제한할 수 있다”
 *   명령·조사   “시장은 … 철거를 명할 수 있다”, “사업장에 출입하여 … 검사하게 할 수 있다”
 *   금전 제재   과태료·과징금·이행강제금·부담금을 부과
 * 빼는 문장(이 검사의 대상이 아닌 것)
 *   행정기관 자신의 의무(“시장은 … 하여야 한다”), 위원회·공무원 등 내부 절차, 노력·협조 규정, 책무 선언(“권리와 책무를 진다”),
 *   지원·위탁·시설 사용처럼 스스로 맺은 관계의 조건(수탁자·보조사업자·신청인·시설 사용자, 회관·공연장 사용허가),
 *   혜택을 받으려는 사람이 내는 신청서, 홀로 쓴 “관리자·운영자”(공공시설을 맡은 쪽 — 조례가 주민 쪽으로 정의했으면 남긴다),
 *   사용료·수수료·분담금(지방자치법 제156조제1항이 조례로 정하게 함), 벌금·징역(조례 안 인용 묶음의 ‘벌칙’ 줄이 본다)
 * 한계 — 근거가 “적혀 있는지”만 본다. 문장에 법 조문이 다른 뜻으로 적혀 있어도 근거가 보이는 것으로 다루고, 별표는 읽지 않는다.
 *   정확도 측정(2026. 11. 30. 4개 기관 무작위 30건): regulation-review/정확도측정_2026-11/위임없는권리제한_측정.md
 *
 * 세 단(tier) — 찾은 줄은 하나도 지우지 않고 단과 자리로만 가른다(2026. 11. 30. 사용자 결정). 화면 이름은 쉬운 말로 쓴다.
 *   1단 ‘손봐야 할 수 있음’   어기면 불이익이 따르는 것 — 같은 조례의 제재 문장(과태료·과징금·가산금·이행강제금, 허가·등록 취소·정지,
 *                             사용 중지·퇴거·철거)이 그 조를 조 번호로 가리킨다. 또는 그 자체로 돈을 물리거나(과태료·부담금), 허가·신고를
 *                             받아야만 할 수 있게 하거나, 행정기관이 직접 명령·제한·출입검사를 하는 것
 *   2단 ‘한번 살펴보기’       주민·사업자가 할 일을 정했지만 어겼을 때의 불이익을 정한 조항이 그 조례에 보이지 않는 것
 *   3단 ‘대체로 괜찮음(참고)’ 불이익 없는 금지(당부에 가까운 조항), 비밀 유지 같은 흔한 조항, 문장에 법 조문이 적혀 있는 것
 *                             (예전에는 알리지 않던 것 — 적힌 조문이 다른 뜻일 수 있어 이제 여기에 보인다)
 *   괄호 안에만 법 조문이 적힌 문장은 근거가 적힌 것으로 치지 않고 위 기준대로 단을 정한다(개인형 이동장치 조례 제3조제3항 놓침 사례).
 * verdict·low는 예전 그대로 둔다(의견 열쇠·기록이 바뀌지 않게): 조례 어디에도 법률 인용이 없으면 check, 다른 곳에 있으면 low,
 *   인용이 전혀 없는데 과태료·과징금을 정하면 sure(1단 안에서 ‘고칠 것’).
 */
import { structureOrdinance } from '../ordinance/structure.js';
import { citedLaws } from '../impact/citations.js';
import { snippet } from '../bill/text.js';

export const RIGHTS_BASIS = '지방자치법 제28조제1항 단서';
export const RIGHTS_ASK = `법률 위임 근거를 확인하세요(${RIGHTS_BASIS})`;

// 법률·시행령·시행규칙 이름인가(조례·규칙·훈령은 법률 근거가 아니다)
const statuteName = (n) => /(?:법|법률|(?<!요)령|시행규칙)$/.test(String(n ?? '').replace(/\s+/g, '')) && !/(?:조례|규정)\s*시행규칙$/.test(String(n ?? ''));
// 문장 안의 법령 인용 — 낫표 인용, 약칭(법·영) + 조 번호, “같은 법”
// 낫표 안이 그 지자체의 조례·규칙이면 법령이 아니다(「○○ 조례 시행규칙」). “근대문화유산법 제16조”처럼 줄여 부른 법 이름 + 조 번호도 인용이다
const CITE_IN = /「(?![^「」]*(?:조례|규정|규칙)\s*시행규칙」)[^「」]*(?:법|법률|령|시행규칙)」|(?<![가-힣])(?:법|영|시행령|시행규칙|법\s*시행령|법\s*시행규칙)\s*제\s*\d+\s*조|[가-힣]{2,}(?<!방|용|수|기|요|문|해)법\s*제\s*\d+\s*조|(?:같은|(?<![가-힣])동)\s*(?:법|영)(?![인령원정률가-힣])/;
const citesStatute = (t) => CITE_IN.test(String(t ?? ''));
// 괄호 안 글만 지운 문장 — 괄호 안에만 적힌 법 조문은 다른 것을 설명한 말일 수 있다
const dropParen = (s) => { let t = String(s ?? ''), p; do { p = t; t = t.replace(/\([^()]*\)/g, ''); } while (t !== p); return t; };
/** 문장에 적힌 법 조문 글 — “「국민건강증진법」 제34조제3항”, “법 제94조” */
export const citedTextOf = (sentence) => {
  const t = String(sentence ?? ''), m = t.match(CITE_IN);
  if (!m) return '';
  if (/조$/.test(m[0])) return (m[0] + (t.slice(m.index + m[0].length).match(/^(?:의\s*\d+)?(?:\s*제\s*\d+\s*항)?/)?.[0] ?? '')).replace(/\s+/g, ' ').trim();
  const tail = t.slice(m.index + m[0].length).match(/^\s*(?:\([^()]*\)\s*)?(제\s*\d+\s*조(?:의\s*\d+)?(?:\s*제\s*\d+\s*항)?)/);
  return (m[0] + (tail ? ' ' + tail[1] : '')).replace(/\s+/g, ' ').trim();
};

// ── 문장 가르기 ──
const stripParen = (s) => { let t = String(s ?? ''), p; do { p = t; t = t.replace(/\([^()]*\)/g, ''); } while (t !== p); return t.replace(/“[^”]*”|"[^"]*"/g, '○'); };
const sentencesOf = (text) => String(text ?? '').split(/(?<=[다함])\.(?:\s+|$)/).map((s) => s.trim()).filter(Boolean);

// ── 누구에게 하는 말인가 ──
// 행정기관·내부 사람 — 이들에게 지우는 의무는 주민의 의무가 아니다
const PLACE_TAIL = /(?:사업장|공장|작업장|매장|영업장|공사장|행사장|경기장|운동장|야영장|수영장|골프장|목욕장|판매장|집하장|적치장|정류장|승강장|광장|농장|목장|양식장|도축장|극장|장례식장|예식장)$/;
const ADMIN = /(?:시장|도지사|지사|군수|구청장|교육감|교육장|지방자치단체|의회|의장|부의장|의원|위원회|협의회|심의회|심의위원회|자문단|추진단|지원단|위원장|부위원장|위원|간사|서기|공무원|직원|임직원|임원|이사|감사|공사|공단|재단|출연기관|출자기관|공공기관|행정기관|관계\s*기관|소속\s*기관|산하\s*기관|실ㆍ?국|부서|담당관|책임관|보호관|옴부즈만|감사관|감사기구|자치경찰|소방본부|사업소|본부|센터|진흥원|연구원|개발원|박물관|미술관|도서관|의료원|보건소|관리청|관리기관|주관기관|전담기관|운영기관|검사기관|출납원|운용관|관리관|징수관|출납공무원|회계관|근무자|담당자|책임자|(?:허가|인가|승인|입안|지정|결정|처분|감독|임명|임용|징계)권자|인계자|인수자|발주자|발주기관|발주청|발주부서|공개대상기관|대상기관|운영대표자)$/;
// 주어 글에 이런 말이 있으면 내부 사람(위원·임직원이었던 사람의 비밀 유지 등)
const INSIDER = /직에\s*있었던|위원회의?\s*업무에\s*관여|위원이었던|임직원|공무원|회의에\s*참석한|위원ㆍ|연구단체/;
// 꾸밈말 없이 홀로 쓴 “관리자·운영자·대표자” — 그 조례가 정한 공공시설·기구를 맡은 쪽이다(“사유지의 소유자 또는 관리자”는 주민)
const OPERATOR = /^(?:이\s*경우\s*)?(?:제\d+조[^ ]*\s*(?:에\s*따른\s*)?)?(?:공인의\s*)?(?:각\s*)?(?:관리자|운영자|관리인|대표자|시설장|관리운영자)$/;
// 사람이 아닌 것 — 끝 글자가 ‘인·원·자’여도 사물이다
const THING = /(?:가이드라인|지침|기준|방침|공인|직인|공원|정원|지원|후원|재원|자원|승인|확인|디자인|민원|인원|글자|문자|숫자|규격|서식|기록물|회의|의안|안건|계획|예산|기금|회계|기존\s*사업장|투자\s*사업장)$/;
const ADMIN_UNIT = /(?:^|\s)(?:시|도|군|구|자치구|시ㆍ도|시ㆍ군|시ㆍ군ㆍ구|국가|정부)$/;
const HEAD_TAIL = /(?:의\s*장|[가-힣]장)$/; // ○○의 장, 센터장·관장·소장·단장·이사장·동장 …
// 스스로 맺은 관계(지원·위탁·시설 사용·신청) — 그 관계의 조건이지 주민 일반에게 지우는 의무가 아니다
const CONTRACT = /(?:수탁|위탁\s*받|위탁을\s*받|대행|보조사업|보조금|지원금|장학금|융자|지원\s*을?\s*받|지원대상|지원\s*대상|수혜|수급|신청|응모|참가|참여|출연|입주|입소|입교|입장|관람|이용|사용|대관|대여|임차|대부|차용|수강|교육생|수료|강사|회원|자원봉사|명예|수상|입상|선수|단원|출품|전시|입점|계약상대|계약\s*상대|낙찰|협약|인증\s*을?\s*받|지정\s*을?\s*받|선정된|선정\s*된|위촉|추천|후보|피추천|장학생|연구자|연구책임|용역|당사자|포상|대상자|기자|평가단|모니터|서포터즈|홍보대사|해설사)/;
const PERSON_TAIL = /(?:누구든지|자|사람|인|주|민|원|객|법인|단체|기관|업체|기업|업소|상인|학교|병원|의원|약국|어린이집|유치원|학원|시설|조합|회사|세대|가구|주체|상가|점포|건축물|공동주택|아파트|차량|자동차)$/;
// 주어가 아닌 말(“또는”, “있는”, “하는” …)
const NOT_TOPIC_NEUN = /(?:또는|에는|에서는|로는|에게는|와는|과는|보다는|까지는|부터는|로서는|로써는|하는|되는|있는|없는|않는|받는|갖는|맞는|짓는|맡는|묻는|닿는|넘는|남는|낳는|놓는|따르는|위하는|대하는|관하는|의하는|말하는|이르는|미치는|끼치는|해치는|어기는|지키는|갖추는|버리는|세우는|키우는|기르는|다루는|만드는|것은)$/;
// 한 글자 줄기 동사(“주는”)는 낱말 전체이거나 앞말에 이어 붙은 것만 — “건축주는·회사는·전문가는”은 주어다
const NOT_TOPIC_SHORT = /^(?:.*[아어여해와고워])?(?:쓰는|주는|보는|두는|오는|가는|아는|사는|드는|내는)$|^(?:때는|바는|수는|데는|중에는|후에는|전에는)$/;
const NOT_TOPIC_EUN = /(?:같은|받은|높은|낮은|많은|적은|좋은|않은|작은|맺은|입은|얻은|늦은|넓은|깊은|젊은|짧은|굵은|얇은|닫은|잡은|찾은|남은|넘은|삼은|심은|것은|혹은|다음은)$/;

/**
 * 문장에서 trigger 자리 앞의 주어(“○○은/는”) — 가장 가까운 것. 없으면 null
 * @returns { phrase: 주어 글(조사 뺌, 앞 꾸밈말 포함), tail: 마지막 낱말 }
 */
export function subjectBefore(sentence, at) {
  const head = stripParen(sentence.slice(0, at)).replace(/^[\s①-⑳]+/, '');
  const who = head.match(/누구든지/);
  const toks = head.split(/\s+/).filter(Boolean);
  for (let i = toks.length - 1; i >= 0; i--) {
    const t = toks[i].replace(/[,ㆍ]+$/, '');
    const m = t.match(/^(.*[가-힣)○])(은|는)$/);
    if (!m) continue;
    if (m[2] === '는' ? NOT_TOPIC_NEUN.test(t) || NOT_TOPIC_SHORT.test(t) : NOT_TOPIC_EUN.test(t)) continue;
    // 주어 앞 꾸밈말은 쉼표·앞 절 끝까지 (많아야 여덟 낱말)
    let j = i;
    while (j > 0 && i - j < 8 && !/[,.]$/.test(toks[j - 1]) && !/(?:하며|하고|이며|으며|하되|한다|되며)$/.test(toks[j - 1])) j--;
    const phrase = [...toks.slice(j, i), m[1]].join(' ');
    // “누구든지”가 이 주어보다 뒤에 있으면 그쪽이 가깝다
    if (who && head.lastIndexOf('누구든지') > head.lastIndexOf(t) && !/누구든지[^.]{0,60}?(?:있도록|있게|않도록|없도록)/.test(head)) break;
    return { phrase, tail: m[1].replace(/\s*등$/, '') };
  }
  return who ? { phrase: '누구든지', tail: '누구든지' } : null;
}

/** 주어의 갈래 — admin(행정기관·내부) / contract(지원·위탁·시설 사용 관계) / resident(주민·사업자 등) / thing(사람이 아님) */
export function subjectClass(subj, { residents = null } = {}) {
  if (!subj) return 'none';
  const tail = subj.tail.replace(/\s*등$/, '').trim(), phrase = subj.phrase;
  if (tail === '누구든지') return 'resident';
  if (THING.test(tail)) return 'thing';
  // 그 조례가 “관리자란 … 사용자협의회의 대표자를 말한다”처럼 주민 쪽으로 정의해 둔 말이면 주민이다
  if (residents?.has(tail) && OPERATOR.test(phrase.trim())) return 'resident';
  if (INSIDER.test(phrase) || OPERATOR.test(phrase.trim())) return 'admin';
  const last = tail.split(/\s+/).pop();
  if (PLACE_TAIL.test(last)) return 'resident';
  if (ADMIN.test(last) || ADMIN_UNIT.test(' ' + last) || ADMIN.test(tail)) return 'admin';
  if (CONTRACT.test(phrase)) return 'contract';
  if (HEAD_TAIL.test(tail)) return 'admin';
  if (PERSON_TAIL.test(last)) return 'resident';
  return 'thing';
}

// ── 무엇을 정한 문장인가 ──
// 노력·협조 규정 — 강제하는 말이 아니다
const SOFT = /(?:노력|협조|협력|힘써|힘쓰|주의|이바지|존중|배려|적극|참여|동참|솔선|유의|성실|최선|함양|인식|관심)[^.,]{0,25}$/;
// 받는 쪽으로 적은 말(“보장받아야 한다”)·혜택을 받으려는 사람의 신청 절차 — 의무를 지우는 문장이 아니다
const PASSIVE = /(?:(?:보장|존중|보호|우대|존경|대우|지원|배려|예우)\s*받|보장되|존중되|보호되|우대되|제공되)$/;
const BENEFIT = /(?:지원|보조|혜택|감면|경감|면제|포상|보상|보상금|장려금|수당|축하금|등록|지정|선정|인증|추천|발급|교부|열람|참여|참가|가입)(?:을|를)?\s*(?:받으려|받고자|신청하려|신청하고자|하려는|하려면|하고자|원하는)/;
const PERMIT = /(?:신고하|(?:허가|승인|인가|면허)를?\s*받|등록을?\s*하)$/;
const WANTS = /(?:하려는|되려는|되고자\s*하는|하고자\s*하는|받으려는|받고자\s*하는|얻으려는|얻고자\s*하는)/;
const PAPER = /(?:제출|신청|첨부|기재|작성|날인|요청|청구)하$/;
const FUNDED = /(?:경비|보조금|지원금|사업비|운영비|재정)(?:을|를)?\s*(?:지원|교부|보조)\s*받(?:은|는)|지원을?\s*받(?:은|는)/;
const DUTY = /(?:여야|해야|어야|아야)\s*(?:한다|하며|하고|합니다|할\s*것)|(?:을|를)\s*(?:진다|부담한다)/g;
const BAN = /(?:하여서는|해서는|되어서는|하여선|여서는|어서는|아서는|해서도|하여서도)\s*(?:아니\s*된다|안\s*된다|아니된다|안된다|아니\s*되며|안\s*되며)|(?<![가-힣])수\s*없(?:다|으며|고)|(?:하지|받지|되지)\s*못한다|(?:금지|제한)(?:한다|된다|하며|되며)/g;
const ADMIN_LIMIT = /(?:을|를)\s*(?:제한|금지|중지|정지|폐쇄)(?:할|하게\s*할|시킬)\s*수\s*있(?:다|으며|고)|(?:을|를)\s*(?:제한|금지)하여야\s*한다/g;
const ORDER = /(?:을|를|도록)\s*(?:명|명령)(?:할\s*수\s*있(?:다|으며|고)|하여야\s*한다|한다)|출입(?:하여|하게\s*하여)[^.]{0,60}?(?:조사|검사|점검|확인)(?:하게\s*)?(?:할|하게\s*할)\s*수\s*있/g;
const MONEY = /(과태료|과징금|이행강제금|부담금)(?:[^.]{0,40}?(?:을|를))?\s*(?:부과(?:ㆍ징수)?(?:한다|할\s*수\s*있(?:다|으며)|하여야\s*한다|하며)|징수(?:한다|할\s*수\s*있다|하여야\s*한다)|물린다|내야\s*한다|납부하여야\s*한다)|(과태료|과징금|이행강제금)에\s*처한다/g;
// 시설 사용·지원·위탁 관계에서 행정청이 하는 제한·명령 — 관계의 조건
const RELATION = /혜택|포상|상영|사용|이용|대관|대여|입장|관람|입주|입소|참가|참여|지원|보조|위탁|수탁|위촉|수강|열람|대부|임대|출연|협약|계약|회원|강의|교육생|인증|지정/;
const NOT_RULE_TITLE = /^(?:정의|준용|다른\s*(?:법령|법률|조례)과의\s*관계|시행규칙|위임|규제의\s*재검토)$/;
const RELATION_TITLE = /보조금|지원\s*(?:대상|기업|신청|절차|결정|제한|중단|금)|지원기업|위탁|수탁|대행|사용의?\s*(?:허가|제한|신청|승인|자)|시설\s*사용$|시설\s*사용\s*및|수강|이용\s*(?:제한|신청|자|수칙)|대관|대여|입주|입소|위촉|해촉|임명|자격|결격|구성|제척|회피/;
const TYPE_WORD = { money: '금전 제재', ban: '금지·제한', order: '명령·조사', duty: '의무' };
const TYPE_RANK = { money: 0, ban: 1, order: 2, duty: 3 };

/**
 * 한 문장에서 주민 등에게 의무를 지우거나 권리를 제한하는 대목 — 없으면 []
 * @returns [{ type: money|ban|order|duty, at, hit: 걸린 말, who: 주어 글 | null }]
 */
export function limitsIn(sentence, opt = {}) {
  const out = [];
  const flat = stripParen(sentence);
  // permit: 허가·신고를 받아야만 할 수 있게 한 의무(“~하려는 자는 신고하여야”, “허가를 받아야”) — 일이 생긴 뒤에 알리는 신고(“변경된 경우 신고하여야”)는 아니다
  // admin: 행정기관이 직접 하는 제한·명령·출입검사
  const isPermit = (before) => /(?:허가|승인|인가|면허)(?:을|를)?\s*받$/.test(before) || (PERMIT.test(before) && WANTS.test(before));
  const scan = (re, type, ok) => { for (const m of flat.matchAll(re)) { const r = ok(m); if (r) out.push({ type, at: m.index, hit: m[0].replace(/\s+/g, ' '), who: r === true ? null : r, ...(type === 'duty' && isPermit(flat.slice(0, m.index)) ? { permit: true } : {}), ...(type === 'order' || re === ADMIN_LIMIT ? { admin: true } : {}) }); } };
  const subj = (m) => subjectBefore(flat, m.index);
  // 금전 제재 — 누구에게든(부과하는 쪽이 행정청이다). 절차·위임·감경만 적은 문장은 뺀다
  scan(MONEY, 'money', (m) => {
    const kind = m[1] ?? m[2];
    if (/(?:권한|사무)[^.]{0,20}위임|부과ㆍ?징수\s*절차|이의(?:를)?\s*제기|감경|면제|부과기준은|징수\s*절차|체납/.test(flat) && !/이하의\s*(?:과태료|과징금)/.test(flat)) return false;
    // 부담금: 행정청·수탁자가 내는 것(“시장은 … 부담금을 부담한다”)이 아니라 부과하는 것만
    if (kind === '부담금' && !/부과/.test(m[0])) return false;
    return kind;
  });
  scan(BAN, 'ban', (m) => {
    const s = subj(m), c = subjectClass(s, opt);
    if (c === 'resident') return s.phrase;
    // 주어 없는 금지(“… 행위를 하여서는 아니 된다”)는 상대가 정해지지 않은 것 — 내부 사람·관계 말이 문장에 없을 때만
    if (c === 'none' && /아니\s*된다|안\s*된다|아니된다|안된다/.test(m[0]) && !RELATION.test(flat) && !ADMIN.test(flat.slice(0, m.index).split(/\s+/).slice(-6).join(' ').replace(/[은는이가을를의에]$/, ''))) return '(주어 없음)';
    // 장소를 두고 한 금지(“금연구역에서는 흡연을 할 수 없다”)
    if (c === 'none' && /수\s*없/.test(m[0]) && /(?:에서는|안에서|내에서)\s/.test(flat.slice(0, m.index)) && !RELATION.test(flat)) return '(주어 없음)';
    return false;
  });
  scan(ADMIN_LIMIT, 'ban', (m) => {
    const s = subj(m), c = subjectClass(s, opt);
    if (c !== 'admin' && c !== 'none') return false;
    // 시설 사용·지원·위탁을 제한하는 것은 그 관계의 조건
    if (RELATION.test(flat)) return false;
    return s ? `${s.phrase}(행정청의 제한)` : '(행정청의 제한)';
  });
  scan(ORDER, 'order', (m) => {
    const s = subj(m), c = subjectClass(s, opt);
    if (c !== 'admin' && c !== 'none') return false;
    if (RELATION.test(flat)) return false;
    // 명령을 받는 쪽이 내부 사람(공무원·보관책임자·위촉한 대원)이면 주민에게 하는 명령이 아니다
    const to = flat.slice(0, m.index).match(/([가-힣]+)\s*(?:에게|에\s*대하여)[^,]*$/);
    if (to && (ADMIN.test(to[1]) || /(?:대원|단원|봉사자)$/.test(to[1]))) return false;
    return s ? `${s.phrase}(행정청의 명령·조사)` : '(행정청의 명령·조사)';
  });
  scan(DUTY, 'duty', (m) => {
    const s = subj(m), c = subjectClass(s, opt);
    // 공공물을 쓰려는 사람이라도 허가·신고를 하게 한 문장은 남긴다(“공공하수도를 일시 사용하고자 하는 자는 시장에게 신고하여야 한다”).
    // 회관·공연장 같은 시설의 사용허가는 조 제목(RELATION_TITLE)에서 걸러 넣지 않는다
    if (c === 'contract' && PERMIT.test(flat.slice(0, m.index)) && !/위탁|수탁|보조|지원|대행|위촉/.test(s.phrase)) return s.phrase;
    if (c !== 'resident') return false;
    if (SOFT.test(flat.slice(0, m.index + 2))) return false;
    const before = flat.slice(0, m.index);
    if (PASSIVE.test(before) || BENEFIT.test(before)) return false;
    // 무엇을 하려는 사람이 내는 신청서·서류 — 절차를 적은 문장이다(“분석을 의뢰하고자 하는 자는 의뢰서를 제출하여야 한다”)
    if (WANTS.test(s.phrase) && PAPER.test(before)) return false;
    if (/(?:제외|포함|위촉|해촉|임명|선임|선정)하$/.test(before) || /책무(?:를|와)?\s*$/.test(before.replace(/[을를]\s*$/, '')) || /권리와\s*책무를\s*$/.test(before)) return false;
    if (FUNDED.test(before)) return false;
    return s.phrase;
  });
  return out;
}

/**
 * 조례가 주민 쪽으로 정의해 둔 “관리자·운영자·대표자” — 정의에 행정기관·수탁자가 없는 것만
 * “관리자”란 마을상수도 및 소규모급수시설의 해당 지역 사용자협의회의 대표자를 말한다 → Set{관리자}
 */
export function residentTermsOf(ord) {
  const out = new Set();
  const text = (ord.articles ?? []).map((a) => a.text ?? '').join(' ');
  for (const m of text.matchAll(/[“"](관리자|운영자|관리인|대표자|시설장|관리운영자)[”"]\s*(?:이?란|라\s*함은)\s*([^.]{0,160})/g)) {
    if (!/시장|도지사|군수|구청장|교육감|공무원|부서|본부장|소장|원장|관장|센터장|수탁|위탁|대행|공단|공사|재단/.test(m[2])) out.add(m[1]);
  }
  return out;
}

/**
 * 한 자치법규의 후보 문장 — 근거는 아직 보지 않는다
 * @returns [{ where: 조·항, label: 조, title, sentence, types: [갈래], who, sentCite: 그 문장이 법령을 인용하는가 }]
 */
export function rightsCandidatesOf(ord, st = structureOrdinance(ord)) {
  const out = [];
  const opt = { residents: residentTermsOf(ord) };
  if (ord.kind && !/조례/.test(ord.kind)) return out; // 지방자치법 제28조는 조례 — 규칙은 보지 않는다
  for (const [i, a] of st.articles.entries()) {
    if (a.deleted || NOT_RULE_TITLE.test(String(a.title ?? '').trim())) continue;
    const label = ord.articles?.[i]?.label ?? a.units[0]?.key ?? '';
    for (const u of a.units) {
      if (u.deleted) continue;
      for (const s of sentencesOf(u.text)) {
        // 조 제목이 지원·위탁·시설 사용·위촉 관계이면 그 관계의 조건 — “누구든지”와 금전 제재만 남긴다
        const rel = RELATION_TITLE.test(a.title ?? '');
        const hits = limitsIn(s, opt).filter((h) => !rel || h.type === 'money' || /누구든지/.test(h.who ?? ''));
        if (!hits.length) continue;
        const types = [...new Set(hits.map((h) => h.type))].sort((x, y) => TYPE_RANK[x] - TYPE_RANK[y]);
        const cited = citesStatute(s), core = cited && citesStatute(dropParen(s));
        out.push({ where: u.key, label, title: a.title ?? '', sentence: s, types, hits, who: hits.find((h) => h.who)?.who ?? null, sentCite: core, ...(cited && !core ? { parenCite: true } : {}) });
      }
    }
  }
  return out;
}

const uniq = (xs) => [...new Set(xs.filter(Boolean))];
const names = (xs, n = 2) => xs.slice(0, n).map((x) => `「${x}」`).join('·') + (xs.length > n ? ' 등' : '');
// 받침에 맞춘 조사 — “제4조를”, “제1항을”
const eul = (w) => { const c = String(w).charCodeAt(String(w).length - 1) - 0xac00; return c >= 0 && c <= 11171 && c % 28 ? '을' : '를'; };

// ── 어기면 따르는 불이익(제재) ──
// 같은 조례 안에서 “제○조를 위반한 자에게는 과태료”, “제○조를 위반하면 허가를 취소”처럼 다른 조를 조 번호로 가리키는 문장
const SANCTION = /(과태료|과징금|가산금|이행강제금|부담금|변상금)|((?:허가|등록|지정|승인|인가|면허|인증|신고)(?:를|을|의)?\s*(?:취소|정지|철회))|(영업\s*정지|사용(?:을|의)?\s*(?:중지|정지)|퇴거|퇴장|철거|원상\s*복구|폐쇄|대집행|고발)/;
// 어겼다는 말 — “납부하지 않는 경우”처럼 돈을 안 낸 것은 넣지 않는다(요금 체납은 의무 위반과 다르다)
const VIOLATE = /위반|따르지\s*(?:아니|않)|이행하지\s*(?:아니|않)|지키지\s*(?:아니|않)|준수하지\s*(?:아니|않)|(?:신고|허가|등록|승인|조치|제출|보고|설치|신청)(?:를|을)?\s*(?:하지|받지)\s*(?:아니|않)|어긴|거부|불응|응하지\s*(?:아니|않)/g;
const OUTSIDE = Symbol('다른 법령의 조');
// 주던 지원을 멈추거나 돌려받는 것, 의원·직원 출장 제한 — 행정기관이 하는 제한·명령이어도 1단으로 올리지 않는다
const BENEFIT_BACK = /휴직|복직|전보|파견\s*근무|(?:반환|환수|반납)[^.]{0,12}?(?:을|를)\s*명|대부\s*받은|(?:수당|축하금|장려금|지원금|보조금|포상금|장학금|격려금|위로금|상금)[^.]{0,60}?(?:지급|반환|환수|중지|정지)|(?:지급|지원|보조)(?:을|를)?\s*(?:중지|정지|제한)|(?:반환|환수)(?:을|를)?\s*명|출장을?\s*제한|준공영제/;
// 공공시설 이용·입학·회원 가입 절차(“시설을 사용하고자 하는 자는 관장의 허가를 받아야”, “입학하고자 하는 사람은 등록하여야”)
const FACILITY_USE = /(?:입학|수강|관람|방문|출입|대관|견학)(?:[ㆍ·][가-힣]+)?하(?:려|고자)|회원으로\s*등록|(?:시설|강당|회관|센터|도서관|체육관|공연장|경기장|운동장|교육장|전시실|회의실|숙박|장비|물품)\s*(?:등)?(?:을|를)?\s*(?:[가-힣]+\s*)?(?:사용|이용)하(?:려|고자)|에서\s*이루어지는[^,]{0,30}하(?:려|고자)/;
const WHOLE =/이\s*조례(?:를|의\s*규정을|에서\s*정한\s*사항을)\s*위반/;
export const RIGHTS_TIER = { 1: '손봐야 할 수 있음', 2: '한번 살펴보기', 3: '대체로 괜찮음(참고)' };
export const RIGHTS_TODO = '소관 법률에 “조례로 정한다”는 조문이 있는지 확인하고, 있으면 그 조문을 조례 문장에 적어 두세요. 찾지 못하면 법무 담당 부서와 상의하세요.';

/**
 * 한 조례의 제재 문장들 — 어느 조를 어겼을 때 무엇이 따르는지
 * @returns [{ where: 제재 문장의 조·항, text: “과태료(50만원 이하)”, cite: 그 문장에 법 조문이 적혀 있는가, refs: [{ jo: '제4조', hang: '1' | null }] | ['*'] }]
 */
export function sanctionsOf(ord, st = structureOrdinance(ord)) {
  const out = [];
  if (ord.kind && !/조례/.test(ord.kind)) return out;
  for (const [i, a] of st.articles.entries()) {
    if (a.deleted || NOT_RULE_TITLE.test(String(a.title ?? '').trim())) continue;
    const label = ord.articles?.[i]?.label ?? a.units[0]?.key ?? '';
    for (const u of a.units) {
      if (u.deleted) continue;
      for (const raw of sentencesOf(u.text)) {
        const s = dropParen(raw);
        const m = s.match(SANCTION);
        if (!m) continue;
        if (/부과기준|징수\s*절차|이의(?:를)?\s*제기|권한의?\s*위임|위임한다/.test(s) && !/이하의\s*(?:과태료|과징금)/.test(s)) continue;
        const vs = [...s.matchAll(VIOLATE)];
        if (!vs.length) continue;
        // 문장에 적힌 조·항 — 자리와 함께
        const all = [];
        let cur = null, end = -9, prevJo = null;
        for (const t of s.matchAll(/제\s*(\d+)\s*조(?:의\s*(\d+))?|제\s*(\d+)\s*항/g)) {
          const gap = s.slice(end, t.index);
          // 다른 법령·조례의 조(“법 제10조”, “「○○ 조례」 제8조”)는 이 조례의 조가 아니다 — 뒤따르는 항까지 건너뛴다
          if (t[1] && /(?:」|법|법률|영|령|규칙|조례)\s*$/.test(s.slice(Math.max(0, t.index - 8), t.index))) { cur = OUTSIDE; prevJo = null; end = t.index + t[0].length; continue; }
          if (!t[1] && cur === OUTSIDE) { end = t.index + t[0].length; continue; }
          if (t[1]) {
            // “제4조부터 제7조까지”는 사이의 조도 넣는다
            if (prevJo && /^\s*부터\s*$/.test(gap) && !t[2] && +t[1] - prevJo.n < 30) for (let n = prevJo.n + 1; n < +t[1]; n++) all.push({ jo: `제${n}조`, hang: null, at: t.index, end: t.index, gap: '' });
            cur = `제${t[1]}조${t[2] ? `의${t[2]}` : ''}`;
            all.push({ jo: cur, hang: null, at: t.index, end: t.index + t[0].length, gap });
            prevJo = t[2] ? null : { n: +t[1] };
          } else {
            const last = all[all.length - 1];
            if (last && cur && last.jo === cur && last.hang === null && t.index - end <= 1) { last.hang = t[3]; last.end = t.index + t[0].length; } else all.push({ jo: cur ?? label, hang: t[3], at: t.index, end: t.index + t[0].length, gap });
          }
          end = t.index + t[0].length;
        }
        // 어긴 조 — “위반” 말 바로 앞(40자 안)에 적힌 조와, 그 조에 “,·및·또는·부터”로 이어 적힌 조들
        const refs = [];
        for (const v of vs) {
          let i = all.length - 1;
          while (i >= 0 && all[i].end > v.index) i--;
          if (i < 0 || v.index - all[i].end > 40 || /[.]/.test(s.slice(all[i].end, v.index))) continue;
          for (let k = i; k >= 0; k--) {
            if (!refs.includes(all[k])) refs.push(all[k]);
            if (!/^[\s,ㆍ·]*(?:및|또는|이나|나|와|과|부터|까지)?[\s,]*$/.test(all[k].gap) || k === 0) break;
          }
        }
        const money = m[1];
        const amount = money ? s.match(/(\d[\d,]*\s*(?:천|백|십)?만?\s*원)\s*(이하|이내)?의?\s*(?:과태료|과징금|이행강제금)/) : null;
        const text = money ? `${money}${amount ? `(${amount[1].replace(/\s+/g, '')}${amount[2] ? ` ${amount[2]}` : ''})` : ''}` : (m[2] ?? m[3]).replace(/(?:를|을|의)(?=\s*(?:취소|정지|철회|중지))/, '').replace(/\s+/g, ' ');
        // 제재 문장이 든 바로 그 조·항을 가리킨 것은 뺀다(“제9조에 따른 과태료”)
        const own = refs.filter((r) => !(r.jo === label && (!r.hang || u.key.startsWith(`${label}제${r.hang}항`))));
        const use = own.length ? own : money && /과태료|과징금/.test(money) && WHOLE.test(s) ? ['*'] : [];
        if (use.length) out.push({ where: u.key, text, cite: citesStatute(s), refs: use.map((r) => (r === '*' ? r : { jo: r.jo, hang: r.hang })) });
      }
    }
  }
  return out;
}
const sanctionHits = (g, sanctions) => (sanctions ?? []).filter((s) => s.where !== g.where && s.refs.some((r) => (r === '*'
  ? g.types.some((t) => t === 'ban' || t === 'duty')
  : r.jo === g.label && (!r.hang || !/제\d+항/.test(g.where) || g.where.startsWith(`${g.label}제${r.hang}항`)))));

/**
 * 후보에 근거와 단을 붙여 항목으로 — 조·항마다 한 줄. 찾은 줄은 지우지 않는다(문장에 법 조문이 적힌 것도 3단으로 보인다)
 * @param artLaws  Map(조 label → 그 조가 인용한 법률·시행령 이름들)
 * @param ordLaws  이 조례가 인용한 법률·시행령 이름들(목적 조 먼저)
 * @param delegating (이름) → 그 법령에 “조례로 정한다”가 있는가(true) / 없는가(false) / 본문을 받아 두지 않아 모름(null)
 * @param sanctions sanctionsOf(ord) — 어기면 따르는 불이익을 조 번호로 잇는다
 * @returns 항목 { …, tier: 1|2|3, why: 그 단에 둔 까닭(쉬운 말 한 줄), todo: 할 일(1단만), sanction: [{ where, text }] }
 */
export function rightsItems(cands, { artLaws = new Map(), ordLaws = [], purposeLaws = [], delegating = () => null, sanctions = [] } = {}) {
  const by = new Map();
  for (const c of cands) {
    const k = c.where;
    const g = by.get(k) ?? { where: c.where, label: c.label, title: c.title, who: null, types: [], sentences: [], hits: [], cited: [], paren: false };
    if (c.sentCite) g.cited.push(c); // 문장에 법 조문이 적혀 있다 — 적히지 않은 문장이 같은 항에 없으면 3단으로 보인다
    else {
      g.types = uniq([...g.types, ...c.types]).sort((x, y) => TYPE_RANK[x] - TYPE_RANK[y]);
      g.sentences.push(c.sentence);
      g.hits.push(...(c.hits ?? []));
      g.who ??= c.who;
      if (c.parenCite) g.paren = true;
    }
    by.set(k, g);
  }
  const out = [];
  for (const g of by.values()) {
    if (!g.sentences.length) {
      const types = uniq(g.cited.flatMap((c) => c.types)).sort((x, y) => TYPE_RANK[x] - TYPE_RANK[y]);
      const quoted = citedTextOf(g.cited[0].sentence);
      out.push({ kind: 'rights', where: g.where, title: g.title, text: snippet(g.cited[0].sentence, 0, 260), cite: types.map((t) => TYPE_WORD[t]).join('·'), target: RIGHTS_BASIS, who: g.cited.find((c) => c.who)?.who ?? '', more: g.cited.length - 1,
        verdict: 'check', low: true, laws: [], tier: 3, cited: quoted,
        why: `문장에 ${quoted || '법 조문'}${quoted ? eul(quoted.replace(/[」\s]+$/, '')).replace('을', '이').replace('를', '가') : '이'} 적혀 있습니다 — 그 조문이 이 내용을 조례에 맡겼는지만 확인하면 됩니다.`,
        reason: `${RIGHTS_ASK} — 이 문장에는 법령 조문이 적혀 있습니다. 그 조문이 이 내용을 조례에 맡겼는지 보세요.` });
      continue;
    }
    const inArt = artLaws.get(g.label) ?? [];
    const money = g.types.includes('money');
    const cite = g.types.map((t) => TYPE_WORD[t]).join('·');
    const base = { kind: 'rights', where: g.where, title: g.title, text: snippet(g.sentences[0], 0, 260), cite, target: RIGHTS_BASIS, who: g.who ?? '', more: g.sentences.length - 1 };

    // ── 단 ──
    const hitS = sanctionHits(g, sanctions);
    const first = purposeLaws.length ? purposeLaws : ordLaws;
    // 법률 근거가 조례에 어떻게 적혀 있는지 — 쉬운 말로
    const basis = inArt.length ? `이렇게 정해도 된다는 법률 조문이 이 문장에는 안 적혀 있습니다(같은 조의 다른 문장에 ${names(inArt)}).`
      : ordLaws.length ? `이렇게 정해도 된다는 법률 조문이 이 문장에는 안 적혀 있습니다(조례의 ${purposeLaws.length ? '목적 조' : '다른 조'}에 ${names(first)}만 적혀 있음).`
        : '이렇게 정해도 된다는 법률이 이 조례 어디에도 안 적혀 있습니다.';
    const paren = g.paren ? ' 괄호 안에 적힌 법 조문은 다른 내용을 설명한 말일 수 있어 근거로 치지 않았습니다.' : '';
    let tier, why;
    const moneyHit = g.hits.find((h) => h.type === 'money');
    if (moneyHit) {
      tier = 1;
      why = `${moneyHit.who ?? '과태료'}${eul(moneyHit.who ?? '과태료')} 직접 물리는 조항입니다 — ${basis}`;
    } else if (hitS.length) {
      const s = hitS[0];
      const r = s.refs.find((x) => x !== '*' && x.jo === g.label);
      const broke = r ? `${r.jo}${r.hang ? `제${r.hang}항` : ''}` : '이 조례';
      tier = 1;
      why = `${broke}${eul(broke)} 어기면 ${s.where}에 따라 ${s.text} 대상입니다${hitS.length > 1 ? `(불이익 조항 ${hitS.length}곳)` : ''} — ${basis}${s.cite ? ` ${s.where} 문장에는 법 조문이 적혀 있습니다.` : ''}`;
    } else if (g.hits.some((h) => h.admin) && BENEFIT_BACK.test(g.sentences.join(' '))) {
      // 주던 지원을 멈추거나 돌려받는 것, 의원·직원의 출장 제한 — 주민에게 새 불이익을 주는 것과 성격이 다르다
      tier = 2;
      why = '주던 지원을 멈추거나 돌려받는 것처럼 지원·대부·고용 관계 안의 조건을 정한 조항으로 보입니다 — 주민에게 새로 불이익을 주는 조항인지 살펴보세요.';
    } else if (g.hits.some((h) => h.admin)) {
      tier = 1;
      why = `행정기관이 주민·사업자에게 직접 ${g.types.includes('order') ? '명령하거나 출입·검사' : '제한·중지'}할 수 있게 한 조항입니다 — ${basis}`;
    } else if (g.hits.some((h) => h.permit) && FACILITY_USE.test(g.sentences.join(' '))) {
      // 공공시설을 쓰거나 강좌에 들어가려는 사람이 밟는 절차 — 허가·등록이라는 말을 써도 주민 일반에게 지우는 의무와는 다르다
      tier = 2;
      why = '공공시설을 쓰거나 강좌·모임에 들어가려는 사람이 밟는 절차로 보입니다 — 주민 누구에게나 지우는 의무인지 살펴보세요.';
    } else if (g.hits.some((h) => h.permit)) {
      tier = 1;
      why = `허가를 받거나 신고를 해야만 할 수 있게 한 조항입니다 — ${basis}`;
    } else if (g.types.includes('duty')) {
      tier = 2;
      why = '주민·사업자가 할 일을 정했지만, 어겼을 때의 불이익을 정한 조항은 이 조례에 안 보입니다.';
    } else if (/비밀|누설|목적\s*외/.test(g.sentences.join(' '))) {
      tier = 3;
      why = '비밀 유지나 목적 외 사용 금지처럼 여러 조례에 흔히 있는 조항입니다 — 어겼을 때의 불이익을 정한 조항은 이 조례에 안 보입니다.';
    } else {
      tier = 3;
      why = '하지 말라고 정했지만 어겼을 때의 불이익을 정한 조항은 이 조례에 안 보입니다 — 당부에 가까운 조항으로 보입니다.';
    }
    why += paren;
    const extra = { tier, why, ...(tier === 1 ? { todo: RIGHTS_TODO } : {}), ...(hitS.length ? { sanction: hitS.map((s) => ({ where: s.where, text: s.text })) } : {}) };

    if (inArt.length) {
      out.push({ ...base, verdict: 'check', low: true, laws: inArt, ...extra, reason: `${RIGHTS_ASK} — 이 문장에는 근거가 적혀 있지 않고, 같은 조의 다른 문장이 ${names(inArt)}${inArt.length > 1 ? '을' : '을(를)'} 인용했습니다. 그 조문이 이 내용까지 조례에 맡겼는지 보세요.` });
    } else if (ordLaws.length) {
      const d = first.map(delegating);
      const note = d.some((x) => x === true) ? ' 그 법령에는 조례로 정하게 한 조문이 있습니다.' : d.length && d.every((x) => x === false) ? ' 받아 둔 그 법령 본문에서는 “조례로 정한다”는 조문을 찾지 못했습니다.' : '';
      out.push({ ...base, verdict: 'check', low: true, laws: first, ...extra, ...(tier === 1 && note ? { why: why + note } : {}), reason: `${RIGHTS_ASK} — 이 조에는 근거 법령이 적혀 있지 않고, 이 조례는 ${purposeLaws.length ? '목적 조에서' : '다른 조에서'} ${names(first)}${first.length > 1 ? '을' : '을(를)'} 인용했습니다.${note} 그 법령이 이 내용까지 조례에 맡겼는지 보세요.` });
    } else {
      out.push({ ...base, verdict: money ? 'sure' : 'check', laws: [], ...extra, reason: `${RIGHTS_ASK} — 이 조례는 본문 어디에서도 법률·시행령을 인용하지 않았습니다.${money ? ' 과태료 같은 금전 제재는 그 바탕이 되는 의무에 법률 근거가 있어야 합니다.' : ''} 다른 법률이 맡긴 내용인지 소관 법률에서 확인하고, 근거가 있으면 조문에 적어 두세요.` });
    }
  }
  const RANK = { sure: 0, check: 1 };
  return out.sort((a, b) => a.tier - b.tier || RANK[a.verdict] - RANK[b.verdict] || (a.low ? 1 : 0) - (b.low ? 1 : 0));
}

/** 모두 몇 곳인지 — r.rights = [{ ordinance, items }] */
export const rightsCount = (groups = []) => (groups ?? []).reduce((n, g) => n + (g.items?.length ?? 0), 0);
/** 그 줄의 단 — 단이 없는 예전 검진 결과는 ‘고칠 것’만 1단, 나머지는 2단으로 본다 */
export const rightsTierOf = (x) => (x?.tier === 1 || x?.tier === 2 || x?.tier === 3 ? x.tier : x?.verdict === 'sure' ? 1 : 2);
/** 단별 수 — { t1, t2, t3, sure(1단 가운데 ‘고칠 것’) } */
export const rightsTiers = (groups = []) => {
  const n = { t1: 0, t2: 0, t3: 0, sure: 0 };
  for (const g of groups ?? []) for (const x of g.items ?? []) { n['t' + rightsTierOf(x)]++; if (x.verdict === 'sure') n.sure++; }
  return n;
};
/** 등급별 수 — { sure, check, low } */
export const rightsLevels = (groups = []) => {
  const n = { sure: 0, check: 0, low: 0 };
  for (const g of groups ?? []) for (const x of g.items ?? []) n[x.verdict === 'sure' ? 'sure' : x.low ? 'low' : 'check']++;
  return n;
};

/**
 * 건강검진(runCheckup)용 — 자치법규를 읽을 때마다 add, 법령을 다 맞댄 뒤 groups(laws)로 자치법규별 묶음.
 * 이 묶음에서 난 오류는 검진의 다른 결과에 번지지 않게 삼킨다.
 */
export function rightsCollector() {
  const seen = [];
  return {
    add(ord, meta) {
      try {
        const cands = rightsCandidatesOf(ord);
        if (!cands.length) return;
        // 이 조례가 인용한 법률·시행령 — 조마다, 그리고 목적 조
        const artLaws = new Map(), ordLaws = [], purposeLaws = [];
        for (const c of citedLaws(ord)) {
          if (!statuteName(c.display)) continue;
          const label = c.article?.label ?? '';
          artLaws.set(label, uniq([...(artLaws.get(label) ?? []), c.display]));
          if (!ordLaws.includes(c.display)) ordLaws.push(c.display);
          if ((label === '제1조' || /^목적$/.test(c.article?.title ?? '')) && !purposeLaws.includes(c.display)) purposeLaws.push(c.display);
        }
        seen.push({ meta, cands, artLaws, ordLaws, purposeLaws, sanctions: sanctionsOf(ord) });
      } catch { /* 참고 묶음 — 건너뜀 */ }
    },
    /** @param laws runCheckup이 받아 둔 법령 Map(띄어쓰기 지운 이름 → { law } | null …) — 새로 조회하지 않는다 */
    groups(laws = new Map()) {
      const memo = new Map();
      const delegating = (display) => {
        const k = String(display ?? '').replace(/\s+/g, '');
        if (memo.has(k)) return memo.get(k);
        const law = laws.get(k)?.law;
        let v = null;
        if (law?.articles?.length) v = law.articles.some((a) => /조례로\s*정|조례로\s*달리|조례에\s*(?:따|의)/.test(a.text ?? ''));
        memo.set(k, v);
        return v;
      };
      const out = [];
      for (const s of seen) {
        try {
          const items = rightsItems(s.cands, { ...s, delegating });
          if (items.length) out.push({ ordinance: s.meta, items });
        } catch { /* 건너뜀 */ }
      }
      return out.sort((a, b) => a.ordinance.name.localeCompare(b.ordinance.name, 'ko'));
    },
  };
}
