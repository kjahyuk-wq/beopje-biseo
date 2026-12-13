/* 결과 사이트 화면 — 첫 화면(지자체 고르기)과 기관 화면. 기관 자료(data/<번호>.json)는 고를 때만 받는다.
   기관 화면의 칸·종류·조례·항목은 보고서와 같은 코드(CKV = src/report/checkup-items-view.js)로 그린다.
   주소: #/ (첫 화면), #/o/<기관 번호> (기관 화면). #대전광역시 처럼 이름을 적어도 찾아간다. */
(() => {
  const B = JSON.parse(document.getElementById('boot').textContent);
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (n) => Number(n || 0).toLocaleString('ko-KR');
  const dot = (d) => (d ? String(d).split('-').map(Number).join('. ') + '.' : '');
  const norm = (s) => String(s ?? '').replace(/[\s·ㆍ]/g, '').toLowerCase();
  const ORGS = B.orgs.map(([id, name, top]) => ({ id, name, top: !!top, sido: name.split(' ')[0], short: name.includes(' ') ? name.slice(name.indexOf(' ') + 1) : name }));
  const byId = new Map(ORGS.map((o) => [o.id, o]));
  const TITLE = document.title;
  CKV.itemsScript(B.tags); // 항목의 ‘자세히’, 꼬리표 옆 ? 도움말 (보고서와 같은 것)

  // ── 첫 화면: 시·도 → 시·군·구, 이름 찾기 ─────────────────────
  const sido = $('#sido'), sgg = $('#sigungu'), go = $('#go'), q = $('#q'), found = $('#found');
  sido.insertAdjacentHTML('beforeend', B.sidos.map((s) => `<option>${esc(s)}</option>`).join(''));
  sido.addEventListener('change', () => {
    const list = ORGS.filter((o) => o.sido === sido.value);
    const top = list.find((o) => o.top), rest = list.filter((o) => !o.top);
    sgg.innerHTML = !sido.value ? '<option value="">먼저 시·도를 고르세요</option>'
      : (top ? `<option value="${top.id}">본청 (${esc(top.name)})</option>` : '<option value="">시·군·구를 고르세요</option>') + rest.map((o) => `<option value="${o.id}">${esc(o.short)}</option>`).join('');
    sgg.disabled = !sido.value;
    go.disabled = !sgg.value;
  });
  sgg.addEventListener('change', () => { go.disabled = !sgg.value; });
  $('#pickForm').addEventListener('submit', (e) => { e.preventDefault(); if (sgg.value) location.hash = `#/o/${sgg.value}`; });
  q.addEventListener('input', () => {
    const k = norm(q.value);
    if (k.length < 2) { found.innerHTML = ''; return; }
    const hit = ORGS.filter((o) => norm(o.name).includes(k));
    found.innerHTML = hit.length
      ? hit.slice(0, 8).map((o) => `<li><a href="#/o/${o.id}">${esc(o.name)}</a></li>`).join('') + (hit.length > 8 ? `<li class="none">${hit.length - 8}곳이 더 있습니다. 이름을 조금 더 적어 주세요.</li>` : '')
      : '<li class="none">그 이름의 지자체를 찾지 못했습니다. 시·군·구 이름만 적어 보세요.</li>';
  });

  // ── 기관 화면 ───────────────────────────────────────────────
  /** 조각 → 보고서 그리기 코드가 받는 꼴(bucketGroups 결과와 같은 모양) */
  const toBuckets = (d) => d.buckets.map((b) => ({
    bucket: b.b, groups: new Array(b.g),
    kinds: b.kinds.map((k) => ({ ...k, groups: k.groups.map((g) => ({ ...g, items: g.items.map((x) => ({ ...x, group: { link: g.link } })) })) })),
  }));

  function renderOrg(d) {
    const c = d.counts, buckets = toBuckets(d);
    // 주로 쓴 날과 다른 날이 섞였으면 그 범위만 (보고서와 같게)
    const { main, from, to } = d.data;
    const others = from !== to ? ` (일부 ${from === main ? dot(to) : to === main ? dot(from) : `${dot(from)} ~ ${dot(to)}`})` : '';
    const notes = [
      ...(d.partial ? ['이 지자체는 법제처 자치법규 자료가 아직 다 옮겨지지 않았을 수 있습니다. “없는 자치법규 이름”은 참고로 보세요.'] : []),
      ...(d.truncated ? [`자치법규 목록이 너무 커서 ${num(d.truncated.read)}/${num(d.truncated.total)}건까지만 봤습니다.`] : []),
    ];
    const any = c.total + c[4].n;
    $('#org').innerHTML = `<a class="back" href="#/">다른 지자체 고르기</a>
<div class="org-head"><h1 id="orgTitle" tabindex="-1">${esc(d.org)} 조례 건강검진</h1><button type="button" id="copy">링크 복사</button></div>
<p class="sub">법제처 자료 ${dot(main)} 기준${others} · 자치법규 ${num(d.ordinances)}건${d.dirs ? `, 훈령·예규 ${num(d.dirs)}건` : ''}을 현행 법령과 맞대 봄</p>
${notes.map((t) => `<p class="callout">${esc(t)}</p>`).join('')}
${CKV.summaryHtml(c, buckets)}
<p class="first3">${c.total ? (c[1].n ? '먼저 빨간 칸부터 보세요.' : '고쳐야 할 것은 나오지 않았습니다.') : '손볼 곳은 나오지 않았습니다.'}<small>실제로 고칠지는 담당 부서가 원문을 보고 판단합니다.</small></p>
${any ? `<div class="tools3" role="search"><input type="search" id="oq" placeholder="조례 이름, 조 번호, 낱말로 찾기" aria-label="찾기 (자치법규 이름, 조, 법령 이름, 조례 문장)" autocomplete="off" spellcheck="false"><span class="count" id="shown" aria-live="polite"></span></div>` : ''}
<div id="buckets">${CKV.bucketsHtml(buckets, { tags: B.tags, counts: c })}</div>`;
    window.ckPanel?.refresh(); // 항목을 새로 그렸으니 표 머리 줄과 패널을 다시 맞춘다(src/report/checkup-items-panel.js)
    if (any) { let t; $('#oq').addEventListener('input', () => { clearTimeout(t); t = setTimeout(filter, 150); }); }
    $('#copy').addEventListener('click', async (e) => {
      const b = e.currentTarget, url = location.href;
      try { await navigator.clipboard.writeText(url); b.textContent = '복사했습니다'; } catch { prompt('아래 주소를 복사하세요', url); }
    });
  }

  /** 찾기 — 맞는 항목만 남기고, 그것이 든 조례·종류·칸을 펼친다. 칸 숫자는 그대로 둔다 */
  function filter() {
    const k = norm($('#oq').value);
    let shown = 0;
    for (const bk of document.querySelectorAll('#buckets .bk')) {
      let inB = 0;
      for (const o of bk.querySelectorAll('.ord')) {
        const name = norm(o.querySelector('.o-name')?.textContent);
        let inO = 0;
        for (const it of o.querySelectorAll('.it')) { const hit = !k || name.includes(k) || norm(it.textContent).includes(k); it.hidden = !hit; if (hit) inO++; }
        o.hidden = !inO; inB += inO;
        if (k && inO) o.open = true;
      }
      for (const kd of bk.querySelectorAll('.kd')) { const vis = kd.querySelector('.ord:not([hidden])'); kd.hidden = !vis; if (k && vis) kd.open = true; }
      if (k && inB) bk.querySelector('.bk-d').open = true;
      const none = bk.querySelector('.b-none');
      if (none) { none.hidden = !k || inB > 0; none.textContent = '찾는 말이 들어간 것이 이 칸에는 없습니다.'; }
      shown += inB;
    }
    $('#shown').textContent = k ? `찾은 항목 ${num(shown)}개` : '';
  }

  // 요약 칸·종류를 누르면 그 자리로 (주소창 #는 화면 주소로 쓰므로 바꾸지 않는다)
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('#org a[href^="#b"]');
    if (!a) return;
    const el = document.getElementById(a.getAttribute('href').slice(1));
    if (!el) return;
    e.preventDefault();
    for (let p = el; p; p = p.parentElement?.closest('details')) if (p.tagName === 'DETAILS') p.open = true;
    el.querySelector(':scope > details')?.setAttribute('open', '');
    el.scrollIntoView({ block: 'start' });
  });

  // ── 주소에 따라 화면 바꾸기 ─────────────────────────────────
  async function route() {
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    const o = byId.get(h.replace(/^o\//, '')) ?? (h ? ORGS.find((x) => x.name === h.replace(/_/g, ' ')) : null);
    const home = $('#home'), org = $('#org');
    if (!o) { home.hidden = false; org.hidden = true; document.title = TITLE; if (h) scrollTo(0, 0); return; }
    home.hidden = true; org.hidden = false;
    document.title = `${o.name} 조례 건강검진 — 법제비서`;
    org.innerHTML = `<a class="back" href="#/">다른 지자체 고르기</a><h1>${esc(o.name)} 조례 건강검진</h1><p class="sub" role="status">불러오는 중입니다.</p>`;
    scrollTo(0, 0);
    try {
      const res = await fetch(`data/${o.id}.json`);
      if (!res.ok) throw new Error(res.status);
      const d = await res.json();
      if (location.hash.includes(o.id) || decodeURIComponent(location.hash).includes(o.name)) { renderOrg(d); $('#orgTitle').focus({ preventScroll: true }); }
    } catch {
      org.innerHTML = `<a class="back" href="#/">다른 지자체 고르기</a><h1>${esc(o.name)} 조례 건강검진</h1><p class="callout" role="alert">자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>`;
    }
  }
  addEventListener('hashchange', route);
  route();
})();
