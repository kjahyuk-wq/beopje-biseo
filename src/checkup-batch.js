#!/usr/bin/env node
/**
 * 여러 지자체를 한꺼번에 건강검진 — 전국 현황(화면 ‘전국 현황’)에 쓸 결과를 모은다.
 *
 *   node src/checkup-batch.js 대구광역시 "경기도 수원시"     이름을 적은 곳만
 *   node src/checkup-batch.js --sido                      16개 시·도 본청
 *   node src/checkup-batch.js --sigungu 대구               그 시·도의 시·군·구 전부
 *   node src/checkup-batch.js --sigungu 전체               모든 시·도의 시·군·구 (220여 곳, 하루 가까이 걸림)
 *   --skip-done   오늘 이미 검진(판정)한 곳은 건너뜀
 *   --since 2026-10-06   그날 이후 검진(판정)한 곳은 건너뜀 (멈춘 일괄 검진 이어 가기 — --rejudge와 함께 쓰면 그날 이후 다시 판정한 곳을 건너뜀)
 *   --elis        훈령·예규(ELIS)도 읽음 (기본은 뺌 — 전국 현황에 쓰지 않고 오래 걸림)
 *   --rejudge     판정 규칙만 바꿨을 때 — 지난 검진 때 받아 둔 법제처 응답(out/.cache)을 날짜와 상관없이 다시 써서
 *                 판정만 새로 하고, 검진일은 원래 날짜로 둔다 (받아 둔 응답이 없는 조회만 새로 받는다)
 *
 * 결과는 out/stats/<기관>.json (건강검진 결과 그대로). 날마다 줄인 기록은 out/stats/history/<기관>/<날짜>.json (바뀐 것 알림 — src/checkup/history.js). 법제처 응답은 12시간 캐시되므로 같은 날 다시 돌리면 빠르다.
 * 한 곳이 실패해도 다음 곳으로 넘어간다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadEnv, kstToday } from './config.js';
import { resolveHome } from './home.js';
import { REGIONS, listSigungu, dataRangeStart, dataRange, useLawIndex } from './law/api.js';
import { runCheckup } from './checkup/index.js';
import { STATS_DIR, judgedOn } from './checkup/stats.js';
import { safeFileName } from './bill/text.js';
import { saveHistory, backfillHistory } from './checkup/history.js';
import { syncRevive } from './opinions.js';

loadEnv();
const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const rejudge = flag('--rejudge');
// 훈령·예규(ELIS)는 전국 현황에 쓰지 않고, 공공 누리집을 0.6초 간격으로 기관마다 수백 번 부르게 되므로 일괄 검진에서는 기본으로 뺀다
if (!flag('--elis')) process.env.ELIS = '0';
if (rejudge) process.env.LAW_CACHE_ANY = '1';
const safe = safeFileName;

// 기관 이름: --로 시작하지 않고, 값을 받는 옵션(--sigungu 대구, --since 날짜)의 값도 아닌 것
let orgs = args.filter((a, i) => !a.startsWith('--') && !['--sigungu', '--since'].includes(args[i - 1]));
if (flag('--sido')) orgs = Object.values(REGIONS).map((r) => r.name);
const si = args.indexOf('--sigungu');
if (si >= 0) {
  const key = args[si + 1];
  // “전체”: 모든 시·도의 시·군·구 (시·도 순서대로)
  const keys = key === '전체' ? Object.keys(REGIONS) : [key];
  if (!keys.every((k) => REGIONS[k])) { console.error(`시·도를 알 수 없습니다: ${key} — 예) 대구, 경기, 전체`); process.exit(1); }
  orgs = [];
  // 한 시·도의 목록을 못 받아도 나머지는 돈다
  for (const k of keys) { try { orgs.push(...await listSigungu(k)); } catch (e) { console.error(`${REGIONS[k].name} 시·군·구 목록을 받지 못했습니다: ${e.message}`); } }
}
if (!orgs.length) {
  console.error('검진할 지자체를 적어 주세요. 예) node src/checkup-batch.js --sido   또는   node src/checkup-batch.js 대구광역시 "경기도 수원시"');
  process.exit(1);
}

fs.mkdirSync(STATS_DIR, { recursive: true });
const today = kstToday(); // 한국 시간
// --since 2026-10-06: 그날 이후 검진한 곳은 건너뜀 (PC가 꺼져 멈춘 일괄 검진을 이어 갈 때 — 검진 규칙이 그 뒤 바뀌지 않았을 때만)
const si2 = args.indexOf('--since');
const since = si2 >= 0 ? args[si2 + 1] : flag('--skip-done') ? today : null;
if (si2 >= 0 && (!since || since.startsWith('--'))) { console.error('--since 뒤에 날짜를 적어 주세요 — 예) --since 2026-10-06'); process.exit(1); }
if (since && !/^\d{4}-\d{2}-\d{2}$/.test(since)) { console.error(`--since 날짜 형식이 틀립니다: ${since} — 예) 2026-10-06`); process.exit(1); }
// 판정한 날(judgedAt — --rejudge는 검진일을 옛 날짜로 두므로 따로 적는다)로 본다. 파일 끝만 읽는다. 깨진 파일은 다시 검진
const doneSince = (file) => (judgedOn(file) ?? '') >= since;
console.log(`${orgs.length}곳 건강검진 — 결과는 ${STATS_DIR}`);
useLawIndex({ log: (s) => console.log(s) });
let ok = 0, fail = 0;
for (const [i, name] of orgs.entries()) {
  let home;
  try { home = resolveHome(name); } catch (e) { console.log(`[${i + 1}/${orgs.length}] ${name} — 건너뜀: ${e.message}`); fail++; continue; }
  const file = path.join(STATS_DIR, safe(home.org) + '.json');
  if (since && doneSince(file)) { console.log(`[${i + 1}/${orgs.length}] ${home.org} — ${since === today ? '오늘' : `${since} 이후`} 이미 검진함`); ok++; continue; }
  const t = Date.now();
  try {
    // 결과 파일을 덮어쓰기 전에 — 기록이 아직 없으면 지난 결과부터 기록으로 옮겨 둔다(다음 검진과 견줄 수 있게)
    backfillHistory(home.org);
    dataRangeStart();
    const r = await runCheckup({ home, log: () => {}, orgNamesOn: !!process.env.CHECKUP_ORGNAMES }); // 옛 기관 이름은 기관마다 지난 판 수십 개를 받아야 해 전국 일괄에서는 켤 때만
    // 실제로 쓴 법제처 자료의 날짜 범위 (보고서·전국 현황에 “자료 기준”으로 보인다)
    const dr = dataRange();
    if (dr) { r.dataFrom = dr.from; r.dataTo = dr.to; r.dataMain = dr.main; if (dr.snapshot) r.dataSnapshot = dr.snapshot; }
    // 판정만 다시 — 자료는 지난 검진 날짜 그대로이므로 검진일도 그대로
    if (rejudge) { try { r.date = JSON.parse(fs.readFileSync(file, 'utf8')).date ?? r.date; } catch {} }
    // 판정한 날 — 맨 끝 칸이라 이어 가기(doneSince)가 파일 끝만 읽는다
    r.judgedAt = today;
    // 다 쓴 뒤 이름을 바꾼다 — 쓰는 도중에 화면(/api/stats)이 반쯤 쓴 파일을 읽지 않게
    fs.writeFileSync(file + '.tmp', JSON.stringify(r));
    fs.renameSync(file + '.tmp', file);
    // 바뀐 것 알림 — 날마다 한 장씩 줄여 남긴다(out/stats/history). 남기지 못해도 검진은 그대로
    saveHistory(r, { via: 'batch', rejudge });
    // 의견·해제 — 해제해 둔 항목의 근거 법령이 바뀌었으면 해제를 풀어 다시 올린다. 판정만 다시(--rejudge)는 법령 자료가 그대로라 해제가 유지된다
    syncRevive(home.org, r); // rejudge: 판정만 다시 한 것임을 적어 둔다 — 알림이 ‘검진 규칙 개선’으로 따로 묶는다
    console.log(`[${i + 1}/${orgs.length}] ${home.org} — 자치법규 ${r.ordinances}건 · 고칠 곳 ${r.summary.high} · 확인 ${r.summary.medium} · ${Math.round((Date.now() - t) / 1000)}초`);
    ok++;
  } catch (e) {
    console.log(`[${i + 1}/${orgs.length}] ${home.org} — 실패: ${e.message}`);
    fail++;
  }
}
console.log(`끝 — 성공 ${ok} · 실패 ${fail}`);
