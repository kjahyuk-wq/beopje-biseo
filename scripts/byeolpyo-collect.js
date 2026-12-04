#!/usr/bin/env node
/**
 * 대전(본청·5개 구) 자치법규 별표 모으기 — 시범 (건강검진 본 흐름에는 아직 연결하지 않음)
 *
 *   node scripts/byeolpyo-collect.js <보관 폴더>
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
import { listOrgOrdinances, listSigungu, REGIONS, getOrdinance } from '../src/law/api.js';
import { extractBlocks } from '../src/extract/index.js';
import { blocksToText } from '../src/checkup/byeolpyo-fees.js';

const out = process.argv[2];
// --all: 전국(시·도 본청 + 시·군·구). 없으면 대전 시범 6곳
const ALL = process.argv.includes('--all');
const ORGS = ALL ? [] : ['대전광역시', '대전광역시 동구', '대전광역시 중구', '대전광역시 서구', '대전광역시 유성구', '대전광역시 대덕구'].map((org) => ({ org, region: '대전' }));
if (ALL) for (const [region, R] of Object.entries(REGIONS)) {
  ORGS.push({ org: R.name, region });
  for (const org of await listSigungu(region)) ORGS.push({ org, region });
}
if (!out) { console.error('보관 폴더를 주세요'); process.exit(1); }
for (const d of ['files', 'text']) fs.mkdirSync(path.join(out, d), { recursive: true });
const log = (o) => fs.appendFileSync(path.join(out, 'log.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();

/**
 * 한글(HWP 5.0·HWPX)은 기존 추출기로. 오래된 별표 가운데 EUC-KR 글 파일로 올라온 것(“[별표 1]”로 시작)은 줄마다 문단으로.
 * HWP 3.0(“HWP Document File”)·그림(JPEG)·안내 화면(HTML)은 읽지 못한 것으로 남긴다.
 */
function readAnnex(buf) {
  try { return extractBlocks(buf, { imageTables: true, spreadsheet: true }); } catch (e) {
    const head = buf.subarray(0, 64).toString('latin1');
    if (/^HWP /.test(head)) throw new Error('HWP 3.0 형식(읽지 못함)');
    if (buf[0] === 0xff && buf[1] === 0xd8) throw new Error('그림(JPEG) 별표(읽지 못함)');
    if (/^\s*</.test(head)) throw new Error('법제처가 파일 대신 안내 화면을 돌려줌');
    const text = new TextDecoder('euc-kr').decode(buf);
    if (!/별표/.test(text.slice(0, 200))) throw e;
    return { format: 'text-euckr', blocks: text.split(/\r?\n/).map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim()).map((l) => ({ type: 'para', text: l })) };
  }
}

// 1) 목록과 조문 — 이미 적은 자치법규는 건너뛴다
const ordFile = path.join(out, 'ordinances.jsonl');
const done = new Map();
// 전국은 이 파일이 1GB를 넘어 한 번에 읽으면 멈춘다(문자열 길이 한도, 2026. 12. 4.) — 한 줄씩 읽고, 별표 받기에 쓰는 칸만 남긴다
const slim = (o) => ({ mst: o.mst, name: o.name, annexes: o.annexes });
if (fs.existsSync(ordFile)) {
  const rl = readline.createInterface({ input: fs.createReadStream(ordFile, 'utf8'), crlfDelay: Infinity });
  for await (const line of rl) if (line.trim()) { const o = JSON.parse(line); done.set(o.mst, slim(o)); }
}
const counts = {};
for (const { org, region } of ORGS) {
  let list;
  try { list = await listOrgOrdinances(org, region); } catch (e) { log({ step: 'list', org, error: e.message }); continue; }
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
    } catch (e) { log({ step: 'ordinance', mst: x.mst, name: x.name, error: e.message }); }
  }
}
fs.writeFileSync(path.join(out, 'counts.json'), JSON.stringify(counts, null, 1));

// 2) 별표(별지 서식은 빼고) 받기·읽기
const targets = [...done.values()].flatMap((o) => o.annexes.filter((a) => /별표/.test(a.title) && a.flSeq).map((a) => ({ o, a })));
console.log(`별표 첨부 ${targets.length}개`);
let ok = 0, fail = 0, n = 0;
for (const { o, a } of targets) {
  n++;
  const bin = path.join(out, 'files', a.flSeq + '.bin'), js = path.join(out, 'text', a.flSeq + '.json');
  if (fs.existsSync(js)) { ok++; continue; }
  try {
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
fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary));
