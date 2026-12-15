/**
 * 조례 정비안 초안 (LLM) — 현행 조례(위치 표시) + 개정 요청(+ 상위법 개정 내용) → 수정 지시(JSON).
 * 수정 지시는 코드가 검증하고(edits.js), 거부된 지시가 있으면 이유를 붙여 한 번 다시 쓰게 한다.
 * 개정문·대비표는 LLM이 아니라 코드가 만든다 — 법제 문형과 대조 일치를 보장하기 위해.
 */
import { checkRequired } from '../llm/index.js';
import { llmCacheDir, llmCacheKey, readLlmCache, writeLlmCache } from '../llm/cache.js';
import { renderStructure } from './structure.js';
import { validateEdits } from './edits.js';
import { isAnnexEdit, validateAnnexEdits, renderAnnexes } from './annex.js';
import { isFormEdit, isFormInsert, validateForms, checkForms } from './forms.js';
import { resolveHome } from '../home.js';
import { eulReul, iGa } from './josa.js';

export const EDIT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['no_change_needed', 'summary', 'reason', 'main_points', 'edits', 'addenda'],
  properties: {
    no_change_needed: { type: 'boolean', description: '고칠 필요가 없으면 true (edits는 빈 배열)' },
    summary: { type: 'string', description: '담당자용 한두 문장: 무엇을 왜 고치는지, 또는 고칠 필요가 없는 이유' },
    reason: { type: 'string', description: '제·개정 이유 — 조례안 문체(“~하려는 것임”) 2~4문장' },
    main_points: { type: 'array', items: { type: 'string' }, description: '주요내용 — 입법예고문·제안설명용. 한 줄씩, 가. 나. 없이, 끝에 (안 제N조) 식으로 위치 표시' },
    edits: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['type', 'target', 'find', 'replace', 'title', 'text', 'why'],
        properties: {
          type: { type: 'string', enum: ['replace', 'rewrite', 'insert', 'delete', 'title'] },
          target: { type: 'string', description: '현행 조문 목록의 [ ] 안 위치 그대로. 예: 제8조제4호, 제5조제1항제3호, 신설 시 새 위치' },
          find: { type: 'string', description: 'replace: 현행 문구에 그대로 있는 바꿀 부분 (짧게, 한 번만 나오게). 그 밖에는 빈 문자열' },
          replace: { type: 'string', description: 'replace: 바뀐 문구 / title: 새 제목(괄호 없이). 그 밖에는 빈 문자열' },
          title: { type: 'string', description: '새 조를 신설할 때 조 제목. 그 밖에는 빈 문자열' },
          text: { type: 'string', description: 'insert·rewrite: 새 문구 (번호 머리 없이 본문만. 새 조는 ①② 항 포함 가능). 그 밖에는 빈 문자열' },
          why: { type: 'string', description: '이 수정이 필요한 이유 한 문장' },
        },
      },
    },
    addenda: { type: 'array', items: { type: 'string' }, description: '부칙 문장. 기본 “이 조례는 공포한 날부터 시행한다.” 경과조치가 필요하면 추가' },
  },
};

export const systemFor = (home) => `당신은 ${home.legalOffice}에서 자치법규 입안을 맡은 주무관입니다.
현행 조례(조문마다 [위치] 표시)와 개정 요청을 보고, 필요한 최소한의 수정 지시를 씁니다.
개정문과 신·구조문대비표는 프로그램이 수정 지시로부터 만들므로, 수정 지시만 정확하면 됩니다.

수정 지시 규칙
- target은 현행 조문 목록의 [ ] 안 위치를 그대로 씁니다.
- 문구 일부만 바꿀 때는 replace. find는 현행 문구에 글자 그대로 있는 부분이어야 하고, 그 조문 안에서 한 번만 나오도록 짧게 잡습니다.
- 항·호 전체를 새로 쓸 때는 rewrite (text에는 번호 머리 없이 본문만).
- 새 항·호는 insert. 맨 뒤 번호로만 넣을 수 있습니다. 중간에 넣어야 하면 가지번호(예: 제4호의2, 제8조의2)를 씁니다. 기존 번호를 밀어내지 않습니다.
- 새 조·호는 내용이 가장 가까운 기존 조·호 바로 뒤에 가지번호(예: 제1호 다음이면 제1호의2)로 넣습니다. 맨 뒤나 “그 밖에 …” 호 바로 앞에 습관적으로 넣지 않고, “그 밖에 …” 호 뒤에는 넣지 않습니다.
- 새 조·항·호·목의 문장 틀과 용어는 이웃 항목과 똑같이 맞춥니다(예: 이웃 호가 “대전광역시에 주민등록이 되어 있는 사람”이면 “세종특별자치시에 주민등록이 되어 있는 사람”).
- 새 조는 insert로 target에 제N조의M, title에 조 제목, text에 본문(①② 항 포함 가능).
- 조 제목만 바꿀 때는 title (replace에 새 제목).
- 삭제는 delete.

입안 원칙
- 요청에 없는 수정은 하지 않습니다. 관련 없는 문구 다듬기도 하지 않습니다.
- 상위법 개정에 따른 정비라면, 상위법에서 바뀐 조문 번호·용어·기준을 정확히 반영합니다. 조례가 영향을 받지 않으면 no_change_needed를 true로 하고 이유를 summary에 씁니다.
- 조례 문체(“~할 수 있다”, “~하여야 한다”)와 이 조례의 기존 용어를 따릅니다.
- 재정 부담이 생기거나 주민 권리를 제한하는 수정이면 summary에 그 점을 적습니다.`;


/**
 * 별표가 있는 조례용 스키마 — 별표 수정 종류(annex_replace·annex_rewrite)와 란 이름(row)을 더한다.
 * 별표가 없는 조례는 EDIT_SCHEMA 그대로 (지시문·스키마가 같아야 저장된 결과를 다시 쓴다)
 */
export const EDIT_SCHEMA_ANNEX = (() => {
  const s = structuredClone(EDIT_SCHEMA);
  const item = s.properties.edits.items;
  item.properties.type.enum.push('annex_replace', 'annex_rewrite');
  item.properties.target.description += ' / 별표: “별표 1”';
  item.properties.title.description += ' / annex_rewrite: 새 별표 제목';
  item.properties.text.description += ' / annex_rewrite: 새 표 전체 — 한 줄에 한 행, 칸은 “ | ”로 나눔(머리 행 포함)';
  item.properties.row = { type: 'string', description: 'annex_replace: 바꿀 행의 란 이름(현행 별표의 〔 〕 안 글자). 표 전체에서 바꾸거나 조문 수정이면 빈 문자열' };
  item.required.push('row');
  return s;
})();

/**
 * 별표를 새로 두라는 요청일 때만 쓰는 스키마 — 신설 종류(annex_insert)를 더한다.
 * 별표 신설을 묻지 않는 요청은 스키마가 전과 같아 저장된 결과를 그대로 다시 쓴다
 */
const withInsert = (base) => {
  const s = structuredClone(base);
  const item = s.properties.edits.items;
  item.properties.type.enum.push('annex_insert');
  if (!/별표/.test(item.properties.target.description)) item.properties.target.description += ' / 별표 신설: “별표”(하나뿐이면) 또는 “별표 3”';
  item.properties.title.description += ' / annex_insert: 새 별표 제목(예: 강사적합성 심사기준표(제4조제2항 관련))';
  item.properties.text.description += ' / annex_insert: 새 별표 표 전체 — 한 줄에 한 행, 칸은 “ | ”로 나눔(첫 줄은 머리행)';
  return s;
};
export const EDIT_SCHEMA_INSERT = withInsert(EDIT_SCHEMA);
export const EDIT_SCHEMA_ANNEX_INSERT = withInsert(EDIT_SCHEMA_ANNEX);

/** 별지 서식을 새로 두라는 요청일 때만 — 신설 종류(form_insert)를 더한다(묻지 않는 요청은 스키마가 전과 같다) */
const withFormInsert = (base) => {
  const s = structuredClone(base);
  const item = s.properties.edits.items;
  item.properties.type.enum.push('form_insert');
  item.properties.target.description += ' / 서식 신설: “별지 서식”(하나뿐이면) 또는 “별지 제3호서식”';
  item.properties.title.description += ' / form_insert: 새 서식 제목(예: 강사 등록 신청서)';
  item.properties.text.description += ' / form_insert: 새 서식 내용 — 한 줄에 한 문단, 표의 행은 칸을 “ | ”로 나눠 한 줄씩(이어진 행은 한 표)';
  return s;
};
/** 서식을 말한 요청일 때만 — 서식 글자 바꾸기(form_replace)와 서식 안 위치(where)를 더한다 */
const withFormReplace = (base) => {
  const s = structuredClone(base);
  const item = s.properties.edits.items;
  item.properties.type.enum.push('form_replace');
  item.properties.target.description += ' / 서식 글자: “별지 제1호서식”';
  item.properties.find.description += ' / form_replace: 현행 서식 글에 그대로 있는 바꿀 글자';
  item.properties.replace.description += ' / form_replace: 새 글자';
  item.properties.where = { type: 'string', description: 'form_replace: 대비표에 쓸 서식 안 위치(예: 허가원 중 결재란). 모르거나 서식 지시가 아니면 빈 문자열' };
  item.required.push('where');
  return s;
};
/** 요청에 맞는 스키마 — 별표가 있는 조례, 별표 신설, 서식 글자 바꾸기, 서식 신설. 해당 없는 요청은 스키마가 전과 같다(저장된 AI 답을 다시 쓴다) */
export function schemaFor(intent, annexes = []) {
  const ins = asksAnnexInsert(intent);
  let s = annexes.length ? (ins ? EDIT_SCHEMA_ANNEX_INSERT : EDIT_SCHEMA_ANNEX) : (ins ? EDIT_SCHEMA_INSERT : EDIT_SCHEMA);
  if (asksFormEdit(intent)) s = withFormReplace(s);
  if (asksFormInsert(intent)) s = withFormInsert(s);
  return s;
}
/** 개정 요청이 별지 서식(양식)을 말하는가 — 서식 글자 바꾸기를 쓸 수 있게 */
// ‘별지’만 써도 서식 파일을 읽는다(2026. 12. 15. 학칙 개정에서 ‘별지’만 써서 서식을 안 읽음). ‘별표’는 넣지 않는다 — 별표 요청마다 AI에 보내는 글이 바뀐다
export const asksFormEdit = (intent) => /서식|양식|별지/.test(intent ?? '');
/** 현행 서식 글을 AI에 보일 모양으로 — 서식마다 머리 [별지 제N호서식], 번호를 모르는 글은 한데. 길면 자른다 */
// 6000자에서 잘라 뒤 서식(별지 제4호서식)을 AI가 못 본 일이 있어 넉넉히(2026. 12. 15.) — 그래도 놓친 서식은 amend-cli가 코드로 찾아 더한다
export function renderForms(loaded, max = 40000) {
  if (!loaded) return '';
  const parts = [...loaded.forms].map(([label, t]) => `### [${label}]\n${t.trim()}`);
  if (loaded.pool?.trim()) parts.push(`### (서식 번호를 나누지 못한 글)\n${loaded.pool.trim()}`);
  const out = parts.join('\n\n');
  return out.length > max ? `${out.slice(0, max)}\n…(뒤는 줄임)` : out;
}
const FORM_RULES = `## 별지 서식 글자 바꾸기 규칙
- 현행 서식의 글자만 바꿀 때는 form_replace: target에 “별지 제1호서식”, find에 위 서식 글에 그대로 있는 글자, replace에 새 글자, where에 서식 안 위치(예: 허가원 중 결재란, 모르면 빈 문자열).
- 같은 글자를 여러 서식에서 바꾸면 서식마다 한 건씩 냅니다. 서식 안에서 그 글자는 모두 바뀝니다.
- 조문에서 바꾼 이름·기관명이 서식에도 있으면 서식도 함께 고칩니다.`;
/** 개정 요청이 별지 서식(신청서·확인서 등 양식)을 새로 두라는 것인가 */
export const asksFormInsert = (intent) => /서식|양식/.test(intent ?? '') && /신설|새로|추가|두(?:고|어|며|는|도록)|둔다|만들/.test(intent ?? '');
const formRules = (labels) => `## 별지 서식 신설 규칙
- 새 서식은 form_insert: target에 새 서식 이름, title에 서식 제목(예: “강사 등록 신청서”), text에 서식 내용(한 줄에 한 문단, 표의 행은 칸을 “ | ”로 나눠 한 줄씩).
- 번호: ${labels.length ? `현행 서식(${labels.map((x) => x.label).join(', ')}) ${labels.some((x) => x.label === '별지 서식') && labels.length === 1 ? '이 번호 없는 하나뿐이면 새 서식은 “별지 제2호서식”(현행 서식은 별지 제1호서식이 됩니다)' : '끝 번호 다음, 사이에 두려면 가지번호(“별지 제2호의2서식”). 번호를 밀어내지 않습니다'}.` : '현행 서식이 없으면 하나뿐일 때 “별지 서식”(번호 없음), 여럿이면 “별지 제1호서식”부터.'}
- 새 서식을 인용하는 조문(“… 별지 서식의 신청서를 제출하여야 한다”)도 함께 고치거나 신설합니다.`;
/** 개정 요청이 별표를 새로 두라는 것인가 */
export const asksAnnexInsert = (intent) => /별표/.test(intent ?? '') && /신설|새로|추가|두(?:고|어|며|는|도록)|둔다|만들/.test(intent ?? '');
const insertRules = (annexes) => `## 별표 신설 규칙
- 새 별표는 annex_insert: target에 새 별표 이름, title에 제목(“(제N조제M항 관련)”을 붙임), text에 표 전체(한 줄에 한 행, 칸은 “ | ”, 첫 줄은 머리행).
- 번호: ${annexes.length ? `현행 별표(${annexes.map((a) => a.label).join(', ')}) 끝 번호 다음, 사이에 두려면 가지번호(“별표 2의2”). 번호를 밀어내지 않습니다.` : '현행 별표가 없으면 하나뿐일 때 “별표”(번호 없음), 여럿이면 “별표 1”부터.'}
- 새 별표를 인용하는 조문(“… 별표와 같다”)도 함께 고치거나 신설합니다.`;

const ANNEX_RULES = `## 별표 수정 지시 규칙
- 별표 칸의 글자(금액·기준 등)만 바꿀 때는 annex_replace: target “별표 1”, row에 그 행의 〔 〕 란 이름(표 전체에서 같은 글자를 모두 바꿀 때는 빈 문자열), find에 그 칸에 실제로 있는 글자, replace에 새 글자.
- 행을 더하거나 빼는 등 표의 짜임이 바뀌면 annex_rewrite: target “별표 1”, title에 별표 제목, text에 새 표 전체.
- 조문 수정에서는 row를 빈 문자열로 둡니다. 별표를 바꾸면서 조문의 “별표 N”을 가리키는 문구가 달라지면 그 조문도 고칩니다.`;

function userMessage(st, intent, context, annexes = [], formLabels = [], formTexts = null) {
  const parts = [`# 조례: ${st.name}${st.effective ? ` (시행 ${st.effective})` : ''}`, '', '## 현행 조문', renderStructure(st)];
  if (annexes.length) parts.push('', '## 현행 별표 (표의 행마다 〔○○란〕)', renderAnnexes(annexes, 4000, intent), '', ANNEX_RULES);
  if (asksAnnexInsert(intent)) parts.push('', insertRules(annexes));
  if (asksFormEdit(intent)) {
    const shown = renderForms(formTexts);
    parts.push('', '## 현행 별지 서식', shown || '(서식 파일을 읽지 못했거나 서식이 없습니다 — 서식 글자를 바꾸려면 담당자가 확인한 글자를 find로)', '', FORM_RULES);
  }
  if (asksFormInsert(intent)) parts.push('', formRules(formLabels));
  parts.push('', '## 개정 요청', intent || '(요청 없음 — 아래 상위법 개정에 맞춰 정비가 필요한지 판단)');
  if (context) parts.push('', '## 상위법 개정 내용', context);
  return parts.join('\n');
}

async function call(llm, system, user, schema = EDIT_SCHEMA) {
  const dir = llmCacheDir('llm-amend');
  const key = llmCacheKey([llm.name, llm.model, system, user, schema]);
  const saved = readLlmCache(dir, key);
  if (saved) return saved;
  const res = await llm.generateJson({ system, user, schema, name: 'ordinance_edits' });
  const problems = checkRequired(res.data, schema);
  if (problems.length) throw new Error(`LLM 응답 형식 오류: ${problems.slice(0, 3).join('; ')}`);
  writeLlmCache(dir, key, res);
  return res;
}

// 제명 지시(name)는 저장할 때 “title 제명 → 새 제명”으로 — 전에는 새 제명이 떨어져 다음 회차에 거부됐다(전반검토3 페이블 3)
export const toEdit = (e) => (e?.type === 'name' ? { type: 'title', target: '제명', replace: e.newName, ...(e.why ? { why: e.why } : {}) } : toEditPlain(e));
const toEditPlain = (e) => Object.fromEntries(Object.entries({ type: e.type, target: e.target, row: e.row || undefined, find: e.find || undefined, replace: e.replace || undefined, title: e.title || undefined, text: e.text || undefined, where: e.where || undefined, why: e.why || undefined }).filter(([, v]) => v !== undefined));

/**
 * 조문 지시와 별표 지시, 별지 서식 지시를 나눠 각각 검증
 * @param opts.labels 현행 별표 이름(별표 신설), opts.formLabels 현행 서식 [{ label, title }](서식 신설 — 없으면 서식 없음으로 본다)
 */
export function validateAll(st, annexes, edits, { labels = null, formLabels = [], formTexts = null } = {}) {
  const a = validateEdits(st, edits.filter((e) => !isAnnexEdit(e) && !isFormEdit(e)));
  const b = validateAnnexEdits(annexes, edits.filter(isAnnexEdit), { labels });
  const forms = edits.filter(isFormEdit);
  const c = forms.length ? validateForms(forms, { labels: formLabels }) : { ok: [], errors: [] };
  // 서식 파일을 읽었으면 바꿀 글자가 그 서식에 실제로 있는지 — 없으면 거부해 AI가 다시 쓰게(번호를 나누지 못한 파일에서만 찾은 것은 받고 보고서에 확인 표시)
  if (formTexts && (formTexts.files || formTexts.unread?.length)) {
    const keep = [];
    for (const e of c.ok) {
      if (isFormInsert(e)) { keep.push(e); continue; }
      const [r] = checkForms([e], formTexts);
      if (r.state === 'notFound' && !r.pooled) c.errors.push({ edit: e, message: `${e.label}에서 “${e.find}”${eulReul(e.find)} 찾지 못했습니다 — 현행 서식 글에 그대로 있는 글자를 find로` });
      else if (r.state === 'missing') c.errors.push({ edit: e, message: `현행에 ${e.label}${iGa(e.label)} 없습니다 — 있는 서식: ${[...formTexts.forms.keys()].join(', ') || '번호를 읽지 못함'}` });
      else keep.push(e);
    }
    c.ok = keep;
  }
  return { ok: [...a.ok, ...b.ok, ...c.ok], errors: [...a.errors, ...b.errors, ...c.errors] };
}

/**
 * @param opts { intent, context, annexes: loadAnnexTables 결과 (있으면 별표도 고칠 수 있다), formLabels: 현행 별지 서식 이름(서식 신설 요청일 때),
 *   formTexts: loadFormTexts 결과(서식을 말한 요청일 때 — AI에 보이고 바꿀 글자를 확인) }
 * @returns { summary, reason, addenda, edits(검증 통과), rejected, noChange, model, usage, attempts }
 */
export async function draftOrdinanceEdits(st, llm, { intent = '', context = '', annexes = [], formLabels = [], formTexts = null } = {}) {
  const user = userMessage(st, intent, context, annexes, formLabels, formTexts);
  const schema = schemaFor(intent, annexes);
  const SYSTEM = systemFor(resolveHome(st.org));
  let res = await call(llm, SYSTEM, user, schema);
  let data = res.data;
  let { ok, errors } = validateAll(st, annexes, data.edits.map(toEdit), { formLabels, formTexts });
  let attempts = 1;
  const usage = [res.usage];
  let firstRejected = []; // 첫 답에서 코드 검증이 거부한 지시와 사유 — 진행 기록에 보여 준다 (AI에 보내는 글과는 상관없음)
  if (errors.length && !data.no_change_needed) {
    firstRejected = errors.map((e) => ({ type: e.edit.type, target: e.edit.target, row: e.edit.row, message: e.message }));
    const retry = `${user}\n\n## 앞서 쓴 수정 지시\n${JSON.stringify(data.edits, null, 1)}\n\n## 프로그램 검증에서 거부된 지시\n${errors.map((e) => `- ${e.edit.type} ${e.edit.target}: ${e.message}`).join('\n')}\n\n거부 사유를 고쳐 전체 수정 지시를 다시 쓰세요.`;
    res = await call(llm, SYSTEM, retry, schema);
    data = res.data;
    ({ ok, errors } = validateAll(st, annexes, data.edits.map(toEdit), { formLabels, formTexts }));
    attempts = 2;
    usage.push(res.usage);
  }
  return {
    // 지시가 모두 거부되면 “고칠 곳 없음”이 아니라 실패다 (AI는 고치려 했다)
    noChange: data.no_change_needed || (!ok.length && !errors.length),
    failed: !data.no_change_needed && !ok.length && errors.length > 0,
    summary: data.summary,
    reason: data.reason,
    mainPoints: data.main_points ?? [],
    addenda: data.addenda?.length ? data.addenda : ['이 조례는 공포한 날부터 시행한다.'],
    addendaDefault: !data.addenda?.length, // AI가 부칙을 주지 않아 기본 시행문으로 채움 — 이어서 고치기에서 앞선 부칙을 덮지 않게(전반검토3)
    edits: ok,
    rejected: errors,
    model: res.model, provider: res.provider, cached: !!res.cached, usage, attempts, firstRejected,
  };
}
