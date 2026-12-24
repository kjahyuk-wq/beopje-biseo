// 제정안 뼈대ㆍ엑셀 읽기ㆍ예고문(페이블 4차, 2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { renumber } from '../src/delegate/skeleton.js';
import { committeeArticles, fundArticles, feeArticles, newNames } from '../src/delegate/forms.js';
import { buildNotice } from '../src/notice/index.js';
import { unnumber } from '../src/bill/text.js';
import { resolveHome } from '../src/home.js';

test('상위법 조 번호는 사이에 각 호ㆍ단서ㆍ내지ㆍ괄호가 끼어도 바꾸지 않는다', () => {
  const map = new Map([['제3조', '제2조'], ['제4조', '제3조'], ['제5조', '제4조']]);
  for (const s of ['법 제3조제1항 각 호 및 제5조에 따른다.', '법 제3조 단서 및 제4조에 따른다.', '법 제3조 내지 제5조', '법 제3조제1항제2호가목 및 제5조', '법 제3조제2항 후단 또는 제4조', '법 제3조제1항 본문 및 같은 조 제2항, 제4조', '법 제3조(제5조에서 준용하는 경우를 포함한다)', '법 제3조 각 호 및 제4조 각 호', '법 제3조부터 제5조까지 및 제4조']) assert.equal(renumber(s, map), s);
  assert.equal(renumber('제4조, 법 제5조 및 제7조', map), '제3조, 법 제5조 및 제7조');
  assert.equal(renumber('제3조 각 호 및 제5조', map), '제2조 각 호 및 제4조');
  assert.equal(renumber('법 제3조에 따라 위원회를 두고, 제5조에 따라 정한다.', map), '법 제3조에 따라 위원회를 두고, 제4조에 따라 정한다.');
});

test('작성례 틀 — 줄임말을 두 번 정하거나 정하지 않고 쓰지 않는다', () => {
  const home = resolveHome('대전광역시'), names = newNames();
  const a = committeeArticles({ head: '시설심의위원회', parts: ['구성', '운영'], home, setup: null, names });
  const b = committeeArticles({ head: '분쟁조정위원회', parts: ['구성', '운영'], home, setup: null, names });
  const all = [...a, ...b];
  assert.equal(all.filter((x) => /이하 “위원회”라/.test(x.text)).length, 1);
  assert.equal(new Set(all.map((x) => x.title)).size, all.length);
  assert.ok(b.every((x) => !/(?<!조정)위원회/.test(x.text)));
  const f = [...fundArticles({ head: '복지기금', parts: ['결산'], home, setup: null, names }), ...feeArticles({ head: '사용료', home, names })];
  assert.match(f[0].text, /^대전광역시장\(이하 “시장”이라 한다\)은 회계연도마다 대전광역시 복지기금\(이하 “기금”이라 한다\)의 결산/);
  assert.match(f[1].text, /^① 시장은 사용료를 징수한다/);
});

test('예고문 — 도 소속 시ㆍ군 의회 이름, 참조 직위, 머리 번호', () => {
  const n = (org, lawName, dept) => buildNotice({ org, lawName, billTitle: `${lawName} 일부개정조례안`, reason: '가', mainPoints: ['나'], author: { dept }, noticeDate: '2026-12-23' }).lines.join('\n');
  assert.doesNotMatch(n('경기도 수원시', '수원시의회 위원회 조례'), /경기도 수원시의회/);
  assert.match(n('대전광역시 유성구', '대전광역시 유성구의회 위원회 조례'), /대전광역시 유성구의회/);
  assert.match(n('대전광역시', '대전광역시 시험 조례', '소방본부'), /소방본부장/);
  assert.deepEqual(['① 셋', '- 넷', '(1) 여섯', '가. 하나', '1.5배로 올림'].map(unnumber), ['셋', '넷', '여섯', '하나', '1.5배로 올림']);
});
