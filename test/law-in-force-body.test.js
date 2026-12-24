// 법령 본문은 시행일 기준(eflaw)으로 읽는다 — 공포 기준(law) 본문에는 아직 시행되지 않은 개정이 섞여 온다(2026. 12. 23. 「평생교육법」 제20조의2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'law-in-force-'));
process.env.LAW_CACHE_DIR = dir;
process.env.LAW_OC = 'test';
delete process.env.LAW_OFFLINE;
delete process.env.LAW_CACHE_ANY;

const body = (jo20) => ({ 법령: { 기본정보: {}, 조문: { 조문단위: [
  { 조문여부: '조문', 조문번호: '1', 조문제목: '목적', 조문내용: '제1조(목적) 이 법은 …을 목적으로 한다.' },
  { 조문여부: '조문', 조문번호: '20', 조문가지번호: '2', ...jo20 },
] } } });
const LIVE = { 조문제목: '시설의 설치', 조문내용: '제20조의2(시설의 설치) 시설을 설치할 수 있다.' }, GONE = { 조문내용: '제20조의2 삭제 <2025.11.11>' };
let eflaw = 'ok';
globalThis.fetch = async (url) => {
  const p = new URL(url).searchParams;
  let v;
  if (/lawSearch/.test(url)) v = { LawSearch: { totalCnt: '1', law: [{ 법령ID: '1', 법령일련번호: p.get('query') === '가나교육법' ? '10' : '11', 법령명한글: p.get('query'), 시행일자: '20261203', 공포일자: '20260602' }] } };
  else if (p.get('target') === 'eflaw') {
    assert.equal(p.get('efYd'), '20261203');
    if (eflaw === 'down') throw new Error('연결 끊김');
    v = body(LIVE);
  } else v = body(GONE);
  return new Response(JSON.stringify(v), { status: 200 });
};
const { findLaw } = await import('../src/law/api.js');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('먼저 공포됐지만 아직 시행되지 않은 삭제를 “삭제된 조문”으로 읽지 않는다', async () => {
  const { law } = await findLaw('가나교육법');
  assert.equal(law.structure['20-2'].deleted, false);
  assert.match(law.articles.find((a) => a.joSub === 2).text, /설치할 수 있다/);
});

test('시행일 기준 본문을 받지 못하면 공포 기준 본문으로 잇는다', async () => {
  eflaw = 'down';
  const { law } = await findLaw('다라교육법');
  assert.equal(law.articles.length, 2);
  assert.equal(law.structure['20-2'].deleted, true);
});

test('지금은 있고 시행 예정 판에서 삭제되거나 번호가 밀리는 조를 가려낸다', async () => {
  const { soonIssue, ISSUE } = await import('../src/checkup/index.js');
  const a = (title, deleted = false) => ({ deleted, title, hangs: { 1: [] }, deletedParts: [], moks: {}, texts: {} });
  const loc = (jo, joSub = 0) => ({ jo, joSub, hang: 0, ho: 0, hoSub: 0, mok: 0 });
  assert.deepEqual(soonIssue({ structure: { '20-2': a('시설') } }, { structure: { '20-2': a('', true) } }, loc(20, 2)), { what: 'deletedArticle' });
  const now = { structure: { '1-4': a('예측 대상'), '1-5': a('센터') } }, next = { structure: { '1-4': a('첨단감시장비'), '1-5': a('예측 대상'), '1-6': a('센터') } };
  assert.deepEqual(soonIssue(now, next, loc(1, 4)), { what: 'moved', to: '제1조의5' });
  assert.equal(soonIssue(now, now, loc(1, 4)), null);
  assert.equal(soonIssue(now, { structure: { '1-4': a('예측 대상 등') } }, loc(1, 4)), null); // 제목만 다듬은 것
  assert.equal(ISSUE.soonGone.level, 'low');
});
