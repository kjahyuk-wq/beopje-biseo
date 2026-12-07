#!/usr/bin/env node
/**
 * 별표 첨부 번호가 바뀐 자치법규 다시 받기 (2026. 12. 4.)
 *
 *   node scripts/byeolpyo-refresh.js <보관 폴더>           1) 받기: 바뀐 주소를 법제처에서 새로 받아 별표 파일·글을 저장, refresh.jsonl에 새 별표 목록
 *   node scripts/byeolpyo-refresh.js <보관 폴더> --apply   2) 반영: ordinances.jsonl의 별표 목록을 refresh.jsonl 것으로 바꿈(옛 파일은 ordinances.jsonl.bak)
 *
 * 까닭: 법제처가 같은 자치법규(같은 일련번호·시행일)의 별표 첨부 번호(flSeq)를 새로 매기면 옛 주소는 파일 대신
 *   “잘못된 접근입니다” 안내 화면을 준다(제주특별자치도 하수도 사용 조례 171412229 → 172009629 실측). 다시 받아도 소용없고 주소를 새로 받아야 한다.
 * 대상: log.jsonl에서 ‘안내 화면’으로 실패한 별표가 있는 자치법규. 조문은 그대로 두고 별표 목록만 바꾼다.
 * 반영(--apply)은 일괄 검진이 이 폴더를 읽지 않을 때 한다. 법제처 조회·받기는 1초 간격. AI 호출 없음.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { lawOc } from '../src/law/api.js';
import { blocksToText } from '../src/checkup/byeolpyo-fees.js';
import { readAnnex } from './byeolpyo-read.js';

const out = process.argv[2];
if (!out) { console.error('보관 폴더를 주세요'); process.exit(1); }
const APPLY = process.argv.includes('--apply');
const refreshFile = path.join(out, 'refresh.jsonl');
const ordFile = path.join(out, 'ordinances.jsonl');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lines = async function* (file) {
  const rl = readline.createInterface({ input: fs.createReadStream(file, 'utf8'), crlfDelay: Infinity });
  for await (const l of rl) if (l.trim()) yield l;
};

if (APPLY) {
  const fresh = new Map();
  for await (const l of lines(refreshFile)) { const r = JSON.parse(l); fresh.set(String(r.mst), r.annexes); }
  const tmp = ordFile + '.new';
  const w = fs.createWriteStream(tmp, 'utf8');
  let n = 0, changed = 0;
  for await (const l of lines(ordFile)) {
    n++;
    const mst = l.match(/^\{"mst":"([^"]+)"/)?.[1];
    if (mst && fresh.has(mst)) { const o = JSON.parse(l); o.annexes = fresh.get(mst); changed++; if (!w.write(JSON.stringify(o) + '\n')) await new Promise((r) => w.once('drain', r)); }
    else if (!w.write(l + '\n')) await new Promise((r) => w.once('drain', r));
  }
  await new Promise((r) => w.end(r));
  fs.renameSync(ordFile, ordFile + '.bak');
  fs.renameSync(tmp, ordFile);
  console.log(`자치법규 ${n}건 중 ${changed}건의 별표 목록을 바꿨습니다. 옛 파일: ordinances.jsonl.bak`);
  process.exit(0);
}

const oc = lawOc();
if (!oc) { console.error('법제처 키(LAW_OC)가 없습니다'); process.exit(1); }
const log = (o) => fs.appendFileSync(path.join(out, 'log.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...o }) + '\n');

// 안내 화면으로 실패하고 아직 글이 없는 별표가 있는 자치법규
const bad = new Map();
for await (const l of lines(path.join(out, 'log.jsonl'))) {
  if (!l.includes('안내 화면')) continue;
  const r = JSON.parse(l);
  if (r.step === 'annex' && !fs.existsSync(path.join(out, 'text', r.flSeq + '.json'))) bad.set(String(r.mst), r.name);
}
const done = new Set();
if (fs.existsSync(refreshFile)) for await (const l of lines(refreshFile)) done.add(String(JSON.parse(l).mst));
const todo = [...bad].filter(([mst]) => !done.has(mst));
console.log(`주소가 바뀐 별표가 있는 자치법규 ${bad.size}건, 남은 것 ${todo.length}건`);

const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
let ok = 0, fail = 0, i = 0;
for (const [mst, name] of todo) {
  i++;
  try {
    await sleep(1000);
    const u = new URL('https://www.law.go.kr/DRF/lawService.do');
    for (const [k, v] of Object.entries({ OC: oc, target: 'ordin', type: 'JSON', MST: mst })) u.searchParams.set(k, v);
    const res = await fetch(u, { headers: { 'User-Agent': 'regulation-agent/0.1' }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const svc = Object.values(await res.json())[0] ?? {};
    const annexes = arr(svc.별표?.별표단위).map((t) => {
      const download = String(t.별표첨부파일명 ?? '').replace(/^http:/, 'https:');
      return { no: String(parseInt(t.별표번호, 10) || t.별표번호 || ''), title: t.별표제목 ?? '', download, flSeq: download.match(/flSeq=(\d+)/)?.[1] ?? null };
    }).filter((t) => t.title || t.download);
    if (!annexes.length) throw new Error('별표 목록이 비어 있음(폐지·개정으로 일련번호가 바뀌었을 수 있음)');
    for (const a of annexes.filter((x) => /별표/.test(x.title) && x.flSeq)) {
      const bin = path.join(out, 'files', a.flSeq + '.bin'), js = path.join(out, 'text', a.flSeq + '.json');
      if (fs.existsSync(js)) { ok++; continue; }
      try {
        const d = new URL(a.download);
        if (d.hostname !== 'www.law.go.kr' || d.pathname !== '/flDownload.do') throw new Error('법제처 첨부 주소가 아님');
        await sleep(1000);
        const r = await fetch(d, { headers: { 'User-Agent': 'regulation-agent/0.1' }, redirect: 'error', signal: AbortSignal.timeout(30000) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > 20 * 1024 * 1024) throw new Error('20MB 초과');
        fs.writeFileSync(bin, buf);
        const { format, blocks } = readAnnex(buf);
        fs.writeFileSync(js, JSON.stringify({ mst, name, flSeq: a.flSeq, format, blocks }));
        fs.writeFileSync(path.join(out, 'text', a.flSeq + '.txt'), `${name} (${mst})\n\n${blocksToText(blocks)}`);
        ok++;
      } catch (e) { fail++; log({ step: 'refresh-annex', mst, name, flSeq: a.flSeq, error: e.message }); }
    }
    fs.appendFileSync(refreshFile, JSON.stringify({ mst, name, annexes }) + '\n');
  } catch (e) { fail++; log({ step: 'refresh', mst, name, error: e.message }); }
  if (i % 20 === 0) console.log(`  ${i}/${todo.length} 별표 성공 ${ok} 실패 ${fail}`);
}
console.log(JSON.stringify({ ordinances: todo.length, ok, fail }));
