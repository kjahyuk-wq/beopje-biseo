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
