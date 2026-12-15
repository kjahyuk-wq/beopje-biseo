// 전반검토3 안티그래비티 지적(개정 외 기능) — 8·9·10·11·15·17·18·21·22번 재현 입력을 고정.
// 네트워크·실제 AI 없이: 조회는 가짜 함수(lookups)로 넣고, 법령 자료는 LAW_OFFLINE
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { tidyArticles } = await import('../src/enact/draft.js');
const { checkEnactment } = await import('../src/enact/check.js');
const { draftFromBlocks, cleanTitle } = await import('../src/enact/inspect.js');
const { collectReferences } = await import('../src/enact/reference.js');
const { splitAiOpinions, findForm } = await import('../src/opinion/index.js');
const { readMaker, delegationSentences, parseDelegationList, reviewDelegations } = await import('../src/delegation/index.js');
const { renderSelfCheckAll, isCouncilName: councilSC } = await import('../src/enact/selfcheck-all.js');
const { isCouncilName } = await import('../src/checkup/index.js');
const { gapKind } = await import('../src/checkup/bucket.js');
const { restDiffNote } = await import('../src/mcp/changes.js');
const { kindOf, queryNotices, noticeMatcher } = await import('../src/law/notices.js');
const { readHwpx, writeHwpx } = await import('../src/hwpx/package.js');
const { resolveHome } = await import('../src/home.js');

const ROOT = path.resolve(import.meta.dirname, '..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ag3-'));
const refs0 = { laws: [], similar: [], home: '대전광역시' };
const art = (jo, title, text) => ({ jo, joSub: 0, title, text, basis: [] });
const titles = (r) => r.issues.map((x) => `${x.level}:${x.title}`);

// ── 8 ──
test('8: 제정안 본문 앞 “제1조(목적)” 중복 머리를 뗀다(“제3조에 따른 …”으로 시작하는 본문은 그대로)', () => {
  const out = tidyArticles([
    { title: '제1조(목적)', text: '제1조(목적) 이 조례는 청년 정책을 정한다.', basis: [] },
    { title: '정의', text: '제3조에 따른 청년이란 …을 말한다.', basis: [] },
  ]);
  assert.equal(out[0].title, '목적');
  assert.equal(out[0].text, '이 조례는 청년 정책을 정한다.');
  assert.equal(out[1].text, '제3조에 따른 청년이란 …을 말한다.');
});

test('8: 부칙의 없는 조(제9조), 같은 약칭 두 번 정의를 잡는다', async () => {
  const draft = {
    title: '대전광역시 청년 기본 조례',
    articles: [
      art(1, '목적', '이 조례는 「청년기본법」에 따라 청년 정책을 정한다.'),
      art(2, '청년정책조정위원회', '대전광역시장(이하 “시장”이라 한다)은 위원회를 둔다.'),
      art(3, '정의', '이 조례에서 “청년”이란 19세 이상 39세 이하인 사람을 말한다.'),
      art(4, '지원사업', '대전광역시장(이하 “시장”이라 한다)은 청년을 지원할 수 있다.'),
      art(5, '시행규칙', '이 조례의 시행에 필요한 사항은 규칙으로 정한다.'),
    ],
    addenda: ['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(유효기간) 제9조의 규정은 2028년 12월 31일까지 효력을 가진다.', '제3조(다른 조례의 폐지) 「대전광역시 존재하지않는 청년조례」는 폐지한다.'],
    mainPoints: [], reason: '',
  };
  const r = await checkEnactment(draft, refs0, { verifyCitations: false });
  const t = titles(r);
  assert.ok(t.some((x) => /^error:부칙이 없는 조\(제9조\)/.test(x)), t.join('\n'));
  assert.ok(t.some((x) => /^warn:약칭 “시장”을 두 번 정의/.test(x)), t.join('\n'));
  // 부칙 「…」 인용도 실존 점검에 넘어간다 — 조회는 가짜 목록으로
  const lookups = { listOrgOrdinances: async () => [{ name: '대전광역시 청년 기본 조례' }], getLaw: async () => null, searchOrdinanceByTitle: async () => [], findAdminRule: async () => null };
  const r2 = await checkEnactment(draft, refs0, { citeLookups: lookups });
  const hit = r2.issues.find((x) => /존재하지않는/.test(`${x.title} ${x.detail ?? ''}`));
  assert.ok(hit, titles(r2).join('\n'));
  assert.equal(hit.article, '부칙');
});

test('8: 다른 자치법규를 고치는 부칙의 조는 오류가 아니라 확인으로', async () => {
  const draft = { title: '대전광역시 가 조례', articles: [art(1, '목적', '이 조례는 …을 정한다.')], addenda: ['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(다른 조례의 개정) 대전광역시 나 조례 일부를 다음과 같이 개정한다. 제7조 중 “갑”을 “을”로 한다.'], mainPoints: [], reason: '' };
  const r = await checkEnactment(draft, refs0, { verifyCitations: false });
  const x = r.issues.find((i) => /부칙이 없는 조\(제7조\)/.test(i.title));
  assert.equal(x?.level, 'warn');
});

// ── 9 ──
const P = (text) => ({ type: 'para', text });
const BILL = [
  P('대전광역시 공유재산 관리 조례 전부개정조례안'),
  P('제1조(목적) 이 조례는 공유재산 관리에 필요한 사항을 정한다.'),
  P('제2조(과태료) 시장은 별표 1의 기준에 따라 과태료를 부과한다.'),
  P('부칙'),
  P('이 조례는 공포한 날부터 시행한다.'),
  P('[별표 1]'),
  P('과태료 부과기준(제2조 관련)'),
  P('무단 점유한 경우 과태료 금액 2,000만원'),
  P('■ 대전광역시 공유재산 관리 조례 [별지 제1호서식]'),
  P('신청서 (내용)'),
  P('관계법령'),
  P('□ 공유재산 및 물품 관리법'),
];
test('9: 초안 검사 — 부칙은 별표·별지·관계법령 앞에서 끝나고, 별표 과태료 2,000만원은 오류, 전부개정 제명은 대상 조례 이름으로', async () => {
  const read = draftFromBlocks(BILL);
  assert.equal(read.title, '대전광역시 공유재산 관리 조례');
  assert.equal(read.kind, '전부개정');
  assert.deepEqual(read.addenda, ['이 조례는 공포한 날부터 시행한다.']);
  assert.equal(read.annexes.length, 1);
  assert.equal(read.annexes[0].label, '별표 1');
  assert.match(read.annexes[0].text, /2,000만원/);
  assert.doesNotMatch(read.annexes[0].text, /별지|관계법령|신청서/);
  const r = await checkEnactment({ ...read, articles: read.articles.map((a) => ({ ...a, basis: [] })), mainPoints: [], reason: '', source: 'file' }, refs0, { verifyCitations: false });
  const x = r.issues.find((i) => /별표에 1천만원을 넘는 과태료 금액/.test(i.title));
  assert.equal(x?.level, 'error', titles(r).join('\n'));
  assert.equal(x.article, '별표 1');
  assert.equal(cleanTitle('대전광역시 ○○ 규칙 일부개정규칙(안)'), '대전광역시 ○○ 규칙');
  assert.equal(cleanTitle('대전광역시 ○○ 조례안'), '대전광역시 ○○ 조례');
});

// ── 10 ──
test('10: AI가 회신 불필요(need_reply false)로 판정하면 의견 행을 서식에 넣지 않고 참고로만', () => {
  const ai = { needReply: false, opinions: [{ provision_ref: '안 제11조', provision_text: '…', revision: '원안 동의', reason: '별도 이견 없음.', evidence: ['R'], confidence: '중간', category: '기타' }] };
  const ev = { items: [], ordinances: [] };
  const no = splitAiOpinions(ai, ev);
  assert.equal(no.rows.length, 0);
  assert.equal(no.notes.length, 1);
  assert.match(no.notes[0].reason, /회신 불필요로 판정/);
  const yes = splitAiOpinions({ ...ai, needReply: true }, ev);
  assert.equal(yes.rows.length, 1);
});

// ── 11 ──
test('11: 마련주체 — 교육감·교육청은 확인 필요, 자치구만은 광역시 자치구에만, 특례시·대도시는 판단 표시', () => {
  const H = ['대전광역시', '대전광역시 유성구', '경기도 수원시'].map((h) => resolveHome(h));
  const at = (m) => H.map((h) => readMaker(m, h));
  for (const m of ['교육감', '시ㆍ도교육청']) for (const x of at(m)) { assert.equal(x.applies, true, m); assert.match(x.judge, /교육감 소관/); assert.equal(x.check, '교육청 소관'); }
  for (const m of ['특례시', '대도시(인구 50만 이상)']) for (const x of at(m)) assert.match(x.judge ?? '', /지방자치법 제198조/, m);
  assert.deepEqual(at('자치구').map((x) => x.applies), [false, true, false]);
  assert.deepEqual(at('시ㆍ군ㆍ구').map((x) => x.applies), [false, true, true], '기존 판정은 그대로');
});

const L = 'ABCDEFGHIJKLM';
const xesc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function sheet(rows) {
  const p = readHwpx(path.join(ROOT, 'examples', '위임사항통보_목록_2026-09-22.xlsx'));
  let s = p.get('xl/worksheets/sheet1.xml');
  const data = rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => (v === '' ? `<c r="${L[j]}${i + 1}" s="1"/>` : `<c r="${L[j]}${i + 1}" t="inlineStr"><is><t>${xesc(v)}</t></is></c>`)).join('')}</row>`).join('');
  s = s.replace(/<sheetData>[\s\S]*<\/sheetData>/, `<sheetData>${data}</sheetData>`).replace(/<mergeCells[\s\S]*?<\/mergeCells>/, '');
  p.set('xl/worksheets/sheet1.xml', s);
  const f = path.join(tmp(), 'x.xlsx');
  writeHwpx(p, f);
  return parseDelegationList(fs.readFileSync(f));
}
test('11: 글머리(○) 조 번호를 읽고, 형식이 규칙이면 규칙 위임 문장·규칙 제정안으로', async () => {
  const H1 = ['연번', '법령명', '소관부처', '자치법규 위임사항', '자치법규 형식', '필수 자치법규 여부', '자치법규 마련주체', '공포일', '시행일', '법률', '대통령령', '총리령ㆍ부령', '비고'];
  const [it] = sheet([H1, ['1', '지방공무원 임용령', '행정안전부', '○ 제38조의16(시간선택제임기제공무원의 근무시간) 세부 사항은 지방자치단체의 규칙으로 정한다.', '규칙', '필수', '시ㆍ도', '2026-01-01', '2026-12-01', '', 'o', '', '']]);
  assert.equal(it.article, '제38조의16');
  assert.equal(it.articleTitle, '시간선택제임기제공무원의 근무시간');
  assert.equal(it.form, '규칙');
  assert.deepEqual(delegationSentences('세부 사항은 규칙으로 정한다.', '규칙'), ['세부 사항은 규칙으로 정한다.']);
  assert.deepEqual(delegationSentences('세부 사항은 규칙으로 정한다.'), [], '조례 위임만 찾던 기본은 그대로');
  // 법제처 조회는 막혀 있어(LAW_OFFLINE) 우리 조례를 못 찾음 → 제정 쪽 판정, 이름·목적이 규칙으로
  const { items: [r] } = await reviewDelegations([it], { home: resolveHome('대전광역시'), today: '2026-12-15' });
  assert.equal(r.action?.type, 'enact');
  assert.equal(r.action.kind, '규칙');
  assert.match(r.action.name, /규칙$/);
  assert.match(r.action.purpose, /규칙으로 정하도록 위임/);
});

// ── 15 ──
test('15: 위임 공백 갈래는 서로 겹치지 않는다(나중에 할 것이면서 남은 것은 ‘참고’ 하나로만)', () => {
  const gaps = [{ optional: true, residual: true }, { optional: true }, { residual: true }, { ask: true }, {}];
  const k = gaps.map(gapKind);
  assert.deepEqual(k, ['rest', 'opt', 'must', 'ask', 'must']);
  const src = fs.readFileSync(path.join(ROOT, 'src/checkup/index.js'), 'utf8');
  assert.match(src, /gapsRest: gaps\.filter\(\(g\) => gapKind\(g\) === 'rest'\)/);
  assert.match(src, /summary\.fixable \+= ministryFixes\(termGroups\)/, '정비 가능 수는 planCheckupFixes와 같은 기준(옛 부처 이름 포함)');
  const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.match(app, /<th>고쳐야 할 곳\(법령 인용 오류\)<\/th>/, '전국 현황 열 이름에 기준을 밝힘');
});

// ── 17 ──
test('17: 자가진단(전체) — 의회 판별은 isCouncilName, 5번 항목도 요약표·거르기에', () => {
  assert.equal(isCouncilName('대전광역시의회 회의 규칙'), true);
  for (const n of ['대전광역시의회 회의 규칙', '대전광역시 유성구의회 위원회 조례', '대전광역시 노사민정협의회 조례', '대전광역시 공무원직장협의회의 설립ㆍ운영에 관한 조례']) assert.equal(councilSC(n), isCouncilName(n), '자가진단과 건강검진의 의회 판별이 같다: ' + n);
  for (const n of ['대전광역시 노사민정협의회 조례', '대전광역시 산업입지심의회 및 산업단지특별회계 조례', '대전광역시 조례ㆍ규칙심의회 운영 규칙']) assert.equal(isCouncilName(n), false, n);
  const html = renderSelfCheckAll({
    org: '대전광역시', date: '2026-12-15', total: 10, delegated: 2, errors: [], counts: { 5: 1 }, levels: { 5: { 2: 1, 3: 0 } },
    ordinances: [{ name: '대전광역시 가 조례', link: '', items: [{ no: '5', title: '위임사항 미기재', found: [{ article: '제3조', detail: '위임받지 않은 내용', lv: 2 }] }] }],
  });
  assert.match(html, /class="sc-cell" data-no="5"/);
  assert.match(html, /<option value="5">5\./);
  assert.doesNotMatch(html, /넣지 않았습니다/);
});

// ── 18 ──
test('18: 알림판 나머지 법령 — 바뀐 조 대조 여부를 밝힌다', () => {
  assert.match(restDiffNote({ hit: [] }), /바뀐 조 대조 안 함/);
  assert.match(restDiffNote({ diff: {}, hit: [{}] }), /인용한 곳 1곳/);
  assert.match(restDiffNote({ diffNote: '받지 못했습니다', hit: [] }), /대조 못 함/);
  const src = fs.readFileSync(path.join(ROOT, 'src/upstream/index.js'), 'utf8');
  assert.doesNotMatch(src, /NOT_LAW\.test\(c\.name\)/, '「지방세징수법」 같은 끝말을 이름만으로 빼지 않는다');
  assert.match(src, /soleHang/);
});

// ── 21 ──
test('21: 시행규칙 제정 — 상위 조례를 우리 기관 자치법규에서 찾고, 규칙안에는 시행규칙 조 안내를 내지 않는다', async () => {
  const ORD = { name: '대전광역시 청년 기본 조례', mst: '1', articles: [{ text: '제1조(목적) 이 조례는 청년 정책을 정한다.' }, { text: '제5조(시행규칙) 이 조례의 시행에 필요한 사항은 규칙으로 정한다.' }] };
  const lookups = {
    getLaw: async () => { throw new Error('법령 조회를 부르면 안 됨'); },
    searchOrdinanceByTitle: async (q) => (/청년\s*기본\s*조례$/.test(q) ? [{ mst: '1', name: '대전광역시 청년 기본 조례', org: '대전광역시' }] : []),
    getOrdinance: async () => ORD,
  };
  const refs = await collectReferences({ name: '대전광역시 청년 기본 조례 시행규칙', laws: ['대전광역시 청년 기본 조례'], regions: [], home: resolveHome('대전광역시'), lookups });
  assert.deepEqual(refs.warnings, []);
  assert.equal(refs.laws[0].ordinance, true);
  assert.ok(refs.laws[0].provisions.some((p) => p.label === '제5조' && p.delegation.length), JSON.stringify(refs.laws[0].provisions));
  const r = await checkEnactment({ title: '대전광역시 청년 기본 조례 시행규칙', articles: [art(1, '목적', '이 규칙은 「대전광역시 청년 기본 조례」 제5조에 따라 필요한 사항을 정한다.')], addenda: ['이 규칙은 공포한 날부터 시행한다.'], mainPoints: [], reason: '' }, refs0, { verifyCitations: false });
  assert.ok(!r.issues.some((x) => /시행규칙 위임 조항이 없습니다/.test(x.title)));
});

test('21: 의견조회 폴더에 옛 한글(.hwp) 서식만 있으면 .hwpx로 저장해 올리라고 알린다', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'bill.hwpx'), '');
  fs.writeFileSync(path.join(dir, '검토의견서(양식).hwp'), '');
  const why = [];
  assert.equal(findForm(path.join(dir, 'bill.hwpx'), why), null);
  assert.match(why.join(), /검토의견서\(양식\)\.hwp.*\.hwpx로 저장해 올려 주세요/);
});

// ── 22 ──
test('22: 입법예고 — 본제목이 조례 개정안이면 괄호 속 시행규칙보다 조례, 마감일 미상은 진행 쪽에, 링크는 우리 기관 제외', () => {
  assert.equal(kindOf('서울특별시 청년 기본 조례 일부개정조례안(시행규칙 폐지 포함)'), '조례');
  assert.equal(kindOf('서울특별시 청년 기본 조례 시행규칙(안)'), '규칙');
  assert.equal(kindOf('서울특별시 청년 기본 조례 시행규칙 일부개정규칙안'), '규칙');
  const data = { items: [
    { id: '1', org: '서울특별시', title: '서울특별시 주차장 설치 및 관리 조례 일부개정조례안', noticedAt: '2026-12-10' },
    { id: '2', org: '대전광역시', title: '대전광역시 주차장 설치 및 관리 조례 일부개정조례안', noticedAt: '2026-12-10' },
    { id: '3', org: '경기도 수원시', title: '수원시 주차장 설치 및 관리 조례 일부개정조례안', noticedAt: '' },
    { id: '4', org: '부산광역시', title: '부산광역시 주차장 설치 및 관리 조례 일부개정조례안', noticedAt: '2026-10-01' },
  ] };
  const today = '2026-12-15';
  const open = queryNotices(data, { status: 'open', today }), closed = queryNotices(data, { status: 'closed', today }), all = queryNotices(data, { status: '', today });
  assert.equal(open.length + closed.length, all.length, '진행·마감 합이 전체와 같다');
  assert.ok(open.some((x) => x.id === '3' && x.dday == null), '마감일 미상은 진행 쪽');
  const m = noticeMatcher(data, { exceptOrg: '대전광역시' })('대전광역시 주차장 설치 및 관리 조례');
  assert.equal(m.except, '대전광역시');
  const listed = queryNotices(data, { same: m.same, except: m.except, status: '', today });
  assert.equal(listed.length, m.n, '보고서의 “다른 지자체 N곳”과 링크 목록 수가 같다');
});
