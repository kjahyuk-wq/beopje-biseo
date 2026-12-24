/**
 * 위임조례 만들기 도우미 — 상위법이 조례에 맡긴 사항 뽑기와 갈래(설계: ideas/위임조례도우미_설계.md 2장)
 *
 * 두 그물을 함께 쓴다. 건강검진 함수는 불러다 쓰기만 하고 고치지 않는다(위임 공백 수가 바뀌면 안 됨).
 *   넓은 그물: delegationSourcesOf(law).index(src/checkup/rights.js) — 조례 위임 줄을 한 줄씩
 *   촘촘한 그물: delegations(law, home)(src/checkup/index.js) — “조례로 정한다”꼴의 단계·조건 판정
 *   덧그물: 넓은 그물에도 없는 “조례” 줄(“조례로 용도를 정하여”, “법령이나 조례에 따라”)까지 줄마다 훑는다 — 놓침 금지
 * 어느 쪽에서도 문장을 버리지 않는다. 우리 몫이 아닌 것과 맡긴 것이 아닌 것은 갈래를 달아 접어 보인다.
 *
 * 갈래(kind)
 *   must    꼭 담을 것          길라잡이 9쪽(필수적 조례), 14쪽(법제처 2014. 1. 15. 회신 13-0413 의견제시 사례)
 *   cond    해당하면 담을 것    길라잡이 221쪽. 나머지 위임(“규정한 사항 외에 …”)을 여기 두는 것은 우리 판단
 *   may     정할 수 있는 것     길라잡이 9쪽(임의적 조례), 32쪽. 호 안 문구·대체 가능 문구는 우리 판단
 *   named   다른 조례에서 정할 것(“건축조례로 정하는”) — 우리 판단(위임사항 확인의 namedOrdinance와 같은 판단)
 *   notOurs 우리 기관 몫이 아닌 것으로 보임 — 법령 문언(위임 단계)
 *   ref     맡긴 것으로 보지 않은 문장(“법령이나 조례에 따라”) — 우리 판단
 */
import { eulReul } from '../ordinance/josa.js';
import { delegations } from '../checkup/index.js';
import { delegationSourcesOf } from '../checkup/rights.js';

export const KINDS = {
  must: '꼭 담을 것', cond: '해당하면 담을 것', may: '정할 수 있는 것',
  named: '다른 조례에서 정할 것', notOurs: '우리 기관 몫이 아닌 것으로 보임', ref: '맡긴 것으로 보지 않은 문장',
};
export const COUNTED = new Set(['must', 'cond', 'may']);

const BASIS = {
  must: '길라잡이 9쪽(필수적 조례), 14쪽(법제처 2014. 1. 15. 회신 13-0413 의견제시 사례)',
  mustDuty: '우리 판단(조례가 없으면 그 일의 내용이 정해지지 않음). 의무 안내는 지방자치법 제28조제1항 단서, 길라잡이 53쪽',
  mustFollow: '우리 판단(조례가 없으면 그 일의 내용이 정해지지 않음)',
  cond: '길라잡이 221쪽(법령이 제도를 둘 수 있다고 한 경우)',
  residual: '우리 판단(나머지 위임 — 법령이 핵심을 이미 정함)',
  may: '길라잡이 9쪽(임의적 조례), 32쪽',
  mayOurs: '우리 판단(길라잡이 32쪽을 넓혀 읽음)',
  named: '우리 판단(위임사항 확인의 namedOrdinance와 같은 판단). 길라잡이 454쪽 체크리스트 ②',
  notOurs: '법령 문언(위임 단계)',
  ref: '우리 판단',
  unsure: '우리 판단(꼴이 분명하지 않아 확인으로 둠 — 놓침 금지)',
};

const compact = (s) => String(s ?? '').replace(/\s+/g, '').replace(/·/g, 'ㆍ');
const unparen = (s) => { let t = String(s ?? ''); for (let i = 0; i < 3; i++) t = t.replace(/\([^()]*\)/g, ''); return t; };
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';

/** 법령 이름의 갈래 — 본법 0, 시행령 1, 시행규칙 2 */
const lawRank = (name) => (/시행규칙$/.test(name) ? 2 : /시행령$/.test(name) ? 1 : 0);

/** 조문 글을 줄로 — 줄마다 { line, hang, ho, at } (getLaw의 text: 조문내용 ⏎ 항 ⏎ 호 ⏎ 목) */
export function linesOf(article) {
  const out = [];
  let hang = 0, ho = '';
  for (const raw of String(article.text ?? '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const c = CIRCLED.indexOf(line[0]);
    if (c >= 0) { hang = c + 1; ho = ''; }
    else { const h = line.match(/^(\d+)(?:의(\d+))?\.\s/); if (h) ho = h[2] ? `${h[1]}의${h[2]}` : h[1]; }
    out.push({ line, hang, ho, at: `${article.label}${hang ? `제${hang}항` : ''}${ho ? `제${ho}호` : ''}` });
  }
  return out;
}

/** “다.” 뒤에서 문장을 나눈다. 괄호 안의 “다.”(“시(…를 제외한다. 이하 같다)의 조례로”)에서는 나누지 않는다 — 주어 없는 토막이 된다. 괄호 짝이 맞지 않는 줄은 예전처럼 나눈다 */
function splitSentences(line) {
  const cuts = [];
  let depth = 0, odd = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (/[([「『]/.test(c)) depth++;
    else if (/[)\]」』]/.test(c)) { if (--depth < 0) odd = true; }
    else if (!depth && c === '.' && line[i - 1] === '다' && /\s/.test(line[i + 1] ?? '')) cuts.push(i + 1);
  }
  if (depth || odd) return line.split(/(?<=다\.)\s+/);
  return [...cuts, line.length].map((at, i) => line.slice(i ? cuts[i - 1] : 0, at).trim()).filter(Boolean);
}

/** 한 줄을 문장으로 — 조례가 든 문장만 (“이 경우 …”는 앞 문장을 함께 둔다) */
const sentencesWithOrdinance = (line) => {
  const ss = splitSentences(line);
  return ss.map((s, i) => ({ s: s.trim(), prev: i ? ss[i - 1] : '' })).filter((x) => /조례/.test(x.s));
};

// 조례에 맡기는 말 — 이것이 없이 “조례”만 든 문장은 맡긴 것이 아니다(“법령이나 조례에 따라”, 「○○ 조례」)
const DELEG_WORD = /조례로\s*(?:정|달리|[가-힣]+(?:을|를)\s*정)|조례에서\s*정|조례가\s*정하는|조례에\s*따라|조례에\s*의하여|조례로\s*정하는\s*바/;
// “조례(…를 말한다)로 정한다”, “조례로 따로ㆍ달리ㆍ각각 정한다”는 “조례로 정한다”와 같은 말이다 — 꼴 판정 전에 맞춘다(보이는 문장은 그대로)
const plainForm = (s) => s.replace(/조례\s*\((?:[^()]|\([^()]*\))*\)\s*(?=로|에서|에|가)/g, '조례').replace(/조례로써/g, '조례로').replace(/조례로\s+(?:따로|달리|각각|별도로|다르게)\s+(?=정)/g, '조례로 ');
/**
 * “조례로”와 “정한다” 사이에 할 일을 적은 꼴 — “조례로 보존지역을 정하여야 한다”, “조례로 사업소를 설치할 수 있다”
 * 문장이 그 말로 끝날 때만 본다. 사이에 “…경우”, “…때”, “…바에”가 끼면 조례는 조건 쪽 말이라 보지 않는다(우리 판단)
 * @returns 'must' | 'may' | null
 */
function openForm(s) {
  const m = s.match(/조례로\s+((?:(?!조례|경우|때|바에)[^.])+)(?:\.|$)/);
  if (!m || /(?:법령|법률)\s*(?:이나|또는|및|ㆍ)\s*(?:해당\s*|그\s*)?(?:지방자치단체의\s*)?조례로/.test(s)) return null;
  if (/수\s*있(?:다|으며|되|고)/.test(m[1])) return 'may';
  return /정(?:한다|하여야\s*한다|해야\s*한다)$/.test(m[1].trim()) ? 'must' : null;
}
const MUST_FORM = /조례로\s*(?:정한다|정하여야\s*한다|정하되)/;
const REF_ONLY = /(?:법령|법률|자치법규)\s*(?:이나|또는|및|ㆍ|,)\s*(?:자치법규|조례)|다른\s*법령\s*또는\s*조례/;
const CAN = /할\s*수\s*있(?:다|으며|고|는)/;
const SHALL = /(?:하여야|해야|내야|받아야|갖추어야|납부하여야)\s*한다|따른다\./;
const BY_ORD = /조례로\s*정하는\s*바에\s*따라|조례에\s*따라|조례에\s*의하여|조례로\s*정하는\s*바에\s*따른다/;
const ALT = /대통령령으로\s*정하거나|(?:[가-힣]+부령|총리령)\s*또는\s*(?:해당\s*)?(?:지방자치단체의\s*)?(?:[가-힣ㆍ]*\s*)?조례로|(?:장관|청장|도지사|시장)이\s*정하거나/;
const VIA_DECREE = /대통령령으로\s*정하는\s*바에\s*따라\s*[^.]{0,30}?조례로/;
const RESIDUAL = /(?:규정한|정한|정하는)\s*사항\s*외에|^\s*(?:[①-⑳]\s*)?그\s*밖에/;
const GOV_SUBJ = /(?:지방자치단체(?:의\s*장)?|시ㆍ도지사|도지사|지사|시장|군수|구청장|시장등|시ㆍ도|시ㆍ군ㆍ구|국가|교육감|장관|행정청|관리청)(?:등)?$/;

/** 위임 문구가 이름을 댄 조례: “건축조례로 정하는” → 건축 (src/delegation/index.js namedOrdinance와 같은 판단 — 그쪽은 내보내지 않아 같은 꼴로 둔다) */
export function namedOrdinance(text) {
  const m = String(text).match(/(?<![가-힣])([가-힣ㆍ]{2,10})조례(?:로\s*정|가\s*정하는)/);
  if (!m) return null;
  const w = m[1].replace(/ㆍ/g, 'ㆍ');
  return !/^(해당|시ㆍ도의|시ㆍ도|지방자치단체의|자치단체의|도의|시의|군의|구의|각)$/.test(w) && !/의$/.test(w) && !/(?:시|도|군|구|자치구|지방자치단체)$/.test(w) ? w : null;
}

/** 단위 말 바로 앞에 “시ㆍ도지사와 ”, “광역시ㆍ특별자치도 또는 ”, “시ㆍ도, ”처럼 나란히 적은 시ㆍ도 단위가 있으면 함께 본다 — 뒤엣것만 보면 시ㆍ도 몫이 숨는다.
 *  “시ㆍ도지사나 시장ㆍ군수ㆍ구청장은”, “특별시ㆍ광역시ㆍ…ㆍ시ㆍ군 또는 자치구는”, “특별시ㆍ광역시 또는 …에 위치하는 시ㆍ군은”도(2026. 12. 22.) */
const LISTED = /(?:[가-힣ㆍ]*(?:특별시|광역시|특별자치시|특별자치도|시ㆍ도|ㆍ도|(?<![가-힣])도)(?:지사|장)?(?:ㆍ(?:시장?|군수?|구(?:청장)?))*\s*(?:와|과|및|또는|,|이나|나)\s*(?:[가-힣]+에\s*(?:위치|소재)하는\s*)?)+$/;
const withListed = (pre, at, seg) => { const m = pre.slice(0, at).match(LISTED); return m ? m[0] + seg : seg; };

/** 조례 앞에 적은 단계 — { sido, basic } (적지 않았으면 둘 다 false) */
export function unitsBefore(sentence) {
  // “도시ㆍ군관리계획에 관한 … 조례”의 ‘시ㆍ군’은 단계가 아니다 — 광역시도 도시계획 조례를 둔다(2026. 12. 22.)
  sentence = sentence.replace(/도시[ㆍ·]군(?=\s*(?:관리|기본)?\s*계획)/g, '도시_군')
    .replace(/시[ㆍ·]군등(?=의\s*조례)/g, '시_군등'); // 노후계획도시법 시행령의 “시ㆍ군등”은 특별시ㆍ광역시까지 든 줄임말이라 글자로 단계를 알 수 없다
  const i = sentence.search(/조례/);
  const pre = unparen(sentence.slice(0, i)).replace(/·/g, 'ㆍ');
  // “시ㆍ도 조례 또는 시ㆍ군ㆍ구 조례로 정한다” — 조례마다 적은 단계를 모두 센다(첫 조례만 보면 시ㆍ군ㆍ구 몫이 숨는다)
  const second = sentence.slice(i).match(/^조례\s*(?:또는|및|ㆍ|,|이나|와)\s*((?:해당\s*)?[가-힣ㆍ]{1,40}?)(?:의)?\s*조례/)?.[1];
  const last = pre.split(/[,.]|(?:은|(?<!또)는|을|를|에게|에서|이|가|에는|로서)\s/).at(-1) ?? '';
  const seg = withListed(pre, pre.length - last.length, last); // “해당 시ㆍ도, 시ㆍ군ㆍ구의 조례”
  const sido = /시ㆍ도|특별시|광역시|특별자치시|특별자치도|(?:^|ㆍ|\s)도(?=ㆍ|\s|의|$)/.test(seg);
  const rest = seg.replace(/시ㆍ도|특별시|광역시|특별자치시|특별자치도/g, ' ');
  const basic = /시ㆍ군|자치구|군ㆍ구|(?:^|ㆍ|\s)(?:시|군|구)(?=ㆍ|\s|의|$)/.test(rest);
  // “특별자치시ㆍ특별자치도ㆍ시ㆍ군ㆍ구의 조례”는 기초(와 단층제) 몫이라 특별시ㆍ광역시ㆍ도는 들지 않는다
  const wide = /시ㆍ도|특별시|광역시|(?:^|ㆍ|\s)도(?=ㆍ|\s|의|$)/.test(seg.replace(/특별자치[시도]/g, ' '));
  // “시ㆍ도 또는 대도시의 조례”(인구 50만 이상 시, 「지방자치법」 제198조) — 시면 드는지 확인하게 한다
  const big = /대도시|특례시|인구\s*\d+\s*만/.test(seg);
  const one = { sido, basic, wide, big, seg: seg.trim(), kinds: kindsOf(seg) };
  if (!second) return one;
  const two = unitsBefore(`${second}의 조례`);
  if (!two.sido && !two.basic) return one;
  return { sido: sido || two.sido, basic: basic || two.basic, wide: wide || two.wide, seg: `${one.seg} 조례, ${second} 조례`, kinds: new Set([...one.kinds, ...two.kinds]) };
}
/** 단계 말에 실제로 든 기관 종류 — “특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도ㆍ시 또는 군”에는 도와 구가 없다 */
function kindsOf(seg) {
  const t = seg.trim().replace(/(?:의|에서)$/, '').split(/ㆍ|,|\s+/).map((x) => x.replace(/의$/, '')).filter((x) => /^(?:통합특별시|특별시|광역시|특별자치시|특별자치도|도|시|군|구|자치구)$/.test(x));
  const out = new Set(t.map((x) => (x === '자치구' ? '구' : x)));
  // “시ㆍ도”(맨 앞의 시 바로 뒤가 도)는 시ㆍ도 전부
  if (t[0] === '시' && t[1] === '도') { for (const x of ['특별시', '광역시', '특별자치시', '특별자치도', '도']) out.add(x); if (!t.slice(2).includes('시')) out.delete('시'); }
  return out;
}
/** 단계는 맞지만 우리 기관 종류(도ㆍ광역시ㆍ시ㆍ군ㆍ구)가 문언에 없는가 — 지우지 않고 확인으로 */
function kindMissing(u, home) {
  if (!u.kinds?.size) return false;
  const nm = home.level === 'sido' ? home.org : home.sigungu;
  const k = home.level === 'sido' ? nm.match(/(통합특별시|특별시|광역시|특별자치시|특별자치도|도)$/)?.[1] : nm?.match(/([시군구])$/)?.[1];
  return !!k && !u.kinds.has(k) && !(k === '통합특별시' && u.kinds.has('특별시'));
}
/**
 * 조례 바로 앞에 단계가 없을 때 문장 주어에서 — “…가 소재하는 특별시ㆍ광역시ㆍ…ㆍ특별자치도는 … 조례로 정할 수 있다”(Codex 검토 8)
 * 주어가 지방자치단체 단위 말(특별시ㆍ광역시ㆍ도ㆍ시ㆍ군ㆍ구, 시ㆍ도지사, 시장ㆍ군수ㆍ구청장)로 끝날 때만 본다. 기관장 한 낱말(“시장은”)은 단계가 갈리지 않아 보지 않는다(우리 판단)
 */
export function unitsOfSubject(sentence) {
  const s = unparen(sentence).replace(/·/g, 'ㆍ');
  const pre = s.slice(0, Math.max(0, s.search(/조례/)));
  // 조례 앞에서 단위 말로 끝나는 주제어(“…특별자치도는”) — 맨 앞의 것
  const m = pre.match(/([가-힣ㆍ]*(?:특별시|광역시|특별자치시|특별자치도|(?<![가-힣])도|ㆍ도|시ㆍ도|시ㆍ군ㆍ구|시ㆍ군|군ㆍ구|자치구|시ㆍ도지사|시장ㆍ군수ㆍ구청장|시장ㆍ군수))(?:은|는)\s/);
  if (!m) return { sido: false, basic: false, seg: '' };
  const whole = withListed(pre, m.index, m[1]);
  const t = whole.replace(/시ㆍ도지사/g, '시ㆍ도').replace(/시장ㆍ군수ㆍ구청장$/, '시ㆍ군ㆍ구').replace(/시장ㆍ군수$/, '시ㆍ군').replace(/,/g, 'ㆍ');
  const u = unitsBefore(`${t} 조례`);
  return { ...u, seg: whole };
}
/** 화면에 보일 단계 말 — 앞에 딸려 온 말(“바에 따라 시ㆍ군ㆍ구의”)과 끝 조사를 뗀다 */
function segName(seg) {
  const at = seg.search(/[가-힣ㆍ]*(?:특별시|광역시|특별자치|시ㆍ|군ㆍ|자치구|도지사|시장|군수)/);
  return seg.slice(Math.max(0, at)).trim().replace(/(?<=[시도군구])(?:의|에서)$/, '').replace(/_/g, 'ㆍ');
}
/** 단계가 우리 기관에 맞는가 — 적지 않았으면 null */
function unitFits(u, home) {
  if (!u.sido && !u.basic) return null;
  // 단층제(세종특별자치시·제주특별자치도)는 두 단계 일을 함께 맡는다
  const single = home.level === 'sido' && /(?:세종특별자치시|제주특별자치도)$/.test(home.org);
  if (single) return true;
  return home.level === 'sido' ? u.sido && (u.wide || /특별자치[시도]$/.test(home.org)) : u.basic || (!!u.big && /시$/.test(home.sigungu ?? ''));
}

// 주제 표시 앞까지 — “또는”, “두는ㆍ있는”(꾸미는 말)의 ‘는’에서 끊으면 “또”, “두”가 담을 것이 된다
const TOPIC = /^(.*?)(?:은|(?<!또|하|있|없|되|두|받|않)는)\s/;
const UNIT = '(?:통합특별시|특별시|광역시|특별자치시|특별자치도|자치구|도|시|군|구)';
const ACTOR = new RegExp(`^\\s*(?:제\\d+조(?:의\\d+)?\\([^)]*\\)\\s*)?(?:(?:[가-힣ㆍ]*(?:지사|시장|군수|구청장|지방자치단체|시ㆍ도|시ㆍ군ㆍ구)|${UNIT}(?:ㆍ${UNIT})*)(?:\\([^()]*\\))?\\s*(?:,|또는|및|와|과)?\\s*)+(?:은|는)\\s+`);

/**
 * 맡긴 문장에서 세부 담을 것 — “기금의 조성ㆍ용도 및 운용에 필요한 사항” → 조성, 용도, 운용 (설계 2.3. 나누는 글자 규칙은 우리 판단)
 * @returns { parts: [낱말…], heads: [{ head, parts }], more: “그 밖의 사항”도 맡겼는가 }
 */
export function splitParts(sentence) {
  let s = String(sentence ?? '').replace(/·/g, 'ㆍ').replace(/^\s*[①-⑳]\s*/, '').replace(/^\s*\d+(?:의\d+)?\.\s*/, '').replace(/^\s*다만,\s*/, '').replace(/^[\s\S]*이\s*경우\s*/, '');
  const at = s.search(/조례/);
  if (at < 0) return { parts: [], heads: [], more: false };
  // “그 명칭과 구역은 종전과 같이 하고(종전의 예에 따르되), 변경에 필요한 사항은 …” — 종전대로 두는 것은 맡긴 사항이 아니다
  const pre = s.slice(0, at).replace(/^[^,]*?(?:은|는)\s+종전(?:과\s*같|의\s*예에\s*(?:따르|의하))[^,]*(?:,\s*|$)/, '');
  let more = false, clause = null;
  let m = pre.match(/^(.*?)(?:,\s*|\s*(?:과|와)\s+|\s+및\s+)그\s*밖에\s*필요한\s*사항(?:은|을)\s/);
  if (m) { clause = m[1]; more = true; }
  if (clause == null) { m = pre.match(/^(.*?)\s*(?:에\s*관하여(?:는)?|(?:과|와)\s*관련하여|에|(?<=\s등))\s*(?:그\s*밖에\s*)?(?:필요한|관한)\s*(?:세부적인\s*|세부\s*|구체적인\s*)?사항(?:은|을)\s/); if (m) clause = m[1]; }
  // “조정의 기준과 절차는 … 조례로 정한다” — 맡긴 사항을 주어로 바로 적은 꼴(“조례로 정한다”꼴에서만)
  if (clause == null && (MUST_FORM.test(s) || /조례로\s*정할\s*수\s*있다/.test(s))) { m = pre.match(TOPIC); if (m && !/(?:장|자|지사|시장|군수|구청장|지방자치단체|경우에|때에)$/.test(m[1].trim())) clause = m[1]; }
  // “…를 지정하는 데에 필요한 사항”은 사항 이름이 없다. “시ㆍ군ㆍ구(자치구를 말한다)는 … 조례로 정한다”의 앞은 주어다
  if (clause != null && (/는\s*데$/.test(clause) || new RegExp(`(?:^|ㆍ|\\s)(?:${UNIT}|지방자치단체)$`).test(clause.replace(/\([^()]*\)?\s*$/, '').trim()))) clause = null;
  if (clause == null) return { parts: [], heads: [], more };
  clause = clause.replace(/\(이하[^()]*\)/g, '').replace(ACTOR, ''); // “시ㆍ도지사 또는 시장ㆍ군수ㆍ구청장은 …에 관한 사항을”의 주어는 담을 것이 아니다
  clause = clause.replace(/^\s*제\d+항(?:\s*(?:부터|및)\s*제\d+항(?:까지)?)*(?:에서\s*(?:규정|정)한\s*사항\s*외에|에\s*따른)\s*/, '').replace(/^\s*그\s*밖에\s*/, '').replace(/\s*등\s*$/, '').trim();
  // “협의 대상”, “회의 운영”, “심의 절차”의 ‘의’는 “○○의”가 아니다 — 나누는 동안 가려 둔다
  clause = clause.replace(/(?<![가-힣])그의\s+/g, '').replace(/(?<![가-힣ㆍ])((?:사전)?협|회|재?심|결|합|논|건|문|동|발|주|유|정|질)의(?=\s)/g, '$1\u0001');
  // 맡긴 사항 앞에 붙은 딴 말을 뗀다(2026. 12. 23.)
  //   “교육감 소속하에 보조기관을 두되, 그 설치ㆍ운영”의 앞 절, “이 법에서 정한 것 외에”, “제1항 및 제2항에 따른”, “법 제5조에 따른”
  const REF = '(?:(?:이\\s*)?(?:법|영|규칙)\\s*|「[^」]*」\\s*|같은\\s*(?:법|조|항)\\s*)?제\\d+(?:조|항|호)(?:의\\d+)?(?:제\\d+[항호](?:의\\d+)?)*';
  for (let before = null; before !== clause;) {
    before = clause;
    clause = clause.replace(/^.*(?:하|되|으|있|없|두|않|받|이|르)(?:되|며|고),\s*/, '').replace(/^.*경우에\s*(?:대한|관한)\s+(?=\S)/, '').replace(/^.*범위(?:\s*(?:안|내))?에서\s+(?=\S)/, '').replace(new RegExp(`^.*${UNIT}에서는\\s+`), '')
      .replace(/\s*에\s*관하여\s+(?:이\s*)?(?:법|영|규칙)에서\s*(?:정|규정)(?:하는|한)\s*(?:사항|것)\s*외$/, '').replace(/^.*(?:사항|것)\s*외에(?:도|는)?\s*/, '')
      .replace(new RegExp(`^\\s*${REF}(?:\\s*(?:,|및|또는|부터|ㆍ)\\s*${REF}(?:까지)?)*(?:까지)?(?:의\\s*규정)?에\\s*(?:따른|따라|의한|의하여|규정된)\\s*`), '')
      .replace(/^\s*(?:이에|그\s*밖에|구체적인|세부적인)\s+/, '').replace(/(?<![가-힣])그\s+(?=[가-힣])(?!밖)/g, '').replace(/^.*(?:제외하고는|불구하고|(?:으로|로)\s*하고)\s+/, '')
      .replace(/\s*(?:등|구체적인|세부적인|,?\s*그\s*밖(?:에|의)?|(?:등)?에\s*(?:관하여|대하여|관한\s*사항(?:과)?)|등의?\s*관하여)\s*$/, '').trim();
  }
  // “시ㆍ도”, “시ㆍ군ㆍ구”는 한 낱말이다 — 나누는 동안 가운뎃점을 가려 둔다
  clause = clause.replace(/(?<![가-힣ㆍ])시ㆍ도(?=[\s가-힣]|$)/g, '시\u0002도').replace(/(?<![가-힣ㆍ])시ㆍ군(ㆍ(?:자치)?구)?(?![가-힣]{2,}ㆍ)/g, (x) => x.replace(/ㆍ/g, '\u0002'));
  const heads = [];
  // “위원회의 구성ㆍ운영 및 위원의 임기”는 머리말이 둘이다 — 첫 “○○의” 뒤에서 다시 “○○의”가 나오면 거기서 나눈다.
  //   전에는 마지막 “○○의” 뒤만 남아 구성ㆍ운영을 말없이 빠뜨렸다(지방자치법 제159조제2항 등, 2026. 12. 23.)
  const byHead = (seg, si) => {
    // “…의 방법과 절차, 기준 및 …기금의 지원” — 앞 머리말에 딸린 “절차, 기준”이 뒤 머리말 앞에서 버려지지 않게(도시 및 주거환경정비법 제118조제6항)
    const lead = si > 0 ? seg.match(/^((?:(?!의\s)[^ㆍ])*?)(?:\s+및\s+|\s+또는\s+)(?=[^,]*의\s)/) : null;
    if (lead) return [lead[1].replace(/,\s*/g, 'ㆍ'), ...byHead(seg.slice(lead[0].length), 0)];
    // “재심의 절차 및 이의신청의 방법” — “○○의” 없이 끝난 앞 사항도 따로 떼어 둔다(뒤 머리말의 꾸밈말로 버려지지 않게)
    const WHOLE = /(?:\u0001\s[가-힣\s]+|(?:절차|방법|기준|대상|범위|요건|금액|시기|기간|조치))$/;
    const cuts = [...seg.matchAll(/ㆍ|,\s*|\s+및\s+|\s+또는\s+/g)].map((m) => ({ at: m.index, end: m.index + m[0].length }));
    const out = [];
    let from = 0;
    cuts.forEach((c, i) => {
      const next = seg.slice(c.end, cuts[i + 1]?.at ?? seg.length);
      if ((/의\s/.test(seg.slice(from, c.at)) || (/\s/.test(seg.slice(from, c.at).trim()) && WHOLE.test(seg.slice(from, c.at)))) && /[가-힣]의\s+[가-힣]/.test(next)) { out.push(seg.slice(from, c.at)); from = c.end; }
    });
    return [...out, seg.slice(from)];
  };
  // “부과 절차”, “결과 공개”의 ‘과’는 이음말이 아니다
  for (let seg of clause.split(/(?<=[가-힣])(?<!(?<![가-힣])(?:부|결|효|성|경|초|통)(?=과)|(?:평가|심사|조사|검사|심의)결(?=과))(?:과|와)\s+(?![^()]*\))/).flatMap(byHead)) {
    seg = seg.replace(/\s*등\s*$/, '').trim();
    if (!seg) continue;
    let head = null, rest = seg;
    const k = seg.lastIndexOf('의 ');
    if (k >= 0) { head = seg.slice(0, k).trim().split(/\s+/).at(-1); rest = seg.slice(k + 2); }
    // “동의 방법 및 소집 절차” — 이은 말이 있으면 저마다 온전한 사항이다(마지막 낱말만 남기지 않는다)
    //   “어항시설을 사용 또는 점용할 수 있는 기간” — 꾸미는 절 안의 이은 말은 사항이 아니다
    else if (/(?:수\s*있는|하는|되는|받는|려는|에\s*(?:따른|관한|대한))\s+\S/.test(seg)) { const m = seg.match(/^(.*(?:수\s*있는|하는|되는|받는|려는|에\s*(?:따른|관한|대한)))\s+(.+)$/); head = m[1]; rest = m[2]; }
    else if (/,|\s(?:및|또는)\s/.test(seg.split(/ㆍ/)[0])) rest = seg;
    else if (/\s/.test(seg.split(/ㆍ/)[0])) { const first = seg.split(/ㆍ/)[0].trim().split(/\s+/); head = first.slice(0, -1).join(' '); rest = [first.at(-1), ...seg.split(/ㆍ/).slice(1)].join('ㆍ'); }
    const ps = rest.split(/ㆍ|,\s*|\s+및\s+|\s+또는\s+/).map((x) => x.replace(/\s*등$/, '').replace(/^.*(?:수\s*있는|하는|되는|받는|려는|경우(?:에는|에|의)?(?!\s*(?:대한|관한)))\s+(?=\S)/, '').replace(/\([^()]*$/, '').trim())
      .flatMap((x) => { const e = x.match(/^([가-힣]+)\s+등\s+([가-힣]+)$/); return e ? [e[1], e[2]] : [x]; }) // “점검 등 유지ㆍ관리”
      .filter((x) => x && !/^[^(]*\)/.test(x) && !/^(?:그\s*)?밖|^(?:이|그|다르게|달리|필요한|구체적인|세부적인|따로)$|^제\d+[조항호]$/.test(x) && !new RegExp(`^${UNIT}$`).test(x));
    if (!ps.length) continue;
    if (!head && heads.length) heads.at(-1).parts.push(...ps);
    else heads.push({ head: head ?? null, parts: ps });
  }
  const open = (x) => (x == null ? x : x.replace(/\u0001/g, '의').replace(/\u0002/g, 'ㆍ'));
  for (const h of heads) { h.head = open(h.head); h.parts = h.parts.map(open); }
  return { parts: [...new Set(heads.flatMap((h) => h.parts))], heads, more };
}

/** “다음 각 호의 사항을 조례로 정한다”의 각 호에서 세부 담을 것 — 짧은 이름꼴만(긴 문장은 원문을 보게 둔다, 2026. 12. 23.) */
export function partsOfItems(lines) {
  const heads = [];
  let more = false, byMok = false;
  for (const l of lines) {
    // “1. 위원회에 관한 다음 각 목의 사항”은 그 목들이 담을 것이다. 그 밖의 호에 딸린 목은 풀이라 읽지 않는다
    const mok = /^\s*[가-하]\.\s/.test(l);
    if (mok ? !byMok : (byMok = /다음\s*각\s*목/.test(l))) continue;
    const t = l.replace(/^\s*(?:\d+(?:의\d+)?|[가-하])\.\s*/, '').replace(/<[^>]*>|\.\s*$/g, '').trim();
    if (/^그\s*밖에/.test(t)) { more = true; continue; }
    if (!t || /^삭제/.test(t)) continue;
    const sp = splitParts(`${t.replace(/에\s*(?:관한|필요한)\s*사항$/, '')}에 필요한 사항은 조례로 정한다.`);
    heads.push(...sp.heads.filter((h) => h.parts.every((p) => p.length <= 20)));
  }
  return { parts: [...new Set(heads.flatMap((h) => h.parts))], heads, more };
}

/** 주어(“○○는”) — 문장 첫 주제 표시 앞. 없으면 null */
function subjectOf(sentence) {
  const t = unparen(sentence).replace(/^\s*[①-⑳]\s*/, '').replace(/^\s*다만,\s*/, '');
  const m = t.match(/^(.{2,60}?)(?:은|는)\s/);
  return m ? m[1].replace(/^.*에\s*따른\s*/, '').trim() : null;
};

/** 문장 끝 서술어 — 'can'(…수 있다), 'shall'(…야 한다, 따른다), null(그 밖) */
export function finalPredicate(sentence) {
  const t = String(sentence ?? '').replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  if (/수\s*있다$/.test(t)) return 'can';
  if (/(?:여야|해야|어야|아야|쳐야|춰야|켜야|져야|혀야|워야|와야|둬야|줘야)\s*한다$|따른다$/.test(t)) return 'shall';
  return null;
}

/** 한 문장에 위임 술어가 둘 이상이면 마디로 — “조성은 조례로 정하되, 추가 용도는 조례로 정할 수 있다” → 두 마디(Codex 검토 5) */
export function clausesOf(sentence) {
  const s = String(sentence);
  if ((s.match(/조례로\s*정/g) ?? []).length < 2) return [s];
  const parts = s.split(/(?<=조례로\s*정하(?:되|고|며|거나)),?\s+/);
  return parts.length > 1 ? parts.map((x) => x.trim()) : [s];
}

/** 촘촘한 그물에서 이 문장과 같은 것 */
const narrowOf = (narrow, article, sentence) => {
  const k = compact(sentence);
  return narrow.find((n) => n.jo === article.jo && (n.joSub ?? 0) === (article.joSub ?? 0) && (() => {
    const a = compact(n.sentence).replace(/^[①-⑳]/, ''), b = k.replace(/^[①-⑳]/, '');
    const head = (x) => x.slice(0, 30);
    return a.includes(head(b)) || b.includes(head(a));
  })());
};

/**
 * 갈래 정하기 — 한 문장
 * @returns { kind, why, basis, duty?, named?, unsure? }
 */
function classify({ sentence, line, ho, article, narrow, home, narrowFailed = false, clause = false }) {
  const s = plainForm(sentence.replace(/·/g, 'ㆍ'));
  const open = DELEG_WORD.test(s) ? null : openForm(s);
  if ((!open && !DELEG_WORD.test(s)) || (REF_ONLY.test(s) && !/조례로\s*정(?:한다|하여야|하되|할\s*수|하는\s*바)/.test(s))) {
    return { kind: 'ref', why: '조례를 가리키기만 하고 무엇을 정하라고 맡기지는 않았습니다.', basis: BASIS.ref };
  }
  const named = namedOrdinance(open ? s.replace(/조례로\s/, '조례로 정하는 ') : s);
  if (named) return { kind: 'named', named, why: `“${named}조례”처럼 조례 이름을 댔습니다 — 새 조례가 아니라 그 조례에서 정할 일입니다.`, basis: BASIS.named };
  let u = unitsBefore(s);
  if (!u.sido && !u.basic) u = unitsOfSubject(s);
  const fits = unitFits(u, home);
  if (fits === false) return { kind: 'notOurs', why: `조례를 맡은 단계가 “${segName(u.seg)}”라 ${home.org} 몫이 아닌 것으로 보입니다.`, basis: BASIS.notOurs };
  if (open === 'may') return { kind: 'may', why: '“조례로 … 할 수 있다”입니다 — 하려면 조례에 적어야 합니다.', basis: BASIS.may };
  if (open === 'must') return { kind: 'must', ...(fits ? {} : { unsure: true }), why: `“조례로 … 정한다”고 맡겼습니다.${fits ? '' : ' 맡은 단계를 적지 않았으니 우리 몫인지 확인하세요.'}`, basis: BASIS.must };
  // 한 문장을 “정하되, … 정할 수 있다”로 나눈 마디는 마디마다 제 꼴로 가른다(Codex 검토 5)
  if (clause) {
    if (/조례로\s*정할\s*수\s*있/.test(s)) return { kind: 'may', why: '한 문장 안의 “조례로 정할 수 있다” 마디입니다.', basis: BASIS.may };
    if (MUST_FORM.test(s)) return { kind: 'must', why: '한 문장 안의 “조례로 정하되” 마디 — 조건 없이 맡겼습니다.', basis: BASIS.must };
  }
  const n = narrowOf(narrow, article, sentence);
  if (n) {
    if (/조례로\s*정할\s*수\s*있/.test(s)) return { kind: 'may', why: '“조례로 정할 수 있다”입니다.', basis: BASIS.may };
    if (!n.optional) return { kind: 'must', why: '조건 없이 “조례로 정한다”고 맡겼습니다.', basis: BASIS.must };
    if (n.residual) return { kind: 'cond', residual: true, why: '법령이 핵심을 정하고 나머지 세부 사항을 조례에 맡겼습니다(나머지 위임).', basis: BASIS.residual };
    if (ALT.test(s)) return { kind: 'may', why: '장관(부령)이 정하는 길도 있어 조례가 없어도 됩니다.', basis: `${BASIS.mayOurs} — 건강검진의 같은 판단(24차 C11)` };
    return { kind: 'cond', why: n.mayInst ? `${n.mayInst}${eulReul(n.mayInst)} 두는 경우에만 정합니다.` : '그 제도를 둘 때나 그런 일이 생길 때 정합니다.', basis: BASIS.cond };
  }
  if (MUST_FORM.test(s)) {
    // 촘촘한 그물이 단계를 보고 건너뛴 문장 — 같은 조에서 다른 문장은 잡았으면 단정하지 않고 확인으로
    if (narrow.some((x) => x.jo === article.jo && (x.joSub ?? 0) === (article.joSub ?? 0))) {
      return { kind: RESIDUAL.test(s) ? 'cond' : 'must', unsure: true, why: '같은 조의 다른 문장과 겹쳐 건강검진 그물이 따로 세지 않은 문장입니다 — 우리 몫인지 확인하세요.', basis: BASIS.unsure };
    }
    // 건강검진 그물이 판정하지 못했거나(오류), 다른 단계라는 표시(조 제목ㆍ문장의 단계 말)가 없으면 숨기지 않고 꼭 담을 것ㆍ확인으로(Codex 검토 6, 놓침 금지)
    const other = unitFits(unitsBefore(`${article.title ?? ''} 조례`), home) === false || unitFits(unitsBefore(`${unparen(article.text ?? '').slice(0, 400)} 조례`), home) === false;
    if (narrowFailed || !other) {
      return { kind: RESIDUAL.test(s) ? 'cond' : 'must', unsure: true, why: narrowFailed ? '건강검진 판정이 이 법을 읽지 못해 꼭 담을 것으로 두었습니다 — 우리 몫인지 확인하세요.' : '건강검진 그물에 걸리지 않았지만 다른 단계라는 표시가 없어 꼭 담을 것으로 두었습니다 — 우리 몫인지 확인하세요.', basis: BASIS.unsure };
    }
    return { kind: 'notOurs', why: `건강검진이 ${home.org} 단계 몫으로 보지 않은 위임입니다(맡긴 단계나 조 제목이 다른 단계를 가리킴).`, basis: BASIS.notOurs };
  }
  if (/조례로\s*정할\s*수\s*있/.test(s)) return { kind: 'may', why: '“조례로 정할 수 있다”입니다.', basis: BASIS.may };
  if (ALT.test(s)) return { kind: 'may', why: '대통령령이나 부령, 장관이 정하는 길도 있어 조례가 없어도 됩니다.', basis: BASIS.mayOurs };
  if (ho && /그\s*밖에|그밖에/.test(line)) return { kind: 'may', why: '호 안의 “그 밖에 … 조례로 정하는 것”입니다 — 더 정할 것이 있으면 정합니다.', basis: BASIS.mayOurs };
  if (/조례로\s*[가-힣]+(?:을|를)\s*정하여/.test(s)) return { kind: 'may', why: '“조례로 ○○을 정하여 …” — 정하면 그 일을 할 수 있습니다.', basis: BASIS.mayOurs };
  // “조례로 정하는 바에 따라 …” 뒤는 문장 끝 서술어로 가른다 — 관형절의 “할 수 있는”은 허용이 아니다(Codex 검토 7)
  const fin = BY_ORD.test(s) ? finalPredicate(s) : null;
  if (fin === 'can') return { kind: 'may', why: '“조례로 정하는 바에 따라 … 할 수 있다”입니다.', basis: BASIS.may };
  if (!fin && BY_ORD.test(s) && CAN.test(s.slice(s.search(BY_ORD)))) return { kind: 'may', why: '“조례로 정하는 바에 따라 … 할 수 있다”입니다.', basis: BASIS.may };
  if (BY_ORD.test(s) && (fin === 'shall' || SHALL.test(s))) {
    const subj = subjectOf(s);
    const duty = /내야\s*한다|납부하여야/.test(s) || (!!subj && !GOV_SUBJ.test(subj) && !/(?:경우|때)(?:에)?$/.test(subj));
    return { kind: 'must', ...(duty ? { duty: true } : {}), why: `“조례로 정하는 바에 따라 … 하여야 한다” — 조례가 없으면 그 일을 할 수 없습니다.${duty ? ' 주민에게 의무를 지우는 내용이니 법률이 맡긴 범위를 넘지 않게 쓰세요.' : ''}`, basis: duty ? BASIS.mustDuty : BASIS.mustFollow };
  }
  if (RESIDUAL.test(s)) return { kind: 'cond', residual: true, why: '나머지 세부 사항을 맡겼습니다.', basis: BASIS.residual };
  return { kind: 'cond', unsure: true, why: '꼴이 분명하지 않아 해당하면 담을 것으로 두었습니다 — 원문을 확인하세요.', basis: BASIS.unsure };
}

/**
 * 상위법(과 시행령·시행규칙)이 조례에 맡긴 사항
 * @param laws [{ name, articles: [{ jo, joSub, label, title, text }], effective? }]
 * @param home resolveHome 결과
 * @returns { items: [{ id, law, at, title, sentence, kind, parts, heads, more, viaDecree, duty, named, unsure, on, why, basis, wide }], count, summary, note }
 */
export function mandates(laws, home, { delegationsFn = delegations } = {}) {
  const items = [];
  const errors = [];
  const ordered = [...laws].sort((a, b) => lawRank(a.name) - lawRank(b.name));
  for (const law of ordered) {
    let wideAt = new Set();
    try { wideAt = new Set((delegationSourcesOf(law).index ?? []).filter((e) => e.kind === 'deleg').map((e) => e.at)); } catch (e) { errors.push(`「${law.name}」 넓은 그물 판정 실패: ${String(e.message).slice(0, 80)}`); }
    let narrow = [], narrowFailed = false;
    // 판정 실패를 ‘우리 몫 아님’으로 숨기지 않는다 — 오류를 알리고 그 법의 “조례로 정한다”는 꼭 담을 것ㆍ확인으로(Codex 검토 6)
    // 건강검진이 2026. 12. 16. 더한 “바에 따라” 꼴(byOrd)과 규칙 위임은 여기서는 예전처럼 아래 꼴 판정에 맡긴다(의무 부과 안내 duty를 그쪽이 붙인다)
    try { narrow = delegationsFn(law, home).filter((x) => !x.byOrd && x.form !== '규칙'); } catch (e) { narrow = []; narrowFailed = true; errors.push(`「${law.name}」 건강검진 위임 판정 실패: ${String(e.message).slice(0, 80)}`); }
    for (const a of law.articles ?? []) {
      if (a.deleted || /벌칙|양벌/.test(a.title ?? '')) continue;
      // 과태료 조에도 맡긴 일이 있다(옥외광고물법 시행령 제55조 “부과기준은 … 조례로 정한다”) — 어긴 행위를 적은 줄만 뺀다(2026. 12. 23.)
      const fine = /과태료/.test(a.title ?? '');
      const all = linesOf(a);
      for (const [li, { line, ho, at }] of all.entries()) {
        if (fine && (ho || /(?:위반|아니)[^.]*(?:자|사람)(?:에게는|는|\s*$)/.test(line))) continue;
        for (const { s: whole } of sentencesWithOrdinance(line)) for (const s of clausesOf(whole)) {
          const clause = s !== whole;
          const c = classify({ sentence: s, line, ho, article: a, narrow, home, narrowFailed, clause });
          const lu = unitsBefore(plainForm(s.replace(/·/g, 'ㆍ')));
          if (['must', 'cond', 'may'].includes(c.kind) && !c.unsure && kindMissing(lu, home)) Object.assign(c, { unsure: true, why: `${c.why} 다만 법령에 적은 기관이 “${lu.seg}”라 ${home.org}도 드는지 확인하세요.` });
          const sp = ['must', 'cond', 'may'].includes(c.kind) ? splitParts(s) : { parts: [], heads: [], more: false };
          if (['must', 'cond', 'may'].includes(c.kind) && !ho && sp.parts.every((p) => /^사항/.test(p)) && /다음\s*각\s*호의\s*(?:[가-힣]+\s*)?사항(?!(?:을|에\s*(?:대하여|관하여))?\s*(?:모두\s*)?(?:고려|반영|참작|감안|준수|갖|충족|심의|의결|심사|자문|협의|조정|적은|적어|기재|기록|작성|신청|신고|제출))[^.]{0,80}조례로\s*정/.test(s)) {
            // 각 호가 조건인 문장(“다음 각 호의 어느 하나에 해당하는 경우 조례로 정하는 바에 따라”)의 호는 담을 것이 아니다
            const end = all.findIndex((x, i) => i > li && !x.ho);
            Object.assign(sp, partsOfItems(all.slice(li + 1, end < 0 ? undefined : end).map((x) => x.line).filter((l) => /^\s*(?:\d+(?:의\d+)?|[가-하])\./.test(l))));
          }
          const via = VIA_DECREE.test(s.replace(/·/g, 'ㆍ'));
          items.push({
            law: law.name, at, title: a.title ?? '', sentence: s, ...(clause ? { clause: true, whole } : {}),
            kind: c.kind, parts: sp.parts, heads: sp.heads, more: sp.more,
            ...(via ? { viaDecree: true } : {}), ...(c.duty ? { duty: true } : {}), ...(c.named ? { named: c.named } : {}),
            ...(c.unsure ? { unsure: true } : {}), ...(c.residual ? { residual: true } : {}),
            on: c.kind === 'must' || c.kind === 'cond',
            why: c.why, basis: c.basis, wide: wideAt.has(at), lawEffective: law.effective ?? null,
          });
        }
      }
    }
  }
  items.forEach((x, i) => { x.id = `M${i + 1}`; });
  const n = (k) => items.filter((x) => x.kind === k).length;
  const count = n('must') + n('cond') + n('may');
  const base = ordered[0]?.name ?? '';
  // 시행령을 실제로 읽었을 때만 “시행령도 확인했습니다” — 시행규칙만 읽은 것은 아니다(Codex 검토 17)
  const decreeRead = ordered.some((l) => lawRank(l.name) === 1);
  const summary = count
    ? `「${base}」${ordered.length > 1 ? '과 하위 법령' : ''}이 조례로 정하라고 한 일이 ${count}가지 있습니다. ${[['must', '꼭 담을 것'], ['cond', '해당하면 담을 것'], ['may', '정할 수 있는 것']].filter(([k]) => n(k)).map(([k, t]) => `${t} ${n(k)}`).join(', ')}.`
    : null;
  const note = count ? null : `이 법은 조례로 정하라고 맡긴 조문이 없습니다.${decreeRead ? ' 시행령도 확인했습니다.' : ' 시행령은 따로 확인하세요.'} 자치조례로 만들려면 ‘조례 만들기’를 쓰세요.${errors.length ? ' 판정 도중 오류가 있었습니다 — 원문을 직접 확인하세요.' : ''}`;
  return { items, count, summary, note, errors };
}
