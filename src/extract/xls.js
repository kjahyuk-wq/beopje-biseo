/**
 * 옛 엑셀(.xls, BIFF8) 읽기 — 글과 숫자 칸만, 첫 시트만. 법제처 ‘필수 자치법규 마련현황’ 저장 파일을 읽는 데 쓴다(2026. 12. 16.).
 * 형식(MS-XLS): OLE 복합문서 안 ‘Workbook’ 스트림 = [종류 2바이트][길이 2바이트][내용] 기록의 줄.
 *   SST(0x00FC, 이어지는 CONTINUE 0x003C)에 글이 모여 있고, 칸은 LABELSST(0x00FD)가 글 번호로 가리킨다.
 * 꼴이 이상하면 조용히 빈 결과를 내지 않고 오류를 낸다.
 */
import * as cfbLite from './cfb-lite.js';

const MAX_CELLS = 2_000_000;

/** BIFF8 글(XLUnicodeRichExtendedString) — CONTINUE 경계에서 글자 폭 표시가 다시 나오는 것을 처리 */
function readSst(chunks) {
  // chunks: SST와 CONTINUE 내용 버퍼들. 위치 = [조각 번호, 조각 안 위치]
  let ci = 0, pos = 8; // SST 머리: 전체 수(4), 고유 수(4)
  const unique = chunks[0].readUInt32LE(4);
  const out = [];
  const need = (n) => { if (pos + n > chunks[ci].length) { ci++; pos = 0; if (ci >= chunks.length) throw new Error('엑셀 글 목록(SST)이 중간에 끊겼습니다.'); } };
  const u8 = () => { need(1); return chunks[ci][pos++]; };
  const u16 = () => { need(2); const v = chunks[ci].readUInt16LE(pos); pos += 2; return v; };
  const u32 = () => { need(4); const v = chunks[ci].readUInt32LE(pos); pos += 4; return v; };
  const skip = (n) => { while (n > 0) { if (pos >= chunks[ci].length) { ci++; pos = 0; if (ci >= chunks.length) return; } const k = Math.min(n, chunks[ci].length - pos); pos += k; n -= k; } };
  for (let i = 0; i < unique; i++) {
    let len = u16();
    let flags = u8();
    const rich = flags & 0x08 ? u16() : 0;
    const ext = flags & 0x04 ? u32() : 0;
    let s = '';
    while (len > 0) {
      if (pos >= chunks[ci].length) { ci++; pos = 0; if (ci >= chunks.length) throw new Error('엑셀 글 목록(SST)이 중간에 끊겼습니다.'); flags = chunks[ci][pos++]; }
      const wide = flags & 0x01;
      const room = chunks[ci].length - pos;
      const n = Math.min(len, wide ? Math.floor(room / 2) : room);
      if (n <= 0) throw new Error('엑셀 글 목록(SST) 꼴이 이상합니다.');
      s += wide ? chunks[ci].toString('utf16le', pos, pos + n * 2) : chunks[ci].toString('latin1', pos, pos + n);
      pos += wide ? n * 2 : n; len -= n;
    }
    skip(rich * 4 + ext);
    out.push(s);
  }
  return out;
}

/** 칸 안의 짧은 글(LABEL 0x0204) */
function shortStr(b, at) {
  const len = b.readUInt16LE(at), wide = b[at + 2] & 1;
  return wide ? b.toString('utf16le', at + 3, at + 3 + len * 2) : b.toString('latin1', at + 3, at + 3 + len);
}
const rk = (v) => { let n = v & 2 ? v >> 2 : (() => { const f = Buffer.alloc(8); f.writeUInt32LE((v & 0xfffffffc) >>> 0, 4); return f.readDoubleLE(0); })(); return v & 1 ? n / 100 : n; };

/** .xls → 첫 시트의 줄들 [[칸 글, ...], ...] */
export function readXlsRows(buf) {
  const cfb = cfbLite.read(buf);
  const wb = cfbLite.find(cfb, 'Workbook') ?? cfbLite.find(cfb, 'Book');
  if (!wb?.content) throw new Error('엑셀(xls) 파일에 Workbook이 없습니다.');
  const b = Buffer.from(wb.content);
  let sst = [], sstChunks = null, sheets = 0, inSheet = false, cells = 0;
  const rows = [];
  let formula = null; // 결과가 글인 수식 칸 — 글은 바로 뒤 STRING 기록에 온다
  const put = (r, c, v) => { if (++cells > MAX_CELLS) throw new Error('엑셀 칸이 너무 많습니다.'); (rows[r] ??= [])[c] = v; };
  for (let p = 0; p + 4 <= b.length;) {
    const type = b.readUInt16LE(p), len = b.readUInt16LE(p + 2);
    const d = b.subarray(p + 4, p + 4 + len);
    p += 4 + len;
    if (sstChunks && type !== 0x003c) { sst = readSst(sstChunks); sstChunks = null; }
    if (type === 0x00fc) { sstChunks = [d]; continue; }
    if (type === 0x003c && sstChunks) { sstChunks.push(d); continue; }
    if (type === 0x0809) { if (d.readUInt16LE(2) === 0x0010) { sheets++; inSheet = sheets === 1; } continue; } // BOF: 0x10 = 시트
    if (type === 0x000a) { if (inSheet) break; continue; } // EOF
    if (!inSheet) continue;
    if (type === 0x00fd) put(d.readUInt16LE(0), d.readUInt16LE(2), sst[d.readUInt32LE(6)] ?? '');
    else if (type === 0x0006 && len >= 14) { // 수식 칸: 저장된 결과만 읽는다
      const r = d.readUInt16LE(0), c = d.readUInt16LE(2);
      if (d.readUInt16LE(12) !== 0xffff) put(r, c, String(d.readDoubleLE(6)));
      else if (d[6] === 0) formula = [r, c];
    } else if (type === 0x0207 && formula) { put(...formula, shortStr(d, 0)); formula = null; }
    else if (type === 0x0204) put(d.readUInt16LE(0), d.readUInt16LE(2), shortStr(d, 6));
    else if (type === 0x0203) put(d.readUInt16LE(0), d.readUInt16LE(2), String(d.readDoubleLE(6)));
    else if (type === 0x027e) put(d.readUInt16LE(0), d.readUInt16LE(2), String(rk(d.readInt32LE(6))));
    else if (type === 0x00bd) { const r = d.readUInt16LE(0), c0 = d.readUInt16LE(2); const n = (len - 6) / 6; for (let i = 0; i < n; i++) put(r, c0 + i, String(rk(d.readInt32LE(4 + i * 6 + 2)))); }
  }
  if (!sheets) throw new Error('엑셀(xls) 파일에 시트가 없습니다.');
  return Array.from(rows, (r) => Array.from(r ?? [], (v) => v ?? ''));
}
