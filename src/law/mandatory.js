/**
 * 필수 자치법규 마련현황 — 법제처 국가법령정보센터가 법령 조문별로 “조례로 꼭 정해야 하는 것”을 지자체마다 마련했는지 모아 둔 표(2026. 12. 16.).
 * AI는 쓰지 않는다. 우리 판정이 아니라 법제처 집계를 그대로 옮긴다.
 *
 * 받는 곳: https://www.law.go.kr/ordinDelAreaPop.do (마련현황 상세목록 팝업의 ‘저장’ 단추)
 *   ?orgCd=시·도 코드&fsOrgCd=시·도 코드&ordinGubun=compulsory&orgGubun=siDo&rprYn=&save=save
 *   → 옛 엑셀(.xls) 한 개. 본청과 소속 시·군·구가 모두 들어 있어 시·도 하나에 한 번만 부른다(대전 1,342줄, 약 300KB).
 *   칸: 법령명, 법령조문, 공포일, 시행일, 지자체명(본청·○○구), 개선여부(개선·미개선), 자치법규명, 조문, 공포일, 시행일
 *   화면 목록(쪽당 10줄)은 쪽 크기를 키울 수 없어(2026. 12. 16. 확인) 저장 파일을 쓴다.
 * 문의처(법제처 화면 안내): 자치법제지원과 044-200-6746, 6778
 *
 * 저장: out/mandatory/<시·도>.json — { fetchedAt, sido, items }. 7일 지난 것은 보여 주지 않는다. 받기에 실패하면 저장하지 않는다.
 * 부르는 횟수: 화면을 열 때마다 부르지 않는다 — 저장본이 오늘 것이 아니면 하루 한 번 뒤에서 받고, ‘다시 받기’를 누를 때 받는다.
 * 꼴이 바뀌면(칸 이름이 다르거나 0줄) 조용히 0건으로 두지 않고 오류를 낸다.
 * 셈: 대상·마련 수와 마련률은 법제처 화면처럼 줄 수로 센다(같은 법령·조가 법령 개정 판마다 여러 줄 — 전남광주 표는 같은 곳·같은 조가
 *     두 줄 넘는 묶음이 744개). 그래야 법제처 화면 숫자(전남광주 6,333/6,901, 91.8%)와 맞는다. 미마련 목록만 같은 법령·조를 한 줄로 합친다(missingOf).
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, kstToday } from '../config.js';
import { REGIONS } from './api.js';
import { readXlsRows } from '../extract/xls.js';

const DIR = () => (process.env.MANDATORY_DIR ? path.resolve(process.env.MANDATORY_DIR) : path.join(ROOT, 'out', 'mandatory'));
const HOST = 'https://www.law.go.kr';
export const KEEP_DAYS = 7;
export const SOURCE = {
  name: '법제처 국가법령정보센터 필수 자치법규 마련현황',
  url: `${HOST}/ordinDelegationSc.do?menuId=3&subMenuId=29&tabMenuId=149`,
  contact: '법제처 자치법제지원과 044-200-6746, 6778',
};
// 저장 파일 머리줄 — 이 차례가 아니면 꼴이 바뀐 것
const HEAD = ['법령명', '법령조문', '공포일', '시행일', '지자체명', '개선여부', '자치법규명', '조문', '공포일', '시행일'];

/**
 * 마련현황 표에서 쓰는 기관 코드 — 자치법규 검색(REGIONS.org)과 같은 코드임을 2026. 12. 23. 확인.
 * 전남광주통합특별시: 법제처 ‘지자체별 마련현황’ 목록(ordinDeleArea.do)에 6130000으로 있고, 표 한 개에 본청과 시·군·구 27곳이
 * 모두 든다(2026. 12. 16. 확인: 6,901줄, 마련 6,333줄). 옛 광주광역시(6290000)·전라남도(6460000)는 ‘(구)’ 표로 따로 남아 있다.
 */
const MANDATORY_ORG = { 전남광주: '6130000' };
/**
 * 화면·MCP에 덧붙이는 안내 — 표만 보면 오해할 수 있는 시·도.
 * 전남광주 본청: 새 표에는 통합 뒤 생긴 의무(주로 「전남광주통합특별시 설치를 위한 특별법」)만 있어(2026. 12. 16. 54줄, 마련 4줄) 마련률이 낮게 보인다.
 * 옛 광주광역시·전라남도 본청이 지던 의무는 ‘(구)’ 표에 있다. 그 표를 받아 합치지는 않는다 — 법제처가 지금 기관으로 매긴 집계를
 * 그대로 옮기고, 옛 표는 눌러 볼 수 있게 주소만 단다(우리 판단).
 */
const SIDO_NOTE = {
  전남광주: {
    places: ['본청'],
    text: '법제처 표에서 전남광주통합특별시 본청은 통합 뒤 새로 생긴 의무만 집계합니다. 옛 광주광역시·전라남도 본청 집계는 법제처의 ‘(구)광주광역시’·‘(구)전라남도’ 표에 따로 있습니다.',
    old: [{ name: '(구)광주광역시', org: '6290000' }, { name: '(구)전라남도', org: '6460000' }],
  },
};
/** 시·도 키 → 법제처 기관 코드 */
export function sidoCode(sidoKey) {
  const R = REGIONS[sidoKey];
  if (!R) throw new Error(`알 수 없는 시·도: ${sidoKey}`);
  const c = MANDATORY_ORG[sidoKey] ?? R.org;
  if (!c) throw new Error(`${R.name}은(는) 법제처 마련현황에서 아직 한 기관으로 받을 수 없습니다.`);
  return c;
}
const popUrl = (c, name) => `${HOST}/ordinDelAreaPop.do?orgCd=${c}&alOrgNm=${encodeURIComponent(name)}&ordinGubun=compulsory&fsOrgCd=${c}`;
export const mandatoryUrl = (sidoKey, { rprYn = '' } = {}) => {
  const c = sidoCode(sidoKey);
  return `${HOST}/ordinDelAreaPop.do?orgCd=${c}&fsOrgCd=${c}&ordinGubun=compulsory&orgGubun=siDo&rprYn=${rprYn}&save=save`;
};
/** 화면으로 보는 주소(사람이 눌러 확인) */
export const mandatoryPageUrl = (sidoKey) => popUrl(sidoCode(sidoKey), REGIONS[sidoKey].name);
/** 고른 곳(place)에 붙일 안내 — { text, old: [{ name, page }] } 또는 null */
export function mandatoryNoteOf(sidoKey, place) {
  const n = SIDO_NOTE[sidoKey];
  if (!n || (n.places && !n.places.includes(place))) return null;
  return { text: n.text, old: n.old.map((o) => ({ name: o.name, page: popUrl(o.org, o.name) })) };
}

/** “2026. 8. 11” → “2026-08-11” */
const isoDay = (s) => { const m = String(s ?? '').match(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/); return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null; };
/** “제61조(일조 등의 …)” → { at: '제61조', title: '일조 등의 …' } */
export function splitArticle(s) {
  const t = String(s ?? '').trim();
  const m = t.match(/^(제\s*\d+\s*조(?:\s*의\s*\d+)?)\s*(?:\(+(.*?)\)+)?\s*$/);
  return m ? { at: m[1].replace(/\s+/g, ''), title: (m[2] ?? '').trim() } : { at: t, title: '' };
}

/** 저장 파일의 줄들 → 항목. 꼴이 다르면 오류 */
export function parseMandatoryRows(rows) {
  const head = (rows[0] ?? []).map((x) => String(x).trim());
  if (HEAD.some((h, i) => head[i] !== h)) throw new Error(`법제처 마련현황 파일의 칸이 바뀌었습니다(받은 머리줄: ${head.join(', ') || '없음'}). 법제처 화면을 직접 확인해 주세요.`);
  const items = [];
  for (const r of rows.slice(1)) {
    if (!r || !String(r[0] ?? '').trim()) continue;
    const state = String(r[5] ?? '').trim();
    if (state !== '개선' && state !== '미개선') throw new Error(`법제처 마련현황 파일의 개선여부 값이 낯섭니다: “${state}”`);
    const { at, title } = splitArticle(r[1]);
    items.push({
      law: String(r[0]).trim(), at, title,
      lawPromulgated: isoDay(r[2]), lawEffective: isoDay(r[3]),
      place: String(r[4] ?? '').trim() || '본청',
      done: state === '개선',
      ordinance: String(r[6] ?? '').trim() || null,
      ordAt: String(r[7] ?? '').trim() || null,
      ordPromulgated: isoDay(r[8]), ordEffective: isoDay(r[9]),
    });
  }
  if (!items.length) throw new Error('법제처 마련현황 파일에 줄이 하나도 없습니다. 사이트 꼴이 바뀌었을 수 있습니다.');
  return items;
}

/** 받은 바이트 → 항목 (엑셀이 아니면 — 안내 화면 등 — 오류) */
export function parseMandatoryFile(buf) {
  const b = Buffer.from(buf);
  if (b.length < 512 || b.readUInt32LE(0) !== 0xe011cfd0) {
    const head = b.subarray(0, 300).toString('utf8').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    throw new Error(`법제처가 엑셀 대신 다른 것을 돌려줬습니다${head ? `(“${head}”)` : ''}. 잠시 뒤 다시 받아 보세요.`);
  }
  return parseMandatoryRows(readXlsRows(b));
}

// 법제처 부르기 — 0.3초 넘게 띄운다
let lastCall = 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function lawGet(url) {
  const gap = Date.now() - lastCall;
  if (gap < 300) await wait(300 - gap);
  lastCall = Date.now();
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (regulation-agent)' }, redirect: 'error', signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`법제처 응답 ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

const fileOf = (sidoKey) => path.join(DIR(), `${sidoKey}.json`);
/** 저장본 — 없거나 7일 넘었으면 null(stale: true로 꺼내려면 any) */
export function loadMandatory(sidoKey, { any = false, today = kstToday() } = {}) {
  try {
    const d = JSON.parse(fs.readFileSync(fileOf(sidoKey), 'utf8'));
    if (!Array.isArray(d?.items) || !d.fetchedDay) return null;
    const age = (Date.parse(today) - Date.parse(d.fetchedDay)) / 864e5;
    if (!any && age > KEEP_DAYS) return null;
    return d;
  } catch { return null; }
}

const busy = new Map(); // 시·도 → 받는 중인 약속(같은 때 두 번 부르지 않게)
/**
 * 받아서 저장 — force가 아니면 오늘 받은 것이 있을 때 그것을 쓴다
 * @param opts { force, get(시험용 흉내: url → Buffer), now }
 */
export async function refreshMandatory(sidoKey, { force = false, get = lawGet, now = new Date() } = {}) {
  if (process.env.MANDATORY === '0' && get === lawGet) throw new Error('필수 자치법규 마련현황을 받지 않도록 설정되어 있습니다(MANDATORY=0).');
  // 저장본만 쓰는 PCㆍ시험(LAW_OFFLINE)에서는 받지 않는다(2026. 12. 23.)
  if (process.env.LAW_OFFLINE && get === lawGet) throw new Error('법제처 저장본만 쓰는 설정(LAW_OFFLINE)이라 필수 자치법규 마련현황을 새로 받지 않습니다.');
  const today = kstToday();
  const old = loadMandatory(sidoKey);
  if (!force && old?.fetchedDay === today) return old;
  if (busy.has(sidoKey)) return busy.get(sidoKey);
  const job = (async () => {
    const items = parseMandatoryFile(await get(mandatoryUrl(sidoKey)));
    const data = { sido: sidoKey, sidoName: REGIONS[sidoKey].name, fetchedAt: new Date(now).toISOString(), fetchedDay: today, items };
    fs.mkdirSync(DIR(), { recursive: true });
    const f = fileOf(sidoKey), tmp = f + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, f);
    return data;
  })();
  busy.set(sidoKey, job);
  try { return await job; } finally { busy.delete(sidoKey); }
}

/** 지자체별 요약 — places 차례는 본청 먼저, 나머지는 이름 차례 */
export function mandatoryPlaces(data) {
  const by = new Map();
  for (const x of data.items) {
    const p = by.get(x.place) ?? { place: x.place, total: 0, done: 0 };
    p.total++; if (x.done) p.done++;
    by.set(x.place, p);
  }
  const list = [...by.values()].map((p) => ({ ...p, missing: p.total - p.done, rate: p.total ? Math.round((p.done / p.total) * 1000) / 10 : 0 }));
  return list.sort((a, b) => (a.place === '본청' ? -1 : b.place === '본청' ? 1 : a.place.localeCompare(b.place, 'ko')));
}

/** 시·도 전체 합계 */
export function mandatoryTotal(data) {
  const total = data.items.length, done = data.items.filter((x) => x.done).length;
  return { total, done, missing: total - done, rate: total ? Math.round((done / total) * 1000) / 10 : 0 };
}

/** 한 곳(본청·○○구)의 미마련 목록 — 같은 법령·조가 두 번 적힌 줄은 하나로 */
export function missingOf(data, place) {
  const seen = new Set();
  return data.items.filter((x) => x.place === place && !x.done).filter((x) => {
    const k = `${x.law}|${x.at}`;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
}

/** 우리 기관(home) → 법제처 표의 지자체 이름(본청 또는 ○○구) */
export const placeOfHome = (home) => (home?.sigungu ? home.sigungu : '본청');

/** 화면·MCP에 내보낼 꼴 (place를 고르면 그곳 미마련 목록까지) */
export function mandatoryView(data, place) {
  const places = mandatoryPlaces(data);
  const pick = places.find((p) => p.place === place) ?? places[0];
  const missing = pick ? missingOf(data, pick.place).map((x) => ({ law: x.law, at: x.at, title: x.title, lawEffective: x.lawEffective })) : [];
  return {
    sido: data.sido, sidoName: data.sidoName, fetchedAt: data.fetchedAt, fetchedDay: data.fetchedDay,
    total: mandatoryTotal(data), places, place: pick?.place ?? null, pickSummary: pick ?? null, missing,
    merged: pick ? pick.missing - missing.length : 0, // 같은 법령·조가 두 번 적혀 한 줄로 합친 수
    note: pick ? mandatoryNoteOf(data.sido, pick.place) : null,
    source: { ...SOURCE, page: mandatoryPageUrl(data.sido) },
  };
}
