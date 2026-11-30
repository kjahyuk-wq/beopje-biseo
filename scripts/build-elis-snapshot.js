#!/usr/bin/env node
/**
 * ELIS 훈령·예규 저장본(snapshot/elis.json.gz) 만들기 — 키 없는 PC·인터넷 없는 PC에서도 건강검진의 훈령·예규 칸이 나오게
 *
 *   node scripts/build-elis-snapshot.js 대전광역시          그 기관의 목록·본문을 ELIS에서 받아(받아 둔 것은 그대로) 저장본에 더한다
 *
 * 저장본에는 이 명령으로 읽은 목록 쪽과 본문을 담는다 (열쇠는 src/law/elis.js 캐시와 같은 sha1).
 * 이미 저장본에 있는 다른 기관은 그대로 두고 합친다 — 기관을 하나씩 따로 돌려도 앞서 담은 기관(대전)이 지워지지 않게.
 * 쓴 열쇠는 법제처 기록 파일(out/law-record.txt) 끝에 잠시 붙였다가 그 부분만 떼어 낸다 — 도중에 Ctrl+C로 끊어도 앞 내용은 남는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RECORD = path.join(ROOT, 'out', 'law-record.txt');

/** 기존 저장본과 새로 읽은 것 합치기 — 같은 열쇠는 새것, 기관 목록은 합집합 */
export function mergeElisSnapshot(old, { date, orgs, data }) {
  return { date, orgs: [...new Set([...(old?.orgs ?? []), ...orgs])], data: { ...(old?.data ?? {}), ...data } };
}

async function main() {
  const orgs = process.argv.slice(2);
  if (!orgs.length) { console.error('기관 이름을 적으세요 — 예) node scripts/build-elis-snapshot.js 대전광역시'); process.exit(1); }
  // 쓴 열쇠를 기록 파일 끝에 적게 한다 — 이번에 붙은 부분(start 뒤)만 읽고 끝에 떼어 낸다
  fs.mkdirSync(path.dirname(RECORD), { recursive: true });
  const existed = fs.existsSync(RECORD);
  const start = existed ? fs.statSync(RECORD).size : 0;
  process.env.LAW_RECORD = '1';
  const { resolveHome } = await import('../src/home.js');
  const { listOrgDirectives, getDirective, ELIS_SNAPSHOT } = await import('../src/law/elis.js');
  const { kstToday } = await import('../src/config.js');
  try {
    for (const org of orgs) {
      const list = await listOrgDirectives(resolveHome(org));
      if (!list) throw new Error(`${org}: ELIS에 없는 시·도입니다`);
      let bad = 0;
      for (const item of list) await getDirective(item).catch(() => bad++);
      console.log(`${org}: 훈령·예규 ${list.length}건${bad ? ` (본문 없음 ${bad}건)` : ''}`);
    }
    const added = fs.existsSync(RECORD) ? fs.readFileSync(RECORD).subarray(start).toString('utf8') : '';
    const keys = [...new Set(added.split(/\r?\n/).filter((l) => l.startsWith('elis:')).map((l) => l.slice(5)))];
    const dir = path.join(process.env.LAW_CACHE_DIR ? path.resolve(process.env.LAW_CACHE_DIR) : path.join(ROOT, 'out', '.cache'), 'elis');
    const data = {};
    for (const k of keys) {
      const f = path.join(dir, k + '.json');
      if (fs.existsSync(f)) data[k] = JSON.parse(fs.readFileSync(f, 'utf8'));
    }
    let old = null;
    try { old = JSON.parse(zlib.gunzipSync(fs.readFileSync(ELIS_SNAPSHOT)).toString('utf8')); } catch { /* 처음 만듦 */ }
    const snap = mergeElisSnapshot(old, { date: kstToday(), orgs, data });
    fs.mkdirSync(path.dirname(ELIS_SNAPSHOT), { recursive: true });
    fs.writeFileSync(ELIS_SNAPSHOT, zlib.gzipSync(JSON.stringify(snap), { level: 9 }));
    console.log(`저장본 ${path.relative(ROOT, ELIS_SNAPSHOT)} — 이번 ${Object.keys(data).length}개, 모두 ${Object.keys(snap.data).length}개 · 기관 ${snap.orgs.join(', ')} (${(fs.statSync(ELIS_SNAPSHOT).size / 1024).toFixed(0)}KB)`);
  } finally {
    // 이번에 붙인 줄만 떼어 낸다 (앞 내용은 손대지 않음)
    if (!existed) fs.rmSync(RECORD, { force: true });
    else if (fs.existsSync(RECORD)) fs.truncateSync(RECORD, start);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
