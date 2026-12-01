// 2차 검토(2026. 11. 27.) 7 — 건강검진 보고서의 훈령·예규 칸 머리 숫자를 거를 때 다시 센다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems, reportCounts, runReportScript } from './_report.js';
import { renderCheckupReport } from '../src/report/checkup-html.js';

test('보고서: 훈령·예규 칸 머리의 “손볼 곳 N곳 (고칠 것 a · 확인할 것 b)”도 거르면 보이는 카드로 다시 센다', () => {
  const ord = (n, dept) => ({ name: `대전광역시 시험 규정 ${n}`, mst: `elis:${n}`, link: 'https://www.elis.go.kr/x', department: dept, kind: '훈령', directive: true });
  const issues = [
    { type: 'renamed', level: 'high', title: '법령 이름이 바뀜', law: '옛 법', current: '새 법', ordinance: ord(1, '총무과'), article: { label: '제1조', title: '목적' }, context: '「옛 법」에 따라' },
    { type: 'renamed', level: 'high', title: '법령 이름이 바뀜', law: '옛 법', current: '새 법', ordinance: ord(2, '회계과'), article: { label: '제2조', title: '정의' }, context: '「옛 법」에 따라' },
  ];
  const r = {
    home: { org: '대전광역시' }, date: '2026-11-27', ordinances: 1, citations: 0, laws: 0, issues: [], gaps: [], covered: [], errors: [],
    summary: { high: 0, medium: 0, byType: {}, ordinancesHit: 0, gaps: 0, gapsMust: 0, gapsAsk: 0, gapsRest: 0 },
    directives: { source: 'ELIS', count: 151, kinds: { 훈령: 130, 예규: 21 }, errors: [], lookupErrors: [], issues, summary: { high: 2, medium: 0, hit: 2 } },
  };
  const html = renderCheckupReport(r);
  // 훈령·예규 항목은 세 칸에 섞여 있고, 부서(data-depts)·곳 수(data-n)·칸(data-b)을 갖는다 — 거르면 다른 항목과 같은 식으로 다시 센다
  const its = reportItems(html);
  assert.deepEqual(its.map((x) => [x.b, x.kind, x.attrs.src, x.attrs.depts, x.attrs.n]), [[1, '훈령', 'dir', '총무과', '1'], [1, '훈령', 'dir', '회계과', '1']]);
  assert.deepEqual(reportCounts(html), { 1: 2, 2: 0, 3: 0 });
  assert.match(html, /손볼 곳 <span id="dirN">2<\/span>건을 세 칸에 함께 넣었습니다/);
  // 화면 스크립트가 실제로 다시 세는지 — 스크립트를 가짜 화면에 돌려 본다(부서 ‘총무과’를 고르면 1건)
  const run = (dept) => runReportScript(html, its.map((x) => ({ b: x.b, group: x.group, depts: x.attrs.depts, n: x.attrs.n, text: x.text })), { dept });
  assert.deepEqual(run('').cnt, { 1: '2', 2: '0', 3: '0' });
  assert.deepEqual(run('총무과').cnt, { 1: '1', 2: '0', 3: '0' });
  assert.deepEqual(run('총무과').ords, { 1: '1', 2: '0', 3: '0' });
  assert.deepEqual(run('없는과').cnt, { 1: '0', 2: '0', 3: '0' });
});
