// 과태료 금액을 개별 법 상한과 맞대기 (2026. 11. 26.) — 2020 정부 「불합리한 자치법규 정비방안」의 위임범위 일탈 사례 꼴
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lawFineCap, annexFineWon, annexRowsOver, fineLawItems } from '../src/checkup/fines.js';

// 법: 제57조(과태료) ① 200만원 ② 50만원, 제10조(소각 금지) — 과태료 조가 아님
const law = {
  name: '산림보호법', link: 'https://law.example/산림보호법',
  structure: {
    '57-0': { title: '과태료', texts: { '1-': '① 다음 각 호의 어느 하나에 해당하는 자에게는 200만원 이하의 과태료를 부과한다.\n1. …', '2-': '② 제34조제1항을 위반하여 불을 피운 자에게는 50만원 이하의 과태료를 부과한다.' } },
    '10-0': { title: '소각 금지', texts: { '0-': '누구든지 산림 인접 지역에서 불을 놓아서는 아니 된다.' } },
  },
};
const ord = { mst: '1', name: '○○군 산불 방지 조례' };
const cite = (label, locs) => ({ ord, law, c: { name: '산림보호법', article: { label, title: '과태료' }, locs } });

test('법 과태료 조의 상한 — 항을 밝히면 그 항, 아니면 넉넉한 쪽. 과태료 조가 아니면 없음', () => {
  assert.equal(lawFineCap(law, { jo: 57, hang: 2 }).won, 500_000);
  assert.equal(lawFineCap(law, { jo: 57 }).won, 2_000_000);
  assert.equal(lawFineCap(law, { jo: 10 }), null);
  assert.equal(lawFineCap(law, { jo: 99 }), null);
});

test('조례 본문 금액이 인용한 항의 상한을 넘으면 확인할 것, 넘지 않으면 조용히', async () => {
  const texts = new Map([['1', { arts: new Map([['제9조', '「산림보호법」 제57조제2항에 따라 산림 인접 지역에서 불을 피운 자에게는 75만원의 과태료를 부과한다.'], ['제10조', '「산림보호법」 제57조제2항에 따라 30만원의 과태료를 부과한다.']]), ord }]]);
  const out = await fineLawItems([cite('제9조', [{ jo: 57, hang: 2 }]), cite('제10조', [{ jo: 57, hang: 2 }])], texts);
  const items = out.get('1');
  assert.equal(items.length, 1);
  assert.equal(items[0].where, '제9조');
  assert.equal(items[0].cite, '과태료 75만원');
  assert.match(items[0].target, /「산림보호법」 제57조제2항\(50만원 이하\)/);
  assert.equal(items[0].verdict, 'check');
});

test('위반 행위의 근거로만 인용한 조(과태료 조 아님)는 맞대지 않음', async () => {
  const texts = new Map([['1', { arts: new Map([['제9조', '「산림보호법」 제10조를 위반한 자에게는 300만원의 과태료를 부과한다.']]), ord }]]);
  assert.equal((await fineLawItems([cite('제9조', [{ jo: 10 }])], texts)).size, 0);
});

test('본문에 금액이 없으면 가리킨 별표의 금액 칸 — “(단위: 만원)”, 순번 칸은 금액이 아님', async () => {
  const annex = { label: '별표 2', header: '[별표 2]', title: '과태료의 부과기준(제9조 관련)', paras: ['(단위: 만원)'],
    tables: [[['순번', '위반행위', '근거 법조문', '1차 위반', '2차 위반'], ['1', '산림 인접 지역 소각', '법 제57조제2항', '30', '75'], ['80', '기타', '법 제57조제2항', '10', '20']]] };
  assert.equal(annexFineWon(annex), 750_000);
  assert.equal(annexFineWon({ ...annex, paras: [], tables: [[['위반행위', '금액'], ['소각', '50,000원'], ['기타', '30만원']]] }), 300_000);
  const texts = new Map([['1', { arts: new Map([['제9조', '「산림보호법」 제57조제2항에 따른 과태료의 부과기준은 별표 2와 같다.']]), ord }]]);
  const out = await fineLawItems([cite('제9조', [{ jo: 57, hang: 2 }])], texts, async () => [{ label: '별표 1', tables: [] }, annex]);
  assert.equal(out.get('1')[0].where, '제9조·별표 2');
  assert.match(out.get('1')[0].reason, /별표 2의 가장 큰 금액 75만원/);
});

test('“영 제51조제1항 별표 4”처럼 법령 별표를 가리킨 것은 조례 별표로 보지 않음 · 본문과 별표 금액은 큰 쪽', async () => {
  const annex = { label: '별표 4', header: '[별표 4]', title: '과태료', paras: [], tables: [[['위반행위', '금액'], ['소각', '80만원']]] };
  const lawRef = new Map([['1', { arts: new Map([['제9조', '「산림보호법」 제57조제2항에 따른 과태료의 부과기준은 영 제51조제1항 별표 4와 같다.']]), ord }]]);
  assert.equal((await fineLawItems([cite('제9조', [{ jo: 57, hang: 2 }])], lawRef, async () => [annex])).size, 0);
  const both = new Map([['1', { arts: new Map([['제9조', '「산림보호법」 제57조제2항에 따라 30만원의 과태료를 부과하며, 세부 기준은 별표 4와 같다.']]), ord }]]);
  assert.equal((await fineLawItems([cite('제9조', [{ jo: 57, hang: 2 }])], both, async () => [annex])).get('1')[0].cite, '과태료 80만원');
});

// 전국 시·군·구 재검진(2026. 11. 27.)에서 나온 오탐 11건 — 옥외광고 9·동두천 1·완주 1
test('면제 문장만 있는 조(“…에 따른 과태료를 부과하지 아니할 수 있다”)는 맞대지 않음 — 옥외광고물 조례 교육 불참', async () => {
  const annex = { label: '별표 2', header: '[별표 2]', title: '과태료 부과기준', paras: ['(단위: 만원)'], tables: [[['위반행위', '금액'], ['무신고 광고물', '500']]] };
  const texts = new Map([['1', { arts: new Map([['제9조', '별표 2에 해당하는 사람이 교육 불참신고서를 제출한 때에는 「산림보호법」 제57조제2항에 따른 과태료를 부과하지 아니할 수 있다.']]), ord }]]);
  assert.equal((await fineLawItems([cite('제9조', [{ jo: 57, hang: 2 }])], texts, async () => [annex])).size, 0);
});

test('“법 제57조제2항을 제외한 … 위반 행위에 대하여”처럼 제외한 조문은 상한으로 쓰지 않음 — 동두천시', async () => {
  const texts = new Map([['1', { arts: new Map([['제9조', '「산림보호법」 제57조제2항을 제외한 이 조례 위반 행위에 대하여 최대 100만원까지 과태료를 부과할 수 있다.']]), ord }]]);
  assert.equal((await fineLawItems([cite('제9조', [{ jo: 57, hang: 2 }])], texts)).size, 0);
});

test('별표 줄마다 근거 조문이 있으면 줄마다 그 조문의 상한과 — 본문이 옛 항 번호를 들어도 오탐하지 않음 (완주군 지역보건법)', async () => {
  const annex = { label: '별표', header: '[별표]', title: '과태료 금액', paras: ['(단위 : 만원)'],
    tables: [[['위반 행위', '해당 법조문', '과태료 금액', '과태료 금액'], ['', '', '1차', '2차'], ['정보 미파기', '「산림보호법」 제57조', '100', '200'], ['소각', '「산림보호법」 제57조제2항', '30', '50']]] };
  const texts = new Map([['1', { arts: new Map([['제9조', '「산림보호법」 제57조제2항에 따라 정하는 과태료의 부과기준은 별표와 같다.']]), ord }]]);
  assert.equal((await fineLawItems([cite('제9조', [{ jo: 57, hang: 2 }])], texts, async () => [annex])).size, 0);
  // 같은 별표에서 제2항 줄이 상한(50만원)을 넘으면 그 줄로 알린다
  const over = { ...annex, tables: [[...annex.tables[0].slice(0, 3), ['소각', '「산림보호법」 제57조제2항', '30', '75']]] };
  const it = (await fineLawItems([cite('제9조', [{ jo: 57, hang: 2 }])], texts, async () => [over])).get('1')[0];
  assert.equal(it.cite, '과태료 75만원');
  assert.match(it.target, /제57조제2항\(50만원 이하\)/);
});

// 독립 검토(2026. 11. 27.)에서 나온 놓침 — 면제·감경 문장이 같이 있다고 조 전체를 건너뛰던 것, 별표 근거 칸을 잘못 읽던 것
const run9 = async (text, annex) => (await fineLawItems([cite('제9조', [{ jo: 57, hang: 2 }])], new Map([['1', { arts: new Map([['제9조', text]]), ord }]]), async () => (annex ? [annex] : []))).get('1');
const HEAD3 = ['위반 행위', '근거 법조문', '과태료 금액'];
const viaAnnex = '「산림보호법」 제57조제2항에 따라 정하는 과태료의 부과기준은 별표와 같다.';
const annexOf = (rows, head = HEAD3) => ({ label: '별표', header: '[별표]', title: '과태료', paras: ['(단위 : 만원)'], tables: [[head, ...rows]] });

test('금액을 적은 항과 감경·면제 항이 같이 있는 조는 건너뛰지 않음 — “부과할 수 있다”, “부과ㆍ징수한다”', async () => {
  const a = await run9('① 「산림보호법」 제57조제2항에 따라 불을 피운 자에게는 75만원의 과태료를 부과할 수 있다.\n② 군수는 위반 정도를 고려하여 과태료를 감경할 수 있다.');
  assert.equal(a?.[0].cite, '과태료 75만원');
  const b = await run9('① 「산림보호법」 제57조제2항에 따른 과태료는 75만원으로 하며 군수가 부과ㆍ징수한다.\n② 다음 각 호의 경우 과태료를 면제할 수 있다.');
  assert.equal(b?.[0].cite, '과태료 75만원');
  // 금액이 상한 안이면 조용히
  assert.equal(await run9('① 「산림보호법」 제57조제2항에 따라 30만원의 과태료를 부과할 수 있다.\n② 과태료를 감경할 수 있다.'), undefined);
});

test('금액 없이 별표에 맡긴 조에 감경 항이 같이 있어도 별표 금액을 맞댐 — 금액도 부과 문장도 없는 면제 조만 건너뜀', async () => {
  const ax = annexOf([['소각', '법 제57조제2항', '75']]);
  const it = await run9('① 「산림보호법」 제57조제2항에 따른 과태료의 부과기준은 별표와 같다.\n② 군수는 과태료를 감경할 수 있다.', ax);
  assert.equal(it?.[0].cite, '과태료 75만원');
  assert.equal(await run9('군수는 별표에 해당하는 자가 사유서를 낸 때에는 「산림보호법」 제57조제2항에 따른 과태료를 2분의 1의 범위에서 감경할 수 있다.', ax), undefined);
});

test('별표 근거 칸이 세로로 병합되어 둘째 줄부터 비어 있으면 위 줄의 근거를 이어받음', async () => {
  const it = await run9(viaAnnex, annexOf([['소각', '법 제57조제2항', '30'], ['재범', '', '75'], ['3회', '', '75']]));
  assert.equal(it?.[0].cite, '과태료 75만원');
  assert.match(it[0].target, /제57조제2항\(50만원 이하\)/);
});

test('근거 칸이 빈 줄을 머리 줄로 잡지 않음 — 그 줄 금액이 다른 줄 금액에 섞이지 않음', async () => {
  // 제1항(200만원 이하) 묶음의 둘째 줄 200이 제2항 줄(30)에 섞여 “200만원 > 50만원”으로 잡히던 것
  assert.equal(await run9(viaAnnex, annexOf([['큰 위반', '법 제57조제1항', '150'], ['〃', '', '200'], ['소각', '법 제57조제2항', '30']])), undefined);
});

test('근거 칸에 인용한 법 조문과 맞는 줄이 없으면(조례 조문만 적은 별표) 예전처럼 별표의 가장 큰 금액과 맞댐', async () => {
  const it = await run9(viaAnnex, annexOf([['소각', '조례 제9조', '75'], ['기타', '조례 제9조', '40']]));
  assert.equal(it?.[0].cite, '과태료 75만원');
  assert.equal(annexRowsOver(annexOf([['소각', '조례 제9조', '75']]), law, 57), undefined);
  // 조례 조 번호가 법 조 번호와 우연히 같아도 법 조문으로 보지 않음
  assert.equal(annexRowsOver(annexOf([['소각', '조례 제57조', '75']]), law, 57), undefined);
});

test('위반 행위 칸의 “정당한 근거 없이 …”를 근거 칸으로 잡지 않음 — 근거 칸은 머리 줄에서만 찾음', async () => {
  const ax = annexOf([['정당한 근거 없이 불을 피운 경우', '75'], ['기타', '75']], ['위반 행위', '과태료 금액']);
  assert.equal(annexRowsOver(ax, law, 57), undefined);
  assert.equal((await run9(viaAnnex, ax))?.[0].cite, '과태료 75만원');
});
