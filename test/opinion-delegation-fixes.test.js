// ① 의견조회·④ 위임사항 — 오류 찾기·검증(940c078) “묶음 2(서식·위임)”와 552a0b1 검토의 작은 회귀, 재현 입력을 그대로 고정:
// 검토의견서 서식 연번 열(10번)·빈 행 여럿·예시 행(11번), 마련주체 “시도”·특정 시·도(12번), 법제처 조회 실패 표시(13번),
// 한국 시각 날짜(15번), 엑셀 세로 병합 칸(6번), 따옴표 안 “부칙”·“제9조(종전의 …)” 조문 머리·제명 바뀜과 시행령 인용(하 1~3)
// 위임사항 조회는 법제처 저장본으로 하므로 LAW_OFFLINE을 api.js보다 먼저 정한다
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { fillOpinionForm, findOpinionTable } = await import('../src/hwpx/opinion-form.js');
const { readHwpx, writeHwpx } = await import('../src/hwpx/package.js');
const { extractBlocks } = await import('../src/extract/index.js');
const { appliesTo, parseDelegationList, reviewDelegations } = await import('../src/delegation/index.js');
const { renderDelegationReport } = await import('../src/report/delegation-html.js');
const { renderReport } = await import('../src/report/html.js');
const { analyzeFile } = await import('../src/analyze.js');
const { planSchedule } = await import('../src/procedure/org-rules.js');
const { usage } = await import('../src/admin.js');
const { resolveHome } = await import('../src/home.js');
const { parseAmendment, describeOp } = await import('../src/bill/amend-text.js');
const { selfCheck } = await import('../src/ordinance/render.js');
const { findCitations } = await import('../src/impact/citations.js');
const { assessCitation, withRename } = await import('../src/impact/assess.js');

const ROOT = path.resolve(import.meta.dirname, '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'b2-'));

// 합성 서식: 머리 2줄(가로 병합 “검토의견”) + 데이터 행들
const P = (t) => `<hp:p id="0" paraPrIDRef="1" styleIDRef="0"><hp:run charPrIDRef="2">${t == null ? '' : `<hp:t>${t}</hp:t>`}</hp:run></hp:p>`;
const TC = (col, row, text, colSpan = 1, rowSpan = 1, h = 2000) => `<hp:tc name=""><hp:subList id="">${P(text)}</hp:subList><hp:cellAddr colAddr="${col}" rowAddr="${row}"/><hp:cellSpan colSpan="${colSpan}" rowSpan="${rowSpan}"/><hp:cellSz width="20000" height="${h}"/></hp:tc>`;
const section = (rows, cols, height) => `<?xml version="1.0" encoding="UTF-8"?><hs:sec>${P('검토의견서')}<hp:p id="0"><hp:run charPrIDRef="2"><hp:tbl id="1" rowCnt="${rows.length}" colCnt="${cols}"><hp:sz width="60000" widthRelTo="ABSOLUTE" height="${height}"/>${rows.map((r) => `<hp:tr>${r}</hp:tr>`).join('')}</hp:tbl></hp:run></hp:p></hs:sec>`;
const makeForm = (xml) => {
  const file = path.join(tmp(), 'form.hwpx');
  writeHwpx({ entries: [{ name: 'mimetype', data: Buffer.from('application/hwp+zip') }, { name: 'Contents/section0.xml', data: Buffer.from(xml) }] }, file);
  return file;
};
const ROWS = [{ provision: '안 제11조', revision: '수정안1', reason: '사유1' }, { provision: '안 제12조', revision: '수정안2', reason: '사유2' }];
const AUTHOR = { org: '대전광역시', dept: '법무담당관', rank: '', name: '홍길동', phone: '042-000-0000' };
const fill = (xml) => {
  const file = makeForm(xml);
  const out = path.join(path.dirname(file), 'out.hwpx');
  fillOpinionForm(file, out, ROWS, AUTHOR, { title: '공연법 일부개정법률안', lawName: '공연법', amendKind: '일부' });
  const sec = readHwpx(out).get('Contents/section0.xml');
  return { table: extractBlocks(out).blocks.find((b) => b.type === 'table'), sec };
};
const HEAD3 = [`${TC(0, 0, '개 정 안', 1, 2)}${TC(1, 0, '검토의견', 2, 1)}`, `${TC(1, 1, '수 정 안')}${TC(2, 1, '사   유')}`];
const blank3 = (row, text = null) => `${TC(0, row, text, 1, 1, 30000)}${TC(1, row, null, 1, 1, 30000)}${TC(2, row, null, 1, 1, 30000)}`;

test('10번: 연번 열이 앞에 있는 4열 서식 — 수정안은 “수정안” 머리 열에, 연번 칸에는 의견 번호', () => {
  const xml = section([
    `${TC(0, 0, '연번', 1, 2)}${TC(1, 0, '개 정 안', 1, 2)}${TC(2, 0, '검토의견', 2, 1)}`,
    `${TC(2, 1, '수 정 안')}${TC(3, 1, '사   유')}`,
    `${TC(0, 2, null, 1, 1, 30000)}${TC(1, 2, null, 1, 1, 30000)}${TC(2, 2, null, 1, 1, 30000)}${TC(3, 2, null, 1, 1, 30000)}`,
  ], 4, 34000);
  assert.deepEqual(findOpinionTable(xml).roles, { provision: 1, revision: 2, reason: 3, seq: 0 }); // 전에는 revision 0(연번)
  const { table } = fill(xml);
  assert.deepEqual(table.rows[2], [['1'], ['안 제11조'], ['수정안1'], ['사유1']]);
  assert.deepEqual(table.rows[3], [['2'], ['안 제12조'], ['수정안2'], ['사유2']]);
  // 수정안 머리가 없으면 구분·현행 열을 건너뛴 남은 열
  const xml2 = section([`${TC(0, 0, '구분')}${TC(1, 0, '개정안')}${TC(2, 0, '부처 검토')}${TC(3, 0, '사유')}`, `${TC(0, 1)}${TC(1, 1)}${TC(2, 1)}${TC(3, 1)}`], 4, 4000);
  assert.deepEqual(findOpinionTable(xml2).roles, { provision: 1, revision: 2, reason: 3 });
  const xml3 = section([`${TC(0, 0, '현행')}${TC(1, 0, '개정안')}${TC(2, 0, '의견')}${TC(3, 0, '사유')}`, `${TC(0, 1)}${TC(1, 1)}${TC(2, 1)}${TC(3, 1)}`], 4, 4000);
  assert.deepEqual(findOpinionTable(xml3).roles, { provision: 1, revision: 2, reason: 3 });
  // 35차 3-1: 수정안 칸에 요청문(“… 요청함”)이 오면 사유 앞 “※ 요청사항:”으로 옮기고 수정안 칸은 “별도 수정안 없음” — 조문 꼴(“⑤ …”)은 그대로
  // 36차 3-1: 끝말이 아니라 내용으로 — ““…”로 수정 필요함”은 조문만 수정안에, 인용부호 없는 “…둘 필요가 있음”은 요청
  const file = makeForm(xml);
  const out = path.join(path.dirname(file), 'req.hwpx');
  fillOpinionForm(file, out, [
    { provision: '안 부칙', revision: '시행일을 공포 후 1년으로 조정할 것을 요청함', reason: '준비 기간' },
    { provision: '안 제11조의2', revision: '⑤ 국가는 비용을 보조하여야 한다.', reason: '재정' },
    { provision: '안 제12조', revision: '“국가는 비용을 보조하여야 하며, 기준은 대통령령으로 정한다.”로 수정 필요함', reason: '기준' },
    { provision: '안 제13조', revision: '전문인력 기준은 대통령령으로 정하되, 유예기간을 둘 필요가 있음', reason: '준비' },
    { provision: '안 제14조', revision: '‘이주민’을 ‘외국인주민’으로 통일해 줄 것', reason: '용어' },
  ], AUTHOR, { title: 'T', lawName: 'T' });
  const rows = extractBlocks(out).blocks.find((b) => b.type === 'table').rows;
  assert.deepEqual(rows[2].slice(2), [['별도 수정안 없음'], ['※ 요청사항: 시행일을 공포 후 1년으로 조정할 것을 요청함', '준비 기간']]);
  assert.deepEqual(rows[3].slice(2), [['⑤ 국가는 비용을 보조하여야 한다.'], ['재정']]);
  assert.deepEqual(rows[4].slice(2), [['국가는 비용을 보조하여야 하며, 기준은 대통령령으로 정한다.'], ['기준']]);
  assert.deepEqual(rows[5].slice(2), [['별도 수정안 없음'], ['※ 요청사항: 전문인력 기준은 대통령령으로 정하되, 유예기간을 둘 필요가 있음', '준비']]);
  // 37차 1-4: “…해 줄 것”, 작은따옴표 낱말 인용은 요청
  assert.deepEqual(rows[6].slice(2), [['별도 수정안 없음'], ['※ 요청사항: ‘이주민’을 ‘외국인주민’으로 통일해 줄 것', '용어']]);
});

test('11번: 빈 행이 여럿 — 첫 빈 행을 견본으로 쓰고 남는 빈 행은 지움', () => {
  const xml = section([...HEAD3, blank3(2), blank3(3), blank3(4)], 3, 94000);
  assert.deepEqual(findOpinionTable(xml).roles, { provision: 0, revision: 1, reason: 2 }); // 전에는 서식을 찾지 못함(null)
  const { table, sec } = fill(xml);
  assert.equal(table.rows.length, 4);
  assert.deepEqual(table.rows.slice(2), [[['안 제11조'], ['수정안1'], ['사유1']], [['안 제12조'], ['수정안2'], ['사유2']]]);
  assert.match(sec, /rowCnt="4"/);
  assert.match(sec, /<hp:sz width="60000" widthRelTo="ABSOLUTE" height="34000"\/>/); // 4000 + 15000 × 2
  // 연번 숫자만 미리 적힌 빈 행도 빈 행
  assert.ok(findOpinionTable(section([...HEAD3, blank3(2, '1'), blank3(3, '2')], 3, 64000)));
});

test('11번: 마지막 행에 예시 글 — 그 행을 견본으로 쓰고 예시 글은 지움', () => {
  const xml = section([...HEAD3, blank3(2, '(예시) 제3조')], 3, 34000);
  assert.ok(findOpinionTable(xml)); // 전에는 null
  const { table, sec } = fill(xml);
  assert.deepEqual(table.rows[2], [['안 제11조'], ['수정안1'], ['사유1']]);
  assert.doesNotMatch(sec, /예시/);
  // 빈 행 + 예시 행
  assert.ok(findOpinionTable(section([...HEAD3, blank3(2, '예) 안 제3조'), blank3(3)], 3, 64000)));
  // 머리 아래에 내용이 든 행이 있으면 의견 표가 아니다(전과 같음)
  assert.equal(findOpinionTable(section([...HEAD3, blank3(2, '안 제3조'), blank3(3)], 3, 64000)), null);
});

test('11번: 예시 서식 두 개는 전과 같은 열·같은 견본 행', () => {
  for (const [f, roles] of [['의견조회_공연법/검토의견_서식.hwpx', { provision: 0, revision: 1, reason: 2 }], ['의견조회_재한외국인처우기본법/검토의견_양식.hwpx', { provision: 0, revision: 1, reason: 2 }]]) {
    const xml = readHwpx(path.join(ROOT, 'examples', f)).get('Contents/section0.xml');
    const t = findOpinionTable(xml);
    assert.deepEqual(t.roles, roles);
    assert.equal(t.extra.length, 0);
  }
});

test('12번: 마련주체 — “시도, 시군구”(점 없음)는 광역시에도, 특정 시·도 이름만 적힌 것은 그 시·도만', () => {
  const dj = resolveHome('대전광역시'), ys = resolveHome('대전광역시 유성구'), jeju = resolveHome('제주특별자치도'), gw = resolveHome('강원특별자치도 양구군');
  assert.equal(appliesTo('시도, 시군구', dj), true); // 전에는 false
  assert.equal(appliesTo('시도, 시군구', ys), true);
  assert.equal(appliesTo('시도', dj), true);
  assert.equal(appliesTo('제주특별자치도', dj), false); // 전에는 true(→ 제정 검토)
  assert.equal(appliesTo('제주특별자치도', jeju), true);
  assert.equal(appliesTo('서울특별시ㆍ대전광역시', dj), true);
  assert.equal(appliesTo('강원도', gw), false); // 시·도 몫
  assert.equal(appliesTo('강원도, 시ㆍ군', gw), true); // 옛 이름도 지금 이름으로
  assert.equal(appliesTo('특별시ㆍ통합특별시ㆍ광역시ㆍ특별자치시ㆍ도ㆍ특별자치도, 시ㆍ군ㆍ구', dj), true);
  assert.equal(appliesTo('특별시ㆍ통합특별시ㆍ광역시ㆍ특별자치시ㆍ도ㆍ특별자치도', ys), false);
});

test('13번: 위임 — 법제처 조회 실패를 판정 옆에 드러내고 같은 법 둘째 항목도 실패로 적음', async () => {
  const base = { ministry: '', form: '조례', required: true, requiredText: '필수', maker: '', promulgated: '', effective: '2026-12-01', lawKind: '', note: '' };
  const items = [
    { ...base, no: '1', law: '건축법', text: '제5조(적용의 완화) 조례로 정하는 바에 따라', article: '제5조', articleTitle: '적용의 완화' },
    { ...base, no: '2', law: '건축법', text: '제6조(기존의 건축물) 조례로 정한다', article: '제6조', articleTitle: '기존의 건축물' }];
  const logs = [];
  const r = await reviewDelegations(items, { home: resolveHome('대전광역시'), log: (m) => logs.push(m) });
  for (const x of r.items) {
    assert.ok(x.error, `${x.no}번 오류 기록`); // 전에는 둘째 항목에 오류가 없었음
    assert.match(x.why, /법제처 조회 실패 — 판정 확인 필요/);
  }
  assert.equal(logs.filter((l) => /법제처 조회 실패/.test(l)).length, 2);
  const html = renderDelegationReport(r, {});
  assert.match(html, /2<\/b> 법제처 조회 실패 — 판정 확인 필요/);
});

test('13번: 의견조회 — 영향 조회에서 조문을 받지 못한 후보를 보고서에 드러냄', () => {
  const dir = path.join(ROOT, 'examples', '의견조회_공연법');
  const a = analyzeFile(path.join(dir, fs.readdirSync(dir).find((x) => /의안원문/.test(x))));
  a.opinion = { rows: [], notes: [] };
  a.impact = { lawName: '공연법', candidates: 2, checked: 2, ordinances: [], local: [], errors: ['대전광역시 ○○ 조례: 법제처 응답 없음', '대전광역시 △△ 조례: 법제처 응답 없음'] };
  const html = renderReport([a], { fileUrl: (x) => x });
  assert.match(html, /후보 2건은 법제처에서 조문을 받지 못해 영향 판단에서 빠졌습니다 — 조회 실패, 결과 확인 필요/);
  assert.match(html, /대전광역시 ○○ 조례: 법제처 응답 없음/);
  assert.match(html, /회신 불필요 — 단, 영향 조회 일부 실패\(확인 필요\)/);
  a.impact.errors = [];
  assert.doesNotMatch(renderReport([a], { fileUrl: (x) => x }), /조회 실패/);
});

test('15번: 오늘 날짜는 한국 시각 — 한국 08:30(UTC 전날 23:30)에 시행일이 오늘이면 D-0', async () => {
  const real = Date.now;
  Date.now = () => Date.parse('2030-01-01T23:30:00Z'); // 2030-01-02 08:30 KST
  try {
    const r = await reviewDelegations([{ no: '1', law: '농어업회의소법', text: '제50조(지원) 조례로 정한다', article: '제50조', articleTitle: '지원', form: '조례', required: false, requiredText: '임의', maker: '시ㆍ군ㆍ구', promulgated: '', effective: '2030-01-02', lawKind: '', note: '' }], { home: resolveHome('대전광역시') });
    assert.equal(r.today, '2030-01-02'); // 전에는 UTC 날짜(2030-01-01)
    assert.equal(r.items[0].dday, 0);
    assert.equal(planSchedule({ schedule: { rows: [{ board: '2030-01-01' }] } }).rows[0].status, 'past');
  } finally { Date.now = real; }
  // 사용 현황 “이번 달”도 한국 시각 (UTC로는 9월 30일 16시 = 한국 10월 1일 01시)
  const now = new Date('2026-09-30T16:00:00Z');
  const u = usage([{ type: 'review', status: 'done', started: Date.parse('2026-09-30T17:00:00Z') }], undefined, now);
  assert.equal(u.rows.find((x) => x.type === 'review').month, 1);
});

test('6번: 위임 엑셀 세로 병합 칸 — 아래 행에 위 값을 채워 행이 빠지지 않음', () => {
  const src = path.join(ROOT, 'examples', '위임사항통보_목록_2026-09-22.xlsx');
  const make = (cols, merge) => {
    const p = readHwpx(src);
    let s = p.get('xl/worksheets/sheet1.xml');
    for (const row of [4, 7]) for (const col of cols) s = s.replace(new RegExp(`(<c r="${col}${row}"[^>]*?)(?: t="s")?>(?:<v>[^<]*</v>)</c>`), '$1/>');
    s = s.replace('</sheetData>', `</sheetData><mergeCells count="${merge.length * 2}">${merge.flatMap((c) => [`<mergeCell ref="${c}3:${c}4"/>`, `<mergeCell ref="${c}6:${c}7"/>`]).join('')}</mergeCells>`);
    p.set('xl/worksheets/sheet1.xml', s);
    const f = path.join(tmp(), 'm.xlsx');
    writeHwpx(p, f);
    return parseDelegationList(fs.readFileSync(f));
  };
  const flat = parseDelegationList(fs.readFileSync(src));
  // 법령명·소관·마련주체·공포일·시행일을 위 행과 병합 → 6건 그대로(전에는 4건)
  const all = make(['B', 'C', 'G', 'H', 'I'], ['B', 'C', 'G', 'H', 'I']);
  assert.equal(all.length, 6);
  assert.deepEqual(all.map((x) => [x.law, x.ministry, x.maker, x.promulgated, x.effective]), flat.map((x) => [x.law, x.ministry, x.maker, x.promulgated, x.effective]));
  // 마련주체 칸만 병합돼 비면 위 값
  const maker = make(['G'], ['G']);
  assert.deepEqual(maker.map((x) => x.maker), flat.map((x) => x.maker));
  // 법령명만 병합(다른 칸은 그냥 빔)이어도 행은 빠지지 않음
  assert.equal(make(['B', 'C', 'G', 'H', 'I'], ['B']).length, 6);
});

test('하1: 따옴표 안의 “부칙”은 부칙 개정 지시가 아님', () => {
  const ops = parseAmendment(['법률 제12345호 시험법 일부개정법률 제5조 중 “부칙 제2조”를 “부칙 제3조”로 한다.']).ops;
  assert.deepEqual(ops.map((o) => o.type), ['replace']); // 전에는 unknown(부칙 개정 지시)
  assert.deepEqual(ops[0].pairs, [['부칙 제2조', '부칙 제3조']]);
  // 진짜 부칙 개정 지시는 그대로 드러냄
  assert.equal(parseAmendment(['부칙 제2조 중 “2025년”을 “2026년”으로 한다.']).ops[0].type, 'unknown');
  assert.equal(parseAmendment(['법률 제12345호 공연법 일부개정법률 부칙 제2조 중 “2025년”을 “2026년”으로 한다.']).ops[0].type, 'unknown');
});

test('하2: 신설 조 제목 “제9조(종전의 위원회에 관한 경과조치)”는 지시가 아니라 본문', () => {
  const L0 = '시험법 일부를 다음과 같이 개정한다.';
  const lines = ['제9조를 다음과 같이 신설한다.', '제9조(종전의 위원회에 관한 경과조치) ① 이 법 시행 당시 종전의 위원회는 이 법에 따른 위원회로 한다.', '② 위원의 임기는 남은 기간으로 한다.'];
  const a = parseAmendment(lines);
  assert.deepEqual(a.ops.map(describeOp), ['제9조 신설']); // 전에는 신설 + 해석 실패(본문 둘째 줄이 떠돌이)
  assert.equal(a.ops[0].body.length, 2);
  const c = selfCheck([L0, ...lines], [[['<신  설>'], ['제9조(종전의 위원회에 관한 경과조치) ① 이 법 시행 당시 종전의 위원회는 이 법에 따른 위원회로 한다.']], [[''], ['  ② 위원의 임기는 남은 기간으로 한다.']]]).check;
  assert.equal(c.summary.errors, 0);
  assert.equal(c.summary.warnings, 0);
  // 옛 번호 괄호는 그대로 지시
  assert.deepEqual(parseAmendment(['제7조를 제8조로 하고, 제8조(종전의 제7조)제1항 중 “A”를 “B”로 한다.']).ops.map((o) => o.type), ['move', 'replace']);
});

test('하3: 제명이 바뀐 법의 시행령만 인용한 조례는 높음으로 올리지 않음', () => {
  const ord = { name: '시험 조례', articles: [
    { label: '제1조', title: '목적', text: '이 조례는 「공연법 시행령」 제5조에 따라 필요한 사항을 정함을 목적으로 한다.' },
    { label: '제2조', title: '정의', text: '이 조례는 「공연법」 제10조에 따른다.' }] };
  const ren = { type: 'rename', pairs: [['공연법', '공연예술법']] };
  const got = findCitations(ord, '공연법').map((c) => [c.kind, withRename(assessCitation(c, [], []), ren, c)]);
  const decree = got.find(([k]) => k === 'decree')[1];
  assert.equal(decree.level, 'low'); // 전에는 high(“인용 문구 정정 필요”와 “하위법령 개정 때 다시 확인”이 함께)
  assert.match(decree.reasons.at(-1), /하위법령 제명이 바뀌면/);
  assert.equal(got.find(([k]) => k !== 'decree')[1].level, 'high');
});
