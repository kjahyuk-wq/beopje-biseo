/**
 * 조례 개정안 한글 문서(HWPX) — 국회 의안원문 서식(templates/amend-template.hwpx)을 틀로 쓴다.
 *   section0 (국회 표지)        → 뺀다
 *   section1 (안: 제목·개정문·부칙) → 문단 모양만 빌려 새로 채운다
 *   section2 (신·구조문대비표)    → 데이터 행을 복제해 채운다 (머리행·간격행·마감행 유지)
 */
import { unnumber } from '../bill/text.js';
import path from 'node:path';
import { ROOT, kstYear } from '../config.js';
import { readHwpx, writeHwpx, xmlEsc as esc } from './package.js';
import { compareMarks } from '../bill/compare-marks.js';

export const TEMPLATE = path.join(ROOT, 'templates', 'amend-template.hwpx');

/** 최상위 문단 목록 [{ start, end, xml }] */
function topParagraphs(xml) {
  const out = [];
  let depth = 0, start = null;
  for (const m of xml.matchAll(/<hp:p\b[^>]*>|<\/hp:p>/g)) {
    if (m[0] !== '</hp:p>') { if (depth === 0) start = m.index; depth++; }
    else { depth--; if (depth === 0) out.push({ start, end: m.index + 7, xml: xml.slice(start, m.index + 7) }); }
  }
  return out;
}
const textOf = (x) => [...x.matchAll(/<hp:t>([\s\S]*?)<\/hp:t>/g)].map((m) => m[1].replace(/<[^>]+>/g, '')).join('');

/** 문단 틀(모양) → 같은 모양의 새 문단 */
function styleOf(pXml) {
  return { open: pXml.match(/^<hp:p\b[^>]*>/)[0], char: pXml.match(/charPrIDRef="(\d+)"/)?.[1] ?? '0' };
}
const para = (style, text) => text
  ? `${style.open}<hp:run charPrIDRef="${style.char}"><hp:t>${esc(text)}</hp:t></hp:run></hp:p>`
  : `${style.open}<hp:run charPrIDRef="${style.char}"/></hp:p>`;
/** 조각마다 글자 모양을 달리한 문단 — segs: [{ s, u }], u면 밑줄 글자 모양(ulChar) */
const paraSegs = (style, segs, ulChar) => {
  const runs = segs.filter((g) => g.s).map((g) => `<hp:run charPrIDRef="${g.u && ulChar ? ulChar : style.char}"><hp:t>${esc(g.s)}</hp:t></hp:run>`).join('');
  return `${style.open}${runs || `<hp:run charPrIDRef="${style.char}"/>`}</hp:p>`;
};

/** header.xml 목록에 모양 하나를 덧붙인다 (기존 모양을 복제해 일부만 바꿈 — 한글이 모르는 요소를 만들지 않게) */
function cloneStyle(header, tag, listTag, fromId, edit) {
  const ids = [...header.matchAll(new RegExp(`<hh:${tag} id="(\\d+)"`, 'g'))].map((m) => +m[1]);
  const id = Math.max(...ids) + 1;
  const base = header.match(new RegExp(`<hh:${tag} id="${fromId}"[\\s\\S]*?</hh:${tag}>`))[0];
  const xml = edit(base.replace(`id="${fromId}"`, `id="${id}"`));
  const out = header.replace(new RegExp(`(<hh:${listTag} itemCnt=")(\\d+)(")`), (_, a, n, b) => `${a}${+n + 1}${b}`).replace(`</hh:${listTag}>`, `${xml}</hh:${listTag}>`);
  return { header: out, id: String(id) };
}
/** 밑줄 글자 모양 (대비표의 바뀐 부분 — 24차 D4·L7) */
const underlineChar = (header, fromId) => cloneStyle(header, 'charPr', 'charProperties', fromId, (x) => x.replace(/<hh:underline type="\w+"/, '<hh:underline type="BOTTOM"'));
/**
 * 어절 단위 줄 나눔 (24차 D8) — 틀의 문단은 글자 단위로 줄을 나눠 “202/6년”, “○○/과”, “교/육감”처럼 갈렸다.
 * 한글 실측(10. 26.): 한글은 breakNonLatinWord="BREAK_WORD"가 어절 단위, 숫자·영문은 breakLatinWord="HYPHENATION"이어야 붙어 있다.
 * 표 칸(대비표)은 좁아 어절 단위면 칸 안에 빈 곳이 커지므로 본문 문단 모양만 바꾼다.
 */
function wordBreak(header, ids, latinOnly = false) {
  let out = header;
  for (const id of new Set(ids)) {
    out = out.replace(new RegExp(`(<hh:paraPr id="${id}"[\\s\\S]*?<hh:breakSetting )breakLatinWord="\\w+" breakNonLatinWord="(\\w+)"`), (_, a, nl) => `${a}breakLatinWord="HYPHENATION" breakNonLatinWord="${latinOnly ? nl : 'BREAK_WORD'}"`);
  }
  return out;
}
const paraIdsOf = (xml) => [...xml.matchAll(/<hp:p [^>]*paraPrIDRef="(\d+)"/g)].map((m) => m[1]);
/** 다음 문단과 함께 두기 (의안 앞장 “1. 제안이유” 같은 제목이 쪽 끝에 홀로 남지 않게 — 24차 D9) */
const keepWithNext = (header, fromId) => cloneStyle(header, 'paraPr', 'paraProperties', fromId, (x) => x.replace(/keepWithNext="\d"/, 'keepWithNext="1"'));

/** 문단 안 글자만 바꾸기 (필드·모양 유지). 첫 hp:t에 새 글자, 나머지 hp:t는 비움 */
function retext(pXml, text) {
  let first = true;
  return pXml.replace(/<hp:t>[\s\S]*?<\/hp:t>/g, () => { const r = first ? `<hp:t>${esc(text)}</hp:t>` : '<hp:t></hp:t>'; first = false; return r; })
    .replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, '');
}

/**
 * 제목이 한 줄에 들어가도록 제목 글자 모양을 만든다.
 * 한글 한 글자 폭 ≈ 글자 크기, 공백·숫자·기호 ≈ 절반. 넘치면 자간을 -10%까지 줄이고, 그래도 넘치면 크기를 줄인다.
 * @returns { header, charId } — 넘치지 않으면 원래 글자 모양 그대로
 */
function fitTitle(header, sectionXml, title) {
  const pagePr = sectionXml.match(/<hp:pagePr[^>]*\bwidth="(\d+)"[\s\S]*?<hp:margin[^>]*\bleft="(\d+)"[^>]*\bright="(\d+)"/);
  // 여유 10% — 굵은 글꼴의 실제 글자 폭·문단 여백 때문에 단순 추정보다 넓다
  // (실측: 26자+공백 3개 제목이 추정 44,240 < 줄 폭 45,352인데도 한글에서 한 글자 넘침)
  const lineWidth = (+pagePr[1] - +pagePr[2] - +pagePr[3]) * 0.9;
  const titleP = topParagraphs(sectionXml).find((p) => /개정/.test(textOf(p.xml)) && /charPrIDRef/.test(p.xml) && !/secPr/.test(p.xml));
  const baseId = titleP.xml.match(/<hp:run charPrIDRef="(\d+)"/)[1];
  const base = header.match(new RegExp(`<hh:charPr id="${baseId}"[\\s\\S]*?</hh:charPr>`))[0];
  const height = +base.match(/height="(\d+)"/)[1];
  const em = [...title].reduce((n, c) => n + (/[가-힣一-鿿]/.test(c) ? 1 : 0.55), 0);
  const width = (h, sp) => em * h * (1 + sp / 100);
  if (width(height, 0) <= lineWidth) return { header, charId: baseId };
  let h = height, sp = 0;
  while (sp > -10 && width(h, sp) > lineWidth) sp--;
  while (h > 1100 && width(h, sp) > lineWidth) h -= 50;
  const ids = [...header.matchAll(/<hh:charPr id="(\d+)"/g)].map((m) => +m[1]);
  const id = Math.max(...ids) + 1;
  const fitted = base.replace(`id="${baseId}"`, `id="${id}"`).replace(/height="\d+"/, `height="${h}"`)
    .replace(/<hh:spacing hangul="-?\d+" latin="-?\d+" hanja="-?\d+" japanese="-?\d+" other="-?\d+" symbol="-?\d+" user="-?\d+"\/>/, `<hh:spacing hangul="${sp}" latin="${sp}" hanja="${sp}" japanese="${sp}" other="${sp}" symbol="${sp}" user="${sp}"/>`);
  const out = header.replace(/(<hh:charProperties itemCnt=")(\d+)(")/, (_, a, n, b) => `${a}${+n + 1}${b}`).replace('</hh:charProperties>', fitted + '</hh:charProperties>');
  return { header: out, charId: String(id), from: baseId };
}

/**
 * 쪽 설정: 양면 인쇄용 “홀수 쪽에서 시작”을 “이어서”로 (그대로 두면 1쪽 다음이 3쪽),
 * 쪽 번호는 모든 쪽 꼬리말에 — 짝수 쪽 머리말 쪽 번호는 뺀다.
 */
function continuousPages(xml) {
  return xml.replace(/(<hp:startNum\b[^>]*\bpageStartsOn=")[A-Z]+"/, '$1BOTH"')
    .replace(/<hp:ctrl><hp:header\b[^>]*applyPageType="EVEN"[^>]*>[\s\S]*?<\/hp:header><\/hp:ctrl>/g, '')
    .replace(/(<hp:footer\b[^>]*\bapplyPageType=")[A-Z]+"/g, '$1BOTH"');
}

/**
 * 새 표 만들기 — 신·구조문대비표(section2)의 표를 틀로 쓴다: 머리 칸 모양(가운데·굵게)은 첫 행에,
 * 데이터 칸의 문단 모양은 나머지 행에, 테두리는 머리 칸 것(사방 선)을 모든 칸에.
 * @returns 표 하나를 담은 문단 XML
 */
function tableParagraph(sec2, rows, opt = {}) {
  const t = sec2.indexOf('<hp:tbl');
  const pStart = sec2.lastIndexOf('<hp:p ', t);
  const openEnd = sec2.indexOf('>', t) + 1;
  const firstTr = sec2.indexOf('<hp:tr>', t);
  const tEnd = sec2.indexOf('</hp:tbl>', t) + '</hp:tbl>'.length;
  const pEnd = sec2.indexOf('</hp:p>', tEnd) + '</hp:p>'.length;
  const trs = [...sec2.slice(firstTr, tEnd).matchAll(/<hp:tr>[\s\S]*?<\/hp:tr>/g)].map((m) => m[0]);
  const tcOf = (tr) => tr.match(/<hp:tc\b[\s\S]*?<\/hp:tc>/)[0];
  const headTc = tcOf(trs[0]), dataTc = tcOf(trs[2] ?? trs[0]);
  const border = headTc.match(/borderFillIDRef="(\d+)"/)[1];
  if (!rows.length) rows = [['']]; // 빈 표(“읽은 칸 없음”)에서 멈추지 않게
  const width = opt.width ?? +sec2.slice(openEnd, firstTr).match(/<hp:sz width="(\d+)"/)[1];
  // r.spans: 칸마다 차지하는 열 수(가로로 합친 칸 — 대비표 칸 안의 별표 표). 없으면 칸마다 한 열
  const spansOf = (r) => r.spans ?? r.map(() => 1);
  // opt.layout: 원래 별표 표 짜임(합친 칸·열 너비, src/ordinance/annex.js tableLayout) — 있으면 그대로 그린다(2026. 12. 15.)
  const L = opt.layout && opt.layout.cells.length === rows.length ? opt.layout : null;
  const cols = L ? L.cols : Math.max(...rows.map((r) => spansOf(r).reduce((a, b) => a + b, 0)));
  // 칸 너비: opt.widths(비율)가 있으면 그대로, 없으면 고르게
  const ratio = opt.widths?.length === cols ? opt.widths : L?.widths?.length === cols ? L.widths : Array(cols).fill(1);
  const sum = ratio.reduce((a, b) => a + b, 0);
  const colWs = ratio.map((x) => Math.floor((width * x) / sum));
  const H = opt.rowHeight ?? 1300;
  const cell = (tmpl, text, c, r, span = 1, rspan = 1, ov = null) => {
    let style = styleOf(tmpl.match(/<hp:p\b[\s\S]*?<\/hp:p>/)[0]);
    // opt.style(행, 칸) → { para: 문단모양 id, char: 글자모양 id, fill: 테두리·배경 id } 로 칸마다 모양을 바꿀 수 있다
    const o = opt.style?.(r, c) ?? {};
    if (o.para != null) style = { ...style, open: style.open.replace(/paraPrIDRef="\d+"/, `paraPrIDRef="${o.para}"`) };
    if (o.char != null) style = { ...style, char: String(o.char) };
    // 칸 글: 글자(줄바꿈 \n) 또는 밑줄 조각 [{ s, u }] (대비표 칸 안의 별표 — 바뀐 낱말에 밑줄)
    const content = Array.isArray(text) ? (opt.ulChar ? paraSegs(style, text, opt.ulChar) : para(style, text.map((x) => x.s).join(''))) : String(text ?? '').split('\n').map((l, k) => { const id = ov?.paras?.[k] ?? opt.linePara?.(l, r, c); return para(id != null ? { ...style, open: style.open.replace(/paraPrIDRef="\d+"/, `paraPrIDRef="${id}"`) } : style, l); }).join('');
    return tmpl.replace(/(<hp:subList\b[^>]*>)[\s\S]*?(<\/hp:subList>)/, (_, a, b) => a + content + b)
      .replace(/borderFillIDRef="\d+"/, `borderFillIDRef="${ov?.fill ?? o.fill ?? border}"`)
      .replace(/<hp:cellAddr colAddr="\d+" rowAddr="\d+"\/>/, `<hp:cellAddr colAddr="${c}" rowAddr="${r}"/>`)
      .replace(/<hp:cellSpan colSpan="\d+" rowSpan="\d+"\/>/, `<hp:cellSpan colSpan="${span}" rowSpan="${rspan}"/>`)
      .replace(/<hp:cellSz width="\d+" height="\d+"\/>/, `<hp:cellSz width="${colWs.slice(c, c + span).reduce((x, y) => x + y, 0)}" height="${H * rspan}"/>`)
      // opt.margin: 칸 안 여백(좁은 칸에 글자 자리를 내려고 — 대비표 칸 안의 별표 표)
      .replace(/<hp:cellMargin left="\d+" right="\d+" top="\d+" bottom="\d+"\/>/, (m) => (opt.margin != null ? `<hp:cellMargin left="${opt.margin}" right="${opt.margin}" top="${opt.margin}" bottom="${opt.margin}"/>` : m));
  };
  // 첫 행은 머리행(header="1") — 표가 다음 쪽으로 넘어가면 열 이름이 되풀이된다(24차 D5). opt.noHeader면 머리행 없이
  const head = (tc, ri) => (ri === 0 && !opt.noHeader ? tc.replace(/<hp:tc name="" header="\d"/, '<hp:tc name="" header="1"') : tc);
  // 칸을 왼쪽부터 놓는다 — 합친 칸은 colSpan, 행이 표보다 짧으면 마지막 칸이 남은 열을 차지
  // 원래 짜임이 있으면: 머리행은 첫 행 칸 가운데 가장 긴 세로 폭까지(합친 머리 2행), 칸마다 원래 열·가로·세로 폭으로
  // 대각선 칸(원래 별표 머리 “감점구분 ＼ 감점사유”): 대각선 테두리, 첫 줄은 선 위쪽 삼각형 편(＼면 오른쪽), 둘째 줄은 아래쪽 편(＼면 왼쪽)
  const diagOv = (x, text) => { const D = opt.diagStyle, lines = String(text ?? '').split('\n'); if (!x.diag || !D?.[x.diag] || lines.length !== 2) return null; return { fill: D[x.diag], paras: x.diag === 'back' ? [D.right, D.left] : [D.left, D.right] }; };
  const headRows = L ? Math.max(1, ...L.cells[0].map((x) => x.rs)) : 1;
  const body = L ? rows.map((r, ri) => `<hp:tr>${L.cells[ri].map((x) => { const isHead = ri < headRows && !opt.noHeader; const tc = cell(isHead || opt.centerAll ? headTc : dataTc, r[x.c] ?? '', x.c, ri, x.cs, x.rs, diagOv(x, r[x.c])); return isHead ? tc.replace(/<hp:tc name="" header="\d"/, '<hp:tc name="" header="1"') : tc; }).join('')}</hp:tr>`).join('') : rows.map((r, ri) => {
    const sp = r.spans ? [...r.spans] : Array.from({ length: cols }, () => 1);
    const used = sp.reduce((a, b) => a + b, 0);
    if (used < cols) sp[sp.length - 1] += cols - used;
    let at = 0;
    const tcs = sp.map((s, k) => { const x = head(cell(ri === 0 && !opt.noHeader ? headTc : dataTc, r[k] ?? '', at, ri, s), ri); at += s; return x; });
    return `<hp:tr>${tcs.join('')}</hp:tr>`;
  }).join('');
  const open = sec2.slice(t, openEnd)
    .replace(/\bid="\d+"/, `id="${1000000000 + Math.floor(Math.random() * 999999999)}"`)
    .replace(/rowCnt="\d+"/, `rowCnt="${rows.length}"`).replace(/colCnt="\d+"/, `colCnt="${cols}"`);
  const pre = sec2.slice(openEnd, firstTr).replace(/(<hp:sz width=")\d+("[^>]*?height=")\d+"/, `$1${width}$2${rows.length * H}"`)
    .replace(/horzAlign="\w+"/, `horzAlign="${opt.align ?? 'LEFT'}"`);
  const pClose = sec2.slice(tEnd, pEnd).replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, '');
  return sec2.slice(pStart, t).replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, '') + open + pre + body + '</hp:tbl>' + pClose;
}

const FORM_RIGHT = /^\s*(?:\d{4}\s*\.?\s*)?년\s+월\s+일\s*$|^\s*\d{0,4}\s*\.\s*\.\s*\.\s*$|\(\s*(?:서명|인)[^)]*\)\s*$|\(인\)\s*$/;
/** 별지 서식 글 묶음 → 한 표의 행 — 이어진 문단은 가로로 합친 한 칸(여러 줄) */
function formRows(blocks) {
  const rows = [];
  for (const b of blocks) {
    if (b.type === 'table') { rows.push(...b.rows.map((r) => [...r])); continue; }
    const last = rows.at(-1);
    if (last?.para) last[0] += '\n' + b.text; else { const r = [b.text]; r.para = true; rows.push(r); }
  }
  const cols = Math.max(1, ...rows.filter((r) => !r.para).map((r) => r.length));
  return rows.map((r) => { if (!r.para) return r; const x = [r[0]]; x.spans = [cols]; return x; });
}

function buildSection1(xml, { title, numberLine, amendLines = [], addenda = [], titleCharId, firstIsHead = true, blocks = null, annexPages = [], sec2 = null, headPara = null, nameLine = null, formPara = null, warnChar = null, year = kstYear() }) {
  const ps = topParagraphs(xml);
  const find = (re) => ps.find((p) => re.test(textOf(p.xml)));
  const headP = find(/일부를 다음과 같이 개정한다/);
  const instP = ps[ps.indexOf(headP) + 1];
  const bodyP = ps.find((p) => /^\s+\d+\./.test(textOf(p.xml)));
  const addHeadP = find(/^부\s*칙$/);
  const addTextP = ps.at(-1);
  const blankP = ps[ps.indexOf(addHeadP) - 1];
  const S = { head: styleOf(headP.xml), inst: styleOf(instP.xml), body: styleOf(bodyP.xml), addHead: styleOf(addHeadP.xml), addText: styleOf(addTextP.xml), blank: styleOf(blankP.xml) };

  // 머리(번호 줄·빈 줄·제목·빈 줄)는 원래 문단을 살려 글자만 바꾼다
  const keep = ps.slice(0, ps.indexOf(headP));
  const numberP = keep.find((p) => /제\s*호/.test(textOf(p.xml)));
  const titleP = keep.find((p) => /개정/.test(textOf(p.xml)));
  const headXml = keep.map((p) => {
    if (p === numberP) {
      let x = p.xml.replace(/(<hp:t>)([^<]*?제\s+호)(<\/hp:t>)/, (_, a, t, b) => a + esc(numberLine) + b).replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, '');
      // 번호를 비우는 쪽(의안 앞장)은 국회 서식의 누름틀째 뺀다 — 비운 누름틀은 한글이 안내문 “법률 제 호”를 띄운다(새 눈 검토 4)
      if (!numberLine) {
        const id = x.match(/<hp:fieldBegin id="(\d+)"[^>]*name="법률제호"/)?.[1];
        if (id) x = x.replace(/<hp:ctrl><hp:fieldBegin id="\d+"[^>]*name="법률제호"[\s\S]*?<\/hp:fieldBegin><\/hp:ctrl>/, '').replace(new RegExp(`<hp:ctrl><hp:fieldEnd beginIDRef="${id}"[^>]*/></hp:ctrl>`), '');
      }
      return x;
    }
    if (p === titleP) {
      const from = p.xml.match(/<hp:run charPrIDRef="(\d+)"/)[1];
      return retext(p.xml, title).replaceAll(`charPrIDRef="${from}"`, `charPrIDRef="${titleCharId ?? from}"`);
    }
    return p.xml;
  }).join('');

  // 개정안: 첫 줄 “○○ 일부를 다음과 같이 개정한다.” + 지시문·본문 / 제정안(firstIsHead=false): 조문 줄과 들여 쓴 항·호 줄
  const [first, ...rest] = amendLines;
  const lineP = (l) => (/^\s/.test(l) ? para(S.body, l) : para(S.inst, l));
  // 입법예고문(blocks): 본문 줄 · 들여 쓴 줄 · 가운데 줄(날짜·시장) · 빈 줄 · warn: AI 초안 표시 줄(빨간 굵은 글자)
  // head: 앞장 “1. 제안이유” 같은 제목 — 다음 문단과 함께 두기(headPara)
  const B = { text: S.inst, indent: S.body, center: S.addHead, blank: S.blank, warn: warnChar ? { ...S.inst, char: warnChar } : S.inst, head: headPara ? { ...S.inst, open: S.inst.open.replace(/paraPrIDRef="\d+"/, `paraPrIDRef="${headPara}"`) } : S.inst };
  // b.pageBreak: 이 문단부터 새 쪽(앞장 “3. 참고사항”을 통째로 넘길 때 — fitCover)
  const brk = (s) => ({ ...s, open: s.open.replace(/pageBreak="0"/, 'pageBreak="1"') });
  const body = blocks ? blocks.map((b) => b.xml ?? para(b.pageBreak ? brk(B[b.style] ?? S.inst) : B[b.style] ?? S.inst, b.text))
    : firstIsHead === false ? amendLines.map(lineP) : [para(S.head, first), ...(nameLine ? [para(S.addHead, nameLine)] : []), ...rest.map(lineP)];
  const tail = blocks ? [] : [para(S.blank, ''), para(S.addHead, '부      칙'), para(S.blank, ''), ...addenda.map((l) => para(S.addText, l))];
  // “별표 N을 별지와 같이 한다”의 별지: [별표 N] <개정 …> / 제목(가운데) / 표
  // year: 공고일의 해(앞장과 같게) — 없으면 한국 시각의 올해
  // a.isNew: 새로 만드는 별표(일괄개정조례의 정비대상 표)는 “<개정 …>” 표시 없이 [별표]만
  // a.added: 일부개정에서 새로 두는 별표(annex_insert)는 “<신설 …>”
  const mark = (a) => (a.isNew ? `[${a.label}]` : `[${a.label}] <${a.added ? '신설' : '개정'} ${year}.  .  .>`);
  // a.form: 새로 두는 별지 서식(form_insert) — 머리 줄 “■ 법규 이름 [별지 제3호서식] <신설 …>”, 제목, 문단과 표를 차례로
  // 별표ㆍ별지는 쪽을 바꿔 시작한다(법제처 「법령 입안ㆍ심사 기준」 별표ㆍ서식 편집 관행, 2026. 12. 14.)
  // 서식 본문은 테두리 하나 안에 — 표 줄은 그대로 행으로, 표 사이ㆍ뒤의 문단(“위와 같이 신청합니다.”, 날짜, 서명, “○○시장 귀하”)은 가로로 합친 한 칸에.
  //   날짜(“년 월 일”)와 서명(“(서명 또는 인)”) 줄은 오른쪽(법제처 서식 관행, 2026. 12. 14.)
  const formHead = formPara?.headChar ? { ...brk(S.addText), char: formPara.headChar } : brk(S.addText);
  const formPage = (a) => [para(formHead, `■ ${a.lawName ? `${a.lawName} ` : ''}[${a.label}]${a.enact ? '' : ` <신설 ${year}.  .  .>`}`), para(S.addHead, a.title || ''),
    tableParagraph(sec2, formRows(a.blocks ?? []), { noHeader: true, linePara: (l) => (formPara ? (FORM_RIGHT.test(l) ? formPara.right : formPara.left) : null) })];
  // 표 끝의 한 칸짜리 줄(“비고”, “1. …”)은 표 아래 문단으로 — 표 안 행으로 넣으면 첫 칸에 갇힌다
  const splitNotes = (a) => {
    const rows = a.rows ?? [], cols = Math.max(0, ...rows.map((r) => r.length));
    let k = rows.length;
    while ((a.added || a.enact) && cols > 1 && k > 1 && rows[k - 1].length === 1) k--; // 새로 쓴 표만 — 현행 별표의 가로 합친 행은 그대로
    const tail = rows.slice(k).map((r) => (Array.isArray(r[0]) ? r[0].join(' ') : String(r[0] ?? '')));
    return { rows: rows.slice(0, k), notes: [...tail, ...(a.notes ?? [])] };
  };
  const pages = annexPages.flatMap((a) => { if (a.form) return formPage(a); const { rows, notes } = splitNotes(a); return [para(brk(S.addText), mark(a)), para(S.addHead, a.title || ''), ...(a.tables ? a.tables.flatMap((t, i) => [...(i ? [para(S.addText, '')] : []), tableParagraph(sec2, t.rows, t.table ?? {})]) : [tableParagraph(sec2, rows, a.table ?? {})]), ...(notes.length ? notes.map((n) => para(S.addText, n)) : [])]; });
  return xml.slice(0, ps[0].start) + headXml + body.join('') + tail.join('') + pages.join('') + xml.slice(ps.at(-1).end);
}

function buildSection2(xml, rows, ulChar = null, gridStyle = null, dashPara = null) {
  const trs = [...xml.matchAll(/<hp:tr>[\s\S]*?<\/hp:tr>/g)].map((m) => ({ xml: m[0], index: m.index }));
  const [headRow0, gapRow] = trs;
  // “현 행 | 개 정 안” 머리행을 다음 쪽에서 되풀이(24차 D5)
  const headRow = { ...headRow0, xml: headRow0.xml.replace(/<hp:tc name="" header="\d"/g, '<hp:tc name="" header="1"') };
  const dataTmpl = trs[2].xml;
  const closeRow = trs.at(-1);
  // 셀 안 문단 모양: 조 머리 줄 / 그 밖의 줄 (현행·개정안 따로)
  const tcs = [...dataTmpl.matchAll(/<hp:tc\b[\s\S]*?<\/hp:tc>/g)].map((m) => m[0]);
  const joStyle = styleOf(tcs[0].match(/<hp:p\b[\s\S]*?<\/hp:p>/)[0]);
  const subOld = styleOf((trs.find((t) => /^\s+\d+\.|&lt;신/.test(textOf(t.xml.match(/<hp:tc\b[\s\S]*?<\/hp:tc>/)[0]))) ?? trs[2]).xml.match(/<hp:tc\b[\s\S]*?<\/hp:tc>/)[0].match(/<hp:p\b[\s\S]*?<\/hp:p>/)[0]);
  // 바뀐 부분은 밑줄 글자 모양으로 (현행·개정안 양쪽 — 24차 D4·L7, 범위는 compareMarks)
  // ‘현행과 같음’ 줄표(③ -------)가 있는 줄은 글자 단위로 줄을 나눈다 — 영문처럼 한 낱말로 붙어 있으면 “③”만 남고 줄표가 통째로 다음 줄로 넘어간다
  const dashed = (st, l) => (dashPara && /[-－‐‑–—―─]{3,}/.test(l) ? { ...st, open: st.open.replace(/paraPrIDRef="(\d+)"/, (m, id) => (dashPara[id] ? `paraPrIDRef="${dashPara[id]}"` : m)) } : st);
  const cellParas = (lines, segs) => lines.map((l, k) => {
    const st = dashed(/^제\d+조/.test(l) ? joStyle : subOld, l);
    return segs?.[k] && ulChar ? paraSegs(st, segs[k], ulChar) : para(st, l);
  }).join('');

  const baseRow = +dataTmpl.match(/rowAddr="(\d+)"/)[1];
  // 별표: 바뀐 행을 “ ｜ ”로 이은 줄 대신 칸 안에 별표를 표 그대로(머리행·바뀐 행, 앞뒤는 “(생  략)”) — 실무 대비표 모양(시안 채택)
  const innerW = (() => { const tc = tcs[0]; const w = +tc.match(/<hp:cellSz width="(\d+)"/)[1]; const m = tc.match(/<hp:cellMargin left="(\d+)" right="(\d+)"/); return w - (m ? +m[1] + +m[2] : 0) - 200; })();
  const gridTable = (grid) => {
    // 칸 너비는 글자 수 비례(한글 1, 숫자·쉼표·괄호 0.6) — 한 열만 차지하는 칸만 센다(가로로 합친 메모 행이 한 열을 키우지 않게, 새 눈 2회 1)
    //   긴 글은 10자에서 끊어 세어 한 열이 다른 열을 누르지 않게(긴 글은 칸 안에서 줄바꿈), 머리칸 글자는 한 줄에 들어가게(새 눈 2회 2)
    // “(생  략)”·“(현행과 같음)” 자리 글은 짧게 센다(두 줄로 접혀도 되는 글 — 금액 칸이 “25,000/원”으로 갈리지 않게)
    const len = (x) => { const s = (Array.isArray(x) ? x.map((g) => g.s).join('') : String(x ?? '')).trim(); return /^\((?:생\s*략|현행과 같음)\)$/.test(s) ? 3.5 : [...s].reduce((n, c) => n + (/[가-힣]/.test(c) ? 1 : c === ' ' ? 0.3 : 0.65), 0); };
    const cols = Math.max(...grid.map((r) => (r.spans ?? r.map(() => 1)).reduce((a, b) => a + b, 0)));
    const widths = Array(cols).fill(3);
    grid.forEach((r, ri) => {
      let at = 0;
      (r.spans ?? r.map(() => 1)).forEach((s, k) => {
        if (s === 1) widths[at] = Math.max(widths[at], Math.min(len(r[k]) + 1, ri === 0 && grid.head ? 8 : 10));
        at += s;
      });
    });
    const g = gridStyle;
    const style = g ? (r) => ({ para: g.center, char: g.char, fill: r === 0 && grid.head ? g.headFill : undefined }) : undefined;
    // 세로로 합친 칸(rs)이 있으면 열 자리로 옮겨 짜임(layout)으로 그린다 — 대비표의 “허가받음” 두 행을 한 칸으로(2026. 12. 15.)
    const merged = grid.some((r) => r.rs?.some((x) => x !== 1));
    const layout = merged ? { cols, widths: null, cells: grid.map((r) => { let at = 0; return (r.spans ?? r.map(() => 1)).flatMap((sp, k) => { const x = { c: at, cs: sp, rs: r.rs?.[k] ?? 1 }; at += sp; return x.rs === 0 ? [] : [x]; }); }) } : null;
    const byCol = merged ? grid.map((r) => { const out = []; let at = 0; (r.spans ?? r.map(() => 1)).forEach((sp, k) => { out[at] = r[k]; at += sp; }); return out; }) : grid;
    return tableParagraph(xml, byCol, { width: innerW, widths, ulChar: g?.ul ?? ulChar, style, noHeader: !grid.head, rowHeight: 800, align: 'LEFT', margin: 141, ...(layout ? { layout } : {}) });
  };
  rows = rows.filter((r) => !r.inAnnexTable);
  const made = rows.map((row, i) => {
    const [oldLines, newLines] = row;
    const marks = row.premarks ?? compareMarks(oldLines, newLines, row.marks);
    let col = 0;
    return dataTmpl.replace(/<hp:tc\b[\s\S]*?<\/hp:tc>/g, (tc) => {
      const side = col++ === 0 ? 'old' : 'new';
      const lines = side === 'old' ? oldLines : newLines;
      const grid = row.annexGrid ? gridTable(row.annexGrid[side]) : '';
      // 칸 주소·높이를 먼저 고치고 글을 넣는다 — 칸 안에 표를 넣은 뒤에 고치면 안쪽 표의 첫 칸 주소가 바뀐다
      return tc.replace(/rowAddr="\d+"/, `rowAddr="${baseRow + i}"`)
        .replace(/(<hp:cellSz width="\d+" height=")\d+"/, '$11200"')
        .replace(/(<hp:subList\b[^>]*>)[\s\S]*?(<\/hp:subList>)/, (_, a, b) => a + cellParas(lines.length ? lines : [''], lines.length ? marks[side] : null) + grid + b);
    });
  });
  const closeAddr = baseRow + rows.length;
  const closeXml = closeRow.xml.replace(/rowAddr="\d+"/g, `rowAddr="${closeAddr}"`);
  const tableStart = trs[0].index, tableEnd = closeRow.index + closeRow.xml.length;
  let out = xml.slice(0, tableStart) + headRow.xml + gapRow.xml + made.join('') + closeXml + xml.slice(tableEnd);
  out = out.replace(/(<hp:tbl\b[^>]*\browCnt=")\d+"/, `$1${rows.length + 3}"`);
  return out;
}

/**
 * 섹션을 section0부터 다시 채우고 나머지를 뺀다. 한글이 “손상된 파일”로 보지 않게 맞춰야 하는 곳:
 *   header.xml secCnt(섹션 수) · content.hpf manifest/spine · container.rdf hasPart · settings.xml 커서 위치
 *   container.xml이 가리키는 Preview/PrvText.txt는 지우지 않고 내용만 바꾼다
 */
function finalize(pkg, sections, title, previewLines, outFile) {
  const total = [...pkg.get('Contents/content.hpf').matchAll(/<opf:item id="section(\d+)"/g)].length;
  pkg.set('Contents/header.xml', pkg.get('Contents/header.xml').replace(/(<hh:head\b[^>]*\bsecCnt=")\d+"/, `$1${sections.length}"`));
  const drop = (i) => `Contents/section${i}.xml`;
  pkg.entries = pkg.entries.filter((e) => e.name !== 'Preview/PrvImage.png' && !(/^Contents\/section(\d+)\.xml$/.test(e.name) && +e.name.match(/\d+/)[0] >= sections.length));
  sections.forEach((x, i) => pkg.set(`Contents/section${i}.xml`, x));
  let hpf = pkg.get('Contents/content.hpf'), rdf = pkg.get('META-INF/container.rdf');
  for (let i = sections.length; i < total; i++) {
    hpf = hpf.replace(new RegExp(`<opf:item id="section${i}"[^>]*/>`), '').replace(new RegExp(`<opf:itemref idref="section${i}"[^>]*/>`), '');
    rdf = rdf.replace(new RegExp(`<rdf:Description rdf:about=""><ns0:hasPart [^>]*rdf:resource="${drop(i).replace('/', '\\/')}"/></rdf:Description>`), '')
      .replace(new RegExp(`<rdf:Description rdf:about="${drop(i).replace('/', '\\/')}">[\\s\\S]*?</rdf:Description>`), '');
  }
  hpf = hpf.replace(/<opf:itemref idref="section(\d+)"\s*\/>/g, '<opf:itemref idref="section$1" linear="yes"/>')
    .replace(/<opf:title>[^<]*<\/opf:title>/, () => `<opf:title>${esc(title)}</opf:title>`);
  pkg.set('Contents/content.hpf', hpf);
  pkg.set('META-INF/container.rdf', rdf);
  pkg.set('settings.xml', pkg.get('settings.xml').replace(/<ha:CaretPosition[^>]*\/>/, '<ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/>'));
  pkg.set('Preview/PrvText.txt', previewLines.join('\r\n'));
  writeHwpx(pkg, outFile);
}

const GA = '가나다라마바사아자차카타파하';

/**
 * 의안 앞장 — 조례규칙심의회 의안 꼴. 이미 있는 값(이유·주요내용·인용 법령·비용 판단)만 조립한다(AI를 새로 부르지 않음).
 *   제명 / 의안번호·제출연월일·제출자(빈칸) / 1. 제안이유(제정이유) / 2. 주요내용 가. 나. … / 3. 참고사항 가.~라.
 * @param o { mode: 'amend'|'enact', reason, mainPoints: [..], laws: [법령명], cost: 비용추계 판단(있으면 참), submitter: 기관장 직함, note: “라. 기타” 아래 확인할 것, period: { start, end } 입법예고 기간(없으면 빈칸) }
 *   regs: 규칙안(의회에 내지 않아 비용추계서를 붙이지 않는다), year: 제출연월일의 해(공고일의 해 — 없으면 올해)
 * @returns { blocks: [{ style, text }], lines(미리보기) }
 */
export const COVER_LAWS_MAX = 6; // 앞장 관계법령에 이름을 다 적는 최대 개수 (넘으면 5개 + “외 N개”)
export function billCover({ mode = 'amend', reason = '', mainPoints = [], laws = [], cost = null, submitter = '', council = false, note = '', period = null, noticeLine = true, rule = false, regulation = false, regs = false, year = kstYear() } = {}) {
  if (rule) return ruleCover({ mode, reason, mainPoints, laws, cost, regulation, note });
  const tidy = (s) => String(s ?? '').replace(/[ \t]+/g, ' ').trim();
  const why = mode === 'enact' ? '제정이유' : '제안이유';
  const B = [];
  const t = (text) => B.push({ style: 'text', text });
  const hd = (text) => B.push({ style: 'head', text }); // 제목 — 다음 문단과 함께 둔다(24차 D9)
  const i = (text) => B.push({ style: 'indent', text });
  const blank = () => B.push({ style: 'blank', text: '' });
  // 의안번호·제출연월일·제출자 — 한글 파일에서는 오른쪽 위 2열 표(24차 D43), 미리 보기 글은 한 줄씩
  const meta = (label, value) => B.push({ style: 'meta', label, value, text: `${label}  ${value}` });
  // 의회 소관 조례는 의원이 발의한다 — 제명 부제로 대표발의 의원, 발의자는 발의·찬성 의원을 나눠(지방자치법 제76조④, 24차 L10)
  if (council) B.push({ style: 'center', text: '(○○○ 의원 대표발의)' });
  // 제명 바로 아래 빈 줄은 두지 않는다 — 예시 의안(관계법령 1개)에서 “라. 기타” 한 줄이 둘째 쪽으로 넘어가던 것(18차 V2)
  meta('의안번호', '제      호');
  meta(council ? '발의연월일' : '제출연월일', `${year}.    .    .`);
  if (council) meta('발  의  자', '○○○ 의원 외 ○명(○명 찬성)');
  else meta('제  출  자', submitter || '○○○장');
  blank();
  hd(`1. ${why}`);
  const paras = String(reason ?? '').split(/\n+/).map(tidy).filter(Boolean);
  // 이유 문단은 “가.”처럼 번호가 없어 내어쓰지 않는다(둘째 줄이 들여써져 어색하던 것)
  if (paras.length) paras.forEach((p) => t(p)); else t(`(${why})`);
  blank();
  hd('2. 주요내용');
  // 이미 “가.”·“1.”로 시작하면 번호를 겹쳐 달지 않는다. 끝의 “(안 제N조)”는 그대로 둔다
  const points = mainPoints.map(tidy).filter(Boolean).map(unnumber);
  if (points.length) points.forEach((p, k) => i(`${GA[k] ?? '-'}. ${p}`)); else i('(주요내용)');
  blank();
  hd('3. 참고사항');
  const names = [...new Set(laws.map(tidy).filter(Boolean))];
  // 많으면 앞의 몇 개만 적고 “외 N개” — 의안 첫 쪽에 수십 개가 늘어서지 않게
  const shown = names.length > COVER_LAWS_MAX ? names.slice(0, COVER_LAWS_MAX - 1) : names;
  i(`가. 관계법령: ${names.length ? shown.map((n) => `「${n}」`).join(', ') + (shown.length < names.length ? ` 외 ${names.length - shown.length}개` : '') : '해당 없음'}`);
  // 비용 낱말만으로 첨부를 단정하지 않는다 — 기관 조례의 작성 제외 기준(대전: 연평균 1억원 미만 등)이면 미첨부 사유서(24차 L13)
  i(`나. 예산조치: ${cost ? (regs ? '비용 수반 여부 확인' : '비용추계서(또는 미첨부 사유서) 첨부(확인)') : '별도 조치 필요 없음(확인)'}`);
  i('다. 합의사항: ');
  // 공고일을 주면 예고문과 같은 기간(period: { start, end } — buildNotice의 start·deadline)으로 채운다(24차 L15)
  // 훈령·예규는 입법예고 대상이 아니라 예고 기간 줄을 뺀다(noticeLine false)
  if (noticeLine) i(`라. 기타: 입법예고 기간(${period?.start && period?.end ? `${period.start} ~ ${period.end}` : '    .    .    . ~     .    .    .'})`);
  if (note) i(`   ※ ${tidy(note)}`); // 결재 전에 확인할 것 — 같은 제명의 현행 조례 등(24차 L1)
  return { year, blocks: fitCover(B, council), lines: B.map((b) => b.text) };
}

/**
 * 주요내용 한 줄을 “…함(안 제N조).” 꼴로 — 이미 “다”나 명사형 어미 ㅁ(함·임·음·됨·옮김·바꿈·둠 …)으로 끝나면 덧붙이지 않는다
 * (“옮김함”처럼 겹치던 일, 2026. 12. 11.) ㅁ으로 끝나는 보통 명사(시험·보험·사람·이름 …)는 예외로 “함”을 붙인다
 */
const NOUN_M = /(?:시험|보험|체험|경험|사람|이름|처음|요점|거점|기점|중점)$/;
const endsM = (s) => { const c = s.charCodeAt(s.length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 === 16; };
export function hamPoint(p) {
  let s = String(p ?? '').trim().replace(/[.。]\s*$/, '');
  const ref = s.match(/\s*(\((?:안|현행)\s[^()]*(?:\([^()]*\)[^()]*)*\))$/);
  if (ref) s = s.slice(0, ref.index).replace(/[.。]\s*$/, '');
  if (s && !/다$/.test(s) && !(endsM(s) && !NOUN_M.test(s))) s += '함';
  return `${s}${ref ? ref[1] : ''}.`;
}

/**
 * 훈령·예규(학칙 포함) 앞장 — 인재개발원 학칙·훈령 실제 개정안 꼴(2026. 12. 8. 참고자료 비교).
 *   의안번호 표 없이 1. 개정이유 / 2. 주요내용(…함.) / 3. 참고사항 가.~라.(라. 기타 1)~6))
 *   예산·규제는 판단이 있으면 단정하지 않고 확인으로 둔다(놓침 금지)
 */
function ruleCover({ mode, reason, mainPoints, laws, cost, regulation, note }) {
  const tidy = (s) => String(s ?? '').replace(/[ \t]+/g, ' ').trim();
  const why = mode === 'enact' ? '제정이유' : '개정이유';
  const B = [];
  const t = (text) => B.push({ style: 'text', text });
  const hd = (text) => B.push({ style: 'head', text });
  const i = (text) => B.push({ style: 'indent', text });
  const blank = () => B.push({ style: 'blank', text: '' });
  hd(`1. ${why}`);
  const paras = String(reason ?? '').split(/\n+/).map(tidy).filter(Boolean);
  if (paras.length) paras.forEach((p) => t(p)); else t(`(${why})`);
  blank();
  hd('2. 주요내용');
  const points = mainPoints.map(tidy).filter(Boolean).map(unnumber);
  if (points.length) points.forEach((p, k) => i(`${GA[k] ?? '-'}. ${hamPoint(p)}`)); else i('(주요내용)');
  blank();
  hd('3. 참고사항');
  const names = [...new Set(laws.map(tidy).filter(Boolean))];
  const shown = names.length > COVER_LAWS_MAX ? names.slice(0, COVER_LAWS_MAX - 1) : names;
  i(`가. 관계법령 : ${names.length ? shown.map((n) => `「${n}」`).join(', ') + (shown.length < names.length ? ` 외 ${names.length - shown.length}개` : '') : '해당 없음'}`);
  i(`나. 예산조치 : ${cost ? '비용 수반 여부 확인' : '별도조치 필요 없음'}`);
  i('다. 합    의 : 해당 없음');
  i('라. 기    타');
  const etc = [
    ...(mode === 'enact' ? [] : ['신ㆍ구조문대비표 : 별첨']),
    `규제심사 : ${regulation ? '규제 신설ㆍ강화 해당 여부 확인' : '규제 신설ㆍ강화 등 없음'}`,
    '부패영향평가 : 해당 없음', '성별영향평가 : 해당 없음', '자치영향평가 : 해당 없음', '행정예고 : 해당 없음',
  ];
  etc.forEach((x, k) => i(`   ${k + 1}) ${x}`));
  if (note) i(`   ※ ${tidy(note)}`);
  return { blocks: fitCover(B, false, 3), lines: B.map((b) => b.text) }; // 의안번호 표(3줄)가 없어 세 줄 더 든다
}

// 앞장 한 쪽에 드는 줄 수 — 의안번호 표 아래, 제명 한 줄일 때(32차 뒤 대전 정비안 26건 한글 실측으로 맞춤)
const COVER_PAGE_LINES = 14;
// 어절 단위로 줄을 바꿔 센 줄 수 — 한글·「」·“” 등은 1칸, 숫자·영문·문장부호는 0.55칸, 띄어쓰기 0.3칸, 한 줄 32칸(들여 쓴 줄은 29칸 — 낫표·화살표가 든 긴 주요내용 줄이 한 줄 적게 세어지던 것, 33차 2-1)
// (띄어쓰기를 넓게 잡으면 빈칸 많은 “라. 기타: 입법예고 기간(    .    .    . ~ …)”이 두 줄로 세어져 한 쪽에 드는 앞장까지 손댄다)
function coverLines(text, width) {
  const w = (c) => (/[ㄱ-힝「」『』“”·ㆍ→∼]/.test(c) ? 1 : 0.55);
  let n = 1, cur = 0;
  for (const word of String(text).split(' ')) {
    const len = [...word].reduce((a, c) => a + w(c), 0);
    if (cur && cur + 0.3 + len > width) { n++; cur = len; } else cur += (cur ? 0.3 : 0) + len;
  }
  return n;
}
/**
 * 앞장이 몇 줄만 넘쳐 둘째 쪽에 “라. 기타” 한두 줄만 남던 것(정비안 26건 중 16건) —
 *   조금 넘치면 항목 사이 빈 줄을 빼 한 쪽에, 그보다 더 넘치면 “3. 참고사항”을 통째로 둘째 쪽에.
 *   원래 여러 쪽인 긴 앞장(제정안 등)은 그대로 둔다. 줄 수는 어림(실측과 ±1줄)
 */
function fitCover(B, council, extra = 0) {
  const L = B.reduce((n, b) => n + (b.style === 'meta' ? 0 : b.style === 'blank' ? 1 : coverLines(b.text, b.style === 'indent' ? 29 : 32)), 0);
  const room = COVER_PAGE_LINES + extra - (council ? 1 : 0); // 의회 소관은 발의자 줄이 하나 더(부제는 L에 셈)
  const gaps = B.filter((b) => b.style === 'blank').length;
  if (L <= room) return B;
  if (L - gaps <= room) return B.filter((b) => b.style !== 'blank');
  if (L <= room + 8) return B.map((b) => (b.style === 'head' && /^3\. 참고사항/.test(b.text) ? { ...b, pageBreak: true } : b));
  return B;
}

/**
 * 글에서 「」로 인용한 상위 법령 이름 (앞장 “관계법령”용) — 조례·자치단체 규칙·규정(「대전광역시 … 규칙」)은 뺀다.
 * 대통령령 “○○ 규정”(「공무원 여비 규정」)도 넣는다
 * @param texts 글 배열
 */
export function upperLawNames(texts) {
  const out = [];
  for (const t of texts) {
    for (const m of String(t ?? '').matchAll(/「([^「」]{2,80})」/g)) {
      const n = m[1].replace(/&#8231;/g, 'ㆍ').replace(/\s+/g, ' ').trim();
      // 「제주특별자치도 설치 및 … 특별법」은 법률이므로 기관 이름으로 시작해도 “규칙”으로 끝날 때만 뺀다
      if (!/(?:법|법률|령|규칙|규정)$/.test(n) || /조례/.test(n) || (/(?:규칙|규정)$/.test(n) &&/^[가-힣]+(?:특별시|광역시|특별자치시|특별자치도|도|시|군|구)(?:\s|$)/.test(n))) continue;
      if (!out.includes(n)) out.push(n);
    }
  }
  return out;
}

/**
 * 공통 준비 — 제목 글자 모양 맞추기 + 본문 문단을 어절 단위 줄 나눔으로(24차 D8). 대비표 칸(section2)의 문단 모양은 그대로
 * @returns { pkg, fit, header }
 */
export { prepare as prepareNotice };
function prepare(title) {
  const pkg = readHwpx(TEMPLATE);
  const sec1 = pkg.get('Contents/section1.xml');
  const fit = fitTitle(pkg.get('Contents/header.xml'), sec1, title);
  let header = wordBreak(fit.header, paraIdsOf(sec1));
  // 별지 서식 칸 안 문단 — 날짜ㆍ서명 줄은 오른쪽, 그 밖은 왼쪽(대비표 데이터 칸 문단을 복제, 들여쓰기 없이)
  const sec2 = pkg.get('Contents/section2.xml');
  const tbl = sec2.slice(sec2.indexOf('<hp:tbl'));
  const dataPara = [...tbl.matchAll(/<hp:tr>[\s\S]*?<\/hp:tr>/g)][2]?.[0].match(/<hp:p [^>]*paraPrIDRef="(\d+)"/)?.[1];
  const formPara = {};
  if (dataPara) for (const [k, h] of [['left', 'LEFT'], ['right', 'RIGHT'], ['center', 'CENTER']]) {
    const c = cloneStyle(header, 'paraPr', 'paraProperties', dataPara, (x) => x.replace(/<hh:align horizontal="\w+"/, `<hh:align horizontal="${h}"`).replace(/(<hc:(?:intent|left|right) value=")-?\d+"/g, '$10"'));
    header = c.header; formPara[k] = c.id;
  }
  // 별지 머리 줄(“■ 법규 이름 [별지 제1호서식] <신설 …>”)은 작은 글자 9pt로 한 줄에 — 법제처 서식 관행
  const lastRun = [...sec1.matchAll(/<hp:run charPrIDRef="(\d+)"/g)].at(-1)?.[1];
  if (lastRun) { const c = cloneStyle(header, 'charPr', 'charProperties', lastRun, (x) => x.replace(/height="\d+"/, 'height="900"')); header = c.header; formPara.headChar = c.id; }
  // AI 초안 표시 줄 — 지시문 글자를 복제해 빨간(#C00000) 굵은 글자로
  const instChar = topParagraphs(sec1).find((p, i, ps) => i > 0 && /일부를 다음과 같이 개정한다/.test(textOf(ps[i - 1].xml)))?.xml.match(/charPrIDRef="(\d+)"/)?.[1];
  if (instChar) { const c = cloneStyle(header, 'charPr', 'charProperties', instChar, (x) => x.replace(/textColor="#[0-9A-Fa-f]{6}"/, 'textColor="#C00000"').replace(/(?<!<hh:bold\/>)<hh:underline/, '<hh:bold/><hh:underline')); header = c.header; pkg.warnChar = c.id; }
  pkg.set('Contents/header.xml', header);
  return { pkg, fit, formPara };
}

/** 안(section1) 틀에서 지시문 문단 모양 id — 앞장 제목(“1. 제안이유”)이 이 모양에 “다음 문단과 함께 두기”를 더해 쓴다 */
function instParaId(sec1) {
  const ps = topParagraphs(sec1);
  const i = ps.findIndex((p) => /일부를 다음과 같이 개정한다/.test(textOf(p.xml)));
  return ps[i + 1].xml.match(/paraPrIDRef="(\d+)"/)[1];
}

/**
 * 앞장 구역 — 안(section1) 틀에 제명과 앞장 글을 채운다(글자·문단 모양은 틀에 있는 것). 공포번호 줄은 비운다
 *   의안번호·제출연월일·제출자(meta)는 오른쪽 위 2열 표로(24차 D43), 제목 문단은 다음 문단과 함께 둔다(24차 D9)
 */
function coverSection(pkg, doc, titleCharId) {
  const sec1 = pkg.get('Contents/section1.xml'), sec2 = pkg.get('Contents/section2.xml');
  let header = pkg.get('Contents/header.xml');
  const kwn = keepWithNext(header, instParaId(sec1));
  header = kwn.header;
  const blocks = doc.cover.blocks;
  const meta = blocks.filter((b) => b.style === 'meta');
  let out = blocks;
  if (meta.length) {
    const dataChar = sec2.slice(sec2.indexOf('<hp:tbl')).match(/<hp:tr>[\s\S]*?<\/hp:tr>[\s\S]*?<hp:tr>[\s\S]*?<\/hp:tr>[\s\S]*?charPrIDRef="(\d+)"/)?.[1] ?? '14';
    const st = addTableStyles(header, dataChar);
    header = st.header;
    const table = tableParagraph(sec2, meta.map((b) => [b.label, b.value]), { widths: [1, 1.45], width: 21000, align: 'RIGHT', rowHeight: 1000, noHeader: true, style: (r, c) => ({ para: c === 0 ? st.center : st.left, fill: c === 0 ? st.headFill : undefined }) });
    const at = blocks.indexOf(meta[0]);
    out = [...blocks.slice(0, at).filter((b) => b.style !== 'meta'), { xml: table }, ...blocks.slice(at).filter((b) => b.style !== 'meta')];
  }
  pkg.set('Contents/header.xml', header);
  return continuousPages(buildSection1(sec1, { title: doc.title, numberLine: '', titleCharId, blocks: out, headPara: kwn.id, warnChar: pkg.warnChar }));
}
const coverPreview = (doc) => (doc.cover ? [doc.title, ...doc.cover.lines, ''] : []);

/**
 * 개정안: [의안 앞장] + 안(번호·제목·개정문·부칙·새 별표) + 신·구조문대비표
 * 앞장은 맨 앞 새 구역 — 틀(templates/amend-template.hwpx)에 구역이 셋(표지·안·대비표) 있으므로 섹션 파일·manifest·spine·
 * container.rdf 항목을 새로 만들지 않고 이미 있는 section0~2를 채운다. secCnt는 finalize가 구역 수로 맞춘다.
 * 대비표의 바뀐 부분은 밑줄(24차 D4·L7) — 표 데이터 칸 글자 모양에 밑줄을 더한 모양을 새로 둔다
 * @param doc { title, numberLine, amendLines, addenda, compareRows, annexPages?: [{ label, title, rows: [[칸]] }], cover?: billCover() 결과 }
 */
export function writeAmendHwpx(outFile, doc) {
  const { pkg, fit, sections, preview } = amendParts(doc);
  const all = doc.cover ? [coverSection(pkg, doc, fit.charId), ...sections] : sections;
  // 훈령·예규: 대비표 뒤 새 쪽에 관계법령(doc.tail — daejeon-notice.js relatedTail)
  if (doc.tail) all[all.length - 1] = all.at(-1).replace(/<\/hs:sec>\s*$/, () => `${doc.tail.build(pkg)}</hs:sec>`);
  finalize(pkg, all, doc.title, [...coverPreview(doc), ...preview, ...(doc.tail?.lines ?? [])], outFile);
}

/**
 * 대비표를 조마다 한 칸으로 묶는다 — 훈령·예규(실제 인재개발원 학칙·훈령 개정안 대비표는 한 조가 한 칸, 2026. 12. 8. 사용자 결정)
 *   행마다 밑줄 범위를 먼저 구해 함께 잇는다(premarks). 별표 표가 든 행·별표·별지 행은 묶지 않는다
 */
export function joRows(rows) {
  const out = [];
  const starts = (r) => [r[0]?.[0], r[1]?.[0]].some((l) => /^\s*(?:제\d+조|\[?별[표지])/.test(l ?? ''));
  let cur = null;
  for (const r of rows) {
    if (r.annexGrid || r.inAnnexTable) { out.push(r); cur = null; continue; }
    const m = compareMarks(r[0], r[1], r.marks);
    if (!cur || starts(r)) {
      cur = [[...r[0]], [...r[1]]];
      Object.defineProperty(cur, 'premarks', { value: { old: [...m.old], new: [...m.new] }, enumerable: false });
      out.push(cur);
      continue;
    }
    cur[0].push(...r[0]); cur[1].push(...r[1]);
    cur.premarks.old.push(...m.old); cur.premarks.new.push(...m.new);
  }
  return out;
}
/** 대비표 구역에서 제목 문단들과 머리행만 고친다(첫 머리행 끝까지) */
function tightHead(sec2, tighten) {
  const end = sec2.indexOf('</hp:tr>');
  return tighten(sec2.slice(0, end)) + sec2.slice(end);
}
/** 개정안의 안·대비표 구역 — 대전광역시 본청 입법예고문(daejeon-notice.js)이 같은 내용을 그대로 싣는다 */
export function amendParts(doc) {
  const { pkg, fit, formPara } = prepare(doc.title);
  const sec2 = pkg.get('Contents/section2.xml');
  const dataChar = sec2.slice(sec2.indexOf('<hp:tbl')).match(/<hp:tr>[\s\S]*?<\/hp:tr>[\s\S]*?<hp:tr>[\s\S]*?<\/hp:tr>[\s\S]*?charPrIDRef="(\d+)"/)?.[1] ?? '14';
  // 대비표 칸: 한글은 글자 단위 그대로(좁은 칸), 숫자·영문만 붙여 “2/0,000원”처럼 갈리지 않게(24차 D1)
  const ul = underlineChar(wordBreak(pkg.get('Contents/header.xml'), paraIdsOf(sec2), true), dataChar);
  // 대비표 칸 안의 별표 표: 별지 별표와 같은 작은 글자(ANNEX_FONT)·가운데 문단·회색 머리행, 바뀐 낱말은 작은 글자 밑줄
  const small = cloneStyle(ul.header, 'charPr', 'charProperties', dataChar, (x) => x.replace(/height="\d+"/, `height="${ANNEX_FONT}"`));
  const smallUl = underlineChar(small.header, small.id);
  const st = addTableStyles(smallUl.header, small.id);
  let hdr = wordBreak(st.header, [st.left, st.center], true);
  // 줄표 줄 문단 모양 — 대비표 칸 문단 모양마다 영문도 글자 단위로 나누는 짝을 하나씩 만든다(buildSection2 dashed).
  //   양쪽 맞춤이면 줄 끝 남는 폭이 “③” 뒤 빈칸 하나에 몰려 벌어지므로 왼쪽 맞춤(한글 실측 2026. 12. 10.)
  const dashPara = {};
  for (const id of new Set(paraIdsOf(sec2))) { const c = cloneStyle(hdr, 'paraPr', 'paraProperties', id, (x) => x.replace(/breakLatinWord="\w+"/, 'breakLatinWord="BREAK_WORD"').replace('<hh:align horizontal="JUSTIFY"', '<hh:align horizontal="LEFT"')); hdr = c.header; dashPara[id] = c.id; }
  pkg.set('Contents/header.xml', hdr);
  const gridStyle = { char: small.id, ul: smallUl.id, center: st.center, headFill: st.headFill };
  const diagStyle = { back: st.diagBack, slash: st.diagSlash, left: st.diagLeft, right: st.diagRight };
  const annexPages = (doc.annexPages ?? []).map((a) => (a.table?.layout ? { ...a, table: { ...a.table, diagStyle } } : a.tables ? { ...a, tables: a.tables.map((t) => (t.table?.layout ? { ...t, table: { ...t.table, diagStyle } } : t)) } : a));
  const bill = continuousPages(buildSection1(pkg.get('Contents/section1.xml'), { ...doc, year: doc.cover?.year ?? doc.year, annexPages, titleCharId: fit.charId, sec2, formPara }));
  // 제목 “신ㆍ구조문대비표”와 머리행은 줄 간격 160% — 실제 공고본 8건 가운데 5건(대전 본청ㆍ서구ㆍ서울ㆍ세종ㆍ청주, 2026. 12. 25. 실측). 데이터 칸(180%)은 그대로
  const headIds = new Set(topParagraphs(sec2).filter((p) => !/<hp:tbl/.test(p.xml)).map((p) => p.xml.match(/paraPrIDRef="(\d+)"/)[1]).concat(sec2.match(/<hp:tr>[\s\S]*?<\/hp:tr>/)[0].match(/paraPrIDRef="(\d+)"/)[1]));
  const tight = {};
  for (const id of headIds) { const c = cloneStyle(pkg.get('Contents/header.xml'), 'paraPr', 'paraProperties', id, (x) => x.replace(/(<hh:lineSpacing type="PERCENT" value=")\d+"/g, '$1160"')); pkg.set('Contents/header.xml', c.header); tight[id] = c.id; }
  const tighten = (x) => x.replace(/paraPrIDRef="(\d+)"/g, (m, id) => (tight[id] ? `paraPrIDRef="${tight[id]}"` : m));
  const table = continuousPages(buildSection2(tightHead(sec2, tighten), doc.perJo ? joRows(doc.compareRows) : doc.compareRows, ul.id, gridStyle, dashPara));
  const annexPreview = (doc.annexPages ?? []).flatMap((a) => (a.form ? ['', `■ ${a.lawName ?? ''} [${a.label}]`.replace('  ', ' '), a.title, ...(a.blocks ?? []).flatMap((b) => (b.rows ? b.rows.map((r) => r.join(' | ')) : [b.text]))] : ['', `[${a.label}]`, a.title, ...a.rows.map((r) => r.join(' | '))]));
  return { pkg, fit, sections: [bill, table], preview: [doc.numberLine, doc.title, '', ...doc.amendLines, '', '부      칙', ...doc.addenda, ...annexPreview] };
}

/**
 * 제정안: [의안 앞장] + 안(번호·제명·조문·부칙)
 * @param doc { title, numberLine, lines(조문 줄: 조는 들여쓰지 않고 항·호는 두 칸 들여씀), addenda, cover?: billCover() 결과,
 *   firstIsHead?: 첫 줄이 “○○ 전부를 다음과 같이 개정한다.”(전부개정안),
 *   nameLine?: 전부개정안에서 개정문 바로 아래 가운데 줄로 쓰는 새 제명(시·군 전부개정안 11건 모두 이 꼴, 이름이 같아도 씀) }
 */
export function writeEnactHwpx(outFile, doc) {
  const { pkg, fit, sections, preview } = enactParts(doc);
  finalize(pkg, doc.cover ? [coverSection(pkg, doc, fit.charId), ...sections] : sections, doc.title, [...coverPreview(doc), ...preview], outFile);
}
/** 제정안의 안 구역 (대전광역시 본청 입법예고문이 그대로 싣는다) */
export function enactParts(doc) {
  const { pkg, fit, formPara } = prepare(doc.title);
  const bill = continuousPages(buildSection1(pkg.get('Contents/section1.xml'), { title: doc.title, numberLine: doc.numberLine, amendLines: doc.lines, addenda: doc.addenda, year: doc.cover?.year, titleCharId: fit.charId, firstIsHead: !!doc.firstIsHead, nameLine: doc.firstIsHead ? doc.nameLine ?? null : null, annexPages: doc.annexPages ?? [], sec2: pkg.get('Contents/section2.xml'), formPara }));
  const shown = doc.firstIsHead && doc.nameLine ? [doc.lines[0], doc.nameLine, ...doc.lines.slice(1)] : doc.lines;
  // 별표ㆍ별지 쪽(제정은 <신설> 표시 없이 — src/enact/annex-pages.js)
  const annexPreview = (doc.annexPages ?? []).flatMap((a) => (a.form ? ['', `■ ${a.lawName ?? ''} [${a.label}]`.replace('  ', ' '), a.title, ...(a.blocks ?? []).flatMap((x) => (x.rows ? x.rows.map((r) => r.join(' | ')) : [x.text]))] : ['', `[${a.label}]`, a.title, ...a.rows.map((r) => r.join(' | '))]));
  return { pkg, fit, sections: [bill], preview: [doc.numberLine, doc.title, '', ...shown, '', '부      칙', ...doc.addenda, ...annexPreview] };
}

/**
 * 표에 쓸 모양을 header.xml에 덧붙인다 (기존 모양을 복제해 일부만 바꿈 — 한글이 모르는 요소를 만들지 않게)
 *   left/center: 들여쓰기 없는 문단(줄 간격 160%) · headFill: 회색 바탕 · warnFill: 노란 바탕 · warnChar: 빨간 굵은 글자
 * @returns { header, left, center, headFill, warnFill, warnChar }
 */
function addTableStyles(header, dataChar) {
  const nextId = (tag) => Math.max(...[...header.matchAll(new RegExp(`<hh:${tag} id="(\\d+)"`, 'g'))].map((m) => +m[1])) + 1;
  const grab = (tag, id) => header.match(new RegExp(`<hh:${tag} id="${id}"[\\s\\S]*?</hh:${tag}>`))[0];
  const append = (listTag, tag, xml) => {
    header = header.replace(new RegExp(`(<hh:${listTag} itemCnt=")(\\d+)(")`), (_, a, n, b) => `${a}${+n + 1}${b}`)
      .replace(`</hh:${listTag}>`, `${xml}</hh:${listTag}>`);
  };
  // 문단: 표 머리 칸 문단(가운데·들여쓰기 0)을 바탕으로
  const basePara = grab('paraPr', 20).replace(/<hh:lineSpacing type="PERCENT" value="\d+"/g, '<hh:lineSpacing type="PERCENT" value="160"');
  const left = nextId('paraPr');
  append('paraProperties', 'paraPr', basePara.replace(/id="20"/, `id="${left}"`).replace(/horizontal="CENTER"/, 'horizontal="LEFT"'));
  const right = nextId('paraPr');
  append('paraProperties', 'paraPr', basePara.replace(/id="20"/, `id="${right}"`).replace(/horizontal="CENTER"/, 'horizontal="RIGHT"'));
  // 대각선 칸 글: 선으로 나뉜 삼각형 가운데 쪽으로 — 오른쪽 줄은 오른쪽 여백, 왼쪽 줄은 왼쪽 여백(약 5mm)
  const diagRight = nextId('paraPr');
  append('paraProperties', 'paraPr', basePara.replace(/id="20"/, `id="${diagRight}"`).replace(/horizontal="CENTER"/, 'horizontal="RIGHT"').replace(/<hc:right value="0"/g, '<hc:right value="1400"'));
  const diagLeft = nextId('paraPr');
  append('paraProperties', 'paraPr', basePara.replace(/id="20"/, `id="${diagLeft}"`).replace(/horizontal="CENTER"/, 'horizontal="LEFT"').replace(/<hc:left value="0"/g, '<hc:left value="1400"'));
  const center = nextId('paraPr');
  append('paraProperties', 'paraPr', basePara.replace(/id="20"/, `id="${center}"`));
  // 바탕색: 사방 선 테두리(15)에 채우기를 더한다
  const fill = (color) => {
    const id = nextId('borderFill');
    append('borderFills', 'borderFill', grab('borderFill', 15).replace(/id="15"/, `id="${id}"`)
      .replace('</hh:borderFill>', `<hc:fillBrush><hc:winBrush faceColor="${color}" hatchColor="#999999" alpha="0"/></hc:fillBrush></hh:borderFill>`));
    return id;
  };
  const headFill = fill('#E7E6E6'), warnFill = fill('#FFF2CC');
  // 대각선 칸: 사방 선 테두리(15)에 ＼(backSlash) 또는 ／(slash) 선
  const diag = (tag) => { const id = nextId('borderFill'); append('borderFills', 'borderFill', grab('borderFill', 15).replace(/id="15"/, `id="${id}"`).replace(new RegExp(`<hh:${tag} type="NONE"`), `<hh:${tag} type="CENTER"`).replace('</hh:borderFill>', '<hh:diagonal type="SOLID" width="0.12 mm" color="#000000"/></hh:borderFill>')); return id; };
  const diagBack = diag('backSlash'), diagSlash = diag('slash');
  const warnChar = nextId('charPr');
  // 빨간 글자는 표 데이터 칸이 실제로 쓰는 글자 모양을 복제한다 (템플릿 15번은 1pt라 쓰면 글자가 안 보인다)
  append('charProperties', 'charPr', grab('charPr', dataChar).replace(new RegExp(`id="${dataChar}"`), `id="${warnChar}"`).replace(/textColor="#[0-9A-Fa-f]{6}"/, 'textColor="#C00000"').replace(/(?<!<hh:bold\/>)<hh:underline/, '<hh:bold/><hh:underline'));
  return { header, left, right, center, headFill, warnFill, warnChar, diagBack, diagSlash, diagLeft, diagRight };
}

/**
 * 일괄개정조례안: [의안 앞장] + 안(번호·제명·제1조 목적·제2조 정비대상·부칙) + [별표] 정비대상 표 — 대비표 섹션은 없다(별표가 현행·개정을 보여 줌)
 *   별표 표는 11pt(본문 14pt면 6칸 표가 “연/번”, “·호”처럼 줄바뀜 — 24차 D6), 머리행은 다음 쪽에서 되풀이(D5),
 *   노란 줄이 있으면 파일 이름에 _검토필요(runBulk, D44 — 한글 “숨은 설명”을 넣으면 한글에서 열기가 멈춰 쓰지 않음, 10. 26. 실측)
 * @param doc { title, numberLine, lines, addenda, annex: { label, title, rows }, cover?: billCover() 결과 }
 */
export const ANNEX_FONT = 1100; // 별표 표 글자 크기(1/100pt)
export function writeBulkHwpx(outFile, doc) {
  const { pkg, fit, sections, preview } = bulkParts(doc);
  finalize(pkg, doc.cover ? [coverSection(pkg, doc, fit.charId), ...sections] : sections, doc.title, [...coverPreview(doc), ...preview], outFile);
}
/** 일괄개정안의 안·별표 구역 (대전광역시 본청 입법예고문이 그대로 싣는다) */
export function bulkParts(doc) {
  const { pkg, fit } = prepare(doc.title);
  const sec2 = pkg.get('Contents/section2.xml');
  const trs = [...sec2.slice(sec2.indexOf('<hp:tbl')).matchAll(/<hp:tr>[\s\S]*?<\/hp:tr>/g)].map((m) => m[0]);
  const dataChar = (trs[2] ?? trs[0]).match(/charPrIDRef="(\d+)"/)[1];
  // 별표 글자: 데이터 칸 글자 모양을 11pt로 복제 (빨간 글자도 이것을 바탕으로)
  const small = cloneStyle(pkg.get('Contents/header.xml'), 'charPr', 'charProperties', dataChar, (x) => x.replace(/height="\d+"/, `height="${ANNEX_FONT}"`));
  const st = addTableStyles(small.header, small.id);
  pkg.set('Contents/header.xml', wordBreak(st.header, [st.left, st.center], true));
  // 별표 표 모양: 칸 너비 비율, 머리 행 회색·가운데, 연번 가운데, 나머지 왼쪽 맞춤(들여쓰기 없음),
  // “확인 필요” 행은 노란 바탕 + 비고 빨간 글자 — 담당자가 한눈에 보게
  const warn = doc.annex.warn ?? [];
  const last = doc.annex.rows[0].length - 1;
  const style = (r, c) => {
    if (r === 0) return { para: st.center, fill: st.headFill, char: small.id };
    const w = warn[r - 1];
    return { para: c === 0 ? st.center : st.left, fill: w ? st.warnFill : undefined, char: w && c === last ? st.warnChar : small.id };
  };
  const annex = { ...doc.annex, isNew: true, table: { widths: doc.annex.widths, style, rowHeight: 800 } };
  const bill = continuousPages(buildSection1(pkg.get('Contents/section1.xml'), { title: doc.title, numberLine: doc.numberLine, amendLines: doc.lines, addenda: doc.addenda, titleCharId: fit.charId, firstIsHead: false, annexPages: [annex], sec2 }));
  return { pkg, fit, sections: [bill], preview: [doc.numberLine, doc.title, '', ...doc.lines, '', '부      칙', ...doc.addenda, '', `[${annex.label}]`, annex.title, ...annex.rows.map((r) => r.join(' | ')), ...(annex.notes ?? [])] };
}

// 대전광역시 본청 입법예고문(daejeon-notice.js)이 같은 틀·같은 조립 함수를 쓴다
export { topParagraphs, textOf, styleOf, cloneStyle, tableParagraph, buildSection1, finalize, addTableStyles, continuousPages };

/**
 * 입법예고문: 공고 번호·제목 + 본문 블록 한 섹션
 *   줄 나눔은 어절 단위(24차 D8). “(전화 …)”만 있는 줄은 앞줄(의견 제출할 곳)에 이어 쓴다
 * @param doc { numberLine, title, blocks: [{ style: 'text'|'indent'|'center'|'blank', text }], lines(미리보기) }
 */
export function writeNoticeHwpx(outFile, doc) {
  const { pkg, fit } = prepare(doc.title);
  const blocks = [];
  for (const b of doc.blocks ?? []) {
    const prev = blocks.at(-1);
    if (prev && /^\s*\(전화[^()]*\)\s*$/.test(b.text ?? '') && prev.text) { blocks[blocks.length - 1] = { ...prev, text: `${prev.text.replace(/\s+$/, '')}${b.text.trim()}` }; continue; }
    blocks.push(b);
  }
  const sec = continuousPages(buildSection1(pkg.get('Contents/section1.xml'), { title: doc.title, numberLine: doc.numberLine, titleCharId: fit.charId, blocks, warnChar: pkg.warnChar }));
  finalize(pkg, [sec], doc.title, doc.lines, outFile);
}
