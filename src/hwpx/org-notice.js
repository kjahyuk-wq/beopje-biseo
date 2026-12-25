/**
 * 대전광역시 본청이 아닌 기관의 입법예고문 한글 파일 — 실제 공고본처럼 공고문 뒤에 안ㆍ신구조문대비표(와 의견서 서식)를 한 파일로 싣는다.
 *
 * 근거: 2026. 12. 25. 전국 입법예고 붙임 파일 17개(15건)의 글자 크기ㆍ줄 간격ㆍ여백을 잰 값(담당자 이름ㆍ연락처와 원본은 저장소에 두지 않는다).
 *   · 공고문과 안이 한 파일: 유성구ㆍ경기도ㆍ충청북도ㆍ세종ㆍ수원ㆍ청주ㆍ옥천ㆍ홍성 / 따로: 대전 서구, 서울(공고문은 누리집 화면)
 *   · 의견서 서식: 잰 시ㆍ군 네 곳 모두와 세종. 시ㆍ도 본청과 자치구에는 없음
 *   · 기관마다 한 건씩 잰 값이라 모양만 따르고, 글(항목 이름ㆍ차례)은 buildNotice가 만든 그대로 둔다. 글꼴도 틀의 한양신명조 그대로
 * 표에 없는 기관은 잰 값 가운데 흔한 꼴(BASE)로 쓴다.
 */
import { amendParts, enactParts, bulkParts, topParagraphs, textOf, tableParagraph, buildSection1, finalize, continuousPages } from './amend-doc.js';
import { xmlEsc as esc } from './package.js';
import { styler, relatedParas, relatedTail } from './daejeon-notice.js';
import { prepareNotice } from './amend-doc.js';
import { resolveHome } from '../home.js';
import { hasOpinionForm } from '../notice/index.js';

const MM = 283.46;
const M25 = [25, 25, 16, 16, 12.7, 12.7], M20 = [20, 20, 15, 15, 10, 10]; // 쪽 여백 mm: 왼ㆍ오른ㆍ위ㆍ아래ㆍ머리말ㆍ꼬리말
// 글자는 [pt, 굵게]. box: 공고문 상자 너비(mm), banner: 상자 위 글, titleLast: 제목이 기관장 다음, form: 의견서 서식 자리
const BASE = { margin: M25, number: [14], title: [16, true], intro: 14, date: [14, false, 'CENTER'], sign: [16, true, 'CENTER'], head: [14, true], body: 14, line: 180 };
const LOOK = {
  '대전광역시 서구': { box: 159, banner: ['입 법 예 고 문', 18], number: [12], title: [14, true], intro: 13, date: [12, false, 'CENTER'], sign: [13, false, 'CENTER'], head: [13, true], body: 13, line: 160, alone: true },
  '대전광역시 유성구': { box: 159, number: [13], intro: 13, date: [13, false, 'CENTER'], sign: [13, true, 'CENTER'], head: [13, true], body: 13, line: 200 },
  서울특별시: { alone: true },
  경기도: { margin: [20, 20, 20, 15, 10, 10], box: 165, title: [14, true], titleLast: true, date: [14, true, 'RIGHT'], sign: [14, true, 'RIGHT'], line: 160 },
  충청북도: { box: 159, banner: ['입법예고문', 18], intro: 15, date: [15, false, 'RIGHT'], sign: [15, true, 'RIGHT'], head: [15, true], line: 135 },
  세종특별자치시: { date: [14, false, 'RIGHT'], sign: [14, false, 'RIGHT'], line: 200 },
  '경기도 수원시': { margin: M20, number: [14, true], title: [17, true], titleLast: true, date: [14, false, 'RIGHT'], sign: [20, true, 'RIGHT'], head: [15, true], line: 175, form: 'next' },
  '충청북도 청주시': { margin: M20, number: [15], title: [20, true], titleLast: true, intro: 15, date: [16, false, 'CENTER'], sign: [20, true, 'CENTER'], head: [16, true], line: 161, form: 'next' },
  '충청북도 옥천군': { number: [14, true], title: [18, true], date: [16, false, 'CENTER'], sign: [20, true, 'CENTER'], head: [15, true], line: 170 },
  '충청남도 홍성군': { margin: [15, 15, 20, 15, 0, 0], number: [15], intro: 15, date: [15, false, 'RIGHT'], sign: [15, false, 'RIGHT'], head: [14, false], line: 230 },
};

/** 그 기관의 공고문 모양 — 의회 소관은 집행부 모양을 따르지 않는다(의장 명의, 의견서는 의회가 정한 서식) */
export function noticeLook(org, { council = false } = {}) {
  let home = null;
  try { const h = resolveHome(org); home = h.invalid ? null : h; } catch { /* 모르는 기관은 흔한 꼴로 */ }
  if (council || !home) return { ...BASE };
  return { ...BASE, ...(hasOpinionForm(home) ? { form: 'end' } : {}), ...LOOK[home.org] };
}

const u = (mm) => Math.round(mm * MM);

/** 의견서 서식(새 쪽) — 조례명ㆍ제출자 칸과 찬반 표. 잰 시ㆍ군 서식에 공통인 칸만 둔다 */
function opinionForm(pkg, S, billTitle, widthMm) {
  const sec2 = pkg.get('Contents/section2.xml');
  const c14 = S.char(), title = S.char({ height: 2000, bold: true }), left = S.para({ line: 180 });
  const line = (s) => S.p(left, [{ s, c: c14 }]);
  const cell = S.para({ align: 'CENTER', line: 160 });
  const table = tableParagraph(sec2, [['개정안 내용', '찬성', '반대', '의    견', '비고'].map((x) => (/안$/.test(billTitle) && !/개정/.test(billTitle) ? x.replace('개정안', '제정안') : x)), ...Array.from({ length: 4 }, () => ['', '', '', '', ''])],
    { width: u(widthMm), widths: [44, 14, 14, 68, 18], rowHeight: 4200, style: () => ({ para: cell, char: c14 }) });
  const lines = ['입법예고 사항에 대한 의견서', '', `○ 자치법규명: ${billTitle}`, '○ 성명(단체명과 대표자 성명):', '○ 주    소:', '○ 전화번호:'];
  return {
    xml: [S.p(S.para({ align: 'CENTER', line: 180 }), [{ s: lines[0], c: title }], { pageBreak: true }), ...lines.slice(1).map(line), line(''), table].join(''),
    lines: ['', ...lines, '개정안 내용 | 찬성 | 반대 | 의    견 | 비고'],
  };
}

/** 공고문 문단들 — buildNotice의 줄(blocks)을 그 기관의 글자 크기ㆍ자리로 */
function noticeParas(S, L, notice, aiNote) {
  const ch = ([pt, bold = false]) => S.char({ height: pt * 100, bold });
  const body = ch([L.body]), head = ch(L.head), side = L.box ? 600 : 0;
  const para = (align = 'JUSTIFY', intent = 0) => S.para({ align, intent, side, line: L.line });
  const one = (s, font, align) => S.p(para(align), [{ s, c: ch(font) }]);
  const title = one(notice.title, L.title, 'CENTER'), empty = () => S.p(para(), [{ s: '', c: body }]);
  const out = [];
  if (L.box) out.push(one(notice.numberLine, L.number));
  if (L.box || !L.titleLast) out.push(empty());
  if (!L.titleLast) out.push(title, empty());
  if (aiNote) out.push(S.p(para(), [{ s: aiNote, c: S.char({ ai: true }) }]));
  let centers = 0, intro = false, attached = false;
  for (const b of notice.blocks ?? []) {
    const text = b.text ?? '';
    if (/^붙임\s/.test(text)) attached = true; // “      2. 신ㆍ구조문대비표 1부.”는 항목 이름이 아니다
    if (b.style === 'center') {
      centers++;
      if (centers === 1) out.push(one(text, L.date, L.date[2]));
      else if (centers === 2) { out.push(one(text, L.sign, L.sign[2])); if (L.titleLast) out.push(empty(), title); }
      else out.push(S.p(para('CENTER'), [{ s: text, c: ch([16, true]) }], { pageBreak: !L.box })); // 중구 “입법예고사항에 대한 의견서”
    } else if (b.style === 'blank' || !text.trim()) out.push(empty());
    else if (b.style === 'indent') out.push(S.p(para('JUSTIFY', -Math.round(4880 * L.body / 14)), [{ s: text, c: body }]));
    else if (!attached && /^\s*\d+\.\s/.test(text)) {
      // 항목 이름만 굵게 — “1. 자치법규명: ○○ 조례”는 쌍점 앞까지
      const at = text.indexOf(':');
      out.push(S.p(para(), at < 0 ? [{ s: text, c: head }] : [{ s: text.slice(0, at), c: head }, { s: text.slice(at), c: body }]));
    } else if (!intro) { intro = true; out.push(one(text, [L.intro])); } else out.push(S.p(para(), [{ s: text, c: body }]));
  }
  return out;
}

/**
 * @param notice buildNotice() 결과(공통 틀ㆍ중구 틀)
 * @param o { org, type: 'amend'|'enact'|'bulk', doc: 개정안ㆍ제정안 한글 파일에 넘기는 것과 같은 doc(없으면 공고문만), related: 관계법령 발췌(싣는 기관만), aiNote }
 */
export function writeOrgNoticeHwpx(outFile, notice, { org, type = 'amend', doc = null, related = [], aiNote = null } = {}) {
  const L = noticeLook(org, { council: !!notice.council });
  const withBill = !!doc && !L.alone;
  const parts = withBill ? (type === 'enact' ? enactParts : type === 'bulk' ? bulkParts : amendParts)({ ...doc, year: doc.cover?.year ?? notice.year, cover: null }) : { ...prepareNotice(notice.title), sections: [], preview: [] };
  const { pkg } = parts;
  const S = styler(pkg);
  // “(전화 …)”만 있는 줄은 앞줄(의견 제출할 곳)에 이어 쓴다 — writeNoticeHwpx와 같게
  const blocks = [];
  for (const b of notice.blocks ?? []) {
    const prev = blocks.at(-1);
    if (prev?.text && /^\s*\(전화[^()]*\)\s*$/.test(b.text ?? '')) blocks[blocks.length - 1] = { ...prev, text: `${prev.text.replace(/\s+$/, '')}${b.text.trim()}` }; else blocks.push(b);
  }
  let paras = noticeParas(S, L, { ...notice, blocks }, aiNote);
  if (L.box) {
    const box = tableParagraph(pkg.get('Contents/section2.xml'), [['']], { width: u(L.box), noHeader: true, rowHeight: 2000 })
      .replace(/(<hp:subList\b[^>]*>)[\s\S]*?(<\/hp:subList>)/, (_, a, b) => a.replace('vertAlign="CENTER"', 'vertAlign="TOP"') + paras.join('') + b);
    paras = [...(L.banner ? [S.p(S.para({ align: 'CENTER', line: 160 }), [{ s: L.banner[0], c: S.char({ height: L.banner[1] * 100, bold: true }) }])] : []), box];
  }
  // 중구 공고문은 줄 글에 의견서가 이미 있다
  const hasForm = blocks.some((b) => b.style === 'center' && /의견서$/.test(b.text ?? ''));
  const form = L.form && !hasForm && doc ? opinionForm(pkg, S, doc.title, 210 - L.margin[0] - L.margin[1] - 2) : null;
  if (form && (L.form === 'next' || !withBill)) paras.push(form.xml);
  // 첫 문단(쪽 설정을 품은 줄)에 공고번호 — 상자가 있으면 번호는 상자 안에 쓰고 비운다. 틀의 빈 줄ㆍ제목 문단은 빼고 위에서 만든 문단만 쓴다
  let front = buildSection1(pkg.get('Contents/section1.xml'), { title: '제목 자리', numberLine: L.box ? '' : notice.numberLine, blocks: paras.map((xml) => ({ xml })) });
  const ps = topParagraphs(front);
  for (const i of [3, 2, 1]) if (!/<hp:tbl/.test(ps[i].xml) && (i === 2 ? textOf(ps[i].xml) === '제목 자리' : !textOf(ps[i].xml).trim())) front = front.slice(0, ps[i].start) + front.slice(ps[i].end);
  if (!L.box) {
    // 번호를 품은 조각 — 같은 조각 안에 꼬리말(쪽번호) 문단이 들어 있어, 여닫기를 세어 바깥 조각을 찾는다
    const at = front.indexOf(`<hp:t>${esc(notice.numberLine)}</hp:t>`), open = [];
    for (const m of front.slice(0, Math.max(at, 0)).matchAll(/<hp:run\b[^>]*>|<\/hp:run>/g)) { if (m[0] === '</hp:run>') open.pop(); else if (!m[0].endsWith('/>')) open.push(m.index); }
    const run = open.at(-1);
    if (at > 0 && run != null) front = front.slice(0, run) + front.slice(run).replace(/charPrIDRef="\d+"/, `charPrIDRef="${S.char({ height: L.number[0] * 100, bold: !!L.number[1] })}"`);
  }
  const [l, r, t, b, h, f] = L.margin.map(u);
  front = continuousPages(front).replace(/<hp:margin header="\d+" footer="\d+" gutter="(\d+)" left="\d+" right="\d+" top="\d+" bottom="\d+"\/>/, `<hp:margin header="${h}" footer="${f}" gutter="$1" left="${l}" right="${r}" top="${t}" bottom="${b}"/>`);
  const sections = [front, ...parts.sections];
  // 관계법령은 안ㆍ대비표 뒤, 의견서 서식 앞(옥천군 차례)
  const laws = withBill && related.length ? related : [];
  if (laws.length) sections[sections.length - 1] = sections.at(-1).replace(/<\/hs:sec>\s*$/, () => `${relatedParas(pkg, S, laws).join('')}</hs:sec>`);
  const formLast = form && L.form !== 'next' && withBill;
  if (formLast) sections[sections.length - 1] = sections.at(-1).replace(/<\/hs:sec>\s*$/, () => `${form.xml}</hs:sec>`);
  const lines = [...(aiNote ? [aiNote] : []), ...notice.lines, ...(form && !formLast ? form.lines : []), ...(withBill ? ['', ...parts.preview, ...(laws.length ? relatedTail(laws).lines : [])] : []), ...(formLast ? form.lines : [])];
  finalize(pkg, sections, notice.title, lines, outFile);
}
