/**
 * 시행령ㆍ시행규칙 개정 — 모법(법률)을 인용한 조례까지 맞댄다(실제 입법예고안으로 잰 놓침, 2026. 12. 16.).
 *
 * 조례는 시행령을 적지 않고 모법 조항만 인용하는 일이 많다. 그 모법 조항의 세부 기준ㆍ위임을 시행령이 정하면,
 * 시행령이 바뀔 때 조례도 영향을 받는데 시행령 이름으로는 찾을 수 없다.
 *   - 「환경정책기본법 시행령」 별표 1(환경기준) 강화 → 「대전광역시 환경기본 조례」 제10조(법 제12조제3항 지역환경기준)와 별표
 *     (시행령 제2조: “「환경정책기본법」(이하 “법”이라 한다) 제12조제2항에 따른 환경기준은 별표 1과 같다”)
 *   - 「전통시장 및 상점가 육성을 위한 특별법 시행령」 제2조의2 단서(골목형상점가 요건을 조례로 달리 정함) 삭제
 *     → 법 제2조제2호의2만 인용하고 요건을 완화한 자치구 조례
 * 바뀐 시행령 단위의 첫머리 “법 제○조…에서/에 따른”(그 단위가 정하는 모법 조항)과, 바뀐 별표를 정한 조의 모법 조항을 모아,
 * 모법을 인용한 조례 가운데 그 조항을 인용한 것을 ‘확인’(중간)으로 올린다. 인용 문구가 틀린 것은 아니어서 높음으로 올리지 않고,
 * 부처 회신 의견 행도 만들지 않는다(우리 조례 확인 일 — opinion/draft.js). 별표를 정한 모법 조의 다른 항까지 넣는 것은 우리 판단.
 */
import { getLaw } from '../law/api.js';
import { locKey, within } from '../bill/location.js';
import { compact, escRe } from '../bill/text.js';

/** 시행령ㆍ시행규칙 이름 → 모법 이름(아니면 null) */
export const parentLawOf = (name) => {
  const m = String(name ?? '').match(/^(.+?)\s*시행(?:령|규칙)$/);
  return m ? m[1].trim() : null;
};

const NUM = String.raw`제(\d+)조(?:의(\d+))?(?:\s*제(\d+)항)?(?:\s*제(\d+)호(?:의(\d+))?)?`;
const toLoc = (m) => ({ doc: null, jo: +m[1], joSub: +(m[2] || 0), hang: +(m[3] || 0), ho: +(m[4] || 0), hoSub: +(m[5] || 0), mok: 0 });
// 단위 첫머리: 줄 처음, 항 번호(①), 조 머리 “제2조(제목)”, 호 번호(“1.”)
const HEAD = String.raw`(?:^|\n|[①-⑳]\s*|제\d+조(?:의\d+)?\s*\([^()]*\)\s*|\s\d+(?:의\d+)?\.\s+)`;

/**
 * 시행령 글에서 그 단위가 정하는(시행하는) 모법 조항 — 단위 첫머리의 위임 받는 꼴만:
 *   “법 제2조제2호의2에서 “대통령령으로 정하는 …”이란”, “「환경정책기본법」(이하 “법”이라 한다) 제12조제2항에 따른 환경기준은”
 * 글 가운데 지나가며 적은 법 조항(“법 제15조에 따른 허가를 받은 면적”)은 넣지 않는다 — 넣으면 그 조항을 인용한 조례가 모두 걸린다
 */
export function parentRefs(text, parent) {
  const name = [...compact(parent)].map(escRe).join('\\s*');
  const re = new RegExp(`${HEAD}(?:법|「\\s*${name}\\s*」(?:\\s*\\([^()]*\\))?)\\s*${NUM}[^에\\n]{0,20}에\\s*(?:서|따른|따라)`, 'g');
  return [...String(text ?? '').matchAll(re)].map(toLoc);
}

const annexNo = (s) => { const m = String(s ?? '').match(/^\s*별표\s*(\d+)(?:\s*의\s*(\d+))?/); return m ? `${m[1]}${m[2] ? '의' + m[2] : ''}` : null; };
const mentionsAnnex = (text, no) => new RegExp(`별표\\s*${no.replace('의', '\\s*의\\s*')}(?![\\d의])`).test(text);
const joOf = (l) => `${l.jo}-${l.joSub || 0}`;
const dedupe = (links) => { const seen = new Set(); return links.filter((l) => { const k = locKey(l.loc) + '|' + l.via; if (seen.has(k)) return false; seen.add(k); return true; }); };

/**
 * 바뀐 시행령 조ㆍ별표 → 모법 조항 고리 [{ loc(모법 조항), via(‘제2조의2’ㆍ‘별표 1(제2조)’), annex? }]
 * 조는 의안 글(개정문 본문ㆍ바꾸는 문구ㆍ대비표의 바뀐 단위)에서, 별표는 현행 시행령 본문(받을 수 있으면)에서 찾는다.
 */
export async function parentLinks(result, parent) {
  const ops = result.amend?.ops ?? [];
  const jos = new Map(); // 'jo-joSub' → { label, texts }
  const add = (loc, text) => { const k = joOf(loc); const e = jos.get(k) ?? { label: locKey({ jo: loc.jo, joSub: loc.joSub || 0 }), texts: [] }; if (text) e.texts.push(text); jos.set(k, e); };
  for (const op of ops) {
    if (!op.loc?.jo || op.loc.doc) continue;
    add(op.loc, [...(op.body ?? []), ...(op.pairs ?? []).flat()].join('\n'));
  }
  for (const c of result.table?.changes ?? []) {
    const l = c.newUnit?.loc ?? c.oldUnit?.loc ?? c.loc;
    if (!l?.jo || l.doc || !jos.has(joOf(l))) continue;
    add(l, [c.oldUnit?.raw ?? c.oldUnit?.text, c.newUnit?.raw ?? c.newUnit?.text].filter(Boolean).join('\n'));
  }
  const links = [];
  for (const e of jos.values()) for (const loc of parentRefs(e.texts.join('\n'), parent)) links.push({ loc, via: e.label });
  const annexes = [...new Set(ops.filter((op) => op.type === 'annex').map((op) => annexNo(op.text)).filter(Boolean))];
  if (!annexes.length) return dedupe(links);
  // 별표는 의안에 그 별표를 정한 조가 없으니 현행 시행령 본문에서 찾는다. 대비표 머리 “[별표 1] 환경기준(제2조 관련)”의 조도 본다
  let decree = null;
  try { decree = await getLaw(result.bill.lawName); } catch { decree = null; }
  for (const no of annexes) {
    const heads = (result.table?.rows ?? []).map((r) => r.old ?? '').filter((t) => new RegExp(`^\\[?\\s*별표\\s*${no}\\s*\\]`).test(t));
    const rel = heads.map((t) => t.match(/\(제(\d+)조(?:의(\d+))?\s*관련\)/)).filter(Boolean).map((m) => `${m[1]}-${+(m[2] || 0)}`);
    for (const a of decree?.articles ?? []) {
      if (!mentionsAnnex(a.text, no) && !rel.includes(joOf(a))) continue;
      for (const loc of parentRefs(a.text, parent)) links.push({ loc, via: `별표 ${no}(${a.label})`, annex: true });
    }
  }
  return dedupe(links);
}

/**
 * 조례가 인용한 모법 위치가 고리에 닿는가 — 그 조항 안쪽이거나,
 * 별표(기준표)를 정한 모법 조의 다른 항(제12조제2항 환경기준 ↔ 제12조제3항 지역환경기준 — 우리 판단)
 */
export function linkFor(citeLoc, links) {
  return links.find((l) => within(citeLoc, l.loc)
    || (l.annex && l.loc.hang && citeLoc.hang && citeLoc.jo === l.loc.jo && (citeLoc.joSub || 0) === (l.loc.joSub || 0)));
}
