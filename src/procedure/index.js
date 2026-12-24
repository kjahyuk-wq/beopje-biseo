/**
 * 자치법규 제·개정 절차 안내 — 안의 내용을 보고 거쳐야 할 절차와 근거를 고른다 (LLM 없이 규칙으로).
 *
 * 법률 근거는 법제처 원문으로 확인한 조문만 적는다 (2026-09 기준):
 *   행정절차법 제41조·제43조·제44조 / 지방자치법 제28조·제32조·제33조·제35조·제76조·제78조 / 지방자치법 시행령 제28조
 *   성별영향평가법 제5조 / 행정규제기본법 제4조 / 부패방지권익위법 제28조
 * 기관별 근거(입법예고·비용추계·성별영향평가·심의회·규제 조례)는 local-rules.js가 그 기관 자치법규에서 찾아
 * 조문에 실제로 있는 기준(예고기간, 비용추계 제외 기준, 심의회 개최 주기 등)만 넘긴다. 못 찾으면 “확인 필요”.
 */
import { resolveHome } from '../home.js';
import { applyOrgStages, planSchedule, planSessions } from './org-rules.js';
import { finalConsonant } from '../ordinance/josa.js';

const gwaWa = (w) => (finalConsonant(w) ? '과' : '와');

const NOTICE_SUBJECTS = [
  // 감면·경감·징수는 세금·사용료·요금을 두고 말할 때만 — “부담을 경감”·“피해 경감”은 아니다(전반검토3 페이블 30)
  ['지방세·사용료·수수료', /지방세|사용료|수수료|이용료|요금|(?:세|료|금)(?:를|을|의)?\s*(?:징수|감면|경감)|(?:징수|감면)(?:한다|할\s*수|하여야|대상|기준)/],
  ['공중위생', /공중위생|위생/],
  // “경제적·사회적 환경을 조성”, “대기 시간”은 환경보전이 아니다 — 환경보전 쪽 낱말로만(24차 L16)
  ['환경보전', /환경\s*(?:보전|보호|오염|정화|영향평가|기초시설|교육)|자연환경|폐기물|대기\s*(?:오염|환경|배출)|수질|소음|악취|온실가스|탄소중립/],
  ['국토·도시계획 및 개발', /도시계획|국토(?!교통부|지리정보원)|개발사업|도시관리|(?<!인)재개발|정비사업/], // “인재개발원”은 제외
  ['건축', /건축/],
  ['행정심판', /행정심판/],
  // “별도로”·“용도로”·“정도로”의 ‘도로’와 “국토교통부장관”의 ‘교통’은 아니다 — “전용도로”·“고속도로”는 도로다(2026. 12. 22.)
  ['도로·교통', /(?<![별정제한의태온각빈년연지강농주고습밀]|(?<!전)용|(?<!고)속|북|남|시ㆍ|시·)도로(?!부터|\s*(?:이전|전출|전입|이관))|(?<!국토|외)교통(?!상(?:의)?(?![가-힣]))|주차/],
  // 사람을 뽑거나 자격을 주는 시험만 — 건설 “품질시험”·“성능시험”은 아니다(24차 L16)
  ['시험제도', /시험\s*제도|(?:자격|채용|임용|검정|선발|필기|실기|면접|공개경쟁)\s*시험|시험\s*(?:응시|과목|합격|위원)|응시/],
  ['상·하수도', /상수도|하수도/],
  ['토지제도·농수산물도매', /농지|토지|농수산물/],
  ['정보화 제도', /정보화|정보시스템/],
  ['소방', /소방(?!\s*(?:서장|본부장|청장))/], // 일을 맡은 기관 이름만 나온 것은 아니다
];
// “정지”는 처분으로 쓸 때만 (“재정지원”에 걸리지 않게)
// “1인가구”ㆍ“장애인가정”ㆍ“할인가맹점”의 ‘인가’, “부양의무자”ㆍ“의무경찰”의 ‘의무’는 권리 제한이 아니다(실제 조례 1,936건 점검, 2026. 12. 23.)
const REGULATION = /허가|(?<!비)인가(?![구족정맹자])|승인|신고하여야|등록하여야|등록을 하여야|지정을 취소|취소할 수 있다|정지(?:할|하여|시킬|처분|를 명)|과태료|벌칙|부과|징수|금지|제한할 수|하여서는 아니 된다|의무(?!(?<=(?:부양|공동|보호)\s*의무|권리자\s*(?:또는|및|ㆍ|나)\s*의무)자|경찰|소방|교육|실|병)/;
// 목록 머리 문장의 규제·의무 — 주민에게 거는 말만: “… 구역을 금연구역으로 지정한다”, “다음 각 호의 서류를 제출하여야 한다”
// 넓은 “하여야 한다”는 넣지 않는다 — “계획에 다음 각 호의 사항을 포함하여야 한다”, “센터장은 … 보고하여야 한다”는 기관 안의 일이다 (23차 E4)
const LIST_DUTY = /금연구역|금지구역|제한구역|구역으로\s*지정|제출하여야|갖추어야|받아야\s*한다|납부하여야|준수하여야|지켜야\s*한다/;
const COST =/지원할 수 있다|지원한다|보조(?!기관|원(?!을\s*(?:둘|두|배치|채용))|계량|자(?![금료]))|예산의 범위|수당|여비|위탁|(?<!행정복지\s?|주민)센터|기금|포상|감면|경감|면제|설치ㆍ운영|설치·운영|재정\s*부담|재정\s*소요|예산\s*확보|지급\s*대상이\s*늘|[0-9,]+\s*(?:만|천|억)?\s*원[^.\n]{0,30}?(?:지급|지원|보조)(?:한다|할 수 있다|하여야)|(?:매년|매월|매달|연\s*\d+\s*회|분기마다)[^.\n]{0,40}?(?:지급|지원)(?:한다|할 수 있다|하여야)/; // 금액·주기를 붙인 지급(“매년 100만원을 지급한다”, 전반검토3 Codex 10)
// 세입이 줄 수 있는 규정 — 사용료·요금을 깎거나 싼 요금을 받는 대상을 늘리면 수입이 준다.
// 세입 순감소도 ‘비용’으로 정한 기관이 있다(대전광역시 중구 의안의 비용추계에 관한 조례 제2조제1호, 2026. 12. 11. 확인)
// 인상은 수입이 늘어 비용이 아니므로 넣지 않는다 — 낮추거나 깎거나 싼 요금(구민 요금 등)을 받는 대상을 늘리는 말만
const REVENUE = /(?:구민|주민|시민|군민|도민|관내)\s*(?:요금|할인)|할인|감액|(?<![가-힣])인하(?!여|였)|(?:사용료|수수료|이용료|요금|입장료|관람료|대관료)[^.\n]{0,15}(?:낮|내리|덜|적용\s*대상|대상(?:을|에)?\s*(?:넓|늘|추가|확대))/;
const CORRUPTION = /허가|(?<!비)인가(?![구족정맹자])|승인|지정|보조금|보조|위탁|감면|면제|계약|선정/;

/**
 * 이유·AI 메모에서 부정문 **절**을 뺀다 — “벌칙·과태료는 … 두지 않았음”, “재정 부담은 없음” 같은 말이
 * 그 낱말 때문에 단계를 고르지 않게. 문장 통째가 아니라 절(쉼표·줄표·“-며/-나/-지만/-않고” 등으로 나눈 조각)마다 본다
 * — “감면 대상이 늘어 재정 부담이 생기며, 과태료는 두지 않았음”의 앞 절(재정 부담)은 남는다.
 * 확인을 당부하는 절(“확인 필요”, “확인 바람”, “확인할 것”, “검토 필요”)은 부정 낱말이 있어도 남기고, 그 바로 앞 절은
 * 불확실함을 말하는 부정(“명확하지 않음”, “확인되지 않았음”, “정해지지 않았음”)일 때만 남긴다
 * (“위임 범위가 명확하지 않음 — 확인 필요”는 남고, “감면은 두지 않았음 - 검토 필요”의 앞 절은 빠진다).
 * “확인 필요는 없음”처럼 당부 자체를 부정한 절은 당부가 아니다.
 */
const NEGATED = /(?:두|정하|하|들|생기|해당하|필요하|늘|넣)지\s*(?:않|아니)|없(?:음|다|습니다|으며|고)(?![가-힣])|아님|아니(?:다|며|므로|어서)|않(?:음|았음|았다|는다|습니다)(?![가-힣])/;
const ASK = /확인\s*(?:이\s*)?(?:필요|바람|바랍|요망|요함|할\s*것|해야|하여야|해\s*주|하시기)|검토\s*(?:가\s*)?필요/;
const ASK_DENIED = new RegExp(`(?:${ASK.source})\\s*(?:은|는|이|가|도)?\\s*(?:없|아니|않)`);
const isAsk = (c) => ASK.test(c) && !ASK_DENIED.test(c);
// 불확실함을 말하는 부정 — 뒤따르는 확인 당부의 대상이므로 남긴다 (“두지 않았음”처럼 정한 사실을 말하는 부정은 아님)
const UNSURE = /(?:확인되|명확하|분명하|정해지|확정되|파악되|밝혀지)지\s*(?:않|아니|못)|불분명|불명확|미정|모호/;
// 서술어로 끝나는 조각 — 쉼표·줄표는 앞 조각이 이렇게 끝날 때만 절 경계로 본다 (“L1(…), L4(…)은 … 두지 않았음”의 목록 쉼표는 나누지 않음)
const PRED_END = /(?:[며고나음함됨임다서어아여면니데만요]|필요|바람|요망|것)$/;
// 서술어처럼 끝나지만 명사인 말 — “사용료 감면, 수수료 면제는 …”의 “감면”, “정산 보고 규정은 …”의 “보고”
const NOUN_GO = '(?:^|[\\s(·ㆍ])(?:보|신|광|경|재|참|사|창|금|최|공|원|예|권|통|선)고';
const NOUN_END = new RegExp(`(?:감|측|전|방|국|화|서|장|표|정|평|단|대|외)면$|${NOUN_GO}$`);
const predEnd = (x) => PRED_END.test(x) && !NOUN_END.test(x);
// 연결 어미 뒤 띄어쓰기: -며·-지만·-는데·-으나/-하나/-되나/-생기나·부정의 -않고/-없고/-아니고,
// 그리고 “-고” 뒤에 새 주어(“과태료는”, “감면이”)가 올 때 (“부과하고 징수하는 규정은”의 관형어 “-하는”은 주어가 아님)
// (“정산 보고 규정은”처럼 명사 “보고·신고·광고…” 뒤는 나누지 않음)
const LINK = new RegExp(`(?<=(?:며|지만|는데|으나|하나|되나|기나|크나|않고|없고|아니고))\\s+|(?<=[가-힣]고)(?<!${NOUN_GO})\\s+(?=[가-힣]+(?:은|는|이|가)(?<![하되있없않두받주]는)(?:\\s|$))`);

function clausesOf(sentence) {
  // 괄호·낫표·따옴표 안은 나누지 않는다 (낫표는 한 줄 안·160자까지 — 닫는 낫표가 빠진 인용이 뒤 글을 삼키지 않게. 「…합중국군대의 지위에 관한 협정의 시행에 따른 … 법률」처럼 100자를 넘는 제명이 있다)
  const kept = [];
  const masked = sentence.replace(/\([^()]*\)|「[^」\n]{1,160}」|『[^』\n]{1,160}』|“[^”]*”|"[^"]*"|‘[^’]*’/g, (m) => { kept.push(m); return `\u0001${kept.length - 1}\u0002`; });
  const unmask = (x) => x.replace(/\u0001(\d+)\u0002/g, (_, i) => kept[+i]);
  const out = [];
  let buf = '';
  for (const piece of masked.split(/\s*(?:[,，;；]|\s[-–—―]{1,2}\s|[–—―]{1,2})\s*/)) {
    buf = buf ? `${buf}, ${piece}` : piece;
    if (predEnd(buf.replace(/[\s.。!?]+$/, ''))) { out.push(buf); buf = ''; }
  }
  if (buf) out.push(buf);
  return out.flatMap((c) => c.split(LINK)).map((c) => unmask(c).trim()).filter(Boolean);
}

export function dropNegated(s = '') {
  return String(s ?? '').split(/\n+|(?<=[.。])\s+/).map((sentence) => {
    const cs = clausesOf(sentence);
    return cs.filter((c, i) => !NEGATED.test(c) || isAsk(c) || (UNSURE.test(c) && isAsk(cs[i + 1] ?? ''))).join(' ');
  }).filter(Boolean).join('\n');
}

// 「」로 감싼 법령·자치법규 제명 — 「고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률」의 “징수”는 이 안의 권리 제한이 아니다
// 한 줄 안·160자까지만(가장 긴 법률 제명이 100자를 넘는다) — 닫는 낫표가 빠진 인용(“「도로법 에 따른”)이 줄을 넘어 다음 」까지 과태료·허가 조문을 지우지 않게
// 그 말이 든 문장을 뺀다 — 문장으로 먼저 나눈 뒤 본다(“[^.]*말[^.]*” 꼴은 마침표 없는 긴 글에서 제곱으로 느려진다)
const dropSentences = (s, re) => String(s ?? '').replace(/[^.\n]+\.?/g, (m) => (re.test(m) ? (m.endsWith('.') ? '.' : '') : m));
const noTitles = (s) => String(s ?? '').replace(/「[^」\n]{1,160}」/g, '「」');
// 형벌 — 금고는 형벌로 쓸 때만(“금고에 처한다”, “3년 이하의 금고”). “시 금고”(공금 보관 기관)·“금고동”(지명)은 아니다
// 제정 점검(src/enact/check.js PENAL)과 같은 기준에 조 제목·문구의 “벌칙”을 더한 것
const PENAL = /벌금|징역|금고에\s*처|이하의\s*(?:징역\s*(?:또는|이나)\s*)?금고|벌칙/;
// 「벌칙 적용에서 공무원 의제」 조(“… 공무원으로 본다”)는 형벌을 새로 두는 조가 아니다 — 그 문장(조 제목 포함)을 제재·권리 제한 판단에서 뺀다
const noDeem = (s) => dropSentences(s, /공무원\s*의제|공무원으로\s*본다/);

const LOCAL_WHAT = { notice: '입법예고', cost: '비용추계', gender: '성별영향평가', council: '조례·규칙심의회', regulation: '규제' };

/**
 * @param o {
 *   kind: '조례'|'규칙', mode: 'enact'|'amend', org: 자치법규를 가진 기관,
 *   text: 새로 들어가는 조례 조문 전체(본문·별표) — 벌칙·과태료·권리 제한 단계는 이것만 본다, edits?,
 *   addenda?: 부칙 글 — 제재(벌칙·과태료·과징금)와 비용·예고 분야 판단에는 넣고, 권리 제한·의무 부과 판단에서는 뺀다
 *            (적용례·경과조치의 “사용허가를 신청하는 경우부터 적용한다”, “종전의 규정에 따라 허가를 받은 자”는 새 규제가 아니다),
 *   target?: 개정이 고치는 대상 조문의 현행 글(조 제목·대상 항·호, 별표 제목·본문) — 새 문구에 ‘과태료’가 없어도(금액만 바꿈)
 *            대상이 과태료·벌칙·과징금 조항이면 그 단계를 고르게. 제재 종류 판단에만 쓴다,
 *   lead?: 호·목을 새로 넣을 때 그 위 항(조·호)의 머리 문장 — “다음 각 호의 구역을 금연구역으로 지정한다”에 호를 더하면 규제가 넓어진다.
 *          권리 제한·의무 부과 판단에 쓴다 (새 호 글에는 규제 낱말이 없다),
 *   reason?: 제·개정이유, summary?: AI가 담당자에게 남긴 요약·메모 — 둘은 부정문 절을 빼고 비용·부패유발·예고 분야·자구 정비 판단에만 쓴다,
 *   local?: findLocalRules(org) 결과 — 없으면 기관 조례 근거 없이 법률 근거만
 * }
 * @returns { steps: [{ id, title, need, why, basis, output?, days? }], org, level, kind, flags, sources, missing }
 */
export function procedureFor({ kind = '조례', mode = 'amend', org = '대전광역시', text = '', addenda = '', target = '', lead = '', edits = [], reason = '', summary = '', local = null, orgRules = null, today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) /* 한국 시각 */ }) {
  const home = resolveHome(org);
  const isOrd = kind !== '규칙';
  // summary: 담당자용 요약(AI) — “재정 부담이 생김” 같은 판단이 여기 적힌다 (그래서 비용·예고 분야 판단에는 넣는다)
  // 다만 “벌칙·과태료는 위임이 없어 두지 않았음” 같은 부정문까지 낱말로 걸리지 않게 부정문 절은 뺀다 (같은 문장의 긍정 절·확인 당부는 남김).
  // 벌칙·과태료·권리 제한·의무 부과처럼 “조문에 그 규정이 있는가”를 묻는 단계(상위법 위임·과태료 한도·규제 심사)는 조문(text, 개정이면 고치는 대상 조문의 현행 글 target도)만 본다
  // — 메모는 조문이 아니다 (“교육감 협의 의무를 반영함”, “과태료는 두지 않았음” 같은 설명에 걸리지 않게).
  const why = dropNegated(`${reason}\n${summary}`);
  const all = `${text}${addenda ? `\n${addenda}` : ''}\n${why}`;
  // 낱말 검사(예고 분야·비용·부패유발·제재·권리 제한)는 「」로 감싼 법령·자치법규 제명을 뺀 글에서 한다 — 인용한 법령 이름의 “징수”·“보조”는 이 안의 규정이 아니다
  const plain = noTitles(all);
  const hit = (re) => plain.match(re)?.[0];
  // 부칙의 경과조치(“… 과태료는 종전의 규정에 따른다”)·적용례(“… 사용허가를 신청하는 경우부터 적용한다”)는 제재나 재량 규정을 새로 두는 것이 아니다
  //   — 그 문장은 제재 판단(과태료 한도·규제 심사)과 부패유발 점검에서 뺀다
  //   조 제목만 따로 한 줄(“제2조(과태료에 관한 경과조치)⏎이 조례 시행 전의 …”)이면 그 아래 본문과 한 문장으로 본다 — 제목의 “과태료”만 남지 않게
  const addendaRules0 = String(addenda ?? '').replace(/(^|\n)(\s*제\d+조(?:의\d+)?\s*\([^)\n]*\))[ \t]*\r?\n/g, '$1$2 ');
  const addendaRules = dropSentences(addendaRules0, /종전의\s*(?:규정|예|조례|규칙).*(?:따른다|따르다|의한다|본다)|부터\s*적용한다/);
  const inSanction = (re) => noDeem(noTitles(`${text}\n${addendaRules}\n${target}`)).match(re)?.[0];
  const L = local ?? {};
  // 기관 조례 인용: “대전광역시 의안 비용추계조례 제4조·제6조” / 못 찾으면 “○○ 입법예고 조례 확인 필요”
  const ref = (k, ...arts) => (L[k] ? `${L[k].name}${arts.filter(Boolean).length ? ' ' + [...new Set(arts.filter(Boolean))].join('·') : ''}` : `${home.org} ${LOCAL_WHAT[k]} 관련 자치법규 확인 필요`);
  const nf = L.notice?.facts ?? {}, cf = L.cost?.facts ?? {}, kf = L.council?.facts ?? {};
  // 법제심사 부서: 규정이 “○○의 (법제)심사”라고 적은 곳 → 심의회 간사 → 일반 명칭
  // (법제 담당자가 기관 설정에 적은 부서가 있으면 그것)
  const legal = orgRules?.legalReviewer ?? kf.reviewer ?? nf.reviewer ?? kf.secretary ?? '법제 담당 부서';

  const subjects = NOTICE_SUBJECTS.filter(([, re]) => re.test(plain)).map(([n]) => n);
  // 예고 생략 가능성: 짧은 문구 교체라도 “3년 → 2년”처럼 기준을 바꾸면 실질 변경이므로,
  // 이유·요약이 용어·자구·인용 정비라고 말할 때만 생략 가능으로 본다
  const shortReplace = mode === 'amend' && edits.length > 0 && edits.every((e) => e.type === 'replace' || e.type === 'title' || e.type === 'name') && edits.every((e) => (e.replace ?? '').length <= 40); // name: 제명 바꾸기(edits.js) — 명칭 정비
  const onlyWording = shortReplace && /자구|용어|표현|명칭|인용|오기/.test(why) && !/\d/.test(edits.map((e) => `${e.find ?? ''}${e.replace ?? ''}`).join(''));
  const upstream = /상위법|법령 개정|인용 조문|조문 정비|용어 정비|법률 개정/.test(dropNegated(reason));
  // 제재는 종류마다 근거가 다르다: 형벌(벌금·징역)은 법률 위임 필수(제28조①단서), 과태료는 조례로 1천만원 이하(제34조), 과징금·이행강제금은 법률 근거
  // 개정이면 고치는 대상 조문의 현행 글(target)도 본다 — 과태료 조문의 “100만원”을 “200만원”으로만 바꿔도 과태료를 고치는 것이므로.
  // 권리 제한·의무 부과(reg)는 새 문구로만 본다 (고치지 않고 남는 “허가” 등은 새 규제가 아니다). 이유·메모는 여기에도 넣지 않는다
  const crime = inSanction(PENAL), fine = inSanction(/과태료/), levy = inSanction(/과징금|이행강제금/);
  const pen = crime ?? levy ?? fine;
  // 과태료 문장 속 “부과·징수”는 과태료 몫이므로 권리 제한·의무 부과 판단에서 뺀다
  // 위 문장(lead)은 목록 머리라 “금연구역으로 지정한다”·“서류를 제출하여야 한다”처럼 목록 전체에 거는 규제·의무도 본다 (호를 더하면 그 대상이 넓어진다)
  // 다만 주어가 기관(○○장·위원회·센터 …)이면 기관 안의 일(“센터장은 … 시장에게 제출하여야 한다”) — 구역 지정만 본다
  const leadText = noDeem(noTitles(lead)).replace(/[^.\n]*과태료[^.\n]*/g, '');
  const leadDuty = leadText.match(LIST_DUTY)?.[0];
  const byOffice = /^[^.]*?(?:장|위원회|센터|공단|공사|기관)(?:은|는)\s/.test(leadText) && !/구역/.test(leadDuty ?? '');
  const reg = dropSentences(noDeem(noTitles(text)), /과태료/).match(REGULATION)?.[0]
    ?? leadText.match(REGULATION)?.[0] ?? (byOffice ? undefined : leadDuty);
  const spend = hit(COST);
  const rev = spend ? undefined : hit(REVENUE); // 지출 규정이 없어도 수입이 주는 개정은 놓치지 않고 ‘확인’으로
  const cost = spend ?? rev; // 비용·부패유발 점검은 요약이 말한 변경(“감면을 새로 두며”)도 본다 — 부정문은 이미 뺐음
  const corr = noTitles(`${text}${addendaRules.trim() ? `\n${addendaRules}` : ''}\n${why}`).match(CORRUPTION)?.[0];

  const steps = [];
  const add = (s) => steps.push(s);

  add({ id: 'draft', title: '입안·관계부서 협의', need: 'must', why: '소관부서가 안을 만들고, 관련 부서(예산·조직·정원 등)와 협의합니다. 다른 기관 협의·승인이 필요하면 입법예고 전에 마칩니다.', basis: nf.consultFirst ? [ref('notice', nf.consultFirst)] : [] });

  const limitBasis = isOrd ? '지방자치법 제28조제1항' : '지방자치법 제29조';
  if (crime || levy || reg) {
    const what = crime ? `“${crime}” 같은 형벌` : levy ? `“${levy}”` : `“${reg}” 같은 권리 제한·의무 부과`;
    add({ id: 'delegation', title: '상위법 위임 확인', need: 'must', why: `안에 ${what} 규정이 있습니다. ${crime ? '형벌은 법률의 위임이 있어야 조례로 정할 수 있습니다.' : levy ? '과징금·이행강제금은 법률에 근거가 있어야 합니다.' : isOrd ? '주민의 권리를 제한하거나 의무를 부과하려면 법률의 위임이 있어야 합니다.' : '규칙은 법령이나 조례가 정한 범위에서만 정할 수 있습니다.'}`, basis: [limitBasis, '행정규제기본법 제4조'] });
  }
  if (fine) {
    add(isOrd
      ? { id: 'fine', title: '과태료 한도 확인', need: 'check', why: '조례 위반 행위에 대한 과태료는 조례로 정할 수 있지만(개별 법률의 위임 불필요) 1천만원 이하여야 하고, 부과·징수는 단체장이 합니다. 다른 법률이 과태료를 따로 정한 행위라면 그 법률을 따릅니다.', basis: ['지방자치법 제34조'] }
      : { id: 'fine', title: '과태료는 조례로', need: 'must', why: '과태료는 조례로만 정할 수 있습니다 — 규칙에 두지 말고 조례에 두세요.', basis: ['지방자치법 제34조제1항', '지방자치법 제29조'] });
  }
  if (pen || reg) {
    add({ id: 'regulation', title: '규제 신설·강화 심사', need: 'check', why: '규제를 새로 두거나 강화하는지 확인하고, 해당하면 규제 담당부서의 심사를 받습니다.', basis: ['행정규제기본법 제4조', ref('regulation')] });
  }

  add({ id: 'gender', title: '성별영향평가', need: 'must', why: '제·개정하는 조례·규칙은 성별영향평가 대상입니다. 평가서 작성·제출 방식과 제외 여부는 성별영향평가 담당부서 안내를 따릅니다.', basis: ['성별영향평가법 제5조제1항', ref('gender')], output: '성별영향평가서' });

  if (corr) add({ id: 'corruption', title: '부패유발요인 점검', need: 'maybe', why: `“${corr}” 같은 재량·지원 규정이 있으면 기준·절차가 명확한지 스스로 점검해 둡니다 (국민권익위원회가 조례·규칙의 부패유발요인을 검토·권고할 수 있음).`, basis: ['부패방지 및 국민권익위원회의 설치와 운영에 관한 법률 제28조제1항제3호'] });

  // 입법예고 — 기간은 기관 조례에 적힌 대로, 없으면 행정절차법(자치법규 20일 이상)
  // 이유에 “상위법 개정”이 있다는 것만으로는 생략 사유가 아니다 — “상위 법령등의 단순한 집행”(행정절차법 제41조제1항제2호)이라야 한다.
  // 짧은 문구만 바꾸고 제재·의무·비용·예고 분야가 걸리지 않거나, 인용 조문만 바꾸는 때로 좁힌다(2026. 12. 22.)
  const uncited = (s) => String(s ?? '').replace(/「[^」]*」|제\s*\d+\s*(?:조|항|호)(?:의\s*\d+)?/g, '').replace(/\s+/g, '');
  const citeOnly = shortReplace && edits.every((e) => e.type === 'replace' && e.find && uncited(e.find) === uncited(e.replace)) && (upstream || /인용|오기|정비/.test(why));
  const exemptHint = onlyWording || citeOnly || (upstream && shortReplace && !subjects.length && !pen && !reg && !cost);
  const days = nf.days ?? 20;
  // 조례 글귀의 협의 부서가 옛 법제 부서명(“법무통계담당관”)이면 지금 부서명을 앞에 — 다른 단계와 두 부서로 읽히지 않게(37차 2-2)
  const shortWith = nf.shortWith && /법무|법제/.test(nf.shortWith) && /담당관|과$/.test(legal) && legal !== nf.shortWith
    ? `${legal}(조례 원문: ${nf.shortWith})` : nf.shortWith;
  add({
    id: 'notice', title: '입법예고',
    need: (subjects.length || mode === 'enact') && !exemptHint ? 'must' : exemptHint ? 'maybe' : 'check',
    why: [
      subjects.length ? `예고 대상 분야(${subjects.join(', ')})에 해당할 수 있습니다.` : mode === 'enact' ? '새로 만드는 조례·규칙은 시민의 권리·의무나 생활과 관련되는 경우가 많아 예고하는 것이 보통입니다.' : '시민의 권리·의무나 일상생활과 관련되면 예고합니다.',
      exemptHint || upstream ? `상위법의 단순 집행이나 단순한 표현·자구 변경이면 예고를 생략할 수 있지만, ${nf.exemptExplain ? '생략하면 법제심사를 의뢰할 때 그 사유를 소명해야 합니다' : '생략 사유를 기록해 두어야 합니다'}.` : '',
      `예고기간은 ${days}일 이상${nf.shortDays ? `이며, 특별한 사유가 있으면 ${shortWith ? `조례상 ${shortWith}${gwaWa(shortWith === nf.shortWith ? shortWith : legal)} ` : ''}협의해 ${nf.shortDays}일 이상으로 줄일 수 있습니다` : '입니다'}.`,
    ].filter(Boolean).join(' '),
    basis: ['행정절차법 제41조제1항', '행정절차법 제43조', '행정절차법 제44조', ref('notice', nf.targetArt, nf.methodArt, nf.periodArt)],
    output: '입법예고문 (이 도구가 초안을 만듭니다)', days,
  });

  if (isOrd) {
    const threshold = cf.annual ? ` 연평균 ${cf.annual} 미만${cf.oneOff ? `(한시적 경비는 총 ${cf.oneOff} 미만)` : ''}이면 작성하지 않${cf.exemptArt ? '습니다' : '을 수 있습니다'}.` : '';
    const consult = cf.consult ? ` 작성할 때는 ${cf.consult}${gwaWa(cf.consult)} 사전 협의합니다.` : '';
    add({ id: 'cost', title: '비용추계서', need: cost ? 'check' : 'skip', why: rev ? `사용료나 요금을 덜 받게 되어 세입이 줄 수 있는 개정입니다. 세입이 줄어드는 것도 비용으로 보는 기관이 있으니(예: 대전광역시 중구 조례 제2조제1호 “세입의 순감소액”) 기관 비용추계 조례의 ‘비용’ 뜻을 확인하세요. 기준 금액 미만이면 미첨부 사유서를 붙입니다.${threshold}${consult}` : cost ? `“${cost}” 같은 규정으로 예산이 들 수 있습니다. 예산상 조치가 필요한 조례안에는 비용추계서와 재원조달방안을 붙입니다.${threshold}${consult}` : '예산이 들거나 세입이 주는 규정이 보이지 않습니다. 예산상 조치가 필요하면 비용추계서를 붙입니다.', basis: ['지방자치법 제78조', ref('cost', cf.exemptArt, cf.consultArt)], output: '비용추계서 (또는 미첨부 사유서)' });
  }

  add({ id: 'review', title: '법제심사 의뢰', need: 'must', why: `입법예고 결과${nf.resultArt ? '(중요 의견의 처리결과 포함)' : ''}를 붙여 ${legal}에게 법제심사를 받습니다. 심의회 상정 전에 마쳐야 합니다.`, basis: [kf.reviewArt || kf.submitArt ? ref('council', kf.reviewArt ?? kf.submitArt) : null, nf.resultArt ? ref('notice', nf.resultArt) : null].filter(Boolean) });

  // 배부일을 정한 기관(대전: 회의 3일 전 배부 → 그보다 앞서 제출)과 제출일을 정한 기관(충북: 개회일 3일 전까지 제출)을 나눈다
  // 둘 다 정한 기관은 제출 기한이 먼저다 — 배부 기한만 보고 내면 늦는다 (26차 2-1)
  const meet = kf.submitDays ? `${kf.monthly ? `정례회의는 매월 ${kf.monthly}회 열리며, ` : ''}의안은 심의회 개회일 ${kf.submitDays}일 전까지 ${kf.submitTo ? `${kf.submitTo}${/(?:실|과|부서)$/.test(kf.submitTo) ? '에' : '에게'} ` : ''}제출합니다.${kf.distDays ? ` 위원에게는 회의 ${kf.distDays}일 전까지 배부됩니다.` : ''}`
    : kf.distDays ? `${kf.monthly ? `정례회의는 매월 ${kf.monthly}회이고, ` : ''}의안은 회의 ${kf.distDays}일 전까지 배부되므로 그보다 앞서 제출합니다.`
    : kf.monthly ? `정례회의는 매월 ${kf.monthly}회 열리므로 그보다 앞서 제출합니다.` : '';
  add({ id: 'council', title: '조례·규칙심의회', need: 'must', why: `제안설명서에 안을 붙여 제출합니다.${meet ? ` ${meet}` : ' 개최 일정은 심의회 간사 부서에 확인합니다.'}`, basis: ['지방자치법 시행령 제28조', ref('council', kf.meetArt, kf.submitArt, kf.distArt)], output: '제안설명서' });

  const upward = upwardOf(home);
  if (isOrd) {
    add({ id: 'assembly', title: `${home.unit}의회 제출·의결`, need: 'must', why: `조례안을 의회 의장에게 제출합니다${cost ? ' (비용추계서 첨부)' : ''}. 의결되면 의장이 5일 이내에 이송합니다.`, basis: ['지방자치법 제76조', '지방자치법 제32조제1항'] });
    add({ id: 'report', title: `${upward} 보고`, need: 'must', why: `의회에서 이송된 날부터 5일 이내에 전문을 붙여 ${home.superior}에게 보고합니다.`, basis: ['지방자치법 제35조'] });
    add({ id: 'promulgate', title: '공포', need: 'must', why: '이송받은 날부터 20일 이내에 공보에 게재해 공포합니다. 부칙에 따로 정하지 않으면 공포한 날부터 20일이 지나야 효력이 생깁니다.', basis: ['지방자치법 제32조제2항·제8항', '지방자치법 제33조'], days: 20 });
  } else {
    add({ id: 'report', title: `${upward} 보고`, need: 'must', why: `공포 예정일 15일 전에 전문을 붙여 ${home.superior}에게 보고합니다.`, basis: ['지방자치법 제35조'] });
    add({ id: 'promulgate', title: '공포', need: 'must', why: '공보에 게재해 공포합니다. 부칙에 따로 정하지 않으면 공포한 날부터 20일이 지나야 효력이 생깁니다.', basis: ['지방자치법 제33조', '지방자치법 제32조제8항'] });
  }
  const sources = Object.keys(LOCAL_WHAT).filter((k) => L[k]).map((k) => ({ what: LOCAL_WHAT[k], name: L[k].name, link: L[k].link }));
  const missing = local ? Object.keys(LOCAL_WHAT).filter((k) => !L[k]).map((k) => LOCAL_WHAT[k]) : [];
  // 기관 절차 파일(config/procedure)이 있으면 그 단계·기한·심의회 일정으로 바꾼다
  const staged = orgRules?.stages?.length ? orgRules : null; // 법제심사 부서만 정한 기관은 일반 절차 그대로
  const finalSteps = staged ? applyOrgStages(steps, staged, { isOrd, exemptHint, today }) : steps;
  // 절차 단계 없이 의회 회기 일정만 받은 기관(대전 중구 2027 회기운영계획 등)은 회기 표만 보인다 — 단계별 마감은 기관 절차를 알아야 셈한다
  const schedule = staged?.schedule?.rows?.length ? planSchedule(staged, today) : orgRules?.schedule?.sessions?.rows?.length ? { year: orgRules.schedule.year ?? null, rows: [], next: null, sessions: planSessions(orgRules, today) } : null;
  return { steps: finalSteps, org: home.org, level: home.level, kind: isOrd ? '조례' : '규칙', flags: { subjects, regulation: reg ?? null, penalty: pen ?? null, cost: cost ?? null, exemptHint }, sources, missing, looked: !!local, orgSource: staged?.source ?? null, orgNote: staged?.note ?? null, schedule };
}

export const NEED_LABEL = { must: '필수', check: '해당 여부 확인', maybe: '참고', skip: '해당 없음 추정' };

/** 제정·개정 보고를 받는 곳 — 시·도는 행정안전부, 도 소속 시·군·구는 도지사, 광역시 자치구는 시장 (지방자치법 제35조) */
const upwardOf = (home) => (home.level === 'sido' ? '행정안전부' : home.sidoName.endsWith('도') ? '도지사' : '시장');

/**
 * 의회 소관 자치법규의 절차 — 단체장 명의 예고·조례규칙심의회·단체장 제출 단계 대신 의회 쪽 절차의 큰 줄기.
 * 보고서(report/procedure-html.js)·화면(server.js)·명령줄(amend-cli·enact-cli)이 함께 쓴다.
 * @param council buildNotice가 돌려준 notice.council (rule: 의회규칙)
 * @returns [{ title, why, basis, need }]
 *   조례: 의회사무처 협의 → 의원·위원회 발의(제76조) → 조례안 예고(제77조) → 위원회 심사·본회의 의결 → 이송(제32조)
 *         → 상급기관 보고(제35조 — 의원 발의 조례도 단체장이 이송받은 날부터 5일 이내 보고) → 공포(제32조)
 *   의회규칙: 의회사무처 협의(제52조) → 의결·공포는 회의규칙·의회사무처 안내 (조례안 예고·단체장 공포 대상 아님)
 */
export function councilSteps(procedure, council) {
  const step = (title, why, basis = [], need = 'must') => ({ title, why, basis, need });
  const office = `${council.office}${/국$/.test(council.office) ? '과' : '와'} 협의`;
  if (council.rule) {
    // 의회규칙: 조례안 예고(제77조)·단체장 공포(제32조) 대상이 아니다 — 확실하지 않은 공포 절차는 단정하지 않고 의회사무처 확인
    return [
      step(office, `이 규칙은 ${council.name}가 내부운영에 관하여 정하는 의회규칙입니다. 정비안을 ${council.office}에 넘겨 의회 의결로 개정할지 협의합니다. 단체장 명의 입법예고·조례규칙심의회는 거치지 않습니다.`, ['지방자치법 제52조']),
      step('의결·공포', `예고 여부, 의결 절차, 공포 방법은 ${council.name} 회의규칙 등 관련 규정과 ${council.office} 안내를 따릅니다.`),
    ];
  }
  const home = resolveHome(procedure.org);
  return [
    step(office, `이 ${procedure.kind}${procedure.kind === '규칙' ? '은' : '는'} ${council.name} 소관입니다. 정비안을 ${council.office}에 넘겨 의원·위원회 발의로 낼지 협의합니다. 집행부의 조례·규칙심의회와 단체장 제출 절차는 거치지 않습니다.`),
    step('의원·위원회 발의', '조례로 정하는 수 이상의 의원이 찬성하여 발의하거나, 소관 위원회(운영위원회 등)가 제출합니다.', ['지방자치법 제76조']),
    step('조례안 예고', `지방의회는 심사할 조례안을 5일 이상의 기간을 정해 공보·인터넷 홈페이지 등에 예고할 수 있고, 방법·절차는 ${council.name} 회의규칙으로 정합니다 — 함께 만든 예고문 초안은 ${council.name} 의장 명의이고 예고기간·마감일은 비워 두었습니다.`, ['지방자치법 제77조', `${council.name} 회의규칙`], 'check'), // 제77조① “예고할 수 있다” — 필수 아님(24차 L9)
    step('위원회 심사·본회의 의결', '소관 위원회 심사를 거쳐 본회의에서 의결합니다.'),
    step('이송', '의결되면 의장이 5일 이내에 단체장에게 이송합니다.', ['지방자치법 제32조제1항']),
    step(`${upwardOf(home)} 보고`, `이송된 날부터 5일 이내에 단체장이 전문을 붙여 ${home.superior}에게 보고합니다 — 의원·위원회가 발의한 조례도 같습니다.`, ['지방자치법 제35조']),
    step('공포', '단체장은 이송받은 날부터 20일 이내에 공포합니다. 부칙에 따로 정하지 않으면 공포한 날부터 20일이 지나야 효력이 생깁니다.', ['지방자치법 제32조제2항·제8항', '지방자치법 제33조']),
  ];
}

/** 화면 “이후 절차”·명령줄 [절차]·진행 로그에 보일 단계 — 의회 소관이면 보고서와 같은 의회 절차, 아니면 건너뛰지 않는 단계 */
export function shownSteps(procedure, council = null) {
  return council ? councilSteps(procedure, council) : procedure.steps.filter((s) => s.need !== 'skip');
}
