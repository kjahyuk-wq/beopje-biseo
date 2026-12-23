// 별표 쪽 만들기 — 2026. 12. 22. 되짚어 찾은 결함
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { citedAnnexes } from '../src/enact/annex-pages.js';

test('다른 법령의 별표를 우리 별표 쪽으로 만들지 않는다', () => {
  const c = (s) => [...citedAnnexes([`제5조(기준) ${s}`]).annex.keys()];
  assert.deepEqual(c('과태료의 부과기준은 영 별표 8에 따른다.'), []);
  assert.deepEqual(c('「식품위생법 시행규칙」 별표 14 및 별표 15에 따른다.'), []);
  assert.deepEqual(c('법 제5조제1항 관련 별표 2에 따른다.'), []);
  assert.deepEqual(c('이 조례 별표 1에 따른다.'), ['별표 1']);
  assert.deepEqual(c('사용료는 별표 1 및 별표 2와 같다. 운영 별표 3'), ['별표 1', '별표 2', '별표 3']);
  assert.deepEqual([...citedAnnexes(['제6조(신청) 이 규칙 별지 제1호서식 및 별지 제2호서식에 따른다.']).form.keys()], ['별지 제1호서식', '별지 제2호서식']);
});
test('상위법 확인 — 같은 조를 여러 항ㆍ호로 인용하면 모두 본다(저장본)', async () => {
  // 대전광역시 자립준비청년등의 자립 지원에 관한 조례 제2조: “제22조제1항제2호 및 제2항제2호” — 뒤 것만 보고 앞의 없는 호를 놓치던 것
  const { upstreamCheck } = await import('../src/upstream/index.js');
  const law = (await upstreamCheck('1961023')).laws.find((l) => l.name === '아동복지법 시행령');
  assert.ok(law.broken.some((b) => b.where === '제22조제1항제2호'), JSON.stringify(law.broken));
});
