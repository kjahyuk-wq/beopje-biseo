// 전국 공통 미제정 위임 — 법은 의무인데 같은 급 대부분이 안 만든 위임을 ‘확인할 것’으로 낮추기 (가짜 전국 표, 네트워크·AI 없음)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyCommonGaps, commonGapOf, loadCommonGaps, applyProvisoGaps, loadProvisoGaps } from '../src/checkup/common-gaps.js';
import { gapKind } from '../src/checkup/bucket.js';

const LAW = '옥외광고물 등의 관리와 옥외광고산업 진흥에 관한 법률';
const table = {
  levels: { sido: { total: 17, singleTier: ['세종특별자치시', '제주특별자치도'] }, sigungu: { total: 226 } },
  items: {
    sido: {
      [`${LAW}|제6조의2`]: [16, 1, 1], // 94% 공백 → 낮춤
      '가법|제3조': [13, 4, 0], // 76% → 그대로
      '나법|제5조': [14, 0, 0], // 82% 공백(정한 곳 0) → 낮춤
    },
    sigungu: { '다법|제7조': [150, 76] }, // 66% → 그대로
  },
};
const must = (law, label) => ({ type: 'gap', law, label, optional: false });

test('같은 급 80% 이상이 공백이면 ‘고쳐야 함’을 ‘확인할 것’으로 낮추고 지우지 않는다', () => {
  const gaps = [must(LAW, '제6조의2'), must('나법', '제5조')];
  assert.equal(gapKind(gaps[0]), 'must');
  assert.equal(applyCommonGaps(gaps, 'sido', table), 2);
  assert.equal(gaps.length, 2);
  assert.equal(gapKind(gaps[0]), 'ask');
  assert.deepEqual(gaps[0].common, { level: 'sido', gap: 16, have: 1, total: 17 });
  assert.match(gaps[0].ask, /법 문언상 의무입니다\. 다만 전국 시·도 본청 17곳 중 16곳이/);
  assert.match(gaps[0].ask, /재원·사무가 있으면/);
});

test('80% 미만이면 그대로 ‘고쳐야 함’', () => {
  const gaps = [must('가법', '제3조')];
  assert.equal(applyCommonGaps(gaps, 'sido', table), 0);
  assert.equal(gapKind(gaps[0]), 'must');
  assert.equal(gaps[0].ask, undefined);
});

test('공백이 80% 이상이어도 이미 정한 곳이 20%를 넘으면 그대로', () => {
  const t = { levels: { sido: { total: 10 } }, items: { sido: { '라법|제1조': [8, 3] } } }; // 분모보다 많은 셈(자료가 섞인 경우)도 놓치지 않게
  const gaps = [must('라법', '제1조')];
  assert.equal(applyCommonGaps(gaps, 'sido', t), 0);
  assert.equal(gapKind(gaps[0]), 'must');
});

test('급이 다르면 그 급 표로만 — 시·도 표의 항목이 시·군·구를 낮추지 않는다', () => {
  const gaps = [must(LAW, '제6조의2'), must('다법', '제7조')];
  assert.equal(applyCommonGaps(gaps, 'sigungu', table), 0);
  assert.ok(gaps.every((g) => gapKind(g) === 'must'));
  assert.equal(commonGapOf(table, 'sigungu', '다법', '제7조'), null);
});

test('표가 없으면 그대로', () => {
  const gaps = [must(LAW, '제6조의2')];
  assert.equal(applyCommonGaps(gaps, 'sido', null), 0);
  assert.equal(gapKind(gaps[0]), 'must');
  const old = process.env.COMMON_GAPS_FILE;
  try {
    process.env.COMMON_GAPS_FILE = 'none';
    assert.equal(loadCommonGaps(), null);
    assert.equal(applyCommonGaps(gaps, 'sido'), 0);
    process.env.COMMON_GAPS_FILE = path.join(os.tmpdir(), `없는-표-${process.pid}.json`);
    assert.equal(loadCommonGaps(), null);
    assert.equal(gapKind(gaps[0]), 'must');
  } finally { if (old === undefined) delete process.env.COMMON_GAPS_FILE; else process.env.COMMON_GAPS_FILE = old; }
});

test('표 파일을 읽어 낮춘다(COMMON_GAPS_FILE)', () => {
  const f = path.join(os.tmpdir(), `common-gaps-${process.pid}.json`);
  fs.writeFileSync(f, JSON.stringify(table));
  const old = process.env.COMMON_GAPS_FILE;
  try {
    process.env.COMMON_GAPS_FILE = f;
    const gaps = [must(LAW, '제6조의2')];
    assert.equal(applyCommonGaps(gaps, 'sido'), 1);
    assert.equal(gapKind(gaps[0]), 'ask');
  } finally { if (old === undefined) delete process.env.COMMON_GAPS_FILE; else process.env.COMMON_GAPS_FILE = old; fs.rmSync(f, { force: true }); }
});

test('조건부·확인할 것·다른 조례에 맡긴 것은 건드리지 않는다', () => {
  const gaps = [{ ...must(LAW, '제6조의2'), optional: true }, { ...must(LAW, '제6조의2'), ask: '다른 까닭' }, { ...must(LAW, '제6조의2'), other: '위원회' }];
  assert.equal(applyCommonGaps(gaps, 'sido', table), 0);
  assert.equal(gaps[1].ask, '다른 까닭');
  assert.ok(gaps.every((g) => !g.common));
});

test('단서로 일부는 두지 않아도 되는 위임(config/proviso-gaps.json)은 ‘고쳐야 함’을 ‘확인할 것’으로 낮추고 지우지 않는다 — 「공동주택관리법」 제80조(제71조제1항 단서)', () => {
  const items = loadProvisoGaps();
  assert.ok(items.some((x) => x.law === '공동주택관리법' && x.label === '제80조'));
  const gaps = [must('공동주택관리법', '제80조'), must('공동주택관리법', '제81조'), { ...must('공동주택관리법', '제80조'), optional: true }];
  assert.equal(applyProvisoGaps(gaps, items), 1);
  assert.equal(gaps.length, 3);
  assert.equal(gapKind(gaps[0]), 'ask');
  assert.match(gaps[0].ask, /제71조제1항 단서/);
  assert.equal(gapKind(gaps[1]), 'must');
  assert.equal(gaps[2].ask, undefined);
});
