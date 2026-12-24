// 페이블 점검 둘째(2026. 12. 23.) — 개정문ㆍ대비표 대조, 이어서 고치기의 차례, 의안 글의 자리
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAmendment } from '../src/bill/amend-text.js';
import { parseCompareTables } from '../src/bill/compare-table.js';
import { verifyBill } from '../src/bill/verify.js';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { mergeBase } from '../src/amend-cli.js';
import { billTextPlaces, dropRepeatedInserts, mentionedPlaces } from '../src/ordinance/place-check.js';
import { validateAnnexEdits } from '../src/ordinance/annex.js';

const errs = (lines, rows) => verifyBill(parseAmendment(lines), parseCompareTables([{ rows: [[['현행'], ['개정안']], ...rows] }], { article: true })).issues.filter((x) => x.level === 'error').length;

test('조 전부개정 — 대비표 개정안 글이 개정문 본문과 다르면 오류', () => {
  const lines = ['제7조를 다음과 같이 한다.', '제7조(위원회) ① 시장은 협의회를 둔다.', '② 위원의 임기는 3년으로 한다.'];
  const old = ['제7조(위원회) ① 시장은 위원회를 둔다.', '② 위원의 임기는 2년으로 한다.'];
  assert.equal(errs(lines, [[old, ['제7조(위원회) ① 시장은 협의회를 둔다.', '② 위원의 임기는 3년으로 한다.']]]), 0);
  assert.ok(errs(lines, [[old, ['제7조(위원회) ① 시장은 협의회를 둔다.', '② 위원의 임기는 4년으로 한다.']]]));
  assert.ok(errs(lines, [[old, ['제7조(위원회) ① 시장은 협의회를 둔다.']]]));
  assert.equal(errs(lines, [[old, ['제7조(위원회) ① ----- 협의회를 -----.', '② ---------- 3년-----.']]]), 0);
  assert.ok(errs(lines, [[old, ['제7조(위원회) ① ----- 협의회를 -----.', '② ---------- 4년-----.']]]));
});

test('줄표 대신 말줄임표ㆍ가운뎃점ㆍ띄운 줄표를 쓴 대비표, “(현행 제목 외의 부분과 같음)”', () => {
  const o = '제9조(기간) ① 시장은 신청을 받은 날부터 14일 이내에 결정한다.', L = ['제9조제1항 중 “14일”을 “30일”로 한다.'];
  for (const n of ['………………… 30일 ……………….', '‥‥‥‥‥ 30일 ‥‥‥.', '·········· 30일 ·······.', '- - - - - - 30일 - - - - -.']) {
    assert.equal(errs(L, [[[o], [`제9조(기간) ① ${n}`]]]), 0, n);
    assert.ok(errs(L, [[[o], [`제9조(기간) ① ${n.replace('30', '20')}`]]]), n);
  }
  assert.equal(errs(['제5조의 제목 “(임기)”를 “(임기 등)”으로 한다.'], [[['제5조(임기) 임기는 2년으로 한다.'], ['제5조(임기 등) (현행 제목 외의 부분과 같음)']]]), 0);
});

test('이어서 고치기 — 이은 지시의 새 글에 든 말을 고치는 이번 지시는 앞에 둔다', () => {
  const st = structureOrdinance({ name: '시험 조례', org: '대전광역시', articles: [{ jo: 9, text: '제9조(통지) 위원회는 신청을 받은 날부터 14일 이내에 결과를 통지한다.' }] });
  const R = (find, replace) => ({ type: 'replace', target: '제9조', find, replace });
  const r = mergeBase(st, [], { edits: [R('14일', '21일')] }, { edits: [R('위원회', '심의위원회'), R('21일', '위원회가 정한 날부터 30일')] }, {});
  assert.deepEqual([r.edits.map((e) => e.find), r.rejected], [['위원회', '14일'], []]);
});

test('같은 조 다른 항의 호 목록에 같은 맺음 호가 있어도 앞선 호 신설을 빼지 않는다', () => {
  const ins = (target, text) => ({ type: 'insert', target, text });
  assert.deepEqual(dropRepeatedInserts([ins('제5조제1항제3호', '그 밖에 시장이 필요하다고 인정하는 사업')], [ins('제5조제3항', '③ 위원회는 다음 각 호를 심의한다.\n1. 교류\n2. 그 밖에 시장이 필요하다고 인정하는 사업')]).dropped, []);
});

test('의안 글의 자리 — 상위법 조문은 빼고 “이 조례 제9조”는 본다. 고칠 규정의 조는 요청 자리다', () => {
  const at = (s) => billTextPlaces({ mainPoints: [s] }, new Set(['제4조', '제5조'])).map((x) => x.place);
  assert.deepEqual(at('민원 처리에 관한 법률 제20조 개정사항을 반영함(안 제4조)'), []);
  assert.deepEqual(at('법 제12조 제2항에 따른 기준을 정함(안 제4조)'), []);
  assert.deepEqual(at('이 조례 제9조를 정비함'), ['제9조']);
  assert.deepEqual(mentionedPlaces('「대전광역시 인재개발원 운영 규정」 제5조를 고쳐 줘', { request: true }).map((x) => x.key), ['제5조']);
  assert.deepEqual(mentionedPlaces('「공무원 여비 규정」 제5조가 바뀌어 제7조를 고쳐 줘', { request: true }).map((x) => x.key), ['제7조']);
});

test('비고 위치 — 번호가 이어지는 마지막 비고 호는 표 제목이 아니다', () => {
  const t = [['가', '나'], ['다', '라']];
  const a = [{ label: '별표 1', title: '', header: '', tables: [t, t], paras: ['비고', '1. 시간은 1일로 본다.', '2. 감면은 100분의 50 이내'] }];
  assert.equal(validateAnnexEdits(a, [{ type: 'annex_replace', target: '별표 1', row: '', find: '100분의 50', replace: '100분의 30' }]).ok[0].noteAt, '비고 제2호');
});
