// 18차 검토 반영 — N4(제N항의 … 제K호), N6(대비표 “1. 3.5퍼센트”)
import test from 'node:test';
import assert from 'node:assert/strict';

test('N4: “제1항의 … 제2호” — 지금 항이 호로 나뉘어 있으면 제2호는 지금 항의 호, 아니면 앞 항의 호', async () => {
  const { internalCites } = await import('../src/ordinance/xref.js');
  const at = { jo: 5, joSub: 0, hang: 3, ho: 0, hoSub: 0, mok: 0 };
  const t = '제1항의 신청을 받은 시장은 제2호에 해당하면 지원한다.';
  const read = (o) => internalCites(t, at, o).map((c) => `${c.loc.hang}-${c.loc.ho}`);
  assert.deepEqual(read(), ['1-0', '1-2']); // 호가 없는 항 — 앞 항의 호(17차 7)
  assert.deepEqual(read({ hoHere: true }), ['1-0', '3-2']); // 호가 있는 항 — 이 항의 제2호
});

test('V2: 의안 앞장은 빈 줄로 시작하지 않고, 제안이유 문단은 내어쓰지 않음 (예시 의안이 한글에서 한 쪽 — 4쪽 → 3쪽)', async () => {
  const { billCover } = await import('../src/hwpx/amend-doc.js');
  const c = billCover({ reason: '사용료를 현실화하려는 것임.', mainPoints: ['사용료 인상'], laws: ['지방공무원 교육훈련법'] });
  assert.notEqual(c.blocks[0].style, 'blank');
  assert.equal(c.blocks.find((b) => b.text === '사용료를 현실화하려는 것임.').style, 'text');
  assert.equal(c.blocks.find((b) => /^가\. 사용료 인상/.test(b.text)).style, 'indent');
});

test('N6:대비표 조 머리 뒤 “1. 3.5퍼센트 이하인 경우”는 첫 호, “2025. 1. 1.부터”는 본문', async () => {
  const { parseCompareTables } = await import('../src/bill/compare-table.js');
  const head = [['현      행'], ['개   정   안']];
  const h = parseCompareTables([{ rows: [head, [['제3조(감면) 1. 3.5퍼센트 이하인 경우'], ['제3조(감면) 1. 4.5퍼센트 이하인 경우']]] }]);
  assert.ok(h.changes.length && h.changes.every((c) => c.level === 'ho'));
  const d = parseCompareTables([{ rows: [head, [['제3조(시행일) 2025. 1. 1.부터 적용한다.'], ['제3조(시행일) 2026. 1. 1.부터 적용한다.']]] }]);
  assert.deepEqual(d.changes.map((c) => c.level), ['jo']);
});
