// 기관 설정 — 입력 검사·사용 현황 (서버 없이)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBasics, checkProcedure, checkLlm, checkHours, usage, llmPublic } from '../src/admin.js';
import { resolveHome } from '../src/home.js';

test('기관 설정: 기관 기본값 — 기관 이름은 정식 이름으로, 공고번호는 앞부분만', () => {
  assert.equal(checkBasics({ org: '대전시', noticeHead: '대전광역시 입법예고' }, resolveHome).value.org, '대전광역시');
  assert.ok(checkBasics({ org: '없는시' }, resolveHome).errors.length);
  assert.ok(checkBasics({ org: '대전광역시', noticeHead: '대전광역시 입법예고 제2026-1호' }, resolveHome).errors.length);
});

test('기관 설정: 절차 — 날수·날짜 순서를 검사하고 일정은 심의회 날짜순', () => {
  const ok = checkProcedure({ source: '안내', stages: [{ title: '사전심사', council: 110, board: 90, items: '요청\n심사' }, { title: '방침결정', council: 100, board: 80 }],
    schedule: { rows: [{ board: '2026-12-03', pre: '2026-09-04', review1: '2026-09-18' }, { board: '2026-10-01', pre: '2026-07-03' }] } }, '대전광역시');
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.value.stages[0].items, ['요청', '심사']);
  assert.deepEqual(ok.value.stages[1].items, ['방침결정']); // 할 일을 비우면 단계 이름
  assert.deepEqual(ok.value.schedule.rows.map((r) => r.board), ['2026-10-01', '2026-12-03']);
  assert.equal(ok.value.schedule.year, 2026);
  const bad = checkProcedure({ stages: [{ title: '가', council: 90 }, { title: '나', council: 100 }, { title: '', council: 'x' }],
    schedule: { rows: [{ board: '2026-12-03', pre: '2026-12-20' }, { board: '2026/12/03' }] } }, '대전광역시');
  assert.ok(bad.errors.some((e) => /앞 단계/.test(e)));
  assert.ok(bad.errors.some((e) => /제목이 비었/.test(e)));
  assert.ok(bad.errors.some((e) => /빠릅니다/.test(e)));
  assert.ok(bad.errors.some((e) => /형식이 틀립니다/.test(e)));
});

test('기관 설정: AI 모델 — OpenAI 호환은 주소·모델 필요, 키는 비우면 전에 넣은 것, 화면에는 키를 보내지 않음', () => {
  assert.ok(checkLlm({ provider: 'openai', model: 'gemma3:12b' }).errors.length);
  assert.ok(checkLlm({ provider: 'openai', model: 'gemma3:12b', baseURL: 'file:///etc' }).errors.length);
  const prev = { provider: 'openai', baseURL: 'http://localhost:11434/v1', apiKey: 'k1' };
  assert.equal(checkLlm({ provider: 'openai', model: 'm', baseURL: 'http://localhost:11434/v1' }, prev).value.apiKey, 'k1');
  assert.equal(checkLlm({ provider: 'openai', model: 'm', baseURL: 'http://other.example/v1' }, prev).value.apiKey, null); // 주소가 바뀌면 전 키를 보내지 않음
  assert.ok(checkProcedure({ stages: [{ title: '가', council: '1e2' }], schedule: { rows: [{ board: '2026-02-30' }] } }, '대전광역시').errors.length >= 2);
  assert.equal(checkLlm({ provider: 'anthropic' }, prev).value.apiKey, null); // 공급자가 바뀌면 전 키를 쓰지 않음
  assert.deepEqual(llmPublic({ provider: 'openai', model: 'm', baseURL: 'u', apiKey: 'secret' }), { provider: 'openai', model: 'm', baseURL: 'u', hasKey: true });
});

test('기관 설정: 사용 현황 — 이번 달·전체, 정비안은 자치법규 수로, 줄인 시간', () => {
  const now = new Date('2026-10-06T12:00:00+09:00');
  const t = (s) => new Date(s).getTime();
  const jobs = [
    { type: 'review', status: 'done', started: t('2026-10-02T10:00:00+09:00') },
    { type: 'review', status: 'done', started: t('2026-09-20T10:00:00+09:00') },
    { type: 'review', status: 'error', started: t('2026-10-03T10:00:00+09:00') },
    { type: 'fix', status: 'done', started: t('2026-10-05T10:00:00+09:00'), result: { fix: { packages: 28 } } },
  ];
  const u = usage(jobs, { review: 2, amend: 3, enact: 8, delegation: 1, checkup: 0, fix: 1 }, now);
  const r = Object.fromEntries(u.rows.map((x) => [x.type, x]));
  assert.equal(r.review.done, 2); assert.equal(r.review.month, 1); assert.equal(r.review.failed, 1);
  assert.equal(r.fix.units, 28);
  assert.equal(u.savedHours, 2 * 2 + 28);
  assert.equal(u.savedHoursMonth, 2 + 28);
  assert.ok(checkHours({ review: 200 }).errors.length);
  assert.equal(checkHours({ review: '' }).value.review, 2);
});
