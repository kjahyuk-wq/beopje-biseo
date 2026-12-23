// 반각 낫표(｢ ｣)·모서리 기호(⌜ ⌟)·겹낫표(『 』)로 적은 법령 인용 — 충청북도 저장본(2026. 11. 26.)의 실제 문장
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { citedLaws, findCitations, plainQuotes } from '../src/impact/citations.js';
import { editsFor } from '../src/checkup/fix.js';

const ord = (...texts) => ({ name: '충청북도 공동주택 관리 조례', kind: '조례', articles: texts.map((text, i) => ({ jo: i + 1, joSub: 0, label: `제${i + 1}조`, title: '', text })) });
const show = (o) => citedLaws(o).map((c) => [c.article.label, c.display, c.locs.map((l) => `${l.jo}-${l.hang}-${l.ho}`).join()]);

test('반각 낫표로 적은 법령과 그 약칭 “법”을 인용으로 읽는다', () => {
  const o = ord('1. “공동주택”이란 ｢공동주택관리법｣(이하 “법”이라 한다) 제2조제1항제1호에 따른 공동주택을 말한다.', '도지사는 법 제86조의2에 따른 지역공동주택관리지원센터를 둘 수 있다.');
  assert.deepEqual(show(o), [['제1조', '공동주택관리법', '2-1-1'], ['제2조', '공동주택관리법', '86-0-0']]);
  assert.equal(findCitations(o, '공동주택관리법').length, 2);
  assert.match(o.articles[0].text, /｢공동주택관리법｣/, '받은 조문은 고치지 않는다');
});

test('겹낫표는 법령·자치법규 이름일 때만 — 강조로 쓴 낱말은 그대로', () => {
  assert.deepEqual(show(ord('『재난 및 안전관리 기본법』제67조의 규정 의한 재난관리기금')), [['제1조', '재난 및 안전관리 기본법', '67-0-0']]);
  assert.equal(plainQuotes('『정부보증』 표시'), '『정부보증』 표시');
  assert.equal(plainQuotes('⌜주택법⌟ 제2조'), '「주택법」 제2조');
  assert.deepEqual(show(ord('『정부보증』 표시를 한다.')), []);
});

test('정비안: 반각 낫표로 적힌 옛 이름도 찾아 새 이름으로 바꾼다', () => {
  const st = { units: [{ key: '제1조', text: '｢가나 법｣으로 정하는 바와 『가나법』 제2조', loc: { jo: 1, joSub: 0 } }] };
  const { edits, used } = editsFor(st, [{ kind: 'renamed', from: '가나 법', to: '다라 법률' }]);
  let t = st.units[0].text;
  for (const e of edits) t = t.replace(e.find, e.replace);
  assert.equal(t, '「다라 법률」로 정하는 바와 「다라 법률」 제2조');
  assert.deepEqual(used[0].found.map((x) => x.text), ['가나 법', '가나법']);
});
