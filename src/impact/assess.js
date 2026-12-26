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
    // 옮기는 자리 자체는 늘 현행 번호다 — “제11조 및 제12조를 각각 제10조 및 제11조로”에서 뒤 이동의 제11조를 앞 이동이 도착한 제11조로 보아
    // 제12조로 되돌리고, 제11조를 인용한 조례를 “무관”이라 했다(2026. 12. 25.)
    const mv = [...moves].reverse().find((m) => within(loc, m.to) && !(op.type === 'move' && locKey(m.to) === locKey(loc)));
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
    // “제11조 제목 외의 부분을 제1항으로” — 조만 인용한 문구는 번호가 그대로다. 그 안의 호ㆍ목까지 적은 인용만 고친다(2026. 12. 25.)
    if (ch.kind === 'move' && ch.part && !citeLoc.ho && !citeLoc.mok) return { level: 'medium', reason: `인용한 ${where}이 ${locKey(ch.to)}으로 바뀜 — 인용 번호는 그대로이나 내용 확인` };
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

/** 낫표 없이 적은 인용 가운데 다른 법 이름의 일부일 수 있는 것(findCitations unsure) — 높음은 ‘확인’(중간)으로 낮춘다(놓치지는 않는다) */
export function withUnsure(assessed, cite) {
  if (!cite?.unsure || SEVERITY[assessed.level] < SEVERITY.high) return assessed;
  return { ...assessed, level: 'medium', reasons: ['낫표 없이 적은 인용 — 더 긴 다른 법령 이름의 일부일 수 있어 인용한 법령부터 확인', ...(assessed.reasons ?? [])] };
}

/**
 * 전부개정안ㆍ폐지안 — 개정 지시로 맞댈 수 없는 안(입법예고 정답지 1차 e-01ㆍe-05, 2026. 12. 16.)
 *   폐지: 인용한 법령이 없어지므로 인용 조례 모두 높음(시행령ㆍ시행규칙 인용은 함께 없어질 것으로 보아 중간 — 확인)
 *   전부개정: 조문 체계를 새로 짜므로 조 번호로 인용한 것은 모두 ‘확인’(중간). 법 전체 인용은 그대로 참고
 * withRename과 같은 자리(findImpact)에서 부른다. whole에 안의 종류를 남겨 의견 행(draft.js wholeRows)을 만든다.
 */
export function withWhole(assessed, kind, cite = null) {
  if (kind === '폐지') {
    if (cite?.kind === 'decree') return { ...assessed, level: SEVERITY[assessed.level] >= SEVERITY.medium ? assessed.level : 'medium', whole: kind, reasons: ['인용한 법령이 폐지됨 — 그 시행령ㆍ시행규칙도 함께 없어지는지 확인', ...(assessed.level === 'none' ? [] : assessed.reasons ?? [])] };
    return { ...assessed, level: 'high', whole: kind, reasons: ['인용한 법령이 폐지됨 — 조례 인용 근거가 사라짐. 대신할 법령을 확인해 조례 정비(개정 또는 폐지) 필요', ...(assessed.level === 'none' ? [] : assessed.reasons ?? [])] };
  }
  if (kind === '전부' && cite?.kind !== 'decree' && cite?.locs?.some((l) => l.jo)) {
    const at = cite.locs.filter((l) => l.jo).map((l) => locKey(l)).join(', ');
    const reason = `전부개정안 — 조문 체계를 새로 짜므로 인용한 ${at}의 번호와 내용이 새 법에서도 같은지 확인`;
    return { ...assessed, level: SEVERITY[assessed.level] >= SEVERITY.medium ? assessed.level : 'medium', whole: kind, reasons: [reason, ...(assessed.level === 'none' ? [] : assessed.reasons ?? [])] };
  }
  return assessed;
}

// 허가권자: 건축 허가권자는 특별자치시장ㆍ특별자치도지사 또는 시장ㆍ군수ㆍ구청장(「건축법」 제11조제1항) — 건축법 시행규칙 제17조의2(사후관리 조사) 신설안처럼
// 지자체장을 ‘허가권자’로만 적은 새 사무를 놓치지 않게(2026. 12. 입법예고). 다른 법의 허가권자는 장관일 수도 있어 참고로만 보인다
const LOCAL = /(지방자치단체|시ㆍ도지사|시·도지사|특별시장|광역시장|특별자치시장|특별자치도지사|시장ㆍ군수ㆍ구청장|시장·군수·구청장|자치구|조례로|지방의회|허가권자)/g;
// 조례 위임 — “조례로 정한다”(꼭 정해야 함), “조례로 정할 수 있다”(골라도 됨), “조례로 정하는 바에 따라”(정해야 시행됨)
// “조례로 달리 정하는 경우에는 그에 따른다”(전통시장 및 상점가 육성을 위한 특별법 시행령 제2조의2 단서)도 위임이다
const DELEG = /조례로\s*(?:달리\s*|따로\s*|별도로\s*)?(?:정하|정한|정할)|조례에서\s*(?:달리\s*|따로\s*)?정하는/;
const DELEG_MAY = /조례로\s*정할\s*수\s*있다/;
// 지방자치단체 재정에 닿는 낱말(보조ㆍ부담ㆍ비용) — 바꾸는 글자에 지방자치단체가 없어도(보조율 숫자만 바뀜) 그 조가 이런 조면 본다
const FINANCE = /보조|부담|비용|경비|출연|교부|재원|국고/;
const LOCAL1 = new RegExp(LOCAL.source);

/** 대비표에서 이 지시가 고치는 자리의 바꾸기 전(old)ㆍ뒤(new) 글 */
function tableTexts(table, loc, side) {
  if (!table?.changes || !loc) return [];
  const at = bare(loc);
  return table.changes.filter((c) => { const l = c[`${side}Unit`]?.loc ?? c.loc; return l && (within(bare(l), at) || within(at, bare(l))); })
    .map((c) => c[`${side}Unit`]?.raw ?? c[`${side}Unit`]?.text).filter((t) => t && !/^<\s*(?:삭\s*제|신\s*설)\s*>$/.test(t.trim()));
}
const around = (text, re) => { const i = Math.max(0, text.search(re)); return (i > 40 ? '…' : '') + text.slice(Math.max(0, i - 40), i + 90) + (text.length > i + 90 ? '…' : ''); };

/**
 * 개정 내용 중 지자체에 닿는 부분 — 인용 조례가 없어도 새 사무ㆍ권한ㆍ위임ㆍ재정 부담이 생기거나 없어지는지 보는 단서.
 * 새 글(신설 본문, 바꾼 뒤 문구)뿐 아니라 바뀌기 전 글(바꾸기 전 문구, 대비표의 현행 글)도 본다(입법예고 정답지 1차, 2026. 12. 16.):
 *   국고 보조 근거 삭제, 보조율 인하(숫자만 바뀜), 권한 회수(“시ㆍ도지사” → “장관”), 사무 폐지, 위임 삭제는 바뀌기 전 글에만 드러난다.
 * @param table 신ㆍ구조문대비표 해석 결과(없으면 새 글만 본다)
 * @returns [{ loc, part, type, keywords, snippet, kinds: ['위임'|'위임 없어짐'|'재정'|'사무 바뀜'|'사무 없어짐'], deleg: 'must'|'may'|null, todo: 할 일 글|null }]
 *   todo가 있으면 우리 할 일(조례 제정ㆍ정비) — 부처에 낼 의견이 아니라도 담당자에게 꼭 보여야 한다
 */
export function localGovProvisions(ops, table = null) {
  const out = [];
  for (const op of ops) {
    // 번호 이동은 글을 옮길 뿐이다 — 옛 자리 글과 새 자리(대비표는 “---”로 줄여 씀)를 견주면 위임ㆍ사무가 없어진 것으로 잘못 본다
    // (건축법 시행령 제15조제5항제16호 → 제17호, 2026. 12. 입법예고). 함께 고친 글은 따로 오는 지시(replace 등)에서 본다
    if (op.type === 'move') continue;
    const news = [...(op.body ?? []), ...(op.pairs ?? []).map(([, b]) => b)];
    const newText = news.join(' ');
    const oldPairs = (op.pairs ?? []).map(([a]) => a).join(' ');
    const oldCtx = op.type === 'insert' && !op.part ? '' : tableTexts(table, op.loc, 'old').join(' ');
    const newCtx = op.type === 'insert' && !op.part ? newText : tableTexts(table, op.loc, 'new').join(' ');
    const before = [oldPairs, oldCtx].join(' ');
    const after = [newText, newCtx].join(' ');
    const kinds = [];
    let deleg = null, todo = null;
    // 조례 위임 — 새로 생김(전부개정ㆍ제정안의 새 조문도 여기: 바꾸기 전 글이 없다)
    if (DELEG.test(newText) && !DELEG.test(before)) {
      deleg = DELEG_MAY.test(newText) && !/조례로\s*정한다|조례로\s*정하여야|조례로\s*정하는\s*바에\s*따라/.test(newText) ? 'may' : 'must';
      kinds.push('위임');
      todo = deleg === 'must'
        ? '조례 제정ㆍ정비 필요 — 법이 조례로 정하도록 새로 맡김(꼭 정해야 함). 시행일 전에 조례를 마련해야 함'
        : '조례 제정ㆍ정비 검토 — 조례로 정할 수 있게 새로 맡김(정하지 않아도 됨). 필요하면 조례 마련';
    }
    // 조례 위임이 없어짐(위임 문구 삭제, 항 삭제, 고쳐 쓰며 빠짐)
    if (DELEG.test(before) && !DELEG.test(after)) {
      kinds.push('위임 없어짐');
      todo = '조례 위임이 없어짐 — 이 위임에 기대어 정한 해당 조례 조문 정비 확인(상위 근거 없는 조문이 되지 않게)';
    }
    const kwNew = newText.match(LOCAL) ?? [];
    const kwOldPairs = oldPairs.match(LOCAL) ?? [];
    const kwOld = before.match(LOCAL) ?? [];
    // 지자체 권한ㆍ사무가 다른 기관으로 넘어가거나 없어짐(바꾸기 전 문구에만 시ㆍ도지사 등이 있음)
    const lost = kwOldPairs.filter((k) => k !== '조례로' && !newText.includes(k));
    if (lost.length) kinds.push('사무 바뀜');
    if (op.type === 'delete' && kwOld.some((k) => k !== '조례로')) kinds.push('사무 없어짐');
    // 지방자치단체 재정 — 보조ㆍ부담을 정한 조를 고치거나 지움(국고 보조 근거 삭제, 보조율 변경)
    const finCtx = [before, after].join(' ');
    if (FINANCE.test(finCtx) && /지방자치단체|시ㆍ도|시·도|시ㆍ군ㆍ구|시·군·구|자치구/.test(finCtx) && (op.type !== 'insert' || FINANCE.test(newText))) kinds.push('재정');
    if (!kwNew.length && !kinds.length) continue;
    const kws = [...new Set([...kwNew, ...(kinds.length && !kwNew.length ? kwOld : lost)])];
    const fromOld = !kwNew.length || kinds.includes('위임 없어짐') || kinds.includes('사무 바뀜') || kinds.includes('사무 없어짐');
    const oldSrc = (oldCtx || oldPairs).trim();
    const useOld = !kinds.includes('위임') && fromOld && !!oldSrc;
    const src = kinds.includes('위임') ? newText : useOld ? oldSrc : newText || after;
    const re = kinds.includes('위임') || kinds.includes('위임 없어짐') ? DELEG : LOCAL1.test(src) ? LOCAL1 : FINANCE;
    const snippet = (useOld ? '(현행) ' : '') + around(src.trim(), re);
    out.push({ loc: op.loc, part: op.part, type: op.type, keywords: kws.length ? kws : ['지방자치단체 재정'], snippet, kinds, deleg, todo });
  }
  return out;
}

/** 할 일이 있는(조례 제정ㆍ정비) 지자체 조항 — 회신 의견이 없어도 판정ㆍ안내에 보인다 */
export const localTodos = (local) => (local ?? []).filter((l) => l.todo);

/** 우리 할 일(조례 제정ㆍ정비) 한 줄 — 할 일이 있는 지자체 조항(assess.js localGovProvisions의 todo)이 없으면 null */
export function todoLine(result) {
  const todos = localTodos(result.impact?.local);
  if (!todos.length) return null;
  const where = [...new Set(todos.map((l) => `안 ${l.loc.doc ? `「${l.loc.doc}」 ` : ''}${locKey({ ...l.loc, doc: null })}`))].join(', ');
  const made = todos.filter((l) => l.kinds?.includes('위임'));
  const what = !made.length ? '조례 조문 정비(위임이 없어짐)' : made.every((l) => l.deleg === 'may') ? '조례 제정ㆍ정비 검토(정하지 않아도 됨)' : '조례 제정ㆍ정비';
  return `우리 할 일: ${what} (${where})`;
}


/** 인용 위치를 사람이 읽는 문자열로 */
export function citeLocText(cite) {
  if (cite.kind === 'decree') return '시행령·시행규칙';
  if (!cite.locs.length) return '법 전체';
  return cite.locs.map((l) => l.annex ?? locKey(l)).join(', ');
}
