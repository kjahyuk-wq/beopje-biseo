// 가져온 조문의 이름 바꾸기ㆍ의견 글ㆍ절차 조례 읽기(페이블 5차, 2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { adoptText } from '../src/delegate/skeleton.js';
import { resolveHome } from '../src/home.js';
import { refreshMandatory } from '../src/law/mandatory.js';
const ad = (home, peer, s) => { const r = adoptText(s, peer, resolveHome(home)); return [r.text, r.marks.map((m) => m.where ?? m.kind)]; };

test('늘어놓은 기관장 말과 장터 뜻의 “시장”은 바꾸지 않는다', () => {
  assert.equal(ad('대전광역시', '경기도', '도지사는 시ㆍ도지사 협의회의 의견을 듣는다.')[0], '시장은 시ㆍ도지사 협의회의 의견을 듣는다.');
  const [t, m] = ad('충청남도', '부산광역시', '시장은 전통시장 및 시장 상인을 지원하고, 시장ㆍ군수와 협의한다. 시장 활성화 계획은 시장이 정한다.');
  assert.equal(t, '도지사는 전통시장 및 시장 상인을 지원하고, 시장ㆍ군수와 협의한다. 시장 활성화 계획은 도지사가 정한다.');
  assert.ok(m.includes('이름 바꿈'));
  assert.equal(ad('충청남도', '부산광역시', '위원회는 시장 소속으로 둔다.')[0], '위원회는 도지사 소속으로 둔다.');
});

test('남은 단위 말은 알리고, 보통 낱말은 남의 이름이라 하지 않는다', () => {
  assert.deepEqual(ad('대전광역시', '전북특별자치도', '도민의 의견을 듣고 도의회에 보고한다. 제도는 도로교통과 같다.')[1], ['도민', '도의회']);
  assert.deepEqual(ad('강원특별자치도 춘천시', '대전광역시 유성구', '구는 구민에게 알린다.')[1], ['구', '구민']);
  assert.deepEqual(ad('대전광역시', '부산광역시', '인구 감소와 재해복구, 행정기구의 정비, 경관지구에 관한 사항')[1], []);
  assert.deepEqual(ad('대전광역시', '인천광역시', '해운대구에 둔다. 부산진구와 협의한다.')[1], ['해운대구', '부산진구']);
  assert.match(ad('대전광역시', '경기도 수원시', '수원시는 수원시설관리공단에 위탁한다.')[0], /^대전시는 수원시설관리공단/);
});

test('저장본만 쓰는 설정에서는 마련현황을 받지 않는다', async () => {
  const was = process.env.LAW_OFFLINE;
  process.env.LAW_OFFLINE = '1';
  try { await assert.rejects(refreshMandatory('대전', { force: true }), /LAW_OFFLINE/); } finally { if (was === undefined) delete process.env.LAW_OFFLINE; else process.env.LAW_OFFLINE = was; }
});
