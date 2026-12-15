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
