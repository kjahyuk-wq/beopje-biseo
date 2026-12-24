// 조례 고치기·만들기 흐름 점검에서 나온 것 (2026. 12. 24.)
process.env.LAW_OFFLINE = '1';
process.env.LLM_REPLAY = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// 위 설정이 먼저 먹도록 정적 import를 쓰지 않는다(정적이면 LAW_OFFLINE보다 먼저 불려 PC의 최신 자료로 돈다)
const { billTextPlaces, pointsWithout } = await import('../src/ordinance/place-check.js');
const { coverage } = await import('../src/delegate/cover.js');

const hall = (row) => ({ type: 'annex_replace', target: '별표 1', row, find: '20,000원', replace: '25,000원' });

test('지시를 빼면 주요내용에서 그 항목만 덜고, 남은 지시를 빠졌다고 하지 않는다', () => {
  const pts = ['대강당 사용료를 20,000원에서 25,000원으로 인상함(안 별표 1)', '소강당 사용료를 20,000원에서 25,000원으로 인상함(안 별표 1)', '경과조치를 둠(안 부칙 제2조)'];
  const left = pointsWithout(pts, [hall('소강당')], [hall('대강당')]);
  assert.deepEqual(left, pts.slice(1));
  const gone = (mainPoints) => billTextPlaces({ mainPoints }, new Set(['제1조']), [hall('대강당')], new Set(), [hall('소강당')]).filter((x) => x.kind === 'gone').length;
  assert.equal(gone(left), 0);
  assert.equal(gone(['대강당과 소강당 사용료를 올림(안 별표 1)']), 1, '뺀 행을 함께 말하는 항목은 알린다');
  assert.deepEqual(pointsWithout(['제명을 바꿈', '수강료를 고침(안 제3조)', '용어를 고침(안 제5조)'], [{ target: '제5조', find: '가나' }], [{ target: '제3조', find: '다라' }]), ['제명을 바꿈', '용어를 고침(안 제5조)']);
});

test('초안에서 끈 맡긴 일은 다른 조에 같은 낱말이 있어도 담음이 아니다', () => {
  const item = { id: 'a', law: '가법', at: '제38조제2항', title: '특화지역의 운영', kind: 'may', parts: ['운영'] };
  const d = { articles: [{ jo: 1, title: '센터', text: '센터를 운영한다.' }] };
  assert.equal(coverage([{ ...item, on: false }], d)[0].cover, '빠짐');
  assert.equal(coverage([{ ...item, on: true }], d)[0].cover, '담음');
});

test('도우미 초안: 기관장 줄임말은 처음 나올 때 정하고, 정하지 않은 “법”은 확인 표시', async () => {
  const { runDelegateKit } = await import('../src/delegate/index.js');
  const { kit } = await runDelegateKit({ law: '분산에너지 활성화 특별법', at: null, on: null, outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'dk-')), log: () => {} });
  const all = kit.draft.articles.map((a) => a.text).join('\n');
  assert.equal(all.split('대전광역시장(이하 “시장”이라 한다)').length, 2);
  assert.ok(kit.draft.articles.some((a) => a.marks.some((m) => m.kind === '약칭 확인' && m.where === '법')));
});

test('예시 안내(README)의 “이 개정에 맞춰 고치기”가 저장된 AI 답으로 된다', async () => {
  const { runAmend } = await import('../src/amend-cli.js');
  const { searchOrdinanceByTitle } = await import('../src/law/api.js');
  const { upstreamCheck } = await import('../src/upstream/index.js');
  const o = (await searchOrdinanceByTitle('인재개발원', { region: '대전', scope: 'city' })).find((x) => /시설사용료/.test(x.name));
  const l = (await upstreamCheck(o.mst)).laws.find((x) => /^혁신도시/.test(x.name));
  const when = `${l.revision.effective.split('-').map((x, i) => (i ? +x : x)).join('. ')}. ${l.revision.future ? '시행 예정' : '시행'}`;
  const r = await runAmend({ query: o.mst, intent: `「${l.name}」 개정(${when})에 맞춰 이 조례에서 고쳐야 할 곳을 정비한다.`, upstream: l.name, outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'am-')), log: () => {} });
  assert.match(r.draft.summary, /고칠 곳이 없습니다/);
});
