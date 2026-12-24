/**
 * 열린국회정보(open.assembly.go.kr) OPEN API와 국회 의안정보시스템(likms.assembly.go.kr) 의안 문서 — ‘예고 중인 상위법’ 국회 쪽
 *
 *   본회의 처리안건(법률안)  nwbpacrgavhjryiph — 본회의 처리 결과, 정부이송일(CURR_TRANS_DT), 공포일(ANNOUNCE_DT)
 *   본회의 부의안건          nayjnliqaexiioauy — 상임위ㆍ법사위를 마치고 본회의를 기다리는 안(참고로만 보인다)
 *   의안정보 통합            ALLBILL           — 의안번호(BILL_NO)로 한 건: 정부이송일(GVRN_TRSF_DT), 공포일(PROM_DT), 공포번호(PROM_NO)
 *   의안 문서 목록           likms POST /bill/bi/bill/detail/billInfo.do (billId) — 상세 화면의 ‘심사정보’ 칸. 문서마다
 *                            /filegate/servlet/FileGate?bookId=…&type=0(한글)|1(PDF) 주소와 이름(위원회제출안, 의안원문 …)이 있다(2026. 12. 17. 확인)
 *
 * 인증키: 환경변수 ASSEMBLY_KEY(.env). 없으면 키 없이 부른다 — 열린국회정보는 키 없이 부르면 한 번에 5건만 준다(시험용).
 * 응답은 out/.cache/assembly에 12시간 두고 다시 부르지 않는다. 받은 의안 파일은 bookId마다 한 번만 받는다(바뀌지 않는다).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, loadEnv, writeWhole } from '../config.js';

const CACHE_DIR = () => path.join(process.env.LAW_CACHE_DIR ? path.resolve(process.env.LAW_CACHE_DIR) : path.join(ROOT, 'out', '.cache'), 'assembly');
const TTL = 12 * 60 * 60 * 1000;
const OPEN = 'https://open.assembly.go.kr/portal/openapi/';
const LIKMS = 'https://likms.assembly.go.kr';
const UA = { 'User-Agent': 'Mozilla/5.0 (regulation-agent)' };
const MAX_FILE = 20 * 1024 * 1024;

export const SERVICE = { passed: 'nwbpacrgavhjryiph', pending: 'nayjnliqaexiioauy', bill: 'ALLBILL' };

/** 열린국회정보 인증키 — .env의 ASSEMBLY_KEY. 없으면 null(키 없이 5건만) */
export function assemblyKey() {
  loadEnv();
  return process.env.ASSEMBLY_KEY || null;
}
/** 글 속 인증키(KEY=값) 가리기 */
const maskKey = (s) => String(s).replace(/([?&]KEY=)[^&"'\s\\]+/gi, '$1***');

/** 국회 대수 — 제22대는 2024. 5. 30.부터 4년 */
export function assemblyAge(day) {
  const d = String(day);
  let age = 22, start = '2024-05-30';
  while (d >= nextStart(start)) { start = nextStart(start); age++; }
  return age;
}
const nextStart = (s) => `${+s.slice(0, 4) + 4}${s.slice(4)}`;

let last = 0;
async function throttle(ms = 700) {
  const wait = last + ms - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
}

const shaOf = (s) => crypto.createHash('sha1').update(s).digest('hex');
function cached(file, ttl) {
  const st = fs.statSync(file, { throwIfNoEntry: false });
  if (!st) return null;
  if (ttl && !process.env.LAW_CACHE_ANY && Date.now() - st.mtimeMs > ttl) return null;
  return fs.readFileSync(file);
}
const save = writeWhole;
/** 다시 받지 못하면 이레 안에 받은 것이라도 — 국회 서버가 잠깐 멈춘 밤에 ‘예고 중인 상위법’이 통째로 비지 않게(2026. 12. 24.) */
const orOld = (file, e) => { const old = cached(file, 7 * 24 * 60 * 60 * 1000)?.toString('utf8'); if (!old) throw e; return old; };

/** 받기 — 한 번 실패하면 한 번만 다시(자정 무렵 일시 오류) */
async function get(url, init = {}) {
  let err;
  for (let i = 0; i < 2; i++) {
    try {
      await throttle();
      const res = await fetch(url, { ...init, headers: { ...UA, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch (e) { err = e; }
  }
  throw err;
}

/**
 * 열린국회정보 한 쪽 → { total, rows }. 응답은 12시간 저장본을 쓴다
 * 오류 코드(INFO-200 자료 없음은 빈 목록)는 저장하지 않고 알린다
 */
export async function callAssembly(service, params = {}) {
  const key = assemblyKey();
  const q = new URLSearchParams({ Type: 'json', ...Object.fromEntries(Object.entries(params).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)])) });
  const id = `${service}?${[...q].sort().map(([k, v]) => `${k}=${v}`).join('&')}${key ? '&keyed' : ''}`;
  const file = path.join(CACHE_DIR(), shaOf(id) + '.json');
  const whole = (t) => { try { JSON.parse(t); return t; } catch { return null; } }; // 쓰다 끊긴 반쪽 파일이면 다시 받는다
  let text = whole(cached(file, TTL)?.toString('utf8'));
  if (!text) try {
    if (key) q.set('KEY', key);
    text = await (await get(`${OPEN}${service}?${q}`)).text();
    if (!text.trim().startsWith('{')) throw new Error('열린국회정보가 JSON 대신 다른 글을 돌려줬습니다');
    const j = JSON.parse(text);
    const code = j.RESULT?.CODE ?? j[service]?.[0]?.head?.[1]?.RESULT?.CODE;
    if (code && !/^INFO-(000|200)$/.test(code)) throw new Error(`열린국회정보 오류(${code}): ${j.RESULT?.MESSAGE ?? ''}`);
    save(file, maskKey(text));
  } catch (e) { text = orOld(file, e); }
  return readRows(JSON.parse(text), service);
}
export function readRows(j, service) {
  const body = j?.[service];
  if (!body) return { total: 0, rows: [] };
  return { total: Number(body[0]?.head?.[0]?.list_total_count ?? 0), rows: body[1]?.row ?? [] };
}

/** 여러 쪽 — 키가 있으면 한 쪽 1,000건씩, 없으면 5건 한 쪽만(키 없는 호출은 쪽을 넘겨도 같은 5건) */
export async function callAll(service, params = {}, { maxPages = 5 } = {}) {
  const key = assemblyKey();
  const size = key ? 1000 : 5;
  const rows = [];
  let total = 0;
  for (let p = 1; p <= (key ? maxPages : 1); p++) {
    const r = await callAssembly(service, { ...params, pIndex: p, pSize: size });
    total = r.total;
    rows.push(...r.rows);
    if (!r.rows.length || p * size >= total) break;
  }
  return { total, rows, partial: rows.length < total, keyed: !!key };
}

/** 본회의 처리안건(법률안) — 그 대수 전부 */
export const passedBills = (age) => callAll(SERVICE.passed, { AGE: age });
/** 본회의 부의안건 — 상임위ㆍ법사위를 마친 안 */
export const pendingBills = (age) => callAll(SERVICE.pending, { AGE: age });
/** 의안 한 건(ALLBILL) — 없으면 null */
export async function billInfo(billNo) {
  const { rows } = await callAssembly(SERVICE.bill, { BILL_NO: billNo, pIndex: 1, pSize: 5 });
  return rows.find((r) => String(r.BILL_NO) === String(billNo)) ?? null;
}

/**
 * 의안 상세 화면의 문서 목록 — 심사정보 칸(billInfo.do)의 FileGate 주소와 그 이름
 * @returns [{ bookId, title: '위원회제출안 (체계자구심사 반영)' 같은 이름, hwp: 주소, pdf: 주소 }]
 */
export async function billDocs(billId) {
  if (!/^[A-Z]{3}_[A-Z0-9]+$/.test(String(billId))) throw new Error('의안 ID가 아닙니다');
  const file = path.join(CACHE_DIR(), 'docs', shaOf(billId) + '.html');
  let html = cached(file, TTL)?.toString('utf8');
  if (!html) try {
    html = await (await get(`${LIKMS}/bill/bi/bill/detail/billInfo.do`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ billId }).toString() })).text();
    // 문서 주소가 하나도 없는 화면(점검 안내 등)은 저장하지 않는다 — 12시간 동안 ‘문서 없음’으로 굳지 않게
    if (/FileGate/.test(html)) save(file, html); else html = cached(file, 0)?.toString('utf8') ?? html;
  } catch (e) { html = orOld(file, e); }
  return readDocs(html);
}
/** billInfo.do 조각 → 문서 목록(시험에서도 쓴다) */
export function readDocs(html) {
  const byId = new Map();
  for (const m of String(html).matchAll(/<a[^>]*href="([^"]*FileGate\?bookId=([0-9a-fA-F-]+)&(?:amp;)?type=([01]))"[^>]*title="([^"]*)"/gi)) {
    const [, href, bookId, type, title] = m;
    const d = byId.get(bookId) ?? { bookId, title: title.replace(/\s*\((?:HWP|PDF)[^)]*\)\s*$/, '').trim() };
    d[type === '0' ? 'hwp' : 'pdf'] = new URL(href.replace(/&amp;/g, '&'), LIKMS + '/bill/').href.replace('/bill/filegate/', '/filegate/');
    byId.set(bookId, d);
  }
  return [...byId.values()];
}

/**
 * 의안 원문 고르는 차례 — 본회의에 올린 글에 가까운 것부터 (위원회제출안 → 수정안 → 위원회의결안 → 의안원문 → 심사보고서)
 * 의원안을 위원회가 고쳐 바로 올린 안은 심사보고서에만 고친 글이 있다(상법 일부개정법률안 2205704, 2026. 12. 17. 확인)
 * 체계자구검토보고서ㆍ공청회 자료집은 원문이 아니라 뺀다
 */
const DOC_ORDER = [/위원회제출안/, /수정안/, /위원회의결안/, /의안원문/, /심사보고서/];
export function pickDocs(docs) {
  const rank = (d) => { const i = DOC_ORDER.findIndex((re) => re.test(d.title)); return i < 0 ? 99 : i; };
  return docs.filter((d) => rank(d) < 99 && !/검토보고서|공청회|자료집/.test(d.title)).sort((a, b) => rank(a) - rank(b));
}

/** 의안 파일 받기 — bookId마다 한 번만 받아 둔다. 국회 FileGate 주소만 받는다 → 파일 경로 */
export async function billFile(url) {
  const u = new URL(url);
  if (u.hostname !== 'likms.assembly.go.kr' || u.pathname !== '/filegate/servlet/FileGate') throw new Error('국회 의안 파일 주소가 아닙니다');
  const bookId = u.searchParams.get('bookId'), type = u.searchParams.get('type');
  if (!/^[0-9a-fA-F-]{36}$/.test(bookId ?? '') || !/^[01]$/.test(type ?? '')) throw new Error('국회 의안 파일 주소가 아닙니다');
  const file = path.join(CACHE_DIR(), 'files', `${bookId}.${type === '0' ? 'hwp' : 'pdf'}`);
  if (fs.existsSync(file)) return file;
  const res = await get(u.href, { redirect: 'follow' });
  const host = new URL(res.url).hostname;
  if (host !== 'likms.assembly.go.kr') throw new Error('국회 밖 주소로 넘어갔습니다');
  if (+(res.headers.get('content-length') ?? 0) > MAX_FILE) throw new Error('의안 파일이 너무 큽니다');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_FILE) throw new Error('의안 파일이 너무 큽니다');
  if (buf.length < 512 || /^\s*</.test(buf.subarray(0, 64).toString('latin1'))) throw new Error('의안 파일 대신 안내 화면을 받았습니다');
  save(file, buf);
  return file;
}
