// 입안 기준 1차 반영 (2026. 12. 15.) — 법제처 자치법규 입안 길라잡이·알기 쉬운 법령 정비기준·법제업무편람
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deletionAsReplace, buildAmendment } from '../src/ordinance/render.js';
import { plainText, fixPlainWords } from '../src/ordinance/plain-words.js';
import { pickLines } from '../src/notice/related.js';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { validateEdits, applyEdits } from '../src/ordinance/edits.js';

test('글자 지우기는 앞(없으면 뒤) 낱말을 붙여 바꾸기로 — 길라잡이 360쪽', () => {
  assert.deepEqual(deletionAsReplace('서울특별시ㆍ부산광역시ㆍ광주광역시에 둔다', 'ㆍ부산광역시'), ['서울특별시ㆍ부산광역시', '서울특별시', 1]);
  assert.deepEqual(deletionAsReplace('위원장 및 부위원장을 둔다', ' 및 부위원장'), ['위원장 및 부위원장', '위원장', 1]);
  assert.deepEqual(deletionAsReplace('시장은 매년 계획을 세운다', '매년 '), ['매년 계획을', '계획을', 1]);
  assert.deepEqual(deletionAsReplace('결과를 즉시 통보한다', '즉시'), ['결과를 즉시', '결과를', 1]);
  // 곳마다 앞뒤 낱말이 달라 한 꼴로 못 묶으면 그대로 삭제 문형(놓침 없이)
  assert.deepEqual(deletionAsReplace('가 즉시 나 즉시', '즉시', 2), ['즉시', '', 2]);
});

test('옛말 투 — 인용 뒤 “에 의하여”, 조·항·호 사이 “내지”만 고치고 나머지는 확인 — 정비기준 72쪽', () => {
  assert.equal(plainText('제1호 내지 제3호의 사항').text, '제1호부터 제3호까지의 사항');
  assert.equal(plainText('제5조의 규정에 의하여 둔다').text, '제5조에 따라 둔다');
  assert.equal(plainText('규칙으로 정하는 바에 의한 수수료').text, '규칙으로 정하는 바에 따른 수수료');
  const r = plainText('사고에 의한 손해');
  assert.equal(r.text, '사고에 의한 손해');
  assert.deepEqual(r.left, ['사고에 의한 손해']);
  // 찾을 글(현행)은 그대로, 새 글만
  const f = fixPlainWords([{ type: 'replace', find: '제3조에 따른', replace: '제3조에 의한' }]);
  assert.equal(f.edits[0].find, '제3조에 따른');
  assert.equal(f.edits[0].replace, '제3조에 따른');
});

test('관계법령 — 싣지 않은 항은 “(생 략)”으로 자리를 남긴다 — 법제업무편람 160~161쪽', () => {
  assert.deepEqual(pickLines('제7조(휴가)\n① 가\n② 나\n1. 호\n③ 다\n④ 라\n⑤ 마', [2, 5]), ['제7조(휴가) ① (생 략)', '  ② 나', '  1. 호', '  ③ ~ ④ (생 략)', '  ⑤ 마']);
  assert.deepEqual(pickLines('제7조(휴가)\n① 가\n② 나\n③ 다', [1]), ['제7조(휴가) ① 가', '  ② ~ ③ (생 략)']);
});

test('조만 적은 지시가 딸린 항 한 곳에만 맞으면 그 항으로 — 제1항만 남은 조도 “제○조제1항”(길라잡이 359쪽)', () => {
  const s = structureOrdinance({ name: '시험 조례', articles: [{ jo: 5, joSub: 0, title: '위원회', text: '제5조(위원회) ① 시장은 위원회를 둔다.\n② 삭제 <2020. 1. 1.>' }] });
  const v = validateEdits(s, [{ type: 'replace', target: '제5조', find: '위원회를', replace: '심의회를' }]);
  assert.equal(v.ok.length, 1);
  assert.equal(buildAmendment(s.name, applyEdits(s, v.ok))[1], '제5조제1항 중 “위원회를”을 “심의회를”로 한다.');
  // 두 곳 이상이면 그대로 거부(곳마다 나눠 달라고)
  const s2 = structureOrdinance({ name: '시험 조례', articles: [{ jo: 6, joSub: 0, title: '회의', text: '제6조(회의) ① 위원회를 연다.\n② 위원회를 닫는다.' }] });
  assert.equal(validateEdits(s2, [{ type: 'replace', target: '제6조', find: '위원회를', replace: '심의회를' }]).ok.length, 0);
});
