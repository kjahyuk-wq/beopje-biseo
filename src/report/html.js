/**
 * 분석 결과 → 한 장짜리 HTML 보고서 (외부 파일 없이 열림).
 *
 *   왼쪽: 의안 목록 (회신 필요 / 의견 없음 / 공포됨 …)
 *   오른쪽: 선택한 의안 — 탭 4개
 *     검토의견      회신 여부·AI 요약·의견 카드 (서식에 들어간 그대로)
 *     자치법규 영향  우리 기관(본청)·소속 시·군·구로 묶고 기관·정도로 거름
 *     개정 내용      제안이유·개정 지시·신구조문대비표
 *     대조 점검      개정문 ↔ 대비표 대조 결과(자구 오류 포함)
 */
import { describeOp } from '../bill/amend-text.js';
import { diffChars } from '../bill/diff.js';
import { locKey } from '../bill/location.js';
import { citeLocText, todoLine } from '../impact/assess.js';
import { selfCheckText } from './amend-html.js';
import { getHome, orgLabel } from '../home.js';
import { eulReulOr } from '../ordinance/josa.js';
import { aiLabel } from '../llm/replay.js';
import { dotDate } from '../law/api.js';
import { h, REPORT_TOKENS, REPORT_UNIFY } from './style.js';
import { escRe } from '../bill/text.js';

const br = (s) => h(s).replace(/\n/g, '<br>');
const DASHES = /([-－‐‑–—―─]{3,})/;

// 우리 기관(설정) — renderReport가 부를 때 정한다. 우리 기관이 맨 앞, 나머지는 가나다순
let HOME = getHome();
const orgShort = (org = '') => orgLabel(org, HOME) || org;
const orgOrder = (org) => (org === HOME.org ? 0 : 1);
/** 지시 설명 — 부칙ㆍ장 제목 지시를 대조했으면 “해석 실패”ㆍ“대조 안 함” 말을 뺀다(옆 칸의 일치ㆍ불일치와 어긋나지 않게, 2026. 12. 23.) */
const checkedText = (op, st) => (!['ok', 'error'].includes(st.status) ? describeOp(op)
  : op.type === 'unknown' && /^부칙 개정 지시/.test(op.why ?? '') ? op.text : describeOp(op).replace(/ \(장·절 제목 — 조문 대조 안 함\)$/, ''));

/** 조례 이름에서 기관명 떼기: “대전광역시 유성구 ○○ 조례” → “○○ 조례” (띄어쓰기가 달라도) */
/** 검색 결과가 쪽 수 상한에서 잘렸거나 후보 조례의 조문을 받지 못했을 때(조회 실패) 경고 */
const truncNote = (im) => (im.truncated ? `<p class="empty" style="color:#8a5300">⚠ 법제처 검색 결과 ${im.truncated.total}건 중 ${im.truncated.read}건까지만 확인했습니다 — 빠진 조례가 있을 수 있습니다.</p>` : '')
  + (im.errors?.length ? `<p class="empty" style="color:#8a5300">⚠ 후보 ${im.errors.length}건은 법제처에서 조문을 받지 못해 영향 판단에서 빠졌습니다 — 조회 실패, 결과 확인 필요<br><span class="sub">${im.errors.slice(0, 5).map(h).join('<br>')}${im.errors.length > 5 ? `<br>… 그 밖에 ${im.errors.length - 5}건` : ''}</span></p>` : '');

function stripOrg(name, org) {
  const key = String(org ?? '').replace(/\s+/g, '');
  let i = 0, n = 0;
  while (i < name.length && n < key.length) {
    if (name[i] !== ' ') { if (name[i] !== key[n]) return name; n++; }
    i++;
  }
  return n === key.length && name.slice(i).trim() ? name.slice(i).trim() : name;
}

const LEVEL = { high: ['높음', 'high'], medium: ['중간', 'medium'], low: ['낮음', 'low'], none: ['무관', 'none'] };
const RANK = { high: 3, medium: 2, low: 1, none: 0 };
const STATUS = { ok: ['일치', 'ok'], error: ['불일치', 'high'], warn: ['확인할 것', 'medium'], unverifiable: ['대조 불가', 'none'], pending: ['—', 'none'] };

/* ── 판정 ─────────────────────────────────────────── */

export function verdict(r) {
  const op = r.opinion;
  if (r.check.summary.mode === 'guideline') return { key: 'guide', label: '지침형', note: '개정문 없이 대비표만 있는 행정규칙 개정안' };
  if (r.bill.meta?.promulgated) return { key: 'done', label: '공포됨', note: `${r.bill.meta.promulgated} — 영향 조례 확인용` };
  if (op?.rows?.length) return { key: 'reply', label: `회신 필요 ${op.rows.length}건`, note: op.file ? '검토의견서 작성됨' : '서식 없음' };
  // 의견 행은 없어도 영향이 큰 자치법규나 업무·재정 판단이 남으면 '의견 없음'으로 끝내지 않는다(전반검토3 Codex 13) — 소관 부서 확인
  const heavy = attention(r.impact);
  if (op && heavy) return { key: 'check', label: '회신 여부 확인', note: `의견 초안은 없지만 영향 높음·중간 자치법규 ${heavy}건 — 업무·재정 영향을 소관 부서가 판단한 뒤 회신 여부를 정하세요` };
  // 부처 회신 의견은 없어도 조례 위임이 새로 생기거나 없어지면 우리 할 일이 남는다(입법예고 정답지 o-11, 2026. 12. 16. 판단 — 조례 제정은 부처 의견이 아니라 우리 일)
  const todo = op && todoLine(r);
  if (todo) return { key: 'none', label: '회신 의견 없음 · 할 일 있음', note: `부처 회신 의견 없음 — ${todo}` };
  if (op) return { key: 'none', label: '의견 없음', note: r.impact?.errors?.length ? '회신 불필요 — 단, 영향 조회 일부 실패(확인 필요)' : '회신 불필요' };
  return { key: 'todo', label: '검토 전', note: '' };
}
const attention = (im) => (im?.ordinances ?? []).filter((o) => RANK[o.level] >= 2).length;

/* ── 공통 조각 ────────────────────────────────────── */

function diffSides(segs) {
  const a = segs.map((s) => s.t === 'ins' ? '' : s.t === 'del' ? `<del>${h(s.s)}</del>` : h(s.s)).join('');
  const b = segs.map((s) => s.t === 'del' ? '' : s.t === 'ins' ? `<ins>${h(s.s)}</ins>` : h(s.s)).join('');
  return [a, b];
}
function condense(segs, keep = 22) {
  return segs.map((s, i) => {
    if (s.t !== 'eq') return s;
    const c = [...s.s];
    const first = i === 0, last = i === segs.length - 1;
    if (first && c.length > keep) return { t: 'eq', s: '… ' + c.slice(-keep).join('') };
    if (last && c.length > keep) return { t: 'eq', s: c.slice(0, keep).join('') + ' …' };
    if (!first && !last && c.length > keep * 2 + 4) return { t: 'eq', s: c.slice(0, keep).join('') + ' … ' + c.slice(-keep).join('') };
    return s;
  });
}
function diffHtml(segs, labels = ['개정문', '대비표']) {
  const [a, b] = diffSides(condense(segs));
  return `<div class="diff"><div><span class="lab">${h(labels[0])}</span>${a}</div><div><span class="lab">${h(labels[1])}</span>${b}</div></div>`;
}
function dashLine(line) {
  if (!DASHES.test(line)) return h(line);
  return line.split(DASHES).map((p) => DASHES.test(p) ? '<span class="dash" title="현행과 같음">⋯</span>' : p.trim() ? `<mark>${h(p)}</mark>` : h(p)).join('');
}
const cell = (text, fmt = h) => text ? text.split('\n').map(fmt).join('<br>') : '<span class="muted">—</span>';
const badge = (text, tone) => `<span class="badge ${tone}">${h(text)}</span>`;

/* ── 탭 1: 검토의견 ───────────────────────────────── */

function opinionTab(r) {
  const op = r.opinion;
  const v = verdict(r);
  if (!op) return `<p class="empty">검토의견을 만들지 않았습니다. <code>--opinion</code>으로 실행하면 작성합니다.</p>`;
  const ai = op.ai;
  const aiBox = ai?.summary ? `<section class="callout">
      <div class="callout-title">AI 검토 요약</div>
      <p>${h(ai.summary)}</p>
      ${ai.departments?.length ? `<p class="sub">검토 분야 · ${ai.departments.map(h).join(' · ')}</p>` : ''}
      <p class="sub">${h(aiLabel(ai))} · 참고 자료: 개정 조항 ${ai.evidence?.items.length ?? 0}개, ${h(HOME.short)} 자치법규 조문 ${ai.evidence?.ordinances.length ?? 0}개${ai.dropped?.length ? ` · 근거가 맞지 않아 뺀 의견 ${ai.dropped.length}건` : ''}</p>
    </section>` : ai?.error ? `<p class="empty">AI 의견을 만들지 못했습니다: ${h(ai.error)}</p>` : !ai && v.key !== 'done' && v.key !== 'guide' ? '<p class="empty">AI 미사용 — 규칙으로 뽑은 영향 의견만 있습니다.</p>' : '';

  const head = v.key === 'reply'
    ? `<div class="verdict reply"><b>회신 필요 · 의견 ${op.rows.length}건</b>${op.file ? `<span>검토의견서: <a href="${h(fileUrl(op.file))}" download>${h(op.file.split(/[\\/]/).pop())}</a> (서식 ${h(op.form)})</span>${op.formWarning ? `<span>${h(op.formWarning)}</span>` : ''}` : `<span>${h(op.skipped ?? '')}</span>`}</div>`
    // AI 요약이 있으면 판단 근거는 아래 요약 상자에만 — 같은 글을 두 번 보이지 않게
    : `<div class="verdict ${v.key}"><b>${h(v.label)}</b><span>${h(v.key === 'none' && ai?.summary && !todoLine(r) ? '회신하지 않아도 됩니다 (기한 안에 회신하지 않으면 의견 없음으로 처리). 판단 근거는 아래 AI 검토 요약에 있습니다.' : op.skipped ?? v.note)}</span></div>`;

  const cards = op.rows.map((x, i) => `
    <article class="op-card">
      <header><span class="num">${i + 1}</span>${badge(x.kind === '내용' ? (x.category ?? '내용') : '조례 영향', x.kind === '내용' ? 'medium' : 'low')}${x.confidence ? `<span class="sub">확신 ${h(x.confidence)}</span>` : ''}</header>
      <dl>
        <dt>개정안</dt><dd>${br(x.provision)}</dd>
        <dt>수정안</dt><dd>${br(x.revision)}</dd>
        <dt>사유</dt><dd>${br(x.reason)}</dd>
      </dl>
    </article>`).join('');

  // 회신서에는 넣지 않고 담당자만 볼 것 — 종류를 평소 말로 (내부 이름 “자구·참고·내용”을 그대로 보이지 않게)
  const NOTE_KIND = { 자구: '문구 오류', 참고: '지자체 언급 조항', 내용: '확신 낮은 의견' };
  // 사유가 제목으로 시작하면 같은 문장을 두 번 쓰지 않는다
  const noteBody = (n) => (n.reason?.startsWith(n.label) ? n.reason.slice(n.label.length).replace(/^\s*[—:-]\s*/, '') : n.reason);
  // 우리 할 일(조례 제정ㆍ정비)이 든 참고가 있으면 펼쳐 둔다 — 회신서에는 안 넣어도 놓치면 안 된다
  const notes = op.notes?.length ? `<details class="fold"${op.notes.some((n) => n.todo) ? ' open' : ''}><summary><span class="fold-title">회신서에 넣지 않은 참고 사항 ${op.notes.length}건<span class="sub">부처에 보낼 의견은 아니지만 담당자가 알아 두면 좋은 것</span></span></summary>
      <ul class="sub">
        <li title="개정문과 신·구조문대비표가 서로 다르거나 글자가 틀린 곳 — 부처 법제 심사에서 고칠 몫입니다">문구 오류: 대비표와 다르거나 글자가 틀린 곳(회신 안 함)</li>
        <li>지자체 언급 조항: “지방자치단체는 …”처럼 우리 업무가 생길 수 있는 조항</li>
        <li>확신 낮은 의견: AI가 근거가 약하다고 본 의견</li>
      </ul>
      <ul class="plain">${op.notes.map((n) => `<li>${n.todo ? badge('우리 할 일', 'medium') : badge(NOTE_KIND[n.kind] ?? n.kind, 'none')} <b>${h(n.label)}</b>${noteBody(n) ? `<div>${br(noteBody(n))}</div>` : ''}${n.provision ? `<div class="quote">${br(n.provision)}</div>` : ''}</li>`).join('')}</ul></details>` : '';
  return head + aiBox + cards + notes;
}

/* ── 탭 2: 자치법규 영향 ─────────────────────────── */

/**
 * 이 법을 인용하지 않았지만 같은 일을 하는 우리 조례 — 검토의견 근거 수집(evidence.js)이 주제어로 찾은 조문.
 * 영향 표는 “이 법을 인용한 조문”만 보므로, AI 의견이 근거로 댄 조례가 표에 없거나 ‘무관’으로 보일 수 있다.
 * 회신 의견 카드의 근거 칸·본문에 조례명이 나오면 그 의견 번호를 붙인다. 0건이면 숨긴다.
 */
export function relatedSection(r) {
  // 조문 자체가 이 법을 「」로 인용하면 ‘인용하지 않은 조례’가 아니다 — 그런 조문은 영향 표 몫이라 뺀다
  const law = r.bill?.lawName;
  const rel = (r.opinion?.related ?? []).filter((o) => !(law && o.text?.includes(`「${law}」`)));
  if (!rel.length) return '';
  const rows = r.opinion.rows ?? [];
  const label = (o) => o.article.replace(/\(.*\)$/, '');
  // “제12조”가 “제12조의2”에 걸리지 않게 조 번호 뒤가 숫자·‘의+숫자’가 아닐 때만 (“제12조의2의 센터”는 맞음)
  const hasArt = (t, art) => new RegExp(`${escRe(art)}(?![0-9]|의\\s*[0-9])`).test(t);
  const textOf = (x) => [x.reason, x.provision, x.revision].map((t) => String(t ?? '')).join('\n');
  // 의견 본문·근거 칸에 조례명이 있으면 근거로 댄 것. 조 번호까지 맞는 항목이 있으면 그 조에만, 없으면 그 조례의 모든 항목에
  const usedBy = (o) => rows.map((x, i) => {
    if (x.kind !== '내용') return 0;
    const t = textOf(x);
    if (!t.includes(o.name)) return 0;
    const same = rel.filter((y) => y.name === o.name);
    const exact = same.filter((y) => hasArt(t, label(y)));
    return (exact.length ? exact.includes(o) : true) ? i + 1 : 0;
  }).filter(Boolean);
  // 검토의견이 근거로 댄 조문을 먼저
  const items = rel.map((o) => ({ o, nums: usedBy(o) })).sort((a, b) => (b.nums.length ? 1 : 0) - (a.nums.length ? 1 : 0)).map(({ o, nums }) => {
    const imp = r.impact?.ordinances?.find((x) => x.name === o.name);
    const art = label(o);
    const title = o.article.match(/\((.*)\)$/)?.[1];
    return `<li><div>${nums.length ? `${badge(`검토의견 ${nums.join('·')}번 근거`, 'medium')} ` : ''}<b>${h(o.name)}</b> ${h(art)}${title ? `(${h(title)})` : ''}${o.words?.length ? ` <span class="sub">찾은 낱말: ${o.words.map(h).join(', ')}</span>` : ''}${o.link ? ` · <a href="${h(o.link)}" target="_blank" rel="noopener">원문 ↗</a>` : ''}</div>
        ${imp ? `<div class="sub">이 조례의 다른 조문이 이 법을 인용해 위 영향 표에 ‘${h(LEVEL[imp.level]?.[0] ?? imp.level)}’으로 있습니다 — 이 조문은 인용이 아니라 주제어로 찾았습니다.</div>` : ''}
        <div class="quote">${h(o.text)}</div></li>`;
  }).join('');
  return `<section class="callout soft related"><div class="callout-title">이 법을 인용하지 않았지만 같은 일을 하는 우리 조례(주제어로 찾음) <span class="sub">${rel.length}건</span></div>
      <p class="sub">법령명·신설 조 제목의 낱말로 ${h(HOME.org)} 조례를 찾아 검토의견의 근거 자료로 쓴 조문입니다. 영향 등급은 매기지 않았습니다.</p>
      <ul class="plain">${items}</ul></section>`;
}

function impactTab(r, idx) {
  const im = r.impact;
  if (!im) return '<p class="empty">영향 조회를 하지 않았습니다. <code>--impact</code>로 실행하면 찾습니다.</p>';
  if (im.error) return `<p class="empty">조회하지 못했습니다: ${h(im.error)}</p>`;
  if (im.skipped) return `<p class="empty">${h(im.skipped)}</p>`;

  const local = im.local?.length ? `<section class="callout soft"><div class="callout-title">지자체를 직접 언급하는 개정 조항</div>
      <ul class="plain">${im.local.map((l) => `<li><b>안 ${h(locKey(l.loc))}${l.part ? ' ' + h(l.part) : ''}</b> <span class="sub">${l.keywords.map(h).join(', ')}</span>${l.todo ? `<div>${badge('우리 할 일', 'medium')} ${h(l.todo)}</div>` : ''}<div class="quote">${h(l.snippet)}</div></li>`).join('')}</ul></section>` : '';

  const related = relatedSection(r);
  if (!im.ordinances.length) return `${local}${related}<p class="empty">「${h(im.lawName)}」${eulReulOr(im.lawName)} 인용한 ${h(HOME.org)} 조례·규칙이 없습니다. (본문 검색 후보 ${im.candidates}건 확인)</p>${truncNote(im)}`;

  const groups = new Map();
  for (const o of im.ordinances) { if (!groups.has(o.org)) groups.set(o.org, []); groups.get(o.org).push(o); }
  const orgs = [...groups.keys()].sort((a, b) => orgOrder(a) - orgOrder(b) || String(a).localeCompare(String(b), 'ko'));
  const countBy = (list, lv) => list.filter((o) => o.level === lv).length;

  const filters = `<div class="filters" data-bill="${idx}">
      <div class="chips" role="group" aria-label="기관">
        <button class="chip on" data-org="*">전체 <span>${im.ordinances.length}</span></button>
        ${orgs.map((o) => `<button class="chip" data-org="${h(o)}">${h(orgShort(o))} <span>${groups.get(o).length}</span></button>`).join('')}
      </div>
      <label class="toggle"><input type="checkbox" class="show-none"> 무관한 인용도 보기</label>
    </div>`;

  const summaryTable = `<table class="org-sum"><thead><tr><th>기관</th><th>높음</th><th>중간</th><th>낮음</th><th>무관</th></tr></thead><tbody>
      ${orgs.map((o) => { const l = groups.get(o); return `<tr><th>${h(orgShort(o))}</th>${['high', 'medium', 'low', 'none'].map((lv) => `<td class="${countBy(l, lv) ? lv : 'zero'}">${countBy(l, lv) || '·'}</td>`).join('')}</tr>`; }).join('')}
    </tbody></table>`;

  const ordRow = (o) => {
    const [label, tone] = LEVEL[o.level];
    const top = o.citations[0];
    const cites = o.citations.map((c) => `<li>
        <div>${badge(LEVEL[c.level][0], LEVEL[c.level][1])} <b>${h(c.article.label)}</b>${c.article.title ? `(${h(c.article.title)})` : ''} · 인용 ${h(citeLocText(c))}${c.count > 1 ? ` · ${c.count}회` : ''}${c.via !== '직접 인용' ? ` · ${h(c.via)}` : ''}</div>
        <div>${c.reasons.map(h).join('<br>')}</div>
        <div class="quote">${h(c.snippet)}</div></li>`).join('');
    const am = o.amend;
    const amendTag = !am ? '' : am.error ? '<span class="tag">정비 판단 실패</span>'
      : am.failed ? '<span class="tag warn">정비안 실패 — 지시 모두 거부</span>' : am.noChange ? '<span class="tag ok">정비 불필요</span>' : `<span class="tag warn">정비안 ${am.edits}건${am.rejected ? ` · 거부 ${am.rejected}건(확인할 것)` : ''}</span>`;
    const amendBox = !am ? '' : `<div class="amend-box ${am.noChange ? 'ok' : am.error ? '' : 'warn'}"><b>정비 판단</b> ${am.error ? h(am.error) : h(am.summary)}${am.files ? `<div><a href="${h(fileUrl(am.files.html))}">정비안 보기 ↗</a> · 한글: <code>${h(am.files.hwpx.split(/[\\/]/).pop())}</code>${am.check ? ` · ${h(selfCheckText(am.check, am.annex))}` : ''}</div>` : ''}</div>`;
    return `<details class="ord" data-level="${o.level}" data-org="${h(o.org)}"${o.level === 'none' ? ' hidden' : ''}>
        <summary>${badge(label, tone)}<span class="ord-name">${h(stripOrg(o.name, o.org))}</span>${o.basis ? '<span class="tag">근거 법령</span>' : ''}${amendTag}<span class="ord-why">${h(top.article.label)} · ${h(top.reasons[0] ?? '')}</span></summary>
        <div class="ord-body"><p class="sub"><a href="${h(o.link)}" target="_blank" rel="noopener">${h(o.name)} ↗</a>${o.department ? ` · ${h(o.department)}` : ''}${o.effective ? ` · 시행 ${h(dotDate(o.effective))}` : ''}</p>${amendBox}<ul class="plain">${cites}</ul></div>
      </details>`;
  };

  const lists = orgs.map((o) => {
    const list = groups.get(o);
    const visible = list.filter((x) => x.level !== 'none').length;
    return `<section class="org-group" data-org="${h(o)}">
        <h4>${h(orgShort(o))} <span class="sub">${list.length}건${list.length - visible ? ` (무관 ${list.length - visible})` : ''}</span></h4>
        ${visible ? '' : '<p class="empty small only-none">이번 개정과 무관한 인용만 있습니다.</p>'}
        ${list.map(ordRow).join('')}
      </section>`;
  }).join('');

  const head = `${im.others?.length ? `<p class="sub">이 안이 함께 고치는 법령도 맞대었습니다: ${im.others.map((o) => `「${h(o.lawName)}」(${o.from === 'addenda' ? '부칙의 다른 법률 개정' : '일괄개정'})`).join(', ')}</p>` : ''}<p class="lead">「${h(im.lawName)}」${eulReulOr(im.lawName)} 인용한 ${h(HOME.org)}${HOME.local ? `·${h(HOME.local)}` : ''} 조례·규칙 <b>${im.ordinances.length}건</b>${attention(im) ? ` — 확인할 것 <b class="t-medium">${attention(im)}건</b>` : ''} <span class="sub">(본문 검색 후보 ${im.candidates}건 중 조문에서 실제 인용을 확인한 것)</span></p>${truncNote(im)}`;
  return head + local + summaryTable + filters + lists + related;
}

/* ── 탭 3: 개정 내용 ─────────────────────────────── */

function contentTab(r) {
  const guide = r.check.summary.mode === 'guideline';
  const rows = guide
    ? r.table.rows.map((row) => {
      if (!row.changes.length) return `<tr class="${row.heading ? 'heading' : ''}"><td>${cell(row.old)}</td><td>${cell(row.new)}</td></tr>`;
      const [a, b] = diffSides(diffChars(row.old, row.new));
      return `<tr class="chg"><td>${a.replace(/\n/g, '<br>')}</td><td>${b.replace(/\n/g, '<br>')}</td></tr>`;
    }).join('')
    : r.table.rows.map((row) => row.docHeader
      ? `<tr class="dochead"><td colspan="2">${h(row.docHeader)}</td></tr>`
      : `<tr class="${row.changes.length ? 'chg' : ''}"><td>${cell(row.old)}</td><td>${cell(row.new, dashLine)}</td></tr>`).join('');
  const ops = r.amend.ops.length ? `<h4>개정 지시</h4><ol class="ops">${r.amend.ops.map((op) => `<li>${h(describeOp(op))}${op.body?.length ? `<div class="quote">${op.body.map(h).join('<br>')}</div>` : ''}</li>`).join('')}</ol>` : '';
  const reason = r.bill.reason?.length ? `<h4>제안이유</h4><div class="prose">${r.bill.reason.map((p) => `<p>${h(p)}</p>`).join('')}</div>` : '';
  const addenda = r.bill.addenda?.some((l) => l.trim()) ? `<h4>부칙</h4><div class="prose">${r.bill.addenda.filter((l) => l.trim()).map((p) => `<p>${h(p)}</p>`).join('')}</div>` : '';
  return `${reason}${ops}${addenda}<h4>신·구조문대비표 <span class="sub">${r.table.rows.length}행 · 노란 줄이 바뀐 곳, ⋯ 는 현행과 같은 부분</span></h4>
    <div class="scroll"><table class="cmp"><thead><tr><th>현행</th><th>개정안</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

/* ── 탭 4: 대조 점검 ─────────────────────────────── */

function checkTab(r) {
  const s = r.check.summary;
  if (s.mode === 'guideline') return '<p class="empty">개정문이 없는 지침형이라 대조하지 않았습니다. 바뀐 글자는 ‘개정 내용’ 탭의 대비표에 표시됩니다.</p>';
  const issues = r.check.issues.map((x) => `<li class="issue ${x.level === 'error' ? 'high' : x.level === 'warn' ? 'medium' : 'low'}">
      <b>${x.level === 'error' ? '오류' : x.level === 'warn' ? '경고' : '참고'}</b> ${h(x.title)}${x.detail ? `<div class="sub">${h(x.detail)}</div>` : ''}${x.diff ? diffHtml(x.diff, x.diffLabels) : ''}</li>`).join('');
  const ops = r.amend.ops.map((op, i) => {
    const st = r.check.opStatus[i];
    const [label, tone] = STATUS[st.status];
    return `<tr><td>${i + 1}</td><td>${h(checkedText(op, st))}</td><td>${badge(label, tone)}${st.notes.length ? `<div class="sub">${st.notes.map(h).join('<br>')}</div>` : ''}</td></tr>`;
  }).join('');
  return `<p class="lead" title="개정문과 신·구조문대비표를 따로 해석해 규칙으로 맞춰 봤습니다.">개정문과 대비표 대조: 개정 지시 ${s.ops}건 중 <b>${s.opsOk}건 일치</b>${s.errors ? ` · 오류 <b class="t-high">${s.errors}</b>` : ''}${s.warnings ? ` · 경고 ${s.warnings}` : ''} <span class="sub" title="자구 오류는 부처 법제 심사 몫입니다">(자구 오류는 회신 안 함)</span></p>
    ${issues ? `<ul class="plain issues">${issues}</ul>` : '<p class="ok-line">모든 개정 지시가 대비표와 일치합니다.</p>'}
    <div class="scroll"><table class="grid"><thead><tr><th>#</th><th>개정 지시 (해석)</th><th>대비표</th></tr></thead><tbody>${ops}</tbody></table></div>`;
}

/* ── 의안 하나 ───────────────────────────────────── */

function billView(r, idx) {
  const v = verdict(r);
  const title = r.bill.title ?? (r.bill.lawName ? `${r.bill.lawName} ${r.bill.amendKind ?? ''}개정안` : r.file.replace(/\.hwpx?$/i, ''));
  const meta = [r.bill.meta?.proposer, r.bill.meta?.date && `발의 ${r.bill.meta.date}`, r.bill.meta?.reviewed, r.bill.meta?.promulgated].filter(Boolean);
  const im = r.impact;
  const tabs = [
    ['opinion', '검토의견', r.opinion?.rows?.length || ''],
    ['impact', '자치법규 영향', im?.ordinances ? `${attention(im) ? attention(im) + '/' : ''}${im.ordinances.length}` : ''],
    ['content', '개정 내용', ''],
    ['check', '대조 점검', r.check.summary.errors ? `오류 ${r.check.summary.errors}` : ''],
  ];
  return `<article class="bill" id="bill-${idx}" data-idx="${idx}" hidden>
    <header class="bill-head">
      <div class="bill-verdict">${badge(v.label, v.key)}</div>
      <h2>${h(title)}</h2>
      <p class="sub">${meta.map(h).join(' · ')}${meta.length ? ' · ' : ''}<code>${h(r.file)}</code></p>
    </header>
    <nav class="tabs" role="tablist">${tabs.map(([k, label, n], i) => `<button role="tab" class="tab${i === 0 ? ' on' : ''}" data-tab="${k}">${h(label)}${n !== '' ? ` <span>${h(n)}</span>` : ''}</button>`).join('')}</nav>
    <section class="panel" data-panel="opinion"><h3 class="print-title">검토의견</h3>${opinionTab(r)}</section>
    <section class="panel" data-panel="impact" hidden><h3 class="print-title">자치법규 영향</h3>${impactTab(r, idx)}</section>
    <section class="panel" data-panel="content" hidden><h3 class="print-title">개정 내용</h3>${contentTab(r)}</section>
    <section class="panel" data-panel="check" hidden><h3 class="print-title">대조 점검</h3>${checkTab(r)}</section>
  </article>`;
}

/* ── 전체 ────────────────────────────────────────── */

/** 결과 파일 링크 — 명령줄은 file:/// 경로, 웹은 서버가 준 주소 (renderReport의 fileUrl) */
const localFileUrl = (f) => 'file:///' + String(f).replace(/\\/g, '/').replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:');
let fileUrl = localFileUrl;

export function renderReport(results, { fileUrl: link, home } = {}) {
  HOME = home ?? getHome();
  fileUrl = link ?? localFileUrl;
  const order = { reply: 0, check: 0.5, none: 1, done: 2, guide: 3, todo: 4 };
  const items = results.map((r, idx) => ({ r, idx, v: verdict(r) })).sort((a, b) => order[a.v.key] - order[b.v.key]);
  const count = (k) => items.filter((x) => x.v.key === k).length;
  const totalAttn = results.reduce((n, r) => n + attention(r.impact), 0);
  const date = new Date().toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' });

  const side = items.map(({ r, idx, v }) => `<a class="side-item" href="#bill-${idx}" data-idx="${idx}">
      <span class="side-title">${h(r.bill.lawName ?? r.file.replace(/\.hwpx?$/i, ''))}</span>
      <span class="side-meta">${badge(v.label, v.key)}${attention(r.impact) ? `<span class="sub">조례 확인 ${attention(r.impact)}</span>` : ''}</span></a>`).join('');

  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>법령안 검토 보고서</title>
<style>
${REPORT_TOKENS}
:root{--ins:#cdecd8;--del:#f6d3ce}
*{box-sizing:border-box}html{scroll-behavior:smooth}
${REPORT_UNIFY}
.top{padding:14px 18px 0;background:#fff}
.top h1{margin:0;padding:0;border:0}
.layout{display:grid;grid-template-columns:260px minmax(0,1fr)}
/* 왼쪽 의안 목록 — 고른 줄은 옅은 파랑 + 왼쪽 파란 선 */
.side{position:sticky;top:0;align-self:start;height:100vh;overflow:auto;border-right:1px solid var(--line);background:var(--stripe)}
.side::before{content:"의안 목록";display:block;padding:5px 10px;background:var(--head);border-bottom:1px solid var(--line);font-size:12.5px;font-weight:700;color:var(--fg-head)}
.side-item{display:block;padding:7px 10px;border-bottom:1px solid var(--line-weak);background:#fff;color:inherit;font-size:13px}
.side-item:hover{background:var(--hover);text-decoration:none}.side-item.on{background:var(--blue-bg);box-shadow:inset 3px 0 0 var(--accent)}
.side-title{display:block;font-weight:700;line-height:1.45;color:var(--navy)}.side-meta{display:flex;gap:8px;align-items:center;margin-top:3px}
main{max-width:none;margin:0;padding:12px 18px 64px;min-width:0}
.bill-head h2{margin:4px 0 2px;font-size:17px;line-height:1.4;color:var(--navy)}
.badge.high{background:var(--high-bg);color:var(--high)}.badge.medium,.badge.reply{background:var(--medium-bg);color:var(--medium)}.badge.low{background:var(--low-bg);color:var(--low)}.badge.ok,.badge.none{background:var(--ok-bg);color:var(--ok)}
.badge.done,.badge.guide,.badge.todo{background:var(--none-bg);color:var(--none)}
/* 탭 — 각진 탭, 고른 탭은 위에 파란 선 */
.tabs{display:flex;gap:2px;border-bottom:1px solid var(--line);margin:12px 0;overflow-x:auto}
.tab{appearance:none;margin-bottom:-1px;border:1px solid var(--line);border-radius:3px 3px 0 0;background:var(--head);color:var(--fg-head);font:inherit;font-size:13px;padding:5px 14px;cursor:pointer;white-space:nowrap}
.tab:hover{background:var(--hover);color:var(--navy)}
.tab span{margin-left:4px;padding:0 5px;border:1px solid var(--line-weak);border-radius:2px;background:#fff;color:var(--fg-head);font-size:12px;font-weight:700}
.tab.on{background:#fff;border-bottom-color:#fff;box-shadow:inset 0 2px 0 var(--accent);color:var(--navy);font-weight:700}
.tab:focus-visible{outline-offset:-2px}
.panel{max-width:1040px}
.verdict{display:flex;flex-wrap:wrap;gap:2px 14px;align-items:baseline;margin:0 0 8px;padding:7px 10px;border:1px solid var(--line);border-left:3px solid var(--sub);background:var(--stripe);font-size:13px}
.verdict b{font-size:14px}.verdict.reply{border-color:var(--orange-line);border-left-color:var(--medium);background:var(--medium-bg)}.verdict.reply b{color:var(--medium)}.verdict.none{border-color:#c4e0cf;border-left-color:var(--ok);background:var(--ok-bg)}.verdict.none b{color:var(--ok)}.verdict.check{border-color:var(--orange-line);border-left-color:var(--medium);background:var(--medium-bg)}.verdict.check b{color:var(--medium)}
.callout{margin:0 0 8px;padding:8px 12px;border:1px solid var(--line);border-left:3px solid var(--accent);background:#fff;font-size:13.5px}
.callout.soft{border-left-color:#a9bbdb}.callout p{margin:4px 0}.callout-title{font-size:13px;font-weight:700;color:var(--navy)}
/* 의견 한 건 — 번호 줄 + 개정안·수정안·사유 표 */
.op-card{margin:-1px 0 0;padding:10px 12px;border:1px solid var(--line);background:#fff}
.op-card header{display:flex;gap:8px;align-items:center;margin-bottom:6px}
.num{display:inline-grid;place-items:center;min-width:22px;height:20px;padding:0 5px;border-radius:2px;background:var(--navy);color:#fff;font-size:12px;font-weight:700;font-variant-numeric:tabular-nums}
.op-card dl{display:grid;grid-template-columns:72px 1fr;margin:0;border:1px solid var(--line);border-bottom:0}
.op-card dt{padding:6px 8px;border-bottom:1px solid var(--line);border-right:1px solid var(--line);background:var(--head);color:var(--fg-head);font-size:12.5px;font-weight:700;text-align:center}
.op-card dd{margin:0;padding:6px 10px;border-bottom:1px solid var(--line);font-size:13.5px;line-height:1.75}
details.fold>ul.plain{padding:0 10px}details.fold>p.sub{padding:6px 10px}
ul.plain{list-style:none;padding:0;margin:6px 0}ul.plain>li{padding:8px 0;border-top:1px solid var(--line-weak);font-size:13px}ul.plain>li:first-child{border-top:0}
.lead{margin:0 0 8px;color:var(--fg)}.t-medium{color:var(--medium)}.t-high{color:var(--high)}
.empty{margin:0 0 8px;padding:10px 12px;border:1px dashed var(--line);background:var(--stripe);color:var(--sub);font-size:13px}.empty.small{margin:-1px 0 0;padding:5px 10px;border-style:solid;font-size:12.5px}
.org-sum{width:auto;min-width:360px;margin:6px 0 10px}.org-sum td{text-align:center;font-weight:700;font-variant-numeric:tabular-nums;min-width:56px}.org-sum tbody th{text-align:left}
.org-sum td.high{color:var(--high)}.org-sum td.medium{color:var(--medium)}.org-sum td.low{color:var(--low)}.org-sum td.none,.org-sum td.zero{color:var(--sub);font-weight:400}
/* 조회조건 줄 */
.filters{position:sticky;top:0;z-index:1;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;margin:0 0 8px;padding:4px 8px;border:1px solid var(--line);background:var(--stripe)}
.chips{display:flex;flex-wrap:wrap;gap:4px}
.chip{appearance:none;min-height:24px;padding:0 8px;border:1px solid var(--field);border-radius:3px;background:#fff;color:var(--fg);font:inherit;font-size:12.5px;cursor:pointer}
.chip span{color:var(--sub);font-size:12px;font-weight:700}.chip:hover{border-color:var(--accent);background:var(--hover);color:var(--navy)}
.chip.on{background:var(--accent);border-color:var(--accent);color:#fff}.chip.on span{color:#fff;opacity:.85}
.toggle{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;color:var(--fg-head);cursor:pointer}.toggle input{margin:0;width:14px;height:14px;accent-color:var(--accent)}
.org-group{margin:12px 0}.org-group h4{margin:0;padding:5px 10px;border:1px solid var(--line);background:var(--head);font-size:13.5px}
.ord{margin:-1px 0 0;border:1px solid var(--line);background:#fff}
.ord summary{display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 8px;align-items:baseline;padding:6px 10px;cursor:pointer;list-style:none}
.ord summary::-webkit-details-marker{display:none}.ord summary:hover{background:var(--hover)}
.ord-name{font-weight:700;color:var(--navy)}.ord-why{grid-column:2;color:var(--sub);font-size:12.5px}
.ord .tag{grid-column:2;justify-self:start;border:1px solid var(--line);background:#fff;font-weight:400}
.ord-body{padding:6px 10px 8px;border-top:1px solid var(--line-weak)}.ord-body>p{margin:0}
.tag.ok{color:var(--ok);border-color:#c4e0cf}.tag.warn{color:var(--medium);border-color:var(--orange-line)}
.amend-box{margin:6px 0 4px;padding:6px 10px;border:1px solid var(--line-weak);border-left:3px solid var(--sub);background:var(--stripe);font-size:13px}.amend-box.ok{border-left-color:var(--ok);background:var(--ok-bg)}.amend-box.warn{border-left-color:var(--medium);background:var(--medium-bg)}
.ord[data-level="high"]{border-left:3px solid var(--high)}.ord[data-level="medium"]{border-left:3px solid var(--medium)}
.prose p{margin:3px 0}ol.ops{margin:0;padding-left:26px}ol.ops li{margin:5px 0}
.cmp td{width:50%;padding:7px 10px;font-size:13.5px;line-height:1.75}.cmp tr.chg td{background:#fffbe8}.cmp tr.heading td{color:var(--sub)}.cmp tr.dochead td{background:var(--head);font-weight:700}
mark{background:var(--mark);color:inherit;border-radius:2px;padding:0 2px;text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:3px}.dash{color:var(--sub);letter-spacing:1px}
.grid td:first-child{width:36px;color:var(--sub);text-align:center}.grid td:last-child{width:220px}
ul.issues{margin:0 0 8px}.issues .issue{margin:-1px 0 0;padding:6px 10px;border:1px solid var(--line);border-left:3px solid;background:#fff}
.issue.high{border-left-color:var(--high)}.issue.high>b{color:var(--high)}.issue.medium{border-left-color:var(--medium)}.issue.medium>b{color:var(--medium)}.issue.low{border-left-color:var(--low)}.issue.low>b{color:var(--low)}
.diff{margin-top:6px;display:grid;gap:2px;font-size:13px}.diff>div{background:var(--stripe);padding:4px 8px}.lab{display:inline-block;min-width:52px;color:var(--sub);font-size:12px;font-weight:700;margin-right:6px}
ins{background:var(--ins);text-decoration:none;border-radius:2px;padding:0 2px}del{background:var(--del);border-radius:2px;padding:0 2px}
.side-select{display:none}
@media (max-width:860px){.layout{grid-template-columns:1fr}.side{display:none}.side-select{display:block;width:100%;margin:8px 0 0;height:28px;padding:0 6px;font:inherit;font-size:13px;border-radius:3px;border:1px solid var(--field);background:#fff;color:var(--fg)}
main{padding:10px 10px 56px}.op-card dl{grid-template-columns:56px 1fr}.org-sum{min-width:0}}
/* 24차 D40·D11: 휴대폰 탭은 줄을 바꿔 모두 보이게, 의안 1건이면 왼쪽 목록 없이 / 인쇄는 탭 내용 모두 */
.print-title{display:none}
@media (max-width:640px){.tabs{flex-wrap:wrap;overflow:visible}.tab{padding:5px 10px}}
.layout.single{grid-template-columns:minmax(0,1fr);max-width:1180px;margin:0 auto}.layout.single .side{display:none}.top.single .side-select{display:none!important}
.top.single{max-width:1180px;margin:0 auto}
@media print{.side,.side-select,.tabs,.filters,.toggle{display:none!important}.layout{display:block}.bill[hidden],.panel[hidden]{display:block!important}
.panel{max-width:none}.print-title{display:block;margin:18px 0 8px;padding:5px 10px;border:1px solid var(--line);background:var(--head);font-size:14px;color:var(--navy)}.panel:first-of-type .print-title{margin-top:8px}
.top{padding:0 0 8px}.bill+.bill{break-before:page}.ord{break-inside:avoid}.cmp td{font-size:12.5px}}
</style></head><body>
<header class="top${items.length === 1 ? ' single' : ''}">
  <h1>법령 제·개정안 검토 보고서</h1>
  <div class="stats"><span><b>${results.length}</b>건 검토</span><span><b style="color:var(--medium)">${count('reply')}</b>회신 필요</span>${count('check') ? `<span><b style="color:var(--medium)">${count('check')}</b>회신 여부 확인</span>` : ''}<span><b style="color:var(--ok)">${count('none')}</b>의견 없음</span>${count('done') ? `<span><b>${count('done')}</b>이미 공포</span>` : ''}${totalAttn ? `<span><b style="color:var(--low)">${totalAttn}</b>확인할 ${h(HOME.short)} 조례·규칙</span>` : ''}<span>${h(date)} 작성</span></div>
  <select class="side-select" aria-label="의안 선택">${items.map(({ r, idx, v }) => `<option value="${idx}">[${h(v.label)}] ${h(r.bill.lawName ?? r.file)}</option>`).join('')}</select>
</header>
<div class="layout${items.length === 1 ? ' single' : ''}">
  <nav class="side" aria-label="의안 목록">${side}</nav>
  <main>${results.map(billView).join('')}</main>
</div>
<script>
(() => {
  const bills = [...document.querySelectorAll('.bill')];
  const links = [...document.querySelectorAll('.side-item')];
  const select = document.querySelector('.side-select');
  const first = links[0]?.dataset.idx ?? '0';
  function show(idx) {
    bills.forEach((b) => { b.hidden = b.dataset.idx !== String(idx); });
    links.forEach((a) => a.classList.toggle('on', a.dataset.idx === String(idx)));
    if (select) select.value = String(idx);
    window.scrollTo({ top: 0 });
  }
  function fromHash() { const m = location.hash.match(/bill-(\\d+)/); show(m ? m[1] : first); }
  window.addEventListener('hashchange', fromHash);
  select?.addEventListener('change', () => { location.hash = 'bill-' + select.value; });
  fromHash();
  // 인쇄할 때는 접힌 칸을 모두 펼친다(탭 내용은 인쇄 규칙이 모두 보인다) — 인쇄가 끝나면 원래대로
  let closed = [];
  addEventListener('beforeprint', () => { closed = [...document.querySelectorAll('details:not([open])')]; closed.forEach((d) => { d.open = true; }); });
  addEventListener('afterprint', () => { closed.forEach((d) => { d.open = false; }); closed = []; });

  document.querySelectorAll('.bill').forEach((bill) => {
    const tabs = bill.querySelectorAll('.tab');
    tabs.forEach((t) => t.addEventListener('click', () => {
      tabs.forEach((x) => x.classList.toggle('on', x === t));
      bill.querySelectorAll('.panel').forEach((p) => { p.hidden = p.dataset.panel !== t.dataset.tab; });
    }));
    const box = bill.querySelector('.filters');
    if (!box) return;
    let org = '*';
    const noneBox = box.querySelector('.show-none');
    function apply() {
      const showNone = noneBox.checked;
      bill.querySelectorAll('.org-group').forEach((g) => {
        const inOrg = org === '*' || g.dataset.org === org;
        let visible = 0;
        g.querySelectorAll('.ord').forEach((o) => { const v = inOrg && (showNone || o.dataset.level !== 'none'); o.hidden = !v; if (v) visible++; });
        const msg = g.querySelector('.only-none'); if (msg) msg.hidden = showNone;
        g.hidden = !inOrg || (!visible && !msg);
      });
    }
    box.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => {
      org = c.dataset.org;
      box.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c));
      apply();
    }));
    noneBox.addEventListener('change', apply);
    apply();
  });
})();
</script>
</body></html>`;
}
