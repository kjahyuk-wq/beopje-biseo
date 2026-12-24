// 의견조회 — 의견을 골라 회신 파일만 다시 만들기, 같은 법률의 의안 두 건 (2026. 12. 24.)
process.env.LAW_OFFLINE = '1';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
const { ROOT } = await import('../src/config.js');
const { readHwpx } = await import('../src/hwpx/package.js');
const { runReview } = await import('../src/pipeline/review.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'remake-'));
let base, child, logs = '';
before(async () => {
  const port = await new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['src/server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', OPEN_BROWSER: '', LAW_OFFLINE: '1', LAW_OC: '', JOBS_DIR: tmp } });
  child.stdout.on('data', (d) => { logs += d; }); child.stderr.on('data', (d) => { logs += d; });
  for (let i = 0; i < 100; i++) { try { await fetch(`${base}/api/status`); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error(`서버가 켜지지 않았습니다\n${logs}`);
});
after(async () => { child?.kill(); await new Promise((r) => (child ? child.once('exit', r) : r())); fs.rmSync(tmp, { recursive: true, force: true }); });
const H = { 'content-type': 'application/json', 'x-owner': 'a'.repeat(32) };
const call = async (method, p, body, h = H) => { const r = await fetch(base + p, { method, headers: h, body: body && JSON.stringify(body) }); return { code: r.status, body: await r.json().catch(() => null) }; };
const done = async (id) => { for (let i = 0; i < 300; i++) { const { body: j } = await call('GET', `/api/jobs/${id}`); if (j.status !== 'running') { assert.equal(j.status, 'done', j.error ?? ''); return j; } await new Promise((r) => setTimeout(r, 100)); } throw new Error('끝나지 않음'); };
const make = async (params, more = {}, h) => { const r = await call('POST', '/api/jobs', { type: 'review', params, ...more }, h); assert.equal(r.code, 200, JSON.stringify(r.body)); return done(r.body.id); };
const textOf = (id, f) => readHwpx(path.join(tmp, id, 'output', 'opinions', f.name)).get('Contents/section0.xml').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const pageOf = (id) => fetch(`${base}/jobs/${id}/report.html`, { headers: H }).then((r) => r.text());

test('의견을 골라 회신 파일만 다시 만들고, 뺀 것은 보고서에 남고 다시 넣을 수 있다', async () => {
  const a = await make({ impact: true, opinion: true }, { example: true });
  const rows = a.result.opinions[0].rows;
  assert.ok(rows.length >= 3);
  const [x, y] = rows;
  const first = textOf(a.id, a.result.files[0]);
  for (const r of rows) assert.ok(first.includes(r.what.slice(0, 20).trim()), r.label);

  const b = await make({ base: a.id, drop: [x.id] });
  const second = textOf(b.id, b.result.files[0]);
  assert.ok(!second.includes(x.what.slice(0, 30)) && second.includes(y.what.slice(0, 20)));
  assert.equal(b.result.bills[0].verdict, `회신 필요 ${rows.length - 1}건`);
  assert.deepEqual(b.result.opinions[0].rows.filter((r) => r.off).map((r) => r.id), [x.id]);

  // 앞 작업을 지워도 이어서 만들 수 있고, 담당자를 넣으면 파일 이름·보고서 내려받기 주소도 따라간다
  assert.equal((await call('DELETE', `/api/jobs/${a.id}`)).code, 200);
  const author = encodeURIComponent(JSON.stringify({ org: '대전광역시', dept: '시험과', name: '홍길동', phone: '042-000-0000' }));
  const c = await make({ base: b.id, drop: [y.id] }, {}, { ...H, 'x-author': author });
  const third = textOf(c.id, c.result.files[0]);
  assert.ok(third.includes(x.what.slice(0, 20)) && !third.includes(y.what.slice(0, 30)), '뺐던 의견을 다시 넣는다');
  assert.match(c.result.files[0].name, /시험과/);
  assert.match(third, /홍길동/);
  const page = await pageOf(c.id);
  assert.ok(page.includes(`href="${c.result.files[0].url}"`) && !page.includes(b.id) && !page.includes(a.id));
  assert.equal(page.match(/회신 파일을 다시 만들었습니다/g).length, 1);
  assert.match(page, new RegExp(`뺀 의견 1건: ${y.label.replace(/[().]/g, '\\$&')}`));
  assert.equal((await fetch(base + c.result.files[0].url, { headers: H })).status, 200);
});

test('모두 빼거나 남의 작업·없는 작업이면 까닭을 알리고 작업을 만들지 않는다', async () => {
  const a = await make({ impact: true, opinion: true }, { example: true });
  const all = a.result.opinions[0].rows.map((r) => r.id), n = (await call('GET', '/api/jobs')).body.length;
  for (const [p, h, re] of [[{ base: a.id, drop: all }, H, /하나 이상/], [{ base: a.id, drop: [] }, { ...H, 'x-owner': 'b'.repeat(32) }, /찾지 못했습니다/], [{ base: 'ffff', drop: [] }, H, /찾지 못했습니다/], [{ base: '../x' }, H, /찾지 못했습니다/]]) {
    const r = await call('POST', '/api/jobs', { type: 'review', params: p }, h);
    assert.equal(r.code, 400); assert.match(r.body.error, re);
  }
  assert.equal((await call('GET', '/api/jobs')).body.length, n);
});

test('같은 법률의 의안 두 건을 함께 올려도 의견서가 서로 덮어쓰지 않는다', async () => {
  const { runAsExample } = await import('../src/context.js');
  const src = path.join(ROOT, 'examples', '의견조회_재한외국인처우기본법'), dir = path.join(tmp, 'two');
  for (const d of ['가의원안', '나의원안']) fs.cpSync(src, path.join(dir, d), { recursive: true });
  const rs = await runAsExample(true, () => runReview({ target: dir, opinionDir: path.join(tmp, 'two-out'), log: () => {} }));
  const files = rs.map((r) => r.opinion.file);
  assert.equal(files.length, 2);
  assert.notEqual(files[0], files[1]);
  for (const f of files) assert.ok(fs.existsSync(f));
  // 화면에서 두 의안을 폴더 이름으로 가리고, 한쪽을 다 빼도 다른 쪽 파일 이름은 그대로
  const { opinionRecord, rewriteOpinions } = await import('../src/opinion/index.js');
  const list = opinionRecord(rs, dir);
  assert.match(list[0].name, /\(가의원안\)$/); assert.match(list[1].name, /\(나의원안\)$/);
  const again = rewriteOpinions(list, dir, path.join(tmp, 'two-again'), { drop: new Set(list[0].rows.map((_, k) => `0-${k}`)) });
  assert.equal(again[0], null); assert.equal(path.basename(again[1]), path.basename(files[1]));
  // 내 AI 키를 싣지 않는다
  const { wantsAiKey } = await import('../public/needs-ai.js');
  assert.equal(wantsAiKey('/api/jobs', { method: 'POST', body: { type: 'review', params: { base: 'a1', drop: [] } } }), false);
});
