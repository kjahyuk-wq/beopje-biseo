// MCP 서버 1단계(읽기 전용 도구 다섯 개) — 실제 AI·인터넷 호출 없이 저장본(snapshot/)만으로 본다
// LAW_OFFLINE은 api.js를 불러오기 전에 정해야 한다 (node --test는 파일마다 따로 돈다)
process.env.LAW_OFFLINE = '1';
// 이 PC의 별표 저장본(D:)을 보지 않게 — 숫자를 저장된 검진 결과와 맞대므로. 별표 판정은 test/mcp-enact-annex.test.js가 본다
process.env.BYEOLPYO_DIR = '__없는_별표_폴더__';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const { handle, PROTOCOLS } = await import('../src/mcp/server.js');
const { TOOLS, CAUTION, NO_KEY, summaryFrom, detailFrom } = await import('../src/mcp/tools.js');
const { ROOT } = await import('../src/config.js');
const { resolveHome } = await import('../src/home.js');
const { batchResult } = await import('../src/checkup/stats.js');
const { checkupItems, bucketCounts } = await import('../src/report/checkup-items.js');
const { getOrdinance, searchOwnOrdinances } = await import('../src/law/api.js');

let seq = 0;
const rpc = (method, params) => handle({ jsonrpc: '2.0', id: ++seq, method, params });
const call = async (name, args) => {
  const res = await rpc('tools/call', { name, arguments: args });
  assert.ok(res.result, `도구 응답이 있어야 함: ${JSON.stringify(res.error)}`);
  const text = res.result.content[0].text;
  return { text, isError: !!res.result.isError, data: res.result.isError ? null : JSON.parse(text) };
};
const count = (text, word) => text.split(word).length - 1;

test('initialize → tools/list → tools/call 왕복', async () => {
  const init = await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '0' } });
  assert.equal(init.jsonrpc, '2.0');
  assert.equal(init.result.protocolVersion, '2025-03-26', '아는 버전은 그대로 돌려줌');
  assert.equal(init.result.serverInfo.name, 'regulation-agent');
  assert.ok(init.result.capabilities.tools);
  assert.equal((await rpc('initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion, PROTOCOLS[0], '모르는 버전이면 서버의 최신 버전');
  assert.equal(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null, '알림에는 답하지 않음');
  assert.deepEqual((await rpc('ping')).result, {});

  const list = await rpc('tools/list');
  assert.deepEqual(list.result.tools.map((t) => t.name).slice(0, 5), ['checkup_summary', 'ordinance_checkup_detail', 'get_ordinance_text', 'find_delegation_clauses', 'compare_other_regions'], '1단계 다섯 개가 먼저(2단계는 test/mcp-stage2.test.js)');
  for (const t of list.result.tools) {
    assert.match(t.name, /^[a-z]+(_[a-z]+)*$/, '이름은 영어 snake_case');
    assert.match(t.description, /[가-힣]/, '설명은 한국어');
    assert.equal(t.inputSchema.type, 'object');
    assert.ok(t.inputSchema.required.length >= 1);
    assert.equal(t.run, undefined, '내부 함수는 목록에 나가지 않음');
  }
  const r = await call('checkup_summary', { jurisdiction: '대전광역시' });
  assert.equal(r.isError, false);
  assert.equal(r.data.지자체, '대전광역시');
});

test('잘못된 요청: 모르는 요청·모르는 도구·JSON-RPC가 아닌 것', async () => {
  assert.equal((await rpc('resources/list')).error.code, -32601);
  assert.equal((await rpc('tools/call', { name: 'delete_everything', arguments: {} })).error.code, -32602);
  assert.equal((await handle({ id: 1, method: 'ping' })).error.code, -32600);
});

test('checkup_summary: 대전광역시 저장본 — 세 칸·따로 세는 칸·종류별 건수·기준일·급한 것', async () => {
  const { data, text } = await call('checkup_summary', { jurisdiction: '대전광역시', top: 5 });
  // 숫자는 보고서와 같은 함수(checkupItems·bucketCounts)에서 나온 것과 같아야 한다
  const c = bucketCounts(checkupItems(batchResult('대전광역시')));
  assert.equal(data.세_칸['고쳐야 할 것'].건수, c[1].n);
  assert.equal(data.세_칸['확인이 필요한 것'].건수, c[2].n);
  assert.equal(data.세_칸['참고'].건수, c[3].n);
  assert.equal(data.세_칸.합계, c.total);
  assert.equal(data['자동 판정이 어려운 것'].건수, c.fold.n);
  assert.match(data['자동 판정이 어려운 것'].셈, /따로/);
  assert.ok(c[1].n > 0, '대전 저장본에는 고쳐야 할 것이 있음');
  // 종류별 건수의 합 = 세 칸 합 + 따로 세는 칸
  const sum = data.종류별_건수.reduce((n, k) => n + k['고쳐야 할 것'] + k['확인이 필요한 것'] + k['참고'] + k['자동 판정이 어려운 것'], 0);
  assert.equal(sum, c.total + c.fold.n, '놓침 없음');
  assert.ok(data.종류별_건수.some((k) => k.종류 === '법령 인용 오류'));
  assert.match(data.자료_기준일.검진일, /^\d{4}\. \d{1,2}\. \d{1,2}\.$/);
  assert.ok(data.자료_기준일.법제처_자료);
  assert.equal(data.급한_것.length, 5);
  for (const x of data.급한_것) {
    assert.equal(x.칸, '고쳐야 할 것', '급한 것은 고쳐야 할 것부터');
    assert.equal(x.등급, '고쳐야 함');
    assert.ok(x.문제 && x.이렇게_하세요);
    assert.match(x.원문주소, /^https:\/\/www\.law\.go\.kr\//);
  }
  assert.match(data.더_있음, /가운데 5건/);
  assert.equal(count(text, CAUTION), 1, '주의 문구는 한 번만');
  assert.match(CAUTION, /자동 점검 결과.*법률 자문이 아닙니다/);
  assert.equal(data.안내, undefined, '저장본만 읽는 도구라 법제처 키 안내가 없음');
});

test('checkup_summary: 줄임말·옛 이름 — 대전 서구, 대전시, 전라남도(통합특별시 안내)', async () => {
  assert.equal((await call('checkup_summary', { jurisdiction: '대전 서구', top: 1 })).data.지자체, '대전광역시 서구');
  const d = (await call('checkup_summary', { jurisdiction: '대전시', top: 1 })).data;
  assert.equal(d.지자체, '대전광역시');
  assert.match(d.이름_읽은_방법, /대전시.*대전광역시/);
  const j = (await call('checkup_summary', { jurisdiction: '전라남도', top: 1 })).data;
  assert.equal(j.지자체, '전남광주통합특별시');
  assert.match(j.이름_읽은_방법, /전라남도.*전남광주통합특별시/);
});

test('checkup_summary: 너무 크지 않게 — 급한 것은 많아야 30건', async () => {
  const { data, text } = await call('checkup_summary', { jurisdiction: '대전광역시', top: 999 });
  assert.equal(data.급한_것.length, 30);
  assert.ok(text.length < 40_000, `응답 ${text.length}자`);
});

test('없는 지자체 이름: 오류로 알리고 예시·가까운 곳을 보여 줌', async () => {
  const a = await call('checkup_summary', { jurisdiction: '아틀란티스' });
  assert.equal(a.isError, true);
  assert.match(a.text, /시·도를 알 수 없습니다/);
  assert.match(a.text, /대전 서구/);
  const b = await call('checkup_summary', { jurisdiction: '대전 없는구' });
  assert.equal(b.isError, true);
  assert.match(b.text, /검진 결과가 저장본에 없습니다/);
  assert.match(b.text, /대전광역시 서구/, '같은 시·도에서 결과가 있는 곳');
  const c = await call('checkup_summary', {});
  assert.equal(c.isError, true, '빈 이름을 대전으로 돌리지 않음');
  assert.match(c.text, /지자체 이름을 적어 주세요/);
  assert.equal((await call('ordinance_checkup_detail', { jurisdiction: '없는도', ordinance: '건축 조례' })).isError, true);
  assert.equal((await call('get_ordinance_text', { jurisdiction: '없는도', ordinance: '건축 조례' })).isError, true);
});

test('ordinance_checkup_detail: 대전광역시 건축 조례 — 근거·이렇게 하세요·원문 주소, 같은 칸·등급 말', async () => {
  const { data, text } = await call('ordinance_checkup_detail', { jurisdiction: '대전광역시', ordinance: '대전광역시 건축 조례' });
  assert.deepEqual(data.자치법규, ['대전광역시 건축 조례']);
  assert.ok(data.항목.length >= 1);
  const x = data.항목[0];
  assert.match(x.조문, /^제\d+조/);
  assert.ok(['고쳐야 할 것', '확인이 필요한 것', '참고', '자동 판정이 어려운 것'].includes(x.칸));
  assert.ok(['고쳐야 함', '확인 필요', '참고', '자동 판정 어려움'].includes(x.등급));
  assert.ok(x.근거.some((b) => /「.+」/.test(b.내용)), '근거 조문');
  assert.ok(x.이렇게_하세요.length > 5);
  assert.match(x.원문주소, /ordinSeq=\d+/);
  assert.equal(count(text, CAUTION), 1);
  // 그 조례의 건수 = 검진 항목에서 센 것
  const mine = checkupItems(batchResult('대전광역시')).filter((i) => i.group.name === '대전광역시 건축 조례');
  assert.equal(Object.values(data.칸별_건수).reduce((a, b) => a + b, 0), mine.reduce((n, i) => n + i.n, 0));
});

test('ordinance_checkup_detail: 여러 건이면 후보, 없는 이름이면 없다고', async () => {
  const many = (await call('ordinance_checkup_detail', { jurisdiction: '대전광역시', ordinance: '조례' })).data;
  assert.match(many.결과, /이름을 더 적어/);
  assert.ok(many.후보.length > 3 && many.후보.length <= 30);
  assert.equal(many.항목, undefined);
  const none = (await call('ordinance_checkup_detail', { jurisdiction: '대전광역시', ordinance: '화성 이주 지원 조례' })).data;
  assert.match(none.결과, /항목이 없습니다/);
  assert.equal((await call('ordinance_checkup_detail', { jurisdiction: '대전광역시' })).isError, true);
});

test('get_ordinance_text: 저장본의 대전 조례 원문 — 조문·별표 목록·원문 주소, 키 없음 안내', async () => {
  const { data } = await call('get_ordinance_text', { jurisdiction: '대전광역시', ordinance: '인재개발원' });
  assert.match(data.자치법규, /인재개발원/);
  assert.ok(data.조문.length >= 5);
  assert.equal(data.조문[0].조, '제1조');
  assert.match(data.조문[0].글, /목적/);
  assert.ok(Array.isArray(data.별표_목록));
  assert.match(data.원문주소, /^https:\/\/www\.law\.go\.kr\//);
  assert.ok(data.안내.includes(NO_KEY), '법제처 키가 없어 저장본만 봤다고 알림');
  // 조만 골라 받기, 글자 수로 자르기
  const one = (await call('get_ordinance_text', { jurisdiction: '대전광역시', ordinance: '인재개발원', articles: ['제2조'] })).data;
  assert.deepEqual(one.조문.map((a) => a.조), ['제2조']);
  const cut = (await call('get_ordinance_text', { jurisdiction: '대전광역시', ordinance: '인재개발원', max_chars: 500 })).data;
  assert.ok(cut.조문.length < cut.조문수);
  assert.match(cut.더_있음, /articles/);
});

test('get_ordinance_text: 저장본에 없는 곳은 키 없음 안내와 함께 못 가져왔다고', async () => {
  const { data, isError } = await call('get_ordinance_text', { jurisdiction: '제주특별자치도', ordinance: '세상에 없는 이름 조례' });
  assert.equal(isError, false);
  assert.ok(data.결과);
  assert.equal(data.조문, undefined);
  assert.ok(data.안내.includes(NO_KEY));
});

test('find_delegation_clauses: 평생교육법 — “조례로 정한다” 조항, 키 없음 안내', async () => {
  const { data } = await call('find_delegation_clauses', { law: '평생교육법' });
  assert.equal(data.법령, '평생교육법');
  assert.ok(data.위임_조항수 >= 3);
  assert.ok(data.위임_조항.every((x) => /^제\d+조/.test(x.조문) && x.글));
  assert.ok(data.위임_조항.some((x) => /조례로\s*정/.test(x.글)));
  assert.match(data.원문주소, /^https:\/\/www\.law\.go\.kr\//);
  assert.ok(data.안내.includes(NO_KEY));
  assert.match(data.주의, /법률 자문이 아닙니다/);
  // 낱말로 거르기, 건수로 자르기
  const few = (await call('find_delegation_clauses', { law: '「평생교육법」', keyword: '협의회', max_items: 1 })).data;
  assert.equal(few.위임_조항.length, 1);
  assert.ok(few.위임_조항수 >= 2 && few.위임_조항수 < data.위임_조항수);
  assert.match(few.더_있음, /더 있습니다/);
  assert.equal((await call('find_delegation_clauses', {})).isError, true);
});

test('compare_other_regions: 다른 시·도의 비슷한 조례와 원문 주소, 키 없음 안내', async () => {
  const { data } = await call('compare_other_regions', { topic: '경계선지능인 평생교육 지원 조례', jurisdiction: '대전광역시', max_items: 3 });
  assert.equal(data.기준_지자체, '대전광역시');
  assert.ok(data.다른_지자체_조례.length >= 1 && data.다른_지자체_조례.length <= 3);
  for (const s of data.다른_지자체_조례) {
    assert.doesNotMatch(s.자치법규, /^대전광역시/, '우리 지자체 것은 뺌');
    assert.match(s.원문주소, /ordinSeq=\d+/);
    assert.ok(s.조문_목차.length >= 1);
    assert.equal(s.text, undefined, '조문 글 전체는 싣지 않음');
  }
  assert.ok(data.안내.includes(NO_KEY));
  const dflt = (await call('compare_other_regions', { topic: '경계선지능인 평생교육 지원 조례', max_items: 1 })).data;
  assert.match(dflt.기준_지자체, /기본값/);
});

// 내부 기록: 의견·해제 기록, 담당 부서, 작업 기록, .env 값, 담당자 정보가 응답에 섞이지 않는다
const SECRET_DEPT = '비밀부서과ZZ';
const fakeResult = () => {
  const ord = { mst: '999', name: '시험시 시험 조례', kind: '조례', link: 'https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=999', department: SECRET_DEPT };
  return {
    home: { org: '대전광역시', level: 'sido' }, date: '2026-12-01', ordinances: 1, citations: 1, summary: { high: 1, medium: 0 },
    issues: [{ type: 'renamed', law: '옛법', current: '새법', where: '제1조', context: '「옛법」에 따라', ordinance: ord, article: { label: '제2조', title: '정의' } }],
    gaps: [{ law: '시험법', label: '제3조', title: '위임', sentence: '조례로 정한다.', link: 'https://www.law.go.kr/법령/시험법', citingDepts: [SECRET_DEPT], citingOrdinances: [ord] }],
    opinions: [{ text: '비밀의견ZZ', who: SECRET_DEPT }], author: { name: '비밀담당자ZZ', phone: '042-000-0000' }, jobId: 'deadbeef',
  };
};

test('내부 기록 금지: 꾸민 검진 결과의 담당 부서·의견·담당자·작업 번호가 응답에 없음', () => {
  const home = resolveHome('대전광역시');
  const r = fakeResult();
  // 꾸민 결과가 실제로 부서 정보를 품고 항목까지 가는지 먼저 확인 (그래야 아래 검사가 뜻이 있다)
  assert.ok(JSON.stringify(checkupItems(r)).includes(SECRET_DEPT), '항목 원본에는 담당 부서가 있음');
  const texts = [JSON.stringify(summaryFrom(home, r, { top: 30 })), JSON.stringify(detailFrom(home, r, { ordinance: '시험시' })), JSON.stringify(detailFrom(home, r, { ordinance: '시험법' }))];
  assert.match(texts[1], /시험시 시험 조례/, '항목은 나옴');
  assert.match(texts[2], /시험법/, '위임 공백 항목도 나옴');
  for (const t of texts) {
    for (const bad of [SECRET_DEPT, '비밀의견ZZ', '비밀담당자ZZ', '042-000-0000', 'deadbeef']) assert.ok(!t.includes(bad), `응답에 “${bad}”이(가) 없어야 함`);
    assert.doesNotMatch(t, /담당\s*부서\s*:/);
  }
});

test('내부 기록 금지: 실제 도구 응답 — 부서·의견·작업 기록·설정 칸이 없고, 조례 원문의 담당 부서도 싣지 않음', async () => {
  const home = resolveHome('대전광역시');
  const pick = (await searchOwnOrdinances('인재개발원', home))[0];
  const dept = (await getOrdinance(pick.mst)).department;
  const texts = [];
  for (const org of ['대전광역시', '대전광역시 서구', '경기도']) {
    texts.push((await call('checkup_summary', { jurisdiction: org, top: 30 })).text);
  }
  texts.push((await call('ordinance_checkup_detail', { jurisdiction: '대전광역시', ordinance: '기업유치', max_items: 100 })).text);
  texts.push((await call('ordinance_checkup_detail', { jurisdiction: '대전광역시', ordinance: '법', max_items: 100 })).text);
  texts.push((await call('get_ordinance_text', { jurisdiction: '대전광역시', ordinance: '인재개발원' })).text);
  texts.push((await call('find_delegation_clauses', { law: '평생교육법' })).text);
  texts.push((await call('compare_other_regions', { topic: '경계선지능인 평생교육 지원 조례' })).text);
  // 담당자 정보 파일이 있는 PC에서는 그 값(이름·전화 등)이 응답에 없는지도 본다 — 기관 이름은 뺀다
  const author = path.join(ROOT, 'author.json');
  let mine = [];
  try { mine = Object.values(JSON.parse(fs.readFileSync(author, 'utf8'))).filter((v) => typeof v === 'string' && v.length >= 5 && !/[시도군구]$/.test(v)); } catch { /* 파일 없음 */ }
  for (const t of texts) {
    assert.doesNotMatch(t, /담당\s*부서\s*:|"(?:dept|depts|department|담당부서|opinions?|의견|해제|released|author|작성자|who|jobId|id|newIds)"\s*:/);
    assert.doesNotMatch(t, /\/jobs\/|out[\\/]stats|events\.jsonl|author\.json|\.env\b|OC=/);
    if (dept) assert.ok(!t.includes(`"${dept}"`), '조례 담당 부서를 칸으로 싣지 않음');
    for (const v of mine) assert.ok(!t.includes(v), '담당자 정보(author.json)의 값이 없어야 함');
  }
});

// 실제로 서버를 띄워 표준 입출력으로 주고받는다
function runServer(input, { env = {}, preload = null } = {}) {
  return new Promise((resolve, reject) => {
    const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-test-'));
    const args = [...(preload ? ['--import', pathToFileURL(preload).href] : []), path.join(ROOT, 'src', 'mcp', 'server.js')];
    const p = spawn(process.execPath, args, { cwd: os.tmpdir(), env: { ...process.env, LAW_CACHE_DIR: cache, ELIS: '0', ...env } });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('error', reject);
    p.on('close', (code) => { fs.rmSync(cache, { recursive: true, force: true }); resolve({ code, out, err }); });
    p.stdin.end(input);
  });
}
const lines = (list) => list.map((l) => JSON.stringify(l)).join('\n') + '\n';

test('표준 입출력 서버: 왕복, 표준 출력은 JSON-RPC만, 인증키는 어디에도 찍히지 않음', async () => {
  // 인터넷은 막는다(fetch가 실패하게) — 키는 있는데 법제처에 닿지 못하는 PC와 같다
  const KEY = 'SECRETKEY-do-not-print-1234';
  const { code, out, err } = await runServer(lines([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'checkup_summary', arguments: { jurisdiction: '대전광역시', top: 2 } } },
    // 법제처에 닿지 못함 → 저장본으로 답하고 그 사실을 알림
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'find_delegation_clauses', arguments: { law: '평생교육법', max_items: 2 } } },
    // 저장본에도 없는 조회 → 오류 글에 인증키가 든 주소가 들어오지만 가려서 내보냄
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'get_ordinance_text', arguments: { jurisdiction: '제주특별자치도', ordinance: '세상에 없는 이름 조례' } } },
  ]), { env: { LAW_OFFLINE: '', LAW_OC: KEY }, preload: path.join(ROOT, 'test', 'fixtures', 'mcp-no-network.mjs') });
  assert.equal(code, 0);
  const msgs = out.trim().split('\n').map((l) => JSON.parse(l)); // 한 줄이라도 JSON이 아니면 여기서 실패
  assert.deepEqual(msgs.map((m) => m.id), [1, 2, 3, 4, 5], '알림에는 답이 없고 차례대로');
  assert.equal(msgs[0].result.protocolVersion, '2025-06-18');
  assert.equal(msgs[1].result.tools.length, TOOLS.length);
  assert.equal(JSON.parse(msgs[2].result.content[0].text).지자체, '대전광역시');
  const d = JSON.parse(msgs[3].result.content[0].text);
  assert.ok(d.위임_조항.length >= 1);
  assert.match(d.안내, /지난 조회 저장본/);
  const g = JSON.parse(msgs[4].result.content[0].text);
  assert.match(g.결과, /가져오지 못했습니다/);
  assert.match(g.결과, /OC=\*\*\*/, '주소 속 인증키는 가림');
  assert.ok(!out.includes(KEY) && !err.includes(KEY), '인증키가 응답·로그에 없어야 함');
});

test('표준 입출력 서버: 키 없이도 저장본 도구가 동작하고, JSON이 아닌 줄은 오류로 답함', async () => {
  const { code, out } = await runServer('이건 JSON이 아님\n' + lines([
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ordinance_checkup_detail', arguments: { jurisdiction: '대전시', ordinance: '대전광역시 건축 조례' } } },
  ]), { env: { LAW_OFFLINE: '1', LAW_OC: '' } });
  assert.equal(code, 0);
  const msgs = out.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(msgs[0].error.code, -32700);
  assert.deepEqual(JSON.parse(msgs[1].result.content[0].text).자치법규, ['대전광역시 건축 조례']);
});
