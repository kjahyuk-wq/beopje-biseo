// 필수 자치법규 마련현황(법제처, 2026. 12. 16.) — 저장 파일(.xls) 읽기, 꼴이 바뀌면 오류, 저장·하루 한 번 받기, 요약. 실제 법제처는 부르지 않는다
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mandatory-'));
process.env.MANDATORY_DIR = TMP;
const { readXlsRows } = await import('../src/extract/xls.js');
const M = await import('../src/law/mandatory.js');

// 법제처 ‘저장’ 단추로 받은 대전광역시 본청 파일 그대로(2026. 12. 16.) — 법령·자치법규 이름과 날짜만 있고 개인정보 없음
const XLS = zlib.gunzipSync(fs.readFileSync(new URL('./fixtures/mandatory-daejeon-bonchung.xls.gz', import.meta.url)));

test('xls 읽기 — 머리줄과 461줄, 글 목록(SST)이 여러 조각으로 나뉜 것까지', () => {
  const rows = readXlsRows(XLS);
  assert.equal(rows.length, 462);
  assert.deepEqual(rows[0], ['법령명', '법령조문', '공포일', '시행일', '지자체명', '개선여부', '자치법규명', '조문', '공포일', '시행일']);
  assert.equal(rows[1][6], '대전광역시 가축방역심의회 구성 및 운영에 관한 조례');
  // 파일 뒤쪽 글(SST CONTINUE 뒤)도 깨지지 않게
  assert.ok(rows.some((r) => r[0] === '하천의 유지ㆍ보수 및 안전점검에 관한 규칙'));
});

test('항목 — 대전 본청 461건 중 440건 마련, 미마련 21건(같은 조 두 줄은 목록에서 하나로)', () => {
  const items = M.parseMandatoryFile(XLS);
  const data = { sido: '대전', sidoName: '대전광역시', fetchedDay: '2026-12-16', items };
  const [bon] = M.mandatoryPlaces(data);
  assert.deepEqual(bon, { place: '본청', total: 461, done: 440, missing: 21, rate: 95.4 });
  const v = M.mandatoryView(data, '본청');
  assert.equal(v.missing.length, 20);
  assert.equal(v.merged, 1);
  const first = v.missing[0];
  assert.deepEqual([first.law, first.at, first.title, first.lawEffective], ['건축법', '제61조', '일조 등의 확보를 위한 건축물의 높이 제한', '2026-11-12']);
  assert.ok(v.missing.some((x) => x.law === '지방공무원 적극행정 운영규정' && x.at === '제17조의2'));
  assert.match(v.source.contact, /044-200-6746/);
  // 없는 곳을 고르면 첫 곳(본청)
  assert.equal(M.mandatoryView(data, '없는구').place, '본청');
});

test('조문 나누기 — 겹괄호와 ‘의’ 조', () => {
  assert.deepEqual(M.splitArticle('제27조((건축물관리자의 제설 책임))'), { at: '제27조', title: '건축물관리자의 제설 책임' });
  assert.deepEqual(M.splitArticle('제71조의8(지역혁신중심 대학지원체계)'), { at: '제71조의8', title: '지역혁신중심 대학지원체계' });
  assert.deepEqual(M.splitArticle('부칙'), { at: '부칙', title: '' });
});

test('꼴이 바뀌면 조용히 0건이 아니라 오류', () => {
  assert.throws(() => M.parseMandatoryFile(Buffer.from('<html><body>안내 화면</body></html>')), /엑셀 대신/);
  assert.throws(() => M.parseMandatoryRows([['법령명', '조문']]), /칸이 바뀌었습니다/);
  const head = readXlsRows(XLS)[0];
  assert.throws(() => M.parseMandatoryRows([head]), /줄이 하나도 없습니다/);
  assert.throws(() => M.parseMandatoryRows([head, ['건축법', '제1조', '', '', '본청', '모름']]), /개선여부 값이 낯섭니다/);
});

test('주소 — 시·도 하나에 한 번(본청과 시·군·구 모두), 코드 없는 시·도는 오류', () => {
  assert.equal(M.mandatoryUrl('대전'), 'https://www.law.go.kr/ordinDelAreaPop.do?orgCd=6300000&fsOrgCd=6300000&ordinGubun=compulsory&orgGubun=siDo&rprYn=&save=save');
  assert.throws(() => M.sidoCode('전남광주'), /한 기관으로 받을 수 없습니다/);
  assert.equal(M.placeOfHome({ sigungu: '유성구' }), '유성구');
  assert.equal(M.placeOfHome({ sigungu: null }), '본청');
});

test('받기 — 오늘 받은 것이 있으면 다시 부르지 않고, 실패하면 저장하지 않는다', async () => {
  let calls = 0;
  const get = async (url) => { calls++; assert.match(url, /^https:\/\/www\.law\.go\.kr\/ordinDelAreaPop\.do\?/); return XLS; };
  const a = await M.refreshMandatory('대전', { get });
  assert.equal(a.items.length, 461);
  assert.equal(calls, 1);
  await M.refreshMandatory('대전', { get });
  assert.equal(calls, 1, '같은 날 두 번째는 저장본');
  await M.refreshMandatory('대전', { get, force: true });
  assert.equal(calls, 2);
  assert.equal(M.loadMandatory('대전').items.length, 461);
  // 실패 — 저장본은 그대로
  await assert.rejects(M.refreshMandatory('세종', { get: async () => Buffer.from('<html>점검 중</html>') }), /엑셀 대신/);
  assert.equal(M.loadMandatory('세종'), null);
  // 7일 넘은 저장본은 보여 주지 않는다
  const later = new Date(Date.parse(a.fetchedDay) + 8 * 864e5).toISOString().slice(0, 10);
  assert.equal(M.loadMandatory('대전', { today: later }), null);
  assert.ok(M.loadMandatory('대전', { today: later, any: true }));
});

test('MCP checkup_summary 덧붙임 — 받아 둔 것만, 우리 기관 곳의 마련률과 미마련 목록', async () => {
  const { mandatoryOut } = await import('../src/mcp/tools.js');
  const { resolveHome } = await import('../src/home.js');
  const data = { sido: '대전', sidoName: '대전광역시', fetchedDay: '2026-12-16', items: M.parseMandatoryFile(XLS) };
  const o = mandatoryOut(resolveHome('대전광역시'), data).법제처_필수_자치법규_마련현황;
  assert.equal(o.기관, '대전광역시 본청');
  assert.equal(o.마련률, '95.4%');
  assert.equal(o.미마련, 21);
  assert.equal(o.미마련_목록.length, 20);
  assert.match(o.주의, /기준이 달라/);
  // 이 파일에 없는 구(본청만 든 파일) — 덧붙이지 않는다. 받아 둔 것이 없어도 마찬가지
  assert.deepEqual(mandatoryOut(resolveHome('대전 유성구'), data), {});
  assert.deepEqual(mandatoryOut(resolveHome('대전광역시'), null), {});
});

test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));
