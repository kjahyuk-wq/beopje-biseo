// 조례 글 나누기 — 편ㆍ장ㆍ절ㆍ관 제목, 줄이 바뀐 본문, 띄어 쓴 조 머리, 한 덩어리 글의 인용(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { isUnitHead } from '../src/bill/text.js';
import { ordinanceFromText } from '../src/mcp/amend.js';
import { enactDraftOf } from '../src/mcp/enact.js';
const of = (s) => ordinanceFromText(s, '대전광역시 시험 조례', { org: '대전광역시' }).articles.map((a) => a.text);

test('편ㆍ장ㆍ절ㆍ관 제목과 줄이 바뀐 본문을 가른다', () => {
  for (const s of ['제1장 총칙', '제2장의2 보칙', '제1관 통칙', '제3편 부록', '제 1 장 총칙', '제2장 위원회의 설치 및 운영', '제4장 삭제 <2020. 1. 1.>']) assert.ok(isUnitHead(s), s);
  for (const s of ['제3장 및 제4장에 따른 사항을 정한다.', '제3장에 따른', '제2절 제3조를 준용한다.', '제1조(목적)']) assert.ok(!isUnitHead(s), s);
  const t = '제1장 총칙\n제1조(목적) 가.\n제2장의2 보칙\n제2조(정의) 나는\n제3장 및 제4장에 따른 것을 말한다.\n제 3 조 (기타) 다.';
  assert.deepEqual(of(t), ['제1조(목적) 가.', '제2조(정의) 나는\n제3장 및 제4장에 따른 것을 말한다.', '제 3 조 (기타) 다.']);
  const d = enactDraftOf({ text: t, name: '대전광역시 시험 조례' });
  assert.deepEqual([d.lines.length, d.chapters], [3, ['제1장 총칙', '제2장의2 보칙']]);
});

test('한 덩어리 글 — 인용한 조에서는 나누지 않는다', () => {
  assert.deepEqual(of('제1조(목적) 이 조례는 제5조(정의)에 따른 것을 정한다. 제2조(정의) 나. 제2장 보칙 제3조(기타) 다.').length, 3);
});
