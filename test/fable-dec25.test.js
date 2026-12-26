// 2026. 12. 25. 세 갈래 점검에서 찾아 고친 결함 — 개정문ㆍ부칙ㆍ대비표, 인용 읽기, 화면
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { citedLaws, inheritedCites, looseAliases, unquotedCites } from '../src/impact/citations.js';
import { pendingDeletion } from '../src/checkup/index.js';
import { josaRows } from '../src/checkup/bulk.js';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { validateEdits, applyEdits } from '../src/ordinance/edits.js';
import { buildAmendment, buildCompareRows, selfCheck, numberAddenda } from '../src/ordinance/render.js';
import { parseAmendment } from '../src/bill/amend-text.js';
import { buildAnnexAmendment, validateAnnexEdits, applyAnnexEdits } from '../src/ordinance/annex.js';

const st = (...arts) => structureOrdinance({ name: '가나시 시험 조례', articles: arts.map(([jo, text, joSub = 0]) => ({ jo, joSub, text })) }, { glued: true });
const run = (s, edits) => {
  const v = validateEdits(s, edits), a = applyEdits(s, v.ok), lines = buildAmendment(s.name, a);
  return { v, a, text: lines.slice(1).join('\n'), rows: buildCompareRows(a), errs: selfCheck(lines, buildCompareRows(a)).check.issues.filter((x) => x.level === 'error') };
};
const rep = (target, find, replace) => ({ type: 'replace', target, find, replace });
const ord = (...t) => ({ name: '가나시 시험 조례', articles: t.map((text, i) => ({ label: `제${i + 1}조`, title: '', text })) });
const read = (...t) => citedLaws(ord(...t)).filter((c) => c.locs.length).map((c) => `${c.name} ${c.locs.map((l) => `${l.jo}${l.joSub ? '의' + l.joSub : ''}${l.hang ? '-' + l.hang : ''}`).join('·')}`);

test('개정문: 지우기에 붙인 이웃 낱말이 다른 바꾸기를 되돌리지 않는다', () => {
  const r = run(st([3, '제3조(표지) 규칙에 따른 건설공사의 현황표지를 영에 따른 곳에 세운다.']), [rep('제3조', '따른', '의한'), rep('제3조', '건설공사의', '')]);
  assert.match(r.text, /“따른”을 각각 “의한”으로, “건설공사의 현황표지”를 “현황표지”로 한다/);
  assert.deepEqual(r.errs, []);
});

test('개정문: 지운 자리에 빈칸이 두 칸 남거나 따옴표 안 끝에 남지 않는다', () => {
  const after = (find) => { const r = run(st([5, '제5조(가) 사용자가 고의 또는 과실로 「국민기초생활 보장법」에 따른 시설을 출석으로 개의하고, 의결한다.']), [rep('제5조', find, '')]); assert.deepEqual(r.errs, []); return [r.text, JSON.stringify(r.rows)]; };
  for (const find of ['고의 또는', '국민기초생활', '개의하고', '사용자가']) for (const t of after(find)) assert.doesNotMatch(t, /[가-힣]  [가-힣]|「 | [”,]/, find);
});

test('개정문: 끝자리에만 “전단”이 붙는 묶음은 나누어 적는다', () => {
  const r = run(st([6, '제6조(가) 발주부서의 장은 요청한다. 이 경우 발주부서의 의견을 붙인다.'], [7, '제7조(나) 발주부서의 장은 따른다. 이 경우 결과를 알린다.']), [rep('제6조', '발주부서', '사업부서'), rep('제7조', '발주부서', '사업부서')]);
  assert.doesNotMatch(r.text, /제6조 및 제7조 전단/);
  assert.match(r.text, /제6조 중 “발주부서”를 각각 “사업부서”로 한다/);
});

test('개정문 대조: 번호 한 글자만 바뀐 것, 가지조문이 낀 조 범위를 틀렸다고 하지 않는다', () => {
  assert.deepEqual(run(st([6, '제6조(시설) 시설은 별표 1과 같다.']), [rep('제6조', '별표 1', '별표 3')]).errs, []);
  const s = st([7, '제7조의2(가) 옛 글이다.', 2], [7, '제7조의3(나) 옛 글이다.', 3], [8, '제8조(다) 옛 글이다.']);
  const r = run(s, ['제7조의2', '제7조의3', '제8조'].map((target, i) => ({ type: 'rewrite', target, title: '가나다'[i], text: '새로 쓴 글이다.' })));
  assert.match(r.text, /제7조의2부터 제8조까지/);
  assert.deepEqual(r.errs, []);
});

test('개정문: 띄어쓰기가 다른 꼴이 섞인 조문은 적힌 꼴마다 인용한다', () => {
  const r = run(st([6, '제6조(가) 시장은 법률지원 위원(이하 “법률지원위원”이라 한다)을 둔다.']), [rep('제6조', '법률지원 위원', '법률지원관')]);
  assert.equal(r.text, '제6조 중 “법률지원 위원”을 “법률지원관”으로, “법률지원위원”을 “법률지원관”으로 한다.');
  assert.deepEqual(r.errs, []);
});

test('부칙: 앞 문장에 딸린 문장은 제목 없는 조로 떼지 않는다', () => {
  const out = numberAddenda(['이 조례는 공포한 날부터 시행한다.', '이 조례 시행 당시 허가를 받은 자는 종전의 규정에 따른다. 사용료를 이미 낸 경우에도 또한 같다.']);
  const lines = (Array.isArray(out) ? out : out.lines).map(String);
  assert.equal(lines.length, 2);
  assert.match(lines[1], /^제2조\(경과조치\).*또한 같다\.$/);
});

test('별표: 같은 란을 두 번 고치면 란 이름을 되풀이하지 않는다', () => {
  const annexes = [{ label: '별표 1', title: '사용료', header: '', paras: [], tables: [[['구분', '시간', '금액'], ['대강당', '3시간', '9원'], ['소강당', '4시간', '20,000원']]] }];
  const { ok, errors } = validateAnnexEdits(annexes, [{ type: 'annex_replace', target: '별표 1', row: '소강당', find: '4시간', replace: '2시간' }, { type: 'annex_replace', target: '별표 1', row: '소강당', find: '20,000원', replace: '25,000원' }]);
  assert.deepEqual(errors, []);
  assert.equal(buildAnnexAmendment(applyAnnexEdits(annexes, ok))[0].split('소강당란').length - 1, 1);
});

test('인용 읽기: 뒤집힌 따옴표 약칭, 낫표 속 한 글자 약칭, 단서ㆍ내지ㆍ빈칸ㆍ같은 규정', () => {
  for (const q of ['”법”', '”법“', '″법″', '‘법“']) assert.deepEqual(read(`제1조 「주택법」(이하 ${q}이라 한다)에 따른다.`, '제2조 법 제5조에 따른다.'), ['주택법 5'], q);
  assert.deepEqual(read('제1조 「주택법」(이하 “법”이라 한다)에 따른다.', '제2조 「법」 제5조에 따른다.'), ['주택법 5']);
  assert.deepEqual(read('제1조 「가」 제5조에 따른다.'), []);
  assert.deepEqual(read('제1조 「주택법」 제78조의3제1항 각 호 외의 부분 단서 및 제3항'), ['주택법 78의3-1·78의3-3']);
  assert.deepEqual(read('제1조 「주택법」 제22조제4항 본문 및 제22조의2제2항'), ['주택법 22-4·22의2-2']);
  assert.deepEqual(read('제1조 「주택법」 제22조 내지 제24조'), ['주택법 22·23·24']);
  assert.deepEqual(read('제1조 「주택법」 제 6조에 따라'), ['주택법 6']);
  assert.deepEqual(read('제1조 「지방공무원 복무규정」 제2조 및 같은 규정 제3조에 따라'), ['지방공무원복무규정 2', '지방공무원복무규정 3']);
  assert.deepEqual(unquotedCites([{ label: '제1조', title: '', text: '제1조 민법 제777조에 따른 친족, 난민법 제5조' }], new Map()).map((c) => c.name), ['민법']);
});

test('시행규칙이 정하지 않고 쓴 약칭은 본 조례의 뜻으로 읽고 짐작으로 표시한다', () => {
  const parent = ord('제1조 「주택법 시행령」(이하 “영”이라 한다) 제2조에 따른다.');
  const rule = { ...ord('제1조 영 제3조제8항에 따른다.'), name: '가나시 시험 조례 시행규칙' };
  assert.deepEqual(looseAliases(rule), ['영']);
  assert.deepEqual(inheritedCites(rule, parent).map((c) => [c.name, c.article.label, c.locs[0].hang, c.sameRef.guessed]), [['주택법시행령', '제1조', 8, true]]);
  assert.deepEqual(looseAliases(ord('제1조 「주택법」(이하 “법”이라 한다)', '제2조 법 제3조')), []);
});

test('아직 시행 전인 삭제는 삭제된 조문이 아니다', () => {
  const law = (head) => ({ name: '평생교육법', addenda: [{ promulgated: '2025-11-11', lines: ['부칙(장애인평생교육법)', head, '③ 평생교육법 일부를 다음과 같이 개정한다.', '제20조의2를 삭제한다.', '④ 다른법 일부를 다음과 같이 개정한다.', '제9조를 삭제한다.'] }] });
  const at = (jo, joSub = 0, hang = 0) => ({ jo, joSub, hang, ho: 0, hoSub: 0, mok: 0 });
  const l = law('제1조(시행일) 이 법은 공포 후 1년 6개월이 경과한 날부터 시행한다.');
  assert.equal(pendingDeletion(l, at(20, 2, 1), '2026-12-25'), '2027-05-12');
  assert.equal(pendingDeletion(l, at(20, 2), '2027-05-12'), null);
  assert.equal(pendingDeletion(l, at(9), '2026-12-25'), null);
  assert.equal(pendingDeletion(l, at(20), '2026-12-25'), null);
  assert.equal(pendingDeletion(law('제1조(시행일) 이 법은 공포 후 1년이 경과한 날부터 시행한다. 다만, 제3조는 공포한 날부터 시행한다.'), at(20, 2), '2026-10-01'), null);
});

test('일괄개정안 별표: 조사가 달라지는 곳은 조사까지 적은 행으로', () => {
  const row = { units: ['제1조', '제2조'], from: '가법', to: '가 특례' };
  assert.deepEqual(josaRows(row, [{ target: '제1조', find: '「가법」', replace: '「가 특례」' }, { target: '제2조', find: '「가법」과', replace: '「가 특례」와' }]).map((r) => [r.units, r.from, r.cells]), [[['제1조'], '가법', undefined], [['제2조'], '가법', ['「가법」과', '「가 특례」와']]]);
});

test('화면: 실패한 작업에 앞 결과가 남지 않고, 담당자 정보가 길어도 요청이 막히지 않는다', () => {
  const at = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8'), app = at('app.js');
  assert.match(app.slice(app.indexOf("job.className = 'job error'")).slice(0, 200), /\$\('#result'\)\.hidden = true/);
  assert.equal([...at('index.html').matchAll(/id="a(?:Org|Dept|Rank|Name|Phone|Fax|Email|Address)" maxlength="\d+"/g)].length, 8);
  assert.match(app, /k === 'address' \? 200 : 100/);
});

test('개정문: 한 자리에서 여러 말을 지우면 “A” 및 “B”를 각각 삭제한다로 적고, “A”와 “B”도 둘 다 읽는다', () => {
  const r = run(st([2, '제2조(가) 이하(이하) 같다. 충청북도(충청북도) 모두.']), [rep('제2조', '이하', ''), rep('제2조', '충청북도', '')]);
  assert.equal(r.text, '제2조 중 “이하” 및 “충청북도”를 각각 삭제한다.');
  assert.deepEqual(r.errs, []);
  assert.deepEqual(parseAmendment(['제2조 중 “다라”와 “마바”를 각각 삭제한다.']).ops[0].pairs.map((p) => p[0]), ['다라', '마바']);
});
