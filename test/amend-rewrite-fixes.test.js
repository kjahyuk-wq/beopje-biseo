// 조례 개정 오류 고침 (오류찾기_개정제정 1·11·12·14번, 검토 '하' 지적 a~d) — 재현 입력을 그대로 고정
// 실제 시설사용료 조례(14번 예시)는 법제처 저장본으로 읽으므로 LAW_OFFLINE을 api.js보다 먼저 정한다
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { ROOT } = await import('../src/config.js');
const { structureOrdinance } = await import('../src/ordinance/structure.js');
const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
const { buildAmendment, buildCompareRows, selfCheck, dashDiff, addendaForKind } = await import('../src/ordinance/render.js');
const { validateAnnexEdits, applyAnnexEdits } = await import('../src/ordinance/annex.js');
const { fineWon } = await import('../src/enact/check.js');
const { curlyQuotes } = await import('../src/bill/text.js');
const { runAmend } = await import('../src/amend-cli.js');
const { writeAmendHwpx } = await import('../src/hwpx/amend-doc.js');
const { readZipEntries } = await import('../src/extract/zip.js');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const amend = (articles, edits) => {
  const st = structureOrdinance({ name: '시험 조례', articles });
  const { ok, errors } = validateEdits(st, edits);
  const applied = applyEdits(st, ok);
  const lines = buildAmendment(st.name, applied);
  const rows = buildCompareRows(applied);
  return { ok, errors, lines, rows, check: selfCheck(lines, rows).check };
};
const flat = (rows) => rows.map((r) => `${r[0].join(' / ')} || ${r[1].join(' / ')}`);
const A4 = { jo: 4, text: '제4조(위원회) ① 위원회는 10명 이내로 구성한다. ② 위원은 다음 각 호의 사람으로 한다.1. 공무원2. 전문가3. 시민 ③ 임기는 2년으로 한다.' };
const A5 = { jo: 5, text: '제5조(지원) 지원 대상은 다음 각 호와 같다.1. 청년가. 19세 이상나. 대전 거주2. 노인' };

test('1번: 항을 “다음과 같이 한다”로 고쳐 쓰면 딸린 호도 새 글로 — 옛 호는 현행 칸, 새 호는 개정안 칸에 짝지음', () => {
  const r = amend([A4], [{ type: 'rewrite', target: '제4조제2항', text: '위원은 다음 각 호의 사람 중에서 시장이 위촉한다.\n1. 관계 공무원\n2. 법률 전문가' }]);
  assert.deepEqual(r.lines.slice(1), ['제4조제2항을 다음과 같이 한다.', '  ② 위원은 다음 각 호의 사람 중에서 시장이 위촉한다.', '    1. 관계 공무원', '    2. 법률 전문가']);
  assert.deepEqual(flat(r.rows), [
    '제4조(위원회) ① (생  략) || 제4조(위원회) ① (현행과 같음)',
    '  ② 위원은 다음 각 호의 사람으로 한다. ||   ② -------------------사람 중에서 시장이 위촉한다.',
    '    1. 공무원 ||     1. 관계 --------',
    '    2. 전문가 ||     2. 법률 --------',
    '    3. 시민 ||     <삭  제>',
    '  ③ (생  략) ||   ③ (현행과 같음)',
  ]);
  assert.ok(!r.lines.some((l) => l.includes('\n')));
  assert.equal(r.check.summary.errors, 0);
  assert.equal(r.check.summary.warnings, 0);
  // 호를 없애는 고쳐 쓰기: 옛 호는 모두 <삭 제>
  const r2 = amend([A4], [{ type: 'rewrite', target: '제4조제2항', text: '위원은 시장이 위촉한다.' }]);
  assert.deepEqual(r2.lines.slice(1), ['제4조제2항을 다음과 같이 한다.', '  ② 위원은 시장이 위촉한다.']);
  assert.deepEqual(flat(r2.rows).slice(2, 5), ['    1. 공무원 ||     <삭  제>', '    2. 전문가 ||     <삭  제>', '    3. 시민 ||     <삭  제>']);
  assert.equal(r2.check.summary.errors, 0);
  // 호를 늘리는 고쳐 쓰기: 같은 번호는 짝, 새 번호는 <신 설>
  const r3 = amend([A4], [{ type: 'rewrite', target: '제4조제2항', text: '위원은 다음 각 호의 사람으로 한다.\n1. 공무원\n2. 전문가\n3. 시민\n4. 청년' }]);
  assert.deepEqual(flat(r3.rows).slice(5, 6), ['    <신  설> ||     4. 청년']);
  assert.equal(r3.check.summary.errors, 0);
});

test('1번: 호를 고쳐 쓰면 딸린 목도 새 글로 (목을 늘리기·없애기)', () => {
  const r = amend([A5], [{ type: 'rewrite', target: '제5조제1호', text: '청년. 다만, 다음 각 목의 사람에 한정한다.\n가. 19세 이상 39세 이하\n나. 대전 거주\n다. 무주택' }]);
  assert.deepEqual(r.lines.slice(2), ['  1. 청년. 다만, 다음 각 목의 사람에 한정한다.', '    가. 19세 이상 39세 이하', '    나. 대전 거주', '    다. 무주택']);
  assert.equal(r.check.summary.errors, 0);
  // 머리 글만 주어 목이 말없이 모두 없어지는 지시는 거부(ffb5cc7 검토) — 문장으로 끝나 목을 정말 없애는 글은 받아 <삭  제>
  const r1 = amend([A5], [{ type: 'rewrite', target: '제5조제1호', text: '청년' }]);
  assert.equal(r1.ok.length, 0);
  assert.match(r1.errors[0].message, /^제5조제1호를 다음과 같이 고쳐 쓰면 딸린 가목부터 나목까지가 모두 없어집니다/);
  const r2 = amend([A5], [{ type: 'rewrite', target: '제5조제1호', text: '청년. 다만, 세부 기준은 규칙으로 정한다.' }]);
  assert.deepEqual(flat(r2.rows).slice(2, 4), ['    가. 19세 이상 ||     <삭  제>', '    나. 대전 거주 ||     <삭  제>']);
  assert.equal(r2.check.summary.errors, 0); // 예전: “제5조제1호 전부개정이 대비표에 없습니다” 오류
});

test('1번: 고쳐 쓴 항 아래의 호를 같은 묶음에서 따로 고치면 거부', () => {
  const r = amend([A4], [
    { type: 'rewrite', target: '제4조제2항', text: '위원은 다음 각 호의 사람으로 한다.\n1. 관계 공무원' },
    { type: 'replace', target: '제4조제2항제2호', find: '전문가', replace: '법률 전문가' },
  ]);
  assert.equal(r.ok.length, 1);
  assert.match(r.errors[0].message, /제4조제2항제2호은\(는\) 제4조제2항을\(를\) 다음과 같이 고쳐 쓰는 지시에 들어 있습니다/);
});

test('1번: 자체 대조가 고쳐 쓴 항 아래 옛 호가 “현행과 같음”으로 남은 것을 잡음 (고치기 전 출력)', () => {
  const L0 = '시험 조례 일부를 다음과 같이 개정한다.';
  const head = [['제4조(위원회) ① (생  략)'], ['제4조(위원회) ① (현행과 같음)']];
  const old = selfCheck([L0, '제4조제2항을 다음과 같이 한다.', '  ② 위원은 시장이 위촉한다.'],
    [head, [['  ② 위원은 다음 각 호의 사람으로 한다.'], ['  ② --------시장이 위촉한다.']], [['    1. ∼ 3. (생  략)'], ['    1. ∼ 3. (현행과 같음)']]]).check;
  assert.equal(old.summary.errors, 1);
  assert.match(old.issues[0].title, /제4조제2항제1호 ∼ 제4조제2항제3호이\(가\) “현행과 같음”으로 남아 있으나/);
  // 본문에 호를 그대로 다 적었으면 “현행과 같음”도 맞음
  const kept = selfCheck([L0, '제4조제2항을 다음과 같이 한다.', '  ② 위원은 다음 각 호의 사람 중에서 위촉한다.', '  1. 공무원', '  2. 전문가', '  3. 시민'],
    [head, [['  ② 위원은 다음 각 호의 사람으로 한다.'], ['  ② -----------------사람 중에서 위촉한다.']], [['    1. ∼ 3. (생  략)'], ['    1. ∼ 3. (현행과 같음)']]]).check;
  assert.equal(kept.summary.errors, 0);
  // 대비표에만 있는 새 호
  const miss = selfCheck([L0, '제4조제2항을 다음과 같이 한다.', '  ② 위원은 다음 각 호의 사람으로 한다.', '  1. 공무원'],
    [head, [['  ② 위원은 다음 각 호의 사람으로 한다.'], ['  ② ------------']], [['    1. 공무원'], ['    1. ---']], [['    <신  설>'], ['    2. 청년']]]).check;
  assert.ok(miss.issues.some((i) => /대비표 개정안의 제4조제2항제2호이\(가\) 개정문 본문에 없습니다/.test(i.title)));
});

test('11번: 신설 항·호의 딸린 호·목은 줄을 나눠 — 개정문·대비표·한글 문단에 줄바꿈 글자가 남지 않음', () => {
  const r = amend([A4], [{ type: 'insert', target: '제4조제4항', text: '위원회는 다음 각 호의 사항을 심의한다.\n1. 기본계획\n2. 평가' }]);
  assert.deepEqual(r.lines.slice(1), ['제4조에 제4항을 다음과 같이 신설한다.', '  ④ 위원회는 다음 각 호의 사항을 심의한다.', '    1. 기본계획', '    2. 평가']);
  assert.deepEqual(r.rows[1], [['  <신  설>'], ['  ④ 위원회는 다음 각 호의 사항을 심의한다.', '    1. 기본계획', '    2. 평가']]);
  assert.equal(r.check.summary.errors, 0);
  const r2 = amend([A5], [{ type: 'insert', target: '제5조제3호', text: '장애인. 다음 각 목의 사람\n가. 중증\n나. 경증' }]);
  assert.deepEqual(r2.lines.slice(2), ['  3. 장애인. 다음 각 목의 사람', '    가. 중증', '    나. 경증']);
  assert.equal(r2.check.summary.errors, 0);
  // 한글 파일: 호 줄이 따로 들여 쓴 문단, hp:t 안에 줄바꿈 없음
  const out = path.join(tmp('amend11-'), 'a.hwpx');
  writeAmendHwpx(out, { title: '시험 조례 일부개정조례안', numberLine: '대전광역시조례 제        호', amendLines: r.lines, addenda: ['이 조례는 공포한 날부터 시행한다.'], compareRows: r.rows });
  const zip = readZipEntries(fs.readFileSync(out));
  for (const name of ['Contents/section0.xml', 'Contents/section1.xml']) {
    const xml = zip.get(name)?.().toString('utf8') ?? '';
    for (const t of xml.matchAll(/<hp:t>([^<]*)<\/hp:t>/g)) assert.ok(!t[1].includes('\n'), `${name}: ${t[1]}`);
  }
  const all = [...zip.keys()].filter((k) => /section\d\.xml$/.test(k)).map((k) => zip.get(k)().toString('utf8')).join('');
  assert.ok(all.includes('<hp:t>    1. 기본계획</hp:t>'));
  // 한 줄로 온 글은 번호가 하나뿐이면 나누지 않음 — “100분의 1. 다만, …”
  const r3 = amend([A4], [{ type: 'insert', target: '제4조제4항', text: '수당은 예산의 100분의 1. 다만, 시장이 정한다.' }]);
  assert.deepEqual(r3.lines.slice(2), ['  ④ 수당은 예산의 100분의 1. 다만, 시장이 정한다.']);
});

test('12번: 바꿀 문구 안의 큰따옴표는 개정문에서 작은따옴표로 — 자체 대조는 둘을 같게 봄', () => {
  const r = amend([{ jo: 2, text: '제2조(정의) 이 조례에서 “청년”이란 19세 이상 34세 이하인 사람을 말한다.' }],
    [{ type: 'replace', target: '제2조', find: '“청년”이란 19세 이상 34세', replace: '“청년”이란 19세 이상 39세' }]);
  assert.equal(r.lines[1], '제2조 중 “‘청년’이란 19세 이상 34세”를 “‘청년’이란 19세 이상 39세”로 한다.');
  assert.equal(r.check.summary.errors, 0);
  assert.equal(r.check.summary.opsOk, 1);
});

test('14번: 대비표는 바뀐 어절만 드러냄 — 바꾸기 뒤의 안 바뀐 어절은 대시로, 순수 삭제는 앞뒤 어절을 드러냄', async () => {
  assert.equal(dashDiff('위원회는 10명 이내로 구성한다.', '위원회는 15명 이내로 구성한다.'), '--------15명--------------.'); // 문장 끝 마침표는 대시 밖에 남김
  assert.equal(dashDiff('사용료의 50퍼센트 감면할 수 있다.', '사용료의 80퍼센트 감면할 수 있다.'), '--------80퍼센트--------------.');
  assert.equal(dashDiff('위원회는 10명 이내로 구성한다.', '위원회는 이내로 구성한다.'), '위원회는 이내로 --------.'); // 지운 자리는 그대로 보임
  // examples/edits.json: “3. ⋯70퍼센트 경감”의 “경감”은 바뀌지 않음
  const edits = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/edits.json'), 'utf8'));
  const { pkg } = await runAmend({ query: '대전광역시인재개발원 시설사용료 징수조례', edits, outDir: tmp('amend14-'), useLlm: false });
  const row = pkg.compareRows.find((r) => /^\s*3\. 국가 또는/.test(r[0][0]));
  assert.match(row[1][0], /^\s*3\. -+70퍼센트-+$/);
  assert.equal(pkg.check.summary.errors, 0);
});

test("검토 '하' (a): 규칙 부칙은 “이 조례” 지시어만 바꿈 — “시장이 조례에 따라”는 그대로", () => {
  assert.deepEqual(addendaForKind(['이 조례는 공포한 날부터 시행한다.', '시장이 조례에 따라 정한 사항은 이 조례에 따른다.', '(이 조례 시행 전)', '이조례는 …'], '규칙'),
    ['이 규칙은 공포한 날부터 시행한다.', '시장이 조례에 따라 정한 사항은 이 규칙에 따른다.', '(이 규칙 시행 전)', '이규칙은 …']);
});

test("검토 '하' (b): 과태료 한도는 과태료 조의 문장을 모두 보고 가장 큰 금액으로", () => {
  assert.equal(fineWon('① 제2조를 위반한 자에게는 50만원 이하의 과태료를 부과한다. ② 제3조를 위반한 자에게는 과태료 2천만원을 부과한다.'), 20_000_000);
  assert.equal(fineWon('① 제2조를 위반한 자에게는 과태료를 부과한다. ② 금액은 1천200만원으로 한다.'), 12_000_000);
  assert.equal(fineWon('① 제2조를 위반한 자에게는 50만원 이하의 과태료를 부과한다. ② 과태료는 사업비 2억원 이상인 사업자에게도 같다.'), 500_000);
});

test("검토 '하' (c): 별표 단계 지시 — 같은 칸을 실제로 두 번 고칠 때만 거부, 다른 칸이면 란 이름을 주어야 현행 기준으로 각각", () => {
  const T = () => [{ label: '별표 1', header: '[별표 1]', title: '사용료', paras: [], tables: [[['시설명', '사용료'], ['대강당', '10,000원'], ['소강당', '15,000원']]] }];
  // 다른 칸: 대강당 10,000→15,000, 소강당 15,000→20,000 — 란 이름이 있으면 각각 고침
  const v = validateAnnexEdits(T(), [
    { type: 'annex_replace', target: '별표 1', row: '대강당', find: '10,000원', replace: '15,000원' },
    { type: 'annex_replace', target: '별표 1', row: '소강당', find: '15,000원', replace: '20,000원' },
  ]);
  assert.equal(v.errors.length, 0);
  assert.deepEqual(applyAnnexEdits(T(), v.ok)[0].changes.map((c) => c.new), ['대강당  15,000원', '소강당  20,000원']);
  // 같은 칸을 두 번: 대강당 10,000→15,000→20,000
  const w = validateAnnexEdits(T(), [
    { type: 'annex_replace', target: '별표 1', row: '대강당', find: '10,000원', replace: '15,000원' },
    { type: 'annex_replace', target: '별표 1', row: '대강당', find: '15,000원', replace: '20,000원' },
  ]);
  assert.equal(w.ok.length, 1);
  assert.match(w.errors[0].message, /같은 칸을 두 번 고치지 말고/);
  // 고칠 칸 기록은 보고서·화면에 나가지 않음
  assert.ok(!('cells' in JSON.parse(JSON.stringify(v.ok[0]))));
});

test("검토 '하' (d): 곧은따옴표 — 영문자 사이 아포스트로피·숫자 뒤 인치는 그대로, 큰따옴표 안 작은따옴표는 짝으로", () => {
  assert.equal(curlyQuotes("시장's 계획과 '청년'"), '시장\'s 계획과 ‘청년’');
  assert.equal(curlyQuotes('5" 모니터와 "A"'), '5" 모니터와 “A”');
  assert.equal(curlyQuotes('"5"'), '“5”');
  assert.equal(curlyQuotes("'Smart's' 사업"), '‘Smart\'s’ 사업');
  assert.equal(curlyQuotes("\"그는 '청년'이라\""), '“그는 ‘청년’이라”');
  assert.equal(curlyQuotes('(이하 "시"라 한다)\n1. "경계선지능인"이란'), '(이하 “시”라 한다)\n1. “경계선지능인”이란');
});
