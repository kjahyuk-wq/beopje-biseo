// 조례 정비안 — 구조화·조사·수정 지시 검증·개정문/대비표 생성·자체 대조 (API 없이 합성 조례로)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { structureOrdinance, parseArticle } from '../src/ordinance/structure.js';
import { eulReul, euroRo } from '../src/ordinance/josa.js';
import { validateEdits, applyEdits } from '../src/ordinance/edits.js';
import { buildAmendment, buildCompareRows, selfCheck } from '../src/ordinance/render.js';
import { writeAmendHwpx } from '../src/hwpx/amend-doc.js';
import { analyzeFile } from '../src/analyze.js';
import { readZipEntries } from '../src/extract/zip.js';

// 법제처 API가 주는 모양 그대로: 조내용 한 덩어리, 호가 문장에 바로 붙어 옴(“면제2.”), 연혁 표시 섞임
const ORD = {
  name: '대전광역시시험시설 사용료 징수조례', org: '대전광역시', effective: '2024-06-28', mst: '0',
  articles: [
    { jo: 1, joSub: 0, title: '목적', text: '제1조(목적) 이 조례는 시험시설의 사용료 징수에 필요한 사항을 규정함을 목적으로 한다.' },
    { jo: 4, joSub: 0, title: '사용의 허가', text: '제4조(사용의 허가)①시설을 사용하려는 자는 사용예정일 7일전까지 원장의 허가를 받아야 한다.②허가받은 사항을 변경하려면 3일전까지 변경허가를 받아야 한다.' },
    { jo: 8, joSub: 0, title: '사용료의 감면', text: '제8조(사용료의 감면) 원장은 다음 각 호의 어느 하나에 해당하는 때에는 사용료를 감면할 수 있다. <개정 2023.7.14.>1. 국가가 주관하는 행사 : 면제2. 장애인 단체가 주관하는 행사 : 면제3. 대전광역시가 후원하는 행사 : 50퍼센트 경감' },
    { jo: 11, joSub: 0, title: '', text: '제11조 삭제' },
  ],
};
const st = structureOrdinance(ORD);

test('구조화: 한 덩어리 조문을 항·호로 — 문장에 붙은 번호(“면제2.”)와 연혁 표시 처리', () => {
  assert.deepEqual(st.units.map((u) => u.key), ['제1조', '제4조', '제4조제1항', '제4조제2항', '제8조', '제8조제1호', '제8조제2호', '제8조제3호', '제11조']);
  assert.equal(st.byKey.get('제8조제1호').text, '국가가 주관하는 행사 : 면제');
  assert.equal(st.byKey.get('제8조').text, '원장은 다음 각 호의 어느 하나에 해당하는 때에는 사용료를 감면할 수 있다.');
  assert.ok(st.byKey.get('제11조').deleted);
});

test('구조화: 목과 가지번호 호', () => {
  const a = parseArticle({ text: '제2조(정의) 용어의 뜻은 다음과 같다.1. “가족”이란 다음 각 목의 사람을 말한다.가. 배우자나. 자녀1의2. “시설”이란 건물을 말한다.2. “사용자”란 허가받은 자를 말한다.' });
  assert.deepEqual(a.units.map((u) => u.key), ['제2조', '제2조제1호', '제2조제1호가목', '제2조제1호나목', '제2조제1호의2', '제2조제2호']);
});

test('조사: 받침·숫자·ㄹ받침', () => {
  assert.deepEqual([eulReul('50퍼센트'), euroRo('80퍼센트'), eulReul('제2항'), eulReul('제4호'), euroRo('7일'), euroRo('(사용료의 감면 등)'), eulReul('제8조의2')], ['를', '로', '을', '를', '로', '으로', '를']);
});

test('수정 지시 검증: 밀어내기 신설·없는 문구·이미 있는 조문은 거부', () => {
  const { ok, errors } = validateEdits(st, [
    { type: 'replace', target: '제8조제3호', find: '50퍼센트', replace: '80퍼센트' },
    { type: 'insert', target: '제8조제2호', text: 'x' },
    { type: 'insert', target: '제8조제2호의2', text: '청소년 단체가 주관하는 행사 : 50퍼센트 경감' },
    { type: 'insert', target: '제8조제5호', text: 'x' },
    { type: 'replace', target: '제4조제1항', find: '없는 말', replace: 'x' },
    { type: 'insert', target: '제5조', title: 'x', text: 'x' },
  ]);
  assert.deepEqual(ok.map((e) => e.key), ['제8조제3호', '제8조제2호의2']);
  assert.equal(errors.length, 4);
  assert.match(errors.find((e) => e.edit.target === '제5조').message, /가지번호/);
});

const EDITS = [
  { type: 'title', target: '제8조', replace: '사용료의 감면 등' },
  { type: 'replace', target: '제8조제3호', find: '50퍼센트', replace: '80퍼센트' },
  { type: 'insert', target: '제8조제4호', text: '대전광역시 출자ㆍ출연기관이 주관하는 교육행사 : 50퍼센트 경감' },
  { type: 'replace', target: '제4조제1항', find: '7일전까지', replace: '5일 전까지' },
  { type: 'insert', target: '제8조의2', title: '사용료의 반환', text: '① 원장은 천재지변으로 시설을 사용하지 못한 경우 사용료를 반환하여야 한다. ② 반환 절차는 규칙으로 정한다.' },
];

test('개정문: 법제 문형 — 같은 조, 조사, 신설 본문', () => {
  const { ok } = validateEdits(st, EDITS);
  const lines = buildAmendment(st.name, applyEdits(st, ok));
  assert.deepEqual(lines, [
    '대전광역시시험시설 사용료 징수조례 일부를 다음과 같이 개정한다.',
    '제4조제1항 중 “7일전까지”를 “5일 전까지”로 한다.',
    '제8조의 제목 “(사용료의 감면)”을 “(사용료의 감면 등)”으로 하고, 같은 조 제3호 중 “50퍼센트”를 “80퍼센트”로 하며, 같은 조에 제4호를 다음과 같이 신설한다.',
    '  4. 대전광역시 출자ㆍ출연기관이 주관하는 교육행사 : 50퍼센트 경감',
    '제8조의2를 다음과 같이 신설한다.',
    '제8조의2(사용료의 반환) ① 원장은 천재지변으로 시설을 사용하지 못한 경우 사용료를 반환하여야 한다.',
    '  ② 반환 절차는 규칙으로 정한다.',
  ]);
});

test('자체 대조: 만든 개정문과 대비표가 의안원문 대조기를 통과', () => {
  const { ok } = validateEdits(st, EDITS);
  const applied = applyEdits(st, ok);
  const { check } = selfCheck(buildAmendment(st.name, applied), buildCompareRows(applied));
  assert.equal(check.summary.errors, 0, JSON.stringify(check.issues));
  assert.equal(check.summary.opsOk, check.summary.ops);
});

test('한글 파일: 만든 HWPX를 다시 읽어 대조해도 일치', () => {
  const { ok } = validateEdits(st, EDITS);
  const applied = applyEdits(st, ok);
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'amend-')), 'a.hwpx');
  writeAmendHwpx(out, { title: `${st.name} 일부개정조례안`, numberLine: '대전광역시조례 제        호', amendLines: buildAmendment(st.name, applied), addenda: ['이 조례는 공포한 날부터 시행한다.'], compareRows: buildCompareRows(applied) });
  const r = analyzeFile(out);
  assert.equal(r.bill.lawName, st.name);
  assert.equal(r.check.summary.errors, 0);
  assert.equal(r.check.summary.opsOk, r.check.summary.ops);
  // 대비표의 줄표 줄(③ -------)은 영문도 글자 단위로 나눠 “③” 바로 옆에서 줄표가 시작되게(2026. 12. 10.) — 줄표를 한 낱말로 보면 통째로 다음 줄로 넘어간다
  const zip = readZipEntries(fs.readFileSync(out));
  const header = zip.get('Contents/header.xml')().toString('utf8');
  const sec = [...zip.keys()].filter((n) => /^Contents\/section\d+\.xml$/.test(n)).map((n) => zip.get(n)().toString('utf8')).join('');
  const dashParas = [...sec.matchAll(/<hp:p [^>]*paraPrIDRef="(\d+)"[^>]*>(?:(?!<\/hp:p>)[\s\S])*?<hp:t>[^<]*-{3,}/g)].map((m) => m[1]);
  assert.ok(dashParas.length > 0, '대비표에 줄표 줄이 있어야 함');
  for (const id of new Set(dashParas)) assert.match(header.match(new RegExp(`<hh:paraPr id="${id}"[\\s\\S]*?</hh:paraPr>`))[0], /breakLatinWord="BREAK_WORD"/);
});

test('바꿀 문구: 여러 곳이면 모두 바꾸고 “각각”, 숫자·낱말 중간에 걸리면 거부', () => {
  const mk = (text) => structureOrdinance({ name: '시험 조례', articles: [{ jo: 3, joSub: 0, title: '', text }] });
  const run = (text, edits) => {
    const s = mk(text);
    const { ok, errors } = validateEdits(s, edits);
    const applied = applyEdits(s, ok);
    return { errors, applied, lines: buildAmendment(s.name, applied), rows: buildCompareRows(applied) };
  };
  // 두 곳 → 모두 바꾸고 각각, 자체 대조 일치
  const two = run('제3조(위원회) 시장은 위원을 위촉한다. 이 경우 시장은 성별을 고려하여야 한다.', [{ type: 'replace', target: '제3조', find: '시장', replace: '구청장' }]);
  assert.equal(two.lines[1], '제3조 중 “시장”을 각각 “구청장”으로 한다.');
  assert.equal(two.applied[0].new[0].text, '구청장은 위원을 위촉한다. 이 경우 구청장은 성별을 고려하여야 한다.');
  assert.equal(selfCheck(two.lines, two.rows).check.summary.errors, 0);
  // “150퍼센트” 안의 “50퍼센트” → 거부 (예전에는 180퍼센트가 됐다)
  const num = run('제3조(감면) 경로우대자는 150퍼센트, 장애인은 50퍼센트를 감면한다.', [{ type: 'replace', target: '제3조', find: '50퍼센트', replace: '80퍼센트' }]);
  assert.match(num.errors[0]?.message ?? '', /다른 숫자 “150퍼센트,”/);
  // “500원” 안의 “50” → 거부
  assert.equal(run('제3조(수수료) 수수료는 500원으로 한다.', [{ type: 'replace', target: '제3조', find: '50', replace: '60' }]).errors.length, 1);
  // 앞뒤 글자를 넣어 길게 잡으면 통과
  const long = run('제3조(감면) 경로우대자는 150퍼센트, 장애인은 50퍼센트를 감면한다.', [{ type: 'replace', target: '제3조', find: '장애인은 50퍼센트', replace: '장애인은 80퍼센트' }]);
  assert.deepEqual(long.errors, []);
  assert.equal(long.applied[0].new[0].text, '경로우대자는 150퍼센트, 장애인은 80퍼센트를 감면한다.');
  // 여러 곳인데 하나가 다른 낱말 중간(“전통시장”) → 거부. 한 곳뿐이면 낱말 중간이어도 그대로
  assert.match(run('제3조(지원) 시장은 전통시장을 지원한다.', [{ type: 'replace', target: '제3조', find: '시장', replace: '구청장' }]).errors[0]?.message ?? '', /“전통시장을”은\(는\) 다른 낱말의 일부/);
  assert.deepEqual(run('제3조(지원) 구청장은 전통시장을 지원한다.', [{ type: 'replace', target: '제3조', find: '시장', replace: '마당' }]).errors, []);
  // 바꾼 말 뒤 조사가 받침과 안 맞으면 거부 — “전통상점가을”
  assert.match(run('제3조(지원) 구청장은 전통시장을 지원한다.', [{ type: 'replace', target: '제3조', find: '시장', replace: '상점가' }]).errors[0]?.message ?? '', /조사 “을”/);
});

test('정비안: 항 없는 조에 제2항 신설 — 기존 본문이 ①, 제1항 신설은 거부, 자체 대조 일치', async () => {
  const { parseArticle } = await import('../src/ordinance/structure.js');
  const arts = [parseArticle({ jo: 5, text: '제5조(위탁) 시장은 사무를 위탁할 수 있다.' })];
  const units = arts.flatMap((a) => a.units);
  const st = { name: '테스트 조례', articles: arts, units, byKey: new Map(units.map((u) => [u.key, u])) };
  assert.match(validateEdits(st, [{ type: 'insert', target: '제5조제1항', text: 'x' }]).errors[0].message, /제2항부터/);
  const { ok } = validateEdits(st, [{ type: 'insert', target: '제5조제2항', text: '위탁 기준은 규칙으로 정한다.' }]);
  const ap = applyEdits(st, ok);
  const lines = buildAmendment(st.name, ap), rows = buildCompareRows(ap);
  assert.equal(lines[1], '제5조 제목 외의 부분을 제1항으로 하고, 같은 조에 제2항을 다음과 같이 신설한다.'); // 법제처 입안 기준 꼴
  assert.match(rows[0][1][0], /^제5조\(위탁\) ① -+\.$/);
  const c = selfCheck(lines, rows).check.summary;
  assert.deepEqual([c.opsOk, c.ops, c.errors], [2, 2, 0]);
});

test('정비안: 개정문은 조례의 실제 글자를 인용 (AI가 “·”로 써도 조례가 “ㆍ”면 “ㆍ”)', async () => {
  const { parseArticle } = await import('../src/ordinance/structure.js');
  const arts = [parseArticle({ jo: 6, text: '제6조(지원) 시장은 출자ㆍ출연기관을 지원할 수 있다.' })];
  const units = arts.flatMap((a) => a.units);
  const st = { name: '테스트 조례', articles: arts, units, byKey: new Map(units.map((u) => [u.key, u])) };
  const { ok } = validateEdits(st, [{ type: 'replace', target: '제6조', find: '출자·출연 기관', replace: '공공기관' }]);
  assert.equal(ok[0].find, '출자ㆍ출연기관');
  assert.equal(buildAmendment(st.name, applyEdits(st, ok))[1], '제6조 중 “출자ㆍ출연기관”을 “공공기관”으로 한다.');
});

test('정비안: 문구 삭제는 대비표에 지운 자리 앞뒤 어절을 드러내고, 바꾸기와 섞이면 절을 나눈다', () => {
  const s = structureOrdinance({ name: '시험 조례', articles: [{ jo: 3, joSub: 0, title: '', text: '제3조(통보) 시장은 결과를 즉시 신청인에게 통보하고 경비를 지급하여야 한다.' }] });
  const del = applyEdits(s, validateEdits(s, [{ type: 'replace', target: '제3조', find: '즉시 ', replace: '' }]).ok);
  const rows = buildCompareRows(del);
  assert.match(rows[0][1][0], /결과를 신청인에게/);
  assert.equal(selfCheck(buildAmendment(s.name, del), rows).check.summary.errors, 0);
  const mix = applyEdits(s, validateEdits(s, [{ type: 'replace', target: '제3조', find: '경비를', replace: '비용을' }, { type: 'replace', target: '제3조', find: '즉시 ', replace: '' }]).ok);
  const lines = buildAmendment(s.name, mix);
  // 글자 지우기는 앞 낱말을 붙여 바꾸기로(자치법규 입안 길라잡이 360쪽: “A”를 삭제한다 ×, 2026. 12. 15.)
  assert.equal(lines[1], '제3조 중 “경비를”을 “비용을”로, “결과를 즉시”를 “결과를”로 한다.');
  assert.equal(selfCheck(lines, buildCompareRows(mix)).check.summary.errors, 0);
});

test('정비안: 조 전체를 고쳐 씀 — “제7조를 다음과 같이 한다.”, 대비표는 현행·개정안 전문, 대조 오류 없음', () => {
  const s = structureOrdinance({ name: '시험 조례', articles: [{ jo: 7, joSub: 0, title: '', text: '제7조(위원회) ① 위원회는 10명 이내로 구성한다. ② 위원장은 부시장이 된다.' }] });
  const { ok } = validateEdits(s, [{ type: 'rewrite', target: '제7조', text: '① 위원회는 15명 이내로 구성한다.\n② 위원장은 호선한다.\n③ 임기는 2년으로 한다.' }]);
  const ap = applyEdits(s, ok);
  const lines = buildAmendment(s.name, ap), rows = buildCompareRows(ap);
  assert.deepEqual(lines.slice(1), ['제7조를 다음과 같이 한다.', '제7조(위원회) ① 위원회는 15명 이내로 구성한다.', '  ② 위원장은 호선한다.', '  ③ 임기는 2년으로 한다.']);
  assert.equal(rows[0][0][0], '제7조(위원회) ① 위원회는 10명 이내로 구성한다.');
  assert.equal(selfCheck(lines, rows).check.summary.errors, 0);
});

test('표기: 여러 호 신설은 한 절로 “제4호 및 제5호를 각각”, 단위 뒤 조사(kg·km)', () => {
  assert.deepEqual([eulReul('10kg'), eulReul('5km'), euroRo('5km'), euroRo('3t'), eulReul('100㎡'), eulReul('7'), eulReul('20m3')], ['을', '를', '로', '으로', '를', '을', '를']);
  const { ok } = validateEdits(st, [
    { type: 'insert', target: '제8조제4호', text: '대전광역시 출자ㆍ출연기관이 주관하는 행사 : 50퍼센트 경감' },
    { type: 'insert', target: '제8조제5호', text: '청소년 단체가 주관하는 행사 : 30퍼센트 경감' },
  ]);
  const applied = applyEdits(st, ok);
  const lines = buildAmendment(st.name, applied);
  assert.equal(lines[1], '제8조에 제4호 및 제5호를 각각 다음과 같이 신설한다.');
  assert.deepEqual(lines.slice(2), ['  4. 대전광역시 출자ㆍ출연기관이 주관하는 행사 : 50퍼센트 경감', '  5. 청소년 단체가 주관하는 행사 : 30퍼센트 경감']);
  const { check } = selfCheck(lines, buildCompareRows(applied));
  assert.equal(check.summary.errors, 0, JSON.stringify(check.issues));
  assert.equal(check.summary.opsOk, check.summary.ops);
});
