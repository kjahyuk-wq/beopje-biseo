// 새로 쓴 조문 속 인용 확인 (ordinance/cite-check.js) — 제정안 점검과 개정안 새 문구가 함께 씀
// 그리고 신·구조문대비표: 머리 본문 없는 조의 첫 항·첫 호를 지우면 번호를 살려 조 삭제처럼 보이지 않게
// LAW_OFFLINE은 api.js를 불러오기 전에 정해야 한다 — 실제 저장본으로 보는 시험이 있어서
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { checkCitations, closestName, localOrgOf } = await import('../src/ordinance/cite-check.js');
const { citeCheckFor } = await import('../src/amend-cli.js');
const { resolveHome } = await import('../src/home.js');
const { structureOrdinance } = await import('../src/ordinance/structure.js');
const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
const { buildAmendment, buildCompareRows, selfCheck } = await import('../src/ordinance/render.js');
const { checkEnactment } = await import('../src/enact/check.js');

const home = resolveHome('대전광역시');
// 흉내 조회: 우리 기관 목록, 평생교육법(제11조, 제16조①②, 제2조 1~3호)
const LAW = {
  name: '평생교육법',
  structure: {
    '2-0': { hangs: { 0: ['1', '2', '3'] }, deletedParts: [] },
    '11-0': { hangs: { 1: [], 2: [] }, deletedParts: [] },
    '16-0': { hangs: { 1: [], 2: [] }, deletedParts: [] },
    '20-0': { deleted: true, hangs: {}, deletedParts: [] },
  },
};
const lookups = {
  listOrgOrdinances: async (org) => (org === '대전광역시' ? ['대전광역시 사무의 민간위탁 조례', '대전광역시 사무의 민간위탁 조례 시행규칙', '대전광역시 지방보조금 관리 조례'].map((name) => ({ name })) : []),
  getLaw: async (nm) => (nm.replace(/\s/g, '') === '평생교육법' ? LAW : null),
  findAdminRule: async () => null,
  searchOrdinanceByTitle: async () => [],
};
const art = (text, label = '제9조(위탁)') => [{ label, text }];

test('틀린 제명: 우리 기관 목록에 없으면 가장 닮은 이름을 붙여 “고칠 것”(24차 L6 — 목록 전체와 맞대 없는 것이 확실)', async () => {
  const r = await checkCitations(art('위탁에 관한 사항은 「대전광역시 행정사무의 민간위탁 조례」에 따른다.'), { home, lookups });
  assert.equal(r.length, 1);
  assert.equal(r[0].level, 'error');
  assert.equal(r[0].similar, '대전광역시 사무의 민간위탁 조례');
  assert.equal(r[0].title, '「대전광역시 행정사무의 민간위탁 조례」를 찾지 못했습니다 — 「대전광역시 사무의 민간위탁 조례」인지 확인');
  // 맞는 제명(띄어쓰기만 다른 것 포함)은 조용히
  assert.deepEqual(await checkCitations(art('「대전광역시 사무의 민간위탁 조례」 및 「대전광역시 지방보조금관리 조례」에 따른다.'), { home, lookups }), []);
  // 조례와 그 시행규칙은 서로 닮은 이름으로 잇지 않는다
  assert.equal(closestName('대전광역시 행정사무의 민간위탁 조례', ['대전광역시 사무의 민간위탁 조례 시행규칙'], '대전광역시'), null);
});

test('없는 조·삭제된 조·없는 항은 “확인할 것”, 있는 조·항·호는 조용히', async () => {
  const ok = await checkCitations(art('「평생교육법」 제11조에 따른 시행계획, 같은 법 제16조제2항 및 「평생교육법」 제2조제1호에 따른 평생교육', '제5조(계획)'), { home, lookups });
  assert.deepEqual(ok, []);
  const bad = await checkCitations(art('「평생교육법」 제99조, 「평생교육법」 제20조 및 「평생교육법」 제11조제5항에 따른다.', '제5조(계획)'), { home, lookups });
  assert.deepEqual(bad.map((x) => [x.level, x.kind, x.title]), [
    ['warn', 'location', '「평생교육법」 제99조가 현행 법령에 없습니다 — 조 번호 확인'],
    ['warn', 'location', '「평생교육법」 제20조가 삭제된 조입니다 — 인용 조문 확인'],
    ['warn', 'location', '「평생교육법」 제11조제5항이 현행 법령에 없습니다 — 항·호 번호 확인'],
  ]);
  assert.equal(bad[0].article, '제5조(계획)');
  // 없는 법령은 이름만 알리고 조 검사는 하지 않는다
  const none = await checkCitations(art('「평생교육진흥법」 제3조에 따른다.'), { home, lookups });
  assert.deepEqual(none.map((x) => x.title), ['인용한 「평생교육진흥법」을 찾지 못했습니다 — 법령명 확인']);
});

test('조회가 실패하면 조용히 통과시키지 않고 “확인하지 못함”(참고)', async () => {
  const fail = { ...lookups, getLaw: async () => { throw new Error('저장본에 없음'); }, listOrgOrdinances: async () => { throw new Error('끊김'); } };
  const r = await checkCitations(art('「개인정보 보호법」 제2조 및 「대전광역시 사무의 민간위탁 조례」에 따른다.'), { home, lookups: fail });
  assert.deepEqual(r.map((x) => [x.level, x.kind, x.name]), [['info', 'unverified', '개인정보 보호법'], ['info', 'unverified', '대전광역시 사무의 민간위탁 조례'], ['warn', 'unverifiedLoc', '개인정보 보호법']]);
  // 조회 못 한 법령의 조 번호(제2조)는 그 조마다 ‘확인할 것’으로(전반검토3 Codex 15)
  assert.match(r[2].title, /「개인정보 보호법」 제2조를 확인하지 못했습니다/);
  assert.match(r[0].title, /^확인하지 못함: 인용한 「개인정보 보호법」을 조회하지 못해/);
  // 강조로 쓴 낫표(「경계」)는 법령 이름이 아니라 보지 않는다
  assert.deepEqual(await checkCitations(art('이른바 「경계」에 있는 사람'), { home, lookups: fail }), []);
});

test('자치법규 이름의 기관: 시·도 / 자치구', () => {
  assert.deepEqual(localOrgOf('대전광역시 사무의 민간위탁 조례'), { sidoKey: '대전', sido: '대전광역시', org: '대전광역시' });
  assert.equal(localOrgOf('대전광역시 유성구 주차장 조례').org, '대전광역시 유성구');
  assert.equal(localOrgOf('평생교육법'), null);
});

test('제정안 점검: 인용 확인이 점검 결과에 들어감(이미 근거로 받은 법령도 조·항은 봄)', async () => {
  const draft = { title: '대전광역시 시험 조례', articles: [
    { jo: 1, title: '목적', text: '이 조례는 「평생교육법」 제16조제2항에 따라 필요한 사항을 규정함을 목적으로 한다.', basis: [] },
    { jo: 2, title: '위탁', text: '위탁에 관한 사항은 「대전광역시 행정사무의 민간위탁 조례」에 따른다. 「평생교육법」 제16조제7항도 같다.', basis: [] },
  ] };
  const c = await checkEnactment(draft, { laws: [{ name: '평생교육법', provisions: [] }], similar: [] }, { citeLookups: lookups });
  const mine = c.issues.filter((x) => x.article === '제2조(위탁)').map((x) => x.title);
  assert.deepEqual(mine, ['「대전광역시 행정사무의 민간위탁 조례」를 찾지 못했습니다 — 「대전광역시 사무의 민간위탁 조례」인지 확인', '「평생교육법」 제16조제7항이 현행 법령에 없습니다 — 항·호 번호 확인']);
  assert.equal(c.issues.filter((x) => x.article === '제1조(목적)').length, 0);
});

test('개정안 새 문구: insert·rewrite의 text, replace의 replace만 보고, 지운 글·찾을 글(find)은 보지 않음', async () => {
  const st = { org: '대전광역시', name: '시험 조례' };
  const edits = [
    { type: 'replace', target: '제3조', find: '「대전광역시 행정사무의 민간위탁 조례」', replace: '「대전광역시 사무의 민간위탁 조례」' },
    { type: 'insert', target: '제4조제3항', text: '「평생교육법」 제99조에 따른 사항' },
    { type: 'rewrite', target: '제5조', text: '「평생교육법」 제11조에 따른 계획' },
    { type: 'delete', target: '제6조', text: '「없는 법」' },
  ];
  const r = await citeCheckFor(st, edits, lookups);
  assert.deepEqual(r.map((x) => [x.article, x.title]), [['안 제4조제3항', '「평생교육법」 제99조가 현행 법령에 없습니다 — 조 번호 확인']]);
  // 인용이 없는 새 문구는 조회도 하지 않는다 (examples/edits.json — 보고서 칸이 숨음)
  const never = { ...lookups, getLaw: async () => { throw new Error('부르면 안 됨'); }, listOrgOrdinances: async () => { throw new Error('부르면 안 됨'); } };
  assert.deepEqual(await citeCheckFor(st, [{ type: 'replace', target: '제8조제3호', find: '50퍼센트', replace: '70퍼센트' }, { type: 'insert', target: '제8조제5호', text: '대전광역시가 출자·출연한 기관이 주관하는 직원 교육행사 : 50퍼센트 경감' }], never), []);
});

test('저장본: 제정 예시의 틀린 제명에 실제 이름을, 실제 있는 조(평생교육법 제11조)는 조용히', async () => {
  const r = await checkCitations([
    { label: '제5조(지원계획의 수립 등)', text: '「평생교육법」 제11조에 따른 연도별 평생교육진흥시행계획에 포함하여 수립할 수 있다.' },
    { label: '제9조(위탁)', text: '위탁에 관한 사항은 「대전광역시 행정사무의 민간위탁 조례」에 따른다.' },
  ], { home });
  assert.deepEqual(r.map((x) => [x.article, x.title]), [['제9조(위탁)', '「대전광역시 행정사무의 민간위탁 조례」를 찾지 못했습니다 — 「대전광역시 사무의 민간위탁 조례」인지 확인']]);
});

/* ── 신·구조문대비표: 머리 본문 없는 조의 첫 항·첫 호 삭제 ── */
const amend = (articles, edits) => {
  const st = structureOrdinance({ name: '시험 조례', articles });
  const { ok, errors } = validateEdits(st, edits);
  const applied = applyEdits(st, ok);
  const lines = buildAmendment(st.name, applied);
  const rows = buildCompareRows(applied);
  return { ok, errors, lines, rows, check: selfCheck(lines, rows).check };
};
const flat = (rows) => rows.map((r) => `${r[0].join(' / ')} || ${r[1].join(' / ')}`);
const A4 = { jo: 4, text: '제4조(위원회) ① 위원회는 10명 이내로 구성한다. ② 위원은 다음 각 호의 사람으로 한다.1. 공무원2. 전문가3. 시민 ③ 임기는 2년으로 한다.' };
const A5 = { jo: 5, text: '제5조(대상) 1. 공무원2. 전문가3. 시민' };
const D = (target) => ({ type: 'delete', target });

test('대비표: 첫 항 삭제는 “제4조(위원회) ① <삭  제>” — 조 삭제로 읽지 않고 자체 대조 일치', () => {
  const x = amend([A4], [D('제4조제1항')]);
  assert.deepEqual(x.lines.slice(1), ['제4조제1항을 삭제한다.']);
  assert.deepEqual(flat(x.rows), ['제4조(위원회) ① 위원회는 10명 이내로 구성한다. || 제4조(위원회) ① <삭  제>', '  ② ∼ ③ (생  략) ||   ② ∼ ③ (현행과 같음)']);
  assert.equal(x.check.summary.errors, 0);
  assert.equal(x.check.summary.opsOk, 1);
});

test('대비표: 첫 호 삭제는 “제5조(대상) 1. <삭  제>” — 대조기도 조 머리 줄에 붙은 첫 호로 읽음', () => {
  const x = amend([A5], [D('제5조제1호')]);
  assert.deepEqual(x.lines.slice(1), ['제5조제1호를 삭제한다.']);
  assert.deepEqual(flat(x.rows), ['제5조(대상) 1. 공무원 || 제5조(대상) 1. <삭  제>', '  2. ∼ 3. (생  략) ||   2. ∼ 3. (현행과 같음)']);
  assert.deepEqual([x.check.summary.errors, x.check.summary.opsOk, x.check.summary.ops], [0, 1, 1]);
});

test('대비표: 첫 항과 둘째 항을 함께 삭제 — 첫 항만 조 머리 줄, 자체 대조 2/2', () => {
  const x = amend([A4], [D('제4조제1항'), D('제4조제2항')]);
  assert.deepEqual(x.lines.slice(1), ['제4조제1항 및 제2항을 각각 삭제한다.']);
  assert.deepEqual(flat(x.rows).slice(0, 2), ['제4조(위원회) ① 위원회는 10명 이내로 구성한다. || 제4조(위원회) ① <삭  제>', '  ② 위원은 다음 각 호의 사람으로 한다. ||   <삭  제>']);
  assert.deepEqual([x.check.summary.errors, x.check.summary.opsOk, x.check.summary.ops], [0, 2, 2]);
});

test('대비표: 머리 본문 없는 조의 첫 호를 고쳐도 대조 일치, 숫자로 시작하는 머리 본문(“3.5퍼센트”)은 호로 읽지 않음', async () => {
  const x = amend([A5], [{ type: 'replace', target: '제5조제1호', find: '공무원', replace: '시 공무원' }]);
  assert.equal(x.check.summary.errors, 0);
  assert.equal(x.check.summary.opsOk, 1);
  const { parseCompareTables } = await import('../src/bill/compare-table.js');
  const t = parseCompareTables([{ rows: [[['현      행'], ['개   정   안']], [['제3조(요율) 3.5퍼센트로 한다.'], ['제3조(요율) 4.5퍼센트로 한다.']]] }]);
  assert.deepEqual(t.changes.map((c) => [c.kind, c.level]), [['modify', 'jo']]);
});

test('대비표: 조 머리 뒤 날짜(“2025. 1. 1.부터”)는 첫 호(제2025호)로 읽지 않고 조 본문 수정', async () => {
  const { parseCompareTables } = await import('../src/bill/compare-table.js');
  const t = parseCompareTables([{ rows: [[['현      행'], ['개   정   안']], [['제3조(시행일) 2025. 1. 1.부터 적용한다.'], ['제3조(시행일) 2026. 1. 1.부터 적용한다.']]] }]);
  assert.deepEqual(t.changes.map((c) => [c.kind, c.level, c.loc?.ho ?? 0]), [['modify', 'jo', 0]]);
  // 첫 호 꼴(“1. <삭  제>”)은 그대로 호로
  const u = parseCompareTables([{ rows: [[['현      행'], ['개   정   안']], [['제5조(대상) 1. 청년'], ['제5조(대상) 1. <삭  제>']]] }]);
  assert.ok(u.changes.every((c) => c.level === 'ho'));
});

test('정비안이 넣은 새 이름(trusted)은 이름·조·항·호 조회를 건너뛴다 — 키 없는 모드의 “확인하지 못함”이 붙지 않음 (17차 검토 4)', async () => {
  let asked = 0;
  const failing = { ...lookups, getLaw: async () => { asked++; throw new Error('저장본에 없음'); } };
  const a = art('「고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률」 제13조에 따른 보험료를 지원한다.', '안 제7조');
  const before = await checkCitations(a, { home, lookups: failing });
  assert.ok(before.some((x) => x.kind === 'unverified'));
  asked = 0;
  const r = await checkCitations(a, { home, lookups: failing, trusted: ['고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률'] });
  assert.deepEqual(r, []);
  assert.equal(asked, 0);
});

test('제명이 아닌 말로 자치법규를 가리킴: “…에 관한 대전광역시 조례”는 제명을 적게 (24차 L6)', async () => {
  const r = await checkCitations(art('시장은 사무의 민간위탁 등에 관한 대전광역시 조례에 따라 위탁할 수 있다.'), { home, lookups });
  assert.equal(r.length, 1);
  assert.equal(r[0].level, 'warn');
  assert.match(r[0].title, /제명이 아닙니다/);
  assert.deepEqual(await checkCitations(art('「대전광역시 사무의 민간위탁 조례」에 따라 위탁할 수 있다.'), { home, lookups }), []);
});
test('제명이 아닌 말: 앞의 “시장은”은 떼고 가리킨 말만 (24차 L6)', async () => {
  const r = await checkCitations(art('시장은 사무의 민간위탁 등에 관한 대전광역시 조례에 따라 위탁할 수 있다.'), { home, lookups });
  assert.equal(r[0].name, '사무의 민간위탁 등에 관한 대전광역시 조례');
});
