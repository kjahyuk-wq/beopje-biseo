// 페이블 7차 점검에서 재현한 결함(2026. 12. 23.) — 앞 수정의 반례와 시행령ㆍ별표 읽기
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitParts, mandates } from '../src/delegate/mandate.js';
import { decreeArticlesFor } from '../src/delegate/decree.js';
import { citedAnnexes } from '../src/enact/annex-pages.js';
import { checkEnactment } from '../src/enact/check.js';
import { resolveHome } from '../src/home.js';
import { parseAmendment } from '../src/bill/amend-text.js';
import { parseCompareTables } from '../src/bill/compare-table.js';
import { verifyBill } from '../src/bill/verify.js';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { applyEdits } from '../src/ordinance/edits.js';

const errors = (line, old, now) => verifyBill(parseAmendment([line]), parseCompareTables([{ rows: [[['현      행'], ['개   정   안']], [[old], [now]]] }])).issues.filter((x) => x.level === 'error').length;

test('한 지시의 여러 쌍은 한꺼번에 — 차례로 두 번 바꾼 대비표는 틀린 것이다', () => {
  const T = (a, b) => `제5조(임기) 위원의 임기는 ${a}으로 하되, 위원장의 임기는 ${b}으로 한다.`;
  const chain = '제5조 중 “2년”을 “3년”으로, “3년”을 “4년”으로 한다.', swap = '제5조 중 “2년” 및 “3년”을 각각 “3년” 및 “2년”으로 한다.';
  assert.equal(errors(chain, T('2년', '3년'), T('3년', '4년')), 0);
  assert.ok(errors(chain, T('2년', '3년'), T('4년', '4년')) > 0);
  assert.equal(errors(swap, T('2년', '3년'), T('3년', '2년')), 0);
  assert.ok(errors(swap, T('2년', '3년'), T('2년', '2년')) > 0);
});

test('맡긴 사항: 협의 대상ㆍ회의 운영은 낱말 그대로, “종전과 같이”의 주제는 담을 것이 아니다', () => {
  assert.deepEqual(splitParts('위원회의 구성 및 회의 운영 등에 필요한 사항은 조례로 정한다.').heads, [{ head: '위원회', parts: ['구성', '회의 운영'] }]);
  assert.deepEqual(splitParts('위원회의 구성, 심의 절차 및 위원의 임기 등에 필요한 사항은 조례로 정한다.').heads, [{ head: '위원회', parts: ['구성', '심의 절차'] }, { head: '위원', parts: ['임기'] }]);
  assert.deepEqual(splitParts('수수료의 금액 및 그의 감면에 필요한 사항은 조례로 정한다.').parts, ['금액', '감면']);
});

test('각 호가 조건이면 담을 것이 아니고, 각 목의 사항이면 목을 읽는다', () => {
  const parts = (text) => mandates([{ name: '생활시설 관리법', articles: [{ jo: 4, joSub: 0, label: '제4조', title: '시설', text: `제4조(시설) ${text}` }] }], resolveHome('대전광역시')).items.map((x) => x.parts);
  assert.deepEqual(parts('① 시장은 다음 각 호의 어느 하나에 해당하는 경우 조례로 정하는 바에 따라 사용료를 감면할 수 있다.\n1. 국가가 사용하는 경우\n2. 공익 목적의 행사'), [[]]);
  assert.deepEqual(parts('① 시ㆍ도지사는 다음 각 호의 사항을 조례로 정하여야 한다.\n1. 위원회에 관한 다음 각 목의 사항\n가. 구성\n나. 운영\n2. 수수료의 금액'), [['구성', '운영', '금액']]);
  assert.deepEqual(parts('① 다음 각 호의 사항은 대통령령으로 정하는 기준에 따라 해당 지방자치단체의 조례로 정한다.\n1. 위원회의 구성\n2. 수수료의 금액'), [['구성', '금액']]);
});

test('시행령이 가리키는 항 — 이어 적은 항과 “같은 법”', () => {
  const m = (text) => decreeArticlesFor({ name: '고향사랑 기부금에 관한 법률 시행령', articles: [{ label: '제7조', title: '', text }] }, '제11조제5항').map((x) => x.match);
  for (const t of ['법 제11조제1항 및 제5항에 따른', '법 제11조제1항ㆍ제5항에 따른', '법 제11조제4항부터 제6항까지에 따른']) assert.deepEqual(m(t), ['exact'], t);
  assert.deepEqual(m('법 제11조제1항에 따른'), ['otherHang']);
  assert.deepEqual(m('「지방재정법」 제3조 및 같은 법 제11조제5항에 따른'), []);
  assert.deepEqual(m('「고향사랑 기부금에 관한 법률」 제3조 및 같은 법 제11조제5항에 따른'), ['exact']);
});

test('“별표 1부터 별표 3까지”의 사이 별표도 인용한 것이다', () => {
  const c = citedAnnexes(['제9조(기준) 기준은 별표 1부터 별표 3까지와 같다.', '제10조(서식) 서식은 별지 제1호서식부터 별지 제3호서식까지와 같다.']);
  assert.deepEqual([...c.annex.keys()].sort(), ['별표 1', '별표 2', '별표 3']);
  assert.deepEqual([...c.form.keys()].sort(), ['별지 제1호서식', '별지 제2호서식', '별지 제3호서식']);
});

test('제정안 점검: 세입 조의 법률 과징금은 새 과징금의 근거가 아니고, 다른 지역 이름은 우리 기관 이름이 아니다', async () => {
  const run = async (title, arts) => (await checkEnactment({ title, articles: arts.map(([t, text], i) => ({ jo: i + 1, joSub: 0, title: t, text, basis: [] })), addenda: ['이 조례는 공포한 날부터 시행한다.'] }, { laws: [], similar: [], home: '대전광역시' }, { verifyCitations: false })).issues.map((x) => `${x.level} ${x.title}`);
  assert.ok((await run('대전광역시 시험 조례', [['세입', '세입은 다음과 같다.\n1. 「여객자동차 운수사업법」 제88조에 따른 과징금'], ['과징금', '시장은 이 조례를 위반한 자에게 1억원 이하의 과징금을 부과할 수 있다.']])).some((x) => /^error 과징금/.test(x)));
  assert.ok((await run('부산국제영화제 관람 지원 조례', [['목적', '이 조례는 관람 지원을 정한다.']])).some((x) => /제명에 지방자치단체 이름이 없습니다/.test(x)));
});

test('고쳐 쓴 조가 든 “법 제78조의3제1항 각 호 외의 부분 단서 및 제3항”은 다른 법의 항이다', () => {
  const v = verifyBill(parseAmendment(['제9조를 다음과 같이 한다.', '제9조(감면) ① 법 제78조의3제1항 각 호 외의 부분 단서 및 제3항 각 호 외의 부분 단서에 따른다.', '② 시장은 이를 알린다.']), parseCompareTables([]));
  assert.ok(!v.issues.some((x) => /본문이 없는 항/.test(x.title)));
});

test('현행에 같은 조 번호가 둘이면 멈추지 않고 까닭을 말한다', () => {
  const st = structureOrdinance({ name: '시험 조례', articles: [{ jo: 8, joSub: 0, title: '임기', text: '제8조(임기) ① 임기는 2년으로 한다.\n② 연임할 수 있다.' }, { jo: 8, joSub: 0, title: '구성', text: '제8조(구성) ① 위원회를 둔다.\n② 위원은 10명으로 한다.\n③ 위원은 위촉한다.' }] });
  const u = st.byKey.get('8|3') ?? [...st.byKey.values()].find((x) => x.loc?.hang === 3);
  assert.ok(u);
  const L = (hang) => ({ ...u.loc, hang });
  assert.throws(() => applyEdits(st, [
    { type: 'rewrite', level: 'hang', key: 'x', loc: L(3), text: '새 글' },
  ]), /제8조가 둘 있어/);
});
