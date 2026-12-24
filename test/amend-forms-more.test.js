// 의안 대조 — 각 호 전부, 새 제목만 적은 꼴, 어느 항인지 밝히지 않은 문구 개정(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAmendment } from '../src/bill/amend-text.js';
import { parseCompareTables } from '../src/bill/compare-table.js';
import { verifyBill } from '../src/bill/verify.js';
const run = (lines, rows) => {
  const r = verifyBill(parseAmendment(lines), parseCompareTables([{ rows: [[['현행'], ['개정안']], ...rows] }]));
  return [r.opStatus.map((s) => s.status).join(), r.issues.filter((x) => x.level === 'error').length, r.issues.filter((x) => x.level === 'warn').length];
};
const H = [['제5조(기준) ① 시장은 다음 각 호의 기준을 정한다.'], ['제5조(기준) ① ----------------------------.']];

test('각 호를 다음과 같이 한다', () => {
  const f = (two, extra = []) => run(['제5조제1항 각 호를 다음과 같이 한다.', '1. 새 하나', '2. 새 둘'], [H, [['1. 가 기준'], ['1. 새 하나']], [['2. 나 기준'], [two]], ...extra]);
  assert.deepEqual(f('2. 새 둘'), ['ok', 0, 0]);
  assert.deepEqual(f('2. 새 둘', [[['3. 다 기준'], ['<삭  제>']]]), ['ok', 0, 0]);
  assert.deepEqual(f('2. 다른 글'), ['error', 1, 0]);
});

test('각 호 외의 부분을 다음과 같이 한다', () => {
  const f = (s) => run(['제5조제1항 각 호 외의 부분을 다음과 같이 한다.', '시장은 다음 각 호를 지킨다.'], [[H[0], [`제5조(기준) ① ${s}`]], [['1. 가 기준'], ['1. (현행과 같음)']]]);
  assert.deepEqual(f('시장은 다음 각 호를 지킨다.'), ['ok', 0, 0]);
  assert.equal(f('시장은 다음 각 호를 따른다.')[0], 'error');
});

test('제목을 새 제목으로', () => {
  for (const s of ['“(원칙)”으로', '“원칙”으로']) {
    const f = (t) => run([`제5조의 제목을 ${s} 한다.`], [[['제5조(기준) (생  략)'], [`제5조(${t}) (현행과 같음)`]]]);
    assert.deepEqual([f('원칙'), f('규칙')[0]], [['ok', 0, 0], 'error']);
  }
});

test('어느 항인지 밝히지 않은 문구 개정은 대조하고 알린다', () => {
  const f = (b) => run(['제5조 중 “시장”을 “구청장”으로 한다.'], [[['제5조(기준) ① 시장은 정한다.'], ['제5조(기준) ① 구청장--- ---.']], [['② 시장은 알린다.'], [b]]]);
  assert.deepEqual(f('② 구청장--- ---.'), ['ok', 0, 1]);
  assert.ok(f('② 군수--- ---.')[1] >= 1);
});
