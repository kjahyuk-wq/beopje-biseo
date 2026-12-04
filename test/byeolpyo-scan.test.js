/**
 * 별표 글에 본문 검사를 그대로(src/checkup/byeolpyo-scan.js) — 인용(A)·옛 이름(B)·과태료 한도(C)
 * 가짜 별표 블록만 쓴다(법제처·AI 호출 없음).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { annexArticles, annexCitations, annexFineItems, storedBlocksOf } from '../src/checkup/byeolpyo-scan.js';
import { loadAnnexTables } from '../src/ordinance/annex.js';
import { orgRefsOf } from '../src/checkup/orgnames.js';

const P = (text) => ({ type: 'para', text });
const T = (...rows) => ({ type: 'table', rows: rows.map((r) => r.map((c) => (Array.isArray(c) ? c : [c]))) });

test('별표를 조처럼 — label은 “별표 N”, 칸 안에서 줄이 끊긴 법령 이름도 이어 읽는다', () => {
  const stored = { annexBlocks: [[P('[별표 2]'), P('과태료 부과기준(제9조 관련)'),
    T(['위반행위', '근거 법조문', '금액'], ['신고를 하지 않은 경우', ['「옥외광고물 등 관리', '법」 제20조'], '50만원']),
  ]] };
  const arts = annexArticles(stored);
  assert.deepEqual(arts.map((a) => a.label), ['별표 2']);
  assert.match(arts[0].text, /「옥외광고물 등 관리 법」 제20조/);
  const cs = annexCitations({ name: '대전광역시 옥외광고물 조례', mst: '1' }, stored);
  assert.ok(cs.length >= 1);
  assert.equal(cs[0].article.label, '별표 2', '결과 줄 위치가 별표');
  assert.equal(cs[0].name, '옥외광고물등관리법');
  assert.equal(cs[0].fromAnnex, true);
});

test('별표의 옛 기관 이름도 본문 검사(orgRefsOf)로 — 위치는 별표', () => {
  const dict = new Map([['자치행정과', { to: new Set(['행정자치과']), since: '2024-01-01', source: '대전광역시 행정기구 설치 조례 시행규칙' }]]);
  const arts = annexArticles({ annexBlocks: [[P('[별표 1]'), P('위원회 간사(제5조 관련)'), T(['구분', '간사'], ['인사위원회', '자치행정과장'])]] });
  const hits = orgRefsOf({ articles: arts }, dict);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].where, '별표 1');
});

const FINE = (amount) => [P('[별표]'), P('과태료 부과기준(제12조 관련)'), T(['위반행위', '과태료 금액'], ['허가 없이 점용한 경우', amount])];
const ORD = { name: '대전광역시 OO 조례', mst: '9', articles: [{ label: '제12조', title: '과태료', text: '제12조(과태료) 제5조를 위반한 자에게는 별표의 기준에 따라 과태료를 부과한다.' }] };

test('과태료 별표가 1천만원을 넘고 다른 근거 법률이 없으면 고쳐야 함(지방자치법 제34조제1항 원문을 붙인다)', async () => {
  const so = { annexes: [{ no: '1', title: '별표', flSeq: '77' }], annexFiles: [{ flSeq: '77', blocks: FINE('2,000만원') }] };
  const tables = await loadAnnexTables({ name: ORD.name, annexes: so.annexes }, { blocksOf: storedBlocksOf(so) });
  const items = annexFineItems(ORD, tables, []);
  assert.equal(items.length, 1);
  assert.equal(items[0].verdict, 'sure');
  assert.equal(items[0].where, '별표');
  assert.match(items[0].reason, /조례로써 1천만원 이하의 과태료를 정할 수 있다/);
});

test('과태료 조가 다른 법률을 근거로 적었으면 그 법 상한일 수 있어 확인 필요, 1천만원 이하는 올리지 않는다', async () => {
  const so = { annexes: [{ no: '1', title: '별표', flSeq: '78' }], annexFiles: [{ flSeq: '78', blocks: FINE('2,000만원') }] };
  const tables = await loadAnnexTables({ name: ORD.name, annexes: so.annexes }, { blocksOf: storedBlocksOf(so) });
  const cites = [{ display: '하천법', name: '하천법', article: { label: '제12조' } }];
  const items = annexFineItems(ORD, tables, cites);
  assert.equal(items[0].verdict, 'check');
  const small = { annexes: [{ no: '1', title: '별표', flSeq: '79' }], annexFiles: [{ flSeq: '79', blocks: FINE('50만원') }] };
  const t2 = await loadAnnexTables({ name: ORD.name, annexes: small.annexes }, { blocksOf: storedBlocksOf(small) });
  assert.deepEqual(annexFineItems(ORD, t2, []), []);
});

test('표를 이은 글의 “같은 법 제N조”는 앞 칸 법령을 잘못 가리킬 수 있어 별표에서는 쓰지 않고, 한 점 지시선(․)은 ㆍ로 읽는다', () => {
  const stored = { annexBlocks: [[P('[별표]'), P('위임사무(제2조 관련)'),
    T(['사무', '근거'], ['가. 산지전용', '「산림보호법」 제24조제2항'], ['나. 복구비 예치', '같은 법 제38조'], ['다. 발전시설', '「신에너지 및 재생에너지 개발․ 이용․보급 촉진법」 제2조'])]] };
  const cs = annexCitations({ name: '대전광역시 사무위임 조례', mst: '5' }, stored);
  assert.ok(cs.every((c) => !/같은/.test(c.via)), '같은 법 인용은 뺀다');
  assert.ok(cs.some((c) => c.name === '신에너지및재생에너지개발ㆍ이용ㆍ보급촉진법'), cs.map((c) => c.name).join(','));
});

test('개별 법률 상한은 그 법 과태료 조 전체의 가장 큰 상한과 맞대고(항마다 다름), 넘으면 고쳐야 함 — 원문 줄을 붙인다', async () => {
  const { lawCapFinder } = await import('../src/checkup/byeolpyo-scan.js');
  const law = { name: '옥외광고물법', link: 'https://example.test/law', structure: { '20-0': { title: '과태료', texts: {
    '1-': '① 다음 각 호의 어느 하나에 해당하는 자에게는 500만원 이하의 과태료를 부과한다.', '2-': '② 교육을 이수하지 아니한 자에게는 100만원 이하의 과태료를 부과한다.' } } } };
  const capOf = lawCapFinder(() => law);
  const cites = [{ display: '옥외광고물법', name: '옥외광고물법', article: { label: '별표' }, locs: [{ jo: 20, hang: 2 }] }];
  const mk = async (amount, seq) => {
    const so = { annexes: [{ no: '1', title: '별표', flSeq: seq }], annexFiles: [{ flSeq: seq, blocks: FINE(amount) }] };
    return loadAnnexTables({ name: ORD.name, annexes: so.annexes }, { blocksOf: storedBlocksOf(so) });
  };
  assert.deepEqual(annexFineItems(ORD, await mk('500만원', '81'), cites, capOf), [], '②만 인용했어도 ① 500만원 안');
  const [x] = annexFineItems(ORD, await mk('600만원', '82'), cites, capOf);
  assert.equal(x.verdict, 'sure');
  assert.match(x.target, /제20조제1항/);
  assert.match(x.reason, /500만원 이하의 과태료를 부과한다/);
});

test('별표 인용 등급: 법령 이름이 통째로 바뀐 것(renamed)만 본문처럼 고쳐야 함, 조·항·호를 맞댄 것은 확인 필요 (2026. 12. 3.)', async () => {
  const { annexLevel, ANNEX_SURE_TYPES } = await import('../src/checkup/byeolpyo-scan.js');
  assert.deepEqual([...ANNEX_SURE_TYPES], ['renamed']);
  assert.equal(annexLevel('renamed', 'high'), 'high');
  for (const t of ['deletedArticle', 'missingArticle', 'deletedPart', 'notFound', 'localMissing', 'movedPart', 'renamedPart']) assert.equal(annexLevel(t, 'high'), 'medium', t);
  // 낮추기만 한다 — 원래 확인 필요·참고인 것은 그대로(빼지 않음)
  assert.equal(annexLevel('missingPart', 'medium'), 'medium');
  assert.equal(annexLevel('soleHang', 'low'), 'low');
});
