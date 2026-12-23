// 실제 국회 의안에서 나온 개정문ㆍ대비표 꼴 — 한자 조문, 묶음 이동, 제목 일부, 뒤집힌 따옴표, 세 칸 표 (2026. 12. 22.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractBlocks } from '../src/extract/index.js';
import { splitBill } from '../src/bill/sections.js';
import { readBill } from '../src/analyze.js';
import { citedLaws } from '../src/impact/citations.js';
import { locKey } from '../src/bill/location.js';
import { parseAmendment } from '../src/bill/amend-text.js';
import { parseCompareTables } from '../src/bill/compare-table.js';
import { verifyBill } from '../src/bill/verify.js';

const run = (lines, rows) => verifyBill(parseAmendment(lines), parseCompareTables([{ rows: [[['현행'], ['개정안']], ...rows.map(([a, b]) => [[a], [b]])] }]));
const errs = (r) => r.issues.filter((i) => i.level === 'error').map((i) => i.title);
const D = '-'.repeat(20);

test('한자로 적은 조 머리(第1003條)도 그 조로 읽는다', () => {
  const line = ['제1003조제2항 중 “死亡”을 “사망”으로 한다.'];
  const row = (n) => [['第1003條(配偶者의 相續順位) ① (생  략)', '제1003조(배우자의 상속순위) ① (현행과 같음)'], ['② 死亡 또는 缺格된 者의 配偶者', n]];
  const r = run(line, row(`② 사망${D}`));
  assert.equal(r.opStatus[0].status, 'ok');
  assert.equal(run(line, row(`② 실종${D}`)).opStatus[0].status, 'error');
});

test('“⑦ㆍ⑧ (현행 제6항 및 제7항과 같음)”은 하나씩 짝지은 이동이다', () => {
  const line = ['제60조제6항 및 제7항을 각각 제7항 및 제8항으로 한다.'];
  assert.deepEqual(errs(run(line, [['제60조(휴가) ① ∼ ⑤ (생  략)', '제60조(휴가) ① ∼ ⑤ (현행과 같음)'], ['⑥ㆍ⑦ (생  략)', '⑦ㆍ⑧ (현행 제6항 및 제7항과 같음)']])), []);
  assert.notDeepEqual(errs(run(line, [['제60조(휴가) ① ∼ ⑤ (생  략)', '제60조(휴가) ① ∼ ⑤ (현행과 같음)'], ['⑥ㆍ⑦ (생  략)', '⑧ㆍ⑨ (현행 제6항 및 제7항과 같음)']])), []);
});

test('제목과 여러 항을 한꺼번에 바꾸는 지시', () => {
  const line = ['제5조의 제목, 같은 조 제1항 및 같은 조 제2항 중 “다문화학생”을 각각 “이주배경학생”으로 한다.'];
  const row = (title) => [['제5조(다문화학생의 지원) ① 다문화학생을 지원한다.', `제5조(${title}) ① 이주배경학생을 ${D}.`], ['② 다문화학생의 범위는 규칙으로 정한다.', `② 이주배경학생의 ${D}.`]];
  const ops = parseAmendment(line).ops;
  assert.deepEqual(ops.map((o) => [o.type, locKey(o.loc), o.part ?? null]), [['replace', '제5조', '제목'], ['replace', '제5조제1항', null], ['replace', '제5조제2항', null]]);
  assert.deepEqual(errs(run(line, row('이주배경학생의 지원'))), []);
  assert.match(errs(run(line, row('이주민학생의 지원'))).join(), /제목이 개정문과 대비표에서 다릅니다/);
});

test('“제목 및 제1항을 다음과 같이 한다”는 제목 줄과 항을 따로 견준다', () => {
  const line = ['제1115조의 제목 및 제1항을 다음과 같이 한다.', '제1115조(유류분의 보전)', '① 부족한 한도에서 가액의 지급을 청구할 수 있다.'];
  const row = (t) => [['제1115조(유류분의 반환) ① 부족한 한도에서 재산의 반환을 청구할 수 있다.', `제1115조(${t}) ① 부족한 한도에서 가액의 지급을 청구할 수 있다.`]];
  assert.deepEqual(errs(run(line, row('유류분의 보전'))), []);
  assert.match(errs(run(line, row('유류분의 지급'))).join(), /제목이 개정문과/);
});

test('“하고” 없이 이어 적은 위치, 뒤집힌 약칭 따옴표', () => {
  const a = parseAmendment(['제2조제1항 중 “경우회”를 “재향경찰회”로, 같은 조 제2항 중 “경우회”를 “재향경찰회”로 한다.']).ops;
  assert.deepEqual(a.map((o) => [locKey(o.loc), o.pairs.length]), [['제2조제1항', 1], ['제2조제2항', 1]]);
  const b = parseAmendment(['제26조제2항 중 “학교의 장”을 “학교의 장과 외국교육기관(이하 ”외국교육기관“이라 한다)의 장”으로 한다.']).ops;
  assert.deepEqual(b.map((o) => o.pairs), [[['학교의 장', '학교의 장과 외국교육기관(이하 “외국교육기관”이라 한다)의 장']]]);
});

test('실제 의안: 두 칸 대비표가 따로 있으면 원안ㆍ수정안 비교표는 보지 않고, 의안이 틀린 곳은 그대로 알린다', () => {
  const read = (n) => readBill(splitBill(extractBlocks(join(dirname(fileURLToPath(import.meta.url)), 'gold/prewatch/files', `${n}.hwp`)).blocks)).check.issues.filter((i) => i.level === 'error').map((i) => i.title);
  for (const n of [2205866, 2216589, 2218524, 2218525, 2218542, 2218550, 2218551]) assert.deepEqual(read(n), [], String(n));
  // 「개인정보 보호법」 일부개정법률안(2216765): 개정문은 “보유 규모”, 대비표는 “처리 규모” / 대비표 제34조제4항이 “(현행과 같음)”
  const p = read(2216765);
  assert.equal(p.length, 2);
  assert.match(p.join('\n'), /제31조제3항: 개정문 본문과 대비표/);
  assert.match(p.join('\n'), /제34조제3항을\(를\) 제34조제4항/);
});

test('약칭을 정하지 않은 시행규칙의 “조례 제9조”도 그 조례의 인용으로 읽는다', () => {
  const rule = (name, first) => citedLaws({ name, articles: [{ label: '제1조', text: first }, { label: '제3조', text: '제3조(신청) 조례 제9조에 따른 신청은 서면으로 한다.' }] }).filter((c) => c.locs?.length).map((c) => [c.name, locKey(c.locs[0])]);
  assert.deepEqual(rule('시험시 환경 조례 시행규칙', '제1조(목적) 이 규칙은 「시험시 환경 조례」의 시행에 필요한 사항을 정한다.'), [['시험시환경조례', '제9조']]);
  assert.deepEqual(rule('시험시 환경 관리 규칙', '제1조(목적) 이 규칙은 「시험시 환경 조례」의 시행에 필요한 사항을 정한다.'), []); // 어느 조례인지 제명으로 알 수 없다
});
