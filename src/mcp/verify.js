/**
 * MCP 도구 verify_citations — AI가 쓴 글(조례안·검토의견·보고서 등)의 법령·자치법규 인용이 실제로 맞는지 법제비서 규칙으로 대조한다.
 * 읽기 전용. 서버 AI는 부르지 않는다. 판정은 아래 기존 코드를 그대로 쓴다(여기서 새로 정하지 않는다).
 *
 *   인용 읽기        src/impact/citations.js citedLaws — 「」 인용, 조·항·호·목, “같은 법 시행령”·“같은 영”, (이하 “법”이라 한다) 약칭
 *   법령 찾기        src/law/api.js findLaw — 법제처 약칭명(「화관법」), 옛 이름(이름 바뀜·전부개정 여부)
 *   조·항·호 확인    src/checkup/index.js locIssue — 없는 조·항·호, 삭제된 조·항·호
 *   내용 확인        src/checkup/index.js contentDrift — 인용 뒤 이름이 지금 그 항·호에 없음
 *   분법·폐지        src/checkup/index.js splitFor(config/split-laws.json)·successorFor(config/successors.json)
 *   자치법규         src/ordinance/cite-check.js localOrgOf·closestName — 그 기관 현행 목록과 맞대기
 *
 * 여기서 더하는 것은 두 가지다.
 *   낫표 없이 적은 법령(“주차장법 제14조”) — AI 글에 흔해 「」를 씌워 읽는다. 못 찾으면 ✗가 아니라 ?로 둔다(이름을 잘못 끊었을 수 있음)
 *   숫자·금액·기간·조 제목 대조 — 인용 바로 뒤의 “1천만원 이하”·“30일 이내”·“(과태료)”가 그 조문에 없으면 ⚠(단정하지 않음)
 *
 * 내보내지 않는 것: 조례 담당 부서, 작업 기록, 설정 값. 응답은 아래 itemOut이 고른 칸만 담는다.
 */
import { citedLaws } from '../impact/citations.js';
import { findPrecedent, findConstDecision } from '../law/api.js';
import { citedCases, checkCase } from './case-cite.js';
import { parseArticle } from '../ordinance/structure.js';
import { findLaw, findAdminRule, listOrgOrdinances, getOrdinance, pastVersions, loadVersion, lawOc, maskOc, REGIONS } from '../law/api.js';
import { locIssue, contentDrift, splitFor, successorFor, lawNameKind } from '../checkup/index.js';
import { localOrgOf, closestName } from '../ordinance/cite-check.js';
import { compact } from '../bill/text.js';
import { iGa, eunNeun } from '../ordinance/josa.js';
import { kstToday } from '../config.js';
import { validDay, withOldNames } from './version.js';
import { CAUTION, ToolError, str, clampInt, dot, homeOf, withLaw, noteOf } from './common.js';

export const MAX_TEXT = 100_000; // 검증할 글 상한(글자)

/** 상태 — 표시 기호와 이름 */
export const STATUS = {
  ok: { mark: '✓', name: '있음' },
  noLaw: { mark: '✗', name: '법령 없음' },
  noLoc: { mark: '✗', name: '조·항·호 없음' },
  deleted: { mark: '✗', name: '삭제된 조문' },
  renamed: { mark: '⚠', name: '이름 바뀜' },
  split: { mark: '⚠', name: '나뉜 법' },
  drift: { mark: '⚠', name: '내용 다를 수 있음' },
  noCase: { mark: '⚠', name: '판례 못 찾음' },
  unknown: { mark: '?', name: '확인 못 함' },
};

// 자치법규 이름: “○○ 조례”, “○○ 조례 시행규칙”, 지자체 이름으로 시작하는 “○○ 규칙” (cite-check.js와 같은 규칙)
const SIGUNGU_HEAD = /^[가-힣]+(?:특별시|광역시|특별자치시|특별자치도|통합특별시|도|시|군|구)\s/;
const isLocal = (nm) => /조례(?:\s*시행규칙)?$/.test(nm) || (/규칙$/.test(nm) && !/시행규칙$/.test(nm) && SIGUNGU_HEAD.test(nm) && !/^도시\s/.test(nm));
const STATUTE = /(?:법|법률|(?<![훈요])령|시행규칙)$/;
const nameKey = (n) => compact(n).replace(/[ㆍ·•․]/g, '');
const hoKey = (l) => `${l.ho}${l.hoSub ? '의' + l.hoSub : ''}`;
// 가지번호는 “호” 뒤에 — 제2호의2 (제2의2호가 아니다)
const hoOf = (key) => { const [n, sub] = String(key).split('의'); return `제${n}호${sub ? '의' + sub : ''}`; };
const hoLabel = (l) => hoOf(hoKey(l));
const joLabel = (l) => `제${l.jo}조${l.joSub ? '의' + l.joSub : ''}`;
const MOK = '가나다라마바사아자차카타파하';
const locText = (l) => `${joLabel(l)}${l.hang ? `제${l.hang}항` : ''}${l.ho ? hoLabel(l) : ''}${l.ho && l.mok ? `${MOK[l.mok - 1] ?? ''}목` : ''}`;
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const cut = (s, n = 120) => {
  const all = String(s ?? '');
  // 아주 긴 줄은 앞부분만 다듬어도 n자를 넘으면 결과가 같다 (인용마다 줄 전체를 다시 다듬지 않게)
  const head = all.length > 4000 ? flat(all.slice(0, 4000)) : '';
  const t = head.length > n ? head : flat(all);
  return t.length > n ? t.slice(0, n) + '…' : t;
};
/** 인용 둘레의 글 — 한 줄에 인용이 여럿이면 늘 줄 앞머리만 보여 어느 인용인지 알 수 없던 것. 인용 앞 40자부터 */
const aroundCite = (context, name, loc) => {
  const t = flat(String(context ?? '')), q = `「${name}」`;
  let at = loc ? t.indexOf(`${q} ${loc}`) : -1;
  if (at < 0 && loc) at = t.indexOf(q + loc);
  if (at < 0) at = t.indexOf(q);
  return at <= 60 ? cut(t, 160) : '…' + cut(t.slice(at - 40), 160);
};
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';

// ── 낫표 없이 적은 법령 이름 ──────────────────────────────────────────────────────────────
// “주차장법 제14조”, “주차장법 시행령 제8조”, “화관법 제5조” — 한 낱말로 된 이름만(“공유재산 및 물품 관리법”처럼 띄어 쓴 이름은 끊는 자리를 몰라 건너뛴다)
const BARE = /(?<![가-힣ㆍ「」A-Za-z0-9])([가-힣ㆍ]{2,}(?:법률|법))(\s*시행(?:령|규칙))?(?=\s*제\s*\d+\s*조)/g;
const NOT_NAME = /^(?:같은|동|이|본|위|그|당해|해당|관계|관련|다른|각|방|기|용|수|해|편|요|어|문|비|화|특별)$/;
// 바로 앞 낱말이 이름의 앞부분일 수 있으면(“물품 관리법”, “도시 및 주거환경정비법”) 건너뛴다 — 조사·어미로 끝나는 낱말 뒤만 이름의 시작으로 본다
const BEFORE_OK = (b) => !b || /[()[\],.“”"'‘’·:;\-]$/.test(b) || /(?:은|는|이|가|을|를|에|의|와|과|로|며|고|서|면|도|만|나|여|라|게|데|니|지|요|다|된|한|른)$/.test(b);
/** 줄 하나 → 낫표를 씌운 줄과, 씌운 이름들 */
export function bracketBare(line) {
  const names = [];
  const text = line.replace(BARE, (all, nm, tail, at, whole) => {
    const before = whole.slice(Math.max(0, at - 12), at);
    if (NOT_NAME.test(nm.replace(/(?:법률|법)$/, '')) || lawNameKind(compact(nm)) !== 'yes') return all;
    if (!BEFORE_OK(before.replace(/\s+$/, ''))) return all;
    names.push(compact(nm + (tail ?? '')));
    return `「${nm}${tail ?? ''}」`;
  });
  return { text, names };
}

// ── 숫자·금액·기간 ────────────────────────────────────────────────────────────────────────
/** “1억 5천만”, “10,000,000”, “500만” → 수 */
export function koNumber(s) {
  let total = 0, section = 0, cur = 0;
  for (const m of String(s).replace(/[\s,]/g, '').matchAll(/(\d+(?:\.\d+)?)|([십백천만억조])/g)) {
    if (m[1]) { cur = Number(m[1]); continue; }
    const u = { 십: 10, 백: 100, 천: 1000 }[m[2]];
    if (u) { section += (cur || 1) * u; cur = 0; continue; }
    const big = { 만: 1e4, 억: 1e8, 조: 1e12 }[m[2]];
    total += (section + cur || 1) * big; section = 0; cur = 0;
  }
  return Math.round(total + section + cur);
}
const PERIOD_UNIT = { 일: '일', 개월: '개월', 월: '개월', 년: '년', 시간: '시간', 주: '주', 주일: '주', 분: '분' };
/**
 * 글 속 숫자 표현 → [{ key: 비교 열쇠, shown: 원래 글 }]
 *   금액(원) · 기간(일·개월·년·시간·주) · 비율(퍼센트·100분의) · 횟수·사람·배 — 날짜(2026. 1. 1., 1월 1일)는 뺀다
 */
export function numbersIn(text) {
  const t = String(text ?? '').replace(/(\d{4})\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})\s*\.?/g, ' ').replace(/\d{4}\s*년\s*\d{1,2}\s*월(?:\s*\d{1,2}\s*일)?/g, ' ').replace(/\d{1,2}\s*월\s*\d{1,2}\s*일/g, ' ');
  const out = [];
  const add = (key, shown) => { if (!out.some((x) => x.key === key)) out.push({ key, shown: shown.replace(/\s+/g, ' ').trim() }); };
  // 금액: 단위(십·백·천·만·억)로 끝나는 덩어리 여럿 + 마지막 수 — 덩어리마다 단위가 있어야 해 되짚기가 커지지 않는다
  for (const m of t.matchAll(/(?<![\d,.])((?:\d[\d,.]*\s*[십백천만억조]+\s*)*\d[\d,.]*\s*[십백천만억조]*)\s*원(?!장|칙|인|래|고|본|형|리|문)/g)) add(`원:${koNumber(m[1])}`, m[0]);
  for (const m of t.matchAll(/(?<![\d,.])(\d+(?:\.\d+)?)\s*(개월|주일|시간|일|년|주|분(?!의))(?=\s|[이을의에내까부전후마만동,.)]|$)/g)) {
    if (m[2] === '년' && Number(m[1]) >= 1900) continue;
    add(`기간:${Number(m[1])}${PERIOD_UNIT[m[2]]}`, m[0]);
  }
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(?:퍼센트|%|프로)/g)) add(`비율:${Number(m[1])}`, m[0]);
  for (const m of t.matchAll(/100\s*분의\s*(\d+(?:\.\d+)?)/g)) add(`비율:${Number(m[1])}`, m[0]);
  for (const m of t.matchAll(/(?<![\d.,])(\d+(?:,\d{3})*(?:\.\d+)?)\s*(명|회|배)(?![가-힣])/g)) add(`${m[2]}:${Number(m[1].replace(/,/g, ''))}`, m[0]);
  return out;
}

/**
 * 인용 위치 바로 뒤 글 — 다음 인용(제N조·「)이나 문장 끝 전까지, 80자 안. 한 문장에 같은 번호가 여러 번이면 이 법령을 가리킨 자리마다
 * (그 자리 앞의 가장 가까운 「이름」이 이 법령이거나 “같은 법·영·규칙”, 약칭일 때만 — 다른 법령의 같은 번호는 빼고)
 * @returns [{ title: 적은 조 제목|null, tail }]
 */
// 한 줄에 인용이 아주 많으면 자리마다 줄 전체를 다시 훑어 몇 분씩 서버가 멈춘다 — 이름 자리는 줄마다 한 번만 찾아 둔다(마지막 줄 하나만 기억)
const NAME_MARK = /「([^「」]+)」|(?:같은|(?<![가-힣])동)\s*(?:법|영|규칙)/g;
let marksOf = { ctx: null, marks: [] };
function nameMarks(ctx) {
  if (marksOf.ctx !== ctx) marksOf = { ctx, marks: [...ctx.matchAll(NAME_MARK)].map((m) => ({ end: m.index + m[0].length, name: m[1] ? compact(m[1]) : null })) };
  return marksOf.marks;
}
export function nearLoc(context, loc, display = '') {
  const pat = `제\\s*${loc.jo}\\s*조${loc.joSub ? `\\s*의\\s*${loc.joSub}` : ''}${loc.hang ? `\\s*제\\s*${loc.hang}\\s*항` : ''}${loc.ho ? `\\s*제\\s*${loc.ho}\\s*호${loc.hoSub ? `\\s*의\\s*${loc.hoSub}` : ''}` : ''}${loc.ho && loc.mok ? `\\s*${MOK[loc.mok - 1]}\\s*목` : ''}(?![\\d조항호의])`;
  const ctx = String(context ?? '');
  const want = compact(display);
  const out = [];
  const marks = nameMarks(ctx);
  let at = 0;
  for (const m of ctx.matchAll(new RegExp(pat, 'g'))) {
    while (at < marks.length && marks[at].end <= m.index) at++;
    const q = at ? marks[at - 1] : null; // 이 자리 앞의 가장 가까운 이름
    if (q?.name && want && q.name !== want && !want.startsWith(q.name)) continue;
    const rest = ctx.slice(m.index + m[0].length, m.index + m[0].length + 400); // 볼 것은 80자 안
    // 줄 맨 앞의 “제3조(평가기준)”은 그 글 자신의 조 머리이지 인용한 법의 조 제목이 아니다(2026. 12. 23.)
    if (!q && !ctx.slice(0, m.index).trim() && /^\s*\(/.test(rest)) continue;
    const title = rest.match(/^\s*\((?![^()]*(?:다|경우|한함|한정|(?:은|는|을|를)\s*(?:제외|포함)|\s포함)\.?\))([^()]{2,40})\)/)?.[1] ?? null; // “(보육시설은 제외한다)”는 제목이 아니다 // “제34조(과태료)”처럼 적은 조 제목
    const stop = rest.search(/제\s*\d+\s*조|「|(?<=다)\.|[①-⑳]/);
    out.push({ title, tail: rest.slice(0, stop < 0 ? 80 : Math.min(stop, 80)) });
  }
  return out;
}
/** 자리들 → { title: 지금 제목과 안 맞는 적은 제목|null, miss: 조문에 없는 숫자들 } */
function checkNear(nears, nowTitle, body) {
  const title = nears.map((n) => n.title).find((t) => t && titleMismatch(t, nowTitle, body)) ?? null;
  const miss = [];
  for (const n of nears) for (const x of numbersMissing(n.tail, body)) if (!miss.some((y) => y.key === x.key)) miss.push(x);
  return { title, miss };
}
const TITLE_STOP = new Set(['관한', '대한', '위한', '따른', '사항', '경우', '등']);
const titleWords = (t) => String(t ?? '').split(/[\sㆍ·,()「」]+|및|또는/).map((w) => w.replace(/(?:에서|에게|으로|에|의|과|와|을|를|은|는|이|가|등)$/, '')).filter((w) => w.length >= 2 && !TITLE_STOP.has(w));
/** 적은 조 제목 낱말이 지금 조 제목(또는 조문)과 하나도 겹치지 않으면 true */
export function titleMismatch(written, nowTitle, body = '') {
  const ws = titleWords(written);
  if (!ws.length || !nowTitle) return false;
  const hay = compact(`${nowTitle} ${String(body).split('\n')[0]}`).replace(/[·]/g, 'ㆍ');
  return !ws.some((w) => hay.includes(compact(w).replace(/[·]/g, 'ㆍ')));
}
/** 인용 뒤 숫자 가운데 조문 글에 없는 것 */
export function numbersMissing(tail, body) {
  const want = numbersIn(tail);
  if (!want.length) return [];
  const have = new Set(numbersIn(body).map((x) => x.key));
  return want.filter((x) => !have.has(x.key));
}

// ── 법령 조문 정보 ────────────────────────────────────────────────────────────────────────
const artOf = (law, loc) => (law.articles ?? []).find((a) => a.jo === loc.jo && (a.joSub || 0) === (loc.joSub || 0)) ?? null;
const unitOf = (law, loc) => law.structure?.[`${loc.jo}-${loc.joSub || 0}`] ?? null;
/** 근거 줄 — 인용한 항·호가 있으면 그 글, 없으면 조문 첫 줄 */
function evidenceOf(law, loc) {
  const a = artOf(law, loc), u = unitOf(law, loc);
  if (!a && !u) return null;
  const head = `${joLabel(loc)}${u?.title ? `(${u.title})` : a?.title ? `(${a.title})` : ''}`;
  let body = '';
  if (u?.texts && (loc.hang || loc.ho)) {
    const hang = loc.hang || Object.keys(u.hangs ?? {}).find((n) => (u.hangs[n] ?? []).includes(hoKey(loc)));
    body = (loc.ho ? u.texts[`${hang}-${hoKey(loc)}`] : u.texts[`${hang}-`]) ?? '';
  }
  if (!body && a) body = String(a.text).split('\n').map((l) => l.trim()).find((l, i) => l && !(i === 0 && /^제\d+조(?:의\d+)?\s*(?:\([^)]*\))?$/.test(l))) ?? '';
  body = String(body).split('\n')[0].replace(/^제\d+조(?:의\d+)?\s*(?:\([^)]*\))?\s*/, '');
  return cut(`${head} ${body}`, 140);
}
/** 없는 조·항·호일 때 실제로 있는 범위 */
export function rangeOf(law, loc, type) {
  const s = law.structure ?? {};
  if (type === 'missingArticle') {
    const u = s[`${loc.jo}-${loc.joSub || 0}`];
    if (u?.moved) return `${joLabel(loc)}는 번호만 남은 빈 조입니다${u.movedTo ? `(${u.movedTo}로 옮김)` : ''}.`;
    const jos = Object.keys(s).map((k) => k.split('-').map(Number)).filter(([j]) => j > 0);
    const max = Math.max(0, ...jos.map(([j]) => j));
    if (loc.joSub) return `이 법령에 ${joLabel(loc)}는 없습니다(${`제${loc.jo}조`}${s[`${loc.jo}-0`] ? '는 있음' : '도 없음'}).`;
    return max ? `이 법령은 제${max}조까지 있습니다.` : '이 법령에서 그 조를 찾지 못했습니다.';
  }
  const u = s[`${loc.jo}-${loc.joSub || 0}`];
  if (!u) return '';
  const hangs = Object.keys(u.hangs ?? {}).map(Number).filter((n) => n > 0).sort((a, b) => a - b);
  if (loc.hang && !(loc.hang in (u.hangs ?? {}))) return hangs.length ? `${joLabel(loc)}는 제${hangs.at(-1)}항까지 있습니다.` : `${joLabel(loc)}는 항으로 나뉘지 않았습니다.`;
  if (loc.ho) {
    const hang = loc.hang || 0;
    const pool = loc.hang ? u.hangs[loc.hang] ?? [] : Object.values(u.hangs ?? {}).flat();
    const where = loc.hang ? `${joLabel(loc)}제${loc.hang}항` : joLabel(loc);
    if (!pool.includes(hoKey(loc))) return pool.length ? `${where}${eunNeun(where)} ${hoOf(pool.at(-1))}까지 있습니다.` : `${where}에는 호가 없습니다.`;
    if (loc.mok && u.moks) {
      const moks = (loc.hang ? [hang] : Object.keys(u.hangs)).flatMap((n) => u.moks[`${n}-${hoKey(loc)}`] ?? []);
      return moks.length ? `${where}${hoLabel(loc)}${eunNeun(hoLabel(loc))} ${MOK[Math.max(...moks) - 1]}목까지 있습니다.` : `${where}${hoLabel(loc)}에는 목이 없습니다.`;
    }
  }
  return '';
}

/** 날짜 읽기 — “2025-03-01”, “2025. 3. 1.”, “20250301” → 'YYYY-MM-DD' (못 읽으면 null) */
export function readDay(v) {
  const s = str(v);
  if (!s) return null;
  const m = s.match(/^(\d{4})\s*[-.\/년]\s*(\d{1,2})\s*[-.\/월]\s*(\d{1,2})\s*(?:일자?|\.)?\s*(?:\([월화수목금토일]\))?$/) ?? s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (!m) return null;
  const d = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return validDay(+m[1], +m[2], +m[3]) ? d : null;
}

// ── 자치법규 조문 ─────────────────────────────────────────────────────────────────────────
/** 조례 조문에서 인용 위치 확인 → null(있음) | { type, why } */
function ordinanceLoc(ord, loc) {
  const a = ord.articles.find((x) => x.jo === loc.jo && (x.joSub || 0) === (loc.joSub || 0));
  if (!a) {
    const max = Math.max(0, ...ord.articles.map((x) => x.jo || 0));
    return { type: 'noLoc', why: max ? `이 자치법규는 제${max}조까지 있습니다.` : '이 자치법규에서 그 조를 찾지 못했습니다.' };
  }
  const body = String(a.text);
  if (/^\s*제\d+조(?:의\d+)?\s*(?:\([^)]*\))?\s*삭제/.test(body)) return { type: 'deleted', why: cut(body, 80) };
  if (loc.hang) {
    const marks = [...new Set([...body].filter((ch) => CIRCLED.includes(ch)).map((ch) => CIRCLED.indexOf(ch) + 1))].sort((x, y) => x - y);
    // 항으로 나뉘지 않은 조를 “제1항”이라 적은 것 — 법령 쪽과 같이 ‘있음’에 알림만
    if (!marks.length && loc.hang === 1) { const r = ordinanceLoc(ord, { ...loc, hang: 0 }); return r ?? { type: 'soleHang' }; }
    if (!marks.includes(loc.hang)) return { type: 'noLoc', why: marks.length ? `${joLabel(loc)}는 제${marks.at(-1)}항까지 있습니다.` : `${joLabel(loc)}는 항으로 나뉘지 않았습니다.` };
  }
  if (loc.ho) {
    let seg = body;
    if (loc.hang) { const from = body.indexOf(CIRCLED[loc.hang - 1]); const to = body.indexOf(CIRCLED[loc.hang]); seg = body.slice(from, to > from ? to : undefined); }
    const hos = [...seg.matchAll(/(?:^|\s)(\d+)(?:의(\d+))?\.\s/g)].map((m) => `${+m[1]}${m[2] ? '의' + +m[2] : ''}`);
    // 자치법규 본문은 호가 앞 글에 붙어 온다(“…긴급자동차2. 「장애인복지법」…”) — 번호가 1부터 차례로 이어지는 것만 호로 읽는다
    let last = 0;
    const glued = [...seg.matchAll(/(?<!\d)(?<!\d\.)(?<!\d{4}\.\s*)(?<!\d{4}\.\s*\d{1,2}\.\s*)(\d{1,3})(?:의(\d+))?\.(?!\d)/g)].filter((m) => (m[2] ? +m[1] === last : +m[1] === last + 1) && (last = +m[1])).map((m) => `${+m[1]}${m[2] ? '의' + +m[2] : ''}`);
    if (glued.length) hos.splice(0, hos.length, ...glued);
    // 앞 호가 숫자로 끝나 번호가 붙은 자리(“100분의 102. 누수 신고”)는 조문 나누기로 한 번 더 본다(대전광역시 상수도급수 조례 제44조, 2026. 12. 23.)
    const parsed = hos.includes(hoKey(loc)) ? [] : parseArticle(a, { glued: true }).units.filter((u) => u.level === 'ho' && (!loc.hang || u.loc.hang === loc.hang));
    if (parsed.length > hos.length) hos.splice(0, hos.length, ...parsed.map((u) => `${u.loc.ho}${u.loc.hoSub ? '의' + u.loc.hoSub : ''}`));
    if (!hos.includes(hoKey(loc))) return { type: 'noLoc', why: hos.length ? `그 자리에는 ${hoOf(hos.at(-1))}까지 있습니다.` : '그 자리에는 호가 없습니다.' };
    if (loc.mok) {
      const units = parseArticle(a, { glued: true }).units.filter((u) => u.level === 'mok' && u.loc.ho === loc.ho && (u.loc.hoSub || 0) === (loc.hoSub || 0) && (!loc.hang || u.loc.hang === loc.hang));
      if (!units.some((u) => u.loc.mok === loc.mok)) return { type: 'noLoc', why: units.length ? `그 호에는 ${MOK[Math.max(...units.map((u) => u.loc.mok)) - 1]}목까지 있습니다.` : '그 호는 목으로 나뉘지 않았습니다.' };
    }
  }
  return null;
}

/**
 * 글 속 인용 검증.
 * @param text 검증할 글
 * @param opts { home: 자치법규 이름에 지자체가 없을 때 쓸 기준(없으면 그런 인용은 ?), asOf: 'YYYY-MM-DD'(기본 오늘), today,
 *   keyless: 법제처 키 없음 여부(확인 못 함 까닭), lookups: 시험용 조회 함수 바꿔 끼우기 }
 * @returns { items: [...], counts }
 */
/**
 * “같은 조례 제13조제3항”ㆍ“같은 조례 시행규칙 제2조” — 그 줄 앞에서 인용한 조례 이름으로 읽는다(2026. 12. 23.)
 * 전에는 말없이 건너뛰어 없는 조를 인용해도 알리지 않았다. 앞에 조례 인용이 없으면 그대로 둔다
 */
export function sameOrdinance(line) {
  let last = null;
  return line.replace(/「([^」]*조례)(?:\s*시행규칙)?」|(?<![가-힣])(?:같은|동)\s*조례(\s*시행규칙)?(?=\s*(?:제\s*\d|별표))/g, (m, name, rule) => {
    if (name) { last = name; return m; }
    return last ? `「${last}${rule ? ' 시행규칙' : ''}」` : m;
  });
}

/**
 * AI가 쓴 글의 인용 꼴을 법제처 표기로 다듬어 읽는다(2026. 12. 23.) — 못 읽으면 법 이름만 ‘있음’으로 나와 없는 조를 확인한 것처럼 보였다.
 *   “**「건축법」** 제120조”, “| 「건축법」 | 제120조 |”, “「건축법」의 제120조”, “「건축법」 120조”ㆍ“§120”, “「건축법 제120조」”, 전각 숫자,
 *   “(이하 법이라 한다)”ㆍ“(이하 “법”)”, “제3조(정의) 및 제120조”ㆍ“제3조 단서 및 제120조”ㆍ“제3조~제120조”(뒤의 조에도 이름을 이어 붙인다)
 */
const STEP = '제\\d+조(?:의\\d+)?(?:제\\d+항)?(?:제\\d+호(?:의\\d+)?)?(?:[가나다라마바사아자차카타파하]목)?';
export function plainCites(line) {
  if (!/[「<'‘*§]|법|조례|규칙/.test(line)) return line;
  let t = line.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xFEE0)).replace(/\*\*|__(?=[「가-힣])|(?<=[」가-힣])__/g, '')
    .replace(/\(이하\s*["“'‘]?\s*([가-힣]{1,8}?)\s*["”'’]?\s*(?:이?라\s*(?:한다|함|칭한다|칭함|합니다))?\.?\)/g, (m, a) => (/["“'‘]|이?라\s*(?:한다|함|칭|합니다)/.test(m) ? `(이하 “${a}”이라 한다)` : m))
    .replace(/「([^「」]{1,80}?(?:법|법률|령|규칙|규정|조례))\s*(제\s*\d+\s*조[제\d조항호의\s가-하목]*)」/g, '「$1」 $2')
    .replace(/[<〈'‘"“]([가-힣ㆍ· ]{2,60}?(?:법|법률)(?:\s*시행(?:령|규칙))?)[>〉'’"”](?=\s*(?:제\s*)?\d+\s*조)/g, '「$1」')
    // “제11조의 3가지 요건”ㆍ“제28조의 2개 단서”의 숫자는 가지번호가 아니다
    .replace(/제\s*(\d+)\s*조(?:\s*의(?!\s+\d+\s*(?:가지|번째|단계|개월|차례|(?:개|건|종|명|차|배|년|천|만|억)(?=[^가-힣]|$|(?:을|를|이|은|는|과|와|로|에|씩|원|여)(?![가-힣]))))\s*(\d+)(?!\d|\s*[항호]))?/g, (_, a, b) => `제${a}조${b ? `의${b}` : ''}`)
    .replace(/(제\d+조(?:의\d+)?)\s*제?\s*(\d+)\s*항/g, '$1제$2항').replace(/((?:제\d+조(?:의\d+)?|항))\s*제?\s*(\d+)\s*호(?![가-힣]{2})/g, '$1제$2호')
    .replace(/(제\d+조(?:의\d+)?)([①-⑳])(?=\s*(?:에|의|을|를|은|는|과|와|및|또는|,|$))/g, (_, a, c) => `${a}제${CIRCLED.indexOf(c) + 1}항`)
    // 이름과 조 사이에 낀 말ㆍ표의 칸막이
    .replace(/」((?:\s*\([^()]*\))?)\s*(?:의|상의?|중|[,:：|])\s*(?=(?:제\s*|§\s*)?\d+\s*조|§\s*\d)/g, '」$1 ')
    .replace(/」((?:\s*\([^()]*\))?)\s*(?:§\s*(\d+)(?:조)?|(\d+)조(?!\s*(?:원|[\d,.]+\s*[십백천]*\s*[억만]|[십백천]*[억만])))/g, (_, p, a, b) => `」${p} 제${a ?? b}조`);
  if (!t.includes('「')) return t;
  // 제목ㆍ단서나 “내지ㆍ~”가 끼어 이어 읽지 못하는 뒤의 조에 법 이름을 붙인다
  const step = new RegExp(`\\s*(${STEP})(\\s*\\([^()「」]{1,40}\\))?(\\s*(?:본문|단서|전단|후단|각\\s*호(?:\\s*외의\\s*부분)?))?`, 'y');
  const join = /\s*(까지)?\s*(및|또는|,|ㆍ|·|와|과|나|이나|\/|~|∼|～|-|내지|부터)?\s*(?=제\d+[조항])/y;
  let out = '', at = 0;
  for (const m of t.matchAll(/「([^「」]{2,100})」(?:\s*시행(?:령|규칙))?(?:\s*\(이하[^()]*\))?/g)) {
    if (m.index < at) continue;
    out += t.slice(at, m.index + m[0].length);
    at = m.index + m[0].length;
    const nm = m[0].replace(/\s*\(이하[^()]*\)$/, '');
    let jo = null, odd = false, first = true;
    for (;;) {
      step.lastIndex = at;
      let s = step.exec(t), rel = null;
      if (!s && jo && !first) { const r = /\s*(제\d+항(?:제\d+호(?:의\d+)?)?)()()/y; r.lastIndex = at; s = r.exec(t); if (s) rel = s[1]; }
      if (!s) break;
      if (!rel) jo = s[1].match(/^제\d+조(?:의\d+)?/)[0];
      out += odd ? ` ${nm} ${rel ? jo + rel : s[1]}${s[2] ?? ''}${s[3] ?? ''}` : t.slice(at, at + s[0].length);
      at += s[0].length;
      first = false;
      join.lastIndex = at;
      const j = join.exec(t);
      if (!j) break;
      odd = !!(s[2] || s[3]) || /^(?:나|이나|\/|~|∼|～|-|내지)$/.test(j[2] ?? '');
      if (!j[2] && !(s[2] && /^제\d+항/.test(t.slice(at + j[0].length)))) break;
      out += odd && !j[2] ? ',' : t.slice(at, at + j[0].length);
      at += j[0].length;
    }
  }
  return out + t.slice(at);
}
/** 긴 줄을 문장 끝(없으면 빈칸)에서 나눈다 */
function pieces(s, max = 6000) {
  if (s.length <= max) return [s];
  const out = [];
  let rest = s;
  while (rest.length > max) {
    const head = rest.slice(0, max);
    const cutAt = Math.max(head.lastIndexOf('다. ') + 2, 0) > max / 2 ? head.lastIndexOf('다. ') + 2 : head.lastIndexOf(' 「') > max / 2 ? head.lastIndexOf(' 「') : head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : max;
    out.push(rest.slice(0, cutAt));
    rest = rest.slice(cutAt);
  }
  return [...out, rest];
}

export async function verifyCitations(text, { home = null, asOf = null, today = kstToday(), keyless = !lawOc(), lookups = {} } = {}) {
  const L = { findLaw, findAdminRule, listOrgOrdinances, getOrdinance, pastVersions, loadVersion, findPrecedent, findConstDecision, ...lookups };
  const day = asOf ?? today;
  const failWhy = (e) => (keyless ? '저장본에 없고 법제처 키가 없어 확인하지 못했습니다.' : `법제처 조회에 실패했습니다: ${cut(maskOc(e?.message ?? e), 80)}`);

  // 줄마다 조각 하나 — “같은 법”은 같은 줄 안에서만 앞 인용을 가리킨다
  const bare = new Set();
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const articles = [];
  const rawOf = new Map(); // 다듬어 읽은 줄 → 원래 글(보여 줄 때)
  const cases = [];
  lines.forEach((raw, i) => {
    if (!raw.trim()) return;
    for (const c of citedCases(raw)) cases.push({ ...c, where: `${i + 1}번째 줄`, sentence: cut(raw, 160) });
    const plain = plainCites(raw);
    if (plain !== raw) rawOf.set(`${i + 1}번째 줄`, raw);
    // 아주 긴 줄은 문장 끝에서 나눠 읽는다 — 한 줄 10만 자에 인용이 몰리면 20초 넘게 멈추던 것
    for (const piece of pieces(plain)) {
      const { text: t, names } = bracketBare(piece);
      names.forEach((n) => bare.add(n));
      articles.push({ label: `${i + 1}번째 줄`, title: '', text: sameOrdinance(t) });
    }
  });

  const memo = new Map();
  const once = (k, fn) => { if (!memo.has(k)) memo.set(k, fn().then((v) => ({ v }), (e) => ({ e }))); return memo.get(k); };
  const lawAt = async (display) => {
    const found = await once(`law|${compact(display)}`, () => L.findLaw(display));
    if (found.e || !found.v) return found;
    if (day >= (found.v.law.effective ?? '')) return found;
    // 기준일이 현행 시행일 앞이면 그날 시행 중이던 판으로
    const past = await once(`past|${found.v.law.mst}|${day}`, async () => {
      const list = await withOldNames(await L.pastVersions(found.v.law), found.v.law, [found.v.renamedFrom, found.v.law.previousName], (l) => L.pastVersions(l));
      const v = list.find((x) => x.effective && x.effective <= day);
      return v ? { law: await L.loadVersion(v), version: v } : null;
    });
    if (past.e) return past;
    if (!past.v) return { v: { ...found.v, noVersion: true } };
    // 그날 이름이 인용한 이름과 같으면 그때는 바뀌기 전이다
    const nameThen = compact(past.v.law.name);
    return { v: { law: { ...past.v.law, link: found.v.law.link }, current: found.v.law, renamedFrom: nameThen === compact(display) ? null : found.v.renamedFrom ?? (compact(found.v.law.name) === compact(display) ? display : null), // 지금 이름으로 적었어도 그날 이름이 달랐으면 알린다
      abbrev: found.v.abbrev, wholeRevision: found.v.wholeRevision, then: past.v.version } };
  };

  // 같은 줄에서 같은 인용이 되풀이되면 뒤 글 대조는 한 번만 — 결과가 같다
  const nearSeen = new Map(); // 줄 글 → (이름|자리 → 결과)
  const near = (c, loc, shown, title, body) => {
    const m = nearSeen.get(c.context) ?? new Map();
    nearSeen.set(c.context, m);
    const k = `${shown}|${JSON.stringify(loc)}`;
    if (!m.has(k)) m.set(k, checkNear(nearLoc(c.context, loc, shown), title, body));
    return m.get(k);
  };

  const items = [];
  const seen = new Map();
  // 같은 인용·같은 판정은 한 번만(나온 횟수를 센다). 같은 조라도 적은 제목·숫자가 달라 판정이 다르면 따로
  const push = (at, item) => {
    const key = `${at}|${item.status}|${item.why ?? ''}`;
    if (seen.has(key)) { seen.get(key).count++; return; }
    item.count = 1;
    seen.set(key, item);
    items.push(item);
  };

  for (const c of citedLaws({ articles })) {
    const shown = String(c.display ?? c.name).replace(/\s+/g, ' ').trim();
    if (lawNameKind(compact(shown)) === 'no' && !isLocal(shown)) continue;
    if (c.pastVersion) continue; // 공포번호로 옛 판을 밝힌 인용은 현행과 맞대지 않는다
    const where = c.article?.label ?? null;
    const quote = (loc) => aroundCite(rawOf.get(where) ?? c.context, shown, loc ? locText(loc) : '');
    const locs = (c.locs ?? []).filter((l) => l.jo && !l.annex && !l.inRange);
    const base = (loc) => ({ cited: `「${shown}」${loc ? ' ' + locText(loc) : ''}`, where, sentence: quote(loc), ...(c.sameRef ? { note: `“${c.sameRef.word}”을(를) 앞 인용 「${shown.replace(/\s*시행(?:령|규칙)$/, '')}」${c.sameRef.word.includes('시행') || /영|규칙/.test(c.sameRef.word) ? '의 하위법령' : ''}으로 읽었습니다${c.sameRef.guessed ? '(짐작 — 원문에서 가리키는 법령을 확인하세요)' : ''}.` } : {}), ...(/^약칭/.test(c.via ?? '') ? { note: `글에서 정한 ${c.via}을(를) 「${shown}」로 읽었습니다.` } : {}) });
    const keyOf = (loc) => `${compact(shown)}|${loc ? locText(loc) : ''}`;
    // 별표ㆍ부칙은 맞대지 않는다 — 이름만 확인했다고 밝힌다
    const aside = (x) => { const s = String(x.context ?? ''), i = s.indexOf(`「${shown}」`), m = i < 0 ? null : s.slice(i + shown.length + 2).match(/^\s*(별표\s*\d*|부칙(?:\s*제\d+조)?|별지)/); return m ? ` 이름만 확인했고 ${m[1].trim()}은(는) 대조하지 않았습니다.` : ''; };
    const forEachLoc = (fn) => (locs.length ? locs.forEach(fn) : fn(null));

    // ── 자치법규 ──
    if (isLocal(shown)) {
      let at = localOrgOf(shown);
      let fullName = shown;
      if (!at && home) { at = { sidoKey: home.sidoKey, sido: home.sidoName, org: home.org }; fullName = `${home.ordPrefix ?? home.org} ${shown}`; }
      if (!at || !REGIONS[at.sidoKey]) {
        forEachLoc((loc) => push(keyOf(loc), { ...base(loc), status: 'unknown', why: '자치법규 이름에 지자체가 없어 어느 기관 것인지 모릅니다. jurisdiction에 지자체를 넣거나 「대전광역시 ○○ 조례」처럼 전체 제명을 적어 주세요.' }));
        continue;
      }
      let got = await once(`list|${at.org}`, () => L.listOrgOrdinances(at.org, at.sidoKey));
      if (!got.e && !got.v?.length && at.org !== at.sido) { at = { ...at, org: at.sido }; got = await once(`list|${at.org}`, () => L.listOrgOrdinances(at.org, at.sidoKey)); }
      if (got.e || !got.v?.length) { forEachLoc((loc) => push(keyOf(loc), { ...base(loc), status: 'unknown', why: got.e ? failWhy(got.e) : `${at.org} 자치법규 목록을 받지 못했습니다.` })); continue; }
      const hit = got.v.find((o) => nameKey(o.name) === nameKey(fullName)) ?? got.v.find((o) => nameKey(o.name) === nameKey(shown));
      if (!hit) {
        const best = closestName(fullName, got.v.map((o) => o.name), at.org);
        const guessed = fullName !== shown;
        forEachLoc((loc) => push(keyOf(loc), guessed && !best
          ? { ...base(loc), status: 'unknown', why: `지자체 이름 없이 적어 「${fullName}」(으)로 찾았지만 없습니다. 다른 기관의 자치법규라면 전체 제명을 적어 주세요.` }
          : { ...base(loc), status: 'noLaw', why: `${at.org} 현행 자치법규에서 찾지 못했습니다.${best ? ` 「${best.name}」인지 확인하세요.` : ' 제명을 확인하세요.'}`, ...(best ? { candidates: [best.name] } : {}) }));
        continue;
      }
      const link = `https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=${encodeURIComponent(hit.mst)}`;
      if (!locs.length) { push(keyOf(null), { ...base(null), status: 'ok', why: `현행 자치법규에 있습니다(시행 ${dot(hit.effective)}).${aside(c)}`, link, ...(hit.name !== shown ? { nowName: hit.name } : {}) }); continue; }
      const ord = await once(`ord|${hit.mst}`, () => L.getOrdinance(hit.mst));
      for (const loc of locs) {
        if (ord.e) { push(keyOf(loc), { ...base(loc), status: 'unknown', why: `자치법규는 있지만 조문을 받지 못했습니다. ${failWhy(ord.e)}`, link }); continue; }
        const bad0 = ordinanceLoc(ord.v, loc), sole = bad0?.type === 'soleHang', bad = sole ? null : bad0;
        const a = ord.v.articles.find((x) => x.jo === loc.jo && (x.joSub || 0) === (loc.joSub || 0));
        const ev = a ? cut(`${a.label}${a.title ? `(${a.title})` : ''} ${String(a.text).replace(/^\s*제\d+조(?:의\d+)?\s*(?:\([^)]*\))?\s*/, '')}`, 140) : null;
        if (bad) { push(keyOf(loc), { ...base(loc), status: bad.type, why: bad.type === 'deleted' ? '삭제된 조입니다.' : bad.why, evidence: bad.type === 'deleted' ? bad.why : ev, link }); continue; }
        const { title: tm, miss } = near(c, loc, shown, a?.title, a?.text ?? '');
        if (miss.length || tm) push(keyOf(loc), { ...base(loc), status: 'drift', why: [tm ? `적은 조 제목 “${tm}”과(와) 지금 조 제목 “${a.title}”이(가) 다릅니다.` : '', miss.length ? `인용 뒤에 적은 ${miss.map((x) => `“${x.shown}”`).join(', ')}이(가) 그 조문에 없습니다.` : ''].filter(Boolean).join(' '), evidence: ev, link });
        else push(keyOf(loc), { ...base(loc), status: 'ok', ...(sole ? { why: `${joLabel(loc)}는 항으로 나뉘지 않은 조입니다. “제1항”은 빼고 적어도 됩니다.` } : {}), evidence: ev, link });
      }
      continue;
    }

    // ── 법령 ──
    const wasBare = bare.has(compact(shown));
    const soft = lawNameKind(compact(shown)) === 'soft'; // 「사용방법」처럼 강조로 쓴 낱말일 수 있는 이름 — 찾을 때만 법령으로
    const split = splitFor(c.name) ?? splitFor(shown);
    const found = await lawAt(shown);
    if (found.e) { forEachLoc((loc) => push(keyOf(loc), { ...base(loc), status: 'unknown', why: failWhy(found.e) })); continue; }
    let r = found.v;
    if (!r && soft) continue;
    if (!r) {
      // 분법·폐지 목록에 있는 옛 이름
      if (split) { forEachLoc((loc) => push(keyOf(loc), { ...base(loc), status: 'split', why: `${split.date ? `${split.date} ` : ''}법이 나뉘었습니다. 인용한 내용이 어느 법으로 갔는지 확인하세요.`, candidates: [split.continued, ...split.also].filter(Boolean), evidence: cut(split.basis, 140) || null })); continue; }
      const succ = successorFor(c.name) ?? successorFor(shown);
      if (succ) { forEachLoc((loc) => push(keyOf(loc), { ...base(loc), status: 'noLaw', why: `폐지된 법령입니다${succ.year ? `(${succ.year})` : ''}. 지금은 「${succ.to}」${succ.note ? ` — ${succ.note}` : ''}.`, candidates: [succ.to] })); continue; }
      // 법률·대통령령이 아니면(규정·지침·고시) 행정규칙에서도 찾는다
      if (!STATUTE.test(shown)) {
        const ad = await once(`admin|${compact(shown)}`, () => L.findAdminRule(shown));
        if (!ad.e && ad.v) { forEachLoc((loc) => push(keyOf(loc), loc ? { ...base(loc), status: 'unknown', why: '행정규칙(고시·지침 등)이라 이름만 확인했고 조·항은 대조하지 못했습니다.' } : { ...base(null), status: 'ok', why: '행정규칙(고시·지침 등)으로 있습니다.' })); continue; }
        if (ad.e) { forEachLoc((loc) => push(keyOf(loc), { ...base(loc), status: 'unknown', why: failWhy(ad.e) })); continue; }
      }
      forEachLoc((loc) => push(keyOf(loc), wasBare
        ? { ...base(loc), status: 'unknown', why: `낫표 없이 적은 “${shown}”을(를) 법령 이름으로 찾지 못했습니다. 이름을 잘못 끊어 읽었을 수 있습니다. 「」 안에 정식 제명을 적어 다시 확인하세요.` }
        : { ...base(loc), status: 'noLaw', why: '현행 법령에서 이 이름을 찾지 못했습니다(약칭·옛 이름도 찾아봄). 법령명을 확인하세요.' }));
      continue;
    }
    const law = r.law;
    const lawLink = law.link ?? null;
    const extra = { ...(r.abbrev ? { nowName: law.name, note: `“${shown}”은(는) 약칭입니다. 정식 제명은 「${law.name}」입니다.` } : {}), ...(r.noVersion ? { note: `기준일(${dot(day)})에 시행 중이던 판을 찾지 못해 현행(${dot(law.effective)} 시행)으로 확인했습니다.` } : {}), ...(r.then ? { asOfNote: `기준일(${dot(day)})에 시행 중이던 판(${dot(r.then.effective)} 시행)으로 확인했습니다.` } : {}) };
    const renamed = r.renamedFrom && compact(r.renamedFrom) !== compact(law.name);
    // 나뉜 법을 옛 이름으로 인용: 이름이 이어진 법의 같은 번호가 같은 내용이라는 보장이 없어 조·항은 단정하지 않는다
    if (split && renamed) { forEachLoc((loc) => push(keyOf(loc), { ...base(loc), status: 'split', why: `${split.date ? `${split.date} ` : ''}법이 나뉘었습니다. 이름을 이어받은 법은 「${split.continued ?? law.name}」이고, 내용 일부는 ${split.also.map((n) => `「${n}」`).join(', ')}(으)로 옮겨 갔습니다. 인용한 내용이 어느 법으로 갔는지 확인하세요.`, candidates: [split.continued ?? law.name, ...split.also].filter(Boolean), nowName: law.name, evidence: cut(split.basis, 140) || null, link: lawLink })); continue; }
    if (renamed) {
      forEachLoc((loc) => {
        const ev = loc ? evidenceOf(law, loc) : null;
        const t = loc && !r.wholeRevision ? locIssue(law, loc) : null;
        const why = `${r.then ? '기준일에 시행 중이던 판의' : '지금'} 이름은 「${law.name}」입니다(${dot(law.effective)} 시행).${r.wholeRevision ? ' 그 사이 전부개정이 있어 조 번호가 바뀌었을 수 있습니다. 지금 법에서 같은 내용의 조를 찾아 인용하세요.' : ''}${t && t !== 'soleHang' ? ` 지금 법에서는 ${locText(loc)}${iGa(locText(loc))} ${t.startsWith('deleted') ? '삭제되었습니다' : '없습니다'}.` : ''}`;
        push(keyOf(loc), { ...base(loc), status: 'renamed', why, nowName: law.name, ...(ev ? { evidence: ev } : {}), link: lawLink });
      });
      continue;
    }
    if (!locs.length) { push(keyOf(null), { ...base(null), status: r.noVersion ? 'unknown' : 'ok', why: `현행 법령입니다(${dot(law.effective)} 시행).${aside(c)}`, link: lawLink, ...extra }); continue; }
    for (const loc of locs) {
      const t = locIssue(law, loc);
      const ev = evidenceOf(law, loc);
      const link = lawLink ? `${lawLink}/${encodeURIComponent(joLabel(loc))}` : null;
      // 이름은 그대로인데 내용 일부가 다른 법으로 옮겨 간 법(분법) — 없는 조·항은 옮겨 갔을 수 있다
      if (split && t && t !== 'soleHang') { push(keyOf(loc), { ...base(loc), status: 'split', why: `현행 법령에 ${locText(loc)}${iGa(locText(loc))} ${t.startsWith('deleted') ? '삭제되었습니다' : '없습니다'}. ${split.date ? `${split.date} ` : ''}법이 나뉘어 내용 일부가 ${split.also.map((n) => `「${n}」`).join(', ')}(으)로 옮겨 갔습니다. 인용한 내용이 어느 법에 있는지 확인하세요.`, candidates: [law.name, ...split.also], evidence: cut(split.basis, 140) || null, link: lawLink, ...extra }); continue; }
      if (t === 'missingArticle' || t === 'missingPart') { push(keyOf(loc), { ...base(loc), status: 'noLoc', why: rangeOf(law, loc, t) || '현행 법령에 그 조·항·호가 없습니다.', ...(t === 'missingPart' && ev ? { evidence: ev } : {}), link: lawLink, ...extra }); continue; }
      if (t === 'deletedArticle' || t === 'deletedPart') { push(keyOf(loc), { ...base(loc), status: 'deleted', why: t === 'deletedArticle' ? '삭제된 조입니다.' : '삭제된 항·호입니다.', evidence: ev, link, ...extra }); continue; }
      // 번호는 있다 — 인용 뒤 숫자·조 제목·이름이 그 조문과 맞는지
      const a = artOf(law, loc);
      const { title: tm, miss } = near(c, loc, shown, unitOf(law, loc)?.title ?? a?.title, a?.text ?? '');
      const d = contentDrift(law, loc, c.context);
      const whys = [
        tm ? `적은 조 제목 “${tm}”과(와) 지금 조 제목 “${unitOf(law, loc)?.title ?? a?.title}”이(가) 다릅니다.` : '',
        miss.length ? `인용 뒤에 적은 ${miss.map((x) => `“${x.shown}”`).join(', ')}이(가) 그 조문에 없습니다${/시행령|시행규칙/.test(law.name) ? '' : '(금액·기간이 시행령이나 별표에 있을 수도 있습니다)'}.` : '',
        d ? `인용 뒤 “${d.word}”이(가) 지금 그 항·호에 없습니다${d.elsewhere.length ? `(같은 조 ${d.elsewhere.join(', ')}에 있음 — 번호가 밀렸을 수 있음)` : ''}.` : '',
      ].filter(Boolean);
      if (whys.length) push(keyOf(loc), { ...base(loc), status: 'drift', why: whys.join(' '), evidence: ev, link, ...extra });
      else if (r.noVersion) push(keyOf(loc), { ...base(loc), status: 'unknown', why: '현행 법령에는 있으나 기준일에 시행 중이던 판을 찾지 못해 그때도 있었는지 확인하지 못했습니다.', evidence: ev, link, ...extra });
      else push(keyOf(loc), { ...base(loc), status: 'ok', ...(t === 'soleHang' ? { why: `${joLabel(loc)}는 항으로 나뉘지 않은 조입니다. “제1항”은 빼고 적어도 됩니다.` } : {}), evidence: ev, link, ...extra });
    }
  }
  // ── 판례(사건번호) ── 같은 사건번호는 한 번만 찾는다
  const caseLook = {
    findPrecedent: async (no) => { const r = await once(`prec|${no}`, () => L.findPrecedent(no)); if (r.e) throw r.e; return r.v ?? []; },
    findConstDecision: async (no) => { const r = await once(`detc|${no}`, () => L.findConstDecision(no)); if (r.e) throw r.e; return r.v ?? []; },
  };
  for (const c of cases) {
    let r;
    try { r = await checkCase(c, caseLook); } catch (e) { r = { status: 'unknown', why: failWhy(e) }; }
    push(`판례|${c.caseNo}|${c.court ?? ''}|${c.date ?? ''}|${c.kind ?? ''}`, { cited: c.shown, where: c.where, sentence: c.sentence, ...r });
  }
  const counts = Object.fromEntries(Object.keys(STATUS).map((k) => [k, items.filter((x) => x.status === k).length]));
  return { items, counts };
}

/** 항목 하나 → 응답에 담을 칸만 */
function itemOut(x) {
  const s = STATUS[x.status];
  return {
    표시: s.mark,
    상태: s.name,
    인용: x.cited,
    ...(x.count > 1 ? { 나온_횟수: x.count } : {}),
    위치: x.where,
    ...(x.why ? { 설명: x.why } : {}),
    ...(x.nowName ? { 지금_이름: x.nowName } : {}),
    ...(x.candidates?.length ? { 후보: x.candidates } : {}),
    ...(x.evidence ? { 근거: x.evidence } : {}),
    ...(x.asOfNote ? { 기준일_판: x.asOfNote } : {}),
    ...(x.note ? { 참고: x.note } : {}),
    원문주소: x.link ?? null,
    글: x.sentence,
  };
}
const ORDER = { noLaw: 0, noLoc: 0, deleted: 0, renamed: 1, split: 1, drift: 1, noCase: 1, unknown: 2, ok: 3 };

/** 결과 → 응답 객체 (시험에서 꾸민 결과를 넣어 볼 수 있게 따로 둔다) */
export function verifyOut({ items, counts }, { asOf, today, max = 100 } = {}) {
  const bad = counts.noLaw + counts.noLoc + counts.deleted;
  const warn = counts.renamed + counts.split + counts.drift + counts.noCase;
  const sorted = items.map((x, i) => ({ x, i })).sort((a, b) => ORDER[a.x.status] - ORDER[b.x.status] || a.i - b.i).map((e) => e.x);
  const shown = sorted.slice(0, max);
  return {
    요약: items.length
      ? `인용 ${items.length}개 중 문제 ${bad + warn}개(✗ ${bad}, ⚠ ${warn})${counts.unknown ? `, 확인 못 함 ${counts.unknown}개` : ''}, 맞음 ${counts.ok}개`
      : '글에서 법령·자치법규·판례 인용을 찾지 못했습니다. 「」 안에 제명을 적은 인용(예: 「주차장법」 제14조)과 사건번호를 적은 판례(예: 대법원 2018. 5. 15. 선고 2016두57984 판결)를 확인합니다.',
    기준일: `${dot(asOf ?? today)}${asOf && asOf !== today ? '' : ' (오늘)'}`,
    상태별: Object.fromEntries(Object.entries(STATUS).map(([k, s]) => [`${s.mark} ${s.name}`, counts[k]]).filter(([, n]) => n)),
    한눈에: shown.map((x) => `${STATUS[x.status].mark} ${x.cited}${x.where ? ` (${x.where})` : ''} — ${STATUS[x.status].name}${x.why ? `: ${x.why}` : ''}`),
    인용: shown.map(itemOut),
    ...(sorted.length > max ? { 더_있음: `인용 ${sorted.length}개 가운데 문제가 큰 차례로 ${max}개만 보였습니다. max_items를 늘려 다시 불러 주세요.` } : {}),
    고치는_법: '✗는 고쳐야 합니다. ⚠는 원문을 열어 확인하세요. ?는 법제비서가 확인하지 못한 것이니 원문 주소나 법제처에서 직접 확인하세요.',
  };
}

/** MCP 도구 본체 */
async function verifyTool(args) {
  const text = String(args.text ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u200b-\u200d\u2060\ufeff]/g, ''); // 보이지 않는 글자
  if (!text.trim()) throw new ToolError('검증할 글(text)을 넣어 주세요. 예) 「주차장법」 제14조제2항에 따라 …');
  if (text.length > MAX_TEXT) throw new ToolError(`글이 너무 깁니다(${text.length.toLocaleString()}자). ${MAX_TEXT.toLocaleString()}자 이하로 나눠 넣어 주세요.`);
  const home = str(args.jurisdiction) ? homeOf(args.jurisdiction) : null;
  const today = kstToday();
  let asOf = null;
  if (str(String(args.as_of ?? ''))) {
    asOf = readDay(String(args.as_of));
    if (!asOf) throw new ToolError('기준일(as_of)을 읽지 못했습니다. 2025-03-01 또는 2025. 3. 1. 처럼 적어 주세요.');
    if (asOf >= today) asOf = null; // 오늘이나 앞날은 현행으로
  }
  const max = clampInt(args.max_items, 100, 1, 300);
  const { result, notes, failed } = await withLaw(() => verifyCitations(text, { home, asOf, today }));
  if (failed) return { 요약: `인용을 확인하지 못했습니다. ${failed}`, ...noteOf(notes), 주의: CAUTION };
  return {
    ...verifyOut(result, { asOf, today, max }),
    ...(home ? { 기준_지자체: home.org, ...(home.note ? { 이름_읽은_방법: home.note } : {}) } : {}),
    ...(str(args.as_of) && !asOf ? { 알림: '기준일이 오늘이거나 앞날이라 현행 법령으로 확인했습니다.' } : {}),
    ...noteOf(notes),
    주의: `${CAUTION} 숫자·금액 대조는 인용 바로 뒤 글과 그 조문 글을 맞댄 것이라 ⚠로만 둡니다.`,
  };
}

export const VERIFY_TOOLS = [
  {
    name: 'verify_citations',
    description: 'AI가 쓴 글의 법령 인용을 마지막에 꼭 확인하세요. 조례안·검토의견·보고서 글을 넣으면 「주차장법」 제14조제2항, 같은 법 시행령 제8조, 「○○ 조례」 제5조 같은 인용마다 '
      + '✓ 있음 / ✗ 법령 없음 / ✗ 조·항·호 없음 / ✗ 삭제된 조문 / ⚠ 이름 바뀜 / ⚠ 나뉜 법 / ⚠ 내용 다를 수 있음(인용 뒤 금액·기간·조 제목이 그 조문에 없음) / ? 확인 못 함 을 근거(조문 첫 줄)와 원문 주소와 함께 돌려준다. '
      + '대법원 2018. 5. 15. 선고 2016두57984 판결, 헌법재판소 2017헌바127 결정 같은 판례 인용도 사건번호로 법제처 판례·헌재결정례에서 찾아 법원·선고일·판결/결정이 맞는지 본다(⚠ 판례 못 찾음). '
      + '지어낸 근거를 막는 빠른 확인용이다. 조례안 전체 점검은 start_draft_check를 쓴다. 읽기 전용. 법제처 키가 없으면 저장본에 있는 법령만 확인한다.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: '검증할 글(인용이 든 글 전체). 예) 「주차장법」 제32조제1항에 따라 50만원 이하의 과태료를 부과한다.' },
        jurisdiction: { type: 'string', description: '자치법규 인용을 확인할 지자체(선택). 「주차장 조례」처럼 지자체 없이 적은 조례를 이 지자체 것으로 찾는다. 예) 대전광역시, 대전 서구' },
        as_of: { type: 'string', description: '기준일(선택, 기본 오늘). 이 날 시행 중이던 법령 판으로 확인한다. 예) 2024-03-01' },
        max_items: { type: 'integer', description: '인용을 몇 개까지 보일지 (기본 100, 최대 300). 문제가 큰 것부터 보인다', minimum: 1, maximum: 300 },
      },
      required: ['text'],
    },
    run: verifyTool,
  },
];
