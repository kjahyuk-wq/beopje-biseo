/**
 * 영향받는 자치법규 찾기
 *   1) 법제처 본문검색으로 개정 대상 법령명이 들어간 조례·규칙 후보를 모으고
 *   2) 후보마다 조문을 받아 실제 인용 위치를 뽑은 뒤 (본문검색은 낱말 단위라 엉뚱한 후보가 많다)
 *   3) 개정안의 변경 위치와 맞대어 영향 정도를 매긴다.
 */
import { searchOrdinanceCandidates, getOrdinance } from '../law/api.js';
import { findCitations } from './citations.js';
import { billChanges, assessCitation, withRename, withWhole, withUnsure, localGovProvisions, SEVERITY, josa } from './assess.js';
import { parseAmendment } from '../bill/amend-text.js';
import { getHome, homeScope, homeOnly } from '../home.js';
import { parentLawOf, parentLinks, linkFor } from './parent.js';
import { locKey } from '../bill/location.js';

/**
 * 이 의안이 고치는 법령들 — 입법예고안의 법령, 일괄개정안의 다음 법령들, 부칙의 “다른 법률의 개정”(bill.others)
 * 법령마다 따로 맞댄다(다른 법의 제12조 삭제를 우리 조례가 인용한 법의 제12조 삭제로 읽지 않게).
 */
function lawsOf(result) {
  const main = { lawName: result.bill.lawName, kind: result.bill.amendKind, ops: result.amend.ops, main: true };
  const others = (result.bill.others ?? []).map((o) => ({ lawName: o.lawName, kind: o.amendKind, ops: parseAmendment(o.amendLines).ops, from: o.from }));
  return [main, ...others];
}

/**
 * @param opts { home: 우리 기관(기본 설정값), scope: 'all' 본청+소속 시·군·구 | 'city' 우리 기관만, maxOrdinances }
 */
export async function findImpact(result, { home = getHome(), scope = 'all', maxOrdinances = 400 } = {}) {
  const lawName = result.bill.lawName;
  const laws = lawsOf(result);
  // 별표·서식 지시(위치 없음)는 빼고. 다른 법령의 지시는 위치에 그 법령 이름을 단다
  const local = laws.flatMap((L) => localGovProvisions(L.ops.filter((op) => op.loc).map((op) => (L.main ? op : { ...op, loc: { ...op.loc, doc: L.lawName } })), L.main ? result.table : null));
  if (!lawName) return { lawName: null, skipped: '개정 대상 법령명을 찾지 못함 (지침형 등)', ordinances: [], local };

  const byMst = new Map();
  const errors = [];
  let candidates = 0, checked = 0, truncated = null, titles = [];
  for (const L of laws) {
    const ops = L.ops.filter((op) => op.loc);
    const changes = billChanges(ops, L.lawName);
    const ttl = L.main ? changedTitles(result, changes) : [];
    if (L.main) titles = ttl;
    // 제명 개정 — 이름이 바뀌면 인용한 조례 모두 정비 대상
    const rename = L.ops.find((op) => op.type === 'rename');
    const found = await searchOrdinanceCandidates(L.lawName, scope === 'city' ? homeOnly(home) : homeScope(home));
    candidates += found.length;
    if (found.truncated) truncated = found.truncated;
    // 상한에 걸려도 본청 조례는 빠지지 않게 본청 후보를 먼저 본다
    found.sort((x, y) => (x.org === home.org ? 0 : 1) - (y.org === home.org ? 0 : 1));
    checked += Math.min(found.length, maxOrdinances);
    for (const c of found.slice(0, maxOrdinances)) {
      let ord;
      try { ord = await getOrdinance(c.mst); } catch (e) { errors.push(`${c.name}: ${e.message}`); continue; }
      const cites = findCitations(ord, L.lawName);
      if (!cites.length) continue; // 낱말만 겹친 후보
      // 다른 법령의 영향은 의견 행이 법령마다 따로 묶이게 조 앞에 법령 이름을 단다
      const tag = (t) => (L.main ? t : `「${L.lawName}」 ${t}`);
      const assessed = cites.map((ct) => {
        const a = withUnsure(withWhole(withRename(assessCitation(ct, changes, ttl), rename, ct), L.kind, ct), ct);
        return { ...ct, ...a, ...(L.main ? {} : { law: L.lawName, targets: (a.targets ?? []).map(tag), reasons: [`「${L.lawName}」 개정(${L.from === 'addenda' ? '부칙의 다른 법률 개정' : '함께 고치는 법령'}) — ${a.reasons?.[0] ?? ''}`, ...(a.reasons ?? []).slice(1)] }) };
      });
      const prev = byMst.get(String(ord.mst));
      const all = [...(prev?.citations ?? []), ...assessed].sort((a, b) => SEVERITY[b.level] - SEVERITY[a.level]);
      const level = all.reduce((a, x) => (SEVERITY[x.level] > SEVERITY[a] ? x.level : a), 'none');
      const basis = all.some((x) => x.basis);
      byMst.set(String(ord.mst), { basis, mst: ord.mst, name: ord.name, kind: ord.kind, org: ord.org, department: ord.department, effective: ord.effective, link: ord.link, level, citations: all });
    }
  }
  // 시행령ㆍ시행규칙 개정 — 모법만 인용한 조례도 바뀐 시행령 조가 정하는 모법 조항을 인용했으면 ‘확인’(parent.js)
  const parent = !['제정', '폐지', '전부'].includes(result.bill.amendKind) ? parentLawOf(lawName) : null;
  const links = parent ? await parentLinks(result, parent) : [];
  if (links.length) {
    const found = await searchOrdinanceCandidates(parent, scope === 'city' ? homeOnly(home) : homeScope(home));
    candidates += found.length;
    found.sort((x, y) => (x.org === home.org ? 0 : 1) - (y.org === home.org ? 0 : 1));
    for (const c of found.slice(0, maxOrdinances)) {
      let ord;
      try { ord = await getOrdinance(c.mst); } catch (e) { errors.push(`${c.name}: ${e.message}`); continue; }
      const hits = [];
      for (const ct of findCitations(ord, parent)) {
        if (ct.kind !== 'law') continue;
        const hit = ct.locs.filter((l) => l.jo).map((l) => [l, linkFor(l, links)]).find(([, k]) => k);
        if (!hit) continue;
        const [l, k] = hit;
        hits.push({ ...ct, level: 'medium', parent: true, law: parent, basis: false, targets: [],
          reasons: [`「${lawName}」 ${k.via}${josa(k.via.replace(/\([^()]*\)$/, ''), '이', '가')} 정하는 「${parent}」 ${locKey(k.loc)}의 세부 기준ㆍ위임이 바뀜 — 인용한 ${locKey(l)}에 기대어 정한 조례 내용이 여전히 맞는지 확인`] });
      }
      if (!hits.length) continue;
      const prev = byMst.get(String(ord.mst));
      const all = [...(prev?.citations ?? []), ...hits].sort((a, b) => SEVERITY[b.level] - SEVERITY[a.level]);
      const level = all.reduce((a, x) => (SEVERITY[x.level] > SEVERITY[a] ? x.level : a), 'none');
      byMst.set(String(ord.mst), { basis: all.some((x) => x.basis), mst: ord.mst, name: ord.name, kind: ord.kind, org: ord.org, department: ord.department, effective: ord.effective, link: ord.link, level, citations: all });
    }
  }
  const ordinances = [...byMst.values()];
  // 영향 정도 → 본청 먼저 → 기관 → 근거 법령 → 이름
  const cityFirst = (o) => (o.org === home.org ? 0 : 1);
  ordinances.sort((a, b) => SEVERITY[b.level] - SEVERITY[a.level] || cityFirst(a) - cityFirst(b)
    || (a.org ?? '').localeCompare(b.org ?? '', 'ko') || b.basis - a.basis || a.name.localeCompare(b.name, 'ko'));
  return {
    lawName, home: home.org, region: home.sidoKey, scope, titles,
    // 함께 바뀌는 다른 법령(일괄개정ㆍ부칙의 다른 법률 개정) — 화면에 알리고, 의견 행이 그 법령의 지시를 찾게
    others: laws.filter((L) => !L.main).map((L) => ({ lawName: L.lawName, from: L.from, ops: L.ops })),
    kind: result.bill.amendKind ?? null,
    candidates,
    truncated, // 검색 결과가 쪽 수 상한에서 잘렸으면 { read, total }
    checked,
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
