// 훈령·예규(ELIS) — 화면 읽기, 저장본(키·인터넷 없이), 보고서 칸, 약칭 정의 오기
// LAW_OFFLINE은 elis.js·api.js를 불러오기 전에 정한다 (node --test는 파일마다 따로 돈다)
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems, reportCounts } from './_report.js';
import { issueItemId } from '../src/opinions.js';

const { parseList, parseBody, listOrgDirectives, getDirective, elisEnabled, elisSnapshotDay } = await import('../src/law/elis.js');
const { citedLaws } = await import('../src/impact/citations.js');
const { resolveHome } = await import('../src/home.js');
const { renderCheckupReport } = await import('../src/report/checkup-html.js');

test('목록 화면: fnSrchDtls가 있는 줄만, 기관·이름·종류·현행 표시를 읽음 (검색 폼 표는 거름)', () => {
  const html = `<table><tr><td>검색어</td></tr></table><p>총 <span>2</span> 건</p><table>
<tr><td>대전광역시</td><td><a href="#" onclick="fnSrchDtls('30000011007050','010'); return false;">대전광역시 토지수용위원회 운영 규정</a> <span class="tagset tag-a">현</span></td><td>2026-08-31</td><td>훈령</td><td>일부개정</td><td>도시국 토지정보과</td></tr>
<tr><td>대전광역시 유성구</td><td><a href="#" onclick="fnSrchDtls('30000000000001','002'); return false;">대전광역시 유성구 사무내부위임 규정</a></td><td>2026-07-01</td><td>훈령</td><td>전부개정</td><td>행정지원과</td></tr></table>`;
  const r = parseList(html);
  assert.equal(r.total, 2);
  assert.equal(r.rows.length, 2);
  assert.deepEqual([r.rows[0].alrNo, r.rows[0].histNo, r.rows[0].org, r.rows[0].kind, r.rows[0].current], ['30000011007050', '010', '대전광역시', '훈령', true]);
  assert.equal(r.rows[1].current, false);
});

test('본문 화면: 조 머리(제N조의M(제목))로 조문을 나누고, 조 번호 없는 칸(장 제목)은 뺌', () => {
  const html = `<div class="title-area"><strong class="tit">대전광역시 시험 규정</strong><p class="txt">[시행]</p></div>
<div class="txt" id="1"><strong class="color-jo">제1장 총칙</strong></div>
<div class="txt" id="2"><strong class="color-jo">제1조(목적)</strong> 이 규정은 「 공익사업을 위한 토지 등의 취득 및 보상에 관한 법률」 제49조 에 따라 정한다.</div>
<div class="txt" id="3"><strong class="color-jo">제2조의2(위원)</strong> 위원은 &ldquo;9명&rdquo;으로 한다.</div>`;
  const b = parseBody(html);
  assert.equal(b.name, '대전광역시 시험 규정');
  assert.deepEqual(b.articles.map((a) => [a.label, a.title]), [['제1조', '목적'], ['제2조의2', '위원']]);
  assert.match(b.articles[1].text, /“9명”/);
  // 낫표 안 앞 공백·“제49조 에”도 인용으로 읽는다
  const c = citedLaws({ name: b.name, articles: b.articles });
  assert.equal(c[0].display, '공익사업을 위한 토지 등의 취득 및 보상에 관한 법률');
  assert.deepEqual(c[0].locs.map((l) => l.jo), [49]);
  // 본문 화면이 아니면(첫 화면 — 비공개 문서) 오류가 아니라 hidden, 본문 화면인데 조문이 없으면 오류 (23차 E15)
  assert.deepEqual(parseBody('<html>첫 화면</html>'), { name: '', articles: [], hidden: true });
  assert.throws(() => parseBody('<title>자치법규 본문</title><p>빈 본문</p>'), /조문을 찾지 못했습니다/);
});

test('키·인터넷 없이: 대전광역시 훈령·예규 151건이 저장본으로 나오고 본문도 읽힘', async () => {
  assert.ok(elisEnabled());
  assert.match(elisSnapshotDay(), /^\d{4}-\d{2}-\d{2}$/);
  const list = await listOrgDirectives(resolveHome('대전광역시'));
  assert.equal(list.length, 151);
  assert.equal(list.filter((x) => x.kind === '훈령').length, 130);
  assert.equal(list.filter((x) => x.kind === '예규').length, 21);
  const d = await getDirective(list.find((x) => x.name === '대전광역시 토지수용위원회 운영 규정'));
  assert.equal(d.articles.length, 14);
  assert.match(d.mst, /^elis:/);
  assert.match(d.link, /^https:\/\/www\.elis\.go\.kr\//);
  // 목록 쪽은 시·도 단위라 저장본에 함께 들었지만, 저장본에 없는 기관의 본문은 조용히 빈 것이 아니라 오류
  // (검진은 절반 넘게 못 읽으면 훈령·예규 칸만 “읽지 못함”으로)
  const yuseong = await listOrgDirectives(resolveHome('대전광역시 유성구'));
  assert.ok(yuseong.length > 0);
  await assert.rejects(getDirective(yuseong[0]), /저장본에 없습니다/);
});

test('약칭 정의 끝말 오기 “(이하 ‘특별법’이하 한다.)”도 약칭으로 읽어, 뒤의 「특별법」이 그 법을 가리킴', () => {
  const c = citedLaws({ name: '시험 조례', articles: [
    { jo: 5, joSub: 0, label: '제5조', title: '기능', text: '제5조(기능) 주민자치회는 「지방자치분권 및 지방행정체제개편에 관한 특별법(이하 ‘특별법’이하 한다.)」제28조에 따라 업무를 수행한다.' },
    { jo: 19, joSub: 0, label: '제19조', title: '정치적 중립', text: '제19조(정치적 중립) 위원은「특별법」제29조제2항에 따라 정치적 중립의 의무를 가진다.' },
  ] });
  const later = c.find((x) => x.locs.some((l) => l.jo === 29));
  assert.equal(later.display, '지방자치분권 및 지방행정체제개편에 관한 특별법');
  assert.equal(later.selfAlias, '특별법');
});

test('보고서: 훈령·예규 칸은 따로 접혀 나오고, 그 카드는 머리 칸 다시 세기 열쇠(data-k)를 쓰지 않음', () => {
  const ord = { name: '대전광역시 시험 규정', mst: 'elis:1', link: 'https://www.elis.go.kr/x', department: '총무과', kind: '훈령', directive: true };
  const issue = { type: 'renamed', level: 'high', title: '법령 이름이 바뀜', law: '옛 법', current: '새 법', ordinance: ord, article: { label: '제1조', title: '목적' }, context: '「옛 법」에 따라' };
  const r = {
    home: { org: '대전광역시' }, date: '2026-10-26', ordinances: 1, citations: 0, laws: 0, issues: [], gaps: [], covered: [], errors: [],
    summary: { high: 0, medium: 0, byType: {}, ordinancesHit: 0, gaps: 0, gapsMust: 0, gapsAsk: 0, gapsRest: 0 },
    directives: { source: 'ELIS', count: 151, kinds: { 훈령: 130, 예규: 21 }, errors: [], lookupErrors: [], issues: [issue], summary: { high: 1, medium: 0, hit: 1 } },
  };
  const html = renderCheckupReport(r);
  // 훈령·예규는 같은 기준으로 세 칸에 섞는다 — 이름 앞에 종류(훈령) 표시, 머리 숫자에도 들어간다
  const [it] = reportItems(html);
  assert.equal(it.b, 1); assert.equal(it.kind, '훈령'); assert.equal(it.attrs.src, 'dir'); assert.equal(it.attrs.depts, '총무과');
  assert.deepEqual(reportCounts(html), { 1: 1, 2: 0, 3: 0 });
  assert.match(html, /훈령 130건·예규 21건/);
  assert.match(html, /훈령·예규 151건도 같은 기준으로 보아 손볼 곳 <span id="dirN">1<\/span>건을 세 칸에 함께 넣었습니다/);
  assert.match(it.more, /훈령·예규는 입법예고 대상이 아니라 소관 부서가 직접 고칩니다\. 정비안에는 넣지 않았습니다/);
  // 의견 열쇠는 조례·규칙과 겹치지 않는다(dir)
  assert.equal(it.attrs.op, issueItemId('renamed', ord, '옛 법', ['제1조']));
  // ELIS를 못 읽었으면 그 사실을 밝힌다
  const bad = renderCheckupReport({ ...r, directives: { source: 'ELIS', error: '접속 실패' } });
  assert.match(bad, /훈령·예규는 이번에 읽지 못했습니다/);
  assert.match(bad, /읽으려 했으나 읽지 못했습니다/);
});
