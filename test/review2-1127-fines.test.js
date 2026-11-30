// 2차 검토(2026. 11. 27.) 2~5 — 과태료 금액을 개별 법 상한과 맞대기
//   부과하되·부과하며, 금액 없는 항을 가리킨 근거 칸, 근거 칸 없는 표, 본문 금액이 있어도 줄 초과, 영 제○조, 근거 칸의 여러 조문, (단위: 천원)
//   검토자가 다시 해 본 사례(fines1 1~15) 그대로
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fineLawItems, annexRowsOver, annexFineWon } from '../src/checkup/fines.js';

const law = { name: '시험법', link: 'x', structure: {
  '34-0': { title: '과태료', texts: { '1-': '① 다음 각 호의 자에게는 3천만원 이하의 과태료를 부과한다.', '2-': '② 다음 각 호의 자에게는 50만원 이하의 과태료를 부과한다.', '3-': '③ 제1항 및 제2항에 따른 과태료는 대통령령으로 정하는 바에 따라 시장이 부과ㆍ징수한다.' } },
  '35-0': { title: '과태료', texts: { '1-': '① 300만원 이하의 과태료를 부과한다.' } },
} };
async function fine(text, locs, annexes) {
  const ord = { mst: '1' };
  const cites = [{ ord, c: { article: { label: '제10조', title: '과태료' }, locs }, law }];
  const ft = new Map([['1', { arts: new Map([['제10조', text]]), ord }]]);
  const it = (await fineLawItems(cites, ft, async () => annexes)).get('1')?.[0];
  return it ? `${it.cite} vs ${it.target}` : null;
}
const T = (rows, extra = {}) => [{ label: '별표', header: '[별표]', title: '과태료 부과기준', paras: [], tables: [rows], ...extra }];
const HEAD = ['위반행위', '근거 법조문', '과태료 금액'];
const SAME = '법 제34조에 따른 과태료의 부과기준은 별표와 같다.';
const OVER_50 = '과태료 100만원 vs 「시험법」 제34조제2항(50만원 이하)';

test('과태료: “별표에 따라 부과하되(부과하며·부과하고), … 면제(감경)할 수 있다”는 매기는 조 — 건너뛰지 않음', async () => {
  const ax = T([HEAD, ['가', '법 제34조제2항', '100만원']]);
  // 검토 사례 3·3b — 어제 판은 잡았고 오늘 판은 “면제만 있는 조”로 보고 건너뛰었다
  assert.equal(await fine('법 제34조제2항에 따른 과태료는 별표에 따라 부과하되, 경미한 경우 면제할 수 있다.', [{ jo: 34, hang: 2 }], ax), OVER_50);
  assert.equal(await fine('법 제34조제2항에 따른 과태료는 별표의 기준으로 부과하며, 사정을 고려하여 감경할 수 있다.', [{ jo: 34, hang: 2 }], ax), OVER_50);
  assert.equal(await fine('법 제34조제2항에 따른 과태료는 별표에서 정한 금액을 부과하고, 자진 납부하면 경감한다.', [{ jo: 34, hang: 2 }], ax), OVER_50);
  assert.equal(await fine('시장은 법 제34조제2항을 위반한 자에게 별표의 부과기준에 따라 과태료를 감경하여 부과할 수 있다.', [{ jo: 34, hang: 2 }], ax), OVER_50);
  assert.equal(await fine('법 제34조제2항에 따른 과태료의 부과기준은 별표와 같다. 다만 감경할 수 있다.', [{ jo: 34, hang: 2 }], ax), OVER_50);
  // 면제·감경만 적은 조는 여전히 건너뛴다 — 옥외광고물 교육 불참(별표 2에 해당하는 사람이 …), 감경 기준 별표
  assert.equal(await fine('시장은 법 제34조제2항에 따른 과태료를 부과하지 아니할 수 있다.', [{ jo: 34, hang: 2 }], ax), null);
  const ax2 = [{ ...ax[0], label: '별표 2' }];
  assert.equal(await fine('별표 2에 해당하는 사람이 교육 불참신고서를 제출한 때에는 법 제34조제2항에 따른 과태료를 부과하지 아니할 수 있다.', [{ jo: 34, hang: 2 }], ax2), null);
  assert.equal(await fine('시장은 법 제34조제2항에 따른 과태료를 별표 2의 기준에 따라 감경할 수 있다.', [{ jo: 34, hang: 2 }], ax2), null);
  // 스스로 금액을 적은 조는 면제 문장이 있어도 맞댄다(예전 그대로)
  assert.equal(await fine('① 법 제34조제2항에 따라 100만원의 과태료를 부과한다. ② 시장은 과태료를 면제할 수 있다.', [{ jo: 34, hang: 2 }], []), OVER_50);
});

test('과태료: 근거 칸이 금액 없는 항(부과ㆍ징수 항)을 가리키면 그 조 전체의 상한과 맞댐', async () => {
  // 검토 사례 4 — 줄은 맞았다고 세고 맞대지는 않아 5천만원이 그냥 지나갔다
  assert.equal(await fine(SAME, [{ jo: 34 }], T([HEAD, ['가', '법 제34조제3항', '5,000만원']])), '과태료 5,000만원 vs 「시험법」 제34조(3,000만원 이하)');
  // 조 전체 상한 안이면 표시하지 않는다
  assert.equal(await fine(SAME, [{ jo: 34 }], T([HEAD, ['가', '법 제34조제3항', '2,000만원']])), null);
  const r = annexRowsOver(T([HEAD, ['가', '법 제34조제3항', '5,000만원']])[0], law, 34);
  assert.deepEqual(r, { won: 50_000_000, cap: 30_000_000, loc: { jo: 34, joSub: 0, hang: 0 } });
});

test('과태료: 표가 여럿인 별표에서 근거 칸이 없는 표는 예전처럼 그 표의 가장 큰 금액과 인용한 조문의 상한', async () => {
  const two = (amt) => [{ label: '별표', header: '', title: '', paras: [], tables: [[HEAD, ['가', '법 제34조제2항', '30만원']], [['위반행위', '금액'], ['나', amt]]] }];
  // 검토 사례 9 — 둘째 표(근거 칸 없음)의 5천만원을 보지 않았다
  assert.equal(await fine(SAME, [{ jo: 34 }], two('5,000만원')), '과태료 5,000만원 vs 「시험법」 제34조(3,000만원 이하)');
  assert.equal(await fine(SAME, [{ jo: 34 }], two('2,000만원')), null);
  // 근거 칸이 있는 표의 줄 초과와 함께 있으면 더 많이 넘은 쪽
  const both = [{ label: '별표', header: '', title: '', paras: [], tables: [[HEAD, ['가', '법 제34조제2항', '80만원']], [['위반행위', '금액'], ['나', '5,000만원']]] }];
  assert.equal(await fine(SAME, [{ jo: 34 }], both), '과태료 5,000만원 vs 「시험법」 제34조(3,000만원 이하)');
  // 맞댈 상한을 받지 않으면(직접 부를 때) 근거 칸 없는 표는 보지 않는다 — 예전 부르는 꼴 그대로
  assert.equal(annexRowsOver(two('5,000만원')[0], law, 34), null);
});

test('과태료: 본문에 금액을 적었어도 상한을 넘는 별표 줄은 알린다', async () => {
  const ax = T([HEAD, ['가', '법 제34조제2항', '100만원']]);
  // 검토 사례 5·5b — 본문 금액(300만원·3천만원 이하)이 줄 금액보다 커서 줄 초과를 놓쳤다
  assert.equal(await fine('법 제34조 및 제35조에 따라 300만원 이하의 과태료를 부과하며 부과기준은 별표와 같다.', [{ jo: 34 }, { jo: 35 }], ax), OVER_50);
  assert.equal(await fine('법 제34조에 따라 3천만원 이하의 과태료를 부과하며 부과기준은 별표와 같다.', [{ jo: 34 }], ax), OVER_50);
  // 본문 금액이 인용한 조문의 상한을 넘으면 그쪽을 알린다(예전 그대로)
  assert.equal(await fine('법 제34조제2항에 따라 100만원 이하의 과태료를 부과하며 부과기준은 별표와 같다.', [{ jo: 34, hang: 2 }], T([HEAD, ['가', '법 제34조제2항', '80만원']])), OVER_50);
  // 넘는 줄이 없고 본문 금액도 상한 안이면 표시 없음
  assert.equal(await fine('법 제34조에 따라 3천만원 이하의 과태료를 부과하며 부과기준은 별표와 같다.', [{ jo: 34 }], T([HEAD, ['가', '법 제34조제2항', '30만원']])), null);
});

test('과태료: 근거 칸의 “영·시행령·시행규칙 제○조”는 법 조문이 아니고, 한 칸의 여러 조문은 모두 본다', async () => {
  // 검토 사례 15 — “영 제34조제2항”을 법 제34조제2항(50만원)으로 읽어 2천만원을 초과로 봤다. 이제는 예전 방식(별표 최대 2천만원 ≤ 법 제34조 3천만원)
  assert.equal(await fine(SAME, [{ jo: 34 }], T([HEAD, ['가', '영 제34조제2항', '2,000만원']])), null);
  for (const cell of ['영 제34조제2항', '시행령 제34조제2항', '법 시행령 제34조제2항', '「시험법 시행령」 제34조제2항', '시행규칙 제34조제2항', '조례 제34조제2항', '이 조례 제34조']) {
    assert.equal(annexRowsOver(T([HEAD, ['가', cell, '2,000만원']])[0], law, 34), undefined, cell);
  }
  // 「법」·법·약칭 뒤의 조문은 그대로 법 조문
  for (const cell of ['법 제34조제2항', '「시험법」 제34조제2항', '제34조제2항']) {
    assert.equal(annexRowsOver(T([HEAD, ['가', cell, '2,000만원']])[0], law, 34)?.cap, 500_000, cell);
  }
  // 검토 사례 8c — “조례 제9조, 법 제34조제2항”의 둘째 조문을 보지 않았다
  assert.equal(await fine(SAME, [{ jo: 34 }], T([HEAD, ['가', '조례 제9조, 법 제34조제2항', '80만원']])), '과태료 80만원 vs 「시험법」 제34조제2항(50만원 이하)');
  // 한 칸에 이 법의 항을 둘 적었으면 넉넉한 쪽
  assert.equal(await fine(SAME, [{ jo: 34 }], T([HEAD, ['가', '법 제34조제1항, 제34조제2항', '80만원']])), null);
  // 조례 조문만 적은 줄·병합된 근거 칸은 예전 그대로
  assert.equal(await fine(SAME, [{ jo: 34 }], T([HEAD, ['가', '조례 제9조', '5,000만원'], ['나', '법 제34조제2항', '30만원']])), null);
  assert.equal(await fine(SAME, [{ jo: 34 }], T([HEAD, ['가', '법 제34조제1항', '1,000만원'], ['나', '', '2,000만원'], ['다', '법 제34조제2항', '30만원'], ['라', '', '80만원']])), '과태료 80만원 vs 「시험법」 제34조제2항(50만원 이하)');
});

test('과태료: “(단위: 천원)”의 맨 숫자는 1천을 곱해 읽는다', async () => {
  // 검토 사례 10b
  assert.equal(await fine(SAME, [{ jo: 34 }], T([['위반행위', '근거 법조문', '과태료 금액(단위: 천원)'], ['가', '법 제34조제2항', '800']])), '과태료 80만원 vs 「시험법」 제34조제2항(50만원 이하)');
  assert.equal(annexFineWon({ header: '[별표]', title: '과태료 부과기준', paras: ['(단위 : 천원)'], tables: [[['위반행위', '금액'], ['가', '1,500']]] }), 1_500_000);
  assert.equal(annexFineWon({ header: '', title: '', paras: [], tables: [[['위반행위', '금액(천원)'], ['가', '300']]] }), 300_000);
  // 만원은 예전 그대로, 단위를 적지 않은 맨 숫자와 금액 칸이 아닌 숫자는 읽지 않는다
  assert.equal(annexFineWon({ header: '', title: '', paras: ['(단위: 만원)'], tables: [[['위반행위', '금액'], ['가', '80']]] }), 800_000);
  assert.equal(annexFineWon({ header: '', title: '', paras: [], tables: [[['위반행위', '금액'], ['가', '800']]] }), 0);
  assert.equal(annexFineWon({ header: '', title: '', paras: ['(단위: 천원)'], tables: [[['순번', '위반행위', '금액'], ['9000', '가', '500']]] }), 500_000);
});
