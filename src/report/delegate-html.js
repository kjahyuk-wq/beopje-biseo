/**
 * 위임조례 만들기 도우미 — 화면 조각과 보고서(설계 1.2 네 칸)
 *
 *   kitHtml(kit, { app })   네 칸 HTML 조각. 화면(public/app.js)은 서버가 만든 이 조각을 그대로 넣고 단추만 잇는다(app: true면 단추를 그림)
 *   renderKitReport(kit)    보고서 한 장(작업 결과·명령줄). 단추 없이 네 칸과 출처
 *   KIT_CSS                 보고서에 넣는 모양. 화면은 public/ehojo.css의 dk- 묶음(같은 모양)을 쓴다
 *
 * 칸마다 한 줄 요약을 먼저 두고 나머지는 ‘자세히’로 접는다. 우리 몫이 아닌 것, 맡긴 것으로 보지 않은 것, 이름만 닮은 조례는
 * 지우지 않고 접어 둔다(놓침 금지). 확인 표시는 노란 바탕(mark). 이 파일은 판정을 하지 않고 받은 결과를 그리기만 한다.
 */
import { eulReul, euroRo } from '../ordinance/josa.js';
import { h, REPORT_TOKENS, REPORT_UNIFY, PRINT_OPEN } from './style.js';

const TONE = { must: 'r', cond: 'a', may: 'b', named: '', notOurs: '', ref: '' };
const COVER_TONE = { 담음: 'g', 확인: 'a', 빠짐: 'r' };
const TIER_WHY = { 가: '맡긴 그 조를 직접 인용함', 나: '같은 법을 인용함(맡긴 조는 아님)', 다: '이름만 비슷함' };
const clip = (s, n = 90) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const dot = (d) => { const m = String(d ?? '').match(/^(\d{4})-?(\d{2})-?(\d{2})/); return m ? `${m[1]}. ${+m[2]}. ${+m[3]}.` : ''; };
const shortLaw = (law, base) => (law === base ? '' : law.startsWith(base) ? law.slice(base.length).trim() : `「${law}」`);

/** 글에 확인 표시(노란 바탕) — marks의 where와 빈 자리(○○)를 찾아 감싼다. 겹치면 앞의 것 */
export function markText(text, marks = []) {
  const t = String(text ?? '');
  const spans = [];
  for (const m of marks) {
    const w = String(m.where ?? '');
    if (!w || w.length > 80) continue;
    let i = t.indexOf(w);
    while (i >= 0) { spans.push([i, i + w.length, `${m.kind}: ${m.why ?? ''}${m.values?.length ? ` (다른 지자체: ${m.values.join(', ')})` : ''}`]); i = t.indexOf(w, i + w.length); }
  }
  for (const m of t.matchAll(/[○◯]+[가-힣○]*/g)) spans.push([m.index, m.index + m[0].length, '빈 자리: 담당자가 채울 곳입니다.']);
  spans.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  // 다른 지자체 조문은 항이 한 줄로 붙어 오기도 한다 — 화면에서만 ②부터 줄을 바꿔 읽기 쉽게(글은 그대로). 글 조각에만 적용(title 속성은 건드리지 않음)
  const seg = (x) => h(x).replace(/\n/g, '<br>').replace(/(?<!^|<br>)\s*([②-⑳])/g, '<br>$1');
  let out = '', at = 0;
  for (const [s, e, why] of spans) {
    if (s < at) continue;
    out += seg(t.slice(at, s)) + `<mark class="dk-mk" title="${h(why)}">${seg(t.slice(s, e))}</mark>`;
    at = e;
  }
  return out + seg(t.slice(at));
}

function itemRow(x, base, { app }) {
  const where = `${shortLaw(x.law, base)} ${x.at}`.trim();
  const what = x.parts?.length ? `${x.parts.join(', ')}${x.more ? ' 등' : ''}` : clip(x.sentence, 60);
  const tags = [`<span class="chg-tag ${TONE[x.kind] ?? ''}">${h(x.kindLabel ?? x.kind)}</span>`, x.duty ? '<span class="chg-tag a">의무 안내</span>' : '', x.unsure ? '<span class="chg-tag a">확인</span>' : ''].join(' ');
  const box = COUNTED_KINDS.has(x.kind)
    ? `<input type="checkbox" data-id="${h(x.id)}"${x.on ? ' checked' : ''}${x.locked ? ' disabled title="꼭 담을 것은 끌 수 없습니다"' : ''}${app ? '' : ' disabled'} aria-label="${h(where)} 초안에 넣기">`
    : '';
  const more = [`<p>${h(x.sentence)}</p>`, `<p class="dk-why">${h(x.why)}${x.basis ? ` <small>근거: ${h(x.basis)}</small>` : ''}</p>`,
    x.decreeNote ? `<p class="dk-why">${h(x.decreeNote)}${(x.decree ?? []).map((d) => ` <small>${h(`「${d.law}」 ${d.at}(${d.title})`)}</small>`).join('')}</p>` : ''].join('');
  return `<tr><td class="c">${box}</td><td class="c">${h(where)}</td><td><details class="dk-cell"><summary>${h(what)}</summary>${more}</details></td><td class="c">${tags}</td></tr>`;
}
const COUNTED_KINDS = new Set(['must', 'cond', 'may']);
const itemTable = (rows, base, opt) => `<table class="hb-grid dk-tbl"><thead><tr><th scope="col" class="w-chk">넣기</th><th scope="col" class="w-at">맡긴 조문</th><th scope="col">맡긴 내용</th><th scope="col" class="w-kind">갈래</th></tr></thead><tbody>${rows.map((x) => itemRow(x, base, opt)).join('')}</tbody></table>`;
const fold = (title, n, body, small = '') => (n ? `<details class="dk-fold"><summary>${h(title)} <b>${n}</b>${small ? ` <small>${h(small)}</small>` : ''}</summary>${body}</details>` : '');
const sentList = (xs, base) => `<ul class="dk-list">${xs.map((x) => `<li><b>${h(`${shortLaw(x.law, base)} ${x.at}`.trim())}</b> ${h(clip(x.sentence, 140))}<br><small>${h(x.why)}</small></li>`).join('')}</ul>`;

/** 1. 법이 맡긴 일 */
function mandateCard(kit, opt) {
  const m = kit.mandate, base = kit.law;
  const counted = m.items.filter((x) => COUNTED_KINDS.has(x.kind));
  const focus = counted.filter((x) => !x.outside), outside = counted.filter((x) => x.outside);
  const notOurs = m.items.filter((x) => x.kind === 'notOurs'), notDeleg = m.items.filter((x) => x.kind === 'ref' || x.kind === 'named');
  const head = `<h3><i>1</i>법이 맡긴 일</h3>`;
  if (kit.noDelegation) {
    return `<section class="dk-card">${head}<p class="dk-sum">${h(m.note)}</p><p class="dk-sub">맡긴 것이 없는 법에 위임조례 틀을 씌우지 않습니다. 우리가 정하는 조례(자치조례)로 만드세요.</p>`
      + `${opt.app ? '<div class="dk-act"><button type="button" class="primary" data-dk="toEnact">조례 만들기(자치조례)로 가기</button></div>' : ''}`
      + fold('맡긴 것으로 보지 않은 문장', notDeleg.length + notOurs.length, sentList([...notOurs, ...notDeleg], base)) + '</section>';
  }
  return `<section class="dk-card">${head}<p class="dk-sum">${h(m.summary ?? '')}</p>${m.note ? `<p class="dk-sub">${h(m.note)}</p>` : ''}${m.renamed ? `<p class="dk-sub">“${h(m.renamed.from)}”${eulReul(m.renamed.from)} 「${h(m.renamed.to)}」${euroRo(m.renamed.to)} 찾았습니다.</p>` : ''}`
    + `<p class="dk-sub">꼭 담을 것은 늘 넣습니다. 정할 수 있는 것은 켜면 초안에 들어갑니다.</p>`
    + itemTable(focus, base, opt)
    + `<details class="dk-more"><summary>자세히</summary>`
    + fold('같은 법의 다른 조가 맡긴 일', outside.length, itemTable(outside, base, opt), '켜면 초안에 넣습니다')
    + fold('우리 기관 몫이 아닌 것으로 보이는 문장', notOurs.length, sentList(notOurs, base), '지우지 않고 접어 둠')
    + fold('맡긴 것으로 보지 않은 문장', notDeleg.length, sentList(notDeleg, base), '조례를 가리키기만 하거나 다른 조례 이름을 댐')
    + `<p class="dk-sub">읽은 법령: ${h(m.laws.map((n) => `「${n}」`).join(', '))}${m.missing?.length ? ` · 없음: ${h(m.missing.join(', '))}` : ''}</p>`
    + (m.errors?.length ? `<p class="dk-sub">${h(m.errors.join(' '))}</p>` : '')
    + `</details></section>`;
}

function cell(arts, empty) {
  if (!arts?.length) return `<span class="dk-empty">${h(empty)}</span>`;
  return arts.map((a) => `<details class="dk-cell"><summary>${h(`${a.label}${a.title ? `(${a.title})` : ''}`)}</summary><p>${h(a.text).replace(/\n/g, '<br>')}</p></details>`).join('');
}

/** 2. 다른 지자체는 이렇게 만들었습니다 */
function peerCard(kit, opt) {
  const p = kit.peers, t = kit.table;
  const alert = p.existing ? `<div class="dk-alert"><p>새로 만들기보다 「${h(p.existing)}」를 고치는 일일 수 있습니다.</p>${opt.app ? `<button type="button" data-dk="toAmend" data-name="${h(p.existing)}">조례 고치기로 가기</button>` : ''}</div>` : '';
  const first = p.firstMade ? `<p class="dk-first">아직 이 위임으로 만든 조례가 없습니다. 처음 만드는 조례입니다.</p>` : '';
  const sum = p.firstMade ? '<p class="dk-sub">초안은 길라잡이 작성례와 맡긴 일마다 빈 틀(○○)로 만들었습니다.</p>' : `<p class="dk-sum">${h(p.existing ? `같은 법을 근거로 만든 조례가 ${p.total}곳에 있습니다.` : p.message)}</p>`;
  const table = t?.orgs?.length ? `<div class="dk-scroll"><table class="hb-grid dk-cmp"><thead><tr><th scope="col">맡긴 일</th>${t.orgs.map((o) => `<th scope="col">${h(o)}</th>`).join('')}</tr></thead><tbody>`
    + t.rows.map((r) => `<tr${r.part ? ' class="dk-part"' : ''}><th scope="row">${h(r.part ? `└ ${r.title}` : r.title)}</th>${t.orgs.map((o) => `<td>${cell(r.cells[o], '따로 쓰지 않음')}</td>`).join('')}</tr>`).join('')
    + `</tbody></table></div><p class="dk-sub">칸을 누르면 조문이 펼쳐집니다. 빈 칸은 그 지자체가 이 일을 따로 쓰지 않은 것입니다.</p>` : '';
  const extras = t?.extras?.length ? `<div class="dk-extra"><b>여러 곳이 더 둔 조</b> ${t.extras.map((x) => `<span>${h(x.title)} <small>${x.count}곳</small></span>`).join('')}</div>` : '';
  const similar = p.firstMade && p.similar?.length ? `<details class="dk-fold" open><summary>참고: 비슷한 조례 <b>${p.similar.length}</b> <small>근거 법이 달라 초안에 가져오지 않았습니다</small></summary><ul class="dk-list">${p.similar.map((s) => `<li>${s.link ? `<a href="${h(s.link)}" target="_blank" rel="noopener">${h(s.name)}</a>` : h(s.name)} <small>${h(s.org)} · ${h(s.why)}</small></li>`).join('')}</ul></details>` : '';
  const why = (c) => `<li>${c.link ? `<a href="${h(c.link)}" target="_blank" rel="noopener">${h(c.name)}</a>` : h(c.name)} <small>${h(c.org)} · ${h(TIER_WHY[c.tier] ?? '')}${c.effective ? ` · ${h(dot(c.effective))} 시행` : ''}${c.flag ? ` · ${h(c.flag)}` : ''}${c.why ? ` · ${h(c.why)}` : ''}</small></li>`;
  const more = `<details class="dk-more"><summary>자세히</summary>`
    + (p.listed?.length ? `<p class="dk-sub"><b>고른 까닭</b> 같은 급, 맡긴 조를 직접 인용한 것, 상위법이 바뀐 뒤 고친 것, 최근 것 차례로 골랐습니다.</p><ul class="dk-list">${p.listed.map(why).join('')}</ul>` : '')
    + fold('더 있는 조례', p.more?.length ?? 0, `<ul class="dk-list">${(p.more ?? []).map(why).join('')}</ul>`)
    + (!p.firstMade ? fold('이름만 비슷하거나 급이 다른 조례', p.folded?.length ?? 0, `<ul class="dk-list">${(p.folded ?? []).map(why).join('')}</ul>`, '지우지 않고 접어 둠') : '')
    + (p.existingAll?.length > 1 ? `<p class="dk-sub">우리 기관의 관련 조례: ${h(p.existingAll.map((n) => `「${n}」`).join(', '))}</p>` : '')
    + (p.notes?.length ? `<ul class="dk-list dk-notes">${p.notes.map((n) => `<li>${h(n)}</li>`).join('')}</ul>` : '')
    + `<p class="dk-sub">근거: ${h(p.basis ?? '')}</p></details>`;
  return `<section class="dk-card"><h3><i>2</i>다른 지자체는 이렇게 만들었습니다</h3>${alert}${first}${sum}${table}${extras}${similar}${more}</section>`;
}

/** 3. 우리 기관 초안 */
function draftCard(kit, opt) {
  const d = kit.draft;
  const marks = d.articles.reduce((n, a) => n + (a.marks?.length ?? 0), 0) + d.articles.filter((a) => /○/.test(a.text)).length;
  const arts = d.articles.map((a) => {
    const loose = (a.marks ?? []).filter((m) => !m.where || !String(a.text).includes(m.where));
    return `<div class="dk-jo"><p class="dk-jo-h">제${a.jo}조(${h(a.title)})</p><p class="dk-jo-t">${markText(a.text, a.marks)}</p><p class="dk-src">${h(a.src ?? '')}</p>${loose.map((m) => `<p class="dk-note"><mark class="dk-mk">${h(m.kind)}</mark> ${h(m.why ?? '')}</p>`).join('')}</div>`;
  }).join('');
  const add = `<div class="dk-jo"><p class="dk-jo-h">부칙</p>${(d.addenda ?? []).map((l) => `<p class="dk-jo-t">${h(l)}</p>`).join('')}</div>`;
  const act = opt.app ? `<div class="dk-act"><button type="button" class="primary" data-dk="hwpx">한글 파일 받기</button><button type="button" data-dk="refine">조례 만들기 칸에 옮겨 다듬기</button><button type="button" data-dk="ai" hidden>AI로 다듬기</button></div>` : '';
  const more = `<details class="dk-more"><summary>자세히</summary>`
    + fold('가져오지 않은 조문', d.skipped?.length ?? 0, `<ul class="dk-list">${(d.skipped ?? []).map((x) => `<li><b>${h(x.from)} ${h(x.title)}</b> ${h(x.why)}</li>`).join('')}</ul>`)
    + (d.notes?.length ? `<ul class="dk-list">${d.notes.map((x) => `<li><b>${h(x.kind)}</b> ${h(x.why)}</li>`).join('')}</ul>` : '')
    + `<p class="dk-sub"><b>제정이유</b> ${h(d.reason)}</p>`
    + `<p class="dk-sub">한글 파일 끝에 붙임 한 쪽(조문별 참고한 조례와 확인할 곳)을 넣습니다. 결재 전에 떼어 내세요.</p></details>`;
  return `<section class="dk-card"><h3><i>3</i>우리 기관 초안</h3><p class="dk-sum">「${h(d.title)}」안 · ${d.articles.length}개 조 · 노란 곳 ${marks}곳은 담당자가 정할 곳입니다.</p>`
    + `<div class="dk-draft"><p class="dk-draft-t">${h(d.title)}</p>${arts}${add}</div>${act}${more}</section>`;
}

/** 4. 점검 결과 */
function checkCard(kit) {
  const items = new Map(kit.mandate.items.map((x) => [x.id, x]));
  const rows = (kit.cover ?? []).filter((c) => c.cover).map((c) => {
    const x = items.get(c.id);
    return `<tr><td class="c">${h(`${shortLaw(x?.law ?? '', kit.law)} ${c.at}`.trim())}</td><td class="c"><span class="chg-tag ${COVER_TONE[c.cover] ?? ''}">${h(c.cover)}</span></td><td>${h(c.why)}${x && !x.on ? ' <small>(초안에 넣지 않음)</small>' : ''}</td></tr>`;
  }).join('');
  const n = (w) => (kit.cover ?? []).filter((c) => c.cover === w).length;
  const s = kit.check?.summary ?? {};
  const issues = (kit.check?.issues ?? []).filter((x) => x.level === 'error' || x.level === 'warn');
  return `<section class="dk-card"><h3><i>4</i>점검 결과</h3><p class="dk-sum">맡긴 일 담음 ${n('담음')} · 확인 ${n('확인')} · 빠짐 ${n('빠짐')} · 제정 점검 오류 ${s.errors ?? 0}, 확인할 것 ${s.warnings ?? 0}</p>`
    + `<table class="hb-grid dk-tbl"><thead><tr><th scope="col" class="w-at">맡긴 조문</th><th scope="col" class="w-kind">결과</th><th scope="col">까닭</th></tr></thead><tbody>${rows}</tbody></table>`
    + `<details class="dk-more"><summary>자세히</summary>${issues.length ? `<ul class="dk-list">${issues.map((x) => `<li><span class="chg-tag ${x.level === 'error' ? 'r' : 'a'}">${x.level === 'error' ? '오류' : '확인'}</span> ${h(x.article ? `${x.article} ` : '')}${h(x.title)}${x.detail ? ` <small>${h(clip(x.detail, 120))}</small>` : ''}</li>`).join('')}</ul>` : '<p class="dk-sub">제정 점검에서 걸린 것이 없습니다.</p>'}`
    + `<p class="dk-sub">기존 제정안 점검(번호, 인용 법령, 권리 제한, 과태료, 부칙)과 같은 규칙입니다. 맡긴 일 대조 근거: ${h((kit.cover ?? [])[0]?.basis ?? '')}</p></details></section>`;
}

/** 네 칸 HTML 조각 */
export function kitHtml(kit, { app = false } = {}) {
  const opt = { app };
  const head = `<p class="dk-caution">${h(kit.caution ?? '초안입니다. 법률 자문이 아닙니다.')}</p>`;
  if (kit.noDelegation) return `<div class="dk">${head}${mandateCard(kit, opt)}</div>`;
  return `<div class="dk">${head}${mandateCard(kit, opt)}${peerCard(kit, opt)}${draftCard(kit, opt)}${checkCard(kit)}</div>`;
}

export const KIT_CSS = `
.dk{display:grid;gap:12px;margin:12px 0 0}
.dk-caution{margin:0;color:var(--sub);font-size:13px}
.dk-card{padding:12px 14px;border:1px solid var(--line);border-radius:4px;background:#fff}
.dk-card h3{display:flex;align-items:center;gap:8px;margin:0 0 6px;font-size:17px;color:var(--fg-head)}
.dk-card h3 i{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--blue,#2a5bd7);color:#fff;font-style:normal;font-size:13px}
.dk-sum{margin:0 0 6px;font-weight:700}
.dk-sub{margin:4px 0;color:var(--sub);font-size:13px}
.dk-first{margin:0 0 6px;padding:6px 10px;border-left:3px solid var(--blue,#2a5bd7);background:var(--blue-bg,#eef3fc);font-weight:700}
.dk-alert{display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin:0 0 8px;padding:8px 12px;border:1px solid var(--orange-line,#f0c890);border-radius:4px;background:var(--orange-bg,#fff6e8)}
.dk-alert p{margin:0;font-weight:700}
.dk-tbl{margin:6px 0}
.dk-tbl .w-chk{width:52px}.dk-tbl .w-at{width:150px}.dk-tbl .w-kind{width:150px}
.dk-tbl td{height:auto;padding:5px 8px;vertical-align:top}
.dk-cell summary{cursor:pointer}
.dk-cell p{margin:4px 0;font-size:13px;line-height:1.6;max-height:280px;overflow:auto}
.dk-why{color:var(--sub)}
.dk-scroll{overflow-x:auto}
.dk-cmp th[scope=row]{text-align:left;white-space:normal;min-width:140px}
.dk-cmp td{height:auto;padding:5px 8px;vertical-align:top;min-width:150px;font-size:13px}
.dk-cmp tr.dk-part th,.dk-cmp tr.dk-part td{font-size:12.5px;color:var(--sub)}
.dk-empty{color:var(--sub);font-size:12.5px}
.dk-extra{display:flex;flex-wrap:wrap;gap:4px 12px;margin:6px 0;font-size:13px}
.dk-fold{margin:6px 0}.dk-fold>summary,.dk-more>summary{cursor:pointer;color:var(--blue,#2a5bd7);font-size:13.5px}
.dk-more{margin:8px 0 0}
.dk-list{margin:4px 0;padding-left:20px;font-size:13px;line-height:1.6}
.dk-draft{padding:10px 14px;border:1px solid var(--line-weak);background:#fcfcfd}
.dk-draft-t{margin:0 0 8px;text-align:center;font-weight:700;font-size:16px}
.dk-jo{margin:0 0 8px}
.dk-jo-h{margin:0;font-weight:700}
.dk-jo-t{margin:2px 0 0;line-height:1.8}
.dk-src{margin:0;color:var(--sub);font-size:12px}
.dk-note{margin:2px 0 0;font-size:12.5px}
mark.dk-mk{background:#fff1a8;padding:0 1px}
.dk-act{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 0}
/* 휴대폰 폭 — 맡긴 일 표는 한 줄을 [조문·갈래] 위, 내용 아래로 쌓고, 다른 지자체 비교표는 표 안에서만 옆으로 민다(내용 칸이 0px이 되거나 화면 전체가 밀리던 것) */
.dk{grid-template-columns:minmax(0,1fr)}
@media screen and (max-width:640px){
.dk-cmp{table-layout:auto}
.dk-tbl,.dk-tbl tbody{display:block}.dk-tbl thead{display:none}
.dk-tbl tr{display:flex;flex-wrap:wrap;align-items:center;gap:0 4px;padding:6px 0;border-top:1px solid var(--line-weak)}
.dk-tbl td{border:0;background:none;padding:3px 6px}
.dk-tbl td:not(.c){order:1;flex:1 1 100%;min-width:0}
}
`;

/** 보고서 한 장 — 작업 결과와 명령줄 */
export function renderKitReport(kit) {
  const title = kit.noDelegation ? `「${kit.law}」 조례 위임 확인` : `${kit.draft?.title ?? kit.law} — 조례 만들기 도우미`;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${h(title)}</title>
<style>
${REPORT_TOKENS}
*{box-sizing:border-box}
${REPORT_UNIFY}
.chg-tag{display:inline-block;min-width:4.4em;padding:0 6px;border:1px solid var(--line-weak);border-radius:2px;background:var(--head);font-size:13px;line-height:1.6;text-align:center;white-space:nowrap}
.chg-tag.r{background:var(--red-bg,#fdecea);color:var(--red,#c0392b)}.chg-tag.a{background:var(--orange-bg,#fff6e8);color:var(--orange,#b85c00)}.chg-tag.g{background:var(--ok-bg,#e9f6ef);color:var(--ok,#1e7b4a)}.chg-tag.b{background:var(--blue-bg,#eef3fc);color:var(--blue,#2a5bd7)}
.hb-grid{width:100%;border-collapse:collapse;font-size:14px}.hb-grid th,.hb-grid td{border:1px solid var(--line-weak);padding:4px 8px}.hb-grid td.c{text-align:center}
${KIT_CSS}
</style></head><body><main>
<h1>${h(title)}</h1>
<p class="sub">${h(kit.home?.org ?? '')} 기준 · ${h(dot(kit.made))} · 상위법 「${h(kit.law)}」${kit.at ? ` ${h(kit.at)}` : ''} · AI 사용 안 함</p>
${kitHtml(kit)}
</main>${PRINT_OPEN}</body></html>`;
}
