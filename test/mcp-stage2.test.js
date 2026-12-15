// MCP 서버 2단계(조례안 점검 시작·조회, 개정문·대비표, 한글 파일) — 실제 AI·인터넷 호출 없이 저장본(snapshot/)만으로 본다
// LAW_OFFLINE은 api.js를 불러오기 전에 정해야 한다 (node --test는 파일마다 따로 돈다)
process.env.LAW_OFFLINE = '1';
// 한글 파일 폴더는 시험마다 따로 — 다른 MCP 시험과 out/mcp를 함께 쓰면 한꺼번에 돌릴 때 부딪친다
process.env.MCP_OUT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-stage2-'));
process.env.BYEOLPYO_DIR = '__없는_별표_폴더__';
// 서버 AI를 부를 수 있는 설정을 일부러 넣어 둔다 — 도구가 AI 경로로 가면 아래 fetch 가짜에 걸린다
process.env.ANTHROPIC_API_KEY = 'sk-ant-test-should-not-be-used';
process.env.LLM_PROVIDER = 'openai';
process.env.LLM_BASE_URL = 'http://ai.invalid/v1';
process.env.LLM_API_KEY = 'test-should-not-be-used';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

// 인터넷(AI 포함)은 모두 막고 누가 불렀는지 적는다
const fetched = [];
globalThis.fetch = async (url) => { fetched.push(String(url)); throw new Error('시험: 인터넷 호출 금지'); };

const { handle } = await import('../src/mcp/server.js');
const { TOOLS } = await import('../src/mcp/tools.js');
const { OUT_DIR, saveNew, editsOf, ordinanceFromText, kstStamp } = await import('../src/mcp/amend.js');
const { readDraftText, draftCheckOut } = await import('../src/mcp/draft-check.js');
const { startJob, getJob, waitJob, clearJobs, MAX_RUNNING } = await import('../src/mcp/jobs.js');
const { ROOT } = await import('../src/config.js');
const { resolveHome } = await import('../src/home.js');
const { getOrdinance } = await import('../src/law/api.js');
const { extractBlocks } = await import('../src/extract/index.js');

let seq = 0;
const rpc = (method, params) => handle({ jsonrpc: '2.0', id: ++seq, method, params });
const call = async (name, args) => {
  const res = await rpc('tools/call', { name, arguments: args });
  assert.ok(res.result, `도구 응답이 있어야 함: ${JSON.stringify(res.error)}`);
  const text = res.result.content[0].text;
  return { text, isError: !!res.result.isError, data: res.result.isError ? null : JSON.parse(text) };
};

const ORD = '대전광역시인재개발원 시설사용료 징수조례';
const EX = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', 'edits.json'), 'utf8'));
const AMEND = { jurisdiction: '대전광역시', ordinance: ORD, edits: EX.edits, reason: EX.reason, main_points: EX.main_points };
// 부서가 쓴 조례안처럼 고칠 곳을 넣어 둔 예시(examples/초안검사_지역돌봄통합지원조례안.hwpx)의 글
const DRAFT_TEXT = extractBlocks(path.join(ROOT, 'examples', '초안검사_지역돌봄통합지원조례안.hwpx')).blocks
  .flatMap((b) => (b.type === 'para' ? [b.text] : (b.rows ?? []).flat().flat())).join('\n');
const RAW = `대전광역시 시험 지원 조례
제1조(목적) 이 조례는 시험을 지원함을 목적으로 한다.
제2조(지원 대상) 지원 대상은 다음 각 호와 같다.
1. 청년
2. 그 밖에 시장이 필요하다고 인정하는 사람
제3조(시행규칙) 이 조례의 시행에 필요한 사항은 규칙으로 정한다.
부칙
이 조례는 공포한 날부터 시행한다.`;

// 이 시험이 out/mcp에 만든 파일은 끝나면 지운다(원래 있던 파일은 그대로)
const before = new Set(fs.existsSync(OUT_DIR) ? fs.readdirSync(OUT_DIR) : []);
after(() => {
  if (!fs.existsSync(OUT_DIR)) return;
  for (const f of fs.readdirSync(OUT_DIR)) if (!before.has(f)) fs.rmSync(path.join(OUT_DIR, f), { recursive: true, force: true });
});

test('tools/list: 2단계 도구, 파일을 만드는 도구(일부개정·제정·붙임 서류)만 readOnlyHint false', async () => {
  const list = (await rpc('tools/list')).result.tools;
  const names = list.map((t) => t.name);
  for (const n of ['start_draft_check', 'get_draft_check_result', 'make_amendment_text', 'write_amendment_hwpx', 'write_enactment_hwpx']) assert.ok(names.includes(n), n);
  for (const t of list) {
    assert.equal(t.run, undefined);
    assert.match(t.description, /[가-힣]/);
    if (['write_amendment_hwpx', 'write_enactment_hwpx', 'write_cost_docs_hwpx'].includes(t.name)) {
      assert.equal(t.annotations.readOnlyHint, false);
      assert.equal(t.annotations.destructiveHint, false);
      assert.match(t.description, /파일을 만듭니다/);
    } else assert.equal(t.annotations.readOnlyHint, true, t.name);
  }
  // 수정 목록의 형식 예시가 설명에 있다
  const edits = list.find((t) => t.name === 'make_amendment_text').inputSchema.properties.edits;
  assert.match(edits.description, /"type":"replace","target":"제8조제3호"/);
  assert.match(edits.description, /그 밖에/);
});

test('make_amendment_text: 대전 예시 조례 — 개정문·대비표·자체 대조·별표', async () => {
  const r = await call('make_amendment_text', AMEND);
  assert.equal(r.isError, false, r.text);
  const d = r.data;
  assert.equal(d.자치법규, ORD);
  assert.equal(d.안_제목, `${ORD} 일부개정조례안`);
  assert.match(d.개정문, /^대전광역시인재개발원 시설사용료 징수조례 일부를 다음과 같이 개정한다\./);
  assert.match(d.개정문, /제8조제3호 중 “50퍼센트”를 “70퍼센트”로 하고, 같은 조에 제5호를 다음과 같이 신설한다\./);
  assert.match(d.개정문, /별표 1의 생활관란 중 “10,000원”을 “12,000원”으로 한다\./);
  assert.deepEqual(d.부칙, ['이 조례는 공포한 날부터 시행한다.']);
  assert.ok(d.신구조문대비표.some((x) => x.현행 === '  <신  설>' && /5\. 대전광역시가 출자·출연한 기관/.test(x.개정안)));
  assert.match(d.대비표_글, /^\| 현행 \| 개정안 \|\n\|---\|---\|/);
  assert.equal(d.자체_대조, '자체 대조 2/2 일치');
  assert.equal(d.별표_반영, '1/1 반영');
  assert.equal(d.현행_원문, '저장본');
  assert.match(d.안내, /법제처 키가 없어 저장본만 봤습니다/);
});

test('make_amendment_text: 원문으로 — “그 밖에” 호 뒤 신설은 거부, 가지번호는 받음', async () => {
  for (const target of ['제2조제3호', '제2조제2호의2']) {
    const d = (await call('make_amendment_text', { jurisdiction: '대전광역시', ordinance_text: RAW, edits: [{ type: 'insert', target, text: '신혼부부' }] })).data;
    assert.equal(d.개정문, undefined, target);
    assert.match(d.거부된_지시[0].까닭, /“그 밖에 …”\) 뒤에는 넣지 않습니다/);
  }
  const ok = (await call('make_amendment_text', { jurisdiction: '대전광역시', ordinance_text: RAW, edits: [{ type: 'insert', target: '제2조제1호의2', text: '신혼부부' }] })).data;
  assert.equal(ok.현행_원문, '넣은 원문');
  assert.match(ok.개정문, /제2조에 제1호의2를 다음과 같이 신설한다\.\n  1의2\. 신혼부부/);
  assert.equal(ok.자체_대조, '자체 대조 1/1 일치');
  // 번호를 밀어내는 신설·없는 문구는 거부하고 나머지로 만든다
  const mixed = (await call('make_amendment_text', { ...AMEND, edits: [...EX.edits.slice(0, 1), { type: 'insert', target: '제8조제2호', text: '밀기' }, { type: 'replace', target: '제8조제1호', find: '없는글자', replace: '새' }] })).data;
  assert.equal(mixed.거부된_지시.length, 2);
  assert.match(mixed.개정문, /70퍼센트/);
  assert.ok(mixed.검토할_것.some((w) => /거부되어 빠졌습니다/.test(w)));
});

test('입력 오류는 isError로 알림 — 빈 수정 목록, 없는 조례, 형식 틀림', async () => {
  assert.equal((await call('make_amendment_text', { jurisdiction: '대전광역시', ordinance: ORD, edits: [] })).isError, true);
  assert.equal((await call('make_amendment_text', { jurisdiction: '대전광역시', ordinance: ORD, edits: [{ target: '제1조' }] })).isError, true);
  const none = await call('make_amendment_text', { jurisdiction: '대전광역시', ordinance: '세상에 없는 이름 조례', edits: EX.edits });
  assert.equal(none.isError, true);
  assert.match(none.text, /찾지 못했습니다/);
  assert.equal((await call('make_amendment_text', { ordinance: ORD, edits: EX.edits })).isError, true, '지자체 이름은 꼭');
  assert.throws(() => editsOf([{ type: 'replace', target: '제1조' }, 'x']), /객체가 아닙니다/);
  assert.equal(ordinanceFromText(RAW, '', resolveHome('대전광역시')).articles.length, 3);
});

test('조례안 점검: 시작 → 결과 조회 — 예시 초안의 고칠 곳이 보고서와 같은 칸으로', async () => {
  const s = await call('start_draft_check', { jurisdiction: '대전광역시', text: DRAFT_TEXT });
  assert.equal(s.isError, false, s.text);
  assert.match(s.data.작업_번호, /^mcp-[0-9a-f]{12}$/);
  assert.equal(s.data.조례안, '대전광역시 지역 돌봄 통합지원에 관한 조례');
  assert.equal(s.data.조수, 12);
  let d;
  for (let i = 0; i < 20; i++) { d = (await call('get_draft_check_result', { job_id: s.data.작업_번호, wait_seconds: 10 })).data; if (d.상태 !== '진행 중') break; }
  assert.equal(d.상태, '끝');
  assert.deepEqual(Object.keys(d.세_칸), ['고쳐야 할 것', '확인이 필요한 것', '참고']);
  assert.ok(d['자동 판정이 어려운 것'].건수 >= 1);
  const got = (re) => d.항목.find((x) => re.test(`${x.조문} ${x.문제}`));
  // 예시에 넣어 둔 고칠 곳 7개(examples/README.md)
  assert.equal(got(/제4조.*항 번호/).칸, '고쳐야 할 것');
  assert.equal(got(/제7조.*제15조/).칸, '고쳐야 할 것');
  assert.equal(got(/제11조.*과태료/).칸, '고쳐야 할 것');
  assert.equal(got(/제10조.*민간위탁/).칸, '고쳐야 할 것');
  assert.equal(got(/제9조.*제45조/).칸, '확인이 필요한 것');
  assert.equal(got(/제2조.*정의/).칸, '확인이 필요한 것');
  assert.equal(got(/제8조.*주민 등에게 의무/).칸, '자동 판정이 어려운 것', '주민 의무는 정확도가 낮은 종류');
  assert.equal(d.자가진단.find((x) => x.번호 === '6').판정, '고칠 것');
  assert.equal(d.자가진단.find((x) => x.번호 === '5').판정, '담당자 확인');
  assert.ok(d.상위법_위임_조항.some((x) => x.조문 === '제20조'));
  // 한 번 더 불러도 같은 결과(결과는 한 시간 둔다)
  assert.equal((await call('get_draft_check_result', { job_id: s.data.작업_번호, wait_seconds: 0 })).data.상태, '끝');
});

test('조례안 점검: 본문을 못 읽으면 바로 알리고, 모르는 작업 번호는 오류, 한 줄 글·제명 인자도 받음', async () => {
  const bad = await call('start_draft_check', { jurisdiction: '대전광역시', text: '그냥 글입니다.' });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /제1조/);
  assert.equal((await call('get_draft_check_result', { job_id: 'mcp-000000000000' })).isError, true);
  const one = readDraftText('제1조(목적) 이 조례는 시험을 지원한다. 제2조(정의) 이 조례에서 “청년”이란 19세 이상 39세 이하인 사람을 말한다. 부칙 이 조례는 공포한 날부터 시행한다.', '대전광역시 시험 지원 조례');
  assert.equal(one.title, '대전광역시 시험 지원 조례');
  assert.equal(one.articles.length, 2);
  assert.deepEqual(one.addenda, ['이 조례는 공포한 날부터 시행한다.']);
});

test('작업 기록: 진행 중 → 끝, 동시에 돌리는 수 제한, 실패는 실패로', async () => {
  clearJobs();
  let release;
  const gate = new Promise((r) => { release = r; });
  const jobs = [];
  for (let i = 0; i < MAX_RUNNING; i++) jobs.push(startJob('draft_check', async (update) => { update({ stage: '모으기', pct: 40 }); await gate; return { ok: i }; }));
  assert.equal(startJob('draft_check', async () => 1), null, '한꺼번에 돌릴 수 있는 수를 넘으면 받지 않음');
  await new Promise((r) => setImmediate(r));
  const j = getJob(jobs[0].id);
  assert.equal(j.status, 'running');
  assert.equal(j.stage, '모으기');
  assert.equal(j.pct, 40);
  const running = (await call('get_draft_check_result', { job_id: j.id, wait_seconds: 0 })).data;
  assert.equal(running.상태, '진행 중');
  assert.equal(running.진행률, '40%');
  release();
  await waitJob(j, 2000);
  assert.equal(j.status, 'done');
  assert.deepEqual((await call('get_draft_check_result', { job_id: j.id })).data.ok, 0);
  const f = startJob('draft_check', async () => { throw new Error('일부러 실패 https://www.law.go.kr/DRF/x?OC=SECRETKEY&type=JSON'); });
  await waitJob(f, 2000);
  const failed = (await call('get_draft_check_result', { job_id: f.id })).data;
  assert.equal(failed.상태, '실패');
  assert.ok(!failed.까닭.includes('SECRETKEY'), '인증키는 가림');
  clearJobs();
});

test('write_amendment_hwpx: out/mcp에만 쓰고, 이름은 날짜·시각·조례 이름, 덮어쓰지 않음, 내용 확인', async () => {
  // 이 호출이 쓰는 모든 파일 경로를 적는다
  const written = [];
  const spy = (obj, name) => { const orig = obj[name]; obj[name] = function (p, ...rest) { written.push([name, String(p), name === 'copyFileSync' ? String(rest[0]) : null]); return orig.call(this, p, ...rest); }; return () => { obj[name] = orig; }; };
  const undo = ['writeFileSync', 'copyFileSync', 'mkdirSync', 'mkdtempSync', 'renameSync', 'appendFileSync'].map((n) => spy(fs, n));
  let d1, d2;
  try {
    d1 = (await call('write_amendment_hwpx', { ...AMEND, author: { dept: '시험운영과' }, notice_date: '2026-12-07' })).data;
    d2 = (await call('write_amendment_hwpx', { ...AMEND })).data;
  } finally { undo.forEach((u) => u()); }
  const inOut = (p) => { const rel = path.relative(OUT_DIR, path.resolve(p)); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); };
  for (const [fn, p, dst] of written) {
    if (fn === 'copyFileSync') { assert.ok(inOut(dst), `복사 대상이 out/mcp 안: ${dst}`); continue; }
    assert.ok(inOut(p) || path.resolve(p) === path.resolve(ROOT, 'out'), `${fn}: out/mcp 밖에 씀 ${p}`);
  }
  assert.ok(written.some(([fn]) => fn === 'copyFileSync'));
  assert.ok(!fs.readdirSync(OUT_DIR).some((f) => f.startsWith('.work-')), '작업 폴더는 지움');
  const files = [...d1.만든_파일, ...d2.만든_파일].map((f) => f.경로);
  assert.equal(new Set(files).size, 4, '두 번 불러도 서로 다른 파일 네 개');
  for (const f of files) {
    assert.ok(inOut(f) && fs.existsSync(f), f);
    assert.match(path.basename(f), /^\d{8}-\d{6}_대전광역시인재개발원_시설사용료_징수조례_(일부개정조례안|입법예고)(_\d+)?\.hwpx$/);
  }
  // 압축을 풀어(한글 문서 읽기) 내용 확인
  const text = (f) => extractBlocks(f).blocks.flatMap((b) => (b.type === 'para' ? [b.text] : (b.rows ?? []).flat(3))).join('\n');
  const bill = text(d1.만든_파일[0].경로), notice = text(d1.만든_파일[1].경로);
  assert.match(bill, /제8조제3호 중 “50퍼센트”를 “70퍼센트”로 하고/);
  assert.match(bill, /12,000원/);
  assert.match(bill, /현\s*행/);
  assert.match(notice, /입법예고/);
  assert.match(notice, /시험운영과/, '넣은 부서를 씀');
  assert.match(notice, /2026년 12월 7일/);
  assert.ok(!text(d2.만든_파일[1].경로).includes('시험운영과'));
  assert.match(text(d2.만든_파일[1].경로), /○○과/, '부서를 안 넣으면 빈칸');
  assert.match(d1.만든_파일[1].종류, /대전광역시 본청 서식/);
});

test('덮어쓰기 없음: 같은 이름이 있으면 번호를 붙이고 원래 파일은 그대로', () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const src = fs.mkdtempSync(path.join(OUT_DIR, '.work-'));
  try {
    const a = path.join(src, 'a.hwpx'); fs.writeFileSync(a, 'A');
    const b = path.join(src, 'b.hwpx'); fs.writeFileSync(b, 'B');
    const name = `${kstStamp()}_시험_덮어쓰기.hwpx`;
    const p1 = saveNew(a, OUT_DIR, name), p2 = saveNew(b, OUT_DIR, name);
    assert.notEqual(p1, p2);
    assert.match(p2, /_2\.hwpx$/);
    assert.equal(fs.readFileSync(p1, 'utf8'), 'A');
    assert.equal(fs.readFileSync(p2, 'utf8'), 'B');
    assert.throws(() => saveNew(a, OUT_DIR, '../밖.hwpx'), /밖/);
  } finally { fs.rmSync(src, { recursive: true, force: true }); }
});

test('author.json을 읽지 않고, 서버 AI·인터넷을 부르지 않음', async () => {
  const touched = [];
  const names = ['readFileSync', 'existsSync', 'statSync', 'openSync', 'accessSync'];
  const orig = Object.fromEntries(names.map((n) => [n, fs[n]]));
  for (const n of names) fs[n] = function (p, ...rest) { const s = String(p); if (/author\.json$|llm-replay|[\\/]\.cache[\\/]llm|[\\/]\.env$/.test(s)) touched.push(`${n} ${s}`); return orig[n].call(this, p, ...rest); };
  // 시험 표시를 잠시 빼서, 설정 파일을 읽는 길이 열려 있어도 도구가 그 길로 가지 않는지 본다
  const ctx = process.env.NODE_TEST_CONTEXT;
  delete process.env.NODE_TEST_CONTEXT;
  fetched.length = 0;
  try {
    await call('make_amendment_text', AMEND);
    await call('write_amendment_hwpx', { ...AMEND });
    const s = (await call('start_draft_check', { jurisdiction: '대전광역시', text: DRAFT_TEXT })).data;
    let d;
    for (let i = 0; i < 20; i++) { d = (await call('get_draft_check_result', { job_id: s.작업_번호, wait_seconds: 10 })).data; if (d.상태 !== '진행 중') break; }
    assert.equal(d.상태, '끝');
  } finally {
    for (const n of names) fs[n] = orig[n];
    if (ctx !== undefined) process.env.NODE_TEST_CONTEXT = ctx;
  }
  assert.deepEqual(touched, [], '담당자 설정·AI 저장 답·.env를 열지 않음');
  assert.deepEqual(fetched, [], 'AI·인터넷 호출 없음');
  // 2단계 코드는 AI 연결부를 불러오지 않는다
  for (const f of ['amend.js', 'enact.js', 'draft-check.js', 'jobs.js', 'common.js']) {
    const src = fs.readFileSync(path.join(ROOT, 'src', 'mcp', f), 'utf8');
    assert.doesNotMatch(src, /from '\.\.\/llm|llmFromEnv|draftOrdinanceEdits|draftEnactment|generateJson/, f);
  }
});

test('내부 기록 금지: 2단계 응답에 담당 부서·의견·작업 기록·설정 칸이 없음', async () => {
  const dept = (await getOrdinance('1943299')).department;
  const texts = [
    (await call('make_amendment_text', AMEND)).text,
    (await call('write_amendment_hwpx', AMEND)).text,
  ];
  const s = (await call('start_draft_check', { jurisdiction: '대전광역시', text: DRAFT_TEXT })).data;
  texts.push(JSON.stringify(s));
  let d;
  for (let i = 0; i < 20; i++) { d = await call('get_draft_check_result', { job_id: s.작업_번호, wait_seconds: 10 }); if (d.data.상태 !== '진행 중') break; }
  texts.push(d.text);
  for (const t of texts) {
    assert.doesNotMatch(t, /담당\s*부서\s*:|"(?:dept|depts|department|담당부서|opinions?|의견|해제|released|author|작성자|who|jobId|newIds|phone|email)"\s*:/);
    assert.doesNotMatch(t, /[\\/]jobs[\\/]|out[\\/]stats|events\.jsonl|author\.json|\.env\b|OC=/);
    if (dept) assert.ok(!t.includes(dept), '조례 담당 부서를 싣지 않음');
  }
  // 꾸민 점검 결과 — 받은 객체를 통째로 넘기지 않는다
  const home = resolveHome('대전광역시');
  const out = draftCheckOut({
    draft: { title: '시험 조례', articles: [{ jo: 1, joSub: 0, title: '목적', text: '이 조례는 시험을 목적으로 한다.' }] },
    refs: { laws: [], similar: [], existing: null, warnings: ['조회 실패: https://x/?OC=SECRET123'], cited: [], department: '비밀부서과ZZ' },
    check: { issues: [{ level: 'error', title: '시험 오류', detail: null, article: '제1조', dept: '비밀부서과ZZ' }] },
    self: { items: [] },
  }, home);
  const t = JSON.stringify(out);
  assert.ok(!t.includes('비밀부서과ZZ'));
  assert.ok(!t.includes('SECRET123'));
  assert.equal(out.세_칸['고쳐야 할 것'], 1);
});

// 실제로 서버를 띄워 표준 입출력으로 — 시작 → 조회와 한글 파일까지
test('표준 입출력 서버: 2단계 도구 왕복', async () => {
  const msgs = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'make_amendment_text', arguments: AMEND } },
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'write_amendment_hwpx', arguments: AMEND } },
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'start_draft_check', arguments: { jurisdiction: '대전광역시', text: DRAFT_TEXT } } },
  ];
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp2-test-'));
  const p = spawn(process.execPath, [path.join(ROOT, 'src', 'mcp', 'server.js')], { cwd: os.tmpdir(), env: { ...process.env, LAW_OFFLINE: '1', LAW_OC: '', LAW_CACHE_DIR: cache, ELIS: '0' } });
  let out = '';
  p.stdout.on('data', (b) => { out += b; });
  const replies = [];
  const wait = (id) => new Promise((resolve, reject) => {
    const t = setInterval(() => {
      const got = out.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.id === id);
      if (got) { clearInterval(t); resolve(got); }
    }, 50);
    setTimeout(() => { clearInterval(t); reject(new Error(`응답 ${id} 없음`)); }, 60000);
  });
  for (const m of msgs) p.stdin.write(JSON.stringify(m) + '\n');
  for (const id of [1, 2, 3, 4]) replies.push(await wait(id));
  const job = JSON.parse(replies[3].result.content[0].text).작업_번호;
  let done;
  for (let i = 0; i < 20; i++) {
    const id = 100 + i;
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'get_draft_check_result', arguments: { job_id: job, wait_seconds: 5 } } }) + '\n');
    done = JSON.parse((await wait(id)).result.content[0].text);
    if (done.상태 !== '진행 중') break;
  }
  p.stdin.end();
  await new Promise((r) => p.on('close', r));
  fs.rmSync(cache, { recursive: true, force: true });
  assert.equal(replies[0].result.serverInfo.name, 'regulation-agent');
  assert.equal(JSON.parse(replies[1].result.content[0].text).자체_대조, '자체 대조 2/2 일치');
  const made = JSON.parse(replies[2].result.content[0].text).만든_파일;
  assert.equal(made.length, 2);
  for (const f of made) assert.ok(fs.existsSync(f.경로));
  assert.equal(done.상태, '끝');
});
after(() => fs.rmSync(process.env.MCP_OUT_DIR, { recursive: true, force: true }));
