/**
 * 관리자 보안 — 보안성 검토(대전광역시 표준서식) 점검 항목을 채우려고 더한 세 가지
 *
 *   1. 관리자 접속 IP 제한   .env ADMIN_ALLOW_IPS=192.0.2.73,198.51.100.0/24
 *                            적으면 그 주소(와 이 PC 자신)에서만 관리자 암호로 열 수 있다. 비워 두면 제한 없음
 *   2. 관리자 2단계 인증     .env ADMIN_OTP_SECRET=<base32 열쇠>  (npm run admin-otp 로 만든다)
 *                            적으면 관리자 암호에 더해 휴대폰 인증 앱(구글 OTP 등)의 6자리 숫자를 받는다
 *   3. 접속 기록             out/access-log/access-YYYY-MM.log (한 줄에 한 건, JSON)
 *                            언제·어디서(IP)·무엇을(방법·주소)·결과(상태 번호)·관리자 이름. 13개월 지난 달 파일은 지운다
 *                            .env ACCESS_LOG=off 면 남기지 않음, ACCESS_LOG_MONTHS=개월(기본 13)
 *
 * 외부 부품 없이 node:crypto 만 쓴다. 기록에는 주소의 검색어(? 뒤)·본문·암호를 남기지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/* ── 1. IP 제한 ─────────────────────────────────── */
const plain = (ip) => String(ip ?? '').replace(/^::ffff:/i, '').trim();
const LOOPBACK = new Set(['127.0.0.1', '::1']);
const v4 = (ip) => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip); return m && m.slice(1).every((x) => +x <= 255) ? m.slice(1).reduce((n, x) => (n << 8 >>> 0) + +x, 0) >>> 0 : null; };

/** 허용 목록 글 → 항목 배열 (틀린 항목은 errors) */
export function parseAllow(text) {
  const items = [], errors = [];
  for (const raw of String(text ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
    const [addr, bits] = raw.split('/');
    if (bits !== undefined) {
      const base = v4(addr), b = Number(bits);
      if (base === null || !/^\d{1,2}$/.test(bits) || b > 32) { errors.push(raw); continue; }
      const mask = b === 0 ? 0 : (0xffffffff << (32 - b)) >>> 0;
      items.push({ net: (base & mask) >>> 0, mask });
    } else if (v4(addr) !== null || /^[0-9a-f:]+$/i.test(addr)) items.push({ ip: plain(addr).toLowerCase() });
    else errors.push(raw);
  }
  return { items, errors };
}

/** 이 주소에서 관리자 기능을 열어도 되는지 — 목록이 비면 어디서나, 이 PC 자신(127.0.0.1)은 늘 허용 */
export function ipAllowed(ip, allowText = process.env.ADMIN_ALLOW_IPS) {
  const { items } = parseAllow(allowText);
  if (!items.length) return true;
  const a = plain(ip).toLowerCase();
  if (LOOPBACK.has(a)) return true;
  const n = v4(a);
  return items.some((it) => (it.ip ? it.ip === a : n !== null && ((n & it.mask) >>> 0) === it.net));
}

/**
 * 이 요청이 온 곳에서 관리자 기능을 열어도 되는지 — 같은 PC의 중계 서버(nginx·Caddy 등)를 거치면 접속 주소가 모두 127.0.0.1이라
 * 중계 서버가 적어 준 주소로 본다. X-Forwarded-For는 맨 끝 값(중계 서버가 붙인 것 — 앞 값은 보낸 쪽이 꾸밀 수 있다),
 * 다른 머리말도 있으면 모두 허용된 주소여야 한다(중계 서버가 손대지 않는 머리말을 꾸며 넣어도 통하지 않게). 주소를 못 읽으면 막는다
 */
export function requestAllowed(req, allowText = process.env.ADMIN_ALLOW_IPS) {
  return saidIps(req).every((ip) => ipAllowed(ip, allowText));
}
/** 접속한 곳 — 틀린 횟수·보낸 횟수를 사람마다 세는 열쇠. 중계 서버를 거치면 중계 서버가 적어 준 주소(모두 127.0.0.1로 묶이면 한 사람이 모두를 잠근다) */
//   머리말 하나(맨 앞 — X-Forwarded-For 끝 값)만 쓴다. 이어 붙이면 중계 서버가 손대지 않는 머리말만 바꿔도 매번 새 사람이 되어 잠금을 피한다(2026. 12. 23.)
export const clientIp = (req) => plain(saidIps(req)[0]).slice(0, 60) || '?';
function saidIps(req) {
  const direct = plain(req.socket?.remoteAddress);
  const h = req.headers ?? {};
  const said = [];
  if (LOOPBACK.has(direct)) {
    const last = (v) => String(v).split(',').at(-1).trim();
    if (h['x-forwarded-for'] !== undefined) said.push(last(h['x-forwarded-for']));
    if (h['x-real-ip'] !== undefined) said.push(last(h['x-real-ip']));
    if (h.forwarded !== undefined) said.push((/(?:^|;)\s*for=("[^"]*"|[^;]*)/i.exec(last(h.forwarded))?.[1] ?? '').replace(/"/g, '').replace(/^\[([^\]]*)\](?::\d+)?$/, '$1').replace(/^(\d+(?:\.\d+){3}):\d+$/, '$1'));
  }
  return said.length ? said : [direct];
}

/* ── 2. 2단계 인증(TOTP, RFC 6238) ───────────────── */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Encode(buf) {
  let bits = 0, val = 0, out = '';
  for (const byte of buf) { val = (val << 8) | byte; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
export function base32Decode(text) {
  const s = String(text ?? '').toUpperCase().replace(/[\s=-]/g, '');
  if (!s || /[^A-Z2-7]/.test(s)) return null;
  let bits = 0, val = 0; const out = [];
  for (const ch of s) { val = (val << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
/** 그 시각(30초 칸)의 6자리 숫자 */
export function totp(secret, at = Date.now(), step = 0) {
  const key = base32Decode(secret);
  if (!key || key.length < 10) throw new Error('2단계 인증 열쇠(ADMIN_OTP_SECRET)가 올바르지 않습니다');
  const counter = Math.floor(at / 30_000) + step;
  const msg = Buffer.alloc(8); msg.writeUInt32BE(Math.floor(counter / 2 ** 32), 0); msg.writeUInt32BE(counter >>> 0, 4);
  const h = crypto.createHmac('sha1', key).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, '0');
}
const usedSteps = new Map(); // 열쇠 → 마지막으로 받은 칸 번호 (같은 숫자를 두 번 못 쓰게)
/** 숫자가 맞는지 — 휴대폰 시계가 조금 어긋나도 되게 앞뒤 30초 칸까지 본다 */
export function totpOk(secret, code, at = Date.now()) {
  const c = String(code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return false;
  const now = Math.floor(at / 30_000);
  for (const step of [0, -1, 1]) {
    const t = totp(secret, at, step);
    if (crypto.timingSafeEqual(Buffer.from(t), Buffer.from(c))) {
      if ((usedSteps.get(secret) ?? -Infinity) >= now + step) return false; // 이미 쓴 숫자
      usedSteps.set(secret, now + step);
      return true;
    }
  }
  return false;
}
export const otpEnabled = () => !!String(process.env.ADMIN_OTP_SECRET ?? '').trim();
/** 새 열쇠와 인증 앱에 넣을 주소 */
export function newOtpSecret(label = '법제비서 관리자') {
  const secret = base32Encode(crypto.randomBytes(20));
  return { secret, uri: `otpauth://totp/${encodeURIComponent(label)}?secret=${secret}&issuer=${encodeURIComponent('법제비서')}&algorithm=SHA1&digits=6&period=30` };
}

/** 운영자 암호가 짧으면 켤 때 알릴 글 — .env에 직접 적은 값은 setup의 길이 확인을 거치지 않는다. 막지는 않는다. 괜찮으면 null (암호 값은 넣지 않는다) */
export const ADMIN_KEY_MIN = 8;
export function weakAdminKey(key = process.env.ADMIN_KEY) {
  const n = String(key ?? '').length;
  return n > 0 && n < ADMIN_KEY_MIN ? `운영자 암호(.env ADMIN_KEY)가 ${ADMIN_KEY_MIN}자보다 짧습니다. 짐작하기 쉬우니 ${ADMIN_KEY_MIN}자 이상으로 바꾼 뒤 서버를 다시 켜세요.` : null;
}

/* ── 3. 접속 기록 ───────────────────────────────── */
const SKIP = /\.(js|css|png|svg|ico|woff2?|map|json|jpg|webp)$/i; // 화면 꾸밈 파일은 건수만 늘려 뺀다 (/api/… 는 남김)
export const accessLogOn = () => String(process.env.ACCESS_LOG ?? '').toLowerCase() !== 'off' && !process.env.NODE_TEST_CONTEXT;
const monthOf = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 7); // 한국 시각 기준 달

/** 기록 한 줄 (남길 것만 골라 JSON) */
export function accessLine({ at = new Date(), ip, method, url, status, admin }) {
  const p = (() => { try { return decodeURIComponent(new URL(String(url ?? '/'), 'http://x').pathname); } catch { return '(잘못된 주소)'; } })();
  return JSON.stringify({ at: at.toISOString(), ip: plain(ip), method: String(method ?? ''), path: p.slice(0, 200), status: Number(status) || 0, ...(admin ? { admin: String(admin).slice(0, 40) } : {}) });
}
export const shouldLog = (url) => { const p = String(url ?? '').split('?')[0]; return p.startsWith('/api/') || !SKIP.test(p); };

/** 파일에 덧붙인다 — 기록에 실패해도 업무는 멈추지 않는다 */
export function writeAccess(dir, entry) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, `access-${monthOf(entry.at ?? new Date())}.log`), accessLine(entry) + '\n');
  } catch { /* 디스크가 가득 차도 화면은 계속 */ }
}

/** 보관 기간(개월)이 지난 달 파일을 지운다 → 지운 파일 이름들 */
export function pruneAccess(dir, months = Number(process.env.ACCESS_LOG_MONTHS) || 13, now = new Date()) {
  const keep = Math.max(12, Math.floor(months)); // 1년보다 짧게는 지우지 않음
  const k = new Date(now.getTime() + 9 * 3600e3);
  const cut = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth() - keep + 1, 1)).toISOString().slice(0, 7);
  const gone = [];
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return gone; }
  for (const n of names) {
    const m = /^access-(\d{4}-\d{2})\.log$/.exec(n);
    if (m && m[1] < cut) { try { fs.unlinkSync(path.join(dir, n)); gone.push(n); } catch { /* 다음에 다시 */ } }
  }
  return gone;
}
