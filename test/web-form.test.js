// 웹 서버 입력·잠금·지우기 (2026. 12. 22. 점검에서 찾은 것)
process.env.LAW_OFFLINE = '1';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { clientIp } from '../src/security.js';
const { ROOT } = await import('../src/config.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'web-form-'));
let base, child, logs = '';
before(async () => {
  const port = await new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['src/server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', OPEN_BROWSER: '', LAW_OFFLINE: '1', LAW_OC: '', ELIS: '0', AI_MODE: 'off', JURISDICTION: '', ADMIN_KEY: 'right-key-1', JOBS_DIR: path.join(tmp, 'jobs'), ORG_SETTINGS_FILE: path.join(tmp, 'org.json'), STATS_HISTORY_DIR: path.join(tmp, 'hist'), OPINIONS_DIR: path.join(tmp, 'op'), LAW_WATCH_DIR: path.join(tmp, 'lw'), MANDATORY_DIR: path.join(tmp, 'mand'), LLM_CACHE_DIR: path.join(tmp, 'cache') }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', (d) => { logs += d; }); child.stderr.on('data', (d) => { logs += d; });
  for (let i = 0; i < 100; i++) { try { await fetch(`${base}/api/status`); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error(`서버가 켜지지 않았습니다\n${logs}`);
});
after(async () => { child?.kill(); await new Promise((r) => (child ? child.once('exit', r) : r())); fs.rmSync(tmp, { recursive: true, force: true }); });
const call = async (method, p, body, h = {}) => { const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', 'x-owner': 'a'.repeat(32), ...h }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }); return { code: r.status, body: await r.json() }; };

test('틀린 꼴의 작업 요청은 우리말로 돌려보내고 작업을 만들지 않는다', async () => {
  const f = (p) => ({ path: p, data: 'QQ==' });
  for (const [b, re] of [
    [{ type: 'enact', params: { name: 5, purpose: 'x' } }, /형식/], [{ type: 'delegation', files: 'x.xlsx' }, /형식/], [{ type: 'review', files: [null] }, /형식/], [{ type: 'review', files: { length: 1 } }, /형식/],
    [{ type: 'enact', params: { name: '가', purpose: '나', laws: ['a', 1] } }, /형식/], [{ type: 'amend', params: { ordinance: '1', edits: 'zzz' } }, /형식/],
    [{ type: 'review', files: [f(`${'긴'.repeat(90)}.hwpx`)] }, /너무 깁니다/], [{ type: 'review', files: [f('a.hwpx'), f('a.hwpx/b.hwpx')] }, /같은 이름/], [{ type: 'review', files: [f('x\u0000y.hwpx')] }, /쓸 수 없는 글자/],
  ]) { const r = await call('POST', '/api/jobs', b); assert.equal(r.code, 400, JSON.stringify(b)); assert.match(r.body.error, re); }
  assert.deepEqual((await call('GET', '/api/jobs')).body, []);
  assert.equal((await call('GET', '/api/sigungu?sido=__proto__')).code, 400);
});

test('중계 서버 뒤에서도 틀린 횟수는 접속한 곳마다 센다, 빈 기본값은 저장하지 않는다', async () => {
  const login = (key, ip) => call('POST', '/api/admin/login', { key, who: '총괄' }, { 'x-forwarded-for': ip });
  for (let i = 0; i < 5; i++) await login('wrong', '10.0.1.1');
  assert.match((await login('right-key-1', '10.0.1.1')).body.error, /잠겼습니다/);
  const ok = await login('right-key-1', '10.9.9.9');
  assert.equal(ok.code, 200, JSON.stringify(ok.body));
  for (const b of [[], {}]) assert.equal((await call('POST', '/api/admin/basics', b, { 'x-admin-token': ok.body.token })).code, 400);
  const req = (h, a = '127.0.0.1') => ({ socket: { remoteAddress: a }, headers: h });
  assert.equal(clientIp(req({ 'x-forwarded-for': '1.1.1.1, 10.0.0.5' })), '10.0.0.5');
  assert.equal(clientIp(req({ 'x-forwarded-for': '1.1.1.1' }, '10.0.0.7')), '10.0.0.7', '중계 서버가 아닌 곳이 적은 머리말은 믿지 않는다');
});

test('건강검진과 정비안: 만드는 동안 서버가 대답하고, 검진은 돌린 사람만 지운다', { timeout: 170_000 }, async () => {
  const H = { 'x-home': encodeURIComponent('대전광역시') }, other = { ...H, 'x-owner': 'b'.repeat(32) };
  const wait = async (id) => { for (;;) { const j = (await call('GET', `/api/jobs/${id}`, undefined, H)).body; if (j.status !== 'running') return j; await new Promise((r) => setTimeout(r, 200)); } };
  const made = (await call('POST', '/api/jobs', { type: 'checkup' }, H)).body;
  const ck = await wait(made.id);
  if (ck.status !== 'done') return assert.match(ck.error, /저장본|인증키|LAW_OC/); // 저장본 없는 곳에서는 검진 자체가 안 된다
  assert.equal((await call('DELETE', `/api/jobs/${made.id}`, undefined, other)).code, 403);
  const fx = (await call('POST', '/api/jobs', { type: 'fix', params: { from: made.id } }, H)).body;
  const done = await wait(fx.id);
  assert.equal(done.status, 'done', done.error);
  assert.ok(done.result.files.length > 0);
  assert.equal((await call('DELETE', `/api/jobs/${made.id}`, undefined, H)).code, 200);
});
