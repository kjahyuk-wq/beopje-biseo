// 전반검토3(2026. 12. 15.) — 이어서 고치기에서 앞선 내용이 사라지던 것 (Codex 1·2·8, 페이블 1·2)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { composeArticleEdits, structureWith, applyEdits, validateEdits } from '../src/ordinance/edits.js';
import { keepAddenda } from '../src/amend-cli.js';

const st = structureOrdinance({ name: '시험 규정', articles: [
  { jo: 4, joSub: 0, label: '제4조', title: '강사선정기준', text: '제4조(강사선정기준) 강사는 다음 각 호의 기준에 따라 선정한다.\n1. 외래강사\n2. 자체강사' },
  { jo: 5, joSub: 0, label: '제5조', title: '수당', text: '제5조(수당) 수당은 예산의 범위에서 지급한다.' }] });

// 회차를 차례로: 이번 지시는 “지금 조문”으로 검증받고, 합칠 때 앞선 지시 위에 얹는다
function rounds(list) {
  let base = [];
  for (const fresh of list) {
    const now = structureWith(st, base);
    assert.deepEqual(validateEdits(now, fresh).errors.map((e) => e.message), []);
    const c = composeArticleEdits(st, base, fresh);
    base = [...c.base, ...c.fresh];
  }
  const v = validateEdits(st, base);
  assert.deepEqual(v.errors.map((e) => e.message), []);
  return applyEdits(st, v.ok).find((a) => a.jo === 4);
}

test('제목만 다시 고쳐도 앞서 넣은 제2항이 남는다(Codex 1)', () => {
  const a = rounds([
    [{ type: 'insert', target: '제4조제2항', text: '원장은 선정 결과를 공개하여야 한다.' }],
    [{ type: 'title', target: '제4조', replace: '강사선정기준 등' }]]);
  assert.equal(a.newTitle, '강사선정기준 등');
  assert.ok(a.new.some((u) => /공개하여야/.test(u.text)));
});

test('앞서 넣은 제2항 다음에 제3항을 더하고, 제2항 글자를 고쳐도 모두 남는다', () => {
  const a = rounds([
    [{ type: 'insert', target: '제4조제2항', text: '원장은 선정 결과를 공개하여야 한다.' }],
    [{ type: 'insert', target: '제4조제3항', text: '원장은 선정 결과를 보고하여야 한다.' }],
    [{ type: 'replace', target: '제4조제2항', find: '공개하여야 한다', replace: '공개할 수 있다' }]]);
  const t = a.new.map((u) => u.text).join('|');
  assert.match(t, /공개할 수 있다/);
  assert.match(t, /보고하여야/);
  assert.match(t, /외래강사/);
});

test('조 전체 고쳐 쓰기 뒤 같은 조의 글자 바꾸기가 고쳐 쓴 글에 얹힌다(페이블 1)', () => {
  const a = rounds([
    [{ type: 'rewrite', target: '제4조', text: '① 강사는 다음 각 호의 기준에 따라 선정한다.\n1. 외래강사\n2. 자체강사\n② 원장은 심사를 거쳐야 한다.' }],
    [{ type: 'replace', target: '제4조제1항제1호', find: '외래강사', replace: '외부 강사' }]]);
  const t = a.new.map((u) => u.text).join('|');
  assert.match(t, /외부 강사/);
  assert.match(t, /심사를 거쳐야/);
});

test('부칙을 말하지 않은 이어서 고치기는 앞선 부칙을 그대로 둔다(Codex 2, 페이블 2)', () => {
  const base = { addenda: ['이 규정은 2027년 7월 1일부터 시행한다.', '(경과조치) 종전의 규정에 따른다.'] };
  assert.deepEqual(keepAddenda(base, { addenda: ['이 조례는 공포한 날부터 시행한다.'], addendaDefault: true }, '제5조 글자를 고쳐'), base.addenda);
  assert.deepEqual(keepAddenda(base, { addenda: ['이 규정은 발령한 날부터 시행한다.'] }, '제5조 글자를 고쳐'), base.addenda);
  // 부칙을 바꾸라고 하면 새 부칙
  assert.deepEqual(keepAddenda(base, { addenda: ['이 규정은 2028년 1월 1일부터 시행한다.'] }, '시행일을 2028년으로 바꿔'), ['이 규정은 2028년 1월 1일부터 시행한다.']);
  // 부칙 이야기를 했어도 AI가 부칙을 안 줬으면 앞선 것
  assert.deepEqual(keepAddenda(base, { addenda: ['이 조례는 공포한 날부터 시행한다.'], addendaDefault: true }, '부칙은 그대로'), base.addenda);
});

test('의안 글이 거부되거나 뺀 지시, 없는 자리를 말하면 알린다(Codex 4·7·9, 페이블 3)', async () => {
  const { billTextPlaces } = await import('../src/ordinance/place-check.js');
  const places = new Set(['제4조', '제4조제1항', '제4조제2항', '제5조']);
  const x = billTextPlaces({ mainPoints: ['제1항 및 제9항을 3분으로 단축함(안 제4조)', '「도로교통법」 제9조에 따름(안 제5조)', '부칙 제2조에 경과조치를 둠'], reason: '제명을 바꾸고 대강당 사용료를 올리려는 것임' },
    places, [{ target: '제4조제9항' }, { target: '제명' }, { type: 'annex_replace', target: '별표 1', row: '대강당' }]);
  assert.deepEqual(x.map((y) => `${y.where}|${y.place}|${y.kind}`).sort(), ['제·개정 이유|별표 1|gone', '제·개정 이유|제명|gone', '주요내용|제4조제9항|gone']);
  // 맞는 글은 조용히
  assert.deepEqual(billTextPlaces({ mainPoints: ['제1항을 고침(안 제4조)'], reason: '시간을 줄이려는 것임' }, places, []), []);
  // 제정안: 없는 조
  assert.deepEqual(billTextPlaces({ mainPoints: ['위원회를 설치함(안 제99조)'] }, new Set(['제1조', '제5조'])).map((y) => y.place), ['제99조']);
});

test('삭제된 조, 조 번호 건너뛰기, 조 고쳐 쓰기와 겹친 지시(페이블 1·5·8)', async () => {
  const { parseArticle } = await import('../src/ordinance/structure.js');
  const { stripHistoryTags } = await import('../src/bill/text.js');
  assert.equal(stripHistoryTags('삭제 <2019.12.20.>'), '삭제');
  assert.equal(parseArticle({ jo: 14, text: '제14조 삭제 <2019.12.20.>' }).deleted, true);
  const { validateEdits } = await import('../src/ordinance/edits.js');
  const { structureOrdinance } = await import('../src/ordinance/structure.js');
  const st = structureOrdinance({ name: '시험 조례', org: '대전광역시', articles: [
    { jo: 1, title: '목적', text: '제1조(목적) 이 조례는 목적을 정한다.' },
    { jo: 2, title: '', text: '제2조 삭제 <2019.12.20.>' },
    { jo: 3, title: '위원회', text: '제3조(위원회) ① 위원회를 둔다.\n② 위원장은 시장이 된다.\n③ 삭제 <2019.12.20.>' },
  ] });
  const v = (e) => validateEdits(st, Array.isArray(e) ? e : [e]);
  assert.match(v({ type: 'rewrite', target: '제2조', text: 'x' }).errors[0].message, /이미 삭제된/);
  assert.equal(v({ type: 'insert', target: '제2조', title: '정의', text: '정의는 다음과 같다.' }).errors.length, 0);
  assert.match(v({ type: 'insert', target: '제6조', title: 'x', text: '시장은 정한다.' }).errors[0].message, /앞에 제5조가 없습니다/);
  assert.equal(v({ type: 'insert', target: '제4조', title: 'x', text: '시장은 정한다.' }).errors.length, 0);
  assert.match(v({ type: 'insert', target: '제3조제3항', text: '③ 새 항' }).errors[0].message, /삭제된 자리/);
  // 조 고쳐 쓰기·조 삭제와 같은 조의 다른 지시 — 말없이 버리지 않고 거부로 알림
  const r1 = v([{ type: 'rewrite', target: '제3조', text: '① 위원회를 둔다.' }, { type: 'replace', target: '제3조제2항', find: '시장', replace: '부시장' }]);
  assert.equal(r1.errors.length, 1); assert.match(r1.errors[0].message, /고쳐 쓰는 지시에 들어 있습니다/);
  const r2 = v([{ type: 'delete', target: '제3조' }, { type: 'insert', target: '제3조제4항', text: '④ 새 항' }]);
  assert.equal(r2.errors.length, 1); assert.match(r2.errors[0].message, /삭제하는 지시가 함께 있어/);
});

test('제명 지시는 저장할 때 새 제명을 남긴다(페이블 3)', async () => {
  const { toEdit } = await import('../src/ordinance/draft.js');
  assert.deepEqual(toEdit({ type: 'name', target: '제명', newName: '새 이름 조례', given: 'title' }), { type: 'title', target: '제명', replace: '새 이름 조례' });
});

test('제정안이 인용한 별표가 비면 파일 이름에 _검토필요(Codex 5)', async () => {
  process.env.LAW_OFFLINE = '1';
  const { composeEnactPackage } = await import('../src/enact-cli.js');
  const draft = { title: '대전광역시 시험 조례', reason: '시험', mainPoints: ['표지판을 설치함(안 제2조)'], articles: [], addenda: ['이 조례는 공포한 날부터 시행한다.'], annexes: [], forms: [] };
  const lines = ['제1조(목적) 이 조례는 목적을 정한다.', '제2조(표지판) 시장은 별표의 표지판을 설치하여야 한다.'];
  const pkg = await composeEnactPackage({ draft, lines, author: { name: '시험', dept: '시험과', phone: '000' } });
  assert.equal(pkg.review, '_검토필요');
  assert.deepEqual(pkg.annexEmpty, ['별표']);
});

// ---- 전반검토3 페이블 6번: 별표를 통째로 바꾸면서 행 수가 달라져도 합친 칸과 대각선을 둔다
const acell = (lines, cs = 1, rs = 1, diag = null) => Object.defineProperty([...lines], 'span', { value: { cs, rs, w: 1000, ...(diag ? { diag } : {}) } });
async function annexSample() {
  const { tableLayout } = await import('../src/ordinance/annex.js');
  // 머리 2행(대각선 칸은 가로 2·세로 2, 단위는 세로 2, 기준표는 가로 2) + 가로로 합친 이름 칸 + 세로로 합친 묶음(허가없음)
  const d = acell(['감점구분', '감점사유'], 2, 2, 'back'), u = acell(['단위'], 1, 2), k = acell(['기준표'], 2, 1);
  const late = acell(['등록지연'], 2, 1), g = acell(['허가없음'], 1, 2), bad = acell(['태도불량'], 2, 1);
  const raw = [
    [d, d, u, k, k],
    [[], [], [], acell(['2주 이하']), acell(['2주 초과'])],
    [late, late, acell(['시간']), acell(['1점']), acell(['0.5점'])],
    [g, acell(['결석']), acell(['일']), acell(['3점']), acell(['1.5점'])],
    [[], acell(['지각']), acell(['시간']), acell(['0.4점']), acell(['0.2점'])],
    [bad, bad, acell(['회']), acell(['1점']), acell(['1점'])],
  ];
  const t = raw.map((r) => r.map((c) => c.join(' ')));
  Object.defineProperty(t, 'cont', { value: raw.map((r) => r.map((c, j) => j > 0 && c === r[j - 1])) });
  Object.defineProperty(t, 'layout', { value: tableLayout(raw) });
  Object.defineProperty(t, 'lines', { value: raw.map((r) => r.map((c) => (c.length > 1 ? c.join('\n') : null))) });
  return { label: '별표 1', title: '감점 기준표', header: '[별표 1]', tables: [t], paras: ['비고'] };
}
// 짜임의 칸이 표를 빈틈없이, 겹치지 않게 덮는지
function covers(layout, nRows) {
  const seen = new Set();
  layout.cells.forEach((line, i) => line.forEach((x) => { for (let y = 0; y < x.rs; y++) for (let z = 0; z < x.cs; z++) { const k = `${i + y}:${x.c + z}`; assert.ok(!seen.has(k), `겹친 칸 ${k}`); seen.add(k); } }));
  assert.equal(layout.cells.length, nRows);
  assert.equal(seen.size, nRows * layout.cols);
}
const HEAD = [['감점구분', '감점사유', '단위', '기준표', '기준표'], ['', '', '', '2주 이하', '2주 초과']];

test('별표 통째로 바꾸기: 행을 더해도 머리 행의 합친 칸과 대각선, 몸통의 합친 칸이 남는다(페이블 6)', async () => {
  const { applyAnnexEdits } = await import('../src/ordinance/annex.js');
  const annex = await annexSample();
  const rows = [...HEAD,
    ['등록지연', '등록지연', '시간', '1점', '0.5점'],
    ['허가없음', '결석', '일', '3점', '2점'], ['', '지각', '시간', '0.4점', '0.2점'],
    ['휴대전화 사용', '휴대전화 사용', '회', '0.2점', '0.1점'],
    ['태도불량', '태도불량', '회', '1점', '1점']];
  const [x] = applyAnnexEdits([annex], [{ type: 'annex_rewrite', label: '별표 1', title: '감점 기준표', rows }]);
  const L = x.rewrite.layout;
  assert.ok(L, '원래 짜임을 쓴다');
  covers(L, 7);
  assert.deepEqual(L.cells[0], [{ c: 0, cs: 2, rs: 2, diag: 'back' }, { c: 2, cs: 1, rs: 2 }, { c: 3, cs: 2, rs: 1 }]);
  assert.equal(x.rewrite.rows[0][0], '감점구분\n감점사유'); // 대각선 칸의 두 줄
  assert.deepEqual(L.cells[3][0], { c: 0, cs: 1, rs: 2 }); // 허가없음 묶음
  assert.deepEqual(L.cells[5][0], { c: 0, cs: 2, rs: 1 }); // 새 행도 이름 칸을 가로로 합침
  assert.deepEqual(L.cells[6][0], { c: 0, cs: 2, rs: 1 });
  assert.equal(x.rewrite.layoutWarn, undefined);
  assert.deepEqual(x.rewrite.notes, ['비고']);
});

test('별표 통째로 바꾸기: 세로 묶음 안에 행을 더하면 묶음이 늘고, 행을 빼면 줄어든다(페이블 6)', async () => {
  const { applyAnnexEdits } = await import('../src/ordinance/annex.js');
  const more = [...HEAD, ['등록지연', '등록지연', '시간', '1점', '0.5점'],
    ['허가없음', '결석', '일', '3점', '1.5점'], ['', '지각', '시간', '0.4점', '0.2점'], ['', '조퇴', '시간', '0.3점', '0.1점'],
    ['태도불량', '태도불량', '회', '1점', '1점']];
  const [a] = applyAnnexEdits([await annexSample()], [{ type: 'annex_rewrite', label: '별표 1', title: '감점 기준표', rows: more }]);
  covers(a.rewrite.layout, 7);
  assert.deepEqual(a.rewrite.layout.cells[3][0], { c: 0, cs: 1, rs: 3 });
  assert.equal(a.rewrite.layoutWarn, undefined);
  const less = [...HEAD, ['등록지연', '등록지연', '시간', '1점', '0.5점'], ['허가없음', '결석', '일', '3점', '1.5점'], ['태도불량', '태도불량', '회', '1점', '1점']];
  const [b] = applyAnnexEdits([await annexSample()], [{ type: 'annex_rewrite', label: '별표 1', title: '감점 기준표', rows: less }]);
  covers(b.rewrite.layout, 5);
  assert.deepEqual(b.rewrite.layout.cells[3][0], { c: 0, cs: 1, rs: 1 });
  assert.equal(b.rewrite.layout.cells[0][0].diag, 'back');
  assert.equal(b.rewrite.layoutWarn, undefined);
});

test('별표 통째로 바꾸기: 짜임을 못 맞추면 경고와 _검토필요(페이블 6)', async () => {
  process.env.LAW_OFFLINE = '1';
  const { applyAnnexEdits } = await import('../src/ordinance/annex.js');
  const { validateAll } = await import('../src/ordinance/draft.js');
  const { composeAmendPackage } = await import('../src/amend-cli.js');
  // 열을 하나 더함 — 원래 짜임에 맞출 수 없다
  const wide = [['감점구분', '감점사유', '단위', '기준표', '기준표', '비고'], ['', '', '', '2주 이하', '2주 초과', ''],
    ['등록지연', '등록지연', '시간', '1점', '0.5점', ''], ['허가없음', '결석', '일', '3점', '1.5점', ''], ['', '지각', '시간', '0.4점', '0.2점', ''],
    ['휴대전화 사용', '휴대전화 사용', '회', '0.2점', '0.1점', ''], ['태도불량', '태도불량', '회', '1점', '1점', '']];
  const [x] = applyAnnexEdits([await annexSample()], [{ type: 'annex_rewrite', label: '별표 1', title: '감점 기준표', rows: wide }]);
  assert.equal(x.rewrite.layout, undefined);
  assert.match(x.rewrite.layoutWarn, /열 수가 원래 표와 달라/);
  // 합친 자리에 서로 다른 글 — 그 칸만 풀고 알린다
  const split = [...HEAD, ['등록지연', '등록 늦음', '시간', '1점', '0.5점'], ['허가없음', '결석', '일', '3점', '1.5점'], ['', '지각', '시간', '0.4점', '0.2점'],
    ['휴대전화 사용', '휴대전화 사용', '회', '0.2점', '0.1점'], ['태도불량', '태도불량', '회', '1점', '1점']];
  const [y] = applyAnnexEdits([await annexSample()], [{ type: 'annex_rewrite', label: '별표 1', title: '감점 기준표', rows: split }]);
  covers(y.rewrite.layout, 7);
  assert.match(y.rewrite.layoutWarn, /낱칸으로 풀었습니다/);
  assert.equal(y.rewrite.layout.cells[0][0].diag, 'back'); // 머리 행은 그대로
  // 개정 묶음: 결재 전 경고에 올라 파일 이름에 _검토필요가 붙는다(경고가 있으면 붙음)
  const annexes = [await annexSample()];
  const v = validateAll(st, annexes, [{ type: 'annex_rewrite', target: '별표 1', title: '감점 기준표', text: wide.map((r) => r.join(' | ')).join('\n') }]);
  assert.deepEqual(v.errors.map((e) => e.message), []);
  const pkg = await composeAmendPackage(st, { summary: '시험', reason: '', mainPoints: [], addenda: ['이 규정은 발령한 날부터 시행한다.'], edits: v.ok, rejected: [] }, { xref: false, annexes });
  assert.ok(pkg.warnings.some((w) => /별표 1: 별표 표의 짜임을 확인하세요/.test(w)), pkg.warnings.join(' / '));
  // 맞춘 표는 경고 없이 짜임과 함께 별지로
  const ok = [...HEAD, ['등록지연', '등록지연', '시간', '1점', '0.5점'], ['허가없음', '결석', '일', '3점', '1.5점'], ['', '지각', '시간', '0.4점', '0.2점'],
    ['휴대전화 사용', '휴대전화 사용', '회', '0.2점', '0.1점'], ['태도불량', '태도불량', '회', '1점', '1점']];
  const annexes2 = [await annexSample()];
  const v2 = validateAll(st, annexes2, [{ type: 'annex_rewrite', target: '별표 1', title: '감점 기준표', text: ok.map((r) => r.join(' | ')).join('\n') }]);
  const pkg2 = await composeAmendPackage(st, { summary: '시험', reason: '', mainPoints: [], addenda: ['이 규정은 발령한 날부터 시행한다.'], edits: v2.ok, rejected: [] }, { xref: false, annexes: annexes2 });
  assert.doesNotMatch(pkg2.warnings.join(' / '), /짜임/);
  assert.equal(pkg2.annexPages[0].table.layout.cells.length, 7);
});

// ---- 전반검토3 페이블 7번: 자리를 옮겨 달라고 하면 앞선 신설은 뺀다(글을 조금 바꿔 적어도)
test('“5조의2 말고 제5조 밑에 항으로” — 글을 조금 줄여 제5조제2항으로 신설하면 앞선 제5조의2는 빠진다(페이블 7)', async () => {
  const { mergeBase } = await import('../src/amend-cli.js');
  const { validateAll, toEdit } = await import('../src/ordinance/draft.js');
  const { placeDeviations, withoutPins, foldPinned, movedAwayPlaces, alikeText } = await import('../src/ordinance/place-check.js');
  const first = [{ type: 'insert', target: '제5조의2', title: '강사 평가', text: '원장은 강의 만족도 조사 결과를 다음 연도 강사 선정에 반영할 수 있다.' }];
  const base = { edits: validateAll(st, [], first).ok.map(toEdit), reason: '', summary: '', addenda: [] };
  const second = [{ type: 'insert', target: '제5조제2항', text: '원장은 강의 만족도 조사 결과를 강사 선정에 반영할 수 있다.' }];
  const round2 = (intent) => {
    const v = validateAll(structureWith(st, base.edits), [], second);
    assert.deepEqual(v.errors.map((e) => e.message), []);
    return mergeBase(st, [], base, { edits: v.ok, rejected: [], summary: '', reason: '' }, { intent });
  };
  const intent = '5조의2 말고 제5조 밑에 항으로 넣어줘';
  assert.deepEqual(movedAwayPlaces(intent), ['제5조의2']);
  assert.deepEqual(movedAwayPlaces('제4조제3항이 아니라 제5조에 넣어 줘'), ['제4조제3항']);
  assert.ok(alikeText(first[0].text, second[0].text));
  assert.ok(!alikeText(first[0].text, '수당은 예산의 범위에서 지급하며 그 기준은 원장이 따로 정한다.'));
  const d = round2(intent);
  assert.deepEqual(d.edits.map((e) => `${e.type} ${String(e.target).replace(/\s+/g, '')}`), ['insert 제5조제2항']);
  assert.deepEqual(d.rejected, []);
  assert.ok(d.warnings.some((w) => /요청한 자리로 옮김 — 앞선 제5조의2 신설은 뺐습니다\(같은 내용이 제5조제2항에/.test(w)));
  // 뒤이은 되돌리기·안내가 실제 결과와 맞는다: 옮길 것도, 요청과 다르게 잡은 곳도 없다
  const fold = foldPinned(st, d.edits.map(toEdit), intent);
  assert.deepEqual(fold.moved, []);
  assert.deepEqual(placeDeviations(withoutPins(intent), d.edits), []);
  // 개정 뒤 조문: 제5조 ②만 있고 제5조의2는 없다
  const arts = applyEdits(st, validateEdits(st, d.edits.map(toEdit)).ok);
  assert.ok(!arts.some((a) => a.jo === 5 && a.joSub === 2));
  assert.ok(arts.find((a) => a.jo === 5 && !a.joSub).new.some((u) => u.loc.hang === 2));
  // 놓침 금지: 옮겨 달라는 말이 없으면 글이 비슷해도 앞선 신설을 빼지 않는다
  const keep = round2('제5조에 강사 평가 항도 넣어줘');
  assert.equal(keep.edits.length, 2);
  // 지금 조문: 항이 없던 조에 제2항을 넣으면 본문은 제1항으로 읽힌다(틀린 “그 자리가 없습니다” 경고가 났다)
  assert.ok(structureWith(st, d.edits.map(toEdit)).byKey.has('제5조제2항'));
  assert.ok(structureWith(st, d.edits.map(toEdit)).byKey.has('제5조제1항'));
});

test('되돌리기: 이미 요청한 조에 든 비슷한 글은 다시 옮기지 않고, 다른 글은 새 항 지시 뒤에 넣어 검증을 통과한다(페이블 7)', async () => {
  const { validateAll } = await import('../src/ordinance/draft.js');
  const { foldPinned, revertRequest } = await import('../src/ordinance/place-check.js');
  const intent = '제5조의2를 새로 두지 말고, 요청한 대로 제5조에 넣는다.';
  const branch = { type: 'insert', target: '제5조의2', title: '강사 평가', text: '원장은 강의 만족도 조사 결과를 다음 연도 강사 선정에 반영할 수 있다.' };
  // 비슷한 글이 이미 제5조제2항에 — 제5조의2는 빼고 ③으로 또 넣지 않는다
  const a = foldPinned(st, [branch, { type: 'insert', target: '제5조제2항', text: '원장은 강의 만족도 조사 결과를 강사 선정에 반영할 수 있다.' }], intent);
  assert.deepEqual(a.edits.map((e) => e.target), ['제5조제2항']);
  assert.equal(a.moved[0].dropped, true);
  // 다른 글이면 제3항으로 옮기되 제2항 지시 뒤에 — 번호 차례대로라 거부되지 않는다(전에는 “제5조제3항 앞에 번호가 비어 있습니다”)
  const b = foldPinned(st, [branch, { type: 'insert', target: '제5조제2항', text: '수당의 지급 시기는 원장이 따로 정할 수 있다.' }], intent);
  assert.deepEqual(b.edits.map((e) => e.target), ['제5조제2항', '제5조제3항']);
  assert.deepEqual(validateAll(st, [], b.edits).errors.map((e) => e.message), []);
  // 되돌리기 글에는 가지번호로 둔 자리만 — 요청한 조 안에 든 제5조제2항은 적지 않는다
  assert.equal(revertRequest({ kind: 'branch', asked: '제5조', made: ['제5조제2항', '제5조의2'] }), '제5조의2를 새로 두지 말고, 요청한 대로 제5조에 넣는다.');
});
