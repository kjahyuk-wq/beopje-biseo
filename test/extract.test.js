// 한글 파일 읽기: 대비표 병합 칸, ZIP64
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeHwpx } from '../src/hwpx/package.js';
import { extractBlocks } from '../src/extract/index.js';

const para = (t) => `<hp:p><hp:run><hp:t>${t}</hp:t></hp:run></hp:p>`;
const tc = (col, row, texts, { colSpan = 1, rowSpan = 1 } = {}) =>
  `<hp:tc><hp:subList>${texts.map(para).join('')}</hp:subList><hp:cellAddr colAddr="${col}" rowAddr="${row}"/><hp:cellSpan colSpan="${colSpan}" rowSpan="${rowSpan}"/></hp:tc>`;
// 현행 칸이 두 행에 걸치고(세로 병합), 문서 제목 행이 두 칸에 걸친(가로 병합) 대비표
const XML = `<hs:sec>${'<hp:p><hp:run><hp:tbl>'}` +
  `<hp:tr>${tc(0, 0, ['현      행'])}${tc(1, 0, ['개   정   안'])}</hp:tr>` +
  `<hp:tr>${tc(0, 1, ['법률 제1호 가법 일부개정법률'], { colSpan: 2 })}</hp:tr>` +
  `<hp:tr>${tc(0, 2, ['제5조(허가) ① A.', '② B.'], { rowSpan: 2 })}${tc(1, 2, ['제5조(허가) ① -----.'])}</hp:tr>` +
  `<hp:tr>${tc(1, 3, ['② C.'])}</hp:tr>` +
  `</hp:tbl></hp:run></hp:p></hs:sec>`;

function hwpxBuffer(xml) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'x-')), 'a.hwpx');
  writeHwpx({ entries: [{ name: 'mimetype', data: Buffer.from('application/hwp+zip') }, { name: 'Contents/section0.xml', data: Buffer.from(xml) }] }, file);
  return fs.readFileSync(file);
}

test('읽기: 대비표 병합 칸은 열 주소 자리에 — 세로 병합으로 빠진 현행 칸이 개정안을 끌어당기지 않음', () => {
  const [t] = extractBlocks(hwpxBuffer(XML)).blocks.filter((b) => b.type === 'table');
  assert.deepEqual(t.rows[1], [['법률 제1호 가법 일부개정법률'], ['법률 제1호 가법 일부개정법률']]);
  assert.deepEqual(t.rows[3], [[], ['② C.']]);
});

test('읽기: ZIP64 끝 레코드로 저장된 HWPX', () => {
  const buf = hwpxBuffer(XML);
  const eocd = buf.length - 22;
  const count = buf.readUInt16LE(eocd + 10), cdSize = buf.readUInt32LE(eocd + 12), cdOff = buf.readUInt32LE(eocd + 16);
  const e64 = Buffer.alloc(56);
  e64.writeUInt32LE(0x06064b50, 0); e64.writeBigUInt64LE(44n, 4); e64.writeUInt16LE(45, 12); e64.writeUInt16LE(45, 14);
  e64.writeBigUInt64LE(BigInt(count), 24); e64.writeBigUInt64LE(BigInt(count), 32); e64.writeBigUInt64LE(BigInt(cdSize), 40); e64.writeBigUInt64LE(BigInt(cdOff), 48);
  const loc = Buffer.alloc(20);
  loc.writeUInt32LE(0x07064b50, 0); loc.writeBigUInt64LE(BigInt(eocd), 8); loc.writeUInt32LE(1, 16);
  const end = Buffer.from(buf.subarray(eocd));
  end.writeUInt16LE(0xffff, 8); end.writeUInt16LE(0xffff, 10); end.writeUInt32LE(0xffffffff, 16);
  const z64 = Buffer.concat([buf.subarray(0, eocd), e64, loc, end]);
  const tables = extractBlocks(z64).blocks.filter((b) => b.type === 'table');
  assert.equal(tables.length, 1);
});
