// 결선 시연 점검(2026. 11. 21.)에서 드러난 작은 오류 — 결선 뒤(2026. 11. 26.) 고친 것
// 키 없는 저장본으로 도는 PC 기준이라 LAW_OFFLINE을 api.js보다 먼저 정한다 (node --test는 파일마다 따로 돈다)
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { searchOwnOrdinances, snapshotOnlyDay } = await import('../src/law/api.js');
const { ROOT } = await import('../src/config.js');

const daejeon = { org: '대전광역시', level: 'sido', sidoKey: '대전' };

test('저장본: 조례 검색창에 치는 도중의 짧은 검색어(“인재개”)도 오류 없이 찾음', { skip: !snapshotOnlyDay() && '법제처 키가 있는 PC — 저장본 전용 경로가 아님' }, async () => {
  for (const q of ['인재개', '인재개발', '시설사용료']) {
    const rows = await searchOwnOrdinances(q, daejeon);
    assert.ok(rows.some((r) => r.name === '대전광역시인재개발원 시설사용료 징수조례'), `${q} → 인재개발원 시설사용료 조례`);
  }
  // 저장본에 녹화된 검색어는 예전처럼 그대로
  const exact = await searchOwnOrdinances('인재개발원', daejeon);
  assert.equal(exact[0].name, '대전광역시인재개발원 시설사용료 징수조례');
});

test('저장된 AI 답에 없는 요청은 짧은 안내로 끝남 (무엇을 하면 되는지)', async () => {
  const { replayProvider } = await import('../src/llm/replay.js');
  const p = replayProvider();
  assert.ok(p, '저장된 AI 답 파일이 있어야 함');
  await assert.rejects(p.generateJson({ name: '없는 요청', system: '시험', user: '저장본에 없는 입력' }), (e) => {
    assert.match(e.message, /키 없는 시연 모드/);
    assert.match(e.message, /예시 넣기/);
    assert.ok(e.message.length < 140, '한눈에 읽히는 길이');
    return true;
  });
});

test('입법예고 예정일이 없는 날짜(2026-13-45, 2026-02-30)면 예고 기간을 비워 둠 — NaN이 찍히지 않음', async () => {
  const { buildNotice } = await import('../src/notice/index.js');
  const make = (noticeDate) => JSON.stringify(buildNotice({ lawName: '대전광역시 시험 조례', billTitle: '대전광역시 시험 조례 일부개정조례안', reason: '시험', noticeDate }));
  for (const d of ['2026-13-45', '2026-02-30', ' ', 'abc']) assert.doesNotMatch(make(d), /NaN/, d);
  assert.match(make('2026-12-01'), /2026\. 12\. 21\./, '바른 날짜는 그대로 계산');
});

test('건강검진 안내: “처음 10분쯤”을 실제 걸리는 시간으로 (저장본이면 따로)', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  assert.doesNotMatch(html, /처음 10분쯤/);
  assert.match(html, /id="checkupTime"/);
  assert.match(js, /\$\('#checkupTime'\)\.textContent = snap \?/);
});

test('기관을 바꾸면 할 일 화면의 입력·고른 조례를 비움 (전 기관 조례가 남지 않게)', () => {
  const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  const submit = js.slice(js.indexOf("$('#homeForm').addEventListener('submit'"), js.indexOf('/* ── 화면 이동'));
  assert.match(submit, /const prevOrg = status\.home\.org;/);
  assert.match(submit, /if \(status\.home\.org !== prevOrg\) for \(const name of \['amend', 'enact', 'review', 'delegation'\]\) resetPanel\(name\);/);
});

test('법제처 응답 보관: 일련번호(MST)로 받는 본문은 7일, 검색·ID 조회는 12시간 (하루 첫 검진 속도)', async () => {
  const { cacheTtlOf } = await import('../src/law/api.js');
  const H = 60 * 60 * 1000;
  assert.equal(cacheTtlOf('/DRF/lawService.do', { target: 'ordin', MST: '1943299' }), 7 * 24 * H, '조례 본문');
  assert.equal(cacheTtlOf('/DRF/lawService.do', { target: 'law', MST: '123' }), 7 * 24 * H, '법령 본문(판)');
  assert.equal(cacheTtlOf('/DRF/lawService.do', { target: 'oldAndNew', MST: '9' }), 7 * 24 * H, '신구법 비교(판)');
  assert.equal(cacheTtlOf('/DRF/lawService.do', { target: 'law', ID: '001' }), 12 * H, '법령ID 조회는 현행 판이 바뀔 수 있어 12시간');
  assert.equal(cacheTtlOf('/DRF/lawSearch.do', { target: 'ordin', query: '인재개발원' }), 12 * H, '검색은 새 판을 놓치지 않게 12시간');
});
