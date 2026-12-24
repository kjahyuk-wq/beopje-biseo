/**
 * 별지 서식 글자 바꾸기(form_replace) — 개정문 줄과 신·구조문대비표 행.
 *
 *   { type: 'form_replace', target: '별지 제1호서식', find: '교학과장', replace: '교육운영과장', where: '허가원 중 결재란' }
 *
 * 개정문(법제처 자치법규 입안 관행):
 *   서식 하나:   별지 제2호서식 중 “제9조에 따라”를 “제9조 및 제11조에 따라”로 한다.
 *   여러 서식에서 같은 글자: 별지 제1호서식 및 별지 제4호서식 중 “교학과장”을 각각 “교육운영과장”으로 한다.
 * 대비표: 서식마다 한 행 — [별지 제1호서식] 허가원 중 결재란 “교학과장” / … “교육운영과장”
 *
 * 서식 파일(한글 첨부)은 법제처에서 받을 수 있으면 읽어 찾을 글자가 있는지 본다(loadFormTexts·checkForms, 아래). 못 읽으면 확인 안내를 붙인다.
 * (인재개발원 학칙 별지 서식 개정, 2026. 12. 4.)
 */
import { eulReul, euroRo, iGa, finalConsonant, eunNeun } from './josa.js';
import { innerQuotes } from './render.js';
import { getAnnex } from '../law/api.js';
import { isAnnexEntry, attachmentsOf, hasAttachmentSource } from './annex.js';


export const isFormEdit = (e) => e?.type === 'form_replace' || e?.type === 'form_insert';
export const isFormInsert = (e) => e?.type === 'form_insert';

/** “별지1호 서식”·“별지 제1호 서식”·“별지 제1호의2서식” → “별지 제1호서식”(가지번호 유지). 못 읽으면 null */
export function formLabel(target) {
  const m = String(target ?? '').replace(/\s+/g, '').match(/^\[?별지제?(\d+)호(?:의(\d+))?서식\]?$/);
  return m ? `별지 제${m[1]}호${m[2] ? '의' + m[2] : ''}서식` : null;
}

/** “별지 서식”·“[별지 제3호서식]”·“별지 제2호의2서식” → { label, n, sub } (번호 없는 서식은 n 0). 서식 이름이 아니면 null */
export function parseFormLabel(s) {
  const t = String(s ?? '').replace(/\s+/g, '');
  if (/^\[?별지서식\]?$/.test(t)) return { label: '별지 서식', n: 0, sub: 0 };
  const label = formLabel(t);
  if (!label) return null;
  const m = label.match(/제(\d+)호(?:의(\d+))?/);
  return { label, n: +m[1], sub: +m[2] || 0 };
}
/** 번호순 정렬 열쇠 — 번호 없는 서식은 1, 가지번호는 그 뒤 */
const formNo = (label) => { const p = parseFormLabel(label); return p ? (p.n || 1) * 1000 + p.sub : 1e9; };
export const formOrder = formNo;

/**
 * 새 서식 글(text) → 문단과 표. “ | ”가 든 줄은 표의 한 행, 이어진 행은 한 표로 묶는다
 * @returns [{ type: 'para', text } | { type: 'table', rows: [[칸]] }]
 */
export function formBlocks(text) {
  const out = [];
  for (const raw of String(text ?? '').split('\n')) {
    const l = raw.trim();
    if (!l) continue;
    if (l.includes('|')) {
      const cells = l.split('|').map((c) => c.trim());
      const last = out.at(-1);
      if (last?.type === 'table') last.rows.push(cells); else out.push({ type: 'table', rows: [cells] });
    } else out.push({ type: 'para', text: l });
  }
  return out;
}

/**
 * 별지 서식 신설(form_insert) 검증 — 번호 규칙은 별표 신설과 같다(번호를 밀어내지 않는다, 가운데는 가지번호)
 *   현행 서식 없음: 하나면 번호 없이 “별지 서식”(“별지 제1호서식” 하나는 고치고 알림), 둘 이상이면 “별지 제1호서식”부터
 *   현행 [별지 서식] 하나(번호 없음): 새 서식은 “별지 제2호서식” — 개정문은 “별지 서식을 별지 제1호서식으로 하고, …”
 *   현행 별지 제1호~제n호서식: “별지 제n+1호서식” 또는 가지번호 “별지 제k호의2서식”
 * @param existing [{ label, title }] 현행 서식
 * @param others 받아들인 form_replace — 번호를 고치는 신설과 같은 [별지 서식]을 고치면 거부
 */
function validateFormInserts(existing, inserts, others) {
  const ok = [], errors = [];
  const cur = existing.map((x) => ({ ...parseFormLabel(x.label), title: x.title ?? '' })).filter((x) => x.label);
  const have = new Set(cur.map((x) => x.label));
  const unnum = cur.find((x) => !x.n);
  const lb = (n, sub = 0) => `별지 제${n}호${sub ? '의' + sub : ''}서식`;
  for (const e of inserts) {
    const fail = (message) => errors.push({ edit: e, message });
    const p = parseFormLabel(e.target);
    if (!p) { fail(`“${e.target}”${eunNeun(e.target)} 서식 이름이 아닙니다 — “별지 서식”·“별지 제3호서식”·“별지 제2호의2서식”처럼`); continue; }
    if (!String(e.title ?? '').trim()) { fail(`${p.label}: 새 서식 제목(title)을 넣어 주세요 — 예: 강사 등록 신청서`); continue; }
    const blocks = formBlocks(e.text);
    if (!blocks.length) { fail(`${p.label}: 새 서식 내용(text)이 비어 있습니다 — 문단은 한 줄씩, 표의 행은 칸을 “ | ”로 나눠 한 줄씩`); continue; }
    if (have.has(p.label)) { fail(`${p.label}${eunNeun(p.label)} 이미 있습니다 — 현행 서식 글자를 고치려면 form_replace, 새 서식은 다음 번호로`); continue; }
    const added = ok.map((x) => x.label);
    let renumber = false;
    if (!have.size) {
      if (p.n > 1 || p.sub) { fail(`현행 서식이 없어 ${p.label}부터 둘 수 없습니다 — 새 서식이 하나면 “별지 서식”, 여럿이면 “별지 제1호서식”부터`); continue; }
    } else if (unnum && !cur.some((x) => x.n)) {
      const isNewUnnum = !existing.length || added.includes('별지 서식');
      if (isNewUnnum) { fail('새 서식이 둘 이상이면 번호 없는 “별지 서식”이 아니라 “별지 제1호서식”, “별지 제2호서식”으로 두세요'); continue; }
      if (p.n !== 2 + added.length || p.sub) { fail(`현행에 번호 없는 [별지 서식]이 있습니다 — 새 서식은 “${lb(2 + added.length)}”으로 두세요(현행 서식은 별지 제1호서식이 됩니다)`); continue; }
      if (others.some((x) => x.label === '별지 서식')) { fail('현행 [별지 서식]의 글자를 고치는 지시와 서식 번호를 붙이는 신설은 함께 할 수 없습니다 — 따로 하세요'); continue; }
      renumber = true;
    } else {
      const max = Math.max(0, ...cur.map((x) => x.n || 1), ...added.map((l) => parseFormLabel(l).n || 1));
      if (p.n === 0) { fail(`현행에 서식이 여럿 있어 번호 없는 “별지 서식”은 둘 수 없습니다 — “${lb(max + 1)}” 또는 가지번호로`); continue; }
      if (!p.sub) {
        if (p.n <= max) { fail(`${p.label}${eulReul(p.label)} 새로 두면 현행 서식 번호를 밀어냅니다 — 끝에 두려면 “${lb(max + 1)}”, 사이에 두려면 가지번호(“${lb(p.n === 1 ? 1 : p.n - 1, 2)}”)`); continue; }
        if (p.n > max + 1) { fail(`서식 번호를 건너뜁니다 — 새 서식은 “${lb(max + 1)}”으로 두세요`); continue; }
      } else {
        if (!have.has(lb(p.n))) { fail(`${lb(p.n)}${iGa(lb(p.n))} 없어 ${p.label}${eulReul(p.label)} 둘 수 없습니다`); continue; }
        if (p.sub < 2) { fail(`가지번호는 “${lb(p.n, 2)}”부터입니다`); continue; }
        if (p.sub > 2 && !have.has(lb(p.n, p.sub - 1))) { fail(`${lb(p.n, p.sub - 1)}${iGa(lb(p.n, p.sub - 1))} 없어 ${p.label}${eulReul(p.label)} 둘 수 없습니다`); continue; }
      }
    }
    have.add(p.label);
    ok.push({ ...e, type: 'form_insert', target: p.label, label: p.label, title: String(e.title).trim(), blocks, key: p.label, level: 'form', loc: null, ...(renumber ? { renumber: true, oldTitle: unnum.title } : {}) });
  }
  if (!existing.length && ok.length === 1 && ok[0].label === '별지 제1호서식') {
    Object.assign(ok[0], { target: '별지 서식', label: '별지 서식', key: '별지 서식' });
    Object.defineProperty(ok[0], 'note', { value: '서식이 하나뿐이라 “별지 제1호서식”을 번호 없는 “별지 서식”으로 고쳤습니다(서식이 하나면 번호를 붙이지 않음). 조문의 인용도 “별지 서식”으로 쓰세요', enumerable: false });
  }
  return { ok, errors };
}

/**
 * 검증 — { ok: [다듬은 지시], errors: [{ edit, message }] }
 * @param opts.labels 현행 서식 [{ label, title }] — 서식 신설(form_insert)의 번호 규칙에 쓴다(없으면 서식 없음으로 본다)
 */
export function validateForms(edits, { labels = null } = {}) {
  const ok = [], errors = [];
  const inserts = edits.filter(isFormInsert);
  for (const e of edits.filter((x) => !isFormInsert(x))) {
    // 번호 없는 “별지 서식” — 현행에 그렇게 하나만 있을 때
    const label = formLabel(e.target) ?? (parseFormLabel(e.target)?.n === 0 && (labels ?? []).some((x) => parseFormLabel(x.label)?.n === 0) ? '별지 서식' : null);
    if (!label) { errors.push({ edit: e, message: `서식 자리 “${e.target}”${eulReul(e.target)} 읽지 못했습니다 — “별지 제1호서식”처럼 적어 주세요` }); continue; }
    if (!String(e.find ?? '').trim()) { errors.push({ edit: e, message: `${label}: 바꿀 글자(find)가 비어 있습니다` }); continue; }
    if (e.replace == null || !String(e.replace).trim()) { errors.push({ edit: e, message: `${label}: 새 글자(replace)가 비어 있습니다` }); continue; }
    if (ok.some((x) => x.label === label && x.find === e.find)) { errors.push({ edit: e, message: `${label}의 “${e.find}” 바꾸기가 두 번 있습니다` }); continue; }
    ok.push({ ...e, target: label, label, key: `${label}:${e.find}`, level: 'form', loc: null });
  }
  if (inserts.length) {
    const ins = validateFormInserts(labels ?? [], inserts, ok);
    ok.push(...ins.ok); errors.push(...ins.errors);
  }
  return { ok, errors };
}

/** 개정문 줄 — 같은 (find → replace)는 서식을 묶어 “각각” */
export function buildFormAmendment(all) {
  const forms = all.filter((f) => !isFormInsert(f));
  const groups = new Map();
  for (const f of forms) {
    // 고칠 곳(앞쪽·뒤쪽·칸)도 개정문에 — 대비표에만 쓰면 둘이 달라진다(길라잡이 386쪽, 전반검토3 Codex 3)
    // 자리 이름에 ‘중’이 들었으면(“허가원 중 처리계획 결재란”) “… 중 … 중”으로 겹치지 않게 ‘의’로 잇고, 끝의 ‘중’은 뗀다(우리 판단 — 길라잡이 386쪽 예시는 “서식 앞쪽 ○○란 중”)
    const at = String(f.where ?? '').trim().replace(/\s+중$/, '').replace(/\s+중\s+/g, '의 ');
    const k = `${f.find}\u0000${f.replace}\u0000${at}`;
    if (!groups.has(k)) groups.set(k, { find: f.find, replace: f.replace, at, labels: [] });
    groups.get(k).labels.push(f.label);
  }
  return [...groups.values()]
    .sort((a, b) => formNo(a.labels[0]) - formNo(b.labels[0]))
    .map((g) => {
      const labels = [...new Set(g.labels)].sort((a, b) => formNo(a) - formNo(b));
      const where = (labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(', ')} 및 ${labels.at(-1)}`) + (g.at ? ` ${g.at}` : '');
      return `${where} 중 “${innerQuotes(g.find)}”${eulReul(g.find)} ${labels.length > 1 ? '각각 ' : ''}“${innerQuotes(g.replace)}”${euroRo(g.replace)} 한다.`;
    })
    .concat(formInsertLine(all.filter(isFormInsert)));
}

/** 신설은 한 문장: “별지 제3호서식을 별지와 같이 신설한다.” / “… 및 …를 각각 별지와 같이 신설한다.” — 번호 없는 [별지 서식]에 번호를 붙이면 앞에 “별지 서식을 별지 제1호서식으로 하고,” */
function formInsertLine(ins) {
  if (!ins.length) return [];
  const names = [...ins].sort((a, b) => formNo(a.label) - formNo(b.label)).map((x) => x.label);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} 및 ${names.at(-1)}` : names[0];
  const pre = ins.some((x) => x.renumber) ? '별지 서식을 별지 제1호서식으로 하고, ' : '';
  return [`${pre}${list}${eulReul(names.at(-1))} ${names.length > 1 ? '각각 ' : ''}별지와 같이 신설한다.`];
}

/** 대비표 행 — 서식마다 한 행 */
export function buildFormCompareRows(forms) {
  const rows = [];
  let renumbered = false;
  for (const f of [...forms].sort((a, b) => formNo(a.label) - formNo(b.label) || (isFormInsert(a) ? 1 : 0) - (isFormInsert(b) ? 1 : 0))) {
    if (isFormInsert(f)) {
      if (f.renumber && !renumbered) { rows.push([[`[별지 서식] ${f.oldTitle ?? ''}`.trim(), '  (생  략)'], [`[별지 제1호서식] ${f.oldTitle ?? ''}`.trim(), '  (현행 서식과 같음)']]); renumbered = true; }
      rows.push([['<신  설>'], [`[${f.label}] ${f.title}`.trim(), '  (별지와 같음)']]);
      continue;
    }
    rows.push((() => {
      const at = `[${f.label}]${f.where ? ` ${String(f.where).trim()}` : ''}`;
      return [[`${at} “${f.find}”`], [`${at} “${f.replace}”`]];
    })());
  }
  return rows;
}

/**
 * 현행 별지 서식 이름 — 서식 신설의 번호 규칙에 쓴다. 첨부 제목에 번호가 없으면(한 파일에 여러 서식) 파일을 읽어 문단 머리로 찾는다
 * @returns { labels: [{ label, title }], unsure: 번호를 다 읽지 못함 }
 */
export async function existingFormLabels(ord, { get = getAnnex, attachments = null } = {}) {
  const entries = (await attachmentsOf(ord, attachments)).filter(isFormEntry);
  const out = new Map();
  let unsure = false, needRead = false;
  for (const a of entries) {
    const t = String(a.title ?? '');
    const lb = labelAt(t);
    if (lb) { out.set(lb, t.replace(/^\s*[[【〔(]?\s*별\s*지[^\]】〕)]*[\]】〕)]\s*/, '')); continue; }
    needRead = true;
  }
  if (needRead) {
    const loaded = await loadFormTexts({ annexes: entries.filter((a) => !labelAt(a.title)) }, { get }).catch(() => null);
    for (const k of loaded?.forms?.keys() ?? []) if (!out.has(k)) out.set(k, '');
    if (!loaded || loaded.unread.length || (loaded.pool && !loaded.forms.size)) {
      unsure = true;
      // 번호를 찾지 못한 서식 파일이 하나뿐이면 번호 없는 [별지 서식]으로 본다
      if (!out.size && entries.length === 1) out.set('별지 서식', String(entries[0].title ?? '').replace(/^\s*[[【〔(]?\s*별\s*지\s*서\s*식[\]】〕)]?\s*/, ''));
    }
  }
  return { labels: [...out].map(([label, title]) => ({ label, title })), unsure };
}

// ── 서식 파일 읽기(2026. 12. 4.) ─────────────────────────────────────────────────────────────
// 법제처 자치법규의 별지 서식은 한글 첨부로 온다. 제목은 “[별지 제1호서식] ○○ 신청서”도 있지만
// “별지서식”·“[별지 서식] 등록신청서 등”처럼 한 파일에 여러 서식을 담은 것이 많다(대전 자치법규 실측) —
// 그래서 파일 안 문단 머리의 “[별지 제N호서식]”으로 나누고, 번호를 모르는 글은 한데 모아(pool) 찾는다.
// 훈령·예규와 원문을 직접 넣은 경우(ordinance_text)는 서식 파일이 없어 예전처럼 “읽지 않음”으로 둔다.

const FORM_HEAD = /^\s*[[【〔(]?\s*별\s*지\s*제?\s*(\d+)\s*호(?:\s*의\s*(\d+))?\s*서\s*식/;
const labelAt = (s) => { const m = String(s ?? '').match(FORM_HEAD); return m ? `별지 제${m[1]}호${m[2] ? '의' + m[2] : ''}서식` : null; };
const squash = (s) => String(s ?? '').replace(/\s+/g, '');
const isFormEntry = (a) => !isAnnexEntry(a) && /서\s*식|별\s*지/.test(`${a.title ?? ''} ${a.kind ?? ''}`);

/** 서식 파일을 받을 곳이 있는가 — 법제처 첨부가 있거나, ELIS 훈령·예규(src/ordinance/annex.js attachmentsOf) */
export const hasFormSource = hasAttachmentSource;

/** 조례의 별지 서식 글 → { forms: Map(라벨 → 글), pool: 번호 모르는 글, unread: [제목], files: 읽은 파일 수 } */
export async function loadFormTexts(ord, { get = getAnnex, attachments = null } = {}) {
  const forms = new Map(), pool = [], unread = [];
  let files = 0;
  for (const a of await attachmentsOf(ord, attachments)) {
    if (!isFormEntry(a)) continue;
    let blocks;
    try { blocks = a.download ? await get(a.download) : (a.text ? [{ type: 'para', text: a.text }] : null); } catch { unread.push(a.title || '별지 서식'); continue; }
    if (!blocks) continue;
    files++;
    let cur = labelAt(a.title);
    const add = (t) => { if (!t?.trim()) return; if (cur) forms.set(cur, `${forms.get(cur) ?? ''}\n${t}`); else pool.push(t); };
    for (const b of blocks) {
      if (b.type === 'para') { cur = labelAt(b.text) ?? cur; add(b.text); continue; }
      for (const t of (b.rows ?? []).flat(2)) { if (typeof t === 'string') { cur = labelAt(t) ?? cur; add(t); } }
    }
  }
  return { forms, pool: pool.join('\n'), unread, files };
}

const countIn = (hay, needle) => { let n = 0, i = 0; const h = squash(hay), k = squash(needle); if (!k) return 0; while ((i = h.indexOf(k, i)) !== -1) { n++; i += k.length; } return n; };

/**
 * 서식 지시마다 실제 서식에 바꿀 글자가 있는지.
 * @returns [{ label, find, state: 'found'|'notFound'|'missing'|'unread', count, pooled }]
 *   pooled: 번호 머리가 없는 서식 파일에서 찾음(어느 서식인지는 확인 못 함)
 */
export function checkForms(forms, loaded) {
  return forms.map((f) => {
    const base = { label: f.label, find: f.find };
    if (!loaded || (!loaded.files && !loaded.unread.length)) return { ...base, state: 'unread' };
    const own = loaded.forms.get(f.label);
    const src = own ?? loaded.pool;
    if (!src) return { ...base, state: loaded.unread.length ? 'unread' : 'missing' };
    const count = countIn(src, f.find);
    return { ...base, state: count ? 'found' : 'notFound', count, pooled: !own };
  });
}

/** 확인 결과 → 검토할 것(파일 이름에 _검토필요가 붙는 경고)과 서식 확인(안내) */
export function formCheckLines(checks) {
  const warn = [], info = [];
  const unread = [...new Set(checks.filter((c) => c.state === 'unread').map((c) => c.label))];
  if (unread.length) warn.push(`별지 서식 ${unread.join(', ')}: 서식 파일을 읽지 못했습니다 — 바꿀 글자가 서식에 실제로 있는지, 같은 글자가 더 있는지 확인하세요`);
  for (const c of checks) {
    if (c.state === 'missing') warn.push(`${c.label}: 현행 자치법규에 이 서식이 없습니다 — 서식 번호를 확인하세요`);
    else if (c.state === 'notFound') warn.push(`${c.label}: 서식에서 “${c.find}”${eulReul(c.find)} 찾지 못했습니다 — 글자를 확인하세요(그림으로 붙인 글자는 읽지 못할 수 있습니다)`);
    else if (c.state === 'found') info.push(`${c.label}: “${c.find}” ${c.count}곳 있음${c.count > 1 ? ' — 개정문대로면 모두 바뀝니다' : ''}${c.pooled ? ' (서식 번호가 나뉘지 않은 파일에서 찾음 — 그 서식에 있는지 확인하세요)' : ''}`);
  }
  return { warn, info };
}
