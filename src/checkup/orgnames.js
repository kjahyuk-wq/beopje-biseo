/**
 * 옛 기관 이름 찾기 — 건강검진의 ‘용어·충돌’ 묶음에 덧붙인다(2026. 11. 26., 결선 뒤 새 기능)
 *
 * 건강검진은 「」로 인용한 법령·자치법규 이름만 보고, 글 속에 그냥 적은 기관 이름(“공무원교육원장”, “경제국장”)은 보지 않았다.
 * 기구 개편 때 행정기구 조례가 부칙(다른 조례의 개정)으로 “○○”을 “△△”로 바꾸는데, 빠뜨렸거나 그 뒤에 옛 이름으로 만든 자치법규가 남는다.
 *   1) 행정기구 조례·시행규칙의 지난 판(법제처 연혁)마다 부칙에서 “X”를 “Y”로 바꾼 쌍을 모은다 — 판마다 그 판의 부칙만 오므로 판마다 받는다
 *   2) 지금 행정기구 조례·시행규칙에 없는 이름(X)만 옛 이름으로 둔다 — 같은 이름의 과가 아직 있으면 다른 조례에서 문구만 바꾼 것
 *   3) 우리 자치법규 조문에서 옛 이름을 찾는다 — 낫표 안(법령·자치법규 이름), “종전의 ○○”·“○○년 이전”처럼 일부러 쓴 곳,
 *      다른 이름의 일부(“지방자치인재개발원”의 “인재개발원”), 그 자치법규가 약칭으로 정한 말은 뺀다
 * 판정은 모두 ‘확인할 것’ — 이름만 같은 다른 기관(산하기관·국가기관)일 수 있다.
 */
import { compact, snippet, blankBrackets, isDeletedArticle as isDeleted } from '../bill/text.js';
import { definitions, termHits } from '../ordinance/xref.js';
import { finalConsonant, euroRo } from '../ordinance/josa.js';
import { dotDate } from '../law/api.js';
import { loadMinistries } from './ministries.js';

// 기관·부서 이름의 끝 — 실·국·과·담당관·원·소·단·본부·센터 (+장)
const ORG_END = /(?:실|국|과|관|원|소|단|본부|센터|청)(?:장)?$/;
// 짧은 이름은 과·국·실(“회계과”, “복지국”)만 — “교육원”, “사업소”처럼 흔한 말은 다른 기관에도 쓴다
const SHORT_OK = /^[가-힣]{2}(?:과|국|실)$/;
const PAIR = /“([^“”]{2,120})”\s*(?:을|를)\s*(?:각각\s*)?“([^“”]{2,120})”\s*(?:으로|로)(?=\s*(?:하|한다|하고|하며|각각|,))/g;


const eunNeun = (w) => (finalConsonant(w) ? '은' : '는');

/** 기관 이름 하나로 쓸 만한 토막인지 (기관명 앞머리는 뗀 것) */
// “담당과장”·“소관국장”·“주무과장”은 기관 이름이 아니라 자리 이름 — 개편 때 “담당 팀장”으로 바꾸기도 하지만 옛 이름은 아니다
const ROLE_WORD = /^(?:담당|소관|해당|주무|관계|관련|업무|각|전담|총괄|소속|주관)/;
export const orgPiece = (s) => /^[가-힣A-Za-z0-9]{3,20}$/.test(s) && ORG_END.test(s) && !ROLE_WORD.test(s) && !/조례|규칙|법$/.test(s) && (s.length >= 4 || SHORT_OK.test(s));

/**
 * 부칙 글에서 바꾼 이름 쌍 — “A, B, C”를 “D, E, F”로처럼 나열은 같은 수일 때만 짝짓는다
 * @param prefixes 우리 기관 이름(compact) — “충청남도공무원교육원”의 앞머리를 뗀다
 * @returns [{ from, to }]
 */
export function renamePairsOf(addenda, prefixes = []) {
  const strip = (s) => { let x = compact(s); for (const p of prefixes) if (p && x.startsWith(p) && x.length > p.length + 2) x = x.slice(p.length); return x; };
  const out = [];
  for (const m of String(addenda ?? '').matchAll(PAIR)) {
    const A = m[1].split(/\s*,\s*/), B = m[2].split(/\s*,\s*/);
    if (A.length !== B.length) continue;
    A.forEach((a, i) => {
      const from = strip(a), to = strip(B[i]);
      if (from === to || !orgPiece(from) || to.startsWith(from)) return; // “인사과”→“인사과장”은 이름이 바뀐 것이 아니다
      out.push({ from, to: B[i].trim() });
    });
  }
  return out;
}

/** 글에 그 이름이 온전한 낱말로(“민생경제국”의 “경제국”이 아니라) 있는지 — “○○과”는 “○○과장”도 */
const present = (text, name) => termHits(text, name).word.length > 0 || termHits(text, name + '장').word.length > 0
  || (/장$/.test(name) && termHits(text, name.slice(0, -1)).word.length > 0);

/**
 * 기구 개편과 상관없이 지금도 있는 이름 — 부칙에서 바뀌었어도 옛 이름으로 두지 않는다 (2026. 12. 3. 대전 별표 검사에서 본 오탐)
 *   1) 지방자치법이 정한 자리: 시장·부시장, 구청장·부구청장, 군수·부군수, 도지사·부지사, 교육감(지방자치법 제123조 부단체장).
 *      유성구 부칙이 어느 위원회 위원장을 “부구청장”에서 “구청장”으로 바꾼 것을, 행정기구 조례에 부구청장이 안 나온다고 옛 이름으로 읽었다
 *   2) 중앙부처 이름(○○부·○○처와 그 장관·차관, config/ministries.json의 청): 옛 부처 이름은 정부조직법 연혁으로 확인한
 *      config/ministries.json(ministries.js)이 맡는다. 우리 부칙만 보면 방향이 거꾸로 묶인다 — 2013. 3. 23. 정부조직법 전부개정이
 *      행정안전부를 안전행정부로 바꾸자 유성구 부칙도 “행정안전부장관”을 “안전행정부장관”으로 고쳤는데, 2017. 7. 26. 개정으로 다시 행정안전부가 됐다
 */
const STATUTORY_POST = /^(?:행정|정무|경제)?부?(?:시장|구청장|군수|도지사|지사|교육감)$/;
export function centralOrPost(name, ministries = loadMinistries()) {
  const s = compact(name);
  if (STATUTORY_POST.test(s)) return true;
  const base = s.replace(/(?:장관|차관|차장|장)$/, '');
  if (/[가-힣]{2,}(?:부|처)$/.test(base) && !/(?:본부|사무처)$/.test(base)) return true;
  return ministries.some((m) => m.old === base || m.new.includes(base));
}

/**
 * 옛 이름 목록
 * @param versions [{ effective: 'YYYY-MM-DD', addenda: 부칙 글, source: 자치법규 이름 }] 행정기구 조례·규칙의 지난 판들
 * @param current  지금 행정기구 조례·시행규칙 조문 글들
 * @returns Map(옛 이름 → { to: Set(바꾼 이름), since: 가장 늦은 개편 시행일, source })
 */
export function oldOrgNames(versions, current, prefixes = [], onVersion = () => {}) {
  const now = current.join('\n');
  const out = new Map();
  for (const [vi, v] of versions.entries()) {
    onVersion(vi, versions.length); // 화면 진행 막대용 — 몇 번째 판의 부칙을 보는지
    for (const p of renamePairsOf(v.addenda, prefixes)) {
      if (present(now, p.from)) continue; // 지금도 있는 이름 — 다른 조례에서 문구만 바꾼 것
      if (centralOrPost(p.from)) continue; // 지방자치법이 정한 자리, 중앙부처 이름 — 위 centralOrPost
      const o = out.get(p.from) ?? { to: new Set(), since: '', source: v.source };
      // 띄어쓰기만 다른 같은 이름은 하나로
      if (![...o.to].some((t) => compact(t) === compact(p.to))) o.to.add(p.to);
      if (v.effective > o.since) { o.since = v.effective; o.source = v.source; }
      out.set(p.from, o);
    }
  }
  // 두 번 바뀐 이름은 끝 이름으로 잇는다 — “지방공무원교육원”→“공무원교육원”→“인재개발원”
  const key = (t) => { let x = compact(t); for (const p of prefixes) if (p && x.startsWith(p) && x.length > p.length + 2) x = x.slice(p.length); return x; };
  // 같은 이름·같은 깊이는 한 번만 푼다 — 서로 오간 이름(A→B, B→A)이 많은 기관은 갈래가 곱절씩 늘어 이 몇 줄에 몇 분이 걸렸다(대전 8분).
  // 결과는 같다: 갈래를 푸는 차례가 같고, 띄어쓰기만 다른 같은 이름은 예전처럼 먼저 나온 것을 남긴다
  const uniq = (list) => { const seen = new Set(), to = []; for (const t of list) { const c = compact(t); if (!seen.has(c)) { seen.add(c); to.push(t); } } return to; };
  let memo = new Map();
  const last = (t, depth = 0) => {
    const o = out.get(key(t));
    if (!o || depth >= 5) return [t];
    const k = `${depth}|${t}`;
    if (!memo.has(k)) memo.set(k, uniq([...o.to].flatMap((x) => last(x, depth + 1))));
    return memo.get(k);
  };
  for (const o of out.values()) {
    memo = new Map(); // 아래에서 o.to를 바꾸므로, 앞서 푼 것은 이름 하나를 잇는 동안만 다시 쓴다
    o.to = new Set(uniq([...o.to].flatMap((x) => last(x))));
  }
  return out;
}

// 옛 이름을 일부러 쓴 문장 — 경과조치·연혁 설명
const PAST = /종전|이전의|당시|\d{4}\s*년[^.]{0,40}?(?:이전|전에|까지)|폐지/;
/**
 * 자치법규 한 건에서 옛 기관 이름
 * @returns [{ kind: 'org', where, title, text, cite, target, verdict: 'check', reason }]
 */
export function orgRefsOf(ord, dict, prefixes = []) {
  if (!dict?.size) return [];
  const defined = new Set((ord.articles ?? []).flatMap((a) => definitions(a.text ?? '').map((d) => compact(d.term))));
  const names = [...dict.keys()].filter((n) => !defined.has(n) && !defined.has(n.replace(/장$/, ''))).sort((a, b) => b.length - a.length);
  const out = [];
  for (const a of ord.articles ?? []) {
    if (!a.text || isDeleted(a)) continue;
    const body = blankBrackets(a.text);
    const taken = []; // 긴 이름이 먼저 차지한 자리
    for (const n of names) {
      // 기관명을 붙여 쓴 꼴(“충청남도공무원교육원”)도 — 앞머리 바로 뒤면 낱말 시작으로 본다
      const hits = [...termHits(body, n).word, ...termHits(body, n + '장').word,
        ...prefixes.flatMap((p) => [...body.matchAll(new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*' + n, 'g'))].map((m) => m.index + m[0].length - n.length))]
        .filter((i) => !taken.some(([s, e]) => i >= s && i < e))
        // “○○과”는 조사 “과”와 같은 꼴 — “산림과 도민의”, “국제협력과 교류”. 바로 뒤에 “장”이나 조사가 붙거나 문장부호일 때만
        .filter((i) => !/[^장]과$/.test(n) || /^(?:장|[은는이가을를의에로도만]|에서|으로|\s*[,.)ㆍ·\n])/.test(body.slice(i + n.length)) || i + n.length >= body.length)
        .filter((i) => !PAST.test(body.slice(body.lastIndexOf('.', i - 1) + 1, (body.indexOf('.', i) + 1) || body.length)));
      if (!hits.length) continue;
      hits.forEach((i) => taken.push([i, i + n.length]));
      const d = dict.get(n);
      const to = [...d.to];
      const shown = to.slice(0, 3).join('” 또는 “') + (to.length > 3 ? '” 등' : '”');
      out.push({
        kind: 'org', where: a.label, title: a.title || '', text: snippet(a.text, Math.min(...hits)), cite: n, target: to.slice(0, 3).join(' 또는 ') + (to.length > 3 ? ' 등' : ''),
        verdict: 'check',
        reason: `“${n}”${eunNeun(n)} ${dotDate(d.since)} 기구 개편 때 「${d.source}」 부칙에서 “${shown}${to.length > 1 ? '(조례마다 다름)' : ''}${euroRo(to[0])} 바꾼 이름이고, 지금 행정기구 조례·시행규칙에는 없습니다${hits.length > 1 ? ` (이 조에 ${hits.length}곳)` : ''} — 이름만 같은 다른 기관이 아니면 다음에 고칠 때 지금 이름으로 바꾸세요`,
      });
    }
  }
  return out;
}

/** 우리 자치법규 목록에서 행정기구 조례·시행규칙 (의회 사무기구는 뺀다) */
export const isOrgChart = (name) => /행정기구/.test(name) && !/의회/.test(name);

/**
 * 법제처에서 행정기구 조례·규칙의 지난 판을 받아 옛 이름 목록을 만든다
 * @param api { ordinanceVersions, getOrdinance }
 * @param progress (단계 'read'|'pick', 끝낸 판 수, 판 수, [몇 번째 자치법규, 모두 몇 건]) — 화면 진행 막대용. read: 지난 판을 받는 중, pick: 받은 부칙에서 바뀐 이름을 가려내는 중
 * @returns { dict, sources: [이름], versions: 받은 판 수 }
 */
export async function buildOrgDict({ home, list, api, prefixes = [], log = () => {}, progress = () => {} }) {
  const charts = list.filter((o) => isOrgChart(o.name)).slice(0, 4);
  if (!charts.length) return { dict: new Map(), sources: [], versions: 0 };
  const versions = [], current = [];
  for (const [ci, c] of charts.entries()) {
    const now = await api.getOrdinance(c.mst);
    current.push(now.articles.map((a) => `${a.title} ${a.text}`).join('\n'));
    const vs = await api.ordinanceVersions(now.name, home.org);
    log(`  옛 기관 이름: 「${now.name}」 지난 판 ${vs.length}개의 부칙을 읽는 중…`);
    for (const [k, v] of vs.entries()) {
      progress('read', k, vs.length, [ci, charts.length]);
      try {
        const o = v.mst === now.mst ? now : await api.getOrdinance(v.mst);
        versions.push({ effective: v.effective, addenda: (o.addenda ?? []).join('\n'), source: now.name });
      } catch { /* 한 판을 못 읽어도 나머지로 */ }
    }
  }
  return { dict: oldOrgNames(versions, current, prefixes, (k, n) => progress('pick', k, n)), sources: charts.map((c) => c.name), versions: versions.length };
}
