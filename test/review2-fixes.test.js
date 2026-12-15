// 2026. 10. 17. 전체 검토 2(f855b73 — ② 조례 고치기·③ 조례 만들기·부처 의안 대조기) 지적 — 재현 입력을 그대로 고정
//   과태료 한도 38문장은 test/fine-won-table.test.js 표(Y01~Y38)에, 여기는 그 밖의 것
//   1 과태료 한도 안전망   2 전각 꺾쇠 연혁 꼬리표   3 호만 있던 조에 항 신설(관행 꼴 대비표)
//   4 개정문 범위·같은 호, 대비표 대시(가운데 지우기·낫표), 부칙 경과조치·적용례 절차, 부칙 개정 지시 대조 뒤 경고
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { checkEnactment, fineWon } = await import('../src/enact/check.js');
const { stripHistoryTags } = await import('../src/bill/text.js');
const { parseAmendment } = await import('../src/bill/amend-text.js');
const { parseCompareTables } = await import('../src/bill/compare-table.js');
const { verifyBill } = await import('../src/bill/verify.js');
const { getOrdinance } = await import('../src/law/api.js');
const { structureOrdinance, renderStructure } = await import('../src/ordinance/structure.js');
const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
const { buildAmendment, buildCompareRows, selfCheck, dashDiff } = await import('../src/ordinance/render.js');
const { procedureFor } = await import('../src/procedure/index.js');

const tb = (...rows) => [{ rows: [[['현      행'], ['개   정   안']], ...rows] }];
const check = (lines, tables) => verifyBill(parseAmendment(lines), parseCompareTables(tables));
const sts = new Map();
const ord = async (mst) => { if (!sts.has(mst)) sts.set(mst, structureOrdinance(await getOrdinance(mst))); return sts.get(mst); };
const make = async (mst, edits) => {
  const st = await ord(mst);
  const v = validateEdits(st, edits);
  assert.deepEqual(v.errors.map((e) => e.message), []);
  const ap = applyEdits(st, v.ok);
  const lines = buildAmendment(st.name, ap);
  const rows = buildCompareRows(ap);
  return { lines, rows, check: selfCheck(lines, rows).check };
};

/* ── 1 과태료 한도 안전망 ─────────────────────── */
test('1 [중]: 제정 점검 — 과태료 조문에서 한도를 못 읽었거나 1천만원 이하로 읽었는데 1천만원 넘는 금액이 있으면 “확인 필요” 경고', async () => {
  const refs = { laws: [], similar: [] };
  const run = async (title, text) => {
    const draft = { title: '대전광역시 시험 조례', articles: [{ jo: 1, title: '목적', text: '이 조례는 시험을 목적으로 한다.', basis: [] }, { jo: 2, title, text, basis: [] }] };
    return (await checkEnactment(draft, refs, { verifyCitations: false })).issues.filter((x) => x.article === `제2조(${title})`);
  };
  // 목적어 꼴은 이제 한도로 읽음 → 오류
  for (const t of ['시장은 제5조를 위반한 자에게 과태료를 2천만원 이하에서 부과한다.', '과태료를 1천500만원까지 부과할 수 있다.', '과태료는 위반한 자의 연간 매출액이 5천만원 미만인 경우에는 100만원, 5천만원 이상인 경우에는 2천만원으로 한다.']) {
    const is = await run('과태료', t);
    assert.ok(is.some((x) => x.level === 'error' && /1천만원 이하여야/.test(x.title)), t);
  }
  // 아직 못 읽는 꼴(“과태료는 별표의 금액”·다른 금액 명사 등)에 1천만원 넘는 금액이 있으면 확인 경고 — 오류는 아님
  //   (과태료와 무관한 금액 — “사업비 3천만원 이하의 사업” 등은 이제 안전망에서 뺀다: test/review2-followup.test.js)
  const miss = await run('과태료', '제1조를 위반한 자에게 3천만원 상당의 과태료를 부과한다.');
  assert.ok(!miss.some((x) => x.level === 'error'));
  assert.ok(miss.some((x) => x.level === 'warn' && x.title === '과태료 한도를 확실히 읽지 못했습니다 — 조문에 1천만원을 넘는 금액(3천만원)이 있어 지방자치법 제34조 한도를 확인하세요'), JSON.stringify(miss));
  // 조 제목만 과태료여도 본다(본문에 “과태료” 낱말 없음)
  const titleOnly = await run('과태료', '제1조를 위반한 자에게 부과하는 금액은 2천만원으로 한다.');
  assert.ok(titleOnly.some((x) => x.level === 'error' && /1천만원 이하여야/.test(x.title)), JSON.stringify(titleOnly));
  //   한도를 못 읽어도(“다음의 금액” — 다른 금액으로 읽힘) 1천만원 넘는 금액이 있으면 확인 경고
  const titleMiss = await run('과태료', '제1조를 위반한 자에게는 다음의 금액을 부과한다. 금액은 2천만원으로 한다.');
  assert.deepEqual(titleMiss.map((x) => x.level + ' ' + x.title.slice(0, 20)), ['warn 과태료 한도를 확실히 읽지 못했습니다']);
  // 1천만원 넘는 금액이 없으면 전처럼 일반 확인
  const plain = await run('과태료', '제1조를 위반한 자에게는 50만원 이하의 과태료를 부과한다.');
  assert.deepEqual(plain.map((x) => x.level + ' ' + x.title.slice(0, 6)), ['warn 과태료 — ']);
  // 한글 숫자 금액도 읽음
  assert.equal(fineWon('제20조(과태료) 시장은 제5조를 위반한 자에게 일천오백만원 이하의 과태료를 부과한다.'), 15_000_000);
  assert.equal(fineWon('제20조(과태료) 위반한 자에게는 오십만 원 이하의 과태료를 부과한다.'), 500_000);
});

/* ── 2 전각 꺾쇠 연혁 꼬리표 ─────────────────── */
test('2 [중]: 연혁 꼬리표 — 전각 꺾쇠(＜…>·＜…＞·<…＞)도 지움, 반각 날짜만 꼬리표는 전처럼 둠', async () => {
  assert.equal(stripHistoryTags('…출석하게 하여야 한다.＜개정 2005.5.10., 2006.12.29., 2018.12.28.>'), '…출석하게 하여야 한다.');
  assert.equal(stripHistoryTags('공고하여야 한다. ＜신설 2005.5.10＞'), '공고하여야 한다.');
  assert.equal(stripHistoryTags('징수한다. ＜개정 2009. 10. 9 조례 제3800호＞'), '징수한다.');
  assert.equal(stripHistoryTags('1. 삭제＜2005.5.10＞'), '1. 삭제');
  assert.equal(stripHistoryTags('1. 삭제<2005.5.10＞'), '1. 삭제');
  assert.equal(stripHistoryTags('정한다.＜개정 2000.8.10., 2016.12.30.〉'), '정한다.'); // 「대전광역시보조례」 제2조
  assert.equal(stripHistoryTags('설치한다.〈개정 2004.4.14., 2015.12.31.〉'), '설치한다.'); // 「대전광역시 도시개발 조례」
  assert.equal(stripHistoryTags('한다. <개정 2020. 3. 24.>'), '한다.');
  assert.equal(stripHistoryTags('한다. <2020.3.24>'), '한다. <2020.3.24>'); // 반각 날짜만은 전과 같음
  assert.equal(stripHistoryTags('＜별표＞를 따른다.'), '＜별표＞를 따른다.'); // 숫자 없는 꺾쇠는 그대로
  // 「대전광역시 조례ㆍ규칙심의회 운영 규칙」 제8조제1항 — AI에 보내는 현행 조문 글에 꼬리표가 남지 않음
  const st = await ord('2165905');
  const r = renderStructure(st);
  assert.ok(!/[＜＞]/.test(r), r.match(/.{0,40}[＜＞].{0,40}/)?.[0]);
  // 예시 조례(대전광역시인재개발원 시설사용료 징수조례)의 AI 요청 글은 그대로 — 전각 꼬리표가 없음
  assert.ok(!/[＜＞]/.test(JSON.stringify(await getOrdinance('1943299'))));
});

/* ── 3 호만 있던 조에 항 신설 ─────────────────── */
test('3 [중]: 호만 있던 조에 항 신설 — 대비표 관행 꼴(① 대시 + 호 “(현행과 같음)”·“(현행 제1호 및 제2호와 같음)”)도 짝지음', () => {
  const L = ['제6조를 제1항으로 하고, 같은 조에 제2항을 다음과 같이 신설한다.', '  ② 나는 다.'];
  const O = ['제6조(사업) 시장은 다음 각 호의 사업을 한다.', '  1. 가 사업', '  2. 나 사업', '<신  설>'];
  for (const n of [
    ['제6조(사업) ① ------------------.', '  1. (현행과 같음)', '  2. (현행과 같음)', '  ② 나는 다.'],
    ['제6조(사업) ① ------------------.', '  1. ∼ 2. (현행 제1호 및 제2호와 같음)', '  ② 나는 다.'],
    ['제6조(사업) ① 시장은 다음 각 호의 사업을 한다.', '  1. 가 사업', '  2. 나 사업', '  ② 나는 다.'],
  ]) {
    const c = check(L, tb([O, n]));
    assert.deepEqual([c.summary.errors, c.summary.opsOk], [0, 2], JSON.stringify(c.issues));
  }
  // 내려간 호의 글이 몰래 바뀌면 오류
  const bad = check(L, tb([O, ['제6조(사업) ① ------------------.', '  1. 다 사업', '  2. (현행과 같음)', '  ② 나는 다.']]));
  assert.equal(bad.summary.errors, 1);
  assert.match(bad.issues[0].title, /대비표 제6조제1항제1호의 글이 현행 제6조제1호와 다릅니다/);
  // ① 대시 줄에 현행에 없는 글자가 있으면 오류
  const bad2 = check(L, tb([O, ['제6조(사업) ① 도지사---------.', '  1. (현행과 같음)', '  2. (현행과 같음)', '  ② 나는 다.']]));
  assert.ok(bad2.summary.errors >= 1);
  // 범위가 다른 번호를 가리키면(현행 제2호 및 제3호) 짝짓지 않음
  const bad3 = check(L, tb([O, ['제6조(사업) ① ------------------.', '  1. ∼ 2. (현행 제2호 및 제3호와 같음)', '  ② 나는 다.']]));
  assert.ok(bad3.summary.errors >= 1);
});

/* ── 4 개정문·대비표·절차·부칙 대조 ───────────── */
test('4 [하]: 개정문 — 연속 삭제는 “부터 …까지를 각각 삭제”, 둘·번호 빔은 “및”, 신설 셋 이상은 범위, 같은 호 안의 목은 “같은 호 나목”', async () => {
  const r1 = await make('2000971', [{ type: 'delete', target: '제5조제1항제2호' }, { type: 'delete', target: '제5조제1항제3호' }, { type: 'delete', target: '제5조제1항제4호' }]);
  assert.equal(r1.lines[1], '제5조제1항제2호부터 제4호까지를 각각 삭제한다.');
  assert.equal(r1.check.summary.errors, 0);
  const r2 = await make('2000971', [{ type: 'delete', target: '제7조제2항' }, { type: 'delete', target: '제7조제3항' }]);
  assert.equal(r2.lines[1], '제7조제2항 및 제3항을 각각 삭제한다.');
  const r3 = await make('2000971', [{ type: 'delete', target: '제5조제1항제2호' }, { type: 'delete', target: '제5조제1항제4호' }]);
  assert.equal(r3.lines[1], '제5조제1항제2호 및 제4호를 각각 삭제한다.');
  const r4 = await make('2000971', [{ type: 'insert', target: '제8조제2항', text: '가를 한다.' }, { type: 'insert', target: '제8조제3항', text: '나를 한다.' }, { type: 'insert', target: '제8조제4항', text: '다를 한다.' }]);
  assert.equal(r4.lines[1], '제8조 제목 외의 부분을 제1항으로 하고, 같은 조에 제2항부터 제4항까지를 각각 다음과 같이 신설한다.');
  // 제5조의2의 끝 호는 “그 밖에 …”라 그 뒤에는 넣지 않는다 — 끝 호가 정의인 제2조로
  const r5 = await make('2000971', [{ type: 'insert', target: '제2조제4호', text: '“가”란 가를 말한다.' }, { type: 'insert', target: '제2조제5호', text: '“나”란 나를 말한다.' }, { type: 'insert', target: '제2조제6호', text: '“다”란 다를 말한다.' }]);
  assert.equal(r5.lines[1], '제2조에 제4호부터 제6호까지를 각각 다음과 같이 신설한다.');
  // 둘이면 전처럼 “및”
  const r6 = await make('2000971', [{ type: 'insert', target: '제8조제2항', text: '가를 한다.' }, { type: 'insert', target: '제8조제3항', text: '나를 한다.' }]);
  assert.equal(r6.lines[1], '제8조 제목 외의 부분을 제1항으로 하고, 같은 조에 제2항 및 제3항을 각각 다음과 같이 신설한다.');
  const r7 = await make('2166025', [{ type: 'replace', target: '제2조제2호', find: '법인ㆍ단체', replace: '법인ㆍ단체ㆍ조합' }, { type: 'delete', target: '제2조제2호나목' }, { type: 'insert', target: '제2조제2호라목', text: '사회적경제 지원기관' }]);
  assert.equal(r7.lines[1], '제2조제2호 각 목 외의 부분 중 “법인ㆍ단체”를 “법인ㆍ단체ㆍ조합”으로 하고, 같은 호 나목을 삭제하며, 같은 호에 라목을 다음과 같이 신설한다.');
  for (const r of [r2, r3, r4, r5, r6, r7]) assert.equal(r.check.summary.errors, 0, r.lines.join('\n'));
});

test('4 [하]: 대비표 대시 — 어절 가운데 글자만 지운 바꾸기는 뒤 어절을 대시로, 낫표는 짝을 지켜 드러냄', async () => {
  const r = await make('2000971', [{ type: 'replace', target: '제6조', find: '외국인주민지원자문위원회', replace: '외국인주민자문위원회' }]);
  assert.ok(r.rows[0][1][0].includes('-외국인주민자문위원회(이하---'), r.rows[0][1][0]);
  assert.ok(!r.rows[0][1][0].includes('“위원회”라'));
  // 끝 글자를 지운 것은 전처럼 앞뒤 어절을 드러냄
  assert.equal(dashDiff('「승강기시설 안전관리법」', '「승강기 안전관리법」'), '「승강기 안전관리법」');
  // 낫표 짝
  assert.equal(dashDiff('「사회적기업 육성법」 제2조제1호에 따른 사회적기업(이하 “사회적기업”이라 한다)', '「사회적기업 육성법」에 따른 사회적기업'), '「사회적기업 육성법」에 --------사회적기업');
  assert.equal(dashDiff('「도로법」 제2조에 따른 도로', '「도로법」에 따른 도로'), '「도로법」에 ---------');
  const r2 = await make('2166025', [{ type: 'rewrite', target: '제2조제3호가목', text: '「사회적기업 육성법」에 따른 사회적기업' }, { type: 'rewrite', target: '제2조제3호나목', text: '「협동조합 기본법」에 따른 협동조합' }, { type: 'rewrite', target: '제2조제3호다목', text: '마을기업' }]);
  const cell = r2.rows.flatMap((x) => x[1]).join('\n');
  assert.ok(cell.includes('가. 「사회적기업 육성법」에 --------사회적기업') && cell.includes('나. 「협동조합 기본법」에 --------협동조합'), cell);
  assert.equal(r2.check.summary.errors, 0);
});

test('4 [하]: 절차 — 부칙 경과조치(“… 과태료는 종전의 규정에 따른다”)·적용례(“… 사용허가를 신청하는 경우부터 적용한다”)만으로 제재·부패유발 단계를 붙이지 않음', () => {
  const base = procedureFor({ kind: '조례', text: '제3조 중 “가”를 “나”로 한다.' }).steps.map((s) => s.id);
  const fine = procedureFor({ kind: '조례', text: '제3조 중 “가”를 “나”로 한다.', addenda: '이 조례 시행 전의 위반행위에 대한 과태료는 종전의 규정에 따른다.' }).steps.map((s) => s.id);
  assert.deepEqual(fine, base);
  const perm = procedureFor({ kind: '조례', text: '제3조 중 “가”를 “나”로 한다.', addenda: '제5조의 개정규정은 이 조례 시행 이후 사용허가를 신청하는 경우부터 적용한다.' }).steps.map((s) => s.id);
  assert.deepEqual(perm, base);
  // 본문의 허가·부칙이 새로 정한 과태료는 그대로
  assert.ok(procedureFor({ kind: '조례', text: '사용하려는 자는 시장의 허가를 받아야 한다.' }).steps.some((s) => s.id === 'corruption'));
  assert.ok(procedureFor({ kind: '조례', text: '1년', addenda: '제2조를 위반한 자에게는 100만원 이하의 과태료를 부과한다.' }).steps.some((s) => s.id === 'fine'));
});

test('4 [하]: 부처 의안 — 부칙 개정 지시를 대비표와 대조했으면 “대조하지 않음”·“해석하지 못한 개정 지시” 경고를 남기지 않음', () => {
  const LINE = '법률 제111호 공연법 일부개정법률 부칙 제2조 중 “2025년”을 “2027년”으로 한다.';
  const T = (y) => tb([['부칙 <법률 제111호, 2024. 1. 1.>'], ['부칙 <법률 제111호, 2024. 1. 1.>']], [['제2조(경과조치) 2025년까지 한다.'], [`제2조(경과조치) ${y}년---------.`]]);
  const ok = check([LINE], T(2027));
  assert.deepEqual([ok.summary.errors, ok.summary.warnings, ok.opStatus[0].status], [0, 0, 'ok']);
  assert.deepEqual(ok.opStatus[0].notes, ['부칙 개정 지시 — 대비표 [부칙 <법률 제111호, 2024. 1. 1.>] 제2조와 문구 일치']);
  const bad = check([LINE], T(2026));
  assert.deepEqual([bad.summary.errors, bad.summary.warnings, bad.opStatus[0].status], [1, 0, 'error']);
  assert.ok(!bad.opStatus[0].notes.some((n) => /대조·영향 판단을 하지 않음/.test(n)));
  // 대조하지 못한 꼴(부칙 조 전부개정)은 전처럼 직접 확인 경고
  const other = check(['법률 제111호 공연법 일부개정법률 부칙 제2조를 다음과 같이 한다.', '제2조(유효기간) 이 법은 2028년까지 효력을 가진다.'], T(2028));
  assert.ok(other.issues.some((x) => x.level === 'warn' && x.title === '해석하지 못한 개정 지시가 있습니다'));
  assert.equal(other.opStatus[0].status, 'warn');
});
