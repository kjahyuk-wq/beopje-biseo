/**
 * 건강검진 결과 — 표와 오른쪽 상세 패널 (2026. 11. 26.~27. 사용자 확정 시안 A안을 건강검진 보고서에도 씀)
 *
 * 자가진단 보고서(checkup-style.js)와 같은 틀: “목록 | 손잡이 | 오른쪽 상세 패널”.
 *  · 넓은 화면(900px 이상)에서 스크립트가 돌면: 조례 안의 항목(<article class="it">)을 표의 한 줄로 줄여 보인다
 *    (조·위치 | 무엇이 문제 | 판정 | 종류). 줄을 누르면 오른쪽 패널에 그 항목 전부(근거, 이렇게 하세요, 자세히, 원문 보기)를 펼친다.
 *  · 가운데 손잡이 ◀ 로 목록을 반으로 접으면 패널이 넓어지고, ▶ 로 다시 편다.
 *  · 좁은 화면, 인쇄, 스크립트 없음: 지금까지처럼 항목 카드가 그대로 한 단으로 이어진다 — 빠지는 내용이 없다.
 * 패널은 항목을 복제해 보여 줄 뿐이라 판정, 문구, 의견 표시는 건드리지 않는다. 거르기(찾기·부서·새로 생긴 것)는
 * 항목의 hidden 을 그대로 쓰므로 줄에도 똑같이 먹는다.
 * checkup-items-view.js 처럼 아무것도 import 하지 않는다(결과 사이트가 같이 쓸 수 있게).
 */

export const ITEMS_PANEL_CSS = `
@media screen and (min-width:900px){
/* 표처럼 — 항목 한 개가 한 줄. 조례마다 맨 위에 머리 줄 */
html.ckt .ord .it{grid-template-columns:var(--it-cols);gap:0;align-items:center;margin-left:0;padding:0;min-height:30px;cursor:pointer;scroll-margin:44px 0 8px}
html.ckt .ord{--it-cols:150px minmax(0,1fr) 116px 170px}
html.ckt .ord>summary+.it-head,html.ckt .ord>.o-ntc+.it-head{border-top:0}
html.ckt .it-head{display:grid;grid-template-columns:var(--it-cols);background:#f2f5f9;border-bottom:1px solid var(--k-line);font-size:13px;font-weight:700;color:#33435e;text-align:center}
html.ckt .it-head span{padding:3px 8px;border-right:1px solid var(--k-weak);white-space:nowrap;overflow:hidden}
html.ckt .it-head span:last-child{border-right:0}
html.ckt .ord .it:hover{background:#f0f5fc}
html.ckt .ord .it.sel{background:var(--k-blue-bg);box-shadow:inset 3px 0 0 var(--k-blue)}
html.ckt .ord .it.hit{outline:0;box-shadow:inset 3px 0 0 var(--k-blue)}
html.ckt .ord .it>.it-where{grid-row:1;grid-column:1;padding:4px 10px 4px 34px;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
html.ckt .ord .it>.it-where small{display:none}
html.ckt .ord .it>.it-main{display:contents}
html.ckt .ord .it>.it-main>*{display:none}
html.ckt .ord .it .it-prob{display:block;grid-row:1;grid-column:2;padding:4px 10px;font-size:14px;font-weight:400;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
html.ckt .ord .it .it-tags{display:contents}
html.ckt .ord .it .it-tags>*{display:none}
html.ckt .ord .it .it-tags>.gr{display:inline-flex;grid-row:1;grid-column:3;justify-self:center}
html.ckt .ord .it .it-tags>.gr+.kt{display:block;grid-row:1;grid-column:4;justify-self:start;max-width:calc(100% - 16px);margin:0 8px;overflow:hidden;text-overflow:ellipsis}
html.ckt .ord .it .it-tags>.opn{display:none}

/* 오른쪽 상세 패널 + 손잡이 — 자가진단 보고서(checkup-style.js)와 같은 모양 */
.dp{position:fixed;z-index:8;top:0;right:0;bottom:0;width:42%;display:flex;flex-direction:column;background:#fff;border-left:1px solid var(--k-line)}
.dp[hidden]{display:none}
.dp-head{flex:none;display:flex;align-items:center;gap:6px;min-height:32px;padding:4px 6px 4px 12px;background:#f2f5f9;border-bottom:1px solid var(--k-line);box-shadow:inset 0 2px 0 var(--k-blue);color:var(--k-navy);font-size:14px}
.dp-head h2{display:block;min-width:0;margin:0;padding:0;border:0;background:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px;letter-spacing:0;color:var(--k-navy)}
.dp-head h2::before{content:none}
.dp-head h2:focus-visible{outline:2px solid var(--k-blue);outline-offset:2px}
.dp-pos{flex:none;margin-left:auto;padding:0 4px;color:var(--k-sub);font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap}
.dp-b{flex:none;appearance:none;width:28px;height:28px;padding:0;border:1px solid transparent;border-radius:3px;background:transparent;color:var(--k-sub);font:inherit;font-size:10px;line-height:1;cursor:pointer}
.dp-b:hover{background:#dfe6f1;color:var(--k-navy)}
.dp-b[aria-disabled=true]{opacity:.35;cursor:default;background:transparent}
.dp-x{font-size:16px}
.dp-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:12px 16px 18px}
.dp-ord{margin:0 0 2px;font-size:13px;color:var(--k-sub)}
.dp-ord .o-kind{margin-right:4px}
.dp-where{margin:0 0 8px;font-size:16px;font-weight:700;color:var(--k-navy)}
.dp-where small{margin-left:6px;font-size:13px;font-weight:400;color:var(--k-sub)}
.dp-body .it-prob{font-size:15px}
.dp-body .it-more{display:block}
.dp-body .it-foot:empty{display:none}
.dp-body .it-foot{margin-top:10px;padding-top:8px;border-top:1px solid var(--k-weak);gap:6px}
.dp-body .it-foot a{display:inline-flex;align-items:center;min-height:28px;padding:0 12px;border:1px solid #bcc6d4;border-radius:3px;background:#fff;color:#1d2633;font-size:13px;text-decoration:none}
.dp-body .it-foot a:hover{border-color:var(--k-blue);background:#f0f5fc;color:var(--k-navy)}
.dp-handle{position:fixed;z-index:9;top:50%;right:calc(42% + 4px);width:24px;height:52px;margin-top:-26px;padding:0;appearance:none;border:1px solid var(--k-line);border-radius:3px;background:#fff;color:var(--k-sub);font:inherit;font-size:9px;line-height:1;cursor:pointer}
.dp-handle[hidden]{display:none}
.dp-handle:hover{border-color:var(--k-blue);background:var(--k-blue-bg);color:var(--k-blue)}
body.p-open main{width:58%;max-width:none;margin:0;padding-right:36px}
/* 패널이 열리면 종류 칸을 감추고, ◀로 목록을 반으로 접으면 판정 칸도 감춘다(판정은 패널에 그대로 있음) */
body.p-open .ord{--it-cols:120px minmax(0,1fr) 112px}
body.p-open .ord .it .it-tags>.gr+.kt,body.p-open .it-head span:nth-child(4){display:none}
body.p-fold .dp{width:71%}
body.p-fold main{width:29%}
body.p-fold .dp-handle{right:calc(71% + 4px)}
body.p-fold .ord{--it-cols:96px minmax(0,1fr)}
body.p-fold .ord .it .it-tags>.gr,body.p-fold .it-head span:nth-child(3){display:none}
body.p-fold .ord .it>.it-where{padding-left:12px}
body.p-fold .sum3{grid-template-columns:1fr}
body.p-fold .s-kinds{display:none}
}
@media screen and (max-width:899.98px){.it-head{display:none}}
@media print{.dp,.dp-handle,.it-head{display:none!important}}
`;

/* 패널 스크립트 — 글자로 바꿔 넣으므로 바깥 변수를 쓰지 않는다. 틀 안(iframe sandbox)에서도, 따로 열어도 똑같이 돈다 */
function panelScript() {
  // 한 번만 차린다 — 결과 사이트처럼 항목을 나중에 다시 그리는 화면은 그린 뒤 window.ckPanel.refresh() 를 부른다
  if (window.ckPanel) { window.ckPanel.refresh(); return; }
  var wide = window.matchMedia ? window.matchMedia('(min-width:900px)') : { matches: true };
  var root = document.documentElement;
  var rows = function () { return [].slice.call(document.querySelectorAll('.bk .ord .it')); };
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  // 조례마다 머리 줄(조·위치 | 무엇이 문제 | 판정 | 종류), 줄마다 초점·말풍선 — 이미 차린 것은 건너뛴다
  var decorate = function () {
    if (rows().length) root.classList.add('ckt');
    document.querySelectorAll('.bk .ord').forEach(function (o) {
      var first = o.querySelector('.it'); if (!first || o.querySelector('.it-head')) return;
      var hd = el('div', 'it-head'); hd.setAttribute('aria-hidden', 'true');
      ['조·위치', '무엇이 문제', '판정', '종류'].forEach(function (t) { hd.append(el('span', '', t)); });
      o.insertBefore(hd, first);
    });
    rows().forEach(function (it) {
      if (it.hasAttribute('aria-controls')) return;
      it.tabIndex = -1; it.setAttribute('aria-controls', 'dp');
      var p = it.querySelector('.it-prob'); if (p) p.title = p.textContent.trim();
      var w = it.querySelector('.it-where'); if (w) w.title = w.textContent.trim();
    });
  };

  var dp = el('aside', 'dp'); dp.id = 'dp'; dp.hidden = true; dp.setAttribute('role', 'region'); dp.setAttribute('aria-labelledby', 'dp-title');
  dp.innerHTML = '<div class="dp-head"><h2 id="dp-title" tabindex="-1">상세 내용</h2><span class="dp-pos" id="dp-pos" aria-live="polite"></span>'
    + '<button type="button" class="dp-b" id="dp-prev" title="이전 항목 (↑)" aria-label="이전 항목">▲</button>'
    + '<button type="button" class="dp-b" id="dp-next" title="다음 항목 (↓)" aria-label="다음 항목">▼</button>'
    + '<button type="button" class="dp-b dp-x" id="dp-x" title="닫기 (Esc)" aria-label="상세 내용 닫기">×</button></div><div class="dp-body" id="dp-body"></div>';
  var handle = el('button', 'dp-handle', '◀'); handle.type = 'button'; handle.hidden = true;
  document.body.append(handle, dp);
  var $ = function (id) { return document.getElementById(id); };
  var body = $('dp-body');
  var setHandle = function () { var f = document.body.classList.contains('p-fold'); handle.textContent = f ? '▶' : '◀'; handle.title = f ? '목록 펴기' : '목록 반으로 접기'; handle.setAttribute('aria-label', handle.title); handle.setAttribute('aria-pressed', String(f)); };
  setHandle();

  var cur = null;
  // 보이는 줄 — 거르기로 감춘 것, 접힌 칸·종류·조례 안의 것은 뺀다(접힌 details 안은 offsetParent 로는 알 수 없다)
  var shown = function (it) { return document.contains(it) && !it.closest('[hidden]') && !it.closest('details:not([open])'); };
  var rowsShown = function () { return rows().filter(shown); };
  var BT = { 1: '고쳐야 할 것', 2: '확인이 필요한 것', 3: '참고', 4: '자동 판정이 어려운 것' };
  var fill = function (it) {
    var ord = it.closest('.ord'), bk = it.closest('.bk'), kd = it.closest('.kd');
    var title = (BT[bk.dataset.b] || '') + (kd ? ' · ' + kd.querySelector('.k-name').textContent : '');
    $('dp-title').textContent = title || '상세 내용';
    var peers = ord.querySelectorAll('.it'), vis = [].slice.call(peers).filter(shown);
    $('dp-pos').textContent = (vis.indexOf(it) + 1) + ' / ' + vis.length;
    var out = [];
    var on = ord.querySelector('.o-name').cloneNode(true), p = el('p', 'dp-ord'); p.append.apply(p, [].slice.call(on.childNodes)); out.push(p);
    var wh = it.querySelector('.it-where'), w = el('p', 'dp-where');
    if (wh) { var c = wh.cloneNode(true); w.append.apply(w, [].slice.call(c.childNodes)); }
    out.push(w);
    var main = it.querySelector('.it-main').cloneNode(true);
    [].slice.call(main.querySelectorAll('[data-act="more"]')).forEach(function (b) { b.remove(); });
    // 자세히는 펼친 채, 원문 보기 같은 단추 줄 위에
    [].slice.call(main.querySelectorAll('.it-more')).forEach(function (m) { m.hidden = false; var f = main.querySelector('.it-foot'); if (f) main.insertBefore(m, f); });
    var pr = main.querySelector('.it-prob'); if (pr) pr.removeAttribute('title');
    [].slice.call(main.querySelectorAll('.kq')).forEach(function (q) { q.setAttribute('aria-expanded', 'false'); });
    out.push(main);
    body.replaceChildren.apply(body, out); body.scrollTop = 0;
    var v = rowsShown(), i = v.indexOf(it);
    $('dp-prev').setAttribute('aria-disabled', String(i <= 0)); $('dp-next').setAttribute('aria-disabled', String(i < 0 || i >= v.length - 1));
  };
  // 목록 전체에서 Tab 이 닿는 줄은 하나 — 마지막으로 초점이 간 줄(없거나 감춰졌으면 보이는 첫 줄)
  var rove = function (it) { rows().forEach(function (r) { r.tabIndex = r === it ? 0 : -1; }); };
  var fixRove = function () { var v = rowsShown(); var on = v.filter(function (r) { return r.tabIndex === 0; })[0] || v[0]; rove(on); };
  var show = function (it, into) {
    if (cur) cur.classList.remove('sel');
    cur = it; it.classList.add('sel');
    dp.hidden = false; handle.hidden = false; document.body.classList.add('p-open');
    fill(it); rove(it); it.scrollIntoView({ block: 'nearest' });
    if (into) $('dp-title').focus({ preventScroll: true }); // 패널 안으로 초점 — Tab 으로 ▲▼×와 원문 보기에 닿는다
  };
  var close = function (focus) {
    if (!cur) return; var c = cur; cur = null;
    c.classList.remove('sel');
    dp.hidden = true; handle.hidden = true; document.body.classList.remove('p-open', 'p-fold'); setHandle();
    if (shown(c)) { if (focus) c.focus({ preventScroll: true }); c.scrollIntoView({ block: 'nearest' }); }
  };
  var step = function (from, d) { var v = rowsShown(); var i = v.indexOf(from); return i < 0 ? null : v[i + d] || null; };
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target : e.target.parentElement; if (!t) return;
    if (dp.contains(t) || handle.contains(t)) return;
    if (!wide.matches) return; // 좁은 화면은 카드 그대로
    var it = t.closest('.bk .ord .it'); if (!it) return;
    if (t.closest('a, button')) return; // 줄 안의 단추·링크(접힌 줄에서는 보이지 않지만)는 그대로
    if (String(window.getSelection ? getSelection() : '')) return; // 글자를 끌어 고르는 중이면 그대로 둔다
    e.preventDefault(); if (it === cur) close(false); else show(it, true);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && cur && !document.querySelector('#kpop:not([hidden])')) { e.preventDefault(); close(true); return; }
    var it = e.target.closest && e.target.closest('.bk .ord .it'); if (!it || e.target !== it || !wide.matches) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(it, true); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
      var v = rowsShown(); var n = e.key === 'Home' ? v[0] : e.key === 'End' ? v[v.length - 1] : step(it, e.key === 'ArrowDown' ? 1 : -1);
      if (n) { e.preventDefault(); n.focus(); if (cur) show(n); }
    }
  });
  document.addEventListener('focusin', function (e) { var it = e.target.closest && e.target.closest('.it'); if (it && e.target === it) rove(it); });
  $('dp-x').addEventListener('click', function () { close(true); });
  $('dp-prev').addEventListener('click', function () { var n = cur && step(cur, -1); if (n) show(n); });
  $('dp-next').addEventListener('click', function () { var n = cur && step(cur, 1); if (n) show(n); });
  handle.addEventListener('click', function () { document.body.classList.toggle('p-fold'); setHandle(); if (cur) cur.scrollIntoView({ block: 'nearest' }); });
  // 거르거나 묶음을 접어 고른 줄이 안 보이게 되면 패널을 닫는다. 화면이 좁아져도 닫는다
  var recheck = function (e) { setTimeout(function () { fixRove(); if (!cur) return; if (shown(cur) && wide.matches) fill(cur); else close(false); }, e && e.type === 'input' ? 200 : 0); }; // 찾기 칸은 0.15초 기다렸다가 거른다
  document.addEventListener('change', recheck);
  document.addEventListener('input', recheck);
  document.addEventListener('toggle', recheck, true); // toggle 은 위로 올라가지 않아 잡는 단계에서 듣는다
  if (wide.addEventListener) wide.addEventListener('change', recheck);
  // 알림판 ‘바뀐 것’에서 넘어오면(#new=이름표) 앞 스크립트가 표시한 그 줄을 패널로 연다
  var pick = function () { setTimeout(function () { var it = document.querySelector('.ord .it.hit'); if (it && shown(it) && wide.matches) show(it, false); }); };
  addEventListener('hashchange', function () { recheck(); pick(); });
  addEventListener('beforeprint', function () { if (cur) close(false); });
  var refresh = function () { if (cur && !shown(cur)) close(false); decorate(); fixRove(); };
  window.ckPanel = { refresh: refresh };
  refresh(); pick();
}
export const itemsPanelJs = () => `(${panelScript.toString()})();\n`;
