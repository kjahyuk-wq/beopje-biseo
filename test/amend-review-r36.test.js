// ac42c3b 검토 지적 고침 — 별표 같은 란 단계 지시 회귀, 과태료 “이상 … 이하” 하한, “각각” 본문 빠짐·조 섞임, 범위 행 현행 생략,
// 연속 세 항 범위 문형, 신설 조 머리 두 번 — 재현 입력을 그대로 고정
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { structureOrdinance } = await import('../src/ordinance/structure.js');
const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
const { buildAmendment, buildCompareRows, selfCheck } = await import('../src/ordinance/render.js');
const { validateAnnexEdits, applyAnnexEdits, buildAnnexAmendment, annexCheck } = await import('../src/ordinance/annex.js');
const { fineWon } = await import('../src/enact/check.js');
const { parseAmendment } = await import('../src/bill/amend-text.js');

const amend = (articles, edits) => {
  const st = structureOrdinance({ name: '시험 조례', articles });
  const { ok, errors } = validateEdits(st, edits);
  const applied = applyEdits(st, ok);
  const lines = buildAmendment(st.name, applied);
  const rows = buildCompareRows(applied);
  return { ok, errors, lines, rows, check: selfCheck(lines, rows).check };
};
const A4 = { jo: 4, text: '제4조(위원회) ① 위원회는 10명 이내로 구성한다. ② 위원은 다음 각 호의 사람으로 한다.1. 공무원2. 전문가3. 시민 ③ 임기는 2년으로 한다. ④ 위원장은 호선한다.' };
const A5 = { jo: 5, text: '제5조(지원) 지원 대상은 다음 각 호와 같다.1. 청년가. 19세 이상나. 대전 거주2. 노인' };
const A6 = { jo: 6, text: '제6조(수당) ① 수당은 예산의 범위에서 지급한다. ② 지급 기준은 시장이 정한다.' };
const L0 = '시험 조례 일부를 다음과 같이 개정한다.';
const r = (o, n) => [[o], [n]];
const TWICE = '별표 1: “15,000원”은(는) 앞 지시가 바꿔 넣은 글자와 겹칩니다 — 같은 칸을 두 번 고치지 말고 현행 글자에서 바로 바꾸는 한 지시로 쓰세요';

test('1번(회귀): 별표 같은 란 안에서 앞 지시가 넣은 글자를 다음 지시가 다른 칸에서 다시 찾으면 기존 문구로 거부', () => {
  const T = () => [{ label: '별표 1', header: '[별표 1]', title: '사용료', paras: [], tables: [[['시설명', '4시간', '8시간'], ['대강당', '10,000원', '15,000원'], ['소강당', '15,000원', '20,000원']]] }];
  const A = (row, find, replace) => ({ type: 'annex_replace', target: '별표 1', row, find, replace });
  // A2: 대강당란 10,000→15,000 다음 대강당란 15,000→20,000 (원본 8시간 칸) — 개정문을 차례로 읽으면 결과와 다름
  const v = validateAnnexEdits(T(), [A('대강당', '10,000원', '15,000원'), A('대강당', '15,000원', '20,000원')]);
  assert.equal(v.ok.length, 1);
  assert.deepEqual(v.errors.map((e) => e.message), [TWICE]);
  // 란 없이 넣은 글자를 같은 란 이름으로 다시 찾아도 거부
  assert.deepEqual(validateAnnexEdits(T(), [A('', '10,000원', '15,000원'), A('대강당', '15,000원', '20,000원')]).errors.map((e) => e.message), [TWICE]);
  // 다른 란(A1·A4)은 그대로 받음
  const w = validateAnnexEdits(T(), [A('대강당', '10,000원', '15,000원'), A('소강당', '15,000원', '20,000원')]);
  assert.equal(w.errors.length, 0);
  const ap = applyAnnexEdits(T(), w.ok);
  assert.deepEqual(buildAnnexAmendment(ap), ['별표 1의 대강당란 중 “10,000원”을 “15,000원”으로 하고, 같은 표의 소강당란 중 “15,000원”을 “20,000원”으로 한다.']);
  assert.equal(annexCheck(ap).summary.errors, 0);
  assert.equal(validateAnnexEdits(T(), [A('', '10,000원', '15,000원'), A('소강당', '15,000원', '20,000원')]).errors.length, 0);
});

test('2번(회귀): 과태료 “50만원 이상 2천만원 이하”는 하한을 빼고 2천만원, 호마다 금액·합계 상한도', () => {
  assert.equal(fineWon('제20조(과태료) 과태료는 50만원 이상 2천만원 이하로 한다.'), 20_000_000);
  assert.equal(fineWon('과태료는 100만원부터 500만원까지로 한다.'), 5_000_000);
  assert.equal(fineWon('제20조(과태료) ① 제5조를 위반한 자에게는 다음 각 호의 구분에 따라 과태료를 부과한다.\n1. 1회 위반: 500만원\n2. 2회 위반: 1천만원\n3. 3회 이상 위반: 2천만원'), 20_000_000);
  assert.equal(fineWon('제20조(과태료) ① 제5조를 위반한 자에게는 다음 각 호의 구분에 따라 과태료를 부과한다.\n1. 1회 위반: 50만원\n2. 2회 위반: 100만원\n3. 3회 이상 위반: 200만원'), 2_000_000);
  assert.equal(fineWon('제20조(과태료) 위반한 날부터 1일당 10만원씩 과태료를 부과하되, 그 합계는 2천만원을 넘을 수 없다.'), 20_000_000);
  assert.equal(fineWon('과태료는 1천만원을 초과하여 부과할 수 없다.'), 10_000_000);
  // 오탐을 늘리지 않음 — 위반자 목록의 호 금액, “넘는” 하한, 과태료에 붙지 않은 금액은 그대로 뺌
  assert.equal(fineWon('제20조(과태료) ① 다음 각 호의 어느 하나에 해당하는 자에게는 과태료를 부과한다.\n1. 사업비 2천만원\n2. 보고하지 아니한 자'), 0);
  assert.equal(fineWon('제20조(과태료) ① 다음 각 호의 자에게는 50만원 이하의 과태료를 부과한다.\n1. 지원 금액 2천만원 이하의 사업을 거짓으로 신청한 자\n2. 보고를 하지 아니한 자'), 500_000);
  assert.equal(fineWon('과태료는 1천만원을 넘는 사업에 부과한다. 금액은 30만원으로 한다.'), 300_000);
  assert.equal(fineWon('제20조(과태료) ① 제5조를 위반한 자에게는 과태료를 부과한다. ② 과태료의 부과기준은 별표 2와 같다.'), 0);
  assert.equal(fineWon('제20조(과태료) ① 제5조를 위반한 자에게는 30만원 이하의 과태료를 부과한다. ② 지원 금액은 2천만원으로 한다.'), 300_000);
});

test('3번 (a): “각각 다음과 같이 한다” 본문에 한 곳이 빠지면 오류로 남김', () => {
  const c = selfCheck([L0, '제4조제1항 및 제2항을 각각 다음과 같이 한다.', '  ① 위원회는 10명으로 구성한다.'],
    [r('제4조(위원회) ① 위원회는 7명으로 구성한다.', '제4조(위원회) ① 위원회는 10명으로 구성한다.'), r('  ② 위원은 시장이 임명한다.', '  ② 위원은 시장이 위촉한다.')]).check;
  assert.equal(c.summary.errors, 1);
  assert.match(c.issues[0].title, /^제4조제2항: 개정문 본문에 이 곳의 글이 없습니다/);
  // 본문이 다 있으면 그대로(순서가 바뀌어도 머리 번호로 나눔)
  const ok = selfCheck([L0, '제4조제1항 및 제2항을 각각 다음과 같이 한다.', '  ② 위원은 시장이 위촉한다.', '  ① 위원회는 10명으로 구성한다.'],
    [r('제4조(위원회) ① 위원회는 7명으로 구성한다.', '제4조(위원회) ① 위원회는 10명으로 구성한다.'), r('  ② 위원은 시장이 임명한다.', '  ② 위원은 시장이 위촉한다.')]).check;
  assert.equal(ok.summary.errors, 0);
  assert.equal(ok.summary.opsOk, 2);
});

test('3번 (b): 조가 섞인 “제4조제1항, 제2항 및 제5조제1항을 각각” — 본문을 지시 차례대로 나눔', () => {
  const lines = [L0, '제4조제1항, 제2항 및 제5조제1항을 각각 다음과 같이 한다.', '  ① 위원회는 10명으로 구성한다.', '  ② 위원은 시장이 위촉한다.', '  ① 지원은 예산 범위에서 한다.'];
  const p = parseAmendment(lines.slice(1));
  assert.deepEqual(p.ops.map((o) => [o.loc.jo, o.loc.hang, o.body]), [[4, 1, ['① 위원회는 10명으로 구성한다.']], [4, 2, ['② 위원은 시장이 위촉한다.']], [5, 1, ['① 지원은 예산 범위에서 한다.']]]);
  const c = selfCheck(lines, [r('제4조(위원회) ① 위원회는 7명으로 구성한다.', '제4조(위원회) ① 위원회는 10명으로 구성한다.'), r('  ② 위원은 시장이 임명한다.', '  ② 위원은 시장이 위촉한다.'), r('제5조(지원) ① 지원한다.', '제5조(지원) ① 지원은 예산 범위에서 한다.')]).check;
  assert.equal(c.summary.errors, 0);
  assert.equal(c.summary.warnings, 0);
  assert.equal(c.summary.opsOk, 3);
});

test('3번 (c): 고쳐 쓴 항 아래 범위 행 “1. ∼ 3. (현행과 같음)”인데 현행도 생략이면 본문 호 글을 확인할 수 없다고 경고', () => {
  const head = [['제4조(위원회) ① (생  략)'], ['제4조(위원회) ① (현행과 같음)']];
  const c = selfCheck([L0, '제4조제2항을 다음과 같이 한다.', '  ② 위원은 다음 각 호의 사람 중에서 위촉한다.', '  1. 군인', '  2. 교수', '  3. 학생'],
    [head, [['  ② 위원은 다음 각 호의 사람으로 한다.'], ['  ② -----------------사람 중에서 위촉한다.']], r('    1. ∼ 3. (생  략)', '    1. ∼ 3. (현행과 같음)')]).check;
  assert.equal(c.summary.errors, 0);
  assert.equal(c.summary.warnings, 1);
  assert.match(c.issues[0].title, /제4조제2항제1호 ∼ 제4조제2항제3호을\(를\) “현행과 같음”으로 두었으나 현행 글이 생략되어/);
});

test('4번: 이어서 고쳐 쓰는 세 항은 “제4조제1항부터 제3항까지를 각각”, 둘이거나 건너뛰면 “및” — 대조기도 읽음', () => {
  const r3 = amend([A4], [{ type: 'rewrite', target: '제4조제1항', text: '위원회는 15명 이내로 구성한다.' }, { type: 'rewrite', target: '제4조제2항', text: '위원은 시장이 위촉한다.' }, { type: 'rewrite', target: '제4조제3항', text: '임기는 3년으로 한다.' }]);
  assert.equal(r3.lines[1], '제4조제1항부터 제3항까지를 각각 다음과 같이 한다.');
  assert.equal(r3.check.summary.errors, 0);
  assert.equal(r3.check.summary.opsOk, 3);
  const r2 = amend([A4], [{ type: 'rewrite', target: '제4조제1항', text: '위원회는 15명 이내로 구성한다.' }, { type: 'rewrite', target: '제4조제2항', text: '위원은 시장이 위촉한다.' }]);
  assert.equal(r2.lines[1], '제4조제1항 및 제2항을 각각 다음과 같이 한다.');
  const gap = amend([A4], [{ type: 'rewrite', target: '제4조제1항', text: '위원회는 15명 이내로 구성한다.' }, { type: 'rewrite', target: '제4조제2항', text: '위원은 시장이 위촉한다.' }, { type: 'rewrite', target: '제4조제4항', text: '위원장은 시장이 지명한다.' }]);
  assert.equal(gap.lines[1], '제4조제1항, 제2항 및 제4항을 각각 다음과 같이 한다.');
  assert.equal(gap.check.summary.errors, 0);
  const p = parseAmendment(['제4조제1항부터 제3항까지를 각각 다음과 같이 한다.', '  ① 가', '  ② 나', '  ③ 다']);
  assert.deepEqual(p.ops.map((o) => [o.type, o.loc.hang, o.body]), [['rewrite', 1, ['① 가']], ['rewrite', 2, ['② 나']], ['rewrite', 3, ['③ 다']]]);
});

test('5번: 신설 조 글에 머리를 함께 주면 떼어 내 머리가 한 번만, 따로 준 제목이 앞섬 — 항·호 신설의 번호 머리도', () => {
  const a = amend([A5], [{ type: 'insert', target: '제5조의2', text: '제5조의2(지원 제외) 다음 각 호의 사람은 제외한다.\n1. 공무원\n2. 군인' }]);
  assert.deepEqual(a.lines.slice(1), ['제5조의2를 다음과 같이 신설한다.', '제5조의2(지원 제외) 다음 각 호의 사람은 제외한다.', '  1. 공무원', '  2. 군인']);
  assert.deepEqual(a.rows[0][1], ['제5조의2(지원 제외) 다음 각 호의 사람은 제외한다.', '  1. 공무원', '  2. 군인']);
  assert.equal(a.check.summary.errors, 0);
  const b = amend([A5], [{ type: 'insert', target: '제5조의2', title: '제외 대상', text: '제5조의2(지원 제외) 공무원은 제외한다.' }]);
  assert.equal(b.lines[2], '제5조의2(제외 대상) 공무원은 제외한다.');
  // 본문이 같은 조 번호를 가리키며 시작하면(“제5조의2에 관하여는”) 머리가 아니므로 그대로
  assert.equal(amend([A5], [{ type: 'insert', target: '제5조의2', title: '제외', text: '제5조의2에 관하여는 시장이 정한다.' }]).lines[2], '제5조의2(제외) 제5조의2에 관하여는 시장이 정한다.');
  assert.equal(amend([A6], [{ type: 'insert', target: '제6조제3항', text: '③ 수당은 매월 지급한다.' }]).lines[2], '  ③ 수당은 매월 지급한다.');
});
