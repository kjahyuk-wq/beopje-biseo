#!/usr/bin/env node
/**
 * 법제비서 원격 MCP 서버 — 주소 한 줄(https://<주소>/mcp)로 Claude.ai·Claude Desktop·ChatGPT 커넥터에 붙인다.
 *   실행: node src/mcp/http.js   (또는 npm run mcp:http)   — 보통은 Caddy(HTTPS) 뒤에서 127.0.0.1:8787로 돈다(scripts/deploy/ncp/)
 * MCP Streamable HTTP(2025-06-18)의 최소 동작만 Node 내장 http로 한다(새 꾸러미 없음).
 *   POST /mcp     JSON-RPC 요청 → JSON 응답(Accept가 text/event-stream만이면 SSE 한 건). 알림·응답만 오면 202
 *                 initialize 때 Mcp-Session-Id를 주고, 그 뒤 요청은 이 헤더가 있어야 한다(없으면 400, 모르는 값이면 404 → 다시 initialize)
 *   GET  /mcp     405 (서버가 먼저 보내는 알림이 없어 SSE 줄을 열지 않는다)
 *   DELETE /mcp   세션 끝내기
 *   GET  /files/<토큰>  write_amendment_hwpx·write_enactment_hwpx가 만든 한글 파일 — 한 번 받으면 지우고, 1시간 지나면 사라진다(메모리에만 둔다)
 *   GET  /health  살아 있는지
 * 도구 정의·처리는 표준 입출력 서버와 같은 것(src/mcp/server.js handle)을 그대로 쓴다.
 *
 * 원격 보안
 *   - IP별 요청 제한(분당·하루), 본문 크기 상한, 도구 하나의 응답 시간 상한, 동시에 도는 도구 수 상한
 *   - 로그에는 시각·도구 이름·소요 시간·결과 코드만 쓴다(요청 본문·조례안 글·키·IP는 쓰지 않는다). 다른 코드의 console 출력은 버린다
 *   - 법제처 키: 서버 운영자 키(.env LAW_OC). 사용자가 ?oc= 또는 X-Law-Oc 헤더로 자기 키를 넣으면 그 키. 응답에서는 어느 키든 가린다
 *   - 법제처 조회는 키마다 하루 상한 — 넘으면 저장본만 쓰고 그렇게 알린다(src/law/api.js)
 *   - 서버 AI는 부르지 않는다(src/context.js runRemote 안에서 src/llm/index.js가 막는다)
 */
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handle, PROTOCOLS } from './server.js';
import { ToolError } from './common.js';
import { REMOTE_HWPX_DESCRIPTION } from './amend.js';
import { REMOTE_ENACT_DESCRIPTION } from './enact.js';
import { REMOTE_COST_DESCRIPTION } from './cost.js';
import { lawOc, maskOc } from '../law/api.js';
import { runRemote } from '../context.js';
import { TOOLS } from './tools.js';

// 파일을 만드는 도구는 원격에서 설명을 바꾼다 — 서버에 남기지 않고 한 번만 받는 주소를 준다
const REMOTE_DESC = { write_amendment_hwpx: REMOTE_HWPX_DESCRIPTION, write_enactment_hwpx: REMOTE_ENACT_DESCRIPTION, write_cost_docs_hwpx: REMOTE_COST_DESCRIPTION };

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };

/** 설정 — 환경변수(서버의 .env는 systemd가 읽어 넣는다)로 바꿀 수 있다 */
export function settingsFromEnv(env = process.env) {
  return {
    port: num(env.MCP_PORT, 8787),
    host: env.MCP_HOST || '127.0.0.1',
    publicUrl: (env.MCP_PUBLIC_URL || '').replace(/\/+$/, ''),
    trustProxy: env.MCP_TRUST_PROXY === '1',
    perMinute: num(env.MCP_RATE_MINUTE, 60),
    perDay: num(env.MCP_RATE_DAY, 2000),
    maxBody: num(env.MCP_MAX_BODY, 2 * 1024 * 1024),
    callTimeoutMs: num(env.MCP_CALL_TIMEOUT_MS, 120_000),
    maxConcurrent: num(env.MCP_MAX_CONCURRENT, 4),
    busyWaitMs: num(env.MCP_BUSY_WAIT_MS, 10_000), // 기다림 + 도구 상한(45초)이 부른 쪽이 끊는 60초를 넘지 않게
    lawDailyMax: num(env.LAW_DAILY_MAX, 3000),
    fileTtlMs: num(env.MCP_FILE_TTL_MS, 60 * 60 * 1000),
    fileMaxBytes: num(env.MCP_FILE_MAX_BYTES, 20 * 1024 * 1024),
    filesTotalBytes: num(env.MCP_FILES_TOTAL_BYTES, 200 * 1024 * 1024),
    sessionIdleMs: num(env.MCP_SESSION_IDLE_MS, 6 * 60 * 60 * 1000),
    maxSessions: num(env.MCP_MAX_SESSIONS, 5000),
    allowedOrigins: (env.MCP_ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  };
}

const kstDay = (ms = Date.now()) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
const kstClock = (ms) => { const d = new Date(ms + 9 * 3600e3); return `${d.getUTCFullYear()}. ${d.getUTCMonth() + 1}. ${d.getUTCDate()}. ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
/** 요청 제한을 셀 주소 — IPv6는 한 집·한 회선이 통째로 받는 앞 64비트로 묶는다(끝자리만 바꿔 가며 제한을 피하지 못하게). IPv4는 그대로 */
export function limitKey(ip) {
  const s = String(ip ?? '').split('%')[0].toLowerCase();
  if (!s.includes(':') || s.includes('.')) return s.replace(/^::ffff:/, '');
  const [head, tail] = s.split('::');
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const all = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
const OC_RE = /^[A-Za-z0-9._@-]{2,64}$/;

/** IP별 요청 제한 — 분당·하루(한국 날짜) */
export class RateLimiter {
  constructor({ perMinute, perDay }) { Object.assign(this, { perMinute, perDay, map: new Map() }); }
  /** 받으면 0, 막으면 기다릴 초 */
  hit(ip, now = Date.now()) {
    const day = kstDay(now);
    let e = this.map.get(ip);
    if (!e || e.day !== day) e = { day, dayN: 0, minStart: now, minN: 0 };
    if (now - e.minStart >= 60_000) Object.assign(e, { minStart: now, minN: 0 });
    this.map.set(ip, e);
    if (e.dayN >= this.perDay) return Math.ceil((Date.parse(day + 'T00:00:00+09:00') + 86_400_000 - now) / 1000);
    if (e.minN >= this.perMinute) return Math.max(1, Math.ceil((e.minStart + 60_000 - now) / 1000));
    e.minN++; e.dayN++;
    return 0;
  }
  sweep(now = Date.now()) { const day = kstDay(now); for (const [ip, e] of this.map) if (e.day !== day) this.map.delete(ip); }
}

/** 법제처 조회 하루 상한 — 키마다 센다(키 자체는 기억하지 않고 해시만) */
export class LawBudget {
  constructor(max) { Object.assign(this, { max, map: new Map() }); }
  take(oc, now = Date.now()) {
    const k = `${kstDay(now)}:${crypto.createHash('sha256').update(String(oc)).digest('hex').slice(0, 16)}`;
    if (this.map.size > 10_000) this.map.clear();
    const n = this.map.get(k) ?? 0;
    if (n >= this.max) return false;
    this.map.set(k, n + 1);
    return true;
  }
}

/** 한 번만 받는 파일 — 메모리에만 두고, 받으면 지우고, 시간이 지나면 지운다 */
export class OnceFiles {
  constructor({ ttlMs, maxFile, maxTotal }) { Object.assign(this, { ttlMs, maxFile, maxTotal, map: new Map(), total: 0 }); }
  put(name, buf, now = Date.now()) {
    if (buf.length > this.maxFile) throw new ToolError(`만든 파일이 너무 커서 내려받기 주소를 만들지 않았습니다(상한 ${Math.round(this.maxFile / 1024 / 1024)}MB).`);
    this.sweep(now);
    // 모자라면 오래된 것부터 비운다
    for (const [t, f] of this.map) { if (this.total + buf.length <= this.maxTotal) break; this.drop(t, f); }
    const token = crypto.randomBytes(24).toString('base64url');
    const until = now + this.ttlMs;
    this.map.set(token, { name, buf, until });
    this.total += buf.length;
    return { token, until };
  }
  /** 받기 — 한 번 주면 지운다 */
  take(token, now = Date.now()) {
    const f = this.map.get(token);
    if (!f) return null;
    this.drop(token, f);
    return f.until > now ? f : null;
  }
  has(token, now = Date.now()) { const f = this.map.get(token); return !!f && f.until > now; }
  drop(token, f) { if (this.map.delete(token)) this.total -= f.buf.length; }
  sweep(now = Date.now()) { for (const [t, f] of this.map) if (f.until <= now) this.drop(t, f); }
}

/** 응답 글에서 키를 가린다 — 운영자 키·사용자 키 그 자체와 주소 속 OC=값 */
export function scrub(text, secrets) {
  let s = String(text);
  // “id”, “law”처럼 짧은 키는 보통 낱말ㆍ주소와 겹쳐 “OC=” 자리만 가린다(2026. 12. 22.)
  // 다른 낱말의 한 토막(키가 “ordin”일 때 “ordinInfoP”)은 두고, 따로 선 것만 가린다
  for (const k of secrets) if (k && k.length >= 5) s = s.replace(new RegExp(`(?<![A-Za-z0-9]|%3D)${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])|(?<=%3D)${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g'), '***');
  return maskOc(s);
}
/** 응답 객체에서 사람이 읽는 글(content의 text, error의 message)만 가린다 — 키가 “content” 같은 말이어도 JSON-RPC 틀이 깨지지 않게 */
export function scrubReply(r, secrets) {
  if (Array.isArray(r)) return r.map((x) => scrubReply(x, secrets));
  const out = { ...r };
  if (out.error) out.error = { ...out.error, message: scrub(out.error.message, secrets) };
  if (Array.isArray(out.result?.content)) out.result = { ...out.result, content: out.result.content.map((c) => (typeof c.text === 'string' ? { ...c, text: scrub(c.text, secrets) } : c)) };
  return out;
}

const jsonErr = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/**
 * 원격 MCP 서버 만들기 (시험은 이것을 불러 임의 포트로 띄운다)
 * @param opts settingsFromEnv() 모양, 빠진 칸은 기본값. log(줄 객체)로 기록을 받는다(기본: 표준 출력에 JSON 한 줄)
 */
export function createRemoteServer(opts = {}) {
  const cfg = { ...settingsFromEnv({}), ...opts };
  const log = opts.log ?? ((o) => process.stdout.write(JSON.stringify(o) + '\n'));
  const limiter = new RateLimiter(cfg);
  const budget = new LawBudget(cfg.lawDailyMax);
  const others = new LawBudget(cfg.lawDailyMax * 5);
  const files = new OnceFiles({ ttlMs: cfg.fileTtlMs, maxFile: cfg.fileMaxBytes, maxTotal: cfg.filesTotalBytes });
  const sessions = new Map();
  let running = 0;
  const serverOc = () => (cfg.serverOc !== undefined ? cfg.serverOc : lawOc());
  const toolsList = TOOLS.map((t) => t.name);

  const timer = setInterval(() => {
    const now = Date.now();
    files.sweep(now);
    limiter.sweep(now);
    for (const [id, s] of sessions) if (now - s.last > cfg.sessionIdleMs) sessions.delete(id);
  }, 60_000);
  timer.unref();

  const clientIp = (req) => {
    const direct = req.socket.remoteAddress ?? '';
    if (cfg.trustProxy && /^(::1|127\.|::ffff:127\.)/.test(direct)) {
      // Caddy가 붙인 맨 끝 값(Caddy는 믿지 않는 곳에서 온 X-Forwarded-For를 받지 않고 실제 상대 주소로 채운다)
      const xff = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      if (xff.length) return xff.at(-1);
    }
    return direct;
  };
  const baseUrl = (req) => {
    if (cfg.publicUrl) return cfg.publicUrl;
    const proto = cfg.trustProxy && req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
    return `${proto}://${String(req.headers.host ?? `${cfg.host}:${cfg.port}`).replace(/[^A-Za-z0-9.:\-[\]]/g, '')}`;
  };

  const send = (res, status, body, headers = {}) => {
    const isBuf = Buffer.isBuffer(body);
    const text = isBuf ? body : typeof body === 'string' ? body : JSON.stringify(body);
    res.writeHead(status, {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(isBuf || typeof body === 'string' ? {} : { 'Content-Type': 'application/json; charset=utf-8' }),
      ...headers,
    });
    res.end(text);
  };

  /** 본문 읽기 — 상한을 넘으면 null */
  const readBody = (req) => new Promise((resolve, reject) => {
    const len = Number(req.headers['content-length'] ?? 0);
    if (len > cfg.maxBody) { resolve(null); return; }
    const chunks = [];
    let n = 0, over = false;
    req.on('data', (c) => { if (over) return; n += c.length; if (n > cfg.maxBody) { over = true; chunks.length = 0; return; } chunks.push(c); });
    req.on('end', () => resolve(over ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });

  /** 요청 하나(JSON-RPC) 처리 — tools/call은 원격 설정 안에서, 시간 상한을 두고 */
  async function one(msg, ctx) {
    const isCall = msg?.method === 'tools/call';
    if (!isCall) {
      const r = await handle(msg);
      if (msg?.method === 'tools/list' && r?.result?.tools) {
        r.result.tools = r.result.tools.map((t) => (REMOTE_DESC[t.name] ? { ...t, description: REMOTE_DESC[t.name] } : t));
      }
      return r;
    }
    const tool = typeof msg.params?.name === 'string' && toolsList.includes(msg.params.name) ? msg.params.name : '(모르는 도구)';
    const t0 = Date.now();
    // 자리가 다 찼으면 바로 거절하지 않고 잠깐 기다린다(여러 사람이 한꺼번에 불러도 오류 대신 조금 늦게 답한다)
    for (const until = Date.now() + cfg.busyWaitMs; running >= cfg.maxConcurrent && Date.now() < until;) {
      await new Promise((r) => setTimeout(r, 200));
    }
    if (running >= cfg.maxConcurrent) {
      log({ 시각: new Date().toISOString(), 도구: tool, 소요_ms: 0, 결과: 'busy' });
      return { jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: '서버가 다른 요청을 처리하고 있습니다. 잠시 뒤 다시 불러 주세요.' }], isError: true } };
    }
    running++;
    const remote = {
      oc: ctx.oc,
      owner: ctx.owner,
      // 사용자 키는 키마다 세고, 다 합친 것도 센다 — 키 자리에 아무 글자나 바꿔 넣어 상한을 피하지 못하게
      takeFetch: () => budget.take(ctx.oc) && (ctx.oc === serverOc() || others.take('사용자 키')),
      putFile: (name, buf) => { const { token, until } = files.put(name, buf); return { url: `${ctx.base}/files/${token}`, until: kstClock(until) }; },
      capped: false,
    };
    let timedOut = false, tm, work;
    try {
      work = Promise.resolve(runRemote(remote, () => handle(msg)));
      const r = await Promise.race([
        work,
        new Promise((resolve) => { tm = setTimeout(() => { timedOut = true; resolve(null); }, cfg.callTimeoutMs); }),
      ]);
      const out = timedOut
        ? { jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text: `시간이 너무 오래 걸려(${Math.round(cfg.callTimeoutMs / 1000)}초) 답을 멈췄습니다. 범위를 줄여 다시 불러 주세요.` }], isError: true } }
        : r;
      if (remote.capped && out?.result?.content) {
        out.result.content.push({ type: 'text', text: `알림: 오늘 이 서버의 법제처 조회 상한(${cfg.lawDailyMax}회)에 닿아 일부는 저장본으로 답했습니다. 저장본에 없는 자료는 빠졌을 수 있습니다.` });
      }
      log({ 시각: new Date().toISOString(), 도구: tool, 소요_ms: Date.now() - t0, 결과: timedOut ? 'timeout' : out?.error ? `error ${out.error.code}` : out?.result?.isError ? 'tool-error' : 'ok' });
      return out;
    } finally {
      clearTimeout(tm);
      // 답을 멈춰도 계산은 계속 돈다 — 끝날 때까지 자리를 내주지 않는다(그래도 끝나지 않으면 5분 뒤 내준다)
      let freed = false;
      const free = () => { if (!freed) { freed = true; clearTimeout(cap); running--; } };
      const cap = timedOut ? setTimeout(free, 5 * 60_000) : null;
      cap?.unref?.();
      if (timedOut) work.then(free, free); else free();
    }
  }

  /** 세션이 가득 차면 가장 많이 연 주소의 것 가운데 오래 쉰 것부터 — 한 곳이 마구 열어도 남의 세션이 끊기지 않게 */
  function dropSession() {
    const by = new Map();
    for (const s of sessions.values()) by.set(s.ip, (by.get(s.ip) ?? 0) + 1);
    const top = [...by].sort((a, b) => b[1] - a[1])[0]?.[0];
    let old = null;
    for (const [id, s] of sessions) if (s.ip === top && (!old || s.last < old.last)) old = { id, last: s.last };
    if (old) sessions.delete(old.id);
  }

  async function onMcpPost(req, res, url) {
    const ct = String(req.headers['content-type'] ?? '');
    if (!/application\/json/i.test(ct)) return send(res, 415, jsonErr(null, -32600, 'Content-Type은 application/json이어야 합니다.'));
    // MCP 판 헤더는 모르는 값이어도 거절하지 않는다 — Claude.ai 커넥터가 더 새 판을 보내 400으로 끊긴 일(2026. 12. 2.). 도구 동작은 판과 무관하다.
    // 사용자 키(선택) — 주소의 ?oc= 또는 X-Law-Oc 헤더
    const given = String(req.headers['x-law-oc'] ?? url.searchParams.get('oc') ?? '').trim();
    if (given && !OC_RE.test(given)) return send(res, 400, jsonErr(null, -32600, '법제처 키(oc) 모양이 올바르지 않습니다.'));
    const raw = await readBody(req);
    if (raw === null) return send(res, 413, jsonErr(null, -32600, `요청이 너무 큽니다(상한 ${Math.round(cfg.maxBody / 1024)}KB).`), { Connection: 'close' });
    let body;
    try { body = JSON.parse(raw); } catch { return send(res, 400, jsonErr(null, -32700, 'JSON을 읽지 못했습니다')); }
    const batch = Array.isArray(body);
    const msgs = batch ? body : [body];
    if (!msgs.length || msgs.length > 20) return send(res, 400, jsonErr(null, -32600, '요청 묶음은 1~20건이어야 합니다.'));
    // 묶음은 건수만큼 센다 — 한 번으로 세면 요청 제한을 묶음 크기만큼 넘길 수 있다(첫 건은 받을 때 이미 셌다)
    for (let i = 1; i < msgs.length; i++) {
      const wait = limiter.hit(limitKey(clientIp(req)));
      if (wait) {
        log({ 시각: new Date().toISOString(), 도구: null, 소요_ms: 0, 결과: 'http 429' });
        return send(res, 429, jsonErr(null, -32000, `요청이 너무 많습니다. ${wait}초 뒤에 다시 해 주세요.`), { 'Retry-After': String(wait) });
      }
    }
    const isInit = msgs.some((m) => m?.method === 'initialize');
    let sid = req.headers['mcp-session-id'];
    if (isInit) {
      if (msgs.length > 1) return send(res, 400, jsonErr(null, -32600, 'initialize는 따로 보내야 합니다.'));
      if (sessions.size >= cfg.maxSessions) dropSession();
      sid = crypto.randomUUID();
      sessions.set(sid, { last: Date.now(), ip: limitKey(clientIp(req)) });
    } else {
      if (!sid) return send(res, 400, jsonErr(null, -32600, 'Mcp-Session-Id 헤더가 없습니다. initialize부터 해 주세요.'));
      const s = sessions.get(String(sid));
      if (!s) return send(res, 404, jsonErr(null, -32001, '세션이 없거나 끝났습니다. initialize부터 다시 해 주세요.'));
      s.last = Date.now();
    }
    const ctx = { oc: given || serverOc() || null, base: baseUrl(req), owner: String(sid) };
    const replies = [];
    for (const m of msgs) {
      const r = await one(m, ctx);
      if (r) replies.push(r);
    }
    const headers = { 'Mcp-Session-Id': sid };
    if (!replies.length) return send(res, 202, '', headers);
    const text = JSON.stringify(scrubReply(batch ? replies : replies[0], [serverOc(), given]));
    const accept = String(req.headers.accept ?? '');
    // JSON을 받을 수 있으면 JSON, text/event-stream만 받으면 SSE 한 건으로
    if (!/application\/json|\*\/\*/.test(accept) && /text\/event-stream/.test(accept)) {
      return send(res, 200, `event: message\ndata: ${text}\n\n`, { ...headers, 'Content-Type': 'text/event-stream; charset=utf-8' });
    }
    return send(res, 200, text, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
  }

  function onFile(req, res, token) {
    if (req.method === 'HEAD') return send(res, files.has(token) ? 200 : 404, '');
    const f = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? files.take(token) : null;
    if (!f) return send(res, 404, '없는 주소이거나 이미 받았거나 시간이 지났습니다. 파일을 다시 만들어 주세요.', { 'Content-Type': 'text/plain; charset=utf-8' });
    return send(res, 200, f.buf, {
      'Content-Type': 'application/hwp+zip',
      'Content-Length': String(f.buf.length),
      'Content-Disposition': `attachment; filename="amendment.hwpx"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    });
  }

  const server = http.createServer(async (req, res) => {
    const t0 = Date.now();
    let url;
    try { url = new URL(req.url ?? '/', 'http://x'); } catch { return send(res, 400, ''); }
    const route = url.pathname.replace(/\/+$/, '') || '/';
    try {
      if (route === '/health') return send(res, 200, { 상태: 'ok', 도구: toolsList.length });
      const origin = req.headers.origin;
      if (origin && cfg.allowedOrigins.length && !cfg.allowedOrigins.includes(origin)) return send(res, 403, jsonErr(null, -32600, '허용하지 않은 Origin입니다.'));
      const isMcp = route === '/mcp';
      const isFile = route.startsWith('/files/');
      if (!isMcp && !isFile) {
        if (route === '/') return send(res, 200, '법제비서 원격 MCP 서버입니다. 커넥터에 이 주소 뒤에 /mcp를 붙여 넣으세요.', { 'Content-Type': 'text/plain; charset=utf-8' });
        return send(res, 404, '', {});
      }
      const wait = limiter.hit(limitKey(clientIp(req)));
      if (wait) {
        log({ 시각: new Date().toISOString(), 도구: null, 소요_ms: Date.now() - t0, 결과: 'http 429' });
        return send(res, 429, jsonErr(null, -32000, `요청이 너무 많습니다. ${wait}초 뒤에 다시 해 주세요.`), { 'Retry-After': String(wait) });
      }
      if (isFile) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, '', { Allow: 'GET, HEAD' });
        onFile(req, res, route.slice('/files/'.length));
        log({ 시각: new Date().toISOString(), 도구: 'download', 소요_ms: Date.now() - t0, 결과: `http ${res.statusCode}` });
        return;
      }
      if (req.method === 'POST') return await onMcpPost(req, res, url);
      if (req.method === 'DELETE') {
        const sid = String(req.headers['mcp-session-id'] ?? '');
        return send(res, sessions.delete(sid) ? 204 : 404, '');
      }
      if (req.method === 'OPTIONS') return send(res, 204, '', { Allow: 'POST, DELETE, OPTIONS' });
      // 서버가 먼저 보내는 알림 줄(SSE)은 열지 않는다
      return send(res, 405, jsonErr(null, -32000, 'GET 스트림은 지원하지 않습니다. POST로 보내 주세요.'), { Allow: 'POST, DELETE' });
    } catch (e) {
      log({ 시각: new Date().toISOString(), 도구: null, 소요_ms: Date.now() - t0, 결과: `server-error ${e?.code ?? e?.name ?? ''}`.trim() });
      if (!res.headersSent) send(res, 500, jsonErr(null, -32603, '서버 오류입니다.'));
      else res.destroy();
    }
  });
  server.headersTimeout = 30_000;
  server.requestTimeout = cfg.callTimeoutMs + 30_000;
  server.keepAliveTimeout = 5_000;
  server.on('close', () => clearInterval(timer));
  return { server, files, sessions, limiter, budget, cfg };
}

/** 직접 실행 — 다른 코드가 console에 남기는 글(조례안 글·주소가 섞일 수 있다)은 버리고 우리 기록 한 줄만 표준 출력으로 */
function main() {
  const cfg = settingsFromEnv();
  const quiet = () => {};
  console.log = console.info = console.debug = console.warn = console.error = quiet;
  const say = (o) => process.stdout.write(JSON.stringify(o) + '\n');
  process.on('unhandledRejection', (e) => say({ 시각: new Date().toISOString(), 결과: `unhandled ${e?.code ?? e?.name ?? ''}`.trim() }));
  process.on('uncaughtException', (e) => { say({ 시각: new Date().toISOString(), 결과: `crash ${e?.code ?? e?.name ?? ''}`.trim() }); process.exit(1); });
  const { server } = createRemoteServer({ ...cfg, log: say });
  server.listen(cfg.port, cfg.host, () => say({ 시각: new Date().toISOString(), 결과: 'listening', 주소: `${cfg.host}:${server.address().port}`, 법제처_키: lawOc() ? '있음' : '없음(저장본만)', 도구: TOOLS.length }));
  // 끌 때 쉬는 연결을 바로 닫고, 늦어도 5초 안에 끝낸다(오래 끌면 그동안 새 요청이 Bad Gateway가 된다)
  const stop = () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections?.();
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

const realOf = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
if (process.argv[1] && realOf(process.argv[1]) === realOf(fileURLToPath(import.meta.url))) main();
