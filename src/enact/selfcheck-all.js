/**
 * 필수 위임조례 자가진단을 우리 기관의 지금 자치법규 전체에 — 법무 부서가 기존 조례를 한꺼번에 훑어볼 후보 목록 (2026. 11. 26.)
 *
 *   node src/cli.js selfcheck-all [--org "기관"]   →  out/selfcheck/<기관>_자가진단_후보.html
 *
 * 자치법규마다 조문이 「」로 인용한 법률·시행령 가운데, 인용한 조에 “조례로 정한다”류 위임이 있는 것만 그 자치법규의 위임 근거로 본다
 * (초안 검사는 인용한 법령의 위임 조항을 모두 보지만, 이미 있는 조례는 다른 일로 인용한 법이 많아 인용한 조만 본다).
 * 판정은 초안 검사와 같은 selfCheck — 모두 ‘후보’이고 담당자가 원문을 보고 정한다. 의회 자치법규는 뺀다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { listOrgOrdinances, getOrdinance, getLaw, dotDate } from '../law/api.js';
import { getHome } from '../home.js';
import { selfCheck, ITEMS } from './selfcheck.js';
import { citedArticles, lawAbbrs } from './check.js';
import { safeFileName, compact } from '../bill/text.js';
import { kstToday } from '../config.js';
import { page } from '../report/style.js';
import { CHECKUP_CSS, CHECKUP_JS, hints } from '../report/checkup-style.js';
// 의회 자치법규 판별 — 건강검진 checkup/index.js isCouncilName과 같은 규칙(기관 이름 바로 뒤 “의회”). 무거운 검진 모듈을 불러오지 않으려고 옮겨 둠(같게 유지, test/review3-ag.test.js가 맞대 봄)
export const isCouncilName = (n) => /^[가-힣]+?(?:특별시|광역시|특별자치시|특별자치도|도|시|군|구)의회/.test(compact(n));

const DELEGATION = /(조례로\s*정(?:한다|하는|할|하여야)|조례에\s*따라|조례로\s*규정|조례로\s*위임)/;
const STATUTE = /「([^」]{2,80}?(?:법|법률|령|규정|규칙))」/g; // 「법제업무 운영규정」ㆍ「상수원관리규칙」ㆍ시행규칙도 조례에 맡긴다. 우리 기관 규칙은 isLocal로 뺀다
// 자치법규 이름 — “대전광역시 …”, “○○ 조례 시행규칙”, 기관 이름 없는 “… 규정”은 법령 조회에서 못 찾으면 그냥 넘어간다
const isLocal = (n) => /(?:규정|규칙)$/.test(n) && (/조례/.test(n) || /^[가-힣]{2,}(?:특별시|광역시|특별자치시|특별자치도|북도|남도|경기도|강원도|시|군|구)(?:\s|의회|교육청)/.test(n));
const DELETED = /^제\s*\d+\s*조(?:의\s*\d+)?\s*(?:\([^)]*\)\s*)?삭\s*제/;

/**
 * @param capture (draft, refs) — 후보가 나온 자치법규마다 판정에 쓴 자료를 그대로 넘긴다(회귀 시험 자료를 만들 때만 쓴다)
 * @returns { date, org, total, delegated, ordinances: [{ name, link, kind, items: [{ no, title, answer, found: [{ article, detail, law, lv(2 확인 필요 · 3 참고), why }] }] }], counts: { no: 자치법규 수 }, levels: { no: { 2: 줄 수, 3: 줄 수 } }, errors }
 */
export async function selfCheckAll({ home = getHome(), log = () => {}, progress = () => {}, capture = null } = {}) {
  progress('list', 0, 0);
  log(`${home.org} 자치법규 목록을 받는 중…`);
  // 의회 자치법규만 뺀다 — 기관 이름 바로 뒤 “의회”(건강검진 isCouncilName). “…협의회·심의회 조례” 같은 집행부 조례·규칙은 본다(전반검토3 안티그래비티 17)
  const list = (await listOrgOrdinances(home.org, home.sidoKey)).filter((o) => !isCouncilName(o.name));
  const lawCache = new Map();
  const lawOf = async (name) => {
    if (!lawCache.has(name)) { try { lawCache.set(name, await getLaw(name)); } catch { lawCache.set(name, null); } }
    return lawCache.get(name);
  };
  const out = [], errors = [], counts = {}, levels = {};
  let delegated = 0;
  progress('check', 0, list.length);
  for (const [i, it] of list.entries()) {
    // 화면 진행 막대 — 몇 번째 자치법규를 보는지(판정에는 쓰지 않는다)
    if (i % 5 === 0) progress('check', i, list.length);
    // 받아 둔 자료로 돌 때는 조회가 메모리 안에서 끝나 서버가 화면 요청(진행 확인)에 답하지 못한다 — 가끔 양보한다(건강검진과 같은 방식)
    if (i % 10 === 9) await new Promise((r) => setImmediate(r));
    if ((i + 1) % 100 === 0) log(`  ${i + 1}/${list.length}건`);
    let o;
    try { o = await getOrdinance(it.mst); } catch (e) { errors.push(`${it.name}: ${e.message}`); continue; }
    const all = o.articles.map((a) => a.text).join('\n');
    const abbrs = lawAbbrs(all);
    const laws = [];
    for (const name of new Set([...all.matchAll(STATUTE)].map((m) => m[1].replace(/\s+/g, ' ').trim()))) {
      if (isLocal(name)) continue;
      const law = await lawOf(name);
      if (!law) continue;
      const cited = citedArticles(all, name, abbrs);
      const provisions = law.articles.filter((a) => cited.has(a.label)).map((a) => ({ label: a.label, title: a.title, text: a.text, delegation: a.text.split('\n').filter((l) => DELEGATION.test(l)) }));
      if (provisions.some((p) => p.delegation.length)) laws.push({ name: law.name, provisions });
    }
    if (!laws.length) continue;
    delegated++;
    const draft = { title: o.name, articles: o.articles.map((a) => ({ jo: a.jo, joSub: a.joSub, title: a.title, text: a.text, deleted: DELETED.test(a.text) })) };
    const refs = { home: home.org, laws, existing: true };
    const r = selfCheck(draft, refs);
    // 고칠 것(ok === false)과 4번 후보(같은 문장)만 — 담당자 확인(null)은 목록에 넣지 않는다
    // 참고로 둔 줄(lv 3)만 남은 항목도 넣는다 — 후보는 지우지 않는다
    const items = r.items.filter((x) => x.ok === false || x.found.length).map((x) => ({ no: x.no, title: x.title, answer: x.answer, found: x.found }));
    if (!items.length) continue;
    capture?.(draft, refs);
    for (const x of items) counts[x.no] = (counts[x.no] ?? 0) + 1;
    for (const x of items) for (const f of x.found.length ? x.found : [{}]) { const lv = f.lv === 3 ? 3 : 2; (levels[x.no] ??= { 2: 0, 3: 0 })[lv]++; }
    out.push({ name: o.name, link: o.link, kind: o.kind, items });
  }
  progress('check', list.length, list.length);
  out.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  return { date: kstToday(), org: home.org, total: list.length, delegated, ordinances: out, counts, levels, errors };
}

const h = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * 판정 문장(found.detail)을 보여 줄 때만 나눈다 — 문구는 그대로 두고 어디서 끊을지만 정한다(판정 쪽 selfcheck.js 는 건드리지 않는다).
 *   “조례 문장” — 무엇이 문제인지. 이렇게 하세요.        (3·4·6·7-1·7-2번)
 *   무엇이 문제인지 — 이렇게 하세요.                      (1번)
 *   무엇이 문제인지: “법령 문장” — 이렇게 하세요.          (2번)
 * @returns { main 무엇이 문제인지, quote 조례 문장, lawQuote 법령 문장, how 이렇게 하세요 } — 없는 것은 빈 문자열
 */
export function splitDetail(detail) {
  const d = String(detail ?? '');
  let main = d, quote = '', lawQuote = '', how = '';
  const q = d.startsWith('“') ? d.indexOf('” — ') : -1;
  if (q > 0) {
    quote = d.slice(0, q + 1); main = d.slice(q + 4);
    // 끝 문장이 “…세요.”면 그것이 고치는 방법
    const cut = /세요\.$/.test(main) ? main.lastIndexOf('다. ') : -1;
    if (cut > 0) { how = main.slice(cut + 3); main = main.slice(0, cut + 2); }
  } else {
    const i = d.indexOf(' — ');
    if (i > 0) { main = d.slice(0, i); how = d.slice(i + 3); }
    const c = main.match(/^([^“]*): (“[\s\S]*”)$/);
    if (c) { main = c[1]; lawQuote = c[2]; }
  }
  return { main, quote, lawQuote, how };
}

// 건강검진 결과 화면과 같은 모양(checkup-style.js)에 이 보고서만의 칸 너비·요약표를 더한다
const SC_CSS = `
.sc-sum{display:grid;grid-template-columns:repeat(4,1fr);margin:-1px 0 0;border:1px solid var(--line);background:#fff}
.sc-h{grid-column:1/-1;display:flex;align-items:center;min-height:26px;padding:0 12px;background:var(--head);border-bottom:1px solid var(--line-weak);font-size:12.5px;font-weight:700;color:var(--fg-head)}
.sc-cell{display:flex;min-width:0;align-items:baseline;gap:4px;min-height:30px;padding:4px 12px;appearance:none;border:0;border-right:1px solid var(--line-weak);border-bottom:1px solid var(--line-weak);margin:0 -1px -1px 0;border-radius:0;background:#fff;color:var(--fg-head);font:inherit;font-size:12.5px;text-align:left;white-space:nowrap;cursor:pointer}
.sc-sum{overflow:hidden}
.sc-cell b{margin-left:auto;padding-left:10px;font-size:16px;color:var(--navy);font-variant-numeric:tabular-nums}
.sc-cell small{font-size:12px;color:var(--sub)}
.sc-cell:hover{background:var(--hover);color:var(--navy)}
.sc-cell[aria-pressed=true]{background:var(--blue-bg);box-shadow:inset 0 -2px 0 var(--accent);color:var(--navy)}
.sc-cell:disabled{cursor:default;background:#fff;color:var(--sub)}.sc-cell:disabled b{color:var(--sub);font-weight:400}
.toolbar label{order:0;font-size:12.5px;color:var(--fg-head)}
section.sc-list{margin-top:8px}
@media screen{
.ck .glist.sc{--cols:44px minmax(180px,2fr) minmax(84px,.9fr) 176px minmax(200px,3fr)}
body.p-open .glist.sc{--cols:40px minmax(120px,2fr) minmax(64px,.8fr) 170px minmax(110px,2fr)}
body.p-fold .glist.sc{--cols:34px minmax(0,1fr) 166px}
}
@media screen and (max-width:899px){.ck .glist.sc,body.p-open .glist.sc{--cols:34px minmax(0,1fr) 166px}.sc-sum{grid-template-columns:repeat(2,1fr)}}
@media screen and (max-width:440px){.sc-sum{grid-template-columns:1fr}}
@media screen and (min-width:900px){body.p-open .sc-sum{grid-template-columns:repeat(2,1fr)}body.p-fold .sc-sum{grid-template-columns:1fr}}
@media print{.sc-sum{margin-top:8px}.sc-cell[aria-pressed=true]{background:#fff;box-shadow:none}}
`;
// 점검 항목으로 거르기 — 요약표 칸을 눌러도 같은 거르기. 거른 채 인쇄하면 종이 머리에 남긴다
const SC_JS = `
(() => {
  const sel = document.getElementById('item'), box = document.getElementById('q'), hideRef = document.getElementById('hideRef'); if (!sel) return;
  const norm = (t) => t.toLowerCase().replace(/\\s+/g, ' ').trim();
  const textOf = (c) => (c._t ??= norm(c.textContent));
  const cards = [...document.querySelectorAll('.glist > .card')], cells = [...document.querySelectorAll('.sc-cell')];
  const apply = () => {
    const v = sel.value, q = norm(box?.value ?? ''), words = q ? q.split(' ') : [], hide = !!hideRef?.checked; let n = 0;
    for (const c of cards) { c.hidden = (!!v && c.dataset.no !== v) || (hide && c.dataset.lv === '3') || (words.length > 0 && !words.every((w) => textOf(c).includes(w))); if (!c.hidden) n++; }
    document.getElementById('shown').textContent = v || q || hide ? n + '줄' : '';
    document.getElementById('none').hidden = n > 0;
    for (const b of cells) b.setAttribute('aria-pressed', String(!!v && b.dataset.no === v));
    const fn = document.getElementById('filterNote');
    fn.hidden = !(v || q || hide); fn.textContent = v || q || hide ? '거른 결과만 실었습니다 — ' + [q && '찾기: “' + box.value.trim() + '”', v && '점검 항목: ' + sel.options[sel.selectedIndex].text, hide && '참고 감춤'].filter(Boolean).join(' · ') + ' (' + n + '줄)' : '';
  };
  sel.addEventListener('change', apply); hideRef?.addEventListener('change', apply);
  let timer = 0;
  const search = () => { clearTimeout(timer); apply(); document.dispatchEvent(new Event('change')); };
  box?.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 150); });
  box?.addEventListener('search', search);
  box?.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box.value) { e.preventDefault(); e.stopPropagation(); box.value = ''; search(); } else if (e.key === 'Enter') { e.preventDefault(); search(); } });
  for (const b of cells) b.addEventListener('click', () => { sel.value = sel.value === b.dataset.no ? '' : b.dataset.no; sel.dispatchEvent(new Event('change', { bubbles: true })); });
  // ‘참고’는 처음에 감춰 둔다 — 담당자는 ‘확인 필요’만 보면 된다. 단추를 끄면 다 보인다(지우지 않음, 2026. 12. 4. 사용자 결정)
  if (hideRef?.checked) apply();
})();`;

/** 후보 목록 보고서 (한 장짜리 HTML) — 건강검진 결과 화면과 같은 목록 + 오른쪽 상세 패널 */
export function renderSelfCheckAll(r) {
  const order = ITEMS.map((x) => x.no);
  // 5번(위임받지 않은 내용)도 selfcheck.js가 후보를 채우므로 요약표·거르기에 넣는다 — 목록과 숫자를 맞춘다(전반검토3 안티그래비티 17). 8칸 = 4×2
  const shown = order;
  const titleOf = (no) => ITEMS.find((x) => x.no === no)?.title ?? '';
  // 예전 결과(levels 없음)는 줄을 세어 만든다 — 등급이 없던 줄은 ‘확인 필요’
  const levels = r.levels ?? r.ordinances.reduce((m, o) => { for (const x of o.items) for (const f of x.found.length ? x.found : [{}]) (m[x.no] ??= { 2: 0, 3: 0 })[f.lv === 3 ? 3 : 2]++; return m; }, {});
  const lvN = (no, lv) => levels[no]?.[lv] ?? 0;
  const cell = (no) => `<button type="button" class="sc-cell" data-no="${h(no)}" aria-pressed="false"${r.counts[no] ? '' : ' disabled'}>${h(no)}. ${h(titleOf(no))} <b>${lvN(no, 2)}</b><small>건${lvN(no, 3) ? ` · 참고 ${lvN(no, 3)}` : ''}</small></button>`;
  let n = 0;
  const row = (o, x, f) => {
    const s = splitDetail(f.detail);
    const [, jo = '', joTitle = ''] = String(f.article ?? '').match(/^([^(]*)(\(.*\))?$/) ?? [];
    const lv = f.lv === 3 ? 3 : 2;
    return `<article class="card${lv === 2 ? ' needs' : ''}" data-no="${h(x.no)}" data-lv="${lv}">
  <header><span class="hd"><span class="no" aria-label="${++n}번째">${n}</span><a${o.link ? ` href="${h(o.link)}" target="_blank" rel="noopener"` : ''}><span class="name">${h(o.name)}</span></a></span>${jo ? ` <b>${h(jo.trim())}</b>` : ''}${joTitle ? `<span class="sub">${h(joTitle)}</span>` : ''}${lv === 3 ? '<span class="tag lvm ref">참고</span>' : '<span class="tag lvm chk">확인 필요</span>'}</header>
  <p class="state"><span class="sc-no">${h(x.no)}. ${h(x.title)}</span>${h(s.main)}</p>
  ${s.quote ? `<p class="quote" data-label="조례 문장">${h(s.quote)}</p>` : ''}${s.lawQuote ? `<p class="quote" data-label="법령 문장">${h(s.lawQuote)}</p>` : ''}
  ${s.how ? `<p class="fix-how"><b>이렇게 하세요</b>${h(s.how)}</p>` : ''}
</article>`;
  };
  // ‘확인 필요’를 먼저, ‘참고’를 뒤에 — 그 안에서는 자치법규 이름 차례
  const flat = r.ordinances.flatMap((o) => [...o.items].sort((a, b) => order.indexOf(a.no) - order.indexOf(b.no)).flatMap((x) => (x.found.length ? x.found : [{ article: null, detail: '' }]).map((f) => ({ o, x, f }))));
  const rows = [...flat.filter((y) => y.f.lv !== 3), ...flat.filter((y) => y.f.lv === 3)].map((y) => row(y.o, y.x, y.f)).join('');
  const refN = flat.filter((y) => y.f.lv === 3).length;
  const lead = `${h(dotDate(r.date))} · 자치법규 ${r.total.toLocaleString()}건(의회 것 제외) 가운데 인용한 법령 조에 조례 위임이 있는 ${r.delegated.toLocaleString()}건을 보고, 후보가 나온 ${r.ordinances.length}건을 적었습니다.`;
  // 기준 출처(대전 배포 서식)는 메모 안에만 — 다른 기관도 쓰는 화면이라 보이는 줄에는 기관 이름을 넣지 않는다
  const source = '대전광역시 법무담당관-2411(2026. 10. 24.) 「필수 위임조례 자가진단 체크리스트」';
  const note = `필수 위임조례 자가진단 기준의 항목을 규칙으로 맞대 본 <b>후보</b>입니다. 법령이 따로 허용했거나 일부러 그렇게 쓴 경우가 있을 수 있으니 원문을 열어 확인하세요. 4번(상위법 문장을 그대로 옮김)은 판정 없이 보여만 드리고, 5번(위임받지 않은 내용)은 규칙으로 가르기 어려워 대부분 ‘참고’로 두었습니다. 줄마다 <b>확인 필요</b> 또는 <b>참고</b>가 붙습니다. ‘참고’는 정의에서 용어만 빌린 법, 목적 조에 이미 밝힌 근거, 골자는 조례에 두고 세부만 규칙에 맡긴 문장처럼 대체로 괜찮아 보이는 까닭이 있는 줄입니다. 지우지 않고 까닭과 함께 뒤쪽에 둡니다.`;
  const body = `<style>${CHECKUP_CSS}${SC_CSS}</style><script>document.documentElement.classList.add('ck')</script><p class="eyebrow">${h(r.org)} · ${h(dotDate(r.date))}</p>
<h1>${h(r.org)} 필수 위임조례 자가진단 — 후보 목록</h1>
<div class="counts"><div><span>살펴본 자치법규 (의회 것 제외)</span><b><span class="n">${r.total.toLocaleString()}</span>건</b></div><div><span>조례 위임이 있는 법령 조를 인용한 것</span><b><span class="n">${r.delegated.toLocaleString()}</span>건</b></div><div><span>후보가 나온 자치법규</span><b><span class="n">${r.ordinances.length.toLocaleString()}</span>건</b></div></div>
<p class="print-only filter-note" id="filterNote" hidden></p>
<div class="sc-sum" role="group" aria-label="점검 항목별 후보 — 누르면 그 항목만 봅니다"><span class="sc-h">점검 항목별 ‘확인 필요’ 줄 수 (참고는 작은 글씨로 따로)</span>${shown.map(cell).join('')}</div>
${hints([
    ['what', '필수 위임조례 자가진단 기준별로 나눠 본 점검 <b>후보</b>입니다 — 규칙으로만 봄(AI 쓰지 않음), 원문을 열어 확인하세요', '후보 목록 설명', `<p>${note}</p><p><b>기준 출처</b> ${h(source)}</p>`],
    ['scope', '인용한 법령 조에 조례 위임이 있는 자치법규만 봤습니다', '살펴본 범위', `<p>${lead}</p>`],
  ])}
<div class="toolbar" role="group" aria-label="거르기"><label for="item">점검 항목</label><select id="item"><option value="">모든 항목</option>${shown.filter((no) => r.counts[no]).map((no) => `<option value="${h(no)}">${h(no)}. ${h(titleOf(no))}</option>`).join('')}</select><input type="search" id="q" class="q" placeholder="찾기 — 조례 이름·조·문장·점검 내용" aria-label="찾기 (조례 이름, 조, 조례 문장, 점검 내용)" autocomplete="off" spellcheck="false">${refN ? `<label class="chip toggle"><input type="checkbox" id="hideRef" checked> 참고 ${refN}줄 감추기</label>` : ''}<span class="count" id="shown" aria-live="polite"></span></div>
<section class="sc-list">${rows ? `<div class="glist nodept sc" data-title="자가진단 후보" data-l-kind="점검 항목" data-l-state="무엇이 문제인지"><div class="ghead" aria-hidden="true"><span>번호</span><span>자치법규</span><span>조</span><span>등급</span><span>점검 항목 · 무엇이 문제인지</span></div>${rows}</div>` : '<p class="ok-line">후보가 나온 자치법규가 없습니다.</p>'}</section>
<p class="empty-note" id="none" aria-live="polite" hidden>이 조건에 맞는 항목이 없습니다.</p>
${r.errors.length ? `<p class="sub">읽지 못한 자치법규 ${r.errors.length}건: ${h(r.errors.slice(0, 5).join(' / '))}${r.errors.length > 5 ? ' …' : ''}</p>` : ''}`;
  return page(`${r.org} 필수 위임조례 자가진단 후보`, body, `${SC_JS}${CHECKUP_JS}`);
}

/** 명령줄 — 보고서 파일을 쓰고 경로를 돌려준다 */
export async function runSelfCheckAll({ home = getHome(), outDir = 'out/selfcheck', log = () => {}, progress = () => {} } = {}) {
  const r = await selfCheckAll({ home, log, progress });
  progress('report', 0, 0);
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `${safeFileName(home.org)}_자가진단_후보.html`);
  fs.writeFileSync(file, renderSelfCheckAll(r));
  return { result: r, file };
}
