/**
 * 예고 중인 상위법(국회 본회의 통과, 공포 전) — src/prewatch.js, src/law/assembly.js, /api/law-watch-pre, 새벽 작업, MCP 묶음
 * 실제 국회ㆍ법제처ㆍAI를 부르지 않는다. 국회 응답은 가짜로, 의안 원문은 정답지에 받아 둔 한글 파일(test/gold/prewatch/files)로.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { billLawName, buildPre, readPre, preFile, compareBill, preForMcp, stageText, citedKeys } from '../src/prewatch.js';
import { readDocs, pickDocs, readRows, assemblyAge } from '../src/law/assembly.js';
import { analyzeFile } from '../src/analyze.js';
import { loadCases, runCase, runNames, GOLD_DIR } from './gold/prewatch-run.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8').replace(/\r\n/g, '\n');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'prewatch-'));

test('의안명에서 법령 이름과 종류를 고른다(꼬리 떼기)', () => {
  assert.deepEqual(billLawName('고등교육법 일부개정법률안(대안)(교육위원장)'), { law: '고등교육법', kind: '일부개정' });
  assert.deepEqual(billLawName('연구실 안전환경 조성에 관한 법률 일부개정법률안(김도읍의원 등 10인)'), { law: '연구실 안전환경 조성에 관한 법률', kind: '일부개정' });
  assert.deepEqual(billLawName('자원봉사활동 기본법 전부개정법률안(대안)'), { law: '자원봉사활동 기본법', kind: '전부개정' });
  assert.deepEqual(billLawName('가나다법 폐지법률안(정부)'), { law: '가나다법', kind: '폐지' });
  assert.deepEqual(billLawName('사용후 배터리의 관리 및 산업육성에 관한 법률안 (대안)(산업통상자원중소벤처기업위원장)'), { law: '사용후 배터리의 관리 및 산업육성에 관한 법률', kind: '제정' });
  assert.equal(billLawName('2027년도 예산안'), null);
});

test('이름 고르기 정답지 — 모두 맞음', () => {
  const r = runNames();
  assert.ok(r.n >= 30, `정답지 ${r.n}건`);
  assert.deepEqual(r.fails, []);
});

test('정답지(공포된 법률로 거꾸로 맞추기) — 놓침 없음, 원문 파일을 모두 읽음', () => {
  const cases = loadCases();
  assert.ok(cases.length >= 5);
  let truth = 0;
  for (const c of cases) {
    const r = runCase(c);
    truth += c.truth.length;
    assert.deepEqual(r.missed, [], `${c.law} 놓침`);
  }
  assert.ok(truth >= 5, `정답 ${truth}곳`);
});

test('이름이 바뀌는 법률 — 의안의 제명 변경을 읽어 옛 이름으로 인용한 곳을 높음으로', () => {
  const c = loadCases().find((x) => x.alias);
  const { rows } = compareBill(analyzeFile(path.join(GOLD_DIR, 'files', `${c.billNo}.hwp`)), c.law, c.entries);
  assert.ok(rows.length && rows.every((r) => r.level === '높음'));
});

test('전부개정ㆍ폐지안은 조로 인용한 곳을 모두 확인 대상으로', () => {
  const entries = [{ ord: { name: '대전광역시 가 조례', link: 'u1' }, c: { article: { label: '제3조', title: '' }, locs: [{ doc: null, jo: 5, joSub: 0, hang: 0, ho: 0, hoSub: 0, mok: 0 }], context: '「가나법」 제5조에 따른' } }];
  const res = (kind) => ({ bill: { amendKind: kind, lawName: '가나법' }, amend: { ops: [] } });
  const whole = compareBill(res('전부'), '가나법', entries);
  assert.equal(whole.whole, '전부');
  assert.equal(whole.rows[0].level, '확인');
  assert.equal(compareBill(res('폐지'), '가나법', entries).rows[0].level, '높음');
});

test('국회 상세 화면 조각에서 의안 파일 주소를 읽고 원문부터 고른다', () => {
  const html = `<a class="icon_hwp" href="/filegate/servlet/FileGate?bookId=a275108b-43d0-4399-8d2c-5a9c7538aa1b&amp;type=0" title="소관위 심사정보 위원회의결안 (HWP 파일 다운로드)">한글</a>
    <a class="icon_pdf" href="/filegate/servlet/FileGate?bookId=a275108b-43d0-4399-8d2c-5a9c7538aa1b&amp;type=1" title="소관위 심사정보 위원회의결안 (PDF 파일 다운로드)">PDF</a>
    <a class="icon_hwp" href="/filegate/servlet/FileGate?bookId=043753A8-A714-47F3-ABE3-D4840FC81070&amp;type=0" title="소관위 심사정보 위원회제출안 (HWP 파일 다운로드)">한글</a>
    <a class="icon_hwp" href="/filegate/servlet/FileGate?bookId=61735224-9dc9-4441-8c9f-82ae850cc0c1&amp;type=0" title="법사위 체계자구 심사정보 체계자구검토보고서 (HWP 파일 다운로드)">한글</a>`;
  const docs = readDocs(html);
  assert.equal(docs.length, 3);
  assert.equal(docs[0].hwp, 'https://likms.assembly.go.kr/filegate/servlet/FileGate?bookId=a275108b-43d0-4399-8d2c-5a9c7538aa1b&type=0');
  assert.deepEqual(pickDocs(docs).map((d) => d.title), ['소관위 심사정보 위원회제출안', '소관위 심사정보 위원회의결안']);
  assert.deepEqual(pickDocs([{ title: '소관위 심사정보 심사보고서' }, { title: '소관위 심사정보 공청회 자료집' }]).map((d) => d.title), ['소관위 심사정보 심사보고서']);
});

test('열린국회정보 응답 읽기와 국회 대수', () => {
  const j = { nwbpacrgavhjryiph: [{ head: [{ list_total_count: 1928 }, { RESULT: { CODE: 'INFO-000' } }] }, { row: [{ BILL_NO: '1' }] }] };
  assert.deepEqual(readRows(j, 'nwbpacrgavhjryiph'), { total: 1928, rows: [{ BILL_NO: '1' }] });
  assert.deepEqual(readRows({ RESULT: { CODE: 'INFO-200' } }, 'nwbpacrgavhjryiph'), { total: 0, rows: [] });
  assert.equal(assemblyAge('2026-12-17'), 22);
  assert.equal(assemblyAge('2028-05-30'), 23);
});

test('단계 한 줄 — 공포 기한은 정부이송일 + 15일(「대한민국헌법」 제53조제1항)', () => {
  assert.equal(stageText({ voted: '2026-12-10', trans: '2026-12-11', due: '2026-12-26' }), '12. 10. 본회의 가결 · 12. 11. 정부이송 · 늦어도 12. 26. 공포');
  assert.equal(stageText({ voted: '2026-12-15', trans: null, due: null }), '12. 15. 본회의 가결 · 아직 정부이송 전');
});

/** 가짜 국회ㆍ검진ㆍ색인 — 의안 원문은 정답지 파일 */
function fakeApi({ keyed = true, files = {} } = {}) {
  const cases = loadCases();
  const civil = cases.find((c) => c.law === '지방공무원법');
  const police = cases.find((c) => c.alias);
  const idx = new Map([
    ['지방공무원법', civil.entries],
    ['대한민국재향경우회법', police.entries],
    ['고등교육법', [{ ord: { name: '대전광역시 다 조례', link: 'u9' }, c: { article: { label: '제2조' }, locs: [], context: '' } }]],
  ]);
  const row = (no, nm, extra = {}) => ({ BILL_NO: no, BILL_ID: `PRC_${no}`, BILL_NM: nm, PROC_RESULT_CD: '원안가결', RGS_PROC_DT: '2026-12-10', CURR_TRANS_DT: '2026-12-11', ANNOUNCE_DT: null, LINK_URL: `https://likms.assembly.go.kr/bill/billDetail.do?billId=PRC_${no}`, ...extra });
  return {
    today: () => '2026-12-17',
    batchResult: () => ({ lawVersions: { 지방공무원법: { v: 'm1' }, 대한민국재향경우회법: { v: 'm2' }, 고등교육법: { v: 'm3' }, 관세법: { v: 'm4' }, 민법: { v: 'm5' }, 건축법시행령: { v: 'm6' } } }),
    homeOf: (org) => ({ org }),
    buildIndex: async () => ({ idx }),
    assemblyAge: () => 22,
    passedBills: async () => ({ keyed, partial: false, total: 7, rows: [
      row('2218560', '지방공무원법 일부개정법률안(대안)(행정안전위원장)'),
      row('2218550', '대한민국재향경우회법 일부개정법률안(대안)'),
      row('3', '고등교육법 일부개정법률안(대안)(교육위원장)'),
      row('4', '관세법 일부개정법률안(대안)', { ANNOUNCE_DT: '2026-12-16' }), // 공포됨 — 빠짐
      row('5', '민법 일부개정법률안(대안)', { PROC_RESULT_CD: '부결', RGS_PROC_DT: '2026-12-15' }), // 폐기됨
      row('6', '도로법 일부개정법률안(대안)'), // 우리가 인용하지 않음
      row('7', '민법 일부개정법률안(홍길동의원 등 10인)', { PROC_RESULT_CD: '대안반영폐기' }),
    ] }),
    pendingBills: async () => ({ keyed, total: 2, rows: [
      { BILL_NO: '8', BILL_ID: 'PRC_8', BILL_NAME: '관세법 일부개정법률안(대안)', PROC_DT: null, LAW_PROC_DT: '2026-12-08' },
      { BILL_NO: '9', BILL_ID: 'PRC_9', BILL_NAME: '도로법 일부개정법률안(대안)', PROC_DT: null },
    ] }),
    billInfo: async (no) => ({ BILL_NO: no, GVRN_TRSF_DT: '2026-12-11', PROM_DT: null }),
    billDocs: async (id) => [{ bookId: id, title: '소관위 심사정보 위원회제출안', hwp: id }],
    pickDocs,
    billFile: async (id) => {
      const no = id.replace('PRC_', '');
      if (files[no] === 'fail') throw new Error('HTTP 503');
      return path.join(GOLD_DIR, 'files', `${no}.hwp`);
    },
    analyzeFile,
  };
}

test('공포 전 법률만 고르고 판단한다 — 공포됨은 빠지고, 부결은 폐기됨, 원문을 못 받으면 원문 확인 필요(놓침 금지)', async () => {
  const dir = tmp();
  const w = await buildPre('대전광역시', { dir, api: fakeApi({ files: { 3: 'fail' } }) });
  assert.deepEqual(w.items.map((x) => [x.name, x.status]), [['대한민국재향경우회법', 'fix'], ['지방공무원법', 'fix'], ['고등교육법', 'check']]);
  const civil = w.items.find((x) => x.name === '지방공무원법');
  assert.equal(civil.due, '2026-12-26');
  assert.equal(civil.stage, '12. 10. 본회의 가결 · 12. 11. 정부이송 · 늦어도 12. 26. 공포');
  assert.ok(civil.cand >= 1 && civil.doc.title === '위원회제출안');
  assert.match(w.items.find((x) => x.name === '고등교육법').note, /원문을 받지 못했습니다.*원문을 직접 보세요/);
  assert.deepEqual(w.gone.map((g) => [g.name, g.result]), [['민법', '부결']]);
  assert.deepEqual(w.pending.map((p) => [p.name, p.stage]), [['관세법', '법사위 통과']]);
  assert.equal(w.counts.items, 3);
  assert.deepEqual(readPre('대전광역시', { dir }), w);
  assert.ok(fs.existsSync(preFile('대전광역시', dir)));
});

test('키가 없으면 최근 5건만 봤다고 알린다', async () => {
  const w = await buildPre('대전광역시', { dir: tmp(), api: fakeApi({ keyed: false }) });
  assert.match(w.notes.join(' '), /인증키가 없어 국회 목록을 최근 5건만/);
});

test('폐기됨은 한 주 동안 남는다', async () => {
  const dir = tmp();
  fs.writeFileSync(preFile('대전광역시', dir), JSON.stringify({ gone: [{ billNo: 'x', name: '가법', result: '폐기', date: '2026-12-12' }, { billNo: 'y', name: '나법', result: '폐기', date: '2026-12-01' }] }));
  const w = await buildPre('대전광역시', { dir, api: fakeApi() });
  assert.deepEqual(w.gone.map((g) => g.name).sort(), ['가법', '민법']);
});

test('우리 법령 목록은 검진 결과의 lawVersions(법령만)', () => {
  assert.deepEqual([...citedKeys({ lawVersions: { '가 법': { v: 'm1' }, 나훈령: { v: 'a1' } } })], ['가법']);
});

test('MCP recent_law_changes에 ‘예고_중’ 묶음을 붙인다(저장된 파일만)', async () => {
  const w = await buildPre('대전광역시', { dir: tmp(), api: fakeApi() });
  const m = preForMcp(w);
  assert.equal(m.법률.length, 3);
  assert.match(m.법률[0].판단, /^고칠 곳 후보 \d+곳$/);
  assert.ok(m.법률[0].고칠_곳_후보.length >= 1);
  assert.deepEqual(m.참고_상임위나_법사위만_통과, ['관세법(법사위 통과 12. 8.)']);
  assert.equal(preForMcp(w, { only: '지방공무원' }).법률.length, 1);
  assert.equal(preForMcp(null), null);
  const { recentLawChanges } = await import('../src/mcp/changes.js');
  const api = { batchResult: () => ({ date: '2026-12-17', lawVersions: {} }), today: () => '2026-12-17', buildIndex: async () => ({ idx: new Map() }), weeklyChanges: () => null, getOldAndNew: async () => null, readPre: () => w };
  const r = await recentLawChanges({ jurisdiction: '대전광역시' }, api);
  assert.equal(r.예고_중.법률.length, 3);
});

test('화면ㆍ서버ㆍ새벽 작업에 자리가 있다', () => {
  const html = read('public', 'index.html');
  assert.match(html, /id="hbPre"[\s\S]*예고 중인 상위법[\s\S]*아직 공포되지 않은 안입니다\. 공포되면 ‘법이 바뀌었습니다’로 옮겨집니다\./);
  assert.match(html, /정부 입법예고<\/span>시행령과 시행규칙 예고는 국민참여입법센터 키 승인 뒤 함께 보입니다\./);
  const app = read('public', 'app.js');
  assert.match(app, /fetch\('\/api\/law-watch-pre'\)/);
  assert.match(app, /참고: 상임위나 법사위만 통과한 법률/);
  assert.doesNotMatch(app.slice(app.indexOf('function preRow'), app.indexOf('function renderPre')), /정비안|초안 쓰기/);
  assert.match(read('src', 'server.js'), /p === '\/api\/law-watch-pre'/);
  assert.match(read('scripts', 'dawn-checkup.cmd'), /law-watch\.js 대전광역시[^\n]*\n[^\n]*\nnode scripts\\prewatch\.js 대전광역시/);
  assert.match(read('.env.example'), /^ASSEMBLY_KEY=$/m);
});
