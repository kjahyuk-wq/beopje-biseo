// “도시ㆍ군계획조례”의 “시ㆍ군”을 기초단체로 읽어 광역시ㆍ도의 위임이 빠지던 것(국토계획법 시행령 제72조②ㆍ제114조, 2026. 12. 26.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { levelOf, delegations } from '../src/checkup/index.js';
import { resolveHome } from '../src/home.js';

const law = { name: '국토의 계획 및 이용에 관한 법률 시행령', articles: [
  { jo: 72, joSub: 0, label: '제72조', title: '경관지구안에서의 건축제한', text: '제72조(경관지구안에서의 건축제한) ②경관지구안에서의 건축물의 건폐율 및 높이 등에 관하여는 필요한 범위안에서 도시ㆍ군계획조례로 정한다.' },
  { jo: 114, joSub: 0, label: '제114조', title: '운영세칙', text: '제114조(운영세칙) 지방도시계획위원회의 운영에 관한 다음 각 호의 사항은 해당 지방자치단체의 도시ㆍ군계획조례로 정한다.' },
  { jo: 59, joSub: 0, label: '제59조', title: '개발행위', text: '제59조(개발행위) 특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도ㆍ시 또는 군의 도시ㆍ군계획조례로 정한다.' }] };
const labels = (org) => delegations(law, resolveHome(org)).map((d) => d.label);

test('도시ㆍ군계획조례 위임은 광역시와 시ㆍ군에 모두 잡힌다', () => {
  assert.deepEqual(labels('대전광역시'), ['제72조', '제114조', '제59조']);
  assert.deepEqual(labels('충청북도 청주시'), ['제72조', '제114조', '제59조']);
});

test('도 본청은 단위를 나열하며 도를 뺀 위임을, 자치구는 도시ㆍ군계획조례를 모두 뺀다', () => {
  assert.deepEqual(labels('충청북도'), ['제72조', '제114조']);
  assert.deepEqual(labels('대전광역시 유성구'), []);
});

test('조례 앞에 적은 시ㆍ군은 그대로 기초단체 몫이다', () => {
  assert.deepEqual(levelOf('필요한 사항은 시ㆍ군 조례로 정한다.'), { up: false, low: true });
  assert.deepEqual(levelOf('시장ㆍ군수는 도시ㆍ군계획조례로 정한다.'), { up: false, low: true });
});

// 초안 검사 — 옮겨 적다 남은 이름, 시행일 충돌, 겹친 조 제목, 없는 별표
const { checkEnactment, otherRegionNames } = await import('../src/enact/check.js');
const names = (text, org = '대전광역시') => otherRegionNames({ articles: [{ label: '제1조', text }] }, resolveHome(org)).map((x) => x.title.match(/\((.+)\)$/)[1]);
const check = async (articles, extra = {}) => (await checkEnactment({ title: '대전광역시 시험 조례', articles: articles.map(([title, text], i) => ({ jo: i + 1, joSub: 0, title, text, basis: [] })), addenda: ['이 조례는 공포한 날부터 시행한다.'], ...extra }, { laws: [], similar: [], own: [], home: '대전광역시' }, { verifyCitations: false })).issues.map((x) => `${x.level} ${x.title}`);

test('다른 지자체의 단체장과 위원회 이름을 짚는다 — 우리 이름, 장터, 나란히 적은 것은 뺀다', () => {
  assert.deepEqual(names('청주시장은 정원을 가꾼다.'), ['청주시장']);
  assert.deepEqual(names('시장은 서울특별시 마을정원위원회를 둔다.'), ['서울특별시 마을정원위원회']);
  for (const t of ['대전시장은 정원을 가꾼다.', '전통시장은 문을 연다.', '도매시장이 쉬는 날에는 닫는다.', '대전광역시 마을정원위원회를 둔다.']) assert.deepEqual(names(t), [], t);
  assert.deepEqual(names('청주시장은 정원을 가꾼다.', '충청북도'), []);
  assert.deepEqual(names('음성군수는 정원을 가꾼다.', '충청북도 청주시'), ['음성군수']);
});

test('시행일이 서로 다르면 짚는다 — 단서의 조별 시행일은 아니다', async () => {
  const has = async (addenda) => (await check([['목적', '정원을 가꾼다.']], { addenda })).some((x) => /시행일이 서로 다릅니다/.test(x));
  assert.equal(await has(['이 조례는 공포한 날부터 시행한다.', '이 조례는 2099년 7월 1일부터 시행한다.']), true);
  assert.equal(await has(['이 조례는 공포한 날부터 시행한다. 다만, 제5조는 2099년 7월 1일부터 시행한다.']), false);
  assert.equal(await has(['이 조례는 2099. 7. 1.부터 시행한다.', '부칙 <제10호, 2020. 1. 1.>', '이 조례는 공포한 날부터 시행한다.']), false);
});

test('같은 조 제목과 파일에 없는 별표 — 장으로 나눈 안과 법의 별표는 뺀다', async () => {
  const two = [['구성', '정원을 가꾼다.'], ['구성', '수수료는 별표 2와 같다.']];
  const hit = async (re, a, extra) => (await check(a, extra)).filter((x) => re.test(x));
  assert.equal((await hit(/제목이 같은/, two)).length, 1);
  assert.equal((await hit(/제목이 같은/, two, { chapters: ['제1장 총칙', '제2장 위원회'] })).length, 0);
  const file = (labels) => ({ source: 'file', annexes: labels.map((label) => ({ label, text: '표' })) });
  assert.deepEqual(await hit(/없는 별표/, two, file(['별표 1'])), ['warn 올린 파일에 없는 별표를 가리킵니다(별표 2)']);
  assert.deepEqual(await hit(/없는 별표/, two, file([])), ['info 올린 파일에 없는 별표를 가리킵니다(별표 2)']);
  assert.deepEqual(await hit(/없는 별표/, two, file(['별표 1', '별표 2'])), []);
  assert.deepEqual(await hit(/없는 별표/, [['요금', '「주차장법 시행령」 별표 1에 따른다.']], file([])), []);
});

test('“전항”ㆍ“전조”가 가리킬 앞 항ㆍ조가 없으면 짚는다', async () => {
  const n = async (a) => (await check(a)).filter((x) => /가리킬 앞/.test(x)).length;
  assert.equal(await n([['기능', '① 전항에 따라 심의한다.\n② 회의를 연다.']]), 1);
  assert.equal(await n([['기능', '전항의 계획을 세운다.']]), 1);
  assert.equal(await n([['기능', '① 계획을 세운다.\n② 전항의 계획을 알린다.']]), 0);
  assert.equal(await n([['기능', '전조의 계획을 세운다.'], ['운영', '전조의 계획을 세운다.']]), 1);
  assert.equal(await n([['기능', '안전조치와 완전항해를 돕는다.']]), 0);
});

test('주요내용이 없는 조ㆍ항을 말하면 점검과 MCP 한글 작성 모두 짚는다', async () => {
  const a = [['목적', '정원을 가꾼다.'], ['지원', '① 비용을 지원한다.\n② 대상을 정한다.']];
  const say = async (p) => (await check(a, { mainPoints: [p] })).filter((x) => /의안 글을 고치세요/.test(x)).map((x) => x.split(' ')[0]);
  assert.deepEqual(await say('비용 지원(안 제9조)'), ['error']);
  assert.deepEqual(await say('비용 지원(안 제2조제5항)'), ['warn']);
  assert.deepEqual(await say('비용 지원(안 제2조제2항)'), []);
  assert.deepEqual(await say('「주차장법」 제12조제2항에 따른 구역 지정(안 제2조)'), []);
  const { enactDraftOf } = await import('../src/mcp/enact.js');
  const mcp = (p) => enactDraftOf({ name: '대전광역시 시험 조례', text: '제1조(목적) 정원을 가꾼다.\n제2조(지원) ① 비용을 지원한다.\n② 대상을 정한다.\n부칙\n이 조례는 공포한 날부터 시행한다.', main_points: [p] }).wrong.map((x) => x.at);
  assert.deepEqual(mcp('비용 지원(안 제9조)'), ['제9조']);
  assert.deepEqual(mcp('비용 지원(안 제2조제5항)'), ['제2조제5항']);
  assert.deepEqual(mcp('비용 지원(안 제2조)'), []);
});

test('영향 조회 — 법에 없는 항ㆍ호와 삭제된 항은 그렇다고 알린다', async () => {
  const { ordinanceImpact } = await import('../src/mcp/impact.js');
  const structure = { '12-0': { deleted: false, hangs: { 1: [], 2: ['1', '2'], 3: [] }, deletedParts: ['3-'], moks: {}, texts: {} } };
  const api = { hasKey: () => false, batchResult: () => null, findLaw: async () => ({ law: { name: '가상정원법', articles: [{ jo: 12, joSub: 0 }], structure } }),
    listOrgOrdinances: async () => [{ name: '바 조례', mst: '1' }], getOrdinance: async () => ({ name: '바 조례', kind: '조례', link: 'x', articles: [{ label: '제1조', title: '목적', text: '제1조(목적) 이 조례는 「가상정원법」 제12조에 따른다.' }] }) };
  const say = async (article) => (await ordinanceImpact({ law: '가상정원법', article, jurisdiction: '대전광역시' }, api)).알림;
  assert.match(await say('제12조제9항'), /제12조제9항이 없습니다\. 제12조는 제3항까지 있습니다/);
  assert.match(await say('제12조제2항제7호'), /제7호가 없습니다/);
  assert.match(await say('제12조제3항'), /제12조제3항은 삭제되었습니다/);
  assert.equal(await say('제12조제2항'), undefined);
});
