// 2026. 12. 11. 정비안(fix.js·bulk.js) 교차 검수(코덱스·앤티그래비티·클로드) — 재현 예를 시험으로. 실제 법제처는 부르지 않는다
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { fixFor, planFixes, editsFor, droppedWordUsed, pastEdition } = await import('../src/checkup/fix.js');
const { bulkDoc } = await import('../src/checkup/bulk.js');

const ord = { mst: '9', name: '시험 조례' };
const unit = (key, jo, text) => ({ key, text, loc: { jo, joSub: 0 } });

test('조·호 표기: 같은 글자를 법마다 다르게 고쳐야 하면 둘 다 사람 몫', () => {
  const a = { type: 'joHo', law: '가법', typo: { from: '제2조의4호', to: '제2조제4호' }, article: { label: '제3조' }, ordinance: ord };
  const b = { type: 'joHo', law: '나법', typo: { from: '제2조의4호', to: '제2조의4' }, article: { label: '제5조' }, ordinance: ord };
  const { groups, manual } = planFixes([a, b]);
  assert.equal(groups.length, 0);
  assert.equal(manual.length, 2);
  // 같은 글자를 같게 고치면 합친다
  assert.equal(planFixes([a, { ...b, typo: a.typo }]).groups[0].fixes.length, 1);
});

test('조·호 표기: 낱말 일부(“…호선”)나 더 긴 번호(“…호의2”)가 같은 항에 있으면 고치지 않음', () => {
  const f = { kind: 'joHo', from: '제2조의4호', to: '제2조제4호', labels: ['제3조'] };
  assert.equal(editsFor({ units: [unit('제3조', 3, '「가법」 제2조의4호선 구간')] }, [f]).edits.length, 0);
  assert.equal(editsFor({ units: [unit('제3조', 3, '「가법」 제2조의4호 및 제2조의4호의2')] }, [f]).edits.length, 0);
  assert.equal(editsFor({ units: [unit('제3조', 3, '「가법」 제2조의4호에 따른')] }, [f]).edits.length, 1);
});

test('제명 변경: 과거 판 인용(종전의, 법률 제○호)은 그대로 두고 알림', () => {
  const f = { kind: 'renamed', from: '옛법', to: '새법' };
  const st = { units: [unit('제10조', 10, '종전의 「옛법」에 따라 지정된 시설은 「옛법」에 따른 시설로 본다'), unit('제11조', 11, '「옛법」(법률 제6852호) 부칙에 따라')] };
  const { edits, used } = editsFor(st, [f]);
  assert.equal(edits.length, 1);
  assert.equal(edits[0].target, '제10조');
  assert.deepEqual(used[0].kept, ['제10조', '제11조']);
  assert.ok(pastEdition('구 「옛법」', { index: 2, 0: '「옛법」' }));
});

test('제명 변경: 조사 뒤에 는·고가 붙은 꼴도 받침에 맞춤', () => {
  const { edits } = editsFor({ units: [unit('제2조', 2, '「가나다법」으로는 정할 수 없고')] }, [{ kind: 'renamed', from: '가나다법', to: '가나다법률' }]);
  assert.deepEqual([edits[0].find, edits[0].replace], ['「가나다법」으로', '「가나다법률」로']);
  const r = editsFor({ units: [unit('제2조', 2, '「가나 규칙」이라고 한다')] }, [{ kind: 'local', from: '가나 규칙', to: '가나 조례' }]).edits[0];
  assert.deepEqual([r.find, r.replace], ['「가나 규칙」이라', '「가나 조례」라']);
});

test('가운뎃점 모양: ·와 ㆍ가 달라도 뺀 낱말(신에너지)을 알아보고, ․만 다른 이름은 고칠 것 없음', () => {
  assert.equal(droppedWordUsed('신에너지 및 재생에너지 개발·이용·보급 촉진법', '재생에너지 개발ㆍ이용ㆍ보급 촉진법', '신에너지 설비를 설치하는'), true);
  assert.equal(fixFor({ type: 'renamed', law: '가․나 법', current: '가·나 법' }), null);
  // ・(U+30FB)로 적힌 이름도 찾는다
  assert.equal(editsFor({ units: [unit('제2조', 2, '「가나・다라법」에 따른')] }, [{ kind: 'renamed', from: '가나ㆍ다라법', to: '마바법' }]).edits.length, 1);
});

test('닮은 이름 정정: 기관 이름이 빠지는 고침도 사람 몫', () => {
  assert.equal(fixFor({ type: 'adminNotFound', law: '경찰 정보통신 보안업무 규칙', similar: [{ name: '정보통신 보안업무 규칙', score: 0.9 }] }), null);
});

test('별표 인용은 사람 몫, 막힌 법령의 낫표 누락은 고치고 약칭은 막음', () => {
  const blockedLaw = { type: 'renamed', law: '옛법', current: '새법', wholeRevision: true, locs: ['제3조'], ordinance: ord };
  const annex = { type: 'renamed', law: '다른옛법', current: '다른새법', fromAnnex: true, ordinance: ord };
  const bracket = { type: 'bracket', law: '옛법', unclosed: { find: '「옛법 제3조', replace: '「옛법」 제3조' }, ordinance: ord };
  const abbrev = { type: 'abbrev', law: '새법약칭', current: '새법', ordinance: ord };
  const { groups, manual } = planFixes([blockedLaw, annex, bracket, abbrev]);
  assert.deepEqual(groups[0].fixes.map((f) => f.kind), ['bracket']);
  assert.deepEqual(manual.map((x) => x.type).sort(), ['abbrev', 'renamed', 'renamed']);
});

test('일괄개정안: 조·호 정정은 따옴표·제 이름으로, 자치법규만 고치면 “자치법규의 명칭”', () => {
  const r = (fixKind, from, to) => ({ ordinance: { name: '시험 조례' }, kind: '조례', units: ['제3조'], from, to, fixKind, note: '' });
  const d = JSON.stringify(bulkDoc([r('joHo', '제2조의4호', '제2조제4호')], '조례', { org: '대전광역시' }));
  assert.match(d, /“제2조의4호”/);
  assert.match(d, /인용 조문의 표기를 바로잡/);
  assert.doesNotMatch(d, /오기를 바로잡/);
  const l = JSON.stringify(bulkDoc([r('localRenamed', '가 조례', '나 조례')], '조례', { org: '대전광역시' }));
  assert.match(l, /인용하는 자치법규의 명칭/);
});
