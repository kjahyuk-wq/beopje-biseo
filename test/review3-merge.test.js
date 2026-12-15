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
