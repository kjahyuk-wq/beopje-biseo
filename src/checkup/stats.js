/**
 * 전국 현황 — 지금까지 건강검진한 지자체 결과를 모아 한눈에 비교한다.
 *
 * 모으는 곳(지자체마다 가장 최근 검진 하나):
 *   out/jobs/<id>/output/checkup.json   화면에서 돌린 건강검진
 *   out/stats/<기관>.json               여러 지자체를 한꺼번에 돌린 것 (src/checkup-batch.js)
 * 비교는 “자치법규 100건당 고쳐야 할 곳”으로 — 자치법규가 많은 곳이 불리하지 않게.
 * 판정을 새로 하지 않고 저장된 결과만 센다(법제처 조회 없음).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ROOT } from '../config.js';
import { ISSUE, placeKey } from './index.js';
import { lawKey } from '../law/api.js';

export const STATS_DIR = path.join(ROOT, 'out', 'stats');
// 전국 현황 저장본 — 일괄 검진을 돌리지 않은 PC에서 쓴다 (scripts/build-stats-snapshot.js)
export const STATS_SNAPSHOT = path.join(ROOT, 'snapshot', 'stats.json.gz');
export const STATS_SNAPSHOT_META = path.join(ROOT, 'snapshot', 'stats.meta.json');
let bundle = null;
const loadBundle = () => {
  if (bundle) return bundle;
  try { bundle = JSON.parse(zlib.gunzipSync(fs.readFileSync(STATS_SNAPSHOT)).toString('utf8')); } catch { bundle = { results: [] }; }
  return bundle;
};
/**
 * 저장본을 지자체마다 따로 압축해 이어 붙인다 — 이어 붙인 gzip은 통째로 풀면 예전과 똑같은 JSON이고(결과 사이트ㆍ비교 도구는 그대로),
 * 자리표(at)로 한 지자체 조각만 읽을 수도 있다. 한 곳을 물어도 243곳(푼 글 219MB)을 메모리에 올려
 * 1GB 원격 서버가 50초 멈췄다가 꺼지던 것을 고침(2026. 12. 24.)
 * @returns { buf, at: { 기관: [시작, 길이] } } — 조각 끝에는 쉼표가 붙는다(마지막 것만 빼고)
 */
export function packStats(head, results) {
  const gz = (s) => zlib.gzipSync(s, { level: 9 }), at = {};
  const parts = [gz(`${JSON.stringify(head).slice(0, -1)},"results":[`)];
  let pos = parts[0].length;
  results.forEach((r, i) => {
    const b = gz(JSON.stringify(r) + (i < results.length - 1 ? ',' : ''));
    at[r.home.org] = [pos, b.length];
    pos += b.length; parts.push(b);
  });
  parts.push(gz(']}'));
  return { buf: Buffer.concat(parts), at };
}
// 자리표 — 저장본 파일 크기가 적어 둔 것과 다르면(다른 판) 쓰지 않고 통째로 푼다
let places;
const snapPlaces = () => {
  if (places !== undefined) return places;
  const m = readJson(STATS_SNAPSHOT_META);
  places = m?.at && m.size === fs.statSync(STATS_SNAPSHOT, { throwIfNoEntry: false })?.size ? m.at : null;
  return places;
};
const onePart = new Map(); // 최근에 읽은 몇 곳만 기억한다
/** 저장본에서 한 지자체 것만 */
export function snapshotResult(org) {
  const at = snapPlaces();
  if (!at) return (loadBundle().results ?? []).find((r) => r?.home?.org === org) ?? null;
  if (!Object.hasOwn(at, org)) return null;
  if (onePart.has(org)) return onePart.get(org);
  let r, fd;
  try {
    fd = fs.openSync(STATS_SNAPSHOT, 'r');
    const b = Buffer.alloc(at[org][1]);
    fs.readSync(fd, b, 0, b.length, at[org][0]);
    r = JSON.parse(zlib.gunzipSync(b).toString('utf8').replace(/,$/, ''));
    if (r?.home?.org !== org) throw new Error('자리표가 맞지 않음');
  } catch { places = null; return snapshotResult(org); } finally { if (fd !== undefined) fs.closeSync(fd); }
  if (onePart.size >= 4) onePart.delete(onePart.keys().next().value);
  onePart.set(org, r);
  return r;
}
// 서버가 쓰는 작업 폴더와 같은 곳(server.js) — .env를 읽은 뒤에 정한다
const jobsDir = () => (process.env.JOBS_DIR ? path.resolve(process.env.JOBS_DIR) : path.join(ROOT, 'out', 'jobs'));
const SIDO = /^(서울특별시|부산광역시|대구광역시|인천광역시|광주광역시|대전광역시|울산광역시|세종특별자치시|경기도|강원특별자치도|충청북도|충청남도|전북특별자치도|전라남도|전남광주통합특별시|경상북도|경상남도|제주특별자치도)/;

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

// 결과 파일 목록과 시각이 지난번과 같으면 지난번 것을 그대로 — 요청마다 파일 300개(42MB)를 다시 읽지 않게
let last = { sig: null, list: null };
const files = () => {
  const out = [], JOBS = jobsDir();
  if (fs.existsSync(JOBS)) {
    for (const id of fs.readdirSync(JOBS)) {
      if (!/^[a-f0-9]+$/.test(id)) continue;
      const f = path.join(JOBS, id, 'output', 'checkup.json');
      const st = fs.statSync(f, { throwIfNoEntry: false });
      if (st) out.push({ f, id, at: st.mtimeMs, size: st.size });
    }
  }
  if (fs.existsSync(STATS_DIR)) {
    for (const n of fs.readdirSync(STATS_DIR).filter((x) => x.endsWith('.json'))) {
      // 읽는 사이 지워진 파일이 있어도 전국 현황 전체가 오류가 되지 않게 (JOBS 쪽과 같게)
      const f = path.join(STATS_DIR, n), st = fs.statSync(f, { throwIfNoEntry: false });
      if (st) out.push({ f, at: st.mtimeMs, size: st.size });
    }
  }
  return out;
};

/** 이 PC에서 돌린 검진(화면ㆍ일괄) — 전국 저장본은 읽지 않는다 */
let mine = { sig: null };
function fileCheckups() {
  const fl = files();
  const sig = fl.map((x) => `${x.f}|${x.at}|${x.size}`).join('\n');
  if (mine.sig === sig) return mine;
  const found = [];
  const offline = new Set(); // 저장본으로 검진한 기관 — 같은 기관을 여러 번 해도 하나로 (화면 안내)
  for (const { f, id, at } of fl) {
    const r = readJson(f);
    if (!r?.summary || !r.home?.org) continue;
    // 인증키 없이 법제처 저장본(snapshot/law-api.json.gz)으로만 한 검진은 전국 현황에 섞지 않는다 —
    // 전국 저장본(stats.json.gz)과 자료 날짜가 달라, 한 번 검진하면 그 지자체 칸과 전국 합계가 바뀌어 버린다 (보고서는 작업 기록에서)
    if (r.dataSnapshot) { if (id) offline.add(r.home.org); continue; } // 작업 기록에서 볼 수 있는 화면 검진만 안내
    if (id) {
      const out = path.dirname(f);
      let html;
      try { html = fs.readdirSync(out).find((n) => /조례건강검진_.*\.html$/.test(n)); } catch { html = null; }
      found.push({ result: r, at, source: { kind: 'job', id, report: html ? `/jobs/${id}/${encodeURIComponent(html)}` : null } });
    } else found.push({ result: r, at, source: { kind: 'batch', report: `/stats/report/${encodeURIComponent(r.home.org)}` } });
  }
  mine = { sig, found, offline: [...offline].sort() };
  return mine;
}
// 자료 날짜(판정만 다시 한 결과는 검진일보다 늦을 수 있다)가 더 최근인 것, 같으면 나중에 쓴 파일 — 새 규칙으로 다시 판정한 결과가 그 전에 화면에서 돌린 옛 결과에 밀리지 않게
const when = (r) => r.dataTo ?? r.date;
const newer = (cur, x) => (!cur || when(x.result) > when(cur.result) || (when(x.result) === when(cur.result) && x.at > cur.at) ? x : cur);

/** 기관마다 가장 최근 검진 결과 → [{ result, source: { kind: 'job'|'batch'|'snapshot', id?, report? } }] */
function collectCheckups() {
  const { sig, found: own, offline } = fileCheckups();
  if (last.sig === sig) return last.list;
  const found = [...own];
  // 저장본은 늘 밑바탕으로 — 이 PC에서 한두 곳만 검진해도 나머지 지자체는 저장본으로 보이고, 같은 기관은 더 최근 검진이 덮는다
  for (const r of loadBundle().results) found.push({ result: r, at: 0, source: { kind: 'snapshot', report: `/stats/report/${encodeURIComponent(r.home.org)}` } });
  const latest = new Map();
  for (const x of found) {
    const k = x.result.home.org;
    latest.set(k, newer(latest.get(k), x));
  }
  last = { sig, list: [...latest.values()], offline };
  return last.list;
}

/**
 * 광역 본청의 위임 공백마다 산하 시·군·구가 그 위임을 조례로 정했는지 — 저장된 시·군·구 검진 결과로 본다
 * 해수욕장처럼 기초 몫인 위임인지, 옥외광고발전기금처럼 광역도 따로 둬야 하는 것인지 담당자가 판단하게 (숨기지 않고 표시만)
 * @returns Map('법령|조' → { have: [시·군·구 이름], of: 그 위임이 해당하는 시·군·구 수 }) — 광역이 아니거나 산하 결과가 없으면 빈 Map
 */
export function localCoverage(r) {
  const out = new Map();
  if (r?.home?.level !== 'sido' || !r.gaps?.length) return out;
  const head = r.home.org + ' ';
  const locals = collectCheckups().map((x) => x.result).filter((x) => x.home.org.startsWith(head) && Array.isArray(x.covered));
  if (!locals.length) return out;
  // 시·군·구마다 정한 위임·공백 열쇠를 한 번만 모아 둔다 (위임 공백 × 시·군·구 수만큼 배열을 훑지 않게)
  const sets = locals.map((x) => ({ name: x.home.org.slice(head.length), covered: new Set(x.covered), gaps: new Set((x.gaps ?? []).map((y) => `${y.law}|${y.label}`)) }));
  for (const g of r.gaps) {
    const k = `${g.law}|${g.label}`;
    const have = sets.filter((x) => x.covered.has(k)).map((x) => x.name);
    const lack = sets.filter((x) => x.gaps.has(k)).map((x) => x.name);
    const of = have.length + lack.length;
    // of = 그 법을 인용해 이 위임을 따져 본 시·군·구, all = 검진 결과가 있는 시·군·구 전부
    if (of) out.set(k, { have, lack, of, all: locals.length });
  }
  return out;
}

/**
 * 전국 저장본(stats.json.gz)에 있는 시·도 소속 시·군·구 이름 — 법제처 인증키가 없거나 조회가 안 될 때 기관 고르기 목록 (20차 N13)
 * @param sidoName '대전광역시' @returns ['대전광역시 대덕구', …] 가나다순
 */
export function snapshotSigungu(sidoName) {
  const names = new Set();
  for (const o of Object.keys(snapPlaces() ?? {}).length ? Object.keys(snapPlaces()) : (loadBundle().results ?? []).map((r) => r?.home?.org)) {
    const org = String(o ?? '');
    if (org.startsWith(sidoName + ' ') && !/교육청$/.test(org)) names.add(org);
  }
  return [...names].sort((a, b) => a.localeCompare(b, 'ko'));
}

/**
 * 일괄 검진 결과 파일(out/stats/<기관>.json)을 판정한 날 — 이어 가기(--since·--skip-done)용
 * 일괄 검진은 맨 끝 칸에 judgedAt(판정한 날, --rejudge면 다시 판정한 날)을 적는다 → 파일 끝 몇백 바이트만 읽는다.
 * 그 칸이 없는 예전 파일은 전체를 읽어 검진일(date)로. 없거나 깨졌으면 null
 */
export function judgedOn(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const tail = Buffer.alloc(Math.min(256, size));
    fs.readSync(fd, tail, 0, tail.length, size - tail.length);
    const m = tail.toString('utf8').match(/"judgedAt":"(\d{4}-\d{2}-\d{2})"\}\s*$/);
    if (m) return m[1];
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
  return readJson(file)?.date ?? null;
}

/** 한 기관의 저장된 검진 결과 (화면 보고서가 없는 일괄 검진용) — 전국을 모으지 않고 그 기관 것만 읽는다 */
export function batchResult(org) {
  const snap = snapshotResult(org);
  return [...fileCheckups().found.filter((x) => x.result.home.org === org), ...(snap ? [{ result: snap, at: 0 }] : [])].reduce(newer, null)?.result ?? null;
}

const per100 = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);

/**
 * @returns {
 *   total: { orgs, ordinances, citations, high, medium, gaps, gapsMust, gapsAsk, fixable, per100 },
 *   orgs: [{ org, sido, level, date, ordinances, high, medium, gaps, gapsMust, gapsAsk, fixable, hit, per100, byType, report }],
 *   bySido: [{ sido, orgs, ordinances, high, per100 }],
 *   types: [{ type, title, level, places, orgs }],
 *   renamed: [{ from, to, orgs, places, list: [기관] }]   여러 지자체가 함께 놓친 제명 변경
 *   notFound: [{ law, orgs, places }]                     여러 지자체가 인용한, 찾을 수 없는 법령
 * }
 */
// 보고서 주소 — 화면에서 돌린 검진(/jobs/<작업 번호>/…)은 그 기관에게만. 다른 기관에는 작업 번호를 내보내지 않고
// 저장된 결과로 그때 만드는 보고서(/stats/report/<기관>)로 (작업 번호로 그 작업의 다른 결과 파일을 받지 못하게 — 24차 K8)
const reportUrl = (r, source, scope) => (source.kind === 'job' && scope.org && r.home.org !== scope.org
  ? `/stats/report/${encodeURIComponent(r.home.org)}` : source.report);

// scope.org: 지금 보는 기관 — 작업 기록이 그 기관 작업만 보이므로 저장본 검진 안내도 그 기관만 (없으면 이 PC 전체)
export function buildStats(entries = collectCheckups(), scope = {}) {
  const orgs = entries.map(({ result: r, source }) => {
    const s = r.summary;
    return {
      org: r.home.org, sido: r.home.org.match(SIDO)?.[1] ?? r.home.org.split(' ')[0], level: r.home.level, date: r.date,
      dataFrom: r.dataFrom ?? r.date, dataTo: r.dataTo ?? r.date, dataMain: r.dataMain ?? r.date,
      ordinances: r.ordinances, kinds: r.kinds ?? null, citations: r.citations, high: s.high, medium: s.medium, gaps: r.gaps?.length ?? s.gaps ?? 0, gapsMust: s.gapsMust ?? 0, gapsAsk: s.gapsAsk ?? 0, gapsRest: s.gapsRest ?? 0,
      fixable: s.fixable ?? null, hit: s.ordinancesHit, per100: per100(s.high, r.ordinances), byType: s.byType, report: reportUrl(r, source, scope),
      partial: !!r.home.partial,
    };
  }).sort((a, b) => b.per100 - a.per100);

  const sum = (k) => orgs.reduce((n, o) => n + (o[k] ?? 0), 0);
  const total = {
    orgs: orgs.length, ordinances: sum('ordinances'), citations: sum('citations'), high: sum('high'), medium: sum('medium'),
    gaps: sum('gaps'), gapsMust: sum('gapsMust'), gapsAsk: sum('gapsAsk'), gapsRest: sum('gapsRest'), fixable: orgs.some((o) => o.fixable != null) ? sum('fixable') : null,
  };
  // 100건당은 자료가 덜 들어온 곳(partial)을 빼고 — 목록이 덜 찬 곳은 비율이 낮게 나와 평균을 끌어내린다
  const full = orgs.filter((o) => !o.partial);
  total.per100 = per100(full.reduce((n, o) => n + o.high, 0), full.reduce((n, o) => n + o.ordinances, 0));
  total.partial = orgs.length - full.length;

  const sidos = new Map();
  for (const o of orgs) {
    const g = sidos.get(o.sido) ?? { sido: o.sido, orgs: 0, ordinances: 0, high: 0, fullOrd: 0, fullHigh: 0, partial: 0 };
    g.orgs++; g.ordinances += o.ordinances; g.high += o.high;
    if (o.partial) g.partial++; else { g.fullOrd += o.ordinances; g.fullHigh += o.high; }
    sidos.set(o.sido, g);
  }
  const bySido = [...sidos.values()].map(({ fullOrd, fullHigh, ...g }) => ({ ...g, per100: per100(g.partial === g.orgs ? g.high : fullHigh, g.partial === g.orgs ? g.ordinances : fullOrd) })).sort((a, b) => b.per100 - a.per100);

  // 문제 종류: 곳 수와 그 문제가 있는 지자체 수
  const types = Object.keys(ISSUE).filter((t) => t !== 'gap').map((t) => ({
    type: t, title: ISSUE[t].title, level: ISSUE[t].level,
    places: orgs.reduce((n, o) => n + (o.byType?.[t] ?? 0), 0),
    orgs: orgs.filter((o) => o.byType?.[t]).length,
  })).filter((x) => x.places).sort((a, b) => b.places - a.places);

  // 여러 지자체가 함께 놓친 것 — 이름이 바뀐 법령, 찾을 수 없는 법령
  const renamed = new Map(), notFound = new Map();
  for (const { result: r } of entries) {
    for (const x of r.issues ?? []) { // 지난 형식 결과에 없는 칸은 빈 것으로
      if (x.type === 'renamed' && x.current) {
        const k = lawKey(x.current);
        const g = renamed.get(k) ?? { to: x.current, froms: new Map(), orgs: new Set(), places: new Set() };
        g.froms.set(x.law, (g.froms.get(x.law) ?? 0) + 1);
        g.orgs.add(r.home.org); g.places.add(r.home.org + '|' + placeKey(x));
        renamed.set(k, g);
      } else if (x.type === 'notFound') {
        const k = lawKey(x.law);
        const g = notFound.get(k) ?? { law: x.law, orgs: new Set(), places: new Set() };
        g.orgs.add(r.home.org); g.places.add(r.home.org + '|' + placeKey(x));
        notFound.set(k, g);
      }
    }
  }
  const top = (m, f) => [...m.values()].map(f).sort((a, b) => b.orgs - a.orgs || b.places - a.places).slice(0, 10);
  // 저장본으로 보여 주는지 (화면에 “○월 ○일 검진 저장본” 안내)
  const snap = entries.some((x) => x.source.kind === 'snapshot') ? { from: loadBundle().from, to: loadBundle().to, main: loadBundle().main ?? null } : null;
  return {
    total, orgs, bySido, types, snapshot: snap,
    // 법제처 저장본으로만 해 여기 넣지 않은 이 PC의 검진 — 기관 수와 그 기관 (같은 기관의 여러 번은 하나, 화면 안내)
    ...(() => { const l = (entries === last.list ? last.offline ?? [] : []).filter((o) => !scope.org || o === scope.org); return { offline: l.length, offlineOrgs: l }; })(),
    renamed: top(renamed, (g) => ({ from: [...g.froms].sort((a, b) => b[1] - a[1])[0][0], to: g.to, orgs: g.orgs.size, places: g.places.size, list: [...g.orgs].sort() })),
    notFound: top(notFound, (g) => ({ law: g.law, orgs: g.orgs.size, places: g.places.size, list: [...g.orgs].sort() })),
  };
}
