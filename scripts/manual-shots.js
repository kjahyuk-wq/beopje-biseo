#!/usr/bin/env node
// 매뉴얼에 넣을 화면 그림을 찍고, 번호 표시 자리를 잰다.
//   node scripts/manual-shots.js [--url http://localhost:3000] [--only amend,enact]
//
// · 켜져 있는 법제비서(기본 http://localhost:3000)를 Edge(머리 없는 창, 1366×768)로 열어 찍는다. 새 패키지는 쓰지 않는다.
// · 작업은 새로 돌리지 않는다(AI·법제처 호출 없음). 입력 화면은 ‘예시 넣기’만 누르고,
//   결과 화면은 작업 기록에 이미 있는 것(건강검진·자가진단·위임사항·초안 검사)을 연다 — 없으면 그 그림은 건너뛴다.
// · 개인정보가 찍히지 않게 설정 화면의 담당자 칸은 비우고 찍는다(저장하지 않는다).
// · 결과: public/manual/img/<그림>.png, scripts/manual/marks.json(번호 자리 — 그림 크기에 대한 %)
// 찍은 뒤 `node scripts/build-manual.js`로 매뉴얼을 다시 만든다.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREENS } from './manual/content.js';
import { findEdge } from './manual/edge.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMG = path.join(ROOT, 'public', 'manual', 'img');
const MARKS = path.join(ROOT, 'scripts', 'manual', 'marks.json');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const URL0 = arg('--url', 'http://localhost:3000').replace(/\/$/, '');
const ONLY = arg('--only', '')?.split(',').filter(Boolean);
const W = 1366;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch() {
  const exe = findEdge();
  if (!exe) throw new Error('Edge(또는 Chrome)를 찾지 못했습니다 — EDGE_PATH 로 실행 파일을 알려 주세요');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manual-shots-'));
  const port = 9300 + Math.floor(Math.random() * 500);
  const proc = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--no-first-run', '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${W},768`, 'about:blank'], { stdio: 'ignore' });
  let list = [];
  for (let i = 0; i < 60 && !list.length; i++) { try { list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); } catch { /* 아직 안 켜짐 */ } if (!list.length) await sleep(200); }
  const page = list.find((t) => t.type === 'page');
  if (!page) throw new Error('브라우저를 열지 못했습니다');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0; const wait = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); const w = wait.get(m.id); if (!w) return; wait.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); };
  const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; wait.set(id, [res, rej]); ws.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return {
    ev, sleep,
    size: (h) => send('Emulation.setDeviceMetricsOverride', { width: W, height: h, deviceScaleFactor: 1, mobile: false }),
    goto: async (url, ms = 2500) => { await send('Page.navigate', { url }); await sleep(ms); },
    shot: async (file) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); },
    close: async () => { await Promise.race([send('Browser.close').catch(() => {}), sleep(1500)]); await sleep(400); proc.kill(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 잠긴 파일은 둔다 */ } },
  };
}

/* ── 화면마다 찍기 전에 할 일 ── b: 브라우저. false를 돌려주면 그 그림은 건너뛴다 */
const menu = (b, name, ms = 1200) => b.ev(`document.querySelector('.tree .tab[data-tab="${name}"]').click()`).then(() => sleep(ms));
const click = (b, sel) => b.ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
/** 작업 기록에서 제목에 그 글자가 든 가장 최근 ‘끝난’ 작업을 연다 */
async function openJob(b, text) {
  await menu(b, 'history');
  const ok = await b.ev(`const li=[...document.querySelectorAll('#history li')].find(l=>l.querySelector('.h-title')?.textContent.includes(${JSON.stringify(text)})&&!/실패|진행/.test(l.querySelector('.h-meta')?.textContent??''));if(!li)return false;li.querySelector('.hist-open').click();return true;`);
  if (ok) await sleep(4000);
  return ok;
}
const SETUP = {
  home: async (b) => { await click(b, '#goHome'); await sleep(800); for (let i = 0; i < 20 && await b.ev(`return document.querySelector('#statsStat').hidden`); i++) await sleep(500); }, // 전국 현황 숫자가 뜰 때까지
  amend: async (b) => { await menu(b, 'amend'); await click(b, '[data-reset=amend]'); await click(b, '#amExample'); await sleep(6000); },
  'amend-look': async (b) => { await b.ev(`document.querySelector('#amLook').open=true`); await sleep(800); },
  enact: async (b) => { await menu(b, 'enact'); await click(b, '#enExample'); await b.ev(`document.querySelector('[data-panel=enact] details.more').open=true`); await sleep(1200); },
  'enact-check': async (b) => { await click(b, '#enToCheck'); await sleep(600); },
  'inspect-result': (b) => openJob(b, '초안 검사'),
  review: async (b) => { await menu(b, 'review'); await b.ev(`document.querySelector('[data-panel=review] details.more').open=true`); await sleep(400); },
  delegation: (b) => menu(b, 'delegation'),
  'delegation-result': (b) => openJob(b, '위임사항'),
  checkup: async (b) => { await menu(b, 'checkup', 4000); if (await b.ev(`return document.querySelector('#job').hidden`)) { await click(b, '#lastCheckup'); await sleep(4000); } return !(await b.ev(`return document.querySelector('#job').hidden`)); },
  selfcheck: (b) => menu(b, 'selfcheck'),
  'selfcheck-result': (b) => openJob(b, '자가진단'),
  stats: (b) => menu(b, 'stats', 3500),
  'stats-detail': async (b) => { await click(b, '#stOrgs > li button, #stOrgs > li'); await sleep(2500); await b.ev(`const d=document.querySelector('#stDetail');window.scrollTo(0,d.getBoundingClientRect().top+scrollY-110)`); await sleep(500); },
  history: (b) => menu(b, 'history'),
  // 담당자 칸은 비워서 “예)” 자리표시만 보이게 — 저장 단추는 누르지 않는다
  settings: async (b) => { await menu(b, 'settings', 1800); await b.ev(`document.querySelectorAll('#authorForm input').forEach(i=>{i.value=''})`); },
  // 내 AI 키 묶음만 — 위의 우리 기관·담당자 묶음은 접어 두고 찍는다. 키 칸은 비운 채로(실제 키를 찍지 않는다)
  aikey: async (b) => { await menu(b, 'settings', 1200); await b.ev(`document.querySelector('#homeForm').hidden=true;document.querySelector('#authorForm').hidden=true;document.querySelector('#aiKey').value=''`); },
};

/** 표시 자리 — 그림 크기에 대한 %로 [x, y, w, h]. 못 찾으면 null */
const measure = (b, m, h) => b.ev(`
  const pick=(q)=>{const all=[...document.querySelectorAll(q.sel)].filter(e=>e.getClientRects().length);return all[q.nth??0]};
  const m=${JSON.stringify(m)};
  let q=m, el=pick(m);
  if(!el&&m.fallback){q=m.fallback;el=pick(q)}
  if(!el)return null;
  let r=el.getBoundingClientRect(); let x=r.left,y=r.top,w=r.width,hh=r.height;
  if(q.rect){x+=q.rect[0];y+=q.rect[1];w=q.rect[2];hh=q.rect[3]}
  const pad=3; x-=pad;y-=pad;w+=pad*2;hh+=pad*2;
  if(x<2){w-=2-x;x=2} if(y<2){hh-=2-y;y=2}
  w=Math.min(w,${W}-2-x); hh=Math.min(hh,${h}-2-y);
  if(w<=0||hh<=0)return null;
  const p=(v,t)=>Math.round(v/t*10000)/100;
  return [p(x,${W}),p(y,${h}),p(w,${W}),p(hh,${h})];`);

const shots = SCREENS.flatMap((s) => s.sections.filter((x) => x.shot).map((x) => ({ screen: s.id, ...x.shot })));
const marks = fs.existsSync(MARKS) ? JSON.parse(fs.readFileSync(MARKS, 'utf8')) : {};
fs.mkdirSync(IMG, { recursive: true });

const b = await launch();
let bad = 0;
try {
  await b.goto(`${URL0}/`);
  for (const s of shots) {
    await b.size(s.height);
    // 앞 그림에서 이어지는 화면(상위법 확인·초안 검사·지자체 상세)이 있어 순서대로 준비는 늘 하고, 찍기만 고른다
    const ready = await SETUP[s.id](b);
    if (ONLY.length && !ONLY.includes(s.id) && !ONLY.includes(s.screen)) continue;
    if (ready === false) { console.log(`- ${s.id}: 열 작업이 없어 건너뜀 (전 그림 그대로)`); bad++; continue; }
    // 앞 그림에서 열어 둔 탭은 닫아 지금 화면 탭만 남긴다(닫아도 입력은 남는다)
    await b.ev(`document.querySelectorAll('#mdi .mdi-tab:not(.on) .mdi-x').forEach(x=>x.click())`);
    await b.ev(`document.activeElement?.blur?.(); if(!${JSON.stringify(s.id)}.startsWith('stats-detail')) window.scrollTo(0,0)`);
    await sleep(300);
    const got = [];
    for (const m of s.marks) got.push(await measure(b, m, s.height));
    const miss = got.map((g, i) => (g ? null : i + 1)).filter(Boolean);
    if (miss.length) { console.log(`! ${s.id}: 번호 ${miss.join(', ')} 자리를 찾지 못함`); bad++; }
    await b.shot(path.join(IMG, `${s.id}.png`));
    marks[s.id] = { w: W, h: s.height, marks: got };
    console.log(`+ ${s.id} (${W}×${s.height}, 번호 ${got.filter(Boolean).length}/${s.marks.length})`);
  }
} finally {
  await b.close();
}
fs.writeFileSync(MARKS, JSON.stringify(marks, null, 1).replace(/\[\s+([\d.,\s-]+?)\s+\]/g, (_, a) => `[${a.replace(/\s+/g, ' ')}]`) + '\n');
console.log(bad ? `끝 — 확인할 것 ${bad}건` : '끝');
process.exitCode = bad ? 1 : 0;
