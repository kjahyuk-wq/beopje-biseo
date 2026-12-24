// 입안 기준 2차 반영 (2026. 12. 15.) — 길라잡이·정비기준·정비용어·법제처 질의답변
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nounUnit, sentencePart } from '../src/ordinance/render.js';
import { plainText, checkTerms } from '../src/ordinance/plain-words.js';
import { checkAddenda } from '../src/ordinance/addenda-check.js';

test('바꿀 글은 명사 단위로 — 같은 조사, 받침에 맞을 때만 뺀다(길라잡이 358쪽)', () => {
  assert.deepEqual(nounUnit('시장은 위원회를 둔다', ['위원회를', '심의회를', 1]), ['위원회', '심의회', 1]);
  assert.deepEqual(nounUnit('자녀돌봄휴가를 쓴다', ['자녀돌봄휴가를', '가족돌봄휴가를', 1]), ['자녀돌봄휴가', '가족돌봄휴가', 1]);
  assert.deepEqual(nounUnit('법을 따른다', ['법을', '조례를', 1]), ['법을', '조례를', 1]); // 조사가 다르면 그대로
  assert.deepEqual(nounUnit('휴가 신청', ['휴가', '연가', 1]), ['휴가', '연가', 1]); // ‘가’는 조사가 아님
  assert.deepEqual(nounUnit('위원회를 둔다. 위원회는 연다', ['위원회를', '심의회를', 1]), ['위원회를', '심의회를', 1]); // 빼면 더 많이 걸림
});

test('본문ㆍ단서ㆍ전단ㆍ후단 자리(길라잡이 357쪽)', () => {
  const t = '시장은 위원회를 둔다. 다만, 필요하면 협의회를 둘 수 있다.';
  assert.equal(sentencePart(t, ['협의회']), ' 단서');
  assert.equal(sentencePart(t, ['위원회를']), ' 본문');
  assert.equal(sentencePart('A를 한다. 이 경우 B를 한다.', ['B']), ' 후단');
  assert.equal(sentencePart('A를 한다.', ['A']), '');
});

test('‘날로부터’는 ‘날부터’(정비기준 부록)', () => {
  assert.equal(plainText('이 조례는 공포한 날로부터 시행한다.').text, '이 조례는 공포한 날부터 시행한다.');
});

test('정비용어 — 새로 들어온 말만, 「」 안과 자기 자신을 바꿀 말로 둔 것은 빼고', () => {
  assert.deepEqual(checkTerms('건물을 짓는다', '가건물을 짓는다').map((x) => x.term), ['가건물']);
  assert.deepEqual(checkTerms('가건물을 짓는다', '가건물을 고친다'), []); // 현행에 이미 있던 말
  assert.deepEqual(checkTerms('', '「가건물 관리법」에 따른다'), []);
  assert.deepEqual(checkTerms('', 'A 또는 B'), []);
});

test('부칙 확인 — 개정규정, 위원 임기, 다른 입법형식, 부칙 없음, 전부개정 권고', () => {
  const keys = (o) => checkAddenda({ kind: '조례', addenda: ['이 조례는 공포한 날부터 시행한다.'], changedText: '', changedArticles: 1, totalArticles: 20, changedLabels: ['제3조'], ...o }).map((x) => x.key);
  assert.deepEqual(keys({ addenda: ['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(적용례) 제3조는 이 조례 시행 이후 신청하는 경우부터 적용한다.'] }), ['amended-provision']);
  assert.deepEqual(keys({ addenda: ['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(적용례) 제3조제2항의 개정규정은 이 조례 시행 이후 적용한다.'] }), []);
  // 늘어놓은 끝에 한 번 붙인 “개정규정”(2026. 12. 16. 학칙 개정안 오탐)
  assert.deepEqual(keys({ changedLabels: ['제10조'], addenda: ['제1조(시행일) 이 학칙은 발령한 날부터 시행한다.', '제2조(경과조치) 이 학칙 시행 당시 교육 중인 교육생에 대해서는 제10조제9호, 같은 조 제9호의2 및 별표 1의 개정규정에도 불구하고 종전의 규정에 따른다.'] }), []);
  assert.deepEqual(keys({ changedLabels: ['제3조', '제5조'], addenda: ['제2조(적용례) 제3조 및 제5조의 개정규정은 이 조례 시행 이후 적용한다.'] }), []);
  // 다른 문장에서 따로 쓴 개정규정은 앞의 것에 걸리지 않는다 — 계속 짚는다
  assert.deepEqual(keys({ addenda: ['제2조(경과조치) 제3조에 따라 위촉된 위원은 제5조의 개정규정에 따른다.'] }), ['amended-provision']);
  assert.deepEqual(keys({ changedText: '위원의 임기는 2년으로 한다.' }), ['term-transition']);
  assert.deepEqual(keys({ addenda: ['이 조례는 공포한 날부터 시행한다.', '「대전광역시 ○○ 규칙」을 폐지한다.'] }), ['other-form']);
  assert.deepEqual(keys({ addenda: [] }), ['no-addenda']);
  assert.deepEqual(keys({ changedArticles: 14 }), ['consider-full']);
});

test('부칙 — AI가 붙인 괄호 제목은 조 제목으로 쓰고 두 번 붙이지 않는다', async () => {
  const { numberAddenda } = await import('../src/ordinance/render.js');
  assert.deepEqual(numberAddenda(['이 학칙은 발령한 날부터 시행한다.', '(경과조치) 이 학칙 시행 당시 교육 중인 교육생은 종전의 규정에 따른다.']),
    ['제1조(시행일) 이 학칙은 발령한 날부터 시행한다.', '제2조(경과조치) 이 학칙 시행 당시 교육 중인 교육생은 종전의 규정에 따른다.']);
  assert.deepEqual(numberAddenda(['(시행일) 이 조례는 공포한 날부터 시행한다.']), ['이 조례는 공포한 날부터 시행한다.']);
});

test('부칙 확인 — 상위법ㆍ다른 조례ㆍ종전 조문은 이번에 고친 조가 아니다, 임기제공무원, “경과한 날”(2026. 12. 23.)', () => {
  const k = (addenda, o = {}) => checkAddenda({ kind: '조례', addenda, changedText: '', changedArticles: 1, totalArticles: 9, changedLabels: ['제10조'], ...o }).map((x) => x.key);
  for (const t of ['「공유재산 및 물품 관리법」 제10조에 따라 허가를 받은 자', '같은 법 제3조 및 제10조에 따른 허가', '종전 제10조에 따른 허가']) assert.deepEqual(k([`제2조(경과조치) ${t}는 이 조례에 따른 것으로 본다.`]), [], t);
  assert.deepEqual(k(['제2조(다른 조례의 개정) 「대전광역시 주차장 조례」 일부를 다음과 같이 개정한다.', '제10조 중 “가”를 “나”로 한다.']), []);
  assert.deepEqual(k(['제2조(다른 조례의 개정) 「대전광역시 주차장 조례」 일부를 다음과 같이 개정한다.', '제5조 중 “가”를 “나”로 한다.', '제3조(적용례) 제10조는 이 조례 시행 후 신청하는 경우부터 적용한다.']), ['amended-provision']);
  assert.deepEqual(k(['이 조례는 공포한 날부터 시행한다.'], { changedText: '위원은 임기제공무원으로 임명한다.' }), []);
  assert.deepEqual(k(['이 조례는 공포 후 3개월이 경과한 날부터 시행한다.'], { changedText: '위원의 임기는 3년으로 한다.' }), ['term-transition']);
});
