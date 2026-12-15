/**
 * 개정안 부칙·개정 방식 확인 (2026. 12. 15.) — 모두 ‘확인 필요’로만 보여 준다(고치지 않음).
 * 근거는 법제처 국민참여입법센터 공개 질의답변 — 법제처는 게시판 답변이 담당자 개인 의견일 수 있다고 밝힌다(20093번).
 * 그래서 오류로 정하지 않고 확인할 곳으로만 낸다.
 */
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
  // 위원 임기를 새로 두거나 바꾸면 지금 위원에게 언제부터 적용할지(적용례·경과조치)
  if (/임기/.test(o.changedText ?? '') && /위원/.test(o.changedText ?? '') && !/적용한다|종전|경과|에\s*따른\s*것으로\s*본다/.test(text)) {
    add('term-transition', `위원 임기를 고쳤는데 부칙에 적용례나 경과조치가 없습니다 — 지금 위원의 임기에 새 규정을 언제부터 적용할지 확인하세요. 근거: 자치법규 입안 길라잡이 225쪽(위원 임기 신설ㆍ변경 때 적용례ㆍ경과조치 사례), ${QNA(15790)}`);
  }
  // 조례 부칙으로 규칙을 고치거나 폐지 — 입법형식(권한)이 다르다
  if (o.kind === '조례' && /「[^」]*(?:규칙|훈령|예규|고시)」\s*(?:을|를)?\s*(?:폐지한다|일부를\s*다음과\s*같이\s*개정한다|전부를\s*다음과\s*같이\s*개정한다)/.test(text)) {
    add('other-form', `조례 부칙에서 규칙(훈령·고시)을 고치거나 폐지합니다 — 부칙으로는 같은 입법형식(조례)만 고치고, 규칙은 따로 고치거나 폐지합니다. 근거: ${QNA(17329)}, ${QNA(17428)}`);
  }
  // 부칙에서 이번에 고친 본칙 조를 가리킬 때는 “제○조의 개정규정”(자치법규 입안 길라잡이 285쪽)
  const body = text.split('\n').map((l) => l.replace(/^제\s*\d+\s*조(?:의\s*\d+)?\([^)]*\)\s*/, '')).join('\n');
  const bare = (o.changedLabels ?? []).filter((L) => new RegExp(`(?<!종전의\\s*)(?<!부칙\\s*)${L}(?![의\\d])(?:\\s*제\\s*\\d+\\s*항)?(?:\\s*제\\s*\\d+\\s*호)?(?!\\s*제\\s*\\d)(?!의\\s*개정규정)`).test(body));
  if (bare.length) add('amended-provision', `부칙이 이번에 고친 ${bare.join(', ')}를 가리키는데 “개정규정”이 없습니다 — 고친 뒤의 조문을 가리키면 “${bare[0]}의 개정규정”으로 씁니다. 근거: 자치법규 입안 길라잡이 285쪽`);
  // 고친 조가 3분의 2 이상이면 전부개정 검토
  if (o.totalArticles >= 6 && o.changedArticles * 3 >= o.totalArticles * 2) {
    add('consider-full', `현행 ${o.totalArticles}개 조 가운데 ${o.changedArticles}개 조를 고칩니다(3분의 2 이상) — 일부개정 대신 전부개정을 검토하세요. 근거: ${QNA(19133)}`);
  }
  return out;
}
