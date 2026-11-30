// 10. 26. 사무실 PC 점검에서 고친 것 — 부칙 조 나누기, 행정규칙 대체 목록
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { numberAddenda } from '../src/ordinance/render.js';
import { successorFor } from '../src/checkup/index.js';
import { procedureFor } from '../src/procedure/index.js';
import { listLeadText } from '../src/amend-cli.js';
import { structureOrdinance } from '../src/ordinance/structure.js';

test('절차: 규제 목록(“…구역을 금연구역으로 지정한다”)에 호를 더하면 새 호에 규제 낱말이 없어도 상위법 위임·규제 심사 — 지원 목록에 더하면 아님', () => {
  const st = structureOrdinance({ name: '대구광역시 금연환경 조성 및 간접흡연 피해방지 조례', org: '대구광역시', articles: [
    { jo: 4, joSub: 0, label: '제4조', title: '금연구역의 지정', text: '제4조(금연구역의 지정) ① 시장은 간접흡연 피해를 막기 위하여 다음 각 호의 구역을 금연구역으로 지정한다.\n1. 도시공원\n2. 버스정류소\n② 시장은 금연구역을 알리는 표지를 설치하여야 한다.' },
    { jo: 8, joSub: 0, label: '제8조', title: '지원', text: '제8조(지원) 시장은 다음 각 호의 사업에 예산의 범위에서 비용을 지원할 수 있다.\n1. 금연 교육\n2. 금연 홍보' },
  ] });
  const ban = [{ type: 'insert', loc: { jo: 4, joSub: 0, hang: 1, ho: 1, hoSub: 2, mok: 0 }, text: '1의2. 어린이공원의 경계선으로부터 10미터 이내의 구역' }];
  assert.match(listLeadText(st, ban), /금연구역으로 지정한다/);
  const p = procedureFor({ kind: '조례', mode: 'amend', org: '대구광역시', text: ban[0].text, lead: listLeadText(st, ban), edits: ban });
  assert.ok(p.steps.some((s) => s.id === 'delegation' && s.need === 'must'));
  assert.ok(p.steps.some((s) => s.id === 'regulation'));
  const support = [{ type: 'insert', loc: { jo: 8, joSub: 0, hang: 0, ho: 3, hoSub: 0, mok: 0 }, text: '3. 금연 상담' }];
  const q = procedureFor({ kind: '조례', mode: 'amend', org: '대구광역시', text: support[0].text, lead: listLeadText(st, support), edits: support });
  assert.ok(!q.steps.some((s) => s.id === 'delegation' || s.id === 'regulation'));
});

test('부칙: 규정이 둘 이상인데 조 머리가 없으면 “제1조(시행일) … 제2조(경과조치) …”로 나눈다 (수원시 주차장 조례 감면 개정)', () => {
  assert.deepEqual(numberAddenda(['이 조례는 공포한 날부터 시행한다.', '이 조례 시행 전에 발행된 월 정기권의 주차요금에 대해서는 종전의 규정에 따른다.']), [
    '제1조(시행일) 이 조례는 공포한 날부터 시행한다.',
    '제2조(경과조치) 이 조례 시행 전에 발행된 월 정기권의 주차요금에 대해서는 종전의 규정에 따른다.',
  ]);
  assert.deepEqual(numberAddenda(['이 규칙은 공포한 날부터 시행한다.', '제5조의 개정규정은 이 규칙 시행 이후 신청하는 경우부터 적용한다.']).map((s) => s.slice(0, 8)), ['제1조(시행일)', '제2조(적용례)']);
  // 하나뿐이거나 AI가 이미 조로 나눴으면 그대로
  assert.deepEqual(numberAddenda(['이 조례는 공포한 날부터 시행한다.']), ['이 조례는 공포한 날부터 시행한다.']);
  const done = ['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(경과조치) 종전의 규정에 따른다.'];
  assert.deepEqual(numberAddenda(done), done);
});

test('대체 목록: 「지방자치단체 세출예산 집행기준」(예규) → 「지방자치단체 회계관리에 관한 훈령」 [별표 2]', () => {
  const s = successorFor('지방자치단체 세출예산 집행기준');
  assert.equal(s?.to, '지방자치단체 회계관리에 관한 훈령');
  assert.match(s.note, /별표 2/);
});
