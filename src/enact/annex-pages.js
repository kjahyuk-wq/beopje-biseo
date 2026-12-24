/**
 * 제정안ㆍ전부개정안의 별표ㆍ별지 쪽 (2026. 12. 14.)
 *   조문이 인용한 별표ㆍ별지 서식마다 한 쪽씩 — 머리 줄 “[별표 1]”, “■ 법규 이름 [별지 제1호서식]”, 가운데 제목, 표.
 *   제정이라 “<신설 …>” 표시는 붙이지 않는다(새 법규 전체가 새로 생김).
 *   내용을 받은 것(annexes·forms)은 그대로 싣고, 받지 않은 것은 제목과 “(내용을 채우세요)” 칸만 둔 빈 쪽을 만들어 알린다 — 빠뜨리지 않게.
 *   제목에 “(제N조 관련)”이 없으면 처음 인용한 조를 붙인다(법제처 별표 제목 관행).
 */
import { parseAnnexLabel } from '../ordinance/annex.js';
import { parseFormLabel, formBlocks, formOrder } from '../ordinance/forms.js';

const ANNEX_REF = /별표\s*(\d+)?(?:\s*의\s*(\d+))?/g;
// “별표 1부터 별표 3까지”, “별지 제1호서식부터 제3호서식까지” — 사이 번호도 인용한 것이다
const ANNEX_RANGE = /별표\s*(\d+)\s*부터\s*(?:별표\s*)?(\d+)\s*까지/g;
const ANNEX_SUB_RANGE = /별표\s*(\d+)\s*의\s*(\d+)\s*부터\s*별표\s*\1\s*의\s*(\d+)\s*까지/g; // “별표 1의2부터 별표 1의4까지”
const FORM_RANGE = /별지\s*제\s*(\d+)\s*호\s*(?:서식)?\s*부터\s*(?:별지\s*)?제\s*(\d+)\s*호\s*서식\s*까지/g;
const FORM_REF = /별지\s*(?:제\s*(\d+)\s*호(?:\s*의\s*(\d+))?\s*)?서식/g;
const annexKey = (n, sub) => (n ? `별표 ${n}${sub ? '의' + sub : ''}` : '별표');
const annexOrder = (label) => { const p = parseAnnexLabel(label); return p ? (p.n || 1) * 1000 + p.sub : 1e9; };

/** 조문 줄에서 인용한 별표ㆍ별지 → Map(이름 → 처음 인용한 조 “제5조”) */
export function citedAnnexes(lines) {
  const annex = new Map(), form = new Map();
  let jo = null;
  for (const l of lines ?? []) {
    const head = String(l).match(/^\s*(제\d+조(?:의\d+)?)\s*\(/);
    if (head) jo = head[1];
    const t = String(l);
    // 다른 법령의 별표ㆍ서식(“「식품위생법 시행규칙」 별표 14”, “같은 법 시행령 별표 2”)은 우리 쪽이 아니다
    // 약칭(“영 별표 8”)과 이어 적은 것(“「○○법 시행령」 별표 1 및 별표 2”)도. “이 조례 별표 1”은 우리 것(2026. 12. 22.)
    const other = (m) => {
      const b = t.slice(0, m.index).replace(/(?:(?:별표\s*\d+(?:\s*의\s*\d+)?|별지\s*제\s*\d+\s*호(?:\s*의\s*\d+)?\s*서식)\s*(?:및|와|과|또는|부터|[,ㆍ·])\s*)+$/, '');
      return !/이\s*(?:조례|규칙)\s*$/.test(b) && /(?:」|법|령|규칙|조례|(?<![가-힣])영)\s*(?:제\d+조(?:의\d+)?(?:제\d+항)?(?:제\d+호)?\s*(?:및|의|관련)?\s*)?$/.test(b);
    };
    for (const m of t.matchAll(ANNEX_REF)) { if (other(m)) continue; const k = annexKey(+m[1] || 0, +m[2] || 0); if (!annex.has(k)) annex.set(k, jo); }
    for (const m of t.matchAll(ANNEX_SUB_RANGE)) { if (other(m)) continue; for (let n = +m[2]; n <= Math.min(+m[3], +m[2] + 50); n++) if (!annex.has(annexKey(+m[1], n))) annex.set(annexKey(+m[1], n), jo); }
    for (const m of t.matchAll(FORM_REF)) { if (other(m)) continue; const k = m[1] ? `별지 제${m[1]}호${m[2] ? '의' + m[2] : ''}서식` : '별지 서식'; if (!form.has(k)) form.set(k, jo); }
    for (const [re, map, name] of [[ANNEX_RANGE, annex, (n) => annexKey(n, 0)], [FORM_RANGE, form, (n) => `별지 제${n}호서식`]]) {
      for (const m of t.matchAll(re)) { if (other(m) || m[2] - m[1] > 50) continue; for (let n = +m[1]; n <= +m[2]; n++) if (!map.has(name(n))) map.set(name(n), jo); }
    }
  }
  return { annex, form };
}

const withRelated = (title, jo) => (!jo || /관련\)\s*$/.test(title) ? title : `${title}(${jo} 관련)`);
const rowsOf = (text) => String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.split('|').map((c) => c.trim()));

/**
 * @param lines 조문 줄(부칙 빼고)
 * @param annexes [{ label: '별표 1', title, text }] — text는 한 줄에 한 행, 칸은 “ | ”(첫 줄 머리행), 표 뒤 “비고” 줄은 표 아래 문단
 * @param forms [{ label: '별지 제1호서식', title, text }] — 표 줄(“ | ”)과 문단 줄을 차례로
 * @returns { pages: buildSection1 annexPages, notes: [알림] }
 */
export function enactAnnexPages(lines, { annexes = [], forms = [], lawName = '' } = {}) {
  const cited = citedAnnexes(lines);
  const notes = [];
  const given = { annex: new Map(), form: new Map() };
  for (const a of annexes ?? []) {
    const p = parseAnnexLabel(a?.label);
    if (!p) { notes.push(`“${a?.label ?? ''}”은(는) 별표 이름이 아니라 싣지 않았습니다 — “별표 1”처럼 적어 주세요.`); continue; }
    given.annex.set(p.label, a);
  }
  for (const f of forms ?? []) {
    const p = parseFormLabel(f?.label);
    if (!p) { notes.push(`“${f?.label ?? ''}”은(는) 별지 서식 이름이 아니라 싣지 않았습니다 — “별지 제1호서식”처럼 적어 주세요.`); continue; }
    given.form.set(p.label, f);
  }
  const annexLabels = [...new Set([...cited.annex.keys(), ...given.annex.keys()])].sort((a, b) => annexOrder(a) - annexOrder(b));
  const formLabels = [...new Set([...cited.form.keys(), ...given.form.keys()])].sort((a, b) => formOrder(a) - formOrder(b));
  const empty = [];
  const pages = [];
  for (const label of annexLabels) {
    const g = given.annex.get(label), jo = cited.annex.get(label) ?? null;
    if (g && !cited.annex.has(label)) notes.push(`${label}: 조문에서 인용하지 않았습니다 — 어느 조에서 쓰는지 확인하세요.`);
    const rows = g ? rowsOf(g.text) : [];
    if (!rows.length) empty.push(label);
    pages.push({ label, title: withRelated(String(g?.title ?? '').trim() || '(제목)', jo), rows: rows.length ? rows : [['(내용을 채우세요)']], isNew: true, enact: true });
  }
  for (const label of formLabels) {
    const g = given.form.get(label), jo = cited.form.get(label) ?? null;
    if (g && !cited.form.has(label)) notes.push(`${label}: 조문에서 인용하지 않았습니다 — 어느 조에서 쓰는지 확인하세요.`);
    const blocks = g ? formBlocks(g.text) : [];
    if (!blocks.length) empty.push(label);
    pages.push({ label, title: String(g?.title ?? '').trim() || '(서식 제목)', form: true, enact: true, lawName, blocks: blocks.length ? blocks : [{ type: 'para', text: '(내용을 채우세요)' }], rows: [] });
    void jo;
  }
  if (empty.length) notes.push(`${empty.join(', ')}: 내용을 받지 않아 제목과 빈 칸만 둔 쪽을 만들었습니다. 한글에서 채우세요.`);
  return { pages, notes, empty };
}
