#!/usr/bin/env node
/**
 * 전국 검진 저장본 둘을 견준다 — 재판정ㆍ재검진 뒤 숫자가 왜 달라졌는지 본다. 판정도 법제처 조회도 하지 않는다.
 *
 *   node scripts/compare-stats.js <이전> <이후> [--json 파일] [--samples 5]
 *     <이전>ㆍ<이후>: 저장본 파일(.json.gz / .json) 또는 git 가지ㆍ커밋(그 안의 snapshot/stats.json.gz)
 *   예) node scripts/compare-stats.js origin/master origin/stats-recheck
 *
 * 달라진 항목은 까닭을 셋으로 나눈다.
 *   개정: 그 자치법규의 판(mst)이나 인용한 법령의 판(lawVersions)이 두 결과에서 다르다
 *   규칙: 둘 다 같다 — 자료는 그대로인데 판정만 달라졌다
 *   모름: 법령 판 기록이 어느 한쪽에 없다(용어ㆍ권리 제한처럼 한 법령에 매이지 않는 것은 자치법규 판만 본다)
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const compact = (s) => String(s ?? '').replace(/\s+/g, '');
const LEVEL = { high: '고칠 곳', medium: '확인', low: '참고' };

export function readStats(src) {
  const buf = fs.existsSync(src) ? fs.readFileSync(src) : execFileSync('git', ['show', `${src}:snapshot/stats.json.gz`], { maxBuffer: 1 << 28 });
  return JSON.parse((buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf).toString('utf8'));
}

/** 한 지자체 결과 → [{ key, group, level, ord, mst, law, text }] (key에는 등급을 넣지 않는다 — 등급만 바뀐 것을 따로 세려고) */
export function itemsOf(r) {
  const out = [];
  const add = (group, level, ord, law, where, text) => out.push({ group, level, ord: ord?.name ?? '', mst: ord?.mst ?? '', law: law ?? '', where: where ?? '', text: String(text ?? '').slice(0, 160), key: [group, compact(ord?.name), compact(law), compact(where)].join('|') });
  for (const i of r.issues ?? []) add(i.type, i.level, i.ordinance, i.law, `${i.article?.label ?? ''}${(i.locs ?? []).map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join()}`, i.context);
  for (const g of r.gaps ?? []) add('위임 공백', g.level ?? '', null, g.law, `${g.label ?? ''} ${g.title ?? ''}`, g.sentence);
  for (const g of r.ruleOnly ?? []) add('규칙이 정한 조례 사항', '', { name: g.ruleOnly?.rule, mst: g.ruleOnly?.mst }, g.law, `${g.ruleOnly?.where ?? ''} ${g.ruleOnly?.kind ?? ''}`, g.ruleOnly?.text);
  for (const [k, name] of [['selfRefs', '조례 안 인용'], ['terms', '용어'], ['rights', '권리 제한']]) {
    for (const o of r[k] ?? []) for (const i of o.items ?? []) add(`${name}(${i.kind ?? ''})`, i.verdict ?? '', o.ordinance, '', `${i.where ?? ''} ${i.cite ?? ''}`, i.text);
  }
  return out;
}

const count = (m, k, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
const groupBy = (list) => { const m = new Map(); for (const x of list) (m.get(x.key) ?? m.set(x.key, []).get(x.key)).push(x); return m; };

/** 이전ㆍ이후 저장본 → { orgs, groups, totals, changes, missing, added } */
export function compareStats(before, after) {
  const A = new Map(before.results.map((r) => [r.home.org, r])), B = new Map(after.results.map((r) => [r.home.org, r]));
  const changes = [], orgs = [];
  for (const [org, a] of A) {
    const b = B.get(org);
    if (!b) continue;
    const ia = itemsOf(a), ib = itemsOf(b);
    const mst = (list) => new Map(list.filter((x) => x.ord).map((x) => [compact(x.ord), x.mst]));
    const ma = mst(ia), mb = mst(ib);
    const why = (x) => {
      const o = compact(x.ord), l = compact(x.law);
      if (o && ma.has(o) && mb.has(o) && ma.get(o) !== mb.get(o)) return '개정';
      if (!l) return '규칙';
      const va = a.lawVersions?.[l]?.v, vb = b.lawVersions?.[l]?.v;
      return va == null || vb == null ? '모름' : va === vb ? '규칙' : '개정';
    };
    const ga = groupBy(ia), gb = groupBy(ib);
    for (const key of new Set([...ga.keys(), ...gb.keys()])) {
      const x = [...(ga.get(key) ?? [])], y = [...(gb.get(key) ?? [])];
      // 같은 등급끼리 먼저 지우고, 남은 것은 등급이 바뀐 것ㆍ사라진 것ㆍ새로 생긴 것
      for (let i = x.length - 1; i >= 0; i--) { const j = y.findIndex((z) => z.level === x[i].level); if (j >= 0) { x.splice(i, 1); y.splice(j, 1); } }
      while (x.length && y.length) { const p = x.pop(), q = y.pop(); changes.push({ org, how: '등급', why: why(q), from: p.level, to: q.level, ...q }); }
      for (const p of x) changes.push({ org, how: '사라짐', why: why(p), ...p });
      for (const q of y) changes.push({ org, how: '새로', why: why(q), ...q });
    }
    const n = (r) => ({ high: r.summary?.high ?? 0, medium: r.summary?.medium ?? 0, gaps: r.gaps?.length ?? 0, ordinances: r.ordinances ?? 0 });
    orgs.push({ org, before: n(a), after: n(b) });
  }
  const totals = { before: { high: 0, medium: 0, gaps: 0, ordinances: 0 }, after: { high: 0, medium: 0, gaps: 0, ordinances: 0 } };
  for (const o of orgs) for (const s of ['before', 'after']) for (const k of Object.keys(totals[s])) totals[s][k] += o[s][k];
  const groups = new Map();
  for (const c of changes) {
    const g = groups.get(c.group) ?? groups.set(c.group, new Map()).get(c.group);
    count(g, `${c.how}|${c.why}`);
  }
  return { orgs, totals, groups, changes, missing: [...A.keys()].filter((k) => !B.has(k)), added: [...B.keys()].filter((k) => !A.has(k)) };
}

/** 크게 달라진 지자체 — 고칠 곳이 20곳 넘게, 그리고 30% 넘게 달라진 곳 */
export const outliers = (orgs) => orgs.filter((o) => { const d = Math.abs(o.after.high - o.before.high); return d > 20 && d > o.before.high * 0.3; });

const sign = (n) => (n > 0 ? `+${n}` : String(n));
export function renderCompare(c, { samples = 5 } = {}) {
  const L = [], t = c.totals;
  L.push(`지자체 ${c.orgs.length}곳 비교`);
  if (c.missing.length) L.push(`이후 결과에 없는 지자체 ${c.missing.length}곳: ${c.missing.join(', ')}`);
  if (c.added.length) L.push(`이후 결과에만 있는 지자체 ${c.added.length}곳: ${c.added.join(', ')}`);
  L.push('', '| 구분 | 이전 | 이후 | 증감 |', '|---|---|---|---|');
  for (const [k, name] of [['high', '고칠 곳'], ['medium', '확인'], ['gaps', '위임 공백'], ['ordinances', '자치법규']]) L.push(`| ${name} | ${t.before[k]} | ${t.after[k]} | ${sign(t.after[k] - t.before[k])} |`);
  const cols = ['사라짐', '새로', '등급'].flatMap((h) => ['규칙', '개정', '모름'].map((w) => `${h}|${w}`));
  L.push('', `| 종류 | ${cols.map((x) => x.replace('|', '·')).join(' | ')} |`, `|---|${cols.map(() => '---').join('|')}|`);
  for (const [g, m] of [...c.groups].sort((a, b) => [...b[1].values()].reduce((x, y) => x + y, 0) - [...a[1].values()].reduce((x, y) => x + y, 0))) L.push(`| ${g} | ${cols.map((k) => m.get(k) ?? 0).join(' | ')} |`);
  const odd = outliers(c.orgs);
  L.push('', `크게 달라진 지자체 ${odd.length}곳`, ...odd.map((o) => `- ${o.org}: 고칠 곳 ${o.before.high} → ${o.after.high}`));
  // 자료가 그대로인데 달라진 것이 판정 규칙의 영향이다 — 종류마다 몇 건씩 고르게 뽑아 사람이 읽는다
  L.push('', '자료는 그대로인데 판정이 달라진 것(보기)');
  for (const g of c.groups.keys()) for (const how of ['사라짐', '새로']) {
    const list = c.changes.filter((x) => x.group === g && x.how === how && x.why === '규칙');
    const step = Math.max(1, Math.floor(list.length / samples));
    for (const x of list.filter((_, i) => i % step === 0).slice(0, samples)) L.push(`- [${g}·${how}${LEVEL[x.level] ? `·${LEVEL[x.level]}` : ''}] ${x.org} ${x.ord} ${x.where} ${x.law ? `「${x.law}」` : ''} ${x.text.replace(/\s+/g, ' ').slice(0, 90)}`);
  }
  return L.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(k); return i < 0 ? null : args.splice(i, 2)[1]; };
  const json = opt('--json'), samples = +(opt('--samples') ?? 5);
  if (args.length !== 2) { console.error('쓰는 법: node scripts/compare-stats.js <이전> <이후> [--json 파일] [--samples 5]'); process.exit(1); }
  const c = compareStats(readStats(args[0]), readStats(args[1]));
  console.log(renderCompare(c, { samples }));
  if (json) fs.writeFileSync(json, JSON.stringify({ ...c, groups: Object.fromEntries([...c.groups].map(([k, m]) => [k, Object.fromEntries(m)])) }));
}
