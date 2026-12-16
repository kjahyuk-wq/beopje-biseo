/**
 * 조례 제정 정답지(골든셋) 채점 — 제정 기능을 셋으로 나눠 정답과 견준다.
 *
 * 정답지: test/gold/enact/*.json  { group(묶음 이름), part('A'|'B'|'C'), basis(묶음 근거), cases: [사례…] }
 * 사례 공통: id, title, basis(근거 — 길라잡이 쪽수·지방자치법 조항·법제처 의견제시 사례 번호, 근거가 없으면 “우리 판단”), expect
 *
 * A. 초안 점검 — checkEnactment(src/enact/check.js)
 *   draft: { title, kind?, source?('file'이면 한글 초안 검사), articles: [{ title, text, jo?, joSub?, deleted? }](jo 없으면 1부터 매김),
 *            addenda: [문장…] | null(부칙을 안 봄), annexes?: [{ label, text }], forms?: [{ label, title?, text }], reason?, mainPoints? }
 *   refs?: { laws: [{ name, provisions: [{ id, label, title, text, delegation: [], asked?, role? }] }], similar: [], existing?, existingSame? }
 *   cite?: 인용 법령·자치법규 실존 확인(없으면 끔)
 *     { missing: [없는 법령 이름…], ordinances: [우리 기관 현행 자치법규 이름…], cache: true(나머지 법령은 저장본에서 읽음 — 없으면 건너뜀) }
 *   expect:
 *     has: [{ level: 'error' | 'flag'(오류든 확인이든 짚기만 하면 됨 — 놓침 금지) | 'info'(참고 점검 — 참고까지 짚으면 됨), title: 정규식, article?: 정규식 }]   없으면 ‘놓침’
 *     notError: [정규식…]   이 제목으로 오류(error)가 뜨면 ‘오탐(오류)’ — 확인(warn)·참고(info)로 낮춘 것은 허용한다
 *     notAny: [정규식…]     오류·확인 어느 쪽으로도 뜨면 안 된다(참고 info는 허용) — 뚜렷이 바른 글에만 쓴다
 *     notEven: [정규식…]    참고(info)까지 어느 등급으로도 뜨면 안 된다 — 참고 점검의 ‘잡지 말 것’
 *     errors: 수            오류 건수(보통 0 — 바른 안)
 *
 * B. 초안 정리 — AI가 낸 글 → tidyArticles(src/enact/draft.js) → 번호 매김 → tidyEnactDraft·enactLines(src/enact-cli.js)
 *   ai: { title, articles: [{ title, text, basis? }], addenda: [문장…] }
 *   expect:
 *     articles: [{ title, text? }]   조 수·제목(·본문)이 같아야 한다
 *     lines: [줄…]                   조문 줄 전체(앞 들여쓰기는 보지 않는다 — 머리·번호 꼴만)
 *     linesHas / linesNot: [정규식…]
 *     addenda: [줄…] / addendaHas / addendaNot: [정규식…]
 *
 * C. 한글 초안 읽기 — draftFromBlocks(src/enact/inspect.js). 실제 기관 파일은 쓰지 않고 블록을 직접 적는다
 *   blocks: [글(문단) | { table: [[칸…]…] }(칸은 글 또는 [문단…])]
 *   expect:
 *     error: 정규식(읽지 못하고 이 까닭으로 멈춰야 함)
 *     title, kind, count(조 수), jos: ['제1조', '제5조의2'…], titles: [조 제목…]
 *     articleHas: [{ jo: '제2조', has?: [글…], not?: [글…] }]
 *     addenda: [줄…] / addendaHas / addendaNot: [정규식…]
 *     annexes: [{ label, has?: [글…], not?: [글…] }](개수와 차례), bodyNot: [글…](조문·부칙·별표 어디에도 없어야 함)
 *
 * 네트워크는 막고(fetch 차단) 받아 둔 응답만 쓴다. AI는 부르지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.LAW_CACHE_ANY ??= '1';
globalThis.fetch = async () => { throw new Error('정답지 채점은 네트워크를 쓰지 않습니다(저장본에 없음)'); };

export const GOLD_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'enact');

const { checkEnactment } = await import('../../src/enact/check.js');
const { tidyArticles } = await import('../../src/enact/draft.js');
const { draftFromBlocks } = await import('../../src/enact/inspect.js');
const { tidyEnactDraft, enactLines } = await import('../../src/enact-cli.js');
const { parseArticle } = await import('../../src/ordinance/structure.js');
const { getLaw, listOrgOrdinances, searchOrdinanceByTitle, findAdminRule } = await import('../../src/law/api.js');

/** 정답지 파일을 모두 읽어 사례 목록으로 — 묶음의 group·part·basis를 사례가 물려받는다 */
export function loadCases(dir = GOLD_DIR) {
  const out = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
    const g = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const c of g.cases ?? []) out.push({ group: g.group, part: g.part, ...c, basis: c.basis ?? g.basis, file: f });
  }
  const seen = new Set();
  for (const c of out) { if (seen.has(c.id)) throw new Error(`정답지 사례 번호가 겹칩니다: ${c.id}`); seen.add(c.id); }
  return out;
}

/** 지금은 통과하지 못한다고 알고 있는 사례 { id: 까닭 } — 전체 시험에서는 todo로 둔다 */
export const knownFails = () => JSON.parse(fs.readFileSync(path.join(GOLD_DIR, '..', 'enact-known-fail.json'), 'utf8')).fails;

const re = (s) => new RegExp(s);
const short = (s, n = 160) => { const t = String(s).replace(/\n/g, '⏎'); return t.length > n ? t.slice(0, n) + '…' : t; };
const joLabel = (a) => `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}`;

/** A. 초안 점검 */
async function runCheck(c, fails) {
  const d = c.draft;
  const draft = {
    title: d.title, kind: d.kind ?? '제정', ...(d.source ? { source: d.source } : {}),
    articles: d.articles.map((a, i) => ({ jo: a.jo ?? i + 1, joSub: a.joSub ?? 0, title: a.title ?? '', text: a.text ?? '', basis: a.basis ?? [], ...(a.deleted ? { deleted: true } : {}) })),
    ...(d.addenda === null ? {} : { addenda: d.addenda ?? ['이 조례는 공포한 날부터 시행한다.'] }),
    annexes: d.annexes ?? [], forms: d.forms ?? [], reason: d.reason ?? '', mainPoints: d.mainPoints ?? [], notes: '',
  };
  const refs = { home: '대전광역시', laws: [], similar: [], warnings: [], ...(c.refs ?? {}) };
  let cacheMiss = null;
  const cite = c.cite ?? null;
  const key = (s) => String(s).replace(/\s+/g, '');
  const citeLookups = cite ? {
    // 없는 법령은 사례가 못 박는다(저장본만으로는 ‘없음’과 ‘받아 두지 않음’을 가를 수 없다). 나머지는 저장본에서
    getLaw: async (nm) => {
      if ((cite.missing ?? []).some((x) => key(x) === key(nm))) return null;
      if (!cite.cache) throw new Error('이 사례는 법령을 조회하지 않습니다');
      try { return await getLaw(nm); } catch (e) { cacheMiss = `${nm}: ${e.message}`; throw e; }
    },
    listOrgOrdinances: async (org, sidoKey) => (cite.ordinances ? cite.ordinances.map((name) => ({ name })) : listOrgOrdinances(org, sidoKey).catch((e) => { cacheMiss = `${org} 자치법규 목록: ${e.message}`; throw e; })),
    searchOrdinanceByTitle: async (...a) => searchOrdinanceByTitle(...a).catch(() => []),
    findAdminRule: async (...a) => findAdminRule(...a).catch(() => null),
  } : {};
  const res = await checkEnactment(draft, refs, { verifyCitations: !!cite, citeLookups });
  const issues = res.issues.map((x) => ({ level: x.level, title: x.title, article: x.article ?? '', detail: x.detail ?? '' }));
  const got = { summary: res.summary, issues };
  if (cacheMiss) return { skip: `저장본 없음 — ${short(cacheMiss, 100)}`, got };
  const ex = c.expect ?? {};
  const flagged = (lv) => (lv === 'error' ? ['error'] : lv === 'info' ? ['error', 'warn', 'info'] : ['error', 'warn']);
  for (const h of ex.has ?? []) {
    const hit = issues.some((x) => flagged(h.level ?? 'flag').includes(x.level) && re(h.title).test(x.title) && (!h.article || re(h.article).test(x.article)));
    if (hit) continue;
    // 짚기는 했는데 오류가 아니라 확인·참고로만 짚었으면 따로 센다
    const weaker = issues.find((x) => re(h.title).test(x.title) && (!h.article || re(h.article).test(x.article)));
    fails.push(weaker ? { kind: '놓침(낮게 짚음)', detail: `${h.level === 'error' ? '오류' : '오류·확인'}여야 하는데 ${weaker.level}: ${short(weaker.title, 80)}` } : { kind: '놓침', detail: `${h.title}${h.article ? ` @${h.article}` : ''}` });
  }
  for (const r of ex.notError ?? []) { const hit = issues.find((x) => x.level === 'error' && re(r).test(x.title)); if (hit) fails.push({ kind: '오탐(오류)', detail: short(`${hit.article} ${hit.title}`, 140) }); }
  for (const r of ex.notAny ?? []) { const hit = issues.find((x) => x.level !== 'info' && re(r).test(x.title)); if (hit) fails.push({ kind: hit.level === 'error' ? '오탐(오류)' : '오탐(확인)', detail: short(`${hit.article} ${hit.title}`, 140) }); }
  for (const r of ex.notEven ?? []) { const hit = issues.find((x) => re(r).test(x.title)); if (hit) fails.push({ kind: '오탐(참고)', detail: short(`${hit.article} ${hit.title}`, 140) }); }
  if (ex.errors != null && res.summary.errors !== ex.errors) fails.push({ kind: res.summary.errors > ex.errors ? '오탐(오류)' : '놓침', detail: `오류 ${res.summary.errors}건(기대 ${ex.errors}건): ${short(issues.filter((x) => x.level === 'error').map((x) => x.title).join(' ／ '), 200)}` });
  return { got };
}

/** B. 초안 정리 — draftEnactment(AI 답 뒤처리)와 runEnact의 차례를 AI 없이 그대로 */
function runTidy(c, fails) {
  const ai = c.ai;
  const tidied = tidyArticles(ai.articles.map((a) => ({ basis: [], ...a }))).map((a, i) => ({ jo: i + 1, title: a.title, text: a.text.trim(), basis: a.basis }));
  const draft = tidyEnactDraft({ title: ai.title, articles: tidied, addenda: ai.addenda?.length ? ai.addenda : ['이 조례는 공포한 날부터 시행한다.'], reason: '', mainPoints: [] });
  const parsed = draft.articles.map((a) => parseArticle({ text: `제${a.jo}조(${a.title}) ${a.text}` }));
  const lines = enactLines(draft, parsed).map((l) => l.trim());
  const got = { articles: draft.articles.map((a) => ({ jo: a.jo, title: a.title, text: a.text })), lines, addenda: draft.addenda };
  const ex = c.expect ?? {};
  if (ex.articles) {
    if (ex.articles.length !== got.articles.length) fails.push({ kind: '조 가르기 다름', detail: `조 ${got.articles.length}개(기대 ${ex.articles.length}개): ${got.articles.map((a) => a.title).join(', ')}` });
    else ex.articles.forEach((w, i) => {
      if (w.title !== got.articles[i].title) fails.push({ kind: '조 제목 다름', detail: `제${i + 1}조 — 기대: ${w.title} ／ 실제: ${got.articles[i].title}` });
      if (w.text != null && w.text !== got.articles[i].text) fails.push({ kind: '조 본문 다름', detail: `제${i + 1}조 — 기대: ${short(w.text, 70)} ／ 실제: ${short(got.articles[i].text, 70)}` });
    });
  }
  if (ex.lines) {
    const n = Math.max(ex.lines.length, lines.length);
    for (let i = 0; i < n; i++) if ((ex.lines[i] ?? '').trim() !== (lines[i] ?? '')) { fails.push({ kind: '조문 줄 다름', detail: `${i + 1}째 줄 — 기대: ${short(ex.lines[i] ?? '(없음)', 70)} ／ 실제: ${short(lines[i] ?? '(없음)', 70)}` }); break; }
  }
  for (const r of ex.linesHas ?? []) if (!lines.some((x) => re(r).test(x))) fails.push({ kind: '조문 줄 다름', detail: `이 줄이 없음: ${r}` });
  for (const r of ex.linesNot ?? []) { const hit = lines.find((x) => re(r).test(x)); if (hit) fails.push({ kind: '조문 줄 다름', detail: `있으면 안 되는 줄: ${short(hit, 90)}` }); }
  if (ex.addenda && JSON.stringify(ex.addenda) !== JSON.stringify(got.addenda)) fails.push({ kind: '부칙 꼴 다름', detail: `기대: ${short(ex.addenda.join(' ｜ '))} ／ 실제: ${short(got.addenda.join(' ｜ '))}` });
  for (const r of ex.addendaHas ?? []) if (!got.addenda.some((x) => re(r).test(x))) fails.push({ kind: '부칙 꼴 다름', detail: `이 줄이 없음: ${r} ／ 실제: ${short(got.addenda.join(' ｜ '))}` });
  for (const r of ex.addendaNot ?? []) { const hit = got.addenda.find((x) => re(r).test(x)); if (hit) fails.push({ kind: '부칙 꼴 다름', detail: `있으면 안 되는 줄: ${short(hit, 90)}` }); }
  return { got };
}

/** C. 한글 초안 읽기 */
function runRead(c, fails) {
  const blocks = c.blocks.map((b) => (typeof b === 'string' ? { type: 'para', text: b } : { type: 'table', rows: b.table.map((r) => r.map((cell) => (Array.isArray(cell) ? cell : [cell]))) }));
  const ex = c.expect ?? {};
  let d;
  try { d = draftFromBlocks(blocks); } catch (e) {
    if (ex.error && re(ex.error).test(e.message)) return { got: { error: e.message } };
    fails.push({ kind: '읽지 못함', detail: short(e.message) });
    return { got: { error: e.message } };
  }
  const got = { title: d.title, kind: d.kind, articles: d.articles.map((a) => ({ jo: joLabel(a), title: a.title, text: a.text, ...(a.deleted ? { deleted: true } : {}) })), addenda: d.addenda, annexes: d.annexes };
  if (ex.error) { fails.push({ kind: '멈춰야 하는데 읽음', detail: `기대한 멈춤: ${ex.error}` }); return { got }; }
  if (ex.title != null && ex.title !== d.title) fails.push({ kind: '제명 다름', detail: `기대: ${ex.title} ／ 실제: ${d.title}` });
  if (ex.kind != null && ex.kind !== d.kind) fails.push({ kind: '제명 다름', detail: `갈래 — 기대: ${ex.kind} ／ 실제: ${d.kind}` });
  const jos = got.articles.map((a) => a.jo);
  if (ex.count != null && ex.count !== jos.length) fails.push({ kind: '조 경계 다름', detail: `조 ${jos.length}개(기대 ${ex.count}개): ${jos.join(', ')}` });
  if (ex.jos && JSON.stringify(ex.jos) !== JSON.stringify(jos)) fails.push({ kind: '조 경계 다름', detail: `기대: ${ex.jos.join(', ')} ／ 실제: ${jos.join(', ')}` });
  if (ex.titles && JSON.stringify(ex.titles) !== JSON.stringify(got.articles.map((a) => a.title))) fails.push({ kind: '조 제목 다름', detail: `기대: ${ex.titles.join(', ')} ／ 실제: ${got.articles.map((a) => a.title).join(', ')}` });
  for (const w of ex.articleHas ?? []) {
    const a = got.articles.find((x) => x.jo === w.jo);
    if (!a) { fails.push({ kind: '조 경계 다름', detail: `${w.jo}가 없음` }); continue; }
    for (const s of w.has ?? []) if (!a.text.includes(s)) fails.push({ kind: '조 경계 다름', detail: `${w.jo}에 이 글이 없음: ${short(s, 60)}` });
    for (const s of w.not ?? []) if (a.text.includes(s)) fails.push({ kind: '조 경계 다름', detail: `${w.jo}에 섞여 들어감: ${short(s, 60)}` });
  }
  if (ex.addenda && JSON.stringify(ex.addenda) !== JSON.stringify(d.addenda)) fails.push({ kind: '부칙 경계 다름', detail: `기대: ${short(ex.addenda.join(' ｜ '))} ／ 실제: ${short(d.addenda.join(' ｜ '))}` });
  for (const r of ex.addendaHas ?? []) if (!d.addenda.some((x) => re(r).test(x))) fails.push({ kind: '부칙 경계 다름', detail: `이 줄이 없음: ${r} ／ 실제: ${short(d.addenda.join(' ｜ '))}` });
  for (const r of ex.addendaNot ?? []) { const hit = d.addenda.find((x) => re(r).test(x)); if (hit) fails.push({ kind: '부칙 경계 다름', detail: `부칙에 섞여 들어감: ${short(hit, 90)}` }); }
  if (ex.annexes) {
    if (ex.annexes.length !== d.annexes.length) fails.push({ kind: '별표 경계 다름', detail: `별표 ${d.annexes.length}개(기대 ${ex.annexes.length}개): ${d.annexes.map((x) => x.label).join(', ')}` });
    else ex.annexes.forEach((w, i) => {
      const x = d.annexes[i];
      if (w.label !== x.label) fails.push({ kind: '별표 경계 다름', detail: `이름 — 기대: ${w.label} ／ 실제: ${x.label}` });
      for (const s of w.has ?? []) if (!x.text.includes(s)) fails.push({ kind: '별표 경계 다름', detail: `[${x.label}]에 이 글이 없음: ${short(s, 60)}` });
      for (const s of w.not ?? []) if (x.text.includes(s)) fails.push({ kind: '별표 경계 다름', detail: `[${x.label}]에 섞여 들어감: ${short(s, 60)}` });
    });
  }
  const everything = [...got.articles.map((a) => a.text), ...d.addenda, ...d.annexes.map((x) => x.text)].join('\n');
  for (const s of ex.bodyNot ?? []) if (everything.includes(s)) fails.push({ kind: '경계 밖 글이 섞임', detail: short(s, 80) });
  return { got };
}

/**
 * 사례 하나 채점
 * @returns { id, status: '통과' | '실패' | '건너뜀', fails: [{ kind, detail }], got }
 */
export async function runCase(c) {
  const fails = [];
  let r;
  try {
    r = c.part === 'A' ? await runCheck(c, fails) : c.part === 'B' ? runTidy(c, fails) : runRead(c, fails);
  } catch (e) {
    return { id: c.id, status: '실패', fails: [{ kind: '채점 중 오류', detail: short(e.stack ?? e.message, 300) }], got: null };
  }
  if (r.skip) return { id: c.id, status: '건너뜀', fails: [{ kind: '저장본 없음', detail: r.skip }], got: r.got };
  return { id: c.id, status: fails.length ? '실패' : '통과', fails, got: r.got };
}
