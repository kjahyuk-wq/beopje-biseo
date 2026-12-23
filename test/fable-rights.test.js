// 권리 제한ㆍ용어ㆍ위임 단계 — 2026. 12. 22. 되짚어 찾은 결함
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rightsCollector } from '../src/checkup/rights.js';
import { termRefsOf, aliasRefsOf } from '../src/checkup/terms.js';
import { unitsOfSubject } from '../src/delegate/mandate.js';

const rights = (name, ...arts) => {
  const c = rightsCollector();
  c.add({ name, kind: '조례', articles: arts.map(([title, text], i) => ({ label: `제${i + 1}조`, title, text: `제${i + 1}조(${title}) ${text}` })) }, { name, mst: 'x' });
  return c.groups(new Map()).flatMap((g) => g.items);
};
const GOAL = ['목적', '이 조례는 필요한 사항을 규정함을 목적으로 한다.'];

test('제명에 “지원”이 들었다고 공사 관계자를 혜택 받는 쪽으로 보지 않는다', () => {
  const t = ['책무', '해체공사관계자는 건축물 해체공사 현장의 노동자에 대한 안전교육을 실시하여야 한다.'];
  assert.equal(rights('대전광역시 건축물 해체공사 안전관리 지원 조례', GOAL, t)[0].tier, rights('대전광역시 건축물 해체공사 안전관리에 관한 조례', GOAL, t)[0].tier);
  const s = rights('대전광역시 시험 지원 조례', GOAL, ['비밀 준수', '제3조에 따른 사업에 종사하였던 사람은 업무상 알게 된 비밀을 누설하여서는 아니 된다.'])[0];
  assert.equal(s.tier, 3);
  assert.doesNotMatch(s.ground, /혜택/);
  // 지원받는 쪽은 그대로
  assert.match(rights('대전광역시 시험 지원 조례', GOAL, ['사후관리', '대상 기업은 사업 결과를 시장에게 보고하여야 한다.'])[0].ground, /혜택을 받는 쪽/);
});
test('괄호 안의 “다.”에서 문장을 끊지 않는다', () => {
  const [x] = rights('대전광역시 자연유산 조례', GOAL, ['반입 제한', '누구든지 자연유산과 동일한 종(아종을 포함한다. 이하 이 조에서 같다)을 반입하여서는 아니 된다.']);
  assert.equal(x.who, '누구든지');
  assert.match(x.text, /^누구든지/);
  // “도지정문화유산”의 지정은 지원ㆍ지정 관계가 아니다
  assert.ok(rights('충청북도 문화유산 조례', GOAL, ['행정명령', '도지사는 도지정문화유산(보호물을 포함한다. 이하 이 조에서 같다)의 관리에 필요하다고 인정하면 다음 각 호의 사항을 명할 수 있다.']).length);
});
test('과태료를 “부과ㆍ징수 한다”, “부과·징수하되”로 적어도 금전 제재', () => {
  for (const v of ['부과한다', '부과ㆍ징수 한다', '부과·징수한다', '부과·징수하되, 1차 위반 시에는 5만원으로 한다']) assert.equal(rights('충청북도 시험 조례', GOAL, ['과태료', `도지사는 금연구역에서 흡연을 한 사람에게 10만원 이하의 과태료를 ${v}.`])[0]?.cite, '금전 제재', v);
});
test('공공시설 이용허가는 조 제목이 달라도 같고, 도시공원 사용허가는 남는다', () => {
  for (const [t, s] of [['이용허가', '시설(이하 “시설”이라 한다)을 이용하려는'], ['사용허가', '시설을 사용하려는'], ['사용ㆍ수익 허가', '시설을 사용하려는']]) assert.deepEqual(rights('충청북도 회관 운영 조례', GOAL, [t, `회관의 ${s} 자는 도지사에게 허가를 받아야 한다.`]), [], t);
  assert.equal(rights('대전광역시 도시공원 조례', GOAL, ['도시공원의 사용허가', '문화행사를 위하여 도시공원의 일정한 지역을 사용하려는 자는 시장의 허가를 받아야 한다.']).length, 1);
  assert.deepEqual(rights('괴산군 공유재산 관리 조례', GOAL, ['사무의 위임', '관리사무를 위임받은 자가 공유재산을 매각하려는 경우에는 총괄재산관리관의 승인을 받아야 한다.']), []);
});
test('용어 — 기구 이름 속 기관장, 법 조문 바로 뒤 괄호 안의 옛말, 동물에 쓴 “불구”', () => {
  const o = (...ts) => ({ name: '충청북도 시험 조례', articles: ts.map((text, i) => ({ label: `제${i + 1}조`, title: '시험', text: `제${i + 1}조(시험) ${text}` })) });
  const def = '이 조례는 충청북도지사(이하 “도지사”라 한다)의 공약을 정한다.';
  assert.equal(aliasRefsOf(o(def, '충청북도지사 공약사업 평가·자문위원회(이하 “위원회”라 한다)를 둔다.'), ['충청북도']).length, 0);
  assert.equal(aliasRefsOf(o(def, '충청북도지사 소속으로 공약위원회(이하 “위원회”라 한다)를 둔다.'), ['충청북도']).length, 1);
  const v = (t) => termRefsOf(o(t))[0]?.verdict;
  assert.equal(v('「산업집적활성화 및 공장설립에 관한 법률 시행규칙」 제2조제6호의2(보육시설은 제외한다)에 따른 시설을 말한다.'), 'check');
  assert.equal(v('시장은 보육시설을 지원한다.'), 'sure');
  assert.equal(v('동물을 죽게 하거나 불구가 되게 한 경우'), undefined);
  assert.equal(v('불구가 된 사람을 지원한다.'), 'check');
});
test('위임 단계 — 시ㆍ도가 함께 적힌 주어를 기초 몫으로만 보지 않는다', () => {
  for (const t of ['시ㆍ도지사나 시장ㆍ군수ㆍ구청장은 조례로 정하는 바에 따라 조치를 할 수 있다.', '특별시ㆍ광역시ㆍ특별자치도ㆍ시ㆍ군 또는 자치구는 조례로 달리 정할 수 있다.', '구역을 관할하는 특별시ㆍ광역시 또는 구역에 위치하는 시ㆍ군은 조례로 달리 정할 수 있다.']) { const u = unitsOfSubject(t); assert.ok(u.sido && u.basic, t); }
  assert.ok(!unitsOfSubject('시장ㆍ군수ㆍ구청장은 조례로 정할 수 있다.').sido);
});
