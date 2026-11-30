// 샘플 파일 없이 돌아가는 테스트 — 실제 의안에서 가져온 문장을 합성 대비표와 맞춰 본다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAmendment, parseInstruction } from '../src/bill/amend-text.js';
import { parseCompareTables, dashLiterals } from '../src/bill/compare-table.js';
import { verifyBill } from '../src/bill/verify.js';
import { locKey, parseLocAt } from '../src/bill/location.js';

const HEADER = [['현      행'], ['개   정   안']];
const table = (...rows) => [{ rows: [HEADER, ...rows.map(([o, n]) => [o.split('\n'), n.split('\n')])] }];
const check = (lines, tbl) => verifyBill(parseAmendment(lines), parseCompareTables(tbl));
const ops = (line) => parseInstruction(line).ops.map((o) => [o.type, locKey(o.loc), o.part ?? null, o.to ? locKey(o.to) : null]);

test('목 문자는 14자만 — "제목"의 "제"를 목으로 읽지 않는다', () => {
  const r = parseLocAt('같은 조 제목 외의 부분을', { jo: 7 });
  assert.equal(r.len, '같은 조'.length);
});

test('개정문: 같은 조·같은 항 문맥과 한 절에 문구 쌍 여러 개', () => {
  assert.deepEqual(ops('제15조제4항 각 호 외의 부분 중 “다음 각 호의 경우를 제외하고는 제1항”을 “제1항”으로, “1일에 4시간, 1개월”을 “1개월”로 하고, 같은 항 각 호 외의 부분에 단서를 다음과 같이 신설한다.'), [
    ['replace', '제15조제4항', '각 호 외의 부분', null],
    ['insert', '제15조제4항', '단서', null],
  ]);
});

test('개정문: 제목 변경 · 제목 외의 부분 이동 · 항 신설', () => {
  assert.deepEqual(ops('제7조의 제목 “(업무의 위탁)”을 “(권한 또는 업무의 위임ㆍ위탁)”으로 하고, 같은 조 제목 외의 부분을 제2항으로 하며, 같은 조에 제1항을 다음과 같이 신설한다.'), [
    ['replace', '제7조', '제목', null],
    ['move', '제7조', '제목 외의 부분', '제7조제2항'],
    ['insert', '제7조제1항', null, null],
  ]);
});

test('개정문: 호 이동 후 같은 항에 신설', () => {
  assert.deepEqual(ops('제3조제2항제8호를 제9호로 하고 같은 항에 제8호를 다음과 같이 신설한다.'), [
    ['move', '제3조제2항제8호', null, '제3조제2항제9호'],
    ['insert', '제3조제2항제8호', null, null],
  ]);
});

test('개정문: 이동한 항에 위치 없이 이어지는 문구 개정', () => {
  const r = ops('제25조제14항을 삭제하고, 같은 조 제15항을 제14항으로 하며, “제14항에 따른 신고가 있는”을 “모두 신고를 하는”으로 하고, 같은 항에 단서를 다음과 같이 신설한다.');
  assert.deepEqual(r, [
    ['delete', '제25조제14항', null, null],
    ['move', '제25조제15항', null, '제25조제14항'],
    ['replace', '제25조제14항', null, null],
    ['insert', '제25조제14항', '단서', null],
  ]);
});

test('개정문: 시행 전 개정법률을 다시 고치는 지시', () => {
  const r = parseInstruction('법률 제21238호 의료법 일부개정법률 제92조제2항제1호의2를 다음과 같이 하고, 같은 항에 제1호의4를 다음과 같이 신설한다.').ops;
  assert.equal(r[0].type, 'rewrite');
  assert.equal(locKey(r[1].loc), '[법률 제21238호 의료법 일부개정법률] 제92조제2항제1호의4');
});

test('인용부호 안의 인용부호', () => {
  const [op] = parseInstruction('제2조 중 “센터(이하 “센터”라 한다)”를 “지원센터(이하 “센터”라 한다)”로 한다.').ops;
  assert.deepEqual(op.pairs, [['센터(이하 “센터”라 한다)', '지원센터(이하 “센터”라 한다)']]);
});

test('대시 사이 글자 추출', () => {
  assert.deepEqual(dashLiterals('④ 제1항-------------- 1개월---------. 다만, 초과할 수 있다.'), ['④ 제1항', '1개월', '. 다만, 초과할 수 있다.']);
});

const SUDANG = {
  lines: [
    '제15조제4항 각 호 외의 부분 중 “다음 각 호의 경우를 제외하고는 제1항”을 “제1항”으로, “1일에 4시간, 1개월”을 “1개월”로 하고, 같은 항 각 호 외의 부분에 단서를 다음과 같이 신설한다.',
    '  다만, 다음 각 호의 어느 하나에 해당하는 경우에는 1개월에 57시간을 초과할 수 있다.',
  ],
  rows: [
    ['제15조(시간외근무수당) ① ∼ ③ (생  략)', '제15조(시간외근무수당) ① ∼ ③ (현행과 같음)'],
    ['  ④ 다음 각 호의 경우를 제외하고는 제1항에 따른 시간외근무수당이 지급되는 근무명령 시간은 1일에 4시간, 1개월에 57시간을 초과할 수 없다. <단서 신설>',
     '  ④ 제1항------------------ 1개월------------. 다만, 다음 각 호의 어느 하나에 해당하는 경우에는 1개월에 57시간을 초과할 수 있다.'],
  ],
};

test('대조: 개정문을 현행에 적용하면 대비표 개정안과 맞는다', () => {
  const r = check(SUDANG.lines, table(...SUDANG.rows));
  assert.equal(r.summary.errors, 0);
  assert.deepEqual(r.opStatus.map((s) => s.status), ['ok', 'ok']);
});

test('대조: 개정문의 바꿀 문구가 현행에 없으면 오류', () => {
  const lines = [SUDANG.lines[0].replace('1일에 4시간', '1일에 5시간'), SUDANG.lines[1]];
  const r = check(lines, table(...SUDANG.rows));
  assert.ok(r.issues.some((x) => x.level === 'error' && /현행에 없습니다/.test(x.title)));
});

test('대조: 대비표 개정안에만 있는 글자는 오류', () => {
  const rows = [SUDANG.rows[0], [SUDANG.rows[1][0], SUDANG.rows[1][1].replace('1개월----', '2개월----')]];
  const r = check(SUDANG.lines, table(...rows));
  assert.ok(r.issues.some((x) => x.level === 'error' && /적용한 결과가 대비표 개정안과 다릅니다/.test(x.title)));
});

test('대조: 대비표에만 있는 변경은 누락으로 보고', () => {
  const rows = [...SUDANG.rows, ['  ⑦ 지급실태를 점검한다.', '  ⑦ ------- 매년 ----.']];
  const r = check(SUDANG.lines, table(...rows));
  assert.ok(r.issues.some((x) => /대비표에만 있는 변경/.test(x.title)));
});

test('대조: 신설 본문 한 글자 차이를 글자 단위로 짚는다', () => {
  const lines = ['제11조의2를 다음과 같이 신설한다.', '제11조의2(센터) ① 법무부장관은 센터가 다음 각 호의 어느 하나에 해당하는 경우에는 지정을 취소할 수 있다.'];
  const r = check(lines, table(['<신  설>', '제11조의2(센터) ① 법무부장관은 센터가 다음 각 호의 어느 하나에 해당하는 경우에 지정을 취소할 수 있다.']));
  const x = r.issues.find((i) => i.diff);
  assert.ok(x);
  assert.deepEqual(x.diff.filter((s) => s.t !== 'eq'), [{ t: 'del', s: '는' }]);
});

test('문구 점검: 깨진 옛한글 자모와 “대통령으로 정하는”', () => {
  const lines = ['제3조를 다음과 같이 신설한다.', '제3조(위임) ① 제2항에 따ᄅᆞ 필요한 사항은 대통령으로 정한다.'];
  const r = check(lines, table(['<신  설>', '제3조(위임) ① 제2항에 따ᄅᆞ 필요한 사항은 대통령으로 정한다.']));
  assert.ok(r.issues.some((x) => /깨진 글자/.test(x.title)));
  assert.ok(r.issues.some((x) => /대통령령으로/.test(x.title)));
  assert.ok(r.issues.some((x) => /없는 항\(제2항\)/.test(x.title)));
});

test('대조: 제목 변경 + 번호 이동 + 항 신설이 한 행에', () => {
  const lines = [
    '제7조의 제목 “(업무의 위탁)”을 “(권한 또는 업무의 위임ㆍ위탁)”으로 하고, 같은 조 제목 외의 부분을 제2항으로 하며, 같은 조에 제1항을 다음과 같이 신설한다.',
    '  ① 이 법에 따른 권한은 그 일부를 시장에게 위임할 수 있다.',
  ];
  const r = check(lines, table(
    ['제7조(업무의 위탁) <신  설>', '제7조(권한 또는 업무의 위임ㆍ위탁) ① 이 법에 따른 권한은 그 일부를 시장에게 위임할 수 있다.'],
    ['  (생  략)', '  ② (현행 제목 외의 부분과 같음)'],
  ));
  assert.equal(r.summary.errors, 0);
  assert.deepEqual(r.opStatus.map((s) => s.status), ['ok', 'ok', 'ok']);
});

test('개정문: 흔한 문형 — 다음에 신설·각각 삭제·짧은 두 번째 위치·범위·범위 이동', () => {
  const ops = (s) => parseInstruction(s).ops.map((o) => `${o.type} ${o.loc ? locKey(o.loc) : ''}${o.to ? '→' + locKey(o.to) : ''}`);
  assert.deepEqual(ops('제8조 다음에 제8조의2를 다음과 같이 신설한다.'), ['insert 제8조의2']);
  assert.deepEqual(ops('제3조제1항제3호 다음에 제3호의2를 다음과 같이 신설한다.'), ['insert 제3조제1항제3호의2']);
  assert.deepEqual(ops('제3조제2항 및 제3항을 각각 삭제한다.'), ['delete 제3조제2항', 'delete 제3조제3항']);
  assert.deepEqual(ops('제5조제1항 및 제2항 중 “A”를 각각 “B”로 한다.'), ['replace 제5조제1항', 'replace 제5조제2항']);
  assert.deepEqual(ops('제12조부터 제14조까지를 각각 삭제한다.'), ['delete 제12조', 'delete 제13조', 'delete 제14조']);
  assert.deepEqual(ops('제10조부터 제12조까지 및 제15조를 각각 삭제한다.'), ['delete 제10조', 'delete 제11조', 'delete 제12조', 'delete 제15조']);
  assert.deepEqual(ops('제7조에 제3항 및 제4항을 각각 다음과 같이 신설한다.'), ['insert 제7조제3항', 'insert 제7조제4항']);
  // 범위 이동은 뒤에서부터 (번호가 겹치지 않게), 이어지는 절은 제대로
  assert.deepEqual(ops('제5조제2항부터 제4항까지를 각각 제3항부터 제5항까지로 하고, 같은 조에 제2항을 다음과 같이 신설한다.'),
    ['move 제5조제4항→제5조제5항', 'move 제5조제3항→제5조제4항', 'move 제5조제2항→제5조제3항', 'insert 제5조제2항']);
  assert.deepEqual(ops('제5조제2항부터 제4항까지를 각각 제3항부터 제4항까지로 한다.'), ['unknown ']);
});

test('대비표: “(현행 제2항 전단과 같음)” 부분 이동과 ㉑ 이상의 항', () => {
  const t = parseCompareTables(table(['제5조(허가) ② A. 이 경우 B.\n  ③ C.', '제5조(허가) ② <삭  제>\n  ③ (현행 제2항 전단과 같음)']));
  const mv = t.changes.find((c) => c.kind === 'move');
  assert.equal(locKey(mv.from), '제5조제2항');
  assert.equal(mv.fromPart, '전단');
  const u = parseCompareTables(table(['제9조(위원) ⑳ 가.\n  ㉑ 나.', '제9조(위원) ⑳ 가.\n  ㉑ 다.']));
  assert.deepEqual(u.changes.map((c) => locKey(c.loc)), ['제9조제21항']);
});

test('의안 나누기: 조례 의안의 제안이유는 “…일부개정조례안” 제목 앞에서 끝난다', async () => {
  const { splitBill } = await import('../src/bill/sections.js');
  const p = (text) => ({ type: 'para', text });
  const b = splitBill([p('제안이유'), p('사용료 감면 대상을 넓히려는 것임.'), p('대전광역시 시험시설 사용료 징수 조례 일부개정조례안'), p('대전광역시 시험시설 사용료 징수 조례 일부를 다음과 같이 개정한다.'), p('제8조 중 “50”을 “80”으로 한다.')]);
  assert.deepEqual(b.reason, ['사용료 감면 대상을 넓히려는 것임.']);
});

test('개정문: “제2조의7부터 제2조의15까지를 각각 다음과 같이 신설” — 가지번호 범위를 하나씩, 별지 서식 지시는 따로', async () => {
  const { parseAmendment, describeOp } = await import('../src/bill/amend-text.js');
  const { ops } = parseAmendment([
    '가나법 시행규칙 일부를 다음과 같이 개정한다.',
    '제2조의6 다음에 제2조의7부터 제2조의9까지를 각각 다음과 같이 신설한다.',
    '제2조의7(가) 가를 한다.',
    '제2조의8(나) 나를 한다.',
    '제2조의9(다) 다를 한다.',
    '제20조를 다음과 같이 신설한다.',
    '제20조(라) 라를 한다.',
    '별지 제13호서식 및 별지 제14호서식을 각각 별지와 같이 신설한다.',
  ]);
  assert.deepEqual(ops.filter((o) => o.type === 'insert').map((o) => [o.loc.jo, o.loc.joSub, o.body.join(' ')]), [
    [2, 7, '제2조의7(가) 가를 한다.'], [2, 8, '제2조의8(나) 나를 한다.'], [2, 9, '제2조의9(다) 다를 한다.'], [20, 0, '제20조(라) 라를 한다.'],
  ]);
  assert.equal(ops.at(-1).type, 'annex');
  assert.match(describeOp(ops.at(-1)), /별표·서식/);
  // 같은 꼴: “제2조의7부터 제2조의9까지를 각각 다음과 같이 신설한다” (다음에 없이)
  const r = parseAmendment(['제2조의7부터 제2조의9까지를 각각 다음과 같이 신설한다.', '제2조의7(가) 가.', '제2조의8(나) 나.', '제2조의9(다) 다.']);
  assert.deepEqual(r.ops.map((o) => `${o.type}:${o.loc.joSub}:${o.body.length}`), ['insert:7:1', 'insert:8:1', 'insert:9:1']);
});

test('조문 구조화: 원문에 항 번호 ②가 빠진 조(①·③·④)는 빠진 번호를 건너뛰고 항을 나눈다 — ③·④가 ①에 붙지 않게 (검토 남은 일)', async () => {
  const { parseArticle } = await import('../src/ordinance/structure.js');
  const a = parseArticle({ label: '제5조', title: '지원', text: '제5조(지원) ① 시장은 지원할 수 있다. 1. 교육비 2. 급식비 ③ 지원 절차는 규칙으로 정한다. ④ 제3항의 규칙에는 서식을 둔다.' });
  const hangs = a.units.filter((u) => u.level === 'hang');
  assert.deepEqual(hangs.map((u) => u.loc.hang), [1, 3, 4]);
  assert.ok(hangs[0].text.startsWith('시장은 지원할 수 있다.') && hangs[1].text.startsWith('지원 절차는 규칙으로 정한다.') && hangs[2].text.startsWith('제3항의 규칙에는 서식을 둔다.'));
  // ①의 호는 ①에만
  assert.deepEqual(a.units.filter((u) => u.level === 'ho').map((u) => `${u.loc.hang}-${u.loc.ho}`), ['1-1', '1-2']);
  // 두 번호가 연달아 빠지면(①·④) 거기서 멈춘다 — ④는 ①의 글
  const b = parseArticle({ label: '제6조', title: '', text: '제6조 ① 가. ④ 나.' });
  assert.deepEqual(b.units.filter((u) => u.level === 'hang').map((u) => u.loc.hang), [1]);
  // 정상 순서는 그대로
  const c = parseArticle({ label: '제7조', title: '', text: '제7조 ① 가. ② 나. ③ 다.' });
  assert.deepEqual(c.units.filter((u) => u.level === 'hang').map((u) => u.loc.hang), [1, 2, 3]);
});
