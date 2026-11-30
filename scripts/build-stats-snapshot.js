#!/usr/bin/env node
/**
 * 전국 현황 저장본 만들기 — 일괄 검진 결과(out/stats/*.json)를 snapshot/stats.json.gz 하나로 묶는다.
 * 일괄 검진을 돌리지 않은 PC(심사위원 PC 등)에서도 화면 ‘전국 현황’과 지자체별 보고서가 보이게.
 *
 *   node src/checkup-batch.js --sido / --sigungu 전체   → out/stats/
 *   node scripts/build-stats-snapshot.js                  → snapshot/stats.json.gz, snapshot/stats.meta.json
 *
 * out/stats에 결과가 있으면 그것을 쓰고, 없을 때만 이 저장본을 읽는다(src/checkup/stats.js).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { loadEnv } from '../src/config.js';
import { lawOc } from '../src/law/api.js';
import { STATS_DIR, STATS_SNAPSHOT, STATS_SNAPSHOT_META } from '../src/checkup/stats.js';

loadEnv();
if (!fs.existsSync(STATS_DIR)) { console.error(`${STATS_DIR}이 없습니다. 먼저 일괄 검진(src/checkup-batch.js)을 돌리세요.`); process.exit(1); }
const results = [];
for (const f of fs.readdirSync(STATS_DIR).filter((n) => n.endsWith('.json')).sort()) {
  try {
    const r = JSON.parse(fs.readFileSync(path.join(STATS_DIR, f), 'utf8'));
    // 전국 현황은 인용 검진 결과만 보여 준다 — 자치법규별 참고 묶음(조례 안 인용·용어·충돌·훈령·예규)은 빼서 저장본을 작게 (지자체별 보고서는 이 묶음 없이 그려진다)
    const { selfRefs, terms, rights, directives, ...slim } = r ?? {};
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
fs.writeFileSync(STATS_SNAPSHOT, zlib.gzipSync(text, { level: 9 }));
fs.writeFileSync(STATS_SNAPSHOT_META, JSON.stringify({ from: dates[0], to: dates.at(-1), main, count: results.length }));
console.log(`지자체 ${results.length}곳 (법제처 자료 주로 ${main}, 범위 ${dates[0]} ~ ${dates.at(-1)}) → ${path.relative(process.cwd(), STATS_SNAPSHOT)} ${(fs.statSync(STATS_SNAPSHOT).size / 1e6).toFixed(1)}MB`);
