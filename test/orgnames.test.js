// 옛 기관 이름 찾기 — 행정기구 조례 지난 판의 부칙에서 바꾼 이름을 모아, 지금 기구에 없는 이름이 조문에 남은 곳 (2026. 11. 26.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renamePairsOf, oldOrgNames, orgRefsOf, orgPiece, isOrgChart } from '../src/checkup/orgnames.js';

const P = ['충청남도'];
const v2022 = { effective: '2022-04-11', source: '충청남도 행정기구 및 정원 운영에 관한 조례', addenda: '부칙 제2조(다른 조례의 개정) ① 충청남도 공무원 인사 조례 일부를 다음과 같이 개정한다. 제3조 중 “공무원교육원장”을 “인재개발원장”으로 한다. ② 제5조 중 “공동체지원국, 문화체육관광국, 공무원교육원”을 “청년공동체지원국, 문화체육관광국, 인재개발원”으로 한다. ③ 제7조 중 “담당과장”을 “담당 팀장”으로 하고, “교육원”을 “인재개발원”으로 한다.' };
const v2018 = { effective: '2018-12-31', source: '충청남도 행정기구 및 정원 운영에 관한 조례', addenda: '제9조 중 “충청남도지방공무원교육원”을 “충청남도공무원교육원”으로 한다. 제2조 중 “산림자원과장”을 “산림정책과장”으로 한다. 제4조 중 “복지정책과장”을 “기금 소관 부서장”으로 한다.' };
const current = ['제5조(실ㆍ국) 기획조정실, 청년공동체지원국, 문화체육관광국, 인재개발원을 둔다.', '제3조 복지정책과, 산림정책과, 회계과를 둔다.'];

test('부칙에서 바꾼 이름 쌍 — 나열은 같은 수일 때만, 자리 이름·흔한 말·기관명 앞머리는 거름', () => {
  const pairs = renamePairsOf(v2022.addenda, P).map((p) => `${p.from}→${p.to}`);
  assert.ok(pairs.includes('공무원교육원장→인재개발원장'));
  assert.ok(pairs.includes('공동체지원국→청년공동체지원국'));
  assert.ok(pairs.includes('공무원교육원→인재개발원'));
  assert.ok(!pairs.some((p) => p.startsWith('담당과장')), '담당과장은 자리 이름');
  assert.ok(!pairs.some((p) => p.startsWith('교육원→')), '“교육원”은 흔한 말');
  assert.ok(!pairs.some((p) => p.startsWith('문화체육관광국')), '그대로인 이름');
  assert.deepEqual(renamePairsOf('“충청남도지방공무원교육원”을 “충청남도공무원교육원”으로 한다', P).map((p) => p.from), ['지방공무원교육원']);
  assert.equal(orgPiece('회계과'), true);
  assert.equal(orgPiece('사업소'), false);
});

test('지금 기구에 있는 이름은 옛 이름이 아님 · 두 번 바뀐 이름은 끝 이름으로 이음', () => {
  const d = oldOrgNames([v2022, v2018], current, P);
  assert.ok(d.has('공무원교육원'));
  assert.ok(!d.has('복지정책과장'), '복지정책과는 지금도 있다 — 다른 조례에서 문구만 바꾼 것');
  assert.ok(d.has('공동체지원국'), '“청년공동체지원국” 안의 글자가 아니라 온전한 낱말로 본다 — 지금 없는 이름이라 옛 이름');
  assert.deepEqual([...d.get('지방공무원교육원').to], ['인재개발원']);
  assert.equal(d.get('공무원교육원').since, '2022-04-11');
});

test('조문에서 옛 이름 — 낫표 안·종전·다른 이름의 일부·약칭으로 정한 말은 빼고, 조사 “과”와 과 이름을 가름', () => {
  const d = oldOrgNames([v2022, v2018], [...current, '제6조 산림녹지과를 둔다.'], P);
  d.set('산림과', { to: new Set(['산림녹지과']), since: '2020-01-01', source: '충청남도 행정기구 및 정원 운영에 관한 조례' });
  const ord = { name: '충청남도 공무원 인사 규칙', articles: [
    { label: '제27조의2', title: '공무원교육원 교수요원임용', text: '제27조의2(공무원교육원 교수요원임용) ① 충청남도공무원교육원의 교수요원은 공무원교육원장이 추천한다.' },
    { label: '제28조', title: '경과', text: '종전의 공무원교육원에서 받은 교육은 이 규칙에 따른 교육으로 본다.' },
    { label: '제29조', title: '인용', text: '「충청남도 공무원교육원 학칙 규칙」에 따른다. 지방자치인재개발원과 국가공무원인재개발원에 위탁한다.' },
    { label: '제30조', title: '산불', text: '산불로부터 산림과 도민의 재산을 보호한다. 산림과장은 계획을 세운다.' },
  ] };
  const got = orgRefsOf(ord, d, P);
  assert.deepEqual(got.map((x) => `${x.where} ${x.cite}`), ['제27조의2 공무원교육원장', '제27조의2 공무원교육원', '제30조 산림과']);
  assert.equal(got[0].verdict, 'check');
  assert.match(got[1].reason, /2022\. 4\. 11\. 기구 개편/);
  assert.equal(got[1].target, '인재개발원');
  const defined = { name: 'x', articles: [{ label: '제2조', title: '정의', text: '충청남도 소방공무원교육원(이하 “공무원교육원”이라 한다)을 둔다. 공무원교육원은 교육을 한다.' }] };
  assert.equal(orgRefsOf(defined, d, P).length, 0, '약칭으로 정한 말');
});

test('행정기구 조례·규칙만 (의회 사무기구는 뺌)', () => {
  assert.equal(isOrgChart('대전광역시 행정기구 및 정원 조례 시행규칙'), true);
  assert.equal(isOrgChart('대전광역시의회 행정기구 설치 조례'), false);
});

test('지방자치법이 정한 자리와 중앙부처 이름은 옛 기관 이름으로 두지 않는다 (대전 유성구 오탐, 2026. 12. 3.)', async () => {
  const { centralOrPost } = await import('../src/checkup/orgnames.js');
  // 유성구 부칙: 위원장을 “부구청장”에서 “구청장”으로, 2013년 정부조직 개편 때 “행정안전부장관”을 “안전행정부장관”으로(지금은 다시 행정안전부)
  const yu = { effective: '2013-12-31', source: '대전광역시 유성구 행정기구 설치 조례', addenda: '제5조 중 “부구청장”을 “구청장”으로 한다. 제7조 중 “행정안전부장관”을 “안전행정부장관”으로 한다. 제9조 중 “보건사회부장관”을 “보건복지부장관”으로 한다. 제3조 중 “자치혁신본부”를 “미래혁신국”으로 한다. 제4조 중 “동부교육청”을 “동부교육지원청”으로 한다.' };
  const d = oldOrgNames([yu], ['제2조 미래혁신국을 둔다.'], ['대전광역시유성구']);
  for (const n of ['부구청장', '행정안전부장관', '보건사회부장관']) assert.ok(!d.has(n), n);
  assert.ok(d.has('자치혁신본부'), '본부는 지방 기구');
  assert.ok(d.has('동부교육청'), '교육지원청은 중앙부처가 아님');
  for (const n of ['부구청장', '구청장', '행정부시장', '부군수', '도지사', '교육감', '행정자치부장관', '중소기업청장', '통계청', '국가보훈처장']) assert.equal(centralOrPost(n), true, n);
  for (const n of ['자치혁신본부장', '의회사무처장', '동부교육청', '보건소장', '회계과장']) assert.equal(centralOrPost(n), false, n);
  // “부구청장” 안의 “구청장”은 낱말이 아니다 — 사전에 “구청장”이 있어도 “부구청장”에서 잡지 않는다
  const dict = new Map([['구청장', { to: new Set(['청장']), since: '2020-01-01', source: '가' }]]);
  assert.equal(orgRefsOf({ articles: [{ label: '제3조', title: '', text: '위원장은 부구청장이 된다.' }] }, dict).length, 0);
});
