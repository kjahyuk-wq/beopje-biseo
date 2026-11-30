// npm run setup의 .env 판단 — 진짜 .env는 건드리지 않고 글(문자열)로만 확인한다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { envGet, envSet, isKeyless, startUrl, finishMessage } from '../scripts/setup-env.js';

const EXAMPLE = fs.readFileSync(new URL('../.env.example', import.meta.url), 'utf8');

test('setup: 빈 .env.example 그대로면 키 없이 쓰기', () => {
  assert.equal(isKeyless(EXAMPLE), true);
});

test('setup: 법제처 인증키나 Claude 키가 있으면 키 없이가 아님', () => {
  assert.equal(isKeyless(envSet(EXAMPLE, 'LAW_OC', 'test-oc')), false);
  assert.equal(isKeyless(envSet(EXAMPLE, 'ANTHROPIC_API_KEY', 'sk-test')), false);
});

test('setup: LLM_PROVIDER(Ollama 등)를 켠 .env는 키 없이가 아님, 주석이면 키 없이', () => {
  assert.equal(isKeyless('LAW_OC=\nANTHROPIC_API_KEY=\nLLM_PROVIDER=openai\nLLM_BASE_URL=http://localhost:11434/v1\n'), false);
  assert.equal(isKeyless(envSet(EXAMPLE, 'LLM_PROVIDER', 'openai')), false);
  assert.equal(isKeyless('LAW_OC=\nANTHROPIC_API_KEY=\n# LLM_PROVIDER=openai\n'), true);
});

test('setup: 값 읽기는 한 줄 안에서만 (빈 값 뒤 다음 줄을 값으로 읽지 않음)', () => {
  assert.equal(envGet('LAW_OC=\nANTHROPIC_API_KEY=x\n', 'LAW_OC'), '');
  assert.equal(envGet('LAW_OC="abc"\n', 'LAW_OC'), 'abc');
  assert.equal(envSet('# PORT=3000\n', 'PORT', '3002'), 'PORT=3002\n');
});

test('setup: 마지막 안내 주소에 PORT 반영 (환경 변수 → .env → 3000)', () => {
  assert.equal(startUrl('', {}), 'http://localhost:3000');
  assert.equal(startUrl('PORT=3005\n', {}), 'http://localhost:3005');
  assert.equal(startUrl('PORT=3005\n', { PORT: '3002' }), 'http://localhost:3002');
});

test('setup: start.bat·start.command가 부르면(SETUP_FROM_START) “실행하세요” 대신 곧 켜진다고 안내', () => {
  assert.match(finishMessage('', {}), /이제 npm start .*실행하세요 → http:\/\/localhost:3000/);
  const m = finishMessage('PORT=3005\n', { SETUP_FROM_START: '1' });
  assert.match(m, /곧 서버가 켜지고 브라우저가 열립니다 → http:\/\/localhost:3005/);
  assert.doesNotMatch(m, /실행하세요/);
});

test('setup: 공용 서버(HOST=0.0.0.0)로 켜면 다른 PC가 열 주소는 서버 창에서 본다고 한 줄 더, 보통은 그대로', () => {
  const m = finishMessage('', { SETUP_FROM_START: '1', HOST: '0.0.0.0' });
  assert.match(m, /곧 서버가 켜지고 브라우저가 열립니다 → http:\/\/localhost:3000\n\(이 PC에서 여는 주소입니다 — 다른 PC는 서버 창에 나오는 http:\/\/IP:포트 주소로 엽니다\)$/);
  assert.doesNotMatch(finishMessage('', { SETUP_FROM_START: '1' }), /다른 PC/);
  assert.doesNotMatch(finishMessage('', { HOST: '127.0.0.1' }), /다른 PC/);
});

test('setup: SETUP_FROM_START는 1일 때만 — 빈 값·0 등은 보통 안내', () => {
  for (const v of ['', '0', 'false', undefined]) assert.match(finishMessage('', { SETUP_FROM_START: v }), /실행하세요/);
  assert.match(finishMessage('', { SETUP_FROM_START: '1' }), /곧 서버가 켜지고/);
});

test('setup: 관리자 암호(ADMIN_KEY) — 비우면 예전 안내 그대로, 넣으면 여는 곳 한 줄 (암호 값은 안 보임), 키 없이 판단엔 안 셈', () => {
  assert.equal(finishMessage(EXAMPLE, {}), finishMessage('', {})); // 빈 ADMIN_KEY= 줄은 없는 것과 같다
  assert.doesNotMatch(finishMessage(EXAMPLE, {}), /관리자 암호/);
  const withKey = envSet(EXAMPLE, 'ADMIN_KEY', 'secret-pass-123');
  const m = finishMessage(withKey, { SETUP_FROM_START: '1' });
  assert.match(m, /관리자 암호를 넣었습니다 — 화면의 설정 › 기관 설정/);
  assert.match(m, /곧 서버가 켜지고/);
  assert.doesNotMatch(m, /secret-pass-123/);
  assert.equal(isKeyless(withKey), true); // 법제처·AI 키가 없으면 여전히 “키 없이 쓰기”
});

test('setup: 질문은 셋 — 법제처 인증키, Claude 키, 관리자 암호 (start.bat·README의 “Enter 세 번”과 맞춤)', () => {
  const src = fs.readFileSync(new URL('../scripts/setup.js', import.meta.url), 'utf8');
  assert.deepEqual([...src.matchAll(/await ask\('([A-Z_]+)'/g)].map((m) => m[1]), ['LAW_OC', 'ANTHROPIC_API_KEY', 'ADMIN_KEY']);
  assert.match(fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8'), /Enter를 세 번/);
});
