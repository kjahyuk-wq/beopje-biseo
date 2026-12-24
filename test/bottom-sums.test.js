// 합계를 맨 아래에 둔 표, 0이던 행을 늘린 표의 합계, 끌어다 놓은 파일 알림(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sumRules, checkSums, validateAnnexEdits, applyAnnexEdits } from '../src/ordinance/annex.js';

const H = ['구분', '총계', '본청', '사업소'];
const set = (t, ...c) => { const r = t.map((x) => [...x]); for (const [i, j, v] of c) r[i][j] = v; return r; };
const rewrite = (t, rows) => {
  const a = [{ label: '별표 1', title: '', header: '', tables: [t], paras: [] }];
  const v = validateAnnexEdits(a, [{ type: 'annex_rewrite', target: '별표 1', text: rows.map((r) => r.join(' | ')).join('\n') }]);
  assert.deepEqual(v.errors, []);
  return applyAnnexEdits(a, v.ok)[0].sums ?? [];
};

test('0명이던 직급을 늘리면 총계도 따라 는다', () => {
  const t = [H, ['총계', '5', '3', '2'], ['4급', '3', '2', '1'], ['5급', '2', '1', '1'], ['6급', '0', '0', '0']];
  assert.deepEqual(checkSums(t, set(t, [4, 1, '1'], [4, 2, '1'])), ['총계란 총계 5 → 6 (아래 행 합)', '총계란 본청 3 → 4 (아래 행 합)']);
  const g = [H, ['총계', '5', '3', '2'], ['일반직계', '5', '3', '2'], ['4급', '5', '3', '2'], ['특정직계', '0', '0', '0'], ['소방', '0', '0', '0']];
  assert.deepEqual(checkSums(g, set(g, [5, 1, '1'], [5, 2, '1'])).length, 4); // 특정직계와 총계 모두
});

test('합계가 맨 아래인 표 — 위 행들의 합으로 점검한다', () => {
  const t = [H, ['행정직', '3', '2', '1'], ['시설직', '2', '1', '1'], ['소계', '5', '3', '2'], ['연구직', '4', '1', '3'], ['지도직', '1', '1', '0'], ['소계', '5', '2', '3'], ['총계', '10', '5', '5']];
  assert.deepEqual(sumRules(t).rules.filter((r) => r.kind === 'col').map((r) => [r.i, r.members]), [[3, [1, 2]], [6, [4, 5]], [7, [3, 6]]]);
  assert.deepEqual(checkSums(t, set(t, [1, 1, '4'], [1, 2, '3'])), ['소계란 총계 5 → 6 (위 행 합)', '소계란 본청 3 → 4 (위 행 합)', '총계란 총계 10 → 11 (위 행 합)', '총계란 본청 5 → 6 (위 행 합)']);
  const d = [H, ['4급', '3', '2', '1'], ['5급', '2', '1', '1'], ['합계', '5', '3', '2']], six = ['6급', '1', '1', '0'];
  assert.deepEqual(rewrite(d, [...d.slice(0, 3), six, ['합계', '6', '4', '2']]), []);
  assert.deepEqual(rewrite(d, [...d.slice(0, 3), six, d[3]]), ['합계란 합계가 위 행 합과 맞지 않습니다']);
  // 현행 합계가 원래 맞지 않는 표는 짐작하지 않는다
  assert.deepEqual(sumRules(set(d, [3, 2, '9'], [3, 1, '11'])).rules.filter((r) => r.kind === 'col'), []);
});

test('끌어다 놓기 — 자리를 벗어난 파일을 브라우저가 열지 않게 막고, 받지 않는 파일은 까닭을 적는다', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /for \(const ev of \['dragover', 'drop'\]\) window\.addEventListener\(ev/);
  assert.ok(app.includes('파일은 하나만 놓아 주세요') && app.includes('이름이 같은 파일은 나중에 넣은 것으로 바꿨습니다'));
});
