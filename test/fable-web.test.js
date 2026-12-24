// 페이블 점검(서버ㆍ화면ㆍ보안)에서 재현한 결함(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { clientIp } from '../src/security.js';
import { checkLlm } from '../src/admin.js';

test('틀린 횟수를 세는 열쇠: 중계 서버가 손대지 않는 머리말을 바꿔도 같은 사람이다', () => {
  const f = (headers) => clientIp({ socket: { remoteAddress: '127.0.0.1' }, headers });
  assert.equal(f({ 'x-forwarded-for': '1.1.1.1, 10.0.0.5', 'x-real-ip': '9.9.9.9' }), '10.0.0.5');
  assert.equal(f({ 'x-forwarded-for': '10.0.0.5', 'x-real-ip': '8.8.8.8', forwarded: 'for=7.7.7.7' }), '10.0.0.5');
  assert.equal(f({ 'x-real-ip': '10.0.0.6' }), '10.0.0.6');
  assert.equal(f({}), '127.0.0.1');
});

test('AI 모델 저장: Claude 키가 어디에도 없으면 저장하지 않는다', () => {
  const old = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  try {
    assert.equal(checkLlm({ provider: 'anthropic' }).errors.length, 1);
    assert.equal(checkLlm({ provider: 'anthropic' }, { provider: 'anthropic', baseURL: null, apiKey: 'k' }).errors.length, 0);
  } finally { if (old !== undefined) process.env.ANTHROPIC_API_KEY = old; }
});

test('화면의 쓰기 요청은 서버가 받는 머리말을 싣고, 같은 id가 둘이 아니다', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(app, /'\/api\/mandatory' \+ q, post \? \{ method: 'POST', headers: \{ 'content-type': 'application\/json' \}/);
  assert.match(app, /method: 'DELETE', headers: \{ 'x-admin-token'/);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids.filter((x, i) => ids.indexOf(x) !== i), []);
});
