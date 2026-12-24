// 독립 검토(2026. 11. 27.) 고친 것 — 서버를 실제로 켜서 본다. AI는 이 PC 안의 가짜 OpenAI 호환 서버로만 부른다(바깥 호출 없음)
//   · 내 AI 키는 AI를 부르는 작업을 시작할 때만 실어 보낸다(화면 규칙 = 서버 규칙)
//   · 결과 보고서(HTML)는 떨어진 출처(CSP sandbox)로 준다 — 새 창으로 열어도 이 화면의 저장소를 읽지 못한다
//   · 운영자 ‘서버 AI 끄기’ 켜고 끄기, 꺼 둔 동안에는 ‘연결 시험’도 서버 키를 부르지 않는다
process.env.LAW_OFFLINE = '1';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const { ROOT } = await import('../src/config.js');
const { jobNeedsAi, wantsAiKey } = await import('../public/needs-ai.js');

test('내 AI 키를 실을 요청 — AI를 부르는 작업을 시작할 때만', () => {
  const post = (body) => ({ method: 'POST', body: JSON.stringify(body) });
  // AI를 부르는 것: 개정안·제정안 초안, 의견조회(검토의견 또는 조례마다 고칠지 판단)
  assert.equal(wantsAiKey('/api/jobs', post({ type: 'amend', params: { ordinance: '1', intent: '올린다' } })), true);
  assert.equal(wantsAiKey('/api/jobs', post({ type: 'enact', params: { name: '○○ 조례', purpose: '시험' } })), true);
  assert.equal(wantsAiKey('/api/jobs', post({ type: 'review', params: {} })), true);
  assert.equal(wantsAiKey('/api/jobs', post({ type: 'review', params: { opinion: false, amend: true } })), true);
  // AI를 부르지 않는 것: 건강검진·위임사항·정비안, 초안 검사·자가진단, 수정 지시를 직접 준 개정, AI 선택을 모두 끈 의견조회
  for (const b of [{ type: 'checkup', params: {} }, { type: 'delegation', params: {} }, { type: 'fix', params: { from: 'ab12' } },
    { type: 'enact', params: { inspect: true } }, { type: 'enact', params: { selfcheckAll: true } },
    { type: 'amend', params: { ordinance: '1', edits: [{ op: 'replace' }] } }, { type: 'review', params: { opinion: false } }, { type: 'checkup' }]) {
    assert.equal(wantsAiKey('/api/jobs', post(b)), false, JSON.stringify(b));
  }
  // 작업 시작이 아닌 요청, 읽지 못한 본문
  assert.equal(wantsAiKey('/api/jobs', { method: 'GET' }), false);
  assert.equal(wantsAiKey('/api/jobs/abc', { method: 'DELETE' }), false);
  assert.equal(wantsAiKey('/api/status', post({ type: 'amend', params: {} })), false);
  assert.equal(wantsAiKey('/api/jobs', { method: 'POST', body: '{깨진' }), false);
  assert.equal(wantsAiKey('/api/jobs', { method: 'post', body: JSON.stringify({ type: 'amend', params: {} }) }), true);
  // 화면과 서버가 같은 함수를 쓴다
  const server = fs.readFileSync(path.join(ROOT, 'src/server.js'), 'utf8'), app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.match(server, /import \{ jobNeedsAi \} from '\.\.\/public\/needs-ai\.js'/);
  assert.match(app, /import \{ wantsAiKey \} from '\.\/needs-ai\.js'/);
  assert.match(app, /aiMine\(\) && wantsAiKey\(url, opts\)/);
  assert.equal(jobNeedsAi('amend', undefined), true);
});

// ── 서버 ──
const ADMIN = 'operator-test-password';
const SERVER_KEY = 'sk-test-SERVER-key-for-connection-test';
let calls = 0;
const fake = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    calls++;
    const b = JSON.parse(body || '{}');
    res.writeHead(200, { 'content-type': 'application/json', connection: 'close' });
    res.end(JSON.stringify({ model: b.model, choices: [{ finish_reason: 'stop', message: { content: '{"ok":"네"}' } }] }));
  });
});
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'review-1127-'));
const JOBS = path.join(tmp, 'jobs');
let base, fakeBase, child, logs = '';
const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });

before(async () => {
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  fakeBase = `http://127.0.0.1:${fake.address().port}/v1`;
  // 결과 파일 — 보고서(HTML)와 내려받는 파일
  const out = path.join(JOBS, 'ab12cd34', 'output');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'report.html'), '<!doctype html><title>보고서</title><script>document.title = "x"</script>');
  fs.writeFileSync(path.join(out, '개정안.hwpx'), 'PK');
  fs.writeFileSync(path.join(out, '검진.pdf'), '%PDF-1.4');
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['src/server.js'], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), HOST: '127.0.0.1', OPEN_BROWSER: '', LAW_OFFLINE: '1', LAW_OC: '', ELIS: '0',
      AI_MODE: '', ANTHROPIC_API_KEY: '', LLM_PROVIDER: '', LLM_REPLAY: '', LLM_RECORD: '',
      JOBS_DIR: JOBS, LLM_CACHE_DIR: path.join(tmp, 'cache'), ORG_SETTINGS_FILE: path.join(tmp, 'org-settings.json'), ADMIN_KEY: ADMIN,
    },
  });
  child.stdout.on('data', (d) => { logs += d; });
  child.stderr.on('data', (d) => { logs += d; });
  for (let i = 0; i < 100; i++) { try { await fetch(`${base}/api/status`); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error(`서버가 켜지지 않았습니다\n${logs}`);
});
after(async () => {
  child?.kill();
  await new Promise((r) => (child ? child.once('exit', r) : r()));
  fake.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const H = { 'content-type': 'application/json', 'x-home': encodeURIComponent('대전광역시') };
const get = (p) => fetch(base + p, { headers: H }).then((r) => r.json());
const post = async (p, body, extra = {}) => { const r = await fetch(base + p, { method: 'POST', headers: { ...H, ...extra }, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json()) }; };
const SANDBOX = 'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads';

test('결과 보고서(HTML)는 떨어진 출처(CSP sandbox)로 — 한글·PDF 파일에는 붙이지 않고 앱 화면은 떨어뜨리지 않는다', async () => {
  const report = await fetch(`${base}/jobs/ab12cd34/report.html`);
  assert.equal(report.status, 200);
  assert.equal(report.headers.get('content-security-policy'), SANDBOX);
  assert.ok(!/allow-same-origin/.test(report.headers.get('content-security-policy')), '같은 출처를 허용하면 저장소를 읽을 수 있다');
  assert.match(await report.text(), /보고서/);
  const hwpx = await fetch(`${base}/jobs/ab12cd34/${encodeURIComponent('개정안.hwpx')}`);
  assert.equal(hwpx.headers.get('content-security-policy'), null);
  assert.match(hwpx.headers.get('content-disposition'), /^attachment/);
  assert.equal((await fetch(`${base}/jobs/ab12cd34/${encodeURIComponent('검진.pdf')}`)).headers.get('content-security-policy'), null);
  // 앱 화면·화면 스크립트는 그대로(같은 출처) — 화면에는 2026. 12. 24.부터 화면용 CSP가 붙지만 떨어진 출처(sandbox)는 아니다
  const app = await fetch(`${base}/`);
  assert.doesNotMatch(app.headers.get('content-security-policy'), /sandbox/);
  const mod = await fetch(`${base}/needs-ai.js`);
  assert.equal(mod.status, 200);
  assert.match(mod.headers.get('content-type'), /javascript/);
  // 한꺼번에 검진한 지자체의 보고서(/stats/report/…) — 결과가 있으면 같은 머리로 준다
  const stats = await fetch(`${base}/api/stats`).then((r) => r.json());
  const org = stats.orgs?.[0]?.org;
  assert.ok(org, '묶음 저장본에 전국 현황 결과가 있다');
  const st = await fetch(`${base}/stats/report/${encodeURIComponent(org)}`);
  assert.equal(st.status, 200);
  assert.match(st.headers.get('content-type'), /text\/html/);
  assert.equal(st.headers.get('content-security-policy'), SANDBOX);
});

test('운영자 ‘서버 AI 끄기’ — 켜고 끄기, 꺼 둔 동안 ‘연결 시험’은 서버 키를 부르지 않는다', async () => {
  const llm = { provider: 'openai', model: 'fake-model', baseURL: fakeBase, apiKey: SERVER_KEY };
  // 암호 없이는 못 바꾼다
  assert.equal((await post('/api/admin/ai-mode', { off: true })).code, 401);
  assert.equal((await get('/api/status')).aiOff, null);
  const ses = await post('/api/admin/login', { key: ADMIN, who: '시험 운영자' });
  assert.equal(ses.role, 'operator');
  const T = { 'x-admin-token': ses.token };
  // 켜져 있을 때: 연결 시험이 (가짜) AI 서버를 한 번 부른다
  const on = await post('/api/admin/llm-test', llm, T);
  assert.equal(on.ok, true, on.error);
  assert.equal(calls, 1);
  // 끈다 — 상태·기관 설정에 보이고 수정 기록이 남는다
  const off = await post('/api/admin/ai-mode', { off: true }, T);
  assert.deepEqual([off.code, off.ok, off.aiOff], [200, true, 'setting']);
  assert.equal((await get('/api/status')).aiOff, 'setting');
  assert.equal((await get('/api/admin')).aiOff, 'setting');
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'org-settings.json'), 'utf8')).aiOff, true);
  // 꺼 둔 동안: 연결 시험은 부르지 않고 까닭을 알린다. AI 작업도 내 키 없이는 받지 않는다
  const blocked = await post('/api/admin/llm-test', llm, T);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.off, true);
  assert.match(blocked.error, /서버 AI를 꺼 두어 연결 시험을 하지 않았습니다/);
  assert.equal(calls, 1, '꺼 둔 동안 서버 키로 AI를 불렀다');
  assert.match((await post('/api/jobs', { type: 'enact', params: { name: '대전광역시 시험 조례', purpose: '시험한다' } })).error, /AI를 꺼 두었습니다/);
  // 모델 설정 저장은 꺼 둔 동안에도 된다(부르지 않음)
  assert.equal((await post('/api/admin/llm', llm, T)).ok, true);
  assert.equal(calls, 1);
  // 다시 켠다
  const back = await post('/api/admin/ai-mode', { off: false }, T);
  assert.deepEqual([back.ok, back.aiOff], [true, null]);
  assert.equal((await get('/api/status')).aiOff, null);
  assert.equal((await post('/api/admin/llm-test', llm, T)).ok, true);
  assert.equal(calls, 2);
  for (const text of [logs, JSON.stringify(await get('/api/admin')), JSON.stringify(await get('/api/status'))]) assert.ok(!text.includes(SERVER_KEY), '서버 키가 드러났다');
});
