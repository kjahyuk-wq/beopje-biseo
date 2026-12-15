/**
 * 개정 정답지(test/gold/amend/*.json) — 편집 지시를 넣으면 길라잡이 문형대로 개정문·대비표·한글 파일이 나오는지
 *   지금 통과하지 못하는 사례는 test/gold/amend-known-fail.json에 적어 todo로 둔다(1차 측정: docs/검토기록/개정_정답지_1차.md).
 *   엔진을 고쳐 그 사례가 통과하면 목록에서 빼야 한다 — 맨 끝 검사가 알려 준다.
 *   별표·서식 파일을 읽어야 하는 사례는 저장본(out/.cache)이 없는 PC에서 건너뛴다. 실제 AI와 네트워크는 쓰지 않는다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCases, knownFails, runCase } from './gold/amend-run.js';

const cases = loadCases();
const known = knownFails();
const nowPass = [];

test('개정 정답지 — 사례 번호와 알려진 실패 목록이 맞는다', () => {
  assert.ok(cases.length >= 60, `사례 ${cases.length}건`);
  const ids = new Set(cases.map((c) => c.id));
  for (const id of Object.keys(known)) assert.ok(ids.has(id), `알려진 실패 목록에 없는 사례 번호: ${id}`);
  for (const c of cases) assert.ok(c.basis, `${c.id}: 정답의 근거(basis)가 없음`);
});

for (const c of cases) {
  const isKnown = c.id in known;
  test(`개정 정답지 ${c.id} [${c.group}] ${c.title}`, isKnown ? { todo: `알려진 실패 — ${known[c.id]}` } : {}, async (t) => {
    const r = await runCase(c);
    if (r.status === '건너뜀') return t.skip(r.fails[0]?.detail ?? '저장본 없음');
    if (isKnown && r.status === '통과') nowPass.push(c.id);
    assert.equal(r.status, '통과', r.fails.map((f) => `${f.kind}: ${f.detail}`).join('\n'));
  });
}

test('개정 정답지 — 알려진 실패가 통과하게 되었으면 목록에서 뺀다', () => {
  assert.deepEqual(nowPass, [], `이제 통과합니다. test/gold/amend-known-fail.json에서 빼세요: ${nowPass.join(', ')}`);
});
