// 비용추계 조례의 각 호 읽기 — 날짜와 가지호(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { numberedItems as N } from '../src/mcp/cost.js';
test('날짜의 숫자는 호 번호가 아니고, 가지호는 한 항목이다', () => {
  assert.deepEqual(N('다음 각 호와 같다. 1. 2026. 2. 3.까지의 비용 2. 그 밖의 비용'), ['2026. 2. 3.까지의 비용', '그 밖의 비용']);
  assert.deepEqual(N('다음 각 호의 사항을 적는다.1. 안건의 심의2. 협의2의2. 조정3. 그 밖의 것[전문개정 2016.4.29.]'), ['안건의 심의', '협의', '조정', '그 밖의 것[전문개정 2016.4.29.]']);
});
