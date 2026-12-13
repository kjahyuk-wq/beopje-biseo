/**
 * 의견·해제 — 건강검진 항목에 담당자가 의견을 내고 총괄이 ‘검토 완료(해당 없음)’로 해제·반려한다 (src/opinions.js)
 * 가림·길이 제한·전송 횟수 제한, 덧붙이기만 하는 이력, 해제해도 지우지 않고 숫자에서만 빼기, 상위법이 바뀌면 자동 되살림,
 * 보고서에 겹치기(원 판정 보존), 서버 주소(/api/opinions…)와 권한. 모두 가짜 자료 — 법제처·AI를 부르지 않는다.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems, reportCounts, sumByBucket } from './_report.js';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { placeKey, lawVersions } from '../src/checkup/index.js';
import * as OP from '../src/opinions.js';
import { mask, clean, itemsOf, issueItemId, gapItemId, rowItemId, submitOpinion, decide, syncRevive, stateFor, overlayFor, listFor, logRows, toCsv, readEvents, rateOk, rateReset, basisChanged, LIMITS } from '../src/opinions.js';
import { renderCheckupReport } from '../src/report/checkup-html.js';
import { injectOpinions, OPINION_SLOT } from '../src/report/opinion-overlay.js';
import { sourceCount } from '../src/report/checkup-items.js';
import { kstToday } from '../src/config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'opinions-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
let n = 0;
const freshDir = () => path.join(tmp, `d${++n}`);
const ORG = '대전광역시';

/* ── 가짜 검진 결과 ── */
const TITLE = { renamed: '법령 이름이 바뀜', deletedArticle: '삭제된 조문을 인용', missingPart: '없는 항·호를 인용', adminNotFound: '고시·지침 등을 찾을 수 없음' };
const LEVEL = { renamed: 'high', deletedArticle: 'high', missingPart: 'medium', adminNotFound: 'medium' };
const ord = (name, mst, department = '') => ({ name, mst, link: `https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=${mst}`, department, kind: '조례' });
const issue = (type, o, art, law, extra = {}) => ({ type, level: LEVEL[type], title: TITLE[type], fix: '', law, ordinance: o, article: { label: art, title: '' }, context: `시장은 「${law}」에 따라 정한다.`, ...extra });
const gap = (law, label, extra = {}) => ({ type: 'gap', level: 'low', title: '위임', law, link: 'https://www.law.go.kr/x', jo: 1, joSub: 0, label, sentence: '조례로 정한다.', optional: false, residual: false, terms: [], lawRefs: [], citingOrdinances: [], citingCount: 0, citingDepts: [], ...extra });
const PARK = ord('대전광역시 주차장 설치 및 관리 조례', '500', '교통정책과'), BUILD = ord('대전광역시 건축 조례', '510'), PLAN = ord('대전광역시 도시계획 조례', '520'), OLD = ord('대전광역시 안전 조례', '530');
const VERS = { 건축법시행령: { v: 'm1001', eff: '2026-01-01' }, 녹색건축물조성지원법: { v: 'm1002' }, 녹색건축법: { v: 'm1002' }, 공영주차장운영지침: { v: 'none' }, 국토의계획및이용에관한법률시행령: { v: 'm1003' }, 주차장법: { v: 'm1004' }, 지방공무원법: { v: 'm1005' } };
function result(extra = {}) {
  const issues = [
    issue('renamed', BUILD, '제24조', '녹색건축물 조성 지원법', { current: '녹색건축법', link: 'https://www.law.go.kr/법령/녹색건축법' }),
    issue('deletedArticle', PLAN, '제12조', '국토의 계획 및 이용에 관한 법률 시행령', { where: '제55조제3항' }),
    issue('missingPart', BUILD, '제43조', '건축법 시행령', { where: '제86조제1항' }),
    issue('missingPart', BUILD, '제44조', '건축법 시행령', { where: '제86조제1항' }), // 같은 카드에 조 둘 — 두 곳
    issue('adminNotFound', PARK, '제7조', '공영주차장 운영 지침'),
  ];
  const gaps = [gap('지방공무원법', '제58조'), gap('주차장법', '제9조', { ask: '우리 지역에 해당하는지' })];
  const places = (f) => new Set(issues.filter(f).map(placeKey)).size;
  const byType = {}; for (const x of issues) byType[x.type] = places((y) => y.type === x.type);
  return {
    home: { org: ORG, level: 'sido' }, date: kstToday(), judgedAt: kstToday(), ordinances: 10, citations: 20, laws: 5, issues, gaps, covered: [], errors: [],
    summary: { high: places((x) => x.level === 'high'), medium: places((x) => x.level === 'medium'), byType, ordinancesHit: new Set(issues.map((x) => x.ordinance.mst)).size, gaps: gaps.length },
    terms: [{ ordinance: OLD, items: [{ kind: 'ministry', where: '제3조', title: '협의', text: '안전행정부장관과 협의하여야 한다.', cite: '안전행정부장관', target: '행정안전부장관', verdict: 'sure', reason: '정부조직 개편' }] }],
    selfRefs: [{ ordinance: PARK, items: [{ kind: 'fineLaw', where: '제20조', title: '과태료', text: '100만원 이하의 과태료를 부과한다.', cite: '과태료 1,000,000원', target: '「주차장법」 제30조제2항(500,000원 이하)', verdict: 'check', reason: '상한보다 큼' }] }],
    directives: null, lawVersions: { ...VERS }, ...extra,
  };
}
const ID = {
  guide: issueItemId('adminNotFound', PARK, '공영주차장 운영 지침', ['제7조']),
  renamed: issueItemId('renamed', BUILD, '녹색건축물 조성 지원법', ['제24조']),
  two: issueItemId('missingPart', BUILD, '건축법 시행령', ['제44조', '제43조']),
  gap: gapItemId({ law: '지방공무원법', label: '제58조' }),
  ministry: rowItemId(OLD, { kind: 'ministry', where: '제3조', cite: '안전행정부장관', target: '행정안전부장관' }),
  fine: rowItemId(PARK, { kind: 'fineLaw', where: '제20조', cite: '과태료 1,000,000원', target: '「주차장법」 제30조제2항(500,000원 이하)' }),
};
const op = (item, text = '우리 시 내부 지침입니다.', extra = {}) => ({ item, reason: 'none', text, ...extra });

test('가림: 주민등록번호·전화번호·전자우편 꼴은 저장 전에 가리고, 공고번호·날짜·조문 번호는 그대로 둔다', () => {
  assert.equal(mask('주민 900101-1234567 입니다'), '주민 [주민번호 가림] 입니다');
  for (const t of ['042-270-1234', '(042)270-1234', '010 1234 5678', '01012345678', '0422701234', '270-1234', '+82-10-1234-5678']) assert.equal(mask(`문의 ${t} 로`), '문의 [전화번호 가림] 로', t);
  assert.equal(mask('hong.gd@korea.kr 로 보내 주세요'), '[전자우편 가림] 로 보내 주세요');
  for (const t of ['제2026-1234호 공고', '2026. 11. 30. 개정', '제86조제1항제3호', '법률 제12345호', '1,000,000원 이하']) assert.equal(mask(t), t);
  // 보이지 않는 제어 글자·줄바꿈은 빈칸 하나로, 길이를 넘으면 받지 않는다
  assert.equal(clean('  가\n\t나 ' + String.fromCharCode(0x200b) + '다 ', 10, '설명'), '가 나 다');
  assert.throws(() => clean('가'.repeat(201), 200, '한 줄 설명'), /200자까지/);
});

test('항목 열쇠: 보고서의 줄마다 열쇠(data-op)가 있고 항목 목록과 꼭 맞는다 — 인용 점검·위임 공백·옛 중앙부처 이름·과태료 모두', () => {
  const r = result(), items = itemsOf(r), html = renderCheckupReport(r);
  const inReport = [...html.matchAll(/ data-op="([igr][0-9a-f]{12})"/g)].map((m) => m[1]);
  assert.equal(inReport.length, 8); assert.equal(new Set(inReport).size, 8);
  assert.deepEqual([...items.keys()].sort(), [...inReport].sort());
  for (const id of Object.values(ID)) assert.ok(items.has(id), id);
  assert.equal(items.get(ID.two).weight, 2, '한 줄에 조가 둘이면 두 곳');
  assert.equal(items.get(ID.two).label, '대전광역시 건축 조례 제43조·제44조');
  assert.deepEqual([items.get(ID.guide).bucket, items.get(ID.renamed).bucket, items.get(ID.gap).bucket, items.get(ID.ministry).bucket, items.get(ID.fine).bucket], ['medium', 'high', 'must', 'terms', 'self']);
  // 근거 판: 인용 점검·위임 공백·과태료(법 상한)는 그 법령, 옛 중앙부처 이름은 그 자치법규
  assert.deepEqual(items.get(ID.renamed).basis.map((b) => [b.t, b.name, b.v]), [['law', '녹색건축물 조성 지원법', 'm1002'], ['law', '녹색건축법', 'm1002']]);
  assert.deepEqual(items.get(ID.guide).basis, [{ t: 'law', name: '공영주차장 운영 지침', v: 'none' }], '법제처에 없는 것도 “없음”이라는 판으로 안다');
  assert.deepEqual(items.get(ID.fine).basis.map((b) => [b.name, b.v]), [['주차장법', 'm1004']]);
  assert.deepEqual(items.get(ID.ministry).basis, [{ t: 'ord', name: OLD.name, v: 'o530' }]);
  // 자치법규가 개정돼 일련번호가 바뀌어도 같은 항목, 조 묶음이 달라지면 다른 항목(해제가 이어지지 않고 다시 보인다)
  assert.equal(issueItemId('renamed', { ...BUILD, mst: '999' }, '녹색건축물 조성 지원법', ['제24조']), ID.renamed);
  assert.notEqual(issueItemId('missingPart', BUILD, '건축법 시행령', ['제43조']), ID.two);
  // 판 정보가 없는 예전 결과 — 모두 ‘판을 알 수 없음’
  assert.equal(itemsOf(result({ lawVersions: undefined })).get(ID.renamed).basis[0].v, null);
  // 보고서에 상태를 넣을 자리와 ‘검토 완료(해당 없음)’ 묶음이 있고, 원 판정 숫자는 그대로
  assert.ok(html.includes(OPINION_SLOT)); assert.match(html, /id="t-done" hidden/); assert.match(html, /id="opLine" hidden/); assert.match(html, /id="opDoneList"/);
  // 세 칸 숫자 = 항목 무게의 합 = 의견 항목(itemsOf)의 칸별 무게 — 보고서와 의견 쪽 셈이 같은 규칙(src/checkup/bucket.js)을 쓴다
  const byB = [...items.values()].reduce((m, it) => { m[it.b3] += it.weight; return m; }, { 1: 0, 2: 0, 3: 0 });
  assert.deepEqual(reportCounts(html), byB); assert.deepEqual(sumByBucket(reportItems(html)), byB);
  assert.equal(byB[1] + byB[2] + byB[3], sourceCount(r).total, '어떤 줄도 빠지지 않는다');
  // 해제된 항목은 ‘검토 끝낸 것’으로 옮기고, 숫자는 남은 항목으로 다시 센다
  assert.match(html, /list\.append\(node\)/); assert.match(html, /querySelectorAll\('\[data-cnt\]'\)/);
  assert.ok(!/문제 아님|문제없음/.test(html), '단정하는 말투를 쓰지 않는다');
});

test('검진 결과에 싣는 판 식별값: 법령은 일련번호, 없는 이름은 none, 조회에 실패한 이름은 싣지 않는다', () => {
  const V = lawVersions(new Map([['가법', { law: { mst: 7, name: '가 법', effective: '2026-01-01' } }], ['없는법', null], ['실패', { failed: true }], ['우리조례', { local: { mst: 9 }, own: true }], ['없는조례', { local: null, own: true }], ['고시', { admin: true }]]),
    [{ c: { name: '가법', display: '가 법' } }], new Map([[{}, { law: { mst: 8, name: '오기 법' } }]]), [{ mst: 11, name: '가 법 시행령', effective: '2026-02-02' }]);
  assert.deepEqual(V, { 가법: { v: 'm7', eff: '2026-01-01' }, 없는법: { v: 'none' }, 우리조례: { v: 'o9' }, 없는조례: { v: 'none' }, 고시: { v: 'admin' }, 오기법: { v: 'm8' }, 가법시행령: { v: 'm11', eff: '2026-02-02' } });
});

test('의견: 로그인 없이, 사유 4가지 + 한 줄 설명(200자) + 부서명(선택 30자). 가려서 저장하고 같은 항목은 묶인다', () => {
  const dir = freshDir(), items = itemsOf(result());
  assert.deepEqual(Object.values(OP.REASONS), ['우리 기관 사정에 해당 없음', '시스템이 잘못 읽음', '이미 개정 추진 중', '기타']);
  const e = submitOpinion(ORG, op(ID.guide, '시 내부 지침입니다. 문의 042-270-1234 hong@korea.kr', { dept: '교통정책과' }), { items, dir });
  assert.equal(e.kind, 'opinion'); assert.equal(e.seq, 1); assert.equal(e.who, '교통정책과'); assert.equal(e.label, '대전광역시 주차장 설치 및 관리 조례 제7조');
  assert.equal(e.text, '시 내부 지침입니다. 문의 [전화번호 가림] [전자우편 가림]');
  assert.equal(submitOpinion(ORG, op(ID.guide, '지금도 쓰고 있습니다.', { reason: 'misread' }), { items, dir }).who, '익명');
  // 받지 않는 것
  assert.throws(() => submitOpinion(ORG, op('n0000000000'), { items, dir }), /없는 항목/);
  assert.throws(() => submitOpinion(ORG, op(issueItemId('renamed', BUILD, '없는 법', ['제1조'])), { items, dir }), /없는 항목/, '지금 검진에 없는 열쇠로는 쌓이지 않는다');
  assert.throws(() => submitOpinion(ORG, { item: ID.guide, reason: 'x', text: '가' }, { items, dir }), /사유를 골라/);
  assert.throws(() => submitOpinion(ORG, op(ID.guide, '   '), { items, dir }), /한 줄 설명을 적어/);
  assert.throws(() => submitOpinion(ORG, op(ID.guide, '가'.repeat(LIMITS.text + 1)), { items, dir }), /200자까지/);
  assert.throws(() => submitOpinion(ORG, op(ID.guide, '가', { dept: '과'.repeat(LIMITS.dept + 1) }), { items, dir }), /30자까지/);
  assert.throws(() => submitOpinion(ORG, op(ID.guide, '지금도 쓰고 있습니다.', { reason: 'misread' }), { items, dir }), /같은 의견/);
  assert.throws(() => submitOpinion(ORG, null, { items, dir }), /없는 항목/);
  const s = stateFor(ORG, { dir }).get(ID.guide);
  assert.equal(s.opinions.length, 2); assert.ok(s.opinions.every((o) => o.status === 'wait')); assert.equal(s.released, null);
  assert.equal(overlayFor(ORG, result(), { dir }).items[ID.guide].n, 2, '같은 항목 의견은 묶어 “의견 2건”');
  // 익명 의견만으로는 아무것도 바뀌지 않는다
  assert.deepEqual(overlayFor(ORG, result(), { dir }).minus, {}); assert.equal(overlayFor(ORG, result(), { dir }).pending, 2);
  // 접속 주소 같은 것은 적지 않는다
  assert.deepEqual(Object.keys(readEvents(ORG, { dir })[0]).sort(), ['at', 'item', 'kind', 'label', 'org', 'reason', 'seq', 'text', 'who']);
  // 한 항목에 쌓이는 대기 의견에는 상한이 있다
  for (let i = 2; i < LIMITS.perItem; i++) submitOpinion(ORG, op(ID.guide, `의견 ${i}`), { items, dir });
  assert.throws(() => submitOpinion(ORG, op(ID.guide, '하나 더'), { items, dir }), /이미 많습니다/);
});

test('총괄 결정: 해제·반려·되돌리기 모두 사유를 꼭 적고 이름이 남는다. 해제해도 지우지 않고 숫자에서만 뺀다', () => {
  const dir = freshDir(), r = result(), items = itemsOf(r), who = '김총괄';
  submitOpinion(ORG, op(ID.guide), { items, dir });
  submitOpinion(ORG, op(ID.two, '같은 호를 가리킵니다.', { reason: 'misread' }), { items, dir });
  submitOpinion(ORG, op(ID.renamed, '12월 정례회에 개정안을 올렸습니다.', { reason: 'progress' }), { items, dir });
  assert.throws(() => decide(ORG, { item: ID.guide, action: 'approve', why: ' ' }, { who, items, dir }), /검토 사유를 적어/);
  assert.throws(() => decide(ORG, { item: ID.guide, action: 'reject' }, { who, items, dir }), /검토 사유를 적어/);
  assert.throws(() => decide(ORG, { item: ID.guide, action: 'approve', why: '확인함' }, { who: '', items, dir }), /이름이 없습니다/);
  assert.throws(() => decide(ORG, { item: ID.guide, action: 'delete', why: '확인함' }, { who, items, dir }), /알 수 없는 결정/);
  assert.throws(() => decide(ORG, { item: ID.gap, action: 'approve', why: '확인함' }, { who, items, dir }), /기다리는 의견이 없습니다/, '의견 없이 바로 해제하지 않는다');
  // 해제 — 근거 판과 이름·사유가 이력에 남는다
  const a = decide(ORG, { item: ID.guide, action: 'approve', why: '시가 정한 내부 지침으로 확인함. 담당 010-1234-5678' }, { who, items, asOf: r.judgedAt, dir });
  assert.equal(a.event.kind, 'approve'); assert.equal(a.event.who, '김총괄'); assert.equal(a.event.why, '시가 정한 내부 지침으로 확인함. 담당 [전화번호 가림]');
  assert.deepEqual(a.event.basis, [{ t: 'law', name: '공영주차장 운영 지침', v: 'none' }]); assert.equal(a.note, undefined);
  decide(ORG, { item: ID.two, action: 'approve', why: '줄 바뀜 때문에 잘못 읽음' }, { who, items, dir });
  // 반려 — 항목은 그대로
  assert.equal(decide(ORG, { item: ID.renamed, action: 'reject', why: '이름이 바뀐 것이 맞아 개정이 필요함' }, { who, items, dir }).event.kind, 'reject');
  const o = overlayFor(ORG, r, { dir });
  assert.deepEqual(o.minus, { medium: 3 }, '확인할 곳에서 1곳 + 2곳을 뺀다 — 원 판정(검진 결과)은 손대지 않는다');
  assert.equal(Object.values(o.minus3).reduce((a, b) => a + b, 0), 3, '세 칸 숫자에서도 같은 3건을 뺀다');
  assert.equal(Object.values(o.minus3).reduce((a, b) => a + b, 0), 3, '세 칸 숫자에서도 같은 3건을 뺀다');
  assert.equal(Object.values(o.minus3).reduce((a, b) => a + b, 0), 3, '세 칸 숫자에서도 같은 3건을 뺀다');
  assert.equal(Object.values(o.minus3).reduce((a, b) => a + b, 0), 3, '세 칸 숫자에서도 같은 3건을 뺀다');
  assert.equal(o.done, 3); assert.equal(o.pending, 0);
  assert.equal(o.items[ID.guide].done.why, '시가 정한 내부 지침으로 확인함. 담당 [전화번호 가림]'); assert.equal(o.items[ID.guide].done.who, '김총괄');
  assert.equal(o.items[ID.renamed], undefined, '반려된 항목은 겹칠 것이 없다(그대로 보임)');
  assert.equal(r.summary.medium, 3); assert.equal(r.issues.length, 5, '검진 결과는 그대로');
  // 해제된 항목에는 새 의견·중복 결정을 받지 않는다
  assert.throws(() => submitOpinion(ORG, op(ID.guide, '또'), { items, dir }), /이미 검토 완료/);
  assert.throws(() => decide(ORG, { item: ID.guide, action: 'approve', why: '또' }, { who, items, dir }), /이미 검토 완료/);
  // 목록 — 해제된 항목도 사유·날짜와 함께 계속 보인다
  const list = listFor(ORG, { items, dir });
  const g = list.find((x) => x.id === ID.guide);
  assert.equal(g.status, 'released'); assert.equal(g.released.who, '김총괄'); assert.equal(g.opinions[0].status, 'approved'); assert.equal(g.present, true);
  assert.equal(list.find((x) => x.id === ID.renamed).opinions[0].status, 'rejected'); assert.equal(list.find((x) => x.id === ID.renamed).status, 'open');
  // 되돌리기 — 사유 필수, 다시 위로 올라오고 이력에 남는다
  assert.throws(() => decide(ORG, { item: ID.two, action: 'undo', why: '' }, { who, items, dir }), /검토 사유를 적어/);
  assert.throws(() => decide(ORG, { item: ID.renamed, action: 'undo', why: '잘못' }, { who, items, dir }), /해제된 항목이 아닙니다/);
  decide(ORG, { item: ID.two, action: 'undo', why: '다른 항목을 잘못 눌러 되돌림' }, { who, items, dir });
  const o2 = overlayFor(ORG, r, { dir });
  assert.deepEqual(o2.minus, { medium: 1 }); assert.equal(o2.items[ID.two].back.kind, 'undo'); assert.equal(o2.items[ID.two].done, undefined);
  assert.deepEqual(logRows(ORG, { dir }).map((x) => x.kindLabel), ['되돌림', '반려', '해제 승인', '해제 승인', '의견 제출', '의견 제출', '의견 제출']);
  assert.deepEqual(logRows(ORG, { dir, kind: 'approve' }).map((x) => x.who), ['김총괄', '김총괄']);
  assert.equal(logRows(ORG, { dir, kind: 'opinion' })[0].why, '이미 개정 추진 중. 12월 정례회에 개정안을 올렸습니다.');
});

test('이력은 덧붙이기만: 고치거나 지우는 함수가 없고, 파일의 앞 줄은 그대로 남는다', () => {
  const dir = freshDir(), items = itemsOf(result());
  const file = path.join(dir, ORG, 'events.jsonl');
  submitOpinion(ORG, op(ID.guide), { items, dir });
  const first = fs.readFileSync(file, 'utf8');
  decide(ORG, { item: ID.guide, action: 'approve', why: '확인함' }, { who: '김총괄', items, dir });
  decide(ORG, { item: ID.guide, action: 'undo', why: '되돌림' }, { who: '김총괄', items, dir });
  const all = fs.readFileSync(file, 'utf8');
  assert.ok(all.startsWith(first)); assert.equal(all.trim().split('\n').length, 3);
  assert.deepEqual(readEvents(ORG, { dir }).map((e) => e.seq), [1, 2, 3]);
  assert.ok(!Object.keys(OP).some((k) => /delete|remove|update|edit|clear|write/i.test(k)), `고치기·지우기 함수: ${Object.keys(OP)}`);
  const src = fs.readFileSync(path.join(ROOT, 'src', 'opinions.js'), 'utf8');
  assert.ok(!/writeFileSync|rmSync|unlinkSync|truncate|renameSync/.test(src), '이력 파일을 덮어쓰거나 지우는 코드가 없다');
  // 깨진 줄(반쯤 쓰인 줄)은 건너뛴다
  fs.appendFileSync(file, '{"seq":4,"kind":"opin');
  assert.equal(readEvents(ORG, { dir }).length, 3);
});

test('자동 되살림: 해제 당시 근거 법령의 판과 지금이 다르면 해제를 풀고, 검진 규칙만 바뀐 것은 해제를 유지한다', () => {
  const dir = freshDir(), r = result(), items = itemsOf(r), who = '김총괄';
  for (const id of [ID.two, ID.gap, ID.ministry, ID.fine, ID.guide]) { submitOpinion(ORG, op(id), { items, dir }); decide(ORG, { item: id, action: 'approve', why: '확인함' }, { who, items, asOf: r.judgedAt, dir }); }
  assert.equal(overlayFor(ORG, r, { dir }).done, 6);
  // ① 같은 법령 판으로 다시 검진(규칙만 바뀌어 다른 항목이 늘거나 줄어도) — 해제 유지, 이력에도 남기지 않는다
  const rules = result(); rules.issues.pop(); rules.gaps.push(gap('새 법', '제1조'));
  assert.deepEqual(syncRevive(ORG, rules, { dir }), []);
  assert.equal(readEvents(ORG, { dir }).filter((e) => e.kind === 'revive').length, 0);
  assert.ok(stateFor(ORG, { dir }).get(ID.guide).released, '지금 검진에 없는 항목의 해제도 그대로 둔다');
  // ② 「건축법 시행령」이 개정됨(일련번호가 바뀜) — 그 법에 기댄 항목만 다시 올린다
  const amended = result({ lawVersions: { ...VERS, 건축법시행령: { v: 'm2001', eff: '2026-12-01' } } });
  const back = syncRevive(ORG, amended, { dir });
  assert.deepEqual(back.map((e) => [e.kind, e.item, e.who]), [['revive', ID.two, '시스템']]);
  assert.equal(back[0].why, '상위법 개정으로 다시 올림 — 근거 법령 「건축법 시행령」이(가) 바뀜(2026. 12. 1. 시행)');
  const o = overlayFor(ORG, amended, { dir });
  assert.equal(o.items[ID.two].done, undefined); assert.equal(o.items[ID.two].back.kind, 'revive'); assert.match(o.items[ID.two].back.why, /^상위법 개정으로 다시 올림/);
  assert.equal(o.done, 4, '다른 항목의 해제는 그대로');
  assert.equal(logRows(ORG, { dir })[0].kindLabel, '자동 되살림');
  assert.deepEqual(syncRevive(ORG, amended, { dir }), [], '한 번만 되살린다');
  // 되살아난 항목은 지난 의견·해제 사유가 남아 있고, 새 의견을 받아 다시 검토할 수 있다
  const it = listFor(ORG, { items: itemsOf(amended), dir }).find((x) => x.id === ID.two);
  assert.equal(it.status, 'open'); assert.equal(it.opinions[0].status, 'approved'); assert.equal(it.back.kind, 'revive');
  submitOpinion(ORG, op(ID.two, '개정 뒤에도 같은 호입니다.'), { items: itemsOf(amended), dir });
  decide(ORG, { item: ID.two, action: 'approve', why: '개정 조문으로 다시 확인함' }, { who, items: itemsOf(amended), asOf: amended.judgedAt, dir });
  assert.deepEqual(syncRevive(ORG, amended, { dir }), [], '새 판으로 다시 해제한 것은 유지');
  // ③ 판을 알 수 없으면(조회 실패로 판 정보가 빠짐) 해제를 유지하지 않고 되살린다 — 놓침 금지
  const lost = result({ lawVersions: { ...VERS, 건축법시행령: { v: 'm2001' }, 지방공무원법: undefined } });
  assert.deepEqual(syncRevive(ORG, lost, { dir }).map((e) => [e.item, e.why]), [[ID.gap, '근거 법령 「지방공무원법」의 판을 확인할 수 없어 다시 올림']]);
  // ④ 법제처에 없던 지침이 등록됨(none → 일련번호)도 판이 바뀐 것
  const found = result({ lawVersions: { ...VERS, 건축법시행령: { v: 'm2001' }, 공영주차장운영지침: { v: 'm3001' } } });
  assert.deepEqual(syncRevive(ORG, found, { dir }).map((e) => e.item), [ID.guide]);
  // ⑤ 옛 중앙부처 이름처럼 상위법이 없는 항목은 그 자치법규가 개정되면 다시 올린다 (열쇠는 이름으로 만들어 그대로 이어진다)
  const ordChanged = result({ lawVersions: { ...VERS, 건축법시행령: { v: 'm2001' } } });
  ordChanged.terms[0].ordinance = { ...OLD, mst: '531' };
  assert.deepEqual(syncRevive(ORG, ordChanged, { dir }).map((e) => [e.item, e.why]), [[ID.ministry, `자치법규 「${OLD.name}」이(가) 개정되어 다시 올림`]]);
  // ⑥ 해제할 때 본 결과보다 옛 결과로는 따지지 않는다(지난 작업을 다시 열어도 되살아나지 않게)
  const older = result({ date: '2020-01-01', judgedAt: '2020-01-01', lawVersions: { ...VERS, 주차장법: { v: 'm0001' } } });
  assert.deepEqual(syncRevive(ORG, older, { dir }), []);
  assert.ok(stateFor(ORG, { dir }).get(ID.fine).released);
});

test('판을 모른 채 해제하면 알려 주고, 다음 검진에서 되살린다', () => {
  const dir = freshDir(), r = result({ lawVersions: undefined }), items = itemsOf(r);
  submitOpinion(ORG, op(ID.renamed), { items, dir });
  const a = decide(ORG, { item: ID.renamed, action: 'approve', why: '확인함' }, { who: '김총괄', items, dir });
  assert.match(a.note, /판을 확인할 수 없는 항목/);
  assert.deepEqual(syncRevive(ORG, result(), { dir }).map((e) => e.why), ['근거 법령 「녹색건축물 조성 지원법」의 판을 확인할 수 없어 다시 올림']);
  assert.deepEqual(basisChanged([], [{ t: 'law', name: '가', v: 'm1' }]), { name: '', t: 'law', unknown: true });
  assert.equal(basisChanged([{ t: 'law', name: '가 법', v: 'm1' }], [{ t: 'law', name: '가법', v: 'm1' }]), null);
});

test('전송 횟수 제한: 같은 접속지에서 1분 10건·하루 100건까지, 다른 접속지는 따로 센다', () => {
  rateReset();
  const t0 = 1_800_000_000_000;
  for (let i = 0; i < 10; i++) assert.equal(rateOk('10.0.0.1', t0 + i), true);
  assert.equal(rateOk('10.0.0.1', t0 + 20), false);
  assert.equal(rateOk('10.0.0.2', t0 + 20), true);
  assert.equal(rateOk('10.0.0.1', t0 + 61_000), true, '1분 뒤에는 다시 받는다');
  rateReset();
  let ok = 0;
  for (let i = 0; i < 130; i++) if (rateOk('10.0.0.3', t0 + i * 61_000 / 9)) ok++;
  assert.equal(ok, 100, '하루 100건');
  rateReset();
});

test('내려받기(CSV)·보고서 겹치기: 수식으로 읽힐 첫 글자는 무력화하고, 받은 글은 스크립트로 풀리지 않게 넣는다', () => {
  const csv = toCsv([{ at: '2026-11-30T00:02:00.000Z', kindLabel: '의견 제출', label: '=HYPERLINK("x")', who: '+과', why: '-1+1 "따옴표"' }, { at: '2026-11-30T00:03:00.000Z', kindLabel: '반려', label: '건축 조례 제24조', who: '@김', why: '보통 글' }]);
  assert.equal(csv.charCodeAt(0), 0xfeff, '엑셀이 한글을 읽게 BOM');
  const lines = csv.slice(1).trim().split('\r\n');
  assert.equal(lines[0], '"언제","종류","항목","누가","사유"');
  assert.equal(lines[1], `"2026-11-30 09:02","의견 제출","'=HYPERLINK(""x"")","'+과","'-1+1 ""따옴표"""`);
  assert.equal(lines[2], `"2026-11-30 09:03","반려","건축 조례 제24조","'@김","보통 글"`);
  const html = injectOpinions(`<p>${OPINION_SLOT}</p>`, { org: ORG, items: { a: { done: { why: '</script><img src=x onerror=alert(1)>' } } } });
  assert.ok(!html.includes('</script><img')); assert.ok(html.includes('\\u003c/script>\\u003cimg'));
  assert.equal(injectOpinions('<p>예전 보고서</p>', { org: ORG, items: {} }), '<p>예전 보고서</p>', '자리가 없는 예전 보고서는 그대로');
  assert.equal(injectOpinions(`<p>${OPINION_SLOT}</p>`, null), `<p>${OPINION_SLOT}</p>`);
});

/* ── 서버 주소: 의견은 누구나, 결정은 관리자 암호로 연 사람만 ── */
let base, child, logs = '';
const JOB = 'ab12cd34ef', ADMIN = `test-${Math.random().toString(36).slice(2)}-key`;
const dirs = { jobs: path.join(tmp, 'jobs'), op: path.join(tmp, 'server-opinions'), hist: path.join(tmp, 'hist') };
const REPORT = `대전광역시_조례건강검진_${kstToday()}.html`;
before(async () => {
  const r = result(), out = path.join(dirs.jobs, JOB, 'output');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'checkup.json'), JSON.stringify(r));
  fs.writeFileSync(path.join(out, REPORT), renderCheckupReport(r));
  fs.writeFileSync(path.join(dirs.jobs, JOB, 'job.json'), JSON.stringify({ id: JOB, type: 'checkup', title: '대전광역시 조례 건강검진', org: ORG, status: 'done', log: [], result: { report: `/jobs/${JOB}/${REPORT}`, checkup: {} }, error: null, started: Date.now() - 1000, finished: Date.now() }));
  const port = await new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['src/server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', OPEN_BROWSER: '', LAW_OFFLINE: '1', LAW_OC: '', ELIS: '0', AI_MODE: 'off', LLM_REPLAY: '', LLM_RECORD: '', ADMIN_KEY: ADMIN, JURISDICTION: ORG, JOBS_DIR: dirs.jobs, STATS_HISTORY_DIR: dirs.hist, OPINIONS_DIR: dirs.op, ORG_SETTINGS_FILE: path.join(tmp, 'org-settings.json') } });
  child.stdout.on('data', (d) => { logs += d; }); child.stderr.on('data', (d) => { logs += d; });
  for (let i = 0; i < 150; i++) { try { await fetch(`${base}/api/status`); return; } catch { await new Promise((r2) => setTimeout(r2, 100)); } }
  throw new Error(`서버가 켜지지 않았습니다\n${logs}`);
});
after(async () => { child?.kill(); await new Promise((r) => (child ? child.once('exit', r) : r())); });
async function request(method, p, options = {}) {
  try {
    const r = await fetch(base + p, { ...options, method });
    return { code: r.status, type: r.headers.get('content-type'), text: await r.text() };
  } catch (error) {
    const code = error.cause?.code ?? error.code ?? error.message;
    throw new Error(`${method} ${p.split('?')[0]}: 연결 실패 (${code})`, { cause: error });
  }
}
const get = (p, headers = {}) => request('GET', p, { headers });
const json = async (p, headers) => { const r = await get(p, headers); return { code: r.code, ...JSON.parse(r.text) }; };
const post = async (p, body, headers = {}) => {
  const r = await request('POST', p, { headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  return { code: r.code, ...JSON.parse(r.text) };
};

test('서버: 의견 보내기 → 총괄 해제 → 보고서·숫자에 반영 → 기록·내려받기, 권한 없는 결정과 고치기·지우기는 막힌다', async () => {
  const empty = await json('/api/opinions');
  assert.equal(empty.org, ORG); assert.deepEqual(empty.items, []); assert.equal(empty.adminEnabled, true); assert.deepEqual(empty.limits, { text: 200, dept: 30, why: 200 });
  // 보고서에서 고른 항목 하나 — 의견이 아직 없어도 상세를 준다
  const one = await json(`/api/opinions?item=${ID.guide}`);
  assert.equal(one.items[0].label, '대전광역시 주차장 설치 및 관리 조례 제7조'); assert.equal(one.items[0].present, true); assert.equal(one.items[0].dept, '교통정책과');
  // 의견 — 로그인 없이. 스크립트 글자는 글자로만 저장된다
  const XSS = '<script>alert(1)</script> 내부 지침입니다';
  assert.equal((await post('/api/opinions', op(ID.guide, XSS, { dept: '교통정책과' }))).code, 200);
  assert.equal((await post('/api/opinions', op(ID.two, '같은 호입니다. 문의 042-270-1234'))).code, 200);
  assert.equal((await post('/api/opinions', op('n0000000000'))).code, 400);
  assert.equal((await post('/api/opinions', op(ID.guide, '가'.repeat(201)))).code, 400);
  assert.equal((await post('/api/opinions', JSON.stringify({ ...op(ID.guide), pad: 'x'.repeat(5000) }))).code, 400, '본문 4KB 제한');
  // 다른 출처는 본문을 읽기 전에 거절한다. 출처 차단 시험에는 본문을 보내지 않는다.
  assert.equal((await post('/api/opinions', undefined, { origin: 'https://evil.example' })).code, 403, '다른 사이트에서 온 요청은 받지 않는다');
  // 결정은 관리자 세션만
  assert.equal((await post('/api/opinions/decide', { item: ID.guide, action: 'approve', why: '확인함' })).code, 401);
  assert.equal((await post('/api/opinions/decide', { item: ID.guide, action: 'approve', why: '확인함' }, { 'x-admin-token': 'f'.repeat(48) })).code, 401);
  assert.equal((await post('/api/admin/login', { key: 'wrong', who: '김총괄' })).code, 401);
  const ses = await post('/api/admin/login', { key: ADMIN, who: '김총괄' });
  assert.equal(ses.code, 200);
  const T = { 'x-admin-token': ses.token };
  assert.equal((await post('/api/opinions/decide', { item: ID.guide, action: 'approve', why: '' }, T)).code, 400, '사유 없이 해제하지 못한다');
  assert.equal((await post('/api/opinions/decide', { item: ID.guide, action: 'approve', why: '시가 정한 내부 지침으로 확인함' }, T)).code, 200);
  // 보고서: 파일은 원 판정 그대로이고, 내보낼 때만 지금 상태를 겹친다
  const page = await get(`/jobs/${JOB}/${encodeURIComponent(REPORT)}`);
  assert.equal(page.code, 200); assert.match(page.type, /text\/html/);
  const data = JSON.parse(page.text.match(/<script id="opData" type="application\/json">(.*?)<\/script>/s)[1]);
  assert.equal(data.org, ORG); assert.deepEqual(data.minus, { medium: 1 }); assert.equal(data.done, 1); assert.equal(data.pending, 1);
  assert.equal(data.items[ID.guide].done.who, '김총괄'); assert.equal(data.items[ID.two].n, 1);
  assert.ok(page.text.includes(`data-op="${ID.guide}"`), '해제해도 줄은 보고서에 그대로 있다');
  assert.ok(!page.text.includes('<script>alert(1)'));
  assert.ok(fs.readFileSync(path.join(dirs.jobs, JOB, 'output', REPORT), 'utf8').includes(OPINION_SLOT), '저장된 보고서 파일은 바뀌지 않는다');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dirs.jobs, JOB, 'output', 'checkup.json'), 'utf8')).summary, result().summary, '검진 결과(원 판정)도 그대로');
  // 화면 숫자 칸이 묻는 뺄 곳 수
  const sum = await json(`/api/opinions/summary?job=${JOB}`);
  assert.deepEqual({ minus: sum.minus, done: sum.done, pending: sum.pending }, { minus: { medium: 1 }, done: 1, pending: 1 });
  // 목록·기록 — 누구나 본다
  const list = await json('/api/opinions');
  assert.equal(list.items.find((x) => x.id === ID.guide).status, 'released'); assert.equal(list.items.find((x) => x.id === ID.guide).opinions[0].text, XSS);
  assert.equal(list.items.find((x) => x.id === ID.two).opinions[0].text, '같은 호입니다. 문의 [전화번호 가림]');
  const log = await json('/api/opinions/log');
  assert.deepEqual(log.rows.map((x) => [x.kindLabel, x.who]), [['해제 승인', '김총괄'], ['의견 제출', '익명'], ['의견 제출', '교통정책과']]);
  assert.deepEqual((await json('/api/opinions/log?kind=approve')).rows.length, 1);
  const csv = await get(`/api/opinions/log.csv?kind=opinion&org=${encodeURIComponent(ORG)}`);
  assert.match(csv.type, /text\/csv/); assert.equal(csv.text.trim().split('\r\n').length, 3);
  // 되돌리기 — 사유 필수
  assert.equal((await post('/api/opinions/decide', { item: ID.guide, action: 'undo', why: '' }, T)).code, 400);
  assert.equal((await post('/api/opinions/decide', { item: ID.guide, action: 'undo', why: '잘못 눌러 되돌림' }, T)).code, 200);
  assert.deepEqual((await json(`/api/opinions/summary?job=${JOB}`)).minus, {});
  // 고치기·지우기 주소는 없다
  for (const m of ['DELETE', 'PUT', 'PATCH']) {
    const r = await request(m, '/api/opinions/log', { headers: { 'content-type': 'application/json', ...T } });
    assert.ok([404, 405].includes(r.code), `${m} ${r.code}`);
  }
  assert.equal((await post('/api/opinions/edit', { seq: 1 }, T)).code, 404);
  // 이력 파일은 out/ 아래(시험은 임시 폴더) 한 곳, 접속 주소는 없다
  const raw = fs.readFileSync(path.join(dirs.op, ORG, 'events.jsonl'), 'utf8');
  assert.equal(raw.trim().split('\n').length, 4); assert.ok(!raw.includes('127.0.0.1'));
  // 의견 화면 파일이 있다
  assert.equal((await get('/opinions.html')).code, 200); assert.equal((await get('/opinions.js')).code, 200);
});

test('서버: 같은 접속지에서 잦은 전송은 429로 돌려보낸다', async () => {
  let limited = 0, sent = 0;
  for (let i = 0; i < 12; i++) { const r = await post('/api/opinions', op(ID.gap, `되풀이 ${i}`)); if (r.code === 429) limited++; else if (r.code === 200) sent++; }
  assert.ok(limited >= 2, `429 ${limited}번`); assert.ok(sent <= 10);
  assert.match((await post('/api/opinions', op(ID.gap, '또'))).error, /너무 자주/);
});
