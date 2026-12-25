/**
 * 개정문 ↔ 신구조문대비표 대조.
 *
 * 1) 문구 개정(“A”를 “B”로, 단서 신설, 후단 삭제)은 대비표 현행 문구에 개정문을 실제로 적용해 보고,
 *    그 결과가 대비표 개정안의 '대시 사이 글자'와 순서대로 맞는지 확인한다.
 * 2) 신설·전부개정은 개정문 본문과 대비표 개정안 문구를 글자 단위로 비교한다.
 * 3) 이동·삭제·제목 변경은 위치가 서로 대응하는지 본다.
 * 4) 어느 쪽에도 짝이 없는 변경은 누락으로 보고한다.
 * 5) 문구 점검(깨진 글자, 흔한 오기, 항·호 번호 건너뜀, 입안 형식 참고 — “다음” 없는 “각 호의”·쉼표 없는 “다만”).
 *
 * 규칙 기반이라 같은 입력이면 늘 같은 결과가 나온다 — LLM이 필요 없는 부분.
 */
import { compact, normSpace, CIRCLED, escRe as esc, stripHistoryTags } from './text.js';
import { locKey, within, levelOf } from './location.js';
import { dashLiterals, unitDisplay, describeChange } from './compare-table.js';
import { describeOp, parseInstruction } from './amend-text.js';
import { diffChars } from './diff.js';
import { finalConsonant, iGa } from '../ordinance/josa.js';

// 문장 안의 부분 — “제5조제1항 각 호 외의 부분 단서를 삭제한다”는 조문 전체 삭제가 아니다
const INLINE_PARTS = new Set(['단서', '후단', '전단', '각 호 외의 부분 단서', '각 호 외의 부분 후단', '각 호 외의 부분 전단', '각 목 외의 부분 단서', '각 목 외의 부분 후단', '각 목 외의 부분 전단']);
// 과/와 — 받침 있으면 “과”(“제2조제1항과”), 없으면 “와”(“제2조와”)
const withWa = (w) => (finalConsonant(w) ? '과' : '와');
const sameJo = (a, b) => !!a && !!b && a.jo === b.jo && (a.joSub || 0) === (b.joSub || 0);
// 큰·작은따옴표는 같게 본다 — 개정문은 인용부호 안의 “청년”을 ‘청년’으로 적는다 (인용 안의 인용이 아닌 따옴표 종류 차이는 quotesMatch로 따로 경고)
const loose = (s) => s.replace(/[“”„‟"‘’']/g, '"').replace(/[·‧∙・]/g, 'ㆍ').replace(/[～~〜]/g, '∼');

/** 공백 차이를 무시하고 a를 모두 b로 바꾼다 (“A”를 “B”로 한다 = 그 조문의 A 모두, 여러 곳이면 “각각”). 못 찾으면 null */
function replaceLoose(text, a, b) {
  const chars = [...loose(a)].filter((ch) => !/\s/.test(ch));
  if (!chars.length) return null;
  const re = new RegExp(chars.map(esc).join('\\s*'), 'g');
  const src = loose(text);
  if (!re.test(src)) return null;
  return src.replace(re, () => b);
}

/**
 * replaceLoose와 같은 곳을 바꾸되 현행 글의 따옴표 종류는 그대로 둔다 — 따옴표 종류까지 보는 대조용.
 * 개정문 인용부호 안의 작은따옴표(‘청년’)는 인용 안의 인용이라 실제 글의 큰따옴표일 수도 작은따옴표일 수도 있다 → 어느 쪽과도 맞는 표시(ANYQ)로
 */
const ANYQ = '\u0001';
function replaceKeep(text, a, b) {
  const chars = [...loose(a)].filter((ch) => !/\s/.test(ch));
  if (!chars.length) return null;
  const re = new RegExp(chars.map((c) => (c === '"' ? `["${ANYQ}]` : esc(c))).join('\\s*'), 'g');
  const src = loose(text).replace(new RegExp(ANYQ, 'g'), '"');
  const hits = [...src.matchAll(re)];
  if (!hits.length) return null;
  const b2 = b.replace(/[‘’']/g, ANYQ);
  let out = '', pos = 0;
  for (const h of hits) { out += text.slice(pos, h.index) + b2; pos = h.index + h[0].length; }
  return out + text.slice(pos);
}
/** 따옴표 종류까지 보는 글자 비교 꼴 — 큰따옴표는 ", 작은따옴표는 ', 인용 안의 인용은 ANYQ */
const qre = (lit) => [...compact(lit)].map((c) => (c === '"' ? `["${ANYQ}]` : c === "'" ? `['${ANYQ}]` : esc(c))).join('');
/** 대시 사이 글자(또는 글 전체)가 따옴표 종류까지 같은가 */
function quotesMatch(applied, newText, dash) {
  const hay = compact(applied);
  if (!dash) return new RegExp(`^${qre(newText)}$`).test(hay);
  let pos = 0;
  for (const lit of dashLiterals(newText)) {
    const c = cq(lit);
    if (!c || /^[.,]$/.test(c)) continue;
    const re = new RegExp(qre(lit), 'g');
    re.lastIndex = pos;
    const m = re.exec(hay);
    if (!m) return false;
    pos = m.index + m[0].length;
  }
  return true;
}
const QUOTE_WARN = '따옴표 종류(큰따옴표·작은따옴표)가 개정문과 대비표에서 다릅니다';

/** 항 문장을 전단·후단/본문·단서로 가른다 ("…한다. 이 경우 …", "…한다. 다만, …") */
function splitSentences(text) {
  // 호의 단서는 이름씨로 끝난 뒤에도 온다 — “1. 매주 월요일. 다만, …”(2026. 12. 22.)
  return text.split(/(?<=다\.)\s+(?=\S)|(?<=\.)\s+(?=다만\s*,|이\s*경우)/);
}

/** 단서(“다만, …”)ㆍ후단(“이 경우 …”)만 새 글로 갈아 끼운다. 그런 문장이 없으면 null */
function rewriteTail(text, part, body) {
  const ss = splitSentences(text);
  const from = ss.findIndex((s) => (part === '단서' ? /^다만/ : /^이\s*경우/).test(s));
  if (from < 0) return null;
  const to = ss.findIndex((s, x) => x > from && /^(?:다만|이\s*경우)/.test(s));
  return [...ss.slice(0, from), body, ...(to < 0 ? [] : ss.slice(to))].join(' ');
}

/** 단서(또는 후단) 문장과 그에 이어지는 문장을 뺀 나머지 — 다음 후단(단서)은 남긴다 */
function dropTail(ss, head) {
  let off = false;
  return ss.filter((s) => { if (/^(?:다만|이\s*경우)/.test(s)) off = head.test(s); return !off; });
}
/** 본문ㆍ단서ㆍ전단ㆍ후단이 글에서 차지하는 자리 [시작, 끝]. 그런 문장이 없으면 null */
function partSpan(text, part) {
  const word = String(part ?? '').match(/(본문|단서|전단|후단)$/)?.[1];
  if (!word) return null;
  const at = [...text.matchAll(/(?<=[.]\s*)(다만|이\s*경우)/g)].map((m) => ({ i: m.index, but: m[1] === '다만' }));
  const own = at.find((x) => x.but === /본문|단서/.test(word));
  if (!own) return null;
  if (/본문|전단/.test(word)) return [0, own.i];
  return [own.i, at.find((x) => x.i > own.i)?.i ?? text.length];
}

/** 맨 끝에 붙인 새 단서ㆍ후단(body)을, 이미 있던 단서ㆍ후단 앞으로 옮긴 글. 옮길 곳이 없으면 null */
function tailBefore(text, body) {
  if (text == null || !text.endsWith(' ' + body)) return null;
  const ss = splitSentences(text.slice(0, -body.length - 1));
  const from = ss.findIndex((s) => /^(?:다만|이\s*경우)/.test(s));
  return from < 1 ? null : [...ss.slice(0, from), body, ...ss.slice(from)].join(' ');
}

/** 글자 비교용 — compact에 더해 작은따옴표도 큰따옴표로 */
const cq = (s) => compact(s).replace(/'/g, '"');

/** 본문 줄 머리의 항·호·목 번호를 뗀다 (“② …”, “1. …”, “1의2. …”, “가. …”) */
const LEAD = new RegExp(`^(?:[${CIRCLED}]|\\d+(?:의\\d+)?\\.(?!\\d)|[가나다라마바사아자차카타파하]\\.(?=\\s))\\s*`);
const stripLead = (s) => s.trim().replace(LEAD, '');

/** 대시 사이 글자들이 적용 결과에 순서대로 들어 있는가. 실패하면 처음 어긋난 글자를 돌려준다 */
function matchDashPattern(applied, newText) {
  const hay = cq(applied);
  let pos = 0;
  for (const lit of dashLiterals(newText)) {
    const c = cq(lit);
    if (!c || /^[.,]$/.test(c)) continue;
    const at = hay.indexOf(c, pos);
    if (at < 0) return { ok: false, missing: lit };
    pos = at + c.length;
  }
  return { ok: true };
}

export function verifyBill(amend, table) {
  // “제6조 제목 외의 부분을 제1항으로 하고, 같은 조 제1항(종전의 제목 외의 부분) 중 …” — 대비표가 그 변경을 조 머리 줄에 실었으면 옮기기 전 자리로 견준다.
  //   전에는 render.js selfCheck만 이렇게 해, 우리가 만든 의안을 의견조회로 다시 읽으면 오류가 났다(2026. 12. 22.)
  const at1 = (loc) => (table.changes ?? []).some((c) => ['modify', 'insert'].includes(c.kind) && c.oldUnit?.kind === 'text' && c.loc && locKey(c.loc) === locKey(loc));
  // 대비표에서 “법률 제20864호 ○○법 일부개정법률” 머리 행 아래에 이어 적은 본칙 조(“제160조”) — 끝나는 표시가 없어 그 법률의 조로 읽힌 것을 본칙 지시와 짝지운다(2026. 12. 22.)
  const docOf = (loc) => {
    if (!loc || loc.doc) return null;
    const hits = (table.changes ?? []).filter((c) => c.loc && locKey({ ...c.loc, doc: null }) === locKey(loc));
    return hits.length && hits.every((c) => c.loc.doc && !/^부칙/.test(c.loc.doc)) && !amend.ops.some((x) => x.loc?.doc === hits[0].loc.doc && x.loc.jo === loc.jo && (x.loc.joSub || 0) === (loc.joSub || 0)) ? hits[0].loc.doc : null;
  };
  const ops = amend.ops.map((o0) => {
    const doc = docOf(o0.loc);
    const o = doc ? { ...o0, loc: { ...o0.loc, doc } } : o0;
    if (!(o.type === 'replace' || /(?:단서|후단)$/.test(o.part ?? '')) || o.loc?.hang !== 1 || at1({ ...o.loc })) return o;
    const mv = amend.ops.some((m) => m.type === 'move' && m.to?.hang === 1 && !m.loc.hang && !m.loc.ho && (!m.part || m.part === '제목 외의 부분') && sameJo(m.loc, o.loc));
    return mv ? { ...o, loc: { ...o.loc, hang: 0 } } : o;
  });
  const changes = table.changes;
  const issues = [];
  const opStatus = ops.map(() => ({ status: 'pending', notes: [] }));
  const claimed = new Set();
  const add = (level, title, extra = {}) => issues.push({ level, title, ...extra });
  const setOp = (i, status, note) => {
    const rank = { pending: 0, ok: 1, unverifiable: 2, warn: 3, error: 4 };
    if (rank[status] > rank[opStatus[i].status]) opStatus[i].status = status;
    if (note) opStatus[i].notes.push(note);
  };

  if (table.mode !== 'article') {
    ops.forEach((o, i) => { if (o.type === 'annex') setOp(i, 'unverifiable', '별표·서식은 첨부라 글자 대조 안 함'); });
    // 조문을 고치는 개정문이 있는데 대비표에서 조 머리를 못 읽었으면 대조하지 못한 것이다 — 말없이 통과시키지 않는다(2026. 12. 23.)
    const jos = ops.flatMap((o, i) => (o.loc?.jo && !o.loc.doc ? [i] : []));
    if (jos.length && table.rows?.length) {
      jos.forEach((i) => setOp(i, 'unverifiable', '대비표의 조 머리를 읽지 못해 대조하지 못함'));
      add('warn', '대비표에서 조 머리(“제○조(제목)”)를 읽지 못해 개정문과 대조하지 못했습니다', { ops: jos, detail: '대비표와 개정문을 직접 맞춰 보세요.' });
    }
    ops.forEach((_, i) => { if (opStatus[i].status === 'pending') opStatus[i].status = 'unverifiable'; });
    return { issues, opStatus, claimed, summary: summarize(ops, changes, issues, opStatus, claimed, table) };
  }

  // 1) 문구 개정 — 위치별로 모아서 한꺼번에 적용
  const inlineGroups = new Map();
  ops.forEach((op, i) => {
    const inline = (op.type === 'replace' && op.part !== '제목')
      || ((op.type === 'insert' || op.type === 'delete') && INLINE_PARTS.has(op.part));
    if (!inline) return;
    const k = locKey(op.loc);
    if (!inlineGroups.has(k)) inlineGroups.set(k, []);
    inlineGroups.get(k).push(i);
  });
  // “제3조 중 “A”를 “B”로 하고, 같은 조를 제1항으로 하고, …” — 대비표는 고친 본문을 ① 행에 둔다
  const toHang1 = (loc) => levelOf(loc) === 'jo' && ops.some((o) => o.type === 'move' && levelOf(o.loc) === 'jo' && (!o.part || o.part === '제목 외의 부분') && sameJo(o.loc, loc) && o.to?.hang === 1 && !o.to.ho);
  // “제9조 전단 중 “A”를 “B”로 하고, 같은 조 후단을 다음과 같이 한다.” — 대비표는 한 칸에 둘 다 담으므로 단서ㆍ후단 고쳐 쓰기도 함께 적용해 견준다
  //   (전에는 “A”를 “B”로만 적용해 멀쩡한 대비표를 “다릅니다”라고 했다, 2026. 12. 22.). 단서ㆍ후단만 고쳐 쓰는 지시는 3)에서 따로 본다
  const tailRewrites = new Set();
  ops.forEach((op, i) => {
    if (op.type !== 'rewrite' || !/(?:^|외의 부분 )(?:단서|후단)$/.test(op.part ?? '') || !op.body?.length) return;
    const k = locKey(op.loc);
    if (!inlineGroups.has(k) && !toHang1(op.loc)) return;
    if (!inlineGroups.has(k)) inlineGroups.set(k, []);
    inlineGroups.get(k).push(i);
    tailRewrites.add(i);
  });
  for (const [k, idxs] of inlineGroups) {
    let ci = changes.findIndex((c) => c.kind === 'modify' && locKey(c.loc) === k);
    const loc0 = ops[idxs[0]].loc;
    if (ci < 0 && toHang1(loc0)) ci = changes.findIndex((c) => (c.kind === 'modify' || c.kind === 'insert') && c.loc && locKey(c.loc) === locKey({ ...loc0, hang: 1 }));
    // “제5조 중 “A”를 “B”로 한다.” — 항이 여럿인 조인데 어느 항인지 밝히지 않은 꼴. 그 조 안에서 이 문구만 바뀐 변경에 적용해 견준다(2026. 12. 23.)
    if (ci < 0 && levelOf(loc0) === 'jo' && idxs.every((i) => ops[i].type === 'replace' && !ops[i].part && !ops[i].together)) {
      const pairs = idxs.flatMap((i) => ops[i].pairs), used = new Set();
      const fit = changes.map((c, n) => ({ c, n })).filter(({ c, n }) => {
        if (claimed.has(n) || c.kind !== 'modify' || !c.loc || !within(c.loc, loc0) || inlineGroups.has(locKey(c.loc)) || c.oldUnit?.kind !== 'text') return false;
        let t = c.oldUnit.text; const hit = [];
        pairs.forEach(([a, b], x) => { const r = replaceLoose(t, a, b); if (r != null) { t = r; hit.push(x); } });
        if (!hit.length || !(c.newUnit?.kind === 'dash' ? matchDashPattern(t, c.newUnit.text).ok : c.newUnit?.kind === 'text' && cq(t) === cq(c.newUnit.text))) return false;
        hit.forEach((x) => used.add(x));
        return true;
      });
      if (fit.length && used.size === pairs.length) {
        fit.forEach(({ n }) => claimed.add(n));
        idxs.forEach((i) => setOp(i, 'ok', '현행에 적용한 결과 = 대비표 개정안'));
        add('warn', `개정문이 ${k}의 어느 항을 고치는지 밝히지 않았습니다`, { ops: idxs, change: fit[0].n, detail: `대비표에서 바뀐 곳: ${fit.map(({ c }) => locKey(c.loc)).join(', ')}` });
        continue;
      }
    }
    // 띄어쓰기만 고친 지시 — 대비표를 읽을 때 공백을 떼고 견주어 ‘안 바뀐 줄’이 된다. 그 줄의 개정안 글을 공백까지 넣어 본다(2026. 12. 24.)
    if (ci < 0 && idxs.every((i) => ops[i].type === 'replace' && ops[i].pairs?.length && ops[i].pairs.every(([a, b]) => a !== b && cq(a) === cq(b)))) {
      const flat = (s) => String(s ?? '').replace(/\s+/g, ' ');
      const row = table.rows.flatMap((r) => r.pairs ?? []).find((p) => p.n?.loc && p.n.text && locKey(p.n.loc) === k && idxs.every((i) => ops[i].pairs.every(([, b]) => flat(p.n.text).includes(flat(b)))));
      if (row) { idxs.forEach((i) => setOp(i, 'ok', '띄어쓰기만 고침 — 대비표 개정안에 그대로 있음')); continue; }
    }
    if (ci < 0) {
      idxs.forEach((i) => setOp(i, 'error', '대비표에 이 조문의 변경 표시가 없음'));
      add('error', `개정문은 ${k}을(를) 고치는데 대비표에 해당 변경이 없습니다`, { ops: idxs });
      continue;
    }
    claimed.add(ci);
    const chg = changes[ci];
    // ① 행은 개정안 쪽에만 번호가 붙어 신설처럼 읽힌다 — 현행 글은 같은 행의 조 본문
    const oldU = chg.oldUnit ?? table.rows.flatMap((r) => (r.changes?.includes(chg) ? r.pairs ?? [] : [])).find((p) => p.o?.level === 'jo' && sameJo(p.o.loc, loc0))?.o;
    const newU = chg.newUnit;
    if (oldU?.kind !== 'text') {
      idxs.forEach((i) => setOp(i, 'unverifiable', '대비표 현행 문구가 생략되어 문구 대조 불가'));
      continue;
    }
    const loose = new Set(); // “본문 중”이라 적었는데 그 문장에 없는 지시
    let applied = oldU.text;
    let kept = oldU.text; // 따옴표 종류를 그대로 둔 적용 결과 (null이면 따옴표 대조 안 함)
    let failed = false;
    // 띄어쓰기를 무시하고 찾으면 “효행 장려”가 “효행장려기본계획”까지, “열람수수료”가 “공부열람 수수료”까지 바꾼다 —
    // 적힌 그대로인 곳만 바꾼 결과가 대비표와 맞으면 그쪽으로 견준다(2026. 12. 23.)
    let exact = idxs.every((i) => ops[i].type === 'replace');
    if (exact) {
      let t = oldU.text;
      // 한 지시의 여러 쌍은 현행 글에 한꺼번에(자리표시자) — 차례로 바꾸면 2년→3년→4년이 되어 틀린 대비표가 맞다고 나온다
      for (const { pairs, part } of idxs.map((i) => ops[i])) {
        for (const [n, [a]] of pairs.entries()) {
          const sp = partSpan(t, part) ?? [0, t.length], inner = t.slice(...sp);
          if (!a || !inner.includes(a)) { exact = false; break; }
          t = t.slice(0, sp[0]) + inner.split(a).join(`\u0002${n}\u0003`) + t.slice(sp[1]);
        }
        if (!exact) break;
        t = t.replace(/\u0002(\d+)\u0003/g, (_, n) => pairs[n][1]);
      }
      exact &&= newU.kind === 'dash' ? matchDashPattern(t, newU.text).ok : cq(t) === cq(newU.text);
    }
    for (const i of idxs) {
      const op = ops[i];
      if (op.type === 'replace') {
        // “2년”을 “3년”으로, “3년”을 “4년”으로 — 한 지시의 여러 쌍은 현행 글에 한꺼번에 적용한다(2년→3년→4년이 아니다, 2026. 12. 22.)
        const chain = !op.together && op.pairs.some(([, b], n) => b && op.pairs.some(([a], m) => m > n && replaceLoose(b, a, '') != null));
        const atOnce = exact || (op.together || (chain && op.pairs.reduce((t, [a], n) => (t == null ? null : replaceLoose(t, a, `\u0002${n}\u0003`)), applied) != null));
        // “A” 및 “B”를 각각 “C” 및 “D”로(together) — 한꺼번에 바꾼다: 앞 쌍의 새 문구를 뒤 쌍이 다시 바꾸지 않게 자리표시자를 거침
        op.pairs.forEach(([a, b0], n) => {
          const b = atOnce ? `\u0002${n}\u0003` : b0;
          // 띄어쓰기만 다른 두 표기를 따로 바꾸는 지시(“주민참여예산”을, “주민참여 예산”을) — 적힌 그대로인 곳만 바꾼다
          const twin = exact || op.pairs.some(([x], m) => m !== n && x !== a && x.replace(/\s/g, '') === a.replace(/\s/g, '')) && applied.includes(a);
          const swap = (t, f) => {
            // “본문 중”ㆍ“단서 중”이라고 밝힌 지시는 그 문장에서만 바꾼다. 그 문장에 찾는 글이 없으면 글 전체에서(자리를 느슨하게 적은 개정문까지 틀렸다고 하지 않게)
            const sp = t == null ? null : partSpan(t, op.part), inner = sp && f(t.slice(...sp));
            const own = sp ?? (/(?:본문|전단)$/.test(op.part ?? '') ? partSpan(t, /본문$/.test(op.part) ? '전단' : '본문') : null);
            if (t === applied && f(t) != null && (own ? (() => { const x = f(t.slice(...own)); return x == null || x === t.slice(...own); })() : /(?:단서|후단)$/.test(op.part ?? '') && !splitSentences(t).some((s) => (/단서$/.test(op.part) ? /^다만/ : /^이\s*경우/).test(s)))) loose.add(i);
            return sp && inner != null && inner !== t.slice(...sp) ? t.slice(0, sp[0]) + inner + t.slice(sp[1]) : f(t);
          };
          const r = swap(applied, (t) => (twin ? t.split(a).join(b) : replaceLoose(t, a, b)));
          if (r == null) {
            failed = true;
            setOp(i, 'error', `“${a}”${iGa(a)} 현행 문구에 없음`);
            add('error', `${k}: 개정문의 바꿀 문구가 대비표 현행에 없습니다`, { ops: [i], change: ci, detail: `찾는 문구: “${a}”`, context: oldU.text });
          } else { applied = r; kept = kept == null ? null : swap(kept, (t) => (twin ? t.split(a).join(b) : replaceKeep(t, a, b))); }
        });
        if (atOnce) {
          applied = applied.replace(/\u0002(\d+)\u0003/g, (_, n) => op.pairs[n][1]);
          if (kept != null) kept = kept.replace(/\u0002(\d+)\u0003/g, (_, n) => op.pairs[n][1].replace(/[‘’']/g, ANYQ));
        }
      } else if (op.type === 'insert') {
        const body = op.body.join(' ').trim();
        // “2. 관내 청년”처럼 마침표 없는 호에 단서를 두면 대비표는 마침표를 찍고 잇는다(“관내 청년. 다만, …”)
        if (op.part !== '전단' && !/[.]\s*$/.test(applied) && /[.]\s*(?:다만|이\s*경우)/.test(newU.text)) { applied = `${applied.trimEnd()}.`; if (kept != null) kept = `${kept.trimEnd()}.`; }
        if (op.part === '전단') applied = body + ' ' + applied; else applied = applied + ' ' + body;
        if (kept != null) kept = op.part === '전단' ? body + ' ' + kept : kept + ' ' + body;
        if (op.part === '단서' && !oldU.tails.some((t) => t.startsWith('단서'))) setOp(i, 'ok', '대비표 현행에 <단서 신설> 표시 없음 (관행상 표시함)');
      } else if (op.type === 'rewrite') {
        const next = rewriteTail(applied, op.part.slice(-2), op.body.join(' ').trim());
        if (next == null) { failed = true; setOp(i, 'error', `현행에 ${op.part}이(가) 없음`); add('error', `${k}: 개정문은 ${op.part}${op.part.endsWith('단서') ? '를' : '을'} 고쳐 쓰는데 대비표 현행에 ${op.part}${op.part.endsWith('단서') ? '가' : '이'} 없습니다`, { ops: [i], change: ci, context: oldU.text }); continue; }
        applied = next;
        if (kept != null) kept = rewriteTail(kept, op.part.slice(-2), op.body.join(' ').trim());
      } else if (op.type === 'delete') {
        const ss = splitSentences(applied);
        const what = /단서$/.test(op.part) ? '단서' : /후단$/.test(op.part) ? '후단' : null;
        if (what === '단서' && !ss.some((s) => /^다만/.test(s))) { failed = true; setOp(i, 'error', '현행에 단서가 없음'); add('error', `${k}: 개정문은 단서를 삭제하는데 대비표 현행에 단서가 없습니다`, { ops: [i], change: ci, context: oldU.text }); continue; }
        // 표의 “<단서 삭제>” 표시가 지시(후단 삭제)와 다른 부분을 가리킴
        const marks = newU.tails.filter((t) => /삭제$/.test(t)).map((t) => t.match(/단서|후단|전단|본문/)?.[0]).filter(Boolean);
        if (what && marks.length && !marks.includes(what)) { failed = true; setOp(i, 'error', `대비표는 <${marks[0]} 삭제>`); add('error', `${k}: 개정문은 ${what}${what === '단서' ? '를' : '을'} 삭제하는데 대비표에는 <${marks[0]} 삭제>로 적혀 있습니다`, { ops: [i], change: ci, context: newU.raw }); continue; }
        if (what === '후단' && !ss.some((s) => /^이\s*경우/.test(s)) && ss.some((s) => /^다만/.test(s))) add('warn', `${k}: 개정문은 후단을 삭제하는데 대비표 현행에는 단서(“다만, …”)만 있습니다`, { ops: [i], change: ci, context: oldU.text });
        if (ss.length < 2) { failed = true; setOp(i, 'error', `${op.part}을(를) 가를 문장 경계가 없음`); continue; }
        // “각 호 외의 부분 단서”도 단서처럼 (끝말로 가른다)
        const cut = (xs) => (/전단$/.test(op.part) ? xs.slice(1) : /단서$/.test(op.part) ? dropTail(xs, /^다만/) : xs.some((s) => /^이\s*경우/.test(s)) ? dropTail(xs, /^이\s*경우/) : xs.slice(0, 1)).join(' ');
        // 단서를 떼면 “관내 청년.”의 마침표도 함께 없어진다
        const bare = newU.kind === 'text' && !/[.]\s*$/.test(newU.text), dot = (s) => (bare && /[^다][.]\s*$/.test(s) ? s.replace(/[.]\s*$/, '') : s);
        applied = dot(cut(ss));
        if (kept != null) { const ks = splitSentences(kept); kept = ks.length !== ss.length ? null : dot(cut(ks)); }
      }
    }
    if (failed) continue;
    if (loose.size) add('warn', `${k}: 개정문이 적은 자리(${[...loose].map((i) => ops[i].part).join(', ')})에 바꿀 문구가 없고 다른 문장에 있습니다`, { ops: [...loose], change: ci, context: oldU.text });
    // 대비표에는 “<단서 삭제>”가 있는데 개정문을 적용해도 단서가 남으면 — 개정문에 그 지시가 빠진 것이다(2026. 12. 24.)
    for (const [w, re] of [['단서', /^다만/], ['후단', /^이\s*경우/]]) {
      if ((newU.tails ?? []).some((t) => new RegExp(`${w}\\s*삭\\s*제`).test(t)) && splitSentences(applied).some((s) => re.test(s))) add('error', `${k}: 대비표는 ${w}를 삭제하는데 개정문에 그 지시가 없습니다`.replace('후단를', '후단을'), { ops: idxs, change: ci, context: oldU.text });
    }
    // “같은 항에 단서를 다음과 같이 신설한다.”는 이미 있는 후단의 앞인지 뒤인지 말하지 않는다 — 앞에 들어간 대비표도 맞는 것이다
    //   (전에는 늘 맨 끝에 붙여 견주어, 후단이 있는 항에 단서를 두고 앞 글자도 함께 바꾸면 “다릅니다”라고 했다)
    const fits = (t) => (newU.kind === 'dash' ? matchDashPattern(t, newU.text).ok : cq(t) === cq(newU.text));
    const newTail = idxs.map((i) => ops[i]).filter((o) => o.type === 'insert' && /(?:단서|후단)$/.test(o.part ?? '')).at(-1)?.body.join(' ').trim();
    const moved = newTail && !fits(applied) ? tailBefore(applied, newTail) : null;
    if (moved && fits(moved)) { applied = moved; kept = tailBefore(kept, newTail); }
    let ok;
    if (newU.kind === 'dash') {
      const r = matchDashPattern(applied, newU.text);
      ok = r.ok;
      // 줄표는 사이 글자가 차례로 있는지만 본다 — 새 글이 대비표에 전혀 보이지 않는 지시는 대비표에 빠진 것이다(2026. 12. 22.)
      const lits = dashLiterals(newU.text).map(cq).filter((x) => !/^[.,]*$/.test(x));
      const seen = (b) => { const w = cq(b), n = Math.min(2, w.length); return !n || lits.some((x) => (x.length < n ? w.includes(x) : [...Array(w.length - n + 1).keys()].some((i) => x.includes(w.slice(i, i + n))))); };
      // 번호 한 글자만 바뀌면(“별표 1” → “별표 3”) 대비표에는 그 숫자만 드러난다(2026. 12. 25.)
      const seenNo = (a, b) => { const x = cq(a), y = cq(b); return x.length === y.length && [...y].filter((c, i) => c !== x[i]).length === 1 && [...y].some((c, i) => c !== x[i] && /\d/.test(c) && lits.some((l) => l.startsWith(c))); };
      const hidden = ok ? idxs.flatMap((i) => (ops[i].type === 'replace' ? ops[i].pairs.filter(([a, b]) => b && !cq(a).includes(cq(b)) && !seen(b) && !seenNo(a, b)).map(([, b]) => ({ i, b })) : [])) : [];
      if (hidden.length) {
        ok = false;
        add('error', `${k}: 개정문이 바꾼 글이 대비표 개정안에 보이지 않습니다`, { ops: [...new Set(hidden.map((x) => x.i))], change: ci, detail: `보이지 않는 글: ${hidden.map((x) => `“${x.b}”`).join(', ')}`, context: newU.text });
      } else if (!ok) add('error', `${k}: 개정문을 적용한 결과가 대비표 개정안과 다릅니다`, { ops: idxs, change: ci, detail: `대비표 개정안의 “${r.missing}”${iGa(r.missing)} 적용 결과에 없음`, diff: diffChars(compact(applied), compact(newU.text.replace(/[-－‐‑–—―─]{3,}/g, '…'))) });
    } else {
      ok = cq(applied) === cq(newU.text);
      if (!ok) add('error', `${k}: 개정문을 적용한 결과가 대비표 개정안과 다릅니다`, { ops: idxs, change: ci, diff: diffChars(applied, newU.text) });
    }
    idxs.forEach((i) => setOp(i, ok ? 'ok' : 'error', ok ? '현행에 적용한 결과 = 대비표 개정안' : '현행에 적용한 결과가 대비표 개정안과 다름'));
    // 글자는 같고 따옴표 종류만 다르면(인용 안의 인용으로 바뀐 것이 아님) 자구 경고
    if (ok && kept != null && !quotesMatch(kept, newU.text, newU.kind === 'dash')) add('warn', `${k}: ${QUOTE_WARN}`, { ops: idxs, change: ci, detail: `대비표 개정안: “${newU.text}”`, context: oldU.text });
  }

  // 2) 제목 변경
  ops.forEach((op, i) => {
    if (!(op.type === 'replace' && op.part === '제목')) return;
    const ci = changes.findIndex((c) => c.kind === 'title' && locKey(c.loc) === locKey(op.loc));
    // 띄어쓰기만 고친 제목은 대비표 변경으로 잡히지 않는다 — 같은 행의 두 제목을 띄어쓰기까지 견준다(2026. 12. 22.)
    const bareT = (s) => normSpace(String(s ?? '')).replace(/^\((.*)\)$/, '$1');
    if (ci < 0 && op.pairs.length === 1 && compact(op.pairs[0][0]) === compact(op.pairs[0][1])) {
      const row = table.rows.flatMap((r) => r.pairs ?? []).find((p) => p.o?.level === 'jo' && p.n?.level === 'jo' && sameJo(p.n.loc, op.loc) && p.n.title != null);
      // “제34조의 제목 중 “유출 등”을 “유출등”으로” — 제목 일부의 띄어쓰기는 현행 제목에 적용해 견준다
      const part = /제목(?:[^⟦“]*)중/.test(op.text ?? '') && row?.o.title != null && bareT(row.o.title).includes(op.pairs[0][0]) ? bareT(row.o.title).split(op.pairs[0][0]).join(op.pairs[0][1]) : null;
      if (row && (bareT(row.n.title) === bareT(op.pairs[0][1]) || (part != null && part === bareT(row.n.title)))) { setOp(i, 'ok', '제목 띄어쓰기 일치'); return; }
    }
    if (ci < 0) { setOp(i, 'error', '대비표에 제목 변경 없음'); add('error', `${locKey(op.loc)} 제목 변경이 대비표에 없습니다`, { ops: [i] }); return; }
    claimed.add(ci);
    // 개정문은 제목 안 겹따옴표를 홑따옴표로 적는다(“(‘정의’의 뜻)”) — 견줄 때는 같게 본다
    const strip = (s) => compact(s).replace(/^\((.*)\)$/, '$1').replace(/["“”‘’]/g, "'");
    const [a, b] = op.pairs[0];
    const c = changes[ci];
    // “…의 제목, 같은 조 제1항 … 중 “A”를 “B”로” — 제목의 일부만 바꾸는 지시는 현행 제목에 적용해 견준다(2026. 12. 22.)
    const from = compact(c.from), some = /제목[^“]*중/.test(op.text ?? '') && op.pairs.some(([x]) => compact(x) && from.includes(compact(x)));
    const applied = some ? op.pairs.reduce((t, [x, y]) => t.split(compact(x)).join(compact(y ?? '')), from) : null;
    if ((strip(a) === strip(c.from) && strip(b) === strip(c.to)) || (some && applied === compact(c.to))) setOp(i, 'ok', '제목 일치');
    else { setOp(i, 'error', '제목 문구 불일치'); add('error', `${locKey(op.loc)} 제목이 개정문과 대비표에서 다릅니다`, { ops: [i], change: ci, diff: diffChars(`${a} → ${b}`, `(${c.from}) → (${c.to})`) }); }
  });

  // 3) 신설·전부개정·삭제·이동
  ops.forEach((op, i) => {
    // “제1115조의 제목 및 제1항을 다음과 같이 한다.” — 제목 몫은 본문의 조 머리 줄과 대비표 제목을 견준다(2026. 12. 22.)
    if (op.type === 'rewrite' && op.part === '제목') {
      const ci = changes.findIndex((c) => c.kind === 'title' && locKey(c.loc) === locKey(op.loc));
      const given = op.newTitle ?? op.body.join(' ').match(/^제\d+조(?:의\d+)?\s*\((.*)\)\s*$/)?.[1];
      if (ci < 0) { setOp(i, 'error', '대비표에 제목 변경 없음'); add('error', `${locKey(op.loc)} 제목 변경이 대비표에 없습니다`, { ops: [i] }); return; }
      claimed.add(ci);
      if (given == null) setOp(i, 'unverifiable', '새 제목 줄을 읽지 못함');
      else if (compact(given) === compact(changes[ci].to)) setOp(i, 'ok', '제목 일치');
      else { setOp(i, 'error', '제목 문구 불일치'); add('error', `${locKey(op.loc)} 제목이 개정문과 대비표에서 다릅니다`, { ops: [i], change: ci, diff: diffChars(given, changes[ci].to) }); }
      return;
    }
    if (op.type === 'insert' && !INLINE_PARTS.has(op.part)) {
      const target = op.loc;
      const hits = changes.map((c, ci) => ({ c, ci }))
        .filter(({ c }) => c.kind === 'insert' && within(c.loc, target) && (op.part !== '각 호' || c.level === 'ho' || c.level === 'mok'));
      if (!hits.length) { setOp(i, 'error', '대비표에 신설 표시 없음'); add('error', `개정문은 ${locKey(target)}${op.part ? ' ' + op.part : ''}을(를) 신설하는데 대비표에 없습니다`, { ops: [i] }); return; }
      hits.forEach(({ ci }) => claimed.add(ci));
      compareBody(i, op, hits.map(({ c }) => c.newUnit), hits.map(({ ci }) => ci));
    } else if (tailRewrites.has(i)) {
      // 같은 자리의 다른 지시와 함께 1)에서 대조함
    } else if (op.type === 'rewrite' && !op.loc.hang && !op.loc.ho && !op.part) {
      // “제5조를 다음과 같이 한다.” — 조 전부개정: 항이 있는 조는 조 머리에 변경이 없으므로 조 안의 변경을 모두 이 지시 몫으로
      // 같은 조 안에서 자리만 바뀐 것(호만 있던 조를 항으로 나누며 제1호가 제1항제1호가 됨 — “현행 …와 같음” 없이 같은 행에 놓임)도 이 지시 몫(2026. 12. 15.)
      const inJo = changes.map((c, ci) => ({ c, ci })).filter(({ c }) => c.loc && within(c.loc, op.loc) && (c.kind !== 'move' || (c.implicit && c.from && within(c.from, op.loc))));
      if (!inJo.length) { setOp(i, 'error', '대비표에 해당 조 변경 없음'); add('error', `${locKey(op.loc)} 전부개정이 대비표에 없습니다`, { ops: [i] }); return; }
      inJo.forEach(({ ci }) => claimed.add(ci));
      // 대비표 개정안의 그 조 글이 모두 온글이면 개정문 본문과 글자까지 견준다. 줄표가 섞였으면 사이 글자가 차례로 있는지 본다(2026. 12. 23.)
      const units = table.rows.flatMap((r) => r.pairs ?? []).map((p) => p.n).filter((u) => u?.loc && u.kind !== 'deleted' && (locKey(u.loc) === locKey(op.loc) || within(u.loc, op.loc)));
      const kinds = new Set(units.map((u) => (u.range ? 'range' : u.kind)));
      if (op.body.length && units.length && [...kinds].every((k) => k === 'text' || k === 'empty')) {
        // 삭제된 자리를 그대로 둔 줄(“4. 삭제”)은 대비표 쪽에서 삭제 표시로 읽혀 견줄 글이 없다(2026. 12. 23.)
        const kept = op.body.filter((l) => !/^\s*(?:[①-⑳]|\d+(?:의\d+)?\.|[가-하]\.)\s*삭\s*제\s*(?:<[^>]*>)?\s*$/.test(l));
        compareBody(i, { ...op, body: kept }, units, inJo.map(({ ci }) => ci)); return; }
      if (op.body.length && kinds.has('dash') && [...kinds].every((k) => k === 'text' || k === 'empty' || k === 'dash')) {
        const r = matchDashPattern(op.body.join(' '), units.map(unitDisplay).join(' '));
        if (!r.ok) add('error', `${locKey(op.loc)}: 개정문 본문과 대비표 개정안 문구가 다릅니다`, { ops: [i], change: inJo[0].ci, detail: `대비표 개정안의 “${r.missing}”${iGa(r.missing)} 개정문 본문에 없음`, context: op.body.join('\n') });
        setOp(i, r.ok ? 'ok' : 'error', r.ok ? '본문이 대비표 개정안 패턴과 일치' : `대비표의 “${r.missing}”${iGa(r.missing)} 본문에 없음`);
        return;
      }
      // 온글로 적은 항ㆍ호와 “(현행과 같음)”이 섞인 표 — 온글로 적은 것은 본문에 그대로 있어야 한다
      if (op.body.length && kinds.has('text') && [...kinds].every((x) => ['text', 'empty', 'same', 'range'].includes(x))) {
        const flat = (s) => compact(stripHistoryTags(String(s))).replace(/[“”‘’"']/g, "'"), whole = flat(op.body.join(' '));
        const bad = units.filter((u) => u.kind === 'text' && !u.range && !whole.includes(flat(u.text)));
        if (bad.length) add('error', `${locKey(op.loc)}: 개정문 본문과 대비표 개정안 문구가 다릅니다`, { ops: [i], change: inJo[0].ci, detail: `대비표 개정안의 “${unitDisplay(bad[0]).slice(0, 80)}”${iGa(bad[0].text)} 개정문 본문에 없음`, context: op.body.join('\n') });
        setOp(i, bad.length ? 'error' : 'ok', bad.length ? '대비표 개정안의 글이 본문과 다름' : '대비표에 온글로 적은 곳이 본문과 일치(나머지는 현행과 같음)');
        return;
      }
      setOp(i, 'unverifiable', `조 전부개정 — 대비표의 조 안 변경 ${inJo.length}건을 이 지시 몫으로 봄(본문 글자 대조는 하지 않음)`);
    } else if (op.type === 'rewrite' && /^각 [호목]$/.test(op.part ?? '')) {
      // “제5조제1항 각 호를 다음과 같이 한다.” — 그 아래 호ㆍ목의 변경은 모두 이 지시 몫, 개정안의 호ㆍ목 글을 본문과 견준다(2026. 12. 23.)
      const lv = op.part === '각 호' ? 'ho' : 'mok';
      const under = (l) => l && l[lv] && within(l, op.loc) && (lv === 'mok' || (l.hang || 0) === (op.loc.hang || 0));
      const subs = changes.map((c, ci) => ({ c, ci })).filter(({ c }) => c.kind !== 'orphan-old' && under(c.loc));
      if (!subs.length) { setOp(i, 'error', '대비표에 해당 조문 변경 없음'); add('error', `${locKey(op.loc)} ${op.part}의 전부개정이 대비표에 없습니다`, { ops: [i] }); return; }
      const cis = subs.map(({ ci }) => ci);
      cis.forEach((ci) => claimed.add(ci));
      const units = table.rows.flatMap((r) => r.pairs ?? []).map((p) => p.n).filter((u) => u && u.kind !== 'deleted' && under(u.loc));
      const kinds = new Set(units.map((u) => (u.range ? 'range' : u.kind)));
      if (op.body.length && [...kinds].every((x) => x === 'text' || x === 'empty')) compareBody(i, op, units, cis);
      else if (op.body.length && [...kinds].every((x) => x === 'text' || x === 'empty' || x === 'dash')) {
        const r = matchDashPattern(op.body.join(' '), units.map(unitDisplay).join(' '));
        if (!r.ok) add('error', `${locKey(op.loc)} ${op.part}: 개정문 본문과 대비표 개정안 문구가 다릅니다`, { ops: [i], change: cis[0], detail: `대비표 개정안의 “${r.missing}”${iGa(r.missing)} 개정문 본문에 없음`, context: op.body.join('\n') });
        setOp(i, r.ok ? 'ok' : 'error', r.ok ? '본문이 대비표 개정안 패턴과 일치' : `대비표의 “${r.missing}”${iGa(r.missing)} 본문에 없음`);
      } else setOp(i, 'unverifiable', `${op.part} 전부개정 — 대비표에 생략된 ${op.part.slice(-1)}가 있어 글자 대조는 하지 않음`);
    } else if (op.type === 'rewrite' && rewriteWithSubs(i, op)) {
      // 딸린 호·목까지 함께 대조함
    } else if (op.type === 'rewrite') {
      const ci = changes.findIndex((c) => (c.kind === 'modify' || c.kind === 'insert') && locKey(c.loc) === locKey(op.loc));
      if (ci < 0) { setOp(i, 'error', '대비표에 해당 조문 변경 없음'); add('error', `${locKey(op.loc)} 전부개정이 대비표에 없습니다`, { ops: [i] }); return; }
      claimed.add(ci);
      const u = changes[ci].newUnit;
      if (u.kind === 'dash') {
        // 단서ㆍ후단만 고쳐 쓴 것은 현행 글에 적용한 결과와 견준다 — 대비표의 “----. 다만, …”에서 마침표는 본문의 것이다(2026. 12. 22.)
        const oldText = changes[ci].oldUnit?.kind === 'text' ? changes[ci].oldUnit.text : null;
        const tail = /(?:단서|후단)$/.test(op.part ?? '') && oldText ? rewriteTail(oldText, op.part.slice(-2), op.body.join(' ').trim()) : null;
        const r = matchDashPattern(tail ?? op.body.join(' '), u.text);
        if (!r.ok) add('error', `${locKey(op.loc)}${op.part ? ' ' + op.part : ''}: 개정문 본문과 대비표 개정안 문구가 다릅니다`, { ops: [i], change: ci, detail: `대비표 개정안의 “${r.missing}”${iGa(r.missing)} 개정문 본문에 없음`, context: op.body.join('\n') });
        setOp(i, r.ok ? 'ok' : 'error', r.ok ? '본문이 대비표 개정안 패턴과 일치' : `대비표의 “${r.missing}”${iGa(r.missing)} 본문에 없음`);
        if (r.ok && !quotesMatch(tail ?? op.body.join(' '), u.text, true)) add('warn', `${locKey(op.loc)}: ${QUOTE_WARN}`, { ops: [i], change: ci, detail: `대비표 개정안: “${u.text}”` });
      } else {
        // “각 호 외의 부분”ㆍ“단서”만 고쳐 쓴 본문에는 조 머리ㆍ항 번호가 없다 — 글만 견준다(2026. 12. 23.)
        const old = changes[ci].oldUnit?.kind === 'text' ? changes[ci].oldUnit.text : null;
        const want = !op.part ? null : /(?:단서|후단)$/.test(op.part) ? (old && rewriteTail(old, op.part.slice(-2), op.body.join(' ').trim())) : /외의 부분$/.test(op.part) ? stripLead(op.body.join(' ')) : null;
        if (want && cq(want) === cq(u.text)) setOp(i, 'ok', '신설 본문 = 대비표 개정안');
        else compareBody(i, op, [u], [ci]);
      }
    } else if (op.type === 'delete' && !INLINE_PARTS.has(op.part)) {
      const ci = changes.findIndex((c) => c.kind === 'delete' && locKey(c.loc) === locKey(op.loc));
      if (ci < 0 && op.loc.implied) { setOp(i, 'ok', '범위 사이의 가지번호 — 대비표에 없어 이미 없는 조문으로 봄'); return; }
      if (ci < 0) { setOp(i, 'error', '대비표에 삭제 표시 없음'); add('error', `개정문은 ${locKey(op.loc)}을(를) 삭제하는데 대비표에 <삭 제> 표시가 없습니다`, { ops: [i] }); return; }
      claimed.add(ci);
      setOp(i, 'ok', '삭제 표시 일치');
    } else if (op.type === 'move' && levelOf(op.loc) === 'jo' && (!op.part || op.part === '제목 외의 부분') && op.to?.hang === 1 && !op.to.ho && sameJo(op.to, op.loc)) {
      // “제3조를 제1항으로 하고, 같은 조에 제2항을 …” — 항이 없던 조의 본문이 제1항이 된다. 대비표 개정안은 그 본문 앞에 “①”
      let ci = changes.findIndex((c) => (c.kind === 'insert' || c.kind === 'modify') && c.loc && locKey(c.loc) === locKey(op.to));
      // 관행 꼴 “제6조(사업) ① ------.” + “1. (현행과 같음)”을 한 칸에 쓰면 ① 대시 줄이 현행 제1호와 줄 짝이 되어 ① 변경이 따로 잡히지 않는다
      //   — 개정안 칸에 그 조의 ①이 있는 행을 찾아 같은 방법으로 대조한다
      const isTo = (u) => u?.level === 'hang' && !u.range && locKey(u.loc) === locKey(op.to);
      const toRow = ci < 0 ? table.rows.find((r) => (r.pairs ?? []).some((p) => isTo(p.n))) : null;
      if (ci < 0 && !toRow) { setOp(i, 'error', '대비표에 제1항 표시(①) 없음'); add('error', `개정문은 ${locKey(op.loc)}을(를) 제1항으로 하는데 대비표 개정안에 “①” 표시가 없습니다`, { ops: [i] }); return; }
      if (ci >= 0) claimed.add(ci); else ci = undefined;
      const J = locKey(op.loc);
      const chg = ci != null ? changes[ci] : { newUnit: toRow.pairs.find((p) => isTo(p.n)).n };
      const inRow = (r) => (ci != null ? r.changes?.includes(chg) : r === toRow);
      const rowPairs = table.rows.flatMap((r) => (inRow(r) ? r.pairs ?? [] : []));
      const problems = [];
      // ① 글 = 현행 조 본문(번호만 붙음). 같은 조의 본문 문구 개정 지시가 있으면 1)에서 그 지시를 적용한 글과 이미 대조했다
      if (!inlineGroups.has(J)) {
        const oldU = chg.oldUnit?.level === 'jo' ? chg.oldUnit : rowPairs.find((p) => p.o?.level === 'jo' && sameJo(p.o.loc, op.loc))?.o;
        const newU = chg.newUnit;
        if (oldU?.kind === 'text' && newU && (newU.kind === 'text' || newU.kind === 'dash')) {
          if (newU.kind === 'dash') {
            const r = matchDashPattern(oldU.text, newU.text);
            if (!r.ok) problems.push({ msg: `대비표 ①의 “${r.missing}”${iGa(r.missing)} 현행 본문에 없습니다`, diff: diffChars(compact(oldU.text), compact(newU.text.replace(/[-－‐‑–—―─]{3,}/g, '…'))) });
          } else if (cq(oldU.text) !== cq(newU.text)) problems.push({ msg: '대비표 ①의 글이 현행 본문과 다릅니다', diff: diffChars(oldU.text, newU.text) });
        }
      }
      // 호가 있던 조: 현행 “제3조제1호”가 개정안 “제3조제1항제1호”로 내려간다 — 번호만 옮긴 것이므로 같은 행의 호·목을 번호끼리 짝지어 본다
      const subKey = (l) => `${l.ho}.${l.hoSub || 0}.${l.mok || 0}`;
      //   호 범위(“1. ∼ 2. (현행 제1호 및 제2호와 같음)”·“1. ∼ 2. (생  략)”)는 번호마다 “같음”으로 편다 — 범위가 가리키는 현행 번호가 제자리일 때만
      const sameRange = (ref, [a, b]) => {
        const ns = [...String(ref ?? '').matchAll(/제(\d+)호/g)].map((m) => +m[1]);
        return !/항|조/.test(ref) && ns.length >= 2 && ns[0] === a && ns.at(-1) === b;
      };
      const spread = (u) => {
        if (!u.range) return [u];
        if (u.level !== 'ho' || !(u.kind === 'same' || (u.kind === 'moved' && sameRange(u.ref, u.range)))) return [];
        return Array.from({ length: u.range[1] - u.range[0] + 1 }, (_, k) => ({ ...u, kind: 'same', range: undefined, loc: { ...u.loc, ho: u.range[0] + k, hoSub: 0, mok: 0 } }));
      };
      const oldSubs = rowPairs.map((p) => p.o).filter((u) => u && (u.level === 'ho' || u.level === 'mok') && sameJo(u.loc, op.loc) && !u.loc.hang).flatMap(spread);
      const newSubs = rowPairs.map((p) => p.n).filter((u) => u && (u.level === 'ho' || u.level === 'mok') && sameJo(u.loc, op.loc) && u.loc.hang === 1).flatMap(spread);
      if (oldSubs.length && newSubs.length && !inlineGroups.has(J) && ![...inlineGroups.keys()].some((k) => k.startsWith(J + '제'))) {
        const olds = new Map(oldSubs.map((u) => [subKey(u.loc), u]));
        const news = new Map(newSubs.map((u) => [subKey(u.loc), u]));
        const subOk = [...olds.keys()].every((key) => news.has(key)) && [...news.keys()].every((key) => olds.has(key));
        if (subOk) {
          for (const [key, o] of olds) {
            const n = news.get(key);
            const where = locKey({ ...n.loc });
            if (n.kind === 'same' || n.kind === 'empty') continue;
            if (n.kind === 'dash') { const r = matchDashPattern(o.text, n.text); if (!r.ok) problems.push({ msg: `대비표 ${where}의 “${r.missing}”${iGa(r.missing)} 현행 ${locKey(o.loc)}에 없습니다` }); }
            else if (o.kind === 'text' && n.kind === 'text' && cq(o.text) !== cq(n.text)) problems.push({ msg: `대비표 ${where}의 글이 현행 ${locKey(o.loc)}${/(?:조|호|[2459])$/.test(locKey(o.loc)) ? '와' : '과'} 다릅니다`, diff: diffChars(o.text, n.text) });
          }
          // 같은 행에서 호가 내려가며 생긴 변경(번호 이동·문구 변경·신설 표시)은 이 지시 몫
          const inSub = (l) => l && sameJo(l, op.loc) && (l.ho > 0 || l.mok > 0) && (l.hang === 0 || l.hang === 1);
          const rowChanges = table.rows.filter(inRow).flatMap((r) => r.changes ?? []);
          changes.forEach((c, k) => { if (rowChanges.includes(c) && c.kind !== 'title' && (inSub(c.loc) || inSub(c.from))) claimed.add(k); });
        }
      }
      if (problems.length) {
        setOp(i, 'error', problems[0].msg);
        for (const p of problems) add('error', `${J}: 개정문은 ${J}${/(?:조|[2459])$/.test(J) ? '를' : '을'} 제1항으로만 하는데 ${p.msg}`, { ops: [i], change: ci, ...(p.diff ? { diff: p.diff, diffLabels: ['현행', '대비표'] } : {}) });
        return;
      }
      setOp(i, 'ok', '조 본문을 제1항으로 — 대비표 ① 일치');
    } else if (op.type === 'move') {
      // “제3항을 제4항으로 하고, 제4항(종전의 제3항)제2호를 제4호로” — 대비표는 옮기기 전 항(제3항제2호)을 현행 자리로 둔다(2026. 12. 22.)
      const was = op.loc.ho && op.loc.hang ? ops.slice(0, i).find((m) => m.type === 'move' && !m.part && levelOf(m.loc) === 'hang' && sameJo(m.loc, op.loc) && m.to?.hang === op.loc.hang)?.loc : null;
      const froms = new Set([locKey(op.loc), ...(was ? [locKey({ ...op.loc, hang: was.hang })] : [])]);
      const ci = changes.findIndex((c) => c.kind === 'move' && froms.has(locKey(c.from)) && locKey(c.to) === locKey(op.to) && (c.fromPart ?? null) === (op.part ?? null));
      if (ci < 0) { setOp(i, 'error', '대비표에 대응하는 번호 이동 없음'); add('error', `개정문은 ${locKey(op.loc)}${op.part ? ' ' + op.part : ''}을(를) ${locKey(op.to)}(으)로 옮기는데 대비표에 “(현행 …와 같음)” 표시가 없습니다`, { ops: [i] }); return; }
      claimed.add(ci);
      // 항이 옮겨지면 그 아래 호ㆍ목은 번호가 그대로 딸려 간다 — 대비표에서 같은 행에 놓여 생긴 이동은 이 지시 몫(2026. 12. 22.)
      if (levelOf(op.loc) === 'hang' && !op.part) changes.forEach((c, k) => {
        if (c.kind === 'move' && c.implicit && locKey({ ...c.from, hang: op.to.hang }) === locKey(c.to) && c.from.hang === op.loc.hang && sameJo(c.from, op.loc) && sameJo(c.to, op.to)) claimed.add(k);
      });
      setOp(i, 'ok', '번호 이동 일치');
    } else if (op.type === 'rename' || op.type === 'heading') {
      // 대비표의 제명 행·장 머리 행과는 3-2)에서 짝짓는다
    } else if (op.type === 'unknown' && /^부칙 개정 지시/.test(op.why ?? '')) {
      // 부칙 개정 지시는 4)에서 대비표 부칙 조와 대조한 뒤에 정한다 — 대조하지 못했을 때만 “대조하지 않음”·“해석하지 못함”
    } else if (op.type === 'unknown') {
      setOp(i, 'warn', op.why);
      add('warn', '해석하지 못한 개정 지시가 있습니다', { ops: [i], detail: op.text });
    }
  });

  function compareBody(i, op, units, cis) {
    // 같은 줄에서 나온 조 머리 + 첫 항은 한 줄로 합쳐 비교한다
    const got = units.map(unitDisplay).join(' ');
    const want = op.body.join(' ');
    if (!want.trim()) {
      setOp(i, 'warn', '개정문에 신설 본문이 없음');
      // “제4조제1항 및 제2항을 각각 다음과 같이 한다.” 아래 본문에 이 곳의 글이 빠짐 — 의견에 오르게 issue로 남긴다
      const each = ops.filter((o) => o.text === op.text && (o.type === 'insert' || o.type === 'rewrite'));
      if (each.length > 1) add('error', `${locKey(op.loc)}: 개정문 본문에 이 곳의 글이 없습니다 — “각각 다음과 같이” 지시의 본문에 빠진 단위가 있습니다`, { ops: [i], change: cis[0], detail: op.text });
      return;
    }
    if (compact(got) === compact(want)) { setOp(i, 'ok', '신설 본문 = 대비표 개정안'); return; }
    setOp(i, 'error', '신설 본문과 대비표 문구가 다름');
    add('error', `${locKey(op.loc)}${op.part ? ' ' + op.part : ''}: 개정문 본문과 대비표 개정안 문구가 다릅니다`, { ops: [i], change: cis[0], diff: diffChars(normSpace(want), normSpace(got)), diffLabels: ['개정문', '대비표'],
      // 줄 단위 짝 — 검토의견서에 “어느 항·호가 어떻게 다른지”를 쓰는 데 쓴다. 한 원문 줄에서 나온 단위(조 머리 + 첫 항)는 한 줄로 합친다
      lines: { want: op.body, got: groupByRaw(units).map((g) => g.map(unitDisplay).join(' ')), base: op.loc } });
  }

  /**
   * 항·호를 “다음과 같이 한다”로 고쳐 쓰면 그 항·호에 딸린 호·목도 새 글로 바뀐다(법령 입안 기준).
   * 개정문 본문에 호·목 줄이 있거나 대비표에 그 아래 행이 있으면 항·호·목 단위로 짝지어 대조한다:
   *   - 대비표의 그 아래 변경(문구 변경·신설·삭제)은 이 지시 몫
   *   - 대비표 개정안의 호·목 번호와 본문의 호·목 번호가 같아야 함(삭제 행은 본문에 없어야 함)
   *   - 글 전체를 적은 행(대시 없음)은 본문의 같은 번호 글과 글자까지 같아야 함
   *   - 대시가 있는 행은 대시 사이 글자가 본문의 같은 번호 글에 차례로 있어야 함
   *   - “(현행과 같음)”은 본문에 같은 번호가 있을 때만 — 없으면 없어질 옛 호·목이 남은 것.
   *     현행 칸에 글이 있으면 본문의 그 글이 현행 글과 같아야 함
   * 대조할 것이 없으면(본문 한 줄, 대비표에 아래 행 없음) false — 예전 방식 그대로.
   */
  function rewriteWithSubs(i, op) {
    if (op.part || !(op.loc.hang || op.loc.ho) || op.loc.mok) return false;
    const k = locKey(op.loc);
    const under = (loc) => loc && locKey(loc) !== k && within(loc, op.loc);
    // 개정안 칸의 <삭  제>에는 번호가 없다 — 위치는 같은 행 현행 칸의 것
    const news = table.rows.flatMap((r) => r.pairs ?? []).filter((p) => p.n)
      .map((p) => ({ o: p.o, n: p.n.kind === 'deleted' && p.o ? { ...p.n, loc: p.o.loc, level: p.o.level, range: p.o.range } : p.n }))
      .filter(({ n }) => locKey(n.loc) === k || under(n.loc));
    const below = news.filter(({ n }) => under(n.loc));
    // 본문 줄을 항·호·목 단위로 — 번호 없는 줄은 앞 단위에 이어 붙인다
    const bodyText = new Map([[k, stripLead(op.body[0] ?? '')]]);
    const bodyKeys = [];
    let lastHo = op.loc, cur = k;
    for (const line of op.body.slice(1)) {
      const s = line.trim();
      let m;
      if (op.loc.hang && !op.loc.ho && (m = s.match(/^(\d+)(?:의(\d+))?\.(?!\d)/))) { lastHo = { ...op.loc, ho: +m[1], hoSub: +(m[2] || 0), mok: 0 }; cur = locKey(lastHo); bodyKeys.push(cur); bodyText.set(cur, stripLead(s)); }
      else if ((m = s.match(/^([가나다라마바사아자차카타파하])\.\s/))) { cur = locKey({ ...lastHo, mok: '가나다라마바사아자차카타파하'.indexOf(m[1]) + 1 }); bodyKeys.push(cur); bodyText.set(cur, stripLead(s)); }
      else bodyText.set(cur, `${bodyText.get(cur) ?? ''} ${s}`.trim());
    }
    if (!below.length && !bodyKeys.length) return false;
    const subs = changes.map((c, ci) => ({ c, ci })).filter(({ c }) => c.kind !== 'orphan-old' && c.loc && (locKey(c.loc) === k || under(c.loc)));
    subs.forEach(({ ci }) => claimed.add(ci));
    const problems = [], warns = [], qwarns = []; // qwarns: 따옴표 종류만 다름(자구) — 대조 결과는 그대로 두고 경고만
    const inBody = new Set([k, ...bodyKeys]);
    // 범위 표시(“1. ∼ 3. (현행과 같음)”)는 번호마다
    const keysOf = (n) => {
      if (!n.range) return [locKey(n.loc)];
      const lv = n.level === 'ho' ? 'ho' : n.level === 'mok' ? 'mok' : null;
      return lv ? Array.from({ length: n.range[1] - n.range[0] + 1 }, (_, x) => locKey({ ...n.loc, [lv]: n.range[0] + x, ...(lv === 'ho' ? { hoSub: 0 } : {}) })) : [locKey(n.loc)];
    };
    const tableKeys = new Set();
    const left = []; // 고쳐 쓴 본문에 없는데 “현행과 같음”으로 남은 옛 호·목
    for (const { o, n } of news) {
      // 범위 행(“1. ∼ 3. (현행과 같음)”)인데 현행 칸도 생략(“(생  략)”)이면 본문 호·목 글이 현행과 같은지 볼 수 없다 — 본문에 다 있을 때 한 번만 경고
      const ks = keysOf(n);
      if (n.kind === 'same' && n.range && !(o && o.kind === 'text' && !o.range) && ks.every((key) => inBody.has(key))) {
        ks.forEach((key) => tableKeys.add(key));
        warns.push(`대비표 개정안은 ${ks.length > 1 ? `${ks[0]} ∼ ${ks.at(-1)}` : ks[0]}을(를) “현행과 같음”으로 두었으나 현행 글이 생략되어 개정문 본문과 같은지 확인할 수 없습니다`);
        continue;
      }
      for (const key of ks) {
        const got = bodyText.get(key);
        if (n.kind === 'same') {
          tableKeys.add(key);
          if (!inBody.has(key)) { left.push(key); continue; }
          if (o && o.kind === 'text' && !o.range && !n.range) {
            if (cq(got) !== cq(o.text)) problems.push(`대비표는 ${key}을(를) “현행과 같음”으로 두었으나 개정문 본문의 글(“${got}”)이 현행(“${o.text}”)과 다릅니다`);
          } else if (key === k) warns.push(`대비표 개정안은 ${k}을(를) “현행과 같음”으로 두었으나 현행 글이 생략되어 개정문 본문과 같은지 확인할 수 없습니다`);
        } else if (n.kind === 'deleted') {
          if (key !== k && inBody.has(key)) problems.push(`대비표는 ${key}을(를) 삭제하는데 개정문 본문에는 있습니다`);
        } else if (n.kind === 'text' || n.kind === 'dash') {
          tableKeys.add(key);
          if (!inBody.has(key)) { problems.push(`대비표 개정안의 ${key}이(가) 개정문 본문에 없습니다`); continue; }
          if (n.range) continue;
          if (n.kind === 'dash') {
            const r = matchDashPattern(got, n.text);
            if (!r.ok) problems.push(`대비표 개정안의 “${r.missing}”${iGa(r.missing)} 개정문 본문 ${key}에 없습니다`);
            else if (!quotesMatch(got, n.text, true)) qwarns.push(`${key}의 ${QUOTE_WARN}`);
          } else if (cq(got) !== cq(n.text)) problems.push(`개정문 본문 ${key}의 글(“${got}”)이 대비표 개정안(“${unitDisplay(n)}”)과 다릅니다`);
          else if (!quotesMatch(got, n.text, false)) qwarns.push(`${key}의 ${QUOTE_WARN}`);
        }
      }
    }
    if (left.length) problems.unshift(`대비표에 ${left.length > 1 ? `${left[0]} ∼ ${left.at(-1)}` : left[0]}이(가) “현행과 같음”으로 남아 있으나 고쳐 쓴 본문에는 없습니다 — 항·호를 다음과 같이 고쳐 쓰면 딸린 호·목도 새 글로 바뀝니다`);
    for (const key of bodyKeys) if (!tableKeys.has(key)) problems.push(`개정문 본문의 ${key}이(가) 대비표 개정안에 없습니다`);
    if (!news.some(({ n }) => locKey(n.loc) === k)) problems.push(`대비표에 ${k}의 개정안 행이 없습니다`);
    for (const w of qwarns) add('warn', `${k}: ${w}`, { ops: [i], change: subs[0]?.ci });
    if (!problems.length) {
      if (warns.length) { setOp(i, 'warn', warns[0]); for (const w of warns) add('warn', `${k}: ${w}`, { ops: [i], change: subs[0]?.ci }); return true; }
      setOp(i, 'ok', '본문(딸린 호·목 포함)이 대비표 개정안과 일치');
      return true;
    }
    setOp(i, 'error', problems[0]);
    for (const p of [...new Set(problems)]) add('error', `${k}: ${p}`, { ops: [i], change: subs[0]?.ci });
    for (const w of warns) add('warn', `${k}: ${w}`, { ops: [i], change: subs[0]?.ci });
    return true;
  }

  function groupByRaw(units) {
    const out = [];
    for (const u of units) { if (out.at(-1)?.[0].raw === u.raw) out.at(-1).push(u); else out.push([u]); }
    return out;
  }

  // 3-2) 장·절 머리 행·제명 행 — 장·절 신설·삭제·전부개정, 장·절 제목 개정, 제명 개정 지시에 짝지어 대조한다
  //   대비표의 장·절 머리 행(“제3장의2 소규모공연”, “제3절 보칙 / <삭 제>”, “제2장 공연장 / 제2장 공연장 등”)과
  //   첫머리의 제명 행(“공연법 / 공연예술법”)은 조문 위치가 없는 행이라 위의 짝짓기에 걸리지 않는다
  const headOf = (u) => (u && u.raw ? u.raw.split('\n')[0].trim() : '');
  const CH_LINE = /^(제\d+(?:편|장|절|관)(?:의\d+)?)(?:\s+(.*))?$/;
  // 머리 행마다 어느 장 아래인지 — “제3절”은 장마다 있으므로 “제1장제3절”·“제2장제3절”로 가른다
  //   (대비표에 장 머리 행이 없으면 절 번호만으로)
  const fullHead = new Map(); // 단위 → 장까지 붙인 이름
  {
    let jang = null;
    for (const r of table.rows) {
      if (r.docHeader) { jang = null; continue; }
      for (const p of r.pairs ?? []) {
        for (const u of [p.o, p.n]) {
          const lb = CH_LINE.exec(headOf(u))?.[1];
          if (!lb) continue;
          if (/장/.test(lb)) { jang = lb; fullHead.set(u, lb); } else fullHead.set(u, /절|관/.test(lb) && jang ? jang + lb : lb);
        }
      }
    }
  }
  const headName = (c) => [c.oldUnit, c.newUnit].map((u) => fullHead.get(u)).find(Boolean);
  // label: 지시의 장·절(“제2장제3절”, “제2장”, 장 없이 “제3절”)
  // 지시가 가리키는 장의 머리 행이 대비표에 없으면(생략됨·앞 조와 같은 칸) 그 장의 절은 앞서 본 다른 장에 붙어 읽힌다 — 그때는 번호만으로 짝짓는다
  //   (장 머리 행이 대비표에 있으면 장까지 맞아야 함 — 다른 장의 같은 번호 절을 섞지 않는다)
  const jangsInTable = new Set([...fullHead.values()].filter((n) => /^제\d+장(?:의\d+)?$/.test(n)));
  const headChanges = (label) => {
    const short = label.match(/제\d+(?:편|장|절|관)(?:의\d+)?$/)[0];
    const jang = label.match(/^제\d+장(?:의\d+)?/)?.[0];
    const byNumber = !!jang && jang !== label && !jangsInTable.has(jang);
    const hits = changes.map((c, ci) => ({ c, ci })).filter(({ c, ci }) => !claimed.has(ci)
      && [c.oldUnit, c.newUnit].some((u) => {
        if (CH_LINE.exec(headOf(u))?.[1] !== short) return false;
        const full = fullHead.get(u) ?? short;
        // 지시에 장이 있고 대비표 머리 행에도 장이 붙었으면 장까지 같아야 함 — 한쪽이라도 장이 없으면 번호만으로
        return full === label || full === short || label === short || byNumber;
      }));
    hits.forEach((h) => { h.exact = headName(h.c) === label; });
    return hits;
  };
  // 장까지 맞는 머리 행이 있으면 그것만. 번호만 맞는 머리 행이 여럿이면(대비표에 장 머리 행이 없음) 지시와 맞는 것 하나만 — 나머지는 짝 없는 변경으로 남긴다
  const narrow = (hits, fits) => {
    if (hits.some((h) => h.exact)) return hits.filter((h) => h.exact);
    if (hits.length < 2) return hits;
    return [hits.find((h) => fits(h.c)) ?? hits[0]];
  };
  const insOf = (i) => amend.instructions?.find((ins) => ins.opIndexes.includes(i));
  const chapterDone = new Set();
  ops.forEach((op, i) => {
    if (op.chapter && !chapterDone.has(op.text)) {
      chapterDone.add(op.text);
      const label = op.chapter.match(/제\d+(?:편|장|절|관)(?:의\d+)?$/)[0];
      const want0 = insOf(i)?.body.find((l) => CH_LINE.exec(l.trim())?.[1] === label);
      const hits = narrow(headChanges(op.chapter), (c) => (op.type === 'delete' ? c.newUnit?.kind === 'deleted' : !want0 || compact(want0) === compact(headOf(c.newUnit))));
      if (!hits.length) return; // 대비표에 머리 행이 없는 꼴 — 조 대조만으로 끝(전과 같음)
      hits.forEach(({ ci }) => claimed.add(ci));
      // 장을 통째로 신설·삭제·고쳐 쓰면 그 장 아래 절·관 머리 행도 이 지시 몫
      if (/장(?:의\d+)?$/.test(op.chapter)) changes.forEach((c2, k) => { const nm = headName(c2); if (!claimed.has(k) && nm && nm !== op.chapter && nm.startsWith(op.chapter) && /^제\d+(?:절|관)/.test(nm.slice(op.chapter.length))) claimed.add(k); });
      const idxs = ops.map((o, k) => (o.text === op.text && o.chapter ? k : -1)).filter((k) => k >= 0);
      const { c, ci } = hits[0];
      if (op.type === 'delete') {
        if (c.newUnit?.kind === 'deleted') return;
        idxs.forEach((k) => setOp(k, 'error', `대비표의 ${label} 머리 행에 <삭 제> 표시 없음`));
        add('error', `${label}: 개정문은 ${op.chapter}을(를) 삭제하는데 대비표의 머리 행에 <삭 제> 표시가 없습니다`, { ops: idxs, change: ci, detail: describeChange(c) });
        return;
      }
      // 신설·전부개정: 개정문 본문의 장·절 머리 줄과 대비표 개정안의 머리 행이 같아야 함
      const want = insOf(i)?.body.find((l) => CH_LINE.exec(l.trim())?.[1] === label);
      const got = headOf(c.newUnit);
      if (want && compact(want) !== compact(got)) {
        idxs.forEach((k) => setOp(k, 'error', `${label} 머리 줄이 대비표와 다름`));
        add('error', `${label}: 개정문의 장·절 머리 줄과 대비표 개정안의 머리 행이 다릅니다`, { ops: idxs, change: ci, diff: diffChars(normSpace(want), normSpace(got)), diffLabels: ['개정문', '대비표'] });
      }
    } else if (op.type === 'heading') {
      const label = op.unit.match(/제\d+(?:편|장|절|관)(?:의\d+)?$/)[0];
      const titleFits = (c) => {
        let t = CH_LINE.exec(headOf(c.oldUnit))?.[2] ?? '';
        if (op.to != null) t = op.to;
        for (const [a, b] of op.pairs) t = replaceLoose(t, a, b) ?? '\u0000';
        return t !== '\u0000' && cq(t) === cq(CH_LINE.exec(headOf(c.newUnit))?.[2] ?? '');
      };
      const hits = narrow(headChanges(op.unit).filter(({ c }) => c.oldUnit && c.newUnit), titleFits);
      if (!hits.length) {
        // 번호만 같은 다른 장의 머리 행은 바뀌었는데 지시한 장의 머리 행 변경이 없으면 — 대조 대상이 없는 것이 아니라 불일치
        const others = changes.filter((c, k) => !claimed.has(k) && c.oldUnit && c.newUnit && [c.oldUnit, c.newUnit].some((u) => CH_LINE.exec(headOf(u))?.[1] === label));
        if (others.length) {
          setOp(i, 'error', `대비표에 ${op.unit} 머리 행 없음`);
          add('error', `${op.unit}: 개정문은 제목을 바꾸는데 대비표에 해당 머리 행이 없습니다 — 번호만 같은 다른 머리 행(${others.map((c) => headName(c) ?? label).join(', ')})만 바뀌었습니다`, { ops: [i] });
          return;
        }
        setOp(i, 'unverifiable', '장·절 제목 개정 — 조문 대조 대상 아님');
        return;
      }
      const { c, ci } = hits[0];
      claimed.add(ci);
      const from = CH_LINE.exec(headOf(c.oldUnit))?.[2] ?? '', to = CH_LINE.exec(headOf(c.newUnit))?.[2] ?? '';
      let applied = op.to ?? from;
      for (const [a, b] of op.pairs) applied = replaceLoose(applied, a, b) ?? '\u0000';
      if (applied !== '\u0000' && cq(applied) === cq(to)) setOp(i, 'ok', '장·절 제목 일치');
      else { setOp(i, 'error', '장·절 제목 불일치'); add('error', `${op.unit}의 제목이 개정문과 대비표에서 다릅니다`, { ops: [i], change: ci, diff: diffChars(`${from} → ${applied === '\u0000' ? '?' : applied}`, `${from} → ${to}`), diffLabels: ['개정문', '대비표'] }); }
    } else if (op.type === 'rename') {
      const unq = (x) => String(x ?? '').trim().replace(/^「(.*)」$/, '$1'); // 제명을 낫표째 따온 개정문
      const pairs = op.pairs.map(([a, b]) => [unq(a), unq(b)]);
      // 제명 행: 조문 앞(조 위치 없음)의 문구 변경 행 가운데 바꿀 제명이 든 것
      const ci = changes.findIndex((c, k) => !claimed.has(k) && c.kind === 'modify' && c.loc && !c.loc.jo && !c.loc.doc
        && c.oldUnit?.kind === 'text' && c.newUnit && !CH_LINE.test(headOf(c.oldUnit)) && pairs.some(([a]) => replaceLoose(c.oldUnit.text, a, '') != null));
      if (ci < 0) {
        // 제명 행이 있는데 바뀌지 않았거나(띄어쓰기까지 견준다), 조문 행만 있고 제명 행이 없는 것(2026. 12. 23.)
        const row = (table.rows ?? []).flatMap((r) => r.pairs ?? []).find((p) => p.o && !p.o.loc?.jo && !p.o.loc?.doc && p.o.kind === 'text' && p.n?.kind === 'text' && pairs.some(([a]) => replaceLoose(p.o.text, a, '') != null));
        if (row) {
          const want = pairs.reduce((t, [a, b]) => replaceLoose(t, a, b) ?? t, row.o.text);
          if (normSpace(want) === normSpace(row.n.text)) { setOp(i, 'ok', '제명 일치(띄어쓰기)'); return; }
          setOp(i, 'error', '제명 변경이 대비표에 없음'); add('error', '제명이 개정문과 대비표에서 다릅니다', { ops: [i], diff: diffChars(want, row.n.text), diffLabels: ['개정문', '대비표'] }); return;
        }
        if (changes.length) { setOp(i, 'unverifiable', '제명 개정 — 대비표에 제명 행 없음'); add('warn', '개정문은 제명을 고치는데 대비표에 제명 행이 없습니다', { ops: [i], detail: op.text }); return; } setOp(i, 'unverifiable', '제명 개정 — 조문 대조 대상 아님'); return; }
      claimed.add(ci);
      const c = changes[ci];
      let applied = c.oldUnit.text;
      for (const [a, b] of pairs) applied = replaceLoose(applied, a, b) ?? applied;
      if (c.newUnit.kind === 'dash' ? matchDashPattern(applied, c.newUnit.text).ok : cq(applied) === cq(c.newUnit.text)) setOp(i, 'ok', '제명 일치');
      else { setOp(i, 'error', '제명 불일치'); add('error', '제명이 개정문과 대비표에서 다릅니다', { ops: [i], change: ci, diff: diffChars(applied, c.newUnit.text), diffLabels: ['개정문', '대비표'] }); }
    }
  });

  // 4) 짝 없는 대비표 변경
  // 개정문이 삭제한 조·항·호 아래의 단위(대비표에 호마다 <삭 제>, 조 삭제 행의 현행 항·호)는 그 삭제에 들어 있다
  // (장·절 머리 행의 <삭 제>는 앞 조 위치에 붙어 읽히므로 조 삭제로 보지 않는다)
  const deletedByOp = changes.filter((c, ci) => claimed.has(ci) && c.kind === 'delete' && c.loc && !headName(c)).map((c) => c.loc);
  const seq = (l) => (l.ho ? [l.ho, l.hoSub || 0] : [l.jo, l.joSub || 0]);
  const upto = (x, y) => { const [a, b] = [seq(x), seq(y)]; return a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]); };
  const inDeletedRange = (loc) => ops.some((o) => o.type === 'delete' && (o.ranges ?? []).some(([a, b]) => levelOf(a) === levelOf(loc) && ['jo', 'ho'].includes(levelOf(loc))
    && (levelOf(loc) === 'jo' || (sameJo(a, loc) && (a.hang || 0) === (loc.hang || 0))) && upto(a, loc) && upto(loc, b)));
  const underDeleted = (c) => (c.kind === 'delete' || c.kind === 'orphan-old') && c.loc && deletedByOp.some((p) => locKey(p) !== locKey(c.loc) && within(c.loc, p));
  // 부칙 개정 지시가 가리키는 부칙 조 — “법률 제12345호 … 부칙 제2조 중 “A”를 “B”로 한다.”
  const addenda = ops.map((o, i) => ({ o, i })).filter(({ o }) => o.type === 'unknown' && /^부칙 개정 지시/.test(o.why ?? '')).map(({ o, i }) => {
    const m = o.text.match(/^(.*?)부\s*칙\s*(?:\([^()]*\)\s*)?(제\d+[조항].*)$/);
    const no = m?.[1].match(/제\s*(\d+)\s*호/)?.[1] ?? null;
    let sub = [];
    // 조 없는 부칙의 항(“부칙 제2항 중 …”)은 조를 붙여 읽고 다시 뗀다
    const bare = /^제\d+항/.test(m?.[2] ?? '');
    try { if (m) sub = parseInstruction((bare ? '제1조' : '') + m[2]).ops; } catch { sub = []; }
    if (bare) sub = sub.map((s) => (s.loc ? { ...s, loc: { ...s.loc, jo: 0 } } : s));
    return { i, no, sub };
  });
  const addendaFor = (c) => {
    const no = c.loc.doc.match(/제\s*(\d+)\s*호/)?.[1] ?? null;
    const bare = { ...c.loc, doc: null };
    // 조를 읽지 못한 부칙 지시(“부칙 중 …” 등)는 전처럼 그 부칙 전체를 몫으로
    return addenda.filter((a) => (!a.no || !no || a.no === no) && (!a.sub.some((s) => s.loc) || a.sub.some((s) => s.loc && sameJo(s.loc, bare))));
  };
  const addendaDone = new Set(); // 대비표 부칙 조와 글자로 대조한 부칙 개정 지시
  changes.forEach((c, ci) => {
    if (claimed.has(ci)) return;
    if (underDeleted(c)) return;
    // “제5조부터 제6조까지를 각각 삭제한다.” — 사이의 가지번호 조(제5조의2)ㆍ호도 그 범위에 들어 있다(2026. 12. 22.)
    if (c.kind === 'delete' && c.loc && !headName(c) && inDeletedRange(c.loc)) return;
    // 별표·서식 행(조문 위치 없음)은 개정문의 별표·서식 지시 몫 — 첨부라 글자로는 대조하지 않는다
    if (/^별(?:표|지)/.test(c.loc?.doc ?? '') && ops.some((o) => o.type === 'annex')) return;
    // 부칙 머리 행 아래의 조(부칙 조) — 부칙 개정 지시가 가리키는 조만 그 지시 몫. 문구 개정(“… 중 “A”를 “B”로”)이면 적용해 대조,
    //   다른 꼴은 대조하지 않는다(부칙은 대조하지 않는다고 이미 경고함). 지시가 가리키지 않는 조는 아래에서 “대비표에만 있는 변경”
    if (/^부칙/.test(c.loc?.doc ?? '') && addenda.length) {
      const mine = addendaFor(c);
      if (mine.length) {
        const bare = locKey({ ...c.loc, doc: null });
        const reps = mine.flatMap((a) => a.sub.filter((s) => s.type === 'replace' && s.part !== '제목' && locKey(s.loc) === bare).map((s) => ({ a, s })));
        const other = mine.some((a) => a.sub.some((s) => !(s.type === 'replace' && s.part !== '제목' && locKey(s.loc) === bare) && s.loc && sameJo(s.loc, { ...c.loc, doc: null })));
        if (!reps.length || other || mine.some((a) => !a.sub.some((s) => s.loc)) || c.kind !== 'modify' || c.oldUnit?.kind !== 'text' || !['text', 'dash'].includes(c.newUnit?.kind)) return;
        let applied = c.oldUnit.text, miss = null;
        for (const { s } of reps) for (const [a, b] of s.pairs) { const r = replaceLoose(applied, a, b); if (r == null) miss = miss ?? a; else applied = r; }
        const ok = !miss && (c.newUnit.kind === 'dash' ? matchDashPattern(applied, c.newUnit.text).ok : cq(applied) === cq(c.newUnit.text));
        const idxs = [...new Set(reps.map(({ a }) => a.i))];
        idxs.forEach((k) => addendaDone.add(k));
        if (ok) { idxs.forEach((k) => setOp(k, 'ok', `부칙 개정 지시 — 대비표 ${locKey(c.loc)}${withWa(locKey(c.loc))} 문구 일치`)); return; }
        idxs.forEach((k) => setOp(k, 'error', `부칙 개정 지시 — 대비표 ${locKey(c.loc)}${withWa(locKey(c.loc))} 다름`));
        add('error', `${locKey(c.loc)}: 부칙 개정 지시를 적용한 결과가 대비표 개정안과 다릅니다`, { ops: idxs, change: ci, ...(miss ? { detail: `찾는 문구: “${miss}”`, context: c.oldUnit.text } : { diff: diffChars(applied, c.newUnit.text.replace(/[-－‐‑–—―─]{3,}/g, '…')) }) });
        return;
      }
    }
    if (c.kind === 'orphan-old') { add('warn', `대비표 행의 현행·개정안 짝이 맞지 않습니다 (${locKey(c.loc)})`, { change: ci, detail: c.oldUnit.raw }); return; }
    // 항이 없던 조에 제2항을 신설하면 기존 본문이 제1항이 된다 — 개정문에 “제N조를 제1항으로 하고”가 있어야 한다(법제처 입안 기준).
    // 그 지시 없이 대비표에만 “①”이 붙어 있으면 빠진 지시로 드러낸다
    if (c.kind === 'insert' && c.loc?.hang === 1 && !c.loc.ho && ops.some((o) => o.type === 'insert' && sameJo(o.loc, c.loc) && o.loc.hang === 2 && !o.loc.ho)) {
      const J = locKey({ ...c.loc, hang: 0 });
      add('error', `${J}: 항이 없던 조에 제2항을 신설하는데 개정문에 “${J} 제목 외의 부분을 제1항으로 하고”가 없습니다 — 대비표는 현행 본문을 ①로 둡니다`, { change: ci, detail: describeChange(c) });
      return;
    }
    // 장·절 머리 행은 앞 조 위치에 붙어 읽힌다 — 어느 머리 행인지로 적는다
    const hn = headName(c);
    const detail = hn ? `${hn} 머리 행: ${headOf(c.oldUnit) || '(없음)'} → ${c.newUnit?.kind === 'deleted' ? '<삭 제>' : headOf(c.newUnit) || '(없음)'}` : describeChange(c);
    add('error', `대비표에만 있는 변경입니다 — 개정문에 대응 지시가 없습니다`, { change: ci, detail });
  });
  // 대조하지 못한 부칙 개정 지시 — 전처럼 직접 확인하라고 알린다
  for (const { i } of addenda) {
    if (addendaDone.has(i)) continue;
    setOp(i, 'warn', ops[i].why);
    add('warn', '해석하지 못한 개정 지시가 있습니다', { ops: [i], detail: ops[i].text });
  }

  // 5) 문구 점검
  lint(ops, changes, add);

  ops.forEach((_, i) => { if (opStatus[i].status === 'pending') opStatus[i].status = 'unverifiable'; });
  return { issues, opStatus, claimed, summary: summarize(ops, changes, issues, opStatus, claimed, table) };
}

function lint(ops, changes, add) {
  const texts = [];
  ops.forEach((op, i) => op.body?.forEach((line) => texts.push({ where: `개정문 ${describeOp(op).split(':')[0]}`, text: line, ops: [i] })));
  changes.forEach((c, ci) => { if (c.newUnit && c.newUnit.kind !== 'dash') texts.push({ where: `대비표 ${locKey(c.loc)}`, text: c.newUnit.text, change: ci }); });
  const seen = new Set();
  for (const t of texts) {
    const jamo = t.text.match(/.{0,8}[ᄀ-ᇿ]+.{0,8}/);
    if (jamo) add('error', `깨진 글자(옛한글 자모)가 있습니다 — ${t.where}`, { detail: jamo[0], ops: t.ops, change: t.change });
    const k = t.text.match(/.{0,10}대통령으로\s*정(?:하|한|함).{0,6}/);
    if (k && !seen.has(t.where + k[0])) { seen.add(t.where + k[0]); add('warn', `“대통령령으로”의 오기로 보입니다 — ${t.where}`, { detail: k[0], ops: t.ops, change: t.change }); }
    // 입안 형식(참고 — 대조 결과·회신 의견에는 넣지 않는다, 24차 L22): 바로 아래 호를 가리키는 “다음 각 호의”에서 “다음”이 빠짐,
    //   “다만,”의 쉼표가 빠짐. “제1항 각 호의”·“같은 항 각 호의”처럼 다른 곳의 호를 가리키는 꼴은 그대로
    const each = t.text.match(/.{0,12}(?<!(?:다음|제\d+항|제\d+조(?:의\d+)?|같은\s*(?:항|조)|각)\s*)(?<![가-힣])각\s*호의.{0,8}/);
    if (each && !seen.has(t.where + 'each')) { seen.add(t.where + 'each'); add('info', `입안 형식: “다음 각 호의”의 “다음”이 빠진 것 같습니다 — ${t.where}`, { detail: each[0], ops: t.ops, change: t.change }); }
    const but = t.text.match(/.{0,8}(?<![가-힣])다만(?![,，])\s.{0,12}/);
    if (but && !seen.has(t.where + 'but')) { seen.add(t.where + 'but'); add('info', `입안 형식: “다만” 뒤에 쉼표(“다만,”)가 빠졌습니다 — ${t.where}`, { detail: but[0], ops: t.ops, change: t.change }); }
  }
  // 신설 조문 안의 항·호 번호 연속성
  ops.forEach((op, i) => {
    if (!op.body?.length) return;
    const hangs = op.body.map((l) => l.trim().match(/^(?:제\d+조(?:의\d+)?\s*\([^)]*\)\s*)?([①-⑳㉑-㉟㊱-㊿])/)).filter(Boolean).map((m) => CIRCLED.indexOf(m[1]) + 1);
    for (let k = 1; k < hangs.length; k++) if (hangs[k] !== hangs[k - 1] + 1) add('warn', `${locKey(op.loc)} 신설 본문의 항 번호가 이어지지 않습니다`, { ops: [i], detail: hangs.map((n) => CIRCLED[n - 1]).join(' ') });
    // 신설 조가 스스로 가리키는 '제N항'이 실제 항 수를 넘는지
    if (op.loc.hang === 0 && hangs.length) {
      // “제2조제1항 및 제3항”, “같은 조 제3항”은 다른 조의 항이다
      const body = op.body.join(' ').replace(/(?:제\d+조(?:의\d+)?|같은\s*(?:조|법|영|규칙))(?:\s*제\d+항(?:제\d+호)?(?:\s*각\s*호(?:\s*외의\s*부분)?)?(?:\s*(?:본문|단서|전단|후단))?(?:(?:\s*(?:및|또는|부터|와|과|[ㆍ·‧∙・]|,)\s*)제\d+항(?:제\d+호)?(?:\s*각\s*호(?:\s*외의\s*부분)?)?(?:\s*(?:본문|단서|전단|후단))?)*)?/g, '');
      for (const m of body.matchAll(/제(\d+)항/g)) if (+m[1] > hangs.length) add('warn', `${locKey(op.loc)} 본문이 없는 항(제${m[1]}항)을 가리킵니다`, { ops: [i] });
    }
  });
}

function summarize(ops, changes, issues, opStatus, claimed, table) {
  const count = (arr, pred) => arr.filter(pred).length;
  return {
    mode: table.mode,
    ops: ops.length,
    changes: changes.filter((c) => c.kind !== 'orphan-old').length,
    opsOk: count(opStatus, (s) => s.status === 'ok'),
    opsUnverifiable: count(opStatus, (s) => s.status === 'unverifiable'),
    errors: count(issues, (x) => x.level === 'error'),
    warnings: count(issues, (x) => x.level === 'warn'),
  };
}
