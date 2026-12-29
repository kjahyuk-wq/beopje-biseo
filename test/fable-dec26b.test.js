// 초안 점검이 인용 법령을 못 읽던 것 — 키 없는 저장본, 가운뎃점 차이, 바뀐 이름, “요령”(2026. 12. 26.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkEnactment, citedArticles, lawAbbrs } from '../src/enact/check.js';
import { closestLaw } from '../src/law/api.js';
import { selfCheck } from '../src/enact/selfcheck.js';
import { maskExternal, internalCites } from '../src/ordinance/xref.js';
import { numberGapsOf, docIndex } from '../src/checkup/selfref.js';
import { checkCitations } from '../src/ordinance/cite-check.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const offline = (code) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', `${code}; process.exit(0)`], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, LAW_OFFLINE: '1', LAW_OC: '' } }).trim().split('\n').at(-1));

test('키 없는 PC에서도 저장본에 있는 법령은 읽고, 앞부분만 같은 이름은 집지 않는다', () => {
  const names = ['민법', '지방공기업법 시행령', '아동·청소년의 성보호에 관한 법률', '장애인·노인·임산부 등의 편의 증진 보장에 관한 법률', '지방공기'];
  const got = offline(`const { getLaw } = await import('./src/law/api.js'); const out = []; for (const n of ${JSON.stringify(names)}) out.push(await getLaw(n).then((l) => l?.name ?? null, () => 'ERR')); console.log(JSON.stringify(out))`);
  assert.deepEqual(got, ['민법', '지방공기업법 시행령', '아동ㆍ청소년의 성보호에 관한 법률', '장애인ㆍ노인ㆍ임산부 등의 편의증진 보장에 관한 법률', 'ERR']); // 저장본만으로는 없는 법인지 알 수 없다 — 「지방공기업법」을 집지 않고 확인하지 못했다고 한다
});

test('가운뎃점ㆍ띄어쓰기만 다른 인용은 인용한 것으로 본다', async () => {
  const name = '아동ㆍ청소년의 성보호에 관한 법률';
  for (const t of ['「아동·청소년의 성보호에 관한 법률」 제56조', '「아동‧청소년의  성보호에 관한 법률」(이하 “법”이라 한다) 제56조', '「아동·청소년의 성보호에 관한 법률」(이하 “법”이라 한다)에 따른다. 법 제56조']) assert.deepEqual([...citedArticles(t, name, lawAbbrs(t))], ['제56조'], t);
  assert.equal(citedArticles('「청소년의 성보호에 관한 법률」 제56조', name, new Map()).size, 0);
  const said = async (text) => (await checkEnactment({ title: '대전광역시 시험 조례', articles: [{ jo: 1, joSub: 0, title: '목적', text, basis: [] }], addenda: ['이 조례는 공포한 날부터 시행한다.'] }, { laws: [{ name, provisions: [] }], similar: [], own: [], home: '대전광역시' }, { verifyCitations: false })).issues.some((x) => /조문에서 인용하지 않았습니다/.test(x.title));
  assert.equal(await said('「아동·청소년의 성보호에 관한 법률」 제56조에 따른다.'), false);
  assert.equal(await said('정원을 가꾼다.'), true);
});

test('이름이 바뀐 법과 약칭은 지금 이름을 알리고, “요령”은 행정규칙에서도 찾는다', async () => {
  const at = async (name, lookups) => (await checkCitations([{ label: '제1조', text: `「${name}」에 따른다.` }], { lookups: { getLaw: async () => null, findAdminRule: async () => null, ...lookups } })).map((x) => x.title);
  assert.match((await at('옛정원법', { findLaw: async () => ({ law: { name: '새정원법' }, renamedFrom: '옛정원법' }) }))[0], /이름이 바뀌었습니다 — 지금은 「새정원법」/);
  assert.match((await at('정원법', { findLaw: async () => ({ law: { name: '정원 진흥에 관한 법률' }, abbrev: '정원법' }) }))[0], /약칭입니다/);
  assert.match((await at('없는정원법', { findLaw: async () => null }))[0], /찾지 못했습니다/);
  assert.deepEqual(await at('정원 가꾸기 실시 요령', { findAdminRule: async () => ({ name: '정원 가꾸기 실시 요령' }) }), []);
});

test('자체점검 3번: 새 초안도 위원회 운영의 나머지를 위원장이 정하는 세칙은 참고, 구성째 넘기거나 시장에게 넘기면 확인', () => {
  const laws = [{ name: '정원진흥법', provisions: [{ label: '제5조', title: '정원위원회', text: '① 정원위원회의 구성 및 운영에 필요한 사항은 조례로 정한다.', delegation: ['정원위원회의 구성 및 운영에 필요한 사항은 조례로 정한다.'] }] }];
  const lv = (text) => selfCheck({ title: '대전광역시 정원 조례', articles: [
    { jo: 1, joSub: 0, title: '목적', text: '이 조례는 「정원진흥법」에서 위임된 사항을 규정함을 목적으로 한다.' },
    { jo: 2, joSub: 0, title: '정원위원회', text: `① 「정원진흥법」 제5조에 따라 정원위원회(이하 “위원회”라 한다)를 둔다.\n② ${text}` },
  ] }, { laws, similar: [], existing: null, home: '대전광역시' }).items.find((i) => i.no === '3').found.map((x) => x.lv);
  assert.deepEqual(lv('그 밖에 위원회의 구성 및 운영에 필요한 사항은 위원회의 의결을 거쳐 위원장이 정한다.'), [3]);
  assert.deepEqual(lv('위원회의 운영에 필요한 사항은 위원회의 의결을 거쳐 위원장이 정한다.'), [3]);
  assert.deepEqual(lv('위원회의 구성 및 운영에 필요한 사항은 위원장이 정한다.'), [2]);
  assert.deepEqual(lv('그 밖에 위원회의 운영과 위원의 수당에 필요한 사항은 위원장이 정한다.'), [2]);
  assert.deepEqual(lv('그 밖에 위원회의 구성 및 운영에 필요한 사항은 시장이 따로 정한다.'), [2]);
});

test('자체점검 3번: 이름만 적거나 정의에서 용어만 빌린 법과 낱말이 겹친 짝은 참고, 목적 조에 적은 법이면 확인', () => {
  const laws = [{ name: '나무세법', provisions: [{ label: '제7조', title: '지원', text: '① 지원 대상의 기준 및 방법은 조례로 정한다.', delegation: ['지원 대상의 기준 및 방법은 조례로 정한다.'] }] }];
  const lv = (purpose, second) => selfCheck({ title: '대전광역시 정원 조례', articles: [
    { jo: 1, joSub: 0, title: '목적', text: purpose }, second,
    { jo: 3, joSub: 0, title: '지원', text: '① 시장은 정원을 가꾸는 자에게 지원할 수 있다.\n② 지원 대상의 기준 및 방법은 시장이 따로 정한다.' },
  ] }, { laws, similar: [], existing: null, home: '대전광역시' }).items.find((i) => i.no === '3').found.map((x) => x.lv);
  const plain = '이 조례는 정원 가꾸기에 필요한 사항을 규정함을 목적으로 한다.';
  assert.deepEqual(lv(plain, { jo: 2, joSub: 0, title: '제외', text: '「나무세법」에 따라 세금을 줄여 준 자는 제외한다.' }), [3]);
  assert.deepEqual(lv(plain, { jo: 2, joSub: 0, title: '정의', text: '“나무”란 「나무세법」 제7조에 따른 나무를 말한다.' }), [3]);
  assert.deepEqual(lv('이 조례는 「나무세법」에서 위임된 사항을 규정함을 목적으로 한다.', { jo: 2, joSub: 0, title: '정의', text: '“나무”란 「나무세법」 제7조에 따른 나무를 말한다.' }), [2]);
  assert.deepEqual(lv(plain, { jo: 2, joSub: 0, title: '책무', text: '시장은 정원을 돌본다.' }), [2], '법을 아예 인용하지 않은 안은 그대로 짚는다');
});

test('자체점검 4번: 이미 인용으로 쓴 정의와 흔한 문장은 참고, 뜻풀이를 옮겨 적은 정의는 확인', () => {
  const cite = '1. “건축물”이란 「건축법」 제2조제1항제2호에 따른 건축물을 말한다.';
  const copy = '2. “정원”이란 식물과 토석과 시설물을 전시하고 배치하여 가꾸는 공간을 말한다.';
  const common = '다만, 다음 각 호의 어느 하나에 해당하는 경우에는 그러하지 아니하다.';
  const laws = [{ name: '정원진흥법', provisions: [{ label: '제2조', title: '정의', text: `${cite}\n${copy}\n${common}`, delegation: [] }] }];
  const found = (text) => selfCheck({ title: '대전광역시 정원 조례', articles: [{ jo: 1, joSub: 0, title: '목적', text: '정원을 가꾼다.' }, { jo: 2, joSub: 0, title: '정의', text }] }, { laws, similar: [], existing: null, home: '대전광역시' }).items.find((i) => i.no === '4').found.map((x) => x.lv);
  assert.deepEqual(found(cite), [3]);
  assert.deepEqual(found(copy), [2]);
  assert.deepEqual(found(common), [3]);
});

test('정의 다름: 약칭으로 인용한 정의는 짚지 않고, 근거 법이 아닌 법과 다르면 알림, 근거 법과 다르면 확인', async () => {
  const prov = (text) => [{ label: '제2조', title: '정의', role: 'definition', text, delegation: [] }];
  const levels = async ({ purpose, def, law = '정원진흥법', lawText, title = '대전광역시 나무 조례', more = '' }) => (await checkEnactment({ title, articles: [
    { jo: 1, joSub: 0, title: '목적', text: purpose, basis: [] }, { jo: 2, joSub: 0, title: '정의', text: def, basis: [] }, { jo: 3, joSub: 0, title: '지원', text: `시장은 정원을 돌본다. ${more}`, basis: [] },
  ], addenda: ['이 조례는 공포한 날부터 시행한다.'] }, { laws: [{ name: law, provisions: prov(lawText) }], similar: [], own: [], home: '대전광역시' }, { verifyCitations: false })).issues.filter((x) => /정의가/.test(x.title)).map((x) => x.level);
  const root = '이 조례는 「정원진흥법」(이하 “법”이라 한다)에서 위임된 사항을 규정함을 목적으로 한다.';
  const kid = '1. “영유아”란 7세 이하의 취학 전 아동을 말한다.';
  const mine = '1. “영유아”란 도에 사는 6세 미만인 사람과 그 형제를 말한다.';
  assert.deepEqual(await levels({ purpose: root, def: mine, lawText: kid }), ['warn']);
  assert.deepEqual(await levels({ purpose: root, def: '1. “영유아”란 법 제2조제1호의 사람을 말한다.', lawText: kid }), []);
  assert.deepEqual(await levels({ purpose: root, def: '1. “영유아”란 「정원진흥법 시행령」에서 정하는 사람을 말한다.', lawText: kid }), []);
  assert.deepEqual(await levels({ purpose: '나무를 가꾼다.', def: mine, lawText: kid, more: '「정원진흥법」 제9조에 따른 자는 제외한다.' }), ['info']);
  assert.deepEqual(await levels({ purpose: '정원을 가꾼다.', def: mine, lawText: kid, title: '대전광역시 정원 조례', law: '정원가꾸기 지원법' }), ['warn'], '법을 아예 인용하지 않은 안은 그대로 짚는다');
  assert.deepEqual(await levels({ purpose: root, def: '1. “모자가족”이란 모가 세대주(사실상 부양하는 사람을 포함한다)인 가족을 말한다.', lawText: '1. “모자가족”이란 모가 세대주{세대주가 아니더라도 세대원을 사실상 부양하는 자(양육하는 자)를 포함한다}인 가족을 말한다.' }), []);
});

test('없는 법 이름은 가장 닮은 현행 법을 알리고, 닮은 것이 없거나 못 찾으면 예전처럼', async () => {
  const names = ['축산물 위생관리법', '공공기관의 운영에 관한 법률', '대중교통의 육성 및 이용촉진에 관한 법률', '대중교통의 육성 및 이용촉진에 관한 법률 시행령', '식품위생법', '지방회계법', '사회복지사 등의 처우 및 지위 향상을 위한 법률'];
  assert.equal(closestLaw('축산물 위관리생법', names), '축산물 위생관리법');
  assert.equal(closestLaw('공공기관 운영에 관한 법률', names), '공공기관의 운영에 관한 법률');
  assert.equal(closestLaw('대중교통 육성 및 이용촉진에 관한 법률 시행령', names), '대중교통의 육성 및 이용촉진에 관한 법률 시행령');
  assert.equal(closestLaw('사회복지사 등 처우 및 지위향상을 위한 법률', names), '사회복지사 등의 처우 및 지위 향상을 위한 법률');
  assert.equal(closestLaw('예산회계법', names), null);
  assert.equal(closestLaw('토지구획정리사업법', names), null);
  const title = async (similarLaw) => (await checkCitations([{ label: '제1조', text: '「축산물 위관리생법」에 따른다.' }], { lookups: { getLaw: async () => null, similarLaw } }))[0].title;
  assert.equal(await title(async () => '축산물 위생관리법'), '인용한 「축산물 위관리생법」을 찾지 못했습니다 — 「축산물 위생관리법」인지 확인');
  assert.equal(await title(async () => { throw new Error('저장본'); }), '인용한 「축산물 위관리생법」을 찾지 못했습니다 — 법령명 확인');
});

test('숫자 사이 마침표로 적은 법 이름도 인용한 것으로 본다', () => {
  assert.deepEqual([...citedArticles('「5.18민주유공자예우 및 단체설립에 관한 법률」 제4조', '5ㆍ18민주유공자예우 및 단체설립에 관한 법률', new Map())], ['제4조']);
});

test('가운뎃점을 다른 글자(‧)로 적은 옛 법 이름도 이름이 바뀐 법으로 알린다', () => {
  const got = offline(`const { findLaw } = await import('./src/law/api.js'); const r = await findLaw('신에너지 및 재생에너지 개발‧이용‧보급 촉진법'); console.log(JSON.stringify([r?.law?.name, !!r?.renamedFrom]))`);
  assert.deepEqual(got, ['재생에너지 개발ㆍ이용ㆍ보급 촉진법', true]);
});

test('자체점검 5번: 혜택 대상의 거주 요건은 참고, 허가에 붙인 거주 요건은 확인', () => {
  const laws = [{ name: '정원진흥법', provisions: [{ label: '제5조', title: '허가', text: '① 정원 허가의 기준은 조례로 정한다.', delegation: ['정원 허가의 기준은 조례로 정한다.'] }] }];
  const lv = (title, text) => selfCheck({ title: '대전광역시 정원 조례', articles: [{ jo: 1, joSub: 0, title: '목적', text: '이 조례는 「정원진흥법」에서 위임된 사항을 규정함을 목적으로 한다.' }, { jo: 2, joSub: 0, title, text }] }, { laws, similar: [], existing: null, home: '대전광역시' }).items.find((i) => i.no === '5').found.map((x) => x.lv);
  assert.deepEqual(lv('장려금의 지급', '시장은 대전광역시에 2년 이상 주민등록을 두고 거주하는 사람에게 장려금을 지급할 수 있다.'), [3]);
  assert.deepEqual(lv('정원 허가', '「정원진흥법」 제5조에 따른 정원 허가를 받으려는 사람은 대전광역시에 2년 이상 주민등록을 두고 거주하여야 한다.'), [2]);
  assert.deepEqual(lv('허가와 지원', '시장은 정원 허가를 받으려는 사람이 대전광역시에 2년 이상 거주한 경우에만 허가하고 지원한다.'), [2]);
});

test('자체점검 6번: 법정 계획에 포함하여 세우는 다른 계획은 참고, 법정 계획을 임의로 쓰면 확인', () => {
  const laws = [{ name: '정원진흥법', provisions: [{ label: '제8조', title: '시행계획', text: '① 시ㆍ도지사는 매년 정원정책시행계획을 수립ㆍ시행하여야 한다.', delegation: [] }] }];
  const lv = (text) => selfCheck({ title: '대전광역시 정원 조례', articles: [{ jo: 1, joSub: 0, title: '목적', text: '정원을 가꾼다.' }, { jo: 2, joSub: 0, title: '계획', text }] }, { laws, similar: [], existing: null, home: '대전광역시' }).items.find((i) => i.no === '6').found.map((x) => x.lv);
  assert.deepEqual(lv('지원계획은 「정원진흥법」 제8조에 따른 정원정책시행계획에 포함하여 수립할 수 있다.'), [3]);
  assert.deepEqual(lv('시장은 「정원진흥법」 제8조에 따른 정원정책시행계획에 포함하여 나무 심기 계획을 수립할 수 있다.'), [3]);
  assert.deepEqual(lv('시장은 「정원진흥법」 제8조에 따라 정원정책시행계획을 수립ㆍ시행할 수 있다.'), [2]);
});

test('지운 항ㆍ호를 가리키면 짚고, 범위에 든 것과 다른 법령의 항은 짚지 않는다', async () => {
  const said = async (cite, purpose = '정원을 가꾼다.') => (await checkEnactment({ title: '대전광역시 정원 조례', articles: [
    { jo: 1, joSub: 0, title: '목적', text: purpose, basis: [] },
    { jo: 2, joSub: 0, title: '지원', text: `① 시장은 다음 각 호의 사업을 지원할 수 있다.\n1. 나무 심기\n2. 삭제\n3. 꽃 심기\n② 삭제 <2024. 1. 1.>\n③ ${cite}`, basis: [] },
    { jo: 3, joSub: 0, title: '평가', text: /^제2조/.test(cite) ? cite : '시장은 사업을 평가한다.', basis: [] },
  ], addenda: ['이 조례는 공포한 날부터 시행한다.'] }, { laws: [], similar: [], own: [], home: '대전광역시' }, { verifyCitations: false })).issues.filter((x) => /삭제한/.test(x.title)).map((x) => x.title);
  assert.deepEqual(await said('제2항에 따른 지원은 매년 한다.'), ['삭제한 항(제2조제2항)을 가리킵니다']);
  assert.deepEqual(await said('시장은 제1항제2호에 따른 사업을 평가한다.'), ['삭제한 호(제2조제1항제2호)를 가리킵니다']);
  assert.ok((await said('제2조제2항에 따른 지원은 매년 한다.')).length >= 1);
  assert.deepEqual(await said('시장은 제1항제3호에 따른 사업을 평가한다.'), []);
  assert.deepEqual(await said('제1항부터 제2항까지에서 정한 것 외에는 시장이 정한다.'), []);
  assert.deepEqual(await said('「정원진흥법」 제5조제2항에 따른 지원은 매년 한다.'), []);
  assert.deepEqual(await said('지원 신청은 별지 제2호서식 및 제2호의2서식에 따른다.'), []);
});

test('별표 안의 조(“별표 1 제2조제5호”)는 이 조례의 조로 읽지 않고, “별표 1 및 제3조”의 제3조는 읽는다', async () => {
  const cites = (t) => internalCites(maskExternal(t, /(?!)/), { jo: 7, joSub: 0, hang: 0, ho: 0, hoSub: 0, mok: 0 }).map((c) => c.text);
  assert.deepEqual(cites('수수료는 별표 1 제2조제5호에 따른다.'), []);
  assert.deepEqual(cites('별표 제3조 및 제4조에 따른다.'), []);
  assert.deepEqual(cites('제2조 및 별표 1의 제3조에 따른다.'), ['제2조']);
  assert.deepEqual(cites('별표 1 및 제3조에 따른다.'), ['제3조']);
  const said = async (text) => (await checkEnactment({ title: '대전광역시 정원 조례', articles: [{ jo: 1, joSub: 0, title: '목적', text: '정원을 가꾼다.', basis: [] }, { jo: 2, joSub: 0, title: '수수료', text, basis: [] }], addenda: ['이 조례는 공포한 날부터 시행한다.'] }, { laws: [], similar: [], own: [], home: '대전광역시' }, { verifyCitations: false })).issues.filter((x) => /가리킵니다/.test(x.title)).length;
  assert.equal(await said('수수료는 별표 1 제25조제5호에 따른다.'), 0);
  assert.equal(await said('수수료는 별표 1 및 제25조에 따른다.'), 1);
});

test('①을 빠뜨린 조는 ①이 빠졌다고 하고 있는 제2항을 없다고 하지 않는다 / 같은 지적은 한 번만', async () => {
  const run = async (text) => (await checkEnactment({ title: '대전광역시 정원 조례', articles: [{ jo: 1, joSub: 0, title: '목적', text: '정원을 가꾼다.', basis: [] }, { jo: 2, joSub: 0, title: '조회', text, basis: [] }], addenda: ['이 조례는 공포한 날부터 시행한다.'] }, { laws: [], similar: [], own: [], home: '대전광역시' }, { verifyCitations: false })).issues;
  const a = await run('시장은 자료를 조회한다.\n② 시장은 자료를 받는다.\n③ 제2항에 따른 자료는 보관한다.');
  assert.match(a.find((x) => /항 번호가/.test(x.title)).detail, /^①이 빠짐/);
  assert.equal(a.filter((x) => /없는 제2항/.test(x.title)).length, 0);
  const b = await run('시장은 제5항에 따라 조회하고 제5항에 따라 보관한다.');
  assert.equal(b.filter((x) => /없는 제5항/.test(x.title)).length, 1);
});

test('건강검진: 항 번호가 빠지거나 두 번 나온 조를 확인할 것으로 알린다', () => {
  const of = (...texts) => { const o = { name: '대전광역시 정원 조례', articles: texts.map((t, i) => ({ label: `제${i + 1}조`, title: '관리', text: `제${i + 1}조(관리) ${t}` })) }; return numberGapsOf(o, docIndex(o)).map((x) => `${x.where} ${x.verdict} ${x.reason}`); };
  assert.deepEqual(of('① 시장은 가꾼다.③ 시장은 돌본다.'), ['제1조 check ② 번호가 없습니다']);
  assert.deepEqual(of('시장은 가꾼다.② 시장은 돌본다.'), ['제1조 check ① 번호가 없습니다']);
  assert.deepEqual(of('① 시장은 가꾼다.② 시장은 돌본다.② 시장은 살핀다.'), ['제1조 check ② 번호가 두 번 나옵니다']);
  assert.deepEqual(of('① 시장은 가꾼다.② 삭제 ② 시장은 돌본다.'), ['제1조 check ② 번호가 두 번 나옵니다']);
  assert.deepEqual(of('① 시장은 가꾼다.② 시장은 돌본다.', '시장은 가꾼다.② 삭제 ③ 삭제', '① 시장은 가꾼다.② ③ 시장은 돌본다.', '시장은 가꾼다.②', '시장은 가꾼다.'), []);
  assert.deepEqual(of('① 시장은 가꾼다.② 이 경우 “② 구청장은 돌본다.”로 본다.'), []);
  assert.deepEqual(of('① 시장은 가꾼다.② 시장은 돌본다.제2조(회의) ① 시장은 연다.'), []);
});

test('건강검진: 호 번호가 빠지거나 두 번 나온 조도 알리고, 숫자로 시작하는 호와 가지번호는 짚지 않는다', () => {
  const of = (t) => { const o = { name: '대전광역시 정원 조례', articles: [{ label: '제1조', title: '사업', text: `제1조(사업) ${t}` }] }; return numberGapsOf(o, docIndex(o)).map((x) => x.reason); };
  assert.deepEqual(of('사업은 다음 각 호와 같다.1. 나무 심기2. 꽃 심기2. 길 닦기3. 그 밖의 사업'), ['“2.” 호 번호가 두 번 나옵니다']);
  assert.deepEqual(of('사업은 다음 각 호와 같다.1. 나무 심기3. 그 밖의 사업'), ['“2.” 호 번호가 없습니다']);
  assert.deepEqual(of('사업은 다음 각 호와 같다.1. 나무 심기2. 10억원 이상의 사업2의2. 꽃 심기3. 삭제 <2024. 2. 3.>4. 그 밖의 사업'), []);
  assert.deepEqual(of('① 다음 각 호와 같다.1. 나무2. 꽃② 다음 각 호와 같다.1. 풀2. 돌'), []);
});

test('조례 고치기: 같은 번호가 두 번 적힌 호ㆍ항을 고치거나 지우면 둘 다 바뀐다고 알린다', async () => {
  const { AMEND_TOOLS } = await import('../src/mcp/amend.js');
  const ordinance_text = '제1조(목적) 이 조례는 정원 관리에 필요한 사항을 규정함을 목적으로 한다.\n제2조(계획) ① 시장은 다음 각 호의 계획을 세운다.\n1. 추진 방향\n2. 나무 심기\n2. 꽃 심기\n3. 재원\n② 시장은 계획을 알린다.';
  const said = async (e) => ((await AMEND_TOOLS.find((t) => t.name === 'make_amendment_text').run({ jurisdiction: '대전광역시', ordinance: '대전광역시 정원 조례', ordinance_text, edits: [e] })).검토할_것 ?? []).filter((x) => /두 번 적혀/.test(x));
  assert.match((await said({ target: '제2조제1항제2호', type: 'delete' }))[0], /제2조제1항제2호가 두 번.*“2\. 꽃 심기”.*둘 다 삭제/);
  assert.equal((await said({ target: '제2조제1항제2호', type: 'replace', find: '꽃', replace: '풀' })).length, 1);
  assert.deepEqual(await said({ target: '제2조제1항제3호', type: 'delete' }), []);
  assert.deepEqual(await said({ target: '제2조제1항', type: 'rewrite', text: '시장은 다음 각 호의 계획을 세운다.\n1. 추진 방향\n2. 나무 심기\n3. 꽃 심기\n4. 재원' }), []);
});

test('신구조문대비표: 같은 번호가 두 번 적힌 호는 현행 칸에 두 줄로 나눠 싣는다', async () => {
  const { AMEND_TOOLS } = await import('../src/mcp/amend.js');
  const ordinance_text = '제1조(목적) 이 조례는 정원 관리에 필요한 사항을 규정함을 목적으로 한다.\n제2조(계획) ① 시장은 다음 각 호의 계획을 세운다.\n1. 추진 방향\n2. 나무 심기\n2. 꽃 심기\n② 시장은 계획을 알린다.';
  const rowOf = async (e) => { const r = await AMEND_TOOLS.find((t) => t.name === 'make_amendment_text').run({ jurisdiction: '대전광역시', ordinance: '대전광역시 정원 조례', ordinance_text, edits: [e] }); assert.match(r.자체_대조, /1\/1 일치$/); const x = r.신구조문대비표.find((y) => /꽃 심기/.test(y.현행)); return [x.현행, x.개정안].map((y) => y.split('\n').map((z) => z.trim())); };
  const old = ['2. 나무 심기', '2. 꽃 심기'];
  assert.deepEqual(await rowOf({ target: '제2조제1항제2호', type: 'delete' }), [old, ['<삭  제>']]);
  assert.deepEqual(await rowOf({ target: '제2조제1항제2호', type: 'replace', find: '꽃', replace: '풀' }), [old, ['2. 나무 심기', '2. 풀 심기']]);
  assert.deepEqual(await rowOf({ target: '제2조제1항', type: 'rewrite', text: '시장은 다음 각 호의 계획을 세운다.\n1. 추진 방향\n2. 나무 심기\n3. 꽃 심기' }), [old, ['2. 나무 심기']]);
});

test('위임 공백: “○○전담공무원 … 그 임용 등은 조례로”는 조 제목이 아니라 그 공무원 이름으로 찾는다 (아동복지법 제22조⑤)', async () => {
  const { topicTerms } = await import('../src/checkup/index.js');
  const s = '⑤ 아동학대전담공무원은 「사회복지사업법」 제11조에 따른 사회복지사의 자격을 가진 사람으로 하고 그 임용 등에 필요한 사항은 해당 시ㆍ도 또는 시ㆍ군ㆍ구의 조례로 정한다.';
  assert.deepEqual(topicTerms('아동학대의 예방과 방지 의무', s), ['아동학대전담공무원']);
  assert.ok(!topicTerms('아동복지전담공무원 등', '② 전담공무원은 … 그 임용 등에 필요한 사항은 해당 시ㆍ도의 조례로 정한다.').includes('전담공무원'));
  assert.ok(topicTerms('아동학대의 예방과 방지 의무', '이 경우 아동학대사례판단위원회의 구성에 필요한 사항은 조례로 정한다.').includes('아동학대사례판단위원회'));
});

test('위임 공백: 제목 낱말만 겹치는 임의 제도는 맡긴 제도의 이름으로 본다 (옥외광고물법 제10조⑪, 주차장법 제19조⑯)', async () => {
  const { mayObject } = await import('../src/checkup/index.js');
  const { resolveHome } = await import('../src/home.js');
  const dj = resolveHome('대전광역시'), gu = resolveHome('대전광역시 서구');
  const ad = { title: '위반 등에 대한 조치', text: '⑩ 시장등은 전화를 발신하여 그 위반 사실을 자동으로 알리는 시스템(이하 "자동경고발신시스템"이라 한다)을 구축ㆍ운영할 수 있다. ⑪ 제10항에 따른 자동경고발신시스템의 구축ㆍ운영에 필요한 사항은 시ㆍ도 조례로 정한다.' };
  const s = '⑪ 제10항에 따른 자동경고발신시스템의 구축ㆍ운영에 필요한 사항은 시ㆍ도 조례로 정한다.';
  assert.equal(mayObject(ad, s, dj), '자동경고발신시스템');
  assert.equal(mayObject({ ...ad, title: '자동경고발신시스템' }, s, dj), null);
  assert.equal(mayObject({ ...ad, text: ad.text.replace('운영할 수 있다', '운영하여야 한다') }, s, dj), null);
  const park = { title: '부설주차장의 설치ㆍ지정', text: '⑬ 시장ㆍ군수 또는 구청장은 주차난을 해소하기 위하여 부설주차장을 일반이 이용할 수 있는 개방주차장(이하 "개방주차장"이라 한다)으로 지정할 수 있다.' };
  const p = '⑯ 개방주차장의 지정에 필요한 절차, 개방시간 등에 관하여 필요한 사항은 해당 지방자치단체의 조례로 정한다.';
  assert.equal(mayObject(park, p, dj), null);
  assert.equal(mayObject(park, p, gu), '개방주차장');
});

test('옛 국가기관 지방조직 이름: 지방경찰청ㆍ지방노동청ㆍ출입국관리사무소를 지역 이름이 붙어도 찾는다', async () => {
  const { termRefsOf } = await import('../src/checkup/terms.js');
  const refs = (text) => termRefsOf({ name: '시험 조례', articles: [{ label: '제3조', title: '구성', text }] });
  const police = refs('제3조(구성) 관할 지방경찰청장과 협의하여야 한다.');
  assert.deepEqual(police.map((x) => [x.cite, x.target, x.verdict]), [['지방경찰청', '시ㆍ도경찰청', 'sure']]);
  assert.equal(refs('제3조(구성) 1. 대전지방경찰청장').length, 1);
  assert.equal(refs('제3조(구성) 지방환경청 및 지방노동청의 담당공무원')[0].verdict, 'sure');
  assert.equal(refs('제3조(구성) 경찰청 및 출입국관리사무소 등')[0].verdict, 'check');
  for (const t of ['시ㆍ도경찰청장', '대전광역시경찰청장', '지방해양경찰청장', '지방고용노동청장', '지방고용노동관서', '출입국ㆍ외국인사무소', '「출입국관리법」 제31조']) assert.equal(refs(`제3조(구성) ${t}과 협의한다.`).length, 0, t);
});

test('이름이 바뀐 공공기관: 옛 이름은 틀림으로, 지금 이름과 법 이름은 조용히', async () => {
  const { termRefsOf } = await import('../src/checkup/terms.js');
  const refs = (text) => termRefsOf({ name: '시험 조례', articles: [{ label: '제3조', title: '위탁', text }] });
  for (const [old, now] of [['에너지관리공단', '한국에너지공단'], ['중소기업진흥공단', '중소벤처기업진흥공단'], ['축산물안전관리인증원', '한국식품안전관리인증원'], ['한국시설안전공단', '국토안전관리원'], ['한국감정원', '한국부동산원'], ['교통안전공단', '한국교통안전공단'], ['한국정보화진흥원', '한국지능정보사회진흥원'], ['농수산물유통공사', '한국농수산식품유통공사'], ['한국토지공사', '한국토지주택공사'], ['대한지적공사', '한국국토정보공사'], ['한국환경자원공사', '한국환경공단']]) {
    assert.deepEqual(refs(`제3조(위탁) ${old}에 위탁할 수 있다.`).map((x) => [x.cite, x.target, x.verdict]), [[old, now, 'sure']], old);
    assert.equal(refs(`제3조(위탁) ${now}에 위탁할 수 있다.`).length, 0, now);
  }
  assert.equal(refs('제3조(위탁) 환경관리공단에 위탁한다.')[0].verdict, 'check');
  assert.equal(refs('제3조(위탁) 「한국감정원법」에 따른다. 건강가정지원센터에 위탁한다.').length, 0);
});

test('권리·의무: “조례로 …을 정할 수 있다”처럼 사이에 말이 낀 위임도 읽고, 꾸미는 꼴은 읽지 않는다', async () => {
  const { delegationSourcesOf } = await import('../src/checkup/rights.js');
  const n = (text) => delegationSourcesOf({ name: '시험법', articles: [{ label: '제8조', title: '구역', text }] }).lines.length;
  assert.equal(n('① 지방자치단체는 필요한 경우 조례로 다수인이 모이는 일정한 장소를 금주구역으로 지정할 수 있다.'), 1);
  assert.equal(n('② 시ㆍ도는 조례로 제1항의 기준보다 강화된 기준을 정할 수 있다.'), 1);
  assert.equal(n('6. 공중의 안전을 도모하기 위하여 시ㆍ도 조례로 광고물의 표시방법 및 표시 위치 등을 정하는 광고물'), 0);
  assert.equal(n('② “대통령령”은 “조례”로 본다.'), 0);
});

test('권리·의무: 호로 나뉜 조항은 첫머리가 적은 조문이 조례에 맡긴 것이면 그 조문을 근거로 든다', async () => {
  const { stemGround } = await import('../src/checkup/rights.js');
  const all = '제1조(목적) 이 조례는 「광고법」(이하 “법”이라 한다) 및 같은 법 시행령(이하 “영”이라 한다)에서 위임된 사항을 정한다.';
  const arts = [{ law: '광고법 시행령', label: '제20조', text: '① 입간판은 부지 안에 둔다.\n② 그 밖의 광고물의 배부방법은 시ㆍ도 조례로 정한다.' }];
  const at = (stem, where = '제15조제1호') => stemGround(where, `제15조(전단) ${stem} 1. 공중에 뿌려서는 아니 된다.2. 크기는 0.3미터 이내여야 한다.`, { laws: ['광고법', '광고법 시행령'], all, lawArts: (l) => (l === '광고법 시행령' ? arts : []) });
  const hit = at('영 제20조제2항에 따른 전단은 다음 각 호의 기준에 따라 표시하여야 한다.');
  assert.deepEqual([hit.law, hit.label, hit.hang], ['광고법 시행령', '제20조', 2]);
  assert.equal(at('영 제20조제1항에 따른 입간판은 다음 각 호의 기준에 따른다.'), null, '맡기지 않은 항');
  assert.equal(at('영 제20조에 따른 전단은 다음 각 호의 기준에 따른다.'), null, '항이 여럿인데 적지 않음');
  assert.equal(at('전단은 다음 각 호의 기준에 따른다.'), null, '근거를 적지 않음');
  assert.equal(at('영 제20조제2항에 따른 전단은 다음 각 호의 기준에 따른다.', '제15조제2항'), null, '호가 아님');
});

test('권리·의무: 조례가 직접 적은 근거를 낱말로 고른 조문보다 먼저 보인다', async () => {
  const { ownGround, otherTarget } = await import('../src/checkup/rights.js');
  assert.equal(otherTarget('자동차정비업의 등록기준', '건설기계정비업의 등록기준'), true);
  assert.equal(otherTarget('자동차정비업의 등록기준', '정비업의 등록기준'), false, '한쪽이 다른 쪽을 담음');
  assert.equal(otherTarget('자전거 주차장의 운영', '자전거 주차장의 관리'), false, '뒷말이 다름');
  const all = '제1조(목적) 이 조례는 「광고법」(이하 “법”이라 한다)과 같은 법 시행령(이하 “영”이라 한다)에 따른다.';
  const arts = { '광고법 시행령': [{ law: '광고법 시행령', label: '제20조', text: '① 입간판은 부지 안에 둔다.\n② 그 밖의 표시방법은 시ㆍ도 조례로 정한다.' }],
    자동차관리법: [{ law: '자동차관리법', label: '제53조', text: '① 등록하여야 한다.\n③ 등록의 기준은 시ㆍ도의 조례로 정한다.' }] };
  const opt = { laws: Object.keys(arts), all, lawArts: (l) => arts[l] ?? [] };
  const found = { kind: 'deleg', law: '다른 법', label: '제61조', title: '건설기계정비업의 등록기준', line: '조례로 정한다' };
  const at = (x) => { const g = ownGround(found, { ...opt, ...x }); return `${g.law} ${g.label} ${g.hang ?? ''}`.trim(); };
  assert.equal(at({ title: '벽면 간판의 표시방법', artText: '제8조(벽면 간판의 표시방법)① 영 제20조제2항에 따라 간판은 다음 각 호와 같다. 1. 하나만 단다.' }), '광고법 시행령 제20조 2');
  assert.equal(at({ title: '현수막의 표시방법', artText: '제12조(현수막의 표시방법)① 영 제20조에 따른 현수막은 다음 각 호와 같다. 1. 하나만 단다.' }), '광고법 시행령 제20조 2', '맡긴 항이 하나뿐');
  const purpose = '제1조(목적) 이 조례는 「자동차관리법」 제53조제3항에 따라 등록기준을 정한다.';
  assert.equal(at({ title: '자동차정비업의 등록기준', artText: '제3조(자동차정비업의 등록기준)① 기준은 다음과 같다.', purpose }), '자동차관리법 제53조 3');
  assert.equal(at({ title: '건설기계정비업의 등록기준', artText: '제4조① 기준은 다음과 같다.', purpose }), '다른 법 제61조', '대상이 같으면 그대로');
  assert.equal(ownGround(null, opt), null, '근거가 없던 항목은 그대로 둔다');
  const same = { ...found, law: '광고법 시행령', label: '제20조', hang: 2 };
  assert.equal(ownGround(same, { ...opt, artText: '제8조① 영 제20조제2항에 따라 간판은 다음과 같다.' }), same, '조문이 같으면 원래 문구를 둔다');
});

test('권리·의무: 인용한 법령을 모두 보고 조 제목에 맞는 위임 줄을 고른다', async () => {
  const { delegationGround, delegationSourcesOf } = await import('../src/checkup/rights.js');
  const laws = {
    '의용소방대 설치 및 운영에 관한 법률': [{ label: '제17조', title: '재해보상 등', text: '① 시ㆍ도지사는 의용소방대원이 부상을 입은 때에는 시ㆍ도의 조례로 정하는 바에 따라 보상금을 지급하여야 한다.' }],
    '의용소방대 설치 및 운영에 관한 법률 시행규칙': [
      { label: '제16조', title: '전담의용소방대의 운영', text: '② 제1항에서 규정한 사항 외에 전담의용소방대의 운영에 관하여 필요한 세부적인 사항은 시ㆍ도의 조례로 정한다.' },
      { label: '제18조', title: '전담의용소방대의 금지', text: '① 전담의용소방대는 시ㆍ도의 조례로 정하는 기준을 초과하여 수당을 받아서는 아니 된다.' }],
  };
  const src = new Map(Object.entries(laws).map(([name, articles]) => [name, delegationSourcesOf({ name, articles })]));
  const g = delegationGround({ title: '전담의용소방대', sentence: '전담의용소방대원은 출동대기 근무를 한 경우 대기 근무일지를 작성하여야 한다' },
    { ordName: '충청북도 의용소방대 설치 및 운영 조례', laws: [...src.keys()], sources: (n) => src.get(n), rank: () => 0 });
  assert.deepEqual([g.law, g.label], ['의용소방대 설치 및 운영에 관한 법률 시행규칙', '제16조']);
});
