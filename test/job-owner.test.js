// 같은 기관을 고른 다른 사람에게 내 작업이 보이지 않게(2026. 12. 9.) — 로그인 대신 브라우저마다 표(x-owner)
process.env.LAW_OFFLINE = '1';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const { ROOT } = await import('../src/config.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'job-owner-'));
let base, child, logs = '';
const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
before(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['src/server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', OPEN_BROWSER: '', LAW_OFFLINE: '1', LAW_OC: '', ELIS: '0', AI_MODE: 'off', ANTHROPIC_API_KEY: '', LLM_API_KEY: '', LLM_REPLAY: '', LLM_RECORD: '', JOBS_DIR: path.join(tmp, 'jobs'), LLM_CACHE_DIR: path.join(tmp, 'cache'), ORG_SETTINGS_FILE: path.join(tmp, 'org.json'), ADMIN_KEY: '' } });
  child.stdout.on('data', (d) => { logs += d; });
  child.stderr.on('data', (d) => { logs += d; });
  for (let i = 0; i < 100; i++) { try { await fetch(`${base}/api/status`); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error(`서버가 켜지지 않았습니다\n${logs}`);
});
after(async () => { child?.kill(); await new Promise((r) => (child ? child.once('exit', r) : r())); fs.rmSync(tmp, { recursive: true, force: true }); });

const A = 'a'.repeat(32), B = 'b'.repeat(32);
const H = (owner) => ({ 'content-type': 'application/json', 'x-home': encodeURIComponent('대전광역시 중구'), ...(owner ? { 'x-owner': owner } : {}) });
const call = async (method, p, owner, body) => { const r = await fetch(base + p, { method, headers: H(owner), ...(body ? { body: JSON.stringify(body) } : {}) }); return { code: r.status, body: await r.json() }; };

test('내가 만든 작업은 나만 보고 지운다 — 같은 기관의 다른 사람·표 없는 요청에는 없는 작업', async () => {
  const made = await call('POST', '/api/jobs', A, { type: 'delegation', example: true });
  assert.ok(made.body.id, JSON.stringify(made.body));
  const id = made.body.id;
  for (let i = 0; i < 200; i++) { const j = await call('GET', `/api/jobs/${id}`, A); if (j.body.status !== 'running') break; await new Promise((r) => setTimeout(r, 250)); }
  assert.ok((await call('GET', '/api/jobs', A)).body.some((j) => j.id === id));
  assert.ok(!(await call('GET', '/api/jobs', B)).body.some((j) => j.id === id));
  assert.ok(!(await call('GET', '/api/jobs', null)).body.some((j) => j.id === id));
  assert.equal((await call('GET', `/api/jobs/${id}`, B)).code, 404);
  assert.equal((await call('DELETE', `/api/jobs/${id}`, B)).code, 404);
  assert.equal((await call('DELETE', `/api/jobs/${id}`, A)).code, 200);
});

test('같은 요청을 두 사람이 동시에 보내면 각자 자기 작업을 받는다(한 사람이 두 번 누른 것만 하나로)', async () => {
  const body = { type: 'enact', params: { selfcheckAll: true } };
  const [a, a2, b] = await Promise.all([call('POST', '/api/jobs', A, body), call('POST', '/api/jobs', A, body), call('POST', '/api/jobs', B, body)]);
  assert.equal(a.body.id, a2.body.id, '같은 사람이 두 번 누른 것은 하나');
  assert.ok(b.body.id && b.body.id !== a.body.id, JSON.stringify([a.body, b.body]));
  assert.equal((await call('GET', `/api/jobs/${b.body.id}`, B)).code, 200, '받은 작업 번호는 내가 열 수 있다');
  assert.equal((await call('GET', `/api/jobs/${b.body.id}`, A)).code, 404);
  for (const [id, o] of [[a.body.id, A], [b.body.id, B]]) for (let i = 0; i < 400; i++) { if ((await call('GET', `/api/jobs/${id}`, o)).body.status !== 'running') break; await new Promise((r) => setTimeout(r, 250)); }
});

test('내 AI 키 글자가 결과 글과 겹쳐도 작업이 끝나고 서버가 살아 있다', async () => {
  const send = (key) => fetch(`${base}/api/jobs`, { method: 'POST', headers: { ...H(A), 'x-ai-key': key }, body: JSON.stringify({ type: 'delegation', example: true }) }).then((r) => r.json());
  const made = await send('"report":');
  assert.ok(made.id, JSON.stringify(made));
  let j;
  for (let i = 0; i < 200; i++) { j = await call('GET', `/api/jobs/${made.id}`, A); if (j.body.status !== 'running') break; await new Promise((r) => setTimeout(r, 250)); }
  assert.equal(j.body.status, 'done', JSON.stringify(j.body.error));
  assert.ok(j.body.result, '결과가 그대로 있다');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(child.exitCode, null, logs.slice(-500));
  assert.equal((await call('GET', '/api/status', A)).code, 200);
});
