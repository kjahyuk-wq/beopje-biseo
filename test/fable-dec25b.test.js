// 2026. 12. 25. 상위법 개정안 영향ㆍ인용 확인 도구 점검에서 찾아 고친 결함
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInstruction } from '../src/bill/amend-text.js';
import { billChanges, assessCitation } from '../src/impact/assess.js';
import { citedLaws } from '../src/impact/citations.js';
import { parseArticle } from '../src/mcp/impact.js';

const at = (jo, hang = 0, ho = 0) => ({ doc: null, jo, joSub: 0, hang, ho, hoSub: 0, mok: 0 });
const judge = (text, loc) => assessCitation({ kind: 'law', article: { label: '제9조', title: '' }, locs: [loc] }, billChanges(parseInstruction(text).ops));

test('조를 지우고 뒤 번호를 당기면 옮겨 간 조를 인용한 곳은 고쳐야 한다', () => {
  for (const t of ['제10조를 삭제하고, 제11조 및 제12조를 각각 제10조 및 제11조로 한다.', '제10조를 삭제하고, 제11조부터 제13조까지를 각각 제10조부터 제12조까지로 한다.', '제11조를 제12조로 하고, 제12조를 제13조로 한다.']) {
    assert.equal(judge(t, at(11)).level, 'high', t);
    assert.equal(judge(t, at(12)).level, 'high', t);
  }
  assert.equal(judge('제3조제2항을 삭제하고, 같은 조 제3항 및 제4항을 각각 제2항 및 제3항으로 한다.', at(3, 3)).level, 'high');
  // 옮긴 뒤의 지시는 여전히 옛 번호로 되돌려 본다
  assert.equal(judge('제3조제2항을 제3항으로 하고, 같은 항 중 “가”를 “나”로 한다.', at(3, 2)).level, 'high');
});

test('“제목 외의 부분을 제1항으로” — 조만 인용한 곳은 번호가 그대로, 호까지 인용한 곳은 바뀐다', () => {
  const t = '제11조 제목 외의 부분을 제1항으로 한다.';
  assert.equal(judge(t, at(11)).level, 'medium');
  assert.equal(judge(t, at(11, 0, 2)).level, 'high');
});

test('인용 읽기: 띄어 쓴 호 가지번호, 같은 조 제N호, 같은 항, 목을 늘어놓은 것', () => {
  const read = (t) => citedLaws({ name: '가', articles: [{ label: '제1조', title: '', text: `제1조 「주택법」 ${t}에 따라` }] }).flatMap((c) => c.locs.map((l) => [l.jo, l.hang, l.ho, l.hoSub, l.mok].join('-')));
  assert.deepEqual(read('제2조제19호의 9'), ['2-0-19-9-0']);
  assert.deepEqual(read('제2조제2호의 3배'), ['2-0-2-0-0']);
  assert.deepEqual(read('제2조제1호가목 및 라목'), ['2-0-1-0-1', '2-0-1-0-4']);
  assert.deepEqual(read('제2조제1호가목부터 다목까지'), ['2-0-1-0-1', '2-0-1-0-2', '2-0-1-0-3']);
  assert.deepEqual(read('제2조제3항제1호 및 같은 항 제9호'), ['2-3-1-0-0', '2-3-9-0-0']);
  assert.deepEqual(read('제2조 및 같은 조 제1호하목'), ['2-0-0-0-0', '2-0-1-0-14']);
});

test('영향 찾기: 호 가지번호까지 적은 조문을 읽는다', () => {
  assert.deepEqual([parseArticle('제2조제19호의2').hoSub, parseArticle('제2조제19호의2').label], [2, '제2조제19호의2']);
});
