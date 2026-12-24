// 법령 인용 읽기 — 2026. 12. 22. 되짚어 찾은 결함
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { citedLaws, findCitations } from '../src/impact/citations.js';
import { contentDrift, branchTypo } from '../src/checkup/index.js';
import { billTextPlaces } from '../src/ordinance/place-check.js';

const ord = (...ts) => ({ name: '시험 조례', articles: ts.map((t, i) => ({ label: `제${i + 1}조`, title: '시험', text: `제${i + 1}조(시험) ${t}` })) });
const names = (label, ...ts) => citedLaws(ord(...ts)).filter((c) => c.article.label === label).map((c) => `${c.name} ${c.locs.map((l) => `${l.jo}-${l.hang}`).join(',')}`);

test('약칭 “법”을 시행령 바로 뒤에서 정해도 앞에 적은 법률이다', () => {
  for (const t of ['「재난 및 안전관리 기본법」 제16조 및 같은 법 시행령 제21조(이하 "법"이라 한다)에 따른다.', '「재난 및 안전관리기본법」제16조 및 「재난 및 안전관리기본법시행령」제21조(이하 "법"이라 한다)에 따른다.'])
    assert.deepEqual(names('제2조', t, '법 제66조제3항에 따른 지원'), ['재난및안전관리기본법 66-3']);
  assert.deepEqual(names('제2조', '「주차장법 시행령」(이하 “법”이라 한다)에 따른다.', '법 제6조제1항에 따른다.'), ['주차장법시행령 6-1']); // 법률을 적지 않았으면 그대로
});
test('낫표 없는 법률 뒤의 “같은 법 시행령(이하 “영”…)”, 약칭에 꼬리를 붙인 「법 시행령」', () => {
  for (const t of ['건축법(이하 “법”이라 한다) 제5조제1항과 같은 법 시행령(이하 “영”이라 한다) 제6조에 따른다.', '「건축법」(이하 “법”이라 한다) 제5조와 「법 시행령」(이하“영”이라 한다) 제35조에 따른다.', '건축법(이하 “법”이라 한다) 제5조와 법 시행령(이하 “영”이라 한다) 제6조에 따른다.'])
    assert.deepEqual(names('제2조', t, '영 제36조에 따른다.'), ['건축법시행령 36-0'], t);
});
test('낫표 없는 법 이름의 앞뒤를 바르게 끊는다', () => {
  const D = '재난및안전관리기본법시행령 13-0';
  assert.deepEqual(names('제2조', '목포시 소속공무원과 재난 및 안전관리 기본법 시행령(이하 “영”이라 한다)에 따른 기관', '영 제13조에 따른다.'), [D]);
  assert.deepEqual(names('제2조', '법 제3조제1호나목 및 재난 및 안전관리 기본법 시행령(이하 "영"이라 한다) 제2조', '영 제13조에 따른다.'), [D]);
  assert.deepEqual(names('제2조', '이 조례는 재난 및 안전관리기본법(이하 "법"이라 한다)에 따른다.', '법 제16조에 따른다.'), ['재난및안전관리기본법 16-0']);
  assert.deepEqual(names('제2조', '이 조례는 화재로 인한 재해보상과 보험가입에 관한 법률(이하 "법"이라 한다)에 따른다.', '법 제5조에 따른다.'), ['화재로인한재해보상과보험가입에관한법률 5-0']);
});
test('“제53조의1항”은 제53조제1항의 잘못된 표기, “법 시행령 제6조”는 그 법의 시행령', () => {
  const [, c] = citedLaws(ord('「건설기술 진흥법」(이하 “법”이라 한다)에 따른다.', '법 제53조의1항에 따른 부실측정'));
  assert.deepEqual([c.locs[0].jo, c.locs[0].joSub, c.locs[0].hang, c.locs[0].typo], [53, 0, 1, { from: '제53조의1항', to: '제53조제1항' }]);
  assert.deepEqual(branchTypo({ structure: { '53-0': { hangs: { 0: [] } }, '53-1': { hangs: { 0: [] } } } }, { ...c.locs[0] })?.to, '제53조의1');
  assert.deepEqual(names('제2조', '「주차장법」(이하 “법”이라 한다)에 따른다.', '법 시행령 제6조제1항 및 법 시행규칙 제11조에 따른다.'), ['주차장법시행령 6-1', '주차장법시행규칙 11-0']);
  const kinds = (t) => findCitations(ord('「주차장법」(이하 “법”이라 한다)에 따른다.', t), '주차장법').filter((x) => x.article.label === '제2조').map((x) => x.kind);
  assert.deepEqual(kinds('법 시행령 제6조에 따른다.'), ['decree']);
  assert.deepEqual(kinds('「주차장법」 시행령 제6조에 따른다.'), ['decree']);
  assert.deepEqual(kinds('「주차장법」 제19조 및 동법 제19조의2에 따른다.'), ['law', 'law']);
});
test('다른 항이 인용한 항을 되짚어 이름을 붙였으면 번호가 밀린 흔적이 아니다', () => {
  const law = (t3) => ({ structure: { '8-0': { title: '가축사육의 제한', hangs: { 1: [], 3: [] }, texts: { '1-': '① 시장은 조례로 정하는 바에 따라 일정한 구역을 지정ㆍ고시하여 가축의 사육을 제한할 수 있다.', '3-': t3 } } } });
  const at = (t3) => contentDrift(law(t3), { jo: 8, joSub: 0, hang: 1, ho: 0, hoSub: 0 }, '법 제8조제1항에 따른 가축사육제한구역은 별표와 같다.')?.known;
  assert.ok(!at('③ 시장은 제1항에 따라 지정ㆍ고시한 구역(이하 “가축사육제한구역”이라 한다)에서 가축을 사육하는 자에게 이전을 명할 수 있다.'));
  assert.equal(at('③ 시장은 가축사육제한구역을 지정할 수 있다.'), true);
});
test('이번에 삭제하는 조를 삭제한다고 적은 주요내용은 맞는 글이다', () => {
  const f = (t) => billTextPlaces({ mainPoints: [t] }, new Set(['제1조', '제2조']), [], new Set(['제1조', '제2조', '제3조'])).length;
  assert.equal(f('준용 규정 삭제(안 제3조)'), 0);
  assert.equal(f('준용 규정 정비(안 제3조)'), 1);
  assert.equal(f('준용 규정 삭제(안 제5조)'), 1);
});

test('여는 낫표가 빠진 법 이름 앞의 문장은 이름에 넣지 않는다 (2026. 12. 23. 대전 재판정에서 찾음)', () => {
  const names = (text) => citedLaws({ name: '가나구 시험 조례', articles: [
    { jo: 1, joSub: 0, title: '정의', text }, { jo: 2, joSub: 0, title: '계획', text: '제2조(계획) 구청장은 법 제6조에 따라 계획을 세운다.' }] }).map((l) => String(l.name ?? l).replace(/\s/g, ''));
  for (const [text, want] of [
    ['제1조(정의) 구청장은 공공디자인의 진흥에 관한 법률」(이하 “법”이라 한다)에 따른다.', '공공디자인의진흥에관한법률'],
    ['제1조(정의) 이 조례에 사용하는 용어의 정의는 전통시장 및 상점가 육성을 위한 특별법」(이하 “법”이라 한다)에 따른다.', '전통시장및상점가육성을위한특별법'],
    ['제1조(정의) 도시재생 활성화 및 지원에 관한 특별법」(이하 “법”이라 한다)에 따른다.', '도시재생활성화및지원에관한특별법'],
    ['제1조(정의) 구청장은 지방자치단체를 당사자로 하는 계약에 관한 법률」(이하 “법”이라 한다)에 따른다.', '지방자치단체를당사자로하는계약에관한법률'],
    ['제1조(정의) 구청장은 어린이 놀이시설 안전관리법」(이하 “법”이라 한다)에 따른다.', '어린이놀이시설안전관리법'],
  ]) assert.deepEqual(names(text), [want], text);
});
