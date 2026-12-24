// 속도 — 법령 전체 목록 한 번으로 확인(src/law/api.js useLawIndex)과 화면 파일 압축ㆍ재사용(src/server.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'law-index-'));
process.env.LAW_CACHE_DIR = dir;
process.env.LAW_OC = 'dummy';
delete process.env.LAW_OFFLINE; delete process.env.LAW_CACHE_ANY; delete process.env.LAW_RECORD; delete process.env.LAW_INDEX;
const { useLawIndex, findExactLaw, upcomingVersions, spreadTtl, cacheTtlOf } = await import('../src/law/api.js');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const row = (mst, name, ef) => ({ 법령일련번호: String(mst), 법령ID: `id${mst}`, 법령명한글: name, 시행일자: ef, 공포일자: ef, 제개정구분명: '일부개정' });
const laws = [row(1, '가나 다라법', '20260101'), ...Array.from({ length: 3000 }, (_, i) => row(i + 10, `빈법${i}`, '20200101'))];
const soon = [row(2, '가나 다라법', '29990101')];
let calls = [], short = false;
globalThis.fetch = async (u) => {
  const p = Object.fromEntries(new URL(u).searchParams);
  calls.push(p);
  let body;
  if (p.MST) body = { 법령: { 기본정보: { 법령명_한글: '가나 다라법' }, 조문: { 조문단위: [{ 조문번호: '1', 조문여부: '조문', 조문제목: '목적', 조문내용: '제1조(목적) 이 법은 목적을 정한다.', 조문시행일자: '20260101' }] } } };
  else if (p.target === 'law') body = { LawSearch: { resultCode: '00', totalCnt: String(p.query ? 1 : laws.length), law: p.query ? [laws[0]] : short ? laws.slice(1) : laws } };
  else body = { LawSearch: { resultCode: '00', totalCnt: '1', law: soon } };
  return { ok: true, status: 200, text: async () => JSON.stringify(body) };
};

test('법령 전체 목록: 켜면 이름마다 묻지 않고, 온전하지 않으면 예전처럼 하나씩 묻는다', async () => {
  const logs = [];
  short = true;
  useLawIndex({ log: (s) => logs.push(s) });
  assert.equal((await findExactLaw('가나다라법')).mst, '1');
  assert.ok(calls.some((p) => p.target === 'law' && p.query), '온전하지 않은 목록은 쓰지 않는다');
  assert.match(logs.join(), /온전히 오지 않아/);
  assert.ok(!fs.existsSync(path.join(dir, 'law-index.json')));
});

test('법령 전체 목록: 현행 판과 시행 예정 판을 목록에서 찾고, 목록에 없는 이름은 검색한다', () => new Promise((resolve, reject) => {
  // 목록은 한 번 정하면 그 프로세스에서 이어 쓰므로 새 프로세스에서 본다
  const code = `
    const row=${row.toString()};const laws=[row(1,'가나 다라법','20260101'),...Array.from({length:3000},(_,i)=>row(i+10,'빈법'+i,'20200101'))];const soon=[{...row(2,'가나 다라법','29990101'),법령ID:'id1'}];const q=[];
    globalThis.fetch=async(u)=>{const p=Object.fromEntries(new URL(u).searchParams);if(p.query)q.push(p.query);
      const b=p.MST?{법령:{기본정보:{},조문:{조문단위:[{조문번호:'1',조문여부:'조문',조문내용:'제1조(목적) 글'}]}}}:{LawSearch:{resultCode:'00',totalCnt:String(p.query?0:p.target==='law'?laws.length:1),law:p.query?[]:p.target==='law'?laws:soon}};
      return {ok:true,status:200,text:async()=>JSON.stringify(b)}};
    const A=await import(${JSON.stringify(new URL('../src/law/api.js', import.meta.url).href)});A.useLawIndex();
    const l=await A.findExactLaw('가나다라법');const up=await A.upcomingVersions(l);const none=await A.findExactLaw('없는법');
    console.log(JSON.stringify({mst:l.mst,up:up.map(x=>x.mst),none,q}));`;
  const c = spawn(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, LAW_CACHE_DIR: path.join(dir, 'b') } });
  let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', () => {});
  c.on('error', reject);
  c.on('close', () => { try { assert.deepEqual(JSON.parse(out), { mst: '1', up: ['2'], none: null, q: ['없는법'] }); resolve(); } catch (e) { reject(e); } });
}));

test('본문 보관 기간은 7~14일로 흩고 검색은 12시간 그대로', () => {
  const body = cacheTtlOf('/DRF/lawService.do', { MST: '1' }), find = cacheTtlOf('/DRF/lawSearch.do', {});
  assert.equal(spreadTtl(body, '00000000aa'), body);
  assert.ok(spreadTtl(body, 'ffffffffaa') < body * 2 && spreadTtl(body, 'ffffffffaa') > body * 1.9);
  assert.equal(spreadTtl(find, 'ffffffff'), find);
});

test('화면 파일은 압축해 보내고, 그대로면 304로 답한다', async () => {
  const port = 41000 + (process.pid % 2000);
  const { default: http } = await import('node:http');
  const env = { ...process.env, PORT: String(port), HOST: '127.0.0.1', LAW_OFFLINE: '1', NOTICES_AUTO: '0', OPEN_BROWSER: '' };
  delete env.LAW_OC; delete env.OPEN_BROWSER;
  const srv = spawn(process.execPath, [fileURLToPath(new URL('../src/server.js', import.meta.url))], { env, stdio: 'ignore' });
  const get = (p, headers = {}) => new Promise((ok, no) => http.get({ host: '127.0.0.1', port, path: p, headers }, (r) => { const b = []; r.on('data', (d) => b.push(d)); r.on('end', () => ok({ status: r.statusCode, headers: r.headers, body: Buffer.concat(b) })); }).on('error', no));
  try {
    let a = null;
    for (let i = 0; i < 100 && !a; i++) { try { a = await get('/app.js', { 'accept-encoding': 'gzip, br' }); } catch { await new Promise((r) => setTimeout(r, 150)); } }
    assert.equal(a.headers['content-encoding'], 'gzip');
    const raw = fs.readFileSync(new URL('../public/app.js', import.meta.url));
    assert.ok(zlib.gunzipSync(a.body).equals(raw) && a.body.length < raw.length / 2);
    assert.equal((await get('/app.js', { 'if-none-match': a.headers.etag })).status, 304);
    const plain = await get('/app.js');
    assert.ok(plain.body.equals(raw) && !plain.headers['content-encoding']);
    assert.ok((await get('/app.js', { 'accept-encoding': 'gzip;q=0' })).body.equals(raw));
    const st = await get('/api/status', { 'accept-encoding': 'gzip' });
    assert.ok(JSON.parse(st.headers['content-encoding'] ? zlib.gunzipSync(st.body) : st.body));
    assert.equal(st.headers['cache-control'], 'no-store');
    assert.equal((await get('/../package.json')).status, 404);
  } finally { srv.kill(); }
});
