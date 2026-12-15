import test from 'node:test';
import assert from 'node:assert/strict';
import { wmfTable, mergeImageTables } from '../src/extract/wmf.js';
import { validateAnnexEdits, applyAnnexEdits, buildAnnexAmendment, renderAnnexes } from '../src/ordinance/annex.js';

// ── 시험용 WMF 만들기: 선(MoveTo·LineTo)과 글자(ExtTextOut)만 ──
function wmf(lines, texts) {
  const recs = [];
  const rec = (fn, words) => { const b = Buffer.alloc(6 + words.length * 2); b.writeUInt32LE(3 + words.length, 0); b.writeUInt16LE(fn, 4); words.forEach((w, i) => b.writeInt16LE(w, 6 + 2 * i)); recs.push(b); };
  for (const [x1, y1, x2, y2] of lines) { rec(0x0214, [y1, x1]); rec(0x0213, [y2, x2]); }
  for (const [x, y, s] of texts) {
    const bytes = Buffer.from(s, 'latin1'); // 시험 글자는 영문·숫자(CP949와 같은 바이트)
    const padded = Buffer.concat([bytes, Buffer.alloc(bytes.length & 1)]);
    const b = Buffer.alloc(14 + padded.length);
    b.writeUInt32LE((14 + padded.length) / 2, 0); b.writeUInt16LE(0x0a32, 4);
    b.writeInt16LE(y, 6); b.writeInt16LE(x, 8); b.writeInt16LE(bytes.length, 10); b.writeUInt16LE(0, 12);
    padded.copy(b, 14); recs.push(b);
  }
  rec(0, []); // 끝 기록
  const head = Buffer.alloc(18); head.writeUInt16LE(1, 0); head.writeUInt16LE(9, 2); head.writeUInt16LE(0x300, 4);
  return Buffer.concat([head, ...recs]);
}

// 3열 표: 머리 행 + 한 행. 둘째 행은 칸 선 없이 두 줄(4급/7급)을 맞춰 썼고, 내역 칸의 첫 줄은 다음 줄로 넘어간다
const GRID = [
  [0, 0, 0, 600], [300, 0, 300, 600], [600, 0, 600, 600], [1200, 0, 1200, 600], // 세로 선
  [0, 0, 1200, 0], [0, 100, 1200, 100], [0, 600, 1200, 600], // 가로 선
];
const TEXTS = [
  [20, 30, 'GRADE'], [320, 30, 'NUM'], [620, 30, 'DETAIL'],
  [20, 150, 'G4'], [320, 150, '11'], [620, 150, 'A9, B2,'],
  [620, 250, 'C1'], // 넘어간 줄 — 앞 행에 붙는다
  [20, 350, 'G7'], [320, 350, '106'], [620, 350, 'D11'],
];

test('그림 별표(WMF): 선으로 칸을 나누고, 줄만 맞춘 행은 줄 높이로 나눈다', () => {
  const t = wmfTable(wmf(GRID, TEXTS));
  assert.ok(t);
  assert.deepEqual(t.rows.map((r) => r.map((c) => c.join(' '))), [
    ['GRADE', 'NUM', 'DETAIL'],
    ['G4', '11', 'A9, B2, C1'],
    ['G7', '106', 'D11'],
  ]);
});

test('그림 별표(WMF): 글자 기록이 없거나 선이 없으면 표로 보지 않는다', () => {
  assert.equal(wmfTable(wmf(GRID, [])), null);
  assert.equal(wmfTable(wmf([], TEXTS)), null);
  assert.equal(wmfTable(Buffer.from('not a wmf file at all')), null);
});

test('그림 별표(WMF): 여러 쪽은 하나로 — 다음 쪽의 되풀이된 머리 행은 뺀다', () => {
  const a = wmfTable(wmf(GRID, TEXTS));
  const b = wmfTable(wmf(GRID, TEXTS));
  const [m] = mergeImageTables([a, b]);
  assert.equal(m.rows.length, 5);
  assert.equal(m.rows.filter((r) => r[0].join('') === 'GRADE').length, 1);
});

// 정원표처럼 한 란(기획조정실)에 정원 칸 “11”과 직렬 내역 “운전11”이 같이 있는 별표
const JEONGWON = [{
  label: '별표 2', header: '[별표 2]', title: '실·국별 정원', paras: [],
  tables: [[
    ['구 분', '직 급', '정 원', '직렬별 내역'],
    ['기획조정실', '4급', '11', '서기관9, 서기관·과학기술서기관2'],
    ['', '7급', '106', '행정51, 운전11'],
    ['행정국', '4급', '8', '서기관7, 운전11'],
  ]],
}];

test('별표: 숫자만 적힌 칸과 글자에 붙은 같은 숫자(운전11)가 한 란에 있으면 숫자 칸만 고치고 별지로 쓴다', () => {
  const { ok, errors } = validateAnnexEdits(JEONGWON, [{ type: 'annex_replace', target: '별표 2', row: '기획조정실', find: '11', replace: '12' }]);
  assert.deepEqual(errors, []);
  assert.equal(ok[0].times, 1);
  const applied = applyAnnexEdits(JEONGWON, ok);
  assert.ok(applied[0].rewrite);
  const rows = applied[0].rewrite.rows;
  assert.deepEqual(rows[1], ['기획조정실', '4급', '12', '서기관9, 서기관·과학기술서기관2']);
  assert.deepEqual(rows[2], ['', '7급', '106', '행정51, 운전11']); // 내역의 운전11은 그대로
  assert.equal(rows.length, 4); // 표 전체가 별지로
  assert.deepEqual(buildAnnexAmendment(applied), ['별표 2를 별지와 같이 한다.']);
});

test('별표: 숫자가 모두 따로 적힌 칸이면 예전처럼 “란 중 A를 B로”', () => {
  const { ok } = validateAnnexEdits(JEONGWON, [{ type: 'annex_replace', target: '별표 2', row: '기획조정실', find: '106', replace: '107' }]);
  const applied = applyAnnexEdits(JEONGWON, ok);
  assert.equal(applied[0].rewrite, null);
  assert.match(buildAnnexAmendment(applied)[0], /별표 2의 기획조정실란 중 “106”을 “107”로 한다/);
});

test('별표: 긴 별표는 요청에 나온 별표·란을 먼저, 넘치면 그 란과 머리 행만 보인다', () => {
  const rows = [['구 분', '정 원']];
  for (let i = 0; i < 300; i++) rows.push([`부서${i}`, String(i)]);
  rows.push(['기획조정실', '325']);
  const annexes = [
    { label: '별표 1', header: '', title: '총괄', paras: [], tables: [[['구 분', '정 원'], ['합계', '9999']]] },
    { label: '별표 2', header: '', title: '실·국별', paras: [], tables: [rows] },
  ];
  const s = renderAnnexes(annexes, 4000, '별표 2에서 기획조정실 정원을 늘려 주세요');
  assert.ok(s.length <= 4000);
  assert.ok(s.indexOf('[별표 2]') < s.indexOf('[별표 1]')); // 요청에 적힌 별표가 먼저
  assert.match(s, /〔기획조정실란〕 기획조정실 \| 325/);
  assert.match(s, /〔구분란〕 구 분 \| 정 원/);
  assert.doesNotMatch(s, /부서150/);
  // 요청에 란 이름이 없으면 예전처럼 앞에서부터 자른다
  assert.match(renderAnnexes(annexes, 4000, ''), /…\(이하 생략\)$/);
});
