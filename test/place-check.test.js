// 요청과 다르게 잡은 곳 — 담당자가 말한 자리와 수정 지시가 고친 자리 대조 (2026. 12. 15.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mentionedPlaces, placeDeviations, revertRequest } from '../src/ordinance/place-check.js';
import { jobNeedsAi } from '../public/needs-ai.js';

const keys = (t) => mentionedPlaces(t, { request: true }).map((x) => x.key);

test('요청 글의 자리 — 따옴표 안, 서식 안, “제9조에 따라” 같은 인용은 자리가 아니다', () => {
  assert.deepEqual(keys('제10조제9호에 12주 초과 기준을 넣어 줘'), ['제10조제9호']);
  assert.deepEqual(keys('별지제2호서식의 제9조에 따라를 제9조 및 제11조에 따라로 바꾼다'), []);
  assert.deepEqual(keys('“제3조”라는 글자를 바꾼다'), []);
  assert.deepEqual(keys('제 5 조 의 2 제 1 항을 고친다'), ['제5조의2제1항']);
});

test('가지번호로 새로 둔 호 — branch, 근거 열쇠와 되돌리기 글', () => {
  const d = placeDeviations('제10조제9호에 12주 초과 기준을 넣어 줘', [
    { type: 'rewrite', target: '제10조제9호', why: '기준을 나눔' },
    { type: 'insert', target: '제10조제9호의2', why: '한 호에 사유 하나' },
  ]);
  assert.equal(d.length, 1);
  assert.equal(d[0].kind, 'branch');
  assert.equal(d[0].rule, 'branch-item');
  assert.equal(d[0].why, '한 호에 사유 하나');
  assert.match(revertRequest(d[0]), /제10조제9호의2를 새로 두지 말고, 요청한 대로 제10조제9호에 넣는다/);
});

test('요청한 자리를 그대로 고쳤으면 아무것도 내지 않는다', () => {
  assert.deepEqual(placeDeviations('제8조제3항제3호의 자녀돌봄휴가를 고친다', [{ type: 'replace', target: '제8조제3항제3호', find: '자녀돌봄휴가', replace: '가족돌봄휴가' }]), []);
  // 조를 말하고 그 조의 항을 고친 것도 그 자리
  assert.deepEqual(placeDeviations('제8조를 고친다', [{ type: 'replace', target: '제8조제3항', find: 'a', replace: 'b' }]), []);
});

test('같은 조의 다른 자리, 고치지 않은 자리 — 빼지 않고 확인할 것으로', () => {
  const e = placeDeviations('제10조제2항에 넣어 줘', [{ type: 'insert', target: '제10조제5항', why: '항 순서' }]);
  assert.equal(e[0].kind, 'elsewhere');
  assert.equal(e[0].rule, null);
  const u = placeDeviations('제12조도 고쳐 줘', [{ type: 'replace', target: '제8조', find: 'a', replace: 'b' }]);
  assert.equal(u[0].kind, 'untouched');
});

test('근거 표 — 가지번호 근거는 법제처 책자와 쪽까지', () => {
  const b = JSON.parse(fs.readFileSync(new URL('../config/drafting-basis.json', import.meta.url), 'utf8'));
  for (const k of ['branch-item', 'branch-article']) assert.match(b[k].source, /자치법규 입안 길라잡이.*\d+쪽/);
});

test('이어서 고치기에서 지시만 빼면 AI를 부르지 않는다', () => {
  assert.equal(jobNeedsAi('amend', { base: 'abc', intent: '', drop: [0] }), false);
  assert.equal(jobNeedsAi('amend', { base: 'abc', intent: '제4호서식도' }), true);
  assert.equal(jobNeedsAi('amend', { intent: '고친다' }), true);
});

// 고친 글에서 인용 조문의 항이 빠진 것 (2026. 12. 15. 학칙: 제7조의7제8항 → 제7조의7, 맞는 항은 제9항)
import { droppedHangs, checkDroppedHangs } from '../src/ordinance/cite-narrow.js';

test('항이 빠진 인용 — 찾고, 현행 법령에서 그 낱말을 정한 항을 알려 준다', async () => {
  const old = '3. 「지방공무원 복무규정」 제7조의7제8항에 따른 자녀돌봄휴가를 사용하는 경우';
  const neu = '3. 「지방공무원 복무규정」 제7조의7에 따른 가족돌봄휴가를 사용하는 경우';
  assert.equal(droppedHangs(old, neu).length, 1);
  assert.deepEqual(droppedHangs(old, neu.replace('제7조의7에', '제7조의7제9항에')), []); // 항을 적었으면 볼 일 없음
  const law = { articles: [{ label: '제7조의7', text: '제7조의7(특별휴가)\n① 특별휴가는 …\n⑨ 공무원은 … 가족돌봄휴가를 사용할 수 있다.\n1. …\n⑩ 제9항에 따른 가족돌봄휴가는 무급으로 하되 가족돌봄휴가를 …' }] };
  const r = await checkDroppedHangs([{ old, new: neu, where: '제8조제3항제3호' }], async () => law);
  assert.equal(r[0].suggest, '제9항');
  assert.match(r[0].message, /제7조의7제9항”으로 적으세요/);
  // 조회가 안 되면 빼지 않고 확인하라고만
  const e = await checkDroppedHangs([{ old, new: neu }], async () => { throw new Error('x'); });
  assert.equal(e[0].suggest, null);
  assert.match(e[0].message, /맞는 항을 찾아 적으세요/);
});

import { fixDroppedHangs } from '../src/ordinance/cite-narrow.js';
test('맞는 항을 찾았으면 수정 지시의 바꿀 글에 자동으로 넣는다', () => {
  const d = [{ lawName: '지방공무원 복무규정', jo: '제7조의7', oldHang: '제8항', suggest: '제9항' }];
  const r = fixDroppedHangs([
    { type: 'replace', target: '제8조제3항제3호', find: '제7조의7제8항에 따른 자녀돌봄휴가', replace: '제7조의7에 따른 가족돌봄휴가' },
    { type: 'rewrite', target: '제9조', text: '「지방공무원 복무규정」 제7조의7에 따른 휴가와 「지방공무원 복무규정」 제7조의7의2' },
    { type: 'replace', target: '제10조', find: '제3조', replace: '제7조의7' }, // 옛 인용을 담지 않은 지시의 조 번호만은 건드리지 않음
  ], d);
  assert.equal(r.edits[0].replace, '제7조의7제9항에 따른 가족돌봄휴가');
  assert.equal(r.edits[0].find, '제7조의7제8항에 따른 자녀돌봄휴가');
  assert.equal(r.edits[1].text, '「지방공무원 복무규정」 제7조의7제9항에 따른 휴가와 「지방공무원 복무규정」 제7조의7의2');
  assert.equal(r.edits[2].replace, '제7조의7');
  assert.equal(r.fixed.length, 1);
  assert.deepEqual(fixDroppedHangs([{ type: 'replace', find: 'a', replace: 'b' }], [{ ...d[0], suggest: null }]).fixed, []);
});

import { checkCiteHangs, fixCiteHangs } from '../src/ordinance/cite-narrow.js';
test('새로 쓴 인용의 항 — 안 적었으면 채우고, 틀렸으면 고치고, 낱말만 바꾼 지시는 인용까지 넓힌다', async () => {
  const law = { articles: [
    { label: '제7조의7', text: '제7조의7(특별휴가)\n① 특별휴가는 …\n⑨ 공무원은 … 가족돌봄휴가를 사용할 수 있다.\n⑩ 제9항에 따른 가족돌봄휴가는 무급으로' },
    { label: '제3조', text: '제3조(정의) 이 영에서 쓰는 용어의 뜻은 다음과 같다.' },
  ] };
  const get = async () => law;
  const fill = await checkCiteHangs([{ new: '3. 「지방공무원 복무규정」 제7조의7에 따른 가족돌봄휴가를 사용하는 경우' }], get);
  assert.deepEqual([fill[0].kind, fill[0].suggest], ['fill', '제9항']);
  const wrong = await checkCiteHangs([{ new: '「지방공무원 복무규정」 제7조의7제8항에 따른 가족돌봄휴가' }], get);
  assert.deepEqual([wrong[0].kind, wrong[0].suggest], ['wrong', '제9항']);
  assert.deepEqual(await checkCiteHangs([{ new: '「지방공무원 복무규정」 제7조의7제9항에 따른 가족돌봄휴가' }], get), []); // 맞으면 그대로
  assert.deepEqual(await checkCiteHangs([{ new: '「지방공무원 복무규정」 제3조에 따른 용어' }], get), []); // 항이 없는 조
  assert.equal((await checkCiteHangs([{ new: '「지방공무원 복무규정」 제99조에 따른 휴가' }], get))[0].kind, 'missing');
  // 낱말만 바꾼 지시 → 인용까지 넓혀 함께
  const r = fixCiteHangs([{ type: 'replace', target: '제8조제3항제3호', find: '자녀돌봄휴가', replace: '가족돌봄휴가' }], wrong);
  assert.equal(r.edits[0].find, '제7조의7제8항에 따른 자녀돌봄휴가');
  assert.equal(r.edits[0].replace, '제7조의7제9항에 따른 가족돌봄휴가');
  // 조만 적은 바꿀 글 → 항을 채운다
  assert.equal(fixCiteHangs([{ type: 'rewrite', text: '「지방공무원 복무규정」 제7조의7에 따른 가족돌봄휴가' }], fill).edits[0].text, '「지방공무원 복무규정」 제7조의7제9항에 따른 가족돌봄휴가');
});

test('요청한 자리로 되돌리기: 가지번호 조를 요청한 조의 항으로 옮기고, 같은 내용이 이미 있으면 뺀다', async () => {
  const { foldPinned, withoutPins, placeDeviations } = await import('../src/ordinance/place-check.js');
  const st = { units: [{ level: 'jo', loc: { jo: 4, joSub: 0 } }] };
  const A = '원장은 교육운영계획을 수립할 때 강의만족도 평가결과의 평균이 만점의 100분의 60 이상인 사람을 강사로 선정한다.';
  const B = '원장은 강의한 적이 없는 외래강사를 강사로 선정하려는 경우에는 내부심사를 거쳐야 한다.';
  const intent = '제4조(강사선정기준)안에 항으로 넣자\n제4조의2를 새로 두지 말고, 요청한 대로 제4조에 넣는다.';
  const branch = { type: 'insert', target: '제4조의2', text: `① ${A}\n② ${B}` };
  // 제4조의2만 있으면 제4조 제2항·제3항으로
  let r = foldPinned(st, [branch], intent);
  assert.deepEqual(r.edits.map((e) => e.target), ['제4조제2항', '제4조제3항']);
  assert.equal(r.edits[1].text, B);
  assert.deepEqual(placeDeviations(withoutPins(intent), r.edits), []);
  // 앞선 지시로 제4조에 이미 같은 항이 있으면 제4조의2는 빼기만(두 번 나오지 않게)
  r = foldPinned(st, [{ type: 'insert', target: '제4조제2항', text: A }, { type: 'insert', target: '제4조제3항', text: B }, branch], intent);
  assert.deepEqual(r.edits.map((e) => e.target), ['제4조제2항', '제4조제3항']);
  assert.equal(r.moved[0].dropped, true);
  // 되돌리기 글이 없으면 손대지 않는다
  assert.equal(foldPinned(st, [branch], '제4조에 넣자').edits[0].target, '제4조의2');
});

test('담당자가 직접 쓴 “4조의2말고 4조 밑에”도 알아보고, 다른 자리로 다 들어간 앞선 신설은 뺀다', async () => {
  const { pinnedPlaces, dropRepeatedInserts, withoutPins, placeDeviations } = await import('../src/ordinance/place-check.js');
  for (const t of ['4조의2말고 4조의 밑에 항으로 넣어', '제4조의2 대신 제4조에 항으로', '제4조의2를 두지 말고 제4조에 넣어']) {
    assert.deepEqual(pinnedPlaces(t), [{ asked: '제4조', made: ['제4조의2'] }], t);
  }
  const A = '원장은 교육운영계획을 수립할 때 강의만족도 평가결과의 평균이 만점의 100분의 60 이상인 사람을 강사로 선정한다.';
  const B = '원장은 강의한 적이 없는 외래강사를 강사로 선정하려는 경우에는 내부심사를 거쳐야 한다.';
  const base = [{ type: 'insert', target: '제4조의2', text: `① ${A}\n② ${B}` }, { type: 'replace', target: '제5조제1호', find: '가', replace: '나' }];
  const fresh = [{ type: 'rewrite', target: '제4조', text: `① 강사는 원칙으로 한다.\n② ${A}\n③ ${B}` }];
  const r = dropRepeatedInserts(base, fresh);
  assert.deepEqual(r.dropped, ['제4조의2']);
  assert.equal(r.kept.length, 1);
  // 글이 다르면 그대로 둔다
  assert.equal(dropRepeatedInserts(base, [{ type: 'rewrite', target: '제4조', text: '① 다른 글만 있다.' }]).kept.length, 2);
  assert.deepEqual(placeDeviations(withoutPins('4조의2말고 4조의 밑에 항으로 넣어'), fresh), []);
});

// 호만 있는 조에 항을 새로 둘 때 — 조 전체 고쳐 쓰기로 (2026. 12. 15. 강사 규정 제4조: 새 항 3건이 모두 거부되어 요청한 내용이 통째로 빠짐)
import { structureOrdinance } from '../src/ordinance/structure.js';
import { validateEdits, applyEdits, hangInsertsToRewrite, hangRewriteNote } from '../src/ordinance/edits.js';
import { buildAmendment, buildCompareRows, selfCheck } from '../src/ordinance/render.js';
import { foldPinned as fold2, lostRequests, lostLine, placeDeviations as dev2, withoutPins as noPins } from '../src/ordinance/place-check.js';

const LECT = structureOrdinance({
  name: '시험인재개발원 강사 규정', org: '대전광역시', effective: '2023-03-10', mst: '0',
  articles: [
    { jo: 4, joSub: 0, title: '강사선정기준', text: '제4조(강사선정기준) 강사는 다음 각 호의 기준에 따라 선정함을 원칙으로 한다.1. 정신·소양·이론과목 등: 대학교수 등 외래강사2. 실무·시책과목 등: 자체강사 및 업무담당 공무원 등 외래강사' },
    { jo: 5, joSub: 0, title: '강사수당 등', text: '제5조(강사수당 등) 외래강사에 대한 강사수당 지급기준은 다음 각 호와 같다.1. 시험인재개발원장(이하 “원장”이라 한다)은 지급기준을 따로 정한다.2. 원고료는 예산의 범위에서 지급한다.' },
    { jo: 6, joSub: 0, title: '보칙', text: '제6조(보칙) 이 규정에서 정하지 않은 사항은 원장이 정한다.' },
  ],
});
const P2 = '시험인재개발원장(이하 “원장”이라 한다)은 강의만족도 평가결과의 평균이 만점의 100분의 60 이상인 사람을 강사로 선정한다.';
const P3 = '원장은 다음 각 호의 어느 하나에 해당하는 사람을 강사로 선정하려는 경우에는 내부심사를 거쳐야 한다.\n1. 강의한 적이 없는 외래강사\n2. 강의만족도 평가결과의 평균이 만점의 100분의 60 미만인 사람';
const P4 = '제2항에 따른 내부심사의 기준과 절차 등에 필요한 사항은 원장이 따로 정한다.';

test('호만 있는 조에 항 신설 → “제4조를 다음과 같이 한다.” — ①은 현행 본문과 각 호 그대로, 자체 대조 오류 없음', () => {
  const { ok, errors } = validateEdits(LECT, [
    { type: 'insert', target: '제4조제2항', text: P2, why: '선정기준' },
    { type: 'insert', target: '제4조제3항', text: P3, why: '내부심사' },
    { type: 'insert', target: '제4조제4항', text: '④ 제3항에 따른 내부심사의 기준은 원장이 따로 정한다.' },
  ]);
  assert.deepEqual(errors, []);
  assert.deepEqual(ok.map((e) => `${e.type} ${e.key}`), ['rewrite 제4조']);
  assert.deepEqual(ok[0].fromHangInserts, ['제4조제2항', '제4조제3항', '제4조제4항']);
  const ap = applyEdits(LECT, ok);
  const lines = buildAmendment(LECT.name, ap), rows = buildCompareRows(ap);
  // 지시는 안에서 조 전체 고쳐 쓰기로 다루지만, 개정문은 새 ①이 현행 본문과 각 호 그대로이면 길라잡이 365쪽 가)(1) 꼴로 쓴다(render.js refineArt, 정답지 b-18)
  //   전에는 “제4조를 다음과 같이 한다.”로 바뀌지 않는 본문과 각 호까지 개정문에 실렸다
  assert.equal(lines[1], '제4조 제목 외의 부분을 제1항으로 하고, 같은 조에 제2항부터 제4항까지를 각각 다음과 같이 신설한다.');
  assert.ok(!lines.some((l) => /^제4조\(강사선정기준\)/.test(l)));
  assert.match(lines[2], /^  ② 시험인재개발원장/);
  assert.match(lines[3], /^  ③ 원장은 다음 각 호/);
  assert.equal(lines[4], '    1. 강의한 적이 없는 외래강사');
  // 대비표: 본문 줄에 ①, 현행 각 호는 그대로(생략), 새 항은 <신  설>
  assert.match(rows[0][1][0], /^제4조\(강사선정기준\) ① -+\.$/);
  assert.deepEqual(rows[1], [['  1. ∼ 2. (생  략)'], ['  1. ∼ 2. (현행과 같음)']]);
  assert.equal(rows[2][0][0], '  <신  설>');
  assert.equal(lines.at(-1), '  ④ 제3항에 따른 내부심사의 기준은 원장이 따로 정한다.'); // 글 앞에 붙여 온 ④는 한 번만
  // 호가 제1항 아래로 내려간 것(제4조제1호 → 제4조제1항제1호)을 ‘대비표에만 있는 변경’으로 잡지 않는다
  assert.equal(selfCheck(lines, rows).check.summary.errors, 0);
  // 결재 전 확인 글 — 전부개정 꼴의 근거 쪽과, 이 꼴을 고른 것이 우리 판단임을 밝힌다
  const note = hangRewriteNote(ok[0]);
  assert.match(note, /제2항부터 제4항까지를 새로 두어/);
  assert.match(note, /길라잡이.*370쪽/);
  assert.match(note, /우리 판단/);
  assert.match(note, /제목 외의 부분을 제1항으로.*365쪽/);
});

test('호만 있는 조에 항 신설 — 같은 조의 다른 지시(글자 바꾸기·호 신설·제목)는 새 글에 함께 반영하고 삼키지 않는다', () => {
  const { ok, errors } = validateEdits(LECT, [
    { type: 'replace', target: '제4조제1호', find: '대학교수 등', replace: '대학교수, 전문가 등' },
    { type: 'insert', target: '제4조제3호', text: '그 밖에 원장이 인정하는 과목: 외래강사' },
    { type: 'title', target: '제4조', replace: '강사 선정기준 등' },
    { type: 'insert', target: '제4조제2항', text: P2 },
    { type: 'replace', target: '제5조제1호', find: '시험인재개발원장(이하 “원장”이라 한다)은', replace: '원장은' },
  ]);
  assert.deepEqual(errors, []);
  assert.deepEqual(ok.map((e) => `${e.type} ${e.key}`), ['rewrite 제4조', 'replace 제5조제1호']);
  const lines = buildAmendment(LECT.name, applyEdits(LECT, ok));
  assert.equal(lines[2], '제4조(강사 선정기준 등) ① 강사는 다음 각 호의 기준에 따라 선정함을 원칙으로 한다.');
  assert.equal(lines[3], '    1. 정신·소양·이론과목 등: 대학교수, 전문가 등 외래강사');
  assert.equal(lines[5], '    3. 그 밖에 원장이 인정하는 과목: 외래강사');
  assert.match(lines[6], /^  ② 시험인재개발원장/);
});

test('호만 있는 조에 항 신설 — 바꾸지 못하면 “지원하지 않습니다”가 아니라 rewrite 쓰는 법을 알려 준다', () => {
  // 제2항 없이 제3항부터, 호를 지우는 지시가 함께 있는 경우는 프로그램이 바꾸지 않는다
  for (const list of [
    [{ type: 'insert', target: '제4조제3항', text: P2 }],
    [{ type: 'insert', target: '제4조제2항', text: P2 }, { type: 'delete', target: '제4조제2호' }],
  ]) {
    const { ok, errors } = validateEdits(LECT, list);
    assert.ok(!ok.some((e) => e.type === 'rewrite'));
    const m = errors.find((x) => x.edit.type === 'insert').message;
    assert.doesNotMatch(m, /지원하지 않습니다/);
    assert.match(m, /rewrite로 target “제4조”/);
    assert.match(m, /① 현행 본문과 각 호/);
  }
  // 항이 이미 있는 조, 호가 없는 조는 전과 같이 신설(“제6조를 제1항으로 하고, 같은 조에 제2항을 …”)
  const r = validateEdits(LECT, [{ type: 'insert', target: '제6조제2항', text: '원장은 세부 기준을 정할 수 있다.' }]);
  assert.deepEqual(r.ok.map((e) => `${e.type} ${e.key}`), ['insert 제6조제2항']);
  assert.deepEqual(hangInsertsToRewrite(LECT, [{ type: 'insert', target: '제6조제2항', text: '가' }]).converted, []);
});

test('요청한 자리로 되돌리기 — 호만 있는 조로 옮기면 조 전체 고쳐 쓰기가 되고, 옮긴 글 안의 항 인용도 새 번호로', () => {
  const intent = '4조의2 말고 제4조에 밑에 항으로 신설해';
  const base = [
    { type: 'insert', target: '제4조의2', title: '강사의 선정 등', text: `① ${P2}\n② ${P3}\n③ ${P4}`, why: '선정기준 신설' },
    { type: 'replace', target: '제5조제1호', find: '시험인재개발원장(이하 “원장”이라 한다)은', replace: '원장은', why: '약칭을 신설 제4조의2제1항에서 처음 정의하므로 정비' },
  ];
  const r = fold2(LECT, base, intent);
  assert.deepEqual(r.moved, [{ from: '제4조의2', to: ['제4조제2항', '제4조제3항', '제4조제4항'], shifted: true }]);
  assert.deepEqual(r.rewritten, [{ jo: '제4조', from: ['제4조제2항', '제4조제3항', '제4조제4항'] }]);
  assert.deepEqual(r.edits.map((e) => `${e.type} ${e.target}`), ['rewrite 제4조', 'replace 제5조제1호']);
  assert.match(r.edits[1].why, /신설 제4조제2항에서/); // 다른 지시의 까닭에 남은 “제4조의2제1항”도 새 자리로
  const { ok, errors } = validateEdits(LECT, r.edits);
  assert.deepEqual(errors, []);
  const lines = buildAmendment(LECT.name, applyEdits(LECT, ok));
  assert.equal(lines[1], '제4조 제목 외의 부분을 제1항으로 하고, 같은 조에 제2항부터 제4항까지를 각각 다음과 같이 신설한다.'); // 길라잡이 365쪽 가)(1) 꼴(정답지 b-18)
  assert.match(lines[2], /^  ② 시험인재개발원장/);
  assert.equal(lines.find((l) => /^  ④/.test(l)), '  ④ 제3항에 따른 내부심사의 기준과 절차 등에 필요한 사항은 원장이 따로 정한다.'); // 제4조의2 ③의 “제2항” → 제4조 ④의 “제3항”
  assert.ok(!lines.some((l) => /제4조의2/.test(l)));
  assert.deepEqual(dev2(noPins(intent), ok), []); // 요청한 자리(제4조)를 고쳤다
  assert.deepEqual(lostRequests(ok, errors), []);
});

test('옮긴 글 안의 항 인용 — 다른 조·법령의 항은 그대로 둔다', () => {
  const intent = '제4조의2를 새로 두지 말고, 요청한 대로 제4조에 넣는다.';
  const st0 = { units: [{ level: 'jo', loc: { jo: 4, joSub: 0 } }] };
  const text = '① 원장은 강의만족도 평가결과의 평균이 기준 이상인 사람을 강사로 선정한다.\n② 제1항 및 제5조제1항에 따라 선정한 강사는 「지방공무원 교육훈련법」 제2항과 같은 조 제1항을 따른다.';
  const r = fold2(st0, [{ type: 'insert', target: '제4조의2', text }], intent);
  assert.equal(r.edits[1].text, '제2항 및 제5조제1항에 따라 선정한 강사는 「지방공무원 교육훈련법」 제2항과 같은 조 제1항을 따른다.');
});

test('놓침 금지 — 요청한 자리의 지시가 모두 거부되어 결과에 없으면 빠진 자리와 까닭을 알린다', () => {
  const ok = [{ type: 'replace', target: '제5조제1호', find: '가', replace: '나' }];
  const rejected = ['제4조제2항', '제4조제3항', '제4조제4항'].map((t) => ({ edit: { type: 'insert', target: t }, message: `${t}: 번호가 맞지 않습니다` }));
  const lost = lostRequests(ok, rejected);
  assert.deepEqual(lost, [{ place: '제4조', targets: ['제4조제2항', '제4조제3항', '제4조제4항'], reasons: ['번호가 맞지 않습니다'] }]);
  const line = lostLine(lost[0]);
  assert.match(line, /^요청한 내용이 빠졌습니다 — 제4조를 고치려던 지시 3건/);
  assert.match(line, /아래 개정문에 없습니다/);
  assert.match(line, /까닭: 번호가 맞지 않습니다/);
  // 같은 조에서 다른 자리(제4조제1호)가 통과해도 거부된 항은 빠진 것으로 알린다 — 그 자리를 덮는 지시만 지운다(전반검토3 Antigravity 5)
  assert.deepEqual(lostRequests([{ type: 'replace', target: '제4조제1호', find: '가', replace: '나' }], rejected)[0]?.targets, ['제4조제2항', '제4조제3항', '제4조제4항']);
  assert.deepEqual(lostRequests([{ type: 'replace', target: '제4조제2항', find: '가', replace: '나' }], rejected)[0]?.targets, ['제4조제3항', '제4조제4항']);
  // 별표처럼 조가 아닌 자리도
  assert.equal(lostRequests(ok, [{ edit: { type: 'annex_replace', target: '별표 1' }, message: '칸을 찾지 못함' }])[0].place, '별표1');
});

test('요청한 자리로 옮긴 지시의 까닭에 “요청한 대로 … 넣음” 안내가 붙지 않는다(의안 주요내용에 섞이지 않게)', async () => {
  const { foldPinned } = await import('../src/ordinance/place-check.js');
  const st = { units: [{ level: 'jo', loc: { jo: 4, joSub: 0 } }, { level: 'hang', loc: { jo: 4, joSub: 0, hang: 1 } }] };
  const r = foldPinned(st, [{ type: 'insert', target: '제4조의2', text: '원장은 강사를 선정할 때 강의만족도를 고려하여야 한다.', why: '강사 선정 기준 마련' }], '제4조의2를 새로 두지 말고, 요청한 대로 제4조에 넣는다.');
  assert.ok(r.moved.length);
  for (const e of r.edits) assert.doesNotMatch(e.why ?? '', /요청한 대로/);
});

test('조 전체 고쳐 쓰기와 같은 조 제목 바꾸기가 함께 오면 새 제목으로 쓴다(주요내용과 개정문·대비표가 어긋나지 않게)', async () => {
  const { applyEdits } = await import('../src/ordinance/edits.js');
  const { structureOrdinance } = await import('../src/ordinance/structure.js');
  const st = structureOrdinance({ name: '시험 규정', articles: [{ jo: 4, joSub: 0, label: '제4조', title: '강사선정기준', text: '제4조(강사선정기준) 강사는 다음 각 호의 기준에 따라 선정한다.\n1. 외래강사\n2. 자체강사' }] });
  const arts = applyEdits(st, [
    { type: 'title', target: '제4조', find: '강사선정기준', replace: '강사선정기준 등', level: 'jo', loc: { jo: 4, joSub: 0 }, key: '제4조' },
    { type: 'rewrite', target: '제4조', level: 'jo', loc: { jo: 4, joSub: 0 }, key: '제4조', text: '① 강사는 다음 각 호의 기준에 따라 선정한다.\n1. 외래강사\n2. 자체강사\n② 원장은 내부심사를 거쳐야 한다.' }]);
  assert.equal(arts[0].newTitle, '강사선정기준 등');
});
