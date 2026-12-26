// 법제비서(규정 제·개정 에이전트) — 화면 동작 (프레임워크 없음)
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** 검진 결과 종류별 건수 { 조례: 397, 규칙: 68, 의회규칙: 15 } → “조례 397, 규칙 68, 의회규칙 15” (예전 결과처럼 없으면 빈 글) */
const kindsText = (k) => (k && typeof k === 'object' ? Object.entries(k).filter(([, n]) => n > 0).map(([t, n]) => `${t} ${Number(n).toLocaleString()}`).join(', ') : '');
// 결과 첫머리 숫자 칸, “확인 필요” 이유 상자 — 보고서(src/report/style.js)와 같은 모양
/** 기관 이름 + ‘로/으로’ — “충청북도로”, “금산군으로” (ㄹ 받침은 ‘로’) */
const orgRo = (name) => { const c = (String(name).at(-1)?.charCodeAt(0) ?? 0) - 0xac00, f = c >= 0 && c < 11172 ? c % 28 : 0; return `${name}${f && f !== 8 ? '으로' : '로'}`; };
const heroTiles = (list) => `<div class="tiles-row">${list.map((t) => `<div class="stat ${t.tone ?? ''}"><span>${esc(t.label)}</span><b>${esc(t.value ?? 0)}<small>${esc(t.unit ?? '')}</small></b>${t.note ? `<em class="note">${esc(t.note)}</em>` : ''}</div>`).join('')}</div>`;
/** 첫 문장만 (개정 결과 화면 요약 — 전문은 보고서 ‘요약’에) */
const firstSentence = (s) => { const t = String(s ?? '').trim(); const m = t.match(/^[\s\S]*?(?:다|음|함|임)\.(?=\s|$)/); return m ? m[0] : t; };
/** 진행 기록 한 줄 다듬기 — “200/1274종 확인”은 무엇을 셌는지 밝히고, 천 단위 쉼표(24차 D24·D32) */
const niceLog = (m) => String(m ?? '')
  .replace(/(\d+)\/(\d+)종 확인/, (_, a, b) => `법령·자치법규 ${(+b).toLocaleString()}종 중 ${(+a).toLocaleString()}종 확인`)
  .replace(/(?<![\d.,-])(\d{4,})(?=\s?(?:곳|종|건|개))/g, (d) => (+d).toLocaleString());
// 위임 공백 수 — 보고서 칩과 같게 볼 것(의무+확인할 것+참고)만 세고, 조건부(gaps에는 들어 있음)는 따로
const gapSeen = (x) => (x.gapsMust ?? 0) + (x.gapsAsk ?? 0) + (x.gapsRest ?? 0);
const gapOpt = (x) => Math.max(0, (x.gaps ?? 0) - gapSeen(x));
const callout = (lines, title = '확인할 것') => `<div class="callout"><b><i aria-hidden="true">!</i>${esc(title)}</b>${lines.length === 1 ? `<p>${esc(lines[0])}</p>` : `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`}</div>`;

/* ── 이 브라우저의 우리 기관·담당자 ───────────────────
   전국 여러 기관이 한 서버를 함께 쓰므로 사람마다 다르다. 서버에 저장하지 않고 이 브라우저에 두며,
   이 화면이 보내는 요청마다 실어 보낸다(x-home·x-author) — 서버는 그 기관으로 작업한다 (src/context.js) */
const ME_KEY = 'regulation-agent.me';
const loadMe = () => { try { return JSON.parse(localStorage.getItem(ME_KEY) || '{}') || {}; } catch { return {}; } };
let me = loadMe();
const saveMe = (patch) => { me = { ...me, ...patch }; try { localStorage.setItem(ME_KEY, JSON.stringify(me)); } catch { /* 저장 못 하는 브라우저는 이번 화면에서만 */ } };
/* ── 내 AI 키 ─────────────────────────────────────────
   서버 AI를 끈 서버에서 AI 기능을 쓰려는 사람이 넣는 자기 키. 이 브라우저(localStorage)에만 두고,
   AI를 부르는 작업을 시작하는 요청(POST /api/jobs — 개정안·제정안 초안, 의견조회의 AI 선택)에만 실어 보낸다.
   건강검진·위임사항·초안 검사처럼 AI를 쓰지 않는 작업에는 보내지 않는다(needs-ai.js — 서버와 같은 규칙).
   서버는 그 작업에만 쓰고 저장하지 않는다 (src/llm/personal.js) */
import { wantsAiKey } from './needs-ai.js';
import { everydayNote } from './everyday-note.js';
const AI_KEY = 'regulation-agent.ai';
const loadAi = () => { try { const a = JSON.parse(localStorage.getItem(AI_KEY) || 'null'); return a && typeof a.key === 'string' && a.key ? a : null; } catch { return null; } };
let myAi = loadAi();
const aiHeaders = (a) => ({ 'x-ai-key': a.key, 'x-ai-provider': a.provider === 'openai' ? 'openai' : 'anthropic', ...(a.model ? { 'x-ai-model': a.model } : {}), ...(a.provider === 'openai' && a.base ? { 'x-ai-base': a.base } : {}) });
/* 이 브라우저의 표 — 로그인이 없어서, 내가 만든 작업만 목록에 보이게 서버가 이 표로 가린다(src/server.js ownerOf). 이름·기관과 상관없는 무작위 글자 */
const OWNER_KEY = 'regulation-agent.owner';
const owner = (() => {
  try { const v = localStorage.getItem(OWNER_KEY); if (/^[a-f0-9]{32}$/.test(v ?? '')) return v; } catch { /* 아래에서 새로 */ }
  const v = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  try { localStorage.setItem(OWNER_KEY, v); } catch { /* 저장 못 하는 브라우저는 이번 화면에서만 */ }
  return v;
})();
const nativeFetch = window.fetch.bind(window);
window.fetch = (url, opts = {}) => {
  if (typeof url === 'string' && url.startsWith('/')) {
    const h = new Headers(opts.headers || {});
    h.set('x-owner', owner);
    if (me.home) h.set('x-home', encodeURIComponent(me.home));
    // 요청 머리는 16KB까지라 칸마다 줄인다 — 주소에 긴 글을 넣고 저장하면 그 뒤 모든 요청이 막히던 것(2026. 12. 25.)
    if (me.author) h.set('x-author', encodeURIComponent(JSON.stringify(Object.fromEntries(Object.entries(me.author).map(([k, v]) => [k, typeof v === 'string' ? [...v].slice(0, k === 'address' ? 200 : 100).join('') : v])))));
    if (aiMine() && wantsAiKey(url, opts)) for (const [k, v] of Object.entries(aiHeaders(myAi))) h.set(k, v);
    opts = { ...opts, headers: h };
  }
  return nativeFetch(url, opts);
};

/* 입법예고 모아보기 — 처음 열 때 /notices.html 을 안에 띄우고, 내용 높이에 맞춰 틀 높이를 늘린다(같은 서버라 안을 읽을 수 있다) */
function loadNoticesFrame() {
  const f = document.getElementById('ntcFrame');
  if (!f || f.src) return;
  f.addEventListener('load', () => {
    const body = f.contentDocument?.body; if (!body) return;
    const fit = () => { f.style.height = `${body.scrollHeight + 8}px`; };
    fit(); new ResizeObserver(fit).observe(body);
  });
  f.src = '/notices.html?embed=1';
}

/* ── 상태 ─────────────────────────────────────────── */
let status = null;
/** 내 키로 AI를 쓰는 상태인가 (저장된 AI 답만 쓰는 서버에서는 내 키를 쓰지 않는다) */
function aiMine() { return !!myAi && !status?.replayOnly && !byokOff(); }
/** 운영자가 내 AI 키를 막은 서버(.env BYOK=off) — 키 칸을 감추고, 키를 넣으라는 안내도 하지 않는다 */
function byokOff() { return !!status?.byok?.off; }
/** 서버 AI가 꺼져 있고 내 키도 없다 — AI 단추를 끄고 ‘내 키 연결하기’를 보인다 (예시는 저장된 AI 답으로 된다) */
function aiOffNoKey() { return !!status?.aiOff && !aiMine(); }
const aiGo = () => (byokOff() ? '' : ' <button type="button" class="link ai-key-go">AI를 쓰려면 — 내 키 연결하기</button> · <a class="link" href="/manual/aikey.html" target="_blank" rel="noopener">방법 보기</a>');
const sameText = (a, b) => String(a ?? '').replace(/\s+/g, ' ').trim() === String(b ?? '').replace(/\s+/g, ' ').trim();
/** 지금 적힌 입력이 ‘예시 넣기’의 예시 그대로인가 — 서버 AI가 꺼져 있어도 예시는 저장된 AI 답으로 해 볼 수 있다 */
function demoReady(id) {
  try {
    if (id === 'runAmend') return !!chosen && !upPick && !$('#billFile').files[0] && examplesOf('amend').some((e) => e.name === chosen.name && sameText(e.intent, $('#intent').value));
    if (id === 'runEnact') return examplesOf('enact').some((e) => sameText(e.name, $('#enName').value) && sameText(e.purpose, $('#enPurpose').value) && JSON.stringify(e.laws) === JSON.stringify(getLaws()));
  } catch { /* 화면이 다 준비되기 전 */ }
  return false;
}
/** 지금 입력이 예시 그대로라 저장된 AI 답으로 돌릴 작업인가 — 내 키·서버 AI가 있어도 예시는 저장된 답만 쓴다(서버에 demo로 알린다) */
function exampleInput(id) { return demoReady(id) && (id !== 'runEnact' || $$('#regions input').every((c) => c.checked)); }
/** AI가 필요한 시작 단추를 누를 수 있나 */
function aiOk(id) { return aiOffNoKey() ? demoReady(id) : !!status?.llm || aiMine(); }
// 작업을 시작하는 단추와 필요한 키 (llm: AI 키, law: 법제처 인증키)
const START = ['runReview', 'runAmend', 'runEnact', 'runInspect', 'runDelegation', 'runCheckup', 'scRun', 'ckAll'];
const NEEDS = { runAmend: 'llm', runEnact: 'llm', runInspect: 'law', runDelegation: 'law', runCheckup: 'law' };
// 꺼진 단추 옆 작은 글씨·title — 키를 넣는 일은 설치한 분 몫이므로 쉬운 말로
// 빨간 줄: 머리(무엇이 없나) + 할 일 — title·화면 읽기에는 이어 붙인 한 문장
const NEED_TEXT = {
  llm: ['AI 키 없음', '설치한 분께 ‘npm run setup’ 부탁'],
  law: ['법제처 인증키 없음', '설치한 분께 ‘npm run setup’ 부탁'],
};
// 설정 › 연결 상태의 ‘바꿀 수 있는 AI’ 자세히 — 숫자는 docs/구동안내서.html 3장 표 그대로 (읽기 전용, 관리자 암호 없이 보임)
const SWAP_DETAIL = `<details class="more swap"><summary>자세히</summary>
  <p class="muted">젬마(gemma3:12b) 실측 · 2026. 10. 27. · 맥북 M5 메모리 16GB · Ollama, 4비트 양자화(Q4_K_M), 글 길이 32K · 법제처는 저장본 · 같은 예시를 Claude(claude-opus-5-5)와 비교</p>
  <ul>
    <li><b>개정 1</b> 인재개발원 시설사용료(별표 1 대강당·소강당 2만5천원) — 젬마 3번 중 2번 정상(1번은 “고칠 곳 없음”), 별표 2/2 반영, 25~30초. Claude도 정상 — 바뀐 칸·금액은 같고 개정문 꼴만 다름</li>
    <li><b>개정 2</b> 다자녀가정 감면 신설 — 젬마는 위치를 “[제8조제4호]”로 쓰고 없어도 될 “제11조 삭제”까지 지시해 코드가 둘 다 거부(문서를 만들지 않음). Claude 정상</li>
    <li><b>제정</b> 분산에너지 활성화 지원 조례 — 젬마 11개 조, 오류 0 · 확인할 것 2, 170초. Claude 16개 조, 오류 0 · 확인할 것 3 / 디지털 포용 촉진 조례 — 젬마 12개 조, 오류 0, 177초. Claude 18개 조</li>
    <li><b>검토의견</b> 재한외국인처우기본법 의견조회 — 젬마 의견 4건이 모두 근거 번호가 없어 걸러짐(회신 0건), 107초. Claude 5건. 대조 오류 2·경고 2, 영향 조례 7건은 Claude와 같음(코드 규칙)</li>
  </ul>
  <p class="muted">교체는 자동 테스트(test/llm-provider-swap.test.js)로도 확인합니다 — 가짜 OpenAI 호환 서버로 예시 개정·제정을 돌려 Claude와 같은 개정문·조 수가 나오는지 봅니다.</p>
</details>`;
/** 접어 둔 자세한 설명 한 덩이 (html은 이미 esc한 것) */
const more = (html) => `<details class="more"><summary>자세히</summary><p>${html}</p></details>`;
// 폴링 중인 작업(여럿일 수 있음)과 화면에 보고 있는 작업은 따로 둔다
const pollers = new Map(); // id → { timer, shown, misses, type, title }
// 돌고 있는 작업 종류 → 그 일을 시작하는 단추들 (단추에 “진행 중…”을 보인다)
// 이어서 고치기 — 지금 보는 개정안 작업(finish에서 정함)
let moreBase = null, moreTitle = '';
const contBase = new Map(); // 이어서 고치기 작업 → 앞선 개정안 작업(실패하면 돌아갈 곳)
const KIND_BUTTONS = { review: ['runReview', 'rvExample', 'rvPickRun'], amend: ['runAmend', 'moreRun'], enact: ['runEnact'], inspect: ['runInspect', 'ckExample'], selfcheck: ['scRun', 'ckAll'], delegation: ['runDelegation', 'dgExample'], checkup: ['runCheckup'], fix: ['makeFix'] };
const jobKind = (type, title = '') => (type === 'enact' ? (/자가진단\(조례 전체\)/.test(title) ? 'selfcheck' : /초안 검사/.test(title) ? 'inspect' : 'enact') : type);
const busyButtons = () => new Set([...pollers.values()].flatMap((p) => KIND_BUTTONS[jobKind(p.type, p.title)] ?? []));
let authorDirty = false; // 담당자 칸에 저장하지 않은 글이 있나 — 있으면 상태를 다시 읽어도 덮지 않는다
let viewing = null;
/**
 * 개정·제정 입력칸 아래 AI 안내 한 줄(늘 보임) — 지금 AI 상태에 맞는 문구로
 * 「공공 AI 서비스 UI/UX 가이드라인」(행정안전부·NIA, 2026. 11.) 1-1-a(AI 사용 사실 알림)·1-1-b(시작 전 안내)
 */
function renderAiHints(mine, off, replay) {
  const text = mine || (status.llm && status.llm.provider !== 'replay' && !status.aiOff) ? 'AI가 초안을 씁니다. 틀릴 수 있으니 결과를 꼭 확인하세요.'
    : byokOff() ? '이 서버는 AI로 새 초안을 쓰지 않습니다. 예시는 저장된 AI 답으로 보여 주며, 틀릴 수 있으니 결과를 꼭 확인하세요.'
    : off ? '서버 AI가 꺼져 있습니다. 예시나 내 AI 키로만 AI가 초안을 쓰고, 틀릴 수 있으니 결과를 꼭 확인하세요.'
      : replay ? 'AI 키가 없어 예시만 저장된 AI 답으로 씁니다. AI가 쓴 글이니 결과를 꼭 확인하세요.'
        : 'AI가 설정되지 않아 초안을 쓰지 못합니다. 설정에서 내 AI 키를 연결하면 AI가 초안을 씁니다.';
  for (const el of $$('[data-ai-hint]')) el.textContent = text;
}
/** 화면 맨 아래 운영 기관·책임 부서·문의처 한 줄 — 관리자 ‘기관 기본값’이 다 비었으면 숨긴다. 보안 신고 안내(SECURITY.md) 고리를 함께 */
const SECURITY_URL = 'https://github.com/kjahyuk-wq/beopje-biseo/blob/main/SECURITY.md';
function renderOperator() {
  const f = $('#siteFoot'), o = status.operator;
  f.hidden = !o;
  if (!o) { f.innerHTML = ''; return; }
  const part = (label, v) => (v ? `<span><b>${label}</b> ${esc(v)}</span>` : '');
  f.innerHTML = `${part('운영 기관', o.org)}${part('책임 부서', o.dept)}${part('문의', o.contact)}<a href="${SECURITY_URL}" target="_blank" rel="noopener">보안 문제 신고(새 창)</a>`;
}
async function loadStatus() {
  status = await fetch('/api/status').then((r) => r.json());
  // 연결 상태는 문제가 있을 때만 위에 보인다 (정상이면 조용히)
  const pill = $('#status');
  // 키 없이 시연하는 PC(저장본 + 저장된 AI 답)는 한 마디로 — “…으로 동작 · …으로 동작”처럼 되풀이하지 않게(24차 D42)
  // 서버 AI를 끈 서버·내 키로 쓰는 사람에게는 ‘저장된 AI 답으로 시연 중’이 아니다
  const mine = aiMine(), off = aiOffNoKey();
  const replay = status.llm?.provider === 'replay' && !status.aiOff && !mine, snap = !status.lawOc && !!status.lawSnapshot;
  $('#aiBadge').hidden = !mine;
  const problems = [
    snap && replay ? '시연 중(법제처 저장본과 저장된 AI 답)' : !status.lawOc && (snap ? '법제처 저장본으로 시연 중' : '법제처 인증키 없음'),
    status.lawFallback?.count > 0 && '법제처 연결 안 됨(지난 자료로 답함)',
    !status.llm && !mine && !status.aiOff ? 'AI 미설정' : replay && !snap && '저장된 AI 답으로 시연 중',
  ].filter(Boolean);
  pill.hidden = !problems.length;
  // 설정 맨 위 ‘지금 할 수 있는 일’ — 규칙 기능은 늘 되고, AI 초안은 키에 따라
  const can = (ok, t) => `<span class="chip ${ok ? 'ok' : 'warn'}">${esc(t)}</span>`;
  $('#capList').innerHTML = [can(true, '조례 검진과 정비안'), can(true, '입법예고 모아보기'),
    mine || (status.llm && status.llm.provider !== 'replay' && !status.aiOff) ? can(true, 'AI 초안 쓰기') : can(false, replay || byokOff() ? 'AI 초안은 예시만' : 'AI 초안은 내 AI 키를 넣으면')].join(' ');
  pill.textContent = problems.join(', ');
  // 휴대폰 폭에서는 짧은 한 마디만(점 하나만 남지 않게)
  pill.dataset.short = problems.length > 1 ? '확인 필요' : /시연/.test(problems[0] ?? '') ? '시연 중' : /연결 안 됨/.test(problems[0] ?? '') ? '연결 안 됨' : /인증키/.test(problems[0] ?? '') ? '키 없음' : 'AI 미설정';
  // 건강검진 걸리는 시간 — 법제처에서 새로 받는 날은 대전 본청 21분 남짓(2026. 11. 23. 잼), 저장본·같은 날 다시는 20~30초 (시연 점검 2026. 11. 21.)
  $('#checkupTime').textContent = snap ? '저장본으로 검진 — 30초 안팎' : '그날 처음은 10분 안팎(이 PC에서 처음이면 20분쯤) · 다시 하면 30초 안팎';
  pill.title = `${problems.join(', ')}. 설정의 연결 상태에서 자세히 볼 수 있습니다`;
  pill.setAttribute('aria-label', pill.title);
  $('#statusDetail').innerHTML = `
    <dt>AI 모델</dt><dd>${mine ? `<span class="chip ok"><i aria-hidden="true">✓</i> 내 키로 사용 중</span> ${esc(`${myAi.provider === 'openai' ? 'OpenAI 호환' : 'Claude'} · ${myAi.model || status.byok?.defaultModel || '기본 모델'}`)}${status.aiOff ? ' <small class="muted">(서버 AI는 꺼짐)</small>' : ''}` : off ? `<span class="chip blue">서버 AI 꺼짐</span> 규칙 기능과 예시는 그대로 됩니다.${aiGo()}` : status.llm?.provider === 'replay' ? `<span class="chip red"><i aria-hidden="true">!</i> AI 키 없음 · 예시만 됨</span>${more(`${esc(upDots(status.llm.model))}으로 동작합니다. 예시 입력(examples/README.md)의 개정·제정·검토의견만 되고, 새 입력에는 AI 키가 필요합니다.`)}` : status.llm ? esc(`${status.llm.provider} · ${status.llm.model}`) : `<span class="chip red"><i aria-hidden="true">!</i> AI 미설정</span> 규칙 기능만 됩니다${status.llmError ? more(esc(status.llmError)) : ''}`}</dd>
    <dt>바꿀 수 있는 AI</dt><dd>Claude · OpenAI 호환 서버(Ollama·vLLM·AI 공통기반) <span class="chip ok"><i aria-hidden="true">✓</i> 젬마 실측</span>${SWAP_DETAIL}</dd>
    <dt>법제처 API</dt><dd>${status.lawOc ? '<span class="chip ok"><i aria-hidden="true">✓</i> 인증키 있음</span>' : status.lawSnapshot ? `<span class="chip red"><i aria-hidden="true">!</i> 인증키 없음</span> ${esc(upDot(status.lawSnapshot.date))} 저장본으로 동작${more(`예시(examples/)와 대전광역시·충청북도 기준 흐름만 됩니다. ${esc(upDot(status.lawSnapshot.date))} 뒤에 바뀐 법령은 반영되지 않습니다.`)}` : '<span class="chip red"><i aria-hidden="true">!</i> 인증키 없음</span> 영향 조례·개정·제정을 쓸 수 없습니다'}</dd>
    <dt>담당자</dt><dd>${status.author ? esc(`${status.author.org} ${status.author.dept} ${status.author.rank} ${status.author.name}`) : '<span class="chip blue">담당자 미입력</span> 문서 담당자 칸이 ○○○로 찍힙니다 — 위 ‘담당자’에 넣기'}</dd>`;
  // 처음 화면에 우리 기관을 늘 보여 주고 바로 바꿀 수 있게 — 단독 설치 서버는 기관이 정해져 있어 바꾸기 단추를 감춘다
  if ($('#firstPick')) $('#firstPick').hidden = !!status.orgFixed;
  if (status.author && !authorDirty) for (const [k, v] of Object.entries(status.author)) { const el = $(`#authorForm [name=${k}]`); if (el) el.value = v; }
  showHome(status.home);
  renderOrgNote();
  // 알림판: 기준 날짜와 맨 아래 연결 상태 한 줄(법령 자료·AI)
  $('#hbDate').textContent = new Date().toLocaleDateString('ko-KR');
  const src = $('#hbSource');
  src.innerHTML = `<span><b>법령 자료</b>${status.lawOc ? (status.lawFallback?.count > 0 ? '법제처 연결 안 됨 — 지난 자료로 답함' : '법제처에서 바로 읽음') : snap ? `법제처 저장본(${esc(upDot(status.lawSnapshot.date))}) — 예시 기관만 됩니다` : '법제처 인증키 없음 — 조회할 수 없습니다'}</span><span><b>AI</b>${mine ? '내 키로 초안 쓰기 가능' : off ? (byokOff() ? '꺼짐 — 초안 쓰기는 예시만 됩니다' : '서버 AI 꺼짐 — 초안 쓰기는 내 키를 연결해야 합니다') : !status.llm ? '설정 안 됨 — 초안 쓰기는 할 수 없습니다' : replay ? '키 없음 — 저장된 예시 답만 됩니다' : '초안 쓰기 가능'}</span><span><b>담당자</b>${status.author ? esc([status.author.dept, status.author.name].filter(Boolean).join(' ')) : '미입력 — 설정에서 넣습니다'}</span>`;
  src.hidden = false;
  // 키가 없으면 할 수 없는 일은 단추를 끄고 이유를 보여 준다
  //   AI 키: 개정·제정 / 법제처 키: 위임사항·건강검진 (의견조회 대조는 키 없이도 일부 됨)
  for (const id of START) {
    const need = NEEDS[id];
    if (!need) continue;
    const b = $('#' + id);
    // 서버 AI 꺼짐 + 내 키 없음: 단추는 예시를 넣었을 때만 켜지고(setBusy), 이유와 ‘내 키 연결하기’는 늘 보인다
    const aiOffHere = need === 'llm' && off;
    const ok = need === 'llm' ? !off && (!!status.llm || mine) : !!(status.lawOc || status.lawSnapshot);
    const [head, tail] = ok ? ['', ''] : aiOffHere ? ['서버 AI 꺼짐', '예시만 됩니다'] : NEED_TEXT[need];
    const why = ok ? '' : `${head} — ${tail}`;
    b.title = why;
    let note = b.parentElement.querySelector('.ai-need');
    if (!ok && !note) { note = document.createElement('span'); note.className = 'ai-need alert'; note.id = id + 'Need'; b.after(note); }
    if (note) { note.className = `ai-need alert${aiOffHere ? ' warn' : ''}`; note.innerHTML = ok ? '' : `<b><i aria-hidden="true">!</i> ${esc(head)}</b>${esc(tail)}${aiOffHere ? aiGo() : ''}`; }
    if (ok && note) note.remove();
    if (ok) b.removeAttribute('aria-describedby'); else b.setAttribute('aria-describedby', id + 'Need');
  }
  renderAiHints(mine, off, replay);
  renderOperator();
  renderAiOff();
  fillAiForm();
  setBusy(pollers.size > 0);
  renderAuthorNote();
  // 유사 조례: 우리 시·도를 뺀 시·도 (시·군·구면 전부)
  // 상태를 다시 읽어도(담당자·AI 키 저장) 빼 둔 시·도는 그대로 둔다
  const unpicked = new Set($$('#regions input').filter((el) => !el.checked).map((el) => el.value));
  $('#regions').innerHTML = status.regions.map((r) => `<label><input type="checkbox" value="${esc(r)}" checked> ${esc(r)}</label>`).join('');
  for (const el of $$('#regions input')) if (unpicked.has(el.value)) el.checked = false;
}

/**
 * 담당자 정보가 비었으면 시작 단추 옆에 한 줄 — 검토의견서·예고문·파일 이름에 “○○과 ○○○”가 그대로 찍히는 것을 미리 알린다(24차 D10),
 * 설정의 담당자 머리에는 “아직 저장 안 됨”(D28)
 */
/** 의견조회 화면 — 서버 AI가 꺼져 있고 내 키가 없으면 AI 선택지를 끄고 무엇이 되는지 알린다 */
function renderAiOff() {
  const off = aiOffNoKey();
  const a = $('#optAmend');
  if (off) a.checked = false;
  a.disabled = off;
  const n = $('#rvAiOff');
  n.hidden = !off;
  n.innerHTML = off ? `<b>서버 AI 꺼짐</b>AI 검토의견과 ‘조례마다 고칠지 판단’은 ${byokOff() ? '할 수 없습니다' : '내 키가 있어야 합니다'}. 나머지는 그대로 됩니다.${aiGo()}` : '';
  n.title = off ? '키 없이 되는 것: 의안 대조, 영향 조례 찾기, 규칙으로 뽑는 의견. ‘예시로 해 보기’는 저장된 AI 답으로 됩니다.' : '';
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('.ai-key-go, #aiBadge')) return;
  openPanel('settings');
  $('#aiForm').scrollIntoView({ block: 'center' });
  $('#aiKey').focus({ preventScroll: true });
});
// 서버 AI 꺼짐 + 내 키 없음: 입력이 예시 그대로일 때만 시작 단추가 켜진다 — 적는 대로 다시 본다
for (const ev of ['input', 'change', 'click']) document.addEventListener(ev, () => { if (status && aiOffNoKey() && !pollers.size) setTimeout(() => { if (!starting) setBusy(false); }, 0); });

/* 설정 › 내 AI 키 */
const aiProv = () => ((status?.byok?.bases ?? []).length ? $('input[name=aiProv]:checked')?.value ?? 'anthropic' : 'anthropic');
function aiProvChanged() {
  const open = aiProv() === 'openai';
  $('#aiBaseWrap').hidden = !open;
  $('#aiModel').placeholder = open ? '예) 그 서버의 모델 이름' : `예) ${status?.byok?.defaultModel ?? ''}`;
}
function fillAiForm() {
  // 내 AI 키를 막은 서버 — 칸을 감춘다. 예전에 저장한 키가 이 브라우저에 남아 있으면 지우는 단추만 보인다
  $('#aiForm').hidden = byokOff();
  $('#aiLeft').hidden = !(byokOff() && myAi);
  const bases = status?.byok?.bases ?? [];
  $('#aiProvRow').hidden = !bases.length;
  $$('input[name=aiProv]').forEach((r) => { r.checked = r.value === (bases.length && myAi?.provider === 'openai' ? 'openai' : 'anthropic'); });
  $('#aiBase').innerHTML = bases.map((b) => `<option value="${esc(b)}"${myAi?.base === b ? ' selected' : ''}>${esc(b)}</option>`).join('');
  if (document.activeElement !== $('#aiModel')) $('#aiModel').value = myAi?.model ?? '';
  aiProvChanged();
  const st = $('#aiState');
  st.hidden = !myAi; st.classList.toggle('on', !!myAi);
  st.textContent = myAi ? (status?.replayOnly ? '저장됨 · 이 서버에서는 안 씀' : '연결됨') : '';
  $('#aiKeyNote').textContent = myAi ? '저장된 키가 있습니다 — 바꿀 때만 새 키를 붙여 넣으세요(저장된 키는 다시 보여 주지 않습니다)' : '';
  $('#aiClear').hidden = !myAi;
  const plain = location.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  // 막지 않고 알리기만 한다 — 기관이 이미 내부망 공유로 쓰고 있을 수 있다. 아예 막으려면 .env의 BYOK=off
  $('#aiPlain').hidden = !plain;
  $('#aiWhy').textContent = status?.replayOnly ? '이 서버는 저장된 AI 답만 쓰는 상태라 내 키를 쓰지 않습니다.'
    : status?.aiOff ? '서버 AI가 꺼져 있어 AI 기능은 내 키로만 됩니다. 건강검진 같은 규칙 기능은 키 없이 됩니다.'
      : '서버에 AI가 연결되어 있으면 키 없이도 됩니다. 내 키를 넣으면 그때부터 내 키로 AI를 씁니다.';
  $('#aiWhy').title = status?.aiOff && !status?.replayOnly ? '키 없이 되는 규칙 기능: 건강검진, 자가진단, 위임사항 확인, 초안 검사, 의안 대조' : '';
}
/** 화면에 적힌 값(키 칸이 비었으면 저장된 키) → { provider, key, model, base } 또는 { error } */
function aiFormValue() {
  const provider = aiProv();
  const key = $('#aiKey').value.trim() || (myAi?.provider === provider ? myAi.key : '');
  if (!key) return { error: '키를 붙여 넣어 주세요' };
  if (!/^[\x21-\x7e]{8,400}$/.test(key)) return { error: '키에 빈칸이나 한글이 섞였거나 너무 짧습니다 — 다시 복사해 붙여 넣으세요' };
  const model = $('#aiModel').value.trim();
  if (model && !/^[\w.:/@-]{1,80}$/.test(model)) return { error: '모델 이름에 쓸 수 없는 글자가 있습니다' };
  if (provider === 'openai' && !model) return { error: '모델 이름을 적어 주세요' };
  return { provider, key, model, base: provider === 'openai' ? $('#aiBase').value : '' };
}
const aiSay = (msg, bad = false) => { const m = $('#aiMsg'); m.textContent = msg; m.classList.toggle('err', bad); };
$$('input[name=aiProv]').forEach((r) => r.addEventListener('change', aiProvChanged));
$('#aiForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = aiFormValue();
  if (v.error) { aiSay(v.error, true); return; }
  myAi = v;
  let kept = true;
  try { localStorage.setItem(AI_KEY, JSON.stringify(v)); } catch { kept = false; }
  $('#aiKey').value = '';
  aiSay(kept ? '저장했습니다 — 이 PC의 이 브라우저에만. ‘연결 확인’을 눌러 보세요' : '이 브라우저가 저장을 막아 두어 이 화면을 닫으면 사라집니다');
  loadStatus();
});
for (const id of ['#aiClear', '#aiLeftClear']) $(id).addEventListener('click', () => {
  myAi = null;
  try { localStorage.removeItem(AI_KEY); } catch { /* 저장 못 하는 브라우저 */ }
  $('#aiKey').value = ''; $('#aiModel').value = '';
  aiSay('지웠습니다 — 이 브라우저에 키가 남아 있지 않습니다');
  loadStatus();
});
$('#aiTest').addEventListener('click', async () => {
  const v = aiFormValue();
  if (v.error) { aiSay(v.error, true); return; }
  aiSay('확인하는 중… (최대 1분)');
  $('#aiTest').disabled = true;
  const r = await fetch('/api/ai/test', { method: 'POST', headers: { 'content-type': 'application/json', ...aiHeaders(v) }, body: '{}' }).then((x) => x.json()).catch((x) => ({ error: `서버에 닿지 못했습니다 (${x.message})` }));
  $('#aiTest').disabled = false;
  if (r.ok) aiSay(`연결됨 — ${r.model} · ${(r.ms / 1000).toFixed(1)}초${$('#aiKey').value.trim() ? ' · ‘저장’을 눌러야 이 브라우저에 남습니다' : ''}`);
  else aiSay(`연결 안 됨: ${r.error}`, true);
});

const authorOf = () => me.author ?? status?.author ?? null;
function renderAuthorNote() {
  const a = authorOf();
  const empty = !a || !String(a.dept ?? '').trim() || !String(a.name ?? '').trim();
  $$('.author-note').forEach((el) => {
    el.hidden = !empty;
    el.innerHTML = empty ? '<span class="chip blue">담당자 빈칸</span> 문서에 ○○과, ○○○로 찍힘 · <button type="button" class="link author-go">설정에 넣기</button>' : '';
  });
  $('#authorState').hidden = !empty || !!me.authorSaved;
}
document.addEventListener('click', (e) => { if (e.target.closest('.author-go')) { openPanel('settings'); $('#aDept').focus(); } });
// 머리줄 상태 점(휴대폰)·알약을 누르면 설정 › 연결 상태
$('#status').addEventListener('click', () => { openPanel('settings'); const d = $('#statusDetail').closest('details'); if (d) { d.open = true; d.scrollIntoView({ block: 'center' }); } });

/** 입력 칸 아래 빨간 한 줄 — 브라우저 경고창(alert) 대신(24차 D22). 고치면 지운다 */
/** 입법예고 예정일 — 덜 친 연도(0202)와 먼 날짜는 막고, 지난 날·토요일·일요일은 한 줄로 알린다. 만들어도 되면 true */
function noticeOk(sel) {
  const el = $(sel), v = el.value;
  fieldError(el, '');
  if (!v && !el.validity.badInput) return true;
  if (!v || Math.abs(+v.slice(0, 4) - new Date().getFullYear()) > 2) {
    const say = '날짜를 확인해 주세요. 연도까지 네 자리로 적어야 합니다', box = el.closest('details');
    fieldError(el, say);
    if (box) box.open = true;
    if (!el.offsetParent) alert(`입법예고 예정일: ${say}`); // 도우미 화면에서는 그 칸이 보이지 않는다
    return false;
  }
  const d = new Date(`${v}T00:00:00`), t = new Date(); t.setHours(0, 0, 0, 0);
  const say = [d < t && '지난 날짜입니다', [0, 6].includes(d.getDay()) && `${d.getDay() ? '토' : '일'}요일입니다`].filter(Boolean);
  if (say.length) fieldError(el, `${say.join('. ')}. 맞으면 그대로 두세요`);
  return true;
}
for (const s of ['#amNotice', '#enNotice']) $(s).addEventListener('change', () => noticeOk(s));
function fieldError(anchor, msg) {
  const box = anchor.closest('.field, .actions, .lead') ?? anchor.parentElement;
  let el = box.querySelector(':scope > .field-err');
  if (!msg) { el?.remove(); return; }
  if (!el) { el = document.createElement('p'); el.className = 'field-err'; el.setAttribute('role', 'alert'); box.append(el); }
  el.textContent = msg;
}

/* ── 우리 기관 ─────────────────────────────────────── */
const orgShort = (org) => (org === status.home.org ? (status.home.level === 'sido' ? '본청' : status.home.sigungu) : org.startsWith(status.home.org.split(' ')[0] + ' ') ? org.split(' ').slice(1).join(' ') : org);
function showHome(h) {
  $('#homeName').textContent = h.org;
  $$('.home-org').forEach((el) => { el.textContent = h.org; });
  $('#homeScopeNote').textContent = h.level === 'sido' ? (h.local ? `(본청·${h.local})` : '') : '';
  // 설정의 기관명을 고쳐 읽었거나(옛 이름·일반구) 알 수 없어 대전으로 돌렸으면 알린다
  if (h.note) { $('#homeSaved').textContent = h.note; if (h.invalid) $('#homeName').textContent = `${h.org} (설정 확인 필요)`; }
  const sido = $('#hSido');
  if (!sido.options.length) sido.innerHTML = status.sidos.map((s) => `<option value="${esc(s.key)}">${esc(s.name)}</option>`).join('');
  sido.value = h.sidoKey;
  loadSigungu(h.sidoKey, h.sigungu ? h.org : '').then(() => {
    // 법제 담당자가 기관 설정에서 고정했으면 여기서는 바꾸지 못한다
    $$('#homeForm select, #homeForm button').forEach((el) => { el.disabled = !!status.orgFixed; });
    if (status.orgFixed) $('#homeSaved').textContent = '법제 담당자가 고정한 기관입니다 · 바꾸려면 아래 ‘기관 설정’';
  });
}
/**
 * 처음 화면 기관 아래 한 줄 — 방금 바꾼 기관 알림, 그리고 키 없는 체험(법제처 저장본)에서 예시가 없는 기관을 골랐을 때 길 안내.
 * 저장본·저장된 AI 답은 대전광역시·충청북도 예시뿐이라, 다른 기관은 단추를 눌러도 “찾지 못했습니다”로 멈춘다
 */
let orgNoteSaved = '';
const keylessOther = () => !!status && !status.lawOc && !!status.lawSnapshot && !EXAMPLES[status.home.org];
function renderOrgNote() {
  const note = $('#orgNote');
  const tip = keylessOther()
    ? `<span class="alert"><b><i aria-hidden="true">!</i> 키 없음</b>대전·충북 예시만 됩니다${status.orgFixed ? '' : ' <button type="button" class="link" id="backDaejeon">대전광역시로 바꾸기</button>'}</span><span class="muted">${esc(status.home.org)} 검진 결과는 ‘전국 현황’에서 봅니다</span>`
    : '';
  note.innerHTML = [esc(orgNoteSaved), tip].filter(Boolean).join(' ');
  $('#backDaejeon')?.addEventListener('click', async () => {
    const dj = status.sidos.find((x) => x.name === '대전광역시');
    if (!dj) return;
    $('#hSido').value = dj.key;
    await loadSigungu(dj.key, '');
    $('#homeForm').requestSubmit();
  });
}
let sigunguSeq = 0;
async function loadSigungu(key, selected = '') {
  const seq = ++sigunguSeq;
  const sel = $('#hSigungu');
  sel.innerHTML = '<option value="">불러오는 중…</option>';
  sel.dataset.loading = '1';
  // 법제처 키가 없거나 IP가 미등록이면 {error}가 온다 — 목록 대신 안내
  const got = await fetch(`/api/sigungu?sido=${encodeURIComponent(key)}`).then((r) => r.json()).catch((e) => ({ error: `서버에 연결하지 못했습니다 (${e.message})` }));
  if (seq !== sigunguSeq) return; // 그사이 다른 시·도를 골랐으면 버린다
  delete sel.dataset.loading;
  const list = Array.isArray(got) ? got : [];
  const name = status.sidos.find((s) => s.key === key)?.name ?? '';
  sel.innerHTML = `<option value="">${esc(name)} 본청${Array.isArray(got) && !list.length ? ' (기초자치단체 없음)' : ''}</option>` + list.map((o) => `<option value="${esc(o)}">${esc(o.slice(name.length + 1))}</option>`).join('');
  if (got?.error) $('#homeSaved').textContent = `시·군·구 목록을 못 불러옴: ${got.error}`; // 성공이면 저장 안내를 지우지 않는다
  sel.value = selected;
}
$('#hSido').addEventListener('change', (e) => loadSigungu(e.target.value));
$('#firstPick')?.addEventListener('click', () => { $('.tab[data-tab=settings]').click(); $('#hSido').focus(); });
$('#homeChange').addEventListener('click', () => { $('.tab[data-tab=settings]').click(); $('#hSido').focus(); });
$('#homeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  // 시·군·구 목록을 받는 중에 저장하면 고르지 않은 본청으로 저장된다
  if ($('#hSigungu').dataset.loading) { $('#homeSaved').textContent = '시·군·구 목록을 불러오는 중입니다. 목록이 나온 뒤 저장하세요.'; return; }
  const prevOrg = status.home.org;
  const sido = status.sidos.find((s) => s.key === $('#hSido').value);
  const jurisdiction = $('#hSigungu').value || sido.name;
  // 서식에 적을 기관명이 비었거나 전 기관 이름 그대로면 새 기관으로 맞춘다
  const { jurisdiction: _j, ...author } = { ...(me.author ?? {}), ...Object.fromEntries(new FormData($('#authorForm'))) };
  // 이 브라우저에서 처음 고르는 것이거나(서버 설정을 미리 채워 보여 준 것) 전 기관 이름 그대로면 서식의 기관명도 새 기관으로
  if (!me.author || !author.org || author.org === status.home.org) author.org = jurisdiction;
  const before = { home: me.home, author: me.author }, typed = authorDirty;
  saveMe({ home: jurisdiction, author });
  authorDirty = false; // 적던 담당자도 위에서 함께 저장했다
  // 기관을 바꾸면 자료를 새로 불러오느라 몇 초~수십 초 걸린다 — 아무것도 안 뜨면 멈춘 줄 안다(2026. 12. 15.)
  const btn = e.submitter ?? $('#homeForm button[type=submit]');
  const btnText = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = '바꾸는 중…'; }
  $('#homeSaved').textContent = `${orgRo(jurisdiction)} 바꾸는 중입니다. 자료를 불러오느라 잠시 걸립니다.`;
  try {
    try { await loadStatus(); } catch {
      saveMe(before); authorDirty = typed; // 화면은 전 기관인데 저장만 새 기관으로 남지 않게
      $('#homeSaved').textContent = '서버에 연결하지 못해 바꾸지 못했습니다. 잠시 뒤 다시 해 보세요.';
      return;
    }
    $('#homeSaved').textContent = `${orgRo(jurisdiction)} 바꿨습니다 — 이 브라우저에 저장됩니다`;
    if (status.home.org !== prevOrg && resultId) dropResult(); // 전 기관의 결과 탭 — 누르면 “지웠거나 없는 작업”이라고 하던 것(2026. 12. 25.)
    if (status.home.org !== prevOrg) mandPlace = ''; // 전 기관에서 고른 시·군·구를 새 기관에 묻지 않게
    if (status.home.org !== prevOrg) await loadStats(); // ‘전국 현황’ 칸의 우리 기관 값·순위도 새 기관 것으로
    await loadHistory(); // 처음 화면의 지난 검진 숫자를 새 기관 것으로 — 옛 기관 검진 결과가 잠깐이라도 남지 않게 기다린다
  } finally { if (btn) { btn.disabled = false; btn.textContent = btnText; } }
  // 기관이 바뀌었으면 할 일 화면의 입력·고른 조례·예시 순번을 비운다 — 전 기관 조례가 남아 새 기관 개정안에 섞이지 않게 (시연 점검 2026. 11. 21.)
  if (status.home.org !== prevOrg) for (const name of ['amend', 'enact', 'review', 'delegation']) resetPanel(name);
  rememberWork({ org: status.home.org });
  // 저장하면 처음 화면으로 — 바꾼 기관을 거기서 바로 확인한다
  orgNoteSaved =`${orgRo(jurisdiction)} 바꿨습니다 — 이 브라우저에만 저장됩니다.`;
  renderOrgNote();
  goHome();
});

/* ── 화면 이동: 처음 화면(할 일 고르기) ↔ 할 일 화면 ↔ 결과 화면 ── */
// 다른 할 일로 옮기면 지난 결과는 감춘다(기록에서 다시 볼 수 있음). 진행 중인 작업은 그대로 둔다
// 브라우저 ‘뒤로’도 처음 화면으로 오게 화면마다 기록을 남긴다
// 기록·최근 작업에서 연 결과는 ‘result’ 화면 — 할 일 카드 없이 결과만 보인다
let current = null;
// 화면이 바뀌면 그 화면 제목으로 초점을 옮기고 창 제목도 바꾼다 — 화면 읽기 프로그램·키보드 사용자가 어디로 왔는지 알게
const BASE_TITLE = document.title;
const smooth = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
function focusHeading(el, title) {
  document.title = title ? `${title} — 법제비서` : BASE_TITLE;
  if (!el) return;
  el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}
/** 메뉴·바로 가기에서 지금 화면 표시(.on + aria-current) — name 이 없으면 알림판 */
function setCurrentMenu(name) {
  const mark = (x, on) => { x.classList.toggle('on', on); if (on) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); };
  $$('.tab').forEach((x) => mark(x, !!name && x.dataset.tab === name));
  const home = $('#treeHome'); if (home) mark(home, !name);
}

/* ── 열린 화면 탭(e호조식) ─ ⌂ 홈은 늘 있고, 화면을 열면 탭이 생긴다. ×로 닫아도 그 화면의 입력·돌고 있는 작업은 그대로다 */
const TAB_NAMES = { review: '의견조회 회신', amend: '조례 고치기', enact: '조례 만들기', delegation: '위임사항 확인', checkup: '조례 건강검진', selfcheck: '위임조례 자가진단', stats: '전국 현황', notices: '입법예고 모아보기', history: '작업 기록', settings: '설정', result: '작업 결과' };
let openTabs = [];
let resultId = null; // ‘작업 결과’ 탭이 보여 주는 작업
function addTab(name) { if (TAB_NAMES[name] && !openTabs.includes(name)) { openTabs.push(name); rememberWork({ tabs: openTabs }); } renderTabs(); }
function renderTabs() {
  const bar = $('#mdi'); if (!bar) return;
  const running = (name) => (name === 'result' ? pollers.has(resultId) : pollers.has(work?.jobs?.[name]));
  const html = `<span class="mdi-tab mdi-home${current === null ? ' on' : ''}"><button type="button" class="mdi-go" data-go=""${current === null ? ' aria-current="page"' : ''}>⌂ 홈</button></span>`
    + openTabs.map((n) => `<span class="mdi-tab${current === n ? ' on' : ''}${running(n) ? ' run' : ''}"><button type="button" class="mdi-go" data-go="${n}"${current === n ? ' aria-current="page"' : ''}>${TAB_NAMES[n]}${running(n) ? '<span class="sr"> (작업 진행 중)</span>' : ''}</button><button type="button" class="mdi-x" data-close="${n}" aria-label="${TAB_NAMES[n]} 닫기" title="닫기">×</button></span>`).join('');
  if (bar.dataset.html === html) return; // 같은 모양이면 다시 그리지 않는다(초점 유지)
  const focused = document.activeElement?.closest?.('#mdi') ? [document.activeElement.dataset.go, document.activeElement.dataset.close] : null;
  bar.dataset.html = html; bar.innerHTML = html;
  if (focused) (focused[1] != null ? bar.querySelector(`[data-close="${focused[1]}"]`) ?? bar.querySelector('.mdi-tab.on .mdi-go') : bar.querySelector(`[data-go="${focused[0]}"]`))?.focus();
  bar.querySelector('.mdi-tab.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function goTab(name) {
  if (!name) { if (current !== null) { goHome(); setTimeout(() => { if (current !== null) goHome(true); }, 300); } return; }
  if (name === current) return;
  if (name === 'result') { if (resultId) openJob(resultId); else closeTab('result'); } else openPanel(name);
}
function closeTab(name) {
  const i = openTabs.indexOf(name); if (i < 0) return;
  openTabs.splice(i, 1); rememberWork({ tabs: openTabs });
  if (current === name) goTab(openTabs[i] ?? openTabs[i - 1] ?? ''); // 고른 탭을 닫으면 옆 탭(없으면 홈)으로
  renderTabs();
}
$('#mdi')?.addEventListener('click', (e) => {
  const x = e.target.closest('[data-close]'); if (x) { closeTab(x.dataset.close); return; }
  const g = e.target.closest('[data-go]'); if (g) goTab(g.dataset.go);
});

function openPanel(name, fromHistory = false) {
  openSeq++; // 여는 중이던 결과가 늦게 와 이 화면을 덮지 않게
  if (current !== name) $('#job').hidden = true; // 돌고 있어도 감춘다 — 이 화면의 작업이면 아래 showPanelJob 이 다시 보인다
  // 기록은 늘 [처음 화면, 할 일 화면] 두 칸 — 할 일끼리 옮겨 다녀도 ‘뒤로’ 한 번이면 처음 화면
  if (!fromHistory && current !== name) history[current || history.state?.panel ? 'replaceState' : 'pushState']({ panel: name }, '');
  current = name;
  rememberWork({ panel: name, viewing: name === 'result' ? viewing : resultId });
  $('#home').hidden = true;
  $('#back').hidden = false;
  $$('.panel').forEach((p) => { p.hidden = p.dataset.panel !== name; });
  setCurrentMenu(name);
  addTab(name);
  window.scrollTo({ top: 0 });
  updateRunning();
  if (name === 'stats') loadStats();
  if (name === 'notices') loadNoticesFrame();
  if (name === 'settings') loadAdmin();
  if (name === 'checkup' && !pollers.has(work.jobs?.checkup)) showTodayCheckup();
  else showPanelJob(name);
  // 결과만 보는 화면에는 h2가 없어 작업 제목으로
  const h = name === 'result' ? $('#jobTitle') : $(`.panel[data-panel="${name}"] h2`);
  focusHeading(h, name === 'result' ? '작업 결과' : h?.innerText.trim()); // innerText — 숨긴 “· 초안 검사”는 빼고
}
function goHome(fromHistory = false) {
  if (fromHistory !== true && current) { history.back(); return; } // popstate가 다시 부른다
  openSeq++;
  current = null;
  rememberWork({ panel: null, viewing: resultId });
  $('#home').hidden = false;
  $('#back').hidden = true;
  $$('.panel').forEach((p) => { p.hidden = true; });
  setCurrentMenu(null);
  $('#job').hidden = true;
  window.scrollTo({ top: 0 });
  updateRunning();
  focusHeading($('#home h1'), null);
}
/** 위 막대의 “작업 진행 중” — 돌아가는 작업이 있는데 지금 화면에 안 보일 때만 (처음 화면에서는 카드 아래 멀리 있으니 늘 보여 준다) */
function updateRunning() {
  const seen = current !== null && current !== 'stats' && viewing && pollers.has(viewing) && !$('#job').hidden;
  $('#running').hidden = !pollers.size || seen;
  renderTabs();
}
// 누르면 그 작업을 시작한 화면으로(모르면 결과 화면으로)
$('#running').addEventListener('click', () => {
  const id = pollers.has(viewing) ? viewing : pollers.keys().next().value; if (!id) return;
  const from = Object.entries(work.jobs ?? {}).find(([, v]) => v === id)?.[0];
  if (from) { if (current === from) $('#job').scrollIntoView({ behavior: smooth(), block: 'start' }); else openPanel(from); } else openJob(id);
});
window.addEventListener('popstate', (e) => {
  const panel = e.state?.panel;
  if (panel === 'result') { if (resultId) openJob(resultId, true); else goHome(true); } else if (panel) openPanel(panel, true); else goHome(true);
});
if (!history.state?.panel) history.replaceState({}, ''); // 새로고침이면 있던 칸을 그대로 — 새로고침마다 ‘뒤로’가 한 번씩 헛돌던 것(2026. 12. 24.)
$$('.tab').forEach((t) => t.addEventListener('click', () => openPanel(t.dataset.tab)));
// 화면별 도움말 ‘?’(e호조식) — 그 화면의 매뉴얼을 새 창으로 연다. 스크립트가 막혀도 링크(target=_blank)라 새 탭으로 열린다
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a.help'); if (!a) return;
  e.preventDefault();
  // 조례 만들기에서 ‘초안 검사’를 보고 있으면 매뉴얼도 그 대목부터
  const part = a.dataset.help === 'enact' && !$('#enCheck').hidden ? '#s2' : '';
  window.open(a.getAttribute('href') + part, '_blank', 'noopener,noreferrer,width=1120,height=900');
});
// 브라우저 기록이 엇갈려 ‘뒤로’가 처음 화면에 닿지 않으면 바로 처음 화면을 그린다(로고와 같게)
const homeNow = () => { goHome(); setTimeout(() => { if (current !== null) goHome(true); }, 300); };
$('#back').addEventListener('click', homeNow);
$('#treeHome').addEventListener('click', homeNow); // 왼쪽 메뉴의 ‘알림판’
// 건강검진 화면의 정확도 한 줄 → 설정의 ‘검진 범위와 개선 계획’을 펼쳐 보여 준다
$('#ckScopeLink')?.addEventListener('click', () => {
  openPanel('settings');
  const d = $('#ckScope');
  // 화면을 연 뒤 제목으로 초점·스크롤이 한 번 옮겨 가므로, 그다음 틀에 이 칸으로 내려온다
  // 이 칸은 설정 맨 위에 있으니 화면 맨 위로 올리면 제목과 함께 다 보인다
  if (d) { d.open = true; setTimeout(() => { d.querySelector('summary')?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }, 50); }
});
// 로고(법제비서)는 어디서든 처음 화면으로 — 브라우저 기록이 엇갈려 ‘뒤로’가 처음 화면에 닿지 않으면 바로 처음 화면을 그린다
$('#goHome').addEventListener('click', () => { goHome(); setTimeout(() => { if (current !== null) goHome(true); }, 300); });

/* ── 파일 → base64 ───────────────────────────────── */
function toBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/**
 * 파일을 읽어 작업을 보낼 때 — 읽는 동안 단추를 꺼 두 번 눌려 작업이 둘 생기지 않게(개정은 AI를 두 번 부름),
 * 읽기에 실패하면 단추를 다시 켜고 그 자리에 알린다 (24차 K7)
 */
async function readThenStart(btn, read, start) {
  btn.disabled = true;
  let files;
  try { files = await read(); } catch (e) { setBusy(pollers.size > 0); fieldError(btn, `파일을 읽지 못했습니다 — ${e?.message ?? e}`); return; }
  // 서버 한도(60MB)를 넘으면 올리기 전에 알린다 — 다 올린 뒤 2분 만에 실패하던 것(30차)
  if (files.reduce((n, f) => n + f.data.length, 0) > 60 * 1024 * 1024 - 64 * 1024) { setBusy(pollers.size > 0); fieldError(btn, '올린 파일이 너무 큽니다 (모두 합쳐 60MB 이하)'); return; }
  start(files);
}

/* ── 파일 하나 고르기(.file): 고른 이름 보여 주기, 끌어다 놓기 ── */
for (const box of $$('label.file')) {
  const input = box.querySelector('input[type=file]'), name = box.querySelector('.file-name');
  const empty = name.innerHTML;
  const show = () => { const f = input.files[0]; box.classList.toggle('has', !!f); if (f) name.textContent = f.name; else name.innerHTML = empty; };
  input.addEventListener('change', show);
  ['dragenter', 'dragover'].forEach((ev) => box.addEventListener(ev, (e) => { e.preventDefault(); box.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => box.addEventListener(ev, () => box.classList.remove('over')));
  // 끌어다 놓아 input.files를 바꾸면 브라우저가 change를 보내지 않는다 — 직접 보내야 ‘확인 시작’ 같은 단추도 켜진다(④ 위임사항, 2026. 11. 22.)
  // 고르기 창과 같은 규칙으로 받는다 — 받지 않는 형식이나 여럿을 놓으면 말없이 받거나 버리지 않고 까닭을 적는다(2026. 12. 23.)
  const exts = input.accept.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  const refuse = (t) => { name.textContent = t; name.setAttribute('role', 'alert'); };
  box.addEventListener('drop', (e) => {
    e.preventDefault();
    const files = [...e.dataTransfer.files];
    if (!files.length) return;
    const keep = input.files[0] ? ` — 지금 고른 파일은 ${input.files[0].name}` : '';
    if (files.length > 1) { refuse(`파일은 하나만 놓아 주세요${keep}`); return; }
    if (exts.length && !exts.some((x) => files[0].name.toLowerCase().endsWith(x))) { refuse(`${files[0].name}: ${exts.join('·')} 파일만 받습니다${keep}`); return; }
    input.files = e.dataTransfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

// 놓는 자리를 벗어나 놓으면 브라우저가 그 파일을 열어 적던 글이 사라진다 — 막는다(2026. 12. 23.)
for (const ev of ['dragover', 'drop']) window.addEventListener(ev, (e) => { if ([...(e.dataTransfer?.types ?? [])].includes('Files')) e.preventDefault(); });

/* ── 1. 의견조회 회신: 폴더·파일 모으기 ───────────── */
let reviewFiles = []; // [{ path, file }]
const isHwp = (n) => /\.(hwpx|hwp)$/i.test(n);

function setReviewFiles(list) {
  // 같은 이름을 다시 넣으면 나중 것으로 바꾼다 — 고친 파일을 다시 올렸는데 옛 파일로 검토하던 것(2026. 12. 23.)
  const byPath = new Map();
  for (const x of list) if (isHwp(x.path)) byPath.set(x.path, x);
  const swapped = reviewFiles.filter((x) => byPath.has(x.path) && byPath.get(x.path).file !== x.file).map((x) => x.path.split('/').pop());
  reviewFiles = [...byPath.values()];
  // 한글 파일이 아닌 것은 말없이 빼지 않고 알린다(41차 3-1) — 숨김·시스템 파일은 빼고
  const skipped = list.map((x) => x.path.split('/').pop()).filter((n) => !isHwp(n) && !/^\.|^Thumbs\.db$|^desktop\.ini$/i.test(n));
  const skipNote = skipped.length ? `<p class="hint fl-skip">받지 않은 파일 ${skipped.length}개(${esc(skipped.slice(0, 3).join(', '))}${skipped.length > 3 ? ' 등' : ''}) — 한글 파일(.hwpx·.hwp)만 읽습니다. pdf·워드는 한글에서 .hwpx로 저장해 올리세요.</p>` : '';
  const swapNote = swapped.length ? `<p class="hint fl-skip">이름이 같은 파일은 나중에 넣은 것으로 바꿨습니다(${esc(swapped.slice(0, 3).join(', '))}${swapped.length > 3 ? ' 등' : ''})</p>` : '';
  const box = $('#filelist');
  box.hidden = !reviewFiles.length && !skipped.length;
  const groups = new Map();
  for (const f of reviewFiles) { const d = f.path.includes('/') ? f.path.split('/').slice(0, -1).join('/') : '(선택한 파일)'; groups.set(d, [...(groups.get(d) ?? []), f.path.split('/').pop()]); }
  // 하나씩 빼기·모두 지우기(24차 D47)
  box.innerHTML = `<div class="fl-head"><b>한글 파일 ${reviewFiles.length}개</b><button type="button" class="link fl-clear">모두 지우기</button></div>` + [...groups].map(([d, names]) => `<div><small>${esc(d)}</small><ul>${names.map((n) => {
    const p = d === '(선택한 파일)' ? n : `${d}/${n}`;
    return `<li><span>${esc(n)}</span><button type="button" class="fl-del" data-path="${esc(p)}" aria-label="${esc(n)} 빼기" title="빼기">×</button></li>`;
  }).join('')}</ul></div>`).join('') + swapNote + skipNote;
  setBusy(pollers.size > 0);
}
$('#filelist').addEventListener('click', (e) => {
  if (e.target.closest('.fl-clear')) { setReviewFiles([]); return; }
  const b = e.target.closest('.fl-del');
  if (b) setReviewFiles(reviewFiles.filter((x) => x.path !== b.dataset.path));
});

// 폴더를 끌어다 놓으면 하위 폴더까지 읽는다 (webkitGetAsEntry)
async function readEntry(entry, prefix = '') {
  if (entry.isFile) return [await new Promise((res) => entry.file((f) => res({ path: prefix + f.name, file: f })))];
  if (!entry.isDirectory) return [];
  const reader = entry.createReader();
  const all = [];
  for (;;) {
    const batch = await new Promise((res) => reader.readEntries(res));
    if (!batch.length) break;
    all.push(...batch);
  }
  return (await Promise.all(all.map((e) => readEntry(e, `${prefix}${entry.name}/`)))).flat();
}
const drop = $('#drop');
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
drop.addEventListener('drop', async (e) => {
  e.preventDefault();
  const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  const list = entries.length ? (await Promise.all(entries.map((en) => readEntry(en)))).flat() : [...e.dataTransfer.files].map((f) => ({ path: f.name, file: f }));
  setReviewFiles([...reviewFiles, ...list]);
});
drop.addEventListener('click', (e) => { if (e.target === drop || e.target.closest('.drop-main,.drop-icon')) $('#dir').click(); });
$('#pickDir').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); $('#dir').click(); });
$('#pickFiles').addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); $('#files').click(); });
// 읽은 뒤에는 칸을 비운다 — 목록에서 뺀 파일을 다시 골라도 들어가게(같은 파일이면 브라우저가 change를 내지 않음)
$('#dir').addEventListener('change', (e) => { setReviewFiles([...reviewFiles, ...[...e.target.files].map((f) => ({ path: f.webkitRelativePath || f.name, file: f }))]); e.target.value = ''; });
$('#files').addEventListener('change', (e) => { setReviewFiles([...reviewFiles, ...[...e.target.files].map((f) => ({ path: f.name, file: f }))]); e.target.value = ''; });

$('#runReview').addEventListener('click', () => readThenStart($('#runReview'),
  () => Promise.all(reviewFiles.map(async (x) => ({ path: x.path, data: await toBase64(x.file) }))),
  (files) => startJob('의견조회 회신', { type: 'review', params: { impact: $('#optImpact').checked, opinion: $('#optOpinion').checked, amend: $('#optAmend').checked }, files })));
// ③·④ 예시로 해 보기 — 서버의 examples 파일을 바로 쓴다(심사위원이 폴더를 찾아 올리지 않아도 — 24차 D22)
$('#rvExample').addEventListener('click', () => startJob('의견조회 회신', { type: 'review', example: true, params: { impact: $('#optImpact').checked, opinion: $('#optOpinion').checked, amend: $('#optAmend').checked } }));
$('#dgExample').addEventListener('click', () => startJob('위임사항 통보 검토', { type: 'delegation', example: true, params: {} }));

/* ── 2. 조례 개정: 조례 찾기 ─────────────────────── */
let chosen = null, timer = null, suggestions = [];
const ordQ = $('#ordQ'), ordList = $('#ordList');
// 조례 찾기는 WAI-ARIA 콤보박스 — 아래·위 방향키로 옮기고 Enter로 고르고 Esc로 닫는다 (마우스는 그대로)
let ordActive = -1;
function ordOpen(open) {
  ordList.hidden = !open;
  ordQ.setAttribute('aria-expanded', String(open));
  if (!open) ordMove(-1);
}
function ordMove(i) {
  ordActive = i;
  ordList.querySelectorAll('li[data-i]').forEach((li) => { const on = +li.dataset.i === i; li.classList.toggle('on', on); li.setAttribute('aria-selected', String(on)); });
  const li = i >= 0 ? $(`#ordOpt${i}`) : null;
  if (li) { ordQ.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); } else ordQ.removeAttribute('aria-activedescendant');
}
ordQ.addEventListener('keydown', (e) => {
  const n = ordList.hidden ? 0 : ordList.querySelectorAll('li[data-i]').length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (ordList.hidden && suggestions.length && ordQ.value.trim().length >= 2) { ordOpen(true); }
    const m = ordList.querySelectorAll('li[data-i]').length;
    if (!m) return;
    e.preventDefault();
    ordMove(e.key === 'ArrowDown' ? (ordActive + 1) % m : ordActive <= 0 ? m - 1 : ordActive - 1);
  } else if (e.key === 'Enter') {
    if (n && ordActive >= 0) { e.preventDefault(); chooseOrd(ordActive, true); }
  } else if (e.key === 'Escape') {
    if (!ordList.hidden) { e.preventDefault(); ordOpen(false); }
  } else if (e.key === 'Tab') ordOpen(false); // 열린 목록이 다음 칸을 덮던 것(2026. 12. 25.)
});
// 검색 요청 번호 — 늦게 끝난 옛 검색이 최신 목록을 덮거나, 지운 뒤ㆍ고른 뒤에 목록을 다시 여는 것을 막는다(코덱스ㆍ안티그래비티 검토 2026. 12. 15.)
let ordSeq = 0;
ordQ.addEventListener('input', () => {
  clearTimeout(timer);
  const seq = ++ordSeq;
  const q = ordQ.value.trim();
  if (q.length < 2) { ordOpen(false); return; }
  timer = setTimeout(async () => {
    const got = await fetch(`/api/ordinances?q=${encodeURIComponent(q)}`).then((r) => r.json()).catch((e) => ({ error: `서버에 연결하지 못했습니다 (${e.message})` }));
    if (seq !== ordSeq || ordQ.value.trim() !== q) return;
    // 법제처 키 없음·IP 미등록이면 “없음”이 아니라 그 사유를 보여 준다
    suggestions = Array.isArray(got) ? got : [];
    // 일상어를 법령 용어로 바꿔 함께 찾았으면 목록 위에 한 줄만 알린다(“‘킥보드’ 대신 ‘개인형 이동장치’로도 찾았습니다”, 2026. 12. 17.)
    const note = everydayNote(suggestions);
    ordList.innerHTML = got?.error ? `<li class="err" role="option" aria-disabled="true">조례를 검색하지 못했습니다 — ${esc(got.error)}</li>`
      : suggestions.length
        ? (note ? `<li class="muted" role="option" aria-disabled="true">${esc(note)}</li>` : '')
          + suggestions.map((s, i) => `<li data-i="${i}" id="ordOpt${i}" role="option" aria-selected="false">${esc(s.name)}<span class="org">${esc(orgShort(s.org))}${s.directive ? ` · ${esc(s.kind)}` : ''} · ${s.directive ? '개정' : '시행'} ${esc(upDot(s.effective))}</span></li>`).join('')
        : `<li class="muted" role="option" aria-disabled="true">${esc(status.home.org)} 조례·규칙·훈령에서 찾지 못했습니다</li>`;
    ordActive = -1;
    ordOpen(true);
  }, 300);
});
ordList.addEventListener('click', (e) => {
  const li = e.target.closest('li[data-i]');
  if (li) chooseOrd(+li.dataset.i);
});
/** 찾은 조례 하나 고르기 — 키보드로 골랐으면 바꿀 내용 칸으로 초점을 옮긴다 */
function chooseOrd(i, byKey = false) {
  chosen = suggestions[i];
  if (!chosen) return;
  ordSeq++; // 고른 뒤에 도착하는 검색 응답은 버린다
  ordOpen(false);
  ordQ.value = '';
  $('#ordChosen').hidden = false;
  $('#ordChosen').innerHTML = `${esc(chosen.name)} <button type="button" aria-label="선택 취소">×</button>`;
  $('#ordChosen button').onclick = () => { unchoose(); $('#ordQ').focus(); };
  fieldError($('#ordQ'), '');
  showOrdinance(chosen.mst);
  if (byKey) $('#intent').focus();
}
function unchoose() { chosen = null; $('#ordChosen').hidden = true; $('#ordView').hidden = true; $('#amLook').hidden = true; clearUpstream(); }

/* ── 상위법 확인: 고른 조례가 인용한 법령이 조례 시행일 뒤에 바뀌었는지 ──
   바뀐 것만 펼쳐 보이고(인용한 조문이 바뀐 것 먼저), 나머지는 접어 둔다. ‘이 개정에 맞춰 고치기’로 개정안의 근거가 된다 */
let upData = null, upPick = null, upSeq = 0;
const upDot = (d) => (d ? d.split('-').map((x, i) => (i ? +x : x)).join('. ') + '.' : '');
/** 글 속의 2026-10-07을 2026. 10. 7.로 (표시만) */
const upDots = (s) => String(s ?? '').replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, y, m, d) => `${y}. ${+m}. ${+d}.`);
const upBr = (t) => esc(t).replace(/\n/g, '<br>');
function clearUpstream() {
  upSeq++; upData = null; upPick = null;
  $('#upstream').hidden = true; $('#upstream').innerHTML = '';
  $('#upChosen').hidden = true;
  lookSummary('', 0);
}
/** 접힌 칸 ‘상위법 확인 · 조문 보기’의 머리 — 살펴볼 것 수와 한 줄 */
function lookSummary(sub, n) {
  $('#amLookSub').textContent = sub;
  $('#amLookBadge').hidden = !n;
  $('#amLookBadge').textContent = n ? `살펴볼 것 ${n}개` : '';
}
/** 두 글에서 서로 다른 어절에 <mark> (상위법 ‘바뀐 조문 전·후’ — 보고서 대비표와 같은 표시, 24차 D30) */
function markDiff(a, b) {
  const A = String(a ?? '').split(/(\s+)/), B = String(b ?? '').split(/(\s+)/);
  const wa = A.filter((t) => t.trim()), wb = B.filter((t) => t.trim());
  if (wa.length * wb.length > 1_500_000) return [upBr(a), upBr(b)];
  const n = wa.length, m = wb.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = wa[i] === wb[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const keepA = new Set(), keepB = new Set();
  for (let i = 0, j = 0; i < n && j < m;) { if (wa[i] === wb[j]) { keepA.add(i++); keepB.add(j++); } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  const paint = (toks, keep) => { let w = -1; return toks.map((t) => { if (!t.trim()) return upBr(t); w++; return keep.has(w) ? upBr(t) : `<mark>${upBr(t)}</mark>`; }).join('').replace(/<\/mark>(\s+)<mark>/g, '$1'); };
  return [paint(A, keepA), paint(B, keepB)];
}
async function loadUpstream(mst) {
  const seq = ++upSeq;
  upPick = null; $('#upChosen').hidden = true;
  const box = $('#upstream');
  box.hidden = false;
  box.innerHTML = '<div class="up-head"><b>상위법 확인</b> <span class="muted">인용 법령이 바뀌었는지 법제처에서 보는 중… (처음 10초쯤)</span></div>';
  const d = await fetch(`/api/ordinance/${encodeURIComponent(mst)}/upstream`).then((r) => r.json()).catch((e) => ({ error: e.message }));
  if (seq !== upSeq) return; // 그 사이 다른 조례를 골랐으면 버린다
  if (d.error) { lookSummary('상위법 확인 못 함', 0); box.innerHTML = `<div class="up-head"><b>상위법 확인</b> <span class="muted">확인하지 못했습니다 — ${esc(d.error)}</span></div>`; return; }
  upData = d;
  const flagged = d.laws.filter((l) => ['broken', 'cited', 'changed', 'renamed'].includes(l.status));
  const other = d.laws.filter((l) => !flagged.includes(l));
  const urgent = d.laws.filter((l) => ['broken', 'cited'].includes(l.status)).length;
  lookSummary(d.laws.length ? `인용 법령 ${d.laws.length}개${urgent ? ` · 인용한 조문이 바뀐 법 ${urgent}개` : ''}` : '인용한 법률과 시행령 없음', flagged.length);
  if (!d.laws.length) { box.innerHTML = '<div class="up-head"><b>상위법 확인</b> <span class="muted">이 조례가 인용한 법률과 시행령이 없습니다.</span></div>'; return; }
  box.innerHTML = `<div class="up-head"><b>상위법 확인</b> <span class="muted">이 조례(${esc(upDot(d.ordinance.effective))} 시행)가 인용한 법령 ${d.laws.length}개${d.more ? ` 외 ${d.more}개` : ''} </span> ${flagged.length ? `<span class="chip orange"><i aria-hidden="true">!</i> 살펴볼 것 ${flagged.length}개</span>` : d.laws.some((l) => l.status === 'error' || ['failed', 'notSaved'].includes(l.noTable)) ? '<span class="chip orange"><i aria-hidden="true">!</i> 확인하지 못한 법령이 있음</span>' : '<span class="chip ok"><i aria-hidden="true">✓</i> 조례 시행 뒤 바뀐 것 없음</span>'}</div>`
    + '<details class="more sub up-note"><summary>어떻게 보나</summary><p class="muted">조례 시행일 뒤의 개정을 봅니다. 조례가 그 뒤 다른 조문만 고쳐 시행일이 늦어졌으면 그 전 개정은 빠질 수 있어, 인용한 조가 지금 법에 있는지는 날짜와 상관없이 함께 확인합니다.</p></details>'
    + (flagged.length ? `<ul class="up-list">${flagged.map(upItem).join('')}</ul>` : '')
    + (other.length ? `<details class="up-other"><summary>그 밖의 인용 법령 ${other.length}개</summary><ul>${other.map((l) => `<li>「${esc(l.name)}」 — ${l.status === 'same' ? (l.revision ? `마지막 개정 ${esc(upDot(l.revision.effective))} 시행 (조례보다 앞)` : `신구조문 대비 자료${l.noTable === 'failed' ? '를 받지 못함' : l.noTable === 'notSaved' ? '가 저장본에 없음' : ' 없음'}${l.lawEffective ? ` (현행 ${esc(upDot(l.lawEffective))} 시행, 조례보다 앞)` : ''}`) : l.status === 'notFound' ? '법제처에서 찾지 못함 (폐지·이름 오기일 수 있음 — 조례 건강검진에서 자세히)' : `확인 못 함: ${esc(l.error ?? '')}`}</li>`).join('')}</ul></details>` : '');
}
function upItem(l) {
  const r = l.revision;
  const cited = l.changes.filter((c) => c.cited);
  const meta = [r && l.changes.length ? `${upDot(r.effective)} ${r.future ? '시행 예정' : '시행'}` : '', l.changes.length ? r?.kind : '', l.since > 1 ? `조례 시행 뒤 ${l.since}번 개정 — 아래는 가장 최근 것` : '',
    r?.overlap && l.changes.length ? '시행 예정 개정이 겹쳐 “개정 전”이 지금 시행 중인 판이 아닐 수 있음' : '', l.renamedFrom ? `조례에는 옛 이름 「${l.renamedFrom}」으로 적혀 있음` : ''].filter(Boolean).join(' · ');
  const where = [...new Set(l.places.map((p) => p.article))].join(', ');
  const lines = [];
  if (l.broken?.length) lines.push(`<p class="up-cited">이 조례가 인용한 곳이 지금 법에 없습니다: ${l.broken.map((b) => `<b>${esc(b.where)}</b>(${esc(b.why)})`).join(', ')} <span class="muted">— 인용한 곳: ${esc(where)}. 어디로 옮겨졌는지 법제처 연혁에서 확인하세요</span></p>`);
  if (cited.length) lines.push(`<p class="up-cited">이 조례가 인용한 조가 바뀌었습니다: ${cited.map((c) => `<b>${esc(c.label)}</b>${c.movedTo ? ` (옛 조는 ${esc(c.movedTo)}로 옮겨짐)` : ''}`).join(', ')} <span class="muted">— 인용한 곳: ${esc(where)}</span></p>`);
  else if (l.changes.length) lines.push(`<p class="muted">바뀐 조: ${esc(l.changes.map((c) => c.label).join(', '))}${l.citedLocs?.length ? ` — 이 조례가 인용한 조(${esc(l.citedLocs.join(', '))})는 이 개정에서 그대로입니다` : ' — 이 조례는 조 번호 없이 법 이름만 인용했습니다'}${l.since > 1 ? `. 그 앞의 개정 ${l.since - 1}번은 여기서 견주지 않았으니 법제처 연혁에서 확인하세요` : l.citedLocs?.length ? '. 고칠 일이 없을 가능성이 큽니다' : ''}</p>`);
  if (l.status === 'renamed' && !l.changes.length) lines.push('<p class="muted">법령 이름만 바뀌었습니다 — 인용한 이름을 고치는 일은 조례 건강검진의 정비안으로 한꺼번에 할 수 있습니다</p>');
  if (l.noTable && l.status !== 'renamed' && l.lawEffective && !l.changes.length) lines.push(`<p class="muted">현행 법령(${esc(upDot(l.lawEffective))} 시행)의 신구조문 대비 자료${l.noTable === 'failed' ? '를 받지 못했습니다. 잠시 뒤 다시 확인하세요' : l.noTable === 'notSaved' ? '가 이 PC의 저장본에 없습니다. 법제처 누리집에서 확인하세요' : '가 법제처에 없습니다. 제정이나 전부개정이면 원문에서 인용한 조를 확인하세요'}</p>`);
  const cols = (c) => { const [o, n] = c.old && c.new ? markDiff(c.old, c.new) : [upBr(c.old || '(신설)'), upBr(c.new || '(삭제)')]; return `<div class="up-cols"><div><span class="lab">개정 전</span>${o}</div><div><span class="lab">개정 후</span>${n}</div></div>`; };
  const diff = l.changes.length ? `<details class="up-diff"><summary>바뀐 조문 전·후 보기 (${l.changes.length}개 조) <span class="muted">— 노란 글자가 바뀐 곳</span></summary>${l.changes.map((c) => `<div class="up-art${c.cited ? ' cited' : ''}"><b>${esc(c.label)}${c.title ? `(${esc(c.title)})` : ''}</b>${c.cited ? ' <small>이 조례가 인용한 조</small>' : ''}${cols(c)}</div>`).join('')}</details>` : '';
  const badge = { broken: '인용한 조문이 지금 없음', cited: '인용한 조문이 바뀜', changed: '조례 시행 뒤 개정', renamed: '법령 이름이 바뀜' }[l.status];
  // 고칠 근거(바뀐 조문)가 있을 때만 단추 — 인용한 조가 그대로인 개정은 눈에 덜 띄게
  const btn = l.changes.length ? `<button type="button" class="up-use${l.status === 'changed' ? ' subtle' : ''}" data-law="${esc(l.name)}">이 개정에 맞춰 고치기</button>` : '';
  return `<li class="up-item ${esc(l.status)}"><div class="up-title"><a href="${esc(l.link ?? '#')}" target="_blank" rel="noopener">「${esc(l.name)}」</a> <span class="up-badge">${badge}</span></div>${meta ? `<p class="muted">${esc(meta)}</p>` : ''}${lines.join('')}${diff}${btn}</li>`;
}
$('#upstream').addEventListener('click', (e) => {
  const b = e.target.closest('.up-use');
  if (!b || !upData) return;
  const l = upData.laws.find((x) => x.name === b.dataset.law);
  if (!l) return;
  upPick = l;
  const when = `${upDot(l.revision.effective)} ${l.revision.future ? '시행 예정' : '시행'}`;
  $('#upChosen').hidden = false;
  $('#upChosen').innerHTML = `상위법 개정 반영: 「${esc(l.name)}」 (${esc(when)}) <button type="button" aria-label="상위법 개정 반영 취소">×</button>`;
  $('#upChosen button').onclick = () => { upPick = null; $('#upChosen').hidden = true; };
  const t = $('#intent');
  // 요청란이 비었거나 ‘예시 넣기’·다른 법령의 자동 문장이면 바꾼다. 사람이 적은 요청이면 물어본다
  // (저장된 AI 답은 자동 문장과 짝이라, 예시 요청이 남아 있으면 키 없는 PC에서 멈춘다)
  const auto = `「${l.name}」 개정(${when})에 맞춰 이 조례에서 고쳐야 할 곳을 정비한다.`;
  const cur = t.value.trim();
  const mine = cur && !Object.values(EXAMPLES).some((o) => o.amend.some((x) => x.intent === cur)) && !/개정\([^)]*\)에 맞춰 이 조례에서 고쳐야 할 곳을 정비한다\.$/.test(cur);
  if (!mine || confirm('바꿀 내용을 이 개정에 맞춘 문장으로 바꿀까요?\n\n취소: 적은 글은 그대로 두고, 개정 내용을 근거로 함께 넘깁니다.')) t.value = auto;
  t.scrollIntoView({ behavior: smooth(), block: 'center' });
  t.focus();
});

/* ── 조문 보기: 고른 조례 본문 (조를 누르면 펼침, 찾기, 요청에 넣기) ── */
let ovOpen = false;
async function showOrdinance(mst) {
  // 상위법 확인·조문 보기는 ‘바꿀 내용’ 아래 접힌 칸 하나로(기본 접힘 — 머리에 살펴볼 것 수, 24차 D21)
  $('#amLook').hidden = false; $('#amLook').open = false;
  lookSummary('확인하는 중…', 0);
  loadUpstream(mst); // 상위법 확인은 조문 보기와 함께
  const box = $('#ordView');
  box.hidden = false;
  $('#ovName').textContent = chosen?.name ?? '';
  $('#ovMeta').textContent = '불러오는 중…';
  $('#ovBody').innerHTML = '';
  $('#ovFind').value = '';
  const o = await fetch(`/api/ordinance/${mst}`).then((r) => r.json()).catch(() => null);
  if (chosen?.mst !== mst) return; // 그사이 다른 조례를 골랐으면 버림(오류도 — 앞 조례 것이다)
  if (!o || o.error) { $('#ovMeta').textContent = `불러오지 못했습니다${o?.error ? ` — ${o.error}` : ''}`; return; }
  $('#ovMeta').textContent = `${orgShort(o.org)} · 시행 ${upDot(o.effective)} · ${o.articles.length}개 조`;
  $('#ovLink').href = o.link;
  const unit = (u) => (u.level === 'jo' ? (u.text ? `<p>${esc(u.text)}</p>` : '')
    : `<p class="u-${u.level}"><span class="lead">${esc(u.lead)}</span> ${esc(u.text)}</p>`);
  $('#ovBody').innerHTML = o.articles.map((a) => `
    <details class="art${a.deleted ? ' del' : ''}" data-label="${esc(a.label)}">
      <summary><b>${esc(a.label)}</b>${a.title ? `(${esc(a.title)})` : ''}${a.deleted ? ' <span class="muted">삭제</span>' : ''}
        ${a.deleted ? '' : `<button type="button" class="add" data-label="${esc(a.label)}" data-title="${esc(a.title)}">＋ 요청에 넣기</button>`}</summary>
      <div class="art-body">${a.units.map(unit).join('')}</div>
    </details>`).join('')
    // 별표·별지: 열 때 한글 첨부를 받아 표로 보여 준다
    + o.annexes.map((a) => `
    <details class="art annex" data-annex="${a.i}" data-label="${esc(a.title)}">
      <summary><b>${esc(a.title)}</b> <span class="muted">${esc(a.kind)}</span>
        <button type="button" class="add" data-label="${esc(a.title)}" data-title="">＋ 요청에 넣기</button></summary>
      <div class="art-body"><p class="muted">여는 중…</p></div>
    </details>`).join('')
    + (o.addenda.length ? `
    <details class="art extra" data-label="부칙">
      <summary><b>부칙</b> <span class="muted">${o.addenda.length}건 · 최근 것부터</span></summary>
      <div class="art-body">${o.addenda.slice().reverse().map((t) => `<p class="addendum">${esc(t)}</p>`).join('')}</div>
    </details>` : '');
  ovMst = mst;
  ovOpen = false; $('#ovToggle').textContent = '모두 펼치기';
}

let ovMst = null;
const annexLoads = new Map(); // details → Promise
function renderBlocks(blocks) {
  if (!blocks.length) return '<p class="muted">내용이 없습니다 (서식 파일일 수 있음 — 법제처 원문에서 확인)</p>';
  return blocks.map((b) => (b.type === 'table'
    ? `<div class="annex-scroll"><table class="annex-table">${b.rows.map((r) => `<tr>${r.map((c) => `<td>${c.map(esc).join('<br>')}</td>`).join('')}</tr>`).join('')}</table></div>`
    : `<p>${esc(b.text)}</p>`)).join('');
}
function loadAnnex(d) {
  if (!annexLoads.has(d)) {
    annexLoads.set(d, fetch(`/api/ordinance/${ovMst}/annex/${d.dataset.annex}`).then((r) => r.json())
      .then((j) => { d.querySelector('.art-body').innerHTML = j.error ? `<p class="err">${esc(j.error)}</p>` : renderBlocks(j.blocks); })
      .catch(() => { d.querySelector('.art-body').innerHTML = '<p class="err">불러오지 못했습니다</p>'; annexLoads.delete(d); }));
  }
  return annexLoads.get(d);
}
// details의 toggle은 거품이 오르지 않아 잡기 단계에서 받는다
$('#ovBody').addEventListener('toggle', (e) => { if (e.target.matches?.('details.annex') && e.target.open) loadAnnex(e.target); }, true);
$('#ovBody').addEventListener('click', (e) => {
  const b = e.target.closest('.add');
  if (!b) return;
  e.preventDefault(); // 요약 줄 안의 버튼 — 펼침/접힘은 하지 않음
  const t = $('#intent');
  const tag = `${b.dataset.label}${b.dataset.title ? `(${b.dataset.title})` : ''} `;
  t.value = (t.value.trim() ? t.value.trimEnd() + '\n' : '') + tag;
  t.focus(); t.setSelectionRange(t.value.length, t.value.length);
});
$('#ovToggle').addEventListener('click', () => {
  ovOpen = !ovOpen;
  $$('#ovBody details:not([hidden])').forEach((d) => { d.open = ovOpen; });
  $('#ovToggle').textContent = ovOpen ? '모두 접기' : '모두 펼치기';
});
let findTimer = null;
$('#ovFind').addEventListener('input', (e) => {
  clearTimeout(findTimer);
  findTimer = setTimeout(() => findInOrdinance(e.target.value), 250);
});
async function findInOrdinance(raw) {
  const q = raw.trim().replace(/\s+/g, '');
  // 별표 안도 찾도록 아직 안 받은 별표를 먼저 받는다
  if (q) await Promise.all($$('#ovBody details.annex').map(loadAnnex));
  if ($('#ovFind').value !== raw) return; // 그사이 더 쳤으면 버림
  $$('#ovBody details').forEach((d) => {
    d.querySelectorAll('mark').forEach((m) => m.replaceWith(m.textContent));
    d.normalize(); // 표시를 걷으면 글자가 토막으로 남아 이어 친 말을 못 찾는다(2026. 12. 25.)
    if (!q) { d.hidden = false; d.open = false; return; }
    // 버튼 글자(“요청에 넣기”)는 빼고 조 제목과 본문에서만 찾는다
    const text = (d.querySelector('summary b').textContent + (d.querySelector('summary').textContent.match(/\(.*\)/)?.[0] ?? '') + d.querySelector('.art-body').textContent).replace(/\s+/g, '');
    const hit = text.includes(q) || d.dataset.label === q;
    d.hidden = !hit;
    d.open = hit;
    if (hit) highlight(d.querySelector('.art-body'), raw.trim());
  });
}
/** 본문 글자에 찾은 말 표시 (띄어쓰기 그대로 일치하는 곳만) */
function highlight(root, word) {
  if (!word) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    for (let at = n, i; (i = at.data.indexOf(word)) >= 0;) {
      const mid = at.splitText(i);
      at = mid.splitText(word.length);
      const m = document.createElement('mark'); m.textContent = mid.data; mid.replaceWith(m);
    }
  }
}
document.addEventListener('click', (e) => { if (!e.target.closest('.search')) ordOpen(false); });

$('#runAmend').addEventListener('click', () => {
  if (!chosen) { fieldError(ordQ, '고칠 조례를 먼저 골라 주세요'); ordQ.focus(); return; }
  if (!$('#intent').value.trim() && !$('#billFile').files[0] && !upPick) { fieldError($('#intent'), '무엇을 고칠지 적어 주세요 (또는 ‘자세히’에서 상위법 개정안을 올리세요)'); $('#intent').focus(); return; }
  // 아주 긴 요청은 AI에 그대로 보내지 않는다 — 조문·의안을 통째로 붙여 넣은 경우가 많다(41차 3-2)
  const intentLen = $('#intent').value.trim().length;
  if (intentLen > 2000) { fieldError($('#intent'), `요청이 ${intentLen.toLocaleString()}자로 깁니다 — 바꿀 내용만 2,000자 이내로 적어 주세요. 상위법 개정안을 붙여 넣었다면 ‘자세히’에서 의안원문 한글 파일로 올리세요`); $('#intent').focus(); return; }
  if (!noticeOk('#amNotice')) { const d = $('#amNotice').closest('details'); if (d) d.open = true; $('#amNotice').focus(); return; }
  const bill = $('#billFile').files[0];
  readThenStart($('#runAmend'), async () => (bill ? [{ path: `bill/${bill.name}`, data: await toBase64(bill) }] : []),
    (files) => startJob(`${chosen.name} 개정안`, { type: 'amend', params: { ordinance: chosen.mst, ordinanceName: chosen.name, intent: $('#intent').value, billFile: bill ? `bill/${bill.name}` : null, upstream: upPick?.name ?? null, noticeDate: $('#amNotice').value || null, ...(aiOffNoKey() || exampleInput('runAmend') ? { demo: true } : {}) }, files }));
});

/* ── 5. 조례 건강검진 ─────────────────────────────── */
$('#runCheckup').addEventListener('click', () => startJob('조례 건강검진', { type: 'checkup', params: {} }));
// 처음 화면 카드와 검진 화면에 지난 검진 숫자 — 우리 기관의 가장 최근 것
let lastCheckupId = null, lastCheckupStarted = null, lastCheckupToday = false, runningCheckupId = null;
const isToday = (t) => new Date(t).toDateString() === new Date().toDateString();
async function showLastCheckup(list) {
  const last = list.find((j) => j.type === 'checkup' && j.status === 'done' && status && j.title === `${status.home.org} 조례 건강검진`);
  const stat = $('#checkupStat'), btn = $('#lastCheckup');
  runningCheckupId = list.find((j) => j.type === 'checkup' && j.status === 'running' && status && j.title === `${status.home.org} 조례 건강검진`)?.id ?? null;
  lastCheckupId = last?.id ?? null;
  lastCheckupStarted = last?.started ?? null;
  lastCheckupToday = !!last && isToday(last.started);
  // 오늘 한 검진은 검진 화면에 들어가면 바로 보이므로 단추 이름을 ‘다시 검진’으로
  $('#runCheckup').textContent = lastCheckupToday ? '다시 검진' : '검진 시작';
  btn.hidden = !last; // 오늘 결과가 자동으로 안 보이는 때(다른 작업을 보고 있을 때)에도 열 수 있게 남겨 둔다
  // 기록을 다시 읽을 때마다 부르면 정비안 같은 다른 작업 결과를 덮으므로, 아래 결과 칸이 비어 있을 때만
  if (current === 'checkup') showTodayCheckup();
  // 알림판 ‘우리 기관 건강검진’ 칸 — 검진 날짜·결과 열기·숫자, 없으면 빈 칸 안내
  const empty = $('#hbCkEmpty'), fix = $('#hbCkFix');
  $('#hbCkWhen').textContent = runningCheckupId ? '검진 진행 중' : last ? `${new Date(last.started).toLocaleDateString('ko-KR')} 검진` : '';
  $('#hbCkActs').hidden = !last;
  // 위임조례 자가진단(조례 전체)을 한 적이 있으면 가장 최근 것을 한 줄로
  const self = list.find((j) => j.type === 'enact' && j.status === 'done' && status && j.title === `${status.home.org} 위임조례 자가진단(조례 전체)`);
  $('#hbSelf').hidden = !self;
  if (self) $('#hbSelf').innerHTML = `<b>위임조례 자가진단</b><span>${esc(when(self.started))} 조례 전체 점검</span><button type="button" class="link" data-id="${esc(self.id)}">결과 열기</button>`;
  const none = () => { stat.hidden = true; fix.hidden = true; empty.hidden = false; };
  if (!last) return none();
  const j = await fetch(`/api/jobs/${last.id}`).then((r) => r.json()).catch(() => null);
  const c = j?.result?.checkup;
  if (!c) return none();
  const num = (v) => Number(v ?? 0).toLocaleString();
  // 큰 숫자는 결과 화면 맨 위 두 칸과 같게(모든 종류 건수), 인용 오류 ‘곳’은 아래 작은 글로 — 두 화면 숫자가 달라 헷갈리던 것(2026. 12. 3.)
  // 총괄이 해제한 것은 여기서도 뺀다 — 결과 화면·보고서와 같은 수
  const op = await fetch(`/api/opinions/summary?job=${encodeURIComponent(last.id)}`).then((r) => r.json()).catch(() => null);
  const bk = c.buckets?.[1] && op?.buckets?.[1] ? op.buckets : c.buckets;
  const tile = (cls, label, b, places) => `<div class="${cls}"><span>${label}</span><b>${num(b.n)}</b><small>건</small><em>조례 ${num(b.ords)}개 · 인용 오류 ${num(places)}곳</em></div>`;
  const top = bk?.[1] && bk?.[2]
    ? tile('r', '고쳐야 할 것', bk[1], Math.max(0, (c.high ?? 0) - (op?.minus?.high ?? 0))) + tile('a', '확인이 필요한 것', bk[2], Math.max(0, (c.medium ?? 0) - (op?.minus?.medium ?? 0)))
    : `<div class="r"><span>고쳐야 할 곳</span><b>${num(Math.max(0, (c.high ?? 0) - (op?.minus?.high ?? 0)))}</b><small>곳</small></div><div class="a"><span>확인할 곳</span><b>${num(Math.max(0, (c.medium ?? 0) - (op?.minus?.medium ?? 0)))}</b><small>곳</small></div>`;
  stat.innerHTML = `${top}<div><span>위임 공백</span><b>${num(gapSeen(c))}</b><small>건</small></div><div><span>살펴본 자치법규</span><b>${num(c.ordinances)}</b><small>건</small>${kindsText(c.kinds) ? `<em>${esc(kindsText(c.kinds))}</em>` : ''}</div>`;
  stat.hidden = false; empty.hidden = true;
  fix.hidden = !c.fixable;
  if (c.fixable) fix.innerHTML = `<b>정비안</b><span>문구만 고치면 되는 곳 최대 ${num(c.fixable)}곳은 결과 화면에서 한글 개정안으로 만듭니다</span>`;
}
$('#hbCkOpen').addEventListener('click', () => { if (lastCheckupId) openJob(lastCheckupId); });
$('#hbCkNew').addEventListener('click', () => { openPanel('checkup'); $('[data-panel=checkup] button.primary')?.focus(); });
$('#hbSelf').addEventListener('click', (e) => { const b = e.target.closest('button[data-id]'); if (b) openJob(b.dataset.id); });
$('#lastCheckup').addEventListener('click', () => { if (lastCheckupId) openJob(lastCheckupId); });
/* ── 바뀐 것 알림 ─ 최근 7일 누적: 가장 최근 검진(새벽 예약 검진 포함)을 7일 전 무렵 검진과 견준 것 (/api/changes, 서버가 저장된 기록만 견줌)
   검진 규칙이 바뀌어 달라진 곳은 따로 묶어 접어 두고 숫자만 보인다 — 법령이 바뀐 것으로 잘못 읽지 않게. 새로 생긴 곳은 어느 묶음에든 빠짐없이 든다 */
let changes = null;
/** 2026-11-28 → 11. 28. (표의 날짜 칸) */
const chgMd = (d) => (d ? `${+d.slice(5, 7)}. ${+d.slice(8, 10)}.` : '');
/** 한 줄 요약 — 새로 생김 N · 해결 M (규칙 개선 K) */
const chgLine = (c) => { const n = c.counts; return `새로 생김 <span class="r">${n.fresh}</span> · 해결 <span class="g">${n.solved}</span>${n.rulesNew || n.rulesGone ? ` <span class="chg-rule" title="검진 규칙을 고쳐서 달라진 곳입니다 — 법령·조례가 바뀐 것이 아닙니다">(규칙 개선 ${n.rulesNew}${n.rulesGone ? ` · 빠짐 ${n.rulesGone}` : ''})</span>` : ''}`; };
/** 무엇과 견줬는지·모자란 것 — 기록이 7일치가 안 되면 있는 만큼(○일치) */
const chgNote = (c) => [`${upDot(c.baseDay)} 검진과 견줌`, c.short && `기록 ${c.span}일치`, c.counts.unknown && `원인 미상 ${c.counts.unknown}곳 포함`, c.counts.flicker && `생겼다가 없어진 곳 ${c.counts.flicker}`, c.caution.includes('lookup') && '법제처에서 조회하지 못한 법령이 있어 일부는 실제로 바뀐 것이 아닐 수 있음'].filter(Boolean).join(' · ');
const GAP_KIND = { must: '의무', ask: '확인할 것', other: '확인할 것', rest: '참고' };
/** ‘조례 만들기 도우미’ 단추 — 누르면 상위법과 조를 넣고 그때 계산한다(새벽 작업에 넣지 않음). 받는 곳은 openKit */
const kitBtn = (law, at) => ` <button type="button" class="link dk-go" data-kit-law="${esc(String(law ?? '').replace(/^「|」$/g, ''))}" data-kit-at="${esc(String(at ?? '').match(/제\d+조(?:의\d+)?/)?.[0] ?? '')}">조례 만들기 도우미</button>`;
/** 펼친 목록 — 날짜(처음 나타난 날·없어진 날)와 함께 한 줄씩. 규칙 개선·생겼다가 없어진 것은 접은 묶음으로 */
function chgDetail(c, fresh) {
  const row = (tag, tone, day, a, b, c2, id, tail = '') => `<tr${id ? ` data-id="${esc(id)}"` : ' class="gone"'}><td class="c"><span class="chg-tag ${tone}">${tag}</span></td><td class="c">${esc(chgMd(day))}</td><td title="${esc(a)}">${id ? `<button type="button" class="chg-open" data-chg="#new=${esc(id)}">${esc(a)}</button>` : esc(a)}</td><td class="c">${esc(b)}</td><td title="${esc(c2)}">${esc(c2)}${tail}</td></tr>`;
  const unk = (x) => (x.cause === 'unknown' ? ' · 원인 미상' : '');
  const gapT = (g) => g.title || '조례로 정하라고 맡긴 사항';
  const rowsOf = (items, gapsNew, resolved, gapsClosed, tagNew, tagGone) => [
    ...items.map((x) => row(tagNew, x.level === 'high' ? 'r' : 'a', x.first, x.ordinance, x.article, `「${x.law}」 ${x.reason}${unk(x)}`, x.id)),
    ...gapsNew.map((g) => row('새 위임 공백', 'b', g.first, `「${g.law}」 ${g.label}`, GAP_KIND[g.kind] ?? '', gapT(g) + unk(g), null, kitBtn(g.law, g.label))),
    ...resolved.map((x) => row(tagGone, 'g', x.gone, x.ordinance, x.article, `「${x.law}」 ${x.title} — 지금은 나오지 않음${unk(x)}`)),
    ...gapsClosed.map((g) => row('공백 없어짐', 'g', g.gone, `「${g.law}」 ${g.label}`, GAP_KIND[g.kind] ?? '', gapT(g) + unk(g))),
  ];
  const table = (rows) => `<table class="hb-grid"><thead><tr><th scope="col" class="w-tag">구분</th><th scope="col" class="w-day">날짜</th><th scope="col" class="w-ord">자치법규 · 법령</th><th scope="col" class="w-art">조</th><th scope="col">무엇이</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
  const items = c.groups.flatMap((g) => g.items).sort((a, b) => b.first.localeCompare(a.first));
  const main = rowsOf(items, c.gapsNew, c.resolved, c.gapsClosed, '새로', '해결');
  const R = c.rules, rule = rowsOf(R.fresh, R.gapsNew, R.resolved, R.gapsClosed, '새로 찾음', '빠짐');
  return (main.length ? table(main) : '<p class="chg-none">법령이나 조례가 바뀌어 달라진 곳은 없습니다.</p>')
    + (rule.length ? `<details class="chg-fold"><summary>검진 규칙 개선으로 달라진 곳<b>새로 찾음 ${c.counts.rulesNew} · 빠짐 ${c.counts.rulesGone}</b><small>법령이나 조례가 바뀐 것이 아닙니다</small></summary>${table(rule)}</details>` : '')
    + (c.flicker.length ? `<details class="chg-fold"><summary>${c.span}일 사이 생겼다가 없어진 곳<b>${c.flicker.length}</b><small>지금은 나오지 않습니다</small></summary>${table(c.flicker.map((x) => row('없어짐', '', x.gone, x.ordinance ?? `「${x.law}」 ${x.label}`, x.article ?? '', x.ordinance ? `「${x.law}」 ${x.title} — ${chgMd(x.first)} 생김` : `위임 공백 — ${chgMd(x.first)} 생김`)))}</details>` : '')
    + `<p class="chg-foot"><span>날짜는 처음 나타난 날과 없어진 날입니다. ‘해결’은 조례를 고쳤거나 폐지해 지금 나오지 않는 곳입니다.</span>${fresh ? '<button type="button" class="link" data-chg="#new">검진 결과에서 새로 생긴 것만 보기</button>' : ''}</p>`;
}
async function loadChanges() {
  const seq = loadChanges.seq = (loadChanges.seq ?? 0) + 1; // 늦게 온 앞 응답은 버린다(기관을 바꾼 때)
  const c = await fetch('/api/changes').then((r) => r.json()).catch(() => null);
  if (seq !== loadChanges.seq) return;
  changes = c?.has ? c : null;
  const box = $('#hbChg'), line = $('#ckChg'), ckFull = $('#ckChgFull');
  // 새로 생긴 곳 — 규칙 개선으로 새로 찾은 곳도 손볼 곳이므로 함께 센다(놓치지 않게)
  const fresh = changes ? changes.counts.fresh + changes.counts.rulesNew : 0;
  // 왼쪽 메뉴 ‘조례 건강검진’ 옆 숫자 — 새로 생긴 곳이 있을 때만. 화면 낭독기에는 뜻을 풀어서
  const tree = $('.tree .tab[data-tab="checkup"]');
  if (tree) tree.innerHTML = `조례 건강검진${fresh ? `<span class="tree-n" aria-hidden="true">${fresh}</span><span class="sr"> — 최근 ${changes.span}일 새로 생긴 곳 ${fresh}곳</span>` : ''}`;
  const detail = changes?.counts.total ? chgDetail(changes, fresh) : '';
  // 건강검진 화면의 한 줄 — 견줄 지난 검진이 없으면 그렇다고만. ‘목록’을 누르면 아래에 펼친다
  line.hidden = !c || (!c.has && c.why !== 'first');
  ckFull.hidden = true; ckFull.innerHTML = detail;
  if (c && !c.has && c.why === 'first') line.innerHTML = `<b>바뀐 것</b><span>비교할 지난 검진이 없습니다 — 다음 검진부터 새로 생긴 곳과 해결된 곳을 알려 드립니다.</span>`;
  // 저장본 검진은 기록하지 않아 견줄 것이 생기지 않는다 — 까닭을 밝힌다
  if (c && !c.has && c.why === 'first' && status && !status.lawOc) line.innerHTML = `<b>바뀐 것</b><span>저장본으로 한 검진은 지난 검진과 견주지 않습니다. 법제처 인증키를 넣으면 새로 생긴 곳과 해결된 곳을 알려 드립니다.</span>`;
  if (changes) line.innerHTML = `<b>최근 ${changes.span}일</b><span>${changes.counts.total ? chgLine(changes) : '달라진 곳이 없습니다'} <small>${esc(chgNote(changes))}</small></span>${detail ? '<button type="button" class="link" id="ckChgMore" aria-expanded="false" aria-controls="ckChgFull">목록</button>' : ''}${fresh ? '<button type="button" class="link" data-chg="#new">새로 생긴 것만 보기</button>' : changes.source.kind === 'batch' ? '<button type="button" class="link" data-chg="">검진 결과 보기</button>' : ''}`;
  // 알림판 ‘법이 바뀌었습니다’ 칸 아래쪽 ‘지난 검진과 비교’ — 달라진 곳이 있을 때만. 칸 전체는 법령 개정 감시와 함께 정한다(showWatchBox)
  const week = $('#hbWeek');
  week.hidden = !changes?.counts.total;
  if (!week.hidden) {
    $('#hbChgWhen').textContent = `법제처 자료 ${upDot(changes.dataMain)} 기준`;
    $('#hbChgSum').innerHTML = `<b>최근 ${changes.span}일</b>${chgLine(changes)}<small>${esc(upDot(changes.day))} ${changes.dawn ? '새벽 검진' : '검진'} · ${esc(chgNote(changes))}</small>`;
    $('#hbChgFull').innerHTML = detail;
  }
  showWatchBox();
  watchHead();
}

/* ── 법이 바뀌었습니다(법령 개정 감시) ─ 새벽 검진 뒤 계산해 둔 것(/api/law-watch, src/law-watch.js)
   최근 30일에 시행된 법령 가운데 우리 자치법규가 인용한 것을 영향 큰 순으로. 서버 AI는 쓰지 않는다.
   정비안·개정안은 미리 만들지 않는다 — 담당자가 단추를 누를 때만(2026. 12. 11. 사용자 결정) */
let watch = null, watchTry = 0, watchAll = false, watchTimer = null;
const WATCH_TAG = { 1: ['r', '고쳐야 함'], 2: ['a', '확인'], 3: ['', '대조'] };
/** 구분 꼬리표 — 시행 전인 개정은 파란 ‘시행 예정’(2026. 12. 16.) */
const watchTag = (L) => (L.future ? ['b', '시행 예정'] : WATCH_TAG[L.level] ?? WATCH_TAG[3]);
/** 칸 전체 — 감시 결과나 지난 검진 비교 가운데 하나라도 있으면 */
function showWatchBox() { $('#hbChg').hidden = !watch?.laws?.length && $('#hbWeek').hidden; }
/** 칸 접기·펼치기 — 기본은 접힘. 펼친 상태는 이 브라우저에 기억한다 */
const CHG_OPEN_KEY = 'hbChgOpen';
function setChgOpen(open, save = true) {
  $('#hbChgBody').hidden = !open;
  $('#hbChg').classList.toggle('open', open);
  $('#hbChgToggle').setAttribute('aria-expanded', String(open));
  $('#hbChgToggle').textContent = open ? '접기' : '펼치기';
  if (save) try { localStorage.setItem(CHG_OPEN_KEY, open ? '1' : '0'); } catch { /* 저장 못 하는 브라우저는 이번 화면에서만 */ }
}
setChgOpen((() => { try { return localStorage.getItem(CHG_OPEN_KEY) === '1'; } catch { return false; } })(), false);
$('#hbChgCap').addEventListener('click', (e) => { if (!e.target.closest('a')) setChgOpen($('#hbChgBody').hidden); });
/** 접힌 머리 한 줄 — 고칠 곳 있는 법령·확인·시행 예정 수. 감시 결과가 없으면 지난 검진 비교 숫자 */
function watchHead() {
  const h = $('#hbWatchHead');
  if (watch?.laws?.length) {
    const ask = watch.laws.filter((L) => !L.future && L.level === 2).length;
    h.innerHTML = `고칠 곳 있는 법령 <b class="r">${watch.toFix}</b>개 · 확인 <b class="a">${ask}</b> · 시행 예정 <b class="b">${watch.upcoming}</b>`;
  } else h.innerHTML = changes?.counts.total ? `지난 검진과 비교 ${chgLine(changes)}` : '';
}
async function loadWatch() {
  const seq = loadWatch.seq = (loadWatch.seq ?? 0) + 1;
  const w = await fetch('/api/law-watch').then((r) => r.json()).catch(() => null);
  if (seq !== loadWatch.seq) return;
  // 오늘 것이 아직 없으면 서버가 뒤에서 고른다(1분 안팎) — 20초마다 몇 번만 다시 묻는다
  if (w?.pending && !watchTimer && watchTry++ < 6) watchTimer = setTimeout(() => { watchTimer = null; loadWatch(); }, 20000);
  watch = w?.laws ? w : null;
  $('#hbWatchWhen').textContent = watch ? `${upDot(watch.checkupDay)} 새벽 검진 · 최근 ${watch.days}일` : w?.pending ? '바뀐 법령을 고르는 중입니다' : '';
  renderWatch();
}
const shortOrd = (n) => (status?.home?.org && n.startsWith(status.home.org + ' ') ? n.slice(status.home.org.length + 1) : n);
const watchCut = (s, n = 140) => { const t = String(s ?? ''); return t.length > n ? t.slice(0, n) + '…' : t; };
/** 법령 하나 = 표 한 줄(‘바뀐 것’ 표와 같은 모양). 줄을 누르면 바로 아래에 바뀐 조문과 우리 조문 맞대 보기가 펼쳐진다 */
/** 알림판에서 초안을 쓰려고 연 조례 — 이 브라우저에만. 법령 시행일이 달라지면 새로 센다 */
const WATCHED_KEY = 'reg-watch-opened';
const watchedList = () => { try { const v = JSON.parse(localStorage.getItem(WATCHED_KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const watchedId = (L, ord) => [status?.home?.org ?? '', L.name, L.eff, ord].join('|');
function markWatched(L, ord) { try { localStorage.setItem(WATCHED_KEY, JSON.stringify([...new Set([...watchedList(), watchedId(L, ord)])].slice(-500))); } catch { /* 저장 못 하는 브라우저 */ } }
/** 이 법령 때문에 고칠 조례를 하나씩 — 고칠 것 먼저, 조례마다 항목 하나. next: 아직 열지 않은 첫 조례(다 열었으면 처음) */
function watchTodo(L) {
  const by = new Map(), seen = new Set(watchedList());
  for (const box of ['고쳐야 할 것', '확인이 필요한 것']) L.items.forEach((x, k) => { if (x.box === box && !by.has(x.ord)) by.set(x.ord, k); });
  const list = [...by].map(([ord, k]) => ({ ord, k, done: seen.has(watchedId(L, ord)) }));
  return { list, done: list.filter((x) => x.done).length, next: list.find((x) => !x.done) ?? list[0] ?? null };
}
function watchRow(L, i) {
  const [tone, tag] = watchTag(L);
  const ordTxt = (o) => `${shortOrd(o.name)}${o.at.length ? ` ${o.at.slice(0, 3).join(', ')}` : ''}`;
  const ords = L.ords.length ? `${esc(ordTxt(L.ords[0]))}${L.ords.length > 1 ? ` <span class="wl-n">외 ${L.ords.length - 1}</span>` : ''}` : '';
  const todo = watchTodo(L);
  const act = L.renamedOnly
    ? `<button type="button" class="wl-btn" data-watch-fix title="AI 없이 한글 개정안을 만듭니다" data-law="${esc(L.name)}">정비안</button>`
    : todo.next ? `<button type="button" class="wl-btn" data-watch-amend="${i}" data-item="${todo.next.k}" title="조례 고치기에 지시를 채워 엽니다: ${esc(shortOrd(todo.next.ord))}${todo.list.length > 1 ? ` (조례 ${todo.list.length}건 중 ${todo.done}건 열어 봄)` : ''}">초안 쓰기${todo.list.length > 1 ? ` ${todo.list.indexOf(todo.next) + 1}/${todo.list.length}` : ''}</button>` : '';
  const cmpRows = [
    ...L.items.map((x, k) => `<tr><th scope="row">${esc(shortOrd(x.ord))}${x.at ? ` ${esc(x.at)}` : ''}</th><td><span class="chg-tag ${x.box === '고쳐야 할 것' ? 'r' : x.box === '확인이 필요한 것' ? 'a' : ''}">${esc(x.box === '고쳐야 할 것' ? '고칠 것' : x.box === '확인이 필요한 것' ? '확인할 것' : '참고')}</span> ${esc(x.prob)} ${esc(x.todo)}${x.box !== '참고' && !L.renamedOnly ? ` <button type="button" class="link" data-watch-amend="${i}" data-item="${k}">이 조례 초안 쓰기</button>` : ''}${String(x.prob ?? '').startsWith('새 법이 조례에 맡겼습니다') ? kitBtn(x.ord, x.at) : ''}</td></tr>`),
    ...L.changed.map((a) => `<tr><th scope="row">법 ${esc(a.label)}</th><td><b>${esc(a.kind)}</b> ${esc(a.title)}${a.after ? `<div class="wl-diff"><span>전</span>${esc(watchCut(a.before) || '(없음)')}</div><div class="wl-diff"><span>후</span>${esc(watchCut(a.after))}</div>` : ''}</td></tr>`),
    ...L.hits.map((h) => `<tr><th scope="row">${esc(shortOrd(h.ord))} ${esc(h.at)}</th><td>바뀐 법 ${esc(h.law)}를 인용합니다. 개정 내용과 조례 문장이 맞는지 대조하세요(우리 판단).</td></tr>`),
  ];
  const notes = [L.changedMore, L.changedNote, L.ordsMore].filter(Boolean).map((t) => `<p class="wl-note">${esc(t)}</p>`).join('');
  // 펼친 칸 — 줄에서 줄인 것(무엇이 바뀌었나 전문, 우리 조문 전부, 개정 구분)도 빠짐없이
  const detail = `<p class="wl-what"><b>${esc(upDot(L.eff))} 시행${L.future ? ' 예정' : ''}${L.kind ? ` · ${esc(L.kind)}` : ''}</b>${esc(L.what)}</p>`
    + (L.ords.length ? `<p class="wl-ords"><b>우리 조문</b>${L.ords.map((o) => esc(ordTxt(o))).join(' / ')}</p>` : '')
    + `<h4 class="wl-cmp-t">바뀐 조문과 우리 조문 맞대 보기</h4>`
    + (cmpRows.length ? `<table class="wl-cmp">${cmpRows.join('')}</table>` : '<p class="wl-note">맞대 볼 조문이 없습니다.</p>') + notes;
  return `<tbody class="wl-law"><tr class="wl-row" data-row="${i}" tabindex="0" aria-expanded="false" aria-controls="wlOpen${i}">`
    + `<td class="c"><span class="chg-tag ${tone}">${tag}</span></td><td class="c">${esc(chgMd(L.eff))}</td>`
    + `<td title="「${esc(L.name)}」"><a href="${esc(L.link)}" target="_blank" rel="noopener">「${esc(L.name)}」</a></td>`
    + `<td title="${esc(L.what)}">${esc(L.what)}</td>`
    + `<td title="${esc(L.ords.map(ordTxt).join(' / '))}">${ords}</td>`
    + `<td class="c">${act}</td></tr>`
    + `<tr class="wl-open" id="wlOpen${i}" hidden><td colspan="6">${detail}</td></tr></tbody>`;
}
/** 고칠 곳 없는 인용 법령(watch.rest) — 접어 두고, 펼치면 여러 열 격자 표로. 검진에 걸린 것은 앞에 빨강으로 */
function watchRest(rest) {
  const hit = rest.filter((x) => x.items).length, undone = rest.some((x) => x.undone);
  const list = [...rest].sort((a, b) => (b.items ? 1 : 0) - (a.items ? 1 : 0));
  return `<details class="chg-fold"><summary>${hit || undone ? '그 밖의 인용 법령' : '고칠 곳 없는 인용 법령'}<b>${rest.length}개</b>${hit ? `<small>검진에 걸린 법령 <span class="r">${hit}개</span> 포함</small>` : ''}</summary>`
    + `<ul class="wl-rest">${list.map((x) => `<li><span class="wl-rn" title="「${esc(x.name)}」">「${esc(x.name)}」</span><span class="wl-rd">${esc(chgMd(x.eff))}${x.future ? ' 예정' : ''}</span>${x.items ? `<span class="chg-tag r">검진 ${x.items}건</span>` : x.undone ? '<span class="wl-rd">대조 못 함</span>' : ''}</li>`).join('')}</ul></details>`;
}
function renderWatch() {
  const has = !!watch?.laws?.length;
  $('#hbWatchSum').hidden = !has && !watch?.note;
  $('#hbWatchList').hidden = !has;
  $('#hbWatchRest').hidden = !has || !watch.rest.length;
  if (watch) {
    $('#hbWatchSum').innerHTML = watch.note ? esc(watch.note)
      : `최근 ${watch.days}일에 시행된 법령 ${watch.inForce}개 가운데 우리 자치법규가 인용한 것이 ${watch.cited}개입니다. 그중 <span class="r">고칠 곳이 있는 법령은 ${watch.toFix}개</span>입니다.${watch.upcoming ? ` 시행 예정인 개정도 ${watch.upcoming}개 있습니다.` : ''}${watch.stale ? `<small>${esc(watch.stale)}</small>` : ''}${watch.listNote ? `<small>${esc(watch.listNote)}</small>` : ''}`;
    // 보지 못한 것 — 영향이 없다는 뜻이 아니다
    if (watch.unchecked) $('#hbWatchSum').innerHTML += `<small>확인하지 못한 것이 있습니다(영향이 없다는 뜻이 아님): ${watch.unchecked.map((u) => `<span title="${esc(u.names.join(', '))}">${esc(u.what)}${u.count ? ` ${u.count}개` : ''}</span>`).join(', ')}</small>`;
  }
  if (has) {
    const shown = watchAll ? watch.laws : watch.laws.slice(0, 5);
    $('#hbWatchList').innerHTML = `<table class="hb-grid wl-grid"><thead><tr><th scope="col" class="w-tag">구분</th><th scope="col" class="w-day">시행일</th><th scope="col" class="w-law">법령</th><th scope="col">무엇이 바뀌었나</th><th scope="col" class="w-ords">우리 조문</th><th scope="col" class="w-act">동작</th></tr></thead>`
      + shown.map((L) => watchRow(L, watch.laws.indexOf(L))).join('') + '</table>';
    if (watch.rest.length) $('#hbWatchRest').innerHTML = watchRest(watch.rest);
    const more = watch.laws.length - 5;
    $('#hbWatchMore').hidden = more <= 0;
    $('#hbWatchMore').innerHTML = `<button type="button" class="link" id="watchAll">${watchAll ? '접기' : `법령 ${more}개 더 보기`}</button>`;
  } else $('#hbWatchMore').hidden = true;
  showWatchBox();
  watchHead();
}
$('#hbWatchMore').addEventListener('click', (e) => { if (e.target.closest('#watchAll')) { watchAll = !watchAll; renderWatch(); } });
/** 줄 펼치기·접기 */
function watchToggle(tr) {
  const open = $('#wlOpen' + tr.dataset.row);
  open.hidden = !open.hidden;
  tr.setAttribute('aria-expanded', String(!open.hidden));
}
$('#hbWatchList').addEventListener('keydown', (e) => {
  const tr = e.target.closest?.('.wl-row');
  if (tr && e.target === tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); watchToggle(tr); }
});
$('#hbWatchList').addEventListener('click', async (e) => {
  if (e.target.closest('[data-watch-fix]')) {
    // 새벽 검진 결과로 정비안을 만든다 — 바뀐 법령 이름·약칭 등 문구만 고치면 되는 곳 전부(AI 없음)
    openPanel('checkup');
    const { law } = e.target.closest('[data-watch-fix]').dataset;
    if (!law) startJob('조례 정비안', { type: 'fix', params: { from: 'batch' } });
    else startJob('조례 정비안', { type: 'fix', params: { from: 'batch', law } }); // 누른 법령이 든 조례를 보고서 맨 위에 모은다
    return;
  }
  const b = e.target.closest('[data-watch-amend]');
  if (!b) {
    const tr = e.target.closest('.wl-row');
    if (tr && !e.target.closest('a, button')) watchToggle(tr);
    return;
  }
  const L = watch.laws[+b.dataset.watchAmend];
  const item = b.dataset.item != null ? L.items[+b.dataset.item] : (L.items.find((x) => x.box === '고쳐야 할 것') ?? L.items.find((x) => x.box === '확인이 필요한 것'));
  if (item) watchAmend(L, item);
});
/* ── 예고 중인 상위법 ─ 국회 본회의를 통과했지만 아직 공포되지 않은 법률(/api/law-watch-pre, src/prewatch.js)
   새벽에 계산해 둔 것만 읽는다. 공포되면 빠지고 ‘법이 바뀌었습니다’가 받는다. 정비안 단추는 두지 않는다(2026. 12. 17. 시안) */
let pre = null, preTry = 0, preTimer = null;
const PRE_ST = { fix: ['r', (x) => `고칠 곳 후보 ${x.cand}`], check: ['a', (x) => (x.match === 'similar' && x.doc ? '확인 필요(법령 이름)' : '원문 확인 필요')], none: ['n', () => '고칠 곳 없음'] };
const PRE_LV = { 높음: 'r', 확인: 'a', 참고: '' };
async function loadPre() {
  const seq = loadPre.seq = (loadPre.seq ?? 0) + 1;
  const w = await fetch('/api/law-watch-pre').then((r) => r.json()).catch(() => null);
  if (seq !== loadPre.seq) return;
  // 오늘 것을 서버가 뒤에서 고르는 중이면 20초마다 몇 번만 다시 묻는다(그동안은 지난 것을 보인다)
  if (w?.pending && !preTimer && preTry++ < 6) preTimer = setTimeout(() => { preTimer = null; loadPre(); }, 20000);
  pre = w?.items ? w : null;
  renderPre();
}
/** 법률 하나 = 표 한 줄. 누르면 바로 아래에 ‘자세히’(바뀌는 조 | 우리 조문 | 판단) */
function preRow(x, i) {
  const [tone, label] = PRE_ST[x.status] ?? PRE_ST.check;
  const cmp = x.rows?.length
    ? `<table class="wl-cmp pre-cmp"><thead><tr><th scope="col">바뀌는 조</th><th scope="col">우리 조문</th><th scope="col">판단</th></tr></thead><tbody>`
      + x.rows.map((r) => `<tr><td>${esc(r.law)}</td><td><a href="${esc(r.link)}" target="_blank" rel="noopener">${esc(shortOrd(r.ord))}</a> ${esc(r.at)}${r.cited ? ` <span class="wl-n">(법 ${esc(r.cited)} 인용)</span>` : ''}</td><td><span class="chg-tag ${PRE_LV[r.level] ?? ''}">${esc(r.level)}</span> ${esc(r.why)}</td></tr>`).join('') + '</tbody></table>'
    : x.status === 'check' ? '' : '<p class="wl-note">이 안이 고치는 조를 인용한 우리 조문이 없습니다.</p>';
  const more = x.ords > x.ordNames.length ? ` 외 ${x.ords - x.ordNames.length}건` : '';
  const detail = `<p class="wl-what"><b>의안</b>${esc(x.billName)}</p>`
    + (x.ordNames.length ? `<p class="wl-ords"><b>인용한 우리 조례</b>${x.ordNames.map((n) => esc(shortOrd(n))).join(' / ')}${more}</p>` : '')
    + cmp + (x.note ? `<p class="wl-note">${esc(x.note)}</p>` : '')
    + `<p class="pre-src">근거: 국회 의안 원문 대비표${x.doc ? `(${esc(x.doc.title)})` : ''} · <a href="${esc(x.link)}" target="_blank" rel="noopener">의안 원문 보기</a></p>`;
  return `<tbody class="wl-law"><tr class="wl-row" data-pre="${i}" tabindex="0" aria-expanded="false" aria-controls="preOpen${i}">`
    + `<td class="c"><span class="chg-tag b">국회 통과</span></td>`
    + `<td class="pre-law">「${esc(x.name)}」<span class="pre-k">${esc(x.kind)}</span><small>${esc(x.stage)}</small></td>`
    + `<td class="c">우리 조례 ${x.ords}건</td>`
    + `<td class="c"><span class="pre-st ${tone}">${esc(label(x))}</span></td></tr>`
    + `<tr class="wl-open" id="preOpen${i}" hidden><td colspan="4">${detail}</td></tr></tbody>`;
}
function renderPre() {
  const box = $('#hbPre');
  box.hidden = !pre;
  if (!pre) return;
  $('#hbPreHead').innerHTML = `<b>${pre.items.length}</b>건 · 우리 조례 <b>${pre.counts?.ords ?? 0}</b>건`;
  $('#hbPreWhen').textContent = `${upDot(pre.day)} 새벽 확인`;
  const gone = (pre.gone ?? []).map((g) => `<tbody><tr class="gone"><td class="c"><span class="chg-tag">폐기됨</span></td><td class="pre-law">「${esc(g.name)}」<small>${esc(chgMd(g.date))} ${esc(g.result)}</small></td><td class="c"></td><td class="c"></td></tr></tbody>`).join('');
  $('#hbPreList').innerHTML = pre.items.length || gone
    ? `<table class="hb-grid wl-grid pre-grid"><thead><tr><th scope="col" class="w-tag">단계</th><th scope="col">법령</th><th scope="col" class="w-ords">우리 조례</th><th scope="col" class="w-st">판단</th></tr></thead>${pre.items.map(preRow).join('')}${gone}</table>`
    : '<p class="wl-note pre-empty">지금 공포를 기다리는 법률 가운데 우리 자치법규가 인용한 것은 없습니다.</p>';
  $('#hbPreNote').hidden = !pre.notes?.length;
  $('#hbPreNote').textContent = (pre.notes ?? []).join(' ');
  const ref = pre.pending ?? [];
  $('#hbPreRef').hidden = !ref.length;
  $('#hbPreRef').innerHTML = ref.length ? `<details class="chg-fold"><summary>참고: 상임위나 법사위만 통과한 법률<b>${ref.length}건</b><small>본회의 전이라 바뀔 수 있어 접어 둡니다</small></summary>`
    + `<ul class="wl-rest">${ref.map((x) => `<li><a class="wl-rn" href="${esc(x.link)}" target="_blank" rel="noopener" title="「${esc(x.name)}」">「${esc(x.name)}」</a><span class="wl-rd">${esc(x.stage)} ${esc(chgMd(x.date))}</span><span class="wl-rd">우리 조례 ${x.ords}건</span></li>`).join('')}</ul></details>` : '';
}
function preToggle(tr) {
  const open = $('#preOpen' + tr.dataset.pre);
  open.hidden = !open.hidden;
  tr.setAttribute('aria-expanded', String(!open.hidden));
}
$('#hbPreList').addEventListener('click', (e) => { const tr = e.target.closest('.wl-row'); if (tr && !e.target.closest('a, button')) preToggle(tr); });
$('#hbPreList').addEventListener('keydown', (e) => { const tr = e.target.closest?.('.wl-row'); if (tr && e.target === tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); preToggle(tr); } });

/** 조례 고치기를 그 조례와 지시로 채워 연다 — 시작은 담당자가 누른다 */
let fillSeq = 0; // 조례와 요청을 대신 채우는 일(예시 넣기·알림판 초안 쓰기)의 차례 — 늦게 온 앞 응답을 버린다
async function watchAmend(L, item) {
  // L 없이 item.intent만 오면 보고서의 ‘이 조례 고치기’(amendFromQuery)
  const seq = ++fillSeq, was = chosen;
  $('.tab[data-tab=amend]').click();
  const intent = item.intent ?? `「${L.name}」 개정(${upDot(L.eff)} 시행)에 맞춰 ${item.at ? `${item.at}의 ` : ''}인용을 고쳐 주세요. 건강검진 결과: ${item.prob} ${item.todo}`;
  const got = await fetch(`/api/ordinances?q=${encodeURIComponent(item.ord)}`).then((r) => r.json()).catch(() => null);
  if (seq !== fillSeq || chosen !== was) return;
  const hit = Array.isArray(got) ? got.find((x) => x.name === item.ord) : null;
  $('#intent').value = intent;
  if (!hit) { unchoose(); setBusy(pollers.size > 0); $('#ordQ').value = item.ord; fieldError($('#ordQ'), `우리 기관(${status?.home?.org ?? ''}) 자치법규에서 「${item.ord}」 이름을 찾지 못했습니다. 다른 기관 것이면 ‘우리 기관’을 바꾸고, 아니면 이름으로 찾아 고르세요`); return; }
  fieldError($('#ordQ'), '');
  chosen = hit;
  $('#ordChosen').hidden = false;
  $('#ordChosen').innerHTML = `${esc(hit.name)} <button type="button" aria-label="선택 취소">×</button>`;
  $('#ordChosen button').onclick = () => { unchoose(); $('#ordQ').focus(); };
  showOrdinance(hit.mst);
  setBusy(pollers.size > 0); // 채운 글로 시작할 수 있는지 다시 본다 — AI 키가 없는데 단추가 켜져 있다가 누른 뒤에야 실패하던 것
  if (status?.replayOnly && !demoReady('runAmend')) fieldError($('#runAmend'), '이 PC는 저장된 AI 답(예시)만 쓸 수 있어 이 요청은 만들지 못합니다. 설정에서 AI 키를 연결하면 이어서 할 수 있습니다');
  $('#intent').focus(); $('#intent').setSelectionRange(0, 0); $('#intent').scrollTop = 0; // 긴 글이면 끝줄만 보이던 것(2026. 12. 25.)
  if (L) { markWatched(L, item.ord); renderWatch(); }
}
/** ‘바뀐 것’의 줄 → 검진 결과를 연다. 화면에서 돌린 검진이면 이 화면 안에서, 새벽 예약 검진이면 저장된 결과 보고서를 새 창으로 (전국 현황의 ‘보고서 열기’와 같게) */
async function openChange(hash) {
  const s = changes?.source; if (!s) return;
  if (s.kind !== 'job') { window.open(s.report + hash, '_blank', 'noopener'); return; }
  if (!(await openJob(s.id))) return;
  const url = $('#reportOpen').getAttribute('href');
  if (url && hash) { const u = url.split('#')[0] + hash; setReport(u); $('#reportOpen').href = u; }
}
document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-chg]'); if (b) { e.preventDefault(); openChange(b.dataset.chg); } });
$('#hbChgMore').addEventListener('click', () => { const f = $('#hbChgFull'); f.hidden = !f.hidden; $('#hbChgMore').setAttribute('aria-expanded', String(!f.hidden)); $('#hbChgMore').textContent = f.hidden ? '자세히' : '접기'; });
// 건강검진 화면의 ‘목록’ — 한 줄 아래에 같은 목록을 펼친다
$('#ckChg').addEventListener('click', (e) => { const b = e.target.closest('#ckChgMore'); if (!b) return; const f = $('#ckChgFull'); f.hidden = !f.hidden; b.setAttribute('aria-expanded', String(!f.hidden)); b.textContent = f.hidden ? '목록' : '접기'; });
// 표의 줄 어디를 눌러도 그 줄을 연다(단추는 키보드용)
for (const id of ['#hbChgFull', '#ckChgFull']) $(id).addEventListener('click', (e) => { if (e.target.closest('[data-chg]')) return; const tr = e.target.closest('tr[data-id]'); if (tr) openChange('#new=' + tr.dataset.id); });

/** 오늘 이미 검진했으면 검진 화면 아래에 그 결과를 바로 — 진행 중인 작업을 보고 있으면 그대로 둔다 */
async function showTodayCheckup() {
  // 자정을 넘겨 화면을 그대로 두었을 수 있어 오늘인지 다시 본다
  // 검진 중에 새로고침했으면 지난 결과가 아니라 진행 중인 검진을 보여 준다(30차)
  if (runningCheckupId && $('#job').hidden) {
    const id = runningCheckupId;
    const j = await fetch(`/api/jobs/${id}`).then((r) => r.json()).catch(() => null);
    if (j?.status && current === 'checkup' && $('#job').hidden) { viewing = id; showJob(j); }
    return;
  }
  if (!lastCheckupId || !isToday(lastCheckupStarted) || !$('#job').hidden) return; // 아래 결과 칸에 무엇이든(진행 중·정비안·이미 오늘 검진) 보이면 그대로 둔다
  const id = lastCheckupId;
  const j = await fetch(`/api/jobs/${id}`).then((r) => r.json()).catch(() => null);
  if (!j?.status || current !== 'checkup' || id !== lastCheckupId || !$('#job').hidden) return; // 받는 사이 다른 작업을 시작했으면 물러난다
  viewing = id;
  showJob(j);
}

/* ── 4. 위임사항 통보 ─────────────────────────────── */
// 엑셀을 고르기 전엔 ‘확인 시작’을 끈다 — ③과 같게(24차 D22)
$('#dgFile').addEventListener('change', () => setBusy(pollers.size > 0));
$('#runDelegation').addEventListener('click', () => {
  const f = $('#dgFile').files[0];
  if (!f) { fieldError($('#runDelegation'), '위임사항 통보 목록(.xlsx)을 골라 주세요'); return; }
  readThenStart($('#runDelegation'), async () => [{ path: f.name, data: await toBase64(f) }], (files) => startJob('위임사항 통보 검토', { type: 'delegation', params: {}, files }));
});

/** 결과 목록: 항목마다 판정 + 개정안·제정안으로 넘기는 단추 (넘기면 그 탭 칸을 미리 채운다) */
let dgItems = [];
const DG_TONE = { high: 'high', medium: 'mid', low: 'low', none: 'none' };
function renderDelegation(items) {
  const box = $('#dgList');
  box.hidden = !items;
  if (!items) { box.innerHTML = ''; return; }
  dgItems = items;
  const dd = (d) => (d == null ? '' : d > 0 ? `시행 D-${d}` : d === 0 ? '오늘 시행' : `시행 중(${-d}일 지남)`);
  // 같은 조가 여러 번(같은 조의 다른 위임)이면 위임 문구 첫 구절로 구분하고, 같은 제정안 단추는 처음 한 번만(24차 D25)
  const key = (x) => `${x.law}|${x.article}`;
  const dup = (x) => items.filter((y) => key(y) === key(x)).length > 1;
  const firstAct = new Map();
  items.forEach((x, i) => { const k = x.action ? `${x.action.type}|${x.action.name}` : null; if (k && !firstAct.has(k)) firstAct.set(k, i); });
  const act = (x, i) => {
    if (!x.action) return '';
    const first = firstAct.get(`${x.action.type}|${x.action.name}`);
    if (first !== i) return `<p class="dg-same muted">→ ${esc(items[first].no)}번과 같은 ${x.action.type === 'enact' ? '제정안' : '개정안'}(「${esc(x.action.name)}」)</p>`;
    return `<button type="button" class="dg-go" data-i="${i}">${x.action.type === 'enact' ? '제정안' : '개정안'} 만들기 → ${esc(x.action.name)}</button>${x.action.type === 'enact' ? ` <button type="button" class="dg-go" data-kit-law="${esc(x.law)}" data-kit-at="${esc(x.article)}" title="법령이 맡긴 일을 조문별로 보고 초안을 만듭니다">맡긴 일 확인하고 초안 쓰기(AI 없음)</button>` : ''}`;
  };
  box.innerHTML = items.map((x, i) => `<div class="dg ${DG_TONE[x.level]}">
    <div class="dg-head"><b>${esc(x.no)}. 「${esc(x.law)}」 ${esc(x.article)}</b><span class="dg-badge">${esc(x.verdict)}</span><small>${esc(dd(x.dday))}</small></div>
    ${dup(x) && x.hint ? `<div class="dg-hint">“${esc(x.hint)}”</div>` : ''}
    <div class="dg-why">${esc(x.why)}</div>
    ${act(x, i)}
  </div>`).join('');
}
$('#dgList').addEventListener('click', (e) => {
  const b = e.target.closest('.dg-go');
  if (!b || b.dataset.kitLaw) return; // 도우미 단추는 아래쪽 data-kit-law 처리가 받는다
  const a = dgItems[+b.dataset.i].action;
  if (a.type === 'amend') {
    $('.tab[data-tab=amend]').click();
    chosen = { mst: a.mst, name: a.name };
    $('#ordChosen').hidden = false;
    $('#ordChosen').innerHTML = `${esc(a.name)} <button type="button" aria-label="선택 취소">×</button>`;
    $('#ordChosen button').onclick = () => { unchoose(); $('#ordQ').focus(); };
    $('#intent').value = a.intent;
    showOrdinance(a.mst);
  } else {
    $('.tab[data-tab=enact]').click();
    enactMode(false); // 초안 검사 화면이었으면 새로 만들기로
    $('#enName').value = a.name;
    $('#enPurpose').value = a.purpose;
    setLaws(a.laws);
  }
  window.scrollTo({ top: 0, behavior: smooth() });
});

/* ── 예시 넣기: examples/README.md의 예시와 글자까지 같게 (AI 키 없는 PC는 이 입력의 저장된 AI 답으로 동작) ── */
// 누를 때마다 다음 예시로 (예시 1: 별표 고치기·기존 주제 / 예시 2: 호 신설+부칙 경과조치·대전에 없는 주제)
// 기관마다 — 키 없는 PC는 대전광역시·충청북도만 저장된 답이 있다. 예시가 없는 기관은 대전광역시 예시를 넣는다
const EXAMPLES = {
  대전광역시: {
    amend: [
      { query: '인재개발원', name: '대전광역시인재개발원 시설사용료 징수조례', intent: '별표 1의 대강당과 소강당 사용료를 각각 2만5천원으로 올린다' },
      { query: '인재개발원', name: '대전광역시인재개발원 시설사용료 징수조례', intent: '다자녀가정이 시설을 사용하면 사용료의 30퍼센트를 감면하는 규정을 새로 두고, 이 조례 시행 전에 사용 허가를 받은 경우에는 종전 규정을 따르도록 경과조치를 둔다' },
    ],
    enact: [
      { name: '대전광역시 분산에너지 활성화 지원 조례', purpose: '분산에너지 활성화를 통해 지역에서 에너지를 생산하고 소비하는 체계를 갖추어 에너지 자립과 전력계통 안정에 기여한다', laws: ['분산에너지 활성화 특별법', '분산에너지 활성화 특별법 시행령'] },
      { name: '대전광역시 디지털 포용 촉진 조례', purpose: '고령자·장애인 등 디지털 취약계층이 디지털 기술을 쉽게 이용하도록 돕고 디지털 격차를 줄인다', laws: ['디지털포용법'] },
    ],
  },
  // 두 번째 기관 — 호 신설(감경 대상 더하기) / 충북에 없는 조례(서울·부산·인천·대전·경기에는 있음)
  충청북도: {
    amend: [
      { query: '자치연수원', name: '충청북도자치연수원 시설사용료 징수 조례', intent: '도내 대학이 교육·행사의 목적으로 직접 사용하는 경우에도 사용료의 100분의 50을 감경할 수 있도록 감경 대상에 추가한다' },
    ],
    enact: [
      { name: '충청북도 노후계획도시 정비 및 지원에 관한 조례', purpose: '노후계획도시의 정비와 지원에 필요한 사항을 정하여 노후계획도시를 체계적으로 정비하고 도민의 주거환경을 개선한다', laws: ['노후계획도시 정비 및 지원에 관한 특별법', '노후계획도시 정비 및 지원에 관한 특별법 시행령'] },
    ],
  },
};
const examplesOf = (kind) => (EXAMPLES[status?.home?.org] ?? EXAMPLES.대전광역시)[kind];
const exampleTurn = { amend: 0, enact: 0 };
// 키 없는 체험에서 예시가 없는 기관이면 대전 예시를 끼워 넣지 않고 길만 알린다(25차 2-4)
const KEYLESS_ONLY = '키 없이는 대전·충북 예시만 됩니다 — 처음 화면에서 기관을 바꾸세요';
function nextExample(kind, button) {
  const list = examplesOf(kind), i = exampleTurn[kind] % list.length;
  exampleTurn[kind] = i + 1;
  // 지금 넣은 번호와 다음 동작을 나눠 쓴다 — “다른 예시 (2/2)”가 “지금 2번”으로 읽히던 것(24차 D20)
  button.textContent = list.length > 1 ? `예시 ${i + 1}/${list.length} 넣음 · 다음 예시 ›` : '예시 넣음 ✓';
  return list[i];
}
// 고치면 칸 아래 빨간 줄을 지운다
for (const id of ['intent', 'enName', 'enPurpose']) $('#' + id).addEventListener('input', (e) => fieldError(e.target, ''));
$('#amExample').addEventListener('click', async () => {
  if (keylessOther()) { fieldError($('#amExample'), KEYLESS_ONLY); return; }
  const seq = ++fillSeq, was = chosen;
  const e = nextExample('amend', $('#amExample'));
  const got = await fetch(`/api/ordinances?q=${encodeURIComponent(e.query)}`).then((r) => r.json()).catch(() => null);
  if (seq !== fillSeq || chosen !== was) return; // 찾는 사이 다시 눌렀거나 초기화했거나 다른 조례를 골랐으면 버린다
  const hit = Array.isArray(got) ? got.find((x) => x.name === e.name) : null;
  if (!hit) { fieldError($('#amExample'), `예시 조례(${e.name})를 찾지 못했습니다${got?.error ? ` — ${got.error}` : ''}`); return; }
  fieldError($('#amExample'), '');
  chosen = hit;
  $('#ordChosen').hidden = false;
  $('#ordChosen').innerHTML = `${esc(hit.name)} <button type="button" aria-label="선택 취소">×</button>`;
  $('#ordChosen button').onclick = () => { unchoose(); $('#ordQ').focus(); };
  $('#intent').value = e.intent;
  showOrdinance(hit.mst);
  setBusy(pollers.size > 0); // 서버 AI 꺼짐: 예시를 넣었으니 시작 단추를 켠다
});
$('#enExample').addEventListener('click', () => {
  if (keylessOther()) { fieldError($('#enExample'), KEYLESS_ONLY); return; }
  const e = nextExample('enact', $('#enExample'));
  fieldError($('#enExample'), '');
  $('#enName').value = e.name;
  $('#enPurpose').value = e.purpose;
  setLaws(e.laws);
});

/* ── 3. 조례 제정 ─────────────────────────────────── */
// 상위법은 칸마다 하나 — 칸이 모자라면 더한다. 여러 줄을 붙여 넣으면 줄마다 칸으로 나눈다
const lawInputs = () => $$('#enLaws input');
function addLawRow(value = '') {
  const el = document.createElement('input');
  el.type = 'text'; el.value = value; el.setAttribute('aria-label', `상위법 ${lawInputs().length + 1}`);
  $('#enLaws').append(el);
  return el;
}
function setLaws(list) {
  lawInputs().forEach((el, i) => { el.value = list[i] ?? ''; });
  for (const v of list.slice(lawInputs().length)) addLawRow(v);
}
const getLaws = () => lawInputs().map((el) => el.value.trim()).filter(Boolean);
$('#enLawAdd').addEventListener('click', () => addLawRow().focus());
$('#enLaws').addEventListener('paste', (e) => {
  const lines = (e.clipboardData?.getData('text') ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (lines.length < 2) return;
  e.preventDefault();
  // 첫 줄은 붙여 넣은 칸에, 나머지는 그 뒤의 빈 칸부터 — 이미 적어 둔 칸은 덮지 않고 모자라면 칸을 더한다
  const all = lawInputs(), at = all.indexOf(e.target);
  e.target.value = lines[0];
  const empty = all.slice(at + 1).filter((el) => !el.value.trim());
  lines.slice(1).forEach((v) => { (empty.shift() ?? addLawRow()).value = v; });
});
// 초안 검사 — 같은 ② 화면에서 새로 만들기와 바꿔 보인다(새 작업 칸을 늘리지 않게)
// 상위법이 맡긴 조례(조례 만들기 도우미)도 같은 화면의 세 번째 갈래 — enactMode('kit')
function enactMode(m) {
  const mode = m === true ? 'check' : m || 'make', check = mode === 'check';
  $('#enMake').hidden = mode !== 'make'; $('#enCheck').hidden = !check; $('#enMode').hidden = !check;
  $('#enKit').hidden = mode !== 'kit'; $('#dkMode').hidden = mode !== 'kit';
  rememberWork({ enact: mode });
  // 제정과 초안 검사는 결과 칸이 따로다 — 바꾸면 그쪽 마지막 결과를 보인다(돌고 있는 작업 화면은 그대로, 전반검토3 안티그래비티 19)
  if (current === 'enact' && !$('#job').classList.contains('running')) { $('#job').hidden = true; viewing = null; showPanelJob('enact'); }
  (check ? $('#ckFile') : mode === 'kit' ? $('#dkLaw') : $('#enName')).focus();
}
$('#enToCheck').addEventListener('click', () => enactMode(true));
$('#enToMake').addEventListener('click', () => enactMode(false));
$('#enToKit').addEventListener('click', () => enactMode('kit'));
$('#dkToMake').addEventListener('click', () => enactMode(false));

/* ── 조례 만들기 도우미(상위법이 맡긴 조례) — 서버가 네 칸 HTML을 만들고(src/report/delegate-html.js) 여기서는 단추만 잇는다. AI 쓰지 않음 ── */
let kitSeq = 0; // 늦게 온 앞 응답을 버린다
let kitNow = null; // { law, at, on, kit } — 마지막으로 그린 결과
const aiUsable = () => aiMine() || !!(status?.llm && status.llm.provider !== 'replay' && !status.aiOff);
async function runKit(on = null) {
  // 맡긴 일을 켜고 끌 때는 그 결과를 만든 상위법으로 — 칸의 글만 바꿔 둔 새 이름에 옛 선택이 섞이지 않게
  const was = on ? kitNow : null;
  const law = was ? was.law : $('#dkLaw').value.trim(), at = was ? was.at ?? '' : $('#dkAt').value.trim();
  if (!law) { fieldError($('#dkLaw'), '상위법 이름을 적어 주세요'); $('#dkLaw').focus(); return; }
  fieldError($('#dkLaw'), '');
  const out = $('#dkOut'), btn = $('#runKit'), seq = ++kitSeq;
  btn.disabled = true;
  if (!on) out.innerHTML = '<p class="dk-busy">법이 맡긴 일과 다른 지자체 조례를 찾는 중입니다…</p>';
  const r = await fetch('/api/delegate-kit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ law, at: at || null, on }) })
    .then((x) => x.json()).catch((e) => ({ error: `서버 응답 없음 (${e.message})` }));
  if (seq !== kitSeq) return;
  btn.disabled = false;
  if (r.error) { out.innerHTML = `<p class="dk-err">${esc(r.error)}</p>`; return; }
  kitNow = { law, at: at || null, on: r.kit.on.map((x) => x.id), kit: r.kit };
  const focusId = on ? globalThis.document?.activeElement?.dataset?.id : null; // 다시 그려도 누르던 칸에 초점
  const open = on ? [...out.querySelectorAll('details')].map((d) => d.open) : null; // 켜고 끌 때 펼친 칸은 그대로
  out.innerHTML = r.html;
  if (open) out.querySelectorAll('details').forEach((d, i) => { if (open[i] != null) d.open = open[i]; });
  if (focusId && (document.activeElement === document.body || !document.activeElement)) out.querySelector(`input[data-id="${CSS.escape(focusId)}"]`)?.focus();
  const ai = out.querySelector('[data-dk=ai]');
  if (ai) ai.hidden = !aiUsable();
}
$('#runKit').addEventListener('click', () => runKit());
for (const id of ['#dkLaw', '#dkAt']) $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') runKit(); });
$('#dkExample').addEventListener('click', () => { $('#dkLaw').value = '분산에너지 활성화 특별법'; $('#dkAt').value = ''; });
// 맡긴 일 켜고 끄기 — 꼭 담을 것은 잠겨 있다. 바꾸면 초안과 점검을 다시 받는다(다른 지자체 조회는 서버가 저장해 둔 것을 쓴다)
$('#dkOut').addEventListener('change', (e) => {
  const box = e.target.closest('input[type=checkbox][data-id]');
  if (!box || !kitNow) return;
  const on = new Set(kitNow.on);
  if (box.checked) on.add(box.dataset.id); else on.delete(box.dataset.id);
  kitNow.on = [...on]; // 다시 받는 사이에 ‘한글 파일 받기’를 눌러도 고른 대로
  runKit([...on]);
});
// 우리가 정하는 조례 칸으로 옮긴다 — 제명, 목적(제정이유), 상위법(조까지)
function kitToEnact() {
  const k = kitNow?.kit;
  enactMode(false);
  if (!k) return;
  $('#enName').value = k.title ?? '';
  $('#enPurpose').value = k.reason ?? '';
  setLaws([...new Set(k.on.length ? k.on.map((x) => `${x.law} ${x.at.replace(/(제\d+조(?:의\d+)?).*/, '$1')}`) : [k.law])]);
}
$('#dkOut').addEventListener('click', (e) => {
  const b = e.target.closest('[data-dk]');
  if (!b) return;
  const what = b.dataset.dk;
  if (what === 'hwpx' && kitNow && noticeOk('#enNotice')) startJob(`${kitNow.kit.title ?? kitNow.law} 제정안(도우미)`, { type: 'enact', params: { delegate: { law: kitNow.law, at: kitNow.at, on: kitNow.on }, noticeDate: $('#enNotice').value || null } });
  else if (what === 'refine') { kitToEnact(); window.scrollTo({ top: 0, behavior: smooth() }); }
  else if (what === 'ai') { kitToEnact(); $('#runEnact').click(); }
  else if (what === 'toEnact') { enactMode(false); }
  else if (what === 'toAmend') { $('.tab[data-tab=amend]').click(); const q = $('#ordQ'); q.value = b.dataset.name ?? ''; q.dispatchEvent(new Event('input', { bubbles: true })); q.focus(); }
});
/** 다른 화면(알림판, 법이 바뀌었습니다)에서 ‘조례 만들기 도우미’ 단추 — 상위법과 조를 넣고 바로 돌린다. 누를 때만 계산 */
function openKit(law, at = '') {
  $('.tab[data-tab=enact]').click();
  enactMode('kit');
  $('#dkLaw').value = law; $('#dkAt').value = at;
  window.scrollTo({ top: 0, behavior: smooth() });
  runKit();
}
/** 건강검진 보고서의 ‘조례 만들기 도우미’(/?delegate=법&at=조) — 주소에서 지우고 도우미를 연다 */
function kitFromQuery() {
  const q = new URLSearchParams(location.search), law = q.get('delegate');
  if (!law) return;
  history.replaceState(null, '', location.pathname + location.hash);
  openKit(law.slice(0, 120), (q.get('at') ?? '').slice(0, 20));
}
/** 보고서의 ‘이 조례 고치기’(/?amend=조례&note=바꿀 내용) — 주소에서 지우고 ‘조례 고치기’를 채워 연다. 작업은 시작하지 않는다 */
function amendFromQuery() {
  const q = new URLSearchParams(location.search), ord = q.get('amend');
  if (!ord) return;
  history.replaceState(null, '', location.pathname + location.hash);
  return watchAmend(null, { ord: ord.slice(0, 200), intent: (q.get('note') ?? '').slice(0, 800) });
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-kit-law]'); // 단추만 — 보고서 항목(article)에도 같은 속성이 있다
  if (!b) return;
  e.preventDefault();
  openKit(b.dataset.kitLaw, b.dataset.kitAt ?? '');
});

$('#ckFile').addEventListener('change', () => setBusy(pollers.size > 0));
$('#runInspect').addEventListener('click', () => {
  const f = $('#ckFile').files[0];
  if (!f) { fieldError($('#runInspect'), '검사할 조례안 한글 파일(.hwpx·.hwp)을 골라 주세요'); return; }
  readThenStart($('#runInspect'), async () => [{ path: f.name, data: await toBase64(f) }], (files) => startJob('초안 검사', { type: 'enact', params: { inspect: true }, files }));
});
$('#ckExample').addEventListener('click', () => startJob('초안 검사', { type: 'enact', example: true, params: { inspect: true } }));
// 지금 자치법규 전체에 필수 위임조례 자가진단 — 후보 목록 보고서 (enact/selfcheck-all.js)
$('#ckAll').addEventListener('click', () => startJob('위임조례 자가진단(조례 전체)', { type: 'enact', params: { selfcheckAll: true } }));
$('#scRun').addEventListener('click', () => startJob('위임조례 자가진단(조례 전체)', { type: 'enact', params: { selfcheckAll: true } })); // 왼쪽 메뉴 ‘위임조례 자가진단’ 화면
$('#runEnact').addEventListener('click', () => {
  const name = $('#enName').value.trim(), purpose = $('#enPurpose').value.trim();
  if (!name || !purpose) { const el = !name ? $('#enName') : $('#enPurpose'); fieldError(el, !name ? '조례 제명을 적어 주세요' : '제정 목적을 적어 주세요'); el.focus(); return; }
  const laws = getLaws();
  const regions = $$('#regions input:checked').map((c) => c.value);
  if (!noticeOk('#enNotice')) { $('#enNotice').focus(); return; }
  startJob(`${name} 제정안`, { type: 'enact', params: { name, purpose, laws, regions, noticeDate: $('#enNotice').value || null, ...(aiOffNoKey() || exampleInput('runEnact') ? { demo: true } : {}) } });
});

/* ── 설정 ─────────────────────────────────────────── */
$('#authorForm').addEventListener('input', () => { authorDirty = true; });
$('#authorForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  authorDirty = false;
  // 담당자 정보는 사람마다 — 이 브라우저에만 둔다 (서버의 author.json은 명령줄용으로 그대로)
  saveMe({ author: Object.fromEntries(new FormData(e.target)), home: me.home ?? status.home.org, authorSaved: true });
  $('#authorSaved').textContent = '저장했습니다 — 이 브라우저에만, 남에게는 안 보입니다';
  renderAuthorNote();
  loadStatus();
});

/* ── 작업 진행·결과 ───────────────────────────────── */
// 작업을 시작하는 단추만 끈다 (설정 저장 단추는 작업 중에도 쓸 수 있게). makeFix는 결과 화면에 그때그때 생긴다
function setBusy(on) {
  // 다른 일은 함께 돌릴 수 있다(서버도 3개까지 받음) — 같은 일의 단추만 끄고, 3개가 차면 모두 끈다(2026. 12. 15.)
  const full = on && pollers.size + (starting ? 1 : 0) >= MAX_PARALLEL;
  const busy = busyButtons();
  for (const id of START) {
    const b = $('#' + id);
    const need = NEEDS[id];
    const keyOk = !status || !need || (need === 'llm' ? aiOk(id) : !!(status.lawOc || status.lawSnapshot));
    const ready = id === 'runReview' ? reviewFiles.length > 0 : id === 'runDelegation' ? keyOk && !!$('#dgFile').files[0] : id === 'runInspect' ? keyOk && !!$('#ckFile').files[0] : keyOk;
    b.disabled = full || busy.has(id) || !ready;
  }
  const mk = $('#makeFix'); if (mk) mk.disabled = full;
  // 예시로 해 보기도 작업을 시작하는 단추 — 진행 중이면 끈다
  for (const id of ['rvExample', 'dgExample', 'ckExample']) { const b = $('#' + id); if (b) b.disabled = full || busy.has(id); }
  // 지금 돌고 있는 일의 시작 단추에는 “진행 중…” — 끝나면 원래 글로
  for (const id of new Set(Object.values(KIND_BUTTONS).flat())) {
    const b = $('#' + id); if (!b) continue;
    if (busy.has(id)) { if (!b.dataset.label) b.dataset.label = b.textContent; b.textContent = '진행 중…'; b.setAttribute('aria-busy', 'true'); b.disabled = true; }
    else if (b.dataset.label) { b.textContent = b.dataset.label; delete b.dataset.label; b.removeAttribute('aria-busy'); }
    // 이어서 고치기 단추는 위 START에 없어 따로 켠다 — 개정안 작업이 끝났는데 꺼진 채로 남던 것(2026. 12. 15.)
    if ((id === 'moreRun' || id === 'rvPickRun') && !busy.has(id)) b.disabled = full;
  }
  updateRunning();
}

/** 보고서 틀의 주소를 바꾼다 — 브라우저 기록에 칸을 남기지 않게(남기면 ‘뒤로’가 화면이 아니라 보고서 틀만 되돌린다) */
function setReport(url) {
  const f = $('#report');
  // 빈 쪽(about:blank)이 아니면 다 뜰 때까지 ‘불러오는 중’을 보인다 — load가 오면 감춘다(아래)
  $('#reportLoading').hidden = url === 'about:blank';
  try { f.contentWindow.location.replace(new URL(url, location.href).href); } catch { f.src = url; }
}
function showRunning(title, kind = null) {
  const job = $('#job');
  job.hidden = false; job.className = 'job running';
  resetProgress(kind);
  $('#jobNow').textContent = '시작하는 중…';
  $('#jobTitle').textContent = `${title} — 진행 중`;
  $('#jobTime').textContent = ''; // 앞 작업의 걸린 시간이 남지 않게
  $('#jobAi').hidden = true;
  $('#result').hidden = true; setReport('about:blank');
}

// 걸린 시간: 저장된 답으로 금방 끝나면 “0초” 대신 “1초 미만”
const secs = (ms) => { const s = Math.round(ms / 1000); return ms < 1000 ? '1초 미만' : s < 60 ? `${s}초` : `${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ''}`; };

/* ── 진행 표시(오래 걸리는 작업) ─────────────────────
   건강검진·위임조례 자가진단은 서버가 “어느 단계의 몇 번째”인지 알려 준다(작업 상태의 progress — { kind, stage, done, total }).
   그 값으로만 막대를 채운다: 단계마다 막대의 구간을 정해 두고, 그 안에서는 실제로 끝낸 비율만큼.
   세지 못하는 단계(목록 받기·보고서 쓰기)에서는 막대가 그 자리에 머문다 — 시간으로 채우는 가짜 진행은 없다.
   남은 시간은 지금 단계에서 실제로 본 속도로만 어림한다(“이 단계 약 N초”). 다른 작업은 예전처럼 흐르는 막대. */
const PROGRESS = {
  checkup: {
    steps: ['목록 받기', '조문 읽기', '현행 법령과 대조', '판정', '보고서'],
    // 단계 → [막대 시작 %, 끝 %, 단계 줄의 몇 번째, 지금 하는 일, 세는 단위]
    stages: {
      list: [0, 4, 0, '자치법규 목록을 받는 중', '쪽'],
      orgnames: [4, 13, 1, '행정기구 조례·규칙의 지난 판을 받는 중', '판'],
      orgdict: [13, 14, 1, '지난 판의 부칙에서 옛 기관 이름을 가려내는 중', '판'],
      read: [14, 46, 1, '자치법규 조문을 읽고 인용한 법령을 모으는 중', '건'],
      directives: [46, 50, 1, '훈령·예규를 읽는 중', '건'],
      laws: [50, 82, 2, '인용한 법령을 현행 법령과 맞대는 중', '종'],
      judge: [82, 87, 3, '인용이 지금도 맞는지 판정하는 중', '곳'],
      gaps: [87, 97, 3, '상위법이 조례로 정하라고 한 것이 빠졌는지 보는 중', '종'],
      report: [97, 100, 4, '보고서를 쓰는 중', ''],
    },
    tips: [
      '인용한 법령의 이름이 바뀌었거나 폐지됐는지 봅니다',
      '인용한 조·항·호가 삭제되거나 번호가 바뀌었는지 봅니다',
      '상위법이 조례로 정하라고 했는데 빠진 것(위임 공백)을 찾습니다',
      '옛 기관 이름과 옛 중앙부처 이름이 조문에 남아 있는지도 봅니다',
      '훈령·예규에서 나온 것은 숫자를 따로 셉니다',
      '끝나면 고쳐야 할 곳과 확인할 곳을 보고서로 보여 줍니다',
      '다른 화면을 봐도 검진은 계속됩니다 — 끝나면 알려 드립니다',
    ],
  },
  selfcheck: {
    steps: ['목록 받기', '조례별 진단', '보고서'],
    stages: {
      list: [0, 6, 0, '자치법규 목록을 받는 중', ''],
      check: [6, 96, 1, '자치법규를 하나씩 자가진단 기준에 맞대는 중', '건'],
      report: [96, 100, 2, '보고서를 쓰는 중', ''],
    },
    tips: [
      '상위법의 조례 위임 조항을 인용한 자치법규만 골라 봅니다',
      '필수 위임조례 자가진단 기준의 항목별로 후보를 찾습니다',
      '규칙으로만 봅니다(AI를 쓰지 않음) — 나온 것은 후보이니 원문으로 확인하세요',
    ],
  },
};
const TIP_EVERY = 9000; // 안내 한 줄을 바꾸는 간격
/** 진행 칸을 처음 모양으로 — kind가 있으면 단계 줄을 미리 그려 둔다(첫 응답이 오기 전에도 무엇을 할지 보이게) */
function resetProgress(kind = null) {
  const plan = PROGRESS[kind];
  const bar = $('#jobBar');
  bar.classList.toggle('det', !!plan);
  bar.firstElementChild.style.width = plan ? '0%' : '';
  if (plan) { bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-label', '진행률'); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100'); bar.setAttribute('aria-valuenow', '0'); bar.removeAttribute('aria-hidden'); }
  else { for (const a of ['role', 'aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow']) bar.removeAttribute(a); bar.setAttribute('aria-hidden', 'true'); }
  const steps = $('#jobSteps');
  steps.hidden = !plan;
  steps.innerHTML = plan ? plan.steps.map((s, i) => `<li class="${i ? '' : 'now'}"${i ? '' : ' aria-current="step"'}><i aria-hidden="true"></i>${esc(s)}</li>`).join('') : '';
  $('#jobCount').textContent = ''; $('#jobPct').textContent = plan ? '0%' : '';
  const tip = $('#jobTip'); tip.hidden = !plan; tip.textContent = plan ? plan.tips[0] : ''; tip.dataset.i = '0';
}
/** 남은 시간 어림 — 10초 아래는 말하지 않는다(금방 끝남), 1분 아래는 10초 단위, 그 위는 분 단위 */
const etaText = (ms) => (ms < 10000 ? '' : ms < 55000 ? `이 단계 약 ${Math.ceil(ms / 10000) * 10}초 남음` : `이 단계 약 ${Math.round(ms / 60000) || 1}분 남음`);
/**
 * 서버가 알려 준 진행으로 단계 줄·막대·한 줄을 그린다. p는 이 작업의 폴링 상태(막대가 뒤로 가지 않게 지난 값을 기억)
 * @returns 그렸으면 true — 진행 정보가 없는 작업이면 false(부르는 쪽이 진행 문구 한 줄만 쓴다)
 */
function drawProgress(j, p) {
  const g = j.progress, plan = PROGRESS[g?.kind], st = plan?.stages[g?.stage];
  if (!st) return false;
  const [from, to, step, label, unit] = st;
  if (!$('#jobBar').classList.contains('det') || $('#jobSteps').children.length !== plan.steps.length) resetProgress(g.kind);
  // 한 단계가 여러 묶음이면(part: [몇 번째, 묶음 수]) 묶음까지 넣어 그 단계의 몇 할인지
  const one = g.total > 0 ? Math.min(1, g.done / g.total) : 0;
  const frac = g.part?.[1] > 0 ? Math.min(1, (g.part[0] + one) / g.part[1]) : one;
  p.pct = Math.max(p.pct ?? 0, from + (to - from) * frac); // 뒤로 가지 않는다
  const pct = Math.floor(p.pct);
  const bar = $('#jobBar');
  bar.firstElementChild.style.width = `${p.pct.toFixed(1)}%`;
  bar.setAttribute('aria-valuenow', String(pct));
  $('#jobPct').textContent = `${pct}%`;
  [...$('#jobSteps').children].forEach((li, i) => {
    const cls = i < step ? 'done' : i === step ? 'now' : '';
    if (li.className !== cls) li.className = cls;
    if (i === step) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
  });
  // 지금 하는 일 — 단계가 바뀔 때만 글이 바뀐다(화면 읽기 프로그램이 1초마다 읽지 않게, 숫자는 옆 칸에 따로)
  if ($('#jobNow').textContent !== label) $('#jobNow').textContent = label;
  // 이 단계에서 방금(지난 20초 안) 실제로 본 속도로만 남은 시간을 어림한다 — 5초 넘게 지켜본 뒤부터, 멈춰 있으면 말하지 않는다
  const now = Date.now();
  if (p.eta?.stage !== g.stage) p.eta = { stage: g.stage, seen: [] };
  p.eta.seen.push([now, frac]);
  while (p.eta.seen.length > 2 && now - p.eta.seen[0][0] > 20000) p.eta.seen.shift();
  const [t0, f0] = p.eta.seen[0];
  const eta = frac < 1 && now - t0 >= 5000 && frac > f0 ? etaText((1 - frac) * ((now - t0) / (frac - f0))) : '';
  const count = g.total > 0 && unit ? `${g.total.toLocaleString()}${unit} 중 ${Math.min(g.done, g.total).toLocaleString()}${unit}` : '';
  $('#jobCount').textContent = [count, eta].filter(Boolean).join(' · ');
  // 안내 한 줄 — 걸린 시간으로 차례를 정해 천천히 바꾼다
  const tip = $('#jobTip'), i = Math.floor(j.elapsed / TIP_EVERY) % plan.tips.length;
  if (tip.dataset.i !== String(i) || !tip.textContent) { tip.dataset.i = String(i); tip.textContent = plan.tips[i]; tip.classList.remove('in'); void tip.offsetWidth; tip.classList.add('in'); }
  tip.hidden = false;
  return true;
}
/** 작업 중에 나온 알림(⚠·※·✗ 줄) — 결과 요약이 이미 보여 주는 것은 빼고 결과 아래에 적는다(예전 ‘진행 기록’에만 있던 것) */
function drawNotes(j) {
  const r = j.result ?? {};
  const shown = [...(r.warnings ?? []), ...(r.bills ?? []).flatMap((b) => b.fail ?? []), ...(r.rejected ?? [])].map(String);
  const notes = [...new Set((j.log ?? []).map((l) => String(l.m ?? '').trim()).filter((m) => /^[⚠※✗]/.test(m)))]
    .map((m) => m.replace(/^[⚠※✗]\s*/, '')).filter((m) => !shown.some((s) => s && (m.includes(s) || s.includes(m))));
  const box = $('#jobNotes');
  box.hidden = !notes.length;
  box.innerHTML = notes.map((m) => `<li>${esc(niceLog(m))}</li>`).join('');
}

// 작업을 시작한(또는 연) 화면 — 끝났을 때 사용자가 그 화면에 그대로 있으면 결과 요약으로 초점을 옮긴다
let jobFrom = null;
function focusResult(j) {
  if (current !== jobFrom || $('#job').hidden) return;
  const el = j.status === 'error' ? $('#jobNow') : $('#resultSummary');
  el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: false });
}
let starting = false;
const MAX_PARALLEL = 3; // 서버 MAX_RUNNING과 같게
async function startJob(title, body) {
  // 두 번 눌림, 같은 일이 이미 도는 중, 3개가 다 찬 경우에는 시작하지 않는다
  if (starting) return;
  const same = [...pollers.values()].some((p) => jobKind(p.type, p.title) === jobKind(body.type, title));
  // 단추를 눌렀는데 아무 일도 없으면 고장으로 보인다 — 까닭을 알린다(2026. 12. 25.)
  if (same || pollers.size >= MAX_PARALLEL) { alert(same ? '같은 일이 진행 중입니다. 끝난 뒤 다시 눌러 주세요.' : `작업은 한 번에 ${MAX_PARALLEL}개까지 할 수 있습니다. 하나가 끝난 뒤 다시 눌러 주세요.`); return; }
  starting = true;
  viewing = null;
  const from = jobFrom = current; // 기다리는 사이 다른 화면의 작업이 jobFrom을 바꿔도 시작한 화면은 그대로
  showRunning(title, body.type === 'checkup' ? 'checkup' : body.params?.selfcheckAll ? 'selfcheck' : null);
  setBusy(true);
  $('#job').scrollIntoView({ behavior: smooth(), block: 'start' });
  // 서버가 요청을 끊으면(60MB 초과 등) 응답이 없다 — 진행 중에 멈추지 않고 실패로 보여 준다
  const res = await fetch('/api/jobs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .then((r) => r.json().catch(() => ({ error: r.status === 413 ? '올린 파일이 너무 큽니다(모두 합쳐 60MB 이하).' : `서버가 잠시 답하지 못했습니다(${r.status}). 잠시 뒤 다시 눌러 주세요.` })))
    .catch(() => ({ error: '보내지 못했습니다. 서버가 꺼졌거나 파일이 60MB를 넘습니다. 잠시 뒤 다시 눌러 주세요.' }));
  starting = false;
  // 응답을 기다리는 사이 다른 화면으로 갔으면 그 화면을 바꾸지 않는다 — 끝나면 알림으로(전반검토3 안티그래비티 19)
  const here = current === from && viewing == null;
  const base = body.params?.base ?? null; // 이어서 고치기 — 실패하면 이 앞선 결과로 돌아갈 수 있게
  if (res.error) {
    setBusy(pollers.size > 0);
    if (here) { finish({ status: 'error', error: res.error, log: [], base }, title); focusResult({ status: 'error' }); } else alert(`${title} — 시작하지 못했습니다: ${res.error}`);
    return;
  }
  if (base) contBase.set(res.id, base);
  if (here) viewing = res.id;
  // 작업을 기억할 칸 — 결과 탭에서 이어서 고친 개정안은 결과 탭과 조례 고치기 칸 모두 새 차수로(탭 전환·새로고침 때 이전 차수가 열리던 것)
  const slot = workSlot(from, body.type, title);
  if (slot) rememberWork({ jobs: { ...(work.jobs ?? {}), [slot]: res.id } });
  if (from === 'result' && here) { resultId = res.id; rememberWork({ viewing: res.id }); }
  poll(res.id, title, 0, body.type);
}

/** 작업 하나를 1초마다 확인 — 보고 있는 작업이면 화면에 진행을 그리고, 다른 화면에 있으면 끝났을 때 알림만 */
function poll(id, title, shown, type) {
  if (pollers.has(id)) { pollers.get(id).shown = shown; return; }
  const p = { shown, misses: 0, type, title, pct: 0, eta: null };
  pollers.set(id, p);
  setBusy(true);
  // 앞 요청이 끝난 뒤 1초 뒤에 다음 — 검진 중 서버가 몇 초씩 늦어도 요청이 겹치지 않게, 멈춘 뒤 온 응답은 버린다 (24차 K7)
  const stop = () => { p.stopped = true; clearTimeout(p.timer); pollers.delete(id); setBusy(pollers.size > 0); };
  const next = () => { if (!p.stopped) p.timer = setTimeout(tick, 1000); };
  const tick = async () => {
    let j;
    try { j = await fetch(`/api/jobs/${id}`).then((r) => r.json()); p.misses = 0; } catch (e) {
      if (p.stopped) return;
      // 잠깐 끊긴 것은 기다리고, 10초 넘게 응답이 없으면 실패로
      if (++p.misses >= 10) { stop(); if (viewing === id) finish({ status: 'error', error: `서버 응답 없음 — 서버 창이 켜져 있는지 보세요 (${e.message})`, log: [] }, title); return; }
      return next();
    }
    if (p.stopped) return;
    if (!j.status) { // 지워진 작업, 또는 우리 기관을 바꿔 다른 기관 작업이 됨
      stop();
      if (viewing === id && !$('#job').hidden) finish({ status: 'error', error: '이 작업을 볼 수 없습니다 — 지워졌거나 다른 기관의 작업입니다. 원래 기관으로 바꾸면 작업 기록에서 다시 봅니다.', log: [] }, title);
      return;
    }
    const here = viewing === id && !$('#job').hidden;
    if (here) {
      // 단계·막대(건강검진·자가진단) — 진행 정보가 없는 작업은 지금 하는 일 한 줄만
      if (j.status === 'running' && !drawProgress(j, p) && j.log.length) $('#jobNow').textContent = niceLog(j.log.at(-1).m.trim());
      $('#jobTime').textContent = secs(j.elapsed);
    }
    p.shown = j.log.length;
    if (j.status === 'running') return next();
    stop();
    if (j.type === 'checkup') loadStats();
    if (here) { finish(j, title); focusResult(j); } else { notifyDone(j); loadHistory(); }
  };
  next();
}

/** 다른 화면에 있을 때 끝난 작업 — 아래에 작은 알림, 누르면 결과로 */
function notifyDone(j) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.innerHTML = `<span>${esc(j.title ?? '작업')} — ${j.status === 'done' ? '끝났습니다' : '실패했습니다'}</span><button type="button" class="go">결과 보기</button><button type="button" class="x" aria-label="닫기">×</button>`;
  t.hidden = false;
  t.querySelector('.go').onclick = () => { t.hidden = true; openJob(j.id); };
  t.querySelector('.x').onclick = () => { t.hidden = true; };
}

/** 이어서 고치기가 실패했을 때 앞선 결과를 다시 그린다 — 지금 화면(결과 탭·조례 고치기)에 그대로 */
async function backToBase(base) {
  const b = await fetch(`/api/jobs/${base}`).then((r) => r.json()).catch(() => null);
  if (!b?.status) { alert('앞선 결과를 불러오지 못했습니다 — 작업 기록에서 여세요'); return; }
  viewing = base;
  if (current === 'result') { resultId = base; rememberWork({ viewing: base }); }
  showJob(b);
}
/** 지운 작업의 ‘작업 결과’ 탭을 닫는다 */
function dropResult() { resultId = null; rememberWork({ viewing: null }); closeTab('result'); }
/** 기록의 작업 하나를 연다 — 결과만 보이는 화면으로. 진행 중이면 폴링을 다시 붙인다 */
let openSeq = 0;
async function openJob(id, fromHistory = false) {
  const seq = ++openSeq;
  const j = await fetch(`/api/jobs/${id}`).then((r) => r.json()).catch(() => null);
  if (seq !== openSeq) return false; // 받는 사이 다른 결과를 열었거나 다른 화면으로 옮겼으면 버린다
  if (!j?.status) { alert(j ? '지웠거나 없는 작업입니다.' : '작업을 불러오지 못했습니다. 잠시 뒤 다시 눌러 주세요.'); if (j && id === resultId) dropResult(); return false; }
  viewing = id; resultId = id;
  openPanel('result', fromHistory); // 할 일 카드·기록 목록은 감추고 결과만 (‘처음으로’로 돌아감)
  showJob(j);
  // 누른 단추가 방금 감춰졌으면 브라우저가 곧 초점을 버린다 — 그때도 제목으로(2026. 12. 25.)
  if (globalThis.document && (document.activeElement === document.body || document.activeElement?.getClientRects?.().length === 0)) focusHeading($('#jobTitle'), '작업 결과'); // 감춰져 있던 제목이라 그린 뒤에 다시
  return true;
}
/** 작업 하나를 아래 결과 칸에 그린다 (진행 중이면 폴링을 다시 붙임) */
/**
 * 의견·해제(/opinions.html) — 총괄이 ‘검토 완료(해당 없음)’로 옮긴 곳은 검진 결과 숫자 칸에서 빼고(원 판정은 보고서 아래 묶음에 그대로),
 * 의견 검토·기록 화면으로 가는 줄을 단다. 받은 값은 숫자와 기관 이름뿐이다
 */
async function opinionLine(sum, jobId) {
  const o = await fetch(`/api/opinions/summary?job=${encodeURIComponent(jobId)}`).then((r) => r.json()).catch(() => null);
  if (!o || o.error || !sum.isConnected || viewing !== jobId || sum.querySelector('.op-line')) return;
  const m = o.minus ?? {};
  const cut = (b, n) => { if (b?.firstChild && n > 0) b.firstChild.nodeValue = Math.max(0, (parseInt(String(b.firstChild.nodeValue).replace(/,/g, ''), 10) || 0) - n); };
  const stats = sum.querySelectorAll('.tiles-row .stat b');
  const m3 = o.minus3;
  if (sum.querySelector('.tiles-row.b3') && m3) { cut(stats[0], m3[1] ?? 0); cut(stats[1], m3[2] ?? 0); cut(stats[2], m3[3] ?? 0); cut(sum.querySelector('.unsure-n'), m3[4] ?? 0); cut(sum.querySelector('.cite-high'), m.high ?? 0); cut(sum.querySelector('.cite-medium'), m.medium ?? 0);
    // 다 해제된 조례는 ‘조례 N개’에서도 뺀다(보고서와 같은 수)
    if (o.buckets) sum.querySelectorAll('.tiles-row .stat').forEach((s, i) => { const n = s.querySelector('.note'); if (n && o.buckets[i + 1]) n.textContent = o.buckets[i + 1].ords ? `조례 ${Number(o.buckets[i + 1].ords).toLocaleString()}개` : ''; }); }
  else { cut(stats[0], m.high ?? 0); cut(stats[1], m.medium ?? 0); cut(stats[2], (m.must ?? 0) + (m.alias ?? 0) + (m.ask ?? 0) + (m.other ?? 0) + (m.rest ?? 0)); }
  const p = document.createElement('p');
  p.className = 'sub-line op-line'; p.style.fontSize = '13px';
  p.innerHTML = `의견·해제: ${o.done ? `검토 끝낸 것 <b>${Number(o.done)}</b>건은 위 숫자에서 뺐습니다 <small>(보고서 맨 아래 ‘검토 끝낸 것’에 사유와 함께 그대로 있음)</small> · ` : ''}${o.pending ? `검토를 기다리는 의견 <b>${Number(o.pending)}</b>건 · ` : ''}<a href="/opinions.html?org=${encodeURIComponent(o.org ?? '')}#review" target="_blank" rel="noopener">의견 검토와 기록 열기</a>`;
  const next = sum.querySelector('.next');
  if (next) sum.insertBefore(p, next); else sum.append(p);
}

function showJob(j) {
  const id = j.id;
  const job = $('#job');
  job.hidden = false;
  $('#jobTime').textContent = `${when(j.started)} · ${secs(j.elapsed)}`;
  if (j.status === 'running') {
    job.className = 'job running';
    $('#jobTitle').textContent = `${j.title} — 진행 중`;
    resetProgress(j.progress?.kind);
    if (!drawProgress(j, {})) $('#jobNow').textContent = niceLog(j.log.at(-1)?.m.trim() ?? '');
    $('#result').hidden = true; setReport('about:blank');
    jobFrom = current;
    poll(id, j.title, j.log.length, j.type);
  } else finish(j, j.title);
  updateRunning();
}

const AI_USED = { mine: 'AI: 내 키', server: 'AI: 서버', saved: 'AI: 저장된 답(예시)' };
// ‘그대로 두기’로 넘긴 곳 — 저장을 막은 브라우저에서는 빈 것으로 본다
const devKept = () => { try { return new Set(JSON.parse(localStorage.getItem('devKept') ?? '[]')); } catch { return new Set(); } };
function finish(j, title) {
  const job = $('#job');
  // 이 작업이 AI를 무엇으로 썼나 (키 글자는 어디에도 없다 — 내 키·서버·저장된 답만)
  $('#jobAi').hidden = !AI_USED[j.ai];
  $('#jobAi').textContent = AI_USED[j.ai] ?? '';
  if (j.status === 'error') {
    job.className = 'job error';
    $('#result').hidden = true; setReport('about:blank'); // 앞서 본 다른 작업의 요약ㆍ내려받기가 이 작업 것처럼 남지 않게(2026. 12. 25.)
    $('#jobNow').textContent = j.error ?? '';
    $('#jobTitle').textContent = `${title} — 실패`;
    // 이어서 고치기가 실패해도 앞선 성공 결과(내려받기·이어서 고치기)로 돌아갈 수 있게 — 새로고침·탭 전환 때도 앞선 결과가 열린다(전반검토3 안티그래비티 19)
    const base = j.base ?? contBase.get(j.id);
    if (base) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'link'; b.textContent = '앞선 결과로 돌아가기';
      b.addEventListener('click', () => backToBase(base));
      $('#jobNow').append(' ', b);
      if (!j.id || work.jobs?.amend === j.id) rememberWork({ jobs: { ...(work.jobs ?? {}), amend: base } });
      if (!j.id || resultId === j.id) { resultId = base; if (current === 'result') rememberWork({ viewing: base }); }
    }
    return;
  }
  job.className = 'job done';
  $('#jobNow').textContent = '';
  drawNotes(j);
  // 서버가 정한 제목(조례 이름·법안 이름이 든 것) — 작업 기록에서 다시 열 때와 같은 제목(24차 D35)
  $('#jobTitle').textContent = `${j.title ?? title} — 완료`;
  const r = j.result ?? {};
  const sum = $('#resultSummary');
  if (j.type === 'review') {
    // 법안 수와 의견 수를 다른 말로 — “회신 필요 1건” 바로 밑 “회신 필요 5건”이 함께 나오던 것(24차 D31)
    const bills = r.bills ?? [];
    const opinions = (b) => +(String(b.verdict).match(/^회신 필요 (\d+)건$/)?.[1] ?? 0);
    const reply = bills.filter((b) => b.verdict.startsWith('회신'));
    const total = bills.reduce((n, b) => n + opinions(b), 0);
    sum.className = `result-summary${reply.length ? ' warn' : ' none'}`;
    // 영향 조회·의견 초안이 실패한 법안은 ‘의견 없음’으로 읽히지 않게 빨간 줄로(30차)
    const failed = bills.filter((b) => b.fail?.length);
    sum.innerHTML = `${failed.length ? `<p class="alert"><b><i aria-hidden="true">!</i> 일부 단계 실패</b>${failed.flatMap((b) => b.fail).map((f, i) => `${i ? '<br>' : ''}${esc(f)}`).join('')}</p>` : ''}법안 ${bills.length}건 검토 — 회신할 법안 ${reply.length}건${total ? ` · 회신 의견 ${total}건` : ''}<ul>${bills.map((b) => `<li>${esc(b.title)} · <b>${opinions(b) ? `회신 — 의견 ${opinions(b)}건` : esc(b.verdict)}</b>${b.ordinances ? ` · 인용 조례 ${b.ordinances}건` : ''}</li>`).join('')}</ul>`;
  } else if (j.type === 'checkup') {
    const c = r.checkup ?? {};
    // 숫자 칸 셋 + 다음 할 일 단추 (자세한 건 아래 보고서)
    sum.className = 'result-summary hero';
    // 보고서 맨 위 세 칸과 같은 이름·같은 수(조례·규칙 인용 오류에 위임 공백, 용어, 주민 의무·불이익, 조례 안 인용, 훈령·예규를 더한 수). 세 칸 수가 없는 예전 결과는 예전 칸으로
    const b3 = c.buckets;
    const ords = (b) => (b3[b].ords ? `조례 ${Number(b3[b].ords).toLocaleString()}개` : '');
    sum.innerHTML = `${b3 ? heroTiles([
      { label: '고쳐야 할 것', value: b3[1].n, unit: '건', tone: 'red', note: ords(1) },
      { label: '확인이 필요한 것', value: b3[2].n, unit: '건', tone: b3[2].n ? 'orange' : '', note: ords(2) },
      { label: '참고', value: b3[3].n, unit: '건', tone: '', note: ords(3) },
    ]).replace('class="tiles-row"', 'class="tiles-row b3"') : heroTiles([
      { label: '고쳐야 할 곳', value: c.high, unit: '곳', tone: 'red' },
      { label: '확인할 곳', value: c.medium, unit: '곳', tone: c.medium ? 'orange' : '' },
      // 큰 숫자는 보고서 칩과 같게 조건부를 빼고(의무+확인할 것+참고), 조건부는 따로 적는다
      // 이름표는 짧게, 나눈 숫자는 칸 아래 작은 글씨로 — 카드 높이가 어긋나던 것(24차 D24)
      { label: '위임 공백', value: gapSeen(c), unit: '건', tone: 'blue', note: `의무 ${c.gapsMust ?? 0} · 확인할 것 ${c.gapsAsk ?? 0}${c.gapsOtherName ? `(다른 이름 후보 ${c.gapsOtherName})` : ''} · 참고 ${c.gapsRest ?? 0}${gapOpt(c) ? ` · 나중에 ${gapOpt(c)}건 따로` : ''}` },
    ])}
      <p class="sub-line">자치법규 ${Number(c.ordinances ?? 0).toLocaleString()}건${kindsText(c.kinds) ? `(${esc(kindsText(c.kinds))})` : ''} 살펴봄 <small>(인용 법령·자치법규 ${Number(c.laws ?? 0).toLocaleString()}종)</small>${b3 ? ` · 빨간 칸부터 보세요 <small>(조례·규칙 인용 오류만 세면 고칠 곳 <span class="cite-high">${Number(c.high ?? 0).toLocaleString()}</span>곳, 확인할 곳 <span class="cite-medium">${Number(c.medium ?? 0).toLocaleString()}</span>곳, 위임 공백 ${gapSeen(c)}건)</small>` : ' · <span class="chip orange"><i aria-hidden="true">!</i> 주황 = 담당자 판단</span>'}</p>
      ${b3 && c.unsure?.n ? `<p class="sub-line" style="font-size:13px">자동 판정이 어려운 것 <b class="unsure-n">${Number(c.unsure.n)}</b>건은 위 숫자에 넣지 않고 따로 셉니다 <small>(자주 틀리는 점검 — 보고서 맨 아래 칸)</small></p>` : ''}
      ${!b3 && (c.terms || c.selfRefs || c.directives) ? `<p class="sub-line" style="font-size:13px">따로 본 것: ${[c.terms ? `<span title="바뀐 용어, 약칭, 조례↔규칙 숫자, 위원회 중복, 옛 중앙부처 이름">용어·충돌 ${c.terms}곳</span>` : '', c.directives ? (c.directives.error ? '훈령·예규 읽지 못함' : `훈령·예규 ${c.directives.count}건 중 손볼 곳 ${c.directives.places}곳`) : '', c.selfRefs ? `조례 안 인용 ${c.selfRefs}곳(참고)` : ''].filter(Boolean).join(' · ')} — 보고서 맨 아래</p>` : ''}
      ${c.partial || c.truncated ? callout(['법제처 자치법규 자료가 덜 들어왔을 수 있습니다 — 보고서 위쪽 안내를 보세요.'], '자료 안내') : ''}
      ${(c.fixable ?? (c.renamed || c.notFound)) ? `<div class="next"><button class="primary" id="makeFix">정비안 만들기</button><span class="hint">문구만 고치면 되는 ${c.fixable ? `최대 ${c.fixable}곳` : '곳'} → 한글 개정안 <small>바뀐 법령 이름, 약칭, 오기${c.fixable ? ' · 조문에 글자로 없는 곳은 사람 몫' : ''}</small></span></div>` : ''}`;
    setBusy(pollers.size > 0); // 진행 중인 작업이 있으면 새 단추도 꺼 둔다
    $('#makeFix')?.addEventListener('click', () => startJob('조례 정비안', { type: 'fix', params: { from: j.id } }));
    // 숫자 칸을 누르면 보고서의 그 칸을 펼친다
    if (b3 && r.report) sum.querySelectorAll('.b3 .stat').forEach((el, i) => {
      el.setAttribute('role', 'button'); el.tabIndex = 0; el.title = '누르면 아래 보고서에서 이 칸을 펼칩니다';
      const go = () => { setReport(`${r.report}#b${i + 1}`); $('#report').scrollIntoView({ block: 'start', behavior: smooth() }); };
      el.addEventListener('click', go);
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
    opinionLine(sum, j.id);
  } else if (j.type === 'fix') {
    const x = r.fix ?? {};
    sum.className = 'result-summary hero';
    const bulk = x.bulk ?? [];
    const review = bulk.reduce((n, b) => n + (b.review ?? 0), 0);
    sum.innerHTML = `${heroTiles([
      ...(bulk.length ? [{ label: '일괄개정안', value: bulk.length, unit: '개', tone: 'blue' }] : []),
      { label: '자치법규별 정비안', value: x.packages ?? 0, unit: '건' },
      { label: '확인할 곳', note: bulk.length && x.councilReview ? `일괄개정안 · 의회 소관 따로 ${x.councilReview}곳` : '', value: bulk.length ? review : x.review ?? 0, unit: bulk.length ? '곳' : '건', tone: (bulk.length ? review : x.review) || x.councilReview ? 'orange' : '' },
      { label: '사람이 고칠 인용', value: x.manual ?? 0, unit: '곳' }, // 보고서와 같은 이름(24차 D35)
      ...(x.failed ? [{ label: '만들지 못한 것', value: x.failed, unit: '건', tone: 'red' }] : []),
    ])}
      <p class="sub-line">${bulk.length ? `${bulk.map((b) => `${b.kind} ${b.count}건`).join(' · ')}을 한 번에 올리는 일괄개정안입니다. ` : ''}${x.council ? `의회 소관 ${x.council}건은 단체장 일괄개정안에서 빼고 따로 정비합니다(보고서 “의회 소관이라 따로 정비”). ` : ''}${(bulk.length ? review : x.review) ? '확인이 필요한 줄은 한글 파일에서도 노란색과 빨간 글씨로 표시했습니다.' : '모두 법제처 자료로 확인한 정비입니다.'}</p>
      <p class="sub-line"><button type="button" class="link" id="backToCheckup">‹ 건강검진 결과로 돌아가기</button></p>`;
    // 정비안을 만든 건강검진으로 — 예전 결과(from 없음)는 이 정비안보다 먼저 끝난 가장 최근 건강검진
    $('#backToCheckup')?.addEventListener('click', async () => {
      let from = r.from;
      // 새벽 검진으로 만든 정비안(알림판 ‘법이 바뀌었습니다’) — 저장된 검진 보고서를 새 창으로
      if (from === 'batch') { window.open(`/stats/report/${encodeURIComponent(status.home.org)}`, '_blank', 'noopener'); return; }
      const list = await fetch('/api/jobs').then((res) => res.json()).catch(() => null);
      const jobs = Array.isArray(list) ? list : list?.jobs ?? [];
      // 보관 기간이 지나거나 직접 지워 그 검진이 없으면 다른 날 검진을 대신 열지 않고 알린다(2026. 12. 24.)
      if (from && list && !jobs.some((k) => k.id === from)) { alert('이 정비안을 만든 건강검진 기록은 지워졌습니다. 건강검진을 다시 하면 지금 기준으로 볼 수 있습니다.'); return; }
      if (!from) {
        from = jobs.filter((k) => k.type === 'checkup' && k.status === 'done' && (k.started ?? 0) < (j.started ?? Infinity)).sort((a, b) => (b.started ?? 0) - (a.started ?? 0))[0]?.id;
      }
      if (from) openJob(from); else alert('정비안을 만든 건강검진 결과를 찾지 못했습니다. 작업 기록에서 여세요.');
    });
  } else if (j.type === 'delegation') {
    const items = r.delegation ?? [];
    // 분류 이름·셈은 보고서와 같게(24차 D25): 제정 필요(필수) / 제정·개정 검토(제정 검토+관련 조례) / 확인 / 해당 없음
    const n = (...v) => items.filter((x) => v.some((p) => x.verdict.startsWith(p))).length;
    const must = n('제정 필요');
    sum.className = `result-summary${must || n('제정 검토', '관련 조례') ? ' warn' : ''}`;
    sum.innerHTML = `${r.failed ? `<p class="alert"><b><i aria-hidden="true">!</i> 법제처 조회 ${r.failed}건 실패</b>그 항목의 판정은 확인 필요 — 보고서의 ⚠ 표시</p>` : ''}${items.length}건 — 제정 필요(필수) ${must}건 · 제정·개정 검토 ${n('제정 검토', '관련 조례')}건 · 확인 ${n('반영', '해당 조례 없음')}건 · 해당 없음 ${n('해당 없음')}건`;
  } else {
    // 확인할 것이 있으면 주황(완료 초록으로 묻히지 않게 — 24차 D18), 개정 요약은 한 줄(보고서 ‘요약’과 같은 글을 두 번 보이지 않게 — D46)
    const checks = r.checks ?? [];
    const warn = !!(r.warnings?.length || r.existing || checks.length);
    sum.className = `result-summary${r.noChange ? ' none' : warn ? ' warn' : ''}`;
    const line = j.type === 'amend' ? firstSentence(r.summary) : r.summary;
    sum.innerHTML = `${r.warnings?.length ? callout(r.warnings, '결재 전 확인 — 이대로 올리지 마세요') : ''}${r.noChange ? '고칠 조문이 없습니다 — ' : ''}${esc(line ?? '')}${r.existing ? `<ul><li>${esc(status.home.org)}에 ${r.existingSame ? '같은 이름의' : '비슷한'} 조례가 이미 있습니다: ${esc(r.existing.join(', '))}${r.existingSame ? ' — 새로 제정할 것이 아니라 개정·전부개정 대상입니다' : ''}</li></ul>` : ''}${checks.length ? `<ul class="checks">${checks.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${r.related ? `<ul><li>함께 고칠 곳 ${Number(r.related)}건 — 아래 보고서</li></ul>` : ''}${r.rejected?.length ? `<ul>${r.rejected.map((x) => `<li>거부된 지시: ${esc(x)}</li>`).join('')}</ul>` : ''}`;
  }
  renderDelegation(j.type === 'delegation' ? r.delegation ?? [] : null);
  $('#procedure').hidden = !r.procedure?.length;
  $('#procedure').innerHTML = r.procedure?.length ? `<b>이후 절차</b><ol>${r.procedure.map((s) => `<li class="${esc(s.need)}">${esc(s.title)}${s.need === 'must' ? '' : ` <small>${s.need === 'check' ? '해당 여부 확인' : '참고'}</small>`}</li>`).join('')}</ol><small>근거·산출물은 아래 보고서 “절차 안내”</small>` : '';
  // 정비안은 파일이 많다 — 위에는 일괄개정안만, 자치법규별 파일은 보고서에서
  const files = j.type === 'fix' ? (r.files ?? []).filter((f) => /일괄개정/.test(f.name)) : (r.files ?? []);
  // 단추에는 짧은 이름(제목에 이미 조례 이름이 있으니 “개정안·입법예고문”만), 전체 이름은 title로. 내려받는 파일 이름은 그대로
  // 한글 파일은 결과의 핵심이라 제목을 달고 눈에 띄는 단추로 (보기용 파일은 옆에 작게)
  const hwp = files.filter((f) => f.kind === 'hwpx'), other = files.filter((f) => f.kind !== 'hwpx');
  const hwpBtn = (f) => `<a class="dl-hwp" href="${esc(f.url)}" download title="${esc(f.name)}"><span class="dl-icon" aria-hidden="true">↓</span><span class="dl-name">${esc(fileLabel(j.type, f.name))}<small>한글(.hwpx)</small></span></a>`;
  // 정비안 일괄개정안은 조례(안·예고문) / 규칙(안·예고문) 두 줄로 — 3+1로 줄바뀜하던 것(24차 D35)
  const kindOf = (f) => (/\d+개_규칙_/.test(f.name) ? '규칙' : '조례');
  const hwpHtml = j.type === 'fix' ? ['조례', '규칙'].map((k) => hwp.filter((f) => kindOf(f) === k)).filter((g) => g.length).map((g) => `<div class="dl-group">${g.map(hwpBtn).join('')}</div>`).join('') : hwp.map(hwpBtn).join('');
  $('#downloads').innerHTML = (hwp.length ? `<p class="dl-title">한글 파일 내려받기 <span class="muted">— 내려받아 한글에서 열어 고쳐 쓰세요</span></p>` : '')
    + hwpHtml
    + other.map((f) => f.kind === 'xlsx' ? `<a href="${esc(f.url)}" download title="${esc(f.name)}"><span class="ext">엑셀</span>${esc(/부서별배정표/.test(f.name) ? '부서별 배정표 — 부서에 나눠 보낼 때' : fileLabel(j.type, f.name))}</a>` : `<a href="${esc(f.url)}" target="_blank" title="${esc(f.name)}"><span class="ext">보기</span>${esc(fileLabel(j.type, f.name))}</a>`).join('');
  // 의견 고르기 — 의견이 든 의견조회 결과에만
  const picks = j.type === 'review' && j.id ? r.opinions ?? [] : [];
  rvPickBase = picks.length ? j.id : null;
  $('#rvPick').hidden = !picks.length; $('#rvPickErr').hidden = true;
  $('#rvPickList').innerHTML = picks.map((b) => `${picks.length > 1 ? `<p style="margin:8px 0 2px"><b>${esc(b.title)}</b></p>` : ''}<ul class="rv-pick">${b.rows.map((x) => `<li><label><input type="checkbox" value="${esc(x.id)}"${x.off ? '' : ' checked'}> <span><b>${esc(x.label)}</b> ${esc(x.what)}<small>${esc(x.why)}</small></span></label></li>`).join('')}</ul>`).join('');
  // 이어서 고치기 — 다 만든 개정안에만. 다른 결과를 열면 적던 글을 비운다
  const more = j.type === 'amend' && j.status === 'done' && !!r.canContinue && !!j.id;
  if (moreBase !== j.id) $('#moreIntent').value = '';
  moreBase = more ? j.id : null;
  moreTitle = j.title ?? '개정안';
  $('#moreEdit').hidden = !more;
  $('#moreErr').hidden = true;
  // 뺄 지시 고르기 — 지금 개정안의 수정 지시마다 체크
  const list = more ? r.editList ?? [] : [];
  $('#moreDrop').innerHTML = list.map((x, i) => `<li><label><input type="checkbox" value="${i}"> ${esc(x)}</label></li>`).join('');
  $('#moreDropBox').hidden = !list.length; $('#moreDropBox').open = false;
  // 요청 기록 — 이어서 고친 개정안에만(첫 개정안은 위 요약과 같아 되풀이하지 않는다)
  const hist = more ? r.history ?? [] : [];
  $('#moreLog').hidden = hist.length < 2;
  $('#moreLog').innerHTML = hist.length < 2 ? '' : `<p class="more-h">요청 기록</p><ol>${hist.map((h, i) => `<li><span class="tag">${i + 1}차 요청</span><span class="ask">${esc(h.asked)}</span><span class="note">${esc(h.note)}</span></li>`).join('')}</ol>`;
  // 요청과 다르게 잡은 곳 — 그대로 두기는 이 브라우저에 기억, 되돌리기는 이어서 고치기 칸에 글을 넣는다
  const kept = devKept();
  const devs = (more ? r.deviations ?? [] : []).map((d, i) => ({ ...d, id: `${j.id}:${i}` })).filter((d) => !kept.has(d.id));
  $('#moreDev').hidden = !devs.length;
  const kindText = { branch: '요청한 자리를 고치고 가지번호로 새로 둠', elsewhere: '같은 조의 다른 자리를 고침', untouched: '요청한 자리를 고치지 않음' };
  $('#moreDev').innerHTML = devs.length ? `<p class="more-h warn">요청과 다르게 잡은 곳 ${devs.length}건</p>${devs.map((d) => `<div class="dev" data-dev="${esc(d.id)}">
    <p>요청: <b>${esc(d.asked)}</b></p>
    <p>이렇게 잡음: ${d.made.length ? `<b>${esc(d.made.join(', '))}</b> — ` : ''}${esc(kindText[d.kind] ?? '')}</p>
    ${d.why ? `<p class="sub">까닭: ${esc(d.why)}</p>` : ''}
    <p class="sub">근거: ${d.basis ? `${esc(d.basis.source)} — ${esc(d.basis.summary)}` : '<span class="ours">우리 판단</span> 법제처 책자에서 쪽까지 확인한 근거가 없습니다. 맞는지 확인하세요.'}</p>
    <p class="btns"><button type="button" data-dev-keep>그대로 두기</button><button type="button" data-dev-revert="${esc(d.revert)}">요청한 자리로 되돌리기</button></p></div>`).join('')}` : '';
  if (r.report) { setReport(r.report); $('#reportOpen').href = r.report; }
  $('.report-bar').hidden = !r.report; $('#report').hidden = !r.report;
  $('#result').hidden = false;
  loadHistory();
}

$('#moreRun').addEventListener('click', () => {
  const intent = $('#moreIntent').value.trim();
  const drop = [...document.querySelectorAll('#moreDrop input:checked')].map((x) => +x.value);
  if (!intent && !drop.length) { $('#moreErr').textContent = '고칠 것을 적거나 뺄 지시를 고르세요'; $('#moreErr').hidden = false; $('#moreIntent').focus(); return; }
  if (!intent && drop.length === document.querySelectorAll('#moreDrop input').length) { $('#moreErr').textContent = '지시를 모두 빼면 개정안이 남지 않습니다. 하나 이상 남기거나 새로 고칠 것을 적어 주세요.'; $('#moreErr').hidden = false; return; }
  if (!moreBase) return;
  startJob(`${moreTitle.replace(/ 개정(?: 이어서)?(?: — .*)?$/, '')} 개정안 이어서`, { type: 'amend', params: { base: moreBase, intent, drop } });
});
$('#moreIntent').addEventListener('input', () => { $('#moreErr').hidden = true; });
let rvPickBase = null;
$('#rvPickRun').addEventListener('click', () => {
  if (!rvPickBase) return;
  const boxes = [...document.querySelectorAll('#rvPickList input')], drop = boxes.filter((x) => !x.checked).map((x) => x.value);
  if (drop.length === boxes.length) { $('#rvPickErr').textContent = '넣을 의견을 하나 이상 골라 주세요. 의견이 없으면 회신하지 않습니다.'; $('#rvPickErr').hidden = false; return; }
  startJob('검토의견서 다시 만들기', { type: 'review', params: { base: rvPickBase, drop } });
});
$('#rvPickList').addEventListener('change', () => { $('#rvPickErr').hidden = true; });
$('#moreDrop').addEventListener('change', () => { $('#moreErr').hidden = true; });
$('#moreDev').addEventListener('click', (e) => {
  const box = e.target.closest('[data-dev]');
  if (!box) return;
  if (e.target.closest('[data-dev-keep]')) {
    const kept = devKept();
    kept.add(box.dataset.dev);
    try { localStorage.setItem('devKept', JSON.stringify([...kept].slice(-200))); } catch { /* 저장 못 하는 브라우저는 이번 화면에서만 */ }
    box.remove();
    if (!$('#moreDev .dev')) $('#moreDev').hidden = true;
  }
  const rv = e.target.closest('[data-dev-revert]');
  if (rv) {
    const t = $('#moreIntent');
    t.value = [t.value.trim(), rv.dataset.devRevert].filter(Boolean).join('\n');
    t.focus();
    $('#moreErr').hidden = true;
  }
});

$('#report').addEventListener('load', () => { $('#reportLoading').hidden = true; });

/** 내려받기 단추 이름 — 한 건짜리 작업(개정·제정·정비안)은 종류만, 여러 의안이 섞이는 의견조회는 전체 이름 */
function fileLabel(type, name) {
  const base = name.replace(/\.[a-z]+$/i, '').replace(/_/g, ' ');
  // 검토의견서: 파일 이름(“[검토의견] … 대전광역시 ○○과”) 대신 종류 + 법안 이름 — 담당자 자리표시가 단추에 찍히지 않게(24차 D10)
  if (type === 'review' && /^\[검토의견\]/.test(base)) {
    const law = base.replace(/^\[검토의견\]\s*/, '').split(` ${status?.home?.org ?? '\u0000'}`)[0].trim();
    return `검토의견서 · ${law}`;
  }
  if (!['amend', 'enact', 'fix'].includes(type)) return base;
  const check = /검토필요$/.test(base), plain = base.replace(/[ _]?검토필요$/, ''), notice = /입법예고$/.test(plain), tail = check ? ' (확인할 것)' : '';
  const bulk = base.match(/(\d+)개 (조례|규칙) 일괄개정(?:조례|규칙)안/);
  if (bulk) return notice ? `입법예고문 (${bulk[2]})${tail}` : `일괄개정${bulk[2]}안 · ${bulk[2]} ${bulk[1]}개${tail}`;
  if (notice) return `입법예고문${tail}`;
  if (type === 'enact' && (check || /(조례|규칙)안$/.test(plain))) return `제정안${tail}`;
  if (check || /일부개정(조례|규칙)안$/.test(plain)) return `개정안${tail}`;
  return base;
}

/* ── 기록: 지난 작업 다시 보기 ──────────────────────── */
const TYPE_LABEL = { review: '의견조회', amend: '개정', enact: '제정', delegation: '위임사항', checkup: '건강검진', fix: '정비안', selfcheck: '자가진단', inspect: '초안 검사' };
// 자가진단(조례 전체)·초안 검사는 서버에서 제정(enact) 작업으로 돌지만 기록에는 제 이름으로 (서버가 붙이는 제목 꼴로 가린다)
const kindOf = (j) => (j.type !== 'enact' ? j.type : /위임조례 자가진단/.test(j.title ?? '') ? 'selfcheck' : /초안 검사/.test(j.title ?? '') ? 'inspect' : 'enact');
const when = (t) => { const d = new Date(t); return `${d.getMonth() + 1}. ${d.getDate()}. ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
async function loadHistory(ev) {
  // 찾기ㆍ종류 거르기는 받아 둔 목록에서 — 한 글자마다 서버에 일곱 번씩 묻던 것(2026. 12. 25.)
  const held = /^(?:input|change)$/.test(ev?.type ?? '') ? loadHistory.got : null;
  if (!held) {
    loadChanges(); // 검진이 끝났거나 기관을 바꿨으면 ‘바뀐 것’도 다시
    loadWatch(); // 법령 개정 감시도(저장된 파일만 읽음)
    loadPre(); // 예고 중인 상위법도(새벽에 계산해 둔 것)
    loadMandatory(); // 필수 자치법규 마련현황(저장본, 하루 한 번만 법제처)
  }
  const seq = loadHistory.seq = (loadHistory.seq ?? 0) + 1;
  const got = held ?? await fetch('/api/jobs').then((r) => r.json()).catch(() => null);
  if (seq !== loadHistory.seq) return;
  loadHistory.got = got;
  const list = Array.isArray(got) ? got : [];
  const lost = '기록을 불러오지 못했습니다. 서버가 켜져 있는지 확인하고 다시 여세요.';
  const q = $('#histQ').value.trim();
  const type = $('#histType').value;
  const rows = list.filter((j) => (!type || kindOf(j) === type) && (!q || (j.title ?? '').includes(q)));
  $('#histCount').textContent = `${rows.length}건`;
  $('#histKeep').hidden = !list.some((j) => j.expires);
  // 알림판의 “최근 작업” — 최근 여섯 건을 표로 (나머지는 ‘모두 보기’ = 작업 기록). 없으면 빈 줄 안내
  const recent = list.slice(0, 6);
  $('#hbRcCount').textContent = list.length ? `전체 ${list.length}건` : '';
  $('#recentAll').hidden = !list.length;
  showLastCheckup(list);
  const ST = { done: ['ok', '완료'], running: ['run', '진행 중'], error: ['fix', '실패'] };
  $('#recentList').innerHTML = recent.length ? recent.map((j) => `<tr><td class="c"><span class="kind ${esc(j.type)}">${esc(TYPE_LABEL[kindOf(j)] ?? j.type)}</span></td><td><button type="button" class="recent-item" data-id="${esc(j.id)}"><span class="r-title">${esc(j.title ?? j.id)}</span></button></td><td class="c r-when">${esc(when(j.started))}</td><td class="c"><span class="st ${(ST[j.status] ?? ST.error)[0]}">${(ST[j.status] ?? ST.error)[1]}</span></td></tr>`).join('')
    : `<tr><td colspan="4" class="empty">${got ? '아직 작업 기록이 없습니다. 업무를 시작하면 여기에 쌓입니다.' : lost}</td></tr>`;
  $('#history').innerHTML = rows.length ? rows.map((j) => `<li>
      <button type="button" class="hist-open" data-id="${esc(j.id)}"><span class="kind ${esc(j.type)}">${esc(TYPE_LABEL[kindOf(j)] ?? j.type)}</span><span class="h-title">${esc(j.title ?? j.id)}</span>
      <span class="h-meta">${esc(when(j.started))} · ${j.status === 'done' ? (j.files ? `파일 ${j.files}개` : '보고서') : j.status === 'running' ? '진행 중' : '실패'}${AI_USED[j.ai] ? ` · ${AI_USED[j.ai]}` : ''}${leftDays(j)}</span></button>
      <button type="button" class="hist-del" data-id="${esc(j.id)}" aria-label="지우기" title="기록과 결과 파일 지우기">×</button></li>`).join('')
    : `<li class="muted empty">${!got ? lost : list.length ? '찾는 기록이 없습니다. 낱말이나 종류를 바꿔 보세요.' : '아직 기록이 없습니다. 작업을 하면 여기에 쌓입니다.'}</li>`;
}
// 보관 기간이 14일 안으로 남은 작업에 지울 날을 알린다(src/keep.js)
function leftDays(j) {
  if (!j.expires) return '';
  const d = Math.ceil((j.expires - Date.now()) / 86400_000);
  return d > 14 ? '' : ` · <b>${d > 0 ? `${d}일 뒤 지워짐` : '곧 지워짐'}</b>`;
}
$('#history').addEventListener('click', async (e) => {
  const open = e.target.closest('.hist-open'), del = e.target.closest('.hist-del');
  if (del) {
    if (!confirm('이 작업의 기록과 결과 파일(한글 파일과 보고서)을 지울까요?')) return;
    const r = await fetch(`/api/jobs/${del.dataset.id}`, { method: 'DELETE', headers: { 'x-admin-token': adToken() ?? adMem ?? '' } }).then((x) => x.json()).catch(() => ({ error: '서버에 연결하지 못해 지우지 못했습니다. 잠시 뒤 다시 해 보세요.' }));
    if (r.error) alert(r.error);
    else {
      if (del.dataset.id === resultId) dropResult();
      rememberWork({ jobs: Object.fromEntries(Object.entries(work.jobs ?? {}).filter(([, v]) => v !== del.dataset.id)) });
    }
    const dels = () => [...(globalThis.document?.querySelectorAll('.hist-del') ?? [])], at = dels().indexOf(del);
    await loadHistory();
    if (at >= 0) (dels()[Math.min(at, dels().length - 1)] ?? $('#histQ')).focus(); // 지운 자리의 다음 기록으로
    return;
  }
  if (!open) return;
  openJob(open.dataset.id);
});
// 줄 어디를 눌러도 열린다(줄 전체에 올림 표시가 있으니) — 키보드는 제목 단추로
$('#recentList').addEventListener('click', (e) => { const b = e.target.closest('.recent-item') ?? e.target.closest('tr')?.querySelector('.recent-item'); if (b) openJob(b.dataset.id); });
// ‘모두 보기’ — 위 시계 단추(작업 기록)와 같은 곳
$('#recentAll').addEventListener('click', () => { document.querySelector('.tab[data-tab="history"]')?.click(); window.scrollTo(0, 0); });
$('#histQ').addEventListener('input', loadHistory);
$('#histType').addEventListener('change', loadHistory);
$$('.tab[data-tab=history]').forEach((t) => t.addEventListener('click', loadHistory));

// 기관을 안 뒤에 기록을 읽는다(처음 화면의 지난 검진 숫자는 우리 기관 것만). 새로고침해도 진행 중인 작업을 놓치지 않게 — 끝나면 알림
/* ── 전국 현황 ─────────────────────────────────────── */
// 건강검진한 지자체(기관마다 최근 검진 하나)를 모은 숫자 — 서버가 저장된 결과로 셈 (/api/stats)
let stats = null, stPick = null, stAll = false; // stAll: 막대를 모두 보일지 (많으면 위 20곳만)
// 전국 현황의 고쳐야 할 곳·확인할 곳은 법령 인용 오류만 센 것 — 건강검진 보고서의 ‘고쳐야 할 것’(위임 공백·옛 부처 이름 등 합산)과 기준이 달라 이름에 밝힌다(전반검토3 안티그래비티 15)
const METRIC = {
  per100: { label: '자치법규 100건당 고쳐야 할 곳(법령 인용 오류)', unit: '곳', fmt: (v) => v.toFixed(1) },
  high: { label: '고쳐야 할 곳(법령 인용 오류)', unit: '곳', fmt: String },
  medium: { label: '확인할 곳(법령 인용 오류)', unit: '곳', fmt: String },
  gapsMust: { label: '위임 공백(의무) 후보', unit: '건', fmt: String },
  gapsAsk: { label: '위임 공백 중 확인할 것(우리 지역 해당, 다른 조례에 맡김, 다른 이름 후보)', unit: '건', fmt: String },
};
const shortOrg = (o) => o.replace(/^(서울특별시|부산광역시|대구광역시|인천광역시|광주광역시|대전광역시|울산광역시|경기도|강원특별자치도|충청북도|충청남도|전북특별자치도|전라남도|전남광주통합특별시|경상북도|경상남도|제주특별자치도) (?=\S)/, '');
const isHome = (org) => status?.home?.org === org;
/** 막대 한 줄: 이름 · 막대(최댓값 기준 길이) · 값. 우리 기관은 진한 색 + “우리 기관” */
const barRow = ({ name, sub = '', value, max, label, title = '', mine = false, attrs = '', more = null, button = false, tone = '', pill = '' }) => `<li class="bar-row${mine ? ' mine' : ''}${tone ? ` ${tone}` : ''}"${title ? ` title="${esc(title)}"` : ''} ${attrs}>
  <span class="bar-name">${button ? `<button type="button" class="bar-btn" aria-label="${esc(`${name}${mine ? ' (우리 기관)' : ''}${pill ? ` (${pill})` : ''} ${label}`)}">` : ''}${esc(name)}${mine ? ' <em>우리 기관</em>' : ''}${pill ? ` <em class="pill">${esc(pill)}</em>` : ''}${sub ? `<small>${esc(sub)}</small>` : ''}${button ? '</button>' : ''}${more ? `<details class="bar-more"><summary>지자체 ${more.length}곳 보기</summary>${esc(more.join(', '))}</details>` : ''}</span>
  <span class="bar-track"><span class="bar-fill" style="width:${max ? Math.max(2, (value / max) * 100) : 0}%"></span></span>
  <span class="bar-val">${esc(label)}</span></li>`;

/* ── 필수 자치법규 마련현황(법제처 집계) — 알림판 칸. 서버는 저장본을 주고 하루 한 번만 법제처에서 받는다(src/law/mandatory.js) ── */
let mandPlace = '', mandTimer = null, mandTry = 0;
async function loadMandatory(post = false) {
  const org = status?.home?.org, place = mandPlace;
  const q = mandPlace ? `?place=${encodeURIComponent(mandPlace)}` : '';
  if (post) { $('#hbMandRe').disabled = true; $('#hbMandWhen').textContent = '법제처에서 받는 중입니다'; }
  const r = await fetch('/api/mandatory' + q, post ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' } : {}).then((x) => x.json()).catch((e) => ({ error: `서버 응답 없음 (${e.message})` }));
  $('#hbMandRe').disabled = false;
  if (org !== status?.home?.org || place !== mandPlace) return; // 받는 사이 볼 곳이나 기관을 바꿨으면 버린다
  // 처음 받는 중이면 15초마다 몇 번만 다시 묻는다
  if (r.fetching && !r.view && !mandTimer && mandTry++ < 6) mandTimer = setTimeout(() => { mandTimer = null; loadMandatory(); }, 15000);
  renderMandatory(r);
}
function renderMandatory(r) {
  const v = r?.view;
  const sel = $('#hbMandPlace');
  $('#hbMandList').hidden = true; $('#hbMandFoot').hidden = !v;
  if (!v) {
    $('#hbMandWhen').textContent = '법제처';
    sel.hidden = true;
    $('#hbMandSum').innerHTML = r?.error ? `<span class="r">${esc(r.error)}</span>` : r?.fetching ? '법제처에서 받는 중입니다. 잠시 뒤 보입니다.' : '아직 받은 자료가 없습니다. ‘다시 받기’를 눌러 주세요.';
    return;
  }
  $('#hbMandWhen').textContent = `${upDot(v.fetchedDay)} 법제처에서 받음`;
  // 시·도 본청과 소속 시·군·구를 고른다(기본은 우리 기관)
  sel.innerHTML = v.places.map((p) => `<option value="${esc(p.place)}"${p.place === v.place ? ' selected' : ''}>${esc(p.place === '본청' ? `${v.sidoName} 본청` : p.place)}</option>`).join('');
  sel.hidden = v.places.length < 2;
  const p = v.pickSummary;
  const name = p.place === '본청' ? `${v.sidoName} 본청` : `${v.sidoName} ${p.place}`;
  $('#hbMandSum').innerHTML = `<b>${esc(name)}</b> <span class="mand-rate">${p.rate.toFixed(1)}%</span> <span>(${p.total.toLocaleString()}건 중 ${p.done.toLocaleString()}건 마련)</span>`
    + (p.missing ? ` <span class="r">미마련 ${p.missing}건</span>` : ' <span class="g">미마련 없음</span>')
    + (r.error ? `<small class="r">${esc(r.error)} 저장해 둔 것을 보여 줍니다.</small>` : '')
    // 전남광주 본청처럼 표만 보면 오해할 수 있는 곳 — 법제처 옛 표 주소를 함께(src/law/mandatory.js SIDO_NOTE)
    + (v.note ? `<small class="wl-note">${esc(v.note.text)} ${v.note.old.map((o) => `<a href="${esc(o.page)}" target="_blank" rel="noopener">${esc(o.name)} ↗</a>`).join(' ')}</small>` : '');
  if (v.missing.length) {
    $('#hbMandList').hidden = false;
    $('#hbMandList').innerHTML = `<details class="chg-fold"><summary>미마련 목록<b>${v.missing.length}건</b><small>${v.merged ? `같은 조문 ${v.merged}건은 묶음 · ` : ''}자세히</small></summary>`
      + `<div class="hb-scroll"><table class="hb-grid mand-grid"><thead><tr><th scope="col">법령</th><th scope="col" class="w-at">조문</th><th scope="col" class="w-day">법령 시행일</th><th scope="col" class="w-act">동작</th></tr></thead><tbody>`
      + v.missing.map((x) => `<tr><td title="「${esc(x.law)}」">「${esc(x.law)}」</td><td title="${esc(x.at)}${x.title ? `(${esc(x.title)})` : ''}">${esc(x.at)}${x.title ? ` <small>${esc(x.title)}</small>` : ''}</td><td class="c">${esc(upDot(x.lawEffective))}</td><td class="c">${kitBtn(x.law, x.at)}</td></tr>`).join('')
      + `</tbody></table></div>${v.merged ? `<p class="wl-note">같은 법령 조문이 두 번 적힌 ${v.merged}건은 한 줄로 보였습니다.</p>` : ''}</details>`;
  }
  $('#hbMandFoot').innerHTML = `출처: <a href="${esc(v.source.page)}" target="_blank" rel="noopener">법제처 국가법령정보센터 ↗</a>. 문의: ${esc(v.source.contact.replace(/^법제처\s*/, ''))}. 법제처 집계라 우리 건강검진의 위임 공백과 다를 수 있습니다.`;
}
$('#hbMandRe').addEventListener('click', () => loadMandatory(true));
$('#hbMandPlace').addEventListener('change', (e) => { mandPlace = e.target.value; loadMandatory(); });

async function loadStats() {
  const seq = loadStats.seq = (loadStats.seq ?? 0) + 1;
  const got = await fetch('/api/stats').then((r) => r.json()).catch(() => null);
  if (seq !== loadStats.seq) return;
  stats = got;
  const t = stats?.total;
  // 알림판 ‘전국 현황’ 칸 — 검진한 지자체 수·100건당 평균·우리 기관 값과 순위(자료 부족 곳은 순위에서 뺌)
  $('#statsStat').hidden = !t?.orgs;
  $('#hbStEmpty').hidden = !!t?.orgs;
  $('#hbStRank').hidden = true;
  if (t?.orgs) {
    const mine = stats.orgs.find((o) => isHome(o.org));
    const ranked = stats.orgs.filter((o) => !o.partial);
    $('#statsStat').innerHTML = `<div><span>검진한 지자체</span><b>${t.orgs.toLocaleString()}</b><small>곳</small></div><div><span>100건당 평균</span><b>${t.per100.toFixed(1)}</b><small>곳</small></div><div><span>우리 기관 100건당</span>${mine ? `<b>${mine.per100.toFixed(1)}</b><small>곳</small>` : '<b class="none">—</b>'}</div>`;
    $('#hbStRank').hidden = false;
    $('#hbStRank').innerHTML = !mine ? '<b>우리 기관</b><span>아직 검진 결과가 없어 비교에 들어가지 않았습니다</span>'
      : mine.partial ? '<b>우리 기관</b><span>법제처 자료가 덜 들어와 순위에서는 뺐습니다</span>'
      : `<b>우리 기관</b><span>자료 있는 ${ranked.length}곳 가운데 고쳐야 할 곳이 적은 순으로 ${1 + ranked.filter((x) => x.per100 < mine.per100).length}번째입니다(자치법규 100건당 기준).</span>`;
  }
  if ($('[data-panel=stats]').hidden) return;
  $('#stEmpty').hidden = !!t?.orgs;
  $('#stBody').hidden = !t?.orgs;
  if (!t?.orgs) return;
  // 법제처 자료 날짜: 지자체마다 주로 쓴 날 가운데 가장 많은 날, 섞인 날은 범위로 따로
  const dates = [...new Set(stats.orgs.flatMap((o) => [o.dataFrom ?? o.date, o.dataTo ?? o.date]))].sort();
  const mains = stats.orgs.map((o) => o.dataMain ?? o.date);
  const mainDay = [...new Set(mains)].sort((a, b) => mains.filter((x) => x === b).length - mains.filter((x) => x === a).length)[0];
  // 핵심만: 몇 곳의 결과인지(자료 날짜는 한 번), 100건당 비교, 이 PC의 저장본 검진은 표에 안 넣음
  $('#stLead').textContent = `지자체 ${t.orgs}곳의 최근 검진 결과를 자치법규 100건당 수로 비교합니다. 법제처 자료 ${upDot(mainDay)} 기준${dates[0] !== dates.at(-1) ? `(일부 ${upDot(dates[0])} ~ ${upDot(dates.at(-1))})` : ''}입니다.${stats.offline ? ` 저장본으로 한 ${stats.offlineOrgs?.length ? stats.offlineOrgs.join(', ') : `${stats.offline}곳`} 검진은 뺐습니다(작업 기록에 있음).` : ''}`;
  $('#stLead').title = `자치법규 수가 달라 100건당으로 비교합니다.${stats.offline ? ' 이 PC에서 저장본으로 한 검진은 자료 날짜가 달라 표에 넣지 않았습니다.' : ''}`;
  $('#stTiles').innerHTML = heroTiles([
    { label: '검진한 지자체', value: t.orgs, unit: '곳', tone: 'blue' },
    { label: '살펴본 자치법규', value: t.ordinances.toLocaleString(), unit: '건' },
    { label: '고쳐야 할 곳', value: t.high.toLocaleString(), unit: '곳', tone: 'red', note: '법령 인용 오류만 — 보고서의 ‘고쳐야 할 것’과 기준이 다름' },
    { label: '100건당 평균', value: t.per100.toFixed(1), unit: '곳', note: t.partial ? `자료 부족 ${t.partial}곳 제외` : '' },
  ]);
  sidoOptions();
  renderOrgBars();
  // 여러 지자체가 함께 놓친 제명 변경 · 찾을 수 없는 법령: 막대 = 그 문제가 있는 지자체 수
  const lawRows = (list, el, name) => {
    $(el).innerHTML = list.length ? list.map((x) => barRow({ ...name(x), value: x.orgs, max: t.orgs, label: `지자체 ${x.orgs}곳`, more: x.list })).join('')
      : '<li class="muted empty">아직 없습니다</li>';
  };
  lawRows(stats.renamed, '#stRenamed', (x) => ({ name: `「${x.from}」`, sub: `→ 「${x.to}」 · ${x.places.toLocaleString()}곳 인용` }));
  lawRows(stats.notFound, '#stNotFound', (x) => ({ name: `「${x.law}」`, sub: `${x.places.toLocaleString()}곳 인용` }));
  const maxType = Math.max(...stats.types.map((x) => x.places), 1);
  // 막대 색은 보고서와 같게 — 고칠 것 빨강, 확인할 것 주황(24차 D33)
  $('#stTypes').innerHTML = stats.types.map((x) => barRow({ name: x.title, sub: x.level === 'high' ? '고쳐야 할 곳' : '확인할 곳', value: x.places, max: maxType, label: `${x.places.toLocaleString()}곳`, title: `${x.orgs}개 지자체`, tone: x.level === 'high' ? 'red' : 'orange' })).join('');
}

function sidoOptions() {
  const sel = $('#stSido'), keep = sel.value, lv = $('#stLevel').value;
  const n = (sido) => stats.orgs.filter((o) => o.sido === sido && (!lv || o.level === lv)).length;
  sel.innerHTML = '<option value="">전체 시·도</option>' + stats.bySido.map((s) => `<option value="${esc(s.sido)}">${esc(s.sido)} (${n(s.sido)}곳)</option>`).join('');
  sel.value = stats.bySido.some((s) => s.sido === keep) ? keep : '';
}
function renderOrgBars() {
  const m = $('#stMetric').value, M = METRIC[m];
  const lv = $('#stLevel').value;
  // 법제처 자료가 덜 들어온 곳은 100건당 값이 부풀 수 있어 순위 아래로 — 회색 막대에 “자료 부족”(24차 D26)
  const rows = stats.orgs.filter((o) => (!$('#stSido').value || o.sido === $('#stSido').value) && (!lv || o.level === lv))
    .sort((a, b) => (m === 'per100' ? (a.partial ? 1 : 0) - (b.partial ? 1 : 0) : 0) || (b[m] ?? 0) - (a[m] ?? 0));
  const max = Math.max(...rows.map((o) => o[m] ?? 0), 1);
  // 평균은 지금 보이는 묶음 기준 (100건당 = 고칠 곳 합 ÷ 자치법규 합)
  const full = rows.filter((o) => !o.partial), sumOrd = full.reduce((n, o) => n + o.ordinances, 0);
  const avg = m === 'per100' && sumOrd ? Math.round((full.reduce((n, o) => n + o.high, 0) / sumOrd) * 1000) / 10 : null;
  // 많으면 위 20곳만 — 우리 기관·고른 곳은 늘 보이게 끝에 붙인다
  const many = rows.length > 25 && !stAll;
  const shown = many ? [...rows.slice(0, 20), ...rows.slice(20).filter((o) => isHome(o.org) || o.org === stPick)] : rows;
  $('#stMore').hidden = rows.length <= 25;
  $('#stMore').textContent = stAll ? '위 20곳만 보기' : `${rows.length}곳 모두 보기`;
  const partialN = rows.filter((o) => o.partial).length;
  $('#stMetricNote').textContent = `${M.label}${avg != null ? ` — 평균 ${avg.toFixed(1)}곳` : ''}${m === 'per100' && partialN ? ` (자료 부족 ${partialN}곳은 평균에서 빼고 아래에 둠)` : ''}. 막대를 누르면 그 지자체를 자세히 봅니다.`;
  // 위 20곳 밖에서 끝에 붙인 곳(우리 기관·고른 곳)은 21위처럼 보이지 않게 — 사이에 ‘⋯’, 이름 밑에 실제 순위(같은 값은 같은 순위)
  // 100건당은 자료 부족 곳을 맨 아래로 보내므로 순위도 자료 있는 곳끼리 — 자료 부족 곳에는 순위를 달지 않는다(27차 3-1)
  const ranked = m === 'per100' ? rows.filter((x) => !x.partial) : rows;
  const rankOf = (o) => 1 + ranked.filter((x) => (x[m] ?? 0) > (o[m] ?? 0)).length;
  const rankText = (o) => (m === 'per100' && o.partial ? '' : `${ranked.length !== rows.length ? '자료 있는 ' : ''}${ranked.length}곳 중 ${rankOf(o)}번째로 많음`);
  $('#stOrgs').innerHTML = shown.map((o, i) => (many && i === 20 ? '<li class="bar-gap" aria-hidden="true">⋯</li>' : '') + barRow({
    name: shortOrg(o.org), sub: [o.org !== shortOrg(o.org) ? o.sido : '', many && i >= 20 ? rankText(o) : ''].filter(Boolean).join(' · '), value: o[m] ?? 0, max, label: `${M.fmt(o[m] ?? 0)}${M.unit}`,
    pill: o.partial ? '자료 부족' : '', tone: o.partial ? 'partial' : '',
    title: `${o.org} · 자치법규 ${o.ordinances.toLocaleString()}건${kindsText(o.kinds) ? `(${kindsText(o.kinds)})` : ''} · 고칠 곳 ${o.high.toLocaleString()} · 확인 ${o.medium.toLocaleString()} · ${upDot(o.date)} 검진${o.partial ? ' · 법제처 자료가 덜 들어와 평균에서 뺌' : ''}`, mine: isHome(o.org),
    attrs: `data-org="${esc(o.org)}"`, button: true,
  })).join('');
  $('#stTable').innerHTML = `<tr><th>지자체</th><th>검진일</th><th>자치법규</th><th>고쳐야 할 곳(법령 인용 오류)</th><th>100건당</th><th>확인할 곳(법령 인용 오류)</th><th>위임 공백(의무, 확인할 것, 참고)</th></tr>`
    + rows.map((o) => `<tr><td>${esc(o.org)}${o.partial ? ' <small>(자료 부족)</small>' : ''}</td><td>${esc(upDot(o.date))}</td><td>${o.ordinances.toLocaleString()}</td><td>${o.high.toLocaleString()}</td><td>${o.per100.toFixed(1)}</td><td>${o.medium}</td><td>${gapSeen(o)}(${o.gapsMust ?? 0}·${o.gapsAsk ?? 0}·${o.gapsRest ?? 0})${gapOpt(o) ? ` · 나중에 ${gapOpt(o)}` : ''}</td></tr>`).join('');
  if (stPick && !rows.some((o) => o.org === stPick)) stPick = null;
  renderOrgDetail();
}

/** 고른 지자체 한 곳: 숫자 칸 + 문제 종류 + 보고서 */
function renderOrgDetail() {
  const box = $('#stDetail');
  const o = stats.orgs.find((x) => x.org === stPick);
  $$('#stOrgs .bar-row').forEach((r) => r.classList.toggle('on', r.dataset.org === stPick));
  box.hidden = !o;
  if (!o) return;
  const types = stats.types.map((x) => ({ ...x, n: o.byType?.[x.type] ?? 0 })).filter((x) => x.n);
  const maxN = Math.max(...types.map((x) => x.n), 1);
  box.innerHTML = `<div class="od-head"><b>${esc(o.org)}</b><span class="muted">${esc(upDot(o.date))} 검진</span>
      ${o.report ? `<a class="od-open" href="${esc(o.report)}" target="_blank" rel="noopener">보고서 열기 ↗</a>` : ''}
      <button type="button" class="od-close" aria-label="닫기">×</button></div>
    ${heroTiles([
      { label: '자치법규', value: o.ordinances, unit: '건' },
      { label: '고쳐야 할 곳', value: o.high, unit: '곳', tone: 'red' },
      { label: '확인할 곳', value: o.medium, unit: '곳', tone: o.medium ? 'orange' : '' },
      { label: `100건당 (평균 ${stats.total.per100.toFixed(1)})`, value: o.per100.toFixed(1), unit: '곳' },
    ])}
    <ol class="bars compact">${types.map((x) => barRow({ name: x.title, value: x.n, max: maxN, label: `${x.n}곳` })).join('')}</ol>
    ${o.partial ? '<p class="muted">이 지자체는 법제처 자치법규 자료가 덜 들어왔을 수 있습니다.</p>' : ''}`;
  box.querySelector('.od-close').onclick = () => { stPick = null; renderOrgDetail(); };
}
const pickOrg = (e) => {
  const r = e.target.closest('.bar-row[data-org]');
  if (!r) return;
  stPick = stPick === r.dataset.org ? null : r.dataset.org;
  renderOrgDetail();
  if (stPick) $('#stDetail').scrollIntoView({ behavior: smooth(), block: 'nearest' });
};
$('#stOrgs').addEventListener('click', pickOrg);
$('#stMetric').addEventListener('change', renderOrgBars);
$('#stSido').addEventListener('change', renderOrgBars);
$('#stLevel').addEventListener('change', () => { sidoOptions(); renderOrgBars(); });
$('#stMore').addEventListener('click', () => { stAll = !stAll; renderOrgBars(); });

/* ── 기관 설정 (법제 담당자) ─────────────────────────
   보기는 누구나 — 고치기는 관리자 암호를 맞힌 사람만 (열쇠는 이 탭에만 두고 닫으면 사라짐) */
const AD_KEY = 'adminToken';
const adToken = () => { try { return sessionStorage.getItem(AD_KEY); } catch { return null; } };
const adSetToken = (t) => { try { t ? sessionStorage.setItem(AD_KEY, t) : sessionStorage.removeItem(AD_KEY); } catch { /* 저장 못 해도 이번 화면에서는 동작 */ } };
let adMem = null; // sessionStorage를 못 쓰는 환경용
async function adApi(p, body) {
  const r = await fetch(p, body === undefined ? { headers: { 'x-admin-token': adToken() ?? adMem ?? '' } }
    : { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-token': adToken() ?? adMem ?? '' }, body: JSON.stringify(body) }).catch(() => null);
  if (!r) return { ok: false, error: '서버에 연결하지 못했습니다. 잠시 뒤 다시 해 보세요.' };
  const j = await r.json().catch(() => ({ error: `서버 응답을 읽지 못했습니다 (${r.status})` }));
  if (r.status === 401 && p !== '/api/admin/login') { adSetToken(null); adMem = null; $('#adminPanel').hidden = true; $('#adminLogin').hidden = false; }
  // 저장에 성공하면 고치던 표시를 지운다 (다시 그려 서버 값을 보이게) — 연결 시험은 저장이 아니다
  if (body !== undefined && r.ok && !j.error && !/login|logout|llm-test|depts/.test(p)) adDirty = false;
  return { ok: r.ok && !j.error, ...j };
}
const adWhen = (iso) => { const d = new Date(iso); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}. ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

async function loadAdmin() {
  const a = await fetch('/api/admin').then((r) => r.json()).catch(() => null);
  if (!a) return;
  const proc = a.procedure ? `${a.procedure.source} — ${a.procedure.stages}단계, 심의회 ${a.procedure.rows}차례${a.procedure.edited ? ' (화면에서 고침)' : ''}` : '없음 — 법률에 따른 일반 절차로 안내';
  $('#adminSummary').innerHTML = `
    <dt>우리 기관</dt><dd><b>${esc(a.org)}</b> · ${a.single ? '이 서버는 이 기관만 씀(단독 설치)' : '여러 기관이 함께 쓰는 서버'}</dd>
    <dt>관리자 암호</dt><dd>${a.hasOrgKey ? '발급됨 — 이 기관 법제 담당자가 고칠 수 있음' : '아직 없음 — 서비스 운영자가 발급'}</dd>
    <dt>법제심사 부서</dt><dd>${esc(a.legalReviewer ?? '기관 규정에서 찾은 부서')}</dd>
    <dt>공고번호 앞부분</dt><dd>${esc(a.noticeHead ?? '기본값')}</dd>
    <dt>절차와 심의회 일정</dt><dd>${esc(proc)}</dd>
    <dt>AI 모델</dt><dd>${a.aiOff ? `<b>서버 AI 꺼짐</b> — ${byokOff() ? '내 AI 키도 받지 않음(.env BYOK=off), 예시만 됨' : '자기 키를 연결한 사람만 AI 기능을 씀'}${a.aiOff === 'env' ? ' (.env AI_MODE=off)' : ''}` : a.llm ? esc(`${a.llm.provider === 'openai' ? 'OpenAI 호환' : 'Claude'} · ${a.llm.model || '기본 모델'}`) : '서버 .env 설정'}</dd>
    ${a.updated ? `<dt>이 기관 마지막 수정</dt><dd>${esc(adWhen(a.updated.at))} · ${esc(a.updated.who)} · ${esc(a.updated.what)}</dd>` : ''}`;
  $('#adminOff').hidden = a.enabled;
  $('#adOtp').hidden = !a.otp;
  const open = a.enabled && !!(adToken() ?? adMem);
  $('#adminLogin').hidden = !a.enabled || open;
  // 고치던 내용이 있으면 다른 화면에 갔다 와도 폼을 다시 그리지 않는다 (요약만 새로)
  if (open && !adDirty) await adOpen(a); else if (!open) $('#adminPanel').hidden = true;
}

$('#adminLogin').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#adLoginMsg').textContent = '';
  const r = await adApi('/api/admin/login', { key: $('#adKey').value, who: $('#adWho').value, otp: $('#adOtp').value });
  $('#adKey').value = ''; $('#adOtp').value = '';
  if (!r.ok) { $('#adLoginMsg').textContent = r.error; return; }
  adSetToken(r.token); adMem = r.token;
  await loadAdmin();
  $('#adLogout').focus(); // 암호 칸이 사라지며 초점이 문서 맨 위로 가지 않게
});
$('#adLogout').addEventListener('click', async () => { await adApi('/api/admin/logout', {}); adSetToken(null); adMem = null; loadAdmin(); });

let adDetail = null;
// 기관 설정 폼에서 고친 것이 있는지 — 저장하면 지운다
let adDirty = false;
$('#adminPanel').addEventListener('input', () => { adDirty = true; });
$('#adminPanel').addEventListener('click', (e) => { if (e.target.closest('.ad-del, #adAddStage, #adAddRow')) adDirty = true; });
async function adOpen(a) {
  adDirty = false;
  const d = await adApi('/api/admin/detail');
  if (!d.ok) return;
  adDetail = d;
  $('#adminLogin').hidden = true;
  $('#adminPanel').hidden = false;
  const op = d.role === 'operator';
  $('#adWhoNow').textContent = op ? `${d.who} — 서비스 운영자. 지금 고치는 기관: ${d.home} (다른 기관은 위 ‘우리 기관’을 바꿔서)`
    : d.canEdit ? `${d.who} — ${d.org} 법제 담당자. 고친 내용은 수정 기록에 남습니다.`
    : `${d.who} — 이 암호는 ${d.org} 기관 것이라, 지금 고른 ${d.home} 설정은 볼 수만 있습니다. 위 ‘우리 기관’을 ${orgRo(d.org)} 두세요.`;
  showDepts(d.depts);
  // 운영자만 보이는 칸, 고칠 수 없는 기관이면 기관 칸을 잠근다
  $$('#adminBox .op-only').forEach((el) => { el.hidden = !op; });
  $$('#adBasics input, #adBasics button, #adStages input, #adStages textarea, #adStages button, #adRows input, #adRows button, #adSource, #adAddStage, #adAddRow, #adProcSave, #adProcReset').forEach((el) => { el.disabled = !d.canEdit; });
  if (op) {
    $$('input[name=adMode]').forEach((r) => { r.checked = r.value === (a.single ? 'single' : 'shared'); });
    $('#adSingleOrg').textContent = a.single ?? d.home;
    $('#adKeyOrg').value = d.home;
    $('#adKeyed').textContent = d.keyedOrgs?.length ? `관리자 암호가 있는 기관 ${d.keyedOrgs.length}곳: ${d.keyedOrgs.join(', ')}` : '아직 관리자 암호를 발급한 기관이 없습니다.';
  }
  // 기관 기본값
  adBasicsWas = a;
  $('#adLegal').value = a.legalReviewer ?? '';
  $('#adNotice').value = a.noticeHead ?? '';
  $('#adAddr').value = a.officeAddress ?? '';
  $('#adOperator').value = a.operator ?? '';
  $('#adOpDept').value = a.operatorDept ?? '';
  $('#adContact').value = a.contact ?? '';
  // 절차·심의회 일정
  $('#adSource').value = d.procedure.source ?? '';
  $('#adStages tbody').innerHTML = (d.procedure.stages ?? []).map(stageRow).join('');
  $('#adRows tbody').innerHTML = (d.procedure.schedule?.rows ?? []).map(schedRow).join('');
  // 서버 AI 끄기 — .env의 AI_MODE=off로 껐으면 화면에서는 바꿀 수 없다
  $('#adAiOffWho').textContent = byokOff() ? '내 AI 키도 막아 둔 서버라(.env BYOK=off) 새 초안은 쓸 수 없고,' : '자기 키를 연결한 사람만 AI 기능을 쓰고,';
  $('#adAiOff').checked = !!a.aiOff;
  $('#adAiOff').disabled = a.aiOff === 'env';
  $('#adAiOffSave').disabled = a.aiOff === 'env';
  $('#adAiOffMsg').textContent = a.aiOff === 'env' ? '.env의 AI_MODE=off로 꺼져 있습니다 — 켜려면 .env에서 그 줄을 지우고 서버를 다시 켭니다' : '';
  // AI 모델
  const l = a.llm;
  $$('input[name=adProv]').forEach((r) => { r.checked = r.value === (l?.provider ?? 'anthropic'); });
  $('#adModel').value = l?.model ?? '';
  $('#adBase').value = l?.baseURL ?? '';
  $('#adApiKey').value = '';
  $('#adKeyNote').textContent = l?.hasKey ? '저장된 키가 있습니다 — 비워 두면 그대로 씁니다' : '비워 두면 서버 .env의 키를 씁니다';
  adProvChanged();
  // 사용 현황·수정 기록
  adUsage(d);
  $('#adAudit').innerHTML = d.audit.length ? d.audit.map((x) => `<li><span class="muted">${esc(adWhen(x.at))}</span> <b>${esc(x.who)}</b> — ${esc(x.what)}</li>`).join('') : '<li class="muted">아직 없습니다</li>';
}

/* 서비스 운영 (운영자) */
$('#adModeSave').addEventListener('click', async () => {
  const single = $('input[name=adMode]:checked')?.value === 'single';
  if (single && !confirm(`이 서버를 ${$('#adSingleOrg').textContent}만 쓰게 할까요? 다른 기관 사람이 접속해도 이 기관으로 작업하게 됩니다.`)) return;
  const r = await adApi('/api/admin/single', { single: single ? $('#adSingleOrg').textContent : null });
  $('#adModeMsg').textContent = r.ok ? '저장했습니다' : r.error;
  if (r.ok) { await loadStatus(); loadAdmin(); }
});
$('#adKeySave').addEventListener('click', async () => {
  const pw = $('#adKeyPw').value;
  if (!pw && !confirm(`${$('#adKeyOrg').value}의 관리자 암호를 지울까요? 그 기관 법제 담당자는 더 이상 고칠 수 없게 됩니다.`)) return;
  const r = await adApi('/api/admin/orgkey', { org: $('#adKeyOrg').value, password: pw });
  $('#adKeyPw').value = '';
  $('#adKeyMsg').textContent = r.ok ? (pw ? `${r.org} 관리자 암호를 정했습니다 — 그 기관 법제 담당자에게 따로 알려 주세요` : `${r.org} 관리자 암호를 지웠습니다`) : r.error;
  if (r.ok) loadAdmin();
});

/* 기관 기본값 */
let adBasicsWas = {};
$('#adBasics').addEventListener('submit', async (e) => {
  e.preventDefault();
  // 고친 칸만 보낸다 — 화면을 연 뒤 다른 사람이 고친 칸을 옛 값으로 덮지 않게
  const all = { legalReviewer: $('#adLegal').value, noticeHead: $('#adNotice').value, officeAddress: $('#adAddr').value, operator: $('#adOperator').value, operatorDept: $('#adOpDept').value, contact: $('#adContact').value };
  const changed = Object.fromEntries(Object.entries(all).filter(([k, v]) => v !== (adBasicsWas[k] ?? '')));
  if (!Object.keys(changed).length) { $('#adBasicsMsg').textContent = '바뀐 것이 없습니다'; return; }
  const r = await adApi('/api/admin/basics', changed);
  $('#adBasicsMsg').textContent = r.ok ? '저장했습니다' : r.error;
  if (r.ok) { await loadStatus(); loadAdmin(); }
});

/* 소관 부서 — 부서 칸을 채운 배정표(엑셀)를 올린다(src/checkup/dept-map.js) */
const showDepts = (d) => { $('#adDeptNow').textContent = d?.n || d?.replies ? `지금 ${d.n.toLocaleString()}건의 소관 부서를 알고 있습니다${d.replies ? `. 부서 회신 ${d.replies.toLocaleString()}건` : ''}${d.at ? ` (${adWhen(d.at)}${d.who ? ` · ${d.who}` : ''})` : ''}` : '아직 올린 배정표가 없습니다'; $('#adDeptReset').hidden = !d?.n && !d?.replies; $('#adDeptSheet').hidden = !d?.replies; };
$('#adDeptSave').addEventListener('click', async () => {
  const f = $('#adDeptFile').files[0], msg = $('#adDeptMsg');
  if (!f) { msg.textContent = '배정표 엑셀 파일을 골라 주세요'; return; }
  if (f.size > 5e6) { msg.textContent = '파일이 너무 큽니다(5MB까지)'; return; }
  msg.textContent = '읽는 중…';
  const data = await toBase64(f).catch(() => null);
  if (!data) { msg.textContent = '파일을 읽지 못했습니다'; return; }
  const r = await adApi('/api/admin/depts', { data });
  msg.textContent = r.ok ? `조례 ${r.added.toLocaleString()}건의 부서${r.got ? `와 회신 ${r.got.toLocaleString()}건을` : '를'} 기억했습니다${r.blank ? ` (부서가 빈 ${r.blank.toLocaleString()}줄은 넘김)` : ''}${r.dropped ? `. ${r.dropped.toLocaleString()}건은 지웠습니다` : ''}${r.bad ? `. 수식 오류 값이 든 ${r.bad.toLocaleString()}줄은 넘겼으니 글자로 채워 다시 올리세요` : ''}. 다음 검진부터 이대로 나눕니다` : r.error;
  if (r.ok) { $('#adDeptFile').value = ''; showDepts({ n: r.n, replies: r.replies }); }
});
$('#adDeptSheet').addEventListener('click', async () => {
  const msg = $('#adDeptMsg');
  msg.textContent = '만드는 중…';
  const r = await adApi('/api/admin/depts', { sheet: true });
  msg.textContent = r.ok ? '내려받았습니다' : r.error;
  if (!r.ok) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = r.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
});
$('#adDeptReset').addEventListener('click', async () => {
  if (!confirm('올린 소관 부서와 부서 회신을 모두 지울까요? 배정표를 다시 올리면 되살릴 수 있습니다.')) return;
  const r = await adApi('/api/admin/depts', { reset: true });
  $('#adDeptMsg').textContent = r.ok ? '지웠습니다' : r.error;
  if (r.ok) showDepts(null);
});

/* 절차·심의회 일정 — 표에서 바로 고친다 */
const adVal = (v) => esc(v ?? '');
const stageRow = (s = {}) => `<tr data-id="${adVal(s.id)}"${s.ordinanceOnly ? ' data-ord="1"' : ''}>
  <td><input data-k="title" value="${adVal(s.title)}" aria-label="단계"></td><td><input data-k="owner" value="${adVal(s.owner)}" aria-label="담당"></td>
  <td><input data-k="council" type="number" min="0" max="400" value="${adVal(s.council)}" aria-label="의회 며칠 전"></td><td><input data-k="board" type="number" min="0" max="400" value="${adVal(s.board)}" aria-label="심의회 며칠 전"></td>
  <td><input data-k="period" value="${adVal(s.period)}" aria-label="처리 기간"></td><td><textarea data-k="items" rows="2" aria-label="할 일">${adVal((s.items ?? []).join('\n'))}</textarea></td>
  <td><button type="button" class="link ad-del" aria-label="이 줄 지우기">×</button></td></tr>`;
const SCHED_DATES = { board: '심의회', pre: '사전심사 요청', review1: '1차 심사 요청', notice: '입법예고', review2: '2차 심사 요청' };
const schedRow = (r = {}) => `<tr>${Object.entries(SCHED_DATES).map(([k, label]) => `<td><input data-k="${k}" type="date" value="${adVal(r[k])}" aria-label="${label}"></td>`).join('')}
  <td><input data-k="session" value="${adVal(r.session)}" placeholder="제○회 임시회" aria-label="의회 회기"></td><td><button type="button" class="link ad-del" aria-label="이 줄 지우기">×</button></td></tr>`;
$('#adAddStage').addEventListener('click', () => $('#adStages tbody').insertAdjacentHTML('beforeend', stageRow()));
$('#adAddRow').addEventListener('click', () => $('#adRows tbody').insertAdjacentHTML('beforeend', schedRow()));
['#adStages', '#adRows'].forEach((t) => $(t).addEventListener('click', (e) => { if (e.target.closest('.ad-del')) e.target.closest('tr').remove(); }));
const rowVals = (tr) => Object.fromEntries([...tr.querySelectorAll('[data-k]')].map((x) => [x.dataset.k, x.value]));
$('#adProcSave').addEventListener('click', async () => {
  const procedure = {
    ...adDetail?.procedure, source: $('#adSource').value,
    stages: $$('#adStages tbody tr').map((tr) => ({ ...rowVals(tr), id: tr.dataset.id || undefined, ordinanceOnly: !!tr.dataset.ord })),
    // 회기 일정(sessions)은 이 화면에서 고치지 않으므로 받은 그대로 다시 보낸다
    schedule: { rows: $$('#adRows tbody tr').map(rowVals), ...(adDetail?.procedure?.schedule?.sessions ? { sessions: adDetail.procedure.schedule.sessions } : {}) },
  };
  const r = await adApi('/api/admin/procedure', { procedure });
  $('#adProcMsg').innerHTML = r.ok ? '저장했습니다 — 다음 개정안과 제정안부터 이 절차로 안내합니다' : `<span class="err">${esc(r.error)}</span>${r.errors?.length > 1 ? ` <small>(그 밖에 ${r.errors.length - 1}건)</small>` : ''}`;
  if (r.ok) loadAdmin();
});
$('#adProcReset').addEventListener('click', async () => {
  if (!confirm('화면에서 고친 절차와 심의회 일정을 지우고 기본값(기관 절차 파일)으로 되돌릴까요?')) return;
  const r = await adApi('/api/admin/procedure', { reset: true });
  $('#adProcMsg').textContent = r.ok ? '기본값으로 되돌렸습니다' : r.error;
  loadAdmin();
});

/* AI 모델 */
function adProvChanged() {
  const openai = $('input[name=adProv]:checked')?.value === 'openai';
  $('#adBaseWrap').hidden = !openai;
  $('#adModel').placeholder = openai ? 'gemma3:12b' : 'claude-opus-5-5 (비우면 기본)';
}
$$('input[name=adProv]').forEach((r) => r.addEventListener('change', adProvChanged));
$('#adAiOffSave').addEventListener('click', async () => {
  const off = $('#adAiOff').checked;
  const r = await adApi('/api/admin/ai-mode', { off });
  if (r.ok) { await loadStatus(); await loadAdmin(); }
  $('#adAiOffMsg').textContent = r.ok ? (off ? '서버 AI를 껐습니다 — 다음 작업부터 서버 키를 쓰지 않습니다' : '서버 AI를 켰습니다') : r.error;
});
const llmBody = () => ({ provider: $('input[name=adProv]:checked')?.value, model: $('#adModel').value, baseURL: $('#adBase').value, apiKey: $('#adApiKey').value });
$('#adLlmTest').addEventListener('click', async () => {
  $('#adLlmMsg').textContent = '시험하는 중… (최대 1분)';
  const r = await adApi('/api/admin/llm-test', llmBody());
  // 서버 AI를 꺼 둔 동안에는 서버가 시험하지 않는다(r.off) — ‘연결 안 됨’이 아니라 까닭을 그대로 보인다
  $('#adLlmMsg').innerHTML = r.ok ? `연결됨 — ${esc(r.model)} · ${(r.ms / 1000).toFixed(1)}초` : r.off ? esc(r.error) : `<span class="err">연결 안 됨: ${esc(r.error)}</span>`;
});
$('#adLlmSave').addEventListener('click', async () => {
  const r = await adApi('/api/admin/llm', llmBody());
  $('#adLlmMsg').textContent = r.ok ? (status.llm?.provider === 'replay' ? '저장했습니다. 다음 작업부터 저장된 AI 답 대신 이 모델을 씁니다' : '저장했습니다 — 다음 작업부터 이 모델을 씁니다') : r.error;
  if (r.ok) { await loadStatus(); loadAdmin(); }
});
$('#adLlmReset').addEventListener('click', async () => {
  const r = await adApi('/api/admin/llm', { reset: true });
  $('#adLlmMsg').textContent = r.ok ? '서버 .env 설정으로 되돌렸습니다' : r.error;
  if (r.ok) { await loadStatus(); loadAdmin(); }
});

/* 사용 현황 */
function adUsage(d) {
  const all = d.usageAll;
  $('#adUsageAll').innerHTML = all ? `<p class="muted">서버 전체 — 작업한 기관 ${d.orgsUsing}곳</p>${heroTiles([
    { label: '전체 완료 (이번 달)', value: all.rows.reduce((n, r) => n + r.month, 0), unit: '건', tone: 'blue' },
    { label: '전체 줄인 시간 — 이번 달(추정)', value: all.savedHoursMonth.toLocaleString(), unit: '시간' },
    { label: '전체 줄인 시간 — 누적(추정)', value: all.savedHours.toLocaleString(), unit: '시간' },
  ])}<p class="muted">아래는 우리 기관(${esc(d.home)})</p>` : `<p class="muted">${esc(d.usageOrg ?? d.home)} 사용 현황</p>`;
  const u = d.usage;
  $('#adUsageTiles').innerHTML = heroTiles([
    { label: `이번 달(${u.month.slice(5)}월) 완료`, value: u.rows.reduce((n, r) => n + r.month, 0), unit: '건', tone: 'blue' },
    { label: '줄인 시간 — 이번 달(추정)', value: u.savedHoursMonth.toLocaleString(), unit: '시간' },
    { label: '줄인 시간 — 전체(추정)', value: u.savedHours.toLocaleString(), unit: '시간' },
  ]);
  $('#adUsage tbody').innerHTML = u.rows.map((r) => `<tr><td>${esc(r.label)}${r.type === 'fix' ? ' <small class="muted">(자치법규 수)</small>' : ''}</td><td>${r.type === 'fix' ? r.monthUnits : r.month}</td><td>${r.type === 'fix' ? r.units : r.done}</td><td>${r.failed}</td><td>${r.mine ?? 0}</td>
    <td><input data-h="${esc(r.type)}" type="number" min="0" max="100" step="0.5" value="${r.hours}" aria-label="${esc(r.label)} 1건당 시간"> 시간</td><td>${Math.round(r.units * r.hours * 10) / 10}시간</td></tr>`).join('');
}
$('#adHoursSave').addEventListener('click', async () => {
  const hours = Object.fromEntries($$('#adUsage [data-h]').map((x) => [x.dataset.h, x.value]));
  const r = await adApi('/api/admin/hours', { hours });
  $('#adHoursMsg').textContent = r.ok ? '저장했습니다' : r.error;
  if (r.ok) loadAdmin();
});


/* ── 하던 일 이어 하기 (2026. 11. 22.) ───────────────
 * 처음 화면에 다녀오거나 새로고침해도 하던 일이 남게 — 보던 화면, 할 일 화면의 입력(글·날짜·체크), 고른 조례,
 * 할 일 화면마다 마지막 작업(결과는 서버에 있어 번호만)을 이 탭(sessionStorage)에 둔다. 탭을 닫으면 지워진다.
 * 고른 파일(의견조회 폴더·엑셀·한글)은 브라우저가 새로고침 뒤로 넘겨주지 않아 다시 골라야 한다 */
const WORK_KEY = 'regagent.work.v1';
const WORK_PANELS = ['amend', 'enact', 'review', 'delegation', 'checkup', 'selfcheck'];
/**
 * 작업을 기억할 칸(work.jobs의 열쇠) — 조례 만들기 화면의 초안 검사·자가진단은 제정과 칸을 나눈다(서로 결과를 덮던 것, 전반검토3 안티그래비티 19).
 * 결과 탭에서 시작한 이어서 고치기는 조례 고치기 칸에
 */
function workSlot(panel, type, title) {
  const kind = jobKind(type, title);
  if (panel === 'result') return kind === 'amend' ? 'amend' : null;
  if (!WORK_PANELS.includes(panel)) return null;
  return panel === 'enact' ? kind : panel;
}
/** 조례 만들기 화면이 지금 보여 줄 칸 — 초안 검사로 바꿔 둔 때는 inspect */
const panelSlot = (name) => (name === 'enact' && !$('#enCheck').hidden ? 'inspect' : name);
const SKIP_FIELDS = new Set(['ordQ', 'ovFind']); // 검색칸은 남기지 않는다
var work = (() => { try { return JSON.parse(sessionStorage.getItem(WORK_KEY) || '{}') || {}; } catch { return {}; } })();
function rememberWork(patch) {
  work = { ...work, ...patch };
  try { sessionStorage.setItem(WORK_KEY, JSON.stringify(work)); } catch { /* 저장 못 하는 브라우저는 이번 화면에서만 */ }
}
/** 할 일 화면의 입력 칸 — [열쇠, 칸] (id 없는 칸은 화면·순번으로) */
function workFields() {
  const out = [];
  for (const name of ['amend', 'enact', 'review', 'delegation']) {
    const panel = document.querySelector(`.panel[data-panel="${name}"]`);
    if (!panel) continue;
    panel.querySelectorAll('input, textarea, select').forEach((el, i) => {
      if (el.type === 'file' || el.type === 'search' || el.type === 'hidden' || SKIP_FIELDS.has(el.id)) return;
      out.push([el.id || `${name}:${el.closest('#enLaws') ? 'law' : 'f'}:${i}`, el]);
    });
  }
  return out;
}
function snapshotWork() {
  const fields = {};
  for (const [k, el] of workFields()) fields[k] = el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value;
  rememberWork({ fields, chosen: chosen ? { ...chosen } : null, laws: $$('#enLaws input').length });
}
document.addEventListener('input', (e) => { if (e.target.closest?.('.panel')) snapshotWork(); });
document.addEventListener('change', (e) => { if (e.target.closest?.('.panel')) snapshotWork(); });
document.addEventListener('click', (e) => { if (e.target.closest?.('.panel')) setTimeout(snapshotWork, 0); }); // 조례 고르기·취소, 칸 더하기
window.addEventListener('pagehide', snapshotWork);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') snapshotWork(); });
for (const id of ['amExample', 'enExample']) document.getElementById(id)?.addEventListener('click', () => setTimeout(snapshotWork, 1500));

/** 할 일 화면에 들어올 때 그 화면의 마지막 작업 결과를 다시 보인다 (결과 칸이 비어 있을 때만) */
async function showPanelJob(name) {
  const slot = panelSlot(name);
  const id = work.jobs?.[slot];
  if (!id || !$('#job').hidden) return;
  const j = await fetch(`/api/jobs/${id}`).then((r) => r.json()).catch(() => null);
  if (!j?.status) { const jobs = { ...(work.jobs ?? {}) }; delete jobs[slot]; rememberWork({ jobs }); return; } // 지운 작업
  if (current !== name || panelSlot(name) !== slot || !$('#job').hidden) return; // 받는 사이 다른 화면으로 갔거나 새 작업을 시작했으면 물러난다
  viewing = id;
  showJob(j);
}

/** 새로고침 뒤: 입력·고른 조례를 되살리고 보던 화면으로 */
function restoreWork() {
  // 다른 탭에서 기관을 바꾼 뒤 새로고침 — 전 기관 조례와 작업이 새 기관에 섞이지 않게 버린다(2026. 12. 24.)
  if (work.org && status?.home?.org && work.org !== status.home.org) rememberWork({ fields: {}, chosen: null, laws: 0, jobs: {}, viewing: null, tabs: [], enact: 'make', panel: work.panel === 'result' ? null : work.panel });
  if (status?.home?.org) rememberWork({ org: status.home.org });
  const f = work.fields ?? {};
  const need = work.laws ?? 0;
  for (let n = $$('#enLaws input').length; n < need; n++) $('#enLawAdd')?.click();
  for (const [k, el] of workFields()) {
    if (!(k in f)) continue;
    if (el.type === 'checkbox' || el.type === 'radio') el.checked = !!f[k]; else el.value = f[k];
  }
  if (['check', 'kit'].includes(work.enact)) enactMode(work.enact);
  if (work.chosen?.mst) { suggestions = [work.chosen]; chooseOrd(0); }
  openTabs = (work.tabs ?? []).filter((n) => TAB_NAMES[n] && (n !== 'result' || work.viewing));
  if (work.viewing) resultId = work.viewing;
  renderTabs();
  if (work.panel === 'result' && work.viewing) openJob(work.viewing);
  else if (work.panel) openPanel(work.panel);
}

/* ── 초기화 (2026. 11. 23.) ───────────────────────────
 * 조례 고치기·만들기·의견조회 화면의 입력·고른 조례·올린 파일·예시 순번·결과를 지우고 처음 상태로.
 * ‘하던 일 이어 하기’로 새로고침해도 남는 것을 직접 비우는 단추. 돌고 있는 작업은 건드리지 않는다 */
function resetPanel(name) {
  const panel = document.querySelector(`.panel[data-panel="${name}"]`);
  if (!panel) return;
  if (name === 'enact') $$('#enLaws input').slice(3).forEach((el) => el.remove()); // ‘칸 더하기’로 늘린 상위법 칸
  panel.querySelectorAll('input, textarea, select').forEach((el) => {
    if (el.type === 'file') { if (el.value) { el.value = ''; el.dispatchEvent(new Event('change', { bubbles: true })); } return; }
    if (el.type === 'checkbox' || el.type === 'radio') el.checked = el.defaultChecked;
    else if (el.tagName === 'SELECT') [...el.options].forEach((o) => { o.selected = o.defaultSelected; });
    else el.value = el.defaultValue;
  });
  panel.querySelectorAll('.field-err').forEach((el) => el.remove());
  if (name === 'amend') { fillSeq++; unchoose(); exampleTurn.amend = 0; $('#amExample').textContent = '예시 넣기'; }
  if (name === 'enact') { kitSeq++; kitNow = null; $('#dkOut').innerHTML = ''; $('#runKit').disabled = false; } // 도우미 결과 — 전 기관 이름의 초안이 남지 않게
  if (name === 'enact') { exampleTurn.enact = 0; $('#enExample').textContent = '예시 넣기'; }
  if (name === 'review') setReviewFiles([]);
  const jobs = { ...(work.jobs ?? {}) }; delete jobs[name]; if (name === 'enact') delete jobs.inspect; rememberWork({ jobs });
  if (!$('#job').classList.contains('running')) { $('#job').hidden = true; viewing = null; }
  setBusy(pollers.size > 0);
  snapshotWork();
  window.scrollTo({ top: 0 });
}
$$('[data-reset]').forEach((b) => b.addEventListener('click', () => resetPanel(b.dataset.reset)));

// 다른 탭에서 기관을 바꿨다 — 이 탭은 아직 전 기관이라, 새로 불러오게 한다
window.addEventListener('storage', (e) => {
  if (e.key !== ME_KEY) return;
  const next = loadMe();
  if ((next.home ?? status?.home?.org) === (me.home ?? status?.home?.org)) { me = next; return; } // 담당자만 저장해도 기관이 함께 적힌다
  alert(`다른 탭에서 우리 기관을 ${orgRo(next.home ?? '기본값')} 바꿨습니다. 이 탭도 새 기관으로 다시 엽니다.`);
  location.reload();
});

const restorePollers = () => fetch('/api/jobs').then((r) => r.json()).then((list) => { for (const j of list ?? []) if (j.status === 'running') poll(j.id, j.title, 0, j.type); }).catch(() => {});
loadStatus().catch(() => {}).then(restorePollers).then(restoreWork).then(kitFromQuery).then(amendFromQuery).then(loadHistory).then(loadStats).catch(() => {});
