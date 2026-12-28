/**
 * 조례 수정 지시(edit) 검증·적용.
 *
 *   { type: 'replace', target: '제8조제4호', find: '80퍼센트', replace: '90퍼센트' }
 *   { type: 'title',   target: '제8조', replace: '사용료의 감면 등' }
 *   { type: 'insert',  target: '제8조제5호', text: '대전광역시 출자ㆍ출연기관이 주관하는 교육 : 50퍼센트 경감' }
 *   { type: 'insert',  target: '제12조의3', title: '…', text: '① … ② …' }     (새 조)
 *   { type: 'delete',  target: '제8조제2호' }
 *   { type: 'rewrite', target: '제8조제3호', text: '…' }
 *
 * 규칙 (법제 관행)
 *   - 중간에 끼워 넣는 신설은 번호를 밀지 않고 가지번호(제4호의2, 제8조의2)를 쓴다 — 밀어내기는 거부
 *   - 바꿀 문구(find)는 대상 조문에 실제로 있어야 한다
 */
import { CIRCLED, MOK, escRe as esc } from '../bill/text.js';
import { locKey, parseRel, levelOf } from '../bill/location.js';
import { parseArticle } from './structure.js';
import { finalConsonant, iGa, eulReul, eunNeun, euroRo } from './josa.js';
import { tailOp } from './render.js'; // 서로 부르지만 함수 안에서만 써서 괜찮다

// 겹따옴표·홑따옴표는 같은 글자로 본다 — 개정문은 인용 안의 “원장”을 ‘원장’으로 바꿔 적으므로, 개정문에서 옮겨 적은 find(이하 ‘원장’이라 한다)도
// 현행의 (이하 “원장”이라 한다)에 맞게(2026. 12. 11.). 개정문에는 늘 현행에 실제로 적힌 글자(actual)를 쓴다
const loose = (s) => s.replace(/[“”‘’']/g, '"').replace(/[·‧∙・]/g, 'ㆍ');

/** a가 나오는 곳 모두 (띄어쓰기·가운뎃점 모양 무시) [{ index, len }] */
export function findAll(text, a) {
  const chars = [...loose(a)].filter((c) => !/\s/.test(c));
  if (!chars.length) return [];
  const t = loose(text), solid = !/\s/.test(String(a).trim());
  // 찾는 글에 없는 빈칸을 건너는 맞춤은 낱말 경계에서 시작하고 끝날 때만 — “이사회 의결”의 “회 의”, “수시 장부”의 “시 장”은 “회의”ㆍ“시장”이 아니다(2026. 12. 22.)
  // 번호가 든 글(“10일”ㆍ“별표2”ㆍ“제3조”)은 뒤에 한글이 이어져도(“10 일이내”ㆍ“별표 2중”) 그 글이다 — 다른 번호(“별표 22”ㆍ“별표 2의3”)만 아니다
  const num = /\d/.test(a);
  const badTail = (s) => (num ? /^\s*의\s*\d/.test(s) || (/\d$/.test(a.trim()) && /^\d/.test(s)) : chars.length <= 3 && /^[가-힣]/.test(s) && !TAIL_JOSA.test(s));
  // “위원회의”가 “위원회 의결”에 걸리지 않게 — 떨어져 있던 조사 자리의 글자가 다음 낱말의 첫 글자다(2026. 12. 22.)
  const eats = (m) => /\s(?:을|를|은|는|이|가|과|와|에|의|로|도)$/.test(m[0]) && /^[가-힣]/.test(t.slice(m.index + m[0].length));
  const across = (m) => solid && /\s/.test(m[0].trim()) && (/[가-힣A-Za-z0-9]$/.test(t.slice(0, m.index)) || eats(m) || badTail(t.slice(m.index + m[0].length, m.index + m[0].length + 12)));
  return [...t.matchAll(new RegExp(chars.map(esc).join('\\s*'), 'g'))].filter((m) => !across(m)).map((m) => ({ index: m.index, len: m[0].length }));
}

/**
 * 개정문 “A”를 “B”로 한다는 그 조문의 A를 모두 바꾼다는 뜻이다 — 그래서 모두 바꾼다 (여러 곳이면 개정문에 “각각”).
 * 못 찾으면 null
 */
function replaceLoose(text, a, b) {
  const hits = findAll(text, a);
  if (!hits.length) return null;
  let out = '', pos = 0;
  for (const h of hits) { out += text.slice(pos, h.index) + b; pos = h.index + h.len; }
  return out + text.slice(pos);
}

/**
 * 단위의 글에서 바꾸거나 지운 결과 — 지운 자리에 빈칸이 두 칸 남거나 맨 앞ㆍ여는 괄호 뒤ㆍ문장부호 앞에 빈칸이 남지 않게 한다(2026. 12. 25.)
 *   “고의 또는 과실로”에서 “고의 또는”을 지우면 “사용자가 과실로”, “「국민기초생활 보장법」”에서 “국민기초생활”을 지우면 “「보장법」”
 */
function replaceIn(text, a, b) {
  if (b) return replaceLoose(text, a, b);
  const hits = findAll(text, a);
  if (!hits.length) return null;
  let out = '', pos = 0;
  for (const h of hits) {
    out += text.slice(pos, h.index); pos = h.index + h.len;
    if (!out || /[\s「『“‘(（[]$/.test(out)) pos += text.slice(pos).match(/^[ \t]*/)[0].length;
    if (pos >= text.length || /^[\s,.)）\]」』”’]/.test(text.slice(pos))) out = out.replace(/[ \t]+$/, '');
  }
  return out + text.slice(pos);
}

/** 그 번호의 조 — 같은 번호가 둘이면 byKey가 가리키는 조(살아 있는 본칙 조) */
const articleAt = (st, loc) => { const u = st.byKey.get(joKey(loc)); return st.articles.find((a) => u && a.units.includes(u)) ?? st.articles.find((a) => a.jo === loc.jo && (a.joSub || 0) === (loc.joSub || 0)); };
/** 찾은 한 곳을 뒤(없으면 앞) 낱말까지 넓혀 그 단위에서 하나뿐인 글로 → { find, replace, at, end } | null */
function widenOne(text, h, replace) {
  let s = h.index, e = h.index + h.len;
  for (let i = 0; i < 6 && findAll(text, text.slice(s, e)).length > 1; i++) {
    const next = text.slice(e).match(/^\s*[^\s“”"「」()<>]+/)?.[0], prev = text.slice(0, s).match(/[^\s“”"「」()<>]+\s*$/)?.[0];
    if (next) e += next.length; else if (prev) s -= prev.length; else return null;
  }
  const find = text.slice(s, e);
  return findAll(text, find).length === 1 ? { find, replace: text.slice(s, h.index) + replace + text.slice(h.index + h.len, e), at: s, end: e } : null;
}

const TAIL_JOSA = /^(을|를|은|는|이|가|과|와|에게|에서|에|의|으로|로|도|만)(?=[\s.,)]|$)/;
// 조사를 붙일 수 없는 말 — 이런 말 뒤의 낱말만 지우면 조사가 홀로 남는다
const NOT_NOUN = /(?:하고|되고|이고|하며|되며|이며|하여|되어|하는|되는|및|또는|를|,)$/;
const JOSA_OF = { 을: ['을', '를'], 를: ['을', '를'], 은: ['은', '는'], 는: ['은', '는'], 이: ['이', '가'], 가: ['이', '가'], 과: ['과', '와'], 와: ['과', '와'] };
/**
 * find 앞뒤에 준 빈칸을 살린다 — 찾기는 빈칸을 무시하므로 그대로 두면 “위원장 및 부위원장을”에서 “ 및 부위원장”을 지울 때 “위원장 을”이 남는다.
 * 지운 뒤 조사가 홀로 남는 자리(“규칙 등을”에서 “등”)도 앞 빈칸까지 지우고, 앞말 받침에 맞게 조사를 고친다. 곳마다 모양이 다르면 손대지 않는다
 * @returns { find, replace } | null
 */
function fitSpaces(text, hits, e, actual) {
  const rep = e.replace ?? '', lead = /^\s/.test(e.find) && !/^\s/.test(rep), at = hits[0];
  const pre = text.slice(0, at.index).match(/([^\s“”"「」()<>]+)(\s+)$/), post = text.slice(at.index + at.len);
  const josa = !rep && post.match(TAIL_JOSA)?.[1];
  if (!rep && /^\s*(?:다만\s*[,，]|이\s*경우)/.test(e.find)) return null; // 단서ㆍ후단을 통째로 지우는 것은 앞 낱말까지 넓히지 않는다 — 앞 지시가 넣은 글을 현행인 듯 인용하던 것
  if (!pre || !(lead || josa) || (!rep && !josa && !lead)) return null;
  const same = (s) => text.split(s).length - 1 === hits.length;
  if (josa) {
    if (NOT_NOUN.test(pre[1])) return null; // “접근하고 [정보 활용능력]을” — 조사가 붙을 이름씨가 없다(validateEdits가 거부)
    const pair = JOSA_OF[josa], want = pair ? (finalConsonant(pre[1]) ? pair[0] : pair[1]) : josa;
    const find = pre[0] + actual + (want === josa ? '' : josa);
    return same(find) ? { find, replace: pre[1] + (want === josa ? '' : want) } : null;
  }
  const find = pre[0] + actual;
  return same(find) ? { find, replace: pre[1] + rep } : null;
}

/** 찾은 곳이 들어 있는 어절 (거부 사유에 보여 줄 것) */
const wordAt = (text, h) => {
  const s = text.lastIndexOf(' ', h.index) + 1, e = text.indexOf(' ', h.index + h.len);
  return text.slice(s, e < 0 ? text.length : e);
};

/** 숫자 중간에서 찾았는가 — “150퍼센트” 안의 “50퍼센트”, “12,000원” 안의 “2,000원”, “500” 안의 “50” */
export function insideNumber(text, h, find) {
  const f = loose(find).replace(/\s+/g, '');
  const before = text.slice(0, h.index).replace(/\s+$/, ''), after = text.slice(h.index + h.len).replace(/^\s+/, '');
  return (/^\d/.test(f) && /\d[,.]?$/.test(before)) || (/\d$/.test(f) && /^[,.]?\d/.test(after));
}

/** 다른 낱말 중간에서 찾았는가 — “전통시장” 안의 “시장” (뒤에 붙는 조사는 괜찮다) */
const insideWord = (text, h, find) => /^[가-힣A-Za-z0-9]/.test(loose(find).trim()) && /[가-힣A-Za-z0-9]$/.test(text.slice(0, h.index));

/**
 * replace 지시의 find 검사 — 없음, 숫자 중간, 여러 곳인데 그중 다른 낱말 중간에 걸린 곳이 있음 → 거부.
 * 개정문 “A”를 “B”로는 A를 모두 바꾸므로, 뜻하지 않은 곳까지 바뀌는 find를 막는다.
 * @returns { times } 또는 { error }
 */
function checkFind(text, find) {
  const hits = findAll(text, find);
  if (!hits.length) return { error: 'missing' };
  const num = hits.find((h) => insideNumber(text, h, find));
  if (num) return { error: `“${find}”${iGa(find)} 다른 숫자 “${wordAt(text, num)}”의 일부로도 나옵니다 — 바꿀 곳만 가리키도록 앞뒤 글자를 넣어 find를 길게 잡으세요` };
  // “제5조”는 “제5조의2”(다른 조) 안에도 있다 — 조·항·호 번호로 끝나는 find 바로 뒤에 “의N”이 붙은 곳
  const sub = /\d\s*(?:조|항|호)$/.test(loose(find).trim()) && hits.find((h) => /^\s*의\s*\d/.test(text.slice(h.index + h.len)));
  if (sub) return { error: `“${find}”${iGa(find)} 다른 조문 번호 “${wordAt(text, sub)}”의 일부로도 나옵니다 — 바꿀 곳만 가리키도록 앞뒤 글자를 넣어 find를 길게 잡으세요` };
  const word = hits.length > 1 && hits.find((h) => insideWord(text, h, find));
  if (word) return { error: `“${find}”${iGa(find)} ${hits.length}곳에 있고, 그중 “${wordAt(text, word)}”${eunNeun(wordAt(text, word))} 다른 낱말의 일부입니다 — 바꿀 곳만 가리키도록 앞뒤 글자를 넣어 find를 길게 잡으세요` };
  return { times: hits.length };
}

/**
 * 찾은 곳마다 바로 뒤에 조사(을/를·이/가·은/는·과/와·으로/로)가 붙어 있으면, 바꿀 말의 받침에 맞는지 본다.
 * @returns { josa, want } | null — 맞지 않는 첫 곳
 */
export function josaMismatch(text, hits, replace) {
  const rep = replace.trim();
  if (!rep || !/[가-힣\d]$/.test(rep)) return null; // 영문 단위(10kg 등)는 읽는 법이 달라 건너뜀. 숫자는 읽는 소리로(“별표 1과” → “별표 2와”)
  const fc = finalConsonant(rep);
  const PAIRS = { 을: ['을', '를'], 를: ['을', '를'], 이: ['이', '가'], 가: ['이', '가'], 은: ['은', '는'], 는: ['은', '는'], 과: ['과', '와'], 와: ['과', '와'] };
  for (const h of hits) {
    // “청년”이란 → “근로자”란 — 따옴표 뒤의 조사도 앞말 받침을 따른다
    const q = text.slice(h.index + h.len).match(/^[”’"']/)?.[0] ?? '';
    const after = text.slice(h.index + h.len + q.length);
    const ran = q && after.match(/^(이란|란|이라|라)(?=[\s,.)]|$)/);
    if (ran) { const tail = ran[1].at(-1), want = fc ? `이${tail}` : tail; if (ran[1] !== want) return { josa: q + ran[1], want: q + want }; continue; }
    const ro = after.match(/^(으로|로)(?=[\s,.“”」)]|$)/);
    if (ro) { const want = fc && fc !== 'ㄹ' ? '으로' : '로'; if (ro[1] !== want) return { josa: q + ro[1], want: q + want }; continue; }
    const m = after.match(/^([을를이가은는과와])(?=[\s,.“”」)]|$)/);
    if (!m) continue;
    const want = PAIRS[m[1]][fc ? 0 : 1];
    if (m[1] !== want) return { josa: q + m[1], want: q + want };
  }
  return null;
}

export const leadOf = (loc, level) =>
  level === 'hang' ? CIRCLED[loc.hang - 1]
    : level === 'ho' ? `${loc.ho}${loc.hoSub ? '의' + loc.hoSub : ''}.`
      : level === 'mok' ? `${MOK[loc.mok - 1]}.` : '';
const joKey = (loc) => locKey({ jo: loc.jo, joSub: loc.joSub });

/** 위치 순서 비교 (같은 조 안) */
export function unitOrder(a, b) {
  return (a.jo - b.jo) || ((a.joSub || 0) - (b.joSub || 0)) || (a.hang - b.hang) || (a.ho - b.ho) || ((a.hoSub || 0) - (b.hoSub || 0)) || (a.mok - b.mok);
}

const LEAD_RE = /^([①-⑳㉑-㉟㊱-㊿]|\d+(?:의\d+)?\.|[가나다라마바사아자차카타파하]\.)\s*/;
/** 제목을 통째로 싼 괄호만 뗀다 — “(감면 등)” → “감면 등”. “설치(운영)”의 끝 괄호는 제목의 일부라 그대로 */
export const bareTitle = (s) => { const t = String(s ?? '').trim(); return /^\((?:[^()]|\([^()]*\))*\)$/.test(t) ? t.slice(1, -1).trim() : t; };
const oneLine = (s) => String(s).replace(/\s*\n\s*/g, ' ').trim();

/**
 * 항·호를 고쳐 쓰거나(rewrite) 신설하는(insert) 글을 그 단위의 본문과 딸린 호·목으로 나눈다.
 *   “위원은 다음 각 호의 사람 중에서 위촉한다.\n1. 관계 공무원\n2. 법률 전문가”
 *   → { text: '위원은 … 위촉한다.', subs: [제N항제1호, 제N항제2호] }
 * 줄바꿈 없이 한 줄로 온 글은 확실할 때만 나눈다 — 번호가 둘 이상 1.(가.)부터 차례로 이어지고, 첫 번호 앞 글이
 * 문장 끝·콜론으로 끝나거나 “다음 각 호(목)”로 목록을 열 때(“100분의 1. 다만, … 100분의 2.”, “야간은 2. 5배”는 그대로).
 * 목 단위나 나눌 것이 없는 글은 한 줄로.
 * @returns { text, subs: [{ key, loc, level, lead, text }] }
 */
export function splitUnitText(loc, level, raw) {
  const body = String(raw ?? '').trim().replace(LEAD_RE, '');
  const flat = { text: oneLine(body), subs: [] };
  if (level !== 'hang' && level !== 'ho') return flat;
  const L = `제${loc.jo}조${loc.joSub ? '의' + loc.joSub : ''}`;
  // 항은 “제N조() 본문 1. … 2. …”, 호는 “제N조() 1. 본문 가. … 나. …”로 읽어 나눈다 (빈 제목 “()”은 본문 첫 괄호를 제목으로 읽지 않게)
  const art = parseArticle({ jo: loc.jo, joSub: loc.joSub, text: level === 'hang' ? `${L}() ${body}` : `${L}() 1. ${body}` });
  if (art.units.some((u) => u.level === 'hang')) return flat;
  const hos = art.units.filter((u) => u.level === 'ho');
  if (level === 'ho' && hos.length !== 1) return flat;
  const kids = level === 'hang' ? hos : art.units.filter((u) => u.level === 'mok');
  const head = level === 'hang' ? art.units[0] : hos[0];
  // 한 줄에 호(목)를 하나만 붙인 글(“… 사람으로 한다. 1. 공무원”)은 머리 글이 “다음 각 호(목)”를 말하고 문장으로 끝날 때만 나눈다
  const oneKid = kids.length === 1 && head && /다음\s*(?:의\s*)?각\s*(?:호|목)/.test(head.text) && /다\.$/.test(String(head.text).trim());
  if (!kids.length || (!/\n/.test(body) && kids.length < 2 && !oneKid)) return flat;
  if (!/\n/.test(body)) {
    // 한 줄 글은 확실할 때만 — 번호가 1.(가.)부터 차례로, 첫 번호 앞 글이 문장 끝·콜론이거나 “다음 각 호(목)”로 목록을 열 때
    const nums = kids.map((u) => (level === 'hang' ? (u.loc.hoSub ? -1 : u.loc.ho) : u.loc.mok));
    if (nums.some((n, x) => n !== x + 1)) return flat;
    if (!/[.:：]$/.test(String(head.text).trim()) && !/다음\s*각\s*(?:호|목)/.test(head.text)) return flat;
  }
  const subs = art.units.filter((u) => (level === 'hang' ? u.level === 'ho' || u.level === 'mok' : u.level === 'mok')).map((u) => {
    const l = level === 'hang' ? { ...loc, ho: u.loc.ho, hoSub: u.loc.hoSub, mok: u.loc.mok } : { ...loc, mok: u.loc.mok };
    return { key: locKey(l), loc: l, level: u.level, lead: u.lead, text: oneLine(u.text) };
  });
  return { text: oneLine(head.text), subs };
}

/**
 * 항·호를 머리 글만 주고 고쳐 쓰면(“위원은 다음 각 호의 사람 중에서 시장이 위촉한다.”) 딸린 호·목이 모두 없어진다 — 거부 사유.
 * 새 글에 딸린 호·목이 하나라도 있으면(짝 없는 옛 호·목만 삭제, 한 줄에 붙인 “… 한다. 1. 공무원”도) 또는 새 글이
 * 호·목을 가리키는 말(“다음(의) 각 호”, “다음과 같다”, “아래와 같다”) 없이 문장으로 끝나면(마침표 — 뒤 닫는 따옴표·괄호는 넘김,
 * 마침표 없는 “…위촉한다”도; “위원은 시장이 위촉한다.” — 호를 정말 없애는 것) null.
 */
function lostSubs(st, loc, level, text) {
  if (level !== 'hang' && level !== 'ho') return null;
  const kids = st.units.filter((u) => !u.deleted && u.level === (level === 'hang' ? 'ho' : 'mok') && locKey(u.loc) !== locKey(loc) && isUnder(u.loc, loc));
  if (!kids.length) return null;
  if (splitUnitText(loc, level, text).subs.length) return null;
  const body = String(text).trim().replace(LEAD_RE, '');
  const w = level === 'hang' ? '호' : '목';
  // 딸린 호·목을 가리키는 말 — “다음 각 호”, “다음의 각 호”, “다음과 같다”, “아래와 같다”
  const said = body.match(new RegExp(`(?:다음|아래)\\s*(?:의\\s*)?각\\s*${w}|(?:다음|아래)\\s*(?:과|와)\\s*같[가-힣]*`));
  const says = !!said;
  // 문장 끝 — 마침표(뒤에 닫는 따옴표·괄호가 붙어도), 마침표 없이 “…한다”로 끝난 글
  const end = body.replace(/[\s”"’'」』)）\]]+$/, '');
  if (!says && /(?:[.。]|다)$/.test(end)) return null;
  // 안내문에 옮길 말 — 기존 “다음 각 호(목)”는 그대로, 다른 꼴은 새 글의 말 그대로(“아래와 같다”)
  const sayText = !said ? '' : /^다음\s*각/.test(said[0]) ? `다음 각 ${w}”를` : `${said[0].replace(/\s+/g, ' ')}”${eulReul(said[0])}`;
  kids.sort((a, b) => unitOrder(a.loc, b.loc));
  const name = (u) => (level === 'hang' ? `제${u.loc.ho}호${u.loc.hoSub ? '의' + u.loc.hoSub : ''}` : `${MOK[u.loc.mok - 1]}목`);
  const range = kids.length > 1 ? `${name(kids[0])}부터 ${name(kids.at(-1))}까지가` : `${name(kids[0])}${level === 'hang' ? iGa(name(kids[0])) : '이'}`;
  const key = locKey(loc);
  return `${key}${eulReul(key)} 다음과 같이 고쳐 쓰면 딸린 ${range} 모두 없어집니다${says ? ` — 새 글은 “${sayText} 말하지만 가리킬 ${w}${w === '호' ? '가' : '이'} 없습니다` : ''}. ${w}${w === '호' ? '를' : '을'} 그대로 두려면 고칠 글만 find·replace로 바꾸고, ${w}까지 새로 쓰려면 text에 ${w}${w === '호' ? '를' : '을'} 함께 쓰세요`;
}

/** 제명(자치법규 이름)을 가리키는 target — AI가 “제명”·“조례명” 등으로 준다 */
export const NAME_TARGET = /^(?:제명|조례명|규칙명|자치법규명|조례의제명|조례제명|명칭)$/;
export const isNameTarget = (target) => NAME_TARGET.test(String(target ?? '').replace(/\s+/g, ''));

/**
 * 제명 바꾸기 지시 — replace(제명 안의 글자 바꾸기) 또는 title·rewrite(새 제명 전체).
 * 개정문 “제명 “A”를 “B”로 한다.”와 대비표 첫 행(제명)은 render.js가 만든다.
 * @param cur 앞선 제명 지시를 반영한 지금 제명
 * @returns { newName } 또는 { error }
 */
function nameEditOf(st, e, cur) {
  let next;
  if (e.type === 'replace') {
    if (!e.find) return { error: '제명: 바꿀 문구(find)가 비어 있습니다' };
    const hits = findAll(cur, e.find);
    if (!hits.length) return { error: `제명 “${cur}”에 “${e.find}”${iGa(e.find)} 없습니다` };
    next = replaceIn(cur, cur.slice(hits[0].index, hits[0].index + hits[0].len), e.replace ?? '');
  } else if (e.type === 'title' || e.type === 'rewrite') {
    next = String(e.replace || e.text || '');
  } else return { error: '제명은 바꿀 수만 있습니다(삭제·신설 없음) — replace로 바꿀 글자를, 또는 title로 새 제명 전체를 주세요' };
  next = next.replace(/\s+/g, ' ').trim().replace(/^「\s*|\s*」$/g, '');
  if (!next) return { error: '제명: 새 제명이 비어 있습니다' };
  // 조례 ↔ 규칙처럼 자치법규의 종류가 바뀌는 이름은 받지 않는다 (일부개정으로 할 수 없음)
  const kindOf = (s) => (/규칙$/.test(s) ? '규칙' : /조례$/.test(s) ? '조례' : null);
  if (kindOf(st.name) && kindOf(next) !== kindOf(st.name)) return { error: `새 제명 “${next}”${eunNeun(next)} “${kindOf(st.name)}”로 끝나야 합니다 — 자치법규의 종류는 일부개정으로 바꿀 수 없습니다` };
  return { newName: next };
}

function parseTarget(target) {
  const t = String(target ?? '').replace(/\s+/g, '').replace(/^안/, '');
  return parseRel(t, { doc: null, jo: 0, joSub: 0 });
}

/** 조만 가리킨 신설이 들어갈 자리 — 맨 끝 다음 항(항이 있는 조), 다음 호(각 호만 있는 조), 제2항(둘 다 없는 조). 정할 수 없으면 null */
function nextPlaceIn(st, ok, loc, text) {
  const mine = (l) => l.jo === loc.jo && (l.joSub || 0) === (loc.joSub || 0);
  const all = [...st.units.filter((u) => mine(u.loc)), ...ok.filter((x) => x.type === 'insert' && x.loc && mine(x.loc))];
  const hangs = all.filter((u) => u.level === 'hang').map((u) => u.loc.hang), hos = all.filter((u) => u.level === 'ho' && !u.loc.hang).map((u) => u.loc.ho);
  const L = joKey(loc);
  const nextHang = hangs.length ? Math.max(...hangs) + 1 : 2;
  // 글 앞에 항 번호를 붙여 왔으면 그 번호가 다음 항일 때만(“① … ② …”처럼 조 전체를 쓴 글은 옮기지 않는다)
  const lead = String(text).trim().match(/^[①-⑳]/)?.[0];
  if (lead) return CIRCLED.indexOf(lead) + 1 === nextHang && !/[①-⑳]/.test(String(text).trim().slice(1)) ? `${L}제${nextHang}항` : null;
  if (hangs.length) return `${L}제${nextHang}항`;
  if (hos.length) return `${L}제${Math.max(...hos) + 1}호`;
  return `${L}제2항`;
}

/** 호만 있고 항이 없는 조인가 — 항을 새로 두면 기존 본문과 각 호가 제1항이 된다 */
const hoOnlyArticle = (st, loc) => {
  const mine = (u) => u.loc.jo === loc.jo && (u.loc.joSub || 0) === (loc.joSub || 0) && !u.deleted;
  return !st.units.some((u) => mine(u) && u.level === 'hang') && st.units.some((u) => mine(u) && u.level === 'ho' && !u.loc.hang);
};

/**
 * 호만 있고 항이 없는 조에 항을 새로 두는 지시(insert 제4조제2항, 제3항 …)를 조 전체 고쳐 쓰기(rewrite 제4조) 하나로 바꾼다 (2026. 12. 15.)
 *   “제4조를 다음과 같이 한다.” — ①은 현행 본문과 각 호 그대로, ②부터 새 항.
 *   전에는 “이 도구로는 지원하지 않습니다”로 거부해 AI가 포기했고, 요청한 내용이 통째로 빠졌다(강사 규정 제4조).
 * 근거: 조를 전부 고쳐 쓰는 꼴(“제○조를 다음과 같이 한다.”)은 법제처 「자치법규 입안 길라잡이」(2022) 370쪽 ‘조ㆍ항ㆍ호 등의 전부개정방식’.
 *   다만 같은 책 365쪽의 기본 꼴은 “제○조 제목 외의 부분을 제1항으로 하고, 같은 조에 제2항을 다음과 같이 신설한다.”이고 호가 있는 조를 따로 가리지 않는다.
 *   호가 있는 조에서 전부개정 꼴을 고른 것은 우리 판단이다(이 도구가 딸린 호를 제1항 아래로 옮겨 적지 못함) — 결과에 확인 안내를 붙인다(amend-cli.js).
 * 같은 조의 다른 지시(글자 바꾸기, 호 신설, 제목)는 새 글에 함께 반영한다 — 조 전체 고쳐 쓰기가 말없이 삼키지 않게.
 * 바꾸지 못하는 경우(항 번호가 제2항부터 차례가 아님, 같은 조에 삭제 지시나 거부될 지시가 있음)는 그대로 두어 거부 사유가 쓰는 법을 알려 준다.
 * @returns { edits, converted: [{ jo: '제4조', from: ['제4조제2항', …] }] }
 */
export function hangInsertsToRewrite(st, edits) {
  const list = [...(edits ?? [])];
  const converted = [];
  if (!st?.articles?.length || !st?.units || !st?.byKey) return { edits: list, converted };
  const locOf = (e) => (e && !isNameTarget(e.target) ? parseTarget(e.target) : null);
  const jos = new Map(); // 조 열쇠 → 새 항 지시들
  for (const e of list) {
    const loc = locOf(e);
    if (e?.type !== 'insert' || !loc || levelOf(loc) !== 'hang') continue;
    const k = joKey(loc);
    if (!jos.has(k)) jos.set(k, []);
    jos.get(k).push({ e, loc });
  }
  for (const [k, ins] of jos) {
    const { jo, joSub } = ins[0].loc;
    const article = articleAt(st, { jo, joSub });
    const head = st.byKey.get(k);
    if (!article || !head || head.deleted || !hoOnlyArticle(st, ins[0].loc)) continue;
    ins.sort((x, y) => x.loc.hang - y.loc.hang);
    if (ins.some((x, i) => x.loc.hang !== i + 2 || !String(x.e.text ?? '').trim())) continue;
    const hangSet = new Set(ins.map((x) => x.e));
    const others = list.filter((e) => { const l = locOf(e); return !hangSet.has(e) && l && joKey(l) === k; });
    if (others.some((e) => levelOf(locOf(e)) === 'jo' && e.type !== 'title' && e.type !== 'replace')) continue; // 조 자체를 고쳐 쓰거나 지우는 지시가 따로 있음
    let units = article.units.filter((u) => !u.deleted).map((u) => ({ ...u }));
    let title = null;
    if (others.length) {
      const sub = validateEdits(st, others);
      if (sub.errors.length || sub.ok.some((e) => e.type === 'delete')) continue;
      const art = applyEdits(st, sub.ok).find((x) => x.key === k);
      if (!art || art.new.some((u) => u.status === 'deleted')) continue;
      units = art.new;
      if (art.newTitle !== art.oldTitle) title = art.newTitle;
    }
    const first = units.map((u) => (u.level === 'jo' ? `① ${u.text}` : `${leadOf(u.loc, u.level)} ${u.text}`));
    const added = ins.map((x) => `${CIRCLED[x.loc.hang - 1]} ${String(x.e.text).trim().replace(/^[①-⑳]\s*/, '')}`);
    const whys = [...new Set([...ins.map((x) => x.e.why), ...others.map((e) => e.why)].filter(Boolean))];
    const from = ins.map((x) => locKey(x.loc));
    const rewrite = { type: 'rewrite', target: k, ...(title ? { title } : {}), text: [...first, ...added].join('\n'), ...(whys.length ? { why: whys.join(' / ') } : {}), fromHangInserts: from };
    const gone = new Set([...hangSet, ...others]);
    list.splice(list.indexOf(ins[0].e), 0, rewrite);
    for (let i = list.length - 1; i >= 0; i--) if (gone.has(list[i])) list.splice(i, 1);
    converted.push({ jo: k, from });
  }
  return { edits: list, converted };
}

/** 조 전체 고쳐 쓰기로 바꾼 것을 결과에 알리는 글(결재 전 확인) — 우리 판단임을 밝힌다 */
export const hangRewriteNote = (e) => {
  const L = e.key ?? e.target, hangs = e.fromHangInserts.map((x) => x.slice(L.length));
  const span = hangs.length > 2 ? `${hangs[0]}부터 ${hangs.at(-1)}까지` : hangs.join(' 및 ');
  return `호가 있는 조(${L})에 ${span}${eulReul(span)} 새로 두어 현행 본문과 각 호가 제1항이 됩니다 — 개정문은 “${L} 제목 외의 부분을 제1항으로 하고, 같은 조에 ${span}${eulReul(span)} … 신설한다.”(법제처 「자치법규 입안 길라잡이」(2022) 365쪽) 꼴로 씁니다. 제1항이 현행 본문과 각 호 그대로인지 확인하세요. 같은 조의 다른 곳(글자ㆍ호)도 함께 고치면 “${L}${eulReul(L)} 다음과 같이 한다.”(같은 책 370쪽)로 나오는데, 그때 이 문형을 고른 것은 우리 판단입니다`;
};

/**
 * @returns { ok: [정규화된 edit], errors: [{ edit, message }] }
 *   정규화된 edit = { ...edit, loc, level, unit(현행 단위|null), parentKey? }
 */
export function validateEdits(st, edits) {
  const ok = [], errors = [];
  const pendingText = new Map(); // 같은 단위에 여러 replace가 올 때 앞선 치환을 반영해 검사
  const newKeys = new Set();
  let undone = null; // 앞 지시를 도로 물린 자리
  let nameEdit = null; // 제명 지시는 하나로 모은다 (여러 replace면 차례로 반영)
  // 호만 있는 조에 항을 새로 두는 지시는 조 전체 고쳐 쓰기로 바꿔 받는다(hangInsertsToRewrite)
  // 글자까지 똑같은 바꾸기가 두 번 오면 하나만 둔다 — “한다.”를 “한다. 다만, ….”로가 두 번 반영돼 단서가 둘 생겼다(2026. 12. 22.)
  const once = new Set();
  const list = hangInsertsToRewrite(st, edits).edits.filter((e) => {
    if (e?.type !== 'replace') return true;
    const k = JSON.stringify([String(e.target ?? '').replace(/\s+/g, ''), e.find, e.replace ?? '']);
    return !once.has(k) && once.add(k);
  }); // 자리를 고쳐 다시 넣는 지시가 생길 수 있다(아래 “딸린 단위 한 곳에만 있으면”)
  // 신설 지시는 번호 차례로 검사한다 — 제3항 신설이 제2항 신설보다 먼저 와도 둘 다 받게(전반검토3 페이블 10, 우리 판단). 다른 지시의 자리는 그대로
  {
    const at = list.map((e, i) => (e?.type === 'insert' && parseTarget(e.target) ? i : -1)).filter((i) => i >= 0);
    const sorted = at.map((i) => list[i]).sort((a, b) => unitOrder(parseTarget(a.target), parseTarget(b.target)));
    at.forEach((i, k) => { list[i] = sorted[k]; });
  }
  for (let li = 0; li < list.length; li++) {
    let e = list[li];
    const fail = (message) => errors.push({ edit: e, message });
    if (isNameTarget(e.target)) {
      const r = nameEditOf(st, e, nameEdit?.newName ?? st.name);
      if (r.error) { fail(r.error); continue; }
      if (nameEdit) { nameEdit.newName = r.newName; if (e.why && !nameEdit.why) nameEdit.why = e.why; continue; }
      nameEdit = { type: 'name', target: '제명', key: '제명', level: 'name', loc: null, unit: null, given: e.type, oldName: st.name, newName: r.newName, ...(e.why ? { why: e.why } : {}) };
      ok.push(nameEdit);
      continue;
    }
    const loc = parseTarget(e.target);
    if (!loc) { fail(typeof e.target === 'string' && e.target.trim() ? `대상 위치를 읽지 못함: “${e.target}”` : '고칠 자리(target)가 비어 있습니다 — “제5조제2항”처럼 적으세요'); continue; }
    const key = locKey(loc);
    const level = levelOf(loc);
    const unit = st.byKey.get(key) ?? null;
    const article = articleAt(st, loc);

    if (e.type === 'insert') {
      // 항은 가지번호가 없다 — 가운데 항을 새로 두려면 뒤 항을 한 칸씩 옮기거나 조 전체를 고쳐 써야 한다(길라잡이, 전반검토3 페이블 9). 기존 항을 덮어쓰라고 이끌지 않는다
      // 조만 가리킨 신설(“제16조에 항을 새로 둔다”)은 그 조의 맨 끝 다음 자리로 — 항이 있는 조는 다음 항, 각 호만 있는 조는 다음 호, 둘 다 없으면 제2항(우리 판단, 2026. 12. 15. 사용자 지적)
      //   새 조 제목(title)을 함께 주었으면 조를 새로 두려던 것이므로 그대로 거부해 가지번호를 쓰게 한다
      if (unit && !unit.deleted && level === 'jo' && !e.retargetedFrom && !String(e.title ?? '').trim() && String(e.text ?? '').trim()) {
        const to = nextPlaceIn(st, ok, loc, e.text);
        if (to) { list.splice(li + 1, 0, { ...e, target: to, retargetedFrom: e.target }); continue; }
      }
      if (unit && !unit.deleted) { fail(level === 'jo' ? `${key}${eunNeun(key)} 이미 있습니다 — 이 조에 항ㆍ호를 더하려면 target에 번호까지(예: ${key}제2항), 조를 새로 두려면 가지번호(예: ${key}의2)를, 있는 글을 고치려면 replaceㆍrewrite를 쓰세요` : level === 'hang' ? `${key}${eunNeun(key)} 이미 있습니다 — 항은 가지번호를 쓸 수 없으니, 기존 항 사이에 넣으려면 조 전체를 rewrite로 고쳐 쓰고(현행 항을 모두 그대로 담아), 끝에 더하려면 맨 뒤 번호로 신설하세요` : `${key}${eunNeun(key)} 이미 있습니다 — 신설이 아니라 replace·rewrite를 쓰세요`); continue; }
      if (level === 'jo') {
        // 삭제된 조의 자리에 새로 두는 것은 신설(길라잡이 367~369쪽) — 뒤 조가 있어도 된다
        if (!loc.joSub && !unit?.deleted && st.articles.some((a) => a.jo > loc.jo)) { fail(`${key} 뒤에 조가 이미 있어 번호를 밀어야 합니다 — 가지번호(예: 제${loc.jo - 1 || loc.jo}조의2)를 쓰세요`); continue; }
        // 조 번호를 건너뛰지 않는다 — 마지막이 제6조면 다음은 제7조(전반검토3 페이블 8)
        if (!loc.joSub && loc.jo > 1 && !unit && ![...st.articles, ...ok.filter((x) => x.level === 'jo').map((x) => x.loc)].some((a) => a.jo === loc.jo - 1 && !(a.joSub > 0))) { fail(`${key} 앞에 제${loc.jo - 1}조가 없습니다 — 조 번호는 차례로 씁니다(지금 마지막 제${Math.max(...st.articles.map((a) => a.jo))}조)`); continue; }
        // 제8조의2의 앞은 제8조, 제8조의3의 앞은 제8조의2 (“제8조의1”은 없다)
        const prevSub = loc.joSub === 2 ? 0 : loc.joSub - 1;
        if (loc.joSub === 1) { fail(`${key}${eunNeun(key)} 쓰지 않는 번호입니다 — 제${loc.jo}조의2부터 씁니다`); continue; }
        if (loc.joSub && ![...st.articles, ...ok.filter((x) => x.level === 'jo').map((x) => x.loc)].some((a) => a.jo === loc.jo && (a.joSub || 0) === prevSub)) { fail(`${key}의 앞 조(제${loc.jo}조${prevSub ? '의' + prevSub : ''})가 없습니다`); continue; }
        if (loc.joSub && st.articles.some((a) => a.jo === loc.jo && (a.joSub || 0) >= loc.joSub)) { fail(`${key}${eunNeun(key)} 이미 있거나 뒤 가지번호가 있습니다`); continue; }
        ok.push({ ...e, loc, level, key, unit: null });
        newKeys.add(key);
        continue;
      }
      if (!article) { fail(`${joKey(loc)}${iGa(joKey(loc))} 없습니다`); continue; }
      const parentLoc = level === 'hang' ? { ...loc, hang: 0 } : level === 'ho' ? { ...loc, ho: 0, hoSub: 0, mok: 0 } : { ...loc, mok: 0 };
      const parentKey = locKey(parentLoc);
      // 항이 있는 조에 “제6조제1호”를 새로 두라는 지시 — 각 호가 있는 항이 하나뿐이면 그 항으로, 아니면 항까지 달라고 거부한다
      if (level === 'ho' && !loc.hang) {
        const hangs = (article.units ?? []).filter((u) => u.level === 'hang' && !u.deleted);
        if (hangs.length) {
          const withHo = hangs.filter((h) => article.units.some((u) => u.level === 'ho' && u.loc.hang === h.loc.hang));
          if (withHo.length === 1 && !e.retargetedFrom) { list.splice(li + 1, 0, { ...e, target: locKey({ ...loc, hang: withHo[0].loc.hang }), retargetedFrom: e.target }); continue; }
          fail(`${joKey(loc)}에는 항이 있습니다 — 호를 새로 둘 자리를 항까지 적어 주세요(예: ${joKey(loc)}제1항제${loc.ho}호)`);
          continue;
        }
      }
      if (!st.byKey.has(parentKey) && !newKeys.has(parentKey)) { fail(`${key}${eulReul(key)} 넣을 상위 조문 ${parentKey}${iGa(parentKey)} 없습니다`); continue; }
      const siblings = [...st.units, ...ok.filter((x) => x.type === 'insert').map((x) => ({ loc: x.loc, level: x.level }))]
        .filter((u) => u.level === level && locKey({ ...u.loc, ...(level === 'hang' ? { hang: 0 } : level === 'ho' ? { ho: 0, hoSub: 0, mok: 0 } : { mok: 0 }) }) === parentKey);
      // “그 밖에 …” 호는 목록의 맨 끝을 맡는다 — 그 바로 뒤(맨 뒤 번호나 그 호의 가지번호)에는 넣지 않는다
      if (level === 'ho') {
        const ord = (u) => u.loc.ho * 1000 + (u.loc.hoSub || 0);
        const prev = siblings.filter((u) => ord(u) < ord({ loc })).sort((a, b) => ord(b) - ord(a))[0];
        if (prev?.text && /^그\s*밖에/.test(prev.text.trim()) && !siblings.some((u) => ord(u) > ord({ loc }))) {
          fail(`${key}: 바로 앞 제${prev.loc.ho}호${prev.loc.hoSub ? '의' + prev.loc.hoSub : ''}(“그 밖에 …”) 뒤에는 넣지 않습니다 — 내용이 가장 가까운 호 바로 뒤에 가지번호(예: 제1호의2)로 넣으세요`);
          continue;
        }
      }
      if (level === 'ho' && loc.hoSub) {
        const base = siblings.filter((u) => u.loc.ho === loc.ho);
        const maxSub = Math.max(1, ...base.map((u) => u.loc.hoSub || 1));
        if (!base.length) { fail(`${key}의 본 호(제${loc.ho}호)가 없습니다`); continue; }
        if (loc.hoSub !== maxSub + 1) { fail(`${key} 대신 제${loc.ho}호의${maxSub + 1}이어야 합니다`); continue; }
      } else {
        const n = level === 'hang' ? loc.hang : level === 'ho' ? loc.ho : loc.mok;
        // 항이 없는 조에 항을 더하면 기존 본문이 제1항이 된다 — “제5조에 제2항을 다음과 같이 신설한다.”
        const noHang = level === 'hang' && !siblings.length;
        if (noHang && n === 1) { fail(`${key}: 항이 없는 조에는 제1항을 신설하지 않습니다 — 기존 본문이 제1항이 되므로 제2항부터 신설하세요`); continue; }
        if (noHang && st.units.some((u) => u.level === 'ho' && u.loc.jo === loc.jo && (u.loc.joSub || 0) === (loc.joSub || 0) && !u.loc.hang)) { fail(`${key}: 호가 있는 조에 항을 새로 두려면 조 전체를 고쳐 씁니다 — rewrite로 target “${joKey(loc)}”, text에 “① 현행 본문과 각 호(글자 그대로)”를 쓰고 이어서 “② …”부터 새 항을 모두 쓰세요. 이 조의 다른 지시(글자 바꾸기·호 신설·삭제)도 그 text에 함께 반영하고 따로 내지 않습니다`); continue; }
        const max = noHang ? 1 : Math.max(0, ...siblings.map((u) => (level === 'hang' ? u.loc.hang : level === 'ho' ? u.loc.ho : u.loc.mok)));
        // 삭제된 항·호 자리(“③ 삭제 <2019.12.20.>”)에 다시 두는 개정문은 아직 만들지 못한다 — 말없이 겹쳐 싣지 않고 거부해 알린다(전반검토3 페이블 5)
        if (unit?.deleted) { fail(`${key}${eunNeun(key)} 삭제된 자리입니다 — 그 자리에 다시 두는 개정문은 아직 만들지 못합니다. 맨 뒤 번호로 신설하거나 개정문을 직접 고치세요`); continue; }
        if (n !== max + 1) {
          fail(n <= max
            ? `${key}${eulReul(key)} 넣으면 뒤 번호가 밀립니다 — ${level === 'ho' ? `내용이 가장 가까운 호 바로 뒤의 가지번호(예: 제${n - 1}호의2)` : '맨 뒤 번호'}를 쓰세요`
            : `${key} 앞에 번호가 비어 있습니다 (현재 마지막 ${max})`);
          continue;
        }
      }
      if (!String(e.text ?? '').trim()) { fail(`${key} 신설 문구(text)가 비어 있습니다`); continue; }
      ok.push({ ...e, loc, level, key, unit: null, parentKey });
      newKeys.add(key);
      continue;
    }

    if (!unit) { fail(`${key}${iGa(key)} 현행 조례에 없습니다`); continue; }
    if (unit.deleted) { fail(`${key}${eunNeun(key)} 이미 삭제된 조문입니다`); continue; }
    if (e.type === 'replace') {
      const cur = pendingText.get(key) ?? unit.text;
      if (!e.find) { fail(`${key}: 바꿀 문구(find)가 비어 있습니다`); continue; }
      // 따옴표 안에는 줄을 바꿔 적을 수 없다 — 호ㆍ목을 함께 넣으려는 지시는 신설 지시로 받는다
      if (/\n/.test(e.replace ?? '')) {
        if (/\n\s*(?:[①-⑳]|\d+(?:의\d+)?\.|[가-하]\.)/.test(e.replace)) { fail(`${key}: 바꿀 말(replace)에 항ㆍ호ㆍ목이 들어 있습니다 — 항ㆍ호ㆍ목은 신설(insert) 지시로 나누거나 ${key}${eulReul(key)} 고쳐 쓰는(rewrite) 지시로 주세요`); continue; }
        e = { ...e, replace: e.replace.replace(/\s*\n\s*/g, ' ') };
      }
      const found = checkFind(cur, e.find);
      if (found.error === 'missing') {
        // 현행 원문에 같은 조 번호가 둘 — 지시는 뒤의 조에 걸린다. 앞의 조를 고치려던 것이면 까닭을 바로 말한다
        const twins = st.articles.filter((a) => a.jo === loc.jo && (a.joSub || 0) === (loc.joSub || 0) && a !== article && a.units.some((u) => findAll(u.text ?? '', e.find).length));
        if (twins.length) { fail(`현행 원문에 ${joKey(loc)}${iGa(joKey(loc))} 둘 있어 “${e.find}”${iGa(e.find)} 든 앞쪽 ${joKey(loc)}${twins[0].title ? `(${twins[0].title})` : ''}는 이 도구로 고칠 수 없습니다 — 공포 원문을 확인해 그 조는 한글에서 직접 고치세요`); continue; }
        // 그 단위 글에는 없고 딸린 항·호·목에만 있으면 실제 자리를 알려 준다 — 지시를 그 단위로 다시 주게
        const below = st.units.filter((u) => u !== unit && !u.deleted && isUnder(u.loc, loc) && findAll(pendingText.get(u.key) ?? u.text ?? '', e.find).length);
        // 한 곳에만 있으면 그 자리로 찾아 들어간다 — “제5조”라고만 해도 제1항만 남은 조는 “제5조제1항”으로(자치법규 입안 길라잡이 359쪽: 제1항만 남은 조도 “제○조제1항”으로 인용)
        // 여러 곳에 있으면 곳마다 나눈 지시로 — “제7조의 교육생을 훈련생으로”는 그 조의 모든 항을 고치라는 뜻으로 본다(우리 판단, 2026. 12. 15. 사용자 지적).
        //   전에는 “target을 그 단위로 주세요”로 거부했다. 나눈 지시에는 retargetedFrom(처음 받은 자리)ㆍsplitInto(나눈 수)를 남긴다. 개정문은 “제7조제1항부터 제3항까지 중 … 각각”(render.js)
        if (below.length && !e.retargetedFrom) { list.splice(li + 1, 0, ...below.map((u) => ({ ...e, target: u.key, retargetedFrom: e.target, ...(below.length > 1 ? { splitInto: below.length } : {}) }))); continue; }
        if (below.length) { fail(`${key}의 본문에는 “${e.find}”${iGa(e.find)} 없고 ${below.map((u) => u.key).join(', ')}에 있습니다 — target을 그 단위로 주세요(여러 곳이면 곳마다 지시를 나눠서)`); continue; }
        fail(`${key}에 “${e.find}”${iGa(e.find)} 없습니다`);
        continue;
      }
      if (found.error) { fail(`${key}: ${found.error}`); continue; }
      // 개정문은 조례에 실제로 적힌 글자를 인용해야 한다 — AI가 “·”로 써도 조례가 “ㆍ”면 “ㆍ”로, 띄어쓰기도 조례대로
      const spots = findAll(cur, e.find);
      // 띄어쓰기ㆍ가운뎃점만 다른 같은 말이 섞여 있으면(“국방 관련 학과와 국방관련 기업”) 개정문이 한 표기만 인용하게 된다 — 이웃 낱말까지 넓혀 곳마다 나눈다
      if (new Set(spots.map((x) => cur.slice(x.index, x.index + x.len))).size > 1 && !e.splitSpelling) {
        const parts = spots.map((x) => widenOne(cur, x, e.replace ?? ''));
        if (parts.every(Boolean) && parts.every((p, i) => !i || p.at >= parts[i - 1].end)) { list.splice(li + 1, 0, ...parts.map((p) => ({ ...e, find: p.find, replace: p.replace, splitSpelling: true }))); continue; }
      }
      const h = spots[0];
      let actual = cur.slice(h.index, h.index + h.len);
      const fitted = fitSpaces(cur, spots, e, actual);
      if (fitted) { actual = fitted.find; e = { ...e, findGiven: e.find, find: fitted.find, replace: fitted.replace }; }
      // 앞 지시가 새로 넣은 글을 다시 바꾸는 지시 — 개정문은 현행 글을 인용해야 하므로 앞 지시에 합친다. 현행에도 있는 글이면 어디를 고칠지 갈려 거부한다
      const before = findAll(unit.text, e.find).length, now = findAll(cur, e.find).length;
      if (now > before) {
        const prev = ok.filter((x) => x.type === 'replace' && x.key === key && findAll(x.replace ?? '', e.find).length);
        if (!before && prev.length === 1) {
          let merged = replaceLoose(prev[0].replace, actual, e.replace ?? '');
          let next = replaceIn(cur, actual, e.replace ?? '');
          // 넣었던 단서를 다시 빼면 “수 있다. ”처럼 빈칸만 남는다 — 다듬고, 현행과 같아지면 앞 지시를 없던 것으로(2026. 12. 22.)
          if (merged != null && next != null) {
            if (!/\s$/.test(prev[0].find)) merged = merged.replace(/\s+$/, '');
            next = next.replace(/ {2,}/g, ' ').trimEnd();
            if (merged === prev[0].find) { ok.splice(ok.indexOf(prev[0]), 1); pendingText.set(key, next); undone = key; continue; }
          }
          if (merged != null && next != null && replaceLoose(unit.text, prev[0].find, merged) != null) { prev[0].replace = merged; pendingText.set(key, next); continue; }
        }
        // 찾을 글이 앞 지시가 넣은 글과 그 옆의 현행 글에 걸침(“14일→21일” 다음 “21일 이내→30일 이내”) — 현행 글로 되돌려 한 지시로 합친다
        if (!before) {
          const span = ok.filter((x) => x.type === 'replace' && x.key === key && x.replace && findAll(actual, x.replace).length === 1 && findAll(unit.text, x.find).length === 1);
          const wide = span.length === 1 && now === 1 ? replaceLoose(actual, span[0].replace, span[0].find) : null;
          const next = wide && findAll(unit.text, wide).length === 1 ? replaceIn(cur, actual, e.replace ?? '') : null;
          if (next?.trim() && next !== unit.text && !josaMismatch(cur, findAll(cur, e.find), e.replace ?? '')) { span[0].find = wide; span[0].replace = e.replace ?? ''; pendingText.set(key, next); continue; }
          fail(`${key}: “${e.find}”${iGa(e.find)} 현행 글에 없고 앞 지시가 고친 뒤에야 생기는 글입니다 — 두 지시를 하나로 합쳐 현행 글에서 바로 바꾸세요`); continue;
        }
        if (before) { fail(`${key}: “${e.find}”${iGa(e.find)} 앞 지시가 새로 넣은 글에도 있어 두 번 고쳐집니다 — 두 지시를 하나로 합쳐 현행 글에서 바로 바꾸세요`); continue; }
      }
      const left = replaceIn(cur, actual, e.replace ?? '');
      // 글을 모두 지우는 바꾸기 — 번호만 남은 호ㆍ항이 되고 대비표에도 삭제로 보이지 않는다(2026. 12. 23.)
      if (!String(left ?? '').trim()) { fail(`${key}의 글을 모두 지우면 번호만 남습니다 — ${key}${eulReul(key)} 없애려면 삭제(delete)로 주세요`); continue; }
      // 문장 끝 서술어를 지우면(“둘 수 있다” → “”) “둘 .”처럼 끝나지 않은 문장이 남는다
      // (빈칸을 다듬기 전 글로 본다)
      if (/\s[.]/.test(replaceLoose(cur, actual, e.replace ?? '')) && !/\s[.]/.test(cur)) { fail(`${key}: “${actual}”${eulReul(actual)} 지우면 문장이 끝나지 않습니다 — 문장 끝까지 바꿀 말(replace)을 주거나 그 문장을 통째로 지우세요`); continue; }
      const strand = !e.replace && !fitted && cur.slice(h.index + h.len).match(TAIL_JOSA)?.[1];
      if (strand && /\s$/.test(cur.slice(0, h.index)) && NOT_NOUN.test(cur.slice(0, h.index).trim())) { fail(`${key}: “${actual}”${eulReul(actual)} 지우면 조사 “${strand}”${iGa(strand)} 홀로 남습니다 — 앞뒤 낱말까지 넣어 바꾸세요`); continue; }
      // 단서ㆍ후단이 얽힌 두 지시 — 개정문은 새 단서ㆍ후단을 글 끝에 두므로, 앞 지시가 같은 자리에 넣은 글과 차례가 어긋난다
      const earlier = ok.filter((x) => x.type === 'replace' && x.key === key), op = earlier.length ? tailOp(unit.text, actual, e.replace ?? '') : null;
      if (op?.op === 'insert' && !tailOp(cur, actual, e.replace ?? '')) { fail(`${key}: ${op.kind}${eulReul(op.kind)} 새로 두는 자리에 앞 지시가 넣은 글이 있습니다 — 두 지시를 하나로 합치세요`); continue; }
      const rewrote = earlier.find((x) => tailOp(unit.text, x.find, x.replace ?? '')?.op === 'rewrite' && findAll(x.replace, e.find).length);
      if (rewrote) { fail(`${key}: “${e.find}”${iGa(e.find)} 앞 지시가 고쳐 쓴 단서ㆍ후단에도 있습니다 — 고쳐 쓸 글에 함께 반영하세요`); continue; }
      const doubled = ['다만,', '이 경우'].find((w) => !String(e.find).includes(w) && String(e.replace ?? '').includes(w) && cur.includes(w) && !unit.text.includes(w));
      if (doubled) { fail(`${key}: 앞 지시가 이미 “${doubled}” 문장을 새로 두었습니다 — 두 지시를 하나로 합치세요`); continue; }
      // find를 개정문 꼴(인용 안 “원장” → ‘원장’)로 옮겨 적었으면 replace도 그 꼴이다 — 조문에 들어갈 글이므로 겹따옴표로 되돌린다
      if (/[‘’]/.test(e.find) && !/[‘’]/.test(actual) && /[“”]/.test(actual) && e.replace) e = { ...e, replace: e.replace.replace(/‘/g, '“').replace(/’/g, '”') };
      // 바꾼 말 뒤에 붙은 조사가 받침과 맞는지: “경비를” → “비용를”이 되지 않게
      const bad = josaMismatch(cur, findAll(cur, e.find), e.replace ?? '');
      // 숫자로 끝나는 말(“100분의 90을” → “100분의 85을”)은 거부하지 않고 알린다 — 개정문은 숫자만 바꾸는 꼴로 적는 일이 많다
      const numJosa = bad && /\d$/.test(e.replace.trim()) ? `${key}: “${actual}${bad.josa}”의 숫자만 바꾸면 “${e.replace}${bad.josa}”${iGa(bad.josa)} 됩니다 — 조사까지 “${e.replace}${bad.want}”${euroRo(bad.want)} 고칠지 보세요` : null;
      if (bad && !numJosa && /^[”’"']/.test(bad.josa)) { const j = bad.josa.slice(1), w = bad.want.slice(1); fail(`${key}: “${e.replace}” 뒤의 조사 “${j}”${iGa(j)} 받침과 맞지 않습니다. 따옴표와 조사까지 넣어 find는 “${actual}”${j}, replace는 “${e.replace}”${w}${euroRo(w)} 적으세요`); continue; }
      if (bad && !numJosa) { fail(`${key}: “${e.replace}” 뒤에 붙는 조사 “${bad.josa}”${iGa(bad.josa)} 맞지 않습니다(“${e.replace}${bad.josa}”) — find와 replace에 조사까지 넣으세요(예: “${actual}${bad.josa}” → “${e.replace}${bad.want}”)`); continue; }
      // 바꿔도 글이 그대로인 지시(“시장”을 “시장”으로)는 개정할 것이 없다
      if (replaceLoose(cur, actual, e.replace ?? '') === cur) { fail(`${key}: “${actual}”${eulReul(actual)} 같은 글로 바꾸는 지시라 고칠 것이 없습니다`); continue; }
      pendingText.set(key, replaceIn(cur, actual, e.replace ?? ''));
      ok.push({ ...e, find: actual, findGiven: e.findGiven ?? (actual !== e.find ? e.find : undefined), loc, level, key, unit, times: found.times, ...(numJosa ? { numJosa } : {}) });
    } else if (e.type === 'title') {
      if (level !== 'jo') { fail(`제목은 조 단위만 바꿀 수 있습니다: ${key}`); continue; }
      if (!e.replace) { fail(`${key}: 새 제목(replace)이 비어 있습니다`); continue; }
      if (bareTitle(e.replace) === bareTitle(article.title ?? '')) { fail(`${key}: 지금 제목과 같은 제목이라 고칠 것이 없습니다`); continue; }
      ok.push({ ...e, loc, level, key, unit, oldTitle: article.title });
    } else if (e.type === 'delete' || e.type === 'rewrite') {
      if (e.type === 'rewrite' && !String(e.text ?? '').trim()) { fail(`${key}: 새 문구(text)가 비어 있습니다`); continue; }
      if (e.type === 'rewrite' && level === 'jo' && !bareTitle(article.title ?? '') && !bareTitle(e.title ?? '') && !/^제\d+조(?:의\d+)?\s*\([^)]+\)/.test(String(e.text).trim()) && !edits.some((x) => x.type === 'title' && String(x.target).replace(/\s/g, '') === key)) { fail(`${key}: 지금 제목이 없는 조입니다 — 고쳐 쓰려면 제목(title)을 함께 주세요`); continue; }
      const blank = e.type === 'rewrite' && String(e.text).match(/([①-⑳])\s*(?=[②-⑳]|$)/)?.[1];
      if (blank) { fail(`${key}: 새 문구에서 ${blank}의 글이 비어 있습니다`); continue; }
      if (e.type === 'rewrite') { const lost = lostSubs(st, loc, level, e.text); if (lost) { fail(lost); continue; } }
      if (e.type === 'rewrite' && level !== 'jo' && !pendingText.has(key) && !edits.some((x) => x !== e && String(x.target).replace(/\s/g, '').startsWith(key))) {
        const sp = splitUnitText(loc, level, e.text), subs = st.units.filter((u) => u !== unit && !u.deleted && isUnder(u.loc, loc)), sq = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
        if (sq(sp.text) === sq(unit.text) && sp.subs.length === subs.length && sp.subs.every((s) => sq(s.text) === sq(subs.find((u) => u.key === s.key)?.text))) { fail(`${key}: 지금 글과 같은 글로 고쳐 쓰는 지시라 고칠 것이 없습니다`); continue; }
      }
      ok.push({ ...e, loc, level, key, unit });
    } else fail(`알 수 없는 수정 종류: ${e.type}`);
  }
  if (undone && !ok.length && !errors.length) errors.push({ edit: list.at(-1), message: `${undone}: 앞 지시가 넣은 글을 도로 빼서 현행과 같습니다 — 고칠 것이 없습니다` });
  // 있던 단서ㆍ후단을 지우는 지시와 같은 종류를 새로 두는 지시가 따로 왔으면 “단서를 다음과 같이 한다” 하나로 — 나누면 새 단서까지 지우라는 말이 된다
  for (const d of ok.filter((x) => x.type === 'replace')) {
    const del = tailOp(d.unit.text, d.find, d.replace ?? '');
    if (del?.op !== 'delete') continue;
    const segs = d.unit.text.slice(d.unit.text.indexOf(d.find));
    const ins = ok.find((x) => x !== d && x.type === 'replace' && x.key === d.key && x.replace?.startsWith(x.find) && (del.kind === '단서' ? /^\s*다만\s*,/ : /^\s*이\s*경우/).test(x.replace.slice(x.find.length)));
    if (!ins || !segs || d.replace) continue;
    d.find = d.find.trim(); d.replace = ins.replace.slice(ins.find.length).trim();
    ok.splice(ok.indexOf(ins), 1);
  }
  // 항·호를 고쳐 쓰면 딸린 호·목도 그 글로 바뀐다 — 같은 묶음에서 그 아래 단위를 따로 고치는 지시는 함께 둘 수 없다
  // 띄어쓰기만 바꾸는 제명 정비(“시설사용료 징수조례” → “시설 사용료 징수 조례”)는 받는다 — 글자가 똑같을 때만 거부(우리 판단: 알기 쉬운 법령 정비에서 흔함)
  if (nameEdit && nameEdit.newName === st.name.replace(/\s+/g, ' ').trim()) {
    ok.splice(ok.indexOf(nameEdit), 1);
    errors.push({ edit: { type: nameEdit.given, target: '제명' }, message: `새 제명이 지금 제명(“${st.name}”)과 같습니다` });
  }
  // 조 전체 고쳐 쓰기·조 삭제도 — 전에는 같은 조의 다른 지시가 말없이 버려졌다(전반검토3 페이블 1). 제목 바꾸기는 함께 둘 수 있다
  const rewrites = ok.filter((x) => (x.type === 'rewrite' && (x.level === 'jo' || x.level === 'hang' || x.level === 'ho')) || (x.type === 'delete' && x.level === 'jo'));
  const clash = (x) => x.loc && x.type !== 'title' && rewrites.find((r) => r !== x && r.key !== x.key && isUnder(x.loc, r.loc));
  // 같은 자리를 지우면서 고치기, 고쳐 쓰면서 글자 바꾸기처럼 함께 둘 수 없는 지시 (2026. 12. 22.) —
  //   전에는 “제10조제1항을 다음과 같이 하고, 같은 조 제1항 중 …”처럼 말이 안 되는 개정문이 나오거나 대비표를 만들다 멈췄다
  const dels = ok.filter((x) => x.type === 'delete' && x.level !== 'jo');
  const same = (x, type) => ok.find((y) => y !== x && y.type === type && y.key === x.key);
  const first = (x) => ok.find((y) => y.type === x.type && y.key === x.key) === x;
  const kept = [];
  for (const x of ok) {
    if (!x.loc) { kept.push(x); continue; }
    const r = clash(x), d = dels.find((y) => y !== x && (y.key === x.key || isUnder(x.loc, y.loc)));
    const reject = (message) => errors.push({ edit: x, message });
    // 똑같은 삭제가 두 번 오거나, 지우는 항에 딸린 호를 또 지우는 지시는 결과가 같으므로 하나만 둔다
    if (x.type === 'delete' && (!first(x) || (d && d.key !== x.key))) continue;
    if (r?.type === 'delete') reject(`${r.key}${eulReul(r.key)} 삭제하는 지시가 함께 있어 ${x.key} 지시는 반영되지 않습니다 — 조를 지울지, 이 지시를 둘지 하나만 고르세요`);
    else if (r) reject(`${x.key}${eunNeun(x.key)} ${r.key}${eulReul(r.key)} 다음과 같이 고쳐 쓰는 지시에 들어 있습니다 — ${r.level === 'jo' ? '이 지시 내용을' : '딸린 호·목까지'} ${r.key}의 새 글(text)에 함께 쓰세요`);
    else if (d && x.type !== 'delete') reject(`${d.key}${eulReul(d.key)} 삭제하는 지시가 함께 있어 ${x.key} 지시는 반영되지 않습니다 — ${d.key}${eulReul(d.key)} 지울지, 이 지시를 둘지 하나만 고르세요`);
    else if (x.type === 'replace' && same(x, 'rewrite')) reject(`${x.key}${eunNeun(x.key)} 다음과 같이 고쳐 쓰는 지시가 함께 있습니다 — “${x.replace}”까지 반영한 글을 ${x.key}의 새 글(text)에 쓰세요`);
    else if (x.type === 'rewrite' && !first(x)) reject(`${x.key}${eulReul(x.key)} 고쳐 쓰는 지시가 둘입니다 — 하나로 합치세요`);
    else if (x.type === 'title' && !first(x)) { if (bareTitle(same(x, 'title').replace) !== bareTitle(x.replace)) reject(`${x.key}의 제목을 바꾸는 지시가 둘입니다 — 하나만 두세요`); }
    else kept.push(x);
  }
  return { ok: kept, errors };
}

/**
 * 적용 결과를 조 단위로 돌려준다.
 *   [{ jo, joSub, oldTitle, newTitle, isNew, deleted, old: [단위], new: [단위], edits: [...] }]
 *   새 단위 = { key, loc, level, lead, text, status: 'same'|'changed'|'inserted'|'deleted' }
 */
export function applyEdits(st, validEdits) {
  const byJo = new Map();
  for (const e of validEdits) {
    if (e.type === 'name') continue; // 제명은 조문이 아니다 — 개정문·대비표에서 따로 (render.js nameLine·nameRow)
    const k = joKey(e.loc);
    if (!byJo.has(k)) byJo.set(k, []);
    byJo.get(k).push(e);
  }
  const out = [];
  for (let [k, edits] of byJo) {
    const { jo, joSub } = edits[0].loc;
    const newJo = edits.find((e) => e.type === 'insert' && e.level === 'jo');
    if (newJo) {
      // 글 앞머리에 같은 조 번호·제목을 함께 준 경우(“제5조의2(지원 제외) …”) 떼어 낸다 — 머리가 두 번(“제5조의2() 제5조의2(…)”) 나오지 않게.
      // 제목은 따로 준 title을 앞세우고, 없으면 글 앞머리의 제목
      const L = `제${jo}조${joSub ? '의' + joSub : ''}`;
      const hm = String(newJo.text ?? '').trim().match(new RegExp(`^${L}(?:\\s*\\(([^)]*)\\)|(?=\\s))\\s*`));
      const body = hm ? String(newJo.text).trim().slice(hm[0].length) : newJo.text;
      const title = bareTitle(newJo.title) || (hm?.[1] ?? '').trim();
      const art = parseArticle({ jo, joSub, text: `${L}(${title}) ${body}` });
      out.push({ jo, joSub, key: k, isNew: true, oldTitle: null, newTitle: art.title, old: [], new: art.units.map((u) => ({ ...u, status: 'inserted' })), edits });
      continue;
    }
    // 현행 원문에 같은 조 번호가 둘 있으면(「대전광역시 마을공동체미디어 활성화 및 지원조례」 제8조(임기)·제8조(구성), 공포 원문 그대로)
    // 검증(byKey)은 뒤의 조에서 단위를 찾는데 여기서는 앞의 조를 잡아 멈췄다 — 고칠 단위가 든 조를 잡는다(실제 대전 개정 사례 시험, 2026. 12. 16.)
    const same = st.articles.filter((a) => a.jo === jo && (a.joSub || 0) === (joSub || 0));
    const article = same.length > 1 ? same.find((a) => edits.every((e) => { const want = e.key && st.byKey?.get(e.type === 'insert' ? k : e.key); return !want || a.units.includes(want); })) ?? same.find((a) => edits.every((e) => !e.key || e.level === 'jo' || a.units.some((u) => u === st.byKey?.get(e.key)))) ?? same.at(-1) : same[0];
    // 신설할 자리와 고칠 단위가 서로 다른 쪽에 있으면 한 조로 묶을 수 없다 — 멈추지 말고 까닭을 말한다(2026. 12. 23.)
    if (same.length > 1 && edits.some((e) => ['replace', 'rewrite', 'delete'].includes(e.type) && e.level !== 'jo' && !article.units.some((u) => u.key === e.key))) throw new Error(`현행 원문에 제${jo}조${joSub ? '의' + joSub : ''}가 둘 있어 두 조를 한꺼번에 고칠 수 없습니다. 고칠 조를 하나씩 나누어 지시하세요.`);
    // 조 전체를 고쳐 씀 — “제5조를 다음과 같이 한다.” 새 조문을 조·항·호로 다시 나눈다 (조 안의 다른 지시는 이것에 흡수)
    const joRewrite = edits.find((e) => e.type === 'rewrite' && e.level === 'jo');
    const titled = joRewrite && titleOnly(article, joRewrite, edits.find((e) => e.type === 'title'));
    if (titled) edits = [titled];
    else if (joRewrite) {
      const L = `제${jo}조${joSub ? '의' + joSub : ''}`;
      // 같은 조의 제목 바꾸기 지시도 함께 — 전에는 고쳐 쓰기만 남고 제목 지시가 버려져 주요내용(“제목을 … 등으로 변경”)과 개정문·대비표가 어긋남(2026. 12. 15.)
      const titleEdit = edits.find((e) => e.type === 'title');
      // 제목: 따로 준 제목 바꾸기 지시 > 고쳐 쓰기 지시의 title > 새 글 앞머리 “제5조(새 제목) …”의 괄호 제목 > 현행 제목 (전반검토3 Antigravity 12)
      //   전에는 앞머리의 괄호 제목이 버려졌고, title 지시와 rewrite.title이 함께 오면 rewrite.title이 이겼다
      const raw = String(joRewrite.text).trim();
      const hm = raw.match(new RegExp(`^${L}(?:\\s*\\(([^)]*)\\)|(?=\\s))\\s*`));
      const title = bareTitle(titleEdit?.replace || joRewrite.title || hm?.[1] || article.title);
      const body = hm ? raw.slice(hm[0].length) : raw;
      const art = parseArticle({ jo, joSub, text: `${L}(${title}) ${body}` });
      out.push({ jo, joSub, key: k, idx: st.articles.indexOf(article), isRewrite: true, oldTitle: article.title, newTitle: art.title, old: article.units, new: art.units.map((u) => ({ ...u, status: 'changed' })), edits: [joRewrite, ...(titleEdit ? [titleEdit] : [])] });
      continue;
    }
    const joDelete = edits.find((e) => e.type === 'delete' && e.level === 'jo');
    const units = article.units.map((u) => ({ ...u, status: 'same' }));
    const deletedParents = [];
    let newTitle = article.title;
    for (const e of edits) {
      if (e.type === 'title') { newTitle = bareTitle(e.replace); continue; }
      if (e.type === 'insert') {
        // 신설 항·호의 글에 딸린 호·목(줄바꿈·번호)이 있으면 단위로 나눠 넣는다 — 한 줄에 “\n”째 넣지 않게
        const sp = splitUnitText(e.loc, e.level, e.text);
        units.push({ key: e.key, loc: e.loc, level: e.level, lead: leadOf(e.loc, e.level), text: sp.text, status: 'inserted' });
        for (const s of sp.subs) if (!units.some((x) => x.key === s.key)) units.push({ ...s, status: 'inserted' });
        continue;
      }
      const u = units.find((x) => x.key === e.key);
      if (e.type === 'replace') { u.text = replaceIn(u.text, e.find, e.replace ?? ''); if (u.status === 'same') u.status = 'changed'; }
      else if (e.type === 'rewrite') {
        // “제N조제M항을 다음과 같이 한다” — 그 항에 딸린 호·목까지 새 글로 바뀐다(법령 입안 기준).
        // 새 글의 호·목은 같은 번호의 옛 호·목과 짝짓고, 짝이 없는 옛 호·목은 삭제, 새로 생긴 번호는 신설
        const sp = splitUnitText(u.loc, u.level, e.text);
        u.text = sp.text; u.status = 'changed';
        if (u.level === 'hang' || u.level === 'ho') {
          const fresh = new Map(sp.subs.map((s) => [s.key, s]));
          for (const x of units) {
            if (x === u || !isUnder(x.loc, u.loc)) continue;
            const s = fresh.get(x.key);
            if (s) { x.text = s.text; x.lead = s.lead; x.status = 'changed'; fresh.delete(x.key); } else x.status = 'deleted';
          }
          for (const s of fresh.values()) units.push({ ...s, status: 'inserted' });
        }
      }
      else if (e.type === 'delete') { u.status = 'deleted'; deletedParents.push(u.loc); }
    }
    // 삭제한 항·호의 하위 단위도 함께 삭제
    for (const u of units) if (u.status !== 'deleted' && deletedParents.some((p) => p !== u.loc && isUnder(u.loc, p))) u.status = 'deleted';
    units.sort((a, b) => unitOrder(a.loc, b.loc));
    out.push({ jo, joSub, key: k, idx: st.articles.indexOf(article), isNew: false, deleted: !!joDelete, oldTitle: article.title, newTitle, old: article.units, new: units, edits });
  }
  return out.sort((a, b) => unitOrder({ ...a, hang: 0, ho: 0, mok: 0 }, { ...b, hang: 0, ho: 0, mok: 0 }));
}

function isUnder(loc, parent) {
  if (loc.jo !== parent.jo || (loc.joSub || 0) !== (parent.joSub || 0)) return false;
  if (parent.hang && loc.hang !== parent.hang) return false;
  if (parent.ho && (loc.ho !== parent.ho || (loc.hoSub || 0) !== (parent.hoSub || 0))) return false;
  if (parent.mok && loc.mok !== parent.mok) return false;
  return true;
}
export { isUnder };

/** 조 전체를 고쳐 쓴 글이 제목만 다르면 제목 바꾸기 지시로 — 아니면 null (조 전부개정으로 적으면 바뀐 것이 없는 글까지 새로 적게 된다) */
function titleOnly(article, rw, titleEdit) {
  const L = `제${article.jo}조${article.joSub ? '의' + article.joSub : ''}`;
  const raw = String(rw.text).trim();
  const hm = raw.match(new RegExp(`^${L}(?:\\s*\\(([^)]*)\\)|(?=\\s))\\s*`));
  const title = bareTitle(titleEdit?.replace || rw.title || hm?.[1] || article.title);
  if (!title || title === bareTitle(article.title ?? '')) return null;
  const units = parseArticle({ jo: article.jo, joSub: article.joSub, text: `${L}(${title}) ${hm ? raw.slice(hm[0].length) : raw}` }).units;
  const sq = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  if (units.length !== article.units.length || !units.every((u, i) => u.key === article.units[i].key && sq(u.text) === sq(article.units[i].text))) return null;
  return titleEdit ?? { ...rw, type: 'title', text: undefined, title: undefined, replace: title, oldTitle: article.title };
}

/**
 * 고친 뒤 조문을 글로 — 항이 없던 조에 제2항을 새로 두면 본문은 제1항이 된다(“① 본문”).
 *   ①을 붙이지 않으면 다시 읽을 때 ②가 항으로 읽히지 않아 “제6조제2항이 없습니다”라는 틀린 경고가 났다(전반검토3 7번 재현에서 확인, 2026. 12. 15.)
 *   지운 항ㆍ호ㆍ목은 “3. 삭제”로 남긴다 — 빼면 번호가 비어, 이어지는 두 호를 지운 뒤 다시 읽을 때 뒤의 호가 앞 호 글에 붙어 사라졌다
 *   (제3호ㆍ제4호를 지운 뒤 제5호를 고치려 하면 “제5호가 현행 조례에 없습니다”, 2026. 12. 22.)
 */
function articleText(units00, bare1 = false, was = null) {
  // 앞선 지시가 새로 둔 항ㆍ호를 이번에 지웠으면 처음부터 없던 것 — “② 삭제”를 신설하지 않는다. 뒤에 다른 새 번호가 이어지면 번호가 비지 않게 그대로 둔다(2026. 12. 22.)
  const units0 = !was ? units00 : units00.filter((u, i) => u.status !== 'deleted' || was.has(u.key) || units00.slice(i + 1).some((x) => x.level === u.level && x.status !== 'deleted' && (x.level === 'hang' || x.loc.hang === u.loc.hang) && (x.level !== 'mok' || (x.loc.ho === u.loc.ho && (x.loc.hoSub || 0) === (u.loc.hoSub || 0)))));
  const gone = units0.filter((u) => u.status === 'deleted' && u.level !== 'jo');
  const units = units0.filter((u) => !gone.some((g) => g !== u && g.key !== u.key && isUnder(u.loc, g.loc)))
    .map((u) => (gone.includes(u) ? { ...u, text: '삭제', status: 'same' } : u));
  const live = units.filter((u) => u.status !== 'deleted' && !(u.level === 'jo' && !String(u.text ?? '').trim()));
  const hasHang = live.some((u) => u.level === 'hang');
  return live.map((u) => (u.level === 'jo' ? (hasHang && !bare1 && !live.some((x) => x.level === 'hang' && x.loc.hang === 1) ? `① ${u.text}` : u.text) : `${leadOf(u.loc, u.level)} ${u.text}`)).join('\n');
}

/**
 * 이어서 고치기에서 같은 조를 앞선 지시와 이번 지시가 함께 고칠 때 — 차례로 얹어 조 전체 고쳐 쓰기 하나로 (2026. 12. 15. 전반검토3)
 *   전에는 한쪽이 통째로 버려졌다: 제목만 다시 고치면 앞서 넣은 제2항이 사라지고(Codex 1),
 *   조 전체 고쳐 쓰기가 같은 조의 다른 지시를 말없이 삼켰다(페이블 1).
 *   이제는 앞선 지시를 현행에 적용한 조문을 “지금 조문”으로 보고 그 위에 이번 지시를 적용한다.
 *   대상: 두 회차가 같은 조를 고치고, 어느 쪽이든 조 전체 고쳐 쓰기(rewrite)가 있거나 호만 있는 조에 항을 새로 두는 경우.
 *   그 밖(서로 다른 글자 바꾸기 등)은 원래대로 두 지시를 함께 둔다 — 개정문이 짧게 남도록.
 * @param base 앞선 지시(toEdit 꼴), fresh 이번 지시(toEdit 꼴)
 * @returns { base, fresh, composed: [{ key, from: { base: n, fresh: n } }] } — 합친 조의 지시는 빠지고 fresh에 rewrite 하나가 들어간다
 */
 // force: 글자 바꾸기만 겹쳐도 합칠 조(“제4조”) — 앞 지시의 새 글과 현행 글 두 곳을 이번 지시가 함께 고칠 때(amend-cli.js mergeBase)
export function composeArticleEdits(st, base, fresh, { force = new Set() } = {}) {
  const out = { base: [...base], fresh: [...fresh], composed: [] };
  if (!st?.articles?.length || !st?.byKey) return out;
  const keyOf = (e) => { if (!e?.target || isNameTarget(e.target)) return null; const l = parseTarget(e.target); return l?.jo ? joKey(l) : null; };
  const isJoRewrite = (e) => e.type === 'rewrite' && (() => { const l = parseTarget(e.target); return l && levelOf(l) === 'jo'; })();
  const hangIntoHoOnly = (e) => { if (e.type !== 'insert') return false; const l = parseTarget(e.target); return !!l && levelOf(l) === 'hang' && hoOnlyArticle(st, l); };
  // 이번 지시가 처음 현행에는 없고 앞선 지시로 생긴 자리를 가리킴(앞서 넣은 제2항의 글자 바꾸기 등)
  const onNewPlace = (e, b) => {
    const l = parseTarget(e.target);
    if (!l) return false;
    // 앞서 고쳐 쓴 항ㆍ호에 딸린 자리 — 따로 두면 “고쳐 쓰는 지시에 들어 있습니다”로 거부된다
    if (b.some((x) => { const p = x.type === 'rewrite' && parseTarget(x.target); return p && locKey(p) !== locKey(l) && isUnder(l, p); })) return true;
    if (e.type !== 'insert') return !st.byKey.has(locKey(l));
    // 앞서 새로 둔 조ㆍ항에 항ㆍ호를 더함 — 현행에는 그 조ㆍ항이 없어 “제2조의2가 없습니다”로 거부되고 요청이 빠졌다(2026. 12. 22.)
    const lv = levelOf(l);
    if (lv === 'jo') return false;
    const up = lv === 'mok' ? { ...l, mok: 0 } : lv === 'ho' ? { ...l, ho: 0, hoSub: 0 } : { ...l, hang: 0 };
    return !st.byKey.has(locKey(up));
  };
  const keys = new Set(base.map(keyOf).filter(Boolean));
  for (const k of new Set(fresh.map(keyOf).filter((x) => x && keys.has(x)))) {
    const b = out.base.filter((e) => keyOf(e) === k), f = out.fresh.filter((e) => keyOf(e) === k);
    if (!force.has(k) && ![...b, ...f].some((e) => isJoRewrite(e) || hangIntoHoOnly(e)) && !f.some((e) => onNewPlace(e, b))) continue;
    if (f.some((e) => e.type === 'delete' && levelOf(parseTarget(e.target)) === 'jo')) continue; // 이번에 조를 지우면 앞선 지시는 원래대로 빠진다
    if (validateEdits(st, b).errors.length) continue;
    const st1 = structureWith(st, b); // 앞선 지시를 적용한 “지금 조문”
    const v2 = validateEdits(st1, f);
    if (v2.errors.length) continue; // 이번 지시가 지금 조문에 맞지 않으면 원래대로(거부 사유가 그대로 드러난다)
    const a2 = applyEdits(st1, v2.ok).find((x) => x.key === k);
    if (!a2 || a2.deleted) continue;
    const textOf = articleText;
    const orig = st.articles.find((a) => joKey({ jo: a.jo, joSub: a.joSub }) === k);
    const whys = [...new Set([...b, ...f].map((e) => e.why).filter(Boolean))];
    // 처음 현행에 있던 조는 조 전체 고쳐 쓰기, 앞서 새로 둔 조는 다시 신설 지시로
    const one = orig
      ? { type: 'rewrite', target: k, ...(a2.newTitle && a2.newTitle !== orig.title ? { title: a2.newTitle } : {}), text: textOf(a2.new, false, new Set(orig.units.map((u) => u.key))) }
      : { type: 'insert', target: k, ...(a2.newTitle ? { title: a2.newTitle } : {}), text: textOf(a2.new, false, new Set()) };
    // 항이 없던 조에 넣은 ②를 도로 빼면 “①”만 남는다 — 항이 하나뿐이면 번호를 붙이지 않는다
    if (orig && !orig.units.some((u) => u.level === 'hang') && /^①\s/.test(one.text) && !/\n\s*②/.test(one.text)) one.text = one.text.replace(/^①\s+/, '');
    // 도로 물려 현행과 같아졌으면 그 조의 지시는 없던 것으로
    const same = orig && one.type === 'rewrite' && !one.title && one.text === textOf(orig.units);
    if (whys.length) one.why = whys.join(' / ');
    out.base = out.base.filter((e) => keyOf(e) !== k);
    const at = out.fresh.findIndex((e) => keyOf(e) === k);
    out.fresh = out.fresh.filter((e) => keyOf(e) !== k);
    if (!same) out.fresh.splice(Math.max(0, Math.min(at, out.fresh.length)), 0, one);
    out.composed.push({ key: k, from: { base: b.length, fresh: f.length } });
  }
  return out;
}

/** 호(목)를 모두 지웠는데 머리 글에 “다음 각 호(목)”가 남은 곳 → 확인할 글 (2026. 12. 24.) */
export function emptyLists(applied) {
  const out = [];
  const under = (list, u, lv) => (list ?? []).filter((x) => x.level === lv && x.status !== 'deleted' && !x.deleted && (x.loc.hang || 0) === (u.loc.hang || 0) && (lv === 'ho' || ((x.loc.ho || 0) === (u.loc.ho || 0) && (x.loc.hoSub || 0) === (u.loc.hoSub || 0)))).length;
  for (const a of applied ?? []) {
    if (a.deleted || a.isNew) continue;
    for (const u of a.new ?? []) {
      if (!u.loc || u.status === 'deleted') continue;
      const lv = u.level === 'ho' ? 'mok' : ['jo', 'hang'].includes(u.level) ? 'ho' : null;
      if (!lv || !new RegExp(`(?:다음|아래)(?:의)?\\s*각\\s*${lv === 'ho' ? '호' : '목'}`).test(u.text ?? '')) continue;
      if (under(a.old, u, lv) && !under(a.new, u, lv)) out.push(`제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}${u.loc.hang ? `제${u.loc.hang}항` : ''}${lv === 'mok' ? `제${u.loc.ho}호` : ''}의 ${lv === 'ho' ? '호' : '목'}를 모두 지웠는데 “다음 각 ${lv === 'ho' ? '호' : '목'}”라는 말이 남았습니다 — 머리 글도 함께 고칠지 확인하세요`);
    }
  }
  return out;
}

/** 이 항ㆍ호의 글에 같은 번호가 한 번 더 적힌 자리(“피해노인의 지원4. 기관 간 협력”의 두 번째 “4.”) — 없으면 -1 */
export function twinAt(u) {
  if (!u?.text || (u.level !== 'ho' && u.level !== 'hang')) return -1;
  return String(u.text).search(u.level === 'hang' ? new RegExp(CIRCLED[u.loc.hang - 1])
    : new RegExp(`(?<!(?:\\d|(?<!삭)제|[.~∼]|의)\\s*)${u.loc.ho}${u.loc.hoSub ? `의${u.loc.hoSub}` : ''}\\.\\s*(?=[가-힣「“])`));
}

/**
 * 현행 조문에 같은 번호의 항ㆍ호가 두 번 적힌 자리를 고치거나 지우는 지시 → 확인할 글(2026. 12. 28.)
 *   두 번째 것은 앞의 것에 붙은 글로 읽힌다(“4. … 4. …” — 충북 노인학대 조례 제4조제1항). “제4호를 삭제한다”가 말없이 둘 다 지우지 않게 알린다
 */
export function twiceNumbered(st, edits) {
  const out = new Set();
  for (const e of edits ?? []) {
    if (!['replace', 'rewrite', 'delete'].includes(e.type) || !e.loc) continue;
    const key = locKey(e.loc);
    const u = (st.articles ?? []).flatMap((a) => a.units ?? []).find((x) => x.key === key && (x.level === 'ho' || x.level === 'hang'));
    if (!u) continue;
    const at = twinAt(u);
    if (at < 0) continue;
    const second = u.text.slice(at).trim().slice(0, 30), word = u.level === 'hang' ? '항' : '호';
    out.add(`현행 ${key}${iGa(key)} 두 번 적혀 있습니다(두 번째: “${second}”) — ${e.type === 'delete' ? '이대로면 둘 다 삭제됩니다' : e.type === 'rewrite' ? '이대로면 둘 다 새 글로 바뀝니다' : '개정문만으로는 어느 것을 고치는지 가릴 수 없습니다'}. 이 ${word}${iGa(word)} 든 ${word === '호' && u.loc.hang ? '항' : '조'} 전체를 다시 쓰면서 번호를 바로잡으세요`);
  }
  return [...out];
}

/**
 * 앞선 지시를 적용한 구조 — 이어서 고치기에서 AI가 보고 검증받는 “지금 조문”(전반검토3)
 *   전에는 처음 현행으로 검증해, 앞서 제2항을 넣은 조에 제3항을 더하면 “차례가 아님”으로 거부됐다.
 *   여기서 나온 이번 지시는 mergeBase → composeArticleEdits가 앞선 지시 위에 얹어 현행 기준 지시로 바꾼다.
 */
export function structureWith(st, edits) {
  if (!edits?.length || !st?.articles?.length) return st;
  const v = validateEdits(st, edits);
  if (!v.ok.length) return st;
  const changed = new Map(applyEdits(st, v.ok).map((a) => [a.key, a]));
  const textOf = articleText;
  const articles = [];
  const seen = new Set();
  for (const a of st.articles) {
    const k = joKey({ jo: a.jo, joSub: a.joSub });
    seen.add(k);
    const c = articleAt(st, a) === a ? changed.get(k) : null; // 같은 번호의 삭제 흔적은 그대로 둔다
    if (!c) { articles.push(a); continue; }
    // 원문이 ① 없이 본문 다음 ②로 이어지는 조는 그 꼴 그대로 — 제1항으로 바꿔 읽지 않는다
    const bare1 = !!String(a.units[0]?.text ?? '').trim() && a.units.some((u) => u.level === 'hang') && !a.units.some((u) => u.level === 'hang' && u.loc.hang === 1);
    const L = `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}`;
    articles.push({ ...parseArticle({ jo: a.jo, joSub: a.joSub, text: c.deleted ? `${L} 삭제` : `${L}(${c.newTitle ?? ''}) ${textOf(c.new, bare1)}` }), label: a.label });
  }
  // 앞서 새로 둔 조(제4조의2 등)도 넣는다
  for (const [k, c] of changed) {
    if (seen.has(k) || !c.isNew) continue;
    const L = `제${c.jo}조${c.joSub ? `의${c.joSub}` : ''}`;
    articles.push({ ...parseArticle({ jo: c.jo, joSub: c.joSub, text: `${L}(${c.newTitle ?? ''}) ${textOf(c.new)}` }), label: L });
  }
  articles.sort((x, y) => x.jo - y.jo || (x.joSub || 0) - (y.joSub || 0));
  const units = articles.flatMap((a) => a.units);
  return { ...st, articles, units, byKey: new Map(units.map((u) => [u.key, u])) };
}
