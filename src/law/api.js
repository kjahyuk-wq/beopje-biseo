/**
 * 법제처 국가법령정보 OPEN API — 자치법규(조례·규칙) 검색·본문.
 * 호출 방식은 daejeon-law-mcp/src/law.js와 같다. 이 저장소만으로 돌도록 필요한 부분만 옮겼다.
 *
 * 인증키(OC): 환경변수 LAW_OC 또는 저장소 루트의 .env 파일 (LAW_OC=발급키). 저장소에는 넣지 않는다.
 * 응답은 out/.cache에 12시간 보관해 같은 의안을 다시 돌릴 때 API를 또 부르지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { AsyncLocalStorage } from 'node:async_hooks';
import { CIRCLED, mokNum } from '../bill/text.js';
import { kstDate, writeWhole, readWhole } from '../config.js';
import { currentRemote } from '../context.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// LAW_CACHE_DIR: 받아 둔 응답을 둘 곳 (시험에서 흉내 응답을 실제 저장본과 섞지 않으려고 — 보통은 out/.cache)
const CACHE_DIR = process.env.LAW_CACHE_DIR ? path.resolve(process.env.LAW_CACHE_DIR) : path.join(ROOT, 'out', '.cache');
const CACHE_TTL = 12 * 60 * 60 * 1000;
// 일련번호(MST)로 받는 본문(조례·법령·신구법 비교)은 그 판의 글이라 거의 바뀌지 않는다 — 7~14일 동안 다시 받지 않는다.
// 하루 첫 건강검진(대전 본청 21분, 2026. 11. 23.)이 법제처 3,332번을 0.3초 간격으로 묻느라 걸리던 것을 줄인다.
// 검색(새 판이 나왔는지)은 그대로 12시간이라 새 개정은 놓치지 않는다. 같은 판 본문을 법제처가 조용히 고치는 일
// (10. 7. 저장본과 견주니 대부분 연락처·띄어쓰기)은 늦어도 14일 안에 따라잡는다. 호출 간격은 법제처 허용 한도를 확인하지 못해 그대로 둔다
const BODY_TTL = 7 * 24 * 60 * 60 * 1000;
export const cacheTtlOf = (pathname, params) => (pathname === '/DRF/lawService.do' && params.MST ? BODY_TTL : CACHE_TTL);
// 같은 날 받은 본문 1,800건이 7일 뒤 한꺼번에 만료되면 그날 검진만 다시 십 분 가까이 걸린다 — 본문마다 7~14일로 흩어 날마다 조금씩 받는다(2026. 12. 23.)
export const spreadTtl = (ttl, cacheKey) => (ttl === BODY_TTL ? ttl + Math.floor((parseInt(String(cacheKey).slice(0, 8), 16) / 2 ** 32) * BODY_TTL) : ttl);
const HOST = 'https://www.law.go.kr';

/**
 * 시·도 기관코드 (법제처 org 파라미터, 2026-09 실측).
 * 시·도 코드는 소속 시·군·구 법규까지 함께 돌려주므로 본청만 보려면 기관명(name)으로 거른다.
 * 강원·전북은 특별자치도 전환으로 코드가 바뀌었다(6530000·6540000).
 * 광주·전남은 2026년 “전남광주통합특별시”로 통합 — 옛 코드(6290000·6460000)는 “(구)” 자료만 주고
 * 새 코드는 6130000(2026. 12. 23. 확인 — 본청과 시·군·구 27곳 18,270건). 그 전에는 이름으로 찾아 제명에 기관명이 없는
 * 조례(「재단법인 목포국제축구센터 설립 및 운영 지원 조례」 등 241건)를 놓쳤다.
 * merging: 통합 직후라 본청 조례가 아직 다 새로 만들어지지 않은 곳 — 본청의 없는 조례ㆍ위임 공백은 ‘확인할 것’으로 둔다(isMerging)
 */
export const REGIONS = {
  서울: { name: '서울특별시', org: '6110000' },
  부산: { name: '부산광역시', org: '6260000' },
  대구: { name: '대구광역시', org: '6270000' },
  인천: { name: '인천광역시', org: '6280000' },
  대전: { name: '대전광역시', org: '6300000' },
  울산: { name: '울산광역시', org: '6310000' },
  세종: { name: '세종특별자치시', org: '5690000' },
  경기: { name: '경기도', org: '6410000' },
  강원: { name: '강원특별자치도', org: '6530000' },
  충북: { name: '충청북도', org: '6430000' },
  충남: { name: '충청남도', org: '6440000' },
  전북: { name: '전북특별자치도', org: '6540000' },
  전남광주: { name: '전남광주통합특별시', org: '6130000', merging: true },
  경북: { name: '경상북도', org: '6470000' },
  경남: { name: '경상남도', org: '6480000' },
  제주: { name: '제주특별자치도', org: '6500000' },
};

/** 통합 직후라 옛 광역시·도 조례를 봐야 할 수 있는 곳 — 본청만. 시·군·구 조례는 통합 전 그대로 옮겨져 있다 */
export const isMerging = (home) => home?.level === 'sido' && !!REGIONS[home.sidoKey]?.merging;

/**
 * 기관명 거르기
 *   only  — 이 기관만 (예: '경기도 수원시')
 *   scope — 'city' 시·도 본청만 / 'all' 본청 + 소속 시·군·구 (교육청 제외)
 */
function orgMatch(org, R, scope, only) {
  if (only) return org === only;
  if (scope === 'city') return org === R.name;
  return org.startsWith(R.name) && !/교육청$/.test(org);
}
// 기관코드가 없는 곳은 전국 결과에서 이름으로 거르므로 더 많은 쪽을 본다
const pagesFor = (R, n) => (R.org ? n : Math.max(n, 30));

let ocValue;
// LAW_OFFLINE=1: 심사위원 PC처럼 — 인증키도, 이 PC의 지난 조회 저장본(out/.cache)도 쓰지 않고 묶음 저장본만으로 (시험·시연용)
const OFFLINE = !!process.env.LAW_OFFLINE;
export function lawOc() {
  if (OFFLINE) return null;
  // 원격 MCP 요청: 서버가 정한 키(운영자 키·요청한 사람의 키, 하루 상한을 넘었으면 null)만 쓴다
  const remote = currentRemote();
  if (remote) return remote.oc || null;
  if (ocValue !== undefined) return ocValue;
  // LAW_OC=(빈 값)을 일부러 준 것이면 .env를 다시 읽지 않는다 (키 없는 PC 재현)
  if ('LAW_OC' in process.env && !process.env.LAW_OC) return (ocValue = null);
  ocValue = process.env.LAW_OC || null;
  const envFile = path.join(ROOT, '.env');
  if (!ocValue && fs.existsSync(envFile)) {
    // 한 줄 안에서만 — 값이 비어 있을 때 다음 줄(주석)을 키로 읽지 않게
    const m = fs.readFileSync(envFile, 'utf8').match(/^[ \t]*LAW_OC[ \t]*=[ \t]*(\S.*?)[ \t]*\r?$/m);
    if (m) ocValue = m[1].replace(/^["']|["']$/g, '');
  }
  return ocValue;
}

/** 글 속 인증키(OC=값) 가리기 */
export const maskOc = (s) => String(s).replace(/([?&]OC=)[^&"'\s\\]+/g, '$1***');

/**
 * 법제처 저장본 — 인증키가 없거나(심사·시연 PC) 이 PC의 IP가 등록되지 않아 법제처가 막을 때 쓰는 응답 묶음.
 * 예시 흐름(examples/, 대전광역시·충청북도 기준 개정·제정·위임사항·건강검진)에서 받은 응답을 그대로 담았다 (인증키는 가림).
 *   만들기: LAW_RECORD=1로 예시 흐름을 돌리면 쓴 응답의 열쇠가 out/law-record.txt에 쌓이고,
 *          node scripts/build-snapshot.js 가 out/.cache에서 그 응답만 모아 snapshot/law-api.json.gz로 묶는다.
 * 저장본은 만든 날 기준이라 그 뒤 바뀐 법령·조례는 반영되지 않는다 — 실제 업무에는 인증키를 쓴다.
 */
export const SNAPSHOT_FILE = path.join(ROOT, 'snapshot', 'law-api.json.gz');
export const RECORD_FILE = path.join(ROOT, 'out', 'law-record.txt');
/**
 * 저장본 읽기 — 풀면 300MB인 JSON({ date, data: {열쇠: 응답 JSON 글}, annex: {열쇠: base64} })을 통째로 해석하지 않고,
 * 푼 바이트(Buffer, V8 힙 밖)에 열쇠마다 값의 자리만 적어 두었다가 쓸 때 그 응답 하나만 해석한다 (24차 K6).
 *   통째 해석: 힙 361MB 상주 + 해석하는 동안 서버가 1초 넘게 멈춤 → 자리 적기: 힙 수 MB, 0.2초 남짓
 * 값 글 안의 따옴표는 모두 \" 로 이스케이프되어 있어 '","'(따옴표·쉼표·따옴표)는 항목 경계에서만 나온다.
 * 모양이 예상과 다르면(손으로 고친 저장본 등) 예전처럼 통째로 해석한다 — 어느 쪽이든 돌려주는 값은 같다.
 */
const SEP = Buffer.from('","'), KV = Buffer.from('":"'), DATA_HEAD = /^\{"date":"([^"]*)","data":\{/;
function indexSection(buf, from, to, map) {
  // from: 첫 열쇠의 첫 글자, to: 마지막 값의 닫는 따옴표 자리
  for (let p = from; p < to;) {
    let q = buf.indexOf(SEP, p);
    if (q < 0 || q > to) q = to;
    const kv = buf.indexOf(KV, p);
    if (kv < 0 || kv > q) return false;
    map.set(buf.toString('latin1', p, kv), [kv + 2, q + 1]); // 값은 따옴표까지 — JSON.parse로 글을 꺼낸다
    p = q + 3;
  }
  return true;
}
export function indexSnapshot(buf) {
  const ix = snapshotPlaces(buf);
  return ix && readerOf(ix, (from, to) => buf.toString('utf8', from, to));
}
const readerOf = ({ date, data, annex }, read) => {
  const value = (m, k) => { const at = m.get(k); return at ? JSON.parse(read(at[0], at[1])) : undefined; };
  return { date, count: data.size, data: (k) => value(data, k), annex: (k) => value(annex, k) };
};
function snapshotPlaces(buf) {
  const head = buf.toString('utf8', 0, 80).match(DATA_HEAD);
  if (!head) return null;
  const data = new Map(), annex = new Map();
  const start = Buffer.byteLength(head[0]);
  let end = buf.indexOf('"},"annex":{', start);
  const tail = end < 0 ? null : end + '"},"annex":{'.length;
  if (end < 0) { if (buf.toString('latin1', buf.length - 3) !== '"}}') return null; end = buf.length - 3; }
  if (buf[start] !== 0x22 || !indexSection(buf, start + 1, end, data)) return null; // 빈 data 등 다른 모양은 통째 해석으로
  if (tail != null) {
    if (buf.toString('latin1', buf.length - 2) !== '}}') return null;
    if (buf[tail] === 0x22 && !indexSection(buf, tail + 1, buf.length - 3, annex)) return null;
  }
  return { date: head[1], data, annex };
}
/**
 * 푼 저장본을 파일로 두고 쓸 자리만 읽는다(SNAPSHOT_DISK=1, 원격 MCP 서버) — 푼 400MB를 메모리에 두지 않게(2026. 12. 24.).
 * out/.snapshot/에 한 번 풀어 두고(푼 글 .json, 자리 .idx), 저장본 파일이 바뀌면 다시 푼다. 쓰지 못하면 예전처럼 메모리에 둔다.
 */
export const SNAPSHOT_DISK_DIR = path.join(ROOT, 'out', '.snapshot');
export function openOnDisk(file = SNAPSHOT_FILE, dir = SNAPSHOT_DISK_DIR) {
  const st = fs.statSync(file), name = `${st.size}-${Math.round(st.mtimeMs)}`;
  const body = path.join(dir, `${name}.json`), idx = path.join(dir, `${name}.idx`);
  if (!fs.existsSync(idx) || !fs.existsSync(body)) {
    const raw = zlib.gunzipSync(fs.readFileSync(file));
    const ix = snapshotPlaces(raw);
    if (!ix) return null;
    fs.mkdirSync(dir, { recursive: true });
    for (const f of fs.readdirSync(dir)) if (/^\d+-\d+\.(?:json|idx)(?:\.\d+)?$/.test(f)) fs.rmSync(path.join(dir, f), { force: true }); // 지난 저장본
    const tmp = (f) => `${f}.${process.pid}`;
    fs.writeFileSync(tmp(body), raw);
    fs.renameSync(tmp(body), body);
    fs.writeFileSync(tmp(idx), JSON.stringify({ size: raw.length, date: ix.date, data: [...ix.data], annex: [...ix.annex] }));
    fs.renameSync(tmp(idx), idx);
  }
  const j = JSON.parse(fs.readFileSync(idx, 'utf8'));
  const fd = fs.openSync(body, 'r');
  if (fs.fstatSync(fd).size !== j.size) { fs.closeSync(fd); fs.rmSync(idx, { force: true }); return null; }
  return readerOf({ date: j.date, data: new Map(j.data), annex: new Map(j.annex) }, (from, to) => {
    const b = Buffer.allocUnsafe(to - from);
    for (let n = 0; n < b.length;) { const got = fs.readSync(fd, b, n, b.length - n, from + n); if (!got) throw new Error('저장본 파일이 짧습니다'); n += got; }
    return b.toString('utf8');
  });
}
const onDisk = () => { if (process.env.SNAPSHOT_DISK !== '1') return null; try { return openOnDisk(); } catch { return null; } };
function fromParsed(j) {
  return { date: j.date, count: Object.keys(j.data ?? {}).length, data: (k) => j.data?.[k], annex: (k) => j.annex?.[k] };
}
const openSnapshot = (raw) => indexSnapshot(raw) ?? fromParsed(JSON.parse(raw.toString('utf8')));
let snap;
function loadSnapshot() {
  if (snap !== undefined) return snap;
  snap = null;
  try { if (fs.existsSync(SNAPSHOT_FILE)) snap = onDisk() ?? openSnapshot(zlib.gunzipSync(fs.readFileSync(SNAPSHOT_FILE))); } catch { snap = null; }
  return snap;
}
/**
 * 저장본을 미리 풀어 둔다(키 없는 PC) — 첫 작업이 36MB를 푸는 동안 서버가 멈추지 않게. 압축 해제는 비동기, 자리 적기만 잠깐(0.2초 남짓) 막는다.
 * 그 사이 누가 먼저 불렀으면(loadSnapshot) 그 결과를 둔다.
 */
export function warmSnapshot() {
  if (snap !== undefined || !fs.existsSync(SNAPSHOT_FILE)) return;
  if (process.env.SNAPSHOT_DISK === '1') { loadSnapshot(); return; }
  fs.readFile(SNAPSHOT_FILE, (e1, buf) => {
    if (e1 || snap !== undefined) return;
    zlib.gunzip(buf, (e2, out) => {
      if (e2 || snap !== undefined) return;
      try { snap = openSnapshot(out); } catch { /* 다음 loadSnapshot이 다시 시도 */ }
    });
  });
}
/** 저장본 정보 { date, count } 또는 null */
// 날짜·건수는 작은 meta 파일에서 — 36MB 본문은 저장본이 실제로 필요할 때만 푼다 (키 있는 PC는 풀지 않음)
export const SNAPSHOT_META = path.join(ROOT, 'snapshot', 'law-api.meta.json');
export const snapshotInfo = () => {
  try { if (fs.existsSync(SNAPSHOT_META)) { const m = JSON.parse(fs.readFileSync(SNAPSHOT_META, 'utf8')); return { date: m.date, count: m.count }; } } catch { /* 아래로 */ }
  if (!fs.existsSync(SNAPSHOT_FILE)) return null;
  const s = loadSnapshot();
  return s ? { date: s.date, count: s.count } : null;
};
// 저장본 날짜 — 저장본으로 답할 때마다 meta 파일을 다시 읽지 않게 한 번만 (대전 오프라인 검진에서 2,857번 읽던 것)
let snapDay;
const snapshotDay = () => (snapDay === undefined ? (snapDay = snapshotInfo()?.date ?? null) : snapDay);
/**
 * 인증키가 있는데 법제처에 닿지 못해(장애·IP 미등록·인터넷 끊김) 지난 조회·저장본으로 답한 수 — 작업 로그·화면에 알린다
 *   lawFallback(): 서버 전체에서 최근 10분 안의 수 (화면 위 알약 — 연결이 돌아오면 10분 뒤 사라진다)
 *   trackFallback(fn): fn 안에서 생긴 수만 (작업마다 — 동시에 돈 다른 작업의 수가 섞이지 않게)
 */
const FALLBACK_WINDOW = 10 * 60_000;
let fallbackTimes = [], lastFallbackError = null;
const fallbackScope = new AsyncLocalStorage();
function noteFallback(message) {
  fallbackTimes.push(Date.now());
  if (fallbackTimes.length > 10_000) fallbackTimes = fallbackTimes.slice(-5_000);
  lastFallbackError = message;
  const s = fallbackScope.getStore();
  if (s) { s.count++; s.error = message; }
}
export const lawFallback = () => {
  const since = Date.now() - FALLBACK_WINDOW;
  if (fallbackTimes.length && fallbackTimes[0] < since) fallbackTimes = fallbackTimes.filter((t) => t >= since);
  return { count: fallbackTimes.length, error: fallbackTimes.length ? lastFallbackError : null };
};
/** fn을 돌리며 생긴 대체 응답 수 — { result, fallback: { count, error } } */
export async function trackFallback(fn) {
  const s = { count: 0, error: null };
  const result = await fallbackScope.run(s, fn);
  return { result, fallback: s };
}
// spare: 법령 전체 목록에서 찾아 둔 그 이름의 줄(useLawIndex) — 이름별 조회 파일보다 새것이면 그것으로
function fromSaved(cacheKey, cacheFile, spare = null) {
  // 지난 조회 저장본(12시간 지난 것도) → 묶음 저장본
  let stale = !OFFLINE && fs.statSync(cacheFile, { throwIfNoEntry: false });
  const old = stale ? readWhole(cacheFile) : undefined;
  if (old === undefined) stale = false; // 반쪽 파일이면 묶음 저장본으로
  if (spare && spare.at > (stale?.mtimeMs ?? 0)) { note(spare.at); return spare.body; }
  const text = stale ? null : loadSnapshot()?.data(cacheKey);
  if (!stale && !text) return null;
  // 자료 날짜: 지난 조회면 그 파일을 받은 날, 묶음 저장본이면 저장본 날짜
  if (stale) note(stale.mtimeMs);
  else { const d = snapshotDay(); if (d) note(Date.parse(d + 'T12:00:00+09:00'), true); }
  return stale ? old : JSON.parse(text);
}

let lastCall = 0, gate = Promise.resolve();
// 법제처 호출 간격 0.3초 — 여러 조회를 한꺼번에 해도(상위법 확인) 차례로 줄 세운다
function throttle() {
  const turn = gate.then(async () => {
    const wait = lastCall + 300 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
  });
  gate = turn.catch(() => {});
  return turn;
}
// 이번 검진이 실제로 쓴 법제처 자료의 날짜 범위 — 받아 둔 응답(캐시)을 쓰면 그 파일을 받은 날, 새로 받으면 오늘
// (판정만 다시(--rejudge)는 오래된 응답을 다시 쓰므로 검진일과 자료 날짜가 다를 수 있다)
// main: 가장 많이 쓴 날 (“주로 10-08, 일부 10-02~10-12”처럼 보이게)
// snapshot: 모든 자료를 묶음 저장본(snapshot/law-api.json.gz)에서 읽었으면 그 저장본 날짜 — 보고서에 “법제처 저장본(2026. 10. 7.) 기준”
let seen = null;
const newSeen = () => Object.assign(new Map(), { snap: 0, all: 0 });
export const dataRangeStart = () => { seen = newSeen(); };
// 화면 작업처럼 여러 작업이 함께 돌 때는 작업마다 따로 센다 (trackDataRange)
const tracked = new AsyncLocalStorage();
const kstDay = kstDate;
function note(ms, snap = false) {
  const m = tracked.getStore() ?? seen;
  if (!m) return;
  const d = kstDay(ms);
  m.set(d, (m.get(d) ?? 0) + 1);
  m.all++;
  if (snap) m.snap++;
}
const rangeOf = (m) => {
  if (!m?.size) return null;
  const days = [...m.keys()].sort();
  return { from: days[0], to: days.at(-1), main: [...m].sort((a, b) => b[1] - a[1])[0][0], snapshot: m.snap && m.snap === m.all ? snapshotDay() : null };
};
export const dataRange = () => rangeOf(seen);
/** fn을 돌리며 쓴 법제처 자료의 날짜 범위를 함께 — { result, range } (range는 dataRange와 같은 모양, 조회가 없었으면 null) */
export async function trackDataRange(fn) {
  const m = newSeen();
  const result = await tracked.run(m, fn);
  return { result, range: rangeOf(m) };
}
/** 인증키 없이 묶음 저장본으로만 동작하는지 — 그 저장본 날짜(예: '2026-10-07'), 아니면 null */
export const snapshotOnlyDay = () => (!lawOc() && snapshotInfo() ? snapshotDay() : null);
/** '2026-10-07' → '2026. 10. 7.' (보고서 표기) */
export const dotDate = (ymd) => {
  const m = String(ymd ?? '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[1]}. ${+m[2]}. ${+m[3]}.` : String(ymd ?? '');
};
async function callApi(pathname, params, spare = null) {
  const oc = lawOc();
  const url = new URL(pathname, HOST);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  const cacheKey = crypto.createHash('sha1').update(url.pathname + '?' + [...url.searchParams].sort().map(([k, v]) => `${k}=${v}`).join('&')).digest('hex');
  if (process.env.LAW_RECORD) { fs.mkdirSync(path.dirname(RECORD_FILE), { recursive: true }); fs.appendFileSync(RECORD_FILE, cacheKey + '\n'); }
  const cacheFile = path.join(CACHE_DIR, cacheKey + '.json');
  // LAW_CACHE_ANY=1: 받아 둔 응답은 오래됐어도 그대로 (일괄 검진 결과를 판정 규칙만 바꿔 다시 낼 때 — src/checkup-batch.js --rejudge)
  // 파일 상태는 한 번만 본다 (있는지·언제 받았는지)
  const st = !OFFLINE && fs.statSync(cacheFile, { throwIfNoEntry: false });
  if (process.env.LAW_CACHE_ANY && spare && spare.at > (st?.mtimeMs ?? 0)) { note(spare.at); return spare.body; }
  if (st && (process.env.LAW_CACHE_ANY || Date.now() - st.mtimeMs < spreadTtl(cacheTtlOf(pathname, params), cacheKey))) {
    const kept = readWhole(cacheFile); // 쓰다 끊긴 반쪽 파일이면 다시 받는다
    if (kept !== undefined) { note(st.mtimeMs); return kept; }
  }
  if (!oc) {
    const saved = fromSaved(cacheKey, cacheFile);
    if (saved) return saved;
    throw new Error(snapshotInfo()
      ? '법제처 인증키가 없어 저장본으로 동작 중인데, 이 조회는 저장본에 없습니다. 예시(examples/)와 대전광역시·충청북도 기준 흐름만 저장본으로 됩니다 — 다른 조회는 .env에 LAW_OC=발급키 줄을 넣으세요.'
      : '법제처 인증키가 없습니다. 환경변수 LAW_OC 또는 .env 파일에 LAW_OC=발급키 줄을 넣으세요.');
  }
  // 원격 MCP: 법제처 조회 하루 상한을 넘으면 저장본만
  if (!remoteMayFetch()) {
    const saved = fromSaved(cacheKey, cacheFile);
    if (saved) return saved;
    throw new Error(REMOTE_CAPPED);
  }
  try {
    const res = await fetchApi(url, oc, cacheFile);
    note(Date.now()); // 실제로 받았을 때만 오늘 자료
    return res;
  } catch (e) {
    // 인증 실패(IP 미등록)·인터넷 끊김이면 저장본으로 — 법제처가 돌려준 오류 코드는 그대로 알린다
    const saved = /오류\(/.test(e.message) ? null : fromSaved(cacheKey, cacheFile, spare);
    if (saved) { noteFallback(e.message); return saved; }
    throw e;
  }
}
/** 원격 MCP 요청이면 조회 한 번을 하루 상한에서 뺀다 — 상한을 넘으면 false(그 요청은 저장본만 쓴다) */
export const REMOTE_CAPPED = '오늘 이 서버의 법제처 조회 횟수 상한에 닿아 저장본만 씁니다. 이 조회는 저장본에 없습니다. 내일 다시 하거나 자기 법제처 키(oc)를 넣어 주세요.';
function remoteMayFetch() {
  const remote = currentRemote();
  if (!remote?.takeFetch) return true;
  if (remote.takeFetch()) return true;
  remote.capped = true;
  return false;
}
async function fetchApi(url, oc, cacheFile) {
  url.searchParams.set('OC', oc);
  await throttle();
  const res = await fetch(url, { headers: { 'User-Agent': 'regulation-agent/0.1' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('법제처 API HTTP ' + res.status);
  const text = await res.text();
  if (!text.trim().startsWith('{')) throw new Error('법제처 API가 JSON 대신 안내 페이지를 돌려줬습니다 — 인증키(OC) 승인 상태를 확인하세요. 다른 PC에서 처음 쓰는 경우 open.law.go.kr의 OPEN API 신청 정보에 이 PC의 IP(또는 도메인) 등록이 필요할 수 있습니다.');
  const json = JSON.parse(text);
  // IP 미등록 등 인증 실패: {"result":"사용자 정보 검증에 실패하였습니다.","msg":…} — 저장하면 빈 목록으로 굳는다(2026. 12. 2. 서울 목록 0건 사고)
  if (typeof json?.result === 'string' && /검증에\s*실패|인증/.test(json.result)) throw new Error(`법제처 API 오류(인증): ${json.result} ${json.msg ?? ''}`.trim());
  // HTTP 200이어도 검색 결과가 오류 코드일 수 있다 — 캐시하지 않고 오류로 (빈 결과로 보면 “찾을 수 없음”으로 오판한다)
  const body = Object.values(json)[0];
  if (body && typeof body === 'object' && body.resultCode && body.resultCode !== '00') throw new Error(`법제처 API 오류(${body.resultCode}): ${body.resultMsg ?? ''}`);
  if (!cacheFile) return json;
  // 응답 속 링크(자치법규상세링크 등)에 인증키가 OC=…로 들어 있다 — 저장본에는 가린다
  writeWhole(cacheFile, maskOc(text));
  return json;
}

const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const ymd = (s) => (s && /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : s || '');
/** 문자 번호 → 글자 (𠮷처럼 번호가 큰 한자도). 없는 번호는 뺀다 */
export const charOf = (n) => (n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');
const stripTags = (s) => String(s ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => charOf(Number(n))).replace(/&amp;/g, '&');

/**
 * 본문에 lawName이 들어 있는 자치법규 후보. 법제처 본문검색은 낱말 단위라 엉뚱한 것도 섞이므로
 * 후보일 뿐이고, 실제 인용 여부는 조문을 받아 확인해야 한다.
 * scope 'city' = 본청만, 'all' = 시·군·구 포함, only = 그 기관만.
 */
export async function searchOrdinanceCandidates(lawName, { region = '대전', scope = 'all', only = null, maxPages = 20 } = {}) {
  const R = REGIONS[region];
  if (!R) throw new Error(`알 수 없는 시·도: ${region}`);
  const seen = new Map();
  let total = 0, read = 0;
  for (let page = 1; page <= pagesFor(R, maxPages); page++) {
    const json = await callApi('/DRF/lawSearch.do', { target: 'ordin', type: 'JSON', query: lawName, search: 2, display: 100, page, org: R.org });
    const body = json.OrdinSearch || {};
    const rows = arr(body.law);
    total = Number(body.totalCnt ?? 0);
    read = Math.min(total, page * 100);
    for (const r of rows) {
      const org = String(r.지자체기관명 || '').trim();
      if (!orgMatch(org, R, scope, only)) continue;
      const mst = r.자치법규일련번호;
      if (!mst || seen.has(mst) || !r.자치법규ID) continue; // ID 없는 행은 같은 법규의 중복 표시
      seen.set(mst, { mst, id: r.자치법규ID, name: ordTitle(r.자치법규명), kind: r.자치법규종류, org, effective: ymd(r.시행일자), revision: r.제개정구분명 });
    }
    if (page * 100 >= total) break;
  }
  // 쪽 수 상한에서 멈췄으면 알린다 (조용히 잘리면 영향 조례를 “없음”으로 오판한다)
  const out = [...seen.values()];
  out.total = total;
  out.truncated = read < total ? { read, total } : null;
  return out;
}

/** 제명에 query가 들어간 자치법규 (주제로 관련 조례를 찾을 때) */
export async function searchOrdinanceByTitle(query, { region = '대전', scope = 'all', only = null, limit = 20, maxPages = null } = {}) {
  const R = REGIONS[region];
  if (!R) throw new Error(`알 수 없는 시·도: ${region}`);
  const out = new Map();
  // 시·도 코드는 소속 시·군·구 결과가 섞여 나오므로 한 기관만 볼 때는 여러 쪽을 넘긴다.
  // 기관코드가 없으면 전국 결과를 이름으로 거르므로 더 넘긴다
  // maxPages: 일상어 확장 검색처럼 덧붙이는 조회는 쪽 수를 줄인다(2026. 12. 15.)
  const pages = Math.min(maxPages ?? Infinity, !R.org ? 5 : scope === 'all' && !only ? 3 : 5);
  for (let page = 1; page <= pages; page++) {
    const json = await callApi('/DRF/lawSearch.do', { target: 'ordin', type: 'JSON', query, display: 100, page, org: R.org });
    const body = json.OrdinSearch || {};
    for (const r of arr(body.law)) {
      const org = String(r.지자체기관명 || '').trim();
      if (!orgMatch(org, R, scope, only)) continue;
      if (!r.자치법규ID || out.has(r.자치법규일련번호)) continue;
      out.set(r.자치법규일련번호, { mst: r.자치법규일련번호, name: ordTitle(r.자치법규명), kind: r.자치법규종류, org, effective: ymd(r.시행일자) });
    }
    if (out.size >= limit || page * 100 >= Number(body.totalCnt ?? 0)) break;
  }
  // 제명이 검색어와 똑같은 것을 앞에 — 시·도에서 「대구광역시 옥외광고물 … 조례」를 찾으면 같은 이름의 군·구 조례가 가나다순으로 먼저 와
  // 본청 것이 20건 밖으로 밀려 “찾지 못했습니다”가 나던 것 (10. 26.)
  const key = lawKey(query);
  return [...out.values()].sort((a, b) => (lawKey(b.name) === key) - (lawKey(a.name) === key)).slice(0, limit);
}

/**
 * 자치법규 한 건의 지난 판들(연혁) — 법제처 자치법규 검색의 nw=2(연혁 포함). 본문의 부칙은 그 판의 부칙만 오므로
 * 기구 개편마다 “다른 조례의 개정”으로 바꾼 기관 이름을 모으려면 판마다 받아야 한다(옛 기관 이름 찾기, 2026. 11. 26.)
 * 이름이 같은 것과, 그것과 자치법규ID가 같은 옛 제명(띄어쓰기만 다른 것 등)을 함께 — 다른 기관의 같은 이름은 뺀다
 * @returns [{ mst, effective, revision }] 시행일 늦은 것부터, 최대 max개
 */
export async function ordinanceVersions(name, org, { max = 80 } = {}) {
  const key = lawKey(name);
  const rows = [];
  for (let page = 1; page <= 3; page++) {
    const body = (await callApi('/DRF/lawSearch.do', { target: 'ordin', type: 'JSON', query: name, display: 100, page, nw: 2 })).OrdinSearch || {};
    rows.push(...arr(body.law));
    if (page * 100 >= Number(body.totalCnt ?? 0)) break;
  }
  const own = (r) => !org || lawKey(r.지자체기관명) === lawKey(org);
  const ids = new Set(rows.filter((r) => own(r) && lawKey(ordTitle(r.자치법규명)) === key).map((r) => String(r.자치법규ID)));
  const seen = new Map();
  for (const r of rows) if (own(r) && ids.has(String(r.자치법규ID)) && r.자치법규일련번호 && !seen.has(r.자치법규일련번호)) seen.set(r.자치법규일련번호, { mst: r.자치법규일련번호, effective: ymd(r.시행일자), revision: r.제개정구분명 ?? '', promulgated: ymd(r.공포일자), no: r.공포번호 ? String(r.공포번호) : '' });
  return [...seen.values()].sort((a, b) => b.effective.localeCompare(a.effective)).slice(0, max);
}

/**
 * 우리 기관 조례 제목 찾기 — 시·도는 소속 시·군 조례까지 보되, 결과가 차서 잘렸으면 본청 것만 한 번 더 찾아 앞에 둔다.
 * 「충청북도 건축 조례」처럼 본청 것이 “괴산군 …”·“단양군 …”에 밀려 limit 밖으로 빠지던 것 (10. 27.)
 * 잘리지 않았으면 더 부르지 않는다 — 대전광역시는 본청 이름이 가나다순으로 앞이라 대개 한 번으로 끝난다
 */
export async function searchOwnOrdinances(query, home, { limit = 30, maxPages = null } = {}) {
  const sido = home.level === 'sido';
  let rows;
  try {
    rows = await searchOrdinanceByTitle(query, sido ? { region: home.sidoKey, scope: 'all', limit, maxPages } : { region: home.sidoKey, only: home.org, limit, maxPages });
  } catch (e) {
    // 키 없는 저장본에는 녹화해 둔 검색어(“인재개발원”)만 있어, 치는 도중의 “인재개”가 빨간 오류로 뜨던 것 (시연 점검 2026. 11. 21.)
    // 저장본에 든 우리 기관 자치법규 전체 목록(건강검진용)에서 제명으로 찾는다. 목록도 없는 기관이면 원래 오류 그대로
    if (!snapshotOnlyDay()) throw e;
    const all = await listOrgOrdinances(home.org, home.sidoKey).catch(() => null);
    if (!all) throw e;
    const key = lawKey(query);
    return all.filter((r) => lawKey(r.name).includes(key)).sort((a, b) => (lawKey(b.name) === key) - (lawKey(a.name) === key)).slice(0, limit);
  }
  // 본청만 다시 찾기가 실패해도(키 없는 저장본에 그 열쇠가 없는 등) 첫 결과는 살린다
  const own = sido && rows.length >= limit && !maxPages ? await searchOrdinanceByTitle(query, { region: home.sidoKey, scope: 'city', limit }).catch(() => []) : [];
  const ours = (a, b) => (a.org === home.org ? -1 : 0) - (b.org === home.org ? -1 : 0);
  return [...new Map([...own, ...rows].map((r) => [r.mst, r])).values()].sort(ours).slice(0, limit);
}

/**
 * 시·도 소속 기초자치단체 이름 목록 — 모든 지자체에 있는 “행정기구” 조례로 기관명을 모은다.
 * @returns ['경기도 가평군', …] (본청·교육청 제외, 가나다순)
 */
export async function listSigungu(region) {
  const R = REGIONS[region];
  if (!R) return [];
  const names = new Set();
  // 기관코드가 없으면 전국 결과를 이름으로 거르므로 조회어를 늘려 빠지는 곳을 줄인다
  for (const query of R.org ? ['행정기구'] : ['행정기구', '지방공무원 정원', '공유재산']) {
    for (let page = 1; page <= (R.org ? 3 : 15); page++) {
      const json = await callApi('/DRF/lawSearch.do', { target: 'ordin', type: 'JSON', query, display: 100, page, org: R.org });
      const body = json.OrdinSearch || {};
      for (const r of arr(body.law)) {
        const org = String(r.지자체기관명 || '').trim();
        if (org.startsWith(R.name + ' ') && !/교육청$/.test(org)) names.add(org);
      }
      if (page * 100 >= Number(body.totalCnt ?? 0)) break;
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b, 'ko'));
}

/**
 * 법령(법률·시행령) 현행 본문 — 조문마다 항·호를 줄로 이어 붙인 text.
 * name에 “시행령”을 붙이면 시행령. 정확히 같은 이름만.
 */
export async function getLaw(name) {
  // 이름이 꼭 같은 것만(띄어쓰기ㆍ가운뎃점 차이는 같음) — 앞부분만 같은 다른 법령은 집지 않는다. 첫 20건에 없거나 저장본에 그 검색어가 없으면
  // 건강검진과 같은 방법(exactLaw)으로 다시 찾는다 — 키 없는 PC의 초안 점검이 인용 법령 1,283종 가운데 1,237종을 못 읽었다(2026. 12. 26.)
  const key = lawKey(name);
  let pick = null, failed = null;
  try {
    const s = await callApi('/DRF/lawSearch.do', { target: 'law', type: 'JSON', query: name, display: 20 });
    pick = arr((s.LawSearch || {}).law).find((r) => lawKey(r.법령명한글) === key) ?? null;
  } catch (e) { failed = e; }
  if (!pick) {
    try { pick = (await exactLaw(String(name).trim())).hit; } catch (e) { throw failed ?? e; }
  }
  return pick ? loadLaw(pick) : null;
}

/**
 * 법제처는 열여섯째 항부터 ⑯ 대신 “<16>”으로 적어 보낸다(항번호 칸과 항 글 머리 둘 다) — 다른 항처럼 동그라미 번호로 바꾼다.
 * 그대로 두면 꺾쇠 꼬리표로 지워져 항 번호를 잃고, 있는 항을 “없는 항”으로 띄운다
 * (「화물자동차 운수사업법」 제11조제20항 — 충청북도 화물자동차 운수사업법 위반행위 신고포상금 지급에 관한 조례 제2조)
 */
const circledHang = (v) => String(v ?? '').replace(/^\s*<(\d{1,2})>/, (m, n) => CIRCLED[n - 1] ?? m);

/**
 * 법령 본문 — 시행일 기준(eflaw)으로 받는다. 공포 기준(law) 본문에는 먼저 공포됐지만 아직 시행되지 않은 개정이 섞여 온다:
 * 「평생교육법」 제20조의2는 2027. 5. 12. 삭제되는데 2026. 12. 3. 시행 판의 공포 기준 본문에 벌써 “삭제”로 적혀, 살아 있는 조를 “삭제된 조문”으로 띄웠다(2026. 12. 23.).
 * 시행일 기준 본문을 받지 못하면(키 없는 PC의 저장본 등) 예전처럼 공포 기준 본문을 쓴다.
 */
async function lawBody(pick) {
  const MST = pick.법령일련번호, efYd = String(pick.시행일자 ?? '').replace(/\D/g, '');
  // 잠깐 끊긴 것이면 두 번 더 — 조용히 공포 기준 본문으로 넘어가면 시행 전 개정이 다시 섞인다
  for (let n = 0; /^\d{8}$/.test(efYd) && n < 3; n++) {
    try {
      const L = (await callApi('/DRF/lawService.do', { target: 'eflaw', type: 'JSON', MST, efYd })).법령;
      if (arr(L?.조문?.조문단위).length) return L;
      break;
    } catch { if (!lawOc() || OFFLINE) break; if (n < 2) await new Promise((r) => setTimeout(r, 700 * (n + 1))); }
  }
  if (lawOc() && !OFFLINE && efYd) console.error(`시행일 기준 본문을 받지 못해 공포 기준 본문으로 봅니다: ${pick.법령명한글} (${MST}, ${efYd})`);
  return (await callApi('/DRF/lawService.do', { target: 'law', type: 'JSON', MST })).법령 || {};
}

/** 검색 결과 한 줄(법령일련번호·법령명한글·시행일자·소관부처명) → 본문 */
async function loadLaw(pick) {
  const L = await lawBody(pick);
  const articles = arr(L.조문?.조문단위).filter((a) => a.조문여부 === '조문').map((a) => {
    const lines = [stripTags(a.조문내용).trim()];
    for (const hg of arr(a.항)) {
      if (hg.항내용) lines.push(stripTags(circledHang(arr(hg.항내용).join(' '))).trim());
      for (const ho of arr(hg.호)) {
        lines.push(stripTags(arr(ho.호내용).join(' ')).trim());
        for (const mk of arr(ho.목)) lines.push(stripTags(arr(mk.목내용).join(' ')).trim());
      }
    }
    const jo = +a.조문번호, joSub = +(a.조문가지번호 || 0);
    return { jo, joSub, label: `제${jo}조${joSub ? '의' + joSub : ''}`, title: a.조문제목 ?? '', text: lines.filter(Boolean).join('\n') };
  });
  // 조문 구조(건강검진에서 인용한 항·호가 있는지 볼 때): 조 → { deleted, hangs: {항번호: [호 키]}, deletedParts: ['항-호'] }
  // 항이 없는 조의 호는 항 0에. “1. 삭제” “② 삭제”처럼 번호만 남은 항·호는 deletedParts에 (호 키가 비면 항 전체)
  const structure = {};
  const isDeleted = (s) => /^\s*(?:[①-⑳㉑-㉟㊱-㊿]|\d+(?:의\d+)?\.|[가-힣]\.)?\s*(?:삭제|\(삭제\))\s*(?:<[^>]*>)?\s*$/.test(stripTags(arr(s).join(' ')));
  for (const a of arr(L.조문?.조문단위).filter((x) => x.조문여부 === '조문')) {
    const jo = +a.조문번호, joSub = +(a.조문가지번호 || 0);
    const hangs = {}, deletedParts = [], moks = {};
    // 항·호 본문(호·목 글까지) — 번호는 그대로인데 내용이 바뀐 인용을 가릴 때 (학칙 「지방공무원 복무규정」 제7조의7제8항: 자녀돌봄휴가 → 지금 육아시간)
    const texts = {};
    const flat = (v) => stripTags(arr(v).join(' ')).trim();
    for (const hg of arr(a.항)) {
      // 번호 칸이 빈 항은 0 — ''.indexOf는 0이라 그대로 찾으면 항 없는 조의 호가 제1항 밑으로 들어간다
      const no = circledHang(hg.항번호).trim(), n = no ? CIRCLED.indexOf(no) + 1 : 0;
      const hangText = circledHang(arr(hg.항내용).join(' '));
      if (n && hg.항내용 && isDeleted(hangText)) deletedParts.push(`${n}-`);
      texts[`${n}-`] = [texts[`${n}-`], flat(hangText), ...arr(hg.호).flatMap((h) => [flat(h.호내용), ...arr(h.목).map((mk) => flat(mk.목내용))])].filter(Boolean).join('\n');
      const hos = arr(hg.호).map((h) => {
        const b = String(h.호번호 ?? '').replace(/\.$/, '').trim();
        const key = b && !b.includes('의') && +h.호가지번호 ? `${b}의${+h.호가지번호}` : b;
        if (key && isDeleted(h.호내용)) deletedParts.push(`${n}-${key}`);
        if (key) texts[`${n}-${key}`] = [flat(h.호내용), ...arr(h.목).map((mk) => flat(mk.목내용))].filter(Boolean).join('\n');
        // 목: 호마다 가·나·다… 번호 (24차 C6 — 없는 목 인용을 잡으려고). 목번호 칸이 비면 목 글 머리(“가.”)에서
        if (key) moks[`${n}-${key}`] = arr(h.목).map((mk) => {
          const num = mokNum((String(mk.목번호 ?? '').trim() || stripTags(arr(mk.목내용).join(' ')).trim()).match(/^([가-하])\s*\./)?.[1] ?? '');
          if (num && isDeleted(mk.목내용)) deletedParts.push(`${n}-${key}-${num}`);
          return num;
        }).filter(Boolean);
        return key;
      }).filter(Boolean);
      hangs[n] = [...(hangs[n] ?? []), ...hos];
    }
    // 본문이 “제12조”뿐인 빈 조 — 조문을 다른 번호로 옮기고 번호만 남은 것 ([종전 제12조는 제24조로 이동 <2012.5.30>])
    const moved = /^제\d+조(?:의\d+)?$/.test(stripTags(a.조문내용).trim()) && !arr(a.항).length;
    const movedTo = moved ? String(a.조문참고자료 ?? '').match(/종전\s*제\d+조(?:의\d+)?(?:은|는)\s*(제\d+조(?:의\d+)?)로\s*이동/)?.[1] ?? null : null;
    structure[`${jo}-${joSub}`] = { deleted: /^제\d+조(?:의\d+)?\s*삭제/.test(stripTags(a.조문내용).trim()), title: a.조문제목 ?? '', hangs, deletedParts, moks, texts, ...(moved ? { moved, movedTo } : {}) };
  }
  const info = L.기본정보 || {};
  // 별표 목록(서식은 뺀다) — 내용은 한글 첨부로 받는다(getAnnex). 건강검진이 시행령의 과태료 부과기준 별표를 볼 때 쓴다(checkup/fines-decree.js)
  const annexes = arr(L.별표?.별표단위).filter((b) => b.별표구분 === '별표').map((b) => {
    const n = parseInt(b.별표번호, 10) || 0, sub = parseInt(b.별표가지번호, 10) || 0;
    const seq = String(b.별표서식파일링크 ?? '').match(/flSeq=(\d+)/)?.[1];
    return { label: `별표${n ? ' ' + n : ''}${n && sub ? '의' + sub : ''}`, title: stripTags(b.별표제목 ?? '').trim(), download: seq ? `${HOST}/flDownload.do?flSeq=${seq}` : '' };
  }).filter((a) => a.download);
  // 조별 시행일(판 시행일과 다른 조만)과 부칙 — 시점별 적용 법령(src/mcp/version.js)이 쓴다
  const articleStarts = {};
  for (const a of arr(L.조문?.조문단위).filter((x) => x.조문여부 === '조문')) {
    const d = ymd(String(a.조문시행일자 ?? '')), jo = +a.조문번호, joSub = +(a.조문가지번호 || 0);
    if (d && d !== ymd(pick.시행일자)) articleStarts[`제${jo}조${joSub ? '의' + joSub : ''}`] = d;
  }
  const addenda = arr(L.부칙?.부칙단위).map((b) => ({ promulgated: ymd(String(b.부칙공포일자 ?? '')), lines: arr(b.부칙내용).flat(Infinity).map((t) => stripTags(t).trim()).filter(Boolean) }));
  return { name: pick.법령명한글, mst: pick.법령일련번호, effective: ymd(pick.시행일자), promulgated: ymd(pick.공포일자), kind: pick.제개정구분명 ?? '', ministry: pick.소관부처명 ?? '', articles, link: `${HOST}/법령/${encodeURIComponent(pick.법령명한글)}`, structure, annexes, previousName: info.이전법령명 || null, lawId: pick.법령ID ?? null, articleStarts, addenda };
}

/**
 * 법령 연혁(옛 판 포함) 검색 결과 전부 — 부분 일치라 「주택법」은 「주택법 시행령」 등까지 568건이 온다.
 * 첫 100건만 보면 2003년 「주택건설촉진법」→「주택법」 전부개정 같은 옛 판을 놓쳐 끝까지 넘긴다 (10쪽까지)
 */
async function lawHistory(query) {
  const rows = [];
  for (let page = 1; page <= 10; page++) {
    const body = (await callApi('/DRF/lawSearch.do', { target: 'eflaw', type: 'JSON', query, nw: 1, display: 100, page })).LawSearch ?? {};
    rows.push(...arr(body.law));
    if (page * 100 >= Number(body.totalCnt ?? 0)) break;
  }
  return rows;
}

/**
 * 법령의 가장 최근 개정 — 법제처 신구법 비교 (바뀐 조문만 전·후로 온다)
 * 항마다 따로 오는 조각을 조 단위로 묶는다: “제4조의2<P>(제목)</P> …”로 시작하는 조각부터 다음 조 머리 전까지
 * @returns { lawId, name, before: { effective, promulgation, kind }, after: {…}, articles: [{ label, jo, joSub, title, old, new }] } | null
 */
export async function getOldAndNew(name, lawId = null) {
  const s = await callApi('/DRF/lawSearch.do', { target: 'oldAndNew', type: 'JSON', query: name, display: 50 });
  const rows = arr(Object.values(s)[0]?.oldAndNew);
  const hit = rows.find((r) => r.현행연혁코드 === '현행' && (lawId ? String(r.신구법ID) === String(lawId) : lawKey(r.신구법명) === lawKey(name)));
  if (!hit) return null;
  const d = Object.values(await callApi('/DRF/lawService.do', { target: 'oldAndNew', type: 'JSON', MST: hit.신구법일련번호 }))[0] ?? {};
  const clean = (t) => stripTags(String(t ?? '').replace(/<\/P>\s*<P>/gi, '\n')).replace(/[ \t]+/g, ' ').trim();
  // 전·후는 대비표의 같은 줄(no)끼리 짝 — 신설 조는 앞쪽 줄이 비어 있다
  const byNo = (list) => new Map(arr(list?.조문).map((c) => [String(c.no), clean(c.content)]));
  const O = byNo(d.구조문목록), N = byNo(d.신조문목록);
  const nos = [...new Set([...O.keys(), ...N.keys()])].sort((a, b) => +a - +b);
  const head = (t) => t.match(/^제(\d+)조(?:의(\d+))?\s*(?:\(([^)]*)\))?/);
  const articles = [];
  for (const no of nos) {
    const o = O.get(no) ?? '', n = N.get(no) ?? '';
    const m = head(n) ?? head(o); // 조 머리가 있는 줄에서 새 조가 시작 (삭제된 조는 앞쪽에만 머리가 있다)
    if (m || !articles.length) {
      const jo = m ? +m[1] : 0, joSub = m?.[2] ? +m[2] : 0;
      articles.push({ jo, joSub, label: jo ? `제${jo}조${joSub ? '의' + joSub : ''}` : '(조 번호 없음)', title: m?.[3] ?? '', old: o, new: n });
    } else {
      const a = articles.at(-1);
      if (o) a.old = a.old ? `${a.old}\n${o}` : o;
      if (n) a.new = a.new ? `${a.new}\n${n}` : n;
    }
  }
  const info = (b) => ({ effective: ymd(b?.시행일자), promulgation: b?.공포번호 ?? null, kind: b?.제개정구분명 ?? null });
  const before = info(d.구조문_기본정보), after = info(d.신조문_기본정보);
  // 시행 예정 개정이 겹치면 법제처는 공포 순으로 짝지어 “전”이 더 늦게 시행되는 판일 수 있다
  return { lawId: hit.신구법ID, name: hit.신구법명, before, after, overlap: !!(before.effective && after.effective && before.effective > after.effective), articles };
}

/** 그 날짜 뒤에 시행된 개정 수 (같은 법령ID, 연혁 기준) — 신구법 비교는 가장 최근 개정 하나만 보여 주므로 */
// 연혁 검색에는 현행 판이 들어 있지 않다 — 현행 판(cur)도 그 날짜 뒤 시행이면 함께 센다(전에는 늘 하나 적어 “여러 번 개정됨” 안내가 빠졌다, 2026. 12. 23.)
export async function revisionsSince(name, lawId, date, cur = null) {
  const want = String(date ?? '').replace(/-/g, '');
  const seen = new Set();
  if (cur?.mst && String(cur.effective ?? '').replace(/-/g, '') > want) seen.add(String(cur.mst));
  for (const r of await lawHistory(name)) {
    if (String(r.법령ID) === String(lawId) && String(r.시행일자) > want) seen.add(String(r.법령일련번호));
  }
  return seen.size;
}

/**
 * 법령의 지난 판들(연혁) — 같은 법령ID, 현행 판보다 먼저 시행된 것, 늦게 시행된 것부터. 본문은 받지 않는다(loadVersion)
 * 인용 뒤에 적은 제도 이름이 지금 법령에 없을 때, 예전 판에는 그 조에 있었는지 볼 때 쓴다
 * (학칙 「지방공무원 복무규정」 제7조의7제8항 “자녀돌봄휴가” — 지금 그 항은 육아시간, 자녀돌봄휴가는 가족돌봄휴가로 바뀜)
 * @returns [{ mst, name, lawId, effective: 'YYYY-MM-DD', promulgated: 'YYYY-MM-DD', kind }]
 */
export async function pastVersions(law) {
  const key = lawKey(law.name), now = String(law.effective ?? '').replace(/-/g, '');
  const rows = (await lawHistory(String(law.name).trim()))
    .filter((r) => (law.lawId && r.법령ID ? String(r.법령ID) === String(law.lawId) : lawKey(r.법령명한글) === key)
      && String(r.법령일련번호) !== String(law.mst) && (!now || String(r.시행일자) < now));
  // 한 판에 시행일이 여럿이면(조별 시행일) 가장 이른 날이 그 판의 시행일 — 목록 차례에 기대지 않는다
  rows.sort((a, b) => String(b.시행일자).localeCompare(String(a.시행일자)));
  return [...new Map(rows.map((r) => [String(r.법령일련번호), r])).values()]
    .map((r) => ({ mst: String(r.법령일련번호), name: r.법령명한글, lawId: r.법령ID ?? null, effective: ymd(r.시행일자), promulgated: ymd(r.공포일자), kind: r.제개정구분명 ?? '' }))
    .sort((a, b) => b.effective.localeCompare(a.effective) || b.promulgated.localeCompare(a.promulgated));
}
/** 지난 판 하나의 본문 (pastVersions 의 한 줄) — 현행 본문과 같은 꼴(structure 포함) */
export const loadVersion = (v) => loadLaw({ 법령일련번호: v.mst, 법령명한글: v.name, 시행일자: String(v.effective ?? '').replace(/-/g, ''), 법령ID: v.lawId });

/* ── 법령 전체 목록으로 한꺼번에 (건강검진) ─────────────────────────────── */
/**
 * 건강검진은 인용한 법령마다 “현행 판은 무엇인지”, “시행 예정 판이 있는지”를 이름으로 하나씩 물었다(대전 1,645번, 0.3초 간격이라 8분 남짓).
 * 이름 없이 검색하면 법제처가 현행 법령 전체와 시행 예정 전체를 100건씩 준다 — 수십 번이면 끝난다(2026. 12. 23.).
 *   · 검진(src/checkup/worker.js)과 일괄 검진(src/checkup-batch.js)만 useLawIndex()로 켠다. 나머지 화면·MCP는 그대로 하나씩 묻는다
 *   · 받은 줄 수가 법제처가 알린 전체 건수와 꼭 맞을 때만 쓴다. 어긋나면 처음부터 한 번 더 받고, 그래도 안 맞거나 실패하면 예전처럼 하나씩 묻는다
 *   · 목록에 그 이름이 없으면(약칭·옛 이름·오타) 예전 검색을 그대로 한다 — ‘없는 법령’ 판단을 목록만 보고 하지 않는다
 *   · 12시간 지나면 새로 받는다(검색 결과를 두는 시간과 같음). LAW_INDEX=0이면 쓰지 않는다
 */
const INDEX_FILE = path.join(CACHE_DIR, 'law-index.json');
const INDEX_MIN = { law: 3000, eflaw: 1 }; // 현행 법령은 5천 건 남짓 — 너무 적게 오면 전체 목록이 아니다
const INDEX_FIELDS = ['법령일련번호', '법령ID', '법령명한글', '법령약칭명', '시행일자', '공포일자', '제개정구분명', '소관부처명', '현행연혁코드'];
let indexOn = false, indexLog = () => {}, indexNow = null; // indexNow: Promise<{ at, law: Map, eflaw: Map } | null>, .until
export function useLawIndex({ log = () => {} } = {}) { indexOn = process.env.LAW_INDEX !== '0'; indexLog = log; }
// LAW_CACHE_ANY(--rejudge): 목록은 그 뒤 다른 기관 검진이 새로 받았을 수 있다 — 쓰지 않고, 검진 때 이름마다 적어 둔 줄(keepNamed)로 답한다
const indexUsable = () => indexOn && !!lawOc() && !process.env.LAW_CACHE_ANY && !OFFLINE && !process.env.LAW_RECORD && !currentRemote();
async function fetchWhole(target) {
  const rows = [];
  let total = null;
  for (let page = 1; page <= 200; page++) {
    const url = new URL('/DRF/lawSearch.do', HOST);
    for (const [k, v] of Object.entries({ target, type: 'JSON', display: 100, page, ...(target === 'eflaw' ? { nw: 2 } : {}) })) url.searchParams.set(k, String(v));
    const body = (await fetchApi(url, lawOc(), null)).LawSearch ?? {};
    const n = Number(body.totalCnt), got = arr(body.law);
    if (!Number.isInteger(n) || (total != null && n !== total)) return null; // 받는 사이 목록이 바뀌었다
    total = n;
    rows.push(...got);
    if (rows.length >= total || !got.length) break;
  }
  const uniq = new Set(rows.map((r) => `${r.법령일련번호}|${r.시행일자}`));
  if (rows.length !== total || uniq.size !== total || total < INDEX_MIN[target] || rows.some((r) => !r.법령일련번호 || !r.법령명한글)) return null;
  return rows.map((r) => Object.fromEntries(INDEX_FIELDS.map((k) => [k, r[k]])));
}
// 시행 예정 목록은 “없으면 시행 예정 판이 없다”로 읽는다 — 쪽을 넘기는 사이 한 건이 빠지고 한 건이 생기면 건수는 맞는데 한 줄을 놓친다. 잇따라 두 번 받은 것이 같을 때만 쓴다
// (현행 목록에서 빠진 이름은 예전 검색으로 넘어가므로 한 번이면 된다)
async function fetchSettled(target) {
  if (target === 'law') return (await fetchWhole(target)) ?? (await fetchWhole(target));
  const sig = (rows) => rows && rows.map((r) => `${r.법령일련번호}|${r.시행일자}`).sort().join('\n');
  let prev = await fetchWhole(target);
  for (let i = 0; i < 2; i++) {
    const next = await fetchWhole(target);
    if (next && sig(next) === sig(prev)) return next;
    prev = next;
  }
  return null;
}
/**
 * 목록에서 찾은 줄을 이름마다 따로 적어 둔다 — 예전에 이름별 조회가 남기던 파일의 몫.
 * 인터넷이 끊겼을 때 지난 조회로 버티고(fromSaved), 판정만 다시(--rejudge) 할 때 그 검진이 본 판 그대로 답하는 데 쓴다.
 */
const namedFile = (target, key) => path.join(CACHE_DIR, `ix-${crypto.createHash('sha1').update(`${target}|${key}`).digest('hex')}.json`);
const namedDone = new Map(); // 파일 → 적은 목록의 받은 때
function keepNamed(target, key, at, rows) {
  const f = namedFile(target, key);
  if (namedDone.get(f) === at) return;
  namedDone.set(f, at);
  try { const tmp = `${f}.${crypto.randomUUID()}.tmp`; fs.writeFileSync(tmp, JSON.stringify({ at, rows })); fs.renameSync(tmp, f); } catch { /* 못 적어도 이번 검진에는 지장 없다 */ }
}
function namedSpare(target, key) {
  // 검진이 이름별 조회 파일을 더 남기지 않으므로, 목록을 쓰지 않는 화면(의견조회ㆍ조례 고치기)도 끊겼을 때 이것을 본다
  if (process.env.LAW_INDEX === '0' || OFFLINE) return null;
  try { const s = JSON.parse(fs.readFileSync(namedFile(target, key), 'utf8')); return Array.isArray(s.rows) && s.at <= Date.now() ? { at: s.at, body: { LawSearch: { law: s.rows } } } : null; } catch { return null; }
}
const byLawKey = (rows) => { const m = new Map(); for (const r of rows) { const k = lawKey(r.법령명한글); (m.get(k) ?? m.set(k, []).get(k)).push(r); } return m; };
async function loadIndex() {
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8')); } catch { /* 처음이거나 깨짐 — 새로 받는다 */ }
  const whole = Array.isArray(saved?.law) && Array.isArray(saved.eflaw) && saved.at <= Date.now();
  if (!whole || saved.at <= Date.now() - CACHE_TTL) {
    const at = Date.now(), got = {};
    for (const target of ['law', 'eflaw']) {
      got[target] = await fetchSettled(target);
      if (!got[target]) { indexLog('법령 전체 목록이 온전히 오지 않아 법령마다 하나씩 확인합니다'); return null; }
    }
    saved = { at, ...got };
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const tmp = `${INDEX_FILE}.${crypto.randomUUID()}.tmp`; // 일괄 검진과 화면 검진, 한 서버의 두 기관 검진(일꾼)이 함께 써도 반쪽 파일이 남지 않게
    fs.writeFileSync(tmp, JSON.stringify(saved));
    fs.renameSync(tmp, INDEX_FILE);
    indexLog(`법령 전체 목록을 받았습니다 — 현행 ${got.law.length}건, 시행 예정 ${got.eflaw.length}건`);
  }
  return { at: saved.at, law: byLawKey(saved.law), eflaw: byLawKey(saved.eflaw) };
}
async function lawIndex() {
  if (!indexUsable()) return null;
  if (!indexNow || Date.now() > indexNow.until) {
    const mine = { until: Date.now() + CACHE_TTL };
    mine.p = loadIndex().then((x) => { if (x) mine.until = x.at + CACHE_TTL; return x; }, (e) => { mine.until = Date.now() + 10 * 60e3; /* 잠깐 끊긴 것일 수 있다 — 10분 뒤 다시 */ indexLog(`법령 전체 목록을 받지 못해 하나씩 확인합니다 (${e.message})`); return null; });
    indexNow = mine;
  }
  return indexNow.p;
}

/** 현행 법령 검색 결과 중 이름이 정확히 같은 것 (띄어쓰기·가운뎃점 차이는 같음) */
async function exactLaw(name) {
  const key = lawKey(name);
  const whole = await lawIndex(), same = whole?.law.get(key);
  if (same) { note(whole.at); keepNamed('law', key, whole.at, same); return { hit: same[0], rows: same }; }
  const spare = whole ? null : namedSpare('law', key);
  for (const query of [...new Set([name.replace(/[·‧∙•]/g, 'ㆍ'), name])]) {
    const s = await callApi('/DRF/lawSearch.do', { target: 'law', type: 'JSON', query, display: 100 }, spare);
    const rows = arr((s.LawSearch || {}).law);
    const hit = rows.find((r) => lawKey(r.법령명한글) === key);
    if (hit) return { hit, rows };
    if (query === name) return { hit: null, rows };
  }
  return { hit: null, rows: [] };
}

/**
 * 없는 법령 이름과 가장 닮은 현행 법령 — 「축산물 위관리생법」 → 「축산물 위생관리법」(2026. 12. 27.)
 * 전체 목록이 있으면 거기서, 없으면 이름의 긴 낱말 둘로 검색해 고른다. 저장본만 쓰는 때는 검색할 수 없어 오류가 난다(부르는 쪽이 넘긴다)
 * @returns 법령 이름 | null
 */
const LAW_TAIL = /(?:등)?에관한(?:특별|특례)?(?:조치)?(?:법률|법)$|(?:법률|법)$/;
export function closestLaw(name, names) {
  const tail = (n) => lawKey(n).match(/시행(?:령|규칙)$/)?.[0] ?? '';
  const core = (n) => lawKey(n).replace(/시행(?:령|규칙)$/, '').replace(LAW_TAIL, '');
  const mine = core(name), kind = tail(name);
  return [...new Set(names)].filter((n) => tail(n) === kind && lawKey(n) !== lawKey(name)).map((n) => ({ name: n, score: nameSimilarity(mine, core(n)) }))
    .filter((x) => x.score >= 0.6).sort((a, b) => b.score - a.score)[0]?.name ?? null;
}
export async function similarLaw(name) {
  const whole = await lawIndex();
  if (whole) return closestLaw(name, [...whole.law.values()].map((rows) => rows[0].법령명한글));
  const words = [...new Set(String(name).split(/[^가-힣]+/).map((w) => w.replace(/(?<=..)(?:의|등)$/, '')))]
    .filter((w) => w.length >= 2 && !/^(?:관한|대한|위한|따른|등에|법률|시행령|시행규칙|특별법|특별조치법|지원|육성|운영|관리)$/.test(w)).sort((a, b) => b.length - a.length).slice(0, 2);
  const found = [];
  for (const query of words) found.push(...arr((await callApi('/DRF/lawSearch.do', { target: 'law', type: 'JSON', query, display: 100 })).LawSearch?.law).map((r) => r.법령명한글));
  return closestLaw(name, found);
}

/** 현행 법령에 꼭 그 이름으로 있을 때만 본문 — 약칭·옛 이름은 따라가지 않는다 (없으면 null) */
export async function findExactLaw(name) {
  const { hit } = await exactLaw(String(name).trim());
  return hit ? loadLaw(hit) : null;
}
/**
 * 기간 안에 공포(by: 'anc')되거나 시행(by: 'ef')된 법령 판 목록 — 법제처 시행일 법령 검색의 공포일자·시행일자 범위(ancYd·efYd).
 * 법령 개정 감시(src/mcp/changes.js)가 공포만 되고 시행 전인 개정과, 우리가 아직 인용하지 않은 새 법(제정)을 찾는 데 쓴다. 본문은 받지 않는다.
 * @param kind 제개정 종류 코드(300201 제정 등, 없으면 모두)
 * @returns [{ name, mst, lawId, effective, promulgated, kind }]
 */
export async function recentLaws({ from, to, by = 'anc', kind = null, maxPages = 5 }) {
  const range = `${String(from).replace(/-/g, '')}~${String(to).replace(/-/g, '')}`;
  const rows = [];
  for (let page = 1; page <= maxPages; page++) {
    const body = (await callApi('/DRF/lawSearch.do', { target: 'eflaw', type: 'JSON', display: 100, page, [by === 'ef' ? 'efYd' : 'ancYd']: range, ...(kind ? { rrClsCd: kind } : {}) })).LawSearch ?? {};
    rows.push(...arr(body.law));
    if (page * 100 >= Number(body.totalCnt ?? 0)) break;
  }
  const out = new Map();
  for (const r of rows) out.set(String(r.법령일련번호), { name: r.법령명한글, mst: String(r.법령일련번호), lawId: r.법령ID ?? null, effective: ymd(r.시행일자), promulgated: ymd(r.공포일자), kind: r.제개정구분명 ?? '' });
  return [...out.values()];
}

/**
 * 그 법령의 시행 예정 판(공포되어 시행을 기다리는 판) 본문들 — 같은 법령ID, 시행일이 오늘 뒤인 것 (없으면 [])
 * 현행에 없는 조·항·호가 곧 신설될 자리인지 볼 때 쓴다 (「탄소중립기본법」 제2조제12호의2: 2026. 9. 8. 공포, 2027. 3. 9. 시행)
 */
export async function upcomingVersions(law, today = kstDate(Date.now())) {
  const key = lawKey(law.name), day = today.replace(/-/g, '');
  const whole = await lawIndex();
  if (whole) { note(whole.at); keepNamed('eflaw', key, whole.at, whole.eflaw.get(key) ?? []); }
  const rows = (whole ? whole.eflaw.get(key) ?? [] : arr((await callApi('/DRF/lawSearch.do', { target: 'eflaw', type: 'JSON', query: String(law.name).trim(), nw: 2, display: 100 }, namedSpare('eflaw', key))).LawSearch?.law))
    .filter((r) => lawKey(r.법령명한글) === key && String(r.시행일자) > day && (!law.lawId || !r.법령ID || String(r.법령ID) === String(law.lawId)) && !(String(r.법령일련번호) === String(law.mst) && String(r.시행일자) === String(law.effective ?? r.시행일자).replace(/-/g, '')));
  const out = [];
  // 한 공포본이 날을 나누어 시행되면 시행일마다 다른 판이다(「대기환경보전법 시행령」 2026. 12. 22. 공포, 일부는 2027. 1. 8. 시행)
  for (const r of [...new Map(rows.map((r) => [`${r.법령일련번호}|${r.시행일자}`, r])).values()].sort((a, b) => String(a.시행일자).localeCompare(String(b.시행일자))).slice(0, 3)) out.push(await loadLaw(r));
  return out;
}

/**
 * 이름으로 법령 찾기 — 약칭·바뀐 이름도 따라간다.
 *   약칭        「공원녹지법」 「친환경농어업법 시행령」 — 법제처 “법령약칭명”이 같을 때
 *   옛 이름     법령 연혁(옛 판들의 이름)에서 그 이름을 쓴 법령ID를 찾아 현행으로 잇는다. 여러 번 바뀐 것도 이어진다
 *              (「사무관리규정」 → 「행정업무의 운영 및 혁신에 관한 규정」). 폐지된 법령은 잇지 않는다.
 *   wholeRevision  옛 이름 이후 전부개정이 있었음 — 조 번호가 바뀌었을 수 있어 이름만 고치면 안 된다
 * “○○부 소관 ” 공동부령 앞머리는 떼고 찾는다.
 * @returns { law, renamedFrom, abbrev, wholeRevision } | null
 */
export async function findLaw(name) {
  // 「헌법」의 제명은 「대한민국헌법」
  // 「성평등가족부 소관 비영리법인의 설립 및 감독에 관한 규칙」처럼 “○○부 소관”까지가 정식 제명인 부령이 있어 그대로 먼저 찾는다
  // 「5.18민주유공자예우 및 단체설립에 관한 법률」처럼 숫자 사이를 마침표로 적은 것은 제명의 가운뎃점(5ㆍ18)으로 찾는다
  const clean = String(name).replace(/^(?:[가-힣]+부\s*(?:ㆍ\s*[가-힣]+부\s*)*)?소관\s+/, '').trim().replace(/^헌법$/, '대한민국헌법').replace(/(\d)\s*[.·]\s*(\d)/g, '$1ㆍ$2').replace(/[‧∙•․・･⋅]/g, 'ㆍ');
  if (lawKey(clean) !== lawKey(name)) { // 가운뎃점 모양만 바꾼 것은 같은 이름이라 바로 아래에서 찾는다
    const own = (await exactLaw(String(name).trim())).hit;
    if (own) return { law: await loadLaw(own), renamedFrom: null };
  }
  const key = lawKey(clean);
  const { hit, rows } = await exactLaw(clean);
  if (hit) return { law: await loadLaw(hit), renamedFrom: null };

  // 약칭 (시행령·시행규칙은 본법 약칭 + 꼬리)
  const suffix = key.match(/시행(령|규칙)$/)?.[0] ?? '';
  const base = suffix ? key.slice(0, -suffix.length) : key;
  const abbrevRows = suffix ? arr((await callApi('/DRF/lawSearch.do', { target: 'law', type: 'JSON', query: base, display: 100 })).LawSearch?.law) : rows;
  const ab = abbrevRows.find((r) => r.법령약칭명 && lawKey(r.법령약칭명) === base);
  if (ab) {
    const full = suffix ? (await exactLaw(`${ab.법령명한글} ${suffix}`)).hit : ab;
    if (full) return { law: await loadLaw(full), renamedFrom: null, abbrev: clean };
  }

  // 옛 이름: 연혁에서 그 이름을 쓴 법령ID
  const histAll = await lawHistory(clean);
  const byDateDesc = (a, b) => String(b.시행일자).localeCompare(String(a.시행일자));
  const hist = histAll.filter((r) => lawKey(r.법령명한글) === key).sort(byDateDesc);
  const id = hist[0]?.법령ID;
  if (!id) return null;
  const sameId = (r) => String(r.법령ID) === String(id);
  const lastOld = String(hist[0].시행일자);
  const svc = await callApi('/DRF/lawService.do', { target: 'law', type: 'JSON', ID: id });
  const svcName = svc.법령?.기본정보?.법령명_한글; // 폐지된 법령은 본문이 오지 않는다
  // 현행 판 고르기 — 법령ID 조회의 “법령명_한글”은 판에 따라 옛 이름으로 온다: 이름을 바꾼 뒤 시행된 타법개정 판은
  // 검색·법령일련번호(MST) 본문은 새 이름인데 ID 조회만 개정 법률이 적은 옛 이름이다. 그 이름 하나만 믿으면 새 판이 시행되는 날 잇기가 끊긴다.
  //   ① 옛 이름 검색의 현행 결과(현행 법령만 온다) 가운데 같은 법령ID  ② ID 조회 이름  ③ 연혁에서 같은 법령ID가 옛 이름 뒤에 쓴 이름(늦은 판부터)
  // ①로 고른 행도 그 이름으로 다시 찾아 같은 법령ID의 가장 늦은 판을 쓴다 — 받아 둔 응답만 쓰는 때(LAW_CACHE_ANY·장애 때 저장본)는
  // 옛 이름 검색과 현행 이름 검색을 받은 날이 달라, 옛 이름 검색에 지난 판(MST)이 남아 있을 수 있다
  let cur = rows.find((r) => sameId(r) && lawKey(r.법령명한글) !== key) ?? null;
  if (cur) {
    const curKey = lawKey(cur.법령명한글);
    const again = (await exactLaw(cur.법령명한글)).rows.filter((r) => sameId(r) && lawKey(r.법령명한글) === curKey);
    cur = [...again, cur].sort(byDateDesc)[0]; // 시행일이 같으면 다시 찾은 쪽
  }
  if (!cur) {
    const later = histAll.filter((r) => sameId(r) && String(r.시행일자) > lastOld).sort(byDateDesc).map((r) => r.법령명한글);
    for (const n of [...new Set([svcName, ...later].filter((x) => x && lawKey(x) !== key))]) {
      const h = (await exactLaw(n)).hit;
      if (h && sameId(h)) { cur = h; break; }
    }
  }
  if (!cur) return null; // 폐지 — 현행에 같은 법령ID가 없다
  const now = cur.법령명한글;
  const law = await loadLaw(cur);
  // 옛 이름 뒤 전부개정이 있었는지: 현행 이름·직전 이름으로 연혁을 보고 같은 법령ID의 전부개정을 찾는다
  let wholeRevision = false;
  const seenRows = [...histAll];
  // 현행 이름이 “○○부 소관 …”이면 연혁 검색이 0건으로 올 수 있어 앞머리를 뗀 이름으로도 본다 (찾을 때 떼는 규칙과 같게)
  const bare = (t) => String(t).replace(/^(?:[가-힣]+부\s*(?:ㆍ\s*[가-힣]+부\s*)*)?소관\s+/, '').trim();
  for (const q of [...new Set([now, bare(now), law.previousName].filter(Boolean))]) {
    const v = await lawHistory(q);
    seenRows.push(...v);
    if (v.some((r) => sameId(r) && r.제개정구분명 === '전부개정' && String(r.시행일자) > lastOld)) wholeRevision = true;
  }
  if (svc.법령?.기본정보?.제개정구분 === '전부개정') wholeRevision = true;
  // 현행 판이 이름을 바꾼 판이 아닌데(이전법령명 빔) 옛 이름 뒤 ~ 현행 판 앞의 판을 같은 법령ID로 한 줄도 보지 못했으면
  // 그사이 전부개정이 있었는지 알 수 없다 — 조 번호가 바뀌었을 수 있는 것으로 본다
  // (연혁 검색(nw=1)에는 현행 판이 오지 않으므로, 현행 판이 곧 이름 바꾼 판이면 사이 판이 없어도 된다)
  if (!law.previousName && !seenRows.some((r) => sameId(r) && String(r.시행일자) > lastOld && String(r.법령일련번호) !== String(cur.법령일련번호))) wholeRevision = true;
  // 이름이 두 번 이상 바뀌었으면 사이의 판을 다 볼 수 없다 — 조 번호가 바뀌었을 수 있는 것으로 본다.
  // “이전법령명”은 이름을 바꾼 판에만 있고 그 뒤 판(타법개정 등)에서는 비므로, 연혁의 같은 법령ID 이름으로도 본다 (옛 이름 뒤 ~ 현행 판 시행일)
  const upto = String(cur.시행일자 || '99999999');
  const nowKey = lawKey(now);
  const between = seenRows.some((r) => sameId(r) && String(r.시행일자) > lastOld && String(r.시행일자) <= upto && ![key, nowKey].includes(lawKey(r.법령명한글)));
  if (between || (law.previousName && lawKey(law.previousName) !== key)) wholeRevision = true;
  // 직전 이름이 비었으면(이름 바꾼 뒤의 판) 연혁에서 채운다 — 위임 공백에서 옛 이름 낱말로도 찾을 때 쓴다
  if (!law.previousName) law.previousName = seenRows.filter((r) => sameId(r) && lawKey(r.법령명한글) !== nowKey && String(r.시행일자) <= upto).sort(byDateDesc)[0]?.법령명한글 ?? null;
  return { law, renamedFrom: name, wholeRevision };
}

/**
 * 부처마다 따로 있는 같은 이름의 부령 — 「중앙행정기관별 「비영리법인의 설립 및 감독에 관한 규칙」」처럼
 * “○○부 소관”을 일부러 빼고 묶어 부른 이름이면, 그 이름 앞에 “○○ 소관”만 붙은 현행 법령이 여럿 있다.
 * @returns 그 현행 법령 이름들 (셋 미만이면 [])
 */
export async function collectiveLaws(name) {
  const key = lawKey(name);
  if (key.length < 4) return [];
  const s = await callApi('/DRF/lawSearch.do', { target: 'law', type: 'JSON', query: String(name).trim(), display: 100 });
  const hits = [...new Set(arr((s.LawSearch || {}).law).map((r) => r.법령명한글).filter((n) => n && lawKey(n).endsWith('소관' + key)))];
  // 셋 이상일 때만 — 둘뿐인 공동 부령(「친환경농어업… 시행규칙」 농식품부·해수부)은 부처를 빠뜨린 오기일 수 있다
  return hits.length >= 3 ? hits : [];
}

/**
 * 현행에 없는 법령 이름의 지난 판·시행 예정 판 — 「특정건축물 정리에 관한 특별조치법」은 한시법으로 1981·2000·2005·2013년 네 번 만들어져
 * 모두 효력이 없고, 같은 이름으로 2026. 6. 16. 다시 제정되어 2026. 12. 17. 시행을 기다린다(현행 검색에는 안 나온다)
 * @returns { past: [{ number, promulgated }], upcoming: { name, number, promulgated, effective } | null }
 */
export async function lawStatus(name) {
  const key = lawKey(name);
  const row = (r) => ({ name: r.법령명한글, number: Number(r.공포번호) || null, promulgated: ymd(r.공포일자), effective: ymd(r.시행일자) });
  // 지난 판은 제정한 판만(없으면 다) 날짜순 — “법률 제3533호(1981)·제6253호(2000)…”
  const all = (await lawHistory(String(name).trim())).filter((r) => lawKey(r.법령명한글) === key);
  const enacted = all.filter((r) => r.제개정구분명 === '제정');
  const past = (enacted.length ? enacted : all).map(row).sort((a, b) => a.promulgated.localeCompare(b.promulgated));
  const next = arr((await callApi('/DRF/lawSearch.do', { target: 'eflaw', type: 'JSON', query: String(name).trim(), nw: 2, display: 100 })).LawSearch?.law)
    .filter((r) => lawKey(r.법령명한글) === key).map(row).sort((a, b) => a.effective.localeCompare(b.effective));
  return { past, upcoming: next[0] ?? null };
}

/** 찾지 못한 법령명과 첫 낱말이 같은 현행 법령 이름 (확정이 아니라 “혹시 이것?” 후보) */
export async function similarLaws(name, limit = 2) {
  // 꼬리 오기는 바로잡고 찾는다: 「…특별법 시행규칙규칙」·「…특별법 규칙」 → 시행규칙, 「…법 시향령」 → 시행령 (24차 C4)
  name = String(name).trim().replace(/시행규칙\s*규칙$/, '시행규칙').replace(/시\s*향\s*령$/, '시행령').replace(/(법)\s+규칙$/, '$1 시행규칙');
  // 첫 낱말(끝의 “법”·조사는 떼고)로 찾아, 이름 전체가 얼마나 닮았는지(두 글자 묶음 겹침)로 고른다
  const head = name.trim().split(/\s+/)[0].replace(/(?:에|의|법)$/, '');
  if (head.length < 2) return [];
  const want = /시행(령|규칙)$/.test(name) ? name.match(/시행(령|규칙)$/)[0] : null;
  const pick = (s) => arr((s.LawSearch || {}).law).map((r) => r.법령명한글)
    .filter((n) => (want ? n.endsWith(want) : !/시행(령|규칙)$/.test(n)))
    .map((n) => ({ name: n, score: nameSimilarity(name, n) })).filter((x) => x.score >= 0.6);
  let found = pick(await callApi('/DRF/lawSearch.do', { target: 'law', type: 'JSON', query: head, display: 50 }));
  // 첫 낱말이 틀리면(「이복5도 …」) 검색이 비므로, 그때는 이름에서 가장 긴 낱말로 한 번 더 찾는다(새 눈 검토 2) — 판정 기준(닮음)은 그대로
  if (!found.length) {
    const word = name.split(/\s+/).slice(1).map((w) => w.replace(/(?:에|의|및|등)$/, '')).filter((w) => w.length >= 3).sort((a, b) => b.length - a.length)[0];
    if (word) { try { found = pick(await callApi('/DRF/lawSearch.do', { target: 'law', type: 'JSON', query: word, display: 50 })); } catch { /* 저장본에 없는 검색이면 그대로 */ } }
  }
  return found.sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * 찾지 못한 행정규칙(고시·지침) 이름과 닮은 현행 행정규칙 — 「지방자치단체 지방투자기업 유치에…」(“의” 빠짐) 같은 오기용.
 * 첫 낱말은 “지방자치단체”처럼 흔해서, 이름에서 가장 긴 낱말 둘로 찾는다.
 */
export async function similarAdminRules(name, limit = 2) {
  const words = [...new Set(name.split(/\s+/).map((w) => w.replace(/(?:의|에|에서|및|등)$/, '')).filter((w) => w.length >= 3))].sort((a, b) => b.length - a.length).slice(0, 2);
  const seen = new Map();
  for (const w of words) {
    const s = await callApi('/DRF/lawSearch.do', { target: 'admrul', type: 'JSON', query: w, display: 50 });
    for (const r of arr((s.AdmRulSearch || {}).admrul)) {
      const n = String(r.행정규칙명 ?? '').replace(/^\([^()]*\)\s*/, '');
      if (n && !seen.has(n)) seen.set(n, nameSimilarity(name, n));
    }
  }
  return [...seen].map(([n, score]) => ({ name: n, score })).filter((x) => x.score >= 0.6).sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * 글자 한둘을 잘못 적은 법령 이름 — 「공무원연급법」→「공무원연금법」, 「대기환경보존법」→「대기환경보전법」.
 * 한 낱말로 된 이름은 첫 낱말 검색으로 못 찾아, 같은 기관의 자치법규가 바르게 인용한 이름(known)과 글자를 견준다(추가 조회 없음, 2026. 12. 24.).
 * 다섯 글자 이상에서 한 글자, 아홉 글자 이상에서 두 글자까지. 가장 가까운 것이 여럿이면 둘까지 보인다. 확정이 아니라 후보다 —
 * 「영유아교육법」은 유아교육법인지 영유아보육법인지 사람이 골라야 하므로 자동 고침 기준(0.8)보다 낮은 점수를 준다
 */
export function typoLaws(name, known, limit = 2) {
  const key = lawKey(name);
  if (key.length < 5 || /법령$/.test(key)) return [];
  const max = key.length >= 9 ? 2 : 1, tail = (k) => k.match(/시행령|시행규칙|법|규정|규칙|령$/g)?.at(-1);
  const near = [...new Set(known)].map((n) => ({ name: n, key: lawKey(n) }))
    .filter((x) => x.key !== key && tail(x.key) === tail(key)).map((x) => ({ ...x, d: editDistance(key, x.key, max) })).filter((x) => x.d <= max);
  const best = Math.min(...near.map((x) => x.d));
  return near.filter((x) => x.d === best).map((x) => ({ name: x.name, score: Math.min(nameSimilarity(name, x.name), 0.79) })).sort((a, b) => b.score - a.score).slice(0, limit);
}
/** 두 글의 글자 차이 수(넣기·빼기·바꾸기) — max를 넘으면 max + 1 */
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    if (Math.min(...next) > max) return max + 1;
    row = next;
  }
  return row[b.length];
}

/** 두 법령명이 얼마나 닮았는지 (두 글자 묶음 겹침, 0~1) — 띄어쓰기·가운뎃점은 무시 */
export function nameSimilarity(a, b) {
  const grams = (t) => { const k = lawKey(t); return new Set([...k].slice(0, -1).map((c, i) => c + k[i + 1])); };
  const ga = grams(a), gb = grams(b);
  let c = 0;
  for (const x of ga) if (gb.has(x)) c++;
  return (2 * c) / (ga.size + gb.size || 1);
}

/**
 * 자치법규 제명 — 기관이 제명 칸에 함께 올린 관리 표시를 뗀다: “○○ 조례 [제명개정 2020. 12. 30.]”, “○○ 조례 [집행정지결정, 대법원 2026쿠1003, 2026.8.13.]”
 * 그대로 두면 현행 조례를 바르게 인용한 곳이 ‘없는 자치법규’가 되고, 개정문 제명에도 그 표시가 들어간다(청도군ㆍ부산광역시, 2026. 12. 22.)
 */
export const ordTitle = (s) => (s == null ? s : String(s).replace(/\s*[[〔［][^\]〕］]*(?:개정|제정|폐지|정지|결정|시행|\d{4}\s*\.)[^\]〕］]*[\]〕］]\s*$/, ''));

/** 법령 이름 맞대기용: 띄어쓰기·가운뎃점 차이는 같은 이름 — 숫자 사이 마침표(“5.18”)도 가운뎃점(“5ㆍ18”)과 같게 */
export const lawKey = (s) => String(s ?? '').replace(/&#8231;/g, '').replace(/(\d)\s*\.\s*(?=\d)/g, '$1').replace(/[\s·‧∙•․・･⋅⸱\u0387\uF09E\uF0A0ㆍ]/g, '');

/**
 * 판례 찾기(사건번호) — 법제처 판례 목록(대법원 판례 대부분과 하급심 일부만 실림). 없으면 빈 목록
 *   nb=사건번호로 찾으면 그 번호만 온다(query로 찾으면 본문에 그 번호가 나온 다른 판례까지 섞인다, 2026. 12. 4. 실측)
 */
export async function findPrecedent(caseNo) {
  const s = await callApi('/DRF/lawSearch.do', { target: 'prec', type: 'JSON', nb: caseNo, display: 20 });
  const key = String(caseNo).replace(/\s+/g, '');
  return arr((s.PrecSearch || {}).prec).filter((x) => String(x.사건번호 ?? '').replace(/\s+/g, '') === key).map((x) => ({
    caseNo: x.사건번호, court: x.법원명 || x.데이터출처명 || '', date: String(x.선고일자 ?? '').replace(/\D/g, ''),
    type: x.판결유형 ?? '', name: x.사건명 ?? '', link: `https://www.law.go.kr/LSW/precInfoP.do?precSeq=${encodeURIComponent(x.판례일련번호)}`,
  }));
}

/** 헌법재판소 결정 찾기(사건번호) — 없으면 빈 목록 */
export async function findConstDecision(caseNo) {
  const s = await callApi('/DRF/lawSearch.do', { target: 'detc', type: 'JSON', query: caseNo, display: 20 });
  const key = String(caseNo).replace(/\s+/g, '');
  return arr((s.DetcSearch || {}).Detc).filter((x) => String(x.사건번호 ?? '').replace(/\s+/g, '') === key).map((x) => ({
    caseNo: x.사건번호, court: '헌법재판소', date: String(x.종국일자 ?? '').replace(/\D/g, ''),
    type: '결정', name: x.사건명 ?? '', link: `https://www.law.go.kr/LSW/detcInfoP.do?detcSeq=${encodeURIComponent(x.헌재결정례일련번호)}`,
  }));
}

/**
 * 행정규칙(고시·훈령·예규·지침)이 있는지 — 이름이 같거나, 꼬리표만 다른 것
 *   앞: 여러 부처가 함께 내는 규칙은 “(국토교통부) 산업입지의 개발에 관한 통합지침”처럼 부처명이 붙어 있다
 *   뒤: 고시 번호 “(NFPC 303)”
 */
export async function findAdminRule(name) {
  const s = await callApi('/DRF/lawSearch.do', { target: 'admrul', type: 'JSON', query: name, display: 50 });
  const key = lawKey(name);
  const bare = (k) => k.replace(/^\([^()]*\)/, '').replace(/\([^()]*\)$/, '');
  const r = arr((s.AdmRulSearch || {}).admrul).find((x) => { const k = lawKey(x.행정규칙명); return k === key || bare(k) === key; });
  if (r) return { name: r.행정규칙명, kind: r.행정규칙종류 ?? '', ministry: r.소관부처명 ?? '' };
  // 조례에 부처명을 앞에 붙여 적은 것: 「행정안전부 지방자치단체 예산편성 운영기준」
  const m = name.match(/^[가-힣]+(?:부|청|처|위원회)\s+(.{4,})$/);
  return m ? findAdminRule(m[1]) : null;
}

/**
 * 한 기관의 자치법규 전부 (건강검진 대상). 기관코드로 검색어 없이 넘기면 소속 시·군·구까지 섞여 오므로 기관명으로 거른다.
 * 결과가 기관별로 모여 오지 않아 끝까지 넘겨야 빠짐이 없다 (경기도 2만 3천여 건 = 240쪽 남짓, 한 번 받으면 캐시).
 * 기관코드가 없는 곳(전남광주)은 기관명을 검색어로 쓴다.
 * @returns 목록 (.truncated: 쪽 상한에서 멈췄으면 { read, total })
 */
export async function listOrgOrdinances(org, region, { onPage = () => {} } = {}) {
  const R = REGIONS[region];
  if (!R) throw new Error(`알 수 없는 시·도: ${region}`);
  const out = new Map();
  let truncated = null;
  // 기관코드가 없으면 검색어로: 기관명 전체(“전남광주통합특별시 동구 …”로 적는 곳)와 시·군·구 이름(“순천시 …”로 적는 곳) 둘 다
  const queries = R.org ? [undefined] : [...new Set([org, org.split(' ').at(-1)])];
  for (const query of queries) {
    let total = 0, page = 1;
    for (; page <= 400; page++) {
      if (page > 1 && page % 20 === 0) onPage(page, Math.ceil(total / 100));
      const json = await callApi('/DRF/lawSearch.do', { target: 'ordin', type: 'JSON', display: 100, page, org: R.org, query });
      const body = json.OrdinSearch || {};
      total = Number(body.totalCnt ?? 0);
      for (const r of arr(body.law)) {
        if (String(r.지자체기관명 || '').trim() !== org || !r.자치법규ID || out.has(r.자치법규일련번호)) continue;
        out.set(r.자치법규일련번호, { mst: r.자치법규일련번호, name: ordTitle(r.자치법규명), kind: r.자치법규종류, org, effective: ymd(r.시행일자) });
      }
      if (page * 100 >= total) break;
    }
    if (page > 400) truncated = { read: 40000, total };
  }
  const list = dedupeByName([...out.values()]);
  list.truncated = truncated;
  return list;
}

/**
 * 같은 이름이 자치법규ID 둘로 올라온 것(법제처 등록 중복) — 시행 중인 판 가운데 시행일이 가장 늦은 것만 남긴다.
 * 대전 「고향사랑 기부금 모금 및 운용에 관한 조례」가 2024. 5. 17. 제정본(ID 2226020)과 2026. 8. 31. 개정본(ID 2243076)으로
 * 함께 와서, 옛 판까지 검진하던 것 (2026. 11. 22. ELIS 대전 조례 목록과 맞대 찾음). 모두 시행 전이면 가장 이른 것.
 */
export function dedupeByName(list, today = kstDate(Date.now())) {
  const key = (n) => String(n ?? '').replace(/[\s·ㆍ.‧]/g, '');
  const pick = new Map();
  for (const x of list) {
    const k = key(x.name), cur = pick.get(k);
    if (!cur) { pick.set(k, x); continue; }
    const live = (y) => (y.effective ?? '') <= today;
    const better = live(x) !== live(cur) ? live(x) : live(x) ? (x.effective ?? '') > (cur.effective ?? '') : (x.effective ?? '') < (cur.effective ?? '');
    if (better) pick.set(k, x);
  }
  const keep = new Set(pick.values());
  return list.filter((x) => keep.has(x));
}

/** 조문 번호 '000100' → { jo: 1, joSub: 0 } */
function articleNo(raw) {
  const s = String(arr(raw)[0] ?? '');
  if (!/^\d{6}$/.test(s)) return null;
  return { jo: parseInt(s.slice(0, 4), 10), joSub: parseInt(s.slice(4), 10) };
}

const ordKind = (name, articles) => {
  if (/규칙$/.test(name)) return '규칙';
  if (/조례(?:안)?$/.test(name)) return '조례';
  return /이\s*규칙[은에의]/.test(articles.slice(0, 5).map((a) => a.text).join('\n')) ? '규칙' : '조례';
};

// 항 번호를 ①과 닮은 글자(ⓛ, ➀~➉)로 적은 원문 — ①~⑩으로 읽는다. 전에는 「대전광역시 성별영향평가 조례」 제11조제1항을 없는 항이라 했다(2026. 12. 23.)
const circled = (s) => s.replace(/[ⓛ➀-➉]/g, (c) => String.fromCodePoint(c === 'ⓛ' ? 0x2460 : c.codePointAt(0) - 0x2780 + 0x2460));

export async function getOrdinance(mst) {
  // 훈령·예규(“elis:자치법규번호”)는 법제처가 아니라 자치법규정보시스템(ELIS)에서 — 화면의 ‘조례 고치기’에서 고른 훈령(2026. 12. 8.)
  if (/^elis:\d+$/.test(String(mst))) {
    const [{ getDirectiveByMst }, { getHome }] = await Promise.all([import('./elis.js'), import('../home.js')]);
    return getDirectiveByMst(mst, getHome());
  }
  const json = await callApi('/DRF/lawService.do', { target: 'ordin', type: 'JSON', MST: mst });
  const svc = json.LawService || {};
  const info = svc.자치법규기본정보 || {};
  const articles = arr(svc.조문?.조).filter((a) => a.조문여부 !== 'N').map((a) => {
    const no = articleNo(a.조문번호);
    return { ...no, label: no ? `제${no.jo}조${no.joSub ? '의' + no.joSub : ''}` : '', title: a.조제목 ?? '', text: circled(stripTags(a.조내용).trim()) };
  }).filter((a) => a.text);
  // 장·절 제목(조문여부 N) — “제2장 영천시 장애인복지위원회 설치 및 운영”처럼 위원회 이름이 장 제목에만 있기도 하다
  const chapters = arr(svc.조문?.조).filter((a) => a.조문여부 === 'N').map((a) => stripTags(a.조내용 || a.조제목 || '').trim()).filter(Boolean);
  return {
    mst: info.자치법규일련번호 ?? mst,
    chapters,
    name: ordTitle(info.자치법규명),
    // 종류는 'C0002' 같은 코드로 오므로 제명 끝말로 가른다. “… 공무원 행동강령”처럼 끝말로 모르면 본문이 스스로를 부르는 말로(2026. 12. 22.)
    kind: ordKind(ordTitle(info.자치법규명) ?? '', articles),
    org: info.지자체기관명,
    effective: ymd(info.시행일자),
    promulgated: ymd(info.공포일자), promulgationNo: info.공포번호 ? String(info.공포번호) : '', // 판의 공포일·번호 — 시점별 적용 법령(src/mcp/version.js)
    department: info.담당부서명 || '',
    articles,
    // 별표·별지: 본문은 비어 있고 한글 첨부로만 온다 — 내용은 getAnnex(download)로 받아 읽는다
    annexes: arr(svc.별표?.별표단위).map((t) => ({
      no: String(parseInt(t.별표번호, 10) || t.별표번호 || ''), title: t.별표제목 ?? '', kind: t.별표구분 ?? '',
      text: stripTags(t.별표내용 ?? '').trim(), download: String(t.별표첨부파일명 ?? '').replace(/^http:/, 'https:'),
    })).filter((t) => t.title || t.download),
    // 부칙: 제·개정마다 “부칙 <조례 제N호, 연.월.일.>”로 이어 붙어 온다 — 그 머리로 나눈다
    addenda: arr(svc.부칙).flatMap((b) => stripTags(b.부칙내용 ?? '').split(/(?=부칙\s*<)/).map((s) => s.trim()).filter(Boolean)),
    link: `${HOST}/LSW/ordinInfoP.do?ordinSeq=${info.자치법규일련번호 ?? mst}`,
  };
}

/**
 * 별표·별지 첨부(HWP·HWPX)를 받아 문단·표로 읽는다. 법제처 첨부 주소만 받는다.
 * 파일은 out/.cache/annex에 두고 다시 받지 않는다 (flSeq가 파일마다 고유).
 * @returns [{ type: 'para', text } | { type: 'table', rows: [[[문단…]]] }]
 */
export async function getAnnex(url) {
  // 훈령·예규 첨부(ELIS) — “elis:번호/이력/순번” (src/law/elis.js directiveAttachments)
  if (String(url).startsWith('elis:')) {
    const { getElisAttachment } = await import('./elis.js');
    const { extractBlocks } = await import('../extract/index.js');
    const b = await getElisAttachment(url);
    try { return extractBlocks(b, { imageTables: true, spreadsheet: true }).blocks; } catch (e) { throw Object.assign(e, { unreadable: true }); }
  }
  const u = new URL(url);
  if (u.hostname !== 'www.law.go.kr' || u.pathname !== '/flDownload.do' || (u.port && u.port !== '443' && u.port !== '80')) throw new Error('법제처 첨부 주소가 아닙니다');
  u.protocol = 'https:';
  const dir = path.join(CACHE_DIR, 'annex');
  const sha = crypto.createHash('sha1').update(u.href).digest('hex');
  const file = path.join(dir, sha + '.bin');
  if (process.env.LAW_RECORD) { fs.mkdirSync(path.dirname(RECORD_FILE), { recursive: true }); fs.appendFileSync(RECORD_FILE, 'annex:' + sha + '\n'); }
  let buf;
  const saved = () => { const b64 = loadSnapshot()?.annex(sha); return b64 ? Buffer.from(b64, 'base64') : null; };
  if (!OFFLINE && fs.existsSync(file)) buf = fs.readFileSync(file);
  else if (!lawOc() && saved()) buf = saved(); // 인증키 없는 PC(저장본으로 동작)
  else if (OFFLINE) throw new Error('이 별표 파일은 저장본에 없습니다 (LAW_OFFLINE — 인터넷으로 받지 않음)');
  else if (!remoteMayFetch()) { buf = saved(); if (!buf) throw new Error(REMOTE_CAPPED); }
  else try {
    await throttle();
    // 다른 곳으로 넘기는 응답은 따라가지 않고, 20MB가 넘는 파일은 받지 않는다
    const res = await fetch(u, { headers: { 'User-Agent': 'regulation-agent/0.1' }, redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error('별표 파일 다운로드 실패: HTTP ' + res.status);
    if (+(res.headers.get('content-length') ?? 0) > 20 * 1024 * 1024) throw new Error('별표 파일이 너무 큽니다');
    buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 20 * 1024 * 1024) throw new Error('별표 파일이 너무 큽니다');
    // 점검 안내 화면이 오면 저장하지 않는다 — 별표는 다시 받지 않아 그대로 굳는다
    if (!buf.length || /^\s*<(?:!doctype|html|script|head)/i.test(buf.subarray(0, 64).toString('latin1'))) throw new Error('법제처가 별표 파일 대신 안내 화면을 돌려줬습니다. 잠시 뒤 다시 해 보세요');
    writeWhole(file, buf);
  } catch (e) {
    // 인터넷이 막힌 PC면 저장본에서
    buf = saved();
    if (!buf) throw e;
  }
  const { extractBlocks } = await import('../extract/index.js');
  // 표를 그림(WMF)으로 붙인 별표도 글자 기록으로 표를 되살려 읽는다 (인천광역시 공무원 정원 규칙 실측)
  // 받은 파일을 읽지 못한 것(한글·엑셀이 아닌 형식 등)은 받지 못한 것과 구분해 표시한다 — 조례 고치기가 “읽지 못한 별표”로 알린다
  try { return extractBlocks(buf, { imageTables: true, spreadsheet: true }).blocks; } catch (e) { throw Object.assign(e, { unreadable: true }); }
}
