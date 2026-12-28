/**
 * 조례 건강검진 보고서 (2026. 12. 1. 개편 — 세 칸)
 *
 * 세 칸 아래 넷째 칸 ‘자동 판정이 어려운 것’(접힘, 등급색 없음): 확실도 등급이 unsure인 검사(../checkup/bucket.js CERTAINTY — 지금은 권리 제한·의무 1·2단).
 * 세 칸 숫자와 합에는 넣지 않고 따로 센다.
 *
 * 맨 위 세 칸: ① 고쳐야 할 것(빨강) ② 확인이 필요한 것(노랑) ③ 참고(회색, 접힘). 칸 안은 종류별(법령 인용 오류, 위임 공백, 옛 기관·부처 이름 …), 그 아래 조례별. 항목은 늘 같은 틀
 * [무엇이 문제 한 줄] [근거 회색 상자] [이렇게 하세요 파란 상자] + 자세히 / 원문 보기 / 의견 보내기.
 * 예전의 종류별 묶음(인용 오류 17종, 위임 공백, 용어·충돌, 의무·불이익, 조례 안 인용, 훈령·예규)은 모두 같은 항목으로 바꿔
 * 세 칸에 나눠 담는다 — 어떤 줄도 빠지지 않는다(항목 변환: checkup-items.js, 칸 규칙: ../checkup/bucket.js, 그리기: checkup-items-view.js).
 * 판정 규칙과 결과 JSON은 그대로다. 정비안 보고서(renderFixReport)도 그대로다.
 */
import { ISSUE, placeKey, kindsText } from '../checkup/index.js';
import { KIND_LABEL } from '../checkup/fix.js';
import { h, page, tiles, checkBadge, callout, hints, JS_ON, HINT_JS, PRINT_OPEN_JS } from './style.js';
import { finalConsonant } from '../ordinance/josa.js';
import { councilOwned, councilSubmitCheck, COUNCIL_NOTE, SUBMIT_CHECK_NOTE } from '../notice/index.js';
import { rightsCount } from '../checkup/rights.js';
import { OPINION_SLOT, OPINION_CSS, DONE_SECTION, opinionJs } from './opinion-overlay.js';
import { checkupItems, bucketCounts, bucketGroups, sourceCount, groupIssues, aliasText, TAGS, FIX_PLAIN } from './checkup-items.js';
import { bucketsHtml, summaryHtml, ITEMS_CSS, itemsJs } from './checkup-items-view.js';
import { ITEMS_PANEL_CSS, itemsPanelJs } from './checkup-items-panel.js';

export { FIX_PLAIN };
const ext = (url, text) => `<a href="${h(url)}" target="_blank" rel="noopener">${text}</a>`;
const dot = (d) => (d ? d.split('-').map(Number).join('. ') + '.' : ''); // 2026-12-17 → 2026. 12. 17.

/** 약칭으로만 인용한 조를 한 줄로(곳 수에는 넣지 않는다) — 글은 checkup-items.js aliasText */
export function aliasLine(x) {
  const t = aliasText(x);
  return t ? `<p class="sub alias-uses">${h(t)}</p>` : '';
}

const fixText = (u) => (u.kind === 'bracket' ? `${h(u.from)} → ${h(u.to)}` : u.kind === 'ministry' ? `“${h(u.from)}” → “${h(u.to)}”` : `「${h(u.from)}」 → 「${h(u.to)}」`);

/**
 * 정비안 묶음 보고서 — 일괄개정안, 자치법규마다 만든 개정안(한글), 사람이 고쳐야 할 남은 인용
 * @param fileUrl 파일 경로 → 내려받기 주소
 */
/** 보고서에서 ‘조례 고치기’ 화면으로 — 조례와 바꿀 내용을 채워서 연다(시작은 담당자가 누른다). 받는 쪽은 public/app.js amendFromQuery */
export const amendHref = (name, note) => `/?amend=${encodeURIComponent(name)}&note=${encodeURIComponent(String(note).replace(/\s+/g, ' ').trim().slice(0, 600))}`;

export function renderFixReport(fix, checkup, fileUrl, bulk = [], { law = null } = {}) {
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

  // 알림판에서 법령 하나를 눌러 왔으면 그 법령이 든 자치법규를 맨 위에 모은다(파일은 똑같이 다 만든다)
  const focus = law ? fix.packages.filter((p) => p.used.some((u) => u.to === law || u.from === law)) : [];
  const card = (p) => `<article class="card${p.warnings.length ? ' needs' : ''}">
  <header>${ext(p.ordinance.link, `<span class="name">${h(p.ordinance.name)}</span>`)}${p.warnings.length ? checkBadge() : '<span class="tag green">바로 검토 가능</span>'}${councilOwned(p.ordinance.name) ? '<span class="tag">의회 소관</span>' : councilSubmitCheck(p.ordinance.name) ? `<span class="tag" title="${h(SUBMIT_CHECK_NOTE)}">제출 주체 확인</span>` : ''}<span class="dept">${h(p.ordinance.department)}</span></header>
  <ul class="plain">${p.used.map((u) => `<li><b>${h(KIND_LABEL[u.kind])}</b> ${fixText(u)} <span class="sub">${h(u.units.join(', '))}</span></li>`).join('')}</ul>
  ${callout(p.warnings, '결재 전에 확인할 것')}
  <div class="files">${dl(p.files.hwpx, '개정안', true)}${dl(p.files.notice, '입법예고문')}${view(p.files.html, '대비표·자체 대조')}<span class="sub" style="align-self:center">자체 대조 ${p.check.opsOk}/${p.check.ops}</span></div>
</article>`;

  const bulkCard = (b) => `<article class="card${b.review ? ' needs' : ''}">
  <header><span class="name">${h(b.title)}</span></header>
  <p style="margin:6px 0 0"><span class="tag blue">${b.count}개 ${h(b.kind)}</span> <span class="tag">${b.places ?? b.rows}곳 정비</span> ${b.review ? checkBadge(`확인할 것 ${b.review}곳`) : '<span class="tag green">모두 법제처 자료로 확인</span>'}</p>
  ${b.review ? callout([`별표의 노란 줄${b.reviewRows ? ` ${b.reviewRows}줄(비고 “확인 필요”, 확인할 곳 ${b.review}곳)` : '(비고 “확인 필요”)'}을 아래 설명과 맞춰 보세요.`, '맞으면 한글 파일 비고의 “확인 필요”를 지우고, 아니면 그 줄을 빼세요.', '아래 설명은 의안 한글 파일에 넣지 않았습니다(별표 미리 보기에 있음).', ...(b.notes ?? [])], '확인할 것') : ''}
  <div class="files">${dl(b.files.hwpx, `일괄개정${b.kind}안`, true)}${dl(b.files.notice, '입법예고문')}${view(b.files.html, '별표 미리 보기')}</div>
</article>`;

  const body = `${JS_ON}<p class="eyebrow">${h(checkup.home.org)} · ${h(dot(checkup.date))} 건강검진${checkup.dataSnapshot ? ` · 법제처 저장본(${h(dot(checkup.dataSnapshot))} 기준, 일부 법령은 그 뒤 자료를 더함)` : ''}</p>
<h1>조례 정비안</h1>
<p class="lead" title="수정 지시는 AI를 쓰지 않고 정해 둔 기준으로 만들고, 개정문과 신·구조문대비표는 서로 다시 대조했습니다.">건강검진에서 찾은 문제 중 <b>문구만 바꾸면 되는 것</b>을 개정안으로 만들었습니다(AI 안 씀).</p>
${tiles([
    ...(bulk.length ? [{ label: '일괄개정안', value: bulk.length, unit: '개', tone: 'blue' }] : []),
    { label: '자치법규별 정비안', value: fix.packages.length, unit: '건' },
    { label: `확인할 곳${bulk.length && councilReview ? ` (일괄개정안 · 의회 소관 따로 ${councilReview}곳)` : ''}`, value: review, unit: bulk.length ? '곳' : '건', tone: review || councilReview ? 'orange' : 'green' },
    { label: '사람이 고칠 인용', value: manualSize, unit: '곳' },
    ...(failedAll.length ? [{ label: '만들지 못한 것', value: failedAll.length, unit: '건', tone: 'red' }] : []),
  ])}
${law ? `<h2>「${h(law)}」 개정으로 고칠 자치법규 ${focus.length}건</h2>${focus.length ? `<div id="focusLaw">${focus.map(card).join('')}</div>` : '<p class="section-lead">이 법령은 이름만 바꿔 끝나는 곳이 없습니다. 아래 ‘사람이 고칠 인용’을 보세요.</p>'}` : ''}
${fix.packages.length + manualRows.length > 5 ? '<p class="fx-find"><input type="search" id="fxq" placeholder="조례 이름이나 법령 이름으로 찾기" aria-label="조례 이름이나 법령 이름으로 찾기" autocomplete="off" spellcheck="false"> <span id="fxn" aria-live="polite"></span></p>' : ''}
${bulk.length ? `<h2>한 번에 올리기 — 일괄개정안</h2>
${hints([['bulk', `자치법규별 정비안을 의회(조례)·단체장(규칙)에 한 번에 올리는 형식입니다.${council.length ? ' 의회 소관 자치법규는 빼고 아래에 따로 적었습니다.' : ''}`, '일괄개정안 형식 설명', `<p class="section-lead">자치법규별 정비안을 의회(조례)·단체장(규칙)에 한 번에 올리는 형식입니다. 제1조 목적, 제2조 정비대상, 부칙(시행일·유효기간)과 [별표] 정비대상 표 — 광주 동구의 41개 조례 일괄개정조례(2025) 등 실제 의결 사례의 형식입니다.${council.length ? ' 의회 소관 자치법규는 빼고 아래에 따로 적었습니다.' : ''}</p>`]])}
${bulk.map(bulkCard).join('')}${submitCheck.length ? `<p class="section-lead"><b>${h(SUBMIT_CHECK_NOTE)}</b> — ${submitCheck.map((n) => `「${h(n)}」`).join(', ')}${submitCheck.length > 1 ? ` ${submitCheck.length}건은` : '는'} 의회 이름이 붙었지만 일괄개정안에 그대로 두었습니다. 의원 발의로 따로 낼지 의회사무처와 확인하세요.</p>` : ''}` : ''}
${council.length ? `<h2>의회 소관이라 따로 정비 ${council.length}건</h2>
<p class="section-lead" title="의회 내부 조직·운영 자치법규라 단체장 명의 일괄개정안에서 뺐습니다. 정비안의 예고 명의는 의장입니다."><b>${h(bulk.councilNote ?? COUNCIL_NOTE)}</b> — 아래 정비안을 의회사무처에 넘기세요(의원이나 위원회 발의).</p>
<div class="table-wrap"><table><tr><th>자치법규</th><th>고칠 곳</th><th>현행 → 개정</th></tr>${council.map((c) => `<tr><td>${h(c.name)}</td><td>${c.places}곳</td><td>${c.rows.map((r) => `${h(r.units.join(', '))}: 「${h(r.from)}」 → 「${h(r.to)}」${/확인 필요/.test(r.note ?? '') ? ` ${checkBadge(r.note.match(/확인 필요(\([^)]*\))?/)[0])}` : ''}`).join('<br>')}</td></tr>`).join('')}</table></div>` : ''}
${warn.length ? `<h2>${checkBadge()} 자치법규별 — 확인할 것 ${warn.length}건</h2><p class="section-lead">아래 중 하나라 한 번 더 보세요. 파일 이름에 “검토필요”가 붙어 있습니다.</p><ul class="section-lead"><li>이름이 크게 바뀜</li><li>옛 이름 뒤 전부개정됨</li><li>같은 법령의 삭제된 조문도 인용</li><li>닮은 이름으로 고침</li></ul>${warn.map(card).join('')}` : ''}
${ok.length ? `<h2>자치법규별 — 바로 검토 가능 ${ok.length}건</h2><p class="section-lead">법제처 자료(법령 연혁·약칭)로 확인한 이름을 인용 문구에 반영한 것입니다.</p>
<details class="fold"${warn.length ? '' : ' open'}><summary>${ok.length}건 펼쳐 보기</summary>${ok.map(card).join('')}</details>` : ''}
${failedAll.length ? `<h2><span class="tag red">실패</span> 만들지 못한 것 ${failedAll.length}건</h2><div class="table-wrap"><table><tr><th>자치법규</th><th>이유</th></tr>${failedAll.map((f) => `<tr><td>${h(f.ordinance.name)}</td><td>${h(f.error)}</td></tr>`).join('')}</table></div>` : ''}
${manualSize ? `<h2>사람이 고칠 인용 ${manualSize}곳</h2><p class="section-lead">어디로 옮겨 갔는지 법령 연혁을 봐야 해서 자동으로 고치지 않았습니다(조문 삭제나 이동, 법령 폐지·전부개정).</p>
<div class="table-wrap"><table><tr><th>자치법규</th><th>인용</th><th>문제</th><th class="fx-go">고치기</th></tr>${manualRows.map((x) => `<tr${x.wholeRevision ? ' class="needs"' : ''}><td>${h(x.ordinance.name)} <span class="sub">${h(x.articles.map((a) => a.label).join('·'))}</span></td><td>「${h(x.law)}」 ${h(x.where ?? '')}</td><td>${h(ISSUE[x.type].title)}${x.wholeRevision ? ` ${checkBadge('조 번호 대조')}` : ''}</td><td class="fx-go"><a href="${h(amendHref(x.ordinance.name, `${x.articles.map((a) => a.label).join(', ')}의 「${x.law}」${x.where ? ` ${x.where}` : ''} 인용을 고쳐 주세요. 건강검진 결과: ${ISSUE[x.type].title}`))}" target="_blank" rel="noopener">조례 고치기</a></td></tr>`).join('')}</table></div>` : ''}
<footer>수정 지시는 법제처 자료와 규칙으로 만들었습니다. 결재 전에 개정안과 대비표를 한 번 더 읽어 주세요.</footer>`;
  return page('조례 정비안', `<style>.fx-find{margin:14px 0 0}.fx-find input{width:min(360px,100%);font:inherit;padding:6px 10px;border:1px solid #b9c3d0;border-radius:4px}.fx-go{white-space:nowrap}html.fx-file .fx-go{display:none}@media print{.fx-find,.fx-go{display:none}}</style>${body}`, `${HINT_JS}${PRINT_OPEN_JS}(${fixReportScript.toString()})();`);
}

/* 정비안 보고서 안 스크립트 — 이름으로 찾기, 파일로 연 보고서에서는 ‘조례 고치기’를 감춘다(갈 곳이 없다). 글자로 바꿔 넣으므로 바깥 변수를 쓰지 않는다 */
function fixReportScript() {
  if (!/^https?:$/.test(location.protocol)) document.documentElement.classList.add('fx-file');
  var q = document.getElementById('fxq'); if (!q) return;
  var norm = function (t) { return String(t).toLowerCase().replace(/\s+/g, ' ').trim(); };
  var rows = [].filter.call(document.querySelectorAll('article.card, table tr'), function (n) { return !n.querySelector('th') && !(n.tagName === 'TR' && n.closest('article.card')); });
  var opened = [];
  q.addEventListener('input', function () {
    var words = norm(q.value).split(' ').filter(Boolean), n = 0;
    rows.forEach(function (r) {
      var ok = words.every(function (w) { return (r._t || (r._t = norm(r.textContent))).indexOf(w) >= 0; });
      r.hidden = !ok;
      if (ok) { if (!r.closest('#focusLaw')) n++; var d = r.closest('details'); if (words.length && d && !d.open) { d.open = true; opened.push(d); } }
    });
    if (!words.length) { opened.forEach(function (d) { d.open = false; }); opened = []; }
    document.getElementById('fxn').textContent = words.length ? (n ? n + '건' : '찾는 말이 든 것이 없습니다') : '';
  });
}

// 부서가 거의 없을 때 안내의 자세한 내용 — 화면에는 한 줄만, 이 글은 title로
const DEPT_FEW_MORE = '부서 목록은 주로 훈령·예규(자치법규정보시스템)의 부서입니다. 자치법규정보시스템(ELIS)에 자치법규를 올릴 때 소관 부서를 함께 적어 두면 부서별로 나눠 볼 수 있습니다.';

// 예전 묶음 머리의 긴 설명 — 지금은 맨 아래 ‘이 검진이 본 것’에 모아 둔다(항목마다의 짧은 도움말은 checkup-items.js TAGS)
// 한 문단짜리 나열은 읽지 않는다 — 머리 한 줄(lead) + 짧은 목록(what) + 이렇게 하세요(how) (2026. 12. 1.)
export const SELF_REF_PLAIN = {
  lead: '우리 조례·규칙이 자기 조문이나 다른 우리 조례를 가리킨 곳과 과태료 금액을 봅니다.',
  what: [
    '조례 안 인용: 가리킨 조·항·호(“제8조에 따른”, “제2항”)가 지금 본문에 없는 곳. 조를 삭제하거나 번호를 옮긴 뒤 인용을 함께 고치지 못하면 생깁니다.',
    '항·호 번호: 한 조 안에서 항(①, ②)이나 호(1., 2.) 번호가 빠지거나 두 번 나온 곳.',
    '과태료 한도: 지방자치법 한도(1천만원)나 인용한 법의 상한(“50만원 이하”)을 넘는 곳. 본문 금액과 본문이 가리킨 조례 별표의 금액을 봅니다.',
    '시행령 부과기준과 다른 금액: 상위법 시행령에 과태료 부과기준 별표가 있으면 위반행위마다(근거 법조문·위반행위 글로 짝지어) 차수별 금액을 맞대어 ‘확인이 필요한 것’에 적습니다. 법이 과태료를 조례로 정하게 맡겼으면 달리 정할 수 있으니 까닭만 보면 됩니다.',
    '‘참고’로 두는 줄: 특정 중앙행정기관의 처분·검사에만 쓰는 시행령 줄(“보건복지부 소속 공무원의 검사”), 조례가 법을 준용해 따로 둔 과태료. 같은 위반행위인지부터 보면 됩니다.',
  ],
  how: [
    '없거나 삭제된 조를 가리킨 것(‘고쳐야 할 것’): 인용을 고치거나 지우세요.',
    '그 조에 없는 항·호를 가리킨 것(‘확인이 필요한 것’): 항을 빠뜨리고 “제2조제1호”처럼 적었거나 원문 표기 때문에 잘못 읽었을 수 있습니다. 원문을 보고 다음에 조례를 고칠 때 바로잡으세요.',
  ],
};
export const TERMS_PLAIN = {
  lead: '조문의 말을 규칙으로 맞대 봅니다.',
  what: [
    '바뀐 용어: 법령이 바꾼 말(“보육시설”→“어린이집”)은 ‘고쳐야 할 것’, 법제처·정부가 쓰지 않기로 한 말(“부녀”, “미망인”)은 ‘확인이 필요한 것’',
    '줄임말 불일치: “(이하 “시장”이라 한다)”로 줄여 놓고 뒤에서 “대전광역시장”을 그대로 쓴 곳',
    '조례와 규칙의 숫자: 조례와 그 시행규칙이 적은 위원 수나 임기가 다른 곳',
    '위원회 이름 겹침: 같은 이름의 위원회를 두 자치법규가 각각 두는 곳',
    '옛 기관 이름: 기구 개편 때 행정기구 조례 부칙으로 바꾼 이름(“공무원교육원”→“인재개발원”)이 조문에 남은 곳',
    '옛 부처 이름: 정부조직 개편으로 없어진 부·처·청 이름(“안전행정부장관”, “여성가족부”)이 남은 곳. 하나로 이어진 개편(“안전행정부”→“행정안전부”)은 ‘고쳐야 할 것’, 사무가 나뉜 개편(“국민안전처”→행정안전부·소방청·해양경찰청)은 ‘확인이 필요한 것’',
    '옛 부처 이름에서 빼는 것: 낫표 안 법령 이름, “종전의 ○○부”, 번호로 가리킨 옛 부령(“건설교통부령 제344호”)',
  ],
  how: [
    '‘고쳐야 할 것’: 다음에 그 자치법규를 고칠 때 함께 바꾸세요(문구만 바꾸는 정비). 옛 부처 이름은 <정비안 만들기>가 함께 만듭니다.',
    '‘확인이 필요한 것’: 일부러 그렇게 쓴 것일 수 있으니 원문을 보고 정하세요.',
    '용어 목록(config/terms.json)과 부처 개편 이력(config/ministries.json)은 기관 사정에 맞게 고칠 수 있습니다.',
  ],
};
export const RIGHTS_PLAIN = {
  lead: '주민에게 의무·불이익을 주는 조항에 법률 근거가 적혀 있는지 봅니다(지방자치법 제28조제1항 단서).',
  what: [
    '아직 전수 점검 전이라 ‘고쳐야 할 것’에는 두지 않습니다.',
    '자동 판정이 자주 틀려 ‘자동 판정이 어려운 것’ 칸에 따로 둡니다. 불이익이 따르는 조항이 앞에 있습니다.',
    '위임 문제가 아닌 것(시설 운영상 제한, 법률이 직접 정한 과태료): 까닭을 붙여 ‘참고’',
    '넣지 않은 것: 시장이나 위원회가 스스로 할 일, 노력 규정, 지원, 위탁, 시설 사용 조건, 사용료·수수료',
    '별표에만 적힌 과태료는 읽지 못합니다.',
  ],
  how: [
    '프로그램은 법률 이름이 “적혀 있는지”만 봅니다. 법률이 실제로 허락했는지는 소관 법률을 보고 판단해 주세요.',
    '해당이 없으면 항목의 ‘의견 보내기’로 알려 주세요.',
  ],
};
/** 위 설명 묶음 → HTML (글은 모두 꾸밈 없는 글자라 h로 감싼다) */
const plainHtml = (x) => `<p>${h(x.lead)}</p><ul>${x.what.map((t) => `<li>${h(t)}</li>`).join('')}</ul><p><b>이렇게 하세요</b></p><ul>${x.how.map((t) => `<li>${h(t)}</li>`).join('')}</ul>`;
export const termsTotal = (groups = []) => (groups ?? []).reduce((m, g) => m + g.items.length, 0);
export const rightsTotal = rightsCount;

// 보고서 바탕 — 세 칸과 항목 모양은 checkup-items-view.js(ITEMS_CSS)
const REPORT_CSS = `
body{background:#f6f7f9;color:#1d2633;font:15px/1.6 "Malgun Gothic","맑은 고딕","Apple SD Gothic Neo","Noto Sans KR",sans-serif}
main{max-width:1040px;margin:0 auto;padding:16px 16px 80px}
.eyebrow{margin:0;color:var(--k-sub);font-size:13px;font-weight:400}
h1{display:block;margin:2px 0 12px;padding:0;border:0;font-size:24px;line-height:1.3;color:var(--k-navy)}
h1::before{content:none}
.lead{margin:0 0 4px;font-size:14px;color:var(--k-sub)}
.new-line{margin:10px 0 0;font-size:13px;color:var(--k-sub)}
.new-line b{margin-right:6px;color:#1d2633}
.tools3{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin:16px 0 0;padding:8px 0;border-top:1px solid var(--k-line);border-bottom:1px solid var(--k-line);font-size:13px;color:var(--k-sub)}
.tools3 input[type=search],.tools3 select{font:inherit;font-size:13px;padding:5px 8px;border:1px solid var(--k-line);border-radius:4px;background:#fff;color:#1d2633;min-width:0;max-width:100%}
.tools3 input[type=search]{flex:1 1 200px;max-width:320px}
.tools3 label{display:inline-flex;align-items:center;gap:5px;white-space:nowrap;min-width:0}
.tools3 .sp{flex:1 1 0}
.tools3 .count{color:#1d2633;font-weight:700}
.linkbtn{appearance:none;border:0;background:none;padding:2px 0;color:var(--k-blue);font:inherit;font-size:13px;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.scope{margin:8px 0 0;font-size:14px;color:var(--k-sub)}
.scope-fold{margin:8px 0 0;font-size:14px}.scope-fold summary{cursor:pointer;color:var(--k-sub)}
.dept-tip{font-size:14px;color:var(--k-sub)}
.scope+.scope{margin-top:2px}
.filter-note{font-size:13px}
.guide{margin:26px 0 0;padding:10px 14px;border:1px solid var(--k-line);border-radius:6px;background:#fff;font-size:13px;color:#3a4453}
.guide>summary{cursor:pointer;font-size:15px;font-weight:700;color:#1d2633}
.guide h3{margin:12px 0 2px;font-size:14px;color:var(--k-navy)}
.guide p{margin:2px 0 0}
.guide ul{margin:2px 0 0;padding-left:18px}
details.fold{margin:12px 0 0;font-size:13px}
footer{margin:22px 0 0;font-size:12.5px;color:var(--k-sub)}
@media (max-width:640px){main{padding:12px 12px 64px}h1{font-size:21px}.tools3 .sp{display:none}}
/* 아이폰은 16px보다 작은 입력칸을 누르면 화면을 키워 버린다(2026. 12. 25.) */
@media (hover:none) and (pointer:coarse){input[type=search],select{font-size:16px!important}}
html.embed h1,html.embed .first3{display:none}
@media print{body{background:#fff}.tools3{display:none}}
`;

/* 보고서 안에서 도는 스크립트 — 거르기(찾기·새로 생긴 것만·부서), 숫자 다시 세기, 펼치기·접기, 인쇄. 글자로 바꿔 넣으므로 바깥 변수를 쓰지 않는다 */
function reportScript() {
  var $ = function (id) { return document.getElementById(id); };
  // 위임 공백 항목에 ‘조례 만들기 도우미’ — 법제비서 서버에서 열었을 때만(파일로 연 보고서는 갈 곳이 없다). 앱 화면에서 상위법과 조를 넣고 그때 계산
  if (/^https?:$/.test(location.protocol)) [].forEach.call(document.querySelectorAll('article[data-kit-law]'), function (a) {
    var foot = a.querySelector('.it-foot'); if (!foot) return;
    var l = document.createElement('a');
    l.className = 'kit-go'; l.target = window.self === window.top ? '_top' : '_blank'; l.rel = 'noopener'; // 결과 화면 안(sandbox)에서는 바깥 화면을 옮길 수 없어 새 창으로
     l.textContent = '조례 만들기 도우미';
    l.href = '/?delegate=' + encodeURIComponent(a.getAttribute('data-kit-law')) + '&at=' + encodeURIComponent(a.getAttribute('data-kit-at') || '');
    foot.appendChild(l);
  });
  // 고칠 곳·확인할 곳에 ‘이 조례 고치기’ — 조례 이름과 바꿀 내용을 채워 ‘조례 고치기’를 연다(위와 같은 까닭으로 서버에서 열었을 때만)
  if (/^https?:$/.test(location.protocol)) [].forEach.call(document.querySelectorAll('article.it'), function (a) {
    var d = a.dataset, foot = a.querySelector('.it-foot'), o = a.closest('.ord');
    if (!foot || !o || !/^(issue|dir|terms|self)$/.test(d.src) || !(d.b === '1' || d.b === '2') || 'fold' in d) return;
    var name = o.dataset.name; if (!name) return;
    var tx = function (s) { var e = a.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
    var at = [].map.call(a.querySelector('.it-where').childNodes, function (n) { return n.nodeType === 3 ? n.textContent : ''; }).join('').trim();
    // 어느 법령의 어느 이름인지는 근거 칸에 있다 — ‘조례 문장’(원문 인용)만 빼고 함께 싣는다
    var basis = [].map.call(a.querySelectorAll('.it-basis > div'), function (n) { var k = n.querySelector('b'), v = n.querySelector('span'); return k && v && !/문장$/.test(k.textContent) ? k.textContent + ': ' + v.textContent.replace(/\s+/g, ' ').trim() : ''; }).filter(Boolean).join(', ');
    var note = (at ? at + '의 ' : '') + (/^(issue|dir)$/.test(d.src) ? '인용을' : '문구를') + ' 고쳐 주세요. 건강검진 결과: ' + tx('.it-prob') + (basis ? ' (' + basis.slice(0, 300) + ')' : '') + ' ' + tx('.it-todo').replace(/^이렇게 하세요/, '');
    var l = document.createElement('a');
    l.className = 'kit-go'; l.target = window.self === window.top ? '_top' : '_blank'; l.rel = 'noopener';
    l.textContent = '이 조례 고치기';
    l.href = '/?amend=' + encodeURIComponent(name) + '&note=' + encodeURIComponent(note.slice(0, 600));
    foot.appendChild(l);
  });
  if (typeof window !== 'undefined' && window.self !== window.top) document.documentElement.classList.add('embed'); // 결과 화면 안 — 위에 이미 있는 제목은 감춘다
  var sel = $('dept'), box = $('q'), newOnly = $('newOnly');
  var norm = function (t) { return String(t).toLowerCase().replace(/\s+/g, ' ').trim(); };
  var tight = function (t) { return norm(t).replace(/[\s·ㆍ‧・]/g, ''); }; // 찾기 — 띄어쓰기ㆍ가운뎃점이 달라도
  var textOf = function (n) { return n._t || (n._t = tight(n.textContent)); };
  var bks = [].slice.call(document.querySelectorAll('.bk'));
  var fmt = function (n) { return Number(n).toLocaleString(); };
  var apply = function () {
    var dept = sel ? sel.value : '', q = norm(box ? box.value : ''), words = q ? q.split(' ').map(tight).filter(Boolean) : [], fresh = !!(newOnly && newOnly.checked);
    var any = !!(dept || q || fresh), cnt = { 1: 0, 2: 0, 3: 0, 4: 0 }, ords = { 1: 0, 2: 0, 3: 0, 4: 0 }, shown = 0, kcnt = {};
    bks.forEach(function (bk) {
      var seen = {}; // 같은 조례가 한 칸의 두 종류에 나뉘어 있어도 조례 수는 한 번만 센다
      var kds = [].slice.call(bk.querySelectorAll('.kd'));
      kds.forEach(function (k) { k._n = 0; });
      var b = bk.dataset.b; // 4: ‘자동 판정이 어려운 것’ — 세 칸 합에 넣지 않고 따로 센다
      bk.querySelectorAll('.ord').forEach(function (o) {
        var name = textOf(o.querySelector('.o-name')), n = 0, first = true;
        o.querySelectorAll('.it').forEach(function (it) {
          var ds = String(it.dataset.depts || '').split('|');
          // “부서 정보 없음”: 부서가 비어 있는 항목(위임 공백은 근거 조례 부서가 하나도 없는 것)
          var deptOk = !dept || (dept === '__none__' ? ds.every(function (d) { return !d; }) : ds.indexOf(dept) >= 0);
          var ok = deptOk && (!fresh || 'new' in it.dataset) && (!words.length || words.every(function (w) { return name.indexOf(w) >= 0 || textOf(it).indexOf(w) >= 0; }));
          it.hidden = !ok; it.classList.toggle('first-shown', ok && first);
          // ‘새로 생긴 것만’일 때는 한 항목에 조가 여럿이어도 새로 생긴 조만 센다(data-new)
          if (ok) { first = false; n += fresh ? +it.dataset.new || 1 : +it.dataset.n || 1; shown++; }
        });
        o.hidden = !n;
        var gn = o.querySelector('[data-gn]'); if (gn) gn.textContent = fmt(n);
        if (n) {
          var g = o.dataset.g; if (g == null || !seen[g]) ords[b]++; if (g != null) seen[g] = 1; cnt[b] += n;
          var kd = o.closest ? o.closest('.kd') : null; if (kd) kd._n += n;
          if (any) o.open = true;
        }
      });
      // 종류 머리 숫자 — 남은 것이 없는 종류는 감춘다. 거르는 중이면 맞는 것이 든 종류를 펼친다
      kds.forEach(function (k) {
        k.hidden = !k._n; kcnt[k.id] = k._n;
        var kn = k.querySelector('[data-kn]'); if (kn) kn.textContent = fmt(k._n);
        if (any && k._n) k.open = true;
      });
      var none = bk.querySelector('.b-none');
      if (none) { none.hidden = cnt[b] > 0; none.textContent = any ? '찾는 조건에 맞는 것이 이 칸에는 없습니다.' : '이 칸에 해당하는 것이 없습니다.'; }
      if (any && cnt[b]) bk.querySelector('details').open = true;
    });
    // 머리 요약 세 칸과 칸 머리띠의 숫자 — 보이는 항목으로 다시 센다(해제된 항목은 이미 ‘검토 끝낸 것’으로 옮겨져 여기 없다)
    document.querySelectorAll('[data-cnt]').forEach(function (e) { e.textContent = fmt(cnt[e.dataset.cnt]); });
    document.querySelectorAll('[data-ords]').forEach(function (e) { e.textContent = fmt(ords[e.dataset.ords]); });
    document.querySelectorAll('[data-kcnt]').forEach(function (e) { var n = kcnt[e.dataset.kcnt] || 0; e.textContent = fmt(n); var li = e.closest ? e.closest('li') : null; if (li) li.hidden = !n; });
    var total = cnt[1] + cnt[2] + cnt[3], foldN = cnt[4];
    var shownText = '고쳐야 할 것 ' + fmt(cnt[1]) + '건 · 확인이 필요한 것 ' + fmt(cnt[2]) + '건 · 참고 ' + fmt(cnt[3]) + '건';
    if ($('none')) $('none').hidden = !any || total + foldN > 0;
    if ($('shown')) $('shown').textContent = any ? '거른 결과 ' + fmt(total) + '건' + (foldN ? ' (자동 판정이 어려운 것 ' + fmt(foldN) + '건 따로)' : '') : '';
    var fn = $('filterNote');
    if (fn) { fn.hidden = !any; fn.textContent = '거른 결과만 실었습니다 — ' + [q && '찾기: “' + box.value.trim() + '”', dept && '담당 부서: ' + (dept === '__none__' ? '부서 정보 없음' : dept), fresh && '새로 생긴 것만'].filter(Boolean).join(' · ') + ' (' + shownText + (foldN ? ' · 자동 판정이 어려운 것 ' + fmt(foldN) + '건 따로' : '') + ')'; }
  };
  if (sel) sel.addEventListener('change', apply);
  if (newOnly) newOnly.addEventListener('change', apply);
  // 찾기는 치는 동안 조금 기다렸다가(0.15초) 거른다. Esc 는 찾는 말을 지운다
  var timer = 0;
  var search = function () { clearTimeout(timer); apply(); };
  if (box) {
    box.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(search, 150); });
    box.addEventListener('search', search);
    box.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box.value) { e.preventDefault(); box.value = ''; search(); } else if (e.key === 'Enter') { e.preventDefault(); search(); } });
  }
  apply();

  // 펼치기·접기 — ‘모두 접기’는 종류와 조례 줄을 접는다(칸 머리띠는 그대로) → 칸마다 종류 이름과 건수만 남는다
  var ordsAll = function () { return [].slice.call(document.querySelectorAll('.bk .ord, .bk .kd')); };
  if ($('openAll')) $('openAll').addEventListener('click', function () { document.querySelectorAll('.bk details').forEach(function (d) { d.open = true; }); });
  if ($('closeAll')) $('closeAll').addEventListener('click', function () { ordsAll().forEach(function (d) { d.open = false; }); });
  // 칸(#b1)이나 종류(#b1-cite)로 갈 때 — 그것과 그것을 싼 접힌 칸을 모두 펼친다
  var openBucket = function (id) {
    var e = $(id); if (!e || !e.closest) return;
    var d = e.querySelector(':scope > details'); if (d) d.open = true;
    for (var p = e.closest('details'); p; p = p.parentElement && p.parentElement.closest('details')) p.open = true;
  };
  document.querySelectorAll('.sum3 a, .sum-u').forEach(function (a) { a.addEventListener('click', function () { openBucket(a.getAttribute('href').slice(1)); }); });
  // 주소 끝(#): #b1~#b4 그 칸을 펼침, #new 새로 생긴 것만, #new=이름표 그 항목을 펼쳐 보여 줌(알림판 ‘바뀐 것’에서 넘어옴)
  var byHash = function () {
    var hs = location.hash;
    if (/^#b[1234](-[a-z]+)?$/.test(hs)) openBucket(hs.slice(1));
    if (hs === '#new' && newOnly && !newOnly.checked) { newOnly.checked = true; apply(); }
    var m = hs.match(/^#new=([a-z0-9]+)$/);
    if (m) {
      var it = [].slice.call(document.querySelectorAll('.it[data-ids]')).find(function (n) { return n.dataset.ids.split(' ').indexOf(m[1]) >= 0; });
      if (it && !it.hidden) {
        for (var d = it.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
        document.querySelectorAll('.it.hit').forEach(function (n) { n.classList.remove('hit'); });
        it.classList.add('hit'); it.scrollIntoView({ block: 'center' });
      }
    }
  };
  byHash(); addEventListener('hashchange', byHash);
  // 인쇄할 때는 모두 펼친다(끝나면 원래대로). 거른 채 인쇄하면 거른 숫자가 그대로 실린다
  var before = null, dets = [].slice.call(document.querySelectorAll('details'));
  addEventListener('beforeprint', function () { before = dets.map(function (d) { return d.open; }); dets.forEach(function (d) { d.open = true; }); });
  addEventListener('afterprint', function () { if (before) dets.forEach(function (d, i) { d.open = before[i]; }); });
}

/**
 * @param local 광역 본청이면 localCoverage(r) — 위임 공백마다 산하 시·군·구가 조례로 정했는지
 * @param fresh 7일 전 무렵 검진과 견준 것(src/checkup/history.js freshMarks) — { prevDay, span(며칠), ids: Map(placeKey → 이름표), gaps: Set('법령|조'), rules(규칙 개선으로 찾은 곳 수) }. 새로 생긴 항목에 ‘새로’ 표시와 ‘새로 생긴 것만’ 거르기를 단다. 없으면 표시 없이
 */
export function renderCheckupReport(r, { local = new Map(), fresh = null, deptHref = null, noticesFor = null, items: given = null, places = null } = {}) {
  const items = given ?? checkupItems(r, { fresh, local, places });
  const counts = bucketCounts(items);
  const buckets = bucketGroups(items);
  // 고쳐야 할 것·확인이 필요한 것의 조례·규칙 — 같은 이름을 다른 지자체가 최근 입법예고했으면 그 예고 목록으로 잇는다(src/law/notices.js noticeMatcher)
  if (noticesFor) {
    for (const b of buckets.filter((x) => x.bucket === 1 || x.bucket === 2)) {
      for (const g of [...b.groups, ...b.kinds.flatMap((k) => k.groups)]) {
        if (g.notices !== undefined || !['조례', '규칙'].includes(g.kind)) continue;
        const m = noticesFor(g.name);
        // 보고서 숫자(다른 지자체 N곳)와 링크 목록이 같게 — 우리 기관을 빼고 연다(전반검토3 안티그래비티 22)
        g.notices = m ? { ...m, href: `/notices.html?same=${encodeURIComponent(m.same)}${m.except ? `&except=${encodeURIComponent(m.except)}` : ''}&status=all` } : null;
      }
    }
  }
  const src = sourceCount(r);
  const tags = Object.fromEntries([...new Set(items.map((x) => x.tag))].filter((k) => TAGS[k]).map((k) => [k, TAGS[k]]));
  const NEW_TAG = '<em class="nw">새로</em>';
  const freshN = fresh ? fresh.ids.size + fresh.gaps.size : 0;
  const s = r.summary;
  const d = r.directives;
  const dirN = d && !d.error ? new Set(d.issues.map(placeKey)).size : 0;

  // 부서 목록 — 항목에 적힌 부서 모두(위임 공백은 그 법령을 인용한 우리 자치법규의 부서)
  const depts = [...new Set(items.flatMap((x) => x.depts).filter((d) => typeof d === 'string' && d))].sort((a, b) => a.localeCompare(b, 'ko'));
  const anyNoDept = items.some((x) => x.depts.every((v) => !v));
  // 조례·규칙 가운데 부서가 적힌 것 — 법제처 자치법규 자료는 담당부서명이 대부분 비어 있다(대전 942건 중 5건, 2026. 11. 22.)
  //   담당자가 올린 대응표(src/checkup/dept-map.js)로 채운 것도 센다 — 항목의 부서로
  const ordDeptKnown = given ? items.filter((x) => x.src === 'issue' && x.depts.some(Boolean)).reduce((n, x) => n + x.n, 0) : r.issues.filter((x) => x.ordinance.department).length;
  const ordDeptMissing = r.issues.length - ordDeptKnown;
  const deptFew = depts.length > 1 && ordDeptMissing > ordDeptKnown;
  const oneDept = !!given && depts.length === 1 && anyNoDept && ordDeptKnown > 0; // 한 부서만 올린 기관 — 그 부서와 나머지로 거른다
  const deptLine = deptFew ? `부서가 거의 등록돼 있지 않아(인용 오류 ${r.issues.length.toLocaleString()}곳 중 ${ordDeptKnown.toLocaleString()}곳) 부서로 거르기 어렵습니다. ‘부서 정보 없음’으로 보세요.`
    : !depts.length && items.length ? '이 자료에는 담당 부서 정보가 없어 부서로 거를 수 없습니다.'
    : depts.length === 1 && oneDept ? `부서가 적힌 것은 ${depts[0]}뿐입니다. 나머지는 ‘부서 정보 없음’으로 보세요.`
    : depts.length === 1 ? `이 자료에는 담당 부서 정보가 거의 없습니다(${depts[0]}만). 부서로 거를 수 없습니다.` : '';

  const notes = [
    ...(r.truncated ? [`자치법규 목록이 너무 커서 ${r.truncated.read}/${r.truncated.total}건까지만 받았습니다. 빠진 자치법규가 있을 수 있습니다.`] : []),
    ...(r.home.partial ? [`${r.home.org}${finalConsonant(r.home.org) ? '은' : '는'} 법제처 자치법규 자료가 아직 다 옮겨지지 않았을 수 있습니다. “없는 자치법규 이름”은 자료가 덜 들어와서일 수 있으니 참고로 보세요.`] : []),
  ];
  // 법제처 자료 날짜가 검진일과 다르면 — 주로 쓴 날과, 섞인 날이 있으면 그 범위를 따로
  const main = r.dataMain ?? r.dataFrom;
  const others = r.dataFrom && r.dataFrom !== r.dataTo ? (r.dataFrom === main ? dot(r.dataTo) : r.dataTo === main ? dot(r.dataFrom) : `${dot(r.dataFrom)} ~ ${dot(r.dataTo)}`) : '';
  // 인증키 없이 묶음 저장본으로만 검진했으면 저장본 날짜로 — 날짜는 모두 사람이 읽는 꼴(2026. 10. 16.)로
  const dateNote = r.dataSnapshot
    ? `법제처 저장본(${h(dot(r.dataSnapshot))} 기준, 일부 법령은 그 뒤 자료를 더함)${r.date !== r.dataSnapshot ? ` · ${h(dot(r.date))} 검진` : ''}`
    // 자료 날짜가 검진일보다 늦으면 판정 규칙만 바꿔 다시 판정한 결과(checkup-batch --rejudge)
    : r.dataFrom && main > r.date
    ? `${h(dot(r.date))} 검진 · 판정은 법제처 자료 ${h(dot(main))} 기준으로 다시 함${others ? ` (일부 ${h(others)})` : ''}`
    : r.dataFrom
    ? `법제처 자료 ${h(dot(main))} 기준${others ? ` (일부 ${h(others)})` : ''}${r.date !== main ? ` · ${h(dot(r.date))} 검진` : ''}`
    : `${h(dot(r.date))} 현행 법령 기준`;

  // 읽지 못한 까닭에 맞는 안내 — 저장본에 없는 기관(키 없는 PC)은 다시 해도 같으므로 “잠시 뒤”가 아니다
  const dirAdvice = (e) => (/저장본에 없/.test(e) ? `이 PC는 법제처 키 없이 저장본으로 돌아, 저장본에 든 대전광역시·충청북도 훈령·예규만 볼 수 있습니다. 법제처 키를 넣으면 ELIS에서 읽습니다(${h(e)}).`
    : /닿지 않/.test(e) ? `자치법규정보시스템(www.elis.go.kr)에 닿지 않습니다 — 기관망에서 바깥 접속이 막혔을 수 있습니다(${h(e)}).`
    : `잠시 뒤 다시 검진하세요. 그래도 같으면 ELIS 화면이 바뀐 것일 수 있습니다(${h(e)}).`);
  const dirLine = !d ? '' : d.error ? '훈령·예규는 이번에 읽지 못했습니다. 까닭은 맨 아래 ‘이 검진이 본 것’에 있습니다.'
    : d.count ? `훈령·예규 ${d.count.toLocaleString()}건도 같은 기준으로 보아 ${dirN ? `손볼 곳 <span id="dirN">${dirN}</span>건을 세 칸에 함께 넣었습니다(이름 앞에 종류 표시). 정비안에는 넣지 않습니다.` : '손볼 곳이 없었습니다.'}` : '';

  const optN = r.gaps.filter((g) => g.optional && !g.residual).length;
  const cross = (r.selfRefs ?? []).reduce((m, g) => m + g.items.filter((x) => x.kind === 'other').length, 0);
  const guide = `<details class="guide" id="t-guide"><summary>이 검진이 본 것과 세는 법</summary>
<h3>세 칸으로 나눈 기준</h3>
<ul><li><b>고쳐야 할 것</b>: 없어진 법령이나 조문을 인용한 것처럼 법령과 맞대 보니 틀린 곳입니다. 항목의 ‘이렇게 하세요’에 “확인하고”가 적힌 것은 바꿀 이름이나 조 번호를 한 번 더 봐 달라는 뜻입니다.</li><li><b>확인이 필요한 것</b>: 틀렸는지 프로그램이 정할 수 없어 담당자가 원문을 보고 판단할 곳입니다.</li><li><b>참고</b>: 급하지 않은 곳입니다. 다음에 그 조례를 고칠 때 함께 보면 됩니다.</li><li><b>자동 판정이 어려운 것</b>: 프로그램 판정이 자주 틀리는 점검입니다. 위 세 칸 숫자에 넣지 않고 따로 셉니다. 지금은 주민 의무와 불이익 조항이 여기에 있습니다.</li></ul>
<p>칸 안은 종류별로 묶었습니다. 같은 조례가 두 종류에 걸리면 종류마다 한 번씩 나옵니다.</p>
<h3>세는 법</h3>
<ul class="unit-note"><li>인용 오류: 조 하나에서 인용한 법령 하나가 1건 (같은 조에서 여러 번 써도 1건, 다른 조이거나 문제 종류가 다르면 따로). 한 항목에 조가 여럿이면 조 수만큼.</li><li>조례로 정하라고 맡긴 일: 법령 조항 하나가 1건</li><li>나머지: 조문 문장 하나가 1건</li>${optN ? `<li>“시설을 둘 수 있다”, “사업을 하려는 경우”처럼 그 일을 하기로 할 때만 조례가 필요한 위임 ${optN}건은 ‘참고’</li>` : ''}</ul><p class="unit-note">${counts.fold.n ? `자동 판정이 자주 틀리는 점검 ${counts.fold.n.toLocaleString()}건은 맨 아래 ‘자동 판정이 어려운 것’ 칸에 따로 두고 세 칸 숫자에서 뺐습니다. 세 칸과 그 칸을 더한 수` : '세 칸을 더한 수'}는 이 검진이 찾은 모든 줄의 수(${src.total.toLocaleString()}건)와 같습니다.</p>
<p>정해 둔 기준으로 찾은 것이라(AI 짐작 아님) 같은 자료로 다시 돌려도 결과가 같습니다.</p><p><정비안 만들기>의 숫자는 조례·규칙의 인용 오류(고쳐야 할 것 ${s.high.toLocaleString()}건, 확인이 필요한 것 ${s.medium.toLocaleString()}건)만 세므로 이 화면의 칸 숫자보다 작습니다.</p>
${(r.terms ?? []).length || r.orgNames ? `<h3>용어, 줄임말, 옛 기관과 부처 이름</h3>${plainHtml(TERMS_PLAIN)}${r.orgNames ? `<p class="sub">옛 기관 이름: ${r.orgNames.error ? h(`이번에는 찾지 못했습니다 — ${r.orgNames.error}`) : h(`${r.orgNames.sources.map((n) => `「${n}」`).join('·')}의 지난 판 ${r.orgNames.versions}개 부칙에서 바뀐 이름 ${r.orgNames.names}개를 모아 찾았습니다.`)}</p>` : ''}` : ''}
${rightsCount(r.rights) ? `<h3>주민에게 의무나 불이익을 주는 조항</h3>${plainHtml(RIGHTS_PLAIN)}` : ''}
${(r.selfRefs ?? []).length ? `<h3>조례 안 인용과 과태료 금액</h3>${plainHtml(SELF_REF_PLAIN)}${cross ? `<p class="sub">다른 우리 조례를 가리킨 깨진 인용은 ${cross}곳입니다.</p>` : ''}` : ''}
${r.gaps.length ? `<h3>법령이 조례로 정하라고 한 일</h3><p>법령이 “이 내용은 조례로 정한다”고 맡겼는데 그 조례가 보이지 않는 것입니다. 다른 이름의 조례에 있는지 먼저 확인하고, 없으면 조례를 만들거나 고칠지 검토하세요.</p><ul><li>‘고쳐야 할 것’: 법 문장이 의무인 것</li><li>‘확인이 필요한 것’: 우리 기관에 해당하는지, 다른 이름의 기구가 맞는지 봐야 하는 것</li><li>‘참고’: 세부만 맡겼거나 그 일을 하기로 할 때만 필요한 것</li></ul>` : ''}
${d ? `<h3>훈령·예규</h3><p>법제처 자치법규 자료에는 지자체 훈령·예규가 들어 있지 않아, 자치법규정보시스템(ELIS)에서 ${d.error ? '읽으려 했으나 읽지 못했습니다' : d.count ? `${Object.entries(d.kinds ?? {}).map(([k, n]) => `${h(k)} ${n}건`).join('·')}을 읽어` : '찾아봤으나 우리 기관의 현행 훈령·예규가 없어'}${d.error ? '.' : ' 조례와 같은 기준으로 인용을 맞대 봤습니다.'} 훈령·예규는 입법예고 대상이 아니라 소관 부서가 직접 고치므로 정비안에는 넣지 않았습니다.</p><p>${d.error ? dirAdvice(d.error) : '항목마다 원문(ELIS)을 열어 확인하고, 그 훈령·예규를 다음에 고칠 때 함께 바로잡으세요. “고시”나 “지침”을 찾지 못한 것은 국가정보원 보안 지침처럼 법제처에 공개되지 않은 지침일 수 있습니다.'}</p>${d.hidden?.length ? `<p class="sub">ELIS가 본문을 보여 주지 않는 것 ${d.hidden.length}건(비공개 문서로 보여 인용을 보지 못함): ${d.hidden.map(h).join(' / ')}</p>` : ''}${d.errors?.length ? `<p class="sub">본문을 읽지 못한 것 ${d.errors.length}건: ${d.errors.map(h).join(' / ')}</p>` : ''}${d.lookupErrors?.length ? `<details class="fold"><summary>훈령·예규가 인용한 법령 가운데 조회하지 못한 것 ${d.lookupErrors.length}종 — 그만큼 덜 봤습니다</summary><ul class="sub">${d.lookupErrors.map((e) => `<li>${h(e)}</li>`).join('')}</ul></details>` : ''}` : ''}
</details>`;

  const body = `<style>${ITEMS_CSS}${REPORT_CSS}${OPINION_CSS}${ITEMS_PANEL_CSS}</style><script>document.documentElement.classList.add('ck')</script>${OPINION_SLOT}<p class="eyebrow">${h(r.home.org)} · ${dateNote}</p>
<h1>조례 건강검진</h1>
${callout(notes, '자료 안내')}
${summaryHtml(counts, buckets)}
<p class="first3">${counts.total ? (counts[1].n ? '먼저 빨간 칸부터 보세요.' : '고쳐야 할 것은 나오지 않았습니다.') : '손볼 곳은 나오지 않았습니다.'}<small>노란 칸은 원문을 보고 판단하고, 회색 칸은 다음에 조례를 고칠 때 보면 됩니다.</small></p>
${fresh ? `<p class="new-line"><b>${fresh.span ? `최근 ${fresh.span}일(${h(dot(fresh.prevDay))} 검진과 견줌)` : `지난 검진(${h(dot(fresh.prevDay))})과 견줌`}</b>${freshN ? `새로 생긴 곳 <b class="n">${freshN}</b>곳${fresh.rules ? `(검진 규칙 개선으로 찾은 ${fresh.rules}곳 포함)` : ''} — 항목에 ${NEW_TAG} 표시가 붙어 있습니다` : '새로 생긴 곳이 없습니다'}</p>` : ''}
<p class="op-line" id="opLine" hidden></p>
<p class="print-only filter-note" id="filterNote" hidden></p>
${items.length ? `<div class="tools3" role="search">
<input type="search" id="q" placeholder="조례 이름, 조 번호, 낱말로 찾기" aria-label="찾기 (자치법규 이름, 조, 법령 이름, 조례 문장)" autocomplete="off" spellcheck="false">
${freshN ? '<label><input type="checkbox" id="newOnly"> 새로 생긴 것만</label>' : ''}
${depts.length > 1 || oneDept ? `<label>부서 <select id="dept" aria-label="담당 부서"><option value="">전체</option>${depts.map((v) => `<option>${h(v)}</option>`).join('')}${anyNoDept ? '<option value="__none__">부서 정보 없음</option>' : ''}</select></label><small class="dept-tip">${deptFew ? '부서 등록이 적어 대부분 빠집니다' : '부서 정보가 없는 항목은 빠집니다'}</small>` : ''}
<span class="count" id="shown" aria-live="polite"></span><span class="sp"></span>
${deptHref ? `<a class="linkbtn" href="${h(deptHref)}" download title="고칠 곳과 확인할 곳을 소관 부서별로 나눈 엑셀 — 부서에 나눠 보내고 처리 결과를 받을 때">부서별 배정표(엑셀)</a>` : ''}
<button class="linkbtn" id="openAll" type="button">모두 펼치기</button><button class="linkbtn" id="closeAll" type="button">모두 접기</button>
</div>` : ''}
<details class="scope-fold"><summary>이 보고서 읽는 법</summary>
<p class="scope">자치법규 <b>${r.ordinances.toLocaleString()}</b>건${kindsText(r.kinds) ? `(${h(kindsText(r.kinds))})` : ''}, 법령 인용 <b>${r.citations.toLocaleString()}</b>곳을 ${r.dataSnapshot ? `법제처 저장본(${h(dot(r.dataSnapshot))})의 법령` : '법제처 현행 법령'}과 맞대 봤습니다. 정해 둔 기준으로 찾은 결과라 다시 돌려도 같습니다.</p>
${dirLine ? `<p class="scope">${dirLine}</p>` : ''}${deptLine ? `<p class="scope" id="deptNote"${deptFew ? ` title="${h(DEPT_FEW_MORE)}"` : ''}>${h(deptLine)}</p>` : ''}
</details>
<p class="empty-note" id="none" aria-live="polite" hidden>이 조건에 맞는 항목이 없습니다.</p>
<div id="buckets">${bucketsHtml(buckets, { tags, counts })}</div>
${DONE_SECTION}
${guide}
${r.errors.length ? `<details class="fold"><summary>조회하지 못한 것 ${r.errors.length}건</summary><ul class="sub">${r.errors.map((e) => `<li>${h(e)}</li>`).join('')}</ul></details>` : ''}
<footer title="이름·조 번호로 맞댄 결과입니다.">고치기 전에 법령 연혁에서 옮겨 간 조문을 확인하세요. 판단하지 않은 것: 우리 훈령·예규 인용, 다른 지자체 자치법규 인용</footer>`;
  // 의견·해제 겹치기가 맨 먼저 — 숫자 세기가 항목을 읽기 전에 해제된 항목을 ‘검토 끝낸 것’으로 옮긴다 (src/report/opinion-overlay.js)
  // 표와 오른쪽 패널(checkup-items-panel.js)은 거르기 스크립트보다 앞에 둔다 — 줄 표시는 거르기가 바꾸는 hidden 을 그대로 따른다
  const script = `${opinionJs()}${itemsJs(tags)}${itemsPanelJs()}(${reportScript.toString()})();`;
  return page('조례 건강검진', body, script);
}
