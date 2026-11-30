// ffb5cc7 검토 지적 고침 — 머리 글만 준 항·호 고쳐 쓰기로 딸린 호·목이 말없이 없어짐, 과태료 “미만”·기금 적립 금액,
// 따옴표 종류만 다른 대비표, 신설 조 대비표 들여쓰기, 별표 숫자 중간 거부 문구, 가지번호가 낀 범위 — 재현 입력을 그대로 고정
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { structureOrdinance } = await import('../src/ordinance/structure.js');
const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
const { buildAmendment, buildCompareRows, selfCheck } = await import('../src/ordinance/render.js');
const { validateAnnexEdits } = await import('../src/ordinance/annex.js');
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
const flat = (rows) => rows.map((r) => `${r[0].join(' / ')} || ${r[1].join(' / ')}`);
const A4 = { jo: 4, text: '제4조(위원회) ① 위원회는 10명 이내로 구성한다. ② 위원은 다음 각 호의 사람으로 한다.1. 공무원2. 전문가3. 시민 ③ 임기는 2년으로 한다. ④ 위원장은 호선한다.' };
const A5 = { jo: 5, text: '제5조(지원) 지원 대상은 다음 각 호와 같다.1. 청년가. 19세 이상나. 대전 거주2. 노인2의2. 아동3. 장애인' };
const A6 = { jo: 6, text: '제6조(수당) ① 수당은 예산의 범위에서 지급한다. ② 지급 기준은 시장이 정한다.' };
const A7 = { jo: 5, text: '제5조(지원) 지원 대상은 다음 각 호와 같다.1. 청년2. 노인2의2. 아동3. 장애인' };
const L0 = '시험 조례 일부를 다음과 같이 개정한다.';
const r = (o, n) => [[o], [n]];

test('1번: 항을 머리 글만 주고 고쳐 쓰면(“다음 각 호”를 말하는데 호가 없음) 딸린 호가 모두 없어진다고 거부', () => {
  const x = amend([A4], [{ type: 'rewrite', target: '제4조제2항', text: '위원은 다음 각 호의 사람 중에서 시장이 위촉한다.' }]);
  assert.equal(x.ok.length, 0);
  assert.deepEqual(x.errors.map((e) => e.message), ['제4조제2항을 다음과 같이 고쳐 쓰면 딸린 제1호부터 제3호까지가 모두 없어집니다 — 새 글은 “다음 각 호”를 말하지만 가리킬 호가 없습니다. 호를 그대로 두려면 고칠 글만 find·replace로 바꾸고, 호까지 새로 쓰려면 text에 호를 함께 쓰세요']);
  // 고칠 글만 바꾸면 호는 그대로
  const y = amend([A4], [{ type: 'replace', target: '제4조제2항', find: '사람으로 한다', replace: '사람 중에서 시장이 위촉한다' }]);
  assert.equal(y.errors.length, 0);
  assert.equal(y.check.summary.errors, 0);
});

test('1번: 호를 머리 글만 주고 고쳐 쓰면(문장으로 끝나지 않음) 딸린 목이 모두 없어진다고 거부', () => {
  const x = amend([A5], [{ type: 'rewrite', target: '제5조제1호', text: '19세 이상 39세 이하의 청년' }]);
  assert.equal(x.ok.length, 0);
  assert.deepEqual(x.errors.map((e) => e.message), ['제5조제1호를 다음과 같이 고쳐 쓰면 딸린 가목부터 나목까지가 모두 없어집니다. 목을 그대로 두려면 고칠 글만 find·replace로 바꾸고, 목까지 새로 쓰려면 text에 목을 함께 쓰세요']);
  // 목까지 함께 쓰면 받음
  const y = amend([A5], [{ type: 'rewrite', target: '제5조제1호', text: '청년\n가. 19세 이상 39세 이하\n나. 대전 거주' }]);
  assert.equal(y.errors.length, 0);
  assert.equal(y.check.summary.errors, 0);
});

test('1번: “다음 각 호”를 말하지 않고 문장으로 끝나면 호를 정말 없애는 것으로 받아 개정문·대비표에 <삭  제>', () => {
  const x = amend([A4], [{ type: 'rewrite', target: '제4조제2항', text: '위원은 시장이 위촉한다.' }]);
  assert.equal(x.errors.length, 0);
  assert.deepEqual(x.lines.slice(1), ['제4조제2항을 다음과 같이 한다.', '  ② 위원은 시장이 위촉한다.']);
  assert.deepEqual(flat(x.rows).slice(2, 5), ['    1. 공무원 ||     <삭  제>', '    2. 전문가 ||     <삭  제>', '    3. 시민 ||     <삭  제>']);
  assert.equal(x.check.summary.errors, 0);
  // 목이 하나뿐인 호, 가지번호 호도 이름을 바로 적음
  const one = amend([{ jo: 5, text: '제5조(지원) 지원 대상은 다음 각 호와 같다.1. 청년가. 19세 이상2. 노인' }], [{ type: 'rewrite', target: '제5조제1호', text: '청년층' }]);
  assert.match(one.errors[0].message, /^제5조제1호를 다음과 같이 고쳐 쓰면 딸린 가목이 모두 없어집니다/);
});

test('2번(회귀): 과태료 “미만”은 상한으로 보고, 징수한 과태료를 기금에 적립하는 금액은 뺌', () => {
  assert.equal(fineWon('제20조(과태료) 제5조를 위반한 자에게는 2천만원 미만의 과태료를 부과한다.'), 20_000_000);
  assert.equal(fineWon('제20조(과태료) 과태료는 2천만원 미만으로 한다.'), 20_000_000);
  assert.equal(fineWon('제20조(과태료) ① 위반한 자에게는 30만원 이하의 과태료를 부과한다. ② 징수한 과태료를 1억원의 범위에서 기금에 적립한다.'), 300_000);
  // 그대로인 것
  assert.equal(fineWon('제20조(과태료) 과태료는 50만원 이상 2천만원 이하로 한다.'), 20_000_000);
  assert.equal(fineWon('제20조(과태료) 과태료는 10만원부터 2천만원까지로 한다.'), 20_000_000);
  assert.equal(fineWon('제20조(과태료) 사업비가 2억원을 넘는 사업자가 신고하지 아니하면 50만원 이하의 과태료를 부과한다.'), 500_000);
  assert.equal(fineWon('제20조(과태료) 위반한 날부터 1일당 1만원씩 과태료를 부과하되, 그 합계는 500만원을 넘을 수 없다.'), 5_000_000);
  assert.equal(fineWon('제20조(과태료) 과태료는 위반 횟수에 따라 가중하되 2천만원을 초과할 수 없다.'), 20_000_000);
});

test('3번: 개정문 “청소년”인데 대비표 ‘청소년’(따옴표 종류만 다름)은 경고, 인용 안의 인용은 같게 봄', () => {
  const w = selfCheck([L0, '제2조 중 “청년”을 “청소년”으로 한다.'], [r('제2조(정의) “청년”이란 사람을 말한다.', '제2조(정의) ‘청소년’이란 ---------')]).check;
  assert.equal(w.summary.errors, 0);
  assert.equal(w.summary.warnings, 1);
  assert.equal(w.issues[0].title, '제2조: 따옴표 종류(큰따옴표·작은따옴표)가 개정문과 대비표에서 다릅니다');
  // 인용 안의 인용(“‘청년’이란”)은 실제 글의 큰따옴표 — 경고 없음
  const ok = selfCheck([L0, '제2조 중 “‘청년’이란”을 “‘청소년’이란”으로 한다.'], [r('제2조(정의) “청년”이란 사람을 말한다.', '제2조(정의) “청소년”이란 ---------')]).check;
  assert.deepEqual([ok.summary.errors, ok.summary.warnings, ok.summary.opsOk], [0, 0, 1]);
  // 따옴표 밖 글자가 다르면 그대로 오류
  const bad = selfCheck([L0, '제2조 중 “청년”을 “청소년”으로 한다.'], [r('제2조(정의) “청년”이란 사람을 말한다.', '제2조(정의) ‘노인’이란 ---------')]).check;
  assert.equal(bad.summary.errors, 1);
});

test('4번(a): 신설 조의 대비표 칸도 호·목을 개정문과 같은 깊이로 들여 씀', () => {
  const x = amend([A6], [{ type: 'insert', target: '제7조', title: '지원 제외', text: '① 다음 각 호의 사람은 제외한다.\n1. 공무원\n가. 국가공무원\n나. 지방공무원\n2. 군인\n② 그 밖의 사항은 시장이 정한다.' }]);
  assert.deepEqual(x.rows[0][1], x.lines.slice(2));
  // 첫 항은 조 머리 줄에 붙임(“제7조(지원 제외) ① …”) — 그 아래는 단계마다 들여 씀
  assert.deepEqual(x.rows[0][1].slice(0, 3), ['제7조(지원 제외) ① 다음 각 호의 사람은 제외한다.', '    1. 공무원', '      가. 국가공무원']);
  assert.equal(x.check.summary.errors, 0);
  const y = amend([A4], [{ type: 'insert', target: '제4조의2', title: '해촉', text: '제4조의2 (위원의 해촉) ① 시장은 위원을 해촉할 수 있다.\n② 해촉 사유는 다음 각 호와 같다.\n1. 직무 태만\n2. 품위 손상' }]);
  assert.deepEqual(y.rows[0][1], y.lines.slice(2));
  assert.equal(y.check.summary.errors, 0);
});

test('4번(b): 별표 “8,000원”이 앞 지시가 넣은 “18,000원” 숫자 중간에 걸리면 숫자 중간 문구로 거부', () => {
  const T = () => [{ label: '별표 1', header: '[별표 1]', title: '사용료', paras: [], tables: [[['시설명', '4시간', '8시간'], ['대강당', '10,000원', '15,000원'], ['소강당', '5,000원', '8,000원'], ['회의실', '3,000원', '4,000원']]] }];
  const R = (row, find, replace) => ({ type: 'annex_replace', target: '별표 1', row, find, replace });
  const v = validateAnnexEdits(T(), [R('', '10,000원', '12,000원'), R('', '15,000원', '18,000원'), R('', '8,000원', '9,000원')]);
  assert.deepEqual(v.errors.map((e) => e.message), ['별표 1: “8,000원”이(가) 다른 숫자(“18,000원” 칸)의 일부로도 나옵니다 — 란 이름(row)을 주거나 앞뒤 글자를 넣어 find를 길게 잡으세요']);
  // 란 이름을 주면 받음
  assert.equal(validateAnnexEdits(T(), [R('', '10,000원', '12,000원'), R('', '15,000원', '18,000원'), R('소강당', '8,000원', '9,000원')]).errors.length, 0);
  // 앞 지시가 넣은 글자와 같은 글자를 다른 칸에서 찾는 경우는 그대로 “다른 칸에 바꿔 넣은 글자와 같아” 문구
  const T3 = () => [{ label: '별표 1', header: '[별표 1]', title: '사용료', paras: [], tables: [[['시설명', '사용료'], ['대강당', '10,000원'], ['소강당', '15,000원']]] }];
  assert.match(validateAnnexEdits(T3(), [R('', '10,000원', '15,000원'), R('', '15,000원', '20,000원')]).errors[0].message, /다른 칸에 바꿔 넣은 글자와 같아/);
});

test('4번(c): 가지번호가 낀 이어진 호를 모두 고쳐 쓰면 “제1호부터 제3호까지를”, 가지번호를 건너뛰면 범위로 쓰지 않음', () => {
  const R = (t, x) => ({ type: 'rewrite', target: t, text: x });
  const x = amend([A7], [R('제5조제1호', '청년층'), R('제5조제2호', '노인층'), R('제5조제2호의2', '아동·청소년'), R('제5조제3호', '장애인 및 가족')]);
  assert.deepEqual(x.lines.slice(1), ['제5조제1호부터 제3호까지를 각각 다음과 같이 한다.', '  1. 청년층', '  2. 노인층', '  2의2. 아동·청소년', '  3. 장애인 및 가족']);
  assert.deepEqual([x.check.summary.errors, x.check.summary.opsOk, x.check.summary.ops], [0, 4, 4]);
  const y = amend([A7], [R('제5조제1호', '청년층'), R('제5조제2호', '노인층'), R('제5조제3호', '장애인 및 가족')]);
  assert.equal(y.lines[1], '제5조제1호, 제2호 및 제3호를 각각 다음과 같이 한다.');
  assert.equal(y.check.summary.errors, 0);
  // 대조기: 범위 사이 가지번호 호가 본문에 있으면 그 호도 이 지시 몫
  const p = parseAmendment(['제5조제1호부터 제3호까지를 각각 다음과 같이 한다.', '  1. 청년층', '  2. 노인층', '  2의2. 아동·청소년', '  3. 장애인 및 가족']);
  assert.deepEqual(p.ops.map((o) => [o.type, o.loc.ho, o.loc.hoSub || 0, o.body.length]), [['rewrite', 1, 0, 1], ['rewrite', 2, 0, 1], ['rewrite', 2, 2, 1], ['rewrite', 3, 0, 1]]);
  assert.deepEqual(p.instructions[0].opIndexes, [0, 1, 2, 3]);
});
