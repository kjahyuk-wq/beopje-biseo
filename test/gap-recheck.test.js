// 2026. 12. 24. 전국 재검진에서 거의 모든 지자체에 뜬 위임 공백. 법령과 조례 응답은 모두 가짜 자료다.
import { createHash } from 'node:crypto';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'gap-recheck-'));
process.env.LAW_CACHE_DIR = cache;
process.env.LAW_OC = 'test';
process.env.ELIS = '0';
delete process.env.LAW_OFFLINE;
const org = '대전광역시';
const article = (jo, title, text) => ({ jo, joSub: 0, label: `제${jo}조`, title, text });
const law = { name: '가짜법', articles: [
  article(3, '최고로 유리하게 입찰한 자에 대한 결정', '④ 지방자치단체의 장은 평가를 하기 위하여 입찰평가위원회를 둘 수 있다.\n⑤ 입찰평가위원회의 구성과 운영에 필요한 사항은 지방자치단체의 조례로 정한다.'),
  article(4, '청소년일 전담기구의 설치', '① 지방자치단체는 청소년일 전담기구를 설치ㆍ운영할 수 있다.\n② 제1항에 따른 청소년일 전담기구의 사무 범위, 조직 등에 필요한 사항은 조례로 정한다.'),
  article(9, '과태료의 부과', '과태료의 부과기준은 별표 8의 범위에서 해당 지방자치단체의 조례로 정한다.'),
  article(10, '사용료', '연간 사용료는 평정가격의 1천분의 10 이상의 범위에서 지방자치단체의 조례로 정한다.'),
  article(11, '개회와 회의일수', '② 연간 회의 총일수와 정례회 및 임시회의 회기는 해당 지방자치단체의 조례로 정한다.'),
  article(12, '정원의 관리', '① 정원을 책정하여야 한다. 이 경우 공무원종류별 정원책정기준은 해당 지방자치단체의 조례로 정한다.'),
  article(13, '정원의 관리', '① 정원을 책정하여야 한다. 이 경우 공무원종류별 한시정원기준은 해당 지방자치단체의 조례로 정한다.'),
  article(21, '위임규정', '이 법 시행에 필요한 사항은 대통령령 또는 지방자치단체의 조례로 정한다.'),
] };
const clauses = [
  '이 조례는 「가짜법」에서 위임된 사항과 최고로 유리하게 입찰한 청소년일을 정한다.',
  '「가짜법」 제9조에 따른 부과기준은 별표와 같다.',
  '「가짜법」 제10조에 따라 시장은 필요한 조치를 한다.',
  '「가짜법」 제11조에 따른 사항은 다음과 같다.',
  '「가짜법」 제12조 및 제13조에 따라 별표와 같다.',
];
const titles = ['목적', '과태료의 부과기준', '위원', '회의', '정원책정기준'];
// 전체 검진은 조례가 100건 미만이면 멈추므로 나머지는 인용이 없는 조례로 채운다.
const list = Array.from({ length: 100 }, (_, i) => ({
  자치법규ID: String(i + 1), 자치법규일련번호: String(i + 1), 지자체기관명: org,
  자치법규명: i ? `기타${i} 조례` : '가상 회기운영 조례',
}));
// 임시 저장본에 조례를 미리 채워서 실제 조회 간격을 기다리지 않는다.
for (const info of list) {
  const texts = info === list[0] ? clauses : ['이 조례는 공포한 날부터 시행한다.'];
  const 조 = texts.map((조내용, i) => ({ 조문번호: String(i + 1).padStart(4, '0') + '00', 조제목: titles[i], 조내용 }));
  const key = createHash('sha1').update(`/DRF/lawService.do?MST=${info.자치법규일련번호}&target=ordin&type=JSON`).digest('hex');
  fs.writeFileSync(path.join(cache, key + '.json'), JSON.stringify({ LawService: { 자치법규기본정보: info, 조문: { 조 } } }));
}
globalThis.fetch = async (url) => {
  const p = new URL(url).searchParams;
  if (p.get('target') === 'ordin') {
    return Response.json({ OrdinSearch: { totalCnt: 100, law: list } });
  }
  if (p.has('ID') || p.has('MST')) {
    const 조문단위 = law.articles.map((a) => ({ 조문여부: '조문', 조문번호: String(a.jo), 조문제목: a.title, 조문내용: a.text }));
    return Response.json({ 법령: { 기본정보: { 법령명_한글: law.name }, 조문: { 조문단위 } } });
  }
  const rows = p.get('query') === law.name ? [{ 법령ID: '100', 법령일련번호: '101', 법령명한글: law.name, 시행일자: '20260101' }] : [];
  return Response.json({ LawSearch: { totalCnt: rows.length, law: rows } });
};
const { runCheckup, delegations, baseMayFor } = await import('../src/checkup/index.js');
const { resolveHome } = await import('../src/home.js');
const home = resolveHome(org);
let result;
after(() => fs.rmSync(cache, { recursive: true, force: true }));
before(async () => {
  result = await runCheckup({ home, orgNamesOn: false });
  assert.deepEqual(result.errors, []);
});

const gap = (jo) => result.gaps.find((g) => g.jo === jo);

test('둘 수 있는 기관은 그 기관 이름으로 안내한다 — 조 제목의 앞 낱말이 다른 조례에 나온다고 확인거리로 올리지 않는다', () => {
  assert.equal(gap(3).mayInst, '입찰평가위원회');
  assert.equal(gap(3).optional, true);
  assert.equal(gap(3).ask, undefined);
  assert.equal(gap(4).mayInst, '청소년일 전담기구');
  assert.equal(gap(4).optional, true);
});

test('총괄 위임과, 그 조를 인용해 이미 정한 과태료ㆍ회기는 공백이 아니다', () => {
  for (const jo of [21, 9, 11]) assert.equal(gap(jo), undefined, `제${jo}조`);
});

test('인용한 조의 제목이 그 위임의 것이 아니면 확인할 것으로 남는다', () => {
  assert.match(gap(10).ask, /가상 회기운영 조례.*제3조/);
});

test('통합으로 생긴 시의 특례는 도ㆍ군ㆍ자치구에 묻지 않고, 시에는 해당하는지 묻는다', () => {
  const text = '① 자치구가 아닌 구를 폐지한 시 또는 2개 이상의 지방자치단체가 하나로 합쳐져 관할 인구가 100만명 이상이 된 시에 설치하는 한시기구의 존속기한은 해당 지방자치단체의 조례로 정한다.';
  const l = { name: '가짜 기구규정', articles: [article(32, '통합시 설치 등에 따른 한시기구 등에 대한 특례', text)] };
  for (const o of ['충청북도', '충청북도 음성군', '대전광역시 유성구', '대전광역시']) assert.equal(delegations(l, resolveHome(o)).length, 0, o);
  assert.match(delegations(l, resolveHome('경상남도 창원시'))[0].ask, /해당하고/);
});

test('기금을 설치할 수 있다면 그 재원 비율 위임도 조건부다', () => {
  const base = (v) => [article(18, '가짜재산관리기금', `① 지방자치단체의 장은 가짜재산관리기금(이하 "기금"이라 한다)을 ${v}.\n② 기금은 다음 각 호의 재원으로 조성한다.\n1. 출연금`)];
  const home2 = resolveHome('대전광역시'), terms = ['가짜재산관리기금', '재원'];
  assert.equal(baseMayFor(base('설치할 수 있다'), ['18-0-2'], terms, home2), true);
  assert.equal(baseMayFor(base('설치하여야 한다'), ['18-0-2'], terms, home2), false);
});

test('위임 문장의 주어에 없는 기관에는 띄우지 않는다', () => {
  const has = (jo, title, text) => ['충청북도', '강원특별자치도', '제주특별자치도', '대전광역시', '대전광역시 유성구', '대구광역시 달성군', '충청북도 음성군']
    .filter((o) => delegations({ name: '가짜 시설법', articles: [article(jo, title, text)] }, resolveHome(o)).length);
  // 구청장이 없다(국토계획법 제70조①) — 특별자치도지사만 있으면 일반 도도 아니다
  assert.deepEqual(has(70, '비용의 관리', '① 특별시장ㆍ광역시장ㆍ특별자치시장ㆍ특별자치도지사ㆍ시장 또는 군수는 비용 관리를 위하여 특별회계를 설치하여야 하며, 그에 필요한 사항은 지방자치단체의 조례로 정한다.'),
    ['강원특별자치도', '제주특별자치도', '대전광역시', '대구광역시 달성군', '충청북도 음성군']);
  // 광역시의 군수도 뺐다(수도법 제55조③)
  assert.ok(!has(55, '급수시설', '③특별시장ㆍ광역시장ㆍ특별자치시장ㆍ특별자치도지사ㆍ시장ㆍ군수(광역시의 군수는 제외한다)는 그 지방자치단체의 조례로 정하는 바에 따라 급수시설을 관리하여야 한다.').includes('대구광역시 달성군'));
  // 도지사가 없고 구청장은 있다(주차장법 제15조①)
  assert.deepEqual(has(15, '관리방법', '① 특별시장ㆍ광역시장, 시장ㆍ군수 또는 구청장이 설치한 노외시설의 관리ㆍ운영에 필요한 사항은 해당 지방자치단체의 조례로 정한다.').filter((o) => /도$/.test(o) && !/제주/.test(o)), []);
  // 도지사와 구청장을 모두 적었으면 그대로
  assert.equal(has(3, '관리', '① 특별시장ㆍ광역시장ㆍ특별자치시장ㆍ도지사ㆍ특별자치도지사ㆍ시장ㆍ군수 또는 구청장은 시설 관리에 필요한 사항을 해당 지방자치단체의 조례로 정하여야 한다.').length, 7);
});

test('시장ㆍ군수ㆍ구청장만 지정하는 것의 지정절차는 도에 묻지 않고, 교육원을 두지 않은 시ㆍ도의 위임은 해당하는지 묻는다', () => {
  const l = { name: '가짜 시장법', articles: [article(13, '관광형시장의 지정ㆍ육성', '① 시장ㆍ군수ㆍ구청장은 시ㆍ도지사의 승인을 받아 관광형시장을 지정할 수 있다.\n④ 관광형시장의 신청절차, 지정대상 및 지정절차, 그 밖에 필요한 사항은 조례로 정한다.')] };
  assert.equal(delegations(l, resolveHome('충청북도')).length, 0);
  assert.equal(delegations(l, resolveHome('충청북도 음성군')).length, 1);
  const e = { name: '가짜 훈련법', articles: [article(8, '훈련기관', '② 지방훈련원을 설치하지 아니한 시ㆍ도의 경우 다른 시ㆍ도의 훈련원에서 통합하여 실시한다.\n④ 제2항에 따른 통합훈련의 방법 및 절차 등에 관하여 필요한 사항은 관계 시ㆍ도의 조례로 정한다.')] };
  assert.match(delegations(e, resolveHome('충청북도'))[0].ask, /지방훈련원을 두지 않은/);
});

test('안내에 보기로 들 조례: 제명에 그 법 이름이 든 것, 목적 조에서 근거로 든 것 차례 (주차장법 제17조)', async () => {
  const { bestCiting } = await import('../src/checkup/index.js');
  const x = (name, label = '제5조') => ({ ord: { name }, c: { article: { label } } });
  const pick = (law, ...l) => bestCiting(l, law).ord.name;
  assert.equal(pick('주차장법', x('고성군 건축 조례'), x('고성군 주차장 특별회계 설치 조례', '제1조'), x('고성군 주차장 설치 및 관리 조례', '제1조')), '고성군 주차장 설치 및 관리 조례');
  assert.equal(pick('지방공무원 수당 등에 관한 규정', x('보성군 공무국외출장 규칙'), x('보성군 지방공무원 여비 조례', '제1조')), '보성군 지방공무원 여비 조례');
  assert.equal(pick('주차장법', x('고성군 건축 조례'), x('고성군 도로 조례')), '고성군 건축 조례');
});

test('재난안전법 제11조의 지역위원회는 안전관리위원회 조례로 정한 것 — 민관협력위원회는 아니다 (태백시)', async () => {
  const { localNamed } = await import('../src/checkup/index.js');
  const law = '재난 및 안전관리 기본법', d = { jo: 11, joSub: 0 };
  assert.ok(localNamed(law, d, '태백시 안전관리위원회 운영 조례', '목적'));
  assert.ok(localNamed(law, d, '철원군 재난 및 안전관리 기본 조례', '안전관리위원회의 구성'));
  assert.ok(!localNamed(law, d, '태백시 안전관리민관협력위원회 구성 및 운영 조례', '목적'));
  assert.ok(!localNamed(law, { jo: 12, joSub: 2 }, '태백시 안전관리위원회 운영 조례', '목적'));
  assert.ok(localNamed('옥외광고물 등의 관리와 옥외광고산업 진흥에 관한 법률', { jo: 6, joSub: 2 }, '강릉시 옥외광고정비기금 설치 및 운용 조례', '목적'));
  assert.ok(!localNamed('자연재해대책법', d, '태백시 안전관리위원회 운영 조례', '목적'));
});

test('여비 가산징수 절차: 여비 조례에 절차까지 있으면 정한 것, 가산만 있으면 그 조를 짚는다 (수당 규정 제18조의8)', async () => {
  const { travelPenalty } = await import('../src/checkup/index.js');
  const law = '지방공무원 수당 등에 관한 규정', d = { jo: 18, joSub: 8 };
  const ord = (name, text) => ({ name, arts: ['목적', text], heads: [['제1조', '목적'], ['제5조', '가산징수']] });
  const amount = '부정 수령액의 5배 금액을 가산하여 징수한다.', full = '환수금액과 가산징수 금액을 확정하여 그 공무원에게 고지해야 한다.';
  assert.deepEqual(travelPenalty(law, d, [ord('춘천시 공무원 여비 조례', amount)]), { done: false, ordinance: '춘천시 공무원 여비 조례', article: '제5조' });
  assert.equal(travelPenalty(law, d, [ord('춘천시 공무원 여비 조례', amount), ord('대전광역시 지방공무원 여비 조례', full)]).done, true);
  assert.equal(travelPenalty(law, d, [ord('고성군 공무국외출장 규칙', full)]), null);
  assert.equal(travelPenalty(law, { jo: 18, joSub: 5 }, [ord('춘천시 공무원 여비 조례', full)]), null);
});

test('인용한 조례에 위임한 대상을 제목으로 단 조가 있으면 정한 것 — 없으면 공백으로 남긴다 (정원책정기준)', () => {
  assert.equal(gap(12), undefined);
  assert.ok(gap(13));
});

test('“인구 50만명 이상의 시의 조례”는 일반 시에만 조건을 붙인다 (자동차관리법 제53조③)', async () => {
  const { bigCityOnly } = await import('../src/checkup/index.js');
  const s = '필요한 사항은 특별시ㆍ광역시ㆍ특별자치시ㆍ도(특별자치도를 포함한다) 또는 인구 50만명 이상의 시의 조례로 정한다.';
  for (const org of ['강원특별자치도 태백시', '경기도 수원시']) assert.ok(bigCityOnly(s, org), org);
  for (const org of ['대전광역시', '세종특별자치시', '전남광주통합특별시', '충청북도', '충청북도 단양군', '대전광역시 서구']) assert.ok(!bigCityOnly(s, org), org);
  assert.ok(!bigCityOnly('필요한 사항은 시의 조례로 정한다.', '경기도 수원시'));
});
