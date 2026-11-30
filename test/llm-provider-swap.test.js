// AI 모델 바꿔 끼우기 — OpenAI 호환 연결부(src/llm/openai-compatible.js)를 실제로 돌려 본다.
// 이 PC 안(127.0.0.1)에 가짜 OpenAI 호환 /chat/completions 서버를 띄우고, 저장된 AI 답(snapshot/llm-replay.json.gz)을
// replay.js와 같은 열쇠로 찾아 OpenAI 응답 모양으로 돌려준다. 바깥 네트워크는 쓰지 않는다 (법제처도 저장본).
// LAW_OFFLINE은 api.js를 불러오기 전에 정해야 하므로 이 파일만 따로 (node --test는 파일마다 따로 돈다)
process.env.LAW_OFFLINE = '1';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const { ROOT } = await import('../src/config.js');
const { llmFrom } = await import('../src/llm/index.js');
const { replayKey, replayProvider, REPLAY_FILE } = await import('../src/llm/replay.js');
const { resolveHome } = await import('../src/home.js');
const { getOrdinance, searchOrdinanceByTitle } = await import('../src/law/api.js');
const { structureOrdinance } = await import('../src/ordinance/structure.js');
const { loadAnnexTables } = await import('../src/ordinance/annex.js');
const { draftOrdinanceEdits } = await import('../src/ordinance/draft.js');
const { buildAmendPackage } = await import('../src/amend-cli.js');
const { collectReferences, defaultRegions } = await import('../src/enact/reference.js');
const { draftEnactment } = await import('../src/enact/draft.js');

const saved = JSON.parse(zlib.gunzipSync(fs.readFileSync(REPLAY_FILE)).toString('utf8'));
const DAEJEON = resolveHome('대전광역시');
const AMEND = { name: '대전광역시인재개발원 시설사용료 징수조례', intent: '별표 1의 대강당과 소강당 사용료를 각각 2만5천원으로 올린다' };
const ENACT = { name: '대전광역시 분산에너지 활성화 지원 조례', purpose: '분산에너지 활성화를 통해 지역에서 에너지를 생산하고 소비하는 체계를 갖추어 에너지 자립과 전력계통 안정에 기여한다', laws: ['분산에너지 활성화 특별법', '분산에너지 활성화 특별법 시행령'] };

// 가짜 서버: 받은 요청(system·user·schema)으로 저장된 답을 찾아 OpenAI 꼴로. rejectSchema면 json_schema 요청을 400으로 거절
const seen = [];
let rejectSchema = false;
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    // connection: close — 가짜 서버가 쉬던 연결을 5초 뒤 닫는 순간 다음 요청이 그 연결을 다시 써 ECONNRESET으로 가끔 실패하던 것 막기
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json', connection: 'close' }); res.end(JSON.stringify(obj)); };
    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return send(404, { error: { message: 'not found' } });
    const b = JSON.parse(body);
    const format = b.response_format?.type;
    if (rejectSchema && format === 'json_schema') return send(400, { error: { message: 'response_format json_schema is not supported' } });
    // json_object 재시도는 지시문 끝에 스키마를 붙여 보낸다 — 붙인 부분을 떼어 원래 요청을 되살린다
    const sys = b.messages[0].content;
    const user = b.messages[1].content;
    let system = sys, schema = b.response_format?.json_schema?.schema, name = b.response_format?.json_schema?.name;
    if (format === 'json_object') {
      const m = sys.match(/^([\s\S]*)\n\n반드시 아래 JSON 스키마를 따르는 JSON 하나만 출력하세요\.\n(\{[\s\S]*\})$/);
      if (!m) return send(400, { error: { message: 'schema not found in system prompt' } });
      system = m[1]; schema = JSON.parse(m[2]);
      name = schema?.properties?.edits ? 'ordinance_edits' : 'ordinance_enactment';
    }
    const hit = saved.data[replayKey({ system, user, schema, name })];
    seen.push({ format, model: b.model, auth: req.headers.authorization, system, user, schema, hit: !!hit });
    if (!hit) return send(500, { error: { message: 'no saved answer for this request' } });
    send(200, {
      id: 'chatcmpl-test', object: 'chat.completion', model: b.model,
      choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: '```json\n' + JSON.stringify(hit.data) + '\n```' } }],
      usage: { prompt_tokens: 100, completion_tokens: 50 },
    });
  });
});

let baseURL;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-swap-'));
// 이 시험이 새로 쓴 AI 답 캐시(out/.cache/llm-*)는 끝나면 지운다 — 열쇠는 각 draft.js와 같은 계산 (공급자 이름·모델·지시문·입력·스키마)
const written = new Set();
const track = (llm, dir) => ({
  ...llm,
  async generateJson(req) {
    written.add(path.join(ROOT, 'out', '.cache', dir, crypto.createHash('sha1').update(JSON.stringify([llm.name, llm.model, req.system, req.user, req.schema])).digest('hex') + '.json'));
    return llm.generateJson(req);
  },
});

before(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  baseURL = `http://127.0.0.1:${server.address().port}/v1`;
});
after(() => {
  server.close();
  for (const f of written) fs.rmSync(f, { force: true });
  fs.rmSync(tmp, { recursive: true, force: true });
});

const fake = () => llmFrom({ provider: 'openai', baseURL, model: 'fake-gemma', apiKey: 'test-key' });

async function amendWith(llm, sub) {
  const found = await searchOrdinanceByTitle(AMEND.name, { region: DAEJEON.sidoKey, scope: 'all' });
  const ord = await getOrdinance(found.find((f) => f.name.replace(/\s+/g, '') === AMEND.name.replace(/\s+/g, '')).mst);
  const st = structureOrdinance(ord);
  const annexes = await loadAnnexTables(ord).catch(() => []);
  const draft = await draftOrdinanceEdits(st, track(llm, 'llm-amend'), { intent: AMEND.intent, annexes });
  const pkg = await buildAmendPackage(st, draft, path.join(tmp, sub), { annexes, xref: false });
  return { st, draft, pkg };
}

async function enactWith(llm) {
  const refs = await collectReferences({ name: ENACT.name, laws: ENACT.laws, regions: defaultRegions(DAEJEON), home: DAEJEON });
  return draftEnactment({ name: ENACT.name, purpose: ENACT.purpose }, refs, track(llm, 'llm-enact'));
}

test('llmFrom: provider openai면 OpenAI 호환 연결부 (이름 openai, 고른 모델 이름)', () => {
  const llm = fake();
  assert.equal(llm.name, 'openai');
  assert.equal(llm.model, 'fake-gemma');
  assert.equal(typeof llm.generateJson, 'function');
});

test('예시 개정: OpenAI 호환 서버(가짜 젬마)로 돌려도 저장된 Claude 답과 개정문이 같고, 모델 이름은 openai · fake-gemma', async () => {
  const n = seen.length;
  const viaOpenai = await amendWith(fake(), 'openai');
  const viaClaude = await amendWith(replayProvider(), 'claude');
  assert.ok(seen.length > n, '가짜 서버가 실제로 불렸다 (지난 결과 재사용이 아님)');
  assert.ok(seen.slice(n).every((s) => s.hit && s.format === 'json_schema' && s.model === 'fake-gemma' && s.auth === 'Bearer test-key'));
  assert.equal(viaOpenai.draft.cached, false);
  assert.equal(viaOpenai.draft.provider, 'openai');
  assert.equal(viaOpenai.draft.model, 'fake-gemma');
  assert.ok(viaOpenai.pkg.amendLines.length > 0, '개정문이 있다');
  assert.deepEqual(viaOpenai.pkg.amendLines, viaClaude.pkg.amendLines);
  assert.deepEqual(viaOpenai.pkg.compareRows, viaClaude.pkg.compareRows);
  assert.equal(viaOpenai.draft.edits.length, viaClaude.draft.edits.length);
  assert.equal(viaOpenai.st.articles.length, viaClaude.st.articles.length);
  assert.match(viaOpenai.pkg.amendLines.join('\n'), /25,000|2만5천/);
  assert.ok(fs.existsSync(viaOpenai.pkg.files.hwpx), '한글 파일까지 만든다');
});

test('예시 제정: OpenAI 호환 서버로 돌려도 저장된 Claude 답과 조 수·조문이 같음', async () => {
  const n = seen.length;
  const viaOpenai = await enactWith(fake());
  const viaClaude = await enactWith(replayProvider());
  assert.ok(seen.length > n && seen.slice(n).every((s) => s.hit));
  assert.equal(viaOpenai.cached, false);
  assert.equal(viaOpenai.provider, 'openai');
  assert.equal(viaOpenai.model, 'fake-gemma');
  assert.ok(viaOpenai.articles.length >= 5);
  assert.equal(viaOpenai.articles.length, viaClaude.articles.length);
  assert.deepEqual(viaOpenai.articles.map((a) => [a.title, a.text]), viaClaude.articles.map((a) => [a.title, a.text]));
  assert.equal(viaOpenai.title, viaClaude.title);
});

test('json_schema를 거절(400)하는 서버: json_object + 지시문 안 스키마로 한 번 더 시도해 같은 답', async () => {
  const llm = fake();
  // 저장본은 열쇠만 있어 요청 글이 없다 — 앞 시험에서 가짜 서버가 받은 요청을 다시 보낸다
  const sent = seen.find((s) => s.hit && s.format === 'json_schema' && s.schema?.properties?.edits);
  assert.ok(sent, '앞 시험의 개정 요청');
  rejectSchema = true;
  try {
    const n = seen.length;
    const res = await llm.generateJson({ system: sent.system, user: sent.user, schema: sent.schema, name: 'ordinance_edits' });
    const tries = seen.slice(n);
    assert.deepEqual(tries.map((s) => s.format), ['json_object'], '거절된 json_schema 요청은 기록 전에 400, 다시 보낸 json_object만 답을 받음');
    assert.equal(res.provider, 'openai');
    assert.equal(res.model, 'fake-gemma');
    assert.deepEqual(res.data, saved.data[replayKey({ system: sent.system, user: sent.user, schema: sent.schema, name: 'ordinance_edits' })].data);
  } finally {
    rejectSchema = false;
  }
});

test('400·422가 아닌 서버 오류는 다시 시도하지 않고 그대로 알림', async () => {
  const llm = llmFrom({ provider: 'openai', baseURL: baseURL.replace(/\/v1$/, '/nope'), model: 'fake-gemma', apiKey: 'test-key' });
  await assert.rejects(llm.generateJson({ system: 's', user: 'u', schema: { type: 'object' } }), /LLM 서버 HTTP 404/);
});
