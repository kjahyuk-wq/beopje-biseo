// 제정안 점검: 실제 조례 1,668건을 넣어 추린 오탐(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkEnactment } from '../src/enact/check.js';

const run = async (arts) => (await checkEnactment({ title: '대전광역시 시험 조례', articles: arts.map(([t, text], i) => ({ jo: i + 1, joSub: 0, title: t, text, basis: [] })), addenda: ['이 조례는 공포한 날부터 시행한다.'] }, { laws: [], similar: [], home: '대전광역시' }, { verifyCitations: false })).issues.filter((x) => x.level !== 'info').map((x) => `${x.level} ${x.title}`);

test('줄바꿈 없이 붙은 호는 번호가 끊긴 것이 아니다 — 실제로 빠진 번호는 그대로 잡는다', async () => {
  const t = (tail) => [['계획', `시장은 다음 각 호의 사항을 계획에 넣는다.\n1. 일자리 대책\n2. 취업 지원\n${tail}`]];
  assert.ok(!(await run(t('3. 질 개선에 관한 사항4. 협력에 관한 사항5. 그 밖의 사항'))).some((x) => /호 번호/.test(x)));
  assert.ok((await run(t('4. 협력에 관한 사항'))).some((x) => /^error 호 번호가 이어지지/.test(x)));
});

test('“ⓛ”로 적은 첫 항은 항으로 읽히므로 번호가 끊긴 것이 아니다', async () => {
  assert.ok(!(await run([['계획', 'ⓛ 시장은 계획을 세운다.\n② 시장은 이를 알린다.']])).some((x) => /항 번호/.test(x)));
  assert.ok((await run([['계획', '① 시장은 계획을 세운다.\n③ 시장은 이를 알린다.']])).some((x) => /^error 항 번호/.test(x)));
});

test('연혁 표시ㆍ“각 호 외의 부분 단서 및 제3항”ㆍ“내지”는 이 안의 조ㆍ항을 가리키는 말이 아니다', async () => {
  const x = await run([['가', '시장은 알린다.[제32조에서 이동]'], ['나', '① 시장은 알린다.[종전 제3항에서 이동, 2024. 9. 27.]\n② 「가나법」 제78조의3제1항 각 호 외의 부분 단서 및 제3항 각 호 외의 부분 단서에 따른다.'], ['다', '「가나법」 제22조 내지 제23조에 따른다.']]);
  assert.ok(!x.some((s) => /없는 조|없는 제3항|어느 법령의 조/.test(s)), x.join('\n'));
  assert.ok((await run([['가', '제9조에 따른다.']])).some((s) => /^error 없는 조/.test(s)));
});

test('낫표 없는 긴 법 이름과 “한다.)”로 끝난 괄호로도 약칭을 정한다', async () => {
  const has = (l) => l.some((x) => /약칭을 정하지 않고/.test(x));
  assert.ok(!has(await run([['가', '사회서비스원 설립ㆍ운영에 관한 법률(이하 “법”이라 한다)에 따른다.'], ['나', '법 제21조에 따른다.']])));
  assert.ok(!has(await run([['가', '「정보공개에 관한 법률」(이하 “법”이라 한다.)에 따른다.'], ['나', '법 제7조에 따른다.']])));
  assert.ok(has(await run([['가', '법 제7조에 따른다.']])));
});
