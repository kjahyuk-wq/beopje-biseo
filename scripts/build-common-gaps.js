#!/usr/bin/env node
/**
 * 전국 공통 미제정 위임 표 만들기 — 같은 급(시·도 본청 / 시·군·구) 자치단체 가운데 몇 곳이 그 위임을 조례로 정하지 않았는지 센다.
 * 건강검진이 ‘고쳐야 함’ 위임 공백 중 같은 급 대부분이 안 만든 것을 ‘확인할 것’으로 낮출 때 쓴다(src/checkup/common-gaps.js).
 *
 *   node scripts/build-common-gaps.js                    out/stats + snapshot/stats.json.gz → config/common-gaps.json
 *   node scripts/build-common-gaps.js --stats <폴더>      다른 폴더의 일괄 검진 결과로
 *   node scripts/build-common-gaps.js --out <파일>        다른 곳에 쓰기
 *
 * 기관마다 가장 최근 결과 하나(자료 날짜 → 판정한 날 순). 법제처 저장본으로만 한 검진(dataSnapshot)과 교육청은 뺀다.
 * 분모는 그 급의 검진 결과가 있는 기관 수 전체 — 그 법을 인용하지 않아 따져 보지 않은 곳도 분모에 들어가 비율이 낮게 나온다(낮추는 쪽으로 치우치지 않게).
 * 표에는 공백 비율이 절반 이상인 위임만 담는다(파일을 작게). 다른 위임은 표에 없으면 그대로 ‘고쳐야 함’.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { STATS_DIR as DEFAULT_STATS_DIR, STATS_SNAPSHOT } from '../src/checkup/stats.js';
import { COMMON_GAPS_FILE } from '../src/checkup/common-gaps.js';

const arg = (f) => { const i = process.argv.indexOf(f); return i > 0 ? process.argv[i + 1] : null; };
const STATS_DIR = arg('--stats') ? path.resolve(arg('--stats')) : DEFAULT_STATS_DIR;
const OUT = arg('--out') ? path.resolve(arg('--out')) : COMMON_GAPS_FILE;
const KEEP = 0.5;
const SINGLE_TIER = new Set(['세종특별자치시', '제주특별자치도']);

/** 결과 하나에서 필요한 칸만 — 큰 파일을 여러 개 붙들고 있지 않게 */
const slim = (r) => ({
  org: r.home.org, level: r.home.level, when: r.dataTo ?? r.date ?? '', judged: r.judgedAt ?? '',
  gaps: [...new Set((r.gaps ?? []).map((g) => `${g.law}|${g.label}`))], covered: r.covered ?? [],
});
const usable = (r) => r?.home?.org && r.summary && !r.dataSnapshot && !/교육청$/.test(r.home.org) && ['sido', 'sigungu'].includes(r.home.level) && Array.isArray(r.covered);

const latest = new Map();
const put = (x) => {
  const cur = latest.get(x.org);
  if (!cur || x.when > cur.when || (x.when === cur.when && x.judged >= cur.judged)) latest.set(x.org, x);
};
let sources = [];
try {
  const b = JSON.parse(zlib.gunzipSync(fs.readFileSync(STATS_SNAPSHOT)).toString('utf8'));
  for (const r of b.results ?? []) if (usable(r)) put(slim(r));
  sources.push(`snapshot ${b.from ?? ''}~${b.to ?? ''}`);
} catch { /* 저장본 없음 */ }
if (fs.existsSync(STATS_DIR)) {
  let n = 0;
  for (const f of fs.readdirSync(STATS_DIR, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith('.json'))) {
    try { const r = JSON.parse(fs.readFileSync(path.join(STATS_DIR, f.name), 'utf8')); if (usable(r)) { put(slim(r)); n++; } } catch { console.error(`읽지 못해 뺌: ${f.name}`); }
  }
  sources.push(`out/stats ${n}곳`);
}
const all = [...latest.values()];
if (!all.length) { console.error('검진 결과가 없습니다. 일괄 검진(src/checkup-batch.js)이나 저장본(snapshot/stats.json.gz)이 있어야 합니다.'); process.exit(1); }

const levels = {}, items = {};
for (const level of ['sido', 'sigungu']) {
  const orgs = all.filter((x) => x.level === level);
  if (!orgs.length) continue;
  levels[level] = { total: orgs.length, ...(level === 'sido' ? { singleTier: orgs.map((x) => x.org).filter((o) => SINGLE_TIER.has(o)) } : {}) };
  const cnt = new Map(); // key → [공백, 정함, 정한 단층제]
  const row = (k) => { if (!cnt.has(k)) cnt.set(k, [0, 0, 0]); return cnt.get(k); };
  for (const x of orgs) {
    for (const k of x.gaps) row(k)[0]++;
    for (const k of x.covered) { const r = row(k); r[1]++; if (SINGLE_TIER.has(x.org)) r[2]++; }
  }
  items[level] = Object.fromEntries([...cnt].filter(([, r]) => r[0] / orgs.length >= KEEP).sort(([a], [b]) => a.localeCompare(b, 'ko'))
    .map(([k, r]) => [k, level === 'sido' ? r : r.slice(0, 2)]));
}
const dates = all.map((x) => x.when).filter(Boolean).sort();
const table = { built: new Date().toISOString().slice(0, 10), source: { from: dates[0], to: dates.at(-1), count: all.length, from_files: sources }, levels, items };
fs.writeFileSync(OUT, JSON.stringify(table, null, 1) + '\n');
const over = (lv) => Object.values(items[lv] ?? {}).filter((r) => r[0] / levels[lv].total >= 0.8).length;
console.log(`${OUT} — 시·도 ${levels.sido?.total ?? 0}곳(80% 이상 공백 ${over('sido')}건) · 시·군·구 ${levels.sigungu?.total ?? 0}곳(80% 이상 공백 ${over('sigungu')}건)`);
