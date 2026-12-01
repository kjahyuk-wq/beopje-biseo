// 전국 243곳 저장본 결과를 훑어 찾은 인용 검진 오탐·표현 (2026. 10. 24.) — “제N조의M호” 표기, 항 없는 조의 “제1항”, 폐지 법령의 대체 법령
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems, reportCounts } from './_report.js';
import { citedLaws } from '../src/impact/citations.js';
import { checkLoc, successorFor, loadSuccessors, ISSUE } from '../src/checkup/index.js';
import { fixFor, KIND_LABEL } from '../src/checkup/fix.js';
import { renderCheckupReport } from '../src/report/checkup-html.js';

const ord = (text) => ({ name: '시험군 재난현장 통합자원봉사지원단 구성 및 운영 등에 관한 조례', articles: [{ label: '제4조', title: '구성', text }] });

test('“제2조의4호”는 가지조 제2조의4가 아니라 제2조제4호의 잘못된 표기로 읽는다 — 36개 기관 표준 조례 꼴', () => {
  const [c] = citedLaws(ord('제4조(구성) 3. 「재해구호법」 제2조의4호에 따른 구호지원기관의 직원'));
  assert.equal(c.name, '재해구호법');
  const [l] = c.locs;
  assert.equal(l.jo, 2); assert.equal(l.joSub, 0); assert.equal(l.ho, 4); assert.equal(l.hang, 0);
  assert.deepEqual(l.typo, { from: '제2조의4호', to: '제2조제4호' });
  // “제2조의4호의2”도 — 호의 가지번호
  const [c2] = citedLaws(ord('「재해구호법」 제2조의4호의2에 따른'));
  assert.equal(c2.locs[0].hoSub, 2);
  assert.equal(c2.locs[0].typo.to, '제2조제4호의2');
  // 진짜 가지조·항·호는 그대로
  const [c3] = citedLaws(ord('「재해구호법」 제2조의4 및 제36조의2제3항제1호에 따른 시설'));
  assert.deepEqual(c3.locs.map((x) => [x.jo, x.joSub, x.hang, x.ho, !!x.typo]), [[2, 4, 0, 0, false], [36, 2, 3, 1, false]]);
  // “제2조의4호”가 낱말에 이어지면(“제2조의4호선”) 아니다
  const [c4] = citedLaws(ord('「재해구호법」 제2조의4호선에 따른'));
  assert.equal(c4.locs[0].typo, undefined);
});

test('항으로 나뉘지 않은 조를 “제1항”으로만 가리킨 것은 “없는 항”이 아니라 표기 참고(soleHang) — 다른 항·호는 그대로 없는 항·호', () => {
  const law = { structure: {
    '4-0': { deleted: false, hangs: {}, deletedParts: [] }, // 혈액관리법 제4조 — 한 문단
    '2-0': { deleted: false, hangs: { 0: ['1', '2', '3'] }, deletedParts: [] }, // 호만 있는 정의 조
    '9-0': { deleted: false, hangs: { 1: [], 2: ['1'] }, deletedParts: [] },
  } };
  const loc = (jo, hang = 0, ho = 0) => ({ jo, joSub: 0, hang, ho, hoSub: 0, mok: 0 });
  assert.equal(checkLoc(law, loc(4, 1)), 'soleHang');
  assert.equal(checkLoc(law, loc(2, 1)), 'soleHang');
  assert.equal(checkLoc(law, loc(4, 2)), 'missingPart');
  assert.equal(checkLoc(law, loc(2, 1, 5)), 'missingPart'); // 제1항제5호 — 호가 없다
  assert.equal(checkLoc(law, loc(2, 0, 2)), null); // 제2조제2호 — 있음
  assert.equal(checkLoc(law, loc(9, 3)), 'missingPart'); // 항으로 나뉜 조의 없는 항
  assert.equal(checkLoc(law, loc(9, 1)), null);
  assert.equal(ISSUE.soleHang.level, 'low');
  assert.equal(ISSUE.joHo.level, 'low');
});

test('폐지 법령 → 대체 법령 (config/successors.json): 띄어쓰기·가운뎃점이 달라도 맞고, 이름만 바뀐 법령은 목록에 없다', () => {
  const m = loadSuccessors();
  assert.ok(m.size >= 50);
  assert.equal(successorFor('국가균형발전 특별법').to, '지방자치분권 및 균형성장에 관한 특별법');
  assert.equal(successorFor('국가균형발전특별법').to, '지방자치분권 및 균형성장에 관한 특별법');
  assert.equal(successorFor('수도권 대기환경 개선에 관한 특별법').to, '대기관리권역의 대기환경개선에 관한 특별법');
  assert.equal(successorFor('수도권대기환경개선에관한특별법').year, '2020');
  assert.match(successorFor('기반시설부담금에 관한 법률').note, /국토계획법/);
  assert.equal(successorFor('저출산ㆍ고령사회기본법'), null); // 제명 변경은 연혁으로 잇는다
  assert.equal(successorFor('없는법'), null);
  for (const [, v] of m) assert.ok(v.to && typeof v.to === 'string');
});

test('정비안: “제N조의M호”는 표기 정정으로 고치고, 폐지 법령은 닮은 이름이 있어도 자동으로 바꾸지 않는다', () => {
  const joHo = { type: 'joHo', law: '재해구호법', typo: { from: '제2조의4호', to: '제2조제4호' } };
  assert.deepEqual(fixFor(joHo), { from: '제2조의4호', to: '제2조제4호', kind: 'joHo' });
  assert.equal(KIND_LABEL.joHo, '조·호 표기 정정');
  const gone = { type: 'notFound', law: '국가균형발전 특별법', similar: [{ name: '국가균형발전 특별법 시행령', score: 0.95 }], successor: successorFor('국가균형발전 특별법') };
  assert.equal(fixFor(gone), null);
  const typo = { type: 'notFound', law: '공공기관 운영에 관한 법률', similar: [{ name: '공공기관의 운영에 관한 법률', score: 0.95 }] };
  assert.equal(fixFor(typo)?.kind, 'typo');
});

test('보고서: 폐지 법령은 “폐지된 법령 → 「대체」”와 확인 표시, soleHang·joHo는 “참고” 묶음으로 — 고칠 곳·확인 숫자는 그대로', () => {
  const o = { name: '시험군 시험 조례', mst: '1', link: 'https://example.test/1', department: '시험과', kind: '조례' };
  const a = { label: '제1조', title: '목적' };
  const issues = [
    { type: 'notFound', ...ISSUE.notFound, law: '국가균형발전 특별법', ordinance: o, article: a, context: '「국가균형발전 특별법」 제2조에 따른', successor: successorFor('국가균형발전 특별법'), similar: [{ name: '국가균형발전 특별법 시행령', score: 0.9 }] },
    { type: 'soleHang', ...ISSUE.soleHang, law: '혈액관리법', ordinance: o, article: a, context: '「혈액관리법」 제4조제1항에 따라', where: '제4조제1항', current: '혈액관리법', link: 'https://example.test/law', lawTitle: '국가와 지방자치단체의 책무' },
    { type: 'joHo', ...ISSUE.joHo, law: '재해구호법', ordinance: o, article: a, context: '「재해구호법」 제2조의4호에 따른', where: '제2조의4호', current: '재해구호법', link: 'https://example.test/law2', typo: { from: '제2조의4호', to: '제2조제4호' } },
  ];
  const r = { home: { org: '시험군', level: 'sigungu' }, date: '2026-10-24', ordinances: 1, citations: 3, laws: 3, issues, gaps: [], covered: [], errors: [], selfRefs: [], terms: [],
    summary: { high: 1, medium: 0, byType: { notFound: 1, soleHang: 1, joHo: 1 }, ordinancesHit: 1, gaps: 0, gapsMust: 0, gapsAsk: 0, gapsOther: 0, gapsRest: 0, fixable: 1 } };
  const html = renderCheckupReport(r);
  const its = reportItems(html);
  const nf = its.find((x) => x.attrs.tag === 'notFound');
  assert.match(nf.basis, /폐지된 법령 → 「지방자치분권 및 균형성장에 관한 특별법」\(2023년\)/);
  assert.match(nf.more, /2023년에 폐지된 법령입니다\. 지금은 「/);
  assert.equal(nf.b, 1); assert.equal(nf.attrs.check, '1'); // 고쳐야 할 것 칸에 두되 확인할 말이 붙는다
  assert.match(nf.todo, /에서 같은 내용의 조문을 찾아 인용을 고치세요/);
  assert.doesNotMatch(html, /닮은 이름/); // 대체 법령이 알려지면 닮은 이름 추측은 보이지 않는다
  assert.match(html, /“제1항”을 빼고 조만 적으면 됨/);
  assert.match(html, /“제2조의4호”는 “제2조제4호”의 잘못된 표기/);
  // soleHang·joHo는 ‘참고’ 칸으로 — 고쳐야 할 것·확인해 볼 것 숫자에 들어가지 않는다
  assert.equal(its.find((x) => x.attrs.tag === 'soleHang').b, 3);
  assert.equal(its.find((x) => x.attrs.tag === 'joHo').b, 3);
  assert.deepEqual(reportCounts(html), { 1: 1, 2: 0, 3: 2 });
});

test('건강검진: 자치법규를 절반 넘게 못 읽으면(키 없는 PC에서 대전 아닌 기관) 결과를 내지 않고 멈춘다 — “고쳐야 할 곳 0”으로 끝나지 않게', async () => {
  const { readFailureError } = await import('../src/checkup/index.js');
  assert.equal(readFailureError(577, Array(10).fill('x: y')), null);
  const msg = readFailureError(577, Array(572).fill('대전광역시 유성구 1인 가구 기본 조례: 법제처 인증키가 없어 저장본으로 동작 중인데, 이 조회는 저장본에 없습니다.'));
  assert.match(msg, /577건 중 572건의 본문을 읽지 못해 검진을 멈췄습니다/);
  assert.match(msg, /법제처 인증키가 없어 저장본으로 동작 중인데/);
  assert.doesNotMatch(msg, /1인 가구 기본 조례/); // 조례 이름이 아니라 이유만
  assert.equal(readFailureError(0, []), null);
});
