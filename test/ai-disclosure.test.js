// AI 윤리기준·UI/UX 가이드라인 우선 보완(2026. 12. 11.)
//   개정안 보고서·한글 파일의 AI 초안 표시(AI를 쓴 경우에만), 입력칸 아래 AI 안내, 운영 기관·문의처 줄, 담당자 칸 (선택) 표시
// 실제 AI·인터넷 호출 없이
process.env.LAW_OFFLINE = '1';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

globalThis.fetch = async () => { throw new Error('시험: 인터넷 호출 금지'); };
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'ra-ai-note-'));
after(() => fs.rmSync(OUT, { recursive: true, force: true }));

const { isAiDraft, AI_NOTE, AI_NOTE_HWPX } = await import('../src/llm/replay.js');
const { ordinanceFromText } = await import('../src/mcp/amend.js');
const { structureOrdinance } = await import('../src/ordinance/structure.js');
const { validateAll } = await import('../src/ordinance/draft.js');
const { composeAmendPackage, writeAmendPackageHwpx } = await import('../src/amend-cli.js');
const { composeEnactPackage, writeEnactPackageHwpx } = await import('../src/enact-cli.js');
const { renderAmendReport } = await import('../src/report/amend-html.js');
const { renderEnactReport } = await import('../src/report/enact-html.js');
const { readZipEntries } = await import('../src/extract/zip.js');
const { resolveHome } = await import('../src/home.js');
const { checkBasics } = await import('../src/admin.js');

const ROOT = path.resolve(import.meta.dirname, '..');
const TEXT = `대전광역시 시험 조례

제1조(목적) 이 조례는 시험에 필요한 사항을 정함을 목적으로 한다.
제2조(위원회) 위원회는 위원 10명 이내로 구성한다.

부칙
이 조례는 공포한 날부터 시행한다.`;

async function pkgWith(provider, org = '대전광역시') {
  const home = resolveHome(org);
  const st = structureOrdinance(ordinanceFromText(TEXT, '대전광역시 시험 조례', home, '조례'));
  const v = validateAll(st, [], [{ type: 'replace', target: '제2조', find: '10명', replace: '15명', text: '', title: '', why: '' }], {});
  const draft = { summary: '위원 수를 늘림', reason: '위원 수를 늘리려는 것임', mainPoints: ['위원 수를 15명 이내로 함'], addenda: ['이 조례는 공포한 날부터 시행한다.'], edits: v.ok, rejected: v.errors, trustedNames: [], provider, model: provider === 'manual' ? '수정 지시' : 'claude-opus-5-5', warnings: [] };
  return composeAmendPackage(st, draft, { author: {}, xref: false });
}
const hwpxText = (file) => { const zip = readZipEntries(fs.readFileSync(file)); return [...zip.keys()].filter((k) => /section\d+\.xml$/.test(k)).map((k) => [...zip.get(k)().toString('utf8').matchAll(/<hp:t>([^<]*)<\/hp:t>/g)].map((m) => m[1]).join('')).join('\n'); };
// AI 초안 표시 줄의 글자 모양 — 빨간(#C00000) 굵은 글자인지 (2026. 12. 14.)
const noteIsRed = (file) => {
  const zip = readZipEntries(fs.readFileSync(file)); const header = zip.get('Contents/header.xml')().toString('utf8');
  const secs = [...zip.keys()].filter((k) => /section\d+\.xml$/.test(k)).map((k) => zip.get(k)().toString('utf8')).join('');
  const id = secs.match(/<hp:run charPrIDRef="(\d+)"><hp:t>※ AI가 쓴 초안입니다/)?.[1];
  const pr = id && header.match(new RegExp(`<hh:charPr id="${id}"[\\s\\S]*?</hh:charPr>`))?.[0];
  return !!pr && /textColor="#C00000"/.test(pr) && /<hh:bold\/>/.test(pr) && !/shadeColor="#FFFF00"/.test(pr);
};
// 글자 모양 표가 온전한지 — id가 겹치지 않고, itemCnt가 실제 개수와 같고, 본문이 가리키는 번호가 모두 있다(코덱스ㆍ안티그래비티 검토 2026. 12. 15.)
const headerSound = (file) => {
  const zip = readZipEntries(fs.readFileSync(file)); const header = zip.get('Contents/header.xml')().toString('utf8');
  const block = header.match(/<hh:charProperties itemCnt="(\d+)">([\s\S]*?)<\/hh:charProperties>/);
  const ids = [...block[2].matchAll(/<hh:charPr id="(\d+)"/g)].map((m) => m[1]);
  const secs = [...zip.keys()].filter((k) => /section\d+\.xml$/.test(k)).map((k) => zip.get(k)().toString('utf8')).join('');
  const refs = new Set([...secs.matchAll(/charPrIDRef="(\d+)"/g)].map((m) => m[1]));
  assert.equal(new Set(ids).size, ids.length, `${path.basename(file)}: charPr id 겹침`);
  assert.equal(+block[1], ids.length, `${path.basename(file)}: itemCnt와 실제 개수`);
  for (const r of refs) assert.ok(ids.includes(r), `${path.basename(file)}: 없는 글자 모양 ${r}`);
};
const report = (pkg) => renderAmendReport({ ...pkg, files: { hwpx: 'a.hwpx' } });

test('AI가 쓴 결과인지: 서버 AI·내 키·저장된 AI 답이면 참, 수정 지시 파일·MCP(manual)는 거짓', () => {
  assert.equal(isAiDraft({ provider: 'anthropic' }), true);
  assert.equal(isAiDraft({ provider: 'openai' }), true);
  assert.equal(isAiDraft({ provider: 'replay' }), true);
  assert.equal(isAiDraft({ provider: 'manual' }), false);
  assert.equal(isAiDraft(null), false);
  assert.equal(isAiDraft({}), false, 'MCP 제정안(provider 없음)');
  assert.equal(isAiDraft({ provider: '' }), false);
});

test('개정안: AI가 쓴 초안이면 보고서와 한글 파일(개정안·입법예고문)에 AI 초안 표시, 규칙만으로 만들면 붙이지 않는다', async () => {
  const ai = await pkgWith('anthropic');
  assert.match(report(ai), /class="ai-note"[^>]*><b>AI 초안<\/b>/);
  assert.ok(report(ai).includes(AI_NOTE));
  writeAmendPackageHwpx(ai, path.join(OUT, 'ai.hwpx'), path.join(OUT, 'ai-notice.hwpx'));
  assert.ok(hwpxText(path.join(OUT, 'ai.hwpx')).includes(AI_NOTE_HWPX));
  assert.ok(hwpxText(path.join(OUT, 'ai-notice.hwpx')).includes(AI_NOTE_HWPX));
  assert.ok(noteIsRed(path.join(OUT, 'ai.hwpx')), '개정안 앞장 표시 줄은 빨간 굵은 글자');
  assert.ok(noteIsRed(path.join(OUT, 'ai-notice.hwpx')), '본청 입법예고문도 바탕 없는 빨간 굵은 글자');
  headerSound(path.join(OUT, 'ai.hwpx')); headerSound(path.join(OUT, 'ai-notice.hwpx'));
  // 본청이 아닌 기관(일반 입법예고문 서식)
  const gu = await pkgWith('anthropic', '대전광역시 중구');
  writeAmendPackageHwpx(gu, path.join(OUT, 'gu.hwpx'), path.join(OUT, 'gu-notice.hwpx'));
  assert.ok(noteIsRed(path.join(OUT, 'gu.hwpx')));
  assert.ok(noteIsRed(path.join(OUT, 'gu-notice.hwpx')), '일반 입법예고문도 빨간 굵은 글자');
  headerSound(path.join(OUT, 'gu.hwpx')); headerSound(path.join(OUT, 'gu-notice.hwpx'));
  const guRule = await pkgWith('manual', '대전광역시 중구');
  writeAmendPackageHwpx(guRule, path.join(OUT, 'gu-rule.hwpx'), path.join(OUT, 'gu-rule-notice.hwpx'));
  assert.ok(!hwpxText(path.join(OUT, 'gu-rule-notice.hwpx')).includes(AI_NOTE));

  const rule = await pkgWith('manual');
  assert.doesNotMatch(report(rule), /class="ai-note"/);
  writeAmendPackageHwpx(rule, path.join(OUT, 'rule.hwpx'), path.join(OUT, 'rule-notice.hwpx'));
  assert.ok(!hwpxText(path.join(OUT, 'rule.hwpx')).includes(AI_NOTE));
  assert.ok(!hwpxText(path.join(OUT, 'rule-notice.hwpx')).includes(AI_NOTE));
});

test('제정안: AI가 쓴 초안이면 한글 파일(제정안·입법예고문)에 빨간 굵은 AI 초안 표시, 사용자 쪽 AI가 준 조문(MCP)은 붙이지 않는다', async () => {
  const lines = ['제1조(목적) 이 조례는 시험에 필요한 사항을 정함을 목적으로 한다.'];
  const mk = (provider, org = '대전광역시 중구') => composeEnactPackage({ draft: { title: '대전광역시 시험 조례', articles: [{ title: '목적', text: lines[0] }], addenda: ['이 조례는 공포한 날부터 시행한다.'], reason: '시험', mainPoints: ['시험'], provider }, lines, home: resolveHome(org), author: {}, refsLaws: [], existing: [] });
  const ai = await mk('anthropic');
  writeEnactPackageHwpx(ai, path.join(OUT, 'en-ai.hwpx'), path.join(OUT, 'en-ai-notice.hwpx'));
  assert.ok(hwpxText(path.join(OUT, 'en-ai.hwpx')).includes(AI_NOTE_HWPX));
  assert.ok(hwpxText(path.join(OUT, 'en-ai-notice.hwpx')).includes(AI_NOTE_HWPX));
  assert.ok(noteIsRed(path.join(OUT, 'en-ai.hwpx')));
  assert.ok(noteIsRed(path.join(OUT, 'en-ai-notice.hwpx')));
  headerSound(path.join(OUT, 'en-ai.hwpx')); headerSound(path.join(OUT, 'en-ai-notice.hwpx'));
  // 대전광역시 본청 서식 입법예고문
  const city = await mk('anthropic', '대전광역시');
  writeEnactPackageHwpx(city, path.join(OUT, 'en-city.hwpx'), path.join(OUT, 'en-city-notice.hwpx'));
  assert.ok(noteIsRed(path.join(OUT, 'en-city.hwpx')));
  assert.ok(noteIsRed(path.join(OUT, 'en-city-notice.hwpx')), '본청 제정안 입법예고문도 빨간 굵은 글자');
  headerSound(path.join(OUT, 'en-city.hwpx')); headerSound(path.join(OUT, 'en-city-notice.hwpx'));
  const cityMcp = await mk(undefined, '대전광역시');
  writeEnactPackageHwpx(cityMcp, path.join(OUT, 'en-city-mcp.hwpx'), path.join(OUT, 'en-city-mcp-notice.hwpx'));
  assert.ok(!hwpxText(path.join(OUT, 'en-city-mcp-notice.hwpx')).includes(AI_NOTE));
  // pkg.draft만 넘긴 호출도 표시가 빠지지 않는다
  const { aiDraft: _drop, ...noFlag } = ai;
  writeEnactPackageHwpx({ ...noFlag, draft: { provider: 'anthropic' } }, path.join(OUT, 'en-flag.hwpx'), path.join(OUT, 'en-flag-notice.hwpx'));
  assert.ok(hwpxText(path.join(OUT, 'en-flag.hwpx')).includes(AI_NOTE_HWPX));
  const mcp = await mk(undefined);
  writeEnactPackageHwpx(mcp, path.join(OUT, 'en-mcp.hwpx'), path.join(OUT, 'en-mcp-notice.hwpx'));
  assert.ok(!hwpxText(path.join(OUT, 'en-mcp.hwpx')).includes(AI_NOTE));
  assert.ok(!hwpxText(path.join(OUT, 'en-mcp-notice.hwpx')).includes(AI_NOTE));
});

test('제정안 보고서: AI가 쓴 초안이면 개정안처럼 위에 AI 초안 띠, 아니면 없음(안티그래비티 검토 2026. 12. 15.)', () => {
  const base = { name: '가', purpose: '목적', refs: { home: '대전광역시', laws: [], similar: [] }, check: { summary: { articles: 0, errors: 0, warnings: 0 }, issues: [], parsed: [] }, lines: [], matrix: [], files: { hwpx: 'a.hwpx' } };
  const d = (provider) => ({ title: '가 조례', articles: [], addenda: [], reason: '', mainPoints: [], provider, model: 'm' });
  const ai = renderEnactReport({ ...base, draft: d('anthropic') });
  assert.match(ai, /class="ai-note"[^>]*><b>AI 초안<\/b>/);
  assert.ok(ai.includes(AI_NOTE));
  assert.doesNotMatch(renderEnactReport({ ...base, draft: d(undefined) }), /class="ai-note"/);
  assert.doesNotMatch(renderEnactReport({ ...base, draft: d('anthropic'), inspect: true }), /class="ai-note"/);
});

test('관리자 기관 기본값: 운영 기관·책임 부서·문의처를 받고, 비우면 null', () => {
  const home = (s) => resolveHome(s);
  const v = checkBasics({ operator: ' 대전광역시 ', operatorDept: '법무담당관', contact: '042-000-0000' }, home).value;
  assert.deepEqual([v.operator, v.operatorDept, v.contact], ['대전광역시', '법무담당관', '042-000-0000']);
  const e = checkBasics({}, home).value;
  assert.deepEqual([e.operator, e.operatorDept, e.contact], [null, null, null]);
});

test('화면: 입력칸 아래 AI 안내, 담당자 칸마다 (선택)과 저장 안내, 맨 아래 운영 기관 줄과 보안 신고 고리', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  assert.match(html, /id="intent"[^>]*aria-describedby="intentAi"/);
  assert.match(html, /id="enPurpose"[^>]*aria-describedby="enPurposeAi"/);
  assert.equal((html.match(/data-ai-hint/g) ?? []).length, 2);
  const author = html.slice(html.indexOf('<form id="authorForm"'), html.indexOf('</form>', html.indexOf('<form id="authorForm"')));
  for (const id of ['aOrg', 'aDept', 'aRank', 'aName', 'aPhone', 'aFax', 'aEmail', 'aAddress']) assert.match(author, new RegExp(`<label for="${id}">[^<]*<small>\\(선택\\)</small>`), id);
  assert.match(author, /이 브라우저에만 저장합니다/);
  assert.match(html, /<footer class="site-foot" id="siteFoot" hidden>/);
  assert.match(js, /SECURITY\.md/);
  for (const id of ['adOperator', 'adOpDept', 'adContact']) assert.ok(html.includes(`id="${id}"`), id);
});
