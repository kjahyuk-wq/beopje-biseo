// 이어서 고치기 — 앞선 지시를 적용한 “지금 조문”과 두 회차 합치기의 왕복 검사에서 나온 것 (2026. 12. 22.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArticle } from '../src/ordinance/structure.js';
import { validateEdits, applyEdits, structureWith } from '../src/ordinance/edits.js';
import { buildAmendment } from '../src/ordinance/render.js';
import { mergeBase } from '../src/amend-cli.js';

const st = (...arts) => {
  const articles = arts.map(([jo, text]) => parseArticle({ jo, joSub: 0, text }));
  const units = articles.flatMap((a) => a.units);
  return { name: '가상시 시험 조례', articles, units, byKey: new Map(units.map((u) => [u.key, u])) };
};
/** 1차 지시 → “지금 조문”에서 2차 지시 검증 → 합쳐서 현행 기준 개정문 */
const follow = (s, first, second) => {
  const now = structureWith(s, first);
  const v = validateEdits(now, second);
  const m = mergeBase(s, [], { edits: first, rejected: [] }, { edits: v.ok, rejected: [], warnings: [] }, {});
  const text = m.edits.length ? buildAmendment(s.name, applyEdits(s, validateEdits(s, m.edits).ok)).slice(1).map((l) => l.trim()) : [];
  return { now, errors: v.errors.map((e) => e.message), rejected: (m.rejected ?? []).map((r) => r.message), text };
};
const HO = [5, '제5조(지원) ① 시장은 다음 각 호를 지원한다.1. 하나2. 둘3. 셋4. 넷5. 다섯② 시장은 정한다.③ 시장은 따로 정한다.'];
const del = (target) => ({ type: 'delete', target });

test('이어지는 두 호를 지운 뒤에도 뒤의 호가 앞 호 글에 붙지 않고, 이어서 고칠 수 있다', () => {
  const r = follow(st(HO), [del('제5조제1항제3호'), del('제5조제1항제4호')], [{ type: 'replace', target: '제5조제1항제5호', find: '다섯', replace: '여섯' }]);
  assert.equal(r.now.byKey.get('제5조제1항제2호').text, '둘');
  assert.equal(r.now.byKey.get('제5조제1항제3호').deleted, true);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.text, ['제5조제1항제3호 및 제4호를 각각 삭제하고, 같은 항 제5호 중 “다섯”을 “여섯”으로 한다.']);
});

test('앞서 지운 자리에 다시 두려는 지시를 거부해도 앞선 삭제는 남는다', () => {
  const r = follow(st(HO), [del('제5조제1항제3호')], [{ type: 'insert', target: '제5조제1항제3호', text: '새 셋' }]);
  assert.match(r.errors[0], /삭제된 자리/);
  assert.deepEqual(r.text, ['제5조제1항제3호를 삭제한다.']);
});

test('제2항을 지운 조를 고쳐 쓰는 지시로 합칠 때 “② 삭제”가 남는다', () => {
  const r = follow(st(HO), [del('제5조제2항'), { type: 'insert', target: '제5조제4항', text: '넷째 항이다.' }], [{ type: 'rewrite', target: '제5조제4항', text: '다시 쓴 넷째 항이다.' }]);
  assert.ok(r.text.includes('② 삭제'));
  assert.ok(r.text.includes('③ 시장은 따로 정한다.'));
});

test('앞 회차가 바꾼 글자를 이어서 지워도 조문에 “undefined”가 들어가지 않는다', () => {
  const s = st([5, '제5조(위탁) 수탁자는 시장의 승인을 받지 아니하고 처리할 수 없다.']);
  const r = follow(s, [{ type: 'replace', target: '제5조', find: '승인을 받지 아니하고', replace: '승인을 미리 받지 아니하고' }], [{ type: 'replace', target: '제5조', find: '미리 받지', replace: '' }]);
  assert.deepEqual(r.text, ['제5조 중 “승인을 받지 아니하고”를 “승인을 아니하고”로 한다.']);
});

test('앞 회차가 새로 둔 조ㆍ항에 항ㆍ호를 더하는 요청이 빠지지 않는다', () => {
  const jo = follow(st(HO), [{ type: 'insert', target: '제5조의2', title: '새 조', text: '새 조의 글이다.' }], [{ type: 'insert', target: '제5조의2제2항', text: '둘째 항이다.' }]);
  assert.deepEqual([jo.errors, jo.rejected], [[], []]);
  assert.deepEqual(jo.text, ['제5조의2를 다음과 같이 신설한다.', '제5조의2(새 조) ① 새 조의 글이다.', '② 둘째 항이다.']);
  const hang = follow(st(HO), [{ type: 'insert', target: '제5조제4항', text: '다음 각 호와 같다.\n1. 가' }], [{ type: 'insert', target: '제5조제4항제2호', text: '나' }]);
  assert.deepEqual([hang.errors, hang.rejected], [[], []]);
  assert.ok(hang.text.includes('2. 나'));
});

test('앞 회차가 고쳐 쓴 항에 호를 더하는 요청이 빠지지 않는다', () => {
  const r = follow(st(HO), [{ type: 'rewrite', target: '제5조제2항', text: '시장은 다음 각 호를 정한다.' }], [{ type: 'insert', target: '제5조제2항제1호', text: '첫 호' }]);
  assert.deepEqual([r.errors, r.rejected], [[], []]);
  assert.ok(r.text.includes('1. 첫 호'));
});
