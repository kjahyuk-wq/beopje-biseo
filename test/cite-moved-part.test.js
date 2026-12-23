// 없는 항·호(missingPart) — 그 법령의 지난 판에서 인용한 자리의 글을 찾아, 지금 다른 번호에 거의 그대로 있으면 번호가 밀린 것(movedPart, 고쳐야 함)으로 올린다.
//   서울시립대학교 운영에 관한 조례 제9조①: 「교육공무원법」 제11조의5제4항 — 2025. 3. 18. 개정(2025. 9. 19. 시행)으로 제11조의5가 새로 들어오며
//   원래 조(양성평등을 위한 임용계획의 수립 등)가 제11조의6이 되었다(조가 밀림).
//   서울특별시 도시숲 등의 조성 및 관리에 관한 조례 제13조①제2호: 「도시숲법」 제12조제2항제1호부터 제3호까지 — 2024. 1. 23. 개정으로
//   ② 진단조사가 끼워져 승인 항이 ③이 되었다(조는 그대로, 항만 밀림).
// 못 찾거나 연혁을 받지 못하면 지금처럼 확인 필요. 법제처 응답을 흉내 낸 고정 입력으로, 인터넷·실제 저장본·AI 없이 돈다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cite-moved-'));
process.env.LAW_CACHE_DIR = dir;
process.env.LAW_OC = 'test';
delete process.env.LAW_OFFLINE;
delete process.env.LAW_CACHE_ANY;

const EDU = '가상교육공무원법', FOREST = '가상도시숲법';
const RULE = '가상징계규정';
const search = (rows) => ({ LawSearch: { totalCnt: String(rows.length), law: rows } });
const row = (name, id, mst, eff, prom, kind = '일부개정') => ({ 법령ID: id, 법령일련번호: mst, 법령명한글: name, 시행일자: eff, 공포일자: prom, 제개정구분명: kind, 소관부처명: '가상부', 현행연혁코드: '연혁' });
const CIRC = '①②③④⑤⑥⑦⑧⑨⑩';
// arts: [[조, 가지, 제목, [[항 글, [호 글…]]…]]…]
const body = (arts) => ({ 법령: { 기본정보: {}, 조문: { 조문단위: arts.map(([jo, sub, title, hangs]) => ({
  조문여부: '조문', 조문번호: String(jo), 조문가지번호: sub ? String(sub) : '', 조문제목: title, 조문내용: `제${jo}조${sub ? '의' + sub : ''}(${title})`,
  항: hangs.map(([t, hos = []], i) => ({ 항번호: CIRC[i], 항내용: `${CIRC[i]} ${t}`, 호: hos.map((h, j) => ({ 호번호: `${j + 1}.`, 호내용: `${j + 1}. ${h}` })) })),
})) } } });

// 「가상교육공무원법」 — 옛 판: 제11조의4(임용권자), 제11조의5(양성평등) / 지금: 제11조의5(부정행위자) 끼움, 양성평등은 제11조의6
const A114 = [11, 4, '대학 교원의 임용권자', [['대학 교원은 해당 대학의 장이 임용한다.'], ['임용 절차는 대통령령으로 정한다.']]];
const EQUAL = [
  ['국가 및 지방자치단체는 대학 교원 임용에서 양성평등을 위하여 노력하여야 한다.'],
  ['대학의 장은 특정 성별에 편중되지 아니하도록 3년마다 교원 임용계획을 수립하여야 한다.'],
  ['교육부장관은 제2항에 따른 계획의 이행 실적을 매년 평가하여 공표할 수 있다.'],
  ['국립대학의 교원의 성별 구성에 관한 연도별 목표 비율은 대통령령으로 정하고, 공립대학의 경우에는 해당 지방자치단체의 조례로 정한다.'],
];
const EDU_OLD = body([A114, [11, 5, '양성평등을 위한 임용계획의 수립 등', [...EQUAL, ['대학은 교원 임용 현황을 매년 누리집에 공개한다.']]]]);
const EDU_NOW = body([A114,
  [11, 5, '대학 교원 임용 부정행위자에 대한 조치', [['임용권자는 부정한 방법으로 임용된 사람의 임용을 취소하여야 한다.'], ['부정행위에 가담한 사람은 5년간 임용될 수 없다.'], ['그 밖에 필요한 사항은 대통령령으로 정한다.']]],
  [11, 6, '양성평등을 위한 임용계획의 수립 등', EQUAL]]);

// 「가상도시숲법」 제12조 — 옛 판: ② 승인(호 1~3) / 지금: ② 진단조사 끼움, 승인은 ③
const APPROVE = ['지방자치단체의 장 외의 자가 다음 각 호의 어느 하나에 해당하는 행위를 하려면 관할 지방자치단체의 장의 승인을 받아야 한다.',
  ['가로수를 심거나 옮겨심는 행위', '가로수를 제거하는 행위', '가로수의 가지치기를 하는 행위']];
const F1 = ['가로수의 조성ㆍ관리는 해당 도로를 관리하는 지방자치단체의 장이 한다.'];
const FLAST = ['그 밖에 가로수의 조성ㆍ관리에 필요한 사항은 산림청장이 정하여 고시한다.'];
const FOREST_OLD = body([[12, 0, '가로수의 조성ㆍ관리', [F1, APPROVE, FLAST]]]);
const FOREST_NOW = body([[12, 0, '가로수의 조성ㆍ관리', [F1, ['지방자치단체의 장은 가로수의 생육 상태를 확인하기 위하여 정기적으로 진단조사를 실시하여야 한다.'], APPROVE, FLAST]]]);

// 「가상징계규정」 — 옛 판: 제1조의2(정의, 항 하나에 호 둘) / 지금: 제1조의2(적용 범위) 끼움, 정의는 제1조의3 (서울 의회 규칙의 「지방공무원 징계 및 소청 규정」)
const DEF = [['이 영에서 사용하는 용어의 뜻은 다음과 같다.', ['"중징계"란 파면ㆍ해임ㆍ강등 또는 정직을 말한다.', '"경징계"란 감봉 또는 견책을 말한다.']]];
const RULE_OLD = body([[1, 2, '정의', DEF]]);
const RULE_NOW = body([[1, 2, '적용 범위', [['이 영은 지방공무원의 징계에 적용한다.']]], [1, 3, '정의', DEF]]);

const routes = new Map();
const on = (k, v) => routes.set(k, v);
globalThis.fetch = async (url) => {
  const p = new URL(url).searchParams;
  const k = [p.get('target'), p.get('query') ?? 'MST=' + p.get('MST'), p.get('nw') ?? '', p.get('page') ?? ''].join('|');
  const v = routes.get(k) ?? (p.get('MST') ? { 법령: {} } : search([]));
  return new Response(JSON.stringify(v), { status: 200 });
};
on(`law|${EDU}||`, search([{ ...row(EDU, '880001', '5000', '20261120', '20260519'), 현행연혁코드: '현행' }]));
on('law|MST=5000||', EDU_NOW);
// 지금 판(2026. 11. 20. 시행)보다 앞서 2025. 3. 18. 개정(2025. 9. 19. 시행)에서 조가 밀렸다 — 바로 앞 판(4002)도 이미 지금 모양
on(`eflaw|${EDU}|1|1`, search([row(EDU, '880001', '4002', '20250919', '20250318'), row(EDU, '880001', '4001', '20240920', '20240319'), row(EDU, '880001', '4000', '20200101', '20191231')]));
on('law|MST=4002||', EDU_NOW);
on('law|MST=4001||', EDU_OLD);
on('law|MST=4000||', EDU_OLD);
on(`law|${FOREST}||`, search([{ ...row(FOREST, '880002', '7000', '20240724', '20240123'), 현행연혁코드: '현행' }]));
on('law|MST=7000||', FOREST_NOW);
on(`eflaw|${FOREST}|1|1`, search([row(FOREST, '880002', '6000', '20210605', '20200604', '제정')]));
on('law|MST=6000||', FOREST_OLD);

on(`law|${RULE}||`, search([{ ...row(RULE, '880003', '9000', '20131212', '20131211'), 현행연혁코드: '현행' }]));
on('law|MST=9000||', RULE_NOW);
on(`eflaw|${RULE}|1|1`, search([row(RULE, '880003', '8000', '20130323', '20130323')]));
on('law|MST=8000||', RULE_OLD);

const { findExactLaw, pastVersions, loadVersion } = await import('../src/law/api.js');
const { checkLoc, pastSpot, ISSUE } = await import('../src/checkup/index.js');
const { movedLine, checkupItems } = await import('../src/report/checkup-items.js');
const { planFixes } = await import('../src/checkup/fix.js');
const { issueBucket } = await import('../src/checkup/bucket.js');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const L = (jo, joSub, hang, ho = 0) => ({ jo, joSub, hang, ho, hoSub: 0, mok: 0 });
const EDU_CTX = '① 「가상교육공무원법」 제11조의5제4항에 따른 교원의 성별 구성에 관한 연도별 목표비율은 별표와 같이 한다.';
const FOREST_CTX = '2. 법 제12조제2항제1호부터 제3호까지에 따른 승인에 관한 사항';
const spot = async (name, loc, ctx, o = {}) => { const law = await findExactLaw(name); return pastSpot(law, loc, ctx, { versions: await pastVersions(law), load: loadVersion, ...o }); };

test('조가 밀림: 예전 제11조의5제4항 → 지금 제11조의6제4항 (서울시립대 조례)', async () => {
  const law = await findExactLaw(EDU);
  assert.equal(checkLoc(law, L(11, 5, 4)), 'missingPart'); // 지금은 확인 필요(없는 항·호)
  const m = await spot(EDU, L(11, 5, 4), EDU_CTX);
  assert.equal(m.was.at, '제11조의5제4항');
  assert.equal(m.now.at, '제11조의6제4항');
  assert.deepEqual(m.changed, { effective: '2025-09-19', promulgated: '2025-03-18', kind: '일부개정' });
  assert.ok(m.now.words.includes('목표비율') && m.now.words.includes('성별'));
  assert.equal(movedLine(m), '예전 제11조의5제4항 → 지금 제11조의6제4항(2025. 3. 18. 개정)으로 보입니다');
});

test('항만 밀림, 호를 인용: 예전 제12조제2항 → 지금 제12조제3항 (서울 도시숲 조례)', async () => {
  const law = await findExactLaw(FOREST);
  assert.equal(checkLoc(law, L(12, 0, 2, 1)), 'missingPart');
  for (const ho of [1, 3]) {
    const m = await spot(FOREST, L(12, 0, 2, ho), FOREST_CTX);
    assert.equal(m.was.at, '제12조제2항');
    assert.equal(m.now.at, '제12조제3항');
    assert.equal(movedLine(m), '예전 제12조제2항 → 지금 제12조제3항(2024. 1. 23. 개정)으로 보입니다');
  }
});

test('다른 조로 간 호: 그 조에 항이 하나뿐이면 항 번호를 붙이지 않는다 — 예전 제1조의2제1호 → 지금 제1조의3제1호', async () => {
  const m = await spot(RULE, L(1, 2, 0, 1), '「가상징계규정」 제1조의2제1호에서 정한 중징계의 대상에 속한다고 판단되는 경우');
  assert.equal(m.was.at, '제1조의2제1호');
  assert.equal(m.now.at, '제1조의3제1호');
  assert.equal(movedLine(m), '예전 제1조의2제1호 → 지금 제1조의3제1호(2013. 12. 11. 개정)로 보입니다');
});

test('못 찾음: 지난 판에도 없던 번호, 지난 판에 있었지만 지금 닮은 자리가 없는 것은 확인 필요 그대로(null)', async () => {
  assert.equal(await spot(EDU, L(11, 5, 9), EDU_CTX), null); // 원래 없던 항
  assert.equal(await spot(EDU, L(11, 5, 5), '「가상교육공무원법」 제11조의5제5항에 따른 임용 현황 공개'), null); // 정말 없어진 항
  assert.equal(await spot(FOREST, L(12, 0, 2, 4), FOREST_CTX), null); // 원래 없던 호
});

test('연혁 없음: 지난 판을 받지 못하면 확인 필요 그대로(null 또는 오류 — 부르는 쪽이 잡는다)', async () => {
  const law = await findExactLaw(EDU);
  assert.equal(await pastSpot(law, L(11, 5, 4), EDU_CTX, { versions: [], load: loadVersion }), null);
  await assert.rejects(pastSpot(law, L(11, 5, 4), EDU_CTX, { versions: [{ mst: 'x' }], load: async () => { throw new Error('저장본에 없음'); } }));
  assert.equal(await pastSpot(law, L(11, 5, 4), EDU_CTX, { versions: [{ mst: 'y' }], load: async () => ({ structure: {} }) }), null);
});

test('고쳐야 함 칸(1)에 정한 문구로 보이고, 정비안은 자동으로 바꾸지 않고 사람이 고칠 목록으로', async () => {
  assert.equal(issueBucket(ISSUE.movedPart.level), 1);
  assert.equal(issueBucket(ISSUE.missingPart.level), 2);
  const moved = await spot(EDU, L(11, 5, 4), EDU_CTX);
  const o = { name: '가상시립대학교 운영에 관한 조례', mst: '1', link: '', kind: '조례' };
  const x = { type: 'movedPart', ...ISSUE.movedPart, law: EDU, current: EDU, where: '제11조의5제4항', link: '', ordinance: o, article: { label: '제9조', title: '대학교 교원 임용의 양성평등' }, context: EDU_CTX, moved };
  const r = { home: { org: '가상시', level: 'sido' }, date: '2026-12-02', ordinances: 1, citations: 1, laws: 1, errors: [], covered: [], summary: { high: 1, medium: 0, byType: {} }, issues: [x], gaps: [] };
  const it = checkupItems(r).find((i) => i.type === 'movedPart');
  assert.equal(it.bucket, 1);
  assert.equal(it.lv, '고쳐야 함');
  assert.equal(it.prob, '인용한 조항 번호가 법령 개정으로 바뀌었습니다.');
  assert.equal(it.todo, '인용 조항 번호를 지금 법령에 맞게 고치세요.');
  assert.deepEqual(it.basis.find(([k]) => k === '지금 상태'), ['지금 상태', '예전 제11조의5제4항 → 지금 제11조의6제4항(2025. 3. 18. 개정)으로 보입니다']);
  const plan = planFixes([x]);
  assert.equal(plan.groups.length, 0);
  assert.equal(plan.manual[0], x);
});

test('이어진 인용의 조각(“항제”ㆍ“조의”)은 핵심 낱말로 쓰지 않는다', async () => {
  const { citeKeywords } = await import('../src/checkup/index.js');
  assert.deepEqual(citeKeywords('2. 영 제40조의3제1항제1호부터 제5호까지의 경우', L(40, 3, 1, 1)), []);
  assert.deepEqual(citeKeywords('영 제16조의4제1항 및 제16조의5제2항제1호가목에 따른 금연지도원 별지 제3호서식', L(16, 4, 1)), ['금연지도원']);
});

test('바뀐 날: 한 판에 시행일이 여럿이면 그 조의 시행일, 같은 날 시행된 전부개정이 있으면 그 개정 (지방자치법 제104조 → 제117조)', async () => {
  const text = '지방자치단체의 장은 조례나 규칙으로 정하는 바에 따라 그 권한에 속하는 사무 중 조사ㆍ검사 업무를 법인에 위탁할 수 있다.';
  const st = (jo) => ({ [`${jo}-0`]: { hangs: { 1: [] }, texts: { '1-': text }, deletedParts: [] }, '9-0': { hangs: { 1: [] }, texts: { '1-': '전혀 다른 글이다.' }, deletedParts: [] } });
  const law = { effective: '2026-01-01', promulgated: '2025-06-01', kind: '일부개정', structure: st(117) };
  const versions = [
    { mst: 'c', effective: '2022-01-13', promulgated: '2021-01-12', kind: '전부개정' },
    { mst: 'b', effective: '2021-10-19', promulgated: '2021-10-19', kind: '일부개정' },
    { mst: 'a', effective: '2019-12-25', promulgated: '2019-12-24', kind: '타법개정' }];
  const go = (vs, starts) => pastSpot(law, L(104, 0, 1), '「가상법」 제104조제1항에 따라', { versions: vs, load: async (v) => (v.mst === 'a' ? { structure: st(104) } : { structure: st(117), articleStarts: v.mst === 'b' ? starts : {} }) });
  const late = { 제117조: '2022-01-13' };
  assert.deepEqual((await go(versions, late)).changed, { effective: '2022-01-13', promulgated: '2021-01-12', kind: '전부개정' });
  assert.deepEqual((await go(versions.slice(1), late)).changed, { effective: '2022-01-13', promulgated: '2021-10-19', kind: '일부개정' });
  assert.deepEqual((await go(versions, {})).changed, { effective: '2021-10-19', promulgated: '2021-10-19', kind: '일부개정' });
});
