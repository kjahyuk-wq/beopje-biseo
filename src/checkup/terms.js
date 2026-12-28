/**
 * 용어·충돌(규칙) — 건강검진에 덧붙이는 묶음. 판정은 규칙만 쓰며, 결과는 r.terms에 따로 담는다
 * (issues·summary·정비안·전국 현황에는 넣지 않는다 — 인용 검진의 숫자가 바뀌지 않게).
 *
 *   alias  정의한 약칭을 두고 본문이 정식 이름을 그대로 쓴 곳       “(이하 “시장”이라 한다)” 뒤에 “대전광역시장”          → 확인할 것
 *   term   법령이 바꾼 용어(fix → 틀림) · 정비 권고 용어(check → 확인할 것)   config/terms.json
 *   pair   조례 ↔ 그 시행규칙의 위원 정수·임기 불일치                  규칙이 조례 한도를 넘으면 틀림, 다르면 확인할 것
 *   dup    같은 이름의 위원회를 두 자치법규가 각각 둠                                                            → 확인할 것
 *   org    옛 기관(실·국·과) 이름 — orgnames.js                                                                  → 확인할 것
 *   ministry 옛 중앙부처 이름 — ministries.js, config/ministries.json   하나로 이어진 개편은 틀림(정비안에서 문구 바꾸기) · 나뉜 개편은 확인할 것
 *
 * 다른 우리 자치법규의 없는 조를 가리킨 인용은 r.selfRefs(kind 'other')에 이미 있어 여기서 되풀이하지 않고 보고서가 연결만 한다.
 */
import { compact, snippet, blankBrackets, isDeletedArticle as isDeleted } from '../bill/text.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { definitions, termHits } from '../ordinance/xref.js';
import { eulReul, iGa, euroRo, finalConsonant } from '../ordinance/josa.js';
import { orgRefsOf } from './orgnames.js';
import { ministryRefsOf, loadMinistries } from './ministries.js';

const TERMS_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'config', 'terms.json');
let cached = null;
/** config/terms.json — 없거나 깨졌으면 빈 목록 (검진은 계속) */
export function loadTerms(file = TERMS_FILE) {
  if (cached && file === TERMS_FILE) return cached;
  let out = { terms: [], variants: [] };
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    // 빈 낱말(공백뿐인 것 포함)은 뺀다 — 빈 글자는 어디에나 걸리고 찾기가 끝나지 않는다
    const words = (a) => (Array.isArray(a) ? a.filter((w) => typeof w === 'string' && w.trim()) : a);
    out = {
      terms: (Array.isArray(j.terms) ? j.terms : []).map((t) => ({ ...t, old: words(t.old) })).filter((t) => !Array.isArray(t.old) || t.old.length),
      variants: (Array.isArray(j.variants) ? j.variants : []).map((v) => ({ ...v, words: words(v.words) })).filter((v) => !Array.isArray(v.words) || v.words.length),
    };
  } catch { /* 목록이 없어도 검진은 돈다 */ }
  if (file === TERMS_FILE) cached = out;
  return out;
}

const JOSA_AFTER = /^(?:은|는|이|가|을|를|의|에|과|와|로|으로|에게|에서|도|만|이란|란|이라|라|으로서|로서|이나|나|부터|까지|마다)(?![가-힣])/;
/** 낱말이 쓰인 자리 — 앞이 한글·영문·숫자가 아니고, end 'word'면 뒤가 끝·비한글·조사 */
function hitsOf(text, word, end = 'word', prefixed = false) {
  const out = [];
  if (!word) return out;
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
    if (!prefixed && /[가-힣A-Za-z0-9]/.test(text[i - 1] ?? '')) continue;
    const after = text.slice(i + word.length);
    if (end === 'word' && /^[가-힣]/.test(after) && !JOSA_AFTER.test(after)) continue;
    out.push(i);
  }
  return out;
}

// ── alias: 정의한 약칭과 본문 ────────────────────────────────────────────────────────────────
// 정식 이름이 이 꼴이면 보지 않는다 — 앞말을 끊어 읽어 생긴 조각(“… 지원에 관한 법률 시행령(이하 “영”이라 한다)”의 “시행령”)
const GENERIC_FULL = /^(?:시행령|시행규칙|법률|법|령|조례|규칙|규정|위원회|협의회|센터|기금|계획|사업|이\s*조례|이\s*규칙|같은\s*법)$/;
// 기관장 정식 이름 — 우리 기관명이 붙은 것(대전광역시장·대전광역시교육감·대전광역시의회의장)과 광역 단위 이름, 자치구 구청장만
//   (“구청장”·“시장” 한 낱말은 “시장ㆍ군수ㆍ구청장(이하 “시장 등”…)”의 토막, “노은농수산물도매시장”은 “…시장”으로 끝나지만 기관장이 아니다)
const headFullRe = (prefixes = []) => {
  const own = prefixes.filter(Boolean).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const parts = [...own.map((p) => `${p}(?:장|지사|교육감|의회의장)`), '[가-힣]{2,}(?:특별시|광역시|특별자치시|특별자치도)(?:장|지사|교육감|의회의장)', '[가-힣]{2,}구청장'];
  return new RegExp(`^(?:${parts.join('|')})$`);
};
// 역할을 바꿔 읽는 문장(“… 준용한다. 이 경우 대전광역시장은 대전광역시의회의장으로 본다”)은 정식 이름을 써야 뜻이 분명하다
const ROLE_SWAP = /준용|으로\s*본다|로\s*본다/;
/**
 * @param ord { name, articles: [{ label, title, text }] }
 * @returns [{ kind: 'alias', where, title, text, cite, target, verdict: 'check', reason }]
 */
export function aliasRefsOf(ord, prefixes = []) {
  const arts = (ord.articles ?? []).filter((a) => a.text && !isDeleted(a));
  const out = [];
  const seen = new Set();
  const HEAD_FULL = headFullRe(prefixes);
  arts.forEach((a, i) => {
    for (const d of definitions(a.text)) {
      const full = (d.full ?? '').trim();
      if (!full || !d.term || full === d.term || full.length < 3 || GENERIC_FULL.test(full)) continue;
      // definitions()의 full은 “(이하” 바로 앞 한 토막이라 “환경상 심사위원회(이하 “환경상위원회”…)”에서는 “심사위원회”만 온다 —
      // 그 토막이 그대로 다른 뜻으로 쓰이면 오탐이므로, 토막 하나가 온전한 이름인 것만 본다: 낫표 안 법령·자치법규 이름, 기관장(대전광역시장·유성구청장·충청남도교육감)
      const bracketed = /^「.*」$/.test(full) || (a.text.includes(`「${full}」`) && !a.text.includes(full + '(이하'));
      if (!bracketed && !HEAD_FULL.test(full)) continue;
      const key = `${full}|${d.term}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const needle = bracketed ? (full.startsWith('「') ? full : `「${full}」`) : full;
      const defAt = a.text.indexOf(needle);
      // 정의한 조의 뒷부분 + 뒤 조들
      const places = [{ a, text: a.text, from: defAt >= 0 ? defAt + needle.length : 0 }, ...arts.slice(i + 1).map((b) => ({ a: b, text: b.text, from: 0 }))];
      for (const p of places) {
        const body = bracketed ? p.text : blankBrackets(p.text);
        const hits = (bracketed ? [...body.matchAll(new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))].map((m) => m.index) : hitsOf(body, full, 'word'))
          .filter((at) => at >= p.from)
          // 다시 정의하는 자리(“○○(이하 …)”)는 뺀다
          .filter((at) => !/^\s*\(\s*이하/.test(p.text.slice(at + needle.length)))
          // 기구 이름의 앞머리(“충청북도지사 공약사업 평가ㆍ자문위원회(이하 …)”)는 기관장을 가리킨 말이 아니다(2026. 12. 22.)
          .filter((at) => !/^\s+(?!소속|직속|산하)[가-힣·ㆍ]+(?:\s[가-힣·ㆍ]+){0,6}\s*(?<=위원회|협의회|자문단|추진단)\s*\(\s*이하/.test(p.text.slice(at + needle.length)))
          // 역할을 바꿔 읽는 문장은 뺀다 — 그 문장(앞뒤 마침표 사이)에 준용·본다가 있으면
          .filter((at) => !ROLE_SWAP.test(p.text.slice(p.text.lastIndexOf('.', at) + 1, (p.text.indexOf('.', at) + 1) || p.text.length)));
        if (!hits.length) continue;
        const shown = needle.replace(/^「|」$/g, '');
        out.push({
          kind: 'alias', where: p.a.label, title: p.a.title || '', text: snippet(p.text, hits[0]),
          cite: shown, target: `${a.label} “(이하 “${d.term}”${finalConsonant(d.term) ? '이' : ''}라 한다)”`, verdict: 'check',
          reason: `${a.label}에서 “${shown}”${eulReul(shown)} “${d.term}”${euroRo(d.term)} 줄여 쓰기로 했는데 ${hits.length}곳에서 “${shown}”${eulReul(shown)} 그대로 썼습니다 — 뜻은 같아 급하지 않지만, 다음에 고칠 때 약칭으로 맞추세요`,
        });
      }
    }
  });
  return out;
}

// ── term: 바뀐 용어·정비 권고 용어 ────────────────────────────────────────────────────────
/**
 * @returns [{ kind: 'term', where, title, text, cite: 옛 말, target: 바꿀 말, verdict: 'sure'|'check', reason }]
 */
export function termRefsOf(ord, dict = loadTerms()) {
  const out = [];
  const defined = new Set((ord.articles ?? []).flatMap((a) => definitions(a.text ?? '').map((d) => d.term)));
  for (const a of ord.articles ?? []) {
    if (!a.text || isDeleted(a)) continue;
    // 낫표 안 법령 이름(「생활보호법」)은 인용 검진이 보고, 따옴표로 정의한 말(“장애등급”이란)은 본문에서 또 나온다
    const body = blankBrackets(a.text);
    for (const t of dict.terms) {
      let found = null;
      for (const w of t.old ?? []) {
        // notBefore: 바로 뒤에 오면 그 낱말이 아닌 것(“계량기가 정상인 경우”의 “정상인”), notNear: 가까이 있으면 다른 뜻(재해보상의 “장애등급”)
        // notNear는 낫표 안까지 본 원문에서, 앞 60자·뒤 30자 — “「공무원 재해보상법 시행령」 제40조에 따른 장애등급”의 “재해보상”은 낫표 안이다 (24차 C13)
        const hits = hitsOf(body, w, t.end === 'any' ? 'any' : 'word', t.prefixed === true).filter((i) =>
          !(t.notBefore ?? []).some((x) => body.slice(i + w.length).replace(/^\s+/, '').startsWith(x))
          && !(t.notNear ?? []).some((x) => a.text.slice(Math.max(0, i - 60), i + w.length + 30).includes(x)));
        if (hits.length) { found = { word: w, hits }; break; }
      }
      if (!found) continue;
      // 바꿀 말이 이미 같은 문장에 함께 있으면(“장애 등급(장애 정도)”) 넘어가는 중인 문구 — 확인으로 낮춘다
      // 옛 제도를 일부러 가리킨 문장(“2019년 6월 30일 이전에 … 장애등급 4급으로 등록된”)도 확인으로 (24차 C13)
      const at = found.hits[0], sent = a.text.slice(a.text.lastIndexOf('.', at - 1) + 1, (a.text.indexOf('.', at) + 1) || a.text.length);
      const past = /\d{4}\s*년[^.]{0,40}?(?:이전|전에|당시|까지)|종전의?/.test(sent);
      // 법 조문 바로 뒤 괄호 안의 말(“「○○법 시행규칙」 제2조제6호의2(보육시설은 제외한다)”)은 그 법의 글자일 수 있다 — 확인으로(2026. 12. 22.)
      const quoted = /」\s*제\d+조[^()“”]{0,25}\([^()]*$/.test(a.text.slice(Math.max(0, at - 120), at));
      const sure = t.level === 'fix' && !past && !quoted && !(t.new && body.includes(String(t.new).replace(/\(.*$/, '').trim()));
      out.push({
        kind: 'term', where: a.label, title: a.title || '', text: snippet(a.text, found.hits[0]), cite: found.word, target: t.new,
        verdict: sure ? 'sure' : 'check',
        reason: `“${found.word}”${eulReul(found.word)} “${t.new}”${euroRo(String(t.new).replace(/\(.*$/, '').trim())} — ${t.basis ?? ''}${found.hits.length > 1 ? ` (이 조에 ${found.hits.length}곳)` : ''}`.replace(/ — $/, ''),
      });
    }
    for (const v of dict.variants ?? []) {
      // 제명에 그 말을 쓰거나(「어르신 무임교통 지원 조례」) 정의 조에서 뜻을 정한 조례는 일부러 고른 말이다
      const w = (v.words ?? []).filter((x) => !compact(ord.name ?? '').includes(x) && !defined.has(x)).find((x) => hitsOf(body, x, 'word').length);
      if (!w) continue;
      const at = hitsOf(body, w, 'word')[0];
      out.push({ kind: 'term', where: a.label, title: a.title || '', text: snippet(a.text, at), cite: w, target: v.standard, verdict: 'check', reason: `법령 용어는 “${w}”${iGa(w)} 아니라 “${v.standard}”입니다 — ${v.basis ?? ''}` });
    }
  }
  return out;
}

// ── pair: 조례 ↔ 시행규칙 ───────────────────────────────────────────────────────────────────
const nameKey = (n) => compact(n ?? '').replace(/[ㆍ·•․「」]/g, '');
/** “○○ 조례 시행규칙” → 상위 조례 이름 후보들 (nameKey) */
export function parentNamesOf(ruleName) {
  const k = nameKey(ruleName);
  const m = k.match(/^(.*?)(?:조례)?시행규칙$/);
  if (!m) return [];
  return [...new Set([m[1] + '조례', m[1]])];
}
const SIZE = [
  // “위원장과 부위원장 각 1명을 포함하여 15명 이내” · “위원장 1명을 포함한 10명 이내의 위원” · “위원 10명 이내”
  /(?:위원장|부위원장)[^.]{0,30}?포함(?:하여|한|해서)?\s*(\d+)\s*명\s*(이내|이하)?/g,
  /(?<![가-힣])(\d+)\s*명\s*(이내|이하)의\s*위원/g,
  /위원\s*(\d+)\s*명\s*(이내|이하)/g,
];
const TERM = /임기는\s*(\d+)\s*년/g;
// 본 위원회가 아닌 아래 조직 — 시행규칙의 “선정위원회는 … 7명”을 조례의 “위원회 … 60명”과 맞대지 않게 (군포시 주민참여예산, 전국 저장본 10. 26.)
const SUB_BODY = /(?:분과|실무|소|선정|전문|기획|추천)위원회|실무위원|자문관|자문단|심사단/;
// 그 숫자가 든 문장의 앞부분 (앞 마침표 뒤부터)
const sentenceBefore = (text, at) => text.slice(text.lastIndexOf('.', at - 1) + 1, at);
// 기구 이름 — 숫자가 어느 기구의 것인지 (24차 C2: 조례·규칙의 서로 다른 기구를 맞대 ‘틀림’ 20건이 모두 오탐이던 것)
const BODY_END = '(?:위원회|협의회|협의체|추진단|자문단|심사단|네트워크|희망단|지원단|센터)';
const BODY_WORD = new RegExp(`([가-힣ㆍ·]{0,30}${BODY_END})`, 'g'); // 뒤에 조사(“위원회는”)가 붙어도
const BODY_ALIAS = new RegExp(`([가-힣ㆍ·\\s]{2,40}?${BODY_END})\\s*\\(\\s*이하\\s*["“]([^"”]{1,15})["”]`, 'g');
const lastBody = (s) => [...String(s ?? '').matchAll(BODY_WORD)].pop()?.[1];
// “대전광역시 청년정책위원회” ↔ “청년정책위원회” — 기관명 앞머리는 떼고 맞댄다
const bareBody = (b) => compact(b).replace(/^[가-힣]+?(?:특별시|광역시|특별자치시|특별자치도|도|시|군|구)(?=[가-힣]{2,}$)/, '');
/** 자치법규가 줄여 부르기로 한 기구 이름: 「○○위원회(이하 “위원회”라 한다)」 → Map(“위원회” → “○○위원회”) */
function bodyAliases(ord) {
  const m = new Map();
  for (const a of ord.articles ?? []) for (const x of String(a.text ?? '').matchAll(BODY_ALIAS)) if (!m.has(compact(x[2]))) m.set(compact(x[2]), compact(x[1]));
  return m;
}
/** 조문 전체에서 위원 정수·임기 — 값이 하나로 모일 때만 (위원회가 여럿이면 null). body: 그 숫자의 기구 이름(문장 → 조 제목) */
export function committeeNumbers(ord) {
  const sizes = new Map(), terms = new Map();
  for (const a of ord.articles ?? []) {
    if (!a.text || isDeleted(a)) continue;
    const sub = SUB_BODY.test(a.title || '');
    // 그 문장 → 같은 조의 앞 글 → 조 제목 순으로 (“위원회는 … 구성한다. 위촉위원의 임기는 3년”)
    const bodyOf = (at) => lastBody(sentenceBefore(a.text, at)) ?? lastBody(a.text.slice(0, at)) ?? lastBody(a.title);
    for (const re of SIZE) for (const m of a.text.matchAll(re)) {
      if (sub || SUB_BODY.test(sentenceBefore(a.text, m.index) + m[0])) continue;
      sizes.set(+m[1], { label: a.label, title: a.title || '', text: a.text, at: m.index, bounded: !!m[2], body: bodyOf(m.index) });
    }
    for (const m of a.text.matchAll(TERM)) {
      // “자문관의 임기는 1년”처럼 위원이 아닌 사람의 임기는 보지 않는다
      const before = sentenceBefore(a.text, m.index);
      if (sub || !/위원/.test(before) || SUB_BODY.test(before)) continue;
      terms.set(+m[1], { label: a.label, title: a.title || '', text: a.text, at: m.index, body: bodyOf(m.index) });
    }
  }
  return {
    size: sizes.size === 1 ? { value: [...sizes.keys()][0], ...[...sizes.values()][0] } : null,
    term: terms.size === 1 ? { value: [...terms.keys()][0], ...[...terms.values()][0] } : null,
    aliases: bodyAliases(ord),
  };
}
/** 조례의 숫자와 규칙의 숫자가 같은 기구의 것인지 — 줄인 이름은 그 자치법규(없으면 상대)의 정의로 풀어 맞댄다. 모르면 false */
function sameBody(r, o, rAli = new Map(), oAli = new Map()) {
  const full = (b, own, other) => (b ? bareBody(own.get(compact(b)) ?? other.get(compact(b)) ?? b) : null);
  const x = full(r.body, rAli, oAli), y = full(o.body, oAli, rAli);
  // 풀지 못한 “위원회”만으로는 어느 위원회인지 모른다
  return !!x && !!y && x === y && !/^(?:위원회|협의회|협의체|센터)$/.test(x);
}
/**
 * @param rule { meta, nums } 시행규칙  @param ord { meta, nums } 그 조례
 * @returns 규칙 쪽 항목 [{ kind: 'pair', ... }]
 */
export function pairIssues(rule, ord) {
  const out = [];
  const r = rule.nums, o = ord.nums;
  if (r.size && o.size && r.size.value !== o.size.value && sameBody(r.size, o.size, r.aliases, o.aliases)) {
    const over = o.size.bounded && r.size.value > o.size.value;
    out.push({ kind: 'pair', where: r.size.label, title: r.size.title, text: snippet(r.size.text, r.size.at), cite: `위원 ${r.size.value}명`, target: `「${ord.meta.name}」 ${o.size.label} 위원 ${o.size.value}명${o.size.bounded ? ' 이내' : ''}`, targetLink: ord.meta.link,
      verdict: over ? 'sure' : 'check', reason: over ? `시행규칙의 위원 수(${r.size.value}명)가 조례가 정한 한도(${o.size.value}명 이내)를 넘습니다 — 규칙은 조례 범위 안에서만 정할 수 있습니다` : `조례와 시행규칙이 적은 위원 수가 다릅니다(조례 ${o.size.value}명, 규칙 ${r.size.value}명) — 어느 쪽이 맞는지 확인해 맞추세요` });
  }
  if (r.term && o.term && r.term.value !== o.term.value && sameBody(r.term, o.term, r.aliases, o.aliases)) {
    out.push({ kind: 'pair', where: r.term.label, title: r.term.title, text: snippet(r.term.text, r.term.at), cite: `임기 ${r.term.value}년`, target: `「${ord.meta.name}」 ${o.term.label} 임기 ${o.term.value}년`, targetLink: ord.meta.link,
      verdict: 'check', reason: `조례와 시행규칙이 적은 위원 임기가 다릅니다(조례 ${o.term.value}년, 규칙 ${r.term.value}년) — 어느 쪽이 맞는지 확인해 맞추세요` });
  }
  return out;
}

// ── dup: 같은 이름 위원회 ───────────────────────────────────────────────────────────────────
// 이름만으로는 어느 위원회인지 모르는 흔한 이름 — 여러 조례가 각자 두는 것이 정상
const GENERIC_BODY = /^(?:운영|심의|자문|선정|심사|평가|조정|징계|인사|기획|추진|협의|실무|소|분과|전문|특별|임시|공동|상설|자체|내부|선발|채용|시험|면접|평정|검증|검토|자격|감사|분쟁조정|이의신청|적격심사|계약심의|보상심의|공적심사|기술심의|기술자문|설계자문|경관|도시계획|건축)(?:위원회|협의회)$/;
const ESTABLISH = /([가-힣ㆍ·\s]{2,40}?(?:위원회|협의회))(?:\s*\(\s*이하\s*[“"][^”"]*[”"]\s*(?:이)?라\s*한다\s*\))?\s*(?:을|를)\s*(?:둔다|두어야|두되|둘\s*수\s*있다|설치한다|설치할\s*수|설치하여야|설치ㆍ운영한다|설치·운영한다|설치\s*및\s*운영한다|구성한다|구성할\s*수|구성ㆍ운영한다|구성·운영한다|구성\s*및\s*운영한다)/g;
/** 이 자치법규가 “…위원회를 둔다/설치한다”로 둔 위원회 — [{ name, label, title, text, at }] (기관명은 뗀다) */
export function establishedBodies(ord, prefixes = []) {
  const out = [];
  for (const a of ord.articles ?? []) {
    if (!a.text || isDeleted(a)) continue;
    for (const m of a.text.matchAll(ESTABLISH)) {
      // 띄어 쓴 토막을 뒤에서부터 모은다 — 조사·꾸밈말로 끝나는 토막(“위원회에”, “2개의”, “각 호의”, “위하여”)이 나오면 거기서 끊는다
      const tokens = m[1].trim().split(/\s+/);
      const picked = [];
      for (let k = tokens.length - 1; k >= 0; k--) {
        const t = tokens[k];
        // “분야별·기능별”처럼 “별”로 끝나는 꾸밈말도 이름이 아니다
        // “필요한 경우 소위원회”, “분야별로 분과위원회”, “정책결정기구로서 운영위원회”, “읍ㆍ면단위로 …협의회”의 앞 토막도 이름이 아니다
        if (picked.length && /(?:에|의|을|를|은|는|과|와|및|각|다음|호|별|위하여|위해|위한|따라|따른|소속으로|하는|두는|필요한|관한|대한|같이|각각|따로|경우|로서|로써|별로|단위로|으로|,|ㆍ)$/.test(t)) break;
        picked.unshift(t);
      }
      let name = compact(picked.join(''));
      // own: 우리 기관 이름을 붙여 둔 위원회(“대전광역시 ○○위원회를 둔다”) — 같은 이름이면 같은 위원회를 가리킨다
      let own = false;
      for (const p of prefixes) if (p && name.startsWith(p)) { name = name.slice(p.length); own = true; }
      const core = name.replace(/(?:위원회|협의회)$/, '');
      if (core.length < 3 || GENERIC_BODY.test(name) || !/(?:위원회|협의회)$/.test(name)) continue;
      out.push({ name, own, label: a.label, title: a.title || '', text: a.text, at: m.index });
    }
  }
  return out;
}

const RANK = { sure: 0, check: 1 };
export const termCount = (groups = []) => (groups ?? []).reduce((n, g) => n + g.items.length, 0);
/**
 * 건강검진(runCheckup)용 — 자치법규를 읽을 때마다 add, 다 읽은 뒤 groups()로 자치법규별 묶음
 * (조례↔시행규칙 짝과 같은 이름 위원회는 우리 자치법규를 모두 읽어야 맞댈 수 있어 끝에 본다)
 * 이 묶음에서 난 오류는 검진의 다른 결과에 번지지 않게 삼킨다
 * @param prefixes 기관명 조각들(compact) — 위원회 이름에서 뗀다
 * @param ministries 옛 중앙부처 이름 표(config/ministries.json) — 빈 배열이면 보지 않는다
 */
export function termsCollector({ prefixes = [], dict = loadTerms(), orgDict = null, ministries = loadMinistries() } = {}) {
  const seen = []; // { meta, items, nums, bodies }
  return {
    add(ord, meta) {
      try {
        // orgDict: 옛 기관 이름(orgnames.js) — 행정기구 조례 지난 판들의 부칙에서 모은 것
        seen.push({ meta, items: [...aliasRefsOf(ord, prefixes), ...termRefsOf(ord, dict), ...orgRefsOf(ord, orgDict, prefixes), ...ministryRefsOf(ord, ministries, prefixes)], nums: committeeNumbers(ord), bodies: establishedBodies(ord, prefixes) });
      } catch { /* 참고 묶음 — 건너뜀 */ }
    },
    groups() {
      const byName = new Map(seen.map((x) => [nameKey(x.meta.name), x]));
      const extra = new Map(); // mst → items
      const push = (x, item) => extra.set(x.meta.mst, [...(extra.get(x.meta.mst) ?? []), item]);
      // 조례 ↔ 시행규칙
      const pairs = new Set();
      for (const x of seen) {
        if (!/시행규칙$/.test(nameKey(x.meta.name))) continue;
        const parent = parentNamesOf(x.meta.name).map((k) => byName.get(k)).find((p) => p && p !== x);
        if (!parent) continue;
        pairs.add(`${x.meta.mst}|${parent.meta.mst}`);
        try { for (const it of pairIssues(x, parent)) push(x, it); } catch { /* 건너뜀 */ }
      }
      // 같은 이름 위원회 — 우리 기관 이름을 붙인 위원회만 본다. “임원추천위원회”·“기금운용심의위원회”·“자료감정위원회”처럼
      // 기능 이름만 붙인 것은 공사·기금·시설마다 따로 두는 것이 정상이다(전국 243곳에서 거의 다 그랬다, 10. 26.).
      // 의회 자치법규(「○○의회 공무원 후생복지 조례」)의 위원회는 집행기관 것과 다른 위원회라 따로 맞댄다
      const bodies = new Map(); // 의회 여부|name → [{ x, b }]
      // 기관 이름 바로 뒤의 “의회”만 — 「대전광역시 노사민정협의회 조례」·「…조례ㆍ규칙심의회 운영 규칙」은 의회 자치법규가 아니다 (23차 E8)
      const council = (x) => /^[가-힣]+?(?:특별시|광역시|특별자치시|특별자치도|도|시|군|구)의회/.test(compact(x.meta.name));
      for (const x of seen) for (const b of x.bodies) if (b.own) { const k = `${council(x)}|${b.name}`; bodies.set(k, [...(bodies.get(k) ?? []), { x, b }]); }
      for (const [key, list] of bodies) {
        const name = key.slice(key.indexOf('|') + 1);
        // 같은 자치법규가 두 판(시행 중·시행 예정)으로 들어온 것은 하나로
        const orgs = [...new Map(list.map((l) => [nameKey(l.x.meta.name), l])).values()];
        if (orgs.length < 2) continue;
        // 조례와 그 시행규칙이 같은 위원회를 적은 것은 중복이 아니다
        const paired = orgs.length === 2 && (pairs.has(`${orgs[0].x.meta.mst}|${orgs[1].x.meta.mst}`) || pairs.has(`${orgs[1].x.meta.mst}|${orgs[0].x.meta.mst}`));
        if (paired) continue;
        for (const l of orgs) {
          const others = orgs.filter((o) => o !== l).map((o) => `「${o.x.meta.name}」 ${o.b.label}`);
          push(l.x, { kind: 'dup', where: l.b.label, title: l.b.title, text: snippet(l.b.text, l.b.at), cite: name, target: others.join(', '), verdict: 'check',
            reason: `같은 이름의 “${name}”${eulReul(name)} ${orgs.length}개 자치법규가 각각 둡니다 — 하나의 위원회를 여러 조례가 따로 설치한 것인지, 이름이 겹치는 다른 위원회인지 확인하세요` });
        }
      }
      return seen.map((x) => ({ ordinance: x.meta, items: [...x.items, ...(extra.get(x.meta.mst) ?? [])].sort((a, b) => RANK[a.verdict] - RANK[b.verdict]) }))
        .filter((g) => g.items.length)
        .sort((a, b) => a.ordinance.name.localeCompare(b.ordinance.name, 'ko'));
    },
  };
}
