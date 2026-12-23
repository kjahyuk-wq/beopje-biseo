// 조례 안 인용·충돌(참고) — 건강검진 맨 아래 묶음. 가짜 조례로 확인한다(법제처 조회 없음)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems, reportCounts } from './_report.js';
import { selfRefsOf, crossRefsOf, penaltyRefsOf, docIndex, selfRefCount, selfRefCollector } from '../src/checkup/selfref.js';
import { citedLaws } from '../src/impact/citations.js';
import { renderCheckupReport } from '../src/report/checkup-html.js';

const art = (jo, title, body) => ({ label: `제${jo}조`, title, text: `제${jo}조(${title}) ${body}` });
const del = (jo) => ({ label: `제${jo}조`, title: '', text: `제${jo}조 삭제 <2020.1.1.>` });
const ord = (articles, name = '대전광역시 시험 조례') => ({ name, mst: name.length, link: `https://example.test/${name.length}`, articles });
const targets = (items) => items.map((x) => `${x.verdict}:${x.target}`);

test('삭제된 조를 가리키면 “틀림” — 공유활성화 조례 제6조①→삭제된 제8조 꼴', () => {
  const o = ord([
    art(1, '목적', '이 조례는 공유 활성화에 필요한 사항을 정한다.'),
    art(2, '지정', '① 시장은 제3조에 따른 위원회의 심의를 거쳐 공유단체를 지정할 수 있다. ② 제1항의 지정에 필요한 사항은 규칙으로 정한다.'),
    del(3),
  ]);
  const items = selfRefsOf(o);
  assert.deepEqual(targets(items), ['sure:제3조']);
  assert.equal(items[0].where, '제2조제1항');
  assert.match(items[0].reason, /제3조는 “삭제”된 조입니다/);
  assert.match(items[0].text, /제3조에 따른 위원회/);
});

test('없는 조를 가리키면 “틀림”', () => {
  const o = ord([art(1, '목적', '이 조례는 시험을 위한 것이다.'), art(2, '지원', '시장은 제9조에 따라 지원할 수 있다.')]);
  assert.deepEqual(targets(selfRefsOf(o)), ['sure:제9조']);
});

test('그 조에 없는 항을 가리키면 “확인할 것” — 호로만 된 정의 조의 “제2조제5항 각 목” 꼴도', () => {
  const o = ord([
    art(1, '목적', '이 조례는 시험을 위한 것이다.'),
    art(2, '정의', '이 조례에서 사용하는 용어의 뜻은 다음과 같다. 1. “청년”이란 사람을 말한다. 2. “시설”이란 집을 말한다.'),
    art(3, '지원', '① 시장은 지원할 수 있다. ② 제1항의 지원 대상은 시장이 정한다.'),
    art(4, '전담인력', '① 시장은 제2조제5항 각 목의 시설에 전담인력을 둘 수 있다. ② 제3조제3항에 따른 사항은 규칙으로 정한다.'),
  ]);
  const items = selfRefsOf(o);
  assert.deepEqual(targets(items), ['check:제2조제5항', 'check:제3조제3항']);
  assert.match(items[0].reason, /제2조는 항으로 나뉘어 있지 않습니다\(호로만 되어 있음\)/);
  assert.match(items[1].reason, /제3조에는 항이 2개뿐입니다/);
});

test('「법령」 제N조·같은 법·그에 이어진 항·호는 이 조례 밖이라 보지 않음', () => {
  const o = ord([
    art(1, '목적', '이 조례는 「지방자치법」 제28조 및 같은 법 제39조에 따라 필요한 사항을 정한다.'),
    art(2, '대상', '대상은 「국가유공자 등 예우 및 지원에 관한 법률」 제4조제1항제4호ㆍ제6호ㆍ제12호와 같은 법 제73조에 따른 사람으로 한다.'),
    art(3, '관광', '「관광진흥법」 제2조제6호에 따른 관광지 또는 같은 조 제7호에 따른 관광단지를 말한다.'),
  ]);
  assert.deepEqual(selfRefsOf(o), []);
});

test('약칭 “법”·“영”·“조례” 뒤 인용, 따옴표 안 글, 별지 서식 번호, 공포번호는 보지 않음', () => {
  const o = ord([
    art(1, '목적', '이 조례는 「건축법」(이하 “법”이라 한다) 및 「건축법 시행령」(이하 “영”이라 한다)에서 위임한 사항을 정한다.'),
    art(2, '허가', '① 법 제11조제1항 및 영 제8조제3항에 따른 허가는 시장이 한다. ② 법 제14조제1항제5호에서 “조례로 정하는 건축물”이란 제9조의 “제9조에 따른 시설”을 말한다.'),
    art(3, '서식', '신청은 별지 제7호 및 제8호서식에 따르며, 법률 제12345호로 개정되기 전의 규정에 따른다.'),
  ]);
  assert.deepEqual(selfRefsOf(o), []);
  // 시행규칙이 상위 조례를 “조례 제N조”로 가리킨 것도 이 규칙 안 인용이 아니다
  const rule = ord([art(1, '목적', '이 규칙은 「대전광역시 시험 조례」(이하 “조례”라 한다)에서 위임한 사항을 정한다.'), art(2, '신청', '조례 제7조제2항에 따른 신청은 서면으로 한다.')], '대전광역시 시험 조례 시행규칙');
  assert.deepEqual(selfRefsOf(rule), []);
});

test('“제33조부터 제44조까지” — 사이·끝에 삭제된 조가 있어도 범위는 맞음', () => {
  const arts = [];
  for (let n = 1; n <= 54; n++) arts.push([36, 40, 44].includes(n) ? del(n) : art(n, `조${n}`, '시장은 필요한 일을 한다.'));
  arts[53] = art(54, '중복 지정', '지역과 지구가 중복 지정된 경우에는 제33조부터 제44조까지의 규정을 각각 적용한다.');
  assert.deepEqual(selfRefsOf(ord(arts)), []);
  // 범위가 아니라 삭제된 조를 콕 집어 가리킨 것은 걸린다
  arts[53] = art(54, '중복 지정', '지역과 지구가 중복 지정된 경우에는 제40조를 적용한다.');
  assert.deepEqual(targets(selfRefsOf(ord(arts))), ['sure:제40조']);
});

test('“➀”처럼 ①을 닮은 원문자로 적은 항도 항으로 센다', () => {
  const o = ord([
    art(1, '목적', '이 조례는 시험을 위한 것이다.'),
    art(2, '위원회', '➀ 시장은 위원회를 둔다. ➁ 위원회는 10명 이내로 구성한다.'),
    art(3, '운영', '① 제2조제2항에 따른 위원은 시장이 위촉한다. ② 제2조제3항의 사항은 규칙으로 정한다.'),
  ]);
  assert.deepEqual(targets(selfRefsOf(o)), ['check:제2조제3항']);
});

test('같은 문장 앞에 법령 조문이 있으면 — 없는 번호는 법령 것으로 빼고, 삭제된 조는 “확인할 것”으로', () => {
  const o = ord([
    art(1, '목적', '이 조례는 「개인정보 보호법」(이하 “법”이라 한다) 시행에 필요한 사항을 정한다.'),
    art(2, '수수료', '법 제35조에 따른 열람, 제36조에 따른 정정의 수수료는 받지 않는다.'),
    del(3),
    art(4, '감사', '감사에 참여하는 사람에게는 「공공감사에 관한 법률」 제20조를 준용하되, 제3조에 따른 수당은 주지 아니한다.'),
  ]);
  const items = selfRefsOf(o);
  assert.deepEqual(targets(items), ['check:제3조']);
  assert.match(items[0].reason, /법령의 조문을 가리킨 것일 수도/);
});

test('「법률」 범위 뒤 “까지의 규정 및 제N조”로 이어진 조는 그 법률의 것 — 이 조례 인용으로 읽지 않음 (17차 검토 7)', () => {
  const o = ord([
    del(3),
    art(4, '감사', '감사에 참여하는 사람은 「공공감사에 관한 법률」 제20조부터 제22조까지의 규정 및 제3조를 적용할 때에는 공무원으로 본다.'),
  ]);
  assert.deepEqual(targets(selfRefsOf(o)), []);
});

test('“제2항의 … 제1호의 경우” — 홀로 나온 제1호는 앞의 제2항의 호 (17차 검토 7, 적극행정 규칙 제5조③)', () => {
  const o = ord([
    { label: '제5조', title: '지원 결정', text: '제5조(지원 결정) ① 위원회는 지원 여부를 정한다.\n② 지원 대상은 다음 각 호와 같다.\n1. 형사소송\n2. 민사소송\n③ 제2항의 지원여부에 관한 결정은 제1호의 경우에는 불복 절차별로, 제2호의 경우에는 심급별로 하여야 한다.' },
  ]);
  assert.deepEqual(targets(selfRefsOf(o)), []);
});

test('항을 빠뜨린 “제2조제1호”, 같은 문장의 여러 곳은 한 줄로', () => {
  const o = ord([
    art(1, '목적', '이 조례는 시험을 위한 것이다.'),
    art(2, '계획', '① 계획에는 다음 각 호의 사항이 포함되어야 한다. 1. 현황 2. 목표 3. 재원 ② 시장은 계획을 공고한다.'),
    art(3, '경미한 사항', '“경미한 사항”이란 제2조제1호ㆍ제3호에 해당하는 사항을 말한다.'),
  ]);
  const items = selfRefsOf(o);
  assert.equal(items.length, 1);
  assert.equal(items[0].target, '제2조제1호, 제2조제3호');
  assert.match(items[0].reason, /항까지 적어야/);
});

test('다른 우리 자치법규를 가리킨 곳 — 시행규칙의 “조례 제N조”, 「…조례」 제N조가 그 조례 현행에 있는지', () => {
  const parent = ord([art(1, '목적', '이 조례는 시험을 위한 것이다.'), art(2, '퇴거', '① 시장은 다음 각 호의 경우 퇴거를 명한다. 1. 자격 상실 2. 사용료 체납 ② 시장은 통보한다.'), del(3)]);
  const rule = ord([
    art(1, '목적', '이 규칙은 「대전광역시 시험 조례」(이하 “조례”라 한다)에서 위임한 사항을 정한다.'),
    art(2, '퇴거', '조례 제2조제2호에 따른 사유가 있으면 퇴거를 미룰 수 있다.'),
    art(3, '위원회', '「대전광역시 시험 조례」 제3조에 따른 위원회가 심의한다.'),
  ], '대전광역시 시험 조례 시행규칙');
  const key = (n) => n.replace(/\s+/g, '');
  const docs = new Map([[key(parent.name), docIndex(parent)]]);
  const items = crossRefsOf({ name: rule.name, mst: rule.mst, link: rule.link }, citedLaws(rule), docs, key);
  assert.deepEqual(items.map((x) => `${x.verdict}:${x.where}`), ['check:제2조', 'sure:제3조']);
  assert.match(items[0].reason, /항까지 적어야/);
  assert.match(items[1].reason, /「대전광역시 시험 조례」의 제3조는 “삭제”된 조입니다/);
  assert.equal(items[1].targetLink, parent.link);
});

// 2026. 12. 16. 정답지 p-01·p-07: 다른 법률을 하나도 인용하지 않은 조례의 1천만원 넘는 과태료는 “고칠 것”(지방자치법 제34조제1항 문언이 뚜렷함).
// 예전에는 모두 확인할 것이었다 — 벌칙(징역·벌금)은 그대로 확인할 것
test('과태료 1천만원 넘음은 다른 법률 인용이 없으면 “고칠 것”, 법률 인용 없는 벌칙은 “확인할 것”', () => {
  const o = ord([
    art(1, '목적', '이 조례는 시험을 위한 것이다.'),
    art(9, '과태료', '제2조를 위반한 자에게는 2천만원 이하의 과태료를 부과한다.'),
    art(10, '벌칙', '제2조를 위반한 자는 1년 이하의 징역 또는 1천만원 이하의 벌금에 처한다.'),
    art(11, '과태료', '제2조를 위반한 자에게는 500만원 이하의 과태료를 부과한다.'),
  ]);
  const items = penaltyRefsOf(o);
  assert.deepEqual(items.map((x) => `${x.kind}:${x.where}:${x.verdict}`), ['fine:제9조:sure', 'penal:제10조:check']);
});

test('과태료 1천만원 넘음이라도 조례가 다른 법률을 인용했으면 “확인할 것” 그대로', () => {
  const o = ord([
    art(1, '목적', '이 조례는 「폐기물관리법」에서 위임된 사항을 정함을 목적으로 한다.'),
    art(9, '과태료', '제2조를 위반한 자에게는 2천만원 이하의 과태료를 부과한다.'),
  ]);
  assert.deepEqual(penaltyRefsOf(o).map((x) => `${x.kind}:${x.where}:${x.verdict}`), ['fine:제9조:check']);
});

test('검진 수집기·보고서: 자치법규별 묶음, 0건이면 칸을 숨김, 위 숫자는 그대로', () => {
  const o = ord([art(1, '목적', '이 조례는 시험을 위한 것이다.'), art(2, '지원', '시장은 제9조에 따라 지원할 수 있다.')]);
  const c = selfRefCollector();
  const meta = { name: o.name, mst: o.mst, link: o.link, department: '시험과' };
  c.add(o, meta);
  const groups = c.groups([]);
  assert.equal(groups.length, 1);
  assert.equal(selfRefCount(groups), 1);
  const base = { home: { org: '대전광역시', level: 'sido' }, date: '2026-10-20', ordinances: 1, citations: 0, issues: [], gaps: [], errors: [], summary: { high: 0, medium: 0, byType: {}, ordinancesHit: 0 } };
  const html = renderCheckupReport({ ...base, selfRefs: groups });
  const [it] = reportItems(html);
  assert.equal(reportItems(html).length, 1);
  assert.equal(it.b, 1); assert.equal(it.tags[0], '조례 안 인용'); assert.equal(it.attrs.depts, '시험과'); // 없는 조를 가리킨 것은 ‘고쳐야 할 것’
  assert.match(it.prob, /이 자치법규의 제9조를 가리키는데, 그 조는 없거나 삭제된 조입니다/);
  assert.match(it.basis, /가리킨 곳 제9조/);
  assert.match(it.html, /원문 보기/);
  assert.match(it.basis, /시장은 제9조에 따라 지원할 수 있다/);
  assert.deepEqual(reportCounts(html), { 1: 1, 2: 0, 3: 0 });
  assert.equal(reportItems(renderCheckupReport({ ...base, selfRefs: [] })).length, 0);
  assert.equal(reportItems(renderCheckupReport(base)).length, 0); // 예전 결과(칸 없음)
});

test('조 이동 연혁 메모 “[제10조에서 이동, 종전 제9조는 제8조로 이동 <…>]” 안의 조 번호는 인용이 아니다 — 서울시립대 운영위원회 규칙 제9조 꼴', () => {
  const o = ord([
    art(1, '목적', '이 규칙은 운영위원회에 필요한 사항을 정한다.'),
    art(9, '운영세칙', '이 규칙에 규정한 것 이외에 필요한 사항은 위원회의 의결을 거쳐 위원장이 정한다. [제10조에서 이동, 종전 제9조는 제8조로 이동 <2017.4.6.>]'),
  ]);
  assert.deepEqual(targets(selfRefsOf(o)), []);
});

test('낫표 없이 적은 법령(약칭 괄호가 낀 것)·“법 제 17조”는 이 조례의 조가 아니다 — 충북 장애인 평생교육·건강권 조례 꼴', () => {
  const o = ord([
    art(1, '목적', '이 조례는 평생교육법(이하 “법”이라 한다) 제20조의2에 따라 필요한 사항을 정한다.'),
    art(2, '사업', '법 제 17조에 따른 의료비 지원 사업을 한다.'),
    art(3, '설치', '이 규칙은 지방공무원법(이하 "법"이라 한다) 제30조의2의 규정에 의한 협의회를 정한다.'),
    art(4, '지원', '시장은 지원사업(이하 “사업”이라 한다) 제9조에 따라 지원한다.'),
  ]);
  assert.deepEqual(targets(selfRefsOf(o)), ['sure:제9조'], '법령 이름이 아닌 말 뒤의 없는 조는 그대로 잡는다');
});

test('조 없이 부른 법령에 이어 적은 조는 “틀림”이 아니라 확인으로 — 충북 산야초연구센터 조례 제12조', () => {
  const o = ord([
    art(1, '목적', '이 조례는 시험을 위한 것이다.'),
    art(2, '여비', '여비지급은 「공무원여비규정」에 따라 센터장은 제1조, 연구원은 제30조에 따른다.'),
    art(3, '지원', '「가나법」에 따라 등록한다. 시장은 제9조에 따라 지원한다.'),
  ]);
  const items = selfRefsOf(o);
  assert.deepEqual(targets(items), ['check:제30조', 'sure:제9조']);
  assert.match(items[0].reason, /법령의 조문을 가리킨 것일 수도/);
});

test('앞 조 끝에 붙어 온 다음 조의 제목은 “없는 조” 인용이 아니다 — 충북 주거 기본 조례 제8조 꼴', () => {
  const o = ord([
    art(1, '목적', '이 조례는 시험을 위한 것이다.'),
    art(2, '간사', '① 위원회에 간사를 둔다.② 간사는 담당 과장이 된다.제3조(위원의 제척·기피) ① 위원은 심의에서 제척된다.'),
    art(4, '준용', '제3조제1항을 준용한다. 이 경우 제9조(수당)는 제외한다.'),
  ]);
  assert.deepEqual(targets(selfRefsOf(o)), ['sure:제9조'], '바로 다음 번호가 아닌 조는 그대로 없는 조');
});
