/**
 * 법령 개정 감시 정답지(test/gold/upstream/*.json) — 알림판 ‘법이 바뀌었습니다’(건강검진 → 바뀐 법령 고르기 → 화면 꼴)와
 * 조례 하나의 ‘상위법 확인’이 사례마다 정답대로 하는지
 *   지금 통과하지 못하는 사례는 test/gold/upstream-known-fail.json에 적어 todo로 둔다(1차 측정: docs/검토기록/법령감시_정답지_1차.md).
 *   엔진을 고쳐 그 사례가 통과하면 목록에서 빼야 한다 — 맨 끝 검사가 알려 준다.
 *   법령과 자치법규는 모두 지어 만든 것이다(부처 이름만 정부조직법 연혁의 실제 이름). 실제 AI와 네트워크는 쓰지 않는다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCases, knownFails, runCase } from './gold/upstream-run.js';

const cases = loadCases();
const known = knownFails();
const nowPass = [];

test('법령 개정 감시 정답지 — 사례 번호와 알려진 실패 목록이 맞는다', () => {
  assert.ok(cases.length >= 70, `사례 ${cases.length}건`);
  const ids = new Set(cases.map((c) => c.id));
  assert.equal(ids.size, cases.length, '사례 번호가 겹침');
  for (const id of Object.keys(known)) assert.ok(ids.has(id), `알려진 실패 목록에 없는 사례 번호: ${id}`);
  for (const c of cases) {
    assert.ok(c.basis, `${c.id}: 정답의 근거(basis)가 없음`);
    const ex = c.expect ?? {};
    assert.ok(['has', 'law', 'total', 'notFix', 'notFlag', 'notOrd', 'absent', 'upstream'].some((k) => ex[k]?.length), `${c.id}: 정답(expect)이 비어 있음`);
  }
});

for (const c of cases) {
  const isKnown = c.id in known;
  test(`법령 개정 감시 정답지 ${c.id} [${c.group}] ${c.title}`, isKnown ? { todo: `알려진 실패 — ${known[c.id]}` } : {}, async (t) => {
    const r = await runCase(c);
    if (r.status === '건너뜀') return t.skip(r.fails[0]?.detail ?? '저장본 없음');
    if (isKnown && r.status === '통과') nowPass.push(c.id);
    assert.equal(r.status, '통과', r.fails.map((f) => `${f.kind}: ${f.detail}`).join('\n'));
  });
}

test('법령 개정 감시 정답지 — 알려진 실패가 통과하게 되었으면 목록에서 뺀다', () => {
  assert.deepEqual(nowPass, [], `이제 통과합니다. test/gold/upstream-known-fail.json에서 빼세요: ${nowPass.join(', ')}`);
});
