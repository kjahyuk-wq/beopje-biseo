// 별지 서식 신설(form_insert) — 별표 신설(annex-insert.test.js)과 같은 번호 규칙으로 서식을 새로 둔다(2026. 12. 11.)
//   번호(없음 → “별지 서식”, 제1~n호 → 제n+1호·가지번호, 번호 없는 [별지 서식] 하나 → “별지 서식을 별지 제1호서식으로 하고”),
//   개정문(조문 → 별표 → 서식 순)·대비표·한글 파일 머리 줄 “■ 법규 이름 [별지 제3호서식] <신설 …>”, 원문 직접 입력(form_labels), 인용 확인
// 실제 AI·인터넷 호출 없이, 넣은 원문(ordinance_text)만으로 본다
process.env.LAW_OFFLINE = '1';
process.env.ANTHROPIC_API_KEY = 'sk-ant-test-should-not-be-used';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

globalThis.fetch = async () => { throw new Error('시험: 인터넷 호출 금지'); };
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'ra-form-ins-'));
process.env.MCP_OUT_DIR = OUT;
after(() => fs.rmSync(OUT, { recursive: true, force: true }));

const { handle } = await import('../src/mcp/server.js');
const { validateForms, buildFormAmendment, buildFormCompareRows, formBlocks, existingFormLabels } = await import('../src/ordinance/forms.js');
const { readZipEntries } = await import('../src/extract/zip.js');

let seq = 0;
const call = async (name, args) => {
  const res = await handle({ jsonrpc: '2.0', id: ++seq, method: 'tools/call', params: { name, arguments: args } });
  const text = res.result.content[0].text;
  return { text, isError: !!res.result.isError, data: res.result.isError ? null : JSON.parse(text) };
};

const FTITLE = '강사 등록 신청서';
const FTEXT = '성명 | | 생년월일 |\n소속 | | 직위 |\n위와 같이 강사 등록을 신청합니다.\n대전광역시인재개발원장 귀하';
const fins = (target, extra = {}) => ({ type: 'form_insert', target, title: FTITLE, text: FTEXT, ...extra });
const run = (labels, edits) => {
  const v = validateForms(edits, { labels: labels.map((l) => ({ label: l, title: '' })) });
  return { v, errors: v.errors.map((e) => e.message), lines: buildFormAmendment(v.ok), rows: buildFormCompareRows(v.ok) };
};

const NAME = '대전광역시인재개발원 강사 규정';
const RAW = [
  NAME,
  '제1조(목적) 이 규정은 대전광역시인재개발원 강사의 위촉과 운영에 필요한 사항을 정함을 목적으로 한다.',
  '제4조(강사 위촉) ① 원장은 교육과정에 필요한 강사를 위촉한다.',
  '② 원장은 외래강사를 위촉할 때 적합성을 심사하여야 한다.',
  '부칙',
  '이 훈령은 발령한 날부터 시행한다.',
].join('\n');
const base = { jurisdiction: '대전광역시', ordinance: NAME, ordinance_text: RAW, kind: '훈령' };

test('4: 별지 제1·2호서식이 있으면 제3호 받음, 제1·2호 거부(이미 있음), 번호 건너뛰기 거부, 가지번호 받음', () => {
  assert.deepEqual(run(['별지 제1호서식', '별지 제2호서식'], [fins('별지 제3호서식')]).lines, ['별지 제3호서식을 별지와 같이 신설한다.']);
  assert.match(run(['별지 제1호서식', '별지 제2호서식'], [fins('별지 제2호서식')]).errors[0], /이미 있습니다/);
  assert.match(run(['별지 제1호서식', '별지 제2호서식'], [fins('별지 제1호서식')]).errors[0], /이미 있습니다/);
  assert.match(run(['별지 제1호서식', '별지 제2호서식'], [fins('별지 제5호서식')]).errors[0], /건너뜁니다/);
  assert.match(run(['별지 제1호서식', '별지 제2호서식'], [fins('별지 서식')]).errors[0], /번호 없는/);
  assert.deepEqual(run(['별지 제1호서식', '별지 제2호서식'], [fins('별지 제1호의2서식')]).lines, ['별지 제1호의2서식을 별지와 같이 신설한다.']);
  assert.match(run(['별지 제1호서식', '별지 제2호서식'], [fins('별지 제1호의3서식')]).errors[0], /별지 제1호의2서식이 없어/);
  assert.deepEqual(run(['별지 제1호서식', '별지 제2호서식'], [fins('별지 제3호서식'), fins('별지 제4호서식')]).lines, ['별지 제3호서식 및 별지 제4호서식을 각각 별지와 같이 신설한다.']);
  // 표기 흔들림(“별지3호 서식”)도 읽는다
  assert.deepEqual(run(['별지 제1호서식', '별지 제2호서식'], [fins('별지3호 서식')]).lines, ['별지 제3호서식을 별지와 같이 신설한다.']);
  // 대비표: 현행 칸 <신  설>, 개정안 칸 제목과 (별지와 같음)
  assert.deepEqual(run(['별지 제1호서식', '별지 제2호서식'], [fins('별지 제3호서식')]).rows, [[['<신  설>'], [`[별지 제3호서식] ${FTITLE}`, '  (별지와 같음)']]]);
  // 현행 서식 없음: 하나면 “별지 서식”(제1호 하나는 고치고 알림), 제2호부터는 거부, 여럿이면 제1호부터
  const one = run([], [fins('별지 제1호서식')]);
  assert.deepEqual(one.lines, ['별지 서식을 별지와 같이 신설한다.']);
  assert.match(one.v.ok[0].note, /번호 없는/);
  assert.deepEqual(run([], [fins('별지 서식')]).lines, ['별지 서식을 별지와 같이 신설한다.']);
  assert.match(run([], [fins('별지 제2호서식')]).errors[0], /현행 서식이 없어/);
  assert.deepEqual(run([], [fins('별지 제1호서식'), fins('별지 제2호서식')]).lines, ['별지 제1호서식 및 별지 제2호서식을 각각 별지와 같이 신설한다.']);
  // 번호 없는 [별지 서식] 하나: 새 서식은 제2호, 개정문 앞에 번호 붙이기, 대비표 첫 행은 현행 서식 번호 바꿈
  const re = run(['별지 서식'], [fins('별지 제2호서식')]);
  assert.deepEqual(re.lines, ['별지 서식을 별지 제1호서식으로 하고, 별지 제2호서식을 별지와 같이 신설한다.']);
  assert.deepEqual(re.rows[0], [['[별지 서식]', '  (생  략)'], ['[별지 제1호서식]', '  (현행 서식과 같음)']]);
  assert.match(run(['별지 서식'], [fins('별지 제3호서식')]).errors[0], /별지 제2호서식/);
  // 제목·내용이 없으면 거부
  assert.match(run([], [fins('별지 서식', { title: '' })]).errors[0], /제목/);
  assert.match(run([], [fins('별지 서식', { text: ' ' })]).errors[0], /비어 있습니다/);
  // 서식 글자 바꾸기(form_replace)와 함께: 글자 바꾸기 줄 다음에 신설 줄
  const mix = run(['별지 제1호서식'], [{ type: 'form_replace', target: '별지 제1호서식', find: '교학과장', replace: '교육운영과장' }, fins('별지 제2호서식')]);
  assert.deepEqual(mix.lines, ['별지 제1호서식 중 “교학과장”을 “교육운영과장”으로 한다.', '별지 제2호서식을 별지와 같이 신설한다.']);
});

test('서식 글 나누기: “ | ” 줄은 표의 행(이어진 행은 한 표), 나머지는 문단', () => {
  assert.deepEqual(formBlocks(FTEXT), [
    { type: 'table', rows: [['성명', '', '생년월일', ''], ['소속', '', '직위', '']] },
    { type: 'para', text: '위와 같이 강사 등록을 신청합니다.' },
    { type: 'para', text: '대전광역시인재개발원장 귀하' },
  ]);
});

test('현행 서식 이름: 첨부 제목의 번호로 읽고, 번호 없는 파일 하나는 파일 머리로, 그래도 모르면 [별지 서식]으로 보고 확인 표시', async () => {
  const titled = await existingFormLabels({ annexes: [{ title: '[별지 제1호서식] 신청서', kind: '서식' }, { title: '[별지 제2호서식] 확인서', kind: '서식' }, { title: '[별표 1] 사용료', kind: '별표' }] }, { get: async () => { throw new Error('읽지 않아야 함'); } });
  assert.deepEqual(titled.labels.map((x) => x.label), ['별지 제1호서식', '별지 제2호서식']);
  assert.equal(titled.unsure, false);
  const inside = await existingFormLabels({ annexes: [{ title: '별지서식', kind: '서식', download: 'x' }] }, { get: async () => [{ type: 'para', text: '[별지 제1호서식] 신청서' }, { type: 'para', text: '[별지 제2호서식] 확인서' }] });
  assert.deepEqual(inside.labels.map((x) => x.label), ['별지 제1호서식', '별지 제2호서식']);
  const none = await existingFormLabels({ annexes: [{ title: '[별지 서식] 등록신청서', kind: '서식', download: 'x' }] }, { get: async () => [{ type: 'para', text: '등록신청서' }] });
  assert.deepEqual(none.labels, [{ label: '별지 서식', title: '등록신청서' }]);
  assert.equal(none.unsure, true);
});

test('MCP: 서식 없는 훈령 + 서식 신설 → 개정문은 조문 → 서식 순, 대비표 <신  설>, 한글 파일 머리 줄 “■ 법규 이름 [별지 서식] <신설 …>”', async () => {
  const cite = { type: 'replace', target: '제4조제2항', find: '적합성을 심사하여야 한다', replace: '별지 서식의 신청서를 받아 적합성을 심사하여야 한다' };
  const r = await call('make_amendment_text', { ...base, form_labels: [], edits: [fins('별지 서식'), cite] });
  assert.ok(!r.isError, r.text);
  assert.ok(!r.data.거부된_지시, JSON.stringify(r.data.거부된_지시));
  assert.match(r.data.개정문, /제4조제2항 중 .+ 한다\.\n별지 서식을 별지와 같이 신설한다\./);
  assert.match(r.text, /<신  설>/);
  assert.match(r.text, /\[별지 서식\] 강사 등록 신청서/);
  const warn = JSON.stringify(r.data.검토할_것 ?? []);
  assert.doesNotMatch(warn, /인용한 조문이 없습니다/);
  assert.doesNotMatch(warn, /서식 파일은 읽지 않았습니다/); // 새 서식은 현행 서식 파일과 대조할 글자가 없다
  const w = await call('write_amendment_hwpx', { ...base, form_labels: [], edits: [fins('별지 서식'), cite] });
  assert.ok(!w.isError, w.text);
  const zip = readZipEntries(fs.readFileSync(w.data.만든_파일[0].경로));
  const xml = [...zip.keys()].filter((k) => /section\d+\.xml$/.test(k)).map((k) => zip.get(k)().toString('utf8')).join('');
  assert.match(xml, /■ 대전광역시인재개발원 강사 규정 \[별지 서식\] &lt;신설 \d{4}\.  \.  \.&gt;/);
  assert.match(xml, /강사 등록 신청서/);
  assert.match(xml, /생년월일/);
  assert.match(xml, /위와 같이 강사 등록을 신청합니다\./);
});

test('MCP: 인용 조문이 없으면 경고, 원문만 넣고 form_labels가 없으면 번호 확인 경고, 현행 제1호가 있으면 제1호 신설 거부', async () => {
  const r = await call('make_amendment_text', { ...base, edits: [fins('별지 서식')] });
  assert.ok(!r.isError, r.text);
  const warn = JSON.stringify(r.data.검토할_것 ?? []);
  assert.match(warn, /인용한 조문이 없습니다/);
  assert.match(warn, /form_labels/);
  const bad = await call('make_amendment_text', { ...base, form_labels: ['별지 제1호서식'], edits: [fins('별지 제1호서식'), { type: 'replace', target: '제4조제1항', find: '위촉한다', replace: '위촉한다(별지 제2호서식)' }] });
  assert.ok(!bad.isError, bad.text);
  assert.match(JSON.stringify(bad.data.거부된_지시), /이미 있습니다/);
});

test('번호 없는 [별지 서식]이 제1호가 되면 “별지 서식”을 인용한 조문을 함께 고칠 곳으로', async () => {
  const raw = RAW.replace('적합성을 심사하여야 한다.', '별지 서식의 신청서를 받아 적합성을 심사하여야 한다.');
  const r = await call('make_amendment_text', { ...base, ordinance_text: raw, form_labels: ['별지 서식'], edits: [fins('별지 제2호서식', { title: '강사 확인서' }), { type: 'replace', target: '제4조제1항', find: '위촉한다', replace: '위촉하고 별지 제2호서식의 확인서를 받는다' }] });
  assert.ok(!r.isError, r.text);
  assert.match(r.data.개정문, /별지 서식을 별지 제1호서식으로 하고, 별지 제2호서식을 별지와 같이 신설한다\./);
  assert.match(r.text, /“별지 서식”을 “별지 제1호서식”으로 고치세요/);
});

test('웹 화면 AI: 서식 신설 요청이면 스키마에 form_insert와 번호 규칙을 넣고, 답의 서식 신설을 현행 서식 번호로 검증한다', async () => {
  const { draftOrdinanceEdits, schemaFor, asksFormInsert, EDIT_SCHEMA } = await import('../src/ordinance/draft.js');
  const { ordinanceFromText } = await import('../src/mcp/amend.js');
  const { structureOrdinance } = await import('../src/ordinance/structure.js');
  const { resolveHome } = await import('../src/home.js');
  const { composeAmendPackage } = await import('../src/amend-cli.js');
  assert.ok(asksFormInsert('강사 등록 신청서 서식을 새로 만들어 줘'));
  assert.ok(!asksFormInsert('별지 제1호서식의 교학과장을 교육운영과장으로'));
  // 서식 신설을 묻지 않으면 스키마는 그대로(저장된 AI 답을 다시 쓴다)
  assert.deepEqual(schemaFor('제4조의 문구를 고친다'), EDIT_SCHEMA);
  assert.ok(schemaFor('신청서 서식을 신설한다').properties.edits.items.properties.type.enum.includes('form_insert'));
  const st = structureOrdinance(ordinanceFromText(RAW, NAME, resolveHome('대전광역시'), '훈령'));
  const seen = [];
  const answer = (edits) => ({ no_change_needed: false, summary: '강사 등록 신청서 신설', reason: '강사 등록 절차 마련', main_points: [], addenda: ['이 훈령은 발령한 날부터 시행한다.'], edits });
  const cite = { type: 'replace', target: '제4조제2항', find: '적합성을 심사하여야 한다', replace: '별지 제3호서식의 신청서를 받아 적합성을 심사하여야 한다', title: '', text: '', where: '', why: '' };
  const fake = (first, second) => ({ name: 'fake', model: 'fake-1', async generateJson({ user, schema }) { seen.push({ user, schema }); return { data: seen.length === 1 ? first : second, usage: {}, model: 'fake-1', provider: 'fake' }; } });
  // 첫 답은 번호를 밀어내 거부되고, 다시 쓴 답(제3호)을 받는다
  const llm = fake(answer([{ ...cite, replace: '별지 제2호서식의 신청서를 받아 적합성을 심사하여야 한다' }, { type: 'form_insert', target: '별지 제2호서식', find: '', replace: '', title: FTITLE, text: FTEXT, where: '', why: '' }]),
    answer([cite, { type: 'form_insert', target: '별지 제3호서식', find: '', replace: '', title: FTITLE, text: FTEXT, where: '', why: '' }]));
  const labels = [{ label: '별지 제1호서식', title: '' }, { label: '별지 제2호서식', title: '' }];
  const draft = await draftOrdinanceEdits(st, llm, { intent: '강사 등록 신청서 서식을 새로 둔다', formLabels: labels });
  assert.ok(seen[0].schema.properties.edits.items.properties.type.enum.includes('form_insert'));
  assert.match(seen[0].user, /별지 서식 신설 규칙/);
  assert.match(seen[0].user, /현행 서식\(별지 제1호서식, 별지 제2호서식\)/);
  assert.equal(draft.attempts, 2);
  assert.match(draft.firstRejected.map((r) => r.message).join(' '), /이미 있습니다/);
  assert.ok(draft.edits.some((e) => e.type === 'form_insert' && e.label === '별지 제3호서식'));
  const pkg = await composeAmendPackage(st, draft, { xref: false });
  assert.ok(pkg.amendLines.includes('별지 제3호서식을 별지와 같이 신설한다.'));
  assert.ok(pkg.annexPages.some((p) => p.form && p.label === '별지 제3호서식'));
  assert.doesNotMatch(pkg.warnings.join(' '), /인용한 조문이 없습니다/);
});

test('웹 화면 AI: 서식을 말한 요청이면 현행 서식 글을 보이고 form_replace를 받는다 — 서식에 없는 글자는 거부해 다시 쓰게', async () => {
  const { draftOrdinanceEdits, schemaFor, asksFormEdit, renderForms } = await import('../src/ordinance/draft.js');
  const { ordinanceFromText } = await import('../src/mcp/amend.js');
  const { structureOrdinance } = await import('../src/ordinance/structure.js');
  const { resolveHome } = await import('../src/home.js');
  const { composeAmendPackage } = await import('../src/amend-cli.js');
  const { checkForms } = await import('../src/ordinance/forms.js');
  assert.ok(asksFormEdit('별지 제1호서식의 교학과장을 교육운영과장으로 바꾼다'));
  const sch = schemaFor('서식의 결재란을 고친다').properties.edits.items;
  assert.ok(sch.properties.type.enum.includes('form_replace'));
  assert.ok(sch.required.includes('where'));
  const formTexts = { forms: new Map([['별지 제1호서식', '강사 위촉 신청서\n결재 교학과장'], ['별지 제2호서식', '강사 확인서\n교학과장 귀하']]), pool: '', unread: [], files: 1 };
  assert.match(renderForms(formTexts), /### \[별지 제1호서식\]\n강사 위촉 신청서/);
  const st = structureOrdinance(ordinanceFromText(RAW, NAME, resolveHome('대전광역시'), '훈령'));
  const seen = [];
  const answer = (edits) => ({ no_change_needed: false, summary: '서식의 부서 이름 정비', reason: '조직 개편 반영', main_points: [], addenda: ['이 훈령은 발령한 날부터 시행한다.'], edits });
  const rep = (target, find) => ({ type: 'form_replace', target, find, replace: '교육운영과장', title: '', text: '', where: '', why: '' });
  const llm = { name: 'fake', model: 'fake-1', async generateJson({ user, schema }) { seen.push({ user, schema }); return { data: seen.length === 1 ? answer([rep('별지 제1호서식', '교무과장'), rep('별지 제2호서식', '교학과장')]) : answer([rep('별지 제1호서식', '교학과장'), rep('별지 제2호서식', '교학과장')]), usage: {}, model: 'fake-1', provider: 'fake' }; } };
  const draft = await draftOrdinanceEdits(st, llm, { intent: '서식의 교학과장을 교육운영과장으로 바꾼다', formTexts });
  assert.match(seen[0].user, /## 현행 별지 서식/);
  assert.match(seen[0].user, /결재 교학과장/);
  assert.equal(draft.attempts, 2);
  assert.match(draft.firstRejected[0].message, /별지 제1호서식에서 “교무과장”을\(를\) 찾지 못했습니다/);
  assert.equal(draft.edits.filter((e) => e.type === 'form_replace').length, 2);
  const formCheck = checkForms(draft.edits.filter((e) => e.type === 'form_replace'), formTexts);
  const pkg = await composeAmendPackage(st, draft, { xref: false, formCheck });
  assert.ok(pkg.amendLines.includes('별지 제1호서식 및 별지 제2호서식 중 “교학과장”을 각각 “교육운영과장”으로 한다.'));
  assert.match(pkg.formInfo.join(' '), /별지 제1호서식: “교학과장” 1곳 있음/);
  assert.doesNotMatch(pkg.warnings.join(' '), /서식 파일은 읽지 않았습니다/);
});
