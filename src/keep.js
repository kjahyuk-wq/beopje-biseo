/**
 * 작업 보관 기간 — 올린 파일·한글 파일·보고서(out/jobs)와 받은 AI 답(out/.cache/llm*)을 정한 날이 지나면 지운다.
 *   JOB_KEEP_DAYS   보관할 날 수(기본 90, 가장 짧게 30). 0이면 지우지 않음
 * 남기는 것: 도는 작업, 기관마다 가장 최근 건강검진(전국 현황·법령 개정 감시가 읽는다)
 * 이 기능을 처음 켠 날부터 14일은 아무것도 지우지 않는다 — 이미 쌓인 작업을 내려받을 틈(화면 작업 기록에 지울 날을 보인다)
 */
import fs from 'node:fs';
import path from 'node:path';

const DAY = 24 * 3600_000;
export const GRACE_DAYS = 14;
// 켠 때를 적는 파일 — 작업 폴더 옆에(out/jobs → out/jobs-keep.json). 작업 폴더 안에는 작업만 둔다
const markOf = (dir) => `${path.resolve(dir)}-keep.json`;

/** 보관할 날 수 — 0은 지우지 않음. 숫자가 아니거나 음수면 기본 90 */
export function keepDays(v = process.env.JOB_KEEP_DAYS) {
  const s = String(v ?? '').trim();
  if (s === '') return 90;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return 90;
  return n === 0 ? 0 : Math.max(30, Math.floor(n));
}

const readMark = (dir) => { try { return JSON.parse(fs.readFileSync(markOf(dir), 'utf8')) ?? {}; } catch { return {}; } };
const writeMark = (dir, v) => { try { fs.mkdirSync(path.dirname(markOf(dir)), { recursive: true }); fs.writeFileSync(markOf(dir), JSON.stringify(v)); } catch { /* 적지 못하면 다음에 다시 */ } };

/**
 * 유예를 세기 시작한 때 — 없으면 지금으로 적는다. 적지 못하면 지금(= 아직 지우지 않음)
 * 보관 기간을 줄이거나 껐다 켜면 그때부터 다시 14일을 센다 — 바꾼 날 예고 없이 한꺼번에 지워지지 않게(2026. 12. 24.)
 */
export function keepSince(dir, now = Date.now(), days = keepDays()) {
  const m = readMark(dir), ok = Number.isFinite(m.since) && m.since <= now;
  const shorter = ok && m.days != null && days > 0 && (m.days === 0 || days < m.days);
  if (ok && !shorter && m.days === days) return m.since;
  const since = ok && !shorter ? m.since : now;
  writeMark(dir, { ...m, since, days });
  return since;
}

/**
 * 지울 때마다 부른다 — 시계가 지난번보다 14일 넘게 앞으로 가 있으면 유예를 다시 센다(2026. 12. 24.).
 * PC 날짜가 잘못 맞춰진 것인지 오래 꺼 두었던 것인지 알 수 없어, 되돌릴 수 없는 지우기를 미룬다
 */
export function keepTicked(dir, now = Date.now()) {
  const m = readMark(dir);
  const jumped = Number.isFinite(m.tick) && now - m.tick > GRACE_DAYS * DAY;
  writeMark(dir, { ...m, ...(jumped ? { since: now } : {}), tick: now });
  return jumped;
}

const endOf = (j) => j.finished ?? j.started;

/** 작업 id → 지울 때(ms). 지우지 않는 작업은 들어 있지 않다 */
export function expiries(jobs, { days = keepDays(), since }) {
  const out = new Map();
  if (!days) return out;
  // 저장본으로만 한 검진은 전국 현황ㆍ법령 감시가 읽지 않는다 — 그 갈래(모르면 따로)마다 최근 것을 남긴다(2026. 12. 24.)
  const latest = new Map(), kindOf = (j) => `${j.org ?? ''}|${j.result?.checkup?.snapshot ?? ''}`;
  const checks = jobs.filter((j) => j.type === 'checkup' && j.status === 'done');
  for (const j of checks) if (!latest.has(kindOf(j)) || endOf(latest.get(kindOf(j))) < endOf(j)) latest.set(kindOf(j), j);
  // 최근 것이 아니게 된 때 = 같은 갈래의 다음 검진이 끝난 때. 그때부터 14일은 남겨 화면에 미리 알린다
  const replacedAt = (j) => Math.min(...checks.filter((x) => kindOf(x) === kindOf(j) && endOf(x) > endOf(j)).map(endOf));
  for (const j of jobs) {
    if (j.status === 'running' || !Number.isFinite(endOf(j)) || latest.get(kindOf(j)) === j) continue;
    const at = j.type === 'checkup' && j.status === 'done' ? replacedAt(j) : NaN;
    out.set(j.id, Math.max(endOf(j) + days * DAY, since + GRACE_DAYS * DAY, Number.isFinite(at) ? at + GRACE_DAYS * DAY : 0));
  }
  return out;
}

/** 지울 때가 된 작업을 폴더째 지우고 목록에서도 뺀다 → 지운 수. 도는 작업이 앞 작업의 파일을 읽을 수 있어 그동안은 쉰다 */
export function pruneJobs(jobs, dir, { days = keepDays(), now = Date.now(), since = keepSince(dir, now) } = {}) {
  if (!days || [...jobs.values()].some((j) => j.status === 'running')) return 0;
  let n = 0;
  for (const [id, at] of expiries([...jobs.values()], { days, since })) {
    if (at > now || !/^[a-f0-9]+$/.test(id)) continue;
    try { fs.rmSync(path.join(dir, id), { recursive: true, force: true }); jobs.delete(id); n++; } catch { /* 열려 있는 파일이면 다음에 다시 */ }
  }
  return n;
}

/**
 * 기록(job.json)이 깨졌거나 없어 화면에 나오지 않는 작업 폴더도 보관 기간이 지나면 지운다 → 지운 수(2026. 12. 24.)
 * 올린 파일이 담당자가 모르는 채 끝없이 남지 않게. 건강검진 결과가 든 폴더는 전국 현황이 읽으므로 둔다
 */
export function pruneOrphans(jobs, dir, { days = keepDays(), now = Date.now(), since = keepSince(dir, now) } = {}) {
  if (!days || now < since + GRACE_DAYS * DAY || [...jobs.values()].some((j) => j.status === 'running')) return 0;
  let names = [], n = 0;
  try { names = fs.readdirSync(dir); } catch { return 0; }
  const newest = (p) => fs.readdirSync(p, { withFileTypes: true }).reduce((m, e) => { const f = path.join(p, e.name); return Math.max(m, e.isDirectory() ? newest(f) : fs.statSync(f).mtimeMs); }, fs.statSync(p).mtimeMs);
  for (const id of names) {
    if (!/^[a-f0-9]+$/.test(id) || jobs.has(id)) continue;
    const p = path.join(dir, id);
    try {
      if (!fs.lstatSync(p).isDirectory() || fs.existsSync(path.join(p, 'output', 'checkup.json')) || newest(p) >= now - days * DAY) continue;
      fs.rmSync(p, { recursive: true, force: true }); n++;
    } catch { /* 다음에 다시 */ }
  }
  return n;
}

/** 받은 AI 답 가운데 보관 기간이 지난 파일을 지운다 → 지운 수 */
export function pruneAnswers(dirs, { days = keepDays(), since, now = Date.now() }) {
  if (!days || now < since + GRACE_DAYS * DAY) return 0;
  let n = 0;
  for (const d of dirs) {
    let names = [];
    try { names = fs.readdirSync(d); } catch { continue; }
    for (const f of names) {
      if (!/^[a-f0-9]{40}\.json(\.\d+\.tmp)?$/.test(f)) continue;
      const p = path.join(d, f);
      try { if (fs.statSync(p).mtimeMs < now - days * DAY) { fs.unlinkSync(p); n++; } } catch { /* 다음에 다시 */ }
    }
  }
  return n;
}
