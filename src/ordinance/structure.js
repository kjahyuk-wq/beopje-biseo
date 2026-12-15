/**
 * 자치법규 조문 구조화 — 법제처 API의 조내용은 한 덩어리 문자열이다.
 *   "제8조(사용료의 감면) 원장은 … 감면할 수 있다. 1. 국가 … : 면제2. 국가유공자 … : 면제3. …"
 * 항(①②…), 호(1. 2. / 1의2.), 목(가. 나.)을 “번호가 순서대로 이어지는지” 따라가며 나눈다.
 * 번호 없이 문장 끝에 붙어 오는 경우(“면제2.”)도 순서로 잡는다.
 *
 * 단위(unit) = { key, loc, level: 'jo'|'hang'|'ho'|'mok', lead: '①'|'1.'|'가.'|'', text, title? }
 */
import { CIRCLED, MOK, stripHistoryTags } from '../bill/text.js';
import { locKey } from '../bill/location.js';

// “제7조2(…)”처럼 “의”가 빠진 원문(법제처 자료에 실제로 있음)도 제7조의2로 읽는다 — 아니면 그 조의 항·호가 제7조로 섞인다
const HEAD = /^제(\d+)조(?:의(\d+)|(\d+)(?=\s*\())?\s*(?:\(((?:[^()]|\([^()]*\))*)\))?\s*/;
// ①을 닮은 글자(ⓛ U+24DB, ➀~➉ U+2780~2789)로 적힌 원문이 있다 — ①~⑩으로 읽어야 항이 나뉜다
const unLookalike = (s) => s.replace(/[ⓛ➀-➉]/g, (c) => (c === 'ⓛ' ? '①' : CIRCLED[c.codePointAt(0) - 0x2780]));
// 연혁 꺾쇠는 짝 안에서만 지운다 — 닫는 ]가 빠진 원문(“[제목개정 2015.8.14.>”)이 뒤 [ ]까지 본문을 삼키지 않게
const clean = (s) => unLookalike(stripHistoryTags(s))
  // “[제10조에서 이동, 종전 제9조는 제8조로 이동 <2017.4.6.>]” 같은 조 이동 메모도 연혁 — 안의 “제10조”를 인용으로 읽으면 안 된다(서울시립대 운영위원회 규칙 제9조, 2026. 12. 2.)
  .replace(/\[(?:본조신설|전문개정|제목개정|종전\s*제[^[\]]*|[^[\]]*개정|제\s*\d+\s*조[^[\]]*에서\s*이동)[^[\]]*\]/g, '')
  .replace(/\[(?:본조신설|전문개정|제목개정|[^[\]<>]{0,20}개정)[\s\d.,]*>/g, '')
  .replace(/<\s*(?:개정|신설|삭제|타법개정)[^>]*>/g, '')
  .replace(/[ \t]+/g, ' ').trim();

/** 순서대로 이어지는 번호 머리를 찾아 [앞말, [{n, sub, lead, text}]]로 나눈다 */
function splitSeq(text, kind) {
  const found = [];
  let pos = 0;
  const reFor = (n, sub) => kind === 'ho'
    // 앞이 숫자만 아니면 된다 — “면제2.”, “말한다.2.”처럼 문장에 바로 붙어 오기도 한다 (연혁 날짜는 미리 지웠다)
    // 날짜(“2025. 1. 1.”)의 월·일은 호가 아니다
    ? new RegExp(`(?<!\\d)(?<!\\d{4}\\.\\s*)(?<!\\d{4}\\.\\s*\\d{1,2}\\.\\s*)${n}${sub ? `의${sub}` : ''}\\.(?!\\d)\\s*`, 'g')
    : new RegExp(`(?<![0-9])${MOK[n - 1]}\\.\\s*`, 'g');
  const at = (re) => { re.lastIndex = pos; const m = re.exec(text); return m ? { index: m.index, len: m[0].length } : null; };

  let first = at(reFor(1));
  if (!first) return [text.trim(), []];
  found.push({ n: 1, sub: 0, ...first });
  pos = first.index + first.len;
  for (;;) {
    const cur = found.at(-1);
    const cands = [];
    if (kind === 'ho') {
      const sub = at(reFor(cur.n, (cur.sub || 1) + 1));
      if (sub) cands.push({ n: cur.n, sub: (cur.sub || 1) + 1, ...sub });
    }
    if (kind === 'mok' && cur.n >= MOK.length) break;
    const next = at(reFor(cur.n + 1));
    if (next) cands.push({ n: cur.n + 1, sub: 0, ...next });
    if (!cands.length) break;
    const pick = cands.sort((a, b) => a.index - b.index)[0];
    found.push(pick);
    pos = pick.index + pick.len;
  }
  const intro = text.slice(0, found[0].index).trim();
  const items = found.map((f, i) => ({
    n: f.n, sub: f.sub,
    lead: kind === 'ho' ? `${f.n}${f.sub ? '의' + f.sub : ''}.` : `${MOK[f.n - 1]}.`,
    text: text.slice(f.index + f.len, found[i + 1]?.index ?? text.length).trim(),
  }));
  return [intro, items];
}

/**
 * 항 나누기 — ① ② … 가 순서대로 나오는 곳만.
 * 원문에 번호 하나가 빠진 조례(①·③·④만 있고 ②가 없음 — 법제처 자료에 실제로 있음)는 빠진 번호를 건너뛰고 이어 읽는다.
 * 안 그러면 ③·④가 ①의 글에 붙어 그 항의 호까지 섞인다. 두 개 이상 연달아 빠졌으면(①·④) 순서로 보지 않고 거기서 멈춘다.
 */
function splitHang(text) {
  const found = []; // { n, at }
  let from = 0;
  for (let n = 1; n <= CIRCLED.length; n++) {
    let i = text.indexOf(CIRCLED[n - 1], from);
    if (i < 0 && found.length && n < CIRCLED.length) {
      // 한 번호만 빠진 것은 건너뛴다 — 다음 번호가 뒤에 있을 때만
      const j = text.indexOf(CIRCLED[n], from);
      if (j < 0) break;
      n += 1; i = j;
    }
    if (i < 0) break;
    found.push({ n, at: i });
    from = i + 1;
  }
  if (!found.length) return [text.trim(), []];
  return [text.slice(0, found[0].at).trim(), found.map((f, k) => ({ n: f.n, lead: CIRCLED[f.n - 1], text: text.slice(f.at + 1, found[k + 1]?.at ?? text.length).trim() }))];
}

export function parseArticle(article) {
  const raw = clean(article.text);
  const m = raw.match(HEAD);
  const jo = m ? +m[1] : article.jo, joSub = m ? +(m[2] || m[3] || 0) : (article.joSub || 0);
  const title = m?.[4] ?? article.title ?? '';
  const rest = m ? raw.slice(m[0].length) : raw;
  const base = { doc: null, jo, joSub, hang: 0, ho: 0, hoSub: 0, mok: 0 };
  const units = [];
  // 항·호·목이 “삭제”뿐이면 삭제된 자리 — 그 자리는 고칠 수 없고 새로 둘 수(신설) 있다
  const push = (loc, level, lead, text, extra = {}) => units.push({ key: locKey(loc), loc, level, lead, text, ...(level !== 'jo' && /^삭\s*제\.?(?:\s*[<＜〈][^>＞〉]*[>＞〉])*\s*$/.test(String(text ?? '').trim()) ? { deleted: true } : {}), ...extra });

  // 법제처 원문 “삭제 <2019.12.20.>” — 꺾쇠가 남아도 삭제(전반검토3 페이블 5)
  if (/^삭\s*제\.?(?:\s*[<＜〈][^>＞〉]*[>＞〉])*\s*$/.test(rest)) {
    push(base, 'jo', '', '삭제', { title, deleted: true });
    return { jo, joSub, title, deleted: true, units };
  }
  const [intro, hangs] = splitHang(rest);
  const addHo = (text, parent) => {
    const [head, hos] = splitSeq(text, 'ho');
    return [head, () => hos.forEach((h) => {
      const loc = { ...parent, ho: h.n, hoSub: h.sub, mok: 0 };
      const [hoHead, moks] = splitSeq(h.text, 'mok');
      push(loc, 'ho', h.lead, hoHead);
      moks.forEach((mk) => push({ ...loc, mok: mk.n }, 'mok', mk.lead, mk.text));
    })];
  };
  if (!hangs.length) {
    const [head, emit] = addHo(intro, base);
    push(base, 'jo', '', head, { title });
    emit();
  } else {
    push(base, 'jo', '', intro, { title });
    for (const hg of hangs) {
      const loc = { ...base, hang: hg.n };
      const [head, emit] = addHo(hg.text, loc);
      push(loc, 'hang', hg.lead, head);
      emit();
    }
  }
  return { jo, joSub, title, deleted: false, units };
}

export function structureOrdinance(ord) {
  const articles = ord.articles.map(parseArticle);
  const units = articles.flatMap((a) => a.units);
  return { name: ord.name, mst: ord.mst, kind: ord.kind, org: ord.org, effective: ord.effective, link: ord.link, articles, units, byKey: new Map(units.map((u) => [u.key, u])) };
}

/** 사람·LLM이 읽는 조문 목록 (단위마다 위치 표시) */
export function renderStructure(st) {
  const lines = [];
  for (const a of st.articles) {
    for (const u of a.units) {
      if (u.level === 'jo') lines.push(`[${u.key}] 제${a.jo}조${a.joSub ? '의' + a.joSub : ''}${a.title ? `(${a.title})` : ''}${u.text ? ' ' + u.text : ''}`);
      else lines.push(`${'  '.repeat({ hang: 1, ho: 2, mok: 3 }[u.level])}[${u.key}] ${u.lead} ${u.text}`);
    }
  }
  return lines.join('\n');
}
