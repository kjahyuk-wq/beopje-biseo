/**
 * 법이 “조례로 정한다”고 한 일을 규칙이 정하는지(src/checkup/rule-only.js) — 후보만 ‘확인이 필요한 것’으로
 * 정답 사례(대전 자가진단 91건 전수 점검에서 검진이 놓친 것): 미술작품 조례 시행규칙 제2조, 갑천·둔산 주차장 규칙의 주차요금.
 * 가짜 자료만 쓴다(법제처·AI 호출 없음).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems, reportCounts } from './_report.js';
import { ruleOnlyCollector, ruleSentences, ruleOnlyItemId } from '../src/checkup/rule-only.js';
import { checkupItems, sourceCount, bucketCounts } from '../src/report/checkup-items.js';
import { renderCheckupReport } from '../src/report/checkup-html.js';
import { itemsOf } from '../src/opinions.js';

const art = (jo, title, body) => ({ label: `제${jo}조`, title, text: `제${jo}조(${title}) ${body}` });
const ord = (name, articles) => ({ name, mst: String(name.length), link: `https://example.test/${name.length}`, kind: /규칙$/.test(name) ? '규칙' : '조례', articles });
const meta = (o) => ({ name: o.name, mst: o.mst, link: o.link, department: '', kind: o.kind });
const LAWS = new Map([
  ['문화예술진흥법', { law: { name: '문화예술진흥법', link: 'https://example.test/law1', articles: [
    { label: '제9조의4', title: '건축물 미술작품의 공모', text: '① 건축주는 미술작품을 설치하려는 경우 공모를 실시할 수 있다.\n② 건축주는 제1항에 따른 공모를 시ㆍ도지사에게 대행하게 할 수 있다.\n③ 제1항 및 제2항에 따른 공모의 절차 및 방법 등에 필요한 사항은 시ㆍ도의 조례로 정한다.' }] } }],
  ['주차장법', { law: { name: '주차장법', link: 'https://example.test/law2', articles: [
    { label: '제9조', title: '노상주차장의 사용 제한 등', text: '① 노상주차장을 관리하는 자는 주차요금을 받을 수 있다.\n② 제1항에 따른 주차요금의 요율 및 징수방법 등은 해당 지방자치단체의 조례로 정한다.' },
    { label: '제14조', title: '노외주차장의 주차요금 징수 등', text: '① 노외주차장관리자는 주차요금을 받는다.\n② 특별시장ㆍ광역시장, 시장ㆍ군수 또는 구청장이 설치한 노외주차장의 주차요금의 요율과 징수방법은 해당 지방자치단체의 조례로 정한다.' }] } }],
]);
const ARTWORK = ord('대전광역시 건축물 미술작품 설치 및 관리에 관한 조례 시행규칙', [
  art(1, '목적', '이 규칙은 「대전광역시 건축물 미술작품 설치 및 관리에 관한 조례」에서 위임한 사항과 그 시행에 필요한 사항을 규정함을 목적으로 한다.'),
  art(2, '건축물미술작품의 공모', '① 건축주는 「문화예술진흥법」(이하 “법”이라 한다) 제9조의4제1항 및 제2항에 따라 건축물미술작품을 공모할 경우 공고문을 대전광역시 누리집에 게재하여야 한다.② 건축주는 법 제9조의4제1항 및 제2항에 따라 공모방식을 적용할 경우 전문가로 심사단을 구성하여 작품을 선정하여야 한다.'),
  art(3, '서식', '법 제9조의4에 따라 공모를 대행하게 하려는 자는 별지 제1호서식의 신청서를 시장에게 제출하여야 한다.'),
  art(4, '심의', '시장은 법 제9조의4제2항에 따라 대행 신청을 받으면 위원회의 심의를 거쳐야 한다.'),
]);
const PARKING = ord('대전광역시 갑천생태호수공원 주차장 관리 및 운영 규칙', [
  art(1, '목적', '이 규칙은 주차장의 관리 및 운영에 필요한 사항을 규정함을 목적으로 한다.'),
  art(5, '주차요금', '소장은 주차장을 이용하는 차량에 대해 별표에서 정한 기준으로 주차요금을 징수한다.'),
  art(6, '주차요금의 감면', '① 다음 각 호의 어느 하나에 해당하는 차량에 대해서는 주차요금을 면제할 수 있다.'),
  art(9, '시설 관리', '소장은 주차장 시설을 수시로 점검하여야 한다.'),
]);
const list = (...ords) => { const c = ruleOnlyCollector(); for (const o of ords) c.add(o, meta(o)); return c.list(LAWS); };

test('가. 규칙이 법 조문을 직접 끌어와 주민이 할 일을 정함 — 그 조의 다른 항이 그 일을 조례에 맡겼으면 후보(미술작품 조례 시행규칙 제2조)', () => {
  const [g, ...rest] = list(ARTWORK);
  assert.equal(rest.length, 0, '같은 법 조문의 일은 한 줄로 모은다');
  assert.deepEqual([g.law, g.label, g.ruleOnly.rule, g.ruleOnly.where, g.ruleOnly.kind], ['문화예술진흥법', '제9조의4', ARTWORK.name, '제2조제1항, 제2조제2항', 'duty']);
  assert.match(g.sentence, /^③ 제1항 및 제2항에 따른 공모의 절차 및 방법 등에 필요한 사항은 시ㆍ도의 조례로 정한다/);
  assert.match(g.ruleOnly.text, /건축주는 .* 게재하여야 한다/);
  // 서식·제출 절차(제3조), 시장이 스스로 할 일(제4조)은 보지 않는다
  assert.deepEqual(ruleSentences(ARTWORK).map((s) => s.where), ['제2조제1항', '제2조제2항']);
});

test('나. 규칙이 요금을 정함 — 받아 둔 법령에 그 요금을 조례로 정하라는 문장이 있으면 후보(주차장 규칙의 주차요금)', () => {
  const [g, ...rest] = list(PARKING);
  assert.equal(rest.length, 0);
  assert.deepEqual([g.law, g.label, g.also, g.ruleOnly.where, g.ruleOnly.kind, g.ruleOnly.word], ['주차장법', '제14조', ['제9조'], '제5조, 제6조', 'fee', '주차요금']);
  // 이름이나 글에 종류가 없으면 전처럼 첫 조문, 노상이면 제9조
  const named = (name) => list({ ...PARKING, name })[0].label;
  assert.deepEqual([named('대전광역시 주차장 운영 규칙'), named('대전광역시 노상주차장 운영 규칙'), named('대전광역시 노외주차장 운영 규칙')], ['제9조', '제9조', '제14조']);
  // 법령에 그런 위임이 없으면 잡지 않는다 · 조례는 보지 않는다(규칙만)
  // 공원 주차장은 길 위에 둔 노상주차장이 아니므로 노상(제9조)이 아니라 노외주차장 주차요금 조문(제14조)을 앞에 세운다(2026. 12. 22.)
  const c = ruleOnlyCollector(); c.add(PARKING, meta(PARKING));
  assert.deepEqual(c.list(new Map()), []);
  const asOrd = { ...PARKING, name: '대전광역시 주차장 조례', kind: '조례' };
  assert.deepEqual(list(asOrd), []);
});

test('보고서: ‘확인이 필요한 것’ 칸에 그 규칙 아래 항목으로 — 단정하지 않고, 세 칸 합과 의견 열쇠에 들어간다', () => {
  const ruleOnly = list(ARTWORK, PARKING);
  const r = { home: { org: '대전광역시', level: 'sido' }, date: '2026-12-01', ordinances: 2, citations: 0, laws: 2, issues: [], gaps: [], covered: [], errors: [], summary: { high: 0, medium: 0, byType: {}, ordinancesHit: 0, gaps: 0, gapsMust: 0 }, ruleOnly };
  const items = checkupItems(r);
  assert.equal(items.length, 2); assert.equal(sourceCount(r).total, 2); assert.equal(bucketCounts(items)[2].n, 2);
  const html = renderCheckupReport(r), its = reportItems(html);
  assert.deepEqual(reportCounts(html), { 1: 0, 2: 2, 3: 0 });
  const a = its.find((x) => x.group === ARTWORK.name), p = its.find((x) => x.group === PARKING.name);
  assert.deepEqual([a.b, a.kind, a.grade, a.tags[0], a.where], [2, '규칙', '확인 필요', '규칙이 정한 조례 사항', '제2조제1항, 제2조제2항 건축물미술작품의 공모']);
  assert.match(a.prob, /법이 조례로 정하라고 한 일과 이어진 조문을 이 규칙이 직접 끌어와 주민이나 사업자가 할 일을 정했습니다/);
  assert.match(a.todo, /조례에 이 내용이 있는지, 조례가 규칙에 맡겼는지 원문에서 확인하세요/);
  assert.match(p.prob, /법이 조례로 정하라고 한 주차요금에 관한 내용을 이 규칙이 정하고 있습니다/);
  assert.match(p.basis, /법 문장 「주차장법」 제14조: .*조례로 정한다\. \(같은 꼴의 조문: 제9조\)/);
  for (const x of [a, p]) assert.doesNotMatch(x.prob + x.todo, /위법|무효|틀렸|잘못/); // 단정 금지
  assert.match(a.more, /조례가 이 내용을 규칙에 맡겼다면 문제가 아닐 수 있습니다/);
  // 의견·해제 열쇠
  assert.deepEqual([...itemsOf(r).keys()].sort(), ruleOnly.map(ruleOnlyItemId).sort());
  assert.deepEqual(its.map((x) => x.attrs.op).sort(), ruleOnly.map(ruleOnlyItemId).sort());
  assert.equal([...itemsOf(r).values()][0].b3, 2);
});
