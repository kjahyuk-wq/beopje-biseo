// 자가진단 3번(포괄적 재위임) — 법제처 의견제시 사례 조문으로 놓침을 잰다(2026. 12. 14.)
// 자료: test/fixtures/opinion-deleg-cases.json (정답은 원문 결론을 손으로 확인한 값, regulation-review/법제처_의견제시사례/정답지_위임.json)
// 숫자가 내려가면(놓침이 늘면) 실패한다. 규칙을 더 잘 고쳐 숫자가 오르면 아래 기준을 올린다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selfCheck } from '../src/enact/selfcheck.js';
import { judge } from '../scripts/opinion-deleg.mjs';

const data = JSON.parse(readFileSync(new URL('./fixtures/opinion-deleg-cases.json', import.meta.url), 'utf8'));

test('3번 포괄적 재위임 사례 31건 중 확인 필요 9건 이상(2026. 12. 14. 전 0건)', () => {
  const three = data.cases.filter((c) => c.item === '3');
  assert.ok(three.length >= 30);
  assert.ok(three.filter((c) => judge(c) === '확인 필요').length >= 9);
});

const LAW = { name: '주차장법', provisions: [{ label: '제9조', title: '노상주차장의 주차요금 징수', text: '④ 제1항에 따른 주차요금의 요율 및 징수방법, 감면 등에 필요한 사항은 해당 지방자치단체의 조례로 정한다.', delegation: ['④ 제1항에 따른 주차요금의 요율 및 징수방법, 감면 등에 필요한 사항은 해당 지방자치단체의 조례로 정한다.'] }] };
const run = (text, existing = false) => selfCheck({ title: '부산광역시 기장군 주차장 조례', articles: [{ jo: 5, title: '주차요금의 감면', text }] }, { home: '부산광역시 기장군', laws: [LAW], existing }).items.find((x) => x.no === '3');

test('“…사항은 규칙으로 정한다” 말고도 위임받은 것을 시장ㆍ군수나 규칙에 통째로 넘기면 짚는다(의견제시 24-0311ㆍ13-0413ㆍ22-0394)', () => {
  const a = run('① 공영주차장의 주차요금은 감면할 수 있다.\n② 제1항에 따른 주차요금의 감면율은 군수가 정한다.');
  assert.equal(a.answer, 'Y'); assert.equal(a.found[0].lv, 2); assert.match(a.found[0].detail, /시장 등에게 넘긴 것으로/);
  const b = run('① 「주차장법」 제9조에 따른 주차요금은 규칙으로 정하여 징수한다.');
  assert.equal(b.found[0]?.lv, 2);
  // 이 조례 시행에 필요한 사항은 재위임이 아니다
  assert.equal(run('이 조례의 시행에 필요한 사항은 규칙으로 정한다.').found.length, 0);
});

test('이미 있는 조례의 “위원회 운영에 필요한 사항은 위원회의 의결을 거쳐 위원장이 정한다”는 참고(대전 자료)', () => {
  const r = selfCheck({ title: '대전광역시 체육진흥 조례', articles: [{ jo: 10, title: '운영세칙', text: '이 조례에 정한 것 외에 협의회 운영 및 실무협의회 설치ㆍ운영 등에 필요한 사항은 협의회의 의결을 거쳐 위원장이 정한다.' }] },
    { home: '대전광역시', laws: [{ name: '국민체육진흥법', provisions: [{ label: '제5조', title: '체육진흥협의회', text: '③ 협의회의 구성ㆍ운영 등에 필요한 사항은 조례로 정한다.', delegation: ['③ 협의회의 구성ㆍ운영 등에 필요한 사항은 조례로 정한다.'] }] }], existing: true }).items.find((x) => x.no === '3');
  assert.equal(r.found[0]?.lv, 3); assert.equal(r.found[0].why, '위원회 안의 운영 세칙');
});
