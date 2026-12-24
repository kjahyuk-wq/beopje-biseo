// 작업 보관 기간(src/keep.js) — 지울 것만 지우고, 처음 켠 뒤 14일은 지우지 않는다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { keepDays, keepSince, keepTicked, expiries, pruneJobs, pruneOrphans, pruneAnswers } from '../src/keep.js';

const DAY = 86400_000, now = Date.UTC(2027, 5, 1);
const old = now - 91 * DAY, long = now - 400 * DAY;
const setup = (list) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keep-'));
  const jobs = new Map(list.map((j) => [j.id, { status: 'done', type: 'review', org: '가', ...j }]));
  for (const id of jobs.keys()) { fs.mkdirSync(path.join(dir, id, 'output'), { recursive: true }); fs.writeFileSync(path.join(dir, id, 'output', 'x.hwpx'), 'x'); }
  return { dir, jobs, left: () => fs.readdirSync(dir).filter((n) => /^[a-f0-9]+$/.test(n)).sort() };
};

test('보관할 날 수 — 기본 90, 0은 끔, 30보다 짧게는 안 됨, 잘못 적으면 기본', () => {
  assert.deepEqual([undefined, '', '0', '5', '120', '-3', '구십'].map((v) => keepDays(v ?? '')), [90, 90, 0, 30, 120, 90, 90]);
});

test('90일이 지난 작업만 폴더째 지운다', () => {
  const s = setup([{ id: 'aa', started: old, finished: old }, { id: 'bb', started: now - 89 * DAY }, { id: 'cc', started: old, status: 'error' }]);
  assert.equal(pruneJobs(s.jobs, s.dir, { days: 90, since: long, now }), 2);
  assert.deepEqual(s.left(), ['bb']); assert.deepEqual([...s.jobs.keys()], ['bb']);
});

test('기관마다 가장 최근 건강검진은 오래돼도 남긴다', () => {
  const s = setup([{ id: 'a1', type: 'checkup', started: old - DAY }, { id: 'a2', type: 'checkup', started: old }, { id: 'b1', type: 'checkup', org: '나', started: old - DAY }, { id: 'a3', type: 'checkup', status: 'error', started: old + DAY / 2 }]);
  pruneJobs(s.jobs, s.dir, { days: 90, since: long, now });
  assert.deepEqual(s.left(), ['a2', 'b1']);
});

test('처음 켠 뒤 14일은 지우지 않고, 지울 때를 미리 알린다', () => {
  const s = setup([{ id: 'aa', started: long }]);
  assert.equal(pruneJobs(s.jobs, s.dir, { days: 90, now }), 0); // 처음 — 켠 때를 적는다
  assert.equal(keepSince(s.dir, now + DAY), now);
  assert.equal(expiries([...s.jobs.values()], { days: 90, since: now }).get('aa'), now + 14 * DAY);
  assert.equal(pruneJobs(s.jobs, s.dir, { days: 90, now: now + 13 * DAY }), 0);
  assert.equal(pruneJobs(s.jobs, s.dir, { days: 90, now: now + 14 * DAY }), 1);
});

test('도는 작업이 있으면 쉬고, 0이면 아무것도 지우지 않는다', () => {
  const s = setup([{ id: 'aa', started: old }, { id: 'bb', started: now, status: 'running' }]);
  assert.equal(pruneJobs(s.jobs, s.dir, { days: 90, since: long, now }), 0);
  s.jobs.get('bb').status = 'done';
  assert.equal(pruneJobs(s.jobs, s.dir, { days: 0, since: long, now }), 0);
  assert.equal(pruneJobs(s.jobs, s.dir, { days: 90, since: long, now }), 1);
});

test('받은 AI 답은 답 파일만, 기간이 지난 것만 지운다', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'keep-llm-'));
  const a = 'a'.repeat(40) + '.json', b = 'b'.repeat(40) + '.json';
  for (const [f, t] of [[a, old], [b, now], ['메모.json', old]]) { fs.writeFileSync(path.join(d, f), '{}'); fs.utimesSync(path.join(d, f), new Date(t), new Date(t)); }
  assert.equal(pruneAnswers([d, path.join(d, '없음')], { days: 90, since: now - DAY, now }), 0);
  assert.equal(pruneAnswers([d], { days: 90, since: long, now }), 1);
  assert.deepEqual(fs.readdirSync(d).sort(), [b, '메모.json'].sort());
});

test('저장본 검진이 나중에 끝나도 전국 현황이 읽는 검진을 남긴다', () => {
  const s = setup([{ id: 'a1', type: 'checkup', started: old, result: { checkup: { snapshot: false } } }, { id: 'a2', type: 'checkup', started: now - DAY, result: { checkup: { snapshot: true } } }]);
  pruneJobs(s.jobs, s.dir, { days: 90, since: long, now });
  assert.deepEqual(s.left(), ['a1', 'a2']);
});

test('새 검진에 밀려난 검진은 그때부터 14일 남긴다', () => {
  const s = setup([{ id: 'a1', type: 'checkup', started: old }, { id: 'a2', type: 'checkup', started: now - DAY }]);
  assert.equal(expiries([...s.jobs.values()], { days: 90, since: long }).get('a1'), now - DAY + 14 * DAY);
  assert.equal(pruneJobs(s.jobs, s.dir, { days: 90, since: long, now }), 0);
});

test('보관 기간을 줄이거나 시계가 크게 건너뛰면 14일 유예를 다시 센다', () => {
  const { dir } = setup([]);
  assert.equal(keepSince(dir, long, 90), long);
  assert.equal(keepSince(dir, now, 120), long);
  assert.equal(keepSince(dir, now, 30), now);
  assert.equal(keepTicked(dir, now), false);
  assert.equal(keepTicked(dir, now + DAY), false);
  assert.equal(keepSince(dir, now + DAY, 30), now);
  assert.equal(keepTicked(dir, now + 366 * DAY), true);
  assert.equal(keepSince(dir, now + 366 * DAY, 30), now + 366 * DAY);
});

test('기록이 깨져 화면에 없는 작업 폴더도 기간이 지나면 지운다 — 건강검진 결과와 새 폴더는 둔다', () => {
  const s = setup([{ id: 'aa', started: now }]);
  const put = (id, f, t) => { const p = path.join(s.dir, id, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'); for (let q = p; q !== s.dir; q = path.dirname(q)) fs.utimesSync(q, new Date(t), new Date(t)); };
  put('b1', 'input/의안.hwpx', old); put('b2', 'input/의안.hwpx', now); put('b3', 'output/checkup.json', old); put('메모', 'x', old);
  assert.equal(pruneOrphans(s.jobs, s.dir, { days: 90, since: now - DAY, now }), 0);
  assert.equal(pruneOrphans(s.jobs, s.dir, { days: 90, since: long, now }), 1);
  assert.deepEqual(s.left(), ['aa', 'b2', 'b3']); assert.ok(fs.existsSync(path.join(s.dir, '메모')));
});
