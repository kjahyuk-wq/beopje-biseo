import fs from 'node:fs';
import { hwpxBlocks, hwpxWmfImages } from './hwpx.js';
import { hwp5Blocks, hwp5WmfImages } from './hwp5.js';
import { wmfTable, mergeImageTables } from './wmf.js';
import { isXlsx, xlsxBlocks } from './xlsx.js';

/** 확장자가 아니라 파일 시그니처로 형식을 고른다 (.hwpx인데 HWP 5.0인 파일이 실제로 온다). */
function detectFormat(buf) {
  if (buf.length >= 8 && buf.readUInt32LE(0) === 0xe011cfd0) return 'hwp5';
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) return 'hwpx';
  return 'unknown';
}

/**
 * @param opts.spreadsheet 첨부가 엑셀(.xlsx)이면 첫 시트를 표 블록으로 — 법제처 별표용.
 * @param opts.imageTables 본문에 표가 없으면 그림(WMF)으로 붙인 표를 되살려 표 블록으로 더한다 — 법제처 별표용.
 *   되살린 표 블록에는 fromImage: true를 단다.
 */
export function extractBlocks(pathOrBuf, { imageTables = false, spreadsheet = false } = {}) {
  const buf = Buffer.isBuffer(pathOrBuf) ? pathOrBuf : fs.readFileSync(pathOrBuf);
  const format = detectFormat(buf);
  // 첨부 자체가 엑셀인 별표 — 올린 한글 파일 자리(의안 검토 등)에는 받지 않으므로 별표를 읽을 때만
  if (spreadsheet && format === 'hwpx' && isXlsx(buf)) return { format: 'xlsx', blocks: xlsxBlocks(buf) };
  if (format !== 'hwp5' && format !== 'hwpx') throw new Error('지원하지 않는 형식입니다 (HWPX·HWP 5.0만 가능).');
  const blocks = format === 'hwp5' ? hwp5Blocks(buf) : hwpxBlocks(buf);
  if (imageTables && !blocks.some((b) => b.type === 'table')) {
    let images = [];
    try { images = format === 'hwp5' ? hwp5WmfImages(buf) : hwpxWmfImages(buf); } catch { images = []; }
    const tables = images.map((b) => { try { return wmfTable(b); } catch { return null; } }).filter(Boolean);
    for (const t of mergeImageTables(tables)) {
      for (const text of t.before) blocks.push({ type: 'para', text });
      blocks.push({ type: 'table', rows: t.rows, fromImage: true });
      for (const text of t.after) blocks.push({ type: 'para', text });
    }
  }
  return { format, blocks };
}
