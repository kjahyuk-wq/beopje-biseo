// 의안 대조 — 별표 행, 번호 없는 별표 지시, 못 읽은 조 머리, 제명 행, 부칙 항ㆍ한 줄 부칙 조, 다른 조의 항(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAmendment } from '../src/bill/amend-text.js';
import { parseCompareTables } from '../src/bill/compare-table.js';
import { verifyBill } from '../src/bill/verify.js';

const L5 = '제5조 중 “2년”을 “3년”으로 한다.';
const J5 = [['제5조(임기) 위원의 임기는 2년으로 한다.'], ['제5조(임기) ----------- 3년----.']];
const run = (lines, rows) => {
  const amend = parseAmendment(lines);
  const table = parseCompareTables([{ rows: [[['현      행'], ['개  정  안']], ...rows] }]);
  const r = verifyBill(amend, table);
  return { mode: table.mode, ops: amend.ops.map((o) => o.type), st: r.opStatus.map((s) => s.status), bad: r.issues.filter((x) => x.level !== 'info').map((x) => `${x.level}: ${x.title}`) };
};

test('별표 행은 앞 조의 변경이 아니라 별표 지시 몫이다', () => {
  for (const [op, row] of [
    ['별표 1 중 “1만원”을 “2만원”으로 한다.', [['[별표 1] 대강당 1만원'], ['[별표 1] 대강당 2만원']]],
    ['별표 3을 별지와 같이 신설한다.', [['<신  설>'], ['[별표 3] (별지와 같음)']]],
    ['별표 2를 삭제한다.', [['[별표 2] 감면 기준'], ['<삭  제>']]],
    ['별표를 별지와 같이 한다.', [['[별표] 사용료'], ['[별표] (별지와 같음)']]],
  ]) assert.deepEqual(run([L5, op], [J5, row]).bad, [], op);
  assert.equal(run([L5], [J5, [['[별표 1] 대강당 1만원'], ['[별표 1] 대강당 2만원']]]).bad.length, 1); // 지시 없는 별표 변경은 드러낸다
});

test('번호 없는 별표ㆍ서식 지시를 버리거나 신설 본문에 넣지 않는다', () => {
  for (const op of ['별표를 별지와 같이 한다.', '별지 서식을 별지와 같이 한다.', '별표 및 별지 제1호서식을 각각 별지와 같이 한다.', '별표를 삭제한다.'])
    assert.deepEqual(run(['제6조를 다음과 같이 신설한다.', '제6조(수당) 수당을 준다.', op], [[['<신  설>'], ['제6조(수당) 수당을 준다.']]]), { mode: 'article', ops: ['insert', 'annex'], st: ['ok', 'unverifiable'], bad: [] }, op);
});

test('조 머리를 달리 적은 대비표도 대조하고, 못 읽으면 알린다', () => {
  for (const h of ['제 5 조(임기)', '○ 제5조(임기)', '제５조(임기)']) assert.deepEqual(run([L5], [[[`${h} 위원의 임기는 2년으로 한다.`], [`${h} ----------- 4년----.`]]]).st, ['error'], h);
  const r = run([L5], [[['② 임기는 2년으로 한다.'], ['② --- 4년---.']]]);
  assert.deepEqual([r.st, r.bad.length], [['unverifiable'], 1]);
});

test('제명 행 — 줄표ㆍ낫표를 읽고, 없으면 알린다', () => {
  const T = '제명 중 “설치”를 “설치 및 운영”으로 한다.', old = ['가상시 위원회 설치 조례'];
  assert.deepEqual(run([T, L5], [[old, ['---------- 설치 및 운영 ---']], J5]).bad, []);
  assert.equal(run([T, L5], [[old, ['---------- 설치ㆍ운영 ---']], J5]).st[0], 'error');
  assert.equal(run([T, L5], [[old, old], J5]).st[0], 'error');
  { const r = run([T, L5], [J5]); assert.deepEqual([r.st[0], r.bad.length], ['unverifiable', 1]); }
  assert.deepEqual(run(['제명 “「가상시 위원회 설치 조례」”를 “「가상시 위원회 운영 조례」”로 한다.', L5], [[old, ['가상시 위원회 운영 조례']], J5]).bad, []);
});

test('부칙의 항, 한 줄로 적은 부칙 조', () => {
  assert.deepEqual(run([L5, '부칙 제2항 중 “2026년”을 “2028년”으로 한다.'], [J5, [['부칙'], ['부칙']], [['② 이 조례는 2026년까지 효력을 가진다.'], ['② ---------- 2028년----------------.']]]).bad, []);
  const row = (y) => [['부칙 제2조(유효기간) 이 조례는 2026년까지 효력을 가진다.'], [`부칙 제2조(유효기간) ------ ${y}년----------------.`]];
  assert.deepEqual(run([L5, '부칙 제2조 중 “2026년”을 “2028년”으로 한다.'], [J5, row(2028)]).bad, []);
  assert.equal(run([L5, '부칙 제2조 중 “2026년”을 “2028년”으로 한다.'], [J5, row(2027)]).st[1], 'error');
});

test('다른 조의 항을 없는 항이라 하지 않는다', () => {
  const f = (s) => run(['제6조를 다음과 같이 신설한다.', `제6조(기준) ① ${s}`, '② 나.'], [[['<신  설>'], [`제6조(기준) ① ${s}`, '② 나.']]]).bad;
  for (const s of ['시장은 제2조제1항 및 제3항에 따라 정한다.', '법 제4조 및 같은 조 제3항에 따른다.']) assert.deepEqual(f(s), [], s);
  assert.equal(f('시장은 제5항에 따라 정한다.').length, 1);
});

test('장ㆍ절 지시의 여러 꼴 — 새 제목만 적거나, 든 조를 적지 않거나, 편ㆍ관이어도 읽는다', () => {
  const T = [['제2장 총칙'], ['제2장 통칙']], bad = [['제2장 총칙'], ['제2장 원칙']];
  for (const op of [['제2장의 제목을 “통칙”으로 한다.'], ['제2장 제목 “총칙”을 “통칙”으로 한다.'], ['제2장의 장명 “총칙”을 “통칙”으로 한다.'], ['제2장의 제목을 다음과 같이 한다.', '제2장 통칙']]) {
    assert.deepEqual(run([...op, L5], [T, J5]).st, ['ok', 'ok'], op[0]);
    assert.equal(run([...op, L5], [bad, J5]).st[0], 'error', op[0]);
  }
  assert.deepEqual(run(['제2편의 제목 “가”를 “나”로 한다.', L5], [[['제2편 가'], ['제2편 나']], J5]).bad, []);
  const A = '제10조(수당) 수당을 준다.', B = '제11조(위임) 규칙으로 정한다.';
  const rows = (b) => [[['<신  설>'], ['제3장의2 보칙']], [['<신  설>'], [A]], [['<신  설>'], [b]]];
  const ins = ['제3장의2를 다음과 같이 신설한다.', '제3장의2 보칙', A, B];
  assert.deepEqual(run(ins, rows(B)), { mode: 'article', ops: ['insert', 'insert'], st: ['ok', 'ok'], bad: [] });
  assert.equal(run(ins, rows('제11조(위임) 다른 글이다.')).st[1], 'error');
});

test('지시처럼 보이나 읽지 못한 줄을 말없이 버리지 않는다', () => {
  const s = '제5조제1항 본문 중 “가” 다음에 “나”를 추가한다.';
  for (const lines of [[s], [L5, s]]) assert.equal(parseAmendment(lines).ops.at(-1).type, 'unknown');
  assert.equal(parseAmendment(['제6조를 다음과 같이 신설한다.', '제6조(수당) 수당은 시장이 정하는 바에 따라 지급한다.', '제5조에 따른 수당을 포함한다.']).ops.length, 1); // 신설 본문은 그대로
});
