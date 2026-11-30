/**
 * 그림(WMF)으로 붙인 표 → 표 블록.
 * 법제처 별표 가운데 표를 한글 표가 아니라 그림(WMF)으로 붙인 것이 있다(인천광역시 공무원 정원 규칙 [별표 1]~[별표 7] 실측).
 * WMF는 글자를 그림 점이 아니라 “이 자리에 이 글자를 쓴다”는 기록(ExtTextOut·TextOut)으로 담고, 칸 선도 선·사각형 기록으로 담는다.
 * 그래서 글자 인식(OCR) 없이, 선으로 칸을 나누고 글자를 그 칸에 넣어 표를 되살린다.
 * PNG·JPG처럼 점으로만 된 그림은 글자 기록이 없어 읽지 못한다(null).
 *
 * 돌려주는 표의 꼴은 hwpx.js와 같다: rows[행][열] = 칸 안 문단 배열.
 * 가로로 합친 칸은 같은 배열을 열마다 되풀이하고, 세로로 합친 칸은 아래 행에서 빈 배열([])이다.
 */
import { checkCols, cellBudget } from './limits.js';

const PLACEABLE = 0x9ac6cdd7;
const F = { MOVETO: 0x0214, LINETO: 0x0213, POLYLINE: 0x0325, RECTANGLE: 0x041b, PATBLT: 0x061d, DIBBITBLT: 0x0940, BITBLT: 0x0922, EXTTEXTOUT: 0x0a32, TEXTOUT: 0x0521, SETTEXTALIGN: 0x012e };
const MAX_RECORDS = 200_000;
const decoder = new TextDecoder('euc-kr'); // 한글 글꼴(HANGUL_CHARSET)의 글자는 CP949 바이트

/** WMF 기록을 읽어 선분·글자를 모은다 */
export function wmfRecords(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 18) return null;
  let off = buf.readUInt32LE(0) === PLACEABLE ? 22 : 0;
  if (off + 18 > buf.length) return null;
  const headerWords = buf.readUInt16LE(off + 2);
  if (buf.readUInt16LE(off) > 2 || headerWords !== 9) return null; // 메모리/디스크 메타파일, 머리 9워드
  off += 18;
  const lines = [], texts = [];
  let cur = null, align = 0, n = 0;
  const seg = (x1, y1, x2, y2) => lines.push({ x1, y1, x2, y2 });
  const rect = (x, y, w, h) => {
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    // 얇은 사각형은 선으로 (굵은 칸 선을 칠해서 그리는 경우), 큰 사각형은 네 변
    if (h <= 30 && w > h) seg(x, y + h / 2, x + w, y + h / 2);
    else if (w <= 30 && h > w) seg(x + w / 2, y, x + w / 2, y + h);
    else if (w > 30 && h > 30) { seg(x, y, x + w, y); seg(x, y + h, x + w, y + h); seg(x, y, x, y + h); seg(x + w, y, x + w, y + h); }
  };
  while (off + 6 <= buf.length && n++ < MAX_RECORDS) {
    const size = buf.readUInt32LE(off) * 2, fn = buf.readUInt16LE(off + 4);
    if (size < 6 || off + size > buf.length) break;
    const p = (i) => (off + 6 + 2 * i + 2 <= off + size ? buf.readInt16LE(off + 6 + 2 * i) : 0);
    switch (fn) {
      case F.MOVETO: cur = { x: p(1), y: p(0) }; break;
      case F.LINETO: { const to = { x: p(1), y: p(0) }; if (cur) seg(cur.x, cur.y, to.x, to.y); cur = to; break; }
      case F.POLYLINE: {
        const k = p(0);
        for (let i = 1; i < k && 6 + 2 + 4 * i + 4 <= size; i++) seg(p(1 + 2 * (i - 1)), p(2 + 2 * (i - 1)), p(1 + 2 * i), p(2 + 2 * i));
        break;
      }
      case F.RECTANGLE: { const [b, r, t, l] = [p(0), p(1), p(2), p(3)]; rect(l, t, r - l, b - t); break; }
      case F.PATBLT: rect(p(5), p(4), p(3), p(2)); break; // rop(2워드), 높이, 너비, y, x
      case F.DIBBITBLT: case F.BITBLT:
        // 그림 없는 BitBlt(크기 12워드)는 사각형 칠하기: rop(2), 예약, ySrc, xSrc, 높이, 너비, y, x
        if (size === 24) rect(p(8), p(7), p(6), p(5));
        break;
      case F.SETTEXTALIGN: align = buf.readUInt16LE(off + 6); break;
      case F.EXTTEXTOUT: {
        const y = p(0), x = p(1), count = p(2), opt = buf.readUInt16LE(off + 12);
        const start = off + 14 + (opt & 0x6 ? 8 : 0);
        if (count > 0 && start + count <= off + size) texts.push(textAt(x, y, buf.subarray(start, start + count), align));
        break;
      }
      case F.TEXTOUT: {
        const count = p(0), padded = count + (count & 1);
        if (count > 0 && 8 + padded + 4 <= size) {
          const s = buf.subarray(off + 8, off + 8 + count);
          texts.push(textAt(buf.readInt16LE(off + 8 + padded + 2), buf.readInt16LE(off + 8 + padded), s, align));
        }
        break;
      }
    }
    off += size;
  }
  return { lines, texts: texts.filter((t) => t.text) };
}

// 글자 기준점: 오른쪽 맞춤이면 기준점이 글자 오른쪽 끝, 아래·기준선 맞춤이면 글자 아래 — 칸 안쪽으로 조금 옮겨 칸을 찾는다
function textAt(x, y, bytes, align) {
  const h = align & 0x6; // TA_RIGHT 2, TA_CENTER 6
  const v = align & 0x18; // TA_BOTTOM 8, TA_BASELINE 24
  const text = decoder.decode(bytes).replace(/\0/g, '').replace(/\s+/g, ' ').trim();
  return { x, y, text, px: h === 2 ? x - 4 : x + 4, py: v ? y - 4 : y + 4 };
}

/** 가까운 값끼리 묶어 대표값 목록으로 */
function cluster(values, tol) {
  const sorted = [...values].sort((a, b) => a - b);
  const out = [];
  for (const v of sorted) {
    const last = out.at(-1);
    if (last && v - last.max <= tol) { last.max = v; last.sum += v; last.n++; } else out.push({ min: v, max: v, sum: v, n: 1 });
  }
  return out.map((c) => ({ v: c.sum / c.n, min: c.min, max: c.max }));
}

/**
 * WMF 한 장 → { rows, before, after } 또는 null(표로 볼 선·글자가 없음).
 * before·after: 표 밖 글자 줄(제목·비고 등)
 */
export function wmfTable(buf, { tol = 16 } = {}) {
  const rec = wmfRecords(buf);
  if (!rec || !rec.texts.length) return null;
  const V = [], H = [];
  for (const s of rec.lines) {
    if (Math.abs(s.x1 - s.x2) <= 2 && Math.abs(s.y1 - s.y2) > tol) V.push({ x: (s.x1 + s.x2) / 2, a: Math.min(s.y1, s.y2), b: Math.max(s.y1, s.y2) });
    else if (Math.abs(s.y1 - s.y2) <= 2 && Math.abs(s.x1 - s.x2) > tol) H.push({ y: (s.y1 + s.y2) / 2, a: Math.min(s.x1, s.x2), b: Math.max(s.x1, s.x2) });
  }
  if (V.length < 2 || H.length < 2) return null;
  const X = cluster(V.map((s) => s.x), tol), Y = cluster(H.map((s) => s.y), tol);
  const xi = (x) => X.findIndex((c) => x >= c.min - tol && x <= c.max + tol);
  const yi = (y) => Y.findIndex((c) => y >= c.min - tol && y <= c.max + tol);
  // 경계 i에 (from~to 사이 한 점 at을 덮는) 선이 있는가
  const vAt = new Map(), hAt = new Map();
  for (const s of V) { const i = xi(s.x); (vAt.get(i) ?? vAt.set(i, []).get(i)).push(s); }
  for (const s of H) { const i = yi(s.y); (hAt.get(i) ?? hAt.set(i, []).get(i)).push(s); }
  const covers = (list, at) => (list ?? []).some((s) => at >= s.a - tol && at <= s.b + tol);

  const cells = new Map(); // "r:c" → { r, c, span, items }
  const outside = [];
  for (const t of rec.texts) {
    let l = -1, r = -1, top = -1, bot = -1;
    for (let i = 0; i < X.length; i++) {
      if (!covers(vAt.get(i), t.py)) continue;
      if (X[i].v <= t.px) l = i; else if (r < 0) r = i;
    }
    for (let i = 0; i < Y.length; i++) {
      if (!covers(hAt.get(i), t.px)) continue;
      if (Y[i].v <= t.py) top = i; else if (bot < 0) bot = i;
    }
    if (l < 0 || r < 0 || top < 0 || bot < 0) { outside.push(t); continue; }
    const key = `${top}:${l}`;
    const cell = cells.get(key) ?? cells.set(key, { r: top, c: l, span: r - l, items: [] }).get(key);
    cell.items.push(t);
  }
  if (cells.size < 2) return null;

  const nCols = X.length - 1;
  checkCols(0, nCols);
  const budget = cellBudget();
  const grid = [];
  for (let r = 0; r < Y.length - 1; r++) {
    const mine = [...cells.values()].filter((c) => c.r === r);
    for (const sub of splitRow(mine, tol)) {
      budget(nCols);
      const row = Array.from({ length: nCols }, () => null);
      for (const { cell, paras } of sub) for (let k = 0; k < Math.max(1, cell.span); k++) if (cell.c + k < nCols) row[cell.c + k] = paras;
      grid.push(row);
    }
  }
  // 글자가 하나도 없는 행(세로 병합 칸의 아랫부분만 있는 줄 등)은 뺀다
  const rows = grid.filter((row) => row.some((c) => c?.length)).map((row) => row.map((c) => c ?? []));
  // 쓰이지 않은 열(모든 행이 비었거나 왼쪽 칸의 되풀이)도 뺀다 — 선이 조금 어긋나 생긴 가는 열
  const keep = Array.from({ length: nCols }, (_, j) => rows.some((r) => r[j].length && (j === 0 || r[j] !== r[j - 1])));
  const trimmed = rows.map((r) => r.filter((_, j) => keep[j]));
  if (trimmed.length < 2 || !trimmed[0].length) return null;
  const topY = Y[0].v;
  const lineText = (items) => cellLines(items, tol);
  return {
    rows: trimmed,
    before: lineText(outside.filter((t) => t.py < topY)),
    after: lineText(outside.filter((t) => t.py >= topY)),
  };
}

/**
 * 칸 선 없이 줄만 맞춰 쓴 행 나누기 — 정원표처럼 한 칸 안에 “3급 / 4급 / 5급”, 옆 칸에 “1 / 3 / 10”을 줄마다 맞춰 쓴 경우.
 * 여러 줄인 칸이 둘 이상일 때, 그 칸들 가운데 둘 이상에 글자가 같은 높이로 시작하는 줄을 새 행의 시작으로 본다.
 * 한 칸에만 있는 줄(긴 내역이 다음 줄로 넘어간 것)은 앞 행에 붙인다. 한 줄짜리 칸(“일반직”)은 첫 행에 둔다.
 * @returns [[{ cell, paras }]] 나눈 행마다 칸 목록
 */
function splitRow(cells, tol) {
  const half = tol / 2;
  const withLines = cells.map((cell) => ({ cell, lines: cluster(cell.items.map((t) => t.y), half).map((c) => ({ y: c.v, items: cell.items.filter((t) => t.y >= c.min - half && t.y <= c.max + half) })) }));
  const multi = withLines.filter((x) => x.lines.length > 1);
  const whole = () => [withLines.map(({ cell }) => ({ cell, paras: cellLines(cell.items, tol) }))];
  if (multi.length < 2) return whole();
  const ys = cluster(multi.flatMap((x) => x.lines.map((l) => l.y)), half);
  const starts = ys.filter((c) => multi.filter((x) => x.lines.some((l) => l.y >= c.min - half && l.y <= c.max + half)).length >= 2).map((c) => c.v);
  if (starts.length < 2) return whole();
  const subOf = (y) => { let k = 0; starts.forEach((s, i) => { if (y >= s - half) k = i; }); return k; };
  const out = starts.map(() => []);
  for (const { cell, lines } of withLines) {
    if (lines.length === 1) {
      const k = starts.findIndex((s) => Math.abs(s - lines[0].y) <= half);
      out[k < 0 ? 0 : k].push({ cell, paras: cellLines(cell.items, tol) });
      continue;
    }
    const parts = starts.map(() => []);
    for (const l of lines) parts[subOf(l.y)].push(...l.items);
    parts.forEach((items, k) => { if (items.length) out[k].push({ cell, paras: cellLines(items, tol) }); });
  }
  return out;
}

/** 한 칸의 글자 조각 → 줄(문단) 배열: 같은 높이는 왼쪽부터 이어 붙이고, 높이가 다르면 줄을 나눈다 */
function cellLines(items, tol) {
  const byY = cluster(items.map((t) => t.y), tol / 2);
  return byY.map((c) => items.filter((t) => t.y >= c.min - tol / 2 && t.y <= c.max + tol / 2).sort((a, b) => a.x - b.x).map((t) => t.text).join(' '))
    .map((s) => s.trim()).filter(Boolean);
}

/**
 * 여러 쪽으로 나뉜 그림 표를 하나로 — 다음 쪽 첫 행이 첫 쪽 머리 행과 같으면 뺀다.
 * 열 수가 다르면 다른 표로 둔다.
 */
export function mergeImageTables(tables) {
  const out = [];
  const sig = (row) => row.map((c) => c.join(' ').replace(/\s+/g, '')).join('|');
  for (const t of tables) {
    const prev = out.at(-1);
    if (prev && prev.rows[0].length === t.rows[0].length) {
      const rows = sig(t.rows[0]) === sig(prev.rows[0]) ? t.rows.slice(1) : t.rows;
      prev.rows.push(...rows);
      prev.after.push(...t.before, ...t.after);
    } else out.push({ rows: [...t.rows], before: [...t.before], after: [...t.after] });
  }
  return out;
}
