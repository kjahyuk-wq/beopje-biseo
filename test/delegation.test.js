import test from 'node:test';
import assert from 'node:assert/strict';
import { appliesTo, delegationSentences, parseDelegationList } from '../src/delegation/index.js';
import { excelDate } from '../src/extract/xlsx.js';
import { resolveHome } from '../src/home.js';

const SIDO = '특별시ㆍ통합특별시ㆍ광역시ㆍ특별자치시ㆍ도ㆍ특별자치도';
const BOTH = `${SIDO}, 시ㆍ군ㆍ구`;

test('위임사항: 마련주체로 우리 기관 해당 여부', () => {
  const daejeon = resolveHome('대전광역시'), yuseong = resolveHome('대전광역시 유성구'), suwon = resolveHome('경기도 수원시');
  assert.equal(appliesTo(SIDO, daejeon), true);
  assert.equal(appliesTo(SIDO, yuseong), false);
  assert.equal(appliesTo(SIDO, suwon), false);
  assert.equal(appliesTo(BOTH, yuseong), true);
  assert.equal(appliesTo('시ㆍ군ㆍ구', daejeon), false);
  assert.equal(appliesTo('', daejeon), true); // 비어 있으면 해당으로
});

test('위임사항: 위임 문구 — “조례로 정하는” 문장만', () => {
  const s = delegationSentences('제50조(지원) ① 국가와 지방자치단체는 농어업회의소에 컨설팅 등의 지원을 할 수 있다. ② 지방자치단체는 조례로 정하는 바에 따라 예산의 범위에서 경비를 지원할 수 있다.');
  assert.deepEqual(s, ['② 지방자치단체는 조례로 정하는 바에 따라 예산의 범위에서 경비를 지원할 수 있다.']);
});

test('위임사항: 엑셀 날짜', () => {
  assert.equal(excelDate('46287'), '2026-09-22');
  assert.equal(excelDate('2026. 9. 22.'), '2026-09-22');
});

test('우리 기관: 조례 제명 머리 — 도 소속 시·군은 시·도 이름 없이', () => {
  assert.equal(resolveHome('경기도 수원시').ordPrefix, '수원시');
  assert.equal(resolveHome('대전광역시 유성구').ordPrefix, '대전광역시 유성구');
  assert.equal(resolveHome('대전광역시').ordPrefix, '대전광역시');
});

test('위임사항: 엑셀이 아닌 파일(.xls·csv를 이름만 바꾼 것, 깨진 파일)은 무엇을 해야 하는지 말해 준다 — zip 내부 오류 문구만 내지 않음', () => {
  assert.throws(() => parseDelegationList(Buffer.from('hello, not a zip')), /엑셀\(\.xlsx\) 파일로 읽을 수 없습니다.*다른 이름으로 저장/);
});
