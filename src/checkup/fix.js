/**
 * 건강검진 → 정비안. 검진에서 찾은 문제 중 문구만 바꾸면 되는 것을 자치법규마다 개정안(한글 파일)으로 만든다.
 *
 *   자동      법령 이름이 바뀜 — 법제처 법령 연혁으로 확인된 것. 인용한 「옛 이름」을 「현행 이름」으로
 *             (그 뒤 전부개정된 법령의 조문을 인용했으면 조 번호가 바뀌었을 수 있어 사람이)
 *   자동      약칭 — 「공원녹지법」을 법제처 “법령약칭명”으로 확인해 정식 제명으로
 *   자동·확인  법령명 오기 — 가장 닮은 현행 법령이 0.8 이상이고 둘째보다 0.15 이상 앞설 때만. 파일 이름에 “검토필요”
 *   자동      옛 중앙부처 이름 — 하나로 이어진 개편(“안전행정부”→“행정안전부”)만. 검진의 용어·충돌 묶음(r.terms, kind 'ministry')에서 온다.
 *             낫표 안·옛 부령 번호처럼 그대로 둘 곳이 같은 항에 섞여 있으면 그 항은 사람이 (ministries.js)
 *   사람이    삭제·없는 조문, 없는 자치법규, 고시 이름 — 어디로 옮겼는지는 법령 연혁을 봐야 해서 목록으로만
 *
 * 수정 지시는 코드가 만들고(AI 없음), 개정문·대비표·입법예고문·자체 대조는 조례 개정과 같은 길(runAmend)을 쓴다.
 */
import { getOrdinance, nameSimilarity } from '../law/api.js';
import { structureOrdinance } from '../ordinance/structure.js';
import { runAmend } from '../amend-cli.js';
import { iGa, euroRo, finalConsonant } from '../ordinance/josa.js';
import { placeKey } from './index.js';
import { escRe as esc, compact } from '../bill/text.js';
const eunNeun = (w) => (finalConsonant(w) ? '은' : '는');
import { loadMinistries, ministryEdits } from './ministries.js';
import { orNamesRo } from './split-pick.js';

const TYPO_MIN = 0.8, TYPO_GAP = 0.15;
const DOTS = /[ㆍ·‧∙•․・･⋅⸱．\u0387\uF09E\uF0A0]/;
// 조례에 적힌 모양 그대로 찾는다: 띄어쓰기 유무, 가운뎃점(ㆍ·) 차이, 반각·겹낫표(｢주택법｣『주택법』)를 허용.
// 뒤에 붙은 조사도 함께 읽어 새 이름의 받침에 맞춘다 (“「…법」으로” → “「…법률」로”)
// 조사는 긴 것부터 맞춘다(“이라”를 “이”로 읽지 않게) — 받침 있는 꼴·없는 꼴의 짝은 JOSA_PAIRS
const flexible = (name) => new RegExp(`[「｢⌜『]${[...name.replace(/\s+/g, '')].map((c) => (DOTS.test(c) ? '[ㆍ·‧∙•․・･⋅⸱．\u0387\uF09E\uF0A0]' : esc(c))).join('\\s*')}[」｣⌟』](?:(으로|로|이든지|든지|이나|이며|이라|이란|은|는|을|를|과|와|나|며|라|란|이|가)(?=[^가-힣]|서|써|의|부터|는|도|만|고|$))?`, 'g');
const JOSA_PAIRS = [['이', '가'], ['은', '는'], ['을', '를'], ['과', '와'], ['이나', '나'], ['이며', '며'], ['이라', '라'], ['이란', '란'], ['이든지', '든지']];
function josaFor(j, word) {
  const f = finalConsonant(word);
  if (f == null) return j;
  if (j === '으로' || j === '로') return euroRo(word);
  const pair = JOSA_PAIRS.find((p) => p.includes(j));
  return pair ? (f ? pair[0] : pair[1]) : j;
}

/**
 * 한 이슈를 고칠 수 있으면 { from, to, kind, locs }
 * 전부개정된 법령의 조·항·호를 인용한 제명 변경은 고치지 않는다 — 같은 번호에 다른 내용이 들어섰을 수 있어
 * 이름만 바꾸면 틀린 인용이 결재 문서에 그대로 남는다 (「소방시설법」 제9조: 내화 시설 → 성능위주설계평가단)
 */
export function fixFor(issue) {
  const f = fixOf(issue);
  // 바꿀 이름이 같으면(띄어쓰기·가운뎃점만 다름) 고칠 것이 없다 — “「X」”를 “「X」”로 하는 개정문을 만들지 않게
  return f && (f.kind === 'bracket' || !sameName(f.from, f.to)) ? f : null;
}
const sameName = (a, b) => a.replace(/[\s「」ㆍ·‧∙•․・･⋅⸱．\u0387\uF09E\uF0A0]/g, '') === b.replace(/[\s「」ㆍ·‧∙•․・･⋅⸱．\u0387\uF09E\uF0A0]/g, '');
function fixOf(issue) {
  if (issue.type === 'renamed' && issue.current) {
    // 별표만 인용했어도 전부개정 뒤엔 별표 번호가 바뀌었을 수 있다
    if (issue.wholeRevision && (issue.locs?.length || issue.annex)) return null;
    return { from: issue.law, to: issue.current, kind: 'renamed', locs: issue.locs ?? [], locTitles: issue.locTitles ?? [] };
  }
  // 우리 자치법규의 제명 변경 — 그 자치법규 부칙에 옛 이름이 남아 있어 확인된 것
  if (issue.type === 'localMissing' && issue.renamedLocal) return { from: issue.law, to: issue.renamedLocal, kind: 'localRenamed' };
  if (issue.type === 'bracket' && issue.unclosed) return { from: issue.unclosed.find, to: issue.unclosed.replace, kind: 'bracket' };
  // 약칭을 “「특별법」”처럼 낫표째 정한 자치법규는 이름을 바꾸면 정의 문장(이하 “「…」”이라 한다)까지 바뀌어 사람 몫
  // (자치법규가 스스로 정한 약칭을 낫표에 넣은 것(selfAbbrev — 참고)도 같은 방법으로 고친다)
  if ((issue.type === 'abbrev' || issue.type === 'selfAbbrev') && issue.current && !issue.aliasQuoted) return { from: issue.law, to: issue.current, kind: 'abbrev' };
  // “법”이 빠진 이름(「국가기술자격」)은 현행 법령과 꼭 맞는 이름으로 — 닮은 이름 정정처럼 “검토필요”를 붙인다.
  // 조사가 낫표 안에 든 것(「주민등록법에」)은 조사를 낫표 밖으로 옮겨야 해서 이름 바꾸기로는 못 고친다(사람 몫)
  if (issue.type === 'nameTypo') return issue.current && !issue.typo?.josa ? { from: issue.law, to: issue.current, kind: 'typo' } : null;
  // “제2조의4호” → “제2조제4호”(그 호가 현행에 있을 때) 또는 “제44조의2”(호는 없고 그 가지조가 있을 때) 표기 정정
  // 그 호도 가지조도 현행에 있어 어느 쪽인지 모르면(24차 C7) 사람 몫
  if (issue.type === 'joHo' && issue.typo) return issue.typo.ambiguous ? null : { from: issue.typo.from, to: issue.typo.to, kind: 'joHo', ...(issue.article?.label && { labels: [issue.article.label] }) };
  // 폐지된 법령은 대체 법령의 조 번호가 달라 이름만 바꾸면 틀린 인용이 남는다 — 사람 몫
  if (issue.successor) return null;
  // 그런 이름의 법령이 없고 여러 법령에 나뉜 것(「지방공무원법 시행령」)은 이름이 닮은 법령으로 고치지 않는다 — 사람 몫
  if (issue.split) return null;
  if (['notFound', 'adminNotFound', 'localMissing'].includes(issue.type) && issue.similar?.length) {
    // 가장 닮은 것이 충분히 닮고(0.8), 둘째와 뚜렷이 차이 날 때만 — 「정부출연기관…」처럼 후보가 둘 다 그럴듯하면 고치지 않는다
    const [best, second] = issue.similar.map((s) => (typeof s === 'string' ? { name: s, score: nameSimilarity(issue.law, s) } : s)).sort((a, b) => b.score - a.score);
    // 법령 종류(법률·시행령·시행규칙·규정·훈령 …)나 소관 부처가 바뀌는 고침은 이름이 닮아도 사람 몫 (24차 C4:
    // 「…특별법 시행규칙규칙」→법률, 「정보통신 보안업무 규정」→「경찰 정보통신 보안업무 규칙」), “○○법령”은 하위법령까지 뜻해 고치지 않는다
    const sameKind = issue.type === 'localMissing' || (lawKind(issue.law) === lawKind(best.name) && !/법령$/.test(compactName(issue.law)) && !newOffice(issue.law, best.name));
    if (sameKind && best.score >= TYPO_MIN && (!second || best.score - second.score >= TYPO_GAP)) return { from: issue.law, to: best.name, kind: { localMissing: 'local', adminNotFound: 'admin' }[issue.type] ?? 'typo' };
  }
  return null;
}
const compactName = (n) => String(n ?? '').replace(/\s+/g, '');
/**
 * 옛 제명에만 있던 낱말을 조례 문장(낫표 안 이름은 빼고)이 쓰는지 — 「농어업ㆍ농어촌 및 식품산업기본법」→「농업ㆍ농촌 …」의 “농어업”,
 * 「신에너지 및 재생에너지 …법」→「재생에너지 …법」의 “신에너지”
 */
export function droppedWordUsed(from, to, context) {
  const words = (n) => String(n ?? '').split(/[\sㆍ·,및]+/).map((w) => w.replace(/(?:에|의|에관한|을|를)$/, '')).filter((w) => w.length >= 2);
  const nodot = (n) => compactName(n).replace(/[ㆍ·‧∙•․・･⋅⸱．\u0387\uF09E\uF0A0]/g, '');
  const kept = nodot(to);
  // 새 이름이 옛 이름에서 글자를 빼기만 한 꼴일 때만(내용을 떼어 냄) — 「공용차량 관리 규정」→「공무용 차량 관리 규정」 같은 이름 바꿈은 아니다
  const old = nodot(from);
  let i = 0;
  for (const c of old) if (c === kept[i]) i++;
  if (i < kept.length) return false;
  const dropped = words(from).filter((w) => !kept.includes(w) && !/(?:법|법률|령|규칙|규정|특별조치|기본|관한)$/.test(w));
  const ctx = compactName(String(context ?? '').replace(/「[^」]*」/g, ' '));
  return dropped.some((w) => ctx.includes(w));
}
/** 법령 종류 — 꼬리 오기(“시행규칙규칙”, “시향령”)는 바로잡고 본다 */
export function lawKind(n) {
  const k = compactName(n).replace(/시행규칙규칙$/, '시행규칙').replace(/시향령$/, '시행령').replace(/법규칙$/, '법시행규칙');
  return /시행규칙$/.test(k) ? '시행규칙' : /시행령$/.test(k) ? '시행령' : /(?:법|법률)$/.test(k) ? '법률'
    : /(?:훈령|예규|고시|지침|기준|요령)$/.test(k) ? '행정규칙' : /규정$/.test(k) ? '규정' : /규칙$/.test(k) ? '규칙' : '기타';
}
// 후보 앞머리에 원래 이름에 없던 부처·기관(경찰·국방·법무 …)이 붙었으면 다른 기관의 규칙
const OFFICE = /^(?:경찰|해양경찰|국방|육군|해군|공군|법무|검찰|교정|소방|국가정보원|관세|국세|조달|통계|병무|산림|기상|특허|문화재|국가유산)/;
const newOffice = (from, to) => (compactName(to).match(OFFICE)?.[0] ?? '') !== (compactName(from).match(OFFICE)?.[0] ?? '');

/**
 * 검진 이슈 → 자치법규마다 고칠 것 { groups: [{ ordinance, fixes: [{ ...fix, issues }] }], manual: [사람이 볼 이슈] }
 * 한 자치법규 안에서 전부개정된 법령의 조문을 한 곳이라도 인용했으면 그 법령의 이름은 그 자치법규에서 통째로 사람 몫이다 —
 * 이름 바꾸기는 그 이름이 나오는 곳을 모두 바꾸므로, 조문 없이 인용한 제1조만 고쳐도 제7조의 조문 인용까지 바뀐다.
 */
export function planFixes(issues) {
  const blocked = new Set(issues.filter((x) => x.type === 'renamed' && x.wholeRevision && (x.locs?.length || x.annex)).map((x) => `${x.ordinance.mst}|${x.law}`));
  // 같은 자치법규가 새 이름 법령의 삭제·없는 조·항·호·목도 인용하면 이름만 바꾼 개정문이 틀린 인용을 담는다 — 경고가 아니라 자동에서 뺀다
  // (24차 C6·C8: 「재생에너지법」 제2조제1호(신에너지 삭제), 「농업ㆍ농촌 및 식품산업 기본법」 제3조제1호가목(목 없음))
  const broken = new Set(issues.filter((x) => ['deletedArticle', 'deletedPart', 'missingArticle', 'missingPart', 'changedPart', 'changedArticle', 'namedPart', 'renamedPart', 'movedPart'].includes(x.type) && x.current).map((x) => `${x.ordinance.mst}|${x.current}`));
  for (const x of issues) if (x.type === 'renamed' && broken.has(`${x.ordinance.mst}|${x.current}`)) blocked.add(`${x.ordinance.mst}|${x.law}`);
  // 분법: 인용한 내용이 이름을 이어받은 법이 아닌 다른 법으로 간 것이 뚜렷하면(split.pick) 이름만 바꾸면 틀린 법을 가리킨다 — 사람 몫
  // (「부동산 가격공시 및 감정평가에 관한 법률」의 감정평가 절차 → 「감정평가 및 감정평가사에 관한 법률」, 서울 SH08)
  for (const x of issues) if (x.type === 'renamed' && x.split?.pick && x.split.pick !== x.current) blocked.add(`${x.ordinance.mst}|${x.law}`);
  // 내용을 떼어 낸 “사실상 분법”: 옛 이름에만 있던 낱말(“농어업”, “신에너지”)을 조례 문장이 쓰면 이름만 바꾸면 뜻이 좁아진다 (24차 C8)
  //   약칭으로만 쓴 조(aliasUses)의 문장도 함께 본다
  for (const x of issues) if (x.type === 'renamed' && x.current && droppedWordUsed(x.law, x.current, [x.context, ...(x.aliasUses ?? []).map((a) => a.context)].join(' '))) blocked.add(`${x.ordinance.mst}|${x.law}`);
  // 막힌 법령을 약칭(「…법」)으로 인용한 곳도 같이 막는다 — 약칭만 새 이름으로 바꾸면 같은 문제가 남는다
  const blockedTo = new Set(issues.filter((x) => x.type === 'renamed' && blocked.has(`${x.ordinance.mst}|${x.law}`)).map((x) => `${x.ordinance.mst}|${x.current}`));
  const byOrd = new Map();
  const manual = [];
  for (const x of issues) {
    // 고칠 것이 없는 참고(법제처에 없는 지침, 시행 예정인 조·항·호)는 “사람이 고칠 인용”에도 넣지 않는다
    if (x.type === 'guide' || x.type === 'upcomingPart' || x.type === 'soonGone') continue;
    // 별표에서 읽은 인용은 조문 고치기로 바뀌지 않는다 — 사람 몫
    if (x.fromAnnex) { manual.push(x); continue; }
    // 낫표 누락은 이름을 바꾸지 않고 닫는 낫표만 넣으므로 막힌 법령이어도 고친다
    const raw = fixFor(x);
    const f = raw && raw.kind !== 'bracket' && (blocked.has(`${x.ordinance.mst}|${x.law}`) || (raw.kind === 'abbrev' && blockedTo.has(`${x.ordinance.mst}|${raw.to}`))) ? null : raw;
    if (!f) { manual.push(x); continue; }
    if (!byOrd.has(x.ordinance.mst)) byOrd.set(x.ordinance.mst, { ordinance: x.ordinance, fixes: [] });
    const g = byOrd.get(x.ordinance.mst);
    const same = g.fixes.find((y) => y.from === f.from && y.to === f.to && y.kind === f.kind);
    if (same) { same.locs = [...new Set([...(same.locs ?? []), ...(f.locs ?? [])])]; same.labels = same.labels && f.labels ? [...new Set([...same.labels, ...f.labels])] : undefined; /* 조를 모르는 것과 합치면 조 제한을 푼다(24차 C7) */ same.issues.push(x); } else g.fixes.push({ ...f, issues: [x] });
  }
  // 같은 “제2조의4호”를 법마다 다르게 고쳐야 하면(가법은 제2조제4호, 나법은 제2조의4) 글자만으로는 가를 수 없다 — 사람 몫
  for (const g of byOrd.values()) {
    const clash = g.fixes.filter((y) => y.kind === 'joHo' && g.fixes.some((z) => z !== y && z.kind === 'joHo' && z.from === y.from && z.to !== y.to));
    for (const y of clash) manual.push(...y.issues);
    g.fixes = g.fixes.filter((y) => !clash.includes(y));
  }
  return { groups: [...byOrd.values()].filter((g) => g.fixes.length), manual };
}

/**
 * 옛 중앙부처 이름 가운데 문구만 바꾸면 되는 것 — 검진의 용어·충돌 묶음(checkup.terms)에서 ‘틀림’(하나로 이어진 개편)만
 * @returns [{ ordinance, fixes: [{ from: 옛 이름, to: 지금 이름, kind: 'ministry', entry, note, issues: [] }] }]
 */
export function ministryFixes(terms = []) {
  const table = new Map(loadMinistries().map((m) => [m.old, m]));
  const out = [];
  for (const g of terms ?? []) {
    const fixes = [];
    for (const x of g.items ?? []) {
      if (x.kind !== 'ministry' || x.verdict !== 'sure' || !x.ministry?.single || !x.ministry.new?.[0]) continue;
      // 근거 조항으로 확인한 곳(ministries.js refineMinistries) — 그 조의 그 문장만 바꾼다
      //   나뉜 개편을 좁힌 것(narrowed)은 그 문장에서만, 하나로 이어진 개편의 “고시한” 자리는 그 문장에서만 낮춘 자리까지
      const narrowed = x.ministry.narrowed === true;
      const scope = x.basis?.sentences?.length ? { label: x.where, sentences: x.basis.sentences } : null;
      if (narrowed && !scope) continue;
      const same = fixes.find((f) => f.from === x.ministry.old && !!f.narrowed === narrowed && (!narrowed || f.to === x.ministry.new[0]));
      if (same) { if (scope) { same.scopes = [...(same.scopes ?? []), scope]; same.basis ??= x.basis; } continue; }
      // 표가 그 뒤에 바뀌었어도 검진 때의 판단(옛 이름 → 지금 이름)을 따른다. 걸러 낼 규칙(strict)은 지금 표의 것을
      const entry = { ...(table.get(x.ministry.old) ?? {}), ...x.ministry };
      fixes.push({ from: entry.old, to: entry.new[0], kind: 'ministry', entry, ...(entry.note ? { note: entry.note } : {}), ...(narrowed ? { narrowed } : {}), ...(scope ? { scopes: [scope], basis: x.basis } : {}), issues: [] });
    }
    if (fixes.length) out.push({ ordinance: g.ordinance, fixes });
  }
  return out;
}

/**
 * 인용 오류마다 ‘정비안 만들기’가 다루는가 — Map(placeKey → 'auto' 정비안에 들어감 | 'manual' 사람이 고칠 곳).
 * 보고서 항목의 표시에만 쓴다(판정·숫자와 무관). 두 목록에 다 있으면 사람 몫으로
 */
export function fixPlaces(checkup) {
  const { groups, manual } = planFixes(checkup.issues ?? []);
  const out = new Map();
  for (const g of groups) for (const f of g.fixes) for (const x of f.issues ?? []) out.set(placeKey(x), 'auto');
  for (const x of manual) out.set(placeKey(x), 'manual');
  return out;
}

/** 검진 결과 → 정비 계획 — 인용 이슈(planFixes)에 옛 중앙부처 이름을 더한다. { groups, manual } */
export function planCheckupFixes(checkup) {
  const { groups, manual } = planFixes(checkup.issues ?? []);
  for (const g of ministryFixes(checkup.terms)) {
    const same = groups.find((x) => x.ordinance.mst === g.ordinance.mst);
    if (same) same.fixes.push(...g.fixes); else groups.push(g);
  }
  return { groups, manual };
}

export const KIND_LABEL = { ministry: '중앙행정기관 명칭 변경', joHo: '조·호 표기 정정', renamed: '제명 변경', abbrev: '약칭을 정식 제명으로', bracket: '낫표 누락 정정', typo: '법령명 오기 정정', admin: '고시·지침명 정정', local: '자치법규명 정정', localRenamed: '자치법규 제명 변경' };

/** 과거 판을 일부러 인용한 자리 — 앞에 “종전의·구·개정되기 전의”, 뒤에 “(법률 제○호)” */
export function pastEdition(text, m) {
  const before = text.slice(Math.max(0, m.index - 20), m.index), after = text.slice(m.index + m[0].length, m.index + m[0].length + 30);
  return /(?:종전의?|구|舊|개정되기\s*전의?|폐지되기\s*전의?)\s*$/.test(before) || /^\s*\(\s*(?:법률|대통령령|총리령|[가-힣]+부령)\s*제\s*\d+호/.test(after);
}

/** 자치법규 구조 + 고칠 것 → 수정 지시 (그 이름이 든 항·호마다 replace) */
/**
 * 따온 글귀의 출처 — “영 제18조제1항 단서 중 “…”” 앞의 참조를 조례가 정한 약칭(“영”)까지 풀어
 * “「지방공무원 여비 규정」 제18조제1항 단서”로 (38차 3-1). 못 풀면 적힌 그대로, 참조가 없으면 null
 */
export function quotedSource(before, st) {
  const m = before.match(/(「[^」]+」|같은\s*법\s*(?:시행령|시행규칙)|[가-힣]{1,6})\s*(제\d+조(?:의\d+)?(?:제\d+항)?(?:제\d+호)?(?:\s*(?:본문|단서|전단|후단))?)\s*중\s*[“"][^”"]*$/);
  if (!m) return null;
  if (m[1].startsWith('「')) return `${m[1]} ${m[2]}`;
  // “같은 법 시행령” — 바로 앞에 인용한 「법」의 시행령(39차 1-2)
  const same = m[1].match(/^같은\s*법\s*(시행령|시행규칙)$/);
  if (same) {
    const law = [...before.slice(0, before.length - m[0].length).matchAll(/「([^」]+)」/g)].at(-1)?.[1];
    return law ? `「${law} ${same[1]}」 ${m[2]}` : `${m[1]} ${m[2]}`;
  }
  const all = (st.units ?? []).map((u) => u.text).join('\n');
  // 약칭 정의: “「…」(이하 “영”이라 한다)” 또는 정의 조의 ““영”이란 「…」을 말한다”
  const def = all.match(new RegExp(`「([^」]+)」[^「」\\n]{0,40}?\\(이하\\s*[“"]${esc(m[1])}[”"]\\s*(?:이)?라\\s*한다\\)`))
    ?? all.match(new RegExp(`[“"]${esc(m[1])}[”"]\\s*(?:이)?란\\s*「([^」]+)」`));
  return def ? `「${def[1]}」 ${m[2]}` : `${m[1]} ${m[2]}`;
}

/** 근거 조항으로 확인한 문장이 든 항·호인지 — 같은 조이고, 그 문장(조 머리·항 번호를 뗀 글)이 이 단위의 글에 들어 있을 때 */
const noTag = (s) => String(s ?? '').replace(/<(?:개정|신설|본조신설|전문개정|제목개정|종전)[^>]*>/g, '');
const sentenceCore = (s) => compact(noTag(s)).replace(/^제\d+조(?:의\d+)?(?:\([^)]*\))?/, '').replace(/^(?:[①-⑳㉑-㉟㊱-㊿]|\d+(?:의\d+)?\.|[가-하]\.)/, '');
function inScope(u, scopes) {
  if (!scopes?.length) return false;
  const label = `제${u.loc.jo}조${u.loc.joSub ? `의${u.loc.joSub}` : ''}`, text = compact(noTag(u.text));
  return scopes.some((s) => s.label === label && s.sentences.some((t) => { const core = sentenceCore(t); return core.length >= 8 && text.includes(core); }));
}

export function editsFor(st, fixes) {
  const edits = [], used = [];
  for (const f of fixes) {
    // 낫표 누락: 적힌 글자 그대로(「…법률 제38조) 찾아 닫는 낫표를 넣는다
    // 조·호 표기: “제2조의4호”도 적힌 글자 그대로 — 다른 법령 인용과 섞이지 않게 그 인용이 있던 조 안에서만 (24차 K2: 낫표 이름만 찾아 늘 빠지던 것)
    if (f.kind === 'bracket' || f.kind === 'joHo') {
      const inArticle = (u) => f.kind !== 'joHo' || !f.labels || f.labels.includes(`제${u.loc.jo}조${u.loc.joSub ? `의${u.loc.joSub}` : ''}`);
      const units = st.units.filter((u) => u.text.includes(f.from) && inArticle(u)).map((u) => u.key);
      const longer = f.kind === 'joHo' && st.units.some((u) => units.includes(u.key) && new RegExp(`${esc(f.from)}(?:\\d|의\\s*\\d|선)`).test(u.text));
      if (longer) continue;
      for (const k of units) edits.push({ type: 'replace', target: k, find: f.from, replace: f.to });
      if (units.length) used.push({ ...f, units });
      continue;
    }
    // 옛 중앙부처 이름: 낫표 밖 글자를 바꾼다. 직위·조사가 달라지는 곳(“중소기업청장”→“중소벤처기업부장관”)은 그 글자째로 따로 적는다
    if (f.kind === 'ministry') {
      const byPair = new Map(); // “찾을 글→바꿀 글” → 그 항·호들
      for (const u of st.units) {
        const scoped = inScope(u, f.scopes);
        if (f.narrowed && !scoped) continue;
        for (const e of ministryEdits(u.text, f.entry, { acted: scoped }) ?? []) {
          edits.push({ type: 'replace', target: u.key, find: e.find, replace: e.replace });
          const k = `${e.find}\u0000${e.replace}`;
          byPair.set(k, [...(byPair.get(k) ?? []), u.key]);
        }
      }
      for (const [k, units] of byPair) { const [from, to] = k.split('\u0000'); used.push({ ...f, from, to, name: f.from, units: [...new Set(units)] }); }
      continue;
    }
    const units = [], found = [], kept = [];
    let quoted = null;
    for (const u of st.units) {
      const seen = new Set(), here = [];
      for (const m of u.text.matchAll(flexible(f.from))) {
        if (f.kind === 'renamed' && pastEdition(u.text, m)) { kept.push(u.key); continue; }
        // “영 제18조제1항 단서 중 “「…」 제4조 및 별표 1”은 …로 본다”처럼 다른 법령의 글귀를 따옴표로 따온 자리 — 이름만 바꾸면 따온 글귀와 어긋날 수 있다(36차 2-2)
        if (/중\s*[“"][^”"]*$/.test(u.text.slice(0, m.index))) quoted = quotedSource(u.text.slice(0, m.index), st) ?? quoted ?? true;
        // 조례에 실제로 적힌 이름(띄어쓰기·가운뎃점이 이슈의 이름과 다를 수 있다) — 별표 “현행” 칸·주요내용에 그대로
        const written = m[0].slice(1, m[0].search(/[」｣⌟』]/));
        if (!found.some((x) => x.unit === u.key && x.text === written)) found.push({ unit: u.key, text: written });
        // 조사는 받침이 달라질 때만 함께 바꾼다 (대비표에 바뀐 곳만 보이게)
        const j = m[1], nj = j ? josaFor(j, f.to) : null;
        const [find, replace] = j && nj !== j ? [m[0], `「${f.to}」${nj}`] : [m[0].slice(0, m[0].length - (j?.length ?? 0)), `「${f.to}」`];
        if (seen.has(find)) continue;
        seen.add(find);
        here.push({ type: 'replace', target: u.key, find, replace });
        units.push(u.key);
      }
      // 조사까지 든 긴 것부터: 짧은 “「옛 이름」”을 먼저 바꾸면 “「옛 이름」로”까지 바뀌어 조사를 맞출 곳이 사라진다
      edits.push(...here.sort((a, b) => b.find.length - a.find.length));
    }
    if (units.length) used.push({ ...f, units: [...new Set(units)], found, ...(quoted ? { quoted } : {}), ...(kept.length ? { kept: [...new Set(kept)] } : {}) });
  }
  return { edits, used };
}

/**
 * 고친 곳을 실제 적힌 글자별로 나눈다 — [{ from: 적힌 이름, units }]. 모든 곳이 같은 글자면 하나.
 * (익산 「제안제도 운영조례」: 제6조제2호 “직무발명 의 처분”, 제24조제2항 “직무발명의 처분” — 별표 “현행” 칸에 조례에 없는 글자를 적지 않게)
 */
export function writtenForms(u) {
  if (!u.found?.length) return [{ from: u.from, units: u.units }];
  const by = new Map();
  for (const { unit, text } of u.found) {
    if (!by.has(text)) by.set(text, []);
    if (!by.get(text).includes(unit)) by.get(text).push(unit);
  }
  return [...by].map(([from, units]) => ({ from, units }));
}

/**
 * 이름만 바꾸면 안 될 수 있는 경우 — 결재 전에 사람이 볼 것
 *   같은 자치법규에 그 법령의 삭제·없는 조문 인용이 함께 있음 (신에너지 정의 호가 삭제된 「재생에너지법」처럼)
 *   이름이 크게 바뀐 법령(닮음 0.7 미만)의 조문을 인용함 — 제도 자체가 바뀌었을 수 있음
 *   옛 이름 뒤 전부개정이 있었음(조문 없이 이름만 인용해 자동으로 고친 것) — 조례 문장에 남은 옛 법의 제도·계획 이름이
 *     현행 법에 없을 수 있음 (「저출산ㆍ고령사회기본법」에 따른 저출산ㆍ고령사회시행계획 → 현행 「인구전략기본법」은 “지방시행계획”)
 * @returns { text, tag(비고 괄호: 인용 조문 | 전부개정) } | null
 */
export function cautionOf(u, otherIssues) {
  // 근거 조항으로 확인해 바꾼 곳 — 어느 조항의 지금 글귀를 보고 정했는지 적는다
  if (u.kind === 'ministry' && u.basis) {
    const by = `근거: 「${u.basis.law}」 ${u.basis.where} 현행(“${u.basis.quote}”)`;
    const at = [...new Set((u.scopes ?? []).map((s) => s.label))].join(', ');
    return u.narrowed
      ? { tag: '근거 조항', text: `“${u.name ?? u.from}”${iGa(u.name ?? u.from)} 여러 기관으로 나뉜 이름이라 근거 조항의 지금 이름으로 바꿨습니다 — ${by}. 조문의 사무가 그 조항의 것이 맞는지 확인하세요` }
      : { tag: '근거 조항', text: `${at}의 “${u.name ?? u.from}”${eunNeun(u.name ?? u.from)} 그때 한 고시·지정을 가리킨 문장이지만 근거 조항이 지금 이름으로 적고 있어 함께 바꿨습니다 — ${by}${u.note ? `. ${u.note}` : ''}` };
  }
  if (u.kind === 'ministry') return u.note ? { tag: '소관 확인', text: `“${u.name ?? u.from}”의 사무 일부는 다른 기관으로 갔습니다 — ${u.note}` } : null;
  if (u.quoted) return { tag: '인용 글귀', text: `「${u.from}」${iGa(u.from)} 다른 법령의 글귀를 따옴표로 따온 준용 문장(“… 중 “…”은 “…”으로 본다”) 안에 있습니다 — 이름만 바꾸지 말고 ${typeof u.quoted === 'string' ? `${u.quoted}의` : '따온 법령 조문의'} 현행 글귀와 맞추세요` };
  if (u.kind !== 'renamed') return null;
  // 분법(config/split-laws.json) — 이름을 이어받은 법이 아니라 새 법으로 옮겨 간 내용일 수 있다(41차 2-1)
  const split = u.issues?.find((x) => x.split)?.split;
  // 인용한 내용이 간 법령을 골랐으면(split-pick.js) 그 법령으로, 못 골랐으면 후보를 모두 — 다른 법으로 간 것은 planFixes가 자동에서 뺀다
  if (split?.pick === u.to) return { tag: '분법', text: `「${u.from}」${iGa(u.from)} ${split.date} 나뉘었습니다 — 이 문장이 인용한 내용은 이름을 이어받은 「${u.to}」에 있는 것으로 보입니다. 조 번호와 내용이 맞는지 확인하세요` };
  if (split) return { tag: '분법', text: `「${u.from}」${iGa(u.from)} ${split.date} ${orNamesRo(split.candidates ?? [u.to, ...split.also])} 나뉘었습니다 — 인용한 내용에 맞는 쪽을 고르세요` };
  const same = otherIssues.filter((m) => m.current === u.to && m.where);
  if (same.length) return { tag: '인용 조문', text: `「${u.to}」의 ${[...new Set(same.map((m) => m.where))].join(', ')} 인용은 현행에서 삭제되었거나 없습니다 — 이름만 바꾸지 말고 인용 내용을 함께 고치세요` };
  if (u.locs?.length && nameSimilarity(u.from, u.to) < 0.7) return { tag: '인용 조문', text: `「${u.from}」${iGa(u.from)} 「${u.to}」${euroRo(u.to)} 크게 바뀌었습니다 — 조례 내용이 인용한 조의 현행 내용과 맞는지 확인하세요 (현행: ${(u.locTitles?.length ? u.locTitles : u.locs).join(', ')})` };
  // 연혁 판정(api.js)은 이름이 두 번 이상 바뀌어 사이 판을 다 못 본 경우도 전부개정으로 본다 — 문장은 둘 다 맞게
  if (u.issues?.some((x) => x.wholeRevision)) return { tag: '전부개정', text: `「${u.from}」${iGa(u.from)} 「${u.to}」${euroRo(u.to)} 바뀌는 사이 전부개정되었거나 제명이 여러 번 바뀌었습니다 — 이 문장에 함께 쓴 옛 법의 제도·계획·기관 이름이 「${u.to}」에 그대로 있는지 확인하세요` };
  if (u.kept?.length) return { tag: '과거 판 인용', text: `${u.kept.join(', ')}의 「${u.from}」${eunNeun(u.from)} 개정 전 판을 가리키는 인용(“종전의”, “법률 제○호”)으로 보여 그대로 두었습니다 — 맞는지 확인하세요` };
  return null;
}
export function cautions(used, otherIssues) {
  return used.map((u) => cautionOf(u, otherIssues)?.text).filter(Boolean);
}

/** 제안이유·주요내용 (법제 문체) */
export function reasonFor(kind, used) {
  const has = (k) => used.some((u) => u.kind === k);
  const renamed = used.filter((u) => u.kind === 'renamed');
  const cause = renamed.length === 1 ? `「${renamed[0].from}」${iGa(renamed[0].from)} 「${renamed[0].to}」${euroRo(renamed[0].to)} 제명이 변경됨에 따라 `
    : renamed.length ? `「${renamed[0].from}」 등 ${renamed.length}개 법령의 제명이 변경됨에 따라 ` : '';
  // 할 일(어간): “…정비하” + 고/려는, “…바로잡” + 고/으려는
  const acts = [
    ...(renamed.length ? ['인용하는 법령명을 현행 법령명으로 정비하'] : []),
    ...(has('bracket') ? ['인용 법령명의 낫표 누락을 바로잡'] : []),
    ...(has('abbrev') ? ['약칭으로 인용한 법령을 정식 제명으로 정비하'] : []),
    ...(has('typo') ? ['인용하는 법령명의 오기를 바로잡'] : []),
    ...(has('admin') ? ['인용하는 고시·지침의 이름을 현행 이름으로 바로잡'] : []),
    ...(has('local') || has('localRenamed') ? ['인용하는 자치법규의 제명을 현행 제명으로 바로잡'] : []),
    ...(has('joHo') ? ['인용 조문의 표기를 바로잡'] : []),
    ...(has('ministry') ? ['정부조직 개편으로 바뀐 중앙행정기관의 명칭을 현행 명칭으로 정비하'] : []),
  ];
  const last = acts.at(-1);
  const reason = `${cause}이 ${kind}에서 ${[...acts.slice(0, -1).map((a) => a + '고'), last + (last.endsWith('하') ? '려는' : '으려는')].join(', ')} 것임.`;
  // 낫표 누락은 적힌 글자 그대로 보여 준다 (이미 「가 들어 있음)
  const q = (u, n) => (u.kind === 'bracket' ? n : u.kind === 'joHo' || u.kind === 'ministry' ? `“${n}”` : `「${n}」`);
  // 현행 쪽은 조례에 실제로 적힌 글자 그대로 — 곳마다 다르게 적혔으면 나눠서
  const mainPoints = used.flatMap((u) => writtenForms(u).map((w) => `${KIND_LABEL[u.kind]}: ${q(u, w.from)} → ${q(u, u.to)} (${w.units.join(', ')})`));
  return { reason, mainPoints };
}

/**
 * @param checkup runCheckup 결과
 * @returns { packages: [{ ordinance, used, files, warnings, rejected }], manual: [이슈], failed: [{ ordinance, error }] }
 */
export async function runFix(checkup, { outDir, noticeDate = null, log = () => {} } = {}) {
  const { groups, manual } = planCheckupFixes(checkup);
  // 사람이 볼 곳은 정비하면서 늘 수 있으므로(조문에 이름이 글자로 없는 것) 수는 끝에서 — 보고서·화면과 같은 셈(곳 = placeKey)
  log(`자동 정비 대상 ${groups.length}건 (이름 변경·오기·옛 중앙부처 이름)`);
  const packages = [], failed = [];
  let i = 0;
  for (const { ordinance, fixes } of groups) {
    log(`[${++i}/${groups.length}] ${ordinance.name}`);
    try {
      const st = structureOrdinance(await getOrdinance(ordinance.mst), { glued: true }); // 정비안을 만드는 runAmend와 같은 방법으로 읽어야 자리가 맞는다
      const { edits, used } = editsFor(st, fixes);
      // 조문에 그 이름이 글자로 없으면(“같은 법 시행령”으로만 인용) 바꿀 문구가 없다 — 사람이 볼 목록으로
      for (const f of fixes) if (!used.some((u) => (u.name ?? u.from) === f.from)) manual.push(...f.issues);
      if (!edits.length) continue;
      const kind = /규칙$/.test(st.name) ? '규칙' : '조례';
      const { reason, mainPoints } = reasonFor(kind, used);
      const warnings = [
        ...(used.some((u) => u.kind === 'typo') ? ['법령명 오기 정정은 이름이 아주 닮은 현행 법령으로 고친 것입니다 — 맞는 법령인지 담당자가 확인하세요'] : []),
        ...(used.some((u) => u.kind === 'admin') ? ['고시·지침명 정정은 이름이 아주 닮은 현행 행정규칙으로 고친 것입니다 — 맞는 고시·지침인지 담당자가 확인하세요'] : []),
        ...(used.some((u) => u.kind === 'local') ? ['자치법규명 정정은 이름이 아주 닮은 우리 현행 자치법규로 고친 것입니다 — 맞는 자치법규인지 담당자가 확인하세요'] : []),
        ...cautions(used, manual.filter((m) => m.ordinance.mst === ordinance.mst)),
      ];
      const res = await runAmend({
        query: ordinance.mst, outDir, noticeDate, log: () => {}, editsFrom: '건강검진 정비(규칙으로 만든 수정 지시)',
        trustedNames: used.filter((u) => u.kind !== 'ministry').map((u) => u.to), // 검진이 법제처 자료로 고른 새 이름 — 인용 확인에서 다시 조회하지 않는다
        edits: {
          edits, summary: mainPoints.join(' / '), reason, main_points: mainPoints, addenda: [`이 ${kind}${kind === '규칙' ? '은' : '는'} 공포한 날부터 시행한다.`],
          warnings,
        },
      });
      if (!res.pkg) { failed.push({ ordinance, error: res.draft.rejected.map((r) => `${r.edit.target}: ${r.message}`).join(' / ') || '고칠 조문 없음' }); continue; }
      packages.push({ ordinance, used, files: res.pkg.files, warnings: res.pkg.warnings, rejected: res.draft.rejected.map((r) => `${r.edit.target}: ${r.message}`), check: res.pkg.check.summary });
      log(`    ${used.map((u) => (u.kind === 'ministry' ? `“${u.from}”→“${u.to}”` : `「${u.from}」→「${u.to}」`)).join(', ')} — 자체 대조 ${res.pkg.check.summary.opsOk}/${res.pkg.check.summary.ops}${res.pkg.warnings.length ? ' · 검토 필요' : ''}`);
    } catch (e) { failed.push({ ordinance, error: e.message }); log(`    실패: ${e.message}`); }
  }
  log(`정비안 ${packages.length}건 · 사람이 고칠 인용 ${new Set(manual.map(placeKey)).size}곳`); // 보고서 제목과 같은 이름
  return { packages, manual, failed };
}
