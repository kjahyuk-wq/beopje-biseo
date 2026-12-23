// 같은 법을 띄어쓰기만 다르게 적은 표기들 가운데 하나가 조회되지 않아도 다른 표기로 찾아 판정한다. 응답은 모두 가짜 자료다.
import { createHash } from 'node:crypto';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'lookup-forms-'));
process.env.LAW_CACHE_DIR = cache;
process.env.LAW_OC = 'test';
process.env.ELIS = '0';
delete process.env.LAW_OFFLINE;
after(() => fs.rmSync(cache, { recursive: true, force: true }));
const org = '대전광역시';
const clauses = ['｢가짜 진흥법｣ 제1조에 따른다.', '「가짜진흥법」 제9조에 따른다.'];
// 전체 검진은 조례가 100건 미만이면 멈추므로 나머지는 인용이 없는 조례로 채운다.
const list = Array.from({ length: 100 }, (_, i) => ({ 자치법규ID: String(i + 1), 자치법규일련번호: String(i + 1), 지자체기관명: org, 자치법규명: `기타${i} 조례` }));
for (const [i, info] of list.entries()) {
  const 조 = [{ 조문번호: '000100', 조제목: '목적', 조내용: clauses[i] ?? '이 조례는 공포한 날부터 시행한다.' }];
  const key = createHash('sha1').update(`/DRF/lawService.do?MST=${info.자치법규일련번호}&target=ordin&type=JSON`).digest('hex');
  fs.writeFileSync(path.join(cache, key + '.json'), JSON.stringify({ LawService: { 자치법규기본정보: info, 조문: { 조 } } }));
}
globalThis.fetch = async (url) => {
  const p = new URL(url).searchParams, q = p.get('query') ?? '';
  if (p.get('target') === 'ordin') return Response.json({ OrdinSearch: { totalCnt: 100, law: list } });
  if (p.has('ID') || p.has('MST')) return Response.json({ 법령: { 기본정보: { 법령명_한글: '가짜진흥법' }, 조문: { 조문단위: { 조문여부: '조문', 조문번호: '1', 조문제목: '목적', 조문내용: '제1조(목적) 이 법은 진흥을 목적으로 한다.' } } } });
  if (q === '가짜 진흥법') return new Response('없음', { status: 404 });
  const rows = q === '가짜진흥법' ? [{ 법령ID: '100', 법령일련번호: '101', 법령명한글: q, 시행일자: '20260101' }] : [];
  return Response.json({ LawSearch: { totalCnt: rows.length, law: rows } });
};
const { runCheckup } = await import('../src/checkup/index.js');
const { resolveHome } = await import('../src/home.js');

test('건강검진: 처음 표기(반각 낫표 “가짜 진흥법”)의 조회가 실패해도 다른 표기로 찾아 없는 조를 알린다', async () => {
  const r = await runCheckup({ home: resolveHome(org), orgNamesOn: false });
  assert.equal(r.citations, 2);
  assert.deepEqual(r.errors.filter((e) => /진흥법/.test(JSON.stringify(e))), []);
  assert.deepEqual(r.issues.filter((x) => /진흥법/.test(x.law)).map((x) => [x.type, x.where]), [['missingArticle', '제9조']]);
});
