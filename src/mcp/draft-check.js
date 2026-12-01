/**
 * MCP 2단계 — 조례안 점검(규칙만, 서버 AI 없음). 법제처 조회가 많아 “시작 → 결과 조회” 두 도구로 나눈다.
 *
 *   start_draft_check       조례안 본문 글을 받아 점검을 시작하고 작업 번호를 돌려준다(본문을 못 읽으면 바로 알린다)
 *   get_draft_check_result  작업 번호로 진행률이나 결과를 받는다
 *
 * 점검은 앱의 ‘초안 올려 검사만 하기’와 같은 규칙이다(src/enact/inspect.js inspectDraft — 번호·조 참조·인용 법령과 조문·위임 근거·
 * 벌칙·과태료·주민 의무·다른 지자체 문장 옮김·필수 위임조례 자가진단). 여기에 건강검진의 용어 점검(src/checkup/terms.js 약칭·바뀐 용어,
 * src/checkup/ministries.js 옛 중앙부처 이름)을 더한다.
 *
 * 칸(등급) 옮기기 — 판정은 바꾸지 않고 보고서와 같은 네 칸 말로만 옮긴다(src/report/checkup-items-view.js BUCKET_UI):
 *   조례안 점검   오류 → 고쳐야 할 것 · 확인 → 확인이 필요한 것 · 참고 → 참고
 *                 주민 의무·권리 제한 문장은 건강검진에서 정확도가 낮은 종류(src/checkup/bucket.js CERTAINTY rights)라 → 자동 판정이 어려운 것
 *   자가진단      고칠 것으로 판정한 항목의 줄 → 고쳐야 할 것 · 판정 없이 보여 주는 후보(4번 등) → 확인이 필요한 것
 *                 참고로 낮춘 줄 → 참고 · 규칙으로 가를 수 없어 담당자 확인인 항목(5번 등) → 자동 판정이 어려운 것
 *   용어          건강검진과 같은 rowBucket(틀림 → 고쳐야 할 것, 나머지 → 확인이 필요한 것)
 */
import { draftFromBlocks, inspectDraft } from '../enact/inspect.js';
import { splitDetail } from '../enact/selfcheck-all.js';
import { termRefsOf, aliasRefsOf } from '../checkup/terms.js';
import { ministryRefsOf, loadMinistries } from '../checkup/ministries.js';
import { rowBucket } from '../checkup/bucket.js';
import { BUCKET_UI, GRADE } from '../report/checkup-items-view.js';
import { compact } from '../bill/text.js';
import { maskOc } from '../law/api.js';
import { CAUTION, ToolError, str, clampInt, homeOf, withLaw, noteOf } from './common.js';
import { startJob, getJob, waitJob, MAX_RUNNING } from './jobs.js';

export const MAX_TEXT = 200_000; // 조례안 본문 글 상한(글자)
const RIGHTS = /주민 등에게 의무를 지우거나 권리를 제한/;
const TITLE_LINE = /(조례|규칙)\s*(?:\(\s*안\s*\)|안)$/;

/** 본문 글 → 조례안 { title, articles, addenda }. 못 읽으면 ToolError(바로 알린다) */
export function readDraftText(text, title = '') {
  let body = String(text ?? '').replace(/\r\n?/g, '\n');
  // 줄바꿈 없이 한 덩어리로 온 글 — 조 머리(“제N조(”) 앞에서 줄을 나눈다. 줄이 이미 나뉜 글은 그대로
  if ((body.match(/\n/g) ?? []).length < 3) body = body.replace(/\s+(?=제\d+조(?:의\d+)?\s*\()/g, '\n').replace(/\s+(?=부\s*칙(?:\s|$))/g, '\n');
  const lines = body.split('\n').map((l) => l.trim()).filter(Boolean);
  const t = str(title);
  if (t) lines.unshift(TITLE_LINE.test(t) ? t : `${t}안`); // 본문에 제명 줄이 있으면 그 줄이 쓰인다(제1조에 가장 가까운 제명)
  try {
    return draftFromBlocks(lines.map((l) => ({ type: 'para', text: l })));
  } catch (e) {
    throw new ToolError(`${e.message} 본문 글은 “○○ 조례안” 제명 줄과 “제1조(목적) …”부터 한 줄에 한 조(항·호는 줄을 나눠도 됨)로 넣어 주세요. 제명 줄이 없으면 title에 적어 주세요. 일부개정안(“제8조제3호 중 …”)은 이 도구가 아니라 make_amendment_text로 확인합니다.`);
  }
}

const joName = (a) => `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}${a.title ? `(${a.title})` : ''}`;
const box = (b) => ({ 칸: BUCKET_UI[b].title, 등급: GRADE[b] });

/** 점검 결과 → 응답(고른 칸만). 시험에서 꾸민 결과를 넣어 볼 수 있게 따로 둔다 */
export function draftCheckOut({ draft, refs, check, self }, home) {
  const items = [];
  for (const x of check.issues) {
    const b = RIGHTS.test(x.title) ? 4 : x.level === 'error' ? 1 : x.level === 'warn' ? 2 : 3;
    items.push({ b, 점검: '조례안 점검', 조문: x.article ?? null, 문제: x.title, ...(x.detail ? { 자세히: x.detail } : {}) });
  }
  for (const it of self.items) {
    const name = `${it.no}. ${it.title}`;
    if (it.found.length) {
      for (const f of it.found) {
        const s = splitDetail(f.detail);
        const b = f.lv === 3 ? 3 : it.ok === false ? 1 : 2;
        items.push({ b, 점검: '필수 위임조례 자가진단', 항목: name, 조문: f.article ?? null, 문제: s.main || f.detail, ...(s.quote ? { 조례_문장: s.quote } : {}), ...(s.lawQuote ? { 법령_문장: s.lawQuote } : {}), ...(s.how ? { 이렇게_하세요: s.how } : {}), ...(f.why ? { 참고로_둔_까닭: f.why } : {}) });
      }
    } else if (it.ok === false) items.push({ b: 1, 점검: '필수 위임조례 자가진단', 항목: name, 조문: null, 문제: it.note || it.ask });
    else if (it.answer == null) items.push({ b: 4, 점검: '필수 위임조례 자가진단', 항목: name, 조문: null, 문제: it.note || it.ask });
  }
  // 용어 — 건강검진과 같은 점검(초안의 조문 글로)
  const prefixes = [...new Set([home.org, home.ordPrefix].filter(Boolean).map(compact))];
  const ord = { name: draft.title, articles: draft.articles.filter((a) => !a.deleted).map((a) => ({ label: `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}`, title: a.title, text: a.text })) };
  for (const x of [...termRefsOf(ord), ...ministryRefsOf(ord, loadMinistries(), prefixes), ...aliasRefsOf(ord, prefixes)]) {
    items.push({ b: rowBucket(x), 점검: '용어', 조문: `${x.where}${x.title ? `(${x.title})` : ''}`, 문제: x.reason, ...(x.target ? { 바꿀_말: x.target } : {}), ...(x.text ? { 자세히: x.text } : {}) });
  }
  items.forEach((x, i) => { x.i = i; });
  items.sort((a, b) => a.b - b.b || a.i - b.i);
  const n = (b) => items.filter((x) => x.b === b).length;
  const deleg = refs.laws.flatMap((l) => l.provisions.filter((p) => p.delegation?.length).map((p) => ({ 법령: l.name, 조문: p.label, 조_제목: p.title || null, 위임_문장: p.delegation.slice(0, 2) })));
  return {
    조례안: draft.title,
    조수: draft.articles.filter((a) => !a.deleted).length,
    지자체: home.org,
    세_칸: { [BUCKET_UI[1].title]: n(1), [BUCKET_UI[2].title]: n(2), [BUCKET_UI[3].title]: n(3) },
    [BUCKET_UI[4].title]: { 건수: n(4), 셈: BUCKET_UI[4].apart, 뜻: '규칙으로 가르기 어려워 담당자가 원문을 보고 정할 곳' },
    항목: items.map(({ b, i, ...x }) => ({ ...box(b), ...x })),
    자가진단: self.items.map((it) => ({ 번호: it.no, 항목: it.title, 물음: it.ask, 답: it.answer, 판정: it.answer == null ? '담당자 확인' : it.ok ? '적합' : '고칠 것' })),
    인용한_상위법: refs.cited ?? [],
    상위법_위임_조항: deleg.slice(0, 30),
    ...(deleg.length > 30 ? { 위임_조항_더_있음: `${deleg.length - 30}건 더 있습니다. find_delegation_clauses로 법령별로 보세요.` } : {}),
    ...(refs.existing?.length ? { 우리_지자체에_이미_있는_것: refs.existing, 알림: refs.existingSame ? '같은 이름의 현행 조례가 있습니다. 제정이 아니라 개정·전부개정 대상인지 보세요.' : '비슷한 이름의 현행 조례가 있습니다. 제정이 맞는지 보세요.' } : {}),
    다른_지자체_비슷한_조례: refs.similar.map((s) => ({ 지자체: s.region, 자치법규: s.name, 원문주소: s.link ?? null })),
    ...(refs.warnings?.length ? { 읽지_못한_자료: refs.warnings.map((w) => maskOc(w)) } : {}),
    보는_법: '조례안 점검·자가진단·용어 세 가지를 규칙으로 봤습니다. 일부개정안의 개정문은 make_amendment_text가 새 문구의 인용까지 확인합니다.',
    주의: CAUTION,
  };
}

// 진행 단계 — inspectDraft가 남기는 줄로 어디까지 왔는지 안다(셈은 대강)
const STAGES = [[/^읽은 조례안/, '조례안 읽기', 5], [/^근거 수집/, '법제처에서 상위법·같은 주제 조례 모으기', 10], [/^점검:/, '번호·인용·위임 근거 점검', 70], [/^자가진단/, '필수 위임조례 자가진단', 88]];

/** 1. 점검 시작 */
function startDraftCheck(args) {
  const home = homeOf(args.jurisdiction);
  const text = typeof args.text === 'string' ? args.text : '';
  if (!text.trim()) throw new ToolError('조례안 본문 글(text)을 넣어 주세요. “○○ 조례안” 제명 줄과 “제1조(목적) …”부터 부칙까지.');
  if (text.length > MAX_TEXT) throw new ToolError(`본문 글이 너무 깁니다(${text.length.toLocaleString()}자, 상한 ${MAX_TEXT.toLocaleString()}자).`);
  const read = readDraftText(text, args.title);
  const job = startJob('draft_check', async (update) => {
    const log = (line) => { const s = STAGES.find(([re]) => re.test(String(line))); if (s) update({ stage: s[1], pct: s[2] }); };
    const { result, notes, failed } = await withLaw(() => inspectDraft(read, { home, log }));
    if (failed) throw new ToolError(`점검에 필요한 자료를 가져오지 못했습니다. ${failed}`);
    update({ stage: '용어 점검', pct: 95 });
    return { ...draftCheckOut(result, home), ...noteOf(notes) };
  });
  if (!job) throw new ToolError(`점검이 이미 ${MAX_RUNNING}건 돌고 있거나 기억한 작업이 많습니다. 앞 작업의 결과를 받은 뒤 다시 시작해 주세요.`);
  return {
    작업_번호: job.id,
    상태: '시작함',
    조례안: read.title,
    조수: read.articles.filter((a) => !a.deleted).length,
    지자체: home.org,
    ...(home.note ? { 이름_읽은_방법: home.note } : {}),
    다음: `get_draft_check_result에 작업 번호(${job.id})를 넣어 진행률과 결과를 받으세요. 법제처 키가 있으면 1~3분쯤 걸립니다.`,
  };
}

const secs = (ms) => `${Math.round(ms / 1000)}초`;

/** 2. 결과 조회 */
async function draftCheckResult(args) {
  const id = str(args.job_id);
  if (!id) throw new ToolError('작업 번호(job_id)를 넣어 주세요. start_draft_check가 돌려준 “mcp-…” 번호입니다.');
  const job = getJob(id);
  if (!job || job.kind !== 'draft_check') throw new ToolError(`작업 번호 “${id}”를 찾지 못했습니다. 서버를 다시 켰거나 결과를 둔 지 한 시간이 지났으면 start_draft_check로 다시 시작해 주세요.`);
  await waitJob(job, clampInt(args.wait_seconds, 5, 0, 25) * 1000);
  if (job.status === 'running') {
    return { 작업_번호: job.id, 상태: '진행 중', 단계: job.stage, 진행률: `${job.pct}%`, 걸린_시간: secs(Date.now() - job.started), 다음: '잠시 뒤 같은 작업 번호로 다시 불러 주세요.' };
  }
  if (job.status === 'failed') {
    const why = job.error instanceof ToolError ? job.error.message : `점검하다 오류가 났습니다: ${maskOc(job.error?.message ?? job.error)}`;
    return { 작업_번호: job.id, 상태: '실패', 까닭: why };
  }
  return { 작업_번호: job.id, 상태: '끝', 걸린_시간: secs(job.finished - job.started), ...job.result };
}

const JUR = { type: 'string', description: '조례안을 낼 지자체 이름. 예) 대전광역시, 대전 서구' };

export const DRAFT_TOOLS = [
  {
    name: 'start_draft_check',
    description: '조례 제정안·전부개정안 본문 글을 받아 법제비서 규칙으로 점검을 시작하고 작업 번호를 돌려준다(오래 걸려 시작과 결과 조회를 나눔). '
      + '보는 것: 항·호·조 번호와 조 참조, 인용 법령·조문이 현행에 있는지, 형벌·과태료·주민 의무의 법률 위임 근거, 상위법 위임 조항 반영, 상위법 정의와 다른 용어, 다른 지자체 문장 그대로 옮김, 필수 위임조례 자가진단, 바뀐 용어·옛 부처 이름. '
      + '결과는 get_draft_check_result로 받는다. 서버 AI는 쓰지 않는다. 법제처 키가 없으면 저장본 범위만 본다.',
    inputSchema: {
      type: 'object',
      properties: {
        jurisdiction: JUR,
        text: { type: 'string', description: '조례안 본문 글. “대전광역시 ○○ 조례안” 제명 줄, “제1조(목적) …”부터 한 줄에 한 조(항·호는 줄을 나눠도 됨), 끝에 “부칙”과 시행일 문장.' },
        title: { type: 'string', description: '본문에 제명 줄이 없을 때만. 예) 대전광역시 ○○ 지원 조례안' },
      },
      required: ['jurisdiction', 'text'],
    },
    run: startDraftCheck,
  },
  {
    name: 'get_draft_check_result',
    description: 'start_draft_check가 준 작업 번호로 점검 진행률이나 결과를 받는다. 결과는 보고서와 같은 칸(고쳐야 할 것 / 확인이 필요한 것 / 참고, 따로 세는 ‘자동 판정이 어려운 것’)으로 나눈 항목, 자가진단 답, 상위법 위임 조항, 다른 지자체 비슷한 조례.',
    inputSchema: {
      type: 'object',
      properties: {
        job_id: { type: 'string', description: 'start_draft_check가 돌려준 작업 번호 (mcp-로 시작)' },
        wait_seconds: { type: 'integer', description: '끝나기를 최대 몇 초 기다릴지 (기본 5, 최대 25)', minimum: 0, maximum: 25 },
      },
      required: ['job_id'],
    },
    run: draftCheckResult,
  },
];
