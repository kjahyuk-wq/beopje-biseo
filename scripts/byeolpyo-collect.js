#!/usr/bin/env node
/**
 * 대전(본청·5개 구) 자치법규 별표 모으기 — 시범 (건강검진 본 흐름에는 아직 연결하지 않음)
 *
 *   node scripts/byeolpyo-collect.js <보관 폴더> [--all] [--update] [--retry]
 *
 * 보관 폴더(저장소 밖)에 남기는 것
 *   ordinances.jsonl  자치법규마다 한 줄: 이름·종류·기관·시행일·조문·별표 목록
 *   files/<flSeq>.bin 법제처에서 받은 별표 원본(HWP 5.0 또는 HWPX, 확장자 없이 옴)
 *   text/<flSeq>.json 뽑은 문단·표 블록, text/<flSeq>.txt 사람이 읽는 글
 *   log.jsonl         받기·읽기 결과(성공·실패)
 * 이미 받은 파일·뽑은 글은 건너뛰므로 끊겨도 다시 돌리면 이어서 한다. 별표 받기는 1초 간격.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { once } from 'node:events';
import { listOrgOrdinances, listSigungu, REGIONS, getOrdinance } from '../src/law/api.js';
import { readAnnex } from './byeolpyo-read.js';
import { blocksToText } from '../src/checkup/byeolpyo-fees.js';

const out = process.argv[2];
// --all: 전국(시·도 본청 + 시·군·구). 없으면 대전 시범 6곳
const ALL = process.argv.includes('--all');
// --retry: 목록·조문은 다시 받지 않고(ordinances.jsonl 그대로) 읽지 못한 별표만 다시 — 안내 화면(HTML)으로 받은 파일은 지우고 다시 받는다
const RETRY = process.argv.includes('--retry');
// --update: 새로 받은 목록에 없는 자치법규(개정·폐지로 일련번호가 바뀐 옛 판)는 ordinances.jsonl에서 뺀다 — 옛 판이 남으면 검진이 지난 별표로 판정한다(2026. 12. 14.)
//   안전장치(코덱스ㆍ안티그래비티 검토 2026. 12. 15.)
//   - 목록을 끝까지 받은 기관만 정리한다: 0건, 400쪽에서 잘림, 이전보다 10% 넘게 줄어든 목록은 정리하지 않는다
//   - 새 판 본문을 받지 못한 기관에서는 같은 이름의 새 판이 저장된 옛 판만 뺀다(폐지로 보이는 것도 남긴다)
//   - 별표까지 다 받은 뒤 정리하고, 같은 폴더의 임시 파일에 다 쓴 다음 한 번에 바꾼다. 옛 파일은 .old-<시각>, 최근 2개만 남긴다
//   - 법령 저장본(LAW_CACHE_ANY)으로 받은 목록은 최신이 아니므로 정리하지 않는다
const UPDATE = process.argv.includes('--update');
const ORGS = ALL ? [] : ['대전광역시', '대전광역시 동구', '대전광역시 중구', '대전광역시 서구', '대전광역시 유성구', '대전광역시 대덕구'].map((org) => ({ org, region: '대전' }));
if (ALL && !RETRY) for (const [region, R] of Object.entries(REGIONS)) {
  ORGS.push({ org: R.name, region });
  for (const org of await listSigungu(region)) ORGS.push({ org, region });
}
if (!out) { console.error('보관 폴더를 주세요'); process.exit(1); }
for (const d of ['files', 'text']) fs.mkdirSync(path.join(out, d), { recursive: true });
const log = (o) => fs.appendFileSync(path.join(out, 'log.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();


// 1) 목록과 조문 — 이미 적은 자치법규는 건너뛴다
const ordFile = path.join(out, 'ordinances.jsonl');
const done = new Map();
// 전국은 이 파일이 1GB를 넘어 한 번에 읽으면 멈춘다(문자열 길이 한도, 2026. 12. 4.) — 한 줄씩 읽고, 별표 받기에 쓰는 칸만 남긴다
const slim = (o) => ({ mst: o.mst, name: o.name, org: o.org, annexes: o.annexes });
if (fs.existsSync(ordFile)) {
  const rl = readline.createInterface({ input: fs.createReadStream(ordFile, 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) if (line.trim()) { const o = JSON.parse(line); done.set(o.mst, slim(o)); }
}
const counts = {};
const current = new Set(), complete = new Set(), fetchFailed = new Set();
// 이전 보관본의 기관별 건수 — 목록이 크게 줄면 덜 받은 것으로 본다
const prevCount = {};
for (const o of done.values()) prevCount[o.org] = (prevCount[o.org] ?? 0) + 1;
for (const { org, region } of ORGS) {
  let list;
  try { list = await listOrgOrdinances(org, region); } catch (e) { log({ step: 'list', org, error: e.message }); continue; }
  for (const x of list) current.add(x.mst);
  // 끝까지 받은 목록인가 — 0건ㆍ잘림ㆍ이전보다 10% 넘게 줄면 이번에는 정리하지 않는다
  const shrunk = prevCount[org] >= 10 && list.length < prevCount[org] * 0.9;
  if (list.length && !list.truncated && !shrunk) complete.add(org);
  else log({ step: 'list-incomplete', org, got: list.length, before: prevCount[org] ?? 0, truncated: list.truncated ?? null });
  counts[org] = list.length;
  console.log(`${org}: ${list.length}건`);
  for (const x of list) {
    if (done.has(x.mst)) continue;
    try {
      const o = await getOrdinance(x.mst);
      const rec = {
        mst: x.mst, name: o.name, kind: o.kind, org, effective: o.effective,
        articles: o.articles.map((a) => ({ label: a.label, title: a.title, text: a.text })),
        annexes: o.annexes.map((a) => ({ no: a.no, title: a.title, download: a.download, flSeq: a.download.match(/flSeq=(\d+)/)?.[1] ?? null })),
      };
      fs.appendFileSync(ordFile, JSON.stringify(rec) + '\n');
      done.set(x.mst, slim(rec));
    } catch (e) { fetchFailed.add(org); log({ step: 'ordinance', mst: x.mst, name: x.name, error: e.message }); }
  }
}
if (!RETRY) fs.writeFileSync(path.join(out, 'counts.json'), JSON.stringify(counts, null, 1));

// 2) 별표(별지 서식은 빼고) 받기·읽기
const targets = [...done.values()].flatMap((o) => o.annexes.filter((a) => /별표/.test(a.title) && a.flSeq).map((a) => ({ o, a })));
console.log(`별표 첨부 ${targets.length}개`);
let ok = 0, fail = 0, n = 0;
for (const { o, a } of targets) {
  n++;
  const bin = path.join(out, 'files', a.flSeq + '.bin'), js = path.join(out, 'text', a.flSeq + '.json');
  if (fs.existsSync(js)) { ok++; continue; }
  try {
    // 법제처가 파일 대신 안내 화면을 준 것(잠깐 막힘)은 지우고 다시 받는다
    if (fs.existsSync(bin) && /^\s*</.test(fs.readFileSync(bin).subarray(0, 64).toString('latin1'))) fs.rmSync(bin);
    if (!fs.existsSync(bin)) {
      const u = new URL(a.download);
      if (u.hostname !== 'www.law.go.kr' || u.pathname !== '/flDownload.do') throw new Error('법제처 첨부 주소가 아님');
      await sleep(1000);
      const res = await fetch(u, { headers: { 'User-Agent': 'regulation-agent/0.1' }, redirect: 'error', signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 20 * 1024 * 1024) throw new Error('20MB 초과');
      fs.writeFileSync(bin, buf);
    }
    const { format, blocks } = readAnnex(fs.readFileSync(bin));
    fs.writeFileSync(js, JSON.stringify({ mst: o.mst, name: o.name, flSeq: a.flSeq, format, blocks }));
    fs.writeFileSync(path.join(out, 'text', a.flSeq + '.txt'), `${o.name} (${o.mst})\n\n${blocksToText(blocks)}`);
    ok++;
  } catch (e) { fail++; log({ step: 'annex', mst: o.mst, name: o.name, flSeq: a.flSeq, error: e.message }); }
  if (n % 50 === 0) console.log(`  ${n}/${targets.length} 성공 ${ok} 실패 ${fail}`);
}
const sec = Math.round((Date.now() - t0) / 1000);
const summary = { orgs: counts, ordinances: done.size, withAnnex: new Set(targets.map((t) => t.o.mst)).size, annexFiles: targets.length, ok, fail, seconds: sec };
fs.writeFileSync(path.join(out, RETRY ? 'summary-retry.json' : 'summary.json'), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary));

// 3) 옛 판 정리(--update) — 별표까지 받은 뒤에 한 번에 바꾼다
if (UPDATE && !RETRY) {
  if (process.env.LAW_CACHE_ANY) console.log('옛 판 정리 안 함: 법령 저장본(LAW_CACHE_ANY)으로 받은 목록은 최신이 아니다');
  else if (!complete.size || !fs.existsSync(ordFile)) console.log('옛 판 정리 안 함: 끝까지 받은 기관 목록이 없다');
  else await pruneOld();
}

async function pruneOld() {
  // 새 판이 저장된 이름(기관|이름) — 새 판을 못 받은 기관에서는 이것이 있는 옛 판만 뺀다
  const fresh = new Set();
  for (const o of done.values()) if (current.has(o.mst)) fresh.add(`${o.org}|${o.name}`);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '');
  const tmp = `${ordFile}.tmp-${process.pid}`;
  const ws = fs.createWriteStream(tmp, 'utf8');
  let werr = null;
  ws.on('error', (e) => { werr = e; });
  const rl = readline.createInterface({ input: fs.createReadStream(ordFile, 'utf8'), crlfDelay: Infinity });
  let kept = 0, dropped = 0;
  try {
    for await (const line of rl) {
      if (werr) throw werr;
      if (!line.trim()) continue;
      let o = null;
      try { o = JSON.parse(line); } catch { /* 못 읽는 줄은 지우지 않는다 */ }
      const drop = o && complete.has(o.org) && !current.has(o.mst) && (!fetchFailed.has(o.org) || fresh.has(`${o.org}|${o.name}`));
      if (drop) { dropped++; continue; }
      if (!ws.write(line + '\n')) await once(ws, 'drain'); // 오류가 나면 once가 거절한다(리스너가 쌓이지 않게)
      kept++;
    }
    await new Promise((r, j) => { ws.once('error', j); ws.end(r); });
    if (werr) throw werr;
  } catch (e) {
    ws.destroy();
    fs.rmSync(tmp, { force: true });
    console.log(`옛 판 정리 실패, 원래 파일 그대로: ${e.message}`);
    return;
  }
  // 한 번에 바꾸기: 원래 것을 .old-<시각>으로, 임시 파일을 제자리로
  let old = `${ordFile}.old-${stamp}`;
  for (let i = 2; fs.existsSync(old); i++) old = `${ordFile}.old-${stamp}-${i}`;
  fs.renameSync(ordFile, old);
  fs.renameSync(tmp, ordFile);
  // 옛 파일은 최근 2개만(하나가 1GB 넘음)
  const olds = fs.readdirSync(out).filter((n) => n.startsWith('ordinances.jsonl.old-')).sort();
  for (const n of olds.slice(0, -2)) fs.rmSync(path.join(out, n), { force: true });
  console.log(`옛 판 정리: 남김 ${kept}, 뺌 ${dropped}, 끝까지 받은 기관 ${complete.size}, 본문 못 받은 기관 ${fetchFailed.size} (옛 파일 ${path.basename(old)})`);
}
