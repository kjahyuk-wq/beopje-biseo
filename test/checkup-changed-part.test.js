// 번호는 현행에 있는데 그 항·호의 내용이 바뀐 인용 (2026. 11. 22. 보완 — 제출 뒤 찾은 놓침)
// 실례: 「대전광역시인재개발원 학칙」 제8조제3항제3호 “「지방공무원 복무규정」 제7조의7제8항에 따른 자녀돌봄휴가”
//   — 복무규정이 2019. 12. 31. 항을 끼워 넣고 2020. 10. 20. 자녀돌봄휴가를 가족돌봄휴가(제9항)로 바꿔, 지금 제8항은 육아시간
// 대전 「건설폐기물의 재활용촉진에 관한 조례」 제3조 “「민간투자법」 제2조제7호에 따른 사업시행자” — 지금 제7호는 실시협약, 사업시행자는 제8호
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { citedNoun, contentDrift, ISSUE } from '../src/checkup/index.js';
import { renderCheckupReport } from '../src/report/checkup-html.js';

const loc = (jo, joSub, hang, ho = 0) => ({ jo, joSub, hang, ho, hoSub: 0, mok: 0 });

// 현행 「지방공무원 복무규정」 제7조의7 (줄임)
const bokmu = { structure: { '7-7': {
  deleted: false, title: '특별휴가', deletedParts: [], moks: {},
  hangs: { 1: [], 8: [], 9: ['1', '2'] },
  texts: {
    '1-': '① 공무원의 특별휴가는 이 영에서 정하는 바에 따른다.',
    '8-': '⑧ 8세 이하 또는 초등학교 2학년 이하의 자녀를 가진 공무원은 36개월의 범위에서 자녀돌봄, 육아 등을 위한 1일 최대 2시간의 육아시간을 사용할 수 있다.',
    '9-': '⑨ 공무원은 다음 각 호의 어느 하나에 해당하는 경우 연간 10일의 범위에서 가족돌봄휴가를 사용할 수 있다.\n1. 어린이집등의 휴업\n2. 자녀의 공식 행사',
    '9-1': '1. 어린이집등의 휴업', '9-2': '2. 자녀의 공식 행사',
  },
} } };

test('학칙 사례: 제7조의7제8항은 현행에 있지만 “자녀돌봄휴가”가 그 항에 없으면 확인할 것(changedPart)', () => {
  const ctx = '3. 「지방공무원 복무규정」 제7조의7제8항에 따른 자녀돌봄휴가';
  assert.deepEqual(citedNoun(ctx, loc(7, 7, 8)).word, '자녀돌봄휴가'); // “가”를 조사로 떼지 않는다
  assert.deepEqual(citedNoun('제7조의7제8항에 따른 자녀돌봄휴가를 사용한 경우', loc(7, 7, 8)).word, '자녀돌봄휴가');
  const d = contentDrift(bokmu, loc(7, 7, 8), ctx);
  assert.equal(d.word, '자녀돌봄휴가');
  assert.match(d.now, /육아시간/);
  assert.equal(ISSUE.changedPart.level, 'medium');
  // 조 제목 “특별휴가”의 “휴가”로 넘어가지 않는다 / 제8항에 “자녀돌봄”이 있어도 이름 전체가 아니면 넘어가지 않는다
  // 이름이 지금 그 항에 있으면 아무것도 아니다
  assert.equal(contentDrift(bokmu, loc(7, 7, 9), '제7조의7제9항에 따른 가족돌봄휴가'), null);
  assert.equal(contentDrift(bokmu, loc(7, 7, 8), '제7조의7제8항에 따른 육아시간'), null);
});

test('호 인용: 이름을 정의하는 다른 호를 길잡이로 — 「민간투자법」 제2조제7호 사업시행자 → 제8호', () => {
  const law = { structure: { '2-0': {
    deleted: false, title: '정의', deletedParts: [], moks: {}, hangs: { 0: ['7', '8', '9'] },
    texts: {
      '0-': '7. "실시협약"이란 …\n8. "사업시행자"란 공공부문 외의 자로서 …\n9. "부대사업"이란 사업시행자가 …',
      '0-7': '7. "실시협약"이란 이 법에 따라 주무관청과 민간투자사업을 시행하려는 자 간에 체결하는 계약을 말한다.',
      '0-8': '8. "사업시행자"란 공공부문 외의 자로서 이 법에 따라 사업시행자의 지정을 받아 민간투자사업을 시행하는 법인을 말한다.',
      '0-9': '9. "부대사업"이란 사업시행자가 민간투자사업과 연계하여 시행하는 사업을 말한다.',
    },
  } } };
  const d = contentDrift(law, loc(2, 0, 0, 7), '2. 「사회기반시설에 대한 민간투자법」 제2조제7호에 따른 사업시행자');
  assert.deepEqual(d.elsewhere, ['제8호']); // 제9호에도 낱말은 나오지만 정의하는 제8호만
  assert.equal(contentDrift(law, loc(2, 0, 0, 8), '제2조제8호에 따른 사업시행자'), null);
});

test('오탐 거르기: 이름 아닌 말·항 머리말·지역명 붙임·나눠 쓴 이름·조 전체 인용은 넘어간다', () => {
  const law = { structure: { '27-0': {
    deleted: false, title: '경력경쟁임용', deletedParts: [], moks: {}, hangs: { 2: ['2'] },
    texts: {
      '2-': '② 다음 각 호의 어느 하나에 해당하는 경우에는 경력경쟁임용시험으로 임용할 수 있다.\n2. 자격증 소지자를 임용하는 경우',
      '2-2': '2. 자격증 소지자를 임용하는 경우',
    },
  }, '63-0': {
    deleted: false, title: '휴직', deletedParts: [], moks: {}, hangs: { 2: ['2'] },
    texts: { '2-': '② 공무원이 다음 각 호의 어느 하나에 해당하는 사유로 휴직을 원하면 휴직을 명할 수 있다.\n2. 해외유학을 하게 되었을 때', '2-2': '2. 해외유학을 하게 되었을 때' },
  }, '15-0': {
    deleted: false, title: '정신건강복지센터', deletedParts: [], moks: {}, hangs: { 2: [] },
    texts: { '2-': '② 시ㆍ도지사는 광역정신건강복지센터를 설치ㆍ운영할 수 있다.' },
  } } };
  assert.equal(contentDrift(law, loc(27, 0, 2, 2), '제27조제2항제2호에 따른 경력경쟁임용시험'), null); // 이름은 항 머리말에
  assert.equal(contentDrift(law, loc(63, 0, 2, 2), '제63조제2항제2호에 따른 유학휴직'), null); // “해외유학” + 머리말 “휴직”
  assert.equal(contentDrift(law, loc(15, 0, 2), '제15조제2항에 따른 대전광역정신건강복지센터'), null); // 지역명 붙임
  assert.equal(contentDrift(law, loc(27, 0, 2, 2), '제27조제2항제2호에 따른 규정에 의하여'), null); // 이름이 아닌 말
  assert.equal(contentDrift(law, loc(27, 0, 0), '제27조에 따른 자녀돌봄휴가'), null); // 조 전체 인용은 제목 대조 몫
});

test('보고서: 내용이 바뀌었을 수 있는 인용은 지금 그 자리 글과 함께 확인할 곳으로', () => {
  const ordinance = { mst: 'elis:1', name: '대전광역시인재개발원 학칙', link: '' };
  const html = renderCheckupReport({
    home: { org: '대전광역시', level: 'sido' }, date: '2026-11-22', ordinances: 1, citations: 1, laws: 1, gaps: [], covered: [], errors: [],
    summary: { high: 0, medium: 1, byType: { changedPart: 1 }, ordinancesHit: 1, gaps: 0, gapsMust: 0 },
    issues: [{ type: 'changedPart', ...ISSUE.changedPart, law: '지방공무원 복무규정', current: '지방공무원 복무규정', link: '', where: '제7조의7제8항', ordinance, article: { label: '제8조', title: '' }, context: '제7조의7제8항에 따른 자녀돌봄휴가', drift: { word: '자녀돌봄휴가', now: '⑧ … 육아시간을 사용할 수 있다.', elsewhere: [] } }],
  });
  assert.match(html, /자녀돌봄휴가/);
  assert.match(html, /육아시간/);
});

test('부서 거르기: 법제처 자료에 조례·규칙 부서가 거의 없으면 안내와 “부서 정보 없음”을 둔다 — 부서를 골라 숫자가 0이 되던 것(2026. 11. 22.)', () => {
  const ord = (mst, department = '') => ({ mst, name: '조례' + mst, link: '', department });
  const issue = (o) => ({ type: 'renamed', ...ISSUE.renamed, law: '옛법', current: '새법', link: '', ordinance: o, article: { label: '제1조', title: '' }, context: '' });
  const html = renderCheckupReport({
    home: { org: '대전광역시', level: 'sido' }, date: '2026-11-22', ordinances: 3, citations: 3, laws: 1, gaps: [], covered: [], errors: [],
    summary: { high: 3, medium: 0, byType: { renamed: 3 }, ordinancesHit: 3, gaps: 0, gapsMust: 0 },
    issues: [issue(ord('1')), issue(ord('2')), issue(ord('3', '문화유산과'))],
    directives: { source: 'ELIS', count: 1, kinds: { 훈령: 1 }, citations: 1, summary: { high: 1, medium: 0, hit: 1 }, issues: [issue({ ...ord('elis:1', '행정자치국 인사과'), directive: true })] },
  });
  assert.match(html, /<option value="__none__">부서 정보 없음<\/option>/);
  assert.match(html, /인용 오류 3곳 중 1곳\) 부서로 거르기 어렵습니다/);
  assert.match(html, /‘부서 정보 없음’으로 보세요/);
});

test('같은 이름이 자치법규ID 둘로 온 법제처 중복은 시행 중인 가장 늦은 판만 — 대전 고향사랑 기부금 조례(2026. 11. 22.)', async () => {
  const { dedupeByName } = await import('../src/law/api.js');
  const list = [
    { mst: '1930973', name: '대전광역시 고향사랑 기부금 모금 및 운용에 관한 조례', effective: '2024-05-17' },
    { mst: '2166179', name: '대전광역시 고향사랑 기부금 모금 및 운용에 관한 조례', effective: '2026-08-31' },
    { mst: '9', name: '대전광역시 시민의 날에 관한 조례', effective: '9999-12-31' },
    { mst: '5', name: '대전광역시 환경보건 조례', effective: '2027-01-01' },
    { mst: '4', name: '대전광역시 환경보건 조례', effective: '2025-01-01' },
  ];
  assert.deepEqual(dedupeByName(list, '2026-11-22').map((x) => x.mst), ['2166179', '9', '4']);
});
