// 엑셀 숫자ㆍ날짜 칸 — 엑셀이 보이는 대로 읽는다(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { zipBuffer } from '../src/hwpx/package.js';
import { xlsxBlocks } from '../src/extract/xlsx.js';

test('4.35의 저장 꼴과 한국어 날짜 서식', () => {
  const f = (name, s) => ({ name, data: Buffer.from(s) });
  const buf = zipBuffer([
    f('xl/workbook.xml', '<workbook><sheets><sheet name="s" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    f('xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
    f('xl/styles.xml', '<styleSheet><numFmts><numFmt numFmtId="176" formatCode="m&quot;월&quot; d&quot;일&quot;"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="31"/><xf numFmtId="176"/></cellXfs></styleSheet>'),
    f('xl/worksheets/sheet1.xml', '<worksheet><sheetData><row r="1"><c r="A1"><v>4.3499999999999996</v></c><c r="B1"><v>1500000</v></c></row><row r="2"><c r="A2" s="1"><v>46387</v></c><c r="B2" s="2"><v>46387</v></c></row></sheetData></worksheet>'),
  ]);
  const rows = xlsxBlocks(buf).find((b) => b.type === 'table').rows.map((r) => r.map((c) => c.join('')));
  assert.deepEqual(rows, [['4.35', '1500000'], ['2026. 12. 31.', '2026. 12. 31.']]);
});
