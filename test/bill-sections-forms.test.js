// 의안 나누기 — 머리 칸을 달리 적은 대비표, 글상자에 든 개정문, 쪽 번호, 괄호 붙은 부칙(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitBill, amendHead } from '../src/bill/sections.js';
import { readBill } from '../src/analyze.js';
const P = (...t) => t.map((text) => ({ type: 'para', text }));
const T = (...rows) => ({ type: 'table', rows: rows.map((r) => r.map((x) => [x])) });
const H = '대전광역시 시험 조례 일부를 다음과 같이 개정한다.', L = '제5조 중 “2년”을 “3년”으로 한다.';
const row = (n) => ['제5조(임기) 위원의 임기는 2년으로 한다.', `제5조(임기) ----------- ${n}년----.`];
const st = (blocks) => readBill(splitBill(blocks)).check.opStatus.map((s) => s.status);

test('머리 칸을 달리 적은 대비표도 대조한다', () => {
  for (const h of [['현 행', '개 정(안)'], ['현행', '개정조례안'], ['현행', '개정'], ['개정 전', '개정 후'], ['현행', '개정(안)', '비고'], ['연번', '현행', '개정안']]) {
    const f = (n) => [...P(H, L), T(h, h[0] === '연번' ? ['1', ...row(n)] : h.length === 3 ? [...row(n), '임기'] : row(n))];
    assert.deepEqual([st(f(3)), st(f(4))], [['ok'], ['error']], h.join('/'));
  }
  assert.equal(splitBill([...P(H, L), T(['현행', '개정'], ['1만원', '2만원'])]).tables.length, 0); // 사용료 비교표
});

test('글상자나 제명과 한 문단에 든 개정문을 읽는다', () => {
  for (const b of [T([`${H}\n${L}`]), T([H], [L]), P(`대전광역시 시험 조례 일부개정조례\n${H}\n${L}`)[0]]) {
    const s = splitBill([b, T(['현행', '개정안'], row(3))]);
    assert.deepEqual([s.lawName, s.amendLines], ['대전광역시 시험 조례', [L]]);
  }
});

test('이름 뒤의 “의”ㆍ“중”, 쪽 번호, 괄호 붙은 부칙', () => {
  for (const x of ['대전광역시 시험 조례의 일부를', '대전광역시 시험 조례 중 일부를', '「대전광역시 시험 조례」의 일부를']) assert.equal(amendHead(`${x} 다음과 같이 개정한다.`).lawName, '대전광역시 시험 조례');
  const s = splitBill([...P(H, L, '- 3 -', '부칙(2026. 12. 1.)', '이 조례는 공포한 날부터 시행한다.')]);
  assert.deepEqual([s.amendLines, s.addenda], [[L], ['이 조례는 공포한 날부터 시행한다.']]);
});
