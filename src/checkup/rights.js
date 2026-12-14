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
 * 세 단(tier) — 찾은 줄은 하나도 지우지 않고 단과 자리로만 가른다(2026. 11. 30. 사용자 결정).
 * 보고서 칸은 1·2단 모두 ‘확인 필요’, 3단은 ‘참고’다. 이 검사는 전수 점검 전이라 ‘고쳐야 함’(빨강)에는 두지 않는다(2026. 12. 1.).
 *   1단(확인 필요의 맨 앞)    어기면 불이익이 따르는 것 — 같은 조례의 제재 문장(과태료·과징금·가산금·이행강제금, 허가·등록 취소·정지,
 *                             사용 중지·퇴거·철거)이 그 조를 조 번호로 가리킨다. 또는 그 자체로 돈을 물리거나(과태료·부담금), 허가·신고를
 *                             받아야만 할 수 있게 하거나, 행정기관이 직접 명령·제한·출입검사를 하는 것
 *   2단(확인 필요)            주민·사업자가 할 일을 정했지만 어겼을 때의 불이익을 정한 조항이 그 조례에 보이지 않는 것
 *   3단(참고)                 불이익 없는 금지(당부에 가까운 조항), 비밀 유지 같은 흔한 조항, 문장에 법 조문이 적혀 있는 것
 *                             (예전에는 알리지 않던 것 — 적힌 조문이 다른 뜻일 수 있어 이제 여기에 보인다)
 *                             위임 문제가 아닌 꼴(2026. 12. 1.) — 지우지 않고 까닭 한 줄(why)과 근거(ground, 보고서 ‘자세히’)를 붙여 참고로:
 *                               공공시설 운영상 제한(개방·이용 시간, 출입·이용 제한·정지 — 불이익 조항이 가리키지 않을 때만),
 *                               법률이 직접 정한 의무·과태료를 옮겨 적은 것, 지방자치법 제156조제2항·제34조제1항이 조례에 맡긴 과태료
 *                               (범위를 넘으면 1단), 제재 없는 선언·당부형 금지
 *                             「질서위반행위규제법」은 부과·징수 절차의 근거라 법률 근거로 치지 않는다. 정의 조항에만 나온 법률도 근거 후보로 들지 않는다.
 *   괄호 안에만 법 조문이 적힌 문장은 근거가 적힌 것으로 치지 않고 위 기준대로 단을 정한다(개인형 이동장치 조례 제3조제3항 놓침 사례).
 * 전수 점검(2026. 12. 1. 대전·서구 492건, regulation-review/정확도측정_2026-11/권리제한_대전서구_전수점검.md) 뒤 더한 것 — 모두 지우지 않고 참고로, 까닭 한 줄과 ‘자세히’ 근거:
 *   deleg   조례가 인용한 법률의 “조례로 정하는 바에 따라”·업무규정·공급규정 줄이 조례 주제와 조 제목으로 이어지거나, “대통령령은 조례로 본다” 준용
 *           (행정기관의 명령·제한은 주제 낱말이 아닌 조 제목 낱말까지 맞아야 1단에서 내린다)
 *   selfRel 지원·위탁·계약·신청 관계(지급받은·지정된·협약·금고·보험·수리업체 …, 지원·포상금·준공영제·보험 조례의 혜택 받는 쪽, 주던 지원의 중지·반환)
 *   staff   공사감독자·공인관리자·관제요원·상담원·당선인 같은 행정 쪽 사람, 조례가 “시가 관리·운영하는 시설”로 정의한 곳의 운영자
 *   council 의회 내부 조례 전체   declare 조 제목이 책무·기본원칙이고 노력·협력·억제 같은 말이 있는 것
 *   놓침 막기: 같은 조 다른 항·같은 문장의 “불응할 경우 강제 철거”도 불이익으로 잇고(1단), ‘누구든지’가 방치·설치·반입·주차 같은
 *   구체적 행위를 막으면 불이익 조항이 없어도 2단(이런 문장은 selfRel·declare·deleg로 내리지 않는다).
 * 근거 후보(2026. 12. 1. 사용자 사례 1~7 — “거의 다 어딘가에 근거가 있는데 못 찾는 것”):
 *   인용 법령에서 조례 위임 조문 색인(delegationSourcesOf().index — “조례로 정한다·조례로 정하는 바에 따라” 문장, 업무·공급규정에 정할 사항의 각 호,
 *   “제○조부터 제○조까지의 규정에 준하여 … 조례” 줄이 가리킨 조)을 만들고, 조례 조항의 핵심 낱말(사용·점용·신고·중지·원상회복·반입·징수·계량·매매 …)과
 *   대상 낱말이 한 문장에 함께 겹치면 근거 후보로 본다(delegCandidates). 후보가 있으면 참고로 내리고 ‘자세히’에 후보 조문을 보인다.
 *   불이익 조항(과태료·취소·철거 …)이 가리키는 조와 ‘누구든지’ 구체적 금지는 내리지 않고 후보만 보인다. 준용 범위 안 조문과 같은 문장(mirrorGround)은 더 확실한 근거다.
 *   시가 설치한 처리시설(광역시설·매립장·소각장)의 반입·이용 제한은 공공시설의 이용 조건(지방자치법 제161조제2항)으로 본다.
 * 전국 공통으로 다듬은 것(2026. 12. 2. 서울·수원·경산 재점검 155건, regulation-review/정확도측정_2026-11/권리제한_재점검_2026-12-02.md):
 *   대전 조례 문형에 맞춘 낱말 목록으로는 다른 지역 1단 정밀도가 10%대였다. 낱말을 더 늘리지 않고 세 가지를 따로 판단한다. 모두 지우지 않고 참고로, 까닭과 근거를 붙인다.
 *   대상(누구에게, rights-context.js targetRelation)  명령·의무를 받는 쪽을 문장의 “○○에게”·주어, 같은 조의 다른 문장, 조례의 정의 조항에서 찾는다.
 *           산하기관(공사·공단·재단을 세운 조례의 감독 조항, 받는 쪽이 재단·진흥원·출연기관), 위탁·대행, 보조·지원, 계약·임대차, 공공시설 점용·사용 허가,
 *           시설 조례의 운영자 — 주민 일반에게 지운 것이 아니다. 조례가 그 낱말을 주민 쪽(소유자)으로 정의했거나 넓은 말(사업자)이면 묶지 않는다.
 *   출처(법이 직접 정함, directOrder)  법률이 지방자치단체의 장에게 직접 준 명령·제한·검사 권한을 거의 그대로 옮긴 문장. 장관만의 권한은 아니다.
 *           조례가 “다음 각 호”로 든 사유가 법률보다 많으면 내리지 않고 1단에 그 까닭을 적는다(서울 사회복지시설 조례 제9조의2).
 *           과태료: 지방자치법 제156조제2항(5배의 범위·3배에 해당)·제34조(이 조례를 위반한 자, 각 호에 적힌 조) 범위 안이면 참고, 부과·징수 절차만 적은 문장도 참고.
 *   성격(시설 이용, facilityNature)  시가 주는 것을 멈추는 것(개방·공급·수거)과, 시설 조례 안에서의 이용 제한(출입·주차·행사·퇴장)·이용자 사용허가·사용료.
 *           급수 정지는 내리지 않는다(수도법이 공급 거절 사유를 좁게 정함). 시설·공원 안이라도 ‘누구든지’ 금지에 불이익이 붙으면 2단(placeBan).
 *   조례가 아닌 규정·기준(이름에 ‘조례’가 없는 훈령·예규)은 참고.
 *   놓침 막기(groundFits): 근거 줄(위임 조문·근거 후보)이 맨 먼저 말하는 것이 조례의 그 조나 조례 이름에 없으면 주제가 다른 줄이다. 근거로 치지도 후보로 보이지도 않는다
 *           (경산 공중화장실 조례 제5조 설치기준 ↔ 비상벨 항). 여러 줄이 이어지면 그 조의 낱말이 가장 많이 든 줄을 보인다.
 * verdict·low는 예전 그대로 둔다(의견 열쇠·기록이 바뀌지 않게): 조례 어디에도 법률 인용이 없으면 check, 다른 곳에 있으면 low,
 *   인용이 전혀 없는데 과태료·과징금을 정하면 sure(1단의 맨 앞 — 칸은 그래도 ‘확인 필요’).
 * 손으로 확인한 근거 표(2026. 12. 2., config/rights-basis.json·rights-basis.js — 대전·서울·부산·수원 1·2단 211건을 하나씩 판정):
 *   manual  조례가 인용한 법령의 조문을 사람이 원문으로 확인해 표에 적은 것(법령명·조문·원문 한 줄·핵심어). 그 법령을 인용하고
 *           핵심어 묶음이 그 조에 모두 있으면 참고로 내리고 “근거: 「법」 조”를 보인다. 조례가 더한 기한·대상(notIf)이나
 *           ‘누구든지’ 금지(표에 anyone이 아닌 줄), 상한을 넘은 과태료는 내리지 않는다.
 *   일반 규칙은 표의 rules에 근거 칸(① 법령 원문 ② 법제처 의견제시 ③ 대법원 판례)과 함께 적고, lower: true일 때만 쓴다.
 *   근거가 ‘우리 판단’뿐인 규칙은 lower: false — 그 꼴은 ‘자동 판정이 어려운 것’에 그대로 남는다. 표가 없으면 아무것도 내리지 않는다.
 */
import { structureOrdinance } from '../ordinance/structure.js';
import { citedLaws } from '../impact/citations.js';
import { snippet } from '../bill/text.js';
import { rightsContextOf, targetRelation, facilityNature } from './rights-context.js';
import { manualBasis, manualText, ruleLowers, ruleBasis } from './rights-basis.js';

export const RIGHTS_BASIS = '지방자치법 제28조제1항 단서';
export const RIGHTS_ASK = `법률 위임 근거를 확인하세요(${RIGHTS_BASIS})`;

// 법률·시행령·시행규칙 이름인가(조례·규칙·훈령은 법률 근거가 아니다)
const statuteName = (n) => /(?:법|법률|(?<!요)령|시행규칙)$/.test(String(n ?? '').replace(/\s+/g, '')) && !/(?:조례|규정)\s*시행규칙$/.test(String(n ?? ''));
// 문장 안의 법령 인용 — 낫표 인용, 약칭(법·영) + 조 번호, “같은 법”
// 낫표 안이 그 지자체의 조례·규칙이면 법령이 아니다(「○○ 조례 시행규칙」). “근대문화유산법 제16조”처럼 줄여 부른 법 이름 + 조 번호도 인용이다
const CITE_IN = /「(?![^「」]*(?:조례|규정|규칙)\s*시행규칙」)[^「」]*(?:법|법률|령|시행규칙)」|(?<![가-힣])(?:법|영|시행령|시행규칙|법\s*시행령|법\s*시행규칙)\s*제\s*\d+\s*조|[가-힣]{2,}(?<!방|용|수|기|요|문|해)법\s*제\s*\d+\s*조|(?:같은|(?<![가-힣])동)\s*(?:법|영)(?![인령원정률가-힣])/;
// 「질서위반행위규제법」은 과태료 부과·징수 절차의 근거일 뿐 위임 근거가 아니다 — 인용으로 치지 않는다
const PROC_LAW = /「\s*질서위반행위\s*규제법(?:\s*시행령)?\s*」(?:\s*제\s*\d+\s*조(?:의\s*\d+)?(?:\s*제\s*\d+\s*항)?)?/g;
const PROC_NOTE = '「질서위반행위규제법」은 부과·징수 절차의 근거이고 위임 근거는 아닙니다.';
const citesStatute = (t) => CITE_IN.test(String(t ?? '').replace(PROC_LAW, ''));
// 괄호 안 글만 지운 문장 — 괄호 안에만 적힌 법 조문은 다른 것을 설명한 말일 수 있다
const dropParen = (s) => { let t = String(s ?? ''), p; do { p = t; t = t.replace(/\([^()]*\)/g, ''); } while (t !== p); return t; };
/** 문장에 적힌 법 조문 글 — “「국민건강증진법」 제34조제3항”, “법 제94조” */
export const citedTextOf = (sentence) => {
  const t = String(sentence ?? '').replace(PROC_LAW, ''), m = t.match(CITE_IN);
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
const ADMIN = /(?:시장|도지사|지사|군수|구청장|교육감|교육장|지방자치단체|의회|의장|부의장|의원|위원회|협의회|심의회|심의위원회|자문단|추진단|지원단|위원장|부위원장|위원|간사|서기|공무원|직원|임직원|임원|이사|감사|공사|공단|재단|출연기관|출자기관|공공기관|행정기관|관계\s*기관|소속\s*기관|산하\s*기관|실ㆍ?국|부서|담당관|책임관|보호관|옴부즈만|감사관|감사기구|자치경찰|소방본부|사업소|본부|센터|진흥원|연구원|개발원|박물관|미술관|도서관|의료원|보건소|관리청|관리기관|주관기관|전담기관|감독기관|감독\s*기관|운영기관|검사기관|출납원|운용관|관리관|징수관|출납공무원|회계관|근무자|담당자|책임자|(?:허가|인가|승인|입안|지정|결정|처분|감독|임명|임용|징계|표창|부과)권자|인계자|인수자|발주자|발주기관|발주청|발주부서|공개대상기관|대상기관|운영대표자|집행기관)$/;
// 주어 글에 이런 말이 있으면 내부 사람(위원·임직원이었던 사람의 비밀 유지 등)
const INSIDER = /직에\s*있었던|위원회의?\s*업무에\s*관여|위원이었던|임직원|공무원|회의에\s*참석한|위원ㆍ|연구단체/;
// 꾸밈말 없이 홀로 쓴 “관리자·운영자·대표자” — 그 조례가 정한 공공시설·기구를 맡은 쪽이다(“사유지의 소유자 또는 관리자”는 주민)
const OPERATOR = /^(?:이\s*경우\s*)?(?:제\d+조[^ ]*\s*(?:에\s*따른\s*)?)?(?:공인의\s*)?(?:각\s*)?(?:관리자|운영자|관리인|대표자|시설장|관리운영자)$/;
// 사람이 아닌 것 — 끝 글자가 ‘인·원·자’여도 사물이다
const THING = /(?:가이드라인|지침|기준|방침|공인|직인|공원|정원|지원|후원|재원|자원|승인|확인|디자인|민원|인원|글자|문자|숫자|규격|서식|기록물|회의|의안|안건|계획|예산|기금|회계|기존\s*사업장|투자\s*사업장|(?<![가-힣])정자)$/;
const ADMIN_UNIT = /(?:^|\s)(?:시|도|군|구|자치구|시ㆍ도|시ㆍ군|시ㆍ군ㆍ구|국가|정부)$/;
const FACILITY_TAIL = /(?:주차장|충전소|처리장|매립장|소각장|하치장|야적장|저장소|지식산업센터|물류센터|데이터센터|유통센터|쇼핑센터)$/;
const HEAD_TAIL = /(?:의\s*장|[가-힣]장)$/; // ○○의 장, 센터장·관장·소장·단장·이사장·동장 …
// 행정 쪽 사람·의회 사람(2026. 12. 1. 전수 점검) — 예전 ADMIN과 달리 줄을 지우지 않고 ‘참고’로 내린다(staff)
// 2026. 12. 8. 더함: 물품 검사원·검수원·출납원(물품관리 조례), 공인 보관자, 공청회·토론회 주재자 — 인용 법령 없는 경고 4,466건에서 본 것
const STAFF = /(?:금연지도원|공사감독자|공인관리자|공인관수자|관수자|관제요원|상담원|실무반원|심사보조자|당선인|공직자|공직자등|배심원|검사요원|실태조사자|사회자|선정\s*대리인|검사원|검수원|검수자|물품출납원|출납원|지출원|공인\s*보관자|주재자|민간운영자|계기관리자|점검자|책임감리원|점검요원|전담요원|관리요원|지도요원|조사요원|안전관리요원|상담요원|담당요원)$/;
// “공인의 날인은 공인 보관자가 … 날인하여야 한다”는 주어 자리에 ‘공인의 날인’이 오지만 지는 사람은 공인 보관자다.
// 이장·통장이 바뀔 때 전임자의 인계 의무는 행정 보조 조직 안의 일이다(이장의 임무와 실비변상 조례 ‘복무’)
const STAFF_PHRASE = /공영\s*주차장\s*관리자$|갈등\s*영향\s*분석을\s*(?:실시|실행|수행)(?:하는|한)[^,]{0,12}전문기관$|신고를?\s*접수\s*(?:받는|받은|한|하는)\s*(?:사람|자)$|(?:계기|인증기|무인민원발급기)\s*관리자$|(?:요금|사용료|이용료)을?\s*수납한\s*관리인$|주재한|주재하는|(?:업무를|업무에)\s*(?:처리하는|종사하는)|지원업무에\s*종사|피감기관|지역재난관리책임기관|^(?:시행문의\s*)?공인(?:의)?\s*(?:날인|사용|관리|보관)|(?:이장|통장|리장|반장)[이가]\s*(?:(?:그\s*)?직을\s*상실|교체|경질|결정|변경|바뀌|사임|해임|해촉|면직)[^,]{0,12}?(?:때|경우)(?:에는|에|는)?\s*(?:전임자|후임자)/;
// 스스로 맺은 관계(지원·위탁·시설 사용·신청) — 그 관계의 조건이지 주민 일반에게 지우는 의무가 아니다
const CONTRACT = /(?:수탁|위탁\s*받|위탁을\s*받|대행|보조사업|보조금|지원금|장학금|융자|지원\s*을?\s*받|지원대상|지원\s*대상|수혜|수급|신청|응모|참가|참여|출연|입주|입소|입교|입장|관람|이용|사용|대관|대여|임차|대부|차용|수강|교육생|수료|강사|회원|자원봉사|명예|수상|입상|선수|단원|출품|(?<!발)전시|입점|계약상대|계약\s*상대|낙찰|협약|인증\s*을?\s*받|지정\s*을?\s*받|선정된|선정\s*된|위촉|추천|후보|피추천|장학생|연구자|연구책임|용역|당사자|포상|대상자|기자|평가단|모니터|서포터즈|홍보대사|해설사|전세자)/;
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
  let wants = null;
  for (let i = toks.length - 1; i >= 0; i--) {
    const t = toks[i].replace(/[,ㆍ]+$/, '');
    // “… 미만인 자도 신고를 하여야 한다”의 ‘자도’도 주어다(의견제시 12-0065, 2026. 12. 14.)
    const m = t.match(/^(.*[가-힣)○])(은|는)$/) ?? t.match(/^(.*(?:자|사람|업자|소유자|사업자))(도)$/);
    if (!m) continue;
    // “설치하려는 경우에는”의 ‘하려는’은 주어가 아니다(의견제시 26-0082, 2026. 12. 14.)
    // “숙박업 신고를 하려는 자는 신고하려는 사항을 …”의 뒤 ‘신고하려는’은 다음 낱말을 꾸민다(의견제시 24-0050, 2026. 12. 14.)
    if (/려는$/.test(t) && /^[가-힣]+(?:을|를|에|과|와|의)$/.test(toks[i + 1] ?? '') && !/^(?:경우|때)/.test(toks[i + 1] ?? '')) continue;
    if (/려는$/.test(t) && /^(?:경우|때)/.test(toks[i + 1] ?? '')) {
      if (!wants) { let k = i; while (k > 0 && i - k < 8 && !/[,.]$/.test(toks[k - 1]) && !/(?:하며|하고|이며|으며|하되|한다|되며)$/.test(toks[k - 1])) k--; wants = { phrase: [...toks.slice(k, i), t.replace(/는$/, '')].join(' '), tail: t.replace(/는$/, '') }; }
      continue;
    }
    if (m[2] === '도') { /* 그대로 */ } else if (m[2] === '는' ? NOT_TOPIC_NEUN.test(t) || NOT_TOPIC_SHORT.test(t) : NOT_TOPIC_EUN.test(t)) continue;
    // 주어 앞 꾸밈말은 쉼표·앞 절 끝까지 (많아야 여덟 낱말)
    let j = i;
    while (j > 0 && i - j < 8 && !/[,.]$/.test(toks[j - 1]) && !/(?:하며|하고|이며|으며|하되|한다|되며)$/.test(toks[j - 1])) j--;
    const phrase = [...toks.slice(j, i), m[1]].join(' ');
    // “누구든지”가 이 주어보다 뒤에 있으면 그쪽이 가깝다
    if (who && head.lastIndexOf('누구든지') > head.lastIndexOf(t) && !/누구든지[^.]{0,60}?(?:있도록|있게|않도록|없도록)/.test(head)) break;
    // “건설사업자 등은”처럼 ‘등’만 따로 떨어진 주어는 앞 낱말이 끝말이다(2026. 12. 14., 의견제시 25-0316)
    return { phrase, tail: phrase.replace(/\s*등$/, '').trim().split(/\s+/).pop() ?? '' };
  }
  if (who) return { phrase: '누구든지', tail: '누구든지' };
  // 다른 주어가 없으면 “○○이 … 하려는 경우에는”의 ○○, 그것도 없으면 예전처럼 ‘하려는’ 꼴을 주어로 둔다(전국 저장본에서 허가 의무를 잃지 않게)
  if (wants !== null) {
    const cs = conditionSubject(sentence, at);
    if (cs) return cs;
    return wants;
  }
  return null;
}

/** 은·는 주어가 없는 의무 문장에서 “○○이(가) … 경우에는(때에는)”의 ○○ — 그 일을 하는 쪽. 의무 문장에만 쓴다 */
// (“관외 양봉인이 벌통을 설치하려는 경우에는 군수에게 신고하여야 한다”, 의견제시 26-0082. 2026. 12. 14.)
// 행정청의 제한ㆍ명령 문장(“장학생으로 선발된 사람이 … 때에는 지급을 정지할 수 있다”)의 주어로 쓰면 안 된다 — 거기서 ○○은 받는 쪽이다
export function conditionSubject(sentence, at) {
  const head = stripParen(sentence.slice(0, at)).replace(/^[\s①-⑳]+/, '');
  const ga = head.match(/^((?:[^\s,]+\s+){0,5}?[^\s,]*[가-힣)])(?:이|가)\s+(?=[^,]*?(?:경우|때)(?:에는|에도|에|는)?(?:\s|,|$))/);
  if (!ga || /(?:에게|에서|으로|로|와|과|의)$/.test(ga[1])) return null;
  // 꾸밈말은 경우절 끝까지 붙여 둔다 — “민간인이 위원으로 위촉되는 때”의 위촉처럼 관계를 알아보게(대전 산사태취약지역지정위원회 조례 제6조, 2026. 12. 14.)
  const rest = head.slice(ga[0].length), cut = rest.search(/(?:경우|때)(?:에는|에도|에|는)?(?:\s|,|$)/);
  const clause = (ga[0] + (cut < 0 ? '' : rest.slice(0, cut))).trim();
  return { phrase: clause || ga[1].trim(), tail: ga[1].trim().split(/\s+/).pop(), cond: true, subject: ga[1].trim() };
}

/** 주어의 갈래 — admin(행정기관·내부) / contract(지원·위탁·시설 사용 관계) / resident(주민·사업자 등) / thing(사람이 아님) */
export function subjectClass(subj, { residents = null, publics = null, ordName = '' } = {}) {
  if (!subj) return 'none';
  const tail = subj.tail.replace(/\s*등$/, '').trim(), phrase = subj.phrase;
  // 조례가 설치ㆍ운영하는 공공시설 자체가 주어(“통합관제센터의 장소와 시설은 …”, “승마장 시설은 …”)이면 시가 하는 일이다 — 주민 의무가 아니다
  // (조례 이름에 그 시설이 들어야 한다. 공동주택ㆍ사업장의 시설처럼 남의 시설은 아니다. 2026. 12. 12., 전국 저장본 57건)
  const own = phrase.replace(/\s+/g, '').match(/^([가-힣0-9]{2,20}?)(?:의)?(?:장소와|장소및)?시설물?$/)?.[1];
  if (own && ordName && /(?:센터|회관|복지관|체육관|도서관|박물관|미술관|기념관|문화관|승마장|훈련장|암벽장)$/.test(own) && ordName.replace(/\s+/g, '').includes(own)) return 'admin';
  if (/^(?:시|군|구|도|시장|군수|구청장|도지사)(?:와|과)\s*(?:모든\s*)?[가-힣]{0,4}(?:시민|군민|구민|도민|주민)$/.test(phrase.trim())) return 'admin';
  if (/개선을\s*요구\s*받은/.test(phrase) && /관광\s*(?:기념품|상품)/.test(ordName)) return 'contract';
  if (tail === '누구든지') return 'resident';
  if (THING.test(tail)) return 'thing';
  // ‘부설주차장’, ‘지식산업센터’는 기관의 장이나 행정기관이 아니라 시설이다(의견제시 18-0120ㆍ15-0066ㆍ15-0301, 2026. 12. 14.)
  if (FACILITY_TAIL.test(tail.replace(/\s+/g, ''))) return 'thing';
  if (/공인\s*(?:조례|관리|에\s*관한|규칙)/.test(ordName) && !/공인중개|공인회계/.test(ordName) && /기관(?:의\s*장)?$/.test(phrase.trim())) return 'admin';
  if (/(?:시|도|군|구)에\s*소속된\s*기관$/.test(phrase.trim())) return 'admin';
  // 공인(관인) 조례의 보관자ㆍ간수자ㆍ부서장, 공인을 갖거나 등록ㆍ폐기하려는 쪽 — 공인은 행정기관만 쓴다. 줄은 남기고 참고로(2026. 12. 14., 인용 법령 없는 경고에서 본 것)
  if (/공인\s*(?:조례|관리|에\s*관한|규칙)/.test(ordName) && !/공인중개|공인회계/.test(ordName) && /(?:보관자|간수자|관수자|부서장|(?:공인|관인)(?:을|를)\s*(?:갖|등록|폐기|재등록)[^,]{0,20}(?:자|사람))$/.test(phrase.trim())) return 'staff';
  // 시가 운영하는 통합관제센터를 방문ㆍ출입하려는 사람 — 시설 출입 관리의 조건이다. 줄은 남기고 참고로(개인정보 보호법 제29조ㆍ시행령 제30조제1항제7호의 물리적 조치를 시설 출입에 옮긴 것, 우리 판단, 2026. 12. 14.)
  if (/영상정보|CCTV|관제/.test(ordName) && /관제센터(?:를|에)?\s*(?:방문|출입)/.test(phrase)) return 'staff';
  // 인터넷시스템ㆍ홈페이지 조례의 민원인ㆍ아이디를 발급받은 사람ㆍ게시자 — 시스템을 쓰는 이용 관계의 조건, 줄은 남기고 참고로(2026. 12. 14.)
  if (/인터넷|홈페이지|전자민원/.test(ordName) && /(?:민원인|발급받은\s*(?:사람|자)|게시자|이용자)$/.test(phrase.trim())) return 'staff';
  // 주민참여 조례의 사업 주체 — 지원 사업을 신청하는 쪽(2026. 12. 14.)
  if (/주민\s*참여/.test(ordName) && /사업\s*주체$/.test(phrase.trim())) return 'contract';
  if (/야외\s*운동\s*기구/.test(ordName) && /관리주체$/.test(tail)) return 'staff';
  // 종량제 봉투ㆍ납부필증 판매인 — 조례로 판매를 대행하게 한 사람이다(폐기물관리법 제14조제7항). 준수사항은 대행 관계의 조건이라 참고로 남긴다. 과태료 문장은 그대로 본다(2026. 12. 13.)
  if (/폐기물|종량제|쓰레기/.test(ordName) && /(?:판매인|판매자|판매소|판매업소|판매업자|판매소를운영하는자)$/.test(phrase.replace(/\s+/g, '')) && !/용기/.test(phrase)) return 'staff';
  // 담배소매인 지정 사실조사를 의뢰받는 관련 기관ㆍ단체 — 조례로 정하는 바에 따라 사실조사를 의뢰받은 쪽이다(담배사업법 시행규칙 제7조제4항 단서ㆍ제5항). 참고로 남긴다(2026. 12. 13.)
  if (/담배\s*소매인/.test(ordName) && /(?:기관|단체|법인)$/.test(tail.replace(/\s+/g, ''))) return 'staff';
  // 감사반원ㆍ감독반 반원 — 행정이 꾸린 반의 사람이다(2026. 12. 13.)
  if (/(?:감사반원|감독반\s*반원|감독반원)$/.test(phrase.trim())) return 'staff';
  if (/공공시설\s*내/.test(ordName) && /관람석/.test(ordName) && /(?:운영자|주관\s*하는\s*(?:자|사람))$/.test(phrase.trim())) return 'staff';
  // 그 조례가 “관리자란 … 사용자협의회의 대표자를 말한다”처럼 주민 쪽으로 정의해 둔 말이면 주민이다
  if (residents?.has(tail) && OPERATOR.test(phrase.trim())) return 'resident';
  if (INSIDER.test(phrase) || OPERATOR.test(phrase.trim())) return 'admin';
  const last = tail.split(/\s+/).pop();
  if (PLACE_TAIL.test(last)) return 'resident';
  if (ADMIN.test(last) || ADMIN_UNIT.test(' ' + last) || ADMIN.test(tail)) return 'admin';
  // 선거의 후보자는 지원ㆍ포상 후보가 아니다(의견제시 25-0020)
  // 허가ㆍ승인ㆍ인가를 신청하려는 사람은 지원 신청인이 아니라 규제를 받는 쪽이다(“개발행위허가를 받으려는 자”, “공장의 설립 승인을 신청하려는 자”, 의견제시 17-0057ㆍ25-0269)
  const permitApplicant = /(?:허가|승인|인가|면허|등록|신고)(?:을|를)?\s*(?:받으려|받고자|신청하려|신청하고자|신청하는|신청한)/.test(phrase) && !/지원|보조|감면|장려|포상|보상|인증|지정/.test(phrase);
  if (CONTRACT.test(phrase) && !permitApplicant && !/대여\s*사업자|대여업자|임대\s*사업자|임대업자/.test(phrase) && !/선거[^\s]*\s*(?:의\s*)?후보자/.test(phrase)) return 'contract';
  if (HEAD_TAIL.test(tail)) return 'admin';
  if (!PERSON_TAIL.test(last)) return 'thing';
  // 예전에는 주민으로 보던 주어 가운데 행정 쪽 사람 — 줄은 남기고 참고로(staff)
  // “공사감독자 또는 공사감리자”처럼 앞 말이 행정 쪽 사람인 것도
  if (/관리주체$/.test(last) && /도로\s*터널|지하\s*차도|도시철도\s*시설/.test(ordName)) return 'staff';
  if (/축제|문화\s*행사/.test(ordName) && !/옥외\s*행사|안전\s*관리/.test(ordName) && /(?:추진\s*주체|주관\s*단체|주관\s*부서\s*및\s*단체|축제\s*운영자)$/.test(phrase.trim())) return 'staff';
  if (/행사\s*예산/.test(ordName) && /(?:행사\s*주체|행사\s*예산을\s*집행하는\s*자)$/.test(phrase.trim())) return 'staff';
  if (STAFF.test(tail) || STAFF.test(last) || STAFF_PHRASE.test(phrase) || STAFF.test(phrase.split(/\s+(?:또는|및)\s+/)[0])) return 'staff';
  // 조례가 “시가 관리·운영(위탁 포함)하는 시설”로 정의한 곳의 운영자·관리자 — 행정 쪽이다(최적관람석 조례의 ‘공연장등의 운영자’)
  if (publics?.size && [...publics].some((t) => phrase.includes(t)) && /(?:운영자|관리자|관리ㆍ운영하는\s*자|운영하는\s*자|주관하는\s*자)/.test(phrase)) return 'staff';
  return 'resident';
}

// ── 무엇을 정한 문장인가 ──
// 노력·협조 규정 — 강제하는 말이 아니다
const SOFT = /(?:노력|협조|협력|힘써|힘쓰|주의|이바지|존중|배려|적극|참여|동참|솔선|유의|성실|최선|함양|인식|관심)[^.,]{0,25}$/;
// 받는 쪽으로 적은 말(“보장받아야 한다”)·혜택을 받으려는 사람의 신청 절차 — 의무를 지우는 문장이 아니다
// “노인은 … 차별받지 않아야 한다”(고령친화도시 조례 기본이념, 전국 저장본 64건)도 받는 쪽의 권리 선언이다(2026. 12. 12.)
const PASSIVE = /(?:(?:보장|존중|보호|우대|존경|대우|지원|배려|예우)\s*받|보장되|존중되|보호되|우대되|제공되|차별(?:을)?\s*받지\s*않|차별되지\s*않)$/;
const BENEFIT = /(?:지원|보조|혜택|감면|경감|면제|포상|보상|보상금|장려금|수당|축하금|등록|지정|선정|인증|추천|발급|교부|열람|참여|참가|가입)(?:을|를)?\s*(?:받으려|받고자|신청하려|신청하고자|하려는|하려면|하고자|원하는)/;
const PERMIT = /(?:신고하|(?:허가|승인|인가|면허)를?\s*받|등록을?\s*하)$/;
const WANTS = /(?:희망하는|하려는|되려는|되고자\s*하는|하고자\s*하는|받으려는|받고자\s*하는|얻으려는|얻고자\s*하는)/;
const PAPER = /(?:제출|신청|첨부|기재|작성|날인|요청|청구)하$/;
const FUNDED = /(?:경비|보조금|지원금|사업비|운영비|재정)(?:을|를)?\s*(?:지원|교부|보조)\s*받(?:은|는)|지원을?\s*받(?:은|는)/;
// “거쳐야ㆍ갖춰야ㆍ지켜야”처럼 줄어든 꼴도(의견제시 25-0269, 2026. 12. 14.)
const DUTY = /(?:여야|해야|어야|아야|쳐야|춰야|켜야|져야|혀야|겨야|워야|와야|둬야|줘야)\s*(?:한다|하며|하고|합니다|할\s*것)|(?:을|를)\s*(?:진다|부담한다)/g;
const BAN = /(?:하여서는|해서는|되어서는|하여선|여서는|어서는|아서는|해서도|하여서도)\s*(?:아니\s*된다|안\s*된다|아니된다|안된다|아니\s*되며|안\s*되며)|(?<![가-힣])수\s*없(?:다|으며|고)|(?:하지|받지|되지)\s*못한다|(?:금지|제한)(?:한다|된다|하며|되며)|허용하지\s*(?:않는다|아니한다)/g;
const ONLY_IF = /(?:자|경우|때|사람|업자|업체)(?:에)?만\s[^.]{0,60}?(?:할\s*수\s*있다|수리한다|수리할\s*수\s*있다|허가한다|허가할\s*수\s*있다)/g;
const ADMIN_LIMIT = /(?:을|를)\s*(?:제한|금지|중지|정지|폐쇄)(?:할|하게\s*할|시킬)\s*수\s*있(?:다|으며|고)|(?:을|를)\s*(?:제한|금지)하여야\s*한다/g;
const ORDER = /(?:을|를|도록)\s*(?:명|명령)(?:할\s*수\s*있(?:다|으며|고)|하여야\s*한다|한다)|출입(?:하여|하게\s*하여)[^.]{0,60}?(?:조사|검사|점검|확인)(?:하게\s*)?(?:할|하게\s*할)\s*수\s*있/g;
// 가산금ㆍ연체금 — 사용료를 늦게 낸 데 물리는 돈도 법률 근거가 필요하다(의견제시 15-0193ㆍ11-0290, 2026. 12. 14.)
const MONEY = /(과태료|과징금|이행강제금|부담금|가산금|연체금)(?:[^.]{0,40}?(?:을|를))?\s*(?:부과(?:ㆍ징수)?(?:한다|할\s*수\s*있(?:다|으며)|하여야\s*한다|하며)|징수(?:한다|할\s*수\s*있다|하여야\s*한다)|물린다|내야\s*한다|납부하여야\s*한다)|(과태료|과징금|이행강제금)에\s*처한다/g;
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
  // ok가 { who, staff }를 내면 행정 쪽 사람에게 지운 것 — 줄은 남기고 ‘참고’로 내린다
  const scan = (re, type, ok) => { for (const m of flat.matchAll(re)) { let r = ok(m), staff = false; if (r && typeof r === 'object') { staff = !!r.staff; r = r.who; } if (r) out.push({ type, at: m.index, hit: m[0].replace(/\s+/g, ' '), who: r === true ? null : r, ...(staff ? { staff: true } : {}), ...(type === 'duty' && isPermit(flat.slice(0, m.index)) ? { permit: true } : {}), ...(type === 'order' || re === ADMIN_LIMIT ? { admin: true } : {}) }); } };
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
    // 공무원ㆍ위원이라도 정당 가입ㆍ퇴직 후 취업을 막는 것은 기본권 제한이다(의견제시 19-0344ㆍ17-0254ㆍ17-0141ㆍ14-0167, 2026. 12. 14.)
    if ((c === 'staff' || c === 'admin') && (/당적|정당에?\s*가입/.test(flat) || (/퇴직|전[ㆍ·]?\s*현직|전직/.test(flat) && /취업|임원|직원이?\s*될/.test(flat)))) return s.phrase;
    if (c === 'staff') return { who: s.phrase, staff: true };
    // 사람 아닌 주어로 적은 입지ㆍ설치 금지(“○○시설물에는 기계식주차장을 설치할 수 없다”) — 그 일을 하려는 사람을 막는다(의견제시 19-0094ㆍ18-0120ㆍ15-0066)
    if ((c === 'thing' || c === 'none') && /수\s*없/.test(m[0]) && /(?:설치|설립|건축|신축|증축|개축|사육|영업|개설|입점|이전)(?:을|를)?\s*(?:할|하지)\s*$/.test(flat.slice(0, m.index)) && !/지원|보조|위탁|사용허가|대관/.test(flat) && !(subj(m)?.tail && String(opt.ordName ?? '').replace(/\s+/g, '').includes(subj(m).tail.replace(/\s+/g, '')))) return '(그 일을 하려는 사람)'; // 조례가 두는 시설 자체(“야외 정자는 … 설치할 수 없다”)는 시가 하는 일
    // 주어 없는 금지(“… 행위를 하여서는 아니 된다”)는 상대가 정해지지 않은 것 — 내부 사람·관계 말이 문장에 없을 때만
    if (c === 'none' && /아니\s*된다|안\s*된다|아니된다|안된다/.test(m[0]) && !RELATION.test(flat) && !ADMIN.test(flat.slice(0, m.index).split(/\s+/).slice(-6).join(' ').replace(/[은는이가을를의에]$/, ''))) return '(주어 없음)';
    // 주어 없이 행위를 막는 문장(“군 관할 바다 전역에서는 골재채취를 금지한다”, “그 설치 개수를 제한한다”) — 누구의 행위든 막는다(의견제시 22-0114ㆍ21-0064, 2026. 12. 14.)
    // ‘국가지원지방도’의 지원은 지원 관계가 아니다. 사물 주어(“감염병이 발생한 가축은 … 신규 사육을 제한한다”)도 그 일을 하려는 사람을 막는다(의견제시 13-0028ㆍ11-0244ㆍ18-0199)
    const flatR = flat.replace(/국가지원지방도|지원지방도/g, '');
    if ((c === 'none' || (c === 'thing' && /(?:사육|영업|설치|건축|입지|증설|이전|개설|허가)(?:을|를)\s*$/.test(flat.slice(0, m.index)))) && /^(?:금지|제한|허용하지)/.test(m[0]) && /(?:을|를)\s*(?:원천적으로\s*)?$/.test(flat.slice(0, m.index)) && !RELATION.test(flatR) && !/심의|회의|안건|예산|지원|위원/.test(flatR)) return '(주어 없음)';
    // 장소를 두고 한 금지(“금연구역에서는 흡연을 할 수 없다”)
    if (c === 'none' && /수\s*없/.test(m[0]) && /(?:에서는|안에서|내에서)\s/.test(flat.slice(0, m.index)) && !RELATION.test(flat)) return '(주어 없음)';
    return false;
  });
  // “신고를 한 자만 영업을 할 수 있다”, “거리 기준에 맞는 경우에만 수리한다” — 요건을 덧붙여 나머지를 막는다(의견제시 25-0239ㆍ24-0131ㆍ26-0193, 2026. 12. 14.)
  scan(ONLY_IF, 'ban', () => (/지원|보조|감면|포상|보상|수당|선정|장학|위탁|사용허가|대관|이용/.test(flat) ? false : '(요건을 갖춘 사람만)'));
  scan(ADMIN_LIMIT, 'ban', (m) => {
    const s = subj(m), c = subjectClass(s, opt);
    if (c !== 'admin' && c !== 'none') return false;
    // 시설 사용·지원·위탁을 제한하는 것은 그 관계의 조건
    if (RELATION.test(flat)) return false;
    if (/(?:^|[^가-힣])(?:사건\s*)?조사$/.test(flat.slice(0, m.index).trim()) && /중지/.test(m[0])) return false;
    if (/집합건물/.test(opt.ordName ?? '') && /감독$/.test(flat.slice(0, m.index).trim()) && /중지/.test(m[0])) return false; // 행정청이 제 감독을 멈추는 것(2026. 12. 13.)
    if (/지급\s*대상(?:을|를)\s*제한|무분별한\s*설치를?\s*(?:억제|방지)|공공관리제(?:\s*(?:운영|시행))?(?:을|를)\s*중지/.test(flat)) return false;
    return s ? `${s.phrase}(행정청의 제한)` : '(행정청의 제한)';
  });
  scan(ORDER, 'order', (m) => {
    const s = subj(m), c = subjectClass(s, opt);
    if (c !== 'admin' && c !== 'none') return false;
    if (RELATION.test(flat)) return false;
    // 명령을 받는 쪽이 내부 사람(공무원·보관책임자·위촉한 대원)이면 주민에게 하는 명령이 아니다
    if (/위원의?\s*(?:불참|회피|퇴장|제척|배제)$/.test(flat.slice(0, m.index).trim())) return false;
    const to = flat.slice(0, m.index).match(/([가-힣]+)\s*(?:에게|에\s*대하여)[^,]*$/);
    if (to && (ADMIN.test(to[1]) || /(?:대원|단원|봉사자)$/.test(to[1]))) return false;
    const qwho = s ? `${s.phrase}(행정청의 명령·조사)` : '(행정청의 명령·조사)';
    if (/(?<!평가)(?:적용\s*대상|대상|소속|산하)\s*기관의\s*장\s*(?:에게|에\s*대하여)[^,]*$/.test(flat.slice(0, m.index))) return { who: qwho, staff: true };
    if (/담배\s*소매인/.test(opt.ordName ?? '') && /(?:기관|단체|법인)\s*등?\s*(?:에게|에\s*대하여)/.test(flat.slice(0, m.index))) return { who: qwho, staff: true };
    if (/지원|육성|위탁|장학/.test(opt.ordName ?? '') && !/소유자|점유자|업자|공급자/.test(flat) && /(?:보고|검사|감독|점검|평가)[^.]{0,25}결과[^.]{0,50}(?:시정|조치)$/.test(flat.slice(0, m.index).trim())) return { who: qwho, staff: true };
    return s ? `${s.phrase}(행정청의 명령·조사)` : '(행정청의 명령·조사)';
  });
  scan(DUTY, 'duty', (m) => {
    const s = subj(m) ?? conditionSubject(flat, m.index), c = subjectClass(s, opt);
    const b0 = flat.slice(0, m.index);
    if (s && /민원인$/.test(s.tail) && (/비밀번호[가를]?\s*노출되지\s*(?:않|아니\s*하?)\s*도록\s*하$/.test(b0) || /비밀번호를\s*(?:신청|입력|설정|등록)\s*하$/.test(b0))) return false;
    // 2026. 12. 12. 구체적 행위가 없는 ‘선량한 이용자ㆍ관리자로서의 의무’, 시가 준 행동요령을 따르라는 문장은 선언이다
    // “흡연자는 다른 사람에게 간접흡연의 피해를 입히지 않도록 하여야 한다” — 할 일이 정해지지 않은 당부다. 금연구역 흡연 금지 같은 구체적 금지는 따로 잡는다(2026. 12. 13., 전국 37건)
    if (s && /흡연자$/.test(s.tail) && /피해(?:를|가)?\s*(?:입히지|주지|없도록|끼치지)[^,]{0,6}하?$/.test(b0)) return false;
    if (/선량한\s*(?:이용자|관리자)로서의?\s*(?:의무|책임)를?\s*다\s*하?$/.test(b0) || /행동\s*요령에\s*따라\s*행동\s*하?$/.test(b0)) return false;
    if (/(?:지정서|인정서)를?\s*(?:[가-힣]{1,4}에게\s*)?(?:즉시\s*|지체\s*없이\s*)?반납하?$/.test(b0) && /해제|취소/.test(flat)) return false;
    // 물가대책위원회 등에 심의안건을 낸 기관ㆍ단체의 출석ㆍ제안설명 — 스스로 요청한 쪽의 절차(참고)
    if (/안건을\s*제출한\s*(?:부서\s*[ㆍ·]\s*)?기관/.test(flat) && /제안\s*설명을?\s*하$/.test(b0)) return { who: s ? s.phrase : '안건을 제출한 기관ㆍ단체', staff: true };
    if (s && /(?:주민|시민|군민|구민|도민)$/.test(s.tail) && /(?:책임과\s*(?:역할|의무)|역할과\s*책임)을\s*다\s*하?$/.test(b0)) return false;
    if (s && /부조리|부패|갑질|괴롭힘|부당행위|공익\s*(?:신고|제보)/.test(opt.ordName ?? '') && !/포상/.test(opt.ordName ?? '') && /(?:신고자|신고인|신고(?:를|을)?\s*하(?:는|려는|고자\s*하는)\s*(?:사람|자))$/.test(s.phrase)) return false;
    // 공공물을 쓰려는 사람이라도 허가·신고를 하게 한 문장은 남긴다(“공공하수도를 일시 사용하고자 하는 자는 시장에게 신고하여야 한다”).
    // 회관·공연장 같은 시설의 사용허가는 조 제목(RELATION_TITLE)에서 걸러 넣지 않는다
    if (s && /대학|아카데미/.test(opt.ordName ?? '') && /입학|이수|선발/.test(s.phrase) && /(?:등록(?:을)?\s*하?|절차를\s*밟|절차를\s*이행하?|신청하?)$/.test(b0.trim())) return false;
    if (c === 'contract' && PERMIT.test(flat.slice(0, m.index)) && !/위탁|수탁|보조|지원|대행|위촉/.test(s.phrase)) return s.phrase;
    if (s && c === 'resident' && /분석|시험|검사|검정|연구|진단|식물병원|농업기술|과학원/.test(opt.ordName ?? '') && /(?:(?:분석|시험|검사|검정|진단|감정)\s*등?(?:을|를)?\s*의뢰\s*(?:하려는|하고자\s*하는|하려고\s*하는|하는|한)\s*(?:자|사람)|(?:분석|시험|검사|진단)\s*의뢰\s*(?:인|자)|^의뢰\s*(?:인|자))$/.test(s.phrase.trim())) return false;
    if (s && /융자금|대출금/.test(flat) && /(?:통지서?|통보|명령)를?\s*받은\s*(?:자|사람)$/.test(s.phrase) && /(?:상환|반환|납부|반납)하?$/.test(b0.trim())) return false;
    if (s && c === 'resident' && /금융\s*기관$/.test(s.tail) && /융자금/.test(flat)) return { who: s.phrase, staff: true };
    if (c === 'staff') return SOFT.test(flat.slice(0, m.index + 2)) ? false : { who: s.phrase, staff: true };
    // 주어 없이 “○○을 하려는 경우에는 … 동의ㆍ허가를 받아야(확보하여야) 한다” — 그 일을 하려는 사람에게 지운 요건이다(의견제시 15-0139ㆍ15-0154ㆍ16-0177ㆍ17-0124, 2026. 12. 14.)
    // “구청장의 허가를 받아야”의 구청장은 주어가 아니다 — 행정청이 주어일 때만 뺀다(의견제시 16-0177ㆍ15-0154, 2026. 12. 14.)
    if ((c === 'none' || ((c === 'thing' || c === 'contract') && /려$/.test(s?.tail ?? ''))) && /(?:하려는|하고자\s*하는|하려고\s*하는)\s*경우(?:에는|에)?\s/.test(b0) && /(?:동의|허가|승인|인가|면허)(?:를|을)?\s*받$|(?:확보|설치)하$|갖추$/.test(b0.trim()) && !/(?:시장|군수|구청장|도지사|교육감|지방자치단체)(?:은|는|이|가)\s|(?:^|\s)(?:시는|군은|구는|도는)\s/.test(b0) && !RELATION.test(b0.replace(/개발행위|국가지원|입주자/g, ''))) return '(그 일을 하려는 사람)'; // 동의할 입주자는 입주 관계가 아니다(15-0154)
    // “공동주택 및 오피스텔의 부설주차장은 … 설치하여야 한다” — 시설을 짓는 사람에게 지운 기준이다(의견제시 15-0301, 2026. 12. 14.)
    if (c === 'thing' && /주차장|시설|건축물|주택/.test(s?.tail ?? '') && /부설|공동주택|건축물|오피스텔|다가구|사업장|민간|신축/.test(s.phrase) && /(?:설치|확보|갖추|설치하)$|설치기준에\s*따라\s*설치하$/.test(b0.trim()) && !/(?:시장|군수|구청장|도지사)(?:은|는|이|가)\s/.test(b0)) return '(시설을 설치하는 사람)';
    if (c !== 'resident') return false;
    // 주어 자리에 시설이 오고 하는 쪽이 행정청(“○○시설은 시장이 관리ㆍ운영하여야 한다”)이면 행정 의무다(2026. 12. 13.)
    if (/(?:시장|군수|구청장|도지사|교육감)[이가]\s+(?:직접\s*)?[가-힣ㆍ·]{2,8}(?:\s*(?:및|또는)\s*[가-힣ㆍ·]{2,8})?\s*하?$/.test(b0)) return false;
    // 지방자치단체 시설이 주어인 ‘○○시설은 … 개방하여야 한다’는 여는 쪽이 행정이다(2026. 12. 12., 전국 110건). 사유 시설·학교는 남긴다
    if (s && /시설$/.test(s.tail) && /개방하?$/.test(flat.slice(0, m.index).replace(/\s+/g, '')) && !/공동주택|주민공동시설|학교|민간|사립|부설|개방주차장|건축물|건축주|소유자/.test(flat)) return false;
    if (s && /조명시설$/.test(s.tail.replace(/\s+/g, '')) && /도로\s*조명|가로등|보안등|안전\s*조명/.test(opt.ordName ?? '') && !/시행자|허가|협의|인계|이관|설치하는\s*자|사업\s*지역|사업\s*부서|개별\s*사업/.test(flat)) return false;
    if (SOFT.test(flat.slice(0, m.index + 2))) return false;
    const before = flat.slice(0, m.index);
    // “지정받으려는 경우에는 … 허가를 받아야 한다”처럼 허가를 받게 한 것은 혜택 신청 절차가 아니다(전국 저장본, 2026. 12. 14.)
    if (PASSIVE.test(before) || (BENEFIT.test(before) && !isPermit(before))) return false;
    // 무엇을 하려는 사람이 내는 신청서·서류 — 절차를 적은 문장이다(“분석을 의뢰하고자 하는 자는 의뢰서를 제출하여야 한다”)
    if (WANTS.test(s.phrase) && PAPER.test(before)) return false;
    // “주민이 의견제출을 하려는 경우에는 의견제출서를 … 제출해야 한다” — 바라는 쪽의 신청 절차(대전 규칙 의견 제출 조례 제5조, 2026. 12. 14.)
    if (s.cond && /(?:하려는|하고자\s*하는|하려고\s*하는|신청하는|요청하는|하는)\s*$/.test(s.phrase) && /(?:제출|신청|첨부|기재|작성|표시|요청|청구)(?:하|해)?$/.test(before.trim())) return false;
    // 바라는 사람ㆍ되려는 사람이 내는 신청서ㆍ서약서 — 신청하는 쪽의 절차다(2026. 12. 13., 전국 180건)
    if (/(?:희망하는|요청하려는|되려는|되고자\s*하는|(?:기증|기탁|기부|청구|제안|의뢰|입사|체험|자문|매도)(?:을|를)?\s*(?:하려는|하고자\s*하는))/.test(s.phrase) && /(?:(?:제출|신청|첨부|기재|작성|요청|청구)하?|붙)$/.test(before)) return false;
    // 분쟁 조정을 원하는 사람의 신청서 — 동의 요건ㆍ비용을 더한 문장은 남긴다(2026. 12. 13.)
    if (/분쟁의?\s*조정을\s*원하는\s*(?:자|사람)$/.test(s.phrase.replace(/\([^)]*\)/g, '').trim()) && PAPER.test(before) && !/동의|분의|전원|대표자|기준에\s*따라|수수료|비용/.test(flat)) return false;
    // 지원금·보조금을 받으려고 내는 신청서·청구서 — 돈을 받는 쪽의 절차다(“운행자는 탑승비용 지원신청서를 작성하여 군수에게 제출하여야 한다”)
    if (/(?:지원|보조금|교부|지급|보전)\s*(?:신청서|청구서)(?:를|을)?[^.]{0,40}(?:제출|신청|청구)하$/.test(before)) return false;
    if (/(?:제외|포함|위촉|해촉|임명|선임|선정)하$/.test(before) || /책무(?:를|와)?\s*$/.test(before.replace(/[을를]\s*$/, '')) || /권리와\s*책무를\s*$/.test(before)) return false;
    if (FUNDED.test(before)) return false;
    return s.cond ? s.subject : s.phrase;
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
 * 조례가 행정기관이 맡은 시설로 정의해 둔 말 — “공연장등”이란 시가 관리ㆍ운영(위탁 포함)하는 공연장 … → Set{공연장등, 공연장}
 * 그 시설의 운영자·관리자에게 지운 의무는 행정 쪽 의무다(2026. 12. 1. 전수 점검, 최적관람석 조례)
 */
export function publicTermsOf(ord) {
  const out = new Set();
  const text = (ord.articles ?? []).map((a) => a.text ?? '').join(' ');
  for (const m of text.matchAll(/[“"]([가-힣ㆍ\s]{2,20})[”"]\s*(?:이?란|라\s*함은)\s*([^.]{0,200})/g)) {
    if (/(?:시|구|군|시장|구청장|군수|도|도지사)(?:가|이|에서)\s*(?:[^.]{0,30}?)(?:관리ㆍ운영|운영ㆍ관리|설치ㆍ운영|직접\s*운영|관리|운영)(?:\([^()]*\))?\s*(?:하는|하거나)/.test(m[2])) {
      const t = m[1].replace(/\s+/g, '');
      out.add(t);
      if (/등$/.test(t)) out.add(t.slice(0, -1));
    }
  }
  return out;
}

/**
 * 한 자치법규의 후보 문장 — 근거는 아직 보지 않는다
 * @returns [{ where: 조·항, label: 조, title, sentence, types: [갈래], who, sentCite: 그 문장이 법령을 인용하는가 }]
 */
export function rightsCandidatesOf(ord, st = structureOrdinance(ord)) {
  const out = [];
  const opt = { residents: residentTermsOf(ord), publics: publicTermsOf(ord), ordName: ord.name ?? '' };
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
export const RIGHTS_TIER = { 1: '확인 필요', 2: '확인 필요', 3: '참고' };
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
        // 조 번호 없이 “이에 불응할 경우 강제 철거할 수 있다” — 같은 조의 다른 항과 그 문장 자신에 잇는다(2026. 12. 1. 상수도 원인자부담금 조례 제14조 놓침)
        else if (!all.length && m[3] && /철거|원상\s*복구|대집행/.test(m[3])) out.push({ where: u.key, text: /강제\s*철거/.test(s) ? '강제 철거' : text, cite: citesStatute(s), refs: [{ jo: label, hang: null }], same: true });
      }
    }
  }
  return out;
}
const sanctionHits = (g, sanctions) => (sanctions ?? []).filter((s) => (s.same || s.where !== g.where) && s.refs.some((r) => (r === '*'
  ? g.types.some((t) => t === 'ban' || t === 'duty')
  : r.jo === g.label && (!r.hang || !/제\d+항/.test(g.where) || g.where.startsWith(`${g.label}제${r.hang}항`)))));

/**
 * 후보에 근거와 단을 붙여 항목으로 — 조·항마다 한 줄. 찾은 줄은 지우지 않는다(문장에 법 조문이 적힌 것도 3단으로 보인다)
 * @param artLaws  Map(조 label → 그 조가 인용한 법률·시행령 이름들)
 * @param ordLaws  이 조례가 인용한 법률·시행령 이름들(목적 조 먼저)
 * @param delegating (이름) → 그 법령에 “조례로 정한다”가 있는가(true) / 없는가(false) / 본문을 받아 두지 않아 모름(null)
 * @param sanctions sanctionsOf(ord) — 어기면 따르는 불이익을 조 번호로 잇는다
 * @param delegLines (이름) → 그 법령의 “조례로 정한다” 문장들. 주면 이 조의 내용(조 제목·문장의 낱말)과 이어지는 법령만 이름을 든다(2026. 12. 1.) — 안 주면 예전처럼
 * @returns 항목 { …, tier: 1|2|3, why: 그 단에 둔 까닭(쉬운 말 한 줄), todo: 할 일(1단만), sanction: [{ where, text }] }
 */
// 조의 내용을 나타내는 낱말 — 조 제목과 문장에서. 어느 조문에나 나오는 말은 뺀다
const LINK_STOP = new Set(['하여야', '한다', '하여서는', '아니', '된다', '경우', '다음', '어느', '하나', '해당', '해당하는', '따라', '따른', '사람', '등', '및', '또는', '시장', '조례', '규정', '사항', '필요한', '관한', '이하', '같다', '각', '호', '행위', '그', '밖에', '위하여', '대하여', '있다', '없다', '수', '때', '자', '것', '이', '말한다', '정한다', '정하는', '바에', '지방자치단체', '지방자치단체의', '장은', '누구든지']);
const linkWords = (t) => uniq(String(t ?? '').split(/[^가-힣]+/).map((w) => w.replace(/(?:으로|에서|에게|까지|부터|은|는|이|가|을|를|의|에|와|과|로|도)$/, '')).filter((w) => w.length >= 2 && !LINK_STOP.has(w)));
/** 그 법령의 위임 문장 가운데 이 조의 내용과 이어지는 것이 있는가 — 낱말 둘 이상이 한 문장에 함께 나오거나, 네 글자 이상 낱말 하나가 나오면. 애매하면 잇지 않는다 */
export function delegationLinked(title, sentence, lines = []) {
  const TITLE_STOP = new Set(['지원', '운영', '관리', '구성', '설치', '기준', '절차', '방법', '정의', '목적', '적용', '범위', '기능', '업무', '사업', '계획', '위원회']);
  const head = linkWords(title).filter((w) => !TITLE_STOP.has(w)), words = linkWords(`${title ?? ''} ${sentence ?? ''}`);
  return lines.some((l) => { const c = String(l).replace(/\s+/g, ''); const hit = words.filter((w) => c.includes(w)); return hit.length >= 2 || hit.some((w) => w.length >= 4) || head.some((w) => c.includes(w)); });
}

// 조례 문장과 법 한 줄을 맞댈 낱말 — 조 번호, 기관장, 금액, 흔한 말은 뺀다
const ACT_STOP = /^(?:하여서는|하여야|해서는|아니된다|된다|한다|있는|없는|하는|다음|각호|해당하는|어느|하나|경우|경우에는|따라|따른|의하여|지정된|자에게|사람에게|이하|이내)$/;
const actWords = (s) => linkWords(String(s ?? '').replace(/제\s*\d+\s*조(?:의\s*\d+)?(?:\s*제\s*\d+\s*항)?(?:\s*제\s*\d+\s*호)?/g, ' '))
  .filter((w) => !ACT_STOP.test(w) && !/과태료|부과|징수|구청장|시장|군수|도지사|본부장|서장|부과권자|위반|만원|천원/.test(w));
// 낱말이 그 줄에 나오는가 — “음주행위”는 “음주”로도 본다
const wordIn = (t, w) => t.includes(w) || (w.length >= 4 && /행위$/.test(w) && t.includes(w.slice(0, -2)));
const keyWord = (w) => w.length >= 4 || /구역$|지역$/.test(w);
/** 법 한 줄이 조례 문장을 거의 그대로 담는가 — 네 글자 이상 낱말(또는 “○○구역”)은 모두, 나머지까지 합쳐 80% 이상. 애매하면 아니다 */
const covers = (words, line) => {
  const key = words.filter(keyWord);
  if (!key.length || words.length < 2) return false;
  const t = String(line).replace(/\s+/g, '');
  return key.every((w) => wordIn(t, w)) && words.filter((w) => wordIn(t, w)).length >= Math.ceil(words.length * 0.8);
};
// 법 조문을 줄(항·호)로 — [{ line, hang }]
const lawLines = (text) => {
  let hang = 0;
  return String(text ?? '').replace(/(?<=[^\s(])\s*(?=[①-⑳])/g, '\n').split('\n').map((l) => {
    const c = l.trim().codePointAt(0);
    if (c >= 0x2460 && c <= 0x2473) hang = c - 0x245f;
    return { line: l, hang };
  });
};

/**
 * 조례의 과태료 문장이 가리키는 행위를 법률의 과태료 조문이 직접 정하고 있는가 — “금주구역에서 음주행위를 한 자” ↔ 「국민건강증진법」 제34조제3항제1호 “금주구역에서 음주를 한 사람”
 * 과태료를 받는 사람(“…한 자에게”) 앞의 행위 글을 법 과태료 조의 한 줄이 거의 그대로 담을 때만(covers). 애매하면 잇지 않는다.
 * @param fineArts [{ law, label, text }] — 조례가 인용한 법률의 ‘과태료’ 조
 * @returns { law, label, hang, cap(그 항의 상한 글자 “10만원 이하”) } | null
 */
export function directFine(sentence, fineArts = []) {
  const s = String(sentence ?? '');
  const act = s.split(/(?:자|사람|자동차|차량|운전자)(?:에게|에\s*대하여)/)[0];
  const words = actWords(act);
  for (const a of fineArts) {
    if (!/과태료/.test(a.text ?? '')) continue;
    const lines = lawLines(a.text);
    for (const { line, hang } of lines) {
      if (!covers(words, line)) continue;
      const head = lines.find((x) => x.hang === hang)?.line ?? '';
      const cap = head.match(/(\d[\d,]*\s*(?:천|백)?만?\s*원\s*이하)/)?.[1]?.replace(/\s+/g, ' ').trim() ?? '';
      return { law: a.law, label: a.label, hang, cap };
    }
  }
  return null;
}

/**
 * 조례의 금지·의무 문장을 법률이 직접 정하고 있는가 — 조례 “누구든지 금주구역에서 음주를 하여서는 아니 된다” ↔ 「국민건강증진법」 제8조의4제2항
 * 법률의 한 줄이 같은 꼴(금지↔금지, 의무↔의무)이고 조례 문장을 거의 그대로 담을 때만(covers). 애매하면 잇지 않는다.
 * “조례로 정한다”는 줄(위임)과 과태료·벌칙 조는 보지 않는다.
 * @param arts [{ law, label, title, text }] — 조례가 인용한 법률의 조
 * @returns { law, label, hang } | null
 */
export function directDuty(sentence, types = [], arts = []) {
  const ban = types.includes('ban'), duty = types.includes('duty');
  if (!ban && !duty) return null;
  const words = actWords(sentence);
  for (const a of arts) {
    if (/과태료|벌칙|양벌/.test(a.title ?? '')) continue;
    for (const { line, hang } of lawLines(a.text)) {
      if (/조례로\s*정/.test(line)) continue;
      const same = (ban && /(?:하여서는|해서는|여서는)\s*(?:아니\s*된다|안\s*된다)|(?<![가-힣])수\s*없다/.test(line)) || (duty && /(?:여야|해야|어야|아야)\s*한다/.test(line));
      if (same && covers(words, line)) return { law: a.law, label: a.label, hang };
    }
  }
  return null;
}

// ── 출처: 법률이 행정기관에 직접 준 권한을 옮겨 적었는가(2026. 12. 2. 서울·수원·경산 재점검) ──
// 권한을 주는 말 — “명할 수 있다·명하여야 한다·정지시킬 수 있다·검사하게 할 수 있다”
const POWER_LINE = /(?:명|명령|정지|제한|중지|금지|요구|검사|조사|확인)(?:할|하게\s*할|시킬)\s*수\s*있다|(?:명|명령)하여야\s*한다/;
const HO_LINE = /^\s*\d+(?:의\d+)?\.\s/;
const LOCAL_HEAD = /시ㆍ도지사|시장|군수|구청장|도지사|지방자치단체의\s*장|지방자치단체|교육감/;
/**
 * 조례의 명령·제한·출입검사 문장을 법률이 같은 말로 직접 정하고 있는가 — 「실내공기질 관리법」 제13조제3항, 「석면안전관리법」 제22조제4항
 * 법률의 한 줄이 권한을 주는 말이고 조례 문장을 거의 그대로 담을 때만(covers). 지자체 이름(own)은 맞대지 않는다.
 * 조례가 “다음 각 호”로 사유를 늘어놓았는데 그 수(ordHo)가 법률보다 많으면 more에 적는다 — 법에 없는 사유를 더한 것일 수 있어 내리지 않는다
 * (서울 사회복지시설 조례 제9조의2: 「사회복지사업법」 제22조의2에 없는 ‘수사·기소 중’을 더함)
 * @returns { law, label, hang, more: { ord, law } | null } | null
 */
export function directOrder(sentence, arts = [], { ordHo = 0, own = [] } = {}) {
  // “인정되면 ↔ 인정하면”처럼 끝말만 다른 것은 같은 말로 본다
  const words = uniq(actWords(sentence).filter((w) => !own.includes(w)).map((w) => stemOf(w)).filter((w) => w.length >= 2));
  const listed = /다음\s*각\s*호/.test(String(sentence ?? ''));
  if (words.length < 4) return null; // 낱말이 몇 없는 문장은 어느 조문과도 닮는다
  // 그 권한을 지방자치단체의 장이 갖는가 — 그 줄의 주체가 지자체장이거나, 같은 법이 그 조를 시ㆍ도지사에게 준용한다(“제42조를 준용한다 … 시ㆍ도지사로 본다”)
  const applied = (label) => arts.some((b) => /준용/.test(b.text ?? '') && LOCAL_HEAD.test(b.text) && lawLines(b.text).some(({ line }) => /준용/.test(line) && joRefs(line).includes(label)));
  for (const a of arts) {
    if (/과태료|벌칙|양벌/.test(a.title ?? '')) continue;
    const ls = lawLines(a.text);
    for (const [i, { line, hang }] of ls.entries()) {
      if (/조례로\s*정/.test(line) || !POWER_LINE.test(line) || !covers(words, line)) continue;
      // 장관·청장만의 권한이면 조례가 옮겨 적을 수 없다(준한 범위는 mirrorGround가 따로 본다)
      if (!LOCAL_HEAD.test(line.match(/^[^,]{0,120}?(?:장|지사|군수|교육감|단체|장관)(?:은|는|이|가)\s/)?.[0] ?? line.slice(0, 40)) && !applied(a.label)) continue;
      let lawHo = 0;
      for (let k = i + 1; k < ls.length && ls[k].hang === hang; k++) if (HO_LINE.test(ls[k].line)) lawHo++;
      return { law: a.law, label: a.label, hang, more: listed && ordHo > lawHo ? { ord: ordHo, law: lawHo } : null };
    }
  }
  return null;
}

// 사용료·이용료·수수료 같은 ‘○○료’를 내게 한 문장 — 지방자치법 제156조제1항이 조례로 정하게 한 것(과태료·가산금·보험료는 아니다)
const FEE_DUTY = /(?<!과태|보험|범칙)[가-힣](?:료|요금)(?:\s*등)?(?:을|를)\s*(?:[가-힣]+\s*){0,3}(?:납부하여야|납부해야|내야)/;
// 과태료를 새로 정하지 않고 부과·징수 절차만 적은 문장 — 금액도, 어긴 행위도 없고 의견제출·가산금·납부기한만 말한다(「질서위반행위규제법」이 직접 정한 절차)
const FINE_PROC = /가산금|의견\s*제출|납부\s*기한|독촉|서면으로/;
const FINE_ACT = /위반한|위반하여|위반\s*시|위반한\s*경우|(?:한|하는|아니한|않은)\s*(?:자|사람|경우)(?:에게|에\s*대하여|에는)/;
export const fineProcedure = (sentence) => {
  const t = String(sentence ?? '').replace(/납부하지\s*(?:아니|않)[^,.]{0,6}(?:경우|때)/g, '');
  return FINE_PROC.test(t) && !fineAmount(t) && !/\d+\s*배/.test(t) && !FINE_ACT.test(t);
};

// 공공시설 운영상 제한 — 개방·이용 시간, 출입·이용 제한·정지(시설 관리 조항). 사업장·배출시설처럼 주민이 가진 시설은 아니다
const PUBLIC_PLACE = /공원|광장|도서관|체육관|공연장|전시관|박물관|미술관|기념관|문화관|회관|운동장|경기장|수영장|야영장|캠핑장|휴양림|수목원|식물원|동물원|놀이터|산책로|등산로|청사|강당|생활관|수련관|복지관|공공\s*시설|공영\s*주차장|공공\s*체육시설/;
const PLACE_LIMIT = /(?:개방|이용|사용|출입|입장|관람|운영)\s*(?:시간|일)?(?:을|를|의)?\s*(?:제한|정지|중지|금지)|휴관|휴장|개방하지/;
const PRIVATE_PLACE = /사업장|영업|공장|배출시설|건축물|주택|점포|업소/;
// 시가 설치·운영하는 처리시설(2026. 12. 1. 폐기물 관리 조례 제5조제1항) — “제4조에 따라 설치한 광역시설”, 매립장·소각장·처리시설에 반입·이용을 제한하는 것.
// 법령이 정한 남의 시설(“설치승인을 받은 처리시설”, 처리업자)은 아니다
const CITY_FACILITY = /(?<![법령」]\s*)제\s*\d+\s*조(?:제\s*\d+\s*항)?에\s*따라\s*(?:(?:시장|구청장|군수|시|구)(?:이|가)\s*)?설치(?:ㆍ운영)?한[^.]{0,20}?시설|광역\s*시설|처리\s*시설|매립장|매립시설|소각장|소각시설|자원회수시설|선별장/;
const CITY_FACILITY_LIMIT = /(?:반입|이용|사용|출입)(?:을|를|의)?\s*(?:제한|정지|중지|금지|거부)/;
const PRIVATE_FACILITY = /설치\s*승인|허가를\s*받은|처리업|사업장|배출시설|배출자의\s*시설/;
export const facilityLimit = (sentence) => {
  const t = String(sentence ?? '');
  if (PUBLIC_PLACE.test(t) && PLACE_LIMIT.test(t) && !PRIVATE_PLACE.test(t)) return true;
  // 공중화장실 개방시간 제한(일반 규칙 facility-inside, 지방자치법 제161조제2항)
  if (ruleLowers('facility-inside') && /공중화장실/.test(t) && /개방\s*시간(?:을|를)?\s*제한/.test(t)) return true;
  return CITY_FACILITY.test(t) && CITY_FACILITY_LIMIT.test(t) && !PRIVATE_FACILITY.test(t);
};
const LAW161 = '지방자치법 제161조제2항: 공공시설의 설치와 관리에 관하여 다른 법령에 규정이 없으면 조례로 정합니다.';
// 시가 운영하는 시설을 손상한 사람에게 보수·변상을 명하는 것(2026. 12. 1. 사용자 판단, 도매시장 조례 제68조) — 업무규정 색인이 있는 조례에서만
const FACILITY_DAMAGE = /시설[가-힣]*(?:을|를)\s*(?:손상|훼손|파손|멸실)[^.]{0,40}?(?:보수|변상|원상\s*복구|수리)/;
// 재정 내부 관리 조례(2026. 12. 1. 사용자 판단, 수입증지 조례 제4조제1항) — 이름이 이렇고, 같은 조례에 행정 내부 사람이 나오며, 주어가 막연한 “…하려는 자”이면 내부 사무
const FIN_ORD = /수입증지|세입|세외수입|회계|금고|기금|출납|재무/;
const FIN_INSIDE = /소속\s*공무원|관리\s*책임자|부서의\s*장|본청\s*또는\s*소속\s*기관/g;
const VAGUE_WHO = /(?:하려는|하고자\s*하는|려는)\s*자$/;
const RESIDENT_WHO = /주민|시민|판매|구입|구매|매수|납세|납부/;
const LAW156_1 = '지방자치법 제156조제1항: 사용료·수수료 또는 분담금의 징수에 관한 사항은 조례로 정합니다.';

// 문장에 적힌 과태료 금액(원) — “50만원 이하”, “1천만원”, “300,000원”. 못 읽으면 0
const fineAmount = (t) => {
  const m = String(t ?? '').match(/(\d[\d,]*)\s*(천만|백만|십만|만|천)?\s*원/);
  if (!m) return 0;
  return +m[1].replace(/,/g, '') * ({ 천만: 10_000_000, 백만: 1_000_000, 십만: 100_000, 만: 10_000, 천: 1_000 }[m[2]] ?? 1);
};
/**
 * 조례 과태료의 일반 근거(지방자치법, 2026. 12. 1. 현행 조문 확인) — 조례에 법 인용이 없어도 근거가 있는 꼴
 *   제156조제2항: 사용료·수수료·분담금 징수를 부정하게 면한 자에게 면한 금액의 5배 이내, 공공시설 부정사용자에게 50만원 이하 과태료를 조례로 정할 수 있다
 *   제34조제1항: 조례를 위반한 행위에 조례로 1천만원 이하의 과태료를 정할 수 있다 — 이때는 과태료보다 그 과태료가 붙는 의무 조항이 쟁점이다
 * @returns { tier, why } | null — 범위를 넘으면 1단, 범위 안이면 3단
 */
const LAW156 = '지방자치법 제156조제2항: 사용료·수수료·분담금을 부정하게 면한 자에게는 면한 금액의 5배 이내, 공공시설을 부정사용한 자에게는 50만원 이하의 과태료를 조례로 정할 수 있습니다.';
const LAW34 = '지방자치법 제34조제1항: 조례를 위반한 행위에 1천만원 이하의 과태료를 조례로 정할 수 있습니다.';
export function generalFineBasis(sentence, { label = '', artText = '' } = {}) {
  const t = String(sentence ?? '');
  const proc = PROC_LAW.test(t) || /질서위반행위\s*규제법/.test(t) ? ` ${PROC_NOTE}` : '';
  PROC_LAW.lastIndex = 0;
  const OVER_TODO = '금액이 지방자치법이 정한 범위 안인지 원문에서 확인하세요.';
  // “5배 이내”, “5배의 범위”, “3배에 해당하는” — 사용료·수수료·분담금 같은 ‘○○료’를 부정하게 면하거나 감면받은 자, 내지 않고 쓴 자
  const times = t.match(/(\d+)\s*배\s*(?:이내|이하|의\s*범위|에\s*(?:해당|상당))/);
  const evade = /(?:[가-힣]*료|요금|분담금|부담금)[^.]{0,80}?(?:면한|면탈|감면\s*받은|납부하지\s*(?:아니|않)(?:하고|고))/.test(t)
    // 손으로 확인한 일반 규칙 fee-evasion(2026. 12. 2.) — “부정한 방법으로 … 사용료를 내지 아니한 자”도 징수를 면한 자다
    || (ruleLowers('fee-evasion') && /부정|거짓|사기/.test(t) && /(?:[가-힣]*료|요금)[^.]{0,20}?(?:을|를)\s*내지\s*(?:아니|않)/.test(t));
  if (evade && times) {
    return +times[1] <= 5
      ? { tier: 3, basisKind: 'law156', why: '지방자치법이 조례로 정하게 한 과태료로 보입니다.', ground: LAW156 + proc }
      : { tier: 1, basisKind: 'over', why: `지방자치법이 허용한 과태료 범위(5배 이내)를 넘는 것으로 보입니다.`, ground: `${LAW156} 이 조항은 ${times[1]}배입니다.${proc}`, todo: OVER_TODO };
  }
  const won = fineAmount(t);
  if (/(?:공공)?시설(?:을|물을)?\s*부정\s*(?:하게\s*)?사용/.test(t) && won) {
    return won <= 500_000
      ? { tier: 3, basisKind: 'law156', why: '지방자치법이 조례로 정하게 한 과태료로 보입니다.', ground: LAW156 + proc }
      : { tier: 1, basisKind: 'over', why: '지방자치법이 허용한 과태료 범위(50만원 이하)를 넘는 것으로 보입니다.', ground: LAW156 + proc, todo: OVER_TODO };
  }
  // 이 조례의 다른 조(의무·금지)를 어긴 행위에 물리는 과태료
  const OWN_REF = /(?<![법령」]\s?)제(\d+)조(?:의(\d+))?(?:제\d+항)?(?:제\d+호)?[^.]{0,40}?(?:위반|따르지\s*아니|이행하지\s*아니|하지\s*아니한|거부|방해)/g;
  let refs = uniq([...t.matchAll(/제(\d+)조(?:의(\d+))?(?:제\d+항)?(?:제\d+호)?[^.]{0,40}?(?:위반|따르지\s*아니|이행하지\s*아니|하지\s*아니한|거부|방해)/g)].map((m) => `제${m[1]}조${m[2] ? '의' + m[2] : ''}`)).filter((r) => r !== label);
  // “다음 각 호의 어느 하나에 해당하는 자에게는 500만원 이하의 과태료” — 어긴 조는 각 호에 적혀 있다(다른 법령의 조는 세지 않는다)
  if (!refs.length && won > 0 && /다음\s*각\s*호/.test(t) && artText) refs = uniq([...String(artText).matchAll(OWN_REF)].map((m) => `제${m[1]}조${m[2] ? '의' + m[2] : ''}`)).filter((r) => r !== label);
  // “이 조례를 위반한 자”처럼 조 번호 없이 조례 전체를 가리킨 과태료 — 금액이 적혀 있을 때만
  const whole = !refs.length && won > 0 && WHOLE.test(t);
  if (!refs.length && !whole) return null;
  if (won > 10_000_000) return { tier: 1, basisKind: 'over', why: '지방자치법이 허용한 과태료 한도(1천만원 이하)를 넘는 것으로 보입니다.', ground: LAW34 + proc, todo: OVER_TODO };
  return { tier: 3, basisKind: 'law34', refs, why: '조례 위반에 물리는 과태료입니다. 볼 곳은 그 의무 조항입니다.', ground: `${LAW34} 법률 위임이 필요한지는 과태료가 붙는 의무 조항(${whole ? '이 조례의 의무·금지 조항' : refs.join('·')})에서 보세요.${proc}` };
}

// ── 전수 점검(2026. 12. 1. 대전·서구 492건)에서 고친 갈래 — 틀린 줄은 지우지 않고 ‘참고’로 내리고 까닭 한 줄을 붙인다 ──
// B 법률이 조례에 맡긴 것: 조례가 인용한 법률의 “조례로 정하는 바에 따라”·“업무규정”·“공급규정” 줄, “대통령령은 조례로 본다”는 준용
const GENERIC_LAW = /^(?:지방자치법|지방재정법|지방회계법|지방공무원법|행정절차법|행정기본법|행정대집행법|민법|질서위반행위규제법|공유재산및물품관리법|지방세기본법|지방세징수법|개인정보보호법|국가재정법|지방공기업법)(?:시행령|시행규칙)?$/;
const DELEG_LINE = /조례로\s*정|조례로\s*달리|조례에서\s*정|조례가\s*정하는|조례에\s*따라|조례에\s*의하여/;
const RULE_LINE = /(?<![가-힣])업무규정|공급규정/; // “보안업무규정”은 도매시장·수도의 업무·공급규정이 아니다
const RULE_MENTION = /(?:업무규정|공급규정)(?:과|와|을|를|\s*및)[^.]{0,40}(?:첨부|제출)/;
const MIRROR = /(?:의\s*규정)?에\s*준하여|(?:을|를)\s*준용하여/;
const APPLY_AS_ORD = /[“"]대통령령[”"][^.]{0,60}?[“"][^”"]*조례[”"]\s*(?:으로|로)/;
// 조례 이름에서 주제가 아닌 말
const TOPIC_STOP = new Set(['조례', '관한', '관리', '운영', '설치', '지원', '기본', '촉진', '활성화', '진흥', '육성', '보호', '증진', '조성', '시장', '시설', '사업', '징수', '부과', '위한', '이용', '사용', '안전', '지정', '대한', '위원회', '수도', '시행', '설립', '활용', '보존', '처리', '방지', '개선', '발전', '구역', '제한', '등의', '등에', '규칙', '특별회계', '기금', '센터', '조직', '구성', '관리ㆍ운영', '설치ㆍ운영', '정비', '계획', '등록', '신고', '관리및', '사무', '평가', '심의', '위탁', '대행', '보조', '부담', '비용']);
/** 조례 이름의 주제 낱말 — “대전광역시 상수도급수 조례” → [상수도급수, 급수 …]. 지자체 이름과 흔한 말은 뺀다 */
export function topicWordsOf(name) {
  const toks = String(name ?? '').replace(/^\S*(?:특별시|광역시|특별자치시|특별자치도|도)(?=\s|$)\s*(?:\S+[시군구](?=\s))?/, '').split(/[\s,ㆍ·]+/)
    .map((w) => w.replace(/(?:조례|에\s*관한|의|에|및|등)$/g, '').replace(/[^가-힣]/g, '')).filter((w) => w.length >= 2 && !TOPIC_STOP.has(w));
  // 낱말 전체와, 세 글자 이상 끝부분(농수산물도매시장 → 도매시장). 두 글자 끝부분(상수도급수 → 급수)은 { short: true }로만
  const out = new Map();
  for (const w of toks) for (let i = 0; i <= w.length - 2; i++) {
    const s = w.slice(i);
    if (TOPIC_STOP.has(s) || out.has(s)) continue;
    out.set(s, { full: i === 0, short: i > 0 && s.length < 3 });
  }
  return [...out].map(([w, v]) => ({ w, ...v }));
}
// 조 제목에서 근거 줄과 맞댈 때 빼는 흔한 말
const GROUND_TITLE_STOP = new Set(['지원', '운영', '관리', '구성', '설치', '기준', '절차', '방법', '정의', '목적', '적용', '범위', '기능', '업무', '사업', '계획', '위원회', '의무', '책무', '준수사항', '준수', '조치', '신고', '등록', '보고', '제출', '승인', '허가', '신청', '납부', '제한', '금지', '명령', '사항', '다른', '변경', '시행', '부과', '징수', '관리자', '운영자', '이행', '사용', '이용', '시설', '시설물']);
// “제7조부터 제10조까지, 제12조” → [제7조 … 제10조, 제12조]
const joRefs = (t) => {
  const out = [];
  for (const m of String(t ?? '').matchAll(/제\s*(\d+)\s*조(?:의\s*(\d+))?(?:\s*제\s*\d+\s*항)?(?:\s*부터\s*제\s*(\d+)\s*조(?:의\s*\d+)?(?:\s*제\s*\d+\s*항)?\s*까지)?/g)) {
    out.push(`제${m[1]}조${m[2] ? `의${m[2]}` : ''}`);
    if (m[3]) for (let n = +m[1] + 1; n <= +m[3] && n - m[1] < 60; n++) out.push(`제${n}조`);
  }
  return out;
};
/**
 * 그 법령에서 조례에 맡긴 줄 — [{ law, label, title, hang, line, kind: 'deleg'|'rule' }]와 준용 [{ law, label, target: { label, title } }]
 * @param law { name, articles: [{ label, title, text }] }
 */
export function delegationSourcesOf(law) {
  const lines = [], applied = [], mirrors = [];
  for (const a of law?.articles ?? []) {
    for (const { line, hang } of lawLines(a.text)) {
      if (RULE_LINE.test(line)) lines.push({ law: law.name, label: a.label, title: a.title ?? '', hang, line, kind: 'rule' });
      else if (DELEG_LINE.test(line)) lines.push({ law: law.name, label: a.label, title: a.title ?? '', hang, line, kind: 'deleg' });
      // “제15조부터 제17조까지의 규정에 준하여 … 조례에 따라 … 조치를 할 수 있다”(자연환경보전법 제26조) — 준한 범위의 조를 함께 둔다
      if (DELEG_LINE.test(line) && MIRROR.test(line)) {
        const targets = uniq(joRefs(line.split(MIRROR)[0])).filter((jo) => jo !== a.label).map((jo) => law.articles.find((x) => x.label === jo)).filter(Boolean);
        if (targets.length) mirrors.push({ law: law.name, label: a.label, hang, line, targets: targets.map((t) => ({ label: t.label, title: t.title ?? '', text: t.text ?? '' })) });
      }
      if (/준용/.test(line) && APPLY_AS_ORD.test(line)) {
        const head = line.split(/준용한다/)[0];
        for (const jo of joRefs(head)) {
          const t = law.articles.find((x) => x.label === jo);
          if (t) applied.push({ law: law.name, label: a.label, hang, target: { label: t.label, title: t.title ?? '' } });
        }
      }
    }
  }
  // 조례 위임 조문 색인(2026. 12. 1.) — 근거 후보를 찾을 때 한 줄씩 맞댄다
  //   deleg  “조례로 정한다”·“조례로 정하는 바에 따라” 줄
  //   rule   업무규정·공급규정이 든 조의 모든 줄(“업무규정에 정할 사항은 다음 각 호와 같다”의 각 호까지)
  //   mirror “제○조부터 제○조까지의 규정에 준하여 … 조례” 줄이 가리킨 조의 줄(보여 주는 글은 위임 줄)
  const index = [];
  const hoOf = (l) => String(l).match(/^\s*(\d+)(?:의(\d+))?\./);
  const at = (label, hang, l) => { const h = hoOf(l); return `${label}${hang ? `제${hang}항` : ''}${h ? `제${h[1]}호${h[2] ? `의${h[2]}` : ''}` : ''}`; };
  for (const a of law?.articles ?? []) {
    // 과태료·벌칙 조는 위임 조문이 아니다
    if (/과태료|벌칙|양벌/.test(a.title ?? '')) continue;
    const ls = lawLines(a.text);
    // 업무규정·공급규정에 정할 사항을 늘어놓은 조(“업무규정에 정할 사항은 다음 각 호와 같다”)면 각 호까지, 아니면 그 말이 든 줄만
    const list = /업무규정|공급규정/.test(a.title ?? '') || ls.some(({ line }) => /(?:업무규정|공급규정)에\s*(?:정할|정하여야\s*할|포함하여야\s*할|포함될)\s*사항/.test(line));
    for (const { line, hang } of ls) {
      if (!line.trim()) continue;
      if (list || RULE_LINE.test(line)) index.push({ law: law.name, at: at(a.label, hang, line), whyAt: `${a.label}${hang ? `제${hang}항` : ''}`, title: a.title ?? '', line, show: line, kind: 'rule' });
      else if (DELEG_LINE.test(line)) {
        // 맞대는 글은 “조례”가 든 문장만(앞 문장을 받는 “이 경우 …”이면 앞 문장까지) — 한 항의 다른 문장 낱말로 잇지 않게
        const ss = line.split(/(?<=다\.)\s+/);
        const part = ss.map((x, i) => (DELEG_LINE.test(x) ? (/^\s*이\s*경우/.test(x) && i ? ss[i - 1] + ' ' : '') + x : '')).filter(Boolean).join(' ');
        index.push({ law: law.name, at: at(a.label, hang, line), title: a.title ?? '', line: part || line, show: line, kind: 'deleg' });
      }
    }
  }
  for (const m of mirrors) for (const t of m.targets) for (const { line } of lawLines(t.text)) {
    if (line.trim()) index.push({ law: law.name, at: `${m.label}${m.hang ? `제${m.hang}항` : ''}(${t.label} 준용)`, title: t.title, line, show: m.line, kind: 'mirror' });
  }
  return { lines, applied, mirrors, index };
}
// 근거 후보를 맞댈 핵심 낱말(조례 조항의 행위) — 사용자 지정 목록(2026. 12. 1.)
const CAND_ACT = ['사용료', '점용', '사용', '신고', '중지', '원상회복', '반입', '징수', '계량', '업무규정', '매매', '경매', '입찰', '납부'];
// 대상 낱말에서 빼는 흔한 말
const CAND_OBJ_STOP = /^(?:시설|시설물|사항|기준|경우|필요|관리|운영|해당|이상|이하|이내|기간|내용|방법|절차|대상|목적|사유|장소|지역|구역|일시|그밖|기타|각호|다음|상당한|별지|서식|제출|이용|정하는|정한|지방자치단체|조례|규칙|법률|대통령령|부령|시장|구청장|군수|도지사|시ㆍ도지사|특별시장|광역시장)$/;
// 같은 갈래의 말 — 경매·입찰은 업무규정의 ‘매매방법’
const ACT_ALIAS = { 경매: ['매매방법'], 입찰: ['매매방법'] };
const nspc = (x) => String(x ?? '').replace(/\s+/g, '');
/** 겹치지 않게 센 행위 낱말 — “사용료”가 있으면 “사용”은 따로 세지 않는다 */
const actsIn = (t) => { const hit = CAND_ACT.filter((w) => t.includes(w)); return hit.filter((w) => !hit.some((x) => x !== w && x.includes(w))); };
/**
 * 조례 조항의 근거 후보 — 인용 법령의 조례 위임 조문 색인(index)과 맞댄다. 애매하면 넣지 않는다
 *   행위 낱말(CAND_ACT) 하나와 대상 낱말(세 글자 이상 하나, 또는 둘) 이 같은 줄에 함께 나오거나, 행위 낱말 둘이 같은 줄에 나올 때
 *   법 이름에 든 낱말(하수도법의 ‘하수도’)은 대상 낱말로 치지 않는다
 * @returns [{ law, at, line, show, kind }] — 많아야 3개
 */
export function delegCandidates({ title = '', sentence = '' } = {}, { laws = [], sources = () => null, related = null } = {}) {
  const item = nspc(`${title} ${String(sentence).replace(/제\s*\d+\s*조(?:의\s*\d+)?(?:\s*제\s*\d+\s*항)?(?:\s*제\s*\d+\s*호)?/g, ' ')}`);
  const acts = actsIn(item);
  if (!acts.length) return [];
  // 대상 낱말은 조례 문장에서만(조 제목의 “건축물”처럼 넓은 말로 잇지 않게)
  const objs = linkWords(sentence).map((w) => w.replace(/(?:하고자|하려는|하는|하여|하고|한)$/, ''))
    .filter((w) => w.length >= 2 && !LINK_STOP.has(w) && !GROUND_TITLE_STOP.has(w) && !CAND_OBJ_STOP.test(w) && !/^제\d/.test(w) && !CAND_ACT.some((a) => w.includes(a) || a.includes(w)));
  const out = [];
  for (const n of laws) {
    const key = nspc(n);
    if (GENERIC_LAW.test(key)) continue;
    for (const e of sources(n)?.index ?? []) {
      if (related && !related(e)) continue; // 주제가 다른 줄은 후보로 들지 않는다
      const t = nspc(e.line);
      const a = acts.filter((w) => t.includes(w) || (ACT_ALIAS[w] ?? []).some((x) => t.includes(x))), o = uniq(objs.filter((w) => !key.includes(w) && t.includes(w)));
      if ((a.length && (o.some((w) => w.length >= 3) || o.length >= 2)) || a.length >= 2) {
        // 법 조의 제목에도 그 행위 낱말이 있으면(「하수도법」 제65조 ‘사용료 등’) 앞에 둔다
        const score = a.length * 2 + o.length + (e.kind === 'deleg' ? 0.5 : 0) + (acts.some((w) => nspc(e.title).includes(w)) ? 1 : 0);
        const old = out.find((x) => x.law === e.law && x.at === e.at);
        if (!old) out.push({ law: e.law, at: e.at, title: e.title, whyAt: e.whyAt ?? e.at.replace(/\(.*\)$/, ''), line: e.line, show: e.show, kind: e.kind, score });
        else if (score > old.score) old.score = score;
      }
    }
  }
  // 낱말이 많이 겹친 것부터 — 많아야 3개
  return out.sort((x, y) => y.score - x.score).slice(0, 3).map(({ score, ...x }) => x);
}
// 누가 정하는지를 말할 뿐인 낱말 — 근거 줄과 조례 조를 맞댈 때 뺀다
// 낱말 전체가 그 말일 때만 — “임시시장”은 시장(市長)이 아니다
const AUTH_WORD = /^(?:(?:특별|광역|특별자치)?시장|(?:특별자치)?도지사|지사|군수|구청장|[가-힣]*장관|[가-힣]*청장|대통령령|[가-힣]*부령|총리령|조례|규칙|지방자치단체|특별자치시|특별자치도|광역시|특별시|자치구|[가-힣]*관리청|행정청|[가-힣]*관청|허가청)$/;
// 조사를 뗀 낱말에서 풀이말 끝을 뗀다 — “배출되(는)·표시하(여)·인정되면” → 배출·표시·인정
const stemOf = (w) => w.replace(/(?:하여야|하여서|하려는|하고자|하거나|되거나|하였을|되었을|하면|되면|하며|되며|으며|하되|하는|하여|하고|하게|하지|한다|되는|된다|되어|한|할|된|함)$/, '').replace(/(?<=[가-힣]{2})[하되]$/, '');
// 조문 끝의 개정 표시(“[조제목 개정 2020. 1. 1.]”, “<개정 …>”)와 괄호 안 글은 내용이 아니다
const bareText = (t) => String(t ?? '').replace(/\[[^\]]*\]|<[^<>]*>|\([^()]*\)/g, ' ');
/**
 * 근거 줄(법률의 위임·업무규정 줄)이 말하는 낱말 — 순서대로. 조 번호·기관장·흔한 말은 뺀다
 * 법 이름에 든 낱말(공중화장실법의 ‘공중화장실’)은 그 법 어느 줄에나 나오니 inName으로 표시해 둔다
 */
export function groundWords(lawLine, law = '') {
  const key = nspc(law);
  const line = bareText(lawLine).replace(/^\s*(?:[①-⑳]|\d+(?:의\d+)?\.)\s*/, '').replace(/제\s*\d+\s*조(?:의\s*\d+)?|제\s*\d+\s*항|제\s*\d+\s*호|「[^」]*」/g, ' ');
  const out = [];
  for (const w of linkWords(line).map(stemOf)) {
    if (w.length < 2 || LINK_STOP.has(w) || CAND_OBJ_STOP.test(w) || AUTH_WORD.test(w) || /^(?:업무규정|공급규정|필요|범위|의한|위한|관하여|인정하면|불구|이경우|본다|한다|있다|부터|까지|에서|규정|본문|단서|전단|후단|각목|외에|외|정하|정한|스스|있으|하며|경우에|때에|다만|또한|그리고)$/.test(w) || /부령$|령으$/.test(w)) continue;
    if (!out.some((x) => x.w === w)) out.push({ w, inName: key.includes(w) });
  }
  return out;
}
/**
 * 놓침 막기(2026. 12. 2. 경산 공중화장실 조례 제5조) — 근거 줄이 정말 이 조의 내용을 말하는가.
 * 그 줄이 맨 먼저 말하는 것이 조례의 그 조(제목과 전문)나 조례 이름에 나와야 한다. 맨 앞 낱말, 그리고 법 이름에 없는 낱말 가운데 맨 앞 낱말 둘 다.
 *   “이동화장실의 설치기준 …은 조례로 정한다” → 이동화장실      “… 범죄 및 안전사고를 예방하기 위하여 … 비상벨 …” → 범죄
 *   “… 공중화장실등에 오물을 방치하는 행위 …” → 공중화장실등(법 이름)과 오물   “자전거 주차장의 관리ㆍ운영 …” → 자전거(법 이름)와 주차장
 * 나오지 않으면 주제가 다른 줄이다. 근거로 치지도, 후보로 보이지도 않는다(설치기준 조 ↔ 비상벨·이동화장실·금지행위를 조례에 맡긴 항).
 * 업무규정·공급규정에 정할 사항의 각 호처럼 짧은 줄(kind 'rule')과 준용(mirror)은 따로 낱말·문장을 맞대므로 그대로 둔다.
 */
export function groundFits(entry, { title = '', artText = '', ordName = '' } = {}) {
  if (!entry || entry.kind === 'mirror' || entry.kind === 'rule') return true;
  // 조례의 그 조가 이 법 조문을 조 번호로 적어 두었으면 더 볼 것 없이 이어진다(“법 제147조제1항제2호에 따른 납세의무자”)
  // “법”이 어느 법인지는 알 수 없으니 항까지 같을 때만(주차장 조례의 “법 제11조제2항” ↔ 자전거법 제11조제4항은 다른 조문이다)
  const jo = `${entry.label ?? ''}${entry.label && entry.hang ? `제${entry.hang}항` : ''}` || String(entry.at ?? '').match(/^제\d+조(?:의\d+)?(?:제\d+항)?/)?.[0];
  if (jo && /항$/.test(jo) && new RegExp(`(?:법|령|규칙|」)\\s*${jo}(?![의\\d])`).test(artText)) return true;
  const words = groundWords(entry.line, entry.law);
  if (!words.length) return false;
  const body = nspc(`${title} ${bareText(artText)}`), name = nspc(ordName);
  // 네 글자 이상이면 끝 글자 하나는 달라도 된다(신고포상금 ↔ 신고포상제)
  const has = (w) => { const stem = w.length >= 4 ? w.slice(0, -1) : w; return body.includes(stem) || name.includes(stem); };
  // 어느 조문에나 나오는 말(설치·관리·신고 …)은 그 줄이 말하는 것이 아니다
  const own = words.filter((x) => !GROUND_TITLE_STOP.has(x.w) && !CAND_ACT.includes(x.w));
  if (!own.length) return false;
  const heads = uniq([own[0], own.find((x) => !x.inName)]).map((x) => x.w);
  return heads.every(has);
}
/** 근거 후보를 보여 줄 글 — 「하수도법」 제65조제1항(“… 조례로 정한다”) */
export const candText = (c) => `「${c.law}」 ${c.at}(“${snippet(String(c.kind === 'mirror' ? c.show : c.line).replace(/^\s*(?:[①-⑳]|\d+(?:의\d+)?\.)\s*/, ''), 0, 90)}”)`;
/**
 * 법률이 “제○조부터 제○조까지의 규정에 준하여 … 조례에 따라/조례로” 맡긴 범위 안에, 이 조례 문장과 내용이 같거나 아주 비슷한 조가 있는가
 * — 조례 문장의 낱말을 그 조의 한 줄이 거의 그대로 담을 때만(covers). 애매하면 아니다(null)
 * @returns { kind: 'mirror', law, label, hang, line, target: { label, title } } | null
 */
export function mirrorGround(sentence, { laws = [], sources = () => null } = {}) {
  const words = actWords(sentence);
  for (const n of laws) {
    if (GENERIC_LAW.test(String(n ?? '').replace(/\s+/g, ''))) continue;
    for (const m of sources(n)?.mirrors ?? []) {
      for (const t of m.targets) {
        if (lawLines(t.text).some(({ line }) => !/조례로\s*정/.test(line) && covers(words, line))) return { kind: 'mirror', law: m.law, label: m.label, hang: m.hang, line: m.line, target: { label: t.label, title: t.title } };
      }
    }
  }
  return null;
}
/**
 * 이 조의 내용을 법률이 조례에 맡겼는가 — 애매하면 아니다(null)
 *   준용: 준용된 법 조의 제목이 이 조 제목의 낱말을 담음
 *   업무규정·공급규정: 그 줄이 조례 주제 낱말을 담음(조례가 곧 그 규정) — 행정기관의 명령·제한은 아래 조 제목 맞춤까지 필요
 *   조례로 정하는 바에 따라: 그 줄이 조례 주제 낱말과 이 조 제목 낱말을 함께 담음, 또는 네 글자 이상 주제 낱말이 이 조 문장과 그 줄에 함께 나옴
 * @param sources (법령 이름) → { lines, applied } (delegationSourcesOf)
 */
export function delegationGround({ title = '', sentence = '', admin = false } = {}, { ordName = '', laws = [], sources = () => null, related = null, rank = null } = {}) {
  const topic = topicWordsOf(ordName);
  if (!topic.length) return null;
  const head = linkWords(title).filter((w) => !GROUND_TITLE_STOP.has(w));
  const sent = String(sentence ?? '').replace(/\s+/g, '');
  const nsp = (x) => String(x ?? '').replace(/\s+/g, '');
  // 조 제목 낱말이 그 줄과 이어지는가 — 조례 주제와 같은 낱말(“공회전”)은 그 법 조의 제목에 있어야 하고, 두 글자 낱말 하나로는 잇지 않는다
  const isTopic = (w) => topic.some((t) => t.w.includes(w) || w.includes(t.w));
  let key = '';
  const titleHit = (lawTitle, t) => {
    // 법 이름에 든 낱말(폐기물관리법의 ‘폐기물’)은 어느 조 제목에나 나오니 잇는 말로 치지 않는다
    // 행정기관의 명령·제한은 주제 낱말이 아닌 조 제목 낱말까지 맞아야 한다(음식물류 수거용기 개선 명령)
    const hit = head.filter((w) => (isTopic(w) ? !admin && !key.includes(w) && nsp(lawTitle).includes(w) : t.includes(w)));
    return hit.some((w) => w.length >= 3) || hit.length >= 2;
  };
  let mention = null;
  for (const n of laws) {
    key = nsp(n);
    if (GENERIC_LAW.test(key)) continue;
    const src = sources(n);
    if (!src) continue;
    const lawTopic = topic.some((t) => !t.short && t.w.length >= 3 && key.includes(t.w));
    for (const a of src.applied) if (lawTopic && titleHit(a.target.title, nsp(a.target.title))) return { kind: 'apply', ...a };
    // rank를 주면 그 법에서 이어지는 줄을 모두 모아, 이 조의 낱말과 가장 많이 겹치는 줄을 고른다(먼저 나온 줄이 아니라)
    const found = [];
    const take = (l) => { found.push(l); return !rank; };
    for (const l of src.lines) {
      if (found.length && !rank) break;
      if (related && !related(l)) continue; // 주제가 다른 줄은 근거로 치지 않는다
      const t = nsp(`${l.title} ${l.line}`);
      // 업무규정·공급규정 줄은 두 글자 끝부분(급수)까지, 위임 줄은 낱말 전체나 세 글자 이상 끝부분만. 법 이름이 조례 주제를 담으면(폐기물관리법) 조 제목 맞춤만으로
      const topicIn = topic.some((x) => (l.kind === 'rule' || !x.short) && t.includes(x.w));
      const th = titleHit(l.title, t);
      if (!topicIn) { if (lawTopic && th) take(l); continue; }
      if (l.kind === 'rule' && (th || !admin)) {
        // 업무규정을 서류로만 든 줄(“업무규정과 운영관리계획서를 첨부하여 제출”)은 뒤로 미룬다 — 그 규정에 무엇을 정하는지 말한 줄이 먼저다
        if (th || !RULE_MENTION.test(l.line)) take(l); else mention ??= l;
        continue;
      }
      if (th) { take(l); continue; }
      if (!admin && topic.some((x) => x.full && x.w.length >= 4 && sent.includes(x.w) && t.includes(x.w))) take(l);
    }
    if (found.length) return rank ? found.map((l, i) => ({ l, r: rank(l), i })).sort((x, y) => y.r - x.r || x.i - y.i)[0].l : found[0];
  }
  return mention;
}

// G 스스로 맺은 관계 — 지원·위탁·계약·신청. 주어 말, 조례 이름, 문장에서 알아본다
const SELF_WHO = /지급\s*받|지원\s*(?:을\s*)?(?:받|된|되는)|지정된|지정사업자|협약|금고|보험기관|보험회사|피보험자|수리업체|전문매각기관|시공업자|매수자|매수인|위탁기관|위탁\s*운영|자원봉사|받으려는|받고자/;
const SELF_ORD = /지원|포상금|준공영제|보험|관급공사/;
const SELF_SENT = /계약에\s*관한|협약에\s*따라|사용\s*계약|(?:경감|감면|면제|징수유예|분할징수|분할납부|보전)\s*(?:을|를)?\s*(?:신청|원하는)|신청할\s*경우|보전신청/;
const NOT_BENEFIT = /누구든지|요청(?:을)?\s*받|통보(?:를)?\s*받|소유자|점유자/;
/** 그 줄이 스스로 맺은 관계 안의 조건인가 — 까닭 글 | null */
export function selfRelation(who, sentence, ordName = '', title = '') {
  const w = String(who ?? ''), s = String(sentence ?? '');
  // 허가ㆍ승인을 받으려는 사람은 혜택을 받는 쪽이 아니라 규제를 받는 쪽이다(의견제시 17-0057ㆍ22-0020, 2026. 12. 14.)
  const permitApplicant = /(?:허가|승인|인가|면허)(?:을|를)?\s*(?:받으려|받고자|신청하려|신청하고자|신청하는|신청한)/.test(w) && !/지원|보조|감면|장려|포상|보상|인증|지정/.test(w);
  if (permitApplicant) return null;
  if (SELF_WHO.test(w)) return `주어 “${w.replace(/\(.*$/, '')}”는 지원·지정·계약으로 시와 관계를 맺은 쪽입니다.`;
  if (SELF_SENT.test(s)) return '계약·협약이나 감면·유예 신청처럼 스스로 맺은 관계의 절차입니다.';
  const m = String(ordName).match(SELF_ORD);
  if (/포상금/.test(title) && /신고/.test(w)) return `포상금 조항이고, 주어 “${w}”는 포상금을 받으려는 신고자입니다.`;
  if (m && w && !NOT_BENEFIT.test(w) && !/행정청/.test(w)) return `「${ordName}」은 ${m[0]} 조례이고, 주어 “${w}”는 그 혜택을 받는 쪽입니다.`;
  return null;
}
// E 선언·당부형 — 조 제목이 책무·기본원칙이고 노력·협력 같은 말이 있으면
const DECL_TITLE = /책무|기본\s*원칙|기본\s*이념|권리와\s*(?:의무|책무|책임)|의무와\s*책임/;
const DECL_WORD = /노력|협력|협조|생활화|지양|강구|최소화|억제|배려|책임을\s*진다/;
// ── 법제처 자치법규 의견제시 사례와 대조해 고친 것(2026. 12. 2., regulation-review/법제처_의견제시사례/정답지_권리제한.md) ──
// 선언·당부 꼴이라도 특정 사업자·소유자에게 지운 노력·책무는 사실상 의무다(의견제시 17-0094·12-0164·18-0015)
export const DECL_NOT_WHO = /사업자|사업주|업체|소유자|관리자|점유자|운영자|영업자|시공자|개설자/;
// 위탁·보조·계약 관계라도 그 관계와 무관한 의무(지역주민 고용·생활임금·우선구매·1회용품·전과기록·기금 출연 …)는 법률 위임이 필요하다
// (수탁기관 26-0043·25-0389·21-0027·13-0200, 보조 26-0251·24-0175·15-0302, 계약 20-0122·11-0276). 교부·위탁 조건 자체(정산·반환·보고·검사)는 그대로 내린다(11-0006·15-0325·12-0152).
export const UNRELATED_DUTY = /생활임금|임금을?\s*지급|고용|채용|우선\s*구매|우선적으로\s*구매|하도급|지역\s*(?:업체|주민|근로자|자재|장비|생산품|제품)|1회용품|일회용품|전과|기부채납|기금에\s*출연|전보/;
// 산하기관(공사·공단·출자출연기관)은 독립 법인이다 — 법률(지방공기업법·지방출자출연법)이 정한 예산·결산·사업계획·회계와 장의 감독·검사를 옮긴 것만 내린다.
// 의회 동의·보고, 인사 통보, 우선구매, 별도 공시, 장이 정한 기준을 따르게 하는 것은 법률 위임이 필요(25-0059·25-0085·23-0083·23-0345·26-0338·25-0168·20-0082·18-0218)
export const AFFILIATE_LAW = /예산|결산|사업계획|회계|검사|감독|감사|지도/;
export const AFFILIATE_NOT = /의회|의장|동의|우선\s*구매|고용|채용|공시|통보|인사|정관|임원|임명|수의계약|표준안/;
// 시설 이용 조건이라도 시설과 무관한 제재를 잇는 것(체납자 이용 제한, 허가 취소된 자의 재신청 제한, 사용허가 정지 처분)은 위임이 필요(16-0103·22-0158·19-0350)
export const FACILITY_SANCTION = /체납|재신청|다시\s*신청|(?:사용|이용)\s*허가(?:를|의)?\s*정지|허가가?\s*취소된\s*(?:자|사람)/;
const AFFILIATE_NOTE = ' 공사·공단·출자출연기관은 독립 법인이라, 법률(지방공기업법·지방출자출연법)에 없는 의무를 조례로 지우면 법률 위임이 필요하다는 것이 법제처 의견입니다(의견제시 25-0059·23-0083 등).';
const UNRELATED_NOTE = ' 위탁·보조·계약 관계라도 그 관계와 무관한 의무(고용·임금·우선구매 등)는 법률 위임이 필요하다는 것이 법제처 의견입니다(의견제시 26-0043·26-0251·20-0122 등).';
// 놓침 막기 — ‘누구든지’가 구체적 행위를 막은 문장(불이익 조항이 없어도 확인 필요). 차별·학대 금지 같은 추상 선언은 아니다
const ANYONE_ACT = /방치|설치|반입|주차|주정차|정차|적치|투기|버리|훼손|포획|채취|방류|점유|게시|부착|소각|굴착|야영|취사|흡연|음주|낚시|출입|통행|운행|방목|사육|경작|벌채|매립|형질/;
const ANYONE_ABSTRACT = /명예|유통|유포|차별|학대|폭력|괴롭힘|비밀|누설|인권|혐오|강요|부당|보복|불이익|폭언|모욕|성희롱|간과/;
export const anyoneConcrete = (hits, sentence) => (hits ?? []).some((h) => /누구든지/.test(h.who ?? '')) && ANYONE_ACT.test(sentence) && !ANYONE_ABSTRACT.test(sentence);
// 놓침 막기(2026. 12. 8.) — ‘누구든지’ 없이 구체적 행위를 막은 금지(“자연재해위험지구 안에서는 … 형질변경을 할 수 없다”, “가축 분뇨를 하천에 방류하여서는 아니 된다”)도
// 주민 권리를 제한한다(법제처 의견제시 13-0261 취지). 주어가 없거나 주민이 주어인 것만 2단으로 올리고, 위원회 중복 설치·영상정보 활용·부서 업무 같은 행정 내부 규율은 3단에 둔다
const BAN_INTERNAL = /위원회|자문기관|영상정보|처리기기|정보주체|운영자|공무원|담당|부서|설치\s*목적|용도로|관제|예산|기금|인적사항|업무|사업계획/;
const BAN_WHO = /^(?:\(주어 없음\)|누구나|시민|군민|구민|도민|주민)$|운전자|행위자|반입자|포획자/;
// 금지한 부분이 “타인의 건강에 피해를 끼치는 행위”처럼 추상적이면 앞 구절의 ‘설치·관리하는 시설’ 같은 말로 올리지 않는다(건강도시 기본 조례, 2026. 12. 9.).
// 금지 구절에 구체 행위가 없어도 추상 표현이 없으면 그대로 둔다 — 옥외광고 전단 “공중에 뿌리거나 창문에 끼워 넣어서는 아니 된다”
const BAN_CLAUSE = /아니\s*된다|아니\s*한다|수\s*없다|금지/;
const BAN_HARM = /피해를\s*(?:끼치|주)|해를\s*(?:끼치|주)/;
const vagueBanClause = (sentence) => {
  const seg = sentence.split(/(?:며|고|으나|지만|하되),\s*/).find((s) => BAN_CLAUSE.test(s)) ?? sentence;
  return !ANYONE_ACT.test(seg) && BAN_HARM.test(seg);
};
export const plainConcreteBan = (hits, sentence) => !(hits ?? []).some((h) => /누구든지/.test(h.who ?? '')) && (hits ?? []).some((h) => BAN_WHO.test(h.who ?? ''))
  && ANYONE_ACT.test(sentence) && !ANYONE_ABSTRACT.test(sentence) && !BAN_INTERNAL.test(sentence) && !vagueBanClause(sentence);
const MONEY_SANCTION = /과태료|과징금|이행강제금|가산금/;
// 애매 26건 판단(2026. 12. 9.) — 적용 범위 조, 심의 결과 반영, 행위를 특정하지 않은 주의·홍보 의무, 손괴 원상회복
const SCOPE_TITLE = /적용\s*(?:범위|대상)/;
const SCOPE_PRIVATE = /민간|인ㆍ?허가|허가ㆍ?인가|인가ㆍ?허가|그\s*밖의\s*자/;
const DELIB_REFLECT = /심의\s*(?:결과|의결|의견)[을를]?\s*(?:[가-힣]+에\s*)?(?:반영|따라|따르)/;
// 홍보·계도 의무는 넣지 않는다 — 법제처 18-0015는 법이 맡긴 범위 밖의 책무를 사업자에게 더하는 것을 부적절로 봤다(공회전 제8조는 2단 그대로)
const VAGUE_CARE = /주의(?:하여야|해야|할\s*의무|의무를\s*다하여야)/;
const CIVIL_RESTORE = /(?:손괴|훼손|파손|멸실)[^.]{0,60}?(?:원상\s*(?:회복|복구)|배상|변상)/;
// 법제처 의견제시 21-0037(포항, 500명 이상 1,000명 미만 옥외행사 주최자 신고 의무 — 불가)·26-0162(연제구, 민간 주최자에게 협의 의무 — 불가)
const EVENT_NOTE = '옥외행사 주최자에게 신고·계획 수립 같은 의무를 지운 조항입니다 — 법제처는 법률 위임 없이 민간 옥외행사 주최자에게 이런 의무를 지우면 지방자치법 제28조제1항 단서에 위반될 소지가 있다고 봤습니다(의견제시 21-0037·26-0162). 재난안전법 제66조의11이 정한 지역축제 범위 안인지, 구가 주최하거나 보조하는 행사로 좁혔는지 보세요.';
const EVENT_SCOPED_NOTE = '옥외행사 주최자에게 지운 의무입니다 — 이 조례는 대상을 지자체·출자출연기관이 주최·후원하거나 지원하는 행사로 좁힌 것으로 보입니다. 보조·지원 조건으로 지우는 것은 가능하지만(법제처 의견제시 21-0037), 민간이 여는 행사까지 넣으면 법률 위임이 필요합니다(21-0037·26-0162). “그 밖에 시장이 인정하는 행사”처럼 민간 행사가 들어갈 길이 있는지 보세요.';

export function rightsItems(cands, { artLaws = new Map(), ordLaws = [], purposeLaws = [], delegating = () => null, delegLines = null, lawFines = null, lawArts = null, sanctions = [], ordName = '', sources = null, finInside = [], ctx = null } = {}) {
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
    // 다른 조(목적 조 포함)에 나온 법령 가운데 이 조의 내용과 이어지는 위임 문장이 있는 것 — 이어지는 것이 없으면 그 법령 이름을 근거 후보로 들지 않는다
    const linked = delegLines ? first.filter((n) => delegationLinked(g.title, g.sentences[0], delegLines(n) ?? [])) : null;
    const elsewhere = linked && !inArt.length && !purposeLaws.length && !linked.length; // 목적 조가 아닌 다른 조에 나온, 이 조와 무관해 보이는 법령뿐
    // 법률 근거가 조례에 어떻게 적혀 있는지 — 쉬운 말로
    const basis = inArt.length ? `이렇게 정해도 된다는 법률 조문이 이 문장에는 안 적혀 있습니다(같은 조의 다른 문장에 ${names(inArt)}).`
      : ordLaws.length && elsewhere ? '이렇게 정해도 된다는 법률 조문이 이 문장에는 안 적혀 있습니다.'
      : ordLaws.length ? `이렇게 정해도 된다는 법률 조문이 이 문장에는 안 적혀 있습니다(조례의 ${purposeLaws.length ? '목적 조' : '다른 조'}에 ${names(first)}만 적혀 있음).`
        : '이렇게 정해도 된다는 법률이 이 조례 어디에도 안 적혀 있습니다.';
    const paren = g.paren ? ' 괄호 안에 적힌 법 조문은 다른 내용을 설명한 말일 수 있어 근거로 치지 않았습니다.' : '';
    let tier, why;
    const moneyHit = g.hits.find((h) => h.type === 'money');
    // 법률의 과태료 조문이 그 행위를 직접 정했으면 조례가 새로 만든 제재가 아니다 — 빼지 않고 참고로(2026. 12. 1. 금주구역 과태료)
    const direct = moneyHit && lawFines ? directFine(g.sentences.join(' '), uniq([...inArt, ...ordLaws]).flatMap((n) => lawFines(n) ?? [])) : null;
    // 지방자치법이 조례에 직접 허용한 과태료(사용료 등 징수를 면한 자, 공공시설 부정사용, 조례 위반 1천만원 이하)
    const general = moneyHit && !direct && /과태료/.test(g.sentences.join(' ')) ? generalFineBasis(g.sentences.join(' '), { label: g.label, artText: ctx?.arts?.get(g.label)?.text ?? '' }) : null;
    // 법률이 직접 정한 금지·의무를 옮겨 적은 것(조례가 새로 지운 의무가 아니다) — 행정기관의 명령·제한은 보지 않는다
    const duty = !moneyHit && lawArts && !g.hits.some((h) => h.admin) ? directDuty(g.sentences.join(' '), g.types, uniq([...inArt, ...ordLaws]).flatMap((n) => lawArts(n) ?? [])) : null;
    // 법률이 행정기관에 직접 준 명령·제한·검사 권한을 옮겨 적은 것(2026. 12. 2.) — 조례의 사유(호)가 법보다 많으면 내리지 않는다
    const order = !moneyHit && lawArts && g.hits.some((h) => h.admin) ? directOrder(g.sentences.join(' '), uniq([...inArt, ...ordLaws]).flatMap((n) => lawArts(n) ?? []), { ordHo: ctx?.hoCount?.get(g.where) ?? 0, own: String(ordName).split(/\s+/).slice(0, 2) }) : null;
    const proc = /질서위반행위\s*규제법/.test(g.sentences.join(' ')) ? ` ${PROC_NOTE}` : '';
    let ground = '', basisKind = '', todo = '';
    // 전수 점검에서 고친 갈래(2026. 12. 1.)
    const sents = g.sentences.join(' ');
    const anyone = anyoneConcrete(g.hits, sents);
    const plainBan = !anyone && plainConcreteBan(g.hits, sents);
    const adminHit = g.hits.some((h) => h.admin);
    const staffOnly = g.hits.length && g.hits.every((h) => h.staff);
    const moneySanction = hitS.some((s) => MONEY_SANCTION.test(s.text));
    // 관계와 무관한 의무·시설과 무관한 제재(법제처 의견제시 대조, 2026. 12. 2.) — 관계·시설 이용으로 내리지 않는다
    const unrelated = UNRELATED_DUTY.test(sents), facSanction = FACILITY_SANCTION.test(sents);
    const self = !moneyHit && !anyone && !moneySanction && !adminHit && !unrelated ? selfRelation(g.who, sents, ordName, g.title) : null;
    const benefitBack = adminHit && BENEFIT_BACK.test(sents);
    const declare = !moneyHit && !anyone && !hitS.length && !adminHit && DECL_TITLE.test(g.title ?? '') && DECL_WORD.test(sents) && !DECL_NOT_WHO.test(g.who ?? '');
    // 준한 범위 안 법 조문과 같은 문장이면 행정기관의 명령이든 ‘누구든지’ 금지든 위임이 있는 것이다(자연환경보전조례 제8조 ↔ 법 제26조·제17조)
    const mirror = !moneyHit && !hitS.length && sources ? mirrorGround(sents, { laws: uniq([...inArt, ...ordLaws]), sources }) : null;
    // 놓침 막기(2026. 12. 2.) — 근거 줄에만 있는 낱말이 이 조에 하나도 없으면 주제가 다른 줄이다. 근거로도 후보로도 쓰지 않는다
    const artText = ctx?.arts?.get(g.label)?.text ?? '';
    const related = artText ? (l) => groundFits(l, { title: g.title, artText, ordName }) : null;
    // 여러 줄이 이어지면 이 조의 낱말이 가장 많이 든 줄을 근거로 보인다(보관시설 조 ↔ 수수료 항이 아니라 보관시설 항)
    const body = artText ? nspc(`${g.title} ${artText}`) : '';
    const rank = artText ? (l) => groundWords(l.line, l.law).filter((x) => !x.inName && x.w.length >= 3 && body.includes(x.w)).length : null;
    const deleg = mirror ?? (!moneyHit && !anyone && sources ? delegationGround({ title: g.title, sentence: sents, admin: adminHit }, { ordName, laws: uniq([...inArt, ...ordLaws]), sources, related, rank }) : null);
    // 근거 후보(2026. 12. 1.) — 인용 법령의 조례 위임 조문 색인과 핵심 낱말로 맞댄 것. 불이익 조항이 가리키는 조는 후보만 보여 주고 내리지 않는다
    const cands = !moneyHit && sources ? delegCandidates({ title: g.title, sentence: sents }, { laws: uniq([...inArt, ...ordLaws]), sources, related }) : [];
    const candLine = cands.length ? `근거 후보: ${cands.map(candText).join(', ')}` : '';
    // 업무규정 색인이 있는 조례에서 시설 손상자에게 보수·변상을 명하는 것 — 시가 운영하는 시설의 관리 조치(그 업무규정의 ‘시설물 사용기준 및 조치’ 호가 있으면 함께 적는다)
    const ruleIdx = !moneyHit && !hitS.length && sources && FACILITY_DAMAGE.test(sents) ? uniq([...inArt, ...ordLaws]).flatMap((n) => (sources(n)?.index ?? []).filter((e) => e.kind === 'rule')) : [];
    const ruleOf = ruleIdx.some((e) => /업무규정/.test(`${e.title} ${e.line}`)) ? ruleIdx.find((e) => /시설[가-힣]*의?\s*사용\s*기준\s*및\s*조치|시설[^.]{0,12}조치/.test(e.line)) ?? ruleIdx[0] : null;
    // 재정 내부 관리 조례의 막연한 “…하려는 자” — 시 세입·재정 관리 내부 사무
    const internal = !moneyHit && !moneySanction && finInside.length && VAGUE_WHO.test(String(g.who ?? '').trim()) && !RESIDENT_WHO.test(g.who ?? '') ? finInside : null;
    // 대상·성격(2026. 12. 2. 서울·수원·경산 재점검) — 누구에게 하는 말인지, 어떤 조례인지, 무엇을 멈추는지를 먼저 본다(rights-context.js)
    const nature = ctx?.nature ?? {};
    const anyoneHit = g.hits.some((h) => /누구든지/.test(h.who ?? ''));
    const target0 = ctx && !moneyHit && !anyoneHit && !moneySanction ? targetRelation(g, ctx) : null;
    // 산하기관은 법률이 정한 감독(예산·결산·사업계획·회계·검사)을 옮긴 것만, 그 밖의 관계는 관계와 무관한 의무·제재가 아닐 때만(법제처 의견제시 대조)
    const affSkip = target0?.rel === 'affiliate' && !(AFFILIATE_LAW.test(sents) && !AFFILIATE_NOT.test(sents));
    const relSkip = target0 && target0.rel !== 'affiliate' && (unrelated || facSanction);
    const target = affSkip || relSkip ? null : target0;
    const publicPlace = PUBLIC_PLACE.test(`${g.title} ${sents}`), privatePlace = PRIVATE_PLACE.test(sents);
    const facNature = ctx && adminHit && !moneyHit && !moneySanction && !facSanction ? facilityNature(sents, ctx, { publicPlace, privatePlace }) : null;
    // 시설 조례에서 이용자가 받는 사용허가, 사용료·이용료를 내게 한 문장
    const userPermit = !!nature.facility && !adminHit && !moneyHit && !moneySanction && !anyoneHit && !facSanction && g.hits.some((h) => h.permit) && /이용|사용|관람|입장|대관/.test(g.who ?? '');
    const fee = !moneyHit && !adminHit && !anyoneHit && !moneySanction && g.types.includes('duty') && FEE_DUTY.test(sents);
    // 시설·공원 안에서 누구든지 하지 못하게 한 행위에 불이익이 붙은 것 — 이용 질서이지만 주민 누구에게나 미치므로 2단에 둔다
    const placeBan = anyoneHit && !moneyHit && hitS.length && !privatePlace && (!!nature.facility || PUBLIC_PLACE.test(sents));
    // 손으로 확인한 근거 표(config/rights-basis.json, 2026. 12. 2.) — 조례가 인용한 법령의 조문이 이 의무·명령을 직접 정했거나 조례에 맡긴 것.
    // 조례 사유(호)가 법보다 많거나 ‘누구든지’ 구체적 금지이면 쓰지 않는다(놓침 금지)
    const manual = !order?.more ? manualBasis(g, { ordName, allText: ctx?.all ?? '', artText, money: !!moneyHit, anyone }) : null;
    // 옥외행사 조례가 주최자에게 지운 의무 — 조례 어디에서든 구·출자출연기관·보조·후원 행사로 대상을 좁혔으면(보조 조건은 가능, 21-0037 다) 올리지 않는다.
    // 21-0037 뒤 많은 조례가 대상을 이렇게 좁혀 고쳤고, 적용 범위를 다른 조(“제4조제1항 각 호”)에 두기도 한다 — 애매하면 2단 그대로(놓침 아님)
    const eventScope = /옥외행사|다중운집/.test(ordName) && g.types.includes('duty') && !adminHit && !moneyHit && /주최|주관|개최하려는|개최하는/.test(sents);
    const eventDuty = eventScope && !/보조금|출자|출연|후원|비용을\s*지원|행사비를\s*지원|지원하는\s*(?:기관|단체)/.test(`${ctx?.all ?? ''} ${artText} ${sents}`);
    // 애매 26건 판단(2026. 12. 9., 우리 판단 — 법제처 사례 없음). 빼지 않고 3단 참고로 내린다(놓침 금지)
    // ① 적용 범위 조가 대상을 시·공사·공단이 ‘발주하는’ 공사로 묶은 조례 — 공사 정지·반영 지시는 발주자가 계약에 따라 하는 일(건설신기술 제8조, 부실방지 제5조)
    const scopeArt = ctx?.arts ? [...ctx.arts.values()].find((a) => SCOPE_TITLE.test(a.title ?? '')) : null;
    const ownWorks = !moneyHit && !moneySanction && !anyoneHit && !!scopeArt && /발주/.test(scopeArt.text) && /적용한다/.test(scopeArt.text) && !SCOPE_PRIVATE.test(scopeArt.text) && /공사|용역|발주|시공|설계/.test(`${g.title} ${sents}`);
    // ② 법정 위원회의 심의 결과를 반영하라는 의무(경관 제33조) ③ 행위를 특정하지 않은 주의 의무(급수설비 주의) — 불이익이 붙으면 내리지 않는다
    const plainDuty = !moneyHit && !moneySanction && !anyoneHit && !adminHit && !hitS.length && !g.hits.some((h) => h.permit) && g.types.includes('duty');
    const reflect = plainDuty && DELIB_REFLECT.test(sents);
    const vagueCare = plainDuty && VAGUE_CARE.test(sents);
    // ④ 손괴한 사람에게 원상회복·배상하게 한 것 — 민법 제750조 불법행위 책임을 다시 적은 것(도시녹화 제31조)
    const civil = plainDuty && CIVIL_RESTORE.test(sents);
    // 공무원 복무·국외출장 조례(일반 규칙 civil-servant, 지방공무원법 제59조)
    const servant = !manual && !moneyHit && !anyoneHit && ruleLowers('civil-servant') && /공무원|공무국외|국외출장/.test(ordName) && /복무|출장/.test(ordName);
    if (manual) {
      tier = 3; basisKind = 'manual';
      ({ why, ground } = manualText(manual));
    } else if (servant) {
      tier = 3; basisKind = 'internal';
      why = '공무원 복무를 정한 조례입니다 — 공무원에게 지운 일은 주민의 의무가 아닙니다(근거: 지방공무원법 제59조).';
      ground = `「${ordName}」${eul(ordName) === '을' ? '은' : '는'} 공무원의 복무·출장을 정한 조례입니다. ${ruleBasis('civil-servant')} 주민에게 직접 의무를 지우는 문장이 섞였는지만 보세요.`;
    } else if (direct) {
      const at = `${direct.label}${direct.hang ? `제${direct.hang}항` : ''}`;
      tier = 3; basisKind = 'directFine';
      why = '법률이 직접 정한 과태료를 옮겨 적은 조항으로 보입니다.';
      ground = `「${direct.law}」 ${at}${direct.cap ? `(${direct.cap})` : ''}${eul(at) === '을' ? '이' : '가'} 같은 행위에 과태료를 직접 정했습니다. 조례 문장에 그 조문을 근거로 적어 두면 좋습니다.${proc}`;
    } else if (moneyHit && general) {
      ({ tier, why, ground, basisKind } = general);
      todo = general.todo ?? '';
    } else if (duty) {
      const at = `${duty.label}${duty.hang ? `제${duty.hang}항` : ''}`;
      tier = 3; basisKind = 'directDuty';
      why = '법률이 직접 정한 의무를 옮겨 적은 조항으로 보입니다.';
      ground = `「${duty.law}」 ${at}${eul(at) === '을' ? '과' : '와'} 같은 내용입니다. 그 조문(또는 그 조문을 준용하는 규정)이 직접 정한 것인지 보고, 조례 문장에 근거로 적어 두면 좋습니다.`;
    } else if (order && !order.more) {
      const at = `${order.label}${order.hang ? `제${order.hang}항` : ''}`;
      tier = 3; basisKind = 'directDuty';
      why = '법률이 행정기관에 직접 준 권한을 옮겨 적은 조항으로 보입니다.';
      ground = `「${order.law}」 ${at}${eul(at) === '을' ? '과' : '와'} 같은 내용입니다. 조례가 대상이나 사유를 더하지 않았는지만 보고, 조례 문장에 그 조문을 근거로 적어 두면 좋습니다.`;
    } else if (moneyHit && fineProcedure(sents)) {
      tier = 3; basisKind = 'procFine';
      why = '과태료를 새로 정한 것이 아니라 부과·징수 절차를 적은 조항으로 보입니다.';
      ground = '금액이나 어긴 행위를 정하지 않고 의견 제출·납부기한·가산금 같은 절차만 적었습니다. 이 절차는 「질서위반행위규제법」이 직접 정한 것입니다(가산금은 제24조). 과태료 자체의 근거는 그 과태료를 정한 법률에서 보세요.';
    } else if (nature.notOrdinance) {
      tier = 3; basisKind = 'internal';
      why = '조례가 아닌 규정·기준(훈령·예규)입니다.';
      ground = `「${ordName}」${eul(ordName) === '을' ? '은' : '는'} 조례가 아니라 행정 내부에서 쓰는 규정·기준으로 보입니다. ${RIGHTS_BASIS}는 조례에 적용됩니다. 주민에게 직접 의무를 지우는 문장이 섞였는지만 보세요.`;
    } else if (/의회/.test(ordName) && !moneyHit && !hitS.length) {
      // 의회 조례라도 과태료·불이익이 붙은 의무는 내리지 않는다 — 공무원 불출석 과태료도 위임이 필요(법제처 의견제시 17-0202)
      tier = 3; basisKind = 'council';
      why = '의회 내부 운영을 정한 조례입니다.';
      ground = '의원·의회 직원·의회 절차에 관한 조항은 주민의 권리 제한·의무 부과와 성격이 다릅니다. 주민에게 직접 의무를 지우는 문장이 섞였는지만 보세요.';
    } else if (internal) {
      tier = 3; basisKind = 'internal';
      const income = /수입증지|세입|세외수입/.test(ordName);
      why = income ? '시 세입 관리 내부 사무로 보입니다(지방자치법 제156조제1항).' : '시 재정 관리 내부 사무로 보입니다.';
      ground = `「${ordName}」${eul(ordName) === "을" ? "은" : "는"} 시의 ${income ? '세입' : '재정'} 관리를 정한 조례이고, 같은 조례에 ${internal.map((w) => `“${w}”`).join('·')}이 나옵니다. 주어 “${g.who}”는 이 사무를 맡은 부서 쪽으로 보여 주민의 의무·불이익과 성격이 다릅니다.${income ? ` ${LAW156_1}` : ''}`;
    } else if (ruleOf) {
      tier = 3; basisKind = 'facility';
      why = `시가 운영하는 시설의 관리 조치로 보입니다(지방자치법 제161조제2항, 「${ruleOf.law}」 ${ruleOf.at}).`;
      ground = `시설을 손상한 사람에게 보수·변상을 명하는 것은 시가 운영하는 시설의 관리 조치입니다. ${LAW161} 「${ruleOf.law}」 ${ruleOf.at}: “${snippet(String(ruleOf.line).replace(/^\s*(?:[①-⑳]|\d+(?:의\d+)?\.)\s*/, ''), 0, 90)}”`;
    } else if (staffOnly) {
      tier = 3; basisKind = 'staff';
      why = '행정 쪽 사람에게 지운 의무로 보입니다.';
      ground = `주어 “${g.who ?? ''}”는 공무원·감독자·상담원이나 시가 맡긴 시설의 운영자처럼 행정 쪽 사람입니다. 주민의 권리 제한·의무 부과와 성격이 다릅니다.`;
    } else if (target?.rel === 'affiliate') {
      tier = 3; basisKind = 'staff';
      why = '시가 세운 기관(산하기관)을 감독하는 조항으로 보입니다.';
      ground = `${target.evidence} 사업계획·예산 승인, 보고·검사, 시정명령은 시가 그 기관을 감독하는 행정 내부 일이라 주민의 권리 제한·의무 부과와 성격이 다릅니다.`;
    } else if (target?.rel === 'operator') {
      tier = 3; basisKind = 'staff';
      why = '시가 운영하는 시설을 맡은 쪽에게 지운 의무로 보입니다.';
      ground = `${target.evidence} 시설을 직접 운영하는 부서나 위탁받은 쪽의 일이라 주민의 권리 제한·의무 부과와 성격이 다릅니다.`;
    } else if (target) {
      tier = 3; basisKind = 'selfRel';
      why = `${target.say}에게 한 말로 보입니다.`;
      ground = `${target.evidence} 위탁·보조·계약·점용허가처럼 스스로 맺은 관계 안의 조건이라 주민 누구에게나 지우는 의무와는 성격이 다릅니다.`;
    } else if (self || benefitBack) {
      tier = 3; basisKind = 'selfRel';
      why = '지원·위탁·계약처럼 스스로 맺은 관계 안의 조건으로 보입니다.';
      ground = `${self ?? '주던 지원을 멈추거나 돌려받는 것처럼 지원·대부·고용 관계 안의 조건입니다.'} 주민 누구에게나 지우는 의무와는 성격이 다릅니다.`;
    } else if (declare) {
      tier = 3; basisKind = 'declare';
      why = '책무·기본원칙을 밝힌 선언·당부형 조항으로 보입니다.';
      ground = `조 제목이 “${g.title}”이고 노력·협력을 당부하는 말이 들어 있습니다. 어겼을 때의 불이익을 정한 조항도 안 보입니다.`;
    } else if (ownWorks) {
      tier = 3; basisKind = 'selfRel';
      why = '시·공사·공단이 발주한 공사에만 적용하는 조례입니다 — 공사 계약 관계 안의 지시로 보입니다(우리 판단).';
      ground = `이 조례의 ${scopeArt.title ? `“${scopeArt.title}” 조` : '적용 범위 조'}가 대상을 발주청이 발주하는 공사로 묶었습니다. 공사 정지나 심의 결과 반영은 발주자가 공사 계약에 따라 시공사에 하는 지시라 주민의 권리 제한과 성격이 다릅니다. 민간이 발주한 공사까지 넣은 문장이 있는지만 보세요.`;
    } else if (reflect) {
      tier = 3; basisKind = 'declare';
      why = '위원회 심의 결과를 반영하라는 조항입니다 — 법률이 정한 심의 절차를 따르게 한 것으로 보입니다(우리 판단).';
      ground = '심의 결과를 사업에 반영하라는 것은 그 심의를 정한 법률의 절차를 따르게 한 것입니다. 심의 대상을 법률보다 넓혔는지, 반영 방법을 법률에 없는 방식으로 특정했는지만 보세요.';
    } else if (vagueCare) {
      tier = 3; basisKind = 'declare';
      why = '무엇을 하라고 특정하지 않은 주의 의무이고, 어겼을 때의 불이익도 없습니다(우리 판단).';
      ground = '법률 위임 범위 밖일 수는 있지만 실제로 지우는 부담과 제재가 없습니다. 다음에 고칠 때 “노력하여야 한다”나 “협조하여야 한다”로 바꾸면 깔끔합니다.';
    } else if (civil) {
      tier = 3; basisKind = 'declare';
      why = '손괴한 사람에게 원상회복·배상하게 한 조항입니다 — 민법 제750조 불법행위 책임을 다시 적은 것으로 보입니다(우리 판단).';
      ground = '남의 재산을 망가뜨린 사람이 배상하는 것은 민법이 정한 책임입니다. 조례가 배상 범위를 민법보다 넓히거나 과태료 같은 제재를 붙였는지만 보세요.';
    } else if (deleg) {
      tier = 3; basisKind = 'deleg';
      const at = `${deleg.label}${deleg.hang ? `제${deleg.hang}항` : ''}`;
      why = deleg.kind === 'mirror' ? `「${deleg.law}」 ${deleg.label}(${deleg.target.label} 준용)가 조례에 맡긴 내용으로 보입니다.` : '법률이 조례에 맡긴 내용으로 보입니다.';
      ground = deleg.kind === 'mirror'
        ? `「${deleg.law}」 ${at}: “${snippet(String(deleg.line).replace(/^\s*[①-⑳]\s*/, ''), 0, 120)}” — 이 조항은 같은 법 ${deleg.target.label}(${deleg.target.title})와 내용이 같아, 법률이 조례로 정하게 한 범위 안에 있습니다. 조례 문장에 그 조문을 근거로 적어 두면 좋습니다.`
        : deleg.kind === 'apply'
        ? `「${deleg.law}」 ${at}${eul(at) === '을' ? '이' : '가'} ${deleg.target.label}(${deleg.target.title})${eul(deleg.target.title)} 준용하면서 “대통령령”을 “조례”로 보게 합니다. 조례 문장에 그 조문을 근거로 적어 두면 좋습니다.`
        : `「${deleg.law}」 ${at}: “${snippet(String(deleg.line).replace(/^\s*[①-⑳]\s*/, ''), 0, 120)}” — 이 조례의 주제와 이어지는 ${deleg.kind === 'rule' ? '업무·공급규정' : '위임'} 조문입니다. 조례 문장에 그 조문을 근거로 적어 두면 좋습니다.`;
    } else if (!moneyHit && !hitS.length && !facSanction && facilityLimit(g.sentences.join(' '))) {
      // 공공시설의 개방·이용을 관리하는 조항 — 불이익 조항이 이 조를 가리키면 1단 그대로 둔다
      tier = 3; basisKind = 'facility';
      why = '시가 운영하는 시설의 이용 조건으로 보입니다(지방자치법 제161조제2항).';
      ground = `시설의 개방·이용 시간이나 출입·이용 제한·정지는 시설 관리 조항이라 법률 위임 문제와 성격이 다릅니다. 주민 일반에게 새 의무를 지우는 내용이 섞였는지만 보세요. ${LAW161} 시가 설치한 처리시설의 반입 제한도 이 시설의 이용 조건입니다.`;
    } else if (facNature || userPermit) {
      tier = 3; basisKind = 'facility';
      const fac = nature.facility ? `「${ordName}」${eul(ordName) === '을' ? '은' : '는'} 시가 운영하는 시설(${nature.facility})을 정한 조례입니다. ` : '';
      why = facNature?.kind === 'provide' ? '시가 제공하는 것(개방·공급)을 멈추거나 줄이는 조항으로 보입니다(지방자치법 제161조제2항).' : '시가 운영하는 시설의 이용 조건으로 보입니다(지방자치법 제161조제2항).';
      ground = `${fac}${facNature ? `“${facNature.act}”${eul(facNature.act)} 제한·중지하는 것은 ` : '이용자가 받는 사용허가는 '}시설·급부를 운영하는 쪽의 관리 조치라 법률 위임 문제와 성격이 다릅니다. 주민 일반에게 새 의무를 지우는 내용이 섞였는지만 보세요. ${LAW161}`;
    } else if (fee) {
      tier = 3; basisKind = 'fee';
      why = '사용료·수수료를 내게 한 조항으로 보입니다(지방자치법 제156조제1항).';
      ground = `${LAW156_1} 공공시설을 쓰거나 서비스를 받는 사람이 내는 요금은 조례로 정하는 사항입니다.`;
    } else if (placeBan) {
      tier = 2; basisKind = 'placeBan';
      why = '시가 관리하는 시설·공원 안에서 누구든지 하지 못하게 한 행위입니다 — 어기면 불이익이 따르므로 근거 법률(시설 관리 법률이나 지방자치법 제34조)을 확인하세요.';
      ground = `시설의 이용 질서를 정한 금지이지만 주민 누구에게나 미치고 ${hitS[0].where}에 따라 ${hitS[0].text} 대상입니다. 금지한 행위마다 소관 법률(공원·하천·시설 관리 법률)이 조례에 맡긴 범위 안인지 보세요. ${LAW161}`;
    } else if (cands.length && !hitS.length && !anyone) {
      // 근거 후보를 찾은 것 — 거의 다 어딘가에 근거가 있다(2026. 12. 1. 사용자). 후보 조문을 보여 주며 참고로
      tier = 3; basisKind = 'deleg';
      const c = cands[0];
      const etc = cands.some((x) => x.law === c.law && x.whyAt !== c.whyAt) ? ' 등' : '';
      why = c.kind === 'rule' && /업무규정/.test(`${c.title} ${c.line}`)
        ? `업무규정으로 정할 사항으로 보입니다(「${c.law}」 ${c.whyAt}${etc}).`
        : `법률이 조례에 맡긴 내용으로 보입니다(「${c.law}」 ${c.whyAt}${etc}).`;
      ground = `${candLine} — 조례 조항의 핵심 낱말이 이 조문과 겹칩니다. 맞는 근거인지 확인하고, 맞으면 조례 문장에 그 조문을 적어 두세요.`;
    } else if (moneyHit) {
      tier = 1;
      why = `${moneyHit.who ?? '과태료'}${eul(moneyHit.who ?? '과태료')} 직접 물리는 조항입니다 — ${basis}`;
    } else if (hitS.length) {
      const s = hitS[0];
      const r = s.refs.find((x) => x !== '*' && x.jo === g.label);
      const broke = r ? `${r.jo}${r.hang ? `제${r.hang}항` : ''}` : '이 조례';
      tier = 1;
      why = `${broke}${eul(broke)} 어기면 ${s.where}에 따라 ${s.text} 대상입니다${hitS.length > 1 ? `(불이익 조항 ${hitS.length}곳)` : ''} — ${basis}${s.cite ? ` ${s.where} 문장에는 법 조문이 적혀 있습니다.` : ''}`;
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
    } else if (eventDuty) {
      // 옥외행사 주최자에게 지운 신고·계획 수립·요원 배치 의무(2026. 12. 9.) — 불이익 조항이 없어도 법제처가 ‘불가’로 본 유형이라 1단
      tier = 1;
      why = EVENT_NOTE;
    } else if (eventScope) {
      tier = 2;
      why = EVENT_SCOPED_NOTE;
    } else if (g.types.includes('duty')) {
      tier = 2;
      why = '주민·사업자가 할 일을 정했지만, 어겼을 때의 불이익을 정한 조항은 이 조례에 안 보입니다.';
    } else if (anyone) {
      // 놓침 막기(2026. 12. 1.) — 불이익 조항이 없어도 누구에게나 구체적 행위를 막은 것은 주민 권리를 제한한다
      tier = 2;
      why = '누구든지 하지 못하게 막은 구체적 행위입니다 — 어겼을 때의 불이익 조항은 안 보이지만 주민의 권리를 제한하는 조항입니다.';
    } else if (plainBan) {
      tier = 2;
      why = '구체적 행위를 하지 못하게 막은 조항입니다 — 어겼을 때의 불이익 조항은 안 보이지만 주민의 권리를 제한하는 조항일 수 있으니 근거 법률을 확인하세요.';
    } else if (/비밀|누설|목적\s*외/.test(g.sentences.join(' '))) {
      tier = 3;
      why = '비밀 유지나 목적 외 사용 금지처럼 여러 조례에 흔히 있는 조항입니다 — 어겼을 때의 불이익을 정한 조항은 이 조례에 안 보입니다.';
    } else {
      tier = 3;
      why = '하지 말라고 정했지만 어겼을 때의 불이익을 정한 조항은 이 조례에 안 보입니다 — 당부에 가까운 조항으로 보입니다.';
    }
    if (tier !== 3 && affSkip) why += AFFILIATE_NOTE;
    else if (tier !== 3 && relSkip && unrelated) why += UNRELATED_NOTE;
    if (order?.more && tier === 1) why += ` 「${order.law}」 ${order.label}와 같은 처분이지만, 조례에 적은 사유(${order.more.ord}개 호)가 법률(${order.more.law ? `${order.more.law}개 호` : '호 없음'})보다 많습니다. 법에 없는 사유를 더했는지 보세요.`;
    if (paren && !ground) why += paren;
    if (proc && !ground && moneyHit) why += proc;
    const extra = { tier, why, ...(ground ? { ground, basisKind } : {}), ...(manual ? { basisId: manual.id } : {}), ...(basisKind === 'law34' ? { refs: general.refs } : {}), ...(direct ? { direct } : {}), ...(duty && basisKind === 'directDuty' ? { direct: duty } : {}), ...(tier === 1 ? { todo: todo || RIGHTS_TODO } : {}), ...(hitS.length ? { sanction: hitS.map((s) => ({ where: s.where, text: s.text })) } : {}), ...(cands.length ? { cands: cands.map(candText) } : {}) };

    if (inArt.length) {
      out.push({ ...base, verdict: 'check', low: true, laws: inArt, ...extra, reason: `${RIGHTS_ASK} — 이 문장에는 근거가 적혀 있지 않고, 같은 조의 다른 문장이 ${names(inArt)}${inArt.length > 1 ? '을' : '을(를)'} 인용했습니다. 그 조문이 이 내용까지 조례에 맡겼는지 보세요.` });
    } else if (ordLaws.length && linked) {
      // 이 조와 이어지는 위임 조문이 있을 때만 “그 법령에는 조례로 정하게 한 조문이 있습니다”라고 적는다. 없으면 무관한 법령 이름을 들지 않는다(신고자 비밀보장 조 ↔ 「지방공기업법」)
      const where = purposeLaws.length ? '목적 조에서' : '다른 조에서';
      const d = first.map(delegating);
      const OWN = '소관 법률(이 조례의 주제와 같은 법)에서 확인하세요.';
      const cited = `${names(first)}${first.length > 1 ? '을' : '을(를)'}`;
      const note = linked.length ? ' 그 법령에는 이 조와 이어져 보이는, 조례로 정하게 한 조문이 있습니다.' : '';
      let reason;
      if (linked.length) reason = `${RIGHTS_ASK} — 이 조에는 근거 법령이 적혀 있지 않고, 이 조례는 ${where} ${names(linked)}${linked.length > 1 ? '을' : '을(를)'} 인용했습니다.${note} 그 조문이 이 내용까지 조례에 맡겼는지 보세요.`;
      else if (purposeLaws.length) {
        // 목적 조에 적은 법은 이름을 든다 — 다만 이 조와 이어지는 위임 조문이 있다고는 말하지 않는다
        const tail = d.some((x) => x === true) ? ` 이 조와 이어지는 위임 조문은 찾지 못했습니다 — ${OWN}` : d.length && d.every((x) => x === false) ? ' 받아 둔 그 법령 본문에서는 “조례로 정한다”는 조문을 찾지 못했습니다. 그 법령이 이 내용까지 조례에 맡겼는지 보세요.' : ' 그 법령이 이 내용까지 조례에 맡겼는지 보세요.';
        reason = `${RIGHTS_ASK} — 이 조에는 근거 법령이 적혀 있지 않고, 이 조례는 목적 조에서 ${cited} 인용했습니다.${tail}`;
      } else {
        // 다른 조에 나온 법령이 이 조와 이어지지 않으면(또는 알 수 없으면) 그 이름을 근거 후보로 들지 않는다
        reason = `${RIGHTS_ASK} — 이 조에는 근거 법령이 적혀 있지 않습니다. ${d.some((x) => x === true) ? '이 조와 이어지는 위임 조문은 찾지 못했습니다 — ' : ''}${OWN}`;
      }
      out.push({ ...base, verdict: 'check', low: true, laws: linked.length ? linked : purposeLaws.length ? first : [], ...extra, ...(tier === 1 && note ? { why: why + note } : {}), reason });
    } else if (ordLaws.length) {
      const d = first.map(delegating);
      const note = d.some((x) => x === true) ? ' 그 법령에는 조례로 정하게 한 조문이 있습니다.' : d.length && d.every((x) => x === false) ? ' 받아 둔 그 법령 본문에서는 “조례로 정한다”는 조문을 찾지 못했습니다.' : '';
      out.push({ ...base, verdict: 'check', low: true, laws: first, ...extra, ...(tier === 1 && note ? { why: why + note } : {}), reason: `${RIGHTS_ASK} — 이 조에는 근거 법령이 적혀 있지 않고, 이 조례는 ${purposeLaws.length ? '목적 조에서' : '다른 조에서'} ${names(first)}${first.length > 1 ? '을' : '을(를)'} 인용했습니다.${note} 그 법령이 이 내용까지 조례에 맡겼는지 보세요.` });
    } else {
      out.push({ ...base, verdict: money && tier === 1 ? 'sure' : 'check', ...(money && tier !== 1 ? { low: true } : {}), laws: [], ...extra, reason: `${RIGHTS_ASK} — 이 조례는 본문 어디에서도 법률·시행령을 인용하지 않았습니다.${money ? ' 과태료 같은 금전 제재는 그 바탕이 되는 의무에 법률 근거가 있어야 합니다.' : ''} 다른 법률이 맡긴 내용인지 소관 법률에서 확인하고, 근거가 있으면 조문에 적어 두세요.` });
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
          // 과태료 절차법은 위임 근거가 아니고, 정의 조항에서 이름만 빌린 법률(“노인”이란 「노인복지법」에 따른 …)도 근거 후보로 들지 않는다
          if (/질서위반행위규제법/.test(String(c.display).replace(/\s+/g, '')) || /^정의$/.test(String(c.article?.title ?? '').trim())) continue;
          const label = c.article?.label ?? '';
          artLaws.set(label, uniq([...(artLaws.get(label) ?? []), c.display]));
          if (!ordLaws.includes(c.display)) ordLaws.push(c.display);
          if ((label === '제1조' || /^목적$/.test(c.article?.title ?? '')) && !purposeLaws.includes(c.display)) purposeLaws.push(c.display);
        }
        // 재정 내부 관리 조례(이름·목적 조) 안에 나오는 행정 내부 사람 — 있으면 내부 사무를 알아보는 데 쓴다
        const ordName = meta?.name ?? ord.name ?? '';
        const allText = (ord.articles ?? []).map((a) => a.text ?? '').join(' ');
        const finInside = FIN_ORD.test(`${ordName} ${ord.articles?.[0]?.text ?? ''}`) ? uniq((allText.match(FIN_INSIDE) ?? []).map((w) => w.replace(/\s+/g, ' '))) : [];
        seen.push({ meta, cands, artLaws, ordLaws, purposeLaws, sanctions: sanctionsOf(ord), ordName, finInside, ctx: rightsContextOf(ord, structureOrdinance(ord), ordName) });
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
      // 그 법률의 ‘과태료’ 조 — 조례의 과태료가 법률이 직접 정한 제재인지 볼 때 쓴다
      const artMemo = new Map();
      const lawArts = (display) => {
        const k = String(display ?? '').replace(/\s+/g, '');
        if (!artMemo.has(k)) { const law = laws.get(k)?.law; artMemo.set(k, (law?.articles ?? []).map((a) => ({ law: law.name, label: a.label, title: a.title ?? '', text: a.text }))); }
        return artMemo.get(k);
      };
      const lawFines = (display) => lawArts(display).filter((a) => /과태료/.test(a.title));
      // 그 법령의 “조례로 정한다” 문장들(조 제목과 함께) — 조의 내용과 이어지는지 볼 때 쓴다
      const lineMemo = new Map();
      const delegLines = (display) => {
        const k = String(display ?? '').replace(/\s+/g, '');
        if (!lineMemo.has(k)) lineMemo.set(k, (laws.get(k)?.law?.articles ?? []).flatMap((a) => String(a.text ?? '').split('\n').filter((l) => /조례로\s*정|조례로\s*달리/.test(l)).map((l) => `${a.title ?? ''} ${l}`)));
        return lineMemo.get(k);
      };
      // 그 법령에서 조례에 맡긴 줄(조례로 정하는 바에 따라·업무규정·공급규정)과 “대통령령은 조례로 본다” 준용 — 위임 근거를 이을 때 쓴다
      const srcMemo = new Map();
      const sources = (display) => {
        const k = String(display ?? '').replace(/\s+/g, '');
        if (!srcMemo.has(k)) { const law = laws.get(k)?.law; srcMemo.set(k, law?.articles?.length ? delegationSourcesOf(law) : null); }
        return srcMemo.get(k);
      };
      const out = [];
      for (const s of seen) {
        try {
          const items = rightsItems(s.cands, { ...s, delegating, delegLines, lawFines, lawArts, sources });
          if (items.length) out.push({ ordinance: s.meta, items });
        } catch { /* 건너뜀 */ }
      }
      return out.sort((a, b) => a.ordinance.name.localeCompare(b.ordinance.name, 'ko'));
    },
  };
}
