// 훈령(학칙) 일부개정 — 인재개발원 학칙을 MCP로 고치다 나온 문제(2026. 12. 4.)
//   ① 대시가 여러 조각으로 쪼개지는 줄은 전문을 싣고 바뀐 어절에 밑줄 ② 훈령은 안 제목 “일부개정규정안”, 부칙 “발령한 날”, 입법예고문 없음
//   ③ 별지 서식 글자 바꾸기(form_replace) ④ 파일을 응답에 담아 받기(return_file)
// 실제 AI·인터넷 호출 없이, 넣은 원문(ordinance_text)만으로 본다. 원문은 시험용으로 줄인 것
process.env.LAW_OFFLINE = '1';
process.env.ANTHROPIC_API_KEY = 'sk-ant-test-should-not-be-used';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

globalThis.fetch = async () => { throw new Error('시험: 인터넷 호출 금지'); };
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'ra-hun-'));
process.env.MCP_OUT_DIR = OUT;
after(() => fs.rmSync(OUT, { recursive: true, force: true }));

const { handle } = await import('../src/mcp/server.js');
const { compareMarks } = await import('../src/bill/compare-marks.js');

let seq = 0;
const call = async (name, args) => {
  const res = await handle({ jsonrpc: '2.0', id: ++seq, method: 'tools/call', params: { name, arguments: args } });
  const text = res.result.content[0].text;
  return { text, isError: !!res.result.isError, data: res.result.isError ? null : JSON.parse(text), content: res.result.content };
};

const NAME = '대전광역시인재개발원 학칙';
const OLD9 = '총교육훈련시간의 3분의 1이상 불참한 경우. 다만, 12주 초과 과정은 20분의 1이상 불참한 경우(제8조제3항제1호 및 제4호에 해당하는 사유인 경우에는 불참시간에 포함하지 않는다.)';
const NEW9 = '총교육훈련시간의 3분의 1 이상 불참한 경우. 다만, 12주 초과 과정은 총교육훈련시간의 20분의 1 이상 불참한 경우로 하며, 불참시간을 계산할 때 제8조제3항제1호 및 제4호에 해당하는 사유로 불참한 시간은 포함하지 않는다.';
const RAW = [
  NAME,
  '제1조(목적) 이 학칙은 대전광역시인재개발원의 교육훈련 운영에 필요한 사항을 정함을 목적으로 한다.',
  '제11조(퇴교) 원장은 교육생이 다음 각 호의 어느 하나에 해당하면 퇴교를 명할 수 있다.',
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((k) => `${k}. 퇴교 사유 ${k}에 해당하는 경우`),
  `9. ${OLD9}`,
  '제12조(교육생 대표) 교육생 대표는 교학과장이 지명한다.',
  '부칙',
  '이 학칙은 발령한 날부터 시행한다.',
].join('\n');
const base = { jurisdiction: '대전광역시', ordinance: NAME, ordinance_text: RAW };
const EDIT9 = { type: 'rewrite', target: '제11조제9호', text: NEW9 };

test('이름으로 종류를 알 수 없는 학칙은 조례로 짐작하지 않고 kind를 묻는다', async () => {
  const r = await call('make_amendment_text', { ...base, edits: [EDIT9] });
  assert.ok(r.isError);
  assert.match(r.text, /kind/);
});

test('훈령: 안 제목 “일부개정규정안”, 부칙은 본문의 자기 이름대로 “이 학칙은 발령한 날부터”(정답지 h-02)', async () => {
  const r = await call('make_amendment_text', { ...base, kind: '훈령', edits: [EDIT9] });
  assert.ok(!r.isError, r.text);
  assert.equal(r.data.종류, '훈령');
  assert.equal(r.data.안_제목, `${NAME} 일부개정규정안`);
  assert.deepEqual(r.data.부칙, ['이 학칙은 발령한 날부터 시행한다.']);
  assert.match(r.data.개정문, /^대전광역시인재개발원 학칙 일부를 다음과 같이 개정한다\./);
  assert.match(r.data.자체_대조, /일치|맞음|오류 없/);
  assert.doesNotMatch(r.data.자체_대조, /오류 \d/);
});

test('9호처럼 대시가 여러 조각으로 쪼개지는 줄은 개정안 칸에 전문, 바뀐 어절만 밑줄', async () => {
  const r = await call('make_amendment_text', { ...base, kind: '훈령', edits: [EDIT9] });
  const row = r.data.신구조문대비표.find((x) => x.개정안.includes('9.'));
  assert.ok(row.개정안.includes(NEW9), row.개정안);
  assert.doesNotMatch(row.개정안, /-{3}/);
  assert.ok(row.현행.includes(OLD9));
});

test('조각이 적은 줄은 지금처럼 대시', async () => {
  const r = await call('make_amendment_text', { ...base, kind: '훈령', edits: [{ type: 'replace', target: '제12조', find: '교학과장', replace: '교육운영과장' }] });
  const row = r.data.신구조문대비표.find((x) => x.현행.includes('제12조'));
  assert.match(row.개정안, /-{3,}교육운영과장이-{3,}\./);
});

test('전문으로 실은 줄의 밑줄은 바뀐 어절만 — 띄어쓰기만 바뀐 “1이상 → 1 이상”도 한 덩어리', () => {
  const marks = compareMarks([`9. ${OLD9}`], [`9. ${NEW9}`], { oldBody: OLD9, newBody: NEW9 });
  const under = marks.new[0].filter((s) => s.u).map((s) => s.s);
  assert.ok(under.includes('1 이상'));
  assert.ok(!under.some((s) => s.includes('3분의')));
  assert.ok(marks.old[0].some((s) => s.u && s.s === '1이상'));
});

test('훈령 한글 파일: 개정안 하나만(입법예고문 없음), 의안 앞장에 예고 기간 줄 없음(billCover 시험은 아래)', async () => {
  const r = await call('write_amendment_hwpx', { ...base, kind: '훈령', submitter: '대전광역시인재개발원장', edits: [EDIT9] });
  assert.ok(!r.isError, r.text);
  assert.equal(r.data.만든_파일.length, 1);
  assert.match(r.data.만든_파일[0].경로, /_일부개정규정안\.hwpx$/);
});

test('조례는 그대로: 제목 “일부개정조례안”, 입법예고문까지 두 파일', async () => {
  const raw = RAW.replace(NAME, '대전광역시인재개발원 운영 조례').replace('이 학칙은', '이 조례는');
  const r = await call('write_amendment_hwpx', { jurisdiction: '대전광역시', ordinance: '대전광역시인재개발원 운영 조례', ordinance_text: raw, edits: [EDIT9] });
  assert.ok(!r.isError, r.text);
  assert.equal(r.data.만든_파일.length, 2);
  assert.match(r.data.안_제목, /일부개정조례안$/);
});


test('의안 앞장: 훈령(noticeLine false)은 입법예고 기간 줄이 없고, 제출자는 받은 값', async () => {
  const { billCover } = await import('../src/hwpx/amend-doc.js');
  const hun = billCover({ submitter: '대전광역시인재개발원장', noticeLine: false }).lines.join('\n');
  assert.doesNotMatch(hun, /입법예고/);
  assert.match(hun, /대전광역시인재개발원장/);
  assert.match(billCover({}).lines.join('\n'), /입법예고 기간/);
});

test('별지 서식 글자 바꾸기: 같은 글자는 “각각”으로 한 줄, 대비표는 서식마다 한 행', async () => {
  const forms = [
    { type: 'form_replace', target: '별지 제1호서식', find: '교학과장', replace: '교육운영과장', where: '허가원 중 결재란' },
    { type: 'form_replace', target: '별지 제4호 서식', find: '교학과장', replace: '교육운영과장' },
    { type: 'form_replace', target: '별지 제2호서식', find: '제9조에 따라', replace: '제9조 및 제11조에 따라' },
  ];
  const r = await call('make_amendment_text', { ...base, kind: '훈령', edits: [EDIT9, ...forms] });
  assert.ok(!r.isError, r.text);
  const lines = r.data.개정문.split('\n');
  // 고칠 곳(where)이 있는 서식은 개정문에도 그 곳을 쓴다 — 대비표와 같게(전반검토3 Codex 3, 길라잡이 386쪽)
  // 자리 이름의 ‘중’은 ‘의’로 이어 “… 중 … 중”으로 겹치지 않게(정답지 g-06, 우리 판단)
  assert.ok(lines.includes('별지 제1호서식 허가원의 결재란 중 “교학과장”을 “교육운영과장”으로 한다.'), r.data.개정문);
  assert.ok(lines.includes('별지 제4호서식 중 “교학과장”을 “교육운영과장”으로 한다.'), r.data.개정문);
  assert.ok(lines.includes('별지 제2호서식 중 “제9조에 따라”를 “제9조 및 제11조에 따라”로 한다.'));
  assert.ok(lines.findIndex((l) => l.startsWith('별지')) > lines.findIndex((l) => l.includes('제11조제9호')), '서식은 조문 뒤');
  const rows = r.data.신구조문대비표.filter((x) => x.현행.startsWith('[별지'));
  assert.deepEqual(rows.map((x) => [x.현행, x.개정안]), [
    ['[별지 제1호서식] 허가원 중 결재란 “교학과장”', '[별지 제1호서식] 허가원 중 결재란 “교육운영과장”'],
    ['[별지 제2호서식] “제9조에 따라”', '[별지 제2호서식] “제9조 및 제11조에 따라”'],
    ['[별지 제4호서식] “교학과장”', '[별지 제4호서식] “교육운영과장”'],
  ]);
  assert.ok(r.data.검토할_것.some((w) => /서식 파일은 읽지 않았습니다/.test(w)));
});

test('별지 서식만 고쳐도 개정문·한글 파일이 만들어진다, 서식 자리를 못 읽으면 거부', async () => {
  const r = await call('make_amendment_text', { ...base, kind: '훈령', edits: [{ type: 'form_replace', target: '별지 제3호서식', find: '교학과장', replace: '교육운영과장' }, { type: 'form_replace', target: '서식 3', find: 'a', replace: 'b' }] });
  assert.ok(!r.isError, r.text);
  assert.match(r.data.개정문, /별지 제3호서식 중 “교학과장”을 “교육운영과장”으로 한다\./);
  assert.equal(r.data.거부된_지시.length, 1);
  const w = await call('write_amendment_hwpx', { ...base, kind: '훈령', edits: [{ type: 'form_replace', target: '별지 제3호서식', find: '교학과장', replace: '교육운영과장' }] });
  assert.ok(!w.isError, w.text);
  assert.equal(w.data.만든_파일.length, 1);
});

test('return_file: 한글 파일을 응답에 MCP resource(base64)로 담는다, 글(JSON)에는 파일 내용이 없다', async () => {
  const r = await call('write_amendment_hwpx', { ...base, kind: '훈령', return_file: true, edits: [EDIT9] });
  assert.ok(!r.isError, r.text);
  const res = r.content.filter((c) => c.type === 'resource');
  assert.equal(res.length, 1);
  assert.match(res[0].resource.uri, /^file:\/\/\//);
  assert.equal(res[0].resource.mimeType, 'application/hwp+zip');
  const buf = Buffer.from(res[0].resource.blob, 'base64');
  assert.equal(buf.subarray(0, 2).toString(), 'PK'); // hwpx는 zip
  assert.doesNotMatch(r.text, /blob/);
  assert.match(r.data.받는_방법, /응답에 담았습니다/);
  const plain = await call('write_amendment_hwpx', { ...base, kind: '훈령', edits: [EDIT9] });
  assert.equal(plain.content.length, 1);
});

// 훈령·예규 한글 파일을 실제 인재개발원 학칙·훈령 개정안 꼴로(2026. 12. 8. 참고자료 비교, 사용자 결정 “한 조 한 칸”)
test('훈령 앞장: 의안번호 표 없음, 1. 개정이유, 주요내용 “…함.”, 라. 기타 1)~6)', async () => {
  const { billCover } = await import('../src/hwpx/amend-doc.js');
  const c = billCover({ rule: true, reason: '직제 개편을 반영하려는 것임.', mainPoints: ['학적 담당 부서 명칭 정비(안 제12조)', '이수 기준 명확화함'], laws: ['지방공무원 교육훈련법'] });
  const text = c.lines.join('\n');
  assert.ok(!c.blocks.some((b) => b.style === 'meta'));
  assert.doesNotMatch(text, /의안번호|제출자|입법예고/);
  assert.match(text, /^1\. 개정이유/);
  assert.ok(c.lines.includes('가. 학적 담당 부서 명칭 정비함(안 제12조).'), text);
  assert.ok(c.lines.includes('나. 이수 기준 명확화함.'));
  assert.ok(c.lines.includes('가. 관계법령 : 「지방공무원 교육훈련법」'));
  assert.ok(c.lines.includes('나. 예산조치 : 별도조치 필요 없음'));
  assert.ok(c.lines.some((l) => /1\) 신ㆍ구조문대비표 : 별첨/.test(l)));
  assert.ok(c.lines.some((l) => /6\) 행정예고 : 해당 없음/.test(l)));
  // 규제·비용 판단이 있으면 “없음”으로 단정하지 않는다
  const w = billCover({ rule: true, cost: true, regulation: true }).lines.join('\n');
  assert.match(w, /비용 수반 여부 확인/);
  assert.match(w, /규제 신설ㆍ강화 해당 여부 확인/);
});

test('대비표 한 조 한 칸: 조 머리 줄부터 다음 조 전까지 한 행으로, 밑줄 범위도 함께', async () => {
  const { joRows } = await import('../src/hwpx/amend-doc.js');
  const rows = [
    [['제11조(이수) ① 생략'], ['제11조(이수) ① (현행과 같음)']],
    [['  9. 옛 글'], ['  9. 새 글']],
    [['제12조(담당) 교학과장이 한다.'], ['제12조(담당) ----교육운영과장이 ----.']],
    [['[별지 제1호서식] “교학과장”'], ['[별지 제1호서식] “교육운영과장”']],
  ];
  const g = joRows(rows);
  assert.equal(g.length, 3);
  assert.deepEqual(g[0][1], ['제11조(이수) ① (현행과 같음)', '  9. 새 글']);
  assert.equal(g[0].premarks.new.length, 2);
  assert.ok(g[0].premarks.new[1].some((s) => s.u), '9호 바뀐 글 밑줄');
});

test('훈령 한글 파일: 번호 줄 “대전광역시 훈령 제 호”, 앞장에 의안번호 없음', async () => {
  const { readHwpx } = await import('../src/hwpx/package.js');
  const r = await call('write_amendment_hwpx', { ...base, kind: '훈령', edits: [EDIT9, { type: 'replace', target: '제12조', find: '교학과장', replace: '교육운영과장' }] });
  assert.ok(!r.isError, r.text);
  const pkg = readHwpx(r.data.만든_파일[0].경로);
  const secs = pkg.entries.filter((e) => /^Contents\/section\d+\.xml$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name)).map((e) => [...e.data.toString('utf8').matchAll(/<hp:t>([^<]*)<\/hp:t>/g)].map((m) => m[1]).join(''));
  assert.doesNotMatch(secs[0], /의안번호/);
  assert.match(secs[0], /1\. 개정이유/);
  assert.match(secs[1], /대전광역시 훈령 제/);
  assert.match(secs[0] + secs[1], /일부개정규정안/);
});

// 화면 ‘조례 고치기’에서 훈령(ELIS) 고르기(2026. 12. 8.)
test('ELIS 본문 띄어쓰기 정리: 낫표 안쪽, 조·항 번호 뒤 조사 앞 빈칸만', async () => {
  const { tidyElis } = await import('../src/law/elis.js');
  assert.equal(tidyElis('「 지방공무원 복무규정」 제7조의7제8항 에 따른 자녀돌봄휴가'), '「지방공무원 복무규정」 제7조의7제8항에 따른 자녀돌봄휴가');
  assert.equal(tidyElis('제1호 및 제4호에 해당하는'), '제1호 및 제4호에 해당하는');
  assert.equal(tidyElis('제3조. 이 경우'), '제3조. 이 경우');
});

test('훈령 보고서: 입법예고문·조례 절차 대신 발령 절차 안내', async () => {
  const { renderAmendReport } = await import('../src/report/amend-html.js');
  const r = await call('make_amendment_text', { ...base, kind: '훈령', edits: [EDIT9] });
  assert.ok(!r.isError, r.text);
  const { composeAmendPackage } = await import('../src/amend-cli.js');
  assert.equal(typeof composeAmendPackage, 'function');
  const html = renderAmendReport({ st: { name: NAME }, draft: { edits: [], rejected: [], addenda: ['이 훈령은 발령한 날부터 시행한다.'] }, amendLines: ['x'], compareRows: [], check: { summary: { errors: 0, warnings: 0 }, issues: [] }, title: `${NAME} 일부개정규정안`, files: {}, procedure: { steps: [] }, notice: { title: '입법예고' }, noNotice: true });
  assert.match(html, /발령 절차 안내/);
  assert.doesNotMatch(html, /입법예고문 초안/);
});
