/**
 * 대전광역시 본청 입법예고문 끝의 “관계법령” 발췌 — “□ 법령명” 아래에 이 자치법규가 실제로 인용하거나 위임받은 조문만 싣는다.
 *   조문 글은 이미 받아 둔 법제처 현행 본문(getLaw — 저장본·캐시)에서 그대로 옮긴다(“<개정 …>” 표시도 원문에 있으면 그대로).
 *   글을 받지 못했거나 어느 조인지 알 수 없으면 지어내지 않고 확인 표시 줄(note)을 둔다.
 */
import { getLaw } from '../law/api.js';
import { lawAbbrs, citedArticles, citedChainSpans } from '../enact/check.js';

export const RELATED_MAX = 8; // 한 법령에서 옮겨 싣는 조문 수 — 넘는 것은 조 번호만 적어 확인하게 한다
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
const key = (s) => String(s ?? '').replace(/[\s·ㆍ]/g, '');
const labelNum = (l) => { const m = l.match(/제(\d+)조(?:의(\d+))?/); return m ? +m[1] * 1000 + +(m[2] ?? 0) : 0; };

/** 조문 글에서 실을 줄 — 인용한 항이 있으면 그 항(딸린 호·목 포함)만(나머지 항은 “(생 략)”), 없으면 조 전체. 첫 줄은 “제N조(제목) ② …”로 잇는다 */
export function pickLines(text, hangs = []) {
  const lines = String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const headOnly = /^제\d+조(?:의\d+)?\s*(?:\([^)]*\)|\[.*\])?$/.test(lines[0]);
  // 제목에 괄호가 든 조는 법제처가 대괄호로 적는다 — “제6조의12[특허법인(유한)의 설립]”
  // 항이 없는 조(첫 줄에 본문이 이어짐)는 통째로
  if (!headOnly) return [lines[0], ...lines.slice(1).map((l) => `  ${l}`)];
  const body = lines.slice(1);
  let picked = body;
  if (hangs.length && body.some((l) => CIRCLED.includes(l[0]))) {
    const want = new Set(hangs.map((n) => CIRCLED[n - 1]));
    // 인용한 항 가운데 이 조문에 없는 것이 하나라도 있으면(항 번호가 바뀌었거나 잘못 읽은 것) 고르지 않고 조 전체 — 말없이 빠뜨리지 않는다
    if (![...want].every((c) => c && body.some((l) => l[0] === c))) return [`${lines[0]} ${body[0]}`, ...body.slice(1).map((l) => `  ${l}`)];
    // 싣지 않은 항은 “② ~ ⑥ (생 략)”으로 자리를 남긴다 — 법제업무편람(2026) Ⅶ 3. 마. 1) 관계법령 예시(160~161쪽, 정부 법령안 서식 — 자치법규 적용은 우리 판단)
    const sel = [];
    let on = false, skip = [];
    const flush = () => { if (skip.length) sel.push(`${skip[0]}${skip.length > 1 ? ` ~ ${skip.at(-1)}` : ''} (생 략)`); skip = []; };
    for (const l of body) {
      if (CIRCLED.includes(l[0])) { on = want.has(l[0]); if (on) flush(); else skip.push(l[0]); }
      if (on) sel.push(l);
    }
    flush();
    if (sel.some((l) => !/\(생 략\)$/.test(l))) picked = sel;
  }
  if (!picked.length) return [lines[0]];
  return [`${lines[0]} ${picked[0]}`, ...picked.slice(1).map((l) => `  ${l}`)];
}

// 조문 줄 바로 뒤에 조 없이 이어 적은 항 — “제13조제1항 및 제3항”, “제13조제1항부터 제3항까지”, 그 뒤의 조(“…, 제28조”)까지
//   항 뒤에 “본문ㆍ단서ㆍ전단ㆍ후단ㆍ각 호 외의 부분”이나 괄호가 끼어도, “내지”로 이어도 이어 읽는다(2026. 12. 23.)
const PART = '(?:\\s*(?:각\\s*호\\s*외의\\s*부분|각\\s*호))?(?:\\s*(?:본문|단서|전단|후단))?(?:\\s*\\([^()]{0,80}\\))?';
const HO_ = '(?:\\s*제\\s*\\d+\\s*호(?:의\\d+)?)?';
const TAIL = new RegExp(`^${PART}(?:\\s*(?:까지\\s*)?(?:및|ㆍ|·|,|와|과|또는|부터|내지)\\s*(?:제\\d+조(?:의\\d+)?(?:\\s*제\\s*\\d+\\s*항)?${HO_}|(?:같은\\s*조\\s*)?제\\s*\\d+\\s*항${HO_}|제\\d+호(?:의\\d+)?)${PART})*(?:\\s*까지)?`);
const labelOf = (p) => `제${p[1]}조${p[2] ? '의' + p[2] : ''}`;
/**
 * 이 법령을 인용한 조와 항 — { labels: 조 label들, hangs: Map(조 label → 항 번호들) }. 그 법령 뒤에 이어 적은 조문 줄에서만 본다:
 * 다른 법령의 “제13조제2항”이 이 법령 제13조를 제2항만 싣게 하지 않게.
 *   “제13조제1항 및 제3항”·“제1항ㆍ제3항”·“제1항, 제3항” → ①③, “제13조제1항부터 제3항까지” → ①②③ (2차 검토 1)
 *   같은 조를 항 없이도 인용했거나(조 전체), 범위를 읽지 못했으면 hangs에 넣지 않는다 — 조 전체를 싣는다(항을 말없이 빠뜨리지 않게)
 */
export function citedParts(text, lawName, abbrs) {
  const hangs = new Map(), whole = new Set(), labels = new Set();
  const add = (label, n) => hangs.set(label, (hangs.get(label) ?? new Set()).add(n));
  for (const span of citedChainSpans(text, lawName, abbrs)) {
    const tail = span.cut ? '' : String(text).slice(span.end, span.end + 300).match(TAIL)[0];
    const run = (span.chain + tail).replace(/\([^()]*\)/g, (m) => ' '.repeat(m.length)).replace(/내지/g, '부터'); // 괄호 안의 조는 이 줄의 조가 아니다
    const parts = [...run.matchAll(/제(\d+)조(?:의(\d+))?(?:\s*제\s*(\d+)\s*항)?|제\s*(\d+)\s*항|부터/g)];
    let cur = null, last = 0; // 지금 조, 그 조에서 마지막으로 적은 항
    parts.forEach((p, i) => {
      if (p[0] === '부터') return;
      const ranged = parts[i - 1]?.[0] === '부터';
      if (p[1]) {
        const label = labelOf(p), next = parts[i + 1]?.[0] === '부터' ? parts[i + 2] : null;
        labels.add(label);
        // “제13조제1항부터 제13조제3항까지”는 항 범위, “제5조부터 제7조까지”·“제5조제2항부터 제6조제1항까지”는 양 끝 조 전체
        if (ranged && label === cur && last && p[3] && +p[3] > last) for (let k = last; k <= +p[3]; k++) add(label, k);
        else if (ranged) { whole.add(label); if (cur) whole.add(cur); }
        else if (!p[3] || (next?.[1] && labelOf(next) !== label)) whole.add(label);
        else add(label, +p[3]);
        cur = label; last = p[3] ? +p[3] : 0;
        return;
      }
      if (!cur) return;
      const n = +p[4];
      if (ranged && last && n > last && n - last < CIRCLED.length) for (let k = last; k <= n; k++) add(cur, k);
      else if (ranged) whole.add(cur); // 범위의 앞 끝을 모르거나 거꾸로 — 조 전체
      else add(cur, n);
      last = n;
    });
    // “제20조제2항에 따라 …하고 같은 조 제3항에 …” — 떨어져 적은 “같은 조”도 그 조의 항이다(사이에 다른 조·법령이 없을 때)
    if (cur && !span.cut) for (const h of String(text).slice(span.end + run.length - span.chain.length).match(/^[^「」.\n]{0,120}/)[0].split(/제\d+조/)[0].matchAll(/같은\s*조\s*제(\d+)항/g)) add(cur, +h[1]);
    // “제1항부터”로 끝나 뒤 끝을 읽지 못함 — 조 전체
    if (parts.at(-1)?.[0] === '부터' && cur) whole.add(cur);
  }
  for (const l of whole) hangs.delete(l);
  return { labels, hangs: new Map([...hangs].map(([l, s]) => [l, [...s].sort((a, b) => a - b)])) };
}
/** 이 법령을 인용하면서 항까지 적은 조 — Map(조 label → 항 번호들) */
export const citedHangs = (text, lawName, abbrs) => citedParts(text, lawName, abbrs).hangs;

/** 관계법령 발췌를 만들다 실패하면(조회·해석 오류) 빈 채로 두지 않고 법령 이름만 싣고 확인 표시 — 입법예고문에서 관계법령이 말없이 빠지지 않게 */
export const relatedOrNames = (names, texts, o) => Promise.resolve().then(() => relatedLaws(names, texts, o)).catch(() => relatedNamesOnly(names));

/**
 * @param names 관계법령 이름(의안 쪽 “가. 관계법령”과 같은 목록)
 * @param texts 인용을 찾을 글(고친 조문·목적·근거 조문)
 * @param o { abbrText: 약칭(이하 “법”이라 한다)을 찾을 글 — 보통 조례 전체, lookup: 법령 조회 함수(시험용), given: 이미 받은 조문 [{ law, label, title, text }],
 *   changed: 이번에 고치거나 새로 넣은 글(일부개정) — 인용 조문이 없고 이 글에도 법령이 나오지 않으면 “이번 개정과 관계없어 보임”으로 낮춘다(빼지는 않는다) }
 * @returns [{ name, articles: [{ label, lines: [..] }], note: 확인 표시 줄(없으면 null) }]
 */
export async function relatedLaws(names, texts = [], { abbrText = null, lookup = null, given = [], changed = null } = {}) {
  const body = texts.filter(Boolean).join('\n');
  const abbrs = lawAbbrs(abbrText ?? body);
  const find = lookup ?? ((n) => getLaw(n));
  const out = [];
  for (const name of names) {
    const mine = given.filter((g) => key(g.law) === key(name));
    const { labels: tailLabels, hangs: hangsOf } = citedParts(body, name, abbrs);
    const labels = [...new Set([...citedArticles(body, name, abbrs), ...tailLabels, ...mine.map((g) => g.label)])].sort((a, b) => labelNum(a) - labelNum(b));
    if (!labels.length) {
      // 목적·근거 조문에 이름만 나오고 이번에 고친 글은 이 법령을 인용하지 않음 — 놓치지 않게 남기되 낮춰 보인다(2026. 12. 11.)
      if (changed && !mentions(changed.filter(Boolean).join('\n'), name, abbrs)) { out.push({ name, articles: [], unrelated: true, note: '이번에 고친 조문은 이 법령을 인용하지 않습니다 — 이번 개정과 관계없어 보입니다. 관계법령에서 빼도 되는지 확인하세요' }); continue; }
      out.push({ name, articles: [], note: '인용한 조문을 찾지 못했습니다 — 관계 조문을 붙이세요(확인 필요)' }); continue;
    }
    let law = null;
    if (labels.some((l) => !mine.some((g) => g.label === l))) { try { law = await find(name); } catch { law = null; } }
    const articles = [], missing = [];
    for (const label of labels.slice(0, RELATED_MAX)) {
      const a = mine.find((g) => g.label === label) ?? (law && key(law.name) === key(name) ? law.articles?.find((x) => x.label === label) : null);
      if (!a?.text) { missing.push(label); continue; }
      // “제75조의2제2항”처럼 항까지 적었으면 그 항만 — 이 법령을 인용한 자리의 항만 본다(다른 법령의 같은 조 번호에 끌려가지 않게)
      articles.push({ label, lines: pickLines(a.text, hangsOf.get(label) ?? []) });
    }
    const over = labels.slice(RELATED_MAX);
    const notes = [missing.length ? `${missing.join('ㆍ')}의 현행 조문을 받지 못했습니다 — 법제처 본문에서 붙이세요(확인 필요)` : '', over.length ? `그 밖의 인용 조문 ${over.join('ㆍ')}도 필요하면 붙이세요(확인 필요)` : ''].filter(Boolean);
    out.push({ name, articles, note: notes.join(' / ') || null });
  }
  return out;
}

/** 글에 이 법령이 나오는지 — 「이름」(빈칸 무시) 또는 그 법령의 약칭(이하 “법”이라 한다) */
function mentions(text, name, abbrs) {
  if ([...String(text).matchAll(/「([^「」]+)」/g)].some((m) => key(m[1]) === key(name))) return true;
  // 약칭 뒤에는 조사만 올 수 있다 — “법에 따라”는 맞고 “법령”·“법인”은 아니다
  const JOSA = '(?:은|는|이|가|을|를|의|에|에서|와|과|도|로|으로|만|상)?(?![가-힣])';
  return [...abbrs].some(([ab, full]) => key(full) === key(name) && new RegExp(`(?<![가-힣])${ab.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${JOSA}`).test(text));
}

/** 조문을 싣지 않고 법령 이름만 — 일괄개정안처럼 인용 조문을 특정하기 어려울 때 */
export const relatedNamesOnly = (names) => names.map((name) => ({ name, articles: [], note: '관계 조문을 붙이세요(확인 필요)' }));
