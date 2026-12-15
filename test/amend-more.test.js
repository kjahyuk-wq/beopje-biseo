// 이어서 고치기와 AI가 빠뜨린 별지 서식 더하기 (2026. 12. 15. 학칙 개정에서 별지 제4호서식 “교학과장”을 놓침)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { mergeBase, addMissedForms, baseContext } from '../src/amend-cli.js';
import { asksFormEdit, renderForms } from '../src/ordinance/draft.js';

const st = structureOrdinance({ name: '대전광역시 시험 학칙', org: '대전광역시', articles: [
  { jo: 8, text: '제8조(휴가) 교육생은 자녀돌봄휴가를 쓸 수 있다.' },
  { jo: 10, text: '제10조(퇴교) 교학과장은 3분의 1 이상 불참한 사람을 퇴교시킨다.' },
] });
const forms = (o) => ({ forms: new Map(Object.entries(o)), pool: '', unread: [], files: 1 });
const loaded = forms({ '별지 제1호서식': '허가원 결재란 교학과장', '별지 제2호서식': '감점 통지서 제9조에 따라', '별지 제4호서식': '확인서 교 학 과 장 서명' });
const R = (target, find, replace) => ({ type: 'replace', target, find, replace });
const F = (target, find, replace) => ({ type: 'form_replace', target, find, replace, where: '' });

test('‘별지’만 써도 서식 파일을 읽는다(별표만 쓴 요청은 그대로)', () => {
  for (const s of ['별지의 교학과장을 바꾼다', '별표, 별지의 교학과장', '서식의 교학과장', '양식 바꿈']) assert.ok(asksFormEdit(s), s);
  assert.equal(asksFormEdit('별표 1의 대강당 사용료'), false);
  assert.equal(asksFormEdit('제8조의 자녀돌봄휴가를 고친다'), false);
});

test('서식 글을 6000자에서 자르지 않는다', () => {
  const long = forms({ '별지 제1호서식': '가'.repeat(7000), '별지 제4호서식': '교학과장' });
  assert.ok(renderForms(long).includes('교학과장'));
});

test('AI가 한 서식만 고치면 같은 글자가 있는 다른 서식도 더하고 확인 경고를 단다(띄어쓰기 달라도)', () => {
  const draft = { edits: [F('별지 제1호서식', '교학과장', '교육운영과장')], warnings: [] };
  const added = addMissedForms(st, [], draft, loaded);
  assert.deepEqual(added.map((e) => e.target), ['별지 제4호서식']);
  assert.equal(draft.edits.length, 2);
  assert.match(draft.warnings[0], /별지 제4호서식/);
  // 이미 다 고쳤으면 더하지 않는다
  const again = addMissedForms(st, [], draft, loaded);
  assert.equal(again.length, 0);
});

test('이어서 고치기: 앞선 지시는 두고 새 지시를 더한다', () => {
  const base = { edits: [R('제8조', '자녀돌봄휴가', '가족돌봄휴가'), F('별지 제1호서식', '교학과장', '교육운영과장')], reason: '앞 이유', addenda: ['이 학칙은 발령한 날부터 시행한다.'] };
  const draft = { edits: [F('별지 제2호서식', '제9조에 따라', '제9조 및 제11조에 따라')], rejected: [], summary: '새 요약', reason: '' };
  const out = mergeBase(st, [], base, draft, { formTexts: loaded });
  assert.equal(out.edits.length, 3);
  assert.equal(out.reason, '앞 이유');
  assert.deepEqual(out.addenda, base.addenda);
});

test('이어서 고치기: 같은 자리를 다시 쓰면 앞선 지시가 바뀐다', () => {
  const base = { edits: [R('제8조', '자녀돌봄휴가', '가족돌봄휴가'), R('제10조', '3분의 1', '4분의 1')] };
  // 같은 글자 바꾸기를 다른 새 글자로
  let out = mergeBase(st, [], base, { edits: [R('제8조', '자녀돌봄휴가', '가족돌봄 휴가')], rejected: [] });
  assert.deepEqual(out.edits.filter((e) => e.target === '제8조').map((e) => e.replace), ['가족돌봄 휴가']);
  assert.equal(out.edits.length, 2);
  // 조를 통째로 다시 쓰면 그 조의 앞선 글자 바꾸기는 빠진다
  out = mergeBase(st, [], base, { edits: [{ type: 'rewrite', target: '제10조', text: '제10조(퇴교) 교육운영과장은 4분의 1 이상 불참한 사람을 퇴교시킨다.' }], rejected: [] });
  assert.deepEqual(out.edits.map((e) => `${e.type} ${e.target}`).sort(), ['replace 제8조', 'rewrite 제10조']);
});

test('이어서 고치기: AI에는 앞선 지시와 규칙을 보인다', () => {
  const c = baseContext({ edits: [R('제8조', '자녀돌봄휴가', '가족돌봄휴가')], reason: '앞 이유' });
  assert.match(c, /앞서 만든 수정 지시/);
  assert.match(c, /자녀돌봄휴가/);
  assert.match(c, /앞 이유/);
});
