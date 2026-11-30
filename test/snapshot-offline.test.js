// 키 없이(법제처 저장본) 돌렸을 때의 표시 — 보고서 기준일, 전국 현황에서 빼기, 위임사항 보고서, 명령줄 줄 수
// LAW_OFFLINE은 api.js를 불러오기 전에 정해야 하므로 이 파일만 따로 (node --test는 파일마다 따로 돈다)
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const { trackDataRange, snapshotInfo, snapshotOnlyDay, dotDate } = await import('../src/law/api.js');
const { ROOT } = await import('../src/config.js');
const SNAP = snapshotInfo()?.date;

test('저장본 날짜 표기: 2026-10-07 → 2026. 10. 7.', () => {
  assert.equal(dotDate('2026-10-07'), '2026. 10. 7.');
  assert.equal(dotDate('2026-12-17'), '2026. 12. 17.');
});

test('trackDataRange: 저장본으로만 조회하면 range.snapshot이 저장본 날짜 (meta 파일 값)', async () => {
  assert.ok(SNAP, '저장본 meta가 있어야 함');
  assert.equal(snapshotOnlyDay(), SNAP);
  const { findLocalRules } = await import('../src/procedure/local-rules.js');
  const { result, range } = await trackDataRange(() => findLocalRules('대전광역시'));
  assert.ok(result.notice, '입법예고 조례를 저장본에서 찾음');
  assert.equal(range.snapshot, SNAP);
  assert.equal(range.from, SNAP);
  assert.equal(range.to, SNAP);
  // 조회가 없으면 null
  assert.equal((await trackDataRange(async () => 1)).range, null);
});

const checkup = (extra = {}) => ({ home: { org: '대전광역시', level: 'sido' }, date: '2026-10-16', ordinances: 1, citations: 0, issues: [], gaps: [], errors: [], summary: { high: 0, medium: 0, byType: {}, ordinancesHit: 0 }, ...extra });

test('건강검진·정비안 보고서: 저장본으로 했으면 “법제처 저장본(2026. 10. 7.) 기준”, 오늘 날짜를 현행 기준처럼 쓰지 않음', async () => {
  const { renderCheckupReport, renderFixReport } = await import('../src/report/checkup-html.js');
  const off = renderCheckupReport(checkup({ dataFrom: '2026-10-07', dataTo: '2026-10-07', dataMain: '2026-10-07', dataSnapshot: '2026-10-07' }));
  assert.match(off, /법제처 저장본\(2026\. 10\. 7\. 기준, 일부 법령은 그 뒤 자료를 더함\) · 2026\. 10\. 16\. 검진/);
  assert.doesNotMatch(off, /현행 법령 기준/);
  assert.match(off, /법제처 저장본\(2026\. 10\. 7\.\)의 법령과 하나하나 맞대 봤습니다/);
  // 실제 법제처 조회는 그대로
  const live = renderCheckupReport(checkup({ dataFrom: '2026-10-16', dataTo: '2026-10-16', dataMain: '2026-10-16' }));
  assert.match(live, /법제처 자료 2026\. 10\. 16\. 기준/); // 사람이 읽는 날짜 꼴은 실제 조회도 같게
  assert.doesNotMatch(live, /저장본/);
  assert.match(renderCheckupReport(checkup()), /2026\. 10\. 16\. 현행 법령 기준/);
  assert.match(renderCheckupReport(checkup({ dataFrom: '2026-10-02', dataTo: '2026-10-12', dataMain: '2026-10-08' })), /법제처 자료 2026\. 10\. 8\. 기준 \(일부 2026\. 10\. 2\. ~ 2026\. 10\. 12\.\) · 2026\. 10\. 16\. 검진/);
  assert.match(renderFixReport({ packages: [], manual: [], failed: [] }, checkup(), (u) => u, []), /2026\. 10\. 16\. 건강검진/);
  const fix = { packages: [], manual: [], failed: [] };
  assert.match(renderFixReport(fix, checkup({ dataSnapshot: '2026-10-07' }), (u) => u, []), /2026\. 10\. 16\. 건강검진 · 법제처 저장본\(2026\. 10\. 7\. 기준, 일부 법령은 그 뒤 자료를 더함\)/);
  assert.doesNotMatch(renderFixReport(fix, checkup(), (u) => u, []), /저장본/);
});

test('전국 현황: 저장본으로 한 이 PC의 검진은 합계에 넣지 않음 (전국 저장본 숫자 그대로)', async () => {
  const { buildStats } = await import('../src/checkup/stats.js');
  const before = buildStats();
  const id = 'ffff' + crypto.randomBytes(4).toString('hex');
  const dir = path.join(ROOT, 'out', 'jobs', id, 'output');
  try {
    fs.mkdirSync(dir, { recursive: true });
    const daejeon = before.orgs.find((o) => o.org === '대전광역시');
    // 저장본 대전보다 늦은 날짜로 써도(예전처럼 검진일만 보면 덮어쓰던 경우) 빠져야 한다
    fs.writeFileSync(path.join(dir, 'checkup.json'), JSON.stringify(checkup({ date: '2099-01-01', ordinances: 941, summary: { high: 73, medium: 14, byType: {}, ordinancesHit: 1 }, dataFrom: SNAP, dataTo: SNAP, dataMain: SNAP, dataSnapshot: SNAP })));
    const after = buildStats();
    assert.equal(after.total.ordinances, before.total.ordinances);
    assert.equal(after.total.high, before.total.high);
    assert.equal(after.orgs.find((o) => o.org === '대전광역시')?.ordinances, daejeon?.ordinances);
    assert.equal(after.offline, before.offline + (before.offlineOrgs.includes('대전광역시') ? 0 : 1));
    // 같은 기관을 또 저장본으로 검진해도 기관 수는 그대로 (여러 번은 한 번으로)
    const dir2 = path.join(ROOT, 'out', 'jobs', id + '0', 'output');
    fs.mkdirSync(dir2, { recursive: true });
    fs.writeFileSync(path.join(dir2, 'checkup.json'), JSON.stringify(checkup({ date: '2099-01-02', dataSnapshot: SNAP })));
    const again = buildStats();
    assert.equal(again.offline, after.offline);
    assert.ok(again.offlineOrgs.includes('대전광역시'));
    // 지금 보는 기관 범위: 다른 기관 화면에는 대전의 저장본 검진을 세지 않는다
    assert.deepEqual(buildStats(undefined, { org: '대전광역시' }).offlineOrgs, ['대전광역시']);
    assert.equal(buildStats(undefined, { org: '부산광역시' }).offlineOrgs.includes('대전광역시'), false);
  } finally {
    fs.rmSync(path.join(ROOT, 'out', 'jobs', id), { recursive: true, force: true });
    fs.rmSync(path.join(ROOT, 'out', 'jobs', id + '0'), { recursive: true, force: true });
  }
});

test('위임사항 보고서: 저장본이면 “법제처 저장본(…) 자치법규로 판정”, 이름을 댄 조례의 괄호가 겹치지 않음', async () => {
  const { runDelegation } = await import('../src/delegation/index.js');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'deleg-'));
  try {
    const { result, files } = await runDelegation({ file: path.join(ROOT, 'examples', '위임사항통보_목록_2026-09-22.xlsx'), outDir: out });
    const html = fs.readFileSync(files.html, 'utf8');
    assert.ok(html.includes(`법제처 저장본(${dotDate(SNAP)}) 자치법규로 판정`));
    assert.ok(html.includes(` 기준 · ${dotDate(result.today)} · `), '머리의 검토일도 사람이 읽는 꼴'); // 2026-10-16이 아니라 2026. 10. 16.
    assert.doesNotMatch(html.match(/<p class="sub">[^\n]*/)[0].replace(/\S+\.xlsx/, ''), /\d{4}-\d{2}-\d{2}/); // 목록 파일 이름은 그대로
    const whys = result.items.map((x) => x.why).join('\n');
    assert.match(whys, /「대전광역시 건축 조례」\(위임 문구가 이름을 댄 건축조례\)/);
    assert.doesNotMatch(whys, /\(위임 문구가 이름을 댄 조례\(/);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('명령줄 의견조회: ✗·⚠ 줄 수가 “오류 N · 경고 N”과 같음 (개정 지시 줄은 일치·불일치 말로)', async () => {
  const out = execFileSync(process.execPath, [path.join(ROOT, 'src', 'cli.js'), path.join(ROOT, 'examples', '의견조회_재한외국인처우기본법')], { encoding: 'utf8', env: { ...process.env, LAW_OFFLINE: '1', LLM_REPLAY: '1' }, stdio: ['ignore', 'pipe', 'ignore'] });
  const m = out.match(/오류 (\d+) · 경고 (\d+)/);
  assert.ok(m, out);
  const lines = out.split('\n');
  assert.equal(lines.filter((l) => /^\s+✗ /.test(l)).length, +m[1]);
  assert.equal(lines.filter((l) => /^\s+⚠ /.test(l)).length, +m[2]);
  assert.match(out, /≠ 불일치 제11조의2 신설/);
  // 충북 ① 예시 — 별표 읽기가 바뀌면 AI 요청 글이 달라져 저장된 답이 어긋난다, 심사안내대로 끝까지 가는지(새 눈 4회 1)
  const cb = execFileSync(process.execPath, [path.join(ROOT, 'src', 'cli.js'), 'amend', '충청북도자치연수원 시설사용료 징수 조례', '--intent', '도내 대학이 교육·행사의 목적으로 직접 사용하는 경우에도 사용료의 100분의 50을 감경할 수 있도록 감경 대상에 추가한다', '--org', '충청북도', '--out', fs.mkdtempSync(path.join(os.tmpdir(), 'cb-'))], { encoding: 'utf8', env: { ...process.env, LAW_OC: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '' } });
  assert.match(cb, /제7조제2항에 제5호를 다음과 같이 신설한다/);
  // 대비표의 별표는 보고서에서도 한글 파일처럼 표로
  const djOut = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-'));
  execFileSync(process.execPath, [path.join(ROOT, 'src', 'cli.js'), 'amend', '대전광역시인재개발원 시설사용료 징수조례', '--intent', '별표 1의 대강당과 소강당 사용료를 각각 2만5천원으로 올린다', '--org', '대전광역시', '--out', djOut], { encoding: 'utf8', env: { ...process.env, LAW_OC: '', ANTHROPIC_API_KEY: '', OPENAI_API_KEY: '' } });
  const djHtml = fs.readFileSync(path.join(djOut, fs.readdirSync(djOut).find((f) => f.endsWith('.html'))), 'utf8');
  const djCompare = djHtml.slice(djHtml.indexOf('<h2>신·구조문대비표'), djHtml.indexOf('제·개정 절차 안내'));
  assert.match(djCompare, /<table class="annex">[\s\S]*<mark>[^<]*25,000/);
  assert.doesNotMatch(djCompare, /｜/);
  // 나열 중간의 “각 호 외의 부분”도 읽는다 (왕복 시험이 찾은 문형)
  const { parseAmendment } = await import('../src/bill/amend-text.js');
  const { ops } = parseAmendment(['제3조 각 호 외의 부분 및 제4조제5호 중 “가”를 각각 “나”로 한다.']);
  assert.deepEqual(ops.map((x) => [x.type, x.loc.jo, x.part]), [['replace', 3, '각 호 외의 부분'], ['replace', 4, null]]);
  assert.match(out, /불일치 1/);
});
