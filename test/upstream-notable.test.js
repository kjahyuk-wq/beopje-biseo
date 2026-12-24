// 신구조문을 받지 못한 법령을 ‘바뀐 것 없음’으로 두지 않는다, 붙여 쓴 제명으로도 이미 있는 조례를 찾는다 (2026. 12. 24.)
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { upstreamCheck } = await import('../src/upstream/index.js');
const { collectReferences } = await import('../src/enact/reference.js');
const { resolveHome } = await import('../src/home.js');
const home = resolveHome('대전광역시');

test('신구조문 대비 자료를 받지 못하면 현행 시행일로 견주고, 받지 못했다고 적는다', async () => {
  const r = await upstreamCheck('1246983'); // 대전고암미술문화재단 조례 — 저장본에 「지역문화진흥법」 신구법 비교가 없다
  const l = r.laws.find((x) => x.name === '지역문화진흥법');
  assert.equal(l.noTable, 'notSaved');
  assert.ok(l.lawEffective > r.ordinance.effective);
  assert.equal(l.status, 'changed', '전에는 ‘바뀐 것 없음’이었다');
  assert.equal(l.revision, null);
});

test('붙여 쓴 “청년기본조례”로도 우리 기관에 이미 있는 조례를 찾는다', async () => {
  const r = await collectReferences({ name: '청년기본조례', laws: [], regions: [], home });
  assert.ok(r.existing?.includes('대전광역시 청년 기본 조례'));
  assert.equal(r.existingSame, true);
});
