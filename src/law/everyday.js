/**
 * 일상어로 조례 찾기 — “킥보드”를 치면 제명에 쓰는 “개인형 이동장치”로도 찾는다(2026. 12. 14.).
 * 낱말 사전은 data/everyday-words.json(2026. 12. 17. config/에서 옮김). 판정 규칙이 아니라 검색 도우미지만,
 * 낱말마다 근거 조문(basis)을 적고 근거가 없으면 “우리 판단”이라고 적는다 — 형식은 checkTable이 살핀다.
 * 보완(코덱스ㆍ안티그래비티 검토 2026. 12. 15.)
 *   - 원래 결과가 이미 가득 찼거나 제목이 똑같은 조례를 찾았으면 더 찾지 않는다(정확한 제목으로 부르는 곳이 느려지지 않게)
 *   - 확장 조회는 함께(병렬) 하고, 제목에 그 낱말이 든 것을 먼저 고른 뒤 개수를 자른다
 *   - “전동 킥보드 주차”처럼 여러 낱말이면 낱말을 더 많이 담은 제목을 앞에, 모두 담은 것이 있으면 그것만
 *   - “담배소매인”처럼 일상어를 품은 다른 제명 낱말은 바꾸지 않는다(skip)
 */
import { readFileSync } from 'node:fs';

export const OUR_CALL = '우리 판단';
// 「법령명」 제N조(의N) … 로 시작하는 근거 조문
const CITE = /^「[^」]+」\s*제\d+조(?:의\d+)?/;

/** 낱말 사전의 형식 문제 목록 — 빈 목록이면 이상 없음 (사람이 손으로 더하므로 시험에서 살핀다) */
export function checkTable(table) {
  const out = [];
  const words = table?.words;
  if (!Array.isArray(words)) return ['words 목록이 없습니다'];
  const seen = new Set();
  words.forEach((e, i) => {
    const at = `${i + 1}번째(${e?.word ?? '?'})`;
    if (typeof e?.word !== 'string' || !e.word.trim()) { out.push(`${at}: word가 비었습니다`); return; }
    const key = e.word.replace(/\s+/g, '').toLowerCase();
    if (seen.has(key)) out.push(`${at}: 같은 낱말이 두 번 있습니다`);
    seen.add(key);
    if (!Array.isArray(e.terms) || !e.terms.length || e.terms.some((t) => typeof t !== 'string' || !t.trim())) out.push(`${at}: terms(법령 용어)가 비었습니다`);
    if (typeof e.basis !== 'string' || !(e.basis === OUR_CALL || CITE.test(e.basis))) out.push(`${at}: basis는 「법령명」 제N조… 또는 “${OUR_CALL}”이어야 합니다`);
    if (e.skip != null && (!Array.isArray(e.skip) || e.skip.some((t) => typeof t !== 'string'))) out.push(`${at}: skip은 낱말 목록이어야 합니다`);
  });
  return out;
}

export const TABLE = JSON.parse(readFileSync(new URL('../../data/everyday-words.json', import.meta.url), 'utf8'));
// 형식이 틀린 줄은 건너뛴다(사전 한 줄 실수로 검색 전체가 멈추지 않게)
const GOOD = TABLE.words.filter((e) => typeof e?.word === 'string' && e.word.trim() && Array.isArray(e.terms) && e.terms.length);
const WORDS = Object.fromEntries(GOOD.map((e) => [e.word, e.terms]));
const SKIP = Object.fromEntries(GOOD.filter((e) => e.skip?.length).map((e) => [e.word, e.skip]));
const norm = (s) => String(s ?? '').replace(/\s+/g, '').toLowerCase();
const GENERIC = /^(?:조례|규칙|시행규칙|조례안|관련|관한|대한)$/;

/** 검색어에 든 일상어 → 함께 찾을 제명 낱말 목록 [{ from, to }] (검색어에 이미 있는 낱말은 뺌, 최대 3개) */
export function everydayTerms(query) {
  const q = norm(query);
  const out = new Map();
  // 긴 낱말 먼저 — “전동킥보드”가 “킥보드”보다 앞서 잡히게
  for (const from of Object.keys(WORDS).sort((a, b) => b.length - a.length)) {
    if (!q.includes(norm(from))) continue;
    if ((SKIP[from] ?? []).some((w) => q.includes(norm(w)))) continue;
    if ([...out.values()].some((f) => norm(f).includes(norm(from)))) continue;
    for (const to of WORDS[from]) if (!q.includes(norm(to)) && !out.has(to)) out.set(to, from);
  }
  return [...out].slice(0, 3).map(([to, from]) => ({ from, to }));
}

/** 바꾸지 않은 나머지 낱말(“킥보드 안전”의 “안전”) — 결과 제목에 함께 있으면 앞에 둔다 */
const restWords = (query, terms) => String(query ?? '').split(/\s+/).map(norm).filter((w) => w.length >= 2 && !GENERIC.test(w) && !terms.some((t) => w.includes(norm(t.from)) || norm(t.from).includes(w)));

/**
 * 원래 검색 결과 뒤에 일상어로 찾은 것을 붙인다. 붙인 줄에는 via(찾은 제명 낱말)와 viaFrom(친 낱말)을 단다.
 * search(q) → 조례 목록(mst로 겹침을 가린다). 하나가 실패해도 나머지는 살린다
 */
export async function withEveryday(query, first, search, limit = 30) {
  if (first.length >= limit) return first;
  if (first.some((r) => norm(r.name) === norm(query))) return first;
  const terms = everydayTerms(query);
  if (!terms.length) return first;
  const rest = restWords(query, terms);
  const lists = await Promise.all(terms.map((t) => search(t.to).catch(() => [])));
  const seen = new Set(first.map((r) => r.mst));
  const cand = new Map();
  terms.forEach((t, i) => {
    // 법제처 검색은 낱말을 느슨하게 맞춰(“여비”로 “노인장기요양급여 비용”) 제명에 그 낱말이 실제로 든 것만 — 자르기 전에 거른다
    for (const r of lists[i]) {
      if (seen.has(r.mst) || cand.has(r.mst) || !norm(r.name).includes(norm(t.to))) continue;
      cand.set(r.mst, { ...r, via: t.to, viaFrom: t.from });
    }
  });
  const want = [...terms.map((t) => t.to), ...rest];
  const hits = (r) => want.filter((w) => norm(r.name).includes(norm(w))).length;
  let more = [...cand.values()].map((r) => ({ r, n: hits(r) }));
  // 낱말을 모두 담은 제목이 있으면 그것만(“전동 킥보드 주차” → 킥보드 주차 조례), 없으면 많이 담은 순
  if (want.length > 1 && more.some((x) => x.n === want.length)) more = more.filter((x) => x.n === want.length);
  more.sort((a, b) => b.n - a.n);
  return [...first, ...more.map((x) => x.r)].slice(0, limit);
}
