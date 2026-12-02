// 권리 제한 검사 — 법제처 자치법규 의견제시 사례와 대조해 고친 것(2026. 12. 2.)
// 정답지: regulation-review/법제처_의견제시사례/정답지_권리제한.md, 대조표: 정확도측정_2026-11/법제처사례_규칙대조_2026-12-02.md
// 조례 문형은 사례의 질의요지를 지역 이름만 바꿔 쓴다(법제처·AI 조회 없음).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rightsCollector, UNRELATED_DUTY, AFFILIATE_LAW, AFFILIATE_NOT, FACILITY_SANCTION, DECL_NOT_WHO } from '../src/checkup/rights.js';
import { loadRightsBasis } from '../src/checkup/rights-basis.js';
import { ITEMS, ITEM_CASES } from '../src/enact/selfcheck.js';

const art = (jo, title, body) => ({ label: `제${jo}조`, title, text: `제${jo}조(${title}) ${body}` });
const ord = (articles, name) => ({ name, mst: String(name.length * 100 + articles.length), link: `https://example.test/${name.length}`, articles, kind: '조례', addenda: [], annexes: [] });
const meta = (o) => ({ name: o.name, mst: o.mst, link: o.link, department: '', kind: o.kind });
const collect = (o) => { const c = rightsCollector(); c.add(o, meta(o)); const gs = c.groups(new Map()); return gs.flatMap((g) => g.items); };
const at = (items, where) => items.find((x) => x.where === where) ?? items.find((x) => where.startsWith(`${x.where}제`));

test('산하기관: 법률이 정한 예산·회계 감독은 참고, 의회 보고·인사 통보·우선구매는 확인 필요(의견제시 23-0083·25-0085·25-0168)', () => {
  const name = '가나그린에너지 주식회사 설립 및 운영에 관한 조례';
  const ok = ord([art(6, '사업계획', '① 회사는 회계연도마다 사업계획 등을 작성하고, 그에 따른 예산을 회계연도 개시 전까지 편성하여야 한다.')], name);
  assert.equal(at(collect(ok), '제6조제1항').tier, 3);
  const rep = ord([art(9, '결산', '① 회사는 결산서를 작성하여 시의회에 제출하여야 한다.')], name);
  const x = at(collect(rep), '제9조제1항');
  assert.notEqual(x.tier, 3);
  assert.match(x.why, /독립 법인/);
  const buy = ord([art(10, '우선구매', '① 시장은 회사에 대하여 중증장애인생산품을 우선 구매하도록 명할 수 있다.')], name);
  assert.notEqual(at(collect(buy), '제10조제1항').tier, 3);
  assert.ok(AFFILIATE_NOT.test('공사는 직장 내 괴롭힘 발생 사실을 시장에게 통보하여야 한다'));
  assert.ok(AFFILIATE_LAW.test('결산서를 작성하여 시장에게 제출하여야 한다'));
});

test('위탁·보조·계약 관계라도 관계와 무관한 의무는 내리지 않는다(의견제시 26-0043·25-0389·26-0251·20-0122)', () => {
  for (const s of ['수탁기관은 소속 근로자에게 생활임금 이상을 지급하여야 한다', '보조사업자는 지역주민을 우선 채용하여야 한다', '수급인은 지역 업체의 자재를 우선 구매하여야 한다', '수탁기관은 행사에서 1회용품을 사용하여서는 아니 된다'])
    assert.ok(UNRELATED_DUTY.test(s), s);
  // 교부 조건 자체(정산·반환)는 관계 안의 조건이다(11-0006·15-0325)
  assert.ok(!UNRELATED_DUTY.test('보조사업자는 보조사업이 끝나면 실적보고서를 제출하고 집행잔액을 반환하여야 한다'));
  const o = ord([art(8, '수탁기관의 의무', '① 수탁기관은 소속 근로자에게 생활임금 이상을 지급하여야 한다.')], '가나시 사무의 민간위탁에 관한 조례');
  assert.notEqual(at(collect(o), '제8조제1항')?.tier, 3);
});

test('시설 이용 조건이라도 체납·재신청 제한·사용허가 정지는 내리지 않는다(의견제시 16-0103·22-0158·19-0350)', () => {
  assert.ok(FACILITY_SANCTION.test('지방세 체납액이 있는 자에 대하여는 그 사용을 제한할 수 있다'));
  assert.ok(FACILITY_SANCTION.test('사용허가가 취소된 자는 2년간 재신청할 수 없다'));
  assert.ok(FACILITY_SANCTION.test('시장은 사용허가를 정지할 수 있다'));
  const o = ord([art(12, '이용 제한', '① 시장은 지방세를 체납한 자에 대하여는 주차장 이용을 제한할 수 있다.')], '가나시 거주자우선주차장 관리 및 운영 조례');
  assert.notEqual(at(collect(o), '제12조제1항')?.basisKind, 'facility');
});

test('시설 안 행위 제한: 건물형 시설은 참고, 공원·둘레길은 빼고 확인 필요(의견제시 15-0155 / 13-0261)', () => {
  const m = ord([art(6, '관람 제한', '② 시장은 박물관 내에서 다음 각 호의 행위를 제한할 수 있다. 1. 흡연 2. 음식물 반입')], '가나근현대역사관 운영 조례');
  assert.equal(at(collect(m), '제6조제2항').basisKind, 'facility');
  const p = ord([art(12, '이용 제한', '② 시장은 둘레길 안에서 다음 각 호의 행위를 제한할 수 있다. 1. 산악자전거 탑승')], '가나시 둘레길 조성 및 관리 조례');
  assert.notEqual(at(collect(p), '제12조제2항')?.basisKind, 'facility');
});

test('선언·당부: 사업자·소유자에게 쓴 노력·책무는 내리지 않는다(의견제시 17-0094·18-0015)', () => {
  assert.ok(DECL_NOT_WHO.test('대규모점포등의 사업자'));
  assert.ok(!DECL_NOT_WHO.test('시민'));
  const o = ord([art(5, '사업자의 책무', '② 대규모점포등의 사업자는 지역주민 채용 등 지역기여를 위하여 노력하여야 한다.')], '가나시 유통기업 상생발전 조례');
  assert.notEqual(at(collect(o), '제5조제2항')?.basisKind, 'declare');
});

test('불이익 조항이 없어도 누구든지 구체적 행위를 막으면 확인 필요(2단) — 둘레길 금지행위(의견제시 13-0261)', () => {
  const o = ord([art(12, '금지행위', '① 누구든지 둘레길에서 산악자전거를 타거나 야영을 하여서는 아니 된다.')], '가나시 둘레길 조성 및 관리 조례');
  const x = at(collect(o), '제12조제1항');
  assert.ok(x, '항목이 잡혀야 한다');
  assert.equal(x.tier, 2);
});

test('근거 표·자가진단에 단 법제처 사례는 안건번호·id 꼴이 맞다', () => {
  const t = loadRightsBasis();
  assert.ok(t.opinionCheck?.checked);
  const all = [...t.rules.flatMap((r) => r.cases ?? []), ...t.entries.flatMap((e) => e.cases ?? [])];
  assert.ok(all.length >= 25);
  for (const c of all) {
    assert.match(c.no, /^\d{2}-\d{4}$/, c.no);
    assert.match(c.id, /^\d{10}$/, c.id);
    assert.ok(['가능', '불가', '조건부'].includes(c.verdict), c.no);
  }
  // 낮추지 않는 규칙(우리 판단뿐)은 여전히 낮추지 않는다
  for (const id of ['seal', 'applicant', 'service-stop', 'citizen-duty', 'water-stop']) assert.equal(t.rules.find((r) => r.id === id).lower, false, id);
  for (const it of ITEMS) for (const [no, id] of ITEM_CASES[it.no] ?? []) { assert.match(no, /^\d{2}-\d{4}$/); assert.match(id, /^\d{10}$/); }
  assert.equal(Object.keys(ITEM_CASES).length, ITEMS.length);
});
