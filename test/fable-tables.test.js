// 페이블 검토 — 별표 다시 쓰기ㆍ합계, 바깥 인용, 이어서 고치기, 대비표 대조 (2026. 12. 22.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAnnexEdits, applyAnnexEdits, buildAnnexAmendment, sumRules } from '../src/ordinance/annex.js';
import { maskExternal, internalCites } from '../src/ordinance/xref.js';
import { externalCite } from '../src/enact/check.js';
import { locKey } from '../src/bill/location.js';
import { parseAmendment } from '../src/bill/amend-text.js';
import { parseCompareTables } from '../src/bill/compare-table.js';
import { verifyBill } from '../src/bill/verify.js';
import { dropRepeatedInserts } from '../src/ordinance/place-check.js';
import { validate } from '../src/opinion/ai-opinion.js';

const AT = { jo: 23, joSub: 0, hang: 1, ho: 0, hoSub: 0, mok: 0 };
const cites = (t, names = []) => internalCites(maskExternal(t, externalCite(new Map(names.map((n) => [n, n])))), AT).map((c) => locKey(c.loc));
const T = [['직급', '직렬', '총계', '본청', '사업소'], ['총계', '', '9', '6', '3'], ['6급', '소계', '9', '6', '3'], ['', '행정', '5', '4', '1'], ['', '기계', '2', '1', '1'], ['', '전기', '2', '1', '1']];
const annex = (tables, paras = []) => [{ label: '별표 2', title: '정원표', header: '', tables, paras }];
const text = (rows) => rows.map((r) => r.join(' | ')).join('\n');

test('별표의 호, 띄어 쓴 바깥 조, 규칙 안의 “조례 제N조”는 우리 조문이 아니다', () => {
  assert.deepEqual(cites('영 별표 1의2 제1호에 따라 허가한다'), []);
  assert.deepEqual(cites('별표 3 제2호가목 및 제3호의 기준'), []);
  assert.deepEqual(cites('「청원법」제 6조에 따른 청원'), []);
  assert.deepEqual(cites('조례 제7조제2항에 따른 포상', ['조례']), []);
  assert.deepEqual(cites('이 규칙 제7조제2항에 따른 포상', ['조례']), ['제7조제2항']);
  assert.deepEqual(cites('제1호의 사업'), ['제23조제1항제1호']);
});

test('정원표: “기계”는 합계 행이 아니고, 다시 쓴 표의 합계도 본다', () => {
  assert.deepEqual(sumRules(T).rules.filter((r) => r.kind === 'col').map((r) => r.i).sort(), [1, 2]);
  const more = [...T, ['', '시설', '2', '1', '1']];
  const run = (rows) => applyAnnexEdits(annex([T]), validateAnnexEdits(annex([T]), [{ type: 'annex_rewrite', target: '별표 2', text: text(rows) }]).ok)[0].sums ?? [];
  assert.match(run(more).join(), /시설란이 소계나 합계에 들어 있지 않습니다/);
  assert.match(run(T.map((r, i) => (i === 5 ? ['', '전기', '3', '2', '1'] : r))).join(), /6급 소계란 본청 6 → 7/);
  assert.deepEqual(run(T), []);
});

test('표가 여럿인 별표를 표 하나로 다시 쓰면 받지 않는다', () => {
  const two = annex([[['구분', '기준'], ['대강당', '이만원']], [['시설명', '감면율'], ['체육관', '절반']]]);
  const { ok, errors } = validateAnnexEdits(two, [{ type: 'annex_rewrite', target: '별표 2', text: '구분 | 기준\n대강당 | 삼만원' }]);
  assert.equal(ok.length, 0);
  assert.match(errors[0].message, /2번째 표/);
});

test('“비고” 머리보다 앞의 글은 비고로 적지 않는다', () => {
  const a = annex([[['구분', '기준'], ['대강당', '이만원']]], ['2. 시의회 청사', '비고', '1. 시간은 1일로 본다.']);
  const line = (find) => buildAnnexAmendment(applyAnnexEdits(a, validateAnnexEdits(a, [{ type: 'annex_replace', target: '별표 2', find, replace: '가나' }]).ok))[0];
  assert.equal(line('청사'), '별표 2 중 “청사”를 “가나”로 한다.');
  assert.match(line('시간은'), /^별표 2 비고 제1호 중 /);
});

test('다른 조의 비슷한 신설은 앞선 신설과 겹친 것이 아니다', () => {
  const ins = (target, t) => ({ type: 'insert', target, text: t });
  const base = [ins('제8조제3항', '위원의 임기는 2년으로 하며, 한 차례만 연임할 수 있다.')];
  assert.equal(dropRepeatedInserts(base, [ins('제12조제3항', '위원의 임기는 3년으로 하며, 한 차례만 연임할 수 있다.')]).kept.length, 1);
});

const check = (lines, rows) => verifyBill(parseAmendment(lines), parseCompareTables([{ rows: [[['현      행'], ['개   정   안']], ...rows] }], { article: true }));
const errs = (r) => r.issues.filter((x) => x.level === 'error').length;
test('대비표 대조: 잇단 바꾸기는 한꺼번에, 대비표에 빠진 바꾸기와 고쳐 쓴 글의 다른 글자는 오류', () => {
  const old = '제9조(기간) 상환은 2년 거치 3년 균등으로 한다.';
  const op = ['제9조 중 “2년”을 “3년”으로, “3년”을 “4년”으로 한다.'];
  assert.equal(errs(check(op, [[[old], ['제9조(기간) ------- 3년 ---- 4년 ----------.']]])), 0);
  assert.equal(errs(check(['제9조 중 “2년”을 “5년”으로, “균등”을 “일시”로 한다.'], [[[old], ['제9조(기간) ------- 5년 ----------------.']]])), 1);
  const o2 = '제9조(기간) ① 위원은 시장이 위촉한다.';
  const re = ['제9조제1항을 다음과 같이 한다.', '① 위원은 구청장이 위촉한다.'];
  assert.equal(errs(check(re, [[[o2], ['제9조(기간) ① -------구청장이 ------.']]])), 0);
  assert.equal(errs(check(re, [[[o2], ['제9조(기간) ① -------군수가 ------.']]])), 1);
});

test('의견 초안: 근거를 한 칸에 적어도 읽고, 따옴표 안의 “(A)”는 지우지 않는다', () => {
  const o = { provision_ref: '안 제5조', provision_text: '등급', revision: '“등급(A)”를 “등급(B1)”으로 수정(B1)', reason: '필요함(B1, O1)', category: '기타', evidence: ['B1, O1', 'b1(안 제5조)'], confidence: '높음' };
  const r = validate({ data: { need_reply: true, summary: '', departments: [], opinions: [o] } }, { items: [{ id: 'B1' }], ordinances: [{ id: 'O1' }] });
  assert.equal(r.opinions.length, 1);
  assert.equal(r.opinions[0].revision, '“등급(A)”를 “등급(B1)”으로 수정');
  assert.equal(r.opinions[0].reason, '필요함');
});
