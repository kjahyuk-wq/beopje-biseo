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
//   “제11조의 1(기증품의 취득)”, “제11조의 2”처럼 띄운 것도 — 둘 다 제11조로 읽히면 뒤 조가 앞 조를 덮는다
const HEAD = /^제\s*(\d+)\s*조(?:의(\d+)|\s*의\s*(\d+)(?=\s*(?:\(|[①②]|삭\s*제|$))|(\d+)(?=\s*\())?\s*(?:\(((?:[^()]|\([^()]*\))*)\))?\s*/;
// ①을 닮은 글자(ⓛ U+24DB, ➀~➉ U+2780~2789)로 적힌 원문이 있다 — ①~⑩으로 읽어야 항이 나뉜다
const unLookalike = (s) => s.replace(/[ⓛ➀-➉]/g, (c) => (c === 'ⓛ' ? '①' : CIRCLED[c.codePointAt(0) - 0x2780]));
// 연혁 꺾쇠는 짝 안에서만 지운다 — 닫는 ]가 빠진 원문(“[제목개정 2015.8.14.>”)이 뒤 [ ]까지 본문을 삼키지 않게
const clean = (s) => unLookalike(stripHistoryTags(s))
  // 전각 마침표로 적은 호 번호 “1．건물의 신축비” — 충북ㆍ옥천 등 공유재산 관리 조례(2026. 12. 22.)
  .replace(/(?<=(?:^|[^\d.．]|\D\.)\d{1,2})．(?=\s*[가-힣「“])/g, '.')
  // “[제10조에서 이동, 종전 제9조는 제8조로 이동 <2017.4.6.>]” 같은 조 이동 메모도 연혁 — 안의 “제10조”를 인용으로 읽으면 안 된다(서울시립대 운영위원회 규칙 제9조, 2026. 12. 2.)
  .replace(/\[(?:본조신설|전문개정|제목개정|종전\s*제[^[\]]*|[^[\]]*개정|제\s*\d+\s*조[^[\]]*에서\s*이동)[^[\]]*\]/g, '')
  // 띄어 쓰거나 이름이 다른 꼴도 — “[본조 신설 2025.12.26.]”, “[본장신설 …]”, “[단서신설, …]”, “[제목변경 …]”, “[기존 제6조에서 이동 …]”(뒤에 남는 쉼표까지)
  .replace(/\[(?:[가-힣]{0,3}\s?(?:신설|변경|개정)[\s,]*(?:<\s*)?\d{4}[^[\]]*|(?:종전|기존)[^[\]]*이동[^[\]]*)\]/g, '')
  .replace(/(?<=[.다]\s*),\s*$/, '')
  .replace(/\[(?:본조신설|전문개정|제목개정|[^[\]<>]{0,20}개정)[\s\d.,]*>/g, '')
  .replace(/<\s*(?:개정|신설|삭제|타법개정)[^>]*>/g, '')
  .replace(/[ \t]+/g, ' ').trim();

// 문장이 “…다.”로 끝나는 자리 — 다목 머리(“다.”)가 아니다. “…을 말한다. 이하 같다)의 고용기회 증진다. 지역경제의 …”
//   법제처 본문은 목이 줄바꿈 없이 붙어 와서, 나목의 “…한다.”를 다목으로 잘랐다(저장본 51개 조, 2026. 12. 22.)
const VERB_END = /(?:한|된|있|없|않|같|는|했|였|었|았|졌|둔|따른|만든|아니|것이|[합입습]니|(?<![가-힣])[본준])$/;
// “한”으로 끝나는 이름말(“신청기한다. …”, “권한다. …”)은 문장 끝이 아니라 나목의 끝
const NOUN_HAN = /(?:권한|최[대소]한|(?:(?<![가-힣])|처리|납부|납입|제출|신청|유효|이용|사용|행위|자격)(?:기한|시한|제한|상한|하한))$/;
const sentenceEnd = (before) => VERB_END.test(before) && !NOUN_HAN.test(before);

/** 순서대로 이어지는 번호 머리를 찾아 [앞말, [{n, sub, lead, text}]]로 나눈다 */
function splitSeq(text, kind, glued = false) {
  const found = [];
  let pos = 0;
  const reFor = (n, sub) => kind === 'ho'
    // 앞이 숫자만 아니면 된다 — “면제2.”, “말한다.2.”처럼 문장에 바로 붙어 오기도 한다 (연혁 날짜는 미리 지웠다)
    // 날짜(“2025. 1. 1.”)의 월·일은 호가 아니다
    ? new RegExp(`(?<!\\d)(?<!\\d{4}\\.\\s*)(?<!\\d{4}\\.\\s*\\d{1,2}\\.\\s*)${n}${sub ? `의${sub}` : ''}\\.(?!\\d)\\s*`, 'g')
    : new RegExp(`(?<![0-9])${MOK[n - 1]}\\.\\s*`, 'g');
  const at = (re) => { re.lastIndex = pos; const m = re.exec(text); return m ? { index: m.index, len: m[0].length } : null; };
  // 다목 — 문장 끝 “…한다.”가 아닌 “다.”를 찾는다. 모두 문장 끝처럼 생겼으면 뒤에 라목이 있을 때만 첫 “다.”를 다목으로
  const daAt = () => {
    const re = reFor(3);
    let first = null;
    for (re.lastIndex = pos; ;) {
      const m = re.exec(text);
      if (!m) break;
      if (!sentenceEnd(text.slice(Math.max(0, m.index - 8), m.index))) return { index: m.index, len: m[0].length };
      first ??= { index: m.index, len: m[0].length };
    }
    if (!first) return null;
    const ra = reFor(4);
    ra.lastIndex = first.index + first.len;
    return ra.test(text) ? first : null;
  };

  // 앞 호가 숫자로 끝나 호 번호가 붙어 온 자리 — “…: 100분의 82. 업무시설 …”(8, 2.), “별표 22. 비상단계”(별표 2, 2.). 다른 자리에 그 번호가 없을 때만.
  //   glued를 켠 곳(일부개정)에서만 나눈다 — 제정 참고 조례의 글이 달라지면 저장된 AI 답(요청 글로 찾는다)을 못 찾아 키 없는 예시가 멈춘다
  //   숫자로 끝난 문장에 이어지는 단서ㆍ후단(“100분의 12. 다만, …”)은 호 번호가 아니다. 목도 마찬가지(“2분의 1나. 2층은 …”)
  const gluedAt = (n) => {
    if (!glued) return null;
    const re = kind === 'mok' ? new RegExp(`(?<=\\d)${MOK[n - 1]}\\.\\s*`, 'g') : new RegExp(`(?<=(?<![\\d.,])\\d{1,3}(?:\\.\\d{1,2})?)${n}\\.\\s*(?=[가-힣「“(])(?!다만|단\\s*,|이\\s*경우)`, 'g');
    return at(re);
  };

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
    const next = kind === 'mok' && cur.n === 2 ? daAt() ?? gluedAt(3) : at(reFor(cur.n + 1)) ?? gluedAt(cur.n + 1);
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
  let from = 0, start = 1;
  // ①을 적지 않고 본문 다음에 바로 ②가 오는 원문(“… 마련하여야 한다.② 시장은 …”, 장애인 최적관람석 조례 제3조) — ②부터 항으로 나누고
  // 앞 글은 조 본문으로 둔다. 문장ㆍ호가 끝난 자리의 ②만(“제2항②와 같다” 같은 본문 속 원문자는 아님)
  if (!text.includes(CIRCLED[0])) {
    const m = text.match(/(?<=[.)\]>」]\s*|[가-힣])②(?!\s*(?:[항호와과의을를은는이가에및,)]|부터|까지)(?![가-힣]))/);
    if (m && text.slice(0, m.index).trim()) { start = 2; from = m.index; }
  }
  for (let n = start; n <= CIRCLED.length; n++) {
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

/** @param glued 숫자에 붙어 온 호ㆍ목 번호(“100분의 82. 업무시설”)도 나눈다 — 일부개정에서 켠다 */
export function parseArticle(article, { glued = false } = {}) {
  const raw = clean(article.text);
  const m = raw.match(HEAD);
  const jo = m ? +m[1] : article.jo, joSub = m ? +(m[2] || m[3] || m[4] || 0) : (article.joSub || 0);
  const title = m?.[5] ?? article.title ?? '';
  const rest = m ? raw.slice(m[0].length) : raw;
  const base = { doc: null, jo, joSub, hang: 0, ho: 0, hoSub: 0, mok: 0 };
  const units = [];
  // 항·호·목이 “삭제”뿐이면 삭제된 자리 — 그 자리는 고칠 수 없고 새로 둘 수(신설) 있다
  const push = (loc, level, lead, text, extra = {}) => units.push({ key: locKey(loc), loc, level, lead, text, ...(level !== 'jo' && /^삭\s*제\.?(?:\s*[<＜〈][^>＞〉]*[>＞〉])*\s*$/.test(String(text ?? '').trim()) ? { deleted: true } : {}), ...extra });

  // 법제처 원문 “삭제 <2019.12.20.>” — 꺾쇠가 남아도 삭제(전반검토3 페이블 5)
  //   “삭제 (2007.12.18)”, “삭제 [장 신설 2024.4.5.]”, 딸린 항ㆍ호까지 “삭제 ① 삭제 1. 삭제”로 적힌 조도 삭제된 조다(음성군 공유재산 관리 조례 제29조,
  //   충북 녹색제품 구매촉진조례 제10조 — 전에는 고칠 수 있는 조로 읽어 “제10조제1항 중 “삭제”를 …”이 나왔다, 2026. 12. 22.)
  if (/^삭\s*제\.?(?:\s*(?:[<＜〈][^>＞〉]*[>＞〉]|\(\s*\d{4}\s*\.[^()]*\)|\[[^\]]*\]|(?:[①-⑳㉑-㉟㊱-㊿]|\d+(?:의\d+)?\.|[가나다라마바사아자차카타파하]\.)?\s*삭\s*제\.?))*\s*$/.test(rest)) {
    const t = /^\d{4}\s*\./.test(title) ? '' : title; // 제목 자리에 온 삭제 날짜(“삭제(2014.10.31. 조례 제2165호)”)는 제목이 아니다
    push(base, 'jo', '', '삭제', { title: t, deleted: true });
    return { jo, joSub, title: t, deleted: true, units };
  }
  const [intro, hangs] = splitHang(rest);
  const addHo = (text, parent) => {
    const [head, hos] = splitSeq(text, 'ho', glued);
    return [head, () => hos.forEach((h) => {
      const loc = { ...parent, ho: h.n, hoSub: h.sub, mok: 0 };
      const [hoHead, moks] = splitSeq(h.text, 'mok', glued);
      push(loc, 'ho', h.lead, hoHead);
      moks.forEach((mk) => push({ ...loc, mok: mk.n }, 'mok', mk.lead, mk.text));
    })];
  };
  if (!hangs.length) {
    const [head, emit] = addHo(intro, base);
    push(base, 'jo', '', head, { title });
    emit();
  } else {
    // ① 없이 ②부터 적힌 조는 앞 글(과 거기 딸린 각 호)이 조 본문이다
    const [head, emit] = hangs[0].n > 1 ? addHo(intro, base) : [intro, () => {}];
    push(base, 'jo', '', head, { title });
    emit();
    for (const hg of hangs) {
      const loc = { ...base, hang: hg.n };
      const [head, emit] = addHo(hg.text, loc);
      push(loc, 'hang', hg.lead, head);
      emit();
    }
  }
  // 글도 딸린 호ㆍ목도 없이 번호만 남은 항ㆍ호ㆍ목은 삭제된 자리 — 원문 “② <삭제 2025.8.8.>”의 꺾쇠를 태그로 보고 지워
  //   번호만 온다(대전 시내버스 준공영제 운영 조례 제12조제2항). 빈 글로 두면 고칠 수 있는 항으로 읽혀 대비표 현행 칸이 비었다
  units.forEach((u, i) => {
    if (u.level === 'jo' || u.text) return;
    const rank = { hang: 1, ho: 2, mok: 3 }, next = units[i + 1];
    const kid = next && rank[next.level] > rank[u.level]; // 단위는 차례로 쌓이므로 바로 뒤가 더 깊은 단계면 딸린 것
    if (!kid) Object.assign(u, { text: '삭제', deleted: true });
  });
  return { jo, joSub, title, deleted: false, units };
}

export function structureOrdinance(ord, opts = {}) {
  const articles = ord.articles.map((a) => parseArticle(a, opts));
  const units = articles.flatMap((a) => a.units);
  // 같은 번호의 조가 둘이면(“제6조 삭제”와 살아 있는 제6조, 본칙 제1조와 본문에 딸려 온 부칙 제1조(시행일)) 살아 있는 본칙 조를 가리킨다
  const byKey = new Map(), live = new Map();
  for (const a of articles) {
    const k = `${a.jo}-${a.joSub || 0}`, was = live.get(k);
    if (was && !was.deleted && (a.deleted || /^시행일$/.test(String(a.title ?? '').trim()))) continue;
    if (was?.deleted) for (const u of was.units) byKey.delete(u.key);
    live.set(k, a);
    for (const u of a.units) byKey.set(u.key, u);
  }
  return { name: ord.name, mst: ord.mst, kind: ord.kind, org: ord.org, effective: ord.effective, link: ord.link, articles, units, byKey };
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
