// 인용 뒤에 적은 제도 이름이 지금 법령에 없을 때(namedPart) — 그 법령의 지난 판에 그 조에 있던 이름이면 고쳐야 할 곳(renamedPart)으로 올린다.
// 학칙 「지방공무원 복무규정」 제7조의7제8항 “자녀돌봄휴가”: 2020. 1. 16. 시행 판까지 제8항, 2020. 10. 20. 개정으로 제5항이 끼워지며
// 제9항 “가족돌봄휴가”가 되었고 지금 제8항은 육아시간이다. 지난 판에도 없던 이름(조례가 알기 쉽게 붙인 이름)은 참고 그대로.
// 법제처 응답(out/.cache에 쌓이는 모양)을 흉내 낸 고정 입력으로, 인터넷·실제 저장본·AI 없이 돈다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cite-renamed-'));
process.env.LAW_CACHE_DIR = dir;
process.env.LAW_OC = 'test';
delete process.env.LAW_OFFLINE;
delete process.env.LAW_CACHE_ANY;

const NAME = '가상공무원 복무규정';
const search = (rows) => ({ LawSearch: { totalCnt: String(rows.length), law: rows } });
const row = (mst, eff, prom, kind = '일부개정') => ({ 법령ID: '990001', 법령일련번호: mst, 법령명한글: NAME, 시행일자: eff, 공포일자: prom, 제개정구분명: kind, 소관부처명: '가상부', 현행연혁코드: '연혁' });
const CIRC = '①②③④⑤⑥⑦⑧⑨⑩';
// 제7조의7(특별휴가) 본문 — hangs: [[항 글, [호 글…]]…]
const body = (hangs) => ({ 법령: { 기본정보: {}, 조문: { 조문단위: [
  { 조문여부: '조문', 조문번호: '7', 조문가지번호: '7', 조문제목: '특별휴가', 조문내용: '제7조의7(특별휴가)',
    항: hangs.map(([t, hos = []], i) => ({ 항번호: CIRC[i], 항내용: `${CIRC[i]} ${t}`, 호: hos.map((h, j) => ({ 호번호: `${j + 1}.`, 호내용: `${j + 1}. ${h}` })) })) },
] } } });
const SCHOOL = ['「영유아보육법」에 따른 어린이집, 「유아교육법」에 따른 유치원 및 「초ㆍ중등교육법」에 따른 학교의 공식 행사 또는 교사와의 상담에 참여하는 경우', '자녀의 병원 진료에 동행하는 경우'];
const H = {
  one: ['공무원의 특별휴가는 이 영에서 정하는 바에 따른다.'],
  baby: ['5세 이하의 자녀를 가진 공무원은 24개월의 범위에서 자녀돌봄, 육아 등을 위한 1일 최대 2시간의 육아시간을 받을 수 있다.'],
  babyNow: ['8세 이하 또는 초등학교 2학년 이하의 자녀를 가진 공무원은 36개월의 범위에서 자녀돌봄, 육아 등을 위한 1일 최대 2시간의 육아시간을 사용할 수 있다.'],
  child: ['자녀가 있는 공무원은 다음 각 호의 어느 하나에 해당하는 경우 연간 2일(자녀가 3명 이상인 경우에는 3일)의 범위에서 자녀돌봄휴가를 받을 수 있다.', SCHOOL],
  family: ['공무원은 다음 각 호의 어느 하나에 해당하는 경우 연간 10일의 범위에서 가족돌봄휴가를 사용할 수 있다.', [...SCHOOL, '부모 등 가족이 질병 등으로 돌봄이 필요한 경우']],
  mom: ['임신 중인 여성공무원은 1일 2시간의 범위에서 모성보호시간을 받을 수 있다.'],
  male: ['남성공무원은 배우자가 유산하거나 사산한 경우 3일의 유산휴가 또는 사산휴가를 사용할 수 있다.'],
  pad: (n) => [`제${n}항에 해당하는 휴가는 따로 정한다.`],
};
// 옛 판(2020. 1. 16. 시행): ⑦ 육아시간, ⑧ 자녀돌봄휴가 / 새 판(2020. 10. 20. 개정): ⑤ 끼움 — ⑧ 육아시간, ⑨ 가족돌봄휴가 / 현행 = 새 판과 같은 짜임
const OLD = body([H.one, H.pad(2), H.pad(3), H.pad(4), H.pad(5), H.mom, H.baby, H.child]);
const MID = body([H.one, H.pad(2), H.pad(3), H.pad(4), H.male, H.pad(6), H.mom, H.baby, H.family]);
const NOW = body([H.one, H.pad(2), H.pad(3), H.pad(4), H.male, H.pad(6), H.mom, H.babyNow, H.family]);

const routes = new Map();
const on = (k, v) => routes.set(k, v);

globalThis.fetch = async (url) => {

  const p = new URL(url).searchParams;
  const k = [p.get('target'), p.get('query') ?? 'MST=' + p.get('MST'), p.get('nw') ?? '', p.get('page') ?? ''].join('|');
  const v = routes.get(k) ?? (p.get('MST') ? { 법령: {} } : search([]));
  return new Response(JSON.stringify(v), { status: 200 });
};
on(`law|${NAME}||`, search([{ ...row('3000', '20261002', '20260929', '타법개정'), 현행연혁코드: '현행' }]));
on('law|MST=3000||', NOW);
on(`eflaw|${NAME}|1|1`, search([row('2002', '20201020', '20201020'), row('2001', '20200116', '20191231', '타법개정'), row('2000', '20190101', '20181231')]));
on('law|MST=2002||', MID);
on('law|MST=2001||', OLD);
on('law|MST=2000||', OLD);

const { findExactLaw, pastVersions, loadVersion } = await import('../src/law/api.js');
const { contentDrift, pastName, ISSUE } = await import('../src/checkup/index.js');
const { pastLine, checkupItems } = await import('../src/report/checkup-items.js');
const { issueBucket } = await import('../src/checkup/bucket.js');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const loc = (hang, ho = 0) => ({ jo: 7, joSub: 7, hang, ho, hoSub: 0, mok: 0 });
const CTX = '3. 「가상공무원 복무규정」 제7조의7제8항에 따른 자녀돌봄휴가를 사용하는 경우';

test('지난 판에 그 조에 있던 이름: 예전 자리·지금 자리·새 이름·바뀐 날을 찾는다 (학칙 자녀돌봄휴가)', async () => {
  const law = await findExactLaw(NAME);
  const d = contentDrift(law, loc(8), CTX);
  assert.deepEqual([d.word, d.known], ['자녀돌봄휴가', false]); // 지금은 참고(namedPart) 판정
  const versions = await pastVersions(law);
  assert.deepEqual(versions.map((v) => v.mst), ['2002', '2001', '2000']); // 늦게 시행된 것부터, 현행 판은 빼고
  const p = await pastName(law, loc(8), d.word, { versions, load: loadVersion });
  assert.deepEqual(p.was, { at: '제8항', effective: '2020-01-16' });
  assert.deepEqual(p.changed, { effective: '2020-10-20', promulgated: '2020-10-20', kind: '일부개정' });
  assert.deepEqual(p.now, { at: '제9항', name: '가족돌봄휴가', other: null });
  assert.equal(pastLine(p), '예전 제8항 자녀돌봄휴가 → 지금 제9항 가족돌봄휴가(2020. 10. 20. 개정)로 보입니다');
});

test('조례가 알기 쉽게 붙인 이름(지난 판에도 없던 이름)은 올리지 않는다 — 참고 그대로', async () => {
  const law = await findExactLaw(NAME);
  const ctx = '「가상공무원 복무규정」 제7조의7제8항에 따른 육아돌봄휴가를 쓰는 경우';
  const d = contentDrift(law, loc(8), ctx);
  assert.equal(d.word, '육아돌봄휴가');
  assert.equal(await pastName(law, loc(8), d.word, { versions: await pastVersions(law), load: loadVersion }), null);
});

test('지금 그 조의 다른 자리에 그 이름이 있으면(호 인용) 이름이 바뀐 것이 아니다 — 올리지 않는다', async () => {
  const law = await findExactLaw(NAME);
  // 제9항제1호를 인용하며 “가족돌봄휴가”라 적은 것: 그 호 글에는 없지만 제9항 머리말에 있다
  assert.equal(await pastName(law, loc(9, 1), '가족돌봄휴가', { versions: await pastVersions(law), load: loadVersion }), null);
});

test('놓침 금지: 지난 판을 받지 못하면 올리지도 지우지도 않는다(호출한 쪽이 참고로 둔다)', async () => {
  const law = await findExactLaw(NAME);
  assert.equal(await pastName(law, loc(8), '자녀돌봄휴가', { versions: [], load: loadVersion }), null);
  await assert.rejects(pastName(law, loc(8), '자녀돌봄휴가', { versions: [{ mst: 'x' }], load: async () => { throw new Error('저장본에 없음'); } }));
  // 볼 판 수 상한: 그보다 오래된 판에만 있던 이름은 찾지 못해 참고로 남는다
  assert.equal(await pastName(law, loc(8), '자녀돌봄휴가', { versions: await pastVersions(law), load: loadVersion, max: 1 }), null);
});

test('고쳐야 함 칸(1)에 짧은 한 줄과 이렇게 하세요 한 줄로 보인다', async () => {
  assert.equal(issueBucket(ISSUE.renamedPart.level), 1);
  assert.equal(issueBucket(ISSUE.namedPart.level), 3);
  const law = await findExactLaw(NAME);
  const past = await pastName(law, loc(8), '자녀돌봄휴가', { versions: await pastVersions(law), load: loadVersion });
  const o = { name: '가상시인재개발원 학칙', mst: 'elis:1', link: '', kind: '훈령', directive: true };
  const x = { type: 'renamedPart', ...ISSUE.renamedPart, law: NAME, current: NAME, where: '제7조의7제8항', link: '', ordinance: o, article: { label: '제8조', title: '생활태도' }, context: CTX, drift: { word: '자녀돌봄휴가', now: '⑧ …' }, past };
  const r = { home: { org: '가상시', level: 'sido' }, date: '2026-12-01', ordinances: 1, citations: 1, laws: 1, errors: [], covered: [], summary: { high: 0, medium: 0, byType: {} }, issues: [], gaps: [], directives: { source: 'ELIS', count: 1, kinds: {}, errors: [], lookupErrors: [], summary: {}, issues: [x] } };
  const it = checkupItems(r).find((i) => i.type === 'renamedPart');
  assert.equal(it.bucket, 1);
  assert.equal(it.lv, '고쳐야 함');
  assert.equal(it.prob, '인용한 제도의 이름이나 자리가 법령에서 바뀌었습니다.');
  assert.equal(it.todo, '인용 조항 번호와 제도 이름을 지금 법령에 맞게 고치세요.');
  assert.deepEqual(it.basis.find(([k]) => k === '지금 상태'), ['지금 상태', '예전 제8항 자녀돌봄휴가 → 지금 제9항 가족돌봄휴가(2020. 10. 20. 개정)로 보입니다']);
});

test('바뀐 자리를 같은 조에서 못 찾으면 그렇게 적는다', () => {
  assert.equal(pastLine({ word: '자녀돌봄휴가', was: { at: '제8항' }, changed: { promulgated: '2020-10-20', kind: '일부개정' }, now: null }),
    '예전 제8항 자녀돌봄휴가 — 지금 같은 조에는 이 제도의 자리가 보이지 않습니다(2020. 10. 20. 개정으로 바뀜)');
  assert.equal(pastLine({ word: '가나수당', was: { at: '제2항' }, changed: { promulgated: '2015-01-01', kind: '전부개정' }, now: { at: '제3항', name: null } }),
    '예전 제2항 가나수당 → 지금 제3항(2015. 1. 1. 전부개정)으로 보입니다');
});
