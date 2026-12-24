// 판례 인용 — “대판” 약칭과 묶인 사건번호(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { citedCases } from '../src/mcp/case-cite.js';
import { parseDay } from '../src/mcp/version.js';
const of = (s) => citedCases(s).map((x) => [x.court, x.date, x.caseNo]);
test('묶인 사건번호는 하나씩, “대판”은 대법원', () => {
  assert.deepEqual(of('대법원 2018. 5. 15. 선고 2016두57984, 57991(병합) 판결'), [['대법원', '20180515', '2016두57984'], ['대법원', '20180515', '2016두57991']]);
  assert.deepEqual(of('대판 2018. 5. 15. 2016두57984'), [['대법원', '20180515', '2016두57984']]);
  assert.deepEqual(of('대법원 2018. 5. 15. 선고 2016두1, 2017두2 판결').map((x) => x[2]), ['2016두1', '2017두2']);
});
test('기준일 — “15일자”, “(수)”가 붙어도 읽는다', () => {
  assert.equal(parseDay('2024년 3월 15일자').day, '2024-03-15');
  assert.equal(parseDay('2026. 12. 23.(수)').day, '2026-12-23');
});
