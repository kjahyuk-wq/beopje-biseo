// 전국 검진 저장본 견주기 — 달라진 까닭을 규칙ㆍ개정으로 나눈다
import test from 'node:test';
import assert from 'node:assert/strict';
import { compareStats, outliers, renderCompare } from '../scripts/compare-stats.js';

const iss = (type, level, ord, mst, law, label = '제1조') => ({ type, level, law, ordinance: { name: ord, mst }, article: { label }, locs: [], context: '글' });
const org = (name, issues, lawVersions, extra = {}) => ({ home: { org: name }, ordinances: 1, issues, gaps: [], lawVersions, summary: { high: issues.filter((i) => i.level === 'high').length, medium: issues.filter((i) => i.level === 'medium').length }, ...extra });
const V = (a, b) => ({ 가법: { v: a }, 나법: { v: b } });

test('사라진 것ㆍ새로 생긴 것ㆍ등급만 바뀐 것을 까닭과 함께 센다', () => {
  const before = { results: [org('가시', [iss('notFound', 'high', 'A 조례', '1', '가 법'), iss('renamed', 'high', 'A 조례', '1', '나법'), iss('missingPart', 'high', 'B 조례', '5', '가법'), iss('bracket', 'medium', 'C 조례', '7', '가법')], V('m1', 'm1')), org('나시', [], {})] };
  const after = { results: [org('가시', [iss('missingPart', 'medium', 'B 조례', '5', '가법'), iss('bracket', 'medium', 'C 조례', '7', '가법'), iss('deletedPart', 'high', 'D 조례', '9', '다법')], V('m1', 'm2')), org('다시', [], {})] };
  const c = compareStats(before, after);
  assert.deepEqual(c.changes.map((x) => [x.group, x.how, x.why]).sort(), [['deletedPart', '새로', '모름'], ['missingPart', '등급', '규칙'], ['notFound', '사라짐', '규칙'], ['renamed', '사라짐', '개정']]);
  assert.deepEqual([c.totals.before.high, c.totals.after.high, c.missing, c.added], [3, 1, ['나시'], ['다시']]);
  assert.match(renderCompare(c), /고칠 곳 \| 3 \| 1 \| -2/);
});

test('자치법규가 개정됐으면 법령 판이 같아도 개정으로 본다', () => {
  const r = (mst, more) => ({ results: [org('가시', [iss('bracket', 'medium', 'A 조례', mst, '가법'), ...more], V('m1', 'm1'))] });
  assert.equal(compareStats(r('1', [iss('notFound', 'high', 'A 조례', '1', '가법')]), r('2', [])).changes[0].why, '개정');
});

test('같은 저장본끼리는 달라진 것이 없고, 크게 달라진 곳을 고른다', () => {
  const s = { results: [org('가시', [iss('notFound', 'high', 'A 조례', '1', '가법'), iss('notFound', 'high', 'A 조례', '1', '가법')], V('m1', 'm1'))] };
  assert.equal(compareStats(s, s).changes.length, 0);
  const o = (a, b) => ({ org: 'x', before: { high: a }, after: { high: b } });
  assert.equal(outliers([o(100, 60), o(100, 90), o(10, 0)]).length, 1);
});
