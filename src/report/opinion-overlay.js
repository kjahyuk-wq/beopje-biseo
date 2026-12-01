/**
 * 건강검진 보고서에 의견·해제 상태를 겹쳐 놓는 부분 (src/opinions.js)
 *
 * 보고서 파일 자체에는 원 판정만 들어 있다. 서버가 보고서를 내보낼 때 자리(OPINION_SLOT)에 지금 상태를 넣어 주면(injectOpinions),
 * 보고서 안 스크립트(opinionJs)가 항목마다 “의견 N건”·‘의견 보내기’를 달고, 해제된 항목을 맨 아래 ‘검토 끝낸 것’으로 옮긴다(세 칸 숫자는 남은 항목으로 다시 센다).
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
.opn{display:inline-block;padding:0 6px;border:1px solid var(--k-blue-line,#bfd0ec);border-radius:3px;background:var(--k-blue-bg,#edf3fc);color:var(--k-blue,#2f5aa8);font-size:11.5px;font-style:normal;font-weight:700;line-height:1.6;white-space:nowrap;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.opn.done,.opn.back{border-color:var(--k-gray-line,#cdd3dc);background:var(--k-gray-bg,#eef0f3);color:var(--k-gray,#55606f)}
.op-line{margin:10px 0 0;font-size:13px;color:var(--k-sub,#5f6b7c)}
.op-line b{color:#1d2633}
.op-box{margin:6px 0 0;padding:8px 10px;border:1px solid var(--k-weak,#e8ecf2);border-left:4px solid var(--k-gray,#55606f);border-radius:4px;background:#fff;font-size:13px;color:#3a4453}
.op-box b{display:block;margin:0 0 2px}
.op-box p{margin:2px 0 0}
.done-from{margin:0 0 2px;font-size:12.5px;color:var(--k-sub,#5f6b7c)}
.done-from b{color:var(--k-navy,#16294d)}
.donebox{margin:26px 0 0;padding:10px 14px;border:1px solid var(--k-line,#d5dbe5);border-radius:6px;background:#fff;font-size:14px;color:var(--k-sub,#5f6b7c)}
.donebox>summary{cursor:pointer;font-size:16px;font-weight:700;color:#1d2633}
.donebox>p{margin:6px 0 0}
.donebox .it{margin-left:0}
`;

/* 보고서 안에서 도는 스크립트 — 글자로 바꿔 넣으므로 바깥 변수를 쓰지 않는다. 받은 글은 모두 textContent로 넣는다(HTML로 풀지 않음) */
function overlay(BT) {
  var D = null;
  try { D = JSON.parse(document.getElementById('opData').textContent); } catch (e) { D = null; }
  if (!D || !D.items) return;
  var el = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  var day = function (iso) { var d = new Date(new Date(iso).getTime() + 9 * 3600e3); return isNaN(d) ? '' : d.getUTCFullYear() + '. ' + (d.getUTCMonth() + 1) + '. ' + d.getUTCDate() + '.'; };
  var page = '/opinions.html?org=' + encodeURIComponent(D.org || '');
  var link = function (hash, text) { var a = el('a', 'op-link', text); a.setAttribute('href', page + hash); a.target = '_blank'; a.rel = 'noopener'; return a; };
  var list = document.getElementById('opDoneList');
  var doneN = 0;

  document.querySelectorAll('.it[data-op]').forEach(function (node) {
    var id = node.dataset.op, s = D.items[id] || {};
    var tags = node.querySelector('.it-tags'), foot = node.querySelector('.it-foot'), main = node.querySelector('.it-main');
    if (!main || !foot) return;
    var marks = [];
    if (s.done) marks.push(['done', '검토 끝냄']);
    if (s.back) marks.push(['back', s.back.kind === 'revive' ? String(s.back.why || '').split(' — ')[0] || '다시 올림' : '해제를 되돌림']);
    if (s.n) marks.push(['wait', '의견 ' + s.n + '건']);
    marks.forEach(function (t) { (tags || main).append(el('em', 'opn ' + t[0], t[1])); });
    if (s.done || s.back) {
      var box = el('div', 'op-box');
      if (s.done) box.append(el('b', '', '검토 끝냄(해당 없음)'), el('p', '', '사유: ' + s.done.why), el('p', '', day(s.done.at) + ' ' + (s.done.who || '') + ' 검토. 근거 법령이 바뀌면 원래 칸으로 돌아갑니다.'));
      else box.append(el('b', '', s.back.kind === 'revive' ? '다시 올림' : '해제를 되돌림'), el('p', '', (s.back.why || '') + ' (' + day(s.back.at) + ')'));
      main.insertBefore(box, foot);
    }
    var a = link('#item=' + id, s.done ? '의견·검토 기록 보기' : '의견 보내기');
    a.title = s.done ? '' : s.n ? '검토를 기다리는 의견 ' + s.n + '건 — 총괄이 검토할 때까지 이 항목은 그대로 보입니다.' : '우리 기관 사정과 맞지 않거나 잘못 읽은 것 같으면 알려 주세요.';
    foot.append(a);
    if (!s.done || !list) return;

    // 해제된 항목 — 지우지 않고 맨 아래 ‘검토 끝낸 것’으로 옮긴다. 세 칸 숫자는 뒤따르는 스크립트가 남은 항목으로 다시 센다
    var ord = node.closest('.ord'), name = ord ? ord.querySelector('.o-name') : null;
    var from = el('p', 'done-from');
    from.append(el('b', '', name ? name.textContent.trim() : ''), ' · 원래 칸: ' + ('fold' in node.dataset ? '자동 판정이 어려운 것' : BT[node.dataset.b] || ''));
    main.insertBefore(from, main.firstChild);
    node.dataset.rb = node.dataset.b;
    node.classList.add('op-done');
    doneN += +node.dataset.n || 1;
    list.append(node);
    if (ord && !ord.querySelector('.it')) ord.hidden = true;
  });

  if (doneN) {
    document.getElementById('opDoneN').textContent = doneN;
    document.getElementById('t-done').hidden = false;
  }
  var line = document.getElementById('opLine');
  if (line) {
    line.append(el('b', '', '의견·해제'), ' ');
    if (doneN) { var d = el('a', '', '검토 끝낸 것'); d.setAttribute('href', '#t-done'); line.append(d, ' ', el('b', 'n', doneN), '건은 위 숫자에서 빼고 맨 아래에 사유와 함께 두었습니다. '); }
    if (D.pending) line.append('검토를 기다리는 의견 ', el('b', 'w', D.pending), '건. ');
    line.append('항목 아래 ‘의견 보내기’로 알려 주세요. ', link('#log', '의견·해제 기록'));
    line.hidden = false;
  }
}

/** 보고서 스크립트 맨 앞에 넣는다 — 거르기·숫자 세기가 항목을 읽기 전에 돌아야 한다 */
export const opinionJs = () => `(${overlay.toString()})(${JSON.stringify({ 1: '고쳐야 할 것', 2: '확인이 필요한 것', 3: '참고' })});\n`;

/** ‘검토 끝낸 것’ — 처음에는 감춰 두고, 해제된 항목이 있으면 스크립트가 채워 보인다. 세 칸과 같은 항목 틀에 사유만 더한다 */
export const DONE_SECTION = `<details class="donebox" id="t-done" hidden><summary>검토 끝낸 것 <span id="opDoneN">0</span>건</summary>
<p title="담당 부서 의견을 총괄 담당자가 보고 정리한 항목입니다. 지우지 않고 사유, 날짜와 함께 그대로 둡니다.">총괄이 ‘해당 없음’으로 정리한 항목입니다. 세 칸 숫자에서 뺐고, 근거 법령이 바뀌면 원래 칸으로 돌아갑니다.</p>
<div id="opDoneList"></div>
</details>`;
