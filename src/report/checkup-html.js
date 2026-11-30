/**
 * 조례 건강검진 보고서 — 깨진 인용(이슈 종류별)과 위임 공백 후보. 담당 부서로 걸러 볼 수 있다.
 * 항목마다 근거: 조례 문장(인용한 곳)과 현행 법령 상태(법제처 링크).
 * 사람이 판단해야 하는 것(닮은 이름 후보·전부개정·위임 공백·“확인” 등급)은 주황 “확인할 것”으로 눈에 띄게.
 */
import { ISSUE, placeKey } from '../checkup/index.js';
import { KIND_LABEL } from '../checkup/fix.js';
import { h, page, tiles, checkBadge, callout, hints, JS_ON, HINT_JS, PRINT_OPEN_JS } from './style.js';
import { CHECKUP_CSS, CHECKUP_JS } from './checkup-style.js';
import { finalConsonant } from '../ordinance/josa.js';
import { councilOwned, councilSubmitCheck, COUNCIL_NOTE, SUBMIT_CHECK_NOTE } from '../notice/index.js';
import { issueItemId, gapItemId, rowItemId } from '../opinions.js';
import { rightsCount, rightsTiers, rightsTierOf, RIGHTS_TIER, RIGHTS_TODO } from '../checkup/rights.js';
import { OPINION_SLOT, OPINION_CSS, DONE_SECTION, opinionJs } from './opinion-overlay.js';

const TONE = { high: 'red', medium: 'orange', low: 'blue' };
// 세 단계 말을 보고서 어디서나 같게: 빨강 “고칠 것”, 주황 “확인할 것”, 파랑 “참고”
const LEVEL_WORD = { high: '고칠 것', medium: '확인할 것', low: '참고' };
const ext = (url, text) => `<a href="${h(url)}" target="_blank" rel="noopener">${text}</a>`;

const dot = (d) => (d ? d.split('-').map(Number).join('. ') + '.' : ''); // 2026-12-17 → 2026. 12. 17.
// 카드 상태 줄은 “「인용한 이름」 위치 → 상태” — 현행 이름이 인용한 이름과 같으면 화살표 뒤에 이름·위치를 되풀이하지 않는다
const cur = (x) => (x.current && x.current !== x.law ? `「${x.current}」 ${x.where} — ` : '');
// 법제처에 없는 지침으로 본 까닭 (src/checkup/index.js unregisteredGuide)
const GUIDE_WHY = {
  known: (g) => `${g.by ? `${g.by}이(가) ` : ''}책자·공문으로 내는 지침 — 법제처에 등록되지 않음${g.note ? ` (${g.note})` : ''}`,
  agency: (g) => `${g.by}의 지침으로 적혀 있음 — 법제처에 등록되지 않는 책자·공문 지침으로 보임`,
  otherLocal: (g) => `${g.by}의 내부 규정으로 보임 — 다른 지자체의 훈령·승인 규정은 법제처 자료에 없음`,
  toMake: () => '앞으로 제정할 내부 규정을 가리킨 것으로 보임',
};
function state(x) {
  switch (x.type) {
    case 'notFound': return x.successor ? `폐지된 법령 → 「${x.successor.to}」${x.successor.year ? `(${x.successor.year}년)` : ''}` : '현행 법령·행정규칙에서 이 이름을 찾지 못함';
    case 'adminNotFound': return x.successor ? `폐지됨 → 「${x.successor.to}」${x.successor.year ? `(${x.successor.year}년)` : ''}` : '';
    case 'soleHang': return `${cur(x)}그 조는 항으로 나뉘어 있지 않음 — “제1항”을 빼고 조만 적으면 됨${x.lawTitle ? ` (그 조: “${x.lawTitle}”)` : ''}`;
    case 'joHo': return x.typo?.ambiguous ? `${cur(x)}“${x.typo.from}”는 “${x.typo.to}”(호)인지 “${x.typo.alt}”(가지조)인지 알 수 없는 표기 — 둘 다 현행에 있으니 조례 내용과 맞는 쪽으로 고치세요`
      : `${cur(x)}“${x.typo?.from ?? x.where}”는 “${x.typo?.to ?? ''}”의 잘못된 표기 — ${x.typo?.branch ? '끝의 “호”를 잘못 붙임, 그 조는 현행에 있음' : '그 호는 현행에 있음'}`;
    case 'upcomingLaw': return `현행에는 없고, 같은 이름의 법${x.upcoming.number ? `(법률 제${x.upcoming.number}호)` : ''}이 ${dot(x.upcoming.promulgated)} 공포되어 ${dot(x.upcoming.effective)} 시행 예정 — 시행 뒤에는 이 이름이 새 법을 가리킵니다`;
    case 'pastLaw': return `효력이 없어진 법 (지난 판: ${x.past.map((p) => `${p.number ? `법률 제${p.number}호·` : ''}${dot(p.promulgated)}`).join(', ')})`;
    case 'renamed': return `법령 이름이 바뀜 → 「${x.current}」`; // 분법이면 카드 아래 한 줄로 따로(41차 2-1)
    case 'bracket': return `닫는 낫표가 빠짐 → ${x.unclosed.replace}`;
    case 'abbrev': return `약칭 — 정식 제명은 「${x.current}」`;
    case 'selfAbbrev': return `이 자치법규가 정한 약칭 — 정식 제명은 「${x.current}」`;
    case 'nameTypo': return x.typo?.josa ? `조사 “${x.typo.josa}”가 낫표 안에 들어감 → 「${x.current}」${x.typo.josa}` : `“법”이 빠진 이름 → 「${x.current}」`;
    case 'guide': return GUIDE_WHY[x.guide?.why]?.(x.guide) ?? '법제처에 올리지 않는 지침·내부 규정';
    case 'namedPart': return `${cur(x)}“${x.drift?.word ?? ''}”이(가) 그 항·호에 글자 그대로는 없음(같은 조의 다른 항·호에도 없음) — 지금 그 자리: “${x.drift?.now ?? ''}”`;
    case 'upcomingPart': return `${cur(x)}현행에는 없고, ${dot(x.upcoming?.effective)} 시행 예정인 판에 있는 조·항·호`;
    case 'deletedArticle': return `${cur(x)}현행에서 “삭제”된 조문`;
    case 'deletedPart': return `${cur(x)}현행에서 “삭제”된 항·호`;
    case 'missingArticle': return `${cur(x)}현행 법령에 없는 조문`;
    case 'missingPart': return `${cur(x)}현행 법령에 없는 항·호${x.lawTitle ? ` (지금 그 조는 “${x.lawTitle}”)` : ''}`;
    case 'changedPart': return `${cur(x)}번호는 있지만 “${x.drift?.word ?? ''}”이(가) 지금 그 항·호에 없음 — 지금 그 자리: “${x.drift?.now ?? ''}”${x.drift?.elsewhere?.length ? ` (그 이름은 지금 같은 조 ${x.drift.elsewhere.join('·')}에 있음)` : ''}`;
    case 'localMissing': return x.renamedLocal ? `제명이 바뀜 → 「${x.renamedLocal}」 (그 자치법규 부칙에 옛 이름이 남아 있음)` : '우리 기관 현행 자치법규 목록에 없는 이름';
    default: return '';
  }
}

/**
 * 한 자치법규가 같은 법령을 같은 이유로 잘못 인용한 것은 한 칸으로 — 조와 위치를 모아 보여 준다
 * (“제13조제1항제1호부터 제9호까지”가 아홉 칸이 되지 않게)
 */
function groupIssues(list) {
  const groups = new Map();
  for (const x of list) {
    const k = [x.type, x.ordinance.mst, x.law].join('|');
    if (!groups.has(k)) groups.set(k, { ...x, articles: [], wheres: [], aliasUses: [] });
    const g = groups.get(k);
    if (!g.articles.some((a) => a.label === x.article.label)) g.articles.push(x.article);
    // 약칭으로만 인용한 조 — 곳 수에는 넣지 않고 카드 아래에 한 줄로 (이름이 적힌 조에서도 약칭을 쓴 것은 뺀다)
    for (const u of x.aliasUses ?? []) if (!g.aliasUses.some((y) => y.article.label === u.article.label)) g.aliasUses.push(u);
    if (x.where && !g.wheres.includes(x.where)) g.wheres.push(x.where);
  }
  return [...groups.values()].map((g) => ({ ...g, where: g.wheres.length > 3 ? `${g.wheres.slice(0, 2).join(', ')} 등 ${g.wheres.length}곳` : g.wheres.join(', ') }));
}

/**
 * 약칭으로만 인용한 조를 한 줄로 — “약칭(“법”)으로 인용한 조 4곳(제6조·제16조·제19조·제23조) — 위 조의 이름을 고치면 함께 바뀝니다”
 * 곳 수에는 넣지 않는다(그 조에는 고칠 이름 글자가 없다). 전부개정된 법이면 그 조들이 인용한 조 번호는 따로 맞춰 봐야 한다
 */
export function aliasLine(x) {
  const uses = (x.aliasUses ?? []).filter((u) => !(x.articles ?? [x.article]).some((a) => a.label === u.article.label));
  if (!uses.length) return '';
  const alias = [...new Set(uses.map((u) => u.alias))].map((a) => `“${h(a)}”`).join('·');
  const tail = x.type === 'renamed' && x.wholeRevision && uses.some((u) => u.locs?.length) ? ' 다만 그 조들이 약칭으로 인용한 조 번호는 전부개정으로 바뀌었을 수 있으니 함께 맞춰 보세요.' : '';
  return `<p class="sub alias-uses">약칭(${alias})으로 인용한 조 ${uses.length}곳(${uses.map((u) => h(u.article.label)).join('·')}) — 이름이 적힌 위 조를 고치면 함께 바뀌어, 고칠 곳 수에는 넣지 않았습니다.${tail}</p>`;
}

const fixText = (u) => (u.kind === 'bracket' ? `${h(u.from)} → ${h(u.to)}` : u.kind === 'ministry' ? `“${h(u.from)}” → “${h(u.to)}”` : `「${h(u.from)}」 → 「${h(u.to)}」`);

/**
 * 정비안 묶음 보고서 — 일괄개정안, 자치법규마다 만든 개정안(한글), 사람이 고쳐야 할 남은 인용
 * @param fileUrl 파일 경로 → 내려받기 주소
 */
export function renderFixReport(fix, checkup, fileUrl, bulk = []) {
  const ok = fix.packages.filter((p) => !p.warnings.length), warn = fix.packages.filter((p) => p.warnings.length);
  const failedAll = [...(bulk.failed ?? []), ...fix.failed];
  const manualRows = groupIssues(fix.manual);
  const manualSize = new Set(fix.manual.map(placeKey)).size;
  const review = bulk.length ? bulk.reduce((n, b) => n + b.review, 0) : warn.length;
  const council = bulk.council ?? [];
  // 의회 소관 정비안의 확인할 곳 — 일괄개정안 숫자에 섞지 않고 따로 밝힌다 (예전 결과는 줄의 “확인 필요”로 센다)
  const councilReview = council.reduce((n, c) => n + (c.review ?? c.rows.filter((r) => /확인 필요/.test(r.note ?? "")).length), 0);
  const submitCheck = bulk.submitCheck ?? [];
  const dl = (url, label, primary = false) => `<a class="btn${primary ? ' primary' : ''}" href="${h(fileUrl(url))}" download><i>한글</i>${h(label)}</a>`;
  const view = (url, label) => `<a class="btn" href="${h(fileUrl(url))}" target="_blank" rel="noopener">${h(label)}</a>`;

  const card = (p) => `<article class="card${p.warnings.length ? ' needs' : ''}">
  <header>${ext(p.ordinance.link, `<span class="name">${h(p.ordinance.name)}</span>`)}${p.warnings.length ? checkBadge() : '<span class="tag green">바로 검토 가능</span>'}${councilOwned(p.ordinance.name) ? '<span class="tag">의회 소관</span>' : councilSubmitCheck(p.ordinance.name) ? `<span class="tag" title="${h(SUBMIT_CHECK_NOTE)}">제출 주체 확인</span>` : ''}<span class="dept">${h(p.ordinance.department)}</span></header>
  <ul class="plain">${p.used.map((u) => `<li><b>${h(KIND_LABEL[u.kind])}</b> ${fixText(u)} <span class="sub">${h(u.units.join(', '))}</span></li>`).join('')}</ul>
  ${callout(p.warnings, '결재 전에 확인할 것')}
  <div class="files">${dl(p.files.hwpx, '개정안', true)}${dl(p.files.notice, '입법예고문')}${view(p.files.html, '대비표·자체 대조')}<span class="sub" style="align-self:center">자체 대조 ${p.check.opsOk}/${p.check.ops}</span></div>
</article>`;

  const bulkCard = (b) => `<article class="card${b.review ? ' needs' : ''}">
  <header><span class="name">${h(b.title)}</span></header>
  <p style="margin:6px 0 0"><span class="tag blue">${b.count}개 ${h(b.kind)}</span> <span class="tag">${b.places ?? b.rows}곳 정비</span> ${b.review ? checkBadge(`확인할 것 ${b.review}곳`) : '<span class="tag green">모두 법제처 자료로 확인</span>'}</p>
  ${b.review ? callout([`별표에서 노란 줄${b.reviewRows ? ` ${b.reviewRows}줄(비고 “확인 필요”, 확인할 곳 ${b.review}곳)` : '(비고 “확인 필요”)'}을 아래 설명과 맞춰 보고, 맞으면 한글 파일 비고의 “확인 필요”를 지우고, 아니면 그 줄을 빼세요. 설명은 담당자용이라 의안 한글 파일에는 넣지 않았습니다(별표 미리 보기에도 있음).`, ...(b.notes ?? [])], '확인할 것') : ''}
  <div class="files">${dl(b.files.hwpx, `일괄개정${b.kind}안`, true)}${dl(b.files.notice, '입법예고문')}${view(b.files.html, '별표 미리 보기')}</div>
</article>`;

  const body = `${JS_ON}<p class="eyebrow">${h(checkup.home.org)} · ${h(dot(checkup.date))} 건강검진${checkup.dataSnapshot ? ` · 법제처 저장본(${h(dot(checkup.dataSnapshot))} 기준, 일부 법령은 그 뒤 자료를 더함)` : ''}</p>
<h1>조례 정비안</h1>
<p class="lead">건강검진에서 찾은 문제 중 <b>문구만 바꾸면 되는 것</b>을 개정안으로 만들었습니다. 수정 지시는 AI를 쓰지 않고 정해 둔 기준으로 만들고, 개정문과 신·구조문대비표는 서로 다시 대조했습니다.</p>
${tiles([
    ...(bulk.length ? [{ label: '일괄개정안', value: bulk.length, unit: '개', tone: 'blue' }] : []),
    { label: '자치법규별 정비안', value: fix.packages.length, unit: '건' },
    { label: `확인할 곳${bulk.length && councilReview ? ` (일괄개정안 · 의회 소관 따로 ${councilReview}곳)` : ''}`, value: review, unit: bulk.length ? '곳' : '건', tone: review || councilReview ? 'orange' : 'green' },
    { label: '사람이 고칠 인용', value: manualSize, unit: '곳' },
    ...(failedAll.length ? [{ label: '만들지 못한 것', value: failedAll.length, unit: '건', tone: 'red' }] : []),
  ])}
${bulk.length ? `<h2>한 번에 올리기 — 일괄개정안</h2>
${hints([['bulk', `자치법규별 정비안을 의회(조례)·단체장(규칙)에 한 번에 올리는 형식입니다.${council.length ? ' 의회 소관 자치법규는 빼고 아래에 따로 적었습니다.' : ''}`, '일괄개정안 형식 설명', `<p class="section-lead">자치법규별 정비안을 의회(조례)·단체장(규칙)에 한 번에 올리는 형식입니다. 제1조 목적, 제2조 정비대상, 부칙(시행일·유효기간)과 [별표] 정비대상 표 — 광주 동구의 41개 조례 일괄개정조례(2025) 등 실제 의결 사례의 형식입니다.${council.length ? ' 의회 소관 자치법규는 빼고 아래에 따로 적었습니다.' : ''}</p>`]])}
${bulk.map(bulkCard).join('')}${submitCheck.length ? `<p class="section-lead"><b>${h(SUBMIT_CHECK_NOTE)}</b> — ${submitCheck.map((n) => `「${h(n)}」`).join(', ')}${submitCheck.length > 1 ? ` ${submitCheck.length}건은` : '는'} 의회 이름이 붙었지만 일괄개정안에 그대로 두었습니다. 의원 발의로 따로 낼지 의회사무처와 확인하세요.</p>` : ''}` : ''}
${council.length ? `<h2>의회 소관이라 따로 정비 ${council.length}건</h2>
<p class="section-lead"><b>${h(bulk.councilNote ?? COUNCIL_NOTE)}</b> — 의회 내부 조직·운영 자치법규라 단체장 명의 일괄개정안에서 뺐습니다. 아래 자치법규별 정비안(예고 명의는 의장)을 의회사무처에 넘겨 의원·위원회 발의로 정비하세요.</p>
<div class="table-wrap"><table><tr><th>자치법규</th><th>고칠 곳</th><th>현행 → 개정</th></tr>${council.map((c) => `<tr><td>${h(c.name)}</td><td>${c.places}곳</td><td>${c.rows.map((r) => `${h(r.units.join(', '))}: 「${h(r.from)}」 → 「${h(r.to)}」${/확인 필요/.test(r.note ?? '') ? ` ${checkBadge(r.note.match(/확인 필요(\([^)]*\))?/)[0])}` : ''}`).join('<br>')}</td></tr>`).join('')}</table></div>` : ''}
${warn.length ? `<h2>${checkBadge()} 자치법규별 — 확인할 것 ${warn.length}건</h2><p class="section-lead">이름이 크게 바뀌었거나, 옛 이름 뒤 전부개정되었거나, 같은 법령의 삭제된 조문을 함께 인용하거나, 닮은 이름으로 고친 것입니다. 파일 이름에도 “검토필요”가 붙어 있습니다.</p>${warn.map(card).join('')}` : ''}
${ok.length ? `<h2>자치법규별 — 바로 검토 가능 ${ok.length}건</h2><p class="section-lead">법제처 자료(법령 연혁·약칭)로 확인한 이름을 인용 문구에 반영한 것입니다.</p>
<details class="fold"${warn.length ? '' : ' open'}><summary>${ok.length}건 펼쳐 보기</summary>${ok.map(card).join('')}</details>` : ''}
${failedAll.length ? `<h2><span class="tag red">실패</span> 만들지 못한 것 ${failedAll.length}건</h2><div class="table-wrap"><table><tr><th>자치법규</th><th>이유</th></tr>${failedAll.map((f) => `<tr><td>${h(f.ordinance.name)}</td><td>${h(f.error)}</td></tr>`).join('')}</table></div>` : ''}
${manualSize ? `<h2>사람이 고칠 인용 ${manualSize}곳</h2><p class="section-lead">조문이 삭제·이동됐거나 법령이 폐지·전부개정된 것은 어디로 옮겨 갔는지 법령 연혁을 봐야 해서 자동으로 고치지 않았습니다.</p>
<div class="table-wrap"><table><tr><th>자치법규</th><th>인용</th><th>문제</th></tr>${manualRows.map((x) => `<tr${x.wholeRevision ? ' class="needs"' : ''}><td>${h(x.ordinance.name)} <span class="sub">${h(x.articles.map((a) => a.label).join('·'))}</span></td><td>「${h(x.law)}」 ${h(x.where ?? '')}</td><td>${h(ISSUE[x.type].title)}${x.wholeRevision ? ` ${checkBadge('조 번호 대조')}` : ''}</td></tr>`).join('')}</table></div>` : ''}
<footer>수정 지시는 법제처 자료와 규칙으로 만들었습니다. 결재 전에 개정안과 대비표를 한 번 더 읽어 주세요.</footer>`;
  return page('조례 정비안', body, `${HINT_JS}${PRINT_OPEN_JS}`);
}

/**
 * @param local 광역 본청이면 localCoverage(r) — 위임 공백마다 산하 시·군·구가 조례로 정했는지
 * @param fresh 7일 전 무렵 검진과 견준 것(src/checkup/history.js freshMarks) — { prevDay, span(며칠), ids: Map(placeKey → 이름표), gaps: Set('법령|조'), rules(규칙 개선으로 찾은 곳 수) }. 새로 생긴 줄에 ‘새로’ 표시와 ‘새로 생긴 것만’ 거르기를 단다. 없으면 예전 그대로
 */
// 묶음마다 “이렇게 고치세요” — 판정 쪽 문구(ISSUE.fix)는 그대로 두고 보고서에서만 쉬운 말로
// 고치라는 말이 아니라 확인하라는 묶음 — 상자 제목을 “이렇게 하세요”로
const CHECK_ONLY = new Set(['upcomingLaw', 'pastLaw', 'adminNotFound', 'guide', 'namedPart', 'upcomingPart']);
export const FIX_PLAIN = {
  renamed: '조례에 적힌 옛 법령 이름을 지금 이름으로 바꾸면 됩니다. 문구만 바꾸는 정비라, 입법예고를 생략할 수 있는지 법제 담당 부서와 확인해 보세요. “조 번호 확인”이 붙은 것은 그 법이 전부개정돼 같은 번호에 다른 내용이 들어섰을 수 있으니 조 번호까지 맞추세요.',
  deletedArticle: '인용한 조문이 법에서 삭제됐습니다. 법령 연혁에서 그 내용이 다른 조로 옮겨졌으면 조 번호를 고치고, 제도 자체가 없어졌으면 그 인용 문장을 고치세요.',
  deletedPart: '인용한 항·호가 삭제됐습니다. 그 내용이 어디로(다른 법령으로 옮겨 갔을 수도 있음) 갔는지 확인해 인용을 고치세요.',
  missingArticle: '인용한 조 번호가 지금 법에 없습니다. 조 번호가 바뀌었는지 법령 연혁에서 확인해 고치세요.',
  notFound: '이 이름의 법령을 찾지 못했습니다. 폐지됐거나 이름을 잘못 적었는지 확인하고, 대신하는 법령으로 고치세요. “폐지된 법령 →”이 붙은 것은 대체 법령이 알려진 것입니다 — 그 법령에서 같은 내용의 조문을 찾아 인용을 고치세요(조 번호가 달라 자동 정비에서는 뺐습니다).',
  soleHang: '그 조는 항으로 나뉘어 있지 않은데 “제1항”이라고 적었습니다. 틀린 인용은 아니라 급하지 않습니다. 다음에 그 조례를 고칠 때 “제1항”을 빼고 조만 적으세요.',
  joHo: '“제2조의4호”는 “제2조제4호”를 잘못 적은 것입니다(가리킨 호는 현행에 있습니다). 호는 없고 가지조가 있으면(“제44조의2호”) 끝의 “호”만 잘못 붙인 것이라 “제44조의2”로 고칩니다. 문구만 고치면 되는 정비라 정비안에 넣을 수 있습니다.',
  localMissing: '이 이름의 우리 조례·규칙이 없습니다. 폐지됐거나 이름이 바뀌었는지 확인해 고치세요.',
  missingPart: '인용한 항·호 번호가 지금 법에 없습니다. 번호가 바뀌었는지 확인해 인용 위치를 고치세요.',
  changedPart: '인용한 항·호 번호는 지금 법에도 있지만, 인용 뒤에 적은 이름이 그 자리에 없습니다. 법이 항을 끼워 넣어 번호가 밀렸거나 제도 이름이 바뀌었을 수 있습니다. 법령 연혁에서 그 내용이 지금 몇 항에 있는지 확인해 인용 위치와 이름을 고치세요. 같은 뜻을 다른 말로 적은 것뿐이면 그대로 두어도 됩니다.',
  upcomingLaw: '지금 시행 중인 같은 이름의 법은 없고, 같은 이름의 새 법이 만들어져 시행을 기다리고 있습니다. 옛 법을 가리킨 것이면 “법률 제○호”를 밝혀 적고, 새 법을 가리킨 것이면 새 법이 시행된 뒤 조 번호와 내용이 맞는지 확인하세요.',
  pastLaw: '지금은 효력이 없는 옛 법을 “○○년 이전”처럼 지난 일로 인용한 것입니다. 뜻은 통해 급하지 않지만, 다음에 조례를 고칠 때 “종전의 「…」(법률 제○호로 폐지되기 전의 것을 말한다)”처럼 분명히 적어 두세요.',
  adminNotFound: '법제처에 등록된 고시·지침에서 이 이름을 찾지 못했습니다. 이름을 잘못 적었거나(비슷한 이름을 함께 보여 드립니다), 폐지됐거나, 책자·공문으로만 나온 지침일 수 있습니다. 소관 부처에 확인해 보세요.',
  bracket: '「법령 이름 뒤에 닫는 낫표(」)가 빠졌습니다. 「법령 이름」 제○조처럼 고치세요. 글자만 고치면 되는 정비입니다.',
  abbrev: '낫표(「」) 안에는 법령의 정식 이름을 써야 합니다. 정식 이름으로 고치거나, 처음 인용할 때 “(이하 “○○법”이라 한다)”라고 줄임말을 정해 두세요.',
  nameTypo: '낫표 안 법령 이름에서 “법”이 빠졌거나, “에” 같은 조사가 낫표 안에 들어갔습니다. 옆에 보인 법령이 맞는지 확인하고 이름을 바로 적으세요. 글자만 고치면 되는 정비입니다.',
  selfAbbrev: '이 조례가 앞에서 “(이하 “○○법”이라 한다)”로 줄임말을 정해 놓고, 그 줄임말을 낫표(「」) 안에 썼습니다. 가리키는 법령은 분명해 급하지 않습니다. 다음에 고칠 때 낫표를 빼거나 낫표 안을 정식 이름으로 바꾸세요.',
  guide: '부처나 기관이 책자·공문으로 내는 지침, 공공기관이나 다른 지자체의 내부 규정은 법제처에 등록되지 않아 찾지 못한 것이 정상입니다. 틀린 인용이라는 뜻이 아닙니다. 그 지침이 지금도 같은 이름으로 나오는지만 소관 기관에서 확인하면 됩니다.',
  namedPart: '인용한 항·호는 지금 법에 있습니다. 다만 인용 뒤에 적은 이름이 그 항·호에(같은 조의 다른 항·호에도) 글자 그대로는 없습니다. 조례가 알기 쉽게 붙인 이름이거나 같은 뜻을 다른 말로 적은 것이면 그대로 두어도 됩니다. 법령이 예전에 쓰던 제도 이름이면 지금 이름으로 고치세요.',
  upcomingPart: '인용한 조·항·호가 지금 시행 중인 법에는 없지만, 이미 공포되어 시행을 기다리는 판에는 있습니다. 그 법이 시행되면 맞는 인용이라 고칠 것은 없습니다. 시행일 전에는 근거가 비어 있다는 점만 알아 두세요.',
};

// 조례 안 인용·충돌(참고) — 맨 아래 접힌 칸. 위 숫자·정비안·전국 현황에는 넣지 않는다
export const SELF_REF_PLAIN = {
  what: '우리 조례·규칙이 자기 조문(“제8조에 따른”, “제2항”)이나 다른 우리 조례를 가리킨 곳 가운데, 가리킨 조·항·호가 지금 본문에 없는 곳입니다. 조례를 고치면서 조를 삭제하거나 번호를 옮긴 뒤 인용을 함께 고치지 못하면 생깁니다. 과태료가 지방자치법 한도(1천만원)나 인용한 법의 과태료 상한(“50만원 이하”)을 넘는 곳도 여기 적습니다 — 본문 금액과, 본문이 가리킨 조례 별표의 금액을 봅니다. 상위법 시행령에 과태료 부과기준 별표가 있으면 위반행위마다(근거 법조문·위반행위 글로 짝지어) 차수별 금액도 맞대어, 다른 곳을 “확인할 것”으로 적습니다 — 법이 과태료를 조례로 정하게 맡긴 경우에는 달리 정할 수 있으니 까닭이 있는지만 보면 됩니다. 시행령 줄이 특정 중앙행정기관의 처분·검사에만 적용되는 줄로 보이거나(“보건복지부 소속 공무원의 검사”) 조례가 법을 준용해 따로 둔 과태료로 보이는 줄은 빼지 않고 “같은 위반행위인지 먼저 확인”으로 낮춰 적습니다 — 같은 위반행위인지부터 보세요.',
  how: '“틀림”은 없거나 삭제된 조를 가리킨 것이라 인용을 고치거나 지우세요. “확인할 것”은 그 조에 없는 항·호를 가리킨 것입니다. 항을 빠뜨리고 “제2조제1호”처럼 적었거나 원문 표기 때문에 잘못 읽었을 수 있으니, 원문을 열어 보고 다음에 조례를 고칠 때 함께 바로잡으세요.',
};
const selfRefSection = (groups = []) => {
  const n = (groups ?? []).reduce((m, g) => m + g.items.length, 0);
  if (!n) return '';
  const row = (o) => (x) => `<div class="refrow" data-op="${rowItemId(o, x)}" data-opname="${h(o.name)}">
  <p class="state"><b>${h(x.where)}</b>${x.title ? `<span class="sub">(${h(x.title)})</span>` : ''} → 가리킨 곳 <b>${h(x.target)}</b> ${x.verdict === 'sure' ? '<span class="tag red">틀림</span>' : checkBadge(x.low ? '확인할 것 · 같은 위반행위인지 먼저 확인' : '확인할 것')} <span class="sub">${ext(o.link, '원문 보기')}${x.targetLink ? ` · ${ext(x.targetLink, '가리킨 조례 보기')}` : ''}</span></p>
  <p class="sub" style="margin:0">${h(x.reason)}</p>
  <p class="quote">${h(x.text)}</p>
</div>`;
  return `<section id="t-self"><details class="sec"><summary><h2><span class="tag blue">참고</span>조례 안 인용·충돌 <span class="sub">${n}곳</span></h2></summary>
<p class="fix-how"><b>무엇인가요</b>${h(SELF_REF_PLAIN.what)}<b style="margin-top:8px">이렇게 하세요</b>${h(SELF_REF_PLAIN.how)}</p>
${groups.map((g) => `<h3 class="grp">${ext(g.ordinance.link, `<span class="name">${h(g.ordinance.name)}</span>`)}${g.ordinance.department ? `<span class="sub">${h(g.ordinance.department)}</span>` : ''}</h3>${g.items.map(row(g.ordinance)).join('')}`).join('')}
</details></section>`;
};

// 용어·충돌(규칙) — 접힌 칸. 위 숫자·정비안·전국 현황에는 넣지 않는다 (r.terms)
export const TERMS_PLAIN = {
  what: '조문의 말을 규칙으로 맞대 본 것입니다. ① 바뀐 용어 — 법령이 바꾼 말(“보육시설”→“어린이집”)이 그대로 남은 곳은 “틀림”, 법제처·정부가 쓰지 않기로 한 말(“부녀”, “미망인”)은 “확인할 것”. ② 약칭 불일치 — “(이하 “시장”이라 한다)”로 줄여 놓고 뒤에서 “대전광역시장”을 그대로 쓴 곳. ③ 조례·규칙 불일치 — 조례와 그 시행규칙이 적은 위원 수·임기가 다른 곳. ④ 위원회 중복 — 같은 이름의 위원회를 두 자치법규가 각각 두는 곳. ⑤ 옛 기관 이름 — 행정기구 조례가 기구 개편 때 부칙으로 바꾼 기관 이름(“공무원교육원”→“인재개발원”)이 지금 기구에는 없는데 조문에 남은 곳. ⑥ 옛 중앙부처 이름 — 정부조직 개편으로 없어진 부·처·청 이름(“안전행정부장관”, “여성가족부”)이 조문에 남은 곳. 하나로 이어진 개편(“안전행정부”→“행정안전부”)은 “틀림”, 사무가 나뉜 개편(“국민안전처”→행정안전부·소방청·해양경찰청)은 “확인할 것”. 낫표 안 법령 이름, “종전의 ○○부”, 번호로 가리킨 옛 부령(“건설교통부령 제344호”)은 뺍니다.',
  how: '“틀림”은 다음에 그 자치법규를 고칠 때 함께 바꾸세요(문구만 바꾸는 정비). “확인할 것”은 일부러 그렇게 쓴 것일 수 있으니 원문을 보고 정하세요. 옛 중앙부처 이름의 “틀림”은 <정비안 만들기>가 문구 바꾸기로 함께 만듭니다. 용어 목록은 config/terms.json, 부처 개편 이력은 config/ministries.json에 있어 기관 사정에 맞게 고칠 수 있습니다.',
};
const TERM_KIND = { term: '바뀐 용어', alias: '약칭 불일치', pair: '조례·규칙 불일치', dup: '위원회 중복', org: '옛 기관 이름', ministry: '옛 중앙부처 이름' };
const termsSection = (groups = [], selfRefs = [], orgNames = null) => {
  const n = (groups ?? []).reduce((m, g) => m + g.items.length, 0);
  // 다른 우리 자치법규의 없는 조를 가리킨 인용은 아래 “조례 안 인용” 묶음에 있다 — 여기서는 몇 곳인지만 이어 준다
  const cross = (selfRefs ?? []).reduce((m, g) => m + g.items.filter((x) => x.kind === 'other').length, 0);
  if (!n && !cross) return '';
  const row = (o) => (x) => `<div class="refrow" data-op="${rowItemId(o, x)}" data-opname="${h(o.name)}">
  <p class="state"><span class="tag">${h(TERM_KIND[x.kind] ?? x.kind)}</span><b>${h(x.where)}</b>${x.title ? `<span class="sub">(${h(x.title)})</span>` : ''} “${h(x.cite)}” → <b>${h(x.target)}</b> ${x.verdict === 'sure' ? '<span class="tag red">틀림</span>' : checkBadge('확인할 것')} <span class="sub">${ext(o.link, '원문 보기')}${x.targetLink ? ` · ${ext(x.targetLink, '가리킨 자치법규 보기')}` : ''}</span></p>
  <p class="sub" style="margin:0">${h(x.reason)}</p>
  <p class="quote">${h(x.text)}</p>
</div>`;
  return `<section id="t-terms"><details class="sec"><summary><h2><span class="tag blue">규칙</span>용어·충돌 <span class="sub"><span data-opn="terms">${n}</span>곳${cross ? ` · 다른 조례를 가리킨 깨진 인용 ${cross}곳은 아래 “조례 안 인용”에` : ''}</span></h2></summary>
<p class="fix-how"><b>무엇인가요</b>${h(TERMS_PLAIN.what)}<b style="margin-top:8px">이렇게 하세요</b>${h(TERMS_PLAIN.how)}</p>${orgNames ? `<p class="sub">옛 기관 이름: ${orgNames.error ? h(`이번에는 찾지 못했습니다 — ${orgNames.error}`) : h(`${orgNames.sources.map((s) => `「${s}」`).join("·")}의 지난 판 ${orgNames.versions}개 부칙에서 바뀐 이름 ${orgNames.names}개를 모아 찾았습니다.`)}</p>` : ""}
${n ? groups.map((g) => `<h3 class="grp">${ext(g.ordinance.link, `<span class="name">${h(g.ordinance.name)}</span>`)}${g.ordinance.department ? `<span class="sub">${h(g.ordinance.department)}</span>` : ''}</h3>${g.items.map(row(g.ordinance)).join('')}`).join('') : '<p class="ok-line">용어·약칭·조례↔규칙 숫자·위원회 이름에서 걸린 곳이 없습니다.</p>'}
</details></section>`;
};
export const termsTotal = (groups = []) => (groups ?? []).reduce((m, g) => m + g.items.length, 0);

// 주민에게 의무·불이익을 주는 조항(법률 위임 없는 권리 제한·의무 부과, 규칙) — 세 단으로 갈라 보인다. 위 숫자·정비안·전국 현황에는 넣지 않는다 (r.rights)
// 화면 글은 법을 모르는 담당자가 바로 알아듣게 쓴다. 법 조문 이름은 ‘왜 이걸 보나요?’ 한 곳에만 둔다.
export const RIGHTS_PLAIN = {
  what: '주민에게 의무를 지우거나 불이익(벌)을 줄 때는 법률이 허락해야 합니다. 지방자치법 제28조제1항 단서가 “주민의 권리 제한 또는 의무 부과에 관한 사항이나 벌칙을 정할 때에는 법률의 위임이 있어야 한다”고 정했기 때문입니다. 그래서 조례에서 주민·사업자에게 “~하여야 한다”, “~하여서는 아니 된다”, 과태료, 철거 명령처럼 정한 문장을 찾아, 그렇게 정해도 된다는 법률이 조례에 적혀 있는지 함께 보았습니다.',
  how: '프로그램은 법률 이름이 “적혀 있는지”만 봅니다. 법률이 실제로 허락했는지는 담당자가 소관 법률을 보고 판단해 주세요. 시장·위원회가 스스로 할 일, 노력 규정, 지원·위탁·시설 사용 조건, 사용료·수수료는 넣지 않았습니다. 별표에만 적힌 과태료는 읽지 못합니다. 살펴본 결과 해당이 없으면 줄의 ‘의견 보내기’로 알려 주세요.',
};
const RIGHTS_TIER_UI = {
  1: { cls: 't1', ico: '!', desc: '어기면 과태료·허가 취소 같은 불이익이 있거나, 허가·신고를 받아야만 할 수 있게 한 조항입니다. 그렇게 정해도 된다는 법률이 조례 문장에 안 보입니다.' },
  2: { cls: 't2', ico: '?', desc: '주민·사업자가 할 일을 정했지만 어겨도 불이익은 없습니다.' },
  3: { cls: 't3', ico: 'i', desc: '안내·당부에 가까운 조항이거나 문장에 법 조문이 이미 적혀 있는 조항입니다. 급하게 고칠 필요는 낮습니다.' },
};
const rightsSection = (groups = []) => {
  const n = rightsCount(groups);
  if (!n) return '';
  const tn = rightsTiers(groups);
  const badge = (t) => `<span class="rt-badge ${RIGHTS_TIER_UI[t].cls}"><i aria-hidden="true">${RIGHTS_TIER_UI[t].ico}</i>${h(RIGHTS_TIER[t])}</span>`;
  const row = (o, t) => (x) => `<div class="refrow rt-row" data-op="${rowItemId(o, x)}" data-opname="${h(o.name)}" data-tier="${t}">
  <p class="state">${badge(t)}${x.verdict === 'sure' ? '<span class="tag red">고칠 것</span>' : ''}<b>${h(x.where)}</b>${x.title ? `<span class="sub">(${h(x.title)})</span>` : ''}<span class="tag">${h(x.cite)}</span> <span class="sub">${ext(o.link, '원문 보기')}</span></p>
  <p class="rt-why">${h(x.why ?? x.reason)}</p>
  <p class="quote">${h(x.text)}${x.more ? ` <span class="sub">(이 항에 같은 종류의 문장이 ${x.more}개 더 있습니다)</span>` : ''}</p>${t === 1 ? `
  <p class="rt-todo"><b>이렇게 하세요</b>${h(x.todo ?? RIGHTS_TODO)}</p>` : ''}
</div>`;
  // 단마다 자치법규별로 묶는다 — 같은 조례의 줄이 여러 단에 나뉘어 나올 수 있다
  const body = (t) => groups.map((g) => {
    const items = g.items.filter((x) => rightsTierOf(x) === t);
    if (!items.length) return '';
    return `<h3 class="grp">${ext(g.ordinance.link, `<span class="name">${h(g.ordinance.name)}</span>`)}${g.ordinance.department ? `<span class="sub">${h(g.ordinance.department)}</span>` : ''} <span class="sub">${items.length}곳</span></h3>${items.map(row(g.ordinance, t)).join('')}`;
  }).join('');
  const head = (t) => `${badge(t)} <span class="rt-n"><span data-opn="rights${t}">${tn['t' + t]}</span>건</span>`;
  const t1 = tn.t1 ? `<div class="rt-tier t1" data-tier="1"><h3 class="rt-head">${head(1)}${tn.sure ? `<span class="sub">이 가운데 고칠 것 ${tn.sure}건 — 법률 이름이 조례 어디에도 없는데 과태료를 정했습니다</span>` : ''}</h3><p class="rt-desc">${h(RIGHTS_TIER_UI[1].desc)}</p>
${body(1)}</div>` : '';
  const fold = (t, word) => (tn['t' + t] ? `<details class="rt-tier ${RIGHTS_TIER_UI[t].cls}" data-tier="${t}"><summary>${head(t)} <span class="rt-open">${word} ${tn['t' + t]}건 펼치기</span></summary><p class="rt-desc">${h(RIGHTS_TIER_UI[t].desc)}</p>
${body(t)}</details>` : '');
  const rest = [tn.t2 ? `한번 살펴보기 ${tn.t2}건` : '', tn.t3 ? `참고 ${tn.t3}건` : ''].filter(Boolean).join(', ');
  const sum = tn.t1
    ? `<p class="rt-sum t1"><span class="rt-big"><b data-opn="rights1">${tn.t1}</b>건</span><span><b>손봐야 할 수 있음</b> — 어기면 과태료·허가 취소 같은 불이익이 따르는 조항입니다.${rest ? ` <span class="sub">${rest}은 아래에 접어 두었습니다.</span>` : ''}</span></p>`
    : `<p class="rt-sum"><span><b>어기면 불이익이 따르는 조항은 찾지 못했습니다.</b> <span class="sub">${rest}은 아래에 접어 두었습니다.</span></span></p>`;
  return `<section id="t-rights"><details class="sec"${tn.t1 ? ' open' : ''}><summary><h2><span class="tag ${tn.t1 ? 'red' : ''}">${tn.t1 ? '확인' : '참고'}</span>주민에게 의무·불이익을 주는 조항 <span class="sub">손봐야 할 수 있음 <span data-opn="rights1">${tn.t1}</span>건 · 한번 살펴보기 <span data-opn="rights2">${tn.t2}</span> · 참고 <span data-opn="rights3">${tn.t3}</span></span></h2></summary>
${sum}
<details class="rt-help"><summary>왜 이걸 보나요?</summary><p>${h(RIGHTS_PLAIN.what)}</p><p>${h(RIGHTS_PLAIN.how)}</p></details>
${t1}
${fold(2, '살펴볼 것')}
${fold(3, '참고')}
</details></section>`;
};
export const rightsTotal = rightsCount;

/**
 * 목록 틀 — 화면에서는 카드가 표의 한 줄이 된다(checkup-style.js). 줄을 누르면 오른쪽 패널에 그 카드 내용이 나온다.
 * data-title·data-tag·data-tone 은 패널 머리에 쓰는 묶음 이름과 등급 표시
 */
const glist = (cards, { title, tag, tone, gap = false, dept = false }) => `<div class="glist${gap ? ' gap' : dept ? '' : ' nodept'}" data-title="${h(title)}" data-tag="${h(tag)}" data-tone="${tone}"><div class="ghead" aria-hidden="true">${(gap ? ['번호', '법령 · 조항', '구분', '법령 문장'] : ['번호', '자치법규', '조', '판정', '상태', ...(dept ? ['담당 부서'] : [])]).map((c) => `<span>${c}</span>`).join('')}</div>${cards}</div>`;

export function renderCheckupReport(r, { local = new Map(), fresh = null } = {}) {
  // ‘새로’ 표시 — 화면 목록·상세 패널·인쇄에 모두 남는다. 줄 이름 안에 넣어 표의 칸(판정 칸)은 건드리지 않는다
  const NEW_TAG = '<em class="nw">새로</em>';
  const freshN = fresh ? fresh.ids.size + fresh.gaps.size : 0;
  // 산하 시·군·구 표시 — 기초 몫인 위임(해수욕장)인지, 광역도 따로 둬야 하는 것(옥외광고발전기금)인지는 담당자가 본다
  const localNote = (g) => {
    const c = local.get(`${g.law}|${g.label}`);
    if (!c) return '';
    const list = (xs) => h(xs.slice(0, 6).join('·') + (xs.length > 6 ? ' 등' : ''));
    const rest = c.all > c.of ? ` 나머지 ${c.all - c.of}곳은 이 법을 인용하지 않았거나 그 단계가 맡는 일이 아니어서 따져 볼 일이 없었습니다.` : '';
    return `<p class="sub" style="margin:10px 0 0">관할 시·군·구: ${c.have.length ? `이 법을 인용한 ${c.of}곳 가운데 <b>${c.have.length}곳은 조례로 정해 두었습니다</b>(${list(c.have)}). 시·군·구가 맡을 일인지, 시·도도 따로 정해야 하는지 법 문장으로 확인하세요.` : `이 법을 인용한 ${c.of}곳(${list(c.lack ?? [])})도 이 내용을 정한 조례가 아직 없습니다.`}${rest}</p>`;
  };
  // 부서 목록에는 훈령·예규 카드의 부서도 — 그 부서로 골라도 따로 본 칸의 카드가 보이게
  const depts = [...new Set([...r.issues.map((x) => x.ordinance.department), ...(r.directives?.issues ?? []).map((x) => x.ordinance.department), ...r.gaps.filter((g) => !g.optional).flatMap((g) => g.citingDepts ?? g.citingOrdinances.map((o) => o.department))].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  // 조례·규칙 카드 중 부서가 적힌 것 — 법제처 자치법규 자료는 담당부서명이 대부분 비어 있다(대전 942건 중 5건, 2026. 11. 22.).
  // 부서 목록이 훈령·예규(ELIS) 부서로 채워져도, 조례·규칙은 부서로 거를 수 없다고 밝히고 “부서 정보 없음”으로 따로 고르게 한다
  const ordDeptKnown = r.issues.filter((x) => x.ordinance.department).length;
  const ordDeptMissing = r.issues.length - ordDeptKnown;
  // 조례·규칙 카드의 절반 넘게 부서가 없으면(전국 226곳 가운데 대전·강원·충북 본청 — 2026. 11. 27.) 부서 고르는 칸은 그대로 두고 안내를 단다:
  // 보이는 줄은 짧게(왜 거르기 어려운지), 어떻게 하면 되는지와 자세한 설명은 ⓘ 메모에
  const deptFew = depts.length > 1 && ordDeptMissing > ordDeptKnown;
  const deptLine = `이 기관은 자치법규 담당 부서가 거의 등록돼 있지 않아(조례·규칙 ${r.issues.length.toLocaleString()}곳 중 ${ordDeptKnown.toLocaleString()}곳) 부서로 거르기 어렵습니다`;
  const deptNote = deptFew
    ? `<p>자치법규정보시스템(ELIS)에 자치법규를 올릴 때 소관 부서를 함께 적어 두면 부서별로 나눠 볼 수 있습니다.</p><p class="sub" id="deptNote">법제처 자료에 조례·규칙의 담당 부서가 거의 없어(조례·규칙 카드 ${r.issues.length.toLocaleString()}곳 중 ${ordDeptKnown.toLocaleString()}곳만 부서 있음), 부서를 고르면 조례·규칙 숫자는 대부분 빠집니다. 부서가 없는 것은 ‘부서 정보 없음’으로 보세요. 부서 목록은 주로 훈령·예규(자치법규정보시스템)의 부서입니다.</p>`
    : '';
  const s = r.summary;
  // 묶음 순서: 고칠 것 → 확인할 것 → 참고 (같은 등급 안에서는 원래 순서 — 24차 D37)
  const RANK = { high: 0, medium: 1, low: 2 };
  const types = Object.keys(ISSUE).filter((t) => t !== 'gap' && r.issues.some((i) => i.type === t)).sort((a, b) => (RANK[ISSUE[a].level] ?? 3) - (RANK[ISSUE[b].level] ?? 3));

  // 번호 — 길게 내려 보면서 몇 번째인지 알 수 있게 (분류마다 1부터)
  const no = (i) => (i == null ? '' : `<span class="no" aria-label="${i + 1}번째">${i + 1}</span>`);
  const issueCard = (x, i) => {
    // 사람이 판단해야 하는 것: “확인” 등급, 닮은 이름 후보, 전부개정 뒤 조 번호 (조를 적지 않고 이름만 인용했으면 이름만 고치면 된다)
    const whole = x.wholeRevision && x.locs?.length;
    const guess = x.similar && !x.renamedLocal && !x.successor; // 부칙으로 확인된 제명 변경·알려진 대체 법령은 추측이 아니다
    const needs = x.level === 'medium' || guess || whole || !!x.successor;
    const why = [
      ...(x.successor ? [`${x.successor.year ? `${x.successor.year}년에 ` : ''}폐지된 법령입니다 — 지금은 「${x.successor.to}」${x.successor.note ? ` (${x.successor.note})` : ''}. 대체 법령에서 같은 내용의 조문을 찾아 인용을 고치세요. 조 번호가 달라 이름만 바꾸는 자동 정비에서는 뺐습니다.`] : []),
      ...(whole ? [`그 뒤 전부개정되어 같은 번호에 다른 내용이 들어섰을 수 있습니다. 인용한 조의 현행 제목${x.locTitles?.length ? `(${x.locTitles.join(', ')})` : ''}을 조례 내용과 맞대 보고 조 번호까지 고치세요 — 이름만 바꾸는 자동 정비에서는 뺐습니다.`] : []),
      ...(guess ? [`혹시 이것? ${x.similar.map((n) => `「${n.name}」`).join(', ')} — 이름이 닮은 현행 ${x.type === 'localMissing' ? '자치법규' : x.type === 'adminNotFound' ? '행정규칙' : '법령'}입니다. 맞는지 확인하세요.`] : []),
    ];
    // 지난 검진에 없던 곳 — 한 줄에 조가 여럿이면 그 가운데 새로 생긴 조의 수(data-new)와 이름표(data-ids, 알림판에서 그 줄을 바로 연다)
    const newIds = fresh && !x.ordinance.directive ? x.articles.map((a) => fresh.ids.get([x.type, x.ordinance.mst, x.law, a.label].join('|'))).filter(Boolean) : [];
    return `<article class="card${needs ? ' needs' : ''}" data-op="${issueItemId(x.type, x.ordinance, x.law, x.articles.map((a) => a.label))}" data-dept="${h(x.ordinance.department)}" data-o="${h(x.ordinance.mst)}" data-k="${x.level} t-${x.type}" data-n="${x.articles.length}" data-lv="${x.level}"${newIds.length ? ` data-new="${newIds.length}" data-ids="${newIds.join(' ')}"` : ''}>
  <header><span class="hd">${no(i)}${ext(x.ordinance.link, `${newIds.length ? NEW_TAG : ''}<span class="name">${h(x.ordinance.name)}</span>`)}</span> <b>${x.articles.map((a) => h(a.label)).join('·')}</b>${x.articles.length === 1 && x.article.title ? `<span class="sub">(${h(x.article.title)})</span>` : ''}${needs ? checkBadge(whole ? '조 번호 확인' : x.level === 'medium' ? '확인할 것' : '이것도 확인') : ''}<span class="dept">${h(x.ordinance.department)}</span></header>
  <p class="state">${x.type === 'renamed' && x.current
    // 이름이 바뀐 것은 “「옛 법」 → 「새 법」 (이름 바뀜)” — 종류 이름이 화살표 사이에 끼지 않게(24차 D48)
    ? `「${h(x.law)}」 → ${x.link ? ext(x.link, `「${h(x.current)}」`) : `「${h(x.current)}」`} <span class="sub">(${h(state(x).replace(/\s*→.*$/, ''))})</span>`
    : `「${h(x.law)}」${x.where && x.type !== 'renamed' ? ` ${h(x.where)}` : ''} → ${x.link ? ext(x.link, h(state(x))) : h(state(x))}`}</p>
  ${x.type === 'renamed' && x.locTitles?.length && !whole ? `<p class="sub">인용한 조의 현행 제목: ${x.locTitles.map(h).join(', ')}</p>` : ''}
  ${aliasLine(x)}
  ${x.split ? `<p class="sub"><b>분법</b> — 이 법은 ${h(x.split.date)} 나뉘었습니다. 인용한 내용이 ${x.split.also.map((n) => `「${h(n)}」`).join('·')}${x.split.also.length > 1 ? ' 가운데 하나' : ''}로 옮겨 갔을 수 있으니 함께 보세요.</p>` : ''}
  ${callout(why)}
  <p class="quote">${h(x.context)}</p>
</article>`;
  };
  const sections = types.map((t) => {
    const list = groupIssues(r.issues.filter((i) => i.type === t));
    const lv = ISSUE[t].level;
    // 종류마다 제목을 눌러 접고 펼친다 (처음엔 펼침 — 인쇄 때도 모두 펼친다)
    return `<section data-sec class="lv-${lv}" id="t-${t}"><details class="sec"><summary><h2><span class="tag ${TONE[lv]}">${LEVEL_WORD[lv]}</span>${h(ISSUE[t].title)} <span class="sub"><span data-sum="t-${t}">${s.byType[t]}</span>곳</span></h2></summary>
<p class="fix-how"><b>${CHECK_ONLY.has(t) ? '이렇게 하세요' : '이렇게 고치세요'}</b>${h(FIX_PLAIN[t] ?? ISSUE[t].fix)}</p>${glist(list.map(issueCard).join(''), { title: ISSUE[t].title, tag: LEVEL_WORD[lv], tone: TONE[lv], dept: list.some((x) => x.ordinance.department) })}</details></section>`;
  }).join('');

  // 훈령·예규(ELIS) — 따로 본 것. 같은 카드로 보이되 위 숫자·정비안에는 넣지 않는다
  // (거를 때 머리 칸을 다시 세는 열쇠 data-k·data-o를 data-dk·data-do로 바꿔 섞이지 않게)
  // 이 칸의 머리(“손볼 곳 N곳 (고칠 것 a · 확인할 것 b)”)와 종류별 “N곳”은 data-dsum으로 — 거르면 보이는 훈령·예규 카드로 다시 센다(2차 검토 7)
  const d = r.directives;
  const dirN = d && !d.error ? new Set(d.issues.map(placeKey)).size : 0;
  // 읽지 못한 까닭에 맞는 안내 — 저장본에 없는 기관(키 없는 PC)은 다시 해도 같으므로 “잠시 뒤”가 아니다
  const dirAdvice = (e) => (/저장본에 없/.test(e) ? `이 PC는 법제처 키 없이 저장본으로 돌아, 저장본에 든 대전광역시·충청북도 훈령·예규만 볼 수 있습니다. 법제처 키를 넣으면 ELIS에서 읽습니다(${h(e)}).`
    : /닿지 않/.test(e) ? `자치법규정보시스템(www.elis.go.kr)에 닿지 않습니다 — 기관망에서 바깥 접속이 막혔을 수 있습니다(${h(e)}).`
    : `잠시 뒤 다시 검진하세요. 그래도 같으면 ELIS 화면이 바뀐 것일 수 있습니다(${h(e)}).`);
  const dirSection = !d ? '' : `<section id="t-directive"><details class="sec"><summary><h2><span class="tag blue">따로</span>훈령·예규 <span class="sub">${d.error ? '읽지 못함' : `${d.count.toLocaleString()}건 · ${dirN ? `손볼 곳 <span data-dsum="*">${dirN}</span>곳 (고칠 것 <span data-dsum="high">${d.summary.high}</span> · 확인할 것 <span data-dsum="medium">${d.summary.medium}</span>)` : '손볼 곳 없음'}`}</span></h2></summary>
<p class="fix-how"><b>무엇인가요</b>법제처 자치법규 자료에는 지자체 훈령·예규가 들어 있지 않아, 자치법규정보시스템(ELIS)에서 ${d.error ? '읽으려 했으나 읽지 못했습니다' : d.count ? `${Object.entries(d.kinds ?? {}).map(([k, n]) => `${h(k)} ${n}건`).join('·')}을 읽어` : '찾아봤으나 우리 기관의 현행 훈령·예규가 없어'} 조례와 같은 기준으로 인용을 맞대 봤습니다. 위 숫자·정비안에는 넣지 않았습니다 — 훈령·예규는 입법예고 대상이 아니라 소관 부서가 직접 고칩니다.<b style="margin-top:8px">이렇게 하세요</b>${d.error ? dirAdvice(d.error) : '카드마다 원문(ELIS)을 열어 확인하고, 그 훈령·예규를 다음에 고칠 때 함께 바로잡으세요. “고시·지침 등을 찾을 수 없음”은 국가정보원 보안 지침처럼 법제처에 공개되지 않은 지침일 수 있습니다.'}</p>
${d.error ? '' : Object.keys(ISSUE).filter((t) => d.issues.some((i) => i.type === t)).map((t) => {
    const list = groupIssues(d.issues.filter((i) => i.type === t));
    // 거를 때 머리 칸 다시 세기(data-k·data-o)와 “N개 항목”(data-dir)에 섞이지 않게
    return `<h3 class="grp"><span class="tag ${TONE[ISSUE[t].level]}">${LEVEL_WORD[ISSUE[t].level]}</span>${h(ISSUE[t].title)} <span class="sub"><span data-dsum="t-${t}">${new Set(d.issues.filter((i) => i.type === t).map(placeKey)).size}</span>곳</span></h3>${glist(list.map(issueCard).join('').replace(/ data-k="/g, ' data-dk="').replace(/ data-o="/g, ' data-do="').replace(/<article class="card/g, '<article data-dir="1" class="card'), { title: `훈령·예규 — ${ISSUE[t].title}`, tag: LEVEL_WORD[ISSUE[t].level], tone: TONE[ISSUE[t].level], dept: list.some((x) => x.ordinance.department) })}`;
  }).join('')}${d.hidden?.length ? `<p class="sub">ELIS가 본문을 보여 주지 않는 것 ${d.hidden.length}건(비공개 문서로 보여 인용을 보지 못함): ${d.hidden.map(h).join(' / ')}</p>` : ''}${d.errors?.length ? `<p class="sub">본문을 읽지 못한 것 ${d.errors.length}건: ${d.errors.map(h).join(' / ')}</p>` : ''}${d.lookupErrors?.length ? `<details class="fold"><summary>훈령·예규가 인용한 법령 가운데 조회하지 못한 것 ${d.lookupErrors.length}종 — 이 칸은 그만큼 덜 봤습니다</summary><ul class="sub">${d.lookupErrors.map((e) => `<li>${h(e)}</li>`).join('')}</ul></details>` : ''}
</details></section>`;

  // 부서 거르기: 위임 공백은 그 법령을 인용한 우리 자치법규의 부서로 (없으면 부서를 고르면 감춘다)
  // 그 자치법규 목록은 보이지 않는다 — 공백은 그 위임을 정한 조례가 없다는 뜻이라, 법령만 같이 쓰는 조례를 띄우면 헷갈리기만 한다
  // 검진 결과에는 자치법규를 5건까지만 담는다 — 부서와 건수는 자르기 전 전체(citingDepts·citingCount)로 (예전 결과는 담긴 것으로)
  const gapDepts = (g) => g.citingDepts ?? [...new Set(g.citingOrdinances.map((o) => o.department).filter(Boolean))];
  const gapKind = (g) => (g.optional ? (g.residual ? 'rest' : 'opt') : g.ask ? 'ask' : g.other ? (g.otherName ? 'alias' : 'other') : 'must');
  const gapCard = (g, i) => `<article class="card${g.optional ? '' : g.ask || g.other ? ' needs' : ' must'}" data-op="${gapItemId(g)}" data-depts="${h(gapDepts(g).join('|'))}" data-k="gap ${gapKind(g)}"${fresh?.gaps.has(`${g.law}|${g.label}`) ? ' data-new="1"' : ''}>
  <header><span class="hd">${no(i)}${ext(g.link, `${fresh?.gaps.has(`${g.law}|${g.label}`) ? NEW_TAG : ''}<span class="name">「${h(g.law)}」 ${h(g.label)}</span>`)}</span>${g.title ? `<span class="sub">(${h(g.title)})</span>` : ''}${g.residual ? `<span class="tag blue">참고 · 나머지 위임${g.baseUnchecked ? ' · 본법 확인 못 함' : ''}</span>` : g.optional ? '<span class="tag">나중에</span>' : g.ask ? checkBadge('우리 지역 해당 확인') : g.other ? checkBadge(g.otherName ? '다른 이름 확인' : '다른 조례 확인') : '<span class="tag red">의무</span>'}</header>
  <p class="quote">${h(g.sentence)}</p>
  ${(g.ask || g.other) && !g.optional ? `<p class="sub" style="margin:10px 0 0"><b>확인할 것:</b> ${h(g.ask || g.other)}</p>` : ''}
  ${localNote(g)}
</article>`;
  // 나머지 위임: 법령이 그 기관을 두게 했고 세부만 조례에 맡긴 것 — 조건이 생겨야 하는 것이 아니라서 접지 않고 의무 다음에
  // 담당자 확인: 우리 지역에 해당하는지가 현장 사실(구역 지정·인구 기준 등)에 달려 프로그램이 정할 수 없는 것 — 의무와 따로
  // 다른 조례에 맡긴 것: 법령의 위원회를 “「각종 위원회 조례」에 따라 둔다”고만 해 둔 것 — 그 조례에 실제로 있는지 확인
  // 다른 이름 후보: 법 문장은 의무인데 이름이 비슷한 기구가 우리 조례에 있는 것 — 공백에서 빼지 않고 의무 바로 아래에 따로 보인다(그 기구가 아니면 의무 공백)
  const ask = r.gaps.filter((g) => !g.optional && g.ask), other = r.gaps.filter((g) => !g.optional && !g.ask && g.other && !g.otherName);
  const alias = r.gaps.filter((g) => !g.optional && !g.ask && g.other && g.otherName);
  const must = r.gaps.filter((g) => !g.optional && !g.ask && !g.other), rest = r.gaps.filter((g) => g.optional && g.residual), opt = r.gaps.filter((g) => g.optional && !g.residual);
  const gl = (list, title, tag, tone) => glist(list.map(gapCard).join(''), { title: `위임 공백 — ${title}`, tag, tone, gap: true });
  const seen = must.length + alias.length + ask.length + other.length + rest.length; // 볼 것 — 조건부는 빼고 센다
  const gaps = r.gaps.length ? `<section id="t-gap"><details class="sec"><summary><h2><span class="tag blue">위임</span>${h(ISSUE.gap.title)} <span class="sub">${seen ? `<span data-sum="must alias ask other rest">${seen}</span>건${opt.length ? ` · 나중에 할 것 <span data-sum="opt">${opt.length}</span>건 따로` : ''}` : `나중에 할 것 <span data-sum="opt">${opt.length}</span>건만`}</span></h2></summary>
<p class="fix-how"><b>무엇인가요</b>우리 조례가 따르는 법령이 “이 내용은 조례로 정한다”고 맡겼는데, 그 내용을 정한 조례가 보이지 않는 것입니다.<b style="margin-top:8px">이렇게 하세요</b>이름이 다른 조례에 이미 들어 있는지 먼저 확인하고, 정말 없으면 조례를 만들거나 고칠지 검토하세요.</p>
${must.length ? `<h3 class="grp"><span class="tag red">의무</span>조례로 정하여야 하는 것 <span data-sum="must">${must.length}</span>건</h3>${gl(must, '조례로 정하여야 하는 것', '의무', 'red')}` : ''}
${alias.length ? `<h3 class="grp"><span class="tag orange">확인할 것</span>의무인데 다른 이름으로 정했을 수 있는 것 <span data-sum="alias">${alias.length}</span>건</h3><p class="section-lead">법 문장은 의무이고, 같은 이름의 기구는 우리 자치법규에 보이지 않습니다. 다만 이름이 비슷한 기구가 있어 따로 모았습니다. 카드에 적힌 조문을 열어 보고, 그 기구가 상위법이 말한 기구가 아니면 의무 공백이므로 정비를 검토하세요.</p>${gl(alias, '의무인데 다른 이름으로 정했을 수 있는 것', '확인할 것', 'orange')}` : ''}
${ask.length ? `<h3 class="grp"><span class="tag orange">확인할 것</span>우리 지역 해당 확인 <span data-sum="ask">${ask.length}</span>건</h3><p class="section-lead">법 문장은 의무지만, 구역 지정·인구 기준처럼 현장 사실에 따라 해당 여부가 갈려 프로그램이 정할 수 없는 것입니다. 카드의 “확인할 것”을 보고 판단하세요.</p>${gl(ask, '우리 지역 해당 확인', '확인할 것', 'orange')}` : ''}
${other.length ? `<h3 class="grp"><span class="tag orange">확인할 것</span>다른 조례에 맡겨 둔 것 <span data-sum="other">${other.length}</span>건</h3><p class="section-lead">법령의 위원회를 다른 조례(각종 위원회 조례 등)에 따라 두도록 해 두었습니다. 그 조례에 이 위원회가 실제로 있는지 확인하세요.</p>${gl(other, '다른 조례에 맡겨 둔 것', '확인할 것', 'orange')}` : ''}
${rest.length ? `<h3 class="grp"><span class="tag blue">참고</span>법령이 기관을 두게 하고 세부만 조례에 맡긴 것 <span data-sum="rest">${rest.length}</span>건${rest.some((g) => g.baseUnchecked) ? ` <span class="sub" style="font-weight:400">(그중 ${rest.filter((g) => g.baseUnchecked).length}건은 본법을 못 봐 확인하지 못함)</span>` : ''}</h3><p class="section-lead">“그 밖에 … 필요한 사항은 조례로 정한다” — 법령이 핵심을 정해 조례가 꼭 있어야 하는 것은 아니지만, 그 기관이 우리 조례 어디에도 나오지 않습니다.</p>${gl(rest, '법령이 기관을 두게 하고 세부만 조례에 맡긴 것', '참고', 'blue')}` : ''}
${opt.length ? `<details class="fold"><summary><span class="tag">나중에</span><span class="fold-title">그 일을 하기로 할 때만 조례가 필요한 위임 <span data-sum="opt">${opt.length}</span>건<span class="sub">“둘 수 있다”, “~하려는 경우”처럼 지금 꼭 만들 것은 아닌 위임입니다</span></span></summary>${gl(opt, '그 일을 하기로 할 때만 조례가 필요한 위임', '나중에', '')}</details>` : ''}</details></section>` : '';

  const typeChip = (t) => `<a class="chip ${TONE[ISSUE[t].level]}" href="#t-${t}">${h(ISSUE[t].title)} <em data-sum="t-${t}">${s.byType[t]}</em></a>`;
  const chipRows = [
    ...['high', 'medium', 'low'].map((lv) => [TONE[lv], LEVEL_WORD[lv], types.filter((t) => ISSUE[t].level === lv).map(typeChip)]),
    // 조건부만 있으면 0을 앞세우지 않고 회색으로 “조건부 N”
    ['blue', '위임 공백', [...(r.gaps.length ? [seen ? `<a class="chip blue" href="#t-gap">위임 공백 <em data-sum="must alias ask other rest">${seen}</em></a>` : `<a class="chip" href="#t-gap">나중에 할 위임 <em data-sum="opt">${opt.length}</em></a>`] : [])]],
    ['', '따로 본 것', [
      ...(termsTotal(r.terms) ? [`<a class="chip blue" href="#t-terms">용어·충돌 <em>${termsTotal(r.terms)}</em></a>`] : []),
      ...(rightsTotal(r.rights) ? [rightsTiers(r.rights).t1 ? `<a class="chip red" href="#t-rights">의무·불이익 조항 — 손봐야 할 수 있음 <em data-opn="rights1">${rightsTiers(r.rights).t1}</em></a>` : `<a class="chip" href="#t-rights">의무·불이익 조항(참고) <em data-opn="rights">${rightsTotal(r.rights)}</em></a>`] : []),
      ...(dirN ? [`<a class="chip blue" href="#t-directive">훈령·예규 <em data-dirsum="1">${dirN}</em></a>`] : []),
    ]],
  ].filter(([, , list]) => list.length);
  const notes = [
    ...(r.truncated ? [`자치법규 목록이 너무 커서 ${r.truncated.read}/${r.truncated.total}건까지만 받았습니다. 빠진 자치법규가 있을 수 있습니다.`] : []),
    ...(r.home.partial ? [`${r.home.org}${finalConsonant(r.home.org) ? '은' : '는'} 법제처 자치법규 자료가 아직 다 옮겨지지 않았을 수 있습니다. “없는 자치법규를 인용”은 자료가 덜 들어와서일 수 있으니 참고로 보세요.`] : []),
  ];
  // 법제처 자료 날짜가 검진일과 다르면 — 주로 쓴 날과, 섞인 날이 있으면 그 범위를 따로 (“법제처 자료 10-08 (일부 10-02 ~ 10-12)”)
  const main = r.dataMain ?? r.dataFrom;
  // 같은 날짜를 여러 번 쓰지 않는다 — “법제처 자료 2026-10-08 기준 (일부 2026-10-13)”, 검진일이 다르면 끝에 “2026-10-13 검진”
  const others = r.dataFrom && r.dataFrom !== r.dataTo ? (r.dataFrom === main ? dot(r.dataTo) : r.dataTo === main ? dot(r.dataFrom) : `${dot(r.dataFrom)} ~ ${dot(r.dataTo)}`) : '';
  // 인증키 없이 묶음 저장본으로만 검진했으면 저장본 날짜로 (오늘 날짜를 “현행 법령 기준”처럼 보이지 않게) — 날짜는 모두 사람이 읽는 꼴(2026. 10. 16.)로
  const dateNote = r.dataSnapshot
    ? `법제처 저장본(${h(dot(r.dataSnapshot))} 기준, 일부 법령은 그 뒤 자료를 더함)${r.date !== r.dataSnapshot ? ` · ${h(dot(r.date))} 검진` : ''}`
    // 자료 날짜가 검진일보다 늦으면 판정 규칙만 바꿔 다시 판정한 결과(checkup-batch --rejudge) — 날짜마다 뜻을 붙여 순서가 모순처럼 보이지 않게(24차 D29)
    : r.dataFrom && main > r.date
    ? `${h(dot(r.date))} 검진 · 판정은 법제처 자료 ${h(dot(main))} 기준으로 다시 함${others ? ` (일부 ${h(others)})` : ''}`
    : r.dataFrom
    ? `법제처 자료 ${h(dot(main))} 기준${others ? ` (일부 ${h(others)})` : ''}${r.date !== main ? ` · ${h(dot(r.date))} 검진` : ''}`
    : `${h(dot(r.date))} 현행 법령 기준`;
  // 머리 칸(아래 tiles 순서)마다 다시 셀 카드 열쇠 — 거른 채 볼 때·인쇄할 때 거른 숫자로
  const tileKeys = ['high', 'medium', 'must', ...(ask.length + other.length ? ['ask other'] : []), ...(rest.length ? ['rest'] : [])];
  const body = `<style>${CHECKUP_CSS}${OPINION_CSS}</style><script>document.documentElement.classList.add('ck')</script>${OPINION_SLOT}<p class="eyebrow">${h(r.home.org)} · ${dateNote}</p>
<h1>조례 건강검진</h1>
<p class="lead">자치법규 전부를 ${r.dataSnapshot ? `법제처 저장본(${h(dot(r.dataSnapshot))})의 법령` : '법제처 현행 법령'}과 하나하나 맞대 봤습니다.${s.ordinancesHit ? '' : ' 손볼 곳은 나오지 않았습니다.'}</p>
${callout(notes, '자료 안내')}
${fresh ? `<p class="new-line"><b>${fresh.span ? `최근 ${fresh.span}일(${h(dot(fresh.prevDay))} 검진과 견줌)` : `지난 검진(${h(dot(fresh.prevDay))})과 견줌`}</b>${freshN ? `새로 생긴 곳 <b class="n">${freshN}</b>곳${fresh.rules ? `(검진 규칙 개선으로 찾은 ${fresh.rules}곳 포함)` : ''} — 줄에 ${NEW_TAG} 표시가 붙어 있습니다` : '새로 생긴 곳이 없습니다'}</p>` : ''}
<div class="counts"><div><span>살펴본 자치법규</span><b><span class="n">${r.ordinances.toLocaleString()}</span>건</b></div><div><span>법령 인용</span><b><span class="n">${r.citations.toLocaleString()}</span>건</b></div><div><span>손볼 곳이 나온 자치법규</span><b>${s.ordinancesHit ? `<span id="hitN">${s.ordinancesHit.toLocaleString()}</span>건` : '<span class="n">0</span>건'}</b></div></div>
<p class="print-only filter-note" id="filterNote" hidden></p>
${tiles([
    { label: '고쳐야 할 곳', value: s.high, unit: '곳', tone: 'red' },
    { label: '확인할 곳', value: s.medium, unit: '곳', tone: s.medium ? 'orange' : 'green' },
    { label: '위임 공백 — 의무', value: must.length, unit: '건', tone: must.length ? 'red' : 'green' },
    ...(ask.length + other.length ? [{ label: `위임 공백 — 확인할 것${ask.length && other.length ? ` (지역 해당 ${ask.length} · 다른 조례 ${other.length})` : other.length ? ' (다른 조례)' : ' (우리 지역 해당)'}`, value: ask.length + other.length, unit: '건', tone: 'orange' }] : []),
    ...(rest.length ? [{ label: '위임 공백 — 참고', value: rest.length, unit: '건', tone: 'blue' }] : []),
  ])}
<p class="op-line" id="opLine" hidden></p>
${hints([
    ['color', '<b class="c-red">빨강</b> 고쳐야 할 곳 · <b class="c-orange">주황</b> 담당자가 확인할 곳', '색 표시 설명', `<ul class="sub legend-list"><li><b style="color:var(--red)">빨간색 — 고쳐야 할 곳</b>: 없어진 법령·조문을 인용하는 것처럼 틀린 게 분명한 곳입니다.</li><li><b style="color:var(--orange)">주황색 — 확인할 곳</b>: 틀렸는지 담당자가 보고 판단해야 하는 곳입니다. 빨간 묶음 안에 “이것도 확인”이 붙은 것은 바꿀 이름이 맞는지, “조 번호 확인”이 붙은 것은 법이 전부개정돼 조 번호가 바뀌었을 수 있으니 한 번 더 봐 달라는 뜻입니다.</li></ul>`],
    ['unit', '“곳”은 한 조에서 인용한 법령 하나, “건”은 위임 조항 하나', '곳·건 세는 법', `<p class="sub unit-note">“곳”은 조례의 한 조에서 인용한 법령 하나를 한 자리로 센 수입니다(한 조 안에서 같은 법령을 여러 번 써도 한 곳, 다른 조에서 또 쓰거나 문제 종류가 다르면 다른 곳). “건”은 법령이 조례로 정하라고 맡긴 조항 수입니다.${opt.length ? ` “시설을 둘 수 있다”, “사업을 하려는 경우”처럼 그 일을 하기로 할 때만 조례가 필요한 위임 <span data-sum="opt">${opt.length}</span>건은 지금 꼭 만들 것이 아니라서 숫자에서 빼고 아래에 접어 두었습니다.` : ''}</p>`],
    ['how', 'AI 짐작이 아니라 정해 둔 기준으로 찾은 결과', '찾는 방식 설명', `<p class="sub">AI가 짐작한 것이 아니라 정해 둔 기준으로 찾은 것이라, 같은 자료로 다시 돌려도 결과가 같습니다.</p>`],
  ])}
<nav class="jump" aria-label="종류로 건너뛰기"><div class="kgrid">${chipRows.map(([tone, name, list]) => `<div class="krow"><div class="kh ${tone}">${name}</div><div class="kc">${list.join('')}</div></div>`).join('')}</div></nav>
<div class="toolbar" role="group" aria-label="거르기">${r.issues.length || r.gaps.length ? `<input type="search" id="q" class="q" placeholder="찾기 — 자치법규·조·법령·조례 문장" aria-label="찾기 (자치법규 이름, 조, 법령 이름, 조례 문장)" autocomplete="off" spellcheck="false"><label class="chip toggle"><input type="checkbox" id="needsOnly"> 주황 표시만</label>${freshN ? '<label class="chip toggle new"><input type="checkbox" id="newOnly"> 새로 생긴 것만</label>' : ''}` : ''}${depts.length > 1 ? `<select id="dept" aria-label="담당 부서"><option value="">모든 부서</option>${depts.map((d) => `<option>${h(d)}</option>`).join('')}${ordDeptMissing ? `<option value="__none__">부서 정보 없음</option>` : ''}</select>` : r.issues.length || r.gaps.length ? `<span class="sub">${depts.length ? `이 자료에는 담당 부서 정보가 거의 없습니다(${h(depts[0])}만) — 부서로 거를 수 없습니다` : '이 자료에는 담당 부서 정보가 없습니다'}</span>` : ''}<span class="count" id="shown" aria-live="polite"></span>${types.length + (r.gaps.length ? 1 : 0) > 1 ? `<button type="button" class="chip fold-all" id="foldAll">모두 펼치기</button>` : ''}</div>
${deptNote ? hints([['dept', deptLine, '담당 부서 안내', deptNote]]) : ''}
${sections || '<p class="ok-line">깨진 인용을 찾지 못했습니다.</p>'}
${gaps}
${DONE_SECTION}
<p class="empty-note" id="none" aria-live="polite" hidden>이 조건에 맞는 항목이 없습니다.</p>
${termsSection(r.terms, r.selfRefs, r.orgNames)}
${rightsSection(r.rights)}
${dirSection}
${selfRefSection(r.selfRefs)}
${r.errors.length ? `<details class="fold"><summary>조회하지 못한 것 ${r.errors.length}건</summary><ul class="sub">${r.errors.map((e) => `<li>${h(e)}</li>`).join('')}</ul></details>` : ''}
<footer>이름·조 번호로 맞댄 결과입니다. 조례가 우리 기관 훈령·예규를 인용한 것과 다른 지자체 자치법규 인용은 판단하지 않았습니다. 고치기 전에 법령 연혁에서 옮겨 간 조문을 확인하세요.</footer>`;
  // 거르기: 부서(인용 카드는 그 자치법규 부서, 위임 공백은 근거 조례 부서) × “확인할 것만”(주황 표시가 붙은 카드). 빈 절과 그 칩은 감춘다
  // 거르기를 켠 채 인쇄하면 종이 머리에 “부서: … · 확인할 것만”을 남긴다
  // 의견·해제 겹치기가 맨 먼저 — 거르기·상세 패널이 숫자와 줄을 읽기 전에 (src/report/opinion-overlay.js)
  const script = `${opinionJs(tileKeys)}(() => {
  // 종류별 묶음은 처음엔 접어 둔다 — “모두 접기/펼치기”, 위쪽 단추로 가면 그 묶음을 펼침, 인쇄할 때는 모두 펼침
  const secs = [...document.querySelectorAll('details.sec')];
  const all = document.getElementById('foldAll');
  const label = () => { if (all) all.textContent = secs.every((d) => !d.open) ? '모두 펼치기' : '모두 접기'; };
  all?.addEventListener('click', () => { const open = secs.every((d) => !d.open); for (const d of secs) d.open = open; label(); });
  for (const d of secs) d.addEventListener('toggle', label);
  const openTo = (id) => { const d = document.getElementById(id)?.querySelector('details.sec'); if (d) d.open = true; label(); };
  for (const a of document.querySelectorAll('.chip[href^="#t-"]')) a.addEventListener('click', () => openTo(a.getAttribute('href').slice(1)));
  if (location.hash.startsWith('#t-')) openTo(location.hash.slice(1));
  let before = null;
  const dets = [...document.querySelectorAll('details')]; // 조건부 공백·조회 못 한 것 같은 접힌 칸도 인쇄에 나오게
  window.addEventListener('beforeprint', () => { before = dets.map((d) => d.open); for (const d of dets) d.open = true; });
  window.addEventListener('afterprint', () => { if (before) dets.forEach((d, i) => { d.open = before[i]; }); label(); });
})();
(() => {
  const sel = document.getElementById('dept'), only = document.getElementById('needsOnly'), box = document.getElementById('q'), newOnly = document.getElementById('newOnly');
  if (!sel && !only && !box) return;
  // 찾기 — 카드에 적힌 글(자치법규 이름·조·법령 이름·조례 문장)에 낱말이 모두 들어 있는 것만. 띄어쓰기·대소문자는 가리지 않는다
  const norm = (t) => t.toLowerCase().replace(/\\s+/g, ' ').trim();
  const textOf = (c) => (c._t ??= norm(c.textContent));
  const cards = [...document.querySelectorAll('.card')];
  const sums = [...document.querySelectorAll('[data-sum]')];
  for (const el of sums) el.dataset.orig = el.textContent;
  const dirSum = document.querySelector('[data-dirsum]'), dirOrig = dirSum?.textContent;
  const dsums = [...document.querySelectorAll('[data-dsum]')];
  for (const el of dsums) el.dataset.orig = el.textContent;
  // 머리글의 “고칠 곳이나 확인할 곳이 든 자치법규 N건” — 거르면 보이는 인용 카드의 자치법규 수로
  const hit = document.getElementById('hitN'), hitOrig = hit?.textContent;
  const tileKeys = ${JSON.stringify(tileKeys)};
  const tileEls = [...document.querySelectorAll('.tiles .tile b')];
  const tileOrig = tileEls.map((b) => b.firstChild?.nodeValue);
  const apply = () => {
    const dept = sel?.value ?? '', needs = !!only?.checked, q = norm(box?.value ?? ''), words = q ? q.split(' ') : [], fresh = !!newOnly?.checked;
    let n = 0, nd = 0;
    for (const it of cards) {
      const ds = 'depts' in it.dataset ? it.dataset.depts.split('|') : 'dept' in it.dataset ? [it.dataset.dept] : null;
      // “부서 정보 없음”: 부서가 비어 있는 카드(위임 공백은 근거 조례 부서가 하나도 없는 것)
      const deptOk = !dept || !ds || (dept === '__none__' ? ds.every((d) => !d) : ds.includes(dept));
      const on = deptOk && (!needs || it.classList.contains('needs')) && (!fresh || 'new' in it.dataset) && (!words.length || words.every((w) => textOf(it).includes(w)));
      it.hidden = !on; if (on) { if (it.dataset.dir) nd++; else n++; } // 훈령·예규 카드는 따로 센다(따로 본 칸)
    }
    const shownText = n + '개 항목' + (nd ? ' · 훈령·예규 ' + nd + '개' : '');
    const any = !!(dept || needs || q || fresh);
    // ‘새로 생긴 것만’일 때는 한 줄에 조가 여럿이어도 새로 생긴 조만 센다(data-new)
    const w = (c) => (fresh ? +c.dataset.new || 1 : +c.dataset.n || 1);
    for (const sec of document.querySelectorAll('section[data-sec], #t-gap, #t-directive')) {
      sec.hidden = any && !sec.querySelector('.card:not([hidden])'); // 거를 때만 — 카드 없는 훈령·예규 칸(읽지 못함·손볼 곳 없음)은 평소 보인다
      const chip = document.querySelector('.chip[href="#' + sec.id + '"]'); if (chip) chip.hidden = sec.hidden;
      // 접힌 묶음 안에만 남았으면 펼쳐 둔다
      for (const d of sec.querySelectorAll('details.fold, details.sec')) if (any && d.querySelector('.card:not([hidden])')) d.open = true;
    }
    // 머리 칸·묶음 머리·건너뛰기 칩·머리글 안내의 숫자: 거르면 보이는 카드로 다시 세고, 거르기를 끄면 원래 숫자로
    const sum = (keys) => cards.filter((c) => !c.hidden && keys.split(' ').some((k) => (c.dataset.k ?? '').split(' ').includes(k))).reduce((m, c) => m + w(c), 0);
    const on = any;
    for (const el of sums) el.textContent = on ? sum(el.dataset.sum) : el.dataset.orig;
    // 건너뛰기 칩 ‘훈령·예규’ — 따로 본 칸의 카드(data-dir)도 거르면 보이는 것만 다시 센다(부서·찾기로 걸렀는데 전체 숫자가 남지 않게)
    if (dirSum) dirSum.textContent = on ? cards.filter((c) => !c.hidden && c.dataset.dir).reduce((m, c) => m + (+c.dataset.n || 1), 0) : dirOrig;
    // 훈령·예규 칸의 머리(손볼 곳·고칠 것·확인할 것)와 종류별 “N곳”도 같은 방법으로 — 거른 채 인쇄해도 거른 숫자가 실린다
    const dsum = (key) => cards.filter((c) => !c.hidden && c.dataset.dir && (key === '*' || (c.dataset.dk ?? '').split(' ').includes(key))).reduce((m, c) => m + (+c.dataset.n || 1), 0);
    for (const el of dsums) el.textContent = on ? dsum(el.dataset.dsum) : el.dataset.orig;
    if (hit) hit.textContent = on ? new Set(cards.filter((c) => !c.hidden && c.dataset.o).map((c) => c.dataset.o)).size.toLocaleString() : hitOrig;
    tileEls.forEach((b, i) => { if (tileKeys[i] && b.firstChild) b.firstChild.nodeValue = on ? sum(tileKeys[i]) : tileOrig[i]; });
    // 보이는 카드가 없는 접힌 칸(조건부 등)은 거른 채 인쇄할 때 제목만 나오지 않게 감춘다
    for (const d of document.querySelectorAll('details.fold')) if (d.querySelector('.card')) d.hidden = on && !d.querySelector('.card:not([hidden])');
    // 찾기는 줄글 묶음(용어·충돌, 조례 안 인용)에도 — 자치법규 이름(묶음 머리)과 그 줄의 글에서 찾는다. 부서·주황 거르기는 이 묶음에 손대지 않는다(예전 그대로)
    let nr = 0;
    for (const id of ['t-terms', 't-self']) {
      const sec = document.getElementById(id); if (!sec) continue;
      let head = null, seen = 0, vis = 0;
      const close = () => { if (head) head.hidden = !!q && !seen; };
      for (const el of sec.querySelectorAll('h3.grp, .refrow')) {
        if (el.matches('h3.grp')) { close(); head = el; seen = 0; continue; }
        const t = (el._t ??= norm((head?.textContent ?? '') + ' ' + el.textContent));
        el.hidden = words.length > 0 && !words.every((w) => t.includes(w));
        if (!el.hidden) { seen++; vis++; }
      }
      close();
      sec.hidden = !!q && !vis; if (q && vis) for (const d of sec.querySelectorAll('details.sec')) d.open = true;
      const chip = document.querySelector('.chip[href="#' + id + '"]');
      if (chip) { chip.hidden = sec.hidden; const em = chip.querySelector('em'); if (em) { em.dataset.orig ??= em.textContent; em.textContent = q ? vis : em.dataset.orig; } }
      if (q) nr += vis;
    }
    document.getElementById('none').hidden = n > 0 || nd > 0 || nr > 0;
    const shownAll = shownText + (nr ? ' · 용어·조례 안 인용 ' + nr + '곳' : '');
    document.getElementById('shown').textContent = any ? shownAll : '';
    const fn = document.getElementById('filterNote');
    if (fn) { fn.hidden = !any; fn.textContent = '거른 결과만 실었습니다 — ' + [q && '찾기: “' + box.value.trim() + '”', dept && '담당 부서: ' + (dept === '__none__' ? '부서 정보 없음' : dept), needs && '주황 표시만', fresh && '새로 생긴 것만'].filter(Boolean).join(' · ') + ' (' + shownAll + ')'; }
  };
  sel?.addEventListener('change', apply); only?.addEventListener('change', apply); newOnly?.addEventListener('change', apply);
  // 알림판의 ‘자세히’에서 넘어오면(#new) 새로 생긴 것만 보인 채로 연다
  const byHash = () => { if (newOnly && location.hash === '#new' && !newOnly.checked) { newOnly.checked = true; apply(); document.dispatchEvent(new Event('change')); } };
  byHash(); addEventListener('hashchange', byHash);
  // 찾기는 치는 동안 조금 기다렸다가(0.15초) 거른다. Esc 는 찾는 말을 지운다. 거른 뒤에는 패널·Tab 닿는 줄을 다시 맞추게 알린다
  let timer = 0;
  const search = () => { clearTimeout(timer); apply(); document.dispatchEvent(new Event('change')); };
  box?.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 150); });
  box?.addEventListener('search', search);
  box?.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box.value) { e.preventDefault(); e.stopPropagation(); box.value = ''; search(); } else if (e.key === 'Enter') { e.preventDefault(); search(); } });
})();${CHECKUP_JS}`;
  return page('조례 건강검진', body, script);
}
