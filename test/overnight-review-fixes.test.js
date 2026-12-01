// 2026. 10. 17. 독립 전체 검토(a2d4c10 → fa01577)에서 찾은 회귀 — 재현 입력을 그대로 고정
//   과태료 한도 꼴은 test/fine-won-table.test.js 표에, 여기는 그 밖의 것
//   대전 조례(금고·부칙·의회·따옴표·별표)는 법제처 저장본으로 읽으므로 LAW_OFFLINE을 api.js보다 먼저 정한다
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems, reportCounts } from './_report.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { checkEnactment } = await import('../src/enact/check.js');
const { dashDiff } = await import('../src/ordinance/render.js');
const { procedureFor, councilSteps, shownSteps } = await import('../src/procedure/index.js');
const { runAmend } = await import('../src/amend-cli.js');
const { buildNotice } = await import('../src/notice/index.js');
const { procedureSection } = await import('../src/report/procedure-html.js');
const { findOpinionTable, fillOpinionForm } = await import('../src/hwpx/opinion-form.js');
const { writeHwpx } = await import('../src/hwpx/package.js');
const { extractBlocks } = await import('../src/extract/index.js');
const { parseAmendment, describeOp } = await import('../src/bill/amend-text.js');
const { selfCheck } = await import('../src/ordinance/render.js');
const { appliesTo } = await import('../src/delegation/index.js');
const { resolveHome } = await import('../src/home.js');
const { renderCheckupReport, renderFixReport } = await import('../src/report/checkup-html.js');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const AUTHOR = { dept: '법무담당관', name: '홍길동', phone: '042-000-0000' };
const amend = (query, edits) => runAmend({ query, edits, outDir: tmp('ovn-'), useLlm: false, noticeDate: '2026-10-16', author: AUTHOR });
const ids = (p) => p.procedure.steps.map((s) => s.id);

test('1 [상]: 제정 점검 — “그 금액은 2천만원 이하”, “과태료는 … 2천만원까지”, “과태료의 상한은 2천만원”은 1천만원 초과 오류', async () => {
  const refs = { laws: [], similar: [] };
  for (const text of [
    '① 제5조를 위반한 자에게는 과태료를 부과하되, 그 금액은 2천만원 이하로 한다.',
    '① 제5조를 위반한 자에게는 과태료를 부과한다. ② 제1항에 따른 과태료는 위반 횟수에 따라 2천만원까지 부과할 수 있다.',
    '① 제5조를 위반한 자에게는 과태료를 부과한다. ② 과태료의 상한은 2천만원으로 한다.',
  ]) {
    const draft = { title: '대전광역시 시험 조례', articles: [{ jo: 1, title: '목적', text: '이 조례는 시험을 목적으로 한다.', basis: [] }, { jo: 2, title: '금지', text: '누구든지 시험장에서 흡연하여서는 아니 된다.', basis: [] }, { jo: 3, title: '과태료', text, basis: [] }] };
    const c = await checkEnactment(draft, refs, { verifyCitations: false });
    assert.ok(c.issues.some((x) => x.level === 'error' && /1천만원 이하여야/.test(x.title)), text);
  }
});

test('2 [중]: 대비표 개정안 칸 — 어절 일부만 지운 이름은 새 이름이 온전히 보이게(앞뒤 어절), 바꾸기는 바뀐 어절만(76999f2 그대로)', () => {
  assert.equal(dashDiff('「승강기시설 안전관리법」', '「승강기 안전관리법」'), '「승강기 안전관리법」');
  assert.equal(dashDiff('「시설물의 안전관리 및 유지관리에 관한 특별법」', '「시설물의 안전 및 유지관리에 관한 특별법」'), '---------안전 및 -----------------------'); // 이어진 대시는 한 묶음(7ecc9c2 검토)
  assert.equal(dashDiff('「고용보험법 및 산업재해보상보험의 보험료징수 등에 관한 법률」', '「고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률」'), '「고용보험 및 --------------------------------------------');
  // 76999f2가 바란 것 — 바꾸기는 바뀐 어절만, 순수 삭제는 앞뒤 어절
  assert.equal(dashDiff('위원회는 10명 이내로 구성한다.', '위원회는 15명 이내로 구성한다.'), '--------15명--------------.');
  assert.equal(dashDiff('위원회는 10명 이내로 구성한다.', '위원회는 이내로 구성한다.'), '위원회는 이내로 --------.');
  // 숫자만 줄어든 것(100명 → 10명)은 바꾸기
  assert.equal(dashDiff('위원회는 100명 이내로 구성한다.', '위원회는 10명 이내로 구성한다.'), '--------10명--------------.');
  // 새 글자가 든 바꾸기(「데이터기반행정 → 「인공지능 및 데이터 기반 행정)는 그대로 바뀐 어절만
  assert.equal(dashDiff('「데이터기반행정 활성화에 관한 법률」에 따른다.', '「인공지능 및 데이터 기반 행정 활성화에 관한 법률」에 따른다.'), '「인공지능 및 데이터 기반 행정----------------------------.');
});

test('3 [중]: 개정 대상 조문의 “금고”(시 금고·금고동)는 형벌이 아님 — 상위법 위임 확인 단계 없음, 형벌 금고는 그대로', async () => {
  for (const [mst, edits] of [
    ['2076837', [{ type: 'replace', target: '제9조제2항', find: '1년 정기예금', replace: '1년 만기 정기예금' }]], // 기금관리기본 조례
    ['1930973', [{ type: 'replace', target: '제8조제3항', find: '예치ㆍ관리한다', replace: '예치하여 관리한다' }]], // 고향사랑 기부금 조례
    ['1907653', [{ type: 'replace', target: '제3조제2항', find: '일원에 둔다', replace: '일대에 둔다' }]], // 반려동물공원(금고동)
  ]) {
    const { pkg } = await amend(mst, edits);
    assert.equal(pkg.procedure.flags.penalty, null, mst);
    assert.ok(!ids(pkg).includes('delegation') && !pkg.procedure.steps.some((s) => s.title === '상위법 위임 확인'), mst);
    assert.equal(shownSteps(pkg.procedure).length, 10, mst);
  }
  // 형벌인 금고(“금고에 처한다”, “3년 이하의 금고”)·벌금은 그대로 상위법 위임 확인
  for (const target of ['위반한 자는 1년 이하의 금고에 처한다.', '3년 이하의 징역 또는 3년 이하의 금고', '100만원 이하의 벌금']) {
    const p = procedureFor({ kind: '조례', mode: 'amend', text: '1년', target });
    assert.ok(p.steps.some((s) => s.id === 'delegation'), target);
  }
  for (const target of ['시 금고에 예치한다.', '금고의 지정', '대전광역시 유성구 금고동 일원에 둔다.']) {
    assert.ok(!procedureFor({ kind: '조례', mode: 'amend', text: '1년', target }).steps.some((s) => s.id === 'delegation'), target);
  }
});

test('4 [중]: 부칙 적용례(“… 사용허가를 신청하는 경우부터 적용한다”)는 권리 제한 판단에 넣지 않음 — 제재·비용 판단에는 부칙을 넣음', async () => {
  const { pkg } = await amend('1943299', { edits: [{ type: 'replace', target: '제8조제3호', find: '50퍼센트', replace: '70퍼센트' }], addenda: ['제1조(시행일) 이 조례는 2027년 1월 1일부터 시행한다.', '제2조(감면에 관한 적용례) 제8조제3호의 개정규정은 이 조례 시행 이후 사용허가를 신청하는 경우부터 적용한다.'] });
  assert.equal(pkg.procedure.flags.regulation, null);
  assert.ok(!ids(pkg).includes('delegation'));
  assert.equal(shownSteps(pkg.procedure).length, 10);
  // 본문의 허가는 그대로 권리 제한
  assert.equal(procedureFor({ kind: '조례', text: '사용하려는 자는 시장의 허가를 받아야 한다.' }).flags.regulation, '허가');
  assert.equal(procedureFor({ kind: '조례', text: '1년', addenda: '종전의 규정에 따라 허가를 받은 자는 이 조례에 따라 허가를 받은 것으로 본다.' }).flags.regulation, null);
  // 부칙의 과태료 경과조치(“… 과태료는 종전의 규정에 따른다”)는 제재를 새로 두는 것이 아님 — 과태료 한도·규제 심사 단계 없음(전체검토2 10번)
  //   부칙이 과태료를 새로 정하면 그대로 제재 판단에 넣음
  const tr = procedureFor({ kind: '조례', text: '1년', addenda: '이 조례 시행 전의 위반행위에 대한 과태료는 종전의 규정에 따른다.' });
  assert.ok(!tr.steps.some((s) => s.id === 'fine' || s.id === 'regulation'));
  assert.ok(procedureFor({ kind: '조례', text: '1년', addenda: '제2조를 위반한 자에게는 100만원 이하의 과태료를 부과한다.' }).steps.some((s) => s.id === 'fine'));
  // 비용(감면)은 부칙이 있어도 그대로
  assert.equal(pkg.procedure.flags.cost, '감면');
});

test('5 [중]: 의회 소관 — 보고서·화면·명령줄 절차가 같고(의회 절차), 행정안전부 보고(지방자치법 제35조) 단계가 있음', async () => {
  const { pkg } = await amend('2076875', [{ type: 'replace', target: '제12조제2항', find: '30일', replace: '60일' }]); // 대전광역시의회 행정사무 감사 및 조사조례
  const council = pkg.notice.council;
  assert.ok(council);
  const steps = shownSteps(pkg.procedure, council);
  assert.deepEqual(steps.map((s) => s.title), ['대전광역시의회사무처와 협의', '의원·위원회 발의', '조례안 예고', '위원회 심사·본회의 의결', '이송', '행정안전부 보고', '공포']);
  assert.deepEqual(steps.find((s) => s.title === '행정안전부 보고').basis, ['지방자치법 제35조']);
  assert.ok(!steps.some((s) => /사전심사|조례규칙심의회|시의회 제출/.test(s.title)));
  // 보고서도 같은 단계
  const html = procedureSection(pkg.procedure, { council });
  for (const s of steps) assert.ok(html.includes(`<span class="t">${s.title}</span>`), s.title);
  assert.match(fs.readFileSync(pkg.files.html, 'utf8'), /행정안전부 보고/);
  // 의회규칙은 보고 단계를 만들지 않음(의회사무처 확인)
  const rule = buildNotice({ billTitle: '가 일부개정규칙안', reason: '…', mainPoints: ['가'], kind: '규칙', lawName: '대전광역시의회사무처 직무대리 규칙' });
  assert.deepEqual(councilSteps({ ...pkg.procedure, kind: '규칙' }, rule.council).map((s) => s.title), ['대전광역시의회사무처와 협의', '의결·공포']);
  // 단체장 소관은 그대로 10단계
  const { pkg: mayor } = await amend('2076837', [{ type: 'replace', target: '제9조제2항', find: '1년 정기예금', replace: '1년 만기 정기예금' }]);
  assert.equal(mayor.notice.council, null);
  assert.equal(shownSteps(mayor.procedure, mayor.notice.council).length, 10);
});

// 합성 서식 (test/form-delegation-edges.test.js와 같은 꼴)
const P = (t) => `<hp:p id="0" paraPrIDRef="1" styleIDRef="0"><hp:run charPrIDRef="2">${t == null ? '' : `<hp:t>${t}</hp:t>`}</hp:run></hp:p>`;
const TC = (col, row, text, colSpan = 1, rowSpan = 1, h = 3000) => `<hp:tc name=""><hp:subList id="">${P(text)}</hp:subList><hp:cellAddr colAddr="${col}" rowAddr="${row}"/><hp:cellSpan colSpan="${colSpan}" rowSpan="${rowSpan}"/><hp:cellSz width="20000" height="${h}"/></hp:tc>`;
const section = (rows, cols) => `<?xml version="1.0" encoding="UTF-8"?><hs:sec>${P('검토의견서')}<hp:p id="0"><hp:run charPrIDRef="2"><hp:tbl id="1" rowCnt="${rows.length}" colCnt="${cols}"><hp:sz width="60000" widthRelTo="ABSOLUTE" height="${rows.length * 3000}"/>${rows.map((r) => `<hp:tr>${r}</hp:tr>`).join('')}</hp:tbl></hp:run></hp:p></hs:sec>`;
const row = (r, texts) => texts.map((t, c) => TC(c, r, t)).join('');

test('6a [하]: 표 맨 위에 간격용 빈 칸 행이 있는 서식을 받음(a2d4c10처럼) — 채운 표 구조 정상, 받지 않으면 늘 이유', () => {
  const F = section([row(0, [null, null, null]), row(1, ['개정안', '수정안', '사유']), row(2, [null, null, null])], 3);
  const found = findOpinionTable(F, []);
  assert.ok(found);
  assert.deepEqual(found.roles, { provision: 0, revision: 1, reason: 2 });
  const dir = tmp('ovn-form-');
  const file = path.join(dir, 'form.hwpx');
  writeHwpx({ entries: [{ name: 'mimetype', data: Buffer.from('application/hwp+zip') }, { name: 'Contents/section0.xml', data: Buffer.from(F) }] }, file);
  const out = path.join(dir, 'out.hwpx');
  fillOpinionForm(file, out, [{ provision: '안 제11조', revision: '수정안1', reason: '사유1' }, { provision: '안 제12조', revision: '수정안2', reason: '사유2' }], { org: '대전광역시', dept: '법무담당관', rank: '', name: '홍길동', phone: '042' }, { title: 'T', lawName: 'T' });
  const sec = fs.readFileSync(out).length && extractBlocks(out).blocks.find((b) => b.type === 'table');
  assert.deepEqual(sec.rows.slice(1), [[['개정안'], ['수정안'], ['사유']], [['안 제11조'], ['수정안1'], ['사유1']], [['안 제12조'], ['수정안2'], ['사유2']]]);
  // 맨 위 빈 칸 행 아래 머리만 있고 빈 행이 없으면 이유를 남김
  const why = [];
  assert.equal(findOpinionTable(section([row(0, [null, null, null]), row(1, ['개정안', '수정안', '사유'])], 3), why), null);
  assert.match(why.join(), /채울 빈 행/);
});

test('6b [하]: 신설 조 머리 “제9조(종전의 제7조에 따른 …)” + “…로 한다.” 본문은 지시가 아니라 신설 본문', () => {
  const L0 = '시험법 일부를 다음과 같이 개정한다.';
  const body = '제9조(종전의 제7조에 따른 지정의 효력) 종전의 제7조에 따라 지정된 센터는 제8조에 따라 지정된 센터로 한다.';
  const lines = ['제9조를 다음과 같이 신설한다.', body];
  const a = parseAmendment(lines);
  assert.deepEqual(a.ops.map(describeOp), ['제9조 신설']);
  assert.equal(a.ops[0].body.length, 1);
  const c = selfCheck([L0, ...lines], [[['<신  설>'], [body]]]).check;
  assert.equal(c.summary.errors, 0);
  assert.equal(c.summary.warnings, 0);
  // 옛 번호로 바로 닫히는 괄호는 그대로 지시
  assert.deepEqual(parseAmendment(['제7조를 제8조로 하고, 제8조(종전의 제7조)제1항 중 “A”를 “B”로 한다.']).ops.map((o) => o.type), ['move', 'replace']);
});

test('6c [하]: 바꿀 문구는 현행 조문의 따옴표 꼴을 따름 — 곧은따옴표 조문이면 곧은따옴표, 신설 글만 둥근따옴표', async () => {
  const { pkg } = await amend('1191447', [{ type: 'replace', target: '제3조제1항', find: '(이하 "제한장소"라 한다)', replace: '(이하 "공회전 제한장소"라 한다)' }]); // 자동차 공회전 제한조례
  assert.equal(pkg.amendLines[1], '제3조제1항 각 호 외의 부분 중 “(이하 "제한장소"라 한다)”를 “(이하 "공회전 제한장소"라 한다)”로 한다.');
  assert.ok(pkg.compareRows.flat(2).some((l) => l.includes('"공회전 제한장소"라')));
  assert.ok(!pkg.compareRows.flat(2).some((l) => /[“‘]공회전/.test(l)));
  assert.equal(pkg.check.summary.errors, 0);
});

test('6d [하]: 마련주체 “대전광역시는 제외”만 — 다른 시·도·시·군·구는 해당, 대전광역시만 해당 없음', () => {
  const maker = '대전광역시는 제외';
  assert.equal(appliesTo(maker, resolveHome('대전광역시')), false);
  for (const org of ['세종특별자치시', '제주특별자치도', '서울특별시', '경기도 수원시', '대전광역시 유성구']) assert.equal(appliesTo(maker, resolveHome(org)), true, org);
  // 시·도 이름만 적힌 줄은 그대로 그 시·도만
  assert.equal(appliesTo('제주특별자치도', resolveHome('제주특별자치도')), true);
  assert.equal(appliesTo('제주특별자치도', resolveHome('서울특별시')), false);
});

test('6e·f·g [하]: 검진 보고서 칩·머리 안내 숫자도 거르기를 따르고, 일괄개정안 안내는 “노란 줄 N줄(확인할 곳 M곳)”, 의회 소관 표에 확인 필요', () => {
  const r = {
    home: { org: '대전광역시' }, date: '2026-10-17', ordinances: 2, citations: 3, laws: 2, errors: [], gaps: [
      { law: '가법', label: '제3조', sentence: '조례로 정한다', optional: true, citingOrdinances: [] },
    ],
    issues: [
      { type: 'renamed', level: 'high', ordinance: { name: '가 조례', mst: '1', department: '가과' }, articles: [{ label: '제2조' }], article: {}, law: '가법', context: '…', to: '나법' },
      { type: 'renamed', level: 'high', ordinance: { name: '나 조례', mst: '2', department: '가과' }, articles: [{ label: '제2조' }], article: {}, law: '다법', context: '…', to: '라법', similar: [{ name: '라법' }] },
    ],
    summary: { high: 2, medium: 0, gaps: 0, ordinancesHit: 2, byType: { renamed: 2 } },
  };
  const html = renderCheckupReport(r);
  // 머리 요약·칸 머리띠 숫자(data-cnt)와 조례 수(data-ords)는 거르면 보이는 항목으로 다시 센다
  assert.deepEqual(reportCounts(html), { 1: 2, 2: 0, 3: 1 });
  assert.equal(html.split('data-cnt="1"').length - 1, 2); assert.equal(html.split('data-ords="1"').length - 1, 2);
  assert.match(html, /querySelectorAll\('\[data-cnt\]'\)\.forEach\(function \(e\) \{ e\.textContent = fmt\(cnt\[e\.dataset\.cnt\]\); \}\)/);
  assert.match(html, /querySelectorAll\('\[data-ords\]'\)/);
  assert.match(html, /그 일을 하기로 할 때만 조례가 필요한 위임 1건은 ‘참고’/);
  assert.deepEqual(reportItems(html).map((x) => x.attrs.depts), ['가과', '가과', '']);
  // 정비안 보고서
  const fix = { packages: [], failed: [], manual: [] };
  const bulk = [{ kind: '조례', title: '가 일괄개정조례안', count: 3, rows: 9, places: 24, review: 12, reviewRows: 9, notes: [], files: { hwpx: 'a.hwpx', notice: 'b.hwpx', html: 'c.html' } }];
  bulk.council = [{ name: '대전광역시의회 인사청문회 조례', kind: '조례', places: 1, rows: [{ units: ['제22조'], from: '가', to: '나', note: '자치법규명 정정 · 확인 필요' }] }];
  bulk.failed = [];
  const fh = renderFixReport(fix, { home: { org: '대전광역시' }, date: '2026-10-17' }, (u) => u, bulk);
  assert.ok(fh.includes('노란 줄 9줄(비고 “확인 필요”, 확인할 곳 12곳)'));
  assert.ok(fh.includes('제22조: 「가」 → 「나」 <span class="check"><i aria-hidden="true">!</i>확인 필요</span>'));
});

test('6i [하]: 별표 지시에 why가 없으면 입법예고 주요내용을 지시 내용으로(“undefined” 없음)', async () => {
  const { pkg } = await amend('1943299', [{ type: 'annex_replace', target: '별표 1', row: '생활관', find: '10,000원', replace: '12,000원' }]);
  const text = pkg.notice.lines.join('\n');
  assert.doesNotMatch(text, /undefined/);
  assert.match(text, /가\. 생활관란 “10,000원”을 “12,000원”으로 변경\(안 별표 1\)/);
});
