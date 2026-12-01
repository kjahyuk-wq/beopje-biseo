// 조례 건강검진 — 인용 모으기·조문 위치 확인·위임 공백 규칙 (API 없이)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems, reportCounts } from './_report.js';
import { citedLaws } from '../src/impact/citations.js';
import { checkLoc, delegations, topicTerms, clauseTerms, mandatedIn, baseMayFor, listedMay, successorsOf, locText, goneLawKind, committeesOf, committeeMatch } from '../src/checkup/index.js';
import { resolveHome } from '../src/home.js';

const ORD = { articles: [
  { label: '제1조', title: '목적', text: '이 조례는 「국가정보화 기본법」 제15조 및 같은 법 시행령 제12조에 따라 필요한 사항을 정한다.' },
  { label: '제2조', title: '정의', text: '“시설”이란 「공연법」(이하 “법”이라 한다) 제2조제4호 및 제5호의 시설을 말한다. 법 제10조부터 제12조까지의 사항은 「대전광역시 위원회 설치 및 운영 조례」에 따른다.' },
] };

test('건강검진: 조례가 인용한 법령을 모두 모은다 — 같은 법 시행령·약칭·범위·자치법규', () => {
  const c = citedLaws(ORD);
  const brief = c.map((x) => `${x.display}:${x.locs.map(locText).join(',')}`);
  assert.deepEqual(brief, [
    '국가정보화 기본법:제15조',
    '국가정보화 기본법 시행령:제12조',
    '공연법:제2조제4호,제2조제5호',
    '공연법:제10조,제11조,제12조',
    '대전광역시 위원회 설치 및 운영 조례:',
  ]);
});

const LAW = { structure: {
  '2-0': { deleted: false, title: '정의', hangs: { 0: ['1', '2', '3', '3의2'] } },
  '5-0': { deleted: false, title: '허가', hangs: { 1: [], 2: ['1', '2'] } },
  '7-0': { deleted: true, title: '', hangs: {} },
} };
const L = (jo, hang = 0, ho = 0, hoSub = 0) => ({ jo, joSub: 0, hang, ho, hoSub, mok: 0 });

test('건강검진: 인용 위치 확인 — 없는 조·삭제된 조·없는 항·호, 항 없는 호 인용', () => {
  assert.equal(checkLoc(LAW, L(2, 0, 3, 2)), null);
  assert.equal(checkLoc(LAW, L(2, 0, 4)), 'missingPart');
  assert.equal(checkLoc(LAW, L(9)), 'missingArticle');
  assert.equal(checkLoc(LAW, L(7)), 'deletedArticle');
  assert.equal(checkLoc(LAW, L(5, 3)), 'missingPart');
  assert.equal(checkLoc(LAW, L(5, 2, 2)), null);
  assert.equal(checkLoc(LAW, L(5, 0, 2)), null); // “제5조제2호” — 어느 항이든 제2호가 있으면 맞음
});

test('건강검진: 위임 공백은 “조례로 정한다/정하여야 한다”만, 우리 단계에 해당하는 것만', () => {
  const law = { articles: [
    { jo: 22, joSub: 0, label: '제22조', title: '지역문화진흥기금의 조성', text: '⑤ 지역문화진흥기금의 조성ㆍ용도 및 운용 등에 관하여 필요한 사항은 조례로 정한다.' },
    { jo: 7, joSub: 0, label: '제7조', title: '관리자', text: '다만, 조례로 정하는 바에 따라 둘 이상의 사업에 대하여는 관리자를 1명만 둘 수 있다.' },
    { jo: 9, joSub: 0, label: '제9조', title: '자치구 위원회', text: '자치구 위원회의 운영에 필요한 사항은 시ㆍ군ㆍ구의 조례로 정한다.' },
    { jo: 126, joSub: 0, label: '제126조', title: '수리계', text: '② 수리계의 조직과 운영에 필요한 사항은 농림축산식품부령으로 정하는 기준에 따라 시ㆍ군 또는 광역시 자치구의 조례로 정한다.' },
    { jo: 13, joSub: 0, label: '제13조', title: '아동복지전담공무원', text: '② 그 임용 등에 필요한 사항은 해당 시ㆍ도 및 시ㆍ군ㆍ구의 조례로 정한다.' },
  ] };
  const d = delegations(law, resolveHome('대전광역시'));
  assert.deepEqual(d.map((x) => x.label), ['제22조', '제13조']);
  assert.deepEqual(delegations(law, resolveHome('대전광역시 유성구')).map((x) => x.label), ['제22조', '제9조', '제126조', '제13조']);
  assert.deepEqual(topicTerms('시ㆍ도지정문화유산의 지정 등'), ['지정문화유산']);
  assert.deepEqual(topicTerms('지역문화진흥기금의 조성'), ['지역문화진흥기금']);
  assert.deepEqual(topicTerms('설치 및 운영'), []);
});

test('건강검진: 나머지 위임(“그 밖에”, “규정한 사항 외에”)은 절 맨 앞일 때만, 둘 수 있는 기관은 조건부, 한 문장 두 위임은 조례 쪽 주제어', () => {
  const law = { articles: [
    // 소방기본법 제5조 — 괄호 속 “말한다.”에서 문장이 끊겨도 “설립하여 운영할 수 있다”를 읽는다
    { jo: 5, joSub: 0, label: '제5조', title: '소방박물관 등의 설립과 운영', text: '① 소방청장은 소방박물관을, 시ㆍ도지사는 소방체험관(화재 현장에서의 피난 등을 체험할 수 있는 체험관을 말한다. 이하 이 조에서 같다)을 설립하여 운영할 수 있다.\n② 제1항에 따른 소방박물관의 설립과 운영에 필요한 사항은 행정안전부령으로 정하고, 소방체험관의 설립과 운영에 필요한 사항은 행정안전부령으로 정하는 기준에 따라 시ㆍ도의 조례로 정한다.' },
    // 청소년복지 지원법 시행령 제14조 — 나머지 위임
    { jo: 14, joSub: 0, label: '제14조', title: '청소년상담복지센터의 설치 등', text: '⑤ 제1항부터 제4항까지에서 규정한 사항 외에 청소년상담복지센터의 설치ㆍ운영에 필요한 사항은 해당 지방자치단체의 조례로 정한다.' },
    // “그 밖에”가 절 중간 — 나머지 위임이 아니다
    { jo: 20, joSub: 0, label: '제20조', title: '진흥기금', text: '② 진흥기금의 조성ㆍ운용과 그 밖에 필요한 사항은 해당 지방자치단체의 조례로 정한다.' },
    // 앞 절의 “그 밖에”는 위임과 무관 — 조례로 넘긴 절은 “위원회의 구성ㆍ운영”
    { jo: 30, joSub: 0, label: '제30조', title: '지역진흥위원회', text: '① 지역 진흥과 그 밖에 필요한 사항을 심의하기 위하여 시ㆍ도에 지역진흥위원회를 두며, 위원회의 구성ㆍ운영에 필요한 사항은 조례로 정한다.' },
  ] };
  const d = Object.fromEntries(delegations(law, resolveHome('대전광역시')).map((x) => [x.label, x]));
  assert.deepEqual(d['제5조'].terms, ['소방체험관']);
  assert.equal(d['제5조'].optional, true);
  assert.equal(d['제14조'].residual, true);
  assert.equal(d['제14조'].optional, true);
  assert.equal(d['제20조'].residual, false);
  assert.equal(d['제20조'].optional, false);
  assert.equal(d['제30조'].residual, false);
  assert.equal(d['제30조'].optional, false);
  assert.deepEqual(clauseTerms('소방박물관 등의 설립과 운영', '소방박물관의 사항은 부령으로 정하고, 소방체험관의 설립과 운영에 필요한 사항은 시ㆍ도의 조례로 정한다.'), ['소방체험관']);
});

test('건강검진: 시·도 의무를 시·군·구 “설치할 수 있다”로 내리지 않음, 회의·지원 “할 수 있다”는 조건 아님, “규정된 사항 외에”도 나머지 위임', () => {
  const law = { articles: [
    { jo: 28, joSub: 0, label: '제28조', title: '그린리모델링기금의 조성 등', text: '① 시ㆍ도지사는 그린리모델링기금을 설치하여야 하고, 시장ㆍ군수ㆍ구청장은 조례로 정하는 바에 따라 기금을 설치할 수 있다.\n③ 그린리모델링기금의 조성ㆍ운용 등에 필요한 사항은 해당 지방자치단체의 조례로 정한다.' },
    { jo: 40, joSub: 0, label: '제40조', title: '지역아동보호센터', text: '① 시ㆍ도에 지역아동보호센터를 둔다.\n② 국가는 지역아동보호센터의 운영에 필요한 비용의 일부를 지원할 수 있다.\n③ 지역아동보호센터의 운영에 필요한 사항은 조례로 정한다.' },
    { jo: 41, joSub: 0, label: '제41조', title: '시민고충처리위원회', text: '③ 이 법에 규정된 사항 외에 시민고충처리위원회의 조직 및 운영에 관하여 필요한 사항은 해당 지방자치단체의 조례로 정한다.' },
    { jo: 42, joSub: 0, label: '제42조', title: '지역진흥위원회', text: '① 시ㆍ도에 지역진흥위원회를 두며, 그 밖에 위원회의 구성ㆍ운영에 필요한 사항은 조례로 정한다.' },
    { jo: 43, joSub: 0, label: '제43조', title: '지역지원센터', text: '① 시ㆍ도지사는 제1항에서 정한 사항 외에 지역지원센터를 설치하여야 하고 지역지원센터의 운영에 필요한 사항은 조례로 정한다.' },
  ] };
  const d = Object.fromEntries(delegations(law, resolveHome('대전광역시')).map((x) => [x.label, x]));
  assert.equal(d['제28조'].optional, false); // 시·도는 의무
  assert.equal(d['제40조'].optional, false); // 국가 비용 지원은 센터를 둘지 말지가 아니다
  assert.equal(d['제41조'].residual, true);
  assert.equal(d['제42조'].residual, true);
  assert.equal(d['제43조'].residual, false); // 사이에 “설치하여야”가 낀 것은 나머지 위임이 아니다
  // 법령이 그 기관을 둔다고 했는지: 괄호·줄임말·“설치한다”도
  assert.equal(mandatedIn(['① 시ㆍ도에 혁신도시발전위원회(이하 “발전위원회”라 한다)를 둔다.'], ['혁신도시발전위원회']), true);
  assert.equal(mandatedIn(['① 지방자치단체는 의정비심의위원회(이하 “의정비심의회”라 한다)를 설치한다.'], ['의정비심의회']), true);
  assert.equal(mandatedIn(['① 시ㆍ도에 지역진흥위원회를 두며, 그 밖에 위원회의 구성ㆍ운영에 필요한 사항은 조례로 정한다.'], ['지역진흥위원회']), true);
  assert.equal(mandatedIn(['① 시ㆍ도지사는 아동학대사례판단위원회를 둘 수 있다.'], ['아동학대사례판단위원회']), false);
});

test('건강검진: 조건부·나머지 위임·“둔다” 판정의 틀리기 쉬운 문장들 (3차 검토)', () => {
  const art = (label, title, text) => ({ jo: Number(label.match(/\d+/)[0]), joSub: 0, label, title, text });
  const law = { articles: [
    art('제1조', '지역지원센터', '① 시ㆍ도지사는 지역지원센터, 그 밖의 시설을 설치할 수 있다.\n② 지역지원센터의 운영에 필요한 사항은 조례로 정한다.'), // A1 나열 쉼표
    art('제2조', '광역지원센터', '① 시ㆍ도지사는 광역지원센터(「가법」 제2조제1호, 제2호에 따른 시설을 말한다)를 설치할 수 있다.\n② 광역지원센터의 운영에 필요한 사항은 조례로 정한다.'), // A2 괄호 속 쉼표
    art('제3조', '통행료', '① 시ㆍ도지사는 통행료를 부과ㆍ징수할 수 있다.\n② 통행료의 금액과 징수 방법은 조례로 정한다.'), // B1
    art('제4조', '청년지원센터', '① 시ㆍ도에 청년지원센터를 설치ㆍ운영하여야 한다. 국가는 청년지원센터의 운영에 드는 비용의 일부를 지원할 수 있다. 청년지원센터의 운영에 필요한 사항은 조례로 정한다.'), // C1
    art('제5조', '도시재생위원회', '① 시ㆍ도에 도시재생위원회를 둔다. 이 경우 회의는 연 1회 개최하되 추가로 개최할 수 있으며, 도시재생위원회의 구성ㆍ운영에 필요한 사항은 조례로 정한다.'), // C2
    art('제6조', '지역복지센터', '③ 그 밖에 지역복지센터의 설치, 운영 및 관리에 필요한 사항은 조례로 정한다.'), // D1
    art('제7조', '아동위원', '③ 그 밖에 아동위원의 구성ㆍ운영에 관한 사항은 조례로 정한다.'), // D2
    art('제8조', '주민협의체', '③ 그 밖에 주민협의체의 운영에 필요한 세부적인 사항은 조례로 정한다.'), // D3
    art('제9조', '마을지원단', '④ 제1항, 제2항에서 규정한 사항 외에 마을지원단의 운영에 필요한 사항은 조례로 정한다.'), // D5
  ] };
  const d = Object.fromEntries(delegations(law, resolveHome('대전광역시')).map((x) => [x.label, x]));
  assert.equal(d['제1조'].optional, true);
  assert.equal(d['제2조'].optional, true);
  assert.equal(d['제3조'].optional, true);
  assert.equal(d['제4조'].optional, false); // 국가 비용 지원은 센터를 둘지가 아니다
  assert.equal(d['제5조'].optional, false); // 회의 추가 개최도
  for (const k of ['제6조', '제7조', '제8조', '제9조']) assert.equal(d[k].residual, true, k);
  // “둔다”는 그 기관이 목적어일 때만
  const youth = ['① 지방자치단체는 청소년상담복지센터를 설치ㆍ운영할 수 있다.', '① 청소년상담복지센터에는 센터장 1명을 두고, 상담 업무를 담당하는 직원을 두며, 그 밖에 필요한 직원을 둘 수 있다.'];
  assert.equal(mandatedIn(youth, ['청소년상담복지센터']), false);
  assert.equal(mandatedIn(['① 지역필수업무위원회(이하 “위원회”라 한다)를 둘 수 있다.', '① 고용노동부에 위원회를 둔다.'], ['지역필수업무위원회']), false); // M1 흔한 줄임말
  assert.equal(mandatedIn(['① 지역발전기금은 다음 각 호의 재원으로 조성한다.'], ['지역발전기금']), false); // M2 기금을 두는 문장이 아님
  assert.equal(mandatedIn(['① 시ㆍ도지사는 지역평가위원회를 둘 수 있으며, 위원회에 위원장 1명을 둔다.'], ['지역평가위원회']), false); // M3
  assert.equal(mandatedIn(['① 지역협력위원회의 업무를 지원하기 위하여 지원단을 둔다.'], ['지역협력위원회']), false); // M4
  assert.equal(mandatedIn(['① 시ㆍ도에 혁신도시발전위원회(이하 “발전위원회”라 한다)를 둔다.'], ['발전위원회']), true); // 흔하지 않은 줄임말은 원래 이름으로 찾는다
  assert.equal(mandatedIn(['① 시ㆍ도지사는 지역진흥위원회를 구성ㆍ운영한다.'], ['지역진흥위원회']), true);
});

test('건강검진: 긴 주어·쉼표 없는 주어 바뀜, 줄임말만 적힌 항, 두 단계가 섞인 “둔다” (4차 검토)', () => {
  const art = (label, title, text) => ({ jo: Number(label.match(/\d+/)[0]), joSub: 0, label, title, text });
  const law = { articles: [
    art('제1조', '지역진흥기금', '① 시ㆍ도지사는 지역진흥기금을 설치하여야 하고, 특별자치시장ㆍ특별자치도지사 및 시장ㆍ군수ㆍ구청장은 조례로 정하는 바에 따라 지역진흥기금을 설치할 수 있다.\n② 지역진흥기금의 운용에 필요한 사항은 해당 지방자치단체의 조례로 정한다.'), // S1
    art('제2조', '지역발전기금', '① 시ㆍ도지사는 지역발전기금을 설치하여야 하며 시장ㆍ군수ㆍ구청장은 조례로 정하는 바에 따라 지역발전기금을 설치할 수 있다.\n② 지역발전기금의 운용에 필요한 사항은 해당 지방자치단체의 조례로 정한다.'), // S3
    art('제3조', '지역아동보호센터', '① 시ㆍ도지사는 지역아동보호센터(이하 “센터”라 한다)를 설치ㆍ운영하여야 한다. 국가는 센터의 운영에 필요한 비용의 일부를 지원할 수 있다. 센터의 운영에 필요한 사항은 조례로 정한다.'), // H1
    art('제4조', '지역협의위원회', '① 시ㆍ도에 지역협의위원회(이하 “위원회”라 한다)를 둔다. 이 경우 회의는 추가로 개최할 수 있으며, 위원회의 구성ㆍ운영에 필요한 사항은 조례로 정한다.'), // H2
    art('제5조', '소방체험관', '① 시ㆍ도지사는 소방체험관(이하 “체험관”이라 한다)을 설립하여 운영할 수 있다.\n② 체험관의 운영에 필요한 사항은 시ㆍ도의 조례로 정한다.'), // 줄임말 항에서도 조건부
    art('제6조', '체험시설', '① 시ㆍ도지사는 체험할 수 있는 시설을 갖춘 안전체험시설을 설치할 수 있다.\n② 안전체험시설의 운영에 필요한 사항은 조례로 정한다.'), // “있는 ”은 주어가 아니다
  ] };
  const d = Object.fromEntries(delegations(law, resolveHome('대전광역시')).map((x) => [x.label, x]));
  assert.equal(d['제1조'].optional, false);
  assert.equal(d['제2조'].optional, false);
  assert.equal(d['제3조'].optional, false);
  assert.equal(d['제4조'].optional, false);
  assert.equal(d['제5조'].optional, true);
  assert.equal(d['제6조'].optional, true);
  // 두 단계가 섞여도 “둔다”는 문장이 있으면 둔 것
  assert.equal(mandatedIn(['① 시ㆍ도에 지역진흥위원회를 둔다.\n② 시ㆍ군ㆍ구에 지역진흥위원회를 둘 수 있다.'], ['지역진흥위원회']), true); // P1
  assert.equal(mandatedIn(['① 시ㆍ도지사는 지역진흥기금을 설치하여야 하고, 시장ㆍ군수ㆍ구청장은 조례로 정하는 바에 따라 지역진흥기금을 설치할 수 있다.'], ['지역진흥기금']), true); // P2
  assert.equal(mandatedIn(['① 시ㆍ도지사는 육아종합지원센터를 설치ㆍ운영하여야 한다. 다만, 육아종합지원센터는 법인으로 설치할 수 있다.'], ['육아종합지원센터']), true); // P3
  assert.equal(mandatedIn(['① 시ㆍ도에 지역진흥위원회 및 지역발전위원회를 둔다.'], ['지역진흥위원회']), true); // N1 나열
  assert.equal(mandatedIn(['① 지역진흥위원회는 시ㆍ도지사 소속으로 둔다.'], ['지역진흥위원회']), true); // N3 주어
  assert.equal(mandatedIn(['① 시ㆍ도는 공단을 설립한다.'], ['공단']), true); // K1 주제어가 “공단”뿐
});

test('건강검진: 나열한 주어·단독 “국가는”·줄임말 글자 경계·글자 포함 “둔다” (5차 검토)', () => {
  const art = (label, title, text) => ({ jo: Number(label.match(/\d+/)[0]), joSub: 0, label, title, text });
  const law = { articles: [
    // 주택법 제75조 — “시ㆍ도지사, 시장ㆍ군수ㆍ구청장은”은 한 주어의 나열
    art('제75조', '리모델링 지원센터의 설치ㆍ운영', '① 시ㆍ도지사, 시장ㆍ군수ㆍ구청장은 리모델링의 원활한 추진을 지원하기 위하여 리모델링 지원센터를 설치하여 운영할 수 있다.\n③ 리모델링 지원센터의 조직, 인원 등 리모델링 지원센터의 설치ㆍ운영에 필요한 사항은 지방자치단체의 조례로 정한다.'),
    // 산림보호법 제17조 — 넷을 나열한 주어
    art('제17조', '산림보호원', '① 산림청장, 시ㆍ도지사, 시장ㆍ군수ㆍ구청장 또는 지방산림청장은 산림보호를 위하여 산림보호원을 둘 수 있다.\n③ 산림보호원의 운영에 필요한 사항은 조례로 정한다.'),
    // N-h 줄임말 “센터”가 “아동학대상담센터” 안의 글자에 걸리지 않게
    art('제20조', '지역아동보호센터', '① 시ㆍ도지사는 지역아동보호센터(이하 “센터”라 한다)를 설치ㆍ운영하여야 한다.\n② 시ㆍ도지사는 아동학대상담센터를 설치할 수 있다.\n③ 센터의 운영에 필요한 사항은 조례로 정한다.'),
    // N-i 단독 “국가는”은 우리 몫이 아니다
    art('제21조', '지역지원센터', '① 시ㆍ도지사는 지역지원센터를 설치ㆍ운영하여야 한다.\n② 국가는 지역지원센터를 직접 설치할 수 있다.\n③ 지역지원센터의 운영에 필요한 사항은 조례로 정한다.'),
    // 주제어가 두 글자뿐이면 예전처럼 항 전체로
    art('제47조', '요금', '③ 요금을 부과ㆍ징수할 수 있으며, 요금의 금액은 조례로 정한다.'),
  ] };
  const d = Object.fromEntries(delegations(law, resolveHome('대전광역시')).map((x) => [x.label, x]));
  assert.equal(d['제75조'].optional, true);
  assert.equal(d['제17조'].optional, true);
  assert.equal(d['제20조'].optional, false);
  assert.equal(d['제21조'].optional, false);
  assert.equal(d['제47조'].optional, true);
  // 이름 앞에 다른 글자(“중앙”, “국가”)가 붙은 기관의 “둔다”에 걸리지 않음 — 단계 머리말은 괜찮음
  assert.equal(mandatedIn(['① 국무총리 소속으로 중앙진흥위원회를 둔다.', '① 시ㆍ도지사는 지역진흥위원회(이하 “위원회”라 한다)를 둘 수 있다.'], ['지역진흥위원회']), false); // M5
  assert.equal(mandatedIn(['① 국가문해교육센터를 둔다.', '① 시ㆍ도지사는 시ㆍ도문해교육센터를 설치하거나 지정할 수 있다.'], ['문해교육센터']), false);
  assert.equal(mandatedIn(['① 시ㆍ도에 시ㆍ도문해교육센터를 둔다.'], ['문해교육센터']), true);
  assert.equal(mandatedIn(['① 시ㆍ도지사는 지역지원센터를 설치하되, 그 운영은 위탁할 수 있다.'], ['지역지원센터']), true); // 설치하되
});

test('건강검진: 자치구 몫이 아닌 위임, 그 시설·제도를 둔 곳만의 위임, “시ㆍ군ㆍ자치구” 제목 머리말 (전국 점검)', () => {
  const art = (label, title, text) => ({ jo: Number(label.match(/\d+/)[0]), joSub: 0, label, title, text });
  const law = { articles: [
    art('제12조', '녹지활용계약', '③ 녹지활용계약의 체결 등에 필요한 사항은 대통령령으로 정하는 바에 따라 특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도ㆍ시 또는 군의 조례로 정한다.'),
    art('제24조', '건축지도원', '④ 건축지도원의 지정 절차, 보수 기준 등에 관하여 필요한 사항은 건축조례로 정한다.'),
    art('제82조', '그 밖의 용도지구안에서의 건축제한', '그 밖의 용도지구안에서의 건축제한에 관하여는 그 용도지구지정의 목적 달성에 필요한 범위안에서 특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도ㆍ시 또는 군의 도시ㆍ군계획조례로 정한다.'),
    art('제126조', '수리계', '② 수리계의 조직과 운영에 필요한 사항은 시ㆍ군 또는 광역시 자치구의 조례로 정한다.'),
    art('제49조', '공영터미널의 설치ㆍ운영', '② 제1항에 따라 시장ㆍ군수가 직접 설치하는 터미널을 관리ㆍ운영 등을 하는 데에 필요한 사항은 해당 지방자치단체의 조례로 정한다.'),
    art('제13조', '대한민국체육상 등', '③ 지방자치단체가 법 제14조제2항에 따라 시행하는 표창제도에 관하여 필요한 사항은 조례로 정한다.'),
  ] };
  const gu = delegations(law, resolveHome('대전광역시 유성구')).map((x) => x.label);
  assert.ok(!gu.includes('제12조') && !gu.includes('제24조') && !gu.includes('제82조'));
  assert.ok(gu.includes('제126조')); // “광역시 자치구의 조례”는 자치구 몫
  const city = Object.fromEntries(delegations(law, resolveHome('경기도 수원시')).map((x) => [x.label, x]));
  assert.ok(city['제12조'] && city['제24조']); // 시·군에는 그대로
  assert.equal(city['제49조'].optional, true);
  assert.equal(city['제13조'].optional, true);
  assert.deepEqual(topicTerms('시ㆍ군ㆍ자치구평생교육협의회'), ['평생교육협의회']);
});

test('건강검진: 괄호 속에서 이름을 붙인 기관도 “설치할 수 있다”를 읽음 (사회보장급여법 제42조)', () => {
  const text = '① 특별자치시장 및 시장ㆍ군수ㆍ구청장은 관련 조직 등을 마련하여야 하며, 필요한 경우에는 사회보장에 관한 사무를 전담하는 기구(이하 “사회보장사무 전담기구”라 한다)를 별도로 설치할 수 있다.\n③ 사회보장사무 전담기구의 사무 범위, 조직 및 운영 등에 필요한 사항은 해당 특별자치시 및 시ㆍ군ㆍ구의 조례로 정한다.';
  const [d] = delegations({ articles: [{ jo: 42, joSub: 0, label: '제42조', title: '사회보장사무 전담기구', text }] }, resolveHome('경기도 수원시'));
  assert.equal(d.optional, true);
});

test('건강검진: “체결할 수 있다”·“구성할 수 있다”는 조건, “시장 또는 군수는” 주어는 군 몫, 시만 적은 위임은 군 몫 아님 (현장 검토)', () => {
  const art = (label, title, text) => ({ jo: Number(label.match(/\d+/)[0]), joSub: 0, label, title, text });
  const law = { articles: [
    art('제12조', '녹지활용계약', '① 특별시장ㆍ광역시장ㆍ특별자치시장ㆍ특별자치도지사ㆍ시장 또는 군수는 필요한 경우에는 토지의 소유자와 계약(이하 “녹지활용계약”이라 한다)을 체결할 수 있다.\n③ 녹지활용계약의 체결 등에 필요한 사항은 특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도ㆍ시 또는 군의 조례로 정한다.'),
    art('제11조', '도시녹화계획', '① 공원녹지기본계획 수립권자는 도시녹화계획을 수립하여야 한다.\n④ 도시녹화계획의 수립기준과 그 밖에 필요한 사항은 대통령령으로 정하는 바에 따라 특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도 또는 시의 조례로 정한다.'),
    art('제46조', '헌혈추진협의회의 구성', '① 시ㆍ도지사 또는 시장ㆍ군수ㆍ구청장은 지역사회의 주민이 참여하는 헌혈추진협의회를 구성할 수 있다.\n② 제1항에 따른 헌혈추진협의회의 구성 및 운영 등에 필요한 사항은 해당 특별시ㆍ광역시ㆍ특별자치시ㆍ도ㆍ특별자치도 또는 시ㆍ군ㆍ구의 조례로 정한다.'),
  ] };
  const gun = Object.fromEntries(delegations(law, resolveHome('충청북도 괴산군')).map((x) => [x.label, x]));
  assert.equal(gun['제12조'].optional, true);
  assert.equal(gun['제11조'], undefined); // 시만 적은 위임
  assert.equal(gun['제46조'].optional, true);
  const city = Object.fromEntries(delegations(law, resolveHome('충청북도 충주시')).map((x) => [x.label, x]));
  assert.equal(city['제11조'].optional, false);
});

test('건강검진: 그 기관이 목적어일 때만 “할 수 있다”, 마침표 뒤 주어, 법령 여럿을 보는 규칙 (6차 검토)', () => {
  const art = (label, title, text) => ({ jo: Number(label.match(/\d+/)[0]), joSub: Number(label.match(/의(\d+)/)?.[1] ?? 0), label, title, text });
  const law = { articles: [
    art('제1조', '지역진흥위원회', '① 시ㆍ도에 지역진흥위원회(이하 “위원회”라 한다)를 둔다.\n② 위원회는 필요하면 분과위원회를 구성할 수 있다.\n③ 위원회의 구성ㆍ운영에 필요한 사항은 조례로 정한다.'), // G1
    art('제2조', '지역발전위원회', '① 시ㆍ도에 지역발전위원회를 둔다.\n② 지역발전위원회는 소위원회를 둘 수 있다.\n③ 지역발전위원회의 운영에 필요한 사항은 조례로 정한다.'), // G3
    art('제3조', '지역지원센터', '① 시ㆍ도지사는 지역지원센터를 설치하여야 한다. 시장 또는 군수는 지역지원센터를 설치할 수 있다.\n② 지역지원센터의 운영에 필요한 사항은 조례로 정한다.'), // S4
    art('제4조', '청년센터', '① 시ㆍ도지사는 청년센터를 직접 설치ㆍ운영하여야 하며, 그 운영에 필요한 사항은 조례로 정한다.'), // L1
  ] };
  const d = Object.fromEntries(delegations(law, resolveHome('대전광역시')).map((x) => [x.label, x]));
  for (const k of ['제1조', '제2조', '제3조', '제4조']) assert.equal(d[k].optional, false, k);
  // 근거 본법 조항: 다른 기관(진흥원협의회)의 “둘 수 있다”에 걸리지 않음, 지역안전협의회는 “구성ㆍ운영할 수 있다”
  const lifelong = [art('제20조', '시ㆍ도평생교육진흥원', '① 시ㆍ도지사는 시ㆍ도평생교육진흥원을 설치 또는 지정ㆍ운영하여야 한다.\n③ 시ㆍ도평생교육진흥원 간의 협력을 위하여 전국시ㆍ도평생교육진흥원협의회를 둘 수 있다.')];
  assert.equal(baseMayFor(lifelong, ['20-0-'], ['평생교육진흥원'], resolveHome('대전광역시')), false);
  const disaster = [art('제66조의11', '지역축제 개최 시 안전관리조치', '⑥ 지방자치단체의 장은 필요한 경우 관계 기관ㆍ단체 등이 참여하는 지역안전협의회를 구성ㆍ운영할 수 있다.')];
  assert.equal(baseMayFor(disaster, ['66-11-6'], ['지역안전협의회'], resolveHome('경기도 수원시')), true);
  // 다른 조의 목록: “다음 각 호의 … 두어 운영할 수 있다”만, 의무가 섞인 머리는 아님
  assert.equal(listedMay(['② 시장ㆍ군수ㆍ구청장은 필요하면 자신이 설치하는 건축위원회에 다음 각 호의 전문위원회를 두어 운영할 수 있다.\n1. 건축분쟁전문위원회\n2. 건축민원전문위원회(시ㆍ도 및 시ㆍ군ㆍ구에 설치하는 건축위원회에 한정한다)'], ['건축민원전문위원회']), true);
  assert.equal(listedMay(['① 공동수신설비를 설치할 수 있다. 다만, 다음 각 호의 건축물에는 설치하여야 한다.\n1. 공동주택\n2. 지역방송센터'], ['지역방송센터']), false);
  // 통합해 두는 새 기관
  assert.deepEqual(successorsOf(['① 건강가정지원센터(이하 “센터”라 한다)를 설치ㆍ운영하여야 한다.', '① 국가 및 지방자치단체는 센터와 다문화가족지원센터를 통합하여 가족센터를 설치ㆍ운영할 수 있다.'], ['건강가정지원센터']), ['가족센터']);
  assert.deepEqual(successorsOf(['① 시ㆍ도지사는 아동보호센터와 학대예방센터를 통합하여 하나의 아동보호전문기관을 설치할 수 있다.'], ['아동보호센터']), ['아동보호전문기관']);
});

test('건강검진: 그 이름이 “~로” 자리에 오는 “지정할 수 있다”도 조건 (공동주택관리법 제86조의2)', () => {
  const art = (label, title, text) => ({ jo: Number(label.match(/\d+/)[0]), joSub: 0, label, title, text });
  const law = { articles: [
    art('제86조', '지역공동주택관리지원센터', '① 지방자치단체의 장은 공동주택관리에 전문성을 가진 기관 또는 단체를 지역공동주택관리지원센터(이하 이 조에서 “지역센터”라 한다)로 지정할 수 있다.\n④ 지역센터의 지정 및 운영 등에 필요한 사항은 지방자치단체의 조례로 정한다.'),
    art('제13조', '전통상업보존구역의 지정', '① 시장ㆍ군수ㆍ구청장은 전통시장의 경계로부터 1킬로미터 이내의 범위에서 해당 지방자치단체의 조례로 정하는 지역을 전통상업보존구역으로 지정할 수 있다.\n④ 전통상업보존구역의 범위, 지정 절차 등에 관하여 필요한 사항은 해당 지방자치단체의 조례로 정한다.'),
  ] };
  const d = Object.fromEntries(delegations(law, resolveHome('경기도 수원시')).map((x) => [x.label, x]));
  assert.equal(d['제86조'].optional, true);
  assert.equal(d['제13조'].optional, true);
});

test('건강검진: 조건 문형 — 지정형·등을·이나·주어형, 괄호 뒤 조사, 띄어 쓴 이름, 의무 동사·다른 목적어 차단 (7차 검토)', () => {
  const art = (label, title, text) => ({ jo: Number(label.match(/\d+/)[0]), joSub: 0, label, title, text });
  const opt = (title, text, org = '경기도 수원시') => delegations({ articles: [art('제1조', title, text)] }, resolveHome(org))[0]?.optional;
  // 되돌림이었던 것 — 조건부여야
  assert.equal(opt('지역센터', '① 시장은 공동주택 관리 전문 기관을 지역센터로 지정할 수 있다.\n② 지역센터의 운영에 필요한 사항은 조례로 정한다.'), true);
  assert.equal(opt('체육시설', '① 시장은 체육시설 등을 설치할 수 있다.\n② 체육시설의 운영에 필요한 사항은 조례로 정한다.'), true);
  assert.equal(opt('청소년센터', '① 시장은 청소년센터나 청소년수련관을 둘 수 있다.\n② 청소년센터의 운영에 필요한 사항은 조례로 정한다.'), true);
  assert.equal(opt('지역협의체', '① 지역협의체는 시ㆍ군ㆍ구에 둘 수 있다.\n② 지역협의체의 구성에 필요한 사항은 조례로 정한다.'), true);
  assert.equal(opt('보건ㆍ환경연구협의회', '① 시장은 보건ㆍ환경연구협의회(이하 “협의회”라 한다)를 구성하여 운영할 수 있다.\n② 협의회의 구성에 필요한 사항은 조례로 정한다.'), true);
  assert.equal(opt('식생활교육위원회', '① 시장은 식생활 교육 위원회를 둘 수 있다.\n② 식생활교육위원회의 운영에 필요한 사항은 조례로 정한다.'), true);
  // 의무여야 — 나열이 “하여야”를 건너뛰거나, “두고·설치하되” 뒤의 다른 “둘 수 있다”, 멀리 떨어진 다른 “부과할 수 있다”
  assert.equal(opt('지역지원센터', '① 시장은 지역지원센터, 그 밖에 시장이 정하는 시설을 설치하여야 하고 필요하면 분소를 둘 수 있다.\n② 지역지원센터의 운영에 필요한 사항은 조례로 정한다.'), false);
  assert.equal(opt('지역진흥위원회', '① 시에 지역진흥위원회를 두고, 위원회에 분과위원회를 둘 수 있다.\n② 지역진흥위원회의 운영에 필요한 사항은 조례로 정한다.'), false);
  assert.equal(opt('관리비', '① 관리비의 금액과 부과방법은 조례로 정한다.\n② 시장은 관리비를 부과함에 있어서는 묘지의 위치 등을 고려하여 사용자에 따라 달리 부과할 수 있다.'), false);
  // 제목 “…회의”의 “의”는 조사가 아님
  assert.deepEqual(topicTerms('지역대책본부회의'), ['지역대책본부회의']);
  // 시·군에서도 마침표 뒤 “시장 또는 군수는 … 설치할 수 있다”는 시·군 몫
  assert.equal(opt('지역지원센터', '① 시ㆍ도지사는 지역지원센터를 설치하여야 한다. 시장 또는 군수는 지역지원센터를 설치할 수 있다.\n② 지역지원센터의 운영에 필요한 사항은 조례로 정한다.'), true);
  // 목록 항목은 그 이름 하나일 때만
  assert.equal(listedMay(['② 필요하면 다음 각 호의 사업을 할 수 있다. 다음 각 호의 기관을 둘 수 있다.\n1. 지역지원센터 운영사업'], ['지역지원센터']), false);
});

test('정비안: 인용 문구를 띄어쓰기·가운뎃점 차이까지 찾아 수정 지시로, 오기는 뚜렷한 후보 하나일 때만', async () => {
  const { editsFor, fixFor, reasonFor, cautions } = await import('../src/checkup/fix.js');
  const st = { units: [
    { key: '제4조제2호', text: '“신ㆍ재생에너지”란 「신에너지 및 재생에너지 개발·이용·보급 촉진법」 제2조제1호의 신에너지를 말한다.' },
    { key: '제7조', text: '시장은 「신에너지 및 재생에너지 개발ㆍ이용ㆍ보급촉진법」에 따라 지원한다.' },
    { key: '제9조', text: '관계 없는 조문' },
  ] };
  const f = { from: '신에너지 및 재생에너지 개발ㆍ이용ㆍ보급 촉진법', to: '재생에너지 개발ㆍ이용ㆍ보급 촉진법', kind: 'renamed', locs: ['제2조제1호'] };
  const { edits, used } = editsFor(st, [f]);
  assert.deepEqual(edits.map((e) => [e.target, e.find]), [
    ['제4조제2호', '「신에너지 및 재생에너지 개발·이용·보급 촉진법」'],
    ['제7조', '「신에너지 및 재생에너지 개발ㆍ이용ㆍ보급촉진법」'],
  ]);
  assert.equal(edits[0].replace, '「재생에너지 개발ㆍ이용ㆍ보급 촉진법」');
  assert.equal(reasonFor('조례', used).reason, '「신에너지 및 재생에너지 개발ㆍ이용ㆍ보급 촉진법」이 「재생에너지 개발ㆍ이용ㆍ보급 촉진법」으로 제명이 변경됨에 따라 이 조례에서 인용하는 법령명을 현행 법령명으로 정비하려는 것임.');
  // 같은 법령의 삭제된 호를 인용하고 있으면 이름만 바꾸지 말라고 경고
  assert.match(cautions(used, [{ current: f.to, where: '제2조제1호' }])[0], /삭제되었거나 없습니다/);
  // 오기: 뚜렷한 후보 하나면 고치고, 둘 다 그럴듯하면 고치지 않는다
  assert.equal(fixFor({ type: 'notFound', law: '공공기관 운영에 관한 법률', similar: [{ name: '공공기관의 운영에 관한 법률', score: 0.86 }, { name: '공공기관의 정보공개에 관한 법률', score: 0.61 }] }).to, '공공기관의 운영에 관한 법률');
  assert.equal(fixFor({ type: 'notFound', law: '정부출연기관 등의 설립ㆍ운영 및 육성에 관한 법률', similar: [{ name: '정부출연연구기관 등의 설립ㆍ운영 및 육성에 관한 법률', score: 0.9 }, { name: '과학기술분야 정부출연연구기관 등의 설립ㆍ운영 및 육성에 관한 법률', score: 0.78 }] }), null);
});

test('건강검진: “1. 삭제”처럼 번호만 남은 호를 인용하면 삭제된 항·호', () => {
  const law = { structure: { '2-0': { deleted: false, title: '정의', hangs: { 0: ['1', '2'] }, deletedParts: ['0-1'] } } };
  assert.equal(checkLoc(law, { jo: 2, joSub: 0, hang: 0, ho: 1, hoSub: 0, mok: 0 }), 'deletedPart');
  assert.equal(checkLoc(law, { jo: 2, joSub: 0, hang: 0, ho: 2, hoSub: 0, mok: 0 }), null);
});

test('건강검진: 낫표 안의 「같은법 시행령」은 직전 법령의 시행령', () => {
  const c = citedLaws({ articles: [{ label: '제1조', title: '목적', text: '이 조례는 「공중화장실 등에 관한 법률」(이하 "법"이라 한다)과 「같은법 시행령」(이하 "영"이라 한다)에서 위임된 사항을 정한다.' }] });
  assert.deepEqual(c.map((x) => x.display), ['공중화장실 등에 관한 법률', '공중화장실 등에 관한 법률 시행령']);
});

test('일괄개정안: 제1조 목적·제2조 정비대상·부칙 유효기간·별표(연번|자치법규명|조ㆍ항ㆍ호|현행|개정|비고), 규칙은 “규칙과”', async () => {
  const { bulkDoc } = await import('../src/checkup/bulk.js');
  const row = (name, from, to, fixKind, note) => ({ ordinance: { name }, units: ['제2조'], from, to, fixKind, note, caution: null });
  const rows = [row('대전광역시 사무인계인수 규칙', '행정 효율과 협업 촉진에 관한 규정', '행정업무의 운영 및 혁신에 관한 규정', 'renamed', '제명 변경')];
  const d = bulkDoc(rows, '규칙', resolveHome('대전광역시'));
  assert.equal(d.title, '대전광역시 법령 제명 변경 등 반영을 위한 1개 규칙 일괄개정규칙안');
  assert.equal(d.numberLine, '대전광역시규칙 제        호');
  assert.equal(d.lines[1], '제2조(정비대상) 정비대상 규칙과 그 내용은 별표와 같다.');
  assert.match(d.addenda[1], /^제2조\(유효기간\) 이 규칙은 공포 후 1개월까지 효력을 가진다\.$/);
  assert.deepEqual(d.annex.rows[0], ['연번', '자치법규명', '조ㆍ항ㆍ호', '현  행', '개  정', '비 고']);
  assert.deepEqual(d.annex.rows[1], ['1', '대전광역시 사무인계인수 규칙', '제2조', '「행정 효율과 협업 촉진에 관한 규정」', '「행정업무의 운영 및 혁신에 관한 규정」', '제명 변경']);
  // 도 소속 시는 공포번호 머리가 “수원시조례”
  assert.equal(bulkDoc(rows, '조례', resolveHome('경기도 수원시')).numberLine, '수원시조례 제        호');
});

test('건강검진: 위임 단계는 “조례” 바로 앞 수식어로, 없으면 기관장 표기로 — 단층제는 둘 다', async () => {
  const { levelOf } = await import('../src/checkup/index.js');
  assert.deepEqual(levelOf('② 자치구ㆍ시ㆍ군의원지역선거구는 시ㆍ도조례로 정한다.'), { up: true, low: false });
  assert.deepEqual(levelOf('시장ㆍ군수ㆍ구청장은 그 사용료를 조례로 정한다.'), { up: false, low: true });
  assert.deepEqual(levelOf('위원회의 구성에 필요한 사항은 조례로 정한다.', '광역도서관위원회'), { up: true, low: false });
  assert.deepEqual(levelOf('필요한 사항은 해당 지방자치단체의 조례로 정한다.'), { up: true, low: true });
  const law = { articles: [{ jo: 26, joSub: 0, label: '제26조', title: '선거구', text: '② 자치구ㆍ시ㆍ군의원지역선거구는 시ㆍ도조례로 정한다.' }] };
  assert.equal(delegations(law, resolveHome('대전광역시')).length, 1);
  assert.equal(delegations(law, resolveHome('전북특별자치도 익산시')).length, 0);
  // 세종(기초단체 없음)은 시·군·구 몫도 맡는다
  const low = { articles: [{ jo: 9, joSub: 0, label: '제9조', title: '위원회', text: '위원회 운영에 필요한 사항은 시ㆍ군ㆍ구의 조례로 정한다.' }] };
  assert.equal(delegations(low, resolveHome('세종특별자치시')).length, 1);
});

test('건강검진: “이 경우 … 조례로 정한다”는 의무, “둘 수 있다”는 같은 항에서만, “정하되”도 의무 문형', () => {
  const home = resolveHome('대전광역시');
  const law = { articles: [
    { jo: 34, joSub: 2, label: '제34조의2', title: '원인자부담금', text: '① 시장은 부담금을 부과한다. 이 경우 부담금의 산정기준은 조례로 정한다.\n② 시장은 감면할 수 있다. 위원회를 둘 수 있다.' },
    { jo: 5, joSub: 0, label: '제5조', title: '사용료', text: '사용료의 금액은 조례로 정하되, 원가를 넘을 수 없다.' },
  ] };
  const d = delegations(law, home);
  assert.deepEqual(d.map((x) => [x.label, x.optional]), [['제34조의2', false], ['제5조', false]]);
});

test('건강검진: 주제어 — 흔한 말은 빼고, 위임 문장의 제도 이름을 더한다', () => {
  assert.deepEqual(topicTerms('위원회의 설치', '② 지역먹거리위원회의 구성에 필요한 사항은 조례로 정한다.'), ['지역먹거리위원회']);
  assert.deepEqual(topicTerms('수수료'), []);
});

test('건강검진: 자치법규 이름은 지자체명으로 시작할 때만 — “…에 관한 규칙”은 부령', async () => {
  const { isLocalName } = await import('../src/checkup/index.js');
  assert.equal(isLocalName('건축물의 설비기준 등에 관한 규칙'), false);
  assert.equal(isLocalName('대전광역시 공유재산 관리 조례 시행규칙'), true);
  assert.equal(isLocalName('익산시 사무위임 규칙'), true);
  assert.equal(isLocalName('주택건설기준 등에 관한 규칙'), false);
});

test('건강검진: 약칭을 단 「같은법 시행령」, 범위 중간 번호, 종전 법령 인용', () => {
  const c = citedLaws({ articles: [
    { label: '제1조', title: '목적', text: '「공중화장실 등에 관한 법률」(이하 "법"이라 한다)과 「같은법 시행령」(이하 "영"이라 한다)에서 위임된 사항을 정한다.' },
    { label: '제2조', title: '기준', text: '영 제3조에 따른다. 「공연법」 제10조부터 제12조까지에 따른다. 종전의 「도시계획법」 제2조에 따라 지정된 것은 그대로 둔다.' },
  ] });
  assert.ok(c.some((x) => x.name === '공중화장실등에관한법률시행령' && x.locs[0]?.jo === 3));
  const g = c.find((x) => x.name === '공연법');
  assert.deepEqual(g.locs.map((l) => [l.jo, !!l.inRange]), [[10, false], [11, true], [12, false]]);
  assert.equal(checkLoc({ structure: { '11-0': { deleted: true, hangs: {} } } }, g.locs[1]), null);
  assert.ok(!c.some((x) => x.name === '도시계획법'));
});

test('정비안: 전부개정된 법령의 조문 인용은 자동으로 고치지 않고, 바뀐 이름 받침에 맞춰 조사도 고친다', async () => {
  const { fixFor, editsFor } = await import('../src/checkup/fix.js');
  assert.equal(fixFor({ type: 'renamed', law: 'A법', current: 'B법률', wholeRevision: true, locs: ['제9조'] }), null);
  assert.equal(fixFor({ type: 'renamed', law: 'A법', current: 'B법률', wholeRevision: true, locs: [] }).to, 'B법률');
  const st = { units: [{ key: '제3조', text: '「가나 법」으로 정한 것과 「가나 법」에 따른 것' }] };
  const { edits } = editsFor(st, [{ from: '가나 법', to: '가나다 법률', kind: 'renamed' }]);
  assert.deepEqual(edits.map((e) => [e.find, e.replace]), [['「가나 법」으로', '「가나다 법률」로'], ['「가나 법」', '「가나다 법률」']]);
  // 36차 2-2: 다른 법령 글귀를 따옴표로 따온 준용 문장(대전 여비 조례 제5조) 안의 이름은 고치되 “확인 필요(인용 글귀)”
  const { cautionOf } = await import('../src/checkup/fix.js');
  const q = editsFor({ units: [{ key: '제5조제4호', text: '영 제18조제1항 단서 중 “「공용차량 관리 규정」 제4조 및 별표 1”은 “「대전광역시 공용차량 관리 규칙」 제4조 및 별표 1”로 본다.' }] }, [{ from: '공용차량 관리 규정', to: '공무용 차량 관리 규정', kind: 'renamed' }]);
  assert.equal(q.used[0].quoted, '영 제18조제1항 단서');
  // 38차 3-1: 조례가 정한 약칭(“영”)을 풀어 따온 조문 이름을 댄다
  const q2 = editsFor({ units: [{ key: '제1조', text: '이 조례는 「지방공무원 여비 규정」(이하 “영”이라 한다)에 따라' }, { key: '제5조제4호', text: '영 제18조제1항 단서 중 “「공용차량 관리 규정」 제4조 및 별표 1”은 “「대전광역시 공용차량 관리 규칙」 제4조 및 별표 1”로 본다.' }] }, [{ from: '공용차량 관리 규정', to: '공무용 차량 관리 규정', kind: 'renamed' }]);
  assert.match(cautionOf(q2.used[0], []).text, /「지방공무원 여비 규정」 제18조제1항 단서의 현행 글귀와 맞추세요/);
  // 39차 1-2: “같은 법 시행령 제N조 중”은 앞에 인용한 법의 시행령으로, ““영”이란 「…」을 말한다” 정의도 푼다
  const { quotedSource } = await import('../src/checkup/fix.js');
  assert.equal(quotedSource('「가나법」 제2조 및 같은 법 시행령 제3조 중 “', { units: [] }), '「가나법 시행령」 제3조');
  assert.equal(quotedSource('영 제18조 중 “', { units: [{ text: '1. “영”이란 「지방공무원 여비 규정」을 말한다.' }] }), '「지방공무원 여비 규정」 제18조');
  // 41차 2-1: 분법된 법(config/split-laws.json) — 이름만 이어받은 법이 아닐 수 있으니 옮겨 간 법을 함께, 정비안은 “확인 필요(분법)”
  const { splitFor } = await import('../src/checkup/index.js');
  const sp = splitFor('화재예방, 소방시설 설치·유지 및 안전관리에 관한 법률');
  assert.deepEqual([sp.continued, sp.also], ['소방시설 설치 및 관리에 관한 법률', ['화재의 예방 및 안전관리에 관한 법률']]);
  assert.equal(splitFor('공공기관의 운영에 관한 법률'), null);
  // 이름이 그대로인 법의 분법 — 삭제 조문 카드에 옮겨 간 법을 띄운다(새 눈 4회 2)
  assert.deepEqual(splitFor('산림보호법').also, ['산림재난방지법']);
  assert.deepEqual(splitFor('기초연구진흥 및 기술개발지원에 관한 법률').also, ['기업부설연구소등의 연구개발 지원에 관한 법률']);
  const c = cautionOf({ kind: 'renamed', from: '문화재보호법', to: '문화유산의 보존 및 활용에 관한 법률', issues: [{ split: splitFor('문화재보호법') }] }, []);
  assert.equal(c.tag, '분법');
  // 어느 법으로 갔는지 고르지 못했으면 후보를 모두 (2026. 12. 1. 다른 지역 표본 — 바꿀 이름 후보)
  assert.match(c.text, /「자연유산의 보존 및 활용에 관한 법률」 또는 「국가유산기본법」으로 나뉘었습니다 — 인용한 내용에 맞는 쪽을 고르세요/);
  assert.equal(cautionOf(q.used[0], []).tag, '인용 글귀');
  assert.equal(editsFor(st, [{ from: '가나 법', to: '가나다 법률', kind: 'renamed' }]).used[0].quoted, undefined);
});

test('일괄개정안: 제명 변경이 없으면 목적·제안이유에 “제명 변경”을 쓰지 않는다', async () => {
  const { bulkDoc } = await import('../src/checkup/bulk.js');
  const rows = [{ ordinance: { name: '대전광역시 가 조례' }, units: ['제2조'], from: '공공기관 운영에 관한 법률', to: '공공기관의 운영에 관한 법률', fixKind: 'typo', note: '법령명 오기 정정 · 확인 필요', caution: '맞는지 확인' }];
  const d = bulkDoc(rows, '조례', resolveHome('대전광역시'));
  assert.equal(d.lines[0], '제1조(목적) 이 조례는 인용 명칭의 오기를 바로잡기 위하여 대전광역시 조례에서 인용하는 법령의 명칭을 일괄 정비함을 목적으로 한다.');
  assert.equal(d.reason, '인용 명칭에 오기가 있어, 1개 조례에서 인용하는 법령의 명칭을 일괄 정비하려는 것임.');
  assert.deepEqual(d.annex.notes, ['※ 연번 1: 맞는지 확인']);
});

test('우리 기관: 전남광주통합특별시 소속 시는 “순천시 ○○ 조례”', () => {
  assert.equal(resolveHome('전남광주통합특별시 순천시').ordPrefix, '순천시');
  assert.equal(resolveHome('전남광주통합특별시 동구').ordPrefix, '전남광주통합특별시 동구');
});

test('건강검진: 수식어가 없으면 문장·같은 조의 단계 말로, 특별자치시·도만 적은 것은 단층제 몫', async () => {
  const { levelOf } = await import('../src/checkup/index.js');
  assert.deepEqual(levelOf('위원회의 구성에 필요한 사항은 각 시ㆍ도의 행정적ㆍ재정적 여건 등을 고려하여 조례로 정한다.'), { up: true, low: false });
  assert.deepEqual(levelOf('다만, 특별자치시ㆍ특별자치도의 세부계획 수립절차에 관하여는 해당 지방자치단체의 조례로 정한다.'), { single: true });
  assert.deepEqual(levelOf('심의회의 운영에 필요한 사항은 해당 지방자치단체의 조례로 정한다.', '', '③ 시ㆍ도에 지방산업입지심의회를 둔다.'), { up: true, low: false });
  const law = { articles: [
    { jo: 42, joSub: 0, label: '제42조', title: '기금의 설치 등', text: '⑤ 지방자치단체는 지방양성평등기금을 설치할 수 있으며, 이에 필요한 사항은 조례로 정한다.' },
    { jo: 5, joSub: 3, label: '제5조의3', title: '반입협력금의 징수', text: '② 반입협력금은 생활폐기물을 반입하여 처리하는 지방자치단체의 조례로 정한다.' },
  ] };
  assert.deepEqual(delegations(law, resolveHome('대전광역시')).map((x) => x.optional), [true, true]);
});

test('건강검진: 법령이 정의한 “시장등”(특별자치시장ㆍ특별자치도지사 및 시장ㆍ군수ㆍ구청장)은 시·군·구 몫', () => {
  const law = { articles: [
    { jo: 9, joSub: 0, label: '제9조', title: '도로명', text: '2. 특별자치시장ㆍ특별자치도지사 및 시장ㆍ군수ㆍ구청장(이하 "시장등"이라 한다)' },
    { jo: 43, joSub: 0, label: '제43조', title: '사물주소판의 설치 등', text: '③ 사물주소판이 훼손된 경우에는 해당 시장등에게 사물주소판을 재교부받아야 한다.\n⑤ 사물주소판의 교부에 필요한 제작비용의 산정 및 징수에 관한 사항은 해당 지방자치단체의 조례로 정한다.' },
  ] };
  assert.equal(delegations(law, resolveHome('대구광역시')).length, 0);
  assert.equal(delegations(law, resolveHome('대구광역시 중구')).length, 1);
  assert.equal(delegations(law, resolveHome('세종특별자치시')).length, 1);
});

test('건강검진: 닫는 낫표가 빠진 인용 — 뒤 인용과 붙여 읽지 않고, 법령·조문은 검사하며, 정비안은 「…」를 닫는다', async () => {
  const ord = { articles: [{ label: '제27조', title: '대부', text: '1.「산업입지 및 개발에 관한 법률 제38조의4제2항에 따라 시가 분양받은 국가산업단지 2.「산업입지 및 개발에 관한 법률」 제7조에 따른 일반산업단지' }] };
  const c = citedLaws(ord);
  assert.deepEqual(c.map((x) => [x.display, x.locs.map(locText).join(','), !!x.unclosed]), [
    ['산업입지 및 개발에 관한 법률', '제38조의4제2항', true],
    ['산업입지 및 개발에 관한 법률', '제7조', false],
  ]);
  const { fixFor, editsFor } = await import('../src/checkup/fix.js');
  const f = fixFor({ type: 'bracket', unclosed: c[0].unclosed });
  const { edits } = editsFor({ units: [{ key: '제27조제1호', text: ord.articles[0].text }] }, [f]);
  assert.deepEqual(edits.map((e) => [e.find, e.replace]), [['「산업입지 및 개발에 관한 법률 제38조', '「산업입지 및 개발에 관한 법률」 제38조']]);
});

test('조문 읽기: 원문에 “의”가 빠진 “제7조2(…)”도 제7조의2', async () => {
  const { parseArticle } = await import('../src/ordinance/structure.js');
  const a = parseArticle({ jo: 7, joSub: 2, text: '제7조2(이용료의 감면)① 다음 각 호의 경우에는 면제한다. 1. 행사' });
  assert.deepEqual([a.jo, a.joSub, a.title, a.units.find((u) => u.level === 'ho')?.key], [7, 2, '이용료의 감면', '제7조의2제1항제1호']);
});

test('전국 현황: 지자체마다 100건당 고칠 곳, 여러 지자체가 함께 놓친 제명 변경을 지자체 수로', async () => {
  const { buildStats } = await import('../src/checkup/stats.js');
  const iss = (org, law, current, mst) => ({ type: 'renamed', law, current, ordinance: { mst }, article: { label: '제1조' } });
  const r = (org, ordinances, high, issues) => ({ result: { home: { org, level: 'sido' }, date: '2026-10-06', ordinances, citations: 10, gaps: [], issues,
    summary: { high, medium: 1, byType: { renamed: issues.length }, ordinancesHit: 1, gapsMust: 0, fixable: 1 } }, source: { kind: 'batch' } });
  const s = buildStats([
    r('대전광역시', 1000, 50, [iss('대전광역시', '벤처기업육성에 관한 특별조치법', '벤처기업육성에 관한 특별법', '1')]),
    r('대구광역시', 500, 50, [iss('대구광역시', '벤처기업육성에 관한 특별조치법', '벤처기업육성에 관한 특별법', '2'), iss('대구광역시', '벤처기업 육성에 관한 특별조치법', '벤처기업육성에 관한 특별법', '3')]),
  ]);
  assert.deepEqual(s.orgs.map((o) => [o.org, o.per100]), [['대구광역시', 10], ['대전광역시', 5]]);
  assert.equal(s.total.per100, 6.7);
  assert.deepEqual([s.renamed[0].to, s.renamed[0].orgs, s.renamed[0].places], ['벤처기업육성에 관한 특별법', 2, 3]);
});

test('정비안: 부칙으로 확인된 우리 자치법규 제명 변경은 확인 없이 고친다', async () => {
  const { fixFor } = await import('../src/checkup/fix.js');
  assert.deepEqual(fixFor({ type: 'localMissing', law: '대전광역시 재무회계규칙', renamedLocal: '대전광역시 회계관리 규칙', similar: [{ name: '대전광역시 회계관리 규칙', score: 1 }] }),
    { from: '대전광역시 재무회계규칙', to: '대전광역시 회계관리 규칙', kind: 'localRenamed' });
});

test('건강검진: 낫표 누락은 정말 닫히지 않은 것만 — 낫표 안 조 번호·제명 속 조 번호·문장 경계·종전 법령은 아님', () => {
  const read = (text) => citedLaws({ articles: [{ label: '제1조', title: '', text }] }).filter((x) => x.unclosed).map((x) => x.display);
  assert.deepEqual(read('「건축법 제22조」에 따라 사용승인을 받은 건축물'), []);
  assert.deepEqual(read('「지방자치법 제156조제1항 단서에 따른 사용료의 징수조례 준칙에 관한 규정」에 따른다.'), []);
  assert.deepEqual(read('「가나에 관한 법률·(이하 "법"이라 한다) 제12조에 따라 지정된 구역을 말한다.가. 법 제2조 「다라법」 제3조'), []);
  assert.deepEqual(read('종전의 「도시계획법 제3조에 따른 지역'), []);
  assert.deepEqual(read('「산업입지 및 개발에 관한 법률 제38조에 따라 「건축법」 제2조'), ['산업입지 및 개발에 관한 법률']);
});

test('건강검진: “각 구 「건축 조례」”의 “구”는 옛 법령 표시가 아니고, “현행 「A법」”은 다시 검사한다', () => {
  const names = (text) => citedLaws({ articles: [{ label: '제1조', title: '', text }] }).map((x) => x.display);
  assert.deepEqual(names('각 구 「건축 조례」 제4조에 따른다'), ['건축 조례']);
  assert.deepEqual(names('종전의 「가나법」에 따른 것은 현행 「가나법」 제3조에 따른 것으로 본다'), ['가나법']);
});

test('정비안: 한 자치법규에서 전부개정 법령의 조문을 인용했으면 그 법령 이름은 그 자치법규에서 통째로 사람 몫', async () => {
  const { planFixes } = await import('../src/checkup/fix.js');
  const ord = { mst: '1', name: '가 조례' };
  const issues = [
    { type: 'renamed', law: '옛법', current: '새법', locs: [], ordinance: ord },
    { type: 'renamed', law: '옛법', current: '새법', locs: ['제21조'], wholeRevision: true, ordinance: ord },
    { type: 'renamed', law: '옛법', current: '새법', locs: [], ordinance: { mst: '2', name: '나 조례' } },
  ];
  const { groups, manual } = planFixes(issues);
  assert.deepEqual(groups.map((g) => g.ordinance.mst), ['2']);
  assert.equal(manual.length, 2);
  // 별표만 인용해도 전부개정이면 사람이
  assert.equal(planFixes([{ type: 'renamed', law: '옛법', current: '새법', locs: [], annex: true, wholeRevision: true, ordinance: ord }]).groups.length, 0);
});

test('정비안: 바꿀 이름이 같으면(띄어쓰기·가운뎃점만 다름) 고치지 않는다', async () => {
  const { fixFor } = await import('../src/checkup/fix.js');
  assert.equal(fixFor({ type: 'notFound', law: '가나ㆍ다라 규칙', similar: [{ name: '가나·다라 규칙', score: 1 }] }), null);
});

test('정비안: 같은 조문에 조사 붙은 이름과 안 붙은 이름이 함께 있어도 조사를 맞춘다', async () => {
  const { editsFor } = await import('../src/checkup/fix.js');
  const text = '「외부감사에 관한 법률」 제5조에 따르고, 「외부감사에 관한 법률」로 정한다.';
  const { edits } = editsFor({ units: [{ key: '제1조', text }] }, [{ from: '외부감사에 관한 법률', to: '외부감사법', kind: 'renamed' }]);
  assert.deepEqual(edits.map((e) => [e.find, e.replace]), [['「외부감사에 관한 법률」로', '「외부감사법」으로'], ['「외부감사에 관한 법률」', '「외부감사법」']]);
});

test('위임 공백: 기관장이 아닌 줄임말(“위원장”)은 단계 판정에 쓰지 않는다', () => {
  const law = { articles: [
    { jo: 3, label: '제3조', title: '위원회', text: '시ㆍ도지사 소속 가나위원회의 위원장(이하 “위원장”이라 한다)은 위원 중에서 호선한다.' },
    { jo: 4, label: '제4조', title: '위원장', text: '위원장의 선임에 필요한 사항은 조례로 정한다.' },
  ] };
  assert.equal(delegations(law, resolveHome('대전광역시 유성구')).length, 1);
});

test('위임 공백: “시 또는 군의 조례”는 기초 몫, “특별자치시ㆍ특별자치도의 조례”는 강원·전북 본청에도', async () => {
  const { levelOf } = await import('../src/checkup/index.js');
  assert.deepEqual(levelOf('시 또는 군의 조례로 정한다'), { up: false, low: true });
  const law = { articles: [{ jo: 5, label: '제5조', title: '가나', text: '특별자치시ㆍ특별자치도의 조례로 정한다.' }] };
  assert.equal(delegations(law, resolveHome('강원특별자치도')).length, 1);
  assert.equal(delegations(law, resolveHome('경기도')).length, 0);
});

test('건강검진: 체납 징수·나열 쉼표·“…로부터 징수”·기관 이름의 앞부분 주제어 (8차 검토)', () => {
  const art = (label, title, text) => ({ jo: Number(label.match(/\d+/)[0]), joSub: 0, label, title, text });
  const opt = (title, text, org = '경기도 수원시') => delegations({ articles: [art('제1조', title, text)] }, resolveHome(org))[0]?.optional;
  // 의무여야 — 체납 징수는 받을지 고르는 것이 아니다 (주차장법 제9조④·제14조③)
  assert.equal(opt('노상주차장의 주차요금 징수', '② 주차요금의 요율 및 징수방법 등은 해당 지방자치단체의 조례로 정한다.\n④ 시장은 주차요금이나 가산금(이하 “주차요금등”이라 한다)을 내지 아니한 자에 대하여는 지방세 체납처분의 예에 따라 그 주차요금등을 징수할 수 있다.'), false);
  assert.equal(opt('노외주차장의 주차요금 징수', '② 주차요금의 요율과 징수방법에 관하여 필요한 사항은 해당 지방자치단체의 조례로 정한다.\n③ 시장은 주차요금등을 강제징수할 수 있다.'), false);
  // 조건부여야 — 받을지 고르는 “…등(이하 …)을 징수할 수 있다”, 나열 쉼표, “…을 …로부터 징수”, 기관 이름의 앞부분
  assert.equal(opt('점용료 등의 징수', '① 관리청은 허가를 받은 자로부터 토지의 점용료, 채취료 등(이하 “점용료등”이라 한다)을 징수할 수 있다.\n⑤ 점용료등의 금액과 징수방법 등은 해당 지방자치단체의 조례로 정한다.'), true);
  assert.equal(opt('건축위원회', '① 시ㆍ도지사 소속으로 시ㆍ도건축정책위원회를, 시장ㆍ군수ㆍ구청장 소속으로 시ㆍ군ㆍ구건축정책위원회를 둘 수 있다.\n② 시ㆍ군ㆍ구건축정책위원회의 구성에 필요한 사항은 조례로 정한다.'), true);
  assert.equal(opt('반입수수료', '① 시장은 폐기물처리시설을 설치ㆍ운영하는 데에 드는 비용(이하 “반입수수료”라 한다)을 폐기물을 반입하는 자로부터 징수할 수 있다.\n③ 반입수수료의 금액에 필요한 사항은 조례로 정한다.'), true);
  assert.equal(opt('지역인적자원개발', '① 시장은 지역인적자원개발협의회를 구성할 수 있다.\n② 지역인적자원개발의 추진에 필요한 사항은 조례로 정한다.'), true);
  // 주제어가 이미 기관 이름이면 꼬리를 붙이지 않는다 — “평생교육진흥원협의회”는 다른 기관
  assert.equal(opt('평생교육진흥원', '① 시에 평생교육진흥원을 둔다.\n② 시장은 평생교육진흥원협의회를 구성할 수 있다.\n③ 평생교육진흥원의 운영에 필요한 사항은 조례로 정한다.'), false);
});

test('건강검진: “받을 수 있다”·수탁자 위임·띄어 쓴 조 제목·띄어 쓴 나열 항목은 조건 (현장 검토)', () => {
  const art = (label, title, text) => ({ jo: Number(label.match(/\d+/)[0]), joSub: 0, label, title, text });
  const opt = (title, text, org = '경기도 수원시') => delegations({ articles: [art('제1조', title, text)] }, resolveHome(org))[0]?.optional;
  assert.equal(opt('노상주차장의 주차요금 징수 등', '① 노상주차장관리자는 주차하는 사람으로부터 주차요금을 받을 수 있다.\n② 주차요금의 요율 및 징수방법 등은 해당 지방자치단체의 조례로 정한다.'), true);
  assert.equal(opt('노상주차장의 관리', '① 노상주차장은 시장이 관리하거나 시장으로부터 그 관리를 위탁받은 자(이하 “노상주차장관리 수탁자”라 한다)가 관리한다.\n② 노상주차장관리 수탁자의 자격과 그 밖에 노상주차장의 관리에 관하여 필요한 사항은 해당 지방자치단체의 조례로 정한다.'), true);
  assert.equal(opt('생태관광 활성화 전략 수립', '① 시장은 생태관광 활성화 전략을 수립ㆍ시행할 수 있다.\n② 생태관광 활성화 전략 수립 등에 필요한 사항은 조례로 정한다.'), true);
  assert.equal(opt('사무국 설치', '① 주민자치회 내에 사무국 또는 전담 사무 인력을 둘 수 있다.\n② 사무국의 구성 등 구체적인 사항은 시ㆍ군ㆍ구의 조례로 정한다.'), true);
  // “받을”은 낱말 첫머리만 — 그 요금 위임이 그대로 의무인 문장
  assert.equal(opt('주차요금', '① 시장은 주차요금을 정하여야 한다.\n② 주차요금의 요율은 조례로 정한다.'), false);
});

test('건강검진: 현행에 없는 법 — 시행 예정 새 법·과거 사실 인용·그 밖', () => {
  const name = '특정건축물 정리에 관한 특별조치법';
  const past = [{ number: 3533, promulgated: '1981-12-31' }, { number: 11930, promulgated: '2013-07-16' }];
  const upcoming = { number: 21820, promulgated: '2026-06-16', effective: '2026-12-17' };
  // 새 법이 시행을 기다림: 이름만 적으면 시행 뒤 새 법을 가리키게 된다, 법률 번호를 적으면 옛 법이 분명하다
  assert.equal(goneLawKind(`2012년 12월 31일 이전부터 소유한 건물(「${name}」 제3조에 따른 적용기간과 해당 건축물을 말함)`, name, { past, upcoming }), 'upcomingLaw');
  assert.equal(goneLawKind(`1985년 6월 30일 이전에 건축된 건축물로서 법률 제3533호 「${name}」 제2조에 따른 무허가건축물`, name, { past, upcoming }), 'pastLaw');
  // 새 법이 없으면: 과거 사실(날짜 이전·종전의)은 과거 인용, 지금 따르라는 인용은 그대로 “찾을 수 없음”
  assert.equal(goneLawKind('2021년 3월 24일 이전에 「저탄소 녹색성장 기본법」에 따라 지정된 지역', '저탄소 녹색성장 기본법', { past, upcoming: null }), 'pastLaw');
  assert.equal(goneLawKind('「저탄소 녹색성장 기본법」 제40조에 따라 녹색건축물을 조성한다', '저탄소 녹색성장 기본법', { past, upcoming: null }), 'notFound');
  // 폐지 사실을 적은 인용(서울 도시개발 체비지 관리 조례 제2조 꼴)은 과거 인용
  assert.equal(goneLawKind('「토지구획정리사업법」 폐지 법률에 따라 종전 사업을 시행한 체비지', '토지구획정리사업법', { past, upcoming: null }), 'pastLaw');
  // 지난 판도 없으면(오기) 날짜가 있어도 “찾을 수 없음”
  assert.equal(goneLawKind('2020년 1월 1일 이전 「공무원연급법」에 따라', '공무원연급법', { past: [], upcoming: null }), 'notFound');
});

test('건강검진: 일반 도는 “특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도 또는 시의 조례”처럼 도를 뺀 위임의 몫이 아님', () => {
  const law = (s) => ({ articles: [{ jo: 11, joSub: 0, label: '제11조', title: '도시녹화계획', text: '① 시장은 도시녹화계획을 수립하여야 한다.\n' + s }] });
  const dg = (s, org) => delegations(law(s), resolveHome(org)).length;
  const noDo = '④ 도시녹화계획의 수립기준은 특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도 또는 시의 조례로 정한다.';
  assert.equal(dg(noDo, '경기도'), 0);
  assert.equal(dg(noDo, '경기도 수원시'), 1);
  assert.equal(dg(noDo, '제주특별자치도'), 1);
  // 도가 들어 있으면 그대로 — 괄호 덧붙임, “인구 50만명 이상의 시”, “시ㆍ도 또는 특례시”
  assert.equal(dg('③ 기준은 특별시ㆍ광역시ㆍ특별자치시ㆍ도(특별자치도를 포함한다) 또는 인구 50만명 이상의 시의 조례로 정한다.', '경기도'), 1);
  assert.equal(dg('④ 필요한 사항은 시ㆍ도 또는 특례시의 조례로 정한다.', '경기도'), 1);
  // 단체장 이름(특별시장)은 단위가 아니다
  assert.equal(dg('② 특별시장ㆍ광역시장 또는 도지사가 설치한 시설의 요금은 해당 지방자치단체의 조례로 정한다.', '경기도'), 1);
});

test('건강검진: “○○이면 … 조례로”는 그 일을 맡은 곳만 (수도법 제38조)', () => {
  const law = { articles: [{ jo: 38, joSub: 0, label: '제38조', title: '공급규정', text: '① 수도사업자는 공급규정을 정하여야 한다. 다만, 수도사업자가 지방자치단체이면 그 지방자치단체의 조례로 정한다.' }] };
  assert.equal(delegations(law, resolveHome('경기도 수원시'))[0]?.optional, true);
});

test('건강검진: 정의 조항의 “관리청”(시장ㆍ군수ㆍ구청장)을 읽어 광역 본청 몫이 아닌 위임을 뺌 (해수욕장법 제20조)', () => {
  const law = { articles: [
    { jo: 2, joSub: 0, label: '제2조', title: '정의', text: '6. "관리청"이란 해수욕장이 소재한 지역을 관할하는 특별자치도지사 또는 시장ㆍ군수ㆍ구청장(자치구의 구청장을 말한다. 이하 같다)을 말한다.' },
    { jo: 20, joSub: 0, label: '제20조', title: '해수욕장협의회', text: '① 해수욕장협의회를 관리청 소속으로 둔다.\n② 해수욕장협의회의 구성 및 운영 등에 필요한 사항은 해당 지방자치단체의 조례로 정한다.' },
  ] };
  assert.equal(delegations(law, resolveHome('인천광역시')).length, 0);
  assert.equal(delegations(law, resolveHome('인천광역시 영종구')).length, 1);
  assert.equal(delegations(law, resolveHome('제주특별자치도')).length, 1);
});

test('건강검진: “○○를 개최하거나 … 지원을 할 수 있다”는 조건 (영화비디오법 제28조의5 국제영화제)', () => {
  const law = { articles: [{ jo: 28, joSub: 5, label: '제28조의5', title: '국제영화제', text: '① 지방자치단체는 국제영화제를 개최하거나 국제영화제를 개최ㆍ운영하는 관련 법인 또는 단체에 다음 각 호의 사업에 필요한 지원을 할 수 있다.\n③ 국제영화제의 개최ㆍ운영 및 지원에 필요한 사항은 해당 지방자치단체의 조례로 정한다.' }] };
  assert.equal(delegations(law, resolveHome('인천광역시'))[0]?.optional, true);
});

test('건강검진 보고서: 광역 위임 공백에 산하 시·군·구가 조례로 정했는지 표시 (숨기지 않음)', async () => {
  const { renderCheckupReport } = await import('../src/report/checkup-html.js');
  const gap = { type: 'gap', law: '해수욕장의 이용 및 관리에 관한 법률', label: '제20조', title: '해수욕장협의회', sentence: '② 해수욕장협의회의 구성 … 조례로 정한다.', optional: false, citingOrdinances: [], link: 'https://example.invalid' };
  const r = { home: { org: '인천광역시', level: 'sido' }, date: '2026-10-13', ordinances: 1, citations: 0, issues: [], gaps: [gap], errors: [], summary: { high: 0, medium: 0, byType: {}, ordinancesHit: 0, gaps: 1, gapsMust: 1, gapsRest: 0 } };
  const html = renderCheckupReport(r, { local: new Map([['해수욕장의 이용 및 관리에 관한 법률|제20조', { have: ['영종구', '옹진군', '강화군'], lack: [], of: 3, all: 5 }]]) });
  assert.ok(html.includes('이 법을 인용한 3곳 가운데 3곳은 조례로 정해 두었습니다'));
  assert.equal(reportItems(html)[0].b, 1); // 의무 위임 공백은 ‘고쳐야 할 것’ 칸에 그대로 남는다(숨기지 않음)
  assert.ok(html.includes('나머지 2곳은 이 법을 인용하지 않았거나 그 단계가 맡는 일이 아니어서 따져 볼 일이 없었습니다'));
  assert.ok(html.includes('영종구·옹진군·강화군'));
  assert.ok(!renderCheckupReport(r).includes('관할 시·군·구'));
  const none = renderCheckupReport(r, { local: new Map([['해수욕장의 이용 및 관리에 관한 법률|제20조', { have: [], lack: ['서구'], of: 1, all: 5 }]]) });
  assert.ok(none.includes('이 법을 인용한 1곳(서구)도 이 내용을 정한 조례가 아직 없습니다. 나머지 4곳은'));
});

test('건강검진: 9차 검토 — 지정하여·위촉·발행·부담시킬·을 할 수 있다, 부령 또는 조례, 설립한 곳만, 묶음 이름', () => {
  const art = (label, title, text) => ({ jo: Number(label.match(/\d+/)[0]), joSub: 0, label, title, text });
  const opt = (title, text, org = '경기도 수원시') => delegations({ articles: [art('제1조', title, text)] }, resolveHome(org))[0]?.optional;
  // 조건부여야
  assert.equal(opt('저공해운행지역의 지정', '① 시장은 필요하다고 인정하는 지역을 저공해운행지역으로 지정하여 저공해자동차만 운행하도록 할 수 있다.\n⑧ 저공해운행지역의 지정 요건에 필요한 사항은 해당 지방자치단체의 조례로 정한다.'), true);
  assert.equal(opt('명예지도원', '① 시장은 주민을 해양생태계보전명예지도원으로 위촉할 수 있다.\n② 해양생태계보전명예지도원의 운영에 필요한 사항은 조례로 정한다.'), true);
  assert.equal(opt('공영자전거 운영사업', '① 시장은 공영자전거 운영사업(이하 “운영사업”이라 한다)을 할 수 있다.\n② 공영자전거 운영사업에 필요한 사항은 조례로 정한다.'), true);
  assert.equal(opt('원상회복명령', '② 시장은 원상회복에 드는 비용을 징수할 수 있다.\n③ 원상회복명령 비용의 징수 기준은 농림축산식품부령 또는 지방자치단체의 조례로 정한다.'), true);
  assert.equal(opt('생물자원관', '④ 지방자치단체가 설립한 생물자원관의 운영 등에 필요한 사항은 해당 지방자치단체의 조례로 정한다.'), true);
  assert.equal(opt('지역환경교육센터', '② 시장은 기초환경교육센터를 지정할 수 있다.\n③ 광역환경교육센터 및 기초환경교육센터(이하 “지역환경교육센터”라 한다)는 다음 업무를 한다.\n④ 지역환경교육센터의 지정 및 운영에 필요한 사항은 시ㆍ군ㆍ구의 조례로 정한다.'), true);
  // 의무여야 — 하거나 뒤 의무 동사, 처분을 “할 수 있다”, 기관마다 자기 규범으로 정하는 나열
  assert.equal(opt('지역지원센터', '① 시장은 지역지원센터를 설치하거나 지정하여야 하며, 필요하면 분소를 둘 수 있다.\n② 지역지원센터의 운영에 필요한 사항은 조례로 정한다.'), false);
  assert.equal(opt('개발사업의 시행승인', '① 개발사업을 하려면 시장의 시행승인을 받아야 한다.\n② 시행승인을 받아야 하는 개발사업의 범위는 조례로 정한다.\n⑤ 시장은 보완을 조건으로 그 개발사업의 시행승인을 할 수 있다.'), false);
  assert.equal(opt('기관별 주식취득 제한', '② 기관별 주식취득 제한에 필요한 사항은 국회규칙, 대법원규칙, 대통령령 또는 지방자치단체의 조례로 정한다.'), false);
});

test('법령 이름: 숫자 사이 마침표(5.18)는 가운뎃점(5ㆍ18)과 같은 이름', async () => {
  const { lawKey } = await import('../src/law/api.js');
  assert.equal(lawKey('5.18민주유공자예우 및 단체설립에 관한 법률'), lawKey('5ㆍ18민주유공자예우 및 단체설립에 관한 법률'));
  assert.notEqual(lawKey('5.18민주유공자 유예에 관한 법률'), lawKey('5ㆍ18민주유공자예우에 관한 법률'));
});

test('현행에 없는 법: 앞으로의 날짜(“2099년 … 전에”)는 과거 사실이 아님', () => {
  assert.equal(goneLawKind('「저탄소 녹색성장 기본법」에 따른 신고를 2099년 12월 31일 전에 마쳐야 한다', '저탄소 녹색성장 기본법', { past: [{ number: 9931 }], upcoming: null }), 'notFound');
});

test('건강검진: 건축법령의 허가권자 일(맞벽 기준)은 시·군을 둔 도 본청 몫이 아님 — 도지사가 직접 나오는 조는 그대로', () => {
  const law = (text) => ({ name: '건축법 시행령', articles: [{ jo: 81, joSub: 0, label: '제81조', title: '맞벽건축', text }] });
  const t = '① 3. 허가권자가 도시미관을 위하여 건축조례로 정하는 구역\n④ 맞벽건축을 할 때 맞벽에 필요한 사항은 건축조례로 정한다.';
  assert.equal(delegations(law(t), resolveHome('경기도')).length, 0);
  assert.equal(delegations(law(t), resolveHome('강원특별자치도')).length, 0);
  assert.equal(delegations(law(t), resolveHome('부산광역시')).length, 1);
  assert.equal(delegations(law(t), resolveHome('제주특별자치도')).length, 1);
  assert.equal(delegations(law(t), resolveHome('경기도 수원시')).length, 1);
  const t2 = '① 허가권자의 처분 전 민원을 심의하며, 시ㆍ도지사가 설치하는 건축민원전문위원회와 시장ㆍ군수ㆍ구청장이 설치하는 위원회로 구분한다.\n③ 건축민원전문위원회의 구성에 필요한 사항은 해당 지방자치단체의 조례로 정한다.';
  assert.equal(delegations(law(t2), resolveHome('경기도')).length, 1);
});

test('건강검진: “다른 위원회가 그 기능을 수행할 수 있다” 단서가 있는 위원회 위임은 표시해 둔다 (사회복지사법 제3조의2)', () => {
  const law = { articles: [{ jo: 3, joSub: 2, label: '제3조의2', title: '처우개선위원회', text: '① 시ㆍ도 및 시ㆍ군ㆍ구에 각각 처우개선위원회를 둔다. 다만, 조례로 정하는 바에 따라 다른 위원회가 처우개선위원회의 기능을 수행할 수 있다.\n③ 처우개선위원회의 구성ㆍ운영에 필요한 사항은 조례로 정한다.' }] };
  assert.equal(delegations(law, resolveHome('경상남도 하동군'))[0]?.substitutable, true);
});

test('건강검진: 공공하수도 위임은 자치구·시·군을 둔 도 본청 몫이 아님 (개인하수도는 그대로)', () => {
  const law = (title, text) => ({ name: '하수도법', articles: [{ jo: 61, joSub: 0, label: '제61조', title, text }] });
  const pub = law('원인자부담금 등', '① 공공하수도관리청은 공공하수도의 신설 비용을 부담하게 할 수 있다.\n③ 원인자부담금의 산정기준ㆍ징수방법은 조례로 정한다.');
  assert.equal(delegations(pub, resolveHome('서울특별시 관악구')).length, 0);
  assert.equal(delegations(pub, resolveHome('경기도')).length, 0);
  assert.equal(delegations(pub, resolveHome('서울특별시')).length, 1);
  assert.equal(delegations(pub, resolveHome('경기도 수원시')).length, 1);
  const own = law('개인하수도관리지역 지정 등', '① 시장ㆍ군수ㆍ구청장은 공공하수도가 없는 지역을 개인하수도관리지역으로 지정할 수 있다.\n② 비용의 징수에 관하여는 조례로 정한다.');
  assert.equal(delegations(own, resolveHome('서울특별시 관악구')).length, 1);
});

test('건강검진: 의무 주체가 “대통령령으로 정하는 시의 시장”이면 시에서는 담당자 확인 (도시공원법 제11조 도시녹화계획)', () => {
  const law = { articles: [
    { jo: 5, joSub: 0, label: '제5조', title: '공원녹지기본계획의 수립권자', text: '① 특별시장ㆍ광역시장ㆍ특별자치시장ㆍ특별자치도지사 또는 대통령령으로 정하는 시의 시장(이하 “공원녹지기본계획 수립권자”라 한다)은 공원녹지기본계획을 수립하여야 한다.' },
    { jo: 11, joSub: 0, label: '제11조', title: '도시녹화계획', text: '① 공원녹지기본계획 수립권자는 도시녹화계획을 수립하여야 한다.\n④ 도시녹화계획의 수립기준은 특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도 또는 시의 조례로 정한다.' },
  ] };
  const d = delegations(law, resolveHome('강원특별자치도 속초시'))[0];
  assert.equal(d?.optional, false);
  assert.ok(d?.ask?.includes('대통령령으로 정하는 시'));
  assert.equal(delegations(law, resolveHome('부산광역시'))[0]?.optional, false);
});

test('건강검진: 장관이 “설정할 수 있다”는 구역의 관할 관리 위임은 담당자 확인 (농어촌정비법 시행령 제24조)', () => {
  const law = { articles: [{ jo: 24, joSub: 0, label: '제24조', title: '농어촌용수구역', text: '① 농림축산식품부장관은 농어촌용수의 효율적 이용을 위하여 농어촌용수구역을 설정할 수 있다.\n③ 시ㆍ군ㆍ구는 관할 구역의 농어촌용수구역의 관리에 관한 사항을 조례로 정하여야 한다.' }] };
  const d = delegations(law, resolveHome('충청남도 공주시'))[0];
  assert.equal(d?.optional, false);
  assert.ok(d?.ask?.includes('지정·설정'));
});

test('건강검진: “해당 ○○관리청이 속해 있는 지방자치단체의 조례”는 군·자치구에서 담당자 확인, 시·광역은 의무 (도로법 제52조③)', () => {
  const law = { name: '도로법', articles: [{ jo: 52, joSub: 0, label: '제52조', title: '도로와 다른 시설의 연결', text: '① 다음 각 호의 어느 하나에 해당하는 시설을 도로와 연결하려는 자는 도로관리청의 허가를 받아야 한다.\n③ 제1항에 따른 허가(이하 "연결허가"라 한다)의 기준ㆍ절차 등 필요한 사항은 고속국도 및 일반국도(제23조제2항에 따라 시ㆍ도지사 또는 시장ㆍ군수ㆍ구청장이 도로관리청이 되는 일반국도는 제외한다)에 관하여는 국토교통부령으로 정하고, 그 밖의 도로에 관하여는 해당 도로관리청이 속해 있는 지방자치단체의 조례로 정한다.' }] };
  for (const org of ['충청북도 괴산군', '대구광역시 달성군', '대전광역시 유성구']) {
    const d = delegations(law, resolveHome(org))[0];
    assert.equal(d?.optional, false, org);
    assert.ok(d?.ask?.includes('도로관리청인지'), org);
  }
  for (const org of ['경기도 수원시', '대전광역시', '경기도', '세종특별자치시']) {
    const d = delegations(law, resolveHome(org))[0];
    assert.equal(d?.optional, false, org);
    assert.equal(d?.ask, undefined, org);
  }
});

test('건강검진: 단서 예외의 범위를 조례에 맡긴 위임은 담당자 확인, 예외가 아닌 단서는 그대로 (지방공무원법 제58조)', () => {
  const law = { name: '지방공무원법', articles: [{ jo: 58, joSub: 0, label: '제58조', title: '집단행위의 금지', text: '제58조(집단행위의 금지)\n① 공무원은 노동운동이나 그 밖에 공무 외의 일을 위한 집단행위를 하여서는 아니 된다. 다만, 사실상 노무에 종사하는 공무원은 예외로 한다.\n② 제1항 단서에 규정된 사실상 노무에 종사하는 공무원의 범위는 조례로 정한다.' }] };
  for (const org of ['대전광역시', '경기도 수원시', '대전광역시 유성구']) {
    const d = delegations(law, resolveHome(org))[0];
    assert.equal(d?.optional, false, org);
    assert.ok(d?.ask?.includes('사실상 노무에 종사하는 공무원'), org);
  }
  // 단서가 예외가 아니라 지자체가 할 일을 더한 것이면 의무 그대로
  const more = { name: '가상법', articles: [{ jo: 9, joSub: 0, label: '제9조', title: '수당', text: '① 시장ㆍ군수ㆍ구청장은 주민에게 수당을 지급하여야 한다. 다만, 노인에게는 수당을 더하여 지급하여야 한다.\n② 제1항 단서에 따른 노인의 범위는 조례로 정한다.' }] };
  const w = delegations(more, resolveHome('경기도 수원시'))[0];
  assert.equal(w?.optional, false);
  assert.equal(w?.ask, undefined);
  // 다른 조의 단서(“제7조제1항 단서”, 시행령의 “법 제7조의2제1항 단서”)는 지금 조의 ①을 보지 않는다
  for (const ref of ['제7조제1항', '법 제7조의2제1항', '제7조 제1항']) {
    const other = { name: '가상법', articles: [{ jo: 9, joSub: 0, label: '제9조', title: '시설', text: `① 시장ㆍ군수ㆍ구청장은 시설을 설치하여야 한다. 다만, 섬 지역은 그러하지 아니하다.\n② ${ref} 단서에 따른 노인의 범위는 조례로 정한다.` }] };
    const o = delegations(other, resolveHome('경기도 수원시'))[0];
    assert.equal(o?.optional, false, ref);
    assert.equal(o?.ask, undefined, ref);
  }
});

test('건강검진: “광역시ㆍ특별자치도 또는 시ㆍ군ㆍ구”는 시·군을 둔 강원·전북특별자치도 본청 몫이 아님 (어촌ㆍ어항법 제36조)', () => {
  const law = { articles: [{ jo: 36, joSub: 0, label: '제36조', title: '어항관리규정', text: '제36조(어항관리규정) 광역시ㆍ특별자치도 또는 시ㆍ군ㆍ구는 어항관리규정을 조례로 정하여야 한다.' }] };
  assert.equal(delegations(law, resolveHome('강원특별자치도')).length, 0);
  assert.equal(delegations(law, resolveHome('제주특별자치도')).length, 1);
  assert.equal(delegations(law, resolveHome('강원특별자치도 강릉시')).length, 1);
});

test('건강검진: 주어나 조례 앞에 나열한 단위에 도가 없으면 일반 도 본청 몫이 아님 (어촌ㆍ어항법 제36조·국토계획법 시행령 제82조)', () => {
  const fish = { articles: [{ jo: 36, joSub: 0, label: '제36조', title: '어항관리규정', text: '제36조(어항관리규정) 광역시ㆍ특별자치도 또는 시ㆍ군ㆍ구(자치구를 말한다. 이하 같다)는 어항의 효율적인 관리에 필요한 어항관리규정을 조례로 정하여야 한다.' }] };
  assert.equal(delegations(fish, resolveHome('경상북도')).length, 0);
  assert.equal(delegations(fish, resolveHome('경상북도 포항시')).length, 1);
  const plan = { articles: [{ jo: 82, joSub: 0, label: '제82조', title: '도시ㆍ군계획조례', text: '① 공동구협의회의 구성ㆍ운영에 필요한 사항은 특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도ㆍ시 또는 군의 도시ㆍ군계획조례로 정한다.' }] };
  assert.equal(delegations(plan, resolveHome('충청남도')).length, 0);
  // 조례 앞에 “시ㆍ도”를 따로 적었으면 주어에 도가 없어도 도 몫 (국토계획법 제52조의2⑤)
  const fee = { articles: [{ jo: 52, joSub: 2, label: '제52조의2', title: '공공시설등의 설치비용 등', text: '⑤ 특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도ㆍ시 또는 군은 납부받은 설치 비용의 100분의 10 이상을 우선 사용하여야 한다. 이 경우 설치 비용의 사용기준 등 필요한 사항은 해당 시ㆍ도 또는 대도시의 조례로 정한다.' }] };
  assert.equal(delegations(fee, resolveHome('경기도')).length, 1);
});

test('건강검진: 조의 주체가 부담금을 매기는 “○○사업자”면 조건부 (수도법 시행령 제65조) — 교육을 받는 사업자는 아님', () => {
  const water = { articles: [{ jo: 65, joSub: 0, label: '제65조', title: '원인자부담금', text: '제65조(원인자부담금)\n①수도사업자는 원인을 제공한 자에게 원인자부담금을 부담하게 하려면 미리 협의하여야 한다.\n⑥제3항 및 제5항에 따른 비용의 산출에 필요한 세부기준은 해당 지방자치단체의 조례로 정한다.' }] };
  assert.equal(delegations(water, resolveHome('경상북도'))[0]?.optional, true);
  const edu = { articles: [{ jo: 13, joSub: 0, label: '제13조', title: '교통사업자 등에 대한 교육', text: '제13조(교통사업자 등에 대한 교육)\n① 교통사업자는 시ㆍ도지사 또는 시장ㆍ군수ㆍ구청장이 실시하는 교육을 받아야 한다.\n⑦ 교육의 방법, 내용 및 경비 등에 관하여 필요한 사항은 해당 지방자치단체의 조례로 정한다.' }] };
  assert.equal(delegations(edu, resolveHome('경기도'))[0]?.optional, false);
});

test('건강검진: 같은 일 위원회 — 옛 이름·합친 이름은 인정, 다른 대상 위원회는 아님', () => {
  const ord = (name, articles) => ({ name, articles });
  const has = (o, term, opt) => committeesOf(o).some((c) => committeeMatch(term, c, opt));
  // 옛 이름 “청소년육성위원회” = 법의 지방청소년정책위원회
  const anyang = ord('안양시 청소년 육성 기본 조례', [{ label: '제4조', title: '청소년육성위원회', text: '① 시장은 청소년 육성에 관한 주요 시책을 심의하기 위하여 안양시 청소년육성위원회(이하 “위원회”라 한다)를 둔다.' }]);
  assert.ok(has(anyang, '지방청소년정책위원회'));
  // 청소년참여위원회·난독증 지원위원회는 다른 일
  const goyang = ord('고양시 청소년참여위원회 운영 조례', [{ label: '제2조', title: '설치', text: '시장은 청소년정책에 관한 의견수렴과 참여촉진을 위해 고양시 청소년참여위원회(이하 “위원회”라 한다)를 둔다.' }]);
  assert.ok(!has(goyang, '지방청소년정책위원회'));
  const dys = ord('안양시 난독증 아동ㆍ청소년 지원 조례', [{ label: '제5조', title: '위원회의 설치', text: '시장은 난독증 청소년에 대한 시행계획 심의와 자문을 위하여 안양시 난독증 아동ㆍ청소년 지원위원회(이하 “위원회”라 한다)를 둘 수 있다.' }]);
  assert.ok(!has(dys, '지방청소년정책위원회'));
  // 심사 위원회는 빼고 본다
  const council = ord('안양시의회 청소년의회 운영에 관한 조례', [{ label: '제9조', title: '심사위원회', text: '② 의장은 제안을 선정·심사하기 위하여 청소년의회활동 심사위원회(이하 “위원회”라 한다)를 구성·운영 할 수 있다.' }]);
  assert.ok(!has(council, '지방청소년정책위원회'));
  // 합친 위원회 (제목이 “기능”인 조에서 정함)
  const gyeryong = ord('계룡시 보건의료 및 건강생활실천 심의위원회 설치 및 운영 조례', [{ label: '제2조', title: '기능', text: '① 계룡시 보건의료 및 건강생활실천심의위원회(이하 “위원회”라 한다)는 다음 각 호의 사항에 대하여 자문 및 심의한다.' }]);
  assert.ok(has(gyeryong, '지역보건의료심의위원회'));
  assert.ok(has(gyeryong, '건강생활실천협의회'));
  // 다른 위원회가 대신할 수 있는 위임: 이름이 달라도 앞 두 글자·두는 목적으로
  const hadong = ord('하동군 사회복지사 등의 처우 및 지위 향상에 관한 조례', [{ label: '제10조', title: '위원회 설치', text: '① 군수는 … 사회복지사 등 처우 및 지위향상위원회(이하“위원회”라 한다)를 둔다.' }]);
  assert.ok(has(hadong, '처우개선위원회', { substitutable: true }));
  assert.ok(!has(hadong, '처우개선위원회'));
  const sdm = ord('서대문구 사회복지사 등의 처우 및 지위향상을 위한 조례', [{ label: '제8조', title: '위원회 설치', text: '① 구청장은 사회복지사 등의 처우 개선 및 지위 향상 등을 자문하기 위하여 서울특별시 서대문구 사회복지사 등 지원위원회(이하 “위원회”라 한다)를 둔다.' }]);
  assert.ok(has(sdm, '처우개선위원회', { substitutable: true }));
  // “운영위원회”처럼 짧은 이름은 쓰지 않는다
  assert.ok(!has(gyeryong, '운영위원회'));
});

test('건강검진: 광역시 관할 군은 도시ㆍ군계획조례 위임 몫이 아님 (국토계획법 제2조)', () => {
  const law = { articles: [{ jo: 82, joSub: 0, label: '제82조', title: '도시ㆍ군계획조례', text: '① 필요한 사항은 특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도ㆍ시 또는 군의 도시ㆍ군계획조례로 정한다.' }] };
  assert.equal(delegations(law, resolveHome('대구광역시 달성군')).length, 0);
  assert.equal(delegations(law, resolveHome('충청북도 괴산군')).length, 1);
  // 시·군을 둔 강원·전북특별자치도도 아님 (특별자치도가 시·군과 나란함 = 제주)
  assert.equal(delegations(law, resolveHome('강원특별자치도')).length, 0);
  assert.equal(delegations(law, resolveHome('제주특별자치도')).length, 1);
});

test('건강검진: 단위 나열에 우리 단위가 없으면 광역·단층 기관 몫이 아님 (지방재정법 시행령 제36조의2)', () => {
  const law = { articles: [{ jo: 36, joSub: 2, label: '제36조의2', title: '조정교부금', text: '③ 조정교부금의 교부율ㆍ산정방법 및 교부시기 등에 관하여 필요한 사항은 특별시ㆍ광역시의 조례로 정한다.' }] };
  assert.equal(delegations(law, resolveHome('제주특별자치도')).length, 0);
  assert.equal(delegations(law, resolveHome('세종특별자치시')).length, 0);
  assert.equal(delegations(law, resolveHome('대전광역시')).length, 1);
  // 제주특별법은 “도조례로”
  const jeju = { articles: [{ jo: 10, joSub: 0, label: '제10조', title: '사무', text: '② 그 밖에 필요한 사항은 도조례로 정한다.' }] };
  assert.equal(delegations(jeju, resolveHome('제주특별자치도')).length, 1);
});

test('건강검진: “제1항에 따른 …은 조례로” — 앞 항이 지자체·기관의 “할 수 있다”면 조건부 (지역보건법 제25조)', () => {
  const fee = { articles: [{ jo: 25, joSub: 0, label: '제25조', title: '수수료 등', text: '① 지역보건의료기관은 그 시설을 이용한 자로부터 수수료와 진료비를 징수할 수 있다.\n② 제1항에 따른 수수료와 진료비는 보건복지부령으로 정하는 기준에 따라 해당 지방자치단체의 조례로 정한다.' }] };
  assert.equal(delegations(fee, resolveHome('울산광역시'))[0]?.optional, true);
  // 앞 항 주어가 주민이면 지자체는 절차를 정해야 한다
  const petition = { articles: [{ jo: 20, joSub: 0, label: '제20조', title: '주민의 감사 청구', text: '① 주민은 … 감사를 청구할 수 있다.\n② 제1항에 따른 청구의 절차는 해당 지방자치단체의 조례로 정한다.' }] };
  assert.equal(delegations(petition, resolveHome('울산광역시'))[0]?.optional, false);
});

test('건강검진: 위원회 이름이 장 제목에만 있어도 같은 위원회로 본다 (영천시 장애인 복지증진 조례 제2장)', () => {
  const ord = { name: '영천시 장애인 복지증진 조례', chapters: ['제1장 총칙', '제2장 영천시 장애인복지위원회 설치 및 운영'], articles: [{ label: '제4조', title: '위원회의 기능', text: '위원회는 다음 각 호의 사항을 심의한다.' }] };
  assert.ok(committeesOf(ord).some((c) => committeeMatch('지방장애인복지위원회', c)));
});

test('건강검진: 통합특별시는 “도의 조례”를 받고 “특별시의 조례”는 받지 않는다 (통합특별시법 제11조)', () => {
  const doLaw = { articles: [{ jo: 13, joSub: 0, label: '제13조', title: '지원', text: '② 지원에 필요한 사항은 도의 조례로 정한다.' }] };
  const seoul = { articles: [{ jo: 10, joSub: 0, label: '제10조', title: '재산세', text: '② 교부기준 등 필요한 사항은 특별시의 조례로 정한다.' }] };
  assert.equal(delegations(doLaw, resolveHome('전남광주통합특별시')).length, 1);
  assert.equal(delegations(seoul, resolveHome('전남광주통합특별시')).length, 0);
});

test('건강검진: 시행령이 본법을 「정식 이름」 제N조로 인용해도 본법 조항으로 읽는다 (건전가정의례법 시행령 제2조)', () => {
  const law = { name: '건전가정의례의 정착 및 지원에 관한 법률 시행령', articles: [{ jo: 2, joSub: 0, label: '제2조', title: '명예가정의례지도원', text: '① 「건전가정의례의 정착 및 지원에 관한 법률」 제8조에 따른 명예가정의례지도원은 …\n③ 명예가정의례지도원의 운영에 관한 세부사항은 조례로 정한다.' }] };
  assert.deepEqual(delegations(law, resolveHome('인천광역시 남동구'))[0]?.lawRefs, ['8-0-']);
});

// ── 1바퀴 검토(위임 판정) 고정 시험 ──
const A = (jo, label, title, text, joSub = 0) => ({ jo, joSub, label, title, text });
const kindOf = (law, org) => { const d = delegations(law, resolveHome(org))[0]; return d ? (d.residual ? '나머지' : d.optional ? '조건부' : '의무') : '-'; };

test('위임 판정: 지자체가 “감면할 수 있다”고 한 감면을 조례로 넘기면 조건부 — 점용료 자체를 정하라는 위임은 그대로 의무', () => {
  // 시행령이 근거로 든 본법 항이 “… 임대료를 … 감면할 수 있다” (소부장법 제48조③ ← 시행령 제71조③)
  const base = [A(48, '제48조', '특화단지의 지원', '② 국가 및 지방자치단체는 특화단지에 입주하는 기업에 대한 비용을 지원할 수 있다.\n③ 국가 및 지방자치단체는 「공유재산 및 물품 관리법」에도 불구하고 특화단지에 입주하는 기업과 연구기관에 대하여 국유ㆍ공유 재산의 임대료를 대통령령으로 정하는 바에 따라 감면할 수 있다.')];
  const s = '③ 법 제48조제3항에 따른 공유재산 임대료 감면의 대상사업 및 감면율 등 세부적인 사항은 고용 창출, 특화단지 및 지역 경제 활성화에 미치는 영향 등을 고려하여 해당 지방자치단체의 조례로 정한다.';
  assert.equal(baseMayFor(base, ['48-0-3'], ['특화단지'], resolveHome('충청북도 음성군'), s), true);
  // “국가 및 지방자치단체가 … 임대하는 경우 … 대부료는 … 감면할 수 있다”(새만금법 제58조④)도
  const sae = [A(58, '제58조', '세제 및 자금지원 등', '④ 국가 및 지방자치단체가 새만금사업지역에 입주하는 기업에 대하여 국공유 재산을 임대하는 경우 해당 국공유 재산의 사용료 또는 대부료는 대통령령으로 정하는 바에 따라 감면할 수 있다.')];
  assert.equal(baseMayFor(sae, ['58-0-4'], ['대부료'], resolveHome('대전광역시'), '③ 법 제58조제4항에 따른 공유재산 사용료등의 감면대상 사업 및 사용료등의 감면율 등 세부 사항은 해당 지방자치단체의 조례로 정한다.'), true);
  // 반대: 본법은 “징수하여야 한다 … 다만, … 감면할 수 있다”이고 위임은 점용료 자체 (공유수면법 제13조① ← 시행령 제13조③)
  const sea = [A(13, '제13조', '공유수면 점용료ㆍ사용료의 징수', '① 공유수면관리청은 점용ㆍ사용허가를 받은 자로부터 매년 공유수면 점용료 또는 사용료(이하 "점용료ㆍ사용료"라 한다)를 징수하여야 한다. 다만, 다음 각 호의 어느 하나에 해당하는 경우에는 대통령령으로 정하는 바에 따라 점용료ㆍ사용료를 감면할 수 있다.')];
  assert.equal(baseMayFor(sea, ['13-0-1'], ['공유수면', '점용료'], resolveHome('대전광역시'), '③ 법 제13조제1항 각 호 외의 부분 후단에 따라 공유수면에 대한 점용료ㆍ사용료는 제1항에 따른 산정기준에서 정한 범위에서 해당 지방자치단체의 조례로 정한다.'), false);
  // 같은 항 안에서 “감면할 수 있다. 이 경우 … 감면율 등 … 조례로” (반도체특별법 제15조④)
  const chip = { name: '반도체특별법', articles: [A(15, '제15조', '반도체클러스터 입주 기업ㆍ기관 등 지원', '④ 국가 및 지방자치단체는 반도체클러스터에 입주하는 기업ㆍ기관에 대하여 국유재산ㆍ공유재산의 사용료ㆍ대부료를 감면할 수 있다. 이 경우 국유재산의 사용료ㆍ대부료 및 감면율은 대통령령으로 정하는 바에 따르며, 공유재산의 사용료ㆍ대부료 감면대상 사업, 사용료ㆍ대부료 및 감면율 등 세부적인 사항은 해당 지방자치단체의 조례로 정한다.')] };
  assert.equal(kindOf(chip, '대전광역시'), '조건부');
});

test('위임 판정: 시행령이 근거 조항을 적지 않아도 본법이 같은 이름의 기관을 “설치ㆍ운영할 수 있다”면 조건부 (과학기술기본법 시행령 제9조)', () => {
  const base = [A(8, '제8조의4', '과학기술전문 자문기구', '① 중앙행정기관의 장 및 지방자치단체의 장은 필요한 경우 과학기술 분야의 정책을 자문하기 위하여 자문기구(이하 "과학기술전문 자문기구"라 한다)를 설치ㆍ운영할 수 있다.', 4)];
  const s = '지방자치단체에 설치하는 과학기술전문 자문기구(이하 "지방과학기술전문 자문기구"라 한다)의 구성 및 운영에 관한 사항은 해당 지방자치단체의 조례로 정한다.';
  assert.equal(baseMayFor(base, [], ['지방과학기술전문', '자문기구'], resolveHome('대구광역시'), s), true);
  // 반대: 본법에는 이름이 다른 자문기구만 “둘 수 있다” — 꼬리(“자문기구”)만 같아서는 아니다
  const other = [A(5, '제5조', '에너지 자문', '① 지방자치단체의 장은 에너지 정책 자문기구를 둘 수 있다.')];
  assert.equal(baseMayFor(other, [], ['지방과학기술전문', '자문기구'], resolveHome('대구광역시'), s), false);
});

test('위임 판정: 교육감 사무는 위임 문장에 “교육감”이 없어도 그 일을 맡은 항의 주어로 교육청 몫으로 거른다 — 지자체장과 함께 맡으면 그대로', () => {
  const academy = { name: '학원법', articles: [A(17, '제17조', '행정처분', '① 교육감은 학원이 다음 각 호의 어느 하나에 해당하면 그 등록을 말소할 수 있다.\n1. 거짓으로 등록을 한 경우\n④ 제1항부터 제3항까지에 따른 행정처분의 기준과 그 밖에 필요한 사항은 조례로 정한다.')] };
  assert.equal(kindOf(academy, '대전광역시'), '-');
  assert.equal(kindOf(academy, '경기도 수원시'), '-');
  const teacher = { name: '직업교육훈련 촉진법', articles: [A(7, '제7조의4', '취업전담교사 지정ㆍ운영', '① 시ㆍ도교육감은 직업교육훈련 활성화를 위하여 취업전담교사를 둘 수 있다.\n③ 취업전담교사 배치 기준 등 취업전담교사 운영에 필요한 사항은 시ㆍ도의 조례로 정한다.', 4)] };
  assert.equal(kindOf(teacher, '경기도'), '-');
  const staff = { name: '정원규정', articles: [A(20, '제20조', '정원의 규정', '① 시ㆍ도 교육청에 두는 지방공무원 정원의 총수는 다음 각 호의 구분에 따라 해당 시ㆍ도의 조례로 정한다.')] };
  assert.equal(kindOf(staff, '대전광역시'), '-');
  // 반대: “시ㆍ도교육감 및 시장ㆍ군수ㆍ자치구의 구청장은” — 지자체장도 맡는다 (평생교육법 제21조)
  const hall = { name: '평생교육법', articles: [A(21, '제21조', '평생학습관 등의 설치ㆍ운영 등', '① 시ㆍ도교육감 및 시장ㆍ군수ㆍ자치구의 구청장은 평생학습관을 설치 또는 지정ㆍ운영하여야 한다.\n④ 제1항 및 제2항에 따른 평생학습관의 설치ㆍ운영 등에 필요한 사항은 해당 지방자치단체의 조례로 정한다.')] };
  assert.equal(kindOf(hall, '경기도 수원시'), '의무');
});

test('위임 판정: 법이 “둘 수 있다”고 한 기관 — “○○하는 기구”, 줄임말로 적은 위임, “제N항에 따른”이 낀 묶음 이름, 지정 기관', () => {
  const youth = { name: '청소년 기본법', articles: [A(26, '제26조', '청소년육성 전담기구의 설치', '① 청소년육성에 관한 업무를 효율적으로 운영하기 위하여 시ㆍ도 및 시ㆍ군ㆍ구에 청소년육성에 관한 업무를 전담하는 기구를 따로 설치할 수 있다.\n② 제1항에 따른 청소년육성 전담기구의 사무 범위, 조직 등에 필요한 사항은 조례로 정한다.')] };
  assert.equal(kindOf(youth, '대전광역시'), '조건부');
  const food = { name: '식생활교육지원법', articles: [A(20, '제20조', '시ㆍ도 및 시ㆍ군ㆍ구 식생활 교육 위원회', '① 시ㆍ도 식생활 교육 위원회(이하 "시ㆍ도위원회"라 한다)와 시ㆍ군ㆍ구 식생활 교육 위원회(이하 "시ㆍ군ㆍ구위원회"라 한다)를 둘 수 있다.\n④ 시ㆍ도위원회 및 시ㆍ군ㆍ구위원회의 구성과 운영 등 시ㆍ도 및 시ㆍ군ㆍ구 식생활 교육에 필요한 사항은 해당 지방자치단체의 조례로 정한다.')] };
  assert.equal(kindOf(food, '대전광역시'), '조건부');
  // 제목이 두 단계를 함께 적었으면 시·군·구 몫도 남긴다
  assert.equal(kindOf(food, '경기도 수원시'), '조건부');
  const env = { name: '환경교육법', articles: [A(25, '제25조', '지역환경교육센터의 지정', '① 시ㆍ도지사는 기후에너지환경부장관과 협의하여 광역환경교육센터를 지정할 수 있다.\n② 시장ㆍ군수ㆍ구청장은 시ㆍ도지사와 협의하여 기초환경교육센터를 지정할 수 있다.\n③ 시ㆍ도지사는 예산의 범위에서 제1항에 따른 광역환경교육센터 및 제2항에 따른 기초환경교육센터(이하 "지역환경교육센터"라 한다)에서 수행하는 환경교육에 필요한 비용의 일부를 지원할 수 있다.\n④ 지역환경교육센터의 지정요건은 제24조제2항을 준용하되, 그 밖에 지정 및 운영에 필요한 사항은 시ㆍ도 또는 시ㆍ군ㆍ구의 조례로 정한다.')] };
  assert.equal(kindOf(env, '대전광역시'), '조건부');
  const jb = { name: '전북특별자치도 설치 및 글로벌생명경제도시 조성을 위한 특별법', articles: [A(39, '제39조', '자동차 대체부품의 성능ㆍ품질 인증 등', '① 도지사는 도조례로 정하는 기준에 적합한 자를 대체부품인증기관으로 지정하여 대체부품의 성능 및 품질을 인증하게 할 수 있다.\n④ 제1항에 따른 대체부품인증기관의 지정 절차, 대체부품의 성능 및 품질의 인증 기준ㆍ방법 등에 필요한 사항은 도조례로 정한다.')] };
  assert.equal(kindOf(jb, '전북특별자치도'), '조건부');
  // 반대: 위임이 기관을 넘어 “그 밖에 필요한 사항”까지 넘기고 같은 조가 제도 시행을 “하여야 한다”로 지우면 의무 (지방재정법 제39조)
  const budget = { name: '지방재정법', articles: [A(39, '제39조', '지방예산 편성 등 예산과정의 주민 참여', '① 지방자치단체의 장은 예산과정에 주민이 참여할 수 있는 제도(이하 이 조에서 "주민참여예산제도"라 한다)를 마련하여 시행하여야 한다.\n② 다음 각 호의 사항을 심의하기 위하여 지방자치단체의 장 소속으로 주민참여예산위원회 등 주민참여예산기구(이하 "주민참여예산기구"라 한다)를 둘 수 있다.\n⑤ 주민참여예산기구의 구성ㆍ운영과 그 밖에 필요한 사항은 해당 지방자치단체의 조례로 정한다.')] };
  assert.equal(kindOf(budget, '대전광역시'), '의무');
});

test('위임 판정: 근거 조항이 붙은 주어 나열(“… 관리하는 특별시장ㆍ광역시장, 시장ㆍ군수 또는 구청장이나 … 수탁자는”)을 한 주어로 읽는다 (주차장법 제9조)', () => {
  const park = { name: '주차장법', articles: [A(9, '제9조', '노상주차장의 주차요금 징수 등', '① 제8조제1항에 따라 노상주차장을 관리하는 특별시장ㆍ광역시장, 시장ㆍ군수 또는 구청장이나 노상주차장관리 수탁자(이하 이들을 합하여 "노상주차장관리자"라 한다)는 주차장에 자동차를 주차하는 사람으로부터 주차요금을 받을 수 있다.\n② 제1항에 따른 주차요금의 요율 및 징수방법 등은 해당 지방자치단체의 조례로 정한다.')] };
  assert.equal(kindOf(park, '대전광역시'), '조건부');
  assert.equal(kindOf(park, '경기도 수원시'), '조건부');
  // 주어에 도지사가 없다 — 시·군을 둔 도 본청 몫이 아니다
  assert.equal(kindOf(park, '경기도'), '-');
  assert.equal(kindOf(park, '강원특별자치도'), '-');
});

test('위임 판정: 단계는 그 일을 맡은 기관으로 — 거쳐 가는 기관·다른 항의 기관은 빼고, 기관장 나열에 도지사·구청장이 없으면 그 단계 몫이 아님', () => {
  const nutrition = { name: '국민영양관리법', articles: [A(8, '제8조', '국민영양관리시행계획', '① 시장ㆍ군수ㆍ구청장은 기본계획에 따라 매년 국민영양관리시행계획(이하 "시행계획"이라 한다)을 수립ㆍ시행하여야 하며 그 시행계획 및 추진실적을 시ㆍ도지사를 거쳐 보건복지부장관에게 제출하여야 한다.\n③ 시행계획의 수립 및 추진 등에 필요한 사항은 보건복지부령으로 정하는 기준에 따라 해당 지방자치단체의 조례로 정한다.')] };
  assert.equal(kindOf(nutrition, '대전광역시'), '-');
  assert.equal(kindOf(nutrition, '경기도 수원시'), '의무');
  const walk = { name: '지속가능 교통물류 발전법', articles: [A(37, '제37조', '보행교통 실태조사 등', '② 특별시장ㆍ광역시장ㆍ특별자치시장ㆍ시장 또는 군수는 제1항의 실태조사를 기초로 5년마다 보행교통 개선지표를 수립하여야 한다.\n③ 국토교통부장관은 제2항에 따른 개선지표를 종합하여 종합지표를 작성하여야 한다.\n⑥ 제2항 및 제3항에 따른 보행교통 개선지표 등의 수립에 필요한 사항은 각각 국토교통부령 및 조례로 정한다.')] };
  assert.equal(kindOf(walk, '대전광역시'), '의무');
  assert.equal(kindOf(walk, '경기도 수원시'), '의무');
  assert.equal(kindOf(walk, '경기도'), '-');
  assert.equal(kindOf(walk, '대전광역시 유성구'), '-');
  const vice = { name: '지방자치법 시행령', articles: [A(71, '제71조', '부시장ㆍ부지사 등의 수와 직급 등', '④ 행정부시장ㆍ행정부지사는 시ㆍ도의 사무를 총괄한다. 다만, 시ㆍ도의 정무부시장ㆍ정무부지사는 해당 시ㆍ도의 조례로 정하는 바에 따라 행정부시장ㆍ행정부지사의 업무를 분담하여 수행할 수 있다.\n⑤ 제4항 단서에 따라 행정부시장ㆍ행정부지사의 업무를 분담하여 수행하는 정무부시장ㆍ정무부지사에 대한 명칭은 조례로 정한다.\n⑦ 시의 부시장, 군의 부군수와 자치구의 부구청장의 직급은 다음 각 호의 기준에 따른다.\n1. 인구 50만 미만의 시ㆍ군 및 자치구: 지방부이사관')] };
  assert.equal(kindOf(vice, '대전광역시'), '의무');
  assert.equal(kindOf(vice, '경기도 수원시'), '-');
  // 반대: 법령이 “시장ㆍ군수”를 구청장까지 넓혀 정의했으면 자치구 몫 (온천법 제5조·제20조)
  const spa = { name: '온천법', articles: [
    A(5, '제5조', '온천공보호구역의 지정 등', '① 특별자치시장ㆍ특별자치도지사ㆍ시장ㆍ군수 또는 자치구의 구청장(이하 "시장ㆍ군수"라 한다)은 온천공보호구역을 지정할 수 있다.'),
    A(20, '제20조', '온천의 공동급수', '① 시장ㆍ군수는 특히 필요하다고 인정할 때에는 법인ㆍ단체 또는 개인으로 하여금 공동으로 급수하게 할 수 있다.\n② 제1항에 따라 공동급수를 할 수 있는 법인ㆍ단체 또는 개인의 자격요건, 공동급수에 따른 사용료, 그 밖에 공동급수의 실시에 관하여 필요한 사항은 해당 지방자치단체의 조례로 정한다.')] };
  assert.ok(delegations(spa, resolveHome('대전광역시 유성구')).some((d) => d.label === '제20조'));
  // 반대: 괄호 속 덧붙임(“… 특별시장ㆍ광역시장 … 이 도로관리청이 되는 일반국도는 제외한다”)은 그 항의 단계가 아니다 (도로법 시행령 제69조)
  const road = { name: '도로법 시행령', articles: [A(69, '제69조', '점용료의 산정기준 및 조정', '① 고속국도 및 일반국도(법 제23조제2항에 따라 특별시장ㆍ광역시장ㆍ특별자치시장ㆍ특별자치도지사 또는 시장이 도로관리청이 되는 일반국도는 제외한다. 이하 이 조에서 같다)에서 징수하는 점용료(이하 "점용료"라 한다)는 별표 3의 점용료 산정기준에 따른다.\n② 제1항에 따른 고속국도 및 일반국도 외의 도로에서 징수하는 점용료는 별표 3의 점용료 산정기준에서 규정한 범위에서 해당 지방자치단체의 조례로 정한다.')] };
  assert.equal(kindOf(road, '경기도 수원시'), '의무');
});

test('위임 판정: “다만, 도, 구 및 광역시의 군의 경우에는 위원회를 두지 아니할 수 있다” — 그 단위만 조건부 (도시숲법 제13조)', () => {
  const forest = { name: '도시숲법', articles: [A(13, '제13조', '도시숲등의 조성ㆍ관리 심의위원회', '① 다음 각 호의 사항을 심의하기 위하여 지방자치단체에 도시숲등의 조성ㆍ관리 심의위원회(이하 이 조에서 "위원회"라 한다)를 둔다. 다만, 지방자치단체 중 도, 구 및 광역시의 군의 경우에는 위원회를 두지 아니할 수 있다.\n1. 도시숲등 조성ㆍ관리계획의 수립에 관한 사항\n⑤ 제1항부터 제3항까지의 규정에 따른 위원회의 구성과 운영 등에 필요한 사항은 지방자치단체의 조례로 정한다.')] };
  assert.equal(kindOf(forest, '경기도'), '조건부');
  assert.equal(kindOf(forest, '대전광역시 유성구'), '조건부');
  assert.equal(kindOf(forest, '대구광역시 달성군'), '조건부');
  // 반대: 단서에 들지 않은 광역시·시·일반 군은 그대로 의무
  assert.equal(kindOf(forest, '대전광역시'), '의무');
  assert.equal(kindOf(forest, '경기도 수원시'), '의무');
  assert.equal(kindOf(forest, '충청북도 괴산군'), '의무');
});

test('위임 판정: “시ㆍ도의 조례 및 시ㆍ군ㆍ구의 조례로”처럼 조례를 둘 나열하면 두 단계 모두 몫 (기초연금법 제25조)', () => {
  const pension = { name: '기초연금법', articles: [A(25, '제25조', '비용의 분담', '② 국가가 부담하는 비용을 뺀 비용은 시ㆍ도와 시ㆍ군ㆍ구가 상호 분담한다. 이 경우, 그 부담비율은 노인인구 비율 및 재정여건 등을 고려하여 보건복지부장관과 협의하여 시ㆍ도의 조례 및 시ㆍ군ㆍ구의 조례로 정한다.')] };
  assert.equal(kindOf(pension, '대전광역시'), '의무');
  assert.equal(kindOf(pension, '경기도 수원시'), '의무');
  const ad = { name: '옥외광고물법 시행령', articles: [A(32, '제32조', '옥외광고심의위원회의 구성ㆍ운영', '⑩ 제1항부터 제9항까지에서 규정한 사항 외에 심의위원회 및 소위원회의 구성ㆍ운영 등에 필요한 사항은 시ㆍ도 조례 또는 시ㆍ군ㆍ구 조례로 정한다.')] };
  assert.notEqual(kindOf(ad, '경기도'), '-');
  // 반대: 기초 단위만 적은 조례(“시ㆍ군ㆍ구의 조례로”)는 여전히 시·도 몫이 아니다
  const low = { name: '시험법', articles: [A(3, '제3조', '부담', '② 그 부담비율은 시ㆍ군ㆍ구의 조례로 정한다.')] };
  assert.equal(kindOf(low, '대전광역시'), '-');
});

// ── 1바퀴 검토(인용) 반영 ──
const cite = (text, title = '', label = '제1조') => citedLaws({ articles: [{ label, title, text }] });

test('건강검진: 다른 자치법규를 고치거나 폐지하는 개정문 조의 인용은 현행과 맞대지 않는다', () => {
  // 조 제목 “「…」의 개정” + “다음과 같이 개정한다”
  assert.deepEqual(cite('「대구광역시 남구 계약심사업무 처리 규칙」 일부를 다음과 같이 개정한다. 제3조제3호나목 중 “「건설기술관리법」제2조제3호”를 “「건설기술 진흥법」제2조제3호”로 한다.', '「대구광역시 남구 계약심사업무 처리 규칙」의 개정'), []);
  // 제목 없이 섞여 온 부칙 개정문 조각
  assert.deepEqual(cite('제12조 중 “「용인시 시설관리공단 설치 조례」”를 “「용인시 용인도시공사 설립 및 운영 조례」”로 하고, “용인시 시설관리공단”을 “용인도시공사”로 한다.', '', '제12조'), []);
  assert.deepEqual(cite('제6조 중 「단양군 사회단체보조금 지원 조례」 및 「단양군 보조금 지원 조례」를 “「단양군 지방보조금 관리 조례」”로 한다.', '', '제6조'), []);
  // 폐지 문장
  assert.deepEqual(cite('「단양군 보조금 관리조례」와「단양군 사회단체보조금 지원 조례」는 이를 폐지한다.', '폐지조례', '제2조'), []);
  assert.deepEqual(cite('「안양시 시설관리공단 설치 조례」는 공사 등기일에 폐지한다.', '다른 조례의 폐지', '제2조'), []);
  // 제목 자리에 약칭 괄호만 붙어 온 조각도 개정문 (단양군 군세 기본 조례 제2조)
  assert.deepEqual(cite('제2조 제1항 각 호 외의 부분 중 “「지방세기본법」(이하 “법”이라 한다) 제138조1항3호”를 “「지방세기본법」(이하 “법”이라 한다) 제146조제1항3호”로 한다.', '(이하 “법”이라 한다)', '제2조'), []);
  // 제목 있는 조 안에 든 바꾸기 따옴표(약칭 따옴표가 한 겹 더 든 것)도 뺀다 — 따옴표 밖 인용은 그대로
  assert.deepEqual(cite('부칙 제2조 중 “「지방세기본법」(이하 “법”이라 한다) 제138조”를 “「지방세기본법」 제146조”로 하고, 「지방세징수법」 제3조에 따른다.', '경과조치').map((c) => c.display), ['지방세징수법']);
  // 반대 방향: 살아 있는 조의 폐지·개정 낱말은 인용을 지우지 않는다
  assert.deepEqual(cite('시장은 「가나법」을 근거로 한 지정을 폐지한다.', '지정의 폐지').map((c) => c.display), ['가나법']);
  assert.deepEqual(cite('「가나법」 제5조에 따른 계획을 개정할 때에는 위원회의 심의를 거친다.', '계획의 개정').map((c) => c.display), ['가나법']);
});

test('건강검진: 붙어 온 호 머리(“제43조의2”+“3.”)는 뗀 읽기도 함께 두고, 현행에 있는 쪽으로 맞댄다', async () => {
  const { locIssue } = await import('../src/checkup/index.js');
  const c = cite('다음 각 호의 법령에서 정하고 있는 것은 제외한다.1. 「국민건강보험법」제104조 및 「국민건강보험법 시행령」제75조2. 「노인장기요양보험법 시행규칙」제43조의23. 「의료급여법」제32조의3 및 「의료급여법 시행령」제18조의24. 「어린이집 공익신고자에 대한 포상금 지급에 관한 규정」');
  const ltc = c.find((x) => x.name === '노인장기요양보험법시행규칙'), med = c.find((x) => x.name === '의료급여법'), dec = c.find((x) => x.name === '의료급여법시행령');
  assert.deepEqual([locText(ltc.locs[0]), locText(ltc.locs[0].alt)], ['제43조의23', '제43조의2']);
  assert.deepEqual([locText(dec.locs[0]), locText(dec.locs[0].alt)], ['제18조의24', '제18조의2']);
  assert.equal(med.locs[0].alt, undefined); // “제32조의3 및” — 뒤에 호 머리가 붙지 않음
  assert.match(ltc.context, /제43조의2$/); // 문장도 호 경계에서 끊는다
  const law = { structure: { '43-2': { hangs: {} } } };
  assert.equal(locIssue(law, ltc.locs[0]), null);
  // 반대 방향: 뗀 읽기도 현행에 없으면 그대로 “없는 조문”, 긴 쪽이 현행에 있으면 정상
  assert.equal(locIssue({ structure: {} }, ltc.locs[0]), 'missingArticle');
  assert.equal(locIssue({ structure: { '43-23': { hangs: {} } } }, ltc.locs[0]), null);
  // 끝 숫자가 다음 호 번호가 아니면 붙은 것으로 보지 않는다
  const d = cite('1. 「가나법」 제3조 2. 「다라법」 제5조의14. 「마바법」 제2조');
  assert.equal(d.find((x) => x.name === '다라법').locs[0].alt, undefined);
});

test('건강검진: 「동법 시행령」·「법 시행규칙」·같은 법 「시행령」은 직전 법령의 하위법령, 낫표 안 약칭 괄호는 떼고 낫표 자리를 알린다', () => {
  assert.deepEqual(cite('이 조례는「국토의 계획 및 이용에 관한 법률」(이하“법”이라 한다) 제47조 및「동법 시행령」제41조의 규정에 의한').map((c) => `${c.display}:${c.locs.map(locText)}`),
    ['국토의 계획 및 이용에 관한 법률:제47조', '국토의 계획 및 이용에 관한 법률 시행령:제41조']);
  assert.deepEqual(cite('「지방재정법」 제39조 및 「동법시행령」 제46조').map((c) => c.name), ['지방재정법', '지방재정법시행령']);
  assert.deepEqual(cite('「공유재산 및 물품 관리법」제24조 및 같은 법「시행령」제17조에 따라').map((c) => `${c.name}:${c.locs.map(locText)}`), ['공유재산및물품관리법:제24조', '공유재산및물품관리법시행령:제17조']);
  const h = cite('「하수도법」(이하 “법”이라 한다) 제27조. 「법 시행규칙」 제23조에 따른 배수설비').find((c) => c.selfAlias);
  assert.deepEqual([h.name, h.selfAlias, h.locs.map(locText).join()], ['하수도법시행규칙', '법 시행규칙', '제23조']);
  const b = cite('이 조례는 「기후위기 대응을 위한 탄소중립ㆍ녹색성장 기본법(이하 “법”이라 한다)」 및 같은 법 시행령(이하 “시행령”이라 한다)에서 위임된 사항을 정한다. 법 제5조에 따른다.');
  assert.deepEqual(b.map((c) => c.name), ['기후위기대응을위한탄소중립ㆍ녹색성장기본법', '기후위기대응을위한탄소중립ㆍ녹색성장기본법시행령', '기후위기대응을위한탄소중립ㆍ녹색성장기본법']);
  assert.deepEqual(b[0].unclosed, { find: '「기후위기 대응을 위한 탄소중립ㆍ녹색성장 기본법(이하 “법”이라 한다)」', replace: '「기후위기 대응을 위한 탄소중립ㆍ녹색성장 기본법」(이하 “법”이라 한다)' });
  assert.equal(b[0].misplaced, true);
  // 반대 방향: “행정동 법…”, “같은 법인”은 인용이 아니다
  assert.deepEqual(cite('「가나법」 제3조에 따른 행정동 법정 사무와 같은 법인').map((c) => c.name), ['가나법']);
});

test('건강검진: 스스로 정한 약칭을 낫표에 넣은 것은 정식 법령으로 맞대고 약칭 카드로, 정의 문장 속 낫표는 인용이 아니다', async () => {
  const k = cite('「강원특별자치도 설치 등에 관한 특별법」(이하 “특별법”이라 한다) 제3조. 「특별법」 제29조제2항');
  assert.deepEqual(k.map((c) => [c.name, c.selfAlias ?? '', c.locs.map(locText).join()]), [['강원특별자치도설치등에관한특별법', '', '제3조'], ['강원특별자치도설치등에관한특별법', '특별법', '제29조제2항']]);
  const q = cite('「지방 연구직 및 지도직공무원의 임용 등에 관한 규정」(이하 “「지방연구지도직규정」”이라 한다)에 따라 「지방연구지도직규정」 제5조');
  assert.deepEqual(q.map((c) => [c.display, c.selfAlias ?? '', !!c.aliasQuoted]), [['지방 연구직 및 지도직공무원의 임용 등에 관한 규정', '', false], ['지방 연구직 및 지도직공무원의 임용 등에 관한 규정', '지방연구지도직규정', true]]);
  // 낫표째 정한 약칭은 정비안이 이름을 바꾸지 않는다(정의 문장까지 바뀌므로), 낫표 없이 정한 약칭은 정식 제명으로
  const { fixFor } = await import('../src/checkup/fix.js');
  assert.equal(fixFor({ type: 'abbrev', law: '지방연구지도직규정', current: '지방 연구직 및 지도직공무원의 임용 등에 관한 규정', aliasQuoted: true }), null);
  assert.equal(fixFor({ type: 'abbrev', law: '특별법', current: '강원특별자치도 설치 등에 관한 특별법', aliasQuoted: false }).to, '강원특별자치도 설치 등에 관한 특별법');
});

test('건강검진: 공포번호로 옛 판을 밝힌 인용은 표시해 둔다(이름·조문을 현행과 맞대지 않음)', () => {
  const c = cite('「주택법」(법률 제6916호) 부칙 제9조 및 「주택건설촉진법」(법률 제6852호) 제20조에 따라 결정ㆍ변경되는 「도시개발법」 제3조');
  assert.deepEqual(c.map((x) => [x.name, !!x.pastVersion]), [['주택법', true], ['주택건설촉진법', true], ['도시개발법', false]]);
});

test('건강검진: 번호만 남은 빈 조(다른 번호로 옮긴 조)를 인용하면 없는 조문', () => {
  const law = { structure: { '3-2': { deleted: false, title: '', hangs: {}, deletedParts: [], moved: true, movedTo: '제2조의2' }, '4-0': { deleted: false, title: '정의', hangs: {} } } };
  assert.equal(checkLoc(law, { jo: 3, joSub: 2, hang: 0, ho: 0 }), 'missingArticle');
  assert.equal(checkLoc(law, { jo: 3, joSub: 2, hang: 1, ho: 0 }), 'missingArticle');
  assert.equal(checkLoc(law, { jo: 4, joSub: 0, hang: 0, ho: 0 }), null);
});

test('건강검진: 낫표 안 약칭 괄호 자리 알림은 법령 이름일 때만', () => {
  const c = cite('「군 관광기념품 지정위원회(이하 “위원회”라 한다)」를 둔다. 「도로법(이하 “법”이라 한다)」 제91조');
  assert.deepEqual(c.map((x) => [x.name, !!x.misplaced]), [['군관광기념품지정위원회', false], ['도로법', true]]);
});

test('건강검진: 준용하며 바꿔 읽는 “…”을 “…”로 본다 속 인용은 개정문이 아니라 그대로 검사한다', () => {
  const c = cite('4. 영 제18조제1항 단서 중 “「공용차량 관리 규정」 제4조 및 별표 1”을 “「양평군 공용차량 관리 규칙」 제4조 및 별표 1”로 본다.', '준용', '제6조');
  assert.deepEqual(c.map((x) => x.name), ['공용차량관리규정', '양평군공용차량관리규칙']);
});

test('건강검진: 준용하며 바꿔 읽는 “X”은 “Y”로 한다도 둘 다 검사하고, 개정문 꼴 “X”를 “Y”로 한다만 바꾸는 글자로 뺀다 (용인시 여비 조례 제5조)', () => {
  const c = cite('4. 영 제18조제1항 단서 중 “「공용차량 관리 규정」 제4조 및 별표 1”은 “「용인시 공용차량 관리 규칙」 제4조 및 별표 1”로 한다.', '공무원 여비 규정의 준용', '제5조');
  assert.deepEqual(c.map((x) => `${x.name}:${x.locs[0]?.jo}`), ['공용차량관리규정:4', '용인시공용차량관리규칙:4']);
  assert.deepEqual(cite('4. 영 제18조 중 “「공용차량 관리 규정」”은 “「단양군 공용차량 관리 규칙」 제3조”로 하고, 5. …', '준용').map((x) => x.name), ['공용차량관리규정', '단양군공용차량관리규칙']);
  // 개정문 꼴은 여전히 옛 글자·새 글자 모두 뺀다
  assert.deepEqual(cite('제3조 중 “「가나 조례」”를 “「다라 조례」”로 한다.', '다른 조례의 정비').map((x) => x.name), []);
});

test('건강검진: 직전 낫표 인용 뒤에 낫표 없는 법령이 끼면 “동법·같은 법”을 그 앞 낫표 법령으로 읽지 않는다 (청도·천안·순창)', () => {
  const names = (t) => cite(t).map((x) => x.name);
  // 청도군 공유재산관리 조례 제28조
  assert.deepEqual(names('7. 「초지법」 제18조에 따른 초지 ⑤ 관광진흥법 제76조제3항 및 동법 시행령 제64조의2에 따른 공유 재산의 임대료 감면율'), ['초지법']);
  // 천안시 상수도 급수 조례 제8조
  assert.deepEqual(names('「수도법」 제38조에 따라 ⑦ 급수공사로 인한 도로굴착시 도로법 제61조(도로의 점용허가) 및 동법시행령 제56조제1항 및 제6항제7호의 규정에 따른다'), ['수도법']);
  // 순창군 계획 조례 제59조
  assert.deepEqual(names('「전통시장 및 상점가 육성을 위한 특별법」 제2조 ④ 지방소도읍육성지원법 제21조제1항 및 동법시행령 제11조제3항의 규정에 의하여'), ['전통시장및상점가육성을위한특별법']);
  // 낫표 없는 “… 관한 법률 제N조” 뒤의 “같은 법”도, 「동법 시행령」도 같다
  assert.deepEqual(names('「가나법」 제1조, 국토의 계획 및 이용에 관한 법률 제56조 및 같은 법 시행령 제51조'), ['가나법']);
  assert.deepEqual(names('「가나법」 제1조, 도로법 제61조 및 「동법 시행령」 제56조'), ['가나법']);
  // 끼어든 것이 직전 법령을 낫표 없이 다시 적은 것이면 그 법령 그대로 (수원시 지하도상가 관리 운영 조례 제4조③)
  assert.deepEqual(cite('③「전통시장 및 상점가육성을위한특별법」적용을 받는 시장일 경우 … 전통시장 및 상점가 육성을 위한 특별법 제24조, 같은 법 제46조, 공유재산 및 물품 관리법 제20조, 같은 법 제21조에 따라 임대 받을 수 있으며')
    .map((x) => `${x.name}:${x.locs.map((l) => l.jo).join(',')}`), ['전통시장및상점가육성을위한특별법:', '전통시장및상점가육성을위한특별법:46']);
  // 사이에 낫표 없는 법이 없으면 그대로 직전 법령 — “같은 법 제3조”·“이 법 제2조”는 끼어든 법령이 아니다
  assert.deepEqual(names('「도로법」 제61조 및 같은 법 제3조, 같은 법 시행령 제56조'), ['도로법', '도로법', '도로법시행령']);
  assert.deepEqual(names('「도로법」 제61조(이 법 제2조의 도로) 및 동법 시행령 제56조'), ['도로법', '도로법시행령']);
});

test('정비안(18차 1바퀴): 전부개정된 법령을 조문 없이 이름만 인용해 자동으로 고친 곳은 확인 필요 — 옛 법의 제도 이름이 남을 수 있어', async () => {
  const { planFixes, editsFor, cautions, cautionOf } = await import('../src/checkup/fix.js');
  const ord = { mst: 1, name: '대전광역시 효행 장려 및 지원에 관한 조례' };
  const issue = { type: 'renamed', law: '저출산ㆍ고령사회기본법', current: '인구전략기본법', wholeRevision: true, locs: [], annex: false, ordinance: ord };
  const { groups } = planFixes([issue]);
  assert.equal(groups.length, 1); // 자동 정비는 그대로
  const st = { units: [{ key: '제2조제4항', text: '④ 시장은 「저출산ㆍ고령사회기본법」에 따른 저출산ㆍ고령사회시행계획을 수립할 때 효행 장려에 관한 사항을 포함할 수 있다.' }] };
  const { used } = editsFor(st, groups[0].fixes);
  const c = cautionOf(used[0], []);
  assert.equal(c.tag, '전부개정');
  assert.equal(c.text, '「저출산ㆍ고령사회기본법」이 「인구전략기본법」으로 바뀌는 사이 전부개정되었거나 제명이 여러 번 바뀌었습니다 — 이 문장에 함께 쓴 옛 법의 제도·계획·기관 이름이 「인구전략기본법」에 그대로 있는지 확인하세요');
  assert.equal(cautions(used, []).length, 1); // 정비안 경고 → 파일 이름 “검토필요”
  // 반대 방향: 전부개정이 아닌 제명 변경은 경고하지 않는다
  const plain = editsFor(st, planFixes([{ ...issue, wholeRevision: false }]).groups[0].fixes).used;
  assert.equal(cautionOf(plain[0], []), null);
  assert.deepEqual(cautions(plain, []), []);
  // 같은 법령의 삭제 조문 인용이 함께 있으면 그 경고가 먼저 (비고 괄호는 인용 조문)
  assert.equal(cautionOf(used[0], [{ current: '인구전략기본법', where: '제9조' }]).tag, '인용 조문');
  // 전부개정 법령의 조문을 인용한 곳은 여전히 자동 정비에서 뺀다
  assert.equal(planFixes([{ ...issue, locs: ['제20조'] }]).groups.length, 0);
});

test('정비안(18차 1바퀴): 별표 “현행”·주요내용은 조례에 실제로 적힌 글자 — 곳마다 다르면 나눠 적는다', async () => {
  const { editsFor, writtenForms, reasonFor } = await import('../src/checkup/fix.js');
  const st = { units: [
    { key: '제6조제2호', text: '2. 「공무원 직무발명 의 처분·관리 및 보상 등에 관한 규정」에 따른 직무발명' },
    { key: '제24조제2항', text: '② 「공무원 직무발명의 처분·관리 및 보상 등에 관한 규정」에 따라 보상한다.' },
  ] };
  const f = { from: '공무원 직무발명 의 처분·관리 및 보상 등에 관한 규정', to: '공무원 직무발명의 처분ㆍ관리 및 보상 등에 관한 규정', kind: 'typo' };
  const { used } = editsFor(st, [f]);
  assert.deepEqual(writtenForms(used[0]), [
    { from: '공무원 직무발명 의 처분·관리 및 보상 등에 관한 규정', units: ['제6조제2호'] },
    { from: '공무원 직무발명의 처분·관리 및 보상 등에 관한 규정', units: ['제24조제2항'] },
  ]);
  assert.deepEqual(reasonFor('조례', used).mainPoints, [
    '법령명 오기 정정: 「공무원 직무발명 의 처분·관리 및 보상 등에 관한 규정」 → 「공무원 직무발명의 처분ㆍ관리 및 보상 등에 관한 규정」 (제6조제2호)',
    '법령명 오기 정정: 「공무원 직무발명의 처분·관리 및 보상 등에 관한 규정」 → 「공무원 직무발명의 처분ㆍ관리 및 보상 등에 관한 규정」 (제24조제2항)',
  ]);
  // 모두 같은 글자면 한 줄
  const one = editsFor({ units: [{ key: '제1조', text: '「가나 법」에 따라' }, { key: '제2조', text: '「가나 법」을 따른다' }] }, [{ from: '가나 법', to: '다라 법', kind: 'renamed' }]).used;
  assert.deepEqual(writtenForms(one[0]), [{ from: '가나 법', units: ['제1조', '제2조'] }]);
});

test('정비안(18차 1바퀴): 이름 뒤 조사 이나/나·이며/며·이라/라·이란/란·이든지/든지도 새 이름 받침에 맞춘다', async () => {
  const { editsFor } = await import('../src/checkup/fix.js');
  const ed = (text) => editsFor({ units: [{ key: '제1조', text }] }, [{ from: '대전광역시 보조금관리조례', to: '대전광역시 지방보조금 관리 규칙', kind: 'local' }]).edits.map((e) => e.replace);
  assert.deepEqual(ed('「대전광역시 보조금관리조례」나 그 밖의 규정'), ['「대전광역시 지방보조금 관리 규칙」이나']);
  assert.deepEqual(ed('「대전광역시 보조금관리조례」라 한다'), ['「대전광역시 지방보조금 관리 규칙」이라']);
  assert.deepEqual(ed('「대전광역시 보조금관리조례」며 '), ['「대전광역시 지방보조금 관리 규칙」이며']);
  assert.deepEqual(ed('「대전광역시 보조금관리조례」란 '), ['「대전광역시 지방보조금 관리 규칙」이란']);
  assert.deepEqual(ed('「대전광역시 보조금관리조례」든지 '), ['「대전광역시 지방보조금 관리 규칙」이든지']);
  // 받침이 없는 이름으로 바뀌면 짧은 꼴로
  const back = editsFor({ units: [{ key: '제1조', text: '「가나 규칙」이나 「가나 규칙」이라 한다' }] }, [{ from: '가나 규칙', to: '가나 조례', kind: 'local' }]).edits.map((e) => [e.find, e.replace]);
  assert.deepEqual(back, [['「가나 규칙」이나', '「가나 조례」나'], ['「가나 규칙」이라', '「가나 조례」라']]);
  // 낱말의 일부(“나라”)는 조사로 읽지 않는다
  assert.deepEqual(ed('「대전광역시 보조금관리조례」나라'), ['「대전광역시 지방보조금 관리 규칙」']);
});

test('일괄개정안(18차 1바퀴): 자치법규 제명 변경은 “오기 정정”으로 세지 않는다 — 별표 비고와 같게', async () => {
  const { bulkDoc } = await import('../src/checkup/bulk.js');
  const row = (from, to, fixKind, note) => ({ ordinance: { name: '대전광역시 건설기술심의위원회 운영조례' }, units: ['제16조의3제2항'], from, to, fixKind, note, caution: null });
  const only = bulkDoc([row('대전광역시 재무회계규칙', '대전광역시 회계관리 규칙', 'localRenamed', '자치법규 제명 변경')], '조례', resolveHome('대전광역시'));
  assert.ok(!/오기/.test(only.lines[0] + only.reason + only.mainPoints.join('')));
  assert.ok(only.mainPoints.includes('자치법규 제명 변경 반영: 1곳'));
  assert.match(only.lines[0], /인용하는 자치법규의 제명 변경을 반영하기 위하여/);
  assert.match(only.reason, /^인용하는 자치법규 가운데 제명이 변경된 것이 있어, /);
  const mix = bulkDoc([row('대전광역시 재무회계규칙', '대전광역시 회계관리 규칙', 'localRenamed', '자치법규 제명 변경'), row('대전광역시 보조금관리조례', '대전광역시 보조금 관리 조례', 'local', '자치법규명 정정 · 확인 필요')], '조례', resolveHome('대전광역시'));
  assert.ok(mix.mainPoints.includes('인용 명칭 오기 정정: 1곳'));
  assert.ok(mix.mainPoints.includes('자치법규 제명 변경 반영: 1곳'));
  // 법령 제명 변경과 함께면 목적은 한 번에
  const both = bulkDoc([row('가 법', '나 법', 'renamed', '제명 변경'), row('대전광역시 재무회계규칙', '대전광역시 회계관리 규칙', 'localRenamed', '자치법규 제명 변경')], '조례', resolveHome('대전광역시'));
  assert.match(both.lines[0], /이 조례는 상위 법령 및 자치법규의 제명 변경을 반영하기 위하여/);
});

test('건강검진 보고서(18차 1바퀴): 위임 공백 “외 N건”·부서 거르기는 자르기 전 전체로, 조건부만이면 0을 앞세우지 않음, 은/는', async () => {
  const { renderCheckupReport } = await import('../src/report/checkup-html.js');
  const ords = Array.from({ length: 5 }, (_, i) => ({ mst: i, name: `조례${i}`, link: 'https://example.invalid', department: `부서${i}` }));
  const gap = (o) => ({ type: 'gap', law: '국민기초생활 보장법', label: '제20조', sentence: '… 조례로 정한다.', optional: false, link: 'https://example.invalid', citingBase: false, citingOrdinances: ords, ...o });
  const rep = (gaps, org = '대전광역시', partial = false) => renderCheckupReport({ home: { org, level: 'sido', partial }, date: '2026-10-16', ordinances: 1, citations: 0, issues: [], gaps, errors: [], summary: { high: 0, medium: 0, byType: {}, ordinancesHit: 0 } });
  const html = rep([gap({ citingCount: 44, citingDepts: [...ords.map((o) => o.department), '부서44'] })]);
  // (전체검토2) 그 법령을 인용하는 자치법규 목록은 보이지 않는다 — 공백은 그 위임을 정한 조례가 없다는 뜻이라 헷갈리기만 함
  for (const x of [html, rep([gap({ citingBase: true, citingCount: 7 })]), rep([gap({})])]) {
    assert.ok(!/조례\d<\/a>|참고 — 이 법령을|우리 자치법규:/.test(x));
  }
  // 부서 거르기는 속 데이터로 계속 — 자르기 전 전체 부서
  assert.ok(html.includes('data-depts="부서0|부서1|부서2|부서3|부서4|부서44"'));
  assert.ok(html.includes('<option>부서44</option>'));
  // 예전 결과(citingDepts 없음)는 담긴 자치법규의 부서로
  assert.ok(rep([gap({})]).includes('data-depts="부서0|부서1|부서2|부서3|부서4"'));
  // 조건부(그 일을 하기로 할 때만 필요한 위임)만 있는 기관: ‘참고’ 칸에만 1건, 고쳐야 할 것은 0건
  const opt = rep([gap({ optional: true })]);
  assert.deepEqual(reportCounts(opt), { 1: 0, 2: 0, 3: 1 });
  assert.match(reportItems(opt)[0].prob, /그 일을 하기로 할 때만 조례가 필요합니다/);
  assert.ok(opt.includes('고쳐야 할 것은 나오지 않았습니다.'));
  // 볼 것이 있으면 그대로 — 의무는 고쳐야 할 것, 조건부는 참고
  assert.deepEqual(reportCounts(rep([gap({}), gap({ optional: true, label: '제21조' })])), { 1: 1, 2: 0, 3: 1 });
  // 자료 안내 조사: 받침 따라 은/는
  assert.ok(rep([], '전남광주통합특별시 해남군', true).includes('해남군은 법제처 자치법규 자료가'));
  assert.ok(rep([], '전남광주통합특별시 목포시', true).includes('목포시는 법제처 자치법규 자료가'));
});

test('화면(18차 1바퀴): 검진 완료 숫자 칸·전국 표의 위임 공백 큰 숫자는 조건부를 빼고(의무+확인할 것+참고) 조건부는 따로', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const gapSeen = new Function(`${src.match(/const gapSeen = [^\n]+/)[0]}; return gapSeen;`)();
  const gapOpt = new Function('gapSeen', `${src.match(/const gapOpt = [^\n]+/)[0]}; return gapOpt;`)(gapSeen);
  const dj = { gaps: 15, gapsMust: 1, gapsAsk: 0, gapsRest: 2 }, yanggu = { gaps: 15, gapsMust: 0, gapsAsk: 0, gapsRest: 0 };
  assert.deepEqual([gapSeen(dj), gapOpt(dj)], [3, 12]);
  assert.deepEqual([gapSeen(yanggu), gapOpt(yanggu)], [0, 15]);
  // 큰 숫자 자리에 조건부가 든 gaps를 그대로 쓰지 않는다
  assert.ok(!/value: c\.gaps\b/.test(src) && !/\$\{o\.gaps\}\(/.test(src));
});

test('병합(18차 1바퀴): 지자체 이름으로 시작하는 국가 법령은 우리 훈령으로 읽지 않는다 — 약칭 「강원특별법」이 정식 제명으로 풀려도 검사에 남는다', async () => {
  const { ownName } = await import('../src/checkup/index.js');
  const P = ['강원특별자치도'];
  // 정식 제명으로 풀린 특별법·시행령은 국가 법령
  assert.equal(ownName('강원특별자치도설치및미래산업글로벌도시조성을위한특별법', P), false);
  assert.equal(ownName('강원특별자치도설치및미래산업글로벌도시조성을위한특별법시행령', P), false);
  assert.equal(ownName('제주특별자치도설치및국제자유도시조성을위한특별법', ['제주특별자치도']), false);
  // 우리 조례·규칙·훈령은 그대로 우리 것
  assert.equal(ownName('강원특별자치도공무원행동강령', P), true);
  assert.equal(ownName('강원특별자치도건축조례', P), true);
  assert.equal(ownName('강원특별자치도공간정보보안관리규정', P), true);
  // “…방법”은 법령 이름이 아니다 · 교육감 소속은 우리 목록 밖
  assert.equal(ownName('강원특별자치도도시가스요금산정방법', P), true);
  assert.equal(ownName('강원특별자치도교육감소속지방공무원정원조례', P), false);
  // 인용 단계: 이 조례가 정한 약칭을 낫표에 넣은 것은 정식 제명으로 풀린다 — 그 이름이 위에서 국가 법령으로 남아야 조문·위임을 본다
  const ord = { name: '강원특별자치도 감사위원회 구성 및 운영에 관한 조례', articles: [
    { label: '제3조', title: '감사위원의 자격', text: '「강원특별자치도 설치 및 미래산업글로벌도시 조성을 위한 특별법」(이하 “강원특별법”이라 한다) 제21조제4항에서 정하는 사람' },
    { label: '제4조', title: '감사', text: '「강원특별법」 제21조제1항에 따라 감사한다.' },
  ] };
  const names = citedLaws(ord).map((c) => c.name);
  assert.ok(names.length && names.every((n) => n === '강원특별자치도설치및미래산업글로벌도시조성을위한특별법'));
  assert.ok(names.every((n) => !ownName(n, P)));
});

test('건강검진 보고서(14차 검토): 쉬운 말 상자 키가 판정 종류와 맞고, 확인 묶음은 “이렇게 하세요”, 손볼 곳 0건 문장', async () => {
  const { ISSUE } = await import('../src/checkup/index.js');
  const { renderCheckupReport, FIX_PLAIN } = await import('../src/report/checkup-html.js');
  assert.deepEqual(Object.keys(FIX_PLAIN).sort(), Object.keys(ISSUE).filter((k) => k !== 'gap').sort());
  const base = { home: { org: '대전광역시', level: 'sido' }, date: '2026-10-20', ordinances: 3, citations: 5, issues: [], gaps: [], errors: [], summary: { high: 0, medium: 0, byType: {}, ordinancesHit: 0 } };
  const zero = renderCheckupReport(base);
  assert.ok(zero.includes('손볼 곳은 나오지 않았습니다.'));
  assert.deepEqual(reportCounts(zero), { 1: 0, 2: 0, 3: 0 });
  assert.ok(zero.includes('인용 오류: 조 하나에서 인용한 법령 하나가 1건'));
});
