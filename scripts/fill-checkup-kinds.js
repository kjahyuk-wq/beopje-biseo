#!/usr/bin/env node
/**
 * 예전 일괄 검진 결과(out/stats/*.json)에 종류별 건수(kinds: { 조례, 규칙, 의회규칙 })를 채운다.
 * 2026. 12. 15. 전에는 검진 결과에 합친 수(ordinances)만 남겨 화면에서 조례·규칙을 나눠 볼 수 없었다.
 * 검진 때 받아 둔 법제처 목록(out/.cache)을 다시 읽어 센다. 다시 센 합계가 저장된 수와 다르면 채우지 않고 알린다.
 *
 *   LAW_CACHE_ANY=1 node scripts/fill-checkup-kinds.js            kinds 없는 결과만
 *   LAW_CACHE_ANY=1 node scripts/fill-checkup-kinds.js 대전광역시  이름이 이 글로 시작하는 기관만
 *   그다음 node scripts/build-stats-snapshot.js 로 전국 저장본을 다시 묶는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadEnv } from '../src/config.js';
import { listOrgOrdinances } from '../src/law/api.js';
import { resolveHome } from '../src/home.js';
import { kindCounts } from '../src/checkup/index.js';
import { STATS_DIR } from '../src/checkup/stats.js';

loadEnv();
const only = process.argv[2] ?? '';
const files = fs.readdirSync(STATS_DIR, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith('.json')).map((e) => e.name).sort();
let filled = 0, skipped = 0, differ = 0;
for (const f of files) {
  const file = path.join(STATS_DIR, f);
  let r;
  try { r = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { console.error(`읽지 못함: ${f}`); continue; }
  const org = r?.home?.org;
  if (!org || (only && !org.startsWith(only))) continue;
  if (r.kinds && Object.keys(r.kinds).length) { skipped++; continue; }
  try {
    const home = resolveHome(org);
    const list = await listOrgOrdinances(home.org, home.sidoKey);
    if (list.length !== r.ordinances) { differ++; console.log(`합계가 달라 그대로 둠: ${org} (저장 ${r.ordinances}, 다시 셈 ${list.length})`); continue; }
    // kinds를 ordinances 바로 뒤에 둔다(파일 끝의 judgedAt 칸은 그대로 끝에 — judgedOn이 끝 몇백 바이트만 읽는다)
    const out = {};
    for (const [k, v] of Object.entries(r)) { out[k] = v; if (k === 'ordinances') out.kinds = kindCounts(list); }
    fs.writeFileSync(file, JSON.stringify(out));
    filled++;
    console.log(`채움: ${org} ${JSON.stringify(out.kinds)}`);
  } catch (e) { differ++; console.log(`못 셈: ${org} — ${e.message}`); }
}
console.log(`채움 ${filled}곳, 이미 있음 ${skipped}곳, 못 채움 ${differ}곳`);
