// 3차 검토(2026. 11. 27.) 1~3
//   1) “같은 영·같은 규칙”은 법률을 볼 때만 끊는다 — 영·규칙을 보고 있으면 자기 자신이다. 끊은 뒤 “같은 법 제○조”는 다시 법 몫
//   2) 별표 금액의 단위 — 표 머리에 적은 단위가 별표 글의 단위보다 먼저, 맨 숫자는 금액 칸에서만(부과 건수·가산율·사용료 칸은 아님)
//   3) 근거 칸 없는 표는 과태료 표일 때만 예전 방식으로 — 체납·감경·가산·사용료 표와 그 칸의 “○○원”은 과태료 금액이 아니다
//   검토자가 다시 해 본 사례(rel.mjs 3·3b·4, old-chain.mjs, f.mjs C4~C8·G2~G4·G8·G9) 그대로
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lawAbbrs, citedArticles, citedChains, citedChainSpans } from '../src/enact/check.js';
import { citedParts } from '../src/notice/related.js';
import { fineLawItems, annexFineWon } from '../src/checkup/fines.js';

const arts = (t, law) => [...citedArticles(t, law, lawAbbrs(t))];

test('인용 조문 줄: 영·규칙을 볼 때 “같은 영·같은 규칙”은 자기 자신 — 뒤 조문을 잃지 않음', () => {
  // 이름이 시행령·시행규칙으로 끝나지 않는 영·규칙 — 예전에는 제38조의18, 제7조를 잃었다
  assert.deepEqual(arts('「지방공무원 임용령」 제38조의16 및 같은 영 제38조의18에 따라 정한다.', '지방공무원 임용령'), ['제38조의16', '제38조의18']);
  const rule = '지방공무원 인사기록ㆍ통계 및 인사사무 처리 규칙';
  assert.deepEqual(arts(`「${rule}」 제5조 및 같은 규칙 제7조에 따른다.`, rule), ['제5조', '제7조']);
  // 대통령령인 “규정”
  const reg = '행정 효율과 협업 촉진에 관한 규정';
  assert.deepEqual(arts(`「${reg}」 제61조 및 같은 영 제63조에 따라 정한다.`, reg), ['제61조', '제63조']);
  assert.deepEqual([...citedParts(`「${reg}」 제61조 및 같은 영 제63조에 따라 정한다.`, reg, new Map()).labels], ['제61조', '제63조']);
  // 법률(이름이 법·법률로 끝남)을 볼 때는 예전처럼 끊는다
  assert.deepEqual(arts('「지방자치법」 제13조 및 같은 영 제9조', '지방자치법'), ['제13조']);
  assert.deepEqual(arts('「개인정보 보호법」 제15조 및 같은 규칙 제3조', '개인정보 보호법'), ['제15조']);
  assert.deepEqual(arts('「공공기관의 정보공개에 관한 법률」 제9조, 같은 영 제5조', '공공기관의 정보공개에 관한 법률'), ['제9조']);
  // “같은 법 시행령·시행규칙”은 어느 쪽을 보든 그 시행령·시행규칙 몫
  assert.deepEqual(arts('「지방공무원 임용령」 제3조 및 같은 법 시행규칙 제9조', '지방공무원 임용령'), ['제3조']);
  assert.deepEqual(arts('「지방자치법」 제13조 및 같은 법 시행령 제50조, 같은 법 시행규칙 제7조', '지방자치법'), ['제13조']);
});

test('인용 조문 줄: 시행령에서 끊은 뒤 “및 같은 법 제○조”는 다시 그 법 몫', () => {
  const t = '「시험법」 제28조, 같은 법 시행령 제13조 및 같은 법 제99조에 따라 정한다.';
  assert.deepEqual(arts(t, '시험법'), ['제28조', '제99조']);
  assert.deepEqual(citedChains(t, '시험법', new Map()), ['제28조', '제99조']);
  // 시행령 쪽 — 예전에는 법 제99조까지 시행령 조문으로 읽었다
  assert.deepEqual(arts(t, '시험법 시행령'), ['제13조']);
  assert.deepEqual([...citedParts(t, '시험법', new Map()).labels], ['제28조', '제99조']);
  assert.deepEqual([...citedParts(t, '시험법 시행령', new Map()).labels], ['제13조']);
  // 끊긴 줄(cut)과 끝까지 간 줄 — 끝 자리는 그 줄의 마지막 조문 바로 뒤
  const spans = citedChainSpans(t, '시험법', new Map());
  assert.deepEqual(spans.map((s) => s.cut), [true, false]);
  assert.equal(t.slice(spans[1].end), '에 따라 정한다.');
  // 시행령을 볼 때 “같은 법 시행규칙”은 시행령 몫이 아니다 (대전 세입징수포상금 지급 조례 제1조 꼴)
  const u = '「지방세기본법」 제146조와 같은 법 시행령 제82조 및 같은 법 시행규칙 제54조에서 위임된 사항';
  assert.deepEqual(arts(u, '지방세기본법'), ['제146조']);
  assert.deepEqual(arts(u, '지방세기본법 시행령'), ['제82조']);
  assert.deepEqual(arts(u, '지방세기본법 시행규칙'), ['제54조']);
  // 예전 그대로인 것 — 같은 법 제○조, 시행령의 같은 영, 항이 이어진 줄
  assert.deepEqual(arts('「지방자치법」 제28조제2항 및 제34조, 같은 법 제99조', '지방자치법'), ['제28조', '제34조', '제99조']);
  assert.deepEqual(arts('「지방자치법 시행령」 제13조 및 같은 영 제20조', '지방자치법 시행령'), ['제13조', '제20조']);
  assert.deepEqual(citedChains('「시험법」 제36조부터 제37조까지, 같은 법 시행령 제33조부터 제35조까지를 준용한다.', '시험법', new Map()), ['제36조부터 제37조까지']);
  assert.deepEqual(arts('「시험법」 제36조부터 제37조까지, 같은 법 시행령 제33조부터 제35조까지를 준용한다.', '시험법 시행령'), ['제33조', '제34조', '제35조']);
});

const law = { name: '시험법', link: 'x', structure: {
  '34-0': { title: '과태료', texts: { '1-': '① 다음 각 호의 자에게는 3천만원 이하의 과태료를 부과한다.', '2-': '② 다음 각 호의 자에게는 50만원 이하의 과태료를 부과한다.', '3-': '③ 제1항 및 제2항에 따른 과태료는 대통령령으로 정하는 바에 따라 시장이 부과ㆍ징수한다.' } },
} };
async function fine(text, annexes, locs = [{ jo: 34, hang: 2 }]) {
  const ord = { mst: '1' };
  const cites = [{ ord, c: { article: { label: '제10조', title: '과태료' }, locs }, law }];
  const ft = new Map([['1', { arts: new Map([['제10조', text]]), ord }]]);
  const it = (await fineLawItems(cites, ft, async () => annexes)).get('1')?.[0];
  return it ? `${it.cite} vs ${it.target}` : null;
}
const A = (tables, extra = {}) => [{ label: '별표', header: '[별표]', title: '과태료 부과기준(제10조 관련)', paras: [], tables, ...extra }];
const H = ['위반행위', '근거 법조문', '과태료 금액'];
const TXT2 = '법 제34조제2항에 따른 과태료의 부과기준은 별표와 같다.';
const over = (w) => `과태료 ${w} vs 「시험법」 제34조제2항(50만원 이하)`;

test('과태료 별표 단위: 표 머리에 적은 단위가 별표 글의 단위보다 먼저', async () => {
  // C4 — 별표 글의 “(단위: 천원)”은 사용료 표의 것, 과태료 표 머리는 “금액(원)” → 300,000에 1천을 곱하지 않는다(예전: 30,000만원으로 표시)
  assert.equal(await fine(TXT2, A([[['구분', '사용료'], ['가', '10']], [['위반행위', '근거 법조문', '과태료 금액(원)'], ['가', '법 제34조제2항', '300,000']]], { paras: ['1. 사용료 (단위: 천원)', '2. 과태료'] })), null);
  // C4b — 머리 “(단위: 원)” + 비고의 “(단위: 천원)”
  assert.equal(await fine(TXT2, A([[['위반행위', '근거 법조문', '과태료 금액(단위: 원)'], ['가', '법 제34조제2항', '300,000']]], { paras: ['비고: 가산금은 (단위: 천원)으로 계산한다'] })), null);
  for (const head of ['금액(원)', '금액 (원)', '금액(단위: 원)', '금액(단위 : 원)']) assert.equal(annexFineWon({ header: '', title: '', paras: ['(단위: 천원)'], tables: [[['위반행위', head], ['가', '300,000']]] }), 0, head);
  // 표 머리가 천원이고 별표 글이 만원이면 천원 — 거꾸로도
  assert.equal(annexFineWon({ header: '', title: '', paras: ['(단위: 만원)'], tables: [[['위반행위', '금액(천원)'], ['가', '300']]] }), 300_000);
  assert.equal(annexFineWon({ header: '', title: '', paras: ['(단위: 천원)'], tables: [[['위반행위', '금액(단위: 만원)'], ['가', '30']]] }), 300_000);
  // 한 표 안에서 칸마다 단위가 다르면 그 칸 머리의 단위
  assert.equal(annexFineWon({ header: '', title: '', paras: [], tables: [[['위반행위', '1차(천원)', '2차(만원)'], ['가', '300', '40']]] }), 400_000);
  // 표 머리에 단위가 없으면 예전처럼 별표 글의 단위, 표 머리 다른 칸에 적은 단위는 금액 칸 모두에
  assert.equal(annexFineWon({ header: '[별표]', title: '과태료 부과기준', paras: ['(단위 : 천원)'], tables: [[['위반행위', '금액'], ['가', '1,500']]] }), 1_500_000);
  assert.equal(annexFineWon({ header: '', title: '', paras: [], tables: [[['위반행위', '과태료 금액(단위: 천원)', '', ''], ['', '1차', '2차', '3차'], ['가', '100', '200', '300']]] }), 300_000);
  // “○○원”으로 적은 칸은 단위와 상관없이 그대로
  assert.equal(await fine(TXT2, A([[['위반행위', '근거 법조문', '과태료 금액(원)'], ['가', '법 제34조제2항', '80만원']]])), over('80만원'));
});

test('과태료 별표 단위: 맨 숫자는 금액 칸에서만 — 부과 건수·가산율(%)·사용료 칸은 금액이 아님', async () => {
  // C6 — 근거 칸 없는 표의 “부과 건수” 600 (예전: 60만원으로 표시)
  assert.equal(await fine(TXT2, A([[['위반행위', '부과 건수', '과태료 금액(단위: 천원)'], ['가', '600', '300']]])), null);
  // C7 — “과태료 가산율(%)” 700
  assert.equal(await fine(TXT2, A([[['위반행위', '근거 법조문', '과태료 금액(천원)', '과태료 가산율(%)'], ['가', '법 제34조제2항', '300', '700']]])), null);
  // C8 — “1회 사용료(천원)” 900
  assert.equal(await fine(TXT2, A([[['위반행위', '근거 법조문', '1회 사용료(천원)', '과태료 금액(천원)'], ['가', '법 제34조제2항', '900', '300']]])), null);
  // 위아래로 합친 머리 “과태료 / 가산율(%)”도 금액 칸이 아니다
  assert.equal(annexFineWon({ header: '', title: '', paras: ['(단위: 천원)'], tables: [[['위반행위', '과태료', '과태료'], ['', '금액', '가산율(%)'], ['가', '300', '700']]] }), 300_000);
  // 그 표의 진짜 금액 칸은 그대로 읽는다 — 1차·2차·3차, N회 위반, 위반건수별
  assert.equal(await fine(TXT2, A([[['위반행위', '부과 건수', '과태료 금액(단위: 천원)'], ['가', '600', '800']]])), over('80만원'));
  assert.equal(await fine(TXT2, A([[['위반행위', '근거 법조문', '1차', '2차', '3차 이상'], ['가', '법 제34조제2항', '20', '40', '60']]], { paras: ['(단위: 만원)'] })), over('60만원'));
  assert.equal(annexFineWon({ header: '', title: '', paras: ['(단위: 만원)'], tables: [[['위반행위', '1회 위반', '2회 위반'], ['가', '20', '70']]] }), 700_000);
  assert.equal(annexFineWon({ header: '', title: '', paras: ['(단위: 만원)'], tables: [[['위반행위', '위반횟수별 과태료 금액'], ['가', '70']]] }), 700_000);
});

test('과태료 별표: 근거 칸 없는 표는 과태료 표일 때만 예전 방식으로 맞댐 — 체납·감경·가산 표는 아님', async () => {
  const first = [H, ['가', '법 제34조제2항', '30만원']];
  // G8 — 같은 별표의 체납 표 “체납 과태료 금액 100만원 / 가산금 3만원” (예전: 100만원으로 표시)
  assert.equal(await fine(TXT2, A([first, [['구분', '체납 과태료 금액', '가산금'], ['가', '100만원', '3만원']]])), null);
  // G9 — 감경 표 “감경 한도 금액 100만원”
  assert.equal(await fine(TXT2, A([first, [['감경 사유', '감경 한도 금액'], ['수급자', '100만원']]])), null);
  // 머리에 금액 칸이 없는 표, 사용료·수수료 표
  assert.equal(await fine(TXT2, A([first, [['구분', '내용'], ['가', '100만원']]])), null);
  assert.equal(await fine(TXT2, A([first, [['구분', '사용료'], ['가', '100만원']]])), null);
  assert.equal(await fine(TXT2, A([first, [['구분', '수수료 금액'], ['가', '100만원']]])), null);
  // 과태료 표의 금액 칸이 아닌 칸에 적힌 “○○원”(위반행위 설명 속 금액)도 과태료 금액이 아니다
  assert.equal(await fine(TXT2, A([first, [['위반행위', '비고', '과태료 금액'], ['나', '5,000만원', '40만원']]])), null);
  // 과태료 표는 예전처럼 맞댄다 (B3 — 둘째 표 200만원)
  assert.equal(await fine(TXT2, A([first, [['위반행위', '과태료 금액'], ['나', '200만원']]])), over('200만원'));
  assert.equal(await fine(TXT2, A([first, [['위반행위', '1차', '2차'], ['나', '40만원', '80만원']]])), over('80만원'));
  // 과태료 표 안의 가산금 칸만 빼고 금액 칸은 본다
  assert.equal(await fine(TXT2, A([first, [['위반행위', '과태료 금액', '가산금'], ['나', '40만원', '300만원']]])), null);
  assert.equal(await fine(TXT2, A([first, [['위반행위', '과태료 금액', '가산금'], ['나', '90만원', '3만원']]])), over('90만원'));
});

test('과태료 별표: 표 맨 위에 함께 들어온 제목·일반기준 줄(가로로 합친 줄)은 칸 머리가 아니다', async () => {
  // 원주시 옥외광고물 조례 별표 6 꼴 — 제목 줄의 일반기준 글에 “줄여 부과·체납”이 있어도 그 아래 금액 칸은 그대로 읽는다
  const cap = '과태료의 부과기준(제26조 관련) 1. 일반기준 가. 시장은 과태료의 2분의 1 범위에서 그 금액을 감경할 수 있다. 다만, 과태료를 체납하고 있는 위반행위자에 대해서는 그렇지 않다.';
  const span = (t, n = 5) => Array(n).fill(t);
  const real = [span('[별표 6]'), span(cap), span('2. 개별기준'), ['위반행위', '근 거 법조문', '과태료', '과태료', '과태료'], ['', '', '1차', '2차', '3차'], ['', '', '', '', ''],
    ['가. 입간판', '법 제34조제2항', '', '', ''], ['1) 연면적 1㎡ 이하', '', '14만원', '18만원', '23만원'], ['2) 연면적 1㎡ 초과', '', '40만원', '60만원', '80만원']];
  assert.equal(annexFineWon({ header: '[별표 6]', title: '', paras: [], tables: [real] }), 800_000);
  assert.equal(annexFineWon({ header: '[별표 6]', title: '', paras: [], tables: [real] }, true), 800_000);
  assert.equal(await fine(TXT2, [{ label: '별표', header: '[별표 6]', title: '', paras: [], tables: [real] }]), over('80만원'));
  // 제목 줄에 적은 단위도 그 표의 단위
  assert.equal(annexFineWon({ header: '', title: '', paras: [], tables: [[span('과태료 부과기준(단위: 만원)', 3), ['위반행위', '1차', '2차'], ['가', '20', '70']]] }), 700_000);
  // 제목 줄이 수수료·사용료 표라고 적은 표는 과태료 표가 아니다 (강릉시 옥외광고물 조례 별표 4·6 꼴)
  assert.equal(annexFineWon({ header: '', title: '', paras: [], tables: [[span('[별표 6]', 3), span('옥외광고사업 등록 수수료(제24조 관련)', 3), ['구 분', '금액', '비 고'], ['가. 신규 등록', '15,000원', '']]] }), 0);
  assert.equal(annexFineWon({ header: '', title: '', paras: [], tables: [[span('공공시설물 이용 광고물의 사용료', 3), ['공공시설물 유형', '적용기준', '금액'], ['현수막 지정게시대', '1건당', '7,700원']]] }), 0);
});

test('과태료 별표: 감경 기준 별표의 “감경 금액”은 과태료 금액이 아니다', async () => {
  const RED = [
    { label: '별표 1', header: '', title: '과태료 부과기준', paras: [], tables: [[H, ['가', '법 제34조제2항', '30만원']]] },
    { label: '별표 2', header: '', title: '과태료 감경기준', paras: [], tables: [[['감경 사유', '감경 금액'], ['기초생활수급자', '100만원']]] },
  ];
  // G2~G4 — 예전에는 별표 2의 100만원을 과태료로 읽어 표시했다
  assert.equal(await fine('시장은 법 제34조제2항에 따른 과태료를 별표 2의 감경기준에 따라 감경하여 부과할 수 있다.', RED), null);
  assert.equal(await fine('시장은 법 제34조제2항에 따른 과태료를 별표 2에 해당하면 감경하되, 감경한 금액으로 부과하고 그 사유를 기록한다.', RED), null);
  assert.equal(await fine('① 시장은 별표 2에 해당하면 과태료를 감경할 수 있다. ② 법 제34조제2항에 따른 과태료의 부과기준은 별표 1과 같다.', RED), null);
  // 근거 칸이 없는 과태료 별표(표 하나)는 예전 그대로 — 머리가 없는 표도
  assert.equal(await fine(TXT2, A([[['위반행위', '과태료 금액'], ['가', '100만원']]])), over('100만원'));
  assert.equal(await fine(TXT2, A([[['가. 신고하지 않은 경우', '100만원']]])), over('100만원'));
});
