/**
 * 위임조례 만들기 도우미 — 조문 비교표(설계 3.4)
 *   행: 맡긴 사항(M1 …)과 그 세부 담을 것. 열: 고른 지자체.
 *   칸: 그 지자체 조례의 조 가운데 (1) 맡긴 조를 인용한 조, 없으면 (2) 조 제목에 세부 낱말이 든 조. 목적 조는 칸에 넣지 않는다.
 *   빈 칸은 “이 지자체는 이 사항을 따로 쓰지 않음”으로 보인다(빈 칸도 정보).
 *   표 아래: 어느 칸에도 걸리지 않은 조를 tocMatrix(src/enact/reference.js)로 묶어 “여러 곳이 더 둔 조”(두 곳 이상)로.
 * 칸을 채우는 기준은 우리 판단(목적 조에 근거 조를 적는 표준은 길라잡이 87쪽).
 */
import { findCitations } from '../impact/citations.js';
import { tocMatrix } from '../enact/reference.js';
import { baseLawName } from './decree.js';
import { COUNTED } from './mandate.js';

export const EMPTY_CELL = '이 지자체는 이 사항을 따로 쓰지 않음';
const joOf = (at) => String(at ?? '').match(/^제(\d+)조(?:의(\d+))?(?:제(\d+)항)?(?:제(\d+)호)?/);
const isPurpose = (a) => /^목적$/.test(String(a.title ?? '').trim());
const nsp = (s) => String(s ?? '').replace(/\s+/g, '');

/**
 * 그 조례에서 맡긴 조(같은 법, 시행령, 시행규칙의 그 조)를 인용한 조 라벨
 *   항ㆍ호를 적지 않은 인용(“법 제11조에 따라”)은 그 조로 본다. 다른 항ㆍ호를 분명히 적은 인용(맡긴 것은 제5항, 인용은 제1항)은 뺀다(Codex 검토 4).
 *   시행령과 시행규칙은 따로 본다(Codex 검토 12).
 */
export function citingLabels(peer, item) {
  const m = joOf(item.at);
  if (!m) return new Set();
  const jo = +m[1], sub = m[2] ? +m[2] : 0, hang = m[3] ? +m[3] : 0, ho = m[4] ? +m[4] : 0;
  const rank = /시행규칙$/.test(item.law) ? 2 : /시행령$/.test(item.law) ? 1 : 0;
  const fits = (h, o) => (!hang || !h || h === hang) && (!ho || !o || !h || o === ho);
  const word = rank === 1 ? '(?:(?<![가-힣])영|시행령」?)' : '(?:(?<![가-힣])규칙|시행규칙」?)';
  const decreeRe = new RegExp(`${word}\\s*제${jo}조${sub ? `의${sub}` : '(?!의\\d)'}(?!\\d)(?:\\s*제(\\d+)항)?(?:\\s*제(\\d+)호)?`, 'g');
  const out = new Set();
  for (const c of findCitations({ articles: peer.articles ?? [] }, baseLawName(item.law))) {
    if (!rank && c.kind === 'law' && c.locs.some((l) => l.jo === jo && (l.joSub ?? 0) === sub && fits(l.hang ?? 0, l.ho ?? 0))) out.add(c.article.label);
    if (rank && c.kind === 'decree' && [...c.context.matchAll(decreeRe)].some((x) => fits(+(x[1] ?? 0), +(x[2] ?? 0)))) out.add(c.article.label);
  }
  return out;
}

// “시장의 책무”·“도지사의 책무”·“책무”는 같은 조 — 기관장 말을 떼고 묶는다
const headless = (t) => String(t ?? '').replace(/^[가-힣]*(?:시장|도지사|지사|구청장|군수)의\s*/, '');
/**
 * 그 조례에서 맡긴 사항을 쓴 조 — cited: 맡긴 조를 인용한 조, worded: 조 제목에 세부 낱말이 든 조(목적·정의 조는 빼고)
 * 뼈대 초안(skeleton.js)도 이것으로 가져올 조를 고른다
 */
export function peerArticlesFor(peer, item) {
  const arts = (peer.articles ?? []).filter((a) => !isPurpose(a) && !/^정의$/.test(String(a.title ?? '').trim()));
  const cite = citingLabels(peer, item);
  const cited = arts.filter((a) => cite.has(a.label));
  const byWord = (w) => arts.filter((a) => nsp(a.title).includes(nsp(w)));
  const uniq = (xs) => [...new Map(xs.map((a) => [a.label, a])).values()];
  const worded = uniq((item.parts ?? []).flatMap(byWord));
  // 제목에 없으면 본문에서(설계 3.4 “조 제목이나 본문”, Codex 검토 14) — 비교표만 쓰고, 뼈대 초안은 인용ㆍ제목으로만 가져온다
  const byBody = (w) => arts.filter((a) => !nsp(a.title).includes(nsp(w)) && nsp(a.text).includes(nsp(w)));
  const inBody = worded.length ? [] : uniq((item.parts ?? []).flatMap(byBody));
  return { cited, worded, byWord, inBody, byBody };
}
const cellOf = (a, how) => ({ label: a.label, title: a.title ?? '', text: a.text ?? '', how });

/**
 * @param items 맡긴 사항(mandates의 items 꼴) — must·cond·may만 표에 둔다
 * @param peers 고른 조례 [{ org, name, articles: [{ label, title, text }] }]
 * @returns { orgs, rows: [{ id, part?, title, cells: { 기관: [칸…] } }], extras: [{ title, count, cells }], empty: 빈 칸 글 }
 */
export function compareTable(items, peers) {
  const rows = [];
  // 한 기관에서 조례를 둘 이상 고르면 칸을 조례마다 따로 둔다 — 뒤 조례가 앞 칸을 덮어쓰지 않게(Codex 검토 14)
  const many = (org) => peers.filter((p) => p.org === org).length > 1;
  const colOf = (p) => (many(p.org) ? `${p.org} 「${p.name ?? ''}」` : p.org);
  const used = new Map(peers.map((p) => [colOf(p), new Set()]));
  for (const it of items.filter((x) => COUNTED.has(x.kind))) {
    const parts = it.parts ?? [];
    const row = { id: it.id, title: `${it.title ?? ''} (${it.at})`.trim(), cells: {} };
    const partRows = parts.map((p) => ({ id: it.id, part: p, title: p, cells: {} }));
    for (const peer of peers) {
      const col = colOf(peer);
      const { cited, worded, inBody, byWord, byBody } = peerArticlesFor(peer, it);
      row.cells[col] = cited.length ? cited.map((a) => cellOf(a, '인용')) : worded.length ? worded.map((a) => cellOf(a, '낱말')) : inBody.map((a) => cellOf(a, '본문 낱말'));
      partRows.forEach((pr) => { const t = byWord(pr.part); pr.cells[col] = t.length ? t.map((a) => cellOf(a, '낱말')) : byBody(pr.part).map((a) => cellOf(a, '본문 낱말')); });
      for (const c of [...row.cells[col], ...partRows.flatMap((pr) => pr.cells[col])]) used.get(col).add(c.label);
    }
    rows.push(row, ...partRows);
  }
  const rest = peers.map((p) => ({ id: colOf(p), toc: (p.articles ?? []).filter((a) => !isPurpose(a) && !used.get(colOf(p)).has(a.label)).map((a) => ({ label: a.label, title: headless(a.title) })) }));
  // ‘여러 곳이 더 둔 조’는 기관 수로 센다(한 기관의 조례 둘은 한 곳)
  const orgOfCol = (k) => peers.find((p) => colOf(p) === k)?.org ?? k;
  const extras = tocMatrix(rest).map((r) => ({ title: r.title, count: new Set(Object.keys(r.cells).map(orgOfCol)).size, cells: r.cells })).filter((r) => r.count >= 2);
  return { orgs: peers.map(colOf), rows, extras, empty: EMPTY_CELL };
}
