// 초안 점검이 인용 법령을 못 읽던 것 — 키 없는 저장본, 가운뎃점 차이, 바뀐 이름, “요령”(2026. 12. 26.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkEnactment, citedArticles, lawAbbrs } from '../src/enact/check.js';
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
