/**
 * 위임조례 만들기 도우미 정답지(골든셋) 채점 — 도우미를 넷으로 나눠 정답과 견준다(설계: ideas/위임조례도우미_설계.md 6장).
 *
 * 정답지: test/gold/delegate/*.json  { group(묶음 이름), part('A'|'B'|'C'|'D'), basis(묶음 근거), cases: [사례…] }
 * 사례 공통: id, title, basis(근거 — 길라잡이 쪽수·법제처 의견제시 사례, 없으면 “우리 판단”), expect
 *
 * A. 맡긴 사항 뽑기 — mandates(src/delegate/mandate.js) + linkDecree(src/delegate/decree.js)
 *   home, laws: [법령 이름…](저장본에서 읽음) 또는 lawText: { 법령 이름: { articles: [{ label, title, text }] } }
 *   quote: [{ law, at, text }] — 저장본 조문에 이 문장이 없으면 ‘건너뜀(법이 바뀌었을 수 있음)’
 *   expect.items: [{ law?, at, kind | kindIn: [...], parts?: [...](낱말 그대로 같아야 함), partsHas?: [...](들어 있어야 함), viaDecree?,
 *                    decree?: { at: [이은 시행령 조…](못 찾으면 []), note: 안내 정규식 }, duty?, named? }]  없으면 ‘놓침’
 *   저장본이 없어 못 돈 사례는 ‘건너뜀’ — 전체 시험(gold-delegate.test.js)과 채점 명령은 이것도 실패로 센다(필수 사례 미실행, Codex 검토 18)
 *   expect.notKind: [{ at, kinds: [...] }]  이 갈래로 나오면 ‘오탐’
 *   expect.count: 맡긴 사항 수(must, cond, may만 셈), expect.note: 안내 글에 들어 있어야 할 말
 *
 * B. 다른 지자체 고르기 — pickPeers(src/delegate/peers.js), 표 사례는 compareTable(src/delegate/compare.js)
 *   home, mandate: { law, at }, ours: [이름…], candidates: [{ org, level, name, effective, cites, articles? }], lawEffective?
 *   expect.existing, action('amend'|'enact'), listed: [기관…](기본 목록에 모두 있어야 함), first, order: [기관…](이 차례),
 *          tier: { 기관: 등급 }, folded: [기관…](접힌 목록에), notListed: [기관…], flag: { 기관: 글 }
 *   표 사례: items(맡긴 사항), expect.table: { 'M1': { 기관: 정규식 | null(빈칸) } }, expect.extras: [{ title: 정규식, count }]
 *
 * C. 뼈대 초안 — buildSkeleton(src/delegate/skeleton.js). 조문 줄은 제정안과 같이 enactLines(src/enact-cli.js)로
 *   home, items, allItems, peers, lawText?
 *   expect.titles(titlesMatch 'loose'면 제목마다 그 말의 낱말이 모두 든 조가 있으면 됨 — 마지막 낱말만 맞는 것은 안 됨) / titlesOrder(이 차례로 나옴) / titlesHas / titlesNot,
 *          linesHas / linesNot, addendaHas, marks: [{ kind, article? }], skipped: [{ title, why }], basis: { 조 제목(정규식): [근거 번호…] }
 *
 * D. 빠짐 대조 — coverage(src/delegate/cover.js)
 *   items, draft: { title, articles: [{ title, text }] }
 *   expect.cover: { M1: '담음'|'확인'|'빠짐' }, level: { M1: 'error'|'warn'|'info'|null }, notLevel: { M1: [등급…] }
 *
 * 네트워크는 막고(fetch 차단) 받아 둔 응답만 쓴다. AI는 부르지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.LAW_CACHE_ANY ??= '1';
const NO_NET_MSG = '정답지 채점은 네트워크를 쓰지 않습니다(저장본에 없음)';
const NO_NET = /정답지 채점은 네트워크를 쓰지 않습니다|저장본에 없|fetch failed/;
globalThis.fetch = async () => { throw new Error(NO_NET_MSG); };

export const GOLD_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'delegate');

const { getLaw } = await import('../../src/law/api.js');
const { resolveHome } = await import('../../src/home.js');
// 아직 만들지 않은 단계의 모듈은 없을 수 있다 — 그 사례는 ‘실패(아직 없음)’
const load = async (p) => { try { return await import(p); } catch (e) { if (e.code === 'ERR_MODULE_NOT_FOUND') return null; throw e; } };
const M = {
  mandate: await load('../../src/delegate/mandate.js'),
  decree: await load('../../src/delegate/decree.js'),
  peers: await load('../../src/delegate/peers.js'),
  compare: await load('../../src/delegate/compare.js'),
  skeleton: await load('../../src/delegate/skeleton.js'),
  cover: await load('../../src/delegate/cover.js'),
};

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
export const knownFails = () => JSON.parse(fs.readFileSync(path.join(GOLD_DIR, '..', 'delegate-known-fail.json'), 'utf8')).fails;

const re = (s) => new RegExp(s);
const short = (s, n = 160) => { const t = String(s).replace(/\n/g, '⏎'); return t.length > n ? t.slice(0, n) + '…' : t; };
const key = (s) => String(s ?? '').replace(/\s+/g, '').replace(/·/g, 'ㆍ').replace(/[“”]/g, '"');
const need = (name) => { if (!M[name]) throw Object.assign(new Error(`아직 없음 — src/delegate/${name}.js`), { missing: true }); return M[name]; };

/** 조문 열쇠 “제6조의2제3항제5호” → 조 라벨 “제6조의2” */
const joOf = (at) => String(at).match(/^제\d+조(?:의\d+)?/)?.[0] ?? '';

/** 사례의 법령 묶음 — 글로 준 것은 그대로, 이름만 준 것은 저장본에서. 하나라도 없으면 { miss } */
async function lawsOf(c) {
  const out = [];
  for (const [name, v] of Object.entries(c.lawText ?? {})) out.push({ name, articles: v.articles.map((a) => ({ ...a, jo: +(a.label.match(/\d+/)?.[0] ?? 0), joSub: +(a.label.match(/의(\d+)/)?.[1] ?? 0) })), effective: v.effective ?? null });
  for (const name of c.laws ?? []) {
    let l = null;
    // 저장본이 없어 네트워크로 가려던 것만 ‘저장본 없음’ — 그 밖의 오류(읽기ㆍ파싱)는 숨기지 않고 실패로(Codex 검토 18)
    try { l = await getLaw(name); } catch (e) { if (NO_NET.test(String(e?.message ?? e)) || NO_NET.test(String(e?.cause?.message ?? ''))) return { miss: `${name}: ${short(e.message, 80)}` }; throw e; }
    if (!l) return { miss: `${name}: 현행 법령에 없음` };
    out.push(l);
  }
  return { laws: out };
}

/** A. 맡긴 사항 뽑기 */
async function runMandate(c, fails) {
  const { mandates } = need('mandate');
  const { laws, miss } = await lawsOf(c);
  if (miss) return { skip: `저장본 없음 — ${miss}` };
  // 확인한 문장이 저장본 조문에 그대로 있는지 — 없으면 법이 바뀌었을 수 있다(조용히 통과시키지 않는다)
  for (const q of c.quote ?? []) {
    const law = laws.find((l) => key(l.name) === key(q.law));
    const art = law?.articles.find((a) => a.label === joOf(q.at));
    if (!art || !key(art.text).includes(key(q.text))) return { skip: `법이 바뀌었을 수 있음 — ${q.law} ${q.at}의 확인한 문장이 저장본에 없음` };
  }
  const home = resolveHome(c.home ?? '대전광역시');
  let res = mandates(laws, home);
  if (M.decree) res = M.decree.linkDecree(res, laws);
  const items = res.items;
  const got = { count: res.count, note: res.note ?? null, items: items.map((x) => ({ id: x.id, law: x.law, at: x.at, kind: x.kind, parts: x.parts, ...(x.viaDecree ? { viaDecree: true, decree: x.decree ?? null, decreeNote: x.decreeNote ?? null } : {}), ...(x.duty ? { duty: true } : {}), ...(x.named ? { named: x.named } : {}), ...(x.unsure ? { unsure: true } : {}), why: x.why, sentence: short(x.sentence, 90) })) };
  const ex = c.expect ?? {};
  const at = (w) => items.filter((x) => x.at === w.at && (!w.law || key(x.law) === key(w.law)));
  for (const w of ex.items ?? []) {
    const hits = at(w);
    if (!hits.length) { fails.push({ kind: '놓침', detail: `${w.law ? w.law + ' ' : ''}${w.at}이(가) 목록에 없음` }); continue; }
    const kinds = w.kindIn ?? [w.kind];
    const hit = hits.find((x) => kinds.includes(x.kind));
    if (!hit) { fails.push({ kind: '갈래 다름', detail: `${w.at} — 기대 ${kinds.join('|')}, 실제 ${hits.map((x) => x.kind).join(',')}` }); continue; }
    // 세부 담을 것은 낱말을 그대로 대조한다(부분 글자로 통과시키지 않음 — Codex 검토 19). partsHas는 그 낱말이 들어만 있으면 됨
    if (w.parts) { const a = [...(hit.parts ?? [])].sort().join('|'), b = [...w.parts].sort().join('|'); if (a !== b) fails.push({ kind: '세부 담을 것 다름', detail: `${w.at}: 기대 ${w.parts.join(', ')} ／ 실제 ${(hit.parts ?? []).join(', ') || '없음'}` }); }
    for (const p of w.partsHas ?? []) if (!(hit.parts ?? []).includes(p)) fails.push({ kind: '세부 담을 것 빠짐', detail: `${w.at}: “${p}” 없음 (실제 ${(hit.parts ?? []).join(', ')})` });
    if (w.viaDecree != null && !!hit.viaDecree !== w.viaDecree) fails.push({ kind: '시행령 표시 다름', detail: `${w.at}: viaDecree ${!!hit.viaDecree}` });
    if (w.viaDecree && !(hit.decree?.length || hit.decreeNote)) fails.push({ kind: '시행령 표시 다름', detail: `${w.at}: 시행령 조문도 ‘직접 확인’ 안내도 없음` });
    // 이은 시행령 조문과 안내 — decree: { at: [조…] | [](못 찾음), note: 정규식 }
    if (w.decree) {
      const got = (hit.decree ?? []).map((d) => d.at);
      if (JSON.stringify(got) !== JSON.stringify(w.decree.at ?? got)) fails.push({ kind: '시행령 조문 다름', detail: `${w.at}: 기대 ${(w.decree.at ?? []).join(', ') || '없음'} ／ 실제 ${got.join(', ') || '없음'}` });
      if (w.decree.note && !re(w.decree.note).test(hit.decreeNote ?? '')) fails.push({ kind: '시행령 안내 다름', detail: `${w.at}: 기대 /${w.decree.note}/ ／ 실제 ${hit.decreeNote ?? '없음'}` });
    }
    if (w.duty != null && !!hit.duty !== w.duty) fails.push({ kind: '의무 안내 다름', detail: `${w.at}: duty ${!!hit.duty}` });
    if (w.named != null && hit.named !== w.named) fails.push({ kind: '조례 이름 다름', detail: `${w.at}: 기대 ${w.named}, 실제 ${hit.named ?? '없음'}` });
  }
  for (const w of ex.notKind ?? []) { const hit = at(w).find((x) => w.kinds.includes(x.kind)); if (hit) fails.push({ kind: '오탐', detail: `${w.at}이(가) ${hit.kind}로 나옴` }); }
  if (ex.count != null && res.count !== ex.count) fails.push({ kind: res.count > ex.count ? '오탐' : '놓침', detail: `맡긴 사항 ${res.count}건(기대 ${ex.count}건): ${items.filter((x) => ['must', 'cond', 'may'].includes(x.kind)).map((x) => `${x.at}(${x.kind})`).join(', ')}` });
  if (ex.note && !String(res.note ?? '').includes(ex.note)) fails.push({ kind: '안내 다름', detail: `“${ex.note}”이(가) 안내에 없음: ${res.note ?? '(안내 없음)'}` });
  return { got };
}

/** B. 다른 지자체 고르기(+ 표) */
function runPeers(c, fails) {
  const { pickPeers } = need('peers');
  const home = resolveHome(c.home ?? '대전광역시');
  const r = pickPeers({ home, mandate: c.mandate, ours: c.ours ?? [], candidates: c.candidates, lawEffective: c.lawEffective ?? null });
  const orgs = (list) => list.map((x) => x.org);
  const got = { existing: r.existing, action: r.action, listed: r.listed.map((x) => `${x.org}(${x.tier}${x.flag ? ', ' + x.flag : ''})`), folded: r.folded.map((x) => `${x.org}(${x.tier}, ${x.why})`) };
  const ex = c.expect ?? {};
  if ('existing' in ex && (r.existing ?? null) !== ex.existing) fails.push({ kind: '우리 기관 조례 다름', detail: `기대 ${ex.existing ?? '없음'}, 실제 ${r.existing ?? '없음'}` });
  if (ex.action && r.action !== ex.action) fails.push({ kind: '제정·개정 안내 다름', detail: `기대 ${ex.action}, 실제 ${r.action}` });
  for (const o of ex.listed ?? []) if (!orgs(r.listed).includes(o)) fails.push({ kind: '놓침', detail: `${o}이(가) 기본 목록에 없음` });
  if (ex.first && r.listed[0]?.org !== ex.first) fails.push({ kind: '차례 다름', detail: `맨 앞 기대 ${ex.first}, 실제 ${r.listed[0]?.org ?? '없음'}` });
  if (ex.order && JSON.stringify(orgs(r.listed).filter((o) => ex.order.includes(o))) !== JSON.stringify(ex.order)) fails.push({ kind: '차례 다름', detail: `기대 ${ex.order.join(' > ')}, 실제 ${orgs(r.listed).join(' > ')}` });
  for (const [o, t] of Object.entries(ex.tier ?? {})) { const x = [...r.listed, ...r.folded].find((y) => y.org === o); if (!x) fails.push({ kind: '놓침', detail: `${o}이(가) 어디에도 없음` }); else if (x.tier !== t) fails.push({ kind: '등급 다름', detail: `${o} — 기대 ${t}, 실제 ${x.tier}` }); }
  for (const o of ex.folded ?? []) { if (orgs(r.listed).includes(o)) fails.push({ kind: '오탐', detail: `${o}이(가) 기본 목록에 있음(접어야 함)` }); else if (!orgs(r.folded).includes(o)) fails.push({ kind: '놓침', detail: `${o}이(가) 접힌 목록에도 없음(지우면 안 됨)` }); }
  for (const o of ex.notListed ?? []) if ([...orgs(r.listed), ...orgs(r.folded)].includes(o)) fails.push({ kind: '오탐', detail: `${o}이(가) 목록에 있음` });
  // 처음 만드는 조례 — 같은 급에서 같은 법을 인용한 조례가 없음. 비슷한 조례(이름만 닮음, 다른 급)는 참고로만
  if ('firstMade' in ex && !!r.firstMade !== ex.firstMade) fails.push({ kind: '처음 만드는 조례 판단 다름', detail: `기대 ${ex.firstMade}, 실제 ${!!r.firstMade}` });
  for (const o of ex.similar ?? []) if (!(r.similar ?? []).some((x) => x.org === o)) fails.push({ kind: '놓침', detail: `${o}이(가) ‘비슷한 조례’에 없음` });
  if (ex.message && !re(ex.message).test(r.message)) fails.push({ kind: '안내 다름', detail: `기대 /${ex.message}/, 실제 ${r.message}` });
  for (const [o, f] of Object.entries(ex.flag ?? {})) { const x = [...r.listed, ...r.folded].find((y) => y.org === o); if (!x?.flag?.includes(f)) fails.push({ kind: '알림 다름', detail: `${o}에 “${f}” 알림 없음(실제 ${x?.flag ?? '없음'})` }); }
  if (ex.table || ex.extras) {
    const { compareTable } = need('compare');
    const t = compareTable(c.items, r.listed);
    got.table = t.rows.map((row) => ({ id: row.id, part: row.part ?? null, cells: Object.fromEntries(Object.entries(row.cells).map(([o, v]) => [o, v.map((a) => `${a.label}(${a.title}) ${a.how}`).join(' / ') || null])) }));
    got.extras = t.extras.map((x) => `${x.title}(${x.count})`);
    for (const [id, want] of Object.entries(ex.table ?? {})) {
      const row = t.rows.find((x) => x.id === id && !x.part);
      if (!row) { fails.push({ kind: '표 다름', detail: `${id} 줄이 없음` }); continue; }
      for (const [o, w] of Object.entries(want)) {
        const cell = row.cells[o] ?? [];
        const text = cell.map((a) => `${a.label}(${a.title})`).join(' / ');
        if (w === null ? cell.length : !cell.length || !re(w).test(text)) fails.push({ kind: '표 다름', detail: `${id} × ${o} — 기대 ${w ?? '빈칸'}, 실제 ${text || '빈칸'}` });
      }
    }
    for (const w of ex.extras ?? []) { const x = t.extras.find((y) => re(w.title).test(y.title)); if (!x) fails.push({ kind: '표 다름', detail: `‘여러 곳이 더 둔 조’에 ${w.title} 없음` }); else if (w.count != null && x.count !== w.count) fails.push({ kind: '표 다름', detail: `${w.title} — 기대 ${w.count}곳, 실제 ${x.count}곳` }); }
  }
  return { got };
}

/** C. 뼈대 초안 */
async function runSkeleton(c, fails) {
  const { buildSkeleton } = need('skeleton');
  const { enactLines } = await import('../../src/enact-cli.js');
  const { parseArticle } = await import('../../src/ordinance/structure.js');
  const { laws } = c.lawText ? await lawsOf({ lawText: c.lawText }) : { laws: [] };
  const home = resolveHome(c.home ?? '대전광역시');
  const d = buildSkeleton({ home, items: c.items, allItems: c.allItems ?? c.items.length, peers: c.peers ?? [], laws });
  const parsed = d.articles.map((a) => parseArticle({ text: `제${a.jo}조(${a.title}) ${a.text}` }));
  const lines = enactLines(d, parsed).map((l) => l.trim());
  const titles = d.articles.map((a) => a.title);
  const got = { title: d.title, lines, addenda: d.addenda, marks: d.articles.flatMap((a) => (a.marks ?? []).map((m) => `${a.title}: ${m.kind} — ${short(m.why ?? '', 50)}`)), skipped: d.skipped, basis: Object.fromEntries(d.articles.map((a) => [a.title, a.basis])) };
  const ex = c.expect ?? {};
  if (ex.titles) {
    if (ex.titlesMatch === 'loose') { for (const w of ex.titles) if (!titles.some((t) => t.includes(w) || w.split(/의\s|\s/).every((p) => t.includes(p)))) fails.push({ kind: '조 제목 다름', detail: `“${w}”에 해당하는 조가 없음: ${titles.join(', ')}` }); }
    else if (JSON.stringify(ex.titles) !== JSON.stringify(titles)) fails.push({ kind: '조 제목 다름', detail: `기대 ${ex.titles.join(', ')} ／ 실제 ${titles.join(', ')}` });
  }
  if (ex.titlesOrder) { let i = 0; for (const t of titles) if (i < ex.titlesOrder.length && t.includes(ex.titlesOrder[i])) i++; if (i < ex.titlesOrder.length) fails.push({ kind: '조 차례 다름', detail: `기대 차례 ${ex.titlesOrder.join(' > ')} ／ 실제 ${titles.join(', ')}` }); }
  for (const r of ex.titlesHas ?? []) if (!titles.some((t) => re(r).test(t))) fails.push({ kind: '조 제목 다름', detail: `이 제목의 조가 없음: ${r} ／ 실제 ${titles.join(', ')}` });
  for (const r of ex.titlesNot ?? []) { const t = titles.find((x) => re(r).test(x)); if (t) fails.push({ kind: '조 제목 다름', detail: `있으면 안 되는 조: ${t}` }); }
  for (const r of ex.linesHas ?? []) if (!lines.some((x) => re(r).test(x))) fails.push({ kind: '조문 줄 다름', detail: `이 줄이 없음: ${r}` });
  for (const r of ex.linesNot ?? []) { const hit = lines.find((x) => re(r).test(x)); if (hit) fails.push({ kind: '조문 줄 다름', detail: `있으면 안 되는 줄: ${short(hit, 90)}` }); }
  for (const r of ex.addendaHas ?? []) if (!d.addenda.some((x) => re(r).test(x))) fails.push({ kind: '부칙 다름', detail: `이 줄이 없음: ${r} ／ 실제 ${d.addenda.join(' ｜ ')}` });
  for (const m of ex.marks ?? []) if (!d.articles.some((a) => (!m.article || re(m.article).test(a.title)) && (a.marks ?? []).some((x) => x.kind === m.kind))) fails.push({ kind: '확인 표시 빠짐', detail: `${m.article ? m.article + ' 조에 ' : ''}‘${m.kind}’ 표시 없음` });
  for (const s of ex.skipped ?? []) if (!(d.skipped ?? []).some((x) => re(s.title).test(x.title) && re(s.why).test(x.why))) fails.push({ kind: '가져오지 않은 조문 다름', detail: `${s.title} — ‘${s.why}’ 까닭으로 목록에 없음` });
  for (const [t, want] of Object.entries(ex.basis ?? {})) {
    const a = d.articles.find((x) => re(t).test(x.title));
    if (!a) fails.push({ kind: '근거 번호 다름', detail: `${t} 조가 없음` });
    else for (const b of want) if (!(a.basis ?? []).includes(b)) fails.push({ kind: '근거 번호 다름', detail: `${a.title}에 ${b} 없음(실제 ${(a.basis ?? []).join(', ')})` });
  }
  return { got };
}

/** D. 빠짐 대조 */
function runCover(c, fails) {
  const { coverage } = need('cover');
  const r = coverage(c.items, c.draft);
  const got = r.map((x) => ({ id: x.id, cover: x.cover, level: x.level, why: x.why }));
  const ex = c.expect ?? {};
  const of = (id) => r.find((x) => x.id === id);
  for (const [id, w] of Object.entries(ex.cover ?? {})) { const x = of(id); if (x?.cover !== w) fails.push({ kind: '대조 다름', detail: `${id} — 기대 ${w}, 실제 ${x?.cover ?? '없음'}` }); }
  for (const [id, w] of Object.entries(ex.level ?? {})) { const lv = of(id)?.level ?? null; if (lv !== w) fails.push({ kind: w && (!lv || (w === 'error' && lv !== 'error')) ? '놓침' : '오탐', detail: `${id} 등급 — 기대 ${w ?? '없음'}, 실제 ${lv ?? '없음'}` }); }
  for (const [id, ws] of Object.entries(ex.notLevel ?? {})) { const lv = of(id)?.level ?? null; if (ws.includes(lv)) fails.push({ kind: '오탐', detail: `${id}이(가) ${lv}` }); }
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
    r = c.part === 'A' ? await runMandate(c, fails) : c.part === 'B' ? runPeers(c, fails) : c.part === 'C' ? await runSkeleton(c, fails) : runCover(c, fails);
  } catch (e) {
    return { id: c.id, status: '실패', fails: [{ kind: e.missing ? '아직 없음' : '채점 중 오류', detail: short(e.missing ? e.message : e.stack ?? e.message, 300) }], got: null };
  }
  if (r.skip) return { id: c.id, status: '건너뜀', fails: [{ kind: '건너뜀', detail: r.skip }], got: r.got ?? null };
  return { id: c.id, status: fails.length ? '실패' : '통과', fails, got: r.got };
}
