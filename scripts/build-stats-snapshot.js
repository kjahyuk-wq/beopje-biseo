#!/usr/bin/env node
/**
 * 전국 현황 저장본 만들기 — 일괄 검진 결과(out/stats/*.json)를 snapshot/stats.json.gz 하나로 묶는다.
 * 일괄 검진을 돌리지 않은 PC(심사위원 PC 등)에서도 화면 ‘전국 현황’과 지자체별 보고서가 보이게.
 *
 *   node src/checkup-batch.js --sido / --sigungu 전체   → out/stats/
 *   node scripts/build-stats-snapshot.js                  → snapshot/stats.json.gz, snapshot/stats.meta.json
 *   node scripts/build-stats-snapshot.js --stats <폴더>   다른 폴더의 일괄 검진 결과로 묶기
 *
 * out/stats에 결과가 있으면 그것을 쓰고, 없을 때만 이 저장본을 읽는다(src/checkup/stats.js).
 * 용어·충돌(terms), 조례 안 인용(selfRefs), 권리 제한(rights) 묶음도 담는다 — 결과 사이트(scripts/build-site.js)를
 * 저장본만으로 만들어도 보고서와 같은 칸(‘자동 판정이 어려운 것’ 포함)이 다 차게. 훈령·예규(directives)는 뺀다.
 * 세 묶음에서는 담당 부서 같은 공개하지 않는 칸을 지운다(PRIVATE_KEYS). 하위 폴더(history 등)는 읽지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { loadEnv } from '../src/config.js';
import { lawOc } from '../src/law/api.js';
import { STATS_DIR as DEFAULT_STATS_DIR, STATS_SNAPSHOT, STATS_SNAPSHOT_META, packStats } from '../src/checkup/stats.js';

/** 세 묶음(terms·selfRefs·rights)에서 지우는 칸 — 담당 부서·의견·해제·오류 기록·작업 번호·작성자. 어느 깊이에 있든 지운다 */
const PRIVATE_KEYS = new Set(['department', 'citingDepts', 'dept', 'depts', 'opinion', 'opinions', 'dismissed', 'dismiss', 'errors', 'jobId', 'job', 'author']);
const dropPrivate = (v) => (Array.isArray(v) ? v.map(dropPrivate) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !PRIVATE_KEYS.has(k)).map(([k, x]) => [k, dropPrivate(x)])) : v);

loadEnv();
const argi = process.argv.indexOf('--stats');
const STATS_DIR = argi > 0 && process.argv[argi + 1] ? path.resolve(process.argv[argi + 1]) : DEFAULT_STATS_DIR;
if (!fs.existsSync(STATS_DIR)) { console.error(`${STATS_DIR}이 없습니다. 먼저 일괄 검진(src/checkup-batch.js)을 돌리세요.`); process.exit(1); }
const results = [];
for (const f of fs.readdirSync(STATS_DIR, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith('.json')).map((e) => e.name).sort()) {
  try {
    const r = JSON.parse(fs.readFileSync(path.join(STATS_DIR, f), 'utf8'));
    // 훈령·예규(directives)는 뺀다. 용어·충돌·조례 안 인용·권리 제한은 공개하지 않는 칸을 지우고 담는다
    const { selfRefs, terms, rights, directives, ...slim } = r ?? {};
    for (const [k, v] of Object.entries({ terms, selfRefs, rights })) if (Array.isArray(v)) slim[k] = dropPrivate(v);
    if (slim?.summary && slim.home?.org) results.push(slim);
  } catch { console.error(`읽지 못해 뺌: ${f}`); }
}
if (!results.length) { console.error('묶을 검진 결과가 없습니다.'); process.exit(1); }
// 날짜 범위는 실제로 쓴 법제처 자료 기준 (판정만 다시 한 결과는 검진일과 자료 날짜가 다를 수 있다)
const dates = results.flatMap((r) => [r.dataFrom ?? r.date, r.dataTo ?? r.date]).sort();
// 주로 쓴 날: 지자체마다 주로 쓴 날(dataMain) 가운데 가장 많은 날
const count = new Map();
for (const r of results) { const d = r.dataMain ?? r.date; count.set(d, (count.get(d) ?? 0) + 1); }
const main = [...count].sort((a, b) => b[1] - a[1])[0][0];
const text = JSON.stringify({ from: dates[0], to: dates.at(-1), main, results });
// 인증키 글자가 어디에든 있으면 멈춘다
const oc = lawOc();
if (oc && oc.length >= 4 && text.includes(oc)) { console.error('저장본에 인증키 글자가 남아 있어 멈춥니다.'); process.exit(1); }
fs.mkdirSync(path.dirname(STATS_SNAPSHOT), { recursive: true });
const { buf, at } = packStats({ from: dates[0], to: dates.at(-1), main }, results);
if (zlib.gunzipSync(buf).toString('utf8') !== text) { console.error('묶은 저장본을 다시 풀어 보니 다릅니다.'); process.exit(1); }
fs.writeFileSync(STATS_SNAPSHOT, buf);
fs.writeFileSync(STATS_SNAPSHOT_META, JSON.stringify({ from: dates[0], to: dates.at(-1), main, count: results.length, size: buf.length, at }));
console.log(`지자체 ${results.length}곳 (법제처 자료 주로 ${main}, 범위 ${dates[0]} ~ ${dates.at(-1)}) → ${path.relative(process.cwd(), STATS_SNAPSHOT)} ${(fs.statSync(STATS_SNAPSHOT).size / 1e6).toFixed(1)}MB`);
