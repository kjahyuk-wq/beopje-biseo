// 소관 부서 대응표(src/checkup/dept-map.js) — 배정표의 부서 칸을 채워 올리면 다음 검진부터 나눈다(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deptSheetXlsx, deptRows, NO_DEPT } from '../src/checkup/dept-sheet.js';
import { readXlsxRows } from '../src/extract/xlsx.js';
import { xlsxBuffer } from '../src/xlsx-write.js';

process.env.DEPTS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'depts-'));
const { parseDeptSheet, saveDepts, loadDepts, clearDepts, withDepts } = await import('../src/checkup/dept-map.js');
test.after(() => fs.rmSync(process.env.DEPTS_DIR, { recursive: true, force: true }));

const item = (name, where, dept = '') => ({ bucket: 1, n: 1, depts: [dept], group: { name, dept }, where, sub: '', prob: 'ㄱ', todo: 'ㄴ', basis: [] });
const items = [item('가 조례', '제1조'), item('나 조례', '제3조'), item('나 조례', '제7조'), item('다 규칙', '제2조', '총무과'), item('라 조례', '제1조')];
const r = { home: { org: '시험시' }, date: '2026-12-23' };

test('배정표를 내려받아 부서만 채워 올리면 다음 배정표가 나뉜다', () => {
  // 내려받은 배정표 → ‘배정표’ 시트의 부서 칸을 채움
  const rows = readXlsxRows(deptSheetXlsx(r, { items }), { name: '배정표' });
  assert.equal(rows[0][0], '부서');
  assert.equal(rows.filter((x) => x[0] === NO_DEPT).length, 4);
  const want = { '가 조례|제1조': '환경과', '나 조례|제3조': '복지과', '나 조례|제7조': '교통과' };
  for (const x of rows.slice(1)) x[0] = want[`${x[2]}|${x[3]}`] ?? x[0];
  const got = parseDeptSheet(xlsxBuffer([{ name: '부서별 요약', widths: [10], rows: [['부서', '조례·규칙 수'], ['환경과', 1]] }, { name: '배정표', widths: [10], rows }]));
  assert.equal(got.blank, 1);
  saveDepts('시험시', got, { who: '시험' });
  const after = deptRows(r, { items: withDepts(items, loadDepts('시험시')) });
  assert.deepEqual(after.map((x) => `${x.name} ${x.where} ${x.dept}`).sort(), ['가 조례 제1조 환경과', '나 조례 제3조 복지과', '나 조례 제7조 교통과', '다 규칙 제2조 총무과', `라 조례 제1조 ${NO_DEPT}`].sort());
  // 부서가 둘인 조례의 새 조는 두 부서 모두에게
  assert.deepEqual(withDepts([item('나 조례', '제9조')], loadDepts('시험시'))[0].depts.sort(), ['교통과', '복지과']);
});

test('나중에 일부만 올리면 그 조례만 바뀌고, 지우면 비워진다', () => {
  const one = (name, dept) => parseDeptSheet(xlsxBuffer([{ name: '내 표', widths: [10], rows: [['부서', '조례 이름'], [dept, name]] }]));
  saveDepts('시험시', one('나 조례', '미래과'));
  const m = loadDepts('시험시');
  assert.deepEqual(m.names['나 조례'], ['미래과']);
  assert.deepEqual(m.names['가 조례'], ['환경과']);
  assert.deepEqual(withDepts([item('나 조례', '제3조')], m)[0].depts, ['미래과']);
  assert.deepEqual(loadDepts('다른시').names, {});
  clearDepts('시험시');
  assert.deepEqual(loadDepts('시험시').names, {});
});

test('표가 아니거나 부서가 하나도 없으면 까닭을 알린다', () => {
  assert.throws(() => parseDeptSheet(xlsxBuffer([{ name: 'x', widths: [10], rows: [['이름', '값'], ['ㄱ', 'ㄴ']] }])), /찾지 못했습니다/);
  assert.throws(() => parseDeptSheet(deptSheetXlsx(r, { items: [item('가 조례', '제1조')] })), /부서가 적힌 줄이 없습니다/);
});

test('배정표에 요청 공문 문안이 있고 수가 배정표와 같다, 거르기 시트가 둘이면 이름 정의도 둘', async () => {
  const { requestText } = await import('../src/checkup/dept-sheet.js');
  const { readZipEntries } = await import('../src/extract/zip.js');
  const its = items.map((x, i) => (i ? x : { ...x, isNew: true }));
  const rows = deptRows(r, { items: its }), text = requestText(r, rows).join('\n');
  assert.match(text, /자치법규 4건의 5개 항목\(고칠 곳 5, 확인할 곳 0\), 1개 부서/);
  assert.match(text, /점검 기준일: 2026\. 12\. 23\./);
  assert.match(text, /확인되지 않은 4개 항목/);
  assert.match(text, /1부\. {2}끝\.$/);
  const buf = deptSheetXlsx(r, { items: its });
  assert.ok(readXlsxRows(buf, { name: '안내' }).some((x) => /^제목 {2}자치법규/.test(x[0] ?? '')));
  const wb = readZipEntries(buf).get('xl/workbook.xml')().toString('utf8');
  assert.equal(wb.match(/<definedNames>/g).length, 1);
  assert.equal(wb.match(/<definedName /g).length, 2);
});

test('부서가 적어 돌려준 회신은 다음 배정표에 채워지되, 담당자에게 주는 것에만 넣는다', async () => {
  const { replyOf } = await import('../src/checkup/dept-map.js');
  const its = [item('마 조례', '제1조', '환경과'), item('마 조례', '제2조', '환경과')];
  const rows = readXlsxRows(deptSheetXlsx(r, { items: its }), { name: '배정표' });
  rows[1][7] = '개정 예정(3월)';
  const up = (x) => parseDeptSheet(xlsxBuffer([{ name: '배정표', widths: [10], rows: x }]));
  saveDepts('회신시', up(rows));
  const m = loadDepts('회신시'), col = (opts) => readXlsxRows(deptSheetXlsx(r, { items: its, ...opts }), { name: '배정표' }).slice(1).map((x) => x[7] ?? '');
  assert.deepEqual(col({ reply: replyOf(m) }), ['개정 예정(3월)', '']);
  assert.deepEqual(col({}), ['', ''], '누구나 받는 배정표에는 없다');
  // 문제가 달라졌으면 옛 회신을 붙이지 않는다
  assert.equal(replyOf(m)({ name: '마 조례', where: '제1조', prob: '다른 문제', dept: '환경과' }), '');
  // 회신 칸을 비워 다시 올려도 받은 회신은 남는다
  rows[1][7] = ''; saveDepts('회신시', up(rows));
  assert.equal(Object.keys(loadDepts('회신시').replies).length, 1);
});

test('시트 이름이 바뀌거나 ‘새로 생긴 것’만 채워도 읽고, 수식 오류는 넘기고, ‘지움’은 지운다', () => {
  const sh = (name, rows) => ({ name, widths: [10], rows: [['부서', '조례·규칙', '조', '무엇이 문제인가'], ...rows] });
  const sum = { name: '부서별 요약', widths: [10], rows: [['부서', '조례·규칙 수'], ['환경과', '3']] };
  const got = parseDeptSheet(xlsxBuffer([sum, sh('배정표 (2)', [[NO_DEPT, 'A 조례', '제1조', 'ㄱ'], ['#N/A', 'B 조례', '제1조', 'ㄱ'], ['0', 'C 조례', '제1조', 'ㄱ']]), sh('새로 생긴 것', [['환경과', 'A 조례', '제1조', 'ㄱ']])]));
  assert.deepEqual(got.names, { 'A 조례': ['환경과'] });
  assert.equal(got.blank, 0); assert.equal(got.bad, 2);
  assert.throws(() => parseDeptSheet(xlsxBuffer([sh('배정표', [['가과', 'A 조례', '제1조', 'ㄱ']]), sh('새로 생긴 것', [['나과', 'A 조례', '제1조', 'ㄱ']])])), /시트마다 다릅니다: A 조례 제1조/);
  assert.throws(() => parseDeptSheet(xlsxBuffer([sh('배정표', [['가|나', 'A 조례', '제1조', 'ㄱ']])])), /쓸 수 없습니다/);
  saveDepts('지움시', parseDeptSheet(xlsxBuffer([sh('배정표', [['가과', 'A 조례', '제1조', 'ㄱ'], ['나과', 'B 조례', '제1조', 'ㄱ']])])));
  saveDepts('지움시', parseDeptSheet(xlsxBuffer([sh('배정표', [['지움', 'A 조례', '제1조', 'ㄱ'], [NO_DEPT, 'B 조례', '제1조', 'ㄱ']])])));
  assert.deepEqual(loadDepts('지움시').names, { 'B 조례': ['나과'] });
});

test('회신: 근거만 다른 줄은 따로, 시트마다 다르면 새로 적은 쪽, 부서를 비운 회신도 남는다', async () => {
  const { replyOf } = await import('../src/checkup/dept-map.js');
  const H = ['부서', '구분', '조례·규칙', '조', '무엇이 문제인가', '할 일', '근거', '처리 결과(부서 기재)'];
  const row = (dept, basis, reply, where = '제1조') => [dept, '고칠 곳', '바 조례', where, 'ㄱ', 'ㄴ', basis, reply];
  const up = (main, fresh) => saveDepts('회신둘', parseDeptSheet(xlsxBuffer([{ name: '배정표', widths: [10], rows: [H, ...main] }, ...(fresh ? [{ name: '새로 생긴 것', widths: [10], rows: [H, ...fresh] }] : [])])));
  const at = (basis, dept = '환경과', where = '제1조') => replyOf(loadDepts('회신둘'))({ name: '바 조례', where, prob: 'ㄱ', basis, dept });
  up([row('환경과', '법', '개정 예정'), row('환경과', '시행령', '해당 없음')]);
  assert.deepEqual([at('법'), at('시행령')], ['개정 예정', '해당 없음']);
  // 배정표 시트만 고치고 ‘새로 생긴 것’에는 미리 채워 준 옛 회신이 남은 파일
  up([row('환경과', '법', '3월 개정')], [row('환경과', '법', '개정 예정')]);
  assert.equal(at('법'), '3월 개정');
  assert.throws(() => up([row('환경과', '법', 'A')], [row('환경과', '법', 'B')]), /처리 결과가 시트마다 다릅니다/);
  // 부서는 배정표에, 회신은 부서를 비운 시트에
  up([row('환경과', '규칙', '')], [row(NO_DEPT, '규칙', '검토 중')]);
  assert.equal(at('규칙'), '검토 중');
});

test('‘새로 생긴 것’ 시트만 올리면 이미 정한 다른 조의 부서는 그대로다', () => {
  const sh = (name, rows) => ({ name, widths: [10], rows: [['부서', '조례·규칙', '조', '무엇이 문제인가'], ...rows] });
  saveDepts('나눔시', parseDeptSheet(xlsxBuffer([sh('배정표', [['건축과', '사 조례', '제3조', 'ㄱ'], ['주택과', '사 조례', '제7조', 'ㄱ']])])));
  saveDepts('나눔시', parseDeptSheet(xlsxBuffer([sh('새로 생긴 것', [['공원과', '사 조례', '제9조', 'ㄱ'], ['총무과', '아 조례', '제1조', 'ㄱ']])])));
  const d = (w, n = '사 조례') => withDepts([item(n, w)], loadDepts('나눔시'))[0].depts;
  assert.deepEqual([d('제3조'), d('제7조'), d('제9조'), d('제1조', '아 조례')], [['건축과'], ['주택과'], ['공원과'], ['총무과']]);
});
