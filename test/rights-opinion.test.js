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

test('누구든지 없이 구체적 행위를 막은 금지도 2단, 위원회 중복 설치 같은 행정 내부 규율은 3단(2026. 12. 8.)', () => {
  const o = ord([
    art(4, '자연재해위험개선지구 관리의 일반원칙', '자연재해위험개선지구 안에서는 자연재해의 피해 증가 및 확산을 유발하는 건축 행위 및 토지의 형질변경 등을 할 수 없다.'),
    art(5, '가축사육 및 축사의 관리', '가축의 분뇨를 일반 생활하수구 및 하천으로 무단방류 또는 투기하여서는 아니 된다.'),
    art(6, '위원회의 설치 요건', '시에 설치되어 있는 다른 위원회와 심의사항이 유사하거나 중복되는 위원회를 설치하여서는 아니 된다.'),
  ], '가나시 자연재해위험개선지구 안에서의 행위제한에 관한 조례');
  const items = collect(o);
  for (const w of ['제4조', '제5조']) {
    const x = at(items, w);
    assert.ok(x, w + ' 항목이 잡혀야 한다');
    assert.equal(x.tier, 2, w);
  }
  const c = at(items, '제6조');
  if (c) assert.equal(c.tier, 3, '위원회 중복 설치 금지는 행정 내부 규율');
});

test('옥외행사: 긴급점검 뒤 안전조치 명령은 재난안전법 제66조의12④로 참고, 민간 주최자 신고는 1단, 보조 행사로 좁힌 신고는 2단(2026. 12. 9.)', () => {
  const open = collect(ord([
    art(5, '안전관리계획의 신고', '순간 최대 500명 이상이 참여하는 옥외행사의 주최자는 행사 개최 14일 전까지 안전관리계획을 구청장에게 신고하여야 한다.'),
    art(8, '재난예방 조치', '구청장은 제2항에 따른 긴급안전점검 결과 재난의 위험이 높다고 판단될 경우에는 해당 주최자 또는 관계인에게 안전조치를 명할 수 있다.'),
  ], '가나구 옥외행사 안전관리에 관한 조례'));
  const cmd = at(open, '제8조');
  assert.ok(cmd, '제8조가 잡혀야 한다');
  assert.equal(cmd.tier, 3);
  assert.equal(cmd.basisId, 'disaster-66-12-4');
  const rep = at(open, '제5조');
  assert.ok(rep, '제5조가 잡혀야 한다');
  assert.equal(rep.tier, 1, '민간 옥외행사 주최자 신고 의무 — 법제처 21-0037 불가');
  assert.match(rep.why, /21-0037/);
  const scoped = collect(ord([
    art(5, '안전관리계획의 신고', '다음 각 호의 옥외행사 주최자는 행사 개최 14일 전까지 안전관리계획을 구청장에게 신고하여야 한다. 1. 구가 주최하는 행사 2. 구가 보조금을 지급하는 단체가 주최하는 행사'),
  ], '가나구 옥외행사 안전관리에 관한 조례'));
  const s = at(scoped, '제5조');
  assert.ok(s, '제5조가 잡혀야 한다');
  assert.equal(s.tier, 2);
  assert.match(s.why, /21-0037/);
});

test('애매 26건 판단(2026. 12. 9.): 발주청 공사로 묶은 조례·심의 결과 반영·주의 의무·손괴 배상은 3단, 홍보 계도와 불이익 붙은 것은 그대로', () => {
  // 적용 범위가 발주청 공사 — 공사 정지 명령은 계약 관계 안의 지시
  const works = collect(ord([
    art(3, '적용범위', '이 조례는 가나시 또는 가나시가 설립한 공사ㆍ공단(이하 “발주청”이라 한다)이 발주하는 건설공사에 적용한다.'),
    art(5, '건설공사의 부실측정', '② 시장은 부실측정을 위하여 현장보존이 필요하면 그 건설공사의 정지를 명할 수 있다.'),
  ], '가나시 건설공사 부실 방지에 관한 조례'));
  const w = at(works, '제5조제2항');
  assert.ok(w, '제5조제2항이 잡혀야 한다');
  assert.equal(w.tier, 3);
  assert.match(w.why, /발주/);
  // 민간 공사까지 넣은 적용 범위면 내리지 않는다
  const priv = collect(ord([
    art(3, '적용범위', '이 조례는 시가 발주하는 공사와 시장의 인ㆍ허가를 받아 시행하는 민간 건설공사에 적용한다.'),
    art(5, '공사 정지', '② 시장은 부실시공이 의심되면 그 건설공사의 정지를 명할 수 있다.'),
  ], '가나시 건설공사 부실 방지에 관한 조례'));
  assert.notEqual(at(priv, '제5조제2항')?.tier, 3);
  // 심의 결과 반영, 주의 의무, 손괴 배상
  const misc = collect(ord([
    art(33, '심의 결과의 반영', '② 사업자는 경관위원회의 심의 결과를 사업계획에 반영하여야 한다.'),
    art(4, '소유자 등의 의무', '③ 사유지의 소유자 또는 관리자는 사유지 안에 설치된 급수설비가 파손되지 않도록 주의해야할 의무가 있으며 다만, 이설이 필요할 경우 별도로 시장과 협의하여야 한다.'),
    art(31, '원상회복', '③ 조경시설을 손괴한 자는 이를 원상회복하거나 그 손해를 배상하여야 한다.'),
    art(8, '홍보 및 계도', '공회전 제한장소의 소유자 또는 관리자는 이용자에게 공회전 제한에 대한 홍보 및 계도를 하여야 한다.'),
  ], '가나시 경관 조례'));
  for (const where of ['제33조제2항', '제4조제3항', '제31조제3항']) {
    const x = at(misc, where);
    assert.ok(x, where + ' 항목이 잡혀야 한다');
    assert.equal(x.tier, 3, where);
    assert.match(x.why, /우리 판단/, where);
  }
  const promo = at(misc, '제8조');
  if (promo) assert.notEqual(promo.tier, 3, '홍보·계도 의무는 법제처 18-0015에 따라 내리지 않는다');
});

test('근거 표(2026. 12. 9.): 개식용종식법 제13조 자료 제출·출입 검사, 아동복지법 제26조제3항 학대 예방 교육은 법령 원문으로 3단', () => {
  const dog = collect(ord([
    art(1, '목적', '이 조례는 「개의 식용 목적의 사육ㆍ도살 및 유통 등 종식에 관한 특별법」에 따라 필요한 사항을 규정한다.'),
    art(6, '실태조사', '② 시장은 실태조사를 위하여 농장주등에게 필요한 자료를 제출하게 할 수 있으며, 소속 공무원으로 하여금 해당 시설 등에 출입하여 운영실태를 조사하게 하거나 관계 서류를 검사하게 할 수 있다.'),
  ], '가나시 개의 식용 종식에 관한 조례'));
  const d = at(dog, '제6조제2항');
  assert.ok(d, '제6조제2항이 잡혀야 한다');
  assert.equal(d.tier, 3);
  assert.equal(d.basisId, 'dogmeat-13-1');
  const child = collect(ord([
    art(1, '목적', '이 조례는 「아동복지법」 등 관계법령에 근거하여 어린이ㆍ청소년의 인권이 실현될 수 있도록 하는 것을 목적으로 한다.'),
    art(31, '학대 및 폭력의 금지 등', '② 시설설치관리자는 그 직원에 대하여 학대 및 체벌의 방지에 관한 교육을 실시하여야 한다.'),
  ], '가나시 어린이ㆍ청소년 인권 조례'));
  const c = at(child, '제31조제2항');
  assert.ok(c, '제31조제2항이 잡혀야 한다');
  assert.equal(c.basisId, 'childwelfare-26-3');
});

test('금지한 부분이 “피해를 끼치는 행위”처럼 추상적이면 2단으로 올리지 않고, 전단 뿌리기 금지는 2단(2026. 12. 9.)', () => {
  const o = ord([
    art(3, '도민의 권리와 의무', '도민은 자신의 건강증진을 위하여 도가 설치ㆍ관리하는 건강증진 시설을 이용할 수 있으며, 타인의 건강에 피해를 끼치는 행위를 하여서는 아니 된다.'),
    art(15, '전단의 배부방법', '전단을 직접 나누어주거나 적법하게 설치된 배부시설을 통하여 배부하여야 하며, 공중에 뿌리거나 차량 등의 창문에 끼워 넣거나 차량 내부에 집어넣어서는 아니 된다.'),
  ], '가나도 건강도시 및 옥외광고물 관리 조례');
  const items = collect(o);
  const h = at(items, '제3조');
  if (h) assert.notEqual(h.tier, 2, '건강 피해를 끼치는 행위 금지는 추상적 선언');
  const p = at(items, '제15조');
  if (p) assert.equal(p.tier, 2, '전단 뿌리기·끼워 넣기 금지는 구체적 금지');
});

test('행정 쪽 사람은 참고(staff): 공인 날인·물품 검사원·공청회 주재자·이장 인계(2026. 12. 8.)', () => {
  const o = ord([
    art(9, '공인의 날인', '공인의 날인은 공인 보관자가 결재문서와 대조한 후 날인하여야 한다.'),
    art(30, '검사 또는 검수자의 지정 및 입회', '제28조의 검사를 집행함에 있어서 검사를 받을 물품출납원이 부득이한 사유로 검사를 받을 수 없을 때에는 그 검사원은 소속직원 중에서 지정하여 참관하게 하여야 한다.'),
    art(12, '공청회', '공청회 주재자는 공청회를 공정하게 진행하여야 한다.'),
    art(7, '복무', '이장이 경질되었을 때에는 전임자는 10일 이내에 사무인수인계서를 작성하여 후임자에게 인계하여야 한다.'),
    art(8, '사업자의 책무', '사업자는 도로주행 시 낙하물이 없도록 덮개 등을 철저히 하여야 한다.'),
  ], '가나시 공인 및 물품 관리 등에 관한 조례');
  const items = collect(o);
  for (const w of ['제9조', '제30조', '제12조', '제7조']) {
    const x = at(items, w);
    assert.ok(x, w + ' 줄은 남는다(놓침 금지)');
    assert.equal(x.tier, 3, w + ' 행정 쪽 사람은 참고');
  }
  const biz = at(items, '제8조');
  assert.ok(biz && biz.tier <= 2, '사업자 의무는 그대로(놓침 금지)');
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
