/**
 * 신구조문대비표 해석기.
 *
 * 표의 각 행 = [현행 셀, 개정안 셀], 셀 = 문단 배열. 문단 한 줄이 대개 조·항·호·목 하나다.
 * 줄마다 위치를 매기고(현행·개정안 따로 문맥 유지) 같은 행의 양쪽 단위를 짝지어 변경(change)을 뽑는다.
 *
 * 대비표 표기 약속 (법제처 서식)
 *   ------      현행과 같은 부분        <신  설>   새로 생김        (생  략) / (현행과 같음)  바뀌지 않음
 *   <삭  제>    없어짐                  (현행 제8호와 같음)  번호만 옮김    <단서 신설>·<후단 삭제>  일부 신설·삭제
 *
 * change.kind: insert | delete | modify | title | move
 * 조문 구조가 전혀 없는 표(행정규칙 지침형: 제1장 › Ⅵ. › 4. › 라. › ○)는 행 단위 글자 비교로 처리한다.
 */
import { circledNum, mokNum, compact, hasDash, DASH_RUN, stripHistoryTags } from './text.js';
import { parseRel, locKey, levelOf as levelName } from './location.js';

const MOKC = '[가나다라마바사아자차카타파하]';
const mokChar = (n) => '가나다라마바사아자차카타파하'[n - 1];
const SEP = '[ㆍ·,∼～~]';
const DOC_ROW = /^(?:법률|대통령령|총리령|[가-힣]+부령|조례|규칙)\s*제\s*\d+호\s+.+?일부개정\S*$/;
// 부칙 머리 행: “부칙”, “부칙 <법률 제12345호, 2024. 1. 1.>” (글자 사이 공백은 compact로 지운 뒤 봄)
const ADDENDA_ROW = /^부칙(?:<[^<>]*>|\([^()]*\))?$/;
// “제3조 (생 략)”ㆍ“제4조 (현행 제3조와 같음)”의 괄호는 제목이 아니다
const RE_JO = /^제(\d+)조(?:의(\d+))?\s*(?:\((?!\s*(?:생\s*략|현\s*행[^()]*같\s*음)\s*\))((?:[^()]|\([^()]*\))*)\))?\s*/;
// 바뀌지 않거나 번호만 옮긴 조를 묶은 행 — “제3조 ∼ 제11조 (생 략)”
const RE_JO_RANGE = /^제(\d+)조\s*(?:[ㆍ·,∼～~]|부터|및)\s*제(\d+)조(?:\s*까지)?\s*(?=\(\s*(?:생\s*략|현\s*행))/;
const RE_HANG = new RegExp(`^([①-⑳㉑-㉟㊱-㊿])\\s*(?:(${SEP})\\s*([①-⑳㉑-㉟㊱-㊿]))?\\s*`);
const RE_HO = new RegExp(`^(\\d+)(?:의(\\d+))?\\.\\s*(?:(${SEP})\\s*(\\d+)(?:의(\\d+))?\\.)?\\s*`);
const RE_MOK = new RegExp(`^(${MOKC})\\.\\s*(?:(${SEP})\\s*(${MOKC})\\.)?\\s*`);
const TAIL = /<\s*(단서|후단|전단|본문|각\s*호\s*외의\s*부분)\s*(신\s*설|삭\s*제)\s*>/g;

/** 단위를 사람이 읽는 한 줄로 (머리 번호 + 본문) */
export const unitDisplay = (u) => `${u.lead ?? ''} ${u.text}`.trim();

/** 줄 끝의 본문 텍스트가 무엇을 뜻하는지 */
function classify(text) {
  const c = compact(text);
  if (!c) return { kind: 'empty' };
  if (/^<신설>$/.test(c)) return { kind: 'new-marker' };
  if (/^<?삭제>?$/.test(c)) return { kind: 'deleted' };
  if (/^\((?:생략|현행과같음)\)$/.test(c)) return { kind: 'same' };
  const mv = c.match(/^\(현행(.+?)(?:와|과)같음\)$/);
  if (mv) return { kind: 'moved', ref: mv[1] };
  if (hasDash(text)) return { kind: 'dash' };
  return { kind: 'text' };
}

function makeUnit(side, ctx, level, extra, text, raw) {
  const tails = [];
  const clean = stripHistoryTags(text).replace(TAIL, (_, what, act) => { tails.push(`${what.replace(/\s+/g, ' ')} ${act.replace(/\s+/g, '')}`); return ''; }).trim();
  return { side, loc: { ...ctx }, level, ...extra, text: clean, tails, raw, ...classify(clean) };
}

/** 셀 한 칸 → 단위 목록. ctx는 해당 쪽(현행/개정안)의 현재 위치로, 행을 넘어 이어진다. */
function parseCell(paras, side, ctx) {
  const lines = paras.flatMap((p) => p.split('\n')).map((l) => l.trim()).filter(Boolean);
  const units = [];
  for (const line of lines) {
    let rest = line, m;
    const produced = [];
    let hoAtHead = false; // 머리 본문 없이 첫 호가 조 머리 줄에 붙은 줄 — “제5조(대상) 1. <삭  제>”
    if ((m = rest.match(RE_JO_RANGE))) {
      Object.assign(ctx, { jo: +m[1], joSub: 0, hang: 0, ho: 0, hoSub: 0, mok: 0 });
      produced.push(makeUnit(side, ctx, 'jo', { title: null, lead: m[0].trim(), range: [+m[1], +m[2]] }, rest.slice(m[0].length), line));
      ctx.jo = +m[2];
      rest = '';
    } else if ((m = rest.match(RE_JO))) {
      Object.assign(ctx, { jo: +m[1], joSub: +(m[2] || 0), hang: 0, ho: 0, hoSub: 0, mok: 0 });
      rest = rest.slice(m[0].length);
      // “1. ”로 시작하면 머리 본문이 아니라 첫 호 (“3.5퍼센트”처럼 숫자가 이어지면 본문,
      // “2025. 1. 1.부터”처럼 네 자리 연도 뒤에 “. 숫자.”가 오는 날짜 꼴도 본문 — “1. 3.5퍼센트 이하”는 첫 호)
      hoAtHead = !!rest && /^\d+(?:의\d+)?\.(?!\d)/.test(rest) && !/^\d{4}\.\s*\d{1,2}\s*\./.test(rest) && RE_HO.test(rest);
      const hasBody = rest && !RE_HANG.test(rest) && !hoAtHead;
      const markerOnly = hasBody && classify(rest.replace(TAIL, '')).kind === 'new-marker';
      produced.push(makeUnit(side, ctx, 'jo', { title: m[3] ?? null, lead: m[0].trim() }, hasBody && !markerOnly ? rest : '', line));
      // "제7조(업무의 위탁) <신  설>" — 조 머리 뒤의 <신설>은 그 아래 첫 항이 새로 생겼다는 표시
      if (markerOnly) produced.push(makeUnit(side, ctx, 'hang', { bare: true, lead: '' }, rest, line));
      if (hasBody) rest = '';
    }
    if (rest && (m = rest.match(RE_HANG))) {
      Object.assign(ctx, { hang: circledNum(m[1]), ho: 0, hoSub: 0, mok: 0 });
      const extra = { lead: m[0].trim(), ...(m[3] ? { range: [circledNum(m[1]), circledNum(m[3])], rangeSep: m[2] } : {}) };
      produced.push(makeUnit(side, ctx, 'hang', extra, rest.slice(m[0].length), line));
      if (extra.range) ctx.hang = extra.range[1]; // 범위(① ∼ ⑬) 다음 줄은 ⑭부터
      rest = '';
    } else if (rest && (!produced.length || hoAtHead) && (m = rest.match(RE_HO))) {
      Object.assign(ctx, { ho: +m[1], hoSub: +(m[2] || 0), mok: 0 });
      const extra = { lead: m[0].trim(), ...(m[4] ? { range: [+m[1], +m[4]], rangeSep: m[3] } : {}) };
      produced.push(makeUnit(side, ctx, 'ho', extra, rest.slice(m[0].length), line));
      if (extra.range) ctx.ho = extra.range[1];
      rest = '';
    } else if (rest && !produced.length && (m = rest.match(RE_MOK))) {
      Object.assign(ctx, { mok: mokNum(m[1]) });
      produced.push(makeUnit(side, ctx, 'mok', { lead: m[0].trim(), ...(m[3] ? { range: [mokNum(m[1]), mokNum(m[3])] } : {}) }, rest.slice(m[0].length), line));
      rest = '';
    }
    if (rest) {
      const prev = units.at(-1);
      const c = classify(rest).kind;
      // 머리 번호 없는 줄: 셀 첫 줄이거나 표시어(<신설>·(생략) 등)면 새 단위, 아니면 앞 단위에 이어 붙인다
      if (!prev || produced.length || c !== 'text') {
        produced.push(makeUnit(side, ctx, levelName(ctx), { bare: true, lead: '' }, rest, line));
      } else {
        prev.text = (prev.text + ' ' + rest).trim();
        prev.raw += '\n' + line;
        Object.assign(prev, classify(prev.text));
      }
    }
    units.push(...produced);
  }
  return units;
}


/** 한 행의 현행·개정안 단위를 짝짓는다. 현행 <신설> 한 칸이 개정안 여러 줄(새 조의 항·호)에 대응할 수 있다. */
function pairRow(olds, news) {
  const pairs = [];
  let i = 0, j = 0;
  while (i < olds.length || j < news.length) {
    const o = olds[i];
    if (o && o.kind === 'new-marker') {
      const take = Math.max(1, (news.length - j) - (olds.length - i) + 1);
      for (let k = 0; k < take && j < news.length; k++) pairs.push({ o: null, n: news[j++], marker: o });
      i++;
      continue;
    }
    pairs.push({ o: o ?? null, n: news[j] ?? null });
    i++; j++;
  }
  return pairs;
}

/** 대시 사이의 글자(= 실제로 바뀐 부분). "④ 제1항----1개월----." → ['제1항', '1개월', '.'] */
export function dashLiterals(text) {
  return text.split(DASH_RUN).map((s) => s.trim()).filter(Boolean);
}
const onlyPunct = (arr) => arr.every((s) => /^[.,。ㆍ\s]*$/.test(s));

function pairToChanges({ o, n }) {
  const out = [];
  if (!o && n) {
    if (n.kind === 'empty' && !n.title) return out;
    out.push({ kind: 'insert', loc: n.loc, level: n.level, newUnit: n });
    return out;
  }
  if (o && !n) {
    if (o.kind === 'deleted' || o.kind === 'empty' || o.kind === 'same') return out;
    out.push({ kind: 'orphan-old', loc: o.loc, level: o.level, oldUnit: o });
    return out;
  }
  if (o.level === 'jo' && n.level === 'jo' && o.title != null && n.title != null && compact(o.title) !== compact(n.title)) {
    out.push({ kind: 'title', loc: n.loc, level: 'jo', from: o.title, to: n.title, oldUnit: o, newUnit: n });
  }
  // 번호가 바뀐 채로 같은 행에 놓인 경우(⑮ → ⑭ 수정) — "(현행 …와 같음)" 없이 옮기면서 고친 것
  if (['text', 'dash'].includes(o.kind) && ['text', 'dash'].includes(n.kind) && o.level === n.level && locKey(o.loc) !== locKey(n.loc) && !o.range && !n.range) {
    out.push({ kind: 'move', loc: n.loc, level: n.level, from: o.loc, fromPart: null, to: n.loc, implicit: true, oldUnit: o, newUnit: n });
  }
  if (n.kind === 'moved') {
    const many = n.range && movedRange(n);
    if (many) return many.map(({ from, to }) => ({ kind: 'move', loc: to, level: n.level, from, fromPart: null, to, oldUnit: o, newUnit: n }));
    const from = resolveMoved(n.ref, n.loc);
    // “제5조(임기 등) (현행 제목 외의 부분과 같음)” — 제목만 바뀌고 본문은 제자리다. 옮긴 것이 아니다(2026. 12. 23.)
    if (from.part === '제목 외의 부분' && locKey(from.loc) === locKey(n.loc)) return out;
    out.push({ kind: 'move', loc: n.loc, level: n.level, from: from.loc, fromPart: from.part, to: n.loc, oldUnit: o, newUnit: n });
    return out;
  }
  if (n.kind === 'deleted' && o.kind !== 'deleted') { out.push({ kind: 'delete', loc: o.loc, level: o.level, oldUnit: o, newUnit: n }); return out; }
  if (n.kind === 'same' || n.kind === 'empty' || (o.kind === 'deleted' && n.kind === 'deleted')) {
    if (o.tails.length || n.tails.length) out.push({ kind: 'modify', loc: n.loc, level: n.level, oldUnit: o, newUnit: n });
    return out;
  }
  if (n.kind === 'dash') {
    const lits = dashLiterals(n.text);
    // 현행도 쌍점으로 끝나면(“1. 당연직 위원 :” ↔ “1. -----:”) 그 쌍점은 바뀐 글자가 아니다
    if (/[:：]\s*$/.test(o.text ?? '') && /^[:：]$/.test(lits.at(-1) ?? '')) lits.pop();
    if (onlyPunct(lits) && !o.tails.length && !n.tails.length) return out; // 전부 현행과 같음 — 문맥 줄
  } else if (n.kind === 'text' && o.kind === 'text' && compact(o.text) === compact(n.text) && !o.tails.length && !n.tails.length) {
    return out;
  }
  out.push({ kind: 'modify', loc: n.loc, level: n.level, oldUnit: o, newUnit: n });
  return out;
}

/** “5. ∼ 8. (현행 제3호부터 제6호까지와 같음)”, “⑦ㆍ⑧ (현행 제6항 및 제7항과 같음)” → 하나씩 짝지은 이동(수가 다르면 null) */
function movedRange(n) {
  const lv = n.level, [a, b] = n.range;
  if (!['jo', 'hang', 'ho', 'mok'].includes(lv) || /의\d/.test(n.ref)) return null;
  const unit = { jo: '조', hang: '항', ho: '호', mok: '목' }[lv];
  const one = lv === 'mok' ? `(${MOKC})목` : `제(\\d+)${unit}`;
  const nums = [...n.ref.matchAll(new RegExp(one, 'g'))].map((m) => (lv === 'mok' ? mokNum(m[1]) : +m[1]));
  const at = n.ref.search(new RegExp(one));
  if (at < 0 || !nums.length) return null;
  const list = /부터/.test(n.ref) && nums.length === 2 ? Array.from({ length: Math.max(0, nums[1] - nums[0] + 1) }, (_, i) => nums[0] + i) : nums;
  if (list.length !== b - a + 1) return null;
  const base = parseRel(`${n.ref.slice(0, at)}${lv === 'mok' ? `${mokChar(list[0])}목` : `제${list[0]}${unit}`}`, n.loc);
  return base ? list.map((x, i) => ({ from: { ...base, [lv]: x }, to: { ...n.loc, [lv]: a + i } })) : null;
}

/** "(현행 제8호와 같음)" "(현행 제36조의2와 같음)" "(현행 제목 외의 부분과 같음)"의 원래 위치 */
function resolveMoved(ref, at) {
  if (/^제목외의부분$/.test(ref)) return { loc: { ...at, hang: 0, ho: 0, hoSub: 0, mok: 0 }, part: '제목 외의 부분' };
  // “(현행 제2항 전단과 같음)” — 일부만 옮긴 것: 위치 + 부분
  const pm = ref.match(/^(.+?)(각호외의부분|전단|후단|본문|단서)$/);
  if (pm) return { loc: parseRel(pm[1], at) ?? at, part: pm[2] === '각호외의부분' ? '각 호 외의 부분' : pm[2] };
  return { loc: parseRel(ref, at) ?? at, part: null };
}

function cellText(cell) { return (cell ?? []).join('\n'); }

/** 줄표 대신 쓴 말줄임표(“……”ㆍ“‥‥”), 가운뎃점(“·····”), 띄운 줄표(“- - - -”)를 줄표로 — 개정안 칸만(2026. 12. 23.) */
// “제 5 조(”ㆍ“○ 제5조(”ㆍ“제５조(”처럼 적은 조 머리를 바로잡는다 — 못 읽으면 조문 없는 표로 보아 대조하지 않던 것(2026. 12. 23.)
const joHead = (p) => p.split('\n').map((l) => l.replace(/^(\s*)(?:[○◯❍●■□▷▶ㆍ·\-]\s*)?제\s*([\d０-９]+)\s*조(?:\s*의\s*([\d０-９]+))?(?=\s*\()/, (_, s, a, b) => { const n = (x) => x.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)); return `${s}제${n(a)}조${b ? `의${n(b)}` : ''}`; })).join('\n');
// 별표ㆍ서식 행의 머리(“[별표 1]”ㆍ“별지 제1호서식”) — 앞 조의 글이 아니다(2026. 12. 23.)
const ANNEX_ROW = /^(?:[[【<〈]\s*별[표지][^\]】>〉]*[\]】>〉]|(?:별표(?:\s*\d+(?:의\s*\d+)?)?|별지\s*(?:제\s*\d+\s*호(?:의\s*\d+)?\s*)?서식)(?=\s|\(|$))/;
// 부칙 조를 “부칙 제2조(유효기간) …” 한 줄로 적은 행
const ADDENDA_JO = /^부\s*칙\s*(?:<[^<>]*>\s*)?(?=제\d+조(?:의\d+)?\s*\()/;
const dotsToDash = (p) => p.replace(/(?:[…‥]\s*){2,}|[·ㆍ・]{5,}|(?:[-－―─]\s+){3,}[-－―─]/g, (m) => `-----${/\s$/.test(m) ? ' ' : ''}`);

/**
 * 표 목록(헤더 행 포함) → 해석 결과
 * @param opts.article 조문 머리가 없어도 조문형으로 읽는다 — 제명만 바꾸는 법령 개정안(대비표에 제명 행만)을 지침형으로 잘못 보지 않게
 */
export function parseCompareTables(tables, opts = {}) {
  // 민법ㆍ상법의 “第1001條(代襲相續)” — 조 머리만 한글 꼴로 읽는다
  const rows = tables.flatMap((t) => t.rows.slice(1)).filter((r) => r.some((c) => c.join('').trim()))
    .map((r) => r.map((c) => c.map(joHead)))
    .map((r) => (r.some((c) => c.some((p) => /第\s*\d+\s*條/.test(p))) ? r.map((c) => c.map((p) => p.replace(/^(\s*)第\s*(\d+)\s*條(?=의\d|\s*\(|\s|$)/, '$1제$2조'))) : r));
  const hasArticles = rows.some((r) => r.some((c) => c.some((p) => RE_JO.test(p.trim()))));
  if (!hasArticles && !opts.article) return parseGuidelineRows(rows);

  const ctxOld = { doc: null, jo: 0, joSub: 0, hang: 0, ho: 0, hoSub: 0, mok: 0 };
  const ctxNew = { ...ctxOld };
  const outRows = [];
  const changes = [];
  let annexDoc = null;
  for (const r of rows) {
    const [oc, nc] = [[...(r[0] ?? [])], (r[1] ?? []).map(dotsToDash)];
    const ot = cellText(oc).trim(), nt = cellText(nc).trim();
    if (DOC_ROW.test(ot.replace(/\s+/g, ' ')) && compact(ot) === compact(nt)) {
      const doc = ot.replace(/\s+/g, ' ');
      Object.assign(ctxOld, { doc, jo: 0, joSub: 0, hang: 0, ho: 0, hoSub: 0, mok: 0 });
      Object.assign(ctxNew, { doc, jo: 0, joSub: 0, hang: 0, ho: 0, hoSub: 0, mok: 0 });
      outRows.push({ docHeader: doc, old: ot, new: nt, changes: [] });
      continue;
    }
    // 부칙 머리 행(“부칙 <법률 제12345호, 2024. 1. 1.>”) — 그 아래 조는 본칙 조가 아니다. 위치에 부칙 표시를 달아 본칙과 섞지 않는다
    if (ADDENDA_ROW.test(compact(ot)) && compact(ot) === compact(nt)) {
      const doc = ot.replace(/\s+/g, ' ').replace(/^부 칙/, '부칙');
      Object.assign(ctxOld, { doc, jo: 0, joSub: 0, hang: 0, ho: 0, hoSub: 0, mok: 0 });
      Object.assign(ctxNew, { doc, jo: 0, joSub: 0, hang: 0, ho: 0, hoSub: 0, mok: 0 });
      outRows.push({ docHeader: doc, addenda: true, old: ot, new: nt, changes: [] });
      continue;
    }
    // 별표ㆍ서식 행과 그 아래 이어지는 행 — 앞 조의 변경으로 읽지 않게 따로 둔다. 조 머리나 부칙이 나오면 끝난다
    const annexHead = [ot, nt].map((x) => x.match(ANNEX_ROW)?.[0]).find(Boolean);
    if (annexHead) annexDoc = annexHead.replace(/[[\]【】<>〈〉]/g, '').replace(/\s+/g, ' ').trim();
    else if ([...oc, ...nc].some((p) => RE_JO.test(p.trim()) || /^부\s*칙/.test(p.trim()))) annexDoc = null;
    if (annexDoc) {
      const at = { doc: annexDoc, jo: 0, joSub: 0, hang: 0, ho: 0, hoSub: 0, mok: 0 };
      const unit = (side, t) => (t ? makeUnit(side, at, 'jo', { bare: true, lead: '' }, t.replace(/\s+/g, ' '), t) : null);
      const o = unit('old', ot), n = unit('new', nt);
      const pairs = [o?.kind === 'new-marker' ? { o: null, n, marker: o } : { o, n }];
      const rowChanges = pairs.flatMap(pairToChanges);
      changes.push(...rowChanges);
      outRows.push({ old: ot, new: nt, pairs, changes: rowChanges });
      continue;
    }
    if (ADDENDA_JO.test(ot) || ADDENDA_JO.test(nt)) {
      for (const c of [ctxOld, ctxNew]) if (!/^부칙/.test(c.doc ?? '')) Object.assign(c, { doc: '부칙', jo: 0, joSub: 0, hang: 0, ho: 0, hoSub: 0, mok: 0 });
      for (const c of [oc, nc]) c.forEach((p, k) => { c[k] = p.replace(ADDENDA_JO, ''); });
    }
    const olds = parseCell(oc, 'old', ctxOld);
    const news = parseCell(nc, 'new', ctxNew);
    const pairs = pairRow(olds, news);
    const rowChanges = pairs.flatMap(pairToChanges);
    changes.push(...rowChanges);
    outRows.push({ old: ot, new: nt, pairs, changes: rowChanges });
  }
  return { mode: 'article', rows: outRows, changes };
}

/** 지침형: 행을 통째로 비교하고, 같은 행(목차·제목 줄)은 경로로 쌓아 둔다. */
function parseGuidelineRows(rows) {
  const outRows = [];
  const changes = [];
  const path = [];
  for (const r of rows) {
    const ot = cellText(r[0]).trim(), nt = cellText(r[1]).trim();
    const same = compact(ot) === compact(nt);
    if (same && ot.split('\n').length === 1 && ot.length <= 60) {
      // 목차 줄은 번호 체계(제1장 › Ⅵ. › 4. › 라.)로 깊이를 가늠해 경로를 갱신
      const depth = headingDepth(ot);
      path.length = Math.min(path.length, depth);
      path[depth] = ot;
      outRows.push({ old: ot, new: nt, heading: true, changes: [] });
      continue;
    }
    const ch = same ? [] : [{ kind: 'modify', loc: null, label: path.filter(Boolean).join(' › '), oldText: ot, newText: nt }];
    changes.push(...ch);
    outRows.push({ old: ot, new: nt, changes: ch });
  }
  return { mode: 'guideline', rows: outRows, changes };
}

function headingDepth(s) {
  if (/^제\s*\d+\s*장/.test(s)) return 0;
  if (/^[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]+\./.test(s)) return 1;
  if (/^\d+\./.test(s)) return 2;
  if (new RegExp(`^${MOKC}\\.`).test(s)) return 3;
  if (/^\d+\)/.test(s)) return 4;
  return 5;
}

export function describeChange(c) {
  const where = c.loc ? locKey(c.loc) : c.label || '(위치 없음)';
  switch (c.kind) {
    case 'insert': return `${where} 신설`;
    case 'delete': return `${where} 삭제`;
    case 'title': return `${where} 제목: (${c.from}) → (${c.to})`;
    case 'move': return `${locKey(c.from)}${c.fromPart ? ' ' + c.fromPart : ''} → ${where} (번호 이동)`;
    case 'modify': return `${where} 문구 변경` + (c.oldUnit?.tails.length || c.newUnit?.tails.length ? ` [${[...(c.oldUnit?.tails ?? []), ...(c.newUnit?.tails ?? [])].join(', ')}]` : '');
    case 'orphan-old': return `${where} 현행에만 있음 (짝 없음)`;
    default: return where;
  }
}
