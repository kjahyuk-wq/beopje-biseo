// 위임 공백 — 다른 이름으로 정해 둔 것으로 보이는 기구 (2026. 11. 정확도 측정 G275·G285·G287·G288 틀림, G277 애매)
//   공백 목록에서 빼지 않는다. ‘확인할 것’으로만 낮추고 어느 조례의 어느 조를 보고 낮췄는지 적는다
//   (진짜 공백을 가리면 영영 못 찾는다 — 잘못 낮춘 것은 사람이 조문을 열어 보고 되돌릴 수 있다)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems, reportCounts } from './_report.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bodyCore, otherNameBodies, otherNameCandidate, otherNameAsk, bareCites, topicTerms } from '../src/checkup/index.js';
import { renderCheckupReport } from '../src/report/checkup-html.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ord = (name, arts) => ({ name, articles: arts.map(([label, title, text]) => ({ label, title, text })) });
const nk = (s) => s.replace(/\s+/g, '').replace(/[ㆍ·]/g, '');

// ── 실제 조문 ────────────────────────────────────────────────────────────────
const gyeonggi = ord('경기도 문화유산과 자연유산의 보존 및 활용에 관한 조례', [
  ['제1조', '목적', '이 조례는 「문화유산의 보존 및 활용에 관한 법률」 및 「자연유산의 보존 및 활용에 관한 법률」에서 위임된 사항과 그 시행에 필요한 사항을 규정함을 목적으로 한다.'],
  ['제7조', '역사문화환경 보존지역의 보호', '2. 관계되는 문화유산 및 자연유산이 도지정유산 및 유산자료인 경우에는 제42조에 따른 경기도유산위원회(이하 “도유산위원회”라고 한다)의 심의를 거쳐 처리'],
]);
const sejong = ord('세종특별자치시 자연유산의 보존 및 활용에 관한 조례', [
  ['제19조', '시자연유산 및 자연유산자료의 지정기준 및 절차', '⑤ 시장은 제4항에 따른 예고가 끝난 날부터 6개월 이내에 「세종특별자치시 유산위원회 구성 및 운영에 관한 조례」에 따른 세종특별자치시 유산위원회(이하 “유산위원회”라 한다)의 심의를 거쳐 시자연유산 또는 자연유산자료의 지정 여부를 결정하여야 한다.'],
]);
const inje = ord('인제군 평생교육진흥 조례', [
  ['제23조', '읍ㆍ면 행복학습센터의 운영', '① 군수는 읍ㆍ면별로 주민을 대상으로 평생교육프로그램을 운영하고 상담을 제공하는 행복학습센터를 설치ㆍ운영할 수 있다.② 행복학습센터에는 평생교육활동을 지원하기 위하여 전문인력 또는 평생학습 매니저를 배치할 수 있다.'],
]);
const ansan = ord('안산시 평생교육진흥 조례', [
  ['제21조', '행복학습센터의 설치', '시장은 평생교육법 제21조의2에 따라 시민의 평생학습 접근성 향상과 공평한 학습권 보장을 위하여 공공시설 또는 유관기관 유휴시설, 개인 소유의 유휴시설을 활용한 행복학습센터(이하 “센터”라 한다)를 설치·지정하여 운영할 수 있다.'],
]);
const icheon = ord('이천시 주민자치학습센터 설치 및 운영 조례', [
  ['제1조', '목적', '이 조례는 「지방자치법」 … 주민자치기능을 강화하여 지역공동체 형성에 기여하기 위하여 읍ㆍ면ㆍ동에 두는 주민자치학습센터의 설치 및 운영에 관한 사항과 주민자치위원회의 구성 및 운영에 관한 사항을 규정함을 목적으로 한다.'],
  ['제4조', '설치 등', '① 자치학습센터는 읍ㆍ면ㆍ동에 설치하는 것을 원칙으로 한다.'],
]);
const HERITAGE = topicTerms('시ㆍ도문화유산위원회의 설치', '② 시ㆍ도문화유산위원회의 조직과 운영 등에 관한 사항은 조례로 정하되, 다음 각 호의 사항을 포함하여야 한다.');
const NATURE = topicTerms('시ㆍ도자연유산위원회의 설치', '② 시ㆍ도자연유산위원회의 조직과 운영 등에 관한 사항은 조례로 정한다.');
const DONG_TITLE = '읍ㆍ면ㆍ동 평생학습센터의 운영';
const DONG_SENT = '③ 읍ㆍ면ㆍ동 평생학습센터의 설치 또는 지정 및 운영에 필요한 사항은 해당 지방자치단체의 조례로 정한다.';
const CENTER = topicTerms(DONG_TITLE, DONG_SENT);
const pick = (terms, ords, { purpose = [], citing = [], wording = '' } = {}) => otherNameCandidate({
  terms, wording, ords: ords.map((o, i) => [String(i), o]), inPurpose: (m) => purpose.includes(+m), inCiting: (m) => citing.includes(+m),
});

test('기구 이름의 핵심어: 종류 말 앞 두 글자 — 흔한 말이면 네 글자, 그래도 이름 전체면 찾지 않는다', () => {
  assert.equal(bodyCore('문화유산위원회'), '유산위원회');
  assert.equal(bodyCore('도자연유산위원회'), '유산위원회');
  assert.equal(bodyCore('평생학습센터'), '학습센터');
  assert.equal(bodyCore('가축전염병피해보상협의회'), '피해보상협의회');
  assert.equal(bodyCore('지방분쟁조정위원회'), null); // “지방”을 떼면 네 글자가 이름 전체
  // “개선위원회”·“복지위원회”로 줄이면 아무 위원회에나 맞는다
  assert.equal(bodyCore('처우개선위원회'), null);
  assert.equal(bodyCore('경계결정위원회'), null);
  assert.equal(bodyCore('평생교육협의회'), null);
  // 기구가 아닌 주제어
  assert.equal(bodyCore('수리계'), null);
  assert.equal(bodyCore('청소년지도위원'), null);
  assert.equal(bodyCore('센터'), null);
});

test('잡을 것: 주제어가 실제 위임 조에서 나온다', () => {
  assert.ok(HERITAGE.some((w) => bodyCore(w) === '유산위원회'));
  assert.ok(NATURE.some((w) => bodyCore(w) === '유산위원회'));
  assert.ok(CENTER.some((w) => bodyCore(w) === '학습센터'));
});

test('잡을 것(G275 경기도): 문화유산법 제71조 — 그 법을 근거로 삼은 조례의 “경기도유산위원회”', () => {
  assert.deepEqual(pick(HERITAGE, [gyeonggi], { purpose: [0] }),
    { basis: 'purpose', ordinance: '경기도 문화유산과 자연유산의 보존 및 활용에 관한 조례', article: '제7조', articleTitle: '역사문화환경 보존지역의 보호' });
  // 그 위원회를 두는 조(제목에 이름이 든 조)가 있으면 그 조를 가리킨다
  const full = { ...gyeonggi, articles: [...gyeonggi.articles, { label: '제42조', title: '경기도유산위원회의 설치', text: '① 도지사는 도유산의 보존ㆍ관리 및 활용에 관한 사항을 조사ㆍ심의하기 위하여 경기도유산위원회를 둔다.' }] };
  assert.equal(pick(HERITAGE, [full], { purpose: [0] }).article, '제42조');
});

test('잡을 것(G285 세종): 자연유산법 제41조의2 — 자연유산 조례가 통합 “유산위원회”의 심의를 받게 함', () => {
  const o = pick(NATURE, [sejong], { purpose: [0] });
  assert.equal(o?.basis, 'purpose');
  assert.equal(o.article, '제19조');
});

test('잡을 것(G287 인제군·G288 안산시): 평생교육법 제21조의3 — 평생교육진흥 조례의 “행복학습센터”', () => {
  assert.deepEqual(pick(CENTER, [inje], { purpose: [0], wording: DONG_TITLE }),
    { basis: 'purpose', ordinance: '인제군 평생교육진흥 조례', article: '제23조', articleTitle: '읍ㆍ면 행복학습센터의 운영' });
  assert.equal(pick(CENTER, [ansan], { purpose: [0], wording: DONG_TITLE })?.article, '제21조');
});

test('잡을 것(G277 이천시): 그 법을 인용하지 않아도 읍·면·동에 두는 “주민자치학습센터” 조례 — 근거는 약하다고 적는다(level)', () => {
  const o = pick(CENTER, [icheon], { wording: DONG_TITLE + ' ' + DONG_SENT });
  assert.equal(o?.basis, 'level');
  assert.equal(o.ordinance, '이천시 주민자치학습센터 설치 및 운영 조례');
  assert.equal(o.article, ''); // 조례 이름에 든 기구
  // 근거가 센 쪽을 고른다 — 평생교육진흥 조례가 함께 있으면 그쪽
  assert.equal(pick(CENTER, [icheon, inje], { purpose: [1], wording: DONG_TITLE }).ordinance, '인제군 평생교육진흥 조례');
});

test('거를 것: 그 법령과 이어지지 않는 조례의 비슷한 이름은 후보가 아니다', () => {
  const english = ord('○○군 영어학습센터 설치 및 운영 조례', [['제2조', '설치', '군수는 군민의 영어 능력 향상을 위하여 ○○군 영어학습센터(이하 “센터”라 한다)를 설치한다.']]);
  assert.equal(pick(CENTER, [english], { wording: DONG_TITLE }), null);
  // 읍·면·동 위임이 아니면 읍·면·동에 두는 기구라는 것만으로는 후보가 아니다
  assert.equal(pick(CENTER, [icheon], { wording: '평생학습센터의 운영' }), null);
});

test('거를 것: 지나가며 적은 이름·삭제된 조는 기구를 둔 것이 아니다', () => {
  const namhan = ord('경기도 남한산성세계유산센터 운영에 관한 조례', [['제4조', '도지사의 책무', '도지사는 남한산성 등을 체계적으로 보존·관리·활용하고 유네스코 세계유산위원회의 권고사항 등을 이행하는데 노력하여야 한다.']]);
  assert.deepEqual(otherNameBodies(namhan, '유산위원회'), []);
  assert.equal(pick(HERITAGE, [namhan], { purpose: [0] }), null);
  const gone = ord('○○시 평생교육진흥 조례', [['제21조', '행복학습센터의 설치', '삭제 <2021. 3. 5.>']]);
  assert.deepEqual(otherNameBodies(gone, '학습센터'), []);
});

test('거를 것: 핵심어를 못 뽑는 위임(처우개선위원회·청소년지도위원·수리계)은 예전처럼 의무로 남는다', () => {
  const welfare = ord('○○군 사회복지사 등의 처우 및 지위 향상에 관한 조례', [['제9조', '복지위원회', '군수는 ○○군 사회복지위원회(이하 “위원회”라 한다)를 둔다.']]);
  assert.equal(pick(['처우개선위원회'], [welfare], { purpose: [0] }), null);
  assert.equal(pick(['청소년지도위원'], [welfare], { purpose: [0] }), null);
  assert.equal(pick(['수리계'], [welfare], { purpose: [0] }), null);
});

test('낫표 없이 적은 조 인용: “평생교육법 제21조의3에 따라” — 가지 번호가 다른 조는 아니다', () => {
  assert.ok(bareCites(nk('시장은 평생교육법 제21조의3에 따라 동 평생학습 공간을 둔다.'), '평생교육법', '제21조의3'));
  assert.ok(!bareCites(nk(ansan.articles[0].text), '평생교육법', '제21조의3')); // 제21조의2
  assert.ok(!bareCites(nk('평생교육법 제21조의3에 따라'), '평생교육법', '제21조'));
  assert.ok(!bareCites(nk('평생교육법 제21조의 3에 따라'), '평생교육법', '제21조'));
  // 조를 나열한 것(G293 구로구 「지방청소년 육성위원회 및 동 청소년ㆍ아동협의회 설치 조례」 제1조) — 다른 법령으로 넘어간 뒤의 조는 아니다
  const guro = nk('이 조례는 청소년기본법 제11조, 제27조 및 아동복지법 제6조의 규정에 의하여 서울특별시 구로구 지방청소년 육성위원회 및 동 청소년·아동협의회를 설치하고');
  assert.ok(bareCites(guro, '청소년 기본법', '제27조'));
  assert.ok(bareCites(guro, '청소년 기본법', '제11조'));
  assert.ok(!bareCites(guro, '청소년 기본법', '제6조'));
  assert.ok(!bareCites(guro, '청소년 기본법', '제2조'));
});

test('안내 문구: 공백이 아니라고 단정하지 않는다 — 어느 조례 어느 조인지, 아니면 정비를 검토하라고 적는다', () => {
  const s = otherNameAsk({ basis: 'purpose', ordinance: '인제군 평생교육진흥 조례', article: '제23조', articleTitle: '읍ㆍ면 행복학습센터의 운영' });
  assert.match(s, /^다른 이름으로 정했을 수 있습니다 — 「인제군 평생교육진흥 조례」 제23조\(읍ㆍ면 행복학습센터의 운영\)\./);
  assert.match(s, /확인하고, 아니면 정비를 검토하세요$/);
  assert.doesNotMatch(s, /정해 두었습니다|공백이 아닙니다|정비할 필요/);
  assert.match(otherNameAsk({ basis: 'level', ordinance: '이천시 주민자치학습센터 설치 및 운영 조례', article: '', articleTitle: '' }), /— 「이천시 주민자치학습센터 설치 및 운영 조례」\. /);
  assert.match(otherNameAsk({ basis: 'bare', ordinance: '○○시 조례', article: '제5조', articleTitle: '센터' }), /낫표 없이 적었습니다.*아니면 정비를 검토하세요$/);
});

test('보고서: 다른 이름 후보는 위임 공백에 그대로 남고, 의무 바로 아래에 따로 묶인다', () => {
  const base = { type: 'gap', link: 'https://example.invalid', optional: false, citingOrdinances: [] };
  const must = { ...base, law: '도로법', label: '제52조', title: '도로와 다른 시설의 연결', sentence: '③ … 조례로 정한다.' };
  const otherName = { basis: 'purpose', ordinance: '인제군 평생교육진흥 조례', article: '제23조', articleTitle: '읍ㆍ면 행복학습센터의 운영' };
  const alias = { ...base, law: '평생교육법', label: '제21조의3', title: DONG_TITLE, sentence: DONG_SENT, other: otherNameAsk(otherName), otherName };
  const r = { home: { org: '강원특별자치도 인제군', level: 'sigungu' }, date: '2026-11-30', ordinances: 2, citations: 0, issues: [], gaps: [must, alias], errors: [],
    summary: { high: 0, medium: 0, byType: {}, ordinancesHit: 0, gaps: 2, gapsMust: 1, gapsAsk: 1, gapsOther: 1, gapsOtherName: 1, gapsRest: 0 } };
  const html = renderCheckupReport(r);
  const its = reportItems(html);
  const a = its.find((x) => x.group === '「평생교육법」 제21조의3'), m = its.find((x) => x.group === '「도로법」 제52조');
  assert.ok(a, '항목이 남아 있다');
  assert.equal(m.b, 1); assert.equal(a.b, 2); // 의무는 고쳐야 할 것, 다른 이름 후보는 확인이 필요한 것
  assert.match(a.prob, /이름이 비슷한 기구만 우리 조례에 보입니다/);
  assert.match(a.todo, /그 기구가 법이 말한 기구인지 확인하세요\. 아니면 조례를 만들거나 고칠지 검토하세요/);
  assert.ok(a.basis.includes('「인제군 평생교육진흥 조례」 제23조(읍ㆍ면 행복학습센터의 운영)'));
  assert.deepEqual(reportCounts(html), { 1: 1, 2: 1, 3: 0 }, '세 칸 숫자에 그대로 센다');
  assert.doesNotMatch(a.prob, /다른 조례에 따라 두도록/, '각종 위원회 조례에 맡긴 것과 섞지 않는다');
});

test('설정 › 검진 범위와 개선 계획: 다른 이름으로 정해 둔 것은 “지금 보는 것”으로 옮겼다', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const scope = html.slice(html.indexOf('id="ckScope"'), html.indexOf('</details>', html.indexOf('id="ckScope"')));
  assert.match(scope.slice(scope.indexOf('<b>지금 보는 것</b>'), scope.indexOf('<b>다음에 더할 것</b>')), /<li>위임 공백<\/li>/);
  const next = scope.slice(scope.indexOf('<b>다음에 더할 것</b>'), scope.indexOf('<b>사람이 판단할 것</b>'));
  assert.doesNotMatch(next, /다른 이름/);
});

test('잡을 것(G285 세종, 2026. 12. 16. 재측정): 이름에 그 위원회 이름이 든 조례를 목적 조 후보보다 먼저 — 그 법을 인용했든(citing) 안 했든(named)', () => {
  const committee = ord('세종특별자치시 유산위원회 구성 및 운영에 관한 조례', [
    ['제2조', '설치 및 기능', '① 「국가유산기본법」 제9조의3제1항에 따라 세종특별자치시 유산위원회(이하 “위원회”라 한다)를 둔다.'],
  ]);
  assert.deepEqual(pick(NATURE, [sejong, committee], { purpose: [0] }), { basis: 'named', ordinance: '세종특별자치시 유산위원회 구성 및 운영에 관한 조례', article: '제2조', articleTitle: '설치 및 기능' });
  assert.equal(pick(NATURE, [sejong, committee], { purpose: [0], citing: [1] })?.ordinance, '세종특별자치시 유산위원회 구성 및 운영에 관한 조례');
  // 위원회 조례가 없으면 예전처럼 목적 조 후보
  assert.equal(pick(NATURE, [sejong], { purpose: [0] })?.ordinance, '세종특별자치시 자연유산의 보존 및 활용에 관한 조례');
});
