/**
 * 초안 검사 — 부서가 쓴 조례안이나 의원 발의안(한글 파일)을 올리면 만들지 않고 검사만 한다.
 * 제정안 점검(enact/check.js)과 같은 규칙을 그대로 쓴다: 번호·조 참조·인용 법령과 조문(법제처 원문)·벌칙·과태료·의무 부과의
 * 법률 근거·다른 시·도 조례 문장 그대로 옮김, 그리고 우리 기관에 같은 조례가 이미 있는지.
 *
 *   읽는 곳: 조례안 제명(“…조례안”·“…규칙안”) 다음의 “제1조(…)”부터 “부칙” 앞까지 — 의안 앞장·제정이유·대비표는 건너뛴다
 *   상위법: 조문이 인용한 법률·대통령령·부령 (법제처에서 위임 조항을 모아 보고서 ‘상위법 위임 조항’에)
 *   제정안·전부개정안만 — 일부개정안(개정문·신구조문대비표)은 ③ 의견조회의 의안 대조로 본다
 */
import fs from 'node:fs';
import path from 'node:path';
import { extractBlocks } from '../extract/index.js';
import { collectReferences, tocMatrix, defaultRegions } from './reference.js';
import { checkEnactment } from './check.js';
import { getHome } from '../home.js';
import { renderEnactReport } from '../report/enact-html.js';
import { curlyQuotes, safeFileName } from '../bill/text.js';
import { selfCheck } from './selfcheck.js';
import { fillSelfCheckForm } from '../hwpx/selfcheck-form.js';
import { kstToday } from '../config.js';

const JO = /^제(\d+)조(?:의(\d+))?\s*\(([^)]*)\)\s*/;
// “제7조 삭제”·“제4조 삭제 <2024. 1. 1.>”·“제9조(삭제)” — 번호를 지키려고 둔 삭제 조(35차 1-1)
const JO_DELETED = /^제(\d+)조(?:의(\d+))?\s*(?:\(\s*삭제\s*\)|삭제)\s*(?:<[^>]*>)?\.?$/;
// “제3조부터 제5조까지 삭제”·“제3조의2부터 제3조의4까지 삭제” 한 줄(36차 1-3, 37차 1-3)
const JO_DELETED_RANGE = /^제(\d+)조(?:의(\d+))?부터\s*제(\d+)조(?:의(\d+))?까지\s*삭제\s*(?:<[^>]*>)?\.?$/;
// 제목 괄호 없는 옛 꼴 “제2조 시장은 …” — 다음 차례 번호일 때만 조로 읽는다(“제3조에 따른 …”으로 시작하는 본문 줄과 가르려고, 35차 1-3)
// 번호를 건너뛰어도 “제4조 시장은 … 다.”처럼 주어로 시작해 문장으로 끝나면 조로 읽는다 — 빠진 번호를 바르게 짚으려고(36차 1-5)
const JO_UNTITLED = /^제(\d+)조(?:의(\d+))?\s+(?=\S)/;
// 조 머리 뒤가 “제1항에 따라”·“및 제4조”·“서식에 따라”처럼 참조를 이어 쓴 꼴이면 본문 줄(36차 1-1)
const REF_TAIL = /^(?:제\d+(?:항|호)|각\s*호|및|또는|부터|까지|본문|후단|전단|단서|서식|별표|별지|의\s*규정|에\s*(?:따|의하|규정|해당)|에서|중\s)/;
const SUBJECT_SENTENCE = /^[^\s,]{1,20}(?:은|는)\s.*다\.$/;
// 부칙 머리 — “부칙”·“부 칙 <제 호, …>”·“부칙(제정 2026. . .)”, 머리 뒤에 시행 문장을 바로 이은 꼴도(35차 1-2)
const ADDENDA = /^부\s*칙(?:\s*[<(\[【][^>)\]】]*[>)\]】])?(?:\s+(.+))?$/;
// 머리 뒤가 “제2조의 개정규정은”·“제3조 중”처럼 부칙 조를 가리키는 본문이면 머리가 아니다(“부칙 제1조(시행일) …”은 머리, 36차 1-2)
const ADDENDA_REF = /^제\d+조(?:의\d+)?(?!\s*\()/;
const TITLE =/(조례|규칙)\s*(?:\(\s*안\s*\)|안)$/;
const STATUTE = /「([^」]{2,80}?(?:법|법률|령|시행규칙))」/g;

/** 한글 파일 블록 → 조례안 { title, articles: [{ jo, joSub, title, text }], addenda } — 못 읽으면 오류 */
export function draftFromBlocks(blocks) {
  // 표 안 문단도 줄로 — 조례안 본문을 표 한 칸에 넣은 서식도 있다
  const lines = blocks.flatMap((b) => (b.type === 'para' ? [b.text] : (b.rows ?? []).flat().flat())).map((s) => String(s ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  // 제목 없는 옛 꼴 안(“제1조 이 조례는 …”)도 받는다(37차 1-1)
  let first = lines.findIndex((l) => /^제1조\s*\(/.test(l));
  if (first < 0) first = lines.findIndex((l) => /^제1조\s+\S/.test(l) && !REF_TAIL.test(l.replace(/^제1조\s+/, '')));
  if (first < 0) throw new Error('조례안 본문(“제1조(목적) …”)을 찾지 못했습니다. 제정안·전부개정안 한글 파일인지 확인하세요.');
  const title = lines.slice(0, first).reverse().find((l) => TITLE.test(l) && l.length <= 80);
  if (!title) throw new Error('조례안 제명(“○○ 조례안”)을 찾지 못했습니다.');
  const articles = [], addenda = [];
  let inAddenda = false;
  for (const l of lines.slice(first)) {
    const ad = l.match(ADDENDA);
    if (ad && !(ad[1] && ADDENDA_REF.test(ad[1]))) { inAddenda = true; if (ad[1]) addenda.push(ad[1].trim()); continue; }
    if (inAddenda) { if (/^(?:신ㆍ구조문|신·구조문|제정이유|주요내용|참고사항)/.test(l) || /^\[\s*(?:별표|별지)[^\]]*\]/.test(l)) break; /* 별표·별지 쪽 머리(“[별표 1]”)에서 부칙을 끝냄(전반검토3 Codex 14) */ addenda.push(l); continue; }
    if (/^제\d+(?:장|절)\s/.test(l)) continue; // 장·절 제목
    const del = l.match(JO_DELETED);
    if (del) { articles.push({ jo: +del[1], joSub: del[2] ? +del[2] : 0, title: '삭제', text: '', deleted: true }); continue; }
    const delRange = l.match(JO_DELETED_RANGE);
    if (delRange && !delRange[2] && !delRange[4] && +delRange[1] <= +delRange[3] && +delRange[3] - +delRange[1] < 100) {
      for (let k = +delRange[1]; k <= +delRange[3]; k++) articles.push({ jo: k, joSub: 0, title: '삭제', text: '', deleted: true });
      continue;
    }
    // 가지조 범위는 같은 본조 안에서만
    if (delRange && delRange[2] && delRange[4] && delRange[1] === delRange[3] && +delRange[2] <= +delRange[4] && +delRange[4] - +delRange[2] < 100) {
      for (let k = +delRange[2]; k <= +delRange[4]; k++) articles.push({ jo: +delRange[1], joSub: k, title: '삭제', text: '', deleted: true });
      continue;
    }
    const m = l.match(JO);
    if (m) { articles.push({ jo: +m[1], joSub: m[2] ? +m[2] : 0, title: m[3].trim(), text: l.slice(m[0].length) }); continue; }
    const a = articles.at(-1);
    const u = l.match(JO_UNTITLED);
    const rest = u ? l.slice(u[0].length) : '';
    const next = u && !a ? !u[2] && +u[1] === 1 : u && a && (u[2] ? +u[1] === a.jo && +u[2] === (a.joSub ? a.joSub + 1 : 2) : +u[1] === a.jo + 1);
    const skipped = u && a && !u[2] && +u[1] > a.jo + 1 && SUBJECT_SENTENCE.test(rest);
    if ((next || skipped) && !REF_TAIL.test(rest)) {
      articles.push({ jo: +u[1], joSub: u[2] ? +u[2] : 0, title: '', text: rest, untitled: l }); continue;
    }
    if (a) a.text += (a.text ? '\n' : '') + l;
  }
  // 제목 없는 조로 읽었는데 같은 번호의 조가 뒤에 또 나오면 그 줄은 앞 조의 본문이었다(36차 1-1)
  for (let i = articles.length - 1; i > 0; i--) {
    const u = articles[i];
    if (!u.untitled || !articles.some((b, j) => j > i && b.jo === u.jo && b.joSub === u.joSub)) continue;
    // 받는 조는 앞쪽의 삭제 아닌 조 — 삭제 조에 붙이면 그 줄이 보고서에서 사라진다(37차 1-2)
    const prev = articles.slice(0, i).reverse().find((b) => !b.deleted) ?? articles[i - 1];
    prev.text += (prev.text ? '\n' : '') + u.untitled + (u.text.includes('\n') ? u.text.slice(u.text.indexOf('\n')) : '');
    articles.splice(i, 1);
  }
  for (const a of articles) delete a.untitled;
  if (!articles.length) throw new Error('조문을 읽지 못했습니다.');
  return { title: title.replace(/\s*\(\s*안\s*\)$|안$/, '').trim(), articles, addenda };
}

/**
 * 초안 하나 검사 — 웹과 명령줄이 함께 쓴다.
 * @returns { draft, refs, check, files: { html } }
 */
export async function runDraftCheck({ file, outDir = 'out/inspect', home = getHome(), regions, log = () => {} }) {
  const { blocks } = extractBlocks(file);
  const { draft, refs, check, self } = await inspectDraft(draftFromBlocks(blocks), { home, regions, log });
  fs.mkdirSync(outDir, { recursive: true });
  const base = path.join(outDir, `${safeFileName(draft.title)}안`);
  const files = { html: `${base}_검사.html`, checklist: `${base}_자가진단체크리스트.hwpx`, source: path.basename(file) };
  const [y, m, d] = kstToday().split('-').map(Number);
  fillSelfCheckForm(files.checklist, self, { date: `${y}. ${m}. ${d}.` });
  const purpose = draft.articles.find((a) => /목적/.test(a.title))?.text ?? '';
  fs.writeFileSync(files.html, renderEnactReport({ name: draft.title, purpose, refs, draft, check, lines: [], matrix: tocMatrix(refs.similar), files, inspect: true, self }));
  return { draft, refs, check, self, files };
}

/**
 * 읽은 조례안 하나를 규칙으로 점검 — 파일을 쓰지 않고 AI도 부르지 않는다. runDraftCheck와 MCP 조례안 점검(src/mcp/draft-check.js)이 함께 쓴다.
 * @param read draftFromBlocks 결과 { title, articles, addenda }
 * @returns { draft, refs, check, self }
 */
export async function inspectDraft(read, { home = getHome(), regions, log = () => {} } = {}) {
  const draft = {
    title: read.title,
    articles: read.articles.map((a) => ({ ...a, title: curlyQuotes(a.title), text: curlyQuotes(a.text), basis: [] })),
    addenda: read.addenda.map(curlyQuotes),
    reason: '', mainPoints: [], notes: '', source: 'file',
  };
  log(`읽은 조례안: 「${draft.title}」 ${draft.articles.length}개 조`);
  const laws = [...new Set(draft.articles.flatMap((a) => [...a.text.matchAll(STATUTE)].map((m) => m[1].replace(/\s+/g, ' ').trim())))];
  log(`근거 수집: 인용한 법령 ${laws.length}종의 위임 조항 · 우리 기관 같은 조례 · 다른 시·도 같은 주제 조례…`);
  const refs = await collectReferences({ name: draft.title, laws, regions: regions ?? defaultRegions(home), home });
  refs.warnings.forEach((w) => log(`※ ${w}`));
  refs.cited = laws; // 보고서: 인용은 했는데 조회 못 한 것과 아예 인용하지 않은 것을 가른다(34차 2-5)
  if (refs.existing) log(`※ ${home.org}에 ${refs.existingSame ? '같은 이름의' : '비슷한'} 조례가 이미 있습니다: ${refs.existing.join(', ')}`);
  log('점검: 번호·참조·인용 법령과 조문·위임 근거·문장 중복…');
  const check = await checkEnactment(draft, refs);
  log(`  오류 ${check.summary.errors} · 확인할 것 ${check.summary.warnings}`);
  // 필수 위임조례 자가진단 — 대전 법무담당관-2411 체크리스트 항목을 같은 근거(상위법 위임 조항)로 보고 서식에 채운다
  const self = selfCheck(draft, refs);
  log(`자가진단 체크리스트: 자동 판정 ${self.items.filter((x) => x.answer).length}개 항목 · 고칠 것 ${self.items.filter((x) => x.ok === false).length} · 담당자 확인 ${self.items.filter((x) => !x.answer).length}`);
  return { draft, refs, check, self };
}
