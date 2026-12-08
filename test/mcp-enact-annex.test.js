// MCP — 제정안·전부개정안 한글 파일(write_enactment_hwpx)과 검진 결과의 별표 판정. 실제 AI·인터넷 호출 없이 저장본만으로 본다
// LAW_OFFLINE·BYEOLPYO_DIR은 모듈을 불러오기 전에 정해야 한다 (node --test는 파일마다 따로 돈다)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.LAW_OFFLINE = '1';
// 한글 파일 폴더는 시험마다 따로 — 다른 MCP 시험과 out/mcp를 함께 쓰면 한꺼번에 돌릴 때 부딪친다
process.env.MCP_OUT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-enact-'));
// 서버 AI를 부를 수 있는 설정을 일부러 넣어 둔다 — 도구가 AI 경로로 가면 아래 fetch 가짜에 걸린다
process.env.ANTHROPIC_API_KEY = 'sk-ant-test-should-not-be-used';
process.env.LLM_PROVIDER = 'openai';
process.env.LLM_BASE_URL = 'http://ai.invalid/v1';
process.env.LLM_API_KEY = 'test-should-not-be-used';
// 시험용 별표 저장본 — 대전광역시만 있다(실제 별표에서 뽑은 조각을 줄여 씀, test/byeolpyo-fees.test.js와 같은 사례)
const BDIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-byeolpyo-'));
process.env.BYEOLPYO_DIR = BDIR;
import { test, after } from 'node:test';
import assert from 'node:assert/strict';

const fetched = [];
globalThis.fetch = async (url) => { fetched.push(String(url)); throw new Error('시험: 인터넷 호출 금지'); };

const P = (text) => ({ type: 'para', text });
const T = (...rows) => ({ type: 'table', rows: rows.map((r) => r.map((c) => [c])) });
const art = (jo, title, body) => ({ label: `제${jo}조`, title, text: `제${jo}조(${title}) ${body}` });
const ord = (mst, name, articles, annexBlocks = []) => ({ mst, name, kind: /규칙$/.test(name) ? '규칙' : '조례', org: '대전광역시', articles, annexBlocks });
const PARKING_ORD = ord('2098193', '대전광역시 주차장 조례', [
  art(5, '주차요금', '① 법 제7조제1항 및 제12조제1항에 따라 시장이 설치하는 노상주차장 및 노외주차장(이하 “공영주차장”이라 한다)의 주차요금은 별표 1과 같다.'),
  art(10, '주차요금의 징수', '③ 그 밖에 주차요금의 징수 및 반환에 필요한 사항은 시장이 따로 정한다.'),
], [[
  P('[별표 1]'), P('공영주차장 주차요금(제5조 관련)'),
  T(['구  분', '최초 10분', '10분 초과 후 매 10분 이내', '1일 주차권', '정기주차권(월)'], ['1 급지', '400', '300', '12,000', '140,000'], ['4 급지', '100', '100', '2,400', '43,000']),
]]);
const GAPCHEON = ord('2131559', '대전광역시 갑천생태호수공원 주차장 관리 및 운영 규칙', [
  art(2, '정의', '이 규칙에서 사용하는 용어의 뜻은 「주차장법」 및 「대전광역시 주차장 조례」에서 정하는 바에 따른다.'),
  art(5, '주차요금', '소장은 주차장을 이용하는 차량에 대해 별표에서 정한 기준으로 주차요금을 징수한다.'),
], [[
  P('[별표]'), P('갑천생태호수공원 주차장 사용료(제5조 관련)'),
  T(['구 분', '1시간 30분 까지', '1시간 30분 초과 (1구획 당 15분 기준)', '1일 주차권', '정기주차권(월)'], ['일반주차구획 (소형)', '무료', '750', '9,000', '30,000']),
]]);
fs.mkdirSync(path.join(BDIR, 'text'));
const save = (o, flSeq) => {
  const { annexBlocks, ...rest } = o;
  fs.writeFileSync(path.join(BDIR, 'text', flSeq + '.json'), JSON.stringify({ blocks: annexBlocks[0] ?? [] }));
  return JSON.stringify({ ...rest, annexes: [{ no: '1', title: '별표', flSeq }] });
};
fs.writeFileSync(path.join(BDIR, 'ordinances.jsonl'), [save(PARKING_ORD, '1'), save(GAPCHEON, '3')].join('\n') + '\n');

const { handle } = await import('../src/mcp/server.js');
const { summaryFrom, detailFrom, withAnnexFees, isAnnexItem } = await import('../src/mcp/tools.js');
const { lawNameOf, enactDraftOf, REMOTE_ENACT_DESCRIPTION } = await import('../src/mcp/enact.js');
const { OUT_DIR } = await import('../src/mcp/amend.js');
const { batchResult } = await import('../src/checkup/stats.js');
const { resolveHome } = await import('../src/home.js');
const { extractBlocks } = await import('../src/extract/index.js');
const { checkupItems } = await import('../src/report/checkup-items.js');

let seq = 0;
const rpc = (method, params) => handle({ jsonrpc: '2.0', id: ++seq, method, params });
const call = async (name, args) => {
  const res = await rpc('tools/call', { name, arguments: args });
  assert.ok(res.result, `도구 응답이 있어야 함: ${JSON.stringify(res.error)}`);
  const text = res.result.content[0].text;
  return { text, isError: !!res.result.isError, data: res.result.isError ? null : JSON.parse(text) };
};
const textOf = (f) => extractBlocks(f).blocks.flatMap((b) => (b.type === 'para' ? [b.text] : (b.rows ?? []).flat(3))).join('\n');

const BODY = `제1조(목적) 이 조례는 「평생교육법」 제5조에 따라 경계선지능인의 평생교육을 지원함을 목적으로 한다.
제2조(지원 대상) 지원 대상은 다음 각 호와 같다.
1. 경계선지능인
2. 그 밖에 시장이 필요하다고 인정하는 사람
제3조(시행규칙) 이 조례의 시행에 필요한 사항은 규칙으로 정한다.
부칙
이 조례는 공포한 날부터 시행한다.`;
const ENACT = { jurisdiction: '대전광역시', name: '대전광역시 시험 경계선지능인 평생교육 지원 조례', text: BODY, reason: '경계선지능인의 평생교육을 지원하려는 것임.', main_points: ['지원 대상을 정함(안 제2조)'] };

// 이 시험이 out/mcp에 만든 파일은 끝나면 지운다(원래 있던 파일은 그대로)
const before = new Set(fs.existsSync(OUT_DIR) ? fs.readdirSync(OUT_DIR) : []);
after(() => {
  if (fs.existsSync(OUT_DIR)) for (const f of fs.readdirSync(OUT_DIR)) if (!before.has(f)) fs.rmSync(path.join(OUT_DIR, f), { recursive: true, force: true });
  fs.rmSync(BDIR, { recursive: true, force: true });
});

test('write_enactment_hwpx 목록: 파일을 만드는 도구, 한국어 설명, 원격 설명은 내려받기 주소', async () => {
  const t = (await rpc('tools/list')).result.tools.find((x) => x.name === 'write_enactment_hwpx');
  assert.ok(t);
  assert.equal(t.annotations.readOnlyHint, false);
  assert.match(t.description, /파일을 만듭니다/);
  assert.deepEqual(t.inputSchema.required, ['jurisdiction', 'text']);
  assert.deepEqual(t.inputSchema.properties.mode.enum, ['제정', '전부개정']);
  assert.match(REMOTE_ENACT_DESCRIPTION, /한 번만 받을 수 있는 다운로드 주소/);
});

test('이름 다듬기·조문 읽기: 안·전부개정 꼬리를 떼고, 항·호를 들여 쓴다', () => {
  assert.equal(lawNameOf('대전광역시 시험 조례안'), '대전광역시 시험 조례');
  assert.equal(lawNameOf('대전광역시 시험 조례 전부개정조례안'), '대전광역시 시험 조례');
  assert.equal(lawNameOf('대전광역시 시험 조례 시행규칙(안)'), '대전광역시 시험 조례 시행규칙');
  const { draft, lines } = enactDraftOf({ text: `대전광역시 시험 조례안\n${BODY}` });
  assert.equal(draft.title, '대전광역시 시험 조례');
  assert.equal(draft.articles.length, 3);
  assert.equal(lines[0], '제1조(목적) 이 조례는 「평생교육법」 제5조에 따라 경계선지능인의 평생교육을 지원함을 목적으로 한다.');
  assert.ok(lines.includes('  1. 경계선지능인'), '호는 들여 씀');
  assert.deepEqual(draft.addenda, ['이 조례는 공포한 날부터 시행한다.']);
  // 규칙이면 부칙 “이 조례” → “이 규칙”
  assert.deepEqual(enactDraftOf({ name: '대전광역시 시험 조례 시행규칙', text: BODY }).draft.addenda, ['이 규칙은 공포한 날부터 시행한다.']);
});

test('write_enactment_hwpx 제정: out/mcp에 안·입법예고 두 파일, 조문 그대로, AI·인터넷 없음', async () => {
  fetched.length = 0;
  const { data } = await call('write_enactment_hwpx', { ...ENACT, author: { dept: '시험운영과' }, notice_date: '2026-12-07' });
  assert.equal(data.갈래, '제정');
  assert.equal(data.안_제목, '대전광역시 시험 경계선지능인 평생교육 지원 조례안');
  assert.equal(data.조수, 3);
  assert.equal(data.만든_파일.length, 2);
  for (const f of data.만든_파일) {
    const rel = path.relative(OUT_DIR, f.경로);
    assert.ok(!rel.startsWith('..') && fs.existsSync(f.경로), f.경로);
    assert.match(path.basename(f.경로), /^\d{8}-\d{6}_대전광역시_시험_경계선지능인_평생교육_지원_조례_(제정조례안|입법예고)(_\d+)?\.hwpx$/);
  }
  assert.ok(!fs.readdirSync(OUT_DIR).some((f) => f.startsWith('.work-')), '작업 폴더는 지움');
  const bill = textOf(data.만든_파일[0].경로), notice = textOf(data.만든_파일[1].경로);
  assert.match(bill, /1\. 제정이유/);
  assert.match(bill, /경계선지능인의 평생교육을 지원하려는 것임/);
  assert.match(bill, /제2조\(지원 대상\) 지원 대상은 다음 각 호와 같다\./);
  assert.match(bill, /부\s*칙/);
  assert.doesNotMatch(bill, /다음과 같이 개정한다/);
  assert.match(notice, /입법예고/);
  assert.match(notice, /제정함에 있어/);
  assert.match(notice, /시험운영과/, '넣은 부서를 씀');
  assert.match(notice, /2026년 12월 7일/);
  assert.match(data.만든_파일[1].종류, /대전광역시 본청 서식/);
  assert.deepEqual(fetched, [], 'AI·인터넷 호출 없음');
});

test('write_enactment_hwpx 전부개정: 제목·첫 줄이 전부개정 꼴, 현행이 없으면 알림', async () => {
  const { data } = await call('write_enactment_hwpx', { jurisdiction: '대전광역시', mode: '전부개정', name: '대전광역시인재개발원 시설사용료 징수조례', text: BODY });
  assert.equal(data.갈래, '전부개정');
  assert.equal(data.안_제목, '대전광역시인재개발원 시설사용료 징수조례 전부개정조례안');
  assert.equal(data.알림, undefined, '저장본에 현행이 있음');
  assert.match(path.basename(data.만든_파일[0].경로), /_전부개정조례안\.hwpx$/);
  const bill = textOf(data.만든_파일[0].경로), notice = textOf(data.만든_파일[1].경로);
  // 개정문 다음 줄에 제명 — 시·군 전부개정안 11건 모두 이 꼴(이름이 같아도 씀)
  assert.match(bill, /대전광역시인재개발원 시설사용료 징수조례 전부를 다음과 같이 개정한다\.\n대전광역시인재개발원 시설사용료 징수조례\n제1조\(목적\)/);
  assert.match(notice, /전부를 다음과 같이 개정한다\.\n대전광역시인재개발원 시설사용료 징수조례\n제1조\(목적\)/, '본청 예고문의 조문에도 제명 줄');
  assert.match(bill, /1\. 제안이유/);
  assert.match(notice, /전부개정조례안 입법예고/);
  assert.match(notice, /개정함에 있어/);
  const none = (await call('write_enactment_hwpx', { jurisdiction: '대전광역시', mode: '전부개정', name: '대전광역시 없는 시험 조례', text: BODY })).data;
  assert.match(none.알림, /찾지 못했습니다/);
  // 이름도 바꾸면 제명 줄은 새 이름, 개정문과 안 제목은 현행 이름
  const ren = (await call('write_enactment_hwpx', { jurisdiction: '대전광역시', mode: '전부개정', name: '대전광역시인재개발원 시설사용료 징수조례', new_name: '대전광역시인재개발원 시설 사용료 조례', text: BODY })).data;
  assert.match(textOf(ren.만든_파일[0].경로), /징수조례 전부를 다음과 같이 개정한다\.\n대전광역시인재개발원 시설 사용료 조례\n제1조/);
  assert.equal(ren.안_제목, '대전광역시인재개발원 시설사용료 징수조례 전부개정조례안');
});

test('write_enactment_hwpx 거부: 빈 글, 일부개정, 가지조·삭제 조, 제목 없는 조, 모르는 갈래', async () => {
  const err = async (args, re) => { const r = await call('write_enactment_hwpx', { jurisdiction: '대전광역시', ...args }); assert.equal(r.isError, true); assert.match(r.text, re); };
  await err({ text: '' }, /조문 초안 글/);
  await err({ text: BODY, mode: '일부개정' }, /write_amendment_hwpx/);
  await err({ name: '대전광역시 시험 조례 일부개정조례', text: BODY }, /일부개정안은/);
  await err({ name: '대전광역시 시험 조례', text: BODY.replace('제3조(시행규칙)', '제2조의2(시행규칙)') }, /가지조/);
  await err({ name: '대전광역시 시험 조례', text: `${BODY.split('\n부칙')[0]}\n제4조 삭제\n부칙\n이 조례는 공포한 날부터 시행한다.` }, /삭제 조/);
  await err({ name: '대전광역시 시험', text: BODY }, /조례나 규칙 이름이 아닙니다/);
});

// ── 별표 판정 ─────────────────────────────────────────────────────────────
const fakeResult = (extra = {}) => {
  const o = { mst: '555', name: '대전광역시 시험 과태료 조례', kind: '조례', link: 'https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=555' };
  return {
    home: { org: '대전광역시', level: 'sido' }, date: '2026-12-03', ordinances: 2, citations: 1, summary: { high: 0, medium: 1 },
    // 별표 글에서 읽은 인용(byeolpyo-scan) — 자리가 “별표 1”
    issues: [{ type: 'renamed', law: '옛법', current: '새법', where: '별표 1', context: '「옛법」 제3조', ordinance: o, article: { label: '별표 1', title: '과태료 부과기준' }, fromAnnex: true }],
    // 조문의 옛 이름(별표가 아님)과 별표의 옛 이름
    terms: [{ ordinance: o, items: [
      { kind: 'ministry', where: '제2조', title: '정의', cite: '안전행정부', target: '행정안전부', verdict: 'check', reason: '옛 부처 이름' },
      { kind: 'ministry', where: '별표 2', title: '수수료', cite: '안전행정부', target: '행정안전부', verdict: 'check', reason: '옛 부처 이름', fromAnnex: true },
    ] }],
    ...extra,
  };
};

test('별표 판정: 검진 결과에 요금 칸이 없으면 저장해 둔 별표 글로 더하고, 저장본이 없는 기관은 그대로', () => {
  const home = resolveHome('대전광역시');
  const r = withAnnexFees(home, fakeResult());
  assert.equal(r.annexFees.length, 1);
  assert.equal(r.annexFees[0].rule.name, '대전광역시 갑천생태호수공원 주차장 관리 및 운영 규칙');
  assert.equal(r.annexFees[0].verdict, '고쳐야 함');
  // 이미 요금 칸이 있으면(새 검진) 손대지 않는다 — 빈 목록도 그대로
  const fresh = fakeResult({ annexFees: [] });
  assert.equal(withAnnexFees(home, fresh), fresh);
  // 별표 저장본이 없는 기관 — 조용히 그대로
  const seo = { ...fakeResult(), home: { org: '대전광역시 서구', level: 'sigungu' } };
  assert.equal(withAnnexFees(resolveHome('대전광역시 서구'), seo), seo);
  const out = summaryFrom(resolveHome('대전광역시 서구'), { ...seo, issues: [], terms: [] });
  assert.equal(out.별표_판정, undefined, '별표 항목이 없으면 칸째 뺌');
});

test('checkup_summary: 별표 판정 칸 — 칸별·갈래별 건수, 저장일, 앞의 것에 별표 자리', () => {
  const home = resolveHome('대전광역시');
  const r = withAnnexFees(home, fakeResult());
  const items = checkupItems(r);
  assert.equal(items.filter(isAnnexItem).length, 3, '요금 1, 별표 인용 1, 별표 옛 이름 1');
  const out = summaryFrom(home, r, { top: 10 });
  const a = out.별표_판정;
  assert.ok(a);
  // 칸 건수는 보고서와 같은 항목에서 센 것 그대로
  const annexItems = items.filter(isAnnexItem);
  assert.equal(a.칸별_건수['고쳐야 할 것'], annexItems.filter((x) => !x.fold && x.bucket === 1).length);
  assert.ok(a.칸별_건수['고쳐야 할 것'] >= 1, '요금 고쳐야 함');
  assert.equal(Object.values(a.칸별_건수).reduce((m, n) => m + n, 0), 3);
  const kinds = Object.fromEntries(a.갈래별_건수.map((k) => [k.갈래, k.건수]));
  assert.equal(kinds['규칙 별표의 요금'], 1);
  assert.equal(kinds['별표 법령 인용 오류'], 1);
  assert.equal(kinds['별표 옛 기관·부처 이름'], 1);
  assert.match(a.별표_글_저장일, /^\d{4}\. \d{1,2}\. \d{1,2}\.$/);
  assert.equal(a.앞의_것.find((x) => x.세부종류 === '규칙 별표의 요금').별표, '별표');
  assert.ok(a.앞의_것.some((x) => x.별표 === '별표 1'));
  assert.ok(a.앞의_것.every((x) => /^별표/.test(x.별표)));
  // 급한 것에도 요금(고쳐야 함)이 들어감 — 전체 건수에 이미 들어 있다
  assert.ok(out.급한_것.some((x) => x.세부종류 === '규칙 별표의 요금'));
});

test('ordinance_checkup_detail: 조례별 상세에 ‘별표 ○’ 자리, 조례 쪽에서는 맞댄 규칙 별표를 함께', () => {
  const home = resolveHome('대전광역시');
  const r = withAnnexFees(home, fakeResult());
  const d = detailFrom(home, r, { ordinance: '대전광역시 시험 과태료 조례' });
  const annex = d.항목.filter((x) => x.별표);
  assert.deepEqual(annex.map((x) => x.별표).sort(), ['별표 1', '별표 2']);
  assert.ok(d.항목.some((x) => !x.별표 && x.조문.startsWith('제2조')), '조문 항목에는 별표 칸이 없음');
  assert.match(d.별표_항목, /2건은 저장해 둔 별표 글/);
  // 규칙 쪽 상세 — 요금 항목, 근거·자세히
  const rule = detailFrom(home, r, { ordinance: '갑천생태호수공원 주차장' });
  assert.equal(rule.항목.length, 1);
  assert.equal(rule.항목[0].별표, '별표');
  assert.equal(rule.항목[0].등급, '고쳐야 함');
  assert.ok(rule.항목[0].자세히.some((t) => /지방자치법 제156조제1항/.test(t)));
  // 조례 쪽 — 항목이 조례에 없어도 맞댄 규칙 별표를 보여 준다(이 조례에 검진 항목이 있을 때)
  const r2 = { ...r, issues: [{ ...r.issues[0], ordinance: { mst: '2098193', name: '대전광역시 주차장 조례', kind: '조례', link: '' } }] };
  const p = detailFrom(home, r2, { ordinance: '대전광역시 주차장 조례' });
  assert.equal(p.이_조례_별표와_맞댄_규칙_별표.length, 1);
  assert.equal(p.이_조례_별표와_맞댄_규칙_별표[0].자치법규, '대전광역시 갑천생태호수공원 주차장 관리 및 운영 규칙');
});

test('실제 도구 경로: 저장된 검진 결과에 별표 요금을 더해 돌려준다(시험용 저장본)', async () => {
  const { data } = await call('checkup_summary', { jurisdiction: '대전광역시', top: 3 });
  // 저장된 검진이 별표 판정을 붙인 뒤의 것이면(annexFees 칸 있음) 그 결과를 그대로 쓴다
  if (!Array.isArray(batchResult('대전광역시')?.annexFees)) {
    assert.ok(data.별표_판정, '대전 저장본 검진에 시험용 별표 요금이 더해짐');
    assert.equal(data.별표_판정.갈래별_건수.find((k) => k.갈래 === '규칙 별표의 요금').건수, 1);
  }
  const seo = (await call('checkup_summary', { jurisdiction: '대전광역시 서구', top: 1 })).data;
  // 저장된 서구 검진이 이미 별표 판정을 담고 있으면(전국 별표 재판정 뒤의 out/stats) 그것을 그대로 보이므로 이 확인은 건너뛴다
  if (!Array.isArray(batchResult('대전광역시 서구')?.annexFees)) assert.equal(seo.별표_판정, undefined, '별표 저장본이 없는 기관은 조용히 빠짐');
});
after(() => fs.rmSync(process.env.MCP_OUT_DIR, { recursive: true, force: true }));
