// 페이블 점검(개정안 만들기ㆍ예고ㆍ절차)에서 재현한 결함(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { validateEdits, applyEdits } from '../src/ordinance/edits.js';
import { buildAmendment, buildCompareRows, numberAddenda, addendaForKind } from '../src/ordinance/render.js';
import { validateAnnexEdits, buildAnnexAmendment, applyAnnexEdits } from '../src/ordinance/annex.js';
import { plainText } from '../src/ordinance/plain-words.js';
import { citeCheckFor } from '../src/amend-cli.js';
import { procedureFor } from '../src/procedure/index.js';
import { citedHangs } from '../src/notice/related.js';
import { billLawName, day } from '../src/prewatch.js';

const st = (...texts) => structureOrdinance({ name: '대전광역시 시험 조례', org: '대전광역시', articles: texts.map((t) => { const m = t.match(/^제(\d+)조(?:\(([^)]*)\))?/); return { jo: +m[1], joSub: 0, title: m[2] ?? '', text: t }; }) });
const rep = (target, find, replace) => ({ type: 'replace', target, find, replace });
const run = (s, edits) => { const v = validateEdits(s, edits), a = applyEdits(s, v.ok); return { ...v, lines: buildAmendment(s.name, a).slice(1), rows: buildCompareRows(a) }; };

test('숫자로 끝나는 말 뒤의 조사는 알리고, “청년”이란의 조사는 맞춘다', () => {
  assert.match(run(st('제5조(사용료) 사용료는 별표 1과 같다.'), [rep('제5조', '별표 1', '별표 2')]).ok[0].numJosa, /별표 2와/);
  assert.match(run(st('제2조(정의) “청년”이란 19세 이상인 사람을 말한다.'), [rep('제2조', '청년', '근로자')]).errors[0].message, /란/);
});

test('앞 지시가 넣은 글에 걸친 바꾸기는 현행 글로 합친다', () => {
  const r = run(st('제3조(기한) 시장은 14일 이내에 알린다.'), [rep('제3조', '14일', '21일'), rep('제3조', '21일 이내', '30일 이내')]);
  assert.equal(r.errors.length, 0);
  assert.deepEqual(r.lines, ['제3조 중 “14일”을 “30일”로 한다.']);
});

test('단서만 지우거나 후단만 새로 두면 대비표의 없는 쪽에 표시한다', () => {
  assert.match(run(st('제6조(수당) 수당을 지급할 수 있다. 다만, 공무원은 제외한다.'), [rep('제6조', ' 다만, 공무원은 제외한다.', '')]).rows[0][1][0], /<단서 삭제>$/);
  assert.match(run(st('제8조(규칙) 규칙으로 정한다.'), [rep('제8조', '정한다.', '정한다. 이 경우 의견을 듣는다.')]).rows[0][0][0], /<후단 신설>$/);
});

test('부칙: 다른 조례의 새 조문ㆍ각 호는 부칙의 조로 세지 않는다', () => {
  const other = ['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(다른 조례의 개정) 대전광역시 위원회 조례 일부를 다음과 같이 개정한다.', '제5조를 다음과 같이 한다.', '제5조(수당) 위원에게 수당을 지급한다.', '제3조(경과조치) 종전의 처분은 이 조례에 따른 것으로 본다.'];
  assert.deepEqual(numberAddenda(other), other);
  assert.deepEqual(numberAddenda(['이 조례는 공포한 날부터 시행한다. 다만, 다음 각 호의 개정규정은 각 호의 날부터 시행한다.', '1. 제5조의 개정규정: 2027년 1월 1일', '2. 제6조의 개정규정: 2027년 7월 1일']).length, 3);
  assert.equal(numberAddenda(['이 조례는 공포한 날부터 시행한다.', '대전광역시 가 조례는 폐지한다.'])[1], '제2조(다른 조례의 폐지) 대전광역시 가 조례는 폐지한다.');
  assert.deepEqual(addendaForKind(['이 조례는 공포 후 3개월이 경과한 날부터 시행한다.'], '훈령'), ['이 훈령은 발령 후 3개월이 경과한 날부터 시행한다.']);
});

test('별표: 조사가 틀어지는 바꾸기는 거부하고 안쪽 따옴표는 작은따옴표로', () => {
  const annexes = [{ label: '별표 1', title: '사용료', header: '', tables: [[['구분', '내용'], ['“갑”시설', '사용료를 받는다']]], paras: [] }];
  assert.equal(validateAnnexEdits(annexes, [{ type: 'annex_replace', target: '별표 1', find: '사용료', replace: '요금' }]).ok.length, 0);
  const v = validateAnnexEdits(annexes, [{ type: 'annex_replace', target: '별표 1', find: '“갑”시설', replace: '“을”시설' }]);
  assert.deepEqual(buildAnnexAmendment(applyAnnexEdits(annexes, v.ok)), ['별표 1 중 “‘갑’시설”을 “‘을’시설”로 한다.']);
});

test('옛말 투: 낱말 끝 글자가 법ㆍ영ㆍ령일 뿐이면 고치지 않는다', () => {
  for (const t of ['대통령에 의하여 임명된 위원', '불법에 의한 손해', '시설의 운영에 의한 수익']) assert.equal(plainText(t).text, t);
  assert.equal(plainText('대통령령에 의하여').text, '대통령령에 따라');
  assert.equal(plainText('같은 법에 의한').text, '같은 법에 따른');
});

test('법 이름은 두고 조 번호만 바꿔도 인용을 확인한다', async () => {
  const s = st('제1조(목적) 이 조례는 「가나법」 제3조에 따라 필요한 사항을 정한다.');
  const lookups = { getLaw: async (n) => ({ name: n, articles: [{ jo: 3, joSub: 0, label: '제3조', title: '', text: '제3조 정한다.' }], structure: { articles: [{ jo: 3, joSub: 0, label: '제3조' }] } }), searchOrdinanceByTitle: async () => [], listOrgOrdinances: async () => [] };
  const r = await citeCheckFor(s, run(s, [rep('제1조', '제3조', '제999조')]).ok, lookups);
  assert.ok(r.some((x) => /제999조/.test(x.title)), JSON.stringify(r));
});

test('절차 안내: 낱말 속 글자에 걸리지 않고, 마침표 없는 긴 글에도 빠르다', () => {
  const f = (text) => procedureFor({ kind: '조례', mode: 'amend', org: '대전광역시', text }).flags;
  assert.ok(!f('제2조(정의) “1인가구”란 혼자 사는 가구를 말한다. 부양의무자가 없는 사람을 돕는다.').regulation);
  assert.ok(!f('제5조(회의) 천재지변으로 인하여 회의를 열 수 없으면 서면으로 한다. 요건을 확인하여야 한다.').cost);
  assert.ok(f('제7조(사용료) 사용료를 100분의 50 인하한다.').cost);
  assert.ok(f('제7조(허가) 시장의 인가를 받아야 한다.').regulation);
  const t0 = Date.now(); f('가나다라 마바사 '.repeat(7000)); assert.ok(Date.now() - t0 < 5000);
});

test('관계법령 발췌: 본문ㆍ단서ㆍ각 호 외의 부분ㆍ내지ㆍ괄호가 끼어도 뒤의 항을 싣는다', () => {
  const h = (t) => citedHangs(t, '가나법', []).get('제13조');
  assert.deepEqual(h('「가나법」 제13조제1항 본문 및 제2항 단서에 따라'), [1, 2]);
  assert.deepEqual(h('「가나법」 제13조제1항 각 호 외의 부분 및 제3항에 따라'), [1, 3]);
  assert.deepEqual(h('「가나법」 제13조제1항 내지 제3항에 따라'), [1, 2, 3]);
  assert.deepEqual(h('「가나법」 제13조제1항(제14조제3항에서 준용하는 경우를 포함한다) 및 제2항에 따라'), [1, 2]);
});

test('국회 의안: 겹친 괄호ㆍ수정안 이름과 여러 날짜 꼴을 읽는다', () => {
  assert.equal(billLawName('가나법 일부개정법률안(홍길동의원 등 10인(재발의))')?.law, '가나법');
  assert.equal(billLawName('가나법 일부개정법률안에 대한 수정안')?.law, '가나법');
  for (const s of ['2026-12-11', '20261211', '2026.12.11', '2026. 12. 11.', '2026-12-11 10:00:00']) assert.equal(day(s), '2026-12-11', s);
  for (const s of ['', null, '미정', '2026121']) assert.equal(day(s), null);
});
