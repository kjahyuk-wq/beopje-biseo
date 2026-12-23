// 조례 개정·제정 오류 고침 (오류찾기_개정제정 2~10·13·15, 덧붙임 A·B) — 재현 입력을 그대로 고정
// 실제 대전 조례(4·5·8번)는 법제처 저장본으로 읽으므로 LAW_OFFLINE을 api.js보다 먼저 정한다
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';

const { ROOT } = await import('../src/config.js');
const { structureOrdinance, parseArticle } = await import('../src/ordinance/structure.js');
const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
const { buildAmendment, buildCompareRows, selfCheck, addendaForKind } = await import('../src/ordinance/render.js');
const { validateAnnexEdits, applyAnnexEdits, annexCheck, buildAnnexCompareRows } = await import('../src/ordinance/annex.js');
const { checkEnactment, maxWon, fineWon, parseWon } = await import('../src/enact/check.js');
const { tidyArticles } = await import('../src/enact/draft.js');
const { enactLines, tidyEnactDraft } = await import('../src/enact-cli.js');
const { runAmend, resolveOrdinance } = await import('../src/amend-cli.js');
const { writeEnactHwpx } = await import('../src/hwpx/amend-doc.js');
const { readZipEntries } = await import('../src/extract/zip.js');
const { validNoticeDate } = await import('../src/notice/index.js');
const { curlyQuotes } = await import('../src/bill/text.js');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const amend = (articles, edits) => {
  const st = structureOrdinance({ name: '시험 조례', articles });
  const { ok, errors } = validateEdits(st, edits);
  const applied = applyEdits(st, ok);
  const lines = buildAmendment(st.name, applied);
  const rows = buildCompareRows(applied);
  return { st, ok, errors, lines, rows, check: selfCheck(lines, rows).check };
};
const A4 = { jo: 4, text: '제4조(위원회) ① 위원회는 10명 이내로 구성한다. ② 위원은 다음 각 호의 사람으로 한다.1. 공무원2. 전문가3. 시민 ③ 임기는 2년으로 한다.' };

test('2번: find “제5조”가 “제5조의2” 안에도 있으면 거부 — 다른 조 번호가 함께 바뀌지 않게', () => {
  const art = [{ jo: 6, text: '제6조(지원) 시장은 제5조 및 제5조의2에 따른 사업을 지원한다.' }];
  const r = amend(art, [{ type: 'replace', target: '제6조', find: '제5조', replace: '제7조' }]);
  assert.equal(r.ok.length, 0);
  assert.match(r.errors[0].message, /다른 조문 번호 “제5조의2에”의 일부/);
  // 바꿀 곳만 가리키면 됨
  const r2 = amend(art, [{ type: 'replace', target: '제6조', find: '제5조 및', replace: '제7조 및' }]);
  assert.equal(r2.errors.length, 0);
  assert.equal(r2.lines[1], '제6조 중 “제5조 및”을 “제7조 및”으로 한다.');
  // 제1호와 제1호의2도 같음
  const r3 = amend([{ jo: 3, text: '제3조(대상) 제2조제1호 및 제1호의2의 사람에게 지원한다.' }], [{ type: 'replace', target: '제3조', find: '제1호', replace: '제2호' }]);
  assert.match(r3.errors[0].message, /다른 조문 번호/);
});

const REFS = { laws: [{ name: '청년기본법', provisions: [{ id: 'L1', label: '제5조', title: '책무', text: '... 조례로 정한다', delegation: ['조례로 정한다'], asked: true }] }], similar: [], home: '대전광역시' };
const arts = (xs) => ({ title: '대전광역시 시험 조례', articles: xs.map(([title, text], i) => ({ jo: i + 1, title, text, basis: [] })), addenda: ['이 조례는 공포한 날부터 시행한다.'] }); // 부칙 없음은 따로 오류(34차)
const notable = (c) => c.issues.filter((i) => i.level !== 'info').map((i) => `${i.level}:${i.title}`);

test('3번: 제정 점검 — 약칭(이하 “법”)·법 제N조·같은 법 시행령·“부터 … 까지”는 이 조례의 조가 아님', async () => {
  const c1 = await checkEnactment(arts([
    ['목적', '이 조례는 「청년기본법」(이하 “법”이라 한다) 제5조에 따라 필요한 사항을 규정함을 목적으로 한다.'],
    ['정의', '이 조례에서 사용하는 용어의 뜻은 법 제3조 및 같은 법 시행령 제2조에서 정하는 바에 따른다.'],
    ['시행규칙', '이 조례의 시행에 필요한 사항은 규칙으로 정한다.'],
  ]), REFS, { verifyCitations: false });
  // 없는 조 오류도, 위임 반영 확인(약칭으로 인용했음)도 없음 — 목적 조항의 약칭은 길라잡이 414쪽에 따라 따로 확인을 띄운다(정답지 f-04)
  assert.deepEqual(notable(c1), ['warn:목적 조항에서 약칭 “법”을 정했습니다 — 목적 조항에서는 약칭을 쓰지 않고, 그 법령을 처음 인용하는 다음 조에서 정하세요(길라잡이 414쪽)']);
  const c2 = await checkEnactment(arts([
    ['목적', '이 조례는 「청년기본법」 제5조부터 제12조까지의 규정에 따라 필요한 사항을 규정함을 목적으로 한다.'],
    ['시행규칙', '시행에 필요한 사항은 규칙으로 정한다.'],
  ]), REFS, { verifyCitations: false });
  assert.deepEqual(notable(c2), []);
  // 곧은따옴표 약칭도 같음, 이 조례 안의 없는 조는 그대로 오류
  const c3 = await checkEnactment(arts([
    ['목적', '이 조례는 「청년기본법」(이하 "법"이라 한다) 제5조에 따른 사항을 규정함을 목적으로 한다.'],
    ['지원', '시장은 제9조에 따른 계획을 세운다.'],
  ]), REFS, { verifyCitations: false });
  assert.deepEqual(notable(c3).filter((x) => !/목적 조항에서 약칭/.test(x)), ['error:없는 조(제9조)를 가리킵니다']); // 목적 조항 약칭 확인은 위와 같음(정답지 f-04)
});

test('4번: 연혁 꺾쇠 짝이 틀린 원문(“[제목개정 2015.8.14.>”)에서 조 본문이 사라지지 않음 — 상수도급수 조례 제6조의2', async () => {
  const a = parseArticle({ text: '제6조의2(보조계량기의 설치) [제목개정 2015.8.14.>①건축주의 설치신청이 있을 경우 설치할 수 있다. ②50세대 이상은 그러하지 아니하다.[본조신설 2014.3.7.]' });
  assert.deepEqual(a.units.map((u) => `${u.key}:${u.text}`), ['제6조의2:', '제6조의2제1항:건축주의 설치신청이 있을 경우 설치할 수 있다.', '제6조의2제2항:50세대 이상은 그러하지 아니하다.']);
  const st = structureOrdinance(await resolveOrdinance('2046885')); // 대전광역시 상수도급수 조례 (저장본 일련번호)
  const hangs = st.units.filter((u) => u.loc.jo === 6 && u.loc.joSub === 2 && u.level === 'hang');
  assert.equal(hangs.length, 5);
  const { ok, errors } = validateEdits(st, [{ type: 'replace', target: '제6조의2제1항', find: '50세대', replace: '30세대' }]);
  assert.equal(errors.length, 0);
  assert.equal(ok.length, 1);
});

test('5번: ① 대신 ⓛ·➀으로 적힌 원문도 항으로 나눔 — 성별영향평가 조례 제13조', async () => {
  const r = amend([{ jo: 13, text: '제13조(자문) ⓛ 시장은 자문을 받을 수 있다. ② 시장은 자문 업무를 위탁할 수 있다.' }], [{ type: 'replace', target: '제13조제2항', find: '위탁', replace: '대행' }]);
  assert.equal(r.errors.length, 0);
  assert.equal(r.lines[1], '제13조제2항 중 “위탁”을 “대행”으로 한다.');
  const d = parseArticle({ text: '제25조(교육) ➀ 관장은 교육을 운영할 수 있다.➁ 수강료를 징수할 수 있다.➂ 종류는 규칙으로 정한다.' });
  assert.deepEqual(d.units.filter((u) => u.level === 'hang').map((u) => u.lead), ['①', '②', '③']);
  const st = structureOrdinance(await resolveOrdinance('2166099')); // 대전광역시 성별영향평가 조례
  assert.ok(st.byKey.has('제13조제2항'));
});

test('6번: 제정 점검 — “시 금고”·“금고의 지정”은 형벌이 아님 (금고에 처한다는 형벌)', async () => {
  const c = await checkEnactment(arts([
    ['목적', '이 조례는 「지방회계법」 제38조에 따른 금고의 지정에 관한 사항을 규정함을 목적으로 한다.'],
    ['금고의 지정', '시장은 금융기관 중에서 시 금고를 지정한다.'],
    ['시행규칙', '시행에 필요한 사항은 규칙으로 정한다.'],
  ]), { laws: [], similar: [] }, { verifyCitations: false });
  assert.ok(!c.issues.some((i) => /형벌/.test(i.title)));
  const c2 = await checkEnactment(arts([['목적', '목적으로 한다.'], ['벌칙', '제1조를 위반한 자는 1년 이하의 징역 또는 금고에 처한다.'], ['벌칙2', '제1조를 위반한 자는 1년 이하의 금고에 처한다.']]), { laws: [], similar: [] }, { verifyCitations: false });
  assert.equal(c2.issues.filter((i) => i.level === 'error' && /형벌/.test(i.title)).length, 2);
});

test('7번: 과태료 한도는 과태료 금액만 본다 — “사업비 2억원”은 과태료가 아님, “1천500만원”은 1,500만원', async () => {
  assert.equal(parseWon('1천500만원'), 15_000_000);
  assert.equal(parseWon('1억5천만원'), 150_000_000);
  assert.equal(parseWon('1,000만 원'), 10_000_000);
  assert.equal(maxWon('1천500만원'), 15_000_000);
  assert.equal(fineWon('① 제2조를 위반한 자에게는 50만원 이하의 과태료를 부과한다. ② 과태료는 사업비 2억원 이상인 사업자에게도 같다.'), 500_000);
  const c = await checkEnactment(arts([
    ['목적', '목적으로 한다.'],
    ['과태료', '① 제1조를 위반한 자에게는 50만원 이하의 과태료를 부과한다. ② 과태료는 사업비 2억원 이상인 사업자에게도 같다.'],
    ['과태료 한도', '제1조를 위반한 자에게는 1천500만원 이하의 과태료를 부과한다.'],
  ]), { laws: [], similar: [] }, { verifyCitations: false });
  const fine = c.issues.filter((i) => /과태료/.test(i.title)).map((i) => `${i.level}:${i.article}`);
  assert.deepEqual(fine, ['warn:제2조(과태료)', 'error:제3조(과태료 한도)']);
});

test('8번: 시행규칙 개정·제정의 부칙은 “이 규칙은 …” — 물품관리 조례 시행규칙을 부칙 없이 수정 지시로 개정', async () => {
  assert.deepEqual(addendaForKind(['이 조례는 공포한 날부터 시행한다.', '이 조례 시행 전에 받은 허가는 이 조례에 따른 것으로 본다.'], '규칙'),
    ['이 규칙은 공포한 날부터 시행한다.', '이 규칙 시행 전에 받은 허가는 이 규칙에 따른 것으로 본다.']);
  assert.deepEqual(addendaForKind(['이 조례는 공포한 날부터 시행한다.'], '조례'), ['이 조례는 공포한 날부터 시행한다.']);
  const st = structureOrdinance(await resolveOrdinance('2165873')); // 대전광역시 물품관리 조례 시행규칙
  const u = st.units.find((x) => /물품/.test(x.text) && x.level !== 'jo');
  const w = u.text.match(/물품[가-힣]*/)[0];
  const last = Math.max(...st.articles.map((a) => a.jo));
  const { draft, pkg } = await runAmend({ query: String(st.mst), edits: [
    { type: 'replace', target: u.key, find: w, replace: w + '등' },
    // A: 새로 쓰는 조문의 곧은따옴표는 “ ”로
    { type: 'insert', target: `제${last + 1}조`, title: '정의', text: '이 규칙에서 "시험물품"이란 시험에 쓰는 물품을 말한다.' },
  ], outDir: tmp('amend8-'), useLlm: false });
  assert.match(pkg.title, /일부개정규칙안$/);
  assert.deepEqual(draft.addenda, ['이 규칙은 공포한 날부터 시행한다.']);
  assert.ok(pkg.amendLines.some((l) => l.includes('“시험물품”이란')));
  assert.ok(!pkg.amendLines.some((l) => l.includes('"')));
  assert.ok(pkg.compareRows.flat(2).some((l) => l.includes('“시험물품”이란')));
  // 제정도 규칙이면
  assert.deepEqual(tidyEnactDraft({ title: '대전광역시 시험 조례 시행규칙', articles: [], addenda: ['이 조례는 공포한 날부터 시행한다.'] }).addenda, ['이 규칙은 공포한 날부터 시행한다.']);
});

test('9번·B: 호가 딸린 항 삭제, 조 전체 삭제 — 자체 대조 오류·짝 경고 없음 (“_검토필요”가 붙지 않음)', () => {
  const h = amend([A4], [{ type: 'delete', target: '제4조제2항' }]);
  assert.equal(h.lines[1], '제4조제2항을 삭제한다.');
  assert.equal(h.check.summary.errors, 0);
  assert.equal(h.check.summary.warnings, 0);
  const j = amend([A4], [{ type: 'delete', target: '제4조' }]);
  assert.equal(j.lines[1], '제4조를 삭제한다.');
  assert.equal(j.check.summary.errors, 0);
  assert.equal(j.check.summary.warnings, 0);
  // 지운 항 밖의 대비표 변경은 여전히 잡는다
  const rows = [...h.rows, [['  ③ 임기는 2년으로 한다.'], ['  <삭  제>']]];
  assert.equal(selfCheck(h.lines, rows).check.summary.errors, 1);
});

const ANNEX = () => [{ label: '별표 1', header: '[별표 1]', title: '시설 사용료(제7조 관련)', paras: [], tables: [[['시설명', '기본(2시간)', '초과 1시간'], ['대강당', '20,000원', '10,000원'], ['', '야간 30,000원', '15,000원'], ['소강당', '20,000원', '5,000원']]] }];

test('10번: 별표 find가 칸을 넘으면(“대강당 20,000원”) 멈추지 않고 거부, 앞 지시가 바꿔 넣은 글자를 다시 바꾸는 지시도 거부', () => {
  const v = validateAnnexEdits(ANNEX(), [{ type: 'annex_replace', target: '별표 1', row: '', find: '대강당 20,000원', replace: '대강당 25,000원' }]);
  assert.equal(v.ok.length, 0);
  assert.match(v.errors[0].message, /한 칸 안에 없고 여러 칸에 걸쳐/);
  const c = validateAnnexEdits(ANNEX(), [
    { type: 'annex_replace', target: '별표 1', row: '대강당', find: '10,000원', replace: '15,000원' },
    { type: 'annex_replace', target: '별표 1', row: '대강당', find: '15,000원', replace: '20,000원' },
  ]);
  // 같은 대강당란 안에서 앞 지시가 넣은 15,000원을 다음 지시가 다시 찾으면(야간 초과 칸이라도) 거부 — 개정문 “같은 표 대강당란 중
  // “15,000원”을 …”을 차례로 읽으면 앞 지시가 넣은 칸까지 고쳐 결과와 달라진다 (ac42c3b 뒤 검토 회귀, f19a04a와 같은 거부 문구)
  assert.equal(c.ok.length, 1);
  assert.equal(c.errors[0].message, '별표 1: “15,000원”은(는) 앞 지시가 바꿔 넣은 글자와 겹칩니다 — 같은 칸을 두 번 고치지 말고 현행 글자에서 바로 바꾸는 한 지시로 쓰세요');
  const ap = applyAnnexEdits(ANNEX(), c.ok);
  assert.deepEqual(ap[0].changes.map((x) => x.new), ['대강당  20,000원  15,000원']);
  assert.equal(annexCheck(ap).summary.errors, 0);
  // 괄호 없는 “대강당란”도 뒤의 “란”을 떼고 받아 준다 — 보여 준 표가 “〔대강당란〕” 꼴이라 자연스러운 답(새 눈 검토 1: 예시 1의 맞는 첫 답을 거부하던 것)
  const r = validateAnnexEdits(ANNEX(), [{ type: 'annex_replace', target: '별표 1', row: '대강당란', find: '20,000원', replace: '25,000원' }]);
  assert.deepEqual([r.ok.length, r.errors.length, r.ok[0].row], [1, 0, '대강당']);
  // 정말 없는 란은 여전히 거부
  assert.match(validateAnnexEdits(ANNEX(), [{ type: 'annex_replace', target: '별표 1', row: '중강당란', find: '20,000원', replace: '25,000원' }]).errors[0].message, /“중강당란”란이 없습니다/);
  // 대비표 칸 안의 별표 표(시안 채택): 머리행 + 앞 생략 없이 대강당 행 + 뒤 “(생  략)”(야간·소강당 행), 바뀐 칸만 밑줄 조각
  const rows = buildAnnexCompareRows(applyAnnexEdits(ANNEX(), r.ok));
  const g = rows[0].annexGrid;
  assert.equal(g.old.head, true);
  assert.deepEqual([...g.old[0]], ['시설명', '기본(2시간)', '초과 1시간']);
  assert.deepEqual(g.old[0].spans, [1, 1, 1]);
  // 새 눈 2회 1·3: 가로로 합친 칸은 원래 표처럼 몇 열을 차지하는지(spans) — 세 칸을 합친 메모 행은 한 칸이 세 열
  const memo = ANNEX();
  memo[0].tables[0].push(['※ 사용료는 20,000원을 넘지 않음', '※ 사용료는 20,000원을 넘지 않음', '※ 사용료는 20,000원을 넘지 않음']);
  Object.defineProperty(memo[0].tables[0], 'cont', { value: memo[0].tables[0].map((r, i) => r.map((c, j) => i === 4 && j > 0)), enumerable: false });
  const mv = validateAnnexEdits(memo, [{ type: 'annex_replace', target: '별표 1', row: '', find: '20,000원', replace: '25,000원' }]);
  const mg = buildAnnexCompareRows(applyAnnexEdits(memo, mv.ok))[0].annexGrid;
  assert.deepEqual(mg.new.at(-1).spans, [3]);
  assert.equal(g.old[1][0], '대강당');
  assert.deepEqual(g.new[1][1].filter((x) => x.u).map((x) => x.s.trim()), ['25,000원']);
  assert.deepEqual([g.old.at(-1).spans, g.old.at(-1)[0], g.new.at(-1)[0]], [[3], '(생  략)', '(현행과 같음)']);
  assert.ok(rows.slice(1).every((x) => x.inAnnexTable), '바뀐 행 줄은 한글 파일에서 칸 안 표로 대신');
});

test('13번: 조문 안의 날짜 “2025. 1. 1.”은 호가 아님', () => {
  const a = parseArticle({ text: '제5조(경과조치) 2025. 1. 1. 전에 허가를 받은 자는 종전의 규정에 따른다. 다만, 2026. 2. 1.까지 신고하여야 한다.' });
  assert.equal(a.units.length, 1);
  const r = amend([A4], [{ type: 'insert', target: '제4조의2', title: '경과조치', text: '2025. 1. 1. 전에 위촉된 위원은 이 조례에 따라 위촉된 것으로 본다.' }]);
  assert.deepEqual(r.lines.slice(1), ['제4조의2를 다음과 같이 신설한다.', '제4조의2(경과조치) 2025. 1. 1. 전에 위촉된 위원은 이 조례에 따라 위촉된 것으로 본다.']);
  // 날짜가 아닌 호는 그대로 나눔
  assert.equal(parseArticle({ text: '제2조(정의) 뜻은 다음과 같다.1. 가2. 나' }).units.length, 3);
});

test('15번: 명령줄 --notice-date 형식 검사 — “2026.10.16”이면 “NaN년” 예고문을 만들지 않고 멈춤', () => {
  assert.equal(validNoticeDate('2026-10-16'), '2026-10-16');
  for (const bad of ['2026.10.16', '2026-02-30', '2026-1-5', '', null]) assert.equal(validNoticeDate(bad), null);
  const env = { ...process.env, LAW_OFFLINE: '1', LLM_REPLAY: '1' };
  for (const cmd of [['amend', '대전광역시인재개발원 시설사용료 징수조례', '--edits', 'examples/edits.json'], ['enact', '대전광역시 시험 조례', '--purpose', '시험']]) {
    const out = tmp('nd-');
    const r = spawnSync(process.execPath, [path.join(ROOT, 'src', 'cli.js'), ...cmd, '--notice-date', '2026.10.16', '--out', out], { cwd: ROOT, env, encoding: 'utf8' });
    assert.equal(r.status, 2, cmd[0]);
    assert.match(r.stderr, /--notice-date “2026\.10\.16”를 날짜로 읽지 못했습니다/);
    assert.deepEqual(fs.readdirSync(out), []);
  }
});

test('A: 제정 답의 곧은따옴표 "시"를 “시”로 — 조문 줄·한글 파일·점검 약칭', async () => {
  // 저장된 예시 1 답(분산에너지) — AI가 “ ” 대신 " "로 쓴 글(이미 곧은따옴표인 곳도 한 번 더 곧게 맞춰 넣는다)
  const saved = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'snapshot', 'llm-replay.json.gz'))).toString('utf8'));
  const orig = Object.values(saved.data).find((v) => v.name === 'ordinance_enactment' && /분산에너지/.test(v.data.title)).data;
  const straight = (x) => String(x).replace(/[“”]/g, '"');
  const d = { ...orig, articles: orig.articles.map((a) => ({ ...a, text: straight(a.text) })) };
  assert.ok(d.articles.some((a) => a.text.includes('(이하 "시"라 한다)')), '곧은따옴표로 바꾼 답');
  const draft = tidyEnactDraft({ title: d.title, articles: tidyArticles(d.articles).map((a, i) => ({ jo: i + 1, title: a.title, text: a.text.trim(), basis: [] })), addenda: d.addenda, reason: d.reason, mainPoints: d.main_points });
  assert.equal(draft.articles.length, 16);
  const check = await checkEnactment(draft, { laws: [], similar: [] }, { verifyCitations: false });
  const lines = enactLines(draft, check.parsed);
  assert.ok(lines.some((l) => l.includes('(이하 “시”라 한다)')));
  assert.ok(lines.some((l) => l.includes('(이하 “영”이라 한다)')));
  assert.ok(!lines.some((l) => l.includes('"')));
  const out = path.join(tmp('enactA-'), 'e.hwpx');
  writeEnactHwpx(out, { title: `${draft.title}안`, numberLine: '대전광역시조례 제        호', lines, addenda: draft.addenda });
  const xml = readZipEntries(fs.readFileSync(out)).get('Contents/section0.xml')().toString('utf8');
  assert.ok(xml.includes('“시”'));
  assert.ok(!xml.includes('&quot;'));
  // 짝이 없는 따옴표는 그대로
  assert.equal(curlyQuotes('5" 화면과 \'A\''), '5" 화면과 ‘A’');
});

test('제정 점검 — 법령을 인용한 문장에서 조 번호만 이어 쓴 것, 규칙안의 “조례 제N조”, 낫표 없이 약칭을 정한 법을 “없는 조” 오류로 단정하지 않음', async () => {
  const none = (c) => notable(c).filter((x) => /없는 조|없는 제\d+항|어느 법령의 조/.test(x));
  // 대전광역시 여성폭력방지 및 피해자 보호ㆍ지원 조례 제2조, 개인정보 보호 조례 제14조의 꼴 — 버리지 않고 확인할 곳으로
  const a = await checkEnactment(arts([['정의', '가. 「성폭력방지 및 피해자보호 등에 관한 법률」 제10조에 따른 성폭력피해상담소, 제12조에 따른 성폭력피해자보호시설\n나. 법 제35조에 따른 열람, 제36조에 따른 정정']]), REFS, { verifyCitations: false });
  assert.deepEqual(none(a), ['warn:제12조가 어느 법령의 조인지 확인하세요 — 이 안에는 없는 조입니다', 'warn:제36조가 어느 법령의 조인지 확인하세요 — 이 안에는 없는 조입니다']);
  // 다른 문장에서 없는 조를 가리키면 그대로 오류
  const b = await checkEnactment(arts([['지원', '① 시장은 법 제35조에 따라 지원한다.\n② 시장은 제36조에 따라 지원한다.']]), REFS, { verifyCitations: false });
  assert.deepEqual(none(b), ['error:없는 조(제36조)를 가리킵니다']);
  // 대전광역시 포상 조례 시행규칙 제9조의 꼴 — 규칙안의 “조례 제N조”는 모조례의 조, “이 규칙 제N조”는 이 안의 조
  const rule = { ...arts([['체육상', '조례 제18조제2항에 따른 부문별 포상대상자와 같은 조례 제95조 및 제96조에 따른 공무원은 별표와 같다.'], ['세칙', '조례 제1조제3항에 따른다. 세부 사항은 제7조에 따른다.']]), title: '대전광역시 포상 조례 시행규칙' };
  assert.deepEqual(none(await checkEnactment(rule, REFS, { verifyCitations: false })), ['error:없는 조(제7조)를 가리킵니다']);
  // 조례안의 “이 조례 제N조”는 예전처럼 이 안의 조
  assert.deepEqual(none(await checkEnactment(arts([['지원', '이 조례 제9조에 따른 계획을 세운다.']]), REFS, { verifyCitations: false })), ['error:없는 조(제9조)를 가리킵니다']);
  // 충청북도 장애인 평생교육 지원 조례 제2조의 꼴
  assert.deepEqual(none(await checkEnactment(arts([['정의', '“시설”이란 평생교육법(이하 “법”이라 한다) 제20조의2에 따른 시설을 말한다.']]), REFS, { verifyCitations: false })), []);
});

test('제정 점검 — 벌금형을 받은 사실을 결격ㆍ해촉 사유로 든 조는 형벌을 새로 정한 오류로 보지 않고 확인으로', async () => {
  const levels = async (text) => (await checkEnactment(arts([['위촉', text]]), REFS, { verifyCitations: false })).issues.filter((x) => /형벌|과징금/.test(x.title)).map((x) => x.level);
  // 충청북도 직장운동경기부 설치 및 운영 조례 제8조, 무형유산 조례 제29조, 포상 조례 제12조, 대전광역시 법률고문 운영 조례 시행규칙 제2조의 꼴
  for (const t of ['1. 「형법」 제355조에 규정된 죄를 범한 사람으로서 300만원 이상의 벌금형을 선고받고 그 형이 확정된 후 2년이 지나지 아니한 사람', '2. 공연과 관련하여 벌금 이상의 형을 선고받은 경우', '7. 재직 중의 행위로 벌금 200만원 이상의 형을 받은 공무원', '벌금형 이상의 형사처벌을 받은 경우에는 위촉할 수 없다.', '1. 과징금을 부과 받은 경우']) assert.deepEqual(await levels(t), ['warn'], t);
  // 새로 정하는 형벌은 그대로 오류 — 결격 사유와 함께 적어도
  for (const t of ['거짓으로 받은 자는 300만원 이하의 벌금에 처한다.', '1년 이하의 징역 또는 1천만원 이하의 벌금에 처한다.', '벌금형을 받은 자는 위촉하지 않는다. 이를 어긴 자는 100만원 이하의 벌금에 처한다.', '시장은 5천만원 이하의 과징금을 부과할 수 있다.']) assert.deepEqual(await levels(t), ['error'], t);
});

test('인용 조문 — “같은 법 (시행령) 제N조”는 바로 앞에서 인용한 법의 것, 글 어딘가에 이름만 나온 다른 법이나 약칭 “법”의 것이 아님', async () => {
  const { citedArticles, lawAbbrs } = await import('../src/enact/check.js');
  const of = (text, law) => [...citedArticles(text, law, lawAbbrs(text))];
  // 대전광역시 미세먼지 저감 및 관리에 관한 조례의 꼴
  const a = '이 조례는 「미세먼지 저감 및 관리에 관한 특별법」 제21조 및 같은 법 시행령 제10조에 따른다. 다만, 「지방세법」제127조 및 같은 법 시행령 제122조제1항에 따른 영업용 자동차는 제외한다.';
  assert.deepEqual(of(a, '미세먼지 저감 및 관리에 관한 특별법 시행령'), ['제10조']);
  assert.deepEqual(of(a, '지방세법 시행령'), ['제122조']);
  // 대전광역시 주차장 조례의 꼴 — 약칭 “법”이 있어도 “같은 법”은 앞의 법, 그 뒤 “법 제19조”는 약칭대로
  const b = '「주차장법」(이하 “법”이라 한다) 제6조에 따른다.\n「국가유공자 등 예우 및 지원에 관한 법률」 제4조제1항제4호와 같은 법 제73조에 따른 상이자, 「의료법」 제3조에 따른 의료기관이 같은 법 제28조에 따라 하는 일, 법 제19조 및 같은 법 시행령 제6조';
  assert.deepEqual(of(b, '주차장법'), ['제6조', '제19조']);
  assert.deepEqual(of(b, '주차장법 시행령'), ['제6조']);
  assert.deepEqual(of(b, '국가유공자 등 예우 및 지원에 관한 법률'), ['제4조', '제73조']);
  assert.deepEqual(of(b, '의료법'), ['제3조', '제28조']); // 말이 끼어 줄이 끊긴 “같은 법”도 그 법 몫
  // 조례 이름이 사이에 끼어도 “같은 법”은 앞의 법
  assert.deepEqual(of('「의료법」 제3조와 「○○시 보건 조례」에 따라 같은 법 제28조의 일을 한다.', '의료법'), ['제3조', '제28조']);
});
