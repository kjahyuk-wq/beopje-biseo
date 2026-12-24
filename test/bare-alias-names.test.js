// 낫표 없이 적은 이름으로 정한 약칭 — 이름을 잘못 끊어 ‘없는 법령’으로 올리던 것(전국 재판정, 2026. 12. 24.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { citedLaws, findCitations, bareNameCandidates } from '../src/impact/citations.js';
import { resolveBareNames } from '../src/checkup/index.js';

const ord = (...ts) => ({ name: '시험 조례', articles: ts.map((t, i) => ({ label: `제${i + 1}조`, title: '시험', text: `제${i + 1}조(시험) ${t}` })) });
const key = (s) => s.replace(/[\s·ㆍ]/g, '');
const LAWS = ['공무원직장협의회의 설립ㆍ운영에 관한 법률', '국어기본법', '지방자치단체를 당사자로 하는 계약에 관한 법률', '지방자치단체를 당사자로 하는 계약에 관한 법률 시행령', '농업ㆍ농촌 및 식품산업 기본법', '폐기물처리시설 설치촉진 및 주변지역지원 등에 관한 법률', '정보공개법', '지방공기업법'];
const find = async (n) => { const hit = LAWS.find((x) => key(x) === key(n)); return hit ? { law: { name: hit }, renamedFrom: null } : null; };
const status = async (n) => ({ past: key(n) === '토지구획정리사업법' ? [{ name: n }] : [], upcoming: null });
/** 제2조가 인용한 이름 — 짐작한 이름을 찾지 못한 것으로 두고 바로 정한다 */
const resolved = async (def, use = '법 제3조제2항에 따른다.') => {
  const all = citedLaws(ord(def, use)).map((c) => ({ c })), laws = new Map();
  for (const x of all) if (!laws.has(x.c.name)) laws.set(x.c.name, await find(x.c.name));
  await resolveBareNames(all, laws, [], new Set(), { find, status });
  const x = all.find((y) => y.c.article.label === '제2조');
  return x && { name: x.c.display, law: laws.get(x.c.name)?.law?.name ?? null };
};

test('앞 글의 낱말을 붙여 가며 실제 법령 이름을 찾는다', async () => {
  for (const [def, want] of [
    ['이 조례는 공무원직장협의회의설립·운영에관한법률(이하 "법"이라 한다)에 따른다.', LAWS[0]],
    ['이 조례는 공무원직장협의회의 설립·운영에 관한법률(이하 "법"이라한다)에 따른다.', LAWS[0]],
    ['“국어”란 국어기본법(이하 “법”이라 한다)에 따른 것이다.', LAWS[1]],
    ['이 조례는 지방자치단체를 당사자로 하는 계약에 관한 법률(이하 “법”이라 한다)에 따른다.', LAWS[2]],
    ['1.“농업”이란 농업·농촌 및 식품산업 기본법(이하“법”이라 한다)에 따른다.', LAWS[4]],
    ['이 조례는 폐기물처리시설설치촉진 및 주변지역지원등에관한법률(이하 “법”이라 한다)에 따른다.', LAWS[5]],
    ['관리자가 지방공기업법」(이하 “법”이라 한다)에 따라 정한다.', LAWS[7]],
  ]) assert.equal((await resolved(def)).law, want, def);
  const d = await resolved('“하자”란 「지방자치단체를 당사자로 하는 계약에 관한 법률 시행령(이하 “영”이라 한다)에 따른다.', '영 제70조제2항에 따른다.');
  assert.equal(d.law, LAWS[3]);
});
test('폐지된 법은 지난 판의 이름으로, 끝내 모르면 짐작한 이름 그대로 둔다(지우지 않음)', async () => {
  assert.deepEqual(await resolved('이 조례는 토지구획정리사업법(이하 "법"이라 한다)에 따른다.'), { name: '토지구획정리사업법', law: null });
  assert.deepEqual(await resolved('이 조례는 공무원직장협의회설립·운영에관한법률(이하 "법"이라 한다)에 따른다.'), { name: '공무원직장협의회설립ㆍ운영에관한법률', law: null }); // “의”를 빠뜨린 이름 — 잘라 보이지 않는다
  assert.deepEqual(await resolved('이 조례는 아무도모르는법(이하 "법"이라 한다)에 따른다.'), { name: '아무도모르는법', law: null });
});
test('깨진 낫표(·도시개발법·), “이라고 한다”, 닫는 낫표 누락의 약칭과 “같은 법 시행령”', () => {
  for (const d of ['시행하기 위하여 ·도시개발법·(이하 “법”이라 한다) 제3조에 따른다.', '「도시개발법」(이하 “법”이라고 한다) 제3조에 따른다.', '「도시개발법(이하 “법”이라 한다) 제3조에 따른다.', '「도시개발법」(이하 “법”이라 한다 ) 제3조에 따른다.']) {
    const c = citedLaws(ord(d, '법 제7조 및 같은 법 시행령(이하“영”이라 한다) 제13조에 따라 연다.', '영 제14조에 따른다.'));
    assert.deepEqual(c.filter((x) => x.article.label === '제3조').map((x) => x.name), ['도시개발법시행령'], d);
    assert.ok(c.some((x) => x.article.label === '제2조' && x.name === '도시개발법'), d);
  }
  // “법”을 어디서도 정하지 않았으면 없는 법령을 지어내지 않는다
  assert.deepEqual(citedLaws(ord('법 제7조 및 같은 법 시행령(이하“영”이라 한다) 제13조', '영 제14조에 따른다.')).filter((x) => /^법시행/.test(x.name)), []);
  // 가운뎃점 나열은 낫표가 아니다
  assert.ok(citedLaws(ord("이 조례는 어촌·어항법(이하 “법”이라 한다)에 따른다.", "법 제3조에 따른다.")).every((x) => !x.name.startsWith("「") && /어항법$/.test(x.name)));
});
test('개정 감시도 잘못 끊긴 이름의 조례를 찾는다', () => {
  assert.deepEqual(bareNameCandidates('공문서란 국어기본법'), ['공문서란 국어기본법', '국어기본법']);
  const o = ord('이 조례는 공무원직장협의회의설립·운영에관한법률(이하 "법"이라 한다)에 따른다.', '법 제3조제2항에 따른다.');
  assert.ok(findCitations(o, LAWS[0]).some((c) => c.article?.label === '제2조' || c.label === '제2조'), JSON.stringify(findCitations(o, LAWS[0])).slice(0, 300));
  assert.equal(findCitations(o, '공공기관의 운영에 관한 법률').length, 0);
});
