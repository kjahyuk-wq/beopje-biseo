/**
 * MCP 서버 안에서만 쓰는 긴 작업 — “시작 → 결과 조회”.
 * 메모리에만 두고 파일로 남기지 않는다(앱의 out/jobs와 섞이지 않게). 서버를 다시 켜면 사라진다.
 * 작업 번호는 “mcp-”로 시작하는 무작위 글자 — 앱의 작업 번호와 모양부터 다르다.
 */
import crypto from 'node:crypto';
import { currentRemote } from '../context.js';

export const MAX_RUNNING = 2;   // 한 사람(세션)이 한꺼번에 돌리는 작업 수
export const MAX_KEPT = 20;     // 한 사람 몫으로 기억해 두는 작업 수(끝난 것부터 지운다)
// 원격 서버를 여럿이 함께 쓸 때의 전체 상한 — 남이 많이 돌렸다고 내 결과가 사라지지 않게 사람마다 세고, 전체는 넉넉히(2026. 12. 24.)
export const MAX_RUNNING_ALL = 6;
export const MAX_KEPT_ALL = 200;
const ownerNow = () => currentRemote()?.owner ?? '';
export const KEEP_MS = 60 * 60 * 1000; // 끝난 작업은 한 시간 동안만 결과를 준다

const jobs = new Map();

/** 오래된 것 지우기 — 끝난 지 한 시간 지난 것, 그래도 많으면 끝난 것 가운데 오래된 것부터 */
function sweep(owner, now = Date.now()) {
  for (const [id, j] of jobs) if (j.finished && now - j.finished > KEEP_MS) jobs.delete(id);
  const all = [...jobs.values()], done = all.filter((j) => j.finished).sort((a, b) => a.finished - b.finished);
  let mine = all.filter((j) => j.owner === owner).length;
  for (const j of done) if (j.owner === owner && mine >= MAX_KEPT) { jobs.delete(j.id); mine--; }
  for (const j of done) { if (jobs.size < MAX_KEPT_ALL) break; jobs.delete(j.id); }
}

/**
 * 작업 시작 — fn(update)는 Promise를 돌려준다. update({ stage, pct })로 진행을 알린다.
 * @returns 작업 객체 { id, kind, status: 'running'|'done'|'failed', stage, pct, started, finished, result, error }
 */
export function startJob(kind, fn) {
  const owner = ownerNow();
  sweep(owner);
  const running = [...jobs.values()].filter((j) => j.status === 'running');
  if (running.length >= MAX_RUNNING_ALL || running.filter((j) => j.owner === owner).length >= MAX_RUNNING) return null;
  const job = { id: `mcp-${crypto.randomBytes(6).toString('hex')}`, owner, kind, status: 'running', stage: '시작', pct: 0, started: Date.now(), finished: null, result: null, error: null };
  jobs.set(job.id, job);
  const update = ({ stage, pct } = {}) => { if (stage) job.stage = stage; if (Number.isFinite(pct)) job.pct = Math.max(job.pct, Math.min(99, Math.round(pct))); };
  Promise.resolve().then(() => fn(update)).then(
    (result) => Object.assign(job, { status: 'done', stage: '끝', pct: 100, result, finished: Date.now() }),
    (error) => Object.assign(job, { status: 'failed', error, finished: Date.now() }),
  );
  return job;
}

export const getJob = (id) => jobs.get(String(id ?? '').trim()) ?? null;

/** 끝날 때까지(또는 ms만큼) 기다린다 */
export async function waitJob(job, ms) {
  const end = Date.now() + ms;
  while (job.status === 'running' && Date.now() < end) await new Promise((r) => setTimeout(r, Math.min(200, end - Date.now())));
  return job;
}

/** 시험용 — 기억한 작업을 모두 지운다 */
export const clearJobs = () => jobs.clear();
