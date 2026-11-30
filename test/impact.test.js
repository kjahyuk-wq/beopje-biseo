// 영향 판단 테스트 — 법제처 API 없이 합성 조례로 인용 추출·영향 정도를 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCitations } from '../src/impact/citations.js';
import { assessCitation, billChanges, localGovProvisions, titleTerms, josa } from '../src/impact/assess.js';
import { parseAmendment } from '../src/bill/amend-text.js';
import { locKey } from '../src/bill/location.js';

const ord = (...texts) => ({ articles: texts.map((text, i) => ({ jo: i + 1, joSub: 0, label: `제${i + 1}조`, title: i === 0 ? '목적' : '내용', text })) });
const locsOf = (c) => c.locs.map((l) => l.annex ?? locKey(l));

test('인용 추출: 직접·같은 조·범위·별표·법 전체', () => {
  const cites = findCitations(ord(
    '제1조(목적) 이 조례는 「공연법」에 따라 필요한 사항을 정한다.',
    '제2조(정의) 「공연법」 제2조제4호 및 같은 조 제2항에 따른 공연장을 말한다.',
    '제3조(범위) 「공 연 법」 제10조부터 제12조까지의 규정에 따른 지원을 한다.',
    '제4조(수당) 「공연법」 별표 9 제8호의 기관을 말한다.',
  ), '공연법');
  assert.deepEqual(cites.map(locsOf), [[], ['제2조제4호', '제2조제2항'], ['제10조', '제11조', '제12조'], ['별표 9']]);
});

test('인용 추출: 약칭 “법”과 “같은 법 시행령”', () => {
  const cites = findCitations(ord(
    '제1조(목적) 이 조례는 「공연법」(이하 “법”이라 한다) 제10조에 따라 정한다.',
    '제2조(지원) 법 제3조제2항제8호 및 같은 법 시행령 제2조에 따른 사업',
  ), '공연법');
  assert.deepEqual(cites.map((c) => [c.kind, c.via, locsOf(c)]), [
    ['law', '직접 인용', ['제10조']],
    ['law', '약칭 “법”', ['제3조제2항제8호']],
    ['decree', '“같은 법”', []],
  ]);
});

test('인용 추출: 다른 법 뒤의 “같은 법”은 무시, 이름이 비슷한 법도 무시', () => {
  const cites = findCitations(ord('제1조(목적) 「공연법 시행령」과 「공연장법」 제2조 및 같은 법 제3조에 따른다.'), '공연법');
  assert.deepEqual(cites.map((c) => c.kind), ['decree']);
});

const OPS = parseAmendment([
  '제3조제2항제8호를 제9호로 하고 같은 항에 제8호를 다음과 같이 신설한다.',
  '  8. 소규모 공연문화의 육성 및 지원에 관한 사항',
  '제10조에 제4항을 다음과 같이 신설한다.',
  '  ④ 국가와 지방자치단체는 소규모 공연문화를 지원할 수 있다.',
  '제12조제1항 중 “허가”를 “등록”으로 한다.',
  '제14조를 삭제한다.',
]).ops;
const CHANGES = billChanges(OPS);
const judge = (text, titles = []) => {
  const [c] = findCitations(ord('제1조(목적) 목적.', text), '공연법');
  return assessCitation(c, CHANGES, titles);
};

test('영향: 인용한 호의 번호가 바뀌면 높음', () => {
  const r = judge('제2조 「공연법」 제3조제2항제8호에 따른 사항');
  assert.equal(r.level, 'high');
  assert.match(r.reasons[0], /제3조제2항제9호/);
});

test('영향: 인용한 조가 삭제되면 높음, 문구가 바뀌면 중간', () => {
  assert.equal(judge('제2조 「공연법」 제14조에 따라').level, 'high');
  assert.equal(judge('제2조 「공연법」 제12조제1항에 따른 허가').level, 'medium');
});

test('영향: 인용한 조 안에 항이 새로 생기면 낮음, 무관한 조는 무관', () => {
  assert.equal(judge('제2조 「공연법」 제10조에 따른 지원').level, 'low');
  assert.equal(judge('제2조 「공연법」 제5조에 따른 등록').level, 'none');
});

test('영향: 법 전체 인용이라도 문장에 개정 조 제목어가 있으면 중간', () => {
  const titles = [{ loc: { jo: 11, joSub: 2, hang: 0, ho: 0, hoSub: 0, mok: 0, doc: null }, title: '육아휴직수당' }];
  const r = judge('② 상임단원에게는 육아휴직수당을 「공연법」에 준하여 지급한다.', titles);
  assert.equal(r.level, 'medium');
  assert.equal(judge('② 가족수당을 「공연법」에 준하여 지급한다.', titles).level, 'low');
});

test('조 제목 내용어: 일반어·“등” 제외', () => {
  assert.deepEqual(titleTerms('공연자 지원 및 공연장 설치ㆍ경영의 장려 등'), ['공연자지원', '공연장설치', '경영의장려']);
  assert.deepEqual(titleTerms('정의'), []);
});

test('지자체 관련 개정 내용 추출', () => {
  const local = localGovProvisions(OPS);
  assert.equal(local.length, 1);
  assert.equal(locKey(local[0].loc), '제10조제4항');
  assert.deepEqual(local[0].keywords, ['지방자치단체']);
});

test('인용 위치: 항 없는 조의 호 나열·항 범위·범위 뒤 나열, “같은 법인”은 인용 아님', async () => {
  const { findCitations } = await import('../src/impact/citations.js');
  const ord = { articles: [
    { label: '제1조', title: 't', text: '제1조(목적) 이 조례는 「공연법」 제2조제1호 및 제3호에 따른 공연을 지원한다.' },
    { label: '제2조', title: 't', text: '제2조(범위) 「공연법」 제2조제1호부터 제5호까지의 공연' },
    { label: '제3조', title: 't', text: '제3조(위탁) 「공연법」 제5조제1항부터 제3항까지에 따른 사무' },
    { label: '제4조', title: 't', text: '제4조(준용) 「공연법」 제10조부터 제12조까지 및 제15조를 준용한다.' },
    { label: '제5조', title: 't', text: '제5조(기타) 「공연법」 제7조에 따른 같은 법인의 설립' },
  ] };
  const got = findCitations(ord, '공연법').map((c) => `${c.article.label}:${c.locs.map((l) => `${l.jo}-${l.hang || 0}-${l.ho || 0}`).join(' ')}`);
  assert.deepEqual(got, ['제1조:2-0-1 2-0-3', '제2조:2-0-1 2-0-2 2-0-3 2-0-4 2-0-5', '제3조:5-1-0 5-2-0 5-3-0', '제4조:10-0-0 11-0-0 12-0-0 15-0-0', '제5조:7-0-0']);
});

test('영향: 이동 뒤 지시는 옛 번호로 맞댄다 — “제2항을 제3항으로 하고, 같은 항 중 …”', () => {
  const ops = parseAmendment(['제5조제2항을 제3항으로 하고, 같은 항 중 “허가”를 “등록”으로 한다.']).ops;
  const ch = billChanges(ops);
  assert.deepEqual(ch.map((c) => `${c.kind}:${locKey(c.loc)}`), ['move:제5조제2항', 'amend:제5조제2항']);
  // 다른 법령을 함께 고치는 의안은 대상 법령 것만
  const other = [{ type: 'replace', loc: { doc: '대통령령 제1호 다른 규정 일부개정령', jo: 3, joSub: 0, hang: 0, ho: 0, hoSub: 0, mok: 0 }, pairs: [] }];
  assert.equal(billChanges(other, '공연법').length, 0);
});

test('영향 사유의 조사: 받침에 따라 은/는·이/가, 모르면 둘 다', () => {
  // 받침 없음(조·호) → 는·가, 받침 있음(항) → 은
  assert.equal(judge('제2조 「공연법」 제19조에 따라').reasons[0], '인용한 제19조는 이번 개정과 무관');
  assert.equal(judge('제2조 「공연법」 제2조제1호에 따른 공연').reasons[0], '인용한 제2조제1호는 이번 개정과 무관');
  assert.equal(judge('제2조 「공연법」 제5조제3항에 따라').reasons[0], '인용한 제5조제3항은 이번 개정과 무관');
  assert.match(judge('제2조 「공연법」 제14조에 따라').reasons[0], /^인용한 제14조가 삭제됨/);
  // 받침을 알 수 없는 끝말이면 둘 다 적는다
  assert.equal(josa('제19조', '은', '는'), '는');
  assert.equal(josa('제5조제3항', '은', '는'), '은');
  assert.equal(josa('별표 ※', '은', '는'), '은(는)');
});
