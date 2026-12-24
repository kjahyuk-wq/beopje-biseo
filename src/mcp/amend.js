/**
 * MCP 2단계 — 개정문·신구조문대비표와 한글 파일(규칙만, 서버 AI 없음).
 *
 *   make_amendment_text   현행 조례(이름 또는 원문) + 수정 목록 → 개정문 글, 신구조문대비표(표 글), 자체 대조, 새 문구 인용 확인, 함께 고칠 곳
 *   write_amendment_hwpx  같은 입력 → 개정안 한글 파일(의안 앞장·개정문·대비표)과 입법예고문 한글 파일을 out/mcp/에 새로 만든다
 *
 * 수정 목록은 앱이 쓰는 수정 지시(src/ordinance/edits.js, 별표는 src/ordinance/annex.js)와 같은 모양이고, 검증도 같은 함수(validateAll)를 쓴다
 * — 번호를 밀어내는 신설 거부, “그 밖에 …” 호 뒤 신설 거부(가지번호로), 바꿀 문구가 실제로 있는지, 조사 받침 등.
 * 개정문·대비표·의안 앞장·입법예고문은 앱의 개정안 만들기(src/amend-cli.js composeAmendPackage)를 그대로 쓴다. 대전광역시 본청은 본청 예고문 서식.
 *
 * 담당자 정보는 author.json을 읽지 않고 인자로만 받는다(없으면 ○○). 파일은 저장소 안 out/mcp/에만, 이름은 날짜·시각·조례 이름으로, 덮어쓰지 않는다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from '../config.js';
import { currentRemote } from '../context.js';
import { searchOwnOrdinances, getOrdinance, lawKey, maskOc } from '../law/api.js';
import { searchOrgDirectives } from '../law/elis.js';
import { structureOrdinance } from '../ordinance/structure.js';
import { loadAnnexTables, isAnnexEdit, isAnnexEntry, fallbackLabel, parseAnnexLabel, hasAttachmentSource } from '../ordinance/annex.js';
import { validateAll } from '../ordinance/draft.js';
import { isFormEdit, isFormInsert, validateForms, loadFormTexts, checkForms, existingFormLabels, parseFormLabel, hasFormSource } from '../ordinance/forms.js';
import { composeAmendPackage, writeAmendPackageHwpx, LAW_KINDS, lawKindOf, isAdminRule } from '../amend-cli.js';
import { selfCheckText } from '../report/amend-html.js';
import { safeFileName, isUnitHead, splitJoLines } from '../bill/text.js';
import { validNoticeDate } from '../notice/index.js';
import { CAUTION, ToolError, str, dot, homeOf, withLaw, noteOf, COST_DOCS, RETURN_FILE } from './common.js';
import { costAttachments } from './cost.js';

// MCP_OUT_DIR: npx로 띄우면 프로그램 폴더가 npm 임시 보관함이라, 한글 파일을 둘 곳을 따로 정할 수 있게 한다
export const OUT_DIR = process.env.MCP_OUT_DIR ? path.resolve(process.env.MCP_OUT_DIR) : path.join(ROOT, 'out', 'mcp');
export const MAX_FILE_BYTES = 20 * 1024 * 1024;  // 한글 파일 하나의 상한
export const MAX_DIR_BYTES = 500 * 1024 * 1024;  // out/mcp 폴더 전체 상한 — 넘으면 새로 만들지 않고 정리를 부탁한다
export const MAX_EDITS = 100;
const MAX_ORD_TEXT = 300_000;
// 수정 하나의 글 상한 — 별표를 통째로 다시 쓰는 글도 넉넉히 들어간다
const MAX_FIELD = { target: 200, row: 500, find: 5_000, title: 500, why: 5_000, where: 1_000 }, MAX_FIELD_ANY = 60_000, MAX_EDITS_TEXT = 200_000;
const DEFAULT_ADDENDA = '이 조례는 공포한 날부터 시행한다.';

const EDIT_TYPES = ['replace', 'rewrite', 'insert', 'delete', 'title', 'annex_replace', 'annex_rewrite', 'annex_insert', 'form_replace', 'form_insert'];
const EDIT_KEYS = ['type', 'target', 'row', 'find', 'replace', 'title', 'text', 'why', 'where'];
const VERDICT = { fix: '고쳐야 함', check: '확인', ok: '그대로 둬도 됨' };
const LEVEL = { error: '고쳐야 함', warn: '확인 필요', info: '참고' };

/** 수정 목록 다듬기 — 빈 칸은 뺀다(앱의 AI 답 다듬기와 같게). 모양이 틀리면 ToolError */
export function editsOf(list) {
  if (!Array.isArray(list) || !list.length) throw new ToolError('수정 목록(edits)을 배열로 넣어 주세요. 예) [{"type":"replace","target":"제8조제3호","find":"50퍼센트","replace":"70퍼센트"}]');
  if (list.length > MAX_EDITS) throw new ToolError(`수정 목록이 너무 많습니다(${list.length}건, 상한 ${MAX_EDITS}건). 나눠서 만들어 주세요.`);
  let total = 0;
  return list.map((e, i) => {
    if (!e || typeof e !== 'object' || Array.isArray(e)) throw new ToolError(`edits[${i}]가 객체가 아닙니다.`);
    const o = {};
    for (const k of EDIT_KEYS) if (typeof e[k] === 'string' && e[k].trim()) o[k] = k === 'type' || k === 'target' || k === 'row' ? e[k].trim() : e[k];
    for (const [k, v] of Object.entries(o)) {
      const max = MAX_FIELD[k] ?? MAX_FIELD_ANY;
      if (v.length > max) throw new ToolError(`edits[${i}]의 ${k} 글이 너무 깁니다(${v.length.toLocaleString()}자, 상한 ${max.toLocaleString()}자).${k === 'find' ? ' 바꿀 부분만 짧게 적어 주세요.' : ''}`);
      total += v.length;
    }
    if (total > MAX_EDITS_TEXT) throw new ToolError(`수정 목록의 글이 모두 합쳐 너무 깁니다(상한 ${MAX_EDITS_TEXT.toLocaleString()}자). 나눠서 만들어 주세요.`);
    if (!o.type || !o.target) throw new ToolError(`edits[${i}]에 type과 target이 있어야 합니다. type은 ${EDIT_TYPES.join('·')} 가운데 하나, target은 “제8조제3호”·“별표 1”·“제명”처럼.`);
    return o;
  });
}

/**
 * 자치법규 종류 — 받은 kind가 먼저, 없으면 이름 끝(조례·규칙·훈령·예규).
 * “학칙”·“운영규정”처럼 이름으로 알 수 없으면 조례로 짐작하지 않고 묻는다(인재개발원 학칙, 2026. 12. 4.)
 */
export function kindOf(name, kind) {
  const k = str(kind);
  if (k) { if (!LAW_KINDS.includes(k)) throw new ToolError(`kind는 ${LAW_KINDS.join('·')} 가운데 하나입니다.`); return k; }
  const m = String(name ?? '').trim().match(/(조례|규칙|훈령|예규)$/);
  if (m) return m[1];
  throw new ToolError(`“${name}”의 종류(조례·규칙·훈령·예규)를 이름으로 알 수 없습니다. kind에 적어 주세요. 예) 학칙·운영규정이 훈령이면 "kind": "훈령"`);
}

/** 원문 글 → 자치법규 객체(법제처 조회 결과와 같은 모양). 조 머리 “제N조(제목)”로 나누고 “부칙” 뒤는 부칙으로 */
export function ordinanceFromText(text, name, home, kind = '') {
  let body = String(text ?? '').replace(/\r\n?/g, '\n');
  if ((body.match(/\n/g) ?? []).length < 3) body = splitJoLines(body);
  const lines = body.split('\n').map((l) => l.trim()).filter(Boolean);
  const articles = [], addenda = [];
  let found = str(name).replace(/[「」]/g, ''), inAddenda = false;
  for (const l of lines) {
    // “부칙 제2조에 따른 …”으로 시작하는 본문 줄은 부칙의 머리가 아니다
    if (/^부\s*칙(?:\s|<|\(|$)/.test(l) && !/^부\s*칙\s*제\s*\d+\s*조(?:의\s*\d+)?(?:\s*제\d+항)?\s*(?:에|의|을|를|중|부터|및)/.test(l)) { inAddenda = true; addenda.push(l); continue; }
    if (inAddenda) { addenda.push(l); continue; }
    if (isUnitHead(l)) continue; // 장·절 제목
    const m = l.replace(/^제\s*(\d+)\s*조(?:\s*의\s*(\d+))?\s*(?=\(|삭\s*제|①)/, (_, a, b) => `제${a}조${b ? `의${b}` : ''} `).match(/^제(\d+)조(?:의(\d+))?\s*(?:\(([^)]*)\)|(?=삭\s*제|①))/);
    if (m) { articles.push({ jo: +m[1], joSub: m[2] ? +m[2] : 0, label: `제${m[1]}조${m[2] ? '의' + m[2] : ''}`, title: (m[3] ?? '').trim(), text: l }); continue; }
    if (articles.length) articles.at(-1).text += '\n' + l;
    else if (!found && /(조례|규칙|훈령|예규)$/.test(l) && l.length <= 80) found = l;
  }
  if (!found) throw new ToolError('현행 자치법규 이름을 알 수 없습니다. ordinance에 이름을 적어 주세요.');
  if (!articles.length) throw new ToolError('원문에서 조(“제1조(목적) …”)를 찾지 못했습니다. 한 줄에 한 조로 넣어 주세요.');
  return { mst: null, name: found, kind: kindOf(found, kind), org: home.org, effective: null, link: null, department: null, articles, annexes: [], addenda: [addenda.join('\n')].filter(Boolean) };
}

/** 현행 조례 — 원문을 받았으면 그것, 아니면 이름으로 법제처(키 없으면 저장본)에서 */
async function ordinanceOf(args, home) {
  const raw = typeof args.ordinance_text === 'string' ? args.ordinance_text : '';
  if (raw.trim()) {
    if (raw.length > MAX_ORD_TEXT) throw new ToolError(`원문이 너무 깁니다(${raw.length.toLocaleString()}자, 상한 ${MAX_ORD_TEXT.toLocaleString()}자).`);
    return { ord: ordinanceFromText(raw, args.ordinance, home, args.kind), from: '넣은 원문', notes: [] };
  }
  const want = str(args.ordinance).replace(/[「」]/g, '');
  if (!want) throw new ToolError('현행 조례 이름(ordinance)이나 원문(ordinance_text)을 넣어 주세요. 예) 대전광역시인재개발원 시설사용료 징수조례');
  const { result, notes, failed, keyless } = await withLaw(async () => {
    const found = (await searchOwnOrdinances(want, home, { limit: 30 })).filter((f) => f.org === home.org);
    if (!found.length) return { none: true };
    const key = lawKey(want);
    const pick = found.find((f) => lawKey(f.name) === key) ?? (found.length === 1 ? found[0] : null);
    if (!pick) return { cands: found };
    return { ord: await getOrdinance(pick.mst) };
  });
  if (failed) throw new ToolError(`현행 조례를 가져오지 못했습니다. ${failed} 원문을 ordinance_text로 넣어도 됩니다.`);
  // 법제처에 없으면 훈령·예규(ELIS)에서 — 법제처 자치법규 API에는 지자체 훈령·예규가 없다. 본문과 별표·별지 첨부(서식 읽기)를 ELIS에서 받는다(2026. 12. 11.)
  if (result.none) {
    const flat = (s) => String(s ?? '').replace(/\s+/g, '');
    const dirs = await searchOrgDirectives(want, home).catch(() => []);
    const pick = dirs.find((d) => flat(d.name) === flat(want)) ?? (dirs.length === 1 ? dirs[0] : null);
    if (pick) {
      const ord = await getOrdinance(pick.mst).catch(() => null);
      if (ord?.articles?.length) return { ord: str(args.kind) ? { ...ord, kind: kindOf(ord.name, str(args.kind)) } : ord, from: '자치법규정보시스템(ELIS)', notes };
    } else if (dirs.length > 1) throw new ToolError(`이름에 “${want}”이(가) 든 훈령·예규가 ${dirs.length}건입니다. 이름을 그대로 적어 주세요: ${dirs.map((d) => d.name).join(', ')}`);
  }
  if (result.none) throw new ToolError(`${home.org} 자치법규에서 “${want}”을(를) 찾지 못했습니다.${keyless ? ' 법제처 키가 없어 저장본만 봤습니다.' : ''} 이름을 확인하거나 원문을 ordinance_text로 넣어 주세요.`);
  if (result.cands) throw new ToolError(`이름에 “${want}”이(가) 든 자치법규가 ${result.cands.length}건입니다. 이름을 그대로 적어 주세요: ${result.cands.slice(0, 10).map((f) => f.name).join(', ')}`);
  const k = str(args.kind);
  return { ord: k ? { ...result.ord, kind: kindOf(result.ord.name, k) } : result.ord, from: keyless ? '저장본' : '법제처', notes };
}

// 목록 자리에 글 하나를 주면 줄마다 하나로 — 말없이 버리면 부칙(시행일)이 기본값으로 바뀐다(2026. 12. 23.)
const lines = (v) => (typeof v === 'string' ? v.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean) : []);

/** 입력 → 검증 → 개정안 묶음(파일 없음). 쓸 수 있는 지시가 없으면 pkg null */
async function prepare(args, { author = {}, noticeDate = null, xref = true } = {}) {
  const home = homeOf(args.jurisdiction);
  const edits = editsOf(args.edits);
  const { ord, from, notes } = await ordinanceOf(args, home);
  const st = structureOrdinance(ord, { glued: true }); // 화면의 개정안 만들기(amend-cli.js)와 같은 방법으로 읽는다
  // 별표는 별표를 고치는 지시가 있을 때만 받는다(한글 첨부를 표로 읽는 데 시간이 걸린다)
  // 훈령·예규(ELIS)는 본문 화면의 첨부에서 받는다(hasAttachmentSource)
  const annexes = edits.some(isAnnexEdit) && hasAttachmentSource(ord) ? await loadAnnexTables(ord).catch(() => []) : [];
  // 별지 서식 지시는 따로 검증한다(src/ordinance/forms.js). 법제처 원문이면 서식 파일을 받아 바꿀 글자가 있는지 본다
  // 별표 신설의 번호 규칙은 현행 별표 이름으로 본다 — 원문을 넣었으면 annex_labels, 아니면 읽은 별표(못 읽었으면 첨부 목록)
  const inserting = edits.some((e) => e.type === 'annex_insert');
  const given = Array.isArray(args.annex_labels) ? args.annex_labels.map((s) => parseAnnexLabel(s)).filter(Boolean).map((p) => ({ label: p.label, title: '' })) : null;
  const labels = !inserting ? null : given ?? (annexes.length ? null : (ord.annexes ?? []).filter(isAnnexEntry).map((a) => ({ label: fallbackLabel(a), title: String(a.title ?? '').replace(/^\s*[[【〔(]?\s*별\s*표[^\]】〕)]*[\]】〕)]?\s*/, '') })));
  const v = validateAll(st, annexes, edits.filter((e) => !isFormEdit(e)), { labels });
  // 서식 신설의 번호 규칙은 현행 서식 이름으로 본다 — 원문을 넣었으면 form_labels, 아니면 법제처 첨부(제목에 번호가 없으면 파일을 읽어)
  const formInserting = edits.some(isFormInsert);
  const givenForms = Array.isArray(args.form_labels) ? args.form_labels.map((s) => parseFormLabel(s)).filter(Boolean).map((p) => ({ label: p.label, title: '' })) : null;
  const curForms = !formInserting || givenForms ? null : await existingFormLabels(ord).catch(() => ({ labels: [], unsure: true }));
  const fv = validateForms(edits.filter(isFormEdit), { labels: givenForms ?? curForms?.labels ?? [] });
  const ok = [...v.ok, ...fv.ok], errors = [...v.errors, ...fv.errors];
  const replaces = fv.ok.filter((e) => !isFormInsert(e));
  const formCheck = replaces.length && hasFormSource(ord) ? checkForms(replaces, await loadFormTexts(ord).catch(() => null)) : null;
  const rejected = errors.map((e) => ({ 지시: [e.edit.type, e.edit.target, e.edit.row].filter(Boolean).join(' '), 까닭: e.message }));
  const base = { home, st, ord, from, notes, rejected, unread: annexes.unread ?? [] };
  if (!ok.length) return { ...base, pkg: null };
  const draft = {
    summary: '', reason: str(args.reason), mainPoints: lines(args.main_points), submitter: str(args.submitter),
    // 기본 부칙 — 규칙·훈령·예규는 composeAmendPackage(addendaForKind)가 “이 규칙은”·“이 훈령은 발령한 날부터”로 고친다
    addenda: lines(args.addenda).length ? lines(args.addenda) : [DEFAULT_ADDENDA],
    edits: ok, rejected: errors, trustedNames: [], provider: 'manual', model: 'MCP 수정 목록',
    // 원문만 받아 현행 별표를 모르면 “별표 없음”으로 보고 번호를 정했다고 알린다
    warnings: [
      ...(inserting && ord.source === 'ELIS' && !annexes.length && !given ? ['현행 별표를 ELIS에서 읽지 못해 별표가 없는 것으로 보고 새 별표 번호를 정했습니다 — 현행에 별표가 있으면 annex_labels(예: ["별표 1", "별표 2"])로 알려 주세요'] : []),
      ...(inserting && from === '넣은 원문' && !given ? ['현행 별표 번호를 받지 않아 별표가 없는 것으로 보고 새 별표 번호를 정했습니다 — 현행에 별표가 있으면 annex_labels(예: ["별표 1", "별표 2"])로 알려 주세요'] : []),
      ...(formInserting && !givenForms && from === '넣은 원문' ? ['현행 서식 번호를 받지 않아 별지 서식이 없는 것으로 보고 새 서식 번호를 정했습니다 — 현행에 서식이 있으면 form_labels(예: ["별지 제1호서식", "별지 제2호서식"])로 알려 주세요'] : []),
      ...(formInserting && !givenForms && from !== '넣은 원문' && curForms?.unsure ? [`현행 별지 서식 번호를 다 읽지 못했습니다(읽은 번호: ${curForms.labels.map((x) => x.label).join(', ') || '없음'}) — 새 서식 번호가 맞는지 확인하세요`] : []),
    ],
  };
  const pkg = await composeAmendPackage(st, draft, { author, noticeDate, annexes, xref, formCheck });
  return { ...base, pkg };
}

const cell = (s) => String(s ?? '').replace(/\|/g, '\\|');
/** 신구조문대비표 — 행마다 { 현행, 개정안 }과 표 글(마크다운, 칸 안 줄은 <br>) */
export function compareTable(rows) {
  const list = rows.map(([o, n]) => ({ 현행: o.join('\n'), 개정안: n.join('\n') }));
  const md = ['| 현행 | 개정안 |', '|---|---|', ...rows.map(([o, n]) => `| ${o.map(cell).join('<br>')} | ${n.map(cell).join('<br>')} |`)].join('\n');
  return { list, md };
}

function head(r) {
  return {
    자치법규: r.st.name, 종류: lawKindOf(r.st), 지자체: r.home.org, ...(r.home.note ? { 이름_읽은_방법: r.home.note } : {}),
    현행_원문: r.from, ...(r.ord.effective ? { 시행일: dot(r.ord.effective) } : {}), ...(r.ord.link ? { 원문주소: r.ord.link } : {}),
  };
}
const rejectedOut = (r) => (r.rejected.length ? { 거부된_지시: r.rejected, 거부_안내: '거부된 지시는 빠졌습니다. 까닭대로 고쳐 다시 불러 주세요.' } : {});
const unreadOut = (r) => (r.unread.length ? { 읽지_못한_별표: r.unread } : {});
const checkOut = (pkg) => ({
  자체_대조: `${selfCheckText(pkg.check.summary, !!pkg.annexCheck)}${pkg.check.summary.errors ? ` · 오류 ${pkg.check.summary.errors}건 — 개정문과 대비표가 서로 맞지 않습니다` : ''}`,
  ...(pkg.annexCheck ? { 별표_반영: `${pkg.annexCheck.summary.ok}/${pkg.annexCheck.summary.ops} 반영${pkg.annexCheck.summary.sums ? ` · 합계가 맞지 않는 칸 ${pkg.annexCheck.summary.sums}곳` : ''}` } : {}),
  ...(pkg.warnings.length ? { 검토할_것: pkg.warnings } : {}),
  ...(pkg.formInfo?.length ? { 서식_확인: pkg.formInfo } : {}),
  ...(pkg.annexNotes?.length ? { 별표_안내: pkg.annexNotes } : {}),
});

/** 1. 개정문·대비표 글 */
async function amendmentText(args) {
  const r = await prepare(args, { author: {}, xref: true });
  if (!r.pkg) return { ...head(r), 결과: '쓸 수 있는 수정 지시가 없어 개정문을 만들지 못했습니다.', ...rejectedOut(r), ...unreadOut(r), ...noteOf(r.notes), 주의: CAUTION };
  const { pkg } = r;
  const table = compareTable(pkg.compareRows);
  const cited = pkg.citedBy?.items ?? [];
  return {
    ...head(r),
    안_제목: pkg.title,
    개정문: pkg.amendLines.join('\n'),
    부칙: pkg.draft.addenda,
    신구조문대비표: table.list,
    대비표_글: table.md,
    ...checkOut(pkg),
    ...rejectedOut(r),
    ...unreadOut(r),
    ...(pkg.citeCheck?.length ? { 새_문구_인용_확인: pkg.citeCheck.map((x) => ({ 등급: LEVEL[x.level] ?? x.level, 조문: x.article ?? null, 내용: maskOc(x.title), ...(x.detail ? { 자세히: x.detail } : {}) })) } : {}),
    ...(pkg.deptNotes?.length ? { 참고_과_이름: pkg.deptNotes.map((x) => ({ 등급: '참고', 조문: x.article ?? null, 내용: x.title, 근거: x.detail })) } : {}),
    ...(pkg.delegateNotes?.length ? { 참고_장에게_맡김: pkg.delegateNotes.map((x) => ({ 등급: '참고', 조문: x.article ?? null, 내용: x.title, 근거: x.detail })) } : {}),
    ...(pkg.relatedFixes?.length ? { 함께_고칠_곳: pkg.relatedFixes.map((x) => ({ 곳: x.where, 판정: VERDICT[x.verdict] ?? x.verdict, 까닭: x.reason, ...(x.text ? { 글: x.text } : {}) })) } : {}),
    ...(cited.length ? { 이_조례를_인용한_자치법규: cited.slice(0, 30).map((x) => ({ 자치법규: x.name, 곳: x.where ?? null, 판정: VERDICT[x.verdict] ?? x.verdict ?? null, 까닭: x.reason ?? null })) } : {}),
    다음: currentRemote() ? '한글 파일은 write_amendment_hwpx에 같은 값을 넣으면 한 번만 받는 내려받기 주소로 줍니다.' : '한글 파일은 write_amendment_hwpx에 같은 값을 넣으면 out/mcp/ 폴더에 만듭니다.',
    ...noteOf(r.notes),
    주의: CAUTION,
  };
}

// ── 파일 쓰기 ────────────────────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, '0');
/** 한국 시각 “20261201-153012” */
export function kstStamp(ms = Date.now()) {
  const d = new Date(ms + 9 * 3600e3);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}
const inside = (dir, f) => { const rel = path.relative(dir, path.resolve(f)); return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel); };
function dirBytes(dir) {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    n += e.isDirectory() ? dirBytes(f) : fs.statSync(f).size;
  }
  return n;
}
/** 새 이름으로만 저장 — 같은 이름이 있으면 _2, _3 …(덮어쓰지 않는다) */
export function saveNew(src, dir, name) {
  for (let k = 1; k <= 99; k++) {
    const dst = path.join(dir, k === 1 ? name : name.replace(/\.hwpx$/, `_${k}.hwpx`));
    if (!inside(dir, dst)) throw new ToolError('저장 경로가 out/mcp 폴더 밖입니다.');
    try { fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL); return dst; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  throw new ToolError('같은 이름의 파일이 너무 많습니다. out/mcp 폴더를 정리해 주세요.');
}
const kb = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

/** 원격 MCP(src/mcp/http.js)면 파일을 서버에 남기지 않고 한 번만 받는 주소로, 아니면 out/mcp/에 새 이름으로 */
export const remoteFiles = () => (currentRemote()?.putFile ? currentRemote() : null);
/**
 * 한글 파일 여러 개 만들기 — write(임시 경로들)가 임시 폴더에 쓰면 크기를 보고 저장(또는 받는 주소)한다. 작업 폴더는 늘 지운다.
 * @param files [{ 종류, name }] 차례대로 write의 인자와 짝
 * @param opts.inline 참이면 파일을 MCP 응답에 담는다(return_file) — 받는 주소가 막힌 곳(허용 도메인만 되는 클라우드·행정망)에서도 받게.
 *   원격이면 받는 주소를 만들지 않고 응답에만, 내 PC면 저장도 하고 응답에도. 파일 하나 2MB까지
 * @returns [{ 종류, 경로, 크기 } | { 종류, 파일_이름, 받는_주소, 크기, 받을_수_있는_때 }] — inline이면 항목마다 열거하지 않는 blob(Buffer)
 */
export const MAX_INLINE_BYTES = 2 * 1024 * 1024;
export function emitHwpx(files, write, { inline = false } = {}) {
  const remote = remoteFiles();
  if (!remote) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    if (dirBytes(OUT_DIR) > MAX_DIR_BYTES) throw new ToolError(`out/mcp 폴더가 ${kb(MAX_DIR_BYTES)}를 넘었습니다. 지난 파일을 정리한 뒤 다시 불러 주세요: ${OUT_DIR}`);
  }
  const work = fs.mkdtempSync(remote ? path.join(os.tmpdir(), 'ra-mcp-') : path.join(OUT_DIR, '.work-'));
  const made = [];
  try {
    const tmps = files.map((_, i) => path.join(work, `f${i}.hwpx`));
    write(...tmps);
    for (const f of tmps) if (fs.statSync(f).size > MAX_FILE_BYTES) throw new ToolError(`만든 한글 파일이 너무 큽니다(${kb(fs.statSync(f).size)}, 상한 ${kb(MAX_FILE_BYTES)}). 저장하지 않았습니다.`);
    if (inline) for (const f of tmps) if (fs.statSync(f).size > MAX_INLINE_BYTES) throw new ToolError(`응답에 담기에는 파일이 너무 큽니다(${kb(fs.statSync(f).size)}, 상한 ${kb(MAX_INLINE_BYTES)}). return_file 없이 다시 불러 주세요.`);
    for (const [i, tmp] of tmps.entries()) {
      if (remote && inline) {
        const buf = fs.readFileSync(tmp);
        made.push(withBlob({ 종류: files[i].종류, 파일_이름: files[i].name, 크기: kb(buf.length), 받는_방법: '응답에 담음' }, files[i].name, buf));
      } else if (remote) {
        const buf = fs.readFileSync(tmp);
        const link = remote.putFile(files[i].name, buf);
        made.push({ 종류: files[i].종류, 파일_이름: files[i].name, 받는_주소: link.url, 크기: kb(buf.length), 받을_수_있는_때: link.until });
      } else {
        const saved = saveNew(tmp, OUT_DIR, files[i].name);
        const entry = { 종류: files[i].종류, 경로: saved, 크기: kb(fs.statSync(saved).size) };
        made.push(inline ? withBlob({ ...entry, 받는_방법: '저장하고 응답에도 담음' }, files[i].name, fs.readFileSync(saved)) : entry);
      }
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  return made;
}

/** 응답에 담을 파일 — JSON 글에는 나가지 않게 열거하지 않는 속성으로 */
function withBlob(entry, name, buf) {
  Object.defineProperty(entry, 'blob', { value: { name, buf }, enumerable: false });
  return entry;
}
/** 도구 결과에 파일 묶기 — server.js textResult가 MCP resource(base64)로 덧붙인다 */
export function withFiles(result, made) {
  const files = made.map((m) => m.blob).filter(Boolean);
  if (files.length) Object.defineProperty(result, '__files', { value: files, enumerable: false });
  return result;
}

/** 2. 한글 파일 */
async function amendmentHwpx(args) {
  const a = args.author && typeof args.author === 'object' ? args.author : {};
  // 담당자 — 받은 칸만(author.json은 읽지 않는다). 비우면 서식의 빈칸(○○)
  const author = Object.fromEntries([['org', a.org], ['dept', a.dept], ['rank', a.rank], ['name', a.name]].map(([k, v]) => [k, str(v)]).filter(([, v]) => v));
  const given = str(args.notice_date);
  const noticeDate = given && validNoticeDate(given) ? given : null;
  const r = await prepare(args, { author, noticeDate, xref: false });
  if (!r.pkg) return { ...head(r), 결과: '쓸 수 있는 수정 지시가 없어 파일을 만들지 않았습니다.', ...rejectedOut(r), ...unreadOut(r), ...noteOf(r.notes), 주의: CAUTION };
  const { pkg } = r;
  // 원격 MCP(src/mcp/http.js): 서버 디스크에 남기지 않는다 — 임시 폴더에서 만들고 바로 지운 뒤, 한 번만 받을 수 있는 주소로 돌려준다
  const remote = currentRemote()?.putFile ? currentRemote() : null;
  const kind = lawKindOf(r.st);
  const base = `${kstStamp()}_${safeFileName(r.st.name).slice(0, 60)}`;
  const files = [
    { 종류: isAdminRule(kind) ? '개정규정안 — 앞장, 개정문, 신구조문대비표, 관계법령' : '개정안 — 의안 앞장, 개정문, 신구조문대비표', name: `${base}_일부개정${isAdminRule(kind) ? '규정' : kind}안${pkg.warnings.length ? '_검토필요' : ''}.hwpx` },
    // 훈령·예규는 입법예고 대상이 아니다 — 예고문 파일을 만들지 않는다
    ...(pkg.noNotice ? [] : [{ 종류: pkg.notice.format === 'daejeon' ? '입법예고문 — 대전광역시 본청 서식(공고문, 의안, 개정문·대비표, 관계법령)' : '입법예고문', name: `${base}_입법예고.hwpx` }]),
  ];
  // 붙임 서류(선택) — 받은 값부터 확인해 잘못 적었으면 파일을 하나도 만들지 않는다
  const costWant = str(args.cost_docs);
  if (costWant && !COST_DOCS.includes(costWant)) throw new ToolError(`cost_docs는 ${COST_DOCS.join(', ')} 가운데 하나입니다.`);
  const inline = [true, 'true'].includes(args.return_file);
  const made = emitHwpx(files, (billTmp, noticeTmp) => writeAmendPackageHwpx(pkg, billTmp, noticeTmp), { inline });
  // 비용추계서·미첨부 사유서 (src/mcp/cost.js)
  const cost = costWant ? await costAttachments({ home: homeOf(args.jurisdiction), bill: pkg.title, reason: str(args.reason), which: costWant, author, stem: base, inline }) : null;
  if (cost) made.push(...cost.made);
  return withFiles({
    ...head(r),
    결과: `한글 파일 ${made.length}개를 만들었습니다.`,
    만든_파일: made,
    ...(inline ? { 받는_방법: '파일을 응답에 담았습니다(MCP resource). 사용자가 받을 수 있게 그대로 전해 주세요.' } : remote ? { 받는_방법: '받는 주소를 사용자에게 그대로 보여 주세요. 주소마다 한 번만 받을 수 있고, 1시간이 지나면 사라집니다. 서버에는 파일을 남기지 않습니다.' } : { 폴더: OUT_DIR }),
    안_제목: pkg.title,
    개정문_줄수: pkg.amendLines.length,
    대비표_행수: pkg.compareRows.length,
    ...checkOut(pkg),
    ...rejectedOut(r),
    ...unreadOut(r),
    ...(cost ? cost.out : {}),
    ...(pkg.noNotice ? {} : { 담당자_칸: author.dept ? '입법예고문의 담당 부서 칸에 넣은 부서를 썼습니다. 전화·팩스·전자우편은 빈칸(000)입니다.' : '담당 부서를 넣지 않아 입법예고문의 담당자 칸은 빈칸(○○)입니다.' }), // 훈령·예규는 입법예고문이 없다
    ...(given && !noticeDate ? { 알림: `공고일 “${given}”을(를) 읽지 못해 비워 두었습니다. YYYY-MM-DD로 적어 주세요.` } : {}),
    ...noteOf([...new Set([...r.notes, ...(cost?.notes ?? [])])]),
    주의: '만든 파일은 초안입니다. 한글에서 열어 개정문·대비표와 예고문 내용을 확인한 뒤 쓰세요. 법률 자문이 아닙니다.',
  }, made);
}

const JUR = { type: 'string', description: '조례를 가진 지자체 이름. 예) 대전광역시, 대전 서구' };
const EDITS = {
  type: 'array',
  description: '수정 목록 — 법제비서 수정 지시 모양 그대로. 한 건에 한 자리. '
    + 'replace: target 자리의 find 글자를 replace로(그 자리의 같은 글자는 모두 바뀜) · rewrite: target 자리 글 전체를 text로 · insert: 새 항·호·조를 text로(조 신설은 title도) · '
    + 'delete: target 자리 삭제 · title: 조 제목을 replace로 · 제명 바꾸기: target “제명”, type replace(find·replace) 또는 rewrite(text) · '
    + 'form_replace: 별지 서식 글자(target “별지 제1호서식”, find, replace, where 대비표에 쓸 위치 설명 예: “허가원 중 결재란”, 같은 글자를 여러 서식에서 바꾸면 서식마다 한 건씩 — 개정문은 “각각”으로 묶음. 법제처에 서식 파일이 있으면 읽어 find가 있는지 서식_확인에 보임) · '
    + 'form_insert: 별지 서식 신설(target 새 서식 이름, title 서식 제목 예: “강사 등록 신청서”, text는 한 줄에 한 문단, 표의 행은 칸을 “ | ”로 나눠 한 줄씩 — 이어진 행은 한 표). 번호: 현행 서식이 없으면 “별지 서식”(하나뿐일 때, “별지 제1호서식” 하나는 고침), 현행 제1~n호면 “별지 제n+1호서식” 또는 가지번호 “별지 제2호의2서식”, 현행 번호 없는 [별지 서식] 하나면 “별지 제2호서식”(개정문 “별지 서식을 별지 제1호서식으로 하고, …”). 새 서식을 인용하는 조문도 함께 고친다. 개정문은 조문·별표 뒤에 “별지 제3호서식을 별지와 같이 신설한다.” · '
    + 'annex_replace: 별표 칸 글자(target “별표 1”, row 란 이름, find, replace) · annex_rewrite: 별표 새로 쓰기(title, text는 한 줄에 한 행, 칸은 “ | ”) · '
    + 'annex_insert: 별표 신설(target 새 별표 이름, title 제목 예: “강사적합성 심사기준표(제4조제2항 관련)”, text는 annex_rewrite와 같은 꼴). 번호: 현행 별표가 없으면 “별표”(하나뿐일 때, “별표 1” 하나는 “별표”로 고침), 현행 별표 1~n이면 “별표 n+1” 또는 가지번호 “별표 2의2”, 현행 번호 없는 [별표] 하나면 “별표 2”(개정문 “별표를 별표 1로 하고, …”). 새 별표를 인용하는 조문도 함께 고친다. '
    + '번호를 밀어내는 신설은 거부(가지번호 “제4호의2”·“제8조의2”를 쓴다), “그 밖에 …” 호 바로 뒤 신설도 거부(내용이 가장 가까운 호 뒤 가지번호로). '
    + '예) [{"type":"replace","target":"제8조제3호","find":"50퍼센트","replace":"70퍼센트"},{"type":"insert","target":"제8조제5호","text":"대전광역시가 출자·출연한 기관이 주관하는 직원 교육행사 : 50퍼센트 경감"},{"type":"annex_replace","target":"별표 1","row":"생활관","find":"10,000원","replace":"12,000원"}]',
  items: {
    type: 'object',
    properties: {
      type: { type: 'string', enum: EDIT_TYPES },
      target: { type: 'string', description: '자리. 예) 제8조, 제8조제3호, 제4조제2항, 제12조의2, 별표 1, 제명' },
      find: { type: 'string', description: 'replace·annex_replace: 현행에 실제로 있는 글자' },
      replace: { type: 'string', description: 'replace·annex_replace: 바꿀 글자 / title: 새 조 제목' },
      text: { type: 'string', description: 'insert·rewrite: 새 글(항·호 번호는 빼도 됨) / annex_rewrite·annex_insert: 새 표 / form_insert: 새 서식(문단 줄과 “ | ” 표 줄)' },
      title: { type: 'string', description: '조 신설(insert)의 조 제목 / annex_rewrite·annex_insert의 별표 제목 / form_insert의 서식 제목' },
      row: { type: 'string', description: 'annex_replace: 란 이름(예: 생활관)' },
      where: { type: 'string', description: 'form_replace: 대비표에 쓸 서식 안 위치(선택). 예) 허가원 중 결재란' },
      why: { type: 'string', description: '고치는 까닭(주요내용에 씀, 선택)' },
    },
    required: ['type', 'target'],
  },
};
const COMMON = {
  jurisdiction: JUR,
  ordinance: { type: 'string', description: '현행 조례 이름(그대로). 예) 대전광역시인재개발원 시설사용료 징수조례. ordinance_text를 넣으면 그 조례의 이름' },
  ordinance_text: { type: 'string', description: '현행 조례 원문(선택). 넣으면 법제처에서 찾지 않고 이 글로 만든다. 한 줄에 한 조(“제1조(목적) …”), 항·호는 줄을 나눠도 됨. 현행 별표는 고칠 수 없고(annex_replace·annex_rewrite) 새 별표 신설(annex_insert)과 새 서식 신설(form_insert)만 된다' },
  annex_labels: { type: 'array', items: { type: 'string' }, description: 'ordinance_text를 넣을 때 현행 별표 이름(선택). 예) ["별표 1", "별표 2"], 번호 없는 별표 하나면 ["별표"]. 넣으면 새 별표 번호를 검사하고, 없으면 현행 별표가 없는 것으로 본다' },
  form_labels: { type: 'array', items: { type: 'string' }, description: 'ordinance_text를 넣을 때 현행 별지 서식 이름(선택). 예) ["별지 제1호서식", "별지 제2호서식"], 번호 없는 서식 하나면 ["별지 서식"]. 넣으면 새 서식 번호를 검사하고, 없으면 현행 서식이 없는 것으로 본다' },
  edits: EDITS,
  reason: { type: 'string', description: '개정이유(선택) — 의안 앞장·입법예고문에 쓴다' },
  main_points: { type: 'array', items: { type: 'string' }, description: '주요내용 줄(선택). 없으면 수정 목록의 why와 자리로 만든다' },
  addenda: { type: 'array', items: { type: 'string' }, description: '부칙 문장(선택). 없으면 “이 조례(규칙)는 공포한 날부터 시행한다.”, 훈령·예규는 “이 훈령(예규)은 발령한 날부터 시행한다.”' },
  kind: { type: 'string', enum: LAW_KINDS, description: '자치법규 종류(선택). 없으면 이름 끝으로 판단. 학칙·운영규정처럼 이름으로 알 수 없으면 꼭 넣는다. 훈령·예규는 안 제목이 “○○ 일부개정규정안”, 입법예고문을 만들지 않고, 한글 파일은 실제 학칙·훈령 꼴(의안번호 표 없음·개정이유·한 조 한 칸 대비표·끝에 관계법령)' },
  submitter: { type: 'string', description: '훈령·예규 의안 앞장의 제출자(선택, 예: 대전광역시인재개발원장). 조례·규칙은 기관장이 자동으로 들어간다' },
};

/** 원격 MCP(src/mcp/http.js)의 tools/list에서 write_amendment_hwpx 설명 — 서버에 저장하지 않고 한 번만 받는 주소를 준다 */
export const REMOTE_HWPX_DESCRIPTION = '파일을 만듭니다. make_amendment_text와 같은 입력으로 개정안 한글 파일(의안 앞장, 개정문, 신구조문대비표)과 입법예고문 한글 파일(hwpx)을 만들고, '
  + '파일마다 한 번만 받을 수 있는 다운로드 주소(1시간 뒤 사라짐)를 돌려준다. 받는 주소를 사용자에게 그대로 보여 주세요. 서버에는 파일을 남기지 않는다. '
  + '대전광역시 본청은 본청 입법예고 서식. 담당자 정보는 넣은 값만 쓰고 없으면 빈칸(○○). 서버 AI는 쓰지 않는다.';

export const AMEND_TOOLS = [
  {
    name: 'make_amendment_text',
    description: '현행 조례(이름 또는 원문)와 수정 목록(조·항·호 단위)을 받아 법제비서 규칙으로 일부개정 개정문 글과 신구조문대비표(표 글)를 만든다. '
      + '자체 대조(개정문과 대비표가 맞는지), 거부된 지시와 까닭, 새 문구의 인용 법령 확인, 같은 조례에서 함께 고칠 곳도 준다. 파일은 만들지 않는다. 서버 AI는 쓰지 않는다. '
      + '조례 이름으로 찾을 때 법제처 키가 없으면 저장본에 있는 조례만 된다.',
    inputSchema: { type: 'object', properties: COMMON, required: ['jurisdiction', 'edits'] },
    run: amendmentText,
  },
  {
    name: 'write_amendment_hwpx',
    description: '파일을 만듭니다. make_amendment_text와 같은 입력으로 개정안 한글 파일(의안 앞장, 개정문, 신구조문대비표)과 입법예고문 한글 파일(hwpx)을 법제비서 폴더의 out/mcp/에 새로 만들고 저장 경로를 돌려준다. '
      + '파일 이름은 날짜·시각·조례 이름, 같은 이름이 있으면 덮어쓰지 않고 번호를 붙인다. 대전광역시 본청은 본청 입법예고 서식. 담당자 정보는 넣은 값만 쓰고 없으면 빈칸(○○). 서버 AI는 쓰지 않는다.',
    inputSchema: {
      type: 'object',
      properties: {
        ...COMMON,
        notice_date: { type: 'string', description: '입법예고 공고일(선택, YYYY-MM-DD). 없으면 날짜 칸을 비워 둔다' },
        author: {
          type: 'object',
          description: '담당자(모두 선택). 비우면 서식의 빈칸(○○)으로 둔다',
          properties: { org: { type: 'string', description: '기관' }, dept: { type: 'string', description: '부서. 예) 교육운영과' }, rank: { type: 'string', description: '직급' }, name: { type: 'string', description: '이름' } },
        },
        return_file: RETURN_FILE,
        cost_docs: { type: 'string', enum: COST_DOCS, description: '붙임 서류도 함께 만들기(선택). 비용추계서, 미첨부 사유서, 둘 다. 의안명과 개정이유만 채우고 서식은 확인 필요로 표시' },
      },
      required: ['jurisdiction', 'edits'],
    },
    readOnly: false,
    run: amendmentHwpx,
  },
];
