/** 전국 저장본에서 한 지자체만 읽기 — 한 곳을 물어도 243곳을 메모리에 올려 원격 서버가 꺼지던 것(2026. 12. 24.) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { ROOT } from '../src/config.js';
import { packStats, snapshotResult, STATS_SNAPSHOT, STATS_SNAPSHOT_META } from '../src/checkup/stats.js';

test('묶은 저장본: 통째로 풀면 같은 JSON, 자리표로 한 곳만 읽어도 같은 내용', () => {
  const head = { from: '2026-12-01', to: '2026-12-24', main: '2026-12-24' };
  const results = ['가시', '나군', '다구'].map((org, i) => ({ home: { org }, n: i, text: '글,' }));
  const { buf, at } = packStats(head, results);
  assert.equal(zlib.gunzipSync(buf).toString('utf8'), JSON.stringify({ ...head, results }));
  for (const r of results) assert.deepEqual(JSON.parse(zlib.gunzipSync(buf.subarray(at[r.home.org][0], at[r.home.org][0] + at[r.home.org][1])).toString('utf8').replace(/,$/, '')), r);
});

test('저장소의 저장본: 자리표가 파일과 맞고, 모든 지자체 조각이 전체를 푼 것과 같다', () => {
  const meta = JSON.parse(fs.readFileSync(STATS_SNAPSHOT_META, 'utf8'));
  assert.equal(meta.size, fs.statSync(STATS_SNAPSHOT).size);
  const { results } = JSON.parse(zlib.gunzipSync(fs.readFileSync(STATS_SNAPSHOT)).toString('utf8'));
  assert.equal(Object.keys(meta.at).length, results.length);
  for (const r of results) assert.deepEqual(snapshotResult(r.home.org), r);
  assert.equal(snapshotResult('없는시'), null);
  assert.equal(snapshotResult('constructor'), null);
});

test('한 곳을 물을 때 전국을 메모리에 올리지 않는다(힙 상한 150MB로도 된다)', { skip: fs.existsSync(path.join(ROOT, 'out', 'stats')) && '이 PC에서 돌린 전국 검진 파일이 있어 재지 않음' }, () => {
  const url = pathToFileURL(path.join(ROOT, 'src', 'checkup', 'stats.js')).href;
  // 리눅스의 maxRSS는 실행 직전 부모(전국을 푼 이 시험)의 메모리까지 셀 때가 있다 — 자식만의 최고값(VmHWM)으로 재고, 없는 운영체제는 maxRSS로
  const peak = `(() => { try { return Number(fs.readFileSync('/proc/self/status', 'utf8').match(/VmHWM:\\s*(\\d+)/)[1]); } catch { return process.resourceUsage().maxRSS; } })()`;
  const code = `import fs from 'node:fs'; const s = await import(${JSON.stringify(url)}); const r = s.batchResult('대전광역시'); s.snapshotSigungu('경기도'); console.log(r.home.org, Math.round(${peak} / 1024), Math.round(process.resourceUsage().maxRSS / 1024));`;
  const out = execFileSync(process.execPath, ['--max-old-space-size=150', '--input-type=module', '-e', code], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, JOBS_DIR: path.join(ROOT, 'out', '없는폴더') } });
  assert.match(out, /^대전광역시 /);
  assert.ok(Number(out.trim().split(' ')[1]) < 250, out);
});
