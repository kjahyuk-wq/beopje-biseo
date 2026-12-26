/**
 * 자치법규 조문에서 특정 법령을 인용한 곳을 찾는다.
 *
 *   「공연법」 제2조제4호에 따른           → 제2조제4호
 *   「공연법」(이하 “법”이라 한다) … 법 제10조  → 약칭 '법'도 추적
 *   「공연법」 제2조 및 같은 법 시행령 제2조   → 법 제2조 + 시행령 인용
 *   제10조부터 제12조까지                  → 제10·11·12조
 *   「○○ 규정」 별표 9 제8호               → 별표 인용
 *   「공연법」에 따른 적용 대상              → 위치 없는 법 전체 인용
 */
import { compact, mokNum, escRe as esc } from '../bill/text.js';

const MOKC = '[가나다라마바사아자차카타파하]';
// “제10조의 2에 따라”처럼 가지번호를 띄어 쓴 것도 읽는다 — 제10조로 읽어 ‘삭제된 조문’이라 했다(전통시장법 제10조의2 등 전국 27건, 2026. 12. 24.). “제10조의 2배”, “제3조의 4호”는 아니다
const SPACED_SUB = '(?:\\s+(?=\\d+(?!\\d|\\s*(?:분의|배|개|명|인|회|년|월|일|퍼센트|프로|%|할|종|가지|건|곳|차|호|항|만|천|백|[.,ㆍ·~]\\s*\\d|\\.))))?';
// 호 번호 — 가지번호는 조처럼 띄어 쓴 것도(“제19호의 9”를 제19호로 읽어 있다고 하던 것, 2026. 12. 25.)
const HO = `\\s*제(\\d+)호(?:의${SPACED_SUB}(\\d+))?`;
const LOC = new RegExp(`^제\\s?(\\d+)조(?:의${SPACED_SUB}(\\d+))?(?:\\s*제(\\d+)항)?(?:${HO})?(?:\\s*(${MOKC})목)?`);
const REL_HANG = new RegExp(`^제(\\d+)항(?:${HO})?(?:\\s*(${MOKC})목)?`);
const REL_HO = new RegExp(`^${HO}(?:\\s*(${MOKC})목)?`);
const REL_MOK = new RegExp(`^(${MOKC})목`);
const SAME_JO = new RegExp(`^같은\\s*조\\s*제(\\d+)항(?:${HO})?(?:\\s*(${MOKC})목)?`);
// “같은 조 제1호”, “같은 항 제9호” — 없는 호여도 말없이 넘기던 것(2026. 12. 25.)
const SAME_UP = new RegExp(`^같은\\s*(조|항)\\s*(?=제\\d+호)${HO}(?:\\s*(${MOKC})목)?`);
const ANNEX = /^별표\s*(\d+)(?:의(\d+))?/;
const BOUND = new RegExp(`(?:다\\.|[①-⑳㉑-㉟㊱-㊿]|(?<![\\d제])\\d+\\.\\s|${MOKC}\\.\\s)`, 'g');

// 가운뎃점 자리에 다른 글자를 쓴 이름 — 「초･중등교육법」(반각), 「…관리．지원에 관한 법률」, 한글 특수문자(U+F09E·U+F0A0). 있는 법을 없다고 하던 것(전국 약 60건, 2026. 12. 24.)
export const evenDots = (s) => String(s).replace(/&#8231;/g, 'ㆍ').replace(/(?<=[가-힣\d]\s?)[\uFF65\u30FB\u22C5\u2E31\u2024\uFF0E\u0387\uF09E\uF0A0](?=\s?[가-힣\d])/g, 'ㆍ');
const norm = (s) => compact(evenDots(s)).replace(/[「」]/g, '');
/**
 * 반각 낫표(｢주택법｣)·모서리 기호(⌜…⌟)로 적은 인용, 겹낫표(『재난 및 안전관리 기본법』)로 적은 법령·자치법규 이름을 보통 낫표로 읽는다.
 * 그대로 두면 그 인용이 통째로 빠지고, “(이하 “법”이라 한다)”로 정한 약칭까지 모두 놓친다(충청북도 주거 기본 조례 — 인용 0곳으로 읽던 것).
 * 겹낫표는 강조(『정부보증』)로도 써서 법령·자치법규 이름으로 끝날 때만. 글자 수가 같아 자리는 그대로다
 */
// 낫표가 가운뎃점으로 깨져 온 이름(“·도시개발법·(이하 “법”이라 한다)” — 안산ㆍ서산ㆍ계룡, 2026. 12. 24.)도 낫표로 읽는다. 앞이 비고 뒤에 약칭 괄호나 조 번호가 올 때만
const DOT_QUOTE = /(?<=^|[\s,])[·ㆍ]([가-힣][가-힣ㆍ·\s]{1,60}?(?:법|법률|시행령|시행규칙))[·ㆍ](?=\s*(?:\(이하|제\s*\d+\s*조))/g;
export const plainQuotes = (t) => String(t ?? '').replace(DOT_QUOTE, '「$1」').replace(/[｢⌜]/g, '「').replace(/[｣⌟]/g, '」')
  .replace(/『([^「」『』]{2,100}(?:법|법률|령|규칙|규정|조례))』/g, '「$1」');
/** 자치법규 조문의 낫표를 plainQuotes로 — 바꿀 것이 없으면 받은 그대로 */
export const withPlainQuotes = (ord) => (ord.articles?.some((a) => /[｢｣⌜⌟『]/.test(a.text ?? '') || String(a.text ?? '').search(DOT_QUOTE) >= 0) ? { ...ord, articles: ord.articles.map((a) => ({ ...a, text: plainQuotes(a.text) })) } : ord);
const toLoc = (m) => ({ doc: null, jo: +m[1], joSub: +(m[2] || 0), hang: +(m[3] || 0), ho: +(m[4] || 0), hoSub: +(m[5] || 0), mok: m[6] ? mokNum(m[6]) : 0 });
const noAlt = ({ alt, ...l }) => l; // 같은 조·항을 이어 읽을 때 앞 위치의 다른 읽기는 물려받지 않는다
export const locLabel =(l) => l.annex ?? `${l.jo}-${l.joSub}-${l.hang}-${l.ho}-${l.hoSub}-${l.mok}`;

/** 인용 뒤에 이어지는 위치 목록을 읽는다. "제2조제1항, 제3조 및 같은 조 제2항" */
export function readLocs(s, { markRange = false, cuts = null, base = 0 } = {}) {
  const locs = [];
  let rest = s.replace(/^\s*\((?:[^()]|\([^()]*\))*\)\s*/, ''); // (이하 “법”이라 한다) 같은 괄호 건너뛰기
  let prev = null, rangeFrom = null;
  for (;;) {
    rest = rest.replace(/^\s+/, '');
    let m, loc = null;
    if ((m = rest.match(ANNEX))) loc = { doc: null, annex: `별표 ${m[1]}${m[2] ? '의' + m[2] : ''}` };
    else if ((m = rest.match(LOC))) {
      loc = toLoc(m);
      // “제2조의4호”(가지조 뒤에 바로 “호”)는 “제2조제4호”를 잘못 적은 것 — 호로 읽고 표기 오류로 남긴다 (“제2조의4호의2”도)
      const ho = !m[3] && !m[4] && m[2] ? rest.slice(m[0].length).match(/^호(?:의(\d+))?(?=$|[^가-힣]|(?:에|의|을|를|은|는|과|와|및|로|으로|이|가|부터|까지|에서|이나|나)(?![가-힣]))/) : null;
      if (ho) {
        loc = { ...loc, joSub: 0, ho: +m[2], hoSub: +(ho[1] || 0), typo: { from: m[0] + ho[0], to: `제${m[1]}조제${m[2]}호${ho[1] ? '의' + ho[1] : ''}` } };
        m = [m[0] + ho[0]];
      }
      // “제53조의1항”(가지조 뒤에 바로 “항”)은 “제53조제1항”을 잘못 적은 것 — 항으로 읽고 표기 오류로 남긴다(2026. 12. 22.)
      const hang = !ho && !m[3] && !m[4] && m[2] ? rest.slice(m[0].length).match(/^항(?:\s*제(\d+)호(?:의(\d+))?)?(?=$|[^가-힣]|(?:에|의|을|를|은|는|과|와|및|또는|부터|까지|에서|이나|나)(?![가-힣]))/) : null;
      if (hang) {
        loc = { ...loc, joSub: 0, hang: +m[2], ho: +(hang[1] || 0), hoSub: +(hang[2] || 0), typo: { from: `${m[0]}항`, to: `제${m[1]}조제${m[2]}항` } };
        m = [m[0] + hang[0]];
      }
      // 끝 숫자에 다음 호 머리가 붙었으면(“제43조의2”+“3.”) 뗀 읽기도 함께 둔다 — 현행에 있는 쪽으로 맞댄다
      const endAt = base + (s.length - rest.length) + m[0].length;
      for (const [at, len] of cuts ?? []) {
        if (at + len !== endAt) continue;
        const alt = m[0].slice(0, -len).match(LOC);
        if (alt && alt[0].length === m[0].length - len) loc.alt = toLoc(alt);
      }
    }
    else if (prev?.jo && (m = rest.match(SAME_JO))) loc = { ...noAlt(prev),hang: +m[1], ho: +(m[2] || 0), hoSub: +(m[3] || 0), mok: m[4] ? mokNum(m[4]) : 0 };
    else if (prev?.jo && (m = rest.match(SAME_UP))) loc = { ...noAlt(prev), ...(m[1] === '조' ? { hang: 0 } : {}), ho: +m[2], hoSub: +(m[3] || 0), mok: m[4] ? mokNum(m[4]) : 0 };
    else if (prev?.ho && prev.mok && (m = rest.match(REL_MOK))) loc = { ...noAlt(prev), mok: mokNum(m[1]) }; // “가목 및 라목”
    else if (prev?.jo && (m = rest.match(REL_HANG))) loc = { ...noAlt(prev),hang: +m[1], ho: +(m[2] || 0), hoSub: +(m[3] || 0), mok: m[4] ? mokNum(m[4]) : 0 };
    // 항이 없는 조의 호도 이어서 읽는다: “제2조제1호 및 제3호”
    else if ((prev?.hang || prev?.ho) && (m = rest.match(REL_HO))) loc = { ...noAlt(prev),ho: +m[1], hoSub: +(m[2] || 0), mok: m[3] ? mokNum(m[3]) : 0 };
    if (!loc) break;
    // 범위 “A부터 B까지”의 사이를 채운다 — 조·항·호 어느 단계든 같은 상위 안에서 (가지번호는 알 수 없어 본번호만)
    if (rangeFrom && !loc.annex && rangeFrom.mok && loc.mok) {
      if (['jo', 'joSub', 'hang', 'ho', 'hoSub'].every((k) => rangeFrom[k] === loc[k])) for (let n = rangeFrom.mok + 1; n < loc.mok; n++) locs.push({ ...noAlt(loc), mok: n, ...(markRange ? { inRange: true } : {}) });
    } else if (rangeFrom && !loc.annex) {
      const lv = loc.ho ? 'ho' : loc.hang ? 'hang' : 'jo';
      const sameParent = lv === 'jo' ? !rangeFrom.hang && !rangeFrom.ho
        : lv === 'hang' ? rangeFrom.jo === loc.jo && !rangeFrom.ho
          : rangeFrom.jo === loc.jo && rangeFrom.hang === loc.hang && rangeFrom.ho;
      if (sameParent && rangeFrom[lv] < loc[lv] && loc[lv] - rangeFrom[lv] <= 50) {
        for (let n = rangeFrom[lv] + 1; n < loc[lv]; n++) locs.push({ ...noAlt(loc),[lv]: n, ...(lv === 'jo' ? { joSub: 0 } : lv === 'ho' ? { hoSub: 0 } : {}), ...(markRange ? { inRange: true } : {}) });
      }
    }
    locs.push(loc);
    prev = loc;
    rest = rest.slice(m[0].length);
    const r = rest.match(/^\s*부터\s*|^\s*내지\s*(?=제\s?\d)/); // “제22조 내지 제23조”
    if (r) { rangeFrom = loc; rest = rest.slice(r[0].length); continue; }
    rangeFrom = null;
    rest = rest.replace(/^\s*까지/, ''); // “제10조부터 제12조까지 및 제15조” — 범위 끝 뒤에도 이어진다
    // “제78조의3제1항 각 호 외의 부분 단서 및 제3항”, “제22조제4항 본문 및 제22조의2” — 부분을 적은 말 뒤로도 이어진다(2026. 12. 25.)
    const c = rest.match(/^(?:\s*각\s*[호목](?:\s*외의\s*부분)?)?(?:\s*(?:의\s*)?(?:본문|단서|전단|후단))?\s*(?:,|ㆍ|·|및|또는|와|과)\s*/);
    if (c && /^\s*(?:제\s?\d|같은\s*[조항]|별표|[가나다라마바사아자차카타파하]목)/.test(rest.slice(c[0].length))) { rest = rest.slice(c[0].length); continue; }
    break;
  }
  return locs;
}

/** start~end를 품은 문장 (항·호·목 머리 또는 '다.' 사이) */
// 한 조에 인용이 아주 많으면 인용마다 조 전체를 다시 훑어 몇십 초씩 멈춘다 — 문장 경계는 글마다 한 번만 찾고, 같은 문장은 한 번만 다듬는다(마지막 글 하나만 기억)
let boundsOf = { text: null, cuts: null, list: [], out: new Map() };
function sentenceBounds(text, cuts) {
  if (boundsOf.text === text && boundsOf.cuts === cuts) return boundsOf;
  const keys = [...(cuts?.keys() ?? [])], list = [];
  for (const m of text.matchAll(BOUND)) {
    // “제43조의23. ”의 “23. ”은 호 머리가 아니다 — 붙어 온 호 머리는 아래에서 “3. ” 자리로
    if (keys.some((c) => c > m.index && c < m.index + m[0].length)) continue;
    list.push({ index: m.index, at: m.index + (m[0] === '다.' ? 2 : 0) });
  }
  boundsOf = { text, cuts, keys, list, out: new Map() };
  return boundsOf;
}
export function sentenceAround(text, start, end, cuts = null) {
  const { keys, list, out } = sentenceBounds(text, cuts);
  let a = 0, b = text.length;
  // start 뒤의 첫 경계를 반으로 갈라 찾는다(경계는 자리 차례)
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid].at <= start) lo = mid + 1; else hi = mid; }
  if (lo) a = list[lo - 1].at;
  for (let k = lo; k < list.length; k++) if (list[k].index >= end) { b = list[k].at; break; }
  // 붙어 온 호 머리(“…제43조의2|3. 「…”)도 문장 경계
  for (const at of keys) {
    if (at <= start && at > a) a = at;
    else if (at >= end && at < b) b = at;
  }
  const k = `${a}:${b}`;
  if (!out.has(k)) out.set(k, text.slice(a, b).replace(/\s+/g, ' ').trim());
  return out.get(k);
}

/** 조례 전체에서 약칭 정의를 모은다: 「공연법」(이하 “법”이라 한다) */
// 약칭 자리: “법”, 낫표를 넣어 정한 “「지방연구지도직규정」”도 같은 약칭
// 끝말 오기 “(이하 ‘특별법’이하 한다.)”(주민자치회 표준 조례 여러 곳)도 약칭 정의로 읽는다
// 따옴표가 뒤집히거나(”법“) 다른 글자(″법″)여도 약칭이다 — 대전 빈집 정비 조례 등 7개 자치법규에서 약칭 인용 100곳을 통째로 놓쳤다(2026. 12. 25.)
const ALIAS_DEF = '\\(이하\\s*["“”\'‘’″]\\s*(「)?([^"“”\'‘’″「」]{1,12}?)」?\\s*["“”\'‘’″]\\s*(?:이)?[라하]고?\\s*한다\\.?\\s*\\)';
// 낫표 안에 약칭 괄호까지 넣은 것: 「기후위기 … 기본법(이하 “법”이라 한다)」 — 이름은 괄호 앞까지
const INNER_ALIAS = new RegExp(`^(.+?)\\s*${ALIAS_DEF}\\s*$`);
// 이름 가운데에 약칭 괄호가 든 것: 「오산시 종합사회복지관(이하 “사회복지관”이라 한다) 설치 및 운영에 관한 조례」 — 괄호를 뺀 것이 이름
const MID_ALIAS = new RegExp(`\\s*${ALIAS_DEF}(\\s*)(?=[가-힣])`, 'g');
const dropMid = (s) => s.replace(MID_ALIAS, '$3');
// 낫표 안 “같은 법”: 「같은법 시행령」, 옛 표기 「동법 시행령」「동법시행규칙」
const SAME_IN = /^\s*(?:같은|동)\s*법률?\s*(시행령|시행규칙)?\s*$/;
// 약칭 정의 바로 앞의 위치 꼬리 — 조·항·호·목 번호와 “및·ㆍ·,”만 (24차 C1)
// “「지방계약법」 제32조제1항 및 같은 법 시행령(이하 “영”이라 한다)”에서 “및 같은 법 시행령”까지 꼬리로 삼켜
// 약칭 “영”을 법률로 묶고, 시행령 조문을 법률에서 찾던 것
const LOC_TAIL = '(?:제\\s*\\d+\\s*조[\\d조항호목의제및ㆍ·,\\s]{0,30}?)?';
// 머리(이름 자리, 묶음 하나) + 위치 꼬리 + 약칭 정의 — 묶음은 [1] 이름, [2] 낫표 약칭 표시, [3] 약칭
const defAt = (head) => new RegExp(`${head}\\s*${LOC_TAIL}${ALIAS_DEF}`, 'g');
// 혼자서는 법 이름이 못 되는 끝 낱말 — “재난 및 안전관리 [기본법]”, “국민기초생활 [보장법]”
const LAW_TAIL = /^(?:(?:기본|관리|보호|보장|지원|진흥|특별|특례|특별조치|촉진|육성|증진|보전|정비|복지|안전|안전관리|처벌|예방|공무원|활성화|개선|조성|구제|방지|규제|개발|이용|운영|설치|절차|보상|노인)?법|(?:특별|특례)?법률)$/;
// 법 이름이 여기서 시작하지 않았다는 표시 — 앞 문장의 조사ㆍ어미로 끝난 낱말
const NOT_IN_NAME = /(?:은|는|이|에서|에게|따라|따른|의한|의하여|의거|위하여|하고|하며|하여|하는|있는|정한|규정한|경우|또는|중)$|(?<!국|평|허|원|인|점|상|문|농|물|작)가$|^(?:조례|규칙|규정에|다음|각|이|그)$/;
const HEAD_OF = { 안전관리기본법: ['재난 및'], 물품관리법: ['공유재산 및'], 주거환경정비법: ['도시 및'], 운수사업법: ['여객자동차', '화물자동차'] };
/** 여는 낫표가 빠진 이름에서 앞 문장을 떼어 낸다: “구청장은 공공디자인의 진흥에 관한 법률” → “공공디자인의 진흥에 관한 법률”(2026. 12. 23.) */
const LEAD = /(?<!하|되|있|없|먹|받|르|주|오|보|쓰)는$|(?<!작|많|같|밖|높|낮|깊|젊)은$/; // 문장의 주어만 — “당사자로 하는”, “작은 도서관”은 이름 속 말이다
function dropLead(name) {
  const words = name.trim().split(/\s+/);
  return words.slice(words.slice(0, -1).findLastIndex((w) => LEAD.test(w)) + 1).join(' ');
}
/** 낫표 없이 적은 법 이름을 띄어 쓴 앞 낱말까지 모은다: “이 조례는 재난 및 안전관리 | 기본법” → “재난 및 안전관리 기본법” */
function bareLawName(before, tail) {
  // 앞말을 붙여 쓴 것 — “공급하기 위하여지방공기업법”, “법ㆍ영ㆍ건축법시행규칙”(2026. 12. 24.)
  tail = tail.replace(/^(?:(?:법|영|령|규칙|조례)ㆍ)+(?=[가-힣]{2,})/, '').replace(/^(?:위하여|의하여|대하여|관하여)(?=[가-힣ㆍ]{2,}법)/, '');
  const word = tail.replace(/\s*시행(?:령|규칙)$/, '');
  // 뒤를 붙여 쓴 이름(“재난 및 안전관리기본법”)의 앞말
  const head = HEAD_OF[word]?.find((h) => new RegExp(`(?<![가-힣ㆍ])${h.replace(/ /g, '\\s*')}\\s*$`).test(before));
  if (head) return `${head} ${tail}`;
  if (!LAW_TAIL.test(word)) return /법$/.test(word) || /관한(?:특별|특례)?법률$/.test(word) ? tail : null;
  // “제3조제1호나목 및 재난 및 안전관리 기본법”의 “호나목”은 앞 인용의 번호다(2026. 12. 22.)
  const words = before.split(/[^가-힣ㆍ\s]/).at(-1).trim().replace(/^(?:조|항|호|[가-하]목)(?:[가-하]목)?(?:에|의|와|과)?(?=\s)/, '').trim().split(/\s+/).filter(Boolean);
  const got = [];
  for (let next = word; words.length; next = got[0]) {
    const w = words.at(-1);
    if (/(?:을|를)$/.test(w) ? !/^위한/.test(next) : NOT_IN_NAME.test(w) && w !== '어린이') break;
    if (/(?:법|법률|시행령|시행규칙|조례)$/.test(w)) break; // “지방자치법 및 …”
    // “목포시 소속공무원과 재난 및 안전관리 기본법” — “…에 관한 법률”이 아니면 이름 속에 “…과”가 없다
    if (/[가-힣]{2}(?:과|와)$/.test(w) && !/법률$/.test(word)) break;
    got.unshift(words.pop());
  }
  while (/^(?:및|와|과|등)$/.test(got[0] ?? '')) got.shift();
  // 앞말이 없으면 이름을 알 수 없다 — “기본법”이라는 법은 없으니 찾지 않는다
  return got.length ? `${got.join(' ')} ${tail}` : null;
}
/**
 * 낫표 없이 적은 법 이름의 앞 글 — 이름이 어디서 시작하는지 글만으로는 모를 때, 검진이 현행ㆍ지난 법령과 맞대어 고르게 남겨 둔다(2026. 12. 24.)
 *   “이 조례는 공무원직장협의회의설립·운영에관한법률” — 짐작한 이름은 “운영에관한법률”이지만 앞 글에 온전한 이름이 있다
 */
const rawName = (before, tail) => ((before + tail).match(/(?:[가-힣ㆍ·‧∙•\s]|(?<=[가-힣\d])[.,](?=[가-힣\d])|\d(?=[ㆍ·.]?\d*[가-힣ㆍ·.]))+$/)?.[0] ?? tail).replace(/(?<=[가-힣])\.(?=[가-힣])/g, 'ㆍ').replace(/\s+/g, ' ').trim().replace(/\s*시행(?:령|규칙)$/, '');
/** rawName에서 이름이 될 수 있는 꼴 — 낱말마다 거기서 시작한 이름을 긴 것부터. “기본법”처럼 혼자서는 이름이 못 되는 것은 뺀다 */
export function bareNameCandidates(raw) {
  const words = String(raw ?? '').split(' ').filter(Boolean);
  return words.map((_, i) => words.slice(i).join(' ')).filter((n) => !/^(?:및|와|과|등에?)(?:\s|$)/.test(n) && norm(n).length >= 3 && !LAW_TAIL.test(norm(n)) && !/^관한/.test(n));
}
/**
 * 조례 전체의 약칭 정의 — Map(약칭 → 처음 정한 법령명), .defs(약칭 → 정한 자리 순 목록), .at(약칭, 조 순번, 위치)
 * 같은 약칭을 두 번 정했으면(“영”을 두 시행령에) 쓰인 자리 바로 앞의 정의를 따른다
 */
function collectAliases(articles, ownName = '') {
  const aliases = new Map(); // 약칭 → 정규화된 법령명 (처음 정의)
  aliases.quoted = new Set(); // 낫표를 넣어 정한 약칭 (“「특별법」”이라 한다)
  aliases.raws = new Map(); // 낫표 없이 적어 짐작한 이름(본법) → 앞 글까지 든 원문(rawName)
  const defs = [];
  articles.forEach((a, ai) => {
    const t = a.text ?? '';
    // 이 조의 낫표 법령 자리 — “같은 법 시행령(이하 …)”이 가리킬 직전 법령
    const quoted = [...t.matchAll(/「([^「」]{2,100})」/g)].filter((m) => !SAME_IN.test(m[1]))
      .map((m) => ({ at: m.index, name: norm(evenDots(m[1]).replace(INNER_ALIAS, '$1')).replace(/시행(령|규칙)$/, '') }));
    // 낫표 없이 적은 법률도 — “건축법(이하 “법”이라 한다) 제5조와 같은 법 시행령(이하 “영”이라 한다)”(2026. 12. 22.)
    const spans = [...t.matchAll(/「[^「」]*」/g)].map((m) => [m.index, m.index + m[0].length]);
    const inQuote = (at) => spans.some(([x, y]) => at > x && at < y);
    for (const m of t.matchAll(/(?<![가-힣ㆍ「])(?<!(?:같은|이|본|위|그|당해|해당)\s+)(?!(?:같은|및?동|이|본|위|그|당해|해당)\s*법)([가-힣ㆍ]+법|[가-힣ㆍ]*법률)(?=\s*(?:제\s*\d+\s*조|\(이하))/g)) {
      if (inQuote(m.index)) continue;
      const name = bareLawName(t.slice(Math.max(0, m.index - 90), m.index), m[1]);
      quoted.push({ at: m.index, name: name ? norm(name) : undefined });
      if (name && !aliases.raws.has(norm(name))) aliases.raws.set(norm(name), rawName(t.slice(Math.max(0, m.index - 90), m.index), m[1]));
    }
    // 여는 낫표가 빠진 것 — “도시재생 활성화 및 지원에 관한 특별법」(이하 “법”이라 한다)”
    const noOpen = '(?:^|[.)①-⑳]|(?:은|는|이|가|라)\\s)\\s*([가-힣ㆍ\\s]{4,60}?법(?:률)?)」';
    const opened = (m) => { const at = t.indexOf('」', m.index); return spans.some(([, y]) => y === at + 1); };
    for (const m of t.matchAll(new RegExp(noOpen, 'g'))) if (!opened(m)) quoted.push({ at: m.index + 1, name: norm(dropLead(m[1])) });
    quoted.sort((x, y) => x.at - y.at);
    const prevAt = (at) => quoted.filter((q) => q.at < at).at(-1)?.name;
    // 약칭 “법”을 시행령 바로 뒤에서 정했어도(“「…기본법」 제16조 및 같은 법 시행령 제21조(이하 “법”이라 한다)”) 앞에 그 법률을 적었으면 법률이다(2026. 12. 22.)
    const lawOf = (m, target) => {
      const base = target.replace(/시행(?:령|규칙)$/, '');
      return m[3].trim() === '법' && base !== target && STATUTE.test(base) && norm(t.slice(0, m.index)).includes(base) ? base : target;
    };
    const push = (m, target) => target && defs.push({ ai, at: m.index, alias: m[3].trim(), target: lawOf(m, target), quoted: !!m[2] });
    const keepRaw = (name, at, tail) => aliases.raws.set(norm(name).replace(/시행(?:령|규칙)$/, ''), rawName(t.slice(Math.max(0, at - 90), at), tail));
    for (const m of t.matchAll(defAt(noOpen))) if (!opened(m)) { push(m, norm(dropLead(m[1]))); keepRaw(dropLead(m[1]), m.index, m[0].match(/^[^」]*/)[0]); }
    for (const m of t.matchAll(defAt('「([^」]{2,80})」'))) {
      const same = m[1].match(SAME_IN); // 「같은법 시행령」(이하 “영”이라 한다) — 직전 법령의 시행령
      push(m, same ? (prevAt(m.index) ? prevAt(m.index) + (same[1] ?? '') : null) : norm(dropMid(m[1])));
    }
    // 낫표 밖에 꼬리를 붙인 것: 「공유재산 및 물품 관리법」 시행령(이하 “영”이라 한다)
    for (const m of t.matchAll(new RegExp(`「([^」]{2,80})」\\s*(시행령|시행규칙)\\s*${LOC_TAIL}${ALIAS_DEF}`, 'g'))) {
      defs.push({ ai, at: m.index, alias: m[4].trim(), target: norm(m[1]).replace(/시행(령|규칙)$/, '') + m[2], quoted: !!m[3] });
    }
    // 낫표 없이 “같은 법 시행령(이하 “영”이라 한다)”·“동법 시행규칙(이하 …)”
    for (const m of t.matchAll(defAt('(?:같은|(?<![가-힣]|[가-힣]및)동|(?<![가-힣])및동)\\s*법률?\\s*(시행령|시행규칙)'))) {
      // 바로 앞에 인용한 것이 약칭 “법 제28조제5항과 같은 법 시행령(이하 “영”)”이면 그 약칭의 시행령(아래에서 푼다)
      const lastQ = quoted.filter((q) => q.at < m.index).at(-1), byAlias = [...t.slice(0, m.index).matchAll(/(?<![가-힣」])(?<!(?:같은|동|이|본|위|그|당해|해당)\s*)법\s*제\s*\d+\s*조/g)].at(-1);
      push(m, byAlias && byAlias.index > (lastQ?.at ?? -1) ? '법' + m[1] : lastQ?.name ? lastQ.name + m[1] : null);
    }
    // 낫표 없이 적은 법령 이름: “지방재정법 시행령(이하 “영”이라 한다)” — 낫표 안(「…기본법(이하 “법”…)」)은 아래 INNER가 본다
    for (const m of t.matchAll(defAt('(?<![가-힣ㆍ「])(?!(?:같은|및?동|이|본|위|그|당해|해당)\\s*법)(?:(?:법|영|령|규칙|조례)ㆍ)*([가-힣ㆍ]{0,40}(?:법|법률)(?:\\s*시행(?:령|규칙))?)'))) {
      // “같은 [법 시행령](이하 “영”)”은 바로 위에서 직전 법령의 시행령으로 읽었다 — 약칭 “법”의 시행령이 아니다(2026. 12. 24.)
      if (inQuote(m.index) || /^법(?:\s*시행|$)/.test(m[1]) && /(?:같은|이|본|위|그|당해|해당|(?<![가-힣])동)\s*$/.test(t.slice(Math.max(0, m.index - 10), m.index))) continue;
      // “법 시행령(이하 “영”이라 한다)” — 앞에서 정한 약칭 “법”의 시행령(아래에서 푼다)
      if (/^법\s*시행/.test(m[1]) && /\(이하\s*["“'‘]\s*법\s*["”'’]/.test(articles.slice(0, ai).map((x) => x.text ?? '').join(' ') + t.slice(0, m.index))) { push(m, norm(m[1])); continue; }
      const name = bareLawName(t.slice(Math.max(0, m.index - 90), m.index), m[1]);
      if (name) { push(m, norm(name)); keepRaw(name, m.index, m[1]); }
    }
    // 닫는 낫표가 빠진 채 약칭을 정한 것: “「폐기물관리법(이하 “법”이라 한다) 제2조” — 이름은 낫표부터 괄호 앞까지(2026. 12. 24.)
    for (const m of t.matchAll(defAt('「([^「」()]{2,80}?(?:법|법률|시행령|시행규칙|조례))'))) {
      if (inQuote(m.index + 1)) continue;
      const both = m[1].match(/^(.+?(?:법|법률))\s*(?:및|와|과|,|ㆍ)\s*(?:같은|동)\s*법\s*(시행령|시행규칙)$/); // “「주택법 및 같은 법 시행령(이하 “영”이라 한다)”
      push(m, both ? norm(both[1]) + both[2] : norm(m[1]));
    }
    // 낫표 안에 약칭 괄호까지 넣은 것: 「…기본법(이하 “법”이라 한다)」
    for (const m of t.matchAll(/「([^「」]{2,100})」/g)) {
      const inner = m[1].match(INNER_ALIAS);
      if (inner) defs.push({ ai, at: m.index, alias: inner[3].trim(), target: norm(dropMid(inner[1])), quoted: false });
    }
  });
  // 약칭을 정하지 않고 “조례 제9조”라고만 쓴 시행규칙 — 제명의 “○○ 조례”를 낫표로 적어 두었으면 그 조례다(2026. 12. 22.)
  const parent = String(ownName ?? '').match(/^(.*조례)\s*시행규칙$/)?.[1];
  if (parent && !defs.some((d) => d.alias === '조례')) {
    for (const [ai, a] of articles.entries()) {
      const m = [...(a.text ?? '').matchAll(/「([^「」]{2,100})」/g)].find((x) => norm(x[1]) === norm(parent));
      if (m) { defs.push({ ai, at: m.index, alias: '조례', target: norm(m[1]), quoted: false }); break; }
    }
  }
  defs.sort((x, y) => x.ai - y.ai || x.at - y.at);
  // 앞에서 정한 약칭에 꼬리를 붙여 다시 정한 것 — “「법 시행령」(이하 “영”이라 한다)”의 “법”을 그 법률로 푼다(2026. 12. 22.)
  const known = new Map();
  for (const d of defs) {
    const base = d.target.replace(/시행(?:령|규칙)$/, '');
    if (base !== d.target && STATUTE.test(known.get(base) ?? '')) d.target = known.get(base) + d.target.slice(base.length);
    known.set(d.alias, d.target);
  }
  // “법 시행령”으로 남은 것 — 약칭 “법”을 뒤에서 정했으면 그 법률의 시행령, 어디서도 정하지 않았으면 가리킨 법령을 모른다(없는 법령으로 지어내지 않는다)
  for (const d of [...defs]) {
    if (!/^법시행(?:령|규칙)$/.test(d.target)) continue;
    const law = defs.find((x) => x.alias === '법' && STATUTE.test(x.target) && x.target !== '법')?.target;
    if (law) d.target = law + d.target.slice(1); else defs.splice(defs.indexOf(d), 1);
  }
  aliases.defs = new Map();
  for (const d of defs) {
    if (!aliases.has(d.alias)) aliases.set(d.alias, d.target);
    if (d.quoted) aliases.quoted.add(d.alias);
    (aliases.defs.get(d.alias) ?? aliases.defs.set(d.alias, []).get(d.alias)).push(d);
  }
  // 쓰인 자리(조 순번 ai, 글 위치 at) 바로 앞의 정의 — 앞에 정의가 없으면(정의보다 먼저 씀) 처음 정의
  aliases.at = (alias, ai, at) => {
    const list = aliases.defs.get(alias);
    if (!list) return undefined;
    let target = list[0].target;
    for (const d of list) if (d.ai < ai || (d.ai === ai && d.at <= at)) target = d.target;
    return target;
  };
  return aliases;
}

/**
 * 약칭이 가리키는 이름. “시행규칙”을 약칭으로 정한 조례에서 앞에 다른 법 이름이 붙은 것은 약칭이 아니다 (null)
 *   “폐기물관리법 시행규칙 제16조의3”(용산구 폐기물 관리 조례 — 약칭 “시행규칙”은 그 조례의 시행규칙), “「…에 관한 법률」시행규칙 제46조”(영암군 하수도 사용 조례)
 *   “법 시행규칙 제N조”는 약칭 “법”의 시행규칙
 */
function aliasTarget(aliases, alias, ai, at, text) {
  const target = aliases.at(alias, ai, at);
  if (!/^시행(?:령|규칙)$/.test(alias)) return target;
  const before = text.slice(Math.max(0, at - 80), at);
  if (/(?:법|법률)\s*」\s*$/.test(before)) return null; // 낫표 뒤 꼬리는 그 낫표에서 읽었다
  if (/(?<![가-힣])법\s*$/.test(before)) { const law = aliases.at('법', ai, at); return law ? law.replace(/시행(령|규칙)$/, '') + alias : target; }
  if (/[가-힣](?:법|법률)\s*$/.test(before) && !norm(before).endsWith(target.replace(/시행(령|규칙)$/, ''))) return null;
  return target;
}

/**
 * 다른 자치법규를 고치거나 폐지하는 개정문 조 — 그 안의 인용은 이미 효력을 다한 옛 글자라 현행과 맞대지 않는다
 *   조 제목: “「○○ 조례」의 개정”, “다른 조례의 폐지”, “폐지조례”
 *   본문: “○○ 조례 일부를 다음과 같이 개정한다”
 *   제목 없이 “제12조 중 “…”를 “…”로 한다”로 시작하는 조각 (법제처 자료에 부칙 개정문이 조로 섞여 오는 것)
 */
const AMEND_TITLE = /(?:조례|규칙|규정|법령|자치법규|」)\s*(?:등\s*)?의\s*(?:일부\s*|전부\s*)?(?:개정|폐지)$|^(?:폐지|개정)\s*(?:조례|규칙)$/;
export function isAmendingArticle(art) {
  const text = String(art.text ?? '');
  // 제목 자리에 약칭 괄호만 든 것(“(이하 “법”이라 한다)”)은 제목이 아니다 — 법제처 자료에서 개정문 조각에 붙어 온다
  const title = String(art.title ?? '').trim().replace(/^\(이하[^()]*\)$/, '');
  const head = text.match(/^\s*제\d+조(?:의\d+)?\s*\(([^()]*(?:\([^()]*\)[^()]*)*)\)/)?.[1]?.trim() ?? '';
  if (AMEND_TITLE.test(title) || (!title && AMEND_TITLE.test(head))) return true;
  if (/다음과\s*같이\s*개정한다/.test(text)) return true;
  return !title && /^\s*제\d+조(?:의\d+)?(?:\s*제\d+조(?:의\d+)?)?[^.“”"「」]{0,60}?(?:중|의)\s*[“"「]/.test(text);
}
/** 개정문 안에서 바꾸는 글자: “「옛 조례」”를 “「새 조례」”로 한다 — 따옴표 구간 [시작, 끝] */
// (따옴표 안에 약칭 정의의 따옴표가 한 겹 더 들 수 있다: “「지방세기본법」(이하 “법”이라 한다) 제138조”)
// (“…”을 “…”로 본다 — 준용하며 바꿔 읽는 것 — 는 지금 그 법령 문구를 옮긴 것이라 그대로 검사한다)
const QUOTED = '(?:“(?:[^“”]|“[^“”]*”)*”|"[^"]*")';
const SWAP_END = '\\s*(?:으로|로)\\s*(?:하고|하며|한다|각각)';
// 바꾸는 글자는 언제나 “X”를(을) “Y”로 한다 꼴 — 새 글자 Y도 바로 앞에 “…”을/를이 있을 때만.
// 준용하며 바꿔 읽는 “X”은(는) “Y”로 한다(여비 조례: “「공용차량 관리 규정」 제4조”은 “「용인시 공용차량 관리 규칙」 제4조”로 한다)는 둘 다 검사한다
const swapSpans = (text) => [...text.matchAll(new RegExp(`${QUOTED}(?=\\s*(?:을|를)\\s*${QUOTED}${SWAP_END})|(?<=${QUOTED}\\s*(?:을|를)\\s*)${QUOTED}(?=${SWAP_END})`, 'g'))].map((m) => [m.index, m.index + m[0].length]);// 낫표 없이 적은 법령 인용: “관광진흥법 제76조”, “지방소도읍육성지원법 제21조”, “… 관한 법률 제5조”
// (“같은 법·동법·이 법·본법·해당 법”과 약칭 “법”은 아니다)
// “같은 영”이 가리킬 수 있는 대통령령 이름 — 「…시행령」, 「지방공무원 임용령」, 「…에 관한 규정」 (법률·규칙은 아니다)
const DECREE = /(?:령|규정)$/;
// “같은 법 시행령”·짐작한 “같은 영”의 앞 이름이 될 수 있는 법률
const STATUTE = /(?:법|법률)$/;
const UNQUOTED_LAW = /(?<![가-힣ㆍ])(?<!(?:같은|이|본|위|그|당해|해당)\s+)(?!(?:같은|동|이|본|위|그|당해|해당)\s*법)([가-힣ㆍ]+법|[가-힣ㆍ]*법률)\s*제\s*\d+\s*조/g;
// 「A 조례」(와 「B 조례」)는 (… 에) 폐지한다 — 폐지하는 문장 속 이름
const REPEAL_AFTER = /^(?:\s*(?:와|과|및|,|ㆍ)\s*「[^「」]*」)*\s*(?:은|는|을|를)\s*(?:이를\s*)?(?:[^.「」을를]{0,30}?(?:에|부터)\s*)?폐지한다/;

/**
 * 법제처 본문은 호가 줄바꿈 없이 붙어 온다: “2. 「…시행규칙」제43조의23. 「의료급여법」…” — “제43조의2” 뒤에 다음 호 머리 “3.”이 붙은 것.
 * 호 머리 번호를 앞에서부터 세어, 가지번호 끝자리가 바로 다음 호 번호와 같고 그 뒤가 “. 「”·“. 가” 꼴이면 그 자리를 호 경계로 본다.
 * @returns Map(경계 위치 → 떼어 낸 호 번호 글자 수)
 */
export function gluedItemCuts(text) {
  const cuts = new Map();
  let k = 0;
  for (const m of String(text).matchAll(/(\d+)\.(?!\d)(?=\s*(?:「|[가-힣]))/g)) {
    const d = m[1], before = text.slice(Math.max(0, m.index - 8), m.index), want = String(k + 1);
    if (/\d$/.test(before)) continue;
    if (/(?:조의|호의|별표\s*)$/.test(before)) { // 가지번호·별표 번호 바로 뒤
      if (k > 0 && d.length > want.length && d.endsWith(want)) { cuts.set(m.index + d.length - want.length, want.length); k++; }
      continue;
    }
    if (d === '1') k = 1;
    else if (d === want) k++;
  }
  return cuts;
}

/**
 * 조례가 인용한 모든 법령·자치법규 (건강검진용). findCitations와 같은 읽기 규칙으로, 법령을 가리지 않고 모은다.
 * “같은 법 시행령 제2조”는 직전 법령의 시행령으로, 약칭(“법”)은 정의한 법령으로 바꿔 둔다.
 * @returns [{ name: 띄어쓰기를 지운 이름, display: 조례에 적힌 이름, article, locs, via, context }]
 */
export function citedLaws(ordinance) {
  ordinance = withPlainQuotes(ordinance);
  // 약칭(“같은 법 시행령(이하 “영”…)”·「같은법 시행령」(이하 …) 포함)은 collectAliases가 정한 자리마다 읽는다
  const aliases = collectAliases(ordinance.articles, ordinance.name);
  const display = new Map(); // 정규화 이름 → 처음 본 표기
  const aliasAlt = [...aliases.keys()].sort((a, b) => b.length - a.length).map(esc).join('|');
  // 낫표 안에 다른 「가 들어 있으면 앞 「가 닫히지 않은 것 — 둘을 한 이름으로 읽지 않게 [^「」]
  // “같은 법”의 옛 표기 “동법”도 같다 (“행정동 법…”처럼 낱말 속 “동”은 아니다)
  // “같은 영 제N조”(동 영) — 직전 시행령. 약칭 “영”보다 먼저 본다 (24차 C1: “같은 영”의 “영”을 약칭으로 읽던 것)
  // “같은 규칙 제N조”(동 규칙) — 직전에 인용한 규칙(시행규칙·자치법규 규칙)
  const re = new RegExp(`「([^「」]{1,100})」|(?:같은|(?<![가-힣])동)\\s*법(?:률(?![가-힣]{2})|(?![인령원정률]))(\\s*시행(?:령|규칙))?|(?:같은|(?<![가-힣])동)\\s*(?:영|규칙|규정)(?=\\s*제\\s?\\d+조)${aliasAlt ? `|(?<![가-힣])(${aliasAlt})(\\s*시행(?:령|규칙))?(?=\\s*(?:제\\s?\\d+조|별표))` : ''}`, 'g');
  // 약칭(+시행령·시행규칙)을 낫표에 넣은 것: 「특별법」, 「법 시행령」
  const aliasIn = aliasAlt ? new RegExp(`^(${aliasAlt})\\s*(시행령|시행규칙)?$`) : null;
  const out = [];
  for (const [ai, art] of ordinance.articles.entries()) {
    // 다른 자치법규를 고치거나 폐지하는 개정문 조는 통째로 뺀다
    if (isAmendingArticle(art)) continue;
    const cuts = gluedItemCuts(art.text);
    // 닫는 낫표가 빠진 인용: “「산업입지 및 개발에 관한 법률 제38조의4제2항에 따라” — 법령·조문은 그대로 검사하고 따로 알린다
    for (const m of art.text.matchAll(/「([^「」]{2,60}?(?:법|법률|령|규칙|규정|조례))(\s*)(제\d+조)/g)) {
      const raw = evenDots(m[1]);
      const end = m.index + 1 + m[1].length;
      // 다음 「 전에 」로 닫히면 낫표 안에 조 번호까지 쓴 것 — 「건축법 제22조」, 제명에 조 번호가 든 「지방자치법 제156조제1항 단서에 따른 … 규정」
      const rest = art.text.slice(m.index + m[0].length);
      const close = rest.indexOf('」'), next = rest.indexOf('「');
      if (close >= 0 && (next < 0 || close < next)) continue;
      // 이름 자리에 문장 경계(마침표·괄호·따옴표·“가.”)가 들면 두 문장을 이어 읽은 것
      if (/[.()"“”'‘’]/.test(m[1])) continue;
      // “종전의 「…법 제3조”처럼 옛 법령을 일부러 가리킨 것
      if (/(?:종전의?|폐지된|폐지되기\s*전의?)\s*$/.test(art.text.slice(Math.max(0, m.index - 10), m.index))) continue;
      out.push({
        name: norm(raw), display: raw.replace(/\s+/g, ' ').trim(), article: { label: art.label, title: art.title },
        locs: readLocs(art.text.slice(end), { markRange: true, cuts, base: end }), via: '낫표 닫힘 누락', context: sentenceAround(art.text, m.index, end, cuts),
        unclosed: { find: m[0], replace: `「${m[1]}」${m[2] || ' '}${m[3]}` },
      });
      if (!display.has(norm(raw))) display.set(norm(raw), raw.replace(/\s+/g, ' ').trim());
    }
    let last = null, lastEnd = 0, lastFull = null; // “같은 법”이 가리킬 직전 법령(본법 이름)과 그 인용이 끝난 자리, 직전 인용 그대로(시행령 포함)
    const priors = []; // 이 조에서 앞서 인용한 이름(시행령 포함) — “같은 영”·“같은 규칙”은 그 가운데 가장 가까운 대통령령·규칙
    // 직전 인용 뒤에 낫표 없이 적은 법령이 끼면(“⑤ 관광진흥법 제76조제3항 및 동법 시행령”) “같은 법”은 그 법령이다 — 이름을 확정할 수 없어 건너뛴다
    // (끼어든 것이 직전 법령을 낫표 없이 다시 적은 것이면 그대로: “「전통시장 및 상점가육성을위한특별법」… 전통시장 및 상점가 육성을 위한 특별법 제24조, 같은 법 제46조”)
    const sameLawStale = (at) => {
      if (!last) return true;
      const gap = art.text.slice(lastEnd, at);
      const hit = [...gap.matchAll(UNQUOTED_LAW)].pop();
      if (hit && !norm(gap.slice(0, hit.index + hit[1].length)).endsWith(last)) last = null;
      return !last;
    };
    // 바로 앞 인용이 조례면 “같은 법 시행령”은 그 조례의 시행령이 아니라 더 앞에 적은 법률의 것이다 — 「의성군 … 조례 시행령」 같은 없는 이름을 지어내지 않는다
    // (확실하지는 않아 짐작(guessed)으로 둔다. 2026. 12. 22., 전국 결과에서 본 것)
    const lawBefore = () => (/(?:조례|조례시행규칙)$/.test(last) ? priors.map((p) => p.replace(/시행(?:령|규칙)$/, '')).findLast((p) => STATUTE.test(p)) ?? last : last);
    const old = new Set(); // 옛 법령을 일부러 가리킨 이름 — 뒤의 “같은 법”도 따라서 뺀다
    const swaps = swapSpans(art.text); // 개정문 속 “「옛 이름」”을 “「새 이름」”으로 — 바꾸는 글자
    for (const m of art.text.matchAll(re)) {
      const end = m.index + m[0].length;
      let locFrom = end; // 조문 위치를 읽기 시작할 곳 (낫표 밖 “시행령” 꼬리 뒤)
      if (swaps.some(([a, b]) => m.index > a && m.index < b)) continue;
      const before = art.text.slice(Math.max(0, m.index - 10), m.index);
      let name, via, extra = {};
      if (m[1]) {
        // 약칭을 정하는 문장 자체: (이하 “「지방연구지도직규정」”이라 한다)
        if (/\(이하\s*["“'‘]\s*$/.test(before)) continue;
        // 폐지하는 문장: 「A 조례」와 「B 조례」는 이를 폐지한다
        if (REPEAL_AFTER.test(art.text.slice(end, end + 200))) continue;
        const raw = evenDots(m[1]);
        // “훈령이란 … 이를 「규정」으로 표기한다” — 이름이 아니라 적는 말을 정한 것 (전국 14건, 2026. 12. 24.)
        if (/^\s*(?:규정|지침|훈령|예규|고시|요령|기준|규칙)\s*$/.test(raw) && /^\s*(?:으로|로|이라고?|라고?)\s*표기/.test(art.text.slice(m.index + m[0].length))) continue;
        const inner = raw.match(INNER_ALIAS);
        const sameIn = raw.match(SAME_IN); // 「같은법 시행령」「동법 시행령」은 직전 법령의 하위법령
        const bare = raw.match(/^\s*(시행령|시행규칙)\s*$/); // 같은 법 「시행령」
        const ali = !sameIn && !bare && aliasIn ? raw.trim().match(aliasIn) : null;
        if (raw.trim().length < 2 && !ali) continue; // 「영」 제14조 — 이 자치법규가 정한 약칭일 때만(2026. 12. 25.)
        if (sameIn || bare) {
          if (sameLawStale(m.index)) continue;
          const law = lawBefore();
          name = law + ((sameIn ?? bare)[1] ?? ''); via = '“같은 법”';
          if (law !== last) extra = { sameRef: { word: `같은 법${(sameIn ?? bare)[1] ? ' ' + (sameIn ?? bare)[1] : ''}`, guessed: true } };
        }
        else if (ali) {
          // 이 자치법규가 정한 약칭을 낫표에 넣은 것 — 정식 법령으로 검사하고, 표기는 “약칭으로 인용”으로 알린다
          name = aliases.at(ali[1], ai, m.index).replace(ali[2] ? /시행(령|규칙)$/ : /$^/, '') + (ali[2] ?? '');
          via = `약칭 “${ali[1]}”`;
          extra = { selfAlias: raw.replace(/\s+/g, ' ').trim(), aliasQuoted: aliases.quoted.has(ali[1]) };
          last = name.replace(/시행(령|규칙)$/, ''); lastEnd = end;
        } else {
          // 낫표 안에 약칭 괄호를 넣은 것: 「…기본법(이하 “법”이라 한다)」 — 이름은 괄호 앞까지, 낫표 자리는 따로 알린다
          const shown = dropMid(inner ? inner[1] : raw).replace(/\s+/g, ' ').trim();
          name = norm(shown); via = '직접 인용';
          if (!display.has(name)) display.set(name, shown);
          // 낫표 밖에 꼬리를 붙인 하위법령: 「공유재산 및 물품 관리법」 시행령(이하 “영”이라 한다) 제7조 — 그 시행령의 조문
          const tail = /(?:법|법률)$/.test(name) && !inner ? art.text.slice(end).match(/^\s*(시행령|시행규칙)(?![가-힣])(\s*\(이하[^()]*\))?/) : null;
          if (tail) { name += tail[1]; locFrom = end + tail[0].length; }
          last = name.replace(/시행(령|규칙)$/, ''); lastEnd = end;
          // (위원회·센터처럼 법령이 아닌 이름은 알리지 않는다 — 「군 관광기념품 지정위원회(이하 “위원회”라 한다)」)
          if (inner && /(?:법|법률|령|규칙|규정|조례)$/.test(shown)) extra = { unclosed: { find: m[0], replace: `「${shown}」${raw.slice(inner[1].length).trim()}` }, misplaced: true };
        }
      }
      else if (m[3]) {
        name = aliasTarget(aliases, m[3], ai, m.index, art.text); if (!name) continue;
        // “법 시행령 제6조” — 약칭 “법”의 시행령(2026. 12. 22.)
        if (m[4]) { if (!STATUTE.test(name)) continue; name += compact(m[4]); }
        via = `약칭 “${m[3]}${m[4] ? ' ' + compact(m[4]) : ''}”`; last = name.replace(/시행(령|규칙)$/, ''); lastEnd = end;
      }
      else if (/^(?:같은|동)\s*(?:영|규칙|규정)$/.test(m[0])) {
        // “같은 영 제113조” — 이 조에서 가장 가까이 앞에 인용한 대통령령(「…시행령」·「지방공무원 임용령」·「…에 관한 규정」) 그 자체.
        // “같은 규칙 제N조” — 가장 가까운 「…시행규칙」·「…규칙」. 이름을 새로 지어내지 않는다
        // (서울 공무원 복무 조례 제24조의2: 「지방공무원 임용령」 … 같은 영 → 없는 「지방공무원 임용령 시행령」으로 지어내 ‘고쳐야 함’으로 띄우던 것)
        // 앞에 그런 이름이 없고 법률만 있으면 그 법률의 시행령·시행규칙으로 짐작한다 — 짐작(guessed)은 ‘고쳐야 함’으로 띄우지 않는다
        if (sameLawStale(m.index)) continue;
        const rule = /규칙$/.test(m[0]), reg = /규정$/.test(m[0]); // “같은 규정”은 앞에 적은 「…규정」만
        const word = reg ? '같은 규정' : rule ? '같은 규칙' : '같은 영';
        const at = priors.findLastIndex((p) => (reg ? /규정$/.test(p) : rule ? /규칙$/.test(p) : DECREE.test(p)));
        // 그 뒤에 다른 법률을 인용했으면(「A법 시행령」 …, 「B법」 … 같은 영) B법의 시행령을 뜻했을 수도 있어 확실하지 않다
        if (at >= 0) { name = priors[at]; extra = { sameRef: { word, guessed: priors.slice(at + 1).some((p) => STATUTE.test(p)) } }; }
        else if (!reg && STATUTE.test(last)) { name = last + (rule ? '시행규칙' : '시행령'); extra = { sameRef: { word, guessed: true } }; }
        else continue;
        via = `“${word}”`;
      }
      else {
        if (sameLawStale(m.index)) continue;
        if (/^\s*「\s*시행(?:령|규칙)\s*」/.test(art.text.slice(end))) continue; // 같은 법 「시행령」 — 뒤 낫표에서 읽는다
        const law = lawBefore();
        name = law + (m[2] ? compact(m[2]) : ''); via = '“같은 법”';
        // 앞 이름이 법률이 아니면(「지방공무원 임용령」 … 같은 법 시행령) 무엇을 가리키는지 확실하지 않다.
        // 바로 앞 인용이 시행령·시행규칙인데 “같은 법 제N조”라고 쓴 것도 그 시행령을 뜻했을 수 있다
        // (대전 중구 아동복지심의위원회 운영 조례: 「아동복지법 시행령」에 따른 … 같은 법 제13조의2 — 시행령에 있는 조)
        const afterSub = !m[2] && /시행(?:령|규칙)$/.test(lastFull ?? '');
        extra = { sameRef: { word: m[2] ? `같은 법 ${compact(m[2])}` : '같은 법', guessed: !STATUTE.test(last) || afterSub } };
      }
      lastFull = name;
      priors.push(name);
      // 옛 법령을 일부러 가리킨 인용은 현행과 맞대지 않는다: “종전의 「도시계획법」”, “「…」(… 개정되기 전의 것을 말한다)”
      // (“각 구 「건축 조례」”의 “구”는 옛 법령 표시가 아니다. “현행 「A법」”은 앞에서 종전의 「A법」을 썼어도 다시 검사한다)
      const base = name.replace(/시행(령|규칙)$/, '');
      if (/(?:종전의?|(?<![가-힣])(?<!(?:각|해당|관할|자치|및|또는)\s*)구|폐지된|폐지되기\s*전의?)\s*$/.test(before)
        || /^\s*(?:제\d+조[^(]{0,20})?\([^)]{0,80}(?:개정되기|폐지되기|시행되기)\s*전/.test(art.text.slice(end, end + 120))) old.add(base);
      else if (/현행(?:의)?\s*$/.test(before)) old.delete(base);
      if (old.has(base)) continue;
      // 공포번호를 밝혀 그 판을 가리킨 인용: 「주택건설촉진법」(법률 제6852호) — 이름·조문을 현행과 맞대지 않는다
      // (현행에 없는 법이면 “옛 법을 과거 사실로 인용”으로 따로 가른다)
      if (/^\s*\((?:법률|대통령령|총리령|[가-힣]{1,15}부령)\s*제\s*\d+\s*호\s*\)/.test(art.text.slice(end, end + 40))) extra.pastVersion = true;
      // 이름 앞에 밝힌 옛 판: “법률 제12345호로 개정되기 전의 「생활시설 관리법」”(경과조치) — 그 판의 이름이라 제명 변경으로 보지 않는다
      if (/(?:법률|대통령령|총리령|[가-힣]{1,15}부령)\s*제\s*\d+\s*호로\s*(?:일부\s*|전부\s*)?(?:개정|폐지)되기\s*전의?\s*$/.test(art.text.slice(Math.max(0, m.index - 40), m.index))) extra.pastVersion = true;
      // “법률 제6252호 「토지구획정리사업법」 폐지법률 부칙 제3조” — 폐지한 법률을 바로 가리킨 것
      if (/법률\s*제\s*\d+\s*호\s*$/.test(art.text.slice(Math.max(0, m.index - 30), m.index)) && /^\s*폐지\s*법률/.test(art.text.slice(end, end + 20))) extra.pastVersion = true;
      // 낫표 없이 적어 이름을 짐작한 것 — 검진이 앞 글과 법령을 맞대어 이름을 바로 정한다(resolveBareNames)
      if (via !== '직접 인용' && aliases.raws.has(base)) extra.nameRaw = aliases.raws.get(base);
      out.push({ name, article: { label: art.label, title: art.title }, locs: readLocs(art.text.slice(locFrom), { markRange: true, cuts, base: locFrom }), via, context: sentenceAround(art.text, m.index, end, cuts), ...extra });
    }
  }
  // “같은 법 시행령”처럼 직접 적지 않은 이름은 본법 표기에 붙여 만든다
  for (const c of out) c.display = display.get(c.name) ?? (display.get(c.name.replace(/시행(령|규칙)$/, '')) ? `${display.get(c.name.replace(/시행(령|규칙)$/, ''))} ${c.name.match(/시행(령|규칙)$/)[0]}` : c.name);
  return out;
}

/**
 * 시행규칙이 정하지 않고 쓴 약칭(“영 제2조제8항”) — 본 조례가 정한 뜻으로 읽는다(2026. 12. 25.)
 *   충청북도 외국인투자유치 조례 시행규칙 제10조: 본 조례의 “영”은 「외국인투자 촉진법 시행령」인데 규칙에는 정의가 없어 틀린 항 번호를 놓쳤다.
 * 짐작이라 guessed로 표시한다(‘고쳐야 함’으로 띄우지 않는다)
 */
const LOOSE_ALIAS = /(?<![가-힣「”“"])(?<!(?:같은|동|이|위|본|그|해당|관계)\s*)(법|영)\s*(?=제\s?\d+조)/g;
export function looseAliases(ord) {
  const used = new Set(ord.articles.flatMap((a) => [...String(a.text ?? '').matchAll(LOOSE_ALIAS)].map((m) => m[1])));
  if (!used.size) return [];
  const own = collectAliases(ord.articles, ord.name);
  return [...used].filter((w) => !own.has(w));
}
export function inheritedCites(ord, parent, words = looseAliases(ord)) {
  const from = collectAliases(withPlainQuotes(parent).articles, parent.name);
  const defs = words.filter((w) => from.has(w)).map((w) => `「${from.get(w)}」(이하 “${w}”이라 한다)`);
  if (!defs.length) return [];
  const HEAD = '(본 조례의 약칭)';
  const show = new Map(citedLaws(parent).map((c) => [c.name, c.display]));
  return citedLaws({ ...ord, articles: [{ label: HEAD, title: '', text: defs.join(', ') }, ...ord.articles] })
    .filter((c) => c.article.label !== HEAD && words.some((w) => c.via === `약칭 “${w}”`))
    .map((c) => ({ ...c, display: show.get(c.name) ?? c.display, sameRef: { word: c.via.match(/“(.+)”/)[1], guessed: true } }));
}

// 낫표 없이 적은 인용 — “지방공기업법 제35조에 따른”(옛 조례에 많다)
const BARE_END = /(?:법|법률|령|시행규칙|규정)(?=\s*제\s*\d+\s*조)/g;
export const hasBareCite = (text) => String(text ?? '').replace(/「[^」]*」/g, (m) => ' '.repeat(m.length)).search(BARE_END) >= 0;
/**
 * 낫표 없이 적은 법령 인용. 글만으로는 이름이 어디서 시작하는지 알 수 없어(“시행계획을 법 제5조”, “농촌 생활시설 관리법”),
 * known(우리 자치법규 어딘가에 낫표로 적힌 이름, 빈칸 뺌 → 표기)과 글자까지 같을 때만 읽는다. 짐작한 이름은 내지 않는다
 * @returns citedLaws와 같은 꼴 + bare: true (판정에서 ‘고쳐야 함’으로 올리지 않는다)
 */
export function unquotedCites(articles, known) {
  known = new Map([...['민법', '형법', '상법'].map((n) => [n, n]), ...known]); // 짧아도 다른 이름과 헷갈리지 않는 기본법(앞에 한글이 붙으면 아래에서 뺀다)
  const names = [...known.keys()].filter((n) => (n.length >= 5 || /^(?:민|형|상)법$/.test(n)) && /(?:법|법률|령|시행규칙|규정)$/.test(n)).sort((a, b) => b.length - a.length);
  const out = [];
  for (const art of articles) {
    const text = art.text.replace(/「[^」]*」/g, (m) => ' '.repeat(m.length)); // 낫표 안은 citedLaws가 읽는다(자리는 그대로)
    for (const m of text.matchAll(BARE_END)) {
      const end = m.index + m[0].length;
      const at = []; // 빈칸을 뺀 글자마다 원래 자리
      for (let i = Math.max(0, end - 80); i < end; i++) if (!/\s/.test(text[i])) at.push(i);
      const tail = at.map((i) => text[i]).join('');
      const name = names.find((n) => tail.endsWith(n) && !/[가-힣ㆍ·「]/.test(text[at[at.length - n.length] - 1] ?? ''));
      if (!name) continue;
      const start = at[at.length - name.length];
      // 옛 판을 일부러 가리킨 것, 이름을 정하는 따옴표 안은 뺀다
      if (/(?:종전의?|(?<![가-힣])구|폐지된|(?:개정|폐지)되기\s*전의?|이하\s*["“'‘])\s*$/.test(text.slice(Math.max(0, start - 20), start))) continue;
      const cuts = gluedItemCuts(art.text);
      out.push({ name, display: known.get(name), article: { label: art.label, title: art.title }, locs: readLocs(art.text.slice(end), { markRange: true, cuts, base: end }), via: '낫표 없는 인용', context: sentenceAround(art.text, start, end, cuts), bare: true });
    }
  }
  return out;
}

/**
 * @returns [{ article, locs, kind: 'law'|'decree', via, snippet, context, count }]
 */
export function findCitations(ordinance, lawName) {
  ordinance = withPlainQuotes(ordinance);
  const target = norm(lawName);
  const decreeNames = new Set([target + '시행령', target + '시행규칙']);
  const aliases = collectAliases(ordinance.articles, ordinance.name);
  // 낫표 없이 적어 이름을 잘못 끊은 것(“이란국어기본법”) — 앞 글에 찾는 법 이름이 온전히 있으면 그 법이다(2026. 12. 24.)
  const cutNames = new Set([...aliases.raws].filter(([n, raw]) => n !== target && bareNameCandidates(raw).some((c) => norm(c) === target)
    // 짐작한 이름이 더 길면 앞에 붙은 것이 조사(“…이란”)일 때만 — 「지방자치단체 보조금 관리에 관한 법률」을 「보조금 관리에 관한 법률」로 읽지 않는다(2026. 12. 24.)
    && (!n.endsWith(target) || /(?:이란|란|은|는|을|를)$/.test(n.slice(0, -target.length)))).map(([n]) => n));
  const aliasAlt = [...aliases.keys()].sort((a, b) => b.length - a.length).map(esc).join('|');
  // 낫표 없이 적은 인용(옛 조례: “생활시설 관리법 제8조에 따른”) — citedLaws의 UNQUOTED_LAW처럼 조ㆍ별표가 뒤따를 때만. 띄어쓰기는 달라도 된다
  const bareName = [...String(lawName).replace(/[\s「」]/g, '')].map(esc).join('\\s*');
  // “같은 법인·같은 법령·같은 법원”은 인용이 아니다. 약칭이 없으면 셋째 무리는 맞지 않게 둔다(넷째ㆍ다섯째 무리 번호를 지키려고)
  const re = new RegExp(`「([^」]{2,80})」|(?:같은|(?<![가-힣])동)\\s*법(?:률(?![가-힣]{2})|(?![인령원정률]))(\\s*시행(?:령|규칙))?|(?<![가-힣])(${aliasAlt || '(?!)'})(?=\\s*(?:제\\d+조|별표))|(?<![가-힣ㆍ·「])(${bareName})(\\s*시행(?:령|규칙))?(?=\\s*(?:제\\s*\\d+\\s*조|별표))${aliases.has('법') ? '|(?<![가-힣])법(\\s*시행(?:령|규칙))(?=\\s*(?:제\\d+조|별표))' : ''}`, 'g');

  const out = [];
  for (const [ai, art] of ordinance.articles.entries()) {
    let last = null; // '같은 법'이 가리키는 직전 법령
    for (const m of art.text.matchAll(re)) {
      let name, via, unsure = false;
      if (m[1]) {
        name = norm(m[1]); via = '직접 인용';
        // 낫표 밖에 꼬리를 붙인 「주차장법」 시행령 제6조 — 그 시행령의 조문(citedLaws와 같게)
        if (STATUTE.test(name)) name += art.text.slice(m.index + m[0].length).match(/^\s*(시행령|시행규칙)(?![가-힣])/)?.[1] ?? '';
        last = name.replace(/시행(령|규칙)$/, '');
      }
      else if (m[3]) { name = aliasTarget(aliases, m[3], ai, m.index, art.text); if (!name) continue; via = `약칭 “${m[3]}”`; last = name.replace(/시행(령|규칙)$/, ''); }
      else if (m[4]) {
        name = norm(m[4]) + (m[5] ? compact(m[5]) : ''); via = '낫표 없는 인용'; last = norm(m[4]);
        // 앞 낱말이 조사ㆍ어미로 끝나지 않으면(“농촌 생활시설 관리법”) 더 긴 다른 법 이름의 일부일 수 있다 — 높음으로 올리지 않고 확인으로
        const prev = art.text.slice(0, m.index).match(/([가-힣ㆍ·]+)\s+$/)?.[1];
        // “공유재산 및 [물품 관리법]” — “및ㆍ와” 앞이 법령이나 조문이 아니면 더 긴 이름의 뒷부분일 수 있다
        const joined = /^(?:및|또는|와|과)$|[가-힣](?:와|과)$/.test(prev ?? '') && !/(?:법|법률|령|규칙|규정|조례|[조항호목]|」|\))\s*(?:및|또는|와|과)\s+$/.test(art.text.slice(Math.max(0, m.index - 40), m.index));
        unsure = joined || !!prev && !/(?:은|는|이|가|을|를|의|에|에서|및|또는|와|과|로|으로|따른|따라|따르면|규정한|정한|정하는|라|고|며|도|만|서)$/.test(prev);
      }
      else if (m[6]) { name = aliases.at('법', ai, m.index).replace(/시행(령|규칙)$/, '') + compact(m[6]); via = `약칭 “법 ${compact(m[6])}”`; last = name.replace(/시행(령|규칙)$/, ''); } // “법 시행령 제6조”
      else { if (!last) continue; name = last + (m[2] ? compact(m[2]) : ''); via = '“같은 법”'; }
      if (cutNames.size && via !== '직접 인용' && cutNames.has(name.replace(/시행(?:령|규칙)$/, ''))) name = target + (name.match(/시행(?:령|규칙)$/)?.[0] ?? '');
      const isLaw = name === target;
      if (!isLaw && !decreeNames.has(name)) continue;
      const end = m.index + m[0].length;
      const locs = isLaw ? readLocs(art.text.slice(end)) : [];
      // 발췌는 인용이 든 문장 그대로, 너무 길면 인용 앞뒤만
      const context = sentenceAround(art.text, m.index, end);
      const from = Math.max(0, m.index - 40);
      const snippet = context.length <= 220 ? context : (from > 0 ? '…' : '') + art.text.slice(from, end + 90).replace(/\s+/g, ' ') + '…';
      const key = [art.label, isLaw ? 'law' : 'decree', locs.map(locLabel).join(','), context].join('|');
      const dup = out.find((c) => c.key === key);
      if (dup) { dup.count++; continue; }
      out.push({ key, article: { label: art.label, title: art.title, text: art.text }, locs, kind: isLaw ? 'law' : 'decree', via, snippet, context, count: 1, ...(unsure ? { unsure: true } : {}) });
    }
  }
  return out;
}
