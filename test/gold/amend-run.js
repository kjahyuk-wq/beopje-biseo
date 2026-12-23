/**
 * 조례 개정 정답지(골든셋) 채점 — 편집 지시(edits) → 개정문·신구조문대비표·한글 파일을 정답과 견준다.
 *
 * 정답지: test/gold/amend/*.json  { group(문형), basis(묶음 근거), cases: [사례…] }
 * 사례:
 *   id, title, request(사람 말 — AI 층 입력), layer('A' 기본 | 'B-녹화': 실제 AI가 낸 지시를 그대로 넣은 사례)
 *   base: { file: 'base/….json' }  현행 조문을 굳혀 둔 사본(조문만 — 별표·서식 없음)
 *       | { query: '자치법규 이름' } 저장본(out/.cache, snapshot)에서 읽는다 — 별표·별지 서식·한글 표 사례. 저장본에 없으면 건너뜀
 *   edits: [편집 지시…], addenda: [부칙 문장…](없으면 기본 시행문)
 *   expect:
 *     amendLines: [줄…]        개정문 전체(첫 줄 “… 일부를 다음과 같이 개정한다.” 포함). 글자 단위로 같아야 한다.
 *                              줄 하나가 배열이면 그 가운데 하나와 같으면 된다(길라잡이가 둘 다 허용하는 꼴)
 *     addenda: [줄…]           부칙(생략하면 안 봄) / addendaHas: [정규식…]
 *     compare: [[현행 줄…], [개정안 줄…]]…   대비표 행 전체(생략하면 안 봄). 이은 줄표(---)는 길이를 보지 않는다
 *     compareHas: [{ old, new }]  대비표 어느 한 행에 이 글이 들어 있어야 한다(줄표 길이 무시)
 *     compareNot: [글…]        대비표 어디에도 없어야 하는 글
 *     rejectedOk: true          AI 답 녹화에 섞인 틀린 지시가 거부되는 것은 따지지 않는다(다른 것을 재는 사례)
 *     rejected: [정규식…]      이 지시는 거부되어야 맞다(“종류 위치: 까닭”에 맞는 것이 있어야 함). 없으면 거부 0건이어야 한다
 *     error: 정규식            개정안을 만들지 않고 이 까닭으로 멈춰야 맞다
 *     warnings: { none: true | has: [정규식…], not: [정규식…] }
 *     notes: { none: true | has: [정규식…], not: [정규식…] }   참고(과 이름을 적은 장 등, pkg.deptNotes ㆍ 장에게 맡기는 문장, pkg.delegateNotes) — “안 별지 제1호서식 ｜ 내용” 꼴 줄과 견준다
 *     hwpx: { annex: { label, cols, rows, notesAfter: [글…], noCell: [글…], sameCells: true }, paras: [글…], notParas: [글…] }
 *   basis: 근거(길라잡이 쪽수, 공포 조례, 근거가 없으면 “우리 판단”)
 *   layerB: { status: '녹화 필요' | '녹화 있음', note }
 *   turns: [{ intent: 사람 말, ai: { edits, addenda } }…]   layer 'B-녹화' — 실제 AI가 낸 답(녹화)을 차례대로 넣어
 *       runAmend의 AI 쪽 뒤처리(이어서 고치기 합치기, 요청한 자리로 되돌리기, 빠뜨린 서식 더하기)를 그대로 따라 한다.
 *       마지막 회차 결과를 expect와 견준다. expect.deviations: 남아도 되는 ‘요청과 다르게 잡은 곳’ 수(보통 0)
 *     amendHas: [정규식…] / amendNot: [정규식…]   개정문에 있어야/없어야 하는 줄(글자 단위 대신 — AI 답 녹화 사례용)
 *     amendOrder: [정규식…]     이 차례대로 나와야 한다(조문 → 별표 → 서식)
 *     amendLinesAny: [[줄…], [줄…]]   길라잡이가 허용하는 여러 꼴 가운데 하나와 같으면 된다
 *
 * 네트워크는 막고(fetch 차단) 받아 둔 응답만 쓴다. AI는 부르지 않는다(useLlm: false, 지시를 직접 준다).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.LAW_CACHE_ANY ??= '1';
// 네트워크 차단 — 저장본에 없는 조회는 실패로 끝난다(시험이 법제처·자치법규정보시스템을 부르지 않게)
globalThis.fetch = async () => { throw new Error('정답지 채점은 네트워크를 쓰지 않습니다(저장본에 없음)'); };

export const GOLD_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'amend');
const AUTHOR = { name: '정답지', dept: '시험과', phone: '042-000-0000' };

const { runAmend, buildAmendPackage, mergeBase, addMissedForms } = await import('../../src/amend-cli.js');
const { structureWith } = await import('../../src/ordinance/edits.js');
const { foldPinned, placeDeviations, withoutPins } = await import('../../src/ordinance/place-check.js');
const { loadFormTexts, existingFormLabels, hasFormSource, checkForms } = await import('../../src/ordinance/forms.js');
const { toEdit, asksFormEdit, asksFormInsert } = await import('../../src/ordinance/draft.js');
const { structureOrdinance } = await import('../../src/ordinance/structure.js');
const { validateAll } = await import('../../src/ordinance/draft.js');
const { loadAnnexTables, attachmentsOf } = await import('../../src/ordinance/annex.js');
const { getAnnex } = await import('../../src/law/api.js');
const { resolveOrdinance } = await import('../../src/amend-cli.js');
const { extractBlocks } = await import('../../src/extract/index.js');
const { readHwpx } = await import('../../src/hwpx/package.js');

/** 정답지 파일을 모두 읽어 사례 목록으로 — 묶음의 group·basis·base를 사례가 물려받는다 */
export function loadCases(dir = GOLD_DIR) {
  const out = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const g = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const c of g.cases ?? []) out.push({ group: g.group, layer: 'A', ...c, base: c.base ?? g.base, basis: c.basis ?? g.basis, file: f });
  }
  const seen = new Set();
  for (const c of out) { if (seen.has(c.id)) throw new Error(`정답지 사례 번호가 겹칩니다: ${c.id}`); seen.add(c.id); }
  return out;
}

/** 지금은 통과하지 못한다고 알고 있는 사례 { id: 까닭 } — 전체 시험에서는 todo로 둔다 */
export const knownFails = () => JSON.parse(fs.readFileSync(path.join(GOLD_DIR, '..', 'amend-known-fail.json'), 'utf8')).fails;

const dash = (s) => String(s).replace(/-{2,}/g, '---').replace(/[ \t]+$/g, '');
const flat = (cell) => (Array.isArray(cell) ? cell : [cell]).map(dash);
const re = (s) => new RegExp(s);
const short = (s, n = 160) => (String(s).length > n ? String(s).slice(0, n) + '…' : String(s));

/** 굳혀 둔 조문(base.file)으로 — runAmend의 “수정 지시를 직접 준 때”와 같은 차례(검증 → 묶음 만들기) */
async function runInline(c, outDir) {
  const ord = JSON.parse(fs.readFileSync(path.join(GOLD_DIR, c.base.file), 'utf8'));
  const st = structureOrdinance(ord);
  const { ok, errors } = validateAll(st, [], c.edits, { formLabels: [], formTexts: null });
  const draft = { summary: '정답지', reason: '', warnings: [], mainPoints: [], addenda: c.addenda ?? ['이 조례는 공포한 날부터 시행한다.'], edits: ok, rejected: errors, noChange: !ok.length && !errors.length, failed: !ok.length && errors.length > 0, provider: 'manual', model: '정답지', trustedNames: [] };
  if (draft.failed) throw new Error(`수정 지시가 모두 검증에서 거부되어 개정안을 만들지 못했습니다 — ${errors.map((r) => `${r.edit.target}: ${r.message}`).join(' / ')}`);
  if (draft.noChange) return { st, draft, pkg: null };
  // 함께 고칠 곳(다른 자치법규 찾기)은 저장본 조회라 조문만 굳힌 사례에서는 끈다 — 개정문·대비표·경고는 그대로
  const pkg = await buildAmendPackage(st, draft, outDir, { author: AUTHOR, annexes: [], xref: c.xref ?? true, citedByFrom: [] });
  return { st, draft, pkg };
}

async function runQuery(c, outDir) {
  return runAmend({ query: c.base.query, edits: { summary: '정답지', edits: c.edits, ...(c.addenda ? { addenda: c.addenda } : {}) }, outDir, useLlm: false, author: AUTHOR, log: () => {} });
}

const sq = (x) => String(x ?? '').replace(/\s+/g, '');
/**
 * AI 답 녹화 재생 — runAmend의 AI 쪽 차례(src/amend-cli.js runAmend)를 그대로 따라 한다. AI는 부르지 않고 녹화한 답(turn.ai)을 넣는다.
 *   회차마다: (이어서 고치기면 앞선 지시를 적용한 조문으로) 검증 → 앞선 지시와 합치기(mergeBase) → 요청한 자리로 되돌리기(foldPinned)
 *   → 요청과 다르게 잡은 곳(placeDeviations) → 빠뜨린 서식 더하기(addMissedForms). 마지막 회차로 묶음을 만든다.
 *   엔진에 AI 답을 끼워 넣는 구멍(runAmend의 llm 인자)이 생기면 이 함수는 그것으로 바꾼다.
 */
async function runTurns(c, outDir) {
  const ord = c.base.file ? JSON.parse(fs.readFileSync(path.join(GOLD_DIR, c.base.file), 'utf8')) : await resolveOrdinance(c.base.query);
  const st = structureOrdinance(ord);
  const annexes = c.base.file ? [] : await loadAnnexTables(ord).catch(() => []);
  let base = null; let draft = null; let formTexts = null; let curForms = { labels: [] };
  for (const t of c.turns) {
    const intent = t.intent ?? '';
    const list = t.ai.edits.map(toEdit);
    const wantFormText = asksFormEdit(intent) || !!base?.edits?.some((e) => e?.type === 'form_replace');
    if (wantFormText && !formTexts && !c.base.file && hasFormSource(ord)) formTexts = await loadFormTexts(ord).catch(() => null);
    if (asksFormInsert(intent) && !c.base.file) curForms = await existingFormLabels(ord).catch(() => ({ labels: [], unsure: true }));
    const stNow = base ? structureWith(st, base.edits.map(toEdit)) : st;
    const v = validateAll(stNow, annexes, list, { formLabels: curForms.labels, formTexts });
    draft = { noChange: !v.ok.length && !v.errors.length, failed: !v.ok.length && v.errors.length > 0, summary: '녹화 재생', reason: '', mainPoints: [], addenda: t.ai.addenda?.length ? t.ai.addenda : ['이 조례는 공포한 날부터 시행한다.'], addendaDefault: !t.ai.addenda?.length, edits: v.ok, rejected: v.errors, provider: 'replay', model: '녹화', trustedNames: [] };
    if (base) draft = mergeBase(st, annexes, base, draft, { formLabels: curForms.labels, formTexts, intent });
    const fold = foldPinned(st, (draft.edits ?? []).map(toEdit), intent);
    if (fold.moved.length) {
      const { ok, errors } = validateAll(st, annexes, fold.edits, { formLabels: curForms.labels, formTexts });
      const movedTo = new Set([...fold.moved.flatMap((m) => m.to ?? []), ...(fold.rewritten ?? []).map((r) => r.jo)]);
      const failedMove = errors.filter((x) => movedTo.has(sq(x.edit.target)));
      if (failedMove.length) draft.warnings = [...(draft.warnings ?? []), '요청한 자리로 옮기지 못했습니다'];
      else if (ok.length) { draft = { ...draft, edits: ok, rejected: [...(draft.rejected ?? []), ...errors], failed: false }; draft.warnings = [...(draft.warnings ?? []), ...fold.moved.map((m) => `요청한 자리로 되돌림 — ${m.from}`)]; }
    }
    draft.deviations = placeDeviations(withoutPins(intent), draft.edits);
    if (draft.failed) throw new Error(`수정 지시가 모두 검증에서 거부되어 개정안을 만들지 못했습니다 — ${draft.rejected.map((r) => `${r.edit.target}: ${r.message}`).join(' / ')}`);
    base = { edits: (draft.edits ?? []).map(toEdit), addenda: draft.addenda, reason: draft.reason, summary: draft.summary };
  }
  if (draft.noChange) return { st, draft, pkg: null };
  if (formTexts) addMissedForms(st, annexes, draft, formTexts, { formLabels: curForms.labels, intent: c.turns.at(-1)?.intent ?? '' }); // runAmend처럼 마지막 요청 글을 넘긴다
  const formReps = draft.edits.filter((e) => e.type === 'form_replace');
  const formCheck = formReps.length && formTexts ? checkForms(formReps, formTexts) : null;
  const pkg = await buildAmendPackage(st, draft, outDir, { author: AUTHOR, annexes, formCheck, ...(c.base.file ? { citedByFrom: [] } : {}) });
  return { st, draft, pkg };
}

/** 한글 파일 검사 — 문단·표를 읽어 개정문 줄, 대비표, 별표 표(칸 수·비고 자리)를 본다 */
async function checkHwpx(c, pkg, fails) {
  const add = (detail) => fails.push({ kind: '한글 파일', detail });
  let blocks;
  try { blocks = extractBlocks(pkg.files.hwpx).blocks; } catch (e) { add(`만든 한글 파일을 읽지 못함: ${e.message}`); return; }
  const paras = blocks.filter((b) => b.type === 'para').map((b) => b.text.trim());
  // 개정문 지시문(“…한다.”로 끝나는 줄)은 한글 파일에 문단으로 그대로 있어야 한다
  for (const l of pkg.amendLines.filter((x) => /한다\.$/.test(x))) if (!paras.includes(l.trim())) add(`개정문 줄이 한글 파일에 없음: ${short(l, 80)}`);
  const cmp = blocks.find((b) => b.type === 'table' && b.rows[0]?.length === 2 && /현\s*행/.test(b.rows[0][0].join('')) && /개\s*정\s*안/.test(b.rows[0][1].join('')));
  if (!cmp) add('신ㆍ구조문대비표(현행｜개정안 2칸 표)가 없음');
  const h = c.expect?.hwpx ?? {};
  for (const p of h.paras ?? []) if (!paras.some((x) => x.includes(p))) add(`문단이 없음: ${short(p, 60)}`);
  for (const p of h.notParas ?? []) if (paras.some((x) => x.includes(p))) add(`있으면 안 되는 문단: ${short(p, 60)}`);
  if (h.annex) {
    const a = h.annex;
    const at = blocks.findIndex((b) => b.type === 'para' && b.text.replace(/\s+/g, '').startsWith(`[${a.label}]`.replace(/\s+/g, '')));
    const end = blocks.findIndex((b, i) => i > at && b.type === 'para' && /^신ㆍ구조문대비표/.test(b.text.trim()));
    const part = at < 0 ? [] : blocks.slice(at + 1, end < 0 ? undefined : end);
    const t = part.find((b) => b.type === 'table');
    if (at < 0) add(`별지에 [${a.label}]이(가) 없음`);
    else if (!t) add(`[${a.label}] 아래에 표가 없음`);
    else {
      if (a.cols && t.rows.some((r) => r.length !== a.cols)) add(`[${a.label}] 표 칸 수가 ${a.cols}칸이 아님(${[...new Set(t.rows.map((r) => r.length))].join(', ')}칸)`);
      if (a.rows && t.rows.length !== a.rows) add(`[${a.label}] 표 행 수 ${t.rows.length}행(기대 ${a.rows}행)`);
      const cells = t.rows.flat().map((x) => x.join(' ').trim());
      for (const s of a.noCell ?? []) if (cells.some((x) => x === s || x.startsWith(s + ' '))) add(`[${a.label}] 표 안에 “${s}”이(가) 들어감(표 밖에 있어야 함)`);
      const after = part.slice(part.indexOf(t) + 1).filter((b) => b.type === 'para').map((b) => b.text.trim());
      for (const s of a.notesAfter ?? []) if (!after.some((x) => x.includes(s))) add(`[${a.label}] 표 아래에 “${short(s, 40)}” 문단이 없음`);
      for (const s of a.cellHas ?? []) if (!cells.includes(s)) add(`[${a.label}] 표에 “${s}” 칸이 없음`);
      // 합친 칸이 현행 별표와 같은가 — 한글 파일 표의 칸(tc) 수를 현행 표 짜임의 칸 수와 견준다
      if (a.sameCells) {
        try {
          const ord = await resolveOrdinance(c.base.query);
          const cur = (await loadAnnexTables(ord)).find((x) => x.label === a.label);
          const want = cur?.tables?.[0]?.layout?.cells?.reduce((n, r) => n + r.length, 0);
          const xml = readHwpx(pkg.files.hwpx).entries.filter((e) => /Contents\/section\d+\.xml$/.test(e.name)).map((e) => e.data.toString('utf8')).join('');
          const from = xml.indexOf(`[${a.label}]`);
          const tbl = from < 0 ? null : (xml.slice(from).match(/<hp:tbl\b[\s\S]*?<\/hp:tbl>/) ?? [])[0];
          const got = tbl ? (tbl.match(/<hp:tc\b/g) ?? []).length : null;
          if (want && got !== want) add(`[${a.label}] 합친 칸이 현행과 다름 — 칸 ${got}개(현행 ${want}개)`);
        } catch (e) { add(`[${a.label}] 현행 표 짜임을 읽지 못해 합친 칸을 견주지 못함: ${e.message}`); }
      }
    }
  }
}

/** 별표나 별지 서식을 고치는 사례인가 — 지시(녹화한 AI 답 포함)에 annex_·form_ 갈래가 있다 */
const usesFiles = (c) => [...(c.edits ?? []), ...(c.turns ?? []).flatMap((t) => t.ai?.edits ?? [])].some((e) => /^(?:annex|form)_/.test(e.type ?? ''));

/**
 * 이 자치법규의 별표·서식 파일 가운데 저장본에 없어 받지 못한 것 — 엔진의 읽기(loadAnnexTables, directiveAttachments)는
 * 받지 못한 파일과 첨부 목록을 말없이 지나가므로 여기서 따로 살핀다. 받았는데 읽지 못한 것(unreadable)은 엔진 몫이라 세지 않는다
 */
async function missingFiles(query) {
  const ord = await resolveOrdinance(query);
  const list = await attachmentsOf(ord);
  if (!list.length) return ['첨부 목록'];
  const out = [];
  for (const a of list) if (a.download) { try { await getAnnex(a.download); } catch (e) { if (!e.unreadable) out.push(a.title || '첨부'); } }
  return out;
}

/**
 * 사례 하나 채점 — 실패했는데 별표·서식 파일이 저장본에 없으면 엔진 잘못이 아니므로 ‘건너뜀’(파일이 있는 PC에서는 그대로 실패)
 * @returns { id, status: '통과' | '실패' | '건너뜀', fails: [{ kind, detail }], got }
 */
export async function runCase(c) {
  const r = await gradeCase(c);
  if (r.status !== '실패' || !c.base.query || !usesFiles(c)) return r;
  const miss = await missingFiles(c.base.query);
  return miss.length ? { ...r, status: '건너뜀', fails: [{ kind: '저장본 없음', detail: short(`별표ㆍ서식 파일: ${miss.join(', ')}`) }] } : r;
}

async function gradeCase(c) {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gold-amend-'));
  const fails = [];
  const ex = c.expect ?? {};
  let res;
  try {
    res = c.turns ? await runTurns(c, outDir) : c.base.file ? await runInline(c, outDir) : await runQuery(c, outDir);
  } catch (e) {
    fs.rmSync(outDir, { recursive: true, force: true });
    if (/저장본에 없|네트워크를 쓰지 않습니다|찾지 못했습니다\.$/.test(e.message) && c.base.query) return { id: c.id, status: '건너뜀', fails: [{ kind: '저장본 없음', detail: short(e.message) }], got: null };
    if (ex.error && re(ex.error).test(e.message)) return { id: c.id, status: '통과', fails: [], got: { error: e.message } };
    return { id: c.id, status: '실패', fails: [{ kind: /거부/.test(e.message) ? '거부됨' : '만들지 못함', detail: short(e.message, 300) }], got: { error: e.message } };
  }
  try {
    const { draft, pkg } = res;
    const rejected = (draft.rejected ?? []).map((r) => `${r.edit.type} ${r.edit.target}: ${r.message}`);
    const got = { rejected, deviations: draft.deviations ?? [], amendLines: pkg?.amendLines ?? [], addenda: pkg?.billDoc?.addenda ?? [], compareRows: pkg?.compareRows ?? [], warnings: pkg?.warnings ?? [], notes: [...(pkg?.deptNotes ?? []), ...(pkg?.delegateNotes ?? [])].map((x) => `${x.article ?? ''} ｜ ${x.title}`) };
    if (ex.error) fails.push({ kind: '멈춰야 하는데 만듦', detail: `기대한 멈춤: ${ex.error}` });
    if (ex.rejected?.length) { for (const r of ex.rejected) if (!rejected.some((x) => re(r).test(x))) fails.push({ kind: '거부되어야 하는데 통과', detail: r }); }
    else if (rejected.length && !ex.rejectedOk) fails.push({ kind: '거부됨', detail: short(rejected.join(' / '), 300) });
    if (!pkg) { if (ex.amendLines) fails.push({ kind: '만들지 못함', detail: '고칠 조문이 없다고 끝남' }); return { id: c.id, status: fails.length ? '실패' : '통과', fails, got }; }
    const tr = (x) => (x == null ? x : String(x).trim());
    const diffLines = (wantLines) => {
      const n = Math.max(wantLines.length, got.amendLines.length);
      for (let i = 0; i < n; i++) {
        const want = wantLines[i]; const have = tr(got.amendLines[i]);
        const okLine = Array.isArray(want) ? want.map(tr).includes(have) : tr(want) === have;
        if (!okLine) return `${i + 1}째 줄 — 기대: ${short(Array.isArray(want) ? want[0] : want ?? '(없음)')} ／ 실제: ${short(have ?? '(없음)')}`;
      }
      return null;
    };
    if (ex.amendLines) { const d = diffLines(ex.amendLines); if (d) fails.push({ kind: '개정문 다름', detail: d }); }
    if (ex.amendLinesAny) { const ds = ex.amendLinesAny.map(diffLines); if (ds.every(Boolean)) fails.push({ kind: '개정문 다름', detail: ds[0] }); }
    for (const r of ex.amendHas ?? []) if (!got.amendLines.some((x) => re(r).test(x))) fails.push({ kind: '개정문 다름', detail: `이 줄이 없음: ${r}` });
    for (const r of ex.amendNot ?? []) { const hit = got.amendLines.find((x) => re(r).test(x)); if (hit) fails.push({ kind: '개정문 다름', detail: `있으면 안 되는 줄: ${short(hit, 100)}` }); }
    if (ex.amendOrder) { let at = -1; for (const r of ex.amendOrder) { const i = got.amendLines.findIndex((x, k) => k > at && re(r).test(x)); if (i < 0) { fails.push({ kind: '개정문 다름', detail: `차례가 다르거나 줄이 없음: ${r}` }); break; } at = i; } }
    if (ex.deviations != null && (draft.deviations ?? []).length !== ex.deviations) fails.push({ kind: '요청한 자리와 다름', detail: `요청과 다르게 잡은 곳 ${(draft.deviations ?? []).length}건(기대 ${ex.deviations}건): ${(draft.deviations ?? []).map((d) => `${d.asked}→${d.made.join(',') || '안 고침'}`).join(' / ')}` });
    if (ex.addenda && JSON.stringify(ex.addenda) !== JSON.stringify(got.addenda)) fails.push({ kind: '부칙 다름', detail: `기대: ${short(ex.addenda.join(' ｜ '))} ／ 실제: ${short(got.addenda.join(' ｜ '))}` });
    for (const r of ex.addendaHas ?? []) if (!got.addenda.some((x) => re(r).test(x))) fails.push({ kind: '부칙 다름', detail: `이 줄이 없음: ${r} ／ 실제: ${short(got.addenda.join(' ｜ '))}` });
    const rows = got.compareRows.map((r) => [flat(r[0]), flat(r[1])]);
    if (ex.compare) {
      const want = ex.compare.map((r) => [flat(r[0]), flat(r[1])]);
      const n = Math.max(want.length, rows.length);
      for (let i = 0; i < n; i++) if (JSON.stringify(want[i]) !== JSON.stringify(rows[i])) { fails.push({ kind: '대비표 다름', detail: `${i + 1}째 행 — 기대: ${short(JSON.stringify(want[i] ?? null))} ／ 실제: ${short(JSON.stringify(rows[i] ?? null))}` }); break; }
    }
    for (const h of ex.compareHas ?? []) {
      const hit = rows.some((r) => (h.old == null || r[0].join('\n').includes(dash(h.old))) && (h.new == null || r[1].join('\n').includes(dash(h.new))) && (h.oldRe == null || re(h.oldRe).test(r[0].join('\n'))) && (h.newRe == null || re(h.newRe).test(r[1].join('\n'))));
      if (!hit) fails.push({ kind: '대비표 다름', detail: `이 행이 없음 — 현행 “${short(h.old ?? h.oldRe ?? '', 60)}” ／ 개정안 “${short(h.new ?? h.newRe ?? '', 60)}”` });
    }
    const allRows = rows.map((r) => r[0].join('\n') + '\n' + r[1].join('\n')).join('\n');
    for (const s of ex.compareNot ?? []) if (allRows.includes(s)) fails.push({ kind: '대비표 다름', detail: `있으면 안 되는 글: ${short(s, 60)}` });
    const w = ex.warnings ?? {};
    if (w.none && got.warnings.length) fails.push({ kind: '경고(없어야 함)', detail: short(got.warnings.join(' ／ '), 300) });
    for (const r of w.not ?? []) { const hit = got.warnings.find((x) => re(r).test(x)); if (hit) fails.push({ kind: '경고(없어야 함)', detail: short(hit, 200) }); }
    for (const r of w.has ?? []) if (!got.warnings.some((x) => re(r).test(x))) fails.push({ kind: '경고 빠짐', detail: r });
    const n = ex.notes ?? {};
    if (n.none && got.notes.length) fails.push({ kind: '참고(없어야 함)', detail: short(got.notes.join(' ／ '), 300) });
    for (const r of n.not ?? []) { const hit = got.notes.find((x) => re(r).test(x)); if (hit) fails.push({ kind: '참고(없어야 함)', detail: short(hit, 200) }); }
    for (const r of n.has ?? []) if (!got.notes.some((x) => re(r).test(x))) fails.push({ kind: '참고 빠짐', detail: `${r} ／ 실제: ${short(got.notes.join(' ／ ') || '(없음)', 200)}` });
    if (pkg.files?.hwpx) await checkHwpx(c, pkg, fails);
    return { id: c.id, status: fails.length ? '실패' : '통과', fails, got };
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}
