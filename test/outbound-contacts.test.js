// AI로 보내기 전 연락처 가림 — 가짜 AI 서버가 받은 글에 원래 번호가 없고, 답에는 원래 글로 되돌아온다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { hideContacts, withHiddenContacts } from '../src/llm/outbound.js';
import { llmFrom } from '../src/llm/index.js';
import { personalProvider } from '../src/llm/personal.js';
import { mask } from '../src/opinions.js';

const RAW = '문의 044-200-1234, kim@moj.example.kr, 010-1234-5678, 900101-1234567. 공고 제2026-1234호, 2026-12-24, 제11조의2제1항, 1,234,567원';

test('번호·전자우편·주민번호 꼴만 가리고 공고 번호·날짜·조문·금액은 둔다', () => {
  const { text, back } = hideContacts(`${RAW} 다시 044-200-1234`);
  assert.equal(back.size, 4);
  for (const x of ['044-200-1234', 'kim@', '010-1234', '900101']) assert.ok(!text.includes(x), x);
  assert.ok(text.includes('공고 제2026-1234호, 2026-12-24, 제11조의2제1항, 1,234,567원'));
  assert.equal(new Set(text.match(/〔전화번호\d+〕/g)).size, 2, '같은 번호는 같은 표시');
});
test('원문에 같은 표시가 있으면 겹치지 않는 번호를 쓰고, 가릴 것이 없으면 요청을 그대로 보낸다', async () => {
  const { text, back } = hideContacts('〔전화번호1〕 044-200-1234');
  assert.equal(text, '〔전화번호1〕 〔전화번호2〕'); assert.ok(!back.has('〔전화번호1〕'));
  const req = { system: 's', user: '제1조' }; let got;
  await withHiddenContacts({ name: 'x', model: 'm', generateJson: async (r) => { got = r; return { data: {} }; } }).generateJson(req);
  assert.equal(got, req);
});
test('검진 의견의 가림은 그대로다', () => {
  assert.equal(mask('042-270-1234 a@b.kr 270-1234 제2026-1234호'), '[전화번호 가림] [전자우편 가림] [전화번호 가림] 제2026-1234호');
});
test('서버 AI와 내 AI 키 모두: 나가는 글에는 없고 답에는 되돌아온다', async () => {
  const seen = [];
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', (d) => { b += d; }).on('end', () => {
    seen.push(b); const user = JSON.parse(b).messages[1].content;
    r.writeHead(200, { 'content-type': 'application/json', connection: 'close' });
    r.end(JSON.stringify({ model: 'm', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ list: [{ t: user }] }) } }] }));
  }); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const baseURL = `http://127.0.0.1:${srv.address().port}/v1`, req = { system: 's', user: RAW, schema: { type: 'object' } };
  try {
    for (const llm of [llmFrom({ provider: 'openai', baseURL, model: 'm', apiKey: 'k' }), personalProvider({ provider: 'openai', baseURL, model: 'm', apiKey: 'k' })]) {
      assert.equal((await llm.generateJson(req)).data.list[0].t, RAW);
    }
  } finally { srv.close(); }
  assert.equal(seen.length, 2);
  for (const b of seen) for (const x of ['044-200-1234', 'moj.example', '010-1234-5678', '1234567.']) assert.ok(!b.includes(x), x);
});
