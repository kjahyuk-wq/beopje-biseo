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
