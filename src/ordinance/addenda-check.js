/**
 * 개정안 부칙·개정 방식 확인 (2026. 12. 15.) — 모두 ‘확인 필요’로만 보여 준다(고치지 않음).
 * 근거는 법제처 국민참여입법센터 공개 질의답변 — 법제처는 게시판 답변이 담당자 개인 의견일 수 있다고 밝힌다(20093번).
 * 그래서 오류로 정하지 않고 확인할 곳으로만 낸다.
 */
import { eunNeun } from './josa.js';

const QNA = (n) => `법제처 국민참여입법센터 질의답변 ${n}번(https://opinion.lawmaking.go.kr/advc/stmInq/${n})`;

/**
 * @param o { kind: '조례'|'규칙'|'훈령'|..., addenda: [부칙 줄], changedText: 이번에 바꾼 조문 글, changedArticles: 고친 조 수, totalArticles: 현행 조 수 }
 * @returns [{ key, message }]
 */
export function checkAddenda(o) {
  const out = [];
  const add = (key, message) => out.push({ key, message });
  const text = (o.addenda ?? []).join('\n');
  if (!text.trim()) add('no-addenda', `부칙이 없습니다 — 별표나 서식만 고쳐도 시행일(필요하면 경과조치)을 부칙에 둡니다. 근거: ${QNA(19612)}`);
  // 시행일을 날짜로 적었는데 이미 지난 날 — 앞 개정의 부칙을 그대로 옮긴 경우가 많다(2026. 12. 24.)
  const due = text.match(/(20\d{2})\s*[년.]\s*(\d{1,2})\s*[월.]\s*(\d{1,2})\s*[일.]\s*(?:부터|에)\s*시행한다/);
  if (due && o.today && `${due[1]}-${due[2].padStart(2, '0')}-${due[3].padStart(2, '0')}` < o.today) add('past-effective', `부칙의 시행일(${due[1]}. ${+due[2]}. ${+due[3]}.)이 이미 지났습니다 — 공포일보다 앞선 날부터 시행할 수는 없습니다. 날짜를 확인하세요`);
  // 위원 임기를 새로 두거나 바꾸면 지금 위원에게 언제부터 적용할지(적용례·경과조치)
  // “임기제공무원”은 임기가 아니고, 시행일의 “3개월이 경과한 날부터”는 경과조치가 아니다(2026. 12. 23.)
  if (/임기(?!제)/.test(o.changedText ?? '') && /위원/.test(o.changedText ?? '') && !/적용한다|종전|경과|에\s*따른\s*것으로\s*본다/.test(text.replace(/경과(?:한|된|하는)\s*날/g, ''))) {
    add('term-transition', `위원 임기를 고쳤는데 부칙에 적용례나 경과조치가 없습니다 — 지금 위원의 임기에 새 규정을 언제부터 적용할지 확인하세요. 근거: 자치법규 입안 길라잡이 225쪽(위원 임기 신설ㆍ변경 때 적용례ㆍ경과조치 사례), ${QNA(15790)}`);
  }
  // 조례 부칙으로 규칙을 고치거나 폐지 — 입법형식(권한)이 다르다
  if (o.kind === '조례' && /「[^」]*(?:규칙|훈령|예규|고시)」\s*(?:을|를|은|는)?\s*(?:이를\s*)?(?:폐지한다|일부를\s*다음과\s*같이\s*개정한다|전부를\s*다음과\s*같이\s*개정한다)/.test(text)) {
    add('other-form', `조례 부칙에서 규칙(훈령·고시)을 고치거나 폐지합니다 — 부칙으로는 같은 입법형식(조례)만 고치고, 규칙은 따로 고치거나 폐지합니다. 근거: ${QNA(17329)}, ${QNA(17428)}`);
  }
  // 부칙에서 이번에 고친 본칙 조를 가리킬 때는 “제○조의 개정규정”(자치법규 입안 길라잡이 285쪽)
  // 다른 조례를 고치는 부칙 조의 글은 뺀다(조 머리를 떼기 전에 — 어디서 끝나는지 머리로 안다)
  const body = text.replace(/^[^\n]*(?:조례|규칙|규정|훈령|예규)(?:」)?\s*(?:의)?\s*일부를\s*다음과\s*같이\s*개정한다[\s\S]*?(?=^\s*(?:제\s*\d+\s*조[^\n]*\([^)\n]*(?:적용례|경과조치|시행일|특례|다른)|[①-⑳][^\n]*일부를)|(?![\s\S]))/gm, '')
    .split('\n').map((l) => l.replace(/^제\s*\d+\s*조(?:의\s*\d+)?\([^)]*\)\s*/, '')).join('\n');
  const bare = bareRefs(body, o.changedLabels ?? []);
  if (bare.length) add('amended-provision', `부칙의 “${bare.join('”, “')}”${eunNeun(bare.at(-1))} 고치기 전 조문으로 읽힐 수 있습니다 — 이번에 고친 뒤의 조문을 가리키려면 “${bare[0]}의 개정규정”으로 쓰세요. 여러 곳을 늘어놓을 때는 끝에 한 번만 붙여도 됩니다(예: “제10조제9호 및 별표 1의 개정규정”). 근거: 자치법규 입안 길라잡이 285쪽`);
  // 고친 조가 3분의 2 이상이면 전부개정 검토
  if (o.totalArticles >= 6 && o.changedArticles * 3 >= o.totalArticles * 2) {
    add('consider-full', `현행 ${o.totalArticles}개 조 가운데 ${o.changedArticles}개 조를 고칩니다(3분의 2 이상) — 일부개정 대신 전부개정을 검토하세요. 근거: ${QNA(19133)}`);
  }
  return out;
}

// 늘어놓은 끝에 한 번 붙인 “의 개정규정”도 앞의 것들에 걸린다(“제10조제9호, 같은 조 제9호의2 및 별표 1의 개정규정” — 2026. 12. 16. 학칙 개정안 오탐)
const ITEM = String.raw`(?:같은\s*조\s*|제\s*\d+\s*조(?:의\s*\d+)?\s*)?(?:제\s*\d+\s*(?:항|호)(?:의\s*\d+)?\s*)*(?:별표\s*\d+(?:의\s*\d+)?|별지\s*제\s*\d+\s*호(?:의\s*\d+)?\s*서식)?`;
const LIST_TAIL = new RegExp(String.raw`^(?:\s*(?:,|및|와|과|또는)\s*${ITEM})*\s*의\s*개정규정`);
/** 부칙 글에서 이번에 고친 조를 “개정규정” 없이 가리킨 곳 — 조마다 처음 것 하나(“제10조제9호”처럼 항·호까지) */
function bareRefs(body0, labels) {
  const out = [];
  // 상위법ㆍ다른 자치법규의 조(“법 제10조”, “「○○ 조례」 제10조 및 제11조”), “종전 제10조”, 다른 조례를 고치는 부칙 조는 이번에 고친 조가 아니다(2026. 12. 23.)
  const JO = String.raw`제\s*\d+\s*조(?:\s*의\s*\d+)?(?:\s*제\s*\d+\s*[항호](?:\s*의\s*\d+)?)*`;
  const body = body0.replace(new RegExp(String.raw`(?:」|종전|(?<![가-힣])(?:같은\s*)?(?:법|영|법률|시행령|시행규칙|규칙))\s*${JO}(?:\s*(?:,|ㆍ|·|및|또는|와|과)\s*${JO})*`, 'g'), ' ');
  for (const L of labels) {
    const re = new RegExp(String.raw`(?<!종전의\s*)(?<!부칙\s*)${L}(?![의\d])(?:\s*제\s*\d+\s*항)?(?:\s*제\s*\d+\s*호(?:의\s*\d+)?)?(?!\s*제\s*\d)`, 'g');
    for (const m of body.matchAll(re)) {
      if (LIST_TAIL.test(body.slice(m.index + m[0].length))) continue;
      out.push(m[0].replace(/\s+/g, ''));
      break;
    }
  }
  return out;
}
