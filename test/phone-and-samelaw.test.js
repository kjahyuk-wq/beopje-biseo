// 폰에서 눌러 보며 고친 것, 약칭 앞 가운뎃점ㆍ‘같은 법률’ 읽기(2026. 12. 25.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { citedLaws, findCitations } from '../src/impact/citations.js';

const ord = (...t) => ({ name: '가나시 시험 조례', articles: t.map((text, i) => ({ label: `제${i + 1}조`, title: '', text })) });
const read = (...t) => citedLaws(ord(...t)).filter((c) => c.locs?.length).map((c) => `${c.article.label} ${c.name} ${c.locs.map((l) => l.jo).join('·')}`);

test('약칭을 늘어놓은 뒤 정한 약칭 — “법ㆍ영ㆍ법 시행규칙(이하 “규칙”이라 한다)”은 그 법의 시행규칙', () => {
  assert.deepEqual(read('제1조 건축법(이하 "법"이라 한다) 제5조에 법ㆍ영ㆍ법 시행규칙(이하 "규칙"이라 한다) 또는', '제2조 규칙 제11조에 따라').at(-1), '제2조 건축법시행규칙 11');
});

test('붙여 쓴 “및동법시행령(이하 “영”…)”은 바로 앞 법의 시행령', () => {
  assert.deepEqual(read('제1조 폐기물처리시설설치촉진및주변지역지원등에관한법률(이하"법"이라한다)및동법시행령(이하"영"이라한다)에서', '제2조 영 제17조제1항의'), ['제2조 폐기물처리시설설치촉진및주변지역지원등에관한법률시행령 17']);
});

test('“같은 법률”도 “같은 법”과 같게 읽는다 — “같은 법률관계”는 아니다', () => {
  const law = '공공감사에관한법률';
  assert.deepEqual(read('제1조 「공공감사에 관한 법률」 제5조 및 같은 법률 제13조에 따라'), [`제1조 ${law} 5`, `제1조 ${law} 13`]);
  assert.deepEqual(read('제1조 「공공감사에 관한 법률」 제5조 및 동법률 시행령 제13조에 따라'), [`제1조 ${law} 5`, `제1조 ${law}시행령 13`]);
  assert.deepEqual(read('제1조 「공공감사에 관한 법률」 및 「같은 법률 시행령」 제13조에 따라'), [`제1조 ${law}시행령 13`]);
  assert.deepEqual(read('제1조 「공공감사에 관한 법률」 제5조와 같은 법률관계에 제13조를 적용한다'), [`제1조 ${law} 5`]);
  assert.equal(findCitations(ord('제1조 「공공감사에 관한 법률」 제5조 및 같은 법률 제13조에 따라'), '공공감사에 관한 법률').length, 2);
});

test('폰 화면 — 끌어다 놓으라는 말은 손가락 기기에서 숨기고, 기관 이름 뒤 조사를 맞춘다', () => {
  const at = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
  const app = at('app.js'), html = at('index.html');
  for (const m of html.matchAll(/.{30}끌어다 놓/g)) assert.match(m[0], /class="dnd">/);
  assert.match(at('ehojo.css'), /\(hover:none\) and \(pointer:coarse\)\{\s*\.dnd\{display:none\}/);
  assert.ok(!app.includes('(으)로'));
  const orgRo = new Function(`${app.match(/const orgRo = .*;/)[0]} return orgRo;`)();
  assert.deepEqual(['충청북도', '금산군', '대전광역시', '서울'].map(orgRo), ['충청북도로', '금산군으로', '대전광역시로', '서울로']);
});
