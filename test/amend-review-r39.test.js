// 9cb2ebb 검토 지적 고침 — 과태료 한도와 기금 적립이 한 문장에 있을 때 한도를 0으로 읽던 회귀,
// 머리 글만 준 항·호 고쳐 쓰기의 놓침(“다음의 각 호”·“아래와 같다”)·오탐(끝 공백·닫는 따옴표·한 줄 호 하나),
// 이어서 고쳐 쓰는 목 셋 이상을 범위로 — 재현 입력을 그대로 고정
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { structureOrdinance } = await import('../src/ordinance/structure.js');
const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
const { buildAmendment, buildCompareRows, selfCheck } = await import('../src/ordinance/render.js');
const { fineWon } = await import('../src/enact/check.js');

const amend = (articles, edits) => {
  const st = structureOrdinance({ name: '시험 조례', articles });
  const { ok, errors } = validateEdits(st, edits);
  const applied = applyEdits(st, ok);
  const lines = buildAmendment(st.name, applied);
  const rows = buildCompareRows(applied);
  return { ok, errors, lines, rows, check: selfCheck(lines, rows).check };
};
const R = (target, text) => ({ type: 'rewrite', target, text });
const flat = (rows) => rows.map((r) => `${r[0].join(' / ')} || ${r[1].join(' / ')}`);
const A4 = { jo: 4, text: '제4조(위원회) ① 위원회는 10명 이내로 구성한다. ② 위원은 다음 각 호의 사람으로 한다.1. 공무원2. 전문가3. 시민 ③ 임기는 2년으로 한다. ④ 위원장은 호선한다.' };
const A10 = { jo: 8, text: '제8조(지원) 지원 대상은 다음 각 호와 같다.1. 청년가. 19세 이상나. 대전 거주다. 무주택라. 미혼2. 노인' };
const L0 = '시험 조례 일부를 다음과 같이 개정한다.';
const msg = (x) => x.errors.map((e) => e.message);

test('1번: 과태료 한도와 기금 적립이 한 문장이면 한도는 그대로(그 금액이 속한 절에서만 기금 문맥을 봄)', () => {
  assert.equal(fineWon('제20조(과태료) 위반한 자는 2천만원 이하의 과태료에 처하며, 징수한 과태료는 환경기금에 적립한다.'), 20000000);
  assert.equal(fineWon('제20조(과태료) 과태료는 2천만원 이하로 하며, 징수된 과태료는 기금의 재원으로 한다.'), 20000000);
  assert.equal(fineWon('제20조(과태료) 과태료는 2천만원 이하로 하고 징수된 과태료는 기금의 재원으로 한다.'), 20000000);
  // 기금에 적립·재원으로 쓰는 금액은 여전히 뺀다
  assert.equal(fineWon('제20조(과태료) ① 50만원 이하의 과태료를 부과한다.\n② 징수한 과태료를 1억원의 범위에서 기금에 적립한다.'), 500000);
  assert.equal(fineWon('제20조(과태료) ① 50만원 이하의 과태료를 부과한다.\n② 징수한 과태료는 1억원 범위에서 기금의 재원으로 한다.'), 500000);
  assert.equal(fineWon('제20조(과태료) 과태료는 2천만원 미만의 범위에서 규칙으로 정한다.'), 20000000);
  assert.equal(fineWon('제20조(과태료) 사업비가 1억원 미만인 사업자가 신고하지 아니하면 50만원 이하의 과태료를 부과한다.'), 500000);
});

test('2번(a): “다음의 각 호”·“아래와 같다”·“다음과 같다”로 끝난 머리 글은 딸린 호를 가리키는 말이라 거부', () => {
  assert.deepEqual(msg(amend([A4], [R('제4조제2항', '위원은 다음의 각 호의 사람으로 한다.')])), ['제4조제2항을 다음과 같이 고쳐 쓰면 딸린 제1호부터 제3호까지가 모두 없어집니다 — 새 글은 “다음의 각 호”를 말하지만 가리킬 호가 없습니다. 호를 그대로 두려면 고칠 글만 find·replace로 바꾸고, 호까지 새로 쓰려면 text에 호를 함께 쓰세요']);
  assert.deepEqual(msg(amend([A4], [R('제4조제2항', '위원의 자격은 아래와 같다.')])), ['제4조제2항을 다음과 같이 고쳐 쓰면 딸린 제1호부터 제3호까지가 모두 없어집니다 — 새 글은 “아래와 같다”를 말하지만 가리킬 호가 없습니다. 호를 그대로 두려면 고칠 글만 find·replace로 바꾸고, 호까지 새로 쓰려면 text에 호를 함께 쓰세요']);
  assert.match(msg(amend([A4], [R('제4조제2항', '위원의 자격은 다음과 같다.')]))[0], /새 글은 “다음과 같다”를 말하지만 가리킬 호가 없습니다/);
  // 기존 문구는 그대로
  assert.match(msg(amend([A4], [R('제4조제2항', '위원은 다음 각 호의 어느 하나에 해당하는 사람으로 한다.')]))[0], /새 글은 “다음 각 호”를 말하지만 가리킬 호가 없습니다/);
});

test('2번(b): 마침표 없이 “…위촉한다 ”(끝 공백)·마침표 뒤 닫는 따옴표로 끝난 글은 문장 완결 — 호를 없애는 것으로 받음', () => {
  for (const text of ['위원은 시장이 위촉한다 ', '위원은 “전문가”로 한다.”', '위원은 시장이 위촉한다.)']) {
    const x = amend([A4], [R('제4조제2항', text)]);
    assert.deepEqual(x.errors, [], text);
    assert.deepEqual(flat(x.rows).slice(2, 5), ['    1. 공무원 ||     <삭  제>', '    2. 전문가 ||     <삭  제>', '    3. 시민 ||     <삭  제>']);
  }
  // 문장으로 끝나지 않은 머리 글은 여전히 거부
  assert.equal(msg(amend([A4], [R('제4조제2항', '위원은 시장이')])).length, 1);
});

test('2번(c): 한 줄에 호를 하나만 붙인 “…으로 한다. 1. 공무원”은 호가 있는 것으로 받음', () => {
  const x = amend([A4], [R('제4조제2항', '위원은 다음 각 호의 사람으로 한다. 1. 공무원')]);
  assert.deepEqual(x.errors, []);
  assert.deepEqual(x.lines, [L0, '제4조제2항을 다음과 같이 한다.', '  ② 위원은 다음 각 호의 사람으로 한다.', '    1. 공무원']);
  assert.deepEqual(flat(x.rows).slice(1, 5), ['  ② 위원은 다음 각 호의 사람으로 한다. ||   ② ---------------------------------.', '    1. 공무원 ||     1. --------', '    2. 전문가 ||     <삭  제>', '    3. 시민 ||     <삭  제>']);
  assert.equal(x.check.summary.errors, 0);
});

test('3번: 이어서 고쳐 쓰는 목 셋 이상은 “가목부터 다목까지를 각각”, 둘이면 “및”, 건너뛰면 나열 — 대조기도 읽음', () => {
  const x = amend([A10], [R('제8조제1호가목', '20세 이상'), R('제8조제1호나목', '대전 거주자'), R('제8조제1호다목', '무주택자')]);
  assert.deepEqual(x.lines, [L0, '제8조제1호가목부터 다목까지를 각각 다음과 같이 한다.', '  가. 20세 이상', '  나. 대전 거주자', '  다. 무주택자']);
  assert.equal(x.check.summary.errors, 0);
  assert.equal(x.check.summary.opsOk, 3);
  assert.equal(x.check.summary.ops, 3);
  const two = amend([A10], [R('제8조제1호가목', '20세 이상'), R('제8조제1호나목', '대전 거주자')]);
  assert.equal(two.lines[1], '제8조제1호가목 및 나목을 각각 다음과 같이 한다.');
  assert.equal(two.check.summary.opsOk, 2);
  const skip = amend([A10], [R('제8조제1호가목', '20세 이상'), R('제8조제1호다목', '무주택자'), R('제8조제1호라목', '기혼')]);
  assert.equal(skip.lines[1], '제8조제1호가목, 다목 및 라목을 각각 다음과 같이 한다.');
  assert.equal(skip.check.summary.opsOk, 3);
  const mixed = amend([A10], [R('제8조제1호가목', '20세 이상'), R('제8조제1호나목', '대전 거주자'), R('제8조제1호다목', '무주택자'), R('제8조제2호', '노인층')]);
  assert.equal(mixed.lines[1], '제8조제1호가목부터 다목까지를 각각 다음과 같이 하고, 같은 조 제2호를 다음과 같이 한다.');
  assert.equal(mixed.check.summary.opsOk, 4);
  assert.equal(mixed.check.summary.errors, 0);
});
