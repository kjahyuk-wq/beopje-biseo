/**
 * 대전광역시 본청 입법예고문 한글 파일 — 본청이 실제로 올리는 꼴대로 한 파일에 모두 싣는다.
 *   구역 1: “입 법 예 고” + 테두리 상자(공고문) → 새 쪽: 의안(제명 · 의안번호 표 · 1. 제안이유 2. 주요내용 3. 참고사항)
 *   구역 2: 안(“대전광역시 조례 제 호” · 제명 · 본문 · 부칙 [· 별표])
 *   구역 3: 신ㆍ구조문대비표(개정안만) → 새 쪽: “관계법령” 상자 + □ 법령명 + 인용 조문
 * 안·대비표는 개정안 한글 파일과 같은 함수(amendParts 등)가 만든 것을 그대로 싣는다 — 따로 내는 개정안 파일은 그대로 둔다.
 * 틀은 개정안과 같은 templates/amend-template.hwpx(구역 셋) — 본청 예고문도 같은 글꼴(한양신명조)·줄 간격·대비표 꼴이라
 * 새 틀 파일을 두지 않고 글자·문단 모양만 복제해 쓴다(실제 예고문의 담당자 이름·전화·전자우편이 저장소에 들어올 일이 없다).
 * 모양 값은 본청 실제 예고문에서 옮겼다: 상자 안 11pt·줄 간격 170%, 상자 테두리 0.4mm, 의안·관계법령 14pt·230%, 제목 15~16pt 굵게.
 * 담당자가 확인할 값(w)은 노란 바탕 빨간 글자 — 일괄개정안 별표의 “확인 필요”와 같은 약속.
 */
import { amendParts, enactParts, bulkParts, topParagraphs, textOf, styleOf, cloneStyle, tableParagraph, buildSection1, finalize, addTableStyles, continuousPages } from './amend-doc.js';
import { xmlEsc as esc } from './package.js';

const H = 'Contents/header.xml';
const BOX_WIDTH = 47600; // 공고문 상자 너비(쪽 여백 20mm일 때 글 너비 48,190에서 표 바깥 여백을 뺀 값)
const SIDE_MARGIN = 5669; // 공고문 구역의 좌우 여백 20mm (본청 예고문과 같게 — 안·대비표 구역은 틀 그대로 25mm)

/** 틀의 본문 문단(14pt·양쪽 맞춤·230%)을 바탕으로 글자·문단 모양을 필요한 만큼 복제해 쓴다 */
export function styler(pkg) {
  const ps = topParagraphs(pkg.get('Contents/section1.xml'));
  const inst = styleOf(ps[ps.findIndex((p) => /일부를 다음과 같이 개정한다/.test(textOf(p.xml))) + 1].xml);
  const basePara = inst.open.match(/paraPrIDRef="(\d+)"/)[1];
  const made = new Map();
  const clone = (key, tag, list, from, edit) => {
    if (!made.has(key)) { const r = cloneStyle(pkg.get(H), tag, list, from, edit); pkg.set(H, r.header); made.set(key, r.id); }
    return made.get(key);
  };
  /** 글자 모양 — height(1/100pt), bold, warn(확인 표시: 빨간 글자·노란 바탕), ai(AI 초안 표시: 바탕 없는 빨간 굵은 글자 — 다른 한글 파일과 같게, 2026. 12. 15.) */
  const char = ({ height = 1400, bold = false, warn = false, ai = false } = {}) => (height === 1400 && !bold && !warn && !ai ? inst.char : clone(`c${height}${bold}${warn}${ai}`, 'charPr', 'charProperties', inst.char, (x) => {
    if (ai) return x.replace(/textColor="#[0-9A-Fa-f]{6}"/, 'textColor="#C00000"').replace(/(?<!<hh:bold\/>)<hh:underline/, '<hh:bold/><hh:underline');
    x = x.replace(/height="\d+"/, `height="${height}"`);
    if (bold) x = x.replace(/(?<!<hh:bold\/>)<hh:underline/, '<hh:bold/><hh:underline');
    if (warn) x = x.replace(/textColor="#[0-9A-Fa-f]{6}"/, 'textColor="#C00000"').replace(/shadeColor="[^"]*"/, 'shadeColor="#FFFF00"');
    return x;
  }));
  /** 문단 모양 — intent(내어쓰기는 음수)·side(좌우 여백)는 옛 단위 값, 새 단위(hp:case)는 그 절반으로 함께 적는다(한글이 쓰는 꼴) */
  const para = ({ align = 'JUSTIFY', intent = 0, side = 0, line = 230, keep = false } = {}) => (align === 'JUSTIFY' && !intent && !side && line === 230 && !keep ? basePara : clone(`p${align}${intent}/${side}/${line}${keep}`, 'paraPr', 'paraProperties', basePara, (x) => {
    const set = (block, k) => block.replace(/<hc:intent value="-?\d+"/, `<hc:intent value="${Math.round(intent * k)}"`).replace(/<hc:left value="-?\d+"/, `<hc:left value="${Math.round(side * k)}"`).replace(/<hc:right value="-?\d+"/, `<hc:right value="${Math.round(side * k)}"`).replace(/(<hh:lineSpacing type="PERCENT" value=")\d+"/, `$1${line}"`);
    x = x.replace(/<hh:align horizontal="\w+"/, `<hh:align horizontal="${align}"`).replace(/<hp:case\b[\s\S]*?<\/hp:case>/, (c) => set(c, 0.5)).replace(/<hp:default>[\s\S]*?<\/hp:default>/, (c) => set(c, 1));
    return keep ? x.replace(/keepWithNext="\d"/, 'keepWithNext="1"') : x;
  }));
  /** 문단 — segs: [{ s: 글, c: 글자 모양 id }] */
  const p = (paraId, segs, { pageBreak = false } = {}) => {
    let open = inst.open.replace(/paraPrIDRef="\d+"/, `paraPrIDRef="${paraId}"`);
    if (pageBreak) open = open.replace(/pageBreak="0"/, 'pageBreak="1"');
    const runs = segs.filter((g) => g.s).map((g) => `<hp:run charPrIDRef="${g.c}"><hp:t>${esc(g.s)}</hp:t></hp:run>`).join('');
    return `${open}${runs || `<hp:run charPrIDRef="${segs[0]?.c ?? inst.char}"/>`}</hp:p>`;
  };
  return { char, para, p, clone };
}

/** 공고문 상자 — 한 칸짜리 표(테두리 0.4mm) 안에 공고번호·제목·공고 문장·1~6 항목 */
function noticeBox(pkg, S, notice) {
  const sec2 = pkg.get('Contents/section2.xml');
  const n11 = S.char({ height: 1100 }), b11 = S.char({ height: 1100, bold: true }), b12 = S.char({ height: 1200, bold: true }), w11 = S.char({ height: 1100, warn: true });
  const paraOf = {
    body: S.para({ side: 1000, line: 170 }), center: S.para({ align: 'CENTER', side: 1000, line: 170 }), sign: S.para({ align: 'CENTER', side: 1000, line: 170 }),
    reason: S.para({ side: 1000, intent: -5800, line: 170 }), point: S.para({ side: 1000, intent: -9800, line: 170 }),
    contact: S.para({ side: 1000, intent: -8000, line: 170 }), etc: S.para({ side: 1000, intent: -5000, line: 170 }),
  };
  const plain = S.para({ line: 170 });
  const inner = [
    S.p(plain, [{ s: ` ${notice.numberLine}`, c: n11 }]),
    S.p(plain, [{ s: '', c: n11 }]),
    S.p(S.para({ align: 'CENTER', line: 180 }), [{ s: notice.title, c: b12 }]),
    S.p(S.para({ align: 'CENTER', line: 170 }), [{ s: '', c: n11 }]),
    ...notice.blocks.map((b) => S.p(paraOf[b.dj] ?? paraOf.body, b.segs ? b.segs.map((g) => ({ s: g.s, c: g.w ? w11 : g.b ? b11 : n11 })) : [{ s: b.text, c: b.dj === 'sign' ? b12 : n11 }])),
  ].join('');
  const headFill = sec2.slice(sec2.indexOf('<hp:tbl')).match(/<hp:tc\b[^>]*borderFillIDRef="(\d+)"/)[1];
  const thick = S.clone('boxFill', 'borderFill', 'borderFills', headFill, (x) => x.replaceAll('width="0.12 mm"', 'width="0.4 mm"'));
  return tableParagraph(sec2, [['']], { width: BOX_WIDTH, noHeader: true, rowHeight: 2000, style: () => ({ fill: thick }) })
    .replace(/(<hp:subList\b[^>]*>)[\s\S]*?(<\/hp:subList>)/, (_, a, b) => a.replace('vertAlign="CENTER"', 'vertAlign="TOP"') + inner + b);
}

/** 의안 쪽 — 제명(새 쪽) · 의안번호 표 · 제안이유·주요내용·참고사항 */
function sheetParas(pkg, S, sheet, title, titleCharId) {
  const sec1 = pkg.get('Contents/section1.xml'), sec2 = pkg.get('Contents/section2.xml');
  const titleP = topParagraphs(sec1).find((x) => /개정/.test(textOf(x.xml)) && !/secPr/.test(x.xml));
  const titleOpen = styleOf(titleP.xml).open.replace(/pageBreak="0"/, 'pageBreak="1"');
  const out = [`${titleOpen}<hp:run charPrIDRef="${titleCharId}"><hp:t>${esc(title)}</hp:t></hp:run></hp:p>`];
  const meta = sheet.blocks.filter((b) => b.style === 'meta');
  if (meta.length) {
    // 본청 공고본 꼴(2026. 12. 25. 조례 3건 실측): 한 줄 네 칸, 너비 158mm — 의안번호ㆍ번호 칸만 테두리, 오른쪽에 제출연월일ㆍ제출자
    const dataChar = sec2.slice(sec2.indexOf('<hp:tbl')).match(/<hp:tr>[\s\S]*?<\/hp:tr>[\s\S]*?<hp:tr>[\s\S]*?<\/hp:tr>[\s\S]*?charPrIDRef="(\d+)"/)?.[1] ?? '14';
    const st = addTableStyles(pkg.get(H), dataChar);
    pkg.set(H, st.header);
    const v = (k) => meta.find((b) => b.label.replace(/\s+/g, '') === k)?.value ?? '';
    const bare = S.clone('noLine', 'borderFill', 'borderFills', st.headFill, (x) => x.replace(/<hc:fillBrush>[\s\S]*?<\/hc:fillBrush>/, '').replace(/(<hh:(?:left|right|top|bottom)Border type=")\w+"/g, '$1NONE"'));
    out.push(tableParagraph(sec2, [['의안번호', v('의안번호'), '', `제출연월일 : ${v('제출연월일')}\n제  출  자 : ${v('제출자')}`]], { widths: [27, 27, 26, 78], width: 44787, rowHeight: 2800, noHeader: true, style: (r, c) => ({ para: c < 2 ? st.center : st.left, fill: c < 2 ? undefined : bare }) }));
  }
  const n14 = S.char(), b15 = S.char({ height: 1500, bold: true }), w14 = S.char({ warn: true });
  const paraOf = { head: S.para({ keep: true }), text: S.para(), blank: S.para(), sub: S.para(), point: S.para({ intent: -2800 }), ref: S.para({ intent: -19656 }) };
  for (const b of sheet.blocks) {
    if (b.style === 'meta') continue;
    out.push(S.p(paraOf[b.style] ?? paraOf.text, b.segs ? b.segs.map((g) => ({ s: g.s, c: g.w ? w14 : n14 })) : [{ s: b.text, c: b.style === 'head' ? b15 : n14 }]));
  }
  return out;
}

/** 관계법령 — 새 쪽: 작은 상자 “관계법령” · □ 법령명 · 조문(조 제목은 굵게) · 확인 표시 줄 */
export function relatedParas(pkg, S, related) {
  const sec2 = pkg.get('Contents/section2.xml');
  const n14 = S.char(), b14 = S.char({ bold: true }), b15 = S.char({ height: 1500, bold: true }), b16 = S.char({ height: 1600, bold: true }), w14 = S.char({ warn: true });
  const plain = S.para(), art = S.para({ intent: -2944 });
  const box = tableParagraph(sec2, [['관계법령']], { width: 9138, rowHeight: 2980, style: () => ({ char: b16 }) }).replace(/pageBreak="0"/, 'pageBreak="1"')
    // 상자는 글자처럼(treatAsChar) — 떠 있는 표면 쪽 나눔이 상자에 걸리지 않아 상자만 앞 쪽 대비표 아래에 남았다(2026. 12. 15. 학칙 개정안)
    .replace(/treatAsChar="0"/, 'treatAsChar="1"');
  const out = [box, S.p(plain, [{ s: '', c: n14 }])];
  for (const law of related) {
    out.push(S.p(S.para({ keep: true }), [{ s: `□ ${law.name}`, c: b15 }]));
    for (const a of law.articles) {
      a.lines.forEach((l, k) => {
        const head = k === 0 ? l.match(/^제\d+조(?:의\d+)?(?:\([^)]*\))?/)?.[0] ?? '' : '';
        out.push(S.p(art, [{ s: head, c: b14 }, { s: l.slice(head.length), c: n14 }]));
      });
    }
    if (law.note) out.push(S.p(plain, [{ s: `  ※ ${law.note}`, c: w14 }]));
    out.push(S.p(plain, [{ s: '', c: n14 }]));
  }
  return out;
}

/** 훈령·예규 개정안 끝에 붙이는 관계법령(실제 학칙·훈령 개정안 꼴) — writeAmendHwpx의 doc.tail로 넘긴다 */
export const relatedTail = (related) => ({
  build: (pkg) => relatedParas(pkg, styler(pkg), related).join(''),
  lines: ['', '관계법령', ...related.flatMap((l) => [`□ ${l.name}`, ...l.articles.flatMap((a) => a.lines), ...(l.note ? [`※ ${l.note}`] : [])])],
});

/**
 * @param notice buildNotice() 결과(format: 'daejeon')
 * @param o {
 *   type: 'amend'|'enact'|'bulk', doc: 개정안·제정안·일괄개정안 한글 파일에 넘기는 것과 같은 doc(cover는 쓰지 않음),
 *   sheet: daejeonSheet() 결과(의안 쪽), related: relatedLaws() 결과(관계법령 발췌)
 * }
 */
export function writeDaejeonNoticeHwpx(outFile, notice, { type = 'amend', doc, sheet, related = [], aiNote = null }) {
  // 본청 예고문의 안 번호 줄은 “대전광역시 조례 제 호”처럼 띄어 쓴다(실제 예고문 21건 모두) — 개정안 파일(공포 번호 꼴 “대전광역시조례”)은 그대로
  const numberLine = String(doc.numberLine ?? '').replace(/^(\S+?)(조례|규칙)(\s+제)/, '$1 $2$3');
  const parts = (type === 'enact' ? enactParts : type === 'bulk' ? bulkParts : amendParts)({ ...doc, numberLine, year: doc.cover?.year, cover: null });
  const { pkg, fit } = parts;
  const S = styler(pkg);
  // aiNote: AI가 쓴 초안 표시(빨간 글자 한 줄) — 공고문 상자가 첫 쪽에 들어가도록 상자와 대조표 뒤에 둔다
  const blocks = [noticeBox(pkg, S, notice), ...sheetParas(pkg, S, sheet, doc.title, fit.charId), ...(aiNote ? [S.p(S.para(), [{ s: aiNote, c: S.char({ ai: true }) }])] : [])].map((xml) => ({ xml }));
  // 첫 구역: 틀의 안 구역 머리(번호 줄·빈 줄·제목·빈 줄)에서 제목만 “입 법 예 고”로 쓰고 빈 줄 둘은 뺀다(상자가 첫 쪽에 들어가게)
  let front = buildSection1(pkg.get('Contents/section1.xml'), { title: '입 법 예 고', numberLine: '', blocks });
  const ps = topParagraphs(front);
  for (const i of [3, 1]) if (!textOf(ps[i].xml).trim() && !/<hp:tbl/.test(ps[i].xml)) front = front.slice(0, ps[i].start) + front.slice(ps[i].end);
  // 쪽 여백은 본청 예고문처럼 사방 20mm(머리말·꼬리말 5mm) — 공고문 상자가 되도록 첫 쪽에 들어가게
  front = continuousPages(front).replace(/<hp:margin header="\d+" footer="\d+" gutter="(\d+)" left="\d+" right="\d+" top="\d+" bottom="\d+"\/>/, `<hp:margin header="1417" footer="1417" gutter="$1" left="${SIDE_MARGIN}" right="${SIDE_MARGIN}" top="${SIDE_MARGIN}" bottom="${SIDE_MARGIN}"/>`);
  // 마지막 구역 끝에 관계법령
  const sections = [front, ...parts.sections];
  if (related.length) sections[sections.length - 1] = sections.at(-1).replace(/<\/hs:sec>\s*$/, () => `${relatedParas(pkg, S, related).join('')}</hs:sec>`);
  const preview = [...notice.lines, '', doc.title, ...sheet.lines, ...(aiNote ? [aiNote] : []), '', ...parts.preview, ...(related.length ? ['', '관계법령', ...related.flatMap((l) => [`□ ${l.name}`, ...l.articles.flatMap((a) => a.lines), ...(l.note ? [`※ ${l.note}`] : [])])] : [])];
  finalize(pkg, sections, notice.title, preview, outFile);
}
