// 실제 조례 1,936건에 무작위 개정을 걸어 개정문 ↔ 대비표를 왕복 대조해 찾은 것(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { validateEdits, applyEdits } from '../src/ordinance/edits.js';
import { buildAmendment, buildCompareRows, selfCheck } from '../src/ordinance/render.js';
import { parseAmendment } from '../src/bill/amend-text.js';
import { sameOrdinance } from '../src/mcp/verify.js';

const st = (text) => structureOrdinance({ name: '가상시 시험 조례', articles: [{ jo: 4, joSub: 0, label: '제4조', title: '계획', text }] });
const ed = (o) => ({ find: '', replace: '', title: '', text: '', why: '', ...o });
const run = (text, edits) => { const s = st(text), v = validateEdits(s, edits.map(ed)); assert.deepEqual(v.errors, []); const a = applyEdits(s, v.ok), L = buildAmendment(s.name, a); return { L, bad: selfCheck(L, buildCompareRows(a)).check.issues.filter((x) => x.level !== 'info').map((x) => x.title) }; };

test('띄어쓰기만 다른 말이 함께 있는 조 — 적힌 그대로인 곳만 바꾼 대비표를 틀렸다고 하지 않는다', () => {
  const r = run('제4조(계획) ① 시장은 효행 장려 및 지원을 위하여 효행장려기본계획을 세우고 효행장려 시행계획을 둔다.\n② 삭제', [
    { type: 'replace', target: '제4조제1항', find: '효행 장려 및', replace: '교육생 및' },
    { type: 'replace', target: '제4조제1항', find: '효행장려기본계획을', replace: '교육생기본계획을' }]);
  assert.deepEqual(r.bad, []);
});

test('“같은 목 중”을 읽는다', () => {
  const ops = parseAmendment(['제8조제2호가목 중 “따른”을 “의한”으로 하고, 같은 목 중 “건설”을 삭제한다.']).ops;
  assert.deepEqual(ops.map((o) => [o.type, o.loc.ho, o.loc.mok]), [['replace', 2, 1], ['replace', 2, 1]]);
});

test('글을 모두 지우는 바꾸기는 삭제로 달라고 한다', () => {
  const v = validateEdits(st('제4조(계획) 다음 각 호와 같다.\n1. 정보통신업\n2. 제조업'), [ed({ type: 'replace', target: '제4조제1호', find: '정보통신업' })]);
  assert.equal(v.ok.length, 0);
  assert.match(String(v.errors[0]?.message), /번호만 남습니다/);
});

test('삭제된 호가 있는 조를 고쳐 쓰고, 가운뎃점으로 이은 다른 법령의 항을 적어도 오류가 없다', () => {
  const r = run('제4조(계획) 다음 각 호와 같다.\n1. 영 제29조제1항·제2항·제4항에 따른 일\n2. 삭제\n3. 그 밖의 일', [
    { type: 'rewrite', target: '제4조', text: '① 다음 각 호와 같다.\n1. 영 제29조제1항·제2항·제4항에 따른 일\n2. 삭제\n3. 그 밖의 일\n② 시장이 따로 정한다.' }]);
  assert.deepEqual(r.bad, []);
});

test('“같은 조례 제N조”는 앞에서 인용한 조례로 읽는다', () => {
  assert.equal(sameOrdinance('「가상시 나 조례」 제2조와 「주차장법」 제3조, 같은 조례 제9조, 같은 조례 시행규칙 제2조'), '「가상시 나 조례」 제2조와 「주차장법」 제3조, 「가상시 나 조례」 제9조, 「가상시 나 조례 시행규칙」 제2조');
  assert.equal(sameOrdinance('같은 조례 제9조'), '같은 조례 제9조');
});
