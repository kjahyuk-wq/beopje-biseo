/**
 * 적용 결과 → 개정문 + 신·구조문대비표 + 자체 대조.
 *
 * 개정문 (법제 문형)
 *   제8조제4호 중 “80퍼센트”를 “90퍼센트”로 하고, 같은 조에 제5호를 다음과 같이 신설한다.
 *     5. …
 * 대비표
 *   바뀐 줄: 현행은 전문, 개정안은 같은 부분을 -----로 두고 바뀐 말만
 *   바뀌지 않은 형제 조문: “1. ∼ 3. (생  략)” / “(현행과 같음)”으로 묶음
 *   신설: <신  설> / 삭제: <삭  제>
 * 자체 대조
 *   만든 개정문과 대비표를 의안원문 대조기(parseAmendment·parseCompareTables·verifyBill)에 다시 넣어
 *   서로 맞는지 확인한다 — 부처 의안을 검사하던 규칙으로 우리 정비안을 검사한다.
 */
import { locKey } from '../bill/location.js';
import { attachMarks } from '../bill/compare-marks.js';
import { parseAmendment } from '../bill/amend-text.js';
import { parseCompareTables } from '../bill/compare-table.js';
import { verifyBill } from '../bill/verify.js';
import { eulReul, eunNeun, euroRo } from './josa.js';
import { unitOrder, isUnder, bareTitle, findAll, twinAt } from './edits.js';

const joLabel = (a) => `제${a.jo}조${a.joSub ? '의' + a.joSub : ''}`;
const display = (u) => `${u.lead ? u.lead + ' ' : ''}${u.text}`.trim();
/** 그 단위와, 고쳐 쓰기·신설로 함께 바뀐 딸린 호·목(삭제된 것 빼고) — 개정문 본문은 한 단위에 한 줄 */
const withSubs = (art, key) => {
  const u = art.new.find((x) => x.key === key);
  return [u, ...art.new.filter((x) => x !== u && x.status !== 'deleted' && x.status !== 'same' && isUnder(x.loc, u.loc) && (u.level === 'jo' || (x.loc.hang || 0) === (u.loc.hang || 0)))];
};
/** 인용부호 안의 인용부호는 작은따옴표로 — 제2조 중 “‘청년’이란 …”을 */
export const innerQuotes = (s) => String(s).replace(/“/g, '‘').replace(/”/g, '’');
const depth = (level) => ({ jo: 0, hang: 1, ho: 2, mok: 3 }[level] ?? 0);
/** 개정문 본문 줄 — 대비표와 같은 깊이 규칙: 첫 단위는 두 칸, 그 아래 호·목은 한 단계마다 두 칸 더 */
const bodyLines = (units) => units.map((x) => '  '.repeat(1 + Math.max(0, depth(x.level) - depth(units[0].level))) + display(x));
/** 조문 전체 줄의 들여쓰기 — 조 아래 첫 단계(항, 항이 없으면 호)는 두 칸, 한 단계 내려갈 때마다 두 칸 더 */
const articlePad = (units) => {
  const top = units.some((u) => u.level === 'hang') ? 1 : 2;
  return (u) => '  '.repeat(Math.max(1, depth(u.level) - top + 1));
};

/* ── 개정문 ───────────────────────────────────────── */

/** 같은 조 안에서 앞 절 기준 상대 위치: 같은 조 제4호, 같은 항 제3호 */
function relLoc(loc, prev) {
  const full = locKey(loc);
  if (!prev || prev.jo !== loc.jo || (prev.joSub || 0) !== (loc.joSub || 0)) return full;
  const inJo = full.replace(/^제\d+조(?:의\d+)?/, '');
  // 같은 호 안의 목(관보 꼴): “제2조제2호 중 … 하고, 같은 호 나목을 삭제하며, 같은 호에 라목을 …”
  if (loc.ho && prev.ho === loc.ho && (prev.hoSub || 0) === (loc.hoSub || 0) && (prev.hang || 0) === (loc.hang || 0)) {
    const mok = inJo.match(/[가-힣]목$/)?.[0];
    if (mok || !loc.mok) return mok ? `같은 호 ${mok}` : '같은 호';
  }
  if (loc.hang && prev.hang === loc.hang && (loc.ho || loc.mok)) return `같은 항 ${inJo.replace(/^제\d+항/, '')}`.trim();
  return `같은 조${inJo ? ' ' + inJo : ''}`;
}
const insertParent = (g) => ({ ...g.loc, ...(g.level === 'hang' ? { hang: 0 } : g.level === 'ho' ? { ho: 0, hoSub: 0, mok: 0 } : { mok: 0 }) });
/**
 * 같은 단계 위치 셋 이상이 현행 조문의 그 단계 단위를 건너뜀 없이 차례로 잇는가
 * (제1항·제2항·제3항 / 제1호·제2호·제2호의2·제3호 — 가지번호도 사이에 있으면 함께, 빠지면 범위로 쓰지 않음)
 */
const consecutive = (locs, level, art) => {
  if (!locs || locs.length < 3 || !['hang', 'ho', 'mok'].includes(level)) return false;
  const parent = locKey(insertParent({ loc: locs[0], level }));
  const sibs = (art?.old ?? []).filter((u) => u.level === level && locKey(insertParent(u)) === parent).sort((a, b) => unitOrder(a.loc, b.loc)).map((u) => locKey(u.loc));
  const at = sibs.indexOf(locKey(locs[0]));
  return at >= 0 && locs.every((l, i) => sibs[at + i] === locKey(l));
};
/** 신설 위치 셋 이상이 새 조문의 그 단계 단위를 건너뜀 없이 차례로 잇는가(새 번호 기준) */
const consecutiveNew = (locs, level, art) => {
  if (!locs || locs.length < 3 || !['hang', 'ho', 'mok'].includes(level)) return false;
  const parent = locKey(insertParent({ loc: locs[0], level }));
  const sibs = (art?.new ?? []).filter((u) => u.level === level && u.status !== 'deleted' && locKey(insertParent(u)) === parent).sort((a, b) => unitOrder(a.loc, b.loc)).map((u) => locKey(u.loc));
  const at = sibs.indexOf(locKey(locs[0]));
  return at >= 0 && locs.every((l, i) => sibs[at + i] === locKey(l));
};
const lastSpec = (loc) =>locKey(loc).match(/(제\d+(?:항|호(?:의\d+)?)|[가-힣]목)$/)?.[1] ?? locKey(loc);

/** 고친 곳이 호·목이 딸린 조·항·호의 머리 글이면 “ 각 호 외의 부분”·“ 각 목 외의 부분” */
function outerPart(art, g) {
  const kid = { jo: 'ho', hang: 'ho', ho: 'mok' }[g.level];
  const outer = kid && (art.old ?? []).some((u) => u.level === kid && isUnder(u.loc, g.loc) && (g.level !== 'jo' || !u.loc.hang)) ? (kid === 'ho' ? ' 각 호 외의 부분' : ' 각 목 외의 부분') : '';
  // 항이 없는 조의 본문을 고치는데 조 제목에도 같은 글자가 있으면 “제목 외의 부분 중” — 제목까지 바뀌는 것으로 읽히지 않게(길라잡이 363쪽, 전반검토3 페이블 14)
  const notTitle = !outer && g.level === 'jo' && g.type === 'replace' && art.oldTitle && (g.pairs ?? []).some((p) => p[0] && String(art.oldTitle).includes(p[0])) ? ' 제목 외의 부분' : '';
  return outer + notTitle;
}
const oldTextOf = (art, g) => g.unit?.text ?? (art.old ?? []).find((u) => u.key === g.key)?.text;
function headPart(art, g) {
  return outerPart(art, g) + sentencePart(oldTextOf(art, g), (g.pairs ?? []).map((p) => p[0]));
}

/** 괄호 안인가 — “(… 한다. 다만, …)”의 다만은 문장의 단서가 아니다 */
const inParen = (t, i) => { const s = t.slice(0, i); return s.split(/[(（]/).length > s.split(/[)）]/).length; };

/**
 * 문장을 본문과 단서(“다만, …”)ㆍ후단(“이 경우 …”)으로 가른다 — 마침표 뒤에서 시작하는 것만.
 * @returns [{ kind: null(본문ㆍ전단) | '단서' | '후단', text }]
 */
export function sentenceSegs(text) {
  const t = String(text ?? '');
  const segs = [];
  let pos = 0, kind = null;
  for (const m of t.matchAll(/(?<=[.]\s*)(다만\s*[,，]|이\s*경우)/g)) {
    if (inParen(t, m.index)) continue;
    segs.push({ kind, text: t.slice(pos, m.index).trim() });
    pos = m.index; kind = m[1].startsWith('다만') ? '단서' : '후단';
  }
  segs.push({ kind, text: t.slice(pos).trim() });
  return segs;
}
const tailKind = (s) => (/^다만\s*[,，]/.test(s) ? '단서' : /^이\s*경우/.test(s) ? '후단' : null);
// 새 단서ㆍ후단이 이미 있는 단서ㆍ후단 앞에 들어가면 어디 뒤인지 밝힌다 — “제8조제1항 본문에 후단을”, “제8조제2항 전단에 단서를”.
//   밝히지 않으면 글 끝에 붙이라는 말로 읽힌다(2026. 12. 22., 우리 판단). segs[k]는 바로 뒤에 올 단서ㆍ후단
const midOf = (segs, k) => (k === 1 && !segs[0].kind ? { after: segs[1].kind === '단서' ? '본문' : '전단' } : {});
const oneTail = (s) => /[.]$/.test(s) && sentenceSegs(s).length === 1;

/**
 * 글자 바꾸기 지시가 사실은 단서ㆍ후단을 통째로 새로 두거나, 지우거나, 고쳐 쓰는 것인지 알아본다.
 *   “마쳐야 한다.” → “마쳐야 한다. 다만, ….”       { op: 'insert', kind: '단서', body }   제6조에 단서를 다음과 같이 신설한다.
 *   “ 다만, ….” → “”(또는 “한다. 다만, ….” → “한다.”) { op: 'delete', kind: '단서' }        제55조 단서를 삭제한다.
 *   “다만, 옛 글.” → “다만, 새 글.”                    { op: 'rewrite', kind: '단서', body }  제55조 단서를 다음과 같이 한다.
 * 근거: 자치법규 입안 길라잡이(2022) 366쪽 다)(단서ㆍ후단 신설), 370쪽(본문ㆍ단서ㆍ전단ㆍ후단 전부개정), 371쪽(단서ㆍ후단 삭제).
 * 글자 바꾸기로 온 지시를 이 문형으로 옮기는 것은 우리 판단(같은 결과를 길라잡이 문형으로 적음). 확실할 때만 — 아니면 null(원래대로 “A”를 “B”로)
 */
export function tailOp(text, find, replace) {
  const t = String(text ?? ''), a = String(find ?? ''), b = String(replace ?? '');
  if (!a.trim()) return null;
  const i = t.indexOf(a);
  if (i < 0 || t.indexOf(a, i + 1) >= 0) return null;
  const segs = sentenceSegs(t);
  if (b.startsWith(a) && /[.]\s*$/.test(a)) {
    const extra = b.slice(a.length).trim(), k = tailKind(extra), rest = t.slice(i + a.length).trim();
    // 같은 종류가 이미 있으면 신설이 아니다. 새 문장은 글 끝이나 다음 단서ㆍ후단 바로 앞에 들어가야 한다
    if (k && oneTail(extra) && !segs.some((x) => x.kind === k) && (!rest || tailKind(rest))) return { op: 'insert', kind: k, body: extra, ...(rest ? midOf(segs, segs.findIndex((x) => x.kind && x.text.startsWith(rest.slice(0, 12)))) : {}) };
  }
  const gone = !b ? a : a.startsWith(b) && /[.]\s*$/.test(b) ? a.slice(b.length) : null;
  if (gone != null) {
    const x = segs.find((y) => y.kind && y.text === gone.trim());
    if (x) return { op: 'delete', kind: x.kind };
  }
  if (b) {
    const x = segs.find((y) => y.kind && y.text === a.trim());
    if (x && tailKind(b.trim()) === x.kind && oneTail(b.trim())) return { op: 'rewrite', kind: x.kind, body: b.trim() };
  }
  return null;
}
/** 고치기 전ㆍ후 글 전체를 견주어 단서ㆍ후단 하나만 새로 생겼는지, 없어졌는지, 바뀌었는지(조ㆍ항을 다시 써 준 지시용) */
export function tailDiff(oldText, newText) {
  const O = sentenceSegs(oldText), N = sentenceSegs(newText);
  const same = (x, y) => x.length === y.length && x.every((v, k) => v.kind === y[k].kind && v.text === y[k].text);
  if (N.length === O.length + 1) {
    const k = N.findIndex((x, i) => !O[i] || O[i].kind !== x.kind || O[i].text !== x.text);
    if (k > 0 && N[k].kind && !O.some((x) => x.kind === N[k].kind) && same(O, N.filter((_, i) => i !== k))) return { op: 'insert', kind: N[k].kind, body: N[k].text, ...(k < N.length - 1 ? midOf(O, k) : {}) };
  }
  if (O.length === N.length + 1) {
    const k = O.findIndex((x, i) => !N[i] || N[i].kind !== x.kind || N[i].text !== x.text);
    if (k > 0 && O[k].kind && same(N, O.filter((_, i) => i !== k))) return { op: 'delete', kind: O[k].kind };
  }
  if (O.length === N.length) {
    const diff = O.map((x, i) => i).filter((i) => O[i].kind !== N[i].kind || O[i].text !== N[i].text);
    if (diff.length === 1 && O[diff[0]].kind && O[diff[0]].kind === N[diff[0]].kind && /[.]$/.test(N[diff[0]].text)) return { op: 'rewrite', kind: N[diff[0]].kind, body: N[diff[0]].text };
  }
  return null;
}

/** 다른 글자도 함께 바뀐 줄에서 단서ㆍ후단 하나가 새로 생겼거나 없어졌는지 — 대비표의 “<단서 신설>”ㆍ“<단서 삭제>” 표시용(2026. 12. 24.) */
function tailGone(oldText, newText) {
  const O = sentenceSegs(oldText).slice(1).map((x) => x.kind), N = sentenceSegs(newText).slice(1).map((x) => x.kind);
  const less = (a, b) => b.length === a.length + 1 && b.filter((k) => !a.includes(k)).length === 1 && a.every((k) => b.includes(k)) ? b.find((k) => !a.includes(k)) : null;
  if (less(O, N)) return { op: 'insert', kind: less(O, N) };
  if (less(N, O)) return { op: 'delete', kind: less(N, O) };
  return null;
}

/**
 * 고칠 글이 단서(“다만, …”)나 후단(“이 경우 …”)이 있는 문장의 어느 쪽에 있는지 — “제5조 단서 중”, “제5조제1항 본문 중”
 * 자치법규 입안 길라잡이 357쪽(본문ㆍ단서ㆍ전단ㆍ후단까지 위치를 밝힌다). 찾을 글이 모두 한쪽에만 있을 때만, 양쪽에 걸치거나 못 찾으면 빈 글
 */
export function sentencePart(text, finds) {
  const t = String(text ?? '');
  if (!finds.length || finds.some((x) => !x)) return '';
  for (const [re, before, after] of [[/(?<=[.]\s*)다만\s*[,，]/g, ' 본문', ' 단서'], [/(?<=[.]\s*)이\s*경우/g, ' 전단', ' 후단']]) {
    const m = [...t.matchAll(re)].find((x) => !inParen(t, x.index));
    if (!m) continue;
    const at = (x) => { const r = []; let i = -1; while ((i = t.indexOf(x, i + 1)) !== -1) r.push(i >= m.index ? 'a' : t.slice(0, i + x.length).trimEnd().length > m.index ? 'ab' : 'b'); return r; };
    const sides = new Set(finds.flatMap(at));
    // 찾을 글이 본문 끝에서 단서로 걸치면(“한다. 다만,”) 어느 쪽도 아니다 — “본문 중”이라 적으면 그 글을 찾지 못한다
    if (sides.size === 1 && !sides.has('ab')) return sides.has('b') ? before : after;
    return '';
  }
  return '';
}

/**
 * 제명 개정 — 개정문 첫 지시 “제명 “A”를 “B”로 한다.”와 대비표 첫 행(현행 제명 | 개정 제명).
 * 개정안 제목·“A 일부를 다음과 같이 개정한다.”는 현행 제명 그대로 둔다(일부개정은 현행 이름으로 부른다)
 */
export const nameLine = (oldName, newName) => `제명 “${innerQuotes(oldName)}”${eulReul(oldName)} “${innerQuotes(newName)}”${euroRo(newName)} 한다.`;
export const nameRow = (oldName, newName) => [[oldName], [newName]];

export function buildAmendment(ordName, applied) {
  const lines = [`${ordName} 일부를 다음과 같이 개정한다.`];
  const blocks = []; // 조마다 { lines, same } — same: 그 조가 한 곳의 글자 하나만 바꿀 때
  for (const art of applied.map(refineArt)) {
    const clauses = [];
    const bodies = [];
    let prev = null;
    if (art.isNew) {
      const L = joLabel(art);
      clauses.push({ text: `${L}${eulReul(L)} 다음과 같이`, verb: '신설' });
      // 머리 본문이 없으면 첫 항을 조 머리 줄에 붙인다 — “제10조의2(사용자의 준수사항) ① …”
      bodies.push(...fullArticle(L, art.new, art.newTitle));
      blocks.push({ lines: [sentence(clauses), ...bodies], kind: 'new', art, label: L, bodies });
      continue;
    }
    if (art.deleted) { const L = joLabel(art); blocks.push({ lines: [`${L}${eulReul(L)} 삭제한다.`], kind: 'delete', art, label: L, bodies: [] }); continue; }
    if (art.isRewrite) {
      // 조 전체를 고쳐 씀: “제5조를 다음과 같이 한다.” + 새 조문 전체
      const L = joLabel(art);
      const body = fullArticle(L, art.new, art.newTitle);
      blocks.push({ lines: [`${L}${eulReul(L)} 다음과 같이 한다.`, ...body], kind: 'rewrite', art, label: L, bodies: body });
      continue;
    }

    // 같은 자리면 조 제목 지시를 앞으로 (양쪽을 다 보는 비교 — 한쪽만 보면 정렬 결과가 순서에 따라 달라질 수 있다)
    const edits = [...art.edits].sort((a, b) => unitOrder(a.loc, b.loc) || (b.type === 'title') - (a.type === 'title')).flatMap((e) => writtenEdits(e, art));
    // 같은 단위의 replace는 한 절로 묶는다
    const groups = [];
    for (const e of edits) {
      const g = groups.at(-1);
      // 글자만 지우는 지시는 앞(없으면 뒤) 낱말을 붙여 바꾸기로 — 자치법규 입안 길라잡이 360쪽: “A”를 삭제한다(×), “A B”를 “A”로 한다(○)
      const text0 = e.type === 'replace' ? e.unit?.text ?? art.old.find((u) => u.key === e.key)?.text : null;
      // 단서ㆍ후단을 통째로 새로 두거나 지우거나 고쳐 쓰는 바꾸기는 그 문형으로(tailOp) — “제6조에 단서를 다음과 같이 신설한다.”
      const tail = e.type === 'replace' ? e.tail ?? tailOp(text0, e.find, e.replace ?? '') : null;
      const pair = e.type !== 'replace' || tail ? null : (e.replace ? nounUnit(text0, [e.find, e.replace, e.times]) : deletionAsReplace(text0, e.find, e.times));
      if (e.type === 'replace' && g?.type === 'replace' && g.key === e.key) { if (pair) addPair(g, text0, pair, e); if (tail) g.tails.push(tail); }
      else groups.push({ ...e, pairs: e.type === 'replace' ? (pair ? [pair] : []) : null, from: pair ? [[e]] : [], tails: tail ? [tail] : [] });
    }
    // 같은 곳에 이어서 신설하는 항·호·목은 한 절로: “제8조에 제3호 및 제4호를 각각 다음과 같이 신설”
    for (let i = groups.length - 1; i > 0; i--) {
      const a = groups[i - 1], b = groups[i];
      if (a.type === 'insert' && b.type === 'insert' && a.level === b.level && locKey(insertParent(a)) === locKey(insertParent(b))) {
        a.keys = [...(a.keys ?? [a.key]), ...(b.keys ?? [b.key])];
        a.specs = [...(a.specs ?? [lastSpec(a.loc)]), ...(b.specs ?? [lastSpec(b.loc)])];
        a.locs = [...(a.locs ?? [a.loc]), ...(b.locs ?? [b.loc])];
        groups.splice(i, 1);
      }
    }
    // 이어서 삭제하는 같은 단계의 항·호·목도 한 절로: “제5조제1항제2호부터 제4호까지를 각각 삭제한다.”, 둘이면 “제7조제2항 및 제3항을 각각 삭제한다.”
    for (let i = groups.length - 1; i > 0; i--) {
      const a = groups[i - 1], b = groups[i];
      if (a.type === 'delete' && b.type === 'delete' && a.level === b.level && ['hang', 'ho', 'mok'].includes(a.level) && locKey(insertParent(a)) === locKey(insertParent(b))) {
        a.keys = [...(a.keys ?? [a.key]), ...(b.keys ?? [b.key])];
        a.specs = [...(a.specs ?? [lastSpec(a.loc)]), ...(b.specs ?? [lastSpec(b.loc)])];
        a.lastLoc = b.lastLoc ?? b.loc;
        a.locs = [...(a.locs ?? [a.loc]), ...(b.locs ?? [b.loc])];
        groups.splice(i, 1);
      }
    }
    // 이어서 고쳐 쓰는 같은 단계의 항·호·목은 한 절로: “제4조제1항 및 제2항을 각각 다음과 같이 한다.”, “제8조제1호가목부터 다목까지를 …”
    for (let i = groups.length - 1; i > 0; i--) {
      const a = groups[i - 1], b = groups[i];
      if (a.type === 'rewrite' && b.type === 'rewrite' && a.level === b.level && locKey(insertParent(a)) === locKey(insertParent(b))) {
        a.keys = [...(a.keys ?? [a.key]), ...(b.keys ?? [b.key])];
        a.specs = [...(a.specs ?? [lastSpec(a.loc)]), ...(b.specs ?? [lastSpec(b.loc)])];
        a.lastLoc = b.lastLoc ?? b.loc;
        a.locs = [...(a.locs ?? [a.loc]), ...(b.locs ?? [b.loc])];
        groups.splice(i, 1);
      }
    }
    // 한 조 안에서 다른 곳도 고치면서 같은 글자를 같은 글자로 바꾸는 곳이 잇따르면 한 절로 묶는다:
    //   “제3조제2항 중 “X”를 “Y”로 하고, 같은 조 제4항 및 제5항 중 “A”를 각각 “B”로 한다.”(길라잡이 363~364쪽 (4) “제○조제○항 및 제○항 중 … 각각”)
    //   조 전체가 한 가지 바꾸기뿐이면 아래 only가 묶으므로 그때는 두지 않는다. 전에는 “같은 조 제4항 중 A를 B로 하며, 같은 조 제5항 중 A를 B로”처럼
    //   절을 되풀이했다(실제 대전 개정 사례 시험 — 「대전광역시 근현대문화유산 보존 및 활용 조례」 2026. 10. 8. 개정, 2026. 12. 16.)
    const pure = (g) => g.type === 'replace' && !g.tails.length && g.pairs?.length === 1 && g.pairs[0][1];
    const samePair = (a, b) => a.pairs[0][0] === b.pairs[0][0] && a.pairs[0][1] === b.pairs[0][1];
    const allSame = groups.length > 1 && groups.every((g) => pure(g) && samePair(g, groups[0]));
    if (!allSame) {
      for (let i = 0; i < groups.length; i++) {
        if (!pure(groups[i])) continue;
        let j = i + 1;
        while (groups[j] && pure(groups[j]) && samePair(groups[j], groups[i])) j++;
        if (j - i > 1) { groups[i].mergeWith = groups.slice(i + 1, j); groups.splice(i + 1, j - i - 1); }
      }
    }
    let hang1 = false; // “제N조를 제1항으로” 절은 한 번만
    // 항이 없던 조에 항을 신설하면 기존 본문(과 각 호)이 제1항이 된다 — 법제처 입안 기준 꼴:
    // “제3조 제목 외의 부분을 제1항으로 하고, 같은 조에 제2항을 다음과 같이 신설한다.”(「자치법규 입안 길라잡이」 365쪽 가)(1)) — 제목 없는 조는 “제3조를 제1항으로”
    // 그 조의 다른 곳도 고치면 제1항으로 한 다음에 새 자리로 가리킨다(같은 쪽 가)(2)):
    // “제6조 제목 외의 부분을 제1항으로 하고, 같은 조 제1항(종전의 제목 외의 부분) 중 “A”를 “B”로 하며, 같은 조에 제2항을 다음과 같이 신설한다.”
    const becomes1 = !art.old.some((u) => u.level === 'hang' && !u.deleted) && groups.some((g) => g.type === 'insert' && g.level === 'hang');
    const joLoc = { ...groups[0]?.loc, hang: 0, ho: 0, hoSub: 0, mok: 0 };
    const eff = (loc) => (becomes1 && hang1 && !loc.hang ? { ...loc, hang: 1 } : loc);
    for (const g of groups) {
      if (becomes1 && !hang1 && g.type !== 'title') {
        hang1 = true;
        const J = `${relLoc(joLoc, prev)}${art.oldTitle ? ' 제목 외의 부분' : ''}`;
        clauses.push({ text: `${J}${eulReul(J)} 제1항으로`, verb: '한다' });
        prev = joLoc;
      }
      const moved1 = becomes1 && hang1 && !g.loc.hang; // 제1항이 된 본문ㆍ각 호를 고치는 절
      const L = relLoc(eff(g.loc), prev) + (moved1 && g.level === 'jo' && g.type === 'replace' && art.oldTitle ? '(종전의 제목 외의 부분)' : '');
      if (g.type === 'move') {
        // 가운데 항을 새로 두려고 뒤 항을 내림 — “제16조제2항을 제3항으로 하고, 같은 조에 제2항을 다음과 같이 신설한다.”(길라잡이 367쪽 (2) 현행조항의 이동방식, 369쪽: 항ㆍ목은 가지번호를 쓰지 않는다)
        const spec = (locs, first) => (locs.length === 1 ? first : locs.length === 2 ? `${first} 및 ${lastSpec(locs[1])}` : `${first}부터 ${lastSpec(locs.at(-1))}까지`);
        const a = spec(g.fromLocs, L), b = spec(g.toLocs, lastSpec(g.toLocs[0]));
        clauses.push({ text: `${a}${eulReul(a)} ${g.fromLocs.length > 1 ? '각각 ' : ''}${b}${euroRo(b)}`, verb: '한다' });
      } else if (g.type === 'title') {
        const a = `(${innerQuotes(g.oldTitle ?? '')})`, b = `(${innerQuotes(bareTitle(g.replace))})`;
        // 제목이 없던 조는 바꿀 옛 제목이 없다(우리 판단)
        clauses.push({ text: bareTitle(g.oldTitle ?? '') ? `${L}의 제목 “${a}”${eulReul(a)} “${b}”${euroRo(b)}` : `${L}의 제목을 “${b}”${euroRo(b)}`, verb: '한다' });
      } else if (g.type === 'replace' && g.mergeWith && !becomes1) {
        // 위에서 묶은 같은 바꾸기 — 둘째 자리부터는 조 번호를 뗀다(“같은 조 제4항 및 제5항”, “제28조제3항제1호 및 제3항제2호”)
        const L0 = joLabel(art);
        const rest = g.mergeWith.map((h) => { const full = `${locKey(h.loc)}${headPart(art, h)}`; return full.startsWith(L0) && full.length > L0.length ? full.slice(L0.length) : full; });
        const at = [`${L}${headPart(art, g)}`, ...rest];
        const [a, b] = g.pairs[0];
        clauses.push({ text: `${at.slice(0, -1).join(', ')} 및 ${at.at(-1)} 중 “${innerQuotes(a)}”${eulReul(a)} 각각 “${innerQuotes(b)}”${euroRo(b)}`, verb: '한다' });
        prev = eff(g.mergeWith.at(-1).loc);
        continue;
      } else if (g.type === 'replace') {
        // 같은 문구가 여러 곳이면 모두 바뀐다 — “A”를 각각 “B”로
        const each = (n) => (n > 1 ? '각각 ' : '');
        // 바꾸기와 삭제가 섞이면 한 절에 넣지 않고 나눈다: “… 중 “A”를 “B”로 하고, 같은 호 중 “C”를 삭제한다.”
        const chunks = [];
        for (const p of g.pairs) { const del = !p[1]; if (chunks.at(-1)?.del === del) chunks.at(-1).pairs.push(p); else chunks.push({ del, pairs: [p] }); }
        const same = `같은 ${moved1 && g.level === 'jo' ? '항' : { jo: '조', hang: '항', ho: '호', mok: '목' }[g.level] ?? '조'}`;
        const outer = moved1 && g.level === 'jo' ? outerPart(art, { ...g, type: 'x' }) : outerPart(art, g);
        const text0 = oldTextOf(art, g);
        // 본문과 단서(전단과 후단)를 함께 고치면 자리를 나눠 적는다 — “제○조 본문 중 “A”를 “B”로 하고, 같은 조 단서 중 “C”를 “D”로 한다.”(길라잡이 364쪽 (2))
        // 찾을 글마다 어느 쪽인지 모두 가릴 수 있을 때만. 하나라도 양쪽에 걸치면 전처럼 자리 없이
        const each1 = g.pairs.map((p) => sentencePart(text0, [p[0]]));
        const parts = each1.every(Boolean) ? each1 : g.pairs.map(() => sentencePart(text0, g.pairs.map((p) => p[0])));
        const rank = (x) => (x === ' 단서' || x === ' 후단' ? 1 : 0);
        const order = g.pairs.map((p, k) => k).sort((x, y) => rank(parts[x]) - rank(parts[y]) || x - y);
        chunks.length = 0;
        for (const k of order) { const p = g.pairs[k], del = !p[1], part = parts[k]; if (chunks.at(-1)?.del === del && chunks.at(-1).part === part) chunks.at(-1).pairs.push(p); else chunks.push({ del, part, pairs: [p] }); }
        let n0 = 0;
        chunks.forEach((c) => clauses.push({
          // 여러 말을 지우면 한데 모아 적는다 — “… 중 “A” 및 “B”를 각각 삭제한다.”(2026. 12. 25. “A”를 삭제, “B”를 삭제한다로 적던 것)
          text: `${n0++ ? same : L}${outer}${c.part} 중 ` + (c.del && c.pairs.length > 1 ? `${c.pairs.slice(0, -1).map(([a]) => `“${innerQuotes(a)}”`).join(', ')} 및 “${innerQuotes(c.pairs.at(-1)[0])}”${eulReul(c.pairs.at(-1)[0])} 각각 삭제` : c.pairs.map(([a, b, n]) => (b ? `“${innerQuotes(a)}”${eulReul(a)} ${each(n)}“${innerQuotes(b)}”${euroRo(b)}` : `“${innerQuotes(a)}”${eulReul(a)} ${each(n)}삭제`)).join(', ')),
          verb: c.del ? '삭제' : '한다',
        }));
        // 단서ㆍ후단 신설ㆍ삭제ㆍ전부개정(길라잡이 366쪽 다), 371쪽, 370쪽)
        for (const t of g.tails) {
          const at = `${n0++ ? same : L}${outer}`;
          if (t.op === 'insert') { clauses.push({ text: `${at}${t.after ? ` ${t.after}` : ''}에 ${t.kind}${eulReul(t.kind)} 다음과 같이`, verb: '신설' }); bodies.push('  ' + t.body); }
          else if (t.op === 'delete') clauses.push({ text: `${at} ${t.kind}${eulReul(t.kind)}`, verb: '삭제' });
          else { clauses.push({ text: `${at} ${t.kind}${eulReul(t.kind)} 다음과 같이`, verb: '한다' }); bodies.push('  ' + t.body); }
        }
      } else if (g.type === 'delete') {
        if (g.keys) {
          const more = g.specs.slice(1);
          // 번호가 이어지는 셋 이상은 범위로(고쳐 쓰기와 같은 관행), 둘이거나 번호가 비면 “및”
          const spec = consecutive(g.locs, g.level, art) ? `${L}부터 ${more.at(-1)}까지` : `${[L, ...more.slice(0, -1)].join(', ')} 및 ${more.at(-1)}`;
          clauses.push({ text: `${spec}${eulReul(spec)} 각각`, verb: '삭제' });
        } else clauses.push({ text: `${L}${eulReul(L)}`, verb: '삭제' });
      } else if (g.type === 'rewrite') {
        if (g.keys) {
          const more = g.specs.slice(1);
          // 번호가 이어지는 셋 이상은 범위로(법제처 관행): “제4조제1항부터 제3항까지를 각각 다음과 같이 한다.” — 둘이면 “및”
          const spec = consecutive(g.locs, g.level, art) ? `${L}부터 ${more.at(-1)}까지` : `${[L, ...more.slice(0, -1)].join(', ')} 및 ${more.at(-1)}`;
          clauses.push({ text: `${spec}${eulReul(spec)} 각각 다음과 같이`, verb: '한다' });
        } else clauses.push({ text: `${L}${eulReul(L)} 다음과 같이`, verb: '한다' });
        for (const k of g.keys ?? [g.key]) bodies.push(...bodyLines(withSubs(art, k)));
      } else if (g.type === 'insert') {
        const specs = g.specs ?? [lastSpec(g.loc)];
        // 새 번호가 이어지는 셋 이상은 범위로: “같은 조에 제2항부터 제4항까지를 각각 다음과 같이 신설한다.”
        const spec = specs.length > 2 && consecutiveNew(g.locs, g.level, art) ? `${specs[0]}부터 ${specs.at(-1)}까지`
          : specs.length > 1 ? `${specs.slice(0, -1).join(', ')} 및 ${specs.at(-1)}` : specs[0];
        // 호가 없던 곳에 제1호부터 호를 처음 두면 “제36조에 각 호를 다음과 같이 신설한다.”(길라잡이, 전반검토3 페이블 12)
        const firstHos = g.level === 'ho' && specs.length > 1 && specs[0] === '제1호' && !art.old.some((u) => u.level === 'ho' && locKey(insertParent(u)) === locKey(insertParent(g)));
        const parent = g.level === 'hang' ? insertParent(g) : eff(insertParent(g));
        if (firstHos) clauses.push({ text: `${relLoc(parent, prev)}에 각 호를 다음과 같이`, verb: '신설' });
        else clauses.push({ text: `${relLoc(parent, prev)}에 ${spec}${eulReul(spec)} ${specs.length > 1 ? '각각 ' : ''}다음과 같이`, verb: '신설' });
        for (const k of g.keys ?? [g.key]) bodies.push(...bodyLines(withSubs(art, k)));
      }
      prev = eff(g.type === 'rewrite' || g.type === 'delete' ? g.lastLoc ?? g.loc : g.loc);
    }
    // 이 조가 한 가지 글자만 같은 글자로 바꾸면(여러 항·호라도) 묶을 수 있다 — 자리: “제3조제1항”, 같은 조의 다음 자리는 조 번호를 뗀 “제2항”
    const alike = !becomes1 && groups.every((g) => g.type === 'replace' && !g.tails.length && g.pairs.length === 1 && g.pairs[0][0] === groups[0].pairs?.[0]?.[0] && g.pairs[0][1] === groups[0].pairs?.[0]?.[1]) && groups;
    // 끝자리에만 전단ㆍ단서가 붙으면 앞자리에도 걸리는지 모호하다 — 묶지 않는다(2026. 12. 25.)
    const only = alike && !strayPart(alike.map((g) => headPart(art, g))) && alike;
    const L0 = joLabel(art);
    const places = only ? only.map((g, k) => { const full = `${locKey(g.loc)}${headPart(art, g)}`; return k && full.startsWith(L0) && full.length > L0.length ? full.slice(L0.length) : full; }) : [];
    // 이어진 항ㆍ호 셋 이상은 범위로 — “제7조제1항부터 제3항까지 중 “A”를 각각 “B”로 한다.”(길라잡이 361쪽 3) 가), 364쪽 (4))
    const ranged = only && only.length > 2 && only.every((g) => g.level === only[0].level && !headPart(art, g)) && consecutive(only.map((g) => g.loc), only[0].level, art);
    if (ranged) places.splice(0, places.length, `${locKey(only[0].loc)}부터 ${lastSpec(only.at(-1).loc)}까지`);
    blocks.push({ lines: [sentence(clauses), ...bodies], same: only && { find: only[0].pairs[0][0], to: only[0].pairs[0][1], places, ranged } });
  }
  // 같은 글자를 같은 글자로 바꾸기만 하면 한 문장으로(법제 문형):
  //   한 조 안   “제3조제1항 및 제2항 중 “A”를 각각 “B”로 한다.”
  //   잇단 조들  “제3조제1항ㆍ제2항, 제7조 및 제29조제3항 중 “A”를 각각 “B”로 한다.”
  for (let i = 0; i < blocks.length; i++) {
    const s = blocks[i].same;
    let j = i + 1;
    // 이어진 조 여럿을 같은 방식으로 고치면 한 문장으로(길라잡이 361~362쪽 3) 가), 368쪽 (3), 371쪽):
    //   “제58조부터 제60조까지를 각각 삭제한다.” “제58조 및 제60조를 각각 삭제한다.”
    //   “제58조 및 제59조를 각각 다음과 같이 한다.” “제6조의2 및 제6조의3을 각각 다음과 같이 신설한다.”
    // 삭제는 떨어진 조도 묶는다(371쪽 예시 “제2조부터 제4조까지 및 제6조를 각각 삭제한다.”). 전부개정ㆍ신설은 번호가 이어질 때만(떨어진 조는 따로 — 우리 판단)
    const k = blocks[i].kind;
    if (k) {
      while (blocks[j]?.kind === k && (k === 'delete' || nextArticle(blocks[j - 1].art, blocks[j].art))) j++;
      if (j - i > 1) {
        const run = blocks.slice(i, j);
        const names = [];
        for (let a = 0; a < run.length;) {
          let b = a + 1;
          while (b < run.length && nextArticle(run[b - 1].art, run[b].art)) b++;
          if (b - a >= 3) names.push(`${run[a].label}부터 ${run[b - 1].label}까지`); else names.push(...run.slice(a, b).map((x) => x.label));
          a = b;
        }
        const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} 및 ${names.at(-1)}` : names[0];
        lines.push(`${list}${eulReul(list)} 각각 ${k === 'delete' ? '삭제한다.' : k === 'new' ? '다음과 같이 신설한다.' : '다음과 같이 한다.'}`, ...run.flatMap((x) => x.bodies));
        i = j - 1;
        continue;
      }
    }
    while (s && blocks[j]?.same && blocks[j].same.find === s.find && blocks[j].same.to === s.to && !strayPart(blocks.slice(i, j + 1).flatMap((b) => b.same.places))) j++;
    const one = j - i === 1;
    if (one && !(s && (s.places.length > 1 || s.ranged))) { lines.push(...blocks[i].lines); continue; }
    const at = one ? s.places : blocks.slice(i, j).map((b) => b.same.places.join('ㆍ'));
    const spec = `${at.length > 1 ? `${at.slice(0, -1).join(', ')} 및 ${at.at(-1)}` : at[0]} 중 “${innerQuotes(s.find)}”${eulReul(s.find)} 각각`;
    lines.push(sentence([s.to ? { text: `${spec} “${innerQuotes(s.to)}”${euroRo(s.to)}`, verb: '한다' } : { text: `${spec} 삭제`, verb: '삭제' }]));
    i = j - 1;
  }
  return lines;
}

/** 여러 자리 가운데 마지막에만 전단ㆍ후단ㆍ본문ㆍ단서가 붙었는가 — “제6조제2항 및 제7조제3항 전단 중”은 제6조제2항도 전단만인지 알 수 없다 */
const strayPart = (places) => { const part = (p) => /(?:전단|후단|본문|단서)$/.test(p); return part(places.at(-1)) && places.some((p) => !part(p)); };

/** 두 조가 번호로 바로 이어지는가 — 현행 조는 차례(idx, applyEdits가 붙임)가 이웃, 새 조는 가지번호가 다음(제6조의2 → 제6조의3)이거나 맨 끝에서 다음 번호 */
function nextArticle(a, b) {
  if (a.isNew && b.isNew) return (a.jo === b.jo && (b.joSub || 0) === (a.joSub || 1) + 1) || (!a.joSub && !b.joSub && b.jo === a.jo + 1);
  return !a.isNew && !b.isNew && a.idx != null && b.idx != null && b.idx === a.idx + 1;
}

/**
 * 조 전체를 다시 써 준 지시(“제○조를 다음과 같이 한다.”)가 사실은 더 작은 개정인지 알아보고, 그렇다면 작은 개정으로 바꿔 돌려준다.
 *   가) 조ㆍ항ㆍ호의 짜임과 글이 그대로이고 단서ㆍ후단 하나만 생기거나 없어지거나 바뀜 → 단서ㆍ후단 신설ㆍ삭제ㆍ전부개정(길라잡이 366ㆍ370ㆍ371쪽)
 *   나) 항이 없던 조: 새 ①이 현행 본문과 각 호 그대로이고 ②부터 새 항 → “제○조 제목 외의 부분을 제1항으로 하고, 같은 조에 제2항을 … 신설한다.”(365쪽 가)(1))
 *   다) 항이 있던 조: 현행 항이 모두 그대로이고 새 항이 한곳에 끼거나 끝에 붙음 → 끝이면 항 신설(367쪽 라)), 가운데면 뒤 항을 내리고 신설(367쪽 (2), 369쪽)
 * 제목만 함께 바뀐 것은 제목 개정 절을 더한다. 그 밖(글이 바뀐 항이 있음, 항이 줄어듦 등)은 그대로 조 전부개정.
 * 다시 써 준 글을 이렇게 작은 개정으로 알아보는 것은 우리 판단 — 바뀌지 않는 글까지 개정문에 싣지 않으려는 것(길라잡이 361쪽 취지)
 */
const refinedArts = new WeakMap();
export function refineArt(art) {
  if (!art?.isRewrite) return art;
  if (!refinedArts.has(art)) refinedArts.set(art, tryRefine(art) ?? art);
  return refinedArts.get(art);
}
function tryRefine(art) {
  const N = art.new ?? [];
  // “5. 삭제”를 새 글에도 그대로 적었으면 현행 쪽에도 두고 견준다 — 한쪽에만 있으면 항이 달라 보여 옮긴 번호를 알리지 못한다(2026. 12. 23.)
  const lowGone = (u) => u.deleted && u.level !== 'jo' && u.level !== 'hang', keepGone = N.some(lowGone);
  const O = (art.old ?? []).filter((u) => !u.deleted || (keepGone && lowGone(u)));
  if (!O.length || !N.length || O[0].level !== 'jo' || N[0].level !== 'jo') return null;
  const hasHang = (us) => us.some((u) => u.level === 'hang');
  if ((hasHang(O) && O[0].text) || (hasHang(N) && N[0].text)) return null;
  const sq = (x) => String(x ?? '').replace(/\s+/g, ' ').trim();
  const joLoc = O[0].loc, k0 = O[0].key;
  const titleEdit = sq(art.newTitle) !== sq(art.oldTitle) ? [{ type: 'title', target: k0, key: k0, loc: joLoc, level: 'jo', unit: O[0], oldTitle: art.oldTitle, replace: art.newTitle }] : [];
  const done = (units, edits) => ({ ...art, isRewrite: false, refined: true, new: units, edits: [...titleEdit, ...edits] });
  const keep = (u) => ({ ...u, status: 'same' });
  // 가) 짜임이 같음
  if (O.length === N.length && O.every((u, i) => u.key === N[i].key)) {
    const edits = [], units = [];
    for (let i = 0; i < O.length; i++) {
      if (sq(O[i].text) === sq(N[i].text)) { units.push(keep(O[i])); continue; }
      const tail = tailDiff(sq(O[i].text), sq(N[i].text));
      if (!tail) return null;
      units.push({ ...O[i], text: N[i].text, status: 'changed' });
      edits.push({ type: 'replace', target: O[i].key, key: O[i].key, loc: O[i].loc, level: O[i].level, unit: O[i], find: '', replace: '', times: 1, tail });
    }
    return edits.length ? done(units, edits) : null;
  }
  const blocksOf = (us) => (hasHang(us)
    ? us.filter((u) => u.level === 'hang').map((h) => ({ head: h, subs: us.filter((u) => u.level !== 'jo' && u.level !== 'hang' && u.loc.hang === h.loc.hang) }))
    : [{ head: us[0], subs: us.slice(1) }]);
  const sig = (b) => [sq(b.head.text), ...b.subs.map((u) => `${u.lead} ${sq(u.text)}`)].join('\n');
  const OB = blocksOf(O), NB = blocksOf(N);
  if (!hasHang(N) || NB.length <= OB.length) return null;
  const ins = (b) => [b.head, ...b.subs].map((u) => ({ ...u, status: 'inserted' }));
  const insEdit = (b) => ({ type: 'insert', target: b.head.key, key: b.head.key, loc: b.head.loc, level: 'hang', unit: null });
  // 나) 항이 없던 조에 ②부터 새 항
  if (!hasHang(O)) {
    if (sig(NB[0]) === sig(OB[0])) return done([...O.map(keep), ...NB.slice(1).flatMap(ins)], NB.slice(1).map(insEdit));
    // 첫 문장도 낱말 몇 개만 바뀌었으면(“1주일” → “2주일”) 그 자구 바꾸기와 새 항 신설로 —
    //   “제6조 제목 외의 부분을 제1항으로 하고, 같은 조 제1항(종전의 제목 외의 부분) 중 …를 …로 하며, 같은 조에 제2항을 … 신설한다.”(길라잡이 365쪽 가)(2), Codex 깨뜨려 보기 x-12)
    const subSig = (b) => b.subs.map((u) => `${u.lead} ${sq(u.text)}`).join('\n');
    if (subSig(NB[0]) !== subSig(OB[0])) return null;
    const wa = sq(OB[0].head.text).split(' '), wb = sq(NB[0].head.text).split(' ');
    while (wa.length && wb.length && wa[0] === wb[0]) { wa.shift(); wb.shift(); }
    while (wa.length && wb.length && wa.at(-1) === wb.at(-1)) { wa.pop(); wb.pop(); }
    const find = wa.join(' '), rep = wb.join(' ');
    // 바뀐 곳이 한 덩어리이고 현행에 한 번만 나올 때만(아니면 조 전체 고쳐 쓰기 그대로)
    if (!find || !rep || wa.length > 4 || wb.length > 4 || sq(OB[0].head.text).split(find).length !== 2) return null;
    const head = O[0];
    const changed = { ...head, text: NB[0].head.text, status: 'changed' };
    return done([changed, ...O.slice(1).map(keep), ...NB.slice(1).flatMap(ins)],
      [{ type: 'replace', target: head.key, key: head.key, loc: head.loc, level: head.level, unit: head, find, replace: rep, times: 1 }, ...NB.slice(1).map(insEdit)]);
  }
  // 다) 현행 항은 그대로, 새 항이 한곳에
  const at = []; // 현행 항 → 새 자리
  let j = 0;
  // 삭제되었거나 번호가 빈 항이 있는 조 — 차례가 아니라 번호로 견준다. 현행 항이 모두 제 번호 그대로이고 새 항이 맨 끝 번호 뒤에 붙을 때만 항 신설로, 아니면 조 전부개정
  if (OB.some((b, i) => b.head.loc.hang !== i + 1)) {
    const goneKeys = new Set((art.old ?? []).filter((u) => u.deleted).map((u) => u.key));
    const rest = NB.filter((b) => !(b.head.deleted && goneKeys.has(b.head.key)));
    const last = Math.max(...(art.old ?? []).filter((u) => u.level === 'hang').map((u) => u.loc.hang));
    const add = rest.slice(OB.length);
    if (!add.length || !OB.every((b, i) => rest[i]?.head.loc.hang === b.head.loc.hang && sig(rest[i]) === sig(b)) || !add.every((b, i) => b.head.loc.hang === last + 1 + i && !b.head.deleted)) return null;
    return done([...art.old.map(keep), ...add.flatMap(ins)], add.map(insEdit));
  }
  for (const b of OB) { while (j < NB.length && sig(NB[j]) !== sig(b)) j++; if (j >= NB.length) return null; at.push(j++); }
  const extra = NB.map((_, x) => x).filter((x) => !at.includes(x));
  if (extra.at(-1) - extra[0] + 1 !== extra.length) return null;
  const units = [keep(O[0])], moved = [];
  NB.forEach((b, x) => {
    const i = at.indexOf(x);
    if (i < 0) units.push(...ins(b));
    else if (i === x) units.push(...[OB[i].head, ...OB[i].subs].map(keep));
    else { moved.push({ from: OB[i].head, to: b.head }); units.push({ ...b.head, status: 'moved', from: OB[i].head }, ...b.subs.map((u) => ({ ...u, status: 'moved', under: true }))); }
  });
  const mv = moved.length ? [{ type: 'move', target: moved[0].from.key, key: moved[0].from.key, loc: moved[0].from.loc, level: 'hang', unit: moved[0].from, fromLocs: moved.map((m) => m.from.loc), toLocs: moved.map((m) => m.to.loc), lastLoc: moved.at(-1).from.loc }] : [];
  return done(units, [...mv, ...extra.map((x) => insEdit(NB[x]))]);
}

/** 다른 조례를 함께 고치는 부칙 조의 첫머리 */
const AMENDS_OTHER = /일부를\s*다음과\s*같이\s*개정한다/;
// 뒤 번호ㆍ이름과 떨어지면 뜻이 없는 말 — “별표 1과”를 “1과”로 줄이지 않는다
const UNIT_WORD = /^(?:별표|별지|부표|서식|제\d+[장절관조항호](?:의\d+)?(?:제\d+[항호])*)$/;
// 조사처럼 끝나는 이름씨 — “사전협의”의 의, “자전거도로”의 로, “효과”의 과
const WORD_END = /(?:협의|심의|회의|동의|결의|합의|건의|정의|주의|유의|이의|문의|강의|상의|토의|논의|제의|발의|도로|경로|진로|통로|선로|철로|수로|항로|효과|성과|결과|경과|부과|초과|통과|학과|다과)$/;
// 그렇게 끝나도 이름씨에 조사 “의”가 붙은 것 — “위원회의”, “이상의”, “안건의”
const STEM_UI = /(?:위원회|심의회|협의회|의회|연합회|협회|총회|이상|대상|보상|안건|조건|물건|사건|요건|여건|규정|재정|행정|과정|일정|결정|협정|사이|차이|활동|행동|운동|이동|사업주|건축주|광고주|과제|규제|통제|문제|부문|국토|조합|연합|개발|사유|소유|공유|중심|건강)의$/;
const wordEnd = (s) => WORD_END.test(s) && !STEM_UI.test(s);

// 꾸미는 말의 끝 — “우려되는”의 는, “받은”의 은은 조사가 아니다
const VERB_END = /(?:(?:되|하|있|없|않|시키|미치|끼치|가지|생기|누리|이루어지|따르)는|(?:같|많|높|낮|좋|받|적|작|넓|얻|맡|않|갖|있|없)[은을])$/;

/**
 * 바꿀 글을 명사 단위로 — 앞뒤 글이 같은 조사로 끝나면 조사를 뺀다(“위원회를”을 “심의회를”로 → “위원회”를 “심의회”로).
 * 자치법규 입안 길라잡이 358쪽(개정할 자구는 최소한의 명사 단위로, 조사는 넣지 않는다). 조사가 다르면(“법을” → “조례를”) 빼면 글이 틀리므로 그대로.
 * 뺀 글이 단위 안에 같은 횟수로 나올 때만(더 많이 걸리면 다른 곳까지 바뀐다)
 */
export function nounUnit(text, pair) {
  let [a, b, n = 1] = pair;
  const t = String(text ?? '');
  // 앞뒤에 함께 적어 준 같은 낱말은 뺀다 — “50퍼센트 경감”을 “70퍼센트 경감”으로 → “50퍼센트”를 “70퍼센트”로
  //   (길라잡이 358쪽 가): 인용대상 자구는 개정내용과 관련 있는 최소한의 명사 단위). 줄인 글이 단위 안에 같은 횟수로 나오고 괄호ㆍ따옴표 짝이 맞을 때만
  {
    const wa = a.split(' '), wb = b.split(' ');
    // 괄호ㆍ따옴표가 든 낱말은 떼지 않는다 — 약칭 정의 “(이하 "제한장소"라 한다)”는 통째로 바꾼다(괄호 안 조각으로 자르지 않음)
    const plain = (w) => !/[()\[\]「」『』“”‘’"'<>]/.test(w);
    while (wa.length > 1 && wb.length > 1 && wa.at(-1) === wb.at(-1) && plain(wa.at(-1))) { wa.pop(); wb.pop(); }
    while (wa.length > 1 && wb.length > 1 && wa[0] === wb[0] && plain(wa[0]) && !UNIT_WORD.test(wa[0])) { wa.shift(); wb.shift(); }
    const a2 = wa.join(' '), b2 = wb.join(' ');
    const paired = (s) => [['(', ')'], ['“', '”'], ['‘', '’'], ['「', '」'], ['[', ']']].every(([o, c]) => s.split(o).length === s.split(c).length) && (s.split('"').length - 1) % 2 === 0;
    // 줄이지 않는 경우(우리 판단): 한쪽이 다른 쪽에 들어 있음(“2주의 미만의” → “2주 미만의”처럼 글자를 넣고 빼는 바꾸기는 이웃 낱말이 있어야 읽힌다),
    //   숫자만 남음(“100분의 90” → “90”은 한 단위를 쪼갠다)
    const han = (s) => /[가-힣]/.test(s);
    if (a2 !== a && a2.trim() && b2.trim() && !a2.includes(b2) && !b2.includes(a2) && han(a2) && han(b2) && paired(a2) && paired(b2) && t.split(a2).length - 1 === n) { a = a2; b = b2; pair = [a, b, n]; }
  }
  // 받침에 맞는 조사만(‘휴가’의 ‘가’, ‘마을’의 ‘을’을 조사로 잘못 보지 않게): 을ㆍ은ㆍ으로는 받침 뒤, 를ㆍ는ㆍ로는 받침 없는 말 뒤, 에게ㆍ에서는 어디든
  // ‘에’ㆍ‘의’ㆍ‘와’ㆍ‘과’도 — “금융기관에”를 “은행에”로 → “금융기관”을 “은행”으로(Codex 깨뜨려 보기 x-14). 줄인 글이 같은 횟수로 나올 때만(아래)
  // 숫자 뒤 조사도 함께 본다 — 숫자를 빼 두면 “50으로”가 “50으”+“로”로 갈렸다(2026. 12. 22.)
  const m = a.match(/(?<=[가-힣)」”\d%])(으로|을|를|은|는|로|에게|에서|에|의|와|과)$/);
  if (!m || !b.endsWith(m[1])) return pair;
  // 낱말의 끝 글자이지 조사가 아닌 것 — 현행 글에서 바로 뒤에 한글이 이어지거나(“자전거도로를”, “교육과의”), 의ㆍ로로 끝나는 이름씨(“사전협의 결과”)
  if (/[가-힣]/.test(t[t.indexOf(a) + a.length] ?? '') || wordEnd(a) || wordEnd(b) || VERB_END.test(a) || VERB_END.test(b)) return pair;
  const jong = (s) => { const c = s.charCodeAt(s.length - 1) - 0xac00; return c >= 0 && c < 11172 ? c % 28 : -1; };
  const fits = (stem) => { const j = jong(stem); if (j < 0) return false; return { 을: j > 0, 은: j > 0, 으로: j > 0 && j !== 8, 를: j === 0, 는: j === 0, 로: j === 0 || j === 8, 에게: true, 에서: true, 에: true, 의: true, 와: j === 0, 과: j > 0 }[m[1]]; };
  if (!fits(a.slice(0, -m[1].length)) || !fits(b.slice(0, -m[1].length))) return pair;
  const a2 = a.slice(0, -m[1].length), b2 = b.slice(0, -m[1].length);
  if (a2.length < 2 || b2.length < 1 || /\s$/.test(a2) || /\s$/.test(b2)) return pair;
  if (t.split(a2).length - 1 !== n) return pair;
  // 글자를 넣거나 빼기만 하는 바꾸기(“2주의 미만의” → “2주 미만의”)는 뒤 조사까지 있어야 읽힌다 — 한쪽이 다른 쪽의 글자를 차례대로 다 품으면 떼지 않는다(우리 판단)
  const sub = (x, y) => { let k = 0; for (const ch of y) if (ch === x[k]) k++; return k === x.length; };
  if (/^(?:에|의|와|과)$/.test(m[1]) && (sub(a2.replace(/\s/g, ''), b2.replace(/\s/g, '')) || sub(b2.replace(/\s/g, ''), a2.replace(/\s/g, '')))) return pair;
  return [a2, b2, n];
}

/**
 * 글자 지우기를 바꾸기로: 지울 글 앞의 낱말(없으면 뒤 낱말)을 함께 잡아 “A B”를 “A”로.
 * 붙인 글이 단위 안에 지울 글과 같은 횟수로 나와야 한다 — 아니면(곳마다 앞 낱말이 다름) 그대로 삭제 문형(놓침 없이 원래대로)
 * @returns [찾을 글, 바꿀 글, 횟수] — 바꿀 글이 빈 문자열이면 삭제 문형
 */
export function deletionAsReplace(text, find, times = 1) {
  const t = String(text ?? ''), keep = [find, '', times];
  const i = t.indexOf(find);
  if (!find || i < 0) return keep;
  const count = (s) => t.split(s).length - 1;
  const before = t.slice(0, i).match(/[^\s“”"「」()<>]+\s*$/)?.[0];
  // 낱말의 앞부분만 지우면(“지방보조금을”의 “지방”) 그 낱말을 통째로 — 앞 낱말을 붙이면 “시장은 지방”을 “시장은 ”으로가 되어 따옴표 안이 빈칸으로 끝난다
  if ((!before || /\s$/.test(before)) && /^[가-힣A-Za-z0-9]/.test(t.slice(i + find.length)) && !/\s$/.test(find)) {
    const rest = t.slice(i + find.length).match(/^[^\s“”"「」()<>,.]+/)[0];
    return count(find + rest) === times ? nounUnit(t, [find + rest, rest, times]) : keep;
  }
  // 지울 글이 띄어쓰기로 끝나면(“매년 ”) 뒤 낱말을 붙인다 — “매년 계획을”을 “계획을”로(따옴표 안 끝 칸 없이)
  const tailSpace = /\s$/.test(find);
  if (tailSpace) { const after = t.slice(i + find.length).match(/^[^\s“”"「」()<>,.]+/)?.[0]; if (after && count(find + after) === times) return [find + after, after, times]; }
  if (before && count(before + find) === times) return [before + find, (/^(?:[\s,.)）」”’]|$)/.test(t.slice(i + find.length)) ? before.replace(/\s+$/, '') : before), times];
  const after = t.slice(i + find.length).match(/^\s*[^\s“”"「」()<>,.]+/)?.[0];
  if (after && count(find + after) === times) return [find + after, after.replace(/^\s+/, ''), times];
  return keep;
}

/**
 * 한 단위에 띄어쓰기가 다른 꼴이 섞였으면(“법률지원 위원(이하 “법률지원위원”이라 한다)”) 적힌 꼴마다 따로 인용한다 —
 * 한 꼴만 적으면 개정문 글자대로는 다른 꼴이 남는다. 별표 개정과 같은 방식(2026. 12. 25.)
 */
function writtenEdits(e, art) {
  if (e.type !== 'replace' || !e.find || e.tail) return [e];
  const t = e.unit?.text ?? art.old.find((u) => u.key === e.key)?.text ?? '';
  const by = new Map();
  for (const h of findAll(t, e.find)) { const w = t.slice(h.index, h.index + h.len); by.set(w, (by.get(w) ?? 0) + 1); }
  const fresh = (w) => String(e.replace ?? '').includes(w); // 새 글에 든 꼴을 먼저 — 나중에 두면 방금 넣은 글을 또 바꾸는 것으로 읽힌다
  return by.size < 2 || tailOp(t, e.find, e.replace ?? '') ? [e] : [...by].sort(([x], [y]) => fresh(y) - fresh(x)).map(([find, times]) => ({ ...e, find, times }));
}

/**
 * 같은 단위의 바꾸기 쌍을 더한다. 이웃 낱말을 붙이다가 앞 쌍과 찾을 글이 겹치면 한 쌍으로 합친다 —
 * “설치비용은 ”과 “보조사업자가 ”를 따로 지우면 “표지판의 설치비용은”을 “표지판의”로, “설치비용은 보조사업자가”를 “설치비용은”으로가 되어
 * 앞 바꾸기를 반영하면 뒤 글을 찾을 수 없었다(2026. 12. 22.). 한 번씩만 나오는 글일 때만 합친다
 */
function addPair(g, text, pair, edit) {
  const t = String(text ?? '');
  const span = (p) => { const i = t.indexOf(p[0]); return p[0] && i >= 0 && t.indexOf(p[0], i + 1) < 0 ? [i, i + p[0].length] : null; };
  const b = span(pair);
  const k = b ? g.pairs.findIndex((p) => { const a = span(p); return a && a[0] < b[1] && b[0] < a[1]; }) : -1;
  const plain = () => { g.pairs.push(pair); g.from.push([edit]); untangle(g, t); };
  if (k < 0) return plain();
  const a = span(g.pairs[k]), edits = [...g.from[k], edit];
  const from = Math.min(a[0], b[0]), to = Math.max(a[1], b[1]);
  let done = t;
  for (const e of edits) {
    if (done.split(e.find).length !== 2) return plain();
    done = done.replace(e.find, () => e.replace ?? '');
  }
  const head = t.slice(0, from), tail = t.slice(to).trimStart();
  if (!done.startsWith(head) || !done.endsWith(tail) || done.length < head.length + tail.length) return plain();
  const next = done.slice(head.length, done.length - tail.length).replace(/ {2,}/g, ' ').trim();
  g.pairs[k] = [t.slice(from, to), next, 1];
  g.from[k] = edits;
}

/**
 * 지우기에 붙인 이웃 낱말이 같은 단위의 다른 바꾸기와 얽혔으면 차례로 반영한 결과가 어긋난다 —
 * “따른”을 “의한”으로 바꾸면서 “건설공사의”를 지울 때 “따른 건설공사의”를 “따른”으로 하면 앞 바꾸기를 되돌린다.
 * 그런 지우기는 뒤 낱말을 붙이거나 삭제 문형으로 적는다(2026. 12. 25.)
 */
function untangle(g, t) {
  const put = (pairs) => pairs.reduce((s, [a, b]) => (s == null || !s.includes(a) ? null : s.split(a).join(b)), t)?.replace(/\s+/g, '');
  const want = put(g.from.flat().map((e) => [e.find, e.replace ?? '']));
  if (want == null || put(g.pairs) === want) return;
  for (const [k, from] of g.from.entries()) {
    const e = from[0];
    if (from.length > 1 || e.replace) continue;
    const next = t.slice(t.indexOf(e.find) + e.find.length).match(/^\s*[^\s“”"「」()<>,.]+/)?.[0];
    const bare = next?.replace(/[을를은는]$/, (j) => ([eulReul, eunNeun].some((f) => f(next.trim().slice(0, -1)) === j) ? '' : j)); // “현황표지를” → “현황표지”
    const forms = [bare, next].filter((w) => w?.trim()).map((w) => [e.find + w, w.trimStart(), e.times]).concat([[e.find, '', e.times]]);
    for (const p of forms) {
      if (t.split(p[0]).length - 1 !== (e.times ?? 1)) continue;
      if (put(g.pairs.map((x, n) => (n === k ? p : x))) === want) { g.pairs[k] = p; return; }
    }
  }
}

/** 조문 전체 줄: 머리 본문이 없으면 첫 항을 조 머리 줄에 붙인다 — “제7조(위원회) ① …” */
function fullArticle(L, units, title) {
  const [head, ...rest] = units;
  let first = `${L}(${title})`;
  if (head?.text) first += ' ' + head.text;
  else if (rest[0]?.level === 'hang') first += ' ' + display(rest.shift());
  const pad = articlePad(units);
  return [first, ...rest.map((u) => pad(u) + display(u))];
}

// 절을 잇는 말: 둘이면 “…하고, …한다.”, 셋 이상이면 “하고”·“하며”를 번갈아(관보 관행) — “…로 하고, 같은 조를 제1항으로 하며, 같은 조에 … 신설한다.”
function sentence(clauses) {
  return clauses.map((c, i) => {
    const last = i === clauses.length - 1;
    const end = last ? '한다.' : clauses.length >= 3 && i % 2 === 1 ? '하며,' : '하고,';
    if (c.verb === '삭제') return c.text + (c.text.endsWith('삭제') ? '' : ' 삭제') + end;
    if (c.verb === '신설') return `${c.text} 신설${end}`;
    return `${c.text} ${end}`;
  }).join(' ');
}

/* ── 신·구조문대비표 ──────────────────────────────── */

// 생략한 원문 글자 수(띄어쓰기 포함)에 비례 — 국회 의안원문 대비표 관행(약 1.75배, 「공연법」 의안원문 ② 154자 → 279개),
//   상한 없이, 너무 짧아 대시로 안 보이지 않게만 8개 이상
const dashes = (s) => '-'.repeat(Math.max(8, Math.round([...s.trim()].length * 1.75)));
const tailPunct = (s) => (/[.:]$/.test(s.trim()) ? s.trim().slice(-1) : '');
// 줄 전체를 생략 — 끝 마침표(쌍점)는 대시에 묻히지 않게 남김(「② ----.」)
const dashLine = (s) => {
  const p = tailPunct(s), core = p ? s.trim().slice(0, -1) : s;
  return (core.trim() ? dashes(core) : '') + p;
};

/** 바뀐 줄의 개정안: 같은 어절은 대시, 바뀐 어절만 그대로 */
export function dashDiff(oldText, newText) {
  // 글자를 지운 자리에 남는 겹친 공백 때문에 어절 짝이 어긋나지 않게 공백을 하나로
  const sp = (s) => s.replace(/\s+/g, ' ');
  const A = sp(oldText).split(/(\s+)/).filter((t) => t !== ''), B = sp(newText).split(/(\s+)/).filter((t) => t !== '');
  const n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  let out = [];
  let i = 0, j = 0, eq = '';
  const dels = new Set(); // 글자를 지우기만 한 자리 (out에서의 위치)
  // 바뀐 자리 하나(같은 어절 사이) 안에 새 글자가 들어갔으면 바꾸기다 — 바꾼 말이 보이므로 앞뒤 어절을 드러내지 않는다
  //   다만 새 어절이 옛 어절에서 글자 일부만 지운 것이면(「승강기시설 → 「승강기, 안전관리 → 안전) 지우기로 본다
  //   — 남은 앞부분만 보이면 무엇이 빠졌는지·새 이름이 무엇인지 알 수 없으므로 지운 자리 앞뒤 어절을 드러낸다
  let pend = [], insWords = [], delWords = [];
  const shrunk = (o, w) => {
    if (w.length >= o.length) return false;
    // 옛 어절 = 새 어절 앞부분 + 지운 글자 + 새 어절 뒷부분, 지운 글자에 한글·영문이 있을 때(“100명 → 10명” 같은 숫자 고침은 바꾸기)
    //   지운 글자가 어절 끝(「승강기시설 → 「승강기)이나 앞(시설안전 → 안전)일 때만 — 가운데 글자만 지웠으면(외국인주민지원자문위원회
    //   → 외국인주민자문위원회) 새 어절에 앞뒤가 다 보이므로 바꾸기로 보아 뒤 어절은 대시로 둔다
    for (const k of [w.length, 0]) {
      if (o.startsWith(w.slice(0, k)) && o.endsWith(w.slice(k)) && /[가-힣A-Za-z]/.test(o.slice(k, o.length - (w.length - k)))) return true;
    }
    return false;
  };
  const partOnly = () => {
    let d = 0;
    return insWords.every((w) => { while (d < delWords.length && !shrunk(delWords[d], w)) d++; return d++ < delWords.length; });
  };
  const endRegion = () => { if (!insWords.length || partOnly()) pend.forEach((p) => dels.add(p)); pend = []; insWords = []; delWords = []; };
  const flushEq = () => { if (eq.trim()) out.push({ eq: true, s: eq }); else if (eq) out.push({ eq: false, s: eq }); eq = ''; };
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) { if (A[i].trim()) endRegion(); eq += B[j]; i++; j++; continue; }
    flushEq();
    if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { if (B[j].trim()) insWords.push(B[j]); out.push({ eq: false, s: B[j++] }); }
    else { if (A[i].trim()) { pend.push(out.length); delWords.push(A[i]); } i++; }
  }
  endRegion();
  flushEq();
  // 지우기만 한 자리는 대시로 덮으면 무엇이 빠졌는지 안 보인다 — 관행대로 지운 자리 앞뒤 어절을 드러낸다
  if (dels.size) {
    const words = (s) => s.split(/(\s+)/).filter((t) => t !== '');
    const expanded = [];
    out.forEach((p, k) => {
      const afterDel = dels.has(k) && p.eq;                 // 지운 자리 바로 뒤의 같은 부분 → 첫 어절을 드러냄
      const beforeDel = dels.has(k + 1) && p.eq && !(out[k + 1] && !out[k + 1].eq && out[k + 1].s.trim()); // 바로 앞 → 끝 어절
      if (!afterDel && !beforeDel) { expanded.push(p); return; }
      const w = words(p.s);
      const first = afterDel ? w.findIndex((t) => t.trim()) : -1;
      const last = beforeDel ? w.length - 1 - [...w].reverse().findIndex((t) => t.trim()) : -1;
      w.forEach((t, x) => expanded.push({ eq: x !== first && x !== last && t.trim() !== '', s: t }));
    });
    out = expanded;
  }
  // 낫표 짝 — 드러낸 어절에 「 」 한쪽만 있으면(“육성법」에”) 대시가 짝을 삼키지 않게 짝이 있는 어절까지 드러낸다(“「사회적기업 육성법」에”)
  const unpaired = (s) => [...s].filter((c) => c === '「').length - [...s].filter((c) => c === '」').length;
  if (out.some((p) => !p.eq && unpaired(p.s) !== 0)) {
    const w = out.flatMap((p) => (p.eq ? p.s.split(/(\s+)/).filter((t) => t !== '').map((t) => ({ eq: true, s: t, ws: !t.trim() })) : [{ ...p }]));
    w.forEach((p, k) => {
      if (p.eq) return;
      const d = unpaired(p.s);
      // 짝이 있는 어절을 찾았을 때만 그 사이를 드러냄
      const step = d < 0 ? -1 : 1;
      let need = Math.abs(d), x = k;
      // 앞으로 가며 「를, 뒤로 가며 」를 센다 — 짝이 세 어절 안에 있을 때만(긴 법률 이름 전체는 드러내지 않음: “「고용보험 및 ----”, 7ecc9c2)
      let words = 0;
      while (need > 0 && words < 3 && x + step >= 0 && x + step < w.length) { x += step; if (w[x].s.trim()) words++; need -= -step * unpaired(w[x].s); }
      if (d && need <= 0) for (let y = Math.min(k, x); y <= Math.max(k, x); y++) w[y].eq = false;
    });
    // 같음 조각 안의 띄어쓰기는 전처럼 대시에 묻고, 드러낸 어절 사이의 띄어쓰기만 살린다
    w.forEach((p, k) => { if (p.ws) p.eq = !(w[k - 1] && !w[k - 1].eq && w[k + 1] && !w[k + 1].eq); });
    out = w;
  }
  // 공백만 사이에 둔 생략 조각은 원문을 먼저 합쳐 한 덩어리로 — 대시는 합친 원문 글자 수에 비례해 한 번만
  //   (조각마다 대시를 매기면 짧은 어절이 최소 길이로 부풀어 길이가 원문과 어긋남, 띄어쓰기는 살리지 않음)
  const merged = [];
  let ws = '';
  for (const p of out) {
    const last = merged.at(-1);
    if (!p.eq && !p.s.trim()) { ws += p.s; continue; }
    if (p.eq && last?.eq) { last.s += ws + p.s; ws = ''; continue; }
    if (ws) { merged.push({ eq: false, s: ws }); ws = ''; }
    merged.push({ ...p });
  }
  if (ws) merged.push({ eq: false, s: ws });
  // 문장 끝 마침표(쌍점)가 생략 덩어리 끝에 있으면 대시 밖에 남김(「----.」)
  const lastEq = merged.findLastIndex((p) => p.s.trim());
  return merged.map((p, k) => {
    if (!p.eq) return p.s;
    return k === lastEq ? dashLine(p.s) : dashes(p.s);
  }).join('').replace(/\s{2,}/g, ' ');
}

/**
 * 바뀐 줄의 개정안 칸 — 대시로 줄일지, 전문을 싣고 바뀐 어절에 밑줄(attachMarks)만 그을지.
 *   기본은 현업 관행대로 대시(항·호를 “다음과 같이 한다”로 고쳐 써도 대시, amend-review-r39·amend-rewrite-fixes 시험).
 *   대시 덩어리가 3개 이상으로 쪼개질 때만 전문 — 대시 사이 조각만 남아 읽을 수 없음
 *   기준(3개)은 법제처 자료가 아닌 우리 판단(2026. 12. 4., 인재개발원 학칙 9호 사례)
 */
export function changedCell(oldText, newText) {
  const d = dashDiff(oldText, newText);
  return (d.match(/-{3,}/g) ?? []).length >= 3 ? newText : d;
}

/** 단서ㆍ후단을 통째로 고쳐 쓴 줄의 개정안 칸 — 그대로인 본문은 줄표, 새 단서ㆍ후단은 전문(“------. 다만, ….”) */
function tailCell(oldText, newText) {
  const O = sentenceSegs(oldText), N = sentenceSegs(newText);
  if (tailDiff(oldText, newText)?.op !== 'rewrite') return changedCell(oldText, newText);
  return N.map((x, i) => (x.text === O[i].text ? dashLine(x.text) : x.text)).join(' ');
}

const leadRange = (a, b) => (a === b ? a : `${a} ∼ ${b}`);

/**
 * @returns rows — [[현행 줄들], [개정안 줄들]]
 */
export function buildCompareRows(applied) {
  const rows = [];
  for (const art of applied.map(refineArt)) {
    const L = joLabel(art);
    // 신설·삭제 조는 개정문 본문과 같은 꼴 — 첫 항은 조 머리 줄에 붙이고, 항·호·목은 단계마다 들여 쓴다
    if (art.isNew) { rows.push([['<신  설>'], fullArticle(L, art.new, art.newTitle)]); continue; }
    if (art.deleted) { rows.push([fullArticle(L, art.old, art.oldTitle), ['<삭  제>']]); continue; }
    // 조 전체를 고쳐 쓰면 현행·개정안을 모두 그대로 싣는다 (대시로 줄이지 않음)
    if (art.isRewrite) {
      rows.push([fullArticle(L, art.old, art.oldTitle), fullArticle(L, art.new, art.newTitle)]);
      continue;
    }

    const byKey = new Map(art.new.map((u) => [u.key, u]));
    const oldByKey = new Map(art.old.map((u) => [u.key, u]));
    // 조 바로 아래 호(항 없음)는 새 항에 딸린 같은 번호 호(제4조제3항제1호)를 제 것으로 보지 않는다
    const touched = (u) => u.status !== 'same' || art.new.some((x) => x !== u && x.status !== 'same' && isUnder(x.loc, u.loc) && (u.level === 'jo' || u.level === 'hang' || (x.loc.hang || 0) === (u.loc.hang || 0)));
    // 단서ㆍ후단을 통째로 고쳐 쓴 단위(개정문 “… 단서를 다음과 같이 한다.”)는 개정안 칸도 그 꼴로
    const tailRw = new Set(art.edits.filter((e) => e.type === 'replace' && (e.tail ?? tailOp(e.unit?.text, e.find, e.replace ?? ''))?.op === 'rewrite').map((e) => e.key));
    // 단서ㆍ후단만 새로 두거나 지우면 없는 쪽 칸에 “<단서 신설>”ㆍ“<단서 삭제>”를 적는다(실제 입법예고 대비표의 관행)
    const tailMark = (o, n) => { const t = tailDiff(o, n) ?? tailGone(o, n); return { old: t?.op === 'insert' ? ` <${t.kind} 신설>` : '', new: t?.op === 'delete' ? ` <${t.kind} 삭제>` : '' }; };
    const cellOf = (key, o, n) => (tailRw.has(key) ? tailCell(o, n) : changedCell(o, n));
    const head = byKey.get(L) ?? art.new[0];
    const titleChanged = art.newTitle !== art.oldTitle;
    const children = (parentLoc, level) => art.new.filter((u) => u.level === level && isDirectChild(u.loc, parentLoc, level));

    // 조 머리 줄
    const headOf = (t) => (t ? `${L}(${t})` : L), oldHead = headOf(art.oldTitle), newHead = headOf(art.newTitle);
    const headText = oldByKey.get(L)?.text ?? '';
    let pendingHead = null; // 머리 본문이 비어 있으면 첫 항과 한 줄로
    if (headText) {
      const newText = head.status === 'changed' ? cellOf(head.key, headText, head.text) : dashLine(headText);
      // 항이 없던 조에 제2항을 신설하면 기존 본문이 제1항이 된다 — 개정안 쪽 본문 앞에 ①
      const becomesHang1 = !art.old.some((u) => u.level === 'hang') && art.new.some((u) => u.level === 'hang' && u.status === 'inserted');
      const hm = head.status === 'changed' && !becomesHang1 ? tailMark(headText, head.text) : { old: '', new: '' };
      const row = [[`${oldHead} ${headText}${hm.old}`], [`${titleChanged ? newHead : oldHead} ${becomesHang1 ? '① ' : ''}${newText.trimEnd()}${hm.new}`]];
      rows.push(head.status === 'changed' ? attachMarks(row, { oldBody: headText, newBody: head.text }) : row);
    } else pendingHead = [oldHead, titleChanged ? newHead : oldHead];

    const emitLevel = (parentLoc, level, indent) => {
      const kids = children(parentLoc, level);
      let run = [];
      const flush = () => {
        if (!run.length) return;
        const r = leadRange(run[0].lead, run.at(-1).lead);
        pushRow(`${r} (생  략)`, `${r} (현행과 같음)`, indent);
        run = [];
      };
      for (const u of kids) {
        if (!touched(u)) { run.push(u); continue; }
        flush();
        const old = oldByKey.get(u.key);
        // 신설 항·호에 딸린 호·목은 같은 <신  설> 칸에 줄을 나눠 들여 쓴다
        if (u.status === 'inserted') {
          const subs = withSubs(art, u.key).slice(1);
          pushRow('<신  설>', subs.length ? [display(u), ...subs.map((x) => '  '.repeat(depth(x.level) - depth(u.level)) + display(x))] : display(u), indent);
          continue;
        }
        // 번호만 옮긴 항 — “③ (현행 제2항과 같음)”, 딸린 호는 따로 싣지 않는다
        else if (u.status === 'moved') { if (!u.under) pushRow(display(u.from), `${u.lead} (현행 ${lastSpec(u.from.loc)}과 같음)`, indent); continue; }
        // 현행에 같은 번호가 두 번 적힌 항ㆍ호(“4. … 4. …”) — 현행 칸은 두 줄로 나누고, 개정안 칸은 줄표 없이 새 글 그대로(2026. 12. 28.)
        else if ((u.status === 'deleted' || u.status === 'changed') && twinAt(old) >= 0) {
          const two = (x) => { const at = twinAt(x); return at < 0 ? [`${x.lead} ${x.text}`] : [`${x.lead} ${x.text.slice(0, at).trim()}`, x.text.slice(at).trim()]; };
          pushRow(two(old), u.status === 'deleted' ? '<삭  제>' : two(u), indent, u.status === 'deleted' ? u.lead : null);
        }
        else if (u.status === 'deleted') pushRow(display(old), '<삭  제>', indent, u.lead);
        else if (u.status === 'changed') attachMarks(pushRow(`${display(old)}${tailMark(old.text, u.text).old}`, `${u.lead} ${cellOf(u.key, old.text, u.text).trimEnd()}${tailMark(old.text, u.text).new}`, indent), { oldBody: old.text, newBody: u.text });
        else pushRow(display(old), old.text ? `${u.lead} ${dashLine(old.text)}` : u.lead, indent);
        const next = { hang: 'ho', ho: 'mok' }[level];
        if (next) emitLevel(u.loc, next, indent + 1);
      }
      flush();
    };
    // delLead: 삭제한 항·호의 번호 — 머리 본문이 없는 조의 첫 항(호)을 지우면 조 머리 줄에 붙으므로 “제4조(사용의 허가) ① <삭  제>”처럼 번호를 살린다
    //   (번호 없이 “제4조(…) <삭  제>”면 조 전체 삭제로 읽힌다)
    const pushRow = (o, n, indent, delLead = null) => {
      const pad = '  '.repeat(indent);
      const ns = Array.isArray(n) ? n : [n];
      const os = Array.isArray(o) ? o : [o];
      if (pendingHead && delLead) ns[0] = `${delLead} ${ns[0]}`;
      if (pendingHead) { rows.push([[`${pendingHead[0]} ${os[0]}`, ...os.slice(1).map((x) => pad + x)], [`${pendingHead[1]} ${ns[0]}`, ...ns.slice(1).map((x) => pad + x)]]); pendingHead = null; return rows.at(-1); }
      rows.push([os.map((x) => pad + x), ns.map((x) => pad + x)]);
      return rows.at(-1);
    };
    const hasHang = art.new.some((u) => u.level === 'hang');
    // 항이 없던 조에 항을 새로 두면 현행 각 호는 제1항 아래에 그대로 남는다 — 새 항보다 먼저 싣는다
    if (hasHang && art.new.some((u) => u.level === 'ho' && !u.loc.hang)) emitLevel(head.loc, 'ho', 1);
    emitLevel(head.loc, hasHang ? 'hang' : 'ho', 1);
    if (pendingHead) rows.push([[pendingHead[0]], [pendingHead[1]]]);
  }
  return rows;
}

function isDirectChild(loc, parent, level) {
  if (loc.jo !== parent.jo || (loc.joSub || 0) !== (parent.joSub || 0)) return false;
  if (level === 'hang') return true;
  if (level === 'ho') return loc.hang === (parent.hang || 0);
  if (level === 'mok') return loc.hang === (parent.hang || 0) && loc.ho === parent.ho && (loc.hoSub || 0) === (parent.hoSub || 0);
  return false;
}

/* ── 자체 대조 ────────────────────────────────────── */

export function selfCheck(amendLines, compareRows) {
  const amend = parseAmendment(amendLines.slice(1)); // 첫 줄 "○○ 일부를 다음과 같이 개정한다." 제외
  // “제6조 제목 외의 부분을 제1항으로 하고, 같은 조 제1항(종전의 제목 외의 부분) 중 …” — 우리 대비표는 그 변경을 조 머리 줄(“제6조(…) ① …”)과
  // 조 바로 아래 호 줄에 싣는다. 대조기가 같은 자리로 보게 제1항으로 옮긴 조의 글자 바꾸기와 단서ㆍ후단 신설ㆍ삭제ㆍ고쳐 쓰기는 옮기기 전 자리로 돌려 견준다
  for (const mv of amend.ops.filter((o) => o.type === 'move' && o.to?.hang === 1 && !o.loc.hang && !o.loc.ho && (!o.part || o.part === '제목 외의 부분'))) {
    for (const o of amend.ops) if ((o.type === 'replace' || /(?:단서|후단)$/.test(o.part ?? '')) && o.loc?.jo === mv.loc.jo && (o.loc.joSub || 0) === (mv.loc.joSub || 0) && o.loc.hang === 1) o.loc = { ...o.loc, hang: 0 };
  }
  // 우리가 만든 대비표는 늘 조문형 — 제명 행만 있는 개정(제명만 바꿈)도 지침형으로 읽지 않게
  const table = parseCompareTables([{ rows: [[['현      행'], ['개   정   안']], ...compareRows] }], { article: true });
  return { amend, table, check: verifyBill(amend, table) };
}

/* ── 부칙 ─────────────────────────────────────────── */

/**
 * 부칙이 둘 이상의 규정이면 조로 나눈다 — “제1조(시행일) … / 제2조(경과조치) …” (법제처 자치법규 입안 기준)
 * AI가 조 머리 없이 문장만 여럿 준 것(수원시 주차장 조례 감면 개정, 10. 26.)만 고친다. 하나뿐이거나 이미 조 머리가 있으면 그대로
 * 조로 나누기 전에 묶는다: “다만, …” 단서는 앞 문장에 이어 붙이고, ①에 이어지는 ②·③ 항은 한 조로 (23차 E3)
 */
export function numberAddenda(addenda) {
  // “다른 조례의 개정”에 실은 그 조례의 새 조문(“제5조를 다음과 같이 한다.” 다음의 “제5조(수당) …”)은 부칙의 조가 아니다 — 나누는 동안 표를 붙여 둔다
  let inOther = false, due = null;
  const marked = (addenda ?? []).map((x) => String(x).trim()).map((x) => {
    const h = x.match(/^제\s*(\d+)\s*조(?:\s*의\s*(\d+))?\s*\([^)]*\)/), key = h && `제${h[1]}조${h[2] ? `의${h[2]}` : ''}`;
    if (h && inOther && due && (due.range || due.keys.has(key)) && !/^제\s*\d+\s*조[^(]*\((?:시행일|적용례|경과조치|다른\s)/.test(x)) { due.keys.delete(key); return `\u0002${x}`; }
    if (h || AMENDS_OTHER.test(x)) { inOther = AMENDS_OTHER.test(x); due = null; }
    if (inOther && /다음과\s*같이\s*(?:한다|신설한다)/.test(x)) due = { range: /조(?:의\s*\d+)?\s*부터/.test(x), keys: new Set([...x.replace(/\s+/g, '').matchAll(/제\d+조(?:의\d+)?/g)].map((m) => m[0])) };
    return x;
  });
  return numberAddendaOf(marked).map((x) => x.replace(/\u0002/g, ''));
}
function numberAddendaOf(addenda) {
  // “부칙”·“부 칙 <제 호, …>” 머리만 있는 줄은 버린다 — 머리는 서식이 한 번 찍는다(길라잡이 343쪽 3. 가., 정답지 t-15)
  let list = (addenda ?? []).map((s) => String(s).trim()).filter(Boolean).filter((s) => !/^부\s*칙(?:\s*[<(\[【〈][^>)\]】〉]*[>)\]】〉])?$/.test(s));
  // 옛 항 방식 부칙(“① 이 조례는 … ② 이 조례 시행 전에 …”) — 지금은 조로 나눈다(길라잡이 285쪽 1. 나. 1) ②, 주 220).
  //   첫 줄이 ①이고 모든 줄이 ①②…(또는 “다만,” 단서)로 이어질 때만 원문자를 떼어 문장으로 보고 아래에서 조로 나눈다
  const numbered = list.filter((s) => !/^다만\s*[,，]/.test(s));
  if (numbered.length >= 2 && /^①/.test(list[0]) && numbered.every((s, k) => s.startsWith('①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳'[k]))) {
    list = list.map((s) => s.replace(/^[①-⑳]\s*/, ''));
  }
  // 조 머리는 제목 괄호까지 — “제5조의 개정규정은 …”으로 시작하는 적용례 문장은 조 머리가 아니다
  // 조가 하나뿐인 부칙(“제1조(시행일) …”만)은 조 머리를 뗀다 — 부칙은 둘 이상의 규정일 때만 조로 나눈다(전반검토3 페이블 15)
  const heads = list.filter((s) => /^제\s*\d+\s*조(?:의\s*\d+)?\s*\([^)]*\)/.test(s));
  if (list.length === 1 && heads.length === 1) return [list[0].replace(/^제\s*\d+\s*조(?:의\s*\d+)?\s*\([^)]*\)\s*/, '')];
  // 조 머리가 있는 줄과 없는 줄이 섞였거나(“제1조(시행일) …” + “(경과조치) …”), 제목이 겹친 것(“제2조(경과조치) (경과조치) …”, “[경과조치]”)은
  // 머리를 떼어 제목만 괄호로 남긴 뒤 처음부터 차례로 번호를 다시 매긴다. 이미 조로 나눈 글이라 줄은 쪼개지 않는다 (전반검토3 Antigravity 12, 2026. 12. 15.)
  // \u0003 — 원래 조 머리(“제3조(긴 제목)”)에서 뗀 제목이라는 표시. 그런 제목은 20자를 넘어도 제목이고 앞 조에 딸리지 않는다(2026. 12. 23.)
  const own = (x) => x.match(/^\u0003\(([^)]*)\)\s*/) ?? x.match(/^[(（[［]\s*([^()（）[\]［］]{1,20}?)\s*[)）\]］]\s*/);
  const unhead = (x) => {
    const m = x.match(/^제\s*\d+\s*조(?:의\s*\d+)?\s*\(([^)]*)\)\s*/);
    let t = m ? m[1].replace(/\s+/g, ' ').trim() : '', body = m ? x.slice(m[0].length) : x; // 제목 띄어쓰기는 그대로(“사용료 감면에 관한 경과조치”)
    for (let o = own(body); o; o = own(body)) { const ot = o[1].replace(/\s+/g, ' ').trim(); if (t && ot.replace(/\s/g, '') !== t.replace(/\s/g, '')) break; t = t || ot; body = body.slice(o[0].length); }
    return t ? `${m && m[1].trim() ? '\u0003' : ''}(${t}) ${body}` : body;
  };
  const headed = heads.length > 0;
  const work = headed ? list.map(unhead) : list;
  // 개정 지시나 새 글 줄이 아니라 이 조례 스스로의 경과조치ㆍ적용례 문장 — 앞의 “다른 조례의 개정”에 딸리지 않는다
  const ownRule = (s) => !/^(?:제\s*\d|[①-⑳“"(]|\d+(?:의\d+)?\.|[가-하]\.|별표|별지|같은)/.test(s) && /(?:종전의|이\s*(?:조례|규칙|훈령|예규|규정)에?\s*(?:시행|따라|따른)|것으로\s*본다|적용한다\.?$|효력을\s*가진다)/.test(s);
  const group = (items) => {
    const groups = []; // 조 하나 = 줄(항) 여럿
    for (const s of items) {
      const g = groups.at(-1);
      if (g && s.startsWith('\u0002')) g.push(s);
      else if (g && /^다만\s*[,，]/.test(s)) g[g.length - 1] += ` ${s}`;
      // “다음 각 호의 개정규정은 …” 아래의 호ㆍ목은 그 조에 딸린다
      else if (g && /^(?:\d+(?:의\d+)?|[가-하])\.\s/.test(s) && /다음\s*각\s*[호목]/.test(g.join(' '))) g.push(s);
      else if (g && /^[②-⑳]/.test(s) && /^[①-⑳]/.test(g[0].replace(/^\u0003?[(（[［][^)）\]］]*[)）\]］]\s*/, ''))) g.push(s);
      // “○○ 조례 일부를 다음과 같이 개정한다.” 아래의 개정 지시ㆍ새 글 줄은 그 조에 딸린 글 — 따로 번호를 매기면 “제3조 제3조 중 …”이 된다(2026. 12. 22.)
      else if (g && g.some((x) => AMENDS_OTHER.test(x)) && !own(s) && !/^이\s*(?:조례|규칙|훈령|예규|규정|학칙|지침|요령)/.test(s) && !AMENDS_OTHER.test(s) && !ownRule(s)) g.push(s);
      else groups.push([s]);
    }
    return groups;
  };
  // 한 문자열에 시행일·경과조치 두 문장이 함께 오면 “다.” 뒤에서 문장으로 쪼갠 다음 묶는다(24차 L17)
  //   “1.”·“가.” 같은 호·목, 후단(“이 경우”) 앞에서는 쪼개지 않는다. 단서(“다만,”)는 위 묶기에서 앞 문장에 다시 붙는다
  //   새 규정을 여는 말로 시작하지 않는 문장은 앞 문장에 딸린 글이다 — “… 종전의 규정에 따른다. 사용료를 이미 낸 경우에도 또한 같다.”(2026. 12. 25.)
  const opens = /^(?:이\s*(?:조례|규칙|훈령|예규|규정|학칙|지침|요령)|제\s*\d|별표|별지|부칙|종전|다른\s|다만|[「“①-⑳(（[［]|\d)/;
  const sentences = (s) => s.split(/(?<=다\.)\s+(?![0-9]+\.|[가-하]\.|이\s*경우|이때)(?=\S)/).reduce((a, x) => {
    if (a.length && !opens.test(x) && !/시행한다\.$/.test(a.at(-1)) && !a.some((y) => AMENDS_OTHER.test(y))) a[a.length - 1] += ` ${x}`; else a.push(x);
    return a;
  }, []);
  const split = headed ? work : list.flatMap(sentences);
  let groups = group(split);
  if (groups.length < 2) groups = group(work); // 쪼개도 조가 하나면 원래 글 그대로
  if (groups.length < 2) return groups.flat().map((x) => x.replace(/^\u0003/, '')).map((x, k) => (k === 0 ? x.replace(/^[(（]\s*(?:시행일|경과조치|적용례|다른\s*\S+의\s*개정)\s*[)）]\s*/, '') : x)); // 부칙이 하나면 제목 없이
  // 제목은 조 전체 글로 — 단서를 붙인 시행일 조(“… 시행한다. 다만, …”)도 시행일
  const title = (t, i) => (i === 0 && /시행한다(?:\.|$)/.test(t) ? '시행일'
    : AMENDS_OTHER.test(t) ? '다른 조례의 개정' // 딸린 개정 지시ㆍ새 글에 “적용한다”ㆍ“종전의”가 있어도
    : /(?:조례|규칙|규정|훈령|예규)[」”]?(?:은|는|을|를)\s*(?:각각\s*)?폐지한다/.test(t) ? '다른 조례의 폐지'
    : /적용한다(?:\.|$)/.test(t) ? '적용례'
    : /종전의|종전 규정|에\s*따른\s*것으로\s*본다|으로\s*본다(?:\.|$)/.test(t) ? '경과조치'
    : /까지\s*(?:그\s*)?효력을\s*가진다/.test(t) ? '유효기간'
    : /개정규정에도\s*불구하고/.test(t) ? '적용 특례' : ''); // 우리 판단 — 제목 없는 조(“제2조 제5조제2항의 개정규정에도…”)가 되지 않게(2026. 12. 24.)
  return groups.flatMap((g, i) => {
    // AI가 문장 앞에 제목만 괄호로 붙였으면(“(경과조치) 이 학칙 시행 당시 …”) 그 제목을 쓰고 괄호는 뗀다 — 제목이 두 번 붙지 않게(2026. 12. 15.)
    const o = own(g[0]);
    const body = o ? g[0].slice(o[0].length) : g[0];
    const t = o ? o[1].replace(/\s+/g, ' ').trim() : title([body, ...g.slice(1)].join(' '), i);
    return [`제${i + 1}조${t ? `(${t})` : ''} ${body}`, ...g.slice(1)];
  });
}

/**
 * 규칙의 부칙은 “이 규칙은 …” — AI 답이나 기본값이 “이 조례는 …”으로 와도 규칙이면 고쳐 쓴다(조사도 받침에 맞게).
 * 조례면 그대로.
 */
/** 본문이 스스로를 부르는 말(“이 규정은”, “이 학칙에서”) — 가장 많이 쓴 것. 없으면 null */
export function selfWordOf(text) {
  const n = new Map();
  for (const m of String(text ?? '').matchAll(/(?<![가-힣])이\s*(조례|규칙|훈령|예규|규정|학칙|지침|요령)(?=은|는|이|가|을|를|에|의|로|으로|와|과|\s|[.,])/g)) n.set(m[1], (n.get(m[1]) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * 부칙의 “이 ○○”를 본문이 스스로를 부르는 말에 맞춘다 — 본문이 “이 규정”인 훈령에 부칙만 “이 훈령”이 섞이지 않게(전반검토3 페이블 26, 우리 판단)
 */
function addendaSelf(addenda, self) {
  const jong = (w) => (w.charCodeAt(w.length - 1) - 0xac00) % 28 > 0;
  const J = (j) => (!j ? '' : jong(self) ? ({ 는: '은', 가: '이', 를: '을', 로: '으로', 와: '과' }[j] ?? j) : ({ 은: '는', 이: '가', 을: '를', 으로: '로', 과: '와' }[j] ?? j));
  return addenda.map((s) => String(s).replace(/(?<![가-힣A-Za-z0-9])이(\s*)(?:조례|규칙|훈령|예규|규정|학칙|지침|요령)(?!안)(으로|는|은|가|이|를|을|로|와|과)?/g, (_, sp, j) => `이${sp}${self}${J(j)}`));
}

export function addendaForKind(addenda, kind, self = null) {
  // 본문이 “이 학칙”ㆍ“이 규정”인 훈령ㆍ예규도 행정규칙이라 공포가 아니라 발령이다(정답지 h-02)
  if (self && self !== kind) return addendaSelf(addenda, self).map((x) => (kind === '훈령' || kind === '예규' ? String(x).replace(/공포한\s*날/g, '발령한 날').replace(/공포\s*후(?=\s*\d)/g, '발령 후').replace(/공포일/g, '발령일') : x));
  // 훈령·예규: “이 조례는 공포한 날부터” → “이 훈령은 발령한 날부터”(행정규칙은 공포가 아니라 발령)
  if (kind === '훈령' || kind === '예규') {
    const J = kind === '훈령' ? { 는: '은', 가: '이', 를: '을', 로: '으로', 와: '과' } : { 는: '는', 가: '가', 를: '를', 로: '로', 와: '와' };
    return addenda.map((s) => String(s).replace(/(?<![가-힣A-Za-z0-9])이(\s*)(?:조례|규칙)(?!안)(으로|는|은|가|이|를|을|로|와|과)?/g, (_, sp, j) => `이${sp}${kind}${j ? J[{ 은: '는', 이: '가', 을: '를', 으로: '로', 과: '와' }[j] ?? j] : ''}`).replace(/공포한\s*날/g, '발령한 날').replace(/공포\s*후(?=\s*\d)/g, '발령 후').replace(/공포일/g, '발령일'));
  }
  if (kind !== '규칙') return addenda;
  const JOSA = { 는: '은', 가: '이', 를: '을', 로: '으로', 와: '과' };
  // “이 조례” 지시어만 바꾼다 — 앞이 줄 처음·공백·문장부호일 때(“시장이 조례에 따라”의 조사 “이”는 그대로)
  return addenda.map((s) => String(s).replace(/(?<![가-힣A-Za-z0-9])이(\s*)조례(?!안)(는|가|를|로|와)?/g, (_, sp, j) => `이${sp}규칙${j ? JOSA[j] : ''}`));
}
