// 개정문 — 같은 글자를 같은 글자로 바꾸는 여러 자리를 “각각”으로 한 문장에 (검토 남은 일, 2026. 11. 26.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { validateEdits, applyEdits } from '../src/ordinance/edits.js';
import { buildAmendment, buildCompareRows, selfCheck } from '../src/ordinance/render.js';

const st = structureOrdinance({ name: '대전광역시 시험 조례', org: '대전광역시', articles: [
  { jo: 3, text: '제3조(위원회) ① 「옛법」에 따른 위원회를 둔다. ② 위원회는 「옛법」 제5조의 사항을 심의한다.' },
  { jo: 4, text: '제4조(기능) 위원회는 사업을 한다.' },
  { jo: 5, text: '제5조(지원) 시장은 「옛법」에 따라 지원한다.' },
] });
const R = (target, find = '「옛법」', replace = '「새법」') => ({ type: 'replace', target, find, replace });
const amend = (edits) => {
  const v = validateEdits(st, edits);
  assert.equal(v.errors.length, 0, JSON.stringify(v.errors));
  const applied = applyEdits(st, v.ok);
  const lines = buildAmendment(st.name, applied);
  assert.deepEqual(selfCheck(lines, buildCompareRows(applied)).check.issues.filter((x) => x.level === 'error'), [], '개정문과 대비표가 맞아야 한다');
  return lines.slice(1);
};

test('한 조의 여러 항 — “제3조제1항 및 제2항 중 … 각각”', () => {
  assert.deepEqual(amend([R('제3조제1항'), R('제3조제2항')]), ['제3조제1항 및 제2항 중 “「옛법」”을 각각 “「새법」”으로 한다.']);
});

test('여러 항이 있는 조와 다음 조 — “제3조제1항ㆍ제2항 및 제5조 중 … 각각”', () => {
  assert.deepEqual(amend([R('제3조제1항'), R('제3조제2항'), R('제5조')]), ['제3조제1항ㆍ제2항 및 제5조 중 “「옛법」”을 각각 “「새법」”으로 한다.']);
});

test('한 조에서 서로 다른 글자를 바꾸면 묶지 않음', () => {
  assert.deepEqual(amend([R('제3조제1항'), R('제3조제2항', '제5조', '제6조')]), ['제3조제1항 중 “「옛법」”을 “「새법」”으로 하고, 같은 조 제2항 중 “제5조”를 “제6조”로 한다.']);
});
