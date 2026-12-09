// 부서별 배정표(2026. 12. 9.) — 보고서와 같은 항목에서 고칠 곳·확인할 곳만, 부서마다 한 줄, 엑셀로
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';

const { ROOT } = await import('../src/config.js');
const { deptRows, deptSummary, deptSheetXlsx } = await import('../src/checkup/dept-sheet.js');
const { readZipEntries } = await import('../src/extract/zip.js');
const { checkupItems } = await import('../src/report/checkup-items.js');

const all = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'snapshot', 'stats.json.gz')))).results;
const jg = Object.values(all).find((x) => x.home.org === '대전광역시 중구');

test('배정표 줄: 고칠 곳·확인할 곳만, 부서별 합계가 줄 수와 같다', () => {
  const rows = deptRows(jg);
  const items = checkupItems(jg).filter((x) => x.bucket === 1 || x.bucket === 2);
  assert.ok(rows.length >= items.length);
  assert.ok(rows.every((x) => ['고칠 곳', '확인할 곳'].includes(x.bucket) && x.dept && x.name));
  const sum = deptSummary(rows);
  assert.equal(sum.reduce((n, m) => n + m.fix + m.check, 0), rows.length);
  assert.ok(sum.some((m) => m.dept === '의회사무국'));
});

test('엑셀: 시트 세 장, 머리줄·노란 칸·거르기', () => {
  const buf = deptSheetXlsx(jg);
  const zip = readZipEntries(buf);
  const text = (n) => zip.get(n)().toString('utf8');
  assert.match(text('xl/workbook.xml'), /부서별 요약[\s\S]*배정표[\s\S]*안내/);
  const s2 = text('xl/worksheets/sheet2.xml');
  assert.match(s2, /처리 결과\(부서 기재\)/);
  assert.match(s2, /<autoFilter ref="A1:H\d+"\/>/);
  assert.match(s2, /s="3"/);
  assert.match(text('xl/worksheets/sheet3.xml'), /대전광역시 중구 자치법규 건강검진/);
});
