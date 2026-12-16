/**
 * 위임조례 만들기 도우미 — 뼈대 초안(AI 없이, 설계 4장)
 *
 * 차례: 목적 → 맡긴 사항 조문들(상위법 조문 순서, 길라잡이 344쪽) → (다른 지자체 과반이 두었으면) 시행규칙 → 부칙
 *   정의 조는 넣지 않는다(위임조례는 상위법 용어 정의를 다시 쓰지 않음 — 길라잡이 95쪽). 다른 지자체 과반이 두었으면 ‘확인’으로만 알린다.
 * 맡긴 사항마다 글을 찾는 차례(4.2): 다른 지자체 조문 가져오기 → 길라잡이 작성례 틀(위원회·기금·사용료) → 빈 틀
 * 가져온 조문에 하는 일: 이름 바꾸기, 남은 남의 이름·숫자·날짜에 확인 표시(다른 지자체 값을 나란히), 조 번호 다시 매기기,
 *   맡기지 않은 의무 부과·권리 제한·과태료 조는 가져오지 않고 까닭과 함께 목록에(지방자치법 제28조제1항 단서, 길라잡이 53쪽)
 * 재위임 주의(4.3): 맡긴 사항을 통째로 “규칙으로 정한다”로 넘긴 조는 가져오되 확인 표시(길라잡이 79쪽, 14쪽 법제처 13-0413)
 * 출처(4.4): 조마다 basis(L 맡긴 상위법 조문, S 참고한 조례, G 길라잡이 작성례), src(어디서 왔는지 한 줄), marks(확인할 곳)
 *   한글 파일에는 조문을 깨끗하게 쓰고 출처와 확인할 곳은 붙임 한 쪽(sources)으로 둔다(사용자 결정 2번)
 * 사용자 결정 1번: 정할 수 있는 것(may)은 on이 아니면 넣지 않는다. 3번: 한 곳의 조문을 가져와 이름만 바꾸고 숫자·날짜·남의 이름에 확인 표시
 */
import { COUNTED, linesOf, splitParts } from './mandate.js';
import { baseLawName } from './decree.js';
import { peerArticlesFor } from './compare.js';
import { committeeArticles, fundArticles, feeArticles, blankArticle, GUIDE } from './forms.js';
import { topicOf } from './peers.js';
import { finalConsonant, eulReul, euroRo, iGa, eunNeun } from '../ordinance/josa.js';
import { REGIONS } from '../law/api.js';
import { rightsCandidatesOf, subjectBefore, subjectClass } from '../checkup/rights.js';

export const DRAFT_NOTE = '초안입니다. 법률 자문이 아닙니다. 붙임의 확인할 곳을 모두 본 뒤 쓰세요.';
export const RIGHTS_SKIP = '법률이 맡기지 않은 의무 부과ㆍ권리 제한이라 가져오지 않음(지방자치법 제28조제1항 단서, 길라잡이 53쪽)';
export const FINE_SKIP = '법률이 맡기지 않은 과태료ㆍ벌칙 조문이라 가져오지 않음(지방자치법 제28조제1항 단서, 길라잡이 53쪽)';
export const DUTY_CHECK = '주민 등에게 할 일을 지우거나 막는 문장일 수 있습니다 — 법률이 맡긴 범위인지 확인하세요(지방자치법 제28조제1항 단서, 길라잡이 53쪽).';
const REDELEGATE = '법이 조례로 정하라고 한 사항입니다. 중요한 내용은 조례에 쓰세요(길라잡이 79쪽, 14쪽 법제처 13-0413 의견제시 사례).';

const nsp = (s) => String(s ?? '').replace(/\s+/g, '');
const lawRank = (name) => (/시행규칙$/.test(name) ? 2 : /시행령$/.test(name) ? 1 : 0);
const atKey = (at) => { const m = String(at).match(/^제(\d+)조(?:의(\d+))?(?:제(\d+)항)?(?:제(\d+)(?:의\d+)?호)?/) ?? []; return [+m[1] || 0, +m[2] || 0, +m[3] || 0, +m[4] || 0]; };
const joLabel = (at) => String(at ?? '').match(/^제\d+조(?:의\d+)?/)?.[0] ?? '';
const curly = (s) => String(s).replace(/"([^"\n]*)"/g, '“$1”').replace(/'([^'\n]*)'/g, '‘$1’');
const isPurpose = (a) => /^목적$/.test(String(a.title ?? '').trim());

/** 받침에 맞춰 바뀐 말 뒤 조사 고치기 */
function fixJosa(text, word) {
  const f = !!finalConsonant(word);
  const pairs = [['은', '는'], ['이', '가'], ['을', '를'], ['과', '와'], ['이라', '라'], ['으로', '로']];
  return text.replace(new RegExp(`${word}(은|는|이|가|을|를|과|와)(?![가-힣])`, 'g'), (m, j) => {
    const p = pairs.find((x) => x.includes(j));
    return word + (p ? (f ? p[0] : p[1]) : j);
  });
}
/** 기관장 이름 — 광역시 → 광역시장, 도 → 도지사, 군 → 군수, 구 → 구청장 */
const headOfOrg = (org) => { const w = String(org).trim().split(/\s+/).at(-1); return /도$/.test(w) ? `${w}지사` : /군$/.test(w) ? `${w}수` : /구$/.test(w) ? `${w}청장` : `${w}장`; };
const headTitleOfOrg = (org) => { const w = String(org).trim().split(/\s+/).at(-1); return /도$/.test(w) ? '도지사' : /군$/.test(w) ? '군수' : /구$/.test(w) ? '구청장' : '시장'; };
const stemOf = (org) => String(org).trim().split(/\s+/).at(-1).replace(/(?:특별자치시|특별자치도|특별시|광역시|통합특별시|도|시|군|구)$/, '');

/**
 * 법제처 본문이 줄을 잃고 오는 경우(조 머리 “제3조(○○)”가 본문 앞에 붙고 ②·1.이 한 줄로 이어짐) — 조 머리는 떼고 항·호 앞에서 줄을 바꾼다.
 * 호는 1. 2. 3.이 차례로 나올 때만 나눈다(“2026. 1. 1.” 같은 날짜는 앞이 숫자·빈칸이라 걸리지 않음). 줄이 이미 있으면 그대로
 */
export function restoreBreaks(text) {
  let t = String(text ?? '').replace(/^\s*제\d+조(?:의\d+)?\s*\([^)]*\)\s*/, '');
  if (t.includes('\n')) return t;
  t = t.replace(/(?<=\S)\s*([②-⑳])/g, '\n$1');
  let from = 0;
  for (let k = 1; k < 40; k++) {
    const m = new RegExp(`(?<=[가-힣)」.:])${k}\\.\\s`).exec(t.slice(from));
    if (!m) break;
    const at = from + m.index;
    t = `${t.slice(0, at)}\n${t.slice(at)}`;
    from = at + 2;
  }
  return t;
}

/** 다른 지자체 조문을 우리 기관 것으로 — { text, marks } */
export function adoptText(text0, peerOrg, home) {
  let t = curly(text0);
  const marks = [];
  // 다른 조례 이름은 바꾸기 전에 적어 둔다 — 바꾼 뒤 우리 기관 이름이 되면 실제로 있는 조례인지 알 수 없다(Codex 검토 11)
  const citedOrds = [...t.matchAll(/「([^」]*조례)」/g)].map((m) => m[1]);
  const pHead = headOfOrg(peerOrg), pTitle = headTitleOfOrg(peerOrg);
  const swap = (from, to) => { if (from && from !== to && t.includes(from)) { t = t.split(from).join(to); t = fixJosa(t, to); } };
  swap(pHead, home.head);
  swap(peerOrg, home.org);
  const last = String(peerOrg).trim().split(/\s+/).at(-1);
  if (last !== peerOrg) swap(last, home.short ?? home.org);
  // 줄임말 정의(“전남광주통합특별시(이하 “통합특별시”라 한다)”, “…통합특별시장(이하 “통합특별시장”…)”) — 그 줄임말도 우리 말로
  for (const [whole, alias] of [...t.matchAll(new RegExp(`(?:${home.org}|${home.head})\\(이하\\s*“([^”]+)”(?:이?라)\\s*한다\\)`, 'g'))]) {
    if (/^(시|도|군|구|시장|도지사|군수|구청장)$/.test(alias)) continue;
    const to = whole.startsWith(home.head) ? home.headTitle : home.unit;
    if (to === home.unit) swap(`${alias}장`, home.headTitle);
    swap(alias, to);
  }
  // 정의는 다른 조에 있고 이 조에는 줄임말만(“통합특별시장은”) — 그 지자체 이름 끝의 단위 말을 우리 말로 바꾸고 알린다(우리 판단)
  const kind = (String(peerOrg).match(/(통합특별시|특별자치시|특별자치도|특별시|광역시)$/) ?? [])[1];
  if (kind && !String(home.org).endsWith(kind)) {
    for (const [from, to] of [[`${kind}장`, home.headTitle], [kind, home.unit]]) {
      const re = new RegExp(`(?<![가-힣])${from}(?![가-힣]*\\(이하)(?=[은는이가을를의에과와도로]|[^가-힣]|$)`, 'g');
      if (!re.test(t)) continue;
      t = t.replace(re, to); t = fixJosa(t, to);
      marks.push({ kind: '이름 바꿈', why: `“${from}”${eulReul(from)} “${to}”${euroRo(to)} 바꿨습니다. 뜻이 맞는지 확인하세요.` });
    }
  }
  // (이하 “시”라 한다), (이하 “도지사”라 한다) — 우리 단위·기관장 말로
  t = t.replace(/\(이하\s*“(시|도|군|구)”(이?라)\s*한다\)/g, () => `(이하 “${home.unit}”${finalConsonant(home.unit) ? '이라' : '라'} 한다)`);
  if (pTitle !== home.headTitle) {
    t = t.replace(new RegExp(`(?<![가-힣])${pTitle}(?=[은는이가을를의에과와도]|[^가-힣]|$)`, 'g'), home.headTitle);
    t = fixJosa(t, home.headTitle);
  }
  // 줄임말 정의 괄호 앞뒤 조사 — “대전광역시장(이하 “시장”이라 한다)은”
  t = t.replace(/([가-힣]+)\(이하\s*“([^”]+)”(이라|라)\s*한다\)(은|는|이|가|을|를|과|와)?(?![가-힣])/g, (m, outer, inner, ira, j) => {
    const pick = (w, a, b) => (finalConsonant(w) ? a : b);
    const PAIR = { 은: ['은', '는'], 는: ['은', '는'], 이: ['이', '가'], 가: ['이', '가'], 을: ['을', '를'], 를: ['을', '를'], 과: ['과', '와'], 와: ['과', '와'] };
    return `${outer}(이하 “${inner}”${pick(inner, '이라', '라')} 한다)${j ? pick(outer, ...PAIR[j]) : ''}`;
  });
  // 남은 남의 이름 — 그 지자체 이름 뿌리(“가람시설공단”), 다른 시·도 이름, 다른 조례 이름
  const stem = stemOf(peerOrg);
  if (stem.length >= 2 && t.includes(stem)) for (const m of t.matchAll(new RegExp(`${stem}[가-힣]*`, 'g'))) marks.push({ kind: '남의 이름', where: m[0], why: `“${m[0]}”${eunNeun(m[0])} ${peerOrg}의 이름이 남은 것으로 보입니다 — 우리 기관 것으로 바꾸거나 빼세요.` });
  // 그래도 남은 단위 이름(통합특별시, 특별자치도 등) — 우리 기관 이름 안의 것이 아니면 확인 표시(놓침 금지)
  for (const m of t.matchAll(/(?:통합특별시|특별자치시|특별자치도|특별시|광역시)장?/g)) {
    const before = t.slice(Math.max(0, m.index - 10), m.index + m[0].length);
    if (before.endsWith(home.org) || before.endsWith(home.head) || marks.some((x) => x.where === m[0])) continue;
    marks.push({ kind: '남의 이름', where: m[0], why: `“${m[0]}”${eunNeun(m[0])} 다른 지자체의 단위 이름으로 보입니다 — 우리 기관에 맞게 바꾸세요.` });
  }
  const homeSido = home.sidoName ?? home.org;
  for (const R of Object.values(REGIONS)) if (R.name !== homeSido && t.includes(R.name)) marks.push({ kind: '남의 이름', where: R.name, why: `다른 시ㆍ도 이름 “${R.name}”${iGa(R.name)} 남아 있습니다.` });
  for (const m of t.matchAll(/「([^」]*조례)」/g)) if (!m[1].startsWith(home.org)) marks.push({ kind: '남의 이름', where: m[1], why: `다른 조례 이름 「${m[1]}」 — 우리 기관 조례 이름으로 바꾸거나 빼세요.` });
  for (const was of citedOrds) {
    if (was.startsWith(home.org) || !was.includes(peerOrg)) continue;
    const now = was.split(peerOrg).join(home.org);
    marks.push({ kind: '조례 이름', where: now, why: `「${was}」${eulReul(was)} 「${now}」${euroRo(now)} 바꿨습니다 — ${home.org}에 이 이름의 조례가 실제로 있는지 확인하세요.` });
  }
  // 자치구ㆍ군 이름(“해운대구”) — 기관 이름 바꾸기로는 못 잡는다. 우리 기관 것이 아니면 확인 표시(우리 판단)
  const mine = String(home.org).split(/\s+/).slice(1);
  for (const m of t.matchAll(/(?<![가-힣])([가-힣]{1,3}(?:구|군))(?=\s|ㆍ|,|에|의|은|는|와|과|로|$)/g)) {
    if (/^(?:기구|연구|요구|지구|가구|도구|자치구|추구|청구|용구|입구|출구|장군|국군|아군|각\s*구|해당\s*구)$/.test(m[1]) || mine.includes(m[1]) || marks.some((x) => x.where === m[1])) continue;
    marks.push({ kind: '남의 이름', where: m[1], why: `“${m[1]}”${eunNeun(m[1])} 다른 지역 이름일 수 있습니다 — 우리 기관에 맞게 바꾸거나 빼세요.` });
  }
  return { text: t, marks };
}

// 숫자·날짜·임기 — 글은 그대로 두고 확인 표시(우리 판단)
const NUMBER_MARKS = [
  ['날짜', /\d{4}년\s*\d{1,2}월\s*\d{1,2}일|\d{4}\.\s*\d{1,2}\.\s*\d{1,2}\./g, '날짜를 우리 기관에 맞게 정하세요.'],
  ['임기', /임기는\s*\d+\s*년|\d+\s*년으로\s*하며/g, '임기를 정하세요.'],
  ['숫자', /\d+\s*명\s*(?:이내|이상|이하)?|\d[\d,]*\s*(?:만\s*)?원|100분의\s*\d+|\d+\s*(?:퍼센트|%)|\d+\s*(?:일|개월|년)\s*(?:이내|이상|전|까지)/g, '숫자(위원 수, 금액, 비율, 기간)를 정하세요.'],
];
function numberMarks(text, others = []) {
  const out = [];
  for (const [kind, re, why] of NUMBER_MARKS) for (const m of text.matchAll(re)) {
    const unit = m[0].replace(/[\d,\s]/g, '').slice(0, 4);
    const values = others.flatMap((o) => [...String(o.text).matchAll(re)].filter((x) => x[0].replace(/[\d,\s]/g, '').slice(0, 4) === unit).slice(0, 1).map((x) => `${o.org} ${x[0].trim()}`));
    out.push({ kind, where: m[0].trim(), why, ...(values.length ? { values } : {}) });
  }
  return out;
}

/** 맡긴 문장 — 사항에 없으면 법령 글에서(항·호까지) */
function sentenceOf(item, laws) {
  if (item.sentence) return item.sentence;
  const law = laws.find((l) => nsp(l.name) === nsp(item.law));
  const a = law?.articles.find((x) => x.label === joLabel(item.at));
  if (!a) return '';
  const hit = linesOf(a).find((l) => l.at === item.at) ?? linesOf(a).find((l) => item.at.startsWith(l.at) && /조례/.test(l.line));
  return hit?.line ?? '';
}

/** 법이 그 기구·기금을 두라고 했는지 — null(둔다/설치하여야: 설치 조 없음) | { law, at }(둘 수 있다) | 'unknown' */
function setupOf(item, head, laws) {
  const law = laws.find((l) => nsp(l.name) === nsp(item.law));
  const a = law?.articles.find((x) => x.label === joLabel(item.at));
  if (!a) return 'unknown';
  const h = nsp(head);
  for (const { line: whole, at } of linesOf(a)) for (const line of whole.split(/(?<=다\.)\s+/)) {
    if (!nsp(line).includes(h) || /조례/.test(line)) continue;
    if (/(?:둘|설치할|설치ㆍ운영할|설치ㆍ운영하거나|구성ㆍ운영할)\s*수\s*있/.test(line)) return { law: law.name, at: at.replace(/제\d+호$/, '') };
    if (/(?:둔다|두어야\s*한다|설치한다|설치하여야|설치ㆍ운영한다|설치ㆍ운영하여야)/.test(line)) return null;
  }
  return 'unknown';
}

/** 맡긴 사항의 묶음(head별) — 사항에 heads가 없으면 문장이나 제목에서 */
function groupsOf(item, laws) {
  if (item.heads?.length) return item.heads.map((h) => ({ head: h.head, parts: h.parts }));
  const sp = splitParts(sentenceOf(item, laws));
  if (sp.heads.length) {
    // 사항이 정한 세부 담을 것을 따른다(정답지·화면에서 고친 것)
    const want = item.parts ?? sp.parts;
    const hs = sp.heads.map((h) => ({ head: h.head, parts: h.parts.filter((p) => want.includes(p)) })).filter((h) => h.parts.length);
    if (hs.length) return hs;
  }
  const t = String(item.title ?? '');
  const head = /(?:위원회|협의회|심의회|기구|기금)$/.test(t) ? t : t.match(/^(.+?)의\s/)?.[1] ?? null;
  return [{ head, parts: item.parts ?? [], fromTitle: true }];
}

const kindOfHead = (head) => (/(?:위원회|협의회|심의회|기구)$/.test(head ?? '') ? 'committee' : /기금$/.test(head ?? '') ? 'fund' : /(?:사용료|수수료|이용료|요금)$/.test(head ?? '') ? 'fee' : 'blank');

/**
 * 가져오지 않을 조 — 맡기지 않은 과태료ㆍ의무 부과ㆍ권리 제한 { why, sentence } | { check, sentence } | null
 *   판정은 건강검진의 권리 제한 판정기(rightsCandidatesOf, src/checkup/rights.js)를 불러 쓴다(Codex 검토 2).
 *   맡긴 문장이 의무를 지우는 꼴(duty)이어도 맡긴 사항 낱말이 든 의무 문장만 받는다 — 같은 조의 다른 금지ㆍ명령ㆍ과태료는 따로 본다.
 *   판정기가 이용ㆍ위탁 관계의 조건으로 본 “○○자는 …하여야 한다”는 가져오되 ‘의무 확인’ 표시(놓침 금지, 우리 판단).
 *   예전 낱말 거름(“의무ㆍ금지ㆍ제한” 제목, “지켜야”)도 그대로 둔다 — 판정기가 못 본 것을 놓치지 않게.
 */
function refuseWhy(a, item, peerName = '') {
  const t = `${a.title ?? ''} ${a.text ?? ''}`;
  const asked = `${item.sentence ?? ''} ${(item.parts ?? []).join(' ')}`;
  if (/과태료|벌칙|벌금|과료/.test(t) && !/과태료|벌칙/.test(asked)) return { why: FINE_SKIP };
  let cands = [];
  try { cands = rightsCandidatesOf({ name: peerName, articles: [{ label: a.label ?? '제1조', title: a.title ?? '', text: a.text ?? '' }] }); } catch { cands = []; }
  const words = [...(item.parts ?? []), ...(item.heads ?? []).map((h) => h.head)].filter(Boolean).map(nsp);
  const inScope = (sentence) => !words.length || words.some((w) => nsp(sentence).includes(w));
  const allowed = (h, sentence) => (h.type === 'duty' ? !!item.duty && inScope(sentence)
    : h.type === 'money' ? /과태료|과징금|부담금|가산금/.test(asked)
      : /금지|제한|명령|정지|취소/.test(asked) && inScope(sentence));
  for (const c of cands) for (const h of c.hits ?? []) {
    if (h.staff || allowed(h, c.sentence)) continue;
    return { why: RIGHTS_SKIP, sentence: c.sentence };
  }
  if ((/의무|금지|제한/.test(a.title ?? '') || /지켜야\s*하|하여서는\s*아니\s*된다|이용을\s*제한할|금지한다|제한할\s*수\s*있다/.test(a.text ?? '')) && !item.duty && !/의무|제한|금지/.test(asked)) return { why: RIGHTS_SKIP };
  // 판정기가 내지 않은 의무 꼴 — 주어가 사람(주민ㆍ이용자ㆍ계약 상대)인 “…하여야 한다”ㆍ“…수 없다”는 가져오되 확인.
  //   주어가 사물(“기금운용계획은 … 포함하여야 한다”)이나 행정기관이면 표시하지 않는다(고향사랑 대전 시연에서 본 것)
  for (const sen of String(a.text ?? '').replace(/^\s*제\d+조(?:의\d+)?\([^)]*\)\s*/, '').split(/(?<=다\.)\s*|\n/)) {
    const m = sen.match(/(?:여야|해야|어야|아야)\s*한다|(?<![가-힣])수\s*없다/);
    if (!m) continue;
    const c = subjectClass(subjectBefore(sen, m.index));
    if (['resident', 'contract', 'user'].includes(c) && !(item.duty && inScope(sen))) return { check: true, sentence: sen.trim() };
  }
  return null;
}

/**
 * @param items 맡긴 사항(mandates의 items 꼴) — on인 것(없으면 must·cond)만
 * @param allItems 맡긴 사항 전체 수(목적 조 꼴을 가를 때)
 * @param peers 고른 조례(pickPeers의 listed 꼴, articles 포함) — 앞에 있는 것부터 가져온다
 * @param laws 맡긴 법령 글(위원회·기금을 법이 두었는지 볼 때)
 * @returns { title, kind, articles: [{ jo, title, text, basis, src, marks }], addenda, reason, mainPoints, skipped, sources, refs, notes, note }
 */
export function buildSkeleton({ home, items, allItems = null, peers = [], laws = [] }) {
  const on = items.filter((x) => COUNTED.has(x.kind) && (x.on ?? x.kind !== 'may'))
    .sort((a, b) => lawRank(a.law) - lawRank(b.law) || atKey(a.at).reduce((n, v, i) => n || v - atKey(b.at)[i], 0));
  const L = on.map((x, i) => ({ id: `L${i + 1}`, law: x.law, at: x.at, item: x.id }));
  const Lid = (x) => L.find((l) => l.item === x.id && l.at === x.at)?.id;
  const S = peers.map((p, i) => ({ ...p, id: p.id ?? `S${i + 1}` }));
  const notes = [], skipped = [];
  const body = []; // { title, text, basis, src, marks, from?: { sid, label } }
  const usedPeer = new Map(); // sid → Set(label)

  for (const it of on) {
    const lid = Lid(it);
    // 1. 다른 지자체 조문 가져오기 — 3.2 차례가 앞선 곳 하나
    let taken = false;
    for (const p of S) {
      const { cited, worded } = peerArticlesFor(p, it);
      const used = usedPeer.get(p.id) ?? new Set();
      const arts = (cited.length ? cited : worded).filter((a) => !used.has(a.label));
      if (!arts.length) continue;
      const others = S.filter((o) => o.id !== p.id).flatMap((o) => (o.articles ?? []).map((a) => ({ org: o.org, text: a.text })));
      let added = 0;
      for (const a of arts) {
        used.add(a.label);
        const r = refuseWhy(a, it, p.name);
        if (r?.why) { skipped.push({ title: a.title, from: `${p.org} ${a.label}`, why: r.why, ...(r.sentence ? { sentence: r.sentence } : {}) }); continue; }
        const { text, marks } = adoptText(restoreBreaks(a.text), p.org, home);
        // 조 제목에도 남의 이름이 남는다(“부산광역시 기금의 운용”) — 본문과 같이 바꾸고 확인 표시(Codex 검토 11)
        const tt = adoptText(a.title ?? '', p.org, home);
        const ms = [...marks, ...tt.marks.filter((m) => !marks.some((x) => x.where === m.where)), ...numberMarks(text, others)];
        if (r?.check) ms.push({ kind: '의무 확인', where: r.sentence, why: DUTY_CHECK });
        if (/규칙으로\s*정한다/.test(text)) ms.push({ kind: '규칙 재위임', why: REDELEGATE });
        body.push({ title: tt.text, text, basis: [lid, p.id], src: `${p.org} 조례 ${a.label}${eulReul2(a.label)} 가져와 이름만 바꿈`, marks: ms, from: { sid: p.id, label: a.label } });
        added++;
      }
      usedPeer.set(p.id, used);
      // 하나도 못 가져왔으면(모두 거절) 다음 조례, 그다음 작성례ㆍ빈 틀로(Codex 검토 10)
      if (added) { taken = true; break; }
    }
    if (taken) continue;
    // 2. 길라잡이 작성례 틀, 3. 빈 틀
    for (const g of groupsOf(it, laws)) {
      const kind = kindOfHead(g.head);
      const setup = kind === 'committee' || kind === 'fund' ? setupOf(it, g.head, laws) : null;
      const arts = kind === 'committee' ? committeeArticles({ head: g.head, parts: g.parts, home, setup })
        : kind === 'fund' ? fundArticles({ head: g.head, parts: g.parts, home, setup: setup === 'unknown' ? null : setup })
          : kind === 'fee' ? feeArticles({ head: g.head, home })
            : [blankArticle({ title: g.head && !g.fromTitle && g.parts.length && g.parts.length <= 3 ? `${g.head}의 ${g.parts.join(' 및 ')}` : String(it.title ?? '').replace(/\s*등$/, '') || `${g.head ?? ''} ${g.parts.join(' 및 ')}`.trim(), parts: g.parts })];
      // 작성례가 세부 담을 것을 하나도 못 만들면(“복지기금의 존속기한”) 빈 틀로(Codex 검토 10)
      const made = arts.length ? arts : [blankArticle({ title: g.head && g.parts.length ? `${g.head}의 ${g.parts.join(' 및 ')}` : String(it.title ?? '').replace(/\s*등$/, ''), parts: g.parts })];
      for (const a of made) body.push({ ...a, basis: kind === 'blank' || !arts.length ? [lid] : [lid, 'G'] });
    }
  }
  // 가져온 조례에서 맡기지 않은 의무 부과·권리 제한·과태료 조는 가져오지 않은 조문 목록에 까닭과 함께
  for (const p of S.filter((x) => usedPeer.has(x.id))) for (const a of p.articles ?? []) {
    if (usedPeer.get(p.id).has(a.label) || isPurpose(a)) continue;
    const r = refuseWhy(a, { sentence: on.map((x) => x.sentence ?? '').join(' '), parts: on.flatMap((x) => x.parts ?? []), duty: on.some((x) => x.duty) }, p.name);
    if (r?.why) skipped.push({ title: a.title, from: `${p.org} ${a.label}`, why: r.why, ...(r.sentence ? { sentence: r.sentence } : {}) });
  }
  // 시행규칙 조 — 다른 지자체 과반이 두었을 때만(재위임 주의 표시)
  const majority = (re) => S.length >= 2 && S.filter((p) => (p.articles ?? []).some((a) => re.test(a.title ?? ''))).length * 2 > S.length;
  if (majority(/^시행규칙$/)) body.push({ title: '시행규칙', text: '이 조례의 시행에 필요한 사항은 규칙으로 정한다.', basis: S.map((p) => p.id), src: '다른 지자체 과반이 둔 조', marks: [{ kind: '규칙 재위임', why: REDELEGATE }] });
  if (majority(/^정의$/)) notes.push({ kind: '확인', why: '다른 지자체 과반이 정의 조를 두었습니다. 위임조례는 상위법 용어 정의가 그대로 적용되어 다시 정의하지 않는 것이 원칙입니다(길라잡이 95쪽). 꼭 필요한 말만 “이 조례에서 사용하는 용어의 뜻은 「○○법」 제○조에 따른다.”로 쓰세요.' });

  // 목적 — 근거 조를 적는다(길라잡이 87쪽 입법례, 473쪽). 조가 너무 많으면 법 이름만
  const purpose = purposeText(on);
  const articles = [{ title: '목적', text: purpose, basis: L.map((l) => l.id), src: GUIDE.purpose, marks: [] }, ...body].map((a, i) => ({ jo: i + 1, ...a }));
  // 조 번호 다시 매기기 — 가져온 조문 안의 “제5조에 따른”을 새 번호로. 함께 가져오지 않은 조를 가리키면 바꾸지 않고 확인 표시
  for (const a of articles.filter((x) => x.from)) {
    const map = new Map(articles.filter((x) => x.from?.sid === a.from.sid).map((x) => [x.from.label, `제${x.jo}조`]));
    a.text = renumber(a.text, map, a.marks);
  }
  // 부칙 — 상위법 시행일이 아직 오지 않았으면 확인 표시
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const later = on.map((x) => x.lawEffective).filter((d) => d && d > today).sort().at(-1);
  const addenda = ['이 조례는 공포한 날부터 시행한다.'];
  if (later) notes.push({ kind: '날짜', why: `상위법 시행일(${later})이 아직 오지 않았습니다 — 부칙의 시행일을 맞추세요.` });

  const title = titleOf(home, on, S);
  // 제정이유도 목적 조와 같은 근거 법령 표시를 쓴다 — 시행령만 고르면 「○○법 시행령」(Codex 검토 12)
  const reason = on.length ? `${groundOf(on)}에서 조례로 정하도록 위임한 사항과 그 시행에 필요한 사항을 정하려는 것임.` : '';
  const MARK = '가나다라마바사아자차카타파하';
  const mainPoints = articles.slice(1).map((a, i) => `${MARK[i] ?? '-'}. ${a.title}(안 제${a.jo}조)`);
  const sources = articles.map((a) => ({ jo: a.jo, title: a.title, src: a.src, basis: a.basis, marks: a.marks }));
  return {
    title, kind: '제정', articles: articles.map(({ from, ...a }) => a), addenda, reason, mainPoints, skipped, sources, notes,
    refs: { L, S: S.map((p) => ({ id: p.id, org: p.org, name: p.name, effective: p.effective ?? null, link: p.link ?? null })) },
    note: DRAFT_NOTE, allItems: allItems ?? items.length,
  };
}
const eulReul2 = (label) => (finalConsonant(label) ? '을' : '를');

/** “제9조ㆍ제11조 및 같은 법 시행령 제6조” */
function josList(on) {
  const by = new Map();
  for (const x of on) { const r = lawRank(x.law); if (!by.has(r)) by.set(r, []); const j = joLabel(x.at); if (!by.get(r).includes(j)) by.get(r).push(j); }
  const parts = [];
  if (by.has(0)) parts.push(by.get(0).join('ㆍ'));
  if (by.has(1)) parts.push(`${by.has(0) ? '같은 법 시행령 ' : ''}${by.get(1).join('ㆍ')}`);
  if (by.has(2)) parts.push(`${by.has(0) || by.has(1) ? '같은 법 시행규칙 ' : ''}${by.get(2).join('ㆍ')}`);
  return parts.join(' 및 ');
}
/** 근거 법령 표시 — 목적 조와 제정이유가 함께 쓴다. “「○○법」 제9조ㆍ제11조 및 같은 법 시행령 제6조”, short면 조 없이 */
function groundOf(on, { short = false } = {}) {
  const ranks = [...new Set(on.map((x) => lawRank(x.law)))].sort();
  const name = ranks[0] === 0 ? baseLawName(on[0].law) : on.find((x) => lawRank(x.law) === ranks[0]).law;
  if (short) return `「${name}」${ranks.length > 1 ? ` 및 같은 법 ${ranks.includes(1) && ranks[0] === 0 ? '시행령' : '시행규칙'}` : ''}`;
  return `「${name}」 ${josList(on)}`;
}
function purposeText(on) {
  if (!on.length) return '이 조례는 「○○법」에서 위임된 사항과 그 시행에 필요한 사항을 규정함을 목적으로 한다.';
  const count = new Set(on.map((x) => `${lawRank(x.law)}|${joLabel(x.at)}`)).size;
  return `이 조례는 ${groundOf(on, { short: count > 4 })}에서 위임된 사항과 그 시행에 필요한 사항을 규정함을 목적으로 한다.`;
}

/**
 * 조 번호 다시 매기기 — 가져온 조문 안의 “제5조에 따른”을 새 번호로(Codex 검토 1)
 *   다른 법령ㆍ조례를 가리키는 번호는 바꾸지 않는다: 「…」ㆍ법ㆍ영ㆍ규칙ㆍ같은 법 뒤, 그 법을 줄인 말(“(이하 “법”이라 한다)”) 뒤,
 *   그리고 그 뒤에 “및ㆍ또는ㆍ부터” 등으로 이어 적은 번호(“법 제3조 및 제4조”).
 *   어느 쪽인지 분명하지 않으면(“○○ 조례 제4조”) 원문을 두고 확인 표시. 이 조례 안의 번호인데 함께 가져오지 않은 조도 확인 표시.
 */
export function renumber(text, map, marks = []) {
  const t = String(text);
  const aliases = [...t.matchAll(/」\s*\(이하\s*[“"]([^”"]+)[”"]\s*(?:이)?라\s*한다\)/g)].map((m) => m[1]);
  const EXT = /(?:」|법|법률|(?<![가-힣])영|령|규칙|같은\s*법|같은\s*조례)$/;
  const LINK = /^(?:\s*(?:제\d+항|제\d+호|의\d+)\s*)*\s*(?:및|또는|ㆍ|·|,|과|와|부터|이나|나)\s*$/;
  let out = '', last = 0, prevEnd = -1, prevKind = null;
  for (const m of t.matchAll(/제(\d+)조(의\d+)?(?!의?\d)/g)) {
    let kind;
    if (prevEnd >= 0 && LINK.test(t.slice(prevEnd, m.index))) kind = prevKind;
    else {
      let before = t.slice(0, m.index).replace(/\s+$/, '');
      for (let i = 0; i < 3 && /\)$/.test(before); i++) before = before.replace(/\([^()]*\)$/, '').replace(/\s+$/, '');
      if (/이\s*조례$/.test(before)) kind = 'in';
      else if (EXT.test(before) || aliases.some((x) => before.endsWith(x))) kind = 'out';
      else if (/조례$|조례에서$/.test(before)) kind = 'unsure';
      else kind = 'in';
    }
    prevEnd = m.index + m[0].length; prevKind = kind;
    let to = m[0];
    if (kind === 'in') {
      const hit = map.get(`제${m[1]}조${m[2] ?? ''}`);
      if (hit) to = hit;
      else marks.push({ kind: '조 번호', where: m[0], why: `${m[0]}는 함께 가져오지 않은 조를 가리킵니다 — 확인하세요.` });
    } else if (kind === 'unsure') marks.push({ kind: '조 번호', where: m[0], why: `${m[0]}가 이 조례의 조인지 다른 조례의 조인지 분명하지 않아 번호를 바꾸지 않았습니다 — 확인하세요.` });
    out += t.slice(last, m.index) + to;
    last = m.index + m[0].length;
  }
  return out + t.slice(last);
}
/** 제명 — 고른 조례에서 가장 많이 쓴 이름 꼴, 없으면 법 이름을 따라(길라잡이 341~342쪽) */
function titleOf(home, on, S) {
  const prefix = home.ordPrefix ?? home.org;
  const topics = S.map((p) => topicOf(p.name)).filter((t) => /조례$/.test(t));
  if (topics.length) {
    const count = new Map();
    for (const t of topics) count.set(nsp(t), [...(count.get(nsp(t)) ?? []), t]);
    const best = [...count.values()].sort((a, b) => b.length - a.length)[0][0];
    return `${prefix} ${best}`;
  }
  const heads = on.flatMap((x) => x.heads?.map((h) => h.head) ?? []).filter(Boolean);
  if (on.length && heads.length && heads.every((h) => /기금$/.test(h))) return `${prefix} ${heads[0]} 설치 및 운용 조례`;
  const core = baseLawName(on[0]?.law ?? '○○').replace(/\s*에\s*관한\s*법률$|\s*특별법$|\s*법률$|법$/, '').trim();
  return `${prefix} ${core} 조례`;
}
