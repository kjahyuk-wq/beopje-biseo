/**
 * 상위법 확인 — 조례 하나를 고르면, 그 조례가 인용한 법령이 조례 시행일 뒤에 바뀌었는지 본다.
 *
 *   인용 법령    조례 조문에서 「…법」·같은 법 시행령·약칭으로 인용한 법률·대통령령·부령 (자치법규·고시는 뺀다)
 *   현행 이름    이름이 바뀐 법령은 법제처 연혁으로 현행 이름을 찾는다 (건강검진과 같은 규칙)
 *   바뀐 조문    법제처 신구법 비교 — 가장 최근 개정의 전·후 조문
 *   인용 조문    조례가 인용한 조가 그 개정에서 바뀌었는지, 번호가 옮겨 갔는지(“제4조의3(온라인 공연예술의 지원)” → 지금은 제4조의5)
 *
 * 결과는 화면의 ‘상위법 확인’ 상자와, ‘이 개정에 맞춰 고치기’로 개정안을 만들 때 AI에 주는 근거(upstreamContext)에 쓴다.
 * 판정은 규칙(AI 없음). 신구법 비교는 가장 최근 개정 하나라, 그 사이 여러 번 바뀌었으면 횟수만 알린다.
 */
import { getOrdinance, findLaw, findAdminRule, getOldAndNew, revisionsSince } from '../law/api.js';
import { citedLaws } from '../impact/citations.js';
import { isLocalName, locText, locIssue } from '../checkup/index.js';
import { kstToday } from '../config.js';
import { clip } from '../bill/text.js';

// 「지방공무원 복무규정」처럼 “규정”으로 끝나는 대통령령도 법령이다. 훈령ㆍ예규ㆍ고시는 법령 검색에 없다(「지방자치단체 회계관리에 관한 훈령」을 ‘폐지ㆍ오기’로 띄웠다, 2026. 12. 23.)
const STATUTE = /(?:법|법률|(?<![훈요])령|시행규칙|규칙|규정)$/;
// 강조로 쓴 낱말일 수 있는 끝말 — 이름만으로 빼지 않는다. 「지방세징수법」「농어촌정비법」「우편법」처럼 진짜 법령도 이 끝말이다
// 건강검진(checkup/index.js NOT_LAW 주석)처럼 현행 법령에서 찾아보고, 없을 때만 강조 낱말로 보아 넘긴다(전반검토3 안티그래비티 18)
const NOT_LAW = /(방법|기법|용법|수법|해법|편법|요법|어법|문법|비법|화법|배열법|^특별법)$/;
const joKey = (l) => `${l.jo}-${l.joSub || 0}`;
// 「충청북도 공무 국외여행 규정」ㆍ「대전광역시 119종합상황실 운영규정」 — 지자체 훈령이다. 법령도 행정규칙도 아니라 어디서도 찾을 수 없다
const LOCAL_RULE = /^[가-힣]{1,4}(?:특별시|광역시|특별자치시|특별자치도|도|시|군|구)(?:의회)?\s.*규정$/;
const MAX_LAWS = 25; // 인용 법령이 아주 많은 조례(행정기구 설치 조례 등)는 앞에서부터

/**
 * @returns {
 *   ordinance: { mst, name, effective },
 *   laws: [{ name: 현행 이름, cited: 조례에 적힌 이름, link, status: 'cited'|'changed'|'same'|'notFound'|'error',
 *            renamedFrom, revision: { effective, kind, future }, since: 조례 이후 개정 수,
 *            changes: [{ label, title, old, new, cited, movedTo }], places: [{ article, where, context }] }]
 * }
 */
export async function upstreamCheck(mst, { log = () => {} } = {}) {
  const ord = await getOrdinance(mst);
  const today = kstToday();
  // 인용을 법령별로 모은다 (조례에 적힌 표기 그대로 → 현행 이름은 아래에서)
  const groups = new Map();
  for (const c of citedLaws(ord)) {
    if (!STATUTE.test(c.name) || isLocalName(c.display) || LOCAL_RULE.test(c.display)) continue;
    const g = groups.get(c.name) ?? { display: c.display, locs: new Map(), all: new Map(), places: [] };
    // 조마다 하나(locs)와 항ㆍ호까지 모두(all) — 같은 조를 “제5조제9항”, “제5조제1항”으로 두 번 인용하면 앞 것의 깨진 인용이 가려졌다(2026. 12. 22.)
    for (const l of c.locs) if (l.jo && !l.annex) { g.locs.set(joKey(l), l); if (!l.inRange) g.all.set(locText(l), l); }
    g.places.push({ article: `${c.article.label}${c.article.title ? `(${c.article.title})` : ''}`, where: c.locs.filter((l) => l.jo).map(locText).join(', '), context: c.context });
    groups.set(c.name, g);
  }
  // 법령마다 따로라 4개씩 함께 (법제처 호출 자체는 api.js가 0.3초 간격으로 줄 세운다)
  const list = [...groups.values()].slice(0, MAX_LAWS);
  const laws = [];
  for (let i = 0; i < list.length; i += 4) laws.push(...(await Promise.all(list.slice(i, i + 4).map((g) => checkLaw(g, ord, today, log)))).filter(Boolean));
  // 인용한 조가 현행에 없음(broken)·인용 조문이 바뀜(cited) → 조례 뒤 개정(changed) → 이름만 바뀜(renamed) → …
  const rank = { broken: 0, cited: 0, changed: 1, renamed: 2, notFound: 3, error: 4, same: 5 };
  laws.sort((a, b) => rank[a.status] - rank[b.status] || (b.revision?.effective ?? '').localeCompare(a.revision?.effective ?? ''));
  return { ordinance: { mst: ord.mst, name: ord.name, effective: ord.effective }, laws, more: Math.max(0, groups.size - MAX_LAWS) };
}

const titleOf = (t) => String(t ?? '').match(/^\s*제\d+조(?:의\d+)?\s*\(([^)]*)\)/)?.[1] ?? null;
/**
 * 같은 번호에 다른 조가 들어선 경우 — 옛 조 제목이 다른 번호의 새 조 제목으로 나오면 그리로 옮긴 것.
 * 신구법 비교의 바뀐 조 a와 바뀐 조 목록을 받는다. 법령 개정 감시(src/mcp/changes.js)도 같은 규칙을 쓴다.
 * @returns { label: 옮겨 간 조, title: 옛 조 제목 } | null
 */
export function movedOf(a, articles) {
  const oldTitle = titleOf(a.old), newTitle = titleOf(a.new);
  if (!oldTitle || !newTitle || oldTitle === newTitle) return null;
  const b = (articles ?? []).find((x) => x !== a && titleOf(x.new) === oldTitle);
  return b ? { label: b.label, title: oldTitle } : null;
}

async function checkLaw(g, ord, today, log) {
  log(`  「${g.display}」 확인 중`);
  try {
      const found = await findLaw(g.display);
      // 강조 낱말일 수 있는 끝말(「사용방법」)이 현행 법령에 없으면 법령이 아니다 — 넘긴다
      if (!found && NOT_LAW.test(g.display.replace(/\s+/g, ''))) return null;
      // “규정”은 부처 훈령ㆍ예규의 이름이기도 하다 — 행정규칙에 있으면 법령이 아니니 넘긴다
      //   행정규칙에도 없으면 기관 안 규정(「금융기관 여신운용규정」)일 수 있어 ‘없는 법령’이라 하지 않고 확인하지 못했다고 적는다
      if (!found && /규정$/.test(g.display)) {
        if (await findAdminRule(g.display).catch(() => null)) return null;
        return { name: g.display, cited: g.display, status: 'error', error: '법령과 행정규칙에서 찾지 못했습니다. 폐지된 대통령령인지, 기관 안에서만 쓰는 규정인지 확인하세요', changes: [], places: g.places };
      }
      if (!found) return { name: g.display, cited: g.display, status: 'notFound', changes: [], places: g.places };
      const law = found.law;
      // 날짜와 상관없이: 인용한 조·항·호가 지금 법에 있는지 (조례가 그 뒤 다른 이유로 개정돼 시행일이 늦어진 경우도 잡는다)
      //   “항이 하나뿐인 조를 제1항으로 인용”(soleHang)은 깨진 인용이 아니라 문구만 고칠 것 — minor로 따로 둔다(전반검토3 안티그래비티 18: 전에는 broken에 why 없이 들어갔다)
      const BROKEN = { missingArticle: '없는 조', deletedArticle: '삭제된 조', missingPart: '없는 항·호', deletedPart: '삭제된 항·호' };
      const checked = [...g.all.values()].map((l) => ({ where: locText(l), why: locIssue(law, l) })).filter((x) => x.why);
      const broken = checked.filter((x) => BROKEN[x.why]).map((x) => ({ where: x.where, why: BROKEN[x.why] }));
      const minor = checked.filter((x) => !BROKEN[x.why]).map((x) => ({ where: x.where, why: x.why === 'soleHang' ? '항이 하나뿐인 조를 “제1항”으로 인용' : x.why }));
      let noTable = null; // 신구법 비교를 못 받음 — 말없이 ‘바뀐 것 없음’이 되지 않게(2026. 12. 24.)
      let oan = await getOldAndNew(law.name, law.lawId).catch((e) => { noTable = /저장본에 없/.test(e.message) ? 'notSaved' : 'failed'; return null; });
      // 비교 자료가 조례보다 앞선 개정 것인데 현행 판은 조례보다 늦으면, 조례 뒤의 개정은 아직 비교 자료가 없는 것이다
      if (oan && oan.after.effective <= ord.effective && (law.effective ?? '') > ord.effective) oan = null;
      if (!oan && !noTable) noTable = 'none';
      // 비교 자료가 없어도 현행 판의 시행일이 조례보다 늦으면 조례 시행 뒤 바뀐 것이다
      const changedAfter = (oan?.after.effective ?? law.effective ?? '') > ord.effective;
      const changes = (oan?.articles ?? []).map((a) => {
        const moved = movedOf(a, oan.articles);
        return { label: a.label, title: a.title, old: a.old, new: a.new, cited: g.locs.has(`${a.jo}-${a.joSub || 0}`), movedTo: moved ? `${moved.label}(${moved.title})` : null };
      });
      const cited = changedAfter && changes.some((c) => c.cited);
      return {
        ...(noTable ? { noTable, lawEffective: law.effective ?? null } : {}),
        name: law.name, cited: g.display, link: law.link, renamedFrom: found.renamedFrom ?? null, lawId: law.lawId,
        status: broken.length ? 'broken' : cited ? 'cited' : changedAfter ? 'changed' : found.renamedFrom ? 'renamed' : 'same',
        broken, ...(minor.length ? { minor } : {}),
        revision: oan ? { effective: oan.after.effective, kind: oan.after.kind, before: oan.before.effective, future: oan.after.effective > today, overlap: oan.overlap } : null,
        since: changedAfter ? await revisionsSince(law.name, law.lawId, ord.effective, law).catch(() => null) : 0,
        changes: changedAfter ? changes : [], places: g.places, citedLocs: [...g.all.keys()],
      };
  } catch (e) { return { name: g.display, cited: g.display, status: 'error', error: e.message, changes: [], places: g.places }; }
}

/**
 * ‘이 개정에 맞춰 고치기’ — AI에 줄 상위법 개정 내용 (의안원문을 올렸을 때와 같은 꼴)
 * 조례가 인용한 조를 먼저, 나머지 바뀐 조는 15개까지, 한 조는 1,500자까지
 */
export function upstreamContext(entry, ordName) {
  const r = entry.revision;
  const ordered = [...entry.changes.filter((c) => c.cited), ...entry.changes.filter((c) => !c.cited)];
  const shown = ordered.slice(0, 15);
  const lines = [`상위법 개정: 「${entry.name}」 (${r.kind ?? '개정'}, ${r.effective} 시행 — 법제처 신구법 비교, 비교한 앞 판 ${r.before} 시행)`];
  if (r.overlap) lines.push('주의: 시행 예정 개정이 겹쳐, 아래 “개정 전”이 지금 시행 중인 판이 아니라 더 늦게 시행될 판일 수 있음');
  if (entry.broken?.length) lines.push(`이 조례가 인용한 곳 중 지금 법에 없는 것: ${entry.broken.map((b) => `${b.where}(${b.why})`).join(', ')}`);
  if (entry.renamedFrom) lines.push(`이 조례는 옛 이름 「${entry.renamedFrom}」으로 인용하고 있음`);
  if (entry.since > 1) lines.push(`이 조례 시행 뒤 이 법령은 ${entry.since}번 개정됨 — 아래는 가장 최근 개정만`);
  for (const c of shown) {
    lines.push(`- ${c.label}${c.title ? `(${c.title})` : ''}${c.cited ? ' ← 이 조례가 인용한 조' : ''}${c.movedTo ? ` — 옛 조는 ${c.movedTo}로 옮겨짐` : ''}`);
    lines.push(`  개정 전: ${c.old ? clip(c.old, 1500) : '(신설)'}`, `  개정 후: ${c.new ? clip(c.new, 1500) : '(삭제)'}`);
  }
  if (ordered.length > shown.length) lines.push(`(그 밖에 ${ordered.length - shown.length}개 조가 바뀜)`);
  lines.push('', `이 조례(${ordName})가 「${entry.cited}」을(를) 인용한 곳:`, ...entry.places.map((p) => `- ${p.article}${p.where ? ` — ${p.where}` : ''}: ${p.context}`));
  return lines.join('\n');
}
