#!/usr/bin/env node
/**
 * 위임조례 만들기 도우미 정답지 채점 — 사례별 통과·실패와 까닭, 묶음별 통과율을 표로 낸다.
 *
 *   node scripts/gold-delegate.js                전체
 *   node scripts/gold-delegate.js 시행령          사례 번호·묶음·제목에 이 글이 든 것만
 *   node scripts/gold-delegate.js --show c-01    그 사례의 실제 결과(맡긴 사항·고른 조례·초안 줄·대조)를 함께
 *   node scripts/gold-delegate.js --md 파일      표를 마크다운으로 저장
 *   node scripts/gold-delegate.js --fails        실패한 사례 번호와 까닭을 JSON으로(delegate-known-fail.json을 새로 쓸 때)
 *
 * 네트워크와 AI는 쓰지 않는다(test/gold/delegate-run.js). 정답지 형식도 그 파일 머리에 있다.
 */
import fs from 'node:fs';
import { loadCases, runCase } from '../test/gold/delegate-run.js';

const args = process.argv.slice(2);
const take = (flag) => { const i = args.indexOf(flag); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v ?? true; };
const show = take('--show');
const md = take('--md');
const failsOnly = args.includes('--fails'); if (failsOnly) args.splice(args.indexOf('--fails'), 1);
const filter = args[0];

const cases = loadCases().filter((c) => (!filter || [c.id, c.group, c.title].join(' ').includes(filter)) && (!show || show === true || c.id === show));
const rows = [];
for (const c of cases) {
  const r = await runCase(c);
  rows.push({ c, r });
  if (!failsOnly) console.log(`${r.status === '통과' ? '○' : r.status === '건너뜀' ? '－' : '✗'} ${c.id} [${c.group}] ${c.title}${r.fails.length ? '\n' + r.fails.map((f) => `     · ${f.kind}: ${f.detail}`).join('\n') : ''}`);
  if (show && r.got) console.log(JSON.stringify(r.got, null, 1));
}

const groups = [...new Set(rows.map((x) => x.c.group))];
const rate = (list) => { const run = list.filter((x) => x.r.status !== '건너뜀'); const ok = run.filter((x) => x.r.status === '통과').length; return { n: list.length, run: run.length, ok, pct: run.length ? Math.round((ok / run.length) * 100) : null }; };
const table = ['| 묶음 | 사례 | 통과 | 실패 | 건너뜀 | 통과율 |', '|---|---:|---:|---:|---:|---:|',
  ...groups.map((g) => { const t = rate(rows.filter((x) => x.c.group === g)); return `| ${g} | ${t.n} | ${t.ok} | ${t.run - t.ok} | ${t.n - t.run} | ${t.pct == null ? '-' : t.pct + '%'} |`; }),
  (() => { const t = rate(rows); return `| **모두** | ${t.n} | ${t.ok} | ${t.run - t.ok} | ${t.n - t.run} | ${t.pct == null ? '-' : t.pct + '%'} |`; })()];
const kinds = {};
for (const x of rows) for (const k of new Set(x.r.fails.map((f) => f.kind))) if (x.r.status === '실패') kinds[k] = (kinds[k] ?? 0) + 1;
const kindTable = ['| 실패 까닭 | 사례 수 |', '|---|---:|', ...Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, n]) => `| ${k} | ${n} |`)];
const failList = rows.filter((x) => x.r.status === '실패').map((x) => `- ${x.c.id} [${x.c.group}] ${x.c.title}\n${x.r.fails.map((f) => `  - ${f.kind}: ${f.detail}`).join('\n')}`);

if (failsOnly) {
  console.log(JSON.stringify(Object.fromEntries(rows.filter((x) => x.r.status === '실패').map((x) => [x.c.id, [...new Set(x.r.fails.map((f) => f.kind))].join(', ')])), null, 1));
} else {
  console.log('\n' + table.join('\n') + '\n\n' + kindTable.join('\n'));
}
if (md && md !== true) fs.writeFileSync(md, ['## 묶음별 통과율', '', ...table, '', '## 실패 까닭별 사례 수', '', ...kindTable, '', '## 실패 사례', '', ...failList, ''].join('\n'));
// 실패나 건너뜀(필수 사례 미실행)이 있으면 종료 코드 1 — 자동화가 종료 코드만 보고 통과로 알지 않게(Codex 검토 18)
const bad = rows.filter((x) => x.r.status !== '통과');
if (bad.length && !failsOnly) console.log(`\n통과하지 못한 사례 ${bad.length}건(실패 ${bad.filter((x) => x.r.status === '실패').length}, 건너뜀 ${bad.filter((x) => x.r.status === '건너뜀').length})`);
process.exit(bad.length ? 1 : 0);
