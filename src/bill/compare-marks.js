/**
 * 신·구조문대비표의 “바뀐 부분” 표시 범위 — 한글 파일의 밑줄과 HTML 보고서의 노란 칠이 같은 범위를 쓴다(24차 D4·D14·L7).
 *
 * 법제처·국회 대비표 관례: 현행·개정안 양쪽에서 바뀌는 글자에 밑줄. 신설 칸·<신 설>, 삭제 칸·<삭 제>는 칸 전체.
 * 조·항·호 머리(“제8조(사용료의 감면)”, “①”, “3.”)와 대시(현행과 같은 부분), (생 략)·(현행과 같음)은 표시하지 않는다.
 *
 * 행 데이터([현행 줄들], [개정안 줄들])는 그대로 두고(자체 대조가 같은 행을 읽는다), 만든 쪽이 아는 바뀌기 전·후 글을
 * 열거하지 않는 속성(row.marks)으로 붙여 두면 현행 쪽 바뀐 어절까지 찾는다.
 *
 * @returns { old: [줄마다 [{ s, u }]], new: [...] } — u: 바뀐 부분
 */
const DASH_RUN = /([-－‐‑–—―─]{3,})/;
// 머리 번호 — 범위(“1. ∼ 4.”, “① ∼ ⑬”, “가. ∼ 다.”)까지
const LEAD = /^(\s*)((?:제\d+조(?:의\d+)?(?:\((?:[^()]|\([^()]*\))*\))?\s*)?(?:[①-⑳㉑-㉟㊱-㊿](?:\s*[ㆍ·,∼～~]\s*[①-⑳㉑-㉟㊱-㊿])?\s*)?(?:\d+(?:의\d+)?\.(?!\d)(?:\s*[ㆍ·,∼～~]\s*\d+(?:의\d+)?\.(?!\d))?\s*|[가-하]\.(?:\s*[ㆍ·,∼～~]\s*[가-하]\.)?\s*)?)/;
const compact = (s) => String(s ?? '').replace(/\s+/g, '');
const isNew = (c) => c.length === 1 && compact(c[0]) === '<신설>';
const isDel = (c) => c.length === 1 && compact(splitLead(c[0])[1]) === '<삭제>';
const MARKER = /^\((?:생략|현행과같음|별지와같음)\)$|^\(현행.+(?:와|과)같음\)$/;

/** 어절 단위 LCS — b에서 a와 짝이 없는 어절 위치 */
function changedWords(a, b) {
  const A = a.split(/\s+/).filter(Boolean), Bt = b.split(/(\s+)/);
  const W = Bt.map((t, k) => [t, k]).filter(([t]) => t.trim());
  const n = A.length, m = W.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === W[j][0] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const changed = new Set();
  for (let i = 0, j = 0; j < m;) {
    if (i < n && A[i] === W[j][0]) { i++; j++; } else if (i < n && L[i + 1][j] >= L[i][j + 1]) i++; else changed.add(W[j++][1]);
  }
  return { tokens: Bt, changed };
}

/** 바뀐 어절 표시 — 바뀐 어절 사이 공백도 한 덩어리로 */
export function wordSegs(text, other) {
  const { tokens, changed } = changedWords(other, text);
  const segs = [];
  tokens.forEach((t, k) => {
    const u = changed.has(k) || (!t.trim() && changed.has(k - 1) && changed.has(k + 1));
    const last = segs.at(-1);
    if (last && last.u === u) last.s += t; else if (t) segs.push({ s: t, u });
  });
  return segs;
}

const plain = (s) => [{ s, u: false }];
/** 줄 → 머리(표시 안 함) + 본문 */
function splitLead(line) {
  const m = line.match(LEAD);
  return [m[0], line.slice(m[0].length)];
}
const withLead = (lead, segs) => (lead ? [{ s: lead, u: false }, ...segs] : segs);

/** 대시가 든 개정안 줄: 대시 밖의 글자가 바뀐 부분 (줄 끝의 마침표·쌍점만 남은 조각은 현행 문장의 끝이라 빼고) */
function dashSegs(line) {
  const [lead, body] = splitLead(line);
  const parts = body.split(DASH_RUN);
  const segs = parts.map((p, k) => ({ s: p, u: !DASH_RUN.test(p) && !!p.trim() && !(k === parts.length - 1 && k > 0 && /^[.:]\s*$/.test(p)) }));
  // 조각 앞뒤의 띄어쓰기는 표시에서 뺀다
  const out = [];
  for (const g of segs) {
    if (!g.s) continue;
    if (!g.u) { out.push(g); continue; }
    const m = g.s.match(/^(\s*)([\s\S]*?)(\s*)$/);
    if (m[1]) out.push({ s: m[1], u: false });
    out.push({ s: m[2], u: true });
    if (m[3]) out.push({ s: m[3], u: false });
  }
  return withLead(lead, out);
}

/** 칸 전체(머리 앞 들여쓰기만 빼고) */
const whole = (line) => { const m = line.match(/^(\s*)([\s\S]*)$/); return [...(m[1] ? [{ s: m[1], u: false }] : []), ...(m[2] ? [{ s: m[2], u: true }] : [])]; };

/** 조 제목이 바뀐 줄: 괄호 안 제목만 표시 */
function titleSegs(line, other) {
  const re = /^(\s*제\d+조(?:의\d+)?\()((?:[^()]|\([^()]*\))*)(\))/;
  const a = line.match(re), b = other?.match(re);
  if (!a || !b || compact(a[2]) === compact(b[2])) return null;
  return [{ s: a[1], u: false }, { s: a[2], u: true }, { s: a[3], u: false }];
}

export function compareMarks(oldLines, newLines, meta = null) {
  const O = oldLines ?? [], N = newLines ?? [];
  if (isNew(O)) return { old: O.map(whole), new: N.map(whole) };
  // 첫 항만 지우면(“제3조(위원회) ① <삭  제>”) 밑줄은 ①부터 — 조 번호와 제목은 그대로다
  const upTo1 = (l) => l?.match(/^\s*제\d+조(?:의\d+)?\((?:[^()]|\([^()]*\))*\)\s*(?=①)/)?.[0];
  const h1 = isDel(N) && upTo1(N[0]) && upTo1(O[0]);
  if (h1 && compact(h1) === compact(upTo1(N[0]))) return { old: O.map((l, i) => (i ? whole(l) : [{ s: h1, u: false }, { s: l.slice(h1.length), u: true }])), new: N.map((l) => { const [lead, body] = splitLead(l); return withLead(lead, whole(body)); }) };
  if (isDel(N)) return { old: O.map(whole), new: N.map((l) => { const [lead, body] = splitLead(l); return withLead(lead, whole(body)); }) };
  const anyDash = N.some((l) => DASH_RUN.test(l));
  // 조 제목 표시 (머리 줄)
  const head = (line, other, segsOf) => {
    const t = titleSegs(line, other);
    if (!t) return segsOf(line);
    const rest = line.slice(t.map((x) => x.s).join('').length);
    const tail = segsOf(rest);
    return [...t, ...tail];
  };
  const markerOnly = (l) => MARKER.test(compact(splitLead(l)[1]));
  // 별표 행처럼 만든 쪽이 칸마다 바뀐 칸을 아는 경우
  if (meta?.cells) return { old: O.map((l, i) => meta.cells.old[i] ?? plain(l)), new: N.map((l, i) => meta.cells.new[i] ?? plain(l)) };
  if (anyDash || meta?.oldBody != null) {
    const newSegs = N.map((l, i) => head(l, O[i], (x) => (markerOnly(x) || !x.trim() ? plain(x) : DASH_RUN.test(x) ? dashSegs(x) : (meta?.oldBody != null && i === 0 ? withLead(...((s) => [s[0], wordSegs(s[1], meta.oldBody)])(splitLead(x))) : plain(x)))));
    const oldSegs = O.map((l, i) => head(l, N[i], (x) => {
      if (markerOnly(x) || meta?.oldBody == null || i !== 0) return plain(x);
      const [lead, body] = splitLead(x);
      return withLead(lead, wordSegs(body, meta.newBody ?? ''));
    }));
    return { old: oldSegs, new: newSegs };
  }
  // 대시 없이 양쪽 글이 다 드러난 행(조 전체를 고쳐 씀 등): 칸 전체를 어절로 맞대어 서로 없는 어절
  const oText = O.map((l) => splitLead(l)[1]).join(' '), nText = N.map((l) => splitLead(l)[1]).join(' ');
  if (compact(oText) === compact(nText)) return { old: O.map((l, i) => head(l, N[i], plain)), new: N.map((l, i) => head(l, O[i], plain)) };
  const side = (lines, other) => lines.map((l, i) => {
    if (markerOnly(l)) return plain(l);
    const otherLine = other[i];
    return head(l, otherLine, (x) => { const [lead, body] = splitLead(x); return withLead(lead, wordSegs(body, other === O ? oText : nText)); });
  });
  return { old: side(O, N), new: side(N, O) };
}

/** 행에 바뀌기 전·후 글을 붙인다 (열거하지 않는 속성 — 자체 대조·JSON에는 나가지 않음) */
export function attachMarks(row, meta) {
  Object.defineProperty(row, 'marks', { value: meta, enumerable: false, configurable: true });
  return row;
}

/**
 * 별표 한 행의 대비 줄 (24차 D1·L24) — 표를 한 줄 글로 펴고 대시로 메우면 칸 경계가 사라지고 숫자가 줄 끝에서 쪼개진다.
 * 칸은 “ ｜ ”로 나누고, 바뀐 칸과 짧은 칸(란 이름·규모처럼 행을 알아보는 데 쓰는 칸)은 그대로, 바뀌지 않은 긴 칸은
 * 현행 “(생 략)” · 개정안 “(현행과 같음)”으로 줄인다. 바뀐 칸은 어절 단위로 표시한다.
 * @returns { old, new, marks } — marks는 compareMarks가 쓰는 칸별 표시
 */
export const ANNEX_SEP = ' ｜ ';
export function annexRowLines(oldCells, newCells, short = 12) {
  const n = Math.max(oldCells.length, newCells.length);
  const o = [], w = [], oSeg = [], nSeg = [];
  const sep = () => { if (o.length) { oSeg.push({ s: ANNEX_SEP, u: false }); nSeg.push({ s: ANNEX_SEP, u: false }); } };
  for (let j = 0; j < n; j++) {
    const a = String(oldCells[j] ?? '').trim(), b = String(newCells[j] ?? '').trim();
    if (!a && !b) continue;
    sep();
    if (a !== b) {
      o.push(a); w.push(b);
      oSeg.push(...(a ? wordSegs(a, b) : []));
      nSeg.push(...(b ? wordSegs(b, a) : []));
    } else if (j === 0 || a.length <= short) {
      o.push(a); w.push(b); oSeg.push({ s: a, u: false }); nSeg.push({ s: b, u: false });
    } else {
      o.push('(생  략)'); w.push('(현행과 같음)'); oSeg.push({ s: '(생  략)', u: false }); nSeg.push({ s: '(현행과 같음)', u: false });
    }
  }
  return { old: o.join(ANNEX_SEP), new: w.join(ANNEX_SEP), oSeg, nSeg };
}
