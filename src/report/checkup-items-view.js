/**
 * 건강검진 항목 그리기 — 칸(세 칸 + ‘자동 판정이 어려운 것’) → 종류 → 조례 → 항목. DOM 없이 문자열만 만든다.
 * 보고서(checkup-html.js, 서버에서 한 번 그림)와 결과 사이트(scripts/site, 브라우저에서 그림)가 같이 쓸 수 있게
 * 바깥 것에 기대지 않는다 — 이 파일은 아무것도 import 하지 않는다. 항목은 checkup-items.js 가 만든 꼴 그대로 받는다.
 *
 *   bucketsHtml(buckets, { tags, counts, openGroups })  세 칸과 넷째 칸
 *   summaryHtml(counts, buckets)                         맨 위 요약 세 칸(등급 숫자 아래 종류별 숫자)과 그 아래 따로 세는 한 줄
 *   ITEMS_CSS, ITEMS_JS                                  모양과 움직임(자세히, ? 도움말)
 *
 * 위계(머리 넷이 한눈에 갈리게): 칸 = 색을 채운 머리띠·22px 흰 글자 / 종류 = 옅은 색 띠·18px 검은 글자·아래 굵은 줄 /
 *   조례 = 들여 쓴 흰 상자·16px 남색 글자 / 항목 = 상자 안에서 한 번 더 들여 씀.
 * 색은 넷: 빨강·노랑·회색은 칸과 항목 꼬리표(고쳐야 함 / 확인 필요 / 참고)에만, 파랑은 ‘이렇게 하세요’와 누를 수 있는 것에만.
 * 넷째 칸 ‘자동 판정이 어려운 것’은 등급색을 쓰지 않는다 — 흰 바탕에 점선 테두리, 남색 글자. 세 칸 숫자에 세지 않고 처음에는 접어 둔다.
 */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const BUCKET_UI = {
  1: { id: 'b1', title: '고쳐야 할 것', what: '법령과 맞대 보니 틀린 곳', desc: '법령과 맞대 보니 틀린 곳입니다. 조례를 고쳐야 합니다.', ico: '<span class="ico i1" aria-hidden="true">!</span>' },
  2: { id: 'b2', title: '확인이 필요한 것', what: '원문을 보고 담당자가 판단할 곳', desc: '원문을 보고 담당자가 판단해 주세요.', ico: '<span class="ico i2" aria-hidden="true"><span>?</span></span>' },
  3: { id: 'b3', title: '참고', what: '급하지 않은 곳, 접어 둠', desc: '급하지 않은 곳입니다. 다음에 조례를 고칠 때 함께 보세요.', ico: '<span class="ico i3" aria-hidden="true">i</span>' },
  // 확실도 등급이 unsure인 검사(src/checkup/bucket.js CERTAINTY) — 세 칸과 따로 센다
  4: { id: 'b4', title: '자동 판정이 어려운 것', what: '위 세 칸 숫자에 넣지 않고 따로 셉니다', desc: '자동 판정이 자주 틀리는 점검입니다. 시간 날 때 훑어보세요.', apart: '세 칸과 따로 셈', ico: '<span class="ico i4" aria-hidden="true">~</span>' },
};

/** 항목 꼬리표 — 세 칸과 같은 세 가지, 같은 아이콘과 색. 넷째 칸 항목은 등급색 없는 ‘자동 판정 어려움’ 하나 */
export const GRADE = { 1: '고쳐야 함', 2: '확인 필요', 3: '참고', 4: '자동 판정 어려움' };
const GRADE_ICO = { 1: '<i aria-hidden="true">!</i>', 2: '<i aria-hidden="true">?</i>', 3: '<i aria-hidden="true">i</i>', 4: '<i aria-hidden="true">~</i>' };

/** 항목 하나 — 늘 같은 틀: [무엇이 문제] [꼬리표 ?] [근거 회색 상자] [이렇게 하세요 파란 상자] [자세히 · 원문 보기] */
export function itemHtml(x, { tags = {} } = {}) {
  const label = tags[x.tag]?.[0] ?? x.tag;
  const attrs = [
    `data-op="${esc(x.id)}"`, `data-b="${x.bucket}"`, `data-n="${x.n}"`, `data-src="${esc(x.src)}"`, `data-tag="${esc(x.tag)}"`,
    `data-depts="${esc((x.depts ?? ['']).join('|'))}"`, `data-lv="${esc(x.lv ?? '')}"`,
    ...(x.isNew ? [`data-new="${x.newN || 1}"`] : []), ...(x.newIds?.length ? [`data-ids="${esc(x.newIds.join(' '))}"`] : []),
    ...(x.check ? ['data-check="1"'] : []), ...(x.tier ? [`data-tier="${x.tier}"`] : []), ...(x.fold ? ['data-fold="1"'] : []),
    ...(x.kit ? [`data-kit-law="${esc(x.kit.law)}"`, `data-kit-at="${esc(x.kit.at)}"`] : []),
  ].join(' ');
  const fixTag = x.fix ? `<span class="kt fx" title="${esc(x.fixTip)}">${esc(x.fix)}</span>` : '';
  const extra = x.src === 'rights' && x.cite ? `<span class="kt">${esc(x.cite)}</span>` : '';
  const gb = x.fold ? 4 : x.bucket;
  const grade = `<span class="gr g${gb}">${GRADE_ICO[gb]}${GRADE[gb]}</span>`;
  const links = [x.group?.link ? `<a href="${esc(x.group.link)}" target="_blank" rel="noopener">원문 보기</a>` : '', ...(x.links ?? []).map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`)].join('');
  return `<article class="it" ${attrs}>
<div class="it-where">${x.isNew ? '<em class="nw">새로</em>' : ''}${esc(x.where)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</div>
<div class="it-main">
<p class="it-prob">${esc(x.prob)}</p>
<p class="it-tags">${grade}<span class="kt">${esc(label)}</span>${tags[x.tag] ? `<button class="kq" type="button" data-tag="${esc(x.tag)}" aria-expanded="false" aria-label="${esc(label)} 설명 보기">?</button>` : ''}${extra}${fixTag}</p>
<div class="it-basis">${(x.basis ?? []).filter(([, v]) => v).map(([k, v]) => `<div><b>${esc(k)}</b><span>${esc(v)}</span></div>`).join('')}</div>
<p class="it-todo"><b>이렇게 하세요</b>${esc(x.todo)}</p>
<div class="it-foot">${x.more?.length ? '<button type="button" data-act="more" aria-expanded="false">자세히</button>' : ''}${links}</div>
${x.more?.length ? `<div class="it-more" hidden>${x.more.map((t) => `<p>${esc(t)}</p>`).join('')}</div>` : ''}
</div>
</article>`;
}

/** 조례 하나(접고 펼침) — 접혀 있으면 ‘제7조 없는 법령 이름’처럼 한 줄 요약만 */
export function groupHtml(g, { tags = {}, kinds = {}, open = false, bucket = 0 } = {}) {
  const gist = g.gist ?? (g.items.slice(0, 3).map((x) => `${x.where} ${tags[x.tag]?.[0] ?? ''}`.trim()).join(', ') + (g.items.length > 3 ? ` 등 ${g.items.length}가지` : ''));
  const also = Object.entries(g.also ?? {}).map(([b, n]) => `‘${BUCKET_UI[b].title}’에도 ${n}건`).join(', ');
  const same = Object.entries(g.same ?? {}).map(([c, n]) => `‘${kinds[c]?.[0] ?? c}’에도 ${n}건`).join(', ');
  return `<details class="ord" data-g="${esc(g.key)}" data-name="${esc(g.name)}"${open ? ' open' : ''}>
<summary><span class="o-name"><span class="o-kind">${esc(g.kind)}</span>${esc(g.name)}</span><span class="o-n"><b data-gn>${g.n}</b>건</span>
<span class="o-gist">${esc(gist)}${g.dept ? ` · ${esc(g.dept)}` : ''}</span></summary>
${g.notices ? `<p class="o-ntc">다른 지자체 ${g.notices.n}곳이 같은 이름의 ${g.kind === '규칙' ? '규칙' : '자치법규'}를 최근 입법예고했습니다(${esc(g.notices.orgs.slice(0, 3).join(', '))}${g.notices.n > 3 ? ' 등' : ''}). <a href="${esc(g.notices.href)}" target="_blank" rel="noopener">예고문 보기</a></p>` : ''}
${g.items.map((x) => itemHtml(x, { tags })).join('\n')}
${same ? `<p class="o-also">이 칸의 ${same} 있습니다.</p>` : ''}${also ? `<p class="o-also">이 ${g.kind === '조례 없음' || g.kind === '규칙에만' ? '법령' : g.kind === '조례' ? '조례' : '자치법규'}는 ${also} 있습니다.</p>` : ''}
</details>`;
}

/** 정확도가 낮은 항목(의무·불이익 2단) — 칸 아래 접어 두고 칸 숫자에는 세지 않는다. 항목과 의견 열쇠는 그대로 */
export const FOLD_UI = { title: '더 보기 (정확도 낮음)', note: '자동 판정이 자주 틀리는 항목입니다. 시간 날 때 훑어보세요.' };
export function foldHtml(groups, { tags = {}, n = groups.reduce((m, g) => m + g.n, 0) } = {}) {
  if (!groups?.length) return '';
  return `<details class="lowfold"><summary>${FOLD_UI.title} <b data-foldn>${n.toLocaleString()}</b>건</summary>
<p class="lf-note">${FOLD_UI.note}</p>
${groups.map((g) => groupHtml(g, { tags, fold: true })).join('\n')}
</details>`;
}

/** 종류 하나(접고 펼침) — 칸 안의 둘째 머리. 한 줄에 이름과 건수만 두고, 설명 한 줄은 펼쳤을 때만 보인다 */
export function kindHtml(k, { tags = {}, kinds = {}, bucket = 0, open = false, openGroups = 0 } = {}) {
  return `<details class="kd" id="b${bucket}-${esc(k.key)}" data-cat="${esc(k.key)}"${open ? ' open' : ''}>
<summary><h3 class="k-name">${esc(k.name)}</h3><span class="k-n"><b data-kn>${k.n.toLocaleString()}</b>건</span><span class="k-chev">펼치기</span></summary>
${k.what ? `<p class="k-what">${esc(k.what)}</p>` : ''}
${k.groups.map((g, i) => groupHtml(g, { tags, kinds, open: i < openGroups, bucket })).join('\n')}
</details>`;
}

/** 칸 하나 — 색을 채운 머리띠, 안쪽 왼쪽에 굵은 세로줄. b.kinds가 있으면 칸 안을 종류별로 묶고, 없으면 조례만 늘어놓는다.
 *  종류는 모두 접어 둔다 — 칸을 열면 종류 이름과 건수만 한눈에 보이고, 종류를 누르면 앞의 조례 몇 개가 펼쳐진 채로 열린다 */
export function bucketHtml(b, { tags = {}, counts, openGroups = 0, open = true, note = '' } = {}) {
  const kinds = Object.fromEntries((b.kinds ?? []).map((k) => [k.key, [k.name, k.what]]));
  const inner = b.kinds ? b.kinds.map((k) => kindHtml(k, { tags, kinds, bucket: b.bucket, openGroups })).join('\n')
    : b.groups.map((g, i) => groupHtml(g, { tags, open: i < openGroups, bucket: b.bucket })).join('\n');
  const ui = BUCKET_UI[b.bucket], c = counts?.[b.bucket] ?? { n: b.groups.reduce((m, g) => m + g.n, 0), ords: b.groups.length };
  return `<section class="bk ${ui.id}" id="${ui.id}" data-b="${b.bucket}"><details class="bk-d"${open ? ' open' : ''}>
<summary>${ui.ico}<h2 class="b-title">${ui.title}</h2><span class="b-count"><b data-cnt="${b.bucket}">${c.n.toLocaleString()}</b>건 · 조례 <span data-ords="${b.bucket}">${c.ords.toLocaleString()}</span>개</span>${ui.apart ? `<span class="b-apart">${ui.apart}</span>` : ''}<span class="b-chev">눌러서 펼치기</span><span class="b-desc">${ui.desc}</span></summary>
<div class="b-body">
${note}${inner}
<p class="b-none"${b.groups.length ? ' hidden' : ''}>${b.groups.length ? '찾는 조건에 맞는 것이 이 칸에는 없습니다.' : '이 칸에 해당하는 것이 없습니다.'}</p>
</div></details></section>`;
}

/** 칸 전체 — 종류마다 ①은 앞의 몇 조례, ②는 맨 앞 조례만 펼쳐 두고(종류를 열면 바로 보임), ③은 칸째 접어 둔다.
 *  넷째 칸(자동 판정이 어려운 것)은 든 것이 있을 때만 그리고, 칸째 접어 둔다 */
export const bucketsHtml = (buckets, { tags = {}, counts, openFirst = 3 } = {}) => buckets.filter((b) => b.bucket !== 4 || b.groups.length).map((b) => bucketHtml(b, { tags, counts, openGroups: b.bucket === 1 ? openFirst : b.bucket === 2 || b.bucket === 4 ? 1 : 0, open: b.bucket < 3 })).join('\n');

/** 맨 위 요약 세 칸 — 등급 숫자 아래에 그 칸의 종류별 숫자를 한 줄에 하나씩(누르면 그 종류로 간다).
 *  ‘자동 판정이 어려운 것’은 세 칸 밖 아래에 한 줄로 따로 적는다(세 칸 숫자와 합에 넣지 않는다) */
export const summaryHtml = (counts, buckets = []) => `<nav class="sum3" aria-label="요약">${[1, 2, 3].map((b) => {
  const kinds = buckets.find((x) => x.bucket === b)?.kinds ?? [];
  return `<div class="sc s${b}"><a class="s-head" href="#${BUCKET_UI[b].id}"><span class="lab">${BUCKET_UI[b].ico}${BUCKET_UI[b].title}</span><span class="num"><b data-cnt="${b}">${counts[b].n.toLocaleString()}</b>건 · 조례 <span data-ords="${b}">${counts[b].ords.toLocaleString()}</span>개</span><span class="what">${BUCKET_UI[b].what}</span></a>${kinds.length ? `<ul class="s-kinds" aria-label="${BUCKET_UI[b].title} 종류별">${kinds.map((k) => `<li><a href="#b${b}-${esc(k.key)}"><span>${esc(k.name)}</span><span class="s-kn"><b data-kcnt="b${b}-${esc(k.key)}">${k.n.toLocaleString()}</b>건</span></a></li>`).join('')}</ul>` : ''}</div>`;
}).join('')}</nav>${counts[4]?.n ? `<a class="sum-u" href="#${BUCKET_UI[4].id}">${BUCKET_UI[4].ico}<span class="u-lab">${BUCKET_UI[4].title}</span><span class="u-num"><b data-cnt="4">${counts[4].n.toLocaleString()}</b>건 · 조례 <span data-ords="4">${counts[4].ords.toLocaleString()}</span>개</span><span class="u-what">${BUCKET_UI[4].what}</span></a>` : ''}`;

export const ITEMS_CSS = `
:root{--k-red:#b3261e;--k-amber:#8a5a00;--k-amber-line:#c79a2b;--k-amber-head:#8f6400;--k-gray:#55606f;--k-gray-bg:#eef0f3;--k-gray-line:#cdd3dc;--k-blue:#2f5aa8;--k-blue-bg:#edf3fc;--k-blue-line:#bfd0ec;--k-line:#d5dbe5;--k-weak:#e8ecf2;--k-sub:#5f6b7c;--k-navy:#16294d;--k-u-line:#8d98a8}
.sum3{display:grid;grid-template-columns:1.25fr 1fr 1fr;gap:10px;margin:10px 0 0}
.sum3 .sc{padding:12px 14px;border:1px solid;border-top-width:5px;border-radius:6px;background:#fff}
.sum3 a{display:block;text-decoration:none;color:inherit}
.s-kinds{list-style:none;margin:10px 0 0;padding:6px 0 0;border-top:1px solid var(--k-weak)}
.s-kinds a{display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:3px 0;font-size:14px;color:#1d2633}
.s-kinds a:hover>span:first-child{text-decoration:underline}
.s-kn{color:var(--k-sub);font-size:13px;white-space:nowrap}
.s-kn b{font-size:15px;color:#1d2633;font-variant-numeric:tabular-nums}
.sum3 .s1{border-color:var(--k-red)}.sum3 .s2{border-color:var(--k-amber-line)}.sum3 .s3{border-color:var(--k-gray-line)}
.sum3 .lab{display:flex;align-items:center;gap:7px;font-size:16px;font-weight:700}
.sum3 .s1 .lab{color:var(--k-red)}.sum3 .s2 .lab{color:var(--k-amber)}.sum3 .s3 .lab{color:var(--k-gray)}
.sum3 .num{display:block;margin-top:2px;font-size:15px;color:var(--k-sub)}
.sum3 .num b{font-size:34px;line-height:1.15;color:#1d2633;font-variant-numeric:tabular-nums;margin-right:2px}
.sum3 .s1 .num b{font-size:42px;color:var(--k-red)}
.sum3 .what{display:block;margin-top:2px;font-size:13px;color:var(--k-sub)}
.sum-u{display:flex;flex-wrap:wrap;align-items:center;gap:2px 10px;margin:10px 0 0;padding:8px 14px;border:1.5px dashed var(--k-u-line);border-radius:6px;background:#fff;color:var(--k-navy);text-decoration:none}
.sum-u .u-lab{font-size:15px;font-weight:700}
.sum-u .u-num{font-size:14px;color:var(--k-sub)}
.sum-u .u-num b{font-size:20px;color:#1d2633;font-variant-numeric:tabular-nums;margin-right:1px}
.sum-u .u-what{margin-left:auto;font-size:13px;color:var(--k-sub)}
.sum-u:hover .u-lab{text-decoration:underline}
.first3{margin:10px 0 0;font-size:16px;font-weight:700}
.first3 small{display:block;font-size:13px;font-weight:400;color:var(--k-sub)}
.ico{flex:none;display:inline-grid;place-items:center;width:24px;height:24px;font-weight:700;font-size:15px;line-height:1;color:#fff;font-style:normal;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.ico.i1{background:var(--k-red);border-radius:50%}
.ico.i2{background:#b8860b;border-radius:4px;transform:rotate(45deg) scale(.86)}.ico.i2>span{transform:rotate(-45deg)}
.ico.i3{background:var(--k-gray);border-radius:4px}
.ico.i4{box-sizing:border-box;background:#fff;border:1.5px solid var(--k-navy);border-radius:50%;color:var(--k-navy)}

.bk{margin:26px 0 0}
.bk-d>summary{list-style:none;display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:12px 14px;border-radius:6px 6px 0 0;cursor:pointer;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bk-d>summary::-webkit-details-marker{display:none}
.bk-d:not([open])>summary{border-radius:6px}
.b1 .bk-d>summary{background:var(--k-red)}.b2 .bk-d>summary{background:var(--k-amber-head)}.b3 .bk-d>summary{background:var(--k-gray)}
.b-title{margin:0;padding:0;border:0;font-size:22px;font-weight:700;line-height:1.25;color:#fff}
.b-title::before{content:none}
.b-count{font-size:15px}.b-count b{font-size:22px;font-variant-numeric:tabular-nums}
.b-desc{flex:1 1 100%;font-size:14px;opacity:.95}
.b-chev{margin-left:auto;font-size:13px;opacity:.9;white-space:nowrap}
.bk-d[open] .b-chev{display:none}
.bk-d>summary .ico{background:#fff}
.b1 .bk-d>summary .ico{color:var(--k-red)}.b2 .bk-d>summary .ico{color:var(--k-amber-head)}.b3 .bk-d>summary .ico{color:var(--k-gray)}
.b-body{padding:12px 0 4px 16px;border-left:5px solid}
.b1 .b-body{border-color:var(--k-red)}.b2 .b-body{border-color:var(--k-amber-line)}.b3 .b-body{border-color:var(--k-gray-line)}
.b-none{margin:8px 0;color:var(--k-sub);font-size:13px}
.bk.b4{margin-top:40px}
.b4 .bk-d>summary{background:#fff;color:var(--k-navy);border:1.5px dashed var(--k-u-line)}
.b4 .b-title{color:var(--k-navy)}
.b4 .b-count{color:var(--k-sub)}.b4 .b-count b{color:#1d2633}
.b4 .b-desc{color:#3a4453;opacity:1}
.b4 .b-chev{color:var(--k-sub)}
.b4 .bk-d>summary .ico{color:var(--k-navy)}
.b-apart{padding:1px 8px;border:1px solid var(--k-u-line);border-radius:3px;font-size:12.5px;color:var(--k-sub);white-space:nowrap}
.b4 .b-body{border-left:5px dotted var(--k-u-line)}

.kd{margin:0 0 12px}
.kd>summary{list-style:none;display:flex;align-items:baseline;gap:8px;padding:9px 12px;border-bottom:3px solid;border-radius:4px 4px 0 0;cursor:pointer;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.kd>summary::-webkit-details-marker{display:none}
.kd>summary::before{content:"▸";font-size:15px}
.kd[open]>summary::before{content:"▾"}
.b1 .kd>summary{background:#fbeceb;border-color:var(--k-red)}.b1 .kd>summary::before{color:var(--k-red)}
.b2 .kd>summary{background:#fbf3dd;border-color:var(--k-amber-line)}.b2 .kd>summary::before{color:var(--k-amber)}
.b3 .kd>summary{background:var(--k-gray-bg);border-color:var(--k-gray-line)}.b3 .kd>summary::before{color:var(--k-gray)}
.b4 .kd>summary{background:#fff;border-bottom:2px dashed var(--k-u-line)}.b4 .kd>summary::before{color:var(--k-navy)}
.k-name{margin:0;padding:0;border:0;font-size:18px;font-weight:700;line-height:1.35;color:#1d2633}
.k-name::before{content:none}
.k-n{margin-left:auto;font-size:14px;color:var(--k-sub);white-space:nowrap}
.k-n b{font-size:18px;color:#1d2633;font-variant-numeric:tabular-nums}
.k-chev{font-size:12.5px;color:var(--k-sub);white-space:nowrap}
.kd[open] .k-chev{display:none}
.k-what{margin:8px 0 10px 14px;font-size:13px;color:var(--k-sub)}
.kd>.ord{margin-left:14px}
.ord{margin:0 0 10px;border:1px solid var(--k-line);border-radius:6px;background:#fff}
.ord>summary{list-style:none;display:grid;grid-template-columns:auto 1fr auto;gap:2px 8px;align-items:baseline;padding:10px 12px;cursor:pointer}
.ord>summary::-webkit-details-marker{display:none}
.ord>summary::before{content:"▸";color:var(--k-sub);font-size:14px}
.ord[open]>summary::before{content:"▾"}
.ord[open]>summary{border-bottom:1px solid var(--k-line)}
.o-name{font-size:16px;font-weight:700;color:var(--k-navy);line-height:1.4;overflow-wrap:anywhere}
.o-kind{display:inline-block;margin-right:6px;padding:0 6px;border:1px solid var(--k-line);border-radius:3px;font-size:12px;font-weight:400;color:var(--k-sub);vertical-align:2px;white-space:nowrap}
.o-n{font-size:14px;color:var(--k-sub);white-space:nowrap}.o-n b{color:#1d2633}
.o-gist{grid-column:2/4;font-size:13px;color:var(--k-sub)}
.ord[open] .o-gist{display:none}
.o-also{margin:0;padding:6px 12px 8px 34px;border-top:1px solid var(--k-weak);font-size:12.5px;color:var(--k-sub)}
.o-also+.o-also{border-top:0;padding-top:0}
.o-ntc{margin:0;padding:7px 12px 7px 34px;font-size:12.5px;color:var(--k-sub);background:#f5f8fd;border-bottom:1px solid var(--k-weak)}

.it{display:grid;grid-template-columns:96px minmax(0,1fr);gap:0 12px;margin-left:22px;padding:12px 12px 10px 0;border-top:1px solid var(--k-weak)}
.ord>summary+.it,.it.first-shown{border-top:0}
.it.hit{outline:2px solid var(--k-blue);outline-offset:4px;border-radius:4px}
.it-where{font-size:14px;font-weight:700;line-height:1.5;overflow-wrap:anywhere}
.it-where small{display:block;font-size:12px;font-weight:400;color:var(--k-sub)}
.nw{display:inline-block;margin-right:4px;padding:0 5px;border-radius:3px;background:var(--k-navy);color:#fff;font-size:11px;font-style:normal;font-weight:700;vertical-align:1px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.it-prob{margin:0;font-size:15px;font-weight:700;line-height:1.5}
.it-tags{margin:2px 0 0;font-size:12px;color:var(--k-sub);display:flex;flex-wrap:wrap;align-items:center;gap:3px 4px}
.kt{display:inline-block;padding:0 6px;border:1px solid var(--k-line);border-radius:10px;background:#fff;color:var(--k-sub);font-size:12px;line-height:1.6;white-space:nowrap}
.gr{display:inline-flex;align-items:center;gap:4px;padding:0 7px 0 3px;border:1px solid;border-radius:10px;background:#fff;font-size:12px;font-weight:700;line-height:1.6;white-space:nowrap;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.gr i{display:inline-grid;place-items:center;width:14px;height:14px;border-radius:50%;color:#fff;font-style:normal;font-size:10px;font-weight:700;line-height:1}
.gr.g1{color:var(--k-red);border-color:#e9b9b3}.gr.g1 i{background:var(--k-red)}
.gr.g2{color:var(--k-amber);border-color:#e6cd8c}.gr.g2 i{background:#b8860b;border-radius:3px}
.gr.g3{color:var(--k-gray);border-color:var(--k-gray-line)}.gr.g3 i{background:var(--k-gray);border-radius:3px}
.gr.g4{color:var(--k-navy);border:1px dashed var(--k-u-line)}.gr.g4 i{box-sizing:border-box;background:#fff;border:1px solid var(--k-navy);color:var(--k-navy)}
.kq{appearance:none;display:inline-grid;place-items:center;width:18px;height:18px;margin:0 3px 0 0;padding:0;border:1px solid var(--k-line);border-radius:50%;background:#fff;color:var(--k-blue);font:700 11px/1 inherit;cursor:pointer;position:relative}
.kq::after{content:"";position:absolute;inset:-9px}
.kq[aria-expanded=true]{background:var(--k-blue);border-color:var(--k-blue);color:#fff}
.it-basis{margin:8px 0 0;padding:8px 10px;border-radius:4px;background:var(--k-gray-bg);color:#3a4453;font-size:13px;line-height:1.65;overflow-wrap:anywhere;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.it-basis>div{display:grid;grid-template-columns:74px minmax(0,1fr);gap:0 6px}
.it-basis>div+div{margin-top:4px}
.it-basis b{color:var(--k-sub);font-weight:700}
.it-todo{margin:6px 0 0;padding:8px 10px;border:1px solid var(--k-blue-line);border-left:4px solid var(--k-blue);border-radius:4px;background:var(--k-blue-bg);font-size:14px;line-height:1.6;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.it-todo b{margin-right:8px;color:var(--k-blue);white-space:nowrap}
.it-foot{display:flex;flex-wrap:wrap;gap:4px 16px;margin:6px 0 0;font-size:12.5px}
.it-foot a,.it-foot button{appearance:none;border:0;background:none;padding:3px 0;color:var(--k-sub);font:inherit;font-size:12.5px;text-decoration:underline;text-underline-offset:2px;cursor:pointer}
.it-foot a:hover,.it-foot button:hover{color:var(--k-blue)}
.it-more{margin:6px 0 0;padding:8px 10px;border:1px solid var(--k-weak);border-radius:4px;background:#fff;font-size:13px;color:#3a4453}
.it-more p{margin:0}.it-more p+p{margin-top:4px}
html:not(.ck) .it-more[hidden]{display:block!important}
html:not(.ck) .it-foot button,html:not(.ck) .kq{display:none}
#kpop{position:absolute;z-index:10;max-width:320px;padding:10px 12px;border:1px solid var(--k-navy);border-radius:6px;background:#fff;box-shadow:0 4px 14px rgba(22,41,77,.18);font-size:13px;line-height:1.6;color:#1d2633}
#kpop b{display:block;margin:0 0 2px;color:var(--k-navy)}
@media (max-width:640px){
  .sum3{grid-template-columns:1fr}
  .sum3 .sc{padding:10px 12px}
  .sum-u{padding:8px 12px}.sum-u .u-what{flex:1 1 100%;margin-left:0}
  .sum3 .s-head{display:grid;grid-template-columns:1fr auto;align-items:center;gap:0 10px}
  .s-kinds{display:none}
  .k-name{font-size:16.5px}.k-n b{font-size:16.5px}
  .kd>summary{padding:8px 10px}
  .kd>.ord{margin-left:6px}.k-what{margin-left:6px}
  .sum3 .num{margin:0;text-align:right;grid-row:1/3;grid-column:2}
  .sum3 .what{grid-column:1}
  .sum3 .num b,.sum3 .s1 .num b{font-size:30px}
  .b-title{font-size:19px}
  .b-body{padding-left:10px;border-left-width:4px}
  .o-name{font-size:15.5px}
  .it{grid-template-columns:minmax(0,1fr);margin-left:12px;padding-right:10px}
  .it-where{margin-bottom:2px}.it-where small{display:inline;margin-left:4px}
  .it-basis>div{grid-template-columns:minmax(0,1fr)}
  .o-also{padding-left:12px}
}
@media print{.it-foot,.kq,.b-chev,.k-chev{display:none}.kd>summary{break-after:avoid}.it-more[hidden]{display:block!important}.ord,.it{break-inside:avoid}}
`;

/* 항목 안에서 도는 스크립트 — 자세히 펼치기, 꼬리표 옆 ? 도움말 풍선. 글자로 바꿔 넣으므로 바깥 변수를 쓰지 않는다 */
function itemsScript(TAGS) {
  var pop = document.createElement('div'); pop.id = 'kpop'; pop.setAttribute('role', 'tooltip'); pop.hidden = true; document.body.appendChild(pop);
  var popBtn = null;
  var closePop = function () { if (popBtn) popBtn.setAttribute('aria-expanded', 'false'); popBtn = null; pop.hidden = true; };
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target : e.target.parentElement; if (!t) return;
    var q = t.closest('.kq');
    if (q) {
      if (popBtn === q) return closePop();
      closePop();
      var tag = TAGS[q.dataset.tag]; if (!tag) return;
      var b = document.createElement('b'); b.textContent = tag[0]; pop.replaceChildren(b, tag[1]);
      pop.hidden = false;
      var r = q.getBoundingClientRect(), w = Math.min(320, innerWidth - 24);
      pop.style.width = w + 'px';
      pop.style.left = Math.max(12, Math.min(r.left + scrollX - 8, scrollX + innerWidth - w - 12)) + 'px';
      pop.style.top = r.bottom + scrollY + 8 + 'px';
      q.setAttribute('aria-expanded', 'true'); popBtn = q;
      return;
    }
    if (!t.closest('#kpop')) closePop();
    var btn = t.closest('[data-act="more"]'); if (!btn) return;
    var m = btn.closest('.it').querySelector('.it-more'); if (!m) return;
    m.hidden = !m.hidden; btn.setAttribute('aria-expanded', String(!m.hidden)); btn.textContent = m.hidden ? '자세히' : '자세히 접기';
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePop(); });
}
/** tags: 화면에 나온 꼬리표만 넘기면 된다 — { 열쇠: [이름, 도움말] } */
export const itemsJs = (tags = {}) => `(${itemsScript.toString()})(${JSON.stringify(tags).replace(/</g, '\\u003c')});\n`;
