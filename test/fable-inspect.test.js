// 초안 읽기 — 2026. 12. 22. 되짚어 찾은 결함
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftFromBlocks } from '../src/enact/inspect.js';

const read = (...ls) => draftFromBlocks(ls.map((text) => ({ type: 'para', text })));
const B = ['제1조(목적) 이 조례는 목적을 정한다.', '제2조(정의) 뜻은 다음과 같다.', '부칙', '이 조례는 공포한 날부터 시행한다.'];

test('부칙 뒤에 붙은 서류를 부칙으로 읽지 않는다', () => {
  for (const h of ['제안이유', '1. 제정 이유', '신구조문대비표', '신 · 구조문대비표', '관 계 법 령', '관련 법령', '□ 주요내용', '규제영향분석서']) assert.deepEqual(read('대전광역시 시험 조례안', ...B, h, '이어지는 글이다.').addenda, [B[3]], h);
  // 부칙 문장과 별표 안의 번호 줄은 그대로
  assert.equal(read('대전광역시 시험 조례안', ...B, '제2조(경과조치) 관련 법령에 따라 처리한 것은 이 조례에 따른 것으로 본다.').addenda.length, 2);
  assert.match(read('대전광역시 시험 조례안', ...B, '[별표 1]', '1. 주요 내용', '과태료 10만원').annexes[0].text, /10만원/);
});
test('제명을 적는 여러 꼴', () => {
  for (const t of ['대전광역시 시험 조례 제정안', '대전광역시 시험 조례 제정(안)', '대전광역시 시험 조례 제정조례안', '대전광역시 시험 조례', '「대전광역시 시험 조례안」', '대전광역시 시험 조례안(제정)', '대전광역시 시험 조례안(의안번호 제12호)']) {
    const d = read(t, ...B);
    assert.deepEqual([d.title, d.kind], ['대전광역시 시험 조례', '제정'], t);
  }
  assert.equal(read('대전광역시 시험 조례 전부개정안', ...B).kind, '전부개정');
  assert.throws(() => read('대전광역시의회에 제출하는 글', ...B), /제명/);
});
test('띄어 쓴 조ㆍ장 머리', () => {
  const d = read('대전광역시 시험 조례안', '제 1 장 총칙', '제 1 조 (목적) 가', '제2 장 보칙', '제 2 조의 2(정의) 나', '부칙', '시행한다.');
  assert.deepEqual(d.articles.map((a) => [a.jo, a.joSub, a.title, a.text]), [[1, 0, '목적', '가'], [2, 2, '정의', '나']]);
});
