// 2차 검토(2026. 11. 27.) 8 — 예시 작업(예시로 해 보기·예시 넣기 그대로)은 내 AI 키·서버 키가 있어도 저장된 AI 답만 쓴다
//   서버를 실제로 켜서 본다. AI는 이 PC 안의 가짜 OpenAI 호환 서버로만 — 불렸는지를 세어 예시가 실제 AI를 부르지 않는지 확인한다(바깥 호출 없음). 법제처도 저장본.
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
const { replayKey, REPLAY_FILE, replayProvider } = await import('../src/llm/replay.js');
const { llmFromEnv } = await import('../src/llm/index.js');
const { runWithAi, runAsExample, exampleRun } = await import('../src/context.js');
const { wantsAiKey } = await import('../public/needs-ai.js');

const KEY = 'sk-test-PERSONAL-key-0123456789abcdef';
const SERVER_KEY = 'sk-test-SERVER-key-must-not-be-used-for-example';
const saved = JSON.parse(zlib.gunzipSync(fs.readFileSync(REPLAY_FILE)).toString('utf8'));
const EXAMPLE = { name: '대전광역시인재개발원 시설사용료 징수조례', intent: '별표 1의 대강당과 소강당 사용료를 각각 2만5천원으로 올린다' };
// 가짜 AI 서버 — 불리면 적어 두고 저장된 답을 돌려준다(내 키로도 서버 키로도 답함: 불렸는지가 시험의 핵심)
const seen = [];
const fake = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json', connection: 'close' }); res.end(JSON.stringify(obj)); };
    seen.push(req.headers.authorization ?? '');
    const b = JSON.parse(body || '{}');
    const name = b.response_format?.json_schema?.name, schema = b.response_format?.json_schema?.schema;
    const hit = saved.data[replayKey({ system: b.messages?.[0]?.content, user: b.messages?.[1]?.content, schema, name })];
    if (!hit) return send(500, { error: { message: 'no saved answer' } });
    send(200, { model: b.model, choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(hit.data) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  });
});
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'review2-1127-'));
const JOBS = path.join(tmp, 'jobs');
let base, fakeBase, child, logs = '';
const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });

before(async () => {
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  fakeBase = `http://127.0.0.1:${fake.address().port}/v1`;
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  // 서버 AI가 켜져 있고(서버 키 = 가짜 서버), 내 키도 가짜 서버로 — 예시가 둘 중 어느 쪽도 부르지 않는지 본다
  child = spawn(process.execPath, ['src/server.js'], {
    cwd: ROOT,
    env: {
      ...process.env, PORT: String(port), HOST: '127.0.0.1', OPEN_BROWSER: '', LAW_OFFLINE: '1', LAW_OC: '', ELIS: '0',
      AI_MODE: '', ANTHROPIC_API_KEY: '', LLM_PROVIDER: 'openai', LLM_BASE_URL: fakeBase, LLM_MODEL: 'fake-server-model', LLM_API_KEY: SERVER_KEY, LLM_REPLAY: '', LLM_RECORD: '', BYOK_BASE_URLS: fakeBase,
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
const mine = () => ({ 'x-ai-key': KEY, 'x-ai-provider': 'openai', 'x-ai-model': 'fake-model', 'x-ai-base': fakeBase });
const get = (p) => fetch(base + p, { headers: H }).then((r) => r.json());
const post = async (p, body, extra = {}) => { const r = await fetch(base + p, { method: 'POST', headers: { ...H, ...extra }, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json()) }; };
async function done(id) { for (let i = 0; i < 480; i++) { const j = await get(`/api/jobs/${id}`); if (j.status !== 'running') return j; await new Promise((r) => setTimeout(r, 250)); } throw new Error('작업이 끝나지 않음'); }
let ordinance;
const amend = async (intent, extra = {}) => {
  ordinance ??= (await get(`/api/ordinances?q=${encodeURIComponent('인재개발원')}`)).find((o) => o.name === EXAMPLE.name);
  return { type: 'amend', params: { ordinance: ordinance.mst, ordinanceName: ordinance.name, intent, ...extra }, files: [] };
};

test('예시 작업: 내 AI 키를 실어 보내도, 서버 키가 있어도 실제 AI를 부르지 않고 저장된 AI 답으로 만든다', async () => {
  // 이 서버는 AI가 켜져 있다(서버 키로 가짜 AI 서버에 붙음)
  const st = await get('/api/status');
  assert.equal(st.aiOff, null);
  assert.equal(st.llm?.provider, 'openai');
  // ① ‘예시 넣기’ 그대로(demo) + 내 키
  const a = await done((await post('/api/jobs', await amend(EXAMPLE.intent, { demo: true }), mine())).id);
  assert.equal(a.status, 'done', a.error);
  assert.equal(a.ai, 'saved');
  assert.equal(a.result.files.length, 2);
  assert.equal(seen.length, 0, '예시인데 내 키로 AI를 불렀다');
  // ② 내 키 없이(서버 키만 있는 서버) — 다른 예시(제정)로, 지난 결과 재사용에 기대지 않게
  const enact = { type: 'enact', params: { name: '대전광역시 디지털 포용 촉진 조례', purpose: '고령자·장애인 등 디지털 취약계층이 디지털 기술을 쉽게 이용하도록 돕고 디지털 격차를 줄인다', laws: ['디지털포용법'], demo: true } };
  const b = await done((await post('/api/jobs', enact)).id);
  assert.equal(b.status, 'done', b.error);
  assert.equal(b.ai, 'saved');
  assert.equal(seen.length, 0, '예시인데 서버 키로 AI를 불렀다');
  // ③ ‘예시로 해 보기’(의견조회 — AI 검토의견 포함) + 내 키
  const rv = await done((await post('/api/jobs', { type: 'review', example: true, params: { impact: true, opinion: true, amend: false } }, mine())).id);
  assert.equal(rv.status, 'done', rv.error);
  assert.equal(rv.ai, 'saved');
  assert.equal(seen.length, 0, '예시로 해 보기인데 AI를 불렀다');
  // ④ 예시라고 표시했는데 저장된 답이 없는 입력 — AI로 넘어가지 않고 까닭을 적고 멈춘다
  const miss = await done((await post('/api/jobs', await amend('제3조의 사용료를 두 배로 올린다', { demo: true }), mine())).id);
  assert.equal(miss.status, 'error');
  assert.match(miss.error, /예시는 저장된 AI 답으로만 만듭니다/);
  assert.match(miss.error, /저장된 AI 답이 없어 만들지 않았습니다/);
  assert.equal(seen.length, 0, '저장된 답이 없다고 실제 AI로 넘어갔다');
  // 키 글자는 어디에도 남지 않는다
  for (const k of [KEY, SERVER_KEY]) assert.ok(!logs.includes(k) && !JSON.stringify([a, b, rv, miss]).includes(k));
  // ⑤ 견줌: 예시 표시가 없는 요청은 예전처럼 내 키로 AI를 부른다(이 시험이 호출을 실제로 잡아내는지도 함께 본다)
  const real = await done((await post('/api/jobs', await amend(EXAMPLE.intent), mine())).id);
  assert.equal(real.status, 'done', real.error);
  assert.equal(real.ai, 'mine');
  assert.ok(seen.length >= 1 && seen.every((x) => x === `Bearer ${KEY}`), '예시가 아닌 요청은 내 키로 불러야 한다');
});

test('예시 작업: llmFromEnv는 예시 안에서 내 키·서버 키보다 저장된 AI 답을 먼저 — 화면은 예시에 내 키를 싣지 않는다', async () => {
  const keep = { AI_MODE: process.env.AI_MODE, ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY, LLM_REPLAY: process.env.LLM_REPLAY, LLM_RECORD: process.env.LLM_RECORD, LLM_PROVIDER: process.env.LLM_PROVIDER };
  try {
    delete process.env.LLM_REPLAY; delete process.env.LLM_RECORD; delete process.env.LLM_PROVIDER;
    process.env.AI_MODE = '';
    process.env.ANTHROPIC_API_KEY = SERVER_KEY;
    const ai = { provider: 'anthropic', apiKey: KEY, model: 'claude-opus-5-5', baseURL: null };
    // 예시 밖: 내 키가 있으면 내 키, 없으면 서버 키(예전 그대로)
    assert.equal((await runWithAi(ai, async () => llmFromEnv())).personal, true);
    assert.equal(llmFromEnv().name, 'anthropic');
    // 예시 안: 내 키가 있어도, 서버 키만 있어도 저장된 AI 답
    const inBoth = await runWithAi(ai, () => runAsExample(true, async () => { await new Promise((r) => setImmediate(r)); return [exampleRun(), llmFromEnv().name]; }));
    assert.deepEqual(inBoth, [true, 'replay']);
    assert.equal(runAsExample(true, () => llmFromEnv().name), 'replay');
    assert.equal(runAsExample(false, () => llmFromEnv().name), 'anthropic');
    // 예시 표시는 그 작업 밖으로 새지 않는다
    assert.equal(exampleRun(), false);
    // 저장된 답이 없는 요청은 AI를 부르지 않고 까닭을 적는다
    await assert.rejects(runAsExample(true, () => llmFromEnv().generateJson({ system: 's', user: '없는 요청', schema: {}, name: 'x' })), /예시는 저장된 AI 답으로만 만듭니다.*저장된 AI 답이 없어 만들지 않았습니다/);
    await assert.rejects(replayProvider().generateJson({ system: 's', user: '없는 요청', schema: {}, name: 'x' }), /키 없는 시연 모드/); // 예시가 아닐 때의 글은 그대로
  } finally {
    for (const [k, v] of Object.entries(keep)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
  // 화면: 예시 작업(example·demo)에는 내 키를 싣지 않는다 — 그 밖의 AI 작업에는 예전처럼 싣는다
  const p = (body) => ({ method: 'POST', body: JSON.stringify(body) });
  assert.equal(wantsAiKey('/api/jobs', p({ type: 'review', example: true, params: { opinion: true } })), false);
  assert.equal(wantsAiKey('/api/jobs', p({ type: 'amend', params: { ordinance: '1', intent: '올린다', demo: true } })), false);
  assert.equal(wantsAiKey('/api/jobs', p({ type: 'enact', params: { name: '○○ 조례', purpose: '시험', demo: true } })), false);
  assert.equal(wantsAiKey('/api/jobs', p({ type: 'amend', params: { ordinance: '1', intent: '올린다' } })), true);
  assert.equal(wantsAiKey('/api/jobs', p({ type: 'review', params: {} })), true);
  // 화면은 예시 그대로인 입력이면 내 키·서버 AI가 있어도 demo로 알린다
  const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.match(app, /\.\.\.\(aiOffNoKey\(\) \|\| exampleInput\('runAmend'\) \? \{ demo: true \} : \{\}\)/);
  assert.match(app, /\.\.\.\(aiOffNoKey\(\) \|\| exampleInput\('runEnact'\) \? \{ demo: true \} : \{\}\)/);
});
