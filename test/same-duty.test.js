// 이름이 닮지 않았어도 같은 일을 정한 현행 자치법규를 확인할 후보로 붙인다 — 자동으로 고치지는 않는다
import test from 'node:test';
import assert from 'node:assert/strict';
import { sameDuty } from '../src/checkup/same-duty.js';
import { fixFor } from '../src/checkup/fix.js';

const names = (...l) => l.map((name, i) => ({ name, mst: String(i) }));

test('회계 규칙: 재무회계 규칙 → 회계관리에 관한 규칙, 특별회계ㆍ공기업ㆍ재정보증은 후보가 아니다', () => {
  const own = names('수원시 지방공기업 회계 규칙', '수원시 회계관계공무원 재정보증 규칙', '수원시 하수도사업 회계 규칙', '수원시 회계관리에 관한 규칙');
  assert.deepEqual(sameDuty('수원시 재무회계 규칙', own, ['경기도수원시', '수원시']).map((x) => x.name), ['수원시 회계관리에 관한 규칙']);
  assert.deepEqual(sameDuty('수원시 예산 및 기금의 회계관리에 관한 규칙', own, ['수원시']).map((x) => x.name), ['수원시 회계관리에 관한 규칙']);
});

test('위원회 실비: 수당을 정한 조가 있는 위원회 조례만 후보로 본다', () => {
  const own = names('가평군 도시계획위원회 운영 조례', '가평군 각종 위원회 설치 및 운영 조례');
  const law = '가평군 위원회 실비변상 조례';
  assert.deepEqual(sameDuty(law, own, ['가평군'], () => ['목적', '구성']), []);
  assert.deepEqual(sameDuty(law, own, ['가평군'], (o) => (o.mst === '1' ? ['목적', '수당 등'] : ['수당'])).map((x) => x.name), ['가평군 각종 위원회 설치 및 운영 조례']);
});

test('민간위탁 조례 → 사무위탁 조례, 위임 조례ㆍ개별 시설 위탁 조례는 아니다', () => {
  const own = names('구미시 사무위임 조례', '구미시 체육시설 민간위탁 조례', '구미시 사무위탁 조례');
  assert.deepEqual(sameDuty('구미시 사무의 민간위탁에 관한 조례', own, ['구미시']).map((x) => x.name), ['구미시 사무위탁 조례']);
  assert.deepEqual(sameDuty('구미시 주차장 조례', own, ['구미시']), []);
});

test('같은 일 후보는 자동 정비에 넣지 않는다', () => {
  const similar = sameDuty('수원시 재무회계 규칙', names('수원시 회계관리에 관한 규칙'), ['수원시']);
  assert.equal(fixFor({ type: 'localMissing', law: '수원시 재무회계 규칙', similar, articles: [] }), null);
});

test('미리 보기 날짜: 달력에 없는 날은 날짜로 보지 않는다', async () => {
  const { day } = await import('../src/prewatch.js');
  assert.deepEqual(['2026-02-30', '20261345', '2026. 2. 29.', '2028. 2. 29.', '20261225'].map(day), [null, null, null, '2028-02-29', '2026-12-25']);
});

test('입법예고 공고번호: 서울은 “서울특별시공고”로 붙여 쓴다', async () => {
  const { buildNotice } = await import('../src/notice/index.js');
  assert.match(buildNotice({ lawName: '서울특별시 시험 조례', billTitle: '서울특별시 시험 조례안', org: '서울특별시' }).numberLine, /^서울특별시공고 제\d{4}-/);
});

test('사회단체보조금 조례 → 지방보조금 관리 조례', () => {
  const own = names('경상북도 지방보조금 관리위원회 운영 조례', '경상북도 지방보조금 관리 조례');
  assert.ok(sameDuty('경상북도 사회단체 보조금 지원 조례', own, ['경상북도']).some((x) => x.name === '경상북도 지방보조금 관리 조례'));
});

test('시행규칙만 남은 것: 근거 조례 후보는 자기 시행규칙이 없는 조례에서만 찾고, 자동 정비에는 넣지 않는다', async () => {
  const { parentCandidates } = await import('../src/checkup/same-duty.js');
  const core = (n) => n.replace(/^\S+시/, '').replace(/에 관한|시행규칙|조례|\s/g, '');
  const got = parentCandidates('여수시 지역정보화 조례', ['여수시 지능정보화 조례', '여수시 지역정보 조례', '여수시 지역정보 조례 시행규칙', '여수시 주차장 조례'], core);
  assert.deepEqual(got.map((x) => x.name), ['여수시 지능정보화 조례']);
  assert.equal(fixFor({ type: 'localMissing', law: '여수시 지역정보화 조례', similar: got, articles: [] }), null);
});

test('시행규칙만 남은 것은 이름만 고치라고 하지 않고 시행규칙 폐지ㆍ제명 정비를 안내한다', async () => {
  const { checkupItems } = await import('../src/report/checkup-items.js');
  const base = { type: 'localMissing', level: 'high', law: '여수시 지역정보화 조례', parentGone: true, ordinance: { name: '여수시 지역정보화 조례 시행규칙', mst: '1', kind: '규칙', link: '' }, article: { label: '제1조', title: '목적' }, context: '제1조(목적)' };
  const one = (x) => checkupItems({ issues: [x], gaps: [] }).find((i) => i.type === 'localMissing');
  assert.match(one(base).todo, /시행규칙도 폐지하고/);
  assert.match(one({ ...base, similar: [{ name: '여수시 지능정보화 조례', score: 0.5, via: 'parent' }] }).todo, /제명을 함께 고치세요/);
  assert.doesNotMatch(one({ ...base, parentGone: undefined }).todo, /시행규칙/);
});
