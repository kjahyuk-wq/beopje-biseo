import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { everydayTerms, withEveryday, checkTable, TABLE, OUR_CALL } from '../src/law/everyday.js';
import { everydayNote, ro } from '../public/everyday-note.js';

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

// ── 낱말 사전을 data/로 옮기고 근거 조문을 적었다(2026. 12. 17.) ──

test('낱말 사전: data/everyday-words.json 한 파일, 형식에 맞고 낱말마다 근거 조문 또는 “우리 판단”', () => {
  assert.ok(fs.existsSync(new URL('../data/everyday-words.json', import.meta.url)));
  assert.ok(!fs.existsSync(new URL('../config/everyday-words.json', import.meta.url)), '사전은 한 곳에만');
  assert.deepEqual(checkTable(TABLE), []);
  assert.ok(TABLE.words.length >= 30, `낱말 ${TABLE.words.length}개`);
  for (const e of TABLE.words) assert.ok(e.basis === OUR_CALL || /^「[^」]+」\s*제\d+조/.test(e.basis), e.word);
  const basis = Object.fromEntries(TABLE.words.map((e) => [e.word, e.basis]));
  assert.match(basis['킥보드'], /^「도로교통법」 제2조제19호의2/);
  assert.equal(basis['쓰레기'], '「폐기물관리법」 제2조제1호');
  assert.equal(basis['따릉이'], OUR_CALL);
});

test('낱말 사전: 요청한 예 — 킥보드ㆍ전동휠 → 개인형 이동장치, 어린이집 → 보육시설, 길고양이 → 유기동물, 쓰레기 → 폐기물', () => {
  const to = (q) => everydayTerms(q).map((t) => t.to);
  assert.deepEqual(to('킥보드'), ['개인형 이동장치']);
  assert.deepEqual(to('전동휠'), ['개인형 이동장치']);
  assert.ok(to('어린이집').includes('보육시설'));
  assert.ok(to('길고양이 급식소').includes('유기동물'));
  assert.ok(!to('길고양이').includes('반려동물'), '“고양이”가 “길고양이” 안에서 또 잡히지 않는다');
  assert.deepEqual(to('쓰레기 투기'), ['폐기물']);
});

test('낱말 사전 형식 검사: 근거 빠짐ㆍ꼴이 틀린 근거ㆍ겹친 낱말ㆍ빈 용어를 잡는다', () => {
  const bad = checkTable({ words: [
    { word: '가', terms: ['나'] },
    { word: '다', terms: ['라'], basis: '도로교통법 제2조' },
    { word: '마', terms: ['바'], basis: OUR_CALL },
    { word: '마', terms: ['사'], basis: '「도로교통법」 제12조' },
    { word: '아', terms: [], basis: OUR_CALL },
  ] });
  assert.equal(bad.length, 4);
  assert.match(bad[0], /1번째\(가\).*basis/);
  assert.match(bad[1], /2번째\(다\).*basis/);
  assert.match(bad[2], /4번째\(마\).*두 번/);
  assert.match(bad[3], /5번째\(아\).*terms/);
  assert.deepEqual(checkTable({ words: [{ word: '스쿨존', terms: ['어린이 보호구역'], basis: '「도로교통법」 제12조' }] }), []);
  assert.deepEqual(checkTable({}), ['words 목록이 없습니다']);
});

test('화면 한 줄: “‘킥보드’ 대신 ‘개인형 이동장치’로도 찾았습니다”', () => {
  assert.equal(everydayNote([{ mst: '1', name: '가나시 주차장 조례' }]), '');
  assert.equal(everydayNote([]), '');
  assert.equal(everydayNote([{ mst: '1', name: '가' }, { mst: '2', name: '나', via: '개인형 이동장치', viaFrom: '킥보드' }, { mst: '3', name: '다', via: '개인형 이동장치', viaFrom: '킥보드' }]),
    '‘킥보드’ 대신 ‘개인형 이동장치’로도 찾았습니다');
  assert.equal(everydayNote([{ via: '개인형 이동장치', viaFrom: '킥보드' }, { via: '주차장', viaFrom: '주차' }]),
    '‘킥보드’ 대신 ‘개인형 이동장치’, ‘주차’ 대신 ‘주차장’으로도 찾았습니다');
  assert.equal(everydayNote([{ via: '보육시설', viaFrom: '어린이집' }, { via: '보육', viaFrom: '어린이집' }]), '‘어린이집’ 대신 ‘보육시설’ㆍ‘보육’으로도 찾았습니다');
  assert.equal(ro('폐기물'), '로'); // ㄹ 받침
  assert.equal(ro('노인'), '으로');
  assert.equal(ro('드론'), '으로');
  assert.equal(ro('공동주택'), '으로');
  assert.equal(ro('개인형 이동장치'), '로');
});

test('화면: 검색 목록은 한 줄 안내만 쓰고, 줄마다 붙던 “낱말로 찾음”은 뺐다', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /import \{ everydayNote \} from '\.\/everyday-note\.js';/);
  assert.match(app, /everydayNote\(suggestions\)/);
  assert.doesNotMatch(app, /낱말로 찾음/);
});
