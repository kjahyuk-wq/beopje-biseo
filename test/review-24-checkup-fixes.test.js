// 24차 독립 검토 ② 건강검진 반영 — 재현 입력을 그대로 고정
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { structureOrdinance } = await import('../src/ordinance/structure.js');
const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
const { buildAmendment, buildCompareRows, selfCheck } = await import('../src/ordinance/render.js');
const { isLocalName, isCouncilName, titleFits } = await import('../src/checkup/index.js');
const { fixFor, planFixes, lawKind, droppedWordUsed } = await import('../src/checkup/fix.js');
const { loadTerms } = await import('../src/checkup/terms.js');

const amend = (articles, edits) => {
  const st = structureOrdinance({ name: '시험 조례', articles });
  const { ok } = validateEdits(st, edits);
  const applied = applyEdits(st, ok);
  const lines = buildAmendment(st.name, applied);
  return { ok, lines, check: selfCheck(lines, buildCompareRows(applied)).check };
};

test('C20: 여러 조에서 같은 글자를 같은 글자로 바꾸면 “각각”으로 한 문장 — 자체 대조도 맞다', () => {
  const OLD = '「신에너지 및 재생에너지 개발ㆍ이용ㆍ보급 촉진법」', NEW = '「재생에너지 개발ㆍ이용ㆍ보급 촉진법」';
  const arts = [
    { jo: 4, text: `제4조(정의) 이 조례에서 사용하는 용어의 뜻은 다음과 같다.1. “에너지”란 연료ㆍ열 및 전기를 말한다.2. “재생에너지”란 ${OLD} 제2조에 따른 것을 말한다.` },
    { jo: 7, text: `제7조(보급) 시장은 ${OLD}에 따른 보급사업을 지원한다.` },
    { jo: 9, text: `제9조(위원회) ① 위원회를 둔다. ② 위원회는 ${OLD}에 따른 사항을 심의한다.` },
  ];
  const r = amend(arts, [
    { type: 'replace', target: '제4조제2호', find: OLD, replace: NEW },
    { type: 'replace', target: '제7조', find: OLD, replace: NEW },
    { type: 'replace', target: '제9조제2항', find: OLD, replace: NEW },
  ]);
  assert.equal(r.ok.length, 3);
  assert.equal(r.lines.length, 2);
  assert.match(r.lines[1], /^제4조제2호, 제7조 및 제9조제2항 중 “「신에너지 [^”]+」”을 각각 “「재생에너지 [^”]+」”으로 한다\.$/);
  assert.equal(r.check.summary.opsOk, r.check.summary.ops);
  assert.equal(r.check.issues.filter((x) => x.level === 'error').length, 0);
});

test('C20: 다른 글자로 바꾸는 조 사이에 끼면 묶지 않는다 (개정문 순서는 조 순서)', () => {
  const r = amend([
    { jo: 1, text: '제1조(목적) 이 조례는 「가법」에 따른다.' },
    { jo: 2, text: '제2조(정의) 이 조례는 「나법」에 따른다.' },
    { jo: 3, text: '제3조(위원회) 이 조례는 「가법」에 따른다.' },
  ], [
    { type: 'replace', target: '제1조', find: '「가법」', replace: '「다법」' },
    { type: 'replace', target: '제2조', find: '「나법」', replace: '「라법」' },
    { type: 'replace', target: '제3조', find: '「가법」', replace: '「다법」' },
  ]);
  assert.equal(r.lines.length, 4);
  assert.equal(r.check.summary.opsOk, r.check.summary.ops);
});

test('C17: 띄어 쓰지 않은 옛 기관명 자치법규 이름도 자치법규로', () => {
  assert.equal(isLocalName('광주광역시동구재무회계규칙'), true);
  assert.equal(isLocalName('대전광역시 재무회계규칙'), true);
  assert.equal(isLocalName('건축물의 설비기준 등에 관한 규칙'), false);
  assert.equal(isLocalName('광주광역시동구재무회계 시행규칙'), false);
});

test('C3: 의회 자치법규 판별 — “노사민정협의회”는 의회가 아니다', () => {
  assert.equal(isCouncilName('공주시의회 각종위원회 실비변상 조례'), true);
  assert.equal(isCouncilName('공주시 각종위원회 실비변상 조례'), false);
  assert.equal(isCouncilName('대전광역시 노사민정협의회 조례'), false);
});

test('C4: 법령 종류가 바뀌는 자동 오기 정정은 하지 않는다 — 종류 맞대기', () => {
  assert.equal(lawKind('공유재산 및 물품 관리법 시향령'), lawKind('공유재산 및 물품 관리법 시행령'));
  assert.notEqual(lawKind('공유재산 및 물품 관리법 시행령'), lawKind('공유재산 및 물품 관리법'));
});

test('C8: 옛 이름에만 있던 낱말을 조례가 쓰면 이름만 바꾸지 않는다', () => {
  assert.equal(droppedWordUsed('신에너지 및 재생에너지 개발ㆍ이용ㆍ보급 촉진법', '재생에너지 개발ㆍ이용ㆍ보급 촉진법', '“신에너지”란 수소에너지를 말한다'), true);
  assert.equal(droppedWordUsed('공용차량 관리 규정', '공무용 차량 관리 규정', '「공용차량 관리 규정」에 따라 관리한다'), false);
});

test('C7·K2: 호·가지조가 다 있는 “제N조의M호”는 자동으로 고치지 않고, 고칠 때는 그 조 안에서만', () => {
  const issue = { type: 'joHo', typo: { from: '제31조의4호', to: '제31조제4호' }, article: { label: '제8조' } };
  assert.deepEqual(fixFor(issue), { from: '제31조의4호', to: '제31조제4호', kind: 'joHo', labels: ['제8조'] });
  assert.equal(fixFor({ ...issue, typo: { ...issue.typo, ambiguous: true } }), null);
  // 같은 자치법규에서 조를 모르는 것과 합치면 조 제한을 풀어 모두 고친다
  const ord = { mst: '1', name: '시험 조례' };
  const { groups } = planFixes([{ ...issue, ordinance: ord }, { type: 'joHo', typo: issue.typo, ordinance: ord }]);
  assert.equal(groups[0].fixes[0].labels, undefined);
});

test('C5: 조 제목이 인용 문맥과 맞는지', () => {
  assert.equal(titleFits('국가 전용수도', '시장은 「수도법」 제51조에 따른 원인자부담금을 부과한다'), false);
  assert.equal(titleFits('원인자부담금', '시장은 「수도법」 제71조에 따른 원인자부담금을 부과한다'), true);
});

test('C14·K5: 용어 목록 — 창업보육은 거르고 빈 낱말은 뺀다', () => {
  const { terms } = loadTerms();
  const care = terms.find((t) => t.old?.includes('보육시설'));
  assert.deepEqual(care.notNear, ['창업', '입주']);
  assert.ok(terms.every((t) => !Array.isArray(t.old) || t.old.every((w) => w.trim())));
});
