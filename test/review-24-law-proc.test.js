// 24차 법령 검토(2026. 10. 26.) 중 절차·입법예고문 항목 — 규칙 절차의 의회 단계(L8), 의회 조례안 예고(L9), 마감일·앞장 예고 기간(L15),
// 예고 대상 분야 오탐(L16), 부칙 한 문자열 두 문장(L17), 조사·중복 표기(L18), 회의규칙 낫표(L19)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { procedureFor, councilSteps } from '../src/procedure/index.js';
import { applyOrgStages, loadOrgProcedure } from '../src/procedure/org-rules.js';
import { buildNotice, councilLabel, nextWeekday, COUNCIL_NOTE } from '../src/notice/index.js';
import { billCover } from '../src/hwpx/amend-doc.js';
import { numberAddenda } from '../src/ordinance/render.js';
import { procedureSection } from '../src/report/procedure-html.js';

const step = (p, id) => p.steps.find((s) => s.id === id);

test('L8: 집행부 규칙 절차 — 의회 안건 제출·상정안 57부·시의원 사전설명이 없고, 조례면 그대로', () => {
  const rules = loadOrgProcedure('대전광역시');
  const r = procedureFor({ kind: '규칙', mode: 'amend', org: '대전광역시', text: '서식 변경', orgRules: rules });
  const all = r.steps.flatMap((s) => [s.title, s.why, ...(s.items ?? [])]).join('\n');
  assert.doesNotMatch(all, /의회 상정안|의회 안건|시의원|전문위원실/);
  assert.equal(step(r, 'org-board').title, '조례규칙심의회 개최');
  assert.ok(step(r, 'org-submit').items.some((x) => /조례규칙심의회 의안 제출/.test(x))); // 심의회 제출은 남음
  assert.ok(step(r, 'org-notice').items.some((x) => x.includes('자치영향평가')));
  const o = procedureFor({ kind: '조례', mode: 'amend', org: '대전광역시', text: '서식 변경', orgRules: rules });
  assert.equal(step(o, 'org-board').title, '조례규칙심의회 개최 및 의회 안건 제출');
  assert.ok(step(o, 'org-board').items.some((x) => x.includes('의회 상정안 57부')));
  assert.ok(step(o, 'org-notice').items.some((x) => x.includes('시의원 사전설명')));
  // 화면에서 고친 절차(다른 기관)도 글자로 고른다
  const custom = { source: '안내', stages: [{ id: 'board', title: '심의회 및 의회 안건 제출', owner: '법무', council: 20, board: 0, period: '3일', items: ['심의회 개최', '의회 상정안 제출'] }] };
  const s = applyOrgStages([], custom, { isOrd: false });
  assert.equal(s[0].title, '심의회');
  assert.deepEqual(s[0].items, []);
});

test('L9: 의회 소관 조례의 조례안 예고는 “해당 여부 확인”(지방자치법 제77조① “할 수 있다”)', () => {
  const steps = councilSteps({ org: '대전광역시', kind: '조례' }, { name: '대전광역시의회', office: '대전광역시의회사무처', note: COUNCIL_NOTE, rule: false });
  assert.equal(steps.find((s) => s.title === '조례안 예고').need, 'check');
  assert.equal(steps.find((s) => s.title === '의원·위원회 발의').need, 'must');
});

test('L15: 의견제출 마감이 토·일이면 다음 월요일, 앞장 “라. 기타”에 예고 기간', () => {
  assert.equal(nextWeekday(new Date('2026-11-22T00:00:00')).getDate(), 23); // 일요일 → 월요일
  assert.equal(nextWeekday(new Date('2026-11-21T00:00:00')).getDate(), 23); // 토요일 → 월요일
  assert.equal(nextWeekday(new Date('2026-11-20T00:00:00')).getDate(), 20); // 금요일 그대로
  const n = buildNotice({ lawName: '대전광역시 가 조례', billTitle: '대전광역시 가 조례 일부개정조례안', reason: '…', mainPoints: ['가'], noticeDate: '2026-11-02', days: 20 });
  assert.equal(n.deadline, '2026. 11. 23.');
  assert.ok(n.blocks.some((b) => b.text.includes('2026년 11월 23일까지')));
  const cover = billCover({ reason: '…', mainPoints: ['가'], period: { start: n.start, end: n.deadline } });
  assert.ok(cover.lines.includes('라. 기타: 입법예고 기간(2026. 11. 2. ~ 2026. 11. 23.)'));
  // 공고일이 없으면 빈칸 그대로
  assert.ok(billCover({ reason: '…' }).lines.includes('라. 기타: 입법예고 기간(    .    .    . ~     .    .    .)'));
  assert.ok(billCover({ reason: '…', period: { start: null, end: null } }).lines.includes('라. 기타: 입법예고 기간(    .    .    . ~     .    .    .)'));
});

test('L16: 예고 대상 분야 — “환경을 조성”·“품질시험”은 오탐하지 않고, 폐기물·채용시험은 잡음', () => {
  const subj = (text) => procedureFor({ kind: '조례', mode: 'enact', text }).flags.subjects;
  assert.ok(!subj('시장은 경제적·사회적·문화적 환경을 조성하여야 한다.').includes('환경보전'));
  assert.ok(!subj('대기 시간을 줄인다.').includes('환경보전'));
  assert.ok(!subj('건설공사의 품질시험 및 검사를 실시한다.').includes('시험제도'));
  assert.ok(subj('폐기물의 수집·운반에 관한 사항').includes('환경보전'));
  assert.ok(subj('환경오염을 막기 위하여').includes('환경보전'));
  assert.ok(subj('공무원 채용시험의 응시 자격').includes('시험제도'));
});

test('L17: 부칙 한 문자열에 시행일·경과조치 두 문장 → 제1조(시행일)·제2조(경과조치)', () => {
  const out = numberAddenda(['이 조례는 공포한 날부터 시행한다. 이 조례 시행 전에 발행된 증명서는 종전의 규정에 따른다.']);
  assert.deepEqual(out, ['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(경과조치) 이 조례 시행 전에 발행된 증명서는 종전의 규정에 따른다.']);
  // 단서·후단은 쪼개지 않는다
  assert.deepEqual(numberAddenda(['이 조례는 공포한 날부터 시행한다. 다만, 제3조의 개정규정은 2027년 1월 1일부터 시행한다.']), ['이 조례는 공포한 날부터 시행한다. 다만, 제3조의 개정규정은 2027년 1월 1일부터 시행한다.']);
  assert.deepEqual(numberAddenda(['이 조례는 공포한 날부터 시행한다. 이 경우 시장은 미리 알려야 한다.']), ['이 조례는 공포한 날부터 시행한다. 이 경우 시장은 미리 알려야 한다.']);
  // 두 원소로 오면 전과 같음
  assert.deepEqual(numberAddenda(['이 조례는 공포한 날부터 시행한다.', '이 조례 시행 전의 위반행위는 종전의 규정에 따른다.']), ['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(경과조치) 이 조례 시행 전의 위반행위는 종전의 규정에 따른다.']);
  assert.deepEqual(numberAddenda(['이 조례는 공포한 날부터 시행한다.']), ['이 조례는 공포한 날부터 시행한다.']);
});

test('L18: 보고서 “규칙으로”, 명령줄 “의회 소관 — ” 겹치지 않음', () => {
  const html = procedureSection({ org: '대전광역시', kind: '규칙', steps: [], flags: { subjects: [] } });
  assert.match(html, /대전광역시 규칙으로 확정되기까지/);
  assert.match(procedureSection({ org: '대전광역시', kind: '조례', steps: [], flags: { subjects: [] } }), /대전광역시 조례로 확정되기까지/);
  assert.equal(councilLabel({ note: COUNCIL_NOTE }), '의회 소관 — 의회사무처와 협의(의원·위원회 발의)');
  assert.equal(councilLabel({ note: COUNCIL_NOTE, ruleNote: '의회규칙 — 의회사무처 확인' }), '의회 소관 — 의회규칙 — 의회사무처 확인');
});

test('L19: 의회 예고문 근거 — 「대전광역시의회 회의규칙」 낫표', () => {
  const n = buildNotice({ lawName: '대전광역시의회 행정사무 감사 및 조사 조례', billTitle: '대전광역시의회 행정사무 감사 및 조사 조례 일부개정조례안', reason: '…', mainPoints: ['가'] });
  assert.ok(n.blocks[0].text.includes('「지방자치법」 제77조 및 「대전광역시의회 회의규칙」에 따라'));
});
