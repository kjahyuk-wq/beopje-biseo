// 2026. 11. 정확도 측정(표본 300건·정답 묶음 4개 기관)에서 나온 틀림·놓침을 고친 것 — 표본의 실제 조문 글로 확인한다
//   1. 약칭으로만 인용한 조는 따로 세지 않고 이름이 적힌 조 아래에 묶는다
//   2. 법제처에 올리지 않는 지침·내부 규정은 참고로
//   3. “인용한 항·호의 내용이 바뀌었을 수 있음” — 조례가 붙인 부름말은 걸지 않거나 참고로
//   4. 놓친 것 — 붙여 쓴 우리 규칙 이름, “법”이 빠진 이름, “…수법·…비법”으로 끝나는 진짜 법령
//   5. 시행 예정 판
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { citedLaws } from '../src/impact/citations.js';
import {
  ISSUE, placeKey, aliasOnlyFinder, mergeAliasUses, unregisteredGuide, contentDrift, lawNameKind, localByAny, isLocalName,
  nameTypoCandidate, futureOrdinanceOk, locIssue, isStatute, selfAliasType,
} from '../src/checkup/index.js';
import { fixFor, planFixes } from '../src/checkup/fix.js';
import { renderCheckupReport, aliasLine, FIX_PLAIN } from '../src/report/checkup-html.js';

const ordOf = (name, arts) => ({ name, mst: '1', articles: arts.map(([label, title, text]) => ({ label, title, text })) });
const meta = { name: '조례', mst: '1', link: '' };
const loc = (jo, joSub, hang, ho = 0) => ({ jo, joSub, hang, ho, hoSub: 0, mok: 0 });

// ── 1. 약칭 인용 ─────────────────────────────────────────────────────────────
// 「대전광역시 데이터기반행정 활성화에 관한 조례」(표본 H006~H010): 이름은 제2조에만, 제6조·제16조는 “법 제○조”
const dataOrd = ordOf('대전광역시 데이터기반행정 활성화에 관한 조례', [
  ['제2조', '정의', '이 조례에서 사용하는 용어의 뜻은 「데이터기반행정 활성화에 관한 법률」(이하 “법”이라 한다) 제2조에서 정하는 바에 따른다.'],
  ['제6조', '데이터기반행정책임관', '① 시장은 법 제19조에 따라 데이터기반행정책임관을 임명한다.'],
  ['제16조', '데이터 등록', '① 시장은 법 제8조에 따라 데이터를 등록하여야 한다. ② 그 밖의 사항은 법 제10조를 따른다.'],
]);

test('약칭으로만 인용한 조: 그 조에 법령 이름 글자가 없으면 약칭 인용, 이름을 정한 조는 아니다', () => {
  const cites = citedLaws(dataOrd).map((c) => ({ ord: meta, c }));
  const only = aliasOnlyFinder(cites);
  assert.deepEqual(cites.map((x) => [x.c.article.label, x.c.via, only(x)]), [
    ['제2조', '직접 인용', false], ['제6조', '약칭 “법”', true], ['제16조', '약칭 “법”', true], ['제16조', '약칭 “법”', true],
  ]);
  // 같은 조에 이름도 있고 약칭도 쓰면 이름이 적힌 조 — “「…법」(이하 “법”이라 한다) 제2조 및 법 제3조”
  const both = citedLaws(ordOf('조례', [['제1조', '목적', '이 조례는 「공연법」(이하 “법”이라 한다) 제2조와 법 제3조의 시행에 필요한 사항을 정한다.']])).map((c) => ({ ord: meta, c }));
  assert.ok(both.every((x) => !aliasOnlyFinder(both)(x)));
  // “같은 법 시행령(이하 “영”이라 한다)”으로 정한 조는 본법 이름이 적힌 조라 시행령 이름 문제도 그 조에서 고친다
  const dec = citedLaws(ordOf('조례', [
    ['제1조', '목적', '이 조례는 「공연법」 및 같은 법 시행령(이하 “영”이라 한다)에서 위임된 사항을 정한다.'],
    ['제5조', '기준', '영 제7조에 따른 기준은 별표와 같다.'],
  ])).map((c) => ({ ord: meta, c }));
  assert.deepEqual(dec.map((x) => [x.c.article.label, x.c.name, aliasOnlyFinder(dec)(x)]), [['제1조', '공연법', false], ['제1조', '공연법시행령', false], ['제5조', '공연법시행령', true]]);
});

const renamedIssue = (label, extra = {}) => ({ type: 'renamed', ...ISSUE.renamed, law: '데이터기반행정 활성화에 관한 법률', current: '인공지능 및 데이터 기반 행정 활성화에 관한 법률', link: '', wholeRevision: false, annex: false, locs: [], locTitles: [], ordinance: meta, article: { label, title: '' }, context: '', ...extra });

test('묶기: 약칭으로만 인용한 조는 이름이 적힌 조의 이슈 아래로 — 곳 수는 이름이 적힌 조만', () => {
  const issues = [
    renamedIssue('제2조', { locs: ['제2조'], locTitles: ['제2조(정의)'] }),
    renamedIssue('제6조', { aliasOnly: '법', locs: ['제19조'], locTitles: ['제19조(책임관)'] }),
    renamedIssue('제16조', { aliasOnly: '법', locs: ['제8조'], locTitles: ['제8조(등록)'] }),
    renamedIssue('제16조', { aliasOnly: '법', locs: ['제10조'], locTitles: ['제10조(제공)'] }),
    // 삭제된 조문 인용은 약칭으로 적었어도 그 조에서 고쳐야 하므로 그대로 한 곳
    { type: 'deletedArticle', ...ISSUE.deletedArticle, law: '데이터기반행정 활성화에 관한 법률', where: '제19조', ordinance: meta, article: { label: '제6조', title: '' }, context: '' },
  ];
  mergeAliasUses(issues);
  assert.deepEqual(issues.map((x) => [x.type, x.article.label]), [['renamed', '제2조'], ['deletedArticle', '제6조']]);
  assert.equal(new Set(issues.filter((x) => x.level === 'high').map(placeKey)).size, 2); // 고칠 곳 5 → 2 (이름 1 + 삭제된 조 1)
  const a = issues[0];
  assert.deepEqual(a.aliasUses.map((u) => [u.article.label, u.alias, u.locs.join()]), [['제6조', '법', '제19조'], ['제16조', '법', '제8조,제10조']]);
  // 약칭으로 인용한 조 번호는 이름이 적힌 조의 것에 합친다 — 전부개정된 법이면 정비안이 묶기 전처럼 “조 번호 확인”으로 자동 정비에서 뺀다
  assert.equal(a.locs.length, 4);
});

test('묶기: 이름이 적힌 조가 없으면(정의가 개정문 조에만 있는 경우 등) 그대로 한 곳으로 남긴다 / 시행령은 본법과 한 묶음', () => {
  const lone = [renamedIssue('제6조', { aliasOnly: '법' })];
  mergeAliasUses(lone);
  assert.equal(lone.length, 1);
  assert.equal(lone[0].aliasOnly, undefined);
  // 영주시 지방공기업 회계 규칙(표본 H148 등): 제1조 「지방공기업 시행령」(이하 “영”) — 뒤 조들은 “영 제○조”
  const nf = (label, law, extra = {}) => ({ type: 'notFound', ...ISSUE.notFound, law, ordinance: meta, article: { label, title: '' }, context: '', ...extra });
  const list = [nf('제1조', '지방공기업 시행령'), nf('제37조', '지방공기업 시행령', { aliasOnly: '영' }), nf('제65조', '지방공기업 시행령', { aliasOnly: '영' })];
  mergeAliasUses(list);
  assert.deepEqual(list.map((x) => x.article.label), ['제1조']);
  assert.deepEqual(list[0].aliasUses.map((u) => u.article.label), ['제37조', '제65조']);
  // 종류가 다르면 묶지 않는다 (없는 자치법규 ↔ 법령 이름 바뀜)
  const mixed = [renamedIssue('제2조'), nf('제6조', '데이터기반행정 활성화에 관한 법률', { aliasOnly: '법' })];
  mergeAliasUses(mixed);
  assert.equal(mixed.length, 2);
});

test('정비안: 묶은 뒤에도 전부개정된 법을 약칭으로 조 번호까지 인용했으면 이름 자동 정비에서 뺀다', () => {
  const whole = [renamedIssue('제2조', { wholeRevision: true }), renamedIssue('제6조', { wholeRevision: true, aliasOnly: '법', locs: ['제19조'], locTitles: ['제19조(책임관)'] })];
  mergeAliasUses(whole);
  assert.equal(planFixes(whole).groups.length, 0); // 조 번호를 사람이 맞춰 봐야 한다
  const plain = [renamedIssue('제2조'), renamedIssue('제6조', { aliasOnly: '법', locs: ['제19조'], locTitles: [] })];
  mergeAliasUses(plain);
  const plan = planFixes(plain);
  assert.equal(plan.groups.length, 1); // 이름만 바뀐 법 — 제2조의 이름 한 곳을 고친다
  assert.equal(new Set(plan.groups[0].fixes.flatMap((f) => f.issues).map(placeKey)).size, 1);
});

test('보고서: 약칭으로 인용한 조는 카드 아래 한 줄로 — “고칠 곳 수에는 넣지 않았습니다”', () => {
  const issue = { ...renamedIssue('제2조'), aliasUses: [{ article: { label: '제6조', title: '' }, alias: '법', locs: ['제19조'], locTitles: [] }, { article: { label: '제16조', title: '' }, alias: '법', locs: [], locTitles: [] }] };
  assert.match(aliasLine(issue), /약칭\(“법”\)으로 인용한 조 2곳\(제6조·제16조\).*고칠 곳 수에는 넣지 않았습니다/);
  assert.equal(aliasLine(renamedIssue('제2조')), '');
  assert.match(aliasLine({ ...issue, wholeRevision: true }), /전부개정으로 바뀌었을 수 있으니/);
  const html = renderCheckupReport({
    home: { org: '대전광역시', level: 'sido' }, date: '2026-11-28', ordinances: 1, citations: 3, laws: 1, gaps: [], covered: [], errors: [],
    summary: { high: 1, medium: 0, byType: { renamed: 1 }, ordinancesHit: 1, gaps: 0, gapsMust: 0 }, issues: [issue],
  });
  assert.match(html, /약칭\(“법”\)으로 인용한 조 2곳/);
});

test('정해 둔 약칭을 낫표에 넣은 것은 참고(selfAbbrev) — 정비안은 전처럼 정식 제명으로 고칠 수 있다', () => {
  // 충청남도 지역개발기금 설치 및 운용 조례 제5조(표본 M206): “「지방기금법」제8조에 따라”
  const c = citedLaws(ordOf('충청남도 지역개발기금 설치 및 운용 조례', [
    ['제1조', '목적', '이 조례는 「지방자치단체 기금관리기본법」(이하 “지방기금법”이라 한다)에 따라 필요한 사항을 정한다.'],
    ['제5조', '기금의 운용계획 등', '① 도지사는 「지방기금법」제8조에 따라 회계연도마다 기금운용계획을 수립하여야 한다.'],
  ])).find((x) => x.selfAlias);
  assert.deepEqual([c.selfAlias, c.name], ['지방기금법', '지방자치단체기금관리기본법']);
  assert.equal(ISSUE.selfAbbrev.level, 'low');
  assert.equal(ISSUE.abbrev.level, 'medium'); // 법제처 약칭(「공원녹지법」)을 정의 없이 쓴 것은 그대로 확인할 곳
  assert.equal(fixFor({ type: 'selfAbbrev', law: '지방기금법', current: '지방자치단체 기금관리기본법', aliasQuoted: false }).kind, 'abbrev');
  assert.equal(fixFor({ type: 'selfAbbrev', law: '특별법', current: '강원특별자치도 설치 등에 관한 특별법', aliasQuoted: true }), null);
  // 「법 시행령」처럼 뜻 없는 약칭에 꼬리를 붙여 낫표에 넣은 것은 그대로 확인할 곳 — 서울 김치산업 진흥 조례 제2조(표본 M204, 맞음)
  assert.deepEqual(['법 시행령', '법 시행규칙', '지방기금법', '특별법', '매장유산법 시행령'].map(selfAliasType), ['abbrev', 'abbrev', 'selfAbbrev', 'selfAbbrev', 'selfAbbrev']);
  assert.ok(FIX_PLAIN.selfAbbrev && FIX_PLAIN.guide && FIX_PLAIN.namedPart && FIX_PLAIN.upcomingPart && FIX_PLAIN.nameTypo);
});

// ── 2. 법제처에 없는 지침·내부 규정 ───────────────────────────────────────────
test('지침: 기관 이름을 앞에 붙여 적은 지침·목록에 있는 지침·다른 시·도 규정·앞으로 만들 규정은 참고(guide)', () => {
  const g = (name, ctx, opt = {}) => unregisteredGuide(name, ctx, { ownPrefixes: ['영주시'], ...opt })?.why ?? null;
  // 표본 M220(영주)·M221(함양): 질병관리청 지침 — 함양은 기관 이름 없이 적었지만 목록(config/unregistered-guides.json)에 있다
  assert.equal(g('예방접종 후 이상반응 관리지침', '이 조례에서 정하지 아니한 사항은 「감염병의 예방 및 관리에 관한 법률」 및 질병관리청 「예방접종 후 이상반응 관리지침」을 준용한다.'), 'known');
  assert.equal(g('예방접종 후 이상반응 관리지침', '필요한 사항은 「감염병의 예방 및 관리에 관한 법률」 및 「예방접종 후 이상반응 관리지침」을 준용한다.'), 'known');
  // 표본 M226: 법제처의「법령 입안ㆍ심사 기준」(책자), M228: 「국가 정보보안 기본지침」(띄어 쓴 「…기본 지침」도)
  assert.equal(g('법령 입안ㆍ심사 기준', '법제업무 담당부서는 입법안을 법제심사하는 경우 법제처의「법령 입안ㆍ심사 기준」 등에 따라 심사한다.'), 'known');
  assert.equal(g('국가 정보보안 기본 지침', '④ 그 밖의 정보보호에 관한 사항은「국가 정보보안 기본 지침」에 따른다.'), 'known');
  // 목록에 없어도 기관 이름을 낫표 바로 앞에 붙였으면 — 표본 M223·M224, 함양 착한가격업소 조례
  const noList = { known: new Map() };
  assert.equal(g('생활폐기물 수집ㆍ운반 대행자에 대한 대행실적 평가기준 적용지침', '① 군수는 공정하고 합리적인 평가를 위하여 기후에너지환경부 「생활폐기물 수집ㆍ운반 대행자에 대한 대행실적 평가기준 적용지침」에 따른 군 자체 평가지침을 작성한다.', noList), 'agency');
  assert.equal(g('소상공인정책자금 대리대출 운용지침', '2. 소상공인시장진흥공단 「소상공인정책자금 대리대출 운용지침」에 따른 지원 제외 업종인 경우', noList), 'agency');
  assert.equal(g('전국 착한가격업소 지정 및 관리 지침', '착한가격업소의 지정 및 취소 등에 관한 세부기준은 행정안전부의「전국 착한가격업소 지정 및 관리 지침」에 따른다.', noList), 'agency');
  assert.equal(unregisteredGuide('소상공인정책자금 대리대출 운용지침', '2. 소상공인시장진흥공단 「소상공인정책자금 대리대출 운용지침」에 따른', noList).by, '소상공인시장진흥공단');
  // 표본 M218: 다른 시·도의 규정(영주시 조례가 인용한 「경상북도 도시가스 공급규정」), M225: 앞으로 제정할 내부 규정
  assert.equal(g('경상북도 도시가스 공급규정', '9. “취약지역”이란 「도시가스사업법」제19조제3항제1호에 해당하는 지역으로 「경상북도 도시가스 공급규정」에 따라 경제성을 확보할 수 없는 지역을 말한다.'), 'otherLocal');
  assert.equal(g('기업관리규정', '제8조(기업관리규정) 관리자가 법 제11조에 따른 「기업관리규정」을 제정할 경우에는 시장의 승인을 얻어야 한다.'), 'toMake');
  assert.equal(ISSUE.guide.level, 'low');
  // “…요령”은 대통령령이 아니다 — 강릉 건축 조례 「무허가 축사 개선 세부실시 요령」을 고칠 곳(법령을 찾을 수 없음)에 올리던 것(표본 H161)
  assert.equal(isStatute('무허가축사개선세부실시요령'), false);
  assert.equal(isStatute('지방공무원임용령'), true);
  assert.equal(g('무허가 축사 개선 세부실시 요령', '“건축조례로 정하는 경우”란 「무허가 축사 개선 세부실시 요령」에 따라 2024년 3월 24일까지 인·허가 등 처리절차를 완료하기 위하여'), 'known');
});

test('지침: 진짜로 없는 고시·훈령·예규는 가리지 않는다 — 그대로 확인할 곳(adminNotFound)', () => {
  const g = (name, ctx, opt = {}) => unregisteredGuide(name, ctx, { ownPrefixes: ['서울특별시'], known: new Map(), ...opt });
  // 표본 M216(맞음): “건설교통부장관이 정하는 「…기준」” — 장관이 정하는 것은 고시
  assert.equal(g('주택성능등급 인정 및 관리기준', '공공부문이 건설하는 모든 공동주택은 건설교통부장관이 정하는 「주택성능등급 인정 및 관리기준」에 의한 주택성능등급 인정을 받아야 한다.'), null);
  // 표본 M222(애매): “중소벤처기업부장관이 고시한 「…운영지침」”, M229: 이름에 “고시”
  assert.equal(g('전통시장 및 상점가 시설현대화사업 운영지침', '중소벤처기업부장관이 고시한 「전통시장 및 상점가 시설현대화사업 운영지침」을 위반하지 않는 범위 안에서'), null);
  assert.equal(g('국토교통부 고시 조경기준', '「영주시 회계관리에 관한 규칙」, 「국토교통부 고시 조경기준」을 준용한다.'), null);
  // 표본 M217·M219(맞음): 기관 이름 없이 적은 규정·기준
  assert.equal(g('금융기관여신운용규정', '2.「금융기관여신운용규정」상의 계열 기업군에 속하는 업체'), null);
  assert.equal(g('지방자치단체 세출예산 집행기준', '업무추진비 집행품의는「지방자치단체 세출예산 집행기준」에 따라 지출 건별로 작성하여야 한다.'), null);
  // 기관 이름을 붙였어도 닮은 이름의 현행 행정규칙이 있으면 이름을 잘못 적은 것일 수 있다
  assert.equal(g('지방자치단체 세출예산 집행기준', '행정안전부 「지방자치단체 세출예산 집행기준」에 따라', { similar: [{ name: '지방자치단체 회계관리에 관한 훈령', score: 0.7 }] }), null);
  // 부처의 「…규정」은 훈령이라 법제처에 있어야 한다 (공단·공사의 규정만 내부 규정으로 본다)
  assert.equal(g('공무국외출장 규정', '행정안전부 「공무국외출장 규정」에 따른다.'), null);
  // 표본 M215(맞음): 우리 기관 이름을 잘못 적은 「서울시특별시의회 의원 공무국외출장규정」
  assert.equal(g('서울시특별시의회 의원 공무국외출장규정', '4. 그 밖에 「서울시특별시의회 의원 공무국외출장규정」에서 정하는 사항'), null);
  // 우리 시·도 이름으로 시작하는 것은 다른 지자체 규정이 아니다
  assert.equal(g('서울특별시 도시가스 공급규정', '「서울특별시 도시가스 공급규정」에 따라'), null);
});

test('정비안: 참고로 내린 지침·시행 예정 조문은 “사람이 고칠 인용”에 넣지 않는다', () => {
  const x = (type) => ({ type, ...ISSUE[type], law: '예방접종 후 이상반응 관리지침', ordinance: meta, article: { label: '제9조', title: '' }, context: '' });
  const plan = planFixes([x('guide'), x('upcomingPart'), x('adminNotFound')]);
  assert.deepEqual(plan.manual.map((m) => m.type), ['adminNotFound']);
});

// ── 3. 인용한 항·호의 내용이 바뀌었을 수 있음 ─────────────────────────────────
const lawOf = (key, title, texts, hangs, articles = []) => ({ structure: { [key]: { deleted: false, title, deletedParts: [], moks: {}, hangs, texts } }, articles: [{ text: Object.values(texts).join('\n') }, ...articles] });

test('내용 바뀜: 조례가 붙인 부름말은 걸지 않는다 — 표본 M236·M237·M239 (읽어 보면 맞는 인용)', () => {
  // 「유통산업발전법」 제37조제2항 “시ㆍ군위원회” ↔ “위원회”
  const yutong = lawOf('37-0', '분쟁의 조정', {
    '1-': '① 제36조에 따른 대규모점포등과 관련된 분쟁의 조정을 원하는 자는 특별자치시ㆍ시ㆍ군ㆍ구의 위원회에 분쟁의 조정을 신청할 수 있다.',
    '2-': '② 제1항에 따라 분쟁의 조정신청을 받은 위원회는 신청을 받은 날부터 60일 이내에 이를 심사하여 조정안을 작성하여야 한다.',
  }, { 1: [], 2: [] });
  assert.equal(contentDrift(yutong, loc(37, 0, 2), '① 법 제37조제2항에 따른 시ㆍ군위원회의 조정안에 불복이 있는 자는 법 제37조제3항에 따라 위원회에 분쟁의 조정을 신청할 수 있다.'), null);
  // 「건축법」 제27조제1항 “대행자격” ↔ “…에게 대행하게 할 수 있다”
  const build = lawOf('27-0', '현장조사ㆍ검사 및 확인업무의 대행', {
    '1-': '① 허가권자는 이 법에 따른 현장조사ㆍ검사 및 확인업무를 대통령령으로 정하는 바에 따라 「건축사법」 제23조에 따라 건축사사무소개설신고를 한 자에게 대행하게 할 수 있다.',
  }, { 1: [] });
  assert.equal(contentDrift(build, loc(27, 0, 1), '3. 모집대상은 법 제27조제1항에 따른 대행자격이 있는 자 중 시에 소재지를 둔 건축사로 한다.'), null);
  // 「예비군법」 제14조의3제2항 “영주시방위협의회” ↔ “방위협의회”
  const army = lawOf('14-3', '예비군의 육성 및 지원 책임', {
    '2-': '② 예비군의 육성ㆍ지원을 위하여 각급 행정구역 및 직장 단위로 방위협의회를 설치ㆍ운영하여야 하고, 그 구체적 범위 및 운영에 필요한 사항은 대통령령으로 정한다.',
  }, { 2: [] });
  assert.equal(contentDrift(army, loc(14, 3, 2), '1. 「예비군법」제14조의3제2항에 따른 영주시방위협의회'), null);
});

test('내용 바뀜: 같은 조의 다른 항·호에 그 이름이 있을 때만 확인할 곳(changedPart), 없으면 참고(namedPart)', () => {
  // 표본 M235: 「아동수당법」 제4조제5항 “영아수당” — 법에 없는 부름말(읽어 보면 맞는 인용)
  const child = lawOf('4-0', '아동수당의 지급 대상 및 지급액', {
    '1-': '① 아동수당은 13세 미만의 아동에게 매월 10만원을 지급한다.',
    '5-': '⑤ 제1항에도 불구하고 2세 미만의 아동에게는 매월 50만원 이상으로서 대통령령으로 정하는 금액을 추가로 지급한다.',
  }, { 1: [], 5: [] });
  const d = contentDrift(child, loc(4, 0, 5), '2. 「아동수당법」 제4조 제5항에 따른 영아수당을 지원받는 영유아');
  assert.equal(d.word, '영아수당');
  assert.equal(d.known, false);
  // 표본 M238(맞음): 「장애인복지법」 제2조제2항 “장애등급” — 없어진 이름도 법령에 없는 말이라 참고로 보인다(사라지지 않는다)
  const jang = lawOf('2-0', '장애인의 정의 등', {
    '2-': '②이 법을 적용받는 장애인은 제1항에 따른 장애인 중 다음 각 호의 어느 하나에 해당하는 장애가 있는 자로서 대통령령으로 정하는 장애의 종류 및 기준에 해당하는 자를 말한다.',
  }, { 2: [] });
  assert.equal(contentDrift(jang, loc(2, 0, 2), '「장애인복지법」제2조제2항에 따른 장애등급 장애의 정도가 심한 의원을 말한다.').known, false);
  // 같은 조의 다른 항에 그 이름이 있으면 항 번호가 밀린 것 — 확인할 곳 (서울 공공주택 조례: 「주택법」 제18조제3항 “공동위원회” — 지금은 제5항)
  const moved = lawOf('18-0', '사업계획의 통합심의 등', { '3-': '③ 사업계획승인을 받으려는 자가 통합심의를 신청하는 경우 제1항 각 호와 관련된 서류를 첨부하여야 한다.', '5-': '⑤ 사업계획승인권자가 통합심의를 하는 경우에는 다음 각 호의 어느 하나에 해당하는 위원회에 속하고 해당 위원회의 위원장의 추천을 받은 위원들로 소집된 공동위원회를 구성하여 통합심의를 하여야 한다.' }, { 3: [], 5: [] });
  const m = contentDrift(moved, loc(18, 0, 3), '이 경우 시통합심의위원회는 「주택법」 제18조제3항에 따른 공동위원회로 본다.');
  assert.deepEqual([m.known, m.elsewhere], [true, ['제5항']]);
  assert.equal(ISSUE.namedPart.level, 'low');
  assert.equal(ISSUE.changedPart.level, 'medium');
});

// ── 4. 놓친 것 ───────────────────────────────────────────────────────────────
test('우리 규칙 이름: 한 곳이 기관 이름 뒤를 붙여 써도 자치법규로 본다 — 함양군 「함양군재무회계 규칙」(7곳 놓침)', () => {
  assert.equal(isLocalName('함양군재무회계 규칙'), false); // 표기 하나만 보면 자치법규로 못 알아본다
  assert.equal(localByAny(new Set(['함양군재무회계 규칙']), '함양군재무회계규칙', true), true); // 우리 기관 이름으로 시작하는 “…규칙”
  assert.equal(localByAny(new Set(['함양군재무회계 규칙', '함양군 재무회계 규칙']), '함양군재무회계규칙', false), true); // 다른 곳의 바른 표기
  // 부령·우리 훈령은 그대로
  assert.equal(localByAny(new Set(['건축물의 설비기준 등에 관한 규칙']), '건축물의설비기준등에관한규칙', false), false);
  assert.equal(localByAny(new Set(['함양군 공무원 행동강령']), '함양군공무원행동강령', true), false);
  assert.equal(localByAny(new Set(['함양군 ○○ 조례 시행규칙']), '함양군○○조례시행규칙', true), true);
});

test('법령 이름 가르기: “…수법·…비법·…방법”으로 끝나는 진짜 법령을 버리지 않는다 — 「지방세징수법」 제30조(삭제) 놓침', () => {
  for (const n of ['지방세징수법', '국세징수법', '농어촌정비법', '도시및주거환경정비법', '결핵예방법', '우편법', '지하수법']) assert.equal(lawNameKind(n), 'soft', n);
  assert.equal(lawNameKind('사용방법'), 'soft'); // 찾아봐서 현행·옛 법령에 없으면 넘긴다
  assert.equal(lawNameKind('지방자치법'), 'yes');
  assert.equal(lawNameKind('지방세징수법시행령'), 'yes');
  for (const n of ['특별법', '좋은일터', '아동의권리에관한협약']) assert.equal(lawNameKind(n), 'no', n);
});

test('법령 이름 오기: “법”이 빠졌거나 조사가 낫표 안에 든 것 — 함양 「국가기술자격」「주민등록법에」, 충남 「지방공기업」', () => {
  assert.deepEqual(nameTypoCandidate('국가기술자격', '② 「국가기술자격」 그 밖의 법령에 따른 자격증 중 별표 7의4에서 정한 자격증을 소지한 사람'), { to: '국가기술자격법' });
  assert.deepEqual(nameTypoCandidate('지방공기업', '라. 「지방공기업」에 따라 충청남도(이하 “도”라 한다)가 설립한 공사ㆍ공단'), { to: '지방공기업법' });
  assert.deepEqual(nameTypoCandidate('주민등록법에', '나. 「주민등록법에」따른 주민등록초본상 출생등록지가 함양군으로 되어 있는 사람'), { to: '주민등록법', josa: '에' });
  // 강조로 쓴 낱말·법령 이름일 수 없는 말·이미 법령 이름인 것에는 붙이지 않는다
  assert.equal(nameTypoCandidate('좋은 일터', '10. 대전형 노사상생모델 「좋은 일터」 구축에 관한 사항'), null);
  assert.equal(nameTypoCandidate('청소년 보호', '「청소년 보호」에 관한 사항'), null);
  assert.equal(nameTypoCandidate('표준 운영관리 매뉴얼', '부서의 장이 작성하는「표준 운영관리 매뉴얼」에 따른다.'), null);
  assert.equal(nameTypoCandidate('지방자치법', '「지방자치법」에 따라'), null);
  assert.equal(nameTypoCandidate('아동의 권리에 관한 협약', '「아동의 권리에 관한 협약」 제31조에 따라'), null);
  // 정비안: “법”을 붙이는 것은 닮은 이름 정정처럼(검토필요), 조사가 든 것은 사람 몫
  assert.deepEqual(fixFor({ type: 'nameTypo', law: '국가기술자격', current: '국가기술자격법', typo: { to: '국가기술자격법' } }), { from: '국가기술자격', to: '국가기술자격법', kind: 'typo' });
  assert.equal(fixFor({ type: 'nameTypo', law: '주민등록법에', current: '주민등록법', typo: { to: '주민등록법', josa: '에' } }), null);
  assert.equal(ISSUE.nameTypo.level, 'medium');
});

// ── 5. 시행 예정 ─────────────────────────────────────────────────────────────
test('시행 전인 자치법규 판이 같은 날 시행되는 새 법을 인용한 것은 내지 않는다 — 수성구 자원봉사 지원 조례(표본 M257·M260)', () => {
  assert.equal(futureOrdinanceOk('2027-05-20', '2027-05-20', '2026-11-28'), true);
  assert.equal(futureOrdinanceOk('2027-06-01', '2027-05-20', '2026-11-28'), true);
  // 이미 시행 중인 자치법규가 아직 시행 전인 법을 인용한 것은 그대로 확인할 곳 (대전 행정기구 시행규칙 「노동감독관 직무집행법」 — 표본 M259)
  assert.equal(futureOrdinanceOk('2026-11-24', '2026-12-08', '2026-11-28'), false);
  assert.equal(futureOrdinanceOk('2027-01-01', '2027-05-20', '2026-11-28'), false); // 법보다 먼저 시행되는 판
  assert.equal(futureOrdinanceOk('', '2027-05-20', '2026-11-28'), false);
});

test('현행에 없는 호가 시행 예정 판에는 있으면 참고(upcomingPart) — 서울 탄소중립 조례 「탄소중립기본법」 제2조제12호의2(표본 M240)', () => {
  const art = (hos) => ({ structure: { '2-0': { deleted: false, title: '정의', deletedParts: [], moks: {}, hangs: { 0: hos }, texts: {} } } });
  const now = art(['11', '12', '13']), next = art(['11', '12', '12의2', '13']);
  const l = { jo: 2, joSub: 0, hang: 0, ho: 12, hoSub: 2, mok: 0 };
  assert.equal(locIssue(now, l), 'missingPart');
  assert.equal(locIssue(next, l), null); // 2027. 3. 9. 시행 판에는 있다 — 검진이 이 판을 찾아 참고로 내린다
  assert.equal(ISSUE.upcomingPart.level, 'low');
});
