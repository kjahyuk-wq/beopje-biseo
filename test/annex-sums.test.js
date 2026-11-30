import test from 'node:test';
import assert from 'node:assert/strict';
import { sumRules, checkSums, validateAnnexEdits, applyAnnexEdits, annexCheck, buildAnnexAmendment } from '../src/ordinance/annex.js';

// 정원표를 줄인 꼴 — 총계 열 = 본청 + 사업소, 소계·계·총계 행 = 아래 행 합, 총괄 “일반직” = “일반직 계”
const table = () => {
  const t = [
    ['직 급', '직 렬', '총계', '본청', '사업소'],
    ['총 계', '', '10', '6', '4'],
    ['일 반 직', '', '10', '6', '4'],
    ['일 반 직 계', '', '10', '6', '4'],
    ['4급', '소 계', '5', '3', '2'],
    ['', '서기관', '3', '2', '1'],
    ['', '기술서기관', '2', '1', '1'],
    ['5급', '소 계', '5', '3', '2'],
    ['', '행정', '5', '3', '2'],
  ];
  Object.defineProperty(t, 'cont', { value: t.map((r) => r.map(() => false)), enumerable: false });
  return t;
};
const set = (t, changes) => t.map((r, i) => r.map((c, j) => changes.find(([a, b]) => a === i && b === j)?.[2] ?? c));

test('정원표 합계: 현행 표에서 맞는 관계만 찾는다 (총계 열, 소계·계·총계 행, 총괄 행 짝)', () => {
  const { cols, rules } = sumRules(table());
  assert.deepEqual(cols, [2, 3, 4]);
  const kinds = (k) => rules.filter((r) => r.kind === k).map((r) => r.i).sort((a, b) => a - b);
  assert.deepEqual(kinds('row'), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(kinds('col'), [1, 3, 4, 7]);
  assert.deepEqual(kinds('pair'), [2]);
});

test('정원표 합계: 한 칸만 고치면 함께 고칠 칸을 바깥 합계까지 한 번에, 맞아야 할 값과 함께', () => {
  const t = table();
  assert.deepEqual(checkSums(t, set(t, [[5, 3, '3']])), [
    '총계란 총계 10 → 11 (아래 행 합)',
    '총계란 본청 6 → 7 (아래 행 합)',
    '일반직란 총계 10 → 11 (일반직계와 같아야)',
    '일반직란 본청 6 → 7 (일반직계와 같아야)',
    '일반직계란 총계 10 → 11 (아래 행 합)',
    '일반직계란 본청 6 → 7 (아래 행 합)',
    '4급 소계란 총계 5 → 6 (아래 행 합)',
    '4급 소계란 본청 3 → 4 (아래 행 합)',
    '서기관란 총계 3 → 4 (나머지 칸 합)',
  ]);
  // 합계까지 모두 고치면 조용하다
  const all = [[5, 3, '3'], [5, 2, '4'], [4, 3, '4'], [4, 2, '6'], [3, 3, '7'], [3, 2, '11'], [2, 3, '7'], [2, 2, '11'], [1, 3, '7'], [1, 2, '11']];
  assert.deepEqual(checkSums(t, set(t, all)), []);
});

test('정원표 합계: 현행에서 맞지 않던 관계는 보지 않는다 — 원래 어긋난 표에서 헛경보 없음', () => {
  const t = table();
  t[1][3] = '9'; // 현행 총계 본청이 이미 틀림(아래 행 합 6) → 그 총계 행 관계는 규칙에서 빠진다
  const { rules } = sumRules(t);
  assert.ok(!rules.some((r) => r.kind === 'col' && r.i === 1));
  assert.deepEqual(checkSums(t, set(t, [[8, 4, '2']])), []); // 바꾸지 않은 것과 같은 값
});

test('숫자 칸이 하나뿐인 표(사용료표)는 합계를 보지 않는다', () => {
  const t = [['시설명', '사용료'], ['대강당', '20000'], ['소강당', '10000'], ['합계', '30000']];
  assert.deepEqual(sumRules(t).rules, []);
});

const annex = () => ({ label: '별표 2', title: '정원표', tables: [table()], paras: [] });
const run = (a, edits) => {
  const { ok, errors } = validateAnnexEdits([a], edits.map(([row, find, replace]) => ({ type: 'annex_replace', target: '별표 2', row, find, replace })));
  assert.deepEqual(errors, []);
  const applied = applyAnnexEdits([a], ok);
  return { applied, check: annexCheck(applied) };
};

test('조례 고치기: 서기관 한 칸만 고치면 소계·계·총계·총괄 행과 총계 열을 코드가 셈해 채운다 (별지로)', () => {
  const { applied, check } = run(annex(), [['서기관', '2', '3']]);
  assert.equal(check.summary.filled, 9);
  assert.equal(check.summary.sums, undefined);
  assert.equal(check.summary.errors, 0);
  assert.equal(check.filled[0].items[0], '총계란 총계 10 → 11 (아래 행 합)');
  assert.deepEqual(buildAnnexAmendment(applied), ['별표 2를 별지와 같이 한다.']);
  assert.deepEqual(applied[0].rewrite.rows.map((r) => r.slice(2).join(' ')), ['총계 본청 사업소', '11 7 4', '11 7 4', '11 7 4', '6 4 2', '4 3 1', '2 1 1', '5 3 2', '5 3 2']);
});

test('조례 고치기: AI가 합계를 틀리게 같이 고쳐도 고친 칸 기준으로 바로잡는다', () => {
  const { applied, check } = run(annex(), [['서기관', '2', '3'], ['일반직계', '6', '9']]);
  assert.equal(check.summary.errors, 0);
  assert.equal(applied[0].rewrite.rows[3][3], '7'); // 일반직 계 본청: 9가 아니라 아래 행 합 7
  assert.ok(check.filled[0].items.includes('일반직계란 본청 9 → 7 (아래 행 합)'));
});

test('조례 고치기: 합계 칸만 고치면 어느 칸을 바꿀지 몰라 채우지 않고 알린다, 이름 칸만 고치면 아무것도 없음', () => {
  const only = run(annex(), [['일반직계', '6', '7']]).check;
  assert.equal(only.summary.filled, undefined);
  assert.ok(only.summary.sums > 0);
  assert.equal(only.summary.errors, 1);
  const rename = run(annex(), [['행정', '행정', '일반행정']]).check;
  assert.equal(rename.summary.sums, undefined);
  assert.equal(rename.summary.filled, undefined);
  assert.equal(rename.summary.errors, 0);
});

test('정원표 란 이름: 직급마다 같은 이름(소계·행정)은 묶음 이름을 붙여 가른다 — “5급 행정” 한 행만 고칠 수 있게', () => {
  const t = table();
  t.push(['6급', '소 계', '9', '5', '4'], ['', '행정', '9', '5', '4']);
  t.cont.push([false, false, false, false, false], [false, false, false, false, false]);
  const a = { label: '별표 2', title: '정원표', tables: [t], paras: [] };
  // 5급 행정 본청 3 → 4: 같은 “3”이 6급 쪽이나 다른 행에 있어도 그 행만
  const { ok, errors } = validateAnnexEdits([a], [{ type: 'annex_replace', target: '별표 2', row: '5급행정', find: '3', replace: '4' }]);
  assert.deepEqual(errors, []);
  assert.equal(ok[0].row, '5급행정');
  // 직급 없이 “행정”만 주면 어느 행인지 묻는다
  const bad = validateAnnexEdits([a], [{ type: 'annex_replace', target: '별표 2', row: '행정', find: '3', replace: '4' }]);
  assert.match(bad.errors[0].message, /5급행정란, 6급행정란/);
  // 겹치지 않는 이름(서기관)은 그대로
  assert.equal(validateAnnexEdits([a], [{ type: 'annex_replace', target: '별표 2', row: '서기관', find: '2', replace: '3' }]).ok[0].row, '서기관');
});
