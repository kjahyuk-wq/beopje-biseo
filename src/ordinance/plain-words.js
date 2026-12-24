/**
 * 새로 쓰는 조문 글의 옛말 투 — 법제처 「알기 쉬운 법령 정비기준」(2026) 제2장 6. ‘법령문의 관용적 표현 등’(72쪽):
 * ‘내지’, ‘~에 의한’ 같은 옛말 투는 쉬운 표현으로 바꾼다. (2026. 12. 15.)
 * 뜻이 바뀔 걱정이 없는 꼴만 코드가 고친다 — 인용 뒤의 “에 의하여/의한”(→ 에 따라/따른), 조·항·호 사이의 “내지”(→ 부터 … 까지).
 * 그 밖의 “내지”·“에 의하여”는 고치지 않고 확인하라고만(놓침 금지 — 원인을 뜻하는 “사고에 의한”은 “로 인한”이 맞을 수 있다)
 */
export const PLAIN_BASIS = '법제처 「알기 쉬운 법령 정비기준」(2026) 제2장 6. 법령문의 관용적 표현 등(72쪽)과 부록 정비 권고 용어';

const NUM = '제\\s*\\d+\\s*(?:조(?:\\s*의\\s*\\d+)?|항|호)(?:\\s*제\\s*\\d+\\s*(?:항|호))*';
const RANGE = new RegExp(`(${NUM})\\s+내지\\s+(${NUM})`, 'g');
// “대통령에 의하여”ㆍ“불법에 의한”처럼 낱말 끝 글자일 뿐인 것은 인용이 아니다.
// 인용(조·항·호, 법·영·규칙·조례, “정하는 바”) 바로 뒤의 “의 규정에 의하여/의한”, “에 의하여/의한”
const BY = /((?:제\s*\d+\s*(?:조(?:\s*의\s*\d+)?|항|호|목)|[가-힣]목|(?<![가-힣])(?:같은\s*|동)?(?:법|영|령)|(?:시행|법|대통령|총리|부)령|규칙|조례|」|(?<![가-힣])바))(?:\s*의\s*규정)?\s*에\s*의(하여|한)/g;

/** 글 하나 → { text, fixed: [바꾼 것], left: [남은 옛말 투] } */
export function plainText(text) {
  const fixed = [];
  let t = String(text ?? '');
  t = t.replace(RANGE, (m, a, b) => { fixed.push(`“${m}” → “${a}부터 ${b}까지”`); return `${a}부터 ${b}까지`; });
  // “날로부터”는 “날부터”(정비기준 부록 정비 권고 용어 3114번)
  t = t.replace(/(날|\d+\s*일)\s*로부터/g, (m, a) => { fixed.push(`“${m}” → “${a}부터”`); return `${a}부터`; });
  t = t.replace(BY, (m, a, k) => { const to = `${a}에 ${k === '하여' ? '따라' : '따른'}`; fixed.push(`“${m}” → “${to}”`); return to; });
  const left = [...new Set([...t.matchAll(/[^\s]*\s?(?:내지|에\s*의하여|에\s*의한)\s?[^\s]*/g)].map((m) => m[0].trim()))];
  return { text: t, fixed, left };
}

/** 수정 지시의 새 글(text·replace)에서 고친다 — 찾을 글(find)은 현행 그대로 */
export function fixPlainWords(edits) {
  const fixed = [], left = [];
  const out = (edits ?? []).map((e) => {
    let n = e;
    for (const k of ['text', 'replace']) {
      if (typeof n[k] !== 'string') continue;
      // 바꾸기는 현행에 이미 있던 옛말 투(찾을 글에도 있는 것)는 건드리지 않는다 — 이번에 새로 쓴 것만
      const r = plainText(n[k]);
      const had = k === 'replace' ? plainText(n.find ?? '').left : [];
      if (r.fixed.length && !(k === 'replace' && plainText(n.find ?? '').fixed.length)) { n = { ...n, [k]: r.text }; fixed.push(...r.fixed); }
      left.push(...r.left.filter((x) => !had.includes(x)));
    }
    return n;
  });
  return { edits: out, fixed: [...new Set(fixed)], left: [...new Set(left)] };
}

/*
 * 정비용어 — 법제처 ‘알법 정비용어’ 5,123건(config/plain-terms.json). 새로 쓴 글에 새로 들어온 용어만 짚는다(현행에 이미 있던 말은 그대로).
 * 고치지 않고 ‘확인’으로만 — 같은 글자라도 뜻이 다를 수 있다(‘유치’, ‘가장’). 두 글자 이하는 걸지 않는다(아래).
 * 「」 안(법령 이름)은 보지 않는다.
 */
import fs from 'node:fs';
let TERMS = null;
function terms() {
  if (TERMS) return TERMS;
  try { TERMS = JSON.parse(fs.readFileSync(new URL('../../config/plain-terms.json', import.meta.url), 'utf8')); }
  catch { TERMS = { terms: [] }; }
  return TERMS;
}
export const TERMS_BASIS = '법제처 ‘알법 정비용어’(알기 쉬운 법령 정비기준 제10판 증보판), https://opinion.lawmaking.go.kr/lmKnlg/rprTrm';
const JOSA = '(?:을|를|이|가|은|는|의|에|에게|에서|으로|로|와|과|도|만|및)?';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const count = (t, term) => {
  const short = term.replace(/\s/g, '').length <= 2;
  const re = short ? new RegExp(`(?:^|[\\s(“"'·ㆍ,])${esc(term)}${JOSA}(?=$|[\\s)”"',.])`, 'g') : new RegExp(esc(term), 'g');
  return (t.match(re) ?? []).length;
};
const plain = (t) => String(t ?? '').replace(/「[^」]*」/g, ' ');

/** 옛 글·새 글 → [{ term, to, note }] — 새 글에서 늘어난 정비 대상 용어 */
export function checkTerms(oldText, newText) {
  const o = plain(oldText), n = plain(newText);
  if (!n.trim()) return [];
  const out = [];
  for (const x of terms().terms) {
    if (!n.includes(x.t) || x.to.includes(x.t)) continue;
    // 두 글자 이하는 한자가 다른 같은 소리 낱말이 많아(‘시간’, ‘사유’) 글자만으로는 가릴 수 없다 — 걸지 않는다(우리 판단, 2026. 12. 15.)
    if (x.t.replace(/\s/g, '').length <= 2) continue;
    // 바꿀 말이 한자 덧붙이기뿐이면(‘○○(私有)’) 같은 소리 다른 뜻 구별용 — 걸지 않는다
    if (x.to.every((t) => t.startsWith(x.t + '('))) continue; // 바꿀 말에 자기 자신이 있으면(‘또는’) 쓰는 법 안내일 뿐 — 걸지 않는다
    if (count(n, x.t) > count(o, x.t)) out.push({ term: x.t, to: x.to, note: x.n ?? null });
  }
  // 긴 용어에 든 짧은 용어(‘가건물’ 안의 ‘건물’)는 뺀다
  return out.filter((a) => !out.some((b) => b !== a && b.term.length > a.term.length && b.term.includes(a.term)));
}
