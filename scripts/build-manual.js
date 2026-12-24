#!/usr/bin/env node
// 화면별 도움말(사용자 매뉴얼) 만들기 — e호조식: 화면마다 한 쪽(화면위치·선행업무·작업시기·후속업무·작업내용 표 + 번호 붙인 화면 그림 + 설명 + Check Point).
//   node scripts/build-manual.js          → public/manual/ 의 쪽들과 모아 보기(all.html), PDF(manual.pdf)를 다시 만든다
//   node scripts/build-manual.js --no-pdf → PDF는 건드리지 않는다
//
// · 글과 번호 자리: scripts/manual/content.js, scripts/manual/marks.json(그림 찍을 때 잰 자리)
// · 그림: public/manual/img/*.png — 화면이 바뀌면 `node scripts/manual-shots.js`로 다시 찍는다
// · PDF: 이 PC의 Edge(없으면 Chrome)에 all.html 을 넘겨 인쇄한다(--print-to-pdf). 못 찾으면 PDF는 그대로 두고 알린다.
// · 새 패키지는 쓰지 않는다. 같은 내용이면 몇 번을 돌려도 같은 html 이 나온다(test/manual.test.js 가 확인).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EDITION, SCREENS, TITLE } from './manual/content.js';
import { findEdge } from './manual/edge.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = path.join(ROOT, 'public', 'manual');
const MARKS = path.join(ROOT, 'scripts', 'manual', 'marks.json');
export const PDF_NAME = 'manual.pdf';
const PDF_SAVE_AS = '법제비서_사용자매뉴얼.pdf';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** 글 — 굵게(<b>)와 다른 매뉴얼 쪽으로 가는 링크(<a href="화면id.html">)만 살리고 나머지는 글자 그대로. link: 화면 id → 주소 */
const richText = (s, link = (id) => `${id}.html`) => esc(s).replace(/&lt;(\/?)b&gt;/g, '<$1b>')
  .replace(/&lt;a href=&quot;([a-z-]+)\.html&quot;&gt;(.*?)&lt;\/a&gt;/g, (_, id, text) => `<a href="${link(id)}">${text}</a>`);
const no = (s) => SCREENS.indexOf(s) + 1;

function figure(s, sec, marks) {
  const sh = sec.shot, m = marks[sh.id];
  if (!m) return '';
  const boxes = m.marks.map((r, i) => {
    if (!r) return '';
    const [x, y, w, h] = r;
    // 번호는 테의 왼쪽 위 모서리에 걸친다. 그림 가장자리에 붙은 테는 안쪽으로 들인다
    const cls = `${x < 1.2 ? ' in-x' : ''}${y < 2 ? ' in-y' : ''}`;
    return `<span class="bx${cls}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"><i>${i + 1}</i></span>`;
  }).join('');
  return `<figure class="shot"><div class="shot-in"><img src="img/${sh.id}.png" width="${m.w}" height="${m.h}" alt="${esc(s.name)} 화면 — ${esc(sec.title)}">${boxes}</div><figcaption>${esc(s.name)} 화면. 빨간 번호는 아래 설명의 번호와 같다.</figcaption></figure>`;
}

function article(s, marks, link) {
  const rich = (t) => richText(t, link);
  const info = [['화면위치', esc(s.path)], ['선행업무', esc(s.before)], ['작업시기', esc(s.when)], ['후속업무', esc(s.after)],
    ['작업내용', `<ol>${s.tasks.map((t) => `<li>${rich(t)}</li>`).join('')}</ol>`]];
  const secs = s.sections.map((sec, i) => `
  <section class="m-how" id="${s.id}-s${i + 1}">
    <h2><span aria-hidden="true">●</span> ${esc(sec.title)}</h2>
    ${sec.shot ? figure(s, sec, marks) : ''}
    <div class="m-cols">
      <ol class="steps${sec.shot ? ' red' : ''}">${sec.steps.map((t) => `<li>${rich(t)}</li>`).join('')}</ol>
      ${sec.check?.length ? `<aside class="cp"><h3>Check Point!</h3><ul>${sec.check.map((t) => `<li>${rich(t)}</li>`).join('')}</ul></aside>` : ''}
    </div>
  </section>`).join('');
  return `<article class="m-screen" id="${s.id}">
  <h1 class="m-band"><span class="g">${esc(s.group)}</span><span class="t">${no(s)}. ${esc(s.name)}</span></h1>
  <table class="m-info"><tbody>${info.map(([k, v]) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>${secs}
</article>`;
}

function page({ title, body, pdf, here }) {
  const dl = pdf
    ? `<a class="btn dl" href="${PDF_NAME}" download="${PDF_SAVE_AS}">전체 매뉴얼 내려받기 (PDF)</a>`
    : (here === 'all' ? '' : '<a class="btn dl" href="all.html">전체 매뉴얼 한 번에 보기</a>');
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="theme-color" content="#16294d">
<link rel="icon" href="data:,">
<link rel="stylesheet" href="manual.css">
</head>
<body>
<header class="m-bar">
  <a class="m-brand" href="index.html">법제비서 <small>사용자 매뉴얼</small></a>
  <nav class="m-tools" aria-label="매뉴얼 도구">
    ${here === 'index' ? '' : '<a class="btn" href="index.html">목차</a>'}
    <button type="button" class="btn" id="print">인쇄 / PDF로 저장</button>
    ${dl}
  </nav>
</header>
<main class="m-page">
${body}
</main>
<footer class="m-foot">${esc(TITLE)} · ${EDITION} 기준 화면</footer>
<script src="print.js"></script>
</body>
</html>
`;
}

function toc(link) {
  return `<table class="m-toc"><thead><tr><th scope="col">번호</th><th scope="col">업무 구분</th><th scope="col">화면</th><th scope="col">이럴 때 쓴다</th></tr></thead><tbody>${
    SCREENS.map((s) => `<tr><td class="n">${no(s)}</td><td>${esc(s.group)}</td><td><a href="${link(s)}">${esc(s.name)}</a></td><td>${esc(s.when)}</td></tr>`).join('')}</tbody></table>`;
}

/** 만들 html 파일들 — { 파일 이름: 내용 }. pdf: PDF 내려받기 단추를 달지(PDF가 있을 때) */
export function render({ pdf = true } = {}) {
  const marks = JSON.parse(fs.readFileSync(MARKS, 'utf8'));
  const files = {};
  SCREENS.forEach((s, i) => {
    const prev = SCREENS[i - 1], next = SCREENS[i + 1];
    const nav = `<nav class="m-nav" aria-label="앞뒤 화면">${prev ? `<a href="${prev.id}.html">‹ ${no(prev)}. ${esc(prev.name)}</a>` : '<span></span>'}<a href="index.html">목차</a>${next ? `<a href="${next.id}.html">${no(next)}. ${esc(next.name)} ›</a>` : '<span></span>'}</nav>`;
    files[`${s.id}.html`] = page({ title: `${s.name} — ${TITLE}`, body: `${article(s, marks)}\n${nav}`, pdf });
  });
  const how = `<ul class="m-lead">
    <li>법제비서의 화면마다 제목 줄 오른쪽 끝에 <span class="q" aria-hidden="true">?</span> 단추가 있다. 누르면 그 화면의 매뉴얼이 새 창으로 열린다.</li>
    <li>쪽마다 화면위치, 선행업무, 작업시기, 후속업무, 작업내용을 표로 적고, 번호를 붙인 화면 그림과 설명, Check Point를 달았다.</li>
    <li>‘인쇄 / PDF로 저장’은 지금 보는 쪽을 인쇄한다. 인쇄 창에서 대상을 ‘PDF로 저장’으로 고르면 파일로 남는다.${pdf ? ' ‘전체 매뉴얼 내려받기’는 모든 화면을 묶은 PDF 파일을 내려받는다.' : ''}</li>
  </ul>`;
  files['index.html'] = page({
    title: TITLE, here: 'index', pdf,
    body: `<h1 class="m-title">${esc(TITLE)} <small>목차</small></h1>\n${how}\n${toc((s) => `${s.id}.html`)}\n<p class="m-more"><a href="all.html">모든 화면을 한 쪽에 모아 보기</a></p>`,
  });
  files['all.html'] = page({
    title: `${TITLE} (전체)`, here: 'all', pdf,
    body: `<section class="m-cover"><p class="k">법제비서 — 규정 제·개정 에이전트</p><h1>${esc(TITLE)}</h1><p class="d">${EDITION} 기준 화면</p></section>
<section class="m-contents"><h1 class="m-title">목차</h1>\n${toc((s) => `#${s.id}`)}</section>
${SCREENS.map((s) => article(s, marks, (id) => `#${id}`)).join('\n')}`,
  });
  return files;
}

/** Edge 로 all.html 을 PDF 로 — 되면 true */
function makePdf() {
  const exe = findEdge();
  if (!exe) { console.log('! Edge(또는 Chrome)를 찾지 못해 PDF는 만들지 않았습니다 — EDGE_PATH 로 실행 파일을 알려 주면 됩니다'); return false; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'manual-pdf-'));
  const out = path.join(tmp, PDF_NAME);
  const r = spawnSync(exe, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${path.join(tmp, 'profile')}`, '--no-pdf-header-footer', `--print-to-pdf=${out}`, pathToFileURL(path.join(OUT, 'all.html')).href], { stdio: 'ignore', timeout: 120000 });
  // 윈도우의 Edge 는 창을 띄운 프로그램이 먼저 끝나고 파일은 조금 뒤에 써지기도 한다 — 크기가 더 늘지 않을 때까지(최대 60초) 기다린다
  const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  const sizeOf = () => (fs.existsSync(out) ? fs.statSync(out).size : 0);
  for (let i = 0, last = -1; i < 120; i++) { const n = sizeOf(); if (n > 10000 && n === last) break; last = n; nap(500); }
  const ok = sizeOf() > 10000;
  if (ok) fs.copyFileSync(out, path.join(OUT, PDF_NAME));
  else console.log(`! PDF를 만들지 못했습니다 (끝남 값 ${r.status ?? r.signal ?? r.error?.message})`);
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* 잠긴 파일은 둔다 */ }
  return ok;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const wantPdf = !process.argv.includes('--no-pdf');
  fs.mkdirSync(OUT, { recursive: true });
  const write = (pdf) => { for (const [name, html] of Object.entries(render({ pdf }))) fs.writeFileSync(path.join(OUT, name), html); };
  const had = fs.existsSync(path.join(OUT, PDF_NAME));
  write(had || wantPdf); // PDF 에 찍히는 것은 all.html — 먼저 쓴다
  let pdf = had;
  if (wantPdf) { pdf = makePdf() || had; if (!pdf) write(false); }
  const missing = SCREENS.flatMap((s) => s.sections.filter((x) => x.shot).map((x) => x.shot.id)).filter((id) => !fs.existsSync(path.join(OUT, 'img', `${id}.png`)));
  if (missing.length) console.log(`! 그림이 없습니다: ${missing.join(', ')} — node scripts/manual-shots.js`);
  console.log(`매뉴얼 ${SCREENS.length}개 화면 → ${path.relative(ROOT, OUT)} (${pdf ? `PDF ${Math.round(fs.statSync(path.join(OUT, PDF_NAME)).size / 1024)}KB` : 'PDF 없음'})`);
}
