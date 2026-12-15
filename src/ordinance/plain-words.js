/**
 * 새로 쓰는 조문 글의 옛말 투 — 법제처 「알기 쉬운 법령 정비기준」(2026) 제2장 6. ‘법령문의 관용적 표현 등’(72쪽):
 * ‘내지’, ‘~에 의한’ 같은 옛말 투는 쉬운 표현으로 바꾼다. (2026. 12. 15.)
 * 뜻이 바뀔 걱정이 없는 꼴만 코드가 고친다 — 인용 뒤의 “에 의하여/의한”(→ 에 따라/따른), 조·항·호 사이의 “내지”(→ 부터 … 까지).
 * 그 밖의 “내지”·“에 의하여”는 고치지 않고 확인하라고만(놓침 금지 — 원인을 뜻하는 “사고에 의한”은 “로 인한”이 맞을 수 있다)
 */
export const PLAIN_BASIS = '법제처 「알기 쉬운 법령 정비기준」(2026) 제2장 6. 법령문의 관용적 표현 등, 72쪽';

const NUM = '제\\s*\\d+\\s*(?:조(?:\\s*의\\s*\\d+)?|항|호)(?:\\s*제\\s*\\d+\\s*(?:항|호))*';
const RANGE = new RegExp(`(${NUM})\\s+내지\\s+(${NUM})`, 'g');
// 인용(조·항·호, 법·영·규칙·조례, “정하는 바”) 바로 뒤의 “의 규정에 의하여/의한”, “에 의하여/의한”
const BY = /((?:제\s*\d+\s*(?:조(?:\s*의\s*\d+)?|항|호|목)|[가-힣]목|법|영|령|규칙|조례|」|바))(?:\s*의\s*규정)?\s*에\s*의(하여|한)/g;

/** 글 하나 → { text, fixed: [바꾼 것], left: [남은 옛말 투] } */
export function plainText(text) {
  const fixed = [];
  let t = String(text ?? '');
  t = t.replace(RANGE, (m, a, b) => { fixed.push(`“${m}” → “${a}부터 ${b}까지”`); return `${a}부터 ${b}까지`; });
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
