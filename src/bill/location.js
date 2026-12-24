/**
 * 조문 위치 = { doc, jo, joSub, hang, ho, hoSub, mok }
 *   제36조의2제3항제1호의2가목 → { jo: 36, joSub: 2, hang: 3, ho: 1, hoSub: 2, mok: 1 }
 * doc은 '법률 제21238호 의료법 일부개정법률'처럼 시행 전 개정법률을 다시 고칠 때만 채운다.
 */
import { MOK, mokNum } from './text.js';

const LEVELS = ['jo', 'hang', 'ho', 'mok'];

export function locKey(l) {
  if (!l) return '';
  let s = l.doc ? `[${l.doc}] ` : '';
  if (l.jo) s += `제${l.jo}조${l.joSub ? '의' + l.joSub : ''}`;
  if (l.hang) s += `제${l.hang}항`;
  if (l.ho) s += `제${l.ho}호${l.hoSub ? '의' + l.hoSub : ''}`;
  if (l.mok) s += `${MOK[l.mok - 1]}목`;
  return s;
}

export function levelOf(l) {
  return l.mok ? 'mok' : l.ho ? 'ho' : l.hang ? 'hang' : 'jo';
}

/** 위치를 주어진 단계까지만 남긴다. upTo('hang')이면 조·항만 남는다. */
export function upTo(l, level) {
  const out = { doc: l.doc ?? null, jo: l.jo, joSub: l.joSub || 0, hang: 0, ho: 0, hoSub: 0, mok: 0 };
  const n = LEVELS.indexOf(level);
  if (n >= 1) out.hang = l.hang || 0;
  if (n >= 2) { out.ho = l.ho || 0; out.hoSub = l.hoSub || 0; }
  if (n >= 3) out.mok = l.mok || 0;
  return out;
}

/** child가 parent 아래(또는 같은 위치)에 있는가. 제2조는 제2조의2를 포함하지 않는다. */
export function within(child, parent) {
  if ((child.doc ?? null) !== (parent.doc ?? null)) return false;
  if (child.jo !== parent.jo || (child.joSub || 0) !== (parent.joSub || 0)) return false;
  if (parent.hang && child.hang !== parent.hang) return false;
  if (parent.ho && (child.ho !== parent.ho || (child.hoSub || 0) !== (parent.hoSub || 0))) return false;
  if (parent.mok && child.mok !== parent.mok) return false;
  return true;
}

const ABS = /^제(\d+)조(?:의(\d+))?(?:\s*제(\d+)항)?(?:\s*제(\d+)호(?:의(\d+))?)?(?:\s*([가나다라마바사아자차카타파하])목)?/;

function fromMatch(m, doc) {
  return { doc: doc ?? null, jo: +m[1], joSub: +(m[2] || 0), hang: +(m[3] || 0), ho: +(m[4] || 0), hoSub: +(m[5] || 0), mok: m[6] ? mokNum(m[6]) : 0 };
}

/**
 * 문장 앞머리의 위치 표현을 읽는다. '같은 조·같은 항·같은 호'는 직전 위치(ctx) 기준.
 * 반환 { loc, len } — len은 소비한 글자 수. 못 읽으면 null.
 */
export function parseLocAt(s, ctx) {
  let m = s.match(ABS);
  if (m) return { loc: fromMatch(m, ctx?.doc), len: m[0].length };
  if (!ctx) return null;
  if ((m = s.match(/^같은 조(?:\s*제(\d+)항)?(?:\s*제(\d+)호(?:의(\d+))?)?(?:\s*([가나다라마바사아자차카타파하])목)?/))) {
    return { loc: { ...upTo(ctx, 'jo'), hang: +(m[1] || 0), ho: +(m[2] || 0), hoSub: +(m[3] || 0), mok: m[4] ? mokNum(m[4]) : 0 }, len: m[0].length };
  }
  if ((m = s.match(/^같은 항(?:\s*제(\d+)호(?:의(\d+))?)?(?:\s*([가나다라마바사아자차카타파하])목)?/))) {
    return { loc: { ...upTo(ctx, 'hang'), ho: +(m[1] || 0), hoSub: +(m[2] || 0), mok: m[3] ? mokNum(m[3]) : 0 }, len: m[0].length };
  }
  if ((m = s.match(/^같은 호(?:\s*([가나다라마바사아자차카타파하])목)?/))) {
    return { loc: { ...upTo(ctx, 'ho'), mok: m[1] ? mokNum(m[1]) : 0 }, len: m[0].length };
  }
  // “제8조제2호가목 중 “A”를 “B”로 하고, 같은 목 중 “C”를 삭제한다” (2026. 12. 23.)
  if (ctx.mok && (m = s.match(/^같은 목(?![가-힣])/))) return { loc: { ...ctx }, len: m[0].length };
  return null;
}

/** '제9호', '제2항', '제1호의2', '제36조의3'처럼 기준 위치(base)에 상대적인 짧은 표현. */
export function parseRel(spec, base) {
  spec = spec.trim();
  let m = spec.match(ABS);
  if (m && m[0].length === spec.length) return fromMatch(m, base.doc);
  if ((m = spec.match(/^제(\d+)항$/))) return { ...upTo(base, 'jo'), hang: +m[1] };
  if ((m = spec.match(/^제(\d+)호(?:의(\d+))?$/))) return { ...upTo(base, 'hang'), ho: +m[1], hoSub: +(m[2] || 0) };
  if ((m = spec.match(/^([가나다라마바사아자차카타파하])목$/))) return { ...upTo(base, 'ho'), mok: mokNum(m[1]) };
  return null;
}
