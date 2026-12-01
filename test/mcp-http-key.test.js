// 원격 MCP의 법제처 키 — 운영자 키·사용자 키(?oc=, X-Law-Oc)를 쓰되 응답·로그에 내보내지 않고, 하루 조회 상한을 넘으면 저장본만
// 인터넷은 막는다(fetch가 실패하게, 오류 글에 키가 든 주소를 넣는다) — 키는 있는데 법제처에 닿지 못하는 서버와 같다
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
const SERVER_KEY = 'SERVERKEY-never-print-5150';
const USER_KEY = 'userkey-never-print-6260';
const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-http-key-'));
process.env.LAW_OFFLINE = '';
process.env.LAW_OC = SERVER_KEY;
process.env.LAW_CACHE_DIR = cache;
process.env.ELIS = '0';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const fetched = [];
globalThis.fetch = async (url) => { fetched.push(String(url)); throw new Error(`연결 실패(시험): ${String(url)}`); };

const { createRemoteServer } = await import('../src/mcp/http.js');

const servers = [];
after(() => { for (const s of servers) s.close(); fs.rmSync(cache, { recursive: true, force: true }); });
async function start(opts = {}) {
  const logs = [];
  const made = createRemoteServer({ log: (o) => logs.push(o), ...opts });
  await new Promise((r) => made.server.listen(0, '127.0.0.1', r));
  servers.push(made.server);
  return { ...made, logs, port: made.server.address().port };
}
function req(port, p, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(body));
    const r = http.request({ host: '127.0.0.1', port, method: 'POST', path: p, headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'content-length': data.length, ...headers } }, (res) => {
      let t = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { t += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: t }));
    });
    r.on('error', reject);
    r.end(data);
  });
}
const INIT = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } };
async function call(s, p, name, args, headers = {}) {
  const sid = (await req(s.port, p, INIT, headers)).headers['mcp-session-id'];
  return req(s.port, p, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } }, { 'mcp-session-id': sid, ...headers });
}
const NONE = { jurisdiction: '제주특별자치도', ordinance: '세상에 없는 이름 조례' };

test('운영자 키로 조회하고, 응답·로그 어디에도 키가 없음', async () => {
  const s = await start();
  fetched.length = 0;
  const r = await call(s, '/mcp', 'get_ordinance_text', NONE);
  assert.ok(fetched.some((u) => u.includes(`OC=${SERVER_KEY}`)), '서버 운영자 키를 씀');
  assert.ok(!r.text.includes(SERVER_KEY), '응답에 운영자 키 없음');
  assert.match(JSON.parse(JSON.parse(r.text).result.content[0].text).결과, /가져오지 못했습니다/);
  assert.ok(!JSON.stringify(s.logs).includes(SERVER_KEY));
});

test('사용자 키(?oc=, X-Law-Oc)를 넣으면 그 키로 조회하고, 그 키도 내보내지 않음', async () => {
  const s = await start();
  for (const [p, h] of [[`/mcp?oc=${USER_KEY}`, {}], ['/mcp', { 'x-law-oc': USER_KEY }]]) {
    fetched.length = 0;
    const r = await call(s, p, 'get_ordinance_text', NONE, h);
    assert.ok(fetched.length && fetched.every((u) => u.includes(`OC=${USER_KEY}`) && !u.includes(SERVER_KEY)), '사용자 키만 씀');
    assert.ok(!r.text.includes(USER_KEY) && !r.text.includes(SERVER_KEY));
  }
  assert.ok(!JSON.stringify(s.logs).includes(USER_KEY));
  const bad = await req(s.port, '/mcp?oc=' + encodeURIComponent('<script>'), INIT);
  assert.equal(bad.status, 400, '키 모양이 아니면 거부');
});

test('법제처 조회 하루 상한: 넘으면 저장본만 쓰고 알린다', async () => {
  const s = await start({ lawDailyMax: 1 });
  fetched.length = 0;
  const r1 = JSON.parse((await call(s, '/mcp', 'find_delegation_clauses', { law: '평생교육법', max_items: 2 })).text);
  assert.ok(fetched.length <= 1, `조회는 상한(1회)까지만: ${fetched.length}`);
  const d1 = JSON.parse(r1.result.content[0].text);
  assert.ok(d1.위임_조항.length >= 1, '저장본으로 답함');
  assert.match(r1.result.content.at(-1).text, /법제처 조회 상한\(1회\)에 닿아/);
  fetched.length = 0;
  const r2 = JSON.parse((await call(s, '/mcp', 'find_delegation_clauses', { law: '평생교육법', max_items: 2 })).text);
  assert.equal(fetched.length, 0, '상한을 넘은 뒤에는 법제처를 부르지 않음');
  assert.match(r2.result.content.at(-1).text, /상한/);
  // 사용자 키는 따로 센다
  fetched.length = 0;
  await call(s, `/mcp?oc=${USER_KEY}`, 'find_delegation_clauses', { law: '평생교육법', max_items: 2 });
  assert.equal(fetched.length, 1, '사용자 키는 그 키의 상한으로');
});
