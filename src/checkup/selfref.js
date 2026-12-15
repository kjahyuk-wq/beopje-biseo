/**
 * 조례 안 인용·충돌(참고) — 건강검진에 덧붙이는 묶음. 자치법규가 자기 조문을 가리킨 곳(“제8조에 따른”, “제2항”, “같은 조 제3항”)이
 * 그 자치법규 현행 본문에 실제로 있는지 본다. 판정은 규칙만 쓰며, 결과는 r.selfRefs에 따로 담는다
 * (issues·summary·정비안·전국 현황에는 넣지 않는다).
 *
 *   확실(sure)       없는 조를 가리킴, “삭제”된 조를 가리킴
 *   확인 필요(check)  그 조에 없는 항·호를 가리킴 (항·호 나누기가 원문 표기에 따라 빗나갈 수 있어 사람이 본다)
 *
 * 이 자치법규 밖을 가리키는 인용은 뺀다 — 「법령」 제N조, 약칭(이하 “법”·“영”·“규칙”·“조례”) 제N조, 같은 법 제N조와 그에 이어진
 * “및 제2항”·“ㆍ제6호”·“같은 조 제7호”, “조례 제N조”(시행규칙이 상위 조례를), 부칙 제N조, 종전 제N조, 따옴표 안 글,
 * 별지 제N호 서식, 별표 N 제K호, “법률 제12345호” 같은 공포번호.
 * 범위 “제33조부터 제44조까지” 사이에 든 조는 삭제됐어도 오류로 보지 않는다(양 끝만 본다).
 * 덧붙인 주석(“[종전 제N조에서 이동]”, “<개정 …>”)과 ①을 닮은 원문자(➀ 등)는 조문 구조화(structureOrdinance)가 미리 정리한다.
 */
import { structureOrdinance } from '../ordinance/structure.js';
import { maskExternal, internalCites, hoUnder, blank } from '../ordinance/xref.js';
import { lawAbbrs, externalCite, fineWon } from '../enact/check.js';
import { locKey } from '../bill/location.js';
import { citedLaws } from '../impact/citations.js';
import { iGa, finalConsonant } from '../ordinance/josa.js';
import { CIRCLED, compact } from '../bill/text.js';

const ART = String.raw`제\s*\d+\s*조(?:\s*의\s*\d+)?(?:\s*제\s*\d+\s*항)?(?:\s*제\s*\d+\s*호(?:\s*의\s*\d+)?)?(?:\s*[가-하]\s*목)?`;
const PART = String.raw`(?:같은\s*조\s*)?제\s*\d+\s*항(?:\s*제\s*\d+\s*호(?:\s*의\s*\d+)?)?|제\s*\d+\s*호(?:\s*의\s*\d+)?`;
const JOIN = String.raw`(?:및|ㆍ|·|,|부터|와|과|또는|이나)`;
const CHAIN = String.raw`${ART}(?:\s*${JOIN}\s*(?:${ART}|${PART}))*(?:\s*까지)?`;
// 조 번호 앞에 붙으면 이 자치법규 밖(또는 옛 판)을 가리키는 말
const OUTSIDE = new RegExp([
  // 같은 조례·동 규칙·같은 규정 — 앞에 인용한 다른 자치법규·법령
  String.raw`(?<![가-힣])(?:같은|동)\s*(?:조례|규칙|규정|법률|법|영)(?:\s*시행(?:령|규칙))?\s*${CHAIN}`,
  // “조례 제3조”(시행규칙이 상위 조례를), “운영규정 제5조”, “부칙 제2조”, 훈령·지침·정관·협약 — “이 조례”는 maskExternal이 먼저 가린다
  //   “대전광역시 포상 조례(이하 “조례”라 한다) 제6조제2항”처럼 이름 뒤 괄호가 끼어도
  String.raw`(?<![가-힣])[가-힣]*(?:조례|규정|지침|고시|훈령|예규|요령|정관|협약|협정|규약|세칙|부칙)\s*(?:\([^()]*\)\s*)?${CHAIN}`,
  // 종전의 제N조 — 옛 판
  String.raw`종전(?:의)?\s*(?:규정\s*)?${CHAIN}`,
].join('|'), 'g');
// 조·항·호로 읽히면 안 되는 번호 — 공포번호(법률 제12345호), 서식 번호(별지 제7호 및 제8호서식), 별표 안 번호(별표 1 제18호), 연도 붙은 번호
const NO = String.raw`(?:제\s*)?\d+\s*호(?:\s*의\s*\d+)?`;
const NOT_LOC = new RegExp([
  String.raw`(?:법률|대통령령|총리령|부령|령|조례|규칙|고시|훈령|예규|공고|지침)\s*제\s*[\d-]+\s*호`,
  String.raw`별지\s*${NO}(?:\s*${JOIN}\s*${NO})*(?:\s*까지)?(?:\s*(?:의\s*)?서식)?`,
  String.raw`제\s*\d+\s*호(?:\s*의\s*\d+)?\s*서식`,
  // 별표 1 제18호가목, 별표 2의 비고란의 제4호, 별표 3 제2호가목ㆍ나목, 제4호가목ㆍ나목 및 제8호
  String.raw`별표\s*\d+(?:\s*의\s*\d+)?\s*(?:의\s*)?(?:비고(?:란)?\s*(?:의\s*)?)?(?:${PART})(?:\s*(?:[가-하]\s*목\s*(?:\d+\))?\s*)?(?:${JOIN}\s*(?:[가-하]\s*목\s*(?:\d+\))?\s*)?)*(?:${PART}))*`,
  // 표 안 번호 — “(별표 1) 비고 제10호”, “같은 표 제21호”, “별표 2 Ⅱ의 제1호”
  String.raw`(?:비고(?:란)?|같은\s*(?:별\s*)?표|[Ⅰ-Ⅻ]+)\s*(?:의\s*)?(?:${PART})(?:\s*${JOIN}\s*(?:${PART}))*`,
  String.raw`제\s*\d{4}\s*-\s*\d+\s*호`, String.raw`제\s*\d{3,}\s*호`,
].join('|'), 'g');
// 따옴표 안 글 (개정 문구·정의한 낱말)
const QUOTED = /“[^”\n]*”|‘[^’\n]*’|"[^"\n]*"/g;
// 바깥 인용과 그 뒤 위치를 잇는 말 — 목·단서·본문·“각 호 외의 부분”·“각 호(”·여는 괄호도 건너뛴다
const JOINER = /(?:및|ㆍ|·|,|또는|와|과|부터|이나|까지(?:의\s*규정)?|[가-하]\s*목|\d+\)|본문|단서|전단|후단|각\s*[항호목]\s*외의\s*부분|각\s*[항호목]\s*(?:의\s*)?(?:\(|중)|\(|의)$/;
// 앞 인용에 이어진 위치인가 (사이 글)
const CHAINED_GAP = /^\s*(?:까지(?:의\s*규정)?\s*)?(?:및|ㆍ|·|,|또는|와|과|부터|이나)\s*$/;
// 다른 자치법규를 고치는 글이 조문에 섞여 든 것(“제16조제2항제9호를 삭제하고, 같은 항 제6호부터 …”) — 그 번호는 이 자치법규 것이 아니다
const AMENDING = /(?:을|를)\s*삭제하고|다음과\s*같이\s*(?:한다|신설한다|개정한다)|각각\s*제\s*\d+\s*[조항호]/;
const ANY = new RegExp(String.raw`같은\s*(?:조|항)\s*(?:${PART})|${ART}|${PART}`, 'g');

/** 바깥 인용·따옴표·번호를 같은 길이 빈칸으로 가린 글 */
function maskSelf(text, external) {
  const orig = String(text ?? '');
  let t = maskExternal(orig, external).replace(QUOTED, blank).replace(OUTSIDE, blank).replace(NOT_LOC, blank);
  // 바깥 인용에 이어진 위치도 가린다 — “법 제4조제1항제4호ㆍ제6호ㆍ제10호”, “법 제25조부터 제28조까지, 제29조”,
  // “「관광진흥법」 제2조제6호에 따른 관광지 또는 같은 조 제7호” (앞에서부터 차례로 — 가린 것에 또 이어진 것까지)
  for (const m of [...t.matchAll(ANY)]) {
    const same = /^같은/.test(m[0]) || /같은\s*조\s*$/.test(t.slice(0, m.index));
    if (same ? sameArticleBase(orig, t, m.index, {}) === null : chainedToOutside(orig, t, m.index)) t = t.slice(0, m.index) + blank(m[0]) + t.slice(m.index + m[0].length);
  }
  return t;
}

/** 인용 바로 앞이 (가려진) 바깥 인용에 “및·,·와” 따위로 이어진 것인가 — “법 제5조제1항 및 제2항”의 제2항은 법의 것 */
function chainedToOutside(orig, masked, i) {
  let j = i;
  for (;;) {
    while (j > 0 && /\s/.test(masked[j - 1])) {
      // 원문에는 글자가 있는데 가려진 자리 — 바깥 인용이 바로 앞에서 끝남
      if (!/\s/.test(orig[j - 1])) return true;
      j--;
    }
    const m = masked.slice(0, j).match(JOINER);
    if (!m) return false;
    j -= m[0].length;
  }
}

/** “같은 조 …”가 가리키는 조 — 같은 마디에서 앞서 인용한 가장 가까운 조(바깥 인용이면 null, 없으면 지금 위치 at) */
function sameArticleBase(orig, masked, i, at) {
  const before = [...orig.slice(0, i).matchAll(/제\s*(\d+)\s*조(?:\s*의\s*(\d+))?(?:\s*제\s*(\d+)\s*항)?/g)].pop();
  if (!before) return at;
  if (/^\s+$/.test(masked.slice(before.index, before.index + before[0].length))) return null;
  return { jo: +before[1], joSub: +(before[2] || 0), hang: +(before[3] || 0) };
}

const snippet = (text, at = 0, max = 150) => {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const from = Math.max(0, Math.min(at - 50, s.length - max));
  return (from > 0 ? '…' : '') + s.slice(from, from + max) + (from + max < s.length ? '…' : '');
};
const kindWord = (name) => (/규칙$/.test(name ?? '') ? '규칙' : '조례');
const eunNeun = (w) => (finalConsonant(w) ? '은' : '는');
const joLabelOf = (l) => `제${l.jo}조${l.joSub ? '의' + l.joSub : ''}`;

/** 같은 문장(“다.”로 끊음)에서 i 앞에 있는 바깥 조 인용 — [{ jo, end }] */
function outsideBefore(orig, masked, i) {
  const from = Math.max(0, orig.lastIndexOf('다.', i - 1) + 2);
  const out = [];
  for (const m of orig.slice(from, i).matchAll(/제\s*(\d+)\s*조/g)) {
    const at = from + m.index;
    if (/^\s+$/.test(masked.slice(at, at + m[0].length))) out.push({ jo: +m[1], end: at + m[0].length });
  }
  return out;
}

// “제8조 삭제 <2020. 1. 1.>”처럼 날짜만 꺾쇠로 붙은 삭제 조도 삭제로 (구조화는 “<개정 …>”만 지운다)
const isDeleted = (a) => a.deleted || (a.units.length === 1 && /^삭\s*제\.?\s*(?:[<[(＜][^>\])＞]*[>\])＞]\s*)*$/.test(a.units[0].text ?? ''));

/**
 * 자치법규 하나의 조문 지도 — 조마다 삭제 여부, 읽어 낸 단위 열쇠, 원문에 보이는 항(원문자)·호 번호
 * (항·호 나누기가 원문 표기 때문에 빗나갔는지 볼 때 — “별표 12. 문장”처럼 번호가 앞 글에 붙은 원문)
 */
export function docIndex(ord, st = structureOrdinance(ord)) {
  const arts = new Map();
  st.articles.forEach((a, i) => {
    const raw = String(ord.articles?.[i]?.text ?? '').replace(/[ⓛ➀-➉]/g, (c) => (c === 'ⓛ' ? '①' : CIRCLED[c.codePointAt(0) - 0x2780]));
    arts.set(`${a.jo}-${a.joSub || 0}`, {
      deleted: isDeleted(a),
      keys: new Set(a.units.map((u) => u.key)),
      hangs: a.units.filter((u) => u.level === 'hang').length,
      hos: a.units.filter((u) => u.level === 'ho').map((u) => u.loc.hang || 0),
      rawHang: new Set([...raw].filter((c) => CIRCLED.includes(c)).map((c) => CIRCLED.indexOf(c) + 1)),
      // 앞 글에 붙은 번호(“별표 12.”의 2, “100분의 1002.”의 2)도 세도록 끝자리부터 잘라 둔다
      rawHo: new Set([...raw.matchAll(/(\d+)(의\d+)?\.(?!\d)/g)].flatMap((m) => [...m[1]].map((_, i) => m[1].slice(i).replace(/^0+(?=\d)/, '') + (m[2] ?? '')))),
    });
  });
  return { name: ord.name, mst: ord.mst, link: ord.link, arts };
}

/**
 * 가리킨 곳 loc이 doc에 있는지 — 없으면 { level: 'jo'|'deleted'|'hang'|'ho', reason }, 있거나 나누기가 빗나간 것이면 null
 * where: 이유 문장에서 그 자치법규를 부르는 말 (“이 조례”, “「…」”)
 */
function judge(doc, loc, where) {
  const art = doc.arts.get(`${loc.jo}-${loc.joSub || 0}`);
  const jl = joLabelOf(loc);
  if (!art) return { level: 'jo', reason: `${jl}${iGa(jl)} ${where}에 없습니다` };
  if (art.deleted) return { level: 'deleted', reason: `${where}의 ${jl}${eunNeun(jl)} “삭제”된 조입니다` };
  const key = (l) => locKey({ ...l, doc: null });
  if (loc.hang && !art.keys.has(key({ ...loc, ho: 0, hoSub: 0, mok: 0 }))) {
    if (art.hangs && art.rawHang.has(loc.hang)) return null; // 원문에는 그 항이 있다 — 나누기가 빗나간 것
    return { level: 'hang', reason: art.hangs ? `${jl}에는 항이 ${art.hangs}개뿐입니다` : `${jl}${eunNeun(jl)} 항으로 나뉘어 있지 않습니다${art.hos.length ? '(호로만 되어 있음)' : ''}` };
  }
  if (loc.ho && !art.keys.has(key({ ...loc, mok: 0 }))) {
    const n = art.hos.filter((h) => h === (loc.hang || 0)).length;
    if (n && art.rawHo.has(`${loc.ho}${loc.hoSub ? '의' + loc.hoSub : ''}`)) return null;
    const parent = key({ ...loc, ho: 0, hoSub: 0, mok: 0 });
    return { level: 'ho', reason: !art.hos.length ? `${jl}에는 호가 없습니다` : !loc.hang && art.hangs ?`${jl}${eunNeun(jl)} 항으로 나뉘어 있어 호를 가리킬 때는 항까지 적어야 합니다`
      : n ? `${parent}에는 ${loc.hoSub ? `그런 가지번호 호가 없습니다(호 ${n}개)` : `호가 ${n}개뿐입니다`}` : `${parent}${eunNeun(parent)} 호로 나뉘어 있지 않습니다` };
  }
  return null;
}

/**
 * 한 자치법규 안의 인용 점검
 * @param ord getOrdinance 결과 { name, articles: [{ label, title, text }] }
 * @param doc docIndex(ord) — 없으면 만든다
 * @param st structureOrdinance(ord) — 이미 구조화했으면 넘긴다 (건강검진이 자치법규마다 두 번 구조화하지 않게)
 * @returns [{ where, title, text, cite, target, verdict: 'sure'|'check', reason, kind: 'self' }]
 */
export function selfRefsOf(ord, doc = null, st = structureOrdinance(ord)) {
  doc ??= docIndex(ord, st);
  const external = externalCite(lawAbbrs((ord.articles ?? []).map((a) => a.text).join('\n')));
  const out = [];
  for (const a of st.articles) {
    if (isDeleted(a)) continue;
    for (const u of a.units) {
      const orig = String(u.text ?? '');
      if (!/제\s*\d+\s*[조항호]/.test(orig) || AMENDING.test(orig)) continue;
      const masked = maskSelf(orig, external);
      let prev = null; // 앞 인용 { end, loc }
      for (const c of internalCites(masked, u.loc, { hoHere: hoUnder(a.units, u.loc) })) {
        if (c.inRange) continue; // “제33조부터 제44조까지” 사이 — 삭제된 조가 끼어 있어도 범위는 그대로 맞다
        const before = masked.slice(0, c.index);
        const rel = c.text.replace(/^같은\s*[조항]\s*/, '');
        const relative = /^제\s*\d+\s*[항호]/.test(c.text);
        const hangCite = /^제\s*\d+\s*항/.test(rel);
        let loc = c.loc;
        const paren = before.match(/제\s*(\d+)\s*조(?:\s*의\s*(\d+))?(?:\s*제\s*(\d+)\s*항)?\s*\([^()]*$/);
        if (/^같은\s*조/.test(c.text) || /같은\s*조\s*$/.test(before)) {
          // “같은 조 제3항”, “같은 조 제7호” — 앞서 인용한 가장 가까운 조
          const base = sameArticleBase(orig, masked, c.index, null);
          if (base) loc = { ...loc, jo: base.jo, joSub: base.joSub, ...(hangCite ? {} : { hang: base.hang }) };
        } else if (/^같은\s*항/.test(c.text) || /같은\s*항\s*$/.test(before)) {
          // “제2항에도 불구하고 같은 항 제3호” — 앞서 인용한 가장 가까운 항
          const h = [...orig.slice(0, c.index).matchAll(/(?:제\s*(\d+)\s*조(?:\s*의\s*(\d+))?\s*)?제\s*(\d+)\s*항/g)].pop();
          if (h) loc = { ...loc, ...(h[1] ? { jo: +h[1], joSub: +(h[2] || 0) } : {}), hang: +h[3] };
        } else if (relative && paren) {
          // “제35조(제2호부터 제4호까지에 한한다)” — 괄호 앞 조의 항·호
          loc = { ...loc, jo: +paren[1], joSub: +(paren[2] || 0), ...(hangCite ? {} : { hang: +(paren[3] || 0) }) };
        } else if (relative && prev && CHAINED_GAP.test(masked.slice(prev.end, c.index))) {
          // “제3조제2항부터 제4항까지 및 제6항” — 앞 인용의 조(·항)에 이어짐
          loc = { ...loc, jo: prev.loc.jo, joSub: prev.loc.joSub, ...(hangCite ? {} : { hang: prev.loc.hang }) };
        }
        prev = { end: c.index + c.len, loc };
        // “제3조의 119시민수상구조대”처럼 “의” 뒤를 띄어 쓴 것은 가지번호가 아닐 수 있다 — 본조가 있으면 본조로
        if (loc.joSub && !doc.arts.has(`${loc.jo}-${loc.joSub}`) && /조\s*의\s+\d/.test(c.text) && doc.arts.has(`${loc.jo}-0`)) loc = { ...loc, joSub: 0, hang: 0, ho: 0, hoSub: 0, mok: 0 };
        const j = judge(doc, loc, `이 ${kindWord(ord.name)}`);
        if (!j) continue;
        const outside = outsideBefore(orig, masked, c.index);
        let verdict = 'check', reason = j.reason;
        if (j.level === 'jo' || j.level === 'deleted') {
          // 범위의 끝 조가 삭제된 것 — 범위는 그대로 맞다
          if (j.level === 'deleted' && (/부터\s*$/.test(before) || /^\s*부터/.test(masked.slice(c.index + c.len)))) continue;
          // 같은 문장 앞에 법령 조문을 인용했으면 그 법령의 조문을 이어 가리킨 것일 수 있다
          //   없는 번호면(“법 제35조에 따른 열람, 제36조에 따른 정정”) 그 법령의 것으로 보고 빼고, 삭제된 조면 확인으로 낮춘다
          if (outside.length && j.level === 'jo') continue;
          if (outside.length) reason += ' — 같은 문장 앞에 인용한 법령의 조문을 가리킨 것일 수도 있습니다';
          else verdict = 'sure';
        } else {
          // 같은 번호의 법령 조를 앞에서 인용했으면(“「…법」 제2조제1호의 전통시장, 제2조제2호의2의 골목형상점가”) 이어 가리킨 것
          if (outside.some((x) => x.jo === loc.jo)) continue;
          // “법 제15조제2항 각 호의 경우. 다만, 제4호를 제외한다” — 바깥 조문의 각 호·항을 이어 가리킨 것
          if (relative && outside.some((x) => /^\s*(?:의\s*\d+)?(?:\s*제\s*\d+\s*[항호])*\s*각\s*[항호]/.test(orig.slice(x.end)))) continue;
        }
        out.push({ kind: 'self', where: u.key, title: a.title || '', text: snippet(`${u.lead ? u.lead + ' ' : ''}${orig}`, c.index + (u.lead ? u.lead.length + 1 : 0)), cite: c.text, target: locKey(loc), verdict, reason });
      }
    }
  }
  return merge(out);
}

/**
 * 다른 우리 자치법규를 가리킨 곳 — 「대전광역시 ○○ 조례」 제N조, 시행규칙의 “조례 제N조”(약칭) — 그 자치법규 현행 본문에 있는지
 * @param cites 이 자치법규의 citedLaws 결과
 * @param docs nameKey → docIndex (우리 기관 자치법규 전부)
 */
export function crossRefsOf(meta, cites, docs, nameKey) {
  const out = [];
  for (const c of cites ?? []) {
    const doc = docs.get(nameKey(c.name));
    if (!doc || doc.mst === meta.mst) continue;
    const ranged = (c.locs ?? []).some((l) => l.inRange);
    for (const l of c.locs ?? []) {
      if (l.annex || l.inRange || !l.jo) continue;
      const loc = { ...l, doc: null, mok: 0 };
      const j = judge(doc, loc, `「${doc.name}」`);
      if (!j || (j.level === 'deleted' && ranged)) continue;
      out.push({ kind: 'other', where: c.article.label, title: c.article.title || '', text: snippet(c.context, 0, 200), cite: `「${doc.name}」 ${locKey(loc)}`,
        target: `「${doc.name}」 ${locKey(loc)}`, targetLink: doc.link, verdict: j.level === 'jo' || j.level === 'deleted' ? 'sure' : 'check', reason: j.reason });
    }
  }
  return merge(out);
}

/**
 * 지방자치법과 부딪치는 벌칙 — 과태료 상한 1천만원(제34조), 법률 위임 없는 벌금·징역(제28조 단서). 모두 확인할 것으로
 * (다른 법률이 따로 정한 과태료·벌칙을 옮겨 적은 것일 수 있어 사람이 본다)
 * 과태료가 1천만원을 넘는데 조례 어디에도 지방자치법·질서위반행위규제법 말고 다른 법률·시행령을 인용하지 않았으면 ‘고칠 것’ —
 * 「지방자치법」 제34조제1항 “조례로써 1천만원 이하의 과태료를 정할 수 있다”는 문언이 뚜렷하고, 더 높은 금액을 맡긴 다른 법률이 보이지 않는다
 * (별표 과태료의 같은 판정 byeolpyo-scan.js annexFineItems와 같은 기준, 정답지 p-01·p-07). 다른 법률을 하나라도 인용했으면 그대로 확인
 */
export function penaltyRefsOf(ord) {
  const out = [];
  let otherLaw = null;
  const hasOtherLaw = () => {
    if (otherLaw === null) {
      try {
        otherLaw = citedLaws(ord).some((c) => c.display && !/^(?:지방자치법|질서위반행위규제법)(?:시행령)?$/.test(c.display.replace(/\s/g, '')) && !/(조례|규칙)$/.test(c.display));
      } catch { otherLaw = true; } // 못 읽으면 확인 그대로
    }
    return otherLaw;
  };
  for (const a of ord.articles ?? []) {
    const text = String(a.text ?? '');
    if (/과태료/.test(`${a.title ?? ''} ${text}`)) {
      const won = fineWon(text);
      if (won > 10_000_000) {
        const sure = !hasOtherLaw();
        out.push({ kind: 'fine', where: a.label, title: a.title || '', text: snippet(text, text.indexOf('과태료')), cite: `과태료 ${won.toLocaleString()}원`, target: '지방자치법 제34조', verdict: sure ? 'sure' : 'check',
          reason: sure
            ? '조례로 정하는 과태료는 1천만원 이하여야 합니다(지방자치법 제34조제1항: “조례로써 1천만원 이하의 과태료를 정할 수 있다”) — 이 조례는 더 높은 금액을 맡긴 다른 법률을 인용하지 않았습니다. 1천만원 이하로 고치세요'
            : `조례로 정하는 과태료는 1천만원 이하여야 합니다(지방자치법 제34조) — 다른 법률이 따로 정한 과태료를 옮겨 적은 것인지 확인하세요` });
      }
    }
    // 형벌을 정한 문장(“…에 처한다”) — 그 조에 법률 인용이 하나도 없으면 위임 근거가 보이지 않는다
    const m = text.match(/[^.]{0,60}(?:징역|금고|벌금)[^.]{0,40}?에\s*처한다/);
    if (m && !/「[^」]+」|(?<![가-힣])(?:법|영)\s*제\s*\d+\s*조/.test(text)) out.push({ kind: 'penal', where: a.label, title: a.title || '', text: snippet(m[0]), cite: '벌금·징역', target: '지방자치법 제28조', verdict: 'check',
      reason: '벌금·징역 같은 형벌은 법률이 맡긴 경우에만 조례로 정할 수 있습니다(지방자치법 제28조) — 근거 법률을 확인하세요' });
  }
  return out;
}

// 같은 문장에서 같은 까닭으로 걸린 곳은 한 줄로 (“제2조제1호ㆍ제4호ㆍ제7호”)
function merge(items) {
  const by = new Map();
  for (const x of items) {
    const k = [x.kind, x.where, x.verdict, x.reason].join('|');
    const y = by.get(k);
    if (!y) by.set(k, { ...x, targets: [x.target] });
    else if (!y.targets.includes(x.target)) y.targets.push(x.target);
  }
  return [...by.values()].map(({ targets, ...x }) => ({ ...x, target: targets.join(', ') }));
}

const RANK = { sure: 0, check: 1 };
/** 자치법규별 묶음 — [{ ordinance: meta, items }] (걸린 것이 없으면 빈 배열) */
function selfRefGroup(meta, items) {
  return items.length ? [{ ordinance: meta, items: [...items].sort((a, b) => RANK[a.verdict] - RANK[b.verdict]) }] : [];
}

/** 모두 몇 곳인지 — r.selfRefs = [{ ordinance, items }] */
export const selfRefCount = (groups = []) => (groups ?? []).reduce((n, g) => n + g.items.length, 0);

const nameKey = (n) => compact(n).replace(/[ㆍ·•․「」]/g, '');
/**
 * 건강검진(runCheckup)용 — 자치법규를 읽을 때마다 add, 다 읽은 뒤 groups(모은 인용)로 자치법규별 묶음
 * (다른 자치법규를 가리킨 곳은 우리 자치법규를 모두 읽어야 맞댈 수 있어 끝에 한꺼번에 본다)
 * 이 묶음에서 난 오류는 검진의 다른 결과에 번지지 않게 삼킨다
 */
export function selfRefCollector() {
  const docs = new Map(), seen = [];
  return {
    add(ord, meta) {
      try {
        const st = structureOrdinance(ord); // 한 번만 구조화해 조문 지도와 인용 점검이 함께 쓴다
        const doc = docIndex(ord, st);
        docs.set(nameKey(ord.name), doc);
        seen.push({ meta, items: [...selfRefsOf(ord, doc, st), ...penaltyRefsOf(ord)] });
      } catch { /* 참고 묶음 — 건너뜀 */ }
    },
    /** @param cites runCheckup이 모은 [{ ord: meta, c }] */
    groups(cites = []) {
      const by = new Map();
      for (const x of cites) {
        if (!/(?:조례|규칙)$/.test(x.c?.name ?? '')) continue;
        const list = by.get(x.ord.mst);
        if (list) list.push(x.c); else by.set(x.ord.mst, [x.c]); // 같은 열쇠에 쌓을 때마다 배열을 새로 만들지 않게
      }
      return seen.flatMap(({ meta, items }) => {
        let cross = [];
        try { cross = crossRefsOf(meta, by.get(meta.mst), docs, nameKey); } catch { /* 건너뜀 */ }
        return selfRefGroup(meta, [...items, ...cross]);
      }).sort((a, b) => a.ordinance.name.localeCompare(b.ordinance.name, 'ko'));
    },
  };
}
