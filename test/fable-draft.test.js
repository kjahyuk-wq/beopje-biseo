// 페이블 점검(2026. 12. 23.) — 초안 검사, 상위법 확인, 별표, 가져온 조의 회귀
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkEnactment, otherRegionNames } from '../src/enact/check.js';
import { resolveHome } from '../src/home.js';
import { validateAnnexEdits } from '../src/ordinance/annex.js';

const check = (articles, addenda = ['이 조례는 공포한 날부터 시행한다.'], home = '대전광역시') =>
  checkEnactment({ title: `${home} 가나 지원 조례`, articles: articles.map((text, i) => ({ jo: i + 1, joSub: 0, title: `제목${i + 1}`, text })), addenda }, { laws: [], similar: [], warnings: [], home }, { verifyCitations: false })
    .then((r) => r.issues.map((x) => x.title ?? x.message));

test('초안 검사: 한 줄에 붙여 쓴 호의 겹침ㆍ빠짐', async () => {
  const has = async (t) => (await check([t])).some((x) => /호 번호가 이어지지/.test(x));
  assert.ok(await has('지원 대상은 다음 각 호와 같다. 1. 청년 2. 노인 2. 아동 4. 그 밖의 사람'));
  assert.ok(await has('지원 대상은 다음 각 호와 같다.1. 청년2. 노인4. 그 밖의 사람'));
  // 가지호, 삭제한 호, 개정 연혁, “과제3.”은 끊긴 것이 아니다
  assert.ok(!await has('다음 각 호와 같다.1. 청년1의2. 중년2. 추진 과제3. 삭제 4. 노인[신설 2010. 1. 1]'));
  assert.ok(!await has('다음 각 호와 같다. 1. 청년 2. 노인 3. 그 밖의 사람'));
});

test('초안 검사: 없는 호, 부칙 조 번호, 다른 지자체 이름', async () => {
  const a = '① 다음 각 호와 같다.\n1. 청년\n2. 노인';
  assert.ok((await check([a, '제1조제1항제9호에 따른다.'])).some((x) => /제1조제1항에 없는 제9호/.test(x)));
  assert.ok(!(await check([a, '제1조제1항제2호에 따른다.'])).some((x) => /없는 제2호/.test(x)));
  assert.ok((await check([a], ['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제1조(경과조치) 종전에 따른다.'])).some((x) => /부칙의 조 번호/.test(x)));
  assert.ok((await check(['서울특별시장은 지원한다.'])).some((x) => /서울특별시장/.test(x)));
  const names = (text, home) => otherRegionNames({ articles: [{ jo: 1, text }] }, resolveHome(home)).length;
  assert.equal(names('도지사는 지원한다.', '대전광역시'), 1);
  assert.equal(names('시ㆍ도지사는 지원한다.', '대전광역시'), 0);
  assert.equal(names('도지사는 지원한다.', '충청북도'), 0);
  assert.equal(names('「서울특별시 가 조례」에 따른다. 대전광역시ㆍ세종특별자치시에 거주하는 사람', '대전광역시'), 0);
});

test('별표: 칸 끝과 숫자 앞의 “과”ㆍ“로”는 이름의 일부', () => {
  const annexes = [{ label: '별표 1', title: '가', paras: [], tables: [[['명칭', '위치'], ['도시재생과', '동구 산내로 1328'], ['사용료를 낸다', '']]] }];
  const run = (find, replace) => validateAnnexEdits(annexes, [{ type: 'annex_replace', target: '별표 1', find, replace }]).errors.length;
  assert.equal(run('산내', '계족'), 0);
  assert.equal(run('도시재생', '도시정비'), 0);
  assert.equal(run('사용료', '요금'), 1);
});
