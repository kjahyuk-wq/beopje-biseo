// 별표를 별지로 새로 그릴 때 원래 표 짜임(합친 칸·너비)과 표 밖 비고를 지킨다 (2026. 12. 15. 학칙 별표 1 감점 기준표)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tableLayout, applyAnnexEdits } from '../src/ordinance/annex.js';

const cell = (lines, cs = 1, rs = 1, w = 1000) => Object.defineProperty([...lines], 'span', { value: { cs, rs, w } });
// 2행 머리(구분·단위는 세로 2칸, 기준표는 가로 2칸) + 허가없음(세로 2칸)
function sample() {
  const h0 = cell(['감점구분', '감점사유'], 1, 2), h1 = cell(['단위'], 1, 2), h2 = cell(['기준표'], 2, 1);
  const g = cell(['허가없음'], 1, 2);
  const raw = [
    [h0, h1, h2, h2],
    [[], [], cell(['2주 이하']), cell(['2주 초과'])],
    [g, cell(['일']), cell(['3점']), cell(['1.5점'])],
    [[], cell(['시간']), cell(['0.4점']), cell(['0.2점'])],
  ];
  const t = raw.map((r) => r.map((c) => c.join(' ')));
  Object.defineProperty(t, 'cont', { value: raw.map((r) => r.map((c, j) => j > 0 && c === r[j - 1])) });
  Object.defineProperty(t, 'layout', { value: tableLayout(raw) });
  Object.defineProperty(t, 'lines', { value: raw.map((r) => r.map((c) => (c.length > 1 ? c.join('\n') : null))) });
  return { raw, annex: { label: '별표 1', title: '감점 기준표', header: '[별표 1]', tables: [t], paras: ['비고', '1. 시간은 입교 때부터'] } };
}

test('원래 표 짜임 — 세로·가로로 합친 칸을 한 번만, 폭과 함께', () => {
  const L = tableLayout(sample().raw);
  assert.deepEqual(L.cells[0], [{ c: 0, cs: 1, rs: 2 }, { c: 1, cs: 1, rs: 2 }, { c: 2, cs: 2, rs: 1 }]);
  assert.deepEqual(L.cells[1], [{ c: 2, cs: 1, rs: 1 }, { c: 3, cs: 1, rs: 1 }]);
  assert.deepEqual(L.cells[3], [{ c: 1, cs: 1, rs: 1 }, { c: 2, cs: 1, rs: 1 }, { c: 3, cs: 1, rs: 1 }]);
  assert.equal(L.cols, 4);
});

test('AI가 새로 쓴 표: 끝의 비고 행은 표 밖으로, 짜임이 맞으면 원래 짜임, 현행 그대로인 칸은 원래 줄 나눔', () => {
  const { annex } = sample();
  const rows = [
    ['감점구분 감점사유', '단위', '기준표', '기준표'], ['', '', '2주 이하', '2주 초과'],
    ['허가없음', '일', '3점', '1.5점'], ['', '시간', '0.4점', '0.3점'],
    ['비고', '', '', ''], ['1. 시간은 입교 때부터', '', '', ''],
  ];
  const [x] = applyAnnexEdits([annex], [{ type: 'annex_rewrite', label: '별표 1', title: '감점 기준표', rows }]);
  assert.equal(x.rewrite.rows.length, 4);
  assert.deepEqual(x.rewrite.notes, ['비고', '1. 시간은 입교 때부터']);
  assert.ok(x.rewrite.layout);
  assert.equal(x.rewrite.rows[0][0], '감점구분\n감점사유');
});

test('비고를 빠뜨린 새 표는 원래 비고를 두고, 짜임이 다르면(행 수가 다름) 원래 짜임을 쓰지 않는다', () => {
  const { annex } = sample();
  const rows = [['구분', '단위', '점수', '점수'], ['허가없음', '일', '3점', '1.5점']];
  const [x] = applyAnnexEdits([annex], [{ type: 'annex_rewrite', label: '별표 1', title: '감점 기준표', rows }]);
  assert.deepEqual(x.rewrite.notes, ['비고', '1. 시간은 입교 때부터']);
  assert.equal(x.rewrite.layout, undefined);
});

test('AI가 합친 칸 글을 나눠 적어도(“감점구분” | “감점사유”) 이으면 현행 글이라 합치고, 정말 다른 글이 든 합친 칸만 푼다', () => {
  const { annex } = sample();
  const rows = [
    ['감점구분', '단위', '기준표', '기준표'], ['감점사유', '', '2주 이하', '2주 초과'],
    ['허가없음', '일', '3점', '1.5점'], ['허가있음', '시간', '0.4점', '0.3점'],
  ];
  const [x] = applyAnnexEdits([annex], [{ type: 'annex_rewrite', label: '별표 1', title: '감점 기준표', rows }]);
  assert.equal(x.rewrite.rows[0][0], '감점구분\n감점사유');
  assert.deepEqual(x.rewrite.layout.cells[0][0], { c: 0, cs: 1, rs: 2 }); // 머리 칸은 그대로 합침
  assert.deepEqual(x.rewrite.layout.cells[2][0], { c: 0, cs: 1, rs: 1 }); // 허가없음 칸은 다른 글(허가있음)이 들어 풂
  assert.deepEqual(x.rewrite.layout.cells[3][0], { c: 0, cs: 1, rs: 1 });
  assert.equal(x.rewrite.rows[3][0], '허가있음');
});

test('바뀐 행만 보일 때 세로로 합친 칸 이름(허가없음)을 채우고, 바뀐 칸을 말로 풀고, 보고서 표는 합친 칸 그대로', async () => {
  const { annex } = sample();
  const rows = [
    ['감점구분 감점사유', '단위', '기준표', '기준표'], ['', '', '2주 이하', '2주 초과'],
    ['허가없음', '일', '3점', '1.5점'], ['', '시간', '0.4점', '0.3점'],
  ];
  const [x] = applyAnnexEdits([annex], [{ type: 'annex_rewrite', label: '별표 1', title: '감점 기준표', rows }]);
  assert.equal(x.changes.length, 1);
  assert.match(x.changes[0].new, /^허가없음/);
  assert.deepEqual(x.rewrite.cellChanges, ['허가없음, 2주 초과: 0.2점 → 0.3점']);
  const { annexTableHtml } = await import('../src/report/amend-html.js');
  const html = annexTableHtml({ rows: x.rewrite.rows, table: { layout: x.rewrite.layout }, notes: x.rewrite.notes });
  assert.match(html, /<th rowspan="2">감점구분<br>감점사유<\/th>/);
  assert.match(html, /<td rowspan="2">허가없음<\/td>/);
  assert.match(html, /<\/table><\/div><p>비고<\/p>/);
});

test('대각선 칸과 대비표의 이어진 이름 칸 합치기', async () => {
  const { annexGrid } = await import('../src/ordinance/annex.js');
  const { annexTableHtml } = await import('../src/report/amend-html.js');
  // 대각선: 보고서 칸에 선과 두 줄 글
  const html = annexTableHtml({ rows: [['감점구분\n감점사유', '단위'], ['등록지연', '시간']], table: { layout: { cols: 2, widths: null, cells: [[{ c: 0, cs: 1, rs: 1, diag: 'back' }, { c: 1, cs: 1, rs: 1 }], [{ c: 0, cs: 1, rs: 1 }, { c: 1, cs: 1, rs: 1 }]] } } });
  assert.match(html, /class="diag"[^>]*linear-gradient\(to top right/);
  assert.match(html, /<span style="left:67%;top:30%">감점구분<\/span><span style="left:33%;top:70%">감점사유<\/span>/);
  // 대비표: 바로 이어진 두 행이 원래 세로로 합친 “허가받음” 아래에 있으면 한 칸으로
  const { annex } = sample();
  const rows = [['감점구분 감점사유', '단위', '기준표', '기준표'], ['', '', '2주 이하', '2주 초과'], ['허가없음', '일', '3점', '2점'], ['', '시간', '0.4점', '0.3점']];
  const [x] = applyAnnexEdits([annex], [{ type: 'annex_rewrite', label: '별표 1', title: '감점 기준표', rows }]);
  const g = annexGrid(x.changes);
  const r1 = g.new.find((r) => r[0] === '허가없음');
  const r2 = g.new[g.new.indexOf(r1) + 1];
  assert.equal(r1.rs[0], 2);
  assert.equal(r2.rs[0], 0);
});
