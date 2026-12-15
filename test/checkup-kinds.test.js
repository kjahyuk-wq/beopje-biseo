// 검진 결과에 조례·규칙·의회규칙 건수를 나눠 남기고 보여 준다 (2026. 12. 15. — 합친 수만 있어 중구 480건이 조례 몇 건인지 답하지 못하던 것)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kindCounts, kindsText } from '../src/checkup/index.js';
import { renderCheckupReport } from '../src/report/checkup-html.js';
import { summaryFrom } from '../src/mcp/tools.js';
import { resolveHome } from '../src/home.js';

const base = (extra = {}) => ({
  home: { org: '대전광역시 중구', level: 'sigungu' }, date: '2026-12-15', ordinances: 4, citations: 0, laws: 0,
  gaps: [], covered: [], errors: [], issues: [], terms: [],
  summary: { high: 0, medium: 0, byType: {}, ordinancesHit: 0, gaps: 0, gapsMust: 0 }, ...extra,
});

test('kindCounts: 종류별로 세고 조례·규칙·의회규칙 차례로 둔다', () => {
  const k = kindCounts([{ kind: '의회규칙' }, { kind: '규칙' }, { kind: '조례' }, { kind: '조례' }, { kind: '' }]);
  assert.deepEqual(Object.entries(k), [['조례', 2], ['규칙', 1], ['의회규칙', 1], ['기타', 1]]);
  assert.equal(kindsText({ 조례: 397, 규칙: 68, 의회규칙: 15 }), '조례 397, 규칙 68, 의회규칙 15');
  assert.equal(kindsText({ 조례: 1200, 규칙: 0 }), '조례 1,200', '0건 종류는 뺀다');
  assert.equal(kindsText(null), '', '예전 결과(칸 없음)는 빈 글');
});

test('검진 보고서와 checkup_summary에 종류별 건수가 나온다 — 칸이 없는 예전 결과는 전처럼', () => {
  const r = base({ kinds: { 조례: 2, 규칙: 1, 의회규칙: 1 } });
  assert.match(renderCheckupReport(r), /자치법규 <b>4<\/b>건\(조례 2, 규칙 1, 의회규칙 1\)/);
  assert.doesNotMatch(renderCheckupReport(base()), /자치법규 <b>4<\/b>건\(/);
  const home = resolveHome('대전광역시 중구');
  assert.deepEqual(summaryFrom(home, r).종류별_자치법규, { 조례: 2, 규칙: 1, 의회규칙: 1 });
  assert.equal(summaryFrom(home, base()).종류별_자치법규, undefined);
});
