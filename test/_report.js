/**
 * 시험 도우미 — 건강검진 보고서(세 칸) HTML에서 항목을 뽑는다.
 * 화면 틀은 칸 → 종류(details.kd) → 조례(details.ord) → 항목(article.it). 칸은 세 칸(1·2·3)과 넷째 칸 ‘자동 판정이 어려운 것’(4).
 * 항목 = { cat(종류 묶음 열쇠 — 넷째 칸에서는 ‘rights’·‘rightsrest’), grade(꼬리표: 고쳐야 함·확인 필요·참고·자동 판정 어려움), tags(규칙 종류 꼬리표), b(항목이 놓인 칸 1·2·3·4 — 원 판정 칸은 attrs.b), group(조례 이름), kind(조례·규칙·조례 없음 …), attrs(data-*), where, prob, todo, basis, more, text(글자만), html, isNew }
 */
const strip = (s) => String(s).replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const pick = (s, re) => strip(s.match(re)?.[1] ?? '');

export function reportItems(html) {
  const out = [];
  const at = html.indexOf('<div id="buckets">');
  if (at < 0) return out;
  const end = html.indexOf('<details class="donebox"', at);
  for (const sec of html.slice(at, end < 0 ? undefined : end).split('<section class="bk ').slice(1)) {
    const b = +sec.match(/data-b="(\d)"/)[1];
    // 종류 머리(details.kd)마다 잘라, 그 뒤에 오는 조례가 어느 종류에 드는지 적는다
    const parts = sec.split(/(?=<details class="kd" )/);
    for (const part of parts) for (const g of part.split('<details class="ord"').slice(1)) {
      const cat = part.match(/^<details class="kd" id="b\d-([a-z]+)"/)?.[1] ?? '';
      const m = g.match(/<span class="o-name"><span class="o-kind">([^<]*)<\/span>([\s\S]*?)<\/span><span class="o-n">/);
      const open = /^[^>]*\sopen/.test(g);
      for (const a of g.split('<article class="it"').slice(1)) {
        const one = a.slice(0, a.indexOf('</article>'));
        const attrs = Object.fromEntries([...one.slice(0, one.indexOf('>')).matchAll(/data-([a-z]+)="([^"]*)"/g)].map((x) => [x[1], strip(x[2])]));
        out.push({
          b, cat, group: strip(m?.[2] ?? ''), kind: m?.[1] ?? '', open, attrs, html: one, text: strip(one), isNew: /<em class="nw">새로<\/em>/.test(one),
          where: pick(one, /<div class="it-where">([\s\S]*?)<\/div>/), prob: pick(one, /<p class="it-prob">([\s\S]*?)<\/p>/), todo: pick(one, /<p class="it-todo"><b>이렇게 하세요<\/b>([\s\S]*?)<\/p>/),
          grade: pick(one, /<span class="gr g\d">([\s\S]*?)<\/span>/).replace(/^[!?i~]\s*/, ''),
          tags: [...one.matchAll(/<span class="kt">([^<]*)<\/span>/g)].map((x) => strip(x[1])),
          basis: pick(one, /<div class="it-basis">([\s\S]*?)<\/div>\s*<p class="it-todo">/), more: pick(one, /<div class="it-more" hidden>([\s\S]*?)<\/div>/),
        });
      }
    }
  }
  return out;
}

/** 머리 요약 세 칸의 숫자 — { 1: 건수, 2: 건수, 3: 건수 } */
export function reportCounts(html) {
  const nav = html.match(/<nav class="sum3"[\s\S]*?<\/nav>/)?.[0] ?? '';
  return Object.fromEntries([...nav.matchAll(/<b data-cnt="(\d)">([\d,]+)<\/b>/g)].map((m) => [m[1], +m[2].replace(/,/g, '')]));
}

/** 세 칸마다 항목 무게(data-n)의 합 — ‘자동 판정이 어려운 것’ 칸(data-fold) 항목은 세 칸 숫자에 세지 않으므로 뺀다 */
export const sumByBucket = (items) => items.reduce((m, x) => { if (!x.attrs.fold) m[x.b] = (m[x.b] ?? 0) + (+x.attrs.n || 1); return m; }, { 1: 0, 2: 0, 3: 0 });
/** 넷째 칸 ‘자동 판정이 어려운 것’ — { n(칸 머리에 적힌 수), top(맨 위 따로 적은 한 줄의 수), items: 그 안 항목 수, open(펼쳐져 있는가) } — 칸이 없으면 n·top은 0 */
export function reportUnsure(html) {
  const num = (m) => (m ? +m[1].replace(/,/g, '') : 0);
  const sec = html.match(/<section class="bk b4" id="b4" data-b="4"><details class="bk-d"( open)?>\s*<summary>[\s\S]*?<b data-cnt="4">([\d,]+)<\/b>/);
  return { n: sec ? +sec[2].replace(/,/g, '') : 0, top: num(html.match(/<a class="sum-u" href="#b4">[\s\S]*?<b data-cnt="4">([\d,]+)<\/b>/)), items: reportItems(html).filter((x) => x.b === 4).length, open: !!sec?.[1] };
}
/**
 * 종류 머리 — [{ b, key, name, n(머리에 적힌 수), open, what(펼치면 보이는 한 줄), head(머리 줄 HTML) }]
 * 요약의 종류 줄 — reportKindSummary(html) → { 'b1-cite': 3, … }
 */
export function reportKinds(html) {
  return [...html.matchAll(/<details class="kd" id="b(\d)-([a-z]+)" data-cat="[a-z]+"( open)?>\s*<summary>([\s\S]*?)<\/summary>\s*(?:<p class="k-what">([^<]*)<\/p>)?/g)].map((m) => ({
    b: +m[1], key: m[2], open: !!m[3], head: m[4], name: pick(m[4], /<h3 class="k-name">([^<]*)<\/h3>/), n: +pick(m[4], /<b data-kn>([\d,]+)<\/b>/).replace(/,/g, ''), what: strip(m[5] ?? ''),
  }));
}
export function reportKindSummary(html) {
  const nav = html.match(/<nav class="sum3"[\s\S]*?<\/nav>/)?.[0] ?? '';
  return Object.fromEntries([...nav.matchAll(/<a href="#(b\d-[a-z]+)"><span>[^<]*<\/span><span class="s-kn"><b data-kcnt="(b\d-[a-z]+)">([\d,]+)<\/b>건<\/span><\/a>/g)].map((m) => [m[1] === m[2] ? m[1] : 'x', +m[3].replace(/,/g, '')]));
}
export { strip };

/**
 * 보고서 안 스크립트(거르기·숫자 다시 세기)를 가짜 화면에 돌려 본다 — 브라우저 없이 실제 식이 맞는지 본다.
 * @param items [{ b(1·2·3·4), group, cat?(종류 — 같은 조례가 한 칸의 두 종류에 있으면 조례 줄이 둘), depts('가|나'), n, text, isNew?, gone?(해제되어 ‘검토 끝낸 것’으로 옮겨진 항목) }]
 * @returns { cnt: { 1, 2, 3 }(머리 요약에 적히는 글자), ords: { 1, 2, 3 }, unsure(‘자동 판정이 어려운 것’ 숫자 글자), unsureOrds, shown(거른 결과 줄), hidden: [감춰진 항목 번호] }
 */
export function runReportScript(html, items, { dept = '', q = '', fresh = false } = {}) {
  const src = html.match(/\((function reportScript\(\)[\s\S]*)\)\(\);<\/script>/)?.[1];
  if (!src) throw new Error('보고서 스크립트를 찾지 못함');
  const el = (extra = {}) => ({ hidden: false, open: false, textContent: '', dataset: {}, classList: { toggle() {}, add() {}, remove() {} }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], ...extra });
  const its = items.map((x) => el({ textContent: x.text ?? '', dataset: { depts: x.depts ?? '', n: String(x.n ?? 1), ...(x.isNew ? { new: String(x.newN ?? 1) } : {}) } }));
  const bks = [1, 2, 3, 4].map((b) => {
    const groups = new Map();
    items.forEach((x, i) => { if (x.b !== b || x.gone) return; const k = x.group + '\u0001' + (x.cat ?? ''); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(its[i]); });
    const ords = [...groups].map(([k, list]) => { const name = k.split('\u0001')[0], nameEl = el({ textContent: name }), gn = el(); return el({ dataset: { g: name }, querySelector: (s) => (s === '.o-name' ? nameEl : s === '[data-gn]' ? gn : null), querySelectorAll: (s) => (s === '.it' ? list : []) }); });
    const none = el(), det = el();
    return el({ dataset: { b: String(b) }, querySelector: (s) => (s === '.b-none' ? none : s === 'details' ? det : null), querySelectorAll: (s) => (s === '.ord' ? ords : []) });
  });
  const cnt = [1, 2, 3, 4].map((b) => el({ dataset: { cnt: String(b) } })), ords = [1, 2, 3, 4].map((b) => el({ dataset: { ords: String(b) } }));
  const byId = { dept: el({ value: dept }), q: el({ value: q }), newOnly: fresh ? el({ checked: true }) : null, shown: el() };
  const document = { getElementById: (id) => (id in byId ? byId[id] : el()), querySelectorAll: (s) => (s === '.bk' ? bks : s === '[data-cnt]' ? cnt : s === '[data-ords]' ? ords : []), querySelector: () => null };
  new Function('document', 'location', 'addEventListener', 'setTimeout', 'clearTimeout', `(${src})()`)(document, { hash: '' }, () => {}, () => 0, () => {});
  const read = (list, k) => Object.fromEntries(list.slice(0, 3).map((e) => [e.dataset[k], e.textContent]));
  return { cnt: read(cnt, 'cnt'), ords: read(ords, 'ords'), unsure: cnt[3].textContent, unsureOrds: ords[3].textContent, shown: byId.shown.textContent, hidden: its.map((e, i) => (e.hidden ? i : -1)).filter((i) => i >= 0) };
}
