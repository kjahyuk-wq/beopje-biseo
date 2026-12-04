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
 * 서식 파일(한글 첨부)은 읽지 않는다 — 찾을 글자가 실제로 있는지는 확인하지 못하므로 결과에 확인 안내를 붙인다.
 * (인재개발원 학칙 별지 서식 개정, 2026. 12. 4.)
 */
import { eulReul, euroRo } from './josa.js';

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
