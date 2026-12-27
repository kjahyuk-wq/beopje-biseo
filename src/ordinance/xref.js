/**
 * 함께 고칠 곳 — 수정 지시를 적용한 뒤, 고치지 않은 다른 곳이 바뀐 곳을 계속 가리키는지 찾는다.
 * 안내만 한다: 개정문에 지시를 더하지 않고, 결재 경고(pkg.warnings·파일 이름 “_검토필요”)에도 넣지 않는다.
 *
 * 1단계 같은 조례 안 (findRelatedFixes)
 *   a) 삭제되거나 고쳐 쓴 조·항·호를 가리키는 다른 조문 (“제1항에 따라”, “제4조에 따른”, “같은 조 제2항”, “제5조부터 제7조까지”)
 *      — 「법령」 제N조·약칭(법·영)·같은 법 인용은 이 조례 밖이라 뺀다 (enact/check.js의 externalCite)
 *   b) 정의·약칭(“(이하 “원장”이라 한다)”, “○○”란)이 사라졌는데 남은 조문이 그 말을 계속 쓰는 곳
 *   c) 바꾼 용어(replace “사용자”→“이용자”)의 옛 낱말이 다른 조문에 남은 곳 — 다른 낱말 안(“사용자단체”)은 그대로 둬도 됨으로
 *   d) 별표 제목의 “(제N조제M항 관련)”이 삭제·고쳐 쓴 곳을 가리킴 / 별표·별지 서식을 인용하던 글이 모두 사라짐
 *
 * 2단계 다른 자치법규 (findCitedBy) — 이 조례를 인용한 같은 기관의 자치법규(시행규칙 포함)를 찾아
 *   인용 위치를 바뀐 곳과 맞대 “바뀐 곳을 가리킴 / 같은 조의 다른 곳 / 무관”으로 나눈다.
 *
 * 판정: fix(고쳐야 함) · check(확인) · ok(그대로 둬도 됨)
 */
import { locKey, levelOf } from '../bill/location.js';
import { lawAbbrs, externalCite } from '../enact/check.js';
import { isUnder, findAll } from './edits.js';
import { refineArt } from './render.js';
import { findCitations, isAmendingArticle } from '../impact/citations.js';
import { searchOrdinanceCandidates, listOrgOrdinances, getOrdinance } from '../law/api.js';
import { getHome, resolveHome, homeScope } from '../home.js';
import { eulReul, euroRo, iGa, finalConsonant } from './josa.js';
import { nospace, MOK } from '../bill/text.js';

const VERDICT = { fix: '고쳐야 함', check: '확인', ok: '그대로 둬도 됨' };
const RANK = { fix: 0, check: 1, ok: 2 };
/** 글자를 같은 길이 빈칸으로 (줄바꿈은 둠 — 자리를 그대로 두고 가린다) */
export const blank = (s) => s.replace(/[^\n]/g, ' ');

/** 위치 객체 */
const L = (jo, joSub = 0, hang = 0, ho = 0, hoSub = 0, mok = 0) => ({ doc: null, jo, joSub, hang, ho, hoSub, mok });

const ART_X = String.raw`제\s*\d+\s*조(?:\s*의\s*\d+)?(?:\s*제\s*\d+\s*항)?(?:\s*제\s*\d+\s*호(?:\s*의\s*\d+)?)?`;
const EXT_TAIL = String.raw`\s*(?:의\s*규정\s*)?(?:및|ㆍ|·|,)\s*${ART_X}(?:\s*(?:및|ㆍ|·|,|부터)\s*${ART_X})*(?:\s*까지)?`;

/** “별표 1 제2조제5호”, “별표 1의 제2조 및 제3조” — 별표 안의 조이지 이 조례의 조가 아니다. “별표 1 및 제3조”의 제3조는 이 조례의 조다(2026. 12. 27.) */
export const ANNEX_ARTICLE = new RegExp(String.raw`(별\s*표(?:\s*\d+(?:\s*의\s*\d+)?)?\s*[\]」』]?\s*(?:의\s*)?)(${ART_X}(?:\s*[가-하]\s*목)?(?:\s*(?:및|ㆍ|·|,|또는|부터|와|과)\s*${ART_X})*)`, 'g');

/**
 * 이 조례 밖을 가리키는 글을 같은 길이의 빈칸으로 가린다 — 「법령」 제N조, 약칭 제N조, 같은 법 제N조, 「…」 별표 N, 「…」 이름 자체.
 * “이 조례”·“이 규칙”은 externalCite의 “…규칙” 낱말에 걸리지 않게 먼저 감싼다.
 */
export function maskExternal(text, external, { tail = true } = {}) {
  let t = String(text ?? '').replace(/｢/g, '「').replace(/｣/g, '」').replace(/(?<![가-힣)」])[이본]\s*(?:조례|(?:시행)?규칙)/g, (m) => '이' + '＿'.repeat(m.length - 1));
  // “영 별표 1의2 제1호”ㆍ“별표 3 제2호가목” — 별표의 호이지 이 조의 호가 아니다(2026. 12. 22.)
  t = t.replace(/(별\s*표(?:\s*\d+(?:\s*의\s*\d+)?)?\s*[\]」』]?\s*(?:의\s*)?(?:비고\s*)?)((?:제\s*\d+\s*호(?:\s*의\s*\d+)?(?:\s*[가-하]\s*목)?(?:\s*(?:및|ㆍ|·|,|또는|부터|와|과)\s*(?=제\s*\d+\s*호))?)+)/g, (m, a, b) => a + blank(b));
  t = t.replace(ANNEX_ARTICLE, (m, a, b) => a + blank(b));
  // “「공공감사에 관한 법률」 제20조부터 제22조까지의 규정 및 제29조” — 바깥 인용 뒤에 “(까지의 규정) 및·,”로 이어진 조도 그 법령의 것
  const ext = []; // 조 번호까지 적은 바깥 인용의 끝자리 — 뒤의 “같은 조”가 어느 조인지 볼 때
  const out = (m, ...r) => { const at = r.find((x) => typeof x === 'number'); if (/제\s*\d+\s*조/.test(m)) ext.push(at + m.length); return blank(m); };
  t = t.replace(new RegExp(`(?:${external.source})${tail ? `(?:${EXT_TAIL})*` : ''}`, 'g'), out);
  // “「○○ 조례」 제3조 및 같은 조례 제4조제2항”
  t = t.replace(new RegExp(`같은\\s*(?:조례|규칙)\\s*${ART_X}(?:${EXT_TAIL})*`, 'g'), out);
  // “법 제8조의2제1항 … 같은 조 제5항” — 바로 앞에 적은 조가 바깥 법령의 것이면 “같은 조ㆍ항”도 그 법령의 것이다(2026. 12. 22.)
  if (ext.length) t = t.replace(/같은\s*(?:조(?!례)|항|호)(?:\s*제\s*\d+\s*[항호](?:\s*의\s*\d+)?)*(?:\s*[가-하]\s*목)?(?:\s*(?:및|ㆍ|·|,|또는|부터)\s*제\s*\d+\s*[항호](?:\s*의\s*\d+)?)*/g, (m, at, whole) => {
    const end = Math.max(-1, ...ext.filter((x) => x <= at));
    return end >= 0 && !/(?<![가-힣])제\s*\d+\s*[조항]/.test(whole.slice(end, at).replace(/같은\s*(?:조(?!례)|항)(?:\s*제\s*\d+\s*[항호])*/g, '')) ? blank(m) : m;
  });
  // 「…」 별표·별지, 「…」 이름 (조 번호 없이 인용한 이름 안의 “제N조”까지)
  t = t.replace(/「[^」]*」\s*(?:\([^()]*\)\s*)?(?:별표\s*\d+(?:의\s*\d+)?|별지\s*(?:제\s*)?\d+\s*호(?:의\s*\d+)?\s*서식)?/g, blank);
  // 낫표 없는 하위법령의 별표: “같은 법 시행령 별표 1”, “시행규칙 별표 2”
  t = t.replace(/(?<![가-힣])[가-힣]*(?:법|령|규칙)\s*(?:시행(?:령|규칙)\s*)?별표\s*\d+(?:의\s*\d+)?/g, (m) => (/^이＿/.test(m) ? m : blank(m)));
  return t.replace(/＿/g, ' ');
}

// 한 위치 꼴 (앞에서부터): 제N조…, 같은 조 제M항…, 같은 항 제K호…, 제M항…, 제K호…, 가목
const ONE = new RegExp([
  '(?<![가-힣])제\\s*(\\d+)\\s*조(?:\\s*의\\s*(\\d{1,2})(?!\\d))?(?:\\s*제\\s*(\\d+)\\s*항)?(?:\\s*제\\s*(\\d+)\\s*호(?:\\s*의\\s*(\\d+))?)?(?:\\s*([가-하])\\s*목)?',
  '같은\\s*조\\s*제\\s*(\\d+)\\s*항(?:\\s*제\\s*(\\d+)\\s*호(?:\\s*의\\s*(\\d+))?)?',
  '같은\\s*항\\s*제\\s*(\\d+)\\s*호(?:\\s*의\\s*(\\d+))?',
  '(?<![가-힣])제\\s*(\\d+)\\s*항(?:\\s*제\\s*(\\d+)\\s*호(?:\\s*의\\s*(\\d+))?)?',
  '(?<![가-힣])제\\s*(\\d+)\\s*호(?:\\s*의\\s*(\\d+))?',
].map((s) => `(?:${s})`).join('|'), 'g');
// “제6조제1항 각 호 및 제2항” — 사이에 “각 호”ㆍ“단서”가 끼어도 이어 적은 것
const JOIN = /^\s*(?:각\s*[호목](?:\s*외의\s*부분)?|본문|단서|전단|후단)?\s*(?:,|ㆍ|·|및|또는|와|과|이나|나)\s*$/;

/**
 * 조문 글에서 이 조례 안을 가리키는 위치를 모두 읽는다 (masked: 바깥 인용을 가린 글, at: 이 글이 든 단위의 위치,
 * hoHere: 이 글이 든 항이 호로 나뉘어 있는가 — 그러면 홀로 나온 “제2호”는 앞 “제1항의 …”가 아니라 이 항의 호)
 * @returns [{ loc, index, len, text }]
 */
export function internalCites(masked, at, { hoHere = false } = {}) {
  const out = [];
  let prev = null, prevEnd = -1, rangeFrom = null;
  let last = null; // 바로 앞에 적은 위치 — “같은 조”ㆍ“같은 항”은 지금 읽는 조가 아니라 바로 앞에 적은 조ㆍ항이다(2026. 12. 22.)
  let ofHang = null; // 앞서 나온 “제2항의 …” — 뒤에 홀로 나온 “제1호”는 그 항의 호 (같은 문장 안에서만)
  for (const m of masked.matchAll(ONE)) {
    const gap = prevEnd >= 0 ? masked.slice(prevEnd, m.index) : null;
    const chained = gap != null && (JOIN.test(gap) || /^\s*부터\s*$/.test(gap));
    if (ofHang && /[.。]\s|\n/.test(masked.slice(ofHang.end, m.index))) ofHang = null;
    const base = m[7] && last ? last : m[10] && last?.hang ? last : chained && prev ? prev : m[15] && ofHang && !hoHere ? ofHang.loc : at;
    let loc;
    const n = (i) => +(m[i] || 0);
    if (m[1]) loc = L(n(1), n(2), n(3), n(4), n(5), m[6] ? MOK.indexOf(m[6]) + 1 : 0);
    else if (m[7]) loc = L(base.jo, base.joSub, n(7), n(8), n(9));
    else if (m[10]) loc = L(base.jo, base.joSub, base.hang, n(10), n(11));
    else if (m[12]) loc = L(base.jo, base.joSub, n(12), n(13), n(14));
    else if (m[15]) loc = L(base.jo, base.joSub, base.hang, n(15), n(16));
    if (!loc?.jo) { prev = null; prevEnd = -1; continue; }
    // 범위 “A부터 B까지” — 같은 상위 안의 사이 번호 (가지번호는 알 수 없어 본번호만)
    if (gap != null && /^\s*부터\s*$/.test(gap) && rangeFrom) {
      const lv = levelOf(loc);
      const same = lv === levelOf(rangeFrom) && (lv === 'jo' || (rangeFrom.jo === loc.jo && (lv === 'hang' || rangeFrom.hang === loc.hang)));
      if (same && loc[lv] - rangeFrom[lv] <= 50) for (let k = rangeFrom[lv] + 1; k < loc[lv]; k++) out.push({ loc: { ...loc, [lv]: k, ...(lv === 'jo' ? { joSub: 0 } : lv === 'ho' ? { hoSub: 0 } : {}) }, index: m.index, len: m[0].length, text: m[0], inRange: true });
    }
    out.push({ loc, index: m.index, len: m[0].length, text: m[0].replace(/\s+/g, ' ') });
    prev = loc; last = loc; prevEnd = m.index + m[0].length; rangeFrom = loc;
    if (loc.hang && !loc.ho && /^\s*의(?!\s*\d)/.test(masked.slice(prevEnd))) ofHang = { loc, end: prevEnd };
  }
  return out;
}

/** 이 위치의 항(항이 없으면 조)이 호로 나뉘어 있는가 */
export const hoUnder = (units, loc) => (units ?? []).some((x) => x.loc && x.loc.jo === loc.jo && (x.loc.joSub || 0) === (loc.joSub || 0) && (x.loc.hang || 0) === (loc.hang || 0) && x.loc.ho > 0);

const FORM = /별지\s*(?:제\s*)?(\d+)\s*호(?:\s*의\s*(\d+))?\s*서식/g;
/** 별표·별지 서식 인용 (바깥 인용을 가린 글에서) */
function formCites(masked) {
  const out = [];
  for (const m of masked.matchAll(/별표\s*(\d+)(?:\s*의\s*(\d+))?/g)) out.push({ label: `별표 ${m[1]}${m[2] ? '의' + m[2] : ''}`, kind: 'annex', index: m.index, len: m[0].length });
  for (const m of masked.matchAll(FORM)) out.push({ label: `별지 제${m[1]}호${m[2] ? '의' + m[2] : ''} 서식`, kind: 'form', index: m.index, len: m[0].length });
  return out;
}

/** 정의·약칭: “(이하 “원장”이라 한다)”, “○○”란 · “○○”이란 → [{ term, full }] */
export function definitions(text) {
  const out = [];
  const t = String(text ?? '');
  for (const m of t.matchAll(/\(\s*이하\s*(?:이\s*[조항호장절]에서(?:는)?\s*)?[“”"‘’'″]\s*「?([^“”"‘’'″」]{1,20}?)」?\s*[“”"‘’'″]\s*(?:이)?라(?:고)?\s*한다\.?(?:\s*이하\s*같다\.?)?\s*\)/g)) {
    const before = t.slice(Math.max(0, m.index - 40), m.index).match(/(?:「([^」]+)」|([^\s(),.“”"]+))\s*$/);
    out.push({ term: m[1].trim(), full: before ? (before[1] ?? before[2]) : null });
  }
  for (const m of t.matchAll(/[“"]([^”"]{1,20})[”"]\s*(?:이)?란\s/g)) out.push({ term: m[1].trim(), full: null });
  return out;
}

// 낱말 뒤에 붙는 조사 — 그 뒤에 한글이 또 이어지면 다른 낱말(“사용자단체”)
const JOSA = ['으로부터', '로부터', '에게서', '으로서', '으로써', '이라도', '이나마', '에게', '께서', '에서', '으로', '이라', '이란', '이며', '이고', '이나', '이든', '부터', '까지', '마다', '보다', '처럼', '만큼', '과', '와', '은', '는', '이', '가', '을', '를', '의', '에', '로', '도', '만', '란', '라', '며', '고', '나', '든', '께', '서'];
/**
 * 글에서 낱말 term이 쓰인 곳 — 앞이 한글·영문·숫자가 아니고, 뒤가 끝·비한글·조사(+비한글)인 곳은 word, 아니면 inside(다른 낱말의 일부)
 * @returns { word: [index], inside: [{ index, word }] }
 */
export function termHits(text, term) {
  const t = String(text ?? '');
  const word = [], inside = [];
  if (!term) return { word, inside };
  for (let i = t.indexOf(term); i >= 0; i = t.indexOf(term, i + 1)) {
    if (/[가-힣A-Za-z0-9]/.test(t[i - 1] ?? '')) continue; // “인재개발원장” 안의 “원장”은 앞이 붙어 있어 이 낱말이 아니다
    const after = t.slice(i + term.length);
    if (!/^[가-힣]/.test(after)) { word.push(i); continue; }
    const j = JOSA.find((p) => after.startsWith(p) && !/^[가-힣]/.test(after.slice(p.length)));
    if (j) word.push(i);
    else {
      // 보여 줄 낱말은 뒤 조사를 뗀 꼴 — “사용자단체의” → “사용자단체”
      let w = term + after.match(/^[가-힣]+/)[0];
      const p = JOSA.find((x) => w.endsWith(x) && w.length - x.length > term.length);
      if (p) w = w.slice(0, -p.length);
      inside.push({ index: i, word: w });
    }
  }
  return { word, inside };
}

/** 보여 줄 문장 — 너무 길면 찾은 곳 앞뒤만 */
const snippet = (text, at = 0, max = 160) => {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const from = Math.max(0, Math.min(at - 50, s.length - max));
  return (from > 0 ? '…' : '') + s.slice(from, from + max) + (from + max < s.length ? '…' : '');
};

/**
 * 적용 결과(applyEdits)에서 단위마다 무엇이 바뀌었는지.
 * @returns Map(단위 key → 'deleted'|'rewritten'|'replaced'|'inserted'|'title')
 */
function changeMap(applied) {
  const out = new Map();
  for (const a of applied ?? []) {
    if (a.isNew) { for (const u of a.new) out.set(u.key, 'inserted'); continue; }
    if (a.isRewrite) {
      const keep = new Set(a.new.map((u) => u.key));
      for (const u of a.old) out.set(u.key, keep.has(u.key) ? 'rewritten' : 'deleted');
      for (const u of a.new) if (!out.has(u.key)) out.set(u.key, 'inserted');
      continue;
    }
    const rewrites = (a.edits ?? []).filter((e) => e.type === 'rewrite').map((e) => e.loc);
    for (const u of a.new) {
      if (u.status === 'deleted') out.set(u.key, 'deleted');
      else if (u.status === 'inserted') out.set(u.key, 'inserted');
      else if (u.status === 'changed') out.set(u.key, rewrites.some((r) => isUnder(u.loc, r)) ? 'rewritten' : 'replaced');
    }
    if (a.newTitle !== a.oldTitle && !out.has(a.key)) out.set(a.key, 'title');
  }
  return out;
}

/** 지금 조례의 단위들 (적용 뒤) — [{ key, loc, level, lead, text, title, status }] */
export function unitsAfter(st, applied) {
  const by = new Map((applied ?? []).map((a) => [`${a.jo}-${a.joSub || 0}`, a]));
  const out = [];
  for (const art of st.articles ?? []) {
    const a = by.get(`${art.jo}-${art.joSub || 0}`);
    if (!a) { for (const u of art.units) if (!u.deleted) out.push({ ...u, title: u.level === 'jo' ? art.title : undefined, status: 'same' }); continue; }
    for (const u of a.new) if (u.status !== 'deleted') out.push({ ...u, title: u.level === 'jo' ? a.newTitle : undefined });
  }
  for (const a of applied ?? []) if (a.isNew) for (const u of a.new) out.push({ ...u, title: u.level === 'jo' ? a.newTitle : undefined });
  return out;
}

/**
 * 가리킨 곳 loc의 상태 — 그 자리나 위 단위가 삭제·고쳐 씀이면 그것, 아래 단위 일부만 바뀌었으면 part*
 * @returns { state: 'deleted'|'rewritten'|'replaced'|'partDeleted'|'partRewritten'|'partReplaced'|null, keys: [바뀐 단위 key] }
 */
function stateOf(loc, changes) {
  const k = locKey(loc);
  const own = changes.get(k);
  if (own === 'deleted' || own === 'rewritten' || own === 'replaced') return { state: own, keys: [k] };
  for (const [key, kind] of changes) {
    if (kind !== 'deleted' && kind !== 'rewritten') continue;
    const p = keyLoc(key);
    if (p && key !== k && isUnder(loc, p)) return { state: kind, keys: [key] };
  }
  const below = [...changes].filter(([key]) => key !== k && keyLoc(key) && isUnder(keyLoc(key), loc));
  const of = (kind) => below.filter(([, x]) => x === kind).map(([key]) => key);
  if (of('deleted').length) return { state: 'partDeleted', keys: of('deleted') };
  if (of('rewritten').length) return { state: 'partRewritten', keys: of('rewritten') };
  if (of('replaced').length) return { state: 'partReplaced', keys: of('replaced') };
  return { state: null, keys: [] };
}
/** “제4조제1항제2호의2가목” → 위치 */
function keyLoc(key) {
  const m = String(key).match(/^제(\d+)조(?:의(\d+))?(?:제(\d+)항)?(?:제(\d+)호(?:의(\d+))?)?(?:([가-하])목)?$/);
  return m ? L(+m[1], +(m[2] || 0), +(m[3] || 0), +(m[4] || 0), +(m[5] || 0), m[6] ? MOK.indexOf(m[6]) + 1 : 0) : null;
}
const keysText = (keys) => keys.join('·');

/**
 * 가운데 항을 새로 두어 뒤 항이 밀린 조(조 전체 고쳐 쓰기로 온 것)는 옮긴 항을 짝지어 본다 — 전에는 “글을 새로 씁니다”로만 알려 번호가 바뀐 줄 몰랐다(2026. 12. 22.)
 * @returns { applied, movedTo: Map(옛 항 key → 새 항 위치) }
 */
function withMoves(list) {
  const applied = (list ?? []).map((a) => { const r = a.isRewrite ? refineArt(a) : a; return r !== a && r.edits?.some((e) => e.type === 'move' && e.fromLocs) ? r : a; });
  const movedTo = new Map();
  for (const a of applied) for (const e of a.edits ?? []) if (e.type === 'move' && e.fromLocs) e.fromLocs.forEach((l, i) => movedTo.set(locKey(l), e.toLocs[i]));
  return { applied, movedTo };
}
/** 이 위치가 옮겨 가는 새 위치의 이름 — 옮기지 않으면 null */
const movedKey = (loc, movedTo) => { const to = loc.hang ? movedTo.get(locKey({ ...loc, ho: 0, hoSub: 0, mok: 0 })) : null; return to ? locKey({ ...loc, hang: to.hang }) : null; };

/**
 * 1단계 — 같은 조례 안의 함께 고칠 곳
 * @param st structureOrdinance 결과 (현행)
 * @param applied applyEdits 결과
 * @param opts { edits: 검증된 조문 지시, annexes: loadAnnexTables 결과, annexApplied: applyAnnexEdits 결과 }
 * @returns [{ where, text, verdict, kind, reason }]
 */
export function findRelatedFixes(st, applied, { edits = [], annexes = [], annexApplied = [] } = {}) {
  if (!applied?.length) return [];
  const mv = withMoves(applied), movedTo = mv.movedTo;
  applied = mv.applied;
  const changes = changeMap(applied);
  const before = (st.units ?? []).filter((u) => !u.deleted);
  const after = unitsAfter(st, applied);
  const allText = before.map((u) => u.text).join('\n');
  const abbrs = lawAbbrs(allText);
  if (/규칙$/.test(st.name ?? '') && !abbrs.has('조례')) abbrs.set('조례', '조례'); // 시행규칙의 “조례 제7조”는 모법 조례의 조
  const external = externalCite(abbrs);
  // “「…법」 제10조에 따른 상담소, 제12조에 따른 보호시설” — 앞의 법령에 이어 적은 것인지 우리 조인지 글자로는 갈리지 않는다(2026. 12. 22.)
  const maybeLaw = (text, at) => {
    const head = text.slice(0, at);
    let end = -1;
    for (const m of head.matchAll(external)) end = m.index + m[0].length;
    const mid = end < 0 ? '' : head.slice(end);
    return end >= 0 && !/다\.\s/.test(mid) && mid.split(/제\s*\d+\s*[조항](?:\s*의\s*\d+)?/).every((p) => p.length <= 60 && /(?:,|및|또는|ㆍ|·|와|과)\s*$/.test(p));
  };
  const textOf = (u) => `${u.lead ? u.lead + ' ' : ''}${u.text ?? ''}`;
  const whereOf = (u, inTitle = false) => (inTitle ? `${u.key}(${u.title}) 제목` : u.key);
  const items = [];
  const seen = new Set();
  const add = (key, x) => { if (seen.has(key)) return; seen.add(key); items.push(x); };
  const order = new Map(after.map((u, i) => [u.key, i]));
  const changedHere = (u) => ['inserted', 'rewritten'].includes(changes.get(u.key)) || [...changes].some(([k, v]) => v === 'rewritten' && keyLoc(k) && isUnder(u.loc, keyLoc(k)));

  // a) 삭제·고쳐 쓴 곳을 가리키는 인용
  for (const u of after) {
    if (changedHere(u)) continue; // 이번에 새로 쓴 글은 “새 문구의 인용 확인”이 본다
    // 별지 서식 번호(“별지 제2호 서식”의 제2호)는 호 인용이 아니다
    const masked = maskExternal(u.text, external).replace(FORM, blank);
    // 인용 문장은 현행 구조에 맞춰 쓰인 글 — “이 항에 호가 있나”는 고치기 전 구조로 본다 (19차 N9)
    for (const c of internalCites(masked, u.loc, { hoHere: hoUnder(st.units, u.loc) })) {
      let k = locKey(c.loc);
      if (!st.byKey?.has(k)) {
        // 현행에도 없던 곳은 건강검진의 몫 — 다만 그 조가 통째로 없어지면(“제8조제1항”인데 제8조에 항이 없어도) 고칠 인용이다(2026. 12. 22.)
        const jo = L(c.loc.jo, c.loc.joSub);
        if (locKey(jo) === k || !st.byKey?.has(locKey(jo)) || stateOf(jo, changes).state !== 'deleted') continue;
        c.loc = jo; k = locKey(jo);
      }
      const to = c.loc.hang ? movedTo.get(locKey({ ...c.loc, ho: 0, hoSub: 0, mok: 0 })) : null;
      if (to) {
        // 옮긴 항 안의 “제1호”는 항과 함께 옮겨 가므로 고칠 것이 없다 — 항 번호를 적은 인용만
        if (!/항/.test(c.text)) continue;
        const now = locKey({ ...c.loc, hang: to.hang });
        add(`a|${u.key}|${k}`, { where: whereOf(u), text: snippet(textOf(u), c.index + (u.lead ? u.lead.length + 1 : 0)), verdict: 'fix', kind: 'cite', target: k, reason: `“${c.text}”: 가리키는 ${k}${iGa(k)} ${now}${euroRo(now)} 옮겨집니다 — 인용 번호를 고치세요` });
        continue;
      }
      if (k === u.key) continue; // 자기 자신
      const { state, keys } = stateOf(c.loc, changes);
      if (!state || /Replaced$|^replaced$/.test(state)) continue; // 문구만 바꾼 곳은 번호·뜻이 그대로
      const quote = snippet(textOf(u), c.index + (u.lead ? u.lead.length + 1 : 0));
      const sub = keys[0] !== k ? `(${keys[0]}에 딸림)` : '';
      const [verdict, reason] = state === 'deleted' && maybeLaw(u.text, c.index)
        ? ['check', `“${c.text}”${iGa(c.text)} 바로 앞에 적은 법령의 조문인지 ${k}${sub}인지 확인하세요 — 이 조례의 것이면 ${k}${iGa(k)} 삭제되므로 고쳐야 합니다`]
        : state === 'deleted'
        ? ['fix', `가리키는 ${k}${sub}${iGa(k)} 삭제됩니다 — 인용을 고치거나 지우세요`]
          : state === 'rewritten' ? ['check', `가리키는 ${k}${sub}의 글을 새로 씁니다 — 인용한 뜻이 그대로 맞는지 보세요`]
            : state === 'partDeleted' ? ['check', `가리키는 ${k} 가운데 ${keysText(keys)}${iGa(keys.at(-1))} 삭제됩니다 — 남은 곳만으로 인용이 맞는지 보세요`]
              : ['ok', `가리키는 ${k} 가운데 ${keysText(keys)}만 새로 씁니다 — ${k}${eunNeun(k)} 그대로 있어 인용은 둬도 됩니다`];
      add(`a|${u.key}|${k}`, { where: whereOf(u), text: quote, verdict, kind: 'cite', target: k, reason: `“${c.text}”: ${reason}` });
    }
  }

  // a-2) “법 제17조제1항제1호 및 제29조제1호의 행위” — 법령 인용에 이어 적어 그 법령의 것으로 가린 조항이, 실은 이 조례의 삭제되는 조항일 수 있다
  //      (충청북도 자연유산 보존 및 활용에 관한 조례 제30조ㆍ제47조). 항ㆍ호까지 이 조례에 똑같이 있을 때만 확인으로 알린다(2026. 12. 22.)
  const firstOnly = externalCite(abbrs, { chain: false });
  for (const u of after) {
    if (changedHere(u)) continue;
    const full = maskExternal(u.text, external);
    for (const c of internalCites(maskExternal(u.text, firstOnly, { tail: false }).replace(FORM, blank), u.loc, { hoHere: hoUnder(st.units, u.loc) })) {
      const k = locKey(c.loc);
      if (!(c.loc.hang || c.loc.ho) || !/^제\s*\d+\s*조/.test(c.text) || full.slice(c.index, c.index + 2).trim() || !/(?<![가-힣])(?:법|영)\s*제[^「」.]*$/.test(u.text.slice(0, c.index)) || !st.byKey?.has(k) || stateOf(c.loc, changes).state !== 'deleted') continue;
      add(`a|${u.key}|${k}`, { where: whereOf(u), text: snippet(textOf(u), c.index + (u.lead ? u.lead.length + 1 : 0)), verdict: 'check', kind: 'cite', target: k, reason: `“${c.text}”${iGa(c.text)} 바로 앞에 적은 법령의 조문인지 ${k}인지 확인하세요 — 이 조례의 것이면 ${k}${iGa(k)} 삭제되므로 고쳐야 합니다` });
    }
  }

  // 낱말 term을 쓰는 곳 (조문 글과 조 제목) — 낱말로 쓴 곳 word, 다른 낱말 안에 든 곳 inside
  const usersOf = (term, also = '') => {
    const word = [], inside = [];
    for (const u of after) {
      for (const [field, inTitle] of [[u.text, false], [u.title, true]]) {
        if (!field) continue;
        const hit = termHits(maskFor(field, also), term);
        if (hit.word.length) word.push({ u, inTitle, at: hit.word[0], n: hit.word.length });
        else if (hit.inside.length) inside.push({ u, inTitle, at: hit.inside[0].index, words: hit.inside.map((x) => x.word) });
      }
    }
    return { word, inside };
  };
  // 여러 곳은 한 건으로 — 곳 목록과 첫 문장
  const placeList = (hits) => hits.map((x) => whereOf(x.u, x.inTitle)).join(', ');
  const firstText = (x) => snippet(x.inTitle ? x.u.title : textOf(x.u), x.at + (x.inTitle || !x.u.lead ? 0 : x.u.lead.length + 1));

  // c) 바꾼 용어의 옛 낱말이 남은 곳
  const swapped = new Set();
  for (const e of edits.filter((x) => x.type === 'replace')) {
    const strip = (s) => String(s ?? '').replace(/[“”"‘’'「」]/g, '').trim();
    const oldW = strip(e.find), newW = strip(e.replace);
    if (!/^[가-힣ㆍ·]{2,20}$/.test(oldW) || !/^[가-힣ㆍ·]{1,20}$/.test(newW) || oldW === newW || swapped.has(oldW)) continue;
    const defined = /[“"]/.test(e.find) || definitions((st.byKey?.get(e.key)?.text) ?? '').some((d) => d.term === oldW);
    swapped.add(oldW);
    // 새 낱말 안의 옛 낱말(“사용자”→“시설 사용자”)은 보지 않는다
    const { word, inside } = usersOf(oldW, newW);
    if (word.length) {
      add(`c|${oldW}`, { where: placeList(word), text: firstText(word[0]), verdict: defined ? 'fix' : 'check', kind: 'term', target: e.key,
        reason: `${e.key}에서 ${defined ? '정의한 용어 ' : ''}“${oldW}”${eulReul(oldW)} “${newW}”${euroRo(newW)} 바꿨는데 옛 용어 “${oldW}”${iGa(oldW)} ${word.length}곳에 남아 있습니다${defined ? ' — 같은 말로 맞추세요' : ' — 같은 뜻이면 함께 바꾸세요'}` });
    }
    if (inside.length) {
      const words = [...new Set(inside.flatMap((x) => x.words))];
      add(`c|${oldW}|in`, { where: placeList(inside), text: firstText(inside[0]), verdict: 'ok', kind: 'term', target: e.key,
        reason: `“${words.join('”, “')}”${eunNeun(words.at(-1))} 다른 낱말이라 그대로 둡니다 — 뜻이 “${oldW}”${wa(oldW)} 이어지면 함께 바꿀지 보세요` });
    }
  }

  // b) 사라진 정의·약칭을 계속 쓰는 곳
  const defsBefore = new Map();
  for (const u of before) for (const d of definitions(u.text)) if (!defsBefore.has(d.term)) defsBefore.set(d.term, { ...d, key: u.key });
  const defsAfter = new Set(after.flatMap((u) => definitions(u.text).map((d) => d.term)));
  for (const [term, d] of defsBefore) {
    if (defsAfter.has(term) || swapped.has(term)) continue;
    const { word } = usersOf(term);
    if (!word.length) continue;
    add(`b|${term}`, { where: placeList(word), text: firstText(word[0]), verdict: 'fix', kind: 'definition', target: d.key,
      reason: `“${term}”의 정의(${d.key}${d.full ? `의 “${d.full}(이하 “${term}”…)”` : ''})가 이번 개정으로 사라지는데 ${word.length}곳에서 계속 씁니다 — 처음 쓰는 곳에 정의를 다시 두거나${d.full ? ` “${d.full}”${euroRo(d.full)}` : ''} 풀어 쓰세요` });
  }

  // d) 별표 제목의 “(제N조제M항 관련)”, 더는 인용되지 않는 별표·별지 서식
  const rewritten = new Map((annexApplied ?? []).filter((x) => x.rewrite).map((x) => [x.label, x.rewrite.title]));
  for (const a of annexes ?? []) {
    const title = rewritten.get(a.label) ?? a.title ?? '';
    for (const m of String(`${title} ${a.header ?? ''}`).matchAll(/\(([^()]*?)\s*관련\s*\)/g)) {
      for (const c of internalCites(maskExternal(m[1], external), L(0))) {
        const k = locKey(c.loc);
        if (!st.byKey?.has(k)) continue;
        const now = /항/.test(c.text) && movedKey(c.loc, movedTo);
        if (now) { add(`d|${a.label}|${k}`, { where: `${a.label} 제목`, text: title.trim(), verdict: 'fix', kind: 'annex', target: k, reason: `제목의 “(${m[1].trim()} 관련)”이 가리키는 ${k}${iGa(k)} ${now}${euroRo(now)} 옮겨집니다 — 번호를 고치세요` }); continue; }
        const { state, keys } = stateOf(c.loc, changes);
        if (!state || /eplaced$/.test(state)) continue;
        const verdict = state === 'deleted' ? 'fix' : state === 'partRewritten' ? 'ok' : 'check';
        add(`d|${a.label}|${k}`, { where: `${a.label} 제목`, text: title.trim(), verdict, kind: 'annex', target: k,
          reason: state === 'deleted' ? `제목의 “(${m[1].trim()} 관련)”이 가리키는 ${k}${iGa(k)} 삭제됩니다 — 별표를 인용하는 새 근거 조문으로 고치세요`
            : state === 'rewritten' ? `제목이 가리키는 ${k}의 글을 새로 씁니다 — 새 글이 이 별표를 계속 인용하는지 보세요`
              : state === 'partDeleted' ? `제목이 가리키는 ${k} 가운데 ${keysText(keys)}${iGa(keys.at(-1))} 삭제됩니다 — 근거 조문이 맞는지 보세요`
                : `제목이 가리키는 ${k} 가운데 ${keysText(keys)}만 새로 씁니다` });
      }
    }
  }
  const citeMap = (units) => {
    const m = new Map();
    for (const u of units) for (const c of formCites(maskExternal(u.text, external))) if (!m.has(c.label)) m.set(c.label, { u, c });
    return m;
  };
  const was = citeMap(before), now = citeMap(after);
  for (const [label, { u, c }] of was) {
    if (now.has(label)) continue;
    const annex = /^별표/.test(label);
    add(`d|gone|${label}`, { where: label, text: snippet(textOf(u), c.index + (u.lead ? u.lead.length + 1 : 0)), verdict: 'check', kind: 'annex', target: u.key,
      reason: `${label}${eulReul(label)} 인용하던 ${u.key}의 글이 ${changes.get(u.key) === 'deleted' ? '삭제되어' : '바뀌어'} 이제 어디서도 ${label}${eulReul(label)} 인용하지 않습니다 — ${annex ? '별표를 지우거나 근거 조문에 다시 넣으세요' : '서식을 더 쓰지 않으면 별지 서식도 함께 정리하고, 계속 쓰면 근거 문구를 다시 넣으세요'}` });
  }

  const pos = (x) => order.get(String(x.where).replace(/[,(].*$/, '').replace(/ 제목$/, '').trim()) ?? 1e6;
  return items.sort((a, b) => RANK[a.verdict] - RANK[b.verdict] || pos(a) - pos(b));
  function maskFor(text, also = '') {
    // 「…」 안(법령 이름)과 새 낱말은 보지 않는다
    let t = String(text ?? '').replace(/「[^」]*」/g, blank);
    if (also) t = t.split(also).join(' '.repeat(also.length));
    return t;
  }
}

const eunNeun = (w) => (finalConsonant(w) ? '은' : '는');
const wa = (w) => (finalConsonant(w) ? '과' : '와');

/**
 * 2단계 — 이 조례를 인용한 다른 자치법규
 * @param st 고치는 조례 (structureOrdinance)
 * @param applied applyEdits 결과, annexApplied: applyAnnexEdits 결과
 * @param opts { home, ordinances: 시험용 — 받아 둔 자치법규 목록(주면 법제처 조회를 하지 않음), newName: 제명을 바꿀 때 새 이름,
 *   trusted: 건강검진 정비안이 고른 새 이름 — 이 이름으로 바꾸는 지시만 “이름만 바뀜”으로 본다 }
 * @returns { items: [{ name, mst, rule, where, text, relation, verdict, reason }], unrelated: [{ name, where }], searched, via, note, error? }
 */
export async function findCitedBy(st, applied, { annexApplied = [], home = null, ordinances = null, newName = null, trusted = [] } = {}) {
  const { applied: moved, movedTo } = withMoves(applied);
  const changes = changeMap(moved);
  const annexChanged = new Set((annexApplied ?? []).map((x) => x.label));
  // 가리키는 조의 지시가 모두 「이름」 바꾸기뿐인가
  const renameOnlyAt = (l) => {
    const a = (applied ?? []).find((x) => x.jo === l.jo && (x.joSub || 0) === (l.joSub || 0));
    return !!a?.edits?.length && a.edits.every((e) => isRenameEdit(e, trusted));
  };
  const self = nospace(st.name);
  let via = 'given', list = ordinances;
  if (!list) {
    let h = home;
    if (!h) { try { h = st.org ? resolveHome(st.org) : getHome(); } catch { h = getHome(); } if (h.invalid) h = getHome(); }
    let cands;
    try { cands = await searchOrdinanceCandidates(st.name, homeScope(h)); via = 'search'; }
    catch { cands = await listOrgOrdinances(h.org, h.sidoKey); via = 'list'; }
    list = [];
    for (const c of cands) {
      if (c.mst === st.mst || nospace(c.name) === self) continue;
      try { list.push(await getOrdinance(c.mst)); } catch { /* 받지 못한 것은 건너뜀 */ }
    }
  }
  const items = [], unrelated = [];
  for (const ord of list) {
    if (nospace(ord.name) === self || ord.mst === st.mst) continue;
    const rule = nospace(ord.name) === self + '시행규칙' || (/규칙$/.test(ord.name) && nospace(ord.name).startsWith(self));
    const skip = new Set((ord.articles ?? []).filter(isAmendingArticle).map((a) => a.label));
    for (const c of findCitations(ord, st.name)) {
      if (c.kind !== 'law' || skip.has(c.article.label)) continue;
      const where = `${c.article.label}${c.article.title ? `(${c.article.title})` : ''}`;
      const base = { name: ord.name, mst: ord.mst, rule, where, text: snippet(c.context, 0, 200) };
      if (newName) { items.push({ ...base, relation: 'renamed', verdict: 'fix', reason: `제명이 「${newName}」${euroRo(newName)} 바뀌므로 인용한 이름을 고쳐야 합니다` }); continue; }
      let best = null;
      for (const l of c.locs ?? []) {
        let r;
        if (l.annex) r = annexChanged.has(l.annex) ? { relation: 'changed', verdict: 'check', reason: `가리키는 ${l.annex}의 내용이 바뀝니다 — 인용한 뜻이 그대로인지 보세요` } : null;
        else {
          const k = locKey(l);
          const { state, keys } = stateOf(l, changes), now = movedKey(l, movedTo);
          if (now) r = { relation: 'changed', verdict: 'fix', reason: `가리키는 ${k}${iGa(k)} ${now}${euroRo(now)} 옮겨집니다 — 인용 번호를 고쳐야 합니다` };
          else if (state === 'deleted') r = { relation: 'changed', verdict: 'fix', reason: `가리키는 ${k}${keys[0] !== k ? `(${keys[0]})` : ''}${iGa(k)} 삭제됩니다 — 인용을 고쳐야 합니다` };
          // 같은 조례 안(findRelatedFixes)과 같은 기준 — 인용한 법령·자치법규 이름만 바꾼 곳(건강검진 정비안 등)은 조 번호·뜻이 그대로라 그대로 둬도 됨
          else if ((state === 'replaced' || state === 'partReplaced') && renameOnlyAt(l)) r = { relation: 'changed', verdict: 'ok', reason: `가리키는 ${k}${state === 'partReplaced' ? ` 가운데 ${keysText(keys)}` : ''}에서 인용한 법령 이름만 바뀝니다 — 조 번호·뜻이 그대로라 인용은 그대로 둬도 됩니다` };
          else if (state === 'rewritten' || state === 'replaced') r = { relation: 'changed', verdict: 'check', reason: `가리키는 ${k}${keys[0] !== k ? `(${keys[0]})` : ''}의 글이 바뀝니다 — 인용한 뜻이 그대로인지 보세요` };
          else if (state) r = { relation: 'changed', verdict: 'check', reason: `가리키는 ${k} 가운데 ${keysText(keys)}${state === 'partDeleted' ? `${iGa(keysText(keys))} 삭제됩니다` : '의 글이 바뀝니다'} — 바뀐 조를 가리키므로 인용한 뜻이 그대로인지 보세요` };
          else {
            const sameJo = [...changes.keys()].filter((key) => { const p = keyLoc(key); return p && p.jo === l.jo && (p.joSub || 0) === (l.joSub || 0); });
            if (sameJo.length) r = { relation: 'sameArticle', verdict: 'ok', reason: `같은 조의 다른 곳(${keysText(sameJo)})만 바뀝니다 — ${k}${eulReul(k)} 가리키는 인용은 그대로 둬도 됩니다` };
          }
        }
        if (r && (!best || RANK[r.verdict] < RANK[best.verdict])) best = r;
      }
      if (best) items.push({ ...base, ...best });
      else unrelated.push({ name: ord.name, mst: ord.mst, rule, where, locs: (c.locs ?? []).map((l) => l.annex ?? locKey(l)).join(', ') });
    }
  }
  items.sort((a, b) => (b.rule - a.rule) || RANK[a.verdict] - RANK[b.verdict] || a.name.localeCompare(b.name, 'ko'));
  unrelated.sort((a, b) => (b.rule - a.rule) || a.name.localeCompare(b.name, 'ko'));
  const hasRule = [...items, ...unrelated].some((x) => x.rule);
  return { items, unrelated, via, searched: list.length, note: hasRule ? '시행규칙의 별지 서식은 글이 없어(한글 첨부) 살펴보지 못했습니다 — 서식에 조 번호가 적혀 있으면 직접 확인하세요' : null };
}

/**
 * 이름 바꾸기 짝 — replace 지시마다 바뀐 낱말을 어절까지 넓혀 { from, to }로.
 *   “대전광역시인재개발원장(” → “대전광역시공무원교육원장(” : { from: '대전광역시인재개발원장', to: '대전광역시공무원교육원장' }
 * 고친 뒤 본문(조 제목 포함)에 from이 하나도 남지 않은 것만 — 몇 곳만 고친 것은 이름을 바꾼 것이 아니다.
 * @param afterText 고친 뒤 조례 본문 전체
 * @returns [{ from, to }] (from이 긴 것부터)
 */
export function renamePairs(edits, afterText) {
  const out = new Map();
  const strip = (s) => String(s ?? '').replace(/[“”"‘’'「」]/g, '');
  const H = /[가-힣ㆍ·]/;
  for (const e of edits ?? []) {
    // 「」로 인용한 법령·자치법규 이름 바꾸기(건강검진 정비안 등)는 기관 이름 바꾸기가 아니다
    if (e.type !== 'replace' || /「/.test(e.find ?? '')) continue;
    const f = strip(e.find), r = strip(e.replace);
    if (!f || !r || f === r) continue;
    let p = 0; while (p < f.length && p < r.length && f[p] === r[p]) p++;
    let s = 0; while (s < f.length - p && s < r.length - p && f[f.length - 1 - s] === r[r.length - 1 - s]) s++;
    // 바뀐 부분을 앞뒤 한글로 이어지는 데까지 넓힌다(앞뒤 같은 글자라 두 쪽을 같은 만큼)
    let a = p; while (a > 0 && H.test(f[a - 1])) a--;
    let b = 0; while (b < s && H.test(f[f.length - s + b])) b++;
    const from = f.slice(a, f.length - s + b).trim(), to = r.slice(a, r.length - s + b).trim();
    if (!/^[가-힣ㆍ·]{2,30}$/.test(from) || !/^[가-힣ㆍ·]{1,30}$/.test(to) || from === to) continue;
    if (findAll(afterText ?? '', from).length) continue; // 고친 뒤에도 남음 — 이름 바꾸기가 아님
    out.set(from, to);
  }
  return [...out].map(([from, to]) => ({ from, to })).sort((x, y) => y.from.length - x.from.length);
}

/**
 * 이름 바꾸기 짝을 제명에 그대로 적용한 새 제명 (긴 짝부터, 제명에 있는 것만). 바뀌지 않으면 null
 */
export function renamedTitle(name, pairs) {
  let n = name;
  for (const { from, to } of pairs ?? []) { const h = findAll(n, from); if (h.length) n = n.slice(0, h[0].index) + to + n.slice(h[0].index + h[0].len); }
  return n !== name ? n : null;
}

/**
 * 3단계 — 이번 개정에서 이름(기관 이름 등)을 본문 전체에서 바꿨을 때, 같은 이름이 글 속에 나오는 우리 기관의 다른 자치법규.
 * 「」 인용이 아니라 글 속 이름이라 2단계(findCitedBy)로는 잡히지 않는다. 안내만 — 함께 고칠지 확인(보통 이름을 바꾸는 조례의 부칙 ‘다른 조례의 개정’).
 * 찾는 말은 앞의 우리 기관 이름(“대전광역시”)을 뗀 것, 다른 짝 안에 든 짧은 말(4글자 이상)은 그것 하나로 모은다.
 * 다른 조례를 고치는 조(부칙 등)는 보지 않는다.
 * @param opts { home, ordinances: 시험용 — 받아 둔 자치법규 목록, limit: 받아 볼 후보 수 }
 * @returns { items, searched, more } — items는 findCitedBy의 items와 같은 꼴(relation: 'term', verdict: 'check')
 */
export async function findNameElsewhere(st, pairs, { home = null, ordinances = null, limit = 30 } = {}) {
  let h = home;
  if (!h) { try { h = st.org ? resolveHome(st.org) : getHome(); } catch { h = getHome(); } if (h.invalid) h = getHome(); }
  const org = String(h.org ?? st.org ?? '');
  const bare = (s) => (org && s.startsWith(org) && s.length - org.length >= 2 ? s.slice(org.length) : s);
  let terms = (pairs ?? []).map((p) => ({ from: bare(p.from), to: bare(p.to), full: p }));
  // “인재개발원장”과 “인재개발원”이 함께 있으면 “인재개발원” 하나로 (짧은 쪽이 4글자 이상일 때만 — “교육원” 같은 흔한 말로 넓히지 않는다)
  terms = terms.filter((t) => !terms.some((u) => u !== t && u.from.length >= 4 && u.from.length < t.from.length && t.from.includes(u.from)));
  terms = terms.filter((t) => t.from.length >= 4);
  const scope = h.level === 'sido' ? { region: h.sidoKey, scope: 'city' } : { region: h.sidoKey, only: h.org };
  const self = nospace(st.name);
  const items = [], seen = new Set();
  let searched = 0, more = 0;
  for (const t of terms) {
    let list = ordinances;
    if (!list) {
      const cands = (await searchOrdinanceCandidates(t.from, scope)).filter((c) => c.mst !== st.mst && nospace(c.name) !== self);
      more += Math.max(0, cands.length - limit);
      list = [];
      for (const c of cands.slice(0, limit)) { try { list.push(await getOrdinance(c.mst)); } catch { /* 받지 못한 것은 건너뜀 */ } }
    }
    for (const ord of list) {
      if (ord.mst === st.mst || nospace(ord.name) === self || seen.has(ord.name)) continue;
      searched++;
      const where = [];
      let text = '';
      // 다른 낱말 안에 든 것(“지방자치인재개발원” 안의 “인재개발원”)은 다른 기관 — 앞이 한글이면 우리 기관 이름(“대전광역시”)이 붙은 것만
      const hitsOf = (s) => findAll(s, t.from).filter((x) => { const pre = s.slice(0, x.index); return !/[가-힣]$/.test(pre) || (org && nospace(pre).endsWith(nospace(org))); });
      if (hitsOf(ord.name ?? '').length) { where.push('제명'); text = ord.name; }
      for (const a of (ord.articles ?? []).filter((x) => !isAmendingArticle(x))) {
        const body = `${a.title ?? ''} ${a.text ?? ''}`;
        const hit = hitsOf(body);
        if (!hit.length) continue;
        where.push(a.label);
        if (!text) text = snippet(body, hit[0].index);
      }
      if (!where.length) continue;
      seen.add(ord.name);
      items.push({ name: ord.name, mst: ord.mst, rule: false, where: where.length > 6 ? `${where.slice(0, 6).join(', ')} 외 ${where.length - 6}곳` : where.join(', '), text,
        relation: 'term', verdict: 'check',
        reason: `이번에 “${t.from}”${eulReul(t.from)} “${t.to}”${euroRo(t.to)} 바꿨는데 이 자치법규에도 “${t.from}”${iGa(t.from)} 나옵니다 — 같은 기관·이름이면 함께 고치세요(보통 이름을 바꾸는 조례의 부칙 ‘다른 조례의 개정’으로 함께 고칩니다)` });
    }
  }
  items.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  return { items, searched, more, terms: terms.map((t) => t.from) };
}

/**
 * 「」 안의 이름만 바꾸는 지시인가 — “「공원녹지법」” → “「도시공원 및 녹지 등에 관한 법률」” (건강검진 정비안의 꼴).
 * 「」 밖의 글은 그대로여야 한다 (“할 수 있다” → “한다”처럼 뜻이 바뀌는 문구는 아님)
 * 새로 들어가는 이름은 trusted(건강검진이 법제처 자료로 고른 새 이름)여야 한다 — 「도로법」 → 「농어촌도로 정비법」처럼
 * 다른 법으로 바꾸는 것은 뜻이 바뀔 수 있어 이름 바꾸기로 보지 않는다
 */
export const isRenameEdit = (e, trusted = []) => {
  if (e?.type !== 'replace' || !/「/.test(e.find ?? '') || !/「/.test(e.replace ?? '')) return false;
  const outside = (s) => String(s).replace(/「[^「」]*」/g, '「」').replace(/\s+/g, '');
  if (outside(e.find) !== outside(e.replace)) return false;
  const names = (s) => [...String(s).matchAll(/「([^「」]*)」/g)].map((m) => nospace(m[1]));
  const old = new Set(names(e.find)), ok = new Set(trusted.map(nospace));
  return names(e.replace).every((n) => old.has(n) || ok.has(n));
};

/** 고쳐야 함·확인 건수 (그대로 둬도 됨은 세지 않는다) */
export const xrefCount = (related = [], citedBy = null) => [...related, ...(citedBy?.items ?? [])].filter((x) => x.verdict !== 'ok').length;

/** 명령줄 한 줄 요약 */
export function xrefLine(related = [], citedBy = null) {
  const all = [...related, ...(citedBy?.items ?? [])];
  const n = (v) => all.filter((x) => x.verdict === v).length;
  if (!all.length) return `함께 고칠 곳: 없음${citedBy?.error ? ` (다른 자치법규는 찾지 못함 — ${citedBy.error})` : ''}`;
  const parts = [n('fix') && `고쳐야 함 ${n('fix')}`, n('check') && `확인 ${n('check')}`, n('ok') && `그대로 둬도 됨 ${n('ok')}`].filter(Boolean).join(' · ');
  return `함께 고칠 곳 ${all.length - n('ok')}건 (${parts}) — 같은 조례 안 ${related.length} · 다른 자치법규 ${citedBy?.items?.length ?? 0}`;
}
