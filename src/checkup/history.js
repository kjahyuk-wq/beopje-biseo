/**
 * 바뀐 것 알림 — 건강검진 결과를 날마다 한 장씩 줄여 남겨 두고, 지난 검진과 견줘 새로 생긴 곳·해결된 곳을 찾는다.
 *
 * 남기는 곳: out/stats/history/<기관>/<YYYY-MM-DD>.json  (판정한 날마다 하나 — 같은 날 다시 검진하면 덮어쓴다, 최근 30개만 둔다)
 * 남기는 것: 견주는 데 필요한 것만 — 곳 열쇠(placeKey)와 화면에 보일 이름(자치법규·조·문제 종류·법령 이름·지금 이름·링크), 위임 공백 열쇠, 숫자, 법제처 자료 날짜.
 *           조문 문장·담당자 같은 것은 남기지 않는다(개인정보 없음).
 * 견주는 법: 가장 최근 기록과 7일 전 무렵의 기록(그날 또는 그 앞의 가장 가까운 것, 기록이 7일치가 안 되면 가장 오래된 것) — weeklyChanges.
 *           그 사이 기록을 차례로 짚어 곳마다 처음 나타난 날·없어진 날과 까닭(법령·조례가 바뀜 / 검진 규칙이 바뀜 / 알 수 없음)을 붙인다.
 *           “새로 생긴 곳”은 기준 기록에 같은 곳이 없던 것 —
 *           자치법규가 개정되면 일련번호(mst)가 바뀌므로, 곳 열쇠가 달라도 자치법규 이름·법령·조·문제 종류가 같으면 같은 곳으로 본다.
 * 까닭 가리기: 기록마다 판정 규칙 지문(rules)·자료 날짜(dataMain·dataTo)·판정만 다시 했는지(rejudge)를 적어 둔다.
 *           같은 날 판정만 다시 해 기록을 덮어쓰면 그 전 것과 달라진 곳을 intra 에, 그 전 것의 지문·날짜를 pre 에 남긴다(saveHistory).
 *           단서가 모자라면 ‘알 수 없음’으로 둔다 — 규칙 탓으로도 법령 탓으로도 넘겨짚지 않는다.
 * 판정을 새로 하지 않고 저장된 결과만 견준다(법제처 조회 없음).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT } from '../config.js';
import { ISSUE, placeKey } from './index.js';
import { lawKey } from '../law/api.js';
import { safeFileName } from '../bill/text.js';
import { euroRo } from '../ordinance/josa.js';

// STATS_HISTORY_DIR: 시험·시연 때 기록을 다른 곳에 둘 수 있게 (서버의 JOBS_DIR과 같은 쓰임)
export const HISTORY_DIR = process.env.STATS_HISTORY_DIR ? path.resolve(process.env.STATS_HISTORY_DIR) : path.join(ROOT, 'out', 'stats', 'history');
export const HISTORY_KEEP = 30;
/** 바뀐 것 알림이 돌아보는 날 수 */
export const WINDOW_DAYS = 7;
const DAY = /^(\d{4}-\d{2}-\d{2})\.json$/;

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const dot = (d) => (d ? d.split('-').map(Number).join('. ') + '.' : '');
const orgDir = (org, dir) => path.join(dir, safeFileName(org));
/** 자치법규가 개정돼 일련번호가 바뀌어도 같은 곳으로 알아보는 열쇠 */
const nameKey = (x) => [x.type, x.ord, x.law, x.art].join('|');
/** 보고서의 줄과 알림판의 줄을 잇는 짧은 이름표 (주소 #new=… 에 쓴다) */
export const changeId = (x) => 'n' + crypto.createHash('sha1').update(nameKey(x)).digest('hex').slice(0, 10);
const gapKind = (g) => (g.optional ? (g.residual ? 'rest' : 'opt') : g.ask ? 'ask' : g.other ? 'other' : 'must');
const gapKey = (g) => `${g.law}|${g.label}`;

/**
 * 판정 규칙 지문 — 프로그램(판정 규칙)을 고친 뒤 첫 검진이면 “법령이 아니라 규칙이 바뀌어 달라진 것일 수 있다”고 알리려고 기록에 함께 적는다
 */
let stamp;
export function rulesStamp() {
  if (stamp !== undefined) return stamp;
  try {
    const h = crypto.createHash('sha1');
    for (const d of ['src/checkup', 'src/law', 'config']) {
      const dir = path.join(ROOT, d);
      for (const n of fs.readdirSync(dir).filter((x) => /\.(js|json)$/.test(x)).sort()) h.update(n).update(fs.readFileSync(path.join(dir, n)));
    }
    stamp = h.digest('hex').slice(0, 12);
  } catch { stamp = null; }
  return stamp;
}

/** 검진 결과가 판정된 날 — 일괄 검진의 판정만 다시(--rejudge)는 검진일이 옛 날짜라 판정한 날로 */
export const resultDay = (r) => r?.judgedAt ?? r?.date ?? null;

/**
 * 검진 결과 → 견주는 데 필요한 것만 남긴 한 장
 * @param meta { via: 'batch'|'job'|'backfill', jobId?, at?: ISO 시각 }
 */
export function summarize(r, meta = {}) {
  const seen = new Set(), issues = [];
  for (const x of r.issues ?? []) {
    const k = placeKey(x);
    if (seen.has(k)) continue; // 한 곳에 줄이 여럿이면 하나로 (셈과 같게)
    seen.add(k);
    const note = x.type === 'upcomingLaw' && x.upcoming?.effective ? `${dot(x.upcoming.effective)} 시행 예정` : x.split?.date || x.split?.pick ? `${x.split.date ? `${x.split.date} 분법` : '나뉜 법령'}${x.split.pick ? ` — 「${x.split.pick}」` : ''}` : x.successor?.to ? `지금은 「${x.successor.to}」` : x.renamedLocal ? `지금은 「${x.renamedLocal}」` : '';
    issues.push({
      k, type: x.type, level: x.level, ord: x.ordinance.name, mst: x.ordinance.mst, olink: x.ordinance.link ?? '', kind: x.ordinance.kind ?? '',
      art: x.article.label, law: x.law,
      ...(x.current && x.current !== x.law ? { cur: x.current } : {}), ...(x.link ? { link: x.link } : {}), ...(x.where ? { where: x.where } : {}), ...(note ? { note } : {}),
    });
  }
  // 위임 공백은 화면 숫자에 드는 것만(의무·확인할 것·참고) — “나중에 할 것”은 뺀다
  const gaps = (r.gaps ?? []).filter((g) => gapKind(g) !== 'opt').map((g) => ({ k: gapKey(g), law: g.law, label: g.label, title: g.title ?? '', link: g.link ?? '', kind: gapKind(g) }));
  const s = r.summary ?? {};
  return {
    v: 1, org: r.home.org, day: resultDay(r), date: r.date, dataMain: r.dataMain ?? r.date, ...(r.dataTo ? { dataTo: r.dataTo } : {}),
    // 판정만 다시(checkup-batch --rejudge) — 법령 자료는 그대로 두고 규칙만 바꿔 판정한 것
    ...(meta.rejudge ? { rejudge: true } : {}),
    at: meta.at ?? new Date().toISOString(), via: meta.via ?? 'batch', ...(meta.jobId ? { jobId: meta.jobId } : {}),
    // 지금 돌린 검진에만 규칙 지문을 적는다 — 예전 결과로 채운 기록(old)은 어느 규칙으로 판정했는지 모른다
    ...(!meta.old && rulesStamp() ? { rules: rulesStamp() } : {}),
    counts: { ordinances: r.ordinances ?? 0, high: s.high ?? 0, medium: s.medium ?? 0, gaps: gaps.length },
    lookupErrors: (r.errors ?? []).length, // 조회하지 못한 법령이 있었으면 그날 결과가 덜 찼을 수 있다
    issues, gaps,
  };
}

/** 기관의 기록 날짜들(오름차순) */
export function historyDays(org, { dir = HISTORY_DIR } = {}) {
  try { return fs.readdirSync(orgDir(org, dir)).map((n) => n.match(DAY)?.[1]).filter(Boolean).sort(); } catch { return []; }
}
export const readHistory = (org, day, { dir = HISTORY_DIR } = {}) => readJson(path.join(orgDir(org, dir), `${day}.json`));

/**
 * 검진 결과 한 건을 기록에 남기고 오래된 것은 지운다. 실패해도 검진을 막지 않는다(false).
 * 법제처 저장본으로만 한 검진(dataSnapshot)은 자료 날짜가 달라 견줄 수 없으므로 남기지 않는다(전국 현황과 같은 기준).
 */
export function saveHistory(r, { dir = HISTORY_DIR, keep = HISTORY_KEEP, ...meta } = {}) {
  try {
    if (!r?.summary || !r.home?.org || r.dataSnapshot || !resultDay(r)) return false;
    const d = orgDir(r.home.org, dir), file = path.join(d, `${resultDay(r)}.json`);
    fs.mkdirSync(d, { recursive: true });
    const s = summarize(r, meta), old = readJson(file);
    if (old?.issues && old.day === s.day) carryDay(old, s); // 같은 날 덮어쓰기 — 그 전 것과 달라진 곳과 까닭의 단서를 잃지 않게
    fs.writeFileSync(file + '.tmp', JSON.stringify(s));
    fs.renameSync(file + '.tmp', file);
    for (const old of historyDays(r.home.org, { dir }).slice(0, -keep)) fs.rmSync(path.join(d, `${old}.json`), { force: true });
    return true;
  } catch { return false; }
}

/* ── 까닭 가리기 ── */
const idx = new WeakMap();
const keysOf = (s) => { let v = idx.get(s); if (!v) idx.set(s, v = { p: new Set(s.issues.map((x) => x.k)), n: new Set(s.issues.map(nameKey)), g: new Set((s.gaps ?? []).map((g) => g.k)) }); return v; };
const hasIssue = (s, x) => keysOf(s).p.has(x.k) || keysOf(s).n.has(nameKey(x));
const hasGap = (s, g) => keysOf(s).g.has(g.k);
/** 두 기록이 같은 법제처 자료로 판정됐는지(추정) — 자료 날짜와 자치법규 수가 같으면 같다고 본다 */
const sameData = (a, b) => !!a.dataMain && a.dataMain === b.dataMain && (!a.dataTo || !b.dataTo || a.dataTo === b.dataTo) && (a.counts?.ordinances ?? null) === (b.counts?.ordinances ?? null);
/**
 * 지난 기록 p 에서 이번 기록 c 로 달라진 것의 까닭
 * 'rules' 검진 규칙이 바뀜 | 'law' 법령·우리 자치법규가 바뀜 | 'unknown' 가릴 단서가 없거나 둘이 겹침
 */
export function stepCause(p, c) {
  // 판정만 다시: 표시가 있거나(새 기록), 검진일이 판정한 날보다 앞섬(옛 기록 — --rejudge는 검진일을 옛 날짜로 둔다)
  if (c.rejudge || (c.date && c.day && c.date < c.day)) return (p.date ?? p.day) >= c.date ? 'rules' : 'unknown'; // 지난 기록보다 새 자료로 다시 판정했으면 둘이 겹친다
  if (!p.rules || !c.rules) return 'unknown'; // 예전 결과로 채운 기록 — 어느 규칙으로 판정했는지 모른다
  if (p.rules === c.rules) return 'law';
  return sameData(p, c) ? 'rules' : 'unknown';
}
/** 그 곳(열쇠 key)이 p→c 에서 나타난('added')·없어진('removed') 까닭 — 같은 날 덮어쓴 기록이면 그날 안에서 달라진 것을 먼저 본다 */
function causeOf(p, c, how, key) {
  if (!c.pre) return stepCause(p, c);
  if (c.intra?.[how]?.includes(key)) return 'rules';
  if (c.pre.mixed) return 'unknown';
  return stepCause(p, { ...c, ...c.pre, counts: { ordinances: c.pre.ordinances } });
}
/**
 * 같은 날 기록을 덮어쓸 때 — 그 전 것(old)과 달라진 곳과 까닭의 단서를 새 기록(s)에 옮겨 적는다
 *   pre:   그날 첫 기록의 규칙 지문·자료 날짜 (지난날 기록과 견줄 때 쓴다). mixed 면 그날 안에서 규칙과 자료가 함께 바뀜
 *   intra: 그날 안에서 검진 규칙만 바뀌어(판정만 다시) 나타난 곳(added)·없어진 곳(removed)의 열쇠
 */
function carryDay(old, s) {
  const A = keysOf(old), B = keysOf(s);
  const d = {
    added: [...s.issues.filter((x) => !hasIssue(old, x)).map(nameKey), ...s.gaps.filter((g) => !A.g.has(g.k)).map((g) => g.k)],
    removed: [...old.issues.filter((x) => !hasIssue(s, x)).map(nameKey), ...(old.gaps ?? []).filter((g) => !B.g.has(g.k)).map((g) => g.k)],
  };
  const dataOf = (x) => ({ date: x.date, dataMain: x.dataMain, dataTo: x.dataTo ?? null, ordinances: x.counts?.ordinances ?? null });
  let pre = old.pre ?? { rules: old.rules ?? null, rejudge: !!old.rejudge, ...dataOf(old) };
  let intra = old.intra ?? { added: [], removed: [] };
  const ruleOnly = !!s.rejudge || (!!old.rules && !!s.rules && old.rules !== s.rules && sameData(old, s));
  if (ruleOnly) intra = { added: [...intra.added.filter((k) => !d.removed.includes(k)), ...d.added], removed: [...intra.removed.filter((k) => !d.added.includes(k)), ...d.removed] };
  else if (old.rules && s.rules && old.rules === s.rules) { if (!old.pre) return; pre = { ...pre, ...dataOf(s) }; } // 규칙은 그대로 — 그날 새 자료로 다시 검진한 것
  else if (d.added.length || d.removed.length) pre = { ...pre, mixed: true };
  else if (!old.pre) return;
  const now = new Set([...B.n, ...B.g]);
  s.pre = pre;
  s.intra = { added: [...new Set(intra.added)].filter((k) => now.has(k)), removed: [...new Set(intra.removed)].filter((k) => !now.has(k)) };
}

/** 그날보다 앞선 가장 가까운 기록 (없으면 null) */
export function previousSummary(org, day, opts = {}) {
  const before = historyDays(org, opts).filter((d) => d < day);
  for (const d of before.reverse()) { const s = readHistory(org, d, opts); if (s?.issues) return s; }
  return null;
}

// 새로 생긴 곳의 까닭 한 마디 — 법제 담당자가 “무슨 법이 어떻게 됐길래”를 바로 알게
const reason = (x) => {
  switch (x.type) {
    case 'renamed': return x.cur ? `이름이 「${x.cur}」${euroRo(x.cur)} 바뀜` : '법령 이름이 바뀜';
    case 'abbrev': return x.cur ? `약칭 — 정식 이름은 「${x.cur}」` : '법령 약칭으로 인용';
    case 'deletedArticle': return x.where ? `${x.where} 삭제됨` : '인용한 조문이 삭제됨';
    case 'deletedPart': return x.where ? `${x.where} 삭제됨` : '인용한 항·호가 삭제됨';
    case 'missingArticle': return x.where ? `${x.where} — 지금 법에 없는 조문` : '지금 법에 없는 조문';
    case 'missingPart': return x.where ? `${x.where} — 지금 법에 없는 항·호` : '지금 법에 없는 항·호';
    case 'movedPart': return x.where ? `${x.where} — 법령 개정으로 조항 번호가 바뀜` : '인용한 조항 번호가 법령 개정으로 바뀜';
    case 'soonGone': return `${x.where ? `${x.where}이(가) ` : ''}곧 시행될 개정으로 바뀜`;
    case 'renamedPart': return x.where ? `${x.where}에 적은 제도 이름·자리가 법령에서 바뀜` : '인용한 제도의 이름·자리가 법령에서 바뀜';
    case 'changedArticle': return x.where ? `${x.where} 내용이 바뀌었을 수 있음` : '인용한 조의 내용이 바뀌었을 수 있음';
    case 'changedPart': return x.where ? `${x.where} 내용이 바뀌었을 수 있음` : '인용한 항·호의 내용이 바뀌었을 수 있음';
    case 'notFound': return x.note ? `법령을 찾을 수 없음 — ${x.note}` : '법령을 찾을 수 없음';
    case 'upcomingLaw': return `같은 이름의 법이 새로 제정됨${x.note ? `(${x.note})` : ''}`;
    case 'localMissing': return x.note ? `없는 자치법규 — ${x.note}` : '없는 자치법규를 인용';
    default: return ISSUE[x.type]?.title ?? x.type;
  }
};
const item = (x) => ({ id: changeId(x), type: x.type, level: x.level, title: ISSUE[x.type]?.title ?? x.type, ordinance: x.ord, kind: x.kind ?? '', article: x.art, law: x.law, current: x.cur ?? null, link: x.link ?? null, olink: x.olink ?? null, reason: reason(x) });

/** 까닭이 된 법령별 묶음 — “「○○법」 이름이 바뀜 · 우리 자치법규 3곳”, 곳이 많은 순. extra(x): 줄마다 덧붙일 것(처음 나타난 날·까닭) */
function groupByLaw(fresh, extra = () => ({})) {
  const groups = new Map();
  for (const x of fresh) {
    const k = lawKey(x.law);
    const g = groups.get(k) ?? { law: x.law, current: null, link: null, reasons: new Map(), places: 0, high: 0, medium: 0, items: [] };
    g.places++; if (x.level === 'high') g.high++; else g.medium++;
    g.current ??= x.cur ?? null; g.link ??= x.link ?? null;
    g.reasons.set(reason(x), (g.reasons.get(reason(x)) ?? 0) + 1);
    g.items.push({ ...item(x), ...extra(x) });
    groups.set(k, g);
  }
  return [...groups.values()].map(({ reasons, ...g }) => {
    const rs = [...reasons].sort((a, b) => b[1] - a[1]).map(([t]) => t);
    return { ...g, reason: rs.length > 2 ? `${rs.slice(0, 2).join(' · ')} 등` : rs.join(' · ') };
  }).sort((a, b) => b.places - a.places || a.law.localeCompare(b.law, 'ko'));
}

/**
 * 두 기록을 견준다 (prev: 지난 것, cur: 이번 것)
 * @returns { day, prevDay, counts: { newHigh, newMedium, resolved, gapsNew, gapsClosed, total },
 *   groups: [{ law, current, link, reason, places, high, medium, items }]  새로 생긴 곳 — 까닭이 된 법령별, 곳이 많은 순
 *   resolved: [item]   지난 기록에 있다가 없어진 곳
 *   gapsNew, gapsClosed: [{ law, label, title, link, kind }]
 *   caution: ['rules'(판정 규칙이 바뀐 뒤 첫 검진) | 'lookup'(조회하지 못한 법령이 있었음)] — 일부는 법령·조례가 바뀐 것이 아닐 수 있음 }
 */
export function diffSummaries(prev, cur) {
  const keys = (s) => ({ p: new Set(s.issues.map((x) => x.k)), n: new Set(s.issues.map(nameKey)) });
  const A = keys(prev), B = keys(cur);
  const fresh = cur.issues.filter((x) => !A.p.has(x.k) && !A.n.has(nameKey(x)));
  const gone = prev.issues.filter((x) => !B.p.has(x.k) && !B.n.has(nameKey(x)));
  const ag = new Set(prev.gaps.map((g) => g.k)), bg = new Set(cur.gaps.map((g) => g.k));
  const gapsNew = cur.gaps.filter((g) => !ag.has(g.k)), gapsClosed = prev.gaps.filter((g) => !bg.has(g.k));
  const list = groupByLaw(fresh);
  const newHigh = fresh.filter((x) => x.level === 'high').length;
  return {
    day: cur.day, prevDay: prev.day, dataMain: cur.dataMain, prevDataMain: prev.dataMain,
    counts: { newHigh, newMedium: fresh.length - newHigh, resolved: gone.length, gapsNew: gapsNew.length, gapsClosed: gapsClosed.length, total: fresh.length + gone.length + gapsNew.length + gapsClosed.length },
    totals: { high: cur.counts.high, medium: cur.counts.medium, gaps: cur.counts.gaps, prevHigh: prev.counts.high, prevMedium: prev.counts.medium, prevGaps: prev.counts.gaps },
    groups: list, resolved: gone.map(item), gapsNew: gapsNew.map(({ k, ...g }) => g), gapsClosed: gapsClosed.map(({ k, ...g }) => g),
    caution: [...(prev.rules && cur.rules && prev.rules !== cur.rules ? ['rules'] : []), ...(prev.lookupErrors || cur.lookupErrors ? ['lookup'] : [])],
  };
}

/**
 * 기관의 가장 최근 기록을 그 앞 기록과 견준 것 — 알림판 ‘바뀐 것’
 * @returns { org, has: false, why: 'none'|'first', day? } | { org, has: true, via, jobId, at, ...diffSummaries }
 */
export function latestChanges(org, opts = {}) {
  const days = historyDays(org, opts);
  let cur = null;
  for (const d of [...days].reverse()) { cur = readHistory(org, d, opts); if (cur?.issues) break; cur = null; }
  if (!cur) return { org, has: false, why: 'none' };
  const prev = previousSummary(org, cur.day, opts);
  if (!prev) return { org, has: false, why: 'first', day: cur.day };
  return { org, has: true, via: cur.via, jobId: cur.jobId ?? null, at: cur.at, ...diffSummaries(prev, cur) };
}

const addDays = (day, n) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dayGap = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);

/**
 * 그날(day)보다 앞선 기록 가운데 돌아볼 것들(오름차순) — 맨 앞이 기준: 7일 전 그날 또는 그 앞의 가장 가까운 기록,
 * 기록이 7일치가 안 되면 가장 오래된 것. 깨진 기록은 건너뛴다. 필요한 것만 읽는다.
 */
function windowBefore(org, day, { window = WINDOW_DAYS, ...opts } = {}) {
  const cutoff = addDays(day, -window), chain = [];
  for (const d of historyDays(org, opts).filter((x) => x < day).reverse()) {
    const s = readHistory(org, d, opts);
    if (!s?.issues) continue;
    chain.unshift(s);
    if (d <= cutoff) break;
  }
  return chain;
}

/**
 * 기록 줄(chain: 기준 … 이번)을 차례로 짚어 기준과 이번을 견준다 — 놓치는 곳이 없게 ‘이번에 있고 기준에 없던 곳’은 모두 fresh 에 든다
 * @returns { fresh, gone, gapsNew, gapsClosed: [{ x, day(처음 나타난 날 | 없어진 날), cause }], flicker: [{ x, gap?, first, gone }] 사이에 생겼다가 없어진 것 }
 */
function walk(chain) {
  const base = chain[0], cur = chain[chain.length - 1], last = chain.length - 1;
  const appeared = (x, has, key) => { let i = last; while (i > 1 && has(chain[i - 1], x)) i--; return { x, day: chain[i].day, cause: causeOf(chain[i - 1], chain[i], 'added', key) }; };
  const vanished = (x, has, key) => { let j = last - 1; while (j > 0 && !has(chain[j], x)) j--; return { x, day: chain[j + 1].day, cause: causeOf(chain[j], chain[j + 1], 'removed', key) }; };
  const flicker = [], seen = new Set();
  for (let i = 1; i < last; i++) {
    const mid = (x, has, key, gap) => {
      if (has(base, x) || has(cur, x) || seen.has(key)) return;
      seen.add(key);
      let j = last - 1; while (!has(chain[j], x)) j--;
      flicker.push({ x, ...(gap ? { gap: true } : {}), first: chain[i].day, gone: chain[j + 1].day });
    };
    for (const x of chain[i].issues) mid(x, hasIssue, nameKey(x));
    for (const g of chain[i].gaps ?? []) mid(g, hasGap, 'g|' + g.k, true);
  }
  return {
    fresh: cur.issues.filter((x) => !hasIssue(base, x)).map((x) => appeared(x, hasIssue, nameKey(x))),
    gone: base.issues.filter((x) => !hasIssue(cur, x)).map((x) => vanished(x, hasIssue, nameKey(x))),
    gapsNew: cur.gaps.filter((g) => !hasGap(base, g)).map((g) => appeared(g, hasGap, g.k)),
    gapsClosed: base.gaps.filter((g) => !hasGap(cur, g)).map((g) => vanished(g, hasGap, g.k)),
    flicker,
  };
}

/**
 * 최근 7일 바뀐 것 — 기관의 가장 최근 기록을 7일 전 무렵 기록과 견준 것 (알림판·건강검진 화면)
 * 검진 규칙이 바뀌어 달라진 것은 rules 에 따로 묶는다 — 법령이 바뀐 것으로 잘못 읽지 않게. 숫자는 counts 에 모두 든다.
 * @returns { org, has: false, why: 'none'|'first', day? }
 *  | { org, has: true, via, jobId, at, day, baseDay(기준 기록 날), prevDay(=baseDay), span(기준부터 며칠), window(7), short(기록이 7일치가 안 됨), records(견준 기록 수), dataMain,
 *      counts: { fresh(새로 생김 — 규칙 탓 뺀 것), solved(해결 — 규칙 탓 뺀 것), rulesNew, rulesGone, unknown(까닭을 모르는 것 — fresh·solved 에 들어 있음), flicker,
 *                newHigh, newMedium, resolved, gapsNew, gapsClosed (규칙 탓 뺀 것의 갈래), total(모두) },
 *      groups: 새로 생긴 곳(규칙 탓 뺀 것) 법령별 — items 마다 first(처음 나타난 날)·cause('law'|'unknown')
 *      resolved: [item + gone(없어진 날)·cause], gapsNew: [{ law, label, title, link, kind, first, cause }], gapsClosed: [{ …, gone, cause }]
 *      rules: { fresh: [item + first], resolved: [item + gone], gapsNew, gapsClosed }  검진 규칙이 바뀌어 달라진 것
 *      flicker: [{ ordinance|law·label, first, gone }]  7일 사이 생겼다가 없어진 것(지금은 없음)
 *      caution: ['lookup'(조회하지 못한 법령이 있던 검진이 끼어 있음)] }
 */
export function weeklyChanges(org, opts = {}) {
  let cur = null;
  for (const d of historyDays(org, opts).reverse()) { cur = readHistory(org, d, opts); if (cur?.issues) break; cur = null; }
  if (!cur) return { org, has: false, why: 'none' };
  const before = windowBefore(org, cur.day, opts);
  if (!before.length) return { org, has: false, why: 'first', day: cur.day };
  const chain = [...before, cur], base = chain[0], window = opts.window ?? WINDOW_DAYS;
  const w = walk(chain);
  const byDay = (a, b) => b.day.localeCompare(a.day);
  const isRule = (e) => e.cause === 'rules', not = (e) => !isRule(e);
  const meta = new Map(w.fresh.map((e) => [e.x, e]));
  const issueOut = (key) => (e) => ({ ...item(e.x), [key]: e.day, cause: e.cause });
  const gapOut = (key) => ({ x: { k, ...g }, day, cause }) => ({ ...g, [key]: day, cause });
  const fresh = w.fresh.filter(not), gone = w.gone.filter(not).sort(byDay), gapsNew = w.gapsNew.filter(not).sort(byDay), gapsClosed = w.gapsClosed.filter(not).sort(byDay);
  const rules = {
    fresh: w.fresh.filter(isRule).sort(byDay).map(issueOut('first')), resolved: w.gone.filter(isRule).sort(byDay).map(issueOut('gone')),
    gapsNew: w.gapsNew.filter(isRule).sort(byDay).map(gapOut('first')), gapsClosed: w.gapsClosed.filter(isRule).sort(byDay).map(gapOut('gone')),
  };
  const newHigh = fresh.filter((e) => e.x.level === 'high').length;
  const counts = {
    fresh: fresh.length + gapsNew.length, solved: gone.length + gapsClosed.length,
    rulesNew: rules.fresh.length + rules.gapsNew.length, rulesGone: rules.resolved.length + rules.gapsClosed.length,
    unknown: [...fresh, ...gone, ...gapsNew, ...gapsClosed].filter((e) => e.cause === 'unknown').length, flicker: w.flicker.length,
    newHigh, newMedium: fresh.length - newHigh, resolved: gone.length, gapsNew: gapsNew.length, gapsClosed: gapsClosed.length,
  };
  counts.total = counts.fresh + counts.solved + counts.rulesNew + counts.rulesGone + counts.flicker;
  return {
    org, has: true, via: cur.via, jobId: cur.jobId ?? null, at: cur.at,
    day: cur.day, baseDay: base.day, prevDay: base.day, span: dayGap(base.day, cur.day), window, short: dayGap(base.day, cur.day) < window, records: chain.length,
    dataMain: cur.dataMain, prevDataMain: base.dataMain, counts,
    totals: { high: cur.counts.high, medium: cur.counts.medium, gaps: cur.counts.gaps, prevHigh: base.counts.high, prevMedium: base.counts.medium, prevGaps: base.counts.gaps },
    groups: groupByLaw(fresh.map((e) => e.x), (x) => ({ first: meta.get(x).day, cause: meta.get(x).cause })),
    resolved: gone.map(issueOut('gone')), gapsNew: gapsNew.map(gapOut('first')), gapsClosed: gapsClosed.map(gapOut('gone')),
    rules,
    flicker: w.flicker.map(({ x, gap, first, gone: g }) => (gap ? { law: x.law, label: x.label, first, gone: g } : { ordinance: x.ord, article: x.art, law: x.law, title: ISSUE[x.type]?.title ?? x.type, first, gone: g })),
    caution: chain.some((s) => s.lookupErrors) ? ['lookup'] : [],
  };
}

/**
 * 보고서에 ‘새로’ 표시를 달 곳 — 이 결과를 7일 전 무렵 기록과 견준다(알림판과 같은 기준). 규칙 탓으로 새로 찾은 곳도 ‘새로’에 든다(놓치지 않게)
 * @returns null(견줄 기록 없음) | { prevDay(기준 기록 날), span(며칠), ids: Map(placeKey → 이름표), gaps: Set('법령|조'), count, rules(그 가운데 검진 규칙이 바뀌어 새로 찾은 곳 수) }
 */
export function freshMarks(r, opts = {}) {
  try {
    if (!r?.home?.org || r.dataSnapshot || !resultDay(r)) return null;
    const day = resultDay(r), before = windowBefore(r.home.org, day, opts);
    if (!before.length) return null;
    const cur = summarize(r), same = readHistory(r.home.org, day, opts);
    if (same?.issues) carryDay(same, cur); // 같은 날 앞서 남긴 기록이 있으면 그 단서를 이어받는다
    const w = walk([...before, cur]);
    const ids = new Map(w.fresh.map((e) => [e.x.k, changeId(e.x)]));
    const gaps = new Set(w.gapsNew.map((e) => e.x.k));
    return { prevDay: before[0].day, span: dayGap(before[0].day, day), ids, gaps, count: ids.size + gaps.size, rules: [...w.fresh, ...w.gapsNew].filter((e) => e.cause === 'rules').length };
  } catch { return null; }
}

/**
 * 이 기능을 넣기 전에 한 검진도 견줄 수 있게 — 기관의 기록이 하나도 없을 때 한 번, 이미 있는 결과 파일로 기록을 채운다
 * (화면에서 돌린 검진 out/jobs/<id>/output/checkup.json 과 일괄 검진 out/stats/<기관>.json)
 */
const filled = new Set();
export function backfillHistory(org, { dir = HISTORY_DIR, jobsDir = path.join(ROOT, 'out', 'jobs'), statsDir = path.join(ROOT, 'out', 'stats') } = {}) {
  const mark = `${dir}|${org}`;
  if (filled.has(mark)) return 0;
  filled.add(mark);
  if (historyDays(org, { dir }).length) return 0;
  const found = [];
  const take = (f, meta) => { const r = readJson(f); if (r?.summary && r.home?.org === org && !r.dataSnapshot && resultDay(r)) found.push({ r, meta: { ...meta, at: fs.statSync(f).mtime.toISOString() }, at: fs.statSync(f).mtimeMs }); };
  try { take(path.join(statsDir, safeFileName(org) + '.json'), { via: 'batch', old: true }); } catch {}
  try {
    for (const id of fs.readdirSync(jobsDir)) {
      if (!/^[a-f0-9]+$/.test(id)) continue;
      const f = path.join(jobsDir, id, 'output', 'checkup.json');
      // 다른 기관 것까지 다 읽지 않게 — 파일 머리의 기관 이름만 먼저 본다
      try { const fd = fs.openSync(f, 'r'); const head = Buffer.alloc(300); fs.readSync(fd, head, 0, 300, 0); fs.closeSync(fd); if (!head.toString('utf8').includes(`"org":${JSON.stringify(org)}`)) continue; } catch { continue; }
      take(f, { via: 'job', jobId: id, old: true });
    }
  } catch {}
  // 같은 날 여러 번이면 나중 것이 남게 오래된 것부터
  found.sort((a, b) => a.at - b.at);
  let n = 0;
  for (const { r, meta } of found) if (saveHistory(r, { dir, ...meta })) n++; // 판정한 날이 같은 것은 나중 것으로 덮인다
  return n;
}
