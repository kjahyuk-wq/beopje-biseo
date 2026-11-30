/**
 * 개정안의 변경 위치와 자치법규의 인용 위치를 맞대어 영향 정도를 매긴다.
 *
 *   높음  인용한 조항의 번호가 바뀌거나(이동) 삭제됨 → 조례 인용 문구를 고쳐야 함
 *   중간  인용한 조항(또는 그 안)의 문구가 바뀜 → 조례 내용이 여전히 맞는지 확인
 *   낮음  인용한 조에 항·호가 새로 생김 / 법 전체·시행령 인용 → 참고
 *   없음  인용은 하지만 바뀐 조항과 무관
 */
import { locKey, within } from '../bill/location.js';
import { compact } from '../bill/text.js';
import { finalConsonant } from '../ordinance/josa.js';

// 조사 — 받침을 알 수 있으면 하나로(제19조는, 제2조제3호는), 모르면 둘 다 적는다
export const josa = (w, withF, without) => { const f = finalConsonant(w); return f === null ? `${withF}(${without})` : f ? withF : without; };

export const SEVERITY = { high: 3, medium: 2, low: 1, none: 0 };
const bare = (l) => ({ ...l, doc: null });
/** 변경이 속한 조 (영향 의견을 조 단위로 묶을 때) */
const joKey = (l) => locKey({ doc: null, jo: l.jo, joSub: l.joSub || 0 });

/** 이동한 자리 안쪽 위치를 옮기기 전 번호로: to(새 번호) 안의 loc → from(옛 번호) 기준 */
function rebase(loc, mv) {
  const out = { ...loc, jo: mv.from.jo, joSub: mv.from.joSub || 0 };
  for (const [k, sub] of [['hang'], ['ho', 'hoSub'], ['mok']]) {
    if (!mv.to[k]) break;
    out[k] = mv.from[k];
    if (sub) out[sub] = mv.from[sub] || 0;
  }
  return out;
}

/**
 * 개정안 op → 영향 판단에 쓰는 변경 목록.
 * 조례는 현행 번호로 인용하므로, 이동(“제2항을 제3항으로 하고, 같은 항 중 …”) 뒤의 지시는 옛 번호로 되돌려 맞댄다.
 * 한 의안이 다른 법령도 고치면(여러 규정 일괄 개정 등) lawName의 것만 본다.
 */
export function billChanges(ops, lawName = null) {
  const out = [];
  const moves = [];
  const key = lawName && compact(lawName);
  for (const op of ops) {
    if (op.type === 'unknown') continue;
    if (key && op.loc?.doc && !compact(op.loc.doc).includes(key)) continue;
    let loc = bare(op.loc);
    const mv = [...moves].reverse().find((m) => within(loc, m.to));
    if (mv) loc = rebase(loc, mv);
    if (op.type === 'move') { out.push({ kind: 'move', loc, to: bare(op.to), part: op.part }); if (!op.part) moves.push({ from: loc, to: bare(op.to) }); }
    else if (op.type === 'delete') out.push({ kind: op.part ? 'partial-delete' : 'delete', loc, part: op.part });
    else if (op.type === 'insert' && !op.part) out.push({ kind: 'insert', loc });
    else out.push({ kind: 'amend', loc, part: op.part }); // replace · rewrite · 단서/후단 신설
  }
  return out;
}

function judge(citeLoc, ch) {
  const direct = within(citeLoc, ch.loc);     // 인용한 곳이 바뀐 조항 자체이거나 그 안
  const contains = within(ch.loc, citeLoc);   // 바뀐 곳이 인용한 조 안쪽
  if (ch.kind === 'insert') {
    // 새로 생긴 조항은 기존 인용이 가리킬 수 없다 — 인용한 조 안에 생긴 경우만 참고
    return contains && locKey(ch.loc) !== locKey(citeLoc) ? { level: 'low', reason: `인용한 ${locKey(citeLoc)} 안에 ${locKey(ch.loc)} 신설` } : null;
  }
  if (!direct && !contains) return null;
  const where = locKey(ch.loc) + (ch.part ? ` ${ch.part}` : '');
  // 조 제목만 바뀐 것은 조 안을 인용한 조례 문구에 거의 영향이 없다
  if (ch.part === '제목' || ch.kind === 'title') return { level: 'low', reason: `${locKey(ch.loc)}의 제목만 바뀜 — 인용 문구는 그대로 둬도 됨` };
  if (direct) {
    if (ch.kind === 'move') return { level: 'high', reason: `인용한 ${locKey(citeLoc)}의 번호가 바뀜: ${where} → ${locKey(ch.to)} — 조례 인용 문구 정정 필요` };
    if (ch.kind === 'delete') return { level: 'high', reason: `인용한 ${where}${josa(where, '이', '가')} 삭제됨 — 조례 인용 근거가 사라짐` };
    if (ch.kind === 'partial-delete') return { level: 'medium', reason: `인용한 ${where} 삭제 — 조례 내용 확인 필요` };
    return { level: 'medium', reason: `인용한 ${where}의 문구가 바뀜 — 조례 내용이 여전히 맞는지 확인` };
  }
  // 인용한 조 안쪽의 변경 — 여러 곳이면 assessCitation에서 한 줄로 묶는다
  const inside = { level: 'medium', inside: locKey(citeLoc) };
  if (ch.kind === 'move') return { ...inside, what: `${where} → ${locKey(ch.to)} 번호 이동` };
  if (ch.kind === 'delete') return { ...inside, what: `${where} 삭제` };
  return { ...inside, what: where };
}

const GENERIC_TITLES = new Set(['정의', '목적', '적용범위', '벌칙', '과태료', '시행일', '양벌규정']);

/** 조 제목 → 비교용 내용어. "공연자 지원 및 공연장 설치ㆍ경영의 장려 등" → [공연자지원, 공연장설치, 경영의장려] */
export function titleTerms(title) {
  return title.replace(/\s*등$/, '').split(/\s*(?:및|ㆍ|·|,|또는)\s*/)
    .map((t) => compact(t)).filter((t) => t.length >= 3 && !GENERIC_TITLES.has(t));
}

/**
 * 인용 하나의 영향. 가장 센 판단을 대표로, 사유는 모두 남긴다.
 * titles: 개정된 조의 제목 [{ loc, title }] — 법 전체를 인용한 문장에 개정 조 제목어가 있으면 그 조에 관한 인용으로 본다.
 */
export function assessCitation(cite, changes, titles = []) {
  if (cite.kind === 'decree') return { level: 'low', reasons: ['시행령·시행규칙 인용 — 법 개정에 따른 하위법령 개정 때 다시 확인'] };
  const basis = cite.article.title === '목적' || /^제1조$/.test(cite.article.label);
  const joLocs = cite.locs.filter((l) => l.jo);
  const annexes = cite.locs.filter((l) => l.annex).map((l) => l.annex);
  if (!joLocs.length) {
    const ctx = compact(cite.context ?? '');
    for (const t of titles) {
      const hit = titleTerms(t.title).find((k) => ctx.includes(k));
      if (hit) return { level: 'medium', basis, targets: [joKey(t.loc)], reasons: [`조항 번호 없이 인용했지만 인용 문장에 개정된 ${locKey(t.loc)}(${t.title})의 “${hit}”가 있음 — 이 부분이 개정 영향을 받는지 확인`] };
    }
    if (annexes.length) return { level: 'low', basis, reasons: [`${annexes.join(', ')} 인용 — 별표 개정 여부는 아직 대조하지 않음`] };
    return { level: 'low', basis, reasons: [basis ? '조례의 근거 법령(목적 조항에서 인용) — 개정 내용이 조례에 반영돼야 하는지 참고' : '조항 없이 법 전체를 인용 — 개정 취지와 충돌하는지 참고'] };
  }
  const found = [];
  for (const loc of joLocs) for (const ch of changes) {
    const j = judge(loc, ch);
    if (j) found.push({ ...j, target: joKey(ch.loc) });
  }
  if (annexes.length) found.push({ level: 'low', reason: `${annexes.join(', ')} 인용 — 별표 개정 여부는 아직 대조하지 않음` });
  if (!found.length) return { level: 'none', basis, reasons: [((l) => `인용한 ${l}${josa(l, '은', '는')} 이번 개정과 무관`)(joLocs.map(locKey).join(', '))] };
  const level = found.reduce((a, b) => (SEVERITY[b.level] > SEVERITY[a] ? b.level : a), 'none');
  const reasons = found.filter((f) => f.reason).map((f) => f.reason);
  const insides = new Map();
  for (const f of found) if (f.inside) insides.set(f.inside, [...(insides.get(f.inside) ?? []), f.what]);
  for (const [loc, whats] of insides) {
    const uniq = [...new Set(whats)];
    reasons.push(`인용한 ${loc} 안에서 ${uniq.length}곳 개정 (${uniq.join(', ')}) — 조례가 기대는 내용이 바뀌었는지 확인`);
  }
  const targets = [...new Set(found.filter((f) => SEVERITY[f.level] >= SEVERITY.medium).map((f) => f.target))];
  return { level, basis, targets, reasons: [...new Set(reasons)] };
}

/**
 * 제명 개정(“제명 “A”를 “B”로 한다.”) — 법령 이름이 바뀌면 그 법을 인용한 조례는 어느 조를 인용했든 인용 문구를 고쳐야 한다.
 * assessCitation 결과를 높음으로 올리고 사유를 앞에 붙인다(“이번 개정과 무관” 사유는 뺀다).
 * 시행령·시행규칙만 인용한 것(cite.kind === 'decree')은 지금 인용 문구가 틀리지 않으므로 올리지 않고 사유만 덧붙인다.
 */
export function withRename(assessed, rename, cite = null) {
  if (!rename?.pairs?.length) return assessed;
  const [from, to] = rename.pairs[0];
  if (cite?.kind === 'decree') return { ...assessed, reasons: [...(assessed.reasons ?? []), `법 제명이 바뀜: 「${from}」 → 「${to}」 — 하위법령 제명이 바뀌면 조례 인용 문구 정정 필요`] };
  const reason = `인용한 법령의 제명이 바뀜: 「${from}」 → 「${to}」 — 조례 인용 문구 정정 필요`;
  return { ...assessed, level: 'high', reasons: [reason, ...(assessed.level === 'none' ? [] : assessed.reasons ?? [])] };
}

const LOCAL = /(지방자치단체|시ㆍ도지사|시·도지사|특별시장|광역시장|특별자치시장|특별자치도지사|시장ㆍ군수ㆍ구청장|시장·군수·구청장|자치구|조례로|지방의회)/g;

/** 개정 내용 중 지자체를 직접 언급하는 부분 — 인용 조례가 없어도 새 사무·권한이 생기는지 보는 단서 */
export function localGovProvisions(ops) {
  const out = [];
  for (const op of ops) {
    const texts = [...(op.body ?? []), ...(op.pairs ?? []).map(([, b]) => b)];
    const text = texts.join(' ');
    const kws = [...new Set(text.match(LOCAL) ?? [])];
    if (!kws.length) continue;
    const i = text.search(LOCAL);
    out.push({ loc: op.loc, part: op.part, type: op.type, keywords: kws, snippet: (i > 40 ? '…' : '') + text.slice(Math.max(0, i - 40), i + 90) + (text.length > i + 90 ? '…' : '') });
  }
  return out;
}

/** 인용 위치를 사람이 읽는 문자열로 */
export function citeLocText(cite) {
  if (cite.kind === 'decree') return '시행령·시행규칙';
  if (!cite.locs.length) return '법 전체';
  return cite.locs.map((l) => l.annex ?? locKey(l)).join(', ');
}
