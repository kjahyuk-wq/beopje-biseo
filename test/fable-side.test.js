// 페이블 검토 — 고친 코드의 부작용, 표가 여럿인 별표, 근거 법령 읽기 (2026. 12. 22.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { lawAbbrs, checkEnactment } from '../src/enact/check.js';
import { selfCheck } from '../src/enact/selfcheck.js';
import { collectReferences, tocMatrix } from '../src/enact/reference.js';
import { validateAnnexEdits, applyAnnexEdits, buildAnnexCompareRows } from '../src/ordinance/annex.js';
import { amendParts } from '../src/hwpx/amend-doc.js';

const issues = async (title, text) => (await checkEnactment({ title: '대전광역시 시험 조례', articles: [{ jo: 1, title: '목적', text: '이 조례는 시험을 목적으로 한다.' }, { jo: 2, title, text }], addenda: [] }, { laws: [], similar: [], home: '대전광역시' }, { verifyCitations: false })).issues.map((i) => `${i.level} ${i.title}`).join('\n');

test('약칭: “동법 시행령”, 낫표 안에 넣은 약칭, 띄어 쓴 이름', () => {
  assert.deepEqual([...lawAbbrs('「위험물안전관리법」(이하“법”이라한다) 제4조와 동법 시행령(이하“영”이라한다)제4조')], [['법', '위험물안전관리법'], ['영', '위험물안전관리법 시행령']]);
  assert.deepEqual([...lawAbbrs('장사등에관한법률(이하 "법"이라 한다) 및 동법시행령(이하 "영"이라 한다)')], [['법', '장사등에관한법률'], ['영', '장사등에관한법률 시행령']]);
  assert.deepEqual([...lawAbbrs('「장애인복지법(이하 “법”이라 한다)」제56조')], [['법', '장애인복지법']]);
  assert.equal(lawAbbrs('주택에 관한 특별법(이하 "법"이라 한다) 제3조').get('법'), undefined);
});

test('사업을 넘겨받은 인수자의 의무는 주민 쪽, 사무 인계인수의 인수자는 아니다', async () => {
  assert.match(await issues('승계', '사업의 인수자는 승계 이후 지체 없이 시장에게 알려야 한다.'), /주민 등에게/);
  assert.doesNotMatch(await issues('사무 인계', '인수자는 사무를 인계받은 날부터 5일 이내에 서명하여야 한다.'), /주민 등에게/);
});

test('과징금을 매기는 문장은 꼴이 달라도 오류, 재원으로 든 말은 확인', async () => {
  for (const s of ['과징금을 부과·징수할 수 있다', '과징금을 물린다', '과징금을 납부하여야 한다', '과징금 1천만원을 부과한다', '과징금이 부과된다', '과징금 처분을 할 수 있다']) assert.match(await issues('조치', `위반한 자에게는 ${s}.`), /error 과징금/, s);
  assert.doesNotMatch(await issues('재원', '기금은 과징금 수입으로 조성한다.'), /error 과징금/);
});

test('재위임: “위원” 한 낱말만 겹친 위임 문장과는 짝짓지 않는다', () => {
  const law = { name: '시험법', provisions: [{ label: '제20조', title: '', text: '', delegation: ['⑧ 그 밖에 위원의 임명방법 등에 관하여 필요한 사항은 대통령령으로 정하는 기준에 따라 시ㆍ도조례로 정한다.'] }] };
  const run = (text) => selfCheck({ title: '대전광역시 위원회 조례', articles: [{ jo: 9, title: '지급 절차', text }] }, { home: '대전광역시', existing: true, laws: [law] }).items.find((x) => x.no === '3')?.found.filter((f) => f.lv === 2) ?? [];
  assert.equal(run('위원의 수당 및 여비 등 지급에 필요한 사항은 규칙으로 정한다.').length, 0);
  assert.equal(run('위원의 임명방법에 필요한 사항은 규칙으로 정한다.').length, 1);
});

test('근거 법령: 한 칸에 적은 두 법, “내지”', async () => {
  const getLaw = async (name) => ({ name, effective: '', link: '', articles: Array.from({ length: 20 }, (_, i) => ({ label: `제${i + 1}조`, title: `조${i + 1}`, text: '본문' })) });
  const asked = async (spec) => (await collectReferences({ name: '대전광역시 시험 조례', laws: [spec], regions: [], lookups: { getLaw, searchOrdinanceByTitle: async () => [], getOrdinance: async () => null } })).laws.map((l) => [l.name, l.provisions.filter((p) => p.asked).map((p) => p.label).join()]);
  assert.deepEqual(await asked('평생교육법 제12조, 초ㆍ중등교육법 제5조'), [['평생교육법', '제12조'], ['초ㆍ중등교육법', '제5조']]);
  assert.deepEqual(await asked('평생교육법 제12조 내지 제14조'), [['평생교육법', '제12조,제13조,제14조']]);
  assert.deepEqual(await asked('평생교육법 제12조, 제15조 및 같은 법 시행령 제3조'), [['평생교육법', '제12조,제15조'], ['평생교육법 시행령', '제3조']]);
});

test('조문 구성 비교표: 제목이 똑같은 조부터 짝짓는다', () => {
  const toc = (...t) => t.map((title, i) => ({ label: `제${i + 1}조`, title }));
  const rows = tocMatrix([{ id: 'S1', toc: toc('위원회', '위원회의 구성', '위원회의 운영') }, { id: 'S2', toc: toc('위원회의 구성 및 운영', '위원회') }]);
  assert.equal(rows.find((r) => r.title === '위원회').cells.S2, '제2조');
});

const T1 = [['구분', '금액'], ['가', '100원'], ['', ''], ['나', '200원']], T2 = [['종류', '단위', '비고'], ['다', '개', '없음']];
const annexes = [{ label: '별표 1', title: '기준', header: '', tables: [T1, T2], paras: ['1. 첫째 표', '2. 둘째 표'] }];
const apply = (rows) => { const v = validateAnnexEdits(annexes, [{ type: 'annex_rewrite', target: '별표 1', text: rows.map((r) => r.join(' | ')).join('\n') }]); assert.deepEqual(v.errors, []); return applyAnnexEdits(annexes, v.ok); };

test('표가 여럿인 별표를 다시 쓰면 표마다 따로 그리고, 바뀐 칸을 대비표에 보이고, 옮길 글을 알린다', () => {
  const [x] = apply([T1[0], T1[1], T1[3], T2[0], ['다', '상자', '없음']]); // 빈 행은 빠져도 제자리에
  assert.deepEqual(x.rewrite.tables.map((t) => t.rows.length), [4, 2]);
  assert.match(x.rewrite.layoutWarn, /표 사이/);
  assert.match(buildAnnexCompareRows([x]).flat(2).join('\n'), /상자/);
  const xml = amendParts({ title: '시험 조례 일부개정조례안', numberLine: '조례 제 호', amendLines: ['별표 1을 별지와 같이 한다.'], addenda: ['이 조례는 공포한 날부터 시행한다.'], compareRows: [], annexPages: [{ label: '별표 1', title: '기준', rows: x.rewrite.rows, tables: x.rewrite.tables, notes: x.rewrite.notes }] }).sections[0];
  assert.equal((xml.slice(xml.indexOf('[별표 1]')).match(/<hp:tbl\b/g) ?? []).length, 2);
  // 행 수가 달라 나눌 수 없으면 한 표로 두고 알린다
  assert.match(apply([...T1, T2[0], T2[1], ['라', '개', '추가']])[0].rewrite.layoutWarn, /표 하나로 합쳤습니다/);
});

test('세로로 합친 두 행 머리는 대비표에도 두 행을 싣는다', () => {
  const t = [['구분', '정원', ''], ['', '본청', '사업소'], ['행정', '5명', '3명'], ['기계', '2명', '1명']];
  Object.defineProperty(t, 'layout', { value: { cols: 3, cells: [[{ c: 0, cs: 1, rs: 2 }, { c: 1, cs: 2, rs: 1 }], [{ c: 1, cs: 1, rs: 1 }, { c: 2, cs: 1, rs: 1 }], ...[0, 1].map(() => [0, 1, 2].map((c) => ({ c, cs: 1, rs: 1 })))] }, enumerable: false });
  Object.defineProperty(t, 'cont', { value: [[false, false, true], [], [], []], enumerable: false });
  const a = [{ label: '별표 1', title: '표', header: '', tables: [t], paras: [] }];
  const v = validateAnnexEdits(a, [{ type: 'annex_replace', target: '별표 1', row: '기계', find: '기계', replace: '설비' }]);
  assert.deepEqual(v.errors, []);
  const grid = buildAnnexCompareRows(applyAnnexEdits(a, v.ok)).find((r) => r.annexGrid).annexGrid.new;
  assert.deepEqual(grid.slice(0, 3).map((r) => [...r]), [['구분', '정원'], ['', '본청', '사업소'], ['(현행과 같음)']]);
  assert.deepEqual([grid[0].rs, grid[1].rs, grid[1].spans], [[2, 1], [0, 1, 1], [1, 1, 1]]);
});
