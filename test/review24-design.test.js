// 24차 디자인 검토 — 대비표 바뀐 부분 표시(한글 밑줄·HTML 노란 칠 같은 범위), 별표 대비 칸 나눔, 표 머리행 되풀이, 의안 앞장 표·의회 소관
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compareMarks, annexRowLines } from '../src/bill/compare-marks.js';
import { billCover, writeAmendHwpx, writeNoticeHwpx } from '../src/hwpx/amend-doc.js';
import { readHwpx } from '../src/hwpx/package.js';
import { dashDiff } from '../src/ordinance/render.js';

const show = (m) => m.map((s) => s.map((g) => (g.u ? `[${g.s}]` : g.s)).join(''));

test('D4·D14·L7: 바뀐 부분 — 조 머리·(생 략)은 표시 없음, 신설·삭제 칸은 전체, 현행 쪽 바뀐 어절도', () => {
  assert.deepEqual(show(compareMarks(['제8조(사용료의 감면) 원장은 다음'], ['제8조(사용료의 감면) ------------.']).new), ['제8조(사용료의 감면) ------------.']);
  assert.deepEqual(show(compareMarks(['  1. ∼ 4. (생  략)'], ['  1. ∼ 4. (현행과 같음)']).old), ['  1. ∼ 4. (생  략)']);
  const ins = compareMarks(['<신  설>'], ['5. 다자녀가정: 30퍼센트']);
  assert.deepEqual([show(ins.old), show(ins.new)], [['[<신  설>]'], ['[5. 다자녀가정: 30퍼센트]']]);
  const t = compareMarks(['제9조(사용료의 반환) 가'], ['제9조(사용료의 환급) ------']);
  assert.deepEqual(show(t.new), ['제9조([사용료의 환급]) ------']);
  // 만든 쪽이 바뀌기 전·후 글을 주면 현행 쪽 바뀐 어절에도
  const m = compareMarks(['  3. 경감률 50퍼센트'], [`  3. ${dashDiff('경감률 50퍼센트', '경감률 70퍼센트')}`], { oldBody: '경감률 50퍼센트', newBody: '경감률 70퍼센트' });
  assert.deepEqual(show(m.old), ['  3. 경감률 [50퍼센트]']);
  assert.match(show(m.new)[0], /\[70퍼센트\]/);
});

test('D1·L24: 별표 대비 — 칸을 “ ｜ ”로, 바뀐 칸 그대로, 바뀌지 않은 긴 칸은 (생 략)/(현행과 같음)', () => {
  const r = annexRowLines(['대강당', '196석', '4시간', '20,000원', '※사용기준: 냉난방비 별도 부과 및 초과시간 가산'], ['대강당', '196석', '4시간', '25,000원', '※사용기준: 냉난방비 별도 부과 및 초과시간 가산']);
  assert.equal(r.old, '대강당 ｜ 196석 ｜ 4시간 ｜ 20,000원 ｜ (생  략)');
  assert.equal(r.new, '대강당 ｜ 196석 ｜ 4시간 ｜ 25,000원 ｜ (현행과 같음)');
  assert.deepEqual(r.nSeg.filter((g) => g.u).map((g) => g.s), ['25,000원']);
  assert.doesNotMatch(r.new, /-{3,}/);
});

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'r24d-'));

test('D4·D5·D43: 한글 대비표 — 밑줄 글자 모양, 머리행 되풀이, 앞장 2열 표', () => {
  const out = path.join(tmp(), 'a.hwpx');
  const cover = billCover({ reason: '이유', mainPoints: ['가'], laws: ['지방자치법'], cost: true, submitter: '대전광역시장' });
  writeAmendHwpx(out, { title: '시험 조례 일부개정조례안', numberLine: '대전광역시조례 제        호', amendLines: ['시험 조례 일부를 다음과 같이 개정한다.', '제2조 중 “가”를 “나”로 한다.'], addenda: ['이 조례는 공포한 날부터 시행한다.'], compareRows: [[['제2조(정의) 가는 다'], ['제2조(정의) 나는 다']]], cover });
  const pkg = readHwpx(out);
  const header = pkg.get('Contents/header.xml');
  const table = pkg.get('Contents/section2.xml');
  const ul = [...header.matchAll(/<hh:charPr id="(\d+)"[\s\S]*?<\/hh:charPr>/g)].filter((m) => /underline type="BOTTOM"/.test(m[0])).map((m) => m[1]);
  assert.ok(ul.some((id) => table.includes(`charPrIDRef="${id}"`)), '바뀐 부분에 밑줄 글자 모양');
  assert.match(table, /<hp:tc name="" header="1"/);
  const front = pkg.get('Contents/section0.xml');
  assert.match(front, /<hp:tbl\b/, '의안번호·제출연월일·제출자 표');
  assert.match(front, /비용추계서\(또는 미첨부 사유서\) 첨부\(확인\)/);
});

test('L10: 의회 소관 조례 앞장 — 대표발의 부제, 발의자', () => {
  const c = billCover({ council: true });
  assert.equal(c.lines[0], '(○○○ 의원 대표발의)');
  assert.ok(c.lines.includes('발  의  자  ○○○ 의원 외 ○명(○명 찬성)'));
  assert.ok(c.lines.includes(`발의연월일  ${new Date(Date.now() + 9 * 3600e3).getUTCFullYear()}.    .    .`));
});

test('D8: 입법예고문 — 어절 단위 줄 나눔, “(전화 …)”는 앞줄에 이어 씀', () => {
  const out = path.join(tmp(), 'n.hwpx');
  writeNoticeHwpx(out, { title: '시험 조례안 입법예고', numberLine: '대전광역시 입법예고 제2026-     호', blocks: [{ style: 'text', text: '나. 의견 제출할 곳: 대전광역시 ○○과' }, { style: 'indent', text: '   (전화 000-0000-0000)' }], lines: [] });
  const pkg = readHwpx(out);
  assert.match(pkg.get('Contents/section0.xml'), /○○과\(전화 000-0000-0000\)/);
  assert.match(pkg.get('Contents/header.xml'), /breakLatinWord="HYPHENATION" breakNonLatinWord="BREAK_WORD"/);
});
