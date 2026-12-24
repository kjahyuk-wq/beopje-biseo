// 원격 MCP를 여럿이 쓸 때 — 긴 글이 서버를 멈추지 않는지, 남의 사용량이 내 결과를 지우지 않는지, 지자체를 잘못 읽지 않는지(2026. 12. 24. 점검)
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
const { squeeze, homeOf } = await import('../src/mcp/common.js');
const { editsOf } = await import('../src/mcp/amend.js');
const { citedChains } = await import('../src/enact/check.js');
const { startJob, getJob, clearJobs, MAX_KEPT, MAX_RUNNING } = await import('../src/mcp/jobs.js');
const { runRemote } = await import('../src/context.js');
const { createRemoteServer, scrub } = await import('../src/mcp/http.js');
const { openOnDisk } = await import('../src/law/api.js');
const { ROOT } = await import('../src/config.js');

test('긴 빈칸과 되풀이는 줄이고 보통 글은 그대로', () => {
  assert.equal(squeeze(`제1조(목적)${' '.repeat(50_000)}끝`), '제1조(목적) 끝');
  assert.equal(squeeze(`가${' \n'.repeat(500)}나`), '가\n나');
  assert.equal(squeeze({ a: ['법률'.repeat(5000)] }).a[0].length, 200);
  const doc = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.equal(squeeze(doc), doc);
});

test('“같은 법”이 많아도 앞글을 매번 다시 훑지 않는다', () => {
  const t0 = Date.now();
  const text = `「주차장법」 제19조 ${Array.from({ length: 4000 }, (_, i) => `및 같은 법 제${i % 90 + 1}조에 따른 사람이 `).join('')}`;
  assert.ok(citedChains(text, '주차장법', new Map()).length > 3000);
  assert.ok(Date.now() - t0 < 5000);
  const two = '「주차장법」 제3조와 「건축법」 제5조에 따른 자는 같은 법 제7조를 따른다.';
  assert.deepEqual(citedChains(two, '주차장법', new Map()), ['제3조']);
  assert.deepEqual(citedChains(two, '건축법', new Map()), ['제5조', '제7조']);
});

test('수정 목록의 글이 너무 길면 짧은 말로 알린다', () => {
  assert.throws(() => editsOf([{ type: 'replace', target: '제3조', find: '가'.repeat(6000), replace: '나' }]), (e) => /find 글이 너무 깁니다/.test(e.message) && e.message.length < 200);
});

test('지자체 이름을 다 읽지 못하면 시·도 본청 결과로 답하지 않고 되묻는다', () => {
  for (const n of ['충북 청주', '대전 유성', '충청북도 충주', '대전광역시, 충청북도']) assert.throws(() => homeOf(n), /알 수 없습니다|읽지 못했습니다/, n);
  assert.throws(() => homeOf('대전광역시 유성구청'), /“대전광역시 유성구”처럼/);
  for (const [n, org] of [['대전 유성구', '대전광역시 유성구'], ['대전광역시청', '대전광역시'], ['충북', '충청북도'], ['제주도 서귀포시', '제주특별자치도'], ['경기도 수원시 장안구', '경기도 수원시']]) assert.equal(homeOf(n).org, org);
});

test('남이 점검을 많이 돌려도 내 결과는 남고, 남이 돌리는 중이어도 시작된다', async () => {
  clearJobs();
  const as = (owner, fn) => runRemote({ owner }, fn);
  const mine = as('나', () => startJob('t', async () => 1));
  await new Promise((r) => setTimeout(r, 5));
  for (let i = 0; i < MAX_KEPT + 10; i++) { assert.ok(as('남', () => startJob('t', async () => i))); await new Promise((r) => setImmediate(r)); }
  assert.equal(getJob(mine.id)?.result, 1);
  let go; const gate = new Promise((r) => { go = r; });
  for (let i = 0; i < MAX_RUNNING; i++) assert.ok(as('남', () => startJob('t', () => gate)));
  assert.equal(as('남', () => startJob('t', () => gate)), null);
  assert.ok(as('나', () => startJob('t', () => gate)));
  go();
  clearJobs();
});

test('한 곳이 세션을 마구 열어도 다른 곳의 세션은 남는다', async () => {
  const { server, sessions } = createRemoteServer({ log: () => {}, maxSessions: 5 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    sessions.set('mine', { last: 1, ip: '203.0.113.9' });
    for (let i = 0; i < 8; i++) {
      const r = await fetch(`http://127.0.0.1:${server.address().port}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) });
      assert.equal(r.status, 200); await r.text();
    }
    assert.ok(sessions.has('mine'));
    assert.equal(sessions.size, 5);
  } finally { server.closeAllConnections(); server.close(); }
});

test('키는 따로 선 것만 가린다 — 주소 속 다른 낱말은 그대로', () => {
  assert.equal(scrub('https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=1 키 ordin 거부 OC%3Dordin', ['ordin']), 'https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=1 키 *** 거부 OC%3D***');
});

test('저장본을 파일로 풀어 읽어도 같은 값, 저장본이 바뀌면 다시 푼다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snap-')), gz = path.join(dir, 's.gz'), out = path.join(dir, 'o');
  const put = (v) => fs.writeFileSync(gz, zlib.gzipSync(JSON.stringify({ date: '2026-12-01', data: { a: `{"글":"${v}"}`, b: '한글 “따옴표”' }, annex: { z: 'QUJD' } })));
  try {
    put('가'); let s = openOnDisk(gz, out);
    assert.deepEqual([s.date, s.count, s.data('a'), s.data('b'), s.annex('z'), s.data('없음')], ['2026-12-01', 2, '{"글":"가"}', '한글 “따옴표”', 'QUJD', undefined]);
    put('나나나나'); s = openOnDisk(gz, out);
    assert.equal(s.data('a'), '{"글":"나나나나"}');
    assert.equal(fs.readdirSync(out).length, 2);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('설치 스크립트를 다시 돌려도 연결한 도메인을 지킨다', { skip: process.platform === 'win32' }, () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts/deploy/ncp/setup.sh'), 'utf8');
  const part = src.slice(src.indexOf('# 전에 도메인을 연결했으면'), src.indexOf('echo "서버 주소:'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'setup-'));
  const run = (url, env = {}) => {
    fs.writeFileSync(path.join(dir, '.env'), `LAW_OC=\nMCP_PUBLIC_URL=${url}\n`);
    return execFileSync('bash', ['-c', `set -euo pipefail\ncurl() { echo 203.0.113.10; }\n${part}\necho "HOST=$HOST"`], { env: { PATH: process.env.PATH, APP: dir, ...env }, encoding: 'utf8' }).match(/HOST=(.*)/)[1];
  };
  try {
    assert.equal(run('https://law.example.kr'), 'law.example.kr');
    assert.equal(run('https://203-0-113-9.sslip.io'), '203-0-113-10.sslip.io');
    assert.equal(run('https://law.example.kr', { DOMAIN: 'new.example.kr' }), 'new.example.kr');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
