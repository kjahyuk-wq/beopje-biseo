import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAnnexEdits, applyAnnexEdits, buildAnnexAmendment, buildAnnexCompareRows, annexCheck, renderAnnexes, isAnnexEntry, fallbackLabel } from '../src/ordinance/annex.js';
import { EDIT_SCHEMA, EDIT_SCHEMA_ANNEX } from '../src/ordinance/draft.js';

// 인재개발원 시설사용료 별표 1을 줄인 것 (첫 칸이 빈 행은 윗행의 란 이름을 이어받음)
const ANNEXES = [
  {
    label: '별표 1', header: '[별표 1] <개정 2023.4.21.>', title: '시설 사용료(제7조제2항 관련)', paras: [],
    tables: [[
      ['시 설 명', '시설규모', '사용기준', '사용료'],
      ['생활관', '36실', '1인 1박', '10,000원'],
      ['대강당', '196석', '4시간', '20,000원'],
      ['소강당', '80석', '4시간', '20,000원'],
      ['', '초과', '1시간', '5,000원'],
    ]],
  },
  { label: '별표 2', header: '[별표 2]', title: '냉·난방 사용료', paras: [], tables: [[['시설명', '사용료'], ['대강당', '10,000원']]] },
];

test('별표: 란 이름 표시 — 빈 첫 칸은 윗행 이름', () => {
  const got = [
    { title: '[별지 제1호서식] 신청서', kind: '서식', no: '1' },
    { title: '[별표] 시설물 사용료', kind: '서식', no: '2' },
    { title: '[별표 3] 감면 기준', kind: '서식', no: '4' },
    { title: '[별표 제1호서식] 신청서', kind: '서식', no: '5' },
  ].filter(isAnnexEntry);
  assert.deepEqual(got.map(fallbackLabel), ['별표', '별표 3']);
  const s = renderAnnexes(ANNEXES);
  assert.match(s, /〔대강당란〕 대강당 \| 196석/);
  assert.match(s, /〔소강당란〕 +\| 초과/);
});

test('별표: 검증 — 없는 별표·란·글자는 거부, 표 전체에서 여러 곳이면 횟수', () => {
  const { ok, errors } = validateAnnexEdits(ANNEXES, [
    { type: 'annex_replace', target: '별표 1', row: '대강당', find: '20,000원', replace: '25,000원' },
    { type: 'annex_replace', target: '별표1', find: '20,000원', replace: '25,000원' },
    { type: 'annex_replace', target: '별표 3', find: 'x', replace: 'y' },
    { type: 'annex_replace', target: '별표 1', row: '체육관', find: '1', replace: '2' },
    { type: 'annex_replace', target: '별표 1', row: '생활관', find: '9,000원', replace: '1' },
  ]);
  assert.equal(ok.length, 2);
  assert.equal(ok[0].row, '대강당');
  assert.equal(ok[1].times, 2);
  assert.equal(errors.length, 3);
  assert.ok(errors[0].message.startsWith('별표 3이(가) 없습니다'));
  assert.ok(errors[1].message.includes('“체육관”란이 없습니다'));
  assert.ok(errors[2].message.includes('생활관란에 “9,000원”이(가) 없습니다'));
});

test('별표: 검증 — 란 이름을 보여 준 표기 그대로(〔대강당란〕) 주어도 읽음', () => {
  const { ok, errors } = validateAnnexEdits(ANNEXES, [
    { type: 'annex_replace', target: '별표 1', row: '〔대강당란〕', find: '20,000원', replace: '25,000원' },
    { type: 'annex_replace', target: '별표 1', row: '〔소강당〕', find: '20,000원', replace: '25,000원' },
  ]);
  assert.equal(errors.length, 0);
  assert.deepEqual(ok.map((e) => e.row), ['대강당', '소강당']);
});

test('별표: 개정문 — 같은 표·란 묶기·각각, 별지와 같이', () => {
  const { ok } = validateAnnexEdits(ANNEXES, [
    { type: 'annex_replace', target: '별표 1', row: '생활관', find: '10,000원', replace: '12,000원' },
    { type: 'annex_replace', target: '별표 1', row: '대강당', find: '20,000원', replace: '25,000원' },
    { type: 'annex_replace', target: '별표 1', row: '소강당', find: '20,000원', replace: '25,000원' },
    { type: 'annex_rewrite', target: '별표 2', title: '냉·난방 사용료(제7조 관련)', text: '시설명 | 사용료\n대강당 | 15,000원' },
  ]);
  const applied = applyAnnexEdits(ANNEXES, ok);
  assert.deepEqual(buildAnnexAmendment(applied), [
    '별표 1의 생활관란 중 “10,000원”을 “12,000원”으로 하고, 같은 표의 대강당란 및 소강당란 중 “20,000원”을 각각 “25,000원”으로 한다.',
    '별표 2를 별지와 같이 한다.',
  ]);
  const rows = buildAnnexCompareRows(applied);
  assert.deepEqual(rows[0], [['[별표 1] 시설 사용료(제7조제2항 관련)'], ['[별표 1] 시설 사용료(제7조제2항 관련)']]);
  assert.equal(rows.length, 6); // 머리 + 바뀐 3행 + 별표 2(머리 + 바뀐 1행 — 별지로 통째로 바꿔도 바뀐 행 전후를 보임, 2026. 12. 15.)
  assert.match(rows[2][1][0], /25,000원/);
  // 칸을 나눠 바뀐 칸을 그대로 (24차 D1·L24 — 대시로 메우지 않음)
  assert.match(rows[2][1][0], /^ {2}대강당 \uFF5C .*25,000원/);
  assert.doesNotMatch(rows[2][1][0], /-{3,}/);
  assert.deepEqual(rows[4][1], ['[별표 2] 냉·난방 사용료(제7조 관련)']);
  assert.match(rows[5][1][0], /15,000원/);
  assert.deepEqual(applied[1].rewrite.rows, [['시설명', '사용료'], ['대강당', '15,000원']]);
  assert.deepEqual(annexCheck(applied).summary, { ops: 4, ok: 4, errors: 0 });
});

test('별표: 별표 없는 조례는 스키마가 전과 같다 (저장된 결과 재사용)', () => {
  assert.ok(!EDIT_SCHEMA.properties.edits.items.properties.row);
  assert.ok(!EDIT_SCHEMA.properties.edits.items.properties.type.enum.includes('annex_replace'));
  assert.ok(EDIT_SCHEMA_ANNEX.properties.edits.items.required.includes('row'));
});

test('별표: 다른 숫자 중간에 걸리는 글자는 거부 (“20,000원” 안의 “0,000원”)', () => {
  const r = validateAnnexEdits(ANNEXES, [
    { type: 'annex_replace', target: '별표 1', row: '', find: '0,000원', replace: '5,000원' },
    { type: 'annex_replace', target: '별표 1', row: '생활관', find: '0,000원', replace: '2,000원' },
    { type: 'annex_replace', target: '별표 1', row: '', find: '5,000원', replace: '6,000원' },
  ]);
  assert.equal(r.errors.length, 2);
  assert.match(r.errors[0].message, /다른 숫자/);
  assert.equal(r.ok.length, 1); // 초과 5,000원은 한 곳, 숫자 중간 아님
});
