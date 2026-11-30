// 2차 검토(2026. 11. 27.) 7 — 건강검진 보고서의 훈령·예규 칸 머리 숫자를 거를 때 다시 센다
import { test } from 'node:test';
import assert from 'node:assert/strict';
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
  const sec = html.slice(html.indexOf('id="t-directive"'));
  // 숫자마다 다시 셀 열쇠가 붙는다 — 글자로 읽으면 예전과 같다
  assert.match(sec, /손볼 곳 <span data-dsum="\*">2<\/span>곳 \(고칠 것 <span data-dsum="high">2<\/span> · 확인할 것 <span data-dsum="medium">0<\/span>\)/);
  assert.match(sec, /<span class="sub"><span data-dsum="t-renamed">2<\/span>곳<\/span><\/h3>/);
  assert.equal(sec.slice(sec.indexOf('<summary>'), sec.indexOf('</summary>')).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(), '따로훈령·예규 151건 · 손볼 곳 2곳 (고칠 것 2 · 확인할 것 0)');
  // 화면 스크립트가 실제로 다시 세는지 — 스크립트의 세는 식을 꺼내 카드 모양으로 돌려 본다
  assert.match(html, /for \(const el of dsums\) el\.textContent = on \? dsum\(el\.dataset\.dsum\) : el\.dataset\.orig;/);
  const src = html.match(/const dsum = (\(key\) => [^\n]*?\+c\.dataset\.n \|\| 1\), 0\));/)?.[1];
  assert.ok(src, '다시 세는 식을 찾지 못함');
  const card = (hidden, dk, n, dir = '1') => ({ hidden, dataset: { ...(dir ? { dir } : {}), dk, n: String(n) } });
  const cards = [card(false, 'high t-renamed', 2), card(true, 'high t-renamed', 5), card(false, 'medium t-articleMissing', 1), { hidden: false, dataset: { k: 'high t-renamed', n: '9' } }];
  const dsum = new Function('cards', `return ${src.replace(/\\\\/g, '\\')}`)(cards);
  assert.deepEqual([dsum('*'), dsum('high'), dsum('medium'), dsum('t-renamed'), dsum('t-articleMissing')], [3, 2, 1, 2, 1]); // 감춘 카드와 조례 카드(data-dir 없음)는 세지 않는다
});
