/**
 * HWPX → 블록 목록.
 *   { type: 'para', text }                 본문 문단
 *   { type: 'table', rows: [[cell]] }      표. cell = 문단 문자열 배열
 * 대비표는 셀 안의 문단 경계(조·항·호가 줄마다 나뉨)가 곧 구조라서, 셀을 한 줄로 합치지 않고 문단 배열로 둔다.
 * 머리말·꼬리말·각주는 쪽번호(- 1 -) 같은 잡음이라 버린다.
 */
import { readZipEntries } from './zip.js';
import { checkCols, cellBudget } from './limits.js';

// 숨은 설명과 메모(fieldBegin type="MEMO")도 인쇄되지 않는 글이라 본문에 넣지 않는다 — 검토 메모가 조문처럼 읽히던 것(2026. 12. 22.)
const SKIP = new Set(['hp:header', 'hp:footer', 'hp:footNote', 'hp:endNote', 'hp:hiddenComment']);
const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
// 범위 밖 숫자(&#99999999;)는 RangeError 대신 글자 그대로 둔다
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e] ?? m;
  const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1);
  return n <= 0x10ffff ? String.fromCodePoint(n) : m;
});

export function hwpxBlocks(buf) {
  const zip = readZipEntries(buf);
  const names = [...zip.keys()].filter((n) => /^Contents\/section\d+\.xml$/.test(n))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!names.length) throw new Error('HWPX 본문 섹션이 없습니다.');
  const blocks = [];
  const count = cellBudget(); // 문서 전체에서 펼친 표 칸 수
  for (const n of names) sectionBlocks(zip.get(n)().toString('utf8'), blocks, count);
  return blocks;
}

/** 닫힌 셀을 열 주소 자리로 옮기고, 가로로 병합된 칸은 같은 내용으로 채운다 (문서 제목 행이 현행·개정안 두 칸에 걸친 경우 등) */
function placeCell(t) {
  const row = t.rows.at(-1);
  if (!row || !Number.isInteger(t.addr) || row.at(-1) !== t.cell) return;
  row.pop();
  Object.defineProperty(t.cell, 'span', { value: { cs: Math.max(1, t.span), rs: t.rs ?? 1, w: t.w ?? 0 } }); // 합친 칸 짜임(열거하지 않음)
  checkCols(t.addr, Math.max(1, t.span)); // colAddr·colSpan 값 하나로 수억 칸 배열을 만들지 않게
  for (let k = 0; k < Math.max(1, t.span); k++) row[t.addr + k] = t.cell;
}

function sectionBlocks(given, blocks, count = cellBudget()) {
  // 주석은 빼고 CDATA는 보통 글로
  const xml = given.includes('<!') ? given.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')) : given;
  // 변경 추적으로 지운 글(deleteBegin … deleteEnd)은 읽지 않는다 — 짝이 맞을 때만(한쪽이 없으면 뒤의 글이 모두 사라진다)
  const tracked = (xml.match(/<hp:deleteBegin\b/g) ?? []).length, pairedDel = tracked > 0 && tracked === (xml.match(/<hp:deleteEnd\b/g) ?? []).length;
  let del = 0;
  const paras = [];   // 열린 문단의 텍스트 버퍼 (표 안 문단이 바깥 문단 위에 쌓인다)
  const tables = [];  // 열린 표 { rows, cell }
  let skip = 0, inT = 0, memo = 0;

  const closePara = () => {
    const text = paras.pop().replace(/[ \t ]+\n/g, '\n').trimEnd();
    const t = tables.at(-1);
    if (t) {
      if (!text.trim()) return;
      if (t.cell) t.cell.push(text);
      // 칸이 열리지 않은 표 안 문단은 표 제목(캡션)이다 — “(단위: 천원)”이 사라지지 않게 표 앞에 둔다
      else if (tables.length === 1) blocks.push({ type: 'para', text: text.trim() });
      else tables.at(-2).cell?.push(text.trim());
    }
    else if (text.trim()) blocks.push({ type: 'para', text });
  };

  for (const m of xml.matchAll(/<(\/?)([\w:]+)[^>]*?(\/?)>|([^<]+)/g)) {
    const [, close, tag, self, text] = m;
    if (pairedDel && !close && tag === 'hp:deleteBegin') { del++; continue; }
    if (pairedDel && !close && tag === 'hp:deleteEnd') { del = Math.max(0, del - 1); continue; }
    if (text !== undefined) { if (inT && !skip && !del && paras.length) paras[paras.length - 1] += decode(text); continue; }
    if (SKIP.has(tag)) { if (!self) skip += close ? -1 : 1; continue; }
    if (tag === 'hp:fieldBegin' && !self && (memo || /\btype="MEMO"/.test(m[0]))) { memo += close ? -1 : 1; skip += close ? -1 : 1; continue; }
    if (skip) continue;
    if (tag === 'hp:t' || tag === 'hp:script' || tag === 'hp:mainText') { // hp:script = 수식 글(“사용료 산정식: ”만 남고 식이 빠지지 않게)
      if (!self) inT += close ? -1 : 1; continue; }
    if (!paras.length && tag !== 'hp:p') continue;
    switch (tag) {
      case 'hp:p':
        if (self) break;
        if (close) closePara(); else paras.push('');
        break;
      case 'hp:lineBreak': paras[paras.length - 1] += '\n'; break;
      case 'hp:tab': paras[paras.length - 1] += '\t'; break;
      case 'hp:fwSpace': case 'hp:nbSpace': paras[paras.length - 1] += ' '; break;
      case 'hp:tbl':
        if (!close) {
          // 표를 품은 바깥 문단에 이미 글자가 있으면 표보다 먼저 내보낸다
          if (!tables.length && paras.length === 1 && paras[0].trim()) { blocks.push({ type: 'para', text: paras[0].trim() }); paras[0] = ''; }
          // 표 안의 표도 앞의 글을 바깥 칸에 먼저 — 순서가 뒤집히고 앞뒤 글이 한 줄로 붙지 않게
          else if (tables.at(-1)?.cell && paras.at(-1)?.trim()) { tables.at(-1).cell.push(paras.at(-1).trimEnd()); paras[paras.length - 1] = ''; }
          tables.push({ rows: [], cell: null });
        } else {
          const t = tables.pop();
          count(t.rows.reduce((n, r) => n + r.length, 0));
          t.rows = t.rows.map((r) => Array.from(r, (c) => c ?? []));
          const outer = tables.at(-1);
          // 표 안의 표는 바깥 셀에 행 단위 줄로 펼친다
          if (outer?.cell) for (const r of t.rows) outer.cell.push(r.map((c) => c.join(' ')).join(' | '));
          else if (!outer) blocks.push({ type: 'table', rows: t.rows });
        }
        break;
      case 'hp:tr': if (!close && tables.length) tables.at(-1).rows.push([]); break;
      case 'hp:tc':
        if (!tables.length) break;
        if (!close) { const t = tables.at(-1); t.cell = []; t.addr = null; t.span = 1; t.rs = 1; t.w = 0; t.rows.at(-1)?.push(t.cell); }
        else { placeCell(tables.at(-1)); tables.at(-1).cell = null; }
        break;
      // 칸 주소·병합: 셀 내용 뒤에 온다. 위 행에서 세로로 병합된 칸은 이 행에 없으므로 열 주소로 자리를 잡는다
      case 'hp:cellAddr': if (tables.at(-1)?.cell) tables.at(-1).addr = +(m[0].match(/colAddr="(\d+)"/)?.[1] ?? NaN); break;
      case 'hp:cellSpan': if (tables.at(-1)?.cell) { const t = tables.at(-1); t.span = +(m[0].match(/colSpan="(\d+)"/)?.[1] ?? 1); t.rs = Math.max(1, +(m[0].match(/rowSpan="(\d+)"/)?.[1] ?? 1)); } break;
      // 합친 칸 짜임 — 별표를 새로 그릴 때 원래 표 그대로 (열거하지 않음, 2026. 12. 15.)
      case 'hp:cellSz': if (tables.at(-1)?.cell) tables.at(-1).w = +(m[0].match(/width="(\d+)"/)?.[1] ?? 0); break;
    }
  }
}

/**
 * 본문 바깥(표 밖)에 붙인 그림 가운데 WMF를 본문 순서대로 — 그림으로 붙인 별표 표를 되살리려고(wmf.js)
 * @returns [Buffer]
 */
export function hwpxWmfImages(buf) {
  const zip = readZipEntries(buf);
  const names = [...zip.keys()].filter((n) => /^Contents\/section\d+\.xml$/.test(n))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const out = [];
  for (const n of names) {
    for (const m of zip.get(n)().toString('utf8').matchAll(/<hc:img\b[^>]*\bbinaryItemIDRef="([^"]+)"/g)) {
      const file = [...zip.keys()].find((k) => k.startsWith(`BinData/${m[1]}.`));
      if (file && /\.wmf$/i.test(file)) out.push(zip.get(file)());
    }
  }
  return out;
}
