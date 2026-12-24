// 보안성 검토 후보표의 작은 항목들(2026. 12. 24.) — 화면 보안 머리말, 내 AI 키 막기(BYOK=off), 작업 번호, 잠금 파일대로 설치, 짧은 운영자 암호 경고
// AI는 이 PC 안의 가짜 서버로만 부른다 — 바깥 네트워크·요금 없음. 법제처도 저장본
process.env.LAW_OFFLINE = '1';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { ROOT } from '../src/config.js';
import { weakAdminKey } from '../src/security.js';
import { pruneJobs } from '../src/keep.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'security-small-'));
const OLD_ID = 'a1b2c3d4e5'; // 예전 번호(5바이트)
const KEY = 'sk-test-PERSONAL-0123456789';
const seen = []; // 가짜 AI 서버가 받은 요청
const fake = http.createServer((req, res) => { seen.push(`${req.url} ${req.headers['x-api-key'] ?? req.headers.authorization ?? ''}`); req.resume(); res.writeHead(401, { 'content-type': 'application/json', connection: 'close' }); res.end('{"error":{"message":"no"}}'); });
const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const kids = [];
let shut, open; // shut: AI_MODE=off + BYOK=off, open: 기본

async function start(name, env) {
  const port = await freePort(), jobs = path.join(tmp, name, 'jobs'), settings = path.join(tmp, name, 'org-settings.json');
  fs.mkdirSync(path.join(jobs, OLD_ID, 'output'), { recursive: true });
  fs.writeFileSync(path.join(jobs, OLD_ID, 'job.json'), JSON.stringify({ id: OLD_ID, type: 'enact', title: '예전 작업', org: '대전광역시', owner: null, status: 'done', log: [], result: { files: [] }, started: Date.now() - 1000, finished: Date.now() }));
  fs.writeFileSync(path.join(jobs, OLD_ID, 'output', 'report.html'), '<!doctype html><p>예전 보고서</p>');
  const ai = `http://127.0.0.1:${fake.address().port}`;
  // 운영자가 화면에서 AI 모델까지 골라 둔 서버
  fs.writeFileSync(settings, JSON.stringify({ llm: { provider: 'openai', baseURL: `${ai}/v1`, model: 'm', apiKey: 'sk-test-ORG-SETTING' } }));
  const s = { base: `http://127.0.0.1:${port}`, jobs, ai, logs: '' };
  const child = spawn(process.execPath, ['src/server.js'], { cwd: ROOT, env: { ...process.env, NODE_TEST_CONTEXT: '', ACCESS_LOG: 'off', PORT: String(port), HOST: '127.0.0.1', OPEN_BROWSER: '', LAW_OFFLINE: '1', LAW_OC: '', ELIS: '0',
    ANTHROPIC_API_KEY: 'sk-test-SERVER-key', ANTHROPIC_BASE_URL: ai, LLM_PROVIDER: '', LLM_BASE_URL: `${ai}/v1`, LLM_REPLAY: '', LLM_RECORD: '', BYOK_BASE_URLS: `${ai}/v1`, AI_MODE: '', BYOK: '',
    JOBS_DIR: jobs, LLM_CACHE_DIR: path.join(tmp, name, 'cache'), ORG_SETTINGS_FILE: settings, ADMIN_KEY: '', ADMIN_OTP_SECRET: '', ADMIN_ALLOW_IPS: '', ...env } });
  kids.push(child);
  child.stdout.on('data', (d) => { s.logs += d; }); child.stderr.on('data', (d) => { s.logs += d; });
  for (let i = 0; i < 150; i++) { try { await fetch(`${s.base}/api/status`); return s; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error(`서버가 켜지지 않았습니다\n${s.logs}`);
}
before(async () => {
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  [shut, open] = await Promise.all([start('shut', { AI_MODE: 'off', BYOK: 'off', ADMIN_KEY: 'ab12!' }), start('open', { ADMIN_KEY: 'long-enough-key' })]);
});
after(async () => {
  await Promise.all(kids.map((c) => new Promise((r) => { c.once('exit', r); c.kill(); })));
  fake.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const H = { 'content-type': 'application/json', 'x-home': encodeURIComponent('대전광역시') };
const post = async (s, p, body, extra = {}) => { const r = await fetch(s.base + p, { method: 'POST', headers: { ...H, ...extra }, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json()) }; };
const get = (s, p) => fetch(s.base + p, { headers: H }).then((r) => r.json());
async function done(s, id) { for (let i = 0; i < 240; i++) { const j = await get(s, `/api/jobs/${id}`); if (j.status !== 'running') return j; await new Promise((r) => setTimeout(r, 250)); } throw new Error('작업이 끝나지 않음'); }

test('화면 보안 머리말: 화면ㆍ매뉴얼에는 CSP, 모든 응답에 Referrer-Policy, 304에도 붙는다', async () => {
  for (const p of ['/', '/notices.html?embed=1', '/opinions.html', '/manual/index.html']) {
    const r = await fetch(open.base + p);
    const csp = r.headers.get('content-security-policy');
    assert.match(csp, /default-src 'self'/, p);
    assert.match(csp, /frame-ancestors 'self'/);
    assert.ok(!/script-src|unsafe-eval|https?:|\*/.test(csp), '스크립트는 이 서버의 파일만(default-src)');
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
    const again = await fetch(open.base + p, { headers: { 'if-none-match': r.headers.get('etag') } });
    assert.equal(again.status, 304);
    assert.equal(again.headers.get('content-security-policy'), csp);
  }
  for (const p of ['/app.js', '/api/status', '/manual/manual.pdf', '/none.html']) {
    const r = await fetch(open.base + p); await r.arrayBuffer();
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer', p);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', p);
    assert.equal(r.headers.get('content-security-policy'), null, `${p}: 문서가 아닌 것에는 붙이지 않는다(PDF 보기가 막히지 않게)`);
  }
});

test('화면 파일에 인라인 스크립트와 on… 처리기가 없다 (CSP에 막혀 돌지 않는다)', () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(path.join(ROOT, 'public')).filter((x) => /\.(html|js)$/.test(x))) {
    const s = fs.readFileSync(f, 'utf8');
    if (f.endsWith('.html')) assert.ok(!/<script(?![^>]*\ssrc=)/i.test(s), `${f}: 인라인 스크립트`);
    assert.ok(!/<[a-z][^<>]*\son[a-z]+\s*=\s*["']/i.test(s), `${f}: on… 처리기`);
    assert.ok(!/(?:href|src)=["']javascript:/i.test(s), `${f}: javascript: 주소`);
  }
});

test('만든 보고서는 예전 그대로 떨어진 출처(CSP sandbox)로 연다. 예전 짧은 번호의 작업도 열린다', async () => {
  const r = await fetch(`${open.base}/jobs/${OLD_ID}/report.html`);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /예전 보고서/);
  assert.equal(r.headers.get('content-security-policy'), 'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-downloads');
  assert.equal((await get(open, `/api/jobs/${OLD_ID}`)).title, '예전 작업');
  assert.ok((await get(open, '/api/jobs')).some((j) => j.id === OLD_ID));
});

test('작업 번호: 무작위 16바이트이고 결과ㆍ지우기까지 된다', async () => {
  const { id } = await post(open, '/api/jobs', { type: 'enact', example: true, params: { inspect: true } });
  assert.match(id, /^[a-f0-9]{32}$/);
  const j = await done(open, id);
  assert.equal(j.status, 'done', j.error);
  assert.equal((await fetch(open.base + j.result.report)).status, 200);
  const del = await fetch(`${open.base}/api/jobs/${id}`, { method: 'DELETE', headers: H });
  assert.equal(del.status, 200);
  assert.ok(!fs.existsSync(path.join(open.jobs, id)));
});

test('보관 기간: 긴 번호와 짧은 번호 작업을 똑같이 지운다', () => {
  const dir = path.join(tmp, 'keep'), old = Date.now() - 200 * 24 * 3600e3;
  const jobs = new Map([OLD_ID, 'f'.repeat(32)].map((id) => { fs.mkdirSync(path.join(dir, id), { recursive: true }); return [id, { id, type: 'enact', status: 'done', started: old, finished: old }]; }));
  assert.equal(pruneJobs(jobs, dir, { days: 90, since: old }), 2);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('AI_MODE=off + BYOK=off: 어느 길로도 외부 AI를 부르지 않는다', async () => {
  const mine = { 'x-ai-key': KEY }, other = { 'x-ai-key': KEY, 'x-ai-provider': 'openai', 'x-ai-model': 'm', 'x-ai-base': `${shut.ai}/v1` };
  const st = await get(shut, '/api/status');
  assert.deepEqual([st.aiOff, st.byok.off, st.byok.bases], ['env', true, []]);
  seen.length = 0;
  const ord = (await get(shut, `/api/ordinances?q=${encodeURIComponent('인재개발원')}`))[0];
  for (const h of [mine, other]) {
    for (const body of [
      { type: 'enact', params: { name: '대전광역시 시험 조례', purpose: '시험한다' } },
      { type: 'amend', params: { ordinance: ord.mst, ordinanceName: ord.name, intent: '사용료를 올린다' } },
      { type: 'review', params: { amend: true }, files: [{ path: 'a.hwpx', data: 'AAAA' }] },
    ]) {
      const r = await post(shut, '/api/jobs', body, h);
      assert.equal(r.code, 400, JSON.stringify(r));
      assert.match(r.error, /AI를 쓰지 않/);
      assert.ok(!/내 AI 키/.test(r.error), '키를 넣으라고 하지 않는다');
    }
    const t = await post(shut, '/api/ai/test', {}, h);
    assert.equal(t.code, 403);
    assert.match(t.error, /받지 않습니다/);
    // 예시라고 적고 다른 내용을 보내도 저장된 답이 없어 멈춘다
    const demo = await done(shut, (await post(shut, '/api/jobs', { type: 'amend', params: { ordinance: ord.mst, ordinanceName: ord.name, intent: '사용료를 두 배로 올린다', demo: true } }, h)).id);
    assert.equal(demo.status, 'error');
    // 의견조회는 규칙으로만 끝난다
    const rv = await done(shut, (await post(shut, '/api/jobs', { type: 'review', params: { impact: false }, files: exampleReview() }, h)).id);
    assert.equal(rv.status, 'done', rv.error);
    assert.equal(rv.ai, null);
  }
  // 운영자 화면의 연결 시험도
  const { token } = await post(shut, '/api/admin/login', { key: 'ab12!', who: '시험' });
  assert.ok(token);
  const lt = await post(shut, '/api/admin/llm-test', { provider: 'openai', baseURL: `${shut.ai}/v1`, model: 'm', apiKey: 'sk-test-ADMIN' }, { 'x-admin-token': token });
  assert.equal(lt.off, true);
  assert.deepEqual(seen, [], '가짜 AI 서버는 한 번도 불리지 않았다');
  assert.match(shut.logs, /내 AI 키: 받지 않음/);
});
function exampleReview() {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const f = walk(path.join(ROOT, 'examples')).find((x) => /의안원문.*\.hwpx$/.test(x.normalize('NFC')));
  assert.ok(f, '의안원문 예시가 있어야 한다');
  return [{ path: 'bill.hwpx', data: fs.readFileSync(f).toString('base64') }];
}

test('BYOK를 적지 않으면 지금까지처럼 내 AI 키를 받는다 (위 시험의 가짜 서버가 제대로 받는지도 확인)', async () => {
  assert.equal((await get(open, '/api/status')).byok.off, false);
  seen.length = 0;
  const r = await post(open, '/api/ai/test', {}, { 'x-ai-key': KEY });
  assert.equal(r.code, 200);
  assert.ok(seen.length && seen.every((x) => x.includes(KEY)), seen.join('\n'));
});

test('짧은 운영자 암호: 켤 때 콘솔에 경고하고 켜지기는 한다. 암호 값은 적지 않는다', () => {
  assert.match(shut.logs, /운영자 암호\(\.env ADMIN_KEY\)가 8자보다 짧습니다/);
  assert.ok(!shut.logs.includes('ab12!'));
  assert.ok(!/8자보다 짧습니다/.test(open.logs));
  assert.equal(weakAdminKey(''), null);
  assert.equal(weakAdminKey('12345678'), null);
  assert.ok(weakAdminKey('1234567'));
});

test('PC 설치: 잠금 파일대로 설치하고, 윈도우 배치는 CRLFㆍUTF-8(BOM 없음) 그대로다', () => {
  for (const f of ['start.bat', 'start.command', 'start-server.bat', 'start-server.command']) { const t = fs.readFileSync(path.join(ROOT, f), 'utf8'); assert.ok(!t.includes('npm install') || t.indexOf('npm ci --omit=dev') < t.indexOf('npm install'), f); } // 잠금 파일대로가 먼저
  assert.match(fs.readFileSync(path.join(ROOT, 'start.bat'), 'utf8'), /if not exist node_modules\\@anthropic-ai\\sdk\\package\.json \([\s\S]*call npm ci --omit=dev /);
  for (const f of ['start.bat', 'start-server.bat']) {
    const b = fs.readFileSync(path.join(ROOT, f));
    assert.equal(b.subarray(0, 9).toString('latin1'), '@echo off');
    assert.ok(!/[^\r]\n/.test(b.toString('utf8')), `${f}: 줄바꿈`);
  }
});

test('PC 설치(맥ㆍ리눅스): 부품이 없을 때만 설치하고, 실패하면 할 일을 알리고 계속 켠다', { skip: process.platform === 'win32' }, () => {
  const dir = path.join(tmp, 'pc'), bin = path.join(tmp, 'bin');
  fs.mkdirSync(dir); fs.mkdirSync(bin);
  fs.copyFileSync(path.join(ROOT, 'start.command'), path.join(dir, 'start.command'));
  fs.writeFileSync(path.join(dir, '.env'), '');
  fs.writeFileSync(path.join(bin, 'npm'), '#!/bin/bash\necho "npm $*"\n[ "$1" = ci ] && exit 1\n[ "$1" = install ] && [ -z "$OK2" ] && exit 1\nexit 0\n', { mode: 0o755 });
  const run = (extra = {}) => spawnSync('bash', [path.join(dir, 'start.command')], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, ...extra } }).stdout;
  const first = run();
  assert.match(first, /npm ci --omit=dev/);
  assert.match(first, /부품 설치에 실패했습니다[\s\S]*node_modules 폴더를 지운 뒤[\s\S]*npm start/);
  const second = run({ OK2: '1' });
  assert.match(second, /npm ci[\s\S]*npm install --omit=dev/, '잠금 파일대로 못 하면 한 번 더');
  assert.ok(!/설치에 실패/.test(second));
  fs.mkdirSync(path.join(dir, 'node_modules', '@anthropic-ai', 'sdk'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'node_modules', '@anthropic-ai', 'sdk', 'package.json'), '{}');
  assert.ok(!/npm ci/.test(run()), '이미 설치되어 있으면 다시 설치하지 않는다');
});

test('큰 파일을 받는 중인 작업이 셋이면 다음 큰 요청은 받지 않고 알린다', async () => {
  const u = new URL(open.base), body = Buffer.from(JSON.stringify({ type: 'enact', params: {}, pad: 'x'.repeat(2 * 1024 * 1024) }));
  const hold = () => new Promise((ok, no) => {
    const r = http.request({ host: u.hostname, port: u.port, path: '/api/jobs', method: 'POST', headers: { ...H, 'content-length': body.length } }, (res) => { let t = ''; res.on('data', (d) => { t += d; }).on('end', () => r.done(JSON.parse(t))); });
    r.on('error', no); const answer = new Promise((d) => { r.done = d; });
    r.write(body.subarray(0, 1000), () => ok({ finish: () => { r.end(body.subarray(1000)); return answer; } }));
  });
  const three = await Promise.all([hold(), hold(), hold()]);
  await new Promise((r) => setTimeout(r, 300));
  const fourth = await (await hold()).finish();
  assert.match(fourth.error, /파일을 받는 작업이 많습니다/);
  for (const x of await Promise.all(three.map((h) => h.finish()))) assert.match(x.error, /제명과 제정 목적/); // 받던 것은 그대로 처리
  assert.match((await (await hold()).finish()).error, /제명과 제정 목적/); // 자리가 나면 다시 받는다
});

test('실패한 작업의 올린 파일은 지우고 기록은 남긴다', async () => {
  const r = await post(open, '/api/jobs', { type: 'enact', params: { inspect: true }, files: [{ path: '깨진 초안.hwpx', data: Buffer.from('not a zip').toString('base64') }] });
  assert.ok(r.id, JSON.stringify(r));
  assert.equal((await done(open, r.id)).status, 'error');
  await new Promise((x) => setTimeout(x, 100));
  assert.ok(!fs.existsSync(path.join(open.jobs, r.id, 'input')));
  assert.ok(fs.existsSync(path.join(open.jobs, r.id, 'job.json')));
});
