// 2026. 10. 17. 독립 전체 검토(개정·제정 / 의견조회·위임)에서 나온 “원래부터 있던 문제” — 재현 입력을 그대로 고정
//   1 검토의견서 빈 행의 수정안·사유 가로 병합 칸     2 장·절 머리 행·제명 행 대조      3 신설·삭제 조의 첫 항·들여쓰기
//   4 항 없는 조에 항 신설(“제N조를 제1항으로 하고”)  5 대비표 부칙 행                  6 별표 가로 병합 칸
//   7 제명 개정 회신 의견 행·지침형 아님              8 열 번호 행·“의견” 머리·거부 이유  9 조 단위 find가 항 안에만 있을 때
//   10 제정안 항 아래 호 들여쓰기
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { fillOpinionForm, findOpinionTable } = await import('../src/hwpx/opinion-form.js');
const { readHwpx, writeHwpx } = await import('../src/hwpx/package.js');
const { extractBlocks } = await import('../src/extract/index.js');
const { parseAmendment } = await import('../src/bill/amend-text.js');
const { parseCompareTables } = await import('../src/bill/compare-table.js');
const { verifyBill } = await import('../src/bill/verify.js');
const { structureOrdinance } = await import('../src/ordinance/structure.js');
const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
const { buildAmendment, buildCompareRows, selfCheck } = await import('../src/ordinance/render.js');
const { loadAnnexTables, validateAnnexEdits, applyAnnexEdits, buildAnnexAmendment, buildAnnexCompareRows } = await import('../src/ordinance/annex.js');
const { draftOpinions } = await import('../src/opinion/draft.js');
const { getOrdinance } = await import('../src/law/api.js');
const { checkEnactment } = await import('../src/enact/check.js');
const { enactLines } = await import('../src/enact-cli.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rv-'));

/* ── 검토의견서 서식 (1·8) ─────────────────────────── */
const P = (t) => `<hp:p id="0" paraPrIDRef="1" styleIDRef="0"><hp:run charPrIDRef="2">${t == null ? '' : `<hp:t>${t}</hp:t>`}</hp:run></hp:p>`;
const TC = (col, row, text, colSpan = 1) => `<hp:tc name=""><hp:subList id="">${P(text)}</hp:subList><hp:cellAddr colAddr="${col}" rowAddr="${row}"/><hp:cellSpan colSpan="${colSpan}" rowSpan="1"/><hp:cellSz width="16000" height="3000"/></hp:tc>`;
const section = (rows, cols) => `<?xml version="1.0" encoding="UTF-8"?><hs:sec>${P('검토의견서')}<hp:p id="0"><hp:run charPrIDRef="2"><hp:tbl id="1" rowCnt="${rows.length}" colCnt="${cols}"><hp:sz width="48000" widthRelTo="ABSOLUTE" height="${rows.length * 3000}"/>${rows.map((r) => `<hp:tr>${r}</hp:tr>`).join('')}</hp:tbl></hp:run></hp:p></hs:sec>`;
const row = (r, texts) => texts.map((t, c) => TC(c, r, t)).join('');
const ROWS = [{ provision: '안 제3조', revision: '제3조 수정 문구', reason: '사유 하나' }, { provision: '안 제5조', revision: '', reason: '사유 둘' }];
const fill = (xml) => {
  const dir = tmp();
  const file = path.join(dir, 'form.hwpx'), out = path.join(dir, 'out.hwpx');
  writeHwpx({ entries: [{ name: 'mimetype', data: Buffer.from('application/hwp+zip') }, { name: 'Contents/section0.xml', data: Buffer.from(xml) }] }, file);
  fillOpinionForm(file, out, ROWS, { org: '대전광역시', dept: '법무담당관', rank: '', name: '홍길동', phone: '042' }, { title: 'T', lawName: 'T' });
  return { table: extractBlocks(out).blocks.find((b) => b.type === 'table'), sec: readHwpx(out).get('Contents/section0.xml') };
};

test('1 [중]: 빈 행의 수정안·사유 칸이 가로 병합이면 그 칸에 “수정안: … / 사유: …”를 함께 — 사유가 빠지지 않음', () => {
  // 전에는 병합 칸에 수정안만 들어가고 “사유 하나”·“사유 둘”은 어디에도 없었음(경고 없음)
  const xml = section([row(0, ['개정안', '수정안', '사유']), `${TC(0, 1, null)}${TC(1, 1, null, 2)}`], 3);
  assert.deepEqual(findOpinionTable(xml).roles, { provision: 0, revision: 1, reason: 2 });
  const { table, sec } = fill(xml);
  // (글 뽑기는 병합 칸을 덮은 열마다 되풀이해 돌려준다 — 앞 두 칸만 봄)
  assert.deepEqual(table.rows[1].slice(0, 2), [['안 제3조'], ['수정안: 제3조 수정 문구', '사유: 사유 하나']]);
  assert.deepEqual(table.rows[2].slice(0, 2), [['안 제5조'], ['사유 둘']]); // 수정안이 없으면 사유만
  assert.match(sec, /colSpan="2"/); // 병합은 그대로
  assert.match(sec, /rowCnt="3"/);
  // 병합하지 않은 서식은 전과 같음
  assert.deepEqual(fill(section([row(0, ['개정안', '수정안', '사유']), row(1, [null, null, null])], 3)).table.rows[1], [['안 제3조'], ['제3조 수정 문구'], ['사유 하나']]);
});

test('1 [중]: 개정안 칸이 사유 칸과 병합된 빈 행은 나눠 적을 수 없어 서식으로 받지 않고 이유를 남김', () => {
  const xml = section([row(0, ['개정안', '사유', '비고']), `${TC(0, 1, null, 2)}${TC(2, 1, null)}`], 3);
  const why = [];
  assert.equal(findOpinionTable(xml, why), null);
  assert.match(why[0], /개정안 칸이 사유 칸과 가로로 병합돼 있어 나눠 적을 수 없음/);
});

test('전체검토2 G09: 빈 행에서 개정안 칸이 수정안 칸만 덮으면 거부하지 않고 사유 칸에 “수정안: … / 사유: …”', () => {
  // 전(f855b73)에는 “개정안 칸이 수정안 칸과 가로로 병합돼 있어 나눠 적을 수 없음”으로 회신 한글 파일을 만들지 않았음
  const xml = section([row(0, ['개정안', '수정안', '사유']), `${TC(0, 1, null, 2)}${TC(2, 1, null)}`], 3);
  const why = [];
  assert.deepEqual(findOpinionTable(xml, why).roles, { provision: 0, revision: undefined, reason: 2, revisionMerged: true });
  assert.equal(why.length, 0);
  const { table, sec } = fill(xml);
  assert.deepEqual(table.rows[1].slice(1), [['안 제3조'], ['수정안: 제3조 수정 문구', '사유: 사유 하나']]);
  assert.deepEqual(table.rows[2].slice(1), [['안 제5조'], ['사유 둘']]); // 수정안이 없으면 사유만
  // 서식 구조는 그대로 — 병합 칸 유지, 행 수·rowAddr 맞음
  assert.equal((sec.match(/colSpan="2"/g) ?? []).length, 2);
  assert.match(sec, /rowCnt="3"/);
  assert.deepEqual([...sec.matchAll(/rowAddr="(\d+)"/g)].map((m) => +m[1]), [0, 0, 0, 1, 1, 2, 2]);
});

test('8 [하]: 머리 아래 열 번호 행(“1 | 2 | 3”)은 머리로 남기고 그 아래 빈 행을 채움', () => {
  // 전에는 번호 행을 빈 견본 행으로 잡아 번호 행이 의견 행으로 덮이고 원래 빈 행은 지워짐
  const xml = section([row(0, ['개정안', '수정안', '사유']), row(1, ['1', '2', '3']), row(2, [null, null, null])], 3);
  assert.deepEqual(findOpinionTable(xml).roles, { provision: 0, revision: 1, reason: 2 });
  const { table } = fill(xml);
  assert.deepEqual(table.rows.map((r) => r.map((c) => c.join('/'))), [['개정안', '수정안', '사유'], ['1', '2', '3'], ['안 제3조', '제3조 수정 문구', '사유 하나'], ['안 제5조', '', '사유 둘']]);
});

test('8 [하]: 머리가 [번호 | 개정(제정)안 | 의견]이면 “의견” 열을 사유 칸으로(수정안은 함께 적음)', () => {
  const xml = section([row(0, ['번호', '개정(제정)안', '의견']), row(1, [null, null, null])], 3);
  assert.deepEqual(findOpinionTable(xml).roles, { provision: 1, revision: undefined, reason: 2, seq: 0 });
  const { table } = fill(xml);
  assert.deepEqual(table.rows[1], [['1'], ['안 제3조'], ['수정안: 제3조 수정 문구', '사유 하나']]);
});

test('8 [하]: 받지 않은 이유 — 빈 행 아래 칸을 하나로 합친 빈 행이면 “글이 든 행”이라 하지 않음', () => {
  const why = [];
  assert.equal(findOpinionTable(section([row(0, ['개정안', '수정안', '사유']), row(1, [null, null, null]), TC(0, 2, null, 3)], 3), why), null);
  assert.match(why[0], /빈 행 아래에 칸을 하나로 합친 빈 행이 있어/);
  const why2 = [];
  findOpinionTable(section([row(0, ['개정안', '수정안', '사유']), row(1, [null, null, null]), TC(0, 2, '합계', 3)], 3), why2);
  assert.match(why2[0], /빈 행 아래에 글이 든 행\(합계·안내 등\)이 있어/); // 기존 문구 그대로
});

/* ── 개정문 ↔ 대비표 (2·4·5) ─────────────────────── */
const tb = (...rows) => [{ rows: [[['현      행'], ['개   정   안']], ...rows] }];
const check = (lines, tables, opts) => verifyBill(parseAmendment(lines), parseCompareTables(tables, opts));
const CH_NEW = ['제3장의2(제20조의2부터 제20조의3까지)를 다음과 같이 신설한다.', '제3장의2 소규모공연', '제20조의2(지원) 시장은 지원할 수 있다.', '제20조의3(협력) 시장은 협력하여야 한다.'];

test('2 [중]: 장·절 신설·삭제의 머리 행은 그 지시 몫 — “대비표에만 있는 변경” 오류 없음, 머리 이름이 다르면 오류', () => {
  // 전에는 조 2개는 일치해도 머리 행이 “대비표에만 있는 변경입니다” 오류로 남았음
  for (const t of [
    tb([['<신  설>'], ['제3장의2 소규모공연']], [['<신  설>'], ['제20조의2(지원) 시장은 지원할 수 있다.']], [['<신  설>'], ['제20조의3(협력) 시장은 협력하여야 한다.']]),
    tb([['<신  설>'], ['제3장의2 소규모공연', '제20조의2(지원) 시장은 지원할 수 있다.']], [['<신  설>'], ['제20조의3(협력) 시장은 협력하여야 한다.']]),
  ]) {
    const c = check(CH_NEW, t);
    assert.deepEqual([c.summary.errors, c.summary.opsOk, c.summary.ops], [0, 2, 2]);
  }
  const bad = check(CH_NEW, tb([['<신  설>'], ['제3장의2 소공연']], [['<신  설>'], ['제20조의2(지원) 시장은 지원할 수 있다.']], [['<신  설>'], ['제20조의3(협력) 시장은 협력하여야 한다.']]));
  assert.equal(bad.summary.errors, 1);
  assert.match(bad.issues[0].title, /제3장의2: 개정문의 장·절 머리 줄과 대비표 개정안의 머리 행이 다릅니다/);
  const del = check(['제2장제3절(제15조 및 제16조)을 삭제한다.'], tb([['제3절 보칙'], ['<삭  제>']], [['제15조(가) 가'], ['제15조 삭제']], [['제16조(나) 나'], ['제16조 삭제']]));
  assert.deepEqual([del.summary.errors, del.summary.opsOk], [0, 2]);
});

test('2 [중]: 장 제목 개정·제명 개정은 대비표의 장 머리 행·제명 행과 짝지어 대조(일치/불일치)', () => {
  const h = check(['제2장의 제목 “공연장”을 “공연장 등”으로 한다.', '제5조 중 “가”를 “나”로 한다.'], tb([['제2장 공연장'], ['제2장 공연장 등']], [['제5조(지원) 가를 한다.'], ['제5조(지원) 나를 한다.']]));
  assert.deepEqual([h.summary.errors, h.opStatus[0].status], [0, 'ok']);
  const h2 = check(['제2장의 제목 “공연장”을 “공연장 등”으로 한다.', '제5조 중 “가”를 “나”로 한다.'], tb([['제2장 공연장'], ['제2장 공연시설']], [['제5조(지원) 가를 한다.'], ['제5조(지원) 나를 한다.']]));
  assert.equal(h2.opStatus[0].status, 'error');
  assert.match(h2.issues[0].title, /제2장의 제목이 개정문과 대비표에서 다릅니다/);
  // 지시 없는 장 머리 변경은 그대로 오류
  assert.equal(check(['제5조 중 “가”를 “나”로 한다.'], tb([['제2장 공연장'], ['제2장 공연장 등']], [['제5조(지원) 가를 한다.'], ['제5조(지원) 나를 한다.']])).summary.errors, 1);
  const RN = ['제명 “공연법”을 “공연예술법”으로 하고, 제1조 중 “공연법”을 “공연예술법”으로 한다.'];
  const r = check(RN, tb([['공연법'], ['공연예술법']], [['제1조(목적) 이 공연법은 목적으로 한다.'], ['제1조(목적) 이 공연예술법은 목적으로 한다.']]));
  assert.deepEqual([r.summary.errors, r.opStatus[0].status, r.opStatus[0].notes[0]], [0, 'ok', '제명 일치']);
  const r2 = check(RN, tb([['공연법'], ['공연문화법']], [['제1조(목적) 이 공연법은 목적으로 한다.'], ['제1조(목적) 이 공연예술법은 목적으로 한다.']]));
  assert.equal(r2.opStatus[0].status, 'error');
  assert.match(r2.issues[0].title, /제명이 개정문과 대비표에서 다릅니다/);
});

test('7 [하]: 제명만 바꾸는 의안(대비표에 제명 행만)은 조문형으로 대조 — 지침형 아님', () => {
  const t = tb([['공연법'], ['공연예술법']]);
  assert.equal(parseCompareTables(t).mode, 'guideline'); // 그대로 두면 지침형
  const c = check(['제명 “공연법”을 “공연예술법”으로 한다.'], t, { article: true }); // analyzeFile이 제명 개정이면 이렇게 다시 읽음
  assert.deepEqual([c.summary.mode, c.summary.errors, c.opStatus[0].status], ['article', 0, 'ok']);
});

test('5 [하]: 대비표 부칙 행 아래 조는 본칙 조로 읽지 않음 — 부칙 개정 지시가 있으면 그 몫(경고만)', () => {
  const t = tb([['제3조(목적) 가를 한다.'], ['제3조(목적) 나를 한다.']], [['부칙 <법률 제12345호, 2024. 1. 1.>'], ['부칙 <법률 제12345호, 2024. 1. 1.>']], [['제2조(유효기간) 이 법은 2025년까지 효력을 가진다.'], ['제2조(유효기간) 이 법은 2027년까지 효력을 가진다.']]);
  const table = parseCompareTables(t);
  assert.equal(table.changes[1].loc.doc, '부칙 <법률 제12345호, 2024. 1. 1.>');
  const c = check(['제3조 중 “가”를 “나”로 한다.', '법률 제12345호 공연법 일부개정법률 부칙 제2조 중 “2025년”을 “2027년”으로 한다.'], t);
  assert.deepEqual([c.summary.errors, c.summary.warnings], [0, 0]); // 전에는 “대비표에만 있는 변경 / 제2조 문구 변경” 오류 1, 대조해 맞으므로 경고도 없음(전체검토2 6번)
  // 본칙 제2조를 고치는 지시와도 섞이지 않음
  const c2 = check(['제2조 중 “2025년”을 “2027년”으로 한다.'], t);
  assert.ok(c2.issues.some((x) => /\[부칙 <법률 제12345호, 2024\. 1\. 1\.>\] 제2조/.test(x.detail ?? '')));
});

test('4 [중]: 항 없는 조에 항을 신설하는 개정문(법제처 꼴) — 그 지시가 없으면 자체 대조가 오류로 잡음', () => {
  const T = tb([['제3조(가) 가는 나.'], ['제3조(가) ① -------.']], [['  <신  설>'], ['  ② 나는 다.']]);
  const ok = check(['제3조를 제1항으로 하고, 같은 조에 제2항을 다음과 같이 신설한다.', '  ② 나는 다.'], T);
  assert.deepEqual([ok.summary.errors, ok.summary.opsOk, ok.summary.ops], [0, 2, 2]); // 전에는 이 꼴이 “번호 이동 없음” 오류
  const miss = check(['제3조에 제2항을 다음과 같이 신설한다.', '  ② 나는 다.'], T);
  assert.equal(miss.summary.errors, 1); // 전에는 일치로 통과
  assert.match(miss.issues[0].title, /제3조: 항이 없던 조에 제2항을 신설하는데 개정문에 “제3조 제목 외의 부분을 제1항으로 하고”가 없습니다/);
});

/* ── 조례 정비안 (3·4·9) ─────────────────────────── */
const ORD = {
  name: '대전광역시 시험 조례', org: '대전광역시', effective: '2024-06-28', mst: '0',
  articles: [
    { jo: 3, joSub: 0, title: '사용의 시기', text: '제3조(사용의 시기) 시설의 사용시기는 교육운영에 지장이 없는 범위에서 개방한다.' },
    { jo: 10, joSub: 0, title: '반환', text: '제10조(반환) 원장은 사용료를 반환할 수 있다.' },
    { jo: 11, joSub: 0, title: '마일리지', text: '제11조(마일리지)① 시장은 마일리지를 운영할 수 있다.② 마일리지는 다음 각 호의 경우에 부여한다.1. 시설 이용2. 정책 홍보' },
    { jo: 15, joSub: 0, title: '위원회', text: '제15조(위원회)① 위원회는 위원장과 부위원장을 포함한 10명으로 구성한다.② 위원은 시장이 위촉한다.③ 부위원장은 위원 중에서 호선한다.' },
  ],
};
const st = structureOrdinance(ORD);
const make = (edits) => {
  const v = validateEdits(st, edits);
  const ap = applyEdits(st, v.ok);
  const lines = buildAmendment(st.name, ap), rows = buildCompareRows(ap);
  return { v, lines, rows, check: selfCheck(lines, rows).check };
};

test('3 [중]: 신설 조 — 첫 항을 조 제목 줄에 붙임(개정문·대비표 같은 꼴), 자체 대조 일치', () => {
  const x = make([{ type: 'insert', target: '제10조의2', title: '준수사항', text: '① 사용자는 시설을 아껴 써야 한다.\n② 사용자는 다음 각 호를 하여서는 아니 된다.\n1. 무단 사용\n2. 무단 변경' }]);
  assert.deepEqual(x.lines.slice(1), ['제10조의2를 다음과 같이 신설한다.', '제10조의2(준수사항) ① 사용자는 시설을 아껴 써야 한다.', '  ② 사용자는 다음 각 호를 하여서는 아니 된다.', '    1. 무단 사용', '    2. 무단 변경']);
  assert.deepEqual(x.rows[0], [['<신  설>'], x.lines.slice(2)]);
  assert.deepEqual([x.check.summary.errors, x.check.summary.opsOk], [0, 1]);
});

test('3 [중]: 삭제 조 대비표 — 첫 항을 조 제목 줄에 붙이고 호는 항보다 깊게', () => {
  const x = make([{ type: 'delete', target: '제11조' }]);
  assert.deepEqual(x.rows[0], [['제11조(마일리지) ① 시장은 마일리지를 운영할 수 있다.', '  ② 마일리지는 다음 각 호의 경우에 부여한다.', '    1. 시설 이용', '    2. 정책 홍보'], ['<삭  제>']]);
  assert.equal(x.check.summary.errors, 0);
});

test('4 [중]: 항 없는 조에 항 신설 — “제3조를 제1항으로 하고, 같은 조에 제2항을 …”, 본문 문구도 함께 고치면 “제3조 중 … 같은 조를 제1항으로”', () => {
  const x = make([{ type: 'insert', target: '제3조제2항', text: '원장은 사용 시기를 공고하여야 한다.' }]);
  assert.equal(x.lines[1], '제3조 제목 외의 부분을 제1항으로 하고, 같은 조에 제2항을 다음과 같이 신설한다.');
  assert.match(x.rows[0][1][0], /^제3조\(사용의 시기\) ① -+\.$/);
  assert.deepEqual([x.check.summary.errors, x.check.summary.opsOk, x.check.summary.ops], [0, 2, 2]);
  const y = make([{ type: 'replace', target: '제3조', find: '개방한다', replace: '개방할 수 있다' }, { type: 'insert', target: '제3조제2항', text: '원장은 사용 시기를 공고하여야 한다.' }]);
  // 제1항으로 한 다음에 새 자리로 가리킨다 — 길라잡이 365쪽 가)(2) 예시 문장(정답지 b-11)
  assert.equal(y.lines[1], '제3조 제목 외의 부분을 제1항으로 하고, 같은 조 제1항(종전의 제목 외의 부분) 중 “개방한다”를 “개방할 수 있다”로 하며, 같은 조에 제2항을 다음과 같이 신설한다.');
  assert.deepEqual([y.check.summary.errors, y.check.summary.opsOk, y.check.summary.ops], [0, 3, 3]);
  // 옛 개정문(“제3조를 제1항으로 하고” 없음)을 같은 대비표에 대면 자체 대조가 잡음
  const old = selfCheck([x.lines[0], '제3조에 제2항을 다음과 같이 신설한다.', ...x.lines.slice(2)], x.rows).check;
  assert.equal(old.summary.errors, 1);
});

test('9 [하]: 조 단위 replace에서 찾는 말이 항 안에만 있으면 실제 자리를 알려 줌(그 단위에도 항에도 없으면 기존 문구)', () => {
  // 여러 항에 있으면 거부하지 않고 항마다 나눈 지시로 받는다(정답지 a-18, 우리 판단) — 처음 받은 자리는 retargetedFrom에 남는다
  const { ok, errors } = validateEdits(st, [{ type: 'replace', target: '제15조', find: '부위원장', replace: '부위원장 2명' }, { type: 'replace', target: '제15조', find: '감사', replace: '감사위원' }]);
  assert.deepEqual(ok.map((e) => [e.key, e.retargetedFrom]), [['제15조제1항', '제15조'], ['제15조제3항', '제15조']]);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].message, '제15조에 “감사”가 없습니다');
});

/* ── 별표 가로 병합 칸 (6) ───────────────────────── */
test('6 [하]: 별표 가로 병합 칸(비고 한 칸)은 한 곳으로 셈 — “각각” 없이, 대비표에 비고 글 한 번', async () => {
  // 인재개발원 시설사용료 징수조례 별표 1(저장본) — 끝 행 “※ 초과시간 사용료 가산 … 100분의 25 가산 …”이 여섯 칸 병합
  const ord = await getOrdinance('1943299');
  const annexes = await loadAnnexTables(ord);
  const { ok, errors } = validateAnnexEdits(annexes, [{ type: 'annex_replace', target: '별표 1', row: '', find: '100분의 25', replace: '100분의 30' }]);
  assert.deepEqual([errors.length, ok[0].times], [0, 1]); // 전에는 6
  const ap = applyAnnexEdits(annexes, ok);
  assert.deepEqual(buildAnnexAmendment(ap), ['별표 1 중 “100분의 25”를 “100분의 30”으로 한다.']);
  const rows = buildAnnexCompareRows(ap);
  assert.equal(rows[1][0][0].match(/초과시간 사용료 가산/g).length, 1);
  assert.equal(rows[1][1][0].match(/30/g).length, 1);
  // AI에 보여 주는 표 글자는 그대로(병합 칸도 칸마다)
  assert.equal(annexes[0].tables[0].at(-1).length, 6);
  // 시설명 두 칸 병합도 대비표에 한 번 — “대강당  196석 …”
  const ap2 = applyAnnexEdits(annexes, validateAnnexEdits(annexes, [{ type: 'annex_replace', target: '별표 1', row: '대강당', find: '20,000원', replace: '25,000원' }]).ok);
  assert.match(buildAnnexCompareRows(ap2)[1][0][0], /^ {2}대강당 \uFF5C 196석/);
});

/* ── 제명 개정 회신 의견 (7) ─────────────────────── */
test('7 [하]: 제명 개정으로 인용 조례가 높음이 되면 규칙 의견 “인용 조례 N건 제명 정비 필요” 한 줄', () => {
  const rename = { type: 'rename', pairs: [['공연법', '공연예술법']], text: '제명 “공연법”을 “공연예술법”으로 한다.' };
  const cite = (label, level, reason) => ({ article: { label, title: '목적' }, level, reasons: [reason] });
  const result = {
    check: { summary: { mode: 'article' }, issues: [] },
    amend: { ops: [rename] },
    impact: {
      home: '대전광역시',
      ordinances: [
        { org: '대전광역시', name: '대전광역시 공연 지원 조례', citations: [cite('제1조', 'high', '인용한 법령의 제명이 바뀜: 「공연법」 → 「공연예술법」 — 조례 인용 문구 정정 필요')] },
        { org: '대전광역시 유성구', name: '대전광역시 유성구 공연 조례', citations: [cite('제2조', 'high', '인용한 법령의 제명이 바뀜: 「공연법」 → 「공연예술법」 — 조례 인용 문구 정정 필요')] },
        { org: '대전광역시', name: '시행령만 인용', citations: [cite('제3조', 'none', '인용한 제3조는 이번 개정과 무관')] },
      ],
    },
  };
  const { rows } = draftOpinions(result);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].label, '제명');
  // (전체검토2) 실제 범위대로 — 자치구 자치법규가 섞이면 “대전광역시·자치구 자치법규 N건(시 a·자치구 b)”
  assert.match(rows[0].reason, /^인용 자치법규 2건 제명 정비 필요 — 대전광역시·자치구 자치법규 2건\(시 1·자치구 1\)이 「공연법」을\(를\) 인용하고 있음/);
  assert.match(rows[0].reason, /· 「대전광역시 공연 지원 조례」\n· 유성구 「대전광역시 유성구 공연 조례」|· 「대전광역시 공연 지원 조례」\n· .*「대전광역시 유성구 공연 조례」/);
  // 우리 기관 것만이면 그 기관 이름만
  const ownOnly = { ...result, impact: { ...result.impact, ordinances: result.impact.ordinances.filter((o) => o.org === '대전광역시') } };
  assert.match(draftOpinions(ownOnly).rows[0].reason, /^인용 자치법규 1건 제명 정비 필요 — 대전광역시 자치법규 1건이 /);
  // 제명 개정이 없으면 행 없음(전과 같음)
  assert.equal(draftOpinions({ ...result, amend: { ops: [] } }).rows.length, 0);
});

/* ── 제정안 들여쓰기 (10) ────────────────────────── */
test('10 [하]: 제정안 한글 줄 — 항 아래 호·목은 단계마다 두 칸 더(개정안과 같은 규칙), 항이 없는 조의 호는 두 칸', async () => {
  const d = { title: '대전광역시 시험 지원 조례', purpose: '시험', articles: [
    { jo: 1, title: '정의', text: '이 조례에서 사용하는 용어의 뜻은 다음과 같다.\n1. “가”란 가를 말한다.\n2. “나”란 다음 각 목을 말한다.\n가. 갑\n나. 을' },
    { jo: 2, title: '지원', text: '① 시장은 다음 각 호의 사업을 할 수 있다.\n1. 교육\n가. 기초\n2. 상담\n② 지원 절차는 규칙으로 정한다.' },
  ], addenda: ['이 조례는 공포한 날부터 시행한다.'] };
  const { parsed } = await checkEnactment(d, { laws: [], similar: [] }, { verifyCitations: false });
  assert.deepEqual(enactLines(d, parsed), [
    '제1조(정의) 이 조례에서 사용하는 용어의 뜻은 다음과 같다.', '  1. “가”란 가를 말한다.', '  2. “나”란 다음 각 목을 말한다.', '    가. 갑', '    나. 을',
    '제2조(지원) ① 시장은 다음 각 호의 사업을 할 수 있다.', '    1. 교육', '      가. 기초', '    2. 상담', '  ② 지원 절차는 규칙으로 정한다.',
  ]);
});
