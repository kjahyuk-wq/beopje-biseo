// MCP 도구 verify_citations(AI 초안 인용 검증) — 실제 AI·인터넷 없이 가짜 법령과 저장본(snapshot/)만으로 본다
// LAW_OFFLINE은 api.js를 불러오기 전에 정해야 한다
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { verifyCitations, verifyOut, numbersIn, koNumber, bracketBare, readDay, nearLoc, STATUS } = await import('../src/mcp/verify.js');
const { handle } = await import('../src/mcp/server.js');
const { TOOLS } = await import('../src/mcp/tools.js');
const { resolveHome } = await import('../src/home.js');

// ── 가짜 법령 ──
// 조문 하나: { jo, joSub, title, hangs: { 항번호: { text, hos: { 호: 글 } } }, deleted }
function fakeLaw(name, arts, { effective = '2026-01-01', mst = name } = {}) {
  const structure = {}, articles = [];
  for (const a of arts) {
    const hangs = {}, texts = {}, deletedParts = [];
    const lines = [`제${a.jo}조${a.joSub ? '의' + a.joSub : ''}(${a.title})${a.deleted ? ' 삭제 <2020. 1. 1.>' : ''}`];
    for (const [h, v] of Object.entries(a.hangs ?? {})) {
      const hos = Object.keys(v.hos ?? {});
      hangs[h] = hos;
      texts[`${h}-`] = [v.text, ...hos.map((k) => `${k}. ${v.hos[k]}`)].join('\n');
      if (/^\s*(?:[①-⑳])?\s*삭제/.test(v.text)) deletedParts.push(`${h}-`);
      for (const k of hos) texts[`${h}-${k}`] = v.hos[k];
      lines.push(texts[`${h}-`]);
    }
    structure[`${a.jo}-${a.joSub || 0}`] = { deleted: !!a.deleted, title: a.title, hangs, deletedParts, moks: {}, texts };
    articles.push({ jo: a.jo, joSub: a.joSub || 0, label: `제${a.jo}조${a.joSub ? '의' + a.joSub : ''}`, title: a.title, text: lines.join('\n') });
  }
  return { name, mst, effective, articles, structure, link: `https://www.law.go.kr/법령/${encodeURIComponent(name)}`, lawId: name };
}
const PARK = fakeLaw('가상주차법', [
  { jo: 14, title: '노외주차장의 관리', hangs: { 1: { text: '① 노외주차장관리자는 주차장을 관리하여야 한다.' }, 2: { text: '② 관리자는 30일 이내에 신고하여야 한다.' } } },
  { jo: 20, title: '삭제', deleted: true },
  { jo: 32, title: '과태료', hangs: { 1: { text: '① 다음 각 호의 자에게는 50만원 이하의 과태료를 부과한다.', hos: { 1: '신고를 하지 아니한 자', 2: '거짓으로 신고한 자' } }, 2: { text: '② 삭제 <2021. 1. 1.>' } } },
]);
const PARK_DECREE = fakeLaw('가상주차법 시행령', [{ jo: 8, title: '설치기준', hangs: { 0: { text: '노외주차장의 설치기준은 별표 1과 같다.' } } }]);
const RENAMED = fakeLaw('새이름진흥법', [{ jo: 5, title: '진흥계획', hangs: { 1: { text: '① 시장은 5년마다 진흥계획을 세운다.' } } }]);
const CHEM = fakeLaw('가상화학물질관리법', [{ jo: 5, title: '정의', hangs: { 0: { text: '이 법에서 쓰는 뜻은 다음과 같다.', hos: { 1: '화학물질', 2: '유해화학물질' } } } }]);
const ORD = {
  mst: '777', name: '대전광역시 가상 주차장 조례', department: '비밀부서ZZ',
  articles: [
    { jo: 1, joSub: 0, label: '제1조', title: '목적', text: '제1조(목적) 이 조례는 주차장 관리에 필요한 사항을 정한다.' },
    { jo: 5, joSub: 0, label: '제5조', title: '사용료', text: '제5조(사용료) ① 사용료는 1시간에 1천원으로 한다. ② 시장은 사용료를 감면할 수 있다.' },
    { jo: 6, joSub: 0, label: '제6조', title: '삭제', text: '제6조 삭제 <2024. 1. 1.>' },
  ],
};
const lookups = {
  findLaw: async (n) => {
    const k = n.replace(/\s+/g, '');
    if (k === '가상주차법') return { law: PARK, renamedFrom: null };
    if (k === '가상주차법시행령') return { law: PARK_DECREE, renamedFrom: null };
    if (k === '옛이름진흥법') return { law: RENAMED, renamedFrom: n, wholeRevision: false };
    if (k === '가상화관법') return { law: CHEM, renamedFrom: null, abbrev: n };
    if (k === '저장본없는법') throw new Error('법제처 인증키가 없어 저장본으로 동작 중인데, 이 조회는 저장본에 없습니다');
    return null;
  },
  findAdminRule: async () => null,
  listOrgOrdinances: async (org) => (org === '대전광역시' ? [{ mst: '777', name: '대전광역시 가상 주차장 조례', effective: '2025-01-01' }, { mst: '778', name: '대전광역시 가상 공원 조례', effective: '2025-01-01' }] : []),
  getOrdinance: async (mst) => (mst === '777' ? ORD : null),
  pastVersions: async () => [],
  loadVersion: async () => null,
};
const home = resolveHome('대전광역시');
const run = (text, opts = {}) => verifyCitations(text, { home, today: '2026-12-02', keyless: true, lookups, ...opts });
const only = (r, cited) => r.items.filter((x) => x.cited === cited);

test('도구 목록: verify_citations — 읽기 전용, 설명에 “마지막에 꼭 확인”, text 필수', async () => {
  const list = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).result.tools;
  const t = list.find((x) => x.name === 'verify_citations');
  assert.ok(t);
  assert.deepEqual(t.annotations, { readOnlyHint: true });
  assert.match(t.description, /AI가 쓴 글의 법령 인용을 마지막에 꼭 확인하세요/);
  assert.match(t.description, /start_draft_check/);
  assert.deepEqual(t.inputSchema.required, ['text']);
  for (const k of ['text', 'jurisdiction', 'as_of']) assert.ok(t.inputSchema.properties[k], k);
  assert.ok(TOOLS.some((x) => x.name === 'verify_citations'));
});

test('✓ 있음: 법령 조·항·호, “같은 법 시행령”, 근거와 원문 주소', async () => {
  const r = await run('「가상주차법」 제32조제1항제2호에 따라 과태료를 부과하고, 같은 법 시행령 제8조에 따른 설치기준을 지킨다.');
  const a = only(r, '「가상주차법」 제32조제1항제2호')[0];
  assert.equal(a.status, 'ok');
  assert.match(a.evidence, /^제32조\(과태료\) 거짓으로 신고한 자/);
  assert.match(a.link, /law\.go\.kr\/법령\/.+\/%EC%A0%9C32%EC%A1%B0$/);
  const d = only(r, '「가상주차법 시행령」 제8조')[0];
  assert.equal(d.status, 'ok', '같은 법 시행령 → 가상주차법 시행령');
  assert.match(d.note, /같은 법 시행령/);
});

test('✗ 법령 없음 / ✗ 조·항·호 없음(실제 최대 항·호) / ✗ 삭제된 조문', async () => {
  const r = await run([
    '「없는가짜법」 제3조에 따른다.',
    '「가상주차법」 제14조제5항에 따라 관리한다.',
    '「가상주차법」 제32조제1항제7호에 해당하는 자.',
    '「가상주차법」 제99조에 따른다.',
    '「가상주차법」 제20조에 따른다.',
    '「가상주차법」 제32조제2항에 따른다.',
  ].join('\n'));
  assert.equal(only(r, '「없는가짜법」 제3조')[0].status, 'noLaw');
  const hang = only(r, '「가상주차법」 제14조제5항')[0];
  assert.equal(hang.status, 'noLoc');
  assert.match(hang.why, /제14조는 제2항까지/);
  assert.match(only(r, '「가상주차법」 제32조제1항제7호')[0].why, /제2호까지/);
  assert.match(only(r, '「가상주차법」 제99조')[0].why, /제32조까지/);
  const del = only(r, '「가상주차법」 제20조')[0];
  assert.equal(del.status, 'deleted');
  assert.match(del.evidence, /삭제/, '삭제 날짜가 든 첫 줄');
  assert.equal(only(r, '「가상주차법」 제32조제2항')[0].status, 'deleted', '삭제된 항');
  assert.equal(r.items[1].where, '2번째 줄');
});

test('⚠ 이름 바뀜(지금 이름) / ⚠ 나뉜 법(후보) — 분법 목록(config/split-laws.json)', async () => {
  const r = await run('「옛이름진흥법」 제5조에 따라 진흥계획을 세운다. 「문화재보호법」 제35조에 따른 허가.');
  const ren = only(r, '「옛이름진흥법」 제5조')[0];
  assert.equal(ren.status, 'renamed');
  assert.equal(ren.nowName, '새이름진흥법');
  assert.match(ren.why, /지금 이름은 「새이름진흥법」/);
  const sp = only(r, '「문화재보호법」 제35조')[0];
  assert.equal(sp.status, 'split');
  assert.ok(sp.candidates.includes('자연유산의 보존 및 활용에 관한 법률'));
  assert.ok(sp.candidates.includes('국가유산기본법'));
});

test('⚠ 내용 다를 수 있음: 인용 뒤 금액·기간·조 제목이 그 조문에 없으면 (맞으면 ✓)', async () => {
  const r = await run([
    '「가상주차법」 제32조에 따라 1천만원 이하의 과태료를 부과한다.',
    '「가상주차법」 제14조제2항에 따라 60일 이내에 신고한다.',
    '「가상주차법」 제14조(주차요금)에 따른다.',
    '「가상주차법」 제14조제2항에 따라 30일 이내에 신고한다.',
    '「가상주차법」 제32조에 따라 50만원 이하 과태료.',
  ].join('\n'));
  const money = r.items.find((x) => x.cited === '「가상주차법」 제32조' && x.status === 'drift');
  assert.match(money.why, /“1천만원”/);
  assert.ok(r.items.some((x) => x.cited === '「가상주차법」 제32조' && x.status === 'ok' && x.where === '5번째 줄'), '50만원은 조문에 있음');
  const days = r.items.find((x) => x.cited === '「가상주차법」 제14조제2항' && x.status === 'drift');
  assert.match(days.why, /“60일”/);
  assert.ok(r.items.some((x) => x.cited === '「가상주차법」 제14조제2항' && x.status === 'ok'), '30일은 맞음');
  assert.match(r.items.find((x) => x.cited === '「가상주차법」 제14조' && x.status === 'drift').why, /주차요금.*노외주차장의 관리/);
});

test('? 확인 못 함: 저장본에 없고 키 없음 / 낫표 없이 적어 못 찾은 이름', async () => {
  const r = await run('「저장본없는법」 제2조에 따른다. 또한 모르는관리법 제3조를 따른다.');
  const u = only(r, '「저장본없는법」 제2조')[0];
  assert.equal(u.status, 'unknown');
  assert.match(u.why, /저장본에 없고 법제처 키가 없어/);
  const b = only(r, '「모르는관리법」 제3조')[0];
  assert.equal(b.status, 'unknown', '낫표 없이 적은 이름은 ✗가 아니라 ?');
  assert.match(b.why, /낫표 없이/);
});

test('약칭: 「가상화관법」 → 정식 이름으로 대조, 정식 제명 알림', async () => {
  const r = await run('「가상화관법」 제5조제2호에 따른 유해화학물질.');
  const a = r.items[0];
  assert.equal(a.status, 'ok');
  assert.equal(a.nowName, '가상화학물질관리법');
  assert.match(a.note, /약칭/);
});

test('낫표 없이 적은 법령: “가상주차법 제14조”는 읽고, “공유재산 및 물품 관리법”처럼 끊는 자리를 모르는 것은 건너뜀', () => {
  assert.deepEqual(bracketBare('가상주차법 제14조제2항에 따라').names, ['가상주차법']);
  assert.deepEqual(bracketBare('제5조(관리) 가상주차법 제14조에 따라').names, ['가상주차법'], '조 제목 괄호 뒤');
  assert.equal(bracketBare('주차장법 시행령 제8조').text, '「주차장법 시행령」 제8조');
  assert.deepEqual(bracketBare('공유재산 및 물품 관리법 제5조').names, []);
  assert.deepEqual(bracketBare('같은법 제5조, 이 법 제3조, 방법 제2조').names, []);
  assert.deepEqual(bracketBare('「주차장법」 제14조').names, [], '이미 낫표가 있으면 그대로');
});

test('자치법규: 있음·없음(닮은 이름)·없는 조·삭제된 조·숫자, 지자체 없이 적은 이름은 jurisdiction으로', async () => {
  const r = await run([
    '「대전광역시 가상 주차장 조례」 제5조제1항에 따라 1시간에 1천원을 받는다.',
    '「대전광역시 가상 주차장 조례」 제9조에 따른다.',
    '「대전광역시 가상 주차장 조례」 제6조에 따른다.',
    '「대전광역시 가상 주차장 조례」 제5조에 따라 1시간에 2천원을 받는다.',
    '「대전광역시 가상 주차 조례」 제1조에 따른다.',
    '「가상 주차장 조례」 제5조제2항에 따른다.',
  ].join('\n'));
  assert.ok(r.items.some((x) => x.cited === '「대전광역시 가상 주차장 조례」 제5조제1항' && x.status === 'ok'));
  assert.match(only(r, '「대전광역시 가상 주차장 조례」 제9조')[0].why, /제6조까지/);
  assert.equal(only(r, '「대전광역시 가상 주차장 조례」 제6조')[0].status, 'deleted');
  assert.match(r.items.find((x) => x.cited === '「대전광역시 가상 주차장 조례」 제5조' && x.status === 'drift').why, /2천원/);
  const miss = only(r, '「대전광역시 가상 주차 조례」 제1조')[0];
  assert.equal(miss.status, 'noLaw');
  assert.deepEqual(miss.candidates, ['대전광역시 가상 주차장 조례']);
  assert.equal(only(r, '「가상 주차장 조례」 제5조제2항')[0].status, 'ok', 'jurisdiction(대전광역시)의 조례로 찾음');
  assert.match(only(r, '「가상 주차장 조례」 제5조제2항')[0].link, /ordinSeq=777/);
  // jurisdiction이 없으면 지자체 없는 조례 이름은 ?
  const r2 = await verifyCitations('「가상 주차장 조례」 제5조에 따른다.', { today: '2026-12-02', keyless: true, lookups });
  assert.equal(r2.items[0].status, 'unknown');
  assert.match(r2.items[0].why, /jurisdiction/);
});

test('기준일(as_of): 그날 시행 중이던 판으로 대조 — 그때 없던 항은 ✗, 판을 못 찾으면 현행으로 하고 알림', async () => {
  const OLD = fakeLaw('가상주차법', [{ jo: 14, title: '노외주차장의 관리', hangs: { 1: { text: '① 관리하여야 한다.' } } }], { effective: '2020-01-01', mst: 'old' });
  const lk = { ...lookups, pastVersions: async (law) => (law.mst === '가상주차법' ? [{ mst: 'old', name: '가상주차법', effective: '2020-01-01' }] : []), loadVersion: async (v) => (v.mst === 'old' ? OLD : null) };
  const r = await verifyCitations('「가상주차법」 제14조제2항에 따른다.', { home, asOf: '2023-05-01', today: '2026-12-02', keyless: true, lookups: lk });
  assert.equal(r.items[0].status, 'noLoc', '2023년 판에는 제2항이 없었음');
  assert.match(r.items[0].asOfNote, /2020\. 1\. 1\. 시행/);
  const now = await verifyCitations('「가상주차법」 제14조제2항에 따른다.', { home, today: '2026-12-02', keyless: true, lookups: lk });
  assert.equal(now.items[0].status, 'ok', '현행에는 있음');
  const none = await verifyCitations('「가상주차법」 제14조제2항에 따른다.', { home, asOf: '2010-01-01', today: '2026-12-02', keyless: true, lookups: lk });
  assert.match(none.items[0].note, /시행 중이던 판을 찾지 못해 현행/);
  assert.equal(readDay('2025. 3. 1.'), '2025-03-01');
  assert.equal(readDay('20250301'), '2025-03-01');
  assert.equal(readDay('작년'), null);
});

test('숫자 읽기: 금액 단위·쉼표·비율·기간, 날짜는 빼고', () => {
  assert.equal(koNumber('1천만'), 10_000_000);
  assert.equal(koNumber('1억 5천만'), 150_000_000);
  assert.equal(koNumber('10,000,000'), 10_000_000);
  const keys = numbersIn('2026. 1. 1.부터 1천만원 이하, 30일 이내, 100분의 20, 3개월, 5명, 2026년 3월 1일').map((x) => x.key);
  assert.deepEqual(keys, ['원:10000000', '기간:30일', '기간:3개월', '비율:20', '명:5']);
  assert.deepEqual(numbersIn('10,000,000원').map((x) => x.key), numbersIn('1천만원').map((x) => x.key), '적는 법이 달라도 같은 금액');
  assert.deepEqual(numbersIn('20퍼센트').map((x) => x.key), ['비율:20']);
  // 같은 문장에 다른 법령의 같은 번호가 있으면 그 자리는 빼고 본다
  const near = nearLoc('「A법」 제3조(가나다) 및 「B법」 제3조(라마바)에 따라', { jo: 3, joSub: 0, hang: 0, ho: 0 }, 'B법');
  assert.deepEqual(near.map((n) => n.title), ['라마바']);
});

test('응답: 맨 위 요약(인용 N개 중 문제 M개), 문제가 큰 차례, 줄마다 표시·근거·원문 주소', async () => {
  const r = await run('「가상주차법」 제32조제1항제2호에 따른다.\n「없는가짜법」 제3조에 따른다.\n「옛이름진흥법」 제5조에 따른다.\n「저장본없는법」 제2조에 따른다.');
  const out = verifyOut(r, { today: '2026-12-02' });
  assert.equal(Object.keys(out)[0], '요약');
  assert.equal(out.요약, '인용 4개 중 문제 2개(✗ 1, ⚠ 1), 확인 못 함 1개, 맞음 1개');
  assert.deepEqual(out.인용.map((x) => x.표시), ['✗', '⚠', '?', '✓']);
  assert.match(out.한눈에[0], /^✗ 「없는가짜법」 제3조 \(2번째 줄\) — 법령 없음/);
  assert.equal(out.인용[3].원문주소.startsWith('https://www.law.go.kr/'), true);
  assert.ok(out.인용[3].근거);
  for (const k of Object.keys(STATUS)) assert.ok(STATUS[k].mark && STATUS[k].name);
  assert.match(verifyOut({ items: [], counts: Object.fromEntries(Object.keys(STATUS).map((k) => [k, 0])) }, { today: '2026-12-02' }).요약, /찾지 못했습니다/);
});

test('내부 기록 금지: 조례 담당 부서·조회 원본 칸이 응답에 섞이지 않음', async () => {
  const r = await run('「대전광역시 가상 주차장 조례」 제5조제1항에 따른다. 「가상주차법」 제14조제1항에 따른다.');
  const text = JSON.stringify(verifyOut(r, { today: '2026-12-02' }));
  assert.ok(JSON.stringify(ORD).includes('비밀부서ZZ'), '원본에는 부서가 있음');
  for (const bad of ['비밀부서ZZ', 'structure', 'deletedParts', 'lawId', '"mst"', 'department']) assert.ok(!text.includes(bad), `응답에 “${bad}”이(가) 없어야 함`);
});

test('실제 도구 호출(저장본): 「주차장법」 맞는 인용·없는 항, 키 없음 안내, 오류 입력', async () => {
  let seq = 0;
  const call = async (args) => {
    const res = await handle({ jsonrpc: '2.0', id: ++seq, method: 'tools/call', params: { name: 'verify_citations', arguments: args } });
    return { isError: !!res.result.isError, text: res.result.content[0].text };
  };
  const ok = await call({ text: '「주차장법」 제19조제1항에 따라 부설주차장을 설치한다. 주차장법 제14조제9항에 따른다.', jurisdiction: '대전광역시' });
  assert.equal(ok.isError, false);
  const data = JSON.parse(ok.text);
  assert.match(data.요약, /^인용 2개 중 문제 1개/);
  assert.equal(data.인용[0].상태, '조·항·호 없음');
  assert.equal(data.인용[1].상태, '있음');
  assert.match(data.안내, /법제처 키가 없어 저장본만/);
  assert.equal(data.기준_지자체, '대전광역시');
  assert.ok(!/LAW_OC=|OC=[^*]/.test(ok.text));
  assert.equal((await call({ text: '   ' })).isError, true);
  assert.equal((await call({ text: '「주차장법」 제1조', as_of: '어제쯤' })).isError, true);
  const future = JSON.parse((await call({ text: '「주차장법」 제1조에 따른다.', as_of: '2099-01-01' })).text);
  assert.match(future.알림, /현행/);
});

test('한 줄에 인용이 아주 많아도 오래 붙잡지 않고, 자리마다 앞의 가장 가까운 이름으로 가린다', async () => {
  const n = 8000;
  const line = '「A법」 제3조(가나다) 및 「B법」 제3조(라마바), '.repeat(n);
  const t = performance.now();
  const near = nearLoc(line, { jo: 3, joSub: 0, hang: 0, ho: 0 }, 'B법');
  assert.equal(near.length, n);
  assert.ok(near.every((x) => x.title === '라마바'));
  assert.ok(performance.now() - t < 3000, `${Math.round(performance.now() - t)}ms`);
  // 같은 인용이 되풀이되면 한 번만 보고 횟수를 센다
  const r = await run('「가상주차법」 제32조제1항제2호, '.repeat(800));
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].count, 800);
});
