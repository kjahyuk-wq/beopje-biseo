// OpenAI 호환 연결부 — AI 답이 JSON으로 읽히지 않으면 같은 요청을 한 번 더 보낸다 (결선 뒤 2026. 11. 26.)
// 근거: Solar Pro 4 실측(2026. 11. 11.)에서 8번 중 2번 “Unterminated string in JSON …”으로 멈춤
// 이 PC 안(127.0.0.1)에 가짜 /chat/completions 서버를 띄워, 정해 둔 순서대로 깨진 답·바른 답을 돌려준다
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { openaiCompatibleProvider } from '../src/llm/openai-compatible.js';

let replies = [];
const bodies = [];
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    bodies.push(body);
    const content = replies.shift() ?? '{}';
    const finish = content === '<length>' ? 'length' : 'stop';
    res.writeHead(200, { 'content-type': 'application/json', connection: 'close' });
    res.end(JSON.stringify({ model: 'fake', choices: [{ index: 0, finish_reason: finish, message: { role: 'assistant', content } }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
  });
});
let llm;
before(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  llm = openaiCompatibleProvider({ baseURL: `http://127.0.0.1:${server.address().port}/v1`, model: 'fake' });
});
after(() => server.close());
const ask = () => llm.generateJson({ system: '지시문', user: '입력', schema: { type: 'object' }, name: 'r' });
const reset = (list) => { replies = list; bodies.length = 0; };

test('첫 답이 끊긴 JSON이면 같은 요청을 한 번 더 보내 바른 답을 씀', async () => {
  reset(['{"edits": [{"text": "끊긴', '{"edits": []}']);
  const res = await ask();
  assert.deepEqual(res.data, { edits: [] });
  assert.equal(bodies.length, 2, '두 번 보냄');
  assert.equal(bodies[1], bodies[0], '지시문·입력을 글자 하나 바꾸지 않고 그대로 다시 보냄');
});

test('바른 답이면 한 번만 보냄 (``` 울타리도 그대로 벗김)', async () => {
  reset(['```json\n{"ok": true}\n```']);
  assert.deepEqual((await ask()).data, { ok: true });
  assert.equal(bodies.length, 1);
});

test('두 번 다 깨지면 문서를 만들지 않고 한국어로 알림 (세 번째는 보내지 않음)', async () => {
  reset(['{"a": "끊김', '{"b": ']);
  await assert.rejects(ask(), /AI 답이 두 번 다 JSON 꼴이 아니어서/);
  assert.equal(bodies.length, 2);
});

test('길이 제한으로 잘린 답은 다시 보내지 않고 바로 알림 (같은 요청이면 또 잘리므로)', async () => {
  reset(['<length>']);
  await assert.rejects(ask(), /길이 제한에 걸려 잘렸습니다/);
  assert.equal(bodies.length, 1);
});
