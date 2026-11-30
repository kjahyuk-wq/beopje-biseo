// 자체 대조 한 줄 — 명령줄 로그와 의견조회 보고서 정비 판단 상자가 같은 문구를 쓴다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selfCheckText } from '../src/report/amend-html.js';

test('자체 대조: 조문 개정이 있으면 n/m 일치', () => {
  assert.equal(selfCheckText({ ops: 3, opsOk: 3, errors: 0 }), '자체 대조 3/3 일치');
  assert.equal(selfCheckText({ ops: 2, opsOk: 1, errors: 1 }, true), '자체 대조 1/2 일치');
});

test('자체 대조: 별표만 고쳤으면 “0/0 일치” 대신 대조할 본문 개정 없음(별표만 고침)', () => {
  assert.equal(selfCheckText({ ops: 0, opsOk: 0, errors: 0 }, true), '자체 대조: 대조할 본문 개정 없음(별표만 고침)');
  assert.equal(selfCheckText({ ops: 0, opsOk: 0, errors: 0 }), '자체 대조: 대조할 본문 개정 없음');
  assert.doesNotMatch(selfCheckText({ ops: 0, opsOk: 0, errors: 0 }, true), /0\/0/);
});
