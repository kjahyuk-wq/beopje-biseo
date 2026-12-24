/**
 * 위임조례 만들기 도우미 — 시행령까지 보기(설계 2.4)
 *   법률 이름을 받으면 같은 묶음의 시행령과 시행규칙을 함께 읽고, 시행령 이름을 받으면 본법도 읽는다.
 *   “대통령령으로 정하는 바에 따라 조례로 정한다”(viaDecree)면 시행령에서 그 법 조문을 가리키는 조(“법 제11조제5항에 따라”)를 찾아
 *   ‘시행령이 먼저 정한 것’으로 함께 보인다. 못 찾으면 “직접 확인하세요”.
 *   조례는 시행령이 정한 내용을 되풀이하지 않고 그 틀 안에서 남은 것을 정한다(길라잡이 200쪽, 법제처 2014. 2. 7. 회신 14-0026 의견제시 사례).
 */
export const DECREE_BASIS = '길라잡이 200쪽(법령이 이미 정한 사항을 조례에 다시 적지 않음 — 법제처 2014. 2. 7. 회신 14-0026 의견제시 사례)';
export const DECREE_NOT_FOUND = '시행령에서 관련 조문을 찾지 못했습니다. 직접 확인하세요.';
export const DECREE_NOT_READ = '시행령을 읽지 못했습니다. 직접 확인하세요.';
export const DECREE_LOOSE = '시행령에 같은 조를 가리키는 조문이 있지만 이 항을 적은 것은 아닙니다(항을 적지 않았거나 다른 항). 이 사항에 대한 것인지 직접 확인하세요.';

const key = (s) => String(s ?? '').replace(/\s+/g, '');
export const baseLawName = (name) => String(name ?? '').replace(/\s*시행(?:령|규칙)$/, '');

/**
 * 법령 묶음 읽기 — 본법, 시행령, 시행규칙(없으면 건너뜀)
 * @param lookups { getLaw }  (src/law/api.js — 시험에서는 바꿔 끼운다)
 * @returns { laws: [법령…](본법부터), missing: [이름…] }
 */
export async function lawBundle(name, { getLaw }) {
  const base = baseLawName(name);
  const laws = [], missing = [];
  for (const n of [base, `${base} 시행령`, `${base} 시행규칙`]) {
    let l = null;
    try { l = await getLaw(n); } catch { l = null; }
    // 검색이 비슷한 다른 법령을 돌려주면 받지 않는다
    if (l && key(l.name) === key(n)) laws.push(l);
    else missing.push(n);
  }
  return { laws, missing };
}

/** 조문 열쇠 “제11조제5항” → { jo, sub, hang } */
const parseAt = (at) => { const m = String(at).match(/^제(\d+)조(?:의(\d+))?(?:제(\d+)항)?/); return m ? { jo: +m[1], sub: m[2] ? +m[2] : 0, hang: m[3] ? +m[3] : 0 } : null; };

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * 시행령 조문 가운데 본법 그 조(항)를 가리키는 것(Codex 검토 9)
 *   match: 'exact'(항까지 맞음) → 'jo'(항을 적지 않음) → 'otherHang'(같은 조의 다른 항) 차례.
 *   다른 항만 가리켜도 버리지 않는다 — 고향사랑 기부금법 시행령 제7조(고향사랑기금의 관리ㆍ운용)는 법 제11조제1항ㆍ제3항을 가리키지만
 *   법 제11조제5항(관리ㆍ운용 위임)과 바로 이어진다(놓침 금지). 다만 ‘먼저 정한 것’이라고 단정하지 않고 확인으로 둔다(linkDecree).
 *   “법 제11조”뿐 아니라 법 이름을 다 쓴 “「○○법」 제11조”도 찾는다.
 */
export function decreeArticlesFor(decree, at) {
  const p = parseAt(at);
  if (!decree || !p) return [];
  const full = `「\\s*${[...String(baseLawName(decree.name)).replace(/\s+/g, '')].map(esc).join('\\s*')}\\s*」`;
  const joRe = new RegExp(`(?:(?<![가-힣])법|${full})\\s*제${p.jo}조${p.sub ? `의${p.sub}` : '(?!의\\d)'}(?!\\d)((?:\\s*제\\d+항(?:제\\d+호)?(?:까지)?(?:\\s*(?:및|와|과|또는|부터|[,ㆍ·])(?=\\s*제\\d+항))?)*)`, 'g');
  const own = key(baseLawName(decree.name));
  // “법 제11조제1항 및 제5항”, “법 제11조제3항부터 제5항까지”의 항을 모두
  const hangsOf = (s) => { const out = []; for (const m of s.matchAll(/제(\d+)항(?:제\d+호)?(\s*부터)?/g)) { const n = +m[1]; if (out.range) for (let i = out.range + 1; i < n; i++) out.push(i); out.push(n); out.range = m[2] ? n : 0; } return out; };
  // “「지방재정법」 제3조 및 같은 법 제11조”의 “같은 법”은 앞에 적은 그 법이다
  const ours = (text, m) => { if (!/(?:같은|동)\s*$/.test(text.slice(0, m.index))) return true; const q = [...text.slice(0, m.index).matchAll(/「([^」]+)」|(?<![가-힣]|같은\s*|동\s*)법\s*제\d+조/g)].at(-1)?.[1]; return !q || key(q) === own; };
  const exact = [], loose = [], other = [];
  for (const a of decree.articles ?? []) {
    const ms = [...String(a.text).matchAll(joRe)].filter((m) => ours(String(a.text), m)).map((m) => hangsOf(m[1]));
    if (!ms.length) continue;
    const hit = { law: decree.name, at: a.label, title: a.title ?? '', text: String(a.text).replace(/\n/g, ' ').slice(0, 240) };
    if (!p.hang || ms.some((h) => h.includes(p.hang))) exact.push({ ...hit, match: 'exact' });
    else if (ms.some((h) => !h.length)) loose.push({ ...hit, match: 'jo' });
    else other.push({ ...hit, match: 'otherHang' });
  }
  return [...exact, ...loose, ...other].slice(0, 3);
}

/**
 * 맡긴 사항에 시행령 잇기 — viaDecree인 줄에 decree(시행령이 먼저 정한 조) 또는 decreeNote(직접 확인)
 * @param res mandates()의 결과
 * @param laws 읽은 법령 묶음
 */
export function linkDecree(res, laws) {
  const items = res.items.map((x) => {
    if (!x.viaDecree) return x;
    const decree = laws.find((l) => key(l.name) === key(`${baseLawName(x.law)} 시행령`));
    if (!decree) return { ...x, decree: null, decreeNote: DECREE_NOT_READ, decreeBasis: DECREE_BASIS };
    const found = decreeArticlesFor(decree, x.at);
    if (!found.length) return { ...x, decree: null, decreeNote: DECREE_NOT_FOUND, decreeBasis: DECREE_BASIS };
    // 항까지 맞는 조가 없으면(항을 적지 않았거나 다른 항) 단정하지 않는다(Codex 검토 9)
    return found.some((f) => f.match === 'exact')
      ? { ...x, decree: found, decreeNote: '시행령이 먼저 정한 것입니다. 조례에는 이것을 되풀이하지 말고 남은 것을 정하세요.', decreeBasis: DECREE_BASIS }
      : { ...x, decree: found, decreeNote: DECREE_LOOSE, decreeBasis: DECREE_BASIS };
  });
  return { ...res, items };
}
