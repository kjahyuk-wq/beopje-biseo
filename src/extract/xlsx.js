/**
 * 엑셀(xlsx) 첫 시트를 행 배열로 — 외부 라이브러리 없이 (zip + sharedStrings + sheet1.xml)
 * 빈 칸은 건너뛰어 저장되므로 칸 주소(A1, C1…)로 자리를 맞춘다.
 * 올린 파일의 칸 주소·병합 범위 숫자 하나로 멈추지 않게 열 수·칸 수 합계·병합 채우기에 상한을 둔다(limits.js).
 */
import { readZipEntries } from './zip.js';
import { checkCols, cellBudget, MAX_COLS } from './limits.js';

// 범위 밖 숫자(&#99999999;)는 RangeError 대신 글자 그대로 둔다. 16진(&#x..;)도 푼다
const cp = (m, n) => (n <= 0x10ffff ? String.fromCodePoint(n) : m);
const unxml = (s) => String(s ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (m, n) => cp(m, +n)).replace(/&#x([0-9a-f]+);/gi, (m, h) => cp(m, parseInt(h, 16))).replace(/&amp;/g, '&');
// 칸 주소 글자(A~XFD, 엑셀은 최대 3글자) → 열 번호(0부터). 더 길면 정상 엑셀이 아니다
const colIndex = (letters) => {
  if (letters.length > 3) checkCols(Infinity);
  return [...letters].reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0) - 1;
};

/** 시트 이름들 — 통합 문서 차례대로 */
export const xlsxSheetNames = (buf) => [...(readZipEntries(buf).get('xl/workbook.xml')?.().toString('utf8') ?? '').matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)].map((m) => unxml(m[1]).trim());

/** @returns [[칸 글자…], …] (첫 시트, name을 주면 그 이름의 시트 — 없으면 null) */
export function readXlsxRows(buf, { name = null } = {}) {
  const got = readSheet(buf, { name });
  if (!got) return null;
  const { sheet, rows, rowAt, count } = got;
  fillMergedDown(sheet, rows, rowAt, count);
  return rows;
}

/** 셀 서식 번호(s) → 'percent' | 'date' | null */
function styleKinds(xml) {
  const custom = new Map([...xml.matchAll(/<numFmt\b[^>]*>/g)].map(([t]) => [+(t.match(/numFmtId="(\d+)"/)?.[1] ?? -1), unxml(t.match(/formatCode="([^"]*)"/)?.[1])]));
  const xfs = xml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1] ?? '';
  return [...xfs.matchAll(/<xf\b[^>]*>/g)].map(([t]) => {
    const id = +(t.match(/numFmtId="(\d+)"/)?.[1] ?? 0);
    const code = (custom.get(id) ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    if (id === 9 || id === 10 || code.includes('%')) return 'percent';
    return (id >= 14 && id <= 17) || id === 22
      // 한국어 엑셀의 기본 날짜 서식(27~31, 34~36, 50~58 — 31은 “yyyy년 m월 d일”)과 해 없는 “m월 d일”(2026. 12. 23.)
      || (!code && (id >= 27 && id <= 36 && id !== 32 && id !== 33 || id >= 50 && id <= 58))
      || /y/i.test(code) && /[md]/i.test(code) || /m/i.test(code) && /d/i.test(code) ? 'date' : null;
  });
}

/** 첫 시트를 병합 채우기 없이 — 시트 XML·행·시트 행 번호 자리 */
function readSheet(buf, { dates = false, name = null } = {}) {
  const zip = readZipEntries(buf);
  const get = (name) => zip.get(name)?.().toString('utf8') ?? '';
  // 첫 시트 파일: workbook의 첫 sheet → rels에서 대상 파일
  const wb = get('xl/workbook.xml');
  const tags = [...wb.matchAll(/<sheet\b[^>]*>/g)].map(([t]) => t);
  const named = name == null ? null : tags.find((t) => unxml(t.match(/\bname="([^"]*)"/)?.[1]).trim() === name);
  if (name != null && !named) return null;
  const rid = (named ?? wb).match(named ? /r:id="([^"]+)"/ : /<sheet\b[^>]*r:id="([^"]+)"/)?.[1];
  const rels = get('xl/_rels/workbook.xml.rels');
  const target = rid && rels.match(new RegExp(`<Relationship\\b[^>]*Id="${rid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*Target="([^"]+)"`))?.[1];
  const sheetName = target ? 'xl/' + target.replace(/^\/?xl\//, '') : 'xl/worksheets/sheet1.xml';
  const shared = [...get('xl/sharedStrings.xml').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)]
    .map((m) => [...(m[1] ?? '').matchAll(/<t(?:\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((x) => unxml(x[1])).join(''));
  const sheet = get(sheetName);
  const count = cellBudget();
  const kinds = styleKinds(get('xl/styles.xml'));
  const rows = [];
  const rowAt = new Map(); // 시트 행 번호(1부터) → rows 안 자리
  for (const r of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    if (r[2] === undefined) continue; // 높이만 준 빈 줄 <row …/> — 다음 행을 삼켜 행 번호가 밀리지 않게
    const row = [];
    for (const c of r[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = c[1].match(/\br="([A-Z]+)\d+"/)?.[1];
      const type = c[1].match(/\bt="(\w+)"/)?.[1];
      const body = c[2] ?? '';
      let v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      if (type === 's') v = shared[+v];
      else if (type === 'inlineStr') v = [...body.matchAll(/<t(?:\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/t>)/g)].map((x) => unxml(x[1])).join('');
      else {
        v = unxml(v ?? '');
        // 화면에 “50%”인 칸은 0.5로 저장된다 — 서식을 보고 보이는 대로. 날짜는 글로 펼 때만(목록은 excelDate가 따로 읽는다)
        const kind = v !== '' && !type && Number.isFinite(+v) ? kinds[+(c[1].match(/\bs="(\d+)"/)?.[1] ?? -1)] : null;
        if (kind === 'percent') v = `${+(+v * 100).toFixed(4)}%`;
        // 4.35를 4.3499999999999996으로 저장한다 — 엑셀이 보이는 대로 15자리에서 다듬는다
        else if (kind !== 'date' && (!type || type === 'n') && /[.e]/i.test(v) && Number.isFinite(+v)) v = String(+(+v).toPrecision(15));
        else if (kind === 'date' && dates && +v >= 1) v = excelDate(String(+v)).replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1. $2. $3.');
      }
      const at = ref ? colIndex(ref) : row.length;
      const text = String(v ?? '').trim();
      // 서식만 입힌 먼 빈 칸(XFD1 등)은 건너뛰고, 글이 든 칸이 상한 밖이면 거절
      if (at >= MAX_COLS && !text) continue;
      checkCols(at);
      row[at] = text;
    }
    const n = +(r[1].match(/\br="(\d+)"/)?.[1] ?? 0);
    if (n && !rowAt.has(n)) rowAt.set(n, rows.length);
    count(row.length);
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return { sheet, rows, rowAt, count };
}

/** 엑셀 파일인지 (zip 안에 xl/workbook.xml) */
export const isXlsx = (buf) => { try { return readZipEntries(buf).has('xl/workbook.xml'); } catch { return false; } };

/**
 * 엑셀 첫 시트 → 블록 목록 (hwpx.js와 같은 꼴) — 법제처 별표 가운데 첨부 자체가 엑셀인 것이 있다
 * (대전광역시 행정기구 및 정원 조례 시행규칙 [별표 2] 정원표 실측).
 * 표 위·아래에 한 칸만 든 행(“[별표2]”, 제목, “(단위 : 명)”, 비고)은 문단으로, 그 사이를 표 하나로 본다.
 * 칸 = 문단 배열(칸 안 줄바꿈으로 나눈다). 가로로 합친 칸은 같은 배열을 열마다 되풀이하고,
 * 세로로 합친 칸은 아래 행에서 빈 배열 — 엑셀이 값을 맨 위 칸에만 두므로 아래는 그대로 비어 있다.
 * 모두 빈 행·열(서식만 입힌 A열 등)은 뺀다.
 */
export function xlsxBlocks(buf) {
  const { sheet, rows, rowAt } = readSheet(buf, { dates: true });
  const paras = (v) => String(v ?? '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  const grid = rows.map((r) => r.map(paras));
  for (const m of sheet.matchAll(/<mergeCell\b[^>]*\bref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/g)) {
    const c1 = colIndex(m[1]), c2 = colIndex(m[3]);
    const r = rowAt.get(+m[2]);
    if (r === undefined || c2 <= c1) continue;
    checkCols(c2);
    const cell = grid[r][c1] ?? [];
    for (let c = c1; c <= c2; c++) grid[r][c] = cell;
  }
  const filled = grid.filter((r) => r.some((c) => c?.length));
  // 서로 다른 칸이 하나뿐인 행(제목처럼 가로로 합친 행 포함)은 표 밖 문단
  const single = (r) => new Set(r.filter((c) => c?.length)).size <= 1;
  let a = 0, b = filled.length;
  while (a < b && single(filled[a])) a++;
  while (b > a && single(filled[b - 1])) b--;
  // 빈 열은 표 행만 보고 뺀다 — 제목 행이 A열부터 합쳐 있어도 표의 빈 A열은 빠지게
  const body = filled.slice(a, b);
  const width = Math.max(0, ...body.map((r) => r.length));
  const used = Array.from({ length: width }, (_, c) => body.some((r) => r[c]?.length));
  const text = (r) => r.find((c) => c?.length).join(' ');
  return [
    ...filled.slice(0, a).map((r) => ({ type: 'para', text: text(r) })),
    ...(b > a ? [{ type: 'table', rows: body.map((r) => Array.from({ length: width }, (_, c) => r[c] ?? []).filter((_, c) => used[c])) }] : []),
    ...filled.slice(b).map((r) => ({ type: 'para', text: text(r) })),
  ];
}

/**
 * 세로로 병합한 칸(같은 법령의 여러 위임을 묶어 법령명·마련주체 등을 병합) — 엑셀은 값을 맨 위 칸에만 저장하므로
 * 그 값을 아래 행의 같은 열에 채운다. 가로 병합(제목 행 등)은 옆 칸으로 펴지 않는다(맨 왼쪽 열만 아래로).
 * 채운 칸은 그 행의 mergedCols(열 번호 Set, 열거되지 않는 속성)에 적어 둔다 — 새 내용이 없는 행(한 항목이 두 행)을 가리는 데 쓴다.
 * 병합 범위의 아래 끝은 시트에 실제로 있는 마지막 행까지로 자른다(A1:A2000000000 같은 값 하나로 멈추지 않게).
 */
function fillMergedDown(sheet, rows, rowAt, count) {
  let lastRow = 0;
  for (const n of rowAt.keys()) if (n > lastRow) lastRow = n;
  for (const m of sheet.matchAll(/<mergeCell\b[^>]*\bref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/g)) {
    const col = colIndex(m[1]);
    const top = +m[2], bottom = Math.min(+m[4], lastRow);
    if (bottom <= top || !rowAt.has(top)) continue;
    const v = rows[rowAt.get(top)][col] ?? '';
    if (!v) continue;
    count(bottom - top); // 병합마다 훑는 행 수도 칸 수 예산에서 뺀다 (겹친 병합 수만 개로 멈추지 않게)
    for (let n = top + 1; n <= bottom; n++) {
      if (!rowAt.has(n)) continue; // 시트에 없는 행(값이 하나도 없는 행)은 만들지 않는다
      const row = rows[rowAt.get(n)];
      if (row[col]) continue;
      while (row.length < col) row.push('');
      row[col] = v;
      if (!row.mergedCols) Object.defineProperty(row, 'mergedCols', { value: new Set() });
      row.mergedCols.add(col);
    }
  }
}

/** 엑셀 날짜 일련번호(46287) → '2026-09-22'. 이미 날짜 글자면 그대로 */
export function excelDate(v) {
  if (/^\d{5}(\.\d+)?$/.test(String(v))) return new Date(Date.UTC(1899, 11, 30) + Math.floor(+v) * 86400000).toISOString().slice(0, 10);
  const m = String(v).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : String(v ?? '');
}
