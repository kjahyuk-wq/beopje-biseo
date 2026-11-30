// 서버 AI 끄기(AI_MODE=off)와 내 AI 키 — 서버를 실제로 켜서 본다.
//   · 서버 AI를 끈 서버는 서버 키가 있어도 쓰지 않고, 내 키 없이 온 AI 작업을 받지 않는다(예시와 규칙 기능은 됨)
//   · 내 키로 시작한 작업은 그 키로 AI를 부르고, 키 글자는 작업 폴더·작업 응답·서버 로그 어디에도 남지 않는다
// AI는 이 PC 안의 가짜 OpenAI 호환 서버(저장된 AI 답을 돌려줌)로만 부른다 — 바깥 네트워크·요금 없음. 법제처도 저장본.
process.env.LAW_OFFLINE = '1';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';

const { ROOT } = await import('../src/config.js');
const { replayKey, REPLAY_FILE } = await import('../src/llm/replay.js');
const { readPersonalAi, redactor, plainAiError, personalProvider, aiOffBy } = await import('../src/llm/personal.js');
const { llmFromEnv } = await import('../src/llm/index.js');
const { runWithAi, currentAi } = await import('../src/context.js');
const { usage } = await import('../src/admin.js');

const KEY = 'sk-test-PERSONAL-key-0123456789abcdef'; // 가짜 키 — 이 글자가 어디에도 남으면 안 된다
const WRONG = 'sk-test-WRONG-key-zzzzzzzzzzzzzzzz';
const SERVER_KEY = 'sk-test-SERVER-key-must-never-be-used';
const saved = JSON.parse(zlib.gunzipSync(fs.readFileSync(REPLAY_FILE)).toString('utf8'));
const EXAMPLE = { name: '대전광역시인재개발원 시설사용료 징수조례', intent: '별표 1의 대강당과 소강당 사용료를 각각 2만5천원으로 올린다' };

// 가짜 AI 서버: 맞는 키면 저장된 답을 OpenAI 꼴로, 틀린 키면 받은 키를 오류 글에 되돌려 보낸다(실제 서버가 그러는 경우 흉내)
const seen = [];
const fake = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json', connection: 'close' }); res.end(JSON.stringify(obj)); };
    const auth = req.headers.authorization ?? '';
    seen.push(auth);
    if (auth !== `Bearer ${KEY}`) return send(auth.includes('WRONG') ? 401 : 500, { error: { message: `Incorrect API key provided: ${auth.slice(7)}` } });
    const b = JSON.parse(body);
    const name = b.response_format?.json_schema?.name, schema = b.response_format?.json_schema?.schema;
    if (name === 'connection_test') return send(200, { model: b.model, choices: [{ finish_reason: 'stop', message: { content: '{"ok":"네"}' } }] });
    const hit = saved.data[replayKey({ system: b.messages[0].content, user: b.messages[1].content, schema, name })];
    if (!hit) return send(500, { error: { message: 'no saved answer' } });
    send(200, { model: b.model, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(hit.data) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  });
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-off-byok-'));
const JOBS = path.join(tmp, 'jobs');
let base, fakeBase, child, logs = '';
const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });

before(async () => {
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  fakeBase = `http://127.0.0.1:${fake.address().port}/v1`;
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['src/server.js'], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), HOST: '127.0.0.1', OPEN_BROWSER: '', LAW_OFFLINE: '1', LAW_OC: '', ELIS: '0',
      AI_MODE: 'off', ANTHROPIC_API_KEY: SERVER_KEY, LLM_PROVIDER: '', LLM_REPLAY: '', LLM_RECORD: '', BYOK_BASE_URLS: fakeBase,
      JOBS_DIR: JOBS, LLM_CACHE_DIR: path.join(tmp, 'cache'), ORG_SETTINGS_FILE: path.join(tmp, 'org-settings.json'), ADMIN_KEY: '',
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
const mine = (key = KEY) => ({ 'x-ai-key': key, 'x-ai-provider': 'openai', 'x-ai-model': 'fake-model', 'x-ai-base': fakeBase });
const get = (p) => fetch(base + p, { headers: H }).then((r) => r.json());
const post = async (p, body, extra = {}) => { const r = await fetch(base + p, { method: 'POST', headers: { ...H, ...extra }, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json()) }; };
async function done(id) { for (let i = 0; i < 240; i++) { const j = await get(`/api/jobs/${id}`); if (j.status !== 'running') return j; await new Promise((r) => setTimeout(r, 250)); } throw new Error('작업이 끝나지 않음'); }
let ordinance;
const amend = async (intent, extra = {}) => {
  ordinance ??= (await get(`/api/ordinances?q=${encodeURIComponent('인재개발원')}`)).find((o) => o.name === EXAMPLE.name);
  return { type: 'amend', params: { ordinance: ordinance.mst, ordinanceName: ordinance.name, intent, ...extra }, files: [] };
};
const walk = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])) : []);
const filesWith = (dir, text) => walk(dir).filter((f) => fs.readFileSync(f).includes(text)).map((f) => path.relative(tmp, f));

test('서버 AI 끄기: 상태에 꺼짐이 보이고, 서버 키가 있어도 저장된 AI 답만 쓴다', async () => {
  const s = await get('/api/status');
  assert.equal(s.aiOff, 'env');
  assert.equal(s.llm.provider, 'replay');
  assert.deepEqual(s.byok.bases, [fakeBase]);
  assert.match(logs, /서버 AI 꺼짐/);
});

test('서버 AI 끄기 + 내 키 없음: AI가 필요한 작업은 받지 않고 작업 폴더도 남기지 않는다', async () => {
  const a = await post('/api/jobs', await amend('제3조의 사용료를 올린다'));
  assert.equal(a.code, 400);
  assert.match(a.error, /AI를 꺼 두었습니다.*내 AI 키/);
  const e = await post('/api/jobs', { type: 'enact', params: { name: '대전광역시 시험 조례', purpose: '시험한다' } });
  assert.match(e.error, /AI를 꺼 두었습니다/);
  const r = await post('/api/jobs', { type: 'review', params: { amend: true }, files: [{ path: 'a.hwpx', data: 'AAAA' }] });
  assert.match(r.error, /조례마다 고칠지 판단/);
  assert.deepEqual(await get('/api/jobs'), []);
  assert.deepEqual(walk(JOBS), []);
});

test('서버 AI 끄기 + 내 키 없음: 예시(저장된 AI 답)와 규칙 기능은 그대로 된다', async () => {
  const ex = await done((await post('/api/jobs', await amend(EXAMPLE.intent, { demo: true }))).id);
  assert.equal(ex.status, 'done', ex.error);
  assert.equal(ex.ai, 'saved');
  assert.equal(ex.result.files.length, 2);
  // 예시라고 표시만 하고 다른 내용을 보내도 저장된 답이 없어 멈춘다 — 서버 키로 넘어가지 않는다
  const fakeDemo = await done((await post('/api/jobs', await amend('제3조의 사용료를 두 배로 올린다', { demo: true }))).id);
  assert.equal(fakeDemo.status, 'error');
  assert.match(fakeDemo.error, /저장된 AI 답이 없어/);
  // 규칙 기능: 초안 검사 예시, 의견조회(AI 선택지 끔)는 AI 없이
  const inspect = await done((await post('/api/jobs', { type: 'enact', example: true, params: { inspect: true } })).id);
  assert.equal(inspect.status, 'done', inspect.error);
  assert.equal(inspect.ai, null);
  const review = await done((await post('/api/jobs', { type: 'review', example: true, params: { impact: true, opinion: false, amend: false } })).id);
  assert.equal(review.status, 'done', review.error);
  assert.equal(review.ai, null);
  assert.equal(review.result.bills[0].ordinances, 7);
  assert.equal(seen.length, 0, '가짜 AI 서버는 한 번도 불리지 않았다');
  assert.ok(!logs.includes(SERVER_KEY));
});

test('내 키 연결 확인: 맞는 키는 연결됨, 틀린 키·허락 안 된 주소는 쉬운 말로 — 키 글자는 돌려주지 않는다', async () => {
  const ok = await post('/api/ai/test', {}, mine());
  assert.equal(ok.ok, true);
  assert.equal(ok.model, 'fake-model');
  const bad = await post('/api/ai/test', {}, mine(WRONG));
  assert.equal(bad.ok, false);
  assert.match(bad.error, /키가 올바르지 않습니다/);
  assert.ok(!JSON.stringify(bad).includes(WRONG));
  const ssrf = await post('/api/ai/test', {}, { ...mine(), 'x-ai-base': 'http://127.0.0.1:9/v1' });
  assert.equal(ssrf.code, 400);
  assert.match(ssrf.error, /허락하지 않은 AI 서버 주소/);
  assert.equal((await post('/api/ai/test', {})).code, 400);
});

test('내 키로 시작한 작업: 그 키로 AI를 부르고, 키 글자는 작업 폴더·작업 응답·서버 로그 어디에도 없다', async () => {
  const n = seen.length;
  const started = await post('/api/jobs', await amend(EXAMPLE.intent), mine());
  const j = await done(started.id);
  assert.equal(j.status, 'done', j.error);
  assert.equal(j.ai, 'mine');
  assert.equal(j.result.files.length, 2);
  assert.ok(seen.slice(n).length >= 1 && seen.slice(n).every((a) => a === `Bearer ${KEY}`), '가짜 AI 서버가 내 키로 불렸다');
  // 틀린 키: 가짜 서버가 오류 글에 키를 되돌려 보내도 작업 기록에는 쉬운 말만
  const w = await done((await post('/api/jobs', await amend('별표 1의 대강당 사용료를 3만원으로 올린다'), mine(WRONG))).id);
  assert.equal(w.status, 'error');
  assert.match(w.error, /키가 올바르지 않습니다/);
  // 작업 폴더(job.json·입력·결과 파일)와 AI 답 캐시
  assert.ok(fs.existsSync(path.join(JOBS, started.id, 'job.json')));
  for (const k of [KEY, WRONG, SERVER_KEY]) assert.deepEqual(filesWith(tmp, k), [], '키가 파일에 남았다');
  // 응답: 작업 목록·작업 하나·상태·기관 설정
  const api = JSON.stringify([started, j, w, await get('/api/jobs'), await get(`/api/jobs/${started.id}`), await get('/api/status'), await get('/api/admin')]);
  for (const k of [KEY, WRONG, SERVER_KEY]) assert.ok(!api.includes(k), '키가 응답에 들어 있다');
  for (const k of [KEY, WRONG, SERVER_KEY]) assert.ok(!logs.includes(k), '키가 서버 로그에 찍혔다');
  // 작업 기록에는 무엇으로 썼는지만
  assert.equal((await get('/api/jobs')).find((x) => x.id === started.id).ai, 'mine');
  assert.equal(JSON.parse(fs.readFileSync(path.join(JOBS, started.id, 'job.json'), 'utf8')).ai, 'mine');
});

test('내 키 읽기: 꼴 검사 — 키 없음은 오류가 아니고, 이상한 키·모델·주소는 받지 않는다(오류 글에 키 없음)', () => {
  assert.deepEqual(readPersonalAi({}), { value: null, error: null });
  assert.deepEqual(readPersonalAi({ 'x-ai-key': KEY }).value, { provider: 'anthropic', apiKey: KEY, model: 'claude-opus-5-5', baseURL: null });
  for (const h of [{ 'x-ai-key': 'short' }, { 'x-ai-key': `${KEY} 한글` }, { 'x-ai-key': KEY, 'x-ai-model': 'a b;c' }, { 'x-ai-key': KEY, 'x-ai-provider': 'openai', 'x-ai-model': 'm', 'x-ai-base': 'http://10.0.0.1/v1' }]) {
    const r = readPersonalAi(h);
    assert.equal(r.value, null);
    assert.ok(r.error && !r.error.includes(KEY));
  }
});

test('키 가리기·쉬운 오류 글', () => {
  assert.equal(redactor(KEY)(`오류 ${KEY} 끝`), '오류 [키 가림] 끝');
  assert.equal(redactor(null)('Incorrect API key provided: sk-abcdefghijklmnop1234'), 'Incorrect API key provided: [키 가림]');
  assert.match(plainAiError(Object.assign(new Error('401 invalid x-api-key'), { status: 401 })), /키가 올바르지 않습니다/);
  assert.match(plainAiError(new Error('400 {"error":{"message":"Your credit balance is too low"}}')), /결제 수단이나 잔액/);
  assert.match(plainAiError(new Error('Claude API에 연결하지 못했습니다 (네트워크·방화벽 확인).')), /나가는 길이 막혀/);
  assert.match(plainAiError(Object.assign(new Error('404 model: nope'), { status: 404 })), /모델을 찾지 못했습니다/);
  assert.match(plainAiError(Object.assign(new Error('429'), { status: 429 })), /한도/);
  assert.ok(!plainAiError(new Error(`LLM 서버 HTTP 500: {"error":"${KEY}"}`), { apiKey: KEY }).includes(KEY));
});

test('llmFromEnv: AI_MODE=off면 서버 키가 있어도 저장된 AI 답, 내 키 안에서는 내 키 공급자 — 작업 밖으로 새지 않는다', async () => {
  const keep = { AI_MODE: process.env.AI_MODE, ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY, LLM_REPLAY: process.env.LLM_REPLAY };
  try {
    delete process.env.LLM_REPLAY;
    process.env.ANTHROPIC_API_KEY = SERVER_KEY;
    process.env.AI_MODE = 'off';
    assert.equal(aiOffBy(), 'env');
    assert.equal(llmFromEnv().name, 'replay');
    const ai = { provider: 'anthropic', apiKey: KEY, model: 'claude-opus-5-5', baseURL: null };
    const inside = await runWithAi(ai, async () => { await new Promise((r) => setImmediate(r)); return llmFromEnv(); });
    assert.equal(inside.name, 'anthropic');
    assert.equal(inside.personal, true);
    assert.ok(!JSON.stringify(inside).includes(KEY), '공급자 객체에 키가 드러나 있지 않다');
    assert.equal(currentAi(), null);
    assert.equal(llmFromEnv().name, 'replay');
    process.env.AI_MODE = '';
    assert.equal(aiOffBy(), null);
    assert.equal(llmFromEnv().name, 'anthropic'); // 켜져 있으면 예전처럼 서버 키
  } finally {
    for (const [k, v] of Object.entries(keep)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
  assert.equal(personalProvider({ provider: 'openai', apiKey: KEY, model: 'm', baseURL: 'http://127.0.0.1:1/v1' }).name, 'openai');
});

test('사용 현황: 내 키로 한 작업 수를 센다(키 없이 건수만)', () => {
  const now = Date.now();
  const u = usage([{ type: 'amend', status: 'done', started: now, ai: 'mine' }, { type: 'amend', status: 'done', started: now, ai: 'server' }, { type: 'amend', status: 'error', started: now, ai: 'mine' }, { type: 'checkup', status: 'done', started: now, ai: null }]);
  const row = u.rows.find((r) => r.type === 'amend');
  assert.equal(row.mine, 1);
  assert.equal(row.server, 1);
  assert.equal(u.rows.find((r) => r.type === 'checkup').mine, 0);
});
