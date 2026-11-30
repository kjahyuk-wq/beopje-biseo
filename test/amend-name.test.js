// 조례 고치기 — 제명(조례 이름) 바꾸기 (2026. 11. 23.)
// 충남 인재개발원 시설사용료 조례(2018년 판 → 2021. 12. 실제 개정: 공무원교육원 → 인재개발원) 재현에서 AI가 “제명” 지시를 냈는데
// 조문 위치가 아니라고 받지 않던 것. AI 지시문은 그대로 두고, 프로그램이 “제명” 지시를 받아 개정문 첫 지시와 대비표 첫 행으로 만든다.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { structureOrdinance } = await import('../src/ordinance/structure.js');
const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
const { buildAmendment, buildCompareRows, selfCheck, nameLine, nameRow } = await import('../src/ordinance/render.js');

const NAME = '충청남도 공무원교육원 시설사용료 징수 조례';
const st = structureOrdinance({ name: NAME, articles: [
  { jo: 1, text: '제1조(목적) 이 조례는 충청남도 공무원교육원의 시설 사용허가 및 사용료 징수에 관하여 필요한 사항을 규정함을 목적으로 한다.' },
  { jo: 2, text: '제2조(사용료) 교육원의 시설사용료 기준은 별표와 같다.' },
] });

const build = (edits) => {
  const { ok, errors } = validateEdits(st, edits);
  const nameEdit = ok.find((e) => e.type === 'name');
  const applied = applyEdits(st, ok);
  const lines = buildAmendment(st.name, applied);
  const rows = buildCompareRows(applied);
  if (nameEdit) { lines.splice(1, 0, nameLine(nameEdit.oldName, nameEdit.newName)); rows.unshift(nameRow(nameEdit.oldName, nameEdit.newName)); }
  return { ok, errors, nameEdit, lines, rows, check: selfCheck(lines, rows).check };
};

test('제명 replace — 제명 안의 글자를 바꿔 새 제명을 만들고, 개정문 첫 지시·대비표 첫 행으로 넣으며 자체 대조가 맞다', () => {
  const r = build([
    { type: 'replace', target: '제명', find: '공무원교육원', replace: '인재개발원' },
    { type: 'replace', target: '제1조', find: '공무원교육원의', replace: '인재개발원의' },
  ]);
  assert.equal(r.errors.length, 0);
  assert.equal(r.nameEdit.newName, '충청남도 인재개발원 시설사용료 징수 조례');
  assert.equal(r.lines[0], `${NAME} 일부를 다음과 같이 개정한다.`); // 일부개정은 현행 이름으로 부른다
  assert.equal(r.lines[1], '제명 “충청남도 공무원교육원 시설사용료 징수 조례”를 “충청남도 인재개발원 시설사용료 징수 조례”로 한다.');
  assert.deepEqual(r.rows[0], [[NAME], ['충청남도 인재개발원 시설사용료 징수 조례']]);
  assert.equal(r.check.summary.errors, 0);
  assert.equal(r.check.summary.opsOk, r.check.summary.ops);
});

test('제명 title — 새 제명 전체를 준 지시(「」·띄어쓰기는 다듬음), 제명만 바꾸는 개정도 자체 대조가 맞다', () => {
  const r = build([{ type: 'title', target: '조례명', replace: '「충청남도  인재개발원 시설사용료 징수 조례」' }]);
  assert.equal(r.errors.length, 0);
  assert.equal(r.nameEdit.newName, '충청남도 인재개발원 시설사용료 징수 조례');
  assert.equal(r.lines.length, 2);
  assert.equal(r.check.summary.errors, 0);
  assert.equal(r.check.summary.opsOk, 1);
});

test('제명 지시 거부 — 없는 글자, 지금과 같은 이름, 조례를 규칙으로 바꾸는 이름, 삭제', () => {
  assert.match(build([{ type: 'replace', target: '제명', find: '인재개발원', replace: '연수원' }]).errors[0].message, /제명 .*에 “인재개발원”이\(가\) 없습니다/);
  assert.match(build([{ type: 'title', target: '제명', replace: NAME }]).errors[0].message, /지금 제명.*과 같습니다/);
  assert.match(build([{ type: 'title', target: '제명', replace: '충청남도 인재개발원 시설사용료 징수 규칙' }]).errors[0].message, /“조례”로 끝나야/);
  assert.match(build([{ type: 'delete', target: '제명' }]).errors[0].message, /제명은 바꿀 수만/);
});

test('제명 replace 여러 개는 하나의 제명 지시로 모은다', () => {
  const r = build([
    { type: 'replace', target: '제명', find: '공무원교육원', replace: '인재개발원' },
    { type: 'replace', target: '제명', find: '징수 조례', replace: '징수에 관한 조례' },
  ]);
  assert.equal(r.ok.filter((e) => e.type === 'name').length, 1);
  assert.equal(r.nameEdit.newName, '충청남도 인재개발원 시설사용료 징수에 관한 조례');
  assert.equal(r.check.summary.errors, 0);
});

// 이름(기관 이름) 바꾸기 — AI가 제명 지시를 내지 않아도 본문에서 남김없이 바꾼 이름이 제명에 있으면 제명도 맞추고,
// 같은 이름이 글 속에 나오는 다른 자치법규를 찾는다 (대전 시설사용료 조례 “인재개발원 → 공무원교육원” 실측, 2026. 11. 23.)
const { renamePairs, renamedTitle, findNameElsewhere } = await import('../src/ordinance/xref.js');

test('이름 바꾸기 짝 — 바뀐 낱말을 어절까지 넓히고, 고친 뒤에도 남는 낱말·「」 인용은 빼며, 제명에 긴 짝부터 적용', () => {
  const edits = [
    { type: 'replace', find: '대전광역시인재개발원', replace: '대전광역시공무원교육원' },
    { type: 'replace', find: '대전광역시인재개발원장(', replace: '대전광역시공무원교육원장(' },
    { type: 'replace', find: '「공원녹지법」', replace: '「도시공원 및 녹지 등에 관한 법률」' },
    { type: 'replace', find: '50퍼센트', replace: '80퍼센트' },
  ];
  const pairs = renamePairs(edits, '제1조(목적) 이 조례는 대전광역시공무원교육원의 …');
  assert.deepEqual(pairs, [{ from: '대전광역시인재개발원장', to: '대전광역시공무원교육원장' }, { from: '대전광역시인재개발원', to: '대전광역시공무원교육원' }]);
  assert.equal(renamedTitle('대전광역시인재개발원 시설사용료 징수조례', pairs), '대전광역시공무원교육원 시설사용료 징수조례');
  // 고친 뒤에도 옛 이름이 남으면(몇 곳만 고침) 이름 바꾸기가 아니다
  assert.deepEqual(renamePairs(edits.slice(0, 1), '… 대전광역시인재개발원에 둔다'), []);
  // 충남: “공무원교육원”과 “교육원”이 함께 바뀌어도 제명은 긴 짝으로 — “공무원인재개발원”이 되지 않게
  const cn = renamePairs([{ type: 'replace', find: '교육원 교육과정', replace: '인재개발원 교육과정' }, { type: 'replace', find: '공무원교육원', replace: '인재개발원' }], '인재개발원 교육과정');
  assert.equal(renamedTitle('충청남도 공무원교육원 시설사용료 징수 조례', cn), '충청남도 인재개발원 시설사용료 징수 조례');
});

test('같은 이름이 나오는 다른 자치법규 — 우리 기관 이름을 뗀 말로 찾고, 다른 기관 이름 안에 든 것과 자기 자신은 뺀다', async () => {
  const st = { name: '대전광역시인재개발원 시설사용료 징수조례', mst: '1', org: '대전광역시' };
  const ordinances = [
    { name: '대전광역시 행정기구 및 정원 조례', mst: '2', articles: [{ label: '제24조', title: '설치', text: '제24조(설치) ① … 대전광역시인재개발원(이하 “인재개발원”이라 한다)을 설치한다.' }] },
    { name: '대전광역시 동물보호 조례', mst: '3', articles: [{ label: '제14조의2', title: '수당', text: '「지방자치인재개발원 강사선정 및 수당지급규정」에 따른 강사수당' }] },
    { name: '대전광역시의회 기본 조례', mst: '4', articles: [{ label: '제26조', title: '소관', text: '행정자치국, 소방본부, 인재개발원, 감사위원회' }] },
    { name: '대전광역시인재개발원 시설사용료 징수조례', mst: '1', articles: [{ label: '제1조', title: '목적', text: '대전광역시인재개발원' }] },
  ];
  const r = await findNameElsewhere(st, [{ from: '대전광역시인재개발원', to: '대전광역시공무원교육원' }], { ordinances, home: { org: '대전광역시', level: 'sido', sidoKey: '대전' } });
  assert.deepEqual(r.terms, ['인재개발원']);
  assert.deepEqual(r.items.map((x) => `${x.name} ${x.where} ${x.verdict}`), ['대전광역시 행정기구 및 정원 조례 제24조 check', '대전광역시의회 기본 조례 제26조 check']);
  assert.match(r.items[0].reason, /“인재개발원”을 “공무원교육원”으로 바꿨는데 .* 부칙 ‘다른 조례의 개정’/);
});
