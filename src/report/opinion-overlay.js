/**
 * 건강검진 보고서에 의견·해제 상태를 겹쳐 놓는 부분 (src/opinions.js)
 *
 * 보고서 파일 자체에는 원 판정만 들어 있다. 서버가 보고서를 내보낼 때 자리(OPINION_SLOT)에 지금 상태를 넣어 주면(injectOpinions),
 * 보고서 안 스크립트(opinionJs)가 줄마다 “의견 N건”·‘의견 보내기’를 달고, 해제된 줄을 ‘검토 완료(해당 없음)’ 묶음으로 옮기고 숫자에서 뺀다.
 * 상태를 넣지 않은 보고서(파일로 연 것·스크립트를 끈 화면)는 원 판정 그대로 보인다 — 빠지는 줄이 없다.
 * 보고서는 떨어진 출처(sandbox)로 열려 서버에 쓰지 못하므로, 의견은 새 창(/opinions.html)에서 보낸다.
 */
export const OPINION_SLOT = '<script id="opData" type="application/json">null</script>';

/** 서버가 보고서를 내보낼 때 — 자리에 지금 상태를 넣는다. 자리가 없는 예전 보고서는 그대로 */
export function injectOpinions(html, data) {
  const s = Buffer.isBuffer(html) ? html.toString('utf8') : String(html);
  if (!data || !s.includes(OPINION_SLOT)) return s;
  // 글자 그대로 넣는다 — “<”는 풀어 적어 스크립트 밖으로 새지 않게
  const json = JSON.stringify(data).replace(/</g, '\\u003c').replace(/[\p{Zl}\p{Zp}]/gu, ' ');
  return s.replace(OPINION_SLOT, () => `<script id="opData" type="application/json">${json}</script>`);
}

export const OPINION_CSS = `
.opn{display:inline-block;margin-right:5px;padding:0 5px;border:1px solid var(--orange-line);border-radius:2px;background:var(--orange-bg);color:var(--orange);font-size:11px;font-style:normal;font-weight:700;line-height:1.5;vertical-align:1px;white-space:nowrap;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.opn.done{border-color:#c5dfcf;background:var(--ok-bg);color:var(--ok)}
.opn.back{border-color:#eccfcb;background:var(--red-bg);color:var(--red)}
.op-line{margin:8px 0 0;padding:5px 10px;border:1px solid var(--line);background:#fff;font-size:13px;color:var(--fg-head)}
.op-line b{color:var(--navy)}
.op-line .n{color:var(--ok);font-variant-numeric:tabular-nums}
.op-line .w{color:var(--orange);font-variant-numeric:tabular-nums}
.op-box.fix-how{margin:8px 0 0;padding:8px 10px;border:1px solid var(--line-weak);border-left:3px solid var(--accent);background:#fff;color:var(--fg);font-size:13px}
.op-box.fix-how b{display:block;margin:0 0 2px}
.op-box.ok{border-left-color:var(--ok);background:var(--ok-bg)}
.op-box.back{border-left-color:var(--red);background:var(--red-bg)}
.op-box p{margin:2px 0 0}
.op-act{margin:6px 0 0}
a.op-link{display:inline-block;margin-right:8px;padding:2px 10px;border:1px solid var(--accent);border-radius:3px;background:var(--accent);color:#fff;font-size:12.5px;text-decoration:none}
a.op-link.plain{background:#fff;color:var(--accent)}
.refrow .op-ord{margin-right:6px;color:var(--navy)}
#opDoneRows>h3.grp{margin-top:10px}
@media print{.op-act{display:none}}
`;

/* 보고서 안에서 도는 스크립트 — 글자로 바꿔 넣으므로 바깥 변수를 쓰지 않는다. 받은 글은 모두 textContent로 넣는다(HTML로 풀지 않음) */
function overlay(TK) {
  var D = null;
  try { D = JSON.parse(document.getElementById('opData').textContent); } catch (e) { D = null; }
  if (!D || !D.items) return;
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  var day = function (iso) { var d = new Date(new Date(iso).getTime() + 9 * 3600e3); return isNaN(d) ? '' : d.getUTCFullYear() + '. ' + (d.getUTCMonth() + 1) + '. ' + d.getUTCDate() + '.'; };
  var page = '/opinions.html?org=' + encodeURIComponent(D.org || '');
  var link = function (hash, text, plain) { var a = el('a', 'op-link' + (plain ? ' plain' : ''), text); a.setAttribute('href', page + hash); a.target = '_blank'; a.rel = 'noopener'; return a; };
  var num = function (node) { return parseInt(String(node.textContent).replace(/[^0-9]/g, ''), 10) || 0; };
  var ordCount = function () { var s = {}; var n = 0; document.querySelectorAll('.card[data-o]').forEach(function (c) { if (!s[c.dataset.o]) { s[c.dataset.o] = 1; n++; } }); return n; };
  var ordBefore = ordCount();
  var moved = [], rowMinus = { terms: 0, self: 0, rights: 0, rights1: 0, rights2: 0, rights3: 0 }, touched = [];
  var doneCards = document.getElementById('opDoneCards'), doneGaps = document.getElementById('opDoneGaps'), doneRows = document.getElementById('opDoneRows');

  document.querySelectorAll('[data-op]').forEach(function (node) {
    var id = node.dataset.op, s = D.items[id] || {}, isCard = node.classList.contains('card');
    var tags = [];
    if (s.done) tags.push(['done', '검토 완료']);
    if (s.back) tags.push(['back', s.back.kind === 'revive' ? String(s.back.why || '').split(' — ')[0] || '다시 올림' : '해제를 되돌림']);
    if (s.n) tags.push(['wait', '의견 ' + s.n + '건']);
    tags.forEach(function (t) {
      var em = el('em', 'opn ' + t[0], t[1]);
      var nm = isCard ? node.querySelector('header .name') : null;
      if (nm) nm.parentNode.insertBefore(em, nm); else (node.querySelector('.state') || node).append(' ', em);
    });
    var box = el('div', 'fix-how op-box' + (s.done ? ' ok' : s.back ? ' back' : ''));
    if (s.done) box.append(el('b', '', '검토 완료(해당 없음)'), el('p', '', '사유: ' + s.done.why), el('p', 'sub', day(s.done.at) + ' ' + (s.done.who || '') + ' 검토 · 근거 법령이 개정되면 다시 위 목록으로 올라갑니다.'));
    else if (s.back) box.append(el('b', '', s.back.kind === 'revive' ? '다시 올림' : '해제를 되돌림'), el('p', '', (s.back.why || '') + ' (' + day(s.back.at) + ')'));
    var act = el('p', 'op-act');
    if (s.done) act.append(link('#item=' + id, '의견·검토 기록 보기', true));
    else act.append(link('#item=' + id, '의견 보내기'), el('span', 'sub', s.n ? '검토를 기다리는 의견 ' + s.n + '건 — 총괄이 검토할 때까지 이 항목은 그대로 보입니다.' : '우리 기관 사정과 맞지 않거나 잘못 읽은 것 같으면 알려 주세요.'));
    box.append(act);
    node.append(box);
    if (!s.done) return;

    // 해제된 줄 — 지우지 않고 ‘검토 완료(해당 없음)’ 묶음으로 옮긴다
    if (isCard) {
      var src = node.closest('.glist');
      if (!src || !doneCards) return;
      var d = node.dataset, dir = !!d.dir;
      moved.push({ keys: String(dir ? d.dk || '' : d.k || '').split(' '), w: +d.n || 1, dir: dir });
      box.insertBefore(el('p', 'sub', '원 판정: ' + [src.dataset.tag, src.dataset.title].filter(Boolean).join(' · ')), act);
      if (d.k) { d.rk = d.k; delete d.k; } if (d.dk) { d.rk = d.dk; delete d.dk; }
      if (d.o) { d.ro = d.o; delete d.o; } if (d.do) delete d.do; if (d.dir) delete d.dir;
      node.classList.add('op-done');
      if (touched.indexOf(src) < 0) touched.push(src);
      (src.classList.contains('gap') ? doneGaps : doneCards).append(node);
    } else {
      if (!doneRows) return;
      var sec = node.closest('section');
      rowMinus[sec && sec.id === 't-terms' ? 'terms' : sec && sec.id === 't-rights' ? 'rights' : 'self']++;
      // 의무·불이익 조항은 단마다 따로 센다(첫 화면의 큰 숫자는 1단 건수)
      if (sec && sec.id === 't-rights' && node.dataset.tier) rowMinus['rights' + node.dataset.tier]++;
      var head = node.previousElementSibling;
      while (head && !head.matches('h3.grp')) head = head.previousElementSibling;
      var st = node.querySelector('.state');
      if (st && node.dataset.opname) st.prepend(el('b', 'op-ord', node.dataset.opname));
      doneRows.append(node);
      // 묶음 머리 아래에 남은 줄이 없으면 머리도 감춘다
      if (head) { var nx = head.nextElementSibling; if (!nx || !nx.matches('.refrow')) head.hidden = true; }
      moved.push({ keys: [], w: 1, row: true });
    }
  });

  var doneN = moved.reduce(function (m, r) { return m + r.w; }, 0);
  if (doneN) {
    var minus = function (keys, dir) { var ks = keys.split(' '); return moved.filter(function (r) { return !r.row && !!r.dir === !!dir && (ks[0] === '*' || ks.some(function (k) { return r.keys.indexOf(k) >= 0; })); }).reduce(function (m, r) { return m + r.w; }, 0); };
    document.querySelectorAll('[data-sum]').forEach(function (e) { var m = minus(e.dataset.sum, false); if (m) e.textContent = Math.max(0, num(e) - m); });
    document.querySelectorAll('[data-dsum]').forEach(function (e) { var m = minus(e.dataset.dsum, true); if (m) e.textContent = Math.max(0, num(e) - m); });
    document.querySelectorAll('[data-dirsum]').forEach(function (e) { var m = minus('*', true); if (m) e.textContent = Math.max(0, num(e) - m); });
    document.querySelectorAll('.tiles .tile b').forEach(function (b, i) { var m = TK[i] ? minus(TK[i], false) : 0; if (m && b.firstChild) b.firstChild.nodeValue = Math.max(0, (parseInt(b.firstChild.nodeValue, 10) || 0) - m); });
    document.querySelectorAll('[data-opn]').forEach(function (e) { var m = rowMinus[e.dataset.opn] || 0; if (m) e.textContent = Math.max(0, num(e) - m); });
    var selfN = document.querySelector('#t-self summary h2 > .sub'); if (selfN && rowMinus.self) selfN.textContent = Math.max(0, num(selfN) - rowMinus.self) + '곳';
    var chip = document.querySelector('.chip[href="#t-terms"] em'); if (chip && rowMinus.terms) chip.textContent = Math.max(0, num(chip) - rowMinus.terms);
    var hit = document.getElementById('hitN');
    if (hit) hit.textContent = Math.max(0, num(hit) - (ordBefore - ordCount())).toLocaleString();
    // 번호는 옮긴 뒤 다시 매긴다
    touched.concat([doneCards, doneGaps]).forEach(function (l) {
      if (!l) return;
      var i = 0;
      l.querySelectorAll(':scope > .card').forEach(function (c) { var no = c.querySelector('.no'); i++; if (no) { no.textContent = i; no.setAttribute('aria-label', i + '번째'); } });
    });
    var rh = document.getElementById('opDoneRowsHead'); if (rh) rh.hidden = !doneRows.querySelector('.refrow');
    document.getElementById('opDoneN').textContent = doneN;
    document.getElementById('t-done').hidden = false;
  }
  var line = document.getElementById('opLine');
  if (line) {
    if (doneN) { var a = el('a', '', '검토 완료(해당 없음)'); a.setAttribute('href', '#t-done'); line.append(el('b', '', '의견·해제'), ' ', a, ' ', el('b', 'n', doneN), '곳은 위 숫자에서 빼고 아래 묶음에 사유와 함께 두었습니다 · '); }
    else line.append(el('b', '', '의견·해제'), ' ');
    if (D.pending) line.append('검토를 기다리는 의견 ', el('b', 'w', D.pending), '건 · ');
    line.append('줄을 눌러 ‘의견 보내기’를 할 수 있습니다 · ', link('#log', '의견·해제 기록', true));
    line.hidden = false;
  }
}

/** 보고서 스크립트 맨 앞에 넣는다 — 거르기·상세 패널이 숫자와 줄을 읽기 전에 돌아야 한다. tileKeys: 머리 숫자 칸마다 셈 열쇠 */
export const opinionJs = (tileKeys = []) => `(${overlay.toString()})(${JSON.stringify(tileKeys)});\n`;

/** ‘검토 완료(해당 없음)’ 묶음 — 처음에는 감춰 두고, 해제된 줄이 있으면 스크립트가 채워 보인다 */
export const DONE_SECTION = `<section id="t-done" hidden><details class="sec" open><summary><h2><span class="tag green">검토 완료</span>검토 완료(해당 없음) <span class="sub"><span id="opDoneN">0</span>곳</span></h2></summary>
<p class="fix-how"><b>무엇인가요</b>담당 부서가 낸 의견을 총괄이 검토해 ‘해당 없음’으로 정리한 항목입니다. 지우지 않고 사유·날짜와 함께 그대로 둡니다. 위 숫자에서는 뺐고, 원래 판정은 줄마다 남아 있습니다. 근거 법령이 개정되면 다시 위 목록으로 올라갑니다.</p>
<div class="glist nodept" id="opDoneCards" data-title="검토 완료(해당 없음)" data-tag="검토 완료" data-tone="green"><div class="ghead" aria-hidden="true"><span>번호</span><span>자치법규</span><span>조</span><span>판정</span><span>상태</span></div></div>
<div class="glist gap" id="opDoneGaps" data-title="검토 완료(해당 없음) — 위임 공백" data-tag="검토 완료" data-tone="green"><div class="ghead" aria-hidden="true"><span>번호</span><span>법령 · 조항</span><span>구분</span><span>법령 문장</span></div></div>
<h3 class="grp" id="opDoneRowsHead" hidden>용어·충돌, 조례 안 인용, 권리 제한·의무 부과에서 옮긴 것</h3><div id="opDoneRows"></div>
</details></section>`;
