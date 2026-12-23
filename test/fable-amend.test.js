// 2026. 12. 22. 페이블과 함께 찾아 고친 결함 — 개정문ㆍ대비표ㆍ이어서 고치기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArticle } from '../src/ordinance/structure.js';
import { validateEdits, applyEdits, findAll, composeArticleEdits } from '../src/ordinance/edits.js';
import { nounUnit, deletionAsReplace, sentencePart, tailOp, numberAddenda } from '../src/ordinance/render.js';
import { findRelatedFixes } from '../src/ordinance/xref.js';

test('개정문: 숫자 뒤 “으로”, 별표 번호, 조사처럼 끝나는 이름씨, 꾸미는 말은 쪼개지 않는다', () => {
  assert.deepEqual(nounUnit('100분의 50으로 한다.', ['50으로', '70으로', 1]).slice(0, 2), ['50으로', '70으로']);
  assert.deepEqual(nounUnit('기준은 별표 1과 같다.', ['별표 1과 같다', '별표 2와 같다', 1]).slice(0, 2), ['별표 1과', '별표 2와']);
  assert.deepEqual(nounUnit('사전협의 결과', ['사전협의', '사전심의', 1]).slice(0, 2), ['사전협의', '사전심의']);
  assert.deepEqual(nounUnit('자전거도로를 정비', ['자전거도로', '보행자도로', 1]).slice(0, 2), ['자전거도로', '보행자도로']);
  assert.deepEqual(nounUnit('사고가 우려되는 곳', ['사고가 우려되는', '피해가 우려되는', 1])[0], '사고가 우려되는'.split(' ')[0]);
  assert.deepEqual(nounUnit('위원회를 둔다.', ['위원회를', '심의회를', 1]).slice(0, 2), ['위원회', '심의회']);
  assert.deepEqual(deletionAsReplace('시장은 지방보조금을 준다.', '지방', 1).slice(0, 2), ['지방보조금', '보조금']);
});

test('개정문: 찾는 글이 낱말 사이 빈칸을 건너 다른 낱말에 걸리지 않는다', () => {
  assert.equal(findAll('이사회 의결을 거친다.', '회의').length, 0);
  assert.equal(findAll('수시 장부를 본다. 시장은', '시장').length, 1);
  assert.equal(findAll('국방 관련 기업', '국방관련').length, 1);
});

test('개정문: 괄호 안 “다만”은 단서가 아니고, 가운데에 둘 후단은 본문 뒤라고 밝힌다', () => {
  assert.equal(sentencePart('시장은 보조금(다만, 출연금은 제외한다)을 준다.', ['보조금']), '');
  assert.deepEqual(tailOp('신청서를 낸다. 다만, 급하면 뺀다.', '낸다.', '낸다. 이 경우 수수료를 낸다.'), { op: 'insert', kind: '후단', body: '이 경우 수수료를 낸다.', after: '본문' });
});

test('부칙: 다른 조례를 고치는 지시 줄은 그 조에 딸리고, 유효기간에도 제목을 붙인다', () => {
  assert.deepEqual(numberAddenda(['이 조례는 공포한 날부터 시행한다.', '가시 사무위임 조례 일부를 다음과 같이 개정한다.', '제3조 중 “과장”을 “국장”으로 한다.', '이 조례는 2027년 12월 31일까지 효력을 가진다.']), [
    '제1조(시행일) 이 조례는 공포한 날부터 시행한다.',
    '제2조(다른 조례의 개정) 가시 사무위임 조례 일부를 다음과 같이 개정한다.',
    '제3조 중 “과장”을 “국장”으로 한다.',
    '제3조(유효기간) 이 조례는 2027년 12월 31일까지 효력을 가진다.']);
});

const fableSt = (texts) => {
  const articles = texts.map(([jo, text]) => parseArticle({ jo, joSub: 0, text }));
  const units = articles.flatMap((a) => a.units);
  return { name: '가나시 예시 조례', articles, units, byKey: new Map(units.map((u) => [u.key, u])) };
};
test('이어서 고치기: 앞서 넣은 글이나 항을 도로 빼면 “삭제” 신설이나 빈칸 바꾸기가 남지 않는다', () => {
  const st = fableSt([[3, '제3조(지원) 시장은 지원할 수 있다.'], [4, '제4조(계획) 시장은 계획을 세운다.']]);
  const v = validateEdits(st, [{ type: 'replace', target: '제3조', find: '수 있다.', replace: '수 있다. 다만, 급하면 뺀다.' }, { type: 'replace', target: '제3조', find: '다만, 급하면 뺀다.', replace: '' }]);
  assert.equal(v.ok.length, 0);
  assert.match(v.errors[0].message, /고칠 것이 없습니다/);
  const c = composeArticleEdits(st, [{ type: 'insert', target: '제4조제2항', text: '새 항이다.' }], [{ type: 'delete', target: '제4조제2항' }]);
  assert.deepEqual([c.base, c.fresh], [[], []]);
});

test('조 전체를 고쳐 쓴 글이 제목만 다르면 제목 바꾸기로, 항ㆍ호를 넣는 바꾸기는 거부', () => {
  const st = fableSt([[3, '제3조(위원회) ① 시장은 위원회를 둔다.\n② 위원은 시장이 위촉한다.']]);
  const v = validateEdits(st, [{ type: 'rewrite', target: '제3조', title: '심의회', text: '① 시장은 위원회를 둔다.\n② 위원은 시장이 위촉한다.' }]);
  assert.deepEqual(applyEdits(st, v.ok)[0].edits.map((e) => e.type), ['title']);
  assert.equal(validateEdits(st, [{ type: 'rewrite', target: '제3조제1항', text: '시장은 위원회를 둔다.' }]).errors.length, 1);
  assert.equal(validateEdits(st, [{ type: 'replace', target: '제3조제1항', find: '둔다.', replace: '둔다.\n1. 하나' }]).errors.length, 1);
});

test('함께 고칠 곳: 가운데 항을 새로 두어 번호가 밀리면 그 항을 가리키는 인용을 고치라고 한다', () => {
  const st = fableSt([[3, '제3조(위원회) ① 시장은 위원회를 둔다.\n② 위원은 시장이 위촉한다.'], [4, '제4조(수당) 제3조제2항에 따른 위원에게 수당을 준다.']]);
  const v = validateEdits(st, [{ type: 'rewrite', target: '제3조', text: '① 시장은 위원회를 둔다.\n② 위원장은 시장이 된다.\n③ 위원은 시장이 위촉한다.' }]);
  const x = findRelatedFixes(st, applyEdits(st, v.ok), { edits: v.ok }).find((y) => y.where === '제4조');
  assert.equal(x.verdict, 'fix');
  assert.match(x.reason, /제3조제3항으로 옮겨집니다/);
});
