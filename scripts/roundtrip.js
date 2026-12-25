/**
 * 왕복 시험 — 실제 조례에 무작위 수정을 넣어 개정문을 만들고, 그 개정문 글만 다시 읽어 현행 조문에 적용했을 때
 * 처음 의도한 개정 결과와 글자까지 같은지 본다. 개정문을 만드는 코드(render.js)와 읽는 코드(bill/amend-text.js)가 서로를 검사한다.
 *
 *   node scripts/roundtrip.js [조례 수] [조례마다 개정 횟수] [씨앗]
 *   저장본으로 돈다 — 키가 없어도 되고, 씨앗이 같으면 결과도 같다. 틀린 사례는 out/roundtrip.json
 */
process.env.LAW_OFFLINE = '1';
process.env.LAW_OC = '';
import fs from 'node:fs';
import path from 'node:path';

const { listOrgOrdinances, getOrdinance } = await import('../src/law/api.js');
const { structureOrdinance } = await import('../src/ordinance/structure.js');
const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
const { buildAmendment } = await import('../src/ordinance/render.js');
const { parseAmendment } = await import('../src/bill/amend-text.js');
const { locKey } = await import('../src/bill/location.js');
const { ROOT } = await import('../src/config.js');

const [maxOrd = 0, rounds = 3, seed = 20261102] = process.argv.slice(2).map(Number);

// 씨앗이 같으면 같은 결과 (mulberry32)
let s = seed >>> 0;
const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const norm = (t) => String(t ?? '').replace(/\s+/g, '');
const stripLead = (t) => norm(t).replace(/^(?:제\d+조(?:의\d+)?\([^)]*\)|[①-⑳㉑-㉟㊱-㊿]|\d+(?:의\d+)?\.|[가-하]\.)/, '');

const wordsOf = (text) => [...new Set(String(text).match(/[가-힣]{3,}/g) ?? [])].filter((w) => text.split(w).length === 2);
const labelOf = (a) => `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}`;
const usable = (st) => st.articles.filter((a) => !a.deleted && a.units?.length);

/** 한 번의 개정 — 서로 다른 조 1~3곳에 지시 하나씩 */
function randomEdits(st) {
  const arts = [...usable(st)].sort(() => rnd() - 0.5).slice(0, 1 + Math.floor(rnd() * 3));
  const edits = [];
  for (const a of arts) {
    const units = a.units.filter((u) => u.text?.trim());
    const u = units.length ? pick(units) : null;
    const kind = pick(['replace', 'replace', 'replace', 'title', 'deleteHo', 'insertHo', 'insertJo', 'rewrite']);
    const L = labelOf(a);
    if (kind === 'replace' && u) {
      const w = wordsOf(u.text);
      if (w.length) { const f = pick(w); edits.push({ type: 'replace', target: locKey(u.loc), find: f, replace: `${f}변경` }); continue; }
    }
    if (kind === 'title' && a.title) { edits.push({ type: 'title', target: L, replace: `${a.title} 등` }); continue; }
    if (kind === 'deleteHo') {
      const ho = a.units.filter((x) => x.level === 'ho');
      if (ho.length > 1) { edits.push({ type: 'delete', target: locKey(pick(ho).loc) }); continue; }
    }
    if (kind === 'insertHo') {
      const ho = a.units.filter((x) => x.level === 'ho' && !x.loc.hoSub);
      if (ho.length) {
        const last = ho.reduce((m, x) => ((x.loc.hang || 0) === (ho[0].loc.hang || 0) && x.loc.ho > m.loc.ho ? x : m), ho[0]);
        edits.push({ type: 'insert', target: locKey({ ...last.loc, ho: last.loc.ho + 1, mok: 0 }), text: '시험을 위하여 새로 넣은 호' });
        continue;
      }
    }
    if (kind === 'insertJo' && !a.joSub) {
      const n = st.articles.filter((x) => x.jo === a.jo).length;
      edits.push({ type: 'insert', target: `${L}의${n}`, title: '시험 조문', text: '시험을 위하여 새로 넣은 조문이다.' });
      continue;
    }
    if (kind === 'rewrite' && u && u.level !== 'jo') { edits.push({ type: 'rewrite', target: locKey(u.loc), text: '시험을 위하여 고쳐 쓴 글이다.' }); continue; }
  }
  return edits;
}

/** 개정 결과 → { 위치: 글 } (삭제 뺌, 머리 번호 뺌) */
function expected(st, applied) {
  const m = new Map(), titles = new Map();
  for (const a of st.articles) { titles.set(labelOf(a), norm(a.title)); for (const u of a.units ?? []) m.set(u.key, stripLead(u.text)); }
  for (const ap of applied) {
    const L = labelOf(ap);
    for (const k of [...m.keys()]) if ((ap.old ?? []).some((u) => u.key === k)) m.delete(k);
    if (ap.deleted) { titles.delete(L); continue; }
    titles.set(L, norm(ap.newTitle));
    for (const u of ap.new ?? []) if (u.status !== 'deleted') m.set(u.key, stripLead(u.text));
  }
  return { m, titles };
}

/** 개정문 글만 읽어 현행에 적용 — 위에서 쓴 결과는 보지 않는다 */
function replay(st, lines) {
  const { ops } = parseAmendment(lines.slice(1)); // 첫 줄은 “○○ 조례 일부를 다음과 같이 개정한다” — 지시가 아니다
  const m = new Map(), titles = new Map();
  for (const a of st.articles) { titles.set(labelOf(a), norm(a.title)); for (const u of a.units ?? []) m.set(u.key, String(u.text ?? '')); }
  const under = (k, key) => k === key || k.startsWith(`${key}제`) || (k.startsWith(key) && /제\d+호$/.test(key) && /^[가-하]목$/.test(k.slice(key.length)));
  for (const op of ops) {
    const key = op.loc ? locKey(op.loc) : null;
    const L = op.loc ? labelOf(op.loc) : null;
    const body = (op.body ?? []).map(norm).filter(Boolean);
    if (op.type === 'replace') {
      if (op.part === '제목') { const t = titles.get(L) ?? ''; const bare = (v) => norm(v).replace(/^\(|\)$/g, ''); titles.set(L, op.pairs.reduce((x, [a, b]) => x.split(bare(a)).join(bare(b)), t)); continue; }
      const hit = [...m.keys()].filter((k) => (/외의 부분/.test(op.part ?? '') ? k === key : under(k, key)));
      for (const k of hit) m.set(k, op.pairs.reduce((x, [a, b]) => (x.includes(a) ? x.split(a).join(b ?? '') : norm(x).split(norm(a)).join(norm(b ?? ''))), m.get(k)));
    } else if (op.type === 'delete') {
      for (const k of [...m.keys()]) if (under(k, key)) m.delete(k);
      if (!op.loc.hang && !op.loc.ho) titles.delete(L);
    } else if (op.type === 'insert' || op.type === 'rewrite') {
      if (op.part === '제목') { titles.set(L, stripParen(body[0])); continue; }
      if (!op.loc.hang && !op.loc.ho) {
        const hm = (body[0] ?? '').match(/^제\d+조(?:의\d+)?\(([^)]*)\)/);
        if (hm) titles.set(L, norm(hm[1]));
      }
      if (op.type === 'rewrite') for (const k of [...m.keys()]) if (under(k, key)) m.delete(k);
      m.set(key, stripLead(body[0]));
    } else return { unknown: op };
  }
  for (const [k, v] of m) m.set(k, stripLead(v)); // 바꾸기는 띄어쓰기까지 원문대로 하고(“의회 의장”의 “의회의”를 바꾸지 않게) 견줄 때만 다듬는다
  return { m, titles };
}
const stripParen = (t) => norm(t).replace(/^.*\(|\)$/g, '');

function diff(a, b) {
  const out = [];
  for (const [k, v] of a.m) if (b.m.get(k) !== v) out.push({ key: k, want: v, got: b.m.get(k) ?? null });
  for (const k of b.m.keys()) if (!a.m.has(k)) out.push({ key: k, want: null, got: b.m.get(k) });
  for (const [k, v] of a.titles) if (b.titles.get(k) !== v) out.push({ key: `${k} 제목`, want: v, got: b.titles.get(k) ?? null });
  return out;
}

const list = (await listOrgOrdinances('대전광역시', '대전')).sort((a, b) => String(a.mst).localeCompare(String(b.mst)));
const stats = { 조례: 0, 제외: 0, 개정: 0, 지시: 0, 일치: 0, 불일치: 0, 거부: 0, 종류: {} };
const fails = [];
for (const o of maxOrd ? list.slice(0, maxOrd) : list) {
  let st;
  try { st = structureOrdinance(await getOrdinance(o.mst)); } catch { continue; }
  if (!usable(st).length) continue;
  // 법제처 자료에서 부칙 조문이 본문 조문에 섞여 같은 조 번호가 둘인 조례는 뺀다 (대전 4건)
  const nums = st.articles.map(labelOf);
  if (new Set(nums).size !== nums.length) { stats.제외++; continue; }
  stats.조례++;
  for (let r = 0; r < rounds; r++) {
    const edits = randomEdits(st);
    if (!edits.length) continue;
    const v = validateEdits(st, edits);
    stats.거부 += v.rejected?.length ?? 0;
    const ok = v.valid ?? v.ok ?? v.edits ?? [];
    if (!ok.length) continue;
    const applied = applyEdits(st, ok);
    const lines = buildAmendment(st.name, applied);
    stats.개정++; stats.지시 += ok.length;
    for (const e of ok) stats.종류[e.type] = (stats.종류[e.type] ?? 0) + 1;
    const got = replay(st, lines);
    const d = got.unknown ? [{ key: '읽지 못한 지시', got: got.unknown }] : diff(expected(st, applied), got);
    if (d.length) { stats.불일치++; if (fails.length < 200) fails.push({ name: st.name, edits: ok.map(({ type, target, find, replace, text }) => ({ type, target, find, replace, text })), lines, diff: d.slice(0, 4) }); } else stats.일치++;
  }
}
fs.mkdirSync(path.join(ROOT, 'out'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'out', 'roundtrip.json'), JSON.stringify({ seed, stats, fails }, null, 1));
console.log(JSON.stringify(stats));
if (stats.불일치) process.exitCode = 1; // 틀린 것이 있으면 조용히 지나가지 않게
