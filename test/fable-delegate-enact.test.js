// 맡긴 사항 나누기ㆍ제정안 점검 오탐(페이블 6차, 2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitParts, partsOfItems } from '../src/delegate/mandate.js';
import { checkEnactment } from '../src/enact/check.js';
import { spawnSync } from 'node:child_process';

test('머리말이 둘인 맡긴 사항 — 앞쪽을 빠뜨리지 않는다', () => {
  assert.deepEqual(splitParts('② 위원회의 구성ㆍ운영 및 위원의 임기 등에 필요한 사항은 조례로 정한다.').heads, [{ head: '위원회', parts: ['구성', '운영'] }, { head: '위원', parts: ['임기'] }]);
  assert.deepEqual(splitParts('④ 센터의 설치ㆍ운영, 업무 및 위탁의 절차 등에 필요한 사항은 조례로 정한다.').parts, ['설치', '운영', '업무', '절차']);
  assert.deepEqual(splitParts('⑥ 지원의 방법과 절차, 기준 및 기금의 배분에 필요한 사항은 조례로 정한다.').parts, ['방법', '절차', '기준', '배분']);
});

test('“다음 각 호의 사항을 조례로”의 각 호', () => {
  const r = partsOfItems(['1. 위원회의 구성 및 운영', '2. 수수료의 금액', '3. 그 밖에 필요한 사항']);
  assert.deepEqual([r.parts, r.more], [['구성', '운영', '금액'], true]);
});

const issues = async (title, arts) => (await checkEnactment({ title, articles: arts.map(([t, text], i) => ({ jo: i + 1, joSub: 0, title: t, text, basis: [] })), addenda: ['이 조례는 공포한 날부터 시행한다.'] }, { laws: [], similar: [], home: '대전광역시' }, { verifyCitations: false })).issues.map((x) => `${x.level} ${x.title}`);

test('제정안 점검: 기관 이름 제명, 다른 규정의 조, 법률이 매긴 과징금, 약칭 조사', async () => {
  const a = await issues('대전관광공사 조례', [['목적', '이 조례는 대전광역시 시험위원회(이하 “위원회”라 한다)의 운영을 정한다.'], ['여비', '여비는 「공무원 여비 규정」에 따라 위원장은 제2조, 위원은 제30조에 따른다.'], ['정의', '“초과과징금”이란 「물환경보전법」 제4조의7에 따라 부과되는 과징금을 말한다.'], ['초과과징금의 부담', '초과과징금은 원인을 제공한 자가 부담한다.']]);
  assert.ok(!a.some((x) => /제명에 지방자치단체 이름이 없습니다/.test(x)));
  assert.ok(!a.some((x) => /^error 없는 조/.test(x)) && a.some((x) => /^warn 제30조가 어느 법령의 조/.test(x)));
  assert.ok(!a.some((x) => /^error 과징금/.test(x)));
  assert.ok(a.some((x) => /“위원회”를 정했습니다.*그 말을 처음 쓰는/.test(x)));
  assert.ok((await issues('도서관 운영 조례', [['목적', '이 조례는 도서관을 정한다.']])).some((x) => /제명에 지방자치단체 이름이 없습니다/.test(x)));
  assert.ok((await issues('대전광역시 시험 조례', [['과징금', '시장은 위반한 자에게 과징금을 부과한다.']])).some((x) => /^error 과징금/.test(x)));
});

test('명령줄: 모르는 옵션과 값 없는 옵션은 제명에 붙이지 않고 거부한다', () => {
  for (const args of [['enact', '시험 조례', '--purpose', '--law', 'x'], ['enact', '시험 조례', '--purpose', 'p', '--regoins', '서울'], ['amend', '시험 조례', '--intnet', 'x']]) {
    const r = spawnSync(process.execPath, ['src/cli.js', ...args], { encoding: 'utf8', env: { ...process.env, LAW_OFFLINE: '1' } });
    assert.equal(r.status, 2); assert.match(r.stderr, /값을 적어 주세요|모르는 옵션/);
  }
});
