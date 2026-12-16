/**
 * 조례 정비안 보고서 (한 장짜리 HTML) — 요약·제·개정 이유 → 수정 지시 → 개정문·부칙 → 신·구조문대비표 → 절차 안내 → 입법예고문
 */
import { PROCEDURE_CSS, procedureSection, noticeSection } from './procedure-html.js';
import { aiLabel, isAiDraft, AI_NOTE } from '../llm/replay.js';
import { dotDate } from '../law/api.js';
import { h, REPORT_TOKENS, REPORT_UNIFY, PRINT_OPEN } from './style.js';
import { compareMarks } from '../bill/compare-marks.js';

const DASHES = /([-－‐‑–—―─]{3,})/;
/** 대비표 칸 한 줄 — 바뀐 조각은 <mark>, 대시(현행과 같은 부분)는 ⋯ */
const segHtml = (segs) => segs.map((g) => (g.u ? `<mark>${h(g.s)}</mark>`
  : g.s.split(DASHES).map((p) => (DASHES.test(p) ? '<span class="dash" title="현행과 같음">⋯</span>' : h(p))).join(''))).join('');
/** 대비표 칸 안의 별표 표 — 한글 파일과 같은 annexGrid(칸은 글자 또는 밑줄 조각) */
const gridHtml = (grid) => `<div class="scroll"><table class="annex">${grid.map((r, i) => `<tr>${r.map((c, k) => {
  const tag = i === 0 && grid.head ? 'th' : 'td', span = r.spans?.[k] ?? 1, rs = r.rs?.[k] ?? 1;
  if (rs === 0) return ''; // 위 칸에 세로로 합쳐짐
  return `<${tag}${span > 1 ? ` colspan="${span}"` : ''}${rs > 1 ? ` rowspan="${rs}"` : ''}>${Array.isArray(c) ? segHtml(c) : h(c)}</${tag}>`;
}).join('')}</tr>`).join('')}</table></div>`;
/**
 * 새 별표 표 — 원래 짜임(table.layout)이 있으면 합친 칸(rowspan·colspan)과 머리행을 한글 파일과 같게, 칸 안 줄바꿈은 줄로 (2026. 12. 15.)
 * 비고(notes)는 표 밖 글로
 */
const cellH = (c) => h(String(c ?? '')).replace(/\n/g, '<br>');
/**
 * 대각선 칸(원래 별표의 “감점구분 ＼ 감점사유”) — 선을 긋고 두 줄 글을 선으로 나뉜 두 삼각형 가운데에 하나씩 둔다.
 * ＼: 첫 줄은 오른쪽 위, 둘째 줄은 왼쪽 아래. ／: 첫 줄은 왼쪽 위, 둘째 줄은 오른쪽 아래. 대각선이 없거나 글이 두 줄이 아니면 보통 칸
 */
function diagCell(x, text) {
  const lines = String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!x.diag || lines.length !== 2) return `>${cellH(text)}`;
  const back = x.diag === 'back';
  const line = `linear-gradient(to ${back ? 'top right' : 'bottom right'},transparent calc(50% - .7px),#8a94a3 50%,transparent calc(50% + .7px))`;
  const at = (l, t) => `style="left:${l}%;top:${t}%"`;
  return ` class="diag" style="background:${line}"><span ${back ? at(67, 30) : at(33, 30)}>${h(lines[0])}</span><span ${back ? at(33, 70) : at(67, 70)}>${h(lines[1])}</span>`;
}
export function annexTableHtml(a) {
  const L = a.table?.layout && a.table.layout.cells.length === a.rows.length ? a.table.layout : null;
  const heads = L ? Math.max(1, ...L.cells[0].map((x) => x.rs)) : 1;
  const body = L
    ? a.rows.map((r, i) => `<tr>${L.cells[i].map((x) => { const tag = i < heads ? 'th' : 'td'; return `<${tag}${x.cs > 1 ? ` colspan="${x.cs}"` : ''}${x.rs > 1 ? ` rowspan="${x.rs}"` : ''}${diagCell(x, r[x.c])}</${tag}>`; }).join('')}</tr>`).join('')
    : a.rows.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${cellH(c)}</td>` : `<th>${cellH(c)}</th>`)).join('')}</tr>`).join('');
  return `<div class="scroll"><table class="annex">${body}</table></div>${(a.notes ?? []).map((n) => `<p>${h(n)}</p>`).join('')}`;
}
const TYPE = { replace: '문구 수정', rewrite: '전부 고쳐 씀', insert: '신설', delete: '삭제', title: '제목 변경', name: '제명 변경', annex_replace: '별표 칸 수정', annex_rewrite: '별표 전부 바꿈(별지)', annex_insert: '별표 신설', form_replace: '별지 서식 글자 수정', form_insert: '별지 서식 신설' };

/**
 * 자체 대조 한 줄 — 명령줄 로그·의견조회 보고서의 정비 판단 상자가 함께 쓴다.
 * 별표만 고친 개정은 대조할 본문(조문) 개정이 없어 “0/0 일치” 대신 그렇게 적는다.
 * summary: selfCheck 결과의 summary { ops, opsOk, errors }, annex: 별표를 고쳤는지
 */
export function selfCheckText(summary, annex = false) {
  const s = summary ?? {};
  if (s.ops || s.errors) return `자체 대조 ${s.opsOk ?? 0}/${s.ops ?? 0} 일치`;
  return annex ? '자체 대조: 대조할 본문 개정 없음(별표만 고침)' : '자체 대조: 대조할 본문 개정 없음';
}

const VERDICT = { fix: '고쳐야 함', check: '확인', ok: '그대로 둬도 됨' };
const XREF_CSS = 'details.xref{margin-top:8px;padding:0 0 10px;border:1px solid var(--line)}details.xref>summary{border:0;border-bottom:1px solid var(--line)}details.xref>:not(summary){margin-left:10px;margin-right:10px}details.xref>p{padding:0;border:0;margin-top:8px}'
  + '.xref h3{margin:12px 10px 6px}.xref table th,.xref table td{width:auto}.xref table td:first-child{min-width:8em}.xref table td:nth-child(2){min-width:16em}.xref table td:nth-child(4){min-width:12em}.xref td.v{white-space:nowrap}'
  + '.v-fix,.v-check,.v-ok{display:inline-block;border-radius:2px;padding:0 7px;font-size:12px;font-weight:700}.v-fix{background:var(--high-bg);color:var(--high)}.v-check{background:var(--orange-bg);color:var(--orange)}.v-ok{background:var(--soft);color:var(--sub)}';
const xrow = (where, x) => `<tr><td>${where}</td><td>${h(x.text)}</td><td class="v"><span class="v-${x.verdict}">${VERDICT[x.verdict]}</span></td><td>${h(x.reason)}</td></tr>`;
const xtable = (rows) => `<div class="scroll"><table><thead><tr><th>자치법규 · 조</th><th>그 문장</th><th>판정</th><th>이유</th></tr></thead><tbody>${rows}</tbody></table></div>`;

/**
 * 함께 고칠 곳 — 접힌 칸 하나 (같은 조례 안 / 다른 자치법규). 고쳐야 함·확인이 0건이면(그대로 둬도 됨만 있어도) 숨긴다.
 * 안내만 — 개정문에는 넣지 않았다 (ordinance/xref.js)
 */
export function xrefSection(st, related = [], citedBy = null) {
  const others = citedBy?.items ?? [];
  const all = [...related, ...others];
  const n = (v) => all.filter((x) => x.verdict === v).length;
  if (all.length === n('ok')) return '';
  const head = [n('fix') && `고쳐야 함 ${n('fix')}`, n('check') && `확인 ${n('check')}`, n('ok') && `그대로 둬도 됨 ${n('ok')}`].filter(Boolean).join(' · ');
  const kind = /규칙$/.test(st.name) ? '규칙' : '조례';
  // 위 표에 이미 나온 자치법규는 “무관” 줄에 다시 적지 않는다 — 같은 규칙이 고쳐야 함·무관에 함께 나와 헷갈리던 것 (19차 N10)
  const shown = new Set(others.map((x) => x.name));
  const names = [...new Set((citedBy?.unrelated ?? []).map((x) => x.name))].filter((x) => !shown.has(x));
  return `<details class="fold xref card"><summary>함께 고칠 곳 ${all.length - n('ok')}건 <span class="sub">${head}</span></summary>
<p class="sub" title="이번 개정으로 바뀌거나 사라진 곳을 계속 가리키는 다른 조문·별표·서식과, 이 ${kind}를 인용한 다른 자치법규입니다.">바뀐 곳을 아직 가리키는 조문·자치법규입니다. 개정문에는 넣지 않았으니, 고칠 곳이면 수정 지시에 더해 다시 만드세요.</p>
<h3>같은 ${kind} 안 ${related.length}건</h3>${related.length ? xtable(related.map((x) => xrow(`이 ${kind} ${h(x.where)}`, x)).join('')) : '<p class="sub">없음</p>'}
<h3>다른 자치법규 ${others.length}건</h3>${others.length ? xtable(others.map((x) => xrow(`${x.rule ? '<span class="badge">시행규칙</span> ' : ''}「${h(x.name)}」 ${h(x.where)}`, x)).join('')) : `<p class="sub">${citedBy?.error ? `찾지 못했습니다 — ${h(citedBy.error)}` : '바뀐 곳을 가리키는 다른 자치법규는 없습니다'}</p>`}
${names.length ? `<p class="sub">이 밖에 이 ${kind}를 인용하지만 바뀐 곳과 무관한 자치법규 ${names.length}건: ${names.slice(0, 20).map((x) => `「${h(x)}」`).join(', ')}${names.length > 20 ? ' 등' : ''}</p>` : ''}
${citedBy?.note ? `<p class="sub">${h(citedBy.note)}</p>` : ''}</details>`;
}

/**
 * 훈령·예규 절차 — 입법예고·조례규칙심의회·공포 대상이 아니다(조례·규칙만 지방자치법 제32조·「행정절차법」 제41조). 기관 안의 발령 절차만 안내한다
 * 단계는 법제처 자료가 아닌 우리 판단(2026. 12. 8.) — 기관 훈령 관리 규정을 먼저 보게 한다
 */
const RULE_PROCEDURE = `<h2>발령 절차 안내 <span class="sub">훈령·예규</span></h2><section class="card"><p>훈령·예규는 조례·규칙과 달리 입법예고, 조례규칙심의회, 공포를 거치지 않습니다. 그래서 입법예고문은 만들지 않았습니다.</p><ol><li>기관의 훈령·예규 관리 규정(법무 부서 사전 검토, 협의 대상)을 먼저 확인합니다.</li><li>개정규정안(앞장·개정문·신·구조문대비표·관계법령)으로 결재를 받아 발령합니다.</li><li>발령 뒤 자치법규정보시스템 등록과 내부 공지를 합니다.</li></ol><p class="sub">이 단계는 일반적인 흐름을 정리한 우리 판단입니다. 규제 신설·강화가 있으면 규제심사를 따로 확인하세요.</p></section>`;

/** 별표를 통째로 바꾸는 지시 — 표 글을 한 줄로 늘어놓지 않고, 바뀐 칸을 말로 보이고 새 표는 ‘자세히’에 표로 */
function annexEditHtml(e, annexPages) {
  const a = annexPages.find((x) => !x.form && x.label === (e.label ?? e.key));
  if (!a) return e.text ? `<div class="quote">${h(e.text)}</div>` : '';
  const list = a.cellChanges?.length ? `<ul class="sub">${a.cellChanges.map((c) => `<li>${h(c)}</li>`).join('')}</ul>` : '';
  return `${list}<details class="fold"><summary>새 표 전체 보기</summary>${annexTableHtml(a)}</details>`;
}
export function renderAmendReport({ warnings = [], citeCheck = [], relatedFixes = [], citedBy = null, st, draft, amendLines, compareRows, check, title, files, procedure, notice, annexCheck, annexPages = [], noNotice = false, formInfo = [], deptNotes = [], delegateNotes = [] }) {
  const s = check.summary;
  const edits = draft.edits.map((e, i) => `<li><span class="badge">${h(TYPE[e.type] ?? e.type)}</span> <b>${h(e.key)}</b>
      ${e.type === 'replace' || e.type === 'annex_replace' ? `<div>“${h(e.find)}” → “${h(e.replace)}”</div>` : ''}${e.type === 'title' ? `<div>(${h(e.oldTitle)}) → (${h(e.replace)})</div>` : ''}${e.type === 'name' ? `<div>「${h(e.oldName)}」 → 「${h(e.newName)}」</div>` : ''}${e.type === 'annex_rewrite' || e.type === 'annex_insert' ? annexEditHtml(e, annexPages) : e.text ? `<div class="quote">${h(e.text)}</div>` : ''}${e.why ? `<div class="sub">${h(e.why)}</div>` : ''}</li>`).join('');
  const rejected = draft.rejected?.length ? `<details class="fold"><summary>검증에서 거부된 지시 ${draft.rejected.length}건</summary><ul>${draft.rejected.map((r) => `<li><b>${h(r.edit.type)} ${h(r.edit.target)}</b> — ${h(r.message)}</li>`).join('')}</ul></details>` : '';
  const amend = amendLines.map((l, i) => `<p class="${i === 0 ? 'lead' : /^\s/.test(l) ? 'body' : ''}">${h(l.trim())}</p>`).join('');
  // 바뀐 부분 표시는 한글 파일의 밑줄과 같은 범위(compareMarks) — 현행 쪽 바뀐 글자도, 바뀌지 않은 조 제목은 칠하지 않음(24차 D14·L7)
  const rows = compareRows.filter((row) => !row.inAnnexTable).map((row) => { const m = compareMarks(row[0], row[1], row.marks); const grid = (side) => (row.annexGrid ? gridHtml(row.annexGrid[side]) : ''); return `<tr><td>${m.old.map(segHtml).join('<br>')}${grid('old')}</td><td>${m.new.map(segHtml).join('<br>')}${grid('new')}</td></tr>`; }).join('');
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${h(title)}</title>
<style>
${REPORT_TOKENS}
*{box-sizing:border-box}
${REPORT_UNIFY}
.verdict{margin:8px 0 0;padding:6px 10px;border:1px solid #c4e0cf;border-left:3px solid var(--ok);background:var(--ok-bg);color:var(--ok);font-size:13px;font-weight:700}
.verdict.bad{border-color:#eccac5;border-left-color:var(--high);background:var(--high-bg);color:var(--high)}
.verdict ul{margin:4px 0 0;padding-left:20px;color:var(--fg);font-weight:400}
main>ul{margin:6px 0 0;padding-left:22px;font-size:13px}.card>ul{margin:0;padding-left:20px}
.badge{margin-right:2px}
ol.edits{margin:0;padding:6px 12px 6px 34px}ol.edits li{margin:6px 0}ol.edits li::marker{color:var(--sub);font-size:12.5px}
ol.edits .quote{margin-top:4px}
.card.doc p.lead{font-size:14px;font-weight:700;color:var(--fg)}.card.doc p.body{padding-left:1.5em}
th,td{width:50%}td{padding:7px 10px;font-size:13.5px;line-height:1.75}
table.annex th,table.annex td{width:auto;text-align:center;vertical-align:middle}table.annex .diag{position:relative;min-width:9em;height:4.2em}table.annex .diag span{position:absolute;transform:translate(-50%,-50%);white-space:nowrap}td>.scroll{margin-top:6px}td>.scroll table.annex{font-size:12.5px}td>.scroll table.annex th,td>.scroll table.annex td{padding:4px 6px;white-space:nowrap;line-height:1.5}
mark{background:var(--mark);color:inherit;border-radius:2px;padding:0 2px;text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:3px}.dash{color:var(--sub);letter-spacing:1px}
.ai-note{margin:8px 0 0;padding:6px 10px;border:1px solid #d9c9f2;border-left:3px solid #6b4fbb;background:#f6f2fd;color:#4a3590;font-size:13px}.ai-note b{margin-right:6px}
${XREF_CSS}
${PROCEDURE_CSS}
@media print{.scroll{overflow:visible}td{font-size:12.5px}}
</style></head><body><main>
<h1>${h(title)}</h1>
<p class="sub">현행: ${h(st.name)} (${h(st.org)}, 시행 ${h(dotDate(st.effective))}) · <a href="${h(st.link)}" target="_blank" rel="noopener">법제처 원문 ↗</a> · 수정 지시: ${h(aiLabel(draft))}</p>
${isAiDraft(draft) ? `<p class="ai-note" role="note"><b>AI 초안</b>${h(AI_NOTE)}</p>` : ''}
${warnings.length ? `<div class="verdict bad"><b>확인할 것 — 이대로 결재에 올리지 마세요</b><ul>${warnings.map((w) => `<li>${h(w)}</li>`).join('')}</ul></div>` : ''}
<section class="card note"><b>요약</b><p>${h(draft.summary)}</p>${draft.reason ? `<b>제·개정 이유</b><p>${h(draft.reason)}</p>` : ''}</section>
<div class="verdict${s.errors ? ' bad' : ''}">${!s.ops && !s.errors ? `개정문·대비표 맞춤 확인: 맞춰 볼 본문(조문) 개정 없음${annexCheck ? ' — 별표만 고쳤습니다 (별표 반영은 아래)' : ''}` : `개정문·대비표 맞춤 확인: 개정문의 지시 ${s.ops}건 중 ${s.opsOk}건이 신·구조문대비표와 일치${s.errors ? ` · 오류 ${s.errors}건` : ' — 개정문과 대비표가 서로 맞습니다'}`}</div>
${check.issues.length ? `<ul>${check.issues.map((x) => `<li>${h(x.title)} ${h(x.detail ?? '')}</li>`).join('')}</ul>` : ''}${formInfo.length ? `<div class="verdict">별지 서식에서 찾은 글자<ul>${formInfo.map((x) => `<li>${h(x)}</li>`).join('')}</ul></div>` : ''}
${xrefSection(st, relatedFixes, citedBy)}${citeCheck.length ? `<h2>새 문구의 인용 확인 <span class="sub">새로 쓴 글이 인용한 법령·자치법규와 조·항·호가 현행에 있는지</span></h2><section class="card"><ul class="cites">${citeCheck.map((x) => `<li>${x.level === 'error' ? '<b style="color:var(--high)">고칠 것</b> ' : x.level === 'warn' ? '<b>확인할 것</b> ' : '<span class="sub">참고</span> '}${x.article ? `${h(x.article)} — ` : ''}${h(x.title)}${x.detail ? ` <span class="sub">${h(x.detail)}</span>` : ''}</li>`).join('')}</ul></section>` : ''}${delegateNotes.length ? `<h2>참고 <span class="sub">새 문구에서 장에게 맡긴 문장</span></h2><section class="card"><ul class="cites">${delegateNotes.map((x) => `<li><span class="sub">참고</span> ${x.article ? `${h(x.article)} — ` : ''}${h(x.title)}${x.detail ? `<details class="fold"><summary>자세히</summary><span class="sub">${h(x.detail)}</span></details>` : ''}</li>`).join('')}</ul></section>` : ''}${deptNotes.length ? `<h2>참고 <span class="sub">새 문구에 적은 과 이름</span></h2><section class="card"><ul class="cites">${deptNotes.map((x) => `<li><span class="sub">참고</span> ${x.article ? `${h(x.article)} — ` : ''}${h(x.title)}${x.detail ? `<details class="fold"><summary>자세히</summary><span class="sub">${h(x.detail)}</span></details>` : ''}</li>`).join('')}</ul></section>` : ''}
<h2>수정 지시 ${draft.edits.length}건</h2><ol class="edits boxed">${edits}</ol>${rejected}
${annexCheck ? `<div class="verdict${annexCheck.summary.errors ? ' bad' : ''}">별표: 지시 ${annexCheck.summary.ops}건 중 ${annexCheck.summary.ok}건이 표에 반영됨${annexCheck.issues.filter((x) => !x.sums).map((x) => ` · ${h(x.title)}`).join('')}</div>${annexCheck.issues.filter((x) => x.sums).map((x) => `<p><b>${h(x.title.split(':')[0])}</b> <span class="sub">현행 표에서 맞던 합계 관계로 본 것 — 맞아야 할 값으로 함께 고치세요</span></p><ul>${x.sums.map((m) => `<li>${h(m)}</li>`).join('')}</ul>`).join('')}${(annexCheck.filled ?? []).map((x) => `<details class="fold"><summary>${h(x.label)} 합계 자동 맞춤 ${x.items.length}곳 <span class="sub">고친 칸에 맞춰 소계·계·총계를 셈해 채움 — 별지에 반영</span></summary><ul>${x.items.map((m) => `<li>${h(m)}</li>`).join('')}</ul></details>`).join('')}` : ''}
<h2>개정문</h2><section class="card doc">${amend}<p style="margin-top:14px;text-align:center">부 칙</p>${draft.addenda.map((l) => `<p>${h(l)}</p>`).join('')}${annexPages.map((a) => a.form ? `<p style="margin-top:18px">■ ${h(a.lawName ?? '')} [${h(a.label)}] &lt;신설&gt;</p><p style="text-align:center;font-weight:600">${h(a.title)}</p>${(a.blocks ?? []).map((b) => (b.rows ? `<div class="scroll"><table class="annex">${b.rows.map((r) => `<tr>${r.map((c) => `<td>${h(c)}</td>`).join('')}</tr>`).join('')}</table></div>` : `<p>${h(b.text)}</p>`)).join('')}` : `<p style="margin-top:18px">[${h(a.label)}] &lt;${a.added ? '신설' : '개정'}&gt;</p><p style="text-align:center;font-weight:600">${h(a.title)}</p>${annexTableHtml(a)}`).join('')}</section>
<h2>신·구조문대비표 <span class="sub">노란 글자가 바뀐 부분, ⋯ 는 현행과 같은 부분</span></h2>
<div class="scroll"><table><thead><tr><th>현 행</th><th>개 정 안</th></tr></thead><tbody>${rows}</tbody></table></div>
${noNotice ? RULE_PROCEDURE : procedure ? `<h2>제·개정 절차 안내</h2>${procedureSection(procedure, { council: notice?.council, submitCheck: notice?.submitCheck })}` : ''}
${notice && !noNotice ? `<h2>입법예고문 초안</h2>${noticeSection(notice, files.notice)}` : ''}
${files.hwpx ? (() => { const name = String(files.hwpx).split(/[\\/]/).pop(); return `<p class="sub" style="margin-top:20px">한글 파일: <a href="${h(encodeURIComponent(name))}">${h(name)}</a> <span>(이 보고서와 같은 폴더)</span></p>`; })() : ''}
</main>${PRINT_OPEN}</body></html>`;
}
