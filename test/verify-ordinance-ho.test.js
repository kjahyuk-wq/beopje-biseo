// 인용 확인: 실제 조례 1,936건을 넣어 찾은 틀린 판정(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyCitations, nearLoc } from '../src/mcp/verify.js';
import { parseArticle } from '../src/ordinance/structure.js';

const text = '제44조(포상금)①시장은 다음 각 호의 범위에서 포상금을 지급할 수 있다.1. 위반 신고 : 과태료의 100분의 102. 누수 신고 : 2만원②필요한 사항은 규칙으로 정한다.';
const lookups = {
  listOrgOrdinances: async () => [{ mst: '1', name: '대전광역시 시험 조례' }],
  getOrdinance: async () => ({ mst: '1', name: '대전광역시 시험 조례', articles: [{ jo: 44, joSub: 0, label: '제44조', title: '포상금', text }] }),
  findLaw: async () => null,
  findAdminRule: async (n) => (/훈령$/.test(n) ? { name: n, kind: '훈령' } : null),
};
const run = async (t) => (await verifyCitations(t, { keyless: false, lookups })).items.map((x) => [x.cited, x.status]);

test('숫자에 붙어 온 호 번호(“100분의 102. 누수 신고”)도 있는 호로 읽는다', async () => {
  assert.deepEqual(await run('「대전광역시 시험 조례」 제44조제1항제2호 및 같은 조례 제44조제1항제3호'), [['「대전광역시 시험 조례」 제44조제1항제2호', 'ok'], ['「대전광역시 시험 조례」 제44조제1항제3호', 'noLoc']]);
});

test('훈령은 대통령령이 아니라 행정규칙에서 찾는다', async () => {
  assert.deepEqual(await run('「지방자치단체 회계관리에 관한 훈령」에 따른다.'), [['「지방자치단체 회계관리에 관한 훈령」', 'ok']]);
});

test('글 자신의 조 머리와 괄호 설명은 인용한 법의 조 제목이 아니다', () => {
  assert.deepEqual(nearLoc('제2조(운영) 대학은 「교육기본법」 제2조에 따른다.', { jo: 2 }, '교육기본법').map((x) => x.title), [null]);
  assert.deepEqual(nearLoc('「가나법」 제2조(보육시설은 제외한다)에 따른다.', { jo: 2 }, '가나법').map((x) => x.title), [null]);
  assert.deepEqual(nearLoc('「가나법」 제2조(과태료)에 따른다.', { jo: 2 }, '가나법').map((x) => x.title), ['과태료']);
});

test('소수로 끝난 호 뒤의 호 번호 — “100분의 7.52. 법 …”', () => {
  const u = parseArticle({ jo: 2, joSub: 0, title: '부과율', text: '제2조(부과율) 다음과 같다. 1. 제1호의 사업 : 100분의 7.52. 법 제2호의 사업 : 100분의 5' }, { glued: true }).units;
  assert.deepEqual(u.filter((x) => x.level === 'ho').map((x) => x.text), ['제1호의 사업 : 100분의 7.5', '법 제2호의 사업 : 100분의 5']);
});
