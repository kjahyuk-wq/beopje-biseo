// 조례 건강검진 — 위임을 “이미 정했나” 판단 (1바퀴 검토 covered 영역 고정 시험, API 없이)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { delegTarget, searchPlan, bodyPurpose, samePurpose, spacedSubJos, citesHang, parentCovers, authorityOwnOrdinance, committeesOf, committeeMatch } from '../src/checkup/index.js';
import { citedLaws } from '../src/impact/citations.js';

test('이미 정했나: 조 제목이 첫 항 이야기면 위임한 항의 대상으로 찾는다 — 지방공무원법 제58조②는 “금지”·“집단행위”로 지우지 않는다', () => {
  const s = '② 제1항 단서에 규정된 사실상 노무에 종사하는 공무원의 범위는 조례로 정한다.';
  assert.equal(delegTarget(s).kind, 'described');
  assert.equal(delegTarget(s).hang, 2);
  // 제목 낱말 [집단행위, 금지]는 위임한 항에 없어 찾는 낱말에서 빠지고, 제1항(단서)만 인용한 직장협의회 조례는 이 위임을 인용한 것이 아니다
  assert.deepEqual(searchPlan(['집단행위', '금지'], s), { terms: [], hangOnly: 2 });
  // 그 항을 집어 인용한 것만 — 제1항 단서 인용, 정의 조항의 “제58조에 따른 공무원”, “제47조부터 제58조까지” 준용은 아니다
  const d = { jo: 58, joSub: 0 };
  const locsOf = (text) => citedLaws({ articles: [{ label: '제3조', title: '', text }] })[0].locs;
  assert.equal(citesHang(locsOf('「지방공무원법」 제58조제1항 단서에 따라 노동운동이 허용되는 공무원'), d, 2), false);
  assert.equal(citesHang(locsOf('“사실상 노무에 종사하는 공무원”이란 「지방공무원법」 제58조에 따른 공무원을 말한다.'), d, 2), false);
  assert.equal(citesHang(locsOf('복무는 「지방공무원법」 제47조부터 제58조까지의 규정을 준용한다.'), d, 2), false);
  assert.equal(citesHang(locsOf('「지방공무원법」 제58조제2항에 따른 사실상 노무에 종사하는 공무원의 범위는 다음과 같다.'), d, 2), true);
});

test('이미 정했나: 도로법 제52조③은 “도로”가 아니라 “연결허가”로 찾는다 (절이 “그 밖의 도로에 관하여는”이면 문장 앞 주어)', () => {
  const s = '③ 제1항에 따른 허가(이하 "연결허가"라 한다)의 기준ㆍ절차 등 필요한 사항은 고속국도 및 일반국도(제23조제2항에 따라 시ㆍ도지사 또는 시장ㆍ군수ㆍ구청장이 도로관리청이 되는 일반국도는 제외한다)에 관하여는 국토교통부령으로 정하고, 그 밖의 도로에 관하여는 해당 도로관리청이 속해 있는 지방자치단체의 조례로 정한다.';
  assert.equal(delegTarget(s).noun, '연결허가');
  // “도로”가 그 기관 자치법규의 3% 넘게 나오는 흔한 말이면 위임한 항의 대상으로 찾는다
  const df = (w) => ({ 도로: 0.2 })[w] ?? 0;
  // 위임한 문장 안에서 새로 줄여 부른 이름(연결허가)은 그 항의 대상이다 — 조 본문을 함께 줘도
  const art = '① 도로관리청이 아닌 자는 … 허가를 받아야 하며 …\n' + s;
  assert.deepEqual(searchPlan(['도로'], s, { df, articleText: art }).terms, ['연결허가']);
  // 제목에 드문 낱말이 하나라도 있으면 그대로 (“따른”·“대한” 같은 흔한 말이 섞여 있어도)
  assert.deepEqual(searchPlan(['도로', '한시기구'], s, { df, articleText: art }).terms, ['도로', '한시기구']);
  // 제목 낱말이 드문 말이면 그대로 (첨단투자지구 — 위임한 항의 “공유재산”은 흔한 말이라 바꾸지 않는다)
  assert.deepEqual(searchPlan(['도로'], s).terms, ['도로']);
  const s2 = '이 경우 제34조제2항에도 불구하고 국유재산의 사용료ㆍ대부료 및 감면율은 대통령령으로 정하는 바에 따르고, 공유재산의 사용료ㆍ대부료 감면대상사업, 사용료ㆍ대부료 및 감면율 등 세부적인 사항은 해당 지방자치단체의 조례로 정한다.';
  assert.equal(delegTarget(s2).noun, '공유재산');
  assert.deepEqual(searchPlan(['첨단투자지구', '대한'], s2, { df: (w) => ({ 공유재산: 0.07, 대한: 0.5 })[w] ?? 0 }).terms, ['첨단투자지구', '대한']);
});

test('이미 정했나: 수목원법 제5조④ 공립수목원 — 제목 “국립수목원 등”이 아니라 공립수목원(조례의 “○○ 수목원”은 그 자치법규 이름에 운영과 함께)', () => {
  const s = '④ 공립수목원의 운영 등에 필요한 사항은 해당 지방자치단체의 조례로 정하되, 향토 수목유전자원의 보전기능을 원활히 수행할 수 있도록 운용되어야 한다.';
  assert.deepEqual(searchPlan(['국립수목원'], s), { terms: [], bare: '수목원', act: '운영' });
});

test('이미 정했나: 앞 항을 받는 흔한 말(“제1항에 따른 수수료”)은 제목 낱말과 한 조 안에 함께 — 건축법 제17조②', () => {
  assert.deepEqual(searchPlan(['건축허가'], '② 제1항에 따른 수수료는 국토교통부령으로 정하는 범위에서 해당 지방자치단체의 조례로 정한다.'), { terms: ['건축허가'], with: '수수료' });
});

test('이미 정했나: 기관 줄임말·제목 낱말이 든 위임, 맡는 쪽이 주어인 문장은 그대로 본다', () => {
  // 기금·위원회 줄임말은 제목 기관을 받는다
  assert.deepEqual(searchPlan(['옥외광고발전기금'], '④ 기금의 운용 및 관리에 필요한 사항은 시ㆍ도 또는 시ㆍ군ㆍ자치구 조례로 정한다.'), { terms: ['옥외광고발전기금'] });
  assert.deepEqual(searchPlan(['지방기후위기대응위원회', '지방위원회'], '③ 지방위원회의 구성, 운영 및 기능 등 필요한 사항은 조례로 정한다.'), { terms: ['지방기후위기대응위원회', '지방위원회'] });
  // “관람료 등에 관하여 국립문학관은 …, 공립문학관은 조례로” — 공립문학관은 맡는 쪽이지 위임 대상이 아니다
  assert.deepEqual(searchPlan(['관람료', '이용료'], '② 제1항에 따른 관람료 등에 관하여 국립문학관은 대통령령으로 정하고, 공립문학관은 조례로 정한다.'), { terms: ['관람료', '이용료'] });
  assert.deepEqual(searchPlan(['평생교육진흥원'], '② 시ㆍ도진흥원은 법 제20조제2항의 업무를 수행하는 데 필요한 조직과 시설을 갖추어야 하되, 그 운영에 필요한 조직과 시설, 지정절차 등에 필요한 사항은 그 지방자치단체의 조례로 정한다.'), { terms: ['평생교육진흥원'] });
  // “…감면하되, 구체적인 감면율은 조례로” — 꾸밈 없는 주어는 대상 이름이 아니다 (도시교통정비 촉진법 제35조④)
  assert.equal(delegTarget('④ 「환경친화적 자동차의 개발 및 보급촉진에 관한 법률」 제2조제2호의 환경친화적자동차는 혼잡통행료의 100분의 50 이상을 감면하되, 구체적인 감면율은 조례로 정한다.'), null);
  // 그 조에서 줄여 부른 이름(“조합등”), 단계 머리말이 붙은 이름(“시ㆍ군ㆍ구협의회”)은 제목 기관을 받는다
  assert.equal(delegTarget('⑤ 조합등의 정관 또는 지도ㆍ감독 등에 관하여 필요한 사항은 국토교통부령 또는 조례로 정한다.').kind, 'back');
  assert.deepEqual(searchPlan(['평생교육협의회'], '④ 시ㆍ군ㆍ구협의회의 구성ㆍ운영 등에 필요한 사항은 지방자치단체의 조례로 정한다.', { df: () => 0.5 }), { terms: ['평생교육협의회'] });
  // 두 글자 머리(재산)만 같은 다른 낱말은 다른 대상이 아니다 — 공유재산법 시행령 제31조 “대부재산” ↔ “일반재산의 대부료”
  assert.deepEqual(searchPlan(['대부료율', '대부재산'], '① 법 제32조제1항에 따른 일반재산의 대부료는 시가를 반영한 해당 재산 평정가격의 연 1천분의 10 이상의 범위에서 지방자치단체의 조례로 정하되, 월할 또는 일할로 계산할 수 있다.'), { terms: ['대부료율', '대부재산'] });
  // 여러 대상을 늘어놓은 주어는 마지막 낱말 하나가 대상이 아니다 (지방자치법 제156조①)
  assert.equal(delegTarget('① 사용료ㆍ수수료 또는 분담금의 징수에 관한 사항은 조례로 정한다.'), null);
  assert.deepEqual(searchPlan(['징수조례'], '① 사용료ㆍ수수료 또는 분담금의 징수에 관한 사항은 조례로 정한다.', { df: (w) => (w === '징수조례' ? 0.1 : 0) }), { terms: ['징수조례'] });
  // 나머지 위임·“조례로 정하는 바에 따라”는 보지 않는다
  assert.equal(delegTarget('③ 그 밖에 센터의 운영에 필요한 사항은 조례로 정한다.'), null);
  assert.equal(delegTarget('시장은 조례로 정하는 바에 따라 보조금을 지원할 수 있다.'), null);
  // 주제어가 위임한 항에 나오면 그대로
  assert.deepEqual(searchPlan(['지역문화진흥기금'], '⑤ 지역문화진흥기금의 조성ㆍ용도 및 운용 등에 관하여 필요한 사항은 조례로 정한다.'), { terms: ['지역문화진흥기금'] });
});

test('이미 정했나: 법이 위원회 이름만 바꿔도, 근거 조례가 같은 목적 문장으로 둔 위원회면 같은 위원회 — 탄소중립기본법 제22조', () => {
  const law = '① 지방자치단체의 탄소중립 사회로의 이행과 녹색성장의 추진을 위한 주요 정책 및 계획과 그 시행에 관한 사항을 심의ㆍ의결하기 위하여 지방자치단체별로 지방기후위기대응위원회(이하 "지방위원회"라 한다)를 둘 수 있다.\n② 지방위원회는 … 사무국을 둘 수 있다.\n③ 지방위원회의 구성, 운영 및 기능 등 필요한 사항은 조례로 정한다.';
  const purpose = bodyPurpose(law, ['지방기후위기대응위원회', '지방위원회']);
  assert.ok(purpose.endsWith('심의ㆍ의결하기'));
  const ord = { name: '대전광역시 기후위기 대응을 위한 탄소중립ㆍ녹색성장 기본 조례', chapters: ['제3장 지방탄소중립녹색성장위원회'], articles: [
    { label: '제8조', title: '위원회의 설치', text: '시의 탄소중립 사회 이행과 녹색성장의 추진을 위한 주요 정책 및 계획과 그 시행에 관한 사항을 심의ㆍ의결하기 위하여 시 2050 탄소중립녹색성장위원회(이하 “위원회”라 한다)를 둔다.' },
  ] };
  const cs = committeesOf(ord);
  assert.ok(!cs.some((c) => committeeMatch('지방기후위기대응위원회', c))); // 이름으로는 맞지 않는다
  const LAW = '기후위기 대응을 위한 탄소중립ㆍ녹색성장 기본법';
  assert.ok(cs.some((c) => samePurpose(purpose, c.lead, LAW)));
  // 대상만 다른 틀 문장(자연유산 ↔ 국가유산)은 같은 위원회가 아니다 — 같은 부분에 법령 이름 낱말이 없다
  const p2 = bodyPurpose('① 시ㆍ도지사의 관할구역에 있는 자연유산의 보존ㆍ관리와 활용에 관한 사항을 조사ㆍ심의하기 위하여 시ㆍ도에 자연유산위원회(이하 "시ㆍ도자연유산위원회"라 한다)를 둔다.', ['자연유산위원회']);
  assert.ok(p2);
  assert.ok(!samePurpose(p2, '도지사는관할구역에있는국가유산의보존ㆍ관리와활용에관한사항을조사ㆍ심의하기위하여강원특별자치도문화유산위원회', '자연유산의 보존 및 활용에 관한 법률'));
  // 어느 위원회에나 있는 짧은 목적 말(“…에 관한 사항을 심의하기 위하여”)로는 같다고 보지 않는다
  const other = { name: '대전광역시 도시계획 조례', articles: [{ label: '제5조', title: '위원회', text: '도시계획에 관한 사항을 심의하기 위하여 대전광역시 도시계획위원회(이하 “위원회”라 한다)를 둔다.' }] };
  assert.ok(!committeesOf(other).some((c) => samePurpose(purpose, c.lead, LAW)));
});

test('이미 정했나: “제6조의 2”처럼 띄어 쓴 가지 조도 그 조를 인용한 것으로 (청도군 옥외광고정비기금 조례)', () => {
  const ord = { articles: [{ label: '제1조', title: '목적', text: '이 조례는 「옥외광고물 등 관리법」(이하 "법"이라 한다)제6조의 2에 따라 옥외광고정비기금(이하 "기금"이라 한다)을 설치하고 그 운용ㆍ관리에 필요한 사항을 규정함을 목적으로 한다.' }] };
  const c = citedLaws(ord)[0];
  assert.deepEqual(spacedSubJos(c.context, c.locs), ['6-2']);
  // 붙여 쓴 목록 번호(“제43조의2 3.”)는 가지 번호가 아니다
  assert.deepEqual(spacedSubJos('법 제43조의2 3. 그 밖에', [{ jo: 43, joSub: 2 }]), []);
});

test('이미 정했나: 광역시 자치구 — 상위 시 조례가 그 조를 인용해 정했으면 자치구 공백이 아니다 (건축법 제17조, 대전 건축 조례)', async () => {
  const cites = {
    1: [{ name: '건축법', locs: [{ jo: 17, joSub: 0, hang: 2 }] }],
    2: [{ name: '주차장법', locs: [{ jo: 9, joSub: 0, hang: 0 }] }],
  };
  const base = { homeOrg: '대전광역시 대덕구', parentOrg: '대전광역시', citesOf: async (m) => cites[m] ?? [],
    parentList: [{ name: '대전광역시 건축 조례', mst: 1 }, { name: '대전광역시 주차장 설치 및 관리 조례', mst: 2 }] };
  assert.equal(await parentCovers({ ...base, ownNames: ['대전광역시 대덕구 건축물 관리 조례'], lawName: '건축법', jo: 17 }), true);
  assert.equal(await parentCovers({ ...base, ownNames: [], lawName: '건축법', jo: 11 }), false); // 다른 조
  // 우리 구에도 같은 이름의 조례가 있으면 구가 정할 몫
  assert.equal(await parentCovers({ ...base, ownNames: ['대전광역시 대덕구 주차장 설치 및 관리 조례'], lawName: '주차장법', jo: 9 }), false);
});

test('이미 정했나: “해당 도로관리청이 속해 있는 지방자치단체의 조례”는 구청장도 맡는 일이면 상위 시 조례로 가리지 않는다 (도로법 제52조③ ↔ 건축법 제17조②)', () => {
  const road = '③ 제1항에 따른 허가(이하 "연결허가"라 한다)의 기준ㆍ절차 등 필요한 사항은 고속국도 및 일반국도(제23조제2항에 따라 시ㆍ도지사 또는 시장ㆍ군수ㆍ구청장이 도로관리청이 되는 일반국도는 제외한다)에 관하여는 국토교통부령으로 정하고, 그 밖의 도로에 관하여는 해당 도로관리청이 속해 있는 지방자치단체의 조례로 정한다.';
  const roadLaw = ['3. 그 밖의 도로: 해당 노선을 인정한 행정청', '시장ㆍ군수ㆍ구청장은 …'];
  assert.equal(authorityOwnOrdinance(road, roadLaw), true); // 유성구·해운대구 도로법 제52조 = 공백으로 남는다
  // 그 일을 구청장이 맡지 않는 법령이면 그대로 상위 시 조례를 본다
  assert.equal(authorityOwnOrdinance(road, ['시ㆍ도지사가 도로관리청이 된다']), false);
  // 건축법 제17조②은 “해당 지방자치단체의 조례” — 대덕구 건축법 제17조 = 상위 시 조례(「대전광역시 건축 조례」)
  assert.equal(authorityOwnOrdinance('② 제1항에 따른 수수료는 국토교통부령으로 정하는 범위에서 해당 지방자치단체의 조례로 정한다.', ['특별자치시장ㆍ특별자치도지사 또는 시장ㆍ군수ㆍ구청장의 허가']), false);
});

test('이미 정했나: 장 제목 위원회 이름은 띄어 쓴 “과·와”에서만 자른다 — 과학기술위원회·과천시·성과평가위원회', () => {
  const names = (chapters) => committeesOf({ name: 'x', chapters, articles: [] }).map((c) => c.name);
  assert.deepEqual(names(['제2장 과학기술위원회']), ['과학기술위원회']);
  assert.deepEqual(names(['제3장 과천시보육정책위원회']), ['과천시보육정책위원회']);
  assert.deepEqual(names(['제4장 성과평가위원회']), ['성과평가위원회']);
  assert.deepEqual(names(['제2장 노동정책과 노동정책심의위원회']), ['노동정책심의위원회']);
  assert.deepEqual(names(['제2장 영천시 장애인복지위원회 설치 및 운영']), ['영천시장애인복지위원회']);
});
