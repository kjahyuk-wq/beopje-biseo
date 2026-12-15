// 전반검토3 중·하 항목(1묶음) — 2026. 12. 15.
import test from 'node:test';
import assert from 'node:assert/strict';

test('초안 검사: 별표 쪽을 부칙으로 읽지 않는다(Codex 14)', async () => {
  const { draftFromBlocks } = await import('../src/enact/inspect.js');
  const d = draftFromBlocks(['대전광역시 시험 조례안', '제1조(목적) 이 조례는 목적을 정한다.', '제2조(표지판) 시장은 별표의 표지판을 설치한다.', '부 칙', '이 조례는 공포한 날부터 시행한다.', '[별표]', '(제목)(제2조 관련)', '(내용을 채우세요)'].map((text) => ({ type: 'para', text })));
  assert.deepEqual(d.addenda, ['이 조례는 공포한 날부터 시행한다.']);
});

test('의견 마감일: 의견 제출에 바로 붙은 기한을 고른다(Codex 12)', async () => {
  const { deadlineIn } = await import('../src/law/notices.js');
  assert.equal(deadlineIn('의견 제출 안내. 설명회 신청은 2026. 12. 18.까지, 의견서는 2026. 12. 31.까지 제출', '2026-12-10'), '2026-12-31');
  assert.equal(deadlineIn('입법예고 기간 2026. 12. 10. ~ 12. 31. 의견제출은 2027. 1. 4.까지', '2026-12-10'), '2027-01-04');
  assert.equal(deadlineIn('의견 제출 기한 2026. 12. 31.까지', '2026-12-10'), '2026-12-31');
});

test('의견 초안이 없어도 영향이 큰 자치법규가 있으면 회신 여부 확인(Codex 13)', async () => {
  const { verdict } = await import('../src/report/html.js');
  const r = (levels) => ({ check: { summary: {} }, bill: { meta: {} }, opinion: { rows: [] }, impact: { ordinances: levels.map((level) => ({ level })) } });
  assert.equal(verdict(r(['high', 'low'])).key, 'check');
  assert.equal(verdict(r(['low', 'none'])).key, 'none');
});

test('금액·주기를 붙인 지급은 비용 신호, 부담 경감은 지방세 분야가 아니다(Codex 10, 페이블 30)', async () => {
  const { procedureFor } = await import('../src/procedure/index.js');
  const p = (text) => procedureFor({ kind: '조례', mode: '제정', org: '대전광역시', text, addenda: '', reason: '', summary: '' });
  assert.ok(p('제5조(지원) 시장은 외국인주민에게 매년 100만원을 지급한다.').flags.cost);
  assert.ok(!(p('시장은 주민의 부담을 경감하도록 노력한다.').flags.subjects ?? []).includes('지방세·사용료·수수료'));
  assert.ok((p('사용료를 감면할 수 있다.').flags.subjects ?? []).includes('지방세·사용료·수수료'));
});

test('제정안 점검: 다른 조의 없는 항, 이용 제한 문장(페이블 21·23)', async () => {
  const { checkEnactment } = await import('../src/enact/check.js');
  const d = { title: '대전광역시 시험 조례', articles: [
    { jo: 1, title: '목적', text: '이 조례는 목적을 정한다.', basis: [] },
    { jo: 2, title: '이용', text: '① 시장은 시설을 운영한다.\n② 시장은 시설을 훼손한 경우 1년 동안 이용을 제한할 수 있다.', basis: [] },
    { jo: 3, title: '절차', text: '시장은 제2조제3항에 따라 처리한다.', basis: [] },
  ] };
  const r = await checkEnactment(d, { laws: [], similar: [], existing: [] }, { verifyCitations: false });
  const t = r.issues.map((x) => x.title).join('\n');
  assert.match(t, /제2조에 없는 제3항을 가리킵니다/);
  assert.match(t, /권리를 제한하는 문장 — 법률 위임 여부 확인/);
});

test('예고문 주요내용의 머리 번호를 두 번 붙이지 않는다(페이블 25)', async () => {
  const { buildNotice } = await import('../src/notice/index.js');
  const n = buildNotice({ lawName: '대전광역시 유성구 시험 조례', billTitle: '대전광역시 유성구 시험 조례 일부개정조례안', mode: 'amend', org: '대전광역시 유성구', reason: '시험', mainPoints: ['가. 위원 수를 늘림(안 제15조)', '나. 임기를 정함(안 제16조)'], author: { dept: '시험과', phone: '042-000-0000' } });
  const text = JSON.stringify(n);
  assert.doesNotMatch(text, /가\. 가\./);
  assert.match(text, /가\. 위원 수를 늘림/);
});

test('2묶음: 되돌리기 조사, 가지번호 읽기, 부칙 조 머리와 호칭(Codex 17, 페이블 15·19·26)', async () => {
  const { revertRequest } = await import('../src/ordinance/place-check.js');
  assert.equal(revertRequest({ kind: 'branch', made: ['제4조의2'], asked: '제4조' }), '제4조의2를 새로 두지 말고, 요청한 대로 제4조에 넣는다.');
  const { numberAddenda, addendaForKind, selfWordOf } = await import('../src/ordinance/render.js');
  assert.deepEqual(numberAddenda(['제1조(시행일) 이 훈령은 발령한 날부터 시행한다.']), ['이 훈령은 발령한 날부터 시행한다.']);
  assert.equal(numberAddenda(['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(경과조치) 종전의 규정에 따른 것으로 본다.']).length, 2);
  assert.equal(selfWordOf('제1조(목적) 이 규정은 강사를 정한다. 이 규정에서 쓰는 말'), '규정');
  assert.deepEqual(addendaForKind(['이 조례는 발령한 날부터 시행한다.', '이 훈령 시행 전에 한 것은 종전에 따른다.'], '훈령', '규정'), ['이 규정은 발령한 날부터 시행한다.', '이 규정 시행 전에 한 것은 종전에 따른다.']);
  assert.deepEqual(addendaForKind(['이 조례는 공포한 날부터 시행한다.'], '규칙', '학칙'), ['이 학칙은 공포한 날부터 시행한다.']);
});

test('2묶음: 항 신설은 번호 차례로 검사, 가운데 항 신설 거부 안내(페이블 9·10)', async () => {
  const { structureOrdinance } = await import('../src/ordinance/structure.js');
  const { validateEdits } = await import('../src/ordinance/edits.js');
  const st = structureOrdinance({ name: '시험 조례', org: '대전광역시', articles: [{ jo: 1, title: '목적', text: '제1조(목적) ① 목적을 정한다.\n② 시장은 정한다.' }] });
  const v = validateEdits(st, [{ type: 'insert', target: '제1조제4항', text: '④ 넷' }, { type: 'insert', target: '제1조제3항', text: '③ 셋' }]);
  assert.deepEqual(v.ok.map((x) => x.key), ['제1조제3항', '제1조제4항']);
  assert.match(validateEdits(st, [{ type: 'insert', target: '제1조제2항', text: '② x' }]).errors[0].message, /항은 가지번호를 쓸 수 없으니/);
});

test('부칙: 머리 있는 줄과 없는 줄이 섞이거나 제목이 겹쳐도 차례로 번호를 매긴다 (Antigravity 12, 1bc3ee9 회귀)', async () => {
  const { numberAddenda: n } = await import('../src/ordinance/render.js');
  assert.deepEqual(n(['제1조(시행일) 이 조례는 공포한 날부터 시행한다.']), ['이 조례는 공포한 날부터 시행한다.']);
  assert.deepEqual(n(['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '(경과조치) 이 조례 시행 전의 행위는 종전의 규정에 따른다.']),
    ['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(경과조치) 이 조례 시행 전의 행위는 종전의 규정에 따른다.']);
  assert.deepEqual(n(['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(경과조치) (경과조치) 이 조례 시행 당시 종전의 규정에 따른다.'])[1],
    '제2조(경과조치) 이 조례 시행 당시 종전의 규정에 따른다.');
  assert.deepEqual(n(['이 규정은 공포한 날부터 시행한다.', '[경과조치] 이 규정 시행 당시 종전의 규정에 따른다.'])[1],
    '제2조(경과조치) 이 규정 시행 당시 종전의 규정에 따른다.');
  assert.deepEqual(n(['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(경과조치) ① 가는 나로 본다.', '② 다는 라로 본다.']),
    ['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(경과조치) ① 가는 나로 본다.', '② 다는 라로 본다.']);
});

test('되돌리기: 다른 법률의 항 인용은 밀지 않고, 호 가지번호 되돌리기는 앞선 신설을 뺀다 (Antigravity 3·4)', async () => {
  const { foldPinned, dropRepeatedInserts, movedAwayPlaces, withoutPins, revertRequest } = await import('../src/ordinance/place-check.js');
  const st = { units: [{ level: 'jo', loc: { jo: 4, joSub: 0 } }], articles: [] };
  const r = foldPinned(st, [{ type: 'insert', target: '제4조의2', text: '① 원장은 외래강사를 선정한다.\n② 원장은 「지방공무원 교육훈련법」 제10조제1항 및 제2항에 따라 자체강사를 선정한다.\n③ 제2항에 따른 선정은 심사를 거친다.' }],
    '제4조의2를 새로 두지 말고, 요청한 대로 제4조에 넣는다.');
  assert.match(r.edits.find((e) => e.target === '제4조제3항').text, /제10조제1항 및 제2항에 따라/);
  assert.match(r.edits.find((e) => e.target === '제4조제4항').text, /^제3항에 따른/);
  const pin = '제10조제9호의2를 새로 두지 말고, 요청한 대로 제10조제9호에 넣는다.';
  assert.deepEqual(movedAwayPlaces(pin), ['제10조제9호의2']);
  assert.equal(withoutPins(pin), '제10조제9호에 넣는다.');
  const d = dropRepeatedInserts([{ type: 'insert', target: '제10조제9호의2', text: '12주 초과 과정: 총교육훈련시간의 20분의 1 이상 불참한 경우' }],
    [{ type: 'replace', target: '제10조제9호', find: '경우', replace: '경우. 다만, 12주 초과 과정은 총교육훈련시간의 20분의 1 이상 불참한 경우로 한다' }], { away: movedAwayPlaces(pin) });
  assert.deepEqual(d.dropped, ['제10조제9호의2']);
  assert.equal(revertRequest({ asked: '제10조제2항', made: ['제10조제9호'], kind: 'elsewhere' }), '제10조제9호 대신 요청한 대로 제10조제2항을 고친다.');
});

test('빠진 요청: 같은 조 제목만 통과하고 새 항이 거부되어도 알리고, 뺀 별표 지시가 주요내용에 남으면 잡는다 (Antigravity 5)', async () => {
  const { lostRequests, billTextPlaces, billTextPlaceLine } = await import('../src/ordinance/place-check.js');
  const lost = lostRequests([{ type: 'title', target: '제4조' }], [{ edit: { type: 'insert', target: '제4조제3항' }, message: '제4조제3항: 항이 없습니다' }]);
  assert.deepEqual(lost.map((x) => x.targets), [['제4조제3항']]);
  assert.deepEqual(lostRequests([{ type: 'replace', target: '제4조제3항' }], [{ edit: { type: 'replace', target: '제4조제3항' }, message: 'x' }]), []);
  const g = billTextPlaces({ mainPoints: ['사용료를 현실화함(안 별표 1)'] }, new Set(['제1조']), [{ target: '별표 1', row: '강당' }]);
  assert.equal(g[0]?.kind, 'gone');
  assert.match(billTextPlaceLine({ kind: 'missing', where: '주요내용', place: '제9조', text: 'x' }), /^주요내용이 제9조를 말하는데/);
});

test('조사: 끝의 괄호 묶음은 떼고 앞말로 받침을 본다 (Antigravity 20)', async () => {
  const { eulReul, euroRo } = await import('../src/ordinance/josa.js');
  assert.equal(eulReul('사용자(법인)'), '를');
  assert.equal(euroRo('사용자(법인)'), '로');
  assert.equal(eulReul('제3조(목적)'), '를');
  assert.equal(eulReul('「도로법」'), '을');
});

test('권리제한: 안긴 명사절 주어는 건너뛰고, 시민ㆍ제3자는 혜택 받는 쪽으로 낮추지 않는다 (Antigravity 16)', async () => {
  const { subjectBefore, selfRelation } = await import('../src/checkup/rights.js');
  const s1 = '시장은 공익신고자등과 그 친족 또는 동거인은 신변보호조치를 신청할 수 있음을 통지하여야 한다.';
  assert.equal(subjectBefore(s1, s1.search(/통지하여야/)).phrase, '시장');
  const s2 = '해당기관은 이에 대한 의견을 회의개최 7일전까지 위원장에게 통보하여야 한다.';
  assert.equal(subjectBefore(s2, s2.search(/통보하여야/)).phrase, '해당기관');
  assert.equal(selfRelation('모든 시민', '모든 시민은 감염병환자등의 인권을 존중하여야 한다.', '대전광역시 감염병환자등의 인권보호 및 사회복귀 지원조례', '시민의 책무'), null);
  assert.equal(selfRelation('신고자 외의 사람', '신고자 외의 사람은 신고자의 인적사항을 공개하여서는 아니 된다.', '대전광역시 갑질 행위 근절 및 피해자 지원 조례', '비밀보장'), null);
});
