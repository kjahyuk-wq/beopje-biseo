/**
 * ⑤ 건강검진 결과물(일괄개정안·정비안·검진 보고서)의 표시·생성 — 2026. 10. 17. 검증에서 찾은 것을 재현 입력으로 고정
 * (판정 규칙은 그대로이고, 보이는 글·숫자·한글 파일 본문만 본다)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems, reportCounts } from './_report.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveHome } from '../src/home.js';
import { buildNotice, councilOwned, councilSubmitCheck } from '../src/notice/index.js';
import { bulkDoc, billDoc } from '../src/checkup/bulk.js';
import { writeBulkHwpx } from '../src/hwpx/amend-doc.js';
import { readHwpx } from '../src/hwpx/package.js';
import { procedureSection, noticeSection } from '../src/report/procedure-html.js';
import { renderCheckupReport, renderFixReport } from '../src/report/checkup-html.js';
import { renderEnactReport } from '../src/report/enact-html.js';

const row = (name, from, to, fixKind, note, units = ['제2조'], caution = null) => ({ ordinance: { name }, units, from, to, fixKind, note, caution });

test('의회 소관 판별: 기관 이름에 “의회”가 붙었거나 기관 이름 바로 다음이 “의회…”인 것만', () => {
  for (const n of ['대전광역시의회 인사청문회 조례', '대전광역시의회 지방공무원 여비 조례', '대전광역시의회사무처 직무대리 규칙', '대전광역시 대덕구의회 회의 규칙', '대전광역시 중구 의회보 조례', '대전광역시 동구 의회기 및 의원배지 등에 관한 규칙']) assert.ok(councilOwned(n), n);
  for (const n of ['대전광역시 지방공무원 여비 조례', '대전광역시 조례ㆍ규칙심의회 운영 규칙', '대전광역시 노사민정협의회 조례', '대전광역시 구의회의원 선거구와 선거구별 의원정수에 관한 조례', '대전광역시 대덕구 사회복지협의회 지원 조례']) assert.ok(!councilOwned(n), n);
});

test('의회 소관 정비안: 예고문은 의장 명의·지방자치법 제77조·의회사무처 제출, 문단 수는 단체장 예고문과 같음', () => {
  const o = { billTitle: '가 일부개정조례안', reason: '…', mainPoints: ['가'], author: { dept: '교육운영과', phone: '042-000-0000', address: '대전광역시 서구 둔산로 100' } };
  const mayor = buildNotice({ ...o, lawName: '대전광역시 지방공무원 여비 조례' });
  const council = buildNotice({ ...o, lawName: '대전광역시의회 지방공무원 여비 조례' });
  assert.equal(mayor.council, null);
  assert.ok(mayor.blocks.some((b) => b.text === '대 전 광 역 시 장'));
  // 한글 서식 배치 같음 — 단체장 예고문의 공통 틀과 견준다(대전광역시 본청은 본청 서식이라 다른 기관의 단체장 예고문으로)
  assert.equal(council.format, undefined);
  assert.equal(council.blocks.length, buildNotice({ ...o, lawName: '충청북도 지방공무원 여비 조례', org: '충청북도' }).blocks.length);
  assert.equal(council.numberLine, `대전광역시의회 공고 제${council.numberLine.match(/제(\d{4})-/)[1]}-     호`);
  const text = council.blocks.map((b) => b.text).join('\n');
  assert.ok(text.includes('대 전 광 역 시 의 회 의 장'));
  assert.ok(text.includes('「지방자치법」 제77조 및 「대전광역시의회 회의규칙」에 따라')); // 24차 L19 낫표
  assert.ok(text.includes('의견서를 대전광역시의회 의장(참조: 대전광역시의회사무처 담당 부서)에게'));
  assert.ok(text.includes('의견 제출할 곳: 대전광역시의회사무처 ○○담당관')); // 38차 2-2: 연락처 괄호와 겹치지 않게
  assert.ok(text.includes('대전광역시의회 누리집(council.daejeon.go.kr)'));
  assert.doesNotMatch(text, /대전광역시장|교육운영과|둔산로/);
  assert.match(noticeSection(council), /의회 소관 — 의회사무처와 협의\(의원·위원회 발의\)/);
  // 절차 안내: 단체장 제출 단계 대신 의회 쪽 절차
  const proc = { flags: { subjects: [] }, steps: [{ title: '조례·규칙심의회', need: 'must', why: '', basis: [] }], org: '대전광역시', kind: '조례' };
  const html = procedureSection(proc, { council: council.council });
  assert.match(html, /의회 소관 — 의회사무처와 협의\(의원·위원회 발의\)/);
  assert.match(html, /대전광역시의회사무처와 협의/);
  assert.match(html, /지방자치법 제76조/);
  assert.doesNotMatch(html, /<span class="t">조례·규칙심의회<\/span>/);
  assert.match(procedureSection(proc), /<span class="t">조례·규칙심의회<\/span>/); // 그 밖의 자치법규는 그대로
});

// 2026. 10. 17. 검토 — 저장본(2026. 10. 7.) 자치법규 이름 가운데 “의회”가 든 1,611개를 고치기 전후로 돌려 이 15개만 바뀜
test('의회 소관 판별(저장본 실제 이름): 시가 정하는 자치구의회 지역구·의원정수 조례는 아님, 붙여 쓴 “…의회사무기구”는 맞음, 의정활동비는 제출 주체 확인', () => {
  // 공직선거법 제26조 — 시 조례로 정하고 시장이 제출
  assert.equal(councilOwned('대전광역시 자치구의회 지역구의 명칭ㆍ구역 및 의원정수조례'), false);
  assert.equal(councilSubmitCheck('대전광역시 자치구의회 지역구의 명칭ㆍ구역 및 의원정수조례'), false);
  assert.equal(councilOwned('강원특별자치도의회사무기구 설치 및 직원 정수 조례'), true);
  assert.equal(councilOwned('횡성군의회사무기구 설치 및 직원 정수 조례'), true);
  assert.equal(councilOwned('목포시의회사무국 설치 및 사무직원의 정수 등에 관한 조례'), true);
  for (const n of ['대전광역시의회의원 의정활동비 등 지급에 관한 조례', '대전광역시 유성구의회의원 의정활동비 등 지급에 관한 조례', '대전광역시 동구의회 의원 의정활동비 등 지급 및 제한에 관한 조례', '당진시의회 의원 의정활동비ㆍ월정수당 및 여비지급에 관한 조례']) {
    assert.equal(councilOwned(n), false, n);
    assert.equal(councilSubmitCheck(n), true, n);
  }
  // 의정활동비가 아닌 의정활동 지원·사무기구 정수는 그대로 의회 소관
  for (const n of ['대전광역시의회 장애의원 의정활동 지원 조례', '대전광역시 대덕구의회 사무기구 설치 및 직원정수 조례', '대전광역시의회 사무처 설치 및 직원 정수조례']) assert.equal(councilOwned(n), true, n);
});

test('의회 예고문: 근거는 지방자치법 제77조 및 회의규칙, 예고기간은 회의규칙으로 정한 기간(5일 이상)이라 마감일을 계산하지 않음', () => {
  const o = { billTitle: '가 일부개정조례안', reason: '…', mainPoints: ['가'], noticeDate: '2026-11-02' };
  const mayor = buildNotice({ ...o, lawName: '대전광역시 지방공무원 여비 조례' });
  assert.equal(mayor.days, 20);
  assert.equal(mayor.deadline, '2026. 11. 23.'); // 11. 22.은 일요일 — 다음 날 만료(민법 제161조, 24차 L15)
  assert.equal(mayor.deadlineUnsure, false);
  // 공휴일 — 2027. 2. 9.은 설 연휴가 일요일과 겹쳐 생긴 대체공휴일, 2029년은 음력 표가 없어 알린다(새 눈 3회 2)
  assert.equal(buildNotice({ ...o, lawName: '대전광역시 지방공무원 여비 조례', noticeDate: '2027-01-20' }).deadline, '2027. 2. 10.');
  assert.equal(buildNotice({ ...o, lawName: '대전광역시 지방공무원 여비 조례', noticeDate: '2029-03-01' }).deadlineUnsure, true);
  // 문의처는 부서와 전화까지 — 이름 뒤 조사가 틀리지 않게(새 눈 3회 3)
  const asked = buildNotice({ ...o, lawName: '대전광역시 지방공무원 여비 조례', author: { dept: '교육운영과', name: '홍길동', phone: '042-000-0000' } }).blocks.map((b) => b.text).join('\n');
  assert.ok(asked.includes('교육운영과(전화 042-000-0000)'));
  assert.ok(!asked.includes('홍길동'));
  const council = buildNotice({ ...o, lawName: '대전광역시의회 지방공무원 여비 조례' });
  assert.equal(council.deadline, null);
  const text = council.blocks.map((b) => b.text).join('\n');
  assert.ok(text.includes('2026년 11월 2일'));
  assert.ok(text.includes('2026년    월    일까지'));
  const sec = noticeSection(council);
  assert.match(sec, /회의규칙으로 정한 기간\(5일 이상\)/);
  assert.doesNotMatch(sec, /20일 이상|예고기간 20일/);
  const proc = { flags: { subjects: [] }, steps: [], org: '대전광역시', kind: '조례' };
  const html = procedureSection(proc, { council: council.council });
  assert.match(html, /5일 이상/);
  assert.match(html, /대전광역시의회 회의규칙/);
});

test('의회규칙(저장본 「대전광역시의회 회의규칙」 등): 조례안 예고·단체장 공포 절차 대신 “의회규칙 — 의회사무처 확인”', () => {
  const o = { billTitle: '대전광역시의회 회의규칙 일부개정규칙안', reason: '…', mainPoints: ['가'], kind: '규칙' };
  const n = buildNotice({ ...o, lawName: '대전광역시의회 회의규칙' });
  assert.equal(n.council.rule, true);
  const text = n.blocks.map((b) => b.text).join('\n');
  assert.doesNotMatch(text, /제77조/);
  assert.ok(text.includes('대 전 광 역 시 의 회 의 장'));
  assert.match(noticeSection(n), /의회규칙 — 의회사무처 확인/);
  const proc = { flags: { subjects: [] }, steps: [{ title: '조례·규칙심의회', need: 'must', why: '', basis: [] }], org: '대전광역시', kind: '규칙' };
  const html = procedureSection(proc, { council: n.council });
  assert.match(html, /의회규칙 — 의회사무처 확인/);
  assert.match(html, /지방자치법 제52조/);
  assert.doesNotMatch(html, /제77조<\/div>|제32조<\/div>|20일 이내에 공포|조례·규칙심의회<\/span>/);
  // 의회 조례는 그대로 조례 절차
  const c = buildNotice({ ...o, kind: '조례', billTitle: '가 일부개정조례안', lawName: '대전광역시의회 인사청문회 조례' });
  assert.equal(c.council.rule, false);
  assert.match(procedureSection({ ...proc, kind: '조례' }, { council: c.council }), /지방자치법 제32조/);
});

test('의정활동비 조례: 단체장 명의 예고문·단체장 절차는 그대로, 제출 주체 확인 표시(일괄개정안에도 그대로 두고 보고서에 확인 줄)', () => {
  const n = buildNotice({ billTitle: '가 일부개정조례안', reason: '…', mainPoints: ['가'], lawName: '대전광역시의회의원 의정활동비 등 지급에 관한 조례' });
  assert.equal(n.council, null);
  assert.ok(n.blocks.some((b) => b.text === '대 전 광 역 시 장'));
  assert.match(n.submitCheck, /제출 주체 확인 — 의정비심의위원회 결정을 반영한 개정은 단체장 제출이 일반적/);
  assert.match(noticeSection(n), /제출 주체 확인/);
  const proc = { flags: { subjects: [] }, steps: [{ title: '조례·규칙심의회', need: 'must', why: '', basis: [] }], org: '대전광역시', kind: '조례' };
  const html = procedureSection(proc, { council: n.council, submitCheck: n.submitCheck });
  assert.match(html, /<span class="t">조례·규칙심의회<\/span>/);
  assert.match(html, /제출 주체 확인/);
  const bulk = Object.assign([{ kind: '조례', title: '가', count: 1, rows: 1, places: 1, review: 0, notes: [], files: { hwpx: 'a.hwpx', notice: 'b.hwpx', html: 'c.html' } }], { failed: [], council: [], submitCheck: ['대전광역시의회의원 의정활동비 등 지급에 관한 조례'] });
  const fix = renderFixReport({ packages: [], manual: [], failed: [] }, { home: { org: '대전광역시' }, date: '2026-10-17' }, (u) => u, bulk);
  assert.match(fix, /「대전광역시의회의원 의정활동비 등 지급에 관한 조례」는 의회 이름이 붙었지만 일괄개정안에 그대로 두었습니다/);
});

test('제정 보고서: 「○○의회 …」 제정이면 절차도 예고문처럼 의회 쪽(단체장 10단계 아님)', () => {
  const notice = buildNotice({ lawName: '대전광역시의회 청렴 활동 지원 조례', billTitle: '대전광역시의회 청렴 활동 지원 조례안', mode: 'enact', reason: '…', mainPoints: ['가'] });
  const procedure = { flags: { subjects: [] }, steps: [{ title: '조례·규칙심의회', need: 'must', why: '', basis: [] }], org: '대전광역시', kind: '조례' };
  const html = renderEnactReport({ name: '대전광역시의회 청렴 활동 지원 조례', purpose: '…', refs: { laws: [], similar: [] }, draft: { title: '대전광역시의회 청렴 활동 지원 조례', articles: [], addenda: [], reason: '…', mainPoints: [] }, check: { summary: { errors: 0, warnings: 0 }, issues: [], parsed: [] }, lines: [], matrix: [], files: { hwpx: 'a.hwpx', notice: 'b.hwpx' }, procedure, notice });
  assert.match(html, /대전광역시의회사무처와 협의/);
  assert.doesNotMatch(html, /<span class="t">조례·규칙심의회<\/span>/);
});

test('일정표: 일부 단계만 지난 차수가 있으면 “모두 마감이 지났습니다”라고 쓰지 않음', () => {
  const proc = (rows) => ({ flags: { subjects: [] }, steps: [], org: '대전광역시', kind: '조례', orgSource: '기관 절차', schedule: { rows, next: null } });
  const late = procedureSection(proc([{ board: '2026-12-03', status: 'late', missed: ['사전심사 요청', '입법예고'] }]));
  assert.doesNotMatch(late, /모두 마감이 지났습니다/);
  assert.match(late, /모든 단계를 맞출 수 있는 차수는 없습니다/);
  assert.match(procedureSection(proc([{ board: '2026-09-03', status: 'past', missed: [] }])), /일정표의 차수는 모두 마감이 지났습니다/);
});

test('일괄개정안: “곳”은 행 수가 아니라 고치는 자리 수(한 행에 여러 자리면 자리마다), 자치법규 행이 없으면 “법령의 명칭”', () => {
  const home = resolveHome('대전광역시');
  // 대전 규칙안 꼴: 제명 변경 3행·약칭 1행(제43호·제51호 두 자리)·오기 4행 = 8행 9자리
  // (대전 실제 값은 저장본으로 끝까지 돌려 확인: 조례안 제명 17곳·전체 26곳 → 의회 소관 2건을 빼면 16곳·24곳, 규칙안 약칭 2곳·전체 9곳)
  const rules = [
    ...['가', '나', '다'].map((x) => row(`대전광역시 ${x} 규칙`, '옛 법', '새 법', 'renamed', '제명 변경')),
    row('대전광역시 행정기구 설치 조례 시행규칙', '공원녹지법', '도시공원 및 녹지 등에 관한 법률', 'abbrev', '약칭', ['제15조제8항제43호', '제15조제8항제51호']),
    ...['라', '마', '바', '사'].map((x) => row(`대전광역시 ${x} 규칙`, '오기 법', '바른 법', 'typo', '법령명 오기 정정 · 확인 필요', ['제3조'], '맞는지 확인')),
  ];
  const d = bulkDoc(rules, '규칙', home);
  assert.ok(d.mainPoints.includes('약칭을 정식 제명으로: 2곳'));
  assert.ok(d.mainPoints.some((p) => p.startsWith('법령 제명 변경 반영: 3곳')));
  assert.match(d.lines[0], /규칙에서 인용하는 법령의 명칭을 일괄 정비함을 목적으로 한다\.$/);
  assert.match(d.reason, /8개 규칙에서 인용하는 법령의 명칭을 일괄 정비하려는 것임\.$/);
  // 조례안: 제명 변경 13행 중 2자리 2행·3자리 1행 → 17곳, 자치법규 행이 있으면 “법령 및 자치법규의 명칭”
  const ords = [
    ...Array.from({ length: 10 }, (_, i) => row(`대전광역시 가${i} 조례`, '옛 법', '새 법', 'renamed', '제명 변경')),
    row('대전광역시 기업유치 및 투자촉진 조례', '옛 법', '새 법', 'renamed', '제명 변경', ['제3조', '제13조제2항제3호']),
    row('대전광역시 에너지 조례', '옛 법', '새 법', 'renamed', '제명 변경', ['제4조제2호', '제7조', '제29조제3항']),
    row('대전광역시 평생교육 진흥 조례', '옛 법', '새 법', 'renamed', '제명 변경', ['제9조', '제11조']),
    row('대전광역시 나 조례', '대전광역시 옛 조례', '대전광역시 새 조례', 'localRenamed', '자치법규 제명 변경'),
  ];
  const o = bulkDoc(ords, '조례', home);
  assert.ok(o.mainPoints.some((p) => p.startsWith('법령 제명 변경 반영: 17곳')));
  assert.match(o.lines[0], /인용하는 법령 및 자치법규의 명칭을/);
  assert.match(bulkDoc([row('대전광역시 다 조례', '가 고시', '나 고시', 'admin', '고시명 정정 · 확인 필요')], '조례', home).lines[0], /인용하는 법령 및 행정규칙의 명칭을/);
});

test('일괄개정안 한글 파일: 표 아래 “※ 연번 … 확인하세요” 메모는 의안 본문에 넣지 않고(비고 “확인 필요”는 그대로) 보고서에만', () => {
  const rows = [row('대전광역시 가 조례', '공공기관 운영에 관한 법률', '공공기관의 운영에 관한 법률', 'typo', '법령명 오기 정정 · 확인 필요', ['제2조'], '「공공기관의 운영에 관한 법률」이 맞는지 확인하세요')];
  const d = bulkDoc(rows, '조례', resolveHome('대전광역시'));
  assert.deepEqual(d.annex.notes, ['※ 연번 1: 「공공기관의 운영에 관한 법률」이 맞는지 확인하세요']); // 보고서용으로는 남김
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bulk-')), 'b.hwpx');
  writeBulkHwpx(file, billDoc(d));
  const pkg = readHwpx(file);
  const xml = pkg.entries.filter((e) => /section\d+\.xml$/.test(e.name)).map((e) => e.data.toString('utf8')).join('');
  assert.doesNotMatch(xml, /※ 연번/);
  assert.match(xml, /확인 필요/);
  assert.match(xml, /공공기관의 운영에 관한 법률/);
  // 정비안 보고서: 메모를 담당자용 안내로 보이고, “곳 정비”는 자리 수
  const bulk = Object.assign([{ kind: '조례', title: d.title, count: 1, rows: 1, places: 3, review: 1, notes: d.annex.notes, files: { hwpx: 'a.hwpx', notice: 'b.hwpx', html: 'c.html' } }], { failed: [], council: [{ name: '대전광역시의회 지방공무원 여비 조례', kind: '조례', places: 1, rows: [{ units: ['제5조제5호'], from: '공용차량 관리 규정', to: '공무용 차량 관리 규정', note: '제명 변경' }] }] });
  const checkup = { home: { org: '대전광역시' }, date: '2026-10-17' };
  const html = renderFixReport({ packages: [], manual: [], failed: [] }, checkup, (u) => u, bulk);
  assert.match(html, /3곳 정비/);
  assert.match(html, /※ 연번 1: 「공공기관의 운영에 관한 법률」이 맞는지 확인하세요/);
  assert.match(html, /의안 한글 파일에 넣지 않았습니다/);
  assert.match(html, /의회 소관이라 따로 정비 1건/);
  assert.match(html, /대전광역시의회 지방공무원 여비 조례/);
});

test('검진 보고서: 고칠 것 묶음의 주황 배지는 “이것도 확인”, 상태 줄에 법령명·조항 되풀이 없음, 부서 정보 없음 안내, 거르기 숫자 칸', () => {
  const ord = (department = '') => ({ mst: 1, name: '대전광역시 가 조례', link: 'https://example.invalid', department });
  const issue = (o) => ({ ordinance: ord(), article: { label: '제3조' }, context: '…', ...o });
  const r = (issues, gaps = []) => ({ home: { org: '대전광역시', level: 'sido' }, date: '2026-10-17', ordinances: 1, citations: 1, issues, gaps, errors: [], summary: { high: 2, medium: 1, byType: { notFound: 1, deletedArticle: 1, missingPart: 1 }, ordinancesHit: 1 } });
  const html = renderCheckupReport(r([
    issue({ type: 'notFound', level: 'high', law: '가나 법', similar: [{ name: '가나다 법' }] }),
    issue({ type: 'deletedArticle', level: 'high', law: '라 법', current: '라 법', where: '제14조의2제1항' }),
    issue({ type: 'missingPart', level: 'medium', law: '마 법', current: '마 법', where: '제2조제5호' }),
  ]));
  const its = reportItems(html);
  // 닮은 이름 후보가 붙은 ‘고쳐야 할 것’은 그 칸에 두고, 확인할 것을 ‘이렇게 하세요’에 적는다(예전 주황 “이것도 확인”)
  const nf = its.find((x) => x.attrs.tag === 'notFound');
  assert.equal(nf.b, 1); assert.equal(nf.attrs.check, '1');
  assert.match(nf.todo, /닮은 이름의 현행 법령이 맞는지 확인하고/); assert.match(nf.basis, /닮은 이름 「가나다 법」/);
  assert.equal(its.find((x) => x.attrs.tag === 'missingPart').b, 2); // 확인 등급은 ‘확인해 볼 것’ 칸
  // 근거 상자에 법령명·조항을 되풀이하지 않는다
  const del = its.find((x) => x.attrs.tag === 'deletedArticle');
  assert.doesNotMatch(del.basis, /「라 법」 제14조의2제1항 — /);
  assert.match(del.basis, /인용한 곳 「라 법」 제14조의2제1항 지금 상태 현행에서 “삭제”된 조문/);
  assert.match(html, /이 자료에는 담당 부서 정보가 없어 부서로 거를 수 없습니다/);
  // 거르면 다시 세는 숫자 칸: 항목마다 칸(data-b)과 곳 수(data-n), 머리 요약과 칸 머리띠는 data-cnt
  assert.deepEqual([nf.attrs.b, nf.attrs.n], ['1', '1']);
  assert.deepEqual(reportCounts(html), { 1: 2, 2: 1, 3: 0 });
  assert.match(html, /querySelectorAll\('\[data-cnt\]'\)/);
});
