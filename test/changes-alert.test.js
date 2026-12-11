/**
 * 바뀐 것 알림 — 검진 기록(out/stats/history)을 남기고 지난 검진과 견줘 새로 생긴 곳·해결된 곳을 찾는다 (src/checkup/history.js)
 * 기록 쓰기·오래된 것 지우기, 견주기(새로·해결·법령별 묶음), 기록이 없을 때, 보고서의 ‘새로’ 표시·거르기, 알림판 자료(/api/changes)
 * 최근 7일 누적(weeklyChanges): 기준 기록 고르기·처음 나타난 날·까닭 가리기(법령 / 검진 규칙 / 알 수 없음)·같은 날 판정만 다시·놓침 없음
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems } from './_report.js';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { placeKey } from '../src/checkup/index.js';
import { summarize, saveHistory, historyDays, readHistory, previousSummary, diffSummaries, latestChanges, weeklyChanges, stepCause, freshMarks, backfillHistory, changeId, resultDay } from '../src/checkup/history.js';
import { renderCheckupReport } from '../src/report/checkup-html.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'changes-alert-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const freshDir = (n) => { const d = path.join(tmp, n); fs.rmSync(d, { recursive: true, force: true }); return d; };

const TITLE = { renamed: '법령 이름이 바뀜', deletedArticle: '삭제된 조문을 인용', missingPart: '없는 항·호를 인용' };
const issue = (type, ord, mst, art, law, extra = {}) => ({
  type, level: type === 'missingPart' ? 'medium' : 'high', title: TITLE[type], fix: '', law,
  ordinance: { name: ord, mst, link: `https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=${mst}`, department: '', kind: '조례' },
  article: { label: art, title: '목적' }, context: `담당자 홍길동(042-000-0000)이 「${law}」에 따라 정한다.`, ...extra,
});
const gap = (law, label, extra = {}) => ({ type: 'gap', level: 'low', title: '위임', law, link: 'https://www.law.go.kr/x', jo: 1, joSub: 0, label, sentence: '조례로 정한다.', optional: false, residual: false, terms: [], lawRefs: [], citingOrdinances: [], citingCount: 0, citingDepts: [], ...extra });
const result = (date, issues, gaps = [], extra = {}) => {
  const places = (lv) => new Set(issues.filter((x) => x.level === lv).map(placeKey)).size;
  const byType = {}; for (const x of issues) byType[x.type] = new Set(issues.filter((y) => y.type === x.type).map(placeKey)).size;
  return { home: { org: '대전광역시', level: 'sido' }, date, ordinances: 10, citations: 20, laws: 5, issues, gaps, covered: [], errors: [], judgedAt: date,
    summary: { high: places('high'), medium: places('medium'), byType, ordinancesHit: new Set(issues.map((x) => x.ordinance.mst)).size, gaps: gaps.length }, ...extra };
};
const RENAMED = { current: '인구전략기본법', link: 'https://www.law.go.kr/법령/인구전략기본법' };
// 어제: 그대로 남는 곳 1 + 해결될 곳 1 / 오늘: 남는 곳(조례가 개정돼 일련번호만 바뀜) + 같은 법 이름 변경으로 새로 2곳 + 다른 법 1곳
const stay = (mst) => issue('deletedArticle', '대전광역시 기업유치 조례', mst, '제2조', '기초연구진흥법', { where: '제14조의2제1항' });
const yesterday = result('2026-11-26', [stay('100'), issue('missingPart', '대전광역시 건축 조례', '200', '제43조', '건축법 시행령', { where: '제86조제1항' })], [gap('지방공무원법', '제58조'), gap('옛 법', '제3조'), gap('나중 법', '제9조', { optional: true })]);
const today = result('2026-11-27', [
  stay('101'),
  issue('renamed', '대전광역시 노인복지 조례', '300', '제1조', '저출산ㆍ고령사회기본법', RENAMED),
  issue('renamed', '대전광역시 노인복지 조례', '300', '제1조', '저출산ㆍ고령사회기본법', RENAMED), // 한 곳에 줄이 둘
  issue('renamed', '대전광역시 출산장려 조례', '301', '제5조', '저출산ㆍ고령사회기본법', RENAMED),
  issue('missingPart', '대전광역시 교통 조례', '302', '제11조의2', '교통약자법 시행령', { where: '제14조의3제1항' }),
], [gap('지방공무원법', '제58조'), gap('새 법', '제7조'), gap('나중 법', '제9조', { optional: true }), gap('나중 법2', '제1조', { optional: true })]);

test('기록 한 장: 견주는 데 필요한 것만 — 조문 문장(개인정보가 섞일 수 있는 글)은 남기지 않는다', () => {
  const s = summarize(today, { via: 'batch', at: '2026-11-27T05:41:00+09:00' });
  assert.equal(s.org, '대전광역시'); assert.equal(s.day, '2026-11-27'); assert.equal(s.via, 'batch');
  assert.equal(s.issues.length, 4, '한 곳에 줄이 둘이면 하나로(곳 셈과 같게)');
  assert.deepEqual(Object.keys(s.issues[1]).sort(), ['art', 'cur', 'k', 'kind', 'law', 'level', 'link', 'mst', 'olink', 'ord', 'type'].sort());
  assert.equal(s.issues[1].k, placeKey(today.issues[1]));
  assert.deepEqual(s.gaps.map((g) => g.k), ['지방공무원법|제58조', '새 법|제7조'], '“나중에 할 것”(조건부) 위임은 화면 숫자에 없으므로 뺀다');
  const text = JSON.stringify(s);
  assert.ok(!text.includes('홍길동') && !text.includes('042-000-0000') && !text.includes('context'));
  assert.deepEqual(s.counts, { ordinances: 10, high: 3, medium: 1, gaps: 2 });
});

test('기록 쓰기: 날마다 한 장, 같은 날은 덮어쓰고, 오래된 것은 지운다. 저장본 검진은 남기지 않는다', () => {
  const dir = freshDir('h1');
  assert.equal(saveHistory(yesterday, { dir }), true);
  assert.equal(saveHistory(today, { dir }), true);
  assert.deepEqual(historyDays('대전광역시', { dir }), ['2026-11-26', '2026-11-27']);
  assert.ok(fs.existsSync(path.join(dir, '대전광역시', '2026-11-27.json')));
  // 같은 날 다시 검진(화면에서) — 파일은 하나, 나중 것이 남는다
  assert.equal(saveHistory(result('2026-11-27', [stay('101')]), { dir, via: 'job', jobId: 'abc123' }), true);
  assert.deepEqual(historyDays('대전광역시', { dir }), ['2026-11-26', '2026-11-27']);
  const s = readHistory('대전광역시', '2026-11-27', { dir });
  assert.equal(s.via, 'job'); assert.equal(s.jobId, 'abc123'); assert.equal(s.issues.length, 1);
  // 최근 3개만 두기
  for (const d of ['2026-11-20', '2026-11-21', '2026-11-28', '2026-11-29']) saveHistory(result(d, []), { dir, keep: 3 });
  assert.deepEqual(historyDays('대전광역시', { dir }), ['2026-11-27', '2026-11-28', '2026-11-29']);
  // 기본은 30개
  const d30 = freshDir('h30');
  for (let i = 1; i <= 35; i++) saveHistory(result(`2026-${String(Math.ceil(i / 28)).padStart(2, '0')}-${String(((i - 1) % 28) + 1).padStart(2, '0')}`, []), { dir: d30 });
  assert.equal(historyDays('대전광역시', { dir: d30 }).length, 30);
  assert.equal(historyDays('대전광역시', { dir: d30 })[0], '2026-01-06');
  // 법제처 저장본으로만 한 검진·깨진 결과는 남기지 않고, 오류도 내지 않는다
  assert.equal(saveHistory({ ...today, dataSnapshot: '2026-11-02' }, { dir: freshDir('h2') }), false);
  assert.equal(saveHistory(null, { dir }), false);
  assert.equal(saveHistory({ home: {} }, { dir }), false);
  // 판정만 다시(--rejudge)는 검진일이 옛 날짜라 판정한 날로 남긴다
  assert.equal(resultDay({ date: '2026-10-08', judgedAt: '2026-11-27' }), '2026-11-27');
});

test('견주기: 새로 생긴 곳·해결된 곳·위임 공백, 까닭이 된 법령별 묶음', () => {
  const d = diffSummaries(summarize(yesterday), summarize(today));
  assert.equal(d.day, '2026-11-27'); assert.equal(d.prevDay, '2026-11-26');
  assert.deepEqual(d.counts, { newHigh: 2, newMedium: 1, resolved: 1, gapsNew: 1, gapsClosed: 1, total: 6 });
  // 조례가 개정돼 일련번호가 바뀐 곳(100 → 101)은 새로 생긴 곳도 해결된 곳도 아니다
  assert.ok(!d.groups.some((g) => g.law === '기초연구진흥법'));
  assert.ok(!d.resolved.some((x) => x.law === '기초연구진흥법'));
  // 법령별 — 곳이 많은 순
  assert.deepEqual(d.groups.map((g) => [g.law, g.places, g.high, g.medium]), [['저출산ㆍ고령사회기본법', 2, 2, 0], ['교통약자법 시행령', 1, 0, 1]]);
  assert.equal(d.groups[0].reason, '이름이 「인구전략기본법」으로 바뀜');
  assert.equal(d.groups[0].current, '인구전략기본법');
  assert.deepEqual(d.groups[0].items.map((x) => [x.ordinance, x.article]), [['대전광역시 노인복지 조례', '제1조'], ['대전광역시 출산장려 조례', '제5조']]);
  assert.match(d.groups[0].items[0].id, /^n[0-9a-f]{10}$/);
  assert.equal(d.groups[1].reason, '제14조의3제1항 — 지금 법에 없는 항·호');
  assert.deepEqual(d.resolved.map((x) => [x.ordinance, x.article, x.title]), [['대전광역시 건축 조례', '제43조', '없는 항·호를 인용']]);
  assert.deepEqual(d.gapsNew.map((g) => g.law), ['새 법']);
  assert.deepEqual(d.gapsClosed.map((g) => g.law), ['옛 법']);
  assert.deepEqual(d.caution, []);
  // 같은 결과끼리는 달라진 곳이 없다
  const same = diffSummaries(summarize(today), summarize(today));
  assert.equal(same.counts.total, 0); assert.deepEqual(same.groups, []);
  // 판정 규칙이 바뀐 뒤 첫 검진·조회하지 못한 법령이 있던 검진은 알린다
  const a = { ...summarize(yesterday), rules: 'aaa' }, b = { ...summarize(today), rules: 'bbb', lookupErrors: 2 };
  assert.deepEqual(diffSummaries(a, b).caution, ['rules', 'lookup']);
  assert.deepEqual(diffSummaries({ ...a, rules: undefined }, { ...b, lookupErrors: 0 }).caution, [], '지난 기록에 규칙 지문이 없으면(예전 결과) 알리지 않는다');
});

test('기록이 없거나 하나뿐이면 견주지 않고, 깨진 기록이 있어도 멈추지 않는다', () => {
  const dir = freshDir('h3');
  assert.deepEqual(latestChanges('대전광역시', { dir }), { org: '대전광역시', has: false, why: 'none' });
  assert.equal(freshMarks(today, { dir }), null);
  assert.equal(previousSummary('대전광역시', '2026-11-27', { dir }), null);
  saveHistory(today, { dir });
  assert.deepEqual(latestChanges('대전광역시', { dir }), { org: '대전광역시', has: false, why: 'first', day: '2026-11-27' });
  assert.equal(freshMarks(today, { dir }), null, '같은 날 기록은 지난 검진이 아니다');
  // 깨진 파일·다른 파일이 섞여 있어도 건너뛴다
  fs.writeFileSync(path.join(dir, '대전광역시', '2026-11-25.json'), '{깨짐');
  fs.writeFileSync(path.join(dir, '대전광역시', '메모.txt'), 'x');
  assert.equal(latestChanges('대전광역시', { dir }).has, false);
  saveHistory(yesterday, { dir });
  const c = latestChanges('대전광역시', { dir });
  assert.equal(c.has, true); assert.equal(c.prevDay, '2026-11-26'); assert.equal(c.via, 'batch');
  assert.equal(c.counts.newHigh, 2);
  // 가장 최근 것이 깨졌으면 그 앞 것으로
  fs.writeFileSync(path.join(dir, '대전광역시', '2026-11-28.json'), 'null');
  assert.equal(latestChanges('대전광역시', { dir }).day, '2026-11-27');
});

test('예전 결과로 기록 채우기: 기록이 없을 때 한 번 — 화면 검진(out/jobs)과 일괄 검진(out/stats) 결과에서', () => {
  const dir = freshDir('h4'), jobsDir = freshDir('jobs4'), statsDir = freshDir('stats4');
  const put = (id, r) => { fs.mkdirSync(path.join(jobsDir, id, 'output'), { recursive: true }); fs.writeFileSync(path.join(jobsDir, id, 'output', 'checkup.json'), JSON.stringify(r)); };
  put('aaa111', yesterday);
  put('bbb222', { ...today, home: { org: '충청북도', level: 'sido' } }); // 다른 기관
  put('ccc333', { ...today, dataSnapshot: '2026-11-02' }); // 저장본 검진
  fs.mkdirSync(statsDir, { recursive: true });
  fs.writeFileSync(path.join(statsDir, '대전광역시.json'), JSON.stringify(today));
  assert.equal(backfillHistory('대전광역시', { dir, jobsDir, statsDir }), 2);
  assert.deepEqual(historyDays('대전광역시', { dir }), ['2026-11-26', '2026-11-27']);
  assert.equal(readHistory('대전광역시', '2026-11-26', { dir }).jobId, 'aaa111');
  assert.equal(readHistory('대전광역시', '2026-11-26', { dir }).rules, undefined, '예전 결과는 어느 규칙으로 판정했는지 모른다');
  assert.equal(backfillHistory('대전광역시', { dir, jobsDir, statsDir }), 0, '한 번만');
  assert.equal(backfillHistory('세종특별자치시', { dir, jobsDir: path.join(tmp, '없는곳'), statsDir: path.join(tmp, '없는곳') }), 0);
});

test('보고서: 지난 검진에 없던 줄에 ‘새로’ 표시, ‘새로 생긴 것만’ 거르기 — 기록이 없으면 예전 그대로', () => {
  const dir = freshDir('h5');
  saveHistory(yesterday, { dir });
  const marks = freshMarks(today, { dir });
  assert.equal(marks.prevDay, '2026-11-26');
  assert.equal(marks.ids.size, 3); assert.deepEqual([...marks.gaps], ['새 법|제7조']); assert.equal(marks.count, 4);
  assert.equal(marks.ids.get(placeKey(today.issues[1])), changeId({ type: 'renamed', ord: '대전광역시 노인복지 조례', law: '저출산ㆍ고령사회기본법', art: '제1조' }));
  const html = renderCheckupReport(today, { fresh: marks });
  const its = reportItems(html);
  const card = (name) => its.find((x) => x.group === name);
  // 새로 생긴 항목: data-new(새로 생긴 조의 수)·data-ids(알림판에서 그 항목을 여는 이름표)·‘새로’ 꼬리표
  assert.equal(card('대전광역시 노인복지 조례').attrs.new, '1');
  assert.match(card('대전광역시 노인복지 조례').attrs.ids, /^n[0-9a-f]{10}$/);
  assert.ok(card('대전광역시 노인복지 조례').isNew);
  assert.equal(card('대전광역시 교통 조례').attrs.new, '1');
  // 지난 검진에도 있던 항목(일련번호만 바뀜)은 표시 없음
  assert.ok(card('대전광역시 기업유치 조례') && !card('대전광역시 기업유치 조례').isNew && !('new' in card('대전광역시 기업유치 조례').attrs));
  // 위임 공백 — 의무는 ‘고쳐야 할 것’ 칸에, ‘새로’ 표시와 함께
  const gapNew = its.find((x) => x.group === '「새 법」 제7조');
  assert.ok(gapNew.isNew && gapNew.attrs.new === '1' && gapNew.b === 1 && gapNew.kind === '조례 없음');
  assert.ok(!its.find((x) => x.group.startsWith('「지방공무원법」')).isNew);
  // 머리 안내와 거르기 단추
  assert.match(html, /최근 1일\(2026\. 11\. 26\. 검진과 견줌\)<\/b>새로 생긴 곳 <b class="n">4<\/b>곳 —/);
  assert.match(html, /<input type="checkbox" id="newOnly"> 새로 생긴 것만<\/label>/);
  // 거르면 숫자를 다시 센다 — 새로 생긴 조만(data-new), 종이 머리에도 ‘새로 생긴 것만’
  assert.match(html, /\(!fresh \|\| 'new' in it\.dataset\)/);
  assert.match(html, /var any = !!\(dept \|\| q \|\| fresh\)/);
  assert.match(html, /fresh \? \+it\.dataset\.new \|\| 1 : \+it\.dataset\.n \|\| 1/);
  assert.match(html, /fresh && '새로 생긴 것만'/);
  // 알림판에서 넘어온 주소: #new(새로 생긴 것만), #new=이름표(그 항목을 펼쳐 보여 줌)
  assert.match(html, /hs === '#new'/);
  assert.match(html, /hs\.match\(\/\^#new=\(\[a-z0-9\]\+\)\$\/\)/);
  // 인쇄: ‘새로’ 꼬리표는 항목의 조 번호 앞에 있어 종이에도 남는다
  assert.ok(!/@media print\{[^}]*\.nw/.test(html));
  assert.match(html, /\.nw\{[^}]*print-color-adjust:exact/);

  // 한 줄에 조가 여럿이면 그 가운데 새로 생긴 조만 센다
  const two = result('2026-11-27', [issue('renamed', '대전광역시 노인복지 조례', '300', '제1조', '저출산ㆍ고령사회기본법', RENAMED), issue('renamed', '대전광역시 노인복지 조례', '300', '제2조', '저출산ㆍ고령사회기본법', RENAMED), issue('renamed', '대전광역시 노인복지 조례', '300', '제3조', '저출산ㆍ고령사회기본법', RENAMED)]);
  const d2 = freshDir('h6');
  saveHistory(result('2026-11-26', [issue('renamed', '대전광역시 노인복지 조례', '300', '제2조', '저출산ㆍ고령사회기본법', RENAMED)]), { dir: d2 });
  const twoIt = reportItems(renderCheckupReport(two, { fresh: freshMarks(two, { dir: d2 }) }))[0];
  assert.equal(twoIt.attrs.n, '3'); assert.equal(twoIt.attrs.new, '2'); assert.match(twoIt.attrs.ids, /^n[0-9a-f]{10} n[0-9a-f]{10}$/);

  // 견줄 기록이 없으면 표시·단추·안내 줄이 없다(예전 보고서와 같다)
  const plain = renderCheckupReport(today);
  assert.ok(!/data-new=|<em class="nw">|id="newOnly"|<p class="new-line"/.test(plain));
  // 지난 검진과 같으면 안내 줄만 — 거르기 단추는 없다
  const d3 = freshDir('h7');
  saveHistory({ ...today, date: '2026-11-26', judgedAt: '2026-11-26' }, { dir: d3 });
  const same = renderCheckupReport(today, { fresh: freshMarks(today, { dir: d3 }) });
  assert.match(same, /<p class="new-line">.*새로 생긴 곳이 없습니다/);
  assert.ok(!/id="newOnly"|data-new=/.test(same));
});

test('화면: 알림판 ‘바뀐 것’ 칸·건강검진 화면 한 줄·왼쪽 메뉴 숫자가 있고, 달라진 곳이 없으면 칸을 감춘다', () => {
  const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8').replace(/\r\n/g, '\n');
  const index = read('public', 'index.html'), app = read('public', 'app.js'), css = read('public', 'ehojo.css');
  assert.match(index, /<section class="hb-box hb-chg" id="hbChg" aria-labelledby="hbChgT" hidden>/);
  assert.ok(index.indexOf('id="hbChg"') < index.indexOf('class="hb-board"'), '알림판 맨 위(다른 칸보다 앞)');
  assert.match(index, /id="hbChgMore" aria-expanded="false" aria-controls="hbChgFull">자세히</);
  assert.match(index, /<p class="ck-chg" id="ckChg" hidden><\/p>/);
  assert.match(app, /fetch\('\/api\/changes'\)/);
  assert.match(app, /week\.hidden = !changes\?\.counts\.total;/); // 법령 개정 감시 칸 아래 ‘지난 검진과 비교’(2026. 12. 11. 합침)
  assert.match(app, /비교할 지난 검진이 없습니다/);
  assert.match(app, /class="tree-n" aria-hidden="true">\$\{fresh\}<\/span><span class="sr"> — 최근 \$\{changes\.span\}일 새로 생긴 곳 \$\{fresh\}곳<\/span>/);
  // 최근 7일 한 줄(새로 생김 · 해결 · 규칙 개선)과 펼치는 목록 — 알림판과 건강검진 화면 둘 다
  assert.match(app, /새로 생김 <span class="r">\$\{n\.fresh\}<\/span> · 해결 <span class="g">\$\{n\.solved\}<\/span>/);
  assert.match(app, /\(규칙 개선 \$\{n\.rulesNew\}/);
  assert.match(app, /<b>최근 \$\{changes\.span\}일<\/b>/);
  assert.match(app, /기록 \$\{c\.span\}일치/);
  assert.match(app, /<details class="chg-fold"><summary>검진 규칙 개선으로 달라진 곳<b>새로 찾음 \$\{c\.counts\.rulesNew\} · 빠짐 \$\{c\.counts\.rulesGone\}<\/b>/, '규칙 탓은 접어 두되 숫자는 접힌 제목에도 보인다');
  assert.match(app, /const fresh = changes \? changes\.counts\.fresh \+ changes\.counts\.rulesNew : 0;/, '왼쪽 메뉴 숫자는 규칙 개선으로 새로 찾은 곳도 센다');
  assert.match(index, /<div class="chg-full ck-chg-full" id="ckChgFull" hidden><\/div>/);
  assert.match(css, /\.chg-fold>summary\{/);
  assert.match(read('src', 'checkup-batch.js'), /saveHistory\(r, \{ via: 'batch', rejudge \}\)/, '판정만 다시 한 것임을 기록에 남긴다');
  assert.match(css, /\.hb-chg\[hidden\]\{display:none\}/);
});

/* ── 최근 7일 누적 ── 가짜 기록을 여러 날짜로 */
const place = (name, type = 'renamed') => issue(type, `대전광역시 ${name} 조례`, name, '제1조', `${name}법`);
/** 그날 기록 한 장을 바로 써 둔다 (extra: 규칙 지문·자료 날짜 같은 단서) */
const putDay = (dir, day, names, extra = {}, gaps = []) => {
  const s = { ...summarize(result(day, names.map((n) => place(n)), gaps), { via: 'batch', at: `${day}T05:40:00+09:00` }), rules: 'r1', dataMain: day, ...extra };
  fs.mkdirSync(path.join(dir, '대전광역시'), { recursive: true });
  fs.writeFileSync(path.join(dir, '대전광역시', `${day}.json`), JSON.stringify(s));
};
const names = (list) => list.map((x) => x.ordinance.replace(/^대전광역시 | 조례$/g, '')).sort();

test('최근 7일: 7일 전 기록과 견줘 새로 생긴 곳·해결된 곳을 모으고, 처음 나타난 날·없어진 날을 붙인다', () => {
  const dir = freshDir('w1');
  putDay(dir, '2026-11-20', ['늘', '옛']);                // 7일보다 앞 — 보지 않는다
  putDay(dir, '2026-11-23', ['늘', '해결', '깜빡있음']);    // 기준(7일 전)
  putDay(dir, '2026-11-25', ['늘', '해결', '새1', '잠깐'], {}, [gap('새 위임법', '제3조')]);
  putDay(dir, '2026-11-27', ['늘', '새1', '잠깐']);
  putDay(dir, '2026-11-29', ['늘', '새1', '새2', '깜빡있음'], {}, [gap('새 위임법', '제3조')]);
  putDay(dir, '2026-11-30', ['늘', '새1', '새2', '깜빡있음'], {}, [gap('새 위임법', '제3조')]);
  const c = weeklyChanges('대전광역시', { dir });
  assert.equal(c.has, true); assert.equal(c.day, '2026-11-30'); assert.equal(c.baseDay, '2026-11-23');
  assert.equal(c.span, 7); assert.equal(c.short, false); assert.equal(c.records, 5);
  const items = c.groups.flatMap((g) => g.items);
  assert.deepEqual(items.map((x) => [x.ordinance, x.first, x.cause]).sort(), [['대전광역시 새1 조례', '2026-11-25', 'law'], ['대전광역시 새2 조례', '2026-11-29', 'law']]);
  assert.deepEqual(c.resolved.map((x) => [x.ordinance, x.gone, x.cause]), [['대전광역시 해결 조례', '2026-11-27', 'law']]);
  // 위임 공백: 25일에 생겼다가 27일에 없어지고 29일에 다시 — 처음 나타난 날은 이어서 있어 온 첫날
  assert.deepEqual(c.gapsNew.map((g) => [g.law, g.first]), [['새 위임법', '2026-11-29']]);
  // 생겼다가 없어진 것은 숫자에 넣지 않고 따로 / 없어졌다가 되돌아온 것(깜빡있음)은 새로도 해결도 아니다
  assert.deepEqual(c.flicker.map((x) => [x.ordinance, x.first, x.gone]), [['대전광역시 잠깐 조례', '2026-11-25', '2026-11-29']]);
  assert.ok(!JSON.stringify([c.groups, c.resolved]).includes('깜빡있음') && !JSON.stringify(c).includes('옛'));
  assert.deepEqual(c.counts, { fresh: 3, solved: 1, rulesNew: 0, rulesGone: 0, unknown: 0, flicker: 1, newHigh: 2, newMedium: 0, resolved: 1, gapsNew: 1, gapsClosed: 0, total: 5 });
  // 보고서의 ‘새로’도 같은 기준 — 7일 전 기록에 없던 곳
  const marks = freshMarks(result('2026-11-30', ['늘', '새1', '새2', '깜빡있음'].map((n) => place(n)), [gap('새 위임법', '제3조')]), { dir });
  assert.equal(marks.prevDay, '2026-11-23'); assert.equal(marks.span, 7); assert.equal(marks.count, 3); assert.equal(marks.rules, 0);
});

test('최근 7일: 기록이 7일치가 안 되면 있는 만큼(가장 오래된 것 기준), 7일 전 기록이 없으면 그 앞의 가장 가까운 것', () => {
  const a = freshDir('w2');
  putDay(a, '2026-11-28', ['늘']); putDay(a, '2026-11-29', ['늘', '새1']); putDay(a, '2026-11-30', ['늘', '새1', '새2']);
  const c = weeklyChanges('대전광역시', { dir: a });
  assert.equal(c.baseDay, '2026-11-28'); assert.equal(c.span, 2); assert.equal(c.short, true); assert.equal(c.counts.fresh, 2);
  const b = freshDir('w3');
  putDay(b, '2026-11-10', ['늘']); putDay(b, '2026-11-18', ['늘', '새1']); putDay(b, '2026-11-26', ['늘', '새1', '새2']); putDay(b, '2026-11-30', ['늘', '새1', '새2']);
  const d = weeklyChanges('대전광역시', { dir: b });
  assert.equal(d.baseDay, '2026-11-18', '11. 23. 기록이 없으면 그 앞의 가장 가까운 것'); assert.equal(d.span, 12); assert.equal(d.short, false);
  assert.deepEqual(names(d.groups.flatMap((g) => g.items)), ['새2']);
  // 하나뿐이면 견주지 않는다
  const one = freshDir('w4'); putDay(one, '2026-11-30', ['늘']);
  assert.deepEqual(weeklyChanges('대전광역시', { dir: one }), { org: '대전광역시', has: false, why: 'first', day: '2026-11-30' });
});

test('까닭 가리기: 법령·조례가 바뀜 / 검진 규칙이 바뀜 / 알 수 없음', () => {
  const s = (o) => ({ day: '2026-11-30', date: '2026-11-30', dataMain: '2026-11-29', rules: 'r1', counts: { ordinances: 10 }, ...o });
  const p = s({ day: '2026-11-29', date: '2026-11-29' });
  assert.equal(stepCause(p, s({})), 'law', '규칙 지문이 같으면 법령·조례가 바뀐 것');
  assert.equal(stepCause(p, s({ rules: 'r2' })), 'rules', '규칙 지문만 다르고 법제처 자료 날짜가 같으면 규칙이 바뀐 것');
  assert.equal(stepCause(p, s({ rules: 'r2', dataMain: '2026-11-30' })), 'unknown', '규칙도 자료도 바뀌었으면 가릴 수 없다');
  assert.equal(stepCause(p, s({ rules: 'r2', counts: { ordinances: 11 } })), 'unknown', '자치법규 수가 달라졌으면 자료가 같다고 보지 않는다');
  assert.equal(stepCause(s({ ...p, rules: undefined }), s({})), 'unknown', '예전 결과로 채운 기록(규칙 지문 없음)');
  assert.equal(stepCause(p, s({ rejudge: true, date: '2026-11-29' })), 'rules', '판정만 다시(--rejudge) 표시가 있는 기록');
  assert.equal(stepCause(p, s({ date: '2026-11-29', rules: undefined })), 'rules', '표시가 없는 옛 기록 — 검진일이 판정한 날보다 앞서면 판정만 다시 한 것');
  assert.equal(stepCause(s({ ...p, date: '2026-11-20' }), s({ rejudge: true, date: '2026-11-29' })), 'unknown', '지난 기록보다 새 자료로 다시 판정했으면 둘이 겹친다');
  assert.equal(summarize(today, { via: 'batch', rejudge: true }).rejudge, true);
  assert.equal('rejudge' in summarize(today, { via: 'batch', rejudge: false }), false);
  assert.equal(summarize({ ...today, dataTo: '2026-11-27' }).dataTo, '2026-11-27');
});

test('최근 7일: 검진 규칙이 바뀌어 달라진 곳은 따로 묶고, 까닭을 모르면 ‘원인 미상’ — 새로 생긴 곳은 어느 묶음에서도 빠지지 않는다', () => {
  const dir = freshDir('w5');
  putDay(dir, '2026-11-24', ['늘', '오탐', '옛해결'], { rules: undefined });                  // 예전 결과로 채운 기록
  putDay(dir, '2026-11-26', ['늘', '오탐', '미상'], { rules: 'r1' });                          // 지문 없음 → r1: 알 수 없음
  putDay(dir, '2026-11-27', ['늘', '오탐', '미상', '법령'], { rules: 'r1' });                    // 같은 규칙: 법령
  putDay(dir, '2026-11-28', ['늘', '미상', '법령', '규칙'], { rules: 'r2', dataMain: '2026-11-27' }, [gap('규칙 위임법', '제2조')]); // 규칙만 바뀜(자료 그대로)
  putDay(dir, '2026-11-30', ['늘', '미상', '법령', '규칙', '섞임'], { rules: 'r3' }, [gap('규칙 위임법', '제2조')]);              // 규칙도 자료도 바뀜: 알 수 없음
  const c = weeklyChanges('대전광역시', { dir });
  assert.equal(c.baseDay, '2026-11-24'); assert.equal(c.span, 6); assert.equal(c.short, true);
  const items = c.groups.flatMap((g) => g.items);
  assert.deepEqual(items.map((x) => [x.ordinance.split(' ')[1], x.first, x.cause]).sort(), [['미상', '2026-11-26', 'unknown'], ['법령', '2026-11-27', 'law'], ['섞임', '2026-11-30', 'unknown']]);
  assert.deepEqual(c.rules.fresh.map((x) => [x.ordinance.split(' ')[1], x.first]), [['규칙', '2026-11-28']]);
  assert.deepEqual(c.rules.gapsNew.map((g) => [g.law, g.first]), [['규칙 위임법', '2026-11-28']]);
  assert.deepEqual(c.rules.resolved.map((x) => [x.ordinance.split(' ')[1], x.gone]), [['오탐', '2026-11-28']]);
  assert.deepEqual(c.resolved.map((x) => [x.ordinance.split(' ')[1], x.gone, x.cause]), [['옛해결', '2026-11-26', 'unknown']]);
  assert.deepEqual(c.counts, { fresh: 3, solved: 1, rulesNew: 2, rulesGone: 1, unknown: 3, flicker: 0, newHigh: 3, newMedium: 0, resolved: 1, gapsNew: 0, gapsClosed: 0, total: 7 });
  // 놓침 금지: 지금 있고 기준에 없던 곳은 모두 ‘새로 생김’이나 ‘규칙 개선’ 가운데 꼭 한 곳에 든다
  const base = readHistory('대전광역시', '2026-11-24', { dir }), cur = readHistory('대전광역시', '2026-11-30', { dir });
  const expected = cur.issues.filter((x) => !base.issues.some((y) => y.ord === x.ord)).map((x) => x.ord).sort();
  assert.deepEqual([...items, ...c.rules.fresh].map((x) => x.ordinance).sort(), expected);
  assert.equal(c.counts.fresh + c.counts.rulesNew, expected.length + cur.gaps.length);
  // 보고서의 ‘새로’에는 규칙 탓도 함께 들고, 그 수를 따로 적는다
  const r = result('2026-11-30', ['늘', '미상', '법령', '규칙', '섞임'].map((n) => place(n)), [gap('규칙 위임법', '제2조')]);
  const marks = freshMarks(r, { dir });
  assert.equal(marks.count, 5); assert.equal(marks.rules, 2);
  assert.match(renderCheckupReport(r, { fresh: marks }), /최근 6일\(2026\. 11\. 24\. 검진과 견줌\)<\/b>새로 생긴 곳 <b class="n">5<\/b>곳\(검진 규칙 개선으로 찾은 2곳 포함\)/);
});

test('같은 날 판정만 다시(--rejudge)해 기록을 덮어써도 새벽 검진에서 법령 탓으로 생긴 곳과 규칙 탓으로 달라진 곳을 가린다', () => {
  const dir = freshDir('w6');
  const mk = (day, list, extra = {}) => result(day, list.map((n) => place(n)), [], extra);
  saveHistory(mk('2026-11-29', ['늘', '오탐']), { dir, via: 'batch' });
  saveHistory(mk('2026-11-30', ['늘', '오탐', '법령']), { dir, via: 'batch' });                                 // 새벽 검진 — 법령이 바뀌어 한 곳 생김
  assert.equal('pre' in readHistory('대전광역시', '2026-11-30', { dir }), false, '덮어쓴 적이 없으면 단서를 적지 않는다');
  saveHistory(mk('2026-11-30', ['늘', '법령', '규칙']), { dir, via: 'batch', rejudge: true });                  // 낮에 규칙을 고쳐 판정만 다시
  const s = readHistory('대전광역시', '2026-11-30', { dir });
  assert.equal(s.rejudge, true); assert.equal(s.pre.rejudge, false);
  assert.deepEqual(s.intra.added.map((k) => k.split('|')[1]), ['대전광역시 규칙 조례']);
  assert.deepEqual(s.intra.removed.map((k) => k.split('|')[1]), ['대전광역시 오탐 조례']);
  let c = weeklyChanges('대전광역시', { dir });
  assert.deepEqual(c.groups.flatMap((g) => g.items).map((x) => [x.ordinance, x.cause]), [['대전광역시 법령 조례', 'law']]);
  assert.deepEqual(names(c.rules.fresh), ['규칙']); assert.deepEqual(names(c.rules.resolved), ['오탐']);
  assert.equal(c.counts.fresh, 1); assert.equal(c.counts.rulesNew, 1); assert.equal(c.counts.rulesGone, 1); assert.equal(c.counts.solved, 0);
  // 한 번 더 판정만 다시 — 앞서 규칙 탓으로 찾은 곳이 도로 빠지면 목록에서도 빠지고, 단서는 이어진다
  saveHistory(mk('2026-11-30', ['늘', '법령', '규칙2']), { dir, via: 'batch', rejudge: true });
  c = weeklyChanges('대전광역시', { dir });
  assert.deepEqual(names(c.rules.fresh), ['규칙2']); assert.deepEqual(names(c.rules.resolved), ['오탐']);
  assert.deepEqual(names(c.groups.flatMap((g) => g.items)), ['법령']);
  // 같은 날 같은 규칙으로 화면에서 다시 검진(새 자료) — 그날 새로 생긴 곳은 법령 탓, 앞서 가린 규칙 탓은 그대로
  saveHistory(mk('2026-11-30', ['늘', '법령', '규칙2', '법령2']), { dir, via: 'job', jobId: 'abc' });
  c = weeklyChanges('대전광역시', { dir });
  assert.deepEqual(names(c.groups.flatMap((g) => g.items)), ['법령', '법령2']); assert.deepEqual(names(c.rules.fresh), ['규칙2']);
  // 다음 날 검진은 평소대로
  saveHistory(mk('2026-12-01', ['늘', '법령', '규칙2', '법령2', '법령3']), { dir, via: 'batch' });
  c = weeklyChanges('대전광역시', { dir });
  assert.deepEqual(c.groups.flatMap((g) => g.items).map((x) => [x.ordinance, x.first]).sort(), [['대전광역시 법령 조례', '2026-11-30'], ['대전광역시 법령2 조례', '2026-11-30'], ['대전광역시 법령3 조례', '2026-12-01']]);
  assert.deepEqual(c.rules.fresh.map((x) => [x.ordinance, x.first]), [['대전광역시 규칙2 조례', '2026-11-30']]);
});

/* ── 알림판 자료: 서버에 저장된 기록으로 /api/changes ── */
let base, child, logs = '';
const hist = path.join(tmp, 'api-history'), jobs = path.join(tmp, 'api-jobs');
before(async () => {
  saveHistory(yesterday, { dir: hist, via: 'batch', at: '2026-11-26T05:40:00+09:00' });
  saveHistory(today, { dir: hist, via: 'batch', at: '2026-11-27T05:41:00+09:00' });
  const port = await new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['src/server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', OPEN_BROWSER: '', LAW_OFFLINE: '1', LAW_OC: '', ELIS: '0', AI_MODE: 'off', LLM_REPLAY: '', LLM_RECORD: '', ADMIN_KEY: '', JURISDICTION: '대전광역시', JOBS_DIR: jobs, STATS_HISTORY_DIR: hist, ORG_SETTINGS_FILE: path.join(tmp, 'org-settings.json') } });
  child.stdout.on('data', (d) => { logs += d; }); child.stderr.on('data', (d) => { logs += d; });
  for (let i = 0; i < 150; i++) { try { await fetch(`${base}/api/status`); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error(`서버가 켜지지 않았습니다\n${logs}`);
});
after(async () => { child?.kill(); await new Promise((r) => (child ? child.once('exit', r) : r())); });

test('알림판 자료(/api/changes): 숫자·법령별 묶음·열 보고서 주소, 작업 번호는 내보내지 않는다', async () => {
  const c = await fetch(`${base}/api/changes`).then((r) => r.json());
  assert.equal(c.org, '대전광역시'); assert.equal(c.has, true);
  assert.equal(c.day, '2026-11-27'); assert.equal(c.baseDay, '2026-11-26');
  assert.equal(c.span, 1); assert.equal(c.short, true, '기록이 7일치가 안 되면 있는 만큼');
  assert.equal(c.dawn, true, '일괄 검진이 아침 9시 전에 끝났으면 새벽 검진');
  assert.deepEqual(c.counts, { fresh: 4, solved: 2, rulesNew: 0, rulesGone: 0, unknown: 0, flicker: 0, newHigh: 2, newMedium: 1, resolved: 1, gapsNew: 1, gapsClosed: 1, total: 6 });
  assert.ok(c.groups.every((g) => g.items.every((x) => x.first === '2026-11-27' && x.cause === 'law')));
  assert.deepEqual(c.groups.map((g) => [g.law, g.places]), [['저출산ㆍ고령사회기본법', 2], ['교통약자법 시행령', 1]]);
  assert.deepEqual(c.source, { kind: 'batch', report: `/stats/report/${encodeURIComponent('대전광역시')}` });
  assert.ok(!('jobId' in c));
  assert.ok(!JSON.stringify(c).includes('홍길동'));
});
