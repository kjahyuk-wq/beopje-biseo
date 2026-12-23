// 조문 구조 읽기 — 법제처 저장본의 실제 조문에서 항·호·목이 잘못 잘리거나 사라지던 것 (2026. 12. 22.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArticle } from '../src/ordinance/structure.js';
import { validateEdits, applyEdits } from '../src/ordinance/edits.js';
import { buildAmendment, buildCompareRows, selfCheck } from '../src/ordinance/render.js';

const st = (...arts) => {
  const articles = arts.map(([jo, joSub, text]) => parseArticle({ jo, joSub, text }, { glued: true }));
  const units = articles.flatMap((a) => a.units);
  return { name: '가상시 시험 조례', articles, units, byKey: new Map(units.map((u) => [u.key, u])) };
};
const textOf = (s, key) => s.byKey.get(key)?.text;
const run = (s, edits) => {
  const v = validateEdits(s, edits);
  const applied = applyEdits(s, v.ok);
  const lines = buildAmendment(s.name, applied), rows = buildCompareRows(applied);
  return { v, applied, lines, rows, check: selfCheck(lines, rows).check };
};

test('나목 끝의 “…말한다.”를 다목으로 자르지 않는다 (대전 사회적경제 육성 및 지원 조례 제2조제5호)', () => {
  const s = st([2, 0, '제2조(정의) 이 조례에서 사용하는 용어의 뜻은 다음과 같다.1. “사회적 가치”란 다음 각 목의 활동을 말한다.가. 재난과 사고로부터 안전한 근로ㆍ생활환경의 유지나. 취약계층(「사회적기업 육성법」 제2조제2호에 따른 취약계층을 말한다. 이하 같다)의 고용기회 증진다. 지역경제의 활성화']);
  assert.match(textOf(s, '제2조제1호나목'), /취약계층을 말한다\. 이하 같다\)의 고용기회 증진$/);
  assert.equal(textOf(s, '제2조제1호다목'), '지역경제의 활성화');
  // 바깥 문장이 “한다.”로 끝나고 다목이 바로 이어지는 꼴도
  const t = st([6, 0, '제6조(표시) 다음과 같다.1. 간판은 다음과 같이 한다.가. 1개만 표시한다.나. 합계면적은 20제곱미터 이내여야 한다.다. 세로크기는 50센티미터 이내로 한다.']);
  assert.equal(textOf(t, '제6조제1호나목'), '합계면적은 20제곱미터 이내여야 한다.');
  assert.equal(textOf(t, '제6조제1호다목'), '세로크기는 50센티미터 이내로 한다.');
});

test('목이 둘뿐인 호에 빈 다목이 생기지 않아 다목을 새로 둘 수 있다 (대전 서구 재난 및 안전관리 기본 조례 제25조)', () => {
  const s = st([25, 0, '제25조(운영) 다음 각 호와 같다.1. 비상단계가. 자연재난: 별표 4와 같다.나. 사회재난: 업무ㆍ역할은 각각 별표 5, 별표 6과 같다.']);
  assert.equal(s.byKey.has('제25조제1호다목'), false);
  assert.equal(textOf(s, '제25조제1호나목'), '사회재난: 업무ㆍ역할은 각각 별표 5, 별표 6과 같다.');
  const r = run(s, [{ type: 'insert', target: '제25조제1호다목', text: '복합재난: 별표 7과 같다.' }]);
  assert.deepEqual(r.v.errors, []);
  assert.equal(r.lines[1], '제25조제1호에 다목을 다음과 같이 신설한다.');
});

test('이름말로 끝나는 나목(“권한”, “신청기한”) 뒤의 다목은 그대로 나눈다', () => {
  for (const w of ['위원장의 권한', '신청기한', '이용제한']) {
    const s = st([3, 0, `제3조(내용) 다음과 같다.1. 다음 각 목의 사항가. 목적나. ${w}다. 그 밖의 사항`]);
    assert.equal(textOf(s, '제3조제1호나목'), w);
    assert.equal(textOf(s, '제3조제1호다목'), '그 밖의 사항');
  }
});

test('① 없이 본문 다음에 ②가 오는 조도 항으로 나눈다 (대전 장애인 최적관람석 조례 제3조, 아동친화도시 조성 조례 제7조)', () => {
  const s = st(
    [3, 0, '제3조(시장의 책무) 시장은 시책을 마련하여야 한다.②  시장은 장애유형을 고려하여야 한다.③  시장은 설치계획을 반영하여야 한다.'],
    [7, 0, '제7조(아동참여위원회) 시장은 다음 각 호의 기능을 수행하는 위원회를 둔다.1. 의견 수렴2. 그 밖에 필요한 사항② 위원회는 아동으로 구성한다.③ 필요한 사항은 시장이 따로 정한다.'],
  );
  assert.deepEqual(s.articles[0].units.map((u) => u.key), ['제3조', '제3조제2항', '제3조제3항']);
  assert.equal(textOf(s, '제3조'), '시장은 시책을 마련하여야 한다.');
  assert.deepEqual(s.articles[1].units.map((u) => u.key), ['제7조', '제7조제1호', '제7조제2호', '제7조제2항', '제7조제3항']);
  assert.equal(textOf(s, '제7조제2호'), '그 밖에 필요한 사항');
  const r = run(s, [
    { type: 'replace', target: '제3조제2항', find: '고려하여야', replace: '반영하여야' },
    { type: 'insert', target: '제7조제4항', text: '위원의 임기는 1년으로 한다.' },
  ]);
  assert.deepEqual(r.v.errors, []);
  assert.deepEqual(r.lines.slice(1), ['제3조제2항 중 “고려하여야”를 “반영하여야”로 한다.', '제7조에 제4항을 다음과 같이 신설한다.', '  ④ 위원의 임기는 1년으로 한다.']);
  assert.deepEqual(r.check.issues.filter((x) => x.level === 'error'), []);
});

test('본문 속 원문자(“②와 같다”)는 항으로 나누지 않는다', () => {
  const s = st([5, 0, '제5조(산정) 금액은 별표의 ②와 같다. 위 ②항에 따른다.']);
  assert.deepEqual(s.articles[0].units.map((u) => u.key), ['제5조']);
});

test('앞 호가 숫자로 끝나 붙어 온 호 번호를 나눈다 (대전 건축 조례 제34조제2항, 보은군 군계획 조례 제31조)', () => {
  const s = st(
    [34, 0, '제34조(공개 공지) 다음 각 호의 비율 이상으로 확보하여야 한다.1. 문화 및 집회시설: 100분의 82. 업무시설, 숙박시설: 100분의 5'],
    [35, 0, `제35조(건축 제한) 다음과 같다.${Array.from({ length: 21 }, (_, i) => `${i + 1}. 제${i + 1}지역의 건축물: 별표 ${i + 1}`).join('')}`],
    [36, 0, '제36조(비율) 다음과 같다.1. 다음 각 목의 비율가. 1층은 3분의 2나. 2층은 2분의 1다. 3층은 3분의 1'],
  );
  assert.equal(textOf(s, '제34조제1호'), '문화 및 집회시설: 100분의 8');
  assert.equal(textOf(s, '제34조제2호'), '업무시설, 숙박시설: 100분의 5');
  assert.equal(textOf(s, '제35조제19호'), '제19지역의 건축물: 별표 19');
  assert.equal(textOf(s, '제35조제21호'), '제21지역의 건축물: 별표 21');
  assert.deepEqual(s.articles[2].units.slice(2).map((u) => u.text), ['1층은 3분의 2', '2층은 2분의 1', '3층은 3분의 1']);
  // 제2호를 지울 수 있고, 새 호는 제3호로
  const r = run(s, [{ type: 'delete', target: '제34조제2호' }]);
  assert.deepEqual(r.v.errors, []);
  assert.equal(r.lines[1], '제34조제2호를 삭제한다.');
  assert.deepEqual(r.check.issues.filter((x) => x.level === 'error'), []);
});

test('숫자로 끝난 문장 뒤의 단서는 호로 나누지 않는다', () => {
  const s = st([4, 0, '제4조(요율) 다음과 같다.1. 감면율은 100분의 12. 다만, 예외로 한다.']);
  assert.deepEqual(s.articles[0].units.map((u) => u.key), ['제4조', '제4조제1호']);
});

test('원문의 “② <삭제 …>”가 번호만 남아 오면 삭제된 항으로 읽는다 (대전 시내버스 준공영제 운영 조례 제12조)', () => {
  // 법제처 응답의 “<삭제 2025.8.8.>”는 태그를 지울 때 함께 지워져 “②  ③ …”으로 온다
  const s = st([12, 0, '제12조(제재)① 시장은 조치를 하여야 한다.1. 차감2. 3. 제외②  ③ 시장은 성과금을 차등 배분할 수 있다.']);
  assert.equal(s.byKey.get('제12조제2항').deleted, true);
  assert.equal(textOf(s, '제12조제2항'), '삭제');
  assert.equal(s.byKey.get('제12조제1항제2호').deleted, true);
  assert.ok(!s.byKey.get('제12조제1항').deleted); // 딸린 호가 있는 항은 그대로
  const r = run(s, [{ type: 'delete', target: '제12조제2항' }]);
  assert.match(r.v.errors[0].message, /이미 삭제된/);
  // 항 전체를 없애는 조 고쳐 쓰기의 현행 칸에도 “② 삭제”로 싣는다
  const w = run(s, [{ type: 'rewrite', target: '제12조', text: '시장은 조치할 수 있다.' }]);
  assert.ok(w.rows[0][0].some((x) => x.trim() === '② 삭제'));
});

test('딸린 호만 있는 항(“① 1. …”)은 삭제된 자리가 아니다', () => {
  const s = st([2, 0, '제2조(정의)① 1. 가나다2. 라마바② 다음과 같다.']);
  assert.ok(!s.byKey.get('제2조제1항').deleted);
});
