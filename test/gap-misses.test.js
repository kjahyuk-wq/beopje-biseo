// 위임한 항과 실제 인용을 함께 대조한다. 법령과 조례 응답은 모두 가짜 자료다.
import { createHash } from 'node:crypto';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'gap-misses-'));
process.env.LAW_CACHE_DIR = cache;
process.env.LAW_OC = 'test';
process.env.ELIS = '0';
delete process.env.LAW_OFFLINE;
const org = '대전광역시';
const article = (jo, title, text) => ({ jo, joSub: 0, label: `제${jo}조`, title, text });
const law = { name: '가짜법', articles: [
  article(5, '이주지원금', '① 이주지원금의 지급대상은 조례로 정한다.'),
  article(6, '창업지원금', '② 창업지원금의 지급기준은 조례로 정한다.\n③ 창업지원금의 신청절차는 조례로 정한다.\n④ 제2항에 따른 창업지원금의 지급기준은 조례로 정한다.'),
  article(7, '체육장려금', '② 체육장려금의 기준 및 절차는 조례로 정한다.'),
  article(8, '집단행위의 금지', '① 공무원은 집단행위를 하여서는 아니 된다. 다만, 사실상 노무에 종사하는 공무원은 예외로 한다.\n② 제1항 단서에 규정된 사실상 노무에 종사하는 공무원의 범위는 조례로 정한다.'),
] };
const clauses = [
  '이 조례는 「가짜법」에서 위임된 사항을 정한다.',
  '「가짜법」 제5조에 따라 시장은 필요한 조치를 한다.',
  '「가짜법」 제6조제2항에 따른 창업지원금의 지급기준은 월 10만원이다.',
  '「가짜법」 제7조에 따른 체육장려금의 기준 및 절차는 별표와 같다.',
  '「가짜법」 제8조제2항에 따른 사실상 노무에 종사하는 공무원의 범위는 다음과 같다.',
];
// 전체 검진은 조례가 100건 미만이면 멈추므로 나머지는 인용이 없는 조례로 채운다.
const list = Array.from({ length: 100 }, (_, i) => ({
  자치법규ID: String(i + 1), 자치법규일련번호: String(i + 1), 지자체기관명: org,
  자치법규명: i ? `기타${i} 조례` : '가상 지원 조례',
}));
// 임시 저장본에 조례를 미리 채워서 실제 조회 간격을 기다리지 않는다.
for (const info of list) {
  const texts = info === list[0] ? clauses : ['이 조례는 공포한 날부터 시행한다.'];
  const 조 = texts.map((조내용, i) => ({ 조문번호: String(i + 1).padStart(4, '0') + '00', 조제목: i ? '사항' : '목적', 조내용 }));
  const key = createHash('sha1').update(`/DRF/lawService.do?MST=${info.자치법규일련번호}&target=ordin&type=JSON`).digest('hex');
  fs.writeFileSync(path.join(cache, key + '.json'), JSON.stringify({ LawService: { 자치법규기본정보: info, 조문: { 조 } } }));
}
globalThis.fetch = async (url) => {
  const p = new URL(url).searchParams;
  if (p.get('target') === 'ordin') {
    return Response.json({ OrdinSearch: { totalCnt: 100, law: list } });
  }
  if (p.has('ID') || p.has('MST')) {
    const 조문단위 = law.articles.map((a) => ({ 조문여부: '조문', 조문번호: String(a.jo), 조문제목: a.title, 조문내용: a.text }));
    return Response.json({ 법령: { 기본정보: { 법령명_한글: law.name }, 조문: { 조문단위 } } });
  }
  const rows = p.get('query') === law.name ? [{ 법령ID: '100', 법령일련번호: '101', 법령명한글: law.name, 시행일자: '20260101' }] : [];
  return Response.json({ LawSearch: { totalCnt: rows.length, law: rows } });
};
const { delegations, runCheckup } = await import('../src/checkup/index.js');
const { resolveHome } = await import('../src/home.js');
const home = resolveHome(org);
const found = delegations(law, home);
let result;
after(() => fs.rmSync(cache, { recursive: true, force: true }));
before(async () => {
  result = await runCheckup({ home, orgNamesOn: false });
  assert.deepEqual(result.errors, []);
});

test('같은 조에서 기준만 정하면 절차가 남고, 기준을 다시 말한 항은 겹쳐 세지 않는다', () => {
  assert.equal(found.filter((d) => d.jo === 6).length, 2);
  assert.deepEqual(result.gaps.filter((g) => g.jo === 6).map((g) => g.label), ['제6조제3항']);
  // 첫 항은 조 라벨 그대로(의견 이력ㆍ공통 공백 표와 이어지게, 2026. 12. 12. 리더 검토)
  assert.ok(result.covered.includes('가짜법|제6조'));
});

test('조 번호만 인용하면 어느 조례에서 확인해야 하는지 남긴다', () => {
  assert.ok(!result.covered.includes('가짜법|제5조'));
  assert.match(result.gaps.find((g) => g.jo === 5)?.ask, /가상 지원 조례.*제2조/);
});

test('기준 및 절차를 함께 위임하고 실제 정한 것은 한 건으로 처리한다', () => {
  assert.equal(found.filter((d) => d.jo === 7).length, 1);
  assert.ok(result.covered.includes('가짜법|제7조'));
  assert.ok(!result.gaps.some((g) => g.jo === 7));
});

test('위임한 항을 집어 인용해야 하는 경우는 제2항을 정한 조례를 인정한다', () => {
  assert.ok(result.covered.includes('가짜법|제8조'));
});

