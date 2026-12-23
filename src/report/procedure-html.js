/**
 * 보고서 공용 조각 — 제·개정 절차 안내(단계·근거) + 입법예고문 초안 미리보기
 */
import { NEED_LABEL, councilSteps } from '../procedure/index.js';
import { h } from './style.js';
import { euroRo } from '../ordinance/josa.js';


export const PROCEDURE_CSS = `
.steps{list-style:none;padding:0;margin:8px 0 0;counter-reset:st}
.steps>li{position:relative;margin:-1px 0 0;padding:8px 12px 8px 42px;border:1px solid var(--line);background:#fff}
.steps>li::before{counter-increment:st;content:counter(st);position:absolute;left:11px;top:9px;width:20px;height:20px;border-radius:2px;display:grid;place-items:center;font-size:12px;font-weight:700;background:var(--head);color:var(--fg-head);font-variant-numeric:tabular-nums}
.steps>li.must::before{background:var(--navy);color:#fff}
.steps>li.skip{background:var(--stripe);color:var(--sub)}.steps>li.skip::before{content:'–'}
/* 큰 단계만 번호(화면의 이후 절차 1~N과 같게) — 단계 안 할 일 목록에는 번호를 매기지 않는다(24차 D15: 하위 항목이 ④~⑦을 가져가 큰 단계가 ①③⑧⑨로 보였다) */
.steps .t{font-weight:700;color:var(--navy)}.steps .need{font-size:12px;border-radius:2px;padding:0 6px;margin-left:6px;background:var(--soft);color:var(--sub);font-weight:700}
.steps li.must .need{background:var(--navy);color:#fff}
.steps .why{margin:2px 0 0;font-size:13px}.steps .basis{font-size:12.5px;color:var(--sub);margin-top:3px}.steps .out{font-size:12.5px;margin-top:3px}
.steps .due,.steps .owner{font-size:12px;border-radius:2px;padding:0 6px;margin-left:6px;background:var(--soft);color:var(--fg-head)}
.steps .owner{background:none;border:1px solid var(--line)}
.sitems{margin:4px 0 0;padding-left:18px;font-size:13px;list-style:disc}.sitems li{margin:1px 0}
table.sched{font-size:12.5px;margin-top:6px}table.sched th,table.sched td{padding:4px 8px;width:auto;font-size:12.5px;line-height:1.6}
table.sched td:nth-child(-n+5){white-space:nowrap;font-variant-numeric:tabular-nums}table.sched tr.past td,table.sched tr.late td{color:var(--sub)}table.sched tr.next td{background:var(--ok-bg)}.pick{display:block;white-space:normal;font-size:11.5px;font-weight:700;color:var(--ok)}
/* 입법예고문 미리보기 — 공문 한 장처럼 */
.notice{max-width:820px;margin:0;padding:22px 28px;border:1px solid var(--line);background:#fff;font-size:14px;line-height:1.8}
.notice .no{color:var(--sub);font-size:12.5px}.notice h3{text-align:center;font-size:16px;color:var(--fg);margin:6px 0 14px}
.notice p{margin:3px 0}.notice p.indent{padding-left:1.4em}.notice p.center{text-align:center}.notice p.blank{height:.6em}
main>h2+p.sub,.notice+p.sub{margin:6px 0}
`;

/**
 * @param council 의회 소관 자치법규면 buildNotice가 돌려준 notice.council — 단체장 제출 단계(사전심사·심의회·의회 제출) 대신
 *   의회 쪽 절차를 짧게 안내한다(조례: 지방자치법 제76조 발의, 제77조 예고, 제32조 이송·공포 / 의회규칙: 제52조, 의회사무처 확인)
 * @param submitCheck 의정활동비·월정수당 조례면 notice.submitCheck — 단체장 절차는 그대로 두고 제출 주체 확인 한 줄
 */
export function procedureSection(procedure, { council = null, submitCheck = null } = {}) {
  if (!procedure) return '';
  if (council) return councilSection(procedure, council);
  const check = submitCheck ? `<p class="sub"><b>${h(submitCheck)}</b> — 아래는 단체장 제출 절차입니다. 의원 발의로 낼지 의회사무처와 확인하세요.</p>` : '';
  const f = procedure.flags;
  // 안에서 찾은 것과 그래서 어떤 단계가 필요한지 — 제·개정을 처음 하는 사람도 알아듣게
  const tags = [
    f.subjects.length && `<b>${h(f.subjects.join('·'))}</b>에 관한 내용이 있습니다 → 시민에게 미리 알리고 의견을 듣는 <b>입법예고</b>를 해야 할 가능성이 큽니다.`,
    f.penalty && `<b>“${h(f.penalty)}”</b> 같은 처벌 규정이 있습니다 → 상위 법률에 근거가 있는지, 금액이 기준 안인지 확인합니다.`,
    !f.penalty && f.regulation && `<b>“${h(f.regulation)}”</b>처럼 시민에게 의무를 지우거나 권리를 제한하는 문구가 있습니다 → <b>규제 심사</b>를 받아야 할 수 있습니다.`,
    f.cost && `<b>“${h(f.cost)}”</b>처럼 시의 수입이나 지출이 달라지는 문구가 있습니다 → 돈이 얼마나 드는지 계산한 <b>비용추계서</b>가 필요한지 확인합니다.`,
    f.exemptHint && '문구나 인용만 다듬는 개정으로 보입니다 → 입법예고를 <b>생략</b>할 수도 있습니다(생략 사유를 남깁니다).',
  ].filter(Boolean);
  const items = procedure.steps.map((s) => `<li class="${s.need}"><span class="t">${h(s.title)}</span><span class="need">${h(NEED_LABEL[s.need])}</span>${s.due ? `<span class="due">${h(s.due)}</span>` : ''}${s.period ? `<span class="due">처리 ${h(s.period)}</span>` : ''}${s.owner ? `<span class="owner">${h(s.owner)}</span>` : ''}
    <p class="why">${h(s.why)}</p>${s.items?.length ? `<ul class="sitems">${s.items.map((x) => `<li>${h(x)}</li>`).join('')}</ul>` : ''}${s.output ? `<div class="out">산출물: ${h(s.output)}</div>` : ''}${s.basis.length ? `<div class="basis">근거: ${s.basis.map(h).join(' · ')}</div>` : ''}</li>`).join('');
  const src = procedure.sources?.length ? `<p class="sub">${h(procedure.org)} 자치법규에서 찾아 읽은 근거: ${procedure.sources.map((s) => `<a href="${h(s.link)}" target="_blank" rel="noopener">${h(s.name)}</a>`).join(' · ')}${procedure.missing?.length ? ` — <b>찾지 못함: ${procedure.missing.map(h).join(', ')}</b> (해당 단계는 법률 근거만 적었으니 기관 규정을 확인하세요)` : ''}</p>` : '';
  const org = procedure.orgSource ? `<p class="sub"><b>${h(procedure.org)}의 실제 일정에 맞췄습니다</b> — 단계와 마감일은 ${h(procedure.orgSource)}를 따랐습니다. ${h(procedure.orgNote ?? '')}</p>` : '';
  // “규칙으로”·“조례로” — 받침에 맞는 조사(24차 L18)
  return `${check}<p class="sub" title="이 안이 ${h(procedure.org)} ${h(procedure.kind)}${euroRo(procedure.kind)} 확정되기까지 거쳐야 할 단계입니다. 단계마다 붙은 표시(필수·해당 여부 확인 등)와 근거를 보세요.">번호 순서대로 진행하세요. 서식·세부 기한은 법제 담당 부서 안내를 따릅니다.</p>
${tags.length ? `<div class="sub"><b>이 안에서 눈에 띈 점</b> (단계를 고를 때 쓴 것)<ul class="sitems">${tags.map((t) => `<li>${t}</li>`).join('')}</ul></div>` : ''}${org}${src}<ol class="steps">${items}</ol>${scheduleTable(procedure.schedule, procedure.orgSource)}`;
}

/** 의회 소관 자치법규의 절차 — 단체장 명의 예고·심의회·단체장 제출 단계를 쓰지 않는다 (단계는 procedure/index.js councilSteps — 화면·명령줄과 같음) */
function councilSection(procedure, council) {
  const items = stepItems(councilSteps(procedure, council));
  if (council.rule) return `<p class="sub"><b>${h(council.ruleNote ?? '의회규칙 — 의회사무처 확인')}</b> — 조례안 예고(지방자치법 제77조)·단체장 공포(같은 법 제32조) 단계로 만들지 않았습니다.</p><ol class="steps">${items}</ol>`;
  return `<p class="sub" title="단체장 명의 입법예고·조례규칙심의회·단체장 제출 단계는 넣지 않았습니다."><b>${h(council.note)}</b> — 아래는 의회 쪽 절차의 큰 줄기입니다. 세부는 ${h(council.name)} 회의규칙과 ${h(council.office)} 안내를 따릅니다.</p><ol class="steps">${items}</ol>`;
}
const stepItems = (steps) => steps.map((s) => `<li class="${s.need}"><span class="t">${h(s.title)}</span><p class="why">${h(s.why)}</p>${s.basis.length ? `<div class="basis">근거: ${s.basis.map(h).join(' · ')}</div>` : ''}</li>`).join('');

/** 시의회 회기별 단계 마감(회기 시작일에서 ‘의회 ○일 전’을 뺀 날) — 심의회 일정표가 아직 없는 회기도 보게 */
function sessionTable(ss) {
  if (!ss?.rows?.length) return '';
  const d = (s) => (s ? s.split('-').map((x, i) => (i ? +x : x.slice(2))).join('. ') + '.' : '');
  const heads = ss.rows[0].steps;
  // 기관 절차 단계를 모르면(회기 일정만 받은 기관) 회기ㆍ기간ㆍ처리 사안만 — 마감을 지어내지 않는다
  if (!heads.length) return `<h3>의회 회기 일정</h3><div class="scroll"><table class="sched"><thead><tr><th>회기</th><th>기간</th><th>주요 처리 사안</th></tr></thead><tbody>${ss.rows.map((r) => `<tr><td><b>${h(r.name)}</b></td><td>${h(d(r.start))}~${h(d(r.end))}${r.days ? `<br><small>${h(r.days)}</small>` : ''}</td><td>${h((r.agenda ?? []).join(', '))}</td></tr>`).join('')}</tbody></table></div>
<p class="sub">조례안은 회기 시작 전에 의회에 내야 합니다. 단계별 마감(입법예고ㆍ심의회 등 ‘의회 ○일 전’)은 법제 담당 부서의 절차 안내를 받아 기관 절차에 넣으면 회기마다 셈해 드립니다.${ss.source ? ` 출처: ${h(ss.source)}.` : ''} 일정은 사정에 따라 바뀔 수 있습니다.</p>`;
  const rows = ss.rows.map((r) => `<tr class="${r === ss.next ? 'next' : r.steps[0]?.passed ? 'late' : ''}"><td><b>${h(r.name)}</b>${r === ss.next ? ' <span class="pick">맞출 수 있는 가장 이른 회기</span>' : ''}<br><small>${h(d(r.start))}~${h(d(r.end))}</small>${r.submit ? `<br><small>${h(r.submit)}</small>` : ''}</td>${r.steps.map((s) => `<td>${s.passed ? '<s>' : ''}${h(d(s.due))}${s.passed ? '</s>' : ''}</td>`).join('')}</tr>`).join('');
  return `<h3>시의회 회기별 마감(의회 기준 계산)</h3><div class="scroll"><table class="sched"><thead><tr><th>회기</th>${heads.map((s) => `<th>${h(s.title)}<br><small>의회 ${s.council}일 전</small></th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
<p class="sub">회기 시작일에서 단계마다 정한 ‘의회 ○일 전’을 뺀 날입니다. 줄 그은 날은 지났습니다. 조례규칙심의회 일정표가 나온 회기는 위 일정표가 우선합니다.${ss.source ? ` 출처: ${h(ss.source)}.` : ''} 일정은 의정 여건에 따라 바뀔 수 있습니다.</p>`;
}

/** 조례규칙심의회 일정 —오늘 기준 맞출 수 있는 가장 이른 차수를 표시 */
function scheduleTable(sch, source) {
  if (!sch?.rows?.length) return sessionTable(sch?.sessions);
  const d = (s) => (s ? s.split('-').map((x, i) => (i ? +x : x.slice(2))).join('. ') + '.' : ''); // 2026-09-04 → 26. 9. 4.
  const rows = sch.rows.map((r) => `<tr class="${r.status}${r === sch.next ? ' next' : ''}"><td><b>${h(d(r.board))}</b>${r === sch.next ? ' <span class="pick">맞출 수 있는 가장 이른 차수</span>' : ''}</td><td>${h(d(r.pre))}</td><td>${h(d(r.review1))}</td><td>${h(d(r.notice))}</td><td>${h(d(r.review2))}</td><td>${h(r.session)}</td><td>${r.status === 'past' ? '지난 심의회' : r.status === 'late' ? `지남: ${h(r.missed.join(', '))}` : '가능'}</td></tr>`).join('');
  return `<h3>조례규칙심의회 일정</h3><div class="scroll"><table class="sched"><thead><tr><th>심의회</th><th>사전심사 요청</th><th>1차 심사 요청</th><th>입법예고</th><th>2차 심사 요청</th><th>의회 회기</th><th>오늘 기준</th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="sub">${source ? `출처: ${h(source)}에 실린 ${sch.year ? h(sch.year) + '년 ' : ''}조례규칙심의회 일정표. ` : ''}${sch.next ? '' : sch.rows.some((r) => r.status === 'late') ? '모든 단계를 맞출 수 있는 차수는 없습니다 — 일부 단계 마감만 지난 차수(“지남: …”)에 올릴 수 있는지와 다음 일정은 법무담당관에 확인하세요. ' : '일정표의 차수는 모두 마감이 지났습니다 — 다음 일정은 법무담당관에 확인하세요. '}일정은 상황에 따라 바뀔 수 있습니다.</p>${sessionTable(sch.sessions)}`;
}

export function noticeSection(notice, file) {
  if (!notice) return '';
  const body = notice.blocks.map((b) => (b.style === 'blank' ? '<p class="blank"></p>' : `<p class="${b.style}">${h(b.text.trim())}</p>`)).join('');
  return `<div class="notice"><div class="no">${h(notice.numberLine)}</div><h3>${h(notice.title)}</h3>${body}</div>
${notice.council ? `<p class="sub"><b>${h(notice.council.ruleNote ?? notice.council.note)}</b> — 예고 명의를 ${h(notice.council.name)} 의장으로, 의견 제출처를 ${h(notice.council.office)}로 적었습니다.${notice.council.rule ? ' 의회규칙은 조례안 예고(지방자치법 제77조) 대상이 아니라 예고 여부·근거를 의회사무처에 확인하세요.' : ''}</p>` : ''}${notice.submitCheck ? `<p class="sub"><b>${h(notice.submitCheck)}</b> — 예고문은 단체장 명의로 두었습니다. 의원 발의로 낼지 의회사무처와 확인하세요.</p>` : ''}<ul class="sitems sub"><li>${notice.deadline ? `의견제출 마감 <b>${h(notice.deadline)}</b> <span title="공고일 ${h(notice.start)} 기준, 토·일·공휴일이면 다음 날">(예고기간 ${notice.days}일)</span>${notice.deadlineUnsure ? ' — 이 해는 음력 공휴일 표가 없으니 마감일이 공휴일인지 확인하세요' : ' — 임시공휴일은 따로 확인'}` : notice.council ? `예고기간은 ${h(notice.council.name)} 회의규칙으로 정한 기간(5일 이상)이라 마감일을 계산하지 않았습니다(빈칸).` : '공고일을 정하지 않아 날짜는 빈칸입니다 — 예고기간은 20일 이상.'}</li><li>공고 번호·제출처는 확인해 채우세요.</li>${notice.regulationAttach ? '<li title="규제 신설·강화에 해당할 때만 붙입니다">붙임 규제영향분석서: 규제 신설·강화가 아니면 그 줄을 지우세요.</li>' : ''}${file ? `<li>한글 파일 <code>${h(String(file).split(/[\\/]/).pop())}</code></li>` : ''}</ul>`;
}
