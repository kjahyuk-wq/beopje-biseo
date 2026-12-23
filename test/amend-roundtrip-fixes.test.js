// 개정 지시 → 개정문·대비표 → 다시 적용(왕복 검사)에서 나온 것 (2026. 12. 22.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArticle } from '../src/ordinance/structure.js';
import { validateEdits, applyEdits } from '../src/ordinance/edits.js';
import { buildAmendment, buildCompareRows, selfCheck } from '../src/ordinance/render.js';
import { xmlEsc } from '../src/hwpx/package.js';
import { parseAmendment } from '../src/bill/amend-text.js';

const st = (...arts) => {
  const articles = arts.map(([jo, text]) => parseArticle({ jo, joSub: 0, text }));
  const units = articles.flatMap((a) => a.units);
  return { name: '가상시 시험 조례', articles, units, byKey: new Map(units.map((u) => [u.key, u])) };
};
const run = (s, edits) => {
  const v = validateEdits(s, edits);
  const applied = applyEdits(s, v.ok);
  const lines = buildAmendment(s.name, applied), rows = buildCompareRows(applied);
  return { errors: v.errors.map((e) => e.message), text: lines.slice(1), rows, issues: selfCheck(lines, rows).check.issues.map((i) => i.title) };
};
const rep = (target, find, replace) => ({ type: 'replace', target, find, replace });
const BASE = [5, '제5조(지원) ① 시장은 지원한다.② 시장은 정한다. 다만, 군수는 그러하지 아니하다.③ 시장은 따로 정한다.'];

test('새 제목이 괄호로 끝나도 끝 괄호가 사라지지 않는다 — “설치(운영)”', () => {
  const r = run(st(BASE), [{ type: 'title', target: '제5조', replace: '설치(운영)' }]);
  assert.deepEqual(r.text, ['제5조의 제목 “(지원)”을 “(설치(운영))”으로 한다.']);
  assert.deepEqual(r.issues, []);
  // 제목을 통째로 싼 괄호는 전처럼 뗀다
  assert.deepEqual(run(st(BASE), [{ type: 'title', target: '제5조', replace: '(감면 등)' }]).text, ['제5조의 제목 “(지원)”을 “(감면 등)”으로 한다.']);
});

test('지우는 항에 호를 새로 두거나 고쳐 쓰는 항의 글자를 바꾸는 지시는 멈추지 않고 이유를 붙여 거부한다', () => {
  const a = run(st(BASE), [{ type: 'delete', target: '제5조제1항' }, { type: 'insert', target: '제5조제1항제1호', text: '첫 호' }]);
  assert.match(a.errors[0], /제5조제1항을 삭제하는 지시가 함께 있어 제5조제1항제1호 지시는/);
  assert.deepEqual(a.text, ['제5조제1항을 삭제한다.']);
  const b = run(st(BASE), [{ type: 'rewrite', target: '제5조제1항', text: '새 글이다.' }, rep('제5조제1항', '시장', '구청장')]);
  assert.match(b.errors[0], /다음과 같이 고쳐 쓰는 지시가 함께 있습니다/);
  assert.equal(b.text[0], '제5조제1항을 다음과 같이 한다.');
  const c = run(st(BASE), [rep('제5조제1항', '시장', '구청장'), { type: 'delete', target: '제5조제1항' }]);
  assert.equal(c.errors.length, 1);
  assert.deepEqual(c.text, ['제5조제1항을 삭제한다.']);
});

test('똑같은 지시가 두 번 오면 한 번만 적는다', () => {
  const tail = rep('제5조제1항', '지원한다.', '지원한다. 다만, 예외로 한다.');
  const r = run(st(BASE), [tail, { ...tail }, { type: 'delete', target: '제5조제3항' }, { type: 'delete', target: '제5조제3항' }]);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.text.map((l) => l.trim()), ['제5조제1항에 단서를 다음과 같이 신설하고, 같은 조 제3항을 삭제한다.', '다만, 예외로 한다.']);
  assert.deepEqual(r.issues, []);
});

test('같은 글로 바꾸는 지시(“시장”을 “시장”으로)는 거부한다', () => {
  const r = run(st(BASE), [rep('제5조제1항', '시장', '시장')]);
  assert.match(r.errors[0], /같은 글로 바꾸는 지시/);
  assert.deepEqual(r.text, []);
});

test('본문 끝에서 단서로 걸친 글을 바꾸면 “본문 중”이라 적지 않는다', () => {
  const r = run(st(BASE), [rep('제5조제2항', '다만, ', '')]);
  assert.deepEqual(r.text, ['제5조제2항 중 “정한다. 다만,”을 “정한다.”로 한다.']);
});

test('단서ㆍ후단 고쳐 쓰기ㆍ신설이 다른 지시와 함께 있어도 멀쩡한 대비표를 다르다고 하지 않는다', () => {
  const s = st([9, '제9조(운영) 시장은 운영한다. 이 경우 미리 협의한다.'], [10, '제10조(대장) 시장은 기록한다.']);
  const a = run(s, [rep('제9조', '시장은', '군수는'), rep('제9조', '이 경우 미리 협의한다.', '이 경우 따로 정한다.')]);
  assert.equal(a.text[0], '제9조 전단 중 “시장은”을 “군수는”으로 하고, 같은 조 후단을 다음과 같이 한다.');
  assert.deepEqual(a.issues, []);
  // 항이 없던 조를 제1항으로 하면서 단서를 새로 두거나 후단을 고쳐 쓸 때
  assert.deepEqual(run(s, [rep('제10조', '기록한다.', '기록한다. 다만, 예외로 한다.'), { type: 'insert', target: '제10조제2항', text: '새 항이다.' }]).issues, []);
  assert.deepEqual(run(s, [rep('제9조', '이 경우 미리 협의한다.', '이 경우 따로 정한다.'), { type: 'insert', target: '제9조제2항', text: '새 항이다.' }]).issues, []);
});

test('단서ㆍ후단 고쳐 쓰기의 새 글이 대비표와 정말 다르면 오류로 잡는다', () => {
  const s = st([9, '제9조(운영) 시장은 운영한다. 이 경우 미리 협의한다.']);
  const applied = applyEdits(s, validateEdits(s, [rep('제9조', '시장은', '군수는'), rep('제9조', '이 경우 미리 협의한다.', '이 경우 따로 정한다.')]).ok);
  const lines = buildAmendment(s.name, applied).map((l) => l.replace('따로 정한다', '아무나 한다'));
  assert.ok(selfCheck(lines, buildCompareRows(applied)).check.issues.some((i) => i.level === 'error'));
});

test('신설한 호와 고쳐 쓴 항의 딸린 호가 한 지시에 있어도 본문을 제자리에 나눠 준다', () => {
  const sub = '다음 각 호와 같다.\n1. 하나\n2. 둘\n3. 셋';
  for (const [ho, hang] of [['제5조제1항제1호', '제5조제3항'], ['제5조제3항제1호', '제5조제1항']]) {
    const r = run(st(BASE), [{ type: 'insert', target: ho, text: '첫 호' }, { type: 'rewrite', target: hang, text: sub }]);
    assert.deepEqual(r.issues, []);
    const ops = parseAmendment(r.text).ops;
    assert.deepEqual(ops.find((o) => o.type === 'insert').body, ['1. 첫 호']);
    assert.equal(ops.find((o) => o.type === 'rewrite').body.length, 4);
  }
});

test('“다만, …” 줄은 단서를 신설하는 지시의 본문이다 — 앞의 제1호 글로 붙지 않는다', () => {
  const { ops } = parseAmendment(['제5조제1항에 제1호를 다음과 같이 신설하고, 같은 조 제2항에 단서를 다음과 같이 신설한다.', '1. 첫 호', '다만, 예외로 한다.']);
  assert.deepEqual(ops.map((o) => o.body), [['1. 첫 호'], ['다만, 예외로 한다.']]);
});

test('“제1항, 제2항 본문 및 제3항 중”처럼 가운데 자리에 본문ㆍ단서가 붙은 지시를 읽는다', () => {
  const r = run(st(BASE), [rep('제5조', '시장', '구청장')]);
  assert.deepEqual(r.text, ['제5조제1항, 제2항 본문 및 제3항 중 “시장”을 각각 “구청장”으로 한다.']);
  assert.deepEqual(r.issues, []);
  // 조 제목에도 같은 말이 있어 “제목 외의 부분 본문”이라 적을 때
  const t = run(st([9, '제9조(시장 등급) 시장은 운영한다. 다만, 군수는 협의할 수 있다.']), [rep('제9조', '시장', '구청장'), rep('제9조', '있다.', '없다.')]);
  assert.match(t.text[0], /제목 외의 부분 본문 중/);
  assert.deepEqual(t.issues, []);
});

test('항이 없던 조에 제1호와 (호가 딸린) 제2항을 함께 새로 두어도 제2항의 호를 제1호 밑에 되풀이하지 않는다', () => {
  const r = run(st([3, '제3조(책무) 시장은 시책을 시행하여야 한다.']), [{ type: 'insert', target: '제3조제2항', text: '다음 각 호와 같다.\n1. 첫째\n2. 둘째' }, { type: 'insert', target: '제3조제1호', text: '첫 호' }]);
  assert.deepEqual(r.text.slice(1).map((l) => l.trim()), ['1. 첫 호', '② 다음 각 호와 같다.', '1. 첫째', '2. 둘째']);
  assert.equal(r.rows.flat(2).filter((l) => /1\. 첫째/.test(l)).length, 1);
});

test('“삭제 (2007.12.18)”, “삭제 [장 신설 …]”, “삭제 ① 삭제 1. 삭제”로 적힌 조도 삭제된 조로 읽는다', () => {
  // 음성군 공유재산 관리 조례 제29조, 충북 노사관계 발전 지원 조례 제18조, 충북 녹색제품 구매촉진조례 제10조, 괴산군 군계획 조례 제10조
  for (const t of ['제10조 삭제 (2007.12.18)', '제10조 삭제 [장 신설 2024.4.5.]', '제10조 삭제 ① 삭제 1. 삭제 2. 삭제 ② 삭제', '제10조 삭제(2014.10.31. 조례 제2165호)']) {
    const s = st([10, t]);
    assert.equal(s.articles[0].deleted, true, t);
    assert.equal(s.articles[0].title, '');
    assert.match(run(s, [{ type: 'rewrite', target: '제10조', text: '① 첫 항이다.\n② 둘째 항이다.' }]).errors[0], /이미 삭제된 조문/);
  }
  // “삭제”로 시작해도 글이 있으면 살아 있는 조다
  assert.equal(st([10, '제10조(기록) 삭제 요청을 받으면 지운다.']).articles[0].deleted, false);
});

test('쌍점으로 끝나는 호(“1. 당연직 위원 :”)의 줄표를 바뀐 글로 읽지 않는다 (괴산군 외국인주민 및 다문화가족 지원 조례 제8조제4항)', () => {
  const r = run(st([8, '제8조(위원) 위원은 다음과 같다.1. 당연직 위원 :가. 부군수나. 과장다. 서장2. 위촉직']), [{ type: 'delete', target: '제8조제1호가목' }]);
  assert.ok(r.rows.flat(2).some((l) => /1\. -+:$/.test(l)));
  assert.deepEqual(r.issues, []);
});

test('이웃한 글자를 따로 고쳐 찾을 글이 겹치면 한 쌍으로 합친다 (대전 지방보조금지원 표지판 설치 조례 제9조 꼴)', () => {
  const s = st([9, '제9조(비용) 표지판의 설치비용은 보조사업자가 부담한다.']);
  const r = run(s, [rep('제9조', '설치비용은 ', ''), rep('제9조', '보조사업자가 ', '')]);
  assert.deepEqual(r.text, ['제9조 중 “표지판의 설치비용은 보조사업자가”를 “표지판의”로 한다.']);
  assert.deepEqual(r.issues, []);
  // 겹치지 않는 바꾸기는 전처럼 따로 적는다
  assert.deepEqual(run(s, [rep('제9조', '표지판의', '간판의'), rep('제9조', '부담한다', '낸다')]).text, ['제9조 중 “표지판”을 “간판”으로, “부담한다”를 “낸다”로 한다.']);
});

test('붙여 넣은 글의 줄 나눔 글자(U+000B)가 섞여도 한글 파일 XML이 깨지지 않는다', () => {
  assert.equal(xmlEsc('가\u000b나 R&D <다>\u0001'), '가 나 R&amp;D &lt;다&gt;');
  assert.equal(xmlEsc('\ud800가😀\n나\t'), '가😀\n나\t');
});
