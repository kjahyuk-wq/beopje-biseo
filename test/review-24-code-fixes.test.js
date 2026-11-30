// 24차 코드 검토(2026. 10. 26.)에서 고친 것 — 올린 파일 읽기 상한(K1), AI 캐시 순서(K3), setup의 $ 값(K4), 용어 사전 빈 낱말(K5),
// 저장본 메모리(K6), 겹친 작업(K7), 관리자 잠금(K8), 작업 단위 대체 응답 수·ELIS 간격(K9), 작은 오류(K10), 개발 스크립트(K11), 시험 흔적(K12)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { hwpxBlocks } from '../src/extract/hwpx.js';
import { readXlsxRows } from '../src/extract/xlsx.js';
import { readZipEntries } from '../src/extract/zip.js';
import { readHwpx } from '../src/hwpx/package.js';
import { parseDelegationList } from '../src/delegation/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = (name) => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ra24-')), name);

/** 시험용 zip — files: [[이름, 글 또는 Buffer, 압축?]] */
function mkzip(files) {
  const locals = [], cens = [];
  let off = 0;
  for (const [n, s, deflate] of files) {
    const raw = Buffer.isBuffer(s) ? s : Buffer.from(s);
    // deflate: true면 여기서 압축, Buffer면 미리 압축해 둔 것
    const d = Buffer.isBuffer(deflate) ? deflate : deflate ? zlib.deflateRawSync(raw, { level: 9 }) : raw;
    const nb = Buffer.from(n), crc = 0;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(deflate ? 8 : 0, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(d.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nb.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(deflate ? 8 : 0, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(d.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nb, d); cens.push(ch, nb); off += 30 + nb.length + d.length;
  }
  const cen = Buffer.concat(cens), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cen.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cen, e]);
}
const cellXml = (span, addr = 0) => `<hp:p><hp:run><hp:tbl><hp:tr><hp:tc><hp:subList><hp:p><hp:run><hp:t>가</hp:t></hp:run></hp:p></hp:subList><hp:cellAddr colAddr="${addr}" rowAddr="0"/><hp:cellSpan colSpan="${span}" rowSpan="1"/></hp:tc></hp:tr></hp:tbl></hp:run></hp:p>`;
const hwpx = (body) => mkzip([['Contents/section0.xml', `<hs:sec>${body}</hs:sec>`]]);
const xlsx = (sheet) => mkzip([
  ['xl/workbook.xml', '<workbook><sheets><sheet name="a" r:id="rId1"/></sheets></workbook>'],
  ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'],
  ['xl/worksheets/sheet1.xml', sheet],
]);

test('K1: HWPX 표 칸 병합 값(colSpan·colAddr)이 터무니없으면 멈추지 않고 쉬운 오류로 거절', () => {
  const t0 = Date.now();
  assert.throws(() => hwpxBlocks(hwpx(cellXml(100_000_000))), (e) => /표 형식이 이상해서 읽지 않았습니다/.test(e.message) && e.code === 'DOC_LIMIT');
  assert.throws(() => hwpxBlocks(hwpx(cellXml(60_000_000).repeat(4))), /표 형식이 이상해서/);
  assert.throws(() => hwpxBlocks(hwpx(cellXml(1, 99_999_999))), /표 형식이 이상해서/);
  assert.ok(Date.now() - t0 < 2000, '바로 거절');
  // 보통 병합은 그대로
  const b = hwpxBlocks(hwpx(cellXml(3)));
  assert.deepEqual(b[0].rows[0].map((c) => c.join('')), ['가', '가', '가']);
});

test('K1: HWPX 표 칸 합계 상한 — 상한 안의 병합이라도 수만 개를 쌓으면 거절', () => {
  // 행 하나 500칸 × 표 4,100개 = 205만 칸 > 200만
  assert.throws(() => hwpxBlocks(hwpx(cellXml(500).repeat(4100))), /표 칸이 모두/);
});

test('K1: 엑셀 병합 범위(A1:A2000000000)·긴 칸 주소로 멈추지 않음', () => {
  const t0 = Date.now();
  const merge = `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>법</t></is></c></row><row r="2"><c r="B2" t="inlineStr"><is><t>x</t></is></c></row></sheetData><mergeCells><mergeCell ref="A1:A2000000000"/></mergeCells></worksheet>`;
  const rows = readXlsxRows(xlsx(merge));
  assert.deepEqual(rows[1], ['법', 'x'], '실제 있는 행까지만 채움');
  assert.ok(Date.now() - t0 < 1000);
  const wide = `<worksheet><sheetData><row r="1"><c r="AZZZZZ1" t="inlineStr"><is><t>법</t></is></c></row></sheetData></worksheet>`;
  assert.throws(() => readXlsxRows(xlsx(wide)), /표 형식이 이상해서/);
  // 서식만 입힌 먼 빈 칸(XFD1)은 건너뜀 — 행이 1만 6천 칸으로 부풀지 않음
  const styled = `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>법</t></is></c><c r="XFD1" s="3"/></row></sheetData></worksheet>`;
  assert.deepEqual(readXlsxRows(xlsx(styled)), [['법']]);
  // 위임사항 목록에서는 “파일이 깨졌을 수 있다”로 감싸지 않고 상한 안내 그대로
  assert.throws(() => parseDelegationList(xlsx(wide)), (e) => /표 형식이 이상해서/.test(e.message) && !/깨졌거나/.test(e.message));
});

test('K1: zip 풀린 크기 합계 상한 — 2MB 남짓 HWPX가 1.7GB로 풀리지 않음 (서식 읽기 readHwpx)', () => {
  const big = Buffer.alloc(49 * 1024 * 1024, 0x20);
  const packed = zlib.deflateRawSync(big, { level: 9 });
  const files = Array.from({ length: 6 }, (_, i) => [`Contents/section${i}.xml`, big, packed]);
  const file = tmp('bomb.hwpx');
  fs.writeFileSync(file, mkzip(files));
  assert.ok(fs.statSync(file).size < 1024 * 1024);
  const before = process.memoryUsage().rss;
  const pkg = readHwpx(file); // 항목은 쓸 때 푼다
  assert.throws(() => pkg.entries.map((e) => e.data), /합계 200MB 넘음/);
  assert.ok(process.memoryUsage().rss - before < 600 * 1024 * 1024);
  assert.throws(() => hwpxBlocks(fs.readFileSync(file)), /합계 200MB 넘음/);
  // 항목 수 상한
  assert.throws(() => readZipEntries(mkzip([['a', 'x'], ['b', 'y']]), { entry: 1e6, total: 1e6, entries: 1 }), /항목이 너무 많아/);
});

test('K1/D5: 범위 밖 문자 참조(&#99999999;)에서 RangeError 없이 글자 그대로, 엑셀은 16진 참조도 품', () => {
  const b = hwpxBlocks(hwpx('<hp:p><hp:run><hp:t>가&#99999999;나&#xAC00;</hp:t></hp:run></hp:p>'));
  assert.equal(b[0].text, '가&#99999999;나가');
  const rows = readXlsxRows(xlsx('<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>&#99999999;&#xAC00;</t></is></c></row></sheetData></worksheet>'));
  assert.deepEqual(rows, [['&#99999999;가']]);
});

test('K3: 의견조회 AI 답이 형식 검사에 걸리면 캐시에 쓰지 않음 — 다시 돌리면 AI를 다시 불러 성공', async () => {
  const { draftContentOpinions } = await import('../src/opinion/ai-opinion.js');
  const EV = { bill: { title: '시험법 일부개정법률안', reason: '…' }, items: [{ id: 'B1', where: '제1조', type: 'amend', text: '…', tags: [] }], ordinances: [] };
  let calls = 0, good = false;
  const llm = { name: 'mock', model: `k3-${process.pid}-${Date.now()}`, async generateJson() {
    calls++;
    return good ? { data: { need_reply: false, summary: 's', departments: [], opinions: [] }, model: 'm', provider: 'mock' } : { data: { need_reply: true }, model: 'm', provider: 'mock' };
  } };
  await assert.rejects(draftContentOpinions(EV, llm), /LLM 응답 형식 오류/);
  good = true;
  const r = await draftContentOpinions(EV, llm);
  assert.equal(calls, 2, '틀린 답을 캐시에서 다시 읽지 않고 AI를 다시 부름');
  assert.equal(r.cached, false);
  assert.equal((await draftContentOpinions(EV, llm)).cached, true, '바른 답은 저장');
});

test('K12/D7: 시험 중 AI 답 캐시는 저장소 out/.cache가 아니라 임시 폴더, 깨진 캐시 파일은 없는 것으로', async () => {
  const { llmCacheDir, readLlmCache, writeLlmCache } = await import('../src/llm/cache.js');
  const dir = llmCacheDir('llm');
  assert.ok(!path.resolve(dir).startsWith(path.join(ROOT, 'out')), dir);
  assert.ok(path.resolve(dir).startsWith(path.resolve(os.tmpdir())));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'half.json'), '{"data":{"need');
  assert.equal(readLlmCache(dir, 'half'), null);
  writeLlmCache(dir, 'ok', { data: 1 });
  assert.deepEqual(readLlmCache(dir, 'ok'), { data: 1, cached: true });
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), [], '임시 파일이 남지 않음');
});

test('K4: npm run setup이 값 속 $ 기호를 그대로 저장 ($$·$&·$\')', async () => {
  const { envSet, envGet, adminKeyProblem } = await import('../scripts/setup-env.js');
  const base = 'LAW_OC=\n# ADMIN_KEY=\nPORT=3000\n';
  for (const v of ['pa$$word12', "ab$'cd1234", 'x$&y-12345', 'q$`w$1-9999']) {
    const t = envSet(base, 'ADMIN_KEY', v);
    assert.equal(envGet(t, 'ADMIN_KEY'), v);
    assert.match(t, /PORT=3000/);
  }
  // K8: 관리자 암호 길이 안내
  assert.match(adminKeyProblem('short'), /8자 이상/);
  assert.equal(adminKeyProblem('long-enough-1'), '');
  assert.equal(adminKeyProblem(''), '');
});

test('K8: 관리자 암호를 거듭 틀리면 잠금이 1분 → 5분 → 30분으로 늘어남', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-26T00:00:00Z') });
  const prev = process.env.ADMIN_KEY;
  process.env.ADMIN_KEY = 'right-key-123';
  try {
    const { login, LOCK_STEPS } = await import('../src/admin.js');
    const ip = `k8-${process.pid}`;
    const fail5 = () => { for (let i = 0; i < 5; i++) assert.match(login('wrong', '시험', ip).error, /맞지 않습니다/); };
    const waitSec = () => +login('wrong', '시험', ip).error.match(/(\d+)초 뒤/)[1];
    fail5();
    assert.equal(waitSec(), 60);
    t.mock.timers.tick(LOCK_STEPS[0] + 1000);
    fail5();
    assert.equal(waitSec(), 300);
    t.mock.timers.tick(LOCK_STEPS[1] + 1000);
    fail5();
    assert.equal(waitSec(), 1800);
    t.mock.timers.tick(LOCK_STEPS[2] + 1000);
    fail5();
    assert.equal(waitSec(), 1800, '그 뒤로는 30분씩');
    // 다른 곳(IP)은 잠기지 않음, 맞으면 풀림
    assert.ok(login('right-key-123', '시험', `${ip}-b`).token);
  } finally {
    if (prev === undefined) delete process.env.ADMIN_KEY; else process.env.ADMIN_KEY = prev;
  }
});

test('K8: 전국 현황은 다른 기관 화면 검진의 작업 번호 주소(/jobs/<id>/…)를 내보내지 않음', async () => {
  const { buildStats } = await import('../src/checkup/stats.js');
  const r = (org) => ({ home: { org, level: 'sido' }, date: '2026-10-20', ordinances: 10, citations: 1, issues: [], gaps: [], summary: { high: 1, medium: 0, byType: {}, ordinancesHit: 1 } });
  const entries = [
    { result: r('대전광역시'), source: { kind: 'job', id: 'abc123', report: '/jobs/abc123/x.html' } },
    { result: r('세종특별자치시'), source: { kind: 'job', id: 'def456', report: '/jobs/def456/y.html' } },
  ];
  const s = buildStats(entries, { org: '대전광역시' });
  const by = Object.fromEntries(s.orgs.map((o) => [o.org, o.report]));
  assert.equal(by['대전광역시'], '/jobs/abc123/x.html', '우리 기관은 그대로');
  assert.equal(by['세종특별자치시'], `/stats/report/${encodeURIComponent('세종특별자치시')}`);
  assert.ok(!JSON.stringify(s).includes('def456'));
});

test('K7: 같은 요청(기관·종류·입력·파일)이 진행 중이면 같은 작업으로 알아봄', async () => {
  const { jobFingerprint, sameRunningJob } = await import('../src/job-key.js');
  const body = { type: 'amend', params: { ordinance: '대전광역시 시험 조례', billFile: 'a.hwpx' }, files: [{ path: 'a.hwpx', data: 'QUJD' }] };
  const fp = jobFingerprint('대전광역시', body);
  assert.equal(fp, jobFingerprint('대전광역시', structuredClone(body)));
  assert.notEqual(fp, jobFingerprint('세종특별자치시', body), '다른 기관');
  assert.notEqual(fp, jobFingerprint('대전광역시', { ...body, files: [{ path: 'a.hwpx', data: 'QUJE' }] }), '다른 파일 내용');
  const jobs = new Map([['x1', { id: 'x1', status: 'done', fingerprint: fp }], ['x2', { id: 'x2', status: 'running', fingerprint: fp }]]);
  assert.equal(sameRunningJob(jobs, fp)?.id, 'x2');
  jobs.get('x2').status = 'done';
  assert.equal(sameRunningJob(jobs, fp), undefined, '끝난 작업이면 새로 만든다');
  assert.ok(jobFingerprint('대전광역시', { type: 'checkup', files: 'x' }), '파일 칸이 이상해도 오류 없음');
});

test('K6: 법제처 저장본은 통째로 해석하지 않고 자리만 적어 두었다가 쓸 때 하나씩 — 값은 통째 해석과 같음', async () => {
  const { indexSnapshot, SNAPSHOT_FILE, SNAPSHOT_META } = await import('../src/law/api.js');
  // 따옴표·역빗금·쉼표가 든 글
  const small = { date: '2026-01-01', data: { a1: '{"x":"a\\",\\"b"}', b2: 'end\\', c3: '",","', d4: '{"k":"}},\\"annex\\":{"}' }, annex: { z: 'QUJD' } };
  const sx = indexSnapshot(Buffer.from(JSON.stringify(small)));
  for (const [k, v] of Object.entries(small.data)) assert.equal(sx.data(k), v, k);
  assert.equal(sx.annex('z'), 'QUJD');
  assert.equal(sx.data('없음'), undefined);
  assert.equal(sx.count, 4);
  // 모양이 다르면 null(→ 통째 해석)
  assert.equal(indexSnapshot(Buffer.from(JSON.stringify({ data: {}, date: 'x' }))), null);
  assert.equal(indexSnapshot(Buffer.from(JSON.stringify({ date: 'x', data: {} }))), null);
  // 실제 저장본: 건수·날짜가 meta와 같고, 자리 적기 뒤 힙이 거의 늘지 않음
  const raw = zlib.gunzipSync(fs.readFileSync(SNAPSHOT_FILE));
  const h0 = process.memoryUsage().heapUsed;
  const ix = indexSnapshot(raw);
  assert.ok(process.memoryUsage().heapUsed - h0 < 60 * 1024 * 1024);
  const meta = JSON.parse(fs.readFileSync(SNAPSHOT_META, 'utf8'));
  assert.equal(ix.date, meta.date);
  assert.equal(ix.count, meta.count);
});

test('K10: 영문 끝 글자 받침 — URL로·HTML로·CCTV를·PDF를, m은 ㅁ·n은 ㄴ', async () => {
  const { euroRo, eulReul, finalConsonant, iGa } = await import('../src/ordinance/josa.js');
  assert.equal(euroRo('URL'), '로');
  assert.equal(euroRo('HTML'), '로');
  assert.equal(euroRo('XR'), '로');
  assert.equal(euroRo('CCTV'), '로');
  assert.equal(euroRo('RAM'), '으로');
  assert.equal(finalConsonant('RAM'), 'ㅁ');
  assert.equal(finalConsonant('SNS'), '');
  assert.equal(finalConsonant('LAN'), 'ㄴ');
  assert.equal(eulReul('URL'), '을'); // 을/를·이/가는 받침이 있기만 하면 그대로
  assert.equal(iGa('PDF'), '가');
});

test('K10: 별표 이름 “별표 1(2)”를 정규식에 그대로 넣지 않음 — “별표 12”를 인용한 조를 관계법령 근거로 잘못 고르지 않음', async () => {
  const { coverLawsFor } = await import('../src/amend-cli.js');
  const art = (jo, title, text) => ({ jo, joSub: 0, title, units: [{ text }] });
  const st = { articles: [art(1, '목적', '이 조례는 시설 사용에 관하여 정한다.'), art(5, '사용료', '사용료는 별표 12와 같다. 「지방재정법」에 따른다.'), art(6, '감면', '감면은 별표 1(2)에 따른다. 「지방세법」에 따른다.')] };
  const names = await coverLawsFor(st, [], [], { annexLabels: ['별표 1(2)'], lookup: async (n) => n });
  const flat = JSON.stringify(names);
  assert.match(flat, /지방세법/);
  assert.doesNotMatch(flat, /지방재정법/);
});

test('K10: 같은 조의 제목·문구 지시는 지시 순서와 관계없이 같은 개정문', async () => {
  const { structureOrdinance } = await import('../src/ordinance/structure.js');
  const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
  const { buildAmendment } = await import('../src/ordinance/render.js');
  const st = structureOrdinance({ name: '시험 조례', articles: [{ jo: 5, joSub: 0, label: '제5조', title: '위원회', text: '제5조(위원회) 시장은 시험위원회를 둔다.' }], annexes: [], addenda: [] });
  const T = { type: 'title', target: '제5조', replace: '시험심의위원회' };
  const R = { type: 'replace', target: '제5조', find: '시험위원회', replace: '시험심의위원회' };
  const out = [[T, R], [R, T]].map((edits) => buildAmendment(st.name, applyEdits(st, validateEdits(st, edits).ok)).join('\n'));
  assert.equal(out[0], out[1]);
});

test('K10: 명령줄 --html 값이 빠지면 TypeError 대신 사용법', () => {
  for (const args of [['x.hwpx', '--html'], ['x.hwpx', '--html', '--json']]) {
    const r = spawnSync(process.execPath, ['src/cli.js', ...args], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /--html 뒤에 보고서 파일 이름/);
    assert.doesNotMatch(r.stderr, /TypeError/);
  }
});

test('K11: build-snapshot은 LAW_CACHE_DIR를 따르고, elis: 줄을 “캐시에 없음”으로 세지 않음', async () => {
  const { cacheDir, collectSnapshot } = await import('../scripts/build-snapshot.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ra24-snap-'));
  assert.equal(cacheDir({ LAW_CACHE_DIR: dir }), path.resolve(dir));
  assert.equal(cacheDir({}), path.join(ROOT, 'out', '.cache'));
  fs.writeFileSync(path.join(dir, 'k1.json'), '{"a":"http://x/?OC=secret&b=1"}');
  fs.mkdirSync(path.join(dir, 'annex'));
  fs.writeFileSync(path.join(dir, 'annex', 'z9.bin'), 'ABC');
  const r = collectSnapshot(['k1', 'k2', 'annex:z9', 'elis:e1', 'elis:e2'], dir, { data: { old: '1' } });
  assert.deepEqual(Object.keys(r.data).sort(), ['k1', 'old']);
  assert.match(r.data.k1, /OC=\*\*\*/);
  assert.equal(r.annex.z9, Buffer.from('ABC').toString('base64'));
  assert.equal(r.missing, 1, 'k2만 없음');
  assert.equal(r.elis, 2);
});

test('K11: build-elis-snapshot은 기존 저장본의 다른 기관을 지우지 않고 합침', async () => {
  const { mergeElisSnapshot } = await import('../scripts/build-elis-snapshot.js');
  const old = { date: '2026-10-26', orgs: ['대전광역시'], data: { a: 1, b: 2 } };
  const m = mergeElisSnapshot(old, { date: '2026-10-27', orgs: ['세종특별자치시'], data: { b: 3, c: 4 } });
  assert.deepEqual(m, { date: '2026-10-27', orgs: ['대전광역시', '세종특별자치시'], data: { a: 1, b: 3, c: 4 } });
  assert.deepEqual(mergeElisSnapshot(null, { date: 'd', orgs: ['x'], data: {} }).orgs, ['x']);
});

test('K11: 일괄 검진 이어 가기는 판정한 날(judgedAt)을 파일 끝만 읽어 봄 — --rejudge도 이어 갈 수 있게', async () => {
  const { judgedOn } = await import('../src/checkup/stats.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ra24-batch-'));
  const f1 = path.join(dir, 'a.json');
  fs.writeFileSync(f1, JSON.stringify({ date: '2026-10-07', big: 'x'.repeat(100000), judgedAt: '2026-10-26' }));
  assert.equal(judgedOn(f1), '2026-10-26', '다시 판정한 날 (검진일은 옛 날짜)');
  const f2 = path.join(dir, 'b.json');
  fs.writeFileSync(f2, JSON.stringify({ date: '2026-10-07', x: 1 }));
  assert.equal(judgedOn(f2), '2026-10-07', '예전 파일은 검진일');
  fs.writeFileSync(path.join(dir, 'c.json'), '{"date":');
  assert.equal(judgedOn(path.join(dir, 'c.json')), null);
  assert.equal(judgedOn(path.join(dir, '없음.json')), null);
});

test('K13: 조례 안 인용 점검은 이미 구조화한 것을 넘겨 받아도 결과가 같음 (자치법규마다 두 번 구조화하지 않음)', async () => {
  const { selfRefsOf, docIndex, selfRefCollector } = await import('../src/checkup/selfref.js');
  const { structureOrdinance } = await import('../src/ordinance/structure.js');
  const ord = { name: '대전광역시 시험 조례', mst: '1', articles: [
    { jo: 1, joSub: 0, label: '제1조', title: '목적', text: '제1조(목적) 이 조례는 시험에 관하여 정한다.' },
    { jo: 2, joSub: 0, label: '제2조', title: '지원', text: '제2조(지원) ① 시장은 제9조에 따라 지원할 수 있다. ② 제1항제3호의 경우에도 같다.' },
  ], annexes: [], addenda: [] };
  const st = structureOrdinance(ord);
  const a = selfRefsOf(ord);
  const b = selfRefsOf(ord, docIndex(ord, st), st);
  assert.ok(a.length >= 1, '없는 조·호를 가리킨 곳');
  assert.deepEqual(b, a);
  const c = selfRefCollector();
  c.add(ord, { name: ord.name, mst: ord.mst });
  assert.deepEqual(c.groups()[0].items.filter((x) => x.kind === 'self'), a.filter((x) => x.kind === 'self').sort((x, y) => (x.verdict === 'sure' ? 0 : 1) - (y.verdict === 'sure' ? 0 : 1)));
});

/** 새 프로세스에서 모듈 코드 돌리기 (환경변수를 모듈을 불러오기 전에 정해야 하는 것) */
function runChild(code, env) {
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: ROOT, encoding: 'utf8', timeout: 120000, env: { ...process.env, ...env } });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split('\n').at(-1));
}

test('K9: 법제처 대체 응답 수는 작업마다 따로 세고, 화면 알약은 최근 10분 것만', () => {
  const out = runChild(`
    globalThis.fetch = async () => { throw new Error('fetch failed'); };
    const { trackFallback, lawFallback } = await import('./src/law/api.js');
    const { findLocalRules } = await import('./src/procedure/local-rules.js');
    const [a, b] = await Promise.all([trackFallback(() => findLocalRules('대전광역시')), trackFallback(async () => { await new Promise((r) => setTimeout(r, 50)); return 1; })]);
    const now = lawFallback().count;
    const real = Date.now; Date.now = () => real() + 11 * 60_000;
    console.log(JSON.stringify({ a: a.fallback.count, b: b.fallback.count, now, later: lawFallback().count }));`,
  { LAW_OC: 'test-oc', LAW_OFFLINE: '', LAW_CACHE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'ra24-law-')) });
  assert.ok(out.a > 0, '저장본으로 답한 수');
  assert.equal(out.b, 0, '동시에 돈 다른 작업에는 섞이지 않음');
  assert.equal(out.now, out.a);
  assert.equal(out.later, 0, '10분 지나면 알약이 사라짐');
});

test('K9: ELIS 요청은 동시 작업끼리도 한 줄로 — 0.6초 간격, 겹치지 않음', () => {
  const out = runChild(`
    const log = [];
    let busy = 0, overlap = 0;
    const page = (body) => '<html><title>자치법규 본문</title><input name="_csrf" value="T"/>' + body + '</html>';
    globalThis.fetch = async (url) => {
      if (busy++) overlap++;
      log.push(Date.now());
      await new Promise((r) => setTimeout(r, 30));
      busy--;
      const body = String(url).includes('selectAlrBdtOne') ? '<div class="title-area"><strong class="tit">시험 훈령</strong></div><div class="txt" id="1"><strong class="color-jo">제1조(목적)</strong> 이 훈령은 시험한다.</div>' : '';
      return new Response(page(body), { status: 200 });
    };
    const { getDirective } = await import('./src/law/elis.js');
    const items = [1, 2, 3, 4].map((n) => ({ alrNo: 'A' + n, histNo: 'H' + n, name: '시험 훈령 ' + n, kind: '훈령', org: '대전광역시' }));
    const r = await Promise.all(items.map(getDirective));
    const gaps = log.slice(1).map((t, i) => t - log[i]);
    console.log(JSON.stringify({ n: r.filter((x) => x.articles.length === 1).length, calls: log.length, minGap: Math.min(...gaps), overlap }));`,
  { LAW_OC: 'test-oc', LAW_OFFLINE: '', ELIS: '1', LAW_CACHE_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'ra24-elis-')) });
  assert.equal(out.n, 4);
  assert.equal(out.overlap, 0);
  assert.ok(out.minGap >= 590, `간격 ${out.minGap}ms`);
});
