// 새 호를 끼워 넣는 자리 — 내용이 가장 가까운 호 바로 뒤에 가지번호로, “그 밖에” 호 앞·뒤에 기계적으로 넣지 않음 (AI·네트워크 없이)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { systemFor } from '../src/ordinance/draft.js';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { validateEdits } from '../src/ordinance/edits.js';

test('개정 지시문: 가장 가까운 호 뒤 가지번호, “그 밖에” 호 앞 습관 금지, 이웃 항목과 같은 문장 틀', () => {
  const s = systemFor({ legalOffice: '대전광역시 법무담당관' });
  assert.match(s, /내용이 가장 가까운 기존 조·호 바로 뒤에 가지번호\(예: 제1호 다음이면 제1호의2\)/);
  assert.match(s, /맨 뒤나 “그 밖에 …” 호 바로 앞에 습관적으로 넣지 않고/);
  assert.match(s, /문장 틀과 용어는 이웃 항목과 똑같이 맞춥니다/);
});

test('검증: “그 밖에” 호 바로 뒤 신설은 거부, 가장 가까운 호 뒤 가지번호(제1호의2)는 받음', () => {
  const st = structureOrdinance({ name: '대전광역시 공공시설 개방 조례', org: '대전광역시', articles: [
    { jo: 5, text: '제5조(이용 대상) 공공시설은 다음 각 호의 사람이 이용할 수 있다.1. 대전광역시에 주민등록이 되어 있는 사람2. 대전광역시에 있는 직장에 다니는 사람3. 대전광역시에 있는 학교에 다니는 사람4. 그 밖에 시장이 인정하는 사람' },
  ] });
  const text = '세종특별자치시에 주민등록이 되어 있는 사람';
  const good = validateEdits(st, [{ type: 'insert', target: '제5조제1호의2', text }]);
  assert.equal(good.errors.length, 0);
  assert.equal(good.ok[0].key, '제5조제1호의2');
  for (const target of ['제5조제5호', '제5조제4호의2']) {
    const r = validateEdits(st, [{ type: 'insert', target, text }]);
    assert.equal(r.ok.length, 0, target);
    assert.match(r.errors[0].message, /“그 밖에 …”\) 뒤에는 넣지 않습니다 — 내용이 가장 가까운 호 바로 뒤에 가지번호/, target);
  }
});
