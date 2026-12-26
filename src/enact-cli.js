/**
 * 조례 제정안 만들기
 *   node src/cli.js enact "<조례 제명>" --purpose "제정 목적" [--law "평생교육법 제16조"]... [--regions 서울,세종,충남] [--out 폴더]
 *
 *   --law      상위법(여러 번 가능). 조를 적으면 그 조를, 안 적으면 그 법에서 “조례로 정한다”류 위임 조항을 모두 찾는다
 *   --regions  유사 조례를 찾을 시·도 (기본: 우리 시·도를 뺀 전국 광역 15곳)
 *   우리 기관은 설정(author.json) 또는 --org "경기도 수원시"
 * 결과: <제명>안.hwpx(조례안), 같은 이름의 .html(근거·유사 조례 비교·점검), 콘솔 요약
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadEnv } from './config.js';
import { llmFromEnv } from './llm/index.js';
import { aiStartLine, aiSourceTag, isAiDraft, AI_NOTE_HWPX } from './llm/replay.js';
import { collectReferences, tocMatrix, defaultRegions } from './enact/reference.js';
import { getHome } from './home.js';
import { findLocalRules } from './procedure/local-rules.js';
import { loadOrgProcedure } from './procedure/org-rules.js';
import { draftEnactment } from './enact/draft.js';
import { checkEnactment } from './enact/check.js';
import { enactAnnexPages } from './enact/annex-pages.js';
import { writeEnactHwpx, billCover, upperLawNames } from './hwpx/amend-doc.js';
import { loadAuthor } from './opinion/index.js';
import { procedureFor, NEED_LABEL, shownSteps } from './procedure/index.js';
import { buildNotice, submitterOf, validNoticeDate, councilLabel, daejeonSheet, hasRelatedLaws } from './notice/index.js';
import { relatedOrNames } from './notice/related.js';
import { writeDaejeonNoticeHwpx } from './hwpx/daejeon-notice.js';
import { writeOrgNoticeHwpx } from './hwpx/org-notice.js';
import { renderEnactReport } from './report/enact-html.js';
import { curlyQuotes, safeFileName } from './bill/text.js';
import { addendaForKind, numberAddenda } from './ordinance/render.js';

const safe = safeFileName;

/** 점검에서 구조화한 조문 → 한글 문서 줄 (조 머리 줄 + 들여쓴 항·호·목 — 개정안과 같은 깊이 규칙: 조 아래 첫 단계는 두 칸, 한 단계 내려갈 때마다 두 칸 더) */
export function enactLines(draft, parsed) {
  const lines = [];
  draft.articles.forEach((a, i) => {
    const units = parsed[i].units;
    const head = units[0];
    const rest = units.slice(1);
    let first = `제${a.jo}조(${a.title})${head.text ? ' ' + head.text : ''}`;
    if (!head.text && rest[0]?.level === 'hang') first += ` ${rest.shift().lead} ${units[1].text}`;
    lines.push(first);
    const top = units.some((u) => u.level === 'hang') ? 1 : 2;
    const depth = (level) => ({ jo: 0, hang: 1, ho: 2, mok: 3 }[level] ?? 1);
    for (const u of rest) lines.push(`${'  '.repeat(Math.max(1, depth(u.level) - top + 1))}${u.lead} ${u.text}`);
  });
  return lines;
}

/**
 * AI가 쓴 초안 글 맞추기 — 곧은따옴표((이하 "시"라 한다))는 조문 표기 “시”로, 규칙의 부칙은 “이 규칙은 …”으로.
 * 점검·한글 파일·보고서·입법예고문이 모두 이 글을 쓴다. (AI에 보내는 글은 그대로)
 */
export function tidyEnactDraft(draft) {
  return {
    ...draft,
    articles: draft.articles.map((a) => ({ ...a, title: curlyQuotes(a.title), text: curlyQuotes(a.text) })),
    addenda: numberAddenda(addendaForKind((draft.addenda ?? []).map(curlyQuotes), /규칙$/.test(draft.title) ? '규칙' : '조례')),
    reason: curlyQuotes(draft.reason),
    mainPoints: (draft.mainPoints ?? []).map(curlyQuotes),
  };
}

/**
 * 제정안(또는 전부개정안)에서 파일을 쓰지 않는 부분 — 의안 앞장·안·절차 안내·입법예고문 내용. AI는 부르지 않는다(조문은 받은 것 그대로).
 * 웹·명령줄의 제정안 만들기(runEnact)와 MCP 도구(src/mcp/enact.js)가 함께 쓴다.
 *   full: 전부개정안 — 제목 “○○ 조례 전부개정조례안”, 안 첫 줄 “○○ 조례 전부를 다음과 같이 개정한다.”, 예고·앞장은 개정 꼴(대비표 없음)
 *   refsLaws: 근거로 모은 상위법(collectReferences의 laws) — 관계법령 발췌에 쓴다. lookup을 주지 않으면 이것만 보고 새로 조회하지 않는다
 */
export async function composeEnactPackage({ draft, lines, home = getHome(), author = loadAuthor(), noticeDate = null, refsLaws = [], existing = [], full = false, lookup = null }) {
  const kind = /규칙$/.test(draft.title) ? '규칙' : '조례';
  const mode = full ? 'amend' : 'enact';
  const title = full ? `${draft.title} 전부개정${kind}안` : `${draft.title}안`;
  let review = !full && existing.length ? '_검토필요' : '';
  const local = await findLocalRules(home.org).catch(() => null);
  // 절차 단계의 낱말 검사는 조문(본문·부칙 — 부칙은 권리 제한 판단에서 뺌)으로 — AI 메모(notes)는 부정문을 뺀 뒤 비용·부패유발·예고 분야 판단에만 (procedure/index.js)
  const procedure = procedureFor({ kind, mode, org: home.org, text: lines.join('\n'), addenda: (draft.addenda ?? []).join('\n'), reason: draft.reason, summary: draft.notes, local, orgRules: loadOrgProcedure(home.org) });
  const notice = buildNotice({ lawName: draft.title, billTitle: title, mode, attachCompare: false, kind, org: home.org, reason: draft.reason, mainPoints: draft.mainPoints, author, noticeDate, local, regulation: procedure.flags.regulation });
  // 한글 파일 맨 앞 “의안 앞장”(심의회 의안 꼴) — 제정이유·주요내용은 입법예고문과 같은 값, 관계법령은 근거로 받은 상위법과 조문이 인용한 법령
  const coverLaws = [...refsLaws.map((l) => l.name), ...upperLawNames(lines)];
  const cover = billCover({ mode, reason: draft.reason, mainPoints: draft.mainPoints, cost: procedure.flags.cost, submitter: submitterOf(home.org, notice), council: !!notice?.council, period: { start: notice.start, end: notice.deadline } /* 24차 L15 */, year: notice.year, regs: kind === '규칙', laws: coverLaws, note: review ? `같은 주제의 현행 조례 있음(${existing.map((n) => `「${n}」`).join(', ')}) — 제정이 아니라 개정·전부개정인지 확인` : '' });
  const annex = enactAnnexPages(lines, { annexes: draft.annexes, forms: draft.forms, lawName: draft.newTitle || draft.title });
  // 조문이 인용한 별표·서식을 내용 없이 빈 쪽으로 두면 그대로 결재본이 되지 않게(전반검토3 Codex 5)
  if (annex.empty.length) review = '_검토필요';
  const billDoc = {
    title, numberLine: `${(home.ordPrefix ?? home.org).replace(/\s+/g, '')}${kind} 제        호`,
    lines: full ? [`${draft.title} 전부를 다음과 같이 개정한다.`, ...lines] : lines, addenda: draft.addenda,
    // 개정문 다음 줄에 제명(새 이름이 있으면 새 이름) — 시·군 전부개정안 서식
    ...(full ? { firstIsHead: true, nameLine: draft.newTitle || draft.title } : {}),
    // 조문이 인용한 별표ㆍ별지 쪽 — 내용을 받지 않은 것은 빈 쪽으로 두고 알린다(src/enact/annex-pages.js)
    annexPages: annex.pages,
  };
  let sheet = null, related = [];
  // 대전광역시 본청은 본청 서식(공고문 상자 + 의안 + 안 + 관계법령)으로 한 파일에 — 나머지 기관은 공통 틀 그대로
  if (notice.format === 'daejeon' || hasRelatedLaws(home.org, notice)) {
    const names = [...new Set(coverLaws)];
    if (notice.format === 'daejeon') sheet = daejeonSheet({ mode, kind, reason: draft.reason, mainPoints: draft.mainPoints, laws: names, cost: procedure.flags.cost, regulation: procedure.flags.regulation ?? procedure.flags.penalty, compare: false, submitter: submitterOf(home.org, notice), year: notice.year, month: notice.month });
    // 관계법령 발췌: 근거로 받아 둔 상위법 조문 가운데 지정했거나 조례에 맡긴 조, 그리고 초안이 인용한 조
    const given = refsLaws.flatMap((l) => l.provisions.filter((p) => p.asked || p.role === 'delegation').map((p) => ({ law: l.name, label: p.label, title: p.title, text: p.text })));
    const have = new Map(refsLaws.map((l) => [l.name.replace(/\s+/g, ''), { name: l.name, articles: l.provisions }]));
    // 발췌를 만들지 못하면 관계법령을 말없이 빼지 않고 법령 이름만 싣고 확인 표시
    related = await relatedOrNames(names, lines, { given, lookup: lookup ?? (async (n) => have.get(n.replace(/\s+/g, '')) ?? null) });
  }
  return { title, org: home.org, kind, review, procedure, notice, cover, billDoc, sheet, related, annexNotes: annex.notes, annexEmpty: annex.empty, aiDraft: isAiDraft(draft) };
}

/** composeEnactPackage 결과 → 한글 파일 둘(안, 입법예고문) */
export function writeEnactPackageHwpx(pkg, billFile, noticeFile) {
  // AI가 쓴 초안이면 개정안과 같이 빨간 굵은 표시 줄 한 줄(2026. 12. 14.) — MCP처럼 사용자 쪽 AI가 준 조문(provider 없음)에는 붙이지 않는다
  // pkg.draft만 넘긴 호출도 표시가 빠지지 않게(개정안과 같은 판단, 2026. 12. 15.)
  const aiNote = (pkg.aiDraft ?? isAiDraft(pkg.draft)) ? AI_NOTE_HWPX : null;
  // 앞장은 fitCover로 1쪽에 맞춘 뒤 표시 줄을 더하므로 1~2줄 넘칠 수 있다 — 표시 줄은 담당자가 보내기 전에 지우는 줄이라 지우면 1쪽으로 돌아온다(의도)
  const cover = aiNote && pkg.cover ? { ...pkg.cover, blocks: [{ style: 'warn', text: aiNote }, ...pkg.cover.blocks], lines: [aiNote, ...pkg.cover.lines] } : pkg.cover;
  writeEnactHwpx(billFile, { ...pkg.billDoc, cover });
  if (pkg.notice.format === 'daejeon') writeDaejeonNoticeHwpx(noticeFile, pkg.notice, { type: 'enact', doc: pkg.billDoc, sheet: pkg.sheet, related: pkg.related, aiNote });
  else writeOrgNoticeHwpx(noticeFile, pkg.notice, { org: pkg.org, type: 'enact', doc: pkg.billDoc, related: pkg.related, aiNote });
}

/**
 * 제정안 한 번 — 명령줄과 웹이 함께 쓴다.
 * @returns { refs, draft, check, lines, files: { hwpx, html } }
 */
export async function runEnact({ name, purpose, laws = [], regions, outDir = 'out/enact', author = loadAuthor(), noticeDate = null, home = getHome(), log = () => {} }) {
  regions ??= defaultRegions(home);
  const llm = llmFromEnv();
  if (!llm) throw new Error('LLM이 설정되지 않았습니다 (.env에 ANTHROPIC_API_KEY 또는 LLM_PROVIDER).');
  log(`우리 기관: ${home.org}`);
  log(`근거 수집: 상위법 위임 조항 · 시·도 ${regions.length}곳의 유사 조례…`);
  const refs = await collectReferences({ name, laws, regions, home });
  log(`  위임·지정 조항 ${refs.laws.reduce((n, l) => n + l.provisions.length, 0)}개, 유사 조례 ${refs.similar.length}건 (${refs.similar.map((s) => s.region).join(', ') || '없음'})`);
  refs.warnings.forEach((w) => log(`※ ${w}`));
  if (refs.existing) log(refs.existingSame
    ? `※ ${home.org}에 같은 이름의 조례가 이미 있습니다: ${refs.existing.join(', ')} — 새로 제정할 것이 아니라 개정·전부개정 대상입니다`
    : `※ ${home.org}에 비슷한 조례가 이미 있습니다: ${refs.existing.join(', ')} — 제정이 아니라 개정일 수 있습니다`);
  log(aiStartLine('초안 작성', llm));
  const draft = tidyEnactDraft(await draftEnactment({ name, purpose }, refs, llm));
  { const src = aiSourceTag(draft, llm); log(`  ${draft.articles.length}개 조${src ? ` (${src})` : ''}`); }
  log('점검: 번호·참조·인용 법령·위임 근거·문장 중복…');
  const check = await checkEnactment(draft, refs);
  log(`  오류 ${check.summary.errors} · 확인할 것 ${check.summary.warnings}`);
  const lines = enactLines(draft, check.parsed);
  log(`절차 근거: ${home.org} 자치법규(입법예고·비용추계·심의회 등) 찾는 중…`);
  // 같은 주제의 현행 조례가 있으면 결재본으로 바로 쓰지 않게 파일 이름·앞장에 표시(24차 L1) — review
  const pkg = await composeEnactPackage({ draft, lines, home, author, noticeDate, refsLaws: refs.laws, existing: refs.existing ?? [] });
  const { title, review, procedure, notice } = pkg;
  if (pkg.annexEmpty?.length) {
    check.issues.push({ level: 'warn', title: `조문이 인용한 ${pkg.annexEmpty.join(', ')}의 내용이 없습니다 — 제목과 빈 칸만 둔 쪽을 붙였으니 한글에서 채운 뒤 결재하세요`, detail: null, article: null });
    check.summary.warnings += 1;
  }
  fs.mkdirSync(outDir, { recursive: true });
  const base = path.join(outDir, safe(title) + review);
  const files = { hwpx: base + '.hwpx', html: base + '.html', notice: path.join(outDir, safe(notice.title) + review + '.hwpx') };
  writeEnactPackageHwpx(pkg, files.hwpx, files.notice);
  const f = procedure.flags;
  log(`절차 안내 ${notice.council ? '의회 소관 — ' : ''}${shownSteps(procedure, notice.council).length}단계${f.cost ? ' · 비용추계 확인' : ''}${f.regulation ? ' · 규제 심사 확인' : ''} · 입법예고문 초안 작성`);
  fs.writeFileSync(files.html, renderEnactReport({ name, purpose, refs, draft, check, lines, matrix: tocMatrix(refs.similar), files, procedure, notice }));
  return { refs, draft, check, lines, files, procedure, notice };
}

export async function main(argv) {
  loadEnv();
  const USAGE = '사용법: node src/cli.js enact "<조례 제명>" --purpose "제정 목적" [--law "법령명 제N조"]... [--regions 서울,세종]';
  // 값이 없거나 모르는 옵션을 제명에 붙인 채 진행하지 않는다(2026. 12. 23., amend와 같게)
  const opts = (name) => { const out = []; for (let i = argv.indexOf(name); i >= 0; i = argv.indexOf(name)) { if (argv[i + 1] == null || argv[i + 1].startsWith('--')) { console.error(`${name} 뒤에 값을 적어 주세요 — ${USAGE}`); process.exit(2); } out.push(argv.splice(i, 2)[1]); } return out; };
  const purpose = opts('--purpose')[0] ?? '';
  const laws = opts('--law');
  const regions = opts('--regions')[0]?.split(/[,\s]+/).filter(Boolean);
  const outDir = opts('--out')[0] ?? 'out/enact';
  const noticeDate = opts('--notice-date')[0] ?? null;
  const odd = argv.find((x) => x.startsWith('--'));
  if (odd) { console.error(`모르는 옵션입니다: ${odd} — ${USAGE}`); process.exit(2); }
  const name = argv.join(' ').trim().replace(/안$/, '');
  if (!name || !purpose) { console.error(USAGE); process.exit(2); }
  if (noticeDate != null && !validNoticeDate(noticeDate)) { console.error(`--notice-date “${noticeDate}”를 날짜로 읽지 못했습니다 — 2026-10-16처럼 YYYY-MM-DD로 쓰세요`); process.exitCode = 2; return; }

  console.log(`■ ${name} 제정안`);
  let res;
  try { res = await runEnact({ name, purpose, laws, regions, outDir, noticeDate, log: (m) => console.log('  ' + m) }); }
  catch (e) { console.error(e.message); process.exitCode = 2; return; }
  const { draft, check, files } = res;

  console.log('\n[조문 체계]');
  draft.articles.forEach((a) => console.log(`  제${a.jo}조(${a.title})${a.basis.length ? '  ← ' + a.basis.join(',') : ''}`));
  const s = check.summary;
  console.log(`\n[점검] 조 ${s.articles}개 · 오류 ${s.errors} · 확인할 것 ${s.warnings} · 참고 ${s.infos}`);
  check.issues.filter((x) => x.level !== 'info').forEach((x) => console.log(`  ${x.level === 'error' ? '✗' : '⚠'} ${x.article ? x.article + ' ' : ''}${x.title}${x.detail ? ' — ' + x.detail : ''}`));
  if (draft.notes) console.log(`\n[AI가 남긴 확인 사항] ${draft.notes}`);
  console.log(`\n[절차]${res.notice.council ? ` ${councilLabel(res.notice.council)}` : ''}`); shownSteps(res.procedure, res.notice.council).forEach((x, i) => console.log(`  ${i + 1}. ${x.title} (${NEED_LABEL[x.need]})`));
  console.log(`\n한글: ${path.resolve(files.hwpx)}\n입법예고문: ${path.resolve(files.notice)}\n보고서: ${path.resolve(files.html)}`);
}
