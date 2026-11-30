// 부처 검토의견 서식: 머리 글자 사이 띄어쓰기(“개 정 안”, “검 토 의 견”)와 사유 칸에 글머리 “ㅇ”만 찍힌 빈 행
// (폐기물관리법 일부개정법률안 의견조회 서식, 2026. 11. 22. — 폴더째 올려도 “검토의견 서식을 찾지 못함”이던 것)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findOpinionTable } from '../src/hwpx/opinion-form.js';

const tc = (col, row, text, { colSpan = 1, rowSpan = 1 } = {}) =>
  `<hp:tc name="" header="${row < 2 ? 1 : 0}"><hp:subList><hp:p><hp:run charPrIDRef="7">${text ? `<hp:t>${text}</hp:t>` : ''}</hp:run></hp:p></hp:subList><hp:cellAddr colAddr="${col}" rowAddr="${row}"/><hp:cellSpan colSpan="${colSpan}" rowSpan="${rowSpan}"/><hp:cellSz width="25000" height="2339"/></hp:tc>`;
const table = (lastReasonText) => `<hs:sec><hp:p><hp:run><hp:tbl rowCnt="3" colCnt="3"><hp:sz width="75429" widthRelTo="ABSOLUTE" height="19725"/>`
  + `<hp:tr>${tc(0, 0, '개 정 안', { rowSpan: 2 })}${tc(1, 0, '검 토 의 견', { colSpan: 2 })}</hp:tr>`
  + `<hp:tr>${tc(1, 1, '수정안')}${tc(2, 1, '사  유')}</hp:tr>`
  + `<hp:tr>${tc(0, 2, '')}${tc(1, 2, '')}${tc(2, 2, lastReasonText)}</hp:tr></hp:tbl></hp:run></hp:p></hs:sec>`;

test('글머리 “ㅇ”만 든 빈 행·띄어 쓴 머리도 의견 표로 — 개정안 | 수정안 | 사유', () => {
  for (const mark of ['ㅇ', '○', '-', '']) {
    const t = findOpinionTable(table(mark));
    assert.ok(t, `글머리 “${mark}”`);
    assert.deepEqual(t.roles, { provision: 0, revision: 1, reason: 2 });
  }
});

test('실제 글이 든 행은 여전히 빈 행이 아니다', () => {
  const why = [];
  assert.equal(findOpinionTable(table('ㅇ 의견 없음'), why), null);
  assert.match(why.join(), /빈 행/);
});
