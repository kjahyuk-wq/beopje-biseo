/**
 * 자가진단 3번(포괄적 재위임) — 같은 조에 골자가 있고 세부만 규칙에 맡긴 문장은 ‘참고’(2026. 12. 2. 사용자 판단)
 *   대전 도시 및 주거환경정비 조례 제60조④ “포상금위원회 구성 및 지급기준 등에 관한 세부적인 사항은 규칙으로 정한다”:
 *   ①~③에 대상(신고·고발한 자), 요건(형 확정 등), 절차(위원회 의결·자료 제출·통지), 제외 사유(이미 신고된 건·익명)가 있다.
 *   놓침 금지: 골자 없이 “지급기준 등은 규칙으로”처럼 통째로 넘기면 그대로 ‘확인 필요’.
 * 법제처·AI를 부르지 않는다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selfCheck } from '../src/enact/selfcheck.js';

const prov = (label, text, title = '') => ({ label, title, text, delegation: text.split('\n').filter((l) => /조례로\s*정(?:한다|하는|할|하여야)|조례(?:로|에)\s*정하는\s*바에\s*따라/.test(l)) });
const LAW = { name: '시험정비법', provisions: [prov('제50조', '시ㆍ도지사는 제40조를 위반한 행위를 신고한 자에게 시ㆍ도조례로 정하는 바에 따라 포상금을 지급할 수 있다.', '포상금')] };
const run = (articles, existing = true) => selfCheck({ title: '대전광역시 시험정비 조례', articles }, { home: '대전광역시', laws: [LAW], existing });
const art = (jo, title, text) => ({ jo, joSub: 0, title, text });
const purpose = art(1, '목적', '이 조례는 「시험정비법」에서 위임된 사항을 규정함을 목적으로 한다.');
const third = (r) => r.items.find((x) => x.no === '3');
const GIST = '① 시장은 「시험정비법」 제50조에 따라 위반행위를 신고한 자에 대하여 포상금을 지급할 수 있다.② 시장은 위반행위를 신고 또는 고발한 자에게 그 사건에 대하여 형의 선고 등이 확정되는 경우 포상금심사위원회의 의결을 거쳐 포상금을 지급할 수 있다.③ 신고하려는 자는 증명자료를 첨부하여 시장에게 제출하여야 하며, 시장은 그 처리결과를 신청자에게 통지하여야 한다. 다만, 익명으로 신고한 경우에는 그러하지 아니하다.';

test('3번: 같은 조의 다른 항에 대상·요건·절차가 있고 “세부적인 사항”만 넘기면 참고 — 조 제목의 핵심(지급기준)이 있어도', () => {
  const r = run([purpose, art(9, '신고포상금 지급기준', `${GIST}④ 시장은 포상금 지급에 따른 포상금심사위원회 구성 및 지급기준 등에 관한 세부적인 사항은 규칙으로 정한다.`)]);
  const f = third(r).found;
  assert.equal(f.length, 1); assert.equal(f[0].lv, 3);
  assert.equal(f[0].why, '골자(대상·요건·절차)는 조례에 있고 세부만 규칙에 맡겼습니다');
  assert.match(f[0].detail, /금액 상한\(지급한도 등\)이 규칙에만 있으면 조례에 두는 것도 검토하세요\.$/);
  assert.equal(third(r).answer, null, '참고만 있으면 담당자 확인으로 둔다');
  // “세부사항”, “구체적인 사항”도 같다
  for (const w of ['세부사항', '구체적인 사항']) assert.equal(third(run([purpose, art(9, '신고포상금 지급기준', `${GIST}④ 포상금 지급기준 등에 관한 ${w}은 규칙으로 정한다.`)])).found[0].lv, 3, w);
  // 새로 쓰는 조례안은 예전대로 본다
  assert.equal(third(run([purpose, art(9, '신고포상금 지급기준', `${GIST}④ 시장은 포상금 지급기준 등에 관한 세부적인 사항은 규칙으로 정한다.`)], false)).found[0].lv, 2);
});

test('3번 놓침 금지: 골자 없이 지급기준을 통째로 넘기면 확인 필요 — “세부적인”이 있어도, 한도액ㆍ조건을 넘기며 요건이 없어도', () => {
  // 대상만 있고 요건·절차가 없다
  const bare = third(run([purpose, art(9, '신고포상금 지급기준', '① 시장은 「시험정비법」 제50조에 따라 위반행위를 신고한 자에게 포상금을 지급할 수 있다.② 포상금의 지급기준 등에 관한 세부적인 사항은 규칙으로 정한다.')])).found;
  assert.equal(bare.length, 1); assert.equal(bare[0].lv, 2); assert.ok(!bare[0].why);
  // “세부”라는 말 없이 통째로
  const whole = third(run([purpose, art(9, '신고포상금 지급기준', `${GIST}④ 포상금의 지급기준 등에 필요한 사항은 규칙으로 정한다.`)])).found;
  assert.equal(whole[0].lv, 2);
  // 한도액ㆍ조건을 넘기는데 조례에 요건(어떤 경우)이 없다 — 대상·절차만 있음
  const noCond = third(run([purpose, art(9, '포상금', '① 시장은 「시험정비법」 제50조에 따라 위반행위를 신고한 자에게 포상금을 지급할 수 있다.② 포상금을 받으려는 자는 시장에게 신청하여야 한다.③ 포상금의 한도액과 지급조건 등에 관한 세부적인 사항은 규칙으로 정한다.')])).found;
  assert.equal(noCond[0].lv, 2);
});

test('3번: 이 문장이 가리킨 앞 조에 골자가 있어도 참고, 법 조문 번호는 앞 조로 읽지 않는다', () => {
  const r = run([purpose,
    art(8, '포상금 지급', GIST),
    art(9, '포상금 세부기준', '제8조와 「시험정비법」 제50조에 따른 포상금의 지급기준 등에 관한 세부적인 사항은 규칙으로 정한다.')]);
  assert.equal(third(r).found.find((x) => /^제9조/.test(x.article)).lv, 3);
  // “같은 법 제8조”는 이 조례의 제8조가 아니다
  const r2 = run([purpose,
    art(8, '포상금 지급', GIST),
    art(9, '포상금 세부기준', '「시험정비법」 제50조 및 같은 법 제8조에 따른 포상금의 지급기준 등에 관한 세부적인 사항은 규칙으로 정한다.')]);
  assert.equal(third(r2).found.find((x) => /^제9조/.test(x.article)).lv, 2);
});
