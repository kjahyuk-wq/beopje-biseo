// 페이블 점검(의안 읽기ㆍ대조)에서 재현한 결함(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitBill, amendHead } from '../src/bill/sections.js';
import { readBill } from '../src/analyze.js';
import { validate } from '../src/opinion/ai-opinion.js';

const P = (...t) => t.map((text) => ({ type: 'para', text }));
const TB = (rows) => ({ type: 'table', rows: [[['현행'], ['개정안']], ...rows.map((r) => r.map((c) => c.split('\n')))] });
const issues = (amend, rows) => readBill(splitBill([...P('가나 조례 일부개정조례안', '가나 조례 일부를 다음과 같이 개정한다.', ...amend, '신ㆍ구조문대비표'), TB(rows)])).check.issues.filter((x) => x.level !== 'info').map((x) => `${x.level} ${x.title}`);
const S = '(생  략)', G = '(현행과 같음)', NEW = '<신  설>';
const head = [['제3조(대상) ① 대상은 다음 각 호와 같다.', '제3조(대상) ① ---------------.'], [`1. ${S}`, `1. ${G}`]];

test('마침표 없는 호의 단서 신설ㆍ삭제', () => {
  assert.deepEqual(issues(['제3조제1항제2호에 단서를 다음과 같이 신설한다.', '다만, 학생은 제외한다.'], [...head, ['2. 관내 청년 <단서 신설>', '2. -----. 다만, 학생은 제외한다.']]), []);
  assert.deepEqual(issues(['제3조제1항제2호 단서를 삭제한다.'], [...head, ['2. 관내 청년. 다만, 학생은 제외한다.', '2. 관내 청년 <단서 삭제>']]), []);
});

test('조 묶음 행ㆍ목 묶음 이동 행', () => {
  const a = ['제12조 중 “시장”을 “도지사”로 한다.'], r = ['제12조(위탁) 시장은 위탁한다.', '제12조(위탁) 도지사-------.'];
  assert.deepEqual(issues(a, [[`제3조 ∼ 제11조 ${S}`, `제3조 ∼ 제11조 ${G}`], r]), []);
  assert.deepEqual(issues(a, [[`제3조 ${S}`, `제3조 ${G}`], r]), []);
  assert.deepEqual(issues(['제9조부터 제11조까지를 각각 제10조부터 제12조까지로 하고, 제9조를 다음과 같이 신설한다.', '제9조(수당) 수당을 지급한다.'], [[NEW, '제9조(수당) 수당을 지급한다.'], [`제9조 ∼ 제11조 ${S}`, '제10조 ∼ 제12조 (현행 제9조부터 제11조까지와 같음)']]), []);
  assert.deepEqual(issues(['제2조제1호가목 및 나목을 각각 나목 및 다목으로 하고, 같은 호에 가목을 다음과 같이 신설한다.', '가. 청년센터'], [['제2조(정의) 뜻은 다음과 같다.', '제2조(정의) -------------.'], ['1. 다음 각 목의 것', '1. --------------'], [NEW, '가. 청년센터'], [`가.ㆍ나. ${S}`, '나.ㆍ다. (현행 가목 및 나목과 같음)']]), []);
});

test('틀린 표: 단서와 후단을 바꿔 적음, 고쳐 쓴 조의 글이 다름', () => {
  assert.ok(issues(['제5조제1항 후단을 삭제한다.'], [['제5조(지원) ① 시장은 지원한다. 다만, 예산이 없으면 그러하지 아니하다. 이 경우 미리 알려야 한다.', '제5조(지원) ① ---------. <단서 삭제> ------------.']]).some((x) => /^error/.test(x)));
  const rw = (w) => issues(['제6조를 다음과 같이 한다.', '제6조(회의) ① 회의는 정기회와 임시회로 구분한다.', '② 정기회는 연 2회 개최한다.'], [['제6조(회의) ① 회의는 연 1회 개최한다.', `제6조(회의) ① 회의는 정기회와 ${w}로 구분한다.`], ['② 정기회는 연 2회 개최한다.', `② ${G}`]]);
  assert.ok(rw('수시회').some((x) => /^error/.test(x)));
  assert.deepEqual(rw('임시회'), []);
});

test('본문이 “제3조에 따른 …로 한다.”로 시작하거나 지시가 줄바꿈으로 끊겨도 바르게 읽는다', () => {
  assert.deepEqual(issues(['제5조 각 호 외의 부분을 다음과 같이 한다.', '제3조에 따른 지원 대상은 다음 각 호의 어느 하나에 해당하는 자로 한다.'], [['제5조(대상) 지원 대상은 다음 각 호와 같다.', '제5조(대상) 제3조에 따른 지원 대상은 다음 각 호의 어느 하나에 해당하는 자로 한다.'], [`1.ㆍ2. ${S}`, `1.ㆍ2. ${G}`]]), []);
  assert.deepEqual(issues(['제4조에 제2항을 다음과 같이 신설한다.', '② 시장은 공개한다.', '제5조제1항 중 “시장”을 “도지사”로 하고,', '같은 조 제2항을 삭제한다.'], [[`제4조(공개) ① ${S}`, `제4조(공개) ① ${G}`], [NEW, '② 시장은 공개한다.'], ['제5조(지원) ① 시장은 지원할 수 있다.', '제5조(지원) ① 도지사----------.'], ['② 시장은 취소할 수 있다.', '<삭  제>']]), []);
});

test('일괄개정안은 법령마다 제 표와 대조하고, 부칙의 항 번호는 법령 이름에서 뗀다', () => {
  const make = (w) => readBill(splitBill([...P('제1조(가나 조례의 개정) 가나 조례 일부를 다음과 같이 개정한다.', '제3조 중 “시장”을 “도지사”로 한다.', '제2조(다라 조례의 개정) 다라 조례 일부를 다음과 같이 개정한다.', '제5조 중 “과장”을 “국장”으로 한다.', '신ㆍ구조문대비표'), TB([['제3조(책무) 시장은 돕는다.', '제3조(책무) 도지사------.']]), TB([['제5조(간사) 과장은 맡는다.', `제5조(간사) ${w}은 맡는다.`]])])).check.issues.filter((x) => x.level === 'error');
  assert.deepEqual(make('국장'), []);
  assert.match(make('실장')[0].title, /^「다라 조례」/);
  assert.equal(amendHead('제4조(다른 법률의 개정) ① 가나에 관한 법률 일부를 다음과 같이 개정한다.').lawName, '가나에 관한 법률');
});

test('AI 의견의 근거 번호는 적는 꼴이 달라도 읽는다', () => {
  const ev = { items: [{ id: 'B1' }], ordinances: [{ id: 'O1' }] };
  const f = (evidence) => validate({ data: { need_reply: true, summary: '요약', departments: [], opinions: [{ provision_ref: '안 제5조', provision_text: '글', revision: '글', reason: '까닭', category: '기타', confidence: '높음', evidence }] } }, ev);
  for (const e of [['B1 및 O1'], ['[B1] 안 제5조제1항', 'O1'], ['안 제5조(B1)', 'O1'], ['B01/O1']]) assert.deepEqual(f(e).opinions[0]?.evidence, ['B1', 'O1'], e.join());
  assert.equal(f(['B1, B9']).opinions.length, 0);
});
