// 집중 점검에서 남겨 둔 의심점을 고친 것(2026. 12. 22.)
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sentenceAround } from '../src/impact/citations.js';
import { limitKey } from '../src/mcp/http.js';
import { charOf } from '../src/law/api.js';
import { validateAnnexEdits } from '../src/ordinance/annex.js';
import { draftFromBlocks } from '../src/enact/inspect.js';
import { checkEnactment } from '../src/enact/check.js';

test('인용이 든 문장: 인용이 아주 많은 긴 글도 바로 끝나고, 문장은 그대로', () => {
  const one = '「지방자치법」 제28조에 따라 시장이 정한다. ', text = one.repeat(6000);
  const t0 = Date.now();
  for (let i = 0; i < 6000; i++) assert.equal(sentenceAround(text, i * one.length, i * one.length + 6), one.trim());
  assert.ok(Date.now() - t0 < 3000, `${Date.now() - t0}ms`);
  // 글이 바뀌면 앞 글의 경계를 쓰지 않는다
  assert.equal(sentenceAround('가를 한다. 나를 한다.', 7, 8), '나를 한다.');
});

test('요청 제한: IPv6는 앞 64비트로 묶고 IPv4는 그대로', () => {
  assert.equal(limitKey('2001:db8:1:2::1'), limitKey('2001:0db8:1:2:ffff:1:2:3'));
  assert.notEqual(limitKey('2001:db8:1:2::1'), limitKey('2001:db8:1:3::1'));
  assert.equal(limitKey('::ffff:10.0.0.5'), '10.0.0.5');
  assert.notEqual(limitKey('10.0.0.5'), limitKey('10.0.0.6'));
});

test('문자 번호: 번호가 큰 한자도 읽고, 없는 번호는 뺀다', () => {
  assert.equal(charOf(0x20bb7), '𠮷');
  assert.equal(charOf(44032), '가');
  assert.equal(charOf(99999999), '');
});

test('별표를 하나도 받지 못했으면 “없습니다”로 단정하지 않는다', () => {
  const { errors } = validateAnnexEdits([], [{ type: 'annex_replace', target: '별표 1', find: '가', replace: '나' }]);
  assert.match(errors[0].message, /받지 못했거나/);
});

test('초안 검사: “○○ 행동강령안”도 제명으로 읽는다', () => {
  const p = (text) => ({ type: 'para', text });
  const d = draftFromBlocks([p('가나시 공무원 행동강령안'), p('제1조(목적) 이 규칙은 공무원이 지킬 기준을 정함을 목적으로 한다.'), p('부칙'), p('이 규칙은 공포한 날부터 시행한다.')]);
  assert.equal(d.title, '가나시 공무원 행동강령');
});

test('화면: 시ㆍ군ㆍ구 목록을 받는 중에는 저장하지 않고, 맡긴 일을 켜고 끌 때는 그 결과의 상위법으로', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /if \(\$\('#hSigungu'\)\.dataset\.loading\)/);
  assert.match(app, /const law = was \? was\.law/);
});

test('기구규칙 분장사무의 “과징금 부과ㆍ징수”는 오류가 아니라 확인, 과징금을 새로 정하면 그대로 오류', async () => {
  const run = async (title, text) => (await checkEnactment({ title: '가나시 행정기구 설치 조례 시행규칙', reason: '', addenda: ['이 규칙은 공포한 날부터 시행한다.'],
    articles: [{ jo: 1, joSub: 0, title: '목적', text: '이 규칙은 기구를 정함을 목적으로 한다.' }, { jo: 2, joSub: 0, title, text }] }, { laws: [], similar: [] }, { verifyCitations: false })).issues
    .filter((x) => /과징금/.test(x.message ?? x.title ?? JSON.stringify(x))).map((x) => x.level);
  assert.deepEqual(await run('교통과', '교통과장은 다음 사무를 분장한다.\n1. 주차장 관리\n2. 과징금 부과ㆍ징수에 관한 사항'), ['warn']);
  assert.deepEqual(await run('과징금', '시장은 위반한 자에게 100만원의 과징금을 부과한다.'), ['error']);
  assert.deepEqual(await run('분장사무', '교통과장은 사무를 분장한다.\n1. 과징금을 100만원 부과한다.'), ['error']);
});

test('시행 예정이던 법의 시행일이 지났으면 기다린다고 하지 않는다', async () => {
  const { begunLaw } = await import('../src/checkup/index.js');
  assert.equal(begunLaw('2027-01-01', '2026-12-22'), null);
  const b = begunLaw('2026-12-22', '2026-12-22');
  assert.equal(b.begun, true);
  assert.match(b.why, /2026\. 12\. 22\./);
});

test('자기 조문 인용: 앞 항의 호, “단서 및 제3항”, “제N호의 9명”, 비상근무 단계, 옮긴 내력 주석은 틀린 인용이 아니다', async () => {
  const { selfRefsOf } = await import('../src/checkup/selfref.js');
  const run = (...arts) => selfRefsOf({ name: '가나시 시험 조례', articles: arts.map(([jo, text]) => ({ jo, joSub: 0, label: `제${jo}조`, title: '가', text: `제${jo}조(가) ${text}` })) }).map((x) => x.cite);
  const one = [2, '① 다음 각 호를 심의한다.\n1. 하나\n2. 둘\n3. 셋\n② 제1항에도 불구하고 제2호부터 제3호까지의 사항은 늘 심의한다.\n③ 위원장은 제1항제1호의 9명 중에서 뽑는다.'];
  assert.deepEqual(run(one), []);
  assert.deepEqual(run(one, [3, '① 시장은 제2조제1항 단서 및 제3항에 해당하면 비상근무 제3호를 발령한다.[제5호에서 이동]']), []);
  // 앞 항에도 없는 호는 그대로 알린다
  assert.deepEqual(run([2, '① 다음 각 호를 심의한다.\n1. 하나\n2. 둘\n② 제1항에도 불구하고 제7호는 늘 심의한다.']), ['제7호']);
});

test('낫표 없는 법령 인용: 아는 이름과 글자까지 같을 때만 읽는다', async () => {
  const { unquotedCites } = await import('../src/impact/citations.js');
  const known = new Map([['지방공기업법', '지방공기업법'], ['생활시설관리법', '생활시설 관리법']]);
  const run = (text) => unquotedCites([{ label: '제1조', title: '', text }], known).map((c) => [c.name, c.locs[0]?.jo, c.locs[0]?.joSub || 0]);
  assert.deepEqual(run('결산은 지방공기업법 제78조의3에 따른다.'), [['지방공기업법', 78, 3]]);
  assert.deepEqual(run('생활시설  관리법 제8조에 따른다.'), [['생활시설관리법', 8, 0]]);
  assert.deepEqual(run('농촌생활시설 관리법 제8조, 「지방공기업법」 제2조, 종전의 지방공기업법 제3조, 시장은 법 제4조에 따른다.'), []);
});

test('제정 점검: “수당규정 제17조의3”은 이 조례의 조가 아니다', async () => {
  const run = async (text) => (await checkEnactment({ title: '가나시 수당 조례', reason: '', addenda: ['이 조례는 공포한 날부터 시행한다.'], articles: [{ jo: 1, joSub: 0, title: '지급', text }] }, { laws: [], similar: [] }, { verifyCitations: false })).issues.filter((x) => /없는 조/.test(x.title));
  assert.equal((await run('수당은 수당규정 제17조의3에 따라 지급한다.')).length, 0);
  assert.equal((await run('수당은 제17조의3에 따라 지급한다.')).length, 1);
});

test('자체 대조: 후단이 있는 항에 단서를 두면서 앞 글자도 바꾸면 맞는 대비표를 오류로 보지 않는다', async () => {
  const { structureOrdinance } = await import('../src/ordinance/structure.js');
  const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
  const { buildAmendment, buildCompareRows, selfCheck } = await import('../src/ordinance/render.js');
  const st = structureOrdinance({ name: '가 조례', mst: '1', org: '대전광역시', effective: '', articles: [{ jo: 2, joSub: 0, text: '제2조(회의) ① 회의는 연 1회 연다. 이 경우 서면으로 할 수 있다. ② 위원장이 부른다.' }] });
  const a = applyEdits(st, validateEdits(st, [{ type: 'replace', target: '제2조제1항', find: '연다.', replace: '연다. 다만, 급하면 바로 연다.' }, { type: 'replace', target: '제2조제1항', find: '연 1회', replace: '연 2회 이상' }]).ok);
  const errs = (rows) => selfCheck(buildAmendment(st.name, a), rows).check.issues.filter((x) => x.level === 'error').length;
  const rows = buildCompareRows(a);
  assert.equal(errs(rows), 0);
  // 정말 다르면 여전히 잡는다
  assert.ok(errs(rows.map(([o, n]) => [o, n.map((s) => s.replace('급하면', '늦으면'))])) > 0);
});

test('권리 제한 점검: 허가ㆍ청문ㆍ발급처럼 행정청이 할 일은 주민의 의무로 경고하지 않고, 진짜 의무는 그대로 잡는다', async () => {
  const { limitsIn } = await import('../src/checkup/rights.js');
  const warn = (s, ordName = '가나시 시험 조례') => limitsIn(s, { ordName }).filter((h) => !h.staff).length;
  assert.equal(warn('제37조에 따라 허가를 받은 자가 그 허가조건을 위반한 때 그 허가를 취소하고자 하는 경우에는 청문을 실시하여야 한다'), 0);
  assert.equal(warn('설치자는 신청이 있을 때에는 일반인보다 우선하여 장애인 등에게 허가하여야 한다'), 0);
  assert.equal(warn('의뢰인이 시험성적서의 직접 수령을 원하는 경우에는 직접 발급하여야 한다'), 0);
  assert.equal(warn('시장은 공익신고자등과 그 친족 또는 동거인은 구조금의 지급을 신청할 수 있음을 통지하여야 한다'), 0);
  assert.equal(warn('도지사는 신고자가 협조를 거부할 경우에는 신고내용에 대한 조사·감사를 중지할 수 있다'), 0);
  assert.equal(warn('자연휴양림 관리자는 준수사항을 이용객이 볼 수 있는 곳에 비치하여야 한다', '가나도 자연휴양림 운영 조례'), 0);
  // 진짜 의무
  assert.equal(warn('건물의 소유자는 시장의 허가를 받아야 한다'), 1);
  assert.equal(warn('사업자는 장부를 갖춰 놓고 거래 상황을 기록하여야 한다'), 1);
  assert.equal(warn('시장은 필요하면 사업자의 영업을 중지할 수 있다'), 1);
});

test('폐지한 법률을 번호로 가리킨 인용은 틀린 이름이 아니고, 항ㆍ호 표기와 조사가 맞는다', async () => {
  const { goneLawKind } = await import('../src/checkup/index.js');
  const { citedLaws } = await import('../src/impact/citations.js');
  const t = '법률 제6252호 「토지구획정리사업법」 폐지법률 부칙 제3조에 따라 귀속된 체비지';
  assert.equal(goneLawKind(t, '토지구획정리사업법', null), 'pastLaw');
  assert.equal(goneLawKind('「토지구획정리사업법」 제3조에 따른 체비지', '토지구획정리사업법', null), 'notFound');
  assert.equal(citedLaws({ articles: [{ label: '제2조', title: '', text: t }] })[0].pastVersion, true);
});

test('인용 대조 응답: 가지번호는 “제2호의2”, 조사는 받침에 맞게, 글은 그 인용 둘레를 보인다', async () => {
  const { verifyCitations } = await import('../src/mcp/verify.js');
  const law = { name: '화장품법', mst: '1', effective: '2026-01-01', link: 'https://x', articles: [], structure: { '2-0': { title: '정의', hangs: { 0: ['1', '2'] } } } };
  const far = '가'.repeat(200);
  const r = await verifyCitations(`${far} 「화장품법」 제2조제2호의2에 따른다.`, { lookups: { findLaw: async () => ({ law }), findAdminRule: async () => null } });
  const x = (r.items ?? r.인용 ?? r)[0];
  assert.match(x.cited, /제2조제2호의2$/);
  assert.match(x.sentence, /^….*「화장품법」 제2조제2호의2/);
});
