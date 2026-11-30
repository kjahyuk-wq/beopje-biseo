/**
 * 의안마다: 의견 초안(규칙 + LLM 내용 의견)을 만들고 → 같은 폴더의 검토의견 서식을 찾아 채워 저장.
 * 담당자 정보는 저장소 루트 author.json (author.example.json 참고, 저장소에는 올리지 않음).
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../config.js';
import { getHome } from '../home.js';
import { safeFileName } from '../bill/text.js';
import { currentContext } from '../context.js';
import { draftOpinions } from './draft.js';
import { collectEvidence } from './evidence.js';
import { draftContentOpinions, evidenceLabel } from './ai-opinion.js';
import { inspectForm, fillOpinionForm } from '../hwpx/opinion-form.js';

// 비워 두는 대신 xxx로 채운 칸(서식 자리표시)은 적지 않은 것으로 본다 — 파일 이름·서식에 xxx가 찍히지 않게
const filled = ([, v]) => v && !/^[xX]{3,}$/.test(String(v).trim());

export function loadAuthor() {
  const defaults = { org: getHome().org, dept: '○○과', rank: '', name: '○○○', phone: '000-0000-0000' };
  // 여러 기관이 함께 쓰는 서버: 요청한 사람이 화면에 적은 담당자 정보 (src/context.js)
  const ctx = currentContext();
  if (ctx) return ctx.author ? { ...defaults, ...Object.fromEntries(Object.entries(ctx.author).filter(filled)) } : { ...defaults, missing: 'screen' };
  const f = path.join(ROOT, 'author.json');
  if (!fs.existsSync(f)) return { ...defaults, missing: 'file' };
  const a = JSON.parse(fs.readFileSync(f, 'utf8'));
  return { ...defaults, ...Object.fromEntries(Object.entries(a).filter(filled)) };
}

/** 의안 파일과 같은 폴더에서 의견 표가 있는 HWPX 서식을 찾는다 (why를 넘기면 서식 꼴이지만 받지 않은 파일·이유를 담는다) */
export function findForm(billPath, why = null) {
  const dir = path.dirname(billPath);
  for (const name of fs.readdirSync(dir)) {
    const f = path.join(dir, name);
    if (f === billPath || !/\.hwpx$/i.test(name)) continue;
    const w = [];
    try { if (inspectForm(f, w)) return f; } catch { /* HWPX가 아니거나 깨진 파일 */ }
    why?.push(...w.map((x) => `${name} ${x}`));
  }
  return null;
}

// 공백 없는 파일 이름 — 여는 방식에 따라 경로가 공백에서 끊기지 않게
const safe = safeFileName;

/** LLM 내용 의견 → 서식 행. 확신 낮음은 서식에 넣지 않고 참고로 */
function aiRows(ai, evidence) {
  const rows = [], notes = [];
  for (const o of ai.opinions) {
    const sources = o.evidence.filter((e) => e !== 'R').map((e) => evidenceLabel(e, evidence));
    const row = {
      kind: '내용',
      category: o.category,
      confidence: o.confidence,
      label: o.provision_ref,
      provision: `${o.provision_ref}\n${o.provision_text}`,
      revision: o.revision,
      reason: `${o.reason}${sources.length ? `\n(근거: ${[...new Set(sources)].join(', ')})` : ''}`,
    };
    (o.confidence === '낮음' ? notes : rows).push(row);
  }
  return { rows, notes };
}

export async function writeOpinion(result, outDir, author = loadAuthor(), { llm = null } = {}) {
  const rule = draftOpinions(result);
  const op = { rows: [], notes: [...rule.notes], form: null, file: null, skipped: null, ai: null, related: [] };
  if (result.check.summary.mode !== 'article') { op.skipped = '지침형 — 개정문이 없어 자동 의견 대상 아님'; return op; }

  if (result.bill.meta?.promulgated) {
    op.skipped = `이미 공포된 개정(${result.bill.meta.promulgated}) — 의견조회 대상 아님. 영향받는 자치법규는 위 영향 목록으로 정비 여부 확인`;
    return op;
  }
  if (llm && result.bill.lawName) {
    try {
      const evidence = await collectEvidence(result);
      op.related = evidence.related ?? [];
      const ai = await draftContentOpinions(evidence, llm);
      const { rows, notes } = aiRows(ai, evidence);
      op.ai = { ...ai, evidence };
      op.rows.push(...rows);
      op.notes.unshift(...notes);
    } catch (e) {
      op.ai = { error: e.message };
    }
  }
  op.rows.push(...rule.rows);

  const why = [];
  const form = findForm(result.path, why);
  op.form = form && path.basename(form);
  if (!op.rows.length) {
    op.skipped = op.ai?.summary ? `의견 없음 — 회신 불필요 · ${op.ai.summary}` : '의견 없음 — 회신 불필요 (기한 내 미회신 시 의견 없음으로 처리)';
    return op;
  }
  if (!form) { op.skipped = `의견은 있으나 같은 폴더에서 검토의견 서식을 찾지 못함${why.length ? ` (서식 아님 — ${why.join('; ')})` : ''}`; return op; }
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `[검토의견]_${safe(result.bill.lawName ?? result.file)}_${safe(author.org + ' ' + author.dept)}.hwpx`);
  const { otherLaw } = fillOpinionForm(form, out, op.rows, author, result.bill);
  if (otherLaw) op.formWarning = `서식 제목이 다른 법률(「${otherLaw}」)로 적혀 있어 그대로 두었습니다 — 한글에서 제목을 고치세요`;
  op.file = out;
  return op;
}
