import { test } from 'node:test';
import assert from 'node:assert/strict';
import { everydayTerms, withEveryday } from '../src/law/everyday.js';

test('일상어를 제명 낱말로 바꾼다', () => {
  assert.deepEqual(everydayTerms('전동 킥보드 주차'), [{ from: '전동킥보드', to: '개인형 이동장치' }, { from: '주차', to: '주차장' }]);
  assert.deepEqual(everydayTerms('CCTV'), [{ from: 'cctv', to: '영상정보처리기기' }]);
  assert.deepEqual(everydayTerms('주차장 조례'), []); // 이미 제명 낱말
  assert.deepEqual(everydayTerms('인재개발원'), []);
});

test('원래 결과 뒤에 일상어 결과를 붙이고 겹치는 것은 뺀다', async () => {
  const first = [{ mst: '1', name: '대전광역시 주차장 조례' }];
  const search = async (q) => (q === '개인형 이동장치' ? [{ mst: '2', name: '대전광역시 개인형 이동장치 안전 조례' }, { mst: '3', name: '대전광역시 이동 지원 조례' }, { mst: '1', name: '대전광역시 주차장 조례' }] : Promise.reject(new Error('x')));
  const got = await withEveryday('킥보드 주차', first, search);
  assert.deepEqual(got.map((r) => r.mst), ['1', '2']);
  assert.equal(got[1].via, '개인형 이동장치');
  assert.equal(got[1].viaFrom, '킥보드');
  assert.equal(await withEveryday('인재개발원', first, search), first);
});

test('일상어 검색 보완: 가득 찼거나 제목이 같으면 더 찾지 않고, 품은 낱말은 바꾸지 않는다(2026. 12. 15.)', async () => {
  let calls = 0;
  const search = async () => { calls++; return [{ mst: '9', name: '가나시 금연구역 지정 조례' }]; };
  const full = Array.from({ length: 30 }, (_, i) => ({ mst: String(100 + i), name: `조례 ${i}` }));
  assert.equal(await withEveryday('담배', full, search), full);
  const exact = [{ mst: '1', name: '대전광역시 반려동물 보호 조례' }];
  assert.equal(await withEveryday('대전광역시 반려동물 보호 조례', exact, search), exact);
  assert.equal(calls, 0);
  assert.deepEqual(everydayTerms('담배소매인 지정'), []);
  assert.deepEqual(everydayTerms('담배가게'), [{ from: '담배가게', to: '담배소매인' }]);
  // 짧고 흔한 제명 낱말은 쓰지 않는다
  assert.deepEqual(everydayTerms('수돗물').map((t) => t.to), ['상수도', '수도 급수']);
  assert.deepEqual(everydayTerms('월급').map((t) => t.to), ['공무원 보수']);
});

test('일상어 검색 보완: 제목에 낱말이 든 것을 먼저 고르고, 여러 낱말이면 모두 담은 제목만', async () => {
  // 법제처가 느슨하게 맞춘 앞 10건 뒤의 11번째도 거른 뒤 남는다
  const loose = [...Array.from({ length: 10 }, (_, i) => ({ mst: `x${i}`, name: `가나시 이동 지원 조례 ${i}` })), { mst: 'k', name: '가나시 개인형 이동장치 안전 조례' }];
  const got = await withEveryday('킥보드', [], async () => loose);
  assert.deepEqual(got.map((r) => r.mst), ['k']);
  const search = async (q) => (q === '개인형 이동장치'
    ? [{ mst: 'a', name: '가나시 개인형 이동장치 주차장 설치 조례' }, { mst: 'b', name: '가나시 개인형 이동장치 안전 조례' }]
    : [{ mst: 'c', name: '가나시 공영주차장 조례' }, { mst: 'a', name: '가나시 개인형 이동장치 주차장 설치 조례' }]);
  assert.deepEqual((await withEveryday('전동 킥보드 주차', [], search)).map((r) => r.mst), ['a']);
  // 나머지 낱말(“안전”)을 담은 것을 앞에
  assert.deepEqual((await withEveryday('킥보드 안전', [], search)).map((r) => r.mst), ['b']);
});
