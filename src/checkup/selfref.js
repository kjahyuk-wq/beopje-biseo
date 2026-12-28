/**
 * 조례 안 인용·충돌(참고) — 건강검진에 덧붙이는 묶음. 자치법규가 자기 조문을 가리킨 곳(“제8조에 따른”, “제2항”, “같은 조 제3항”)이
 * 그 자치법규 현행 본문에 실제로 있는지 본다. 판정은 규칙만 쓰며, 결과는 r.selfRefs에 따로 담는다
 * (issues·summary·정비안·전국 현황에는 넣지 않는다).
 *
 *   확실(sure)       없는 조를 가리킴, “삭제”된 조를 가리킴
 *   확인 필요(check)  그 조에 없는 항·호를 가리킴 (항·호 나누기가 원문 표기에 따라 빗나갈 수 있어 사람이 본다),
 *                    항·호 번호가 빠지거나 겹침(numberGapsOf)
 *
 * 이 자치법규 밖을 가리키는 인용은 뺀다 — 「법령」 제N조, 약칭(이하 “법”·“영”·“규칙”·“조례”) 제N조, 같은 법 제N조와 그에 이어진
 * “및 제2항”·“ㆍ제6호”·“같은 조 제7호”, “조례 제N조”(시행규칙이 상위 조례를), 부칙 제N조, 종전 제N조, 따옴표 안 글,
 * 별지 제N호 서식, 별표 N 제K호, “법률 제12345호” 같은 공포번호.
 * 범위 “제33조부터 제44조까지” 사이에 든 조는 삭제됐어도 오류로 보지 않는다(양 끝만 본다).
 * 덧붙인 주석(“[종전 제N조에서 이동]”, “<개정 …>”)과 ①을 닮은 원문자(➀ 등)는 조문 구조화(structureOrdinance)가 미리 정리한다.
 */
import { structureOrdinance } from '../ordinance/structure.js';
import { maskExternal, internalCites, hoUnder, blank } from '../ordinance/xref.js';
import { lawAbbrs, externalCite, fineWon } from '../enact/check.js';
import { locKey } from '../bill/location.js';
import { citedLaws } from '../impact/citations.js';
import { iGa, finalConsonant } from '../ordinance/josa.js';
import { CIRCLED, compact } from '../bill/text.js';

const ART = String.raw`제\s*\d+\s*조(?:\s*의\s*\d+)?(?:\s*제\s*\d+\s*항)?(?:\s*제\s*\d+\s*호(?:\s*의\s*\d+)?)?(?:\s*[가-하]\s*목)?`;
const PART = String.raw`(?:같은\s*조\s*)?제\s*\d+\s*항(?:\s*제\s*\d+\s*호(?:\s*의\s*\d+)?)?|제\s*\d+\s*호(?:\s*의\s*\d+)?`;
const JOIN = String.raw`(?:및|ㆍ|·|,|부터|와|과|또는|이나)`;
const CHAIN = String.raw`${ART}(?:\s*${JOIN}\s*(?:${ART}|${PART}))*(?:\s*까지)?`;
// 조 번호 앞에 붙으면 이 자치법규 밖(또는 옛 판)을 가리키는 말
const OUTSIDE = new RegExp([
  // 같은 조례·동 규칙·같은 규정 — 앞에 인용한 다른 자치법규·법령
  String.raw`(?<![가-힣])(?:같은|동)\s*(?:조례|규칙|규정|기준|법률|법|영)(?:\s*시행(?:령|규칙))?\s*${CHAIN}`,
  // “조례 제3조”(시행규칙이 상위 조례를), “운영규정 제5조”, “부칙 제2조”, 훈령·지침·정관·협약 — “이 조례 제12조”는 자기 조문
  //   “대전광역시 포상 조례(이하 “조례”라 한다) 제6조제2항”처럼 이름 뒤 괄호가 끼어도
  String.raw`(?<![가-힣])(?<!(?<![가-힣])[이본]\s*)[가-힣]*(?:조례|규정|지침|기준|고시|훈령|예규|요령|요강|준칙|내규|회칙|헌장|정관|협약서?|계약서|협정|규약|세칙|부칙)\s*(?:\([^()]*\)\s*)?${CHAIN}`,
  // 낫표 없이 적은 법령 이름 뒤에 약칭 괄호가 낀 것 — “평생교육법(이하 “법”이라 한다) 제20조의2”, “제”와 번호를 띄운 “법 제 17조”
  //   “전통시장법 시행규칙(중소벤처기업부령) 제7조의4”
  String.raw`(?<![가-힣])[가-힣]*(?<!(?<![예소])방)(?:법|법률|령|시행규칙)\s*\([^()]*\)\s*${CHAIN}`,
  // 낫표가 깨진 법령 이름 — “ㆍ사회보장기본법ㆍ 제19조”, “·지방자치법·(이하 “법”이라 한다) 제105조”, “건축법 시행규칙」제19조의3”(여는 낫표 없음), 『자연재해대책법』 제27조
  String.raw`(?:(?<!(?<![예소])방)법|법률|령|규칙|규정|기준|조례)\s*(?:[ㆍ·'’]{1,2}|(?<!「[^「」]*)」|[『』⌟])\s*(?:\([^()]*\)\s*)?(?:의\s*)?${CHAIN}`,
  // “…법률」 제11041호로 개정되기 전의 제73조의2”
  String.raw`개정되기\s*전(?:의|에)?\s*(?:법률\s*)?${CHAIN}`,
  String.raw`(?<![가-힣])(?:법|영)\s*${CHAIN}`,
  // “수도법 제 19조의 2”, “시행규칙 제 7조의3” — “제”와 번호를 띄운 것 (“방법 제3조”의 방법은 법이 아니다)
  String.raw`(?<![가-힣])[가-힣]*(?<!(?<![예소])방)(?:법|법률|시행령|시행규칙)\s*${CHAIN}`,
  // 조 번호를 잘못 적은 법령 인용 — “영 제69제2항”, “영110조의6제1항제5호”
  String.raw`(?<![가-힣])(?:법|영|시행령|시행규칙)\s*(?:제\s*)?\d+(?:\s*조)?(?:\s*의\s*\d+)?\s*제\s*\d+\s*항(?:\s*제\s*\d+\s*호)?`,
  // 종전의 제N조 — 옛 판
  String.raw`종전(?:의)?\s*(?:규정\s*)?${CHAIN}`,
].join('|'), 'g');
// 조·항·호로 읽히면 안 되는 번호 — 공포번호(법률 제12345호), 서식 번호(별지 제7호 및 제8호서식), 별표 안 번호(별표 1 제18호), 연도 붙은 번호
const NO = String.raw`(?:제\s*)?\d+\s*호(?:\s*의\s*\d+)?`;
const NOT_LOC = new RegExp([
  String.raw`(?:법률|대통령령|총리령|부령|령|조례|규칙|고시|훈령|예규|공고|지침)\s*제\s*[\d-]+\s*호`,
  String.raw`별지\s*${NO}(?:\s*(?:${JOIN}|내지|에서)\s*${NO})*(?:\s*까지)?(?:\s*(?:의\s*)?서식)?`,
  String.raw`제\s*\d+\s*호(?:\s*의\s*\d+)?\s*서식`,
  // 별표 1 제18호가목, 별표 2의 비고란의 제4호, 별표 3 제2호가목ㆍ나목, 제4호가목ㆍ나목 및 제8호
  String.raw`별표\s*\d+(?:\s*의\s*\d+)?\s*(?:의\s*)?(?:비고(?:란)?\s*(?:의\s*)?)?(?:${PART})(?:\s*(?:[가-하]\s*목\s*(?:\d+\))?\s*)?(?:${JOIN}\s*(?:[가-하]\s*목\s*(?:\d+\))?\s*)?)*(?:${PART}))*`,
  // 묶음표로 감싸거나 번호 꼴이 다른 별표 — “〔별표 1〕 제21호”, “[별표 9] 제8호”, “별표 제1호”, “별표 제15의2 제9호”
  String.raw`[\[〔(<【]\s*별표\s*\d*(?:\s*의\s*\d+)?\s*[\]〕)>】]\s*(?:의\s*)?${NO}(?:\s*(?:[가-하]\s*목\s*)?${JOIN}\s*${NO})*`,
  String.raw`별표\s*(?:제\s*\d+\s*의\s*\d+\s*)?${NO}(?:\s*${JOIN}\s*${NO})*`,
  // “별지서식 제4호”, “서식 제2호”
  String.raw`서식\s*${NO}(?:\s*(?:${JOIN}|에서|내지)\s*${NO})*`,
  // “별표 1 산림사업의 종류 중 제6호”, “별표 9의 특수업무수당 지급 구분표 제2호”, “국가무형유산 제23호”
  String.raw`별표\s*\d+(?:\s*의\s*\d+)?[^.,「」\n]{0,40}?(?:중|기준|표|란|업종|사업)\s*(?:의\s*)?\(?\s*(?:${NO})(?:\s*\([^()]*\))?(?:\s*(?:까지\s*)?${JOIN}\s*(?:${PART}))*`,
  String.raw`(?:액표|구분표|지급표|사적|보물|명승|무형유산|문화유산|자연유산|문화재|기념물)\s*${NO}(?:\s*${JOIN}\s*${NO})*`,
  // 표 안 번호 — “(별표 1) 비고 제10호”, “같은 표 제21호”, “별표 2 Ⅱ의 제1호”
  String.raw`(?:비고(?:란)?|같은\s*(?:별\s*)?표|[Ⅰ-Ⅻ]+)\s*(?:의\s*)?(?:${PART})(?:\s*${JOIN}\s*(?:${PART}))*`,
  // 비상근무 제3호(지방공무원 복무규정의 비상근무 단계 이름), 옮긴 내력 주석 “[제5호에서 이동]”
  String.raw`비상근무\s*${NO}(?:\s*${JOIN}\s*${NO})*`, String.raw`\[[^\[\]]*이동\s*\]`,
  // 지하철 제2호선, 소각시설 제2호기 — 호의 번호가 아니다
  String.raw`제\s*\d+\s*호(?:선(?![정발임])|기(?![준타관간금재])|봉|차(?![목량]))`,
  // 날짜가 붙거나 괄호가 어긋난 것 — “[제16조에서 제15조로 이동 2023.5.10.]”, “<조문 이동 2019.12.27. 제21조의2에서 이동)”
  //   “〔제57조로 이동 …〕”, “[제25조 조문이동 …]”, “[제7조의1에서 조 변경, …]”, “{제14조에서 이동 ]”도. “(제9조에 따른 교통수단으로 이동하는 사람)”은 아니다
  String.raw`[\[<(［〔{][^\[\]<>()［］〔〕{}]*제\s*\d+\s*[조항호](?:\s*의\s*\d+)?\s*(?:(?:에서){1,2}|으?로(?:부터)?|부터)?\s*(?:제\s*\d+\s*조?(?:\s*의\s*\d+)?\s*으?로\s*)?(?:조(?:문|\s*번호)?\s*)?(?:이동|변경)[^\[\]<>()［］〔〕{}]*(?:[\]>)］〕}]|$)`,
  String.raw`제\s*\d{4}\s*-\s*\d+\s*호`, String.raw`제\s*\d{3,}\s*호`,
].join('|'), 'g');
// 따옴표 안 글 (개정 문구·정의한 낱말)
// 여닫는 꼴이 섞인 원문(이하 "시장”이라 한다)에서 다음 따옴표까지 삼키지 않게 같은 짝끼리만
const QUOTED = /“[^“”\n]*”|‘[^‘’\n]*’|"[^"“”\n]*"/g;
// 바깥 인용과 그 뒤 위치를 잇는 말 — 목·단서·본문·“각 호 외의 부분”·“각 호(”·여는 괄호도 건너뛴다
// “영 제51조의2제1항제1호에서 제4호까지”, “제1호 내지 제4호”, 번호 꼴이 틀린 “제2조제2호, 제7의2호, 제8호”·“법 제30조의 1항 및 제2항”도
const JOINER = /(?:및|ㆍ|·|,|또는|와|과|부터|이나|에서|내지|제\s*\d+의\s*\d+\s*호|의\s*\d+(?:\s*항)?|까지(?:의\s*규정)?|[가-하]\s*목|\d+\)|본문|단서|전단|후단|각\s*[항호목]\s*외의\s*부분|각\s*[항호목]\s*(?:의\s*)?(?:\(|중)|\(|의)$/;
// 앞 인용에 이어진 위치인가 (사이 글)
//   “제4조제2항 단서 및 제3항”, “제86조제1항에서 제4항”, “제1항제2호 내지 제6호”, 쉼표를 빠뜨린 “제2호부터 제4호까지 제6호부터”도
const CHAINED_GAP = /^\s*(?:본문|단서|전단|후단)?\s*(?:까지(?:의\s*규정)?\s*)?(?:및|ㆍ|·|,|또는|와|과|부터|이나|에서|내지)\s*$|^\s*까지\s+$/;
// “제1항제1호의 9명 중에서”의 9는 가지번호가 아니라 사람 수 — “의”를 빈칸으로(길이는 그대로)
//   “제2호의 2배”, “제1호의 2분의 1”, “제2호의 1건당”처럼 번호를 띄우고 단위를 붙인 것도
const COUNT_AFTER = /(호)\s*의(?=\s*\d+\s*(?:명|인|개|가지)(?![가-힣]*호)|\s+\d+(?:배|분의|일|년|개월|회|건|대|퍼센트|%|세|시간|만|천))/g;
// 다른 자치법규를 고치는 글이 조문에 섞여 든 것(“제16조제2항제9호를 삭제하고, 같은 항 제6호부터 …”) — 그 번호는 이 자치법규 것이 아니다
//   조문 번호를 고치거나 지우는 글만 — “선서는 다음과 같이 한다”, “각각 제8조와 제9조에 따라”는 보통 조문이다
const AMENDING = /제\s*\d+\s*[조항호목][^.]{0,30}(?:을|를)\s*(?:삭제하고|(?:각각\s*)?다음과\s*같이\s*한다)|다음과\s*같이\s*(?:신설한다|개정한다)|(?:을|를)\s*각각\s*제\s*\d+\s*[조항호]|중\s*[“"][^”"]*[”"]\s*(?:을|를)\s*(?:각각\s*)?[“"][^”"]*[”"]\s*(?:으로|로)\s*(?:각각\s*)?(?:한다|하고|하며)/;
const ANY = new RegExp(String.raw`(?:같은|(?<![가-힣])동)\s*(?:조|항)\s*(?:${PART})|${ART}|${PART}`, 'g');

/**
 * 법령 인용의 표기 흠을 길이를 바꾸지 않고 바로잡은 글 (맞대기용 — 보여 주는 글은 원문 그대로)
 *   반각 낫표 ｢ ｣, 전각 괄호, 여는 낫표로 닫은 것, 따옴표로 감싼 법 이름, 약칭 괄호 앞뒤에 낀 군글자
 */
const tidy = (s) => String(s ?? '').replace(/[｢『]/g, '「').replace(/[｣』]/g, '」').replace(/（/g, '(').replace(/）/g, ')')
  .replace(/「([^「」]{2,80})「(?=\s*제\s*\d)/g, '「$1」')
  .replace(/[“"]([^“”"\n「」]{1,60}(?:법|법률|시행령|시행규칙|규정|조례|규칙))[”"](?=\s*\(\s*이하)/g, '「$1」')
  .replace(/(?<=」\s*)\((?=\s*\(\s*이하)/g, ' ')
  .replace(/(?<=」\s*\([^()]{0,60}\)\s*)[」”"’-](?=\s*제\s*\d)/g, ' ')
  .replace(/(?<=」\s*)[“"](?=\s*제\s*\d+\s*조)/g, ' ')
  // “(이하 “재난안전법”이라 한다) 제77제2항” — 조 글자가 빠진 법령 인용
  .replace(/(?<=」\s*(?:\([^()]{0,60}\)\s*)?)제\s*\d+\s*제\s*\d+\s*항(?:\s*제\s*\d+\s*호)?/g, blank);

/** 바깥 인용·따옴표·번호를 같은 길이 빈칸으로 가린 글 */
function maskSelf(text, external) {
  const orig = String(text ?? '');
  let t = maskExternal(orig, external).replace(COUNT_AFTER, (m, ho) => ho + ' '.repeat(m.length - ho.length)).replace(QUOTED, blank).replace(OUTSIDE, blank).replace(NOT_LOC, blank);
  // 바깥 인용에 이어진 위치도 가린다 — “법 제4조제1항제4호ㆍ제6호ㆍ제10호”, “법 제25조부터 제28조까지, 제29조”,
  // “「관광진흥법」 제2조제6호에 따른 관광지 또는 같은 조 제7호” (앞에서부터 차례로 — 가린 것에 또 이어진 것까지)
  // “이 조례 제12조” — maskExternal이 “조례”를 빈칸으로 두지만 바깥 인용이 아니다
  const own = orig.replace(/(?<![가-힣])[이본]\s*(?:조례|(?:시행)?규칙)/g, (m) => '이' + ' '.repeat(m.length - 1));
  for (const m of [...t.matchAll(ANY)]) {
    const same = /^[같동]/.test(m[0]) || /(?:같은|(?<![가-힣])동)\s*조\s*$/.test(t.slice(0, m.index));
    if (same ? sameArticleBase(orig, t, m.index, {}) === null : chainedToOutside(own, t, m.index)) t = t.slice(0, m.index) + blank(m[0]) + t.slice(m.index + m[0].length);
  }
  return t;
}

/** 인용 바로 앞이 (가려진) 바깥 인용에 “및·,·와” 따위로 이어진 것인가 — “법 제5조제1항 및 제2항”의 제2항은 법의 것 */
function chainedToOutside(orig, masked, i) {
  let j = i;
  for (;;) {
    while (j > 0 && /\s/.test(masked[j - 1])) {
      // 원문에는 글자가 있는데 가려진 자리 — 바깥 인용이 바로 앞에서 끝남
      if (!/\s/.test(orig[j - 1])) return true;
      j--;
    }
    const m = masked.slice(0, j).match(JOINER);
    if (!m) return false;
    j -= m[0].length;
  }
}

/** “같은 조 …”가 가리키는 조 — 같은 마디에서 앞서 인용한 가장 가까운 조(바깥 인용이면 null, 없으면 지금 위치 at) */
function sameArticleBase(orig, masked, i, at) {
  const before = [...orig.slice(0, i).matchAll(/제\s*(\d+)\s*조(?:\s*의\s*(\d+))?(?:\s*제\s*(\d+)\s*항)?/g)].pop();
  if (!before) return at;
  if (/^\s+$/.test(masked.slice(before.index, before.index + before[0].length))) return null;
  return { jo: +before[1], joSub: +(before[2] || 0), hang: +(before[3] || 0) };
}

const snippet = (text, at = 0, max = 150) => {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const from = Math.max(0, Math.min(at - 50, s.length - max));
  return (from > 0 ? '…' : '') + s.slice(from, from + max) + (from + max < s.length ? '…' : '');
};
const kindWord = (name) => (/규칙$/.test(name ?? '') ? '규칙' : '조례');
const eunNeun = (w) => (finalConsonant(w) ? '은' : '는');
const joLabelOf = (l) => `제${l.jo}조${l.joSub ? '의' + l.joSub : ''}`;

/** 항·호·목의 윗글 — 호면 그 항(조 본문), 목이면 호까지 이어 붙인 글 */
const leadOf = (units, u) => units.filter((x) => x !== u && x.loc.jo === u.loc.jo && (x.level === 'jo' || (x.level === 'hang' && x.loc.hang === u.loc.hang && u.level !== 'hang') || (x.level === 'ho' && u.level === 'mok' && x.loc.hang === u.loc.hang && x.loc.ho === u.loc.ho && (x.loc.hoSub || 0) === (u.loc.hoSub || 0)))).map((x) => x.text ?? '').join(' ');

/** 같은 문장(“다.”로 끊음)에서 i 앞에 있는 바깥 조 인용 — [{ jo, end }] */
function outsideBefore(orig, masked, i) {
  const from = Math.max(0, orig.lastIndexOf('다.', i - 1) + 2);
  const out = [];
  for (const m of orig.slice(from, i).matchAll(/제\s*(\d+)\s*조/g)) {
    const at = from + m.index;
    if (/^\s+$/.test(masked.slice(at, at + m[0].length))) out.push({ jo: +m[1], end: at + m[0].length });
  }
  return out;
}

// “제8조 삭제 <2020. 1. 1.>”처럼 날짜만 꺾쇠로 붙은 삭제 조도 삭제로 (구조화는 “<개정 …>”만 지운다)
const isDeleted = (a) => a.deleted || (a.units.length === 1 && /^삭\s*제\.?\s*(?:[<[(＜][^>\])＞]*[>\])＞]\s*)*$/.test(a.units[0].text ?? ''));

/**
 * 자치법규 하나의 조문 지도 — 조마다 삭제 여부, 읽어 낸 단위 열쇠, 원문에 보이는 항(원문자)·호 번호
 * (항·호 나누기가 원문 표기 때문에 빗나갔는지 볼 때 — “별표 12. 문장”처럼 번호가 앞 글에 붙은 원문)
 */
export function docIndex(ord, st = structureOrdinance(ord)) {
  const arts = new Map();
  st.articles.forEach((a, i) => {
    const raw = String(ord.articles?.[i]?.text ?? '').replace(/(?<=\d)．/g, '.').replace(/[ⓛ➀-➉]/g, (c) => (c === 'ⓛ' ? '①' : CIRCLED[c.codePointAt(0) - 0x2780]));
    const k = `${a.jo}-${a.joSub || 0}`, was = arts.get(k);
    const now = {
      deleted: isDeleted(a),
      keys: new Set(a.units.map((u) => u.key)),
      hangs: a.units.filter((u) => u.level === 'hang').length,
      hos: a.units.filter((u) => u.level === 'ho').map((u) => u.loc.hang || 0),
      rawHang: new Set([...raw].filter((c) => CIRCLED.includes(c)).map((c) => CIRCLED.indexOf(c) + 1)),
      // 앞 글에 붙은 번호(“별표 12.”의 2, “100분의 1002.”의 2)도 세도록 끝자리부터 잘라 둔다
      //   항마다 따로 모은다 — 제1항의 “3.”이 제2항에 없는 제3호를 있는 것으로 보이게 하지 않게. 날짜(“2027. 3. 31.”)의 숫자는 뺀다
      rawHo: new Set(raw.replace(/\d{4}\s*\.\s*\d{1,2}\s*\.(?:\s*\d{1,2}\s*\.)?/g, blank).split(/(?=[①-⑳])/).flatMap((seg) => {
        const h = Math.max(0, CIRCLED.indexOf(seg[0]) + 1);
        return [...seg.matchAll(/(\d+)(의\d+)?\.(?!\d)/g)].flatMap((m) => [...m[1]].map((_, i) => `${h}|${m[1].slice(i).replace(/^0+(?=\d)/, '')}${m[2] ?? ''}`));
      })),
    };
    // 같은 번호의 조가 둘로 온 것 — 옮긴 내력(“제11조 에서 이동”)이나 딸려 온 개정문이 조처럼 읽힌 원문. 뒤엣것이 앞 조를 덮지 않게 모은다
    if (was && !was.deleted && !now.deleted) arts.set(k, { deleted: false, keys: new Set([...was.keys, ...now.keys]), hangs: Math.max(was.hangs, now.hangs), hos: was.hos.length >= now.hos.length ? was.hos : now.hos, rawHang: new Set([...was.rawHang, ...now.rawHang]), rawHo: new Set([...was.rawHo, ...now.rawHo]) });
    else if (!was || was.deleted) arts.set(k, now);
  });
  // 법제처 원문이 다음 조를 앞 조 끝에 붙여 보낸 것 — “…과장이 된다.제9조(위원의 제척·기피·회피) ① …”(충북 주거 기본 조례 제8조).
  // 바로 다음 번호이고 그 조가 따로 없으며 제목 괄호 뒤가 조사ㆍ이음말이 아닐 때만(“제9조(제척)에 따라”는 인용). 조는 있는 것이니 “없는 조”라 하지 않는다(항·호는 나뉘지 않아 보지 않음)
  st.articles.forEach((a, i) => {
    if (a.joSub) return;
    let next = a.jo + 1;
    for (const m of String(ord.articles?.[i]?.text ?? '').matchAll(/(?:다\.\s*|[\s<>)\]〕ㆍ·\u200b])제\s*(\d+)\s*조\s*\((?:[^()]|\([^()]*\)){2,40}\)(?!\s*(?:(?:에|의|을|를|와|과|으?로)(?=\s|제|규정|따|$)|및|또는|부터|까지|제\s*\d+\s*[항호]|[,ㆍ·]|(?:은|는|가)\s|이\s(?!조례|규칙)))/g)) {
      if (+m[1] === next && !arts.has(`${next}-0`)) arts.set(`${next++}-0`, { merged: true });
    }
  });
  return { name: ord.name, mst: ord.mst, link: ord.link, arts };
}

/**
 * 가리킨 곳 loc이 doc에 있는지 — 없으면 { level: 'jo'|'deleted'|'hang'|'ho', reason }, 있거나 나누기가 빗나간 것이면 null
 * where: 이유 문장에서 그 자치법규를 부르는 말 (“이 조례”, “「…」”)
 */
function judge(doc, loc, where) {
  const art = doc.arts.get(`${loc.jo}-${loc.joSub || 0}`);
  const jl = joLabelOf(loc);
  if (!art) return { level: 'jo', reason: `${jl}${iGa(jl)} ${where}에 없습니다` };
  if (art.merged) return null;
  if (art.deleted) return { level: 'deleted', reason: `${where}의 ${jl}${eunNeun(jl)} “삭제”된 조입니다` };
  const key = (l) => locKey({ ...l, doc: null });
  if (loc.hang && !art.keys.has(key({ ...loc, ho: 0, hoSub: 0, mok: 0 }))) {
    if (art.hangs && art.rawHang.has(loc.hang)) return null; // 원문에는 그 항이 있다 — 나누기가 빗나간 것
    // ①만 빠뜨리고 ②부터 적은 조 — 인용이 아니라 번호가 빠진 것이 문제다
    if (loc.hang === 1 && art.keys.has(key({ ...loc, hang: 2, ho: 0, hoSub: 0, mok: 0 }))) return { level: 'hang', reason: `${jl}에 ①이 빠진 채 ②부터 적혀 있습니다(첫 글이 제1항으로 보임)` };
    return { level: 'hang', reason: art.hangs ? `${jl}에는 항이 ${art.hangs}개뿐입니다` : `${jl}${eunNeun(jl)} 항으로 나뉘어 있지 않습니다${art.hos.length ? '(호로만 되어 있음)' : ''}` };
  }
  if (loc.ho && !art.keys.has(key({ ...loc, mok: 0 }))) {
    const n = art.hos.filter((h) => h === (loc.hang || 0)).length;
    if (n && art.rawHo.has(`${loc.hang || 0}|${loc.ho}${loc.hoSub ? '의' + loc.hoSub : ''}`)) return null;
    const parent = key({ ...loc, ho: 0, hoSub: 0, mok: 0 });
    return { level: 'ho', reason: !art.hos.length ? `${jl}에는 호가 없습니다` : !loc.hang && art.hangs ?`${jl}${eunNeun(jl)} 항으로 나뉘어 있어 호를 가리킬 때는 항까지 적어야 합니다`
      : n ? `${parent}에는 ${loc.hoSub ? `그런 가지번호 호가 없습니다(호 ${n}개)` : `호가 ${n}개뿐입니다`}` : `${parent}${eunNeun(parent)} 호로 나뉘어 있지 않습니다` };
  }
  return null;
}

/**
 * 준용한 다른 법령의 조인가 — 이 자치법규에 없는 번호일 때만 묻는다
 *   여비 조례 제6조 “「공무원 여비 규정」을 준용한다. 이 경우 다음 각 호와 같다” 아래 “2. 제17조ㆍ제22조 중 “소속장관”은 각각 “군수”로 본다”, “6. 제27조는 준용하지 아니한다”
 * lead: 그 호·목의 윗글(항·조 본문), before·after: 같은 글의 앞·뒤
 */
//   “「공무원 여비 규정」을 적용한다(에 따른다). 이 경우 다음 각 호와 같이 한다”도
const APPLIES = /(?:「[^「」]+」|[가-힣]+(?:(?<!(?<![예소])방)법|법률|령|규정))[^「」.]{0,60}?준용|「[^「」]+」[^「」.]{0,30}?(?:적용한다|따른다|따르되|정하는\s*바)[^「」]{0,80}다음\s*각\s*[호목]/;
function ofAppliedLaw(lead, before, after) {
  if (APPLIES.test(lead)) return true;
  // 앞 문장에서 준용하고 “이 경우 제3조의2 중 “시장”은 “구청장”으로 본다”
  if (/(?:「[^「」]+」|(?<![가-힣])시\s*조례)[^「」]{0,80}?준용[^.]*\.\s*이\s*경우[^.]*$/.test(before)) return true;
  // “제27조는 준용하지 아니한다” — 자기 조문은 준용하고 말고 할 것이 없다
  //   “적용하지 아니한다”는 자기 조문에도 쓰므로 앞이나 윗글에 다른 법령이 있을 때만
  const not = after.match(/^(?:\s*(?:및|ㆍ|·|,|와|과)\s*제[\d\s조항호의]+)*\s*(?:의\s*규정)?(?:은|는)+\s*(준용|적용)하지\s*(?:아니|않)/)?.[1];
  if (not === '준용' || (not && /[」]|준용/.test(lead + before))) return true;
  // 바꿔 읽는 글(“위원 중 “위촉위원”으로 한다”는 아니다)인데 무엇을 준용하는지는 윗글에 없는 것
  return /^[^.“”"「」]{0,80}중\s*(?:각각\s*)?(?![“"「‘'][^“”"「」‘’']{1,40}[”"」’'](?!\s*(?:은|는|을|를|과|와|및|ㆍ|·|,))[^.“”"「」‘’']{0,40}로\s*한다)[“"「‘'][^.]{0,200}?(?:으로|로)\s*(?:각각\s*)?(?:본다|한다|하고|하며|보고)/.test(after);
}

/**
 * 한 자치법규 안의 인용 점검
 * @param ord getOrdinance 결과 { name, articles: [{ label, title, text }] }
 * @param doc docIndex(ord) — 없으면 만든다
 * @param st structureOrdinance(ord) — 이미 구조화했으면 넘긴다 (건강검진이 자치법규마다 두 번 구조화하지 않게)
 * @returns [{ where, title, text, cite, target, verdict: 'sure'|'check', reason, kind: 'self' }]
 */
export function selfRefsOf(ord, doc = null, st = structureOrdinance(ord)) {
  doc ??= docIndex(ord, st);
  const external = externalCite(lawAbbrs(tidy((ord.articles ?? []).map((a) => a.text).join('\n'))));
  const out = [];
  for (const [ai, a] of st.articles.entries()) {
    if (isDeleted(a)) continue;
    for (const u of a.units) {
      const shown = String(u.text ?? ''), orig = tidy(shown);
      if (!/제\s*\d+\s*[조항호]/.test(orig) || AMENDING.test(orig)) continue;
      // “제4조 ~제22조 (1997.11.28. 규칙제815호)” — 지운 조를 한 줄로 묶어 적은 글
      if (u.level === 'jo' && /^\s*[~∼～\-－–]\s*제\s*\d+\s*조/.test(orig)) continue;
      const masked = maskSelf(orig, external);
      let prev = null; // 앞 인용 { end, loc }
      for (const c of internalCites(masked, u.loc, { hoHere: hoUnder(a.units, u.loc) })) {
        if (c.inRange) continue; // “제33조부터 제44조까지” 사이 — 삭제된 조가 끼어 있어도 범위는 그대로 맞다
        const before = masked.slice(0, c.index);
        const rel = c.text.replace(/^같은\s*[조항]\s*/, '');
        const relative = /^제\s*\d+\s*[항호]/.test(c.text);
        const hangCite = /^제\s*\d+\s*항/.test(rel);
        const chained = relative && prev && CHAINED_GAP.test(masked.slice(prev.end, c.index)); // 앞 인용에 이어진 것
        let loc = c.loc;
        const paren = before.match(/제\s*(\d+)\s*조(?:\s*의\s*(\d+))?(?:\s*제\s*(\d+)\s*항)?\s*(?:각\s*[항호]\s*(?:의\s*[가-힣]+\s*)?)?\([^()]*$/); // “제6조 각 호(제5호는 제외한다)”도
        if (/^같은\s*조/.test(c.text) || /(?:같은|(?<![가-힣])동)\s*조\s*$/.test(before)) {
          // “같은 조 제3항”, “같은 조 제7호” — 앞서 인용한 가장 가까운 조
          const base = sameArticleBase(orig, masked, c.index, null);
          if (base) loc = { ...loc, jo: base.jo, joSub: base.joSub, ...(hangCite ? {} : { hang: base.hang }) };
        } else if (/^같은\s*항/.test(c.text) || /(?:같은|(?<![가-힣])동|동\s*조\s*동)\s*항\s*$/.test(before)) {
          // “제2항에도 불구하고 같은 항 제3호” — 앞서 인용한 가장 가까운 항
          const h = [...orig.slice(0, c.index).matchAll(/(?:제\s*(\d+)\s*조(?:\s*의\s*(\d+))?\s*)?제\s*(\d+)\s*항/g)].pop();
          if (h) loc = { ...loc, ...(h[1] ? { jo: +h[1], joSub: +(h[2] || 0) } : {}), hang: +h[3] };
        } else if (relative && !hangCite && loc.hang > 1 && /(?<![가-힣])전\s*항\s*(?:의\s*)?$/.test(before)) {
          loc = { ...loc, hang: loc.hang - 1 }; // “전항 제3호”
        } else if (hangCite && relative && /(?<![가-힣])전\s*조\s*$/.test(before) && ai > 0) {
          loc = { ...loc, jo: st.articles[ai - 1].jo, joSub: st.articles[ai - 1].joSub || 0 }; // “전조 제3항”
        } else if (relative && paren) {
          // “제35조(제2호부터 제4호까지에 한한다)” — 괄호 앞 조의 항·호
          loc = { ...loc, jo: +paren[1], joSub: +(paren[2] || 0), ...(hangCite ? {} : { hang: +(paren[3] || 0) }) };
        } else if (chained) {
          // “제3조제2항부터 제4항까지 및 제6항” — 앞 인용의 조(·항)에 이어짐
          loc = { ...loc, jo: prev.loc.jo, joSub: prev.loc.joSub, ...(hangCite ? {} : { hang: prev.loc.hang }) };
        }
        // “제1항에도 불구하고 제5호부터 제7호까지”, “제1항 각 호의 경우 제2호나 제3호” — 이 항에는 호가 없고 앞에 적은 항에 그 호가 있으면 그 항의 호
        if (relative && !hangCite && loc.jo === u.loc.jo && !hoUnder(a.units, loc)) {
          const up = [...before.matchAll(/제\s*(\d+)\s*항/g)].reverse().map((h) => ({ ...loc, hang: +h[1] })).find((l) => !judge(doc, l, ''));
          if (up) loc = up;
        }
        const afterJo = chained && hangCite && !prev.loc.hang; // 앞 인용이 조만 적었는데 “및 제1항”이 이어진 것
        prev = { end: c.index + c.len, loc };
        // “제3조의 119시민수상구조대”처럼 “의” 뒤를 띄어 쓴 것은 가지번호가 아닐 수 있다 — 본조가 있으면 본조로
        if (loc.joSub && !doc.arts.has(`${loc.jo}-${loc.joSub}`) && /조\s*의\s+\d/.test(c.text) && doc.arts.has(`${loc.jo}-0`)) loc = { ...loc, joSub: 0, hang: 0, ho: 0, hoSub: 0, mok: 0 };
        const j = judge(doc, loc, `이 ${kindWord(ord.name)}`);
        if (!j) continue;
        // “제6조 및 제1항의 규정에 의거” — 앞 인용이 조만 적었고 그 조에 그 항이 없으면 이 조의 제1항이다(충북 농업인회관 조례 제7조②, 2026. 12. 25.)
        if (afterJo && j.level !== 'jo' && !judge(doc, { ...loc, jo: u.loc.jo, joSub: u.loc.joSub || 0 }, '')) continue;
        // “제42조를 준용한다. 이 경우 제1항제4호의 “제37조”는 …로 본다” — 준용한 자기 조의 항ㆍ호(충북 문화유산 조례 제71조③)
        const lent = relative && before.match(/제\s*(\d+)\s*조(?:\s*의\s*(\d+))?(?:의\s*규정)?(?:을|를)\s*준용[^.]*\.\s*이\s*경우[^.]*$/);
        if (lent && !judge(doc, { ...loc, jo: +lent[1], joSub: +(lent[2] || 0) }, '')) continue;
        const outside = outsideBefore(orig, masked, c.index);
        let verdict = 'check', reason = j.reason;
        if (j.level === 'jo' || j.level === 'deleted') {
          const after = orig.slice(c.index + c.len);
          // “제8조부터 제11조 삭제”, “~제13조 삭제” — 지운 조를 한 줄로 묶어 적은 글
          if (orig.length < 40 && /^\s*(?:까지\s*)?삭\s*제/.test(after)) continue;
          if (j.level === 'jo' && ofAppliedLaw(leadOf(a.units, u), before, after)) continue;
          // 범위의 끝 조가 삭제된 것 — 범위는 그대로 맞다
          if (j.level === 'deleted' && (/부터\s*$/.test(before) || /^\s*부터/.test(masked.slice(c.index + c.len)))) continue;
          // 같은 문장 앞에 법령 조문을 인용했으면 그 법령의 조문을 이어 가리킨 것일 수 있다
          //   없는 번호면(“법 제35조에 따른 열람, 제36조에 따른 정정”) 그 법령의 것으로 보고 빼고, 삭제된 조면 확인으로 낮춘다
          if (outside.length && j.level === 'jo') continue;
          if (outside.length) reason += ' — 같은 문장 앞에 인용한 법령의 조문을 가리킨 것일 수도 있습니다';
          // “「공무원여비규정」에 따라 센터장은 제3조, 연구원은 제30조에 따른다” — 조 없이 부른 법령의 조문일 수 있어 확인으로
          else if (/「[^「」]+」(?:에|의\s*규정에)\s*(?:따라|의하여|의해)(?:(?!다\.)[^「」])*$/.test(orig.slice(0, c.index))) reason += ' — 같은 문장 앞에 적은 법령의 조문을 가리킨 것일 수도 있습니다';
          else verdict = 'sure';
        } else {
          // “영 별표 1의 제2호의 공동주택과 제19호에 따른 시설” — 앞에 적은 별표의 호를 이어 부른 것
          //   바로 이어 적은 것만(“…과/및/, 제19호”) — “별표 1의2 제2호에 따른 기준을 회피하려는 경우에도 제7호부터”의 제7호는 이 조의 호다
          const joined = /(?:과|와|및|[ㆍ,]|또는|부터)\s*$/.test(orig.slice(Math.max(0, c.index - 40), c.index).replace(/제\s*\d+\s*호(?:의\s*\d+)?\s*부터\s*$/, '')); // “제7호부터 제9호까지”는 앞 끝(제7호)이 이어진 것인지로 본다
          if (relative && !hangCite && joined) {
            const at = orig.lastIndexOf('별표', c.index), run = at < 0 ? '' : orig.slice(at, c.index);
            if (/^별표\s*\d+[^.]*?제\s*\d+\s*호/.test(run) && !run.includes('다.')) continue;
            // “영 제15조제5항제2호의 … 및 제4호에 따른 견본주택” — 앞에 적은 법령 호에 이어 부른 것
            if (j.level === 'ho' && outside.some((x) => { const mid = orig.slice(Math.max(0, x.end - 12), c.index); return mid.length < 120 && /제\s*\d+\s*호/.test(mid) && !mid.includes('다.'); })) continue;
          }
          // “영 제15조제5항에 따른 가설건축물(제4호는 제외한다)” — 괄호 앞에 적은 법령 조문의 호
          if (relative && !hangCite && outside.some((x) => /^(?:\s*제\s*\d+\s*항)?[^().]{0,40}\([^()]*$/.test(orig.slice(x.end, c.index)))) continue;
          // 같은 번호의 법령 조를 앞에서 인용했으면(“「…법」 제2조제1호의 전통시장, 제2조제2호의2의 골목형상점가”) 이어 가리킨 것
          if (outside.some((x) => x.jo === loc.jo)) continue;
          // “○○법 제43조제1항에 의해 준용되는 제20조제1항제4호” — 그 법의 조
          if (outside.length && /준용(?:되는|하는)\s*$/.test(before)) continue;
          // “법 제15조제2항 각 호의 경우. 다만, 제4호를 제외한다” — 바깥 조문의 각 호·항을 이어 가리킨 것
          if (relative && outside.some((x) => /^\s*(?:의\s*\d+)?(?:\s*제\s*\d+\s*[항호])*\s*각\s*[항호]/.test(orig.slice(x.end)))) continue;
        }
        // “「국민기초생활 보장법」 제2조제2호의 수급자 또는 제10호에 따른 차상위계층” — 앞 법령의 호를 이어 부른 것일 수 있다고 밝힌다
        if (j.level === 'ho' && relative && !hangCite && !chained && outside.length) reason += ' — 같은 문장 앞에 인용한 법령의 항·호를 가리킨 것일 수도 있습니다';
        out.push({ kind: 'self', where: u.key, title: a.title || '', text: snippet(`${u.lead ? u.lead + ' ' : ''}${shown}`, c.index + (u.lead ? u.lead.length + 1 : 0)), cite: c.text, target: locKey(loc), verdict, reason });
      }
    }
  }
  return merge(out);
}

/**
 * 다른 우리 자치법규를 가리킨 곳 — 「대전광역시 ○○ 조례」 제N조, 시행규칙의 “조례 제N조”(약칭) — 그 자치법규 현행 본문에 있는지
 * @param cites 이 자치법규의 citedLaws 결과
 * @param docs nameKey → docIndex (우리 기관 자치법규 전부)
 */
export function crossRefsOf(meta, cites, docs, nameKey) {
  const out = [];
  for (const c of cites ?? []) {
    const doc = docs.get(nameKey(c.name));
    if (!doc || doc.mst === meta.mst) continue;
    const ranged = (c.locs ?? []).some((l) => l.inRange);
    for (const l of c.locs ?? []) {
      if (l.annex || l.inRange || !l.jo) continue;
      const loc = { ...l, doc: null, mok: 0 };
      const j = judge(doc, loc, `「${doc.name}」`);
      if (!j || (j.level === 'deleted' && ranged)) continue;
      out.push({ kind: 'other', where: c.article.label, title: c.article.title || '', text: snippet(c.context, 0, 200), cite: `「${doc.name}」 ${locKey(loc)}`,
        target: `「${doc.name}」 ${locKey(loc)}`, targetLink: doc.link, verdict: j.level === 'jo' || j.level === 'deleted' ? 'sure' : 'check', reason: j.reason });
    }
  }
  return merge(out);
}

/**
 * 지방자치법과 부딪치는 벌칙 — 과태료 상한 1천만원(제34조), 법률 위임 없는 벌금·징역(제28조 단서). 모두 확인할 것으로
 * (다른 법률이 따로 정한 과태료·벌칙을 옮겨 적은 것일 수 있어 사람이 본다)
 * 과태료가 1천만원을 넘는데 조례 어디에도 지방자치법·질서위반행위규제법 말고 다른 법률·시행령을 인용하지 않았으면 ‘고칠 것’ —
 * 「지방자치법」 제34조제1항 “조례로써 1천만원 이하의 과태료를 정할 수 있다”는 문언이 뚜렷하고, 더 높은 금액을 맡긴 다른 법률이 보이지 않는다
 * (별표 과태료의 같은 판정 byeolpyo-scan.js annexFineItems와 같은 기준, 정답지 p-01·p-07). 다른 법률을 하나라도 인용했으면 그대로 확인
 */
export function penaltyRefsOf(ord) {
  const out = [];
  let otherLaw = null;
  const hasOtherLaw = () => {
    if (otherLaw === null) {
      try {
        otherLaw = citedLaws(ord).some((c) => c.display && !/^(?:지방자치법|질서위반행위규제법)(?:시행령)?$/.test(c.display.replace(/\s/g, '')) && !/(조례|규칙)$/.test(c.display));
      } catch { otherLaw = true; } // 못 읽으면 확인 그대로
    }
    return otherLaw;
  };
  for (const a of ord.articles ?? []) {
    const text = String(a.text ?? '');
    if (/과태료/.test(`${a.title ?? ''} ${text}`)) {
      const won = fineWon(text);
      if (won > 10_000_000) {
        const sure = !hasOtherLaw();
        out.push({ kind: 'fine', where: a.label, title: a.title || '', text: snippet(text, text.indexOf('과태료')), cite: `과태료 ${won.toLocaleString()}원`, target: '지방자치법 제34조', verdict: sure ? 'sure' : 'check',
          reason: sure
            ? '조례로 정하는 과태료는 1천만원 이하여야 합니다(지방자치법 제34조제1항: “조례로써 1천만원 이하의 과태료를 정할 수 있다”) — 이 조례는 더 높은 금액을 맡긴 다른 법률을 인용하지 않았습니다. 1천만원 이하로 고치세요'
            : `조례로 정하는 과태료는 1천만원 이하여야 합니다(지방자치법 제34조) — 다른 법률이 따로 정한 과태료를 옮겨 적은 것인지 확인하세요` });
      }
    }
    // 형벌을 정한 문장(“…에 처한다”) — 그 조에 법률 인용이 하나도 없으면 위임 근거가 보이지 않는다
    const m = text.match(/[^.]{0,60}(?:징역|금고|벌금)[^.]{0,40}?에\s*처한다/);
    if (m && !/「[^」]+」|(?<![가-힣])(?:법|영)\s*제\s*\d+\s*조/.test(text)) out.push({ kind: 'penal', where: a.label, title: a.title || '', text: snippet(m[0]), cite: '벌금·징역', target: '지방자치법 제28조', verdict: 'check',
      reason: '벌금·징역 같은 형벌은 법률이 맡긴 경우에만 조례로 정할 수 있습니다(지방자치법 제28조) — 근거 법률을 확인하세요' });
  }
  return out;
}

// 같은 문장에서 같은 까닭으로 걸린 곳은 한 줄로 (“제2조제1호ㆍ제4호ㆍ제7호”)
/**
 * 한 항 안에서 호 번호가 빠지거나 겹친 곳 — [{ n, twice, i }] (i: 원문에서의 자리)
 * “각 호” 뒤에서 앞 번호보다 크거나 같은 번호만 차례로 잇는다. 빠진 것은 그 번호가 이 항 어디에도 없을 때만
 * (“2. 10억원”, “별표 12. …”처럼 숫자에 붙은 번호도 있는 것으로 본다). 가지번호(“2의2.”), 날짜, 덧붙인 괄호 주석은 보지 않는다(2026. 12. 27.)
 */
function hoGaps(text) {
  const raw = text.replace(/\d{4}\s*\.\s*\d{1,2}\s*\.(?:\s*\d{1,2}\s*\.?)?/g, blank).replace(/[<[(＜][^<>[\]()＜＞]*\d{4}[^<>[\]()＜＞]*[>\])＞]/g, blank);
  const out = [];
  let base = 0;
  for (const seg of raw.split(/(?=[①-⑳])/)) {
    const from = seg.search(/각\s*호/), at = base;
    base += seg.length;
    if (from < 0) continue;
    const t = seg.slice(from), chain = [];
    for (const m of t.matchAll(/(?<![\d제~∼]|\d\.|\d\s*의\s*)(\d{1,2})\.(?!\d)/g)) {
      const n = +m[1], last = chain.at(-1)?.n;
      if (last === undefined ? n <= 2 : n >= last && n <= last + 3) chain.push({ n, i: at + from + m.index });
    }
    if (chain.length < 2) continue;
    chain.forEach((x, k) => { if (k && chain[k - 1].n === x.n) out.push({ ...x, twice: true }); });
    for (let n = 1; n < chain.at(-1).n; n++) {
      if (!chain.some((x) => x.n === n) && !new RegExp(`${n}(?:\\s*의\\s*\\d+)?\\s*[.．,)]`).test(seg)) out.push({ n, i: chain.find((x) => x.n > n).i });
    }
  }
  return out;
}

/**
 * 항 번호가 빠지거나(①ㆍ③) 겹친(⑥ㆍ⑥) 조 — 원문에 적힌 원문자만 세고, 항으로 나눈 결과는 쓰지 않는다(2026. 12. 27.)
 * “② ③ 시장은 …”처럼 글 없이 번호만 남은 것은 지운 항의 자리로 본다. 따옴표ㆍ낫표 안의 항, 이어 붙은 다음 조(“…한다.제9조(위원의 제척) ① …”)는 보지 않는다
 * “첫 글 / ② 삭제”처럼 뒤 항이 모두 삭제된 것은 하나 남은 글에 ①을 붙이지 않은 것이라 뺀다
 */
export function numberGapsOf(ord, doc) {
  const out = [];
  for (const a of ord.articles ?? []) {
    const jo = String(a.label ?? '').match(/제\s*(\d+)\s*조(?:\s*의\s*(\d+))?/);
    if (jo && doc.arts.get(`${+jo[1] + 1}-0`)?.merged) continue;
    const raw = String(a.text ?? '').replace(/ⓛ/g, '①').replace(/[➀-➉]/g, (c) => CIRCLED[c.codePointAt(0) - 0x2780]).replace(/[“「]\s*[①-⑳][^”」]{0,80}[”」]/g, blank);
    if (AMENDING.test(raw)) continue;
    const at = [...raw.matchAll(/[①-⑳]/g)].map((m) => ({ n: CIRCLED.indexOf(m[0]) + 1, i: m.index, gone: /^\s*(?:삭\s*제|[①-⑳]|$)/.test(raw.slice(m.index + 1)) }));
    const hos = hoGaps(raw);
    if (hos.length) {
      const list = (xs) => [...new Set(xs.map((x) => `${x.n}.`))].join(' ');
      const lost = hos.filter((x) => !x.twice), dup = hos.filter((x) => x.twice);
      out.push({ kind: 'number', where: a.label, title: a.title || '', text: snippet(String(a.text ?? ''), hos[0].i), cite: '호 번호', target: a.label, verdict: 'check',
        reason: [lost.length && `“${list(lost)}” 호 번호가 없습니다`, dup.length && `“${list(dup)}” 호 번호가 두 번 나옵니다`].filter(Boolean).join(', ') });
    }
    // 글 가운데에서 항을 부른 것(“①의 경우”, “제①항”)이 있는 조는 번호를 셀 수 없다
    if (!at.length || /(?<!삭\s*)제\s*[①-⑳]|[①-⑳]\s*(?:항|의\s|에\s*따|및|,|부터|까지)/.test(raw)) continue;
    const nums = at.map((x) => x.n), max = Math.max(...nums);
    const miss = Array.from({ length: max }, (_, k) => k + 1).filter((k) => !nums.includes(k));
    const twice = [...new Set(nums.filter((k, i) => nums.indexOf(k) !== i))];
    if (miss.length === 1 && miss[0] === 1 && at.every((x) => x.gone)) continue;
    if (!miss.length && !twice.length) continue;
    const mark = (ks) => ks.map((k) => CIRCLED[k - 1]).join('·');
    const first = miss.length ? at.find((x) => x.n > miss[0]) : at.filter((x) => x.n === twice[0])[1];
    out.push({ kind: 'number', where: a.label, title: a.title || '', text: snippet(String(a.text ?? ''), first.i), cite: '항 번호', target: a.label, verdict: 'check',
      reason: [miss.length && `${mark(miss)} 번호가 없습니다`, twice.length && `${mark(twice)} 번호가 두 번 나옵니다`].filter(Boolean).join(', ') });
  }
  return out;
}

function merge(items) {
  const by = new Map();
  for (const x of items) {
    const k = [x.kind, x.where, x.verdict, x.reason].join('|');
    const y = by.get(k);
    if (!y) by.set(k, { ...x, targets: [x.target] });
    else if (!y.targets.includes(x.target)) y.targets.push(x.target);
  }
  return [...by.values()].map(({ targets, ...x }) => ({ ...x, target: targets.join(', ') }));
}

const RANK = { sure: 0, check: 1 };
/** 자치법규별 묶음 — [{ ordinance: meta, items }] (걸린 것이 없으면 빈 배열) */
function selfRefGroup(meta, items) {
  return items.length ? [{ ordinance: meta, items: [...items].sort((a, b) => RANK[a.verdict] - RANK[b.verdict]) }] : [];
}

/** 모두 몇 곳인지 — r.selfRefs = [{ ordinance, items }] */
export const selfRefCount = (groups = []) => (groups ?? []).reduce((n, g) => n + g.items.length, 0);

const nameKey = (n) => compact(n).replace(/[ㆍ·•․「」]/g, '');
/**
 * 건강검진(runCheckup)용 — 자치법규를 읽을 때마다 add, 다 읽은 뒤 groups(모은 인용)로 자치법규별 묶음
 * (다른 자치법규를 가리킨 곳은 우리 자치법규를 모두 읽어야 맞댈 수 있어 끝에 한꺼번에 본다)
 * 이 묶음에서 난 오류는 검진의 다른 결과에 번지지 않게 삼킨다
 */
export function selfRefCollector() {
  const docs = new Map(), seen = [];
  return {
    add(ord, meta) {
      try {
        const st = structureOrdinance(ord); // 한 번만 구조화해 조문 지도와 인용 점검이 함께 쓴다
        const doc = docIndex(ord, st);
        docs.set(nameKey(ord.name), doc);
        seen.push({ meta, items: [...selfRefsOf(ord, doc, st), ...numberGapsOf(ord, doc), ...penaltyRefsOf(ord)] });
      } catch { /* 참고 묶음 — 건너뜀 */ }
    },
    /** @param cites runCheckup이 모은 [{ ord: meta, c }] */
    groups(cites = []) {
      const by = new Map();
      for (const x of cites) {
        if (!/(?:조례|규칙)$/.test(x.c?.name ?? '')) continue;
        const list = by.get(x.ord.mst);
        if (list) list.push(x.c); else by.set(x.ord.mst, [x.c]); // 같은 열쇠에 쌓을 때마다 배열을 새로 만들지 않게
      }
      return seen.flatMap(({ meta, items }) => {
        let cross = [];
        try { cross = crossRefsOf(meta, by.get(meta.mst), docs, nameKey); } catch { /* 건너뜀 */ }
        return selfRefGroup(meta, [...items, ...cross]);
      }).sort((a, b) => a.ordinance.name.localeCompare(b.ordinance.name, 'ko'));
    },
  };
}
