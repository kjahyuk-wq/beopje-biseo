import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { writeHwpx } from '../src/hwpx/package.js';
import { xlsxBlocks } from '../src/extract/xlsx.js';
import { extractBlocks } from '../src/extract/index.js';
import { isCountTable, validateAnnexEdits, applyAnnexEdits, buildAnnexAmendment, renderAnnexes, loadAnnexTables } from '../src/ordinance/annex.js';

// ── 시험용 엑셀: 대전 행정기구 및 정원 조례 시행규칙 [별표 2] 정원표를 줄인 꼴 ──
// A열은 서식만 입힌 빈 열, 제목은 A2:J2 병합, 머리 행은 B4:D5 병합(가로·세로), 끝에 빈 행
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function xlsx(rows, merges) {
  const strings = [];
  const sid = (s) => { let i = strings.indexOf(s); if (i < 0) { i = strings.length; strings.push(s); } return i; };
  const col = (j) => String.fromCharCode(65 + j);
  const sheetRows = rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => {
    const ref = `${col(j)}${i + 1}`;
    if (v === '' || v == null) return `<c r="${ref}" s="1"/>`;
    return typeof v === 'number' ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="s"><v>${sid(v)}</v></c>`;
  }).join('')}</row>`).join('');
  const sheet = `<worksheet><sheetData>${sheetRows}</sheetData><mergeCells>${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells></worksheet>`;
  const entries = [
    ['xl/workbook.xml', '<workbook><sheets><sheet name="별표2" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'],
    ['xl/sharedStrings.xml', `<sst>${strings.map((s) => `<si><t>${esc(s)}</t></si>`).join('')}</sst>`],
    ['xl/worksheets/sheet1.xml', sheet],
  ].map(([name, text]) => ({ name, data: Buffer.from(text, 'utf8') }));
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'annex-xlsx-')), 'a.xlsx');
  writeHwpx({ entries }, file);
  return fs.readFileSync(file);
}

const ROWS = [
  ['', '[별표2]', ''],
  ['정원표(제65조제1항 관련)'],
  ['', '', '', '', '', '', '', '', '', '(단위 : 명)'],
  ['', '기관별\r\n직종, 직급, 직렬별', '', '', '총계', '본청', '의회사무처', '직속기관', '사업소', '합의제\r\n행정기관'],
  ['', '', '', '', '', '', '', '', '', ''],
  ['', '총                계', '', '', 4285, 1641, 103, 1655, 826, 60],
  ['', '총', '일    반    직', '', 2460, 1447, 94, 60, 802, 57],
  ['', '일   반   직   계', '', '', 2460, 1447, 94, 60, 802, 57],
  ['', '', '4급', '소        계', 106, 76, 4, 4, 21, 1],
  ['', '', '', '서기관', 54, 39, 4, 3, 7, 1],
  ['', '', '', '서기관·과학기술서기관', 39, 30, 0, 0, 9, 0],
  ['', '', '5급', '소        계', 379, 293, 14, 9, 51, 12],
  ['', '', '', '행정', 182, 137, 10, 4, 21, 10],
  ['', '', '', ''],
  ['', '', '', ''],
];
const MERGES = ['A2:J2', 'B4:D5', 'E4:E5', 'B6:D6', 'C7:D7', 'B8:D8'];

test('엑셀 별표: 표 위 한 칸짜리 행은 문단, 그 아래는 표 하나 — 빈 A열·빈 행은 빼고, 칸 안 줄바꿈은 문단으로', () => {
  const blocks = xlsxBlocks(xlsx(ROWS, MERGES));
  assert.deepEqual(blocks.filter((b) => b.type === 'para').map((b) => b.text), ['[별표2]', '정원표(제65조제1항 관련)', '(단위 : 명)']);
  const tables = blocks.filter((b) => b.type === 'table');
  assert.equal(tables.length, 1);
  const t = tables[0].rows;
  assert.equal(t[0].length, 9); // A열 뺌
  assert.deepEqual(t[0][0], ['기관별', '직종, 직급, 직렬별']);
  assert.deepEqual(t[0].at(-1), ['합의제', '행정기관']);
  // 가로로 합친 칸은 같은 배열을 열마다 되풀이(hwpx.js와 같은 꼴) — 세로로 합친 아래 행(5행)은 모두 비어 빠진다
  assert.equal(t[0][0], t[0][1]);
  assert.equal(t[0][1], t[0][2]);
  assert.equal(t.length, 9); // 머리 + 8행 (빈 5행·끝 빈 행 뺌)
  assert.deepEqual(t.at(-1).map((c) => c.join(' ')), ['', '', '행정', '182', '137', '10', '4', '21', '10']);
});

test('엑셀은 별표를 읽을 때만 받는다 — 올린 한글 파일 자리에서는 예전처럼 거절', () => {
  const buf = xlsx(ROWS, MERGES);
  assert.throws(() => extractBlocks(buf), /HWPX 본문 섹션이 없습니다/);
  const r = extractBlocks(buf, { spreadsheet: true });
  assert.equal(r.format, 'xlsx');
  assert.ok(r.blocks.some((b) => b.type === 'table'));
});

// loadAnnexTables가 만드는 꼴로 (칸 = 글자, 가로 병합 표시 cont)
function annexFrom(blocks) {
  const tb = blocks.find((b) => b.type === 'table');
  const t = tb.rows.map((r) => r.map((c) => c.join(' ').replace(/\s+/g, ' ').trim()));
  Object.defineProperty(t, 'cont', { value: tb.rows.map((r) => r.map((c, j) => j > 0 && c === r[j - 1])), enumerable: false });
  return { label: '별표 2', header: '[별표2]', title: '정원표(제65조제1항 관련)', tables: [t], paras: ['(단위 : 명)'] };
}

test('정원표(숫자 표): 란 이름은 숫자 칸 바로 앞의 이름 칸 — “서기관란”으로 고치고, 개정문은 별표를 별지로', () => {
  const a = annexFrom(xlsxBlocks(xlsx(ROWS, MERGES)));
  assert.ok(isCountTable(a.tables[0]));
  const { ok, errors } = validateAnnexEdits([a], [{ type: 'annex_replace', target: '별표 2', row: '서기관', find: '39', replace: '40' }]);
  assert.deepEqual(errors, []);
  assert.equal(ok[0].row, '서기관');
  const applied = applyAnnexEdits([a], ok);
  assert.deepEqual(buildAnnexAmendment(applied), ['별표 2를 별지와 같이 한다.']);
  const rows = applied[0].rewrite.rows;
  // 총계 열(54)은 고친 본청 칸에 맞춰 코드가 55로 채운다(합계 자동 맞춤)
  assert.deepEqual(rows.find((r) => r.includes('서기관')).slice(3), ['55', '40', '4', '3', '7', '1']);
  // 같은 “39”가 든 다른 행(서기관·과학기술서기관 총계 칸)은 그대로
  assert.equal(rows.find((r) => r.includes('서기관·과학기술서기관'))[3], '39');
});

test('정원표: 요청에 적힌 란과 함께 합계 행(소계·○○직 계·총계)과 짝인 총괄 행(일반직)을 AI에 보인다', () => {
  const a = annexFrom(xlsxBlocks(xlsx(ROWS, MERGES)));
  const s = renderAnnexes([a], 520, '별표 2 서기관 본청 정원을 1명 늘린다');
  assert.match(s, /〔서기관란〕/);
  assert.match(s, /〔총계란〕/);
  assert.match(s, /〔일반직계란〕/);
  assert.match(s, /〔일반직란〕/);
  assert.match(s, /〔4급소계란〕/);
  assert.match(s, /〔5급소계란〕/);
  assert.doesNotMatch(s, /〔행정란〕/);
});

test('숫자 칸이 하나뿐인 표(사용료표 등)는 란 이름을 예전처럼 첫 칸으로', () => {
  const t = [['시설명', '구분', '사용료'], ['대강당', '4시간', '20,000'], ['소강당', '4시간', '10,000']];
  assert.equal(isCountTable(t), false);
  const a = { label: '별표 1', title: '', tables: [t], paras: [] };
  const { ok, errors } = validateAnnexEdits([a], [{ type: 'annex_replace', target: '별표 1', row: '대강당', find: '20,000', replace: '25,000' }]);
  assert.deepEqual(errors, []);
  assert.deepEqual(buildAnnexAmendment(applyAnnexEdits([a], ok)), ['별표 1의 대강당란 중 “20,000”을 “25,000”으로 한다.']);
});

test('받은 별표 파일을 읽지 못하면 읽지 못한 별표(까닭)로 남고, 받지 못한 것은 예전처럼 건너뛴다', async () => {
  // 법제처 첨부 주소의 받아 둔 파일 자리(out/.cache/annex/sha1.bin)에 한글·엑셀이 아닌 파일을 둔다
  const url = `https://www.law.go.kr/flDownload.do?gubun=ELIS&flSeq=test${process.pid}&flNm=x`;
  const dir = process.env.LAW_CACHE_DIR ? path.resolve(process.env.LAW_CACHE_DIR) : path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'out', '.cache');
  const file = path.join(dir, 'annex', crypto.createHash('sha1').update(url).digest('hex') + '.bin');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, 'ID;PWXL;N;E\nC;Y1;X1;K"1"\n'); // .xls·SYLK 같은 다른 형식
  try {
    const r = await loadAnnexTables({ annexes: [{ no: '2', title: '별표2', kind: '서식', download: url }, { no: '3', title: '별표3', kind: '서식', download: 'https://example.com/flDownload.do' }] });
    assert.equal(r.length, 0);
    assert.deepEqual(r.unread, ['별표 2(한글·엑셀(.xlsx)이 아닌 파일)']);
  } finally { fs.rmSync(file, { force: true }); }
});

test('삭제된 별표(“[별표 3] 삭제”, 본문 “[별표] 삭제 <2014.12.31.>”)는 읽을 별표도 읽지 못한 별표도 아니다 (대전 5건, 11. 26.)', async () => {
  const r = await loadAnnexTables({ annexes: [
    { no: '3', title: '[별표 3] 삭제', kind: '서식', text: '[별표 3] 삭제' },
    { no: '1', title: '별표', kind: '서식', text: '[별표] 삭제 <2014.12.31.>' },
  ] });
  assert.deepEqual(r.map((a) => a.label), []);
  assert.deepEqual(r.unread, []);
});
