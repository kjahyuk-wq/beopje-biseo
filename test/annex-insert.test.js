// 별표 신설(annex_insert) — 인재개발원 강사 규정(훈령)에 별표(강사적합성 심사기준표)를 새로 두려다 “별표이(가) 없습니다”로 거부된 일(2026. 12. 11.)
//   번호 규칙(없음 → “별표”, 1~n → n+1·가지번호, 번호 없는 [별표] 하나 → “별표를 별표 1로 하고”), 개정문·대비표·한글 파일, 원문 직접 입력, 인용 확인
// 실제 AI·인터넷 호출 없이, 넣은 원문(ordinance_text)만으로 본다
process.env.LAW_OFFLINE = '1';
process.env.ANTHROPIC_API_KEY = 'sk-ant-test-should-not-be-used';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

globalThis.fetch = async () => { throw new Error('시험: 인터넷 호출 금지'); };
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'ra-annex-ins-'));
process.env.MCP_OUT_DIR = OUT;
after(() => fs.rmSync(OUT, { recursive: true, force: true }));

const { handle } = await import('../src/mcp/server.js');
const { validateAnnexEdits, applyAnnexEdits, buildAnnexAmendment, buildAnnexCompareRows } = await import('../src/ordinance/annex.js');
const { EDIT_SCHEMA, EDIT_SCHEMA_INSERT, asksAnnexInsert } = await import('../src/ordinance/draft.js');
const { readZipEntries } = await import('../src/extract/zip.js');

let seq = 0;
const call = async (name, args) => {
  const res = await handle({ jsonrpc: '2.0', id: ++seq, method: 'tools/call', params: { name, arguments: args } });
  const text = res.result.content[0].text;
  return { text, isError: !!res.result.isError, data: res.result.isError ? null : JSON.parse(text) };
};

const TITLE = '강사적합성 심사기준표(제4조제2항 관련)';
const TABLE = '심사 항목 | 배점\n강의 경력 | 30\n전문성 | 40\n강의 평가 | 30';
const ins = (target, extra = {}) => ({ type: 'annex_insert', target, title: TITLE, text: TABLE, ...extra });
const run = (labels, edits) => {
  const v = validateAnnexEdits([], edits, { labels: labels.map((l) => (typeof l === 'string' ? { label: l, title: '' } : l)) });
  const ap = applyAnnexEdits([], v.ok);
  return { v, errors: v.errors.map((e) => e.message), lines: buildAnnexAmendment(ap), rows: buildAnnexCompareRows(ap) };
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
const CITE = { type: 'replace', target: '제4조제2항', find: '적합성을 심사하여야 한다', replace: '별표의 기준에 따라 적합성을 심사하여야 한다' };

test('1: 별표 없는 훈령 + 별표 신설 → “별표를 별지와 같이 신설한다.”, 대비표 <신  설>, 한글 파일에 별표 쪽', async () => {
  const r = await call('make_amendment_text', { ...base, annex_labels: [], edits: [CITE, ins('별표')] });
  assert.ok(!r.isError, r.text);
  assert.ok(!r.data.거부된_지시, JSON.stringify(r.data.거부된_지시));
  assert.match(r.data.개정문, /제4조제2항 중 .+ 한다\.\n별표를 별지와 같이 신설한다\./);
  assert.match(r.text, /<신  설>/);
  assert.match(r.text, /\[별표\] 강사적합성 심사기준표\(제4조제2항 관련\)/);
  assert.doesNotMatch(JSON.stringify(r.data.검토할_것 ?? []), /인용한 조문이 없습니다/);
  const w = await call('write_amendment_hwpx', { ...base, annex_labels: [], edits: [CITE, ins('별표')] });
  assert.ok(!w.isError, w.text);
  const zip = readZipEntries(fs.readFileSync(w.data.만든_파일[0].경로));
  const xml = [...zip.keys()].filter((k) => /section\d+\.xml$/.test(k)).map((k) => zip.get(k)().toString('utf8')).join('');
  assert.match(xml, /\[별표\] &lt;신설 \d{4}\.  \.  \.&gt;/);
  assert.match(xml, /강사적합성 심사기준표/);
  assert.match(xml, /강의 경력/);
});

test('2: 별표 1·2가 있으면 “별표 3” 받음, “별표 2” 거부(이미 있음), “별표 1”은 번호 밀기라 거부, “별표 1의2” 받음', () => {
  assert.deepEqual(run(['별표 1', '별표 2'], [ins('별표 3')]).lines, ['별표 3을 별지와 같이 신설한다.']);
  assert.match(run(['별표 1', '별표 2'], [ins('별표 2')]).errors[0], /이미 있습니다/);
  assert.match(run(['별표 1', '별표 2'], [ins('별표 5')]).errors[0], /건너뜁니다/);
  assert.match(run(['별표 1', '별표 2'], [ins('별표')]).errors[0], /번호 없는/);
  assert.deepEqual(run(['별표 1', '별표 2'], [ins('별표 1의2')]).lines, ['별표 1의2를 별지와 같이 신설한다.']);
  assert.match(run(['별표 1', '별표 2'], [ins('별표 1의3')]).errors[0], /별표 1의2가 없어/);
  assert.deepEqual(run(['별표 1', '별표 2'], [ins('별표 3'), ins('별표 4')]).lines, ['별표 3 및 별표 4를 각각 별지와 같이 신설한다.']);
  // 대비표: 현행 칸 <신  설>, 개정안 칸 제목과 (별지와 같음)
  assert.deepEqual(run(['별표 1', '별표 2'], [ins('별표 3')]).rows, [[['<신  설>'], [`[별표 3] ${TITLE}`, '  (별지와 같음)']]]);
  // 현행 별표가 없으면: “별표 1” 하나는 “별표”로 고치고 알림, “별표 2”부터는 거부, 제목·표가 없으면 거부
  const one = run([], [ins('별표 1')]);
  assert.deepEqual(one.lines, ['별표를 별지와 같이 신설한다.']);
  assert.match(one.v.ok[0].note, /번호 없는/);
  assert.deepEqual(run([], [ins('별표 1'), ins('별표 2')]).lines, ['별표 1 및 별표 2를 각각 별지와 같이 신설한다.']);
  assert.match(run([], [ins('별표 2')]).errors[0], /현행 별표가 없어/);
  assert.match(run([], [ins('별표', { title: '' })]).errors[0], /제목\(title\)/);
  assert.match(run([], [ins('별표', { text: '' })]).errors[0], /비어 있습니다/);
});

test('3: 번호 없는 [별표] 하나 + “별표 2” 신설 → “별표를 별표 1로 하고, 별표 2를 …”, “별표”를 인용한 조문은 함께 고칠 곳', async () => {
  const r0 = run([{ label: '별표', title: '강사수당 지급기준' }], [ins('별표 2')]);
  assert.deepEqual(r0.lines, ['별표를 별표 1로 하고, 별표 2를 별지와 같이 신설한다.']);
  assert.deepEqual(r0.rows[0], [['[별표] 강사수당 지급기준', '  (생  략)'], ['[별표 1] 강사수당 지급기준', '  (현행 별표와 같음)']]);
  assert.match(run([{ label: '별표', title: '' }], [ins('별표 1')]).errors[0], /별표 2/);
  const raw = RAW.replace('적합성을 심사하여야 한다.', '적합성을 심사하여야 한다.\n③ 강사수당은 별표에 따라 지급한다.');
  const r = await call('make_amendment_text', { ...base, ordinance_text: raw, annex_labels: ['별표'],
    edits: [{ type: 'replace', target: '제4조제2항', find: '적합성을 심사하여야 한다', replace: '별표 2의 기준에 따라 적합성을 심사하여야 한다' }, ins('별표 2', { title: '강사적합성 심사기준표(제4조제2항 관련)' })] });
  assert.ok(!r.isError, r.text);
  assert.match(r.data.개정문, /별표를 별표 1로 하고, 별표 2를 별지와 같이 신설한다\./);
  assert.match(r.text, /제4조제3항/);
  assert.match(r.text, /“별표 1”로 고치세요/);
});

test('5: 원문 직접 입력 — annex_labels 없이도 신설은 되고, 번호가 불확실하다고 검토할 것에 남김', async () => {
  const r = await call('make_amendment_text', { ...base, edits: [CITE, ins('별표')] });
  assert.ok(!r.isError, r.text);
  assert.match(r.data.개정문, /별표를 별지와 같이 신설한다\./);
  assert.match(r.data.검토할_것.join('\n'), /annex_labels/);
  // 현행 별표 고치기는 원문 입력에서 여전히 거부
  const bad = await call('make_amendment_text', { ...base, edits: [{ type: 'annex_rewrite', target: '별표 1', title: 'x', text: 'a | b' }] });
  assert.match(bad.text, /없습니다/);
});

test('6: 새 별표를 어느 조문도 인용하지 않으면, 제목이 가리키는 조·항이 없으면 경고', async () => {
  const r = await call('make_amendment_text', { ...base, annex_labels: [], edits: [{ type: 'replace', target: '제4조제1항', find: '필요한', replace: '필요한 전문' }, ins('별표', { title: '심사기준표(제9조제2항 관련)' })] });
  assert.ok(!r.isError, r.text);
  const w = r.data.검토할_것.join('\n');
  assert.match(w, /새 \[별표\]를 인용한 조문이 없습니다/);
  assert.match(w, /제9조가 개정 뒤 조문에 없습니다/);
  // 「법령」의 별표를 인용한 글은 이 규정의 별표 인용으로 치지 않는다
  const raw = RAW.replace('원장은 교육과정에', '원장은 「지방공무원 교육훈련법 시행령」 별표 1의 기준과 교육과정에');
  const r2 = await call('make_amendment_text', { ...base, ordinance_text: raw, annex_labels: [], edits: [{ type: 'replace', target: '제4조제1항', find: '필요한', replace: '필요한 전문' }, ins('별표')] });
  assert.match(r2.data.검토할_것.join('\n'), /인용한 조문이 없습니다/);
});

test('AI 경로: 별표를 새로 두라는 요청일 때만 신설 종류가 든 스키마 — 그 밖의 요청은 스키마가 전과 같다', () => {
  assert.ok(asksAnnexInsert('강사 적합성 심사기준을 별표로 신설'));
  assert.ok(!asksAnnexInsert('제4조 문구 정비'));
  assert.ok(!EDIT_SCHEMA.properties.edits.items.properties.type.enum.includes('annex_insert'));
  assert.ok(EDIT_SCHEMA_INSERT.properties.edits.items.properties.type.enum.includes('annex_insert'));
});
