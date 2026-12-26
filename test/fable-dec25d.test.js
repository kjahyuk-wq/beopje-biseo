// 2026. 12. 25. 제정안ㆍ초안 검사 점검에서 찾아 고친 결함 — 현행 조례 1,558건을 초안으로 넣어 잰 것
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkEnactment } from '../src/enact/check.js';
import { checkCitations } from '../src/ordinance/cite-check.js';
import { selfCheck } from '../src/enact/selfcheck.js';
import { buildNotice } from '../src/notice/index.js';
import { resolveHome } from '../src/home.js';

const run = async (texts, addenda = ['이 조례는 공포한 날부터 시행한다.']) => (await checkEnactment({ title: '대전광역시 시험 조례', articles: texts.map((text, i) => ({ jo: i + 1, joSub: 0, title: '가', text, basis: [] })), addenda }, { laws: [], similar: [], home: '대전광역시' }, { verifyCitations: false })).issues.map((x) => `${x.level} ${x.title}`);
const duty = async (t) => (await run([t])).some((x) => /주민 등에게 의무/.test(x));

test('교육청 조례 목록을 받지 못하면 없다고 하지 않고 확인하지 못했다고 한다', async () => {
  const lookups = { listOrgOrdinances: async (org) => (org === '대전광역시' ? [{ name: '대전광역시 공인 조례' }] : []) };
  const at = (t) => checkCitations([{ label: '제1조', text: t }], { home: resolveHome('대전광역시'), lookups });
  assert.deepEqual((await at('「대전광역시교육감 소속 지방공무원 정원 조례」에 따른다.')).map((x) => x.level), ['info']);
  assert.deepEqual((await at('「대전광역시 없는 조례」에 따른다.')).map((x) => x.level), ['error']);
});

test('의무 경고: 물건ㆍ행정청ㆍ뜻풀이에는 뜨지 않고, 주민 쪽 의무와 금지에는 뜬다', async () => {
  for (const t of ['공인은 항상 견고한 용기에 넣어 두어야 한다.', '가이드라인은 진흥계획을 반영하여야 한다.', '허가권자는 변경사항을 통보하여야 한다.', '협의회는 의결로 기피 여부를 결정하여야 한다.', '시장은 누구든지 공공데이터를 편리하게 이용할 수 있도록 노력하여야 한다.', '“차별금지”란 누구든지 차별을 해서는 안된다는 것을 말한다.', '시장은 고령자가 편리하게 이용할 수 있도록 하여야 한다.'])
    assert.equal(await duty(t), false, t);
  for (const t of ['보조금을 지원받은 자가 다음 각 목의 어느 하나에 해당하는 경우에는 즉시 반환하여야 한다.', '사용자는 권리를 타인에게 양도하거나 전대할 수 없다.', '채권자는 증명서를 제출하여야 한다.', '사업의 시행자 또는 인가ㆍ허가권자는 계획을 내야 한다.', '누구든지 쓰레기를 버려서는 아니 된다.'])
    assert.equal(await duty(t), true, t);
});

test('빠진 호ㆍ없는 호ㆍ조사ㆍ인원 한도ㆍ지난 시행일을 잡는다', async () => {
  const has = async (t, re, add) => assert.ok((await run([t], add)).some((x) => re.test(x)), t);
  const no = async (t, re, add) => assert.ok(!(await run([t], add)).some((x) => re.test(x)), t);
  await has('시장은 다음 각 호의 사항을 정한다.', /호가 없습니다/);
  await no('시장은 다음 각 호의 사항을 정한다.\n1. 가\n2. 나', /호가 없습니다/);
  await has('① 시장은 다음 각 호를 정한다.\n1. 가\n2. 나\n② 제1항제7호는 따로 정한다.', /제1항에 없는 제7호/);
  await no('① 시장은 다음 각 호를 정한다.\n1. 가\n2. 나\n② 제1항제2호는 따로 정한다.', /없는 제/);
  await has('시장은 위원회을 둔다.', /조사가 맞지/);
  await no('시장은 위원회를 두고, 위원장은 센터를 대표한다. 군수는 따른다.', /조사가 맞지/);
  await has('위원회는 10명 이상 5명 이내로 구성한다.', /한도가 위 한도보다/);
  await has('시장은 알린다.', /시행일이 이미 지났/, ['이 조례는 2025년 1월 1일에 시행한다.']);
});

test('인용한 적 없는 위임 조항과 낱말만 겹친 재위임은 참고로만', () => {
  const laws = [{ name: '고등교육법', provisions: [{ label: '제59조의3', text: '④ 위원회의 구성 및 운영에 필요한 사항은 조례로 정한다.', delegation: ['④ 위원회의 구성 및 운영에 필요한 사항은 조례로 정한다.'] }] }];
  const item = (basis) => selfCheck({ title: '대전광역시 도시숲 조례', articles: [
    { jo: 1, joSub: 0, title: '목적', text: '이 조례는 도시숲에 필요한 사항을 규정함을 목적으로 한다.' },
    { jo: 2, joSub: 0, title: '운영세칙', text: `${basis}위원회의 구성 및 운영에 필요한 사항은 규칙으로 정한다.` },
    { jo: 3, joSub: 0, title: '학교', text: '「고등교육법」 제2조에 따른 학교를 말한다.' }] }, { laws, home: '대전광역시' }).items.find((x) => String(x.no) === '3').found.map((f) => f.lv);
  assert.deepEqual(item(''), [3]);
  assert.deepEqual(item('「고등교육법」 제59조의3제4항에 따른 '), [2]);
});

test('공통 틀 입법예고도 공고일의 해와 달을 돌려준다', () => {
  const n = buildNotice({ lawName: '충청북도 시험 조례', billTitle: '충청북도 시험 조례안', mode: 'enact', org: '충청북도', reason: '가', mainPoints: ['나'], noticeDate: '2027-01-05' });
  assert.deepEqual([n.year, n.month], [2027, 1]);
});
