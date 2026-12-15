/**
 * HWP 5.0(바이너리) → 블록 목록. 형식은 hwpx.js와 같다.
 * 확장자가 .hwpx여도 실제로는 HWP 5.0인 파일이 공문 붙임에 섞여 온다 (전세사기 특별법 의안원문 실측).
 *
 * HWP 5.0 = OLE 복합문서 안의 BodyText/SectionN 스트림(대개 raw deflate 압축) = 레코드 연속.
 * 레코드 헤더 4바이트: tag(10bit) | level(10bit) | size(12bit, 0xfff면 뒤 4바이트가 크기).
 * 표: TABLE 레코드 뒤에 셀마다 LIST_HEADER(같은 level, 행·열 주소 포함), 셀 문단은 그보다 깊은 level.
 * 추출 방식은 daejeon-law-mcp/src/hwp.js와 같고, 셀 안 문단 경계를 보존하도록 바꿨다.
 */
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import * as cfbLite from './cfb-lite.js';
import { checkCols, cellBudget, limitError } from './limits.js';

// OLE 복합문서 읽기는 부품 cfb를 HWP 5.0 파일을 읽을 때 불러 쓴다. 부품 설치가 인터넷 차단으로 막혀 없으면
// 같은 모양으로 읽는 작은 대체본(cfb-lite.js)으로 — 법제처 별표(대개 HWP 5.0)를 읽는 ① 조례 고치기 예시가 키 없이 끝까지 되게
const require = createRequire(import.meta.url);
let cfbLib;
function loadCfb() {
  if (cfbLib) return cfbLib;
  try { cfbLib = require('cfb'); } catch (e) {
    if (e?.code !== 'MODULE_NOT_FOUND') throw e;
    cfbLib = cfbLite;
  }
  return cfbLib;
}

const TAG_PARA_TEXT = 16 + 51;
const TAG_CTRL_HEADER = 16 + 55;
const TAG_LIST_HEADER = 16 + 56;
const TAG_TABLE = 16 + 61;
// 확장·인라인 제어문자는 뒤에 7글자(14바이트) 부가 정보를 달고 온다. 탭(9)도 인라인 제어라 같이 건너뛴다.
const EXTENDED_CTRL = new Set([1, 2, 3, 11, 12, 14, 15, 16, 17, 18, 21, 22, 23]);
const INLINE_CTRL = new Set([4, 5, 6, 7, 8, 9, 19, 20]);
const chid = (s) => ((s.charCodeAt(0) << 24) | (s.charCodeAt(1) << 16) | (s.charCodeAt(2) << 8) | s.charCodeAt(3)) >>> 0;
const SKIP_CTRL = new Set(['head', 'foot', 'fn  ', 'en  '].map(chid));

function paraText(body) {
  let s = '';
  for (let i = 0; i + 1 < body.length; i += 2) {
    const c = body.readUInt16LE(i);
    if (c >= 32) { s += String.fromCharCode(c); continue; }
    if (c === 30 || c === 31) { s += ' '; continue; } // 묶음 빈칸·고정폭 빈칸 — 지우면 “같은조”처럼 붙어 해석이 깨진다 (HWPX는 공백으로 읽음)
    if (c === 9) s += '\t';
    if (EXTENDED_CTRL.has(c) || INLINE_CTRL.has(c)) { i += 14; continue; }
    if (c === 10) s += '\n';
  }
  return s.replace(/[ \t]+$/gm, '');
}

function* records(raw) {
  let off = 0;
  while (off + 4 <= raw.length) {
    const h = raw.readUInt32LE(off);
    let size = (h >>> 20) & 0xfff, hdr = 4;
    if (size === 0xfff) { size = raw.readUInt32LE(off + 4); hdr = 8; }
    yield { tag: h & 0x3ff, level: (h >>> 10) & 0x3ff, body: raw.subarray(off + hdr, off + hdr + size) };
    off += hdr + size;
  }
}

/** 열 주소 자리에 셀을 둔다 — 세로 병합으로 빠진 칸은 빈 칸, 가로 병합 칸은 같은 내용으로 (hwpx.js와 같게) */
function tableRows(t, count) {
  return [...t.rows.entries()].sort((a, b) => a[0] - b[0]).map(([, cols]) => {
    const row = [];
    // 열 주소·병합 폭(각 2바이트) 상한 — 이상한 값 하나로 큰 배열을 만들지 않게 (hwpx.js와 같은 상한)
    for (const [col, { span }] of cols) checkCols(col, span);
    for (const [col, { paras, span }] of cols) for (let k = 0; k < span; k++) row[col + k] = paras;
    count(row.length);
    return Array.from(row, (c) => c ?? []);
  });
}

function sectionBlocks(raw, blocks, count = cellBudget(), fills = []) {
  const stack = []; // 열린 표 { level, rows: Map<row, Map<col, paras>>, cell }
  let skipLevel = -1;
  const popTable = () => {
    const t = stack.pop();
    const rows = tableRows(t, count);
    const outer = stack.at(-1);
    if (outer?.cell) for (const r of rows) outer.cell.push(r.map((c) => c.join(' ')).join(' | '));
    else if (!outer) blocks.push({ type: 'table', rows });
  };
  for (const r of records(raw)) {
    if (skipLevel >= 0) { if (r.level > skipLevel) continue; skipLevel = -1; }
    if (r.tag === TAG_CTRL_HEADER && r.body.length >= 4 && SKIP_CTRL.has(r.body.readUInt32LE(0))) { skipLevel = r.level; continue; }
    if (r.tag === TAG_TABLE) {
      while (stack.length && r.level <= stack.at(-1).level) popTable();
      stack.push({ level: r.level, rows: new Map(), cell: null });
      continue;
    }
    if (r.tag === TAG_LIST_HEADER && stack.length && r.body.length >= 16) {
      while (stack.length && r.level < stack.at(-1).level) popTable();
      const t = stack.at(-1);
      if (t && r.level === t.level) {
        const col = r.body.readUInt16LE(8), row = r.body.readUInt16LE(10), span = Math.max(1, r.body.readUInt16LE(12));
        if (!t.rows.has(row)) t.rows.set(row, new Map());
        t.cell = [];
        // 합친 칸 짜임(가로·세로 폭, 칸 너비) — 별표를 새로 그릴 때 원래 표 그대로 (열거하지 않음, 2026. 12. 15.)
        // 대각선(테두리·배경 번호 → 문서 정보의 대각선 모양) — 별표 머리 칸 “감점구분 / 감점사유” 같은 칸을 원래대로 그리려고
        const fid = r.body.length >= 34 ? r.body.readUInt16LE(32) : 0;
        Object.defineProperty(t.cell, 'span', { value: { cs: span, rs: Math.max(1, r.body.readUInt16LE(14)), w: r.body.length >= 20 ? r.body.readUInt32LE(16) : 0, diag: fills[fid - 1] ?? null } });
        t.rows.get(row).set(col, { paras: t.cell, span });
      }
      continue;
    }
    if (r.tag !== TAG_PARA_TEXT) continue;
    while (stack.length && r.level <= stack.at(-1).level) popTable();
    const text = paraText(r.body);
    if (!text.trim()) continue;
    const t = stack.at(-1);
    if (t) t.cell?.push(text); else blocks.push({ type: 'para', text });
  }
  while (stack.length) popTable();
}

/**
 * 문서 정보(DocInfo)의 테두리·배경(BORDER_FILL)마다 대각선 — 'back'(＼), 'slash'(／), 없으면 null. 번호는 1부터(칸의 borderFillID)
 * HWP 5.0 문서 형식: 속성 UINT16의 bit 2~4가 Slash, bit 5~7이 BackSlash 대각선 모양. 읽지 못하면 빈 목록(대각선 없이 그림)
 */
function borderFillDiagonals(cfb, CFB, flags) {
  try {
    const e = CFB.find(cfb, 'DocInfo');
    if (!e) return [];
    let raw = Buffer.from(e.content);
    if (flags & 1) raw = zlib.inflateRawSync(raw, { maxOutputLength: 20 * 1024 * 1024 });
    const out = [];
    for (const r of records(raw)) {
      if (r.tag !== 16 + 4 || r.body.length < 2) continue; // HWPTAG_BORDER_FILL
      const p = r.body.readUInt16LE(0);
      out.push((p >> 5) & 7 ? 'back' : (p >> 2) & 7 ? 'slash' : null);
    }
    return out;
  } catch { return []; }
}

export function hwp5Blocks(buf) {
  const CFB = loadCfb();
  const cfb = CFB.read(buf, { type: 'buffer' });
  const fh = CFB.find(cfb, 'FileHeader');
  if (!fh) throw new Error('HWP FileHeader가 없습니다.');
  const flags = Buffer.from(fh.content).readUInt32LE(36);
  if (flags & 2) throw new Error('암호가 걸린 HWP 문서라 읽을 수 없습니다. 한글에서 암호를 풀고 다시 저장해 올려 주세요.');
  if (flags & 4) throw new Error('배포용(암호화) HWP 문서라 읽을 수 없습니다.');
  const sections = cfb.FullPaths
    .map((p, i) => [p, cfb.FileIndex[i]])
    .filter(([p]) => /BodyText\/Section\d+$/.test(p))
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
  const blocks = [];
  const count = cellBudget(); // 문서 전체에서 펼친 표 칸 수
  const fills = borderFillDiagonals(cfb, CFB, flags);
  let left = 200 * 1024 * 1024; // 섹션을 푼 크기 합계 상한 (zip.js ZIP_LIMITS와 같게)
  for (const [, e] of sections) {
    let raw = Buffer.from(e.content);
    if (flags & 1) {
      // 압축 폭탄 방지: 섹션 하나 50MB, 합계 200MB
      try { raw = zlib.inflateRawSync(raw, { maxOutputLength: Math.max(1, Math.min(50 * 1024 * 1024, left)) }); } catch (err) {
        if (err?.code === 'ERR_BUFFER_TOO_LARGE') throw limitError('HWP 본문을 풀면 너무 커서 읽지 않았습니다 — 한글에서 다시 저장해 올려 주세요.');
        throw err;
      }
      left -= raw.length;
    }
    sectionBlocks(raw, blocks, count, fills);
  }
  return blocks;
}

/**
 * BinData 안의 WMF 그림을 번호 순서대로 — 그림으로 붙인 별표 표를 되살리려고(wmf.js).
 * 그림 저장 칸은 대개 압축(raw deflate)돼 있고, 압축하지 않은 것도 있어 둘 다 본다.
 * @returns [Buffer]
 */
export function hwp5WmfImages(buf) {
  const CFB = loadCfb();
  const cfb = CFB.read(buf, { type: 'buffer' });
  const isWmf = (b) => b.length >= 18 && (b.readUInt32LE(0) === 0x9ac6cdd7 || (b.readUInt16LE(0) <= 2 && b.readUInt16LE(2) === 9));
  return cfb.FullPaths
    .map((p, i) => [p, cfb.FileIndex[i]])
    .filter(([p]) => /BinData\/BIN[0-9A-F]+\.wmf$/i.test(p))
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
    .map(([, e]) => {
      const raw = Buffer.from(e.content);
      if (isWmf(raw)) return raw;
      try { const b = zlib.inflateRawSync(raw, { maxOutputLength: 20 * 1024 * 1024 }); return isWmf(b) ? b : null; } catch { return null; }
    })
    .filter(Boolean);
}
