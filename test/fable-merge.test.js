// 페이블 점검(2026. 12. 23.) — 별표 합계ㆍ합친 칸, 이어서 고치기, 서식 넓히기, 요청한 자리
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAnnexEdits, applyAnnexEdits } from '../src/ordinance/annex.js';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { mergeBase, addMissedForms } from '../src/amend-cli.js';
import { placeDeviations, mentionedPlaces } from '../src/ordinance/place-check.js';
import { checkProcedure } from '../src/admin.js';

const text = (rows) => rows.map((r) => r.join(' | ')).join('\n');
const annex = (tables, paras = []) => [{ label: '별표 2', title: '정원표', header: '', tables, paras }];
const rewrite = (t, rows) => { const a = annex([t]), v = validateAnnexEdits(a, [{ type: 'annex_rewrite', target: '별표 2', text: text(rows) }]); assert.deepEqual(v.errors, []); return applyAnnexEdits(a, v.ok)[0]; };
const H = ['직급', '직렬', '총계', '본청', '사업소'];
const T = [H, ['총계', '', '9', '6', '3'], ['6급', '소계', '9', '6', '3'], ['', '행정', '5', '4', '1'], ['', '기계', '2', '1', '1'], ['', '전기', '2', '1', '1']];

test('별표 합계 — 묶음 사이로 행을 옮기고 소계를 맞게 고친 표에 경고하지 않는다', () => {
  const t = [H, ['총계', '', '14', '9', '5'], ['6급', '소계', '9', '6', '3'], ['', '행정', '5', '4', '1'], ['', '기계', '4', '2', '2'], ['7급', '소계', '5', '3', '2'], ['', '행정', '3', '2', '1'], ['', '전기', '2', '1', '1']];
  assert.equal(rewrite(t, [H, t[1], ['6급', '소계', '11', '7', '4'], t[3], t[4], t[7], ['7급', '소계', '3', '2', '1'], t[6]]).sums, undefined);
});

test('별표 합계 — 새 소계가 총계에 빠졌거나 총계 열이 틀리면 알리고, 까닭인 행을 가리킨다', () => {
  assert.match(rewrite(T, [...T, ['7급', '소계', '2', '1', '1'], ['', '행정', '2', '1', '1']]).sums.join(), /7급소계란이 위 합계/);
  assert.match(rewrite(T, [H, ['총계', '', '12', '7', '4'], ['6급', '소계', '12', '7', '4'], ...T.slice(3), ['', '시설', '3', '1', '1']]).sums.join(), /시설란 총계가 나머지 칸 합/);
  assert.deepEqual(rewrite(T, T.slice(0, 5)).sums, ['소계란 합계가 아래 행 합과 맞지 않습니다']);
  assert.equal(rewrite(T, [H, ['총계', '', '10', '7', '3'], ['6급', '소계', '10', '7', '3'], ...T.slice(3), ['', '시설', '1', '1', '-']]).sums, undefined);
  assert.equal(rewrite(T, [H, ['총계', '', '11', '7', '4'], ...T.slice(2), ['7급', '소계', '2', '1', '1'], ['', '행정', '2', '1', '1']]).sums, undefined);
});

test('세로로 합친 칸 — 앞 묶음 끝 행을 빼고 다음 묶음 맨 앞에 행을 넣어도 묶음 이름이 세 행을 덮는다', () => {
  const rows = [['구분', '시설', '단위', '요금'], ['체육시설', '축구장', '1회', '100'], ['', '야구장', '1회', '200'], ['문화시설', '공연장', '1회', '300'], ['', '전시실', '1회', '400']];
  const t = rows.map((r) => [...r]);
  t.cont = rows.map((r) => r.map(() => false));
  t.layout = { cols: 4, cells: rows.map((r, i) => r.flatMap((_, c) => (c ? [{ c, cs: 1, rs: 1 }] : i === 0 ? [{ c, cs: 1, rs: 1 }] : i % 2 ? [{ c, cs: 1, rs: 2 }] : []))) };
  const o = rewrite(t, [rows[0], rows[1], ['문화시설', '회의실', '1회', '250'], ['', '공연장', '1회', '300'], ['', '전시실', '1회', '400']]);
  assert.equal(o.rewrite.layout.cells[2].find((x) => x.c === 0).rs, 3);
});

test('비고 위치 — 다음 표의 제목은 비고가 아니고, 호가 셋이면 “제1호, 제2호 및 제3호”', () => {
  const t = [['가', '나'], ['다', '라']];
  const at = (tables, paras, find) => validateAnnexEdits(annex(tables, paras), [{ type: 'annex_replace', target: '별표 2', row: '', find, replace: '새말' }]).ok[0].noteAt;
  const paras = ['1. 연구직 공무원', '비고 : 1. 연구관 자격증은 연구사 자격증으로 본다.', '2. 지도직 공무원', '비고 : 1. 지도관 자격증은 지도사 자격증으로 본다.'];
  assert.equal(at([t, t], paras, '지도직'), '');
  assert.match(at([t, t], paras, '연구관'), /^비고/);
  assert.equal(at([t], ['비고', '1. 시장은 정한다.', '2. 시장은 알린다.', '3. 시장은 고친다.'], '시장'), '비고 제1호, 제2호 및 제3호');
});

const st = (...a) => structureOrdinance({ name: '대전광역시 시험 조례', org: '대전광역시', articles: a.map(([jo, t]) => ({ jo, text: t })) });
const R = (target, find, replace) => ({ type: 'replace', target, find, replace });
const merge = (s, base, edits) => { const r = mergeBase(s, [], { edits: base }, { edits }, {}); return { edits: r.edits.map((e) => (e.find ? `${e.find}→${e.replace}` : `${e.type} ${e.target}`)), rejected: r.rejected.map((e) => e.message), failed: r.failed }; };

test('이어서 고치기 — 이은 지시는 앞선 지시의 차례에 두고, 여러 앞선 지시에 든 말은 모두 잇는다', () => {
  assert.deepEqual(merge(st([9, '제9조(통지) 시장은 신청을 받은 날부터 14일 이내에 결정하고 그 결과를 통지한다.']), [R('제9조', '14일', '21일'), R('제9조', '통지한다', '결정한 날부터 14일 이내에 통지한다')], [R('제9조', '21일', '30일')]),
    { edits: ['14일→30일', '통지한다→결정한 날부터 14일 이내에 통지한다'], rejected: [], failed: false });
  assert.deepEqual(merge(st([4, '제4조(구성) 위원회는 위원장과 간사를 둔다.']), [R('제4조', '위원장', '위원장 및 부위원장'), R('제4조', '간사', '부위원장이 지명하는 간사')], [R('제4조', '부위원장', '부의장')]).edits, ['위원장→위원장 및 부의장', '간사→부의장이 지명하는 간사']);
});

test('이어서 고치기 — 도로 물리면 거부가 아니고, 조ㆍ항을 다시 쓰거나 지우면 딸린 앞선 지시는 빠진다', () => {
  assert.deepEqual(merge(st([5, '제5조(임기) 위원의 임기는 2년으로 한다.']), [R('제5조', '2년', '3년')], [R('제5조', '3년', '2년')]), { edits: [], rejected: [], failed: false });
  // 현행에 원래 있던 같은 말은 이번 지시로 고친다
  assert.deepEqual(merge(st([5, '제5조(임기) 위원장의 임기는 2년, 위원의 임기는 3년으로 한다.']), [R('제5조', '위원장의', '3년 임기인 위원장의')], [R('제5조', '3년 임기인 위원장의', '위원장의')]).edits, []);
  assert.deepEqual(merge(st([5, '제5조(임기) 간사의 임기는 2년, 위원의 임기는 3년으로 한다.']), [R('제5조', '2년', '3년')], [R('제5조', '3년', '2년')]).edits, ['3년→2년']);
  const s = st([4, '제4조(지원) ① 시장은 다음 각 호를 지원한다.\n1. 교육비\n2. 연구비\n② 시장은 따로 정한다.'], [5, '제5조(임기) 임기는 2년으로 한다.']);
  assert.deepEqual(merge(s, [R('제4조제1항제1호', '교육비', '교육훈련비')], [{ type: 'rewrite', target: '제4조제1항', text: '① 시장은 교육훈련비를 지원할 수 있다.' }]), { edits: ['rewrite 제4조제1항'], rejected: [], failed: false });
  assert.deepEqual(merge(s, [{ type: 'insert', target: '제5조제2항', text: '위원은 연임할 수 있다.' }], [{ type: 'delete', target: '제5조' }]), { edits: ['delete 제5조'], rejected: [], failed: false });
});

test('빠뜨린 서식 더하기 — “114일”ㆍ이미 고친 글은 고치지 않고, 섞여 있으면 알리기만 한다', () => {
  const add = (forms, find, replace) => { const d = { edits: [{ type: 'form_replace', target: '별지 제1호서식', find, replace, where: '' }], warnings: [] }; return [addMissedForms(st([1, '제1조(목적) 목적이다.']), [], d, { forms: new Map(Object.entries(forms)), pool: '', unread: [], files: 1 }).map((e) => e.target), d.warnings.join()]; };
  assert.deepEqual(add({ '별지 제1호서식': '14일 이내', '별지 제2호서식': '총 114일 과정' }, '14일', '30일'), [[], '']);
  assert.deepEqual(add({ '별지 제1호서식': '결재 과장', '별지 제2호서식': '결재 교육운영과장' }, '과장', '교육운영과장'), [[], '']);
  const m = add({ '별지 제1호서식': '14일 이내', '별지 제2호서식': '총 114일 과정, 14일 이내' }, '14일', '30일');
  assert.deepEqual(m[0], []); assert.match(m[1], /직접 확인하세요/);
  assert.deepEqual(add({ '별지 제1호서식': '14일 이내', '별지 제2호서식': '통지일부터 14일 이내' }, '14일', '30일')[0], ['별지 제2호서식']);
});

test('요청한 자리 — 상위법 조문은 빼고, “제3조 및 제7조의”는 두 곳 다 본다', () => {
  const keys = (t) => mentionedPlaces(t, { request: true }).map((x) => x.key);
  assert.deepEqual(keys('「지방자치법」 제28조가 개정되어 제5조의 위원 수를 고쳐 줘'), ['제5조']);
  assert.deepEqual(keys('법 제12조제3항 및 제13조가 바뀌었으니 조례 제4조도 고쳐 줘'), ['제4조']);
  assert.deepEqual(keys('제3조 및 제7조의 위원회를 협의회로 바꿔 줘'), ['제3조', '제7조']);
  assert.deepEqual(keys('제9조 및 제11조에 따라를 지워 줘'), []);
  assert.deepEqual(keys('운영방법 제3조를 고쳐 줘'), ['제3조']);
  assert.deepEqual(placeDeviations('제3조 및 제7조의 위원회를 협의회로 바꿔 줘', [R('제7조', 'a', 'b')]).map((x) => x.asked), ['제3조']);
});

test('절차 저장 — 빈 단계ㆍ빈 일정 줄이 와도 안내로 답한다', () => {
  assert.match(checkProcedure({ stages: [null], schedule: { rows: [null] } }, '대전광역시').errors.join(), /1단계: 제목이 비었습니다/);
});
