// 용어·충돌(규칙) — 건강검진 r.terms 묶음. 가짜 조례로 확인한다(법제처 조회 없음)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems, reportCounts } from './_report.js';
import { aliasRefsOf, termRefsOf, committeeNumbers, pairIssues, establishedBodies, parentNamesOf, termsCollector, termCount, loadTerms } from '../src/checkup/terms.js';
import { renderCheckupReport } from '../src/report/checkup-html.js';

const art = (jo, title, body) => ({ label: `제${jo}조`, title, text: `제${jo}조(${title}) ${body}` });
const ord = (articles, name = '대전광역시 시험 조례') => ({ name, mst: name.length + articles.length, link: `https://example.test/${name.length}`, articles, kind: /규칙$/.test(name) ? '규칙' : '조례' });
const DICT = loadTerms();
const PREFIX = ['대전광역시'];

test('용어 목록(config/terms.json)이 읽히고 항목마다 old·new·level·basis가 있다', () => {
  assert.ok(DICT.terms.length >= 30);
  for (const t of DICT.terms) {
    assert.ok(Array.isArray(t.old) && t.old.length, JSON.stringify(t));
    assert.ok(t.new && ['fix', 'check'].includes(t.level) && t.basis, JSON.stringify(t));
  }
  assert.ok(!DICT.terms.some((t) => t.old.includes('준공검사')), '다른 법령이 그대로 쓰는 말은 목록에 두지 않는다');
});

test('바뀐 용어: 법령이 바꾼 말은 “틀림”, 정비 권고 말은 “확인할 것” — 낫표 안 법령 이름은 인용 검진 몫이라 뺀다', () => {
  const o = ord([
    art(1, '목적', '이 조례는 「생활보호법」에 따른 보육시설 운영을 지원한다.'),
    art(2, '지원', '시장은 부녀의 복지를 위하여 노인정과 노인정책을 지원할 수 있다.'),
  ]);
  const items = termRefsOf(o, DICT);
  assert.deepEqual(items.map((x) => `${x.verdict}:${x.where}:${x.cite}`), ['sure:제1조:보육시설', 'check:제2조:부녀', 'check:제2조:노인정']);
  assert.match(items[0].reason, /어린이집/);
  assert.match(items[0].reason, /영유아보육법/);
  // “노인정책”의 “노인정”은 낱말이 아니다 — 제2조에서 노인정은 한 곳
  assert.doesNotMatch(items[2].reason, /2곳/);
});

test('바뀐 용어: 바꿀 말이 같은 조에 함께 있으면(“장애 등급(장애 정도)”) 확인으로 낮춘다 · 뒤에 무엇이 와도 잡는 말(장애등급판정)', () => {
  const a = ord([art(1, '대상', '장애 등급(장애 정도) 판정을 받은 사람')]);
  assert.equal(termRefsOf(a, DICT)[0].verdict, 'check');
  const b = ord([art(1, '대상', '장애등급판정을 받은 사람은 신청할 수 있다.')]);
  assert.equal(termRefsOf(b, DICT)[0].verdict, 'sure');
  // “간질환”은 뇌전증이 아니다
  const c = ord([art(1, '대상', '간질환 치료를 받는 사람')]);
  assert.equal(termRefsOf(c, DICT).length, 0);
});

test('용어 변형: “어르신”은 확인만 — 제명이나 정의 조에서 일부러 쓴 조례는 뺀다', () => {
  const casual = ord([art(3, '교육', '시장은 유아, 청소년, 어르신을 대상으로 교육을 실시한다.')]);
  assert.deepEqual(termRefsOf(casual, DICT).map((x) => `${x.verdict}:${x.cite}→${x.target}`), ['check:어르신→노인']);
  const named = ord([art(3, '교육', '시장은 어르신을 대상으로 교육을 실시한다.')], '대전광역시 어르신 무임교통 지원 조례');
  assert.equal(termRefsOf(named, DICT).length, 0);
  const defined = ord([art(2, '정의', '“어르신”이란 70세 이상인 사람을 말한다.'), art(3, '교육', '시장은 어르신을 대상으로 교육을 실시한다.')]);
  assert.equal(termRefsOf(defined, DICT).length, 0);
});

test('삭제된 조는 보지 않는다', () => {
  const o = ord([{ label: '제2조', title: '', text: '제2조 삭제 <2020.1.1.>' }, art(3, '지원', '보육시설을 지원한다.')]);
  assert.deepEqual(termRefsOf(o, DICT).map((x) => x.where), ['제3조']);
});

test('약칭 불일치: “(이하 “시장”이라 한다)” 뒤에서 “대전광역시장”을 그대로 쓴 곳 — 정의한 조의 뒷부분과 뒤 조', () => {
  const o = ord([
    art(2, '정의', '“시설”이란 대전광역시장(이하 “시장”이라 한다)이 설치한 시설을 말한다. 대전광역시장은 시설을 관리한다.'),
    art(3, '지원', '시장은 지원할 수 있다.'),
    art(4, '위촉', '위원은 대전광역시장이 위촉한다. 대전광역시장애인복지관은 제외한다.'),
  ]);
  const items = aliasRefsOf(o, PREFIX);
  assert.deepEqual(items.map((x) => `${x.where}:${x.cite}`), ['제2조:대전광역시장', '제4조:대전광역시장']);
  assert.match(items[0].target, /제2조 “\(이하 “시장”이라 한다\)”/);
  assert.match(items[1].reason, /1곳에서/); // “대전광역시장애인복지관” 안의 글자는 세지 않는다
  assert.equal(items[0].verdict, 'check');
});

test('약칭 불일치: 낫표 법령 이름을 “법”으로 줄인 뒤 다시 낫표로 쓴 곳 — 시행령은 다른 이름이라 아니다', () => {
  const o = ord([
    art(1, '목적', '이 조례는 「지방세기본법」(이하 “법”이라 한다)에 따른다.'),
    art(2, '절차', '「지방세기본법」 제55조에 따른 가산세는 「지방세기본법 시행령」 제3조에 따라 산정한다.'),
  ]);
  const items = aliasRefsOf(o, PREFIX);
  assert.deepEqual(items.map((x) => `${x.where}:${x.cite}:${x.target}`), ['제2조:지방세기본법:제1조 “(이하 “법”이라 한다)”']);
  assert.match(items[0].reason, /1곳에서/);
});

test('약칭 불일치 — 토막·역할 바꿔 읽기·되풀이 정의는 보지 않는다', () => {
  // “환경상 심사위원회(이하 “환경상위원회”…)”의 “심사위원회”는 토막이라 다른 심사위원회에 걸리면 안 된다
  const piece = ord([art(2, '위원회', '환경상 심사위원회(이하 “환경상위원회”라 한다)를 둔다.'), art(3, '다른 위원회', '체육상 심사위원회를 둔다.')]);
  assert.equal(aliasRefsOf(piece, PREFIX).length, 0);
  // “노은농수산물도매시장”은 “…시장”으로 끝나지만 기관장이 아니다
  const market = ord([art(2, '정의', '노은농수산물도매시장(이하 “노은도매시장”이라 한다)을 말한다.'), art(3, '관리', '노은농수산물도매시장 관리사업소장이 관리한다.')]);
  assert.equal(aliasRefsOf(market, PREFIX).length, 0);
  // 준용하며 역할을 바꿔 읽는 문장
  const swap = ord([art(2, '정의', '대전광역시의회의장(이하 “의장”이라 한다)'), art(9, '준용', '입법예고는 「대전광역시 자치법규안 입법예고에 관한 조례」를 준용한다. 이 경우 대전광역시장은 대전광역시의회의장으로 본다.')]);
  assert.equal(aliasRefsOf(swap, PREFIX).length, 0);
  // 같은 이름을 다시 정의하는 자리
  const redefine = ord([art(2, '정의', '대전광역시장(이하 “시장”이라 한다)'), art(5, '위임', '대전광역시장(이하 “시장”이라 한다)은 위임할 수 있다.')]);
  assert.equal(aliasRefsOf(redefine, PREFIX).length, 0);
});

test('조례 ↔ 시행규칙: 위원 수·임기 — 규칙이 조례 한도를 넘으면 “틀림”, 다르면 “확인할 것”, 값이 여럿이면 보지 않음', () => {
  const o = ord([art(4, '설치', '시장은 대전광역시 시험위원회(이하 “위원회”라 한다)를 둔다.'), art(5, '구성', '위원회는 위원장 1명을 포함하여 10명 이내의 위원으로 구성하고, 위원의 임기는 2년으로 한다.')], '대전광역시 시험 조례');
  const rule = ord([art(3, '구성', '위원회는 위원장과 부위원장 각 1명을 포함하여 12명 이내로 구성한다. 위촉위원의 임기는 3년으로 한다.')], '대전광역시 시험 조례 시행규칙');
  assert.deepEqual(parentNamesOf(rule.name), ['대전광역시시험조례', '대전광역시시험']);
  const items = pairIssues({ meta: rule, nums: committeeNumbers(rule) }, { meta: o, nums: committeeNumbers(o) });
  assert.deepEqual(items.map((x) => `${x.verdict}:${x.cite}`), ['sure:위원 12명', 'check:임기 3년']);
  assert.match(items[0].reason, /한도\(10명 이내\)를 넘습니다/);
  assert.equal(items[0].targetLink, o.link);
  // 위원회가 둘이라 숫자가 여럿이면 어느 것인지 몰라 보지 않는다
  const two = ord([art(5, '구성', '운영위원회는 위원 10명 이내, 심의위원회는 위원 15명 이내로 구성한다.')]);
  assert.equal(committeeNumbers(two).size, null);
  // 서로 다른 기구의 숫자는 맞대지 않는다 — 규칙의 운영위원회 25명 ↔ 조례의 심의위원회 20명 이내, 이름 모르는 “위원회”끼리도 (24차 C2)
  const og = ord([art(11, '심의위원회', '친환경학교급식지원심의위원회는 위원장 1명을 포함한 20명 이내의 위원으로 구성한다.')], '경기도 시험 조례');
  const rg = ord([art(3, '운영위원회', '친환경급식지원센터 운영위원회는 위원장을 포함하여 25명 이내의 위원으로 구성한다.')], '경기도 시험 조례 시행규칙');
  assert.equal(pairIssues({ meta: rg, nums: committeeNumbers(rg) }, { meta: og, nums: committeeNumbers(og) }).length, 0);
  const ou = ord([art(5, '구성', '위원회는 위원 10명 이내로 구성한다.')]), ru = ord([art(3, '구성', '위원회는 위원 12명 이내로 구성한다.')], '대전광역시 시험 조례 시행규칙');
  assert.equal(pairIssues({ meta: ru, nums: committeeNumbers(ru) }, { meta: ou, nums: committeeNumbers(ou) }).length, 0);
  // 같은 값이면 걸리지 않는다
  const same = ord([art(3, '구성', '위원회는 위원장 1명을 포함하여 10명 이내로 구성한다.')], '대전광역시 시험 조례 시행규칙');
  assert.equal(pairIssues({ meta: same, nums: committeeNumbers(same) }, { meta: o, nums: committeeNumbers(o) }).length, 0);
});

test('위원회 이름: “…위원회를 둔다” 문장에서 이름을 뽑는다 — 기관명·꾸밈말은 떼고, 흔한 이름은 뺀다', () => {
  const o = ord([
    art(3, '설치', '시장은 심의를 위하여 대전광역시 고향사랑 답례품선정위원회(이하 “선정위원회”라 한다)를 둔다.'),
    art(6, '분과', '위원회를 효율적으로 운영하기 위하여 위원회에 분야별 분과위원회를 둘 수 있다. 센터에 운영위원회를 둔다. 다음 각 호의 위원회를 설치ㆍ운영한다.'),
    art(7, '협의회', '시장 소속하에 인사교류협의회(이하 “협의회”라 한다)를 둔다.'),
  ]);
  assert.deepEqual(establishedBodies(o, ['대전광역시']).map((b) => `${b.label}:${b.name}`), ['제3조:고향사랑답례품선정위원회', '제7조:인사교류협의회']);
});

test('묶음(termsCollector): 우리 기관 이름을 붙인 같은 위원회를 두 자치법규가 각각 두면 양쪽에 “확인할 것” — 조례와 그 시행규칙 짝, 같은 자치법규의 두 판은 아니다', () => {
  const c = termsCollector({ prefixes: ['대전광역시'], dict: DICT });
  const a = ord([art(3, '설치', '시장은 대전광역시 청년정책위원회를 둔다.')], '대전광역시 청년 기본 조례');
  const b = ord([art(5, '위원회', '시장 소속으로 대전광역시 청년정책위원회를 둔다.')], '대전광역시 청년 일자리 조례');
  const b2 = { ...b, mst: 'b2' }; // 같은 이름의 다른 판(시행 예정)
  const p1 = ord([art(3, '설치', '시장은 대전광역시 주거정책심의위원회를 둔다.')], '대전광역시 주거 조례');
  const p2 = ord([art(2, '구성', '조례 제3조의 대전광역시 주거정책심의위원회를 둔다.')], '대전광역시 주거 조례 시행규칙');
  for (const o of [a, b, b2, p1, p2]) c.add(o, { name: o.name, mst: o.mst, link: o.link, department: '', kind: o.kind });
  const groups = c.groups();
  const dup = groups.flatMap((g) => g.items.filter((x) => x.kind === 'dup').map((x) => `${g.ordinance.name}→${x.target}`));
  assert.deepEqual(dup, ['대전광역시 청년 기본 조례→「대전광역시 청년 일자리 조례」 제5조', '대전광역시 청년 일자리 조례→「대전광역시 청년 기본 조례」 제3조']);
  assert.equal(termCount(groups), 2);
  assert.match(groups[0].items[0].reason, /2개 자치법규가 각각 둡니다/);
});

test('묶음: 기능 이름만 붙인 위원회(공사마다 임원추천위원회), 의회 자치법규와 집행기관 자치법규의 같은 이름 위원회는 중복이 아니다 (전국 저장본 오탐, 10. 26.)', () => {
  const c = termsCollector({ prefixes: ['대전광역시'], dict: DICT });
  const docs = [
    ord([art(9, '임원추천', '공사에 임원추천위원회를 둔다.')], '대전교통공사 설립 및 운영 조례'),
    ord([art(11, '임원추천', '공단에 임원추천위원회를 둔다.')], '대전시설관리공단 설립 및 운영 조례'),
    ord([art(3, '설치', '시장 소속하에 대전광역시 인사교류협의회를 둔다.')], '대전광역시 지방공무원 인사교류 규칙'),
    ord([art(3, '설치', '의장 소속하에 대전광역시 인사교류협의회를 둔다.')], '대전광역시의회 지방공무원 인사교류 규칙'),
    ord([art(9, '분과', '위원회는 필요한 경우 소위원회를 둘 수 있다. 위원회에 분야별로 분과위원회를 둔다.')], '대전광역시 주민참여예산 조례'),
  ];
  for (const o of docs) c.add(o, { name: o.name, mst: o.mst, link: o.link, department: '', kind: o.kind });
  assert.equal(termCount(c.groups()), 0);
  // “경우 소위원회”, “분야별로 분과위원회”의 앞 토막을 이름에 붙이지 않는다 (흔한 이름이라 뽑히지 않음)
  assert.deepEqual(establishedBodies(docs[4], ['대전광역시']), []);
});

test('조례 ↔ 시행규칙: 규칙의 숫자가 아래 조직(선정위원회·실무위원회·자문관)의 것이면 맞대지 않는다 (군포시 주민참여예산, 10. 26.)', () => {
  const rule = ord([
    art(5, '선정위원회', '① 위원 선정을 위하여 선정위원회를 둔다. ② 선정위원회는 위원장과 부위원장 각 1명을 포함하여 7명 이내로 구성한다.'),
    art(6, '자문관', '자문관의 임기는 1년으로 하되, 연임할 수 있다.'),
  ], '군포시 주민참여 예산제 운영 조례 시행규칙');
  const n = committeeNumbers(rule);
  assert.equal(n.size, null);
  assert.equal(n.term, null);
  const main = committeeNumbers(ord([art(9, '구성', '위원회는 위원장 1명을 포함하여 60명 이내의 위원으로 구성한다. 위원의 임기는 2년으로 한다.')], '군포시 주민참여 예산제 운영 조례'));
  assert.equal(main.size.value, 60);
  assert.equal(main.term.value, 2);
});

test('바뀐 용어: notBefore·notNear — “계량기가 정상인 경우”는 “정상인”이 아니고, 재해보상의 “장애등급”은 장애인복지법 말이 아니다', () => {
  const dict = { terms: [
    { old: ['정상인'], new: '비장애인', level: 'check', end: 'word', notBefore: ['경우'], basis: 'b' },
    { old: ['장애등급'], new: '장애 정도', level: 'fix', end: 'any', notNear: ['보상'], basis: 'b' },
  ] };
  const o = ord([
    art(6, '사용량', '철거한 계량기가 정상인 경우 그 계량기로 잰다.'),
    art(16, '재해보상', '2. 장애보상 : 해당 단원의 장애등급이 확정된 날'),
    art(20, '지원', '정상인과 장애인이 함께 쓰는 시설과 장애등급 판정을 지원한다.'),
  ]);
  assert.deepEqual(termRefsOf(o, dict).map((x) => `${x.where}:${x.cite}`), ['제20조:정상인', '제20조:장애등급']);
});

test('묶음: 조례와 시행규칙의 위원 수가 어긋나면 규칙 쪽에 담긴다 · 보고서에 “용어·충돌” 칸과 칩이 난다', () => {
  const c = termsCollector({ prefixes: ['대전광역시'], dict: DICT });
  const o = ord([art(4, '설치', '시장은 대전광역시 시험위원회(이하 “위원회”라 한다)를 둔다.'), art(5, '구성', '위원회는 위원 10명 이내로 구성한다.')], '대전광역시 시험 조례');
  const rule = ord([art(3, '구성', '위원회는 위원 12명 이내로 구성한다. 보육시설도 지원한다.')], '대전광역시 시험 조례 시행규칙');
  for (const x of [o, rule]) c.add(x, { name: x.name, mst: x.mst, link: x.link, department: '시험과', kind: x.kind });
  const groups = c.groups();
  assert.equal(groups.length, 1);
  assert.equal(groups[0].ordinance.name, rule.name);
  // 틀림이 앞
  assert.deepEqual(groups[0].items.map((x) => `${x.kind}:${x.verdict}`), ['term:sure', 'pair:sure']);
  const r = { home: { org: '대전광역시', level: 'sido' }, date: '2026-10-24', ordinances: 2, citations: 0, laws: 0, issues: [], gaps: [], covered: [], errors: [], summary: { high: 0, medium: 0, byType: {}, ordinancesHit: 0, gaps: 0, gapsMust: 0, gapsAsk: 0, gapsOther: 0, gapsRest: 0, fixable: 0 }, selfRefs: [], terms: groups };
  const html = renderCheckupReport(r);
  const its = reportItems(html);
  assert.deepEqual(its.map((x) => [x.b, x.kind, x.tags[0]]), [[1, '규칙', '바뀐 용어'], [1, '규칙', '조례와 규칙의 숫자']]);
  assert.deepEqual(reportCounts(html), { 1: 2, 2: 0, 3: 0 });
  assert.match(its[0].prob, /“보육시설”은 법령이 “어린이집”으로 바꾼 말입니다/);
  assert.match(its[1].prob, /조례와 시행규칙에 적힌 숫자가 서로 다릅니다/);
  assert.match(html, /config\/terms\.json/);
});

test('묶음: 걸린 것이 없으면 r.terms는 빈 배열이고 보고서에 칸이 없다', () => {
  const c = termsCollector({ prefixes: ['대전광역시'], dict: DICT });
  const o = ord([art(1, '목적', '이 조례는 시민의 복지 증진을 목적으로 한다.')]);
  c.add(o, { name: o.name, mst: o.mst, link: o.link });
  assert.deepEqual(c.groups(), []);
  const r = { home: { org: '대전광역시', level: 'sido' }, date: '2026-10-24', ordinances: 1, citations: 0, laws: 0, issues: [], gaps: [], covered: [], errors: [], summary: { high: 0, medium: 0, byType: {}, ordinancesHit: 0, gaps: 0, gapsMust: 0, gapsAsk: 0, gapsOther: 0, gapsRest: 0, fixable: 0 }, selfRefs: [], terms: [] };
  assert.doesNotMatch(renderCheckupReport(r), /id="t-terms"/);
});

test('용어 목록(실제 설정): “에도 불구 하고”의 “불구”, 당뇨 기기 정의의 “정상인의 췌장”은 거르고, 장애 문맥은 그대로 (전국 243곳, 10. 26.)', () => {
  const o = ord([
    art(1, '시간', '제1항에도 불구 하고 개장시간을 조정할 수 있다.'),
    art(2, '정의', '당뇨병 환자의 인슐린 분비 패턴을 파악해 정상인의 췌장과 같은 리듬으로 주입한다.'),
    art(3, '이용', '정상인과 장애인이 함께 이용한다.'),
  ]);
  assert.deepEqual(termRefsOf(o, loadTerms()).map((x) => `${x.where}:${x.cite}`), ['제3조:정상인']);
});
