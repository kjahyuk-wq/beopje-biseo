/**
 * 기관 설정 — 전국 여러 기관이 한 서버를 함께 쓸 때, 기관마다 법제 담당자가 고치는 값 (설정 탭의 “기관 설정”).
 *
 * 기관마다 (그 기관 법제 담당자)
 *   법제심사 부서       절차 안내의 법제심사 담당 (AI 지시문의 입안 부서는 바꾸지 않는다 — 대전 지시문 불변)
 *   입법예고 공고번호   “대전광역시 입법예고 제2026-○호”의 앞부분
 *   기관 주소          입법예고문 의견 제출처의 기본 주소 (담당자가 주소를 적지 않았을 때)
 *   절차·심의회 일정    config/procedure/<기관>.json 대신 쓰는 단계·마감·일정표
 * 서버 전체 (서비스 운영자)
 *   AI 모델            .env 대신 쓰는 공급자·모델·주소·키 (키는 화면에 다시 보이지 않음)
 *   서버 AI 끄기       aiOff: true면 서버 키를 쓰지 않는다 — 자기 키를 연결한 사람만 AI 기능 (src/llm/personal.js, .env의 AI_MODE=off와 같음)
 *   사용 현황 기준      작업 1건이 줄여 주는 시간(추정)
 *   기관별 관리자 암호   운영자가 기관마다 정해 그 기관 법제 담당자에게 준다
 *   단독 설치          “이 서버는 ○○만 씀” — 한 기관이 자기 서버를 켤 때 모든 접속을 그 기관으로
 *
 * 저장: 저장소 맨 위 org-settings.json (저장소에 올리지 않음)
 *   { orgs: { 대전광역시: { legalReviewer, noticeHead, officeAddress, procedure } }, keys: { 대전광역시: { salt, hash } },
 *     single, llm, hours, audit: [{ at, who, org, what }] }
 * 잠금: 운영자 암호는 .env의 ADMIN_KEY, 기관 암호는 운영자가 화면에서 정한다(솔트를 넣은 scrypt로만 저장).
 *       정식 구축 때는 통합 로그인(SSO)의 소속 기관·‘법제 담당자’ 권한으로 바꾼다.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ipAllowed, requestAllowed, otpEnabled, totpOk } from './security.js';
import { ROOT, loadEnv, kstDate } from './config.js';

const SETTINGS_FILE = process.env.ORG_SETTINGS_FILE ? path.resolve(process.env.ORG_SETTINGS_FILE) : path.join(ROOT, 'org-settings.json');
const ORG_FIELDS = ['legalReviewer', 'noticeHead', 'officeAddress', 'procedure'];

/** 예전(기관 하나) 모양을 기관별 모양으로: { org, legalReviewer, …, procedure } → { single, orgs: { org: {…} } } */
function migrate(raw) {
  if (!raw || raw.orgs) return raw ?? {};
  const s = { ...raw, orgs: {} };
  if (raw.org) {
    s.single = raw.org;
    s.orgs[raw.org] = Object.fromEntries(ORG_FIELDS.filter((k) => k !== 'procedure' && raw[k] != null).map((k) => [k, raw[k]]));
  }
  if (raw.procedure?.org) s.orgs[raw.procedure.org] = { ...s.orgs[raw.procedure.org], procedure: raw.procedure };
  for (const k of ['org', ...ORG_FIELDS]) delete s[k];
  return s;
}

let cache = null, cacheAt = 0, broken = false, missing = false;
/** 기관 설정 전체 (없으면 빈 객체). 테스트(node --test)에서는 읽지 않는다 */
export function orgSettings() {
  if (process.env.NODE_TEST_CONTEXT && !process.env.ORG_SETTINGS_FILE) return {};
  try {
    const at = fs.existsSync(SETTINGS_FILE) ? fs.statSync(SETTINGS_FILE).mtimeMs : 0;
    broken = false; missing = false;
    // 읽어 둔 설정이 있는데 파일이 없어짐(편집기가 원본을 옮긴 뒤 새로 쓰는 순간 등) — 빈 설정으로 저장하면 암호·AI 설정이 사라지므로 저장은 막는다
    if (!at) { if (cache) { broken = missing = true; return cache; } return {}; }
    if (cache && at === cacheAt) return cache;
    cache = migrate(JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')));
    cacheAt = at;
    return cache;
  } catch { broken = true; return cache ?? {}; } // 파일은 있는데 못 읽음(편집기가 저장하는 순간, 쉼표 하나) — 마지막 정상 설정으로 답하고 저장은 막는다
}
/** 저장용으로 한 번 읽은 설정 — 못 읽었으면 저장하지 않는다 (깨진 파일 위에 저장하면 기관 암호·AI 설정·수정 기록이 통째로 사라진다) */
function current() {
  const s = orgSettings();
  if (broken) throw new Error(missing
    ? `기관 설정 파일(${path.basename(SETTINGS_FILE)})이 없어져 저장하지 않았습니다. 일부러 지워 초기화하려 했다면 서버를 다시 켠 뒤 저장하세요. 아니면 잠시 뒤 다시 하세요.`
    : `기관 설정 파일(${path.basename(SETTINGS_FILE)})을 읽지 못해 저장하지 않았습니다. 잠시 뒤 다시 하거나, 파일의 JSON 형식을 고치거나 서버 관리자에게 알려 주세요.`);
  return s;
}
/** 한 기관의 설정 { legalReviewer, noticeHead, officeAddress, procedure } */
export const orgSetting = (org) => orgSettings().orgs?.[org] ?? {};
/** 단독 설치 기관 (없으면 여러 기관이 함께 쓰는 서버) */
export const singleOrg = () => orgSettings().single ?? null;

function write(cur) {
  const tmp = SETTINGS_FILE + '.tmp'; // AI 키가 들어 있을 수 있어 이 PC의 실행 계정만 읽게(윈도우는 폴더 권한을 따름)
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(tmp, JSON.stringify(cur, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, SETTINGS_FILE);
  // 방금 쓴 값을 그대로 기억 — 저장 직후 파일이 없어져도 빈 설정으로 덮어쓰지 않게
  cache = cur; cacheAt = fs.statSync(SETTINGS_FILE).mtimeMs;
}
const logged = (cur, who, org, what) => [{ at: new Date().toISOString(), who, org: org ?? null, what }, ...(cur.audit ?? [])].slice(0, 500);

/** 서버 전체 항목을 고친다 (값이 null이면 지워 기본값으로) */
export function saveSettings(patch, { who, what }) {
  const base = current();
  const cur = { ...base, orgs: { ...base.orgs } };
  for (const [k, v] of Object.entries(patch)) { if (v == null) delete cur[k]; else cur[k] = v; }
  cur.audit = logged(cur, who, null, what);
  write(cur);
  return cur;
}
/** 한 기관의 항목을 고친다 */
export function saveOrg(org, patch, { who, what }) {
  const base = current();
  const cur = { ...base, orgs: { ...base.orgs } };
  const o = { ...cur.orgs[org] };
  for (const [k, v] of Object.entries(patch)) { if (v == null) delete o[k]; else o[k] = v; }
  cur.orgs[org] = o;
  cur.audit = logged(cur, who, org, what);
  write(cur);
  return cur;
}

/* ── 관리자 암호 ─────────────────────────────────── */
const sessions = new Map(); // token → { who, role: 'operator'|'org', org, exp }
const SESSION_MS = 2 * 60 * 60 * 1000;
// 틀린 횟수는 접속한 곳(IP)마다 — 다른 사람이 일부러 틀려도 법제 담당자가 잠기지 않게
const failsBy = new Map(); // ip → { n, until, strikes, last }
// 5번 틀릴 때마다 잠그고, 잠길 때마다 더 길게 (1분 → 5분 → 30분, 그 뒤로는 30분씩). 하루 조용하면 처음부터
export const LOCK_STEPS = [60_000, 5 * 60_000, 30 * 60_000];
const STRIKES_FORGET = 24 * 60 * 60_000;
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest();
const scrypt = (pw, salt) => crypto.scryptSync(String(pw), salt, 32);

/** 고치는 기능이 켜져 있는지 — 운영자 암호(.env ADMIN_KEY)나 기관 암호가 하나라도 있으면 */
export function adminEnabled() { loadEnv(); return !!process.env.ADMIN_KEY || Object.keys(orgSettings().keys ?? {}).length > 0; }
/** 기관 암호가 정해진 기관들 (운영자 화면용 — 암호 자체는 보내지 않는다) */
export const keyedOrgs = () => Object.keys(orgSettings().keys ?? {}).sort((a, b) => a.localeCompare(b, 'ko'));

/** 운영자가 기관 암호를 정한다 (null이면 지움) */
export function setOrgKey(org, password, { who }) {
  const base = current();
  const cur = { ...base, keys: { ...base.keys } };
  if (password) { const salt = crypto.randomBytes(16).toString('hex'); cur.keys[org] = { salt, hash: scrypt(password, salt).toString('hex') }; } else delete cur.keys[org];
  cur.audit = logged(cur, who, org, password ? '기관 관리자 암호를 정함' : '기관 관리자 암호를 지움');
  write(cur);
  // 옛 암호로 열어 둔 기관 관리자는 바로 끊는다 — 암호를 바꾸거나 지운 뒤에도 계속 고칠 수 있으면 안 된다
  for (const [t, s] of sessions) if (s.role === 'org' && s.org === org) sessions.delete(t);
}

/**
 * 암호가 맞으면 { token, who, role, org }
 *   운영자 암호(.env ADMIN_KEY) → 모든 기관 + 서버 전체 항목
 *   그 기관 암호 → 그 기관 항목만 (org: 화면에서 고른 우리 기관)
 * allowed: 관리용 PC에서 온 요청인지(중계 서버를 거친 요청은 src/security.js requestAllowed로 본다)
 * 같은 곳(IP)에서 5번 틀리면 그곳만 잠금 — 1분, 다시 5번이면 5분, 그다음부터 30분 (LOCK_STEPS)
 */
export function login(key, who, ip = '?', org = null, otp = '', allowed = ipAllowed(ip)) {
  // 오래된 기록은 버린다 — 만료된 세션, 10분 넘게 조용한 틀린 횟수(“오늘 4번, 다음 주 1번”으로 잠기지 않게)
  const now = Date.now();
  for (const [t, s] of sessions) if (s.exp < now) sessions.delete(t);
  // 잠긴 적이 있는 곳은 하루 동안 기억한다(잠금 시간을 늘리려고)
  for (const [k, v] of failsBy) if (now - (v.last ?? 0) > (v.strikes ? STRIKES_FORGET : 10 * 60_000) && now >= v.until) failsBy.delete(k);
  const f = failsBy.get(ip) ?? { n: 0, until: 0, strikes: 0 };
  if (!adminEnabled()) return { error: '관리자 암호가 정해지지 않았습니다. 서버의 .env에 ADMIN_KEY=암호 를 넣고 다시 켜세요.' };
  if (!allowed) return { error: '이 컴퓨터에서는 관리자 기능을 열 수 없습니다 — 지정한 관리용 PC에서 여세요 (.env ADMIN_ALLOW_IPS).' };
  if (Date.now() < f.until) return { error: `여러 번 틀려 잠시 잠겼습니다. ${Math.ceil((f.until - Date.now()) / 1000)}초 뒤에 다시 하세요.` };
  const name = String(who ?? '').trim().slice(0, 40);
  if (!name) return { error: '고치는 사람 이름을 적어 주세요 (수정 기록에 남습니다).' };
  let role = null;
  if (process.env.ADMIN_KEY && crypto.timingSafeEqual(hash(key), hash(process.env.ADMIN_KEY))) role = 'operator';
  else {
    const k = org && orgSettings().keys?.[org];
    if (k && crypto.timingSafeEqual(scrypt(key, k.salt), Buffer.from(k.hash, 'hex'))) role = 'org';
  }
  // 2단계 인증 — 암호가 맞아도 휴대폰 인증 앱의 6자리 숫자가 틀리면 실패로 센다
  if (role && otpEnabled() && !totpOk(process.env.ADMIN_OTP_SECRET, otp)) role = null;
  if (!role) {
    f.last = Date.now();
    if (++f.n >= 5) { f.until = Date.now() + LOCK_STEPS[Math.min(f.strikes ?? 0, LOCK_STEPS.length - 1)]; f.strikes = (f.strikes ?? 0) + 1; f.n = 0; }
    failsBy.set(ip, f);
    return { error: otpEnabled() ? '관리자 암호 또는 인증 앱 숫자가 맞지 않습니다.' : '관리자 암호가 맞지 않습니다.' };
  }
  failsBy.delete(ip);
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, { who: name, role, org: role === 'org' ? org : null, exp: Date.now() + SESSION_MS });
  return { token, who: name, role, org: role === 'org' ? org : null };
}
export function logout(token) { sessions.delete(token); }
/** 요청 머리의 x-admin-token → { who, role, org } (없거나 만료면 null) */
export function adminOf(req) {
  const s = sessions.get(String(req.headers['x-admin-token'] ?? ''));
  if (!s || s.exp < Date.now()) return null;
  if (!requestAllowed(req)) return null; // 열쇠를 다른 PC로 옮겨 써도 막는다
  s.exp = Date.now() + SESSION_MS;
  return s;
}
/** 접속 기록용 — 세션을 늘리지 않고 관리자 이름만 본다 */
export function adminPeek(req) {
  const s = sessions.get(String(req.headers['x-admin-token'] ?? ''));
  return s && s.exp >= Date.now() ? s.who : null;
}
/** 이 사람이 그 기관을 고칠 수 있는지 (운영자는 모든 기관) */
export const canEditOrg = (s, org) => !!s && (s.role === 'operator' || s.org === org);

/* ── 입력 검사 ───────────────────────────────────── */
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const int = (v) => (v === '' || v == null ? null : /^\d{1,3}$/.test(String(v).trim()) && +v <= 400 ? +v : NaN); // “1e2” 같은 꼴은 받지 않음
// 달력에 있는 날짜인지 (2026-02-30은 틀림)
const realDate = (d) => DATE.test(d) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;

/** 기관 기본값 → { value, errors } */
export const BASICS = ['legalReviewer', 'noticeHead', 'officeAddress', 'operator', 'operatorDept', 'contact'];
export function checkBasics(b, resolveHome) {
  const errors = [];
  if (!BASICS.some((k) => Object.hasOwn(b, k))) errors.push('저장할 기관 기본값이 없습니다.'); // 빈 요청이 여섯 칸을 모두 지우지 않게
  const value = { legalReviewer: str(b.legalReviewer, 60) || null, noticeHead: str(b.noticeHead, 60) || null, officeAddress: str(b.officeAddress, 120) || null };
  // 화면 맨 아래 운영 기관·책임 부서·문의처(「공공부문 인공지능 윤리기준」 34·60) — 비우면 그 줄을 숨긴다
  Object.assign(value, { operator: str(b.operator, 60) || null, operatorDept: str(b.operatorDept, 60) || null, contact: str(b.contact, 80) || null });
  if (b.org) { try { value.org = resolveHome(str(b.org, 60)).org; } catch (e) { errors.push(`우리 기관: ${e.message}`); } } else value.org = null;
  if (value.noticeHead && /제\s*\d|호$/.test(value.noticeHead)) errors.push('공고번호는 앞부분만 적습니다 (예: “대전광역시 입법예고”) — “제2026-○호”는 자동으로 붙습니다.');
  return { value, errors };
}

/**
 * 절차·심의회 일정 → { value, errors }
 *   단계: 제목·담당·의회 N일 전·심의회 N일 전·처리기간·할 일(줄마다)
 *   일정: 심의회 날짜와 단계별 마감 — 마감은 심의회보다 앞이고 순서대로여야 한다
 */
export function checkProcedure(p, org) {
  const errors = [];
  const stages = (Array.isArray(p?.stages) ? p.stages : []).slice(0, 30).map((s) => s ?? {}).map((s, i) => ({
    id: str(s.id, 30) || `custom-${i + 1}`, title: str(s.title, 60), owner: str(s.owner, 60), period: str(s.period, 20),
    council: int(s.council), board: int(s.board),
    items: (Array.isArray(s.items) ? s.items : String(s.items ?? '').split('\n')).map((x) => str(x, 300)).filter(Boolean).slice(0, 15),
    ...(s.ordinanceOnly ? { ordinanceOnly: true } : {}),
  }));
  if (!stages.length) errors.push('단계가 하나도 없습니다.');
  stages.forEach((s, i) => {
    const n = `${i + 1}단계`;
    if (!s.title) errors.push(`${n}: 제목이 비었습니다.`);
    if (Number.isNaN(s.council) || s.council == null) errors.push(`${n} “${s.title}”: 의회 며칠 전인지 0~400 사이 숫자로 적어 주세요.`);
    if (Number.isNaN(s.board)) errors.push(`${n} “${s.title}”: 심의회 며칠 전은 숫자로 적거나 비워 두세요.`);
    if (!s.items.length) s.items = [s.title];
    const prev = stages[i - 1];
    if (prev && Number.isInteger(prev.council) && Number.isInteger(s.council) && s.council > prev.council) errors.push(`${n} “${s.title}”: 의회 ${s.council}일 전이 앞 단계(${prev.council}일 전)보다 이릅니다 — 단계 순서나 날수를 확인하세요.`);
  });
  const rows = (Array.isArray(p?.schedule?.rows) ? p.schedule.rows : []).slice(0, 24).map((r) => r ?? {}).map((r) => ({
    board: str(r.board, 10), pre: str(r.pre, 10), review1: str(r.review1, 10), notice: str(r.notice, 10), review2: str(r.review2, 10), session: str(r.session, 80),
  })).filter((r) => r.board || r.pre || r.review1 || r.notice || r.review2 || r.session);
  rows.forEach((r, i) => {
    const n = `일정 ${i + 1}번째 줄`;
    for (const [k, label] of [['board', '심의회'], ['pre', '사전심사 요청'], ['review1', '1차 심사 요청'], ['notice', '입법예고'], ['review2', '2차 심사 요청']]) {
      if (r[k] && !realDate(r[k])) errors.push(`${n}: ${label} 날짜 형식이 틀립니다.`);
    }
    if (!r.board) errors.push(`${n}: 심의회 날짜가 비었습니다.`);
    const order = [['사전심사 요청', r.pre], ['1차 심사 요청', r.review1], ['입법예고', r.notice], ['2차 심사 요청', r.review2], ['심의회', r.board]].filter(([, d]) => d);
    for (let k = 1; k < order.length; k++) if (order[k][1] < order[k - 1][1]) errors.push(`${n}: ${order[k][0]}(${order[k][1]})이 ${order[k - 1][0]}(${order[k - 1][1]})보다 빠릅니다.`);
  });
  rows.sort((a, b) => a.board.localeCompare(b.board));
  const year = rows.length ? +rows.at(-1).board.slice(0, 4) : null;
  // 시의회 회기 일정(회기운영 기본계획) — 관리 화면에서 고치지 않고 그대로 넘긴다. 날짜 꼴만 본다
  const sess = p?.schedule?.sessions;
  const sessRows = (Array.isArray(sess?.rows) ? sess.rows.filter((s) => s && typeof s === 'object') : []).slice(0, 24).map((s) => ({ name: str(s.name, 60), start: str(s.start, 10), end: str(s.end, 10), ...(s.submit ? { submit: str(s.submit, 200) } : {}) })).filter((s) => s.name || s.start);
  sessRows.forEach((s, i) => { if (!realDate(s.start) || (s.end && !realDate(s.end))) errors.push(`회기 ${i + 1}번째 줄(${s.name}): 날짜 형식이 틀립니다.`); });
  const value = {
    org, source: str(p?.source, 200) || `${org} 법제 담당 부서 안내`, note: str(p?.note, 400),
    stages, ...(p?.approval ? { approval: { rule: str(p.approval.rule, 300), minor: str(p.approval.minor, 300) } } : {}),
    schedule: { year, rows, ...(sessRows.length ? { sessions: { source: str(sess.source, 200), rows: sessRows } } : {}) },
  };
  return { value, errors };
}

/** AI 모델 → { value, errors } (키를 비워 두면 전에 넣은 키를 그대로 쓴다) */
export function checkLlm(b, prev = null) {
  const errors = [];
  const provider = b.provider === 'openai' ? 'openai' : b.provider === 'anthropic' ? 'anthropic' : null;
  if (!provider) errors.push('AI 공급자를 골라 주세요.');
  const value = { provider, model: str(b.model, 80), baseURL: str(b.baseURL, 200) || null, apiKey: str(b.apiKey, 300) || null };
  // 키를 비워 두면 전에 넣은 키를 쓴다 — 공급자와 서버 주소가 그대로일 때만 (주소만 바꿔 저장된 키를 다른 곳으로 보내지 않게)
  if (!value.apiKey && prev?.provider === provider && (prev?.baseURL ?? null) === (provider === 'anthropic' ? null : value.baseURL)) value.apiKey = prev?.apiKey ?? null;
  if (provider === 'openai') {
    if (!value.baseURL) errors.push('OpenAI 호환 서버 주소를 적어 주세요 (예: http://localhost:11434/v1).');
    else { try { const u = new URL(value.baseURL); if (!/^https?:$/.test(u.protocol)) throw 0; } catch { errors.push('서버 주소가 올바른 http(s) 주소가 아닙니다.'); } }
    if (!value.model) errors.push('모델 이름을 적어 주세요 (예: gemma3:12b).');
  }
  if (provider === 'anthropic') {
    value.baseURL = null;
    // 키가 어디에도 없으면 저장하자마자 예시까지 꺼진다 — 저장하지 않고 알린다(2026. 12. 23.)
    if (!value.apiKey && !process.env.ANTHROPIC_API_KEY) errors.push('Claude API 키를 적어 주세요. 서버 .env에도 키가 없습니다.');
  }
  return { value, errors };
}
/** 화면에 보낼 AI 설정 — 키는 있는지만 */
export const llmPublic = (l) => (l ? { provider: l.provider, model: l.model, baseURL: l.baseURL, hasKey: !!l.apiKey } : null);

/* ── 사용 현황 ───────────────────────────────────── */
// 작업 1건이 줄여 주는 시간(시간, 추정) — 기관 실정에 맞게 고칠 수 있다
export const DEFAULT_HOURS = { review: 2, amend: 3, enact: 8, delegation: 1, checkup: 0, fix: 1 };
export const TYPE_LABEL = { review: '의견조회 회신', amend: '조례 개정안', enact: '조례 제정안', delegation: '위임사항 검토', checkup: '조례 건강검진', fix: '정비안' };

/** 작업 기록 → 종류별 건수·이번 달·줄인 시간(추정) */
export function usage(jobs, hours = DEFAULT_HOURS, now = new Date()) {
  // 이번 달·작업 달 모두 한국 시각으로 (서버 시간대가 UTC여도 같은 달로 센다)
  const ym = (t) => kstDate(t).slice(0, 7);
  const month = ym(now.getTime());
  const rows = Object.keys(TYPE_LABEL).map((type) => {
    const list = jobs.filter((j) => j.type === type);
    const done = list.filter((j) => j.status === 'done');
    // 정비안은 자치법규마다 한 건씩 센다 (한 번 만들 때 자치법규 수십 건)
    const units = (js) => (type === 'fix' ? js.reduce((n, j) => n + (j.result?.fix?.packages ?? 0), 0) : js.length);
    const thisMonth = done.filter((j) => ym(j.started) === month);
    return { type, label: TYPE_LABEL[type], total: list.length, done: done.length, failed: list.filter((j) => j.status === 'error').length, month: thisMonth.length, units: units(done), monthUnits: units(thisMonth), hours: hours[type] ?? 0,
      // AI를 무엇으로 썼나(완료한 것) — 내 키·서버 키. 키 글자는 작업 기록에 없다(건수만)
      mine: done.filter((j) => j.ai === 'mine').length, server: done.filter((j) => j.ai === 'server').length };
  });
  const saved = (k) => Math.round(rows.reduce((n, r) => n + r[k] * r.hours, 0) * 10) / 10;
  return { month, rows, savedHours: saved('units'), savedHoursMonth: saved('monthUnits'), hours };
}

/** 사용 현황 기준(시간) 검사 */
export function checkHours(b) {
  const errors = [], value = {};
  for (const k of Object.keys(DEFAULT_HOURS)) {
    const v = b?.[k];
    if (v === '' || v == null) { value[k] = DEFAULT_HOURS[k]; continue; }
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 100) errors.push(`${TYPE_LABEL[k]}: 0~100 사이 시간으로 적어 주세요.`);
    else value[k] = Math.round(n * 10) / 10;
  }
  return { value, errors };
}
