/**
 * 별표 개정 — 별표를 표(행·칸)로 읽어 AI에 보여 주고, AI의 수정 지시를 실제 표와 맞대어 검증한 뒤
 * 개정문·신구조문대비표·새 별표(별지)를 코드가 만든다. (조문과 같은 원칙: AI는 무엇을, 코드는 법제 문형을)
 *
 * 수정 지시
 *   { type: 'annex_replace', target: '별표 1', row: '대강당', find: '20,000원', replace: '25,000원' }
 *       → 별표 1 대강당란 중 “20,000원”을 “25,000원”으로 한다.   (row가 없으면 표 전체에서, 여러 곳이면 “각각”)
 *   { type: 'annex_rewrite', target: '별표 1', title: '시설 사용료(제7조제2항 관련)', text: '시설명 | 사용료\n생활관 | 12,000원' }
 *       → 별표 1을 별지와 같이 한다.   + 새 별표를 표로 붙인다
 */
import { getAnnex } from '../law/api.js';
import { eulReul, euroRo, iGa, finalConsonant } from './josa.js';
import { dashDiff, innerQuotes } from './render.js';
import { annexRowLines, attachMarks, wordSegs } from '../bill/compare-marks.js';
import { findAll, insideNumber, josaMismatch } from './edits.js';
import { nospace as norm } from '../bill/text.js';

const eunNeun = (w) => (finalConsonant(w) ? '은' : '는');
export const isAnnexEdit = (e) => /^annex_/.test(e?.type ?? '');
const loose = (s) => norm(s).replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[·‧∙・]/g, 'ㆍ');
const cellText = (c) => (Array.isArray(c) ? c.join(' ') : String(c ?? '')).replace(/\s+/g, ' ').trim();
const MARK = /^[[〔【<〈]?\s*별표\s*(\d+)(?:\s*의\s*(\d+))?\s*[\]〕】>〉]?/; // “〔별표 2〕”도(대전 공유재산 관리 조례 — 별표 1에 붙여 읽던 것, 2026. 12. 22.)

/**
 * 조례의 별표(별지 서식은 빼고)를 받아 별표 단위로 나눈다.
 * 한 첨부에 [별표 1]·[별표 2]가 함께 들어 있는 경우가 많다.
 * @returns [{ label: '별표 1', header, title, tables: [[[칸 글자]]], rows: 첫 표의 행 }]
 */
/**
 * 본문에 “[별표 N]” 머리가 없을 때 첨부 제목으로 이름을 정한다 — “[별표 2] …”는 별표 2, 번호 없는 “[별표] …”는 그냥 “별표”
 * (첨부 순서 번호 a.no는 별지까지 센 번호라 별표 번호가 아니다 — 새 눈 3회 1: 충북 “[별표] 연수원시설물 사용료”가 “별표 1”이 되던 것)
 */
export function fallbackLabel(a) {
  const t = String(a.title ?? '').trim();
  const m = t.match(MARK);
  if (m?.[1]) return `별표 ${m[1]}${m[2] ? '의' + m[2] : ''}`;
  if (/^[[【〔(]?\s*별\s*표\s*[\]】〕)]?/.test(t)) return '별표';
  return a.no && a.no !== '0' ? `별표 ${a.no}` : '별표';
}

// 별지(서식)는 개정 대상에서 뺀다 — 제목은 “별표 1”·“[별표] …”·“[별표 1]…”처럼 대괄호로 시작하는 꼴이 더 많고,
// 법제처 별표구분은 별표도 “서식”으로 오므로 제목의 대괄호·공백을 떼고 본다(새 눈 3회 1)
export const isAnnexEntry = (a) => {
  const head = String(a.title ?? '').replace(/^[\s[【〔(]+/, '');
  return a.kind === '별표' || (/^별\s*표/.test(head) && !/^별\s*표\s*(?:제?\s*\d+\s*호?)?\s*서\s*식/.test(head));
};

// opts.blocksOf(a): 저장해 둔 별표 글(문단·표 블록)이 있으면 그것을 — 없으면 null을 돌려 예전처럼 받는다 (src/checkup/byeolpyo-scan.js)
/** 별표·서식 파일을 받을 곳이 있는가 — 법제처 첨부가 있거나, ELIS 훈령·예규(첨부 목록을 따로 읽는다) */
export const hasAttachmentSource = (ord) => !!(ord?.annexes?.length || ord?.source === 'ELIS');
/**
 * 첨부 목록 — 법제처 조례는 ord.annexes, ELIS 훈령·예규는 본문 화면의 첨부 목록(src/law/elis.js directiveAttachments, 2026. 12. 11.).
 * given을 주면 그것(시험용)
 */
export async function attachmentsOf(ord, given = null) {
  if (given) return given;
  if (ord?.annexes?.length || ord?.source !== 'ELIS') return ord?.annexes ?? [];
  const { directiveAttachments } = await import('../law/elis.js');
  return directiveAttachments(ord).catch(() => []);
}

/**
 * 원래 표 짜임 — 행마다 [{ c: 열, cs: 가로 폭, rs: 세로 폭 }]과 열 너비 비율 (2026. 12. 15.)
 * 별표를 별지로 새로 그릴 때 합친 칸·칸 너비를 원래 표대로 두려고. 짜임을 모르면(읽기에서 span을 못 얻음) null
 */
export function tableLayout(rows) {
  if (!rows.length || !rows.some((r) => r.some((c) => c?.span))) return null;
  const covered = new Set(), cells = [], widths = [];
  rows.forEach((r, i) => {
    const out = [];
    for (let j = 0; j < r.length; j++) {
      const c = r[j];
      if (covered.has(`${i}:${j}`) || (j > 0 && c === r[j - 1])) continue;
      const cs = c?.span?.cs ?? 1, rs = c?.span?.rs ?? 1;
      for (let y = 0; y < rs; y++) for (let x = 0; x < cs; x++) if (y || x) covered.add(`${i + y}:${j + x}`);
      if (cs === 1 && c?.span?.w && widths[j] == null) widths[j] = c.span.w;
      out.push({ c: j, cs, rs, ...(c?.span?.diag ? { diag: c.span.diag } : {}) });
      j += cs - 1;
    }
    cells.push(out);
  });
  const cols = Math.max(...rows.map((r) => r.length));
  return { cells, cols, widths: widths.length === cols && !widths.includes(undefined) ? widths : null };
}

export async function loadAnnexTables(ord, { blocksOf = null, attachments = null } = {}) {
  const out = [];
  const unread = []; // 받았는데 읽지 못한 별표 — “별표 2(까닭)”
  // ELIS 훈령·예규는 첨부 “별표” 파일 하나에 별표 1·2·3이 모두 들어 있다 — 아래에서 문단 머리 [별표 N]으로 나눈다
  for (const a of await attachmentsOf(ord, attachments)) {
    if (!isAnnexEntry(a)) continue;
    let blocks;
    try { blocks = blocksOf?.(a) ?? (a.download ? await getAnnex(a.download) : (a.text ? [{ type: 'para', text: a.text }] : [])); } catch (e) {
      // 받은 파일을 읽지 못한 것만 알린다 — 받지 못한 것(인터넷·저장본에 없음)은 예전처럼 건너뛴다
      if (e.unreadable) unread.push(`${fallbackLabel(a)}(${/형식/.test(e.message) ? '한글·엑셀(.xlsx)이 아닌 파일' : e.message})`);
      continue;
    }
    // 삭제된 별표 — 제목이 “[별표 3] 삭제”이거나 파일에 “[별표] 삭제 <2014.12.31.>” 한 줄뿐. 읽을 것이 없는 자리라 ‘읽지 못한 별표’로 알리지 않는다
    // (대전 자치법규 별표 179개를 다 받아 보니 ‘그림으로만 붙인 파일’ 5개가 모두 이것이었다, 2026. 11. 26.)
    const texts = blocks.filter((b) => b.text?.trim()).map((b) => b.text.trim());
    if (!blocks.some((b) => b.type === 'table') && (/삭\s*제/.test(a.title ?? '') || (texts.length && texts.length <= 2 && texts.every((t) => /^\[?\s*별\s*표[^\]]*\]?\s*[<(]?\s*삭\s*제/.test(t) || /^[<(]?\s*삭\s*제/.test(t))))) continue;
    // 표가 없고 글자도 머리·제목 정도뿐인 파일 — 표를 점으로만 된 그림으로 붙여 되살리지 못한 것
    if (a.download && !blocks.some((b) => b.type === 'table') && blocks.filter((b) => b.text?.trim()).length <= 2) {
      unread.push(`${blocks.find((b) => MARK.test(b.text ?? ''))?.text.match(MARK)[0].replace(/[[\]〔〕【】<>〈〉\s]/g, '').replace(/^별표/, '별표 ') ?? fallbackLabel(a)}(표를 그림으로만 붙인 파일)`);
      continue;
    }
    let cur = null;
    const start = (label, header) => { cur = { label, header, title: '', tables: [], paras: [] }; out.push(cur); };
    for (const b of blocks) {
      if (b.type === 'para') {
        const m = b.text.match(MARK);
        if (m) { start(`별표 ${m[1]}${m[2] ? '의' + m[2] : ''}`, b.text.trim()); continue; }
        // 별표가 하나뿐이라 번호 없이 “[별표]”만 적은 머리 — 머리로 읽고 다음 문단을 제목으로(대전광역시의회 인사청문회 조례, Antigravity 6)
        if (/^[[〔【<〈]\s*별표\s*[\]〕】>〉]$/.test(b.text.trim()) && (!cur || (!cur.title && !cur.tables.length))) { if (!cur) start(fallbackLabel(a), b.text.trim()); else cur.header = b.text.trim(); continue; }
        if (!cur) start(fallbackLabel(a), a.title);
        if (!cur.title && !cur.tables.length) cur.title = b.text.trim();
        else cur.paras.push(b.text.trim());
      } else if (b.type === 'table') {
        if (!cur) start(fallbackLabel(a), a.title);
        const t = b.rows.map((r) => r.map(cellText));
        // 가로로 병합한 칸은 추출할 때 같은 칸(같은 문단 배열)이 열마다 되풀이된다 — 이어진 칸을 표시해 두고 셀 때·대비표에서 한 번만 본다
        // (AI에 보여 주는 표 글자는 그대로 두려고 표 자체는 바꾸지 않고 열거하지 않는 속성으로)
        Object.defineProperty(t, 'cont', { value: b.rows.map((r) => r.map((c, j) => j > 0 && c === r[j - 1])), enumerable: false });
        Object.defineProperty(t, 'layout', { value: tableLayout(b.rows), enumerable: false });
        Object.defineProperty(t, 'lines', { value: b.rows.map((r) => r.map((c) => (Array.isArray(c) && c.length > 1 ? c.map(cellText).join('\n') : null))), enumerable: false });
        cur.tables.push(t);
      }
    }
  }
  // 같은 번호가 두 번 잡히면(첨부가 둘로 나뉜 경우) 뒤의 것에 번호를 붙여 구분
  const seen = new Map();
  for (const x of out) { const n = seen.get(x.label) ?? 0; seen.set(x.label, n + 1); if (n) x.label += `(${n + 1})`; }
  return Object.assign(out.filter((x) => x.tables.length || x.paras.length), { unread });
}

const isCount = (c) => /^[\d,]+$/.test(norm(c));
/**
 * 숫자 표(정원표처럼 행마다 숫자만 든 칸이 둘 이상인 행이 절반을 넘는 표) — 이름 칸이 여러 단(직종 | 직급 | 직렬)이고
 * 맨 앞 칸은 세로로 한 글자씩 쓴 묶음 이름(“총”·“괄”)이라 첫 칸으로는 란을 가리킬 수 없다(대전 행정기구 및 정원 조례 시행규칙 [별표 2] 실측)
 */
export function isCountTable(rows) {
  const body = rows.slice(1);
  return body.length >= 2 && body.filter((r, i) => own(r, rows.cont?.[i + 1]).filter(isCount).length >= 2).length * 2 > body.length;
}

/**
 * 표의 행 이름(○○란): 첫 칸 글자 — 비어 있으면 앞 행의 이름을 이어받는다(세로로 합친 칸)
 * 숫자 표는 첫 숫자 칸 바로 앞의 이름 칸(“서기관”)으로 — 숫자 칸이 없는 행(머리 행)은 예전처럼 첫 칸
 */
function rowNames(rows) {
  if (isCountTable(rows)) return countRowNames(rows);
  let last = '';
  return rows.map((r) => { const n = norm(r[0]); if (n) last = n; return n || last; });
}

/**
 * 숫자 표의 란 이름: 첫 숫자 칸 바로 앞의 이름 칸(“서기관”). 같은 이름이 여러 행이면(직급마다 있는 “행정”·“시설”·“소계”)
 * 그 왼쪽 열의 묶음 이름(“5급”)을 앞에 붙여 “5급행정”처럼 가른다 — 묶음 이름은 비어 있으면 위 행에서 이어받는다(세로로 합친 칸).
 * 이름이 겹치면 AI가 한 행만 가리킬 수 없어, “5급 시설 9”를 고치려다 6급 시설의 “95”에 걸려 지시가 빠졌다(실측)
 */
function countRowNames(rows) {
  const group = []; // 열마다 이어받는 묶음 이름
  const parts = rows.map((r, i) => {
    const cont = rows.cont?.[i] ?? [];
    const at = r.findIndex((c, j) => !cont[j] && isCount(c));
    if (at < 0) return { leaf: norm(r[0]), prefix: '' };
    // 숫자 앞의 이름 칸(가로로 합친 칸은 처음 한 번만, 세로로 한 글자씩 쓴 “총”·“괄”은 빼고)
    const labels = [];
    for (let j = 0; j < at; j++) if (!cont[j] && norm(r[j]).length > 1) labels.push(j);
    const leafAt = labels.at(-1);
    for (const j of labels) { group[j] = norm(r[j]); group.length = j + 1; } // 왼쪽 열 이름이 새로 나오면 오른쪽 열의 이어받기는 끝
    if (leafAt === undefined) return { leaf: '', prefix: '' };
    const left = group.slice(0, leafAt).filter(Boolean).at(-1) ?? '';
    return { leaf: norm(r[leafAt]), prefix: left };
  });
  const seen = new Map();
  for (const p of parts) if (p.leaf) seen.set(p.leaf, (seen.get(p.leaf) ?? 0) + 1);
  let last = '';
  return parts.map((p) => {
    const n = p.leaf && seen.get(p.leaf) > 1 && p.prefix && !p.leaf.startsWith(p.prefix) ? p.prefix + p.leaf : p.leaf;
    if (n) last = n;
    return n || last;
  });
}

/**
 * AI가 읽을 별표 (행마다 란 이름)
 * 별표가 길어 max를 넘으면 뒤가 잘린다 — 정원표처럼 수백 행인 별표는 고칠 행이 잘려 AI가 못 본다(인천 정원 규칙 실측).
 * 그래서 요청(intent)에 적힌 별표를 먼저 보이고, 그래도 넘치면 그 별표에서 요청에 이름이 나온 란(“기획조정실”)과
 * 머리 행만 남긴다. 요청에 별표·란 이름이 없으면 예전처럼 앞에서부터 자른다.
 */
export function renderAnnexes(annexes, max = 4000, intent = '') {
  const want = norm(intent);
  const named = (a) => want.includes(norm(a.label));
  const order = [...annexes.filter(named), ...annexes.filter((a) => !named(a))];
  const draw = (pick) => {
    const lines = [];
    for (const a of order) {
      lines.push(`### [${a.label}] ${a.title}`);
      a.tables.forEach((t, ti) => {
        const names = rowNames(t);
        if (a.tables.length > 1) lines.push(`(표 ${ti + 1})`);
        let skipped = false;
        t.forEach((r, i) => {
          if (pick && !pick(a, names[i], i, t)) { if (!skipped) lines.push('  …'); skipped = true; return; }
          skipped = false;
          lines.push(`  ${names[i] ? `〔${names[i]}란〕 ` : ''}${r.join(' | ')}`);
        });
      });
      for (const p of a.paras) lines.push(`  ${p}`);
    }
    return lines.join('\n');
  };
  let s = draw(null);
  if (s.length > max && want) {
    // 요청에 이름이 나온 란(두 글자 이상) — 요청에 적힌 별표 안에서만 고른다(요청에 별표가 없으면 모든 별표에서)
    const focus = annexes.some(named) ? named : () => true;
    const hit = (a, name) => focus(a) && name && name.length >= 2 && want.includes(name);
    // 숫자 표(정원표)는 고칠 행과 함께 합계 행(소계·○○직 계·총계)도 — 한 칸을 고치면 합계도 같이 고쳐야 한다
    // 총괄 행(“일반직”)은 “일반직 계”와 짝이라 함께
    const sum = (a, name, t) => focus(a) && !!name && isCountTable(t) && (/계$/.test(name) || rowNames(t).includes(name + '계'));
    if (annexes.some((a) => a.tables.some((t) => rowNames(t).some((n) => hit(a, n))))) {
      s = draw((a, name, i, t) => i === 0 || hit(a, name) || sum(a, name, t) || !focus(a));
      if (s.length > max) s = draw((a, name, i, t) => (i === 0 || hit(a, name) || sum(a, name, t)) && focus(a));
      if (s.length > max) s = draw((a, name, i) => (i === 0 || hit(a, name)) && focus(a));
    }
  }
  return s.length > max ? s.slice(0, max) + CUT : s;
}
const CUT = '\n…(이하 생략)';
/** AI에게 보일 때 뒤가 잘리는가 — 요청에 별표가 나올 때 사람에게 알리려고 본다 */
export const annexesCut = (annexes, intent = '', max = 4000) => annexes.length > 0 && renderAnnexes(annexes, max, intent).endsWith(CUT);

/** 표 전체 글자 (행 경계 포함) */
// 개정문에 적는 란 이름은 표 원문의 띄어쓰기대로(“시험태도 불량란”) — 맞대기는 norm으로 하고 보이는 글만 원문(정답지 f-08)
const shownRow = (r) => { const raw = String(r?.cells?.[0] ?? '').replace(/\s+/g, ' ').trim(); return raw && norm(raw) === r.name ? raw : r.name; };
const allRows = (a) => a.tables.flatMap((t) => { const names = rowNames(t); return t.map((r, i) => ({ name: names[i], cells: r, cont: t.cont?.[i] ?? [] })); });
/** 가로 병합으로 되풀이된 칸을 뺀 칸들 (병합 칸은 한 번만) */
const own = (cells, cont = []) => cells.filter((_, j) => !cont[j]);
/** own()이 남긴 칸마다 몇 열을 차지하는지 — 행이 짧으면 마지막 칸이 남은 열을 차지 */
function spansOf(cells, cont = [], cols = cells.length) {
  const out = [];
  cells.forEach((_, j) => { if (cont[j] && out.length) out[out.length - 1]++; else out.push(1); });
  const used = out.reduce((a, b) => a + b, 0);
  if (out.length && used < cols) out[out.length - 1] += cols - used;
  return out;
}
const count = (hay, needle) => { const h = loose(hay), n = loose(needle); if (!n) return 0; let c = 0, i = 0; while ((i = h.indexOf(n, i)) >= 0) { c++; i += n.length; } return c; };

/** 글들에 나온 꼴마다 [현행 글자, 횟수] — “기 간”과 “기간”이 섞인 별표. 개정문은 현행 글자를 그대로 인용하므로 꼴마다 따로 적는다(2026. 12. 22.) */
const spellings = (texts, find) => {
  const m = new Map();
  for (const t of texts) for (const h of findAll(t, find)) { const s = t.slice(h.index, h.index + h.len); m.set(s, (m.get(s) ?? 0) + 1); }
  return [...m];
};
const withSpellings = (e, texts) => Object.defineProperty(e, 'spellings', { value: spellings(texts, e.find), enumerable: false });

/** “별표”·“[별표 3]”·“별표2의2” → { label, n, sub } (번호 없는 별표는 n 0). 별표 이름이 아니면 null */
export function parseAnnexLabel(s) {
  const t = String(s ?? '').replace(/\s+/g, '').replace(/^\[|\]$/g, '').replace(/\(\d+\)$/, '');
  const m = t.match(/^별표(?:(\d+)(?:의(\d+))?)?$/);
  if (!m) return null;
  const n = m[1] ? +m[1] : 0, sub = m[2] ? +m[2] : 0;
  return { label: n ? `별표 ${n}${sub ? '의' + sub : ''}` : '별표', n, sub };
}

/**
 * 별표 신설(annex_insert) 검증 — 번호 규칙은 조 신설과 같은 원칙(번호를 밀어내지 않는다, 가운데는 가지번호)
 *   현행 별표 없음: “별표”(하나뿐이면 번호 없이 — “별표 1” 하나는 “별표”로 고치고 알림), 둘 이상이면 “별표 1”·“별표 2”
 *   현행 [별표] 하나(번호 없음): 새 별표는 “별표 2” — 개정문은 “별표를 별표 1로 하고, 별표 2를 별지와 같이 신설한다.”
 *   현행 별표 1~n: “별표 n+1” 또는 가지번호 “별표 k의2”(k의2부터 차례로)
 * @param existing [{ label, title }] 현행 별표
 * @param others 같은 별표에 받아들인 다른 지시(annex_replace·annex_rewrite) — 번호를 고치는 신설과 섞이면 거부
 */
function validateAnnexInserts(existing, inserts, others) {
  const ok = [], errors = [];
  const cur = existing.map((x) => ({ ...parseAnnexLabel(x.label), title: x.title ?? '' })).filter((x) => x.label);
  const have = new Set(cur.map((x) => x.label));
  const unnum = cur.find((x) => !x.n); // 현행 번호 없는 [별표]
  const numOf = (lb) => (lb === '별표' ? 1 : parseAnnexLabel(lb)?.n ?? 0);
  for (const e of inserts) {
    const fail = (message) => errors.push({ edit: e, message });
    const p = parseAnnexLabel(e.target);
    if (!p) { fail(`“${e.target}”은(는) 별표 이름이 아닙니다 — “별표”·“별표 3”·“별표 2의2”처럼`); continue; }
    if (!String(e.title ?? '').trim()) { fail(`${p.label}: 새 별표 제목(title)을 넣어 주세요 — 예: 강사적합성 심사기준표(제4조제2항 관련)`); continue; }
    const rows = String(e.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.split('|').map((c) => c.trim()));
    if (!rows.length) { fail(`${p.label}: 새 별표 내용(text)이 비어 있습니다 — 한 줄에 한 행, 칸은 “ | ”로(첫 줄은 머리행)`); continue; }
    if (have.has(p.label)) { fail(`${p.label}${eunNeun(p.label)} 이미 있습니다 — 현행 별표를 고치려면 annex_rewrite, 새 별표는 다음 번호로`); continue; }
    const added = ok.map((x) => x.label);
    let renumber = false;
    if (added.includes('별표')) { fail('새 별표가 둘 이상이면 번호 없는 “별표”가 아니라 “별표 1”, “별표 2”로 두세요'); continue; }
    if (!have.size) {
      // 아무 별표도 없음
      if (p.n > 1 || p.sub) { fail(`현행 별표가 없어 ${p.label}부터 둘 수 없습니다 — 새 별표가 하나면 “별표”, 여럿이면 “별표 1”부터`); continue; }
    } else if (unnum && !cur.some((x) => x.n)) {
      // 번호 없는 [별표] 하나뿐 — 현행이면 별표 1로 번호를 붙이고 새 별표는 2부터, 이번에 새로 둔 것이면 처음부터 번호를 붙여야 한다
      const isNewUnnum = !existing.length || added.includes('별표');
      if (isNewUnnum) { fail('새 별표가 둘 이상이면 번호 없는 “별표”가 아니라 “별표 1”, “별표 2”로 두세요'); continue; }
      if (p.n !== 2 + added.filter((l) => l !== '별표').length || p.sub) {
        fail(`현행에 번호 없는 [별표]가 있습니다 — 새 별표는 “별표 ${2 + added.length}”로 두세요(현행 별표는 별표 1이 됩니다)`); continue;
      }
      if (others.some((x) => x.label === '별표')) { fail('현행 [별표]를 고치는 지시와 별표 번호를 붙이는 신설은 함께 할 수 없습니다 — 신설과 현행 별표 수정을 따로 하세요'); continue; }
      renumber = true;
    } else {
      const nums = [...have].map(numOf);
      const max = Math.max(0, ...nums);
      if (p.n === 0) { fail(`현행에 별표가 여럿 있어 번호 없는 “별표”는 둘 수 없습니다 — “별표 ${max + 1}” 또는 가지번호로`); continue; }
      if (!p.sub) {
        if (p.n <= max) { fail(`${p.label}${eulReul(p.label)} 새로 두면 현행 별표 번호를 밀어냅니다 — 끝에 두려면 “별표 ${max + 1}”, 사이에 두려면 가지번호(“별표 ${p.n === 1 ? 1 : p.n - 1}의2”)`); continue; }
        if (p.n > max + 1) { fail(`별표 번호를 건너뜁니다 — 새 별표는 “별표 ${max + 1}”로 두세요`); continue; }
      } else {
        if (!have.has(`별표 ${p.n}`) && !(p.n === 1 && unnum)) { fail(`별표 ${p.n}${iGa(p.n)} 없어 ${p.label}${eulReul(p.label)} 둘 수 없습니다`); continue; }
        if (p.sub < 2) { fail(`가지번호는 “별표 ${p.n}의2”부터입니다`); continue; }
        if (p.sub > 2 && !have.has(`별표 ${p.n}의${p.sub - 1}`)) { fail(`별표 ${p.n}의${p.sub - 1}${iGa(p.sub - 1)} 없어 ${p.label}${eulReul(p.label)} 둘 수 없습니다 — “별표 ${p.n}의${[...have].filter((l) => l.startsWith(`별표 ${p.n}의`)).length + 2}”로`); continue; }
      }
    }
    have.add(p.label);
    const acc = { ...e, type: 'annex_insert', target: p.label, label: p.label, title: String(e.title).trim(), rows, key: p.label, ...(renumber ? { renumber: true, oldTitle: unnum.title } : {}) };
    ok.push(acc);
  }
  // 현행 별표가 없는데 “별표 1” 하나만 새로 두면 번호 없이 “별표”로 (별표가 하나뿐이면 번호를 붙이지 않는다)
  if (!existing.length && ok.length === 1 && ok[0].label === '별표 1') {
    Object.assign(ok[0], { target: '별표', label: '별표', key: '별표' });
    Object.defineProperty(ok[0], 'note', { value: '별표가 하나뿐이라 “별표 1”을 번호 없는 “별표”로 고쳤습니다(별표가 하나면 번호를 붙이지 않음). 조문의 인용도 “별표”로 쓰세요', enumerable: false });
  }
  return { ok, errors };
}

/** 번호순 정렬 열쇠 — 번호 없는 별표는 1, 가지번호는 그 뒤 */
const annexOrder = (lb) => { const p = parseAnnexLabel(lb); return p ? (p.n || 1) * 1000 + p.sub : 1e9; };

/**
 * @param opts.labels 현행 별표 [{ label, title }] — 표를 읽지 못했거나 원문 직접 입력이라 annexes가 비었을 때 번호 규칙을 이것으로 본다
 * @returns { ok, errors } — edits는 annex_* 만
 */
export function validateAnnexEdits(annexes, edits, { labels = null } = {}) {
  const inserts = edits.filter((e) => e.type === 'annex_insert');
  if (inserts.length) {
    const rest = validateAnnexEdits(annexes, edits.filter((e) => e.type !== 'annex_insert'));
    const existing = labels ?? annexes.map((a) => ({ label: a.label, title: a.title }));
    const ins = validateAnnexInserts(existing, inserts, rest.ok);
    return { ok: [...rest.ok, ...ins.ok], errors: [...rest.errors, ...ins.errors] };
  }
  const ok = [], errors = [];
  // 앞서 받아들인 지시를 적용한 표 (별표마다, allRows 순서)
  const work = new Map();
  const working = (a) => { if (!work.has(a.label)) work.set(a.label, allRows(a).map((r) => ({ ...r, cells: [...r.cells] }))); return work.get(a.label); };
  for (let e of edits) {
    // 란 이름을 보여 준 표기 그대로(“〔대강당란〕”) 돌려준 경우 — 작은 모델(젬마 등)이 자주 그런다
    const m = e.type === 'annex_replace' && String(e.row ?? '').trim().match(/^〔(.+?)란?〕$/);
    if (m) e = { ...e, row: m[1] };
    const fail = (message) => errors.push({ edit: e, message });
    const label = String(e.target ?? '').replace(/\s+/g, '').replace(/^\[|\]$/g, '').replace(/^별표/, '별표 ');
    const a = annexes.find((x) => norm(x.label) === norm(label));
    if (!a) { fail(annexes.length ? `${e.target}이(가) 없습니다 (있는 별표: ${annexes.map((x) => x.label).join(', ')})` : `${e.target}을(를) 고칠 수 없습니다 — 현행에 별표가 없거나, 별표 파일을 받지 못했거나 읽지 못했습니다. 법제처 원문에서 별표가 있는지 확인하세요`); continue; }
    if (e.type === 'annex_replace') {
      if (!e.find) { fail(`${a.label}: 바꿀 문구(find)가 비어 있습니다`); continue; }
      if (e.find === (e.replace ?? '')) { fail(`${a.label}: “${e.find}”${eulReul(e.find)} 같은 글로 바꾸는 지시라 고칠 것이 없습니다`); continue; }
      // 바꾼 말 뒤에 붙은 조사가 받침과 맞는지 — “사용료를” → “요금를”이 되지 않게(조문과 같은 검사)
      //   표 칸은 낱말로 끝나는 일이 많다 — 칸 끝이나 숫자 앞의 “로”ㆍ“과”ㆍ“가”는 도로명(“산내로 1328”)ㆍ부서 이름(“도시재생과”)이지 조사가 아니다(2026. 12. 23.)
      //   “보증료로 100만원”ㆍ“내는 자가”는 진짜 조사다 — 번지가 따르는 “로”(뒤에 원ㆍ명 같은 단위가 없음), 칸 전체가 도로명 한 낱말이거나 부서 이름만 늘어놓은 칸의 “과”만 뺀다
      const DEPTS = /^[가-힣A-Za-z\d·]+(?:과|실|국|팀|소|단|센터|본부)(?:\s*[ㆍ,\/\n]\s*[가-힣A-Za-z\d·]+(?:과|실|국|팀|소|단|센터|본부))*$/;
      const notJosa = (t, h) => { const rest = t.slice(h.index + h.len); return /^로\s*\d+(?:-\d+)?(?:번?길)?(?=$|[\s,)(])(?!\s*(?:원|천|만|억|명|회|개|건|일|월|년|퍼센트))/.test(rest) || (/^로\s*$/.test(rest) && !/\s/.test(t.trim())) || (/^과(?![가-힣])/.test(rest) && DEPTS.test(t.trim())); };
      const badJosa = (texts) => { for (const t of texts) { const b = josaMismatch(t, findAll(t, e.find).filter((h) => !notJosa(t, h)), e.replace ?? ''); if (b && !/\d$/.test(e.replace.trim())) return `${a.label}: “${e.replace}” 뒤에 붙는 조사 “${b.josa}”${iGa(b.josa)} 맞지 않습니다(“${e.replace}${b.josa}”) — find와 replace에 조사까지 넣으세요(예: “${e.find}${b.josa}” → “${e.replace}${b.want}”)`; } return null; };
      const rows = allRows(a).map((r, i) => ({ ...r, i }));
      // 란 이름: 정확히 같은 란 → 없으면 일부가 맞는 란. 일부만 맞는 란이 여럿이면(“강당” → 대강당·소강당) 거부
      let scope = e.row ? rows.filter((r) => r.name === norm(e.row)) : rows;
      // 괄호 없이 “대강당란”으로 돌려준 란 이름 — 보여 준 표가 “〔대강당란〕” 꼴이라 자연스러운 답이다. 뒤의 “란”을 떼고 다시 맞춘다(새 눈 검토 1)
      if (e.row && !scope.length && /란$/.test(norm(e.row))) {
        const bare = rows.filter((r) => r.name === norm(e.row).slice(0, -1));
        if (bare.length) { scope = bare; e = { ...e, row: String(e.row).trim().replace(/\s*란$/, '') }; }
      }
      // “행의 열”(허가받음의 12주 초과 과정) — 같은 행에 같은 값이 여러 칸이면 열 이름으로 한 칸을 집는다(길라잡이 381쪽 다) “별표 1의 대구청의 위치란 중”, 정답지 f-02)
      //   열은 표 머리 몇 줄에서 이름이 꼭 같은 열, 없으면 이름을 품은 열이 하나뿐일 때만
      let col = null;
      if (e.row && !scope.length && /의\s/.test(String(e.row))) {
        const at = String(e.row).lastIndexOf('의 ');
        for (let cut = at; cut > 0; cut = String(e.row).lastIndexOf('의 ', cut - 1)) {
          const rn = norm(String(e.row).slice(0, cut)), cn = norm(String(e.row).slice(cut + 2));
          const rs = rows.filter((r) => r.name === rn);
          if (!rs.length || !cn) continue;
          let base = 0; const t = a.tables.find((tb) => { if (rs[0].i < base + tb.length) return true; base += tb.length; return false; });
          const heads = t.slice(0, Math.min(3, t.length)).map((r) => r.map((c) => norm(c)));
          const ncol = Math.max(...t.map((r) => r.length));
          const eq = [...Array(ncol).keys()].filter((j) => heads.some((h) => h[j] === cn));
          const inc = [...Array(ncol).keys()].filter((j) => heads.some((h) => h[j]?.includes(cn)));
          const js = eq.length === 1 ? eq : inc.length === 1 ? inc : [];
          if (js.length) { scope = rs; col = { j: js[0], name: String(e.row).slice(cut + 2).trim() }; e = { ...e, row: String(e.row).slice(0, cut).trim() }; break; }
        }
      }
      if (e.row && !scope.length) {
        scope = norm(e.row).length >= 2 ? rows.filter((r) => r.name.includes(norm(e.row))) : [];
        const names = [...new Set(scope.map((r) => r.name))];
        if (names.length > 1) { fail(`${a.label}에서 “${e.row}”는 여러 란(${names.map((n) => n + '란').join(', ')})에 맞습니다 — 란 이름을 정확히 하나씩 주세요`); continue; }
      }
      if (e.row && !scope.length) { fail(`${a.label}에 “${e.row}”란이 없습니다`); continue; }
      // 칸마다 센다 — 바꾸기는 칸 안에서만 하므로, 칸 경계를 넘는 find(“대강당 20,000원”)는 찾은 것으로 보지 않는다
      const n = scope.reduce((s, r) => s + r.cells.reduce((t, c, j) => t + (r.cont[j] || (col && j !== col.j) ? 0 : count(c, e.find)), 0), 0);
      // 표 칸에는 없고 표 밖 비고 글(“1. … 간주함”)에 있으면 비고를 고치는 지시로 받는다 — “별표 1 비고 제1호 중 “A”를 “B”로 한다.”(길라잡이 380쪽 마), 정답지 f-04)
      if (!n && !e.row && (a.paras ?? []).some((p) => count(p, e.find))) {
        const idxs = a.paras.map((p, i) => (count(p, e.find) ? i : -1)).filter((i) => i >= 0);
        const bad = badJosa(idxs.map((i) => a.paras[i]));
        if (bad) { fail(bad); continue; }
        const nos = idxs.map((i) => a.paras[i].trim().match(/^(\d+)\s*\./)?.[1]).filter(Boolean);
        const times = idxs.reduce((t, i) => t + count(a.paras[i], e.find), 0);
        const p0 = a.paras[idxs[0]], h0 = findAll(p0, e.find)[0];
        const actual = p0.slice(h0.index, h0.index + h0.len);
        // “비고” 머리보다 앞에 있는 글(제목 줄ㆍ본문 호)은 비고가 아니다 — “별표 1 중 …”으로. 머리가 없으면 표 뒤에 번호를 붙여 적은 글만 비고로 본다.
        //   같은 번호가 둘 이상이면 “비고 제2호”가 어느 글인지 갈려 호를 적지 않는다(2026. 12. 22.)
        const noOf = (p) => p.trim().match(/^(\d+)\s*\./)?.[1];
        const headAt = a.paras.findIndex((p) => /^[\s<〈([【※*]*비\s*고/.test(p));
        const inNote = headAt >= 0 ? idxs.every((i) => i >= headAt && !tableHeads(a, headAt).has(i)) : nos.length === idxs.length && idxs.every((i) => /(?:[다함음임됨]\.?|\.)(?:\s*[<(〈][^<>()〈〉]*[>)〉])*\s*$/.test(a.paras[i])) && !a.paras.some((p) => /^\s*(?:[가-하]\.|\(?\d+\))/.test(p));
        const clear = nos.length === idxs.length && nos.every((x) => a.paras.filter((p) => noOf(p) === x).length === 1);
        const noteAt = !inNote ? '' : clear ? `비고 ${nos.map((x) => `제${x}호`).join(', ').replace(/, ([^,]*)$/, ' 및 $1')}` : '비고';
        const accepted = { ...e, find: actual, findGiven: actual !== e.find ? e.find : undefined, label: a.label, row: '', times, noteAt, key: `${a.label} 비고` };
        withSpellings(accepted, idxs.map((i) => a.paras[i]));
        Object.defineProperty(accepted, 'notes', { value: new Set(idxs), enumerable: false });
        ok.push(accepted);
        continue;
      }
      if (!n && scope.some((r) => count(r.cells.join(' '), e.find))) { fail(`${a.label}: “${e.find}”이(가) 한 칸 안에 없고 여러 칸에 걸쳐 있습니다 — find는 한 칸 안의 글자로만 잡고, 란은 row로 주세요`); continue; }
      // 지시마다 현행 표 기준으로 고칠 칸을 정한다 — 앞 지시가 바꿔 넣은 글자(10,000원→15,000원)를 다음 지시(15,000원→20,000원)가
      // 고칠 란(란 없으면 표 전체) 안에서 다시 찾으면 거부한다 — 개정문을 차례로 읽으면 앞 지시가 넣은 칸까지 고쳐 결과가 달라진다.
      // 다른 란이면 각자 현행 글자가 있던 칸만 고친다
      const cur = scope.map((r) => working(a)[r.i]);
      const grew = (k, j) => count(cur[k].cells[j], e.find) > count(scope[k].cells[j], e.find); // 앞 지시가 이 글자를 넣은 칸
      const twice = `${a.label}: “${e.find}”은(는) 앞 지시가 바꿔 넣은 글자와 겹칩니다 — 같은 칸을 두 번 고치지 말고 현행 글자에서 바로 바꾸는 한 지시로 쓰세요`;
      if (!n && cur.some((r, k) => r.cells.some((c, j) => grew(k, j)))) { fail(twice); continue; }
      if (!n) { fail(`${a.label}${e.row ? ` ${e.row}란` : ''}에 “${e.find}”이(가) 없습니다`); continue; }
      if (scope.some((r, k) => r.cells.some((c, j) => count(c, e.find) && grew(k, j)))) { fail(twice); continue; }
      // 란 없이 다른 칸의 현행 글자를 고치는데 앞 지시가 같은 글자를 다른 칸에 넣었으면, 개정문(“… 15,000원을 20,000원으로”)이
      // 앞 지시를 적용한 뒤 차례로 고치는 것으로 읽혀 실제 결과와 달라진다 — 란 이름이 있어야 받아 준다
      // 란 이름이 있으면 그 란 안의 일 — 같은 란(대강당란 10,000원→15,000원 다음 대강당란 15,000원→20,000원)을 두 번 고치는 것으로 보고 기존 문구로 거부
      if (cur.some((r, k) => r.cells.some((c, j) => grew(k, j)))) {
        // 앞 지시가 넣은 글자의 숫자 중간에 걸렸을 뿐이면(“18,000원” 안의 “8,000원”) 그 원인을 — 기존 숫자 중간 문구로
        const grown = cur.flatMap((r, k) => r.cells.filter((c, j) => grew(k, j)));
        const numOnly = grown.find((c) => findAll(c, e.find).every((h) => insideNumber(c, h, e.find)));
        if (!e.row && numOnly) { fail(`${a.label}: “${e.find}”이(가) 다른 숫자(“${numOnly}” 칸)의 일부로도 나옵니다 — 란 이름(row)을 주거나 앞뒤 글자를 넣어 find를 길게 잡으세요`); continue; }
        fail(e.row ? twice : `${a.label}: “${e.find}”은(는) 앞 지시가 다른 칸에 바꿔 넣은 글자와 같아 개정문이 차례로 고치는 것으로 읽힙니다 — 고칠 칸의 란 이름(row)을 주세요`);
        continue;
      }
      const hit = scope.flatMap((r, k) => r.cells.map((c, j) => (!r.cont[j] && (!col || j === col.j) && count(c, e.find) ? `${r.i}:${j}` : null)).filter(Boolean));
      // 칸 글자는 모두 바뀌므로 “12,000원” 안의 “2,000원”처럼 숫자 중간에 걸린 곳이 있으면 거부
      const inNum = scope.flatMap((r) => r.cells).find((c) => findAll(c, e.find).some((h) => insideNumber(c, h, e.find)));
      // 란을 주었고 그 란에 값이 꼭 같은 칸(“30”)이 있으면 거부하지 않는다 — 그 칸만 고치고 개정문은 별표를 별지로(아래 byCell, “300”까지 고치는 것으로 읽히지 않게, 정답지 f-03, 우리 판단)
      const exactInRow = e.row && /^[\d,]+$/.test(norm(e.find)) && scope.some((r) => r.cells.some((c, j) => !r.cont[j] && norm(c) === norm(e.find)));
      if (inNum && !exactInRow) { fail(`${a.label}: “${e.find}”이(가) 다른 숫자(“${inNum}” 칸)의 일부로도 나옵니다 — 란 이름(row)을 주거나 앞뒤 글자를 넣어 find를 길게 잡으세요`); continue; }
      // 개정문은 별표에 실제로 적힌 글자로 (AI가 “·”로 써도 표가 “ㆍ”면 “ㆍ”로) — 바꾸기도 이 글자로
      const cell = scope.flatMap((r) => r.cells).find((c) => findAll(c, e.find).length);
      const h = findAll(cell, e.find)[0];
      const actual = cell.slice(h.index, h.index + h.len);
      // 숫자만 바꾸는데(“11”→“12”) 그 숫자만 적힌 칸과, 글자에 붙어 그 숫자가 든 칸(“운전11”)이 한 란에 함께 있으면
      // 숫자만 적힌 칸만 고친다 — 정원표처럼 한 란에 정원 칸과 직렬별 내역 칸이 같이 있는 경우(인천 정원 규칙 실측).
      // 이때 “○○란 중 “11”을 “12”로”는 내역 칸까지 고치는 것으로 읽히므로, 개정문은 별표를 별지로 바꾸는 꼴로 쓴다(applyAnnexEdits)
      let cellsHit = hit, times = n, byCell = false;
      if (/^[\d,]+$/.test(norm(e.find))) {
        const all = allRows(a);
        const exact = hit.filter((k) => { const [ri, j] = k.split(':').map(Number); return norm(all[ri].cells[j]) === norm(e.find); });
        if (exact.length && exact.length < hit.length) { cellsHit = exact; times = exact.length; byCell = true; }
        // 숫자 표의 숫자 칸은 “서기관란 중 “39”를”로는 어느 기관 칸인지 드러나지 않는다 — 정원표 개정 관행대로 별표 전체를 별지로
        else if (a.tables.some(isCountTable)) byCell = true;
      }
      // 란 없이 “별표 1 중 A를 B로”면 비고의 같은 글자도 바뀐다 — 표 칸만 고치면 개정문과 대비표가 어긋난다
      const noteIdx = e.row || byCell ? [] : (a.paras ?? []).map((p, i) => (count(p, e.find) ? i : -1)).filter((i) => i >= 0);
      const noteNum = noteIdx.map((i) => a.paras[i]).find((p) => findAll(p, e.find).some((x) => insideNumber(p, x, e.find)));
      if (noteNum) { fail(`${a.label}: “${e.find}”이(가) 비고(“${noteNum.slice(0, 40)}”)의 다른 숫자 일부로도 나옵니다 — 란 이름(row)을 주거나 앞뒤 글자를 넣어 find를 길게 잡으세요`); continue; }
      const bad = badJosa([...cellsHit.map((k) => { const [ri, j] = k.split(':').map(Number); return allRows(a)[ri].cells[j]; }), ...noteIdx.map((i) => a.paras[i])]);
      if (bad) { fail(bad); continue; }
      times += noteIdx.reduce((s, i) => s + count(a.paras[i], e.find), 0);
      const accepted = { ...e, find: actual, findGiven: actual !== e.find ? e.find : undefined, label: a.label, row: e.row ? scope[0].name : '', shown: e.row ? `${shownRow(scope[0])}${col ? `의 ${col.name}` : ''}` : '', times, key:`${a.label}${e.row ? ` ${scope[0].name}란` : ''}` };
      // 고칠 칸(“행:칸”) — 적용할 때 이 칸만 고친다 (화면·보고서에 나가지 않게 열거하지 않는 속성으로)
      Object.defineProperty(accepted, 'cells', { value: new Set(cellsHit), enumerable: false });
      if (noteIdx.length) Object.defineProperty(accepted, 'alsoNotes', { value: new Set(noteIdx), enumerable: false });
      withSpellings(accepted, [...cellsHit.map((k) => { const [ri, j] = k.split(':').map(Number); return allRows(a)[ri].cells[j]; }), ...noteIdx.map((i) => a.paras[i])]);
      Object.defineProperty(accepted, 'byCell', { value: byCell, enumerable: false });
      ok.push(accepted);
      scope.forEach((r, k) => { cur[k].cells = cur[k].cells.map((c, j) => (cellsHit.includes(`${r.i}:${j}`) ? replaceInCell(c, actual, e.replace ?? '') : c)); });
    } else if (e.type === 'annex_rewrite') {
      const rows = String(e.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.split('|').map((c) => c.trim()));
      if (!rows.length) { fail(`${a.label}: 새 별표 내용(text)이 비어 있습니다 — “칸 | 칸” 줄로`); continue; }
      // 표가 여럿인 별표를 표 하나로 다시 쓰면 나머지 표가 말없이 사라진다 — 새 글에 절반도 남지 않은 표가 있으면 받지 않는다(2026. 12. 22.)
      if (a.tables.length > 1) {
        const all = new Set(rows.flat().map(norm));
        const lost = a.tables.map((t, i) => { const cells = [...new Set(t.flat().map(norm).filter((c) => c.length > 1))]; return cells.length && cells.filter((c) => all.has(c)).length * 2 < cells.length ? i + 1 : 0; }).filter(Boolean);
        if (lost.length) { fail(`${a.label}에는 표가 ${a.tables.length}개 있는데 새로 쓴 글에 ${lost.map((n) => `${n}번째`).join('·')} 표의 내용이 없습니다 — 표 하나만 고치려면 annex_replace로 바꿀 글자를 집어 주세요`); continue; }
      }
      ok.push({ ...e, label: a.label, rows, key: a.label });
    } else fail(`알 수 없는 별표 수정 종류: ${e.type}`);
  }
  return { ok, errors };
}

/** 칸 안 글자 바꾸기 — 검증과 같은 방법(띄어쓰기·가운뎃점 모양 무시)으로 찾아 모두 바꾼다 */
function replaceInCell(cell, find, repl) {
  const hits = findAll(cell, find);
  let out = '', pos = 0;
  for (const h of hits) { out += cell.slice(pos, h.index) + repl; pos = h.index + h.len; }
  return out + cell.slice(pos);
}

const numOf = (c) => { const t = norm(c); return t === '' ? 0 : /^[\d,]+$/.test(t) ? +t.replace(/,/g, '') : NaN; };

/** 합계 행 이름 — “소계”ㆍ“일반직 계”ㆍ“총계”. 직렬 이름 “기계”ㆍ“통계”ㆍ“회계”는 아니다(2026. 12. 22.) */
const isSumName = (n) => /계$/.test(n) && !/[기통회설]계$/.test(n);

/**
 * 숫자 표(정원표)의 합계 관계 — 현행 표에서 실제로 맞는 것만 찾아 둔다(표마다 짜임이 달라 규칙을 미리 정하지 않는다)
 *   row:  첫 숫자 칸(총계 열) = 나머지 숫자 칸의 합 — 표의 숫자 행 대부분(80%)에서 맞을 때만, 맞는 행마다
 *   col:  “○○계” 행(소계·○○직 계·총계) = 바로 아래 행들의 합 — 안쪽 합계부터 찾아, 바깥 합계는 안쪽 합계 행을 한 행으로 센다
 *         0만 든 행도 그 묶음에 넣는다 — 0명이던 직급을 늘리면 합계도 늘어야 한다(2026. 12. 23.)
 *         합계 행이 모두 위 행들의 합이면 맨 아래에 합계를 둔 표로 읽는다(dir: 'up')
 *   pair: 총괄 행(“일반직”) = 짝인 “일반직 계” 행
 * @returns { cols: 숫자 열 번호, rules: [{ kind, i, members?, j? }] }
 */
export function sumRules(t, dir = null) {
  if (!isCountTable(t)) return { cols: [], rules: [] };
  const names = rowNames(t);
  const width = Math.max(...t.map((r) => r.length));
  const body = t.slice(1);
  const cols = [...Array(width).keys()].filter((j) => body.filter((r, i) => !t.cont?.[i + 1]?.[j] && isCount(r[j] ?? '')).length * 2 > body.length);
  if (cols.length < 2) return { cols, rules: [] };
  const vals = sumValues(t, cols);
  const ok = (i) => i > 0 && vals[i].every(Number.isFinite);
  const rules = [];
  // 행: 총계 열 = 나머지 칸 합
  const rowsOk = vals.map((v, i) => ok(i) && v[0] === v.slice(1).reduce((a, b) => a + b, 0));
  const numeric = vals.filter((v, i) => ok(i)).length;
  if (cols.length >= 3 && numeric && rowsOk.filter(Boolean).length >= numeric * 0.8) rowsOk.forEach((y, i) => { if (y) rules.push({ kind: 'row', i }); });
  // 열: 합계 행 = 아래 행들의 합 (안쪽부터 — 바깥 합계가 안쪽 합계 행을 만나면 그 값만 더하고 그 묶음을 건너뛴다)
  const block = new Map(); // 합계 행 → 묶음 끝(다음 행 번호)
  const zero = (i) => ok(i) && vals[i].every((v) => v === 0);
  for (let i = t.length - 1; i > 0 && dir !== 'up'; i--) {
    if (!ok(i) || !isSumName(names[i])) continue;
    const acc = cols.map(() => 0), members = [];
    for (let j = i + 1; j < t.length;) {
      if (!ok(j)) { j++; continue; }
      vals[j].forEach((v, k) => { acc[k] += v; });
      members.push(j);
      j = block.get(j) ?? j + 1;
      if (acc.every((v, k) => v === vals[i][k])) {
        while (j < t.length && zero(j) && !isSumName(names[j])) members.push(j++);
        block.set(i, j); rules.push({ kind: 'col', i, members }); break;
      }
      if (acc.some((v, k) => v > vals[i][k])) break;
    }
  }
  // 0만 든 소계 묶음이 총계 묶음 바로 뒤에 오면 총계에 든 것이다
  for (const i of [...block.keys()].sort((a, b) => a - b)) {
    if (!zero(i) || rules.some((r) => r.kind === 'col' && r.members.includes(i))) continue;
    const host = rules.filter((r) => r.kind === 'col' && r.i < i && block.get(r.i) === i && /^[총합]?계$/.test(names[r.i])).sort((a, b) => a.i - b.i)[0];
    if (host) { host.members.push(i); block.set(host.i, block.get(i)); }
  }
  rules.sort((a, b) => (a.kind === 'col' && b.kind === 'col' ? b.i - a.i : 0));
  // 합계를 맨 아래에 둔 표 — 위에서부터 같은 방법으로. 현행 표에서는 합계 행이 모두 맞을 때만
  const sums = names.map((n, i) => (ok(i) && isSumName(n) ? i : 0)).filter(Boolean);
  if (dir === 'up' || (!dir && sums.some((i) => !block.has(i)))) {
    const from = new Map(), up = [];
    for (const i of sums) {
      const acc = cols.map(() => 0), members = [];
      for (let j = i - 1; j > 0;) {
        if (!ok(j)) { j--; continue; }
        vals[j].forEach((v, k) => { acc[k] += v; });
        members.unshift(j);
        j = from.has(j) ? from.get(j) - 1 : j - 1;
        if (acc.every((v, k) => v === vals[i][k])) {
          while (j > 0 && zero(j) && !isSumName(names[j])) members.unshift(j--);
          from.set(i, j + 1); up.push({ kind: 'col', i, members, up: true }); break;
        }
        if (acc.some((v, k) => v > vals[i][k])) break;
      }
    }
    if (dir === 'up' || (up.length === sums.length && up.some((r) => r.members.length > 1))) {
      return { cols, rules: [...rules.filter((r) => r.kind === 'row'), ...up], dir: 'up' };
    }
  }
  // 짝: “일반직” = “일반직계”
  names.forEach((n, i) => {
    const j = ok(i) && !isSumName(n) ? names.findIndex((m, k) => k !== i && m === n + '계' && ok(k)) : -1;
    if (j > 0 && vals[i].every((v, k) => v === vals[j][k])) rules.push({ kind: 'pair', i, j });
  });
  return { cols, rules };
}
function sumValues(t, cols) { return t.map((r, i) => cols.map((j) => (t.cont?.[i]?.[j] ? NaN : numOf(r[j] ?? '')))); }

/**
 * 고친 표의 합계 칸이 맞아야 할 값 — 현행에서 맞던 합계 관계(sumRules)로, 합계가 아닌 칸(서기관 본청 등)에서부터 셈한다
 *   1) 행마다 총계 열 = 나머지 칸 합  2) 합계 행 = 아래 행 합(안쪽부터, 총괄 행은 짝인 “○○ 계”의 맞는 값)  3) 총괄 행 = 짝
 * @param t 현행 표, rows 고친 뒤의 같은 꼴 표(행·칸 자리가 같음)
 * @returns { derived: 합계 칸 “행:열” Set, leafChanged: 합계가 아닌 숫자 칸을 고쳤는지,
 *            fixes: [{ i, j(표 열), from, to, text }] — 맞지 않는 합계 칸(“4급 소계란 본청 76 → 77 (아래 행 합)”) }
 */
export function sumFixes(t, rows) {
  const { cols, rules } = sumRules(t);
  if (!rules.length) return { derived: new Set(), leafChanged: false, fixes: [] };
  const nt = rows.map((r) => [...r]);
  Object.defineProperty(nt, 'cont', { value: t.cont, enumerable: false });
  const v = sumValues(nt, cols), old = sumValues(t, cols);
  const want = v.map((x) => [...x]); // 맞아야 할 값
  const why = new Map(); // “행:k” → 까닭 (합계 칸)
  const pairOf = new Map(rules.filter((r) => r.kind === 'pair').map((r) => [r.i, r.j]));
  const rowRule = new Set(rules.filter((r) => r.kind === 'row').map((r) => r.i));
  const total = new Set([...rules.filter((r) => r.kind === 'col').map((r) => r.i), ...pairOf.keys()]);
  const across = (i) => { if (rowRule.has(i)) want[i][0] = want[i].slice(1).reduce((x, y) => x + y, 0); };
  // 합계 행이 아닌 행의 총계 열부터 — 합계 행은 그 행들의 맞는 값을 더한다
  for (const i of rowRule) if (!total.has(i)) { across(i); why.set(`${i}:0`, '나머지 칸 합'); }
  for (const r of rules.filter((x) => x.kind === 'col')) {
    for (const m of r.members) if (pairOf.has(m)) want[m] = [...want[pairOf.get(m)]];
    want[r.i] = cols.map((_, k) => r.members.reduce((acc, m) => acc + want[m][k], 0));
    cols.forEach((_, k) => why.set(`${r.i}:${k}`, r.up ? '위 행 합' : '아래 행 합'));
  }
  const label = (i) => { const cells = own(t[i], t.cont?.[i]); const at = cells.findIndex(isCount); const ns = (at >= 0 ? cells.slice(0, at) : cells.slice(0, 1)).map(norm).filter(Boolean); return (ns.filter((n) => n.length > 1).length ? ns.filter((n) => n.length > 1) : ns).join(' '); };
  for (const [i, j] of pairOf) { want[i] = [...want[j]]; cols.forEach((_, k) => why.set(`${i}:${k}`, `${label(j)}와 같아야`)); }
  // 합계 행의 총계 열도 나머지 칸 합과 같아야 한다(위에서 아래 행 합으로 이미 맞음 — 까닭이 없는 칸만)
  for (const i of rowRule) if (!why.has(`${i}:0`)) why.set(`${i}:0`, '나머지 칸 합');
  for (const i of rowRule) if (total.has(i) && want[i][0] !== want[i].slice(1).reduce((x, y) => x + y, 0)) across(i);
  // 세로로 한 글자씩 쓴 묶음 이름(“총”·“괄”)은 뺀다 / 란 이름: 숫자 앞 이름 칸을 모두(“4급 소계”) — 소계는 여러 곳이라
  const head = (k) => norm(t[0][cols[k]] ?? '') || `${k + 1}째 숫자 칸`;
  const fmt = (n) => n.toLocaleString('ko-KR');
  const derived = new Set([...why.keys()].map((key) => { const [i, k] = key.split(':').map(Number); return `${i}:${cols[k]}`; }));
  const leafChanged = v.some((r, i) => i > 0 && r.some((x, k) => !why.has(`${i}:${k}`) && x !== old[i][k] && !(Number.isNaN(x) && Number.isNaN(old[i][k]))));
  const fixes = [];
  for (const [key, w] of why) {
    const [i, k] = key.split(':').map(Number);
    if (!Number.isFinite(v[i][k]) || !Number.isFinite(want[i][k]) || v[i][k] === want[i][k]) continue;
    fixes.push({ i, j: cols[k], from: v[i][k], to: want[i][k], text: `${label(i)}란 ${head(k)} ${fmt(v[i][k])} → ${fmt(want[i][k])} (${w})` });
  }
  return { derived, leafChanged, fixes: fixes.sort((x, y) => x.i - y.i || x.j - y.j) };
}

const NOTE_HEAD = /^[\s<〈([【※*]*비\s*고/;
/** 표가 여럿인 별표에서 앞 표의 비고 뒤에 오는 다음 표의 제목(“2. 지도직 공무원”) 문단 — 다음 비고 머리 바로 앞이나 맨 끝에 있는, 문장이 아닌 번호 글(2026. 12. 23.) */
function tableHeads(a, headAt) {
  const out = new Set();
  if (a.tables.length < 2) return out;
  const title = (p) => /^\s*(?:\d+|[가-하])\s*\./.test(p) && !/[다함음임됨]\s*\.?\s*$/.test(p.replace(/\s*[<(〈][^<>()〈〉]*[>)〉]\s*$/, ''));
  // 맨 끝의 글은 뒤에 비고 머리가 없어 가르기 어렵다 — 그 비고의 앞 번호에 이어지면(“1. …” 다음 “2. …”) 비고의 호다
  const goesOn = (i) => {
    const n = +(a.paras[i].match(/^\s*(\d+)\s*\./)?.[1] ?? 0);
    for (let j = i - 1; n > 1 && j >= headAt; j--) { if (new RegExp(`^(?:[^가-힣\\d]*비\\s*고\\s*[:：]?)?\\s*${n - 1}\\s*\\.`).test(a.paras[j])) return true; if (NOTE_HEAD.test(a.paras[j])) return false; }
    return false;
  };
  for (let k = headAt + 1; k <= a.paras.length; k++) {
    if (k < a.paras.length && !NOTE_HEAD.test(a.paras[k])) continue;
    for (let i = k - 1; i > headAt && title(a.paras[i]) && !(k === a.paras.length && goesOn(i)); i--) out.add(i);
  }
  return out;
}

/** 합계 행이 새 표에서도 아래 행 합과 맞는지 — 행을 더하거나 뺀 다시 쓰기는 자리로 견줄 수 없어 새 표만으로 본다(현행 합계가 모두 맞던 표만) */
function rewriteSums(t, rows) {
  const old = sumRules(t), sumRows = (x, r) => rowNames(x).map((n, i) => (i > 0 && isSumName(n) && r.cols.some((j) => isCount(x[i][j] ?? '')) ? i : 0)).filter(Boolean);
  const cols = (r) => new Set(r.rules.filter((x) => x.kind === 'col').map((x) => x.i));
  if (!old.cols.length || rows.length < 3) return [];
  // 행 수가 같아도 묶음 사이로 행을 옮겨 소계 자리가 밀렸으면 자리로 견주지 않는다(2026. 12. 23.)
  const isSum = (x) => rowNames(x).map((n) => isSumName(n)).join();
  if (rows.length === t.length && rows.every((r, i) => r.length === t[i].length) && isSum(t) === isSum(rows)) return checkSums(t, rows);
  // 줄표만 든 숫자 칸(“-”)은 없음(0)
  rows = rows.map((r, i) => (i ? r.map((c, j) => (old.cols.includes(j) && /^[-–—―]$/.test(norm(c)) ? '' : c)) : r));
  const had = cols(old), was = sumRows(t, old);
  if (!was.length || was.some((i) => !had.has(i))) return [];
  const now = sumRules(rows, old.dir ?? 'down'), has = cols(now);
  // 새로 넣은 행이 어느 합계에도 들지 않으면(소계를 그대로 두고 아래에 행만 더함) 그 합계가 모자란 것이다
  const loose = (x, r) => { const inSum = new Set(r.rules.flatMap((y) => (y.kind === 'col' ? [y.i, ...y.members] : y.kind === 'pair' ? [y.i] : []))); return rowNames(x).map((n, i) => (i > 0 && !inSum.has(i) && !isSumName(n) && r.cols.every((j) => isCount(x[i][j] ?? '')) ? i : 0)).filter(Boolean); };
  const out = loose(t, old).length ? [] : loose(rows, now).map((i) => `${rowNames(rows)[i]}란이 소계나 합계에 들어 있지 않습니다 — 합계를 확인하세요`);
  // 아래 행 합과 맞지 않는 합계 행이 있으면 그것이 까닭이다(소계를 둔 채 행을 빼면 남은 행이 모두 “들어 있지 않은” 행이 된다)
  const wrong = sumRows(rows, now).filter((i) => !has.has(i)).map((i) => `${rowNames(rows)[i]}란 합계가 ${old.dir === 'up' ? '위' : '아래'} 행 합과 맞지 않습니다`);
  if (wrong.length) return wrong;
  if (out.length) return out;
  // 새로 둔 소계가 총계에 들지 않은 것 — 위 합계에 들지 않은 합계 행이 현행보다 많다
  const tops = (x, r) => { const inside = new Set(r.rules.flatMap((y) => (y.kind === 'col' ? y.members : y.kind === 'pair' ? [y.j] : []))); return sumRows(x, r).filter((i) => !inside.has(i)); };
  const more = tops(rows, now), extra = more.length > tops(t, old).length ? more.slice(tops(t, old).length) : [];
  if (extra.length) return extra.map((i) => `${rowNames(rows)[i]}란이 ${old.dir === 'up' ? '아래' : '위'} 합계(총계)에 들어 있지 않습니다 — 합계를 확인하세요`);
  // 현행의 모든 숫자 행이 “총계 열 = 나머지 칸 합”이었는데 새 표에 어긋난 행이 있는 것
  const rowOff = (x, r) => { const y = new Set(r.rules.filter((z) => z.kind === 'row').map((z) => z.i)); return y.size ? sumValues(x, r.cols).flatMap((v, i) => (i > 0 && v.every(Number.isFinite) && !y.has(i) ? [i] : [])) : null; };
  if (rowOff(t, old)?.length !== 0) return [];
  const first = norm(rows[0][old.cols[0]] ?? '') || '첫 숫자 칸';
  return sumValues(rows, old.cols).flatMap((v, i) => (i > 0 && v.every(Number.isFinite) && v[0] !== v.slice(1).reduce((p, q) => p + q, 0) ? [`${rowNames(rows)[i]}란 ${first}${finalConsonant(first) ? '이' : '가'} 나머지 칸 합과 맞지 않습니다`] : []));
}

/** 맞지 않는 합계 칸마다 한 줄 */
export const checkSums = (t, rows) => sumFixes(t, rows).fixes.map((f) => f.text);

/** 숫자를 그 칸의 현행 꼴로(쉼표를 썼으면 쉼표, 빈 칸이던 0은 그대로 비움) */
const numLike = (cell, n, commas = false) => (n === 0 && !norm(cell) ? cell : /,/.test(cell) || commas ? n.toLocaleString('ko-KR') : String(n));

/**
 * AI가 새로 쓴 표(annex_rewrite)를 원래 별표 꼴로 — 끝에 표 행으로 붙인 비고(“비고”, “1. …” 한 칸만 든 행)는 표 밖 글로 빼고,
 * 행·열 수가 원래 표와 같고 합친 칸 자리가 비었거나 같은 글이면 원래 짜임(합친 칸·너비)을 쓴다. 비고를 빠뜨렸으면 원래 비고를 둔다
 */
/** 칸 글이 현행 그대로면 원래 줄 나눔(한 칸에 문단 둘 — “감점구분/감점사유”)을 살린다 */
const keepLines = (rows, t) => (t?.lines ? rows.map((r, i) => r.map((c, j) => (t.lines[i]?.[j] && norm(c) === norm(t[i]?.[j] ?? '') ? t.lines[i][j] : c))) : rows);
/**
 * 별표를 별지로 통째로 바꿀 때도 대비표에 바뀐 행 전후를 보이려고 — 현행 표와 새 표를 행끼리 견준다(행 수가 같을 때만, 2026. 12. 15.)
 * 법제업무편람은 별표 개정 부분에 대비표를 붙이지 않는다고 하나(5. 신ㆍ구조문대비표 등의 첨부), 검토하는 사람이 바뀐 칸을 바로 보게 덧붙인다(우리 판단)
 */
/** 세로·가로로 합친 칸에 덮인 자리 → 원래 칸 [행, 열] (원래 짜임이 있을 때) */
function coverMap(t) {
  const m = new Map();
  (t?.layout?.cells ?? []).forEach((line, i) => line.forEach((x) => { for (let y = 0; y < x.rs; y++) for (let z = 0; z < x.cs; z++) if (y || z) m.set(`${i + y}:${x.c + z}`, [i, x.c]); }));
  return m;
}
/**
 * 바뀐 행만 따로 보일 때 세로로 합친 칸 이름이 비지 않게 — 덮인 빈칸을 위 원래 칸 글로 채운다(대비표의 “허가없음” 행, 2026. 12. 15.)
 * 가로로 이어진 칸(cont)은 own()이 한 번만 남기므로 세로로 덮인 칸만 채운다
 */
function fillCovered(t, i, cells, src) {
  const m = coverMap(t);
  return cells.map((c, j) => { const o = m.get(`${i}:${j}`); return !String(c ?? '').trim() && o && o[0] < i && !t.cont?.[i]?.[j] ? String(src[o[0]]?.[o[1]] ?? '') : c; });
}
/** fillCovered로 채운 칸 표시(own 순서) — 대비표에서 위아래로 이어진 같은 이름 칸을 한 칸으로 합치려고 */
const filledFlags = (t, i, raw, filled) => own(raw.map((c, j) => !String(c ?? '').trim() && !!String(filled[j] ?? '').trim()), t.cont?.[i]);
/** 바뀐 칸을 말로 — “허가없음, 외출ㆍ조퇴ㆍ지각ㆍ결강, 12주 초과 과정: 1.0점 → 0.3점” (보고서 지시 목록) */
export function cellDiffs(t, rows) {
  if (!t || rows.length !== t.length) return [];
  const heads = Math.max(1, ...(t.layout?.cells?.[0] ?? [{ rs: 1 }]).map((x) => x.rs));
  const out = [];
  for (let i = heads; i < t.length; i++) {
    const oldR = fillCovered(t, i, t[i], t), newR = fillCovered(t, i, rows[i], rows);
    for (let j = 0; j < Math.max(oldR.length, newR.length); j++) {
      if (t.cont?.[i]?.[j] || norm(oldR[j] ?? '') === norm(newR[j] ?? '')) continue;
      const label = [];
      for (let k = 0; k < j; k++) { const v = String(newR[k] ?? '').trim(); const unitCol = Array.from({ length: heads }, (_, h) => norm(t[h]?.[k] ?? '')).includes('단위'); if (v && !unitCol && !/^[\d.,]+\s*(?:점|원|명|%)?$/.test(v) && !label.includes(v) && !t.cont?.[i]?.[k]) label.push(v); }
      const col = [...new Set(Array.from({ length: heads }, (_, h) => String(t[h]?.[j] ?? '').trim()).filter(Boolean))].at(-1) ?? '';
      out.push(`${[...label, col].filter(Boolean).join(', ')}: ${String(oldR[j] ?? '').trim() || '(빈칸)'} → ${String(newR[j] ?? '').trim() || '(빈칸)'}`);
    }
  }
  return out;
}
/**
 * 세로로 합친 머리행(두세 행)의 둘째 행부터 — [{ cells, spans, rs }], rs 0은 위 칸에 덮인 자리. 첫 행의 세로 폭은 [0].up
 * 짜임을 모르거나 칸 자리가 어긋나면 빈 목록(첫 행만 머리로 — 전과 같음) (2026. 12. 22.)
 */
function headRows(t) {
  const L = t.layout?.cells, cols = t.layout?.cols;
  const n = Math.max(1, ...(L?.[0] ?? []).map((x) => x.rs));
  if (n < 2 || n > 3 || n >= t.length || L[0].reduce((m, x) => m + x.cs, 0) !== cols) return [];
  const out = [];
  for (let i = 0; i < n; i++) {
    const at = [];
    for (let c = 0; c < cols;) {
      const own1 = L[i].find((x) => x.c === c), cover = own1 ?? L.slice(0, i).flatMap((l, k) => l.filter((x) => x.c === c && k + x.rs > i))[0];
      if (!cover) return [];
      at.push({ text: own1 ? String(t[i][c] ?? '').trim() : '', cs: cover.cs, rs: own1 ? own1.rs : 0 });
      c += cover.cs;
    }
    out.push({ cells: at.map((x) => x.text), spans: at.map((x) => x.cs), rs: at.map((x) => x.rs) });
  }
  return out;
}
function rowChanges(t, rows, table = 0) {
  if (!t || rows.length !== t.length) return [];
  const names = rowNames(t), cols = Math.max(...t.map((x) => x.length)), out = [];
  t.forEach((r, i) => {
    const cells = Array.from({ length: Math.max(r.length, rows[i].length) }, (_, j) => String(rows[i][j] ?? '').replace(/\s*\n\s*/g, ' '));
    if (cells.map(norm).join('|') === r.map(norm).join('|')) return;
    const oF = own(fillCovered(t, i, r, t), t.cont?.[i]), nF = own(fillCovered(t, i, cells, rows), t.cont?.[i]);
    const ch = { name: names[i], old: oF.join('  '), new: nF.join('  ') };
    Object.defineProperty(ch, 'cells', { value: { old: oF, new: nF }, enumerable: false });
    Object.defineProperty(ch, 'pos', { value: { table, row: i, rows: t.length, cols, header: own(t[0], t.cont?.[0]), heads: headRows(t), headerSpans: spansOf(t[0], t.cont?.[0], cols), spans: spansOf(r, t.cont?.[i], cols), filled: filledFlags(t, i, r, fillCovered(t, i, r, t)) }, enumerable: false });
    out.push(ch);
  });
  return out;
}
/**
 * 원래 합친 칸에 새 표를 맞춘다 — 합친 자리 안의 글이
 *   비었거나 같은 글이면 그대로 합치고, 나눠 적은 글을 이으면 현행 칸 글과 같으면(“감점구분” | “감점사유”) 합쳐 현행 글로,
 *   정말 다른 글이 들어갔으면 그 칸만 풀어 낱칸으로 둔다(다른 칸은 그대로 합침) (2026. 12. 15.)
 */
function fitLayout(t, rows0) {
  const rows = rows0.map((r) => [...r]);
  const txt = (i, j) => String(rows[i]?.[j] ?? '').trim();
  const cells = t.layout.cells.map(() => []);
  t.layout.cells.forEach((line, i) => line.forEach((x) => {
    if (x.cs === 1 && x.rs === 1) { cells[i].push(x); return; }
    const parts = [];
    for (let y = 0; y < x.rs; y++) for (let z = 0; z < x.cs; z++) { const v = txt(i + y, x.c + z); if (v && !parts.some((p) => norm(p) === norm(v))) parts.push(v); }
    const merged = parts.length <= 1 || norm(parts.join('')) === norm(t[i][x.c] ?? '');
    if (merged) { rows[i][x.c] = parts.length <= 1 ? parts[0] ?? '' : t[i][x.c]; cells[i].push(x); return; }
    for (let y = 0; y < x.rs; y++) for (let z = 0; z < x.cs; z++) cells[i + y].push({ c: x.c + z, cs: 1, rs: 1 });
  }));
  cells.forEach((l) => l.sort((p, q) => p.c - q.c));
  return { rows, layout: { ...t.layout, cells } };
}
/**
 * 행 수가 달라진 새 표(행을 더하거나 뺌)에도 원래 짜임을 맞춘다 (전반검토3 6번, 2026. 12. 15.)
 *   머리 행(첫 행의 가장 긴 세로 폭까지)은 원래 칸 그대로 — 합친 칸과 대각선을 둔다
 *   몸통은 현행 행과 새 행을 차례대로 짝지어(칸 글이 절반 이상 같은 행), 짝이 있는 행은 원래 칸을, 새로 든 행은
 *     세로로 합친 묶음 사이에 끼었거나 묶음 바로 아래에서 그 칸을 비웠으면 묶음에 넣고,
 *     같은 글을 나란히 적은 칸은 현행에 같은 자리의 가로로 합친 칸이 있을 때만 합친다
 *   합친 자리에 서로 다른 글이 들어 풀 수밖에 없으면 loose에 적는다 — 호출한 쪽이 “짜임을 확인하세요” 경고를 띄운다
 * @returns {{ rows, layout, loose: string[] }} | null (열 수가 늘었거나 머리 행뿐이라 맞출 수 없음)
 */
function fitLayoutRows(t, rows0) {
  const L = t.layout, cols = L.cols;
  const heads = Math.max(1, ...L.cells[0].map((x) => x.rs));
  if (rows0.length <= heads || t.length <= heads || rows0.some((r) => r.length > cols)) return null;
  const rows = rows0.map((r) => [...r]);
  const txt = (i, j) => String(rows[i]?.[j] ?? '').trim();
  // 현행 행 ↔ 새 행 짝짓기: 같은 칸 수가 가장 많게, 차례는 지키면서
  const sim = (o, n) => { let same = 0; for (let j = 0; j < cols; j++) if (norm(t[o]?.[j] ?? '') === norm(rows[n]?.[j] ?? '')) same++; return same / cols; };
  const O = t.length - heads, N = rows.length - heads;
  const dp = Array.from({ length: O + 1 }, () => new Float64Array(N + 1));
  for (let i = O - 1; i >= 0; i--) for (let j = N - 1; j >= 0; j--) { const v = sim(heads + i, heads + j); dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1], v >= 0.5 ? dp[i + 1][j + 1] + v : 0); }
  const toNew = new Map(), fresh = new Set(); // 현행 행 → 새 행, 새로 든 행
  for (let i = 0; i < heads; i++) toNew.set(i, i);
  for (let i = 0, j = 0; i < O || j < N;) {
    const v = i < O && j < N ? sim(heads + i, heads + j) : 0;
    if (i < O && j < N && v >= 0.5 && dp[i][j] === dp[i + 1][j + 1] + v) { toNew.set(heads + i, heads + j); i++; j++; }
    else if (j < N && (i >= O || dp[i][j] === dp[i][j + 1])) { fresh.add(heads + j); j++; }
    else i++;
  }
  const cells = rows.map(() => []), taken = new Set(), loose = [];
  const put = (i, x) => { cells[i].push(x); for (let y = 0; y < x.rs; y++) for (let z = 0; z < x.cs; z++) taken.add(`${i + y}:${x.c + z}`); };
  const blank = (i, x) => { for (let z = 0; z < x.cs; z++) if (txt(i, x.c + z)) return false; return true; };
  L.cells.forEach((line, o) => line.forEach((x) => {
    const hit = []; for (let y = 0; y < x.rs; y++) if (toNew.has(o + y)) hit.push(toNew.get(o + y));
    if (!hit.length) return; // 그 행이 모두 빠짐
    let from = hit[0], to = hit.at(-1);
    if (x.rs > 1 && o >= heads) {
      // 묶음 바로 아래에 새로 든 행이 그 칸을 비웠으면 묶음에 넣는다. 묶음 이름을 새로 든 윗행에 적고 원래 첫 행을 비웠을 때도 같다
      while (fresh.has(to + 1) && blank(to + 1, x) && !taken.has(`${to + 1}:${x.c}`)) to++;
      while (blank(from, x) && fresh.has(from - 1) && !blank(from - 1, x) && !taken.has(`${from - 1}:${x.c}`)) from--;
    }
    const rs = to - from + 1;
    // 세로 묶음의 첫 행을 빼면 묶음 이름이 함께 사라진다(보여 준 표에서 아래 행의 그 칸은 빈칸이다) — 남은 행에 현행 이름을 둔다(2026. 12. 22.)
    if (x.rs > 1 && !toNew.has(o) && !txt(from, x.c) && Array.from({ length: rs }, (_, y) => blank(from + y, x)).every(Boolean)) rows[from][x.c] = t[o][x.c];
    if (x.cs === 1 && rs === 1) { put(from, { ...x, rs }); return; }
    const parts = [];
    for (let y = 0; y < rs; y++) for (let z = 0; z < x.cs; z++) { const v = txt(from + y, x.c + z); if (v && !parts.some((p) => norm(p) === norm(v))) parts.push(v); }
    if (parts.length <= 1 || norm(parts.join('')) === norm(t[o][x.c] ?? '')) { rows[from][x.c] = parts.length <= 1 ? parts[0] ?? '' : t[o][x.c]; put(from, { ...x, rs }); return; }
    loose.push(parts.slice(0, 3).join(', '));
    for (let y = 0; y < rs; y++) for (let z = 0; z < x.cs; z++) put(from + y, { c: x.c + z, cs: 1, rs: 1 });
  }));
  // 새로 든 행의 남은 칸 — 현행 몸통에 같은 자리의 가로로 합친 칸이 있고 같은 글을 나란히 적었으면 합친다
  const wide = new Set(L.cells.slice(heads).flatMap((line) => line.filter((x) => x.cs > 1).map((x) => `${x.c}:${x.cs}`)));
  for (let i = heads; i < rows.length; i++) for (let j = 0; j < cols; j++) {
    if (taken.has(`${i}:${j}`)) continue;
    let cs = 1;
    for (const key of wide) { const [c, w] = key.split(':').map(Number); if (c === j && w > cs && txt(i, j) && Array.from({ length: w }, (_, z) => !taken.has(`${i}:${j + z}`) && norm(txt(i, j + z)) === norm(txt(i, j))).every(Boolean)) cs = w; }
    put(i, { c: j, cs, rs: 1 });
  }
  cells.forEach((l) => l.sort((p, q) => p.c - q.c));
  // 칸이 표를 빈틈없이, 겹치지 않게 덮을 때만 쓴다 — 어긋난 짜임으로 한글 표를 그리지 않게(못 맞춘 것으로 보고 경고)
  if (cells.reduce((n, l) => n + l.reduce((m, x) => m + x.cs * x.rs, 0), 0) !== rows.length * cols || taken.size !== rows.length * cols) return null;
  return { rows, layout: { ...L, cells }, loose };
}
/** 행 수는 같은데 한 행을 빼고 다른 곳에 새 행을 넣어 자리가 밀렸는지 — 차례를 지켜 짝지은 닮음이 제자리끼리의 닮음보다 뚜렷이 클 때(2026. 12. 22.) */
function rowsShifted(t, rows) {
  const cols = t.layout.cols, n = t.length;
  const sim = (o, k) => { let same = 0; for (let j = 0; j < cols; j++) { const x = norm(t[o]?.[j] ?? ''); if (x && x === norm(rows[k]?.[j] ?? '')) same++; } return same / cols; };
  const dp = Array.from({ length: n + 1 }, () => new Float64Array(n + 1));
  let here = 0;
  for (let i = n - 1; i >= 0; i--) { here += sim(i, i); for (let j = n - 1; j >= 0; j--) dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1], dp[i + 1][j + 1] + sim(i, j)); }
  return dp[0][0] - here >= 0.5;
}
/** 세로로 합친 칸의 아래 행에 다른 묶음 이름이 들어왔는지 — 묶음 끝 행을 빼고 다음 묶음 첫 행을 넣으면 뒤 행은 제자리라 닮음으로는 밀림이 드러나지 않는다(2026. 12. 23.) */
const regrouped = (t, rows) => t.layout.cells.some((line, o) => line.some((x) => {
  if (x.rs < 2 || x.cs > 1) return false;
  const at = (i) => norm(rows[i]?.[x.c] ?? '');
  // 다음 묶음의 이름이 이 묶음 안으로 올라온 때만 — 칸을 나눠 새 글을 적은 것은 전처럼 자리대로 본다
  const next = norm(t[o + x.rs]?.[x.c] ?? '');
  return !!next && next !== norm(t[o][x.c] ?? '') && !at(o + x.rs) && at(o + x.rs - 1) === next;
}));
/** 원래 표에 합친 칸이나 대각선이 있는지 — 짜임을 잃으면 알릴 표 */
const hasMerged = (t) => !!t?.layout?.cells.some((line) => line.some((x) => x.cs > 1 || x.rs > 1 || x.diag));
/** 표 여럿을 이어 쓴 행을 현행 표의 행 수대로 다시 나눈다 — 전체 행 수가 같을 때만, 아니면 null */
function splitTables(tables, rows) {
  if (tables.length < 2) return null;
  let at = 0;
  // 모든 칸이 빈 행은 다시 쓴 글에서 빠지기 쉽다 — 그 행만 빠졌으면 제자리에 되살린다
  const blank = (r) => !r.some((c) => norm(c));
  const full = tables.reduce((n, t) => n + t.length, 0), gaps = tables.flat().filter(blank).length;
  if (gaps && rows.length === full - gaps && !rows.some(blank)) return tables.map((t) => t.map((r) => (blank(r) ? r.map(() => '') : rows[at++])));
  if (rows.length !== full) return null;
  return tables.map((t) => rows.slice(at, (at += t.length)));
}
const BETWEEN = '표가 여럿인 별표입니다. 표 사이의 제목ㆍ설명 글을 표 아래에 모아 두었으니 제자리로 옮기세요';
/** 표가 여럿인 별표를 통째로 다시 쓴 것 — 표마다 나눠 원래 짜임을 맞춘다. 나누지 못하면 한 표로 두고 알린다(2026. 12. 22.) */
function rewriteMany(a, rw) {
  const parts = splitTables(a.tables, rw.rows ?? []);
  if (!parts) return { ...rewriteLike(a, rw), layoutWarn: `현행 별표는 표가 ${a.tables.length}개인데 새로 쓴 글과 행 수가 달라 표 하나로 합쳤습니다. 한글 파일에서 표를 나누고 표 사이 글을 제자리에 두세요` };
  const made = parts.map((rows, i) => rewriteLike({ tables: [a.tables[i]], title: '', paras: [] }, { rows }, false));
  const warn = [...made.map((m, i) => (m.layoutWarn ? `(표 ${i + 1}) ${m.layoutWarn}` : '')), a.paras?.some((p) => norm(p)) ? BETWEEN : ''].filter(Boolean).join(' / ');
  return { title: rw.title || a.title, rows: made.flatMap((m) => m.rows), tables: made.map((m) => ({ rows: m.rows, ...(m.layout ? { layout: m.layout } : {}) })), notes: a.paras ?? [], ...(warn ? { layoutWarn: warn } : {}) };
}
function rewriteLike(a, rw, takeNotes = true) {
  let rows = rw.rows ?? [];
  const cols = Math.max(0, ...rows.map((r) => r.length));
  const noteRow = (r) => r.filter((c) => String(c ?? '').trim()).length === 1 && /^\s*(?:비\s*고|\d+\.|※|주\s*[)：:])/.test(String(r.find((c) => String(c ?? '').trim()) ?? ''));
  let k = rows.length;
  while (takeNotes && cols > 1 && k > 1 && noteRow(rows[k - 1])) k--;
  const notes = rows.slice(k).map((r) => String(r.find((c) => String(c ?? '').trim())).trim());
  rows = rows.slice(0, k);
  const t = a.tables.length === 1 ? a.tables[0] : null;
  const newCols = Math.max(0, ...rows.map((r) => r.length));
  let layout = null;
  let layoutWarn = null; // 합친 칸·대각선을 원래대로 두지 못함 — 결재 전 경고로(놓침 금지)
  if (t?.layout && rows.length === t.length && rows.every((r) => r.length <= t.layout.cols) && !(hasMerged(t) && (rowsShifted(t, rows) || regrouped(t, rows)))) ({ rows, layout } = fitLayout(t, rows));
  else if (t?.layout && rows.length) {
    const fit = fitLayoutRows(t, rows);
    if (fit) { ({ rows, layout } = fit); if (fit.loose.length) layoutWarn = `합친 칸 ${fit.loose.length}곳에 서로 다른 글이 들어 낱칸으로 풀었습니다(${fit.loose[0]})`; }
    else if (hasMerged(t)) layoutWarn = rows.some((r) => r.length > t.layout.cols) ? '열 수가 원래 표와 달라 합친 칸과 대각선을 원래대로 두지 못했습니다' : '원래 표와 행을 맞추지 못해 합친 칸과 대각선을 원래대로 두지 못했습니다';
  }
  // 열을 줄여 새로 쓰면 원래 짜임의 마지막 열이 빈 칸으로 남는다 — 말없이 두지 않는다(2026. 12. 23.)
  const wide = (list) => Math.max(0, ...list.map((r) => r.length));
  if (t?.layout && layout && !layoutWarn && rows.length && newCols < wide(t.rows ?? t)) layoutWarn = `새로 쓴 표는 ${newCols}열인데 원래 표는 ${wide(t.rows ?? t)}열이라 빈 열이 남습니다`;
  return { title: rw.title || a.title, rows: keepLines(rows, t), notes: notes.length ? notes : a.paras ?? [], ...(layout ? { layout } : {}), ...(layoutWarn ? { layoutWarn } : {}) };
}

/**
 * @returns [{ label, title, header, rewrite: {title, rows}|null, changes: [{ name, old: 행 글자, new: 행 글자 }], edits }]
 */
export function applyAnnexEdits(annexes, edits) {
  const out = [];
  for (const a of annexes) {
    const mine = edits.filter((e) => e.label === a.label);
    if (!mine.length) continue;
    const rw = mine.find((e) => e.type === 'annex_rewrite');
    if (rw) {
      const like = a.tables.length > 1 ? rewriteMany(a, rw) : rewriteLike(a, rw), one = a.tables.length === 1 ? a.tables[0] : null;
      const sums = one ? rewriteSums(one, like.rows) : [];
      out.push({ label: a.label, title: a.title, header: a.header, rewrite: { ...like, cellChanges: one ? cellDiffs(one, like.rows) : (like.tables ?? []).flatMap((x, i) => cellDiffs(a.tables[i], x.rows)) }, changes: one ? rowChanges(one, like.rows) : (like.tables ?? []).flatMap((x, i) => rowChanges(a.tables[i], x.rows, i)), edits: mine, ...(sums.length ? { sums } : {}) });
      continue;
    }
    const changes = [];
    const newRows = []; // 고친 뒤의 표 전체 — 칸을 골라 고친 지시(byCell)가 있으면 별지로 붙인다
    let gi = 0; // allRows 순서의 행 번호 (검증이 정한 고칠 칸과 맞춤)
    const sums = [], filled = [];
    // 비고 글 고치기 — 표 밖 글이라 칸 없는 줄로 대비표에 낸다
    const paras = [...(a.paras ?? [])];
    for (const e of mine.filter((x) => x.notes)) for (const i of e.notes) paras[i] = replaceInCell(paras[i], e.find, e.replace ?? '');
    for (const e of mine.filter((x) => x.alsoNotes)) for (const i of e.alsoNotes) paras[i] = replaceInCell(paras[i], e.find, e.replace ?? '');
    for (const t of a.tables) {
      const names = rowNames(t);
      const before = newRows.length;
      t.forEach((r, i) => {
        const at = gi++;
        let cells = r;
        for (const e of mine) {
          if (e.notes || (e.row && e.row !== names[i])) continue;
          cells = cells.map((c, j) => (!e.cells || e.cells.has(`${at}:${j}`) ? replaceInCell(c, e.find, e.replace ?? '') : c));
        }
        newRows.push(cells);
        if (cells.join('|') !== r.join('|')) {
          const src = newRows.slice(before); // 이 표에서 지금까지 고친 행(세로로 합친 칸 이름 채우기)
          const oF = own(fillCovered(t, i, r, t), t.cont?.[i]), nF = own(fillCovered(t, i, cells, src), t.cont?.[i]);
          const ch = { name: names[i], old: oF.join('  '), new: nF.join('  ') };
          // 칸 나눔 — 대비표가 칸 경계를 살려 보이게(24차 D1·L24). 화면·기록에는 나가지 않게 열거하지 않는 속성으로
          Object.defineProperty(ch, 'cells', { value: { old: oF, new: nF }, enumerable: false });
          // 표 안 자리 — 대비표 칸 안에 별표를 표 그대로 넣을 때 머리행·앞뒤 생략을 정하려고(열거하지 않음)
          // spans: 가로로 합친 칸이 몇 열을 차지하는지(원래 표의 이어진 칸 표시 cont로) — 합친 머리행·메모 행을 그대로 그리게(새 눈 2회 1·3)
          const cols = Math.max(...t.map((x) => x.length));
          Object.defineProperty(ch, 'pos', { value: { table: a.tables.indexOf(t), row: i, rows: t.length, cols, header: own(t[0], t.cont?.[0]), heads: headRows(t), headerSpans: spansOf(t[0], t.cont?.[0], cols), spans: spansOf(r, t.cont?.[i], cols), filled: filledFlags(t, i, r, fillCovered(t, i, r, t)) }, enumerable: false });
          changes.push(ch);
        }
      });
      // 숫자 표를 고쳤으면 합계가 아직 맞는지 (현행에서 맞던 관계만)
      // 합계가 아닌 칸(서기관 본청)을 고쳤으면 그 칸이 기준 — 소계·계·총계·총괄 행과 총계 열은 코드가 셈해 채운다(AI는 고칠 칸만 정한다).
      // 합계 칸만 고쳤으면 어느 칸을 바꿀지 알 수 없어 채우지 않고 알리기만 한다
      const mine2 = newRows.slice(before);
      const tag = a.tables.length > 1 ? `(표 ${a.tables.indexOf(t) + 1}) ` : '';
      if (mine2.some((r, i) => r.join('|') !== t[i].join('|'))) {
        const f = sumFixes(t, mine2);
        if (f.fixes.length && f.leafChanged) {
          for (const x of f.fixes) newRows[before + x.i] = newRows[before + x.i].map((c, j) => (j === x.j ? numLike(t[x.i][j], x.to, t.flat().some((y) => /\d,\d{3}/.test(y))) : c));
          filled.push(...f.fixes.map((x) => tag + x.text));
          // AI가 같이 고친 합계 칸이 맞는 값과 달랐으면(덮어씀) 따로 — 보고서에서 확인하게
          sums.push(...checkSums(t, newRows.slice(before)).map((m) => tag + m));
        } else sums.push(...f.fixes.map((x) => tag + x.text));
        // 현행 합계가 원래 틀린 행은 규칙에서 빠져 자동으로 맞추지 못한다 — 말없이 두지 않는다(2026. 12. 22.)
        const R = sumRules(t), names2 = rowNames(t);
        const off = f.leafChanged ? names2.map((n, i) => (i > 0 && isSumName(n) && R.cols.some((j) => isCount(t[i][j] ?? '')) && !R.rules.some((r) => r.i === i && r.kind !== 'row') ? n : '')).filter(Boolean) : [];
        if (off.length) sums.push(`${tag}${[...new Set(off)].join('·')}란은 현행 합계가 ${R.dir === 'up' ? '위' : '아래'} 행 합과 달라 자동으로 맞추지 못했습니다`);
      }
    }
    // 칸을 골라 고친 지시가 있으면 “란 중 A를 B로”로는 정확히 쓸 수 없다 — 별표 전체를 별지로(“별표 N을 별지와 같이 한다.”)
    // 합계를 채웠으면 고친 칸이 지시보다 많다 — 별표 전체를 별지로
    (a.paras ?? []).forEach((p, i) => { if (paras[i] !== p) changes.push({ name: '비고', old: p, new: paras[i] }); });
    const rewrite = mine.some((e) => e.byCell) || filled.length ? { title: a.title, rows: a.tables.length === 1 ? keepLines(newRows, a.tables[0]) : newRows, cellChanges: a.tables.length === 1 ? cellDiffs(a.tables[0], newRows) : [], notes: paras, ...(a.tables.length === 1 && a.tables[0].layout ? { layout: a.tables[0].layout } : {}),
      ...(a.tables.length > 1 ? { tables: splitTables(a.tables, newRows).map((rows, i) => ({ rows: keepLines(rows, a.tables[i]), ...(a.tables[i].layout ? { layout: a.tables[i].layout } : {}) })), ...(paras.some((p) => norm(p)) ? { layoutWarn: BETWEEN } : {}) } : {}) } : null;
    out.push({ label: a.label, title: a.title, header: a.header, rewrite, changes, edits: mine, ...(sums.length ? { sums } : {}), ...(filled.length ? { filled } : {}) });
  }
  // 새로 두는 별표(annex_insert) — 현행 표가 없으니 새 표를 그대로 별지로 붙인다. 번호순으로 현행 별표 뒤·사이에
  for (const e of edits.filter((x) => x.type === 'annex_insert')) {
    out.push({ label: e.label, title: e.title, header: '', insert: true, rewrite: { title: e.title, rows: e.rows }, changes: [], edits: [e], ...(e.renumber ? { renumber: true, oldTitle: e.oldTitle ?? '' } : {}) });
  }
  return out.some((x) => x.insert) ? out.sort((a, b) => annexOrder(a.label) - annexOrder(b.label)) : out;
}

/** 개정문 줄: 별표마다 한 문장 (“같은 표”로 이어 씀) */
export function buildAnnexAmendment(applied) {
  const lines = [];
  for (const x of applied) {
    const L = x.label;
    if (x.insert) continue;
    if (x.rewrite) { lines.push(`${L}${eulReul(L)} 별지와 같이 한다.`); continue; }
    // 같은 글자를 같은 글자로 바꾸는 여러 란은 한 절로: “대강당란 및 소강당란 중 “A”를 각각 “B”로”
    const groups = [];
    for (const e of x.edits.flatMap((y) => (y.spellings?.length > 1 ? y.spellings.map(([find, times]) => ({ ...y, find, times })) : [y]))) {
      const g = groups.find((y) => y.find === e.find && (y.replace ?? '') === (e.replace ?? '') && y.rows.length && e.row);
      if (g) { g.rows.push(e.shown || e.row); g.times += e.times; } else groups.push({ ...e, rows: e.row ? [e.shown || e.row] : [] });
    }
    let prevWhere = null; // 바로 앞과 같은 란이면 란 이름을 되풀이하지 않고 “…로, …로”로 잇는다(2026. 12. 25.)
    const clauses = groups.reduce((out, e, i) => {
      const names = e.rows.map((r) => `${r}란`);
      const rowText = names.length > 1 ? `${names.slice(0, -1).join(', ')} 및 ${names.at(-1)}` : names[0] ?? '';
      // “별표 1의 대구청의 위치란 중 …”(길라잡이 381쪽 다)) — 란을 가리키면 ‘의’로 잇는다
      const where = e.noteAt ? `${i === 0 ? L : '같은 표'} ${e.noteAt} 중` : `${i === 0 ? L : '같은 표'}${rowText ? `의 ${rowText}` : ''} 중`;
      const a = `“${innerQuotes(e.find)}”`, b = `“${innerQuotes(e.replace ?? '')}”`;
      const each = e.times > 1 ? '각각 ' : '';
      const what = e.replace ? `${a}${eulReul(e.find)} ${each}${b}${euroRo(e.replace)}` : `${a}${eulReul(e.find)} ${each}삭제`;
      const spot = `${e.noteAt ?? ''}|${rowText}`;
      if (e.replace && rowText && spot === prevWhere) out[out.length - 1] += `, ${what}`; else out.push(`${where} ${what}`);
      prevWhere = e.replace ? spot : null;
      return out;
    }, []);
    // 셋 이상 이으면 “하고”·“하며”를 번갈아(관보 관행 — 조문 개정문과 같게)
    lines.push(clauses.map((c, i) => (i === clauses.length - 1 ? `${c}${/삭제$/.test(c) ? '한다' : ' 한다'}.` : `${c}${/삭제$/.test(c) ? '' : ' '}${clauses.length >= 3 && i % 2 === 1 ? '하며' : '하고'},`)).join(' '));
  }
  // 신설은 한 문장으로: “별표 3을 별지와 같이 신설한다.” / “별표 3 및 별표 4를 각각 별지와 같이 신설한다.”
  // 현행 번호 없는 [별표]에 번호를 붙이면 앞에 “별표를 별표 1로 하고,”
  const ins = applied.filter((x) => x.insert);
  if (ins.length) {
    const names = ins.map((x) => x.label);
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} 및 ${names.at(-1)}` : names[0];
    const pre = ins.some((x) => x.renumber) ? '별표를 별표 1로 하고, ' : '';
    lines.push(`${pre}${list}${eulReul(names.at(-1))} ${names.length > 1 ? '각각 ' : ''}별지와 같이 신설한다.`);
  }
  return lines;
}

/** 신·구조문대비표 행: 별표 머리 + 바뀐 행(개정안은 같은 말을 -----로) / 전부 바꾸면 (별지와 같음) */
export function buildAnnexCompareRows(applied) {
  const rows = [];
  let renumbered = false;
  for (const x of applied) {
    if (x.insert) {
      // 번호 없는 [별표]가 별표 1이 되면 그 행을 먼저
      if (x.renumber && !renumbered) { rows.push([[`[별표] ${x.oldTitle}`.trim(), '  (생  략)'], [`[별표 1] ${x.oldTitle}`.trim(), '  (현행 별표와 같음)']]); renumbered = true; }
      rows.push([['<신  설>'], [`[${x.label}] ${x.title}`.trim(), '  (별지와 같음)']]);
      continue;
    }
    const head = `[${x.label}] ${x.title}`.trim();
    if (x.rewrite && !x.changes?.length) { rows.push([[head, '  (생  략)'], [`[${x.label}] ${x.rewrite.title}`.trim(), '  (별지와 같음)']]); continue; }
    const headRow = [[head], [x.rewrite ? `[${x.label}] ${x.rewrite.title}`.trim() : head]];
    rows.push(headRow);
    const inTable = [];
    for (const c of x.changes) {
      if (!c.cells) { rows.push([[`  ${c.old}`], [`  ${dashDiff(c.old, c.new)}`]]); continue; }
      // 칸을 “ ｜ ”로 나눠 바뀐 칸을 그대로 보인다 — 한 줄 글을 대시로 메우면 칸 경계가 사라지고 숫자가 줄 끝에서 쪼개진다
      // (보고서·자체 대조는 이 줄을 쓰고, 한글 파일은 아래 annexGrid로 칸 안에 표를 그린다)
      const r = annexRowLines(c.cells.old, c.cells.new);
      const pad = { s: '  ', u: false };
      const row = attachMarks([[`  ${r.old}`], [`  ${r.new}`]], { cells: { old: [[pad, ...r.oSeg]], new: [[pad, ...r.nSeg]] } });
      if (c.pos) { Object.defineProperty(row, 'inAnnexTable', { value: true, enumerable: false }); inTable.push(c); }
      rows.push(row);
    }
    if (inTable.length) Object.defineProperty(headRow, 'annexGrid', { value: annexGrid(inTable), enumerable: false });
  }
  return rows;
}

/**
 * 대비표 칸 안에 넣을 별표 표 — 현행·개정안 따로 [행: [칸]] (칸은 글자 또는 밑줄 조각 [{ s, u }])
 *   머리행(표 첫 행)은 그대로, 바뀐 행만 보이고 그 앞뒤로 건너뛴 행은 한 줄 “(생  략)”/“(현행과 같음)”(행 전체 합친 칸)
 *   바뀐 행 안에서 바뀌지 않은 칸은 짧으면 그대로, 길면(12자 넘음) “(생  략)”/“(현행과 같음)” — 긴 비고가 바뀐 칸을 좁히지 않게
 *   (통째로 옮겨 적으면 ① 예시의 사용료 칸이 “20,000/원”으로 갈려, 새 눈 2회 5는 접는 쪽을 유지), 바뀐 칸은 바뀐 낱말에 밑줄
 *   행마다 spans(칸이 차지하는 열 수, 합계 = 표의 열 수) — 가로로 합친 머리칸·메모 행을 원래 표처럼 그리게(새 눈 2회 1·3)
 */
export function annexGrid(changes, short = 12) {
  const old = [], neu = [];
  const byTable = [...new Set(changes.map((c) => c.pos.table))];
  for (const tb of byTable) {
    const cs = changes.filter((c) => c.pos.table === tb).sort((a, b) => a.pos.row - b.pos.row);
    const { header, rows, cols, headerSpans } = cs[0].pos;
    const fill = (s) => Object.assign([s], { spans: [cols] });
    const hasHead = cs[0].pos.row > 0; // 첫 행(머리행) 자체가 바뀌었으면 머리행을 따로 넣지 않는다
    if (hasHead) { old.push(Object.assign([...header], { spans: headerSpans })); neu.push(Object.assign([...header], { spans: headerSpans })); }
    // 머리행이 여러 행이면 모두 싣는다(바뀐 행이 머리 안이면 전처럼 첫 행만)
    const heads = cs[0].pos.heads?.length && cs[0].pos.row >= cs[0].pos.heads.length ? cs[0].pos.heads : null;
    if (heads) for (const side of [old, neu]) side.splice(-1, 1, ...heads.map((x) => Object.assign([...x.cells], { spans: [...x.spans], rs: [...x.rs] })));
    let next = heads ? heads.length : hasHead ? 1 : 0, last = null;
    for (const c of cs) {
      if (c.pos.row > next) { old.push(fill('(생  략)')); neu.push(fill('(현행과 같음)')); }
      const n = Math.max(c.cells.old.length, c.cells.new.length);
      const o = [], w = [];
      for (let j = 0; j < n; j++) {
        const a = String(c.cells.old[j] ?? '').trim(), b = String(c.cells.new[j] ?? '').trim();
        if (a !== b) { o.push(wordSegs(a, b)); w.push(wordSegs(b, a)); } else if (j === 0 || a.length <= short) { o.push(a); w.push(b); } else { o.push('(생  략)'); w.push('(현행과 같음)'); }
      }
      const oRow = Object.assign(o, { spans: c.pos.spans }), nRow = Object.assign(w, { spans: c.pos.spans });
      // 바로 위 행과 이어지고 원래 표에서 세로로 합쳐져 있던 칸(채운 이름 — “허가받음”)은 한 칸으로 합친다(rs: 칸마다 세로 폭, 0은 위 칸에 덮임, 2026. 12. 15.)
      const prev = last && c.pos.row === next ? last : null;
      if (prev && prev.c.pos.spans.join() === c.pos.spans.join()) {
        for (let j = 0; j < n; j++) {
          if (!c.pos.filled?.[j] || String(o[j]) !== String(prev.top.o[j]) || String(w[j]) !== String(prev.top.w[j]) || typeof o[j] !== 'string') continue;
          const head = prev.head[j];
          head.o.rs[j] = (head.o.rs[j] ?? 1) + 1; head.w.rs[j] = head.o.rs[j];
          oRow.rs ??= Array(n).fill(1); nRow.rs ??= Array(n).fill(1); oRow.rs[j] = 0; nRow.rs[j] = 0;
        }
      }
      old.push(oRow); neu.push(nRow);
      oRow.rs ??= Array(n).fill(1); nRow.rs ??= Array(n).fill(1);
      last = { c, top: { o, w }, head: Array.from({ length: n }, (_, j) => (prev && oRow.rs[j] === 0 ? prev.head[j] : { o: oRow, w: nRow })) };
      next = c.pos.row + 1;
    }
    if (next < rows) { old.push(fill('(생  략)')); neu.push(fill('(현행과 같음)')); }
  }
  // 첫 행이 표 머리행이면 한글 파일에서 회색 머리행으로(head)
  const head = changes.length > 0 && Math.min(...changes.filter((c) => c.pos.table === byTable[0]).map((c) => c.pos.row)) > 0;
  return { old: Object.assign(old, { head }), new: Object.assign(neu, { head }) };
}

/** 자체 확인: 지시마다 표가 실제로 바뀌었는지 */
export function annexCheck(applied) {
  const issues = [];
  let ops = 0, okCount = 0;
  for (const x of applied) {
    if (x.rewrite) { ops++; okCount++; continue; }
    for (const e of x.edits) {
      ops++;
      const hit = x.changes.some((c) => (!e.row || c.name === e.row) && loose(c.new).includes(loose(e.replace ?? '')) && (e.replace || !loose(c.new).includes(loose(e.find))));
      if (hit) okCount++; else issues.push({ title: `${e.key}: “${e.find}” 바꾼 흔적이 표에 없음` });
    }
  }
  // 합계가 맞지 않는 곳 — 지시는 반영됐지만 소계·계·총계를 함께 고치지 않은 것
  // 별표마다 한 줄(“별표 2 합계가 맞지 않는 칸 9곳: 서기관란 총계 54 → 55 (나머지 칸 합), …”)
  const withSums = applied.filter((x) => x.sums?.length);
  issues.push(...withSums.map((x) => ({ title: `${x.label} 합계가 맞지 않는 칸 ${x.sums.length}곳: ${x.sums.join(', ')}`, sums: x.sums })));
  const sums = withSums.reduce((n, x) => n + x.sums.length, 0);
  // 코드가 채운 합계 칸 — 오류가 아니라 알림(보고서에 목록으로)
  const filled = applied.filter((x) => x.filled?.length).map((x) => ({ label: x.label, items: x.filled }));
  const nFilled = filled.reduce((n, x) => n + x.items.length, 0);
  return { summary: { ops, ok: okCount, errors: issues.length, ...(sums ? { sums, sumAnnexes: withSums.length } : {}), ...(nFilled ? { filled: nFilled } : {}) }, issues, ...(nFilled ? { filled } : {}) };
}
