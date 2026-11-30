// 2026. 10. 17. 전체 검토 2 뒤 마지막 검토(8b9ffa5)의 작은 지적 — 재현 입력을 그대로 고정
//   1 과태료 안전망은 과태료 쪽 금액만   2 부칙 경과조치의 조 제목 줄   3 숫자만 든 꺾쇠는 연혁 꼬리표가 아님
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { checkEnactment, fineSafetyWon } = await import('../src/enact/check.js');
const { procedureFor } = await import('../src/procedure/index.js');
const { stripHistoryTags } = await import('../src/bill/text.js');

const GENERAL = '과태료 — 조례 위반 행위에 1천만원 이하인지, 다른 법률이 따로 정한 과태료와 겹치지 않는지 확인 (지방자치법 제34조)';
const run = async (title, text) => {
  const draft = { title: '대전광역시 시험 조례', articles: [{ jo: 1, title: '목적', text: '이 조례는 시험을 목적으로 한다.', basis: [] }, { jo: 2, title, text, basis: [] }] };
  return (await checkEnactment(draft, { laws: [], similar: [] }, { verifyCitations: false })).issues.filter((x) => x.article === `제2조(${title})` && /과태료/.test(x.title));
};

test('1: 과태료 안전망 — 과태료와 무관한 금액(기금 재원·보조금·사업비·예산·보증금·매출·피해액·기금 적립)에는 “한도를 확실히 읽지 못했습니다”를 띄우지 않고 일반 확인', async () => {
  const N = [
    ['기금의 재원', '기금은 출연금, 과태료 수입, 그 밖의 수입으로 조성하며, 기금의 총액은 50억원 이내로 한다.'],
    ['과태료', '① 제5조를 위반한 자에게는 300만원 이하의 과태료를 부과한다.\n② 시장은 사업비 2천만원 이상의 사업을 하는 자가 제5조를 위반하면 과태료를 2분의 1 범위에서 가중할 수 있다.'],
    ['보조금 환수', '시장은 보조금 5천만원을 초과하여 부정수급한 자에게 보조금을 환수하고, 「보조금 관리에 관한 법률」에 따른 과태료 부과를 요청할 수 있다.'],
    ['지원', '시장은 1억원 이내에서 사업비를 지원할 수 있다. 다만, 최근 1년 이내에 과태료 처분을 받은 자는 제외한다.'],
    ['과태료', '제5조를 위반한 자에게는 제3조에 따른 보증금(2천만원)을 돌려주지 아니하는 것 외에 200만원 이하의 과태료를 부과한다.'],
    ['과태료', '연 매출 10억원 이상의 사업자가 제5조를 위반한 경우에는 500만원 이하의 과태료를 부과한다.'],
    ['위원회', '위원회는 과태료 부과기준에 관한 사항을 심의한다. 위원회 운영 예산은 연 2천만원 범위에서 편성한다.'],
    ['과태료', '① 과태료는 100만원 이하로 한다.\n② 징수한 과태료는 연 3천만원 한도에서 기금에 적립한다.'],
    ['과태료', '제5조를 위반한 자에게는 일천만원 이하의 과태료를 부과한다.'],
    ['과태료', '위반행위로 인한 피해액이 1억원 이하인 경우에는 100만원, 1억원을 초과하는 경우에는 500만원의 과태료를 부과한다.'],
    ['과태료', '제1조를 위반한 자에게는 사업비 3천만원 이하의 사업에 한하여 20만원 이하의 과태료를 부과한다.'],
  ];
  for (const [title, text] of N) {
    const is = await run(title, text);
    assert.deepEqual(is.map((x) => `${x.level} ${x.title}`), [`warn ${GENERAL}`], text);
    assert.deepEqual(fineSafetyWon(title, text), [], text);
  }
  // 과태료 쪽 금액은 그대로 안전망에 걸림 — 조 제목이 과태료면 조문 전체, 아니면 “과태료”가 든 문장
  assert.deepEqual(fineSafetyWon('과태료', '제1조를 위반한 자에게 3천만원 상당의 과태료를 부과한다.'), ['3천만원']);
  assert.deepEqual(fineSafetyWon('과태료', '제1조를 위반한 자에게는 다음의 금액을 부과한다. 금액은 2천만원으로 한다.'), ['2천만원']);
  assert.deepEqual(fineSafetyWon('위반 시 조치', '시장은 사업비를 지원한다. 위반한 자에게 3천만원 상당의 과태료를 부과한다.'), ['3천만원']);
  const is = await run('위반 시 조치', '시장은 2천만원 이내에서 사업비를 지원한다. 위반한 자에게 3천만원 상당의 과태료를 부과한다.');
  assert.deepEqual(is.map((x) => x.title), ['과태료 한도를 확실히 읽지 못했습니다 — 조문에 1천만원을 넘는 금액(3천만원)이 있어 지방자치법 제34조 한도를 확인하세요']);
});

test('2: 절차 — 부칙 경과조치의 조 제목이 따로 한 줄이어도 제목의 “과태료” 때문에 과태료 한도·규제 심사가 붙지 않음', () => {
  const steps = (addenda) => procedureFor({ kind: '조례', mode: 'amend', org: '대전광역시', text: '제3조 중 “가”를 “나”로 한다.', addenda, today: '2026-10-17' })
    .steps.map((s) => s.id).filter((x) => /fine|regulation|corruption/.test(x));
  assert.deepEqual(steps('제2조(과태료에 관한 경과조치)\n이 조례 시행 전의 위반행위에 대한 과태료는 종전의 규정에 따른다.'), []);
  assert.deepEqual(steps('제2조(과태료에 관한 경과조치)\r\n이 조례 시행 전의 위반행위에 대한 과태료는 종전의 규정에 따른다.'), []);
  assert.deepEqual(steps('제2조(과태료에 관한 경과조치) 이 조례 시행 전의 위반행위에 대한 과태료는 종전의 규정에 따른다.'), []);
  // 부칙에 새로 둔 과태료는 제목 줄이 따로여도 전처럼 잡음
  assert.ok(steps('제3조(과태료)\n제5조를 위반한 자에게는 2천만원 이하의 과태료를 부과한다.').includes('fine'));
  assert.ok(steps('제3조(과태료) 제5조를 위반한 자에게는 2천만원 이하의 과태료를 부과한다.').includes('fine'));
});

test('3: 연혁 꼬리표 — 숫자만 든 꺾쇠(“〈1〉”·“<1>”·“＜2＞”)는 지우지 않음, 꼬리표(개정·신설·삭제·날짜)는 전처럼 지움', () => {
  assert.equal(stripHistoryTags('다음 각 호의 구분〈1〉에 따른다.'), '다음 각 호의 구분〈1〉에 따른다.');
  assert.equal(stripHistoryTags('별표 <1>과 같다.'), '별표 <1>과 같다.');
  assert.equal(stripHistoryTags('서식 ＜2＞에 따른다.'), '서식 ＜2＞에 따른다.');
  assert.equal(stripHistoryTags('서식 <3〉에 따른다.'), '서식 <3〉에 따른다.');
  assert.equal(stripHistoryTags('한다.〈개정 2004.4.14., 2015.12.31.〉'), '한다.');
  assert.equal(stripHistoryTags('한다. ＜본조신설 2010.1.1＞'), '한다.');
  assert.equal(stripHistoryTags('한다. ＜전문개정 2010.1.1＞'), '한다.');
  assert.equal(stripHistoryTags('1. 삭제＜2005.5.10＞'), '1. 삭제');
  assert.equal(stripHistoryTags('한다. <개정 2020. 3. 24.>'), '한다.');
});
