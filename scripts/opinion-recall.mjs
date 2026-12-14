// 권리 제한 검사를 법제처 의견제시 사례 문장에 돌려 놓침·오탐을 센다.
// 자료: test/fixtures/opinion-rights-cases.json (정답은 원문 결론을 손으로 확인한 값, 2026. 12. 14.)
// 쓰는 법: node scripts/opinion-recall.mjs [--list 못찾음|3단|오탐] [--json 파일]
// 법제처·AI를 부르지 않는다. 판정 규칙은 고치지 않고 재기만 한다.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { rightsCollector } from '../src/checkup/rights.js';

const { values: opt } = parseArgs({ options: { list: { type: 'string' }, json: { type: 'string' } } });
const data = JSON.parse(readFileSync(new URL('../test/fixtures/opinion-rights-cases.json', import.meta.url), 'utf8'));

export function tierOf(c) {
  const name = String(c.ordName || '가나시 사무에 관한 조례').replace(/\s*\((?:추정|조례명 미상|지역 미상|행정규칙)[^)]*\)/g, '')
    .replace(/\s*(?:일부|전부)?\s*개정\s*(?:조례)?\s*안$|\s*\(안\)$/, '').replace(/안$/, '').trim();
  const articles = c.sentences.map((s, i) => ({ label: `제${i + 5}조`, title: '사항', text: `제${i + 5}조(사항) ${s.text}` }));
  const ord = { name, mst: c.id, link: `x${c.id}`, articles, kind: /규칙$/.test(name) ? '규칙' : '조례', addenda: [], annexes: [] };
  const col = rightsCollector();
  col.add(ord, { name, mst: ord.mst, link: ord.link, department: '', kind: ord.kind });
  const items = col.groups(new Map()).flatMap((g) => g.items);
  return { tier: items.length ? Math.min(...items.map((i) => i.tier)) : 0, kinds: [...new Set(items.map((i) => `${i.tier}:${i.basisKind ?? ''}`))] };
}

const rows = data.cases.map((c) => ({ ...c, ...tierOf(c) }));
const groups = [
  ['불가·없음', (x) => x.verdict === '불가' && x.basis === '없음'],
  ['조건부·없음', (x) => x.verdict === '조건부' && x.basis === '없음'],
  ['근거 있음', (x) => x.basis === '있음'],
  ['가능·불명', (x) => x.verdict === '가능' && x.basis === '불명'],
];
const n = (a, f) => a.filter(f).length;
console.log('묶음'.padEnd(10), '사례', ' 1·2단', ' 3단만', ' 못찾음');
for (const [lab, f] of groups) {
  const a = rows.filter(f);
  console.log(lab.padEnd(10), String(a.length).padStart(4), String(n(a, (x) => x.tier === 1 || x.tier === 2)).padStart(6), String(n(a, (x) => x.tier === 3)).padStart(6), String(n(a, (x) => x.tier === 0)).padStart(6));
}
if (opt.list) {
  const pick = { 못찾음: (x) => x.basis === '없음' && x.tier === 0, '3단': (x) => x.basis === '없음' && x.tier === 3, 오탐: (x) => x.verdict === '가능' && x.basis === '불명' && (x.tier === 1 || x.tier === 2) }[opt.list];
  for (const x of rows.filter(pick ?? (() => false))) console.log(`${x.no} [${x.kinds.join(' ')}] ${x.sentences.map((s) => s.text).join(' / ').slice(0, 160)}`);
}
if (opt.json) writeFileSync(opt.json, JSON.stringify(rows.map(({ no, verdict, basis, tier, kinds }) => ({ no, verdict, basis, tier, kinds })), null, 1));
