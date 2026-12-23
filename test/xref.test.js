// 함께 고칠 곳 — 개정으로 바뀐 곳을 계속 가리키는 같은 조례의 다른 조문·별표·서식(1단계)과 다른 자치법규(2단계)
// 실제 대전 조례는 법제처 저장본으로 읽으므로 LAW_OFFLINE을 api.js보다 먼저 정한다
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { structureOrdinance } = await import('../src/ordinance/structure.js');
const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
const { findRelatedFixes, findCitedBy, xrefCount, xrefLine, termHits, internalCites } = await import('../src/ordinance/xref.js');
const { xrefSection } = await import('../src/report/amend-html.js');
const { runAmend } = await import('../src/amend-cli.js');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const ord = (name, arts, extra = {}) => ({ name, mst: extra.mst ?? name, org: '대전광역시', articles: arts.map(([jo, text, joSub = 0]) => ({ jo, joSub, label: `제${jo}조${joSub ? '의' + joSub : ''}`, title: text.match(/^제\d+조(?:의\d+)?\(([^)]*)\)/)?.[1] ?? '', text })), ...extra });
const run = (o, edits, opts = {}) => {
  const st = structureOrdinance(o);
  const { ok, errors } = validateEdits(st, edits);
  assert.deepEqual(errors, []);
  const applied = applyEdits(st, ok);
  return { st, applied, items: findRelatedFixes(st, applied, { edits: ok, ...opts }) };
};
const find = (items, re) => items.filter((x) => re.test(`${x.where} | ${x.reason}`));

// 시험용 조례 — 정의 조, 허가 조(약칭 정의·별지 서식), 다른 조의 인용, 별표 근거
const BASE = ord('대전광역시 시험시설 조례', [
  [1, '제1조(목적) 이 조례는 「지방자치법」 제4조에 따라 시험시설의 사용에 필요한 사항을 정한다.'],
  [2, '제2조(정의) 이 조례에서 사용하는 용어의 뜻은 다음과 같다.1. “사용자”란 제4조에 따른 허가를 받은 자를 말한다.2. “사용료”란 사용자가 내는 요금을 말한다.'],
  [3, '제3조(위원회) ① 「공유재산 및 물품 관리법」(이하 “법”이라 한다) 제4조에 따른 사항을 심의한다. ② 법 제4조제2항 및 같은 법 시행령 제4조에 따른 사항은 제외한다.'],
  [4, '제4조(허가) ① 시설을 쓰려는 자는 별지 제1호서식에 따라 대전광역시시험시설장(이하 “시설장”이라 한다)의 허가를 받아야 한다. ② 사용자가 제1항에 따라 허가받은 사항을 바꾸려면 별지 제2호서식에 따라 시설장의 허가를 받아야 한다.'],
  [5, '제5조(제한) 시설장은 사용자단체의 행사가 제4조제1항 또는 같은 조 제2항을 어기면 허가하지 아니할 수 있다.'],
  [6, '제6조(사용료) ① 시설장은 제4조에 따라 허가한 때에는 사용료를 받는다. ② 사용료는 별표 1과 같다.'],
]);
const ANNEXES = [{ label: '별표 1', header: '[별표 1]', title: '시설 사용료(제6조제2항 관련)', tables: [], paras: [] }];

test('a) 삭제한 항을 가리키는 다른 조문 — “제1항에 따라”(같은 조), “같은 조 제2항”, “제4조에 따른”(일부 삭제는 확인)', () => {
  const { items } = run(BASE, [{ type: 'delete', target: '제4조제1항' }]);
  const a = items.filter((x) => x.kind === 'cite');
  const at = (w) => a.find((x) => x.where === w);
  assert.equal(at('제4조제2항')?.verdict, 'fix');
  assert.match(at('제4조제2항').reason, /“제1항”: 가리키는 제4조제1항이 삭제됩니다/);
  assert.equal(at('제5조')?.verdict, 'fix'); // “제4조제1항 또는 같은 조 제2항” — 제4조제1항 삭제
  assert.equal(at('제2조제1호')?.verdict, 'check'); // “제4조에 따른” — 제4조의 일부만 삭제
  assert.equal(at('제6조제1항')?.verdict, 'check');
});

test('a) 「법령」 제N조·약칭 “법 제N조”·“같은 법 시행령 제N조”는 이 조례 밖이라 잡지 않는다', () => {
  // 이 조례의 제4조를 지워도 「지방자치법」 제4조·법 제4조제2항·같은 법 시행령 제4조는 남은 인용이 아니다
  const { items } = run(BASE, [{ type: 'delete', target: '제4조' }]);
  assert.deepEqual(find(items, /^제1조|^제3조/), []);
  assert.ok(find(items, /^제5조/).some((x) => x.kind === 'cite' && x.verdict === 'fix'));
  // 위치 읽기 자체도: 낫표 인용을 가린 글에서는 내부 인용만
  assert.deepEqual(internalCites('제4조제1항 및 제2항, 제7조부터 제9조까지', { jo: 3, joSub: 0, hang: 0, ho: 0 }).map((c) => `${c.loc.jo}-${c.loc.hang}`), ['4-1', '4-2', '7-0', '8-0', '9-0']);
});

test('a) 고쳐 쓴 항을 가리키면 확인, 그 조 전체를 가리키면 그대로 둬도 됨', () => {
  const { items } = run(BASE, [{ type: 'rewrite', target: '제4조제1항', text: '시설을 쓰려는 자는 미리 시설장의 허가를 받아야 한다.' }]);
  assert.equal(items.find((x) => x.kind === 'cite' && x.where === '제4조제2항')?.verdict, 'check');
  assert.equal(items.find((x) => x.kind === 'cite' && x.where === '제6조제1항')?.verdict, 'ok');
});

test('b) 약칭 정의(이하 “시설장”)가 사라지면 계속 쓰는 곳을 한 건으로', () => {
  const { items } = run(BASE, [{ type: 'rewrite', target: '제4조제1항', text: '시설을 쓰려는 자는 미리 시설장의 허가를 받아야 한다.' }]);
  const b = items.filter((x) => x.kind === 'definition');
  assert.equal(b.length, 1);
  assert.equal(b[0].verdict, 'fix');
  assert.equal(b[0].where, '제4조제1항, 제4조제2항, 제5조, 제6조제1항');
  assert.match(b[0].reason, /“시설장”의 정의\(제4조제1항의 “대전광역시시험시설장\(이하 “시설장”…\)”\)가 이번 개정으로 사라지는데 4곳/);
});

test('c) 정의한 용어를 바꾸면 옛 낱말이 남은 곳 — 다른 낱말 안(“사용자단체”)은 그대로 둬도 됨', () => {
  const { items } = run(BASE, [{ type: 'replace', target: '제2조제1호', find: '“사용자”', replace: '“이용자”' }]);
  const c = items.filter((x) => x.kind === 'term');
  const fix = c.find((x) => x.verdict === 'fix');
  assert.equal(fix.where, '제2조제2호, 제4조제2항');
  assert.match(fix.reason, /정의한 용어 “사용자”를 “이용자”로 바꿨는데 옛 용어 “사용자”가 2곳에 남아 있습니다/);
  const ok = c.find((x) => x.verdict === 'ok');
  assert.equal(ok.where, '제5조');
  assert.match(ok.reason, /“사용자단체”는 다른 낱말/);
  // 숫자를 바꾸는 지시는 용어가 아니다
  const n = run(BASE, [{ type: 'replace', target: '제6조제2항', find: '별표 1', replace: '별표 2' }]);
  assert.equal(n.items.filter((x) => x.kind === 'term').length, 0);
  // 낱말 경계
  assert.deepEqual(termHits('원장은 인재개발원장과 원장실에 원장의', '원장'), { word: [0, 17], inside: [{ index: 12, word: '원장실' }] });
});

test('d) 별표 제목의 근거 조문이 삭제되면 고쳐야 함, 별표·별지 서식을 인용하던 글이 모두 사라지면 확인', () => {
  const { items } = run(BASE, [{ type: 'delete', target: '제6조제2항' }, { type: 'delete', target: '제4조제1항' }], { annexes: ANNEXES });
  const title = items.find((x) => x.where === '별표 1 제목');
  assert.equal(title?.verdict, 'fix');
  assert.match(title.reason, /“\(제6조제2항 관련\)”이 가리키는 제6조제2항이 삭제됩니다/);
  assert.equal(items.find((x) => x.where === '별표 1')?.verdict, 'check');
  const form = items.find((x) => x.where === '별지 제1호 서식');
  assert.equal(form?.verdict, 'check');
  assert.match(form.reason, /이제 어디서도 별지 제1호 서식을 인용하지 않습니다/);
  assert.equal(items.find((x) => x.where === '별지 제2호 서식'), undefined); // 제4조제2항이 계속 인용
});

test('함께 고칠 곳이 없는 개정 — 0건, 보고서 칸을 숨김', () => {
  const { items } = run(BASE, [{ type: 'replace', target: '제6조제1항', find: '받는다', replace: '징수한다' }]);
  assert.deepEqual(items, []);
  assert.equal(xrefSection({ name: BASE.name }, [], { items: [], unrelated: [] }), '');
  assert.equal(xrefCount([], null), 0);
});

test('2단계: 가짜 자치법규 셋 — 시행규칙을 맨 위에, 바뀐 곳·같은 조의 다른 곳·무관으로 나눔', async () => {
  const st = structureOrdinance(BASE);
  const { ok } = validateEdits(st, [{ type: 'delete', target: '제4조제1항' }]);
  const applied = applyEdits(st, ok);
  const others = [
    ord('대전광역시 다른 시설 조례', [[3, '제3조(준용) 사용 허가는 「대전광역시 시험시설 조례」 제4조제1항을 준용한다.'], [4, '제4조(사용료) 사용료는 「대전광역시 시험시설 조례」 제6조에 따른다.']]),
    ord('대전광역시 시험시설 조례 시행규칙', [[1, '제1조(목적) 이 규칙은 「대전광역시 시험시설 조례」(이하 “조례”라 한다)의 시행에 필요한 사항을 정한다.'], [2, '제2조(변경) 조례 제4조제2항에 따른 변경허가 신청은 별지 제1호서식에 따른다.']]),
    ord('대전광역시 세 번째 조례', [[2, '제2조(적용) 「대전광역시 다른 조례」 제4조제1항에 따른다.']]),
  ];
  const r = await findCitedBy(st, applied, { ordinances: others });
  assert.equal(r.items[0].name, '대전광역시 시험시설 조례 시행규칙'); // 시행규칙이 맨 위
  assert.equal(r.items[0].relation, 'sameArticle');
  assert.equal(r.items[0].verdict, 'ok');
  const changed = r.items.find((x) => x.relation === 'changed');
  assert.equal(changed.name, '대전광역시 다른 시설 조례');
  assert.equal(changed.where, '제3조(준용)');
  assert.equal(changed.verdict, 'fix');
  assert.deepEqual(r.unrelated.map((x) => `${x.name} ${x.where}`), ['대전광역시 시험시설 조례 시행규칙 제1조(목적)', '대전광역시 다른 시설 조례 제4조(사용료)']);
  assert.match(r.note, /별지 서식은 글이 없어/);
  assert.equal(xrefCount([], r), 1);
  assert.match(xrefLine([], r), /^함께 고칠 곳 1건 \(고쳐야 함 1 · 그대로 둬도 됨 1\)/);
  // 제명을 바꾸면 이름을 인용한 곳 모두 고쳐야 함
  const renamed = await findCitedBy(st, applied, { ordinances: others, newName: '대전광역시 시험시설 관리 조례' });
  assert.equal(renamed.items.length, 4);
  assert.ok(renamed.items.every((x) => x.verdict === 'fix'));
  // 보고서 칸
  const html = xrefSection(st, [], r);
  assert.match(html, /<details class="fold xref card"><summary>함께 고칠 곳 1건/);
  assert.match(html, /<span class="badge">시행규칙<\/span> 「대전광역시 시험시설 조례 시행규칙」 제2조\(변경\)/);
  // 무관한 인용만 있는 두 자치법규는 모두 위 표에 이미 나옴 — “무관” 줄에 다시 적지 않음 (19차 N10)
  assert.doesNotMatch(html, /무관한 자치법규/);
  const third = xrefSection(st, [], { ...r, unrelated: [...r.unrelated, { name: '대전광역시 네 번째 조례', where: '제1조' }] });
  assert.match(third, /무관한 자치법규 1건: 「대전광역시 네 번째 조례」/);
});

// ── 실제 대전 조례 (법제처 저장본) ──
const FACILITY = '대전광역시인재개발원 시설사용료 징수조례';

test('실제: 시설사용료 조례 제4조제1항을 고쳐 쓰면 “원장” 정의와 별지 1호 서식 인용이 사라짐', async () => {
  const { pkg } = await runAmend({ query: FACILITY, useLlm: false, outDir: tmp('xref4-'), edits: { edits: [{ type: 'rewrite', target: '제4조제1항', text: '대전광역시인재개발원 시설을 사용하려는 자는 사용예정일 7일 전까지 원장의 허가를 받아야 한다.' }] } });
  const def = pkg.relatedFixes.find((x) => x.kind === 'definition');
  assert.match(def.where, /^제4조제1항, 제4조제2항, 제5조, 제6조, 제7조제1항, 제8조$/);
  assert.match(def.reason, /“원장”의 정의/);
  assert.equal(pkg.relatedFixes.find((x) => x.where === '별지 제1호 서식')?.verdict, 'check');
  // 같은 자치법규 안의 ‘고쳐야 함’은 결재 전 확인 한 줄과 _검토필요로(전반검토3 페이블 24 — 전에는 안내 표에만 두었음)
  assert.deepEqual(pkg.warnings.map((w) => w.slice(0, 26)), ['고치는 자치법규 안에 함께 고쳐야 할 곳이 1곳']);
  assert.ok(/_검토필요/.test(pkg.files.hwpx));
  assert.match(fs.readFileSync(pkg.files.html, 'utf8'), /함께 고칠 곳 \d+건/);
});

test('실제: 시설사용료 조례 — 용어 바꾸기·제4조제1항 삭제·제7조제2항 삭제', async () => {
  const { pkg } = await runAmend({ query: FACILITY, useLlm: false, outDir: tmp('xref2-'), edits: { edits: [
    { type: 'replace', target: '제2조제2호', find: '“사용자”', replace: '“이용자”' }, { type: 'delete', target: '제4조제1항' }, { type: 'delete', target: '제7조제2항' },
  ] } });
  const R = pkg.relatedFixes;
  const cite = (w) => R.find((x) => x.kind === 'cite' && x.where === w);
  assert.equal(cite('제4조제2항')?.verdict, 'fix');
  assert.match(cite('제4조제2항').reason, /^“제1항”/);
  assert.match(cite('제2조제2호').reason, /^“제4조”/);
  assert.match(cite('제7조제1항').reason, /^“제4조”/);
  assert.equal(R.find((x) => x.where === '별표 1 제목')?.verdict, 'fix');
  assert.equal(R.find((x) => x.where === '별표 2 제목')?.verdict, 'fix');
  const term = R.find((x) => x.kind === 'term' && x.verdict === 'fix');
  assert.equal(term.where, '제2조제3호, 제4조제2항, 제5조제2호, 제6조, 제9조제3호, 제9조제4호, 제9조제5호, 제10조, 제10조(사용자의 변상책임) 제목');
});

test('실제: 다른 조례 — 외국인주민 지원 조례 제12조의2를 고치면 국제교류 협력 조례 제5조가 바뀐 조를 가리킴', async () => {
  const { pkg } = await runAmend({ query: '2000971', useLlm: false, outDir: tmp('xrefF-'), edits: { edits: [{ type: 'replace', target: '제12조의2제1항', find: '설치·운영할 수 있다', replace: '설치·운영한다' }] } });
  const hit = pkg.citedBy.items.find((x) => x.name === '대전광역시 국제교류 협력에 관한 조례');
  assert.equal(hit?.where, '제5조(국제교류 협력 사업)');
  assert.equal(hit.relation, 'changed');
  assert.equal(hit.verdict, 'check');
  // 제12조(가지번호 없는 조)만 고치면 제12조의2를 가리키는 인용은 무관
  const { pkg: p2 } = await runAmend({ query: '2000971', useLlm: false, outDir: tmp('xrefG-'), edits: { edits: [{ type: 'replace', target: '제12조', find: '할 수 있다', replace: '하여야 한다' }] } });
  assert.equal(p2.citedBy.items.length, 0);
  assert.ok(p2.citedBy.unrelated.some((x) => x.name === '대전광역시 국제교류 협력에 관한 조례'));
});

test('실제: 건설공사 품질관리조례 제4조를 고치면 그 시행규칙 제3조가 맨 위에', async () => {
  const { pkg } = await runAmend({ query: '1785761', useLlm: false, outDir: tmp('xrefQ-'), edits: { edits: [{ type: 'delete', target: '제4조제2항' }] } });
  const top = pkg.citedBy.items[0];
  assert.equal(top.name, '대전광역시 건설공사 품질관리조례 시행규칙');
  assert.equal(top.rule, true);
  assert.equal(top.where, '제3조(품질시험 및 검사대행 등 의뢰)');
  assert.equal(top.verdict, 'fix');
  assert.match(pkg.citedBy.note, /별지 서식/);
  assert.equal(pkg.relatedFixes.find((x) => x.where === '제4조제3항')?.verdict, 'fix'); // 같은 조례 안 “제1항 및 제2항에 따라”
  // 19차 N10: 위 표에 나온 규칙을 보고서의 “무관” 줄에 다시 적지 않음
  const html = fs.readFileSync(pkg.files.html, 'utf8');
  const line = html.match(/바뀐 곳과 무관한 자치법규[^<]*/)?.[0] ?? '';
  assert.ok(!line.includes(top.name), line);
});

test('2단계(17차 검토 5·6): 인용한 법령 이름만 바꾼 조를 가리키는 다른 자치법규는 “그대로 둬도 됨”, 뜻이 바뀌는 문구는 “확인” — 그대로 둬도 됨뿐이면 보고서 칸을 숨김', async () => {
  const { isRenameEdit } = await import('../src/ordinance/xref.js');
  const st = structureOrdinance(BASE);
  const others = [ord('대전광역시 다른 시설 조례', [[3, '제3조(준용) 심의는 「대전광역시 시험시설 조례」 제3조제1항을 준용한다.']])];
  const rename = { type: 'replace', target: '제3조제1항', find: '「공유재산 및 물품 관리법」', replace: '「공유재산 및 물품 관리에 관한 법률」' };
  const trusted = ['공유재산 및 물품 관리에 관한 법률']; // 건강검진 정비안이 고른 새 이름
  assert.equal(isRenameEdit(rename, trusted), true);
  const r1 = await findCitedBy(st, applyEdits(st, validateEdits(st, [rename]).ok), { ordinances: others, trusted });
  assert.deepEqual(r1.items.map((x) => x.verdict), ['ok']);
  assert.match(r1.items[0].reason, /법령 이름만 바뀝니다/);
  assert.equal(xrefCount([], r1), 0);
  assert.equal(xrefSection(st, [], r1), ''); // “함께 고칠 곳 0건” 칸이 나오지 않음
  const content = { type: 'replace', target: '제3조제1항', find: '심의한다', replace: '의결한다' };
  assert.equal(isRenameEdit(content), false);
  const r2 = await findCitedBy(st, applyEdits(st, validateEdits(st, [content]).ok), { ordinances: others });
  assert.deepEqual(r2.items.map((x) => x.verdict), ['check']);
  assert.match(xrefSection(st, [], r2), /함께 고칠 곳 1건/);
  // 18차 N2: 다른 법으로 바꾸는 것(새 이름이 검진이 고른 이름이 아님)은 이름 바꾸기가 아니다 — “확인”
  const other = { type: 'replace', target: '제3조제1항', find: '「공유재산 및 물품 관리법」', replace: '「국유재산법」' };
  assert.equal(isRenameEdit(other), false);
  assert.equal(isRenameEdit({ type: 'replace', find: '「도로법」에 따른 도로', replace: '「농어촌도로 정비법」에 따른 도로' }), false);
  assert.equal(isRenameEdit(rename), false); // 검진이 고른 이름이라는 표시가 없으면 확인
  const r3 = await findCitedBy(st, applyEdits(st, validateEdits(st, [other]).ok), { ordinances: others });
  assert.deepEqual(r3.items.map((x) => x.verdict), ['check']);
});

test('조례 안 인용 읽기(17차 검토 7): “제2항의 … 제1호”는 제2항의 호, 「법률」 범위 뒤 “까지의 규정 및 제29조”는 그 법률의 것', async () => {
  const { maskExternal } = await import('../src/ordinance/xref.js');
  const { lawAbbrs, externalCite } = await import('../src/enact/check.js');
  const at = { jo: 5, joSub: 0, hang: 3, ho: 0, hoSub: 0, mok: 0 };
  const t2 = '제2항의 지원여부 및 지원 범위에 관한 결정은 제1호의 경우에는 항고ㆍ재정신청 등 각 불복 절차별로, 제2호의 경우에는 심급별로 하여야 한다.';
  assert.deepEqual(internalCites(t2, at).map((c) => `${c.loc.hang}-${c.loc.ho}`), ['2-0', '2-1', '2-2']);
  // 문장이 끝나면 이어받지 않는다
  assert.deepEqual(internalCites('제2항의 결정은 위원회가 한다. 제1호의 경우에는 그러하지 아니하다.', at).map((c) => `${c.loc.hang}-${c.loc.ho}`), ['2-0', '3-1']);
  const t = '외부전문가는 「공공감사에 관한 법률」 제20조부터 제22조까지의 규정 및 제29조를 적용할 때에는 감사공무원으로 본다.';
  assert.deepEqual(internalCites(maskExternal(t, externalCite(lawAbbrs(t))), { ...at, jo: 11, hang: 4 }), []);
  // 이 조례 인용은 그대로 읽는다
  const t3 = '「공공감사에 관한 법률」 제20조에 따르되, 제29조의 절차를 거친다.';
  assert.deepEqual(internalCites(maskExternal(t3, externalCite(lawAbbrs(t3))), at).map((c) => c.text), ['제29조']);
});

test('법령 조항에 이어 적은 조항이 이 조례의 삭제되는 조항일 수 있으면 확인으로 알린다 (충청북도 자연유산 보존 및 활용에 관한 조례 제30조의 꼴)', () => {
  const mk = (cite) => run(ord('시험 자연유산 조례', [
    [1, '제1조(목적) 이 조례는 「자연유산의 보존 및 활용에 관한 법률」(이하 “법”이라 한다)에서 위임한 사항을 정한다.'],
    [29, '제29조(허가) 다음 각 호의 행위는 허가를 받아야 한다.\n1. 현상을 바꾸는 행위\n2. 촬영하는 행위'],
    [30, `제30조(고시) ${cite}`]]), [{ type: 'delete', target: '제29조제1호' }]).items;
  const hit = mk('도지사는 법 제17조제1항제1호 및 제29조제1호의 행위를 고시한다.').filter((x) => x.where === '제30조');
  assert.deepEqual(hit.map((x) => [x.verdict, x.target]), [['check', '제29조제1호']]);
  assert.deepEqual(mk('도지사는 법 제17조제1항제1호 및 제45조제1호의 행위를 고시한다.').filter((x) => x.where === '제30조'), []);
});
