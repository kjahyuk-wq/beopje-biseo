// 앞선 수정의 회귀와 한글 파일 점검에서 나온 것 (2026. 12. 24.)
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DEPTS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'depts-'));
const { loadDepts, saveDepts, replyOf, replyCount } = await import('../src/checkup/dept-map.js');
const { pointsWithout } = await import('../src/ordinance/place-check.js');
const { numberAddenda } = await import('../src/ordinance/render.js');
const { eulReul } = await import('../src/ordinance/josa.js');

test('부서 회신: 근거 없이 적어 둔 옛 파일도 그대로 보이고, 새 회신이 오면 바뀐다', () => {
  fs.writeFileSync(path.join(process.env.DEPTS_DIR, '옛시.json'), JSON.stringify({ names: { '가 조례': ['총무과'] }, rows: {}, replies: { '가 조례|제1조|ㄱ|총무과': '개정 예정', '나 조례|제2조|ㄴ|회계과': '검토 중' } }));
  const x = { name: '가 조례', where: '제1조', prob: 'ㄱ', basis: '법 제3조', dept: '총무과' };
  const m = loadDepts('옛시');
  assert.deepEqual([replyCount(m), replyOf(m)(x), replyOf(m)({ ...x, dept: '회계과' })], [2, '개정 예정', '']);
  saveDepts('옛시', { names: {}, rows: {}, replies: [['가 조례|제1조|ㄱ|법 제3조', '총무과', ['개정 완료', '개정 예정']]] });
  const n = loadDepts('옛시');
  assert.deepEqual([replyCount(n), replyOf(n)(x), replyOf(n)({ name: '나 조례', where: '제2조', prob: 'ㄴ', basis: '', dept: '회계과' })], [2, '개정 완료', '검토 중']);
});

test('지시 빼기: 뺀 지시의 낱말이 들어 있어도 다른 자리의 주요내용은 남긴다', () => {
  const drop = [{ target: '제4조제1항', find: '관리운영비' }], keep = [{ target: '제4조제4항' }];
  const stay = '관리운영비를 지원받은 자에게 자료 제출을 요구할 수 있도록 함(안 제4조제4항 신설)';
  assert.deepEqual(pointsWithout([stay, '용어를 고침(안 제4조제1항)', '“관리운영비”를 고침(안 제4조)', '시장이 조사함'], keep, drop), [stay, '시장이 조사함']);
  assert.deepEqual(pointsWithout(['가(안 제5조의2)', '나(안 제5조)'], [{ target: '제5조의2' }], [{ target: '제5조제2항' }]), ['가(안 제5조의2)']);
});

test('부칙 특례 문장에도 제목이 붙고, 숫자 없는 단위 뒤 조사가 맞다', () => {
  assert.match(numberAddenda(['이 조례는 공포한 날부터 시행한다.', '제5조제2항의 개정규정에도 불구하고 2027년 12월 31일까지는 100분의 50을 감면한다.'])[1], /^제2조\(적용 특례\) 제5조제2항의/);
  assert.deepEqual([eulReul('km'), eulReul('kg'), eulReul('10km')], ['를', '을', '를']);
});

test('띄어쓰기만 고치는 지시 둘이면 대비표와 맞는다', async () => {
  const { runAmend } = await import('../src/amend-cli.js');
  const e = (find, replace) => ({ type: 'replace', target: '제7조제2항', find, replace, why: '띄어쓰기 정비' });
  const { pkg } = await runAmend({ query: '대전광역시인재개발원 시설사용료 징수조례', edits: { edits: [e('별표1', '별표 1'), e('별표2', '별표 2')] }, outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'sp-')), log: () => {} });
  assert.ok(!pkg.warnings.some((w) => /자체 대조 오류/.test(w)), pkg.warnings.join('\n'));
});

test('붙여 쓴 제명: 더 긴 말의 앞부분은 떼지 않고 ‘및’은 뗀다', async () => {
  const src = fs.readFileSync(new URL('../src/enact/reference.js', import.meta.url), 'utf8');
  const re = new RegExp(src.match(/\.replace\(\/(\(에관한.*?)\/g, ' \$1 '\)/)[1], 'g');
  const cut = (s) => s.replace(/및/g, ' 및 ').replace(re, ' $1 ').replace(/\s+/g, ' ').trim();
  assert.equal(cut('체육진흥기금조성및운용'), '체육 진흥 기금 조성 및 운용');
  assert.equal(cut('교육감소속지방공무원정원'), '교육감소속지방공무원정원');
  assert.equal(cut('대전과학산업진흥원설립및운영'), '대전과학산업진흥원 설립 및 운영');
  assert.equal(cut('청년기본'), '청년 기본');
});

test('의견: 쓰다 끊긴 줄 뒤의 의견도 남고, 못 본 의견이 있으면 결정을 멈춘다', async () => {
  const { readEvents, submitOpinion, decide, REASONS } = await import('../src/opinions.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'op-')), org = '시험시';
  const id = `i${'a'.repeat(12)}`;
  const items = new Map([[id, { label: '가 조례', basis: [] }]]);
  const reason = Object.keys(REASONS)[0];
  submitOpinion(org, { item: id, reason, text: '첫째' }, { items, dir });
  const f = path.join(dir, org, 'events.jsonl');
  fs.appendFileSync(f, '{"seq":2,"kind":"opin');
  submitOpinion(org, { item: id, reason, text: '둘째' }, { items, dir });
  submitOpinion(org, { item: id, reason, text: '셋째' }, { items, dir });
  const ev = readEvents(org, { dir });
  assert.deepEqual(ev.map((e) => e.text), ['첫째', '둘째', '셋째']);
  assert.equal(new Set(ev.map((e) => e.seq)).size, 3);
  assert.throws(() => decide(org, { item: id, action: 'reject', why: '검토함', seen: 2 }, { who: '총괄', items, dir }), /의견이 바뀌었습니다/);
  assert.equal(decide(org, { item: id, action: 'reject', why: '검토함', seen: 3 }, { who: '총괄', items, dir }).event.kind, 'reject');
});

test('MCP: 법 이름에 조를 붙여 적어도, 보이지 않는 글자가 섞여도, 이름이 길어도 읽는다', async () => {
  const { callTool } = await import('../src/mcp/tools.js');
  await assert.rejects(callTool('ordinance_checkup_detail', { jurisdiction: '대전광역시', ordinance: '「」' }), /이름/);
  const d = await callTool('find_delegation_clauses', { jurisdiction: '대전광역시', law: '「건축법」 제5조' });
  assert.equal(d.찾은_법령 ?? d.법령, '건축법');
  assert.ok(!/찾지 못했습니다/.test((await callTool('verify_citations', { text: '「\u0000건축법\u200b」 제5조' })).결과 ?? ''));
});

test('영향 지도: 못 읽은 자치법규가 있으면 없다고 하지 않는다', async () => {
  const { callTool } = await import('../src/mcp/tools.js');
  const o = await callTool('ordinance_impact', { law: '건축법', jurisdiction: '대전 서구' });
  if (o.읽지_못한_자치법규 && !o.영향받는_자치법규_수) assert.match(o.결과, /확인하지 못했습니다/);
  if (o.읽지_못한_자치법규) assert.doesNotMatch(o.찾은_방법, /전체를 읽어/);
});
