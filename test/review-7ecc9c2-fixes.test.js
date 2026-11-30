// 2026. 10. 17. 7ecc9c2 검토 지적 — 재현 입력을 그대로 고정
//   과태료 한도(매출액·계약금액 등 다른 금액의 “N원 이하로”)는 test/fine-won-table.test.js 표에, 여기는 대비표 표시
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { dashDiff } = await import('../src/ordinance/render.js');
const { renderAmendReport } = await import('../src/report/amend-html.js');

const report = (compareRows) => renderAmendReport({
  st: { name: '대전광역시 지방공무원 인사 규칙', org: '대전광역시', effective: '20260101', link: '#' },
  draft: { edits: [], addenda: ['이 규칙은 공포한 날부터 시행한다.'] },
  amendLines: ['대전광역시 지방공무원 인사 규칙 일부를 다음과 같이 개정한다.'],
  compareRows,
  check: { summary: { ops: 1, opsOk: 1, errors: 0 }, issues: [] },
  title: '시험',
  files: { hwpx: 'a.hwpx' },
});
const rowOf = (html, lead) => html.match(new RegExp(`<tr><td>\\s*${lead}[\\s\\S]*?</tr>`))[0];

test('1 [하]: 대비표 — 드러낸 어절 뒤 이어진 대시는 한 묶음(“---- ---- ----”로 끊지 않음)', () => {
  // 7ecc9c2: “--------안전 및 ---------------- ----------------”
  assert.equal(dashDiff('「시설물의 안전관리 및 유지관리에 관한 특별법」에 따른', '「시설물의 안전 및 유지관리에 관한 특별법」에 따른'), '---------안전 및 ------------------------------');
  // 정비안 「대전광역시 공유재산 관리 조례」 — 드러낸 어절 뒤 여섯 덩어리가 하나로
  const d = dashDiff('「고용보험법 및 산업재해보상보험의 보험료징수 등에 관한 법률」 제5조제1항 또는 제5조제2항에 따른', '「고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률」 제5조제1항 또는 제5조제2항에 따른');
  assert.match(d, /^「고용보험 및 -+$/);
  // 바꾼 어절 뒤에 이어진 생략도 한 묶음
  assert.equal(dashDiff('위원장은 부시장이 되고 위원은 시장이 위촉한다.', '위원장은 시장이 되고 위원은 시장이 위촉한다.'), '--------시장이 되고 ---------------------.');
});

test('2 [하]: HTML 대비표 — 어절 일부를 지워 줄 전체가 드러난 개정안 칸에도 현행과 다른 어절에 <mark>', () => {
  // 정비안 「대전광역시 지방공무원 인사 규칙」 제2항제9호 — 7ecc9c2는 <mark>가 하나도 없어 안 바뀐 줄처럼 보였음
  const html = report([[['    9. 「승강기시설 안전관리법」'], ['    9. ' + dashDiff('「승강기시설 안전관리법」', '「승강기 안전관리법」')]]]);
  assert.ok(rowOf(html, '9\\.').includes('9. <mark>「승강기</mark> 안전관리법」'));
  // 어절 가운데 글자만 지운 바꾸기(문화체육관광부장관 → 문화체육부장관)는 새 어절에 앞뒤가 다 보이므로 바뀐 어절만 드러내고 사이는 대시
  //   (전체검토2 8번 — 7ecc9c2부터 뒤 어절까지 드러내던 것을 되돌림)
  const h2 = report([[['  3. 문화체육관광부장관 및 행정안전부장관'], ['  3. ' + dashDiff('문화체육관광부장관 및 행정안전부장관', '문화체육부장관 및 행정부장관')]]]);
  const r2 = rowOf(h2, '3\\.');
  assert.ok(r2.includes('문화체육부장관</mark><span class="dash" title="현행과 같음">⋯</span><mark>행정부장관</mark>'), r2);
  // 대시가 있는 줄·(현행과 같음)·<신  설>은 그대로
  const h3 = report([[['② 위원회는 15명 이내의 위원으로 구성한다.'], ['② ' + dashDiff('위원회는 15명 이내의 위원으로 구성한다.', '위원회는 20명 이내의 위원으로 구성한다.')]], [['③ (생  략)'], ['③ (현행과 같음)']], [['<신  설>'], ['④ 위원의 임기는 2년으로 한다.']]]);
  assert.ok(h3.includes('<span class="dash" title="현행과 같음">⋯</span><mark>20명</mark><span class="dash" title="현행과 같음">⋯</span>.</td>'));
  assert.ok(h3.includes('<td>③ (현행과 같음)</td>'));
  // 신설 칸은 칸 전체가 바뀐 부분 — 한글 파일 밑줄과 같은 범위(24차 L7)
  assert.ok(h3.includes('<td><mark>④ 위원의 임기는 2년으로 한다.</mark></td>'));
});
