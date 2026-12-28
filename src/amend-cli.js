/**
 * 조례 정비안 만들기
 *   node src/cli.js amend <조례명|자치법규일련번호> --intent "개정 요청" [--bill 의안원문.hwpx] [--edits 지시.json] [--out 폴더] [--no-llm]
 *
 *   --intent  말로 쓴 개정 요청 (예: "제8조 감면 대상에 출자·출연기관 교육행사를 50퍼센트 경감으로 추가")
 *   --bill    상위법 개정 의안원문 — 이 개정에 맞춰 조례를 정비할지 판단하고 수정 지시를 쓴다
 *   --edits   수정 지시 JSON을 직접 줄 때 (LLM 없이, 심사·재현용)
 * 결과: <조례명> 일부개정조례안.hwpx(안 + 신·구조문대비표), 같은 이름의 .html, 콘솔 요약
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadEnv, kstToday } from './config.js';
import { getOrdinance, searchOrdinanceByTitle, dotDate, getLaw, findLaw, lawKey, getAnnex } from './law/api.js';
import { searchOrgDirectives } from './law/elis.js';
import { structureOrdinance } from './ordinance/structure.js';
import { applyEdits, isUnder, findAll, insideNumber } from './ordinance/edits.js';
import { buildAmendment, buildCompareRows, selfCheck, addendaForKind, selfWordOf, numberAddenda, nameLine, nameRow } from './ordinance/render.js';
import { curlyQuotes, nospace, escRe, safeFileName, CIRCLED } from './bill/text.js';
import { validNoticeDate, buildNotice, submitterOf, councilLabel, daejeonSheet, hasRelatedLaws } from './notice/index.js';
import { relatedOrNames } from './notice/related.js';
import { writeDaejeonNoticeHwpx, relatedTail } from './hwpx/daejeon-notice.js';
import { writeOrgNoticeHwpx } from './hwpx/org-notice.js';
import { draftOrdinanceEdits, validateAll, asksFormInsert, asksFormEdit, toEdit } from './ordinance/draft.js';
import { placeDeviations, foldPinned, withoutPins, dropRepeatedInserts, movedAwayPlaces, lostRequests, lostLine, billTextPlaces, billTextPlaceLine } from './ordinance/place-check.js';
import { hangRewriteNote, composeArticleEdits, structureWith } from './ordinance/edits.js';
import { fixPlainWords, plainText, PLAIN_BASIS, checkTerms, TERMS_BASIS } from './ordinance/plain-words.js';
import { emptyLists, twiceNumbered } from './ordinance/edits.js';
import { checkAddenda } from './ordinance/addenda-check.js';
import { checkDroppedHangs, checkCiteHangs, fixCiteHangs } from './ordinance/cite-narrow.js';
import { isFormEdit, isFormInsert, formOrder, buildFormAmendment, buildFormCompareRows, formCheckLines, existingFormLabels, loadFormTexts, checkForms, hasFormSource } from './ordinance/forms.js';
import { isAnnexEdit, loadAnnexTables, applyAnnexEdits, buildAnnexAmendment, buildAnnexCompareRows, annexCheck, annexesCut } from './ordinance/annex.js';
import { writeAmendHwpx, billCover, upperLawNames } from './hwpx/amend-doc.js';
import { renderAmendReport, selfCheckText as checkLine } from './report/amend-html.js';
import { llmFromEnv } from './llm/index.js';
import { isReplay, aiStartLine, aiSourceTag, isAiDraft, AI_NOTE_HWPX } from './llm/replay.js';
import { analyzeFile } from './analyze.js';
import { billItems } from './opinion/evidence.js';
import { loadAuthor } from './opinion/index.js';
import { getHome, homeScope, resolveHome } from './home.js';
import { findLocalRules } from './procedure/local-rules.js';
import { loadOrgProcedure } from './procedure/org-rules.js';
import { procedureFor, NEED_LABEL, shownSteps } from './procedure/index.js';
import { eulReulOr, eulReul, euroRo, eunNeun, iGa, finalConsonant } from './ordinance/josa.js';
import { checkCitations } from './ordinance/cite-check.js';
import { amendDeptNotes } from './ordinance/dept-name.js';
import { amendDelegateNotes } from './ordinance/delegate-head.js';
import { findRelatedFixes, findCitedBy, xrefCount, xrefLine, isRenameEdit, renamePairs, renamedTitle, findNameElsewhere, unitsAfter } from './ordinance/xref.js';

// 공백 없는 파일 이름 — 여는 방식에 따라 경로가 공백에서 끊기지 않게
const safe = safeFileName;

export async function resolveOrdinance(q) {
  if (/^(?:elis:)?\d+$/.test(q)) return getOrdinance(q);
  const home = getHome();
  // 법제처 조회가 안 돼도(키 없음·장애) 훈령·예규(ELIS) 검색으로 넘어간다 — 전에는 여기서 멈춰 학칙·강사 규정을 못 찾았다(Antigravity 20)
  const found = await searchOrdinanceByTitle(q, homeScope(home)).catch(() => []);
  // 조례·규칙에 없으면 우리 기관 훈령·예규(ELIS)에서 — 제명이 같거나 하나만 걸릴 때
  if (!found.some((f) => nospace(f.name).includes(nospace(q)))) {
    const dirs = await searchOrgDirectives(q, home).catch(() => []);
    const d = dirs.find((x) => nospace(x.name) === nospace(q)) ?? (dirs.length === 1 ? dirs[0] : null);
    if (d) return getOrdinance(d.mst);
  }
  const norm = nospace;
  // 제명이 정확히 같은 것 → 없으면 제명에 들어 있는 것. 들어 있는 것이 여럿이면 우리 기관 것 하나일 때만 고르고, 아니면 목록을 보여 준다
  //  (시·도에서 “청년 기본 조례”로 찾으면 소속 시·군의 같은 이름 조례까지 걸린다)
  const exact = found.filter((f) => norm(f.name) === norm(q));
  const partial = found.filter((f) => norm(f.name).includes(norm(q)));
  const mine = partial.filter((f) => f.org === home.org);
  const pick = exact.find((f) => f.org === home.org) ?? (exact.length === 1 ? exact[0] : null) ?? (partial.length === 1 ? partial[0] : mine.length === 1 ? mine[0] : null);
  if (!pick && partial.length > 1) throw new Error(`“${q}”에 맞는 자치법규가 여럿입니다 — 제명을 정확히 적거나 일련번호로 지정하세요: ${partial.slice(0, 8).map((f) => `${f.name}(${f.org}, ${f.mst})`).join(' / ')}`);
  if (!pick) throw new Error(`${home.org} 자치법규에서 “${q}”${eulReulOr(q)} 찾지 못했습니다.`);
  return getOrdinance(pick.mst);
}

/** 상위법 의안 → 정비 판단용 설명 (개정 조항의 현행·개정 문구 + 이 조례가 인용한 조문) */
function billContext(result, ordName) {
  const items = billItems(result);
  const lines = [`의안: ${result.bill.title ?? result.bill.lawName}`, `제안이유: ${(result.bill.reason ?? []).join(' ').slice(0, 1200)}`];
  for (const b of items) lines.push(`- 안 ${b.where} (${b.type})${b.old ? `\n  현행: ${b.old}` : ''}\n  개정: ${b.text}`);
  const cites = result.impact?.ordinances?.find((o) => o.name.replace(/\s+/g, '') === ordName.replace(/\s+/g, ''))?.citations ?? [];
  if (cites.length) lines.push('', `이 조례가 「${result.bill.lawName}」을(를) 인용한 곳:`, ...cites.map((c) => `- ${c.article.label}(${c.article.title}): ${c.snippet}`));
  return lines.join('\n');
}

/**
 * 수정 지시를 받은 뒤 진행 로그 한 줄 — 괄호는 끝에 한 번만 (“(정상 과정 · 지난 결과 재사용)”)
 * “지난 결과 재사용”은 이 PC가 같은 요청에 받아 둔 답(out/.cache)을 다시 쓴 것 — 저장된 AI 답(snapshot)과 다르다.
 * 출처는 한 줄에 하나만: 지난 결과가 먼저 쓰이므로 그때는 “저장된 답에서 읽음”·“저장된 AI 답”이라 하지 않는다.
 * 첫 답이 코드 검증에 걸려 고쳐 쓴 답을 받는 것은 정상 과정 — 오류처럼 보이지 않게 (AI에 보내는 글은 draft.js 그대로).
 * 다시 쓴 답에도 거부가 남았거나 모두 거부됐으면(draft.failed — 뒤에서 멈춤) “정상 과정”이라 하지 않는다
 */
export function draftLogLine(draft, llm) {
  const retried = draft.attempts > 1
    ? (draft.cached || isReplay(llm) ? ' · 첫 답이 코드 검증에 걸려 AI가 고쳐 쓴 답을 읽음' : ' · 첫 답이 코드 검증에 걸려 거부 사유를 알려 주고 AI가 고쳐 쓴 답을 받음')
    : '';
  const tags = [draft.rejected?.length && `거부 ${draft.rejected.length}`, draft.attempts > 1 && !draft.rejected?.length && '정상 과정', aiSourceTag(draft, llm)].filter(Boolean);
  return `  수정 지시 ${draft.edits.length}건${retried}${tags.length ? ` (${tags.join(' · ')})` : ''}`;
}

/** 첫 답에서 코드가 거부한 지시와 사유 한 줄 — “AI 첫 답 거부: 별표 1 대강당란 — 별표 1에 …이 없습니다 (외 1건) → 사유를 붙여 다시 쓰게 함” */
export function firstRejectLine(draft) {
  const r = draft.firstRejected ?? [];
  if (!r.length) return null;
  const at = `${r[0].target}${r[0].row ? ` ${r[0].row}` : ''}`;
  // “대강당란”란 → “대강당란”이 (검증 문구는 AI에 다시 보내는 글이라 그대로 두고 화면 줄에서만 다듬는다)
  const msg = String(r[0].message).replace(/“([^”]*란)”란이/g, '“$1”이');
  return `  AI 첫 답 거부: ${at} — ${msg}${r.length > 1 ? ` (외 ${r.length - 1}건)` : ''} → 사유를 붙여 다시 쓰게 함`;
}

/**
 * 절차 단계의 낱말 검사에 넘길 조문 — 새로 들어가는 문구(조 제목·바꿀 문구·새 조문, 별표 지시 포함).
 * 부칙은 procedureFor에 addenda로 따로 넘긴다 — 적용례·경과조치(“… 사용허가를 신청하는 경우부터 적용한다”)의 “허가”는
 * 새 규제가 아니므로 권리 제한·의무 부과 판단에서는 빼고, 제재(벌칙·과태료)·비용·예고 분야 판단에는 넣는다.
 * 개정이유·AI 요약은 넣지 않는다 (procedureFor가 부정문을 뺀 뒤 비용·부패유발·예고 분야 판단에만 따로 쓴다).
 * 고치지 않고 남는 부분(인용만 바꾼 항의 “허가” 등)은 새 규제가 아니므로 넣지 않는다.
 */
export function amendClauseText(draft) {
  return draft.edits.map((e) => [e.title, e.replace, e.text].filter(Boolean).join(' ')).filter(Boolean).join('\n');
}

/**
 * 절차 단계의 제재(과태료·벌칙·과징금) 판단에 넘길, 고치는 대상 조문의 현행 글.
 * 과태료 조문의 금액만 바꾸는 개정(“100만원”→“200만원”)은 새 문구에 ‘과태료’가 없으므로 대상 조문을 함께 본다.
 *   조문 지시: 그 조의 제목 + 대상 단위와 그 위(조·항 머리)·아래(호·목) 단위 — 조 단위 지시면 조 전체, 새 조 신설은 없음
 *   삭제 지시: 과태료·벌칙을 매기는 조(항·호)를 지우는 것은 제재를 없애는 것이므로 넣지 않는다 — 다만 면제·예외·감경 항(호)을
 *             지우는 삭제(남은 부과 조항이 더 넓게 적용되는 제재 강화)는 넣는다 (deleteTightens)
 *   별표 지시: 그 별표의 머리·제목·본문(표 칸 포함)
 * 개정이유·AI 요약은 넣지 않는다 (메모의 “과태료는 두지 않았음”에 걸리지 않게).
 */
// 제재를 매기는 문장(“… 과태료를 부과한다”, “… 벌금에 처한다”)과 제재를 덜어 주는 문구(예외·면제·감경)
// “과태료를 부과ㆍ징수한다”, 주어 꼴 “과태료는 시장이 부과ㆍ징수한다”도 매기는 문장 (검토 남은 일, 11. 26.)
const IMPOSES = /(?:과태료|과징금|이행강제금|금액)[을를]?\s*부과(?:\s*(?:ㆍ|·|및)\s*징수)?(?:한다|할\s*수\s*있다)|(?:과태료|과징금|이행강제금)(?:은|는)[^.]{0,30}?부과(?:\s*(?:ㆍ|·|및)\s*징수)?(?:한다|할\s*수\s*있다)|에\s*처(?:한다|할\s*수)/;
const EASES = /(?:부과|징수|처벌|적용)하지\s*(?:아니|않)|면제|감경|경감|제외|불구하고/;

/**
 * 삭제 지시가 제재를 강화하는가. 지우는 글(조 전체면 조 제목과 그 조 전부, 항·호면 그 단위와 아래 단위)에
 * 부과 문장이 있으면 제재를 없애는 삭제로 보고(false), 부과 문장 없이 예외·면제·감경 문구가 지우는 글이나
 * 그 위 단위(“다음 각 호의 경우 과태료를 감경한다”의 호)에 있으면 강화로 본다(true).
 */
function deleteTightens(art, units, loc) {
  const gone = units.filter((u) => isUnder(u.loc, loc));
  const above = units.filter((u) => !isUnder(u.loc, loc));
  const goneText = [loc.hang || loc.ho || loc.mok ? '' : art.title, ...gone.map((u) => u.text)].filter(Boolean).join(' ');
  if (IMPOSES.test(goneText)) return false;
  return EASES.test(goneText) || EASES.test(above.map((u) => u.text).join(' '));
}

export function amendTargetText(st, edits = [], annexes = []) {
  const out = [];
  for (const e of edits) {
    if (e.type === 'annex_insert') { out.push([e.title, ...(e.rows ?? []).flat()].filter(Boolean).join(' ')); continue; }
    if (e.type === 'form_insert') { out.push([e.title, ...(e.blocks ?? []).flatMap((b) => (b.rows ? b.rows.flat() : [b.text]))].filter(Boolean).join(' ')); continue; }
    if (isAnnexEdit(e)) {
      const a = annexes.find((x) => x.label === e.label);
      if (a) out.push([a.header, a.title, ...(a.paras ?? []), ...(a.tables ?? []).flat(2)].filter(Boolean).join(' '));
      continue;
    }
    if (!e.loc) continue;
    const art = st.articles?.find((a) => a.jo === e.loc.jo && (a.joSub || 0) === (e.loc.joSub || 0));
    if (!art) continue; // 새 조 신설 — 현행 글이 없다
    const units = (art.units ?? []).filter((u) => isUnder(e.loc, u.loc) || isUnder(u.loc, e.loc));
    // 삭제는 제재를 강화할 때(면제·예외·감경 항을 지움)만 넣는다 — 과태료·벌칙 조(항·호)를 지우는 것은 한도·위임 확인이 필요 없다
    if (e.type === 'delete' && !deleteTightens(art, units, e.loc)) continue;
    out.push([art.title, ...units.map((u) => u.text)].filter(Boolean).join(' '));
  }
  return [...new Set(out)].join('\n');
}

/**
 * 호·목을 새로 넣는 개정에서 그 위 항(항이 없으면 조, 목이면 호)의 머리 문장 — 규제는 위 문장에 있고 새 호에는 낱말이 없다
 * (「대구광역시 금연환경 조성 … 조례」 제4조제1항 “… 다음 각 호의 구역을 금연구역으로 지정한다”에 어린이공원 주변 호를 더함, 10. 26.)
 */
export function listLeadText(st, edits = []) {
  const out = [];
  for (const e of edits) {
    if (e.type !== 'insert' || !e.loc || !(e.loc.ho || e.loc.mok)) continue;
    const art = st.articles?.find((a) => a.jo === e.loc.jo && (a.joSub || 0) === (e.loc.joSub || 0));
    const p = e.loc.mok ? { hang: e.loc.hang || 0, ho: e.loc.ho, hoSub: e.loc.hoSub || 0 } : { hang: e.loc.hang || 0, ho: 0, hoSub: 0 };
    const u = art?.units?.find((x) => (x.loc.hang || 0) === p.hang && (x.loc.ho || 0) === p.ho && (x.loc.hoSub || 0) === p.hoSub && !x.loc.mok);
    if (u?.text) out.push(u.text);
  }
  return [...new Set(out)].join('\n');
}

/** 이미 있는 파일만 */
export const existingFiles = (files) => files.filter((f) => fs.existsSync(f));
/** 덮어쓴 파일 안내 한 줄 (없으면 null) */
export const overwriteNote = (files) => (files?.length ? `※ 같은 이름의 지난 결과를 덮어썼습니다: ${files.map((f) => path.basename(f)).join(', ')} — 남겨 두려면 다음에는 --out 다른폴더` : null);

/**
 * 수정 지시만 있을 때(LLM 없이) 주요내용 — 지시마다 이유와 위치.
 * 이유(why)가 없으면 지시 종류로, 별표 지시는 지시 내용으로(“생활관란 “10,000원”을 “12,000원”으로 변경”, 별표를 새로 쓰면 “별표 정비”)
 */
const editPoint = (e) => {
  if (e.type === 'annex_replace' && e.find) return `${e.row ? `${String(e.row).replace(/^〔|〕$/g, '').replace(/란$/, '')}란 ` : ''}“${e.find}”${eulReul(e.find)} ${e.replace ? `“${e.replace}”${euroRo(e.replace)} 변경` : '삭제'}`;
  if (e.type === 'name') return `제명을 “${e.newName}”${euroRo(e.newName)} 변경`;
  if (e.type === 'annex_insert' || e.type === 'form_insert') return `${e.title ? `${String(e.title).replace(/\s*\([^()]*관련\)\s*$/, '')}(${e.label}) ` : `${e.label} `}신설`;
  return { replace: '문구 정비', rewrite: '규정 정비', insert: '규정 신설', delete: '규정 삭제', title: '조 제목 변경' }[e.type] ?? (e.type === 'form_replace' ? '별지 서식 정비' : '별표 정비');
};
// 까닭(why)이 주요내용이 된다 — 옮긴 자리 안내(“요청한 대로 제4조에 넣음(제4조의2 대신) — ”)는 의안 글이 아니라 결재 전 확인에만 둔다
const pointsFromEdits = (edits) => edits.map((e) => `${(e.why ?? '').replace(/^요청한 대로 [^—]*?—\s*/, '').replace(/^요청한 대로 \S+에 넣음\([^)]*\)\s*$/, '').replace(/[.。]\s*$/, '') || editPoint(e)}(안 ${e.target})`);

/**
 * 바꿀 문구의 따옴표 — 현행 조문(그 조)이 곧은큰따옴표(")만 쓰면 새 문구도 곧은따옴표로, 아니면 둥근따옴표(“”)로.
 * find는 현행 조문 글자 그대로여야 하므로 한 조문 안에서 “…”와 "…"가 섞이지 않게 한다
 */
function quotesLike(st, e) {
  const art = e.loc && st.articles?.find((a) => a.jo === e.loc.jo && (a.joSub || 0) === (e.loc.joSub || 0));
  const cur = art ? [art.title, ...(art.units ?? []).map((u) => u.text)].join(' ') : String(e.find ?? '');
  if (/"/.test(cur) && !/[“”]/.test(cur)) return String(e.replace).replace(/[“”]/g, '"');
  return curlyQuotes(e.replace);
}

/** 고친 뒤 조례 본문 전체(조 제목 포함, 삭제한 곳 빼고) — 이름을 남김없이 바꿨는지 볼 때 */
function bodyAfter(st, applied) {
  const by = new Map((applied ?? []).map((a) => [`${a.jo}-${a.joSub || 0}`, a]));
  const out = [];
  for (const a of st.articles ?? []) {
    const k = `${a.jo}-${a.joSub || 0}`, x = by.get(k);
    if (x) { by.delete(k); if (!x.deleted) out.push(x.newTitle ?? '', ...(x.new ?? []).filter((u) => u.status !== 'deleted').map((u) => u.text)); }
    else out.push(a.title ?? '', ...(a.units ?? []).filter((u) => !u.deleted).map((u) => u.text));
  }
  for (const x of by.values()) out.push(x.newTitle ?? '', ...(x.new ?? []).map((u) => u.text));
  return out.join('\n');
}

/**
 * 새로 두는 별표 하나의 확인 — 개정 뒤 조문 기준
 *   warn: 어느 조문도 인용하지 않음, 제목 “(제N조제M항 관련)”의 조·항이 없음
 *   fixes: 번호 없는 [별표]가 별표 1이 될 때 “별표”를 인용한 조문(함께 고칠 곳, 고쳐야 함)
 *   notes: 번호를 고친 안내 등(파일 이름은 그대로)
 */
export function annexInsertChecks(st, applied, x) {
  const warn = [], fixes = [], notes = [];
  const units = unitsAfter(st, applied).filter((u) => u.text || u.title);
  const textOf = (u) => `${u.title ?? ''} ${u.text ?? ''}`;
  // “별표”(번호 없음) / “별표 3” — 뒤에 숫자·가지번호가 이어지면 다른 별표
  const reOf = (label) => {
    const m = label.match(/^별표(?: (\d+)(?:의(\d+))?)?$/);
    if (!m?.[1]) return /별\s*표(?!\s*\d)/;
    return new RegExp(`별\\s*표\\s*${m[1]}${m[2] ? `\\s*의\\s*${m[2]}` : ''}(?![\\d]|\\s*의\\s*\\d)`);
  };
  // 「법령」 별표 인용(“「○○법 시행령」 별표 1”)은 이 자치법규 별표가 아니다
  const own = (t) => String(t).replace(/「[^」]*」\s*(?:[^\s「」]*\s*)?별\s*표\s*\d*(?:\s*의\s*\d+)?/g, ' ');
  const re = reOf(x.label);
  if (!units.some((u) => re.test(own(textOf(u))))) warn.push(`새 [${x.label}]${eulReul(x.label)} 인용한 조문이 없습니다 — 근거 조문(예: “… ${x.label}에 따른다”)을 함께 고치거나 신설하세요`);
  const m = String(x.title ?? '').match(/\(\s*(제\d+조(?:의\d+)?)\s*(제\d+항)?[^()]*관련\s*\)/);
  if (m) {
    const keys = new Set(units.map((u) => u.key));
    const want = m[1] + (m[2] ?? '');
    if (!keys.has(m[1]) && ![...keys].some((k) => k.startsWith(m[1] + '제'))) warn.push(`새 [${x.label}] 제목의 “(${m[0].slice(1, -1).trim()})”이 가리키는 ${m[1]}가 개정 뒤 조문에 없습니다`);
    else if (m[2] && !keys.has(want)) warn.push(`새 [${x.label}] 제목의 “(${m[0].slice(1, -1).trim()})”이 가리키는 ${want}이 개정 뒤 조문에 없습니다`);
    else {
      const at = units.filter((u) => u.key === want || u.key.startsWith(want + '제'));
      if (at.length && !at.some((u) => re.test(own(textOf(u))))) warn.push(`새 [${x.label}] 제목은 ${want} 관련인데 ${want}에는 “${x.label}” 인용이 없습니다 — 근거 조문을 확인하세요`);
    }
  }
  if (x.renumber) {
    const bare = /별\s*표(?!\s*\d)/;
    for (const u of units) {
      if (!bare.test(own(textOf(u)))) continue;
      fixes.push({ where: u.key, text: String(u.text ?? '').slice(0, 160), verdict: 'fix', kind: 'annex', target: '별표',
        reason: '현행 [별표]가 별표 1이 됩니다 — 이 조문의 “별표”를 “별표 1”로 고치세요(같은 개정안에 함께 넣음)' });
    }
  }
  if (x.edits?.[0]?.note) notes.push(x.edits[0].note);
  return { warn, fixes, notes };
}

/**
 * 새로 두는 별지 서식(form_insert) 확인 — 인용한 조문이 있는지, 번호 없는 [별지 서식]이 별지 제1호서식이 되면 “별지 서식”을 인용한 곳
 * @returns { warn, fixes, notes }
 */
export function formInsertChecks(st, applied, f) {
  const warn = [], fixes = [], notes = [];
  const units = unitsAfter(st, applied).filter((u) => u.text || u.title);
  const textOf = (u) => `${u.title ?? ''} ${u.text ?? ''}`;
  // 「법령」 별지 서식 인용은 이 자치법규 서식이 아니다
  const own = (t) => String(t).replace(/「[^」]*」\s*(?:[^\s「」]*\s*)?별\s*지\s*(?:제?\s*\d+\s*호(?:\s*의\s*\d+)?\s*)?서\s*식/g, ' ');
  const bare = /별\s*지\s*서\s*식/;
  const m = f.label.match(/제(\d+)호(?:의(\d+))?/);
  const re = m ? new RegExp(`별\\s*지\\s*제?\\s*${m[1]}\\s*호${m[2] ? `\\s*의\\s*${m[2]}` : '(?!\\s*의\\s*\\d)'}\\s*서\\s*식`) : bare;
  if (!units.some((u) => re.test(own(textOf(u))))) warn.push(`새 [${f.label}]${eulReul(f.label)} 인용한 조문이 없습니다 — 근거 조문(예: “… ${f.label}의 신청서를 제출하여야 한다”)을 함께 고치거나 신설하세요`);
  if (f.renumber) {
    for (const u of units) {
      if (!bare.test(own(textOf(u)))) continue;
      fixes.push({ where: u.key, text: String(u.text ?? '').slice(0, 160), verdict: 'fix', kind: 'form', target: '별지 서식',
        reason: '현행 [별지 서식]이 별지 제1호서식이 됩니다 — 이 조문의 “별지 서식”을 “별지 제1호서식”으로 고치세요(같은 개정안에 함께 넣음)' });
    }
  }
  if (f.note) notes.push(f.note);
  return { warn, fixes, notes };
}

/**
 * 개정안 + 절차 안내 + 입법예고문 — 파일(한글·보고서)까지 쓴다
 * @param opts { author, noticeDate, annexes: loadAnnexTables 결과 (별표 수정 지시가 있을 때) }
 */
export async function buildAmendPackage(st, draft, outDir, opts = {}) {
  const pkg = await composeAmendPackage(st, draft, opts);
  const base = path.join(outDir, safe(pkg.title) + (pkg.warnings.length ? '_검토필요' : ''));
  fs.mkdirSync(outDir, { recursive: true });
  const noticeFile = path.join(outDir, safe(pkg.notice.title) + '.hwpx');
  // 같은 이름의 지난 결과 — 덮어쓴다고 알린다 (파일 이름 규칙은 그대로)
  const overwritten = existingFiles([base + '.hwpx', base + '.html', noticeFile]);
  writeAmendPackageHwpx(pkg, base + '.hwpx', noticeFile);
  Object.assign(pkg, { overwritten, files: { hwpx: base + '.hwpx', html: base + '.html', notice: noticeFile } });
  fs.writeFileSync(base + '.html', renderAmendReport(pkg));
  return pkg;
}

/** 개정안 한글 파일(의안 앞장 + 안 + 신·구조문대비표)과 입법예고문 한글 파일을 쓴다 — 대전광역시 본청은 본청 서식(공고문 상자 + 의안 + 안·대비표 + 관계법령) */
export function writeAmendPackageHwpx(pkg, billFile, noticeFile) {
  // AI가 쓴 초안이면 한글 파일에도 표시 문단 한 줄, 빨간 굵은 글자(서식 틀은 그대로, 문단만 더함) — 규칙만으로 만든 결과(수정 지시 파일·MCP)에는 붙이지 않는다(2026. 12. 11.)
  const aiNote = isAiDraft(pkg.draft) ? AI_NOTE_HWPX : null;
  // 앞장은 fitCover로 1쪽에 맞춘 뒤 표시 줄을 더하므로 1~2줄 넘칠 수 있다 — 담당자가 보내기 전에 지우는 줄이라 지우면 1쪽으로 돌아온다(의도, 2026. 12. 15.)
  const cover = aiNote && pkg.cover ? { ...pkg.cover, blocks: [{ style: 'warn', text: aiNote }, ...pkg.cover.blocks], lines: [aiNote, ...pkg.cover.lines] } : pkg.cover;
  writeAmendHwpx(billFile, { ...pkg.billDoc, cover, ...(pkg.noNotice && pkg.related?.length ? { tail: relatedTail(pkg.related) } : {}) });
  if (pkg.noNotice) return;
  if (pkg.notice.format === 'daejeon') writeDaejeonNoticeHwpx(noticeFile, pkg.notice, { type: 'amend', doc: pkg.billDoc, sheet: pkg.sheet, related: pkg.related, aiNote });
  else writeOrgNoticeHwpx(noticeFile, pkg.notice, { org: pkg.org, type: 'amend', doc: pkg.billDoc, related: pkg.related, aiNote });
}

/**
 * 개정안 만들기에서 파일을 쓰지 않는 부분 — 개정문·신구조문대비표·자체 대조·새 문구 인용 확인·함께 고칠 곳·절차 안내·입법예고문 내용.
 * buildAmendPackage(앱·명령줄)와 MCP 도구(src/mcp/amend.js)가 함께 쓴다. AI는 부르지 않는다(수정 지시는 받은 것을 그대로 쓴다).
 */
export async function composeAmendPackage(st, draft, opts = {}) {
  const { author = loadAuthor(), noticeDate = null, annexes = [], citeLookups = {}, xref = true, citedByFrom = null, formCheck = null } = opts;
  const kind = lawKindOf(st);
  // 훈령·예규(행정규칙)는 입법예고·조례규칙심의회 대상이 아니다 — 예고문 파일·앞장의 예고 기간 줄을 만들지 않고, 제출자는 받은 값(없으면 빈칸)
  const admin = isAdminRule(kind);
  // 새로 쓰는 조문 글의 곧은따옴표("시")는 “시”로, 규칙의 부칙은 “이 규칙은 …”으로 (AI 답·기본값을 코드에서 맞춘다)
  // 다만 바꿀 문구(replace)는 현행 조문의 따옴표 꼴을 따른다 — find가 현행 글자 그대로이므로, 현행이 곧은따옴표("제한장소")면 새 문구도 곧은따옴표
  draft.edits = draft.edits.map((e) => (isAnnexEdit(e) || isFormEdit(e) || e.type === 'name' ? e : { ...e, ...(e.text != null ? { text: curlyQuotes(e.text) } : {}), ...(e.replace != null ? { replace: quotesLike(st, e) } : {}), ...(e.title != null ? { title: curlyQuotes(e.title) } : {}) }));
  // 새로 쓴 조문 글의 옛말 투(내지, 에 의하여)를 알기 쉬운 말로 — 뜻이 바뀌지 않는 꼴만 고치고 나머지는 확인 표시(src/ordinance/plain-words.js)
  const plain = fixPlainWords(draft.edits.filter((e) => !isAnnexEdit(e) && !isFormEdit(e) && e.type !== 'name'));
  if (plain.fixed.length) { const m = new Map(draft.edits.filter((e) => !isAnnexEdit(e) && !isFormEdit(e) && e.type !== 'name').map((e, k) => [e, plain.edits[k]])); draft.edits = draft.edits.map((e) => m.get(e) ?? e); draft.plainFixed = [...new Set([...(draft.plainFixed ?? []), ...plain.fixed])]; }
  draft.addenda = numberAddenda(addendaForKind((draft.addenda ?? []).map(curlyQuotes), kind, selfWordOf((st.units ?? []).map((x) => x.text ?? '').join('\n'))));
  // 부칙의 옛말 투(날로부터 등)도 쉬운 말로
  draft.addenda = draft.addenda.map((l) => { const r = plainText(l); if (r.fixed.length) draft.plainFixed = [...new Set([...(draft.plainFixed ?? []), ...r.fixed])]; return r.text; });
  if (draft.reason) draft.reason = curlyQuotes(draft.reason);
  if (draft.mainPoints) draft.mainPoints = draft.mainPoints.map(curlyQuotes);
  // 조문 지시와 별표 지시를 나눠 만든다. 개정문은 조문 → 별표 순, 대비표도 같은 순서
  // 제명 바꾸기(edits.js의 type 'name')는 조문이 아니다 — 개정문 첫 지시와 대비표 첫 행으로 따로 넣고, 자체 대조에도 함께 넣는다
  const articleEdits = draft.edits.filter((e) => !isAnnexEdit(e) && !isFormEdit(e) && e.type !== 'name');
  // 별지 서식 글자 바꾸기(src/ordinance/forms.js) — 개정문·대비표는 조문·별표 뒤에. 서식 파일은 읽지 않아 자체 대조에는 넣지 않는다
  const formEdits = draft.edits.filter(isFormEdit);
  const formReplaces = formEdits.filter((e) => !isFormInsert(e)); // 새로 두는 서식(form_insert)은 현행 서식 파일과 대조할 글자가 없다
  const annexEdits = draft.edits.filter(isAnnexEdit);
  const applied = applyEdits(st, articleEdits);
  // 본문에서 이름(기관 이름 등)을 남김없이 바꾼 짝 — 제명에도 그 이름이 있는데 AI가 제명 지시를 내지 않았으면 같은 바꾸기로 제명도 맞추고(확인 안내),
  // 같은 이름이 나오는 우리 기관의 다른 자치법규를 찾는다(findNameElsewhere)
  const pairs = renamePairs(articleEdits, bodyAfter(st, applied));
  let nameEdit = draft.edits.find((e) => e.type === 'name') ?? null;
  let autoName = null;
  if (!nameEdit && pairs.length) {
    const nn = renamedTitle(st.name, pairs);
    const kindOf = (s) => (/규칙$/.test(s) ? '규칙' : /조례$/.test(s) ? '조례' : null);
    if (nn && kindOf(nn) === kindOf(st.name)) {
      autoName = nameEdit = { type: 'name', target: '제명', key: '제명', level: 'name', loc: null, unit: null, given: 'auto', oldName: st.name, newName: nn, why: '본문에서 바꾼 이름을 제명에도 맞춤(프로그램)' };
      draft.edits = [nameEdit, ...draft.edits];
    }
  }
  const articleLines = buildAmendment(st.name, applied);
  const articleRows = buildCompareRows(applied);
  if (nameEdit) { articleLines.splice(1, 0, nameLine(nameEdit.oldName, nameEdit.newName)); articleRows.unshift(nameRow(nameEdit.oldName, nameEdit.newName)); }
  // 자체 대조(의안원문 대조기)는 조문 부분만 — 별표는 표에 실제로 반영됐는지 따로 확인
  const check = selfCheck(articleLines, articleRows).check;
  const annexApplied = applyAnnexEdits(annexes, annexEdits);
  // 새로 생기는 글(신설·전부 고쳐 쓴 글, 바꿀 문구)의 인용이 실제로 있는지 — 보고서에만 보이고 파일 이름(_검토필요)은 바꾸지 않는다
  // 건강검진 정비안이 넣은 새 이름(draft.trustedNames)은 검진이 법제처 자료로 이미 확인한 값 — 다시 조회하지 않는다
  const citeCheck = await citeCheckFor(st, articleEdits, citeLookups, draft.trustedNames ?? []);
  // 새 문구에 과 이름을 적은 장(“교학과장”) — 참고로만(결재 전 확인·파일 이름에는 넣지 않음). 근거는 우리 판단(src/ordinance/dept-name.js)
  const deptNotes = amendDeptNotes(st, draft.edits, annexes);
  // 새 문구에 “원장이 따로 정한다”처럼 장에게 맡기는 문장 — 그 내용은 훈령ㆍ예규로 발령해야 해서 참고로(법제처 「행정규칙 입안ㆍ심사기준」, src/ordinance/delegate-head.js)
  const delegateNotes = amendDelegateNotes(st, draft.edits);
  const annexChk = annexApplied.length ? annexCheck(annexApplied) : null;
  // 함께 고칠 곳 — 같은 조례 안(relatedFixes)과 이 조례를 인용한 다른 자치법규(citedBy). 개정문에는 넣지 않는다. 같은 조례 안의 ‘고쳐야 함’만 아래 warnings에 한 줄(전반검토3 페이블 24)
  // citedByFrom: 시험용 — 받아 둔 자치법규 목록을 주면 법제처를 조회하지 않는다
  const relatedFixes = xref ? findRelatedFixes(st, applied, { edits: articleEdits, annexes, annexApplied }) : [];
  const warnings0 = articleEdits.map((e) => e.numJosa).filter(Boolean);
  // 조 전체를 고쳐 쓰면서 현행 항이 줄면 — 새 글에 없는 항은 삭제된다. 뜻한 삭제인지 확인(전반검토3 페이블 1)
  for (const a of applied.filter((x) => x.isRewrite)) {
    const n0 = a.old.filter((u) => u.level === 'hang' && !u.deleted).length, n1 = a.new.filter((u) => u.level === 'hang' && u.status !== 'deleted').length;
    if (n0 > n1) warnings0.push(`제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}를 다음과 같이 고쳐 쓰면서 항이 ${n0}개에서 ${n1}개로 줄었습니다 — 새 글에 없는 현행 항은 삭제됩니다. 뜻한 것인지 확인하세요`);
  }
  if (draft.plainFixed?.length) warnings0.push(`알기 쉬운 말로 고침 — ${draft.plainFixed.join(', ')}. 근거: ${PLAIN_BASIS}. 맞는지 확인하세요`);
  if (plain.left.length) warnings0.push(`옛말 투 확인 — ${plain.left.map((x) => `“${x}”`).join(', ')}: 쉬운 말(부터 … 까지, 에 따라, 로 인한)로 바꿀지 확인하세요. 근거: ${PLAIN_BASIS}`);
  // 고친 글에서 인용 조문의 항이 빠진 것 — 「지방공무원 복무규정」 제7조의7제8항 → 제7조의7(2026. 12. 15. 학칙). 현행 법령에서 맞는 항을 찾아 알려 준다
  const hangDrops = await checkDroppedHangs(articleRows.map((r) => ({ old: [].concat(r[0] ?? []).join('\n'), new: [].concat(r[1] ?? []).join('\n') })), (n) => (citeLookups.getLaw ?? getLaw)(n)).catch(() => []);
  // 새로 쓴 인용의 항 — 항을 안 적었거나(말로 한 요청) 다른 항을 적었으면(법령이 바뀌어 항이 밀림) 현행 법령에서 그 말을 정한 항으로 고쳐 다시 만든다(한 번만)
  // 대비표는 바뀌지 않은 글을 ‘---’로 지우므로 고친 뒤 조문(applied의 new)에서 바뀐 단위만 본다
  const rowsNew = applied.map((art) => { const was = new Set((art.old ?? []).map((u) => u.text)); return { new: (art.new ?? []).filter((u) => u.text && !was.has(u.text)).map((u) => u.text).join('\n') }; });
  const hangFound = await checkCiteHangs(rowsNew, (n) => (citeLookups.getLaw ?? getLaw)(n)).catch(() => []);
  if (!draft.hangFixed && hangFound.some((d) => d.suggest)) {
    const { edits, fixed } = fixCiteHangs(draft.edits, hangFound);
    if (fixed.length) return composeAmendPackage(st, { ...draft, edits, hangFixed: fixed }, opts);
  }
  warnings0.push(...(draft.hangFixed ?? []).map((d) => `자동으로 고침 — 「${d.lawName}」 ${d.jo}${d.hang}에 따른 ${d.word}: 현행 법령에서 그 말을 정한 항은 ${d.suggest}이라서 ${d.jo}${d.suggest}으로 ${d.hang ? '고쳤습니다' : '항을 채웠습니다'}. 맞는지 확인하세요`));
  warnings0.push(...hangFound.filter((d) => d.kind === 'missing').map((d) => `「${d.lawName}」에 ${d.jo}가 없습니다 — 인용한 조를 확인하세요`));
  // 고치지 못한 항 빠짐(맞는 항을 하나로 못 찾음)은 경고로 남긴다 — 놓침 금지
  const hangDropsLeft = hangDrops.filter((d) => !(draft.hangFixed ?? []).some((f) => f.lawName === d.lawName && f.jo === d.jo));
  warnings0.push(...hangDropsLeft.map((d) => d.message));
  // 정비용어(법제처 알법 정비용어) — 새로 들어온 말만, 고치지 않고 확인으로
  const termHits = [...applied.flatMap((a) => checkTerms((a.old ?? []).map((u) => u.text).join('\n'), (a.new ?? []).map((u) => u.text).join('\n'))), ...checkTerms('', (draft.addenda ?? []).join('\n'))];
  const termSeen = new Set();
  const termList = termHits.filter((x) => !termSeen.has(x.term) && termSeen.add(x.term));
  if (termList.length) warnings0.push(`정비용어 확인 — ${termList.map((x) => `“${x.term}” → “${x.to.join('”, “')}”`).join(', ')}: 쉬운 말로 바꿀지 확인하세요. 근거: ${TERMS_BASIS}`);
  // 부칙·개정 방식 확인(질의답변 근거 — 확인 필요로만)
  warnings0.push(...emptyLists(applied));
  warnings0.push(...twiceNumbered(st, articleEdits));
  warnings0.push(...checkAddenda({ kind, today: kstToday(), addenda: draft.addenda, changedText: rowsNew.map((r) => r.new).join('\n'), changedArticles: applied.length, totalArticles: st.articles.filter((a) => !a.deleted).length, changedLabels: applied.filter((a) => !a.isNew).map((a) => `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}`) }).map((x) => `확인 필요 — ${x.message}`));
  // 인용한 「이름」만 바꾸는 개정(건강검진 정비안)은 조 번호·뜻이 그대로라 다른 자치법규 판정이 모두 “그대로 둬도 됨”이 된다 — 찾지 않는다(시간 절약)
  const trusted = draft.trustedNames ?? [];
  // 제명을 바꾸면 이 조례를 인용한 다른 자치법규가 모두 함께 고칠 곳이다 — 늘 찾는다(newName)
  const renameOnly = !nameEdit && articleEdits.length > 0 && articleEdits.every((e) => isRenameEdit(e, trusted)) && !annexEdits.length;
  const citedBy = xref && !(renameOnly && !citedByFrom) ? await findCitedBy(st, applied, { annexApplied, ordinances: citedByFrom, trusted, newName: nameEdit?.newName ?? null }).catch((e) => ({ items: [], unrelated: [], error: e.message })) : null;
  if (xref && autoName) {
    const p = pairs.find((x) => findAll(st.name, x.from).length);
    relatedFixes.unshift({ where: '제명', text: st.name, verdict: 'check', kind: 'name', target: '제명',
      reason: `본문에서 “${p.from}”${eulReul(p.from)} 모두 “${p.to}”${euroRo(p.to)} 바꿔 제명도 프로그램이 같은 바꾸기로 맞췄습니다(「${autoName.newName}」) — 제명은 그대로 둘 것이면 제명 줄을 빼세요` });
  }
  // 새 글이 약칭을 정의했는데(“(이하 “원장”이라 한다)”) 현행 다른 곳에 같은 약칭 정의가 남으면 — 정의는 처음 쓰는 곳에 한 번(길라잡이 414쪽, 전반검토3 Codex 11)
  if (xref) {
    const DEF = /\(이하\s*[“"‘']([^”"’']{1,20})[”"’']\s*(?:이)?라\s*한다\)/g;
    for (const e of articleEdits) {
      for (const m of String(e.text ?? e.replace ?? '').matchAll(DEF)) {
        const other = st.units.filter((u) => !u.deleted && u.key !== e.key && !(e.type === 'rewrite' && e.loc && isUnder(u.loc, e.loc)) && [...String(u.text ?? '').matchAll(DEF)].some((x) => x[1] === m[1]));
        if (other.length && !relatedFixes.some((y) => y.kind === 'dupDefinition' && y.target === m[1])) relatedFixes.push({ where: other.map((u) => u.key).join(', '), text: other[0].text.slice(0, 60), verdict: 'fix', kind: 'dupDefinition', target: m[1],
          reason: `“${m[1]}” 약칭을 ${e.target}에서 새로 정의하는데 ${other.map((u) => u.key).join(', ')}에도 같은 정의가 있습니다 — 처음 쓰는 곳 한 곳에만 두고 다른 곳은 정의를 빼세요` });
      }
    }
    // 개정 뒤 조문에서 약칭을 정의하기 전에 먼저 쓴 곳 — 새로 넣은 글이 앞 조에서 “원장은”을 쓰는데 정의는 뒤 조에 있는 것(Antigravity 13, 길라잡이 414쪽 “처음 쓰는 곳에서 정의”)
    //   약칭 낱말은 흔한 말일 수 있어(“원장”) 고칠 것이 아니라 확인할 것으로 둔다(놓침 금지, 우리 판단)
    const joOf = (u) => String(u.key ?? '').match(/^제\d+조(?:의\d+)?/)?.[0] ?? null;
    const after = structureWith(st, articleEdits.map(toEdit)); // 개정 뒤 전문(applied는 바뀐 조만)
    const order = [...new Set((after.units ?? []).filter((u) => !u.deleted).map(joOf).filter(Boolean))];
    const editedJo = new Set(articleEdits.map((e) => String(sq(e.target)).match(/^제\d+조(?:의\d+)?/)?.[0]).filter(Boolean));
    for (const u of (after.units ?? []).filter((x) => !x.deleted)) {
      for (const m of String(u.text ?? '').matchAll(DEF)) {
        const alias = m[1], defAt = order.indexOf(joOf(u));
        if (relatedFixes.some((y) => ['dupDefinition', 'useBeforeDef'].includes(y.kind) && y.target === alias)) continue;
        const word = new RegExp(`(?<![가-힣])${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[은는이가을를의에와과도로만\\s,.)]|$)`);
        const early = (after.units ?? []).filter((x) => !x.deleted && order.indexOf(joOf(x)) >= 0 && order.indexOf(joOf(x)) < defAt && word.test(String(x.text ?? '').replace(DEF, '')));
        const earlyJo = [...new Set(early.map(joOf))];
        // 이번 개정과 상관없는 현행의 순서 문제는 건강검진 몫 — 새로 고친 조가 끼었을 때만
        if (!earlyJo.length || !(earlyJo.some((j) => editedJo.has(j)) || editedJo.has(joOf(u)))) continue;
        relatedFixes.push({ where: earlyJo.join(', '), text: String(early[0].text ?? '').slice(0, 60), verdict: 'check', kind: 'useBeforeDef', target: alias,
          reason: `“${alias}”${eulReul(alias)} ${earlyJo.join(', ')}에서 먼저 쓰는데 약칭 정의(이하 “${alias}”)는 뒤의 ${joOf(u)}에 있습니다 — 정의를 처음 쓰는 곳으로 옮길지 확인하세요` });
      }
    }
    // 항이 없던 조에 항이 생기면(본문이 제1항이 됨) 그 조를 항 없이 인용한 다른 조(“제3조에 따른”)가 제1항만 가리키는지 확인할 곳 —
    //   조 전체를 가리키면 그대로 두어도 되므로 고칠 것이 아니라 확인(Antigravity 13, 우리 판단)
    const hangOf = (s0, j) => (s0.units ?? []).some((x) => !x.deleted && x.level === 'hang' && joOf(x) === j);
    for (const j of editedJo) {
      if (hangOf(st, j) || !hangOf(after, j)) continue;
      const cite = new RegExp(`(?<![\\d의])${j}(?!\\s*(?:의\\s*\\d|제\\s*\\d))`);
      const users = (after.units ?? []).filter((x) => !x.deleted && joOf(x) !== j && cite.test(String(x.text ?? '').replace(/「[^」]*」\s*제\s*\d+\s*조/g, '')));
      if (!users.length || relatedFixes.some((y) => y.kind === 'becameHang' && y.target === j)) continue;
      relatedFixes.push({ where: [...new Set(users.map((x) => x.key))].join(', '), text: String(users[0].text ?? '').slice(0, 60), verdict: 'check', kind: 'becameHang', target: j,
        reason: `${j}에 항이 새로 생겨 지금 본문이 제1항이 됩니다 — ${[...new Set(users.map((x) => x.key))].join(', ')}의 “${j}” 인용이 조 전체를 가리키는지, ${j}제1항만 가리켜야 하는지 확인하세요` });
    }
  }
  // 제명의 끝말(학칙 → 규정)이 바뀌면 본문의 “이 학칙은” 같은 자기 이름도 함께 고칠 곳(길라잡이 363쪽, 전반검토3 페이블 18)
  if (xref && nameEdit?.newName) {
    const tailOf = (n) => String(n).match(/(조례|규칙|훈령|예규|규정|학칙|지침|요령)$/)?.[1] ?? null;
    const was = tailOf(st.name), now = tailOf(nameEdit.newName);
    if (was && now && was !== now) {
      const hits = st.units.filter((u) => !u.deleted && new RegExp(`(?<![가-힣])이\\s*${was}(?=은|는|이|가|을|를|에|의|로|으로|와|과|\\s|[.,])`).test(u.text ?? ''));
      if (hits.length) relatedFixes.push({ where: hits.slice(0, 5).map((u) => u.key).join(', ') + (hits.length > 5 ? ` 외 ${hits.length - 5}곳` : ''), text: hits[0].text.slice(0, 60), verdict: 'fix', kind: 'self', target: '제명',
        reason: `제명이 「${nameEdit.newName}」${euroRo(nameEdit.newName)} 바뀌므로 본문의 “이 ${was}”도 “이 ${now}”${euroRo(now)} 고쳐야 합니다` });
    }
  }
  // 같은 이름이 글 속에 나오는 다른 자치법규(「」 인용이 아니라 findCitedBy로는 안 잡힘) — 안내만
  if (citedBy && pairs.length) {
    const more = await findNameElsewhere(st, pairs, { ordinances: citedByFrom }).catch(() => null);
    if (more?.items?.length) {
      const have = new Set(citedBy.items.map((x) => x.name));
      citedBy.items.push(...more.items.filter((x) => !have.has(x.name)));
    }
    if (more?.more) citedBy.note = [citedBy.note, `“${more.terms.join('”, “')}”이(가) 나오는 자치법규 가운데 ${more.more}건은 살펴보지 못했습니다 — 법제처에서 본문 검색으로 확인하세요`].filter(Boolean).join(' · ');
  }
  // 새로 두는 별표: 인용 조문이 있는지, 제목 “(제N조제M항 관련)”의 조·항이 있는지, 번호 없는 [별표]가 별표 1이 되면 “별표”를 인용한 곳
  const annexNotes = [];
  for (const x of annexApplied.filter((y) => y.insert)) {
    const r = annexInsertChecks(st, applied, x);
    warnings0.push(...r.warn);
    annexNotes.push(...r.notes);
    for (const f of r.fixes) if (!relatedFixes.some((y) => y.where === f.where && y.target === f.target)) relatedFixes.push(f);
  }
  // 새로 두는 별지 서식도 같은 확인
  for (const x of formEdits.filter(isFormInsert)) {
    const r = formInsertChecks(st, applied, x);
    warnings0.push(...r.warn);
    annexNotes.push(...r.notes);
    for (const f of r.fixes) if (!relatedFixes.some((y) => y.where === f.where && y.target === f.target)) relatedFixes.push(f);
  }
  // “별표 1 중 A를 B로”를 글자대로 읽으면 별표 제목의 A도 바뀐다 — 제목은 그대로 두므로 알린다
  for (const x of annexApplied.filter((y) => !y.insert && !y.rewrite && y.title)) for (const e of x.edits.filter((y) => y.find && !y.row && !y.noteAt && x.title.includes(y.find))) warnings0.push(`${x.label}의 제목(“${x.title}”)에도 “${e.find}”${iGa(e.find)} 있습니다 — 개정문은 제목까지 바꾸는 것으로 읽히는데 이 도구는 표와 비고만 고쳤습니다. 제목도 바꿀 것이면 별표를 새로 쓰는 지시(annex_rewrite)로, 아니면 란 이름을 주세요`);
  const amendLines = [...articleLines, ...buildAnnexAmendment(annexApplied), ...buildFormAmendment(formEdits)];
  const compareRows = [...articleRows, ...buildAnnexCompareRows(annexApplied), ...buildFormCompareRows(formEdits)];
  // 별지와 같이 바꾸는 별표는 새 표를 붙인다
  const annexPages = [
    ...annexApplied.filter((x) => x.rewrite).map((x) => ({ label: x.label, title: x.rewrite.title, rows: x.rewrite.rows, ...(x.rewrite.notes?.length ? { notes: x.rewrite.notes } : {}), ...(x.rewrite.cellChanges?.length ? { cellChanges: x.rewrite.cellChanges } : {}), ...(x.rewrite.layout ? { table: { layout: x.rewrite.layout, centerAll: true } } : {}), ...(x.rewrite.tables ? { tables: x.rewrite.tables.map((t) => ({ rows: t.rows, table: t.layout ? { layout: t.layout, centerAll: true } : {} })) } : {}), ...(x.insert ? { added: true } : {}) })),
    // 새 별지 서식: 머리 줄 “■ 법규 이름 [별지 제3호서식] <신설 …>” + 제목 + 문단·표 (조문 → 별표 → 서식 순)
    ...formEdits.filter(isFormInsert).sort((a, b) => formOrder(a.label) - formOrder(b.label)).map((f) => ({ label: f.label, title: f.title, form: true, lawName: st.name, blocks: f.blocks, rows: f.blocks.flatMap((b) => b.rows ?? [[b.text]]), added: true })),
  ];
  const title = admin ? `${st.name} 일부개정규정안` : `${st.name} 일부개정${kind}안`;
  // 거부된 지시가 있거나 자체 대조에 오류가 있으면 결재에 그대로 올리면 안 된다 — 파일 이름·보고서·화면에 표시
  const warnings = [
    // 요청한 자리의 지시가 모두 거부되어 통째로 빠진 곳 — 맨 앞에(놓침 금지, 2026. 12. 15.)
    ...lostRequests(draft.edits ?? [], draft.rejected ?? []).map(lostLine),
    // 이 조례 안에서 지운 항·호, 바뀐 정의를 가리키는 곳이 남으면(‘고쳐야 함’) — 안내 표에만 두지 않고 결재 전 확인에도(전반검토3 페이블 24, 우리 판단)
    ...(() => { const n = relatedFixes.filter((x) => x.verdict === 'fix').length; return n ? [`고치는 자치법규 안에 함께 고쳐야 할 곳이 ${n}곳 있습니다 — 보고서의 ‘함께 고칠 곳’을 보고 개정문에 넣거나 그대로 두어도 되는지 확인하세요`] : []; })(),
    // 호만 있는 조에 항을 새로 두어 조 전체 고쳐 쓰기로 바꾼 곳 — 제1항이 현행 그대로인지 확인, 꼴을 고른 것은 우리 판단
    ...(draft.edits ?? []).filter((e) => e.fromHangInserts?.length).map(hangRewriteNote),
    ...(draft.rejected?.length ? [`수정 지시 ${draft.rejected.length}건이 검증에서 거부되어 빠졌습니다 — 남은 지시만으로 앞뒤가 맞는지 확인하세요`] : []),
    ...(check.summary.errors ? [`자체 대조 오류 ${check.summary.errors}건 — 개정문과 신·구조문대비표가 서로 맞지 않습니다`] : []),
    ...(annexChk && annexChk.summary.errors - (annexChk.summary.sumAnnexes ?? 0) > 0 ? [`별표 반영 오류 ${annexChk.summary.errors - (annexChk.summary.sumAnnexes ?? 0)}건`] : []),
    // 정원표: 고친 칸의 소계·계·총계를 함께 고치지 않음 — 맞아야 할 값은 보고서 별표 줄에
    ...(annexChk?.summary.sums ? [`별표 합계가 맞지 않는 칸 ${annexChk.summary.sums}곳 — 고친 칸의 소계·계·총계도 함께 고치세요`] : []),
    // 서식 파일을 읽었으면 지시마다 찾은 결과로, 못 읽었으면 확인 안내 하나(src/ordinance/forms.js)
    ...(formReplaces.length ? (formCheck ? formCheckLines(formCheck).warn : [`별지 서식 ${[...new Set(formReplaces.map((f) => f.label))].join(', ')}: 서식 파일은 읽지 않았습니다 — 바꿀 글자가 서식에 실제로 있는지, 같은 글자가 더 있는지 확인하세요`]) : []),
    // 통째로 바꾼 별표의 합친 칸·대각선을 원래대로 두지 못한 곳(전반검토3 6번) — 별지는 그대로 공포되는 문서라 결재 전에 표를 본다
    ...annexApplied.filter((x) => x.rewrite?.layoutWarn).map((x) => `${x.label}: 별표 표의 짜임을 확인하세요 — ${x.rewrite.layoutWarn}`),
    ...warnings0, // 새로 두는 별표의 인용 확인
    ...(draft.warnings ?? []), // 지시를 만든 쪽이 남긴 확인 사항 (건강검진 정비안의 오기 정정 등)
  ];
  // 절차·예고문 근거: 이 자치법규를 가진 기관의 입법예고·비용추계·심의회 등 규정
  const local = await findLocalRules(st.org).catch(() => null);
  const procedure = procedureFor({ kind: admin ? '규칙' : kind, mode: 'amend', org: st.org, text: amendClauseText(draft), addenda: (draft.addenda ?? []).join('\n'), target: amendTargetText(st, draft.edits, annexes), lead: listLeadText(st, draft.edits), edits: draft.edits, reason: draft.reason, summary: draft.summary, local, orgRules: loadOrgProcedure(st.org) });
  const mainPoints = draft.mainPoints?.length ? draft.mainPoints : pointsFromEdits(draft.edits);
  // 의안 글(주요내용·이유·요약)이 거부되거나 뺀 지시, 없는 조·항을 말하면 결재 전 확인에(전반검토3)
  const textPlaces = billTextPlaces({ mainPoints, reason: draft.reason, summary: draft.summary }, new Set(structureWith(st, (draft.edits ?? []).map(toEdit)).units.filter((u) => !u.deleted).map((u) => u.key)),
    // 거부된 지시(첫 시도에서 거부되고 AI가 다시 내지 않은 것 포함), 담당자가 뺀 지시 — 최종 지시에 같은 자리가 있으면 바로잡은 것이니 뺀다(페이블 4)
    [...(draft.rejected ?? []).map((r) => r.edit), ...(draft.firstRejected ?? []), ...(draft.dropped ?? [])].filter((g) => g && !(draft.edits ?? []).some((e) => sq(e.target) === sq(g.target) && (e.row ?? '') === (g.row ?? ''))),
    new Set(st.units.filter((u) => !u.deleted).map((u) => u.key)), draft.edits ?? []);
  if (textPlaces.length) warnings.unshift(...textPlaces.map(billTextPlaceLine));
  // 담당자가 지시를 뺐는데 대조로 걸린 곳이 없어도, 이유·주요내용 글은 앞선 회차 그대로다 — 뺀 내용이 글에 남았는지 늘 한 줄 알린다
  //   (별표 사용료 인상을 뺐는데 “시설 사용료 현실화”가 이유와 입법예고문에 그대로 나가던 것, 전반검토3 Antigravity 5 — 놓침 금지)
  else if (draft.dropped?.length) warnings.unshift(`앞선 지시 ${draft.dropped.length}건(${[...new Set(draft.dropped.map((g) => sq(g.label ?? g.target)))].join(', ')})을 뺐습니다 — 개정 이유·주요내용·입법예고문의 글이 뺀 내용을 아직 말하는지 확인하세요`);
  const notice = buildNotice({ lawName: st.name, billTitle: title, mode: 'amend', kind: admin ? '규칙' : kind, org: st.org, reason: draft.reason, mainPoints, author, noticeDate, local, regulation: procedure.flags.regulation });
  // 한글 파일 맨 앞 “의안 앞장”(심의회 의안 꼴) — 이유·주요내용은 입법예고문과 같은 값, 관계법령은 이번 개정과 관계있는 상위 법령(coverLawsFor), 예산조치는 절차 안내의 비용 판단
  const cited = {}; // 관계법령을 고를 때 본 글(고친 조문·목적·근거 조문) — 대전광역시 본청 예고문의 관계법령 발췌가 같은 글에서 조 번호를 찾는다
  const laws = await coverLawsFor(st, applied, draft.edits, { annexLabels: annexApplied.map((x) => x.label), trusted: draft.trustedNames ?? [], lookup: citeLookups.getLaw, collect: cited });
  const cover = billCover({
    mode: 'amend', reason: draft.reason, mainPoints, cost: procedure.flags.cost, submitter: admin ? str(draft.submitter) : submitterOf(st.org, notice), council: !admin && !!notice?.council,
    period: admin ? null : { start: notice.start, end: notice.deadline }, noticeLine: !admin, // 예고문과 같은 기간(24차 L15)
    year: notice.year, regs: kind === '규칙', laws, rule: admin, regulation: procedure.flags.regulation ?? procedure.flags.penalty, // 훈령·예규는 실제 학칙·훈령 개정안 꼴(의안번호 표 없음, 개정이유, 라. 기타 1)~6))
    // _검토필요의 까닭은 앞장(note)에 넣지 않는다 — 정비안 앞장이 한 줄 넘쳐 빈 쪽이 생김(32차 5-2, 10. 28. 한글 실측). 파일 이름·보고서로 알린다
  });
  // 훈령·예규: 번호 줄은 “대전광역시 훈령 제 호”처럼 띄어 쓰고, 대비표는 한 조 한 칸(실제 학칙·훈령 개정안)
  const billDoc = { title, numberLine: `${numberPrefix(st.org)}${admin ? ' ' : ''}${kind} 제        호`, amendLines, addenda: draft.addenda, compareRows, annexPages, ...(admin ? { perJo: true } : {}) };
  // 대전광역시 본청은 본청 서식(공고문 상자 + 의안 + 안·대비표 + 관계법령)으로 한 파일에 — 나머지 기관은 공통 틀 그대로
  const daejeon = !admin && notice.format === 'daejeon';
  const sheet = daejeon ? daejeonSheet({ mode: 'amend', kind, reason: draft.reason, mainPoints, laws, cost: procedure.flags.cost, regulation: procedure.flags.regulation ?? procedure.flags.penalty, submitter: submitterOf(st.org, notice), year: notice.year, month: notice.month }) : null;
  // 약칭(이하 “법”이라 한다)은 조례 어디서든 정할 수 있어 전체 글에서 찾는다
  const withRelated = !admin && !daejeon && hasRelatedLaws(st.org, notice);
  const abbrText = daejeon || admin || withRelated ? [...(st.articles ?? []).flatMap((a) => (a.units ?? []).map((u) => u.text)), ...(cited.texts ?? [])].join('\n') : '';
  // 발췌를 만들지 못하면 관계법령을 말없이 빼지 않고 법령 이름만 싣고 확인 표시
  //   (본청 서식이 아니면 관계법령 발췌를 쓰지 않으므로 조회하지 않는다 — 빈 목록. 훈령·예규는 개정안 끝에 싣는다)
  const related = await relatedOrNames(daejeon || admin || withRelated ? laws : [], cited.texts ?? [], { abbrText, lookup: citeLookups.getLaw, changed: cited.changed ?? null });
  return { st, org: st.org, draft, kind, noNotice: admin, warnings, formInfo: formCheck ? formCheckLines(formCheck).info : [], citeCheck, deptNotes, delegateNotes, relatedFixes, citedBy, xrefCount: xrefCount(relatedFixes, citedBy), overwritten: [], applied, annexApplied, annexNotes, annexCheck: annexChk, annexPages, amendLines, compareRows, check, title, procedure, notice, cover, billDoc, sheet, related };
}

/**
 * 개정안 새 문구의 인용 확인 — insert·rewrite의 text, replace의 replace만 본다 (현행에 이미 있던 글은 건강검진의 몫)
 * @returns [{ level, kind, name, title, detail, article }] (ordinance/cite-check.js)
 */
export async function citeCheckFor(st, edits, lookups = {}, trusted = []) {
  const all = edits.map((e) => ({ label: `안 ${e.target}`, text: e.type === 'replace' ? e.replace : e.type === 'insert' || e.type === 'rewrite' ? e.text : '' }));
  const articles = all.filter((a) => a.text && /「/.test(a.text));
  let home;
  try { home = st.org ? resolveHome(st.org) : getHome(); } catch { home = getHome(); }
  if (home.invalid) home = getHome();
  const out = [...await definedElsewhere(st, all, home, lookups)];
  // 「법령 이름」은 두고 조 번호만 바꾼 곳 — 이름이 바꾸는 글 밖에 있으므로, 고치기 전ㆍ후 단위 글을 함께 확인해 새로 생긴 것만 알린다
  const byUnit = new Map();
  for (const e of edits) if (e.type === 'replace' && e.unit?.text && e.find) byUnit.set(e.key, { e, list: [...(byUnit.get(e.key)?.list ?? []), e] });
  const moved = [...byUnit.values()].filter(({ e, list }) => /「/.test(e.unit.text) && list.some((x) => /제\s*\d+\s*[조항호]|\d/.test(x.replace ?? '') && !/「/.test(x.replace ?? '')))
    .map(({ e, list }) => ({ label: `안 ${e.target}`, before: e.unit.text, text: list.reduce((t, x) => t.split(x.find).join(x.replace ?? ''), e.unit.text) }));
  const movedIssues = async () => {
    const got = [];
    for (const m of moved) {
      const [was, now] = await Promise.all([m.before, m.text].map((text) => checkCitations([{ label: m.label, text }], { home, lookups, trusted })));
      const k = (x) => `${x.kind}|${x.title}`;
      got.push(...now.filter((x) => !was.some((y) => k(y) === k(x)) && !out.some((y) => k(y) === k(x))));
    }
    return got;
  };
  if (!articles.length && !moved.length) return out;
  try { const a = articles.length ? await checkCitations(articles, { home, lookups, trusted }) : []; return [...out, ...a, ...(await movedIssues()).filter((x) => !a.some((y) => y.title === x.title))]; }
  catch (e) { return [...out, { level: 'info', kind: 'unverified', name: '', article: null, title: `확인하지 못함: 새 문구의 인용을 조회하지 못했습니다 — ${e.message}`, detail: null }]; }
}

/**
 * 새 문구가 따로 정의한 말 — “다자녀가정(자녀가 2명 이상인 가정을 말한다)” — 을 제명에 담은 우리 기관 조례가 있으면 그 조례의 정의를 따를지 검토 (24차 L5:
 * 「대전광역시 다자녀가정 지원 조례」는 “둘 이상의 자녀를 출산·입양해 양육”, 막내 18세 이하)
 */
async function definedElsewhere(st, articles, home, lookups) {
  const search = lookups.searchOrdinanceByTitle ?? searchOrdinanceByTitle;
  const out = [], seen = new Set();
  for (const a of articles) {
    for (const m of String(a.text).matchAll(/([가-힣]{2,20})\(([^()]{2,80}?)(?:을|를)\s*말한다\)|[“"]([^”"]{2,20})[”"](?:이)?란\s/g)) {
      const term = m[1] ?? m[3];
      if (seen.has(term)) continue;
      seen.add(term);
      let hits = [];
      try { hits = await search(term, homeScope(home)); } catch { continue; } // 찾지 못하면 말하지 않는다(참고 점검)
      const other = hits.find((h) => h.org === home.org && h.name.replace(/\s+/g, '').includes(term) && h.name.replace(/\s+/g, '') !== st.name.replace(/\s+/g, ''));
      if (other) out.push({ level: 'warn', kind: 'definition', name: other.name, article: a.label, title: `“${term}”${eulReulOr(term)} 새 문구가 따로 정의합니다 — 「${other.name}」의 정의와 같은지 보고, 다르면 그 조례를 인용할지 검토`, detail: m[0].slice(0, 80) });
    }
  }
  return out;
}

const canonCache = new Map(); // lawKey → Promise<정식 이름 | null> (한 번 확인한 이름은 다시 조회하지 않는다)
/**
 * 의안 앞장 “관계법령” — 이 조례가 인용한 상위 법령 가운데 이번 개정과 관계있는 것만, 고친 뒤의 글에서 모은다.
 *   ① 이번에 고친 조문(개정 후 글)이 인용한 법령
 *   ② 목적·위임 근거 조문 — 제1조, 제목에 “목적”·“근거”·“위임”이 든 조 (고쳤으면 고친 뒤 글)
 *   ③ 별표를 고쳤으면 그 별표를 인용한 조문
 *   이번에 바꾸는 옛 이름(replace 지시의 find에만 있고 replace에는 없는 이름)은 뺀다.
 *   이름은 법령 조회(저장본·법제처 — getLaw, 없으면 건강검진과 같은 findLaw)로 띄어쓰기·가운뎃점만 다른 같은 법령이 확인되면
 *   정식 이름으로(「지방공무원교육훈련법」 → 「지방공무원 교육훈련법」), 확인 안 되거나 이름이 다른 법령(바뀐 이름·약칭)이면 적힌 그대로.
 *   trusted(건강검진 정비안이 넣은 새 이름)는 이미 확인한 값이라 조회하지 않는다. 개수가 많으면 앞장에서 “외 N개”로 줄인다(billCover)
 */
export async function coverLawsFor(st, applied, edits = [], { annexLabels = [], trusted = [], lookup = null, collect = null } = {}) {
  const textOf = (a) => [a.title, ...(a.units ?? []).map((u) => u.text)];
  const key = (a) => `${a.jo}-${a.joSub || 0}`;
  // 고친 조에서는 실제로 바뀌거나 새로 넣은 단위만 — 호 하나를 넣었는데 그 조의 손대지 않은 호가 인용한 법까지 넣던 것(24차 L14)
  const changed = new Map((applied ?? []).map((a) => [`${a.jo}-${a.joSub || 0}`, [...(a.newTitle !== a.oldTitle ? [a.newTitle] : []), ...(a.new ?? []).filter((u) => u.status !== 'deleted' && u.status !== 'same').map((u) => u.text)]]));
  // 별표 이름은 이스케이프한 뒤 빈칸만 \s*로 — 같은 번호가 둘이면 “별표 1(2)”가 되는데 그대로 넣으면 “별표 12”에 걸린다
  const annexRe = annexLabels.length ? new RegExp(`(?:${annexLabels.map((l) => escRe(l).replace(/\s+/g, '\\s*')).join('|')})(?![\\d의])`) : null;
  const basis = (a) => (a.jo === 1 && !a.joSub) || /목적|근거|위임/.test(a.title ?? '') || (annexRe && annexRe.test(textOf(a).join(' ')));
  const texts = [], changedTexts = [];
  for (const a of st.articles ?? []) {
    if (changed.has(key(a))) { texts.push(...changed.get(key(a))); changedTexts.push(...changed.get(key(a))); changed.delete(key(a)); } else if (basis(a)) texts.push(...textOf(a));
  }
  for (const t of changed.values()) { texts.push(...t); changedTexts.push(...t); } // 새로 넣은 조
  // changed: 이번에 실제로 고치거나 새로 넣은 글 — 관계법령 발췌에서 “이번 개정과 관계없어 보임”을 가린다(src/notice/related.js)
  if (collect) { collect.texts = [...texts]; collect.changed = changedTexts; }
  // 바꾸는 옛 이름: find에 있고 replace에는 없는 이름 — 건강검진 정비안(trusted)에서만 뺀다.
  // 그 밖의 개정(AI 등)은 고친 뒤 글에 그 이름이 남아 있으면(제1조 등이 여전히 인용) 관계법령이므로 빼지 않는다 (18차 N5)
  const names = (s) => [...String(s ?? '').matchAll(/「([^「」]{2,80})」/g)].map((m) => m[1]);
  const gone = new Set();
  for (const e of edits) {
    if (e.type !== 'replace') continue;
    const now = new Set(names(e.replace).map(lawKey));
    for (const n of [...names(e.find), String(e.find ?? '').replace(/[「」]/g, '')]) if (n && !now.has(lawKey(n))) gone.add(lawKey(n));
  }
  const trustedKeys = new Set(trusted.map(lawKey));
  const find = lookup ?? (async (n) => {
    const law = await getLaw(n).catch(() => null);
    if (law?.name && lawKey(law.name) === lawKey(n)) return law;
    return (await findLaw(n).catch(() => null))?.law ?? null;
  });
  const canon = (n) => {
    const k = lawKey(n);
    if (trustedKeys.has(k)) return Promise.resolve(n);
    const ck = lookup ? null : k; // 시험용 조회 함수는 캐시하지 않는다
    if (ck && canonCache.has(ck)) return canonCache.get(ck).then((x) => x || n);
    // 정식 이름 | false(조회는 됐는데 이름이 다른 법 — 적힌 그대로) | null(찾지 못함·조회 실패)
    const p = Promise.resolve().then(() => find(n)).then((law) => (law?.name ? (lawKey(law.name) === k ? law.name : false) : null), () => null);
    // 찾지 못한 것(조회 실패 등)은 기억하지 않는다 — 다음에 다시 조회 (18차 N5). 이름이 다른 법으로 확인된 것은 기억 (19차 N11)
    if (ck) { canonCache.set(ck, p); p.then((x) => { if (x === null) canonCache.delete(ck); }); }
    return p.then((x) => x || n);
  };
  const out = [];
  for (const n of upperLawNames(texts)) {
    if (trustedKeys.size && gone.has(lawKey(n))) continue;
    const c = await canon(n);
    if (!out.some((x) => lawKey(x) === lawKey(c))) out.push(c);
  }
  // 이번 개정이 새로 넣는 이름(정비안의 새 이름·고친 문구가 인용한 법)을 맨 앞에 — “외 N개” 속에 숨지 않게 (18차 N1)
  const front = new Set([...trustedKeys]);
  for (const e of edits) for (const n of names(e.type === 'replace' ? e.replace : e.type === 'insert' || e.type === 'rewrite' ? e.text : '')) front.add(lawKey(n));
  return [...out.filter((x) => front.has(lawKey(x))), ...out.filter((x) => !front.has(lawKey(x)))];
}

/**
 * 의견조회 분석 결과에서 영향 높음·중간 조례마다 정비 판단 + 정비안.
 * ordinance.amend = { noChange, summary, edits, files?, error? }
 */
export async function draftForImpact(result, llm, outDir = 'out/amend') {
  const targets = (result.impact?.ordinances ?? []).filter((o) => o.level === 'high' || o.level === 'medium');
  for (const o of targets) {
    try {
      const st = structureOrdinance(await getOrdinance(o.mst), { glued: true });
      const draft = await draftOrdinanceEdits(st, llm, { context: billContext(result, st.name) });
      o.amend = { noChange: draft.noChange, failed: draft.failed, summary: draft.summary, edits: draft.edits.length, rejected: draft.rejected.length, cached: draft.cached };
      if (!draft.noChange && !draft.failed) {
        const pkg = await buildAmendPackage(st, draft, outDir);
        o.amend.files = pkg.files;
        o.amend.check = pkg.check.summary;
        o.amend.annex = !!pkg.annexCheck;
      }
    } catch (e) {
      o.amend = { error: e.message };
    }
  }
  return targets.length;
}

/**
 * 정비안 한 번 — 명령줄과 웹이 함께 쓴다.
 * @param opts { query: 조례명|일련번호, intent, billPath, edits(수정 지시 배열 | {edits, summary, reason, addenda}), outDir, useLlm, log }
 * @returns { st, draft, pkg } — 고칠 조문이 없으면 pkg는 null
 */
// 공포번호 머리: “대전광역시조례”, “서울특별시강남구조례”, 도 소속 시·군은 “수원시조례”
/** 자치법규 종류 — 받은 값(st.kind)이 조례·규칙·훈령·예규면 그것, 아니면 이름 끝(규칙이면 규칙, 그 밖은 조례) */
export const LAW_KINDS = ['조례', '규칙', '훈령', '예규'];
export const isAdminRule = (kind) => kind === '훈령' || kind === '예규';
export function lawKindOf(st) {
  if (LAW_KINDS.includes(st.kind) && st.kind !== '조례') return st.kind;
  return /규칙$/.test(st.name) ? '규칙' : '조례';
}
const str = (v) => (typeof v === 'string' ? v.trim() : '');

export const numberPrefix = (org) => { const h = org ? resolveHome(org) : getHome(); return (h.invalid ? org : h.ordPrefix ?? h.org).replace(/\s+/g, ''); };

// editsFrom: 수정 지시를 직접 줄 때 보고서의 “수정 지시:” 칸에 적을 출처 (예: “지시 파일(edits.json)”)
// trustedNames: 건강검진 정비안(checkup/fix.js)이 넣은 새 이름 — 검진이 이미 확인한 값이라 새 문구 인용 확인·앞장 이름 조회를 건너뛴다 (화면·명령줄 입력으로는 받지 않음)
export async function runAmend({ query, intent = '', billPath = null, upstream = null, edits = null, base = null, editsFrom = '직접 준 수정 지시', trustedNames = [], outDir = 'out/amend', useLlm = true, author, noticeDate = null, dropped = [], log = () => {} }) {
  const ord = await resolveOrdinance(query);
  // 숫자에 붙어 온 호 번호(“100분의 82. 업무시설”)도 나눠 읽는다 — 건강검진 정비(checkup/fix.js)도 같은 방법으로 자리를 잡는다
  const st = structureOrdinance(ord, { glued: true });
  log(`조례: ${st.name} (${st.org}, 시행 ${dotDate(st.effective)}) — ${st.articles.length}개 조`);
  // 별표: 한글 첨부를 받아 표로 — AI가 칸 글자를 고치거나 표를 새로 쓸 수 있게
  const annexes = await loadAnnexTables(ord).catch(() => []);
  if (annexes.length) log(`별표 ${annexes.length}개: ${annexes.map((a) => a.label).join(', ')}`);
  // 별표를 받았는데 읽지 못한 것(사진처럼 점으로만 된 그림, 한글·엑셀이 아닌 파일 등) — AI가 못 보므로 그 별표를 고치는 개정문은 사람이 써야 한다
  if (annexes.unread?.length) log(`⚠ 읽지 못한 별표: ${annexes.unread.join(', ')} — AI에 보여 주지 못했습니다. 이 별표를 고치는 개정문은 직접 쓰세요.`);
  // 별지 서식 신설: 현행 서식 번호(첨부 제목, 번호가 없으면 파일 머리)를 읽어 번호 규칙에 쓴다 — 서식 신설을 묻거나 지시할 때만
  // 서식 글자 바꾸기: 서식을 말한 요청이면 서식 파일을 읽어 AI에 보이고, 바꿀 글자가 실제로 있는지 본다(같은 파일은 한 번만 받는다)
  const list0 = edits ? (Array.isArray(edits) ? edits : edits.edits) : null;
  const wantForm = list0 ? list0.some((e) => e?.type === 'form_insert') : asksFormInsert(intent);
  const wantFormText = list0 ? list0.some((e) => e?.type === 'form_replace') : asksFormEdit(intent) || !!base?.edits?.some((e) => e?.type === 'form_replace');
  const got = new Map();
  const getOnce = (u) => { if (!got.has(u)) got.set(u, getAnnex(u)); return got.get(u); };
  const formTexts = wantFormText && hasFormSource(ord) ? await loadFormTexts(ord, { get: getOnce }).catch(() => null) : null;
  if (wantFormText) log(formTexts?.files ? `별지 서식 파일 ${formTexts.files}개를 읽었습니다${formTexts.unread.length ? ` — 읽지 못함: ${formTexts.unread.join(', ')}` : ''}` : '⚠ 별지 서식 파일을 읽지 못했거나 없습니다 — 서식 글자는 바꿀 글자가 실제로 있는지 확인하세요');
  const curForms = wantForm ? await existingFormLabels(ord, { get: getOnce }).catch(() => ({ labels: [], unsure: true })) : { labels: [], unsure: false };
  if (wantForm) log(`별지 서식: ${curForms.labels.map((x) => x.label).join(', ') || '없음'}${curForms.unsure ? ' (번호를 다 읽지 못함 — 새 서식 번호 확인 필요)' : ''}`);
  const formWarn = curForms.unsure ? [`현행 별지 서식 번호를 다 읽지 못했습니다(읽은 번호: ${curForms.labels.map((x) => x.label).join(', ') || '없음'}) — 새 서식 번호가 맞는지 확인하세요`] : [];
  let draft;
  if (edits) {
    const list = list0;
    const { ok, errors } = validateAll(st, annexes, list, { formLabels: curForms.labels, formTexts });
    draft = { summary: edits.summary ?? '수정 지시로 작성', reason: edits.reason ?? '', warnings: [...(edits.warnings ?? []), ...formWarn], mainPoints: edits.main_points ?? edits.mainPoints ?? [], addenda: edits.addenda ?? ['이 조례는 공포한 날부터 시행한다.'], edits: ok, rejected: errors, noChange: !ok.length && !errors.length, failed: !ok.length && errors.length > 0, provider: 'manual', model: editsFrom, trustedNames };
  } else {
    const llm = useLlm ? llmFromEnv() : null;
    if (!llm) throw new Error('LLM이 설정되지 않았습니다 (.env에 ANTHROPIC_API_KEY). 수정 지시를 직접 주면 LLM 없이 만들 수 있습니다.');
    let context = '';
    if (billPath) {
      const r = analyzeFile(billPath);
      log(`상위법: ${r.bill.title ?? r.bill.lawName} — 이 조례가 인용한 곳 찾는 중…`);
      try { const { findImpact } = await import('./impact/index.js'); r.impact = await findImpact(r); } catch { /* 영향 조회 실패는 무시 */ }
      context = billContext(r, st.name);
    }
    // 상위법 확인에서 고른 법령 개정 — 법제처 신구법 비교를 근거로 (의안원문을 올렸을 때와 같은 자리에)
    if (upstream) {
      const { upstreamCheck, upstreamContext } = await import('./upstream/index.js');
      log(`상위법: 「${upstream}」 최근 개정을 법제처 신구법 비교로 받는 중…`);
      const entry = (await upstreamCheck(ord.mst)).laws.find((l) => l.name === upstream || l.cited === upstream);
      if (!entry?.changes?.length) throw new Error(`「${upstream}」의 최근 개정 내용을 받지 못했습니다 — 이 조례 시행일 뒤 바뀐 것이 없거나 법제처에 신구법 비교가 없습니다.`);
      context = [context, upstreamContext(entry, st.name)].filter(Boolean).join('\n\n');
    }
    // 이어서 고치기: 앞서 만든 수정 지시는 그대로 두고, 이번 요청으로 더하거나 바꿀 지시만 AI가 쓴다(2026. 12. 15.)
    if (base) context = [context, baseContext(base)].filter(Boolean).join('\n\n');
    log(aiStartLine(base ? `이어서 고칠 지시 작성(앞서 만든 지시 ${base.edits.length}건은 그대로)` : '수정 지시 작성', llm));
    // 이어서 고치기: AI는 앞선 지시를 적용한 “지금 조문”을 보고 그것으로 검증받는다(전반검토3) — 합칠 때 현행 기준으로 다시 바꾼다(mergeBase)
    const stNow = base ? structureWith(st, base.edits.map(toEdit)) : st;
    draft = await draftOrdinanceEdits(stNow, llm, { intent, context, annexes, formLabels: curForms.labels, formTexts });
    if (/별표/.test(intent ?? '') && annexesCut(annexes, intent)) {
      const line = '별표가 길어 AI가 뒤쪽 행을 보지 못했습니다 — 고칠 행이 빠지지 않았는지 현행 별표와 맞춰 보고, 요청에 고칠 별표 번호와 란 이름을 적어 다시 하세요';
      log(`⚠ ${line}`);
      draft.warnings = [...(draft.warnings ?? []), line];
    }
    if (base) draft = mergeBase(st, annexes, base, draft, { formLabels: curForms.labels, formTexts, log, intent });
    // 빼 달라는 요청인데 지시가 줄지 않았으면(AI가 ‘바꿀 것 없음’으로 답하거나 없는 자리를 delete로 답함) — 뺄 지시 고르기를 쓰라고 알린다(전반검토3 페이블 20, 우리 판단)
    if (base && /빼\s*(?:줘|주세요|달라|라)|빼고|취소|없던\s*(?:것|걸)로|지워\s*(?:줘|주세요)/.test(intent) && (draft.edits?.length ?? 0) >= (base.edits?.length ?? 0)) {
      draft.warnings = [...(draft.warnings ?? []), '빼 달라는 요청을 개정안에 반영하지 못했습니다 — 결과 아래 ‘뺄 지시 고르기’에서 뺄 지시를 직접 고르세요'];
    }
    // 담당자가 말한 자리와 다르게 잡은 곳(가지번호 신설 등) — 결과 화면에 따로 보인다(2026. 12. 15.)
    // 요청한 자리로 되돌리기 — AI가 또 가지번호 조를 두었으면 프로그램이 요청한 조의 새 항으로 옮긴다
    const fold = foldPinned(st, (draft.edits ?? []).map(toEdit), intent);
    const pin0 = (from) => (String(intent).match(new RegExp(`${from}[^.]*?요청한\\s*대로\\s*(제\\s*\\d+\\s*조(?:의\\s*\\d+)?)`)) ?? [])[1] ?? '요청한 조';
    if (fold.moved.length) {
      const { ok, errors } = validateAll(st, annexes, fold.edits, { formLabels: curForms.labels, formTexts });
      // 옮긴 글이 검증에서 거부되면 옮기지 않는다 — 앞선 자리(가지번호 조)를 그대로 두어 내용이 빠지지 않게(놓침 금지, 2026. 12. 15.)
      const movedTo = new Set([...fold.moved.flatMap((m) => m.to ?? []), ...(fold.rewritten ?? []).map((r) => r.jo)]);
      const failedMove = errors.filter((x) => movedTo.has(sq(x.edit.target)));
      if (failedMove.length) {
        const line = `요청한 자리로 옮기지 못했습니다 — ${fold.moved.filter((m) => m.to?.length).map((m) => m.from).join(', ')}의 글을 ${[...new Set(fold.moved.filter((m) => m.to?.length).map((m) => pin0(m.from)))].join(', ')}에 넣는 지시가 검증에서 거부되어 앞선 자리 그대로 두었습니다${failedMove[0].message ? `(까닭: ${failedMove[0].message})` : ''}. 요청한 자리에 넣으려면 직접 고쳐 쓰세요`;
        log(`⚠ ${line}`);
        draft.warnings = [...(draft.warnings ?? []), line];
      } else if (ok.length) {
        draft = { ...draft, edits: ok, rejected: [...(draft.rejected ?? []), ...errors], failed: false };
        const lines = fold.moved.map((m) => (m.dropped ? `${m.from} 신설은 뺐습니다(같은 내용이 이미 요청한 대로 ${pin0(m.from)}에 들어가 있음)` : `${m.from}를 새로 두지 않고 요청한 대로 ${m.to.join(', ')}으로 넣었습니다${m.shifted ? ' — 옮긴 글 안의 항 인용(“제2항에 따른” 등)도 새 항 번호로 고쳤습니다' : ''}`));
        for (const l of lines) log(`· ${l}`);
        draft.warnings = [...(draft.warnings ?? []), ...lines.map((l) => `요청한 자리로 되돌림 — ${l}. 맞는지 확인하세요`)];
      }
    }
    draft.deviations = placeDeviations(withoutPins(intent), draft.edits);
    for (const d of draft.deviations) log(`· 요청과 다르게 잡은 곳: ${d.asked} → ${d.made.join(', ') || '고치지 않음'}`);
    if (formWarn.length && draft.edits?.some((e) => e.type === 'form_insert')) draft.warnings = [...(draft.warnings ?? []), ...formWarn];
    const rej = firstRejectLine(draft);
    if (rej) log(rej);
    log(draftLogLine(draft, llm));
  }
  // 담당자가 “두지 말라”고 한 자리(되돌리기의 제6조의2)에 AI가 또 낸 지시가 거부된 것은 빠진 것이 아니다 — 거짓 경보를 내지 않는다(전반검토3 재확인)
  const awayAt = new Set(movedAwayPlaces(intent).map(sq));
  if (awayAt.size && draft.rejected?.length) draft.rejected = draft.rejected.filter((r) => !awayAt.has(sq(r.edit?.target)) || !(draft.edits ?? []).length);
  for (const x of lostRequests(draft.edits ?? [], draft.rejected ?? [])) log(`⚠ ${lostLine(x)}`);
  if (dropped?.length) draft.dropped = dropped; // 담당자가 뺀 앞선 지시 — 의안 글에 남았는지 대조(billTextPlaces)
  log(`요약: ${draft.summary}`);
  if (draft.failed) throw new Error(`수정 지시가 모두 검증에서 거부되어 개정안을 만들지 못했습니다 — ${draft.rejected.map((r) => `${r.edit.target}: ${r.message}`).join(' / ')}`);
  if (draft.noChange) { log('고칠 조문이 없습니다.'); return { st, draft, pkg: null }; }
  // AI가 서식 하나만 고치고 같은 글자가 있는 다른 서식을 빠뜨린 것 — 코드가 찾아 함께 고친다(놓침 금지, 2026. 12. 15.)
  if (formTexts) addMissedForms(st, annexes, draft, formTexts, { formLabels: curForms.labels, log, intent });
  // 서식 글자 바꾸기는 읽은 서식 파일로 찾은 결과(몇 곳)를 보고서에 — 못 읽었으면 composeAmendPackage가 확인 안내를 붙인다
  const formReps = draft.edits.filter((e) => e.type === 'form_replace');
  const formCheck = formReps.length && formTexts ? checkForms(formReps, formTexts) : null;
  const pkg = await buildAmendPackage(st, draft, outDir, { author, noticeDate, annexes, formCheck });
  log(`개정문·신구조문대비표 작성 — ${selfCheckText(pkg)}${pkg.annexCheck ? ` · 별표 ${pkg.annexCheck.summary.ok}/${pkg.annexCheck.summary.ops} 반영${pkg.annexCheck.summary.filled ? ` · 합계 자동 맞춤 ${pkg.annexCheck.summary.filled}곳` : ''}${pkg.annexCheck.summary.sums ? ` · ⚠ 합계 안 맞음 ${pkg.annexCheck.summary.sums}곳` : ''}` : ''}`);
  for (const w of pkg.warnings) log(`⚠ 검토 필요: ${w}`);
  for (const x of pkg.formInfo ?? []) log(`· 서식 확인: ${x}`);
  if (pkg.relatedFixes || pkg.citedBy) log(xrefLine(pkg.relatedFixes, pkg.citedBy) + (pkg.xrefCount ? ' — 보고서의 “함께 고칠 곳”' : ''));
  for (const x of [...(pkg.deptNotes ?? []), ...(pkg.delegateNotes ?? [])]) log(`※ 참고: ${x.article ? x.article + ' ' : ''}${x.title}`);
  for (const x of pkg.citeCheck ?? []) log(`${x.level === 'error' ? '✗' : x.level === 'warn' ? '⚠' : '·'} 새 문구의 인용 확인: ${x.article ? x.article + ' ' : ''}${x.title}`);
  const f = pkg.procedure.flags;
  if (pkg.noNotice) log(`절차 안내: ${pkg.kind}은(는) 입법예고·조례규칙심의회·공포가 없습니다 — 발령 절차만 보고서에 적었습니다`);
  else log(`절차 안내 ${pkg.notice.council ? '의회 소관 — ' : ''}${shownSteps(pkg.procedure, pkg.notice.council).length}단계${f.cost ? ' · 비용추계 확인' : ''}${f.regulation ? ' · 규제 심사 확인' : ''} · 입법예고문 초안 작성`);
  return { st, draft, pkg };
}

const sq = (s) => String(s ?? '').replace(/\s+/g, '');
const editKey = (e) => [e.type, sq(e.target), sq(e.row), sq(e.find)].join('|');

/** 이어서 고치기 — AI에 보일 앞서 만든 지시와 규칙 */
export function baseContext(base) {
  return ['## 앞서 만든 수정 지시(그대로 둡니다)', JSON.stringify(base.edits.map(toEdit), null, 1),
    base.reason ? `앞서 쓴 제·개정 이유: ${base.reason}` : '',
    base.addenda?.length ? `앞서 정한 부칙(요청이 부칙을 말하지 않으면 그대로 둡니다): ${base.addenda.join(' / ')}` : '',
    '## 이어서 고치기 규칙',
    '- 개정 요청은 위 지시에 더하거나 바꿀 것만입니다. 새로 더할 지시와 바꿀 지시만 내고, 그대로 둘 지시는 되풀이하지 않습니다.',
    '- 앞서 만든 지시를 바꾸려면 같은 type·target(별표는 row, 글자 바꾸기는 find까지 같게)으로 다시 씁니다. 그 지시가 새 것으로 바뀝니다.',
    '- 같은 조·항·호를 통째로 다시 쓰면(find 없는 지시) 그 자리의 앞선 지시는 빠집니다.',
    '- reason·summary·main_points는 앞서 만든 지시와 이번 지시를 아울러 다시 씁니다.'].filter(Boolean).join('\n');
}

/**
 * 이어서 고치기의 부칙 — 이번 요청이 부칙(시행일·경과조치·적용례)을 말하지 않으면 앞선 부칙을 그대로 둔다(전반검토3: Codex 2, 페이블 2)
 *   전에는 AI가 부칙을 주지 않거나 기본 시행문을 주면 앞서 정한 “2027. 7. 1. 시행”과 경과조치가 “공포한 날부터 시행”으로 덮였다.
 */
export function keepAddenda(base, draft, intent, log = () => {}) {
  if (!base?.addenda?.length) return draft.addenda;
  if (/부\s*칙|시행\s*일|시행한다|시행하|경과\s*조치|적용\s*례|유효\s*기간/.test(String(intent ?? ''))) return draft.addenda?.length && !draft.addendaDefault ? draft.addenda : base.addenda;
  const same = (a, b) => (a ?? []).join('\n').replace(/\s+/g, '') === (b ?? []).join('\n').replace(/\s+/g, '');
  if (!draft.addendaDefault && draft.addenda?.length && !same(draft.addenda, base.addenda)) log('· 이번 요청에 부칙 이야기가 없어 앞서 정한 부칙을 그대로 두었습니다');
  return base.addenda;
}

const joKeyOf = (a) => `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}`;
/** 새 글에서 말을 바꾸고 바로 뒤 조사도 새 말에 맞춘다 — “비용을” → “비용의 전부 또는 일부를” */
function swapWord(text, find, to = '') {
  const josa = [[/^[을를]$/, eulReul], [/^[은는]$/, eunNeun], [/^[이가]$/, iGa], [/^[과와]$/, (w) => (finalConsonant(w) ? '과' : '와')], [/^(?:으로|로)$/, euroRo]];
  return text.replace(new RegExp(`${escRe(find)}(?:(으로|[을를은는이가과와로])(?![가-힣]))?`, 'g'), (_, j) => {
    const fix = j && to && finalConsonant(to) != null ? josa.find(([re]) => re.test(j))[1](to) : j ?? '';
    return `${to ?? ''}${fix}`;
  });
}

/** 앞 회차가 새로 둔 조(제9조의3)의 항ㆍ호를 이번에 글자만 바꾸면 그 새 글의 그 줄에서 바로 바꾼다 → 바꿨으면 true(2026. 12. 24.) */
function intoNew(base, f) {
  if (f.type !== 'replace' || !f.find || f.row) return false;
  const m = sq(f.target).match(/^(제\d+조(?:의\d+)?)(?:제(\d+)항)?(?:제(\d+(?:호의\d+)?)호?)?$/);
  const b = m && (m[2] || m[3]) ? base.find((x) => x.type === 'insert' && sq(x.target) === m[1]) : null;
  if (!b) return false;
  const lines = String(b.text ?? '').split('\n');
  let from = 0, to = lines.length;
  if (m[2]) {
    from = lines.findIndex((l) => l.trim().startsWith(CIRCLED[m[2] - 1]));
    if (from < 0) return false;
    const next = lines.findIndex((l, i) => i > from && CIRCLED.includes(l.trim()[0]));
    if (next > 0) to = next;
  }
  if (m[3]) {
    const no = m[3].replace('호의', '의');
    from = lines.findIndex((l, i) => i >= from && i < to && l.trim().startsWith(`${no}.`));
    if (from < 0) return false;
  }
  if (!lines[from].includes(f.find)) return false;
  lines[from] = swapWord(lines[from], f.find, f.replace);
  b.text = lines.join('\n');
  return true;
}

/** 이어서 고치기 — 앞선 지시 + 이번 지시. 같은 자리를 다시 쓴 앞선 지시는 뺀다 */
export function mergeBase(st, annexes, base, draft, { formLabels = [], formTexts = null, log = () => {}, intent = '' } = {}) {
  if (draft.failed && !base.edits.length) return draft;
  // 같은 조를 두 회차가 함께 고치면(조 전체 고쳐 쓰기가 끼면) 앞선 지시 위에 이번 지시를 얹어 하나로 — 한쪽이 말없이 버려지지 않게(전반검토3)
  // 앞 회차가 새로 둔 글(신설ㆍ고쳐 쓰기)을 이번 회차가 글자 바꾸기로 고치면 그 새 글에 바로 반영한다 —
  //   현행에 없는 자리를 고치는 지시가 남으면 조 전체 고쳐 쓰기로 합쳐져 “제8조를 다음과 같이 한다”가 나왔다(Codex 깨뜨려 보기 x-20)
  const baseIn = base.edits.map(toEdit);
  const freshIn = [];
  for (const f0 of (draft.edits ?? []).map(toEdit)) {
    // 앞 회차가 지운 자리에 다시 넣는 것 = 그 자리를 고쳐 쓰는 것. 현행에는 있는 자리라 신설로 두면 거부되고 앞선 삭제까지 사라진다(2026. 12. 24.)
    const back = f0.type === 'insert' && st.byKey?.get(sq(f0.target)) && baseIn.some((x) => x.type === 'delete' && sq(x.target) === sq(f0.target));
    const f = back ? { ...f0, type: 'rewrite' } : f0;
    // 앞 회차가 새로 둔 조를 이번에 지우면 둘 다 없던 일이다 — 현행에 없는 조라 삭제 지시로 두면 거부된다
    const undo = f0.type === 'delete' && /^제\d+조(?:의\d+)?$/.test(sq(f0.target)) && !st.articles?.some((a) => joKeyOf(a) === sq(f0.target)) ? baseIn.findIndex((x) => x.type === 'insert' && sq(x.target) === sq(f0.target)) : -1;
    if (undo >= 0) { baseIn.splice(undo, 1); log(`· ${sq(f0.target)}: 앞 회차가 새로 둔 조를 뺐습니다`); continue; }
    if (intoNew(baseIn, f)) { log(`· ${sq(f.target)}: 앞 회차가 새로 둔 조의 “${f.find}”를 “${f.replace ?? ''}”로 바로 고쳤습니다`); continue; }
    const b = /replace$/.test(f.type) && f.find && !f.row ? baseIn.find((x) => ['insert', 'rewrite'].includes(x.type) && sq(x.target) === sq(f.target) && String(x.text ?? '').includes(f.find)) : null;
    if (!b) { freshIn.push(f); continue; }
    b.text = swapWord(String(b.text), f.find, f.replace);
    log(`· ${sq(f.target)}: 앞 회차가 새로 둔 글의 “${f.find}”를 “${f.replace ?? ''}”로 바로 고쳤습니다`);
  }
  // 앞선 지시의 새 글과 현행에 원래 있던 글을 이번 지시가 함께 고치면(“1명”→“15명” 뒤에 “15명”→“15명 이상”) 지금 조문에 얹어 셈한다 —
  //   한 줄로 이으면 원래 있던 “15명”이 말없이 빠지고, 둘로 나누면 새 글을 두 번 고친다(2026. 12. 22.)
  const force = new Set();
  for (const f of freshIn) {
    const unit = f.type === 'replace' && f.find ? st.byKey?.get(sq(f.target)) : null;
    if (!unit || unit.deleted) continue;
    const b = baseIn.find((x) => x.type === 'replace' && sq(x.target) === sq(f.target) && x.find && x.replace && findAll(String(x.replace), f.find).length);
    if (!b) continue;
    const left = findAll(String(unit.text ?? '').split(b.find).join('\n'), f.find);
    const exact = left.every((h) => String(unit.text).includes(f.find));
    if (left.length && (!exact || b.find.includes(f.find) || String(f.replace ?? '').includes(f.find) || String(b.replace).replaceAll(f.find, '').includes(f.find))) force.add(sq(f.target).match(/^제\d+조(?:의\d+)?/)?.[0]);
  }
  const comp = composeArticleEdits(st, baseIn, freshIn, { force });
  for (const c of comp.composed) log(`· ${c.key}: 앞선 지시 ${c.from.base}건 위에 이번 지시 ${c.from.fresh}건을 얹어 조 전체 고쳐 쓰기로 합쳤습니다`);
  // 앞선 회차가 바꾼 글자를 이번 회차가 다시 바꾸면(“14일”→“21일” 뒤에 “21일”→“30일”) 한 지시로 잇는다 —
  //   현행 글은 “14일”이니 개정문은 “14일”을 “30일”로 한 줄이어야 한다. 전에는 두 지시가 다 남아 “21일”을 “30일”로 고치는 틀린 개정문이 나갔다(개정 정답지 r-10)
  const spot = (e) => `${e.type}|${sq(e.target)}|${sq(e.row ?? '')}|${sq(e.label ?? '')}`;
  const chained = new Map(); // 앞선 지시 → 이은 지시(없앤 것은 null). 이은 지시는 앞선 지시의 차례에 둔다 — 뒤로 밀면 “앞 지시가 새로 넣은 글”에 걸려 함께 거부된다(2026. 12. 23.)
  const fresh = comp.fresh.flatMap((f) => {
    if (!/replace$/.test(f.type) || !f.find) return f;
    // 새 글에 그 말이 든 앞선 지시가 여럿이면 모두 잇는다
    const bs = comp.base.filter((x) => !chained.has(x) && spot(x) === spot(f) && x.find && x.replace && String(x.replace).includes(f.find));
    if (!bs.length) return f;
    let outside = f.type === 'replace' ? st.byKey?.get(sq(f.target)) : null;
    outside = outside && !outside.deleted ? bs.reduce((s, b) => s.split(b.find).join('\n'), String(outside.text ?? '')) : '';
    const made = bs.map((b) => {
      // 지우는 지시는 새 글(replace)이 없다 — 그대로 이으면 조문에 “undefined”가 들어갔다(2026. 12. 22.)
      const to0 = String(b.replace).replaceAll(f.find, () => f.replace ?? '');
      const to = f.replace ? to0 : to0.replace(/ {2,}/g, ' '); // 가운데 낱말을 지우고 남은 겹친 빈칸
      // 도로 물린 것(“2년”→“3년” 뒤에 “3년”→“2년”)은 고칠 것이 없다 — 두 지시를 함께 뺀다
      if (to === b.find) { chained.set(b, null); log(`· ${sq(f.target)}: 앞선 지시(“${b.find}”→“${b.replace}”)를 이번 지시로 도로 물려 뺐습니다`); return { b, to }; }
      chained.set(b, { ...f, find: b.find, replace: to });
      log(`· ${sq(f.target)}: 앞선 지시(“${b.find}”→“${b.replace}”)에 이번 지시를 이어 “${b.find}”→“${to}” 한 줄로 합쳤습니다`);
      // 앞선 지시가 고친 자리 밖의 현행 글에도 같은 말이 있으면 그것도 함께 고친다 — 이은 한 줄만 남기면 말없이 빠진다(2026. 12. 22.)
      return { b, to };
    });
    const rest = outside.includes(f.find) && !made.some(({ b, to }) => b.find.includes(f.find) || to.includes(f.find));
    return rest ? [f] : [];
  });
  const baseEdits = comp.base.filter((x) => !chained.has(x));
  const linked = [...chained.values()].filter(Boolean);
  const keys = new Set([...fresh, ...linked].map(editKey));
  // 제목 바꾸기는 그 조를 통째로 다시 쓰는 지시가 아니다 — 앞선 항 신설 등을 지우지 않는다(Codex 1)
  const whole = new Set(fresh.filter((e) => !e.find && !e.row && e.type !== 'title' && !isFormEdit(e) && !isAnnexEdit(e)).map((e) => sq(e.target)));
  // 이번에 조ㆍ항을 다시 쓰거나 지우면 그 아래 항ㆍ호의 앞선 지시도 빠진다(전에는 “함께 쓰세요”라는 거부로 나왔다, 2026. 12. 23.)
  const over = fresh.filter((e) => ['rewrite', 'delete'].includes(e.type) && !e.find).map((e) => `${sq(e.target)}제`);
  const covered = (e) => over.some((k) => sq(e.target).startsWith(k));
  for (const e of baseEdits) if (!isFormEdit(e) && !isAnnexEdit(e) && covered(e)) log(`· 앞선 지시 ${sq(e.target)}은(는) 이번에 그 조ㆍ항을 다시 쓰거나 지워 뺐습니다`);
  const kept0 = baseEdits.filter((e) => !keys.has(editKey(e)) && !((whole.has(sq(e.target)) || covered(e)) && !isFormEdit(e) && !isAnnexEdit(e)));
  // 앞선 지시가 새로 둔 글이 이번 지시에 다른 자리로 다 들어가 있으면 앞선 지시는 뺀다(같은 글 두 번 금지)
  //   요청이 “○○ 말고”로 자리를 옮겨 달라고 했으면 글이 대부분 같아도 옮긴 것으로 본다 — 글이 조금 달라졌으니 확인을 부탁한다(전반검토3 7번)
  const rep = dropRepeatedInserts(kept0, [...fresh, ...linked], { away: movedAwayPlaces(intent) });
  const kept = rep.kept;
  const movedNotes = (rep.similar ?? []).map((m) => `요청한 자리로 옮김 — 앞선 ${m.from} 신설은 뺐습니다(같은 내용이 ${m.to.join(', ')}에 들어가 있음). 옮기면서 글이 조금 달라졌으니 맞는지 확인하세요`);
  for (const d of rep.dropped.filter((x) => !(rep.similar ?? []).some((m) => m.from === x))) log(`· 앞선 지시 ${d} 신설은 뺐습니다 — 같은 글이 이번 지시에 다른 자리로 들어가 있음`);
  for (const l of movedNotes) log(`· ${l}`);
  const replaced = baseEdits.length - kept.length + comp.composed.reduce((n, c) => n + c.from.base, 0);
  const inOrder = [...comp.base.flatMap((b) => (chained.get(b) ? [chained.get(b)] : kept.includes(b) ? [b] : [])), ...kept.filter((e) => !comp.base.includes(e))];
  // 이번 지시 하나가 이어지며 새로 넣은 글에 다른 이번 지시의 말이 들어 있으면, 현행 글을 고치는 그 지시를 앞에 둔다(2026. 12. 23.)
  const early = (f) => f.type === 'replace' && f.find && String(st.byKey?.get(sq(f.target))?.text ?? '').includes(f.find)
    && [...chained].some(([b, l]) => l && sq(l.target) === sq(f.target) && String(l.replace ?? '').includes(f.find) && !String(b.replace ?? '').includes(f.find));
  const ahead = fresh.filter(early);
  const { ok, errors } = validateAll(st, annexes, [...ahead.map(toEdit), ...inOrder.map(toEdit), ...fresh.filter((f) => !ahead.includes(f)).map(toEdit)], { formLabels, formTexts });
  log(`이어서 고치기: 앞선 지시 ${kept.length}건 유지${replaced ? ` · ${replaced}건은 새 지시로 바뀜` : ''} · 새 지시 ${fresh.length + linked.length}건`);
  return { ...draft, ...(movedNotes.length ? { warnings: [...(draft.warnings ?? []), ...movedNotes] } : {}), mergeInfo: { kept: kept.length, replaced, fresh: fresh.length + linked.length }, edits: ok, rejected: [...(draft.rejected ?? []), ...errors], noChange: !ok.length && !errors.length, failed: !ok.length && errors.length > 0,
    addenda: keepAddenda(base, draft, intent, log), reason: draft.reason || base.reason, summary: draft.summary || base.summary };
}

/** 서식 글자 바꾸기를 한 서식에만 낸 경우, 같은 글자가 있는 다른 서식에도 같은 지시를 더한다 */
export function addMissedForms(st, annexes, draft, formTexts, { formLabels = [], log = () => {}, intent = null } = {}) {
  const reps = (draft.edits ?? []).filter((e) => e.type === 'form_replace' && e.find);
  if (!reps.length || !formTexts?.forms?.size) return [];
  const have = new Set(reps.map((e) => `${sq(e.label ?? e.target)}|${sq(e.find)}`));
  const cands = [], onlyNote = [], mixed = [];
  for (const e of reps) {
    for (const [label, text] of formTexts.forms) {
      const k = `${sq(label)}|${sq(e.find)}`;
      if (have.has(k) || !sq(text).includes(sq(e.find))) continue;
      have.add(k);
      // “114일” 안의 “14일”, 이미 새 글(“교육운영과장”)인 자리의 “과장”은 고칠 글자가 아니다 — 그런 자리만 있으면 두고, 섞여 있으면 알리기만 한다(2026. 12. 23.)
      const hits = findAll(text, e.find), done = String(e.replace ?? '').includes(e.find) ? findAll(text, e.replace) : [];
      const skip = hits.filter((h) => insideNumber(text, h, e.find) || done.some((d) => h.index >= d.index && h.index + h.len <= d.index + d.len));
      if (skip.length === hits.length && hits.length) continue;
      if (skip.length) { mixed.push(`${label} “${e.find}”`); continue; }
      // 담당자가 서식의 특정 란(“처리계획란”)을 짚어 고친 지시는 다른 서식까지 넓히지 않고 알리기만 한다 — 범위를 지정한 요청은 그 범위대로(Codex 정답지 검증 g-05ㆍg-06, 우리 판단)
      //   란 이름은 담당자가 말했을 때만 범위로 본다 — AI가 스스로 붙인 란(“처리계획란”)으로 다른 서식을 빠뜨리지 않게(정답지 r-01, 사용자 실제 지적). 요청 글을 모르면(직접 준 지시) 란을 따른다
      const said = (w) => !sq(intent ?? '') || sq(w).replace(/란$/, '').split(/\s*중\s*|\s+/).filter((x) => x.length >= 2).some((x) => sq(intent).includes(sq(x).replace(/란$/, '')));
      if (sq(e.where ?? '') && said(e.where)) { onlyNote.push(`${label} “${e.find}”`); continue; }
      cands.push({ type: 'form_replace', target: label, find: e.find, replace: e.replace, where: '', why: e.why });
    }
  }
  if (onlyNote.length) {
    const note = `다른 서식에도 같은 글자가 있습니다 — ${onlyNote.join(', ')}. 요청한 란만 고쳤으니 함께 고칠지 확인하세요`;
    draft.warnings = [...(draft.warnings ?? []), note];
    log(`· ${note}`);
  }
  if (mixed.length) {
    const note = `다른 서식에도 같은 글자가 있으나 다른 숫자나 이미 고친 글과 섞여 있어 고치지 않았습니다 — ${mixed.join(', ')}. 직접 확인하세요`;
    draft.warnings = [...(draft.warnings ?? []), note];
    log(`· ${note}`);
  }
  if (!cands.length) return [];
  const { ok } = validateAll(st, annexes, cands, { formLabels, formTexts });
  if (!ok.length) return [];
  draft.edits.push(...ok);
  const line = `다른 서식에도 같은 글자가 있어 함께 고쳤습니다 — ${ok.map((e) => `${e.target} “${e.find}”`).join(', ')}. 고쳐도 되는지 확인하세요`;
  draft.warnings = [...(draft.warnings ?? []), line];
  log(`· ${line}`);
  return ok;
}

/** 자체 대조 한 줄 — 별표만 고친 개정은 “0/0 일치” 대신 “대조할 본문 개정 없음(별표만 고침)” (report/amend-html.js) */
const selfCheckText = (pkg) => checkLine(pkg.check.summary, !!pkg.annexCheck);

export async function main(argv) {
  loadEnv();
  // 값 없이 끝난 옵션(“--intent”만)은 빈 요청으로 AI에 보내지 않고 사용법을 보인다(31차)
  const opt = (name) => {
    const i = argv.indexOf(name);
    if (i < 0) return null;
    if (argv[i + 1] == null || argv[i + 1].startsWith('--')) { console.error(`${name} 뒤에 값을 적어 주세요 — 사용법: node src/cli.js amend <조례명|자치법규일련번호> --intent "개정 요청"`); process.exit(2); }
    return argv.splice(i, 2)[1];
  };
  const flag = (name) => { const i = argv.indexOf(name); if (i < 0) return false; argv.splice(i, 1); return true; };
  const intent = opt('--intent') ?? '';
  const billPath = opt('--bill');
  const editsPath = opt('--edits');
  const outDir = opt('--out') ?? 'out/amend';
  const noLlm = flag('--no-llm');
  const noticeDate = opt('--notice-date');
  const odd = argv.find((x) => x.startsWith('--'));
  if (odd) { console.error(`모르는 옵션입니다: ${odd} — 사용법: node src/cli.js amend <조례명|자치법규일련번호> --intent "개정 요청"`); process.exit(2); }
  const query = argv.join(' ').trim();
  if (!query) { console.error('사용법: node src/cli.js amend <조례명|자치법규일련번호> --intent "개정 요청" [--bill 의안원문] [--edits 지시.json] [--out 폴더]'); process.exit(2); }
  if (noticeDate != null && !validNoticeDate(noticeDate)) { console.error(`--notice-date “${noticeDate}”를 날짜로 읽지 못했습니다 — 2026-10-16처럼 YYYY-MM-DD로 쓰세요`); process.exitCode = 2; return; }

  let res;
  try {
    let edits = null;
    if (editsPath) {
      if (!fs.existsSync(editsPath)) throw new Error(`지시 파일이 없습니다: ${editsPath}`);
      try { edits = JSON.parse(fs.readFileSync(editsPath, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw new Error(`지시 파일을 JSON으로 읽지 못했습니다(${path.basename(editsPath)}): ${e.message}`); }
    }
    res = await runAmend({ query, intent, billPath, edits, ...(editsPath ? { editsFrom: `지시 파일(${path.basename(editsPath)})` } : {}), outDir, useLlm: !noLlm, noticeDate, log: (m) => console.log('  ' + m) });
  } catch (e) { console.error(e.message); process.exitCode = 2; return; }
  const { draft, pkg } = res;
  for (const r of draft.rejected) console.log(`  ✗ 거부: ${r.edit.type} ${r.edit.target} — ${r.message}`);
  if (!pkg) return;
  console.log('\n[개정문]'); pkg.amendLines.forEach((l) => console.log('  ' + l));
  console.log('\n[부칙]'); draft.addenda.forEach((l) => console.log('  ' + l));
  const s = pkg.check.summary;
  console.log(s.ops || s.errors ? `\n[자체 대조] 개정 지시 ${s.ops}건 중 대비표와 일치 ${s.opsOk}건${s.errors ? ` · 오류 ${s.errors}` : ''}` : `\n[${selfCheckText(pkg).replace(/^자체 대조: /, '자체 대조] ')}`);
  pkg.check.issues.forEach((x) => console.log(`  ! ${x.title}${x.detail ? ' — ' + x.detail : ''}`));
  console.log(`\n[절차]${pkg.notice.council ? ` ${councilLabel(pkg.notice.council)}` : ''}`); shownSteps(pkg.procedure, pkg.notice.council).forEach((x, i) => console.log(`  ${i + 1}. ${x.title} (${NEED_LABEL[x.need]})`));
  console.log(`\n한글: ${path.resolve(pkg.files.hwpx)}\n입법예고문: ${path.resolve(pkg.files.notice)}\n보고서: ${path.resolve(pkg.files.html)}`);
  const note = overwriteNote(pkg.overwritten);
  if (note) console.log(note);
}
