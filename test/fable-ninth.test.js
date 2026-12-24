// 페이블 9차 점검과 법령 읽기ㆍMCP 도구 점검에서 재현한 결함(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitParts, mandates } from '../src/delegate/mandate.js';
import { readMaker } from '../src/delegation/index.js';
import { costRuleOf } from '../src/mcp/cost.js';
import { deadlineIn } from '../src/law/notices.js';
import { resolveHome } from '../src/home.js';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { validateEdits, applyEdits } from '../src/ordinance/edits.js';
import { numberAddenda, selfCheck, buildAmendment, buildCompareRows } from '../src/ordinance/render.js';
import { restoreBreaks, cleanPeer } from '../src/delegate/skeleton.js';
import { plainCites, verifyCitations } from '../src/mcp/verify.js';
import { ordinanceFromText } from '../src/mcp/amend.js';
import { localOrgOf } from '../src/ordinance/cite-check.js';
import { checkRequired } from '../src/llm/index.js';
import { checkEnactment } from '../src/enact/check.js';

test('맡긴 사항: 앞 절ㆍ꾸미는 말ㆍ기관 이름은 사항이 아니고, 이은 사항은 빠뜨리지 않는다', () => {
  const f = (s) => splitParts(s).parts;
  assert.deepEqual(f('⑤교육감 소속하에 보조기관을 두되, 그 설치ㆍ운영 등에 관하여 필요한 사항은 조례로 정한다.'), ['설치', '운영']);
  assert.deepEqual(f('이 경우 어항시설을 사용 또는 점용할 수 있는 기간은 시ㆍ군ㆍ구의 조례로 정한다.'), ['기간']);
  assert.deepEqual(f('이 경우 제1호 및 제2호에 따른 구체적인 기준 등에 필요한 사항은 시ㆍ도조례로 정한다.'), ['기준']);
  assert.deepEqual(f('③ 제1항과 제2항에서 규정한 것 외에 협의회의 구성ㆍ운영 등에 필요한 사항은 조례로 정한다.'), ['구성', '운영']);
  assert.deepEqual(f('③ 제1항 및 제2항에 따른 예치 및 반환 등에 필요한 사항은 시ㆍ도조례로 정한다.'), ['예치', '반환']);
  assert.deepEqual(f('⑥ 시ㆍ도지정문화유산과 문화유산자료의 지정 및 해제절차, 보호 등에 필요한 사항은 조례로 정한다.'), ['시ㆍ도지정문화유산', '지정', '해제절차', '보호']);
  assert.deepEqual(f('⑤ 지방자치단체는 기금을 설치할 수 있으며, 이에 필요한 사항은 조례로 정한다.'), []);
  assert.deepEqual(f('이 경우 승인절차, 승인기간 및 비용부담 등에 관하여는 해당 지방자치단체의 조례로 정한다.'), ['승인절차', '승인기간', '비용부담']);
});

test('줄을 잃은 조문: 빈칸 뒤 첫 호, 항마다 다시 시작하는 호, 점 뒤가 붙은 호를 나눈다', () => {
  assert.equal(restoreBreaks('① 다음 각 호와 같다. 1. 교육 2. 홍보② 다음 각 호는 제외한다.1. 영리2. 종교'), '① 다음 각 호와 같다.\n1. 교육\n2. 홍보\n② 다음 각 호는 제외한다.\n1. 영리\n2. 종교');
  assert.equal(restoreBreaks('다음 각 호와 같다.1.「가법」에 따른 것2.「나법」에 따른 것'), '다음 각 호와 같다.\n1.「가법」에 따른 것\n2.「나법」에 따른 것');
  assert.equal(restoreBreaks('이 조례는 2026. 1. 1.부터 시행한다.'), '이 조례는 2026. 1. 1.부터 시행한다.');
});

test('인용 꼴 다듬기: 뒤의 조가 말없이 빠지지 않는다', () => {
  for (const t of ['**「가법」** 제120조', '「가법」의 제120조', '「가법」 120조', '「가법」 §120', '「가법 제120조」', '「가법」: 제 120 조']) assert.equal(plainCites(t), '「가법」 제120조', t);
  for (const t of ['「가법」 제3조(정의) 및 제120조', '「가법」 제3조 단서 및 제120조', '「가법」 제3조~제120조']) assert.match(plainCites(t), /「가법」 제3조.*「가법」 제120조/, t);
  for (const t of ['「가법」 제4조제2항ㆍ제3항 및 제5조', '제1조(목적) 이 조례는 「가법」 제4조에서 위임한 사항을 정한다.', '「가법」에 따라 100조원을 쓴다.']) assert.equal(plainCites(t), t);
});

test('인용 검증: 조례의 없는 목은 없다고 하고, 교육청 조례는 교육청 목록에서 찾는다', async () => {
  const asked = [];
  const lookups = {
    listOrgOrdinances: async (org) => { asked.push(org); return org === '대전광역시교육청' ? [{ name: '대전광역시교육청 시험 조례', mst: '2', effective: '20260101' }] : [{ name: '대전광역시 시험 조례', mst: '1', effective: '20260101' }]; },
    getOrdinance: async () => ({ articles: [{ jo: 3, joSub: 0, label: '제3조', title: '대상', text: '제3조(대상) 대상은 다음 각 호와 같다.\n1. 다음 각 목의 시설\n가. 학교\n나. 병원\n2. 그 밖의 시설' }] }),
  };
  const f = async (t) => (await verifyCitations(t, { lookups })).items.map((x) => x.status);
  assert.deepEqual(await f('「대전광역시 시험 조례」 제3조제1호나목에 따른다.'), ['ok']);
  assert.deepEqual(await f('「대전광역시 시험 조례」 제3조제1호하목에 따른다.'), ['noLoc']);
  assert.deepEqual(await f('「대전광역시 시험 조례」 제3조제1항에 따른다.'), ['ok']);
  assert.deepEqual(await f('「대전광역시교육청 시험 조례」 제3조에 따른다.'), ['ok']);
  assert.equal(localOrgOf('대전광역시교육감 소관 행정권한의 위임에 관한 조례').org, '대전광역시교육청');
  assert.equal(localOrgOf('대전광역시 교육 지원 조례').org, '대전광역시');
});

test('원문 글 읽기: 제목 없는 조와 “부칙 제2조에 따른”으로 시작하는 본문 줄', () => {
  const o = ordinanceFromText('제1조(목적) 목적을 정한다.\n제2조(대상) 다음과 같다.\n부칙 제2조에 따른 사람\n제3조 ① 시장은 지원한다.\n부칙\n이 조례는 공포한 날부터 시행한다.', '가 조례', { org: '대전광역시' });
  assert.deepEqual(o.articles.map((a) => a.label), ['제1조', '제2조', '제3조']);
  assert.match(o.articles[1].text, /부칙 제2조에 따른 사람/);
});

test('AI 답의 빈 글(null)은 형식 오류로 알린다', () => {
  assert.deepEqual(checkRequired({ a: null }, { type: 'object', required: ['a'], properties: { a: { type: 'string' } } }), ['$.a: 글이 아님']);
});

test('제정안 점검: 붙은 호에서 빠진 번호, 연혁이 아닌 대괄호 속 없는 조', async () => {
  const run = async (text) => (await checkEnactment({ title: '대전광역시 시험 조례', articles: [{ jo: 1, title: '목적', text: '이 조례는 필요한 사항을 규정함을 목적으로 한다.', basis: [] }, { jo: 2, title: '지원', text, basis: [] }], addenda: ['이 조례는 공포한 날부터 시행한다.'] }, { laws: [], similar: [], home: '대전광역시' }, { verifyCitations: false })).issues.map((x) => x.title);
  assert.ok((await run('시장은 다음 각 호의 사업을 지원한다.\n1. 교육\n2. 홍보\n3. 조사4. 연구6. 그 밖의 사업')).some((x) => /호 번호/.test(x)));
  assert.ok(!(await run('시장은 다음 각 호의 사업을 지원한다.\n1. 교육\n2. 홍보\n3. 조사4. 연구5. 그 밖의 사업')).some((x) => /호 번호/.test(x)));
  assert.ok((await run('시장은 기준[제9조에 따라 개정된 기준을 말한다]에 따라 지원한다.')).some((x) => /없는 조/.test(x)));
  assert.ok(!(await run('시장은 지원한다. [제9조에서 이동]')).some((x) => /없는 조/.test(x)));
});

test('맡긴 일: 과태료 조의 “부과기준은 조례로 정한다”를 놓치지 않고, 어긴 행위를 적은 호는 올리지 않는다', () => {
  const law = { name: '가법 시행령', articles: [{ jo: 55, joSub: 0, label: '제55조', title: '과태료의 부과', text: '제55조(과태료의 부과) ① 과태료의 부과기준은 별표 8의 범위에서 해당 지방자치단체의 조례로 정한다.\n② 다음 각 호의 어느 하나에 해당하는 자에게는 100만원 이하의 과태료를 부과한다.\n1. 제15조를 위반하여 조례로 정하는 준수사항을 지키지 아니한 자' }] };
  const { items } = mandates([law], resolveHome('대전광역시'));
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'must');
});

test('부칙: 21자가 넘는 조 제목도 제목이고 조 번호를 잃지 않는다', () => {
  const list = ['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(다른 조례의 개정) 가 조례 일부를 다음과 같이 개정한다.', '제3조제1항 중 “나과”를 “다과”로 한다.', '제3조(조직신설ㆍ명칭변경에 따른 다른 조례와의 관계) 이 조례 시행 당시 다른 조례에서 종전의 기구를 인용한 경우에는 이 조례의 기구를 인용한 것으로 본다.'];
  const out = numberAddenda(list);
  assert.equal(out.at(-1), list[3]);
  assert.equal(out.length, 4);
  assert.ok(!out.join('').includes('\u0003'));
  const two = [list[0], '제2조(시설사용료 감면 및 징수 유예 신청에 관한 경과조치) 이 조례 시행 당시 신청한 자는 종전의 규정에 따른다.'];
  assert.deepEqual(numberAddenda(two), two);
});

test('마련주체: 기관장 이름, 광역시의 군, 괄호 속 포함', () => {
  const f = (m, org) => readMaker(m, resolveHome(org));
  const heads = '특별자치시장ㆍ특별자치도지사ㆍ시장ㆍ군수ㆍ구청장';
  for (const [org, want] of [['대전광역시', false], ['충청북도', false], ['대전광역시 서구', true], ['충청북도 청주시', true], ['세종특별자치시', true]]) assert.equal(f(heads, org).applies, want, org);
  assert.equal(f('광역시의 군', '인천광역시 강화군').applies, true);
  assert.equal(f('광역시의 군', '대전광역시').applies, false);
  assert.equal(f('시(특별자치시 포함)ㆍ군ㆍ구', '세종특별자치시').applies, true);
  const only = f('특별시', '충청북도');
  assert.ok(only.applies && only.judge);
});

test('비용추계 조례: “생략할 수 있다”의 각 호, 문장으로 적은 항목, 사유서 서식', () => {
  const r = costRuleOf({ name: '가 조례' }, { articles: [
    { label: '제11조', title: '작성대상', text: '제11조(작성대상)① 비용추계서를 별지 제1호서식에 따라 작성하여야 한다. ④ 다음 각 호의 어느 하나에 해당하는 경우에는 비용추계서 작성을 생략 할 수 있다. 다만, 별지 제2호서식에 따른 사유서를 제출하여야 한다. 1. 추계가 어려운 경우2. 첨부가 곤란한 경우' },
    { label: '제12조', title: '작성방법', text: '제12조(작성방법)① 비용추계서에는 비용발생 요인, 비용추계의 전제 및 결과, 작성자 등이 포함되어야 한다.② 5년으로 한다.' }] });
  assert.deepEqual(r.exempt, ['추계가 어려운 경우', '첨부가 곤란한 경우']);
  assert.deepEqual(r.items, ['비용발생 요인', '비용추계의 전제 및 결과', '작성자']);
  assert.equal(r.reasonForm, '별지 제2호서식');
  assert.equal(r.form, '별지 제1호서식');
});

test('도우미 초안: 가져온 조문의 연혁 꼬리표와 끝의 삭제된 항을 뗀다', () => {
  assert.equal(cleanPeer('① 가를 둔다.\n② 나로 정한다. [본조신설 2022.12.9.]\n③ 삭제 <2020. 1. 1.>'), '① 가를 둔다.\n② 나로 정한다.');
  assert.equal(cleanPeer('① 가.\n② 삭제\n③ 다.'), '① 가.\n② 삭제\n③ 다.');
});

test('입법예고 마감일: 붙임표로 적은 기간과 날짜', () => {
  assert.equal(deadlineIn('예고기간: 2026. 12. 20. - 2027. 1. 9.', '2026-12-20'), '2027-01-09');
  assert.equal(deadlineIn('의견을 2026-12-29 까지 제출', '2026-12-09'), '2026-12-29');
  assert.equal(deadlineIn('예고기간 2026-12-09 ~ 2026-12-29', '2026-12-09'), '2026-12-29');
});

test('10차 회귀: 가지번호가 아닌 숫자ㆍ금액ㆍ낱말 따옴표는 인용으로 바꾸지 않는다', () => {
  for (const t of ['「건축법」 제11조의 3가지 요건', '「건축법」 제11조의 2개 단서', '이 문제의 “해결 방법” 3가지', '「지방재정법」 3조 5천억원 규모']) assert.equal(plainCites(t), t);
  assert.equal(plainCites('「건축법」 제11조의 2에 따라'), '「건축법」 제11조의2에 따라');
  assert.equal(plainCites('“건축법” 제11조'), '「건축법」 제11조');
});

test('10차 회귀: 맡긴 사항과 호 나누기', () => {
  const f = (s) => splitParts(s).parts;
  assert.deepEqual(f('높이를 완화하여 적용하는 경우에 대한 구체적인 완화기준은 해당 지방자치단체의 건축조례로 정한다.'), ['완화기준']);
  assert.deepEqual(f('대통령령으로 정하는 범위에서 그 요건과 절차에 필요한 사항을 해당 지방자치단체의 조례로 정할 수 있다.'), ['요건', '절차']);
  assert.deepEqual(f('공개공지등에 대한 점검 등 유지ㆍ관리에 관한 사항은 해당 지방자치단체의 조례로 정한다.'), ['점검', '유지', '관리']);
  assert.equal(restoreBreaks('담당관은 다음 사항을 분장한다.1. 혁신2. AI 계획'), '담당관은 다음 사항을 분장한다.\n1. 혁신\n2. AI 계획');
  assert.equal(restoreBreaks('다음 각 호와 같다.  1. 수당2. 3.1절 행사3. 교육'), '다음 각 호와 같다.\n1. 수당\n2. 3.1절 행사\n3. 교육');
});

test('10차 회귀: 꼭 필요하지 않은 칸의 null은 받고, 필요한 칸의 null은 알린다', () => {
  const schema = { type: 'object', required: ['a'], properties: { a: { type: 'string' }, b: { type: 'string' } } };
  assert.deepEqual(checkRequired({ a: '가', b: null }, schema), []);
  assert.equal(checkRequired({ a: null, b: null }, schema).length, 1);
});

test('10차 회귀: 새 제목에 따옴표가 있어도 개정문과 대비표가 같다고 본다', () => {
  const st = structureOrdinance({ name: '대전광역시 가 조례', kind: '조례', articles: [{ jo: 2, joSub: 0, label: '제2조', title: '정의', text: '제2조(정의) “청년”이란 19세 이상인 사람을 말한다.' }] });
  const ap = applyEdits(st, validateEdits(st, [{ type: 'title', target: '제2조', find: '정의', replace: '“정의”의 뜻' }]).ok);
  const run = (rows) => selfCheck(buildAmendment(st.name, ap), rows).check.issues.filter((x) => x.level === 'error').length;
  const rows = buildCompareRows(ap);
  assert.equal(run(rows), 0);
  assert.equal(run(JSON.parse(JSON.stringify(rows).replace('의 뜻', '의 풀이'))), 1);
});
