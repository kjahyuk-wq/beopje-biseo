// 받아 둔 자료가 반쪽이거나 안내 화면이어도 그대로 굳지 않는다 (2026. 12. 24.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cache-'));
process.env.LAW_CACHE_DIR = dir;
process.env.LAW_OC = 'test';
process.env.LAW_GAP_MS ??= '0';
delete process.env.LAW_OFFLINE;
delete process.env.ASSEMBLY_KEY;
const { writeWhole, readWhole } = await import('../src/config.js');
const { getOldAndNew, getAnnex } = await import('../src/law/api.js');
const { callAssembly, billDocs, SERVICE } = await import('../src/law/assembly.js');
const { parseBody } = await import('../src/law/elis.js');
const files = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((x) => x.isFile()).map((x) => path.join(d, x.name)) : []);
const reply = (t, fn) => t.mock.method(globalThis, 'fetch', async (u) => { const r = fn(String(u)); if (r instanceof Error) throw r; return new Response(r); });

test('통째로 적기: 임시 파일이 남지 않고, 깨진 파일은 없는 것으로', () => {
  const f = path.join(dir, 'x', 'a.json');
  writeWhole(f, '{"a":1}');
  assert.deepEqual([readWhole(f), fs.readdirSync(path.dirname(f))], [{ a: 1 }, ['a.json']]);
  fs.writeFileSync(f, '{"a":');
  assert.equal(readWhole(f), undefined);
});

test('법제처 응답 저장본이 반쪽이면 오류를 내지 않고 다시 받는다', async (t) => {
  let n = 0;
  reply(t, () => { n++; return '{"OldAndNewLawSearch":{"totalCnt":"0"}}'; });
  assert.equal(await getOldAndNew('없는법'), null);
  for (const f of files(dir)) fs.writeFileSync(f, '{"OldAnd');
  assert.equal(await getOldAndNew('없는법'), null);
  assert.equal(n, 2);
});

test('별표 대신 안내 화면이 오면 저장하지 않는다', async (t) => {
  reply(t, () => '<!DOCTYPE html><html>점검 중</html>');
  await assert.rejects(getAnnex('https://www.law.go.kr/flDownload.do?flSeq=1'), /안내 화면/);
  assert.equal(files(path.join(dir, 'annex')).length, 0);
});

test('국회 자료: 다시 받지 못하면 지난번 것으로, 문서 주소 없는 화면은 저장하지 않는다', async (t) => {
  let down = false, page = '<p>점검</p>';
  reply(t, (u) => (down ? new Error('끊김') : /billInfo/.test(u) ? page : JSON.stringify({ [SERVICE.bill]: [{ head: [{ list_total_count: 1 }] }, { row: [{ BILL_NO: '1' }] }] })));
  const ask = () => callAssembly(SERVICE.bill, { BILL_NO: '1' });
  assert.equal((await ask()).rows.length, 1);
  assert.deepEqual(await billDocs('PRC_A1'), []);
  assert.equal(files(path.join(dir, 'assembly', 'docs')).length, 0);
  const old = new Date(Date.now() - 3 * 864e5);
  for (const f of files(path.join(dir, 'assembly'))) fs.utimesSync(f, old, old);
  down = true;
  assert.equal((await ask()).rows.length, 1);
  await assert.rejects(billDocs('PRC_A1'), /끊김/);
});

test('훈령 본문: 조문 안에 <div>가 있어도 그 뒤 항까지 읽는다', () => {
  const html = '<div class="txt" id="1"><strong class="color-jo">제1조(목적)</strong> 가<div>표</div>② 나</div><div class="txt" id="2"><strong class="color-jo">제2조(정의)</strong> 다</div>';
  assert.deepEqual(parseBody(html).articles.map((a) => a.text), ['제1조(목적) 가 표 ② 나', '제2조(정의) 다']);
});
