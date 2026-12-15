// 76999f2 검토 지적 고침 — 재현 입력을 그대로 고정
//   상: 고쳐 쓴 항·호의 대조가 본문에만 있는 글을 놓침 / 중: “(현행과 같음)” 호의 글이 현행과 다른 것을 놓침,
//   과태료 한도가 사업비·사용료 등 다른 금액을 셈 / 하: 한 줄 글의 가짜 호 나누기, 개정문 본문 들여쓰기·고쳐 쓰기 묶기,
//   별표 단계 지시(란 없음)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { validateEdits, applyEdits, splitUnitText } from '../src/ordinance/edits.js';
import { buildAmendment, buildCompareRows, selfCheck } from '../src/ordinance/render.js';
import { validateAnnexEdits, applyAnnexEdits, buildAnnexAmendment } from '../src/ordinance/annex.js';
import { fineWon } from '../src/enact/check.js';
import { parseAmendment } from '../src/bill/amend-text.js';

const L0 = '시험 조례 일부를 다음과 같이 개정한다.';
const head = [['제4조(위원회) ① (생  략)'], ['제4조(위원회) ① (현행과 같음)']];
const H2 = (n) => [['  ② 위원은 다음 각 호의 사람으로 한다.'], [n]];
const r = (o, n) => [[o], [n]];
const hang2 = (...lines) => [L0, '제4조제2항을 다음과 같이 한다.', ...lines];
const DASH = '  ② -----------------사람 중에서 시장이 위촉한다.';
const FULL = '  ② 위원은 다음 각 호의 사람 중에서 시장이 위촉한다.';
const CASES = {
  R1: [hang2('  ② 위원은 다음 각 호의 사람 중에서 시장이 위촉한다.', '  1. 관계 공무원', '  2. 법률 전문가'),
    [head, H2(DASH), r('    1. 공무원', '    1. 관계 --------'), r('    2. 전문가', '    2. 법률 --------'), r('    3. 시민', '    <삭  제>')]],
  R2: [hang2('  ② 위원은 다음 각 호의 사람 중에서 시장이 위촉한다.', '  1. 관계 공무원', '  2. 법률 전문가'),
    [head, H2(DASH), r('    1. 공무원', '    1. 관계 --------'), r('    2. 전문가', '    2. 법률 --------'), r('    3. 시민', '    3. (현행과 같음)')]],
  R3: [hang2('  ② 위원은 다음 각 호의 사람 중에서 시장이 위촉한다.', '  1. 관계 공무원', '  2. 법률 전문가', '  3. 청년'),
    [head, H2(DASH), r('    1. 공무원', '    1. 관계 --------'), r('    2. 전문가', '    2. 법률 --------'), r('    3. 시민', '    3. (현행과 같음)')]],
  R4: [hang2('  ② 위원은 다음 각 호의 사람 중에서 시장이 위촉한다.', '  1. 관계 공무원', '  2. 법률 전문가'),
    [head, H2(DASH), r('    1. 공무원', '    1. 관계 공무원'), r('    2. 전문가', '    2. 변호사'), r('    3. 시민', '    <삭  제>')]],
  R5: [hang2('  ② 위원은 다음 각 호의 사람 중에서 시장이 위촉한다.', '  1. 관계 공무원', '  2. 법률 전문가', '  3. 시민', '  4. 청년'),
    [head, H2(DASH), r('    1. 공무원', '    1. 관계 --------'), r('    2. 전문가', '    2. 법률 --------'), r('    3. 시민', '    3. (현행과 같음)')]],
  R6: [hang2('  ② 위원은 다음 각 호의 사람 중에서 시장이 위촉한다.', '  1. 관계 공무원', '  2. 법률 전문가', '  3. 시민'),
    [head, H2(DASH), r('    1. 공무원', '    1. 관계 --------'), r('    2. 전문가', '    2. 법률 --------'), r('    3. 시민', '    <삭  제>')]],
  R7: [hang2('  ② 위원은 다음 각 호의 사람 중에서 위촉한다.', '  1. 군인', '  2. 교수', '  3. 학생'),
    [head, H2('  ② -----------------사람 중에서 위촉한다.'), r('    1. ∼ 3. (생  략)', '    1. ∼ 3. (현행과 같음)')]],
  R8: [hang2('  ② 위원은 다음 각 호의 사람 중에서 시장이 위촉한다. 다만, 위원장은 호선한다.', '  1. 관계 공무원', '  2. 법률 전문가'),
    [head, H2(FULL), r('    1. 공무원', '    1. 관계 공무원'), r('    2. 전문가', '    2. 법률 전문가'), r('    3. 시민', '    <삭  제>')]],
  R9: [hang2('  ② 위원은 다음 각 호의 사람 중에서 시장이 위촉한다.', '  1. 관계 공무원 및 경찰공무원', '  2. 법률 전문가'),
    [head, H2(FULL), r('    1. 공무원', '    1. 관계 공무원'), r('    2. 전문가', '    2. 법률 전문가'), r('    3. 시민', '    <삭  제>')]],
  R10: [hang2('  ② 위원은 다음 각 호의 사람 중에서 시장이 위촉한다.', '  1. 관계 공무원'),
    [head, r('  ② (생  략)', '  ② (현행과 같음)'), r('    1. 공무원', '    1. 관계 --------'), r('    2. 전문가', '    <삭  제>'), r('    3. 시민', '    <삭  제>')]],
  R11: [[L0, '제5조제1호를 다음과 같이 한다.', '  1. 청년. 다만, 다음 각 목의 사람에 한정한다.', '  가. 19세 이상 39세 이하', '  나. 대전 거주'],
    [r('제5조(지원) 지원 대상은 다음 각 호와 같다.', '제5조(지원) (현행과 같음)'), r('  1. 청년', '  1. 청년. 다만, 다음 각 목의 사람에 한정한다.'), r('    가. 19세 이상', '    가. 19세 이상 39세 이하'), r('    나. 대전 거주', '    나. 대전 거주 및 근무'), r('  2. (생  략)', '  2. (현행과 같음)')]],
  R12: [hang2('  ② 위원은 시장이 위촉한다.', '  1. 관계 공무원'),
    [head, H2(FULL), r('    1. 공무원', '    1. 관계 공무원'), r('    2. 전문가', '    <삭  제>'), r('    3. 시민', '    <삭  제>')]],
};

test('상·중: 고쳐 쓴 항·호 대조 — 글 전체를 적은 행은 글자까지, 대시 행은 대시 사이 글자, “현행과 같음”은 현행 글과 (R1~R12)', () => {
  const got = Object.fromEntries(Object.entries(CASES).map(([k, [lines, rows]]) => {
    const c = selfCheck(lines, rows).check;
    return [k, [c.summary.errors, c.summary.warnings]];
  }));
  assert.deepEqual(got, {
    R1: [0, 0], R2: [1, 0], R3: [1, 0], R4: [1, 0], R5: [1, 0], R6: [2, 0], R7: [0, 1],
    R8: [1, 0], R9: [1, 0], R10: [0, 1], R11: [1, 0], R12: [1, 0],
  });
  const title = (k) => selfCheck(...CASES[k]).check.issues.map((x) => x.title).join(' ; ');
  assert.match(title('R3'), /제4조제2항제3호을\(를\) “현행과 같음”으로 두었으나 개정문 본문의 글\(“청년”\)이 현행\(“시민”\)과 다릅니다/);
  assert.match(title('R8'), /위원장은 호선한다/);
  assert.match(title('R9'), /경찰공무원/);
  assert.match(title('R11'), /대전 거주 및 근무/);
  assert.match(title('R10'), /현행 글이 생략되어/);
  // 범위 행 “1. ∼ 3. (현행과 같음)”도 현행이 생략되면 본문 호 글을 확인할 수 없다고 경고 (ac42c3b 뒤 검토)
  assert.match(title('R7'), /제4조제2항제1호 ∼ 제4조제2항제3호을\(를\) “현행과 같음”으로 두었으나 현행 글이 생략되어/);
});

test('중: 과태료 한도는 과태료에 붙은 금액만 — 사업비·사용료·지원 금액·보조금은 빼고', () => {
  assert.equal(fineWon('제20조(과태료) ① 다음 각 호의 자에게는 50만원 이하의 과태료를 부과한다.\n1. 지원 금액 2천만원 이하의 사업을 거짓으로 신청한 자\n2. 보고를 하지 아니한 자'), 500_000);
  assert.equal(fineWon('제20조(과태료) ① 사업비 3천만원 이하의 사업을 하는 자가 신고하지 아니하면 20만원 이하의 과태료를 부과한다.'), 200_000);
  assert.equal(fineWon('제20조(과태료) ① 제5조를 위반한 자에게는 100만원 이하의 과태료를 부과한다. ② 제1항에도 불구하고 보조금 5천만원을 받은 자에게는 그 금액의 2배 범위에서 부과할 수 있다.'), 1_000_000);
  assert.equal(fineWon('제20조(과태료) ① 제5조를 위반한 자에게는 과태료 2천만원을 부과한다.'), 20_000_000);
  assert.equal(fineWon('제20조(과태료) ① 사용료 1억원을 체납한 자에게 100만원 이하의 과태료를 부과한다.'), 1_000_000);
  assert.equal(fineWon('① 과태료의 부과 금액은 30만원으로 한다.'), 300_000);
  assert.equal(fineWon('① 제2조를 위반한 자에게 1천500만원 이하의 과태료를 부과한다.'), 15_000_000);
});

test('하: 한 줄 글은 번호가 1.부터 차례로 이어지고 목록을 여는 꼴일 때만 호·목으로 나눔', () => {
  const loc = { jo: 6, joSub: 0, hang: 3, ho: 0, hoSub: 0, mok: 0 };
  for (const t of ['가산금은 예산의 100분의 1. 다만, 시장이 따로 정하면 100분의 2. 로 한다.',
    '가산금은 예산의 100분의 1. 다만, 시장이 따로 정하는 경우에는 100분의 2.',
    '지급률은 기본급의 100분의 1. 다만, 초과근무는 1.5배로 하고, 야간은 2. 5배로 한다.',
    '지급 기준은 1. 기본급의 100분의 1. 다만, 2. 항목은 시장이 정한다.']) {
    assert.deepEqual(splitUnitText(loc, 'hang', t), { text: t, subs: [] }, t);
  }
  const ok = splitUnitText(loc, 'hang', '위원은 다음 각 호의 사람으로 한다. 1. 관계 공무원 2. 전문가');
  assert.equal(ok.text, '위원은 다음 각 호의 사람으로 한다.');
  assert.deepEqual(ok.subs.map((s) => s.text), ['관계 공무원', '전문가']);
  const mok = splitUnitText({ jo: 5, joSub: 0, hang: 0, ho: 3, hoSub: 0, mok: 0 }, 'ho', '장애인. 다음 각 목의 사람 가. 중증 나. 경증');
  assert.deepEqual(mok.subs.map((s) => s.text), ['중증', '경증']);
  // 줄바꿈으로 준 글은 전과 같이 나눔
  assert.equal(splitUnitText(loc, 'hang', '위원은 다음과 같다.\n1. 공무원').subs.length, 1);
});

const A4 = { jo: 4, text: '제4조(위원회) ① 위원회는 10명 이내로 구성한다. ② 위원은 다음 각 호의 사람으로 한다.1. 공무원2. 전문가3. 시민 ③ 임기는 2년으로 한다.' };
const amend = (articles, edits) => {
  const st = structureOrdinance({ name: '시험 조례', articles });
  const { ok, errors } = validateEdits(st, edits);
  const applied = applyEdits(st, ok);
  const lines = buildAmendment(st.name, applied);
  const rows = buildCompareRows(applied);
  return { errors, lines, rows, check: selfCheck(lines, rows).check };
};

test('하: 개정문 본문은 항·호·목을 한 단계씩 더 들여 쓰고, 이어서 고쳐 쓰는 항·호는 “및 … 각각 다음과 같이 한다”로', () => {
  const r1 = amend([A4], [{ type: 'rewrite', target: '제4조제2항', text: '위원은 다음 각 호의 사람으로 한다.\n1. 공무원\n가. 국가공무원\n나. 지방공무원\n2. 전문가' }]);
  assert.deepEqual(r1.lines.slice(1), ['제4조제2항을 다음과 같이 한다.', '  ② 위원은 다음 각 호의 사람으로 한다.', '    1. 공무원', '      가. 국가공무원', '      나. 지방공무원', '    2. 전문가']);
  assert.equal(r1.check.summary.errors, 0);
  const r2 = amend([A4], [{ type: 'rewrite', target: '제4조제1항', text: '위원회는 15명 이내로 구성한다.' }, { type: 'rewrite', target: '제4조제2항', text: '위원은 다음 각 호의 사람으로 한다.\n1. 관계 공무원\n2. 전문가' }]);
  assert.deepEqual(r2.lines.slice(1), ['제4조제1항 및 제2항을 각각 다음과 같이 한다.', '  ① 위원회는 15명 이내로 구성한다.', '  ② 위원은 다음 각 호의 사람으로 한다.', '    1. 관계 공무원', '    2. 전문가']);
  assert.equal(r2.check.summary.errors, 0);
  assert.equal(r2.check.summary.opsOk, 2);
  const r3 = amend([A4], [1, 2, 3].map((n) => ({ type: 'rewrite', target: `제4조제${n}항`, text: `새 글 ${n}.` })));
  // 번호가 이어지는 셋 이상은 범위로(법제처 관행) — ac42c3b 뒤 검토
  assert.equal(r3.lines[1], '제4조제1항부터 제3항까지를 각각 다음과 같이 한다.');
  assert.equal(r3.check.summary.errors, 0);
  const r4 = amend([A4], [{ type: 'rewrite', target: '제4조제2항제1호', text: '관계 공무원' }, { type: 'rewrite', target: '제4조제2항제2호', text: '법률 전문가' }, { type: 'replace', target: '제4조제3항', find: '2년', replace: '3년' }]);
  assert.deepEqual(r4.lines.slice(1), ['제4조제2항제1호 및 제2호를 각각 다음과 같이 하고, 같은 조 제3항 중 “2년”을 “3년”으로 한다.', '  1. 관계 공무원', '  2. 법률 전문가']);
  assert.equal(r4.check.summary.errors, 0);
  assert.equal(r4.check.summary.opsOk, 3);
  // 부처 의안의 같은 문형도 읽음
  const p = parseAmendment(['제5조제1항 및 제2항을 각각 다음과 같이 한다.', '  ① 가', '  ② 나']);
  assert.deepEqual(p.ops.map((o) => [o.type, o.loc.hang, o.body]), [['rewrite', 1, ['① 가']], ['rewrite', 2, ['② 나']]]);
});

test('하: 별표 단계 지시 — 란 없이 앞 지시가 넣은 글자를 다른 칸에서 다시 찾으면 란 이름을 달라고 거부, 란이 있으면 받음', () => {
  const T = () => [{ label: '별표 1', header: '[별표 1]', title: '사용료', paras: [], tables: [[['시설명', '사용료'], ['대강당', '10,000원'], ['소강당', '15,000원']]] }];
  const v = validateAnnexEdits(T(), [
    { type: 'annex_replace', target: '별표 1', row: '', find: '10,000원', replace: '15,000원' },
    { type: 'annex_replace', target: '별표 1', row: '', find: '15,000원', replace: '20,000원' },
  ]);
  assert.equal(v.ok.length, 1);
  assert.match(v.errors[0].message, /앞 지시가 다른 칸에 바꿔 넣은 글자와 같아 .* 란 이름\(row\)을 주세요/);
  const w = validateAnnexEdits(T(), [
    { type: 'annex_replace', target: '별표 1', row: '대강당', find: '10,000원', replace: '15,000원' },
    { type: 'annex_replace', target: '별표 1', row: '소강당', find: '15,000원', replace: '20,000원' },
  ]);
  assert.equal(w.errors.length, 0);
  assert.deepEqual(buildAnnexAmendment(applyAnnexEdits(T(), w.ok)), ['별표 1의 대강당란 중 “10,000원”을 “15,000원”으로 하고, 같은 표의 소강당란 중 “15,000원”을 “20,000원”으로 한다.']);
  // 순서를 바꾸면(15,000→20,000 먼저) 차례로 읽어도 결과가 같아 받음
  assert.equal(validateAnnexEdits(T(), [
    { type: 'annex_replace', target: '별표 1', row: '', find: '15,000원', replace: '20,000원' },
    { type: 'annex_replace', target: '별표 1', row: '', find: '10,000원', replace: '15,000원' },
  ]).errors.length, 0);
});
