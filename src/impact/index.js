/**
 * 영향받는 자치법규 찾기
 *   1) 법제처 본문검색으로 개정 대상 법령명이 들어간 조례·규칙 후보를 모으고
 *   2) 후보마다 조문을 받아 실제 인용 위치를 뽑은 뒤 (본문검색은 낱말 단위라 엉뚱한 후보가 많다)
 *   3) 개정안의 변경 위치와 맞대어 영향 정도를 매긴다.
 */
import { searchOrdinanceCandidates, getOrdinance } from '../law/api.js';
import { findCitations } from './citations.js';
import { billChanges, assessCitation, withRename, localGovProvisions, SEVERITY } from './assess.js';
import { getHome, homeScope, homeOnly } from '../home.js';

/**
 * @param opts { home: 우리 기관(기본 설정값), scope: 'all' 본청+소속 시·군·구 | 'city' 우리 기관만, maxOrdinances }
 */
export async function findImpact(result, { home = getHome(), scope = 'all', maxOrdinances = 400 } = {}) {
  const lawName = result.bill.lawName;
  const ops = result.amend.ops.filter((op) => op.loc); // 별표·서식 지시(위치 없음)는 빼고
  const local = localGovProvisions(ops);
  if (!lawName) return { lawName: null, skipped: '개정 대상 법령명을 찾지 못함 (지침형 등)', ordinances: [], local };

  const changes = billChanges(ops, lawName);
  const titles = changedTitles(result, changes);
  // 제명 개정 — 이름이 바뀌면 인용한 조례 모두 정비 대상
  const rename = result.amend.ops.find((op) => op.type === 'rename');
  const candidates = await searchOrdinanceCandidates(lawName, scope === 'city' ? homeOnly(home) : homeScope(home));
  const ordinances = [];
  const errors = [];
  // 상한에 걸려도 본청 조례는 빠지지 않게 본청 후보를 먼저 본다
  candidates.sort((x, y) => (x.org === home.org ? 0 : 1) - (y.org === home.org ? 0 : 1));
  for (const c of candidates.slice(0, maxOrdinances)) {
    let ord;
    try { ord = await getOrdinance(c.mst); } catch (e) { errors.push(`${c.name}: ${e.message}`); continue; }
    const cites = findCitations(ord, lawName);
    if (!cites.length) continue; // 낱말만 겹친 후보
    const assessed = cites.map((ct) => ({ ...ct, ...withRename(assessCitation(ct, changes, titles), rename, ct) }))
      .sort((a, b) => SEVERITY[b.level] - SEVERITY[a.level]);
    const level = assessed.reduce((a, x) => (SEVERITY[x.level] > SEVERITY[a] ? x.level : a), 'none');
    const basis = assessed.some((x) => x.basis);
    ordinances.push({ basis, mst: ord.mst, name: ord.name, kind: ord.kind, org: ord.org, department: ord.department, effective: ord.effective, link: ord.link, level, citations: assessed });
  }
  // 영향 정도 → 본청 먼저 → 기관 → 근거 법령 → 이름
  const cityFirst = (o) => (o.org === home.org ? 0 : 1);
  ordinances.sort((a, b) => SEVERITY[b.level] - SEVERITY[a.level] || cityFirst(a) - cityFirst(b)
    || (a.org ?? '').localeCompare(b.org ?? '', 'ko') || b.basis - a.basis || a.name.localeCompare(b.name, 'ko'));
  return {
    lawName, home: home.org, region: home.sidoKey, scope, titles,
    candidates: candidates.length,
    truncated: candidates.truncated ?? null, // 검색 결과가 쪽 수 상한에서 잘렸으면 { read, total }
    checked: Math.min(candidates.length, maxOrdinances),
    ordinances,
    local,
    errors,
  };
}

/** 대비표에서 개정된 조의 제목을 모은다 (조 머리 단위의 title) */
function changedTitles(result, changes) {
  const touched = new Set(changes.map((c) => `${c.loc.jo}-${c.loc.joSub || 0}`));
  const out = new Map();
  for (const row of result.table.rows ?? []) {
    for (const p of row.pairs ?? []) {
      const u = p.n ?? p.o;
      if (!u || u.level !== 'jo' || !u.title) continue;
      const k = `${u.loc.jo}-${u.loc.joSub || 0}`;
      if (touched.has(k) && !out.has(k)) out.set(k, { loc: { doc: null, jo: u.loc.jo, joSub: u.loc.joSub || 0, hang: 0, ho: 0, hoSub: 0, mok: 0 }, title: u.title });
    }
  }
  return [...out.values()];
}
