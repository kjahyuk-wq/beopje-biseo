// 의견조회 개정문 문형 — 오류 찾기·검증(940c078) “묶음 1” 재현 입력을 그대로 고정:
// “A” 및 “B”를 각각 “C” 및 “D”로(2번·E1), 제8조(종전의 제7조)제1항 중(8번), 제명·부칙 개정(3번), 장·절 제목·신설·삭제(E3·E2),
// 지시처럼 생긴 줄을 말없이 버리지 않음(안전망)
// 영향 조회는 법제처 저장본으로 하므로 LAW_OFFLINE을 api.js보다 먼저 정한다
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { parseAmendment, describeOp } = await import('../src/bill/amend-text.js');
const { selfCheck } = await import('../src/ordinance/render.js');
const { billChanges } = await import('../src/impact/assess.js');
const { findImpact } = await import('../src/impact/index.js');
const { resolveHome } = await import('../src/home.js');
const { locKey } = await import('../src/bill/location.js');

const L0 = '공연법 일부를 다음과 같이 개정한다.';
const r = (o, n) => [[o], [n]];
const ops = (lines) => parseAmendment(lines).ops.map(describeOp);
const check = (lines, rows) => selfCheck([L0, ...lines], rows).check;

test('2번: “A” 및 “B”를 각각 “C” 및 “D”로 — 두 쌍으로 읽고 대비표와 맞음', () => {
  const lines = ['제11조제1항 중 “재해대처계획” 및 “세운다”를 각각 “재해예방계획” 및 “수립한다”로 한다.'];
  assert.deepEqual(ops(lines), ['제11조제1항: “재해대처계획” → “재해예방계획”, “세운다” → “수립한다”']);
  const c = check(lines, [r('제11조(계획) ① 시장은 재해대처계획을 세운다.', '제11조(계획) ① 시장은 재해예방계획을 수립한다.')]);
  assert.equal(c.summary.errors, 0);
  assert.equal(c.summary.warnings, 0);
});

test('2번: 셋 이상 — “A”, “B” 및 “C”를 각각 “D”, “E” 및 “F”로, 각각 삭제', () => {
  assert.deepEqual(ops(['제3조제1항 중 “A”, “B” 및 “C”를 각각 “D”, “E” 및 “F”로 한다.']), ['제3조제1항: “A” → “D”, “B” → “E”, “C” → “F”']);
  assert.deepEqual(ops(['제3조 중 “가” 및 “나”를 각각 삭제한다.']), ['제3조: “가” 삭제, “나” 삭제']);
  // 앞뒤 쌍이 섞여도 그대로
  assert.deepEqual(ops(['제3조 중 “A”를 “B”로, “C” 및 “D”를 각각 “E” 및 “F”로 한다.']), ['제3조: “A” → “B”, “C” → “E”, “D” → “F”']);
  // 수가 맞지 않으면 말없이 버리지 않고 해석 실패
  assert.deepEqual(ops(['제3조 중 “가”를 각각 “라” 및 “마”로 한다.']), ['해석 실패: 바꿀 문구(1개)와 새 문구(2개)의 수가 맞지 않음']);
});

test('E1: “시장” 및 “군수”를 각각 “시장ㆍ군수”로 — 두 말 모두 같은 새 말로, 한꺼번에 바꿔 대조', () => {
  const lines = ['제3조 중 “시장” 및 “군수”를 각각 “시장ㆍ군수”로 한다.'];
  assert.deepEqual(ops(lines), ['제3조: “시장” → “시장ㆍ군수”, “군수” → “시장ㆍ군수”']);
  // 앞 쌍이 넣은 “시장ㆍ군수”의 “군수”를 뒤 쌍이 다시 바꾸지 않는다
  const c = check(lines, [r('제3조(의견) 시장 의견과 군수 의견을 듣는다.', '제3조(의견) 시장ㆍ군수 의견과 시장ㆍ군수 의견을 듣는다.')]);
  assert.equal(c.summary.errors, 0);
  assert.equal(c.summary.warnings, 0);
});

test('8번: 제8조(종전의 제7조)제1항 중 … — 옮긴 자리의 문구 개정으로 읽고, 영향 판단은 옛 번호로', () => {
  for (const lines of [
    ['제7조를 제8조로 하고, 제8조(종전의 제7조)제1항 중 “A”를 “B”로 한다.'],
    ['제7조를 제8조로 한다.', '제8조(종전의 제7조)제1항 중 “A”를 “B”로 한다.'],
  ]) {
    const a = parseAmendment(lines);
    assert.deepEqual(a.ops.map(describeOp), ['제7조 → 제8조 (번호 이동)', '제8조제1항: “A” → “B”']);
    const ch = billChanges(a.ops);
    assert.deepEqual(ch.map((c) => `${c.kind} ${locKey(c.loc)}`), ['move 제7조', 'amend 제7조제1항']);
  }
  assert.deepEqual(ops(['제7조를 제8조로 하고, 같은 조(종전의 제7조) 중 “A”를 “B”로 한다.']), ['제7조 → 제8조 (번호 이동)', '제8조: “A” → “B”']);
});

test('3번: 제명 개정을 지시로 읽음(대조 대상 아님) — 앞뒤 지시와 한 줄에 있어도', () => {
  const lines = ['제명 “공연법”을 “공연예술법”으로 한다.', '제2조 중 “A”를 “B”로 한다.'];
  assert.deepEqual(ops(lines), ['제명: “공연법” → “공연예술법” (법령 이름이 바뀜 — 인용한 조례 모두 정비 대상)', '제2조: “A” → “B”']);
  const c = check(lines, [r('제2조(정의) A다', '제2조(정의) B다')]);
  assert.equal(c.summary.errors, 0);
  assert.equal(c.opStatus[0].status, 'unverifiable');
  assert.deepEqual(ops(['제2조 중 “A”를 “B”로 하고, 제명 “공연법”을 “공연예술법”으로 한다.']), ['제2조: “A” → “B”', '제명: “공연법” → “공연예술법” (법령 이름이 바뀜 — 인용한 조례 모두 정비 대상)']);
  assert.equal(parseAmendment(lines).instructions.filter((i) => i.orphan).length, 0);
});

test('3번: 제명이 바뀌면 그 법을 인용한 조례는 모두 높음(저장본 공연법 인용 조례)', async () => {
  const home = resolveHome('대전광역시');
  const base = await findImpact({ bill: { lawName: '공연법' }, amend: parseAmendment(['제11조제1항 중 “A”를 “B”로 한다.']), table: { rows: [] } }, { home });
  const ren = await findImpact({ bill: { lawName: '공연법' }, amend: parseAmendment(['제명 “공연법”을 “공연예술법”으로 한다.']), table: { rows: [] } }, { home });
  assert.ok(ren.ordinances.length > 0);
  assert.equal(ren.ordinances.length, base.ordinances.length);
  assert.ok(ren.ordinances.every((o) => o.level === 'high'));
  for (const o of ren.ordinances) for (const c of o.citations) {
    assert.equal(c.level, 'high');
    assert.equal(c.reasons[0], '인용한 법령의 제명이 바뀜: 「공연법」 → 「공연예술법」 — 조례 인용 문구 정정 필요');
    assert.ok(!c.reasons.some((x) => /이번 개정과 무관/.test(x)));
  }
});

test('3번: 부칙 개정 지시는 앞 지시의 본문으로 삼키지 않고 경고로 드러냄', () => {
  for (const ab of ['부칙 제2조 중 “2025년”을 “2026년”으로 한다.', '법률 제12345호 공연법 일부개정법률 부칙 제2조 중 “2025년”을 “2026년”으로 한다.']) {
    const a = parseAmendment(['제3조 중 “A”를 “B”로 한다.', ab]);
    assert.deepEqual(a.ops.map((o) => o.type), ['replace', 'unknown']);
    assert.equal(a.ops[0].strayBody, undefined);
    assert.equal(a.ops[1].text, ab);
    assert.equal(describeOp(a.ops[1]), '해석 실패: 부칙 개정 지시 — 부칙은 대조·영향 판단을 하지 않음(직접 확인 필요)');
  }
  // 신설 본문 뒤에 와도 본문에 섞이지 않는다
  const lines = ['제20조를 다음과 같이 신설한다.', '제20조(지원) 가', '부칙 제2조 중 “2025년”을 “2026년”으로 한다.'];
  const a = parseAmendment(lines);
  assert.deepEqual(a.ops[0].body, ['제20조(지원) 가']);
  const c = check(lines, [r('<신  설>', '제20조(지원) 가')]);
  assert.equal(c.summary.errors, 0);
  assert.deepEqual(c.issues.map((x) => `${x.level} ${x.title} ${x.detail}`), ['warn 해석하지 못한 개정 지시가 있습니다 부칙 제2조 중 “2025년”을 “2026년”으로 한다.']);
});

test('E3: 장·절 제목 개정을 지시로 읽음 — 버리지 않음, 조문 대조 대상 아님', () => {
  const lines = ['제2장의 제목 “공연장”을 “공연장 등”으로 한다.', '제5조 중 “A”를 “B”로 한다.'];
  const a = parseAmendment(lines);
  assert.deepEqual(a.ops.map(describeOp), ['제2장의 제목: “공연장” → “공연장 등” (장·절 제목 — 조문 대조 안 함)', '제5조: “A” → “B”']);
  assert.equal(a.instructions.filter((i) => i.orphan).length, 0);
  assert.equal(check(lines, [r('제5조(정의) A다', '제5조(정의) B다')]).summary.errors, 0);
  assert.deepEqual(ops(['제2장제1절의 제목 중 “공연”을 “공연예술”로 한다.']), ['제2장제1절의 제목: “공연” → “공연예술” (장·절 제목 — 조문 대조 안 함)']);
});

test('E2: 장·절 신설·삭제 — 괄호 안 조들을 신설·삭제 지시로(장 머리 줄은 조 본문에 넣지 않음)', () => {
  const ins = ['제10조 중 “A”를 “B”로 한다.', '제3장의2(제20조의2부터 제20조의3까지)를 다음과 같이 신설한다.', '제3장의2 소규모공연', '제20조의2(지원) ① 가', '제20조의3(위탁) 나'];
  const a = parseAmendment(ins);
  assert.deepEqual(a.ops.map(describeOp), ['제10조: “A” → “B”', '제20조의2 신설', '제20조의3 신설']);
  assert.equal(a.ops[0].strayBody, undefined);
  assert.deepEqual(a.ops[1].body, ['제20조의2(지원) ① 가']);
  assert.deepEqual(a.ops[2].body, ['제20조의3(위탁) 나']);
  const lines = ['제3장 다음에 제3장의2(제20조의2 및 제20조의3)를 다음과 같이 신설한다.', '제3장의2 소규모공연', '제20조의2(지원) 시장은 지원한다.', '제20조의3(위탁) 시장은 위탁한다.'];
  const c = check(lines, [r('<신  설>', '제20조의2(지원) 시장은 지원한다.'), r('<신  설>', '제20조의3(위탁) 시장은 위탁한다.')]);
  assert.equal(c.summary.errors, 0);
  assert.equal(c.summary.opsOk, 2);
  const del = parseAmendment(['제4조 중 “A”를 “B”로 한다.', '제2장제3절(제15조 및 제16조)을 삭제한다.']);
  assert.deepEqual(del.ops.map(describeOp), ['제4조: “A” → “B”', '제15조 삭제', '제16조 삭제']);
  assert.equal(del.ops[0].strayBody, undefined);
  assert.deepEqual(billChanges(del.ops).map((x) => `${x.kind} ${locKey(x.loc)}`), ['amend 제4조', 'delete 제15조', 'delete 제16조']);
  // 괄호(든 조)가 없으면 해석 실패로 드러냄 — 앞 신설 본문에 섞이지 않음
  const np = parseAmendment(['제2조를 다음과 같이 신설한다.', '제2조(정의) A다', '제3장의2를 다음과 같이 신설한다.']);
  assert.deepEqual(np.ops.map(describeOp), ['제2조 신설', '해석 실패: 장·절 단위 지시를 읽지 못함']);
  assert.deepEqual(np.ops[0].body, ['제2조(정의) A다']);
});

test('안전망: 어느 지시에도 붙지 못하거나 떠돌이 본문이 될 줄이 지시처럼 생겼으면 경고', () => {
  const a = parseAmendment(['제2조 중 “A”를 “B”로 한다.', '같은 법 시행령 제3조를 삭제한다.', '○○를 다음과 같이 신설한다.']);
  assert.deepEqual(a.ops.map((o) => o.type), ['replace', 'unknown', 'unknown']);
  assert.equal(a.ops[0].strayBody, undefined);
  assert.equal(a.ops[1].why, '지시처럼 보이나 읽지 못한 줄');
  // 지시보다 앞에 온 줄도
  const b = parseAmendment(['공연장을 공연시설로 한다.', '제2조 중 “A”를 “B”로 한다.']);
  assert.deepEqual(b.ops.map((o) => o.type), ['unknown', 'replace']);
  assert.equal(b.instructions.filter((i) => i.orphan).length, 0);
  const c = check(['제2조 중 “A”를 “B”로 한다.', '같은 법 시행령 제3조를 삭제한다.'], [r('제2조(정의) A다', '제2조(정의) B다')]);
  assert.equal(c.summary.errors, 0);
  assert.deepEqual(c.issues.map((x) => `${x.level} ${x.detail}`), ['warn 같은 법 시행령 제3조를 삭제한다.']);
  // 지시처럼 생기지 않은 떠돌이 줄은 전과 같이 본문으로 둔다 / 신설 본문 안의 “…로 한다.” 문장은 그대로 본문
  assert.deepEqual(parseAmendment(['제2조 중 “A”를 “B”로 한다.', '(참고 글)']).ops[0].strayBody, ['(참고 글)']);
  assert.deepEqual(parseAmendment(['제5조제2항을 다음과 같이 한다.', '② 위원장은 위원 중에서 시장이 지명하는 사람으로 한다.']).ops[0].body, ['② 위원장은 위원 중에서 시장이 지명하는 사람으로 한다.']);
});
