/**
 * 분법된 법을 인용한 곳의 '바꿀 이름' (2026. 12. 1. 다른 지역 표본 SH04·SH08·JH09)
 *  · 조례 문장의 낱말을 새 법령들의 이름·조문과 맞대어, 인용한 내용이 간 법령이 하나로 뚜렷하면 그 법령을 바꿀 이름으로
 *  · 뚜렷하지 않으면 후보를 모두 보이고 고르게 한다
 *  · ‘고쳐야 함’ 등급은 그대로 둔다
 * 가짜 법령만 쓴다(법제처·AI 호출 없음).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickSplitLaw, keywordsOf, nameWordsOf, shareLine, orNamesRo } from '../src/checkup/split-pick.js';
import { ISSUE, pickSplitTargets, splitFor } from '../src/checkup/index.js';
import { planFixes, cautionOf } from '../src/checkup/fix.js';
import { checkupItems, state } from '../src/report/checkup-items.js';
import { issueBucket } from '../src/checkup/bucket.js';

const art = (title, text) => ({ jo: 1, joSub: 0, label: '제1조', title, text });
// 가짜 법: 「가나 평가 및 공시에 관한 법률」이 「가나 공시법」과 「가나 평가사법」으로 나뉨 (SH08 꼴)
const GONGSI = { name: '가나 공시법', articles: [art('공시가격의 공시', '공시가격은 매년 공시한다.\n감정평가법인등에 의뢰할 수 있다.')] };
const PYEONGGA = { name: '가나 평가사법', articles: [art('평가 절차', '감정평가의 절차와 방법은 대통령령으로 정한다.')] };
// 가짜 법: 「다라 임대법」이 「다라 민간임대법」과 「다라 공공주택법」으로 나뉨 (SH04 꼴) — 민간임대법 조문이 공공주택법을 끌어와 쓴다
const MINGAN = { name: '다라 민간임대법', articles: [
  art('용적률 완화', '1. 임대사업자는 임대주택을 건설하여 공급하여야 한다. 이 경우 주택의 공급가격은 「다라 공공주택법」 제50조의3제1항에 따른 공공건설임대주택의 분양전환가격 산정기준에서 정하는 건축비로 하고, 부속토지는 기부채납한 것으로 본다.'),
  art('임대의무기간', '임대사업자는 임대주택을 매각할 수 있다.'),
] };
const GONGGONG = { name: '다라 공공주택법', articles: [art('우선 분양전환', '공공건설임대주택을 분양전환하는 경우 분양전환 가격 이하로 매각할 수 있다.')] };

test('분법 고르기: 조례 문장 낱말이 한 법령 이름에만 있으면 그 법령 (SH08 꼴)', () => {
  const r = pickSplitLaw({ sentence: '② 감정평가 절차와 방법은 「가나 평가 및 공시에 관한 법률」 및 관련규정에 따른다.', laws: [{ ...GONGSI, name: '가나 공시에 관한 법률' }, { ...PYEONGGA, name: '가나 감정평가 및 감정평가사에 관한 법률' }] });
  assert.equal(r.pick, '가나 감정평가 및 감정평가사에 관한 법률');
  assert.equal(r.by, 'name');
  // 낫표 안 옛 이름의 낱말은 쓰지 않는다 — 옛 이름에 두 낱말이 다 있으니
  assert.ok(!keywordsOf('「가나 평가 및 공시에 관한 법률」에 따른다').flat().includes('공시'));
  // “감정평가”의 “가”를 조사로 떼어 버리지 않는다
  assert.ok(keywordsOf('감정평가 절차').some((g) => g.includes('감정평가')));
  assert.deepEqual(nameWordsOf('지방공무원 임용령'), ['지방공무원', '임용']);
});

test('분법 고르기: 조문 맞대기 — 다른 후보를 끌어와 쓴 대목은 그 후보 몫 (SH04 꼴)', () => {
  const sentence = '3. 매매가격은 「다라 임대법」 제16조제3항에 따라 임대주택의 매각 시 적용하는 공공건설임대주택 분양전환가격의 산정기준에서 정하는 건축비로 한다.';
  const r = pickSplitLaw({ sentence, laws: [MINGAN, GONGGONG] });
  assert.equal(r.pick, '다라 공공주택법');
  assert.equal(r.by, 'body');
  assert.deepEqual(r.candidates, ['다라 공공주택법', '다라 민간임대법']);
  // 민간임대법 조문이 「다라 공공주택법」을 끌어와 쓴 대목은 공공주택법 몫으로 센다
  const parts = shareLine(MINGAN.articles[0].text, '다라 민간임대법', ['다라 민간임대법', '다라 공공주택법']);
  assert.match(parts.get('다라 공공주택법'), /분양전환가격 산정기준/);
  assert.doesNotMatch(parts.get('다라 민간임대법'), /분양전환가격/);
});

test('분법 고르기: 뚜렷하지 않으면 고르지 않고 후보를 모두', () => {
  const r = pickSplitLaw({ sentence: '그 밖의 사항은 「다라 임대법」에 따른다.', laws: [MINGAN, GONGGONG] });
  assert.equal(r.pick, null);
  assert.deepEqual([...r.candidates].sort(), ['다라 공공주택법', '다라 민간임대법']);
  // 본문을 못 읽은 후보가 있어도 멈추지 않는다
  assert.equal(pickSplitLaw({ sentence: '임대주택을 매각한다.', laws: [{ name: '가' }, { name: '나' }] }).pick, null);
  assert.equal(orNamesRo(['가 법', '나 법률']), '「가 법」 또는 「나 법률」로');
  assert.equal(orNamesRo(['가 법', '나 규정', '다 임용령']), '「가 법」, 「나 규정」 또는 「다 임용령」으로');
});

test('분법 고르기: 없는 시행령이 여러 대통령령으로 나뉜 것 (JH09 꼴, 실제 목록)', () => {
  const sp = splitFor('지방공무원법 시행령');
  assert.equal(sp.continued, null);
  assert.ok(sp.also.includes('지방공무원 임용령'));
  const laws = sp.also.map((name) => ({ name, articles: [art('총칙', '이 영은 공무원에 관한 사항을 정한다.')] }));
  const r = pickSplitLaw({ sentence: '제11조(수험자격) 공무원 임용을 위한 각종 시험의 응시연령, 학력, 경력 등 수험자격에 관한 사항은 「지방공무원법」, 같은 법 시행령 및 그 밖의 관계 법령에서 정하는 바에 따른다.', laws });
  assert.equal(r.pick, '지방공무원 임용령');
  // 실제 목록에 넣은 분법 (2026. 12. 1.)
  assert.deepEqual(splitFor('임대주택법').also, ['공공주택 특별법']);
  assert.deepEqual(splitFor('부동산 가격공시 및 감정평가에 관한 법률').also, ['감정평가 및 감정평가사에 관한 법률']);
});

const ORD = { name: '시험시 주택 조례', mst: '901', link: 'https://example.invalid/o', kind: '조례' };
const OLD = '다라 임대법';
const renamedIssue = (extra = {}) => ({ type: 'renamed', ...ISSUE.renamed, law: OLD, current: '다라 민간임대법', link: 'https://example.invalid/l', ordinance: ORD, article: { label: '제7조', title: '매입' },
  context: '3. 매매가격은 「다라 임대법」 제16조제3항에 따라 임대주택의 매각 시 적용하는 공공건설임대주택 분양전환가격의 산정기준에서 정하는 건축비로 한다.', locs: ['제16조제3항'], locTitles: [],
  split: { continued: '다라 민간임대법', also: ['다라 공공주택법'], date: '2015. 12. 29.', basis: '' }, ...extra });

test('분법 이슈: 등급은 그대로, 바꿀 이름만 고른 법령으로 — 옛 법 조문(지난 판)도 낱말로 쓴다', async () => {
  const x = renamedIssue();
  const before = { level: x.level, bucket: issueBucket(x.level) };
  const asked = [];
  await pickSplitTargets([x], {
    load: async (n) => ({ [MINGAN.name]: MINGAN, [GONGGONG.name]: GONGGONG })[n],
    past: async (n) => { asked.push(n); return [{ mst: '1', name: n }]; },
    loadPast: async () => ({ articles: [{ jo: 16, joSub: 0, title: '분양전환', text: '③ 공공건설임대주택의 분양전환가격 산정기준은 국토교통부령으로 정한다.' }] }),
  });
  assert.deepEqual(asked, [OLD]);
  assert.equal(x.split.pick, '다라 공공주택법');
  assert.deepEqual({ level: x.level, bucket: issueBucket(x.level) }, before);
  const [item] = checkupItems({ issues: [x] });
  assert.equal(item.lv, '고쳐야 함');
  assert.deepEqual(item.basis.find((b) => b[0] === '바꿀 이름'), ['바꿀 이름', '「다라 공공주택법」']);
  assert.ok(item.basis.some((b) => b[0] === '이름을 이어받은 법' && b[1].startsWith('「다라 민간임대법」')));
  assert.match(item.todo, /인용한 내용은 「다라 공공주택법」으로 갔습니다/);
  assert.doesNotMatch(item.todo, /지금 이름으로 바꾸세요/);
  assert.match(state(x), /다라 공공주택법/);
  // 정비안: 이름을 이어받은 법으로 이름만 바꾸면 틀린 법을 가리키므로 자동에서 뺀다
  const plan = planFixes([x]);
  assert.equal(plan.groups.length, 0);
  assert.equal(plan.manual.length, 1);
});

test('분법 이슈: 못 고르면 후보를 모두 — “「A」 또는 「B」로 나뉘었습니다”', async () => {
  const x = renamedIssue({ context: '임대주택에 관한 사항은 「다라 임대법」에 따른다.', locs: [] });
  await pickSplitTargets([x], { load: async () => { throw new Error('막음'); } });
  assert.equal(x.split.pick, null);
  const [item] = checkupItems({ issues: [x] });
  assert.equal(item.lv, '고쳐야 함');
  assert.match(item.todo, /^「다라 민간임대법」 또는 「다라 공공주택법」으로 나뉘었습니다 — 인용한 내용에 맞는 쪽을 고르세요/);
  assert.deepEqual(item.basis.find((b) => b[0] === '바꿀 이름'), ['바꿀 이름', '「다라 민간임대법」 또는 「다라 공공주택법」']);
  // 정비안은 지금처럼 확인 필요(분법)로 두되, 후보를 모두 적는다
  const plan = planFixes([x]);
  assert.equal(plan.groups.length, 1);
  const c = cautionOf({ kind: 'renamed', from: OLD, to: '다라 민간임대법', issues: [x] }, []);
  assert.equal(c.tag, '분법');
  assert.match(c.text, /「다라 민간임대법」 또는 「다라 공공주택법」으로 나뉘었습니다 — 인용한 내용에 맞는 쪽을 고르세요/);
});

test('분법 이슈: 없는 시행령 — 닮은 이름 대신 나뉜 법령에서 고른 것을 바꿀 이름으로 (JH09 꼴)', async () => {
  const x = { type: 'notFound', ...ISSUE.notFound, law: '지방공무원법 시행령', ordinance: ORD, article: { label: '제11조', title: '수험자격' },
    context: '공무원 임용을 위한 각종 시험의 응시연령, 학력, 경력 등 수험자격에 관한 사항은 「지방공무원법」, 같은 법 시행령 및 그 밖의 관계 법령에서 정하는 바에 따른다.',
    similar: [{ name: '지방공무원 교육훈련법 시행령', score: 0.8 }], split: splitFor('지방공무원법 시행령') };
  await pickSplitTargets([x], { load: async () => null });
  assert.equal(x.split.pick, '지방공무원 임용령');
  const [item] = checkupItems({ issues: [x] });
  assert.equal(item.lv, '고쳐야 함');
  assert.ok(!item.basis.some((b) => b[0] === '닮은 이름'), '닮은 이름(교육훈련법 시행령)은 내지 않는다');
  assert.deepEqual(item.basis.find((b) => b[0] === '바꿀 이름'), ['바꿀 이름', '「지방공무원 임용령」']);
  assert.match(item.todo, /「지방공무원 임용령」으로 갔습니다\. 그 이름으로 고치세요/);
  // 정비안은 닮은 이름으로 자동 정정하지 않는다
  assert.equal(planFixes([x]).groups.length, 0);
});

test('분법 이슈: 삭제된 조문 인용은 그 조가 빠진 법을 고르지 않는다 — 옮겨 간 법을 보인다', async () => {
  const keep = { name: '마바 산림법', articles: [art('산불 예방', '산불 예방을 위하여 산불 감시를 한다.')] };
  const moved = { name: '마바 재난법', articles: [art('총칙', '이 법은 재난에 관한 사항을 정한다.')] };
  const x = { type: 'deletedArticle', ...ISSUE.deletedArticle, law: '마바 산림법', current: '마바 산림법', where: '제30조', ordinance: ORD, article: { label: '제4조', title: '산불' },
    context: '시장은 「마바 산림법」 제30조에 따라 산불 예방과 산불 감시를 한다.', split: { continued: '마바 산림법', also: ['마바 재난법'], date: '2026. 2. 1.', basis: '' } };
  await pickSplitTargets([x], { load: async (n) => (n === keep.name ? keep : moved) });
  assert.equal(x.split.pick, null);
  const [item] = checkupItems({ issues: [x] });
  assert.match(item.todo, /「마바 재난법」부터 보세요/);
  // 받침 있는 이름: “「…시행령」이라는”
  const y = { type: 'notFound', ...ISSUE.notFound, law: '가나법 시행령', ordinance: ORD, article: { label: '제1조', title: '' }, context: '…', split: { continued: null, also: ['가나 임용령', '가나 보수규정'], date: '', pick: null, candidates: ['가나 임용령', '가나 보수규정'] } };
  assert.match(checkupItems({ issues: [y] })[0].prob, /「가나법 시행령」이라는 법령은 없습니다/);
});
