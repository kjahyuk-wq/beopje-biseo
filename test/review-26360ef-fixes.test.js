// 2026. 10. 17. 26360ef 검토 지적 — 재현 입력을 그대로 고정
//   과태료 한도(총 부과액·합계액·한도금액 회귀, 임대료·재산·시가 오탐, “이하의 과태료 대상”)는 test/fine-won-table.test.js 표에,
//   여기는 대비표 대시 길이·끝 마침표
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { dashDiff } = await import('../src/ordinance/render.js');
const { renderAmendReport } = await import('../src/report/amend-html.js');

const runs = (s) => (s.match(/-{8,}/g) || []).map((d) => d.length);
const len = (s) => [...s].length;

test('1 [하]: 대비표 대시 — 이어진 생략은 원문을 합친 뒤 한 번만, 글자 수의 1.75배(상한 없음), 문장 끝 마침표는 남김', () => {
  // 26360ef: 조각마다 최소 8·최대 90개로 매긴 뒤 이어 붙여 길이가 원문과 어긋났고 끝 마침표가 대시에 묻혔음
  const d = dashDiff('위원장은 부시장이 되고 위원은 시장이 위촉한다.', '위원장은 시장이 되고 위원은 시장이 위촉한다.');
  assert.equal(d, '-'.repeat(8) + '시장이 되고 ' + '-'.repeat(Math.round(len('위원은 시장이 위촉한다') * 1.75)) + '.');
  // 국회 「공연법」 의안원문 대비표처럼 긴 항은 90개에서 자르지 않음(의안원문 ② 154자 → 대시 279개)
  const tail = '제1항에 따라 다음 각 호의 사항이 포함되는 공연예술진흥기본계획을 5년마다 수립하여 시행하여야 하며, 공연예술의 지역적 균형발전을 도모하기 위하여 지방자치단체의 장은 문화체육관광부장관이 요청할 경우 그 기본계획의 수립과 시행에 필요한 자료를 제출하여야 한다';
  const long = dashDiff(`시장은 ${tail}.`, `도지사는 ${tail}.`);
  assert.ok(long.startsWith('도지사는-'));
  assert.ok(long.endsWith('-.'));
  assert.deepEqual(runs(long), [Math.round(len(tail) * 1.75)]);
  assert.ok(runs(long)[0] > 90);
  // 짧은 어절 하나만 남아도 대시로 보이게 8개 이상
  assert.equal(dashDiff('위원회는 10명 이내로 구성한다.', '위원회는 15명 이내로 구성한다.'), '--------15명--------------.');
});

test('2 [하]: HTML 대비표 — 대시 뒤 줄 끝 마침표는 바뀐 글이 아니라 <mark> 없이', () => {
  const html = renderAmendReport({
    st: { name: '대전광역시 시험 조례', org: '대전광역시', effective: '20260101', link: '#' },
    draft: { edits: [], addenda: ['이 조례는 공포한 날부터 시행한다.'] },
    amendLines: ['대전광역시 시험 조례 일부를 다음과 같이 개정한다.'],
    compareRows: [[['② 위원회는 15명 이내의 위원으로 구성한다.'], ['② ' + dashDiff('위원회는 15명 이내의 위원으로 구성한다.', '위원회는 20명 이내의 위원으로 구성한다.')]]],
    check: { summary: { ops: 1, opsOk: 1, errors: 0 }, issues: [] },
    title: '시험',
    files: { hwpx: 'a.hwpx' },
  });
  assert.ok(html.includes('<mark>20명</mark><span class="dash" title="현행과 같음">⋯</span>.</td>'));
  assert.ok(!html.includes('<mark>.</mark>'));
});
