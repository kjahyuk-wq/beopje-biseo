// 입안 기준 1차 반영 (2026. 12. 15.) — 법제처 자치법규 입안 길라잡이·알기 쉬운 법령 정비기준·법제업무편람
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deletionAsReplace, buildAmendment, buildCompareRows, selfCheck } from '../src/ordinance/render.js';
import { plainText, fixPlainWords } from '../src/ordinance/plain-words.js';
import { pickLines } from '../src/notice/related.js';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { validateEdits, applyEdits } from '../src/ordinance/edits.js';

test('글자 지우기는 앞(없으면 뒤) 낱말을 붙여 바꾸기로 — 길라잡이 360쪽', () => {
  assert.deepEqual(deletionAsReplace('서울특별시ㆍ부산광역시ㆍ광주광역시에 둔다', 'ㆍ부산광역시'), ['서울특별시ㆍ부산광역시', '서울특별시', 1]);
  assert.deepEqual(deletionAsReplace('위원장 및 부위원장을 둔다', ' 및 부위원장'), ['위원장 및 부위원장', '위원장', 1]);
  assert.deepEqual(deletionAsReplace('시장은 매년 계획을 세운다', '매년 '), ['매년 계획을', '계획을', 1]);
  assert.deepEqual(deletionAsReplace('결과를 즉시 통보한다', '즉시'), ['결과를 즉시', '결과를', 1]);
  // 곳마다 앞뒤 낱말이 달라 한 꼴로 못 묶으면 그대로 삭제 문형(놓침 없이)
  assert.deepEqual(deletionAsReplace('가 즉시 나 즉시', '즉시', 2), ['즉시', '', 2]);
});

test('옛말 투 — 인용 뒤 “에 의하여”, 조·항·호 사이 “내지”만 고치고 나머지는 확인 — 정비기준 72쪽', () => {
  assert.equal(plainText('제1호 내지 제3호의 사항').text, '제1호부터 제3호까지의 사항');
  assert.equal(plainText('제5조의 규정에 의하여 둔다').text, '제5조에 따라 둔다');
  assert.equal(plainText('규칙으로 정하는 바에 의한 수수료').text, '규칙으로 정하는 바에 따른 수수료');
  const r = plainText('사고에 의한 손해');
  assert.equal(r.text, '사고에 의한 손해');
  assert.deepEqual(r.left, ['사고에 의한 손해']);
  // 찾을 글(현행)은 그대로, 새 글만
  const f = fixPlainWords([{ type: 'replace', find: '제3조에 따른', replace: '제3조에 의한' }]);
  assert.equal(f.edits[0].find, '제3조에 따른');
  assert.equal(f.edits[0].replace, '제3조에 따른');
});

test('관계법령 — 싣지 않은 항은 “(생 략)”으로 자리를 남긴다 — 법제업무편람 160~161쪽', () => {
  assert.deepEqual(pickLines('제7조(휴가)\n① 가\n② 나\n1. 호\n③ 다\n④ 라\n⑤ 마', [2, 5]), ['제7조(휴가) ① (생 략)', '  ② 나', '  1. 호', '  ③ ~ ④ (생 략)', '  ⑤ 마']);
  assert.deepEqual(pickLines('제7조(휴가)\n① 가\n② 나\n③ 다', [1]), ['제7조(휴가) ① 가', '  ② ~ ③ (생 략)']);
});

test('조만 적은 지시가 딸린 항 한 곳에만 맞으면 그 항으로 — 제1항만 남은 조도 “제○조제1항”(길라잡이 359쪽)', () => {
  const s = structureOrdinance({ name: '시험 조례', articles: [{ jo: 5, joSub: 0, title: '위원회', text: '제5조(위원회) ① 시장은 위원회를 둔다.\n② 삭제 <2020. 1. 1.>' }] });
  const v = validateEdits(s, [{ type: 'replace', target: '제5조', find: '위원회를', replace: '심의회를' }]);
  assert.equal(v.ok.length, 1);
  assert.equal(buildAmendment(s.name, applyEdits(s, v.ok))[1], '제5조제1항 중 “위원회”를 “심의회”로 한다.');
  // 두 곳 이상이면 곳마다 나눈 지시로 받아 모두 고친다 — “제6조의 위원회를”은 그 조의 모든 항을 뜻한다(우리 판단, 2026. 12. 15. 정답지 a-18). 전에는 거부
  const s2 = structureOrdinance({ name: '시험 조례', articles: [{ jo: 6, joSub: 0, title: '회의', text: '제6조(회의) ① 위원회를 연다.\n② 위원회를 닫는다.' }] });
  const v2 = validateEdits(s2, [{ type: 'replace', target: '제6조', find: '위원회를', replace: '심의회를' }]);
  assert.deepEqual([v2.errors.length, v2.ok.map((e) => e.key), v2.ok.map((e) => e.retargetedFrom), v2.ok[0].splitInto], [0, ['제6조제1항', '제6조제2항'], ['제6조', '제6조'], 2]);
  assert.equal(buildAmendment(s2.name, applyEdits(s2, v2.ok))[1], '제6조제1항 및 제2항 중 “위원회”를 각각 “심의회”로 한다.');
});

// 2026. 12. 15. 문형 엔진 보강(정답지 1차 실패 원인) — 정답지에 없는 갈래만 여기서 본다
test('조 고쳐 쓰기의 제목 — 따로 준 제목 지시 > rewrite.title > 새 글 앞머리의 괄호 제목 > 현행 제목(전반검토3 Antigravity 12)', () => {
  const s = structureOrdinance({ name: '시험 조례', articles: [{ jo: 3, joSub: 0, title: '사용', text: '제3조(사용) 시설은 개방한다.' }] });
  const line = (edits) => buildAmendment(s.name, applyEdits(s, validateEdits(s, edits).ok))[2];
  assert.equal(line([{ type: 'rewrite', target: '제3조', text: '제3조(사용의 시기) 시설은 원장이 정하는 때에 개방한다.' }]), '제3조(사용의 시기) 시설은 원장이 정하는 때에 개방한다.');
  assert.equal(line([{ type: 'rewrite', target: '제3조', title: '가', text: '제3조(나) 시설은 원장이 정하는 때에 개방한다.' }]), '제3조(가) 시설은 원장이 정하는 때에 개방한다.');
  assert.equal(line([{ type: 'rewrite', target: '제3조', title: '가', text: '제3조(나) 시설은 원장이 정하는 때에 개방한다.' }, { type: 'title', target: '제3조', replace: '다' }]), '제3조(다) 시설은 원장이 정하는 때에 개방한다.');
  assert.equal(line([{ type: 'rewrite', target: '제3조', text: '시설은 원장이 정하는 때에 개방한다.' }]), '제3조(사용) 시설은 원장이 정하는 때에 개방한다.');
});

test('조를 다시 써 준 지시도 작은 개정이면 그 문형으로 — 가운데 항 둘 내림, 끝에 항 신설, 제목과 후단 삭제(길라잡이 367ㆍ369ㆍ371쪽, 알아보는 것은 우리 판단)', () => {
  const s = structureOrdinance({ name: '시험 조례', articles: [{ jo: 4, joSub: 0, title: '위원회', text: '제4조(위원회) ① 시장은 위원회를 둔다.\n② 위원은 다음 각 호의 사람으로 한다.\n1. 공무원\n2. 전문가\n③ 위원의 임기는 2년으로 한다. 이 경우 연임할 수 있다.' }] });
  const H = ['① 시장은 위원회를 둔다.', '② 위원은 다음 각 호의 사람으로 한다.\n1. 공무원\n2. 전문가', '③ 위원의 임기는 2년으로 한다. 이 경우 연임할 수 있다.'];
  const make = (edits) => { const ap = applyEdits(s, validateEdits(s, edits).ok); const lines = buildAmendment(s.name, ap), rows = buildCompareRows(ap); return { lines, rows, sum: selfCheck(lines, rows).check.summary }; };
  const mid = make([{ type: 'rewrite', target: '제4조', text: [H[0], '② 위원회는 10명 이내로 구성한다.', H[1].replace('②', '③'), H[2].replace('③', '④')].join('\n') }]);
  assert.deepEqual(mid.lines.slice(1), ['제4조제2항 및 제3항을 각각 제3항 및 제4항으로 하고, 같은 조에 제2항을 다음과 같이 신설한다.', '  ② 위원회는 10명 이내로 구성한다.']);
  assert.ok(mid.rows.some((r) => /^  ③ \(현행 제2항과 같음\)$/.test(r[1][0])));
  assert.deepEqual([mid.sum.errors, mid.sum.opsOk, mid.sum.ops], [0, 3, 3]);
  const end = make([{ type: 'rewrite', target: '제4조', text: [...H, '④ 그 밖의 사항은 규칙으로 정한다.'].join('\n') }]);
  assert.deepEqual(end.lines.slice(1), ['제4조에 제4항을 다음과 같이 신설한다.', '  ④ 그 밖의 사항은 규칙으로 정한다.']);
  const tail = make([{ type: 'rewrite', target: '제4조', title: '위원회 등', text: [H[0], H[1], '③ 위원의 임기는 2년으로 한다.'].join('\n') }]);
  assert.deepEqual(tail.lines.slice(1), ['제4조의 제목 “(위원회)”를 “(위원회 등)”으로 하고, 같은 조 제3항 후단을 삭제한다.']);
  assert.equal(tail.sum.errors, 0);
  // 글이 바뀐 항이 있으면 전처럼 조 전부개정
  assert.equal(make([{ type: 'rewrite', target: '제4조', text: ['① 시장은 심의회를 둔다.', H[1], H[2]].join('\n') }]).lines[1], '제4조를 다음과 같이 한다.');
});

test('거부 문구의 조사는 받침에 맞게 — “제7조는”, “‘교육생’이”(은(는)ㆍ이(가) 없음), 조만 가리킨 신설에 제목이 있으면 쓰는 법을 알려 준다', () => {
  const s = structureOrdinance({ name: '시험 조례', articles: [{ jo: 7, joSub: 0, title: '회의', text: '제7조(회의) 위원회를 연다.' }] });
  const msg = (e) => validateEdits(s, [e]).errors[0].message;
  assert.equal(msg({ type: 'replace', target: '제7조', find: '교육생', replace: '훈련생' }), '제7조에 “교육생”이 없습니다');
  assert.match(msg({ type: 'insert', target: '제7조', title: '새 조', text: '가' }), /^제7조는 이미 있습니다 — .*제7조제2항.*제7조의2/);
  assert.equal(msg({ type: 'replace', target: '제9조', find: '가', replace: '나' }), '제9조가 현행 조례에 없습니다');
  for (const e of [{ type: 'delete', target: '제8조' }, { type: 'insert', target: '제7조제3항', text: '가' }, { type: 'insert', target: '제7조의1', title: '가', text: '가' }]) assert.doesNotMatch(msg(e), /은\(는\)|이\(가\)|을\(를\)/);
});

test('관계법령 — 제목을 대괄호로 적은 조(변리사법 제6조의12), 제목 앞을 띄운 조(국가정보자료관리규정 제3조)도 인용한 항만 싣는다', () => {
  assert.deepEqual(pickLines('제6조의12[특허법인(유한)의 설립]\n① 가\n② 나\n③ 다', [2]), ['제6조의12[특허법인(유한)의 설립] ① (생 략)', '  ② 나', '  ③ (생 략)']);
  assert.deepEqual(pickLines('제3조 (협의회)\n①가\n②나', [1]), ['제3조 (협의회) ①가', '  ② (생 략)']);
});
