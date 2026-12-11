// 일부개정 덤 고침(2026. 12. 11.)
//   7: 개정문에서 옮겨 적은 find(이하 ‘원장’이라 한다)가 현행 (이하 “원장”이라 한다)과 따옴표 모양만 달라 “없습니다”로 거부되던 일
//   8: 주요내용 “…옮김”에 “함”을 덧붙여 “옮김함”이 되던 일
//   관계법령: 인용 조문이 없고 이번에 고친 글에도 나오지 않는 법령은 빼지 않고 “이번 개정과 관계없어 보임”으로 낮춘다(놓침 금지)
process.env.LAW_OFFLINE = '1';
process.env.ANTHROPIC_API_KEY = 'sk-ant-test-should-not-be-used';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

globalThis.fetch = async () => { throw new Error('시험: 인터넷 호출 금지'); };
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'ra-quotes-'));
process.env.MCP_OUT_DIR = OUT;
after(() => fs.rmSync(OUT, { recursive: true, force: true }));

const { handle } = await import('../src/mcp/server.js');
const { hamPoint } = await import('../src/hwpx/amend-doc.js');
const { relatedLaws } = await import('../src/notice/related.js');

let seq = 0;
const call = async (name, args) => {
  const res = await handle({ jsonrpc: '2.0', id: ++seq, method: 'tools/call', params: { name, arguments: args } });
  const text = res.result.content[0].text;
  return { text, isError: !!res.result.isError, data: res.result.isError ? null : JSON.parse(text) };
};

const NAME = '대전광역시인재개발원 강사 규정';
const RAW = [
  NAME,
  '제1조(목적) 이 규정은 강사에 필요한 사항을 정함을 목적으로 한다.',
  '제5조(강사의 구분) 강사는 다음 각 호와 같이 구분한다.',
  '1. 전임강사: 대전광역시인재개발원장(이하 “원장”이라 한다)은 소속 공무원 중에서 지정한다.',
  '2. 외래강사: 원장이 위촉한 사람',
  '부칙',
  '이 훈령은 발령한 날부터 시행한다.',
].join('\n');
const base = { jurisdiction: '대전광역시', ordinance: NAME, ordinance_text: RAW, kind: '훈령' };

test('7: 따옴표 모양만 다른 find도 찾고, 개정문은 현행 글자로, 대비표 개정안 칸은 겹따옴표로 — 자체 대조 일치', async () => {
  for (const [find, replace] of [
    ['대전광역시인재개발원장(이하 “원장”이라 한다)은', '대전광역시인재개발원장(이하 “원장”이라 한다)은 매년'],
    ['대전광역시인재개발원장(이하 ‘원장’이라 한다)은', '대전광역시인재개발원장(이하 ‘원장’이라 한다)은 매년'],
    ['대전광역시인재개발원장(이하 "원장"이라 한다)은', '대전광역시인재개발원장(이하 "원장"이라 한다)은 매년'],
  ]) {
    const r = await call('make_amendment_text', { ...base, edits: [{ type: 'replace', target: '제5조제1호', find, replace }] });
    assert.ok(!r.isError, r.text);
    assert.ok(!r.data.거부된_지시, `${find}: ${JSON.stringify(r.data.거부된_지시)}`);
    assert.match(r.data.개정문, /제5조제1호 중 “대전광역시인재개발원장\(이하 ‘원장’이라 한다\)은”을 “대전광역시인재개발원장\(이하 ‘원장’이라 한다\)은 매년”으로 한다\./);
    assert.match(r.data.자체_대조, /1\/1 일치/);
    // 대비표 개정안 칸: 바뀐 곳만 “매년”, 따옴표 때문에 통째로 다르게 나오지 않는다
    assert.match(r.text, /-매년 -/);
    assert.doesNotMatch(r.text, /‘원장’이라 한다\)은 매년 소속/);
  }
});

test('8: 주요내용 끝이 명사형(ㅁ)이면 “함”을 붙이지 않는다', () => {
  assert.equal(hamPoint('제5조를 제6조로 옮김(안 제6조)'), '제5조를 제6조로 옮김(안 제6조).');
  assert.equal(hamPoint('등록 절차를 둠'), '등록 절차를 둠.');
  assert.equal(hamPoint('교육 대상을 넓힘'), '교육 대상을 넓힘.');
  assert.equal(hamPoint('강사료 기준 정비'), '강사료 기준 정비함.');
  assert.equal(hamPoint('규정함.'), '규정함.');
  assert.equal(hamPoint('필요한 사항을 정한다'), '필요한 사항을 정한다.');
  // ㅁ으로 끝나는 보통 명사는 그대로 “함”
  assert.equal(hamPoint('강사 선발 시험'), '강사 선발 시험함.');
});

test('관계법령: 인용 조문이 없을 때 이번에 고친 글에 나오면 “확인 필요”, 나오지 않으면 “관계없어 보임”으로 낮춤(빼지 않음)', async () => {
  const law = '지방공무원 교육훈련법';
  const basis = `제1조(목적) 이 규정은 「${law}」에 따라 강사에 필요한 사항을 정함을 목적으로 한다.`;
  const lookup = async () => { throw new Error('조회하지 않아야 함'); };
  const off = await relatedLaws([law], [basis, '원장은 매년 강사를 지정한다.'], { lookup, changed: ['원장은 매년 강사를 지정한다.'] });
  assert.equal(off.length, 1);
  assert.equal(off[0].unrelated, true);
  assert.match(off[0].note, /이번 개정과 관계없어 보입니다/);
  const on = await relatedLaws([law], [`원장은 「${law}」에 따라 강사를 지정한다.`], { lookup, changed: [`원장은 「${law}」에 따라 강사를 지정한다.`] });
  assert.ok(!on[0].unrelated);
  assert.match(on[0].note, /확인 필요/);
  // 약칭(이하 “법”이라 한다)으로만 나와도 이번 개정과 관계있음
  const abbr = await relatedLaws([law], ['원장은 법에 따라 강사를 지정한다.'], { lookup, abbrText: `「${law}」(이하 “법”이라 한다)`, changed: ['원장은 법에 따라 강사를 지정한다.'] });
  assert.ok(!abbr[0].unrelated);
  // changed를 주지 않는 쪽(제정안 등)은 예전 그대로
  const old = await relatedLaws([law], [basis], { lookup });
  assert.ok(!old[0].unrelated);
  assert.match(old[0].note, /확인 필요/);
});
