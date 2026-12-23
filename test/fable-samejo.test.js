// 페이블 검토 — 개정문ㆍ인용ㆍ별표ㆍ서식ㆍMCP (2026. 12. 22.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { maskExternal, internalCites } from '../src/ordinance/xref.js';
import { parseInstruction } from '../src/bill/amend-text.js';
import { locKey } from '../src/bill/location.js';
import { findAll } from '../src/ordinance/edits.js';
import { validateAnnexEdits, buildAnnexAmendment, applyAnnexEdits } from '../src/ordinance/annex.js';
import { validateForms } from '../src/ordinance/forms.js';
import { tocMatrix, coreTerms } from '../src/enact/reference.js';
import { impactOf } from '../src/mcp/impact.js';
import { shapeWatch } from '../src/law-watch.js';

const AT = { jo: 10, joSub: 0, hang: 3, ho: 0, hoSub: 0, mok: 0 };
const EXT = /(?:「[^」]+」|(?<![가-힣])(?:법|영))\s*제\s*\d+\s*조(?:제\d+항)?/;
const cites = (t) => internalCites(maskExternal(t, EXT), AT).map((c) => locKey(c.loc));

test('“같은 조ㆍ항”은 바로 앞에 적은 조를 가리키고, 바깥 법령 뒤의 것은 우리 조가 아니다', () => {
  assert.deepEqual(cites('시장은 제7조에 따라 신청을 받은 경우 같은 조 제2항에 따른 서류를 확인한다.'), ['제7조', '제7조제2항']);
  assert.deepEqual(cites('제5조제2항에 따른 신청 중 같은 항 제1호에 해당하는 경우'), ['제5조제2항', '제5조제2항제1호']);
  assert.deepEqual(cites('「지방자치법」 제13조에 따른 사무 중 같은 조 제2항제1호의 사무'), []);
  assert.deepEqual(cites('법 제13조에 따른 사무 중 같은 조 제2항의 사무와 같은 항 제3호'), []);
  assert.deepEqual(cites('영 제29조제1항 중 “가”, 같은 조 제2항 중 “나” 및 같은 조 제4항 중 “다”'), []);
  assert.deepEqual(cites('제3조의 119시민수상구조대'), ['제3조']);
});

test('범위 삭제는 사이의 가지번호를 알 수 있게 양 끝을 남기고, “제목 외의 부분 본문 및 …”도 읽는다', () => {
  const del = parseInstruction('제5조의2부터 제7조까지를 각각 삭제한다.').ops;
  assert.deepEqual(del.map((o) => locKey(o.loc)), ['제5조의2', '제6조', '제7조']);
  assert.deepEqual(del[0].ranges[0].map(locKey), ['제5조의2', '제7조']);
  const rep = parseInstruction('제5조 제목 외의 부분 본문 및 제6조제2항 중 “가”를 각각 “나”로 한다.').ops;
  assert.deepEqual(rep.map((o) => [o.type, locKey(o.loc)]), [['replace', '제5조'], ['replace', '제6조제2항']]);
});

test('조사까지 넣은 find가 다음 낱말의 첫 글자를 먹지 않는다', () => {
  assert.equal(findAll('위원회 의결을 거친다', '위원회의').length, 0);
  assert.equal(findAll('협의회 가입을 권한다', '협의회가').length, 0);
  assert.equal(findAll('위원회의 의결을 거친다', '위원회의').length, 1);
});

test('별표에 띄어쓰기가 다른 꼴이 섞이면 적힌 꼴마다 따로 인용한다', () => {
  const annexes = [{ label: '별표 1', title: '사용료', header: '', paras: [], tables: [[['구분', '기 간'], ['대강당', '기간 1일'], ['소강당', '기간 2일']]] }];
  const { ok, errors } = validateAnnexEdits(annexes, [{ type: 'annex_replace', target: '별표 1', find: '기간', replace: '사용일수' }]);
  assert.deepEqual(errors, []);
  assert.deepEqual(buildAnnexAmendment(applyAnnexEdits(annexes, ok)), ['별표 1 중 “기 간”을 “사용일수”로 하고, 같은 표 중 “기간”을 각각 “사용일수”로 한다.']);
});

test('번호 없는 별지 서식은 현행에 하나일 때 고칠 수 있다', () => {
  const e = [{ type: 'form_replace', target: '별지 서식', find: '가', replace: '나' }];
  assert.equal(validateForms(e, { labels: [{ label: '별지 서식', title: '' }] }).ok.length, 1);
  assert.equal(validateForms(e, { labels: [{ label: '별지 제1호서식', title: '' }] }).ok.length, 0);
});

test('조문 구성 비교표는 한 조례의 조를 빠뜨리지 않고, 핵심어는 “회의”ㆍ“합의”를 자르지 않는다', () => {
  const rows = tocMatrix([{ id: 'A', toc: [{ label: '제5조', title: '위원회의 구성' }, { label: '제6조', title: '위원회의 구성 및 운영' }] }]);
  assert.deepEqual(rows.flatMap((r) => Object.values(r.cells)).sort(), ['제5조', '제6조']);
  assert.deepEqual(coreTerms('주민 합의 회의 조례 시행규칙', { org: '대전광역시' }), ['주민', '합의', '회의']);
});

test('법령 영향: 한 문장에 든 같은 법의 두 조와 시행령 인용을 모두 보인다', () => {
  const ord = { link: 'x', name: '가 조례' }, article = { label: '제15조', title: '' }, context = '법 제44조의2제4항 및 제44조의3제2항';
  const loc = (jo, joSub, hang) => ({ jo, joSub, hang, ho: 0, hoSub: 0, mok: 0 });
  const idx = new Map([
    ['가법', [{ ord, c: { article, context, locs: [loc(44, 3, 2)] } }, { ord, c: { article, context, locs: [loc(44, 2, 4)] } }]],
    ['가법시행령', [{ ord, c: { article, context, locs: [loc(3, 0, 1)] } }]],
  ]);
  const [g] = impactOf(idx, ['가법'], null);
  assert.deepEqual(g.cites.map((c) => [c.kind, c.where]), [['', ['제44조의3제2항', '제44조의2제4항']], ['시행령', ['제3조제1항']]]);
});

test('알림판은 확인하지 못한 것을 버리지 않는다', () => {
  const w = shapeWatch({ 법령: [], 나머지: [{ 법령: '가법', 시행일: '2026. 12. 1.', 바뀐_조_대조: '대조 못 함 — 받지 못함' }, { 법령: '나법', 시행일: '2026. 12. 1.', 바뀐_조_대조: '바뀐 조를 직접 인용한 곳 없음' }], 확인하지_못한_것: { 조례_위임을_보지_못한_새_법: { 건수: 2, 이름: ['다법', '라법'] } } }, { org: '대전광역시', day: '2026-12-22' });
  assert.deepEqual(w.unchecked, [{ what: '조례에 맡긴 것이 있는지 보지 못한 새 법', count: 2, names: ['다법', '라법'] }]);
  assert.deepEqual(w.rest.map((x) => x.undone), [true, false]);
});
