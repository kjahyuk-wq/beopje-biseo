// 건강검진이 몇 분씩 걸리던 까닭(2026. 11. 27.) — 옛 기관 이름을 끝 이름으로 잇는 몇 줄이 같은 갈래를 되풀이해 풀었다. 결과는 그대로 두고 빠르게
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('옛 기관 이름 잇기: 서로 오간 이름이 많아도 예전 방식과 같은 결과를 금방 낸다', async () => {
  const { oldOrgNames, renamePairsOf } = await import('../src/checkup/orgnames.js');
  const { compact } = await import('../src/bill/text.js');
  // 이름 여덟 개가 판마다 서로 바뀐다(되돌아오는 것, 띄어쓰기만 다른 것 포함) — 갈래가 곱절씩 느는 꼴
  const names = ['기획예산과', '예산정책과', '정책기획과', '기획조정과', '조정평가과', '평가감사과', '감사법무과', '법무통계과'];
  const versions = [];
  for (let v = 0; v < 24; v++) {
    const pairs = names.map((n, i) => [n, names[(i + 1 + (v % 5)) % names.length]]).filter(([a, b]) => a !== b);
    const spaced = (s) => (v % 3 === 0 ? `${s.slice(0, 2)} ${s.slice(2)}` : s);
    versions.push({ effective: `2010-01-${String(v + 1).padStart(2, '0')}`, source: '가나시 행정기구 조례', addenda: pairs.map(([a, b]) => `“${a}”를 “${spaced(b)}”로 한다.`).join('\n') });
  }
  // 고치기 전 방식 그대로(2026. 11. 27. 이전) — 갈래를 하나하나 다시 푼다
  const reference = () => {
    const out = new Map();
    for (const v of versions) for (const p of renamePairsOf(v.addenda, [])) {
      const o = out.get(p.from) ?? { to: new Set(), since: '', source: v.source };
      if (![...o.to].some((t) => compact(t) === compact(p.to))) o.to.add(p.to);
      if (v.effective > o.since) { o.since = v.effective; o.source = v.source; }
      out.set(p.from, o);
    }
    const last = (t, depth = 0) => { const o = out.get(compact(t)); return o && depth < 5 ? [...o.to].flatMap((x) => last(x, depth + 1)) : [t]; };
    for (const o of out.values()) {
      const to = [];
      for (const t of [...o.to].flatMap((x) => last(x))) if (!to.some((y) => compact(y) === compact(t))) to.push(t);
      o.to = new Set(to);
    }
    return out;
  };
  const flat = (d) => [...d].map(([k, o]) => [k, [...o.to], o.since, o.source]);
  const t = Date.now();
  const got = oldOrgNames(versions, ['지금 조문에는 위 이름이 하나도 없다'], []);
  const took = Date.now() - t;
  assert.equal(got.size, names.length);
  assert.deepEqual(flat(got), flat(reference()));
  assert.ok(took < 1000, `너무 오래 걸림: ${took}ms`);
});
