// 원격 MCP(src/mcp/http.js) — 임의 포트로 띄워 HTTP로 주고받는다. 실제 AI·인터넷(법제처) 호출은 하지 않는다(저장본만)
process.env.LAW_OFFLINE = '1';
// 한글 파일 폴더는 시험마다 따로 — 다른 MCP 시험과 out/mcp를 함께 쓰면 한꺼번에 돌릴 때 부딪친다
process.env.MCP_OUT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-http-'));
process.env.ELIS = '0';
// 이 PC의 별표 저장본(D:)을 보지 않게 — 별표 판정은 test/mcp-enact-annex.test.js가 시험용 저장본으로 본다
process.env.BYEOLPYO_DIR = '__없는_별표_폴더__';
// 서버 AI를 부를 수 있는 설정을 일부러 넣어 둔다 — 원격에서 AI 경로로 가면 아래 fetch 가짜에 걸린다
process.env.ANTHROPIC_API_KEY = 'sk-ant-test-should-not-be-used';
process.env.LLM_PROVIDER = 'openai';
process.env.LLM_BASE_URL = 'http://ai.invalid/v1';
process.env.LLM_API_KEY = 'test-should-not-be-used';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const fetched = [];
globalThis.fetch = async (url) => { fetched.push(String(url)); throw new Error('시험: 인터넷 호출 금지'); };

const { createRemoteServer, OnceFiles, RateLimiter, scrub } = await import('../src/mcp/http.js');
const { TOOLS } = await import('../src/mcp/tools.js');
const { OUT_DIR } = await import('../src/mcp/amend.js');
const { ROOT } = await import('../src/config.js');
const { runRemote } = await import('../src/context.js');
const { llmFromEnv, llmFrom } = await import('../src/llm/index.js');

const EX = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', 'edits.json'), 'utf8'));
const AMEND = { jurisdiction: '대전광역시', ordinance: '대전광역시인재개발원 시설사용료 징수조례', edits: EX.edits, reason: EX.reason, main_points: EX.main_points };

const servers = [];
after(() => { for (const s of servers) s.close(); });
async function start(opts = {}) {
  const logs = [];
  const made = createRemoteServer({ log: (o) => logs.push(o), ...opts });
  await new Promise((r) => made.server.listen(0, '127.0.0.1', r));
  servers.push(made.server);
  return { ...made, logs, port: made.server.address().port };
}

/** HTTP 요청 하나 (fetch는 막아 두었으므로 node:http로) */
function req(port, method, p, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { ...(data ? { 'content-type': 'application/json', 'content-length': data.length } : {}), ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const buf = Buffer.concat(chunks); resolve({ status: res.statusCode, headers: res.headers, buf, text: buf.toString('utf8') }); });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}
const ACCEPT = { accept: 'application/json, text/event-stream' };
const INIT = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } };
async function session(port) {
  const r = await req(port, 'POST', '/mcp', { headers: ACCEPT, body: INIT });
  return { r, sid: r.headers['mcp-session-id'] };
}
const rpc = (port, sid, msg, extra = {}) => req(port, 'POST', '/mcp', { headers: { ...ACCEPT, 'mcp-session-id': sid, 'mcp-protocol-version': '2025-06-18', ...extra }, body: msg });
const toolText = (r) => JSON.parse(r.text).result.content[0].text;

test('왕복: initialize → notifications/initialized → tools/list(16개) → tools/call(checkup_summary 대전)', async () => {
  const s = await start();
  const { r, sid } = await session(s.port);
  assert.equal(r.status, 200);
  assert.match(sid, /^[0-9a-f-]{36}$/, 'Mcp-Session-Id를 준다');
  const init = JSON.parse(r.text);
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(init.result.serverInfo.name, 'regulation-agent');
  assert.deepEqual(init.result.capabilities, { tools: { listChanged: false } });

  const note = await rpc(s.port, sid, { jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(note.status, 202, '알림에는 202, 본문 없음');
  assert.equal(note.text, '');

  const list = JSON.parse((await rpc(s.port, sid, { jsonrpc: '2.0', id: 2, method: 'tools/list' })).text);
  assert.equal(list.result.tools.length, 16);
  assert.equal(list.result.tools.length, TOOLS.length);
  const hw = list.result.tools.find((t) => t.name === 'write_amendment_hwpx');
  assert.match(hw.description, /한 번만 받을 수 있는 다운로드 주소/, '원격에서는 파일 설명이 다운로드 주소');
  assert.match(list.result.tools.find((t) => t.name === 'write_cost_docs_hwpx').description, /한 번만 받을 수 있는 다운로드 주소/, '붙임 서류도 원격에서는 다운로드 주소');
  assert.doesNotMatch(hw.description, /out\/mcp/);
  const en = list.result.tools.find((t) => t.name === 'write_enactment_hwpx');
  assert.match(en.description, /한 번만 받을 수 있는 다운로드 주소/, '제정안 파일도 원격에서는 다운로드 주소');
  assert.doesNotMatch(en.description, /out\/mcp/);

  const ping = JSON.parse((await rpc(s.port, sid, { jsonrpc: '2.0', id: 3, method: 'ping' })).text);
  assert.deepEqual(ping.result, {});

  const call = await rpc(s.port, sid, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'checkup_summary', arguments: { jurisdiction: '대전광역시', top: 2 } } });
  assert.equal(call.status, 200);
  assert.equal(call.headers['mcp-session-id'], sid);
  const sum = JSON.parse(toolText(call));
  assert.equal(sum.지자체, '대전광역시');
  assert.ok(sum.세_칸 && sum.급한_것.length <= 2);
  assert.deepEqual(s.logs.map((l) => l.도구), ['checkup_summary']);
  assert.equal(s.logs[0].결과, 'ok');
});

test('세션: 헤더 없으면 400, 모르는 값이면 404, DELETE로 끝내면 404', async () => {
  const s = await start();
  const { sid } = await session(s.port);
  const noSid = await req(s.port, 'POST', '/mcp', { headers: ACCEPT, body: { jsonrpc: '2.0', id: 2, method: 'tools/list' } });
  assert.equal(noSid.status, 400);
  const bad = await rpc(s.port, 'no-such-session', { jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.equal(bad.status, 404);
  assert.equal((await req(s.port, 'DELETE', '/mcp', { headers: { 'mcp-session-id': sid } })).status, 204);
  assert.equal((await rpc(s.port, sid, { jsonrpc: '2.0', id: 3, method: 'tools/list' })).status, 404, '끝낸 세션');
  // 모르는 MCP 판 헤더는 거절하지 않는다(커넥터가 새 판을 보낼 수 있음) — 세션 검사만 한다
  const oldVer = await rpc(s.port, 'x', { jsonrpc: '2.0', id: 4, method: 'ping' }, { 'mcp-protocol-version': '2099-01-01' });
  assert.equal(oldVer.status, 404, '모르는 판이어도 판 때문에 400이 아니다(모르는 세션이라 404)');
});

test('GET /mcp는 405, Accept가 SSE뿐이면 SSE 한 건, Content-Type이 JSON이 아니면 415', async () => {
  const s = await start();
  const g = await req(s.port, 'GET', '/mcp', { headers: { accept: 'text/event-stream' } });
  assert.equal(g.status, 405);
  assert.match(g.headers.allow, /POST/);
  const sse = await req(s.port, 'POST', '/mcp', { headers: { accept: 'text/event-stream' }, body: INIT });
  assert.equal(sse.status, 200);
  assert.match(sse.headers['content-type'], /text\/event-stream/);
  const m = sse.text.match(/^event: message\ndata: (.+)\n\n$/);
  assert.ok(m, 'SSE 한 건');
  assert.equal(JSON.parse(m[1]).result.protocolVersion, '2025-06-18');
  const t = await req(s.port, 'POST', '/mcp', { headers: { ...ACCEPT, 'content-type': 'text/plain' }, body: JSON.stringify(INIT) });
  assert.equal(t.status, 415);
  assert.equal((await req(s.port, 'GET', '/health')).status, 200);
});

test('요청 제한: 분당 상한을 넘으면 429와 Retry-After', async () => {
  const s = await start({ perMinute: 3 });
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await req(s.port, 'POST', '/mcp', { headers: ACCEPT, body: INIT })).status);
  assert.deepEqual(codes, [200, 200, 200, 429, 429]);
  const r = await req(s.port, 'POST', '/mcp', { headers: ACCEPT, body: INIT });
  assert.equal(r.status, 429);
  assert.ok(Number(r.headers['retry-after']) >= 1);
  assert.match(JSON.parse(r.text).error.message, /너무 많습니다/);
  // 하루 상한
  const day = new RateLimiter({ perMinute: 100, perDay: 2 });
  const t = Date.parse('2026-12-02T10:00:00+09:00');
  assert.equal(day.hit('a', t), 0);
  assert.equal(day.hit('a', t + 61_000), 0);
  assert.ok(day.hit('a', t + 122_000) > 3600, '하루 상한은 다음 날까지');
  assert.equal(day.hit('b', t + 122_000), 0, 'IP마다 따로');
  assert.equal(day.hit('a', Date.parse('2026-12-03T00:00:01+09:00')), 0, '날이 바뀌면 다시');
});

test('큰 본문은 413으로 거부하고 읽지 않는다', async () => {
  const s = await start({ maxBody: 10_000 });
  const { sid } = await session(s.port);
  const big = { jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'start_draft_check', arguments: { jurisdiction: '대전광역시', text: '가'.repeat(20_000) } } };
  const r = await rpc(s.port, sid, big);
  assert.equal(r.status, 413);
  assert.match(JSON.parse(r.text).error.message, /너무 큽니다/);
  assert.equal(s.logs.length, 0, '도구를 돌리지 않음');
});

test('로그: 시각·도구·소요 시간·결과만 — 요청 본문·조례안 글·키가 없음', async () => {
  const s = await start({ serverOc: 'SERVERKEY-not-in-log-77' });
  const { sid } = await session(s.port);
  const MARK = '로그에남으면안되는조례안글ZQX';
  const draft = `대전광역시 시험 지원 조례안\n제1조(목적) 이 조례는 ${MARK}을 지원함을 목적으로 한다.\n제2조(시행규칙) 이 조례의 시행에 필요한 사항은 규칙으로 정한다.`;
  await rpc(s.port, sid, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'start_draft_check', arguments: { jurisdiction: '대전광역시', text: draft } } });
  await rpc(s.port, sid, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'make_amendment_text', arguments: AMEND } }, { 'x-law-oc': 'USERKEY-not-in-log-88' });
  await rpc(s.port, sid, { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'no_such_tool', arguments: { x: MARK } } });
  assert.equal(s.logs.length, 3);
  for (const l of s.logs) assert.deepEqual(Object.keys(l).sort(), ['결과', '도구', '소요_ms', '시각'].sort());
  const all = JSON.stringify(s.logs);
  for (const bad of [MARK, 'SERVERKEY', 'USERKEY', '시설사용료', '127.0.0.1', 'OC=']) assert.ok(!all.includes(bad), `로그에 ${bad} 없음`);
  assert.equal(s.logs[2].도구, '(모르는 도구)', '모르는 도구 이름은 받은 글 그대로 남기지 않음');
});

test('키는 응답에서 가린다(scrub)', () => {
  const t = scrub('a SERVERKEY1 b https://x/?OC=USERKEY2&type=JSON c USERKEY2', ['SERVERKEY1', 'USERKEY2']);
  assert.ok(!t.includes('SERVERKEY1') && !t.includes('USERKEY2'));
  assert.match(t, /OC=\*\*\*/);
});

test('write_amendment_hwpx 원격: 서버 디스크에 남기지 않고 한 번만 받는 주소, 받으면 사라짐, 만료', async () => {
  const s = await start({ fileTtlMs: 60_000 });
  const { sid } = await session(s.port);
  const outBefore = fs.existsSync(OUT_DIR) ? fs.readdirSync(OUT_DIR).sort() : [];
  const tmpBefore = fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('ra-mcp-')).sort();
  const r = await rpc(s.port, sid, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'write_amendment_hwpx', arguments: { ...AMEND, author: { dept: '시험운영과' } } } });
  const d = JSON.parse(toolText(r));
  assert.equal(d.결과, '한글 파일 2개를 만들었습니다.');
  assert.ok(!('폴더' in d), '서버 폴더를 알려 주지 않음');
  assert.match(d.받는_방법, /한 번만/);
  assert.equal(d.만든_파일.length, 2);
  for (const f of d.만든_파일) {
    assert.ok(!('경로' in f));
    assert.match(f.받는_주소, new RegExp(`^http://127\\.0\\.0\\.1:${s.port}/files/[A-Za-z0-9_-]{32}$`));
    assert.match(f.파일_이름, /\.hwpx$/);
  }
  assert.deepEqual(fs.existsSync(OUT_DIR) ? fs.readdirSync(OUT_DIR).sort() : [], outBefore, 'out/mcp에 아무것도 쓰지 않음');
  assert.deepEqual(fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith('ra-mcp-')).sort(), tmpBefore, '임시 폴더는 지움');

  const p = new URL(d.만든_파일[0].받는_주소).pathname;
  assert.equal((await req(s.port, 'HEAD', p)).status, 200, 'HEAD는 받기로 치지 않음');
  const got = await req(s.port, 'GET', p);
  assert.equal(got.status, 200);
  assert.equal(got.buf.subarray(0, 2).toString(), 'PK', 'hwpx(zip)');
  assert.match(got.headers['content-disposition'], /attachment; .*filename\*=UTF-8''/);
  assert.equal(got.headers['cache-control'], 'no-store');
  assert.equal((await req(s.port, 'GET', p)).status, 404, '한 번 받으면 사라짐');

  // 만료 — 시간이 지나면 받지 못하고 메모리에서도 지운다
  const files = new OnceFiles({ ttlMs: 1000, maxFile: 100, maxTotal: 250 });
  const t0 = Date.now();
  const a = files.put('a.hwpx', Buffer.alloc(50), t0);
  assert.equal(files.take(a.token, t0 + 1001), null, '1시간(여기서는 1초) 지나면 없음');
  assert.equal(files.total, 0);
  const b = files.put('b.hwpx', Buffer.alloc(100), t0);
  files.put('c.hwpx', Buffer.alloc(100), t0);
  files.put('d.hwpx', Buffer.alloc(100), t0);
  assert.ok(files.total <= 250, '전체 상한을 넘으면 오래된 것부터 비움');
  assert.equal(files.take(b.token, t0), null);
  assert.throws(() => files.put('big.hwpx', Buffer.alloc(101), t0), /너무 커서/);
  s.files.sweep(Date.now() + 61_000);
  assert.equal(s.files.map.size, 0, '남은 하나도 만료되면 지움');
});

test('원격에서는 author.json·.env·AI 저장 답을 열지 않고 서버 AI·인터넷을 부르지 않음', async () => {
  const s = await start();
  const { sid } = await session(s.port);
  const touched = [];
  const names = ['readFileSync', 'existsSync', 'statSync', 'openSync', 'accessSync'];
  const orig = Object.fromEntries(names.map((n) => [n, fs[n]]));
  for (const n of names) fs[n] = function (p, ...rest) { const t = String(p); if (/author\.json$|llm-replay|[\\/]\.cache[\\/]llm|[\\/]\.env$/.test(t)) touched.push(`${n} ${t}`); return orig[n].call(this, p, ...rest); };
  const ctx = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  fetched.length = 0;
  let texts = [];
  try {
    for (const [name, args] of [
      ['checkup_summary', { jurisdiction: '대전광역시', top: 1 }],
      ['make_amendment_text', AMEND],
      ['write_amendment_hwpx', AMEND],
      ['verify_citations', { text: '「지방자치법」 제28조에 따라 조례로 정한다.', jurisdiction: '대전광역시' }],
    ]) texts.push(toolText(await rpc(s.port, sid, { jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name, arguments: args } })));
  } finally {
    for (const n of names) fs[n] = orig[n];
    if (ctx !== undefined) process.env.NODE_TEST_CONTEXT = ctx;
  }
  assert.deepEqual(touched, [], '담당자 설정·.env·AI 저장 답을 열지 않음');
  assert.deepEqual(fetched, [], 'AI·인터넷 호출 없음');
  for (const t of texts) {
    assert.doesNotMatch(t, /담당\s*부서\s*:|"(?:dept|depts|department|담당부서|opinions?|의견|해제|released|author|작성자|who|jobId|newIds|phone|email)"\s*:/);
    assert.doesNotMatch(t, /[\\/]jobs[\\/]|out[\\/]stats|out[\\/]mcp|events\.jsonl|author\.json|\.env\b|OC=|sk-ant|should-not-be-used/);
  }
  // 원격 요청 안에서는 AI 연결부가 어떤 공급자도 만들지 않는다(서버 키가 있어도)
  await runRemote({ oc: null }, async () => {
    assert.throws(() => llmFromEnv(), /원격 MCP에서는 서버 AI를 쓰지 않습니다/);
    assert.throws(() => llmFrom({ provider: 'anthropic', apiKey: 'x' }), /원격 MCP/);
  });
});
after(() => fs.rmSync(process.env.MCP_OUT_DIR, { recursive: true, force: true }));

test('요청 묶음은 건수만큼 요청 제한에 센다', async () => {
  const s = await start({ perMinute: 10 });
  const { sid } = await session(s.port); // 1
  const pings = (n) => Array.from({ length: n }, (_, i) => ({ jsonrpc: '2.0', id: i + 1, method: 'ping' }));
  const ok = await rpc(s.port, sid, pings(6)); // 7
  assert.equal(ok.status, 200);
  assert.equal(JSON.parse(ok.text).length, 6);
  const over = await rpc(s.port, sid, pings(6));
  assert.equal(over.status, 429);
  assert.ok(Number(over.headers['retry-after']) > 0);
});
