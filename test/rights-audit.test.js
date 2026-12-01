// 권리 제한 검사 — 대전·서구 전수 점검(2026. 12. 1., 492건)에서 고친 갈래. 가짜 조례·가짜 법령으로만 확인한다(법제처·AI 조회 없음)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rightsCollector, topicWordsOf, delegationSourcesOf, selfRelation, sanctionsOf } from '../src/checkup/rights.js';
import { checkupItems } from '../src/report/checkup-items.js';

const art = (jo, title, body) => ({ label: `제${jo}조`, title, text: `제${jo}조(${title}) ${body}` });
const ord = (articles, name = '대전광역시 시험 조례') => ({ name, mst: String(name.length * 100 + articles.length), link: `https://example.test/${name.length}`, articles, kind: '조례', addenda: [], annexes: [] });
const meta = (o) => ({ name: o.name, mst: o.mst, link: o.link, department: '', kind: o.kind });
const lawMap = (...laws) => new Map(laws.map((l) => [l.name.replace(/\s+/g, ''), { law: l }]));
const collect = (o, laws = new Map()) => { const c = rightsCollector(); c.add(o, meta(o)); return c.groups(laws)[0]?.items ?? []; };
const at = (items, where) => items.find((x) => x.where === where);
const purpose = (law) => art(1, '목적', `이 조례는 「${law}」에 따라 필요한 사항을 정함을 목적으로 한다.`);

test('주제 낱말: 지자체 이름과 흔한 말을 빼고, 끝부분까지 본다(두 글자 끝부분은 따로 표시)', () => {
  const w = topicWordsOf('대전광역시 상수도급수 조례');
  assert.ok(w.some((x) => x.w === '상수도급수' && x.full));
  assert.ok(w.some((x) => x.w === '급수' && x.short));
  assert.deepEqual(topicWordsOf('대전광역시 서구 공중화장실 설치 및 관리 조례').filter((x) => !x.short).map((x) => x.w), ['공중화장실', '중화장실', '화장실']);
});

test('위임 근거(B) — 업무·공급규정: 조례가 곧 그 규정이면 참고로. 행정기관의 명령은 조 제목까지 맞아야 1단에서 내린다', () => {
  const law = { name: '시험수도법', articles: [art(38, '공급규정', '① 일반수도사업자는 수돗물의 요금, 급수설비에 관한 공사의 비용부담, 그 밖에 수돗물의 공급 조건에 관한 공급규정을 정하여야 한다.')] };
  const o = ord([purpose('시험수도법'),
    art(6, '급수공사의 승인', '급수공사를 하려는 자는 미리 시장에게 신청하여 그 승인을 얻어야 한다.'),
    art(9, '보수명령', '시장은 수도시설을 손상하게 한 자에 대하여 보수를 명할 수 있다.')], '대전광역시 상수도급수 조례');
  const items = collect(o, lawMap(law));
  const a = at(items, '제6조');
  assert.equal(a.tier, 3);
  assert.equal(a.basisKind, 'deleg');
  assert.equal(a.why, '법률이 조례에 맡긴 내용으로 보입니다.');
  assert.match(a.ground, /「시험수도법」 제38조제1항: .*업무·공급규정 조문입니다/);
  assert.equal(at(items, '제9조').tier, 1, '시설 손상 보수 명령은 공급규정과 조 제목이 이어지지 않는다(도매시장 조례 제68조 애매 사례)');
  // 법 본문을 받아 두지 않았으면 예전 그대로
  assert.equal(at(collect(o), '제6조').tier, 2);
});

test('위임 근거(B) — “조례가 정하는 바에 따라”: 조 제목의 주제 낱말이 그 법 조의 제목에 있으면 참고로', () => {
  const law = { name: '시험대기법', articles: [
    art(59, '공회전의 제한', '① 시ㆍ도지사는 자동차의 배출가스로 인한 대기오염을 줄이기 위하여 시ㆍ도의 조례가 정하는 바에 따라 터미널 등의 장소에서 원동기를 가동한 상태로 주차하거나 정차하는 행위를 제한할 수 있다.'),
    art(60, '배출시설', '① 배출시설의 관리에 필요한 사항은 조례로 정한다.'),
  ] };
  const o = ord([purpose('시험대기법'),
    art(4, '공회전 제한', '자동차 운전자는 제한장소에서 5분을 초과하여 공회전을 하는 경우 원동기를 정지하여야 한다.'),
    art(8, '홍보 및 계도', '공회전 제한장소의 소유자 또는 관리자는 해당 지역의 이용자에게 홍보 및 계도를 하여야 한다.')], '대전광역시 자동차 공회전 제한조례');
  const items = collect(o, lawMap(law));
  assert.deepEqual([at(items, '제4조').tier, at(items, '제4조').basisKind], [3, 'deleg']);
  assert.match(at(items, '제4조').ground, /제59조제1항/);
  assert.equal(at(items, '제8조').tier, 2, '홍보·계도 의무는 법 조문과 이어지지 않는다(공회전 조례 제8조 애매 사례)');
});

test('위임 근거(B) — 준용: “대통령령은 조례로 본다”면 준용된 조와 제목이 같은 조례 조는 참고로', () => {
  const law = { name: '시험문화유산법', articles: [
    art(18, '현상변경 허가', '① 등록문화유산의 현상을 변경하려는 자는 대통령령으로 정하는 바에 따라 국가유산청장의 허가를 받아야 한다.'),
    art(43, '준용 규정', '① 시ㆍ도등록문화유산의 등록과 관리에 관하여는 제7조부터 제10조까지, 제15조부터 제23조까지를 준용한다. 이 경우 "국가유산청장"은 "시ㆍ도지사"로, "대통령령"은 "조례"로 본다.'),
  ] };
  const sources = delegationSourcesOf(law);
  assert.ok(sources.applied.some((a) => a.target.label === '제18조' && a.label === '제43조'));
  const o = ord([purpose('시험문화유산법'),
    art(7, '현상변경 허가', '시등록문화유산의 현상을 변경하려는 자는 시장의 허가를 받아야 한다.'),
    art(12, '관리 상황 보고', '소유자는 매년 관리 상황을 시장에게 보고하여야 한다.')], '대전광역시 시험문화유산 보존 조례');
  const items = collect(o, lawMap(law));
  assert.deepEqual([at(items, '제7조').tier, at(items, '제7조').basisKind], [3, 'deleg']);
  assert.match(at(items, '제7조').ground, /제43조제1항이 제18조\(현상변경 허가\)를 준용하면서 “대통령령”을 “조례”로 보게 합니다/);
  assert.equal(at(items, '제12조').tier, 2);
});

test('스스로 맺은 관계(G): 지급받은·지정된·협약·금고·보험·수리업체 주어, 지원·포상금·준공영제 조례의 혜택 받는 쪽, 반환 명령은 참고로', () => {
  const one = (name, title, body) => collect(ord([art(5, title, body)], name))[0];
  for (const [name, body] of [
    ['대전광역시 출산장려 조례', '양육수당을 지급받은 보호자는 영유아의 양육에 필요한 용도에 사용하여야 한다.'],
    ['대전광역시 금고지정 조례', '금고로 지정된 금융기관은 통지를 받은 날부터 20일 이내에 약정을 체결하여야 한다.'],
    ['대전광역시 서구 휠체어 수리 조례', '수리업체는 고장 신고를 받으면 긴급 출동하여 수리하여야 한다.'],
    ['대전광역시 시민안전보험 조례', '보험기관은 지체 없이 보험금을 지급하여야 한다.'],
    ['대전광역시 시내버스 준공영제 운영 조례', '운송사업자는 수입금을 누락하지 말아야 한다.'],
    ['대전광역시 부조리 행위 신고 포상금 지급 조례', '신고자는 본인의 인적사항과 신고취지를 기재하여야 한다.'],
    ['대전광역시 사회재난 피해 지원 조례', '재난피해자는 재난으로 인한 피해사실을 시장에게 신고하여야 한다.'],
    ['대전광역시 교통유발부담금 조례', '징수유예 또는 분할징수를 원하는 사업자는 그 사유를 적어 시장에게 신청하여야 한다.'],
    ['대전광역시 시험 조례', '시장은 장수축하금이 잘못 지급되었을 때에는 기한을 정하여 장수축하금의 반환을 명할 수 있다.'],
  ]) {
    const x = one(name, '의무', body);
    assert.ok(x, body);
    assert.deepEqual([x.tier, x.basisKind], [3, 'selfRel'], body);
    assert.equal(x.why, '지원·위탁·계약처럼 스스로 맺은 관계 안의 조건으로 보입니다.');
  }
  // 지원 조례라도 자료 제공을 요청받은 제3자는 혜택 받는 쪽이 아니다(필수업무 조례 제13조 애매 사례)
  const y = one('대전광역시 서구 필수업무 지정 및 종사자 보호ㆍ지원 조례', '협력체계 구축', '제1항에 따라 자료 및 정보의 제공을 요청받은 자는 정당한 사유가 없으면 자료 및 정보를 제공하여야 한다.');
  assert.equal(y.tier, 2);
  assert.equal(selfRelation('누구든지', '누구든지 방치하여서는 아니 된다', '대전광역시 시험 지원 조례'), null);
});

test('행정 측 주어(D): 공사감독자·상담원·관제요원, 시가 관리·운영하는 시설로 정의한 곳의 운영자, 의회 조례는 지우지 않고 참고로', () => {
  for (const body of [
    '공사감독자는 체불임금의 방지를 위해 필요한 경우 계약상대자로부터 사용 내역을 제출받아 확인하여야 한다.',
    '상담원은 상담에 대한 결과를 구청장에게 즉시 보고하여야 한다.',
    '관제요원은 범죄ㆍ사고 등을 발견한 경우 해당기관에 신속히 통보하여야 한다.',
    '공사감독자 또는 공사감리자는 순환골재의 품질이 적합한지 확인하여야 한다.',
  ]) {
    const x = collect(ord([art(6, '업무', body)]))[0];
    assert.deepEqual([x?.tier, x?.basisKind], [3, 'staff'], body);
    assert.equal(x.why, '행정 쪽 사람에게 지운 의무로 보입니다.');
  }
  const def = art(2, '정의', '이 조례에서 사용하는 용어의 뜻은 다음과 같다. 1. “공연장등”이란 대전광역시가 관리ㆍ운영(위탁운영을 포함한다)하는 시설로서 공연장, 체육관 등을 말한다.');
  const seat = art(5, '최적관람석의 운영', '공연장등의 운영자는 장애인이 최적관람석을 편리하게 이용할 수 있도록 표기를 하여야 한다.');
  assert.equal(collect(ord([def, seat], '대전광역시 장애인 최적관람석 설치ㆍ운영 조례'))[0].basisKind, 'staff');
  assert.equal(collect(ord([seat], '대전광역시 장애인 최적관람석 설치ㆍ운영 조례'))[0].tier, 2, '정의가 없으면 주민 쪽으로 본다');
  const c = collect(ord([art(5, '등록', '의원 당선인은 당선증서를 의회사무국에 제시하고 등록하여야 한다.'), art(7, '견학의 제한', '의장은 질서유지를 위하여 필요한 때에는 견학을 제한할 수 있다.')], '대전광역시 서구의회 기본 조례'));
  assert.equal(c.length, 2, '의회 조례의 줄도 지우지 않는다');
  assert.ok(c.every((x) => x.tier === 3 && x.basisKind === 'council' && x.why === '의회 내부 운영을 정한 조례입니다.'));
});

test('선언·당부형(E): 조 제목이 책무·기본원칙이고 노력·협력·억제 같은 말이 있으면 참고로 — 누구든지 구체적 금지는 아니다', () => {
  const x = collect(ord([art(7, '주민의 책무', '주민은 음식물의 조리ㆍ보관ㆍ소비 과정에서 음식물류 폐기물 발생을 억제하여야 한다.')]))[0];
  assert.deepEqual([x.tier, x.basisKind], [3, 'declare']);
  assert.equal(x.why, '책무·기본원칙을 밝힌 선언·당부형 조항으로 보입니다.');
  assert.equal(collect(ord([art(7, '주민의 책무', '주민은 해마다 정화조를 청소하여야 한다.')]))[0].tier, 2, '노력·협력 말이 없는 구체적 의무는 남긴다');
  assert.equal(collect(ord([art(7, '신고', '사업자는 음식물류 폐기물 발생을 억제하기 위한 계획을 시장에게 신고하여야 한다.')]))[0].tier, 2, '책무 조가 아니면 그대로');
});

test('놓침 막기 1·2: 개인형 이동장치 방치 금지(대전 제3조제3항, 서구 제7조제1항) — 불이익 조항이 없어도 확인 필요', () => {
  const law = { name: '도로교통법', articles: [art(34, '정차 및 주차', '① 주차에 관한 그 밖의 사항은 조례로 정한다.')] };
  const body = '누구든지 개인형 이동장치를 무단으로 방치하여서는 안 되며, 개인형 이동장치의 주차가 허용되는 곳(법 제34조의2제1항제2호를 포함한다)에 주차하여야 한다.';
  for (const [name, a] of [
    ['대전광역시 개인형 이동장치 안전 및 편의 증진 조례', art(3, '책무', `① 시장은 안전 시책을 마련하여야 한다. ② 시민은 안전수칙을 지키도록 노력하여야 한다. ③ ${body}`)],
    ['대전광역시 서구 개인형 이동장치 이용 안전증진 기본 조례', art(7, '무단방치 금지 등', `① ${body}`)],
  ]) {
    const items = collect(ord([purpose('도로교통법'), a], name), lawMap(law));
    const x = items.find((i) => /방치/.test(i.text));
    assert.equal(x.tier, 2, name);
    assert.match(x.why, /^누구든지 하지 못하게 막은 구체적 행위입니다/);
    assert.equal(x.basisKind, undefined);
  }
  // 추상 선언(차별 금지)은 그대로 참고
  assert.equal(collect(ord([art(4, '차별 금지', '누구든지 감염병환자를 차별하여서는 아니 된다.')]))[0].tier, 3);
});

test('놓침 막기 3: 같은 조 다른 항의 “불응할 경우 강제 철거”도 불이익으로 잇는다(상수도 원인자부담금 조례 제14조 ①·③ → 1단)', () => {
  const law = { name: '수도법', articles: [art(72, '수도요금 등의 납부', '① 수돗물의 요금 또는 부담금은 조례로 정하는 바에 따라 신용카드로 낼 수 있다.'), art(47, '마을상수도', '② 시장은 조례로 정하는 바에 따라 마을상수도의 수도시설을 관리한다.')] };
  const o = ord([purpose('수도법'), art(14, '다른 시설물의 설치 등',
    '① 누구든지 수도시설의 유지관리에 지장이 있는 다른 시설물을 수도시설과 인접하여 설치하여서는 아니 된다. ② 시장은 제1항을 위반하여 설치한 시설물의 철거 또는 이설을 요구할 수 있다. ③ 다른 시설물 관리자나 설치자는 시장이 이를 철거 또는 이설요구 시 즉시 이행하여야 하며, 이에 불응할 경우 강제 철거할 수 있다.')], '대전광역시 상수도 원인자부담금 징수 조례');
  assert.ok(sanctionsOf(o).some((s) => s.same && s.text === '강제 철거'));
  const items = collect(o, lawMap(law));
  assert.equal(at(items, '제14조제1항').tier, 1);
  assert.equal(at(items, '제14조제3항').tier, 1);
  assert.match(at(items, '제14조제3항').why, /강제 철거 대상입니다/);
});

test('보고서: 낮춘 갈래는 문제 글이 짧은 한 줄이고, 근거는 ‘자세히’로 간다', () => {
  const o = ord([art(5, '등록', '의원 당선인은 당선증서를 제시하고 등록하여야 한다.')], '대전광역시 서구의회 기본 조례');
  const items = collect(o);
  const r = { home: { org: '대전광역시 서구' }, issues: [], gaps: [], terms: [], selfRefs: [], rights: [{ ordinance: meta(o), items }] };
  const it = checkupItems(r).find((x) => x.src === 'rights');
  assert.equal(it.bucket, 3);
  assert.equal(it.prob, '의회 내부 운영을 정한 조례입니다.');
  assert.ok(it.more.some((m) => /^근거: 의원·의회 직원·의회 절차/.test(m)));
  assert.match(it.todo, /지금 할 일은 없습니다/);
});
