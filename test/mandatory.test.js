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
  // 전남광주통합특별시 — 법제처 마련현황은 새 코드 6130000 한 표에 본청·시·군·구가 모두 든다(2026. 12. 16. 확인). 자치법규 검색 코드(REGIONS.org)도 같다(2026. 12. 23.)
  assert.equal(M.mandatoryUrl('전남광주'), 'https://www.law.go.kr/ordinDelAreaPop.do?orgCd=6130000&fsOrgCd=6130000&ordinGubun=compulsory&orgGubun=siDo&rprYn=&save=save');
  assert.throws(() => M.sidoCode('없는도'), /알 수 없는 시·도/);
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

test('전남광주 — 본청에는 옛 광주·전남 표 안내, 시·군·구에는 없음. 셈은 줄 수, 미마련 목록만 같은 조를 하나로', async () => {
  const head = readXlsRows(XLS)[0];
  const row = (law, at, place, state, ord = '') => [law, at, '2026. 7. 1', '2026. 7. 1', place, state, ord, '', '', ''];
  // 법제처 표 꼴 그대로: 같은 곳·같은 조가 법령 판마다 두 줄 적힌 것(순천시 건축법 제61조 미마련 두 줄)
  const items = M.parseMandatoryRows([head,
    row('전남광주통합특별시 설치를 위한 특별법', '제10조(위원회)', '본청', '미개선'),
    row('지방자치법 시행령', '제71조(행정기구)', '본청', '개선', '전남광주통합특별시 행정기구 설치 조례'),
    row('건축법', '제61조(일조 등의 확보를 위한 건축물의 높이 제한)', '순천시', '미개선'),
    row('건축법', '제61조(일조 등의 확보를 위한 건축물의 높이 제한)', '순천시', '미개선'),
    row('주차장법', '제12조(노상주차장)', '동구', '개선', '전남광주통합특별시 동구 주차장 설치 및 관리 조례'),
  ]);
  const data = { sido: '전남광주', sidoName: '전남광주통합특별시', fetchedDay: '2026-12-16', items };
  const bon = M.mandatoryView(data, '본청');
  assert.match(bon.note.text, /옛 광주광역시·전라남도 본청 집계는/);
  assert.deepEqual(bon.note.old.map((o) => o.name), ['(구)광주광역시', '(구)전라남도']);
  assert.match(bon.note.old[0].page, /orgCd=6290000/);
  assert.match(bon.note.old[1].page, /orgCd=6460000/);
  assert.match(bon.source.page, /orgCd=6130000/);
  const sc = M.mandatoryView(data, '순천시');
  assert.equal(sc.note, null);
  assert.deepEqual([sc.pickSummary.total, sc.pickSummary.missing, sc.missing.length, sc.merged], [2, 2, 1, 1]);
  assert.deepEqual(M.mandatoryTotal(data), { total: 5, done: 2, missing: 3, rate: 40 });
  // MCP — 본청에만 안내와 옛 표 주소, 시는 그 시의 줄
  const { mandatoryOut } = await import('../src/mcp/tools.js');
  const { resolveHome } = await import('../src/home.js');
  const o = mandatoryOut(resolveHome('전남광주통합특별시'), data).법제처_필수_자치법규_마련현황;
  assert.equal(o.기관, '전남광주통합특별시 본청');
  assert.match(o.안내, /통합 뒤 새로 생긴 의무만/);
  assert.equal(o.옛_표.length, 2);
  const s = mandatoryOut(resolveHome('전남 순천시'), data).법제처_필수_자치법규_마련현황;
  assert.equal(s.기관, '전남광주통합특별시 순천시');
  assert.equal(s.미마련, 2);
  assert.equal(s.안내, undefined);
  // 옛 이름(광주광역시 동구)으로 적어도 통합특별시 동구 줄을 찾는다
  assert.equal(mandatoryOut(resolveHome('광주광역시 동구'), data).법제처_필수_자치법규_마련현황.마련률, '100%');
});

test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));
