// 검토의견 서식 채우기 — 합성 HWPX로 표 행 복제·담당자 치환·재읽기를 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeHwpx } from '../src/hwpx/package.js';
import { fillOpinionForm, findOpinionTable } from '../src/hwpx/opinion-form.js';
import { extractBlocks } from '../src/extract/index.js';
import { readZipEntries } from '../src/extract/zip.js';
import { draftOpinions } from '../src/opinion/draft.js';
import { parseAmendment } from '../src/bill/amend-text.js';
import { parseCompareTables } from '../src/bill/compare-table.js';
import { verifyBill } from '../src/bill/verify.js';

const P = (t) => `<hp:p id="0" paraPrIDRef="1" styleIDRef="0"><hp:run charPrIDRef="2">${t == null ? '' : `<hp:t>${t}</hp:t>`}</hp:run><hp:linesegarray><hp:lineseg textpos="0"/></hp:linesegarray></hp:p>`;
const TC = (col, row, text, colSpan = 1, rowSpan = 1) => `<hp:tc name=""><hp:subList id="">${P(text)}</hp:subList><hp:cellAddr colAddr="${col}" rowAddr="${row}"/><hp:cellSpan colSpan="${colSpan}" rowSpan="${rowSpan}"/><hp:cellSz width="20000" height="${row === 2 ? 30000 : 2000}"/></hp:tc>`;
const SECTION = `<?xml version="1.0" encoding="UTF-8"?><hs:sec>`
  + P('“000”에 대한 검토의견서')
  + P('※ 담당자 : 000과  000사무관(전화번호 기재)')
  + `<hp:p id="0"><hp:run charPrIDRef="2"><hp:tbl id="1" rowCnt="3" colCnt="3"><hp:sz width="60000" widthRelTo="ABSOLUTE" height="34000"/>`
  + `<hp:tr>${TC(0, 0, '개 정 안', 1, 2)}${TC(1, 0, '검 토 의 견', 2, 1)}</hp:tr>`
  + `<hp:tr>${TC(1, 1, '수정안')}${TC(2, 1, '검토사유')}</hp:tr>`
  + `<hp:tr>${TC(0, 2)}${TC(1, 2)}${TC(2, 2)}</hp:tr>`
  + `</hp:tbl></hp:run></hp:p></hs:sec>`;

function makeForm() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'form-'));
  const file = path.join(dir, 'form.hwpx');
  writeHwpx({ entries: [
    { name: 'mimetype', data: Buffer.from('application/hwp+zip') },
    { name: 'Contents/section0.xml', data: Buffer.from(SECTION) },
  ] }, file);
  return { dir, file };
}

test('서식: 열 역할을 머리칸 글자로 가린다', () => {
  const t = findOpinionTable(SECTION);
  assert.deepEqual(t.roles, { provision: 0, revision: 1, reason: 2 });
});

test('서식: 빈 행을 의견 수만큼 복제하고 담당자·제목을 채운다', () => {
  const { dir, file } = makeForm();
  const out = path.join(dir, 'out.hwpx');
  fillOpinionForm(file, out, [
    { provision: '안 제3조\n③ 가', revision: '③ 나', reason: '사유 1' },
    { provision: '안 제4조', revision: '원안 동의', reason: '사유 2\n· 둘째 줄' },
  ], { org: '대전광역시', dept: '교육운영과', rank: '주무관', name: '홍길동', phone: '042-000-0000' }, { title: '공연법 일부개정법률안', lawName: '공연법', amendKind: '일부' });

  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'form-'));
  const stale = path.join(dir2, 'form.hwpx');
  writeHwpx({ entries: [
    { name: 'mimetype', data: Buffer.from('application/hwp+zip') },
    { name: 'Contents/section0.xml', data: Buffer.from(SECTION.replace('“000”에 대한 검토의견서', '「도로법」 개정안에 대한 검토의견서')) },
  ] }, stale);
  const rows = [{ provision: '안 제3조', revision: '원안 동의', reason: '사유' }];
  const who = { org: '대전광역시', dept: '교육운영과', rank: '주무관', name: '홍길동', phone: '042' };
  assert.equal(fillOpinionForm(stale, path.join(dir2, 'o.hwpx'), rows, who, { title: '공연법 일부개정법률안', lawName: '공연법' }).otherLaw, '도로법');
  assert.equal(fillOpinionForm(stale, path.join(dir2, 'o.hwpx'), rows, who, { title: '도로법 일부개정법률안', lawName: '도로법' }).otherLaw, null);
  // 표준 서식의 자리표시 「법률명」은 다른 법률이 아니다
  const blank = path.join(dir2, 'blank.hwpx');
  writeHwpx({ entries: [
    { name: 'mimetype', data: Buffer.from('application/hwp+zip') },
    { name: 'Contents/section0.xml', data: Buffer.from(SECTION.replace('“000”에 대한 검토의견서', '「법률명」 제·개정 안에 대한 검토의견서')) },
  ] }, blank);
  assert.equal(fillOpinionForm(blank, path.join(dir2, 'o.hwpx'), rows, who, { title: '공연법 일부개정법률안', lawName: '공연법', amendKind: '일부' }).otherLaw, null);

  const { blocks } = extractBlocks(out);
  const paras = blocks.filter((b) => b.type === 'para').map((b) => b.text);
  assert.ok(paras.includes('“공연법 일부개정법률안”에 대한 검토의견서'));
  assert.ok(paras.includes('※ 담당자 : 대전광역시 교육운영과 주무관 홍길동(042-000-0000)'));
  const table = blocks.find((b) => b.type === 'table');
  assert.equal(table.rows.length, 4);
  assert.deepEqual(table.rows[2], [['안 제3조', '③ 가'], ['③ 나'], ['사유 1']]);
  assert.deepEqual(table.rows[3], [['안 제4조'], ['원안 동의'], ['사유 2', '· 둘째 줄']]);

  // 행 수·행 주소·표 높이(빈 행 30000 → 15000 × 2)와, mimetype이 맨 앞 무압축인지
  const buf = fs.readFileSync(out);
  const sec = readZipEntries(buf).get('Contents/section0.xml')().toString('utf8');
  assert.match(sec, /rowCnt="4"/);
  assert.match(sec, /rowAddr="3"/);
  assert.match(sec, /<hp:sz width="60000" widthRelTo="ABSOLUTE" height="34000"\/>/);
  assert.equal(buf.subarray(30, 38).toString(), 'mimetype');
  assert.equal(buf.readUInt16LE(8), 0);
});

test('의견 초안: 자구 오류는 회신 의견이 아니라 참고로 — 줄 단위로 짚는다', () => {
  const lines = ['제3조를 다음과 같이 신설한다.', '제3조(센터) ① 장관은 센터가 다음 각 호의 어느 하나에 해당하는 경우에는 취소할 수 있다.', '  1. 그 밖에 대통령으로 정하는 사항'];
  const tbl = [{ rows: [[['현 행'], ['개 정 안']], [['<신  설>'], ['제3조(센터) ① 장관은 센터가 다음 각 호의 어느 하나에 해당하는 경우에 취소할 수 있다.', '  1. 그 밖에 대통령으로 정하는 사항']]] }];
  const amend = parseAmendment(lines);
  const table = parseCompareTables(tbl);
  const result = { amend, table, check: verifyBill(amend, table), bill: {} };
  const { rows, notes } = draftOpinions(result);
  assert.equal(rows.length, 0);
  const wording = notes.filter((n) => n.kind === '자구');
  assert.deepEqual(wording.map((r) => r.label), ['제3조제1항', '제3조제1항제1호']);
  assert.match(wording[0].reason, /경우에는/);
  assert.equal(wording[1].revision, '1. 그 밖에 대통령령으로 정하는 사항');
});

test('의견 초안: 문제가 없으면 의견 없음', () => {
  const lines = ['제3조를 다음과 같이 신설한다.', '제3조(센터) ① 장관은 취소할 수 있다.'];
  const tbl = [{ rows: [[['현 행'], ['개 정 안']], [['<신  설>'], ['제3조(센터) ① 장관은 취소할 수 있다.']]] }];
  const amend = parseAmendment(lines);
  const table = parseCompareTables(tbl);
  assert.equal(draftOpinions({ amend, table, check: verifyBill(amend, table), bill: {} }).rows.length, 0);
});
