/**
 * 개정문 해석기 — "○○법 일부를 다음과 같이 개정한다." 아래의 지시문을 동작(op) 목록으로 바꾼다.
 *
 *   제15조제4항 각 호 외의 부분 중 “A”을 “B”로 하고, 같은 항 각 호 외의 부분에 단서를 다음과 같이 신설한다.
 *   → [{ type: 'replace', loc: 제15조제4항, part: '각 호 외의 부분', pairs: [[A, B]] },
 *      { type: 'insert',  loc: 제15조제4항, part: '단서', body: ['다만, …'] }]
 *
 * op.type: replace | delete | insert | rewrite | move | rename(제명) | heading(장·절 제목) | annex | unknown
 * 해석하지 못한 지시는 버리지 않고 unknown으로 남겨 사람이 보게 한다 — 부칙 개정 지시, 그리고 어느 지시에도 붙지 못했거나
 * 앞 지시의 떠돌이 본문이 될 줄이 지시처럼 생겼으면(“…를 …로 한다.”, “…를 삭제한다.” 등) 그 줄도 unknown으로 드러낸다.
 */
import { parseLocAt, parseRel, levelOf, locKey } from './location.js';
import { circledNum } from './text.js';

const DOC_PREFIX = /^((?:법률|대통령령|총리령|[가-힣]+부령|조례|규칙)\s*제\s*\d+호\s+.+?\s*일부개정(?:법률|령|조례|규칙)?)\s+(?=제\d+조)/;
const INSTR_START = /^(?:(?:법률|대통령령|총리령|[가-힣]+부령|조례|규칙)\s*제\s*\d+호\s+.+?일부개정\S*\s+)?(?:제\d+조|같은 (?:조|항|호|목)|제명\s*(?:중\s*)?[“"]|제\d+(?:편|장|절|관)(?:의\d+)?(?:제\d+(?:장|절|관)(?:의\d+)?)*(?:의 제목|\s*\(|\s*다음에\s|\s*(?:을|를)\s))/;
const INSTR_END = /(?:신설한다|삭제한다|(?:으로|로) 한다|다음과 같이 한다)\.?$/;
const QUALIFIER = /^\s*(의 제목|전단 및 후단|본문 및 단서|제목 외의 부분(?: (?:본문|단서|전단|후단))?|각 (?:호|목) 외의 부분(?: (?:본문|단서|전단|후단))?|본문|단서|전단|후단)/;
// “A”를 “B”로 / “A” 및 “B”를 각각 “C” 및 “D”로 / “A”, “B” 및 “C”를 각각 “D”로(새 말이 하나면 모두 그 말로) / “A”를 삭제
const QLIST = String.raw`(?:⟦\d+⟧\s*(?:,|및|ㆍ|와|과)\s*)*⟦\d+⟧`;
const PAIR = new RegExp(String.raw`(${QLIST})\s*(?:을|를)\s*(?:각각\s*)?(?:(${QLIST})\s*(?:으로|로)|(삭제))`, 'g');
const qids = (s) => [...s.matchAll(/⟦(\d+)⟧/g)].map((m) => m[1]);

/**
 * 바꿀 문구 쌍. 여럿을 “각각” 짝지은 꼴은 together(한꺼번에 바꿈 — “시장”→“시장ㆍ군수”와 “군수”→“시장ㆍ군수”가 서로의 결과를 다시 바꾸지 않게)
 * @returns { pairs, together } | { mismatch: [바꿀 말 수, 새 말 수] }
 */
function readPairs(s, q) {
  const pairs = [];
  let together = false;
  for (const m of s.matchAll(PAIR)) {
    const from = qids(m[1]).map(q);
    const to = m[3] ? [''] : qids(m[2]).map(q);
    if (from.length === 1 && to.length === 1) { pairs.push([from[0], to[0]]); continue; }
    if (to.length !== 1 && to.length !== from.length) return { mismatch: [from.length, to.length] };
    together = true;
    from.forEach((a, i) => pairs.push([a, to.length === 1 ? to[0] : to[i]]));
  }
  return { pairs, together };
}

// 조 번호를 옮기며 함께 고칠 때 위치 뒤에 붙는 옛 번호: “제8조(종전의 제7조)제1항 중 …”, “같은 조(종전의 제7조) 중 …”
const FORMER = /\s*\(종전의\s[^()]*\)/g;

// 장·절 단위 지시: “제3장의2(제20조의2부터 제20조의3까지)를 다음과 같이 신설한다.”, “제2장제3절(제15조 및 제16조)을 삭제한다.”,
// “제2장의 제목 “A”를 “B”로 한다.”
const CH = String.raw`제\d+(?:편|장|절|관)(?:의\d+)?(?:제\d+(?:장|절|관)(?:의\d+)?)*`;
const CH_UNIT = new RegExp(String.raw`^(?:(${CH})\s*다음에\s+)?(${CH})\s*\(([^()]+)\)\s*(?:을|를)\s*(?:각각\s*)?(다음과 같이 신설|삭제|다음과 같이)$`);
const CH_TITLE = new RegExp(String.raw`^(${CH})의 제목\s*(?:중\s*)?(.*)$`);
// 든 조를 적지 않은 장·절 신설 — “제3장의2를 다음과 같이 신설한다.” 조는 본문에서 읽는다(2026. 12. 23.)
const CH_BARE = new RegExp(String.raw`^(?:(?:${CH})\s*다음에\s+)?(${CH})\s*(?:을|를)\s*다음과 같이 신설$`);
/** 장·절 머리 줄(“제3장의2 소규모공연”) — 장·절 신설 본문에서 조 본문으로 넣지 않는다 */
const CH_HEAD = /^제\d+(?:편|장|절|관)(?:의\d+)?(?:\s|$)/;

// 부칙 개정 지시: “부칙 제2조 중 …”, “법률 제12345호 공연법 일부개정법률 부칙 제2조 중 …” — 본칙 조문과 섞지 않고 unknown으로 드러낸다
const ADDENDA_INSTR = /^(?:(?:법률|대통령령|총리령|[가-힣]+부령|조례|규칙)\s*제\s*\d+호\s+\S.*?\s*)?부\s*칙\s*(?:\([^()]*\)\s*)?(?:제\d+[조항]|중\s|(?:을|를)\s|에\s)/;
// 지시처럼 생긴 줄 — 어느 지시에도 붙지 못했거나 본문을 받지 않는 지시 뒤에 오면 말없이 버리지 않고 드러낸다
const LOOKS_INSTR = /(?:을|를)\s.*(?:신설한다|삭제한다|(?:으로|로) 한다|다음과 같이 한다)\.?$/;

// 조·장·제명으로 시작해 “…한다.”로 끝나는 줄(“제5조 본문 중 “가” 다음에 “나”를 추가한다.”) — 조 머리(“제5조(제목) …”)는 빼고(2026. 12. 23.)
const LOOSE_INSTR = /^(?:제\d+(?:조|편|장|절|관)(?:의\d+)?(?!\s*\()|같은\s(?:조|항|호|목)|제명|본칙|제목)[^.]*[“"중를을에].*한다\.?$/;

// 별표·서식 개정 지시: “별지 제13호서식 및 별지 제14호서식을 각각 별지와 같이 신설한다.”, “별표 1을 별표와 같이 한다.”
// 내용이 첨부(표·서식)라 글자로 대조하지 않는다 — 앞 지시의 신설 본문으로 붙지 않게 지시로만 읽는다
// 표준 밖 꼴(“별표 1의 … 최소 징계양정 기준을 감봉으로 상향한다.” — 지방공무원 징계규칙 일부개정안, “【별지 제1호서식】중 …” — 학교급식법 시행규칙 일부개정령안, 2026. 12. 입법예고)도 별표 지시로 드러낸다
const ANNEX_INSTR = /^[【[]?\s*(?:별표|별지)\s*(?:제\s*)?\d.*?(?:신설한다|삭제한다|(?:으로|로) 한다|(?:와|과) 같이 한다|다음과 같이 한다|[가-힣]+한다)\.?$/;
// 번호 없는 별표ㆍ서식(“별표를 별지와 같이 한다.”, “별지 서식 중 “A”를 “B”로 한다.”) — “별표에 따른 …으로 한다.”는 신설 본문이므로 정해진 꼴만(2026. 12. 23.)
const ANNEX_BARE = /^[【[]?\s*(?:별표|별지\s*서식)\s*[】\]]?\s*(?:(?:를|을)\s+(?:각각\s+)?(?:(?:별지|별표|다음)(?:와|과)?\s*같이\s*(?:신설)?한다|삭제한다)|(?:의\s[^“]*?)?\s*중\s*[“"].*(?:(?:으로|로)\s*한다|삭제한다|신설한다)|(?:및|ㆍ|,)\s*(?:별표|별지)[^“]*(?:같이\s*(?:신설)?한다|삭제한다))\.?$/;
const isAnnexInstruction = (line) => ANNEX_INSTR.test(line.trim()) || ANNEX_BARE.test(line.trim());

/**
 * 조문 머리("제2조의2(소득인정액의 산정) …", "제9조(종전의 위원회에 관한 경과조치) …")로 시작하는 줄은 신설 본문이지 지시문이 아니다.
 * 옛 번호 괄호("제8조(종전의 제7조)제1항 중 …")만 지시로 읽는다 — 괄호가 옛 번호로 바로 닫힐 때만.
 * 경과조치 조 제목 "제9조(종전의 제7조에 따른 지정의 효력) … 센터로 한다."는 신설 본문이다.
 */
function isInstruction(line) {
  const s = line.trim();
  // “제3조에 따른 지원 대상은 … 자로 한다.”는 고쳐 쓰거나 새로 두는 본문이다 — 지시는 “제3조에 제2항을 …”처럼 이어진다
  if (/^제\d+조(?:의\d+)?(?:제\d+[항호](?:의\d+)?)*에\s*(?:따른|따라|따르|의한|의하여|불구하고|해당하는)/.test(s)) return false;
  return INSTR_START.test(s) && INSTR_END.test(s) && !/^제\d+조(?:의\d+)?\s*\((?!종전의\s*제\d+조(?:의\d+)?\s*\))/.test(s);
}

// 인용부호 안의 “부칙”(“… 일부개정법률 제5조 중 “부칙 제2조”를 “부칙 제3조”로 한다.”)은 보지 않는다
const isAddendaInstruction = (s) => ADDENDA_INSTR.test(protectQuotes(s).text) && INSTR_END.test(s);

/** 인용부호 안은 무엇이든 올 수 있으므로(중첩 “ ” 포함) 먼저 자리표시자로 빼 둔다. */
function protectQuotes(src) {
  // 인용 안의 약칭 따옴표가 뒤집힌 원안(“… 이하 ”외국교육기관“이라 한다)의 장”)은 그 자리에서 인용이 끝난 것으로 읽히지 않게 바로 세워 읽는다(2026. 12. 22.)
  const s = src.replace(/(이하\s*(?:이\s*[조항호장절]에서\s*)?)”([^“”]{1,30})“(?=이?라\s*한다)/g, '$1“$2”');
  const quotes = [];
  let out = '', depth = 0, buf = '', straight = false;
  for (const ch of s) {
    if (ch === '“' || (ch === '"' && !straight && depth === 0)) {
      if (depth === 0) { buf = ''; if (ch === '"') straight = true; } else buf += ch;
      depth++;
    } else if ((ch === '”' && !straight) || (ch === '"' && straight)) {
      depth--;
      if (depth === 0) { out += `⟦${quotes.length}⟧`; quotes.push(buf); straight = false; } else buf += ch;
    } else if (depth > 0) buf += ch;
    else out += ch;
  }
  if (depth > 0) out += '“' + buf; // 닫히지 않은 인용부호는 원문 그대로
  return { text: out, quotes };
}

// 앞 위치에 상대적인 짧은 위치: “제2항”, “제3호의2”, “제2항제3호”, “가목” (목은 한 글자씩 적는다 — [가-하]는 한글 거의 전부)
const SHORT = /^(?:제\d+항(?:제\d+호(?:의\d+)?)?(?:[가나다라마바사아자차카타파하]목)?|제\d+호(?:의\d+)?(?:[가나다라마바사아자차카타파하]목)?|[가나다라마바사아자차카타파하]목)/;

/** 문자열 맨 앞의 위치 하나: 절대(제N조…)·“같은 조…”, 기준이 있으면 짧은 상대 표현까지 */
function locAt(s, base) {
  const a = parseLocAt(s, base);
  if (a) return a;
  const m = base && s.match(SHORT);
  if (!m) return null;
  let cur = base;
  for (const tok of m[0].match(/제\d+항|제\d+호(?:의\d+)?|[가나다라마바사아자차카타파하]목/g)) { cur = parseRel(tok, cur); if (!cur) return null; }
  return { loc: cur, len: m[0].length };
}

/**
 * “제12조부터 제14조까지” → 제12조·제13조·제14조 (같은 단계·같은 상위 안에서만)
 * 가지번호는 같은 본번호 안에서만 잇는다: “제2조의7부터 제2조의15까지” → 제2조의7 … 제2조의15
 * “제3조의2부터 제5조까지” → 제3조의2ㆍ제4조ㆍ제5조 (사이의 다른 가지번호는 알 수 없어 op.ranges로 넘긴다)
 */
const implied = (loc) => Object.defineProperty(loc, 'implied', { value: true, enumerable: false }); // 범위에서 미루어 넣은 가지번호 — 이미 없는 조일 수 있다
function expandRange(a, b) {
  const lv = levelOf(b);
  if (levelOf(a) !== lv) return null;
  const sub = lv === 'jo' ? 'joSub' : lv === 'ho' ? 'hoSub' : null;
  if (sub && a[sub] && b[sub] && a[lv] === b[lv]) {
    if (b[sub] < a[sub] || b[sub] - a[sub] > 50) return null;
    return Array.from({ length: b[sub] - a[sub] + 1 }, (_, i) => ({ ...a, [sub]: a[sub] + i }));
  }
  // “제1호부터 제6호의2까지” — 제1호 … 제6호와 제6호의2 (사이의 다른 가지번호는 알 수 없다)
  if (sub && !a[sub] && b[sub] && b[lv] >= a[lv] && b[lv] - a[lv] <= 50) return [...Array.from({ length: b[lv] - a[lv] + 1 }, (_, i) => ({ ...a, [lv]: a[lv] + i })), ...Array.from({ length: b[sub] - 1 }, (_, i) => implied({ ...b, [sub]: i + 2 }))];
  if (sub && a[sub] && b[lv] > a[lv] && b[lv] - a[lv] <= 50) return [a, ...Array.from({ length: b[lv] - a[lv] }, (_, i) => ({ ...a, [lv]: a[lv] + i + 1, [sub]: 0 })), ...Array.from({ length: Math.max(0, (b[sub] || 0) - 1) }, (_, i) => implied({ ...b, [sub]: i + 2 }))];
  if (sub && (a[sub] || b[sub])) return [a, b];
  if (b[lv] < a[lv] || b[lv] - a[lv] > 50) return null;
  return Array.from({ length: b[lv] - a[lv] + 1 }, (_, i) => ({ ...a, [lv]: a[lv] + i }));
}

/**
 * 위치 목록: “제3조제1항 및 제5조”, “제5조제1항 및 제2항”, “제12조부터 제14조까지 및 제15조”
 * @param relativeFirst 첫 위치도 base에 상대적일 수 있을 때 (신설·이동 대상)
 * @returns { locs, len } | null
 */
function readLocs(s, base, relativeFirst = false) {
  const first = relativeFirst ? locAt(s, base) : parseLocAt(s, base);
  if (!first) return null;
  const locs = [];
  const parts = new Map(), ranges = [];
  let rest = s.slice(first.len);
  let cur = [first.loc];
  const midPart = () => {
    // “제28조의2의 제목, 같은 조 제1항 …”, “제30조제1항 전단 및 후단 중”(2026. 12. 22.)
    const t = rest.match(/^\s*의\s*제목(?=\s*(?:및|ㆍ|,)\s*(?:같은\s*조|제\d))/);
    if (t) { parts.set(cur.at(-1), '제목'); rest = rest.slice(t[0].length); return; }
    const both = rest.match(/^\s*(?:전단 및 후단|본문 및 단서)(?=\s+중\s)/);
    if (both) { rest = rest.slice(both[0].length); return; }
    const m = rest.match(/^\s*((?:제목|각 [호목]) 외의 부분(?:\s+(?:본문|단서|전단|후단))?|본문|단서|전단|후단)(?=\s*(?:및|ㆍ|,))/); // “제1항, 제2항 본문 및 제6항 중”, “제9조 각 호 외의 부분 본문 및 제11조 중” — 우리 render가 만드는 꼴(Antigravity 14)
    if (m) { parts.set(cur.at(-1), m[1]); rest = rest.slice(m[0].length); }
  };
  const range = () => {
    const m = rest.match(/^\s*부터\s+/);
    if (!m) return;
    const e = locAt(rest.slice(m[0].length), cur.at(-1));
    if (!e) return;
    const after = rest.slice(m[0].length + e.len);
    const k = after.match(/^\s*까지/);
    const ex = k && expandRange(cur.at(-1), e.loc);
    if (!ex) return;
    ranges.push([cur.at(-1), e.loc]);
    cur = ex;
    rest = after.slice(k[0].length);
  };
  range();
  midPart();
  locs.push(...cur);
  for (let m; (m = rest.match(/^\s*(?:및|ㆍ|,)\s*/));) {
    const n = locAt(rest.slice(m[0].length), locs.at(-1));
    if (!n) break;
    cur = [n.loc];
    rest = rest.slice(m[0].length + n.len);
    range();
    midPart();
    locs.push(...cur);
  }
  return { locs, parts, ranges, len: s.length - rest.length };
}

function parseClause(clause, ctx, quotes, doc) {
  const q = (i) => quotes[+i];
  const src = clause.replace(/⟦(\d+)⟧/g, (_, i) => `“${q(i)}”`);
  // 읽지 못한 지시도 어느 조인지는 남긴다 — 뒤의 “같은 조 제2항”이 앞 지시의 조에 붙던 것(2026. 12. 22.)
  const bad = (why) => { const at = /^\s*제\d+조/.test(clause) ? readLocs(clause.trim(), { ...ctx, doc })?.locs[0] : null; return { ops: [{ type: 'unknown', text: src, why }], ctx: at ?? ctx }; };

  let rest = clause.trim().replace(FORMER, '');
  const pairsOf = (s) => readPairs(s, q);
  const mismatch = (r) => bad(`바꿀 문구(${r.mismatch[0]}개)와 새 문구(${r.mismatch[1]}개)의 수가 맞지 않음`);
  const replaceOp = (o, r) => (r.together ? { ...o, together: true } : o);
  if (/^⟦/.test(rest) && ctx?.jo) {
    const r = pairsOf(rest);
    if (r.mismatch) return mismatch(r);
    if (r.pairs.length) return { ops: [replaceOp({ type: 'replace', loc: { ...ctx }, part: null, pairs: r.pairs, text: src, implicitLoc: true }, r)], ctx };
  }
  let m;
  // 제명 개정: “제명 “공연법”을 “공연예술법”으로 한다.” — 위치가 없다(이름이 바뀌면 인용한 조례 모두 정비 대상)
  if ((m = rest.match(/^제명\s*(?:중\s*)?(⟦.*)$/))) {
    const r = pairsOf(m[1]);
    if (r.mismatch) return mismatch(r);
    if (!r.pairs.length) return bad('제명 개정 문구를 읽지 못함');
    return { ops: [{ type: 'rename', pairs: r.pairs, text: src }], ctx };
  }
  // 장·절 제목 개정 — 조문 위치가 없어 글자 대조·영향 판단은 하지 않고 지시로만 남긴다
  if ((m = rest.match(CH_TITLE))) {
    // “제2장의 제목을 “통칙”으로 한다.”, “제2장의 제목을 다음과 같이 한다.” — 새 제목만 적은 꼴
    const whole = m[2].match(/^(?:을|를)\s*(?:⟦(\d+)⟧\s*(?:으로|로)|다음과 같이(?:\s*한다)?)$/);
    if (whole) return { ops: [{ type: 'heading', unit: m[1], pairs: [], to: whole[1] ? q(whole[1]).replace(new RegExp(`^${CH}\\s+`), '') : null, text: src }], ctx };
    const r = pairsOf(m[2]);
    if (r.mismatch) return mismatch(r);
    if (!r.pairs.length) return bad('장·절 제목 개정 문구를 읽지 못함');
    return { ops: [{ type: 'heading', unit: m[1], pairs: r.pairs, text: src }], ctx };
  }
  // 장·절 신설·삭제·전부개정 — 괄호 안 조들을 지시 대상으로
  if ((m = rest.match(CH_UNIT))) {
    const spec = m[3].trim();
    const r = readLocs(spec, { ...ctx, doc });
    if (!r || r.len !== spec.length || r.locs.some((l) => levelOf(l) !== 'jo')) return bad(`${m[2]}에 든 조 '${spec}'를 읽지 못함`);
    const type = m[4] === '삭제' ? 'delete' : m[4] === '다음과 같이' ? 'rewrite' : 'insert';
    return { ops: r.locs.map((loc) => ({ type, loc, part: null, ...(type === 'delete' ? {} : { body: [] }), chapter: m[2], text: src })), ctx: { ...r.locs.at(-1) } };
  }
  if ((m = rest.match(CH_BARE))) return { ops: [{ type: 'unknown', text: src, why: '장·절 단위 지시를 읽지 못함', bareChapter: m[1] }], ctx };
  if (new RegExp(`^${CH}`).test(rest)) return bad('장·절 단위 지시를 읽지 못함');
  // 위치가 여럿이거나 범위일 수 있다: “제3조제1항 및 제5조 중 …”, “제12조부터 제14조까지를 …”
  const read = readLocs(rest, { ...ctx, doc });
  if (!read) return bad('위치 표현을 읽지 못함');
  const locs = read.locs;
  rest = rest.slice(read.len);
  let part = null;
  const qm = rest.match(QUALIFIER);
  if (qm) { part = / 및 /.test(qm[1]) ? null : qm[1].replace(/^의 /, ''); rest = rest.slice(qm[0].length); }
  rest = rest.trim();
  const base = locs.at(-1);
  const nextCtx = { ...base };

  if ((m = rest.match(/^중\s+(.*)$/)) || (part === '제목' && /^⟦/.test(rest) && (m = [null, rest]))) {
    const r = pairsOf(m[1]);
    if (r.mismatch) return mismatch(r);
    if (!r.pairs.length) return bad('바꿀 문구 쌍을 읽지 못함');
    return { ops: locs.map((loc) => replaceOp({ type: 'replace', loc, part: read.parts.get(loc) ?? (part && levelOf(loc) !== levelOf(base) ? null : part), pairs: r.pairs, text: src }, r)), ctx: nextCtx };
  }
  if (/^(?:을|를)\s*(?:각각\s*)?삭제$/.test(rest)) {
    return { ops: locs.map((loc) => Object.defineProperty({ type: 'delete', loc, part, text: src }, 'ranges', { value: read.ranges, enumerable: false })), ctx: nextCtx };
  }
  // “제8조 다음에 제8조의2를 다음과 같이 신설한다.” / “제3조제1항제3호 다음에 제3호의2를 …”
  if ((m = rest.match(/^다음에\s+(.+?)\s*(?:을|를)\s*(?:각각\s*)?다음과 같이 신설$/))) {
    const spec = m[1].trim();
    const r = readLocs(spec, base, true);
    if (!r || r.len !== spec.length) return bad(`신설 위치 '${spec}'를 읽지 못함`);
    return { ops: r.locs.map((loc) => ({ type: 'insert', loc, part: null, body: [], text: src })), ctx: nextCtx };
  }
  if ((m = rest.match(/^에\s+(.+?)\s*(?:을|를)\s*(?:각각\s*)?다음과 같이 신설$/))) {
    const spec = m[1].trim();
    if (/^(단서|후단|전단|각 호|각 목)$/.test(spec)) {
      return { ops: [{ type: 'insert', loc: base, part: spec, parentPart: part, body: [], text: src }], ctx: nextCtx };
    }
    // “같은 조에 제3항 및 제4항을 각각 다음과 같이 신설”
    const r = readLocs(spec, base, true);
    if (!r || r.len !== spec.length) return bad(`신설 위치 '${spec}'를 읽지 못함`);
    return { ops: r.locs.map((loc) => ({ type: 'insert', loc, part: null, body: [], text: src })), ctx: nextCtx };
  }
  // “제2조의7부터 제2조의15까지를 각각 다음과 같이 신설한다” — 여러 조를 한꺼번에
  if (/^(?:을|를)\s*(?:각각\s*)?다음과 같이 신설$/.test(rest)) {
    return { ops: locs.map((loc) => ({ type: 'insert', loc, part: locs.length > 1 ? null : part, body: [], text: src })), ctx: nextCtx };
  }
  // “제1115조의 제목 및 제1항을 다음과 같이 한다.” — 제목 몫과 항 몫을 따로(2026. 12. 22.)
  if (locs.length > 1 && !part && locs.every((l) => !read.parts.get(l) || read.parts.get(l) === '제목') && read.parts.size && /^(?:을|를)\s*(?:각각\s*)?다음과 같이$/.test(rest)) {
    return { ops: locs.map((loc) => ({ type: 'rewrite', loc, part: read.parts.get(loc) ?? null, body: [], text: src })), ctx: nextCtx };
  }
  // “제5조의 제목을 “(원칙)”으로 한다.” — 새 제목만 적은 꼴
  if (part === '제목' && (m = rest.match(/^(?:을|를)\s*⟦(\d+)⟧\s*(?:으로|로)$/))) {
    return { ops: [{ type: 'rewrite', loc: base, part, body: [], newTitle: q(m[1]).trim().replace(/^\((.*)\)$/, '$1'), text: src }], ctx: nextCtx };
  }
  // “제5조제1항 각 호를 다음과 같이 한다.” — 호ㆍ목을 통째로 고쳐 씀(2026. 12. 23.)
  if (!part && locs.length === 1 && (m = rest.match(/^(각 [호목])(?:을|를)\s*(?:각각\s*)?다음과 같이$/))) {
    return { ops: [{ type: 'rewrite', loc: base, part: m[1], body: [], text: src }], ctx: nextCtx };
  }
  if (/^(?:을|를)\s*다음과 같이$/.test(rest)) {
    return { ops: [{ type: 'rewrite', loc: base, part, body: [], text: src }], ctx: nextCtx };
  }
  // “제4조제1항 및 제2항을 각각 다음과 같이 한다.” — 여러 곳을 한꺼번에 고쳐 씀(본문은 머리 번호로 나눠 준다)
  if (locs.length > 1 && !part && /^(?:을|를)\s*각각\s*다음과 같이$/.test(rest)) {
    return { ops: locs.map((loc) => ({ type: 'rewrite', loc, part: null, body: [], text: src })), ctx: nextCtx };
  }
  if ((m = rest.match(/^(?:을|를)\s*(?:각각\s*)?(.+?)\s*(?:으로|로)$/))) {
    // “제5조제2항부터 제4항까지를 각각 제3항부터 제5항까지로” — 범위끼리 짝지어 옮긴다
    const spec = m[1].trim();
    const r = readLocs(spec, base, true);
    if (!r || r.len !== spec.length) return bad(`옮길 위치 '${spec}'를 읽지 못함`);
    if (r.locs.length !== locs.length) return bad(`옮기는 위치(${locs.length}곳)와 옮길 자리(${r.locs.length}곳)의 수가 다름`);
    // 뒤에서부터 옮겨야 번호가 겹치지 않는다
    const ops = locs.map((loc, i) => ({ type: 'move', loc, part, to: r.locs[i], text: src })).reverse();
    return { ops, ctx: { ...r.locs.at(-1) } };
  }
  return bad('동작(바꿈·삭제·신설·이동)을 읽지 못함');
}

export function parseInstruction(line, ctx = null) {
  let s = line.trim();
  let doc = null;
  const dm = s.match(DOC_PREFIX);
  if (dm) { doc = dm[1].replace(/\s+/g, ' '); s = s.slice(dm[0].length); }
  const { text, quotes } = protectQuotes(s);
  const body = text.replace(/\s*한다\.?\s*$/, '');
  // "같은 조 제15항을 제14항으로 하며, “A”을 “B”으로" — 위치 없이 인용부호로 시작하는 절은 직전 위치(이동했으면 옮긴 자리)에 적용
  //   “제2조제1항 중 “A”를 “B”로, 같은 조 제2항 중 “C”를 “D”로” — “하고” 없이 다음 위치로 넘어간 꼴도 가른다(2026. 12. 22.)
  const clauses = body.split(/(?:하고|하며),?\s+(?=제\d|같은 |⟦|제명)|(?<=⟧(?:으로|로)),?\s+(?=(?:같은\s|제\d)[^⟦]{0,60}\s중\s+⟦)/);
  const ops = [];
  let c = ctx ? { ...ctx, doc } : null;
  for (const cl of clauses) {
    const r = parseClause(cl, c, quotes, doc);
    ops.push(...r.ops);
    c = r.ctx;
  }
  return { ops, ctx: c };
}

/** 본문 줄의 머리 번호(조·항·호·목)를 읽어 어느 신설 op에 속하는지 가린다. */
function leadOf(line) {
  const s = line.trim();
  let m;
  if ((m = s.match(/^제(\d+)조(?:의(\d+))?\s*\(/))) return { level: 'jo', jo: +m[1], joSub: +(m[2] || 0) };
  if ((m = s.match(/^([①-⑳㉑-㉟㊱-㊿])/))) return { level: 'hang', hang: circledNum(m[1]) };
  if ((m = s.match(/^(\d+)(?:의(\d+))?\.\s/))) return { level: 'ho', ho: +m[1], hoSub: +(m[2] || 0) };
  if ((m = s.match(/^([가나다라마바사아자차카타파하])\.\s/))) return { level: 'mok', mok: '가나다라마바사아자차카타파하'.indexOf(m[1]) + 1 };
  return null;
}

function leadMatches(lead, loc) {
  if (!lead) return false;
  if (lead.level === 'jo') return lead.jo === loc.jo && lead.joSub === (loc.joSub || 0);
  if (lead.level !== levelOf(loc)) return false;
  if (lead.level === 'hang') return lead.hang === loc.hang;
  if (lead.level === 'mok') return lead.mok === loc.mok;
  return lead.ho === loc.ho && lead.hoSub === (loc.hoSub || 0);
}

/**
 * 개정문 줄 목록 → { ops, instructions }
 * instructions[i] = { text, opIndexes, body }  (보고서에서 원문 지시와 해석을 나란히 보여 주려고 보존)
 */
/**
 * 법제처 표준과 조금 다른 지시 꼴을 표준 꼴로(실제 입법예고안, 2026. 12.):
 *   “제7조의2제7항을 다음과 같이 개정한다.” → “… 다음과 같이 한다.”(지방공무원 복무규정 일부개정령안)
 *   “제4장에 제80조의2를 다음과 같이 신설한다.” → “제80조의2를 다음과 같이 신설한다.”(주택법 시행령 일부개정령안 — 장은 놓일 자리 안내일 뿐)
 */
const normInstr = (s) => s
  .replace(/다음과\s*같이\s*개정한다(\.?)$/, '다음과 같이 한다$1')
  .replace(/다음과\s*같이\s*개정하고\s*,/g, '다음과 같이 하고,')
  .replace(/^(\s*제\d+(?:편|장|절|관)(?:의\d+)?(?:제\d+(?:장|절|관)(?:의\d+)?)*)(?:의\s*(?:장|절|관|편)명|\s*제목|의\s+제목)\s*(?=([“"]|중\s)|을\s)/, (_, u, sp) => `${u}의 제목${sp ? ' ' : ''}`)
  .replace(/^(\s*)제\d+(?:장|절)(?:의\d+)?(?:제\d+절(?:의\d+)?)?에\s+(?=제\d+조(?:의\d+)?\s*(?:을|를)\s*(?:각각\s*)?다음과\s*같이\s*신설)/, '$1');

/** 줄바꿈으로 끊긴 지시(“제5조제1항 중 “A”를 “B”로 하고,” / “같은 조 제2항을 삭제한다.”)를 한 줄로 */
function joinBroken(lines) {
  const out = [];
  for (const l of lines) {
    const p = out.at(-1);
    if (p != null && /^\s*제\d+조(?:의\d+)?(?!\s*\()/.test(p) && /(?:[“”"].*(?:하고|하며|삭제하고|삭제하며)|(?:신설|삭제)하[고며])\s*,\s*$/.test(p) && /^\s*(?:같은\s*(?:조|항|호)|제\d+조(?:의\d+)?(?!\s*\())/.test(l)) out[out.length - 1] = `${p.trimEnd()} ${l.trim()}`;
    else out.push(l);
  }
  return out;
}
export function parseAmendment(given) {
  const lines = joinBroken(given);
  const ops = [];
  const instructions = [];
  let ctx = null;
  let cur = null;
  for (const raw of lines) {
    const line = normInstr(raw.replace(/\s+$/, ''));
    if (!line.trim()) continue;
    if (isAnnexInstruction(line)) {
      ops.push({ type: 'annex', text: line.trim() });
      cur = { text: line.trim(), opIndexes: [ops.length - 1], body: [] };
      instructions.push(cur);
      continue;
    }
    // 부칙 개정 지시 — 앞 지시의 본문으로 삼키지 않고 따로 드러낸다
    if (isAddendaInstruction(line.trim())) {
      ops.push({ type: 'unknown', text: line.trim(), why: '부칙 개정 지시 — 부칙은 대조·영향 판단을 하지 않음(직접 확인 필요)' });
      cur = { text: line.trim(), opIndexes: [ops.length - 1], body: [] };
      instructions.push(cur);
      continue;
    }
    if (isInstruction(line)) {
      const r = parseInstruction(line, ctx);
      ctx = r.ctx;
      const start = ops.length;
      ops.push(...r.ops);
      cur = { text: line.trim(), opIndexes: r.ops.map((_, i) => start + i), body: [] };
      instructions.push(cur);
      continue;
    }
    // 지시처럼 생겼는데 읽지 못한 줄 — 어느 지시에도 붙지 못했거나 앞 지시가 본문을 받지 않으면(떠돌이 본문) 경고로 드러낸다
    if ((LOOKS_INSTR.test(line.trim()) || LOOSE_INSTR.test(line.trim())) && !(CH_HEAD.test(line.trim()) && !/[“"]/.test(line)) && !(cur && cur.opIndexes.some((i) => ops[i].type === 'insert' || (ops[i].type === 'rewrite' && ops[i].newTitle == null)))) {
      ops.push({ type: 'unknown', text: line.trim(), why: '지시처럼 보이나 읽지 못한 줄' });
      cur = { text: line.trim(), opIndexes: [ops.length - 1], body: [] };
      instructions.push(cur);
      continue;
    }
    if (!cur) { instructions.push({ text: line.trim(), opIndexes: [], body: [], orphan: true }); continue; }
    cur.body.push(line.trim());
  }
  // “제1호부터 제3호까지를 각각 다음과 같이 한다.” — 범위 사이의 가지번호 호(제2호의2)는 범위 표현에 드러나지 않는다.
  // 본문에 그 번호가 있으면 그 호도 이 지시가 고쳐 쓰는 곳으로 더한다 (지시의 op 차례도 번호 차례로)
  let grown = false;
  for (const ins of instructions) {
    const mine = ins.opIndexes.map((i) => ops[i]);
    const rw = mine.filter((op) => op.type === 'rewrite');
    if (rw.length < 2 || rw.length !== mine.length || !/부터.+까지/.test(rw[0].text ?? '') || rw.some((op) => levelOf(op.loc) !== 'ho' || op.part)) continue;
    for (const line of ins.body) {
      const lead = leadOf(line);
      if (lead?.level !== 'ho' || !lead.hoSub || mine.some((op) => leadMatches(lead, op.loc))) continue;
      const base = mine.findLast((op) => op.loc.ho === lead.ho);
      if (!base || !mine.some((op) => op.loc.ho > lead.ho)) continue;
      mine.splice(mine.indexOf(base) + 1, 0, { ...base, loc: { ...base.loc, hoSub: lead.hoSub }, body: [] });
      grown = true;
    }
    ins.ops = mine;
  }
  if (grown) {
    const all = [];
    for (const ins of instructions) { const list = ins.ops ?? ins.opIndexes.map((i) => ops[i]); ins.opIndexes = list.map((_, x) => all.length + x); all.push(...list); }
    ops.length = 0; ops.push(...all);
  }
  for (const ins of instructions) delete ins.ops;
  // 든 조를 적지 않은 장·절 신설 → 본문의 조 머리마다 신설 op로 편다. “제2장의 제목을 다음과 같이 한다.” → 본문의 머리 줄이 새 제목
  if (ops.some((op) => op.bareChapter || (op.type === 'heading' && op.to === null))) {
    const all = [];
    for (const ins of instructions) {
      const list = ins.opIndexes.map((i) => ops[i]);
      const out = list.flatMap((op) => {
        if (op.type === 'heading' && op.to === null) {
          const h = ins.body.find((l) => CH_HEAD.test(l));
          if (h) return [{ ...op, to: h.replace(CH_HEAD, '').trim() }];
          return [{ type: 'unknown', text: op.text, why: '장·절의 새 제목을 읽지 못함' }];
        }
        if (!op.bareChapter) return [op];
        const { bareChapter, ...rest } = op;
        const jos = ins.body.map((l) => l.match(/^제(\d+)조(?:의(\d+))?\s*\(/)).filter(Boolean);
        if (list.length !== 1 || !jos.length) return [rest];
        return jos.map((j) => ({ type: 'insert', loc: { doc: null, jo: +j[1], joSub: +(j[2] || 0), hang: 0, ho: 0, hoSub: 0, mok: 0 }, part: null, body: [], chapter: bareChapter, text: op.text }));
      });
      ins.opIndexes = out.map((_, x) => all.length + x);
      all.push(...out);
    }
    ops.length = 0; ops.push(...all);
  }
  // 본문을 신설·전문개정 op에 나눠 준다
  for (const ins of instructions) {
    const takers = ins.opIndexes.map((i) => ops[i]).filter((op) => op.type === 'insert' || (op.type === 'rewrite' && op.newTitle == null));
    if (!takers.length) {
      if (ins.body.length) ins.opIndexes.forEach((i) => { ops[i].strayBody = ins.body; });
      continue;
    }
    // 장·절 신설은 본문의 장·절 머리 줄(“제3장의2 소규모공연”)을 조 본문에 넣지 않는다
    const body = takers.some((op) => op.chapter) ? ins.body.filter((l) => !CH_HEAD.test(l)) : ins.body;
    if (takers.length === 1) { takers[0].body = body; continue; }
    // “제7조의2부터 제8조까지를 각각 다음과 같이 한다.” — 사이의 가지조문(제7조의3)은 지시문만으로 알 수 없고 새 글의 조 머리로 안다(2026. 12. 25.)
    if (takers.every((op) => op.type === 'rewrite' && !op.part && levelOf(op.loc) === 'jo') && takers.some((op) => /부터.+까지/.test(op.text ?? ''))) {
      const no = (l) => l.jo * 1000 + (l.joSub || 0), lo = no(takers[0].loc), hi = no(takers.at(-1).loc);
      for (const line of body) {
        const lead = leadOf(line);
        if (lead?.level !== 'jo' || takers.some((op) => leadMatches(lead, op.loc))) continue;
        const loc = { ...takers[0].loc, jo: lead.jo, joSub: lead.joSub };
        if (!(no(loc) > lo && no(loc) < hi) || !leadMatches(lead, loc)) continue;
        const op = { ...takers[0], loc, body: [] };
        ops.push(op); ins.opIndexes.push(ops.length - 1); takers.push(op);
      }
      takers.sort((x, y) => no(x.loc) - no(y.loc));
    }
    let target = takers[0];
    const DEPTH = { jo: 0, hang: 1, ho: 2, mok: 3 };
    for (const [n, line] of body.entries()) {
      const lead = leadOf(line);
      // 지시에 적힌 차례대로 — 지금 받는 곳 뒤에서 먼저 찾는다(“제4조제1항, 제2항 및 제5조제1항”의 두 번째 ①은 제5조제1항 몫)
      const at = takers.indexOf(target);
      // 머리 번호가 없는 “다만, …”ㆍ“이 경우 …” 줄은 단서ㆍ후단을 신설하거나 고쳐 쓰는 지시의 본문이다 —
      //   “제1항에 제1호를 다음과 같이 신설하고, 같은 조 제2항에 단서를 다음과 같이 신설한다.”의 “다만, …”이 제1호 글로 붙지 않게
      const tail = /^다만\s*[,，]/.test(line) ? '단서' : /^이\s*경우/.test(line) ? '후단' : null;
      // “단서를 신설하고, 같은 조에 각 호를 …”의 “1. …” 줄은 각 호 지시 몫(2026. 12. 22.)
      const fits = (op) => (tail ? op.part?.endsWith(tail) : op.part === '각 호' ? lead?.level === 'ho' : op.part === '각 목' ? lead?.level === 'mok' : op.part === '제목' ? lead?.level === 'jo' && leadMatches(lead, op.loc) : !op.part && leadMatches(lead, op.loc));
      // “제1항에 제1호를 다음과 같이 신설하고, 같은 조 제2항을 다음과 같이 한다.”의 “② … 1. … 2. …” — 지금 받는 항에 딸린 호는 그 항의 글이다.
      //   앞 지시로는 돌아가지 않고, 뒤 지시(“제3항에 제1호를 신설”)의 몫은 그 번호가 더 나오지 않을 때만 넘긴다(전에는 “1. …”이 다른 항의 제1호로 붙었다, 2026. 12. 22.)
      const under = lead && target.body.length && !target.part && lead.level !== 'jo' && DEPTH[lead.level] > DEPTH[levelOf(target.loc)];
      let hit = takers.slice(target.body.length ? at + 1 : at).find(fits) ?? (under ? undefined : takers.find(fits));
      if (hit && under) {
        const rest = body.slice(n + 1), nexts = takers.slice(takers.indexOf(hit) + 1);
        const stop = rest.findIndex((l) => nexts.some((op) => !op.part && leadMatches(leadOf(l), op.loc)));
        if ((stop < 0 ? rest : rest.slice(0, stop)).some((l) => leadMatches(leadOf(l), hit.loc))) hit = undefined;
      }
      if (hit) target = hit;
      target.body.push(line);
    }
  }
  return { ops, instructions };
}

export function describeOp(op) {
  const where = locKey(op.loc) + (op.part ? ` ${op.part}` : '');
  switch (op.type) {
    case 'replace': return `${where}: ` + op.pairs.map(([a, b]) => b ? `“${a}” → “${b}”` : `“${a}” 삭제`).join(', ');
    case 'delete': return `${where} 삭제`;
    case 'insert': return `${where} 신설` + (op.parentPart ? ` (${op.parentPart})` : '');
    case 'rewrite': return `${where} 전부 고쳐 씀`;
    case 'move': return `${where} → ${locKey(op.to)} (번호 이동)`;
    case 'rename': return '제명: ' + op.pairs.map(([a, b]) => `“${a}” → “${b}”`).join(', ') + ' (법령 이름이 바뀜 — 인용한 조례 모두 정비 대상)';
    case 'heading': return `${op.unit}의 제목: ` + (op.to != null ? `“${op.to}”(으)로 고침` : op.pairs.map(([a, b]) => (b ? `“${a}” → “${b}”` : `“${a}” 삭제`)).join(', ')) + ' (장·절 제목 — 조문 대조 안 함)';
    case 'annex': return `${op.text.replace(/\s*한다\.?$/, '')} (별표·서식 — 첨부라 글자 대조 안 함)`;
    default: return `해석 실패: ${op.why}`;
  }
}
