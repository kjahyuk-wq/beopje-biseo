// 2026. 12. 22. 여러 갈래 점검에서 찾아 고친 결함 — 제정안 점검, 위임 사항, 개정문 작성, 시점 도구
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkEnactment, parseWon, fineWon } from '../src/enact/check.js';
import { mandates } from '../src/delegate/mandate.js';
import { resolveHome } from '../src/home.js';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { validateEdits, applyEdits } from '../src/ordinance/edits.js';
import { buildAmendment, buildCompareRows, selfCheck } from '../src/ordinance/render.js';
import { validateAnnexEdits, applyAnnexEdits, buildAnnexAmendment } from '../src/ordinance/annex.js';
import { lostLine } from '../src/ordinance/place-check.js';
import { enforcedSince, recentLawChanges } from '../src/mcp/changes.js';
import { verifyCitations, readDay } from '../src/mcp/verify.js';
import { applicableVersion, withOldNames } from '../src/mcp/version.js';
import { planSessions } from '../src/procedure/org-rules.js';

const draftOf = (arts, { title = '가나시 시험 조례', addenda = ['이 조례는 공포한 날부터 시행한다.'], annexes } = {}) => ({
  title, reason: '', mainPoints: [], addenda, ...(annexes ? { annexes } : {}),
  articles: arts.map(([jo, t, text, joSub = 0]) => ({ jo, joSub, title: t, text, basis: [] })),
});
const check = async (arts, opt) => (await checkEnactment(draftOf(arts, opt), { laws: [], similar: [] }, { verifyCitations: false })).issues;
const has = (is, re, level) => is.some((x) => re.test(`${x.title} ${x.detail}`) && (!level || x.level === level));
const P = [1, '목적', '이 조례는 시험을 목적으로 한다.'];

test('제정안 점검: 이미 받은 형벌과 법률에 따라 징수한 과징금은 새 제재가 아니다', async () => {
  for (const t of ['벌금 이상의 형을 선고받거나 징계를 받은 경우 해촉한다.', '최근 3년간 벌금형을 받지 아니한 사람으로 한다.', '관계 행정청이 과태료 또는 벌금을 부과하는 경우 포상금을 지급한다.', '「식품위생법」 제82조에 따라 징수한 과징금을 재원으로 한다.']) {
    assert.ok(!has(await check([P, [2, '가', t]]), /형벌은 법률의|과징금·이행강제금은/, 'error'), t);
  }
  assert.ok(has(await check([P, [2, '벌칙', '이를 위반한 자는 100만원 이하의 벌금에 처한다.']]), /형벌은 법률의/, 'error'));
  assert.ok(has(await check([P, [2, '과징금', '시장은 사업자에게 과징금을 부과한다.']]), /과징금·이행강제금은/, 'error'));
});

test('제정안 점검: 바깥 규정의 조ㆍ항은 이 안의 조로 읽지 않고, 진짜 없는 조는 잡는다', async () => {
  for (const t of ['『식품위생법』 제67조에 따른다.', '「가나법」 제35조제2항 및 제3항에 따른다.', '재단 정관 제15조에 따른다.', '조합규약 제20조에 따른다.']) assert.deepEqual((await check([P, [2, '가', t]])).filter((x) => /가리킵|어느 법령/.test(x.title)), [], t);
  const rule = { title: '가나시 시험 조례 시행규칙' };
  assert.ok(!has(await check([P, [2, '가', '전년도 매출액이 조례 제15조제2항 각 호의 기준에 맞아야 한다.']], rule), /없는 조/));
  assert.ok(has(await check([P, [2, '가', '이 규칙 제99조에 따른다.']], rule), /없는 조\(제99조\)/, 'error'));
  assert.ok(has(await check([P, [2, '가', '제2조의2에 따른다.']]), /없는 조\(제2조의2\)/, 'error'));
  assert.ok(has(await check([P, [2, '가', '제1조제4항에 따른다.']]), /없는 제4항/));
});

test('제정안 점검: 조 차례ㆍ가지조 빈칸ㆍ큰 번호, 줄머리 날짜', async () => {
  const x = '글이다.';
  assert.ok(has(await check([P, [3, '나', x], [2, '가', x]]), /차례가 맞지 않습니다/, 'error'));
  assert.ok(has(await check([P, [2, '가', x], [2, '나', x, 3]]), /가지조 번호/, 'warn'));
  const big = await check([P, [4294967296, '가', x]]);
  assert.ok(has(big, /조 번호가 이어지지/, 'error') && big.every((i) => String(i.detail).length < 500));
  assert.ok(!has(await check([P, [2, '가', '다음 날부터 적용한다.\n2027. 1. 1.부터 시행하는 사업']]), /호 번호/));
});

test('제정안 점검: 부칙 시행일은 모두 보고 없는 날짜를 잡는다', async () => {
  assert.ok(has(await check([P], { addenda: ['이 조례는 2027년 2월 30일부터 시행한다.'] }), /달력에 없는/, 'error'));
  assert.ok(has(await check([P], { addenda: ['이 조례는 2099년 1월 1일부터 시행한다. 다만, 제1조는 2020년 7월 1일부터 시행한다.'] }), /이미 지났/, 'warn'));
});

test('제정안 점검: “(단위: 만원)” 별표의 과태료, 소수 금액', async () => {
  const a = [P, [2, '과태료', '별표 1의 기준에 따라 과태료를 부과한다.']];
  const ax = (v) => ({ annexes: [{ label: '별표 1', text: `과태료 부과기준 (단위: 만원)\n위반행위 1차 ${v}` }] });
  assert.ok(has(await check(a, ax('2,000')), /1천만원을 넘는/));
  assert.ok(!has(await check(a, ax('200')), /1천만원을 넘는/));
  assert.equal(parseWon('1.5만원'), 15000);
  assert.equal(fineWon('1.5만원 이하의 과태료'), 15000);
  assert.equal(parseWon('1억5천만원'), 150000000);
});

test('위임 사항: 조례마다 적은 단계를 모두 세고, 문언에 없는 기관 종류는 확인으로 둔다', () => {
  const law = (text) => [{ name: '시험법', articles: [{ jo: 5, joSub: 0, label: '제5조', title: '기준', text: `제5조(기준) ${text}` }] }];
  const kind = (text, org) => { const x = mandates(law(text), resolveHome(org)).items[0]; return x.kind + (x.unsure ? '?' : ''); };
  const both = '수수료의 기준은 시ㆍ도 조례 또는 시ㆍ군ㆍ구 조례로 정한다.';
  for (const o of ['대전광역시', '대전광역시 서구', '충청북도 청주시']) assert.notEqual(kind(both, o), 'notOurs', o);
  const city = '점용료의 기준은 특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도ㆍ시 또는 군의 조례로 정한다.';
  assert.match(kind(city, '충청북도'), /\?$/);
  assert.match(kind(city, '대전광역시 서구'), /\?$/);
  assert.doesNotMatch(kind(city, '대전광역시'), /\?$/);
  assert.doesNotMatch(kind(city, '충청북도 청주시'), /\?$/);
});

test('회기 마감이 쉬는 날이면 앞선 근무일로', () => {
  const r = planSessions({ schedule: { sessions: { rows: [{ name: '제1회', start: '2026-03-08', end: '2026-03-20' }] } }, stages: [{ title: '제출', council: 7 }] }, '2026-01-01');
  assert.equal(r.rows[0].steps[0].due, '2026-02-27'); // 3. 1.(일, 삼일절) → 2. 27.(금)
});

const st = (...arts) => structureOrdinance({ name: '가나시 시험 조례', articles: arts.map(([jo, text]) => ({ jo, joSub: 0, text })) }, { glued: true });
const run = (s, edits) => {
  const v = validateEdits(s, edits), a = applyEdits(s, v.ok), lines = buildAmendment(s.name, a);
  return { v, a, text: lines.slice(1).join('\n'), errs: selfCheck(lines, buildCompareRows(a)).check.issues.filter((x) => x.level === 'error') };
};
const rep = (target, find, replace) => ({ type: 'replace', target, find, replace });

test('개정문: 같은 번호의 삭제 조와 살아 있는 조가 있으면 살아 있는 조를 고친다', () => {
  for (const s of [st([7, '제7조 삭제'], [7, '제7조(보고) 시장은 의회에 보고한다.']), st([7, '제7조(보고) 시장은 의회에 보고한다.'], [7, '제7조 삭제'])]) {
    assert.equal(run(s, [{ type: 'title', target: '제7조', replace: '제출' }]).text, '제7조의 제목 “(보고)”를 “(제출)”로 한다.');
    assert.match(run(s, [rep('제7조', '보고한다', '제출한다')]).text, /^제7조 중/);
    assert.match(run(s, [{ type: 'insert', target: '제7조제2항', text: '새 항이다.' }]).text, /제7조 제목 외의 부분을 제1항으로/);
  }
});

test('개정문: 삭제된 항이 있는 조를 고쳐 쓰면 번호로 견준다', () => {
  const s = st([6, '제6조(경비) ① 도지사는 지원한다.② 시장은 지급한다.③ 삭제 <2023.4.7.>④ 기준은 도지사가 정한다.']);
  const rw = (text) => run(s, [{ type: 'rewrite', target: '제6조', text }]);
  assert.match(rw('① 도지사는 지원한다.\n② 새 항이다.\n③ 시장은 지급한다.\n④ 기준은 도지사가 정한다.').text, /^제6조를 다음과 같이 한다/);
  assert.match(rw('① 도지사는 지원한다.\n② 시장은 지급한다.\n③ 삭제\n④ 기준은 도지사가 정한다.\n⑤ 새 항이다.').text, /^제6조에 제5항을 다음과 같이 신설한다/);
});

test('조문 읽기: 띄어 쓴 연혁 꼬리표는 조문이 아니다', () => {
  for (const tag of ['[본조 신설 2025.12.26.]', '[본장신설 2024.1.1.]', '[종전의 제6조에서 이동함, 2024.12.27.]', '[제목개정 2016.05.24],', '[단서신설 2020.1.1.]']) assert.equal(st([5, `제5조(위탁) 위탁할 수 있다.${tag}`]).units[0].text, '위탁할 수 있다.', tag);
  assert.equal(st([5, '제5조(서식) 신청서[별지 제1호서식]를 낸다.']).units[0].text, '신청서[별지 제1호서식]를 낸다.');
});

test('개정문: 글자를 지운 자리에 빈칸과 홀로 선 조사를 남기지 않는다', () => {
  const s = st([5, '제5조(임원) 위원회에 위원장 및 부위원장을 둔다.'], [6, '제6조(계획) 시장은 조례, 규칙 등을 정한다.'], [7, '제7조(계획) 시장은 조례 등을 정한다.']);
  const one = (e) => { const r = run(s, [e]); return [r.text, r.a[0].new[0].text]; };
  assert.deepEqual(one(rep('제5조', ' 및 부위원장', '')), ['제5조 중 “위원장 및 부위원장”을 “위원장”으로 한다.', '위원회에 위원장을 둔다.']);
  assert.deepEqual(one(rep('제6조', ' 등을', '을')), ['제6조 중 “규칙 등”을 “규칙”으로 한다.', '시장은 조례, 규칙을 정한다.']);
  assert.deepEqual(one(rep('제7조', '등', '')), ['제7조 중 “조례 등을”을 “조례를”로 한다.', '시장은 조례를 정한다.']);
});

test('개정문: 앞 지시가 넣은 글을 다시 바꾸면 한 쌍으로, 표기가 다른 같은 말은 곳마다', () => {
  const s = st([5, '제5조(지원) ① 시장은 청년에게 지원한다.② 시장은 국방 관련 학과와 국방관련 기업을 정한다.']);
  assert.equal(run(s, [rep('제5조제1항', '시장은', '시장 또는 군수는'), rep('제5조제1항', '군수는', '구청장은')]).text, '제5조제1항 중 “시장”을 “시장 또는 구청장”으로 한다.');
  const r = run(s, [rep('제5조제2항', '국방관련', '방위산업 관련')]);
  assert.match(r.text, /“국방 관련 학과”.*“국방관련”/);
  assert.equal(r.a[0].new.at(-1).text, '시장은 방위산업 관련 학과와 방위산업 관련 기업을 정한다.');
});

test('개정문: 항이 있는 조에 항 없이 호를 새로 두지 않는다', () => {
  const s = st([6, '제6조(위원) ① 위원은 다음과 같다. 1. 공무원 2. 전문가② 시장은 정한다.'], [7, '제7조(지원) ① 가를 한다.② 나를 한다.']);
  assert.match(run(s, [{ type: 'insert', target: '제6조제3호', text: '시민' }]).text, /^제6조제1항에 제3호를/);
  assert.match(run(s, [{ type: 'insert', target: '제7조제1호', text: '시민' }]).v.errors[0].message, /항까지 적어/);
});

test('별표: 란 없이 바꾸면 비고의 같은 글자도 함께 바뀐다', () => {
  const ax = [{ label: '별표 1', title: '시설 사용료', header: '', paras: ['비고: 사용료는 1일 기준이다.'], tables: [Object.assign([['시설', '사용료'], ['강당', '1,000원']], {})] }];
  const v = validateAnnexEdits(ax, [{ type: 'annex_replace', target: '별표 1', row: '', find: '사용료', replace: '이용료' }]);
  const a = applyAnnexEdits(ax, v.ok);
  assert.equal(buildAnnexAmendment(a)[0], '별표 1 중 “사용료”를 각각 “이용료”로 한다.');
  assert.ok(a[0].changes.some((c) => c.new === '비고: 이용료는 1일 기준이다.'));
  assert.match(lostLine({ place: '제4조의3', targets: ['제4조의3제2항'], reasons: [] }), /제4조의3을/);
});

test('최근 바뀐 법령: 검진한 날 뒤에 시행된 개정도 나온다, 없는 날짜는 거절한다', async () => {
  const r = { lawVersions: { 주차장법: { v: 'm100', eff: '2026-08-28', id: '1' } } };
  const row = (effective, mst = '200') => ({ name: '주차장법', mst, lawId: '1', effective, promulgated: '2026-12-01', kind: '일부개정' });
  const f = (e, m) => enforcedSince(r, [row(e, m)], '2026-11-22', '2026-12-22').map((x) => x.eff);
  assert.deepEqual(f('2026-12-15'), ['2026-12-15']);
  assert.deepEqual(f('2026-12-22'), ['2026-12-22']);
  assert.deepEqual(f('2026-12-23'), []);
  assert.deepEqual(f('2026-12-15', '100'), []);
  const api = { today: () => '2026-12-22' };
  await assert.rejects(recentLawChanges({ jurisdiction: '대전광역시', since: '2026-02-30' }, api), /since/);
  await assert.rejects(recentLawChanges({ jurisdiction: '대전광역시', since: '2027-01-01' }, api), /뒤입니다/);
  assert.equal(readDay('2026-02-30'), null);
  assert.equal(readDay('2026. 2. 28.'), '2026-02-28');
});

test('인용 대조: 앞 글에 붙어 온 호 번호를 읽는다', async () => {
  const ord = { name: '가나시 주차장 조례', mst: '9', org: '대전광역시', link: 'x', effective: '2020-01-01', articles: [{ jo: 6, joSub: 0, label: '제6조', title: '경감', text: '제6조(경감) ① 면제한다.1. 긴급자동차2. 공사 차량3. 2025. 1. 1. 전에 등록한 차② 경감한다. 1. 유공자2. 장애인' }] };
  const v = async (at) => (await verifyCitations(`「대전광역시 가나 주차장 조례」 ${at}`, { home: resolveHome('대전광역시'), lookups: { listOrgOrdinances: async () => [{ name: '대전광역시 가나 주차장 조례', mst: '9' }], getOrdinance: async () => ({ ...ord, name: '대전광역시 가나 주차장 조례' }) } })).items[0].status;
  for (const at of ['제6조제1항제2호', '제6조제1항제3호', '제6조제2항제2호']) assert.equal(await v(at), 'ok', at);
  assert.equal(await v('제6조제2항제3호'), 'noLoc');
});

test('지난 판: 제명이 바뀌기 전 판도 법령ID로 잇는다', async () => {
  const cur = { name: '새법', mst: '3', lawId: '7', effective: '2026-09-10' };
  const rows = { 옛법: [{ mst: '1', name: '옛법', lawId: '7', effective: '2020-01-01' }, { mst: '8', name: '옛법 시행령', lawId: '99', effective: '2020-02-01' }], 새법: [] };
  const out = await withOldNames([], cur, ['옛법', undefined], async (l) => rows[l.name] ?? []);
  assert.deepEqual(out.map((v) => v.mst), ['1']);
});

test('지난 판: 시행일 당일도 다음 개정을 알리고, 연혁이 제정까지 닿지 않으면 시행 전이라 하지 않는다', async () => {
  const body = (mst, effective, promulgated) => ({ name: '가나법', mst, lawId: '1', effective, promulgated, kind: '일부개정', link: 'L', articles: [{ jo: 1, joSub: 0, label: '제1조', title: '목적', text: '제1조(목적) 글' }], addenda: [] });
  const api = { today: () => '2026-12-22', findLaw: async () => ({ law: body('2', '2026-08-28', '2026-02-27') }), pastVersions: async () => [], upcomingVersions: async () => [body('3', '2027-01-01', '2026-11-01')], loadVersion: async () => null };
  assert.equal((await applicableVersion({ target: '가나법', date: '2026-08-28' }, api)).적용_판.다음_개정_시행일, '2027. 1. 1.');
  assert.match((await applicableVersion({ target: '가나법', date: '2020-01-01' }, api)).결과, /그 앞 판이 더 있습니다/);
});

test('옛 부처 이름: 받은 표창의 기관 이름은 그대로 둔다', async () => {
  const { ministryRefsOf, loadMinistries } = await import('../src/checkup/ministries.js');
  const n = (t) => ministryRefsOf({ name: '가나시 조례', articles: [{ jo: 1, joSub: 0, label: '제1조', title: '', text: t }] }, loadMinistries(), []).length;
  assert.equal(n('미래창조과학부장관 표창을 받은 사람'), 0);
  assert.equal(n('미래창조과학부장관과 협의한다.'), 1);
});

test('위임 문장은 괄호 안 문장에서 끊지 않는다', async () => {
  const { delegationSentences } = await import('../src/delegation/index.js');
  assert.deepEqual(delegationSentences('시장은 수수료(「가법」에 따른 것을 말한다. 이하 같다)의 금액을 조례로 정한다. 다른 문장이다.'), ['시장은 수수료(「가법」에 따른 것을 말한다. 이하 같다)의 금액을 조례로 정한다.']);
  assert.deepEqual(delegationSentences('① 가(나는 조례로 정한다. ② 다는 조례로 정한다.').length, 2, '닫지 않은 괄호가 다음 항까지 삼키지 않는다');
});

test('과태료 별표: 백만원 단위ㆍ“금 ○○원정”을 읽고 합계 줄은 뺀다', async () => {
  const { annexFineWon } = await import('../src/checkup/fines.js');
  const f = (unit, rows) => annexFineWon({ header: unit, title: '과태료 부과기준', paras: [], tables: [[['위반행위', '과태료 금액'], ...rows]] });
  assert.equal(f('(단위: 백만원)', [['가', '3']]), 3_000_000);
  assert.equal(f('(단위: 만원)', [['가', '30'], ['합계', '3000']]), 300_000);
  assert.equal(f('', [['가', '금 500,000원정']]), 500_000);
});

test('이어서 고치기: ① 없이 시작하는 조의 꼴과 같은 번호의 삭제 흔적을 그대로 둔다', async () => {
  const { structureWith } = await import('../src/ordinance/edits.js');
  const a = structureWith(st([5, '제5조(가) 시장은 지원한다.② 시장은 정한다.']), [rep('제5조제2항', '정한다', '고시한다')]);
  assert.deepEqual(a.units.map((u) => u.key), ['제5조', '제5조제2항']);
  const b = structureWith(st([5, '제5조 삭제'], [5, '제5조(가) 시장은 지원한다.']), [rep('제5조', '지원', '보조')]);
  assert.deepEqual(b.units.map((u) => u.text), ['삭제', '시장은 보조한다.']);
});

test('개정문: 문장 끝을 지우거나 조사가 홀로 남는 지시, 빈 항ㆍ빈 제목은 거부한다', () => {
  const s = st([5, '제5조(가) 시장은 위원회를 둘 수 있다.'], [6, '제6조(나) 접근하고 정보 활용능력을 높인다.'], [7, '제7조 ']);
  const err = (e) => run(s, [e]).v.errors[0]?.message ?? '';
  assert.match(err(rep('제5조', '수 있다', '')), /문장이 끝나지/);
  assert.match(err(rep('제6조', '정보 활용능력', '')), /조사 “을”이 홀로/);
  assert.match(err({ type: 'rewrite', target: '제5조', text: '① \n② 새 항이다.' }), /①의 글이 비어/);
  assert.match(err({ type: 'rewrite', target: '제7조', text: '새 글이다.' }), /제목/);
  assert.equal(err({ type: 'rewrite', target: '제7조', title: '다', text: '새 글이다.' }), '');
});

test('개정문: 단서를 지우는 지시와 새 단서를 두는 지시는 “단서를 다음과 같이 한다” 하나로', () => {
  const s = st([5, '제5조(가) 시장은 지원한다. 다만, 옛 경우는 제외한다.'], [6, '제6조(나) 시장은 지원한다.']);
  const add = rep('제5조', '시장은 지원한다.', '시장은 지원한다. 다만, 새 경우는 제외한다.'), del = rep('제5조', '다만, 옛 경우는 제외한다.', '');
  for (const es of [[add, del], [del, add]]) {
    const r = run(s, es);
    assert.match(r.text, /^제5조 단서를 다음과 같이 한다\.\n\s*다만, 새 경우는 제외한다\.$/);
    assert.deepEqual(r.errs, []);
  }
  assert.match(run(s, [rep('제6조', '지원한다.', '지원한다. 센터가 맡는다.'), rep('제6조', '시장은 지원한다.', '시장은 지원한다. 다만, 예외로 한다.')]).v.errors[0].message, /하나로 합치/);
});

test('개정문 대조: “제1호부터 제2호의2까지”, 띄어쓰기만 다른 두 표기', () => {
  const s = st([5, '제5조(가) 다음과 같다. 1. 가에 관한 것2. 나에 관한 것2의2. 다에 관한 것3. 라의 것'], [6, '제6조(나) 주민참여예산 계획은 주민참여 예산의 범위를 정한다.']);
  const a = run(s, [rep('제5조', '관한', '대한')]);
  assert.match(a.text, /제1호부터 제2호의2까지 중/);
  assert.deepEqual(a.errs, []);
  assert.deepEqual(run(s, [rep('제6조', '주민참여예산', '참여예산')]).errs, []);
});

test('검진: 낫표 없이 띄어 쓴 법 이름의 약칭 정의를 끝 낱말만 읽지 않는다', async () => {
  const { citedLaws } = await import('../src/impact/citations.js');
  const names = (t) => citedLaws({ articles: [{ label: '제1조', title: '목적', text: t }, { label: '제2조', title: '', text: '제2조(정의) 법 제3조에 따른다.' }] }).map((c) => c.name);
  const def = (n) => names(`제1조(목적) 이 조례는 ${n}(이하 “법”이라 한다) 제2조에 따라 정한다.`).at(-1);
  assert.equal(def('재난 및 안전관리 기본법'), '재난및안전관리기본법');
  assert.equal(def('지방자치법 및 국민기초생활 보장법'), '국민기초생활보장법');
  assert.equal(def('장사 등에 관한 법률'), '장사등에관한법률');
  assert.equal(def('도시재생 활성화를 위한 특별법'), '도시재생활성화를위한특별법');
  assert.equal(def('규정에 의한 지방공무원법'), '지방공무원법');
  assert.equal(def('어린이 놀이시설 안전관리법'), '어린이놀이시설안전관리법');
  assert.deepEqual(names('제1조(목적) 이 조례는 기본법(이하 “법”이라 한다)에 따라 정한다.'), []);
});

test('검진: 낫표 안 이름 가운데에 약칭 괄호가 든 자치법규는 괄호를 빼고 읽는다', async () => {
  const { citedLaws } = await import('../src/impact/citations.js');
  const c = (t) => citedLaws({ articles: [{ label: '제1조', title: '목적', text: t }] }).map((x) => x.name);
  assert.deepEqual(c('제1조(목적) 이 규칙은 「오산시 종합사회복지관(이하 “사회복지관”이라 한다) 설치 및 운영에 관한 조례」(이하 “조례”라 한다)의 시행에 필요한 사항을 정한다. 조례 제3조에 따른다.'),
    ['오산시종합사회복지관설치및운영에관한조례', '오산시종합사회복지관설치및운영에관한조례']);
  assert.deepEqual(c('제2조(업무) 「영광군 노인복지관(이하 “회관”이라 한다) 관리 및 운영조례(이하 “조례”라 한다)」 제4조에 따른다.'), ['영광군노인복지관관리및운영조례']);
});

test('자기 조문 점검: 준용한 법령의 조, 낫표가 깨진 법령, 옮긴 내력, 묶은 삭제를 “없는 조”라 하지 않는다', async () => {
  const { selfRefsOf } = await import('../src/checkup/selfref.js');
  const bad = (...arts) => selfRefsOf({ name: '가나시 지방공무원 여비 조례', mst: 1, articles: arts.map(([jo, text]) => ({ label: `제${jo}조`, title: '', text: `제${jo}조(가) ${text}` })) }).filter((x) => x.verdict === 'sure').map((x) => x.cite);
  const items = '1. 제8조의2제5항은 준용하지 아니한다.\n2. 제17조ㆍ제22조 및 제29조 중 “소속장관”은 각각 “시장”으로 본다.\n3. 제17조제1항 단서 중 “인사혁신처장과 협의하여”는 적용하지 아니한다.\n4. 근거리 출장인 경우 제18조제1항에 따른 여비는 실비로 한다.';
  assert.deepEqual(bad([6, `여비 지급에 관하여 이 조례에서 정한 것 외에는 「공무원 여비 규정」을 준용한다. 이 경우 다음 각 호와 같이 한다.\n${items}`]), []);
  assert.deepEqual(bad([6, `공무원여비규정을 준용하되 다음 각 호와 같이 한다.\n${items}`]), []);
  for (const t of ['지역계획은 ㆍ사회보장기본법ㆍ 제19조에 따른다.', '·지방자치법·(이하 “법”이라 한다) 제105조에 따른다.', '건축법 시행규칙」제19조의3제1항에 따른다.', '『자연재해대책법』 제27조 제2항에서 위임한다.',
    '제안 내용이 조례 제11조의 요건을 갖춘 경우', '사업자가 규칙 제11조에 따라 신청한 경우',
    '수도법 제 19조의 2에 따른다.', "이 조례는 '도로법' 제64조에 따른다.", '전통시장법 시행규칙(중소벤처기업부령) 제7조의4에 따른다.', '규칙으로 정한다.[제16조에서 제15조로 이동 2023.5.10.]', '부터 제11조 삭제',
    '감면은 「가나시 주차장 조례」 제3조의2를 준용한다. 이 경우 제3조의2 중 “시장”은 “구청장”으로 본다.', '해야 한다.제6조(유물의 수증(受贈)) ① 도지사는 유물을 받는다.'])
    assert.deepEqual(bad([5, t]), [], t);
  // 진짜 없는 조는 그대로 잡는다
  for (const t of ['제12조에 따라 지급한다.', '이 조례 제12조에 따른다.', '이 조례의 제12조에 따른다.', '신청 방법은 제12조를 준용한다.', '지급 방법 제12조에 따른다.', '「가나시 주차장 조례」에 따른 요금과 별도로 받는다. 시장은 제12조에 따라 지급한다.']) assert.equal(bad([5, t]).length, 1, t);
  assert.equal(bad([5, '다음 각 호와 같다.\n1. 제12조에 따른 사업']).length, 1);
});

test('자기 조문 점검: 동조·전항·에서·내지, 별표 표기, 같은 번호로 두 번 온 조, ①이 빠진 조', async () => {
  const { selfRefsOf } = await import('../src/checkup/selfref.js');
  const { parseArticle } = await import('../src/ordinance/structure.js');
  const run = (...texts) => selfRefsOf({ name: '가나시 예시 조례', mst: 1, articles: texts.map((text) => ({ label: text.match(/^제\s*\d+\s*조/)[0], text })) });
  const none = (...texts) => assert.deepEqual(run(...texts).map((x) => `${x.cite} ${x.reason}`), [], texts.at(-1));
  const five = (t) => `제5조(가) ${t}`;
  for (const t of ['군수는 영 제51조의2제1항제1호에서 제4호까지의 업무를 맡긴다.', '영 제39조제2항제1호 내지 제4호 및 제6호에 해당하는 경우', '구청장은 법 제12조제3항과 동조 제5항의 규정에 따른다.',
    '「다중이용업소의 안전관리에 관한 특별법 시행령」 제2조제2호, 제7의2호, 제8호의 업소', '「건축법 시행령」〔별표 1〕 제21호의 시설', '「수당 규정」[별표 9] 제8호의 장려수당', '별표 제1호의 부과기준에 따른다.', '시행규칙 별표 제15의2 제10호에 따른 영업',
    '「여비 규정」 별표 2의 국내 여비 지급표 제2호의 숙박비', '미리 별지서식 제4호의 청가서를 낸다.', '법 제66조제4항 및 영 제69제2항에 따른 점용료', '제6항 중 “도의회”를 “시의회”로 한다.', '상주감리는 같은 기준 제14조제2항에 따른다.']) none(five(t));
  none('제4조(가) ① 나는 글이다.\n② 다음과 같다.\n1. 가\n2. 나\n3. 다', '제5조(나) 시장은 제4조제1항의 보고와 동조 제2항의 요구를 받는다.');
  none('제5조(가) ① 다음과 같다.\n1. 가\n2. 나\n② 전항 제2호의 돈은 따로 정한다.');
  none('제4조(가) 다음과 같다.\n1. 가\n2. 나', '제5조(나) 시장은 제4조 각 호(제2호는 제외한다)의 사업을 돕는다.');
  // 없는 자리는 그대로 확인으로
  assert.equal(run('제4조(가) ① 가\n② 나', '제5조(나) 시장은 제4조제1항의 보고와 동조 제3항의 요구를 받는다.').length, 1);
  assert.equal(run('제5조(가) ① 다음과 같다.\n1. 가\n② 전항 제2호의 돈은 따로 정한다.').length, 1);
  // 옮긴 내력이 조처럼 한 번 더 온 원문, 띄어 쓴 가지번호
  none('제11조(가) ① 가\n② 제1항에 따른다.', '제11조 에서 이동');
  none('제11조의 1(가) ① 가\n② 나\n③ 제1항에 따른다.', '제11조의 2');
  assert.deepEqual([parseArticle({ text: '제11조의 1(기증품의 취득)① 가' })].map((a) => [a.jo, a.joSub, a.title]), [[11, 1, '기증품의 취득']]);
  assert.match(run('제8조(가) 위원회를 둔다.② 제1항의 위원회는 대신한다.')[0].reason, /①이 빠진 채/);
});

test('인용 읽기: 약칭 “시행규칙”을 정한 조례에서 앞에 다른 법 이름이 붙은 시행규칙은 그 법의 것', async () => {
  const { citedLaws } = await import('../src/impact/citations.js');
  const A = (jo, t) => ({ label: `제${jo}조`, text: `제${jo}조(가) ${t}` });
  const at28 = (...a) => citedLaws({ name: '가', articles: a }).filter((c) => c.article.label === '제28조').map((c) => `${c.name} ${(c.locs ?? []).map((l) => l.jo).join()}`);
  const def = A(3, '세부 사항은 「가나군 하수도 사용 조례 시행규칙」(이하 “시행규칙”이라 한다)으로 정한다.');
  assert.deepEqual(at28(def, A(28, '폐기물관리법 시행규칙 제16조의3제2항에 따른다.')), []);
  assert.deepEqual(at28(def, A(28, '「공익사업을 위한 토지 등의 취득 및 보상에 관한 법률」시행규칙 제46조를 준용한다.')), ['공익사업을위한토지등의취득및보상에관한법률시행규칙 46']);
  assert.deepEqual(at28(A(1, '「하수도법」(이하 “법”이라 한다)'), def, A(28, '법 시행규칙 제4조와 시행규칙 제5조에 따른다.')), ['하수도법시행규칙 4', '가나군하수도사용조례시행규칙 5']);
  assert.deepEqual(at28(A(1, '「하수도법 시행규칙」(이하 “시행규칙”이라 한다)'), A(28, '하수도법 시행규칙 제4조에 따른다.')), ['하수도법시행규칙 4']);
});

test('권리 제한: 행정 안의 부서장에게 지운 의무는 주민 의무가 아니다(참고)', async () => {
  const { limitsIn, subjectClass } = await import('../src/checkup/rights.js');
  const g = limitsIn('요금계기를 사용하고자 하는 부서의 장과 동장은 구청장으로부터 사용인가를 받아야 한다.');
  assert.ok(g.length && g.every((x) => x.staff));
  assert.deepEqual(limitsIn('부서장은 업무수행을 위하여 필요한 경우 공무직에게 출장을 명할 수 있다.'), []);
  // 주민은 그대로 잡는다
  assert.ok(limitsIn('요금계기를 사용하고자 하는 자는 구청장으로부터 사용인가를 받아야 한다.').some((x) => !x.staff));
  assert.equal(subjectClass({ phrase: '건축물의 소유자', tail: '소유자' }), 'resident');
});

test('자치법규 제명에 붙은 관리 표시는 이름이 아니다', async () => {
  const { ordTitle } = await import('../src/law/api.js');
  assert.equal(ordTitle('청도군 사무의 민간위탁 촉진 및 관리 조례 [제명개정 2020. 12. 30.]'), '청도군 사무의 민간위탁 촉진 및 관리 조례');
  assert.equal(ordTitle('부산광역시 수도 급수 조례 [집행정지결정, 대법원 2026쿠1003, 2026.8.13.]'), '부산광역시 수도 급수 조례');
  assert.equal(ordTitle('가나시 조례(안)'), '가나시 조례(안)');
  assert.equal(ordTitle(undefined), undefined);
});

test('인용 읽기: 앞이 조례면 “같은 법 시행령”은 더 앞의 법률의 것(짐작), 묶어 부르는 말은 법령 이름이 아니다', async () => {
  const { citedLaws } = await import('../src/impact/citations.js');
  const { groupWord } = await import('../src/checkup/index.js');
  const c = citedLaws({ name: '가나시 조례', articles: [{ jo: 1, joSub: 0, label: '제1조', title: '목적', text: '「공유재산 및 물품 관리법」 제27조, 「가나시 공유재산 관리 조례」 및 같은 법 시행령 제19조에 따른다.' }] });
  const d = c.at(-1);
  assert.equal(d.name, '공유재산및물품관리법시행령');
  assert.equal(d.sameRef.guessed, true);
  // 앞이 법률이면 전처럼 확실하다
  const e = citedLaws({ name: '가나시 조례', articles: [{ jo: 1, joSub: 0, label: '제1조', title: '목적', text: '「수도법」 제27조 및 같은 법 시행령 제19조에 따른다.' }] }).at(-1);
  assert.equal(e.sameRef.guessed, false);
  for (const n of ['지방재정법령', '영유아보육 관계법령', '환경부령', '대통령령']) assert.ok(groupWord(n), n);
  for (const n of ['지방계약직공무원규정', '한국방송통신대학교 설치령', '공동주택관리령', '지방재정법 시행령']) assert.ok(!groupWord(n), n);
});

test('우리 자치법규를 시·도 이름을 빼고 적은 것은 없는 규칙이 아니다', async () => {
  const { ownByShortName } = await import('../src/checkup/index.js');
  const own = new Map(['서울특별시금천구의회회의규칙', '강화군의회회의규칙', '경산시환지청산금취급규칙'].map((n) => [n, { name: n }]));
  assert.equal(ownByShortName('금천구의회 회의 규칙', own, ['서울특별시 금천구'])?.name, '서울특별시금천구의회회의규칙');
  assert.equal(ownByShortName('강화군의회 회의 규칙', own, ['인천광역시 강화군'])?.name, '강화군의회회의규칙');
  assert.equal(ownByShortName('환지청산금취급규칙', own, ['경상북도 경산시', '경산시'])?.name, '경산시환지청산금취급규칙');
  assert.equal(ownByShortName('중구의회 회의 규칙', own, ['서울특별시 금천구']), null);
  assert.equal(ownByShortName('민방위교육 추진지침', own, ['경산시']), null);
});
