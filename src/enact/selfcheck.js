/**
 * 필수 위임조례 자가진단 — 대전광역시 법무담당관-2411(2026. 10. 24.) 「필수 위임조례 자가진단 체크리스트」의 항목을
 * 초안 검사(enact/inspect.js)가 읽은 조례안과 상위법 위임 조항(enact/reference.js)으로 규칙만 써서 본다(AI 없음).
 *
 *   1. 위임근거 명시      목적 조(제1조)에 상위법 이름과 “위임”을 밝혔는지
 *   2. 위임형식 준수      법령이 “조례로” 정하라는데 규칙(안)으로 정하는지
 *   3. 포괄적 재위임      법령이 조례에 맡긴 사항을 기준 없이 “…사항은 규칙으로 정한다”로 넘기는지
 *   4. 단순 재기재        상위법 문장을 그대로 옮긴 문장 — 후보만 보여 주고 판단은 담당자
 *   5. 위임사항 미기재    위임받지 않은 별개 내용 — 규칙으로 가를 수 없어 담당자 판단
 *   6. 위임내용 불일치    법령은 “둔다·설치하여야 한다”인데 조례는 “둘 수 있다·설치할 수 있다”
 *   7-1. 타 위원회 대행    법령이 정한 위원회를 법령 근거 없이 다른 위원회가 대신하게 함
 *   7-2. 위원회 명칭       법령이 정한 위원회와 다른 이름으로 둠
 *
 * 답(answer)은 체크리스트 물음 그대로 — 1·2번은 “하고 있는지?”라 Y가 맞는 것, 3번부터는 Y가 고칠 것이다.
 * 규칙으로 가를 수 없거나 위임 조항이 없어 볼 것이 없으면 null(담당자 확인)로 둔다. 자동 판정은 참고이고 서식 제출은 담당자가 확인한다.
 *
 * 찾은 줄(found)마다 등급 lv 를 단다 — 2 ‘확인 필요’(담당자가 원문을 보고 판단), 3 ‘참고’(대체로 괜찮아 보이는 까닭이 있는 것).
 * 이미 있는 자치법규를 훑을 때(refs.existing — selfcheck-all.js)는 대전 91건 전수 점검(2026. 12. 1.)에서 잘못 짚은 꼴을 ‘참고’로 둔다.
 * 재점검(2026. 12. 2., 대전 95줄·서울 표본 50줄)에서 나온 꼴도 같은 방식으로 보완했다 — test/selfcheck-recheck2.test.js.
 * 놓침 금지: 후보는 지우지 않는다. 참고로 둔 줄에도 왜 참고인지 한 줄(why)을 적는다. 참고만 남은 항목은 판정하지 않는다(answer null).
 */
import { compact, escRe as esc } from '../bill/text.js';
import { eulReul } from '../ordinance/josa.js';
import { resolveHome } from '../home.js';
import { limitsIn } from '../checkup/rights.js';
import { nameKeyOf, lawAbbrs, citedArticles, citedChainSpans, otherUnit, REGION_NAMES } from './check.js';

export const ITEMS = [
  { no: '1', title: '위임근거 명시', ask: '상위법령의 위임근거를 명시하고 있는지?', good: 'Y' },
  { no: '2', title: '위임형식 준수', ask: '법령에서 정한 위임형식을 준수하고 있는지?', good: 'Y' },
  { no: '3', title: '포괄적 재위임 금지', ask: '위임사항을 포괄적으로 재위임하고 있는지?', good: 'N' },
  { no: '4', title: '단순 재기재 금지', ask: '상위법령의 내용을 단순히 재기재하고 있는지?', good: 'N' },
  { no: '5', title: '위임사항 미기재', ask: '위임사항이 아닌 별개 내용을 정하고 있는지?', good: 'N' },
  { no: '6', title: '위임내용 불일치', ask: '강행규정임에도 임의규정으로 정하고 있는지?', good: 'N' },
  { no: '7-1', title: '타 위원회 대행', ask: '법령의 규정 없이 타 위원회가 대행하도록 정하고 있는지?', good: 'N' },
  { no: '7-2', title: '위원회 명칭', ask: '법령에서 정한 위원회와 다른 명칭으로 정하고 있는지?', good: 'N' },
];
/**
 * 항목별 판정 규칙의 근거 — 법제처 자치법규 의견제시 사례(2026. 12. 2. 대조, regulation-review/법제처_의견제시사례/정답지_위임.md).
 * 모두 지금 규칙과 같은 결론이라 규칙은 그대로 두고 사례만 적는다. [안건번호, 사례 id, 한 줄]
 */
export const ITEM_CASES = {
  '1': [['18-0093', '2018000093', '목적 조나 위임사항을 정한 조에 위임 근거 법령 조문을 구분해 인용하는 것이 바람직']],
  '2': [['23-0364', '2023000365', '조례로 정하도록 위임한 사항은 조례로 정하고 규칙·행정규칙으로 정하지 않는 것이 원칙'], ['17-0132', '2017000129', '같은 취지(재난관리기금 용도)'], ['14-0035', '2014004451', '같은 취지(건축조례)']],
  '3': [['22-0394', '2022000399', '전문적·기술적·수시 변경 사항만 규칙에 재위임하되 구체적 기준·범위는 조례에'], ['22-0279', '2022000282', '급부의 대상·기준 같은 핵심은 조례에'], ['15-0017', '2015005937', '영업시간 제한 절차를 구청장에게 포괄 재위임 — 포괄위임금지 위배'], ['26-0099', '2026000099', '사용료 상한·하한·부과기준 같은 기본 사항은 조례에']],
  '4': [['16-0054', '2016000054', '상위법령을 단순히 확인·재기재한 부분은 둘 필요 없음'], ['15-0327', '2015006321', '이미 규정된 사항의 단순 재기재는 바람직하지 않음']],
  '5': [['15-0304', '2015006296', '법령보다 대상을 넓히면 위임 범위 위반'], ['15-0335', '2015006326', '법령에 없는 신청자격 제한 추가 — 위배'], ['15-0239', '2015006229', '법령에 없는 심의 절차 추가 — 위배']],
  '6': [['13-0096', '2013002754', '법이 “설치하여야” 한 기금은 반드시 설치하고 조례로 정해야']],
  '7-1': [['25-0167', '2025000167', '법령 근거 없이 다른 위원회가 대신하도록 할 수 없음'], ['24-0237', '2024000242', '같은 취지'], ['22-0271', '2022000274', '법령상 의무 설치 협의체 기능을 다른 위원회가 대신 — 곤란'], ['21-0288', '2021000290', '법령이 허용한 경우에는 대신 가능']],
  '7-2': [['22-0241', '2022000244', '법정 위원회 기능을 수행하면 법령이 정한 명칭을 써야'], ['26-0152', '2026000152', '법정 명칭을 쓰되 약칭은 가능']],
};

const joName = (a) => `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}${a.title ? `(${a.title})` : ''}`;
// 괄호 안의 “다.”(“(자치구를 말한다. 이하 같다)”)에서는 문장을 끊지 않는다 — 잠시 다른 점으로 바꿨다가 되돌린다
const HANG = '①-⑳➀-➉❶-❿';
const legacySentencesOf = (t) => String(t ?? '').replace(/\([^()]*\)/g, (m) => m.replace(/다\./g, '다․')).split(/\n|(?<=다\.)\s+/).map((s) => s.replace(/․/g, '.').trim()).filter(Boolean);
// 항 번호(①, ➀ 같은 꼴 포함) 앞에서도 끊는다 — 항이 붙어 적힌 조(“…한다.② …”)를 한 문장으로 읽어 다른 항의 “할 수 있다”·“규칙으로 정한다”를 잡던 것(전수 점검 61·12번)
const sentencesOf = (t) => legacySentencesOf(String(t ?? '').replace(new RegExp(`(?<=[^\\s(])\\s*(?=[${HANG}])`, 'g'), '\n'));
const hangOf = (line) => { const c = String(line).trim().codePointAt(0); return c >= 0x2460 && c <= 0x2473 ? c - 0x245f : c >= 0x2780 && c <= 0x2789 ? c - 0x277f : c >= 0x2776 && c <= 0x277f ? c - 0x2775 : 0; };
// 진짜 위임 문장 — “법령 또는 조례에 따라 기금을 관리하는 자” 같은 말은 위임이 아니다
const TRUE_DELEG = /조례로\s*정(?:한다|하는|할|하여야|하고|하며|하여|함)|조례로\s*규정|조례(?:에|로)\s*위임/;
const lcs = (a, b) => { let best = 0; for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) { let k = 0; while (a[i + k] && a[i + k] === b[j + k]) k++; if (k > best) best = k; } return best; };
const clip = (s, n = 120) => (s.length > n ? s.slice(0, n) + '…' : s);
// 지자체가 하는 일인지 — 위임 조항 문장의 주어·단위
const LOCAL = /지방자치단체|시ㆍ도|시ㆍ군|자치구|특별시|광역시|특별자치|도지사|시장|군수|구청장/;
// 위원회 이름 앞의 단위 말(“시ㆍ도자연유산위원회” “지역통합지원협의체”)과 지역 이름을 떼고 비교한다
const UNIT_HEAD = /^(?:시ㆍ도|시ㆍ군ㆍ구|시ㆍ군|시ㆍ구|군ㆍ구|자치구|지방|지역|해당)/;
export const coreName = (name) => compact(String(name).replace(REGION_NAMES, '')).replace(UNIT_HEAD, '');
const COMMITTEE = '(?:위원회|협의회|심의회|협의체)';
// 하부 위원회 — 본 위원회 안에 두는 것이라 법이 정한 위원회와 이름을 맞대지 않는다
const SUB_BODY = /(?:소|분과|전문|실무|자문)(?:위원회|협의회)/;
// “○○위원회(이하 “위원회”라 한다)를 둔다” — 이름은 띄어 쓰지 않은 한 낱말만 (앞의 “대전광역시 ”는 지역 이름이라 어차피 뗀다)
const NAMED = (tail) => new RegExp(`(?<![가-힣ㆍ])([가-힣ㆍ]{0,30}${tail})(?:\\s*\\(이하[^)]*\\))?\\s*(?:를|을)\\s*`, 'g');


/**
 * 법 문장에서 위원회가 하는 일 — “사회복지사 등의 처우개선 등에 관한 사항을 심의하기 위하여” → [사회복지사등의처우개선, 처우개선]
 * 띄어쓰기를 지운 전체와, 마지막 “의” 뒤 낱말(네 글자 이상)
 */
function purposeKeys(s) {
  const m = String(s).match(/([가-힣ㆍ\s]{4,60}?)에\s*관한\s*사항을\s*(?:심의|자문|심의ㆍ의결|심의ㆍ자문)/);
  if (!m) return [];
  const full = compact(m[1]).replace(/등$/, '');
  const tail = full.split('의').pop().replace(/등$/, '');
  return [...new Set([full, tail])].filter((k) => k.length >= 4);
}

// 조 글을 항(①, ➀ 같은 꼴 포함)마다 나눈다 — 첫 항 앞의 “제○조(제목)”는 첫 조각
const hangChunks = (text) => {
  const t = String(text ?? '');
  const cuts = [0, ...[...t.matchAll(new RegExp(`(?<=[^\\s(])\\s*(?=[${HANG}])`, 'g'))].map((m) => m.index + m[0].length), t.length];
  return cuts.slice(0, -1).map((c, i) => t.slice(c, cuts[i + 1]));
};
/** 문장이 든 항과, 그 문장이 “제1항에 따른”, “제1항부터 제4항까지”로 가리킨 항의 글 — 항이 없는 조는 조 전체 */
function hangScope(text, s) {
  const t = String(text ?? '');
  const chunks = hangChunks(t);
  if (chunks.length <= 1) return t;
  const byNo = new Map(chunks.map((c, i) => [hangOf(c) || (i === 0 ? 0 : -1), c]));
  const key = String(s).replace(/\s+/g, '').slice(0, 25);
  const own = chunks.find((c) => c.replace(/\s+/g, '').includes(key)) ?? t;
  const refs = new Set();
  for (const m of String(s).matchAll(/제(\d+)항(?:\s*(?:부터|내지)\s*제(\d+)항)?/g)) for (let n = +m[1]; n <= +(m[2] ?? m[1]); n++) refs.add(n);
  // 첫 항 앞의 “제○조(제목)”는 제1항과 함께 본다
  if (refs.has(1) && byNo.has(0)) refs.add(0);
  return [own, ...[...refs].map((n) => byNo.get(n) ?? '')].join('\n');
}

const allowSentencesOf = (lawTexts, re) => lawTexts.flatMap((x) => sentencesOf(x.text)).filter((s) => re.test(s));

function citedIn(text, lawName, abbrs) {
  return citedArticles(text, lawName, abbrs);
}

// 같은 일을 가리키는 낱말인가 — 같거나, 세 글자 이상이 통째로 들었거나, 한 글자만 더 붙은 꼴(“감면”↔“감면율”). “사무”↔“분장사무”, “관광”↔“관광안내소”는 아니다(2026. 12. 22.)
const alike = (a, b) => { const [s, l] = a.length <= b.length ? [a, b] : [b, a]; return s === l || (s.length >= 3 && l.includes(s)) || (s.length === 2 && l.length === 3 && l.startsWith(s)); };
/** 위임 문장의 맡긴 사항 낱말 — “제1항부터 제3항까지에 따른 지정, 조정 및 적정성 검토 등에 필요한 사항은” → [지정, 조정, 적정성, 검토] */
const STOP = new Set(['필요한', '관한', '사항', '사항은', '그', '밖에', '밖의', '등', '및', '또는', '따른', '규정된', '외에', '이', '법', '조례', '규칙', '세부', '세부적인', '구체적인', '구성', '운영', '방법', '절차', '기준', '관리', '지원', '시행', '업무', '내용']);
// 풀이말ㆍ주어 — 맡긴 사항의 이름이 아니다(2026. 12. 22.)
const FILLER = new Set(['정하', '정하여', '정한다', '따로', '별도', '통하', '대하여', '경우', '필요하', '관하여', '따라', '하여야', '한다', '된다', '고려하여', '해당', '시장', '군수', '구청장', '도지사', '교육감', '시ㆍ도지사', '시도지사']);
// 어느 위임 문장에나 나오는 말 — 이것만 겹쳐서는 같은 일이 아니다(“위원의 임명방법” ↔ “위원의 수당ㆍ여비”, 2026. 12. 22.)
const COMMON = new Set(['위원', '위원회', '위원장']);
function matterWords(s, raw = false) {
  const lead = s.split(/사항은|사항을/)[0] ?? '';
  return lead.replace(/제\d+(?:조|항|호)(?:의\d+)?|부터|까지|[①-⑳]/g, ' ').split(/[^가-힣]+/)
    .map((w) => w.replace(/(?:에|의|을|를|은|는|과|와|에서|으로|로)$/, ''))
    .filter((w, i, all) => w.length >= 2 && !STOP.has(w) && (raw || (!FILLER.has(w) && !/^(?:시장|군수|구청장|도지사|교육감)[이가은는]?$/.test(w) && all.indexOf(w) === i))); // 같은 낱말을 두 번 세지 않는다
}

/**
 * 규칙으로 넘긴 문장이 대체로 괜찮아 보이는 꼴인지 — 지우지 않고 ‘참고’로 둘 것만 고른다(전수 점검 원인 G·F, 2026. 12. 1.)
 *   · 시청 내부 사무(관리관·공무원 지정, 사무 분장, 과·담당관 설치, 서식): 주민에게 미치는 요금·의무·자격·제한이 아니면
 *   · “그 밖에 … 필요한 사항”처럼 남은 것만 넘김: 같은 조의 다른 항이나 같은 문장 앞부분에서 골자를 정했을 때
 *   · “…하되, 자세한(세부) 사항은 규칙으로”: 같은 문장에서 원칙·방식을 정했을 때
 * 조 제목에 있는 핵심(“지급기준”)까지 통째로 넘기면, 아무 기준 없이 “…에 관한 사항은 규칙으로 정한다”뿐이면 그대로 ‘확인 필요’.
 * @returns { why, how } | null
 */
// “그 밖에”와 같은 나머지 위임 — “제1항부터 제4항까지에서 정한 것 이외에”, “이 조례(이 조)에서 규정한 사항 외에”, “…에서 규정하지 아니한 사항”(재점검 원인 G, 2026. 12. 2.)
const REMAINDER = /그\s*밖[에의]|(?:규정|정)(?:한|하고\s*있는|하는|된)\s*(?:것|사항)\s*(?:외에|이외에|밖에)|규정하지\s*아니한\s*사항/;
// 나머지라도 넘기면 안 되는 핵심 — 한도액·조건, 지급·선정 기준(서울 기후대응기금 조례 제6조⑤, 도시 및 주거환경정비 조례 제91조)
const KEY_MATTER = /한도액|조건|지급\s*기준|선정\s*기준/;
// 세부만 넘기는 꼴 — “세부적인 사항”, “세부사항”, “구체적인 사항”
const DETAIL_ONLY = /(?:세부적인|세부|구체적인)\s*사항/;
/**
 * 조례 문장들에 든 골자 — 대상(누구에게), 요건(어떤 경우), 절차(신청·심의·통지), 제외 사유
 * (대전 도시 및 주거환경정비 조례 제60조①~③: 신고·고발한 자, 형 확정 등의 경우, 위원회 의결·자료 제출·통지, 이미 신고된 건·익명 제외 — 2026. 12. 2. 사용자 판단)
 */
function gistOf(sentences) {
  const got = new Set();
  for (const x of sentences) {
    if (/(?:한|하는|된|받은|있는)\s*자(?:에게|에\s*대하여|를|는|가)|대상(?:은|으로|자)/.test(x)) got.add('대상');
    if (/그러하지\s*아니|제외(?:한다|하고|하며)|(?:지급|지원)하지\s*아니|할\s*수\s*없다/.test(x)) got.add('제외');
    else if (/(?:경우|때)(?:에는|에|)\s/.test(x) && /할\s*수\s*있다|하여야\s*한다|지급|지원|선정/.test(x) || /요건/.test(x)) got.add('요건');
    if (/의결|심의|심사|신청|제출|통지|공고|거쳐/.test(x)) got.add('절차');
  }
  return [...got];
}
function softRedelegation(s, a, hit = null, articles = []) {
  const lead = s.split(/사항은|사항을/)[0] ?? '';
  const others = sentencesOf(a.text).filter((x) => x !== s && !/^제\s*\d+\s*조/.test(x.replace(/\s+/g, '')) && x.replace(/\s+/g, '').length >= 15);
  const PUBLIC = /요금|사용료|수수료|부담금|과태료|이용료|감면|자격|허가|신고|제한|의무|대상자|지급\s*기준|선정\s*기준/;
  const INNER = /관리관|담당관|공무원의?\s*지정|사무\s*분장|분장\s*사무|사무의?\s*분담|직제|기구|정원|서식|대장|내부|과ㆍ부|담당관ㆍ과/;
  // “위원회 운영에 필요한 사항은 위원회의 의결을 거쳐 위원장이 정한다” — 회의 진행 같은 위원회 안의 일(대전 자료 점검, 2026. 12. 14.)
  if (INNER.test(lead) && !PUBLIC.test(lead)) return { why: '시청 내부 사무', how: '시청 내부 사무라 대체로 괜찮습니다. 주민에게 미치는 요금이나 의무, 자격 기준을 규칙에 넘긴 것이 아닌지만 보세요.' };
  if (/(?:위원회|협의회|심의회|연합회|협의체|방재단)[^.]{0,25}?운영[^.]{0,12}?(?:필요한|관(?:하여|한)[^.]{0,20}?(?:규정|정)하지\s*(?:아니|않))/.test(lead) && /(?:위원장|의장|회장|단장)이\s*(?:따로\s*)?정/.test(s)) return PUBLIC.test(lead.replace(/위원회[^.]{0,12}운영/g, '')) || /수당|여비|위촉|임기/.test(lead) ? null : { why: '위원회 안의 운영 세칙', how: '회의 진행 같은 위원회 안의 일이면 대체로 괜찮습니다. 위원 자격이나 수당처럼 조례에 둘 사항을 넘긴 것이 아닌지만 보세요.' };
  const titleWords = String(a.title ?? '').split(/[^가-힣]+/).filter((w) => w.length >= 3);
  const core = titleWords.some((w) => compact(lead).includes(w));
  const HOW = '앞 항에서 골자를 정했으면 대체로 괜찮습니다. 규칙이 주민에게 새 의무를 지우는지만 보세요.';
  // 법이 이미 “…외에 필요한 세부사항은 조례로”처럼 나머지만 조례에 맡겼는데, 조례가 그 나머지를 다시 규칙에 넘김(대전 시세 징수 조례 제3조③ ↔ 영 제91조의11⑦)
  const REST_WORD = /^(?:규정한|정한|규정하지|아니한|이외에|조례에서|조에서|까지에서)$/;
  const mine = matterWords(lead).filter((w) => !REST_WORD.test(w));
  const lawRest = hit?.delegation?.some((x) => /(?:규정|정)한\s*(?:것|사항)\s*(?:외에|이외에)[^.]*?필요한\s*(?:세부)?사항은[^.]*?조례로\s*정/.test(x) && matterWords(x).filter((w) => mine.includes(w)).length >= 1);
  if (/그\s*밖[에의]/.test(lead) && (others.length >= 1 || /하되|하고,|하며,/.test(lead)) && !KEY_MATTER.test(lead)) return { why: '골자는 조례에 있고 나머지만 규칙에 맡김', how: HOW };
  if (REMAINDER.test(lead) && !KEY_MATTER.test(lead) && !lawRest && (others.length >= 1 || /하되|하고,|하며,/.test(lead))) return { why: '골자는 조례에 있고 나머지만 규칙에 맡김', how: HOW };
  if (/하되,?[^.]*?(?:세부|자세한|구체적인)[^.]*?$/.test(lead)) return { why: '같은 문장에서 원칙을 정하고 세부만 규칙에 맡김', how: HOW.replace('앞 항에서', '같은 문장이나 앞 항에서') };
  if (/세부|자세한|구체적인/.test(lead) && others.length >= 2 && !core) return { why: '골자는 조례에 있고 세부만 규칙에 맡김', how: HOW };
  // 조 제목의 핵심 낱말이 있어도, 같은 조의 다른 항(또는 이 문장이 가리킨 앞 조)에 골자가 둘 이상 있고 세부만 넘기면 참고.
  // 한도액·조건·지급기준을 넘기면 조례에 요건이 있어야 한다 — 골자 없이 통째로 넘긴 것(서울 도시정비 조례 제91조)은 그대로 확인 필요
  if (DETAIL_ONLY.test(s) && !lawRest) {
    const cited = [...String(lead).matchAll(/(?<!(?:법|영|령|」)\s*)제(\d+)조(?:의(\d+))?/g)].map((m) => articles.find((b) => b !== a && +b.jo === +m[1] && +(b.joSub || 0) === +(m[2] || 0))).filter(Boolean);
    const gist = gistOf([...others, ...cited.flatMap((b) => sentencesOf(b.text))]);
    if (gist.length >= 2 && (!KEY_MATTER.test(lead) || gist.includes('요건'))) return { why: '골자(대상·요건·절차)는 조례에 있고 세부만 규칙에 맡겼습니다', how: '같은 조의 다른 항이나 앞 조에 골자가 있으면 대체로 괜찮습니다. 금액 상한(지급한도 등)이 규칙에만 있으면 조례에 두는 것도 검토하세요.' };
  }
  return null;
}

/**
 * 새 초안에서도 참고로 두는 것은 위원회 안의 운영 세칙뿐 — “그 밖에 위원회의 운영에 필요한 사항은 위원회의 의결을 거쳐 위원장이 정한다”(2026. 12. 26.)
 * 구성까지 나머지라는 말 없이 통째로 넘긴 것, 시장ㆍ규칙에 넘긴 것은 그대로 확인 필요로 둔다.
 */
function houseRule(s, soft) {
  if (soft?.why !== '위원회 안의 운영 세칙') return null;
  const lead = s.split(/사항은|사항을/)[0];
  return REMAINDER.test(lead) || /^\s*[①-⑳]?\s*기타\s|(?:규정|정)(?:한|된)\s*(?:것|사항)\s*외의/.test(lead) || (!/구성|조직|설치|기준/.test(lead) && /의결을\s*거쳐/.test(s)) ? soft : null;
}

/**
 * @param draft  { title, articles: [{ jo, joSub, title, text, deleted }] }
 * @param refs   collectReferences 결과 — { laws: [{ name, provisions: [{ label, title, text, delegation }] }], home }
 * @returns { items: [{ no, title, ask, answer: 'Y'|'N'|null, good, ok, auto, found: [{ article, detail, law }], note }], target, kind }
 */
export function selfCheck(draft, refs) {
  const articles = draft.articles.filter((a) => !a.deleted);
  const all = articles.map((a) => a.text).join('\n');
  const abbrs = lawAbbrs(all);
  const kind = /규칙$/.test(draft.title) ? '규칙' : '조례';
  const existing = !!refs.existing; // 이미 있는 자치법규를 훑는 중 — 잘못 짚기 쉬운 꼴은 ‘참고’로 둔다
  // 제명이 ‘운영규정’, ‘회의 운영세칙’처럼 끝나면 조례로 부르지 않는다(재점검 원인 L — 훈령ㆍ예규일 수 있다)
  const selfName = (/(규정|세칙)$/.exec(String(draft.title).trim()) ?? [])[1];
  const word = selfName ?? kind;
  const subj = `이 ${word}${word === '조례' ? '는' : '은'}`;
  const subjGa = `이 ${word}${word === '조례' ? '가' : '이'}`;
  const notOrd = selfName ? ` 이 ${selfName}이 훈령ㆍ예규 같은 내부 규정이면 조례의 위임근거를 묻는 1번 대상인지 먼저 확인하세요.` : '';
  // 우리 기관 단계에 조례로 맡긴 위임 조항 — 다른 단계(시·군·구·교육감) 몫은 뺀다
  const deleg = refs.laws.flatMap((l) => l.provisions.filter((p) => p.delegation?.length && !otherUnit(p.delegation, refs)).map((p) => ({ law: l.name, ...p })));
  const lawTexts = refs.laws.flatMap((l) => l.provisions.map((p) => ({ law: l.name, label: p.label, text: p.text })));
  const res = Object.fromEntries(ITEMS.map((it) => [it.no, { ...it, answer: null, auto: true, found: [], note: '' }]));
  const set = (no, answer, note = '') => Object.assign(res[no], { answer, note });
  const noDeleg = '인용한 상위법에서 조례로 정하라는 위임 조항을 찾지 못했습니다 — 위임조례가 아니면 해당 없음, 위임조례면 근거 법령을 조문에 「」로 인용했는지 확인하세요.';

  // 1. 위임근거 명시 — 목적 조에 위임한 법의 이름과 “위임”
  const purpose = articles.find((a) => /목적/.test(a.title ?? '')) ?? articles[0];
  if (!deleg.length) set('1', null, noDeleg);
  else {
    const lawsNamed = [...new Set(deleg.map((d) => d.law))];
    // 시행령이 맡겼어도 목적 조에 그 법률(또는 시행령)을 적었으면 된다 — 「건축물관리법」 ↔ 「건축물관리법 시행령」
    const base = (n) => n.replace(/\s*시행(?:령|규칙)$/, '');
    const inPurpose = [...String(purpose?.text ?? '').matchAll(/「\s*([^」]+?)\s*」/g)].map((m) => nameKeyOf(base(m[1])));
    const named = lawsNamed.filter((n) => inPurpose.includes(nameKeyOf(base(n))));
    // “위임된 사항” 말고 “「법」 제N조에 따라”·“근거하여”처럼 근거 조를 밝힌 꼴도 위임근거 명시로 본다(기존 조례 전체에 돌려 보고, 11. 26.)
    const ok = named.length > 0 && /위임|에\s*따라|에\s*근거/.test(purpose?.text ?? '');
    set('1', ok ? 'Y' : 'N', ok ? `목적 조에 「${named[0]}」의 위임을 밝혔습니다.` : '');
    if (!ok) {
      const article = purpose ? joName(purpose) : '제1조';
      const pText = purpose?.text ?? '';
      const pCites = [...pText.matchAll(/「\s*([^」]+?)\s*」/g)].map((m) => m[1].trim());
      const body = articles.filter((a) => a !== purpose);
      // 그 법과 시행령·시행규칙을 한 묶음으로 본다
      const famOf = (n) => { const b = base(n); return [b, `${b} 시행령`, `${b} 시행규칙`]; };
      const citesLaw = (a, n) => citedChainSpans(a.text, n, abbrs).length > 0 || nameKeyOf(a.text).includes(`「${nameKeyOf(n)}」`);
      const stat = (law) => {
        const fam = famOf(law);
        const citing = body.filter((a) => fam.some((n) => citesLaw(a, n)));
        const abbr = [...abbrs.values()].some((v) => fam.map(compact).includes(compact(v)));
        const title = lcs(compact(String(draft.title).replace(REGION_NAMES, '')), compact(base(law)).replace(/(?:에관한)?(?:특별법|기본법|법률|법)$/, ''));
        // 받는 꼴: 인용한 조·항에 진짜 위임 문장이 있다(항을 적지 않았으면 그 조에 있으면 된다. 위임 문장이 “제1항에 따른 …”이라고 가리킨 항도 같은 일)
        const recv = new Set(), acts = new Set(), owns = new Set();
        for (const d of deleg.filter((x) => fam.map(compact).includes(compact(x.law)))) {
          // hos: 위임 문장이 호 줄(“28. … 조례로 정하는 기준 …”)에만 있는 항 — 그 항의 다른 호를 집어 인용한 것은 위임을 받은 것이 아니다
          //   (대전 도시개발체비지 관리 조례 제5조 “영 제38조제1항제20호에 따라” ↔ 조례에 맡긴 것은 제28호뿐, 2026. 12. 4.)
          const hangs = new Set(), hos = new Map(), whole = new Set(); let h = 0;
          for (const l of String(d.text).split('\n')) {
            h = hangOf(l) || h;
            if (!TRUE_DELEG.test(l)) continue;
            hangs.add(h);
            for (const m of l.matchAll(/제(\d+)항/g)) { hangs.add(+m[1]); whole.add(+m[1]); }
            const ho = l.match(/^\s*(\d+)\.\s/)?.[1];
            if (ho) (hos.get(h) ?? hos.set(h, new Set()).get(h)).add(+ho); else whole.add(h);
          }
          if (!hangs.size) continue;
          const [, jo, joSub] = d.label.match(/제(\d+)조(?:의(\d+))?/) ?? [];
          const hoOk = (hang, ho) => !ho || whole.has(hang) || !hos.has(hang) || hos.get(hang).has(+ho);
          for (const a of body) for (const sp of citedChainSpans(a.text, d.law, abbrs)) for (const m of sp.chain.matchAll(/제(\d+)조(?:의(\d+))?(?:제(\d+)항)?(?:제(\d+)호)?/g)) {
            if (!(m[1] === jo && (m[2] ?? '') === (joSub ?? '') && (!m[3] || hangs.has(+m[3]) || hangs.has(0)))) continue;
            if (!hoOk(m[3] ? +m[3] : 0, m[4]) || (!m[3] && m[4] && !hoOk(0, m[4]))) continue;
            const after = a.text.slice(sp.end, sp.end + 60);
            // “법 제15조제1항에 따른 건축물을 제외한” — 법의 대상에서 뺀 것을 가리킨 것은 위임을 받은 것이 아니다(재점검 원인 A: 대전 절수설비 조례 제4조)
            if (/^[^.]{0,50}?제외한/.test(after)) continue;
            recv.add(joName(a).replace(/\(.*$/, ''));
            // “법 제6조(및 「○○ 조례」 제4조)에 따른 주거종합계획”처럼 법의 낱말만 빌려 쓴 꼴이 아닌 것
            //   “영 제38조제1항 각 호의 어느 하나에 해당하는 경우”처럼 법이 든 경우(조건)만 빌려 쓴 꼴도 위임을 받은 것이 아니다(대전 도시개발체비지 관리 조례 제4조, 2026. 12. 4.)
            //   “법 제19조제3항 각 호의 어느 하나에 해당하는 자는 …”처럼 법이 조례에 맡긴 대상을 정하는 꼴은 위임을 받은 것이라 그대로 센다(대전 지역개발기금 설치 조례 제7조)
            if (!/^(?:\s*(?:및|와|과|ㆍ)\s[^.]{0,40}?)?\s*(?:의\s*규정)?에\s*(?:따른|의한)\s/.test(after) && !/^\s*(?:각\s*호(?:의)?\s*(?:어느\s*하나)?에\s*|에\s*)?해당(?:하는|할|한)\s*경우/.test(after)) owns.add(joName(a).replace(/\(.*$/, ''));
            // “법 제4조에 따라 … 출자할 수 있다”처럼 그 위임에 따라 무엇을 하는 꼴(“…에 따라 산정한 시가”처럼 꾸미는 말은 뺀다)
            const act = after.match(/^\s*(?:의\s*규정)?에\s*(?:따라|의하여|의해|근거하여)\s*(\S+)/);
            if (act && !/(?:한|된|하는|되는|할|될|인)$/.test(act[1])) acts.add(joName(a).replace(/\(.*$/, ''));
          }
        }
        // 그 법의 위임이 모두 시ㆍ군ㆍ구 조례 몫인지(“특별자치시ㆍ특별자치도ㆍ시ㆍ군ㆍ구의 조례”)
        const lines = deleg.filter((x) => fam.map(compact).includes(compact(x.law))).flatMap((x) => x.delegation);
        //   “시ㆍ도 또는 시ㆍ군ㆍ구의 조례”, “특별시ㆍ광역시ㆍ…ㆍ특별자치도 또는 시ㆍ군ㆍ구의 조례”는 시ㆍ도 조례도 포함한다(재점검: 대전 헌혈 권장 조례 ↔ 「혈액관리법」 제4조의6②)
        const lower = refs.home && !/(?:시|군|구)$/.test(String(refs.home).split(/\s+/).slice(1).join('')) && lines.length > 0 && lines.every((l) => /시ㆍ군ㆍ구(?:\([^)]*\))?의?\s*조례/.test(l) && !/시ㆍ도(?:의)?\s*조례|(?:특별시|광역시)(?:ㆍ[^ ]*)?의?\s*조례|(?:시ㆍ도|특별시|광역시|특별자치도|도)(?:ㆍ[^\s]*)?\s*(?:또는|및|와|과|이나)\s*시ㆍ군ㆍ구/.test(l));
        // 조례 전체가 그 법을 시행하는지 — 정의 조에서 용어만 빌린 것은 빼고 센다. 인용 조 비율만으로는 정하지 않고,
        //   비율이 높을 때도 그 위임에 따라 무엇을 하는 조가 있어야 한다(재점검 원인 A: 서울 승차구매점 조례, 대전 절수설비 조례 — 2026. 12. 2.)
        const citingND = citing.filter((a) => !/정의/.test(a.title ?? ''));
        const whole = citing.length >= 2 && ((abbr && owns.size >= 1) || title >= 5 || (citingND.length >= 2 && citing.length / Math.max(1, articles.length) > 0.26 && acts.size >= 1));
        return { law, citing, abbr, title, recv, acts, lower, whole, defOnly: citing.length > 0 && citing.every((a) => /정의/.test(a.title ?? '')) };
      };
      const labels = (list) => list.slice(0, 3).map((a) => joName(a).replace(/\(.*$/, '')).join('·') + (list.length > 3 ? ' 등' : '');
      // 법률과 시행령을 함께 받았으면 둘 다 적는다 — “「○○법」 및 같은 법 시행령에서 위임된 사항”
      const nameBoth = (law) => { const b = base(law); const both = body.some((a) => citesLaw(a, b)) && body.some((a) => citesLaw(a, `${b} 시행령`)); return both ? `「${b}」 및 같은 법 시행령` : `「${law}」`; };
      // 법제처는 목적 조에 위임 근거를 밝히는 것을 “바람직”하다고만 본다(의견제시 18-0093) — 위반처럼 읽히지 않게 권고로 쓴다(2026. 12. 4. 사용자 결정)
      const say = (law) => `“${subj} ${nameBoth(law)}에서 위임된 사항과 그 시행에 필요한 사항을 규정함을 목적으로 한다”처럼 밝혀 두는 것이 바람직합니다(법제처 의견제시 사례 18-0093). 위반은 아닙니다.`;
      const push = (lv, law, detail, why = '') => res['1'].found.push({ article, detail, law, lv, ...(why ? { why } : {}) });
      const low = (law, main, how, why) => push(3, law, `${main} — ${how}`, why);
      const L0 = lawsNamed[0];
      // 위임 조항이 아닌 조로만 부른 법(“「지방재정법」 제17조제1항에 따라 지원”)은 이 조례의 위임 근거가 아니다 — 새 초안도 참고로(2026. 12. 26.)
      const borrowed = (law) => { const used = citedIn(all, law, abbrs); return (used.size > 0 || body.some((a) => citesLaw(a, law))) && !deleg.some((d) => d.law === law && used.has(d.label)); };
      if (!existing && !named.length && lawsNamed.every(borrowed)) low(L0, `목적 조에 「${L0}」 이름이 없지만, 이 안은 그 법의 위임 조항을 인용하지 않았습니다`, '법의 위임 없이 만든 자치법규라면 그대로 두어도 됩니다. 위임받아 만든 것이면 위임한 조를 인용하세요.', '위임 조항이 아닌 조만 인용함');
      else if (!existing) push(2, L0, `목적 조에 ${named.length ? '“위임”이라는 말이' : `「${L0}」 이름이`} 없습니다 — ${say(L0)}`);
      else if (named.length) {
        // 목적 조에 그 법 이름이 이미 있다 — “제○조에 따른”, “규정에 의하여”처럼 근거를 밝혔거나 이름을 적어 둔 것(전수 점검 원인 C)
        const withJo = new RegExp(`「\\s*${esc(named[0]).replace(/\s+/g, '\\s*')}[^」]*」\\s*제\\s*\\d+\\s*조`).test(pText);
        low(named[0], `목적 조에 「${named[0]}」${eulReul(named[0])} 이미 적었습니다. “위임”이라는 낱말만 없습니다`, `그대로 두어도 됩니다.${withJo ? '' : ' 조 번호까지 적으면 근거가 더 분명해집니다.'}`, '목적 조에 근거 법령을 이미 밝힘');
      } else if (kind === '규칙' && (pCites.length || /조례\s*시행규칙$/.test(draft.title))) {
        // 규칙이 목적 조에 상위 조례나 부령을 밝혔으면 충분하다(원인 B)
        low(L0, `목적 조에 「${L0}」 이름은 없지만, 이 규칙은 목적 조에 ${pCites.length ? `「${pCites[0]}」${eulReul(pCites[0])}` : '상위 조례를'} 밝혔습니다`, '규칙은 상위 조례(또는 부령)를 밝혔으면 충분합니다. 법률 이름까지 적을 필요는 없습니다. 본문의 법령 인용은 서식이나 절차를 가리킨 것일 수 있습니다.', '규칙이 목적 조에 상위 조례를 밝힘');
      } else if (pCites.length) {
        // 목적 조에 다른 근거가 따로 있다(원인 D)
        low(L0, `목적 조에 「${L0}」 이름은 없지만, 목적 조에 다른 근거(「${pCites[0]}」)를 이미 밝혔습니다`, `「${L0}」${/[가-힣]$/.test(L0) ? '은(는)' : '은'} 본문에서 다른 뜻으로 언급된 것일 수 있습니다. 그대로 두어도 되는지만 보세요.`, '목적 조에 다른 근거가 있음');
      } else {
        const stats = lawsNamed.map(stat);
        const strong = stats.filter((x) => x.whole && !x.lower).sort((a, b) => b.citing.length - a.citing.length)[0];
        if (strong) push(2, strong.law, `목적 조에 「${strong.law}」 이름이 없습니다 — ${say(strong.law)}${notOrd}`);
        else {
          const x = stats[0];
          if (x.lower) low(x.law, `목적 조에 「${x.law}」 이름이 없지만, 그 법이 조례에 맡긴 일은 시ㆍ군ㆍ구 조례 몫으로 보입니다`, '시ㆍ도 조례의 위임 근거가 아닐 수 있습니다. 정의나 대상을 가리키려고 인용한 것이면 그대로 두어도 됩니다.', '시ㆍ군ㆍ구 조례에 맡긴 위임');
          else if (x.defOnly) low(x.law, `목적 조에 「${x.law}」 이름이 없지만, 이 법은 정의 조(${labels(x.citing)})에서만 인용했습니다`, `정의에서 용어를 빌린 법은 위임 근거가 아닐 수 있습니다. ${subjGa} 법의 위임 없이 만든 자치${kind}라면 그대로 두어도 됩니다.`, '정의에서 용어를 빌린 법');
          else if (x.citing.length >= 2) low(x.law, `목적 조에 「${x.law}」 이름이 없지만, 일부 조문(${labels(x.citing)})만 이 법에 기대고 있습니다`, `해당 조문에 근거를 밝혔다면 그대로 두어도 됩니다. ${word} 전체가 이 법의 위임을 받아 만든 것일 때만 목적 조에 적으세요.`, '일부 조문만 이 법에 기댐');
          else low(x.law, `목적 조에 「${x.law}」 이름이 없지만, 이 법은 본문${x.citing.length ? `(${labels(x.citing)})` : ''}에서 다른 뜻으로 언급된 것일 수 있습니다`, '법인 종류나 대상, 장소, 지원 수단을 가리키려고 든 것이면 위임 근거가 아닙니다. 그 조문이 법의 위임을 받아 정한 것이면 그 조문에 근거를 밝힌 것으로 충분한지만 보세요.', '본문에서 다른 뜻으로 언급된 법');
        }
      }
      if (res['1'].found.every((x) => x.lv === 3)) set('1', null, '목적 조에 적지 않아도 되는 까닭이 있어 참고로 두었습니다 — 담당자가 확인하세요.');
    }
  }

  // 2. 위임형식 준수 — 법령이 “조례로” 정하라는데 규칙(안)
  if (!deleg.length) set('2', null, noDeleg);
  else if (kind === '규칙' && /조례\s*시행규칙$/.test(draft.title)) set('2', null, '조례의 시행규칙입니다 — 상위법이 조례에 맡긴 사항을 조례가 정하고 규칙에는 세부만 맡겼는지 조례와 함께 확인하세요.');
  else if (kind === '규칙') {
    // 이미 있는 규칙을 볼 때 — 인용한 조에 다른 일의 조례 위임이 함께 있을 수 있다(「지방공무원법」 제14조⑤ 실비보상 ↔ 소청심사위원회 운영규칙).
    // 맡긴 사항 낱말이 규칙 제명에 나오는 위임만 본다. 새로 쓰는 규칙(안)도 같은 기준 — 제명과 무관한 위임은 이 규칙의 일이 아니다
    const titleC = compact(draft.title);
    // 낱말 앞 네 글자가 제명에 있으면(“통합지원협의체” ↔ 「… 통합지원에 관한 규칙」) 그 일의 위임
    const related = deleg.filter((d) => d.delegation.some((x) => matterWords(x).some((w) => w.length >= 3 && titleC.includes(compact(w).slice(0, 4)))));
    const pc2 = [...String(purpose?.text ?? '').matchAll(/「\s*([^」]+?)\s*」/g)].map((m) => m[1].trim());
    for (const d of related) {
      const line = d.delegation[0];
      // 법령이 “대신하게 할 수 있다”, “하려는 경우”처럼 골라 쓰게 한 일(전수 점검 52번), 목적 조에 상위 조례·부령을 밝힌 규칙(64번)은 참고
      const optional = /(?:대신|대행|갈음|통합)[^.]{0,40}?할\s*수\s*있|하려는\s*경우|하려면|조례로\s*정하는\s*바에\s*따라[^.]{0,80}?할\s*수\s*있다/.test(line);
      if (existing && optional) res['2'].found.push({ article: null, lv: 3, why: '법령이 골라 쓰게 한 일', detail: `상위법(「${d.law}」 ${d.label})에 조례로 정하게 한 문장이 있습니다: “${clip(line)}” — 법령이 골라 쓸 수 있게 한 방법입니다. 이 규칙이 그 방법을 쓰지 않았다면 해당이 없습니다.`, law: d.law });
      else if (existing && pc2.length) res['2'].found.push({ article: null, lv: 3, why: '목적 조에 상위 조례·부령을 밝힌 규칙', detail: `상위법(「${d.law}」 ${d.label})에 조례로 정하게 한 문장이 있습니다: “${clip(line)}” — 이 규칙은 목적 조에 「${pc2[0]}」${eulReul(pc2[0])} 밝혔습니다. 법이 조례에 맡긴 일은 그 조례가 정했는지 함께 보세요.`, law: d.law });
      else res['2'].found.push({ article: null, lv: 2, detail: `상위법(「${d.law}」 ${d.label})이 조례로 정하라고 합니다: “${clip(line)}” — 규칙이 아니라 조례로 정해야 합니다.`, law: d.law });
    }
    if (related.length && res['2'].found.some((x) => x.lv !== 3)) set('2', 'N');
    else if (related.length) set('2', null, '법령이 조례에 맡긴 문장이 있지만 이 규칙의 일이 아닐 수 있어 참고로 두었습니다 — 담당자가 확인하세요.');
    else set('2', null, '인용한 상위법 조에 조례 위임이 있지만 이 규칙의 제명과 다른 일로 보입니다 — 담당자가 확인하세요.');
  } else if (!existing && res['1'].found.length && res['1'].found.every((x) => x.why === '위임 조항이 아닌 조만 인용함')) set('2', null, '이 안이 인용한 조는 조례로 정하라는 위임 조항이 아닙니다 — 위임조례가 아니면 해당 없음입니다.');
  else set('2', 'Y', '상위법이 조례로 정하라고 한 사항을 조례(안)로 정합니다.');

  // 3. 포괄적 재위임 — 위임받은 조의 “…에 필요한 사항은 규칙으로 정한다”
  const REDELEG = /사항은\s*(?:[가-힣ㆍ]+\s*){0,2}?규칙으로\s*정(?:한다|할\s*수\s*있다)/;
  // “…사항은” 말고도 위임받은 것을 통째로 넘기는 꼴 — 법제처 의견제시 사례(2026. 12. 14. 대조, 31건 중 0건을 찾던 것)
  //   “명칭과 관할구역은 규칙으로 정한다”(13-0413), “수수료는 규칙으로 정하여 부과한다”(22-0394), “규칙으로 정하는 건축물을 말한다”(14-0035),
  //   “자문단의 구성ㆍ운영 등에 필요한 사항은 구청장이 따로 정한다”(16-0261), “지정방식과 절차 등은 시장이 따로 정한다”(12-0281ㆍ15-0017),
  //   “감면율은 군수가 정한다”(24-0311), “세부 액수는 수탁기관이 … 운영규정으로 정한다”(26-0099), “시장ㆍ군수가 고시하는 … 기준”(25-0200)
  const REDELEG_MORE = /(?:은|는)\s(?:[^.]{0,40}?\s)?(?:규칙|훈령|고시|[가-힣]*규정)으로\s*정(?:한다|할\s*수\s*있다|하여|하고)|규칙으로\s*정하는\s*[가-힣]+(?:을|를)\s*말한다|(?:은|는)\s(?:[^.]{0,40}?\s)?(?:시장|군수|구청장|도지사|교육감|[가-힣]{1,8}장)(?:이|가)\s*(?:따로\s*|별도로\s*)?정(?:한다|하여\s*고시한다|할\s*수\s*있다)|(?:시장|군수|구청장|도지사)(?:[ㆍ·](?:시장|군수|구청장))*(?:이|가)\s*(?:정하여\s*)?고시하는\s[^.]{0,30}?기준/;
  for (const a of articles) {
    for (const s of sentencesOf(a.text)) {
      if (!(REDELEG.test(s) || REDELEG_MORE.test(s)) || /이\s*조례(?:의)?\s*시행/.test(s)) continue;
      const mine = matterWords(s);
      const toWhom = /(?:규칙|훈령|고시|규정)으로\s*정/.test(s) ? '규칙' : '시장 등에게';
      const overlap = (d) => d.delegation.some((x) => { const w = matterWords(x), same = mine.filter((m) => w.includes(m)); return w.length && same.length * 2 >= Math.max(2, w.length) && (same.some((m) => !COMMON.has(m)) || w.every((y) => COMMON.has(y))); });
      // 이 조가 그 위임 조항을 인용했거나, 넘긴 사항 낱말이 위임 문장과 절반 이상 겹치면 위임받은 사항을 다시 넘긴 것.
      // 이미 있는 자치법규는 그 문장이 든 항(또는 그 문장이 “제1항에 따른”으로 가리킨 항)이 인용했을 때만 짝짓는다 — 같은 조 다른 항의 인용으로 짝짓던 것(재점검 원인 F: 서울 금연 조례 제7조③ ↔ ④의 「주택법」)
      const scope = existing ? hangScope(a.text, s) : a.text;
      // 새 꼴(“감면율은 군수가 정한다”)은 넘긴 것의 이름이 위임 문장 낱말과 닮았으면(“주차요금”↔“주차요금 감면”) 짝짓는다 — 법제처 의견제시 24-0311ㆍ13-0413(2026. 12. 14.)
      const more = !REDELEG.test(s);
      const near = (d) => more && d.delegation.some((x) => { const w = matterWords(x); const m = mine.filter((v) => v.length >= 2 && w.some((y) => alike(y, v))); return m.length >= 2 || (m.length >= 1 && w.length <= 3); });
      // 인용한 위임 조항이 먼저다 — 낱말만 닮은 앞 조항의 이름을 대던 것(대전 도시정비 조례 제23조, 2026. 12. 22.)
      const cited = deleg.find((d) => citedIn(scope, d.law, abbrs).has(d.label));
      // 글자만 닮은 짝(“관광안내소”↔“관광”)은 다른 일일 때가 많다 — 이미 있는 조례면 지우지 않고 참고로만 남긴다(2026. 12. 22.)
      const rawMine = matterWords(s, true);
      const loose = (d) => d.delegation.some((x) => { const w = matterWords(x, true); if (w.length && rawMine.filter((m) => w.includes(m)).length * 2 >= Math.max(2, w.length)) return true; const m = more ? rawMine.filter((v) => w.some((y) => y.includes(v) || v.includes(y))) : []; return m.length >= 2 || (m.length >= 1 && w.length <= 3); });
      const firm = cited ?? deleg.find((d) => overlap(d) || near(d));
      const hit = firm ?? deleg.find(loose);
      const guess = hit && !firm ? { why: '짝지은 위임 조항과 같은 일인지 분명하지 않음', how: '이 조가 그 조항을 인용하지 않고 낱말만 닮아 다른 일일 수 있습니다. 같은 일이면 기준ㆍ절차의 골자가 조례에 있는지 보세요.' } : null;
      const wideAll = !hit && existing ? deleg.filter((d) => citedIn(a.text, d.law, abbrs).has(d.label)) : [];
      // 다른 항이 인용했어도 그 항과 같은 일(넘긴 사항 낱말이 그 항에 나옴 — “포상금”)이면 짝짓는다(대전 도시 및 주거환경정비 조례 제60조④)
      const sameThing = (d) => hangChunks(a.text).some((c) => citedIn(c, d.law, abbrs).has(d.label) && mine.some((w) => w.length >= 2 && compact(c).includes(w)));
      const hit2 = hit ?? wideAll.find(sameThing);
      const wide = hit2 ? null : wideAll[0];
      if (wide) {
        res['3'].found.push({ article: joName(a), lv: 3, why: '같은 조의 다른 항이 인용한 위임 조항', detail: `“${clip(s)}” — 상위법(「${wide.law}」 ${wide.label})은 이 조의 다른 항이 인용했고, 이 문장이 든 항은 그 위임과 이어지지 않습니다. 같은 일이 아니면 그대로 두어도 됩니다. 같은 일이면 기준·절차의 골자가 조례에 있는지 보세요.`, law: wide.law });
        continue;
      }
      if (!hit2) {
        // 항을 끊지 않고 조 전체를 한 문장으로 읽으면 짝지어지던 것 — 다른 항의 낱말 때문에 짝지은 것일 수 있다(전수 점검 12번). 지우지 않고 참고로 남긴다
        if (!existing) continue;
        const blob = legacySentencesOf(a.text).find((x) => x.includes(s.slice(0, 30))) ?? '';
        const w0 = matterWords(blob, true);
        const old = blob && blob !== s ? deleg.find((d) => d.delegation.some((x) => { const w = matterWords(x, true); return w.length && w0.filter((m) => w.includes(m)).length * 2 >= Math.max(2, w.length); })) : null;
        if (!old) continue;
        const soft0 = softRedelegation(s, a, null, articles);
        res['3'].found.push({ article: joName(a), lv: 3, why: soft0?.why ?? '짝지은 위임 조항과 같은 일인지 분명하지 않음', detail: `“${clip(s)}” — 상위법(「${old.law}」 ${old.label})이 조례에 맡긴 일과 같은 일인지 분명하지 않습니다. ${soft0?.how ?? '같은 일이 아니면 그대로 두어도 됩니다. 같은 일이면 기준·절차의 골자가 조례에 있는지 보세요.'}`, law: old.law });
        continue;
      }
      // 새 초안도 — 목적 조에도 없고 그 위임 조항을 어디서도 인용하지 않은 법과 낱말만 겹친 짝은 다른 일이다
      //   (“위원회의 운영에 필요한 사항은 위원장이 정한다” ↔ 정의에서만 부른 「고등교육법」 제59조의3, 2026. 12. 25.)
      //   그 법을 다른 조항으로만 인용한 안일 때만 — 법을 아예 인용하지 않은 안은 그대로 짚는다(법제처 의견제시 사례)
      //   이름만 적은 법(미세먼지 조례의 지원 기준 ↔ 「지방세법」 제78조), 정의 조에서 용어만 빌린 위임 조항도 같다(2026. 12. 26.)
      const lawBase = nameKeyOf(hit2.law.replace(/\s*시행(?:령|규칙)$/, ''));
      const outside = articles.filter((x) => !/정의/.test(x.title ?? '')).map((x) => x.text).join('\n');
      const used = !existing && !cited ? citedIn(outside, hit2.law, abbrs) : null;
      const stray = !!used && nameKeyOf(all).includes(`「${lawBase}`) && !deleg.some((d) => d.law === hit2.law && used.has(d.label)) && !nameKeyOf(purpose?.text ?? '').includes(`「${lawBase}`);
      const soft = stray ? { why: '짝지은 위임 조항과 같은 일인지 분명하지 않음', how: '이 안은 그 조항을 인용하지 않고 낱말만 닮아 다른 일일 수 있습니다. 같은 일이면 기준ㆍ절차의 골자가 조례에 있는지 보세요.' }
        : existing ? (more && kind === '규칙' ? { why: '규칙 안에서 세부를 시장에게 맡김', how: '이미 규칙으로 정한 일의 세부를 시장에게 맡긴 것이면 대체로 괜찮습니다. 조례가 정할 기준을 넘긴 것이 아닌지만 보세요.' } : softRedelegation(s, a, hit2, articles) ?? (hit2 === hit ? guess : null)) : houseRule(s, softRedelegation(s, a, hit2, articles));
      if (soft) res['3'].found.push({ article: joName(a), lv: 3, why: soft.why, detail: `“${clip(s)}” — 상위법(「${hit2.law}」 ${hit2.label})이 조례에 맡긴 일과 이어진 조에서 ${toWhom === '규칙' ? '규칙으로' : toWhom} 넘긴 문장입니다. ${soft.how}`, law: hit2.law });
      else res['3'].found.push({ article: joName(a), lv: 2, detail: `“${clip(s)}” — 상위법(「${hit2.law}」 ${hit2.label})이 조례로 정하라고 한 사항을 기준 없이 ${toWhom === '규칙' ? '규칙으로' : toWhom} 넘긴 것으로 보입니다. 기준·절차의 골자는 조례에 쓰고 세부만 규칙에 맡기세요.`, law: hit2.law });
    }
  }
  if (res['3'].found.length && res['3'].found.every((x) => x.lv === 3)) set('3', null, '규칙에 넘긴 문장이 있지만 골자가 조례에 있거나 내부 사무로 보여 참고로 두었습니다 — 담당자가 확인하세요.');
  else set('3', res['3'].found.length ? 'Y' : deleg.length ? 'N' : null, deleg.length ? '' : noDeleg);

  // 4. 단순 재기재 — 지역 이름·단체장 명칭을 같은 표시로 바꾸고 상위법 문장과 그대로 같은 문장(후보만)
  // 단체장 명칭은 조사까지 한 표시로 — 법 “시ㆍ도지사는” ↔ 조례 “시장은”
  const HEAD_WORD = /(?:시ㆍ도지사|시장ㆍ군수ㆍ구청장|지방자치단체의\s*장|특별시장|광역시장|특별자치시장|특별자치도지사|도지사|시장|군수|구청장)(?:은|는|이|가)?(?=\s)/g;
  const norm = (s) => compact(s.replace(HEAD_WORD, '@장 ').replace(REGION_NAMES, '@')).replace(/^[①-⑳]/, '');
  const lawNorm = lawTexts.map((x) => ({ ...x, t: norm(x.text) }));
  for (const a of articles) {
    for (const s of sentencesOf(a.text)) {
      const c = norm(s);
      if (c.length < 30) continue;
      const hit = lawNorm.find((x) => x.t.includes(c));
      if (!hit) continue;
      // 어느 법령에나 있는 문장(“다만, 다음 각 호의 어느 하나에 해당하는 경우에는 그러하지 아니하다”), 법이 “다음 각 호 … 중 조례로 정하는”이라고 한 목록에서 골라 적은 것은 참고(전수 점검 2·89번)
      const common = /^(?:다만,?|이경우)?(?:다음각호|제\d+항각호)의?(?:어느하나에해당하는경우(?:에는|는)?(?:그러하지아니하다|예외로한다|제외한다)|사항을포함하여야한다|와같다|과같다)\.?$/.test(compact(s).replace(/^[①-⑳➀-➉]/, ''));
      // 목록 표시는 호(“1.”)·목(“가.”)만 — 항 번호(“②”)로 시작하는 문장은 목록에서 고른 것이 아니다(재점검 2026. 12. 2.: 대전 지방보조금 관리 조례 제9조②를 놓침)
      const picked = TRUE_DELEG.test(hit.text) && /각\s*(?:호|목)/.test(hit.text) && /^(?:\d+\.|[가-하]\.)/.test(s.trim());
      // 법이 조례에 담으라고 한 기준 — “조례로 정하되, 다음 각 호의 기준에 따라야 한다”(「건축법 시행령」 제5조의5⑥),
      //   “제15조부터 제17조까지의 규정에 준하여 … 조례에 따라”(「자연환경보전법」 제26조). 그 조와 같은 문장은 법이 시킨 대로 담은 것일 수 있다
      const hitNo = +(hit.label.match(/제(\d+)조/)?.[1] ?? 0);
      const followed = /조례로\s*정하되[^.]{0,80}?(?:기준|사항)에\s*따라야/.test(hit.text)
        || lawTexts.some((x) => x.law === hit.law && [...x.text.matchAll(/제(\d+)조(?:의\d+)?(?:\s*부터\s*제(\d+)조(?:의\d+)?\s*까지)?(?:의\s*규정)?에\s*준하여[^.]{0,80}?조례/g)].some((m) => hitNo >= +m[1] && hitNo <= +(m[2] ?? m[1])));
      // 감면 조례가 따로 정한 감면에 「지방세특례제한법」 감면 조문과 같은 요건 문장을 쓴 것(재점검 원인 K — 시세 감면 조례)
      const sameReq = /감면/.test(draft.title) && /지방세특례제한법/.test(hit.law);
      // “1. “건축물”이란 「건축법」 제2조제1항제2호에 따른 건축물을 말한다.” — 이미 인용으로 쓴 정의는 옮겨 적은 것이 아니다. 흔한 문장도 새 초안에서 같이 본다(2026. 12. 27.)
      const quoted = /[“"][^”"]+[”"]\s*(?:이란|란)[^「]{0,20}「[^」]+」\s*제\d+조[^.]{0,40}?(?:에\s*따른|에서\s*정(?:한|하는)|에\s*의한|에\s*해당하는)[^.]{0,40}?말한다\.?$/.test(s.trim());
      if (quoted) res['4'].found.push({ article: joName(a), lv: 3, why: '이미 인용으로 쓴 정의', detail: `“${clip(s)}” — 상위법(「${hit.law}」 ${hit.label})과 같은 문장이지만 다른 법의 정의를 인용해 쓴 것이라 그대로 두어도 됩니다.`, law: hit.law });
      else if (common) res['4'].found.push({ article: joName(a), lv: 3, why: '어느 법령에나 있는 흔한 문장', detail: `“${clip(s)}” — 상위법(「${hit.law}」 ${hit.label})과 같은 문장이지만 어느 법령에나 있는 흔한 문장입니다. 옮겨 적은 것이 아닐 수 있어 그대로 두어도 됩니다.`, law: hit.law });
      else if (existing && picked) res['4'].found.push({ article: joName(a), lv: 3, why: '법령이 고르라고 한 목록', detail: `“${clip(s)}” — 상위법(「${hit.law}」 ${hit.label})과 같은 문장입니다. 그 조는 “다음 각 호 가운데 조례로 정하는” 것을 고르게 했으므로, 조례가 그 목록에서 골라 적은 것이면 위임받은 일입니다.`, law: hit.law });
      else if (existing && followed) res['4'].found.push({ article: joName(a), lv: 3, why: '법이 조례에 담으라고 한 기준', detail: `“${clip(s)}” — 상위법(「${hit.law}」 ${hit.label})과 같은 문장입니다. 법이 그 기준에 따르거나 준하여 조례로 정하라고 했으므로, 법이 시킨 대로 조례에 담은 것이면 그대로 두어도 됩니다.`, law: hit.law });
      else if (existing && sameReq) res['4'].found.push({ article: joName(a), lv: 3, why: '조례가 따로 정한 감면에 같은 요건을 씀', detail: `“${clip(s)}” — 상위법(「${hit.law}」 ${hit.label})의 감면 요건과 같은 문장입니다. 조례가 따로 정한 감면에 같은 요건을 적용한 것이면 그대로 두어도 됩니다. 법의 감면을 옮겨 적기만 했는지만 보세요.`, law: hit.law });
      else res['4'].found.push({ article: joName(a), lv: 2, detail: `“${clip(s)}” — 상위법(「${hit.law}」 ${hit.label})과 같은 문장입니다. 상위법을 옮겨 적기만 했으면 “「${hit.law}」 ${hit.label}에 따른 …”으로 인용하거나 빼세요.`, law: hit.law });
      break;
    }
  }
  set('4', null, res['4'].found.length ? '상위법과 같은 문장이 있습니다 — 읽기 편하게 둔 것인지, 옮겨 적기만 한 것인지 담당자가 판단하세요.' : '상위법과 글자 그대로 같은 문장은 찾지 못했습니다 — 뜻만 같게 옮긴 문장은 담당자가 확인하세요.');
  res['4'].auto = false;

  // 5. 위임사항 미기재 — 대체로 규칙으로 가를 수 없다. 다만 법제처가 거듭 위임 범위 밖이라 한 꼴은 짚는다(2026. 12. 14. 사례 대조)
  //   거주기간 요건: 의견제시 15-0139(논산 가축사육 거주 5년), 19-0208(봉화 주민등록 이전 거주 기간), 26-0193(태양광 개발행위허가 거주 기간) — 사례 6건 모두 불가, 가능 0건
  //   주민 동의 요건: 17-0057(태양광 주민 2분의 1 동의) 등 — 불가 5건, 가능 1건, 조건부 2건
  //   위임받은 조에서 권리제한 검사(checkup/rights.js)가 찾은 주민의 의무ㆍ금지ㆍ제한은 ‘참고’로 붙인다 — 법령이 맡긴 범위 안인지 담당자가 볼 것
  const RESIDE = /(?:주민등록|전입|거주|주소)[^.]{0,40}?(?:\d+|[일이삼사오육칠팔구십])\s*(?:년|개월)\s*(?:이상|미만|이\s*지나|을\s*초과|이\s*경과)|(?:\d+|[일이삼사오육칠팔구십])\s*(?:년|개월)\s*이상[^.]{0,15}?(?:거주|주민등록)/;
  const CONSENT = /(?:주민|세대주|세대|거주자|토지\s*소유자|소유자|이해관계인|이장|마을)[^.]{0,60}?(?:\d+\s*분의\s*\d+|\d+\s*퍼센트|\d+\s*%|과반수|전원)\s*(?:이상)?(?:의)?\s*(?:서면\s*)?동의|(?:주민|마을|이장)[^.]{0,20}?동의(?:서)?를\s*(?:받|첨부|제출)/;
  if (deleg.length) for (const a of articles) {
    if (/목적|정의/.test(a.title ?? '')) continue;
    const recv = deleg.some((d) => citedIn(a.text, d.law, abbrs).has(d.label));
    for (const s of sentencesOf(a.text)) {
      // “1년 이상 … 전입세대가 없고, 상시 거주 사실이 없는 건축물”은 빈 건축물의 뜻풀이다 — 사람에게 붙인 요건이 아니다
      const r = RESIDE.test(s.replace(/[^.]{0,60}(?:전입\s*세대|거주\s*사실|거주자|거주하는\s*사람)가?이?\s*없(?:는|고)[^.]{0,40}?(?:건축물|주택|빈집)/g, '')), c = !r && CONSENT.test(s);
      if (r || c) {
        // 인용한 상위법 조가 스스로 동의 비율이나 거주기간을 정했거나 조례에 맡겼으면 조례가 붙인 요건이 아니다(도시정비법 시행령 제12조, 공동주택관리법 제93조 — 2026. 12. 22.)
        const base = lawTexts.find((x) => citedIn(a.text, x.law, abbrs).has(x.label) && (r ? /거주|주민등록/ : /동의/).test(x.text));
        if (base) {
          res['5'].found.push({ article: joName(a), lv: 3, why: '인용한 상위법 조에 있는 요건', detail: `“${clip(s)}” — 상위법(「${base.law}」 ${base.label})에도 ${r ? '거주기간' : '동의'} 요건이 있습니다. 그 조가 정하거나 맡긴 범위 안인지 보세요.`, law: base.law });
          continue;
        }
        // 위임받지 않은 조에서 지원금ㆍ시설 이용 같은 혜택의 대상을 거주기간으로 정한 것은 허가ㆍ제한에 붙인 요건(법제처 사례)과 다르다 — 장수축하금, 자전거 지원, 장사시설 사용자격(2026. 12. 27.)
        const words = `${a.title ?? ''} ${a.text}`;
        if (r && !recv && /지급|지원|수여|감면|장려금|축하금|사용\s*자격|이용\s*자격/.test(`${a.title ?? ''} ${s}`) && !/허가|인가|면허|등록\s*기준|신고\s*(?:대상|수리)|제한\s*(?:구역|지역)|금지/.test(words)) {
          res['5'].found.push({ article: joName(a), lv: 3, why: '혜택을 줄 대상의 거주 요건', detail: `“${clip(s)}” — 지원이나 시설 이용의 대상을 거주기간으로 정했습니다. 주민에게 혜택을 주는 일이면 대체로 괜찮습니다. 기간이 지나치게 길어 꼭 필요한 사람이 빠지지 않는지만 보세요.` });
          continue;
        }
        res['5'].found.push({ article: joName(a), lv: 2, detail: `“${clip(s)}” — ${r ? '거주기간' : '주민 동의'} 요건을 붙였습니다. 법령이 조례에 맡긴 것이 시설ㆍ지역의 기준이면 ${r ? '거주기간 같은 사람의 요건' : '주민 동의 같은 절차 요건'}까지 맡긴 것으로 보기 어렵다는 것이 법제처 의견입니다(의견제시 ${r ? '15-0139, 19-0208' : '17-0057'}). 위임 조항이 이 요건을 맡겼는지 확인하세요.` });
        continue;
      }
      if (!recv) continue;
      const h = limitsIn(s, { ordName: draft.title }).filter((x) => !x.staff && /^(?:ban|duty|order|money)$/.test(x.type) && !/^\(행정청/.test(x.who ?? ''));
      if (h.length) res['5'].found.push({ article: joName(a), lv: 3, why: '위임받은 조의 주민 의무ㆍ제한', detail: `“${clip(s)}” — 위임받은 조에 주민의 의무나 제한이 있습니다. 법령이 조례에 맡긴 범위 안의 내용인지(대상을 넓히거나 요건을 더하지 않았는지) 보세요.` });
    }
  }
  set('5', null, res['5'].found.some((x) => x.lv === 2) ? '법령에 없는 요건으로 보이는 문장이 있습니다 — 위임 조항이 그것까지 맡겼는지 담당자가 확인하세요.' : '위임받은 사항 말고 별개 내용을 정했는지는 규칙으로 가를 수 없습니다 — 담당자가 위임 조항과 맞대어 확인하세요.');
  res['5'].auto = false;

  // 6. 강행규정 → 임의규정: 법령 “…를 둔다·설치하여야 한다·수립하여야 한다” ↔ 조례 “…를 둘 수 있다·설치할 수 있다·수립할 수 있다”
  const MUST = [
    { re: NAMED(`(?:위원회|협의회|심의회|협의체|센터|지원단|기금)`), duty: /^(?:[^.,을를]{0,20}?\s)?(?:둔다|두며|두어야|(?:설치|조성|적립|(?:설치|구성)ㆍ운영|(?:설치|조성)ㆍ운용)(?:하여야|한다))/, may: '(?:둘|두거나|설치할|설치ㆍ운영할|설치ㆍ운용할|조성할|조성ㆍ운용할|적립할|구성ㆍ운영할|구성할|운영할)\\s*수\\s*있' },
    { re: NAMED('계획'), duty: /^(?:[^.,을를]{0,20}?\s)?(?:수립하여야|수립한다|수립ㆍ시행하여야|수립ㆍ시행한다)/, may: '(?:수립할|수립ㆍ시행할)\\s*수\\s*있' },
  ];
  // 의무를 진 절이 다른 단위 몫이면 우리에게 못 박은 것이 아니다 — “시ㆍ도위원회에 … 재난방송협의회를 두어야 하고, 필요한 경우 시ㆍ군ㆍ구위원회에 … 둘 수 있다”(재난안전법 제12조②)를 구가 볼 때(2026. 12. 22.)
  const tier = resolveHome(refs.home ?? '대전광역시');
  const otherTier = (before) => {
    if (tier.level === 'sido' && !tier.local) return false; // 세종ㆍ제주
    const c = before.replace(/·/g, 'ㆍ').split(/(?:하고|하며|두고|두며|이며)[.,]?\s+/).at(-1);
    const up = /시ㆍ도|특별시|광역시|도지사/.test(c), low = /시ㆍ군|시장ㆍ군수|(?<![가-힣])(?:시장|군수|구청장)|자치구/.test(c);
    return up !== low && (tier.level === 'sido') !== up;
  };
  const mandated = new Map(); // 핵심 이름 → { name, law, label, may, keys }
  for (const x of lawTexts) for (const s of sentencesOf(x.text)) {
    if (!LOCAL.test(s)) continue;
    for (const m of MUST) for (const hit of s.matchAll(m.re)) {
      if (!m.duty.test(s.slice(hit.index + hit[0].length))) continue;
      if (otherTier(s.slice(0, hit.index + hit[0].length))) continue;
      const core = coreName(hit[1]);
      if (core.length >= 4 && !mandated.has(core)) mandated.set(core, { name: hit[1].trim(), law: x.law, label: x.label, may: m.may, keys: /위원회|협의회|심의회|협의체/.test(core) ? purposeKeys(s) : [] });
    }
  }
  // 이름 없이 “위원회를 설치ㆍ운영할 수 있다”고만 쓴 꼴(서식 6번 위반사례) — 법이 정한 위원회가 하는 일(“처우개선”)과 같은 문장이면 그 위원회
  const MAY_COMMITTEE = /(?:위원회|협의회)(?:를|을)[^.]{0,40}?(?:둘|설치할|설치ㆍ운영할|구성할|구성ㆍ운영할|운영할)수있/;
  for (const a of articles) for (const s of sentencesOf(a.text)) {
    const c = compact(s);
    for (const [core, m] of mandated) {
      // 그 위원회 이름으로 “둘 수 있다”, 또는 못 박은 그 조를 인용한 문장이 다른 이름으로 “둘 수 있다”
      const viaCite = citedIn(s, m.law, abbrs).has(m.label) && new RegExp(m.may).test(c) && !SUB_BODY.test(s);
      // “정비 지침을 수립ㆍ시행할 수 있다” — 못 박은 계획이 아니라 다른 것을 세우는 문장이다(2026. 12. 22.)
      if (viaCite && /계획$/.test(core) && /(?:지침|기준|대책|방안|시책)(?:을|를)(?:수립ㆍ시행|수립)할수있/.test(c) && !c.includes(core)) continue;
      const viaPurpose = !viaCite && m.keys.some((k) => c.includes(k)) && MAY_COMMITTEE.test(c) && !SUB_BODY.test(s);
      if (!viaCite && !viaPurpose && !new RegExp(`${esc(core)}(?:\\(이하[^)]*\\))?(?:를|을)[^.]{0,40}?${m.may.replace(/\\s\*/g, '')}`).test(c)) continue;
      // 법정 기구(계획)가 아닌 것을 그것과 “통합하여 운영할 수”, 그것에 “포함하여 수립할 수”, “공동으로 둘 수” 있게 한 문장(재점검 원인 H — 서울 건축물관리 조례 제11조②, 공영장례 조례 제4조①)
      //   새 초안도 같다. “교통안전기본계획에 포함하여 기본계획을 수립할 수 있다”처럼 사이에 다른 계획 이름이 끼거나 이름 꼬리가 같은 것도(2026. 12. 27.)
      const into = new RegExp(`${esc(core)}(?:이나[^.]{0,60}?)?에[^.]{0,40}?포함하여[^.]{0,40}?(?:수립ㆍ시행|수립)할수있`).test(c);
      if (into || (/(?:통합하여|통합|포함하여|공동으로|연계하여)(?:설치ㆍ|설치및)?(?:운영|수립ㆍ시행|수립|설치|구성|운용|둘)(?:할)?수있/.test(c) && !new RegExp(`${esc(core)}(?:\\(이하[^)]*\\))?(?:를|을)`).test(c))) {
        res['6'].found.push({ article: joName(a), lv: 3, why: '법정 기구가 아닌 것에 쓴 “할 수 있다”', detail: `“${clip(s)}” — 상위법(「${m.law}」 ${m.label})은 “${m.name}”${eulReul(m.name)} 두라고 했지만, 이 문장의 “할 수 있다”는 다른 기구나 계획을 그것과 통합하거나 그것에 포함하는 일입니다. “${m.name}”${eulReul(m.name)} 두는 문장이 따로 의무형이면 그대로 두어도 됩니다.`, law: m.law });
        continue;
      }
      res['6'].found.push({ article: joName(a), lv: 2, detail: `“${clip(s)}” — 상위법(「${m.law}」 ${m.label})은 “${m.name}”${eulReul(m.name)} 두거나 세우라고 못 박았는데(강행규정) 조례는 “할 수 있다”(임의규정)로 썼습니다.`, law: m.law });
    }
  }
  // 항을 끊지 않고 조 전체를 한 문장으로 읽으면 잡히던 것 — 같은 조의 다른 항에 있는 “할 수 있다”일 수 있다(전수 점검 61번). 지우지 않고 참고로 남긴다
  if (existing) for (const a of articles) {
    if (res['6'].found.some((x) => x.article === joName(a))) continue;
    for (const s of legacySentencesOf(a.text)) {
      const c = compact(s);
      const m = [...mandated.values()].find((x) => citedIn(s, x.law, abbrs).has(x.label) && new RegExp(x.may).test(c) && !SUB_BODY.test(s));
      if (!m) continue;
      res['6'].found.push({ article: joName(a), lv: 3, why: '같은 조의 다른 항에 있는 “할 수 있다”', detail: `“${clip(s)}” — 상위법(「${m.law}」 ${m.label})은 “${m.name}”${eulReul(m.name)} 두라고 했고, 이 조의 다른 항에 “할 수 있다”가 있습니다. “${m.name}”${eulReul(m.name)} 두는 문장이 의무형이면 그대로 두어도 됩니다.`, law: m.law });
      break;
    }
  }
  if (res['6'].found.length && res['6'].found.every((x) => x.lv === 3)) set('6', null, '같은 조의 다른 항에 “할 수 있다”가 있어 참고로 두었습니다 — 담당자가 확인하세요.');
  else set('6', res['6'].found.length ? 'Y' : mandated.size ? 'N' : null, mandated.size ? '' : '상위법에서 지자체에 “둔다·설치하여야 한다·수립하여야 한다”고 못 박은 위원회·센터·계획을 찾지 못했습니다 — 그 밖의 의무(“지원하여야 한다” 등)는 담당자가 확인하세요.');

  // 7. 위원회 — 법령이 정한 위원회 이름 (둔다·둘 수 있다 모두)
  const lawCommittees = new Map(); // 핵심 이름 → { name, law, label }
  for (const x of lawTexts) for (const s of sentencesOf(x.text)) {
    if (!LOCAL.test(s)) continue;
    for (const hit of s.matchAll(NAMED(COMMITTEE))) {
      if (!/^(?:각각\s*)?(?:둔다|두며|두어야|둘\s*수|설치|구성)/.test(s.slice(hit.index + hit[0].length))) continue;
      const core = coreName(hit[1]);
      if (core.length >= 4 && !lawCommittees.has(core)) lawCommittees.set(core, { name: hit[1].trim(), law: x.law, label: x.label, keys: purposeKeys(s) });
    }
  }
  // 법이 대신하게 허용한 문장 — “…위원회가 그 기능을 대신할 수 있다”, “…와 통합하여 운영할 수 있다”, “…로 갈음할 수 있다”
  const ALLOW = /(?:기능|역할|업무)[^.]{0,40}?(?:(?:대신|대행|수행)할|(?:대신|대행|수행)하(?:도록|게)\s*할)\s*수\s*있|통합하여\s*(?:설치ㆍ|설치·|설치\s*및\s*)?운영할\s*수\s*있|갈음할\s*수\s*있/;
  // 같은 종류끼리 통합해 둘 수 있게 한 법 — 「지방자치단체 기금관리기본법」 제13조① “심의위원회를 통합하여 설치ㆍ운영할 수 있다”
  //   (기금마다 둘 기금운용심의위원회를 다른 기금운용심의위원회가 대행하는 것은 적법)
  const mergeSameKind = allowSentencesOf(lawTexts, ALLOW).some((s) => /(?:위원회|협의회|협의체)를\s*통합하여/.test(s));
  const allowSentences = allowSentencesOf(lawTexts, ALLOW);
  // 아무 위원회나 — 이름을 정하지 않고 “다른 위원회”·“유사한 목적의 위원회”·“그 밖의 위원회” (예전 꼴 “다른 위원회 … 기능 … 수행”도)
  const allows = allowSentences.some((s) => /다른\s*(?:위원회|심의기구)|유사한[^.]{0,30}?위원회|그\s*밖의\s*위원회|위원회[^.]{0,60}?갈음/.test(s))
    || lawTexts.some((x) => /다른\s*위원회[^.]{0,100}?(?:기능|역할|업무)[^.]{0,60}?(?:수행|대신|대행)|위원회[^.]{0,60}?갈음/.test(x.text));
  // 이름을 정해 허용한 기구(“지역사회보장협의체와 통합하여 운영할 수 있다”) — 그 기구가 대신하면 적법
  const COMMITTEE_WORD = new RegExp(`([가-힣ㆍ]{2,30}${COMMITTEE})`, 'g');
  const allowedCores = allowSentences.flatMap((s) => [...s.matchAll(COMMITTEE_WORD)].map((h) => coreName(h[1])));
  // 7-1. 다른 위원회가 대신 — “…위원회가 그 기능을 대신한다”, “○○위원회(의 심의)로 갈음한다”, “기능은 ○○위원회가 수행한다”
  const REPLACE = /위원회(?:가|에서)\s*(?:그\s*)?(?:기능을\s*)?(?:대신|대행|갈음)|위원회(?:의\s*심의)?로\s*갈음|기능은[^.]{0,60}?위원회가\s*수행/;
  for (const a of articles) {
    const c = compact(a.text);
    // 그 위원회 이름이 든 조, 또는 위원회를 정한 상위법 조를 인용한 조
    const law = [...lawCommittees].find(([core, l]) => c.includes(core) || citedIn(a.text, l.law, abbrs).has(l.label));
    if (!law) continue;
    const s = sentencesOf(a.text).find((x) => REPLACE.test(x));
    if (!s) continue;
    // 대신하는 기구 — 그 문장의 위원회 이름 가운데 법이 정한 위원회가 아닌 마지막 것. 법이 이름을 정해 허용한 기구면 적법
    const lawCore = coreName(law[1].name);
    const sub = [...s.matchAll(COMMITTEE_WORD)].map((h) => coreName(h[1])).filter((n) => n !== lawCore && !lawCore.endsWith(n)).pop() ?? '';
    // 대신하는 것이 그 위원회 안의 하부 위원회(전문ㆍ분과위원회)면 다른 위원회의 대행이 아니다 — 「건축법」 제4조④ “전문위원회의 심의등을 거친 사항은 건축위원회의 심의등을 거친 것으로 본다”(재점검 원인 J: 서울 건축 조례 제6조의2)
    if (sub && SUB_BODY.test(sub)) {
      const deemed = lawTexts.some((x) => /거친\s*것으로\s*본다/.test(x.text) && compact(x.text).includes(sub));
      if (existing) res['7-1'].found.push({ article: joName(a), lv: 3, why: '하부 위원회의 심의를 본 위원회 심의로 봄', detail: `“${clip(s)}” — 대신하는 것은 “${law[1].name}” 안의 하부 위원회(${sub})입니다.${deemed ? ' 상위법에도 그 심의를 거치면 본 위원회 심의를 거친 것으로 본다는 규정이 있습니다.' : ''} 다른 위원회의 대행이 아니면 그대로 두어도 됩니다.`, law: law[1].law });
      continue;
    }
    if (sub && mergeSameKind && sub.endsWith(lawCore.replace(/^.*?(?=[가-힣]{2}(?:심의)?(?:위원회|협의회|협의체)$)/, ''))) continue;
    if (sub && allowedCores.some((k) => k !== lawCore && (k === sub || k.endsWith(sub) || sub.endsWith(k)))) continue;
    if (allows) res['7-1'].note = '상위법에 다른 위원회가 기능을 대신할 수 있다는 규정이 있습니다 — 그 요건(구성 요건 등)을 갖췄는지 확인하세요.';
    else res['7-1'].found.push({ article: joName(a), lv: 2, detail: `“${clip(s)}” — 상위법(「${law[1].law}」 ${law[1].label})이 정한 “${law[1].name}”${eulReul(law[1].name)} 다른 위원회가 대신하게 했는데, 상위법에 대행 근거가 없습니다.`, law: law[1].law });
  }
  set('7-1', res['7-1'].found.length ? 'Y' : lawCommittees.size ? 'N' : null, res['7-1'].note || (lawCommittees.size ? '' : '상위법이 지자체에 두라고 정한 위원회를 찾지 못했습니다 — 위원회가 없으면 해당 없음.'));
  // 7-2. 다른 이름 — 상위법 조를 인용한 조(또는 그 위원회 낱말이 든 조)가 다른 이름의 위원회를 둠
  for (const a of articles) {
    for (const hit of a.text.matchAll(NAMED(COMMITTEE))) {
      if (!/^(?:각각\s*)?(?:둔다|두며|두어야|둘\s*수|설치|구성)/.test(a.text.slice(hit.index + hit[0].length))) continue;
      const mine = coreName(hit[1]);
      // 하부 위원회, 띄어 쓴 이름의 뒷부분(“○○기금 운용심의위원회”의 “운용심의위원회”)은 다른 이름이 아니다
      if (mine.length < 4 || SUB_BODY.test(mine) || [...lawCommittees.keys()].some((k) => mine.endsWith(k) || mine === k || k.endsWith(mine))) continue;
      // 이 조가 위원회를 정한 상위법 조를 인용했을 때만 — 조례가 따로 두는 위원회는 이름을 정할 수 있다
      // 인용하지 않았어도 그 위원회가 하는 일(“지역문화의 진흥”)을 맡기는 문장이면 같은 위원회 (서식 7-2번 위반사례 — 문화도시위원회)
      const sent = compact(sentencesOf(a.text).find((x) => x.includes(hit[1].trim())) ?? '');
      const law = [...lawCommittees.values()].find((l) => citedIn(a.text, l.law, abbrs).has(l.label))
        ?? [...lawCommittees.values()].find((l) => l.keys.some((k) => sent.includes(k)));
      // “건축위원회와 군계획위원회가 공동으로 하는 심의를 위하여 … 공동위원회를 둔다” — 상위법 위원회를 제 이름으로 부르면서 따로 두는 것
      if (law && new RegExp(`${coreName(law.name)}(?:와|과|\\s*및)\\s`).test(a.text) && /^공동/.test(mine)) continue;
      if (law) res['7-2'].found.push({ article: joName(a), lv: 2, detail: `“${hit[1].trim()}” — 상위법(「${law.law}」 ${law.label})은 “${law.name}”입니다. 법령이 정한 이름으로 쓰세요.`, law: law.law });
    }
  }
  set('7-2', res['7-2'].found.length ? 'Y' : lawCommittees.size ? 'N' : null, lawCommittees.size ? '' : '상위법이 지자체에 두라고 정한 위원회를 찾지 못했습니다 — 위원회가 없으면 해당 없음.');

  const items = ITEMS.map((it) => ({ ...res[it.no], ok: res[it.no].answer == null ? null : res[it.no].answer === it.good }));
  return { target: `${draft.title}안`, kind, items, delegations: deleg.length };
}
