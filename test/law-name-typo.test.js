// 가운뎃점 글꼴 차이와 한두 글자 오기로 적은 법령 이름 (2026. 12. 24.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { citedLaws, evenDots } from '../src/impact/citations.js';
import { typoLaws } from '../src/law/api.js';
import { fixFor } from '../src/checkup/fix.js';

const ord = (...texts) => ({ name: '시험 조례', articles: texts.map((text, i) => ({ label: `제${i + 1}조`, title: '', text })) });

test('가운뎃점 자리에 다른 글자를 쓴 이름은 같은 법으로 읽는다', () => {
  for (const c of ['･', '・', '⋅', '⸱', '․', '．', '\uF09E', '\uF0A0']) {
    const [x] = citedLaws(ord(`「초${c}중등교육법」 제2조에 따른 학교`));
    assert.equal(x.name, '초ㆍ중등교육법', c);
    assert.equal(x.locs[0].jo, 2);
  }
  assert.equal(evenDots('제3조．'), '제3조．'); // 문장 끝 마침표는 그대로
});

test('“「규정」으로 표기한다”는 행정규칙 인용이 아니다', () => {
  assert.equal(citedLaws(ord('3. “훈령”이란 명령을 말하며, 이를 「규정」으로 표기한다.', '4. “예규”는 이를 「지침」으로 표기한다.')).length, 0);
  assert.equal(citedLaws(ord('「보조금 관리 규정」으로 표기한다.')).length, 1);
});

test('한두 글자 잘못 적은 법령 이름은 같은 기관이 인용한 이름에서 후보를 찾는다', () => {
  const known = ['공무원연금법', '영유아보육법', '유아교육법', '대기환경보전법', '하천법', '상법', '지방세법', '여객자동차 운수사업법 시행규칙', '여객자동차 운수사업법'];
  const names = (n) => typoLaws(n, known).map((x) => x.name);
  assert.deepEqual(names('공무원연급법'), ['공무원연금법']);
  assert.deepEqual(names('대기환경보존법'), ['대기환경보전법']);
  assert.deepEqual(names('영유아교육법').sort(), ['영유아보육법', '유아교육법']);
  assert.deepEqual(names('여객자동차운송사업법 시행규칙'), ['여객자동차 운수사업법 시행규칙']); // 시행규칙은 시행규칙끼리
  for (const n of ['소하천법', '상속법', '지방세법령', '공무원연금법', '토지구획정리사업법']) assert.deepEqual(names(n), [], n); // 짧은 이름은 엉뚱한 법과 닮는다
});

test('글자로 찾은 후보는 자동으로 고치지 않는다', () => {
  const similar = typoLaws('영유아교육법', ['유아교육법', '영유아보육법']);
  assert.equal(fixFor({ type: 'notFound', law: '영유아교육법', similar }), null);
});
