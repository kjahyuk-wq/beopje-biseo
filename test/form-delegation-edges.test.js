// ① 의견조회 검토의견서 서식·④ 위임사항 — 5079e43 검토 지적 재현 입력을 그대로 고정:
// 빈 행·머리 칸 세로 병합 서식은 받지 않음(1), 마련주체에 시·도 이름이 괄호·나열로 붙은 꼴(2),
// 위임 엑셀 두 줄 머리 둘째 줄·한 항목이 두 행(3), 예시 행 견본의 글자 모양(4), 조문·개정사유 열 배정(5)
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { fillOpinionForm, findOpinionTable, inspectForm } = await import('../src/hwpx/opinion-form.js');
const { readHwpx, writeHwpx } = await import('../src/hwpx/package.js');
const { extractBlocks } = await import('../src/extract/index.js');
const { appliesTo, parseDelegationList } = await import('../src/delegation/index.js');
const { findForm } = await import('../src/opinion/index.js');
const { resolveHome } = await import('../src/home.js');

const ROOT = path.resolve(import.meta.dirname, '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'r46-'));

// 합성 서식 — 칸 글자 모양(charPr)을 칸마다 줄 수 있게
const P = (t, cp = 2) => `<hp:p id="0" paraPrIDRef="1" styleIDRef="0"><hp:run charPrIDRef="${cp}">${t == null ? '' : `<hp:t>${t}</hp:t>`}</hp:run></hp:p>`;
const TC = (col, row, text, colSpan = 1, rowSpan = 1, cp = 2) => `<hp:tc name=""><hp:subList id="">${P(text, cp)}</hp:subList><hp:cellAddr colAddr="${col}" rowAddr="${row}"/><hp:cellSpan colSpan="${colSpan}" rowSpan="${rowSpan}"/><hp:cellSz width="20000" height="3000"/></hp:tc>`;
const section = (rows, cols) => `<?xml version="1.0" encoding="UTF-8"?><hs:sec>${P('검토의견서')}<hp:p id="0"><hp:run charPrIDRef="2"><hp:tbl id="1" rowCnt="${rows.length}" colCnt="${cols}"><hp:sz width="60000" widthRelTo="ABSOLUTE" height="${rows.length * 3000}"/>${rows.map((r) => `<hp:tr>${r}</hp:tr>`).join('')}</hp:tbl></hp:run></hp:p></hs:sec>`;
const row = (r, texts, cp) => texts.map((t, c) => TC(c, r, t, 1, 1, cp)).join('');
const makeForm = (xml, dir = tmp()) => {
  const file = path.join(dir, 'form.hwpx');
  writeHwpx({ entries: [{ name: 'mimetype', data: Buffer.from('application/hwp+zip') }, { name: 'Contents/section0.xml', data: Buffer.from(xml) }] }, file);
  return file;
};
const ROWS = [{ provision: '안 제11조', revision: '수정안1', reason: '사유1' }, { provision: '안 제12조', revision: '수정안2', reason: '사유2' }];
const fill = (xml) => {
  const file = makeForm(xml);
  const out = path.join(path.dirname(file), 'out.hwpx');
  fillOpinionForm(file, out, ROWS, { org: '대전광역시', dept: '법무담당관', rank: '', name: '홍길동', phone: '042' }, { title: 'T', lawName: 'T' });
  return { table: extractBlocks(out).blocks.find((b) => b.type === 'table'), sec: readHwpx(out).get('Contents/section0.xml') };
};

test('1: 빈 행에 세로 병합 칸이 있거나 머리 칸 세로 병합이 빈 행까지 걸친 서식은 받지 않고 이유를 남김', () => {
  // 빈 행 “비고” 칸이 두 행 세로 병합 — 전에는 받아서 칸 겹침·표 밖 칸
  const F = section([row(0, ['개정안', '수정안', '사유', '비고']), `${row(1, [null, null, null])}${TC(3, 1, null, 1, 2)}`, row(2, [null, null, null])], 4);
  const why = [];
  assert.equal(findOpinionTable(F, why), null);
  assert.match(why[0], /빈 행에 세로로 병합한 칸/);
  // 머리 “구분” 칸이 세 행 세로 병합(빈 행까지) — 전에는 받아서 행 수에 따라 표 밖 칸·빈자리
  const G = section([`${TC(0, 0, '구분', 1, 3)}${['개정안', '수정안', '사유'].map((t, i) => TC(i + 1, 0, t)).join('')}`, [1, 2, 3].map((c) => TC(c, 1, null)).join(''), [1, 2, 3].map((c) => TC(c, 2, null)).join('')], 4);
  const why2 = [];
  assert.equal(findOpinionTable(G, why2), null);
  assert.match(why2[0], /머리 칸의 세로 병합이 빈 행까지/);
  // 의견조회: 같은 폴더의 서식이 그 꼴이면 “서식 아님”과 이유
  const dir = tmp();
  makeForm(G, dir);
  fs.writeFileSync(path.join(dir, 'bill.hwpx'), '');
  const w = [];
  assert.equal(findForm(path.join(dir, 'bill.hwpx'), w), null);
  assert.match(w.join(), /form\.hwpx 표 1: 머리 칸의 세로 병합/);
  // 머리 안에서만 세로 병합(두 줄 머리)·빈 행 가로 병합은 그대로 받음
  const E = section([`${TC(0, 0, '개정안', 1, 2)}${TC(1, 0, '검토의견', 2, 1)}`, `${TC(1, 1, '수정안')}${TC(2, 1, '사유')}`, row(2, [null, null, null])], 3);
  assert.ok(findOpinionTable(E));
  const I = section([row(0, ['개정안', '수정안', '사유', '비고']), `${row(1, [null, null])}${TC(2, 1, null, 2, 1)}`], 4);
  assert.deepEqual(findOpinionTable(I).roles, { provision: 0, revision: 1, reason: 2 });
  assert.deepEqual(fill(I).table.rows[2], [['안 제12조'], ['수정안2'], ['사유2'], ['사유2']]); // 가로 병합 칸은 읽을 때 두 열로 펼쳐짐
});

test('1: 예시 서식 두 개는 그대로 받음', () => {
  for (const f of ['의견조회_공연법/검토의견_서식.hwpx', '의견조회_재한외국인처우기본법/검토의견_양식.hwpx']) {
    const why = [];
    assert.ok(inspectForm(path.join(ROOT, 'examples', f), why));
    assert.deepEqual(why, []);
  }
});

test('2: 마련주체에 시·도 이름이 괄호·나열로 붙은 꼴 — 그 시·도에만으로 읽지 않음', () => {
  const H = ['대전광역시', '대전광역시 유성구', '제주특별자치도', '경기도', '경기도 수원시', '세종특별자치시', '강원특별자치도 양구군'].map((o) => resolveHome(o));
  const t = (m) => H.map((h) => (appliesTo(m, h) ? 'O' : '.')).join('');
  assert.equal(t('시ㆍ도(제주특별자치도 제외)'), 'O..O.O.'); // 전에는 제주만
  assert.equal(t('시ㆍ군ㆍ구(세종특별자치시 포함)'), '.O..OOO'); // 전에는 세종만
  assert.equal(t('시ㆍ도, 제주특별자치도'), 'O.OO.O.'); // 전에는 제주만
  assert.equal(t('경기도, 시ㆍ군'), '.O.OO.O'); // 시·군은 모두, 시·도 중에는 경기도
  // 이름 단독이면 그 시·도만
  assert.equal(t('제주특별자치도'), '..O....');
  assert.equal(t('세종특별자치시'), '.....O.');
  assert.equal(t('강원도'), '.......');
  // 전부터 같던 표기
  for (const [m, want] of [['시ㆍ도', 'O.OO.O.'], ['시ㆍ군ㆍ구', '.O..O.O'], ['시ㆍ도, 시ㆍ군ㆍ구', 'OOOOOOO'], ['특별시ㆍ광역시', 'O.OO.O.'], ['특별시ㆍ광역시ㆍ특별자치시ㆍ도ㆍ특별자치도', 'O.OO.O.'],
    ['광역', 'OOOOOOO'], ['기초', '.O..O.O'], ['', 'OOOOOOO'], ['지방자치단체', 'OOOOOOO'], ['도', 'O.OO.O.'], ['도ㆍ시ㆍ군', 'OOOOOOO'], ['시ㆍ도지사', 'OOOOOOO'], ['특별자치시ㆍ특별자치도', 'O.OO.O.']]) {
    assert.equal(t(m), want, m);
  }
});

// 합성 위임 엑셀 — 예시 목록의 꾸러미에 시트만 바꾼다
const L = 'ABCDEFGHIJKLM';
const xesc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function sheet(rows, merges) {
  const p = readHwpx(path.join(ROOT, 'examples', '위임사항통보_목록_2026-09-22.xlsx'));
  let s = p.get('xl/worksheets/sheet1.xml');
  const data = rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => (v === '' ? `<c r="${L[j]}${i + 1}" s="1"/>` : `<c r="${L[j]}${i + 1}" t="inlineStr"><is><t>${xesc(v)}</t></is></c>`)).join('')}</row>`).join('');
  s = s.replace(/<sheetData>[\s\S]*<\/sheetData>/, `<sheetData>${data}</sheetData>`).replace(/<mergeCells[\s\S]*?<\/mergeCells>/, '');
  s = s.replace('</sheetData>', `</sheetData><mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`);
  p.set('xl/worksheets/sheet1.xml', s);
  const f = path.join(tmp(), 'x.xlsx');
  writeHwpx(p, f);
  return parseDelegationList(fs.readFileSync(f));
}
const H1 = ['연번', '법령명', '소관부처', '자치법규 위임사항', '자치법규 형식', '필수 자치법규 여부', '자치법규 마련주체', '공포일', '시행일', '법률', '대통령령', '총리령ㆍ부령', '비고'];
const item = (no, law, text, note = '') => [no, law, '부처', text, '조례', '필수', '시ㆍ도', '2026-01-01', '2026-12-01', 'o', '', '', note];

test('3: 위임 엑셀 — 두 줄 머리 둘째 줄(“조문·내용”)은 항목이 아님', () => {
  const H1b = [...H1]; H1b[4] = '';
  const H2b = ['', '', '', '조문', '내용', '', '', '', '', '', '', '', ''];
  const items = sheet([H1b, H2b, item('1', '가법', '제3조'), item('2', '나법', '제4조')], [...'ABCFGHIJKLM'].map((c) => `${c}1:${c}2`).concat('D1:E1'));
  assert.deepEqual(items.map((x) => [x.no, x.law]), [['1', '가법'], ['2', '나법']]); // 전에는 3건(첫 건이 머리 “연번·법령명·조문”)
});

test('3: 위임 엑셀 — 한 항목이 물리적으로 두 행(모든 칸 세로 병합, 둘째 행엔 비고만)이면 한 건', () => {
  const blank = Array(12).fill('').concat('추가 비고');
  const items = sheet([H1, item('1', '가법', '제3조 조례로', '비고1'), blank, item('2', '나법', '제4조')], [...'ABCDEFGHIJ'].map((c) => `${c}2:${c}3`));
  assert.deepEqual(items.map((x) => [x.no, x.law, x.note]), [['1', '가법', '비고1\n추가 비고'], ['2', '나법', '']]); // 전에는 1번이 두 건
  // 같은 법 둘째 위임(법령명만 병합, 위임사항은 따로)은 그대로 두 건
  const two = sheet([H1, item('1', '가법', '제3조 조례로'), ['2', '', '부처', '제5조 조례로', '조례', '필수', '시ㆍ도', '2026-01-01', '2026-12-01', 'o', '', '', ''], item('3', '나법', '제4조')], ['B2:B3']);
  assert.deepEqual(two.map((x) => [x.no, x.law]), [['1', '가법'], ['2', '가법'], ['3', '나법']]);
});

test('4: “(예시)” 행이 견본이면 예시 글자 모양을 따르지 않음 — 같은 열 빈 행 칸, 없으면 기본(0)', () => {
  const H = section([row(0, ['개정안', '수정안', '사유']), row(1, ['(예시) 제3조', '예시 수정', '예시 사유'], 7), row(2, [null, null, null], 2)], 3);
  const { sec } = fill(H);
  assert.doesNotMatch(sec, /charPrIDRef="7"/); // 전에는 예시 글자 모양(7)
  assert.match(sec, /<hp:run charPrIDRef="2"><hp:t>수정안1<\/hp:t>/);
  assert.doesNotMatch(sec, /예시/);
  const H2 = section([row(0, ['개정안', '수정안', '사유']), row(1, ['예) 제3조', '예) 수정', '예) 사유'], 7)], 3);
  assert.match(fill(H2).sec, /<hp:run charPrIDRef="0"><hp:t>수정안1<\/hp:t>/);
  // 빈 행이 견본이면 그 칸 글자 모양 그대로
  const H3 = section([row(0, ['개정안', '수정안', '사유']), row(1, [null, null, null], 5), row(2, ['(예시) 제3조', '', ''], 7)], 3);
  assert.match(fill(H3).sec, /<hp:run charPrIDRef="5"><hp:t>수정안1<\/hp:t>/);
});

test('5: 조문·현행·개정사유 열은 부처 쪽 — 우리 수정안·사유는 검토의견 쪽 칸에', () => {
  // [조문|개정안|검토의견|비고] — 전에는 수정안이 “조문” 열에
  const J = section([row(0, ['조문', '개정안', '검토의견', '비고']), row(1, [null, null, null, null])], 4);
  assert.deepEqual(findOpinionTable(J).roles, { provision: 1, revision: undefined, reason: 2 });
  assert.deepEqual(fill(J).table.rows[1], [[], ['안 제11조'], ['수정안: 수정안1', '사유1'], []]);
  // [현행|개정안|개정사유|검토의견] — 전에는 사유가 “개정사유” 열에
  const Pk = section([row(0, ['현행', '개정안', '개정사유', '검토의견']), row(1, [null, null, null, null])], 4);
  assert.deepEqual(findOpinionTable(Pk).roles, { provision: 1, revision: undefined, reason: 3 });
  assert.deepEqual(fill(Pk).table.rows[2], [[], ['안 제12조'], [], ['수정안: 수정안2', '사유2']]);
  // 수정안 머리가 있으면 전과 같음
  const K = section([row(0, ['구분', '개정안', '의견', '사유']), row(1, [null, null, null, null])], 4);
  assert.deepEqual(findOpinionTable(K).roles, { provision: 1, revision: 2, reason: 3 });
});

// 505313b 검토 지적 재현 입력 — 개정사유·제안사유 열만 있는 서식, 마련주체·시행일만 다른 병합 행, 남는 빈 행의 세로 병합,
// 예시 행만 있는 서식의 글자 모양, 괄호 뒤 가운뎃점·괄호가 걸리는 주체
test('6: 우리 의견을 적을 다른 사유·의견 열이 없으면 개정사유·제안사유 열을 사유 칸으로(5079e43처럼)', () => {
  const V = section([row(0, ['개정안', '수정안', '개정사유']), row(1, [null, null, null])], 3);
  assert.deepEqual(findOpinionTable(V).roles, { provision: 0, revision: 1, reason: 2 }); // 505313b는 서식 아님
  assert.deepEqual(fill(V).table.rows[1], [['안 제11조'], ['수정안1'], ['사유1']]);
  const V3 = section([row(0, ['개정안', '수정안', '제안사유']), row(1, [null, null, null])], 3);
  assert.deepEqual(findOpinionTable(V3).roles, { provision: 0, revision: 1, reason: 2 });
  const V2 = section([row(0, ['현행', '개정안', '수정의견', '개정사유']), row(1, [null, null, null, null])], 4);
  assert.deepEqual(findOpinionTable(V2).roles, { provision: 1, revision: 2, reason: 3 });
  assert.deepEqual(fill(V2).table.rows[2], [[], ['안 제12조'], ['수정안2'], ['사유2']]);
  // 검토의견 열이 따로 있으면 개정사유 열은 부처 쪽(505313b와 같음)
  const Pk = section([row(0, ['현행', '개정안', '개정사유', '검토의견']), row(1, [null, null, null, null])], 4);
  assert.equal(findOpinionTable(Pk).roles.reason, 3);
});

test('6: 서식을 받지 않으면 늘 이유를 남김', () => {
  const cases = [
    [section([row(0, ['개정안', '수정안', '사유']), row(1, [null, null, null]), row(2, ['합계', '', ''])], 3), /빈 행 아래에 글이 든 행/],
    [section([row(0, ['개정안', '수정안', '사유']), row(1, ['제3조', '가', '나'])], 3), /빈 행.*없음/],
    [section([row(0, ['조문', '개정 의견', '비고']), row(1, [null, null, null])], 3), /사유·검토의견 열을 찾지 못함/],
  ];
  for (const [xml, re] of cases) {
    const why = [];
    assert.equal(findOpinionTable(xml, why), null);
    assert.match(why.join(), re);
  }
});

test('6: 남는 빈 행에만 세로 병합이 있으면 받고 그 행을 지우며 함께 정리(표 구조·높이 맞음)', () => {
  // 머리 + 견본 빈 행 + 남는 빈 행 둘(첫 칸 두 행 세로 병합)
  const U2 = section([row(0, ['개정안', '수정안', '사유']), row(1, [null, null, null]), `${TC(0, 2, null, 1, 2)}${TC(1, 2, null)}${TC(2, 2, null)}`, `${TC(1, 3, null)}${TC(2, 3, null)}`], 3);
  assert.deepEqual(findOpinionTable(U2).roles, { provision: 0, revision: 1, reason: 2 }); // 505313b는 서식 아님
  const { sec } = fill(U2);
  const tbl = sec.match(/<hp:tbl\b[\s\S]*?<\/hp:tbl>/)[0];
  assert.equal(tbl.match(/rowCnt="(\d+)"/)[1], '3');
  assert.equal((tbl.match(/<hp:tr>/g) ?? []).length, 3);
  assert.doesNotMatch(tbl, /rowSpan="2"/);
  // 표 높이 = 머리 3000 + 새 행 두 개(견본 3000을 나누되 최소 2835) — 남는 행 높이를 세로 병합 칸(두 행 높이)으로 잘못 덜지 않음
  assert.equal(tbl.match(/<hp:sz width="\d+" widthRelTo="\w+" height="(\d+)"/)[1], String(3000 + 2835 * 2));
  // 견본(첫 빈 행)에 세로 병합이 있으면 그대로 거부
  const F = section([row(0, ['개정안', '수정안', '사유', '비고']), `${row(1, [null, null, null])}${TC(3, 1, null, 1, 2)}`, row(2, [null, null, null])], 4);
  assert.equal(findOpinionTable(F), null);
});

test('6: 예시 행만 있는 서식 — 서식 안의 글자 모양 중 크기·글꼴이 같고 색·기울임이 없는 것을 고름(새로 더하지 않음)', () => {
  const cp = (id, color, extra = '', h = 1000, font = 1) => `<hh:charPr id="${id}" height="${h}" textColor="${color}" shadeColor="none"><hh:fontRef hangul="${font}"/>${extra}<hh:underline type="NONE"/></hh:charPr>`;
  const header = (list) => `<?xml version="1.0" encoding="UTF-8"?><hh:head><hh:refList><hh:charProperties itemCnt="${list.length}">${list.join('')}</hh:charProperties></hh:refList></hh:head>`;
  const run = (hdr) => {
    const dir = tmp();
    const file = path.join(dir, 'form.hwpx');
    const xml = section([row(0, ['개정안', '수정안', '사유']), row(1, ['(예시) 제3조', '예시 수정', '예시 사유'], 7)], 3);
    writeHwpx({ entries: [{ name: 'mimetype', data: Buffer.from('application/hwp+zip') }, { name: 'Contents/header.xml', data: Buffer.from(hdr) }, { name: 'Contents/section0.xml', data: Buffer.from(xml) }] }, file);
    const out = path.join(dir, 'out.hwpx');
    fillOpinionForm(file, out, ROWS, { org: 'O', dept: 'D', rank: '', name: 'N', phone: 'T' }, { title: 'T', lawName: 'T' });
    const p = readHwpx(out);
    assert.equal(p.get('Contents/header.xml'), hdr); // 글자 모양을 더하지 않음
    return p.get('Contents/section0.xml').match(/<hp:run charPrIDRef="(\d+)"><hp:t>수정안1</)[1];
  };
  // 예시 글자 모양(7)이 파란 기울임 — 색·기울임만 다른 3을
  assert.equal(run(header([cp(0, '#000000', '', 1300, 2), cp(3, '#000000'), cp(7, '#0000FF', '<hh:italic/>')])), '3');
  // 똑같은 것은 없고 크기·글꼴이 같은 검은 글자(5)가 있으면 그것
  assert.equal(run(header([cp(0, '#000000', '', 1300, 2), cp(5, '#000000', '<hh:strikeout shape="NONE"/>'), cp(7, '#FF0000')])), '5');
  // 예시 글자 모양이 이미 검은 글자·기울임 없음이면 그대로
  assert.equal(run(header([cp(0, '#000000', '', 1300, 2), cp(7, '#000000')])), '7');
  // 맞는 것이 없으면 기본(0)
  assert.equal(run(header([cp(0, '#000000', '', 1300, 2), cp(7, '#0000FF', '<hh:italic/>')])), '0');
});

test('6: 위임 엑셀 — 법령명·위임사항이 병합돼도 마련주체·시행일만 다른 행은 따로 된 항목', () => {
  const it = (no, law, text, maker, eff = '2026-12-01') => [no, law, '부처', text, '조례', '필수', maker, '2026-01-01', eff, 'o', '', '', ''];
  // 연번 빈 칸, 마련주체 다름
  const a = sheet([H1, it('1', '가법', '제3조 조례로', '시ㆍ도'), it('', '', '', '시ㆍ군ㆍ구'), it('2', '나법', '제4조', '시ㆍ도')], ['B2:B3', 'D2:D3']);
  assert.deepEqual(a.map((x) => [x.law, x.maker]), [['가법', '시ㆍ도'], ['가법', '시ㆍ군ㆍ구'], ['나법', '시ㆍ도']]); // 505313b는 2건(둘째 행 사라짐)
  // 연번도 병합, 마련주체 다름
  const b = sheet([H1, it('1', '가법', '제3조 조례로', '시ㆍ도'), it('', '', '', '시ㆍ군ㆍ구'), it('2', '나법', '제4조', '시ㆍ도')], ['A2:A3', 'B2:B3', 'D2:D3']);
  assert.deepEqual(b.map((x) => [x.no, x.maker]), [['1', '시ㆍ도'], ['1', '시ㆍ군ㆍ구'], ['2', '시ㆍ도']]);
  // 시행일만 다름
  const c = sheet([H1, it('1', '가법', '제3조 조례로', '시ㆍ도'), it('', '', '', '시ㆍ도', '2027-06-01'), it('2', '나법', '제4조', '시ㆍ도')], ['B2:B3', 'D2:D3']);
  assert.deepEqual(c.map((x) => x.effective), ['2026-12-01', '2027-06-01', '2026-12-01']);
  // 둘째 행이 첫 행과 같은 값·빈 칸뿐이면(비고만 다름) 한 건
  const d = sheet([H1, it('1', '가법', '제3조 조례로', '시ㆍ도'), [...it('', '', '', '시ㆍ도').slice(0, 12), '추가 비고'], it('2', '나법', '제4조', '시ㆍ도')], ['B2:B3', 'D2:D3']);
  assert.deepEqual(d.map((x) => [x.law, x.note]), [['가법', '추가 비고'], ['나법', '']]);
});

test('6: 마련주체 — 괄호 뒤 가운뎃점, 괄호는 바로 앞 주체에만', () => {
  const H = ['대전광역시', '대전광역시 유성구', '경기도', '경기도 수원시', '세종특별자치시', '제주특별자치도'].map((o) => resolveHome(o));
  const t = (m) => H.map((h) => (appliesTo(m, h) ? 'O' : '.')).join('');
  assert.equal(t('시(특별자치시 제외)ㆍ군'), '.O.O..'); // 505313b는 모두 해당(“시 ㆍ군”을 못 읽음)
  assert.equal(t('시ㆍ도 및 시ㆍ군ㆍ구(세종특별자치시 제외)'), 'OOOOOO'); // 505313b는 세종 빠짐 — 제외는 시ㆍ군ㆍ구에만
  assert.equal(t('시ㆍ도(세종특별자치시 제외)'), 'O.O..O'); // 시·도에 걸린 괄호는 그대로
});
