#!/usr/bin/env node
// 법제처 ‘필수 자치법규 마련현황’과 우리 건강검진의 위임 공백을 맞대 본다 — 정확도 점검용. 판정 규칙은 바꾸지 않는다(2026. 12. 16.).
//   node scripts/compare-mandatory.js [--sido 대전] [--out 보고서.md] [--stats 검진결과_폴더]
//   --stats: 저장된 검진 결과(out/stats) 대신 그 폴더의 <기관>.json을 읽는다(판정 규칙을 고친 뒤 따로 돌린 결과를 잴 때)
//
// · 법제처 자료는 이 PC에 받아 둔 것(out/mandatory/<시·도>.json)을 쓴다. 없으면 법제처에서 한 번 받는다.
// · 우리 결과는 저장된 검진 결과(batchResult)의 gaps(위임 공백)와 covered(이미 정했다고 본 위임 ‘법령|조’)
// · 견주는 단위: 법령 이름(lawKey로 띄어쓰기·가운뎃점 무시) + 조(제N조, 제N조의M). 항은 보지 않는다
//   ① 법제처 미마련인데 우리 위임 공백에 없는 것 — 우리가 ‘정했다’고 본 것(covered)과 아예 못 본 것으로 나눈다
//   ② 우리 위임 공백인데 법제처는 마련(개선)이라 한 것
//   ③ 우리 위임 공백인데 법제처 목록에 없는 것(법제처가 필수로 보지 않았거나 더 새로운 위임)
import fs from 'node:fs';
import path from 'node:path';
import { REGIONS, lawKey } from '../src/law/api.js';
import { batchResult } from '../src/checkup/stats.js';
import { loadMandatory, refreshMandatory } from '../src/law/mandatory.js';
import { safeFileName } from '../src/bill/text.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const sido = arg('--sido', '대전');
const R = REGIONS[sido];
if (!R) throw new Error(`알 수 없는 시·도: ${sido}`);
const out = arg('--out', path.join('out', `필수자치법규_대조_${sido}.md`));
const statsDir = arg('--stats', null);
const resultOf = (org) => { if (!statsDir) return batchResult(org); try { return JSON.parse(fs.readFileSync(path.join(statsDir, safeFileName(org) + '.json'), 'utf8')); } catch { return null; } };

const data = loadMandatory(sido, { any: true }) ?? await refreshMandatory(sido);
const jo = (s) => String(s ?? '').replace(/\s+/g, '').match(/제\d+조(?:의\d+)?/)?.[0] ?? '';
const key = (law, at) => `${lawKey(law)}|${jo(at)}`;

const places = [...new Set(data.items.map((x) => x.place))].sort((a, b) => (a === '본청' ? -1 : b === '본청' ? 1 : a.localeCompare(b, 'ko')));
const lines = [];
const sum = [];
const put = (s = '') => lines.push(s);
put(`# 법제처 필수 자치법규 마련현황과 우리 위임 공백 대조 (${R.name})`);
put('');
put(`- 법제처 자료: ${data.fetchedDay} 받음 (국가법령정보센터 필수 자치법규 마련현황 ‘저장’ 파일)`);
put(`- 우리 자료: ${statsDir ? `따로 돌린 검진 결과(${statsDir})` : '저장된 건강검진 결과'}의 위임 공백(gaps)과 이미 정했다고 본 위임(covered)`);
put('- 견주는 단위: 법령 이름 + 조(항은 보지 않음). 정확도 점검용이며 판정 규칙은 바꾸지 않았습니다.');
put('');

for (const place of places) {
  const org = place === '본청' ? R.name : `${R.name} ${place}`;
  const r = resultOf(org);
  const mine = data.items.filter((x) => x.place === place);
  const missing = mine.filter((x) => !x.done);
  const doneKeys = new Set(mine.filter((x) => x.done).map((x) => key(x.law, x.at)));
  const allKeys = new Set(mine.map((x) => key(x.law, x.at)));
  put(`## ${org}`);
  put('');
  if (!r) { put('저장된 검진 결과가 없어 견주지 못했습니다.'); put(''); continue; }
  const gaps = r.gaps ?? [];
  const gapKeys = new Set(gaps.map((g) => key(g.law, g.label)));
  const covered = new Set((r.covered ?? []).map((c) => { const [l, a] = String(c).split('|'); return key(l, a); }));
  // ① 법제처 미마련인데 우리 공백에 없음
  const seen = new Set();
  const miss = missing.filter((x) => { const k = key(x.law, x.at); if (seen.has(k)) return false; seen.add(k); return true; });
  const caught = miss.filter((x) => gapKeys.has(key(x.law, x.at)));
  const notCaught = miss.filter((x) => !gapKeys.has(key(x.law, x.at)));
  const weCovered = notCaught.filter((x) => covered.has(key(x.law, x.at)));
  const unseen = notCaught.filter((x) => !covered.has(key(x.law, x.at)));
  // ② ③ 우리 공백 쪽
  const gapDone = gaps.filter((g) => doneKeys.has(key(g.law, g.label)));
  const gapOutside = gaps.filter((g) => !allKeys.has(key(g.law, g.label)));
  sum.push({ org, date: r.date, total: mine.length, missing: missing.length, missUniq: miss.length, caught: caught.length, weCovered: weCovered.length, unseen: unseen.length, gaps: gaps.length, gapDone: gapDone.length, gapOutside: gapOutside.length });
  put(`- 법제처: 대상 ${mine.length}건, 미마련 ${missing.length}건(같은 조를 합치면 ${miss.length}건)`);
  put(`- 우리 검진(${r.date}): 위임 공백 ${gaps.length}건`);
  put(`- 법제처 미마련 가운데 우리도 공백으로 잡은 것: ${caught.length}건`);
  put('');
  const row = (x) => `| ${x.law} | ${x.at}${x.title ? `(${x.title})` : ''} | ${x.lawEffective ?? ''} |`;
  if (weCovered.length) {
    put(`### ① 법제처 미마련인데 우리는 ‘이미 정함’으로 본 것 ${weCovered.length}건`);
    put('');
    put('| 법령 | 조문 | 법령 시행일 |'); put('|---|---|---|');
    weCovered.forEach((x) => put(row(x)));
    put('');
  }
  if (unseen.length) {
    put(`### ① 법제처 미마련인데 우리 검진이 보지 못한 것 ${unseen.length}건`);
    put('');
    put('| 법령 | 조문 | 법령 시행일 |'); put('|---|---|---|');
    unseen.forEach((x) => put(row(x)));
    put('');
  }
  if (gapDone.length) {
    put(`### ② 우리는 위임 공백, 법제처는 마련 ${gapDone.length}건`);
    put('');
    put('| 법령 | 조문 | 법제처가 적은 자치법규 |'); put('|---|---|---|');
    gapDone.forEach((g) => { const m = mine.find((x) => x.done && key(x.law, x.at) === key(g.law, g.label)); put(`| ${g.law} | ${g.label} | ${m?.ordinance ?? ''} ${m?.ordAt ?? ''} |`); });
    put('');
  }
  if (gapOutside.length) {
    put(`### ③ 우리 위임 공백인데 법제처 목록에 없는 것 ${gapOutside.length}건`);
    put('');
    put('| 법령 | 조문 | 선택 위임 |'); put('|---|---|---|');
    gapOutside.forEach((g) => put(`| ${g.law} | ${g.label} | ${g.optional ? '예' : '아니오'} |`));
    put('');
  }
}

const head = ['', '## 한눈에', '', '| 기관 | 법제처 미마련(합침) | 우리도 잡음 | 우리는 정함으로 봄 | 우리가 못 봄 | 우리 공백 | 공백인데 법제처 마련 | 공백인데 법제처 목록 밖 |', '|---|---|---|---|---|---|---|---|',
  ...sum.map((s) => `| ${s.org} | ${s.missUniq} | ${s.caught} | ${s.weCovered} | ${s.unseen} | ${s.gaps} | ${s.gapDone} | ${s.gapOutside} |`), ''];
lines.splice(6, 0, ...head);
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, lines.join('\n'));
console.log(sum.map((s) => `${s.org}: 미마련 ${s.missUniq}, 우리도 잡음 ${s.caught}, 정함으로 봄 ${s.weCovered}, 못 봄 ${s.unseen} / 우리 공백 ${s.gaps}, 법제처 마련 ${s.gapDone}, 목록 밖 ${s.gapOutside}`).join('\n'));
console.log(`보고서: ${out}`);
