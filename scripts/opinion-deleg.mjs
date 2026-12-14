#!/usr/bin/env node
// 자가진단(필수 위임조례 체크리스트) 규칙을 법제처 의견제시 사례 조문으로 돌려 법제처 결론과 맞춘다(2026. 12. 14.)
//   node scripts/opinion-deleg.mjs [--list 항목번호]
// 자료: test/fixtures/opinion-deleg-cases.json. 법제처·AI를 부르지 않는다.
import { readFileSync } from 'node:fs';
import { selfCheck } from '../src/enact/selfcheck.js';

const data = JSON.parse(readFileSync(new URL('../test/fixtures/opinion-deleg-cases.json', import.meta.url), 'utf8'));
const li = process.argv.indexOf('--list'), listItem = li > 0 ? process.argv[li + 1] : null;
const JUDGED = ['2', '3', '6', '7-1', '7-2'];

export function judge(c) {
  const laws = c.laws.map((l) => ({ name: l.name, provisions: l.provisions.map((p) => ({ ...p, delegation: p.delegation.length ? p.delegation : String(p.text).split('\n').filter((x) => /조례로\s*정|조례로\s*규정|조례에\s*위임/.test(x)) })) }));
  let r; try { r = selfCheck({ title: c.ordName || '가나시 조례', articles: c.articles }, { home: c.home || '가나시', laws, existing: false }); } catch { return '오류'; }
  const it = r.items.find((x) => x.no === c.item);
  if (!it) return '해당 없음';
  if (it.found.some((x) => x.lv === 2) || (c.item === '2' && it.answer === 'N') || (JUDGED.includes(c.item) && c.item !== '2' && it.answer === 'Y')) return '확인 필요';
  if (it.found.length) return '참고';
  return it.answer === null ? '판정 안 함' : '못 찾음';
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const T = {}, list = [];
  for (const c of data.cases) {
    const bad = c.verdict === '불가' || (c.verdict === '조건부' && c.basis === '없음');
    const g = `${c.item.padEnd(3)} ${bad ? '문제' : c.verdict}`;
    const j = judge(c);
    (T[g] ??= {})[j] = (T[g][j] ?? 0) + 1;
    if (listItem === c.item) list.push(`${c.no} ${g} → ${j} | ${c.articles.map((a) => a.text).join(' / ').slice(0, 140)}`);
  }
  console.log('항목(2 위임형식, 3 포괄 재위임, 5 위임 범위 밖은 규칙이 판정하지 않음, 6 강행→임의, 7 위원회) / 법제처 결론 → 규칙 결과');
  for (const [g, o] of Object.entries(T).sort()) console.log(g.padEnd(10), Object.entries(o).map(([k, v]) => `${k} ${v}`).join(', '));
  if (list.length) console.log(list.join('\n'));
}
