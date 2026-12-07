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
import { eulReul, euroRo } from './josa.js';
import { getAnnex } from '../law/api.js';
import { isAnnexEntry } from './annex.js';

export const isFormEdit = (e) => e?.type === 'form_replace';

/** “별지1호 서식”·“별지 제1호 서식”·“별지 제1호의2서식” → “별지 제1호서식”(가지번호 유지). 못 읽으면 null */
export function formLabel(target) {
  const m = String(target ?? '').replace(/\s+/g, '').match(/^\[?별지제?(\d+)호(?:의(\d+))?서식\]?$/);
  return m ? `별지 제${m[1]}호${m[2] ? '의' + m[2] : ''}서식` : null;
}
const formNo = (label) => { const m = label.match(/제(\d+)호(?:의(\d+))?/); return +m[1] * 1000 + (+m[2] || 0); };

/** 검증 — { ok: [다듬은 지시], errors: [{ edit, message }] } */
export function validateForms(edits) {
  const ok = [], errors = [];
  for (const e of edits) {
    const label = formLabel(e.target);
    if (!label) { errors.push({ edit: e, message: `서식 자리 “${e.target}”을(를) 읽지 못했습니다 — “별지 제1호서식”처럼 적어 주세요` }); continue; }
    if (!String(e.find ?? '').trim()) { errors.push({ edit: e, message: `${label}: 바꿀 글자(find)가 비어 있습니다` }); continue; }
    if (e.replace == null || !String(e.replace).trim()) { errors.push({ edit: e, message: `${label}: 새 글자(replace)가 비어 있습니다` }); continue; }
    if (ok.some((x) => x.label === label && x.find === e.find)) { errors.push({ edit: e, message: `${label}의 “${e.find}” 바꾸기가 두 번 있습니다` }); continue; }
    ok.push({ ...e, target: label, label, key: `${label}:${e.find}`, level: 'form', loc: null });
  }
  return { ok, errors };
}

/** 개정문 줄 — 같은 (find → replace)는 서식을 묶어 “각각” */
export function buildFormAmendment(forms) {
  const groups = new Map();
  for (const f of forms) {
    const k = `${f.find}\u0000${f.replace}`;
    if (!groups.has(k)) groups.set(k, { find: f.find, replace: f.replace, labels: [] });
    groups.get(k).labels.push(f.label);
  }
  return [...groups.values()]
    .sort((a, b) => formNo(a.labels[0]) - formNo(b.labels[0]))
    .map((g) => {
      const labels = [...new Set(g.labels)].sort((a, b) => formNo(a) - formNo(b));
      const where = labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(', ')} 및 ${labels.at(-1)}`;
      return `${where} 중 “${g.find}”${eulReul(g.find)} ${labels.length > 1 ? '각각 ' : ''}“${g.replace}”${euroRo(g.replace)} 한다.`;
    });
}

/** 대비표 행 — 서식마다 한 행 */
export function buildFormCompareRows(forms) {
  return [...forms]
    .sort((a, b) => formNo(a.label) - formNo(b.label))
    .map((f) => {
      const at = `[${f.label}]${f.where ? ` ${String(f.where).trim()}` : ''}`;
      return [[`${at} “${f.find}”`], [`${at} “${f.replace}”`]];
    });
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

/** 조례의 별지 서식 글 → { forms: Map(라벨 → 글), pool: 번호 모르는 글, unread: [제목], files: 읽은 파일 수 } */
export async function loadFormTexts(ord, { get = getAnnex } = {}) {
  const forms = new Map(), pool = [], unread = [];
  let files = 0;
  for (const a of ord.annexes ?? []) {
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
