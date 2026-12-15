// 2026. 10. 17. 08ad731 검토 지적 — 재현 입력을 그대로 고정
//   1 “제N조를 제1항으로 하고”의 ① 글 대조          2 장·절 머리 행을 장까지(제1장제3절 ≠ 제2장제3절)
//   3 부칙 개정 지시가 가리키는 부칙 조만 그 몫     4 조 없는 지침에 제명 개정이 섞이면 지침형 그대로
//   5 호만 있던 조에 항 신설 — 호가 ① 아래로 내려감   6 세 절 이상 잇는 개정문은 “하고”·“하며” 번갈아
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { parseAmendment } = await import('../src/bill/amend-text.js');
const { parseCompareTables } = await import('../src/bill/compare-table.js');
const { verifyBill } = await import('../src/bill/verify.js');
const { renameOnly } = await import('../src/analyze.js');
const { structureOrdinance } = await import('../src/ordinance/structure.js');
const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
const { buildAmendment, buildCompareRows, selfCheck } = await import('../src/ordinance/render.js');
const { buildAnnexAmendment } = await import('../src/ordinance/annex.js');

const tb = (...rows) => [{ rows: [[['현      행'], ['개   정   안']], ...rows] }];
const check = (lines, tables) => verifyBill(parseAmendment(lines), parseCompareTables(tables));
const titles = (c) => c.issues.map((x) => `${x.level}: ${x.title}${x.detail ? ' / ' + x.detail : ''}`);

/* ── 1 ① 글 대조 ───────────────────────────────── */
const HANG1 = ['제3조를 제1항으로 하고, 같은 조에 제2항을 다음과 같이 신설한다.', '  ② 나는 다.'];
test('1 [중]: “제3조를 제1항으로 하고” — 대비표 ① 글이 현행 본문과 다르면 오류(전에는 ① 칸이 있기만 하면 일치)', () => {
  const ok = check(HANG1, tb([['제3조(개방) 시설을 개방한다.', '<신  설>'], ['제3조(개방) ① 시설을 개방한다.', '  ② 나는 다.']]));
  assert.deepEqual([ok.summary.errors, ok.summary.opsOk], [0, 2]);
  const n13 = check(HANG1, tb([['제3조(개방) 시설을 개방한다.', '<신  설>'], ['제3조(개방) ① 시설을 개방하여야 한다.', '  ② 나는 다.']]));
  assert.equal(n13.summary.errors, 1);
  assert.equal(n13.opStatus[0].status, 'error');
  assert.match(n13.issues[0].title, /^제3조: 개정문은 제3조를 제1항으로만 하는데 대비표 ①의 글이 현행 본문과 다릅니다/);
  // 대시 꼴(“① -------.”)은 대시 사이 글자만
  assert.equal(check(HANG1, tb([['제3조(가) 가는 나.'], ['제3조(가) ① -------.']], [['  <신  설>'], ['  ② 나는 다.']])).summary.errors, 0);
  // 본문 문구 개정 지시가 같이 있으면 그 지시를 적용한 글과(“하고”·“하며” 모두 읽음)
  const T = (s) => tb([['제3조(개방) 시설을 개방한다.', '<신  설>'], [`제3조(개방) ① 시설을 ${s}.`, '  ② 나는 다.']]);
  for (const j of ['하고', '하며']) {
    const L = [`제3조 중 “개방한다”를 “개방할 수 있다”로 하고, 같은 조를 제1항으로 ${j}, 같은 조에 제2항을 다음과 같이 신설한다.`, '  ② 나는 다.'];
    assert.deepEqual([check(L, T('개방할 수 있다')).summary.errors, check(L, T('개방할 수 있다')).summary.opsOk], [0, 3]);
    assert.equal(check(L, T('개방하여야 한다')).summary.errors, 1); // N16
  }
});

/* ── 2 장·절 머리 행 ───────────────────────────── */
test('2 [하]: 장·절 머리 행은 장까지 짝지음 — 다른 장의 같은 번호 절 머리 행 변경은 오류로 남음', () => {
  // N05: 제2장제3절 삭제(올바름) + 제1장제3절 머리 행이 지시 없이 바뀜 — 전에는 제1장 것과 짝지어 “<삭 제> 없음” 오류, 진짜 문제는 안 보임
  const n05 = check(['제2장제3절(제15조)을 삭제한다.'], tb([['제1장 총칙'], ['제1장 총칙']], [['제3절 위원회'], ['제3절 심의회']], [['제5조(가) 가'], ['제5조(가) 가']], [['제2장 공연'], ['제2장 공연']], [['제3절 보칙'], ['<삭  제>']], [['제15조(가) 가'], ['제15조 삭제']]));
  assert.equal(n05.opStatus[0].status, 'ok');
  assert.deepEqual(titles(n05), ['error: 대비표에만 있는 변경입니다 — 개정문에 대응 지시가 없습니다 / 제1장제3절 머리 행: 제3절 위원회 → 제3절 심의회']);
  // N05b: 제1장제3절 삭제(올바름) + 제2장제3절 머리 행 변경 — 전에는 둘 다 삭제 지시 몫으로 삼켜 오류 0
  const n05b = check(['제1장제3절(제5조)을 삭제한다.'], tb([['제3절 위원회'], ['<삭  제>']], [['제5조(가) 가'], ['제5조 삭제']], [['제2장 공연'], ['제2장 공연']], [['제3절 보칙'], ['제3절 잡칙']]));
  assert.deepEqual(titles(n05b), ['error: 대비표에만 있는 변경입니다 — 개정문에 대응 지시가 없습니다 / 제2장제3절 머리 행: 제3절 보칙 → 제3절 잡칙']);
  // N06: 장 머리 행이 없는 대비표에 같은 번호 절이 둘 — 지시와 맞는 쪽과 짝짓고 나머지는 오류
  const n06 = check(['제2장제1절의 제목 “등록”을 “신고”로 한다.'], tb([['제1절 통칙'], ['제1절 일반']], [['제5조(가) 가'], ['제5조(가) 가']], [['제1절 등록'], ['제1절 신고']]));
  assert.equal(n06.opStatus[0].status, 'ok');
  assert.deepEqual(titles(n06), ['error: 대비표에만 있는 변경입니다 — 개정문에 대응 지시가 없습니다 / 제1절 머리 행: 제1절 통칙 → 제1절 일반']);
  // 지시 없는 장 머리 행 변경은 머리 행으로 적음(전에는 “ 문구 변경”)
  assert.match(titles(check(['제5조 중 “가”를 “나”로 한다.'], tb([['제2장 공연장'], ['제2장 공연장 등']], [['제5조(지원) 가를 한다.'], ['제5조(지원) 나를 한다.']])))[0], /제2장 머리 행: 제2장 공연장 → 제2장 공연장 등$/);
});

/* ── 3 부칙 ────────────────────────────────────── */
const ADD = [['부칙 <법률 제12345호, 2024. 1. 1.>'], ['부칙 <법률 제12345호, 2024. 1. 1.>']];
const ADD_LINE = '법률 제12345호 공연법 일부개정법률 부칙 제2조 중 “2025년”을 “2027년”으로 한다.';
const Y = (y) => [['제2조(유효기간) 이 법은 2025년까지 효력을 가진다.'], [`제2조(유효기간) 이 법은 ${y}년까지 효력을 가진다.`]];
test('3 [하]: 부칙 개정 지시는 가리키는 부칙 조·문구만 그 몫 — 다르면 오류, 다른 행은 대조', () => {
  const T = (y) => tb([['제3조(목적) 가를 한다.'], ['제3조(목적) 나를 한다.']], ADD, Y(y));
  const ok = check(['제3조 중 “가”를 “나”로 한다.', ADD_LINE], T(2027));
  // 대조해서 맞으면 일치(전체검토2 6번 — 전에는 “대조하지 않음”·“해석하지 못한 개정 지시” 경고가 남았음)
  assert.deepEqual([ok.summary.errors, ok.summary.warnings, ok.opStatus[1].status], [0, 0, 'ok']);
  assert.ok(!ok.opStatus[1].notes.some((n) => /대조·영향 판단을 하지 않음/.test(n)));
  // N08: 대비표는 2028년 — 전에는 부칙 머리 아래 변경을 모두 넘겨 오류 0
  const n08 = check(['제3조 중 “가”를 “나”로 한다.', ADD_LINE], T(2028));
  assert.equal(n08.summary.errors, 1);
  assert.equal(n08.summary.warnings, 0);
  assert.match(n08.issues[0].title, /^\[부칙 <법률 제12345호, 2024\. 1\. 1\.>\] 제2조: 부칙 개정 지시를 적용한 결과가 대비표 개정안과 다릅니다/);
  assert.equal(n08.opStatus[1].status, 'error');
  // N11: 부칙 머리 뒤에 놓인 다른 조(지시가 가리키지 않음)는 넘기지 않음
  const n11 = check([ADD_LINE], tb(ADD, Y(2027), [['제7조(벌칙) 100만원'], ['제7조(벌칙) 500만원']]));
  assert.deepEqual(titles(n11).filter((t) => t.startsWith('error')), ['error: 대비표에만 있는 변경입니다 — 개정문에 대응 지시가 없습니다 / [부칙 <법률 제12345호, 2024. 1. 1.>] 제7조 문구 변경']);
  // 문구 개정이 아닌 부칙 지시(“부칙 제2조를 다음과 같이 한다.”)는 전처럼 그 조를 대조하지 않음
  assert.equal(check(['법률 제12345호 공연법 일부개정법률 부칙 제2조를 다음과 같이 한다.', '제2조(유효기간) 이 법은 2028년까지 효력을 가진다.'], tb(ADD, Y(2028))).summary.errors, 0);
});

/* ── 4 제명 개정·지침형 ───────────────────────── */
test('4 [하]: 제명 개정만 있는 의안만 조문형으로 다시 읽음 — 조 없는 지침에 제명 개정이 섞이면 지침형 그대로', () => {
  assert.equal(renameOnly(parseAmendment(['제명 “공연법”을 “공연예술법”으로 한다.'])), true);
  // G1: 지침 제명 + “Ⅱ. 1. 중 …” — 전에는 조문형으로 읽어 “제1호·제2호 문구 변경” 거짓 오류 2건
  assert.equal(renameOnly(parseAmendment(['제명 “○○ 업무처리지침”을 “○○ 업무처리 지침”으로 한다.', 'Ⅱ. 1. 중 “30일”을 “60일”로 한다.'])), false);
  assert.equal(renameOnly(parseAmendment([])), false); // G2: 개정문 없음 — 지침형 그대로
  assert.equal(renameOnly(parseAmendment(['제명 “공연법”을 “공연예술법”으로 하고, 제1조 중 “공연법”을 “공연예술법”으로 한다.'])), false); // 대비표에 조가 있으므로 원래 조문형
});

/* ── 5 호만 있던 조에 항 신설 ─────────────────── */
test('5 [하]: 호만 있고 항이 없던 조에 항 신설 — 호가 ① 아래로 내려간 것은 이동으로 짝지음(거짓 오류 없음)', () => {
  const T = (h2) => tb([['제3조(사업) 다음 각 호의 사업을 한다.', '  1. 가', '  2. 나', '<신  설>'], ['제3조(사업) ① 다음 각 호의 사업을 한다.', '  1. 가', `  2. ${h2}`, '  ② 나는 다.']]);
  const n19 = check(HANG1, T('나'));
  assert.deepEqual([n19.summary.errors, n19.summary.opsOk], [0, 2]); // 전에는 “대비표에만 있는 변경” 3건
  // 내려간 호의 글이 몰래 바뀌면 오류
  const bad = check(HANG1, T('다'));
  assert.equal(bad.summary.errors, 1);
  assert.match(bad.issues[0].title, /대비표 제3조제1항제2호의 글이 현행 제3조제2호와 다릅니다/);
});

/* ── 6 개정문 연결어 ───────────────────────────── */
test('6 [하]: 세 절 이상 잇는 개정문은 “하고”·“하며”를 번갈아(관보 관행), 둘이면 “하고” — 자체 대조 일치', () => {
  const st = structureOrdinance({ name: '대전광역시 시험 조례', org: '대전광역시', effective: '2024-06-28', mst: '0', articles: [
    { jo: 3, joSub: 0, title: '사용의 시기', text: '제3조(사용의 시기) 시설의 사용시기는 교육운영에 지장이 없는 범위에서 개방한다.' },
  ] });
  const make = (edits) => { const ap = applyEdits(st, validateEdits(st, edits).ok); const lines = buildAmendment(st.name, ap); return { lines, check: selfCheck(lines, buildCompareRows(ap)).check }; };
  const three = make([{ type: 'replace', target: '제3조', find: '개방한다', replace: '개방할 수 있다' }, { type: 'insert', target: '제3조제2항', text: '원장은 사용 시기를 공고하여야 한다.' }]);
  // 제1항으로 한 다음에 새 자리로 가리킨다 — 길라잡이 365쪽 가)(2) 예시 문장(정답지 b-11)
  assert.equal(three.lines[1], '제3조 제목 외의 부분을 제1항으로 하고, 같은 조 제1항(종전의 제목 외의 부분) 중 “개방한다”를 “개방할 수 있다”로 하며, 같은 조에 제2항을 다음과 같이 신설한다.');
  assert.deepEqual([three.check.summary.errors, three.check.summary.opsOk], [0, 3]);
  const two = make([{ type: 'insert', target: '제3조제2항', text: '원장은 사용 시기를 공고하여야 한다.' }]);
  assert.equal(two.lines[1], '제3조 제목 외의 부분을 제1항으로 하고, 같은 조에 제2항을 다음과 같이 신설한다.');
  // 별표 개정문도 같은 규칙
  const E = (row, find, replace) => ({ row, find, replace, times: 1 });
  assert.deepEqual(buildAnnexAmendment([{ label: '별표 1', edits: [E('대강당', '2만원', '3만원'), E('소강당', '1만원', '2만원'), E('세미나실', '5천원', '')] }]),
    ['별표 1의 대강당란 중 “2만원”을 “3만원”으로 하고, 같은 표의 소강당란 중 “1만원”을 “2만원”으로 하며, 같은 표의 세미나실란 중 “5천원”을 삭제한다.']);
});

test('3 [하]: 조를 읽지 못한 부칙 지시(“부칙 중 …”)는 전처럼 그 부칙 행을 대조하지 않음', () => {
  const c = check(['부칙 중 “2025년”을 “2028년”으로 한다.'], tb([['제3조(목적) 가를 한다.'], ['제3조(목적) 가를 한다.']], [['부칙'], ['부칙']], [['이 조례는 2025년까지 효력을 가진다.'], ['이 조례는 2027년까지 효력을 가진다.']]));
  assert.deepEqual([c.summary.mode, c.summary.errors, c.summary.changes], ['article', 0, 1]);
});
