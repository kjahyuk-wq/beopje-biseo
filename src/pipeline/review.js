/**
 * 의견조회 검토 한 번 — 명령줄(cli.js)과 웹(server.js)이 함께 쓴다.
 *   의안원문 해석·대조 → (영향 조례) → (정비 판단) → (검토의견서) → 보고서
 * 진행 상황은 log(한 줄)로 알린다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { analyzeFile, reviewable } from '../analyze.js';
import { findImpact } from '../impact/index.js';
import { loadAuthor, writeOpinion } from '../opinion/index.js';
import { llmFromEnv } from '../llm/index.js';
import { isReplay, aiSourceTag, aiModeLine } from '../llm/replay.js';
import { renderReport } from '../report/html.js';
import { getHome } from '../home.js';

/**
 * 담당자 정보가 없을 때 안내 — 화면(서버) 작업은 늘 설정, 명령줄(서버 밖)에서 author.json이 없을 때만 author.json
 * author.missing: 'screen' 화면 요청에 담당자가 없음 / 'file' author.json이 없음 (src/opinion/index.js loadAuthor)
 * screen: 서버가 돌린 작업 — 기관·담당자를 아직 안 고른 화면은 x-home·x-author를 보내지 않아 'file'이 되지만 안내는 화면 쪽
 */
export const authorMissingNote = (author, { screen = false } = {}) => (author?.missing
  ? `※ 담당자 정보가 없어 ○○○로 채웁니다 (${author.missing === 'file' && !screen ? 'author.example.json을 author.json으로 복사해 이름·부서·연락처를 고치세요' : '설정에서 입력'})`
  : null);

const walk = (p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p).flatMap((n) => walk(path.join(p, n))) : [p]);

/**
 * @param opts {
 *   target: 파일 또는 폴더, impact: 'all'|'city'|null, amend: bool, opinionDir: 폴더|null, amendDir,
 *   useLlm: bool, author, htmlOut: 보고서 경로|null, fileUrl: 보고서 안 결과 파일 링크 만들기, screen: 화면(서버) 작업, log }
 */
export async function runReview({ target, impact = 'all', amend = false, opinionDir = null, amendDir = 'out/amend', useLlm = true, author = loadAuthor(), htmlOut = null, fileUrl, screen = false, log = () => {} }) {
  const files = walk(target).filter((f) => /\.hwpx?$/i.test(f));
  const results = [];
  for (const f of files) {
    try {
      const r = analyzeFile(f);
      // 서식·검토의견 양식 등 개정문도 대비표도 없는 파일은 건너뜀 — 제정안·폐지안, 대비표 없이 개정문만 있는 안은 받는다(analyze.js reviewable)
      if (!reviewable(r.bill, r.amend)) continue;
      results.push(r);
      log(`해석: ${r.bill.title ?? r.file} — 개정 지시 ${r.check.summary.ops}건, 대비표 대조 오류 ${r.check.summary.errors}`);
    } catch (e) {
      log(`✗ ${path.basename(f)}: ${e.message}`);
    }
  }
  if (!results.length) log('의안원문(신·구조문대비표가 있는 한글 파일, 또는 제정안·폐지안)을 찾지 못했습니다.');

  let llm = null;
  if (useLlm && (amend || opinionDir)) {
    try { llm = llmFromEnv(); } catch (e) { log(`※ LLM 설정 오류: ${e.message}`); }
    log(llm ? aiModeLine(llm) : '※ LLM 미설정 — 규칙으로 뽑는 의견만 씁니다');
  }

  if (impact) {
    for (const r of results) {
      if (!r.bill.lawName) continue;
      log(`영향 조회: 「${r.bill.lawName}」을 인용한 ${getHome().org} 조례·규칙 찾는 중…`);
      try { r.impact = await findImpact(r, { scope: impact }); log(`  본문검색 후보 ${r.impact.candidates}건 → 실제 인용 ${r.impact.ordinances.length}건`); if (r.impact.truncated) log(`  ⚠ 검색 결과 ${r.impact.truncated.total}건 중 ${r.impact.truncated.read}건만 확인 — 빠진 조례가 있을 수 있음`); if (r.impact.errors?.length) log(`  ⚠ 조회 실패: 후보 ${r.impact.errors.length}건의 조문을 받지 못해 영향 판단에서 빠짐 — 결과 확인 필요 (${r.impact.errors[0]}${r.impact.errors.length > 1 ? ` 외 ${r.impact.errors.length - 1}건` : ''})`); }
      catch (e) { r.impact = { error: e.message, ordinances: [], local: [] }; log(`  실패: ${e.message}`); }
    }
  }

  if (amend && impact && llm) {
    const { draftForImpact } = await import('../amend-cli.js');
    for (const r of results) {
      const n = (r.impact?.ordinances ?? []).filter((o) => o.level === 'high' || o.level === 'medium').length;
      if (!n) continue;
      log(`정비 판단: ${r.bill.lawName} — 영향 높음·중간 조례 ${n}건`);
      await draftForImpact(r, llm, amendDir);
      const made = r.impact.ordinances.filter((o) => o.amend?.files).length;
      log(`  정비안 ${made}건, 정비 불필요 ${r.impact.ordinances.filter((o) => o.amend?.noChange).length}건`);
    }
  }

  if (opinionDir) {
    if (author.missing) log(authorMissingNote(author, { screen }));
    const taken = new Set(); // 이번에 만든 의견서 이름 — 같은 법률의 의안끼리 덮어쓰지 않게
    for (const r of results) {
      const ask = llm && r.bill.lawName && !r.bill.meta?.promulgated && r.check.summary.mode === 'article';
      if (ask) log(`의견 초안: ${r.bill.lawName} — 근거 수집 후 ${isReplay(llm) ? 'AI 답 읽는 중…' : 'AI 작성 중… (보통 1~3분)'}`);
      try { r.opinion = await writeOpinion(r, opinionDir, author, { llm, taken }); }
      catch (e) { r.opinion = { rows: [], notes: [], error: e.message }; }
      const ai = r.opinion.ai;
      if (ask) log(ai?.error ? `  실패: ${ai.error}` : `  ${r.opinion.rows.length ? `회신 의견 ${r.opinion.rows.length}건` : '회신 불필요'}${ai && aiSourceTag(ai, llm) ? ` (${aiSourceTag(ai, llm)})` : ''}`);
    }
  }

  if (htmlOut) {
    fs.mkdirSync(path.dirname(htmlOut), { recursive: true });
    fs.writeFileSync(htmlOut, renderReport(results, { fileUrl }));
  }
  return results;
}
