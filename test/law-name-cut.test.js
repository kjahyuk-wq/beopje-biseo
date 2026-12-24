// 낫표 없이 적은 법 이름의 일부만 읽어 다른 법으로 보던 것, “같은 법 시행령”의 약칭을 다른 법에 묶던 것(2026. 12. 24.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCitations, citedLaws } from '../src/impact/citations.js';
import { resolveBareNames } from '../src/checkup/index.js';

const ord = (...texts) => ({ name: '시험 조례', articles: texts.map((text, i) => ({ label: `제${i + 1}조`, title: '', text })) });

test('뒷부분만 같은 다른 법의 인용으로 읽지 않는다', () => {
  const o = ord('지방자치단체 보조금 관리에 관한 법률(이하 “법”이라 한다) 제7조에 따른다.', '법 제8조에 따라 지원한다.');
  assert.equal(findCitations(o, '보조금 관리에 관한 법률').length, 0);
  assert.equal(findCitations(o, '지방자치단체 보조금 관리에 관한 법률').length, 1);
  const p = ord('공유재산 및 물품 관리법(이하 “법”이라 한다) 제7조에 따른다.', '법 제8조');
  assert.equal(findCitations(p, '물품관리법').length, 0);
  // 약칭 없이 바로 적은 것은 놓치지 않고 확인으로 남긴다
  assert.equal(findCitations(ord('이 조례는 공유재산 및 물품 관리법 제7조에 따른다.'), '물품관리법')[0].unsure, true);
  assert.equal(findCitations(ord('시장은 지방재정법 및 물품관리법 제7조에 따른다.'), '물품관리법')[0].unsure, undefined);
  // 앞에 조사가 붙은 것은 예전처럼 그 법으로
  assert.ok(findCitations(ord('국어책임관이란 국어기본법(이하 “법”이라 한다) 제10조에 따른 사람이다.', '법 제10조'), '국어기본법').length);
});

test('“같은 법 시행령(이하 “영”)”은 직전에 인용한 법의 시행령이다', () => {
  const names = (o) => citedLaws(o).filter((c) => c.article.label === '제3조').map((c) => c.name);
  assert.deepEqual(names(ord('이 조례는 「건축법」(이하 “법”이라 한다)에 따른다.', '시장은 「주차장법」 제19조 및 같은 법 시행령(이하 “영”이라 한다) 제6조에 따라 정한다.', '영 제7조에 따른 시설과 법 제3조')), ['주차장법시행령', '건축법']);
  assert.deepEqual(names(ord('「건축법」(이하 “법”이라 한다)에 따른다.', '법 시행령(이하 “영”이라 한다) 제5조', '영 제7조')), ['건축법시행령']);
  // 바로 앞이 약칭 “법”이면 그 법의 시행령(단양군 군계획 조례 제7조)
  assert.deepEqual(names(ord('이 조례는 「건축법」(이하 “법”이라 한다)에 따른다.', '「주차장법」 제2조의 시설은 법 제28조제5항과 같은 법 시행령(이하 “영”이라 한다) 제22조에 따른다.', '영 제7조')), ['건축법시행령']);
  assert.deepEqual(names(ord('목적', '이 조례는 「주택법 및 같은 법 시행령(이하 “영”이라 한다)에 따른다.', '영 제11조에 따른다.')), ['주택법시행령']);
});

test('짐작한 이름의 지난 판이 있으면 뒷부분만 같은 현행 법으로 넘기지 않고, 조회를 못 하면 그대로 둔다', async () => {
  const make = () => ({ c: { name: '옛생활시설관리법', nameRaw: '이 조례는 옛 생활시설 관리법', display: '옛 생활시설 관리법' } });
  const find = async (n) => (n === '시설 관리법' || n === '생활시설 관리법' ? { law: { name: n } } : null);
  const a = make();
  await resolveBareNames([a], new Map([['옛생활시설관리법', null]]), [], new Set(), { find, status: async (n) => ({ past: n === '옛 생활시설 관리법' ? [1] : [] }) });
  assert.equal(a.c.name, '옛생활시설관리법');
  const b = make();
  await resolveBareNames([b], new Map([['옛생활시설관리법', null]]), [], new Set(), { find: async (n) => { if (n.startsWith('옛')) throw new Error('끊김'); return find(n); }, status: async () => ({ past: [] }) });
  assert.equal(b.c.name, '옛생활시설관리법');
});
