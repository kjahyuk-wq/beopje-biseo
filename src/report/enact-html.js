/**
 * 조례 제정안 보고서 — 요약 → 조례안(조마다 참고 근거) → 점검 → 상위법 위임 조항 → 유사 조례 조문 구성 비교 → 제정 이유
 * inspect: 올린 초안을 검사만 한 보고서(enact/inspect.js) — AI 표시·제정 이유·절차 없이, 이름은 “초안 검사”
 */
const br = (s) => h(s).replace(/\n/g, '<br>');
import { PROCEDURE_CSS, procedureSection, noticeSection } from './procedure-html.js';
import { resolveHome } from '../home.js';
import { aiLabel, isAiDraft, AI_NOTE } from '../llm/replay.js';
import { dotDate } from '../law/api.js';
import { h, REPORT_TOKENS, REPORT_UNIFY, PRINT_OPEN } from './style.js';
import { titleKey, sameTitle } from '../enact/reference.js';

export function renderEnactReport({ name, purpose, refs, draft, check, lines, matrix, files, procedure, notice, inspect = false, self = null }) {
  const HOME = resolveHome(refs.home ?? '대전광역시');
  const s = check.summary;
  const refLabel = (id) => {
    if (id === 'P') return '제정 목적';
    for (const l of refs.laws) for (const p of l.provisions) if (p.id === id) return `「${l.name}」 ${p.label}`;
    const sim = refs.similar.find((x) => x.id === id);
    return sim ? `${sim.region} ${sim.name.replace(/^\S+\s/, '')}` : id;
  };
  const byArticle = new Map();
  for (const x of check.issues) if (x.article) { const k = x.article.match(/제\d+조/)?.[0]; byArticle.set(k, [...(byArticle.get(k) ?? []), x]); }

  const articles = draft.articles.map((a, i) => {
    const own = byArticle.get(`제${a.jo}조`) ?? [];
    const unitLines = check.parsed[i].units;
    // 머리 본문 없이 항으로 시작하는 조는 ①을 제목 바로 뒤에 이어 쓴다 — 법령 관례·한글 파일과 같게(24차 D16)
    const joinFirst = unitLines.length > 1 && !String(unitLines[0].text ?? '').trim();
    const body = unitLines.map((u, k) => (k === 0
      ? a.deleted ? `<p class="jo"><b>제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}</b> 삭제</p>`
      : `<p class="jo"><b>제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}${a.title ? `(${h(a.title)})` : ''}</b> ${joinFirst ? `${h(unitLines[1].lead)} ${h(unitLines[1].text)}` : h(u.text)}</p>`
      : joinFirst && k === 1 ? '' : `<p class="sub">${h(u.lead)} ${h(u.text)}</p>`)).join('');
    return `<article class="art">${body}
      <div class="meta">${a.basis.map((b) => `<span class="chip" title="${h(b)}">${h(refLabel(b))}</span>`).join('')}${own.map((x) => `<span class="flag ${x.level}">${x.level === 'error' ? '오류' : x.level === 'warn' ? '확인' : '참고'}: ${h(x.title)}</span>`).join('')}</div></article>`;
  }).join('');

  const issues = check.issues.length ? `<ul class="issues">${check.issues.map((x) => `<li class="${x.level}"><b>${x.level === 'error' ? '오류' : x.level === 'warn' ? '확인' : '참고'}</b> ${x.article ? h(x.article) + ' · ' : ''}${h(x.title)}${x.detail ? `<div class="sub">${h(x.detail)}</div>` : ''}</li>`).join('')}</ul>` : '<p class="ok">점검에서 걸린 곳이 없습니다.</p>';

  const lawFails = (refs.warnings ?? []).filter((w) => /^「.+」.*(?:조회 실패|찾지 못함)/.test(w));
  const laws = refs.laws.length ? refs.laws.map((l) => `<h3>「${h(l.name)}」 <span class="sub">시행 ${h(dotDate(l.effective))} · <a href="${h(l.link)}" target="_blank" rel="noopener">원문 ↗</a></span></h3>
      <ul class="plain">${l.provisions.map((p) => `<li><b>${h(p.label)}(${h(p.title)})</b>${p.delegation.length ? ' <span class="chip">조례 위임</span>' : ''}${p.delegation.map((d) => `<div class="quote">${h(d)}</div>`).join('')}</li>`).join('') || '<li class="sub">위임 조항 없음</li>'}</ul>`).join('') : `<p class="sub">${!inspect ? `${lawFails.length ? `지정한 상위법을 읽지 못했습니다(${h(lawFails.join(' · '))})` : '상위법을 지정하지 않았습니다'}. AI는 제정 목적과 유사 조례만 보고 썼습니다. 근거 법률이 따로 있는지, 우리 기관에 겹치는 조례가 있는지 담당자가 확인하세요.` : refs.cited?.length ? `조문이 인용한 법령 ${refs.cited.length}종(${refs.cited.map((n) => `「${h(n)}」`).join(', ')})을 법제처에서 조회하지 못해 위임 조항을 대조하지 못했습니다 — 법제처 인증키가 없으면 저장본에 든 예시 법령만 대조합니다.` : '조문이 「」로 인용한 법령이 없습니다.'}</p>`;

  // 조 제목 맞추기는 비교표 행(tocMatrix)과 같은 규칙 — titleKey·sameTitle (24차 L3)
  const draftKeys = draft.articles.map((a) => titleKey(a.title));
  const inDraft = (t) => { const k = titleKey(t); const i = draftKeys.findIndex((d) => sameTitle(d, k)); return i >= 0 ? `제${draft.articles[i].jo}조` : ''; };
  // 우리 기관에 이미 같은 조례가 있으면 “○○(현행)” 열을 더한다 — 초안 작성 때는 보여 주지 않은 블라인드 비교
  const ex = refs.existingOrd;
  const inExisting = (t) => { if (!ex) return ''; const k = titleKey(t); const a = ex.toc.find((x) => sameTitle(titleKey(x.title), k)); return a ? a.label : ''; };
  const rowsAll = [...matrix];
  for (const a of draft.articles) if (!rowsAll.some((r) => inDraft(r.title) === `제${a.jo}조`)) rowsAll.push({ title: a.title, cells: {} });
  if (ex) for (const a of ex.toc) if (!rowsAll.some((r) => inExisting(r.title) === a.label)) rowsAll.push({ title: a.title, cells: {} });
  const dash = '<span class="sub">—</span>';
  const head = `<th>조 제목</th><th class="mine">이 안</th>${ex ? `<th class="real" title="${h(ex.name)}"><a href="${h(ex.link)}" target="_blank" rel="noopener">${h(HOME.short)}(현행)</a></th>` : ''}${refs.similar.map((x) => `<th title="${h(x.name)}"><a href="${h(x.link)}" target="_blank" rel="noopener">${h(x.region)}</a></th>`).join('')}`;
  const body = rowsAll.map((r) => `<tr><td>${h(r.title)}</td><td class="mine">${h(inDraft(r.title)) || dash}</td>${ex ? `<td class="real">${h(inExisting(r.title)) || dash}</td>` : ''}${refs.similar.map((x) => `<td>${r.cells[x.id] ? h(r.cells[x.id]) : ''}</td>`).join('')}</tr>`).join('');
  const blind = ex ? `<p class="sub" title="초안을 쓸 때 ${h(HOME.short)} 현행 조례(${h(ex.name)}, 시행 ${h(dotDate(ex.effective))})는 보여 주지 않았습니다."><b>블라인드 비교</b> — 현행 조례를 보지 않고 쓴 초안 ${draft.articles.length}개 조 중 ${draft.articles.filter((a) => inExisting(a.title)).length}개 조가 현행에도 같은 제목으로 있습니다(현행 ${ex.toc.length}개 조).</p>` : '';
  const simTable = refs.similar.length
    ? `<div class="scroll"><table class="matrix"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${blind}<p class="sub">${refs.similar.map((x) => `${h(x.region)}: ${h(x.name)} (시행 ${h(dotDate(x.effective))})`).join(' · ')}</p>`
    : '<p class="sub">다른 지자체에서 같은 주제 조례를 찾지 못했습니다.</p>';

  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${h(draft.title)}안${inspect ? ' — 초안 검사' : ''}</title>
<style>
${REPORT_TOKENS}
*{box-sizing:border-box}
${REPORT_UNIFY}
/* 조례안 — 조마다 한 칸, 이어 붙여 한 문서처럼 */
.art{margin:-1px 0 0;padding:8px 14px;border:1px solid var(--line);background:#fff;font-size:14px;line-height:1.8}
main>h2+.art{margin-top:-9px}
.art p{margin:2px 0}.art p.jo b{color:var(--navy)}.art p.sub{padding-left:1.4em;color:var(--fg);font-size:14px}
.meta{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
.chip{font-size:12px;line-height:1.6;background:var(--soft);border-radius:2px;padding:0 7px;color:var(--sub)}
.flag{font-size:12px;line-height:1.6;font-weight:700;border-radius:2px;padding:0 7px}.flag.error{background:var(--high-bg);color:var(--high)}.flag.warn{background:var(--mid-bg);color:var(--mid)}.flag.info{background:var(--low-bg);color:var(--low)}
p.flag{margin:6px 0 0;padding:4px 8px;border:1px solid var(--orange-line);font-weight:400;font-size:13px}
.addenda{margin-top:-1px}
.issues{list-style:none;margin:0;padding:0}.issues li{margin:-1px 0 0;padding:6px 10px;border:1px solid var(--line);border-left:3px solid;background:#fff;font-size:13px}
.issues li>b{margin-right:4px}
.issues .error{border-left-color:var(--high)}.issues .error>b{color:var(--high)}.issues .warn{border-left-color:var(--mid)}.issues .warn>b{color:var(--mid)}.issues .info{border-left-color:var(--low)}.issues .info>b{color:var(--low)}
ul.plain{list-style:none;margin:0;padding:0;border:1px solid var(--line)}ul.plain li{padding:6px 10px;border-top:1px solid var(--line-weak);font-size:13px}ul.plain li:first-child{border-top:0}
.selfck td.ans{text-align:center;font-weight:700;white-space:nowrap}.selfck td.ans.bad{color:var(--high)}.selfck td.ans.good{color:var(--ok)}.selfck td.ans.none{color:var(--sub);font-weight:400}
.selfck td:first-child{min-width:15em}
.matrix th a{color:inherit}.matrix td:not(:first-child){text-align:center;font-size:12.5px;white-space:nowrap}.mine{background:var(--low-bg)!important;font-weight:700}.real{background:var(--ok-bg)!important;font-weight:700}
ol.points{margin:6px 0 0;padding-left:22px}ol.notes{margin:4px 0 0;padding-left:22px}ol.notes li{margin:3px 0}
main>h2+p.sub,.scroll+p.sub{margin:6px 0}
${PROCEDURE_CSS}
.ai-note{margin:8px 0 0;padding:6px 10px;border:1px solid #d9c9f2;border-left:3px solid #6b4fbb;background:#f6f2fd;color:#4a3590;font-size:13px}.ai-note b{margin-right:6px}
</style></head><body><main>
<h1>${h(draft.title)}안${inspect ? ' — 초안 검사' : ''}</h1>
<p class="sub">${inspect ? `검사한 파일 <code>${h(files.source)}</code> · 만들지 않고 검사만 했습니다(제정안 점검과 같은 규칙)` : `초안: ${h(aiLabel(draft))} · 한글 파일 <code>${h(files.hwpx.split(/[\\/]/).pop())}</code>`}</p>
${!inspect && isAiDraft(draft) ? `<p class="ai-note" role="note"><b>AI 초안</b>${h(AI_NOTE)}</p>` : ''}
<section class="card note"><b>${inspect ? '목적 (제1조)' : '제정 목적'}</b><p>${br(purpose)}</p>${refs.existing ? `<p class="flag warn">${refs.existingSame ? `${h(HOME.org)}에 같은 이름의 조례가 이미 있습니다: ${h(refs.existing.join(', '))} — 새로 제정할 것이 아니라 개정·전부개정 대상입니다` : `${h(HOME.org)}에 비슷한 조례가 이미 있습니다: ${h(refs.existing.join(', '))} — 제정이 아니라 개정일 수 있습니다`}</p>` : ''}</section>
<div class="stats"><span><b>${s.articles}</b> 개 조</span><span><b style="color:var(--high)">${s.errors}</b> 오류</span><span><b style="color:var(--mid)">${s.warnings}</b> 확인할 것</span><span><b>${refs.similar.length}</b> ${inspect ? '비교한' : '참고한'} 유사 조례</span></div>
${draft.notes ? `<section class="card note" style="margin-top:8px"><b>AI가 남긴 확인 사항</b>${notesHtml(draft.notes, refLabel)}</section>` : ''}
<h2>조례안</h2>${articles}
<section class="card doc addenda"><p style="text-align:center;margin:0 0 6px">부 칙</p>${draft.addenda.map((l) => `<p>${h(l)}</p>`).join('')}</section>
<h2>점검</h2>${issues}
${self ? selfCheckSection(self, files) : ''}
<h2>상위법 위임 조항</h2>${laws}
<h2>다른 지자체 조례 조문 구성 비교</h2>${simTable}
${inspect ? '' : `<h2>제정 이유 · 주요내용</h2><section class="card"><p class="sub">현황·문제점 같은 배경은 AI가 쓴 글입니다 — 입력에 없던 내용은 사실인지 확인하세요.</p><p>${br(draft.reason)}</p><ol class="points">${(draft.mainPoints ?? []).map((p) => `<li>${h(p)}</li>`).join('')}</ol></section>`}
${procedure ? `<h2>제정 절차 안내</h2>${procedureSection(procedure, { council: notice?.council, submitCheck: notice?.submitCheck })}` : ''}
${notice ? `<h2>입법예고문 초안</h2>${noticeSection(notice, files.notice)}` : ''}
</main>${PRINT_OPEN}</body></html>`;
}

/**
 * 필수 위임조례 자가진단 — 체크리스트 물음 그대로 Y/N과 그렇게 본 까닭(조례안 문장·상위법 조)
 * 1·2번은 Y가 맞는 것, 3번부터는 Y가 고칠 것이라 Y/N만 보면 헷갈린다 — 옆에 적합·고칠 것을 함께 적는다
 */
export function selfCheckSection(self, files = {}) {
  const ans = (x) => (x.answer == null ? '<td class="ans none">담당자 확인</td>' : `<td class="ans ${x.ok ? 'good' : 'bad'}">${x.answer} · ${x.ok ? '적합' : '고칠 것'}</td>`);
  const why = (x) => [...x.found.map((f) => `<div>${f.article ? `<b>${h(f.article)}</b> ` : ''}${h(f.detail)}</div>`), x.note ? `<div class="sub">${h(x.note)}</div>` : ''].join('');
  const rows = self.items.map((x) => `<tr><td>${h(x.no)}. ${h(x.title)}<div class="sub">${h(x.ask)}</div></td>${ans(x)}<td>${why(x)}</td></tr>`).join('');
  const file = files.checklist ? ` 같은 결과를 배포 서식(한글)에 채웠습니다: <code>${h(String(files.checklist).split(/[\\/]/).pop())}</code>.` : '';
  return `<h2>필수 위임조례 자가진단</h2>
<p class="sub" title="4·5번은 규칙으로 가를 수 없습니다.">자가진단 항목을 규칙으로 본 결과입니다.${file} 4·5번과 볼 것이 없는 항목은 담당자가 확인해 채우세요.</p>
<p class="sub">기준 출처: 대전광역시 법무담당관 「필수 위임조례 자가진단 체크리스트」(2026. 10. 24. 배포)</p>
<div class="scroll"><table class="selfck"><thead><tr><th>항목</th><th>답</th><th>그렇게 본 까닭</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

/**
 * AI가 남긴 확인 사항 —“1. … 2. …”을 한 문단으로 이어 쓴 글을 번호 목록으로 나누고, 근거 번호(L3·S1 등 AI에 준 자료의 내부 번호)는
 * 그 자료 이름(「평생교육법」 제16조, 서울 … 조례)으로 바꿔 보인다(24차 D17). 글 내용은 그대로
 */
export function notesHtml(notes, label = (id) => id) {
  const named = (s) => h(s).replace(/(?<![A-Za-z])([LS]\d{1,2})(?![\dA-Za-z])/g, (m, id) => { const n = label(id); return n && n !== id ? `<span title="${h(id)}">${h(n)}</span>` : m; });
  const text = String(notes ?? '').trim();
  const parts = text.split(/\s+(?=\d{1,2}\.\s)/);
  // 번호가 1부터 차례로 붙은 경우만 목록으로 (본문 속 숫자를 잘못 나누지 않게)
  const ordered = parts.length > 1 && parts.every((s, i) => s.startsWith(`${i + 1}.`));
  return ordered ? `<ol class="notes">${parts.map((s) => `<li>${named(s.replace(/^\d{1,2}\.\s+/, ''))}</li>`).join('')}</ol>` : `<p>${named(text).replace(/\n/g, '<br>')}</p>`;
}
