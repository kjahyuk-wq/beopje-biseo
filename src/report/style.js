/**
 * 보고서 공통 모양 — 모든 보고서가 함께 쓴다. 웹 화면(public/ehojo.css)과 같은 e호조식: 흰 바탕, 옅은 청회색 선, 남색 제목, 각진 틀.
 * “확인할 것”은 어디서든 같은 주황 표시(.check)와 이유 상자(.callout)로 — 담당자 눈에 먼저 띄게.
 */
export const h = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** 주황 “확인할 것” 표시 (text를 바꿔 “조 번호 확인” 등) */
export const checkBadge = (text = '확인할 것') => `<span class="check"><i aria-hidden="true">!</i>${h(text)}</span>`;
/** 확인할 이유 상자 */
export const callout = (lines, title = '확인할 것') => (lines.length
  ? `<div class="callout"><b><i aria-hidden="true">!</i>${h(title)}</b>${lines.length === 1 ? `<p>${h(lines[0])}</p>` : `<ul>${lines.map((l) => `<li${/^※/.test(l) ? ' class="kome"' : ''}>${h(l)}</li>`).join('')}</ul>`}</div>`
  : '');
/** 숫자 칸: [{ label, value, tone: 'red'|'orange'|'blue'|'green'|'' , unit }] */
export const tiles = (list) => `<div class="tiles">${list.map((t) => `<div class="tile ${t.tone ?? ''}"><span>${h(t.label)}</span><b>${h(t.value)}<small>${h(t.unit ?? '')}</small></b></div>`).join('')}</div>`;

/**
 * e호조식 색 — 모든 보고서가 함께 쓴다 (2026. 11. 27. 건강검진·자가진단에 먼저 쓴 확정 시안을 나머지 보고서로 넓힘).
 * 원칙(public/ehojo.css 와 같게): 흰 바탕 + 옅은 청회색 선 + 남색 제목(작은 파란 네모), 틀은 각지게, 누르는 것만 3px,
 * 그림자·색 번짐·둥근 카드 없음, 맑은 고딕, 밝은 화면만. 색은 뜻이 있을 때만 — 빨강=고칠 것, 주황=사람이 판단, 파랑=누르는 것·참고.
 * 개정·제정·의견조회·위임 보고서의 옛 이름(--high·--mid·--medium·--low·--none)은 같은 색을 가리키는 별칭으로 남긴다.
 */
const EHOJO = `color-scheme:light;--navy:#16294d;--head:#f2f5f9;--fg-head:#33435e;--line-weak:#e6eaf0;--hover:#f0f5fc;--stripe:#f7f9fc;--field:#bcc6d4;
--bg:#fff;--panel:#fff;--fg:#1d2633;--sub:#5f6b7c;--line:#cfd6e1;--soft:#f2f5f9;--accent:#2f5aa8;--accent-btn:#2f5aa8;--accent-fg:#fff;--accent-soft:#e3ecfa;
--red:#b93227;--red-bg:#fcf0ee;--orange:#9a4e00;--orange-bg:#fdf5e9;--orange-line:#ecd3ac;--blue:#2f5aa8;--blue-bg:#e3ecfa;--ok:#1f7a45;--ok-bg:#e9f4ee;--mark:#ffe38f;--shadow:none`;
const ALIAS = `--high:var(--red);--high-bg:var(--red-bg);--mid:var(--orange);--mid-bg:var(--orange-bg);--medium:var(--orange);--medium-bg:var(--orange-bg);--low:var(--blue);--low-bg:var(--blue-bg);--none:var(--sub);--none-bg:var(--soft)`;
export const REPORT_TOKENS = `:root{${EHOJO};${ALIAS}}`;
const FONT = `"Malgun Gothic","맑은 고딕","Apple SD Gothic Neo","Noto Sans KR",Dotum,"돋움",sans-serif`;

/**
 * 한 줄 안내 + ⓘ 단추 — 긴 설명은 단추를 눌러야 메모로 나온다(인쇄·스크립트 없음에서는 메모가 그대로 펼쳐진다).
 * list: [id, 한 줄(HTML), 단추 이름, 전체 설명(HTML)]. 스크립트가 돌면 <html class="ck">(JS_ON)를 달고 HINT_JS 가 단추를 움직인다.
 */
export const hints = (list) => `<div class="hints">${list.map(([id, line, label]) => `<span class="hint"><span>${line}</span><button type="button" class="hint-btn" aria-expanded="false" aria-controls="memo-${id}" aria-label="${h(label)}" title="${h(label)}">i</button></span>`).join('')}</div>${list.map(([id, , label, full]) => `<div class="memo" id="memo-${id}" role="note" aria-label="${h(label)}" hidden>${full}</div>`).join('')}`;
export const JS_ON = `<script>document.documentElement.classList.add('ck')</script>`;
export const HINT_JS = `
(() => {
  // 한 줄 안내의 ⓘ 단추 — 누르면 메모가 펴지고, 다시 누르거나 Esc·바깥을 누르면 닫힌다 (한 번에 하나만)
  const btns = [...document.querySelectorAll('.hint-btn')];
  if (!btns.length) return;
  const memo = (b) => document.getElementById(b.getAttribute('aria-controls'));
  const isOpen = (b) => b.getAttribute('aria-expanded') === 'true';
  const set = (b, on) => { b.setAttribute('aria-expanded', String(on)); const m = memo(b); if (m) m.hidden = !on; };
  const closeAll = (except) => { for (const b of btns) if (b !== except && isOpen(b)) set(b, false); };
  for (const b of btns) b.addEventListener('click', () => { const on = !isOpen(b); closeAll(b); set(b, on); });
  document.addEventListener('click', (e) => { if (!e.target.closest?.('.memo, .hint-btn')) closeAll(); });
  document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; const b = btns.find(isOpen); if (!b) return; e.preventDefault(); e.stopImmediatePropagation(); closeAll(); b.focus(); });
})();`;

/**
 * 모든 보고서가 함께 쓰는 e호조 바탕 — 글꼴·제목(파란 네모)·구역 머리 띠(h2)·요약 띠·표·표시·단추·접힌 칸·ⓘ 메모·인쇄.
 * 틀(page)로 만드는 보고서는 PAGE_CSS 끝에서, 제 모양을 따로 가진 보고서(개정·제정·의견조회·위임)는 REPORT_UNIFY 로 받는다.
 * 건강검진·자가진단은 이 위에 목록·오른쪽 상세 패널 모양(checkup-style.js)을 더 얹는다.
 */
const EHOJO_BASE = `
html{-webkit-text-size-adjust:100%}
body{margin:0;background:#fff;color:var(--fg);font:14px/1.6 ${FONT};word-break:keep-all;overflow-wrap:anywhere;-webkit-font-smoothing:auto}
*{scrollbar-width:thin;scrollbar-color:#c5cddb transparent}
::selection{background:#cfdcf3}
main{max-width:1180px;margin:0 auto;padding:14px 18px 64px}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
code{font:12.5px Consolas,"D2Coding",ui-monospace,monospace;background:var(--soft);border:1px solid var(--line-weak);padding:0 4px;border-radius:2px}
.eyebrow{color:var(--sub);font-size:12.5px;font-weight:400;margin:0 0 2px}
h1,main>h1:first-child,.top h1{display:flex;align-items:center;gap:8px;font-size:19px;line-height:1.2;letter-spacing:0;color:var(--navy);margin:0 0 10px;padding:0 0 8px;border-bottom:1px solid var(--line)}
h1::before{content:"";flex:none;width:9px;height:9px;border-radius:2px;background:var(--accent)}
.lead{font-size:13.5px;color:var(--fg-head);margin:0 0 4px}
.sub{color:var(--sub);font-size:12.5px}
h3,h4{font-size:13.5px;color:var(--navy);margin:14px 0 6px}
/* 구역 머리 — 옅은 띠 + 파란 막대 */
main>h2{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;margin:14px 0 8px;padding:5px 10px;background:var(--head);border:1px solid var(--line);font-size:14px;line-height:1.5;letter-spacing:0;color:var(--navy)}
main>h2::before{content:"";flex:none;width:3px;height:12px;border-radius:1px;background:var(--accent)}
main>h2 .sub{font-weight:400}
main>h2+.section-lead,main>h2+.hints{margin:-8px 0 8px;padding:6px 10px;border:1px solid var(--line);border-top:0;background:var(--stripe)}
main>h2+.hints+.memo{margin:-8px 0 8px}
main>h2+.hints+.memo[hidden]+.card,main>h2+.section-lead+.card{margin-top:0}
.section-lead{color:var(--sub);font-size:12.5px;max-width:none;margin:6px 0}

/* 살펴본 양·요약 — 숫자 띠 */
.counts{display:flex;flex-wrap:wrap;margin:8px 0 0;border:1px solid var(--line);background:var(--stripe)}
.counts>div{flex:1 1 auto;display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:5px 12px;border-right:1px solid var(--line-weak);font-size:12.5px;color:var(--fg-head)}
.counts>div:last-child{border-right:0}
.counts b{font-size:12px;font-weight:400;color:var(--sub);white-space:nowrap}
.counts .n{margin-right:2px;font-size:16px;font-weight:700;color:var(--navy);font-variant-numeric:tabular-nums}
.tiles{display:flex;flex-wrap:wrap;gap:0;margin:10px 0 0;border:1px solid var(--line);background:#fff}
.tile,.tile.orange{flex:1 1 auto;flex-direction:row;align-items:baseline;justify-content:space-between;gap:12px;padding:6px 12px;background:#fff;border:0;border-right:1px solid var(--line-weak);border-radius:0;box-shadow:none}
.tile:last-child{border-right:0}
.tile span{font-size:12.5px;font-weight:400;color:var(--fg-head)}
.tile b{font-size:17px;line-height:1.3;letter-spacing:0;white-space:nowrap;font-variant-numeric:tabular-nums}
.tile b small{font-size:12px;font-weight:400;margin-left:2px;color:var(--sub)}
.stats{display:flex;flex-wrap:wrap;gap:0;margin:8px 0 0;border:1px solid var(--line);background:#fff;font-size:12.5px;color:var(--fg-head)}
.stats>span{flex:1 1 auto;padding:6px 12px;border-right:1px solid var(--line-weak);white-space:nowrap}
.stats>span:last-child{border-right:0}
.stats b{margin-right:3px;font-size:17px;line-height:1.3;color:var(--navy);font-variant-numeric:tabular-nums}

/* 한 줄 안내 + ⓘ 단추, 누르면 메모 */
.hints{display:flex;flex-wrap:wrap;align-items:center;gap:2px 18px;margin:6px 0 0;font-size:12.5px;color:var(--fg-head)}
.hint{display:inline-flex;align-items:center;gap:5px}
.c-red{color:var(--red)}.c-orange{color:var(--orange)}
.hint-btn{position:relative;flex:none;appearance:none;width:18px;height:18px;padding:0;border:1px solid var(--field);border-radius:3px;background:#fff;color:var(--accent);font:italic 700 12px/1 Georgia,"Times New Roman",serif;cursor:pointer}
.hint-btn::after{content:"";position:absolute;inset:-7px}
.hint-btn:hover{border-color:var(--accent);background:var(--hover)}
.hint-btn[aria-expanded=true]{background:var(--accent);border-color:var(--accent);color:#fff}
.memo{margin:6px 0 0;padding:8px 12px;border:1px solid #e6d8a6;border-left:3px solid #d2b24a;background:#fffcee;color:var(--fg);font-size:12.5px;line-height:1.7}
.memo>*{margin:0;color:inherit;font-size:inherit}
html:not(.ck) .memo[hidden]{display:block!important}
html:not(.ck) .hint-btn{display:none}

/* 표시 */
.tag,.badge{display:inline-flex;align-items:center;border-radius:2px;font-size:12px;font-weight:700;padding:0 7px;background:var(--soft);color:var(--sub);white-space:nowrap}
.check{gap:4px;border-radius:2px;font-size:12px;padding:0 7px 0 3px;vertical-align:0}
.check i,.callout b i{width:14px;height:14px;border-radius:2px;font-size:10.5px}
.callout{margin:8px 0 0;padding:8px 10px;border-radius:0;font-size:13px}
.callout b{font-size:12.5px;margin-bottom:2px}
.quote{margin:6px 0 0;padding:6px 10px;border-radius:0;background:var(--stripe);border-left:3px solid #a9bbdb;color:var(--fg);font-size:13px;line-height:1.7}
.ok-line,.ok{color:var(--ok);font-weight:700;font-size:13px}

/* 묶음 한 칸 — 각진 흰 칸, 이어 붙는다 */
.card{margin:-1px 0 0;padding:10px 12px;border:1px solid var(--line);border-radius:0;box-shadow:none;background:#fff}
.card.needs{border-color:var(--line);border-left:3px solid var(--orange)}
.card.must{border-left:3px solid var(--red)}
.card header{gap:2px 8px}
.card header .name{font-size:14px;color:var(--navy)}
.card header .dept{font-size:12.5px}
.plain{margin:6px 0 0}
.files{gap:6px;margin:10px 0 0}
.btn{min-height:28px;gap:6px;padding:0 12px;border:1px solid var(--field);border-radius:3px;background:#fff;color:var(--fg);font-size:13px}
.btn:hover{border-color:var(--accent);background:var(--hover);color:var(--navy);text-decoration:none}
.btn.primary{background:var(--accent-btn);border-color:var(--accent-btn);color:#fff;font-weight:700}
.btn.primary:hover{background:#274c8f;border-color:#274c8f;color:#fff}
.btn i{border-radius:2px;font-size:11px;padding:0 4px}

/* 구역 머리 바로 아래 칸은 띠에 붙인다 */
main>h2+:is(.card,.scroll,.table-wrap,.notice,.boxed,.steps,.issues,details.fold){margin-top:-9px}
/* 글로 읽는 칸(개정문·조례안·예고문) — 조금 넉넉하게 */
.card.doc{padding:14px 18px;font-size:14px;line-height:1.8}
.card.doc p{margin:3px 0}
.card.note{border-left:3px solid var(--accent)}
.card.note>b{display:block;color:var(--navy);font-size:12.5px}
.card.note>p{margin:2px 0 8px}.card.note>p:last-child{margin-bottom:0}
.boxed{margin:0;border:1px solid var(--line);background:#fff}
/* 표 — 옅은 머리 줄, 가는 선 */
.table-wrap{margin:8px 0;border:0;border-radius:0;box-shadow:none;background:none;overflow:auto}
.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:13px;background:#fff}
th,td{border:1px solid var(--line);padding:5px 8px;text-align:left;vertical-align:top}
th{background:var(--head);color:var(--fg-head);font-size:12.5px;font-weight:700;text-align:center;white-space:nowrap}
tr.needs td:first-child{border-left:3px solid var(--orange)}
tr.note td{border-top:0;padding-top:0}

/* 접힌 칸 */
details.fold{margin:8px 0 0}
details.fold>summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:8px;padding:5px 10px;border:1px solid var(--line);border-radius:0;background:var(--stripe);font-size:13px;font-weight:700;color:var(--navy)}
details.fold>summary::-webkit-details-marker{display:none}
details.fold>summary:hover{background:var(--hover)}
details.fold>summary::after{content:'';flex:none;margin-left:auto;width:7px;height:7px;border-right:1.5px solid var(--sub);border-bottom:1.5px solid var(--sub);transform:rotate(45deg);transition:transform .15s}
details.fold[open]>summary::after{transform:rotate(-135deg)}
details.fold>summary .sub{font-weight:400}
details.fold>ul,details.fold>p{margin:0;padding:8px 10px 8px 28px;border:1px solid var(--line);border-top:0}
details.fold>p{padding-left:10px}
.totop{border-radius:3px;min-height:30px;padding:0 12px;font-size:12.5px;font-weight:400;border-color:var(--field);box-shadow:none}
footer{margin-top:20px;padding-top:8px;border-top:1px solid var(--line-weak);color:var(--sub);font-size:12.5px}
a:focus-visible,button:focus-visible,select:focus-visible,summary:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
@media (max-width:640px){main{padding:10px 10px 56px}h1,main>h1:first-child,.top h1{font-size:17px}}
@page{margin:15mm}
@media print{
body{background:#fff}a{color:inherit}
main{max-width:none;width:auto!important;padding:0!important}
.hints,.totop{display:none!important}
.memo[hidden]{display:block!important}
.memo{margin:6px 0 0;padding:0;border:0;background:none}
.scroll,.table-wrap{overflow:visible}
.card,.op-card,.item,.art,.tile,.callout,.fix-how,tr{break-inside:avoid}
h2,h3,h4,details.fold>summary{break-after:avoid}
details.fold>summary::after{display:none}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}`;
/** 개정·제정·의견조회·위임 보고서가 제 모양 맨 끝에 넣는 공통 바탕 */
export const REPORT_UNIFY = EHOJO_BASE;



/** 틀(page)로 만드는 보고서의 뼈대 — 놓임새만. 색·글꼴·크기는 뒤에 붙는 EHOJO_BASE 가 정한다 */
export const PAGE_CSS = `
${REPORT_TOKENS}
*{box-sizing:border-box}[hidden]{display:none!important}
ul+p,ol+p{margin-top:12px}
h3.grp{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.fix-how{margin:4px 0 16px;padding:12px 16px;background:var(--blue-bg);color:var(--fg);line-height:1.6}.fix-how b{display:block;color:var(--blue);margin-bottom:2px}
.tile{display:flex}
.tile.red b{color:var(--red)}.tile.orange b{color:var(--orange)}.tile.blue b{color:var(--blue)}.tile.green b{color:var(--ok)}

/* 종류로 건너뛰기 칩은 문서 흐름에 두고, 위에 붙는 막대는 “확인할 것만”·부서·모두 접기 한 줄만 — 칩까지 붙이면 화면 위 100px를 늘 가렸다 */
.jump{margin:22px 0 0}
.toolbar{position:sticky;top:0;z-index:5;margin:8px -20px 0;padding:8px 20px;display:flex;gap:6px 8px;align-items:center;flex-wrap:wrap}
/* 칩은 줄을 바꿔 모두 보이게 — 옆으로 넘기는 막대는 마우스로 움직일 수 없어 칩이 가려졌다 */
.chips{display:flex;flex-wrap:wrap;gap:6px 8px;flex-basis:100%;min-width:0;padding:2px}
.chip{display:inline-flex;align-items:center;gap:6px;min-height:32px;border-radius:999px;padding:3px 11px;font-size:13.5px;font-weight:600;background:var(--panel);border:1px solid var(--line);color:var(--fg);white-space:nowrap;cursor:pointer}
.chip:hover{border-color:var(--accent);text-decoration:none}
.chip em{font-style:normal;font-size:12.5px;border-radius:999px;padding:0 7px;background:var(--soft);color:var(--sub)}
.chip.red em{background:var(--red-bg);color:var(--red)}.chip.orange em{background:var(--orange-bg);color:var(--orange)}.chip.blue em{background:var(--blue-bg);color:var(--blue)}
.chip.toggle{flex:none;gap:7px;color:var(--orange);border-color:var(--orange-line)}
.chip.toggle input{margin:0;width:16px;height:16px;accent-color:var(--orange)}
.chip.toggle:has(input:checked){background:var(--orange-bg)}
.toolbar select{flex:none;max-width:40vw;font:inherit;font-size:13.5px;min-height:32px;padding:3px 10px;border-radius:999px;border:1px solid var(--line);background:var(--panel);color:var(--fg)}
.toolbar .count{font-size:13px;color:var(--sub);white-space:nowrap}
@media (max-width:640px){.toolbar select{flex:1;max-width:none;min-width:0}}
.totop{position:fixed;right:18px;bottom:18px;z-index:6;appearance:none;border:1px solid var(--line);background:var(--panel);color:var(--fg);font:inherit;cursor:pointer}
.totop:hover{border-color:var(--accent)}
.empty-note{margin:16px 0;color:var(--sub)}

/* 카드 */
.refs-more{display:inline}.refs-more>summary{display:inline;cursor:pointer;color:var(--accent)}
.print-only{display:none}
.filter-note{margin:0 0 12px;font-weight:700}
.card header{display:flex;flex-wrap:wrap;align-items:baseline}
.card header .name{font-weight:700}
.card header .hd{min-width:0}.card header .hd .no{margin-right:8px;vertical-align:1px}
.card header .no{display:inline-flex;align-items:center;justify-content:center;min-width:26px;height:26px;padding:0 7px;border-radius:13px;background:var(--line);color:var(--sub);font-weight:700;font-size:13px;font-variant-numeric:tabular-nums}
.card header .dept{margin-left:auto;color:var(--sub)}
.state{margin:8px 0 4px;font-weight:600}
.files{display:flex;flex-wrap:wrap}
.btn{display:inline-flex;align-items:center}
.btn i{font-style:normal;font-weight:700;background:var(--accent-btn);color:var(--accent-fg)}
.btn.primary i{background:var(--accent-fg);color:var(--accent-btn)}
.plain{padding-left:18px}.plain li{margin:2px 0}

/* 표시 */
.tag.red{background:var(--red-bg);color:var(--red)}.tag.orange{background:var(--orange-bg);color:var(--orange)}.tag.blue{background:var(--blue-bg);color:var(--blue)}.tag.green{background:var(--ok-bg);color:var(--ok)}
.check{display:inline-flex;align-items:center;font-weight:700;background:var(--orange-bg);color:var(--orange);border:1px solid var(--orange-line);white-space:nowrap}
.check i,.callout b i{font-style:normal;display:inline-grid;place-items:center;background:var(--orange);color:var(--panel);font-weight:800}
.callout{background:var(--orange-bg);border:1px solid var(--orange-line);color:var(--fg)}
.callout b{display:flex;align-items:center;gap:7px;color:var(--orange)}
.callout p{margin:0}.callout ul{margin:0;padding-left:20px}.callout li{margin:2px 0}.callout li.kome{list-style:none;margin-left:-14px}

/* 표 */
tr.needs td{background:var(--orange-bg)}
td.num{color:var(--sub);text-align:center;width:3em}

.fold-title{flex:1;min-width:0;line-height:1.5}.fold-title .sub{display:block;font-weight:400;font-size:14px;margin-top:2px}
details.fold>summary>.tag,details.fold>summary::after{flex:none}
details.sec>summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:12px;border-bottom:1px solid var(--line);padding-bottom:6px}
details.sec>summary::-webkit-details-marker{display:none}
details.sec>summary h2{flex:1;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
details.sec>summary::after{content:'';flex:none;margin:44px 6px 0 0;width:10px;height:10px;border-right:2px solid var(--sub);border-bottom:2px solid var(--sub);transform:rotate(45deg);transition:transform .15s}
details.sec[open]>summary::after{transform:rotate(-135deg)}
details.sec:not([open])>summary{opacity:.85}
.chip.fold-all{font:inherit;font-size:13.5px;font-weight:600}
${EHOJO_BASE}
@media print{.print-only:not([hidden]){display:block}.toolbar,.jump,.totop,details.sec>summary::after{display:none}h3.grp{break-after:avoid}}
`;

/** 긴 보고서에서 한참 내려갔을 때 “맨 위로” — 600px 넘게 내려가면 보인다 */
const TOTOP = `<button type="button" class="totop" id="totop" hidden>↑ 맨 위로</button>`;
/** 인쇄할 때 접힌 칸을 모두 펼친다(끝나면 원래대로) — 결재 첨부로 인쇄하면 내용이 빠지지 않게(24차 D11). 틀(page)에는 script 로 넘긴다 */
export const PRINT_OPEN_JS = `(() => { let c = []; addEventListener('beforeprint', () => { c = [...document.querySelectorAll('details:not([open])')]; c.forEach((d) => { d.open = true; }); }); addEventListener('afterprint', () => { c.forEach((d) => { d.open = false; }); c = []; }); })();`;
export const PRINT_OPEN = `<script>${PRINT_OPEN_JS}</script>`;
const TOTOP_JS = `(() => { const b = document.getElementById('totop'); const on = () => { b.hidden = scrollY < 600; }; addEventListener('scroll', on, { passive: true }); on(); b.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' })); })();`;

/** 문서 틀 */
export const page = (title, body, script = '') => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${h(title)}</title>
<style>${PAGE_CSS}</style></head><body><main>${body}</main>${TOTOP}<script>${TOTOP_JS}${script}</script></body></html>`;
