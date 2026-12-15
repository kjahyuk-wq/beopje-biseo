/**
 * 고친 글에서 인용 조문의 항이 빠진 것 (2026. 12. 15. 학칙 개정안)
 * 현행 “「지방공무원 복무규정」 제7조의7제8항에 따른 자녀돌봄휴가”를 고치면서 새 글이 “제7조의7에 따른 가족돌봄휴가”로
 * 항을 잃었다 — 현행 복무규정에서 가족돌봄휴가는 제7조의7제9항. 항을 빼면 인용 범위가 조 전체로 넓어진다.
 * 판단은 코드로만(AI 호출 없음): 옛 글에 「법」 제N조제M항이 있었는데 새 글에는 같은 법 같은 조가 항 없이 남았으면 경고하고,
 * 현행 법령의 그 조에서 새 글의 낱말이 든 항을 찾아 맞는 항을 알려 준다(못 찾으면 확인하라고만).
 */

const CITE = /「([^」]+)」\s*(제\s*\d+\s*조(?:\s*의\s*\d+)?)(\s*제\s*\d+\s*항)?/g;
const sq = (s) => String(s ?? '').replace(/\s+/g, '');

function cites(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(CITE)) out.push({ law: sq(m[1]), lawName: m[1].trim(), jo: sq(m[2]), hang: m[3] ? sq(m[3]) : '' });
  return out;
}

/** 옛 글·새 글 → [{ lawName, jo, oldHang }] — 같은 법 같은 조가 새 글에서 항 없이 인용된 것 */
export function droppedHangs(oldText, newText) {
  const olds = cites(oldText), news = cites(newText);
  const out = [];
  for (const o of olds) {
    if (!o.hang) continue;
    const same = news.filter((n) => n.law === o.law && n.jo === o.jo);
    if (!same.length || same.some((n) => n.hang)) continue; // 새 글에 그 조가 없거나, 항을 적었으면(바꿨든 그대로든) 여기서 볼 일 아님
    if (!out.some((x) => x.law === o.law && x.jo === o.jo)) out.push({ law: o.law, lawName: o.lawName, jo: o.jo, oldHang: o.hang });
  }
  return out;
}

/** 조문 글(“① …\n② …”)에서 낱말이 든 항 번호들 */
export function hangsWith(articleText, words) {
  const lines = String(articleText ?? '').split('\n');
  const hangs = [];
  let cur = 0;
  const seen = new Set();
  for (const l of lines) {
    const m = l.match(/^\s*([①-⑳])/);
    if (m) cur = m[1].charCodeAt(0) - 0x2460 + 1;
    // 항마다 그 낱말이 처음 나온 자리만 본다 — “제9항에 따른 가족돌봄휴가”처럼 다른 항을 가리키며 처음 쓴 항(⑩)은 그 낱말을 정한 항이 아니다
    if (!cur || seen.has(cur)) continue;
    const L = sq(l);
    const at = words.map((w) => L.indexOf(sq(w))).filter((i) => i >= 0);
    if (!at.length) continue;
    seen.add(cur);
    if (!/제\d+항(?:에따른|의)$/.test(L.slice(0, Math.min(...at)))) hangs.push(cur);
  }
  return hangs;
}

/** 새 글에서 그 인용 바로 뒤 낱말(“… 제7조의7에 따른 가족돌봄휴가” → 가족돌봄휴가) */
export function wordsAfter(newText, jo) {
  const t = String(newText ?? '');
  const i = sq(t).indexOf(jo);
  if (i < 0) return [];
  const tail = sq(t).slice(i + jo.length).replace(/^(?:에따른|에따라|의)/, '');
  const w = tail.match(/^[가-힣]{2,12}?(?=를|을|의|에|와|과|및|로|으로|는|은|,|\)|$)/)?.[0] ?? tail.match(/^[가-힣]{2,12}/)?.[0];
  return w ? [w] : [];
}

/**
 * 고친 조문마다 항이 빠진 인용 — 현행 법령에서 맞는 항을 찾아 붙인다
 * @param rows [{ old: 옛 글, new: 새 글, where: '제8조제3항' }]
 * @param getLaw (name) => 법령({ articles: [{ label, text }] })
 * @returns [{ where, lawName, jo, oldHang, suggest: '제9항'|null, message }]
 */
export async function checkDroppedHangs(rows, getLaw) {
  const out = [];
  for (const r of rows) {
    for (const d of droppedHangs(r.old, r.new)) {
      let suggest = null;
      try {
        const law = await getLaw(d.lawName);
        const art = (law?.articles ?? []).find((a) => sq(a.label) === d.jo);
        const words = wordsAfter(r.new, d.jo);
        const hs = art && words.length ? hangsWith(art.text, words) : [];
        if (hs.length === 1) suggest = `제${hs[0]}항`;
      } catch { /* 조회 실패 — 확인하라고만 */ }
      const was = `「${d.lawName}」 ${d.jo}${d.oldHang}`;
      out.push({ ...d, where: r.where ?? '', suggest,
        message: `${r.where ? `${r.where}: ` : ''}${was}에서 항이 빠져 「${d.lawName}」 ${d.jo}로 바뀌었습니다 — ${suggest ? `현행 법령에서 그 내용은 ${d.jo}${suggest}입니다. “${d.jo}${suggest}”으로 적으세요` : '현행 법령에서 맞는 항을 찾아 적으세요'}` });
    }
  }
  return out;
}

const KEEP = new Set(['type', 'target', 'find', 'why', 'key', 'level', 'given', 'label', 'where', 'oldName']);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 띄어쓰기를 무시하고 “「법」 제N조”(뒤에 항이 없는 것)를 찾는 정규식 */
const citeRe = (lawName, jo) => new RegExp(`(「\\s*${[...sq(lawName)].map(esc).join('\\s*')}\\s*」\\s*${[...jo].map(esc).join('\\s*')})(?!\\s*의\\s*\\d)(?!\\s*제\\s*\\d+\\s*항)`, 'g');

/**
 * 맞는 항을 하나로 찾은 것(suggest)은 수정 지시의 새 글에 그 항을 넣어 고친다 — 지시의 찾을 글(find)·자리(target)는 그대로.
 * @returns { edits, fixed: [{ lawName, jo, oldHang, suggest }] } — 고친 곳이 없으면 fixed 빈 배열
 */
export function fixDroppedHangs(edits, drops) {
  const fixed = [];
  const out = (edits ?? []).map((e) => {
    let n = e;
    for (const d of drops.filter((x) => x.suggest)) {
      // 법령 이름까지 적은 글은 그 인용만. 지시의 찾을 글이 옛 인용(제7조의7제8항)을 담았으면 바꿀 글의 조 번호만 있어도 — “제7조의7제8항에 따른 자녀돌봄휴가”를 “제7조의7에 따른 …”로
      const own = sq(e.find).includes(d.jo + d.oldHang);
      const re = own ? new RegExp(`(${[...d.jo].map(esc).join('\\s*')})(?!\\s*의\\s*\\d)(?!\\s*제\\s*\\d+\\s*항)`, 'g') : citeRe(d.lawName, d.jo);
      for (const [k, v] of Object.entries(n)) {
        if (KEEP.has(k) || typeof v !== 'string' || !re.test(v)) continue;
        re.lastIndex = 0;
        n = { ...n, [k]: v.replace(re, `$1${d.suggest}`) };
        if (!fixed.some((f) => f.lawName === d.lawName && f.jo === d.jo)) fixed.push(d);
      }
    }
    return n;
  });
  return { edits: out, fixed };
}

/**
 * 새로 쓴 글의 인용 “「법」 제N조[제M항]에 따른 ○○” — 원래 글에 항이 있었든 없었든 늘 본다(말로 한 요청에도 항까지 맞게, 2026. 12. 15.).
 * 현행 법령의 그 조에서 ○○를 정한 항이 하나뿐이면
 *   항을 적지 않았으면 그 항을 채우고(fill), 다른 항을 적었으면 그 항으로 고친다(wrong — 법령이 바뀌어 항이 밀린 것).
 * 조에 항이 하나뿐이거나 ○○를 정한 항이 여럿·없으면 건드리지 않는다. 조 자체가 없으면 확인하라고만(missing).
 * @param rows [{ new: 새 글 }]  @param getLaw (name) => 법령
 * @returns [{ lawName, jo, hang: 적은 항|'', word, suggest, kind: 'fill'|'wrong'|'missing' }]
 */
export async function checkCiteHangs(rows, getLaw) {
  const RE = /「([^」]+)」\s*(제\s*\d+\s*조(?:\s*의\s*\d+)?)(\s*제\s*\d+\s*항)?(?!\s*제\s*\d+\s*호)\s*에\s*따른\s*([가-힣]{2,15}?)(?=를|을|의|에|와|과|및|로|으로|는|은|,|\s|\)|$)/g;
  const laws = new Map();
  const out = [];
  for (const r of rows) {
    for (const m of String(r.new ?? '').matchAll(RE)) {
      const lawName = m[1].trim(), jo = sq(m[2]), hang = m[3] ? sq(m[3]) : '', word = m[4];
      if (out.some((x) => x.lawName === lawName && x.jo === jo && x.word === word)) continue;
      if (!laws.has(lawName)) laws.set(lawName, await Promise.resolve().then(() => getLaw(lawName)).catch(() => null));
      const law = laws.get(lawName);
      if (!law?.articles?.length) continue; // 조회 실패 — 이름 확인은 인용 검사가 따로 한다
      const art = law.articles.find((a) => sq(a.label) === jo);
      if (!art) { out.push({ lawName, jo, hang, word, suggest: null, kind: 'missing' }); continue; }
      if ((String(art.text).match(/^\s*[①-⑳]/gm) ?? []).length < 2) continue;
      const hs = hangsWith(art.text, [word]);
      if (hs.length !== 1) continue;
      const suggest = `제${hs[0]}항`;
      if (hang === suggest) continue;
      out.push({ lawName, jo, hang, word, suggest, kind: hang ? 'wrong' : 'fill' });
    }
  }
  return out;
}

/** checkCiteHangs 결과를 수정 지시의 새 글에 넣는다 — “제N조[제M항]에 따른 ○○”가 붙어 있는 자리만(찾을 글 find는 그대로) */
export function fixCiteHangs(edits, found) {
  const fixed = [];
  const out = (edits ?? []).map((e) => {
    let n = e;
    for (const d of found.filter((x) => x.suggest)) {
      const sp = (s) => [...s].map(esc).join('\\s*');
      const re = new RegExp(`(${sp(d.jo)})(?:\\s*제\\s*\\d+\\s*항)?(?!\\s*의\\s*\\d)(\\s*에\\s*따른\\s*${sp(d.word)})`, 'g');
      for (const [k, v] of Object.entries(n)) {
        if (KEEP.has(k) || typeof v !== 'string') continue;
        const nv = v.replace(re, `$1${d.suggest}$2`);
        if (nv === v) continue;
        n = { ...n, [k]: nv };
        if (!fixed.includes(d)) fixed.push(d);
      }
      // 낱말만 바꾼 지시(“자녀돌봄휴가”를 “가족돌봄휴가”로)는 인용까지 넓혀 함께 고친다 — 앞 인용 “제N조제M항에 따른 ”을 찾을 글·바꿀 글 앞에 붙인다
      if (n === e && d.hang && n.type === 'replace' && typeof n.replace === 'string' && sq(n.replace).startsWith(sq(d.word)) && !sq(n.find).includes(d.jo)) {
        n = { ...n, find: `${d.jo}${d.hang}에 따른 ${n.find}`, replace: `${d.jo}${d.suggest}에 따른 ${n.replace}` };
        if (!fixed.includes(d)) fixed.push(d);
      }
    }
    return n;
  });
  return { edits: out, fixed };
}
