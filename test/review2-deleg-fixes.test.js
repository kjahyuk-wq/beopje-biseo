// 2026. 10. 17. 전체 검토 2(의견조회·위임·검진)와 출품자 결정에서 나온 고침 — 재현 입력을 그대로 고정
//   위임사항: 그 위임 조항에 딱 맞는 조례(그 조 직접 인용·위임 문구가 이름을 댄 조례)만 띄우고 판정 근거로도 그것만
//   마련주체: “시ㆍ군(자치구 제외)”·“광역자치단체”·“시ㆍ도(특별자치시 제외)”, “대전광역시는 제외”는 판단 필요 표시
//   B04 장 제목만 바꾸는 의안은 조문형 · 발의일 끝 마침표 · 정비안 “확인할 곳”에 의회 소관 따로
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { appliesTo, readMaker, parseDelegationList, reviewDelegations } = await import('../src/delegation/index.js');
const { renderDelegationReport } = await import('../src/report/delegation-html.js');
const { resolveHome } = await import('../src/home.js');
const { renameOnly } = await import('../src/analyze.js');
const { parseAmendment } = await import('../src/bill/amend-text.js');
const { parseCompareTables } = await import('../src/bill/compare-table.js');
const { verifyBill } = await import('../src/bill/verify.js');
const { splitBill } = await import('../src/bill/sections.js');
const { renderFixReport } = await import('../src/report/checkup-html.js');

/* ── 마련주체 ───────────────────────────────────── */
test('전체검토2 #5: 마련주체 괄호 속 일반 주체 제외·“광역자치단체” (기관: 대전/유성구/세종/수원/제주)', () => {
  const homes = ['대전광역시', '대전광역시 유성구', '세종특별자치시', '경기도 수원시', '제주특별자치도'].map((o) => resolveHome(o));
  const yn = (m) => homes.map((h) => (appliesTo(m, h) ? 'Y' : 'n')).join('');
  assert.equal(yn('시ㆍ군(자치구 제외)'), 'nnnYn'); // 전에는 nYnYn — 유성구도 해당
  assert.equal(yn('광역자치단체'), 'YnYnY'); // 전에는 YYYYY
  assert.equal(yn('시ㆍ도(특별자치시 제외)'), 'YnnnY'); // 전에는 YnYnY — 세종도 해당
  assert.equal(yn('시ㆍ도(특별자치도 제외)'), 'YnYnn');
  // 그대로인 것
  assert.equal(yn('기초자치단체'), 'nYnYn');
  assert.equal(yn('시·군·구'), 'nYnYn');
  assert.equal(yn('특별시ㆍ광역시ㆍ도 및 시ㆍ군ㆍ구(세종특별자치시 제외)'), 'YYYYY'); // 시ㆍ군ㆍ구에만 걸린 괄호
  assert.equal(yn('시ㆍ도(세종특별자치시 제외)'), 'YnnnY'); // 시·도 이름은 전처럼
  assert.equal(yn('시ㆍ도 및 시ㆍ군ㆍ구(특별자치시 제외)'), 'YYYYY');
  assert.equal(yn('세종특별자치시'), 'nnYnn');
  assert.equal(yn(''), 'YYYYY');
});

test('전체검토2 #6: “대전광역시는 제외”만 적힌 칸 — 대전 자치구는 지금대로 해당, 보고서에 “판단 필요”', () => {
  const ys = resolveHome('대전광역시 유성구'), dj = resolveHome('대전광역시'), sw = resolveHome('경기도 수원시');
  assert.deepEqual(readMaker('대전광역시는 제외', dj), { applies: false, judge: null });
  const r = readMaker('대전광역시는 제외', ys);
  assert.equal(r.applies, true);
  assert.match(r.judge, /마련주체 “대전광역시는 제외” — 대전광역시 소속 유성구도 해당으로 보았음\(판단 필요\)/);
  assert.deepEqual(readMaker('대전광역시는 제외', sw), { applies: true, judge: null }); // 다른 시·도 소속은 판단할 것 없음
  assert.equal(readMaker('시ㆍ군ㆍ구', ys).judge, null);
  const html = renderDelegationReport({ home: ys.org, today: '2026-10-17', items: [{ no: '1', law: '가법', article: '제3조', articleTitle: '', verdict: '제정 검토(임의)', level: 'medium', why: `위임 사항을 담은 조례를 찾지 못함 · ⚠ ${r.judge}`, sentences: [], citing: [], related: [], text: '', maker: '대전광역시는 제외', form: '조례', dday: null }] });
  assert.match(html, /판단 필요/);
});

/* ── 위임사항: 딱 맞는 조례만 ───────────────────── */
test('출품자 결정: 위임사항 — 그 조항에 딱 맞는 조례만 띄우고, 제목 낱말만 겹치는 조례는 판정 근거로 쓰지 않음 (예시 엑셀)', async () => {
  const items = parseDelegationList(fs.readFileSync(path.join(ROOT, 'examples', '위임사항통보_목록_2026-09-22.xlsx')));
  const r = await reviewDelegations(items, { home: resolveHome('대전광역시'), today: '2026-10-17' });
  // 예시 결과 숫자는 그대로 — 제정 검토 4, 관련 조례 개정 검토 2(위임 문구가 이름을 댄 「대전광역시 건축 조례」)
  assert.deepEqual(r.items.map((x) => x.verdict), ['제정 검토(임의)', '제정 검토(임의)', '제정 검토(임의)', '제정 검토(임의)', '관련 조례 개정 검토', '관련 조례 개정 검토']);
  for (const x of r.items.slice(4)) {
    // 전에는 「대전광역시 공공시설의 개방 및 이용조례」·「…공공이용시설의 소방시설 설치 지원 조례」(제목에 “시설의”)도 함께 띄움
    assert.deepEqual([...x.citing, ...x.related].map((o) => o.name), ['대전광역시 건축 조례']);
    assert.equal(x.why, '「대전광역시 건축 조례」(위임 문구가 이름을 댄 건축조례) — 위임 사항을 이 조례에 더할지 검토');
    assert.equal(x.action.name, '대전광역시 건축 조례');
  }
  // 띄우는 조례는 모두 그 조를 직접 인용했거나 위임 문구가 이름을 댄 조례
  for (const x of r.items) {
    for (const o of x.citing) assert.equal(o.why, `${x.article} 인용`);
    for (const o of x.related) assert.ok(o.named, o.name);
  }
  const html = renderDelegationReport(r, {});
  assert.doesNotMatch(html, /제목에 “|공공시설의 개방/);
});

/* ── B04 장 제목만 바꾸는 의안 ───────────────────── */
test('전체검토2 B04: 장·절 제목만 바꾸는 의안은 지침형이 아니라 조문형으로 대조', () => {
  const lines = ['제3장의 제목 “공연장”을 “공연장 등”으로 한다.'];
  const tables = [{ rows: [[['현      행'], ['개   정   안']], [['제3장 공연장'], ['제3장 공연장 등']]] }];
  const amend = parseAmendment(lines);
  assert.deepEqual(amend.ops.map((o) => o.type), ['heading']);
  assert.equal(parseCompareTables(tables).mode, 'guideline'); // 그대로 두면 지침형
  assert.equal(renameOnly(amend), true); // 전에는 false → 지침형으로 끝나 회신 의견 대상이 아니었음
  const check = verifyBill(amend, parseCompareTables(tables, { article: true }));
  assert.equal(check.summary.mode, 'article');
  assert.deepEqual([check.summary.errors, check.summary.opsOk], [0, 1]);
  // 조 없는 지침에 장 제목 지시가 섞이면 그대로 지침형
  assert.equal(renameOnly(parseAmendment(['제3장의 제목 “공연장”을 “공연장 등”으로 한다.', 'Ⅱ. 1. 중 “30일”을 “60일”로 한다.'])), false);
});

/* ── 발의일 끝 마침표 ─────────────────────────────── */
test('전체검토2 #8: 의견조회 보고서 발의일은 “2026. 9. 11.”처럼 끝 마침표까지', () => {
  const para = (text) => ({ type: 'para', text });
  for (const d of ['2026. 9. 11', '2026. 9. 11.', '2026.  9.  11 .']) {
    const bill = splitBill([para('공연법 일부개정법률안'), para(`발의연월일 : ${d}`), para('발 의 자 : 홍길동 의원')]);
    assert.equal(bill.meta.date, '2026. 9. 11.', d);
  }
});

/* ── 정비안 확인할 곳 — 의회 소관 따로 ──────────────── */
test('전체검토2 #1: 정비안 보고서 “확인할 곳”에 의회 소관 확인 필요가 빠지지 않게 “의회 소관 따로 N곳”', () => {
  const fix = { packages: [], failed: [], manual: [] };
  const checkup = { home: { org: '대전광역시' }, date: '2026-10-17' };
  const bulk = [{ kind: '조례', title: 'T', count: 20, rows: 24, places: 24, review: 12, reviewRows: 9, files: { hwpx: 'a.hwpx', notice: 'b.hwpx', html: 'c.html' } }];
  bulk.council = [{ name: '대전광역시의회 인사청문회 조례', kind: '조례', places: 1, review: 1, rows: [{ units: ['제22조'], from: '가', to: '나', note: '닮은 이름으로 고침 — 확인 필요' }] }];
  const html = renderFixReport(fix, checkup, (p) => p, bulk);
  assert.match(html, /확인할 곳 \(일괄개정안 · 의회 소관 따로 1곳\)/);
  // 예전 결과(council.review 없음)는 줄의 “확인 필요”로 센다
  bulk.council = [{ ...bulk.council[0], review: undefined }];
  assert.match(renderFixReport(fix, checkup, (p) => p, bulk), /의회 소관 따로 1곳/);
  bulk.council = [];
  assert.doesNotMatch(renderFixReport(fix, checkup, (p) => p, bulk), /의회 소관 따로/);
});
