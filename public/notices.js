/* 입법예고 모아보기 화면 — 서버의 /api/notices로 거르고, 같은 조건의 구독 주소(/notices.rss)·달력(/notices.ics)을 만든다 (src/law/notices.js) */
(() => {
  const $ = (id) => document.getElementById(id);
  const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const dot = (s) => (s ? s.split('-').map((v, i) => (i ? +v : v)).join('. ') + '.' : '');
  // 고른 조건은 주소 뒤(?sido=…)에도 남긴다 — 주소를 그대로 나눠 줄 수 있게
  const start = new URLSearchParams(location.search);
  const st = { sido: start.get('sido') ?? '', sigungu: start.get('sigungu') ?? '', q: start.get('q') ?? '', status: start.get('status') ?? 'open', kind: start.get('kind') ?? '', same: start.get('same') ?? '', except: start.get('except') ?? '' };
  if (st.status === 'all') st.status = '';
  // 주소에 틀린 값이 있으면 버린다 — 칩은 하나도 안 눌렸는데 0건으로 보이지 않게
  const chipOf = (k) => [...document.querySelectorAll('.chips button')].map((b) => b.dataset[k]).filter(Boolean);
  if (st.status && !chipOf('status').includes(st.status)) st.status = 'open';
  if (st.kind && !chipOf('kind').includes(st.kind)) st.kind = '';
  let places = {};

  const params = () => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(st)) if (v && !(k === 'status' && v === 'open')) p.set(k, v); if (!st.status) p.set('status', 'all'); return p; };
  function fillSigungu() {
    const sel = $('sigungu');
    const names = places[st.sido] ?? [];
    sel.innerHTML = '<option value="">전체</option>' + (st.sido ? '<option value="본청">본청만</option>' : '') + names.map((n) => `<option>${h(n)}</option>`).join('');
    sel.disabled = !st.sido;
    if (![...sel.options].some((o) => o.value === st.sigungu)) st.sigungu = '';
    sel.value = st.sigungu;
  }
  function chips() {
    for (const b of document.querySelectorAll('.chips button')) b.setAttribute('aria-pressed', String(b.dataset.status ? st.status === b.dataset.status : st.kind === b.dataset.kind));
  }
  let seq = 0;
  async function load() {
    const mine = ++seq;
    const p = params();
    // 안에 띄운 화면은 주소 뒤 embed 표시를 지키고, 구독 주소(RSS)·달력에는 넣지 않는다
    const shown = new URLSearchParams(p); if (document.documentElement.classList.contains('embed')) shown.set('embed', '1');
    history.replaceState(null, '', shown.toString() ? `?${shown}` : location.pathname);
    $('ics').href = `/notices.ics${p.toString() ? `?${p}` : ''}`;
    let data;
    try { data = await (await fetch(`/api/notices?${p}`)).json(); } catch { data = { error: '불러오지 못했습니다' }; }
    if (mine !== seq) return; // 받는 사이 조건을 바꿨으면 버린다
    if (data.error) { $('count').textContent = data.error; $('list').innerHTML = ''; $('empty').hidden = true; return; }
    if (!Object.keys(places).length && data.places) {
      places = data.places;
      $('sido').innerHTML = '<option value="">전국</option>' + Object.keys(places).map((k) => `<option>${h(k)}</option>`).join('');
      if (st.sido && !Object.hasOwn(places, st.sido)) { st.sido = ''; st.sigungu = ''; fillSigungu(); load(); return; }
      $('sido').value = st.sido;
      fillSigungu();
    }
    $('updated').textContent = data.updated
      ? `전국 지자체의 조례·규칙 입법예고를 매일 새벽 모읍니다. 마지막으로 모은 때: ${new Date(data.updated).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })} · 자료: 자치법규정보시스템(ELIS)`
      : '전국 지자체의 조례·규칙 입법예고를 매일 새벽 모읍니다.';
    const list = data.list ?? [];
    $('same').hidden = !st.same;
    if (st.same) $('sameName').textContent = st.same + (st.except ? ` (${st.except} 것은 뺌)` : '');
    $('count').textContent = `${list.length.toLocaleString()}건${data.more ? ' (앞의 300건만 보입니다. 조건을 좁혀 보세요)' : ''}`;
    $('empty').hidden = list.length > 0;
    $('empty').textContent = data.updated ? '조건에 맞는 입법예고가 없습니다. 조건을 넓혀 보세요.' : data.off ? '이 서버는 입법예고를 스스로 모으지 않게 되어 있고, 모아 둔 것도 없습니다.' : '아직 모은 입법예고가 없습니다. 서버가 처음 켜지면 몇 분 안에 모읍니다.';
    $('ics').hidden = !list.length;
    $('list').innerHTML = list.map((x) => {
      const none = x.dday == null; // 공고일이 비어 마감일을 셀 수 없는 줄
      const cls = none || x.dday < 0 ? '' : x.dday <= 3 ? ' r' : x.dday <= 9 ? ' o' : '';
      const dd = none ? '마감일 미상' : x.dday < 0 ? '마감' : x.dday === 0 ? '오늘' : `D-${x.dday}`;
      return `<li><span class="dd${cls}">${dd}</span><div><div class="t"><a href="${h(x.url)}" target="_blank" rel="noopener">${h(x.title)}</a></div>`
        + `<div class="m">${h(x.org)} · 공고 ${x.noticedAt ? h(dot(x.noticedAt)) : '미상'} · 의견 마감 ${none ? '원문 확인' : h(dot(x.deadline))}${x.estimated && !none ? ' <span class="est">추정</span>' : ''}${x.dept ? ` · ${h(x.dept)}` : ''}</div></div></li>`;
    }).join('');
  }

  $('sido').addEventListener('change', (e) => { st.sido = e.target.value; st.sigungu = ''; fillSigungu(); load(); });
  $('sigungu').addEventListener('change', (e) => { st.sigungu = e.target.value; load(); });
  let timer;
  $('q').value = st.q;
  $('q').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => { st.q = e.target.value.trim(); load(); }, 300); });
  for (const b of document.querySelectorAll('.chips button')) {
    b.addEventListener('click', () => {
      if (b.dataset.status) st.status = st.status === b.dataset.status ? '' : b.dataset.status;
      else st.kind = st.kind === b.dataset.kind ? '' : b.dataset.kind;
      chips(); load();
    });
  }
  $('rss').addEventListener('click', async () => {
    const p = params();
    const url = `${location.origin}/notices.rss${p.toString() ? `?${p}` : ''}`;
    try { await navigator.clipboard.writeText(url); $('rss').textContent = '복사했습니다'; }
    catch { window.prompt('이 주소를 복사해 구독 앱에 붙여 넣으세요', url); }
    setTimeout(() => { $('rss').textContent = '새 예고 구독 주소 복사'; }, 2000);
  });
  $('sameOff').addEventListener('click', () => { st.same = ''; st.except = ''; load(); });
  chips();
  load();
})();
