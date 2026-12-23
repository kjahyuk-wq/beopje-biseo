// MCP — 바뀐 법령 알림(recent_law_changes)과 조례안 붙임 서류(write_cost_docs_hwpx, cost_docs). 실제 AI·인터넷 호출 없이 본다
// LAW_OFFLINE·MCP_OUT_DIR은 모듈을 불러오기 전에 정해야 한다 (node --test는 파일마다 따로 돈다)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.LAW_OFFLINE = '1';
const ODIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-cost-'));
process.env.MCP_OUT_DIR = ODIR;
import { test, after } from 'node:test';
import assert from 'node:assert/strict';

const fetched = [];
globalThis.fetch = async (url) => { fetched.push(String(url)); throw new Error('시험: 인터넷 호출 금지'); };

const { handle } = await import('../src/mcp/server.js');
const { recentLawChanges, changedLaws, LIMIT_MS } = await import('../src/mcp/changes.js');
const { buildIndex, indexProgress, clearImpactIndex } = await import('../src/mcp/impact.js');
const { numberedItems, costRuleOf, costEstimateDoc, costReasonDoc, costAttachments } = await import('../src/mcp/cost.js');
const { OUT_DIR } = await import('../src/mcp/amend.js');
const { readHwpx } = await import('../src/hwpx/package.js');
const { resolveHome } = await import('../src/home.js');

after(() => fs.rmSync(ODIR, { recursive: true, force: true }));

let seq = 0;
const rpc = (method, params) => handle({ jsonrpc: '2.0', id: ++seq, method, params });
const call = async (name, args) => {
  const res = await rpc('tools/call', { name, arguments: args });
  assert.ok(res.result, `도구 응답이 있어야 함: ${JSON.stringify(res.error)}`);
  const text = res.result.content[0].text;
  return { text, isError: !!res.result.isError, data: res.result.isError ? null : JSON.parse(text) };
};
const preview = (f) => readHwpx(f).get('Preview/PrvText.txt');

test('도구 목록: recent_law_changes는 읽기 전용, write_cost_docs_hwpx는 파일을 만드는 도구, 제정·개정 도구에 cost_docs 칸', async () => {
  const list = (await rpc('tools/list')).result.tools;
  const rc = list.find((t) => t.name === 'recent_law_changes');
  assert.deepEqual(rc.annotations, { readOnlyHint: true });
  assert.deepEqual(rc.inputSchema.required, ['jurisdiction']);
  assert.match(rc.description, /쓴다\./);
  const cd = list.find((t) => t.name === 'write_cost_docs_hwpx');
  assert.equal(cd.annotations.readOnlyHint, false);
  assert.deepEqual(cd.inputSchema.required, ['jurisdiction', 'name']);
  for (const n of ['write_enactment_hwpx', 'write_amendment_hwpx']) {
    assert.deepEqual(list.find((t) => t.name === n).inputSchema.properties.cost_docs.enum, ['비용추계서', '미첨부 사유서', '둘 다'], n);
  }
  assert.equal(OUT_DIR, path.resolve(ODIR), 'MCP_OUT_DIR로 한글 파일 폴더를 바꿀 수 있다');
});

// ── 바뀐 법령 알림 ──
const ORD = (name, mst) => ({ name, kind: '조례', effective: '2025-01-01', link: `https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=${mst}` });
const cite = (name, label, title, jo, context) => ({ name, display: name, article: { label, title }, locs: jo ? [{ doc: null, jo, joSub: 0, hang: 0, ho: 0, hoSub: 0, mok: 0 }] : [], context });
const A = ORD('대전광역시 가 조례', '11'), B = ORD('대전광역시 나 조례', '12'), C = ORD('대전광역시 다 조례', '13');
const IDX = new Map([
  ['가나법', [
    { ord: A, c: cite('가나법', '제5조', '지원', 3, '「가나법」 제3조에 따른 지원') },
    { ord: B, c: cite('가나법', '제1조', '목적', 0, '이 조례는 「가나법」에 따라 …') },
  ]],
  ['옛법', [{ ord: C, c: cite('옛법', '제2조', '정의', 2, '「옛법」 제2조에 따른 정의') }]],
  ['오래된법', [{ ord: A, c: cite('오래된법', '제7조', '위원회', 1, '「오래된법」 제1조') }]],
]);
const R = {
  home: { org: '대전광역시' }, date: '2026-12-01', judgedAt: '2026-12-01',
  lawVersions: {
    가나법: { v: 'm1', eff: '2026-11-20' }, 옛법: { v: 'm2', eff: '2026-11-25' }, 새법: { v: 'm2', eff: '2026-11-25' },
    오래된법: { v: 'm3', eff: '2026-01-01' }, 안쓰는법: { v: 'm4', eff: '2026-11-30' }, 대전광역시어느조례: { v: 'o5' },
  },
  issues: [{
    type: 'renamed', level: 'high', law: '옛법', current: '새법', ordinance: { name: C.name, mst: '13', link: C.link, department: '비밀담당과', kind: '조례' },
    article: { label: '제2조', title: '정의' }, context: '「옛법」 제2조에 따른 정의',
  }],
  gaps: [],
};
const fakeApi = (over = {}) => ({
  today: () => '2026-12-03',
  batchResult: (org) => (org === '대전광역시' ? R : null),
  buildIndex: async () => ({ idx: IDX, total: 3, failed: [] }),
  weeklyChanges: () => ({ has: true, groups: [{ law: '옛법', places: 1, reason: '이름이 「새법」으로 바뀜' }] }),
  getOldAndNew: async (name) => {
    if (name === '가나법') return { after: { effective: '2026-11-20', kind: '일부개정' }, articles: [{ jo: 3, joSub: 0, label: '제3조', title: '지원', old: '제3조(지원) 옛 글', new: '제3조(지원) 새 글' }, { jo: 9, joSub: 0, label: '제9조', title: '', old: '', new: '제9조(신설) 새 조' }] };
    throw new Error('시험: 조회 실패');
  },
  ...over,
});

test('changedLaws: 기간 안의 법령만, 옛 이름과 지금 이름이 같은 판이면 하나로', () => {
  const got = changedLaws(R, '2026-11-03', '2026-12-03');
  assert.deepEqual(got.map((g) => g.keys), [['가나법'], ['옛법', '새법'], ['안쓰는법']]);
});

test('recent_law_changes: 영향 큰 순, 이름 바뀐 법 묶기, 바뀐 조와 인용 맞대기, 담당 부서 없음', async () => {
  const r = await recentLawChanges({ jurisdiction: '대전' }, fakeApi());
  assert.equal(r.지자체, '대전광역시');
  assert.equal(r.기간, '2026. 11. 3. ~ 2026. 12. 3.');
  assert.equal(r.기간에_시행된_법령_수, 3);
  assert.equal(r.우리가_인용한_법령_수, 2, '아무 조례도 인용하지 않은 법령은 뺀다');
  assert.deepEqual(r.법령.map((L) => L.법령), ['새법', '가나법'], '고쳐야 할 것이 있는 법령이 먼저');
  const [now, gn] = r.법령;
  assert.deepEqual(now.옛_이름으로_인용, ['옛법']);
  assert.match(now.판단, /고칠 필요 있음/);
  assert.equal(now.건강검진['고쳐야 할 것'], 1);
  assert.equal(now.바뀐_조문, null);
  assert.match(now.바뀐_조문_알림, /받지 못했습니다/);
  assert.deepEqual(now.최근_검진에서_새로_생긴_곳, { 곳수: 1, 까닭: '이름이 「새법」으로 바뀜' });
  assert.deepEqual(gn.바뀐_조문.map((a) => `${a.조문} ${a.바뀜}`), ['제3조 개정', '제9조 신설']);
  assert.deepEqual(gn.바뀐_조를_인용한_곳.map((h) => `${h.자치법규} ${h.조문}←${h.인용한_조}`), ['대전광역시 가 조례 제5조←제3조']);
  assert.match(gn.판단, /바뀐 조를 인용한 곳 있음.*우리 판단/);
  assert.equal(gn.개정_구분, '일부개정');
  assert.ok(gn.영향받는_자치법규.find((o) => o.자치법규 === B.name).위임_조례, '목적 조에 적은 조례는 위임 조례');
  assert.match(r.알림, /검진일\(2026\. 12\. 1\.\) 뒤/);
  assert.ok(!/비밀담당과|department|담당\s*부서/.test(JSON.stringify(r)), '담당 부서를 내보내지 않는다');
});

test('recent_law_changes: 자르기(나머지), 법령 이름 거르기, 기간 밖, 검진 결과 없음', async () => {
  const cut = await recentLawChanges({ jurisdiction: '대전광역시', max_laws: 1 }, fakeApi());
  assert.equal(cut.법령.length, 1);
  assert.deepEqual(cut.나머지.map((x) => x.법령), ['가나법']);
  assert.match(cut.더_있음, /1개만 자세히/);
  const one = await recentLawChanges({ jurisdiction: '대전광역시', law: '가나' }, fakeApi());
  assert.deepEqual(one.법령.map((L) => L.법령), ['가나법']);
  const none = await recentLawChanges({ jurisdiction: '대전광역시', since: '2026-12-02' }, fakeApi());
  assert.equal(none.우리가_인용한_법령_수, 0);
  assert.match(none.결과, /찾지 못했습니다/);
  await assert.rejects(recentLawChanges({ jurisdiction: '대전광역시', since: '12월 1일' }, fakeApi()), /YYYY-MM-DD/);
  await assert.rejects(recentLawChanges({ jurisdiction: '세종특별자치시' }, fakeApi()), /검진 결과가 저장본에 없습니다/);
});

test('recent_law_changes: 대전광역시 저장본으로 — 인터넷 없이 끝까지 돈다', async () => {
  const { data, text, isError } = await call('recent_law_changes', { jurisdiction: '대전광역시', max_laws: 3 });
  assert.equal(isError, false, text);
  assert.equal(data.지자체, '대전광역시');
  assert.ok(Array.isArray(data.법령));
  assert.ok(data.법령.length <= 3);
  assert.ok(!/담당\s*부서|department|jobId|LAW_OC=/.test(text));
});

test('recent_law_changes 시간 상한: 색인이 늦으면 그때까지 읽은 것으로 답하고 못 본 법령·자치법규를 이름과 건수로 밝힌다', async () => {
  const never = () => new Promise(() => {});
  const part = new Map([['가나법', IDX.get('가나법').slice(1)]]); // 나 조례만 읽은 상태
  const t = Date.now();
  const r = await recentLawChanges({ jurisdiction: '대전광역시' }, fakeApi({ buildIndex: never, indexProgress: () => ({ idx: part, total: 3, failed: [A.name], left: [C.name] }) }), { limitMs: 600 });
  assert.ok(Date.now() - t < 3000, '상한 안에 답한다');
  const miss = r.확인하지_못한_것;
  assert.match(miss.알림, /시간 안에 다 보지 못해.*영향이 없다는 뜻이 아닙니다/);
  assert.deepEqual(miss.읽지_못한_자치법규, { 건수: 2, 이름: [C.name, A.name] });
  assert.deepEqual(miss.인용한_곳을_다_찾지_못한_법령, { 건수: 1, 이름: ['안쓰는법'] });
  assert.match(r.목록_알림.join(' '), /자치법규 3건 가운데 2건을 읽지 못했습니다/);
  // 읽은 것에서 바뀐 조 인용이 없어도 ‘없음’이라 하지 않는다
  assert.match(r.법령.find((L) => L.법령 === '가나법').판단, /^확인 못 함/);
  // 검진이 이미 짚은 것은 색인 없이도 그대로 나온다
  assert.match(r.법령.find((L) => L.법령 === '새법').판단, /고칠 필요 있음/);
  // 목록부터 못 받았고 아무것도 못 찾았으면 ‘찾지 못했다’가 아니라 다 못 봤다고
  const none = await recentLawChanges({ jurisdiction: '대전광역시', law: '안쓰는' }, fakeApi({ buildIndex: never }), { limitMs: 200 });
  assert.match(none.결과, /없다는 뜻이 아닙니다/);
  assert.match(none.확인하지_못한_것.읽지_못한_자치법규, /목록을 받지 못해/);
});

test('recent_law_changes 시간 상한: 신구법 비교·법령 목록이 늦어도 상한 안에 답하고 대조 못 한 법령을 밝힌다', async () => {
  const never = () => new Promise(() => {});
  const t = Date.now();
  const r = await recentLawChanges({ jurisdiction: '대전광역시' }, fakeApi({ getOldAndNew: never, recentLaws: never }), { limitMs: 600 });
  assert.ok(Date.now() - t < 3000);
  assert.deepEqual(r.확인하지_못한_것.바뀐_조를_대조하지_못한_법령, { 건수: 2, 이름: ['새법', '가나법'] });
  assert.match(r.법령[0].바뀐_조문_알림, /시간 안에/);
  assert.match(r.목록_알림.join(' '), /시행 전인 개정과 새로 제정된 법은/);
  // 새 법을 다 못 열면 이름을 밝힌다
  const n = await recentLawChanges({ jurisdiction: '대전광역시' }, fakeApi({ recentLaws: async ({ by }) => (by === 'ef' ? [{ name: '갓만든법', kind: '제정', effective: '2026-12-01' }] : []), findLaw: never }), { limitMs: 600 });
  assert.deepEqual(n.확인하지_못한_것.조례_위임을_보지_못한_새_법, { 건수: 1, 이름: ['갓만든법'] });
  assert.ok(LIMIT_MS <= 45_000);
});

test('자치법규 색인: 만드는 중에 또 부르면 처음부터 다시 만들지 않고 함께 기다린다', async () => {
  clearImpactIndex();
  const home = resolveHome('대전광역시');
  assert.equal(indexProgress(home), null);
  const a = buildIndex(home), b = buildIndex(home);
  assert.ok(indexProgress(home));
  assert.equal(await a, await b);
  assert.equal(indexProgress(home), null, '다 만들면 진행 상태를 지운다');
});

// ── 붙임 서류 ──
const DJ = '제5조(작성방법)①비용추계서에는 별지 서식에 따라 다음 각 호의 사항이 포함되어야 한다.1. 의안명 및 관련 조문2. 비용추계의 전제 및 결과3. 연도별 비용추계표4. 재원조달 방안5. 작성자6. 그 밖에 비용추계와 관련하여 필요한 사항②비용추계서에는 장래에 확정되거나 …';
const DJ4 = '제4조(작성제외 대상) 다음 각 호의 어느 하나에 해당하는 경우에는 비용추계서를 작성하지 아니한다.1. 예상되는 비용이 연평균 1억원 미만이거나 한시적인 경비로서 총 3억원 미만인 경우2. 의안의 내용이 선언적ㆍ권고적으로 규정되는 등 기술적으로 추계가 어려운 경우3. 그 밖에 비용추계서의 첨부가 곤란한 경우';

test('numberedItems·costRuleOf: 조례 원문의 각 호를 그대로 읽는다(“1억원”의 숫자에 속지 않음)', () => {
  assert.deepEqual(numberedItems(DJ), ['의안명 및 관련 조문', '비용추계의 전제 및 결과', '연도별 비용추계표', '재원조달 방안', '작성자', '그 밖에 비용추계와 관련하여 필요한 사항']);
  assert.equal(numberedItems(DJ4).length, 3);
  assert.match(numberedItems(DJ4)[0], /^예상되는 비용이 연평균 1억원 미만이거나 한시적인 경비로서 총 3억원 미만인 경우$/);
  assert.deepEqual(numberedItems('각 호가 없는 글'), []);
  const rule = costRuleOf({ name: '대전광역시 의안 비용추계조례', link: 'L', facts: { exemptArt: '제4조' } }, {
    articles: [{ label: '제4조', title: '작성제외 대상', text: DJ4 }, { label: '제5조', title: '작성방법', text: DJ }],
    annexes: [{ no: '1', title: '별지', kind: '서식', download: 'F' }],
  });
  assert.equal(rule.itemsAt, '제5조');
  assert.equal(rule.exemptAt, '제4조');
  assert.equal(rule.form, '별지 서식');
  assert.equal(rule.formLink, 'F');
  assert.equal(rule.reasonForm, null);
});

test('붙임 서류 글: 아는 값만 채우고 서식 확인 필요, 조례를 못 찾으면 서식 이름만', () => {
  const rule = { name: '대전광역시 의안 비용추계조례', link: 'L', items: numberedItems(DJ), itemsAt: '제5조', form: '별지 서식', formLink: 'F', exempt: numberedItems(DJ4), exemptAt: '제4조', reasonForm: null };
  const est = costEstimateDoc({ org: '대전광역시', bill: '대전광역시 시험 조례안', reason: '시험 이유', author: { dept: '시험과' }, rule });
  const t = est.lines.join('\n');
  assert.match(t, /^비용추계서/);
  assert.match(t, /서식 확인 필요/);
  assert.match(t, /1\. 의안명 및 관련 조문\n의안명: 대전광역시 시험 조례안\n관련 조문: /);
  assert.match(t, /5\. 작성자\n시험과/);
  assert.match(t, /시험 이유/);
  assert.match(t, /「지방자치법」 제78조, 「대전광역시 의안 비용추계조례」 제5조/);
  assert.ok(!/\d+,?\d*원|억원/.test(t), '비용 숫자를 지어내지 않는다');
  const why = costReasonDoc({ org: '대전광역시', bill: '대전광역시 시험 조례안', reason: '', author: {}, rule }).lines.join('\n');
  assert.match(why, /서식 확인 필요/);
  assert.match(why, /□ 1\. 예상되는 비용이 연평균 1억원 미만/);
  assert.match(why, /제4조 각 호/);
  const bare = costEstimateDoc({ org: '세종특별자치시', bill: '시험 조례안', reason: '', author: {}, rule: null }).lines.join('\n');
  assert.match(bare, /세종특별자치시의 비용추계 관련 자치법규를 찾지 못했습니다/);
  assert.match(bare, /근거: 「지방자치법」 제78조$/m);
});

test('write_cost_docs_hwpx: 대전 저장본 조례로 두 파일, 인터넷 없음', async () => {
  fetched.length = 0;
  const { data, text, isError } = await call('write_cost_docs_hwpx', { jurisdiction: '대전광역시', name: '대전광역시 시험 지원 조례', reason: '시험 지원을 하려는 것임.' });
  assert.equal(isError, false, text);
  assert.equal(data.의안명, '대전광역시 시험 지원 조례안');
  assert.equal(data.만든_파일.length, 2);
  for (const f of data.만든_파일) {
    assert.ok(f.경로.startsWith(path.resolve(ODIR)), f.경로);
    assert.match(path.basename(f.경로), /_서식확인필요\.hwpx$/);
  }
  const p = preview(data.만든_파일[1].경로);
  assert.match(p, /미첨부 사유서/);
  if (/대전광역시 의안 비용추계조례/.test(data.붙임_서류_근거)) assert.match(p, /□ 2\. 의안의 내용이 선언적/);
  assert.deepEqual(fetched, []);
  const bad = await call('write_cost_docs_hwpx', { jurisdiction: '대전광역시', name: '시험 조례', docs: '모두' });
  assert.equal(bad.isError, true);
});

test('write_enactment_hwpx cost_docs: 안·예고문과 함께 붙임 서류, 잘못 적으면 파일을 만들지 않음', async () => {
  const BODY = '제1조(목적) 이 조례는 시험을 목적으로 한다.\n제2조(지원) 시장은 예산의 범위에서 비용을 지원할 수 있다.\n부칙\n이 조례는 공포한 날부터 시행한다.';
  const args = { jurisdiction: '대전광역시', name: '대전광역시 시험 붙임 조례', text: BODY, reason: '시험 이유' };
  const n0 = fs.readdirSync(ODIR).length;
  const bad = await call('write_enactment_hwpx', { ...args, cost_docs: '전부' });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /cost_docs/);
  assert.equal(fs.readdirSync(ODIR).filter((f) => !f.startsWith('.')).length, n0, '잘못된 값이면 파일을 하나도 만들지 않는다');
  const { data, text, isError } = await call('write_enactment_hwpx', { ...args, cost_docs: '미첨부 사유서' });
  assert.equal(isError, false, text);
  assert.equal(data.만든_파일.length, 3);
  assert.equal(data.만든_파일[2].종류, '비용추계서 미첨부 사유서');
  assert.ok(Array.isArray(data.서식_확인));
  assert.match(preview(data.만든_파일[2].경로), /의안명\r?\n대전광역시 시험 붙임 조례안/);
});

test('costAttachments: 모르는 갈래는 거부', async () => {
  await assert.rejects(costAttachments({ home: resolveHome('대전광역시'), bill: '시험 조례안', which: '셋 다' }), /가운데 하나/);
});
