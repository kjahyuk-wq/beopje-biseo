/**
 * 위임조례 만들기 도우미(src/delegate/) — 정답지(test/gold/delegate/)로 재기 어려운 작은 동작.
 * 법제처와 AI는 부르지 않는다(조회 함수는 바꿔 끼운다).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lawBundle, linkDecree, decreeArticlesFor, DECREE_NOT_FOUND, DECREE_NOT_READ } from '../src/delegate/decree.js';
import { splitParts } from '../src/delegate/mandate.js';

const law = (name, articles) => ({ name, articles: articles.map(([label, title, text]) => ({ label, title, text, jo: +label.match(/\d+/)[0], joSub: +(label.match(/의(\d+)/)?.[1] ?? 0) })) });

test('법령 묶음 — 본법·시행령·시행규칙을 읽고, 없는 것과 이름이 다른 것은 빠진 것으로', async () => {
  const have = { '생활시설 관리법': law('생활시설 관리법', []), '생활시설 관리법 시행령': law('생활시설 관리법 시행령', []), '생활시설 관리법 시행규칙': law('생활시설 관리법 시행규칙 (다른 이름)', []) };
  const r = await lawBundle('생활시설 관리법 시행령', { getLaw: async (n) => have[n] ?? null });
  assert.deepEqual(r.laws.map((l) => l.name), ['생활시설 관리법', '생활시설 관리법 시행령']);
  assert.deepEqual(r.missing, ['생활시설 관리법 시행규칙']);
});

test('시행령 잇기 — 항까지 맞는 조를 먼저, 다른 항은 ‘다른 항’으로 표시해 뒤에, 다른 조(제11조의2)는 잇지 않고, 못 찾으면 직접 확인', () => {
  const decree = law('생활시설 관리법 시행령', [
    ['제3조', '다른 일', '법 제11조의2에 따라 …'],
    ['제5조', '기금의 관리', '① 법 제11조제1항에 따른 기금은 …'],
    ['제7조', '기금의 운용', '① 법 제11조제5항에 따라 기금은 …'],
  ]);
  // Codex 검토 9: 다른 항(제1항)을 적은 제5조는 항이 맞는 것과 구분한다
  assert.deepEqual(decreeArticlesFor(decree, '제11조제5항').map((x) => [x.at, x.match]), [['제7조', 'exact'], ['제5조', 'otherHang']]);
  const res = { items: [{ law: '생활시설 관리법', at: '제12조', viaDecree: true }, { law: '생활시설 관리법', at: '제11조제5항', viaDecree: true }, { law: '생활시설 관리법', at: '제4조' }] };
  const linked = linkDecree(res, [decree]).items;
  assert.equal(linked[0].decreeNote, DECREE_NOT_FOUND);
  assert.equal(linked[1].decree[0].at, '제7조');
  assert.equal(linked[2].decree, undefined);
  assert.equal(linkDecree(res, []).items[0].decreeNote, DECREE_NOT_READ);
});

test('세부 담을 것 나누기 — 가운뎃점·및·과/와·쉼표, “그 밖에 필요한 사항”은 세지 않음', () => {
  assert.deepEqual(splitParts('② 생활시설관리기금의 조성ㆍ용도 및 운용에 필요한 사항은 시ㆍ도의 조례로 정한다.').parts, ['조성', '용도', '운용']);
  const r = splitParts('⑤ 주민참여예산기구의 구성ㆍ운영과 그 밖에 필요한 사항은 해당 지방자치단체의 조례로 정한다.');
  assert.deepEqual([r.parts, r.more, r.heads[0].head], [['구성', '운영'], true, '주민참여예산기구']);
  assert.deepEqual(splitParts('② 제1항에 따른 조정의 기준과 절차는 시ㆍ도의 조례로 정한다.').heads, [{ head: '조정', parts: ['기준', '절차'] }]);
  assert.deepEqual(splitParts('② 지방자치단체의 장은 해당 지방자치단체의 조례로 정하는 바에 따라 사업을 지원할 수 있다.').parts, []);
});

test('다른 지자체 모으기 — 지역마다 이름 검색 2번·본문 1쪽, 조문 받기 40건 상한, 인용으로 등급, 같은 날 다시 부르면 저장한 결과', async () => {
  const { gatherPeers, findPeers, LIMITS } = await import('../src/delegate/peers.js');
  const { resolveHome } = await import('../src/home.js');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const home = resolveHome('대전광역시');
  const calls = { title: [], body: [], get: 0 };
  const ordOf = (mst) => ({ name: `${mst} 생활시설관리기금 설치 및 운용 조례`, effective: '2025-09-01', articles: [{ label: '제1조', title: '목적', text: '이 조례는 「생활시설 관리법」 제4조에서 위임된 사항과 그 시행에 필요한 사항을 규정함을 목적으로 한다.' }] });
  const lookups = {
    searchOrdinanceByTitle: async (q, o) => { calls.title.push([q, o.region, o.maxPages]); return Array.from({ length: 5 }, (_, i) => ({ mst: `${o.region}${q}${i}`, name: `${o.region}시 ${q} ${i} 조례`, org: `${o.region}광역시`, effective: '2025-01-01' })); },
    searchOrdinanceCandidates: async (law, o) => { calls.body.push([law, o.region, o.maxPages]); return []; },
    getOrdinance: async (mst) => { calls.get++; return { ...ordOf(mst), name: `${mst} 조례` }; },
    searchOwnOrdinances: async () => [{ name: '대전광역시 생활시설 관리 조례', org: '대전광역시', mst: 'x' }],
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deleg-'));
  try {
    const g = await gatherPeers({ law: '생활시설 관리법', at: '제4조제2항', title: '생활시설관리기금의 설치', home, lookups, cacheDir: dir, day: '2026-12-16' });
    const regions = new Set(calls.title.map((x) => x[1]));
    for (const r of regions) assert.ok(calls.title.filter((x) => x[1] === r).length <= LIMITS.titleQueries);
    assert.ok(calls.body.every((x) => x[2] === 1));
    assert.ok(calls.get <= LIMITS.fetch && g.fetched === calls.get);
    assert.ok(g.notes.some((n) => /상한/.test(n)));
    assert.deepEqual(g.candidates[0].cites, [{ law: '생활시설 관리법', at: '제4조', purpose: true }]);
    const before = calls.get;
    const again = await findPeers({ law: '생활시설 관리법', at: '제4조제2항', title: '생활시설관리기금의 설치', home, lookups, cacheDir: dir, day: '2026-12-16' });
    assert.equal(calls.get, before); // 같은 날은 다시 받지 않음
    assert.equal(again.listed[0].tier, '가');
    assert.equal(again.action, 'enact');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('다른 지자체 조문 가져오기 — 기관 이름·기관장·단위 말을 바꾸고 조사를 맞추며, 남은 남의 이름은 확인 표시', async () => {
  const { adoptText } = await import('../src/delegate/skeleton.js');
  const { resolveHome } = await import('../src/home.js');
  const r = adoptText('① 다솜도지사(이하 "도지사"라 한다)는 다솜도(이하 "도"라 한다) 기금을 운용한다.\n② 도지사는 다솜문화재단에 위탁할 수 있다.', '다솜도', resolveHome('대전광역시'));
  assert.equal(r.text, '① 대전광역시장(이하 “시장”이라 한다)은 대전광역시(이하 “시”라 한다) 기금을 운용한다.\n② 시장은 다솜문화재단에 위탁할 수 있다.');
  assert.deepEqual(r.marks.map((m) => [m.kind, m.where]), [['남의 이름', '다솜문화재단에']]);
});

test('뼈대 초안을 빠짐 대조에 돌리면 켜 놓은 맡긴 사항은 ○ 자리가 남아 모두 확인(담음 아님), 끈 것은 빠짐', async () => {
  const { buildSkeleton } = await import('../src/delegate/skeleton.js');
  const { coverage } = await import('../src/delegate/cover.js');
  const { resolveHome } = await import('../src/home.js');
  const items = [
    { id: 'M1', law: '생활시설 관리법', at: '제4조제2항', title: '생활시설관리기금의 설치', kind: 'must', parts: ['조성', '용도', '운용'], heads: [{ head: '생활시설관리기금', parts: ['조성', '용도', '운용'] }], on: true },
    { id: 'M2', law: '생활시설 관리법', at: '제6조제3항', title: '생활시설위원회', kind: 'cond', parts: ['구성', '운영'], heads: [{ head: '생활시설위원회', parts: ['구성', '운영'] }], on: true },
    { id: 'M3', law: '생활시설 관리법', at: '제9조', title: '사용료의 감면', kind: 'may', parts: ['감면'], on: false },
  ];
  const d = buildSkeleton({ home: resolveHome('대전광역시'), items, peers: [], laws: [] });
  assert.equal(d.articles[0].text, '이 조례는 「생활시설 관리법」 제4조ㆍ제6조에서 위임된 사항과 그 시행에 필요한 사항을 규정함을 목적으로 한다.');
  assert.ok(!d.articles.some((a) => /감면/.test(a.title)), '정할 수 있는 것은 켜지 않으면 넣지 않음(사용자 결정 1번)');
  const c = coverage(items, d);
  // Codex 검토 3: 작성례 틀에는 ○ 자리(용도 ○○, 위원 ○명)가 남아 있다 — 채우기 전에는 담음이 아니다(예전 시험은 담음을 기대했음)
  assert.deepEqual(c.map((x) => x.cover), ['확인', '확인', '빠짐']);
  assert.deepEqual(c.map((x) => x.level), ['warn', 'warn', 'info']);
});

// ── Codex 독립 검토(2026. 12. 16.) 재현 사례 — 고치기 전에는 실패, 고친 뒤 통과 ──
const home = async (org = '대전광역시') => (await import('../src/home.js')).resolveHome(org);
const peer = (org, name, arts, id) => ({ ...(id ? { id } : {}), org, name, articles: arts.map(([label, title, text]) => ({ label, title, text })) });

test('검토 1 — 조 번호를 다시 매겨도 상위법 인용(약칭 정의 뒤, 이어 적은 번호)은 그대로, 분명하지 않으면 원문에 확인 표시', async () => {
  const { buildSkeleton, renumber } = await import('../src/delegate/skeleton.js');
  const d = buildSkeleton({ home: await home(), items: [{ id: 'M1', law: '생활시설 관리법', at: '제6조', title: '기금의 운용', kind: 'must', parts: ['운용'], on: true }],
    peers: [peer('가람광역시', '가람광역시 생활시설 기금 조례', [['제1조', '목적', '목적'], ['제17조', '기금의 운용', '「생활시설 관리법」(이하 “법”이라 한다) 제4조제2항에 따른 기금은 법 제3조 및 제4조에 따라 제17조의 방법으로 운용한다.']])] });
  assert.equal(d.articles[1].text, '「생활시설 관리법」(이하 “법”이라 한다) 제4조제2항에 따른 기금은 법 제3조 및 제4조에 따라 제2조의 방법으로 운용한다.');
  const marks = [];
  assert.equal(renumber('「가람광역시 기금 조례」 제3조와 가람 조례 제5조', new Map([['제3조', '제2조'], ['제5조', '제3조']]), marks), '「가람광역시 기금 조례」 제3조와 가람 조례 제5조');
  assert.ok(marks.some((m) => m.where === '제5조' && /분명하지 않아/.test(m.why)));
});

test('검토 2 — 위임받지 않은 의무ㆍ권리 제한은 건강검진 판정기로 걸러 가져오지 않고, 이용 관계 의무는 확인 표시', async () => {
  const { buildSkeleton, RIGHTS_SKIP } = await import('../src/delegate/skeleton.js');
  const it = { id: 'M1', law: '생활시설 관리법', at: '제6조', title: '시설의 운영', kind: 'must', parts: ['운영'], sentence: '시설의 운영에 필요한 사항은 조례로 정한다.', on: true };
  const d = buildSkeleton({ home: await home(), items: [it], peers: [peer('가람광역시', '가람광역시 시설 조례', [['제5조', '시설의 운영', '사업자는 매월 이용실적을 시장에게 제출하여야 한다.']])] });
  assert.ok(d.skipped.some((x) => x.why === RIGHTS_SKIP && /사업자는/.test(x.sentence)), JSON.stringify(d.skipped));
  assert.ok(!d.articles.some((a) => /사업자는/.test(a.text)));
  const d2 = buildSkeleton({ home: await home(), items: [it], peers: [peer('가람광역시', '가람광역시 시설 조례', [['제5조', '시설의 운영', '이용자는 매월 이용실적을 시장에게 제출하여야 한다.']])] });
  assert.ok(d2.articles.some((a) => (a.marks ?? []).some((m) => m.kind === '의무 확인')), '이용 관계의 의무도 조용히 들이지 않음');
  // 맡긴 문장이 의무를 지우는 꼴이어도 같은 조의 다른 금지는 따로 본다
  const d3 = buildSkeleton({ home: await home(), items: [{ ...it, duty: true }], peers: [peer('가람광역시', '가람광역시 시설 조례', [['제5조', '시설의 운영', '① 사업자는 시설 운영 실적을 제출하여야 한다.\n② 누구든지 시설 안에서 흡연을 하여서는 아니 된다.']])] });
  assert.ok(d3.skipped.some((x) => x.why === RIGHTS_SKIP));
});

test('검토 3ㆍ4 — 빈 틀(○○)과 다른 항 인용은 담음이 아니다', async () => {
  const { coverage } = await import('../src/delegate/cover.js');
  const blank = coverage([{ id: 'M1', law: 'X법', at: '제3조', title: '조정', kind: 'must', parts: ['기준', '절차'] }], { articles: [{ title: '목적', text: '…' }, { title: '조정의 기준 및 절차', text: '조정의 기준 및 절차에 필요한 사항은 다음 각 호와 같다.\n1. 기준: ○○\n2. 절차: ○○' }] });
  assert.deepEqual([blank[0].cover, blank[0].level], ['빠짐', 'error']);
  const other = coverage([{ id: 'M1', law: '고향사랑 기부금에 관한 법률', at: '제11조제5항', title: '기금', kind: 'must', parts: ['관리', '운용'] }], { articles: [{ title: '목적', text: '…' }, { title: '기금의 설치', text: '「고향사랑 기부금에 관한 법률」 제11조제1항에 따라 기금을 설치한다.' }] });
  assert.deepEqual([other[0].cover, other[0].level], ['빠짐', 'error']);
  const same = coverage([{ id: 'M1', law: '고향사랑 기부금에 관한 법률', at: '제11조제5항', title: '기금', kind: 'must', parts: ['관리', '운용'] }], { articles: [{ title: '기금의 설치', text: '「고향사랑 기부금에 관한 법률」 제11조에 따라 기금을 설치한다.' }] });
  assert.equal(same[0].cover, '담음', '항을 적지 않은 같은 조 인용은 그 조로 본다');
});

test('검토 5ㆍ7ㆍ8 — 한 문장의 필수ㆍ임의 위임 나누기, 문장 끝 서술어로 가르기, 주어의 단계', async () => {
  const { mandates } = await import('../src/delegate/mandate.js');
  const L = (text, name = '생활시설 관리법') => [law(name, [['제4조', '시설', text]])];
  const r5 = mandates(L('① 기금의 조성은 조례로 정하되, 기금의 추가 용도는 조례로 정할 수 있다.'), await home());
  assert.deepEqual(r5.items.map((x) => [x.kind, x.parts]), [['must', ['조성']], ['may', ['추가 용도']]]);
  const r7 = mandates(L('① 지방자치단체는 조례로 정하는 바에 따라 이용할 수 있는 시설을 확보하여야 한다.\n② 시장은 조례로 정하는 바에 따라 위원회를 둘 수 있다.\n③ 시장은 조례로 정하는 바에 따라 심의를 거쳐야 한다.'), await home());
  assert.deepEqual(r7.items.map((x) => x.kind), ['must', 'may', 'must']);
  const r8 = mandates(L('⑤ 분산에너지특화지역이 소재하는 특별시ㆍ광역시ㆍ특별자치시ㆍ도ㆍ특별자치도는 분산에너지특화지역의 운영에 필요한 사항을 조례로 정할 수 있다.', '분산에너지 활성화 특별법'), await home('대전광역시 서구'));
  assert.equal(r8.items[0].kind, 'notOurs');
});

test('검토 6 — 건강검진 판정이 실패하거나 놓쳐도 필수 위임을 ‘우리 몫 아님’으로 숨기지 않음', async () => {
  const { mandates } = await import('../src/delegate/mandate.js');
  const L = [law('생활시설 관리법', [['제4조', '시설', '① 시설의 설치 및 운영에 필요한 사항은 조례로 정한다.']])];
  const r = mandates(L, await home(), { delegationsFn: () => { throw new Error('판정 오류'); } });
  assert.deepEqual([r.items[0].kind, !!r.items[0].unsure, r.count], ['must', true, 1]);
  assert.ok(r.errors.some((e) => /판정 오류/.test(e)));
  const missed = mandates(L, await home(), { delegationsFn: () => [] });
  assert.deepEqual([missed.items[0].kind, !!missed.items[0].unsure], ['must', true]);
});

test('검토 9 — 시행령은 법 이름을 다 쓴 인용도 찾고, 다른 항만 가리키면 ‘먼저 정한 것’이라고 단정하지 않음', () => {
  const dec = law('생활시설 관리법 시행령', [['제5조', '기금', '① 법 제11조제1항에 따른 기금의 설치 장소는 …'], ['제6조', '기금2', '「생활시설 관리법」 제11조제5항에 따른 기금 운용은 …'], ['제8조', '기금3', '법 제11조에 따른 기금의 결산은 …']]);
  assert.deepEqual(decreeArticlesFor(dec, '제11조제5항').map((x) => [x.at, x.match]), [['제6조', 'exact'], ['제8조', 'jo'], ['제5조', 'otherHang']]);
  const only = law('생활시설 관리법 시행령', [['제5조', '기금', '① 법 제11조제1항에 따른 기금의 설치 장소는 …']]);
  const x = linkDecree({ items: [{ law: '생활시설 관리법', at: '제11조제5항', viaDecree: true }] }, [only]).items[0];
  assert.ok(!/먼저 정한 것/.test(x.decreeNote) && /직접 확인/.test(x.decreeNote), x.decreeNote);
  assert.equal(x.decree[0].at, '제5조', '다른 항이라도 버리지 않고 보인다(놓침 금지)');
});

test('검토 10 — 참고 조문을 모두 거절하면 다음 조례로, 작성례가 비면 빈 틀로', async () => {
  const { buildSkeleton } = await import('../src/delegate/skeleton.js');
  const d = buildSkeleton({ home: await home(), items: [{ id: 'M1', law: 'X법', at: '제6조', title: '시설 운영', kind: 'must', parts: ['운영'], on: true }],
    peers: [peer('가람광역시', '가람광역시 시설 조례', [['제5조', '시설 운영의 제한', '시장은 시설 이용을 제한할 수 있다.']], 'S1'), peer('다솜도', '다솜도 시설 조례', [['제8조', '시설 운영', '시설은 도지사가 운영한다.']], 'S2')] });
  assert.ok(d.articles.some((a) => a.title === '시설 운영' && a.basis.includes('S2')), JSON.stringify(d.articles.map((a) => a.title)));
  const d2 = buildSkeleton({ home: await home(), items: [{ id: 'M1', law: 'X법', at: '제6조', title: '복지기금', kind: 'must', parts: ['존속기한'], heads: [{ head: '복지기금', parts: ['존속기한'] }], on: true }] });
  assert.ok(d2.articles.some((a) => /존속기한/.test(a.title)), JSON.stringify(d2.articles.map((a) => a.title)));
});

test('검토 11 — 조 제목의 남의 기관 이름도 바꾸고, 우리 이름이 된 조례 인용과 자치구 이름은 확인 표시', async () => {
  const { buildSkeleton } = await import('../src/delegate/skeleton.js');
  const d = buildSkeleton({ home: await home(), items: [{ id: 'M1', law: 'X법', at: '제6조', title: '기금의 운용', kind: 'must', parts: ['운용'], on: true }],
    peers: [peer('부산광역시', '부산광역시 기금 조례', [['제7조', '부산광역시 기금의 운용', '「부산광역시 기금관리 기본 조례」에 따라 해운대구 시설에 지원한다.']], 'S1')] });
  const a = d.articles[1];
  assert.ok(!/부산/.test(a.title), a.title);
  assert.ok(a.marks.some((m) => m.kind === '조례 이름' && /대전광역시 기금관리 기본 조례/.test(m.where)));
  assert.ok(a.marks.some((m) => m.where === '해운대구'));
});

test('검토 12 — 시행령만 고르면 제정이유도 시행령 이름, 시행규칙 인용은 본법 인용과 섞지 않음', async () => {
  const { buildSkeleton } = await import('../src/delegate/skeleton.js');
  const { citingLabels } = await import('../src/delegate/compare.js');
  const d = buildSkeleton({ home: await home(), items: [{ id: 'M1', law: '생활시설 관리법 시행령', at: '제6조제4항', title: '선정', kind: 'must', parts: ['절차'], on: true }] });
  assert.ok(d.reason.startsWith('「생활시설 관리법 시행령」 제6조'), d.reason);
  const arts = [{ label: '제3조', title: '절차', text: '「생활시설 관리법」 제6조에 따른 절차' }, { label: '제4조', title: '서식', text: '「생활시설 관리법 시행규칙」 제6조에 따른 서식' }];
  assert.deepEqual([...citingLabels({ articles: arts }, { law: '생활시설 관리법 시행규칙', at: '제6조' })], ['제4조']);
});

test('검토 13 — 다른 지자체 후보가 없어도 우리 기관 조례가 그 조를 인용하면 개정으로 안내', async () => {
  const { findPeers } = await import('../src/delegate/peers.js');
  const ownOrd = { name: '대전광역시 주민편의 재원 조례', effective: '2024-01-01', articles: [{ label: '제1조', title: '목적', text: '이 조례는 「생활시설 관리법」 제4조제2항에 따라 재원에 필요한 사항을 규정함을 목적으로 한다.' }] };
  const lookups = {
    searchOrdinanceByTitle: async () => [],
    searchOrdinanceCandidates: async (law, o) => (o.region === '대전' ? [{ mst: 'own1', name: ownOrd.name, org: '대전광역시', effective: '2024-01-01' }] : []),
    getOrdinance: async (mst) => (mst === 'own1' ? ownOrd : null),
    searchOwnOrdinances: async () => [],
  };
  const r = await findPeers({ law: '생활시설 관리법', at: '제4조제2항', title: '재원', home: await home(), lookups, cacheDir: null, regions: ['부산'] });
  assert.deepEqual([r.action, r.existing], ['amend', '대전광역시 주민편의 재원 조례']);
});

test('검토 14 — 비교표는 제목에 없으면 본문에서 찾고, 같은 기관의 조례 둘은 칸을 따로', async () => {
  const { compareTable } = await import('../src/delegate/compare.js');
  const t = compareTable([{ id: 'M1', law: 'X법', at: '제9조', title: '기금', kind: 'must', parts: ['용도'] }], [
    peer('가람광역시', 'A조례', [['제3조', '재원 사용', '기금의 용도는 다음 각 호와 같다.']]),
    peer('가람광역시', 'B조례', [['제4조', '위원회', '위원회는 …']])]);
  assert.equal(t.orgs.length, 2);
  const row = t.rows.find((x) => x.id === 'M1' && !x.part);
  assert.deepEqual(Object.values(row.cells).map((c) => c.map((a) => a.label)), [['제3조'], []]);
});

test('검토 15ㆍ16ㆍ17 — 같은 조의 다른 항은 저장 결과를 같이 쓰고, 지역이 다르면 따로, 실패는 저장하지 않으며, 상한 오류면 멈춤', async () => {
  const { findPeers, newBudget } = await import('../src/delegate/peers.js');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const calls = { title: 0, get: 0 };
  let fail = false;
  const lookups = {
    searchOrdinanceByTitle: async (q, o) => { calls.title++; if (fail) throw new Error('오늘 이 서버의 법제처 조회 횟수 상한에 닿아 저장본만 씁니다.'); return [{ mst: `${o.region}1`, name: `${o.region} 생활시설 조례`, org: `${o.region}광역시`, effective: '2025-01-01' }]; },
    searchOrdinanceCandidates: async () => [],
    getOrdinance: async (mst) => { calls.get++; return { name: `${mst} 조례`, articles: [] }; },
    searchOwnOrdinances: async () => [],
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deleg-'));
  try {
    const common = { law: '생활시설 관리법', title: '생활시설', home: await home(), lookups, cacheDir: dir, day: '2026-12-16' };
    await findPeers({ ...common, at: '제11조제1항', regions: ['부산'] });
    const t1 = calls.title;
    await findPeers({ ...common, at: '제11조제5항', regions: ['부산', '부산'] });
    assert.equal(calls.title, t1, '같은 법ㆍ같은 지역은 항이 달라도 다시 부르지 않음');
    const r = await findPeers({ ...common, at: '제11조', regions: ['서울', '부산'] });
    assert.ok(calls.title > t1, '지역이 다르면 저장 결과를 쓰지 않음');
    assert.deepEqual(r.regions, ['서울', '부산']);
    fail = true;
    const budget = newBudget();
    const before = calls.title;
    const f = await findPeers({ ...common, at: '제11조', regions: ['대구', '인천', '광주'], budget });
    assert.equal(calls.title - before, 1, '상한 오류가 나면 나머지 지역은 부르지 않음');
    assert.ok(budget.capped && f.notes.some((n) => /상한/.test(n)));
    fail = false;
    const after = calls.title;
    await findPeers({ ...common, at: '제11조', regions: ['대구', '인천', '광주'] });
    assert.ok(calls.title > after, '실패한 결과는 저장하지 않아 다시 부름');
    // 한 실행의 예산은 맡긴 사항끼리 나눠 쓴다
    const b2 = newBudget(1);
    const g1 = await findPeers({ ...common, at: '제12조', title: '다른말', regions: ['울산', '세종'], budget: b2 });
    assert.equal(g1.fetched, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('검토 17 — 시행규칙만 읽고 시행령을 못 읽었으면 ‘시행령도 확인했습니다’라고 하지 않음', async () => {
  const { mandates } = await import('../src/delegate/mandate.js');
  const r = mandates([law('생활시설 관리법', []), law('생활시설 관리법 시행규칙', [])], await home());
  assert.ok(!/시행령도 확인했습니다/.test(r.note) && /시행령은 따로 확인하세요/.test(r.note), r.note);
});

test('맡은 단계 — 시ㆍ도와 시ㆍ군ㆍ구를 나란히 적은 문장은 시ㆍ도에서 숨기지 않고, 특별자치시ㆍ특별자치도ㆍ시ㆍ군ㆍ구만 적은 것은 광역시 몫으로 보지 않음', async () => {
  const { mandates } = await import('../src/delegate/mandate.js');
  const kind = async (text, org) => mandates([law('생활시설 관리법', [['제4조', '시설', text]])], await home(org)).items[0].kind;
  // 건축법 제43조제3항, 어촌ㆍ어항법 제36조, 주거기본법 시행령 제14조제3항의 꼴
  const both = '③ 시ㆍ도지사 또는 시장ㆍ군수ㆍ구청장은 관할 구역 내 공개공지등에 대한 점검 등 유지ㆍ관리에 관한 사항을 해당 지방자치단체의 조례로 정할 수 있다.';
  for (const org of ['대전광역시', '대전광역시 중구']) assert.equal(await kind(both, org), 'may', org);
  assert.equal(await kind('광역시ㆍ특별자치도 또는 시ㆍ군ㆍ구는 어항관리규정을 조례로 정하여야 한다.', '대전광역시'), 'must');
  assert.notEqual(await kind('③ 센터의 운영을 한국토지주택공사 또는 해당 시ㆍ도, 시ㆍ군ㆍ구의 조례로 정하는 기관에 위탁할 수 있다.', '대전광역시'), 'notOurs');
  assert.equal(await kind('1. 특별시, 광역시, 특별자치시, 도, 특별자치도 및 대도시의 조례로 정하는 비율 이상', '대전광역시'), 'cond', '쉼표로 여럿을 나란히 적은 것도 모두 본다');
  // 식품위생법 제43조제2항, 폐기물관리법 제14조제7항의 꼴 — 광역시ㆍ도는 아니고 자치구와 단층제는 맞다
  for (const t of ['② 제1항에 따른 제한 사항은 대통령령으로 정하는 범위에서 해당 특별자치시ㆍ특별자치도ㆍ시ㆍ군ㆍ구의 조례로 정한다.', '⑦ 특별자치시장, 특별자치도지사, 시장ㆍ군수ㆍ구청장은 조례로 정하는 바에 따라 종량제 봉투등의 판매를 대행하게 할 수 있다.']) {
    assert.equal(await kind(t, '대전광역시'), 'notOurs', t);
    assert.equal(await kind(t, '충청북도'), 'notOurs', t);
    assert.notEqual(await kind(t, '대전광역시 중구'), 'notOurs', t);
    assert.notEqual(await kind(t, '세종특별자치시'), 'notOurs', t);
  }
});

test('문장 나누기 — 괄호 안의 “다.”에서 자르지 않음(주어 없는 토막이 되고 맡은 단계와 담을 것을 잃음)', async () => {
  const { mandates } = await import('../src/delegate/mandate.js');
  const one = async (text, org) => { const r = mandates([law('생활시설 관리법', [['제4조', '시설', text]])], await home(org)).items; assert.equal(r.length, 1); return r[0]; };
  // 관광진흥법 시행규칙 제69조제2항의 꼴
  const fee = '② 법 제79조제3호에 따른 테마파크업의 허가에 관한 수수료는 해당 시ㆍ군ㆍ구(자치구를 말한다. 이하 같다)의 조례로 정한다.';
  assert.deepEqual([(await one(fee, '대전광역시')).kind, (await one(fee, '대전광역시')).sentence], ['notOurs', fee]);
  assert.equal((await one(fee, '대전광역시 중구')).kind, 'must');
  // 괄호 밖의 “다.”에서는 그대로 나눈다
  assert.equal((await one('① 시장은 시설을 둔다. 다만, 시설(공원을 제외한다. 이하 같다)의 운영은 조례로 정한다.', '대전광역시')).sentence, '다만, 시설(공원을 제외한다. 이하 같다)의 운영은 조례로 정한다.');
});

test('놓침 금지 — “조례로”와 “정한다” 사이에 할 일을 적은 위임도 맡긴 것으로 봄(맡긴 조문이 없다고 하지 않음)', async () => {
  const { mandates } = await import('../src/delegate/mandate.js');
  const one = async (text, org = '대전광역시') => mandates([law('생활시설 관리법', [['제4조', '시설', text]])], await home(org)).items[0];
  const kind = async (t, o) => (await one(t, o)).kind;
  // 지방자치법 제127조, 국민건강증진법 제8조의4제1항, 주택법 제35조제2항, 문화유산법 제13조제1항, 산업입지법 제39조의17제2항, 내수면어업법 제10조제2항의 꼴
  assert.equal(await kind('제127조(사업소) 지방자치단체는 대통령령으로 정하는 범위에서 그 지방자치단체의 조례로 사업소를 설치할 수 있다.'), 'may');
  assert.equal(await kind('① 지방자치단체는 필요하다고 인정하는 경우 조례로 다수인이 모이거나 오고가는 일정한 장소를 금주구역으로 지정할 수 있다.'), 'may');
  assert.equal(await kind('② 지방자치단체는 그 지역의 특성을 고려하여 조례로 구체적인 기준을 정할 수 있다.'), 'may');
  assert.equal(await kind('① 시ㆍ도지사는 국가유산청장과 협의하여 조례로 역사문화환경 보존지역을 정하여야 한다.'), 'must');
  assert.equal(await kind('② 녹지율은 100분의 50을 초과하는 범위에서 해당 시ㆍ도의 조례로 따로 정할 수 있다.'), 'may');
  assert.equal(await kind('② 우선순위를 시ㆍ도의 조례(한강의 경우에는 서울특별시의 조례를 말한다. 이하 같다)로 정할 수 있다.'), 'may');
  const r = mandates([law('생활시설 관리법', [['제4조', '시설', '② 지방자치단체는 조례로 시설을 설치할 수 있다.']])], await home());
  assert.deepEqual([r.count, r.note], [1, null]);
  // 이름을 댄 조례, 다른 단계 몫, 가리키기만 한 것은 예전과 같다
  assert.deepEqual([await kind('다만, 군의 도시ㆍ군계획조례로 따로 정할 수 있다.'), (await one('다만, 건축조례로 구체적인 기준을 정할 수 있다.')).named], ['named', '건축']);
  assert.equal(await kind('④ 시ㆍ군ㆍ구는 조례로 관리대상을 강화하여 정할 수 있다.'), 'notOurs');
  for (const t of ['② 특별회계는 법률이나 지방자치단체의 조례로 설치할 수 있다.', '① 법령이나 조례에 따라 심의를 거쳐야 하는 경우에는 이를 생략할 수 있다.', '② 조례로 용도지역별 건폐율을 정함에 있어서 필요한 경우에는 이를 세분할 수 있다.', '⑤ 조례로 설치 제한의 기준을 정할 때에는 그 의견을 들을 수 있다.']) assert.equal(await kind(t), 'ref', t);
});

test('세부 담을 것 — “또는”, “두는ㆍ있는”에서 끊어 “또”, “두”를 담을 것으로 적지 않고, 주어도 넣지 않음', () => {
  // 옥외광고물법 시행령 제20조제2항, 지방자치법 제103조제1항, 동물위생시험소법 제6조제4항, 건축법 제43조제3항, 도시정비법 제100조제2항
  assert.deepEqual(splitParts('② 광고물등의 표시방법 또는 배부방법은 시ㆍ도 조례로 정한다.').parts, ['표시방법', '배부방법']);
  assert.deepEqual(splitParts('① 지방의회에 두는 사무직원의 수는 인건비 등 대통령령으로 정하는 기준에 따라 조례로 정한다.').heads, [{ head: '사무직원', parts: ['수'] }]);
  assert.deepEqual(splitParts('④ 시험소 또는 지소에 두는 공무원의 직급과 정원은 해당 시ㆍ도의 조례로 정한다.').parts, ['직급', '정원']);
  assert.deepEqual(splitParts('③ 시ㆍ도지사 또는 시장ㆍ군수ㆍ구청장은 시설의 유지ㆍ관리에 관한 사항을 해당 지방자치단체의 조례로 정할 수 있다.').heads, [{ head: '시설', parts: ['유지', '관리'] }]);
  const etc = splitParts('② 제1항에 따른 공익 목적의 기준, 사용료 면제 대상 및 그 밖에 필요한 사항은 시ㆍ도조례로 정한다.');
  assert.deepEqual([etc.parts, etc.more], [['기준', '사용료 면제 대상'], true]);
  assert.deepEqual(splitParts('다만, 부시장을 복수로 두는 경우에는 그 자격기준을 조례로 정한다.').parts, []);
});

// ── 7단계: 한데 묶기(src/delegate/index.js), 화면 조각(src/report/delegate-html.js) ──
const FAKE_LAW = law('생활시설 관리법', [
  ['제3조', '생활시설의 관리', '① 시ㆍ도지사는 생활시설을 관리한다.'],
  ['제4조', '생활시설관리기금의 설치', '① 시ㆍ도지사는 생활시설관리기금을 설치한다.\n② 생활시설관리기금의 조성ㆍ용도 및 운용에 필요한 사항은 시ㆍ도의 조례로 정한다.'],
  ['제7조', '생활시설 이용 지원', '① 시ㆍ도는 조례로 정하는 바에 따라 이용료를 지원할 수 있다.'],
]);
const NO_DELEG_LAW = law('생활시설 기본법', [['제1조', '목적', '이 법은 생활시설에 관한 기본 사항을 정한다.'], ['제2조', '다른 법률과의 관계', '이 법은 다른 법령이나 조례에 따라 정한 사항에는 적용하지 아니한다.']]);
const kitLookups = (cands = []) => ({
  getLaw: async (n) => ({ '생활시설 관리법': FAKE_LAW, '생활시설 기본법': NO_DELEG_LAW }[n] ?? null),
  findLaw: async () => null,
  searchOrdinanceByTitle: async (q, o) => cands.filter((c) => c.region === o.region),
  searchOrdinanceCandidates: async () => [],
  getOrdinance: async (mst) => cands.find((c) => c.mst === mst)?.ord ?? null,
  searchOwnOrdinances: async () => [],
});

test('7단계 — 도우미 한 번: 꼭 담을 것은 켜고 잠금, 정할 수 있는 것은 꺼짐, 고른 조 밖은 지우지 않고 접고, 켜면 초안에 들어감', async () => {
  const { delegateKit, kitView, splitLawAt } = await import('../src/delegate/index.js');
  assert.deepEqual(splitLawAt('생활시설 관리법 제4조제2항'), { law: '생활시설 관리법', at: '제4조' });
  assert.deepEqual(splitLawAt('생활시설 관리법', '4조의2'), { law: '생활시설 관리법', at: '제4조의2' });
  const k = await delegateKit({ law: '생활시설 관리법', at: '제4조', home: await home(), lookups: kitLookups(), cacheDir: null, regions: ['부산'], verify: false });
  const v = kitView(k);
  assert.equal(v._tidy, undefined, '내부 칸은 내보내지 않음');
  const m2 = v.mandate.items.find((x) => x.at === '제4조제2항'), m7 = v.mandate.items.find((x) => x.at === '제7조제1항');
  assert.deepEqual([m2.kind, m2.on, m2.locked], ['must', true, true]);
  assert.deepEqual([m7.kind, !!m7.outside, m7.on], ['may', true, false], '고른 조 밖은 접어 두고 꺼 둠');
  assert.equal(v.peers.firstMade, true);
  assert.match(v.peers.message, /처음 만드는 조례입니다/);
  assert.ok(v.draft.articles.some((a) => /○/.test(a.text) || /기금/.test(a.title)), '다른 지자체가 없으면 작성례·빈 틀');
  assert.ok(v.cover.find((c) => c.id === m2.id).cover);
  // 켜면 초안에 들어간다(꼭 담을 것은 목록에 없어도 켜짐)
  const k2 = await delegateKit({ law: '생활시설 관리법', at: '제4조', on: [m7.id], home: await home(), lookups: kitLookups(), cacheDir: null, regions: ['부산'], verify: false });
  assert.ok(k2.mandate.items.find((x) => x.id === m2.id).on);
  assert.ok(k2.draft.articles.length > k.draft.articles.length, '켠 사항의 조가 늘어남');
});

test('7단계 — 맡긴 것이 없는 법은 위임조례 틀을 씌우지 않고 자치조례로 안내', async () => {
  const { delegateKit } = await import('../src/delegate/index.js');
  const { kitHtml } = await import('../src/report/delegate-html.js');
  const k = await delegateKit({ law: '생활시설 기본법', home: await home(), lookups: kitLookups(), cacheDir: null, regions: ['부산'], verify: false });
  assert.equal(k.noDelegation, true);
  assert.match(k.mandate.note, /이 법은 조례로 정하라고 맡긴 조문이 없습니다/);
  assert.equal(k.draft, undefined);
  const html = kitHtml(k, { app: true });
  assert.match(html, /data-dk="toEnact"/);
  assert.match(html, /맡긴 것으로 보지 않은 문장/, '조례를 가리키기만 한 문장도 접어 보임');
});

test('7단계 — 화면 조각: 네 칸, 확인 표시는 노란 바탕, 보고서에는 단추 없음, 한글 파일 끝에 붙임 한 쪽', async () => {
  const { delegateKit, writeKitHwpx, sourcesPage } = await import('../src/delegate/index.js');
  const { kitHtml, markText } = await import('../src/report/delegate-html.js');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const ord = { name: '가람광역시 생활시설관리기금 설치 및 운용 조례', effective: '2025-01-01', articles: [
    { label: '제1조', title: '목적', text: '이 조례는 「생활시설 관리법」 제4조에 따라 기금에 필요한 사항을 규정함을 목적으로 한다.' },
    { label: '제2조', title: '기금의 조성', text: '① 기금은 다음 각 호의 재원으로 조성한다.\n1. 출연금 5000만원\n2. 그 밖의 수입금' },
  ] };
  const cands = [{ region: '부산', mst: 'p1', name: ord.name, org: '가람광역시', effective: '2025-01-01', ord }];
  const k = await delegateKit({ law: '생활시설 관리법 제4조', home: await home(), lookups: kitLookups(cands), cacheDir: null, regions: ['부산'], verify: false });
  const html = kitHtml(k, { app: true });
  for (const t of ['법이 맡긴 일', '다른 지자체는 이렇게 만들었습니다', '우리 기관 초안', '점검 결과']) assert.ok(html.includes(t), t);
  assert.match(html, /data-dk="hwpx"/);
  assert.match(html, /<mark class="dk-mk"/, '숫자 확인 표시');
  assert.ok(!kitHtml(k).includes('data-dk='), '보고서에는 단추가 없음');
  assert.equal(markText('1. 출연금 5억원 <b>', [{ kind: '숫자', where: '5억원', why: 'x' }]), '1. 출연금 <mark class="dk-mk" title="숫자: x">5억원</mark> &lt;b&gt;');
  const page = sourcesPage(k.draft);
  assert.equal(page.rows.length, k.draft.articles.length + 1);
  assert.ok(page.notes.some((n) => /결재 전에 떼어/.test(n)));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-'));
  try {
    const { files } = await writeKitHwpx(k, dir, { home: await home(), author: {} });
    assert.match(path.basename(files.hwpx), /_검토필요\.hwpx$/);
    assert.ok(fs.statSync(files.hwpx).size > 1000 && fs.existsSync(files.notice));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('8단계 — MCP 도구 delegated_ordinance_kit: 읽기 전용, 고른 칸만, 초안 글은 write_enactment_hwpx에 그대로 넣는 꼴', async () => {
  const { handle } = await import('../src/mcp/server.js');
  const list = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
  const t = list.result.tools.find((x) => x.name === 'delegated_ordinance_kit');
  assert.ok(t, '도구 목록에 있음');
  assert.deepEqual(t.annotations, { readOnlyHint: true });
  assert.match(t.description, /write_enactment_hwpx/);
  assert.match(t.description, /start_draft_check/);
  const { kitTool } = await import('../src/mcp/delegate.js');
  const { delegateKit } = await import('../src/delegate/index.js');
  const run = (o) => delegateKit({ ...o, lookups: kitLookups(), cacheDir: null, regions: ['부산'] });
  const d = await kitTool({ jurisdiction: '대전광역시', law: '생활시설 관리법', article: '제4조' }, { delegateKit: run });
  assert.equal(d.지자체, '대전광역시');
  assert.ok(d.맡긴_일.some((x) => x.조문 === '제4조제2항' && x.초안에_넣음 && x.끌_수_없음));
  assert.equal(d.다른_지자체.처음_만드는_조례, true);
  assert.match(d.초안.글, /^제1조\(목적\) 이 조례는 「생활시설 관리법」/);
  assert.match(d.초안.글, /\n부칙\n이 조례는 공포한 날부터 시행한다\.$/);
  assert.match(d.다음, /write_enactment_hwpx/);
  assert.equal(JSON.stringify(d).includes('_tidy'), false, '내부 칸은 내보내지 않음');
  const none = await kitTool({ jurisdiction: '대전광역시', law: '생활시설 기본법' }, { delegateKit: run });
  assert.match(none.결과, /맡긴 조문이 없습니다/);
});

test('뼈대 — 줄을 잃은 본문은 조 머리를 떼고 항·호에서 줄을 바꾸고, 줄임말(“통합특별시장”)도 우리 말로 바꾸되 알린다', async () => {
  const { restoreBreaks, adoptText } = await import('../src/delegate/skeleton.js');
  assert.equal(restoreBreaks('제3조(기금운용관)① 지정한다.1. 기금운용관: 과장2. 출납원: 팀장② 2026. 1. 1. 부터 둔다.'), '① 지정한다.\n1. 기금운용관: 과장\n2. 출납원: 팀장\n② 2026. 1. 1. 부터 둔다.');
  assert.equal(restoreBreaks('① 가\n② 나'), '① 가\n② 나', '줄이 있으면 그대로');
  const h = await home();
  const r = adoptText('① 통합특별시장은 통합특별시 관할구역의 것을 정한다.', '전남광주통합특별시', h);
  assert.equal(r.text, '① 시장은 시 관할구역의 것을 정한다.');
  assert.ok(r.marks.some((m) => m.kind === '이름 바꿈'), '바꾼 것은 확인 표시');
  const d = adoptText('전남광주통합특별시(이하 “통합특별시”라 한다)의 통합특별시장', '전남광주통합특별시', h);
  assert.match(d.text, /^대전광역시\(이하 “시”라 한다\)의 시장$/);
  assert.equal(adoptText('부산광역시장은 부산광역시의 일을 한다.', '부산광역시', h).text, '대전광역시장은 대전광역시의 일을 한다.');
});

test('10단계 — 조례 만들기 도우미 단추: 알림판 새 위임 공백, 법이 바뀌었습니다의 새 법 위임 줄, 검진 보고서 위임 공백(서버에서 열 때만)', async () => {
  const fs = await import('node:fs');
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /gapsNew\.map\(\(g\) => row\('새 위임 공백'[^\n]*kitBtn\(g\.law, g\.label\)/);
  assert.match(app, /startsWith\('새 법이 조례에 맡겼습니다'\) \? kitBtn\(x\.ord, x\.at\)/);
  assert.match(app, /then\(restoreWork\)\.then\(kitFromQuery\)/);
  const { itemHtml } = await import('../src/report/checkup-items-view.js');
  const html = itemHtml({ id: 'g1', bucket: 2, n: 1, src: 'gap', tag: 'gap', where: '제4조제2항', prob: 'p', todo: 't', kit: { law: '생활시설 관리법', at: '제4조제2항' } });
  assert.match(html, /data-kit-law="생활시설 관리법" data-kit-at="제4조제2항"/);
  assert.ok(!/kit-go|조례 만들기 도우미/.test(html), '항목 HTML에는 단추가 없다(공개 사이트에서 안 보이게)');
  const rep = fs.readFileSync(new URL('../src/report/checkup-html.js', import.meta.url), 'utf8');
  assert.match(rep, /location\.protocol\)\) \[\]\.forEach\.call\(document\.querySelectorAll\('article\[data-kit-law\]'\)/);
  const site = fs.readFileSync(new URL('../scripts/site/app.js', import.meta.url), 'utf8');
  assert.ok(!/kit-go|delegate=/.test(site), '공개 사이트에는 넣지 않음');
});
