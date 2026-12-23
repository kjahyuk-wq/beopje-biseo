/**
 * MCP 도구 recent_law_changes — 바뀐 법령 알림 (읽기 전용, 서버 AI 없음)
 * “지난 30일 동안 개정·시행된 법령 가운데 우리 조례가 인용한 것은? 어디를 봐야 하나?”
 *
 * 자료 (새로 판정하지 않고 있는 것을 잇는다)
 *   바뀐 법령     저장된 검진 결과(out/stats, src/checkup/stats.js batchResult)의 lawVersions — 검진 때 본 법령마다 현행 판의 시행일.
 *                시행일이 기간 안인 것이 그 기간에 개정·시행된 법령이다(법제처 조회 없음).
 *   인용한 곳     영향 지도와 같은 역방향 색인(src/mcp/impact.js buildIndex·impactOf).
 *   고칠 필요     건강검진 판정(src/report/checkup-items.js checkupItems)을 그 법령 항목만 골라 같은 칸으로.
 *   새로 생긴 곳  알림판 ‘바뀐 것’(src/checkup/history.js weeklyChanges)을 같은 기간으로.
 *   바뀐 조문     법제처 신구법 비교(src/law/api.js getOldAndNew) — 영향 큰 순 30개(또는 보여 줄 수)까지 받아 대조한 뒤 줄 세운다. 못 받으면 빼고 알린다.
 * 법령이 많으면 영향 큰 순(고쳐야 할 것 → 확인이 필요한 것 → 바뀐 조를 인용한 곳 → 인용한 자치법규 수)으로 자른다.
 * 내보내지 않는 것: 담당 부서, 작업 기록, 설정 파일 값.
 */
import { lawKey, getOldAndNew, recentLaws, findLaw } from '../law/api.js';
import { batchResult } from '../checkup/stats.js';
import { weeklyChanges } from '../checkup/history.js';
import { checkupItems } from '../report/checkup-items.js';
import { BUCKET_UI } from '../report/checkup-items-view.js';
import { kstToday } from '../config.js';
import { validDay } from './version.js';
import { buildIndex, indexProgress, impactOf } from './impact.js';
import { movedOf } from '../upstream/index.js';
import { delegations, locText } from '../checkup/index.js';
import { loadMinistries } from '../checkup/ministries.js';
import { localGovProvisions } from '../impact/assess.js';
import { iGa, euroRo, eunNeun } from '../ordinance/josa.js';
import { ToolError, str, clampInt, dot, homeOf, withLaw, noteOf } from './common.js';
import { readPre, preForMcp } from '../prewatch.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (day, n) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const cut = (s, n = 300) => { const t = String(s ?? '').replace(/[ \t]+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
const lawLink = (name) => `https://www.law.go.kr/법령/${encodeURIComponent(name)}`;
const boxOf = (x) => (x.fold ? 4 : x.bucket);


/**
 * 기간 안에 시행된 법령 — lawVersions { 이름(띄어쓰기 없음): { v: 'm…', eff } } 에서 법령(m)만.
 * 옛 이름과 지금 이름이 같은 판(v)을 가리키면 한 법령으로 묶는다 → [{ keys: [이름 열쇠…], eff }]
 */
export function changedLaws(r, from, to) {
  const byV = new Map();
  for (const [key, v] of Object.entries(r?.lawVersions ?? {})) {
    if (!/^m/.test(String(v?.v ?? '')) || !v.eff || v.eff < from || v.eff > to) continue;
    const g = byV.get(v.v) ?? { keys: [], eff: v.eff };
    if (!g.keys.includes(lawKey(key))) g.keys.push(lawKey(key));
    byV.set(v.v, g);
  }
  return [...byV.values()];
}

/**
 * 공포만 되고 시행 전인 개정 — 기간 안에 공포된 판(api.recentLaws) 가운데 시행일이 오늘 뒤이고 우리가 인용한 법령(lawVersions에 있는 것)의 것.
 * 이름이 바뀔 판(새 이름으로 공포)은 법령ID(lawVersions의 id)로 잇는다.
 * @returns [{ keys, eff: 시행 예정일, prom: 공포일, future: true, next: 새 이름|null, kind }]
 */
export function upcomingLaws(r, rows, today) {
  const V = Object.entries(r?.lawVersions ?? {}).filter(([, v]) => /^m/.test(String(v?.v ?? '')));
  const out = new Map();
  for (const row of rows ?? []) {
    if (!row?.effective || row.effective <= today) continue;
    const hit = V.find(([k, v]) => lawKey(k) === lawKey(row.name) || (row.lawId && v.id && String(v.id) === String(row.lawId)));
    if (!hit) continue;
    const ver = hit[1].v;
    if (out.has(ver) && out.get(ver).eff <= row.effective) continue;
    const keys = [...new Set(V.filter(([, v]) => v.v === ver).map(([k]) => lawKey(k)))];
    out.set(ver, { keys, eff: row.effective, prom: row.promulgated || null, future: true, next: keys.includes(lawKey(row.name)) ? null : row.name, kind: row.kind || null });
  }
  return [...out.values()];
}

/** 검진한 날 뒤에 시행된 개정 — 검진 때 적어 둔 시행일보다 늦고 오늘까지 시행된 판(공포일ㆍ시행일 목록에서) */
export function enforcedSince(r, rows, from, today) {
  const V = Object.entries(r?.lawVersions ?? {}).filter(([, v]) => /^m/.test(String(v?.v ?? '')));
  const out = new Map();
  for (const row of rows ?? []) {
    if (!row?.effective || row.effective > today || row.effective < from) continue;
    const hit = V.find(([k, v]) => lawKey(k) === lawKey(row.name) || (row.lawId && v.id && String(v.id) === String(row.lawId)));
    if (!hit || !hit[1].eff || row.effective <= hit[1].eff || (row.mst && hit[1].v === `m${row.mst}`)) continue;
    const ver = hit[1].v;
    if (out.has(ver) && out.get(ver).eff >= row.effective) continue;
    out.set(ver, { keys: [...new Set(V.filter(([, v]) => v.v === ver).map(([k]) => lawKey(k)))], eff: row.effective, prom: row.promulgated || null, kind: row.kind || null });
  }
  return [...out.values()];
}

/** 그 법령의 건강검진 항목 — 인용 오류·위임 공백·훈령 인용 가운데 이 법령 것만 골라 같은 판정 함수로 */
function itemsOf(r, keys) {
  const mine = (x) => keys.includes(lawKey(x.law));
  return checkupItems({
    issues: (r.issues ?? []).filter(mine), gaps: (r.gaps ?? []).filter(mine),
    ...(r.directives && !r.directives.error ? { directives: { issues: (r.directives.issues ?? []).filter(mine) } } : {}),
  });
}

/** 바뀐 조문 한 줄 — 신설·삭제·개정 */
const changeKind = (a) => (!a.old ? '신설' : /^\s*제\d+조(?:의\d+)?\s*삭제/.test(a.new) || /^\s*(?:제\d+조(?:의\d+)?\s*)?삭제\s*<[^>]*>\s*$/.test(a.new) ? '삭제' : '개정');

// ── 바뀐 조 대조: 번호는 남고 내용이 옮겨 갔거나, 인용한 조가 없어졌거나, 조례가 기댄 위임ㆍ이름ㆍ숫자가 바뀐 곳 → ‘확인’ (우리 판단) ──
// 내용만 바뀐 개정(“할 수 있다” → “하여야 한다”)은 지금처럼 ‘바뀐 조를 인용한 곳’(대조)에 둔다. 고쳐야 함으로는 올리지 않는다
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
const plain = (t) => String(t ?? '').replace(/<[^>]*>/g, ' ').replace(/\[[^\]]*\]/g, ' ').replace(/·/g, 'ㆍ');
const flat = (t) => plain(t).replace(/[\s「」“”"'‘’]/g, '');
const isGone = (t) => /^\s*(?:[①-⑳]|\d+(?:의\d+)?\.)?\s*삭제\s*$/.test(plain(t));
const bodyOf = (t) => flat(String(t ?? '').replace(/^\s*(?:[①-⑳]|\d+(?:의\d+)?\.)\s*/, ''));
const termOf = (t) => plain(t).match(/[“"]([^”"]{1,30})[”"]/)?.[1] ?? null;

/** 조문 글 → 항(번호 0 = 항 없음)마다 { text, hos: 호 번호 → 글 } — 번호가 차례대로 이어질 때만 항ㆍ호로 읽는다(날짜ㆍ금액 숫자에 속지 않게) */
export function partsOf(text) {
  const t = plain(text).replace(/^\s*제\d+조(?:의\d+)?\s*(?:\([^)]*\))?/, '');
  const marks = [];
  for (let i = 0; i < t.length; i++) { const h = CIRCLED.indexOf(t[i]) + 1; if (h && h === (marks.at(-1)?.[1] ?? 0) + 1) marks.push([i, h]); }
  const segs = marks.length ? marks.map(([i, h], k) => [h, t.slice(i, marks[k + 1]?.[0] ?? t.length)]) : [[0, t]];
  const out = new Map();
  for (const [h, seg] of segs) {
    const hos = new Map(), at = [];
    let last = 0;
    for (const m of seg.matchAll(/(?:^|\s)(\d+)(?:의(\d+))?\.\s/g)) {
      const n = +m[1], sub = m[2] ? +m[2] : 0;
      if (sub ? n !== last : n !== last + 1) continue;
      last = n;
      at.push([m.index + (m[0].length - m[0].trimStart().length), sub ? `${n}의${sub}` : String(n)]);
    }
    at.forEach(([i, k], j) => hos.set(k, seg.slice(i, at[j + 1]?.[0] ?? seg.length).trim()));
    out.set(h, { text: seg.trim(), hos });
  }
  return out;
}
/** 인용한 항ㆍ호의 글과 같은 자리의 다른 항ㆍ호 */
function partAt(parts, loc) {
  const h = loc.hang || (parts.has(0) ? 0 : 1);
  const H = parts.get(h);
  if (!H) return null;
  if (!loc.ho) return { text: H.text, label: `제${h}항`, others: [...parts].filter(([k]) => k && k !== h).map(([k, v]) => [`제${k}항`, v.text]) };
  const key = loc.hoSub ? `${loc.ho}의${loc.hoSub}` : String(loc.ho);
  if (!H.hos.has(key)) return null;
  return { text: H.hos.get(key), label: `제${key}호`, others: [...H.hos].filter(([k]) => k !== key).map(([k, v]) => [`제${k}호`, v]) };
}
/** 항ㆍ호까지 인용한 곳 — 그 자리 글이 다른 번호로 옮겨 갔거나, 없어졌거나, 정의한 이름이 바뀌었으면 까닭 글 */
function partDrift(a, loc, law) {
  const O = partAt(partsOf(a.old), loc), N = partAt(partsOf(a.new), loc);
  if (!O || isGone(O.text)) return null;
  const at = `${law} ${locText(loc)}`;
  if (!N || isGone(N.text)) return [`${at}${iGa(at)} 이번 개정으로 ${N ? '삭제되었습니다' : '없어졌습니다'}.`, '그 내용이 어디로 갔는지 보고 인용을 고칠지 확인하세요.'];
  const ob = bodyOf(O.text);
  if (bodyOf(N.text) === ob) return null;
  const ot = termOf(O.text), nt = termOf(N.text);
  const moved = N.others.find(([, t]) => bodyOf(t) === ob || (ot && ot !== nt && termOf(t) === ot));
  if (moved) return [`${at}의 내용이 ${moved[0]}${euroRo(moved[0])} 옮겨 갔습니다. 지금 ${O.label}${eunNeun(O.label)} 다른 내용입니다.`, '인용한 번호를 고칠지 확인하세요.'];
  if (ot && nt && ot !== nt) return [`${at}의 “${ot}”${iGa(ot)} “${nt}”${euroRo(nt)} 바뀌었습니다.`, '조례에 적은 이름과 인용을 고칠지 확인하세요.'];
  return null;
}
/** 인용 바로 뒤에 적은 이름 — “제8조에 따른 한국생활시설공단에” → 한국생활시설공단 */
const NOUN_STOP = /^(?:사항|경우|기준|절차|방법|범위|규정|대상|업무|사업|시설|계획|자|것|바|내용|조치|용도)$/;
function nameAfter(context, loc) {
  const p = `제\\s*${loc.jo}\\s*조${loc.joSub ? `\\s*의\\s*${loc.joSub}` : ''}(?:\\s*제\\s*\\d+\\s*항)?(?:\\s*제\\s*\\d+\\s*호(?:\\s*의\\s*\\d+)?)?(?:\\s*[가-하]\\s*목)?`;
  const m = String(context ?? '').match(new RegExp(`${p}(?![\\d조항호의])\\s*(?:에\\s*따른|에서\\s*정한|에서\\s*정하는|에\\s*규정된)\\s+([가-힣ㆍ·]+)`));
  if (!m) return null;
  let w = m[1].replace(/·/g, 'ㆍ');
  if (w.length > 3) w = w.replace(/(?:으로|에게|에서|에는|과|와|을|를|이|가|은|는|의|에|로|도)$/, '');
  return w.length >= 2 && !NOUN_STOP.test(w) ? w : null;
}
const NUM = /\d[\d,]*(?:\.\d+)?\s*(?:만\s*원|억\s*원|천\s*원|원|명|개월|일|년|시간|퍼센트|%|제곱미터|㎡|킬로미터|미터|세)/g;
/**
 * 바뀐 조(a)를 인용한 곳 하나(loc, 조례 문장 context) → [문제, 할 일] | null
 * @param ctx { articles: 바뀐 조 목록, whole: 전부개정, law: ‘법’·‘영’처럼 줄 앞에 붙일 말 }
 */
export function citeDrift(a, loc, context, { articles = [], whole = false, law = '법' } = {}) {
  const at = `${law} ${a.label}`;
  if (changeKind(a) === '삭제') return [`${at}${iGa(at)} 이번 개정으로 삭제되었습니다${loc.inRange ? '(범위로 인용한 조 가운데 하나)' : ''}.`, '그 내용이 어디로 갔는지 보고 인용을 고칠지 확인하세요.'];
  const mv = movedOf(a, articles);
  if (mv) return [`${at}(${mv.title})${iGa(at)} ${mv.label}${euroRo(mv.label)} 옮겨 갔습니다. 지금 ${a.label}${eunNeun(a.label)} 다른 내용입니다.`, '인용한 조 번호를 고칠지 확인하세요.'];
  if (loc.hang || loc.ho) { const p = partDrift(a, loc, law); if (p) return p; }
  // 조례 위임이 거두어졌거나 지방자치단체가 맡던 일이 바뀜 — 입법예고 검토(src/impact/assess.js)와 같은 규칙
  const pick = (t) => (loc.hang || loc.ho ? partAt(partsOf(t), loc)?.text : null) ?? plain(t);
  const lg = localGovProvisions([{ type: 'replace', loc: null, pairs: [[pick(a.old), pick(a.new)]], body: [] }]).find((x) => x.kinds.some((k) => ['위임 없어짐', '사무 바뀜', '사무 없어짐'].includes(k)));
  if (lg) return lg.kinds.includes('위임 없어짐')
    ? [`${at}${iGa(at)} 조례에 맡기던 사항을 거두었습니다.`, '이 위임에 기대어 정한 조례 조문을 정비할지 확인하세요.']
    : [`${at}에서 지방자치단체가 맡던 일이 바뀌었습니다(${lg.keywords.join(', ')}).`, '조례 조문이 지금 법과 맞는지 확인하세요.'];
  const w = nameAfter(context, loc);
  if (w && flat(a.old).includes(flat(w)) && !flat(a.new).includes(flat(w))) return [`조례가 인용 뒤에 적은 “${w}”${iGa(w)} 개정된 ${at}에 없습니다.`, '이름이 바뀌었는지 보고 조례 문구를 고칠지 확인하세요.'];
  const nums = [...new Set((String(context ?? '').match(NUM) ?? []).map((n) => n.replace(/\s+/g, '')))];
  const lost = nums.filter((n) => flat(a.old).includes(n) && !flat(a.new).includes(n));
  if (lost.length) return [`조례에 적은 “${lost[0]}”${iGa(lost[0])} 개정된 ${at}에는 없습니다(상한이나 기준이 바뀌었을 수 있음).`, '조례의 숫자가 지금 법의 범위 안인지 확인하세요.'];
  if (whole) return [`법이 전부개정되어 ${a.label}의 번호와 내용이 바뀌었을 수 있습니다.`, '개정된 법에서 같은 내용의 조를 찾아 인용을 확인하세요.'];
  return null;
}
/** 시행 전 개정의 까닭 글 — 앞으로 바뀔 일로 */
const futurize = (t) => t.replace('이번 개정으로 ', '').replace(/지금 법/g, '시행될 법').replace(/바뀌었을/g, '바뀔').replace(/지금 /g, '시행되면 ').replace(/삭제되었습니다/g, '삭제됩니다').replace(/없어졌습니다/g, '없어집니다').replace(/옮겨 갔습니다/g, '옮겨 갑니다')
  .replace(/바뀌었습니다/g, '바뀝니다').replace(/거두었습니다/g, '거둡니다').replace(/개정된 법/g, '개정될 법');
/** 감시가 바뀐 조 대조로 만든 항목 — 건강검진 항목과 같은 꼴(칸: 확인이 필요한 것) */
const watchItem = (ord, at, [prob, todo]) => ({ id: `watch|${ord.link}|${at}|${prob}`, bucket: 2, n: 1, src: 'watch', group: { key: 'o' + ord.link, name: ord.name, kind: ord.kind ?? '', link: ord.link ?? '', dept: '' }, where: at, prob, todo });
/** 법이 지방자치단체 규칙에 새로 맡긴 조 — 규칙은 의회 의결이 없어 참고로 알린다(2026. 12. 16. 판단) */
const RULE_DELEG = /(?:지방자치단체|시ㆍ도|시ㆍ군ㆍ구|자치구|특별자치시|특별자치도)의?\s*규칙으로\s*정/;

/** 법령 하나 → 응답 (detail: 바뀐 조문까지 받아 온 것) */
function lawOut(L, { per }) {
  const n = (b) => L.items.filter((x) => boxOf(x) === b).reduce((m, x) => m + x.n, 0);
  return {
    법령: L.name,
    ...(L.old.length ? { 옛_이름으로_인용: L.old } : {}),
    시행일: dot(L.eff),
    ...(L.future ? { 시행_예정: `시행 예정(시행일 ${dot(L.eff)})${L.prom ? ` — ${dot(L.prom)} 공포` : ''}`, ...(L.next ? { 바뀔_이름: L.next } : {}) } : {}),
    ...(L.diff?.after?.kind || L.kind ? { 개정_구분: L.diff?.after?.kind ?? L.kind } : {}),
    판단: L.verdict,
    영향받는_자치법규_수: L.groups.length,
    건강검진: { [BUCKET_UI[1].title]: n(1), [BUCKET_UI[2].title]: n(2), [BUCKET_UI[3].title]: n(3) },
    ...(L.diff ? {
      바뀐_조문: L.diff.articles.slice(0, per).map((a) => ({ 조문: a.label, ...(a.title ? { 제목: a.title } : {}), 바뀜: changeKind(a), 전: cut(a.old) || null, 후: cut(a.new) || null })),
      ...(L.diff.articles.length > per ? { 바뀐_조문_더_있음: `${L.diff.articles.length - per}개 조 더 있습니다.` } : {}),
      바뀐_조를_인용한_곳: L.hit.slice(0, per).map((h) => ({ 자치법규: h.ord.name, 조문: h.at, 인용한_조: h.law, 원문주소: h.ord.link })),
      바뀐_조를_인용한_곳_수: L.hit.length,
      ...(L.hit.length > per ? { 인용한_곳_더_있음: `${L.hit.length - per}곳 더 있습니다.` } : {}),
    } : L.newLaw ? {} : { 바뀐_조문: null, 바뀐_조문_알림: L.diffNote }),
    ...(L.notes?.length ? { 알림: L.notes } : {}),
    영향받는_자치법규: L.groups.slice(0, per).map((g) => ({
      자치법규: g.ord.name,
      인용_조문: [...new Set(g.cites.map((c) => c.article.label))].slice(0, 10),
      ...(g.basis ? { 위임_조례: '목적 조에 이 법을 적은 자치법규' } : {}),
      원문주소: g.ord.link,
    })),
    ...(L.groups.length > per ? { 자치법규_더_있음: `${L.groups.length - per}건 더 있습니다. ordinance_impact로 이 법령을 넣어 보세요.` } : {}),
    ...(L.items.length ? {
      검진_항목: L.items.slice(0, per).map((x) => ({ 자치법규: x.group.name, 조문: x.where || null, 칸: BUCKET_UI[boxOf(x)].title, 문제: x.prob, 이렇게_하세요: x.todo })),
      ...(L.items.length > per ? { 검진_항목_더_있음: `${L.items.length - per}건 더 있습니다.` } : {}),
    } : {}),
    ...(L.fresh ? { 최근_검진에서_새로_생긴_곳: { 곳수: L.fresh.places, 까닭: L.fresh.reason } } : {}),
    원문주소: lawLink(L.name),
  };
}

const DEFAULT_API = { batchResult, buildIndex, indexProgress, getOldAndNew, weeklyChanges, recentLaws, findLaw, today: kstToday, readPre };
const ENACTED = '300201'; // 법제처 제개정 종류 코드: 제정
const NEW_LAWS = 20; // 새 법(제정)을 열어 조례 위임을 볼 수 — 법제처 조회를 아끼려고
const GOV_ORG = '정부조직법';
const inPeriod = (d, from, to) => !!d && d >= from && d <= to;

// 시간 상한 — 키가 있으면 자치법규 수백 건을 하나씩 받아 색인을 만드는 데 몇 분이 걸려, 부른 쪽이 60초에 끊고 아무 답도 못 받았다(2026. 12. 22.)
// 도구로 부르면 이 안에 그때까지 본 것과 못 본 것을 나눠 답한다. 새벽 작업(src/law-watch.js)은 상한 없이 끝까지 본다
export const LIMIT_MS = 45_000;
const LATE = Symbol('시간 넘음');
/** p를 until(시각)까지만 기다린다 — 넘으면 LATE (p는 뒤에서 이어 돈다) */
async function within(p, until) {
  if (until === Infinity) return p;
  let tm;
  const late = new Promise((r) => { tm = setTimeout(() => r(LATE), Math.max(0, until - Date.now())); });
  try { return await Promise.race([p, late]); } finally { clearTimeout(tm); }
}
const someOf = (names, n = 50) => ({ 건수: names.length, 이름: names.slice(0, n), ...(names.length > n ? { 더_있음: `${names.length - n}건 더 있습니다.` } : {}) });

/** 도구 본체 — api는 시험에서 가짜로 바꿔 넣는다. limitMs: 전체 시간 상한(기본 없음) */
export async function recentLawChanges(args, api = DEFAULT_API, { limitMs = Infinity } = {}) {
  const began = Date.now();
  const by = (part) => (limitMs === Infinity ? Infinity : began + limitMs * part); // 단계마다 여기까지
  const home = homeOf(args.jurisdiction);
  const today = api.today();
  const since = str(args.since);
  if (since && (!DAY.test(since) || !validDay(...since.split('-').map(Number)))) throw new ToolError(`since는 YYYY-MM-DD로 적어 주세요: “${since}”`);
  if (since > today) throw new ToolError(`since가 오늘(${dot(today)})보다 뒤입니다: “${since}”`);
  const days = clampInt(args.days, 30, 1, 365);
  const from = since || addDays(today, -days);
  const top = clampInt(args.max_laws, 10, 1, 30);
  const per = clampInt(args.max_items, 5, 1, 20);
  const only = str(args.law).replace(/^「|」$/g, '');
  const r = api.batchResult(home.org);
  if (!r) throw new ToolError(`“${home.org}”의 검진 결과가 저장본에 없습니다. 건강검진을 한 번 돌린 뒤 다시 불러 주세요.`);
  const base = { 지자체: home.org, ...(home.note ? { 이름_읽은_방법: home.note } : {}), 기간: `${dot(from)} ~ ${dot(today)}`, 검진일: dot(r.judgedAt ?? r.date) };
  if (!r.lawVersions) return { ...base, 결과: '이 검진 결과에는 법령 시행일 기록이 없어 바뀐 법령을 고르지 못했습니다. 건강검진을 다시 돌려 주세요.' };

  const inForce = changedLaws(r, from, today);
  let changed = [...inForce];
  let enforced = null, live = false; // 검진 뒤 시행된 것까지 센 목록, 법제처 목록을 받았는지
  const pick = (list) => (only ? list.filter((c) => c.keys.some((k) => k.includes(lawKey(only)))) : list);
  const { result, notes, failed } = await withLaw(async () => {
    const watchNotes = [];
    const unseen = { newLaws: [], cites: [], diffs: [], ords: 0, ordNames: [], late: false }; // 못 본 것 — ‘없음’으로 보이지 않게 이름과 건수로 밝힌다
    // 공포만 되고 시행 전인 개정, 우리가 아직 인용하지 않은 새 법 — 법제처 공포일ㆍ시행일 범위 검색(못 받으면 그렇다고 알린다)
    let promulgated = [], enacted = [], nowInForce = [];
    if (api.recentLaws) {
      try {
        const anc = await within(api.recentLaws({ from, to: today, by: 'anc' }), by(0.25));
        if (anc === LATE) throw LATE;
        promulgated = anc;
        enacted = promulgated.filter((x) => x.kind === '제정');
        const ef = await within(api.recentLaws({ from, to: today, by: 'ef', kind: ENACTED }), by(0.25));
        if (ef === LATE) throw LATE;
        enacted = [...enacted, ...ef];
        // 검진한 날부터 오늘까지 시행된 개정(공포는 더 일찍 된 것도) — 검진 때 시행일만 보면 빠진다
        const checked = String(r.judgedAt ?? r.date ?? '').slice(0, 10);
        if (DAY.test(checked) && checked <= today) {
          const late = await within(api.recentLaws({ from: checked > from ? checked : from, to: today, by: 'ef' }), by(0.25));
          if (late === LATE) throw LATE;
          nowInForce = [...promulgated, ...late];
          live = true;
        }
      } catch (e) {
        if (e === LATE) unseen.late = true;
 watchNotes.push('공포만 되고 시행 전인 개정과 새로 제정된 법은 법제처 목록을 받지 못해 보지 못했습니다.');
      }
    }
    for (const u of enforcedSince(r, nowInForce, from, today)) {
      const same = changed.find((c) => c.keys.some((k) => u.keys.includes(k)));
      if (same) Object.assign(same, { eff: u.eff, prom: u.prom, kind: u.kind });
      else changed.push(u);
    }
    enforced = [...changed];
    for (const u of upcomingLaws(r, promulgated, today)) {
      const same = changed.find((c) => c.keys.some((k) => u.keys.includes(k)));
      if (same) same.after = u; // 이미 이 기간에 시행된 개정이 있는 법령 — 시행 예정 개정은 한 줄로 알린다
      else changed.push(u);
    }
    const cited = new Set(Object.keys(r.lawVersions).map(lawKey));
    // 우리 자치법규 색인 — 볼 법령이 있을 때만 만든다. 처음이면 오래 걸리므로 먼저 시작해 두고 아래 조회와 함께 돌린다
    let indexing = null;
    const startIndex = () => { if (!indexing) { indexing = Promise.resolve(api.buildIndex(home)); indexing.catch(() => {}); } };
    if (changed.length) startIndex();
    const seenNew = new Set();
    for (const e of enacted) {
      if (cited.has(lawKey(e.name)) || seenNew.has(lawKey(e.name)) || !api.findLaw) continue;
      seenNew.add(lawKey(e.name));
      if (seenNew.size > NEW_LAWS || Date.now() >= by(0.45)) { unseen.newLaws.push(e.name); continue; }
      try {
        const got = await within(api.findLaw(e.name), by(0.45));
        if (got === LATE) { unseen.late = true; unseen.newLaws.push(e.name); continue; }
        const law = got?.law;
        if (!law) unseen.newLaws.push(e.name);
        const dl = law ? delegations(law, home) : [];
        if (dl.length) changed.push({ keys: [lawKey(e.name)], eff: e.effective, prom: e.promulgated, future: e.effective > today, kind: '제정', newLaw: { name: law.name, deleg: dl } });
      } catch { unseen.newLaws.push(e.name); /* 한 법을 못 읽어도 나머지로 */ }
    }
    // 옛 중앙부처 이름 — 부처 개편(config/ministries.json 날짜)이 기간 안이거나, 「정부조직법」이 이 기간에 바뀌며 그 이름을 바꿨으면 「정부조직법」 줄로
    const ministryRows = (r.terms ?? []).flatMap((g) => (g.items ?? []).filter((x) => x.kind === 'ministry' && x.ministry).map((x) => ({ g, x })));
    if (ministryRows.length) {
      const dated = new Set(loadMinistries().filter((m) => inPeriod(m.date, from, today)).map((m) => m.old));
      let gov = null;
      try { gov = await within(api.getOldAndNew(GOV_ORG), by(0.5)); } catch { gov = null; }
      if (gov === LATE) { gov = null; unseen.late = true; unseen.diffs.push(GOV_ORG); }
      const govEff = gov?.after?.effective;
      const govOn = inPeriod(govEff, from, today) && !!gov?.articles?.length;
      const olds = govOn ? gov.articles.map((a) => flat(a.old)).join('|') : '', news = govOn ? gov.articles.map((a) => flat(a.new)).join('|') : '';
      const mine = ministryRows.filter(({ x }) => dated.has(x.ministry.old) || (govOn && olds.includes(x.ministry.old) && x.ministry.new.some((nw) => news.includes(nw))));
      if (mine.length) {
        const byOrd = new Map();
        for (const { g, x } of mine) byOrd.set(g.ordinance, [...(byOrd.get(g.ordinance) ?? []), x]);
        const its = checkupItems({ terms: [...byOrd].map(([ordinance, items]) => ({ ordinance, items })) });
        const govKey = lawKey(GOV_ORG);
        const same = changed.find((c) => c.keys.includes(govKey));
        if (same) same.extra = its;
        else changed.push({ keys: [govKey], eff: govOn ? govEff : loadMinistries().filter((m) => dated.has(m.old)).map((m) => m.date).sort().at(-1), extra: its, name: GOV_ORG });
      }
    }
    changed = pick(changed);
    // 색인을 기다린다 — 시간을 넘으면 지금까지 읽은 자치법규만으로 보고, 못 읽은 것은 밝힌다(색인은 뒤에서 이어 만든다)
    let src = { idx: new Map(), total: 0, failed: [] };
    if (changed.length) {
      startIndex();
      const got = await within(indexing, by(0.7));
      if (got === LATE) {
        unseen.late = true;
        src = api.indexProgress?.(home) ?? { idx: new Map(), total: null, failed: [], left: [] };
      } else src = got;
      unseen.ordNames = [...(src.left ?? []), ...(src.failed ?? [])];
      unseen.ords = src.total === null ? null : unseen.ordNames.length; // null: 자치법규 목록부터 못 받음
      if (unseen.ords !== 0) watchNotes.push(src.total === null ? '우리 자치법규 목록을 시간 안에 받지 못해 인용한 곳을 찾지 못했습니다.' : `우리 자치법규 ${src.total}건 가운데 ${unseen.ords}건을 읽지 못했습니다. 인용한 곳이 더 있을 수 있습니다.`);
    }
    const partial = unseen.ords !== 0;
    const byKey = new Map();
    for (const [k, list] of src.idx) byKey.set(lawKey(k), list);
    // 그 기간 알림판 ‘바뀐 것’ — 법령별로 새로 생긴 곳
    let week = null;
    try { week = api.weeklyChanges(home.org, { window: since ? Math.max(1, Math.round((Date.parse(today) - Date.parse(from)) / 864e5)) : days }); } catch { week = null; }
    const freshBy = new Map((week?.has ? week.groups : []).map((g) => [lawKey(g.law), g]));
    const laws = [];
    for (const c of changed) {
      // 옛 이름으로 인용한 법령 — 지금 이름(검진의 ‘이름 바뀜’ 판정)을 앞에 두고, 바뀐 조문도 지금 이름으로 찾는다
      const now = (r.issues ?? []).find((x) => c.keys.includes(lawKey(x.law)) && x.type === 'renamed' && x.current)?.current ?? null;
      const keys = now ? [lawKey(now), ...c.keys.filter((k) => k !== lawKey(now))] : c.keys;
      const idx = new Map(keys.map((k) => [k, byKey.get(k) ?? []]));
      const entries = keys.flatMap((k) => idx.get(k));
      const items = [...itemsOf(r, keys), ...(c.extra ?? [])];
      if (c.newLaw) {
        // 새 법이 조례에 맡긴 사항 — 우리가 아직 인용하지 않았어도 ‘확인’(위임사항 확인 화면에서도 볼 수 있다)
        const ordLike = { name: `「${c.newLaw.name}」`, link: lawLink(c.newLaw.name) };
        for (const d of c.newLaw.deleg) items.push(watchItem(ordLike, d.label, [`새 법이 조례에 맡겼습니다${d.optional ? '(정하지 않아도 되는 위임)' : ''}: “${cut(d.sentence, 120)}”`, '우리 조례에 이미 정했는지 보고, 없으면 제정이나 정비를 검토하세요. 위임사항 확인 화면에서도 볼 수 있습니다.']));
      }
      if (!entries.length && !items.length) { // 우리 자치법규가 인용하지 않은 법령 — 못 읽은 자치법규가 있으면 ‘없음’이라 하지 않는다
        if (partial) unseen.cites.push(c.name ?? now ?? c.keys[0]);
        continue;
      }
      const named = (r.issues ?? []).concat(r.gaps ?? []).find((x) => keys.includes(lawKey(x.law)));
      const name = c.newLaw?.name ?? c.name ?? now ?? (idx.get(keys[0])[0]?.c.display ?? entries[0]?.c.display ?? named?.law ?? keys[0]);
      const old = now ? [...new Set(entries.filter((e) => lawKey(e.c.name) !== keys[0]).map((e) => e.c.display))] : [];
      const groups = impactOf(idx, keys, null).map((g) => ({ ...g, cites: g.cites.filter((x) => !x.kind) })).filter((g) => g.cites.length || g.basis);
      groups.sort((a, b) => b.basis - a.basis || b.cites.length - a.cites.length || a.ord.name.localeCompare(b.ord.name, 'ko'));
      const fresh = keys.map((k) => freshBy.get(k)).filter(Boolean);
      const after = c.after ? [`시행 예정 개정도 있습니다(시행일 ${dot(c.after.eff)}${c.after.next ? `, 이름이 「${c.after.next}」${euroRo(c.after.next)} 바뀜` : ''}).`] : [];
      laws.push({
        eff: c.eff, prom: c.prom ?? null, future: !!c.future, next: c.next ?? null, kind: c.kind ?? null, newLaw: !!c.newLaw, keys, name, old, renamed: !!now, idx, groups, items, hit: [], notes: after,
        fresh: fresh.length ? { places: fresh.reduce((m, g) => m + g.places, 0), reason: fresh.map((g) => g.reason).join(' · ') } : null,
      });
    }
    const n = (L, b) => L.items.filter((x) => boxOf(x) === b).reduce((m, x) => m + x.n, 0);
    const rank = (a, b) => n(b, 1) - n(a, 1) || n(b, 2) - n(a, 2) || b.hit.length - a.hit.length || b.groups.length - a.groups.length || a.name.localeCompare(b.name, 'ko');
    laws.sort(rank);
    // 바뀐 조문은 보여 줄 수(top)보다 넉넉히(30개까지) 먼저 받아 대조한 뒤 줄 세운다 (법제처 조회는 이것뿐)
    //   top개로 먼저 자르면 줄 세울 때 바뀐 조 인용(hit)이 모두 0이라, 바뀐 조를 직접 인용한 법령이 뒤로 밀려 빠졌다(전반검토3 안티그래비티 18)
    //   그보다 뒤 법령은 ‘나머지’에 “바뀐 조 대조 안 함”으로 표시한다(놓침 금지)
    const CHECK = Math.max(top, CHECK_LAWS);
    for (const L of laws.slice(0, CHECK)) {
      if (!L.newLaw) {
        try {
          const d = Date.now() >= by(1) ? LATE : await within(api.getOldAndNew(L.name), by(1));
          if (d === LATE) { unseen.late = true; L.diffNote = '시간 안에 바뀐 조문을 받지 못했습니다. 다시 부르거나 law에 이 법령 이름을 넣어 보세요.'; }
          else if (!d) L.diffNote = '법제처 신구법 비교에서 이 법령을 찾지 못했습니다.';
          else if (d.after?.effective && d.after.effective !== L.eff) L.diffNote = `법제처 신구법 비교의 최근 개정(${dot(d.after.effective)} 시행)이 이 시행일과 달라 싣지 않았습니다. 원문주소에서 연혁을 보세요.`;
          else L.diff = d;
        } catch { L.diffNote = '바뀐 조문을 받지 못했습니다(법제처 연결 또는 인증키 필요).'; }
        if (L.diffNote) unseen.diffs.push(L.name);
      }
      const own = L.items.filter((x) => boxOf(x) <= 2).length; // 건강검진(과 부처 이름)이 이미 짚은 것
      if (L.diff) {
        const entries = L.keys.flatMap((k) => L.idx.get(k) ?? []);
        const whole = L.diff.after?.kind === '전부개정';
        const lawWord = /시행령$/.test(L.name) ? '시행령' : /시행규칙$/.test(L.name) ? '시행규칙' : '법';
        const flagged = new Set(L.items.filter((x) => boxOf(x) <= 2).map((x) => `${x.group.name}|${x.where}`));
        for (const a of L.diff.articles.filter((x) => x.jo)) {
          for (const g of impactOf(L.idx, L.keys, { jo: a.jo, joSub: a.joSub || 0, hang: 0, ho: 0 })) {
            for (const x of g.cites.filter((y) => !y.kind)) {
              if (!L.hit.some((h) => h.ord.link === g.ord.link && h.at === x.article.label && h.law === a.label)) L.hit.push({ ord: g.ord, at: x.article.label, law: a.label });
            }
          }
          // 바뀐 조를 인용한 곳마다 대조 — 옮겨 감ㆍ삭제ㆍ위임 거둠ㆍ이름ㆍ숫자가 바뀐 곳은 ‘확인’
          for (const { ord, c } of entries) {
            const at = c.article.label;
            if (flagged.has(`${ord.name}|${at}`)) continue;
            for (const loc of c.locs.filter((l) => !l.annex && l.jo === a.jo && (l.joSub || 0) === (a.joSub || 0))) {
              const why = citeDrift(a, loc, c.context, { articles: L.diff.articles, whole, law: lawWord });
              if (!why) continue;
              L.items.push(watchItem(ord, at, L.future ? [`${dot(L.eff)} 시행 예정 개정에서 ${futurize(why[0])}`, why[1]] : why));
              flagged.add(`${ord.name}|${at}`);
              break;
            }
          }
          // 지방자치단체 규칙에 새로 맡긴 조 — 참고로 알린다
          if (RULE_DELEG.test(plain(a.new)) && !RULE_DELEG.test(plain(a.old))) L.notes.push(`${a.label}${iGa(a.label)} 지방자치단체 규칙에 새로 맡긴 사항이 있습니다(참고 — 규칙은 의회 의결 없이 정합니다).`);
        }
        // 부처ㆍ용어 이름 — 이 개정이 바꾼 이름이 이 법을 인용한 조에 남은 곳(건강검진 ‘옛 부처 이름’ㆍ‘바뀐 용어’)
        const olds = L.diff.articles.map((a) => flat(a.old)).join('|'), news = L.diff.articles.map((a) => flat(a.new)).join('|');
        const citing = new Set(entries.map((e) => `${lawKey(e.ord.name)}|${e.c.article.label}`));
        const terms = (r.terms ?? []).map((g) => ({ ordinance: g.ordinance, items: (g.items ?? []).filter((x) => {
          if (!['ministry', 'term'].includes(x.kind) || !citing.has(`${lawKey(g.ordinance?.name)}|${x.where}`)) return false;
          const was = flat(x.ministry?.old ?? x.cite), is = (x.ministry?.new ?? [x.target]).map(flat);
          return !!was && olds.includes(was) && !news.includes(was) && is.some((w) => w && news.includes(w));
        }) })).filter((g) => g.items.length);
        if (terms.length) L.items.push(...checkupItems({ terms }));
      }
      const mine = L.items.filter((x) => boxOf(x) <= 2).length > own; // 감시가 대조로 올린 것
      L.verdict = n(L, 1) ? '고칠 필요 있음 — 건강검진에서 고쳐야 할 것으로 판정'
        : n(L, 2) ? (L.newLaw ? '확인 필요 — 새로 제정된 법이 조례에 맡긴 사항이 있음(우리 판단)' : mine ? '확인 필요 — 바뀐 조를 인용한 곳이 개정 법과 맞지 않을 수 있음(우리 판단)' : '확인 필요 — 건강검진에서 확인이 필요한 것으로 판정')
          : L.hit.length ? '바뀐 조를 인용한 곳 있음 — 개정 내용과 조례 문장을 대조하세요(우리 판단)'
            // 못 읽은 자치법규가 한 건이라도 있으면 ‘없어 급하지 않아 보임’이라 하지 않는다
            : partial ? `확인 못 함 — ${unseen.ords === null ? '우리 자치법규 목록을 받지 못해 인용한 곳을 찾지 못함' : `읽은 자치법규에서는 바뀐 조를 인용한 곳을 찾지 못했으나 ${unseen.ords}건을 읽지 못함`}`
            : L.diff ? '바뀐 조를 직접 인용한 곳이 없어 급하지 않아 보임(우리 판단)'
              : '건강검진 문제 없음. 바뀐 조문을 받지 못해 인용 대조는 못 함';
    }
    // 바뀐 조를 받은 뒤 다시 줄 세운다 (받지 않은 법령은 그대로 뒤에)
    const checked = laws.slice(0, CHECK).sort(rank);
    for (const L of laws) L.partial = partial;
    unseen.diffs.push(...laws.slice(CHECK).filter((L) => !L.newLaw).map((L) => L.name));
    return { laws, shown: checked.slice(0, top), rest: [...checked.slice(top), ...laws.slice(CHECK)], watchNotes, unseen };
  });
  if (failed) return { ...base, 결과: `자치법규를 읽지 못했습니다. ${failed}`, ...noteOf(notes) };
  const { laws, shown, rest, watchNotes, unseen } = result;
  const missed = missedOut(unseen);
  const stale = (r.judgedAt ?? r.date) < today;
  // 예고 중(국회 본회의 통과, 공포 전) — 새벽 작업이 저장해 둔 것(src/prewatch.js). 이 도구에서 국회를 새로 부르지는 않는다
  let pre = null;
  try { pre = api.readPre ? preForMcp(api.readPre(home.org), { only, per }) : null; } catch { pre = null; }
  const upcoming = laws.filter((L) => L.future).length;
  return {
    ...base,
    ...(only ? { 거른_말: only } : {}),
    기간에_시행된_법령_수: pick(enforced ?? inForce).length,
    ...(upcoming ? { 시행_예정_법령_수: upcoming } : {}),
    우리가_인용한_법령_수: laws.length,
    고칠_필요_있음: laws.filter((L) => L.items.some((x) => boxOf(x) === 1)).length,
    법령: shown.map((L) => lawOut(L, { per })),
    ...(rest.length ? {
      나머지: rest.slice(0, 50).map((L) => ({ 법령: L.name, 시행일: dot(L.eff), ...(L.future ? { 시행_예정: true } : {}), 영향받는_자치법규_수: L.groups.length, 검진_항목_수: L.items.reduce((m, x) => m + x.n, 0), 바뀐_조_대조: restDiffNote(L) })),
      더_있음: `영향 큰 순으로 ${shown.length}개만 자세히 보였습니다. max_laws를 늘리거나 law에 법령 이름을 넣어 보세요.${rest.length > 50 ? ` 나머지 목록도 50개만 실었습니다(모두 ${rest.length}개).` : ''}`,
    } : {}),
    ...(missed ? { 확인하지_못한_것: missed } : {}),
    ...(!laws.length ? { 결과: missed || watchNotes.length ? '지금까지 본 범위에서는 우리 자치법규가 인용한 법령을 찾지 못했습니다. 다 보지 못했으니 없다는 뜻이 아닙니다.' : '이 기간에 시행된 법령 가운데 우리 자치법규가 인용한 것을 찾지 못했습니다.' } : {}),
    ...(pre ? { 예고_중: pre } : {}),
    보는_법: '시행일은 검진 때 본 현행 판 기준이고, 공포만 되고 시행 전인 개정은 “시행 예정”으로 따로 표시합니다. 판단에 “우리 판단”이 붙은 것은 글자 규칙으로 인용을 맞댄 것이고, 나머지는 건강검진 판정 그대로입니다. 법령 하나를 깊게 보려면 ordinance_impact를 쓰세요.',
    ...(stale ? { 알림: live ? `검진일(${dot(r.judgedAt ?? r.date)}) 뒤에 시행된 법령은 법제처 목록에서 찾아 덧붙였습니다. 건강검진 판정에는 다음 검진 때 반영됩니다.` : `검진일(${dot(r.judgedAt ?? r.date)}) 뒤에 시행된 법령은 다음 검진 뒤에 나옵니다.` } : {}),
    ...(watchNotes.length ? { 목록_알림: watchNotes } : {}),
    ...noteOf(notes),
    주의: '자동 점검 결과이며 법률 자문이 아닙니다. 고치기 전에 개정 법령 원문과 조례를 대조하세요.',
  };
}

/** 못 본 것 — 이름과 건수로. 다 봤으면 null */
function missedOut(u) {
  const diffs = [...new Set(u.diffs)], cites = [...new Set(u.cites)];
  if (u.ords === 0 && !u.newLaws.length && !cites.length && !diffs.length && !u.late) return null;
  return {
    알림: `${u.late ? '시간 안에 다 보지 못해 그때까지 본 것만 답했습니다. ' : ''}아래는 확인하지 못한 것이며 영향이 없다는 뜻이 아닙니다.`,
    ...(cites.length ? { 인용한_곳을_다_찾지_못한_법령: someOf(cites) } : {}),
    ...(diffs.length ? { 바뀐_조를_대조하지_못한_법령: someOf(diffs) } : {}),
    ...(u.newLaws.length ? { 조례_위임을_보지_못한_새_법: someOf(u.newLaws) } : {}),
    ...(u.ords === null ? { 읽지_못한_자치법규: '목록을 받지 못해 건수를 모릅니다.' } : u.ords ? { 읽지_못한_자치법규: someOf(u.ordNames, 20) } : {}),
    다음: `${u.late ? '받은 자료는 두고 이어서 읽으니 몇 분 뒤 다시 불러 주세요. ' : ''}법령 하나는 ordinance_impact에 이름을 넣어 바로 볼 수 있습니다.`,
  };
}

const CHECK_LAWS = 30; // 바뀐 조문을 먼저 받아 대조할 법령 수(보여 줄 수보다 넉넉히)
/** 나머지 법령의 바뀐 조 대조 상태 — 대조하지 않은 것은 그렇다고 밝힌다(놓침 금지) */
export const restDiffNote = (L) => (L.diff ? (L.partial && !L.hit.length ? '확인 못 함 — 우리 자치법규를 다 읽지 못함' : L.hit.length ? `바뀐 조를 인용한 곳 ${L.hit.length}곳 — 대조하세요` : '바뀐 조를 직접 인용한 곳 없음') : L.diffNote ? `대조 못 함 — ${L.diffNote}` : '바뀐 조 대조 안 함 — law에 이 법령 이름을 넣어 다시 보세요');

export const CHANGES_TOOL = {
  name: 'recent_law_changes',
  description: '바뀐 법령 알림. “최근 한 달 동안 바뀐 법령 가운데 우리 조례에 영향 있는 것은?”이라는 질문에 쓴다. 기간 안에 개정·시행된 법령 가운데 우리 자치법규가 인용한 것을 영향 큰 순으로, 법령마다 영향받는 조례·조문, 바뀐 조문(전·후), 고칠 필요가 있는지(건강검진 판정)를 돌려준다. 국회 본회의를 통과했지만 아직 공포되지 않은 법률은 ‘예고_중’에 따로 붙인다(새벽에 저장해 둔 것). 저장된 검진 결과로 고르고 바뀐 조문만 법제처에서 받는다. 서버 AI는 쓰지 않는다.',
  inputSchema: {
    type: 'object',
    properties: {
      jurisdiction: { type: 'string', description: '지자체 이름. 줄임말도 됨. 예) 대전광역시, 대전 서구' },
      days: { type: 'integer', description: '오늘부터 며칠 전까지 (기본 30, 최대 365)', minimum: 1, maximum: 365 },
      since: { type: 'string', description: '이날부터 (선택, YYYY-MM-DD). 넣으면 days 대신 쓴다' },
      law: { type: 'string', description: '이 이름이 든 법령만 (선택). 예) 건축법' },
      max_laws: { type: 'integer', description: '자세히 보일 법령 수 (기본 10, 최대 30)', minimum: 1, maximum: 30 },
      max_items: { type: 'integer', description: '법령마다 조례·조문을 몇 건까지 (기본 5, 최대 20)', minimum: 1, maximum: 20 },
    },
    required: ['jurisdiction'],
  },
  run: (args) => recentLawChanges(args, DEFAULT_API, { limitMs: LIMIT_MS }),
};
