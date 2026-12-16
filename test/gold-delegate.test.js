/**
 * 위임조례 도우미 정답지(test/gold/delegate/*.json) — 맡긴 사항 뽑기(A)·다른 지자체 고르기(B)·뼈대 초안(C)·빠짐 대조(D)가 정답대로 나오는지
 *   지금 통과하지 못하는 사례는 test/gold/delegate-known-fail.json에 적어 todo로 둔다(설계: 위임조례도우미_설계.md 6장).
 *   엔진을 고쳐 그 사례가 통과하면 목록에서 빼야 한다 — 맨 끝 검사가 알려 준다.
 *   법령 저장본(out/.cache)을 읽어야 하는 사례가 못 돌면 실패로 센다(DELEGATE_GOLD_ALLOW_SKIP=1이면 건너뜀). 실제 AI와 네트워크는 쓰지 않는다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCases, knownFails, runCase } from './gold/delegate-run.js';

const cases = loadCases();
const known = knownFails();
const nowPass = [];

test('위임조례 정답지 — 사례 번호와 알려진 실패 목록이 맞는다', () => {
  assert.ok(cases.length >= 26, `사례 ${cases.length}건`);
  const ids = new Set(cases.map((c) => c.id));
  for (const id of Object.keys(known)) assert.ok(ids.has(id), `알려진 실패 목록에 없는 사례 번호: ${id}`);
  for (const c of cases) {
    assert.ok(c.basis, `${c.id}: 정답의 근거(basis)가 없음`);
    assert.ok(['A', 'B', 'C', 'D'].includes(c.part), `${c.id}: 갈래(part)가 A·B·C·D가 아님`);
  }
});

for (const c of cases) {
  const isKnown = c.id in known;
  test(`위임조례 정답지 ${c.id} [${c.group}] ${c.title}`, isKnown ? { todo: `알려진 실패 — ${known[c.id]}` } : {}, async (t) => {
    const r = await runCase(c);
    // 필수 사례가 못 돌면(저장본 없음, 법이 바뀜) 조용히 넘기지 않고 실패로 센다(Codex 검토 18).
    // 저장본이 없는 PC에서 일부러 넘기려면 DELEGATE_GOLD_ALLOW_SKIP=1 — 그래도 고정 조문 사례(a-15, B~D)는 돈다
    if (r.status === '건너뜀' && process.env.DELEGATE_GOLD_ALLOW_SKIP === '1') return t.skip(r.fails[0]?.detail ?? '저장본 없음');
    if (isKnown && r.status === '통과') nowPass.push(c.id);
    assert.equal(r.status, '통과', r.fails.map((f) => `${f.kind}: ${f.detail}`).join('\n'));
  });
}

test('위임조례 정답지 — 알려진 실패가 통과하게 되었으면 목록에서 뺀다', () => {
  assert.deepEqual(nowPass, [], `이제 통과합니다. test/gold/delegate-known-fail.json에서 빼세요: ${nowPass.join(', ')}`);
});
