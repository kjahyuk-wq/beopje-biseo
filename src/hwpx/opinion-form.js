/**
 * 검토의견 서식(HWPX) 채우기.
 *
 * 부처마다 서식 모양이 다르지만 공통점이 있다.
 *   - 의견 표: 머리행에 '개정안(제정안)'과 '사유(검토의견)'가 있고 그 아래가 빈 행(여럿이거나 “(예시) …” 글이 든 행도 됨)
 *       [개정안 | 수정안 | 사유] · [개정안 | 부처 검토의견 | 사유] · [개정(안) | 검토(안) | 검토의견] · [연번 | 개정안 | 수정안 | 사유]
 *   - 담당자 줄: ㅇㅇㅇ·○○·000 자리표시가 든 문단 또는 작은 표
 *   - 제목 자리표시: “OO법률(안)”, “000”, 「법률명」 제·개정안
 * 머리행 글자로 열의 역할을 가려 빈 행을 의견 수만큼 복제해 채운다. 나머지 XML은 건드리지 않는다.
 */
import { readHwpx, writeHwpx, xmlEsc as esc } from './package.js';

const SECTION = 'Contents/section0.xml';
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const textOf = (xml) => [...xml.matchAll(/<hp:t>([\s\S]*?)<\/hp:t>/g)].map((m) => unesc(m[1].replace(/<[^>]+>/g, ''))).join('');
const PLACEHOLDER = /[ㅇ○◯]{2,}|0{3,}|OO/;

/** 문서 안의 표 [{ start, end, depth }] (중첩 포함) */
function tables(xml) {
  const out = [], stack = [];
  for (const m of xml.matchAll(/<hp:tbl\b[^>]*>|<\/hp:tbl>/g)) {
    if (m[0] === '</hp:tbl>') { const s = stack.pop(); out.push({ start: s, end: m.index + m[0].length, depth: stack.length }); }
    else stack.push(m.index);
  }
  return out.sort((a, b) => a.start - b.start);
}

const rowsOf = (tbl) => [...tbl.matchAll(/<hp:tr>[\s\S]*?<\/hp:tr>/g)].map((m) => ({ xml: m[0], index: m.index }));
const cellsOf = (tr) => [...tr.matchAll(/<hp:tc\b[\s\S]*?<\/hp:tc>/g)].map((m) => {
  const addr = m[0].match(/<hp:cellAddr colAddr="(\d+)" rowAddr="(\d+)"/);
  const span = m[0].match(/<hp:cellSpan colSpan="(\d+)"(?: rowSpan="(\d+)")?/);
  return { xml: m[0], col: +addr[1], row: +addr[2], colSpan: +(span?.[1] ?? 1), rowSpan: +(span?.[2] ?? 1), text: textOf(m[0]).trim() };
});
const charPrOf = (tc) => tc.match(/<hp:run charPrIDRef="(\d+)"/)?.[1];

// 빈 칸으로 보는 글: 비었거나 연번 숫자만(“1”, “2.”) 미리 적힌 칸
// 글머리표 한 글자만 든 칸(“ㅇ”, “○”, “-”)도 빈 칸 — 부처 서식이 사유 칸에 글머리만 찍어 두기도 한다(폐기물관리법 의견조회 서식, 2026. 11. 22.)
const BULLET_ONLY = /^\s*[ㅇ○◦●•·∙\-–—□■▪※]\s*$/;
const blankCell = (c) => !c.text || /^\d+\.?$/.test(c.text) || BULLET_ONLY.test(c.text);
// 머리 아래 열 번호 행(“1 | 2 | 3”) — 칸마다 숫자가 든 행은 빈 행이 아니라 머리의 일부다
const isColNumRow = (cells) => cells.length >= 2 && cells.every((c) => /^\d+\.?$/.test(c.text));
// 견본 행에 적힌 예시 글: “(예시) 제3조”, “예) …”, “<예시>”
const EXAMPLE = /^[\s(<\[〈【※]*예\s*시(?:[)\]>〉】:\s]|$)|^\s*예\)/;
const isFillRow = (cells) => cells.length >= 2 && !isColNumRow(cells) && (cells.every(blankCell) || cells.some((c) => EXAMPLE.test(c.text)));
// 순번 열 — 수정안이 들어가지 않게 하고 의견 번호를 넣는다
const SEQ = /^(?:연번|번호|순번|일련번호|No\.?)$/i;
// 의견과 상관없는 열(순번·구분·현행 등) — 수정안 열 머리가 없을 때 남은 열에서 뺀다
const OTHER = /^(?:연번|번호|순번|일련번호|No\.?|구분|현행|현행조문|비고)$/i;
// 부처 쪽 열(조문·현행·개정사유 등) — 우리 의견(수정안·사유)을 넣지 않는다. 우리 쪽은 검토의견·의견·수정 머리 열
const DEPT = /^(?:조문|조항|조문번호|현행.*|(?:개정|제정|제안|제\(개\)정)(?:사유|이유)|주요내용|구분)$/;
// 의견 표 머리처럼 보이는 행(개정안·제정안 칸과 사유·의견 칸이 함께 있음) — 받지 않을 때 이유를 남길 표인지 가린다
// 머리 글자 사이 띄어쓰기(“개 정 안”, “검 토 의 견”)는 빼고 본다
const opinionHead = (cs) => cs?.some((c) => /개정|제정/.test(c.text.replace(/\s+/g, ''))) && cs.some((c) => /사유|의견/.test(c.text.replace(/\s+/g, '')));

/**
 * 의견 표 찾기 + 열 역할 판별
 * @param why 넘기면 의견 표 꼴이지만 받지 않은 표의 이유를 담는다(세로 병합 등)
 */
export function findOpinionTable(xml, why = null) {
  let n = 0;
  for (const t of tables(xml)) {
    n++;
    const tbl = xml.slice(t.start, t.end);
    if (/<hp:tbl\b/.test(tbl.slice(1))) continue; // 표 안에 표가 있는 것은 제외
    const all = rowsOf(tbl);
    if (all.length < 2) continue;
    // 머리행 아래 첫 빈 행(또는 예시 글이 든 행)이 견본 — 그 아래 행도 모두 빈 행·예시 행이어야 한다(채울 때 지운다)
    const cells = all.map((r) => cellsOf(r.xml));
    // 표 맨 위의 빈 칸 행(간격용)은 머리가 아니다 — 글이 든 첫 행부터 머리로 보고, 그 아래 첫 빈 행을 견본으로
    const h0 = cells.findIndex((cs) => !isFillRow(cs));
    const ti = h0 < 0 ? -1 : cells.findIndex((cs, i) => i > h0 && isFillRow(cs));
    const looksOpinion = cells.some(opinionHead);
    if (ti < 1) {
      // 머리는 의견 표 꼴인데 그 아래 빈 행이 없는 표 — 이유만 남긴다
      if (looksOpinion) why?.push(`표 ${n}: 머리행 아래에 채울 빈 행(또는 “(예시)” 행)이 없음`);
      continue;
    }
    const head = new Map(); // 열 → 가장 아래쪽 머리칸 글자
    for (const cs of cells.slice(h0, ti)) if (!isColNumRow(cs)) for (const c of cs) if (c.colSpan === 1) head.set(c.col, c.text.replace(/\s+/g, ''));
    const cols = [...head.keys()].sort((a, b) => a - b);
    const provision = cols.find((c) => /개정|제정|제\(개\)정/.test(head.get(c)) && !/사유|이유/.test(head.get(c)));
    // 사유 열: 우리 쪽 사유 열(“사유”·“수정사유”) → 검토의견 열 → 그것도 없으면 개정사유·제안사유 열을 우리 사유 칸으로 쓴다
    // (검토의견 열이 따로 있을 때만 개정사유 열은 부처 쪽)
    const reason = cols.find((c) => /사유/.test(head.get(c)) && !DEPT.test(head.get(c))) ?? [...cols].reverse().find((c) => /검토의견/.test(head.get(c)))
      ?? cols.find((c) => c !== provision && /사유|이유/.test(head.get(c)))
      // 머리에 “의견”만 적힌 열([번호 | 개정(제정)안 | 의견])도 우리 의견을 적는 칸
      ?? cols.find((c) => c !== provision && /^의견$/.test(head.get(c)));
    const rest = cols.filter((c) => c !== provision && c !== reason);
    // 수정안 열: 머리에 “수정·의견·검토”가 든 열, 없으면 순번·구분·현행·조문 등이 아닌 남은 첫 열 — 그것도 없으면 사유 칸에 함께 적는다
    const revision = rest.find((c) => /수정|의견|검토/.test(head.get(c))) ?? rest.find((c) => !OTHER.test(head.get(c)) && !DEPT.test(head.get(c)));
    const seq = rest.find((c) => c !== revision && SEQ.test(head.get(c)));
    if (provision == null || reason == null) {
      if (provision != null || reason != null || looksOpinion) why?.push(`표 ${n}: 머리에 ${provision == null ? '개정안(제정안)' : '사유·검토의견'} 열을 찾지 못함`);
      continue;
    }
    const notFill = cells.slice(ti).find((cs) => !isFillRow(cs));
    if (notFill) {
      // 받지 않는 실제 이유 — 글이 든 행(합계·안내 등)인지, 글 없이 칸을 하나로 합친 행인지, 열 번호 행인지
      const what = notFill.some((c) => c.text) ? (isColNumRow(notFill) ? '칸마다 숫자만 든 행' : '글이 든 행(합계·안내 등)')
        : notFill.length < 2 ? '칸을 하나로 합친 빈 행' : '빈 행으로 볼 수 없는 행';
      why?.push(`표 ${n}: 빈 행 아래에 ${what}이 있어 행을 늘릴 수 없음`);
      continue;
    }
    // 견본 행(첫 빈 행)에 세로 병합 칸이 있거나 머리 칸 세로 병합이 빈 행까지 걸친 서식은 행을 복제하면 칸이 겹치거나 표 밖으로 나간다
    // — 서식으로 받지 않는다(가로 병합은 괜찮음). 견본 아래 남는 빈 행은 통째로 지우므로 그 안의 세로 병합도 함께 없어진다
    if (cells[ti].some((c) => c.rowSpan > 1)) { why?.push(`표 ${n}: 빈 행에 세로로 병합한 칸이 있어 행을 늘릴 수 없음`); continue; }
    if (cells.slice(0, ti).some((cs, i) => cs.some((c) => i + c.rowSpan > ti))) { why?.push(`표 ${n}: 머리 칸의 세로 병합이 빈 행까지 걸쳐 있어 행을 늘릴 수 없음`); continue; }
    // 빈 행 칸이 가로로 병합돼 여러 열을 덮으면 그 칸에 덮인 열의 글을 함께 넣는다(fillTable) —
    // 개정안 칸이 사유 칸과 합쳐져 있으면 부처 안과 우리 의견을 한 칸에 섞게 되므로 서식으로 받지 않는다.
    // 개정안 칸이 수정안 칸만 덮으면(사유 칸은 따로) 사유 칸에 “수정안: … / 사유: …”를 함께 적는다(서식 구조는 그대로)
    const coverOf = (col) => cells[ti].find((c) => c.col <= col && col < c.col + c.colSpan);
    const pc = coverOf(provision);
    if (pc && coverOf(reason) === pc) { why?.push(`표 ${n}: 빈 행에서 개정안 칸이 사유 칸과 가로로 병합돼 있어 나눠 적을 수 없음`); continue; }
    const merged = revision != null && !!pc && coverOf(revision) === pc;
    const roles = merged ? { provision, revision: undefined, reason, revisionMerged: true, ...(seq == null ? {} : { seq }) }
      : seq == null ? { provision, revision, reason } : { provision, revision, reason, seq };
    return { ...t, tbl, rows: all.slice(0, ti + 1), extra: all.slice(ti + 1), roles, headers: Object.fromEntries(head) };
  }
  return null;
}

/** 셀 안 문단을 lines로 갈아 끼운다 (첫 문단의 문단·글자 모양을 따른다 — cp를 주면 그 글자 모양으로) */
function setCellText(tc, lines, cpOver = null) {
  return tc.replace(/(<hp:subList\b[^>]*>)([\s\S]*?)(<\/hp:subList>)/, (_, open, inner, close) => {
    const pOpen = inner.match(/<hp:p\b[^>]*>/)[0];
    const cp = cpOver ?? inner.match(/<hp:run charPrIDRef="(\d+)"/)?.[1] ?? '0';
    // “(근거: …)” 줄은 앞 문단에 줄바꿈으로 잇는다 — 따로 문단이면 첫 줄 자리(내어쓰기 앞)에서 시작해 본문 둘째 줄보다 왼쪽에 나왔다(24차 D45)
    const merged = [];
    for (const l of lines.length ? lines : ['']) {
      if (/^\s*\(근거[:：]/.test(l) && merged.length && merged.at(-1)) merged[merged.length - 1] += `\n${l.trim()}`;
      else merged.push(l);
    }
    const ps = merged.map((l) => l
      ? `${pOpen}<hp:run charPrIDRef="${cp}"><hp:t>${l.split('\n').map(esc).join('<hp:lineBreak/>')}</hp:t></hp:run></hp:p>`
      : `${pOpen}<hp:run charPrIDRef="${cp}"/></hp:p>`);
    return open + ps.join('') + close;
  });
}

/**
 * 예시 칸 글자 모양(id) 대신 쓸 “보통” 글자 모양 — 서식 header.xml의 charPr 중에서 고르기만 한다(새로 더하지 않음).
 * 예시 글자 모양이 이미 검은 글자·기울임 없음이면 그대로, 아니면 색·기울임만 다르고 나머지가 같은 것,
 * 없으면 크기·글꼴(·굵기)이 같고 검은 글자·기울임 없는 것. 못 찾으면 null
 */
function plainCharPr(header, id) {
  if (!header || id == null) return null;
  const all = [...header.matchAll(/<hh:charPr\b[^>]*\bid="(\d+)"[\s\S]*?<\/hh:charPr>/g)].map((m) => ({ id: m[1], xml: m[0] }));
  const attr = (x, a) => x.match(new RegExp(`<hh:charPr\\b[^>]*\\b${a}="([^"]*)"`))?.[1];
  const isPlain = (x) => /^#0{6}$/i.test(attr(x, 'textColor') ?? '') && !/<hh:italic\b/.test(x);
  const norm = (x) => x.replace(/\s+id="\d+"/, '').replace(/\s+textColor="[^"]*"/, '').replace(/<hh:italic\b[^>]*\/>/g, '');
  const font = (x) => x.match(/<hh:fontRef\b[^>]*\/>/)?.[0];
  const bold = (x) => /<hh:bold\b/.test(x);
  const ex = all.find((c) => c.id === id);
  if (!ex) return null;
  if (isPlain(ex.xml)) return id;
  const cand = all.filter((c) => isPlain(c.xml));
  return (cand.find((c) => norm(c.xml) === norm(ex.xml))
    ?? cand.find((c) => attr(c.xml, 'height') === attr(ex.xml, 'height') && font(c.xml) === font(ex.xml) && bold(c.xml) === bold(ex.xml)))?.id ?? null;
}

/** 빈 데이터 행을 rows 수만큼 복제해 채운다. 원래 행 높이는 행 수로 나눠 준다 (내용이 길면 한글이 늘린다) */
function fillTable(found, rows, header = '') {
  const { tbl, rows: trs, roles, extra = [] } = found;
  const tmpl = trs.at(-1);
  const baseRow = cellsOf(tmpl.xml)[0].row;
  // 행 높이 — 세로 병합 칸(여러 행 높이)이 아닌 칸에서 읽는다(남는 빈 행에 세로 병합이 있어도 표 높이를 맞게 줄이게)
  const heightOf = (tr) => {
    const one = cellsOf(tr.xml).find((c) => c.rowSpan === 1)?.xml ?? tr.xml;
    return +(one.match(/<hp:cellSz width="\d+" height="(\d+)"/)?.[1] ?? 2835);
  };
  const origH = heightOf(tmpl);
  // 견본 아래 남는 빈 행·예시 행은 지운다 (그 높이만큼 표 높이도 줄인다)
  const extraH = extra.reduce((n, tr) => n + heightOf(tr), 0);
  const rowH = rows.length > 1 ? Math.max(2835, Math.floor(origH / rows.length)) : origH;
  // 견본이 “(예시) …” 행이면 예시 글자 모양(색·기울임 등)을 따르지 않는다 — 같은 열의 빈 행 칸, 없으면 예시 칸과 크기·글꼴이 같고
  // 색·기울임이 없는 서식 안의 글자 모양(header.xml에 있는 것 중 고르기만), 그것도 없으면 서식 기본 글자 모양(0)
  let cpOf = () => null;
  const tmplCells = cellsOf(tmpl.xml);
  if (tmplCells.some((c) => EXAMPLE.test(c.text))) {
    const plain = new Map();
    for (const tr of extra) {
      const cs = cellsOf(tr.xml);
      if (cs.every(blankCell)) for (const c of cs) if (!plain.has(c.col)) plain.set(c.col, charPrOf(c.xml));
    }
    const exCp = new Map(tmplCells.map((c) => [c.col, charPrOf(c.xml)]));
    cpOf = (col) => plain.get(col) ?? plainCharPr(header, exCp.get(col)) ?? '0';
  }
  // 수정안 열이 없는 서식(사유·검토의견 열만)은 수정안을 사유 칸 앞에 함께 적는다
  // 빈 행에서 수정안·사유 칸이 가로로 병합돼 한 칸이면 그 칸에 둘을 함께 적는다(사유가 빠지지 않게)
  const bothOf = (r) => (r.revision ? `수정안: ${r.revision}\n사유: ${r.reason ?? ''}` : r.reason);
  // 개정안 칸이 수정안 칸을 덮은 서식(revisionMerged)도 사유 칸에 “수정안: … / 사유: …”로
  const reasonOf = (r) => (roles.revisionMerged ? bothOf(r) : roles.revision == null && r.revision ? `수정안: ${r.revision}\n${r.reason ?? ''}` : r.reason);
  const newRows = rows.map((r, i) => tmpl.xml
    .replace(/<hp:tc\b[\s\S]*?<\/hp:tc>/g, (tc) => {
      const col = +tc.match(/colAddr="(\d+)"/)[1];
      const span = +(tc.match(/<hp:cellSpan colSpan="(\d+)"/)?.[1] ?? 1);
      const has = (c) => c != null && col <= c && c < col + span;
      const text = has(roles.provision) ? r.provision
        : has(roles.reason) && has(roles.revision) ? bothOf(r)
          : has(roles.reason) ? reasonOf(r) : has(roles.revision) ? (r.revision || (r.request ? '별도 수정안 없음' : '')) :has(roles.seq) ? String(i + 1) : '';
      return setCellText(tc, String(text ?? '').split('\n'), cpOf(col))
        .replace(/rowAddr="\d+"/, `rowAddr="${baseRow + i}"`)
        .replace(/(<hp:cellSz width="\d+" height=")\d+"/, `$1${rowH}"`);
    }));
  const end = extra.length ? extra.at(-1).index + extra.at(-1).xml.length : tmpl.index + tmpl.xml.length;
  // 견본 행 위의 머리행은 다음 쪽에서 되풀이(header="1") — 여러 쪽이 되면 2쪽부터 “개정안 | 수정안 | 검토사유” 머리가 없던 것(24차 D5)
  const headPart = tbl.slice(0, tmpl.index).replace(/<hp:tc name="([^"]*)" header="0"/g, '<hp:tc name="$1" header="1"');
  let out = (headPart + newRows.join('') + tbl.slice(end)).replace(/(<hp:tbl\b[^>]*\brepeatHeader=")0"/, '$11"');
  out = out.replace(/(<hp:tbl\b[^>]*\browCnt=")(\d+)"/, (_, a, n) => `${a}${+n - 1 - extra.length + rows.length}"`);
  // 표 높이: 빼낸 행 높이를 덜고 새 행 높이를 더한다 (표 높이에 남는 빈 행이 안 들어 있던 서식이면 견본 행만 덜어 음수가 되지 않게)
  out = out.replace(/(<hp:sz width="\d+" widthRelTo="\w+" height=")(\d+)"/, (_, a, h) => {
    const rest = +h - origH - extraH >= 0 ? +h - origH - extraH : Math.max(0, +h - origH);
    return `${a}${rest + rowH * rows.length}"`;
  });
  return out;
}

/** 담당자·제목 자리표시 → 실제 값 */
function replacePlaceholders(text, a, bill) {
  let t = text;
  const person = [a.rank, a.name].filter(Boolean).join(' ');
  t = t.replace(/\(\s*기관명\s*,\s*부서명\s*,\s*직급\s*,\s*담당자\s*,\s*연락처\s*\)/, `(${a.org}, ${a.dept}, ${a.rank}, ${a.name}, ${a.phone})`);
  t = t.replace(/\(\s*[ㅇ○◯]{2,}\s*부\s*\/.*?전화번호[^)]*\)/, `( ${a.org} / ${a.dept} / ${person} / ${a.phone} )`);
  t = t.replace(/^[ㅇ○◯]{2,}부\s*\(처.*$/, `${a.org} ${a.dept}`);
  t = t.replace(/^[ㅇ○◯]{2,}\s*\(\s*0{3}-0{4}-0{4}\s*\)$/, `${person}(${a.phone})`);
  if (/제출기관\s*:/.test(t)) {
    t = t.replace(/(제출기관\s*:\s*)[ㅇ○◯O0]+/, `$1${a.org} ${a.dept}`).replace(/(담당자\s*:\s*)[ㅇ○◯O0]+\s*\([^)]*\)/, `$1${person}(${a.phone})`);
  } else if (/담당자/.test(t) && PLACEHOLDER.test(t)) {
    t = t.replace(/(담당자\s*:?\s*).*$/, `$1${a.org} ${a.dept} ${person}(${a.phone})`);
  }
  if (bill?.title) {
    t = t.replace(/[“"](?:OO법률\(안\)|000|○○○)[”"]/, `“${bill.title}”`);
    t = t.replace(/「\s*법률명\s*」\s*제·개정\s*안/, `「${bill.lawName}」 ${bill.amendKind ?? ''}개정안`);
  }
  return t;
}

/** 잎 문단(안에 다른 문단이 없는 hp:p)마다 자리표시를 바꾼다. 바꾼 문단은 줄 배치 캐시(linesegarray)를 지워 한글이 다시 배치하게 한다 */
function fillPlaceholders(xml, author, bill, skip) {
  return xml.replace(/<hp:p\b[^>]*>(?:(?!<hp:p\b)[\s\S])*?<\/hp:p>/g, (p, off) => {
    if (skip && off >= skip.start && off < skip.end) return p;
    const text = textOf(p);
    if (!text.trim()) return p;
    const next = replacePlaceholders(text, author, bill);
    if (next === text) return p;
    let first = true;
    return p
      .replace(/<hp:t>[\s\S]*?<\/hp:t>/g, () => { const r = first ? `<hp:t>${esc(next)}</hp:t>` : '<hp:t></hp:t>'; first = false; return r; })
      .replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/, '');
  });
}

/** 서식이 맞는지 보기만 (why를 넘기면 받지 않은 표의 이유를 담는다) */
export function inspectForm(file, why = null) {
  const pkg = readHwpx(file);
  return formSection(pkg, why)?.found ?? null;
}

/** 의견 표가 있는 섹션 — 서식 앞에 안내문 섹션이 따로 있는 경우가 있어 모든 섹션을 본다 */
function formSection(pkg, why = null) {
  const names = pkg.entries.map((e) => e.name).filter((n) => /^Contents\/section\d+\.xml$/.test(n)).sort((a, b) => +a.match(/\d+/)[0] - +b.match(/\d+/)[0]);
  for (const name of names.length ? names : [SECTION]) {
    const xml = pkg.get(name);
    const found = xml && findOpinionTable(xml, why);
    if (found) return { name, xml, found };
  }
  return null;
}

// 수정안 칸은 고친 조문을 적는 칸 — 조문 꼴이 아닌 요청문(“… 요청함”)은 사유 맨 앞 “※ 요청사항:”으로 옮기고 수정안 칸은 “별도 수정안 없음”(35차 3-1)
// 끝말이 아니라 내용으로 가른다 — 인용부호 안에 고친 글이 있으면 수정안, 조문 꼴도 인용부호도 없이 “…함/…있음/…바람”으로 끝나면 요청(36차 3-1)
const REQUEST = /(?:요청함|요청합니다|바람|바랍니다|필요함|필요합니다|필요가\s*있음|필요가\s*있습니다|요망|할\s*것|줄\s*것)\.?\s*$/;
const PROVISION_LIKE = /^\s*(?:[①-⑳]|제\d+조|\d+(?:의\d+)?\.\s|[가-하]\.\s|부\s*칙)/;
// 큰따옴표만 — 작은따옴표는 조문이 아니라 낱말 인용(“‘이주민’을 ‘외국인주민’으로”)이 많다(37차 1-4)
const QUOTED = /[“"][^”"]{2,}[”"]/;
// “「…」 ….”로 수정 필요함 — 고친 조문 하나에 수정 꼬리만 붙은 꼴은 꼬리를 떼고 조문만 수정안 칸에
const QUOTE_ONLY = /^\s*[“"]([^”"]+)[”"]\s*(?:으로|로)\s*(?:수정|개정|변경)[^“”"]*$/;
function asFormRow(r) {
  if (!r.revision || PROVISION_LIKE.test(r.revision)) return r;
  const only = r.revision.match(QUOTE_ONLY);
  if (only) return { ...r, revision: only[1].trim() };
  if (QUOTED.test(r.revision) || !REQUEST.test(r.revision)) return r;
  return { ...r, revision: '', request: true, reason: `※ 요청사항: ${r.revision}\n${r.reason ?? ''}` };
}

/**
 * @param rows [{ provision, revision, reason }]
 * @param author { org, dept, rank, name, phone }
 */
// 같은 부처 서식을 다른 의안에 다시 쓰면 제목에 앞 법률 이름이 박혀 있다 — 자리표시가 아니라 바꾸지 못하니 알린다(새 눈 3회 5)
function otherLawInTitle(head, bill) {
  const text = [...head.matchAll(/<hp:t>([^<]*)<\/hp:t>/g)].map((m) => unesc(m[1])).join(' ');
  const named = text.match(/「([^」]+)」[^「]{0,20}?(?:개정|제정|검토의견)/)?.[1];
  const key = (s) => String(s ?? '').replace(/\s/g, '');
  if (!named || !bill?.lawName) return null;
  return key(bill.lawName).includes(key(named)) || key(named).includes(key(bill.lawName)) ? null : named;
}

export function fillOpinionForm(formFile, outFile, rows, author, bill) {
  const pkg = readHwpx(formFile);
  const sec = formSection(pkg);
  if (!sec) throw new Error('의견 표(개정안·사유 머리칸 + 빈 행)를 찾지 못했습니다.');
  let { xml } = sec;
  const { found } = sec;
  const filled = fillTable(found, rows.map(asFormRow), pkg.get('Contents/header.xml') ?? '');
  xml = xml.slice(0, found.start) + filled + xml.slice(found.end);
  xml = fillPlaceholders(xml, author, bill, { start: found.start, end: found.start + filled.length });
  pkg.set(sec.name, xml);
  // 미리보기(탐색기·첨부 미리보기)가 빈 서식(“000에 대한 검토의견서”)으로 보이지 않게 — 채운 글로 바꾸고 옛 미리보기 그림은 뺀다 (22차 N16)
  if (pkg.get('Preview/PrvText.txt') != null) {
    const lines = xml.split(/<\/hp:p>/).map((p) => unesc([...p.matchAll(/<hp:t>([^<]*)<\/hp:t>/g)].map((m) => m[1]).join(''))).filter((l) => l.trim());
    pkg.set('Preview/PrvText.txt', lines.join('\r\n'));
  }
  pkg.entries = pkg.entries.filter((e) => e.name !== 'Preview/PrvImage.png');
  writeHwpx(pkg, outFile);
  return { roles: found.roles, headers: found.headers, otherLaw: otherLawInTitle(fillPlaceholders(sec.xml.slice(0, found.start), author, bill), bill) };
}
