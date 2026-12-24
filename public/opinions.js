/* 의견·해제 화면 — 의견 보내기(로그인 없음) · 총괄 검토(관리자 암호) · 기록 보기
   건강검진 보고서의 줄에서 ‘의견 보내기’를 누르면 이 화면이 그 항목을 고른 채로 열린다(#item=…).
   서버에서 받은 글은 모두 esc()를 거쳐 화면에 넣는다(HTML로 풀지 않음). */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ME_KEY = 'regulation-agent.me', AD_KEY = 'adminToken';
const query = new URLSearchParams(location.search);
const savedHome = () => { try { return (JSON.parse(localStorage.getItem(ME_KEY) || '{}') || {}).home || ''; } catch { return ''; } };
// 우리 기관 — 보고서에서 넘어오면 주소(?org=)에, 아니면 이 브라우저에 저장된 기관
const wantOrg = (query.get('org') || savedHome() || '').trim().slice(0, 60);
const token = () => { try { return sessionStorage.getItem(AD_KEY); } catch { return null; } };
let memToken = null;
const setToken = (t) => { memToken = t; try { t ? sessionStorage.setItem(AD_KEY, t) : sessionStorage.removeItem(AD_KEY); } catch { /* 저장 못 해도 이번 화면에서는 동작 */ } };
const adminOn = () => !!(token() ?? memToken);

async function api(path, body) {
  const headers = { ...(wantOrg ? { 'x-home': encodeURIComponent(wantOrg) } : {}), ...(adminOn() ? { 'x-admin-token': token() ?? memToken } : {}) };
  const r = await fetch(path, body === undefined ? { headers } : { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  if (!r) return { status: 0, ok: false, error: '서버에 연결하지 못했습니다. 잠시 뒤 다시 해 보세요.' };
  const j = await r.json().catch(() => ({ error: `서버 응답을 읽지 못했습니다 (${r.status})` }));
  return { status: r.status, ok: r.ok && !j.error, ...j };
}

// 등급 낱말은 보고서의 세 칸과 같은 세 가지뿐 — 고쳐야 함 / 확인 필요 / 참고 (칸 번호 b3: src/checkup/bucket.js)
const LV = { 1: ['red', '고쳐야 함'], 2: ['orange', '확인 필요'], 3: ['gray', '참고'] };
const lvOf = (x) => x.b3 ?? { high: 1, medium: 2, low: 3 }[x.level];
const lvWord = (x) => (LV[lvOf(x)] ? `<span class="lv ${LV[lvOf(x)][0]}">${LV[lvOf(x)][1]}</span>` : '<span class="sub">지금 검진에 없음</span>');
const when = (iso, time = true) => { const d = new Date(iso); if (isNaN(d)) return ''; const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.${time ? ` ${p(d.getHours())}:${p(d.getMinutes())}` : ''}`; };
const OP_ST = { wait: ['wait', '대기'], approved: ['done', '승인'], rejected: ['', '반려'] };

let data = { org: wantOrg, reasons: {}, kinds: {}, limits: { text: 200, dept: 30, why: 200 }, items: [], adminEnabled: true };
let sel = null, formOpen = false, sentMsg = '';
const extra = new Map(); // 아직 의견이 없는 항목(보고서에서 고른 것)의 상세
const itemOf = (id) => data.items.find((x) => x.id === id) ?? extra.get(id) ?? null;

async function load() {
  const r = await api('/api/opinions');
  if (!r.ok) { $('#loadMsg').textContent = r.error || '의견 목록을 받지 못했습니다.'; return; }
  $('#loadMsg').textContent = '';
  data = r;
  document.title = `의견·해제 — ${data.org}`;
  const eye = `${data.org}${data.checkup?.date ? ` · ${when(data.checkup.date + 'T00:00:00', false)} 검진` : ' · 검진 결과 없음'}`;
  for (const id of ['#aEye', '#bEye', '#cEye']) $(id).textContent = eye;
  if (sel && !itemOf(sel)) await loadOne(sel);
  renderA(); renderB();
}
async function loadOne(id) {
  const r = await api(`/api/opinions?item=${encodeURIComponent(id)}`);
  if (r.ok && r.items?.[0]) extra.set(id, r.items[0]);
}

/* ── 의견 보내기 ── */
const opList = (x, only = null) => {
  const ops = x.opinions.filter((o) => !only || o.status === only);
  return ops.length ? `<ul class="ops">${ops.map((o) => `<li><div class="meta"><b>${esc(data.reasons[o.reason] ?? o.reason)}</b><span>${esc(o.dept)}</span><span>${esc(when(o.at))}</span>${only ? '' : `<span class="tag ${OP_ST[o.status]?.[0] ?? ''}">${esc(OP_ST[o.status]?.[1] ?? o.status)}</span>`}</div>${esc(o.text)}</li>`).join('')}</ul>` : '<p class="sub" style="margin:0">아직 의견이 없습니다.</p>';
};
const backWord = (b) => (b.kind === 'revive' ? String(b.why).split(' — ')[0] || '다시 올림' : '해제를 되돌림');
const opTag = (x) => `${x.back ? `<span class="tag back">${esc(backWord(x.back))}</span> ` : ''}${x.waiting ? `<span class="tag wait">의견 ${x.waiting}건</span>` : x.lastReject && !x.back ? '<span class="tag">반려됨</span>' : ''}`;
function renderA() {
  const open = data.items.filter((x) => x.status === 'open'), done = data.items.filter((x) => x.status === 'released');
  const wait = data.items.reduce((n, x) => n + x.waiting, 0);
  $('#aTiles').innerHTML = `
    <div class="tile"><span>검토 대기 항목</span><b class="orange">${open.filter((x) => x.waiting).length}<small>곳</small></b></div>
    <div class="tile"><span>검토를 기다리는 의견</span><b class="blue">${wait}<small>건</small></b></div>
    <div class="tile"><span>검토 끝낸 항목(해당 없음)</span><b class="green">${done.length}<small>개</small></b></div>`;
  $('#aOpenN').textContent = `${open.length}곳`;
  $('#aDoneN').textContent = `${done.length}곳`;
  $('#aOpen').innerHTML = open.map((x, i) => `<tr data-id="${esc(x.id)}" class="${x.id === sel ? 'sel' : ''}"${x.id === sel ? ' aria-current="true"' : ''} tabindex="0">
    <td class="n">${i + 1}</td><td>${esc(x.label)}</td><td class="c">${lvWord(x)}</td><td>${esc(x.title)}</td><td class="c">${opTag(x)}</td></tr>`).join('');
  $('#aDone').innerHTML = done.map((x, i) => `<tr data-id="${esc(x.id)}" class="${x.id === sel ? 'sel' : ''}"${x.id === sel ? ' aria-current="true"' : ''} tabindex="0">
    <td class="n">${i + 1}</td><td>${esc(x.label)}${x.present ? '' : ' <span class="sub">(지금 검진에는 없음)</span>'}</td><td>${esc(x.title)}</td><td>${esc(x.released.why)}</td><td class="c">${esc(when(x.released.at, false))}</td></tr>`).join('');
  $('#aOpenEmpty').hidden = open.length > 0; $('#aDoneEmpty').hidden = done.length > 0;
  renderDetail();
}
function formHtml() {
  const L = data.limits;
  return `<form class="form" id="opForm" autocomplete="off">
    <h3>의견 보내기</h3>
    <fieldset><legend>사유</legend>
      ${Object.entries(data.reasons).map(([k, v], i) => `<label class="radio"><input type="radio" name="r" value="${esc(k)}"${i ? '' : ' checked'}>${esc(v)}</label>`).join('')}
    </fieldset>
    <label class="lab" for="opText">한 줄 설명</label>
    <input class="in" id="opText" maxlength="${L.text}" placeholder="예: 우리 시 내부 지침이라 법제처 자료에는 없습니다" required>
    <div class="row"><span>이름·연락처는 적지 마세요.</span><span id="opLen">0 / ${L.text}자</span></div>
    <label class="lab" for="opDept">부서명 <span class="sub" style="font-weight:400">(선택, 적으면 검토가 빨라집니다)</span></label>
    <input class="in" id="opDept" maxlength="${L.dept}" placeholder="예: 회계과">
    <div class="btns" style="margin-top:10px"><button class="btn pri" type="submit">보내기</button><button class="btn" type="button" id="opClose">닫기</button><span class="msg" id="opMsg" role="alert"></span></div>
  </form>`;
}
function renderDetail() {
  const x = sel ? itemOf(sel) : null;
  if (!x) {
    $('#aHead').textContent = '상세';
    $('#aBody').innerHTML = `<p class="sub" style="margin:0">${sel ? '지금 검진 결과에서 이 항목을 찾지 못했습니다. 보고서를 새로 고친 뒤 다시 눌러 주세요.' : '건강검진 보고서에서 항목 아래 <b>의견 보내기</b>를 누르면 그 항목이 여기에 열립니다. 왼쪽 목록의 줄을 눌러도 됩니다.'}</p>`;
    return;
  }
  const done = x.status === 'released';
  $('#aHead').textContent = x.label;
  $('#aBody').innerHTML = `
    <p class="dp-lab">항목</p><div class="nm">${esc(x.label)}</div>${x.dept ? `<div class="sub">담당 부서 ${esc(x.dept)}</div>` : ''}
    <p class="dp-lab">상태</p><div>${done ? '<span class="tag done">검토 끝냄(해당 없음)</span> ' : ''}${lvWord(x)} <b>${esc(x.title)}</b>${x.state ? `<div class="sub">${esc(x.state)}</div>` : ''}</div>
    ${x.back ? `<div class="callout back"><b>${esc(backWord(x.back))}</b> ${esc(x.back.why)} (${esc(when(x.back.at, false))})</div>` : ''}
    ${done ? `<div class="callout ok"><b>해제 사유</b> ${esc(x.released.why)} (${esc(when(x.released.at, false))} ${esc(x.released.who)} 검토)</div>` : ''}
    ${x.lastReject && !done && !x.waiting ? `<div class="callout"><b>반려</b> ${esc(x.lastReject.why)} (${esc(when(x.lastReject.at, false))})</div>` : ''}
    ${x.quote ? `<p class="dp-lab">조문</p><p class="quote">${esc(x.quote)}</p>` : ''}
    <p class="dp-lab">${done || x.back ? '지난 의견' : '받은 의견'} ${x.opinions.length}건</p>${opList(x)}
    ${done ? '' : `<div class="act">
      ${sentMsg ? `<div class="callout ok" role="status" tabindex="-1">${esc(sentMsg)}</div>` : ''}
      ${!x.present ? '<p class="sub" style="margin:0">지금 검진 결과에는 없는 항목이라 새 의견을 받지 않습니다.</p>' : formOpen ? formHtml() : `<div class="btns" style="margin-top:${sentMsg ? 8 : 0}px"><button type="button" class="btn pri" id="opOpen">의견 보내기</button><span class="sub">해당하지 않거나 잘못 읽은 것 같으면 알려 주세요.</span></div>`}
    </div>`}`;
  const t = $('#opText');
  if (t) { t.addEventListener('input', () => { $('#opLen').textContent = `${t.value.length} / ${data.limits.text}자`; }); t.focus(); }
}
const pick = async (id, open = false) => { sel = id; formOpen = open; sentMsg = ''; if (!itemOf(id)) await loadOne(id); if (sel !== id) return; /* 받는 사이 다른 항목을 골랐으면 버린다 */ const x = itemOf(id); if (open && (!x || x.status === 'released' || !x.present)) formOpen = false; renderA(); };
const pickRow = async (e) => {
  const tr = e.target.closest('tr[data-id]');
  if (!tr) return;
  const id = tr.dataset.id;
  await pick(id);
  // 다시 그리면 고른 줄이 새로 만들어져 초점이 사라진다 — 글쇠로 고른 때만 그 줄로 되돌린다
  if (e.type === 'keydown' && sel === id) [...document.querySelectorAll('#aOpen tr[data-id], #aDone tr[data-id]')].find((x) => x.dataset.id === id)?.focus();
};
for (const id of ['#aOpen', '#aDone']) { $(id).addEventListener('click', pickRow); $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { if (e.target.closest('tr[data-id]')) e.preventDefault(); pickRow(e); } }); }
$('#aBody').addEventListener('click', (e) => {
  if (e.target.id === 'opOpen') { formOpen = true; sentMsg = ''; renderDetail(); }
  if (e.target.id === 'opClose') closeForm();
});
// 다시 그리면 누르던 단추가 사라져 초점이 문서 맨 위로 간다 — 이어서 할 자리로 옮긴다
const closeForm = () => { formOpen = false; renderDetail(); $('#opOpen')?.focus(); };
$('#aBody').addEventListener('keydown', (e) => { if (e.key === 'Escape' && formOpen && !e.isComposing) closeForm(); });
$('#aBody').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('#opText').value.trim();
  if (!text) { $('#opMsg').textContent = '한 줄 설명을 적어 주세요.'; return; }
  const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
  const item = sel; // 보내는 사이 다른 항목을 고를 수 있다
  const r = await api('/api/opinions', { item, reason: new FormData(e.target).get('r'), text, dept: $('#opDept').value.trim() });
  if (!r.ok) { btn.disabled = false; if (sel === item) { $('#opMsg').textContent = r.error || '보내지 못했습니다.'; $('#opText')?.focus(); } else alert(r.error || '의견을 보내지 못했습니다.'); return; }
  extra.delete(item);
  if (sel !== item) { load(); renderC(); return; }
  formOpen = false;
  await load();
  sentMsg = '의견을 보냈습니다. 총괄이 검토할 때까지 이 항목은 그대로 보입니다.';
  renderDetail(); $('#aBody .callout[role=status]')?.focus(); renderC();
});

/* ── 총괄 검토 ── */
function renderB() {
  const on = adminOn();
  const wait = data.items.filter((x) => x.status === 'open' && x.waiting), done = data.items.filter((x) => x.status === 'released');
  $('#bOff').hidden = data.adminEnabled !== false;
  $('#bLock').hidden = on || data.adminEnabled === false;
  $('#bWhoLine').hidden = !on;
  if (on && !$('#bWhoName').textContent) { try { $('#bWhoName').textContent = sessionStorage.getItem('adminWho') || '총괄'; } catch { $('#bWhoName').textContent = '총괄'; } }
  $('#bTiles').innerHTML = `
    <div class="tile"><span>검토 대기 항목</span><b class="orange">${wait.length}<small>곳</small></b></div>
    <div class="tile"><span>기다리는 의견</span><b class="blue">${wait.reduce((n, x) => n + x.waiting, 0)}<small>건</small></b></div>
    <div class="tile"><span>검토 끝낸 항목(해당 없음)</span><b class="green">${done.length}<small>개</small></b></div>`;
  $('#bWaitN').textContent = `${wait.length}곳`;
  $('#bDoneN').textContent = `${done.length}곳`;
  const W = data.limits.why;
  $('#bWait').innerHTML = wait.length ? wait.map((x) => `<div class="rv ${esc(x.level ?? '')}" data-id="${esc(x.id)}">
    <div class="rv-head">${lvWord(x)}<span class="nm" style="font-size:14px">${esc(x.label)}</span>${x.dept ? `<span class="sub">${esc(x.dept)}</span>` : ''}<span class="tag wait">의견 ${x.waiting}건</span>${x.back ? `<span class="tag back">${esc(backWord(x.back))}</span>` : ''}
      <span class="st">${esc(x.title)}${x.state ? ` <span class="sub">${esc(x.state)}</span>` : ''}</span></div>
    ${opList(x, 'wait')}
    ${x.quote ? `<details class="src"><summary>원문 보기</summary><p class="quote">${esc(x.quote)}</p></details>` : ''}
    ${on ? `<div class="decide"><input class="in" maxlength="${W}" placeholder="검토 사유 (꼭 적습니다 — 기록에 남음)" aria-label="검토 사유">
      <button type="button" class="btn pri" data-do="approve"${x.present ? '' : ' disabled title="지금 검진 결과에 없는 항목은 해제할 수 없습니다"'}>해당 없음으로 해제</button><button type="button" class="btn warn" data-do="reject">반려</button><span class="msg" role="alert"></span></div>`
    : '<p class="sub" style="margin:8px 0 0">결정하려면 위에서 관리자 암호로 검토를 여세요.</p>'}
  </div>`).join('') : '<p class="empty">검토를 기다리는 의견이 없습니다.</p>';
  $('#bDone').innerHTML = done.map((x, i) => `<tr data-id="${esc(x.id)}"><td class="n">${i + 1}</td><td>${esc(x.label)}${x.present ? '' : ' <span class="sub">(지금 검진에는 없음)</span>'}</td><td>${esc(x.released.why)}</td><td class="c">${esc(when(x.released.at, false))}</td><td class="c">${esc(x.released.who)}</td>
    <td>${on ? `<div class="decide" style="margin:0"><input class="in" maxlength="${W}" placeholder="되돌리는 사유" aria-label="되돌리는 사유"><button type="button" class="btn sm" data-do="undo">되돌리기</button><span class="msg" role="alert"></span></div>` : '<span class="sub">검토를 열면 되돌릴 수 있습니다</span>'}</td></tr>`).join('');
  $('#bDoneEmpty').hidden = done.length > 0;
}
$('#bLock').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#bLockMsg').textContent = '';
  const r = await api('/api/admin/login', { key: $('#bKey').value, who: $('#bWho').value, otp: $('#bOtp').value });
  $('#bKey').value = ''; $('#bOtp').value = '';
  if (!r.ok) { $('#bLockMsg').textContent = r.error || '열지 못했습니다.'; return; }
  setToken(r.token);
  try { sessionStorage.setItem('adminWho', r.who); } catch { /* 이번 화면에서만 */ }
  $('#bWhoName').textContent = r.who;
  await load(); // 여는 사이 들어온 의견도 보이게
  focusReview();
});
// 검토할 다음 항목의 사유 칸으로(없으면 끝내기 단추)
const focusReview = (i = 0) => { const c = [...document.querySelectorAll('#bWait .rv .in')]; (c[Math.min(i, c.length - 1)] ?? $('#bOut')).focus(); };
$('#bOut').addEventListener('click', async () => { await api('/api/admin/logout', {}); setToken(null); renderB(); $('#bKey').focus(); });
$('#tab-b').addEventListener('click', async (e) => {
  const act = e.target.dataset?.do; if (!act) return;
  const box = e.target.closest('[data-id]'), wrap = e.target.closest('.decide'), msg = wrap.querySelector('.msg');
  const why = wrap.querySelector('.in').value.trim();
  if (!why) { msg.textContent = act === 'undo' ? '되돌리는 사유를 적어 주세요.' : '검토 사유를 적어 주세요.'; return; }
  e.target.disabled = true;
  const at = [...document.querySelectorAll('#bWait .rv')].indexOf(box);
  const r = await api('/api/opinions/decide', { item: box.dataset.id, action: act, why, ...(act === 'undo' ? {} : { seen: itemOf(box.dataset.id)?.waiting }) });
  if (r.status === 401) { setToken(null); renderB(); $('#bLockMsg').textContent = '검토가 닫혔습니다. 관리자 암호로 다시 여세요.'; return; }
  if (!r.ok) { e.target.disabled = false; msg.textContent = r.error || '처리하지 못했습니다.'; return; }
  await load();
  $('#bMsg').textContent = r.note ?? '';
  focusReview(Math.max(0, at));
  renderC();
});

/* ── 기록 ── */
const TONE = { opinion: 'info', approve: 'done', reject: 'wait', undo: '', revive: 'back' };
async function renderC() {
  const k = $('#cKind').value, seq = renderC.seq = (renderC.seq ?? 0) + 1;
  const r = await api(`/api/opinions/log${k ? `?kind=${encodeURIComponent(k)}` : ''}`);
  if (!r.ok || seq !== renderC.seq) return; // 종류를 잇달아 바꾸면 마지막 것만
  if ($('#cKind').options.length === 1) for (const [v, t] of Object.entries(r.kinds)) $('#cKind').append(new Option(t, v));
  $('#cN').textContent = `${r.rows.length}건`;
  $('#cRows').innerHTML = r.rows.map((x) => `<tr><td class="c">${esc(when(x.at))}</td><td class="c"><span class="tag ${TONE[x.kind] ?? ''}">${esc(x.kindLabel)}</span></td><td>${esc(x.label)}</td><td class="c">${esc(x.who)}</td><td>${esc(x.why)}</td></tr>`).join('');
  $('#cEmpty').hidden = r.rows.length > 0;
  // 내려받기는 링크라 요청 머리를 실을 수 없다 — 기관을 주소에 적는다
  $('#cDown').href = `/api/opinions/log.csv?org=${encodeURIComponent(r.org)}${k ? `&kind=${encodeURIComponent(k)}` : ''}`;
}
$('#cKind').addEventListener('change', renderC);

/* ── 화면 고르기 ── */
function showTab(t) {
  document.querySelectorAll('.tabs button').forEach((o) => o.setAttribute('aria-selected', String(o.dataset.tab === t)));
  for (const k of ['a', 'b', 'c']) $('#tab-' + k).hidden = k !== t;
}
document.querySelectorAll('.tabs button').forEach((b, i, all) => {
  b.addEventListener('click', () => showTab(b.dataset.tab));
  b.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = all[(i + d + all.length) % all.length]; showTab(n.dataset.tab); n.focus(); });
});
async function byHash() {
  const m = location.hash.match(/^#item=([igr][0-9a-f]{12})$/);
  if (m) { showTab('a'); await pick(m[1], true); } else if (location.hash === '#log') showTab('c'); else if (location.hash === '#review') showTab('b');
}
addEventListener('hashchange', byHash);
// 서버가 2단계 인증을 켰으면 인증 앱 숫자 칸을 보인다
fetch('/api/admin').then((r) => r.json()).then((a) => { $('#bOtp').hidden = !a?.otp; }).catch(() => {});
await load();
await byHash();
renderC();
