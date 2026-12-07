// verify_citations 판례 인용 확인(2026. 12. 4.) — 실제 AI·인터넷 없이 가짜 판례 목록으로 본다
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.fetch = async () => { throw new Error('시험: 인터넷 호출 금지'); };
const { verifyCitations, verifyOut } = await import('../src/mcp/verify.js');
const { citedCases } = await import('../src/mcp/case-cite.js');

// 법제처 응답 모양(2026. 12. 4. 실측)을 줄인 가짜 목록
const PREC = {
  '2016두57984': [{ caseNo: '2016두57984', court: '대법원', date: '20180515', type: '판결', name: '입찰참가자격제한처분취소', link: 'https://www.law.go.kr/LSW/precInfoP.do?precSeq=196010' }],
  '2009다66549': [{ caseNo: '2009다66549', court: '대법원', date: '20160519', type: '전원합의체 판결', name: '손해배상(기)', link: 'p2' }],
  '2018마123': [{ caseNo: '2018마123', court: '대법원', date: '20180515', type: '결정', name: '가처분', link: 'p3' }],
};
const DETC = { '2017헌바127': [{ caseNo: '2017헌바127', court: '헌법재판소', date: '20190411', type: '결정', name: '형법 제269조 제1항 등 위헌소원', link: 'd1' }] };
let calls = 0;
const lookups = {
  findPrecedent: async (no) => { calls++; return PREC[no] ?? []; },
  findConstDecision: async (no) => { calls++; return DETC[no] ?? []; },
  findLaw: async () => null, findAdminRule: async () => null,
};
const run = (text) => verifyCitations(text, { today: '2026-12-04', keyless: true, lookups });
const one = async (text) => { const r = await run(text); assert.equal(r.items.length, 1, JSON.stringify(r.items)); return r.items[0]; };

test('판례 인용 읽기: 법원·날짜·선고·전원합의체·판결/결정·“자” 결정·헌재 줄임말', () => {
  assert.deepEqual(citedCases('대법원 2016. 5. 19. 선고 2009다66549 전원합의체 판결')[0], { caseNo: '2009다66549', mark: '다', court: '대법원', date: '20160519', full: true, kind: '판결', shown: '대법원 2016. 5. 19. 선고 2009다66549 전원합의체 판결' });
  assert.equal(citedCases('헌재 2017헌바127 결정')[0].court, '헌법재판소');
  assert.equal(citedCases('대법원 2018. 5. 15.자 2018마123 결정')[0].date, '20180515');
  assert.equal(citedCases('(대법원 2016두57984)')[0].caseNo, '2016두57984');
  assert.equal(citedCases('서울고등법원 2015. 1. 15. 선고 2014누12345 판결')[0].court, '서울고등법원');
});

test('판례가 아닌 글자는 읽지 않는다(날짜, 법원·판결 말이 없는 번호)', () => {
  assert.deepEqual(citedCases('2024년 3월 1일부터 시행한다.'), []);
  assert.deepEqual(citedCases('제5조제2항 2024다 1'), []);
  assert.deepEqual(citedCases('예산 2026다목 3억원'), []);
});

test('맞는 판례는 ✓, 근거에 실제 법원·선고일·사건명, 원문 주소', async () => {
  const x = await one('대법원 2018. 5. 15. 선고 2016두57984 판결에 따르면 재량행위다.');
  assert.equal(x.status, 'ok');
  assert.match(x.evidence, /대법원 2018\. 5\. 15\. 선고 2016두57984 판결\(입찰참가자격제한처분취소\)/);
  assert.match(x.link, /precSeq=196010/);
});

test('선고일이 다르면 ⚠ 내용 다를 수 있음(AI가 날짜를 지어내는 흔한 경우)', async () => {
  const x = await one('대법원 2016. 5. 15. 선고 2016두57984 판결');
  assert.equal(x.status, 'drift');
  assert.match(x.why, /2016\. 5\. 15\..*2018\. 5\. 15\./);
});

test('전원합의체·판결/결정을 잘못 적으면 ⚠', async () => {
  assert.equal((await one('대법원 2016. 5. 19. 선고 2009다66549 전원합의체 판결')).status, 'ok');
  const a = await one('대법원 2018. 5. 15. 선고 2016두57984 전원합의체 판결');
  assert.equal(a.status, 'drift');
  assert.match(a.why, /전원합의체/);
  const b = await one('대법원 2018. 5. 15. 선고 2018마123 판결');
  assert.equal(b.status, 'drift');
  assert.match(b.why, /“결정”/);
});

test('헌재 결정은 헌재결정례에서 찾는다', async () => {
  assert.equal((await one('헌법재판소 2019. 4. 11. 2017헌바127 결정')).status, 'ok');
  const x = await one('헌재 2019. 4. 12. 2017헌바127 결정');
  assert.equal(x.status, 'drift');
  assert.match(x.why, /결정일/);
});

test('못 찾은 대법원 판례는 ✗로 단정하지 않고 ⚠ 판례 못 찾음, 하급심은 ? 확인 못 함', async () => {
  const top = await one('대법원 2023. 1. 12. 선고 2022두99999 판결');
  assert.equal(top.status, 'noCase');
  assert.match(top.why, /지어낸 사건번호일 수/);
  const low = await one('서울행정법원 2020. 1. 1. 선고 2019구합12345 판결');
  assert.equal(low.status, 'unknown');
  const out = verifyOut(await run('대법원 2022두99999 판결'), { today: '2026-12-04' });
  assert.match(out.요약, /⚠ 1/);
  assert.ok(out.한눈에[0].startsWith('⚠'));
});

test('법제처 조회가 실패하면 ? 확인 못 함, 같은 사건번호는 한 번만 찾는다', async () => {
  const bad = { ...lookups, findPrecedent: async () => { throw new Error('끊김'); } };
  const r = await verifyCitations('대법원 2018. 5. 15. 선고 2016두57984 판결', { today: '2026-12-04', keyless: false, lookups: bad });
  assert.equal(r.items[0].status, 'unknown');
  assert.match(r.items[0].why, /조회에 실패/);
  calls = 0;
  const r2 = await run('대법원 2018. 5. 15. 선고 2016두57984 판결\n위 대법원 2016두57984 판결의 취지');
  assert.equal(calls, 1);
  assert.equal(r2.items.length, 2);
});
