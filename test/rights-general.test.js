// 권리 제한 검사 — 전국 공통으로 다듬은 갈래(2026. 12. 2. 서울·수원·경산 재점검). 대상(누구에게)·출처(법이 직접 정함)·성격(시설 이용)을 따로 판단한다.
// 가짜 조례·가짜 법령으로만 확인한다(법제처·AI 조회 없음). 사례 번호(S1-25, G3-07 …)는 regulation-review/정확도측정_2026-11/권리제한_재점검_2026-12-02.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rightsCollector, directOrder, groundFits, groundWords, generalFineBasis, fineProcedure } from '../src/checkup/rights.js';
import { ordNatureOf, rightsContextOf, recipientsOf, explicitRecipients, relationOf, wordRelation, limitedActs, facilityNature } from '../src/checkup/rights-context.js';
import { checkupItems } from '../src/report/checkup-items.js';
import { rightsBucket } from '../src/checkup/bucket.js';

const art = (jo, title, body) => ({ label: `제${jo}조`, title, text: `제${jo}조(${title}) ${body}` });
const ord = (articles, name = '가나시 시험 조례') => ({ name, mst: String(name.length * 100 + articles.length), link: `https://example.test/${name.length}`, articles, kind: '조례', addenda: [], annexes: [] });
const meta = (o) => ({ name: o.name, mst: o.mst, link: o.link, department: '', kind: o.kind });
const lawMap = (...laws) => new Map(laws.map((l) => [l.name.replace(/\s+/g, ''), { law: l }]));
const collect = (o, laws = new Map()) => { const c = rightsCollector(); c.add(o, meta(o)); return c.groups(laws)[0]?.items ?? []; };
const at = (items, where) => items.find((x) => x.where === where);
const purpose = (law) => art(1, '목적', `이 조례는 「${law}」에 따라 필요한 사항을 정함을 목적으로 한다.`);
const tk = (x) => [x.tier, x.basisKind];

// ── 조례의 성격 ──
test('조례 이름으로 본 성격: 세운 조례·시설 조례·위탁 조례·조례가 아닌 규정', () => {
  assert.deepEqual(ordNatureOf('가나시 도시공사 설립 및 운영 조례').entity, ['법인', '공사']);
  assert.deepEqual(ordNatureOf('재단법인 가나문화재단 설립ㆍ운영 조례').entity, ['법인', '재단']);
  assert.equal(ordNatureOf('가나시 건설공사 품질관리 조례').entity, null, '건설공사는 기관이 아니다');
  assert.equal(ordNatureOf('가나시 유용미생물 배양실 관리ㆍ운영에 관한 조례').facility, '배양실');
  assert.equal(ordNatureOf('가나시립도서관 설치ㆍ운영 및 독서문화진흥 조례').facility, '가나시립도서관');
  assert.equal(ordNatureOf('가나시 공공한옥 관리ㆍ운영 조례').facility, '공공한옥', '공공·시립으로 시작하면 끝말이 무엇이든');
  assert.equal(ordNatureOf('가나시 공중화장실 설치 및 관리 조례').facility, null, '이름에 운영이 없으면 시설 조례로 보지 않는다(민간 화장실도 다룬다)');
  assert.equal(ordNatureOf('가나시 의류수거함 설치 및 운영관리 조례').facility, null, '수거함은 건물·터가 아니다');
  assert.equal(ordNatureOf('가나시 위원회 설치 및 운영 조례').facility, null);
  assert.equal(ordNatureOf('가나시 수질개선시설의 위탁ㆍ운영에 관한 조례').entrust, true);
  assert.equal(ordNatureOf('가나시 국외훈련 운영규정').notOrdinance, true);
  assert.equal(ordNatureOf('가나시 시험 조례').notOrdinance, false);
});

test('누구에게: “○○에게·에 대하여”, “○○의 장에게”, 조건절의 주어 — 사람·기관을 가리키는 말만', () => {
  assert.deepEqual(explicitRecipients('시장은 수탁자에 대하여 필요한 사항을 보고하게 하거나, 관계 공무원에게 점검하게 할 수 있다'), ['수탁자']);
  assert.deepEqual(explicitRecipients('구청장은 평가대상업체의 장에게 그 시정을 명령할 수 있다'), ['평가대상업체']);
  assert.deepEqual(explicitRecipients('시장은 평가결과에 대하여 조치를 할 수 있다'), [], '평가결과는 상대가 아니다');
  assert.deepEqual(recipientsOf('시장은 재단이 업무를 게을리 하거나 부당하게 처리하는 경우 이의 시정을 명령할 수 있다'), ['재단']);
  assert.deepEqual(recipientsOf('시장은 평가결과에 따라 시정이 필요한 경우에는 그 시정을 명령할 수 있다'), []);
  assert.equal(relationOf('임차인').rel, 'contract');
  assert.equal(relationOf('도로점용허가를 받아 판매대를 사용ㆍ수익하는 사람').rel, 'occupy');
  assert.equal(relationOf('설치 승인을 받은 관리자'), null, '시설 설치 승인은 시와 맺은 관계가 아니다(의류수거함 조례 애매 사례)');
  assert.deepEqual(limitedActs('시장은 도서관 출입을 거부하거나 퇴관을 명할 수 있다'), ['출입', '퇴관']);
  assert.equal(facilityNature('시장은 관리자에게 의류수거함을 철거하도록 명할 수 있다', { nature: {} }), null, '“의류수거함”은 수거가 아니다');
});

// ── 원인 1: 대상 ──
test('대상 ① 산하기관: 공사·재단을 세운 조례의 예산 시정명령·검사·승인은 참고(S1-04·07·08, W1-01·14·23, G1-03)', () => {
  const body = [
    art(1, '목적', '이 조례는 「지방공기업법」에 따라 가나도시공사를 설립하고 그 운영에 필요한 사항을 정함을 목적으로 한다.'),
    art(25, '사업계획 및 예산', '① 공사는 매 사업연도의 사업계획 및 예산을 편성하여 시장에게 보고하여야 한다. ② 시장은 보고된 예산이 법령에 위반되거나 현저하게 부당하다고 인정되는 경우에는 그 시정을 명할 수 있다.'),
    art(36, '보고 및 검사 등', '시장은 공사의 업무ㆍ회계 및 재산에 관한 사항을 검사할 수 있으며 필요한 경우에는 자료의 제출 및 보고를 명할 수 있다.'),
  ];
  const items = collect(ord(body, '가나시 도시공사 설립 및 운영 조례'));
  for (const w of ['제25조제2항', '제36조']) {
    assert.deepEqual(tk(at(items, w)), [3, 'staff'], w);
    assert.equal(at(items, w).why, '시가 세운 기관(산하기관)을 감독하는 조항으로 보입니다.');
    assert.match(at(items, w).ground, /^「가나시 도시공사 설립 및 운영 조례」는 공사를 세우고 운영하는 조례입니다\./);
  }
  // 재단법인 조례의 “법인은 … 시장의 승인을 받아야 한다”
  const f = collect(ord([art(14, '사업계획서 등의 제출', '법인은 매 사업연도의 사업계획서 및 예산서를 작성하여 시장의 승인을 받아야 한다.')], '재단법인 가나문화회관 설립ㆍ운영 조례'));
  assert.deepEqual(tk(f[0]), [3, 'staff']);
  // 세운 조례가 아니면 같은 문장은 그대로 1단(주민·사업자에게 하는 명령일 수 있다)
  const plain = collect(ord([art(9, '시정명령', '시장은 보고된 계획이 법령에 위반되거나 현저하게 부당하다고 인정되는 경우에는 그 시정을 명할 수 있다.')], '가나시 옥외행사 안전관리 조례'));
  assert.equal(plain[0].tier, 1);
  // 세운 조례가 아니어도 받는 쪽이 재단·진흥원이면 산하기관(12. 1. 표본 WR15·SR10)
  const mice = collect(ord([art(45, '보고 및 검사 등', '시장은 재단의 업무ㆍ회계 및 재산에 관한 사항을 검사할 수 있으며, 필요자료의 제출 및 보고를 명할 수 있다.')], '가나시 마이스산업 진흥 조례'));
  assert.deepEqual(tk(mice[0]), [3, 'staff']);
  // ‘공사’는 건설공사일 수 있다 — 공사 정지 명령은 그대로 1단(서구 부실공사 방지 조례 애매 사례)
  const work = collect(ord([art(9, '부실공사 측정', '구청장은 부실공사 측정을 위하여 현장보존이 필요하면 부실공사의 내용이 밝혀질 때까지 그 공사의 정지를 명할 수 있다.')], '가나시 부실공사 방지 조례'));
  assert.equal(work[0].tier, 1);
});

test('대상 ② 수탁자: 명령 대상이 문장에 없으면 같은 조가 누구에게 하는 말인지 본다(W1-02·10, G1-04·06·09)', () => {
  const o = ord([
    art(8, '운영의 위탁', '시장은 센터를 효율적으로 운영하기 위하여 필요한 경우 법인ㆍ단체에 운영을 위탁할 수 있다.'),
    art(9, '지도ㆍ감독', '① 시장은 수탁자에 대하여 위탁업무의 처리와 관련하여 필요한 사항을 보고하게 하거나, 관계 공무원이 서류ㆍ시설 등을 점검하게 할 수 있다. ② 시장은 점검결과 사무처리가 위법 또는 부당하거나 센터 운영과 관련된 민원이 있는 경우에는 시정 등 필요한 조치를 명할 수 있다.'),
  ], '가나시 진로체험지원센터 설치 및 운영에 관한 조례');
  const x = at(collect(o), '제9조제2항');
  assert.deepEqual(tk(x), [3, 'selfRel']);
  assert.equal(x.why, '시의 사무·시설을 위탁받거나 대행하는 쪽에게 한 말로 보입니다.');
  assert.match(x.ground, /같은 조\(제9조\)가 “수탁자”에게 하는 말입니다/);
  // 같은 조에 주민 쪽 상대가 함께 있으면 내리지 않는다
  const mixed = ord([art(9, '지도ㆍ감독', '① 시장은 수탁자와 이용자에게 필요한 사항을 보고하게 할 수 있다. ② 시장은 점검결과 위법 또는 부당한 사항이 있는 경우에는 시정 등 필요한 조치를 명할 수 있다.')], '가나시 시험 조례');
  assert.equal(at(collect(mixed), '제9조제2항').tier, 1);
  // 대행업체 평가 조례 — “평가대상업체의 장에게 시정을 명령”(서구 D371, 수원·경산 같은 꼴)
  const agent = collect(ord([art(12, '평가결과에 따른 조치', '① 구청장은 평가결과에 대하여 등급에 따라 조치를 할 수 있다. ② 구청장은 평가결과에서 시정을 요하는 사항이 있다고 인정되는 때에는 평가대상업체의 장에게 그 시정을 명령할 수 있다.')], '가나시 생활폐기물 수집ㆍ운반 대행업체 평가 조례'));
  assert.deepEqual(tk(at(agent, '제12조제2항')), [3, 'selfRel']);
});

test('대상 ③ 정의 조항: 임차인·점용자·운영자가 시와 계약·점용허가를 맺은 쪽으로 정의돼 있으면 참고(W1-04·08, S1-13, W2-01)', () => {
  const mall = ord([
    art(2, '정의', '이 조례에서 사용하는 용어의 뜻은 다음과 같다. 1. “관리인”이란 시장 또는 시장이 지하도상가의 관리를 위탁한 자를 말한다. 2. “임차인”이란 시장 또는 관리인과 점포임대차계약을 체결하고 상가 내 점포에서 영업행위를 하는 자를 말한다.'),
    art(8, '임차권의 양도', '점포를 운영할 수 없어 권리나 의무를 양도하고자 하는 자는 사전에 관련 증명서류를 첨부하여 관리인의 승인을 받아야 한다.'),
    art(9, '관리인 등의 의무', '관리인이 지하도상가 안전관리를 위하여 대수선 또는 점포를 재배치하는 경우 임차인에게 퇴거를 명할 수 있으며 임차인은 그 통보를 받은 날부터 30일 이내에 점포를 비워야 한다.'),
  ], '가나시 지하도상가 관리 운영 조례');
  const items = collect(mall);
  assert.deepEqual(tk(at(items, '제9조')), [3, 'selfRel']);
  assert.match(at(items, '제9조').ground, /정의 조항에서 “임차인”의 뜻은 “시장 또는 관리인과 점포임대차계약을 체결하고/);
  assert.deepEqual(tk(at(items, '제8조')), [3, 'selfRel'], '조 제목이 임차권');
  const duct = ord([
    art(2, '정의', '이 조례에서 “공동구점용자”란 공동구에 전선로, 수도관 등의 시설을 설치하여 공동구를 점용하는 자를 말한다.'),
    art(22, '공사의 사전 승인', '공동구점용자는 시설의 설치 또는 보수 공사를 하고자 할 경우에는 미리 시장의 승인을 받아야 한다.'),
  ], '가나시 도로 등 주요시설물 관리에 관한 조례');
  assert.deepEqual(tk(collect(duct)[0]), [3, 'selfRel']);
  assert.equal(collect(duct)[0].why, '공공시설의 점용·사용 허가를 받은 쪽에게 한 말로 보입니다.');
  // 정의가 주민 쪽(소유 또는 관리하는 자)이면 묶지 않는다 — 수원 재난 예보·경보시설 조례 제5조제2항(애매)은 2단에 남는다
  const alarm = ord([
    art(2, '정의', '이 조례에서 “관리주체”란 시에 위치한 다음 각 목의 시설을 소유 또는 관리하는 자를 말한다.'),
    art(5, '시설의 운영 및 관리', '관리주체는 유사시 재난 예보ㆍ경보시설이 원활하게 작동할 수 있도록 유지ㆍ관리하여야 한다.'),
  ], '가나시 재난 예보ㆍ경보시설 설치 및 운영에 관한 조례');
  assert.deepEqual(tk(collect(alarm)[0]), [2, undefined]);
});

test('대상 ④ 보조·지원: 같은 조의 “보조금을 교부받은 추진주체”, 지원받는 사업의 결과 보고(W1-15, W2-03, W3-11, G3-14)', () => {
  const town = ord([
    art(27, '사업비 등의 집행', '① 보조금을 교부받은 추진주체는 그 교부받은 보조금에 대하여 별도의 계좌를 개설하여야 한다. ② 추진주체는 사정의 변경으로 사업을 중단 또는 폐지하려면 미리 시장의 승인을 받아야 한다.'),
    art(29, '사업 수행상황 점검', '추진주체는 시장이 정하는 바에 따라 사업의 수행 상황을 시장에게 보고하여야 한다.'),
    art(30, '안전수칙', '추진주체는 행사를 열 때 안전요원을 배치하여야 한다.'),
  ], '가나시 마을만들기 조례');
  const items = collect(town);
  assert.deepEqual(tk(at(items, '제27조제2항')), [3, 'selfRel']);
  assert.equal(at(items, '제27조제2항').why, '시의 보조·지원을 받는 쪽에게 한 말로 보입니다.');
  assert.deepEqual(tk(at(items, '제29조')), [3, 'selfRel'], '다른 조라도 지원받는 그 사업을 두고 한 말');
  assert.equal(at(items, '제30조').tier, 2, '지원 사업과 상관없는 의무는 남긴다');
  const guild = ord([
    art(12, '사업에 대한 지원', '시장은 예산의 범위에서 자율상권조합의 다음 각 호 사업비를 지원할 수 있다.'),
    art(14, '사업결과 보고', '자율상권조합은 사업기간 중 매년도 사업결과보고서를 시장에게 제출해야 한다.'),
  ], '가나시 지역상권 상생 및 활성화에 관한 조례');
  assert.deepEqual(tk(at(collect(guild), '제14조')), [3, 'selfRel']);
});

test('대상 — 놓침 막기: 관계가 조건절에만 나오거나 승인만 받은 쪽은 내리지 않는다(S1-02, W1-16, W2-09)', () => {
  // 서울 승차구매점 조례 제5조제2항(애매) — “점용 허가를 신청하는 경우”는 대상의 관계가 아니다
  const drive = collect(ord([art(5, '안전확보', '시장은 승차구매점이 보도의 도로 점용 허가를 신청하는 경우 다음 각 호의 안전조치를 실시하도록 명할 수 있다.')], '가나시 승차구매점 교통안전 관리 조례'));
  assert.equal(drive[0].tier, 1);
  // 수원 의류수거함 조례 제8조제1항(애매) — 설치 승인을 받은 관리자에게 철거 명령
  const box = collect(ord([
    art(2, '정의', '이 조례에서 “관리자”란 의류수거함 설치 승인을 받아 의류수거함을 설치ㆍ관리하는 자를 말한다.'),
    art(8, '강제철거 등', '시장은 다음 각 호의 하나에 해당하는 경우 관리자에게 의류수거함을 철거하도록 명할 수 있으며, 관리자는 즉시 철거 또는 이전 조치를 하여야 한다.'),
  ], '가나시 의류수거함 설치 및 운영관리 조례'));
  assert.equal(at(box, '제8조').tier, 1);
  // 수원 교통약자 조례 제10조제2항(애매) — 지원받는 사업자라도 지원 사업과 무관한 개선계획 제출 의무는 남긴다
  const bus = collect(ord([
    art(9, '재정 지원', '시장은 노선버스운송사업자에게 저상버스 도입에 필요한 비용을 지원할 수 있다.'),
    art(10, '운행 점검', '시정요구를 할 경우 노선버스운송사업자는 1개월 이내에 개선계획을 제출하여야 한다.'),
  ], '가나시 교통약자의 이동편의 증진에 관한 조례'));
  assert.equal(at(box, '제8조').basisKind, undefined);
  assert.deepEqual(tk(at(bus, '제10조')), [2, undefined]);
});

// ── 원인 2: 출처 ──
test('출처 ① 법률이 지자체장에게 직접 준 명령·검사 권한을 옮겨 적으면 참고(S1-03·06·16·20, W1-22)', () => {
  const law = { name: '시험실내공기질 관리법', articles: [art(13, '보고 및 검사 등',
    '② 환경부장관은 실내공기질 관리를 위하여 필요하다고 인정하는 때에는 대중교통차량의 제작자에게 필요한 보고 또는 자료제출을 요구할 수 있으며, 관계 공무원으로 하여금 해당 대중교통차량 제작시설에 출입하여 오염물질을 채취하거나 관계 서류 및 시설ㆍ장비 등을 검사하게 할 수 있다.\n③ 시ㆍ도지사는 실내공기질 관리를 위하여 필요하다고 인정하는 때에는 제9조의3제3항에 따른 대중교통차량의 운송사업자에게 필요한 보고 또는 자료제출을 요구할 수 있으며, 관계 공무원으로 하여금 해당 대중교통차량에 출입하여 오염물질을 채취하거나 관계 서류 및 시설ㆍ장비 등을 검사하게 할 수 있다.')] };
  const body = '시장은 실내공기질 관리를 위하여 필요하다고 인정하는 때에는 제8조에 따른 대중교통차량의 운송사업자에게 필요한 보고 또는 자료제출을 요구할 수 있으며, 관계 공무원으로 하여금 해당 대중교통차량에 출입하여 오염물질을 채취하거나 관계 서류 및 시설ㆍ장비 등을 검사하게 할 수 있다.';
  const o = ord([purpose('시험실내공기질 관리법'), art(12, '보고 및 검사 등', body)], '가나시 실내공기질 관리 조례');
  const x = at(collect(o, lawMap(law)), '제12조');
  assert.deepEqual(tk(x), [3, 'directDuty']);
  assert.equal(x.why, '법률이 행정기관에 직접 준 권한을 옮겨 적은 조항으로 보입니다.');
  assert.match(x.ground, /「시험실내공기질 관리법」 제13조제3항과 같은 내용입니다/);
  // 법 본문을 받아 두지 않았으면 예전 그대로 1단
  assert.equal(at(collect(o), '제12조').tier, 1);
  // “인정되면 ↔ 인정하면”처럼 끝말만 다른 것은 같은 말(석면안전관리법 제22조제4항)
  const asb = [{ law: '석면법', label: '제22조', title: '조치', text: '④ 시장ㆍ군수ㆍ구청장은 석면의 비산 등으로 인체에 미칠 위해가 우려된다고 인정하면 석면건축물의 소유자에게 석면 해체ㆍ제거, 그 밖에 석면 비산방지에 필요한 조치를 할 것을 명할 수 있다.' }];
  assert.equal(directOrder('시장은 석면의 비산 등으로 인체에 미칠 위해가 우려된다고 인정되면 석면건축물의 소유자에게 석면 해체ㆍ제거, 그 밖의 석면 비산방지에 필요한 조치를 할 것을 명할 수 있다', asb)?.hang, 4);
  // 장관만의 권한이면 조례가 옮겨 적을 수 없다
  const minister = [{ law: '시험법', label: '제17조', title: '중지명령', text: '환경부장관은 보전지역안에서 제15조제1항에 위반되는 행위를 한 사람에 대하여 그 행위의 중지를 명하거나 상당한 기간을 정하여 원상회복을 명할 수 있다.' }];
  assert.equal(directOrder('시장은 보전지역 안에서 제6조제1항에 위반되는 행위를 한 자에 대하여 그 행위의 중지를 명하거나 상당한 기간을 정하여 원상회복을 명할 수 있다', minister), null);
  // 낱말이 몇 없는 문장은 맞대지 않는다
  assert.equal(directOrder('시장은 필요한 조치를 명할 수 있다', asb), null);
});

test('출처 ② 놓침 막기(S1-25): 같은 처분이라도 조례의 사유(호)가 법률보다 많으면 1단에 남기고 까닭을 적는다', () => {
  const law = { name: '시험사회복지사업법', articles: [art(22, '임원의 직무집행 정지',
    '① 시ㆍ도지사는 제21조에 따른 해임명령을 하기 위하여 같은 조 제1항 각 호의 사실 여부에 대한 조사나 감사가 진행 중인 경우 및 해임명령 기간 중인 경우에는 해당 임원의 직무집행을 정지시킬 수 있다.\n② 시ㆍ도지사는 정지사유가 소멸되면 즉시 직무집행 정지명령을 해제하여야 한다.')] };
  const mk = (hos) => ord([purpose('시험사회복지사업법'), art(9, '임원의 직무집행 정지', `① 시장은 제8조에 따른 해임명령을 하기 위하여 다음 각 호의 어느 하나에 해당하는 경우에는 해당 임원의 직무집행을 정지시킬 수 있다.\n${hos}`)], '가나시 사회복지시설 설치 및 운영에 관한 조례');
  const more = at(collect(mk('1. 조사나 감사가 진행 중인 경우\n2. 해임명령 기간 중인 경우\n3. 임원이 회계부정, 횡령과 관련하여 형사사건으로 수사 및 기소 중인 경우'), lawMap(law)), '제9조제1항');
  assert.equal(more.tier, 1);
  assert.equal(more.basisKind, undefined);
  assert.match(more.why, /「시험사회복지사업법」 제22조와 같은 처분이지만, 조례에 적은 사유\(3개 호\)가 법률\(호 없음\)보다 많습니다/);
  assert.equal(rightsBucket(more), 2, '칸은 그대로 ‘확인 필요’');
});

// ── 원인 3: 성격 ──
test('성격 ① 시가 운영하는 시설의 이용 제한: 퇴관·출입 거부·주차 제한·행사 중지는 참고(W1-05·21, G1-13, S1-11)', () => {
  const lib = collect(ord([art(10, '출입의 제한', '시장은 다음 각 호의 어느 하나에 해당하는 경우에는 출입을 거부하거나 퇴관을 명할 수 있다.')], '가나시립도서관 설치ㆍ운영 및 독서문화진흥 조례'))[0];
  assert.deepEqual(tk(lib), [3, 'facility']);
  assert.equal(lib.why, '시가 운영하는 시설의 이용 조건으로 보입니다(지방자치법 제161조제2항).');
  assert.match(lib.ground, /시가 운영하는 시설\(가나시립도서관\)을 정한 조례입니다\. “출입”을 제한·중지하는 것은/);
  assert.deepEqual(tk(collect(ord([art(8, '주차 제한', '시장은 다음 각 호에 해당하는 때에는 주차를 제한할 수 있다.')], '가나시 보훈시설 주차장 관리ㆍ운영 조례'))[0]), [3, 'facility']);
  assert.deepEqual(tk(collect(ord([art(4, '안전한 환경 조성', '체육시설 내에서 사고발생을 인지하여 안내방송을 하는 경우 진행 중인 행사를 중지시킬 수 있다.')], '가나시립체육시설의 설치 및 운영에 관한 조례'))[0]), [3, 'facility']);
  // 시설 조례의 이용자가 받는 사용허가(G1-02)
  const park = collect(ord([art(4, '시설 이용', '이용자는 사전에 시장의 허가를 받아야 하며 허가받은 내용을 변경하려는 경우에도 또한 같다.')], '가나시 파크골프장 및 야구장 관리ㆍ운영에 관한 조례'))[0];
  assert.deepEqual(tk(park), [3, 'facility']);
  // 시설 조례가 아니고 공공시설 말도 없으면 그대로(주민이 가진 곳의 출입 제한일 수 있다)
  assert.equal(collect(ord([art(8, '출입 제한', '시장은 다음 각 호의 어느 하나에 해당하는 경우에는 출입을 제한할 수 있다.')], '가나시 가축전염병 예방 조례'))[0].tier, 1);
  // 시설 조례라도 사업장·건축물의 사용 중지는 이용 조건이 아니다
  assert.equal(collect(ord([art(8, '폐쇄 명령', '시장은 기준에 맞지 않는 영업장의 폐쇄를 명할 수 있다.')], '가나시 체육시설 관리 및 운영 조례'))[0].tier, 1);
});

test('성격 ② 시가 주는 것을 멈춤: 개방 제한·공급 제한·수거 중지는 참고(W1-09, G1-01·07·08·10) — 급수 정지는 남긴다(수원 12. 1. WR04 맞음)', () => {
  const germ = collect(ord([art(9, '공급제한', '시장은 다음 각 호의 어느 하나에 해당하는 경우에는 공급을 제한할 수 있다.')], '가나시 유용미생물 배양실 관리ㆍ운영에 관한 조례'))[0];
  assert.deepEqual(tk(germ), [3, 'facility']);
  assert.equal(germ.why, '시가 제공하는 것(개방·공급)을 멈추거나 줄이는 조항으로 보입니다(지방자치법 제161조제2항).');
  assert.deepEqual(tk(collect(ord([art(12, '수집ㆍ운반의 중지', '시장은 납부필증이 부착되지 않은 음식물류 폐기물의 수거ㆍ운반을 중지할 수 있다.')], '가나시 음식물류 폐기물 조례'))[0]), [3, 'facility']);
  const water = collect(ord([art(39, '정수처분', '시장은 다음 각 호의 어느 하나에 해당하는 자에 대하여 급수를 정지할 수 있다.')], '가나시 수도급수 조례'))[0];
  assert.equal(water.tier, 1, '수도법 제39조가 공급 거절 사유를 좁게 정해 두어 조례가 사유를 더했는지 봐야 한다');
});

test('성격 ③ 놓침 막기: 시설·공원 안이라도 ‘누구든지’ 금지에 불이익이 붙으면 2단(S1-15, G1-11), 사회복지시설 임원 직무정지는 1단', () => {
  const o = ord([
    art(17, '금지행위', '누구든지 한강공원 구역 내에서 다음 각 호의 행위를 해서는 안 된다.'),
    art(20, '과태료 부과', '제17조를 위반한 자에게는 100만원 이하의 과태료를 부과한다.'),
  ], '가나시 한강공원 보전 및 이용에 관한 기본 조례');
  const x = at(collect(o), '제17조');
  assert.deepEqual(tk(x), [2, 'placeBan']);
  assert.match(x.why, /^시가 관리하는 시설·공원 안에서 누구든지 하지 못하게 한 행위입니다/);
  assert.equal(rightsBucket(x), 2);
  const [it] = checkupItems({ home: { org: '가나시' }, issues: [], gaps: [], terms: [], selfRefs: [], rights: [{ ordinance: meta(o), items: [x] }] }).filter((i) => i.src === 'rights');
  assert.equal(it.bucket, 2);
  assert.equal(it.prob, '시가 관리하는 시설·공원 안에서 누구든지 하지 못하게 한 행위입니다.');
  // 수도시설 옆 시설물 설치 금지 + 강제 철거(S1-17, W1-18, 대전 제14조)는 공공시설 안의 이용 질서가 아니다 — 1단 그대로
  const pipe = ord([art(14, '다른 시설물의 설치 등', '① 누구든지 수도시설의 유지관리에 지장이 있는 다른 시설물을 수도시설과 인접하여 설치하여서는 아니 된다. ② 다른 시설물 관리자나 설치자는 시장이 이를 철거 또는 이설요구 시 즉시 이행하여야 하며, 이에 불응할 경우 강제 철거할 수 있다.')], '가나시 상수도 원인자부담금 징수 조례');
  assert.deepEqual(collect(pipe).map((i) => i.tier), [1, 1]);
  // 이름이 ‘시설 설치 및 운영’이어도 직무집행 정지는 시설 이용이 아니다
  const sw = collect(ord([art(9, '임원의 직무집행 정지', '시장은 다음 각 호의 어느 하나에 해당하는 경우에는 해당 임원의 직무집행을 정지시킬 수 있다.')], '가나시 사회복지시설 설치 및 운영에 관한 조례'))[0];
  assert.equal(sw.tier, 1);
  // 대전 놓침 사례: 개인형 이동장치 방치 금지는 불이익 조항이 없어도 2단
  const pm = collect(ord([art(7, '무단방치 금지 등', '누구든지 개인형 이동장치를 무단으로 방치하여서는 안 되며, 개인형 이동장치의 주차가 허용되는 곳에 주차하여야 한다.')], '가나시 개인형 이동장치 이용 안전증진 조례'))[0];
  assert.deepEqual(tk(pm), [2, undefined]);
});

test('성격 ④ 시설 조례의 운영자·운영주체에게 지운 의무는 참고(S2-08, W2-06·15) — 사용료를 내게 한 문장도 참고(G2-14)', () => {
  const center = collect(ord([art(10, '장부비치', '운영주체는 다음 각 호에 해당하는 장부를 비치하여야 한다.'), art(11, '운영규정', '센터를 운영하는 자는 시장이 정한 기준에 적합하도록 운영규정을 제정하여 시행하여야 한다.')], '가나시 농수산물종합유통센터 관리 및 운영 조례'));
  assert.deepEqual(center.map(tk), [[3, 'staff'], [3, 'staff']]);
  assert.equal(center[0].why, '시가 운영하는 시설을 맡은 쪽에게 지운 의무로 보입니다.');
  // 시설 조례가 아니면 민간 시설의 관리주체일 수 있다 — 수원 분수 수질 조례 제4조제2항(맞음)
  const fountain = collect(ord([art(4, '분수의 유지ㆍ관리', '공동주택, 민간시설 등에 설치된 분수의 관리주체는 분수의 수질이 적정기준을 유지하도록 하여야 한다.')], '가나시 분수 수질의 적정기준 유지를 위한 조례'))[0];
  assert.deepEqual(tk(fountain), [2, undefined]);
  const fee = collect(ord([art(6, '체험료', '레일썰매장을 체험하는 사람은 별표 1에 따른 체험료를 납부하여야 한다.')], '가나시 역사문화공원 관리 및 운영 조례'))[0];
  assert.deepEqual(tk(fee), [3, 'fee']);
  assert.match(fee.ground, /^지방자치법 제156조제1항/);
  // ‘○○료’가 아닌 충당금은 그대로 2단(대전 공공폐수처리시설 조례 제14조 애매)
  assert.equal(collect(ord([art(14, '시설개선충당금의 납부', '공공폐수처리시설에 폐수를 유입 처리하는 자는 시설개선충당금을 납부하여야 한다.')], '가나시 공공폐수처리시설 운영 및 비용부담 조례'))[0].tier, 2);
});

// ── 과태료 ──
test('과태료: 지방자치법 제156조제2항·제34조 범위 안이면 참고, 넘으면 1단(S1-05·14·23, 전남광주 JR02)', () => {
  assert.equal(generalFineBasis('거짓이나 그 밖의 부정한 방법으로 사용료, 점용료 그 밖에 부담금의 징수를 면한 자에 대하여는 면한 금액의 5배의 범위 안에서 과태료를 부과한다').basisKind, 'law156');
  assert.equal(generalFineBasis('부정한 방법으로 제14조제2항의 이용료 징수를 감면 받은 자에게는 그 징수를 감면 받은 금액의 3배에 해당하는 과태료를 부과한다').basisKind, 'law156');
  assert.equal(generalFineBasis('사용료의 징수를 면한 자에게는 면한 금액의 10배 이내의 과태료를 부과한다').tier, 1);
  const whole = generalFineBasis('시장은 이 조례를 위반한 자에 대하여 규칙이 정하는 바에 따라 50만원 이하의 과태료를 부과한다');
  assert.deepEqual([whole.tier, whole.basisKind], [3, 'law34']);
  assert.match(whole.ground, /과태료가 붙는 의무 조항\(이 조례의 의무·금지 조항\)에서 보세요/);
  assert.equal(generalFineBasis('이 조례를 위반한 자에게는 과태료를 부과한다'), null, '금액이 없으면 판단하지 않는다');
  // 어긴 조가 각 호에 적힌 꼴 — 다른 법령의 조(법 제34조)는 세지 않는다
  const o = ord([
    art(20, '사후환경영향조사', '사업자는 사후환경영향조사를 하여야 한다.'),
    art(24, '과태료', '① 다음 각 호의 어느 하나에 해당하는 자에게는 500만원 이하의 과태료를 부과한다.\n1. 제20조제1항을 위반하여 사후환경영향조사를 하지 아니한 자\n2. 법 제34조제3항에 따른 공사중지명령을 이행하지 아니한 자'),
  ], '가나시 환경영향평가 조례');
  const x = at(collect(o), '제24조제1항');
  assert.deepEqual([x.tier, x.basisKind, x.refs], [3, 'law34', ['제20조']]);
  assert.ok(at(collect(o), '제20조').tier <= 2, '과태료가 붙는 의무 조항은 ‘확인 필요’에 남는다');
  const over = at(collect(ord([art(20, '조사', '사업자는 조사를 하여야 한다.'), art(24, '과태료', '① 다음 각 호의 어느 하나에 해당하는 자에게는 2천만원 이하의 과태료를 부과한다.\n1. 제20조를 위반한 자')])), '제24조제1항');
  assert.equal(over.tier, 1);
});

test('과태료 절차: 금액도 어긴 행위도 없이 가산금·의견제출만 적은 문장은 참고(W1-03·07·13) — 과태료를 새로 정한 문장은 아니다', () => {
  assert.equal(fineProcedure('시장은 당사자가 납부기한까지 과태료를 납부하지 아니한 경우에는 「질서위반행위규제법」 제24조에 따른 가산금을 징수한다'), true);
  assert.equal(fineProcedure('시장은 제6조의 의견제출 절차를 마친 후에 서면으로 과태료를 부과하여야 한다'), true);
  assert.equal(fineProcedure('제5조를 위반한 자에게는 「질서위반행위규제법」에 따라 서면으로 20만원의 과태료를 부과한다'), false);
  const o = ord([purpose('시험폐기물관리법'), art(7, '가산금 징수', '시장은 당사자가 납부기한까지 과태료를 납부하지 아니한 경우에는 「질서위반행위규제법」 제24조에 따른 가산금을 징수한다.')], '가나시 폐기물관리법 위반자에 대한 과태료 부과ㆍ징수 조례');
  const x = collect(o)[0];
  assert.deepEqual(tk(x), [3, 'procFine']);
  assert.equal(x.why, '과태료를 새로 정한 것이 아니라 부과·징수 절차를 적은 조항으로 보입니다.');
});

// ── 조례가 아닌 규정 ──
test('조례가 아닌 규정·기준(훈령·예규)은 참고(S1-12, S2-03·09·13)', () => {
  const x = collect(ord([art(16, '국외훈련의 파견', '훈련 중인 자의 징계절차가 진행될 때에는 징계가 확정될 때까지 파견을 제한할 수 있다.')], '가나시 국외훈련 운영규정'))[0];
  assert.deepEqual(tk(x), [3, 'internal']);
  assert.equal(x.why, '조례가 아닌 규정·기준(훈령·예규)입니다.');
  assert.match(x.ground, /「가나시 국외훈련 운영규정」은 조례가 아니라/);
});

// ── 놓침 막기: 근거 줄 ──
const TOILET_LAW = { name: '공중화장실 등에 관한 법률', articles: [
  art(7, '공중화장실등의 설치기준', '① 공중화장실등은 남녀화장실을 구분하여야 한다.\n④ 시장ㆍ군수ㆍ구청장은 범죄 및 안전사고를 예방하기 위하여 공중화장실등에 비상벨 등 안전관리 시설의 설치가 필요한 경우 해당 지방자치단체의 조례로 정하는 바에 따라 이를 설치하여야 한다.\n⑦ 공중화장실등의 설치기준에 필요한 사항은 대통령령으로 정한다.'),
  art(10, '이동화장실', '② 이동화장실의 설치기준, 관리방법 등에 관하여 필요한 사항은 시ㆍ군ㆍ구의 조례로 정한다.'),
  art(14, '금지행위', '누구든지 공중화장실등에서 다음 각 호의 행위를 하여서는 아니 된다.\n4. 그 밖에 공중화장실등에 오물을 방치하는 행위 등 위생적인 화장실 이용을 방해하는 행위로서 시ㆍ군ㆍ구의 조례로 정하는 사항'),
  art(17, '민간 위탁', '시장ㆍ군수ㆍ구청장은 해당 지방자치단체가 설치한 공중화장실의 관리업무를 해당 지방자치단체의 조례로 정하는 바에 따라 단체ㆍ개인 등에게 위탁할 수 있다.'),
] };
test('놓침 막기(G3-07): 근거 줄이 말하는 것이 그 조에 없으면 근거로 치지 않는다 — 설치기준 조 ↔ 비상벨·이동화장실·금지행위·위탁 항', () => {
  const o = ord([purpose('공중화장실 등에 관한 법률'),
    art(5, '공중화장실 등의 설치기준', '공중화장실 등을 설치ㆍ관리하는 자는 다음 각 호의 기준에 따라 공중화장실 등을 설치해야 한다.\n1. 바닥에 경사로를 두거나 배수로 등을 설치하여 배수가 잘 되도록 할 것\n2. 바닥과 내벽에는 타일을 붙일 것'),
    art(15, '이동화장실', '이동화장실을 설치하려는 자는 다음 각 호의 관리방법에 따라 이동화장실을 관리하여야 한다.'),
  ], '가나시 공중화장실 설치 및 관리 조례');
  const items = collect(o, lawMap(TOILET_LAW));
  const miss = at(items, '제5조');
  assert.deepEqual(tk(miss), [2, undefined], '민간 설치자에게도 지운 설치기준 — 대통령령에 맡긴 것이라 조례 위임이 없다');
  assert.equal(miss.cands, undefined, '주제가 다른 줄은 후보로도 보이지 않는다');
  // 같은 조례의 이동화장실 조는 법 제10조제2항이 맡긴 것 — 근거가 맞으면 그대로 참고
  const ok = at(items, '제15조');
  assert.deepEqual(tk(ok), [3, 'deleg']);
  assert.match(ok.ground, /「공중화장실 등에 관한 법률」 제10조제2항/);
  // 줄 하나씩
  const fit = (line, law, a) => groundFits({ kind: 'deleg', law, line }, { title: a.title, artText: a.text, ordName: o.name });
  assert.equal(fit(TOILET_LAW.articles[0].text.split('\n')[1], TOILET_LAW.name, o.articles[1]), false, '비상벨 항');
  assert.equal(fit(TOILET_LAW.articles[1].text, TOILET_LAW.name, o.articles[1]), false, '이동화장실 항 ↔ 설치기준 조');
  assert.equal(fit(TOILET_LAW.articles[1].text, TOILET_LAW.name, o.articles[2]), true, '이동화장실 항 ↔ 이동화장실 조');
  assert.deepEqual(groundWords('⑤ 임시시장의 신고절차, 개설기준, 운영 및 관리, 그 밖에 필요한 사항은 시ㆍ군ㆍ구의 조례로 정한다.', '전통시장법').map((x) => x.w).slice(0, 2), ['임시시장', '신고절차'], '“임시시장”은 시장(市長)이 아니다');
});

test('놓침 막기(W3-08·06·14): 다른 법의 줄(자전거 주차장)·보안업무규정·서류로만 든 업무규정은 근거가 아니다', () => {
  const bike = { name: '자전거 이용 활성화에 관한 법률', articles: [art(11, '자전거 주차장의 설치ㆍ운영', '④ 제1항부터 제3항까지의 규정에 따른 자전거 주차장의 관리ㆍ운영 등에 필요한 사항은 대통령령으로 정하는 범위에서 해당 지방자치단체의 조례로 정한다.')] };
  const park = { name: '주차장법', articles: [art(18, '노외주차장의 표지', '② 노외주차장의 표지의 종류ㆍ서식과 그 밖에 표지의 설치에 필요한 사항은 해당 지방자치단체의 조례로 정한다.')] };
  const mk = (jo, title, body) => ord([art(1, '목적', '이 조례는 「주차장법」 및 「자전거 이용 활성화에 관한 법률」에서 위임된 사항을 정함을 목적으로 한다.'), art(jo, title, body)], '가나시 주차장 조례');
  // 부설주차장 위치 안내표지(애매) — 자전거법 줄로 내려가지 않는다. 주차장법 제18조제2항(노외주차장 표지)은 맞는 후보라 근거로 보인다
  const none = at(collect(mk(6, '주차장의 표시', '부설주차장 설치자는 주차장 이용자가 해당 주차장의 위치를 쉽게 알 수 있도록 주차장 위치 안내표지를 설치하여야 한다.'), lawMap(bike)), '제6조');
  assert.deepEqual(tk(none), [2, undefined]);
  assert.equal(none.cands, undefined);
  // 자전거 주차장을 말하는 조는 그 줄이 근거다(대전 자전거 조례 제17조)
  const cyc = at(collect(ord([purpose('자전거 이용 활성화에 관한 법률'), art(17, '자전거 주차장의 운영', '자전거 주차장 관리자는 선량한 관리자의 의무에 따라 자전거 주차장을 관리ㆍ운영하여야 한다.')], '가나시 자전거 이용 활성화 조례'), lawMap(bike, park)), '제17조');
  assert.deepEqual(tk(cyc), [3, 'deleg']);
  assert.match(cyc.ground, /「자전거 이용 활성화에 관한 법률」 제11조제4항/);
  // “보안업무규정”은 업무규정이 아니다(수원 시민고충처리위원회 조례 제8조)
  const acrc = { name: '시험권익위법 시행령', articles: [art(58, '국가기밀이 포함된 신고사항의 처리', '위원회는 신고사항에 국가기밀이 포함된 경우에는 「보안업무규정」을 준수하여 신고사항을 접수ㆍ처리해야 한다.')] };
  const cm = collect(ord([purpose('시험권익위법 시행령'), art(8, '겸직금지', '다음 각 호의 어느 하나에 해당하는 사람은 위원이 될 수 없다.')], '가나시 시민고충처리위원회 설치 및 운영에 관한 조례'), lawMap(acrc))[0];
  assert.equal(cm.basisKind, undefined);
  assert.equal(cm.ground, undefined, '엉뚱한 근거를 보이지 않는다');
});

test('근거 줄 고르기(G3-06): 여러 줄이 이어지면 그 조의 낱말이 가장 많이 든 줄을 근거로 보인다 — 수수료 항이 아니라 보관시설 항', () => {
  // 문장 끝을 ‘갖추어야’로 — ‘설치하여야’면 손 근거 표 waste-15-2-store(2026. 12. 8.)가 먼저 맞아 자동 위임 찾기를 시험하지 못한다
  const law = { name: '폐기물관리법', articles: [
    art(14, '생활폐기물의 처리 등', '⑤ 시장ㆍ군수ㆍ구청장은 제1항에 따라 생활폐기물을 처리할 때에는 배출되는 생활폐기물의 종류, 양 등에 따라 수수료를 징수할 수 있다. 이 경우 수수료는 해당 지방자치단체의 조례로 정하는 바에 따라 징수한다.'),
    art(15, '생활폐기물배출자의 처리 협조 등', '② 생활폐기물배출자는 제1항에 따라 스스로 처리할 수 없는 생활폐기물의 분리ㆍ보관에 필요한 보관시설을 설치하고, 그 생활폐기물을 종류별, 성질ㆍ상태별로 분리하여 보관하여야 하며, 시ㆍ군ㆍ구에서는 분리ㆍ보관에 관한 구체적인 사항을 조례로 정하여야 한다.'),
  ] };
  const o = ord([purpose('폐기물관리법'), art(9, '생활폐기물 보관시설 등의 설치ㆍ관리', '생활폐기물배출자는 생활폐기물의 종류ㆍ성질 및 상태별로 분리배출할 수 있는 생활폐기물 보관시설 또는 용기를 수거장비에 적합하도록 갖추어야 한다.')], '가나시 폐기물관리 조례');
  const x = at(collect(o, lawMap(law)), '제9조');
  assert.deepEqual(tk(x), [3, 'deleg']);
  assert.match(x.ground, /「폐기물관리법」 제15조제2항/);
});

test('문맥 읽기: 정의(“○○”란 …, (이하 “○○”라 한다)), 항마다 호의 수, 조례 안에서 꾸민 말', () => {
  const o = ord([
    art(2, '정의', '이 조례에서 사용하는 용어의 뜻은 다음과 같다. 1. “운영주체”란 센터의 관리ㆍ운영을 위탁받은 자를 말한다.'),
    art(3, '운영', '레일썰매장을 체험하는 사람(이하 “이용자”라 한다)은 안전수칙을 지켜야 한다.'),
    art(27, '집행', '보조금을 교부받은 추진주체는 계좌를 개설하여야 한다.'),
  ]);
  const ctx = rightsContextOf(o, null, o.name);
  assert.match(ctx.defs.get('운영주체'), /위탁받은 자/);
  assert.match(ctx.defs.get('이용자'), /레일썰매장을 체험하는 사람/);
  assert.equal(wordRelation('운영주체', ctx).via, 'def');
  assert.equal(wordRelation('추진주체', ctx, { label: '제27조' }).rel, 'fund');
  assert.equal(wordRelation('추진주체', ctx, { label: '제3조', sentence: '추진주체는 안전요원을 배치하여야 한다' }), null, '다른 조의 무관한 의무까지 묶지 않는다');
  assert.equal(wordRelation('사업자', { ...ctx, all: '보조금을 교부받은 사업자는 정산하여야 한다' }, { sentence: '사업자는 보조금을 정산하여야 한다' }), null, '넓은 말은 묶지 않는다');
});
