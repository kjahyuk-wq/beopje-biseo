/**
 * 별표 요금 비교(src/checkup/byeolpyo-fees.js) — 대전 시범
 * 정답 사례: 「대전광역시 갑천생태호수공원 주차장 관리 및 운영 규칙」 별표가 주차요금을 직접 정했는데
 * 「대전광역시 주차장 조례」 제5조·별표 1이 공영주차장 요금을 정하고 규칙에 맡기지 않음 → 고쳐야 함.
 * 별표 글은 실제 별표에서 뽑은 조각을 줄여 쓴다(법제처·AI 호출 없음).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitSections, isFeeSection, amountsOf, feeDelegations, findFeeIssues, citedOrdinances } from '../src/checkup/byeolpyo-fees.js';

const P = (text) => ({ type: 'para', text });
const T = (...rows) => ({ type: 'table', rows: rows.map((r) => r.map((c) => [c])) });
const art = (jo, title, body) => ({ label: `제${jo}조`, title, text: `제${jo}조(${title}) ${body}` });
const ORG = '대전광역시';
const ord = (mst, name, articles, annexBlocks = []) => ({ mst, name, kind: /규칙$/.test(name) ? '규칙' : '조례', org: ORG, articles, annexBlocks });

const PARKING_ORD = ord('2098193', '대전광역시 주차장 조례', [
  art(5, '주차요금', '① 법 제7조제1항 및 제12조제1항에 따라 시장이 설치하는 노상주차장 및 노외주차장(이하 “공영주차장”이라 한다)의 주차요금은 별표 1과 같다.'),
  art(6, '주차요금의 경감', '① 공영주차장의 주차요금은 다음 각 호와 같이 경감한다.'),
  art(10, '주차요금의 징수', '③ 그 밖에 주차요금의 징수 및 반환에 필요한 사항은 시장이 따로 정한다.'),
  art(13, '주거지 전용주차장', '② 주거지 전용주차장의 주차요금은 별표 1의 월정기주차권의 주차요금 범위에서 해당 구청장이 정한다.'),
], [[
  P('[별표 1]'), P('공영주차장 주차요금(제5조 관련)'), P('    (단위 : 원/1구획당)'),
  T(['구  분', '최초 10분', '10분 초과 후 매 10분 이내', '1일 주차권', '정기주차권(월)'],
    ['1 급지', '400', '300', '12,000', '140,000'],
    ['4 급지', '100', '100', '2,400', '43,000']),
  P('[별표 2]'), P('노상주차장 안내표지 규격(제8조제2항 관련)'), T(['가로', '60'], ['세로', '90']),
]]);
const PARK_ORD = ord('2165993', '대전광역시 도시공원 및 녹지 조례', [
  art(14, '사용료', '①공원 및 공원시설의 사용료는 별표 2와 같다.'),
], [[
  P('[별표 2] <개정 2014.12.31.>'), P('  공원 및 공원시설 사용료(제14조제1항 관련)'),
  T(['공원별', '종  별', '사용료(원)'], ['보문산 사정근린 공원', '축구장', '70,000'],
    ['공원전체 공통', '주 차 장', '○ 주차장 사용에 따른 주차요금 징수는「대전광역시 주차장조례」에 따른다.']),
]]);
const GAPCHEON = ord('2131559', '대전광역시 갑천생태호수공원 주차장 관리 및 운영 규칙', [
  art(1, '목적', '이 규칙은 갑천생태호수공원 주차장의 관리 및 운영에 필요한 사항을 규정함을 목적으로 한다.'),
  art(2, '정의', '이 규칙에서 사용하는 용어의 뜻은 「주차장법」 및 「대전광역시 주차장 조례」에서 정하는 바에 따른다.'),
  art(5, '주차요금', '소장은 주차장을 이용하는 차량에 대해 별표에서 정한 기준으로 주차요금을 징수한다.'),
  art(6, '주차요금의 감면', '① 다음 각 호의 어느 하나에 해당하는 차량에 대해서는 주차요금을 면제할 수 있다.'),
], [[
  P('[별표]'), P('갑천생태호수공원 주차장 사용료(제5조 관련)'), P('(단위: 원 / 1구획 당)'),
  T(['구 분', '1시간 30분 까지', '1시간 30분 초과 (1구획 당 15분 기준)', '1일 주차권', '정기주차권(월)'],
    ['일반주차구획 (소형)', '무료', '750', '9,000', '30,000'],
    ['버스주차구획 (대형)', '', '1,000', '12,000', '-']),
  P(' [비고]'), P(' 1. 입차 후 1시간 30분 미만 주차 차량의 요금은 무료로 한다.'),
]]);

test('별표 첨부를 “[별표 N] 제목”으로 나누고 요금 별표만 고른다', () => {
  const secs = splitSections(PARKING_ORD.annexBlocks[0]);
  assert.deepEqual(secs.map((s) => s.label), ['별표 1', '별표 2']);
  assert.equal(secs[0].title, '공영주차장 주차요금(제5조 관련)');
  assert.equal(isFeeSection(secs[0]), true);
  assert.equal(isFeeSection(secs[1]), false, '표지 규격은 요금 별표가 아니다');
  assert.deepEqual(amountsOf(secs[0]), [100, 300, 400, 2400, 12000, 43000, 140000]);
  const g = splitSections(GAPCHEON.annexBlocks[0]);
  assert.equal(g[0].label, '별표');
  assert.deepEqual(amountsOf(g[0]), [750, 1000, 9000, 12000, 30000]);
});

test('위임 문장: 징수·반환 절차만 맡긴 것과 다른 기관장(구청장)에게 맡긴 것은 금액 위임이 아니다', () => {
  const d = feeDelegations(PARKING_ORD);
  assert.deepEqual(d.map((x) => [x.label, x.strength]), [['제10조', 'procedure']], '시 규칙에 대해 “구청장이 정한다”는 세지 않는다');
  const amount = feeDelegations(ord('1', '대전광역시 OO체육관 조례', [art(7, '사용료', '① 체육관의 사용료는 규칙으로 정한다.')]));
  assert.equal(amount[0].strength, 'amount');
  assert.deepEqual(citedOrdinances('「주차장법」 및 「대전광역시 주차장 조례」에서'), ['대전광역시 주차장 조례']);
});

test('갑천생태호수공원 주차장 규칙: 조례 위임 없이 조례 별표와 다른 주차요금 → 고쳐야 함, 근거 조례 별표와 가리킨 줄을 붙인다', () => {
  const { findings, ok } = findFeeIssues([PARKING_ORD, PARK_ORD, GAPCHEON]);
  assert.equal(ok.length, 0);
  assert.equal(findings.length, 1);
  const f = findings[0];
  assert.equal(f.verdict, '고쳐야 함');
  assert.equal(f.rule.name, GAPCHEON.name);
  assert.equal(f.rule.label, '별표');
  const main = f.related[0];
  assert.equal(main.name, '대전광역시 주차장 조례');
  assert.equal(main.label, '별표 1');
  assert.deepEqual(main.ruleOnly, [750, 1000, 9000, 30000], '규칙 금액 가운데 조례 별표에 없는 것');
  assert.match(main.ref.line, /주차장조례」에 따른다/, '공원 조례 별표가 주차장 조례를 따르라고 한 줄');
  assert.ok(main.own.some((l) => l.label === '제5조'));
  assert.deepEqual(f.rule.relief.map((r) => r.label), ['제6조']);
  assert.ok(main.relief.some((r) => r.label === '제6조'), '감면 조항 대조용');
});

test('조례가 사용료를 규칙에 맡겼고 다른 조례 요금과 겹치지 않으면 올리지 않는다', () => {
  const o = ord('11', '대전광역시 OO체육관 관리 및 운영 조례', [art(7, '사용료', '① 체육관의 사용료는 규칙으로 정한다.')]);
  const r = ord('12', '대전광역시 OO체육관 관리 및 운영 조례 시행규칙', [art(3, '사용료', '조례 제7조에 따른 사용료는 별표와 같다.')],
    [[P('[별표]'), P('체육관 사용료(제3조 관련)'), T(['구분', '사용료'], ['주경기장', '50,000'])]]);
  const { findings, ok } = findFeeIssues([o, r]);
  assert.equal(findings.length, 0);
  assert.equal(ok.length, 1);
});

test('위임 조례도 같은 대상 조례 별표도 못 찾으면 빼지 않고 확인 필요로 남긴다(놓침 우선)', () => {
  const r = ord('21', '대전광역시 OO문화센터 운영 규칙', [art(4, '수강료', '수강료는 별표와 같다.')],
    [[P('[별표]'), P('문화센터 수강료(제4조 관련)'), T(['강좌', '수강료'], ['요가', '30,000'])]]);
  const { findings } = findFeeIssues([r]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].verdict, '확인 필요');
  assert.match(findings[0].reasons.join(' '), /찾지 못함/);
});

test('조례가 정한 범위 안에서 맡긴 것은 확인 필요', () => {
  const o = ord('31', '대전광역시 OO공원 조례', [art(9, '사용료', '② 야영장 사용료는 별표 1의 금액 범위에서 규칙으로 정한다.')],
    [[P('[별표 1]'), P('야영장 사용료 상한(제9조 관련)'), T(['구분', '금액'], ['야영장 1면', '20,000'])]]);
  const r = ord('32', '대전광역시 OO공원 조례 시행규칙', [art(2, '사용료', '야영장 사용료는 별표와 같다.')],
    [[P('[별표]'), P('야영장 사용료(제2조 관련)'), T(['구분', '금액'], ['야영장 1면', '25,000'])]]);
  const { findings } = findFeeIssues([o, r]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].verdict, '확인 필요');
  assert.deepEqual(findings[0].related[0].ruleOnly, [25000]);
});

test('체육시설 부설주차장 규칙의 주차요금은 체육시설 사용료 별표가 아니라 주차장 조례 별표와 맞대고, 부설주차장이라 확인 필요', () => {
  const sports = ord('41', '대전광역시 체육시설 관리운영 조례', [art(11, '사용료', '①체육시설의 사용료는 별표 2와 같이 정한다.')],
    [[P('[별표 2]'), P('기본 전용사용료(제11조제1항 관련)'), T(['시설', '사용료'], ['종합운동장', '70,000'])]]);
  const r = ord('42', '대전광역시 체육시설 부설주차장 관리 및 운영 규칙', [
    art(1, '목적', '이 규칙은 「대전광역시 체육시설 관리운영 조례」에 따른 체육시설 부설주차장의 운영에 필요한 사항을 정한다.'),
    art(4, '주차요금', '주차장 유료 운영시간 및 주차요금은 별표와 같다.')],
  [[P('[별표]'), P('유료 운영시간 및 주차요금(제4조 관련)'), T(['구분', '최초 30분', '1일'], ['승용', '600', '8,700'])]]);
  const { findings } = findFeeIssues([PARKING_ORD, sports, r]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].verdict, '확인 필요');
  assert.deepEqual(findings[0].related.map((x) => x.name), ['대전광역시 주차장 조례']);
  assert.equal(findings[0].related[0].via, '주차장법 근거 조례');
});

test('건강검진: 저장해 둔 별표 글이 있는 기관만 판정하고, 저장본이 없으면 조용히 빈 목록', async () => {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const { storedFeeFindings, annexFeeItemId } = await import('../src/checkup/byeolpyo-fees.js');
  const { checkupItems, sourceCount, bucketCounts } = await import('../src/report/checkup-items.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'byeolpyo-'));
  fs.mkdirSync(path.join(dir, 'text'));
  const save = (o, flSeq) => {
    const { annexBlocks, ...rest } = o;
    fs.writeFileSync(path.join(dir, 'text', flSeq + '.json'), JSON.stringify({ blocks: annexBlocks[0] ?? [] }));
    return JSON.stringify({ ...rest, annexes: annexBlocks.length ? [{ no: '1', title: '별표', flSeq }] : [] });
  };
  fs.writeFileSync(path.join(dir, 'ordinances.jsonl'), [save(PARKING_ORD, '1'), save(PARK_ORD, '2'), save(GAPCHEON, '3')].join('\n') + '\n');
  const f = storedFeeFindings('대전광역시', { dir });
  assert.equal(f.length, 1);
  assert.equal(f[0].verdict, '고쳐야 함');
  assert.match(annexFeeItemId(f[0]), /^f[0-9a-f]{12}$/);
  assert.deepEqual(storedFeeFindings('대전광역시 동구', { dir }), [], '저장본에 없는 기관');
  assert.deepEqual(storedFeeFindings('대전광역시', { dir: path.join(dir, '없음') }), [], '저장본이 없는 PC');
  const r = { annexFees: f };
  const items = checkupItems(r);
  assert.equal(items.length, 1);
  assert.equal(items[0].bucket, 1);
  assert.equal(items[0].lv, '고쳐야 함');
  assert.equal(items[0].tag, 'annexFee');
  assert.ok(items[0].more.some((t) => /지방자치법 제156조제1항/.test(t)), '근거 원문은 자세히에');
  assert.ok(items[0].more.some((t) => /주차장법 제14조제2항/.test(t)));
  assert.equal(sourceCount(r).total, 1, '놓침 금지: 줄 수와 항목 수가 같다');
  assert.equal(bucketCounts(items)[1].n, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});
