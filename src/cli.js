#!/usr/bin/env node
/**
 * 사용법
 *   node src/cli.js <파일 또는 폴더> [--html 보고서.html] [--json] [--impact [city|all]] [--amend] [--opinion [폴더]] [--no-llm]
 *   node src/cli.js amend <조례> --intent "…"        조례 정비안 (amend-cli.js)
 *   node src/cli.js enact "<제명>" --purpose "…"     조례 제정안 (enact-cli.js)
 *   node src/cli.js inspect <조례안.hwpx>              올린 초안 검사 — 만들지 않고 제정안 점검 규칙으로 (enact/inspect.js)
 *   node src/cli.js delegation <목록.xlsx>            자치법규 위임사항 통보 검토 (delegation/)
 *   node src/cli.js delegate "<상위법>" [--at 제11조] [--out 폴더]  조례 만들기 도우미 — 상위법이 맡긴 조례의 뼈대 초안 (delegate/)
 *   node src/cli.js selfcheck-all [--org "기관"]       필수 위임조례 자가진단 — 지금 자치법규 전체의 후보 목록 (enact/selfcheck-all.js)
 *   npm start                                        웹 화면 (server.js)
 * 폴더를 주면 하위의 .hwpx/.hwp 중 신구조문대비표가 있는 파일만 골라 분석한다.
 * --impact: 법제처 API로 개정 대상 법령을 인용한 우리 기관(설정 또는 --org) 조례·규칙을 찾아 영향 정도를 매긴다 (LAW_OC 필요).
 *           all = 본청 + 소속 시·군·구(기본), city = 우리 기관만.
 * --org "경기도 수원시"  우리 기관을 이번 실행에만 바꾼다 (기본: author.json의 jurisdiction — 명령줄·setup용, 화면은 각자 브라우저에 저장 — 없으면 대전광역시)
 *           의견조회 공문은 자치구에도 가고 자치구 조례가 같은 법을 따로 인용하는 경우가 많아 기본은 전체다.
 */
import path from 'node:path';
import { describeOp } from './bill/amend-text.js';
import { describeChange } from './bill/compare-table.js';
import { locKey } from './bill/location.js';
import { citeLocText } from './impact/assess.js';
import { runReview } from './pipeline/review.js';
import { loadEnv } from './config.js';

// 없는 파일·없는 하위 명령에 Node 영문 스택 대신 한국어 한 줄과 종료 코드 1(31차)
const fail = (e) => {
  console.error(e?.code === 'ENOENT'
    ? `파일이나 폴더를 찾지 못했습니다: ${e.path ?? ''} — 경로를 확인하세요 (하위 명령은 amend·enact·inspect·selfcheck-all·delegation·delegate)`
    : `오류: ${e?.message ?? e}`);
  process.exit(1);
};
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);

loadEnv();

// --org "경기도 수원시": 우리 기관을 이번 실행에만 바꾼다 (모든 하위 명령 공통, 설정 파일은 그대로)
{
  const i = process.argv.indexOf('--org');
  if (i > 1) {
    const [, org] = process.argv.splice(i, 2);
    const { resolveHome } = await import('./home.js');
    try { process.env.JURISDICTION = resolveHome(org).org; } catch (e) { console.error(e.message); process.exit(2); }
  }
}

// 하위 명령: 조례 정비안(amend) · 제정안(enact) 만들기
if (process.argv[2] === 'amend' || process.argv[2] === 'enact') {
  const { main } = await import(process.argv[2] === 'amend' ? './amend-cli.js' : './enact-cli.js');
  await main(process.argv.slice(3));
  // 바로 process.exit하면 Windows Node가 닫히는 중인 fetch 연결에서 비정상 종료한다 — 한 틱 쉬고 끝낸다
  setTimeout(() => process.exit(process.exitCode ?? 0), 50);
  await new Promise(() => {});
}

// 하위 명령: 부서 초안·의원 발의안 검사 (제정안·전부개정안)
if (process.argv[2] === 'inspect') {
  const file = process.argv[3];
  if (!file) { console.error('사용법: node src/cli.js inspect <조례안.hwpx|.hwp> [--org "기관"]'); process.exit(2); }
  const { runDraftCheck } = await import('./enact/inspect.js');
  try {
    const { check, files } = await runDraftCheck({ file, log: (m) => console.log('  ' + m) });
    console.log('');
    check.issues.filter((x) => x.level !== 'info').forEach((x) => console.log(`  ${x.level === 'error' ? '✗' : '⚠'} ${x.article ? x.article + ' ' : ''}${x.title}${x.detail ? ' — ' + x.detail : ''}`));
    console.log(`\n보고서: ${path.resolve(files.html)}`);
  } catch (e) { console.error(e.code === 'ENOENT' ? `파일을 찾지 못했습니다: ${e.path ?? ''} — 경로를 확인하세요` : e.message); process.exitCode = 2; }
  setTimeout(() => process.exit(process.exitCode ?? 0), 50);
  await new Promise(() => {});
}

// 하위 명령: 필수 위임조례 자가진단을 우리 기관 자치법규 전체에 (후보 목록)
if (process.argv[2] === 'selfcheck-all') {
  const { runSelfCheckAll } = await import('./enact/selfcheck-all.js');
  const { ITEMS } = await import('./enact/selfcheck.js');
  const { result: r, file } = await runSelfCheckAll({ log: (m) => console.log('  ' + m) });
  console.log(`\n${r.org}: 자치법규 ${r.total}건 중 위임 근거를 인용한 ${r.delegated}건, 후보가 나온 ${r.ordinances.length}건`);
  for (const it of ITEMS) if (r.counts[it.no]) console.log(`  ${it.no}. ${it.title} — ${r.counts[it.no]}건`);
  console.log(`\n보고서: ${path.resolve(file)}`);
  setTimeout(() => process.exit(process.exitCode ?? 0), 50);
  await new Promise(() => {});
}

// 하위 명령: 조례 만들기 도우미 — 상위법이 맡긴 일, 다른 지자체 조례, 뼈대 초안 한글 파일, 점검 (AI 쓰지 않음)
if (process.argv[2] === 'delegate') {
  const rest = process.argv.slice(3);
  const take = (f) => { const i = rest.indexOf(f); if (i < 0) return null; const v = rest[i + 1]; rest.splice(i, 2); return v ?? null; };
  const at = take('--at'), outDir = take('--out') ?? 'out/delegate';
  const law = rest.join(' ').trim();
  if (!law) { console.error('사용법: node src/cli.js delegate "<상위법 이름>" [--at 제11조] [--out 폴더] [--org "기관"]'); process.exit(2); }
  const { runDelegateKit } = await import('./delegate/index.js');
  try {
    const { kit, files } = await runDelegateKit({ law, at, outDir, log: (m) => console.log('  ' + m) });
    console.log('');
    if (kit.noDelegation) console.log(`  ${kit.mandate.note}`);
    else {
      console.log(`  ${kit.mandate.summary}`);
      console.log(`  ${kit.peers.message}`);
      console.log(`  초안 「${kit.draft.title}」안 ${kit.draft.articles.length}개 조 · 맡긴 일 ${kit.cover.filter((c) => c.cover).map((c) => `${c.at} ${c.cover}`).join(', ')} · 점검 오류 ${kit.check.summary.errors} · 확인할 것 ${kit.check.summary.warnings}`);
      console.log(`\n한글 파일: ${path.resolve(files.hwpx)}\n입법예고문: ${path.resolve(files.notice)}`);
    }
    console.log(`보고서: ${path.resolve(files.html)}`);
  } catch (e) { console.error(e.message); process.exitCode = 2; }
  setTimeout(() => process.exit(process.exitCode ?? 0), 50);
  await new Promise(() => {});
}

// 하위 명령: 자치법규 위임사항 통보 목록(엑셀) 검토
if (process.argv[2] === 'delegation') {
  const file = process.argv[3];
  if (!file) { console.error('사용법: node src/cli.js delegation <위임사항 통보 목록.xlsx> [--org "기관"]'); process.exit(2); }
  const { runDelegation } = await import('./delegation/index.js');
  try {
    const { result, files } = await runDelegation({ file, log: (m) => console.log('  ' + m) });
    console.log('');
    for (const x of result.items) console.log(`  ${x.no}. 「${x.law}」 ${x.article} — ${x.verdict}${x.dday != null ? ` (${x.dday >= 0 ? `D-${x.dday}` : `시행 ${-x.dday}일 지남`})` : ''}\n     ${x.why}${x.action?.name ? `\n     → ${x.action.type === 'enact' ? '제정안' : '개정'}: ${x.action.name}` : ''}`);
    console.log(`\n보고서: ${path.resolve(files.html)}`);
  } catch (e) { console.error(e.code === 'ENOENT' ? `파일을 찾지 못했습니다: ${e.path ?? ''} — 경로를 확인하세요` : e.message); process.exitCode = 2; }
  setTimeout(() => process.exit(process.exitCode ?? 0), 50);
  await new Promise(() => {});
}

const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return null; args.splice(i, 1); return true; };
// 값을 받는 옵션 — 값이 없거나(마지막 인자) 다음이 다른 옵션(--json)이면 값으로 읽지 않고 사용법을 알린다
const opt = (name, usage) => {
  const i = args.indexOf(name);
  if (i < 0) return null;
  const v = args[i + 1];
  if (v == null || v.startsWith('--')) { console.error(usage); process.exit(2); }
  return args.splice(i, 2)[1];
};
const htmlOut = opt('--html', '--html 뒤에 보고서 파일 이름을 적으세요 (예: node src/cli.js 의안.hwpx --html out.html)');
const asJson = flag('--json');
const noLlm = flag('--no-llm');
const amendFlag = flag('--amend'); // 영향 높음·중간 조례의 정비 판단·정비안 (--impact 필요)
let impactScope = null;
{
  const i = args.indexOf('--impact');
  if (i >= 0) {
    impactScope = ['city', 'all'].includes(args[i + 1]) ? args[i + 1] : 'all';
    args.splice(i, ['city', 'all'].includes(args[i + 1]) ? 2 : 1);
  }
}
let opinionDir = null;
{
  const i = args.indexOf('--opinion');
  if (i >= 0) {
    const next = args[i + 1];
    const hasDir = next && !next.startsWith('--') && i + 2 < args.length; // 마지막 인자는 분석 대상
    opinionDir = hasDir ? next : 'out/opinions';
    args.splice(i, hasDir ? 2 : 1);
  }
}
const target = args[0];
if (!target) { console.error('사용법: node src/cli.js <파일|폴더> [--html out.html] [--json] [--impact [city|all]] [--amend] [--opinion [폴더]]'); process.exit(2); }
if (amendFlag && !impactScope) console.error('※ --amend는 --impact와 함께 써야 합니다');

const results = await runReview({
  target, impact: impactScope, amend: amendFlag, opinionDir, useLlm: !noLlm, htmlOut,
  log: (m) => process.stderr.write(m + '\n'),
});

const LEVEL = { high: '높음', medium: '중간', low: '낮음', none: '무관' };

if (asJson) {
  console.log(JSON.stringify(results.map(({ file, format, bill, amend, check, impact }) => ({ file, format, lawName: bill.lawName, ops: amend.ops, issues: check.issues, summary: check.summary, impact })), null, 2));
} else {
  // 개정 지시 줄은 대조 결과를 말로 — ✗·⚠는 아래 문제 줄에만 써서 “오류 N · 경고 N”과 줄 수가 맞게
  // (지시가 대비표와 다르면 그 내용이 문제 줄에도 오류로 한 번 나온다)
  const opMark = { ok: '✓ 일치', error: '≠ 불일치', warn: '△ 확인', unverifiable: '· 대조불가', pending: '? 대기' };
  for (const r of results) {
    const s = r.check.summary;
    console.log(`\n■ ${r.bill.lawName ?? r.file}  [${r.format}${s.mode === 'guideline' ? ', 지침형' : ''}]`);
    const opsBad = r.check.opStatus.filter((x) => x.status === 'error').length;
    console.log(`  개정 지시 ${s.ops}건 (일치 ${s.opsOk}${opsBad ? `, 불일치 ${opsBad}` : ''}, 대조불가 ${s.opsUnverifiable}) · 대비표 변경 ${s.changes}건 · 오류 ${s.errors} · 경고 ${s.warnings}`);
    r.amend.ops.forEach((op, i) => {
      const st = r.check.opStatus[i];
      console.log(`   ${opMark[st.status]} ${describeOp(op)}${st.notes.length ? '  — ' + st.notes.join('; ') : ''}`);
    });
    if (s.mode === 'guideline') r.table.changes.forEach((c) => console.log(`   · ${describeChange(c)}`));
    for (const x of r.check.issues) console.log(`   ${x.level === 'error' ? '✗' : x.level === 'warn' ? '⚠' : '·'} ${x.title}${x.detail ? ' — ' + x.detail : ''}`);
    const opn = r.opinion;
    if (opn) {
      if (opn.ai?.summary) console.log(`  [AI 요약] ${opn.ai.summary}${opn.ai.departments?.length ? ` (검토 분야: ${opn.ai.departments.join(', ')})` : ''}`);
      if (opn.ai?.error) console.log(`  [AI 의견] 실패: ${opn.ai.error}`);
      if (opn.error) console.log(`  [검토의견] 작성 실패: ${opn.error}`);
      else if (opn.skipped) console.log(`  [검토의견] ${opn.skipped}`);
      else {
        console.log(`  [검토의견] ${opn.rows.length}건 → ${opn.file}  (서식: ${opn.form})`);
        for (const x of opn.rows) console.log(`   ▷ [${x.kind}${x.category ? '·' + x.category : ''}] ${x.label}: ${x.reason.split('\n')[0]}`);
      }
      for (const x of opn.notes) console.log(`   ▷ [참고] ${x.label}: ${x.reason}`);
    }
    const im = r.impact;
    if (im) {
      if (im.error) { console.log(`  [영향] 조회 실패: ${im.error}`); continue; }
      console.log(`  [영향] 본문검색 후보 ${im.candidates}건 중 실제 인용 ${im.ordinances.length}건`);
      for (const e of im.errors ?? []) console.log(`   ⚠ 조회 실패(영향 판단에서 빠짐): ${e}`);
      for (const o of im.ordinances) {
        console.log(`   ◆ ${LEVEL[o.level]} · [${o.org}] ${o.name}${o.department ? ` (${o.department})` : ''}`);
        // 한 조 안에서 같은 위치를 두 번 인용한 것(제2조 정의의 두 호가 같은 법 조항을 인용 등)은 한 줄로
        const lines = o.citations.map((c) => `      - ${c.article.label}(${c.article.title}) [${citeLocText(c)}] → ${LEVEL[c.level]}: ${c.reasons.join(' / ')}`);
        for (const l of new Set(lines)) console.log(l);
        if (o.amend) console.log(`      ▶ 정비 판단: ${o.amend.error ?? o.amend.summary}`);
      }
      for (const l of im.local) console.log(`   ◇ 지자체 관련 개정: ${locKey(l.loc)}${l.part ? ' ' + l.part : ''} [${l.keywords.join(', ')}] ${l.snippet}`);
    }
  }
}
if (htmlOut) console.log(`\n보고서: ${path.resolve(htmlOut)}`);
