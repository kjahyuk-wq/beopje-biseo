/**
 * 건강검진 보고서 개편(2026. 12. 1.) — 세 칸과 같은 틀의 항목
 *  · 놓침 금지: 세 칸의 합 = 개편 전 화면의 모든 묶음 줄 수 합
 *  · 칸을 정하는 규칙(src/checkup/bucket.js)이 승인된 대응표와 같다
 *  · 항목마다 ‘무엇이 문제 한 줄’과 ‘이렇게 하세요’가 있고, 꼬리표는 세 가지뿐, 단정하는 말과 ‘낮춤’이라는 말을 쓰지 않는다
 *  · 항목 변환·그리기 모듈은 결과 사이트가 같이 쓸 수 있다(글자만 담고, 그리기는 바깥에 기대지 않는다)
 * 가짜 자료만 쓴다(법제처·AI 호출 없음).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { reportItems, reportCounts, sumByBucket, runReportScript, reportUnsure, reportKinds, reportKindSummary } from './_report.js';
import { ISSUE } from '../src/checkup/index.js';
import { issueBucket, gapKind, gapBucketNo, rowBucket, rightsBucket, CERTAINTY, certaintyOf, inUnsureBox } from '../src/checkup/bucket.js';
import { checkupItems, bucketCounts, bucketGroups, sourceCount, TAGS, FIX_PLAIN, LV_WORD, KINDS, catOf } from '../src/report/checkup-items.js';
import { itemHtml, bucketsHtml, summaryHtml, BUCKET_UI, GRADE, ITEMS_CSS } from '../src/report/checkup-items-view.js';
import { renderCheckupReport } from '../src/report/checkup-html.js';
import { injectOpinions } from '../src/report/opinion-overlay.js';
import { itemsOf, overlayFor } from '../src/opinions.js';

const O = (n, kind = '조례', department = '') => ({ name: `시험시 ${n} ${kind}`, mst: String(100 + n), link: `https://example.invalid/o${n}`, department, kind });
const issue = (type, o, label, extra = {}) => ({ type, ...ISSUE[type], law: `${type} 법`, current: `${type} 법`, where: '제3조제1항', link: 'https://example.invalid/law', ordinance: o, article: { label, title: '정의' }, context: `「${type} 법」 제3조제1항에 따라 …`, ...extra });
// 인용 오류 종류마다 그 종류에만 있는 칸
const EXTRA = {
  renamed: { current: '새 이름 법' }, notFound: { similar: [{ name: '닮은 법' }] }, upcomingLaw: { upcoming: { number: '1', promulgated: '2026-01-01', effective: '2027-01-01' } },
  pastLaw: { past: [{ number: '2', promulgated: '2001-01-01' }] }, bracket: { unclosed: { replace: '「가 법」' } }, joHo: { typo: { from: '제2조의4호', to: '제2조제4호' } },
  soonGone: { soon: { what: 'deletedArticle', effective: '2027-05-12' } }, nameTypo: { typo: {} }, guide: { guide: { why: 'known', by: '한국은행' } }, namedPart: { drift: { word: '가', now: '나' } }, changedPart: { drift: { word: '가', now: '나' } }, changedArticle: { drift: { title: '가', elsewhere: ['제28조(조례)'] } }, movedPart: { moved: { was: { at: '제2조제1항' }, changed: { promulgated: '2020-10-20', effective: '2020-10-20', kind: '일부개정' }, now: { at: '제2조의2제1항' } } }, renamedPart: { drift: { word: '가', now: '나' }, past: { word: '가', was: { at: '제2항' }, changed: { promulgated: '2020-10-20', kind: '일부개정' }, now: { at: '제3항', name: '다' } } }, upcomingPart: { upcoming: { effective: '2027-01-01' } },
};
const TYPES = Object.keys(ISSUE).filter((t) => t !== 'gap');
const gap = (label, extra = {}) => ({ type: 'gap', law: '위임 법', label, title: '위원회', sentence: '… 조례로 정한다.', optional: false, link: 'https://example.invalid/g', citingOrdinances: [], ...extra });
const row = (kind, where, extra = {}) => ({ kind, where, title: '제목', text: '조문 문장', cite: '옛말', target: '새말', verdict: 'check', reason: '까닭', ...extra });
const right = (where, tier, extra = {}) => ({ kind: 'rights', where, title: '금지', text: '누구든지 … 아니 된다', cite: '금지·제한', target: '지방자치법 제28조제1항 단서', verdict: 'check', tier, why: '할 일을 정했습니다 — 살펴본 결과입니다', reason: '법률 위임 근거를 확인하세요', ...extra });

function result() {
  const issues = [
    ...TYPES.map((t, i) => issue(t, O(i % 4), `제${i + 1}조`, EXTRA[t])),
    issue('renamed', O(0), '제30조', EXTRA.renamed), // 같은 조례·같은 법령·같은 종류의 다른 조 — 한 항목에 조 둘(2건)
    issue('renamed', O(0), '제1조', EXTRA.renamed),  // 같은 곳이 두 번 — 1건으로
  ];
  const dir = { ...O(9, '훈령', '총무과'), mst: 'elis:9', directive: true };
  return {
    home: { org: '시험시', level: 'sido' }, date: '2026-12-01', ordinances: 10, citations: 50, laws: 20, errors: [], covered: [],
    summary: { high: 7, medium: 8, byType: {}, ordinancesHit: 4, gaps: 6, gapsMust: 1 },
    issues,
    gaps: [gap('제1조'), gap('제2조', { ask: '예외에 해당하는 대상이 있는지 확인하세요 — 있으면 조례로 정해야 합니다' }), gap('제3조', { other: '다른 조례를 보세요' }), gap('제4조', { other: '비슷한 기구', otherName: { ordinance: '가 조례' } }), gap('제5조', { optional: true, residual: true }), gap('제6조', { optional: true })],
    terms: [{ ordinance: O(1), items: [row('term', '제2조', { verdict: 'sure' }), row('term', '제3조'), row('alias', '제4조'), row('ministry', '제5조', { verdict: 'sure' }), row('ministry', '제6조'), row('org', '제7조'), row('pair', '제8조', { verdict: 'sure' }), row('dup', '제9조')] }],
    selfRefs: [{ ordinance: O(2), items: [row('self', '제2조', { verdict: 'sure', target: '제9조' }), row('self', '제3조', { target: '제4조제2항' }), row('other', '제4조'), row('fine', '제5조'), row('penal', '제6조'), row('fineLaw', '제7조'), row('fineDecree', '제8조'), row('fineDecree', '제9조', { low: true })] }],
    rights: [{ ordinance: O(3), items: [right('제2조', 1, { verdict: 'sure' }), right('제3조', 1), right('제4조', 2), right('제5조', 3), right('제6조', undefined, { verdict: 'check' })] }],
    directives: { source: 'ELIS', count: 5, kinds: { 훈령: 5 }, errors: [], lookupErrors: [], summary: { high: 1, medium: 1, hit: 1 }, issues: [issue('renamed', dir, '제1조', EXTRA.renamed), issue('missingPart', dir, '제2조'), issue('guide', dir, '제3조', EXTRA.guide)] },
  };
}

test('놓침 금지: 세 칸의 합은 개편 전 화면의 모든 묶음 줄 수 합과 같다 — 인용 오류 17종, 위임 공백, 용어·충돌, 조례 안 인용, 의무·불이익, 훈령·예규', () => {
  const r = result(), items = checkupItems(r), c = bucketCounts(items), src = sourceCount(r);
  // 개편 전 묶음별 줄 수: 인용 오류는 ‘곳’(같은 조·법령·종류 = 한 곳), 나머지는 줄
  assert.deepEqual(src, { issues: TYPES.length + 1, gaps: 6, terms: 8, self: 8, rights: 5, dir: 3, total: TYPES.length + 1 + 6 + 8 + 8 + 5 + 3 });
  // 의무·불이익 1단·2단은 세 칸 숫자에 세지 않고 ‘자동 판정이 어려운 것’ 칸에 따로 — 지우지 않으므로 둘을 더하면 모든 줄
  assert.equal(c[1].n + c[2].n + c[3].n + c.fold.n, src.total);
  assert.equal(c.total + c.fold.n, src.total);
  assert.equal(c.fold.n, 4); // 1단 둘 + right('제4조', 2) + 단이 없는 예전 줄(2단으로 봄)
  assert.equal(c[4], c.fold);
  // 화면에 그려도 그대로 — 머리 숫자, 항목 무게의 합, 의견 항목(itemsOf)의 무게 합
  const html = renderCheckupReport(r);
  const its = reportItems(html);
  assert.deepEqual(reportCounts(html), { 1: c[1].n, 2: c[2].n, 3: c[3].n });
  assert.deepEqual(sumByBucket(its), { 1: c[1].n, 2: c[2].n, 3: c[3].n });
  assert.equal([...itemsOf(r).values()].reduce((n, it) => n + it.weight, 0), src.total);
  // 묶음마다 하나도 빠지지 않는다
  const bySrc = its.reduce((m, x) => { m[x.attrs.src] = (m[x.attrs.src] ?? 0) + +x.attrs.n; return m; }, {});
  assert.deepEqual(bySrc, { issue: src.issues, gap: src.gaps, terms: src.terms, self: src.self, rights: src.rights, dir: src.dir });
  // 의견 열쇠(data-op)는 의견 쪽 항목 목록과 꼭 맞는다
  assert.deepEqual([...new Set(its.map((x) => x.attrs.op))].sort(), [...itemsOf(r).keys()].sort());
  assert.match(html, new RegExp(`세 칸과 그 칸을 더한 수는 이 검진이 찾은 모든 줄의 수\\(${src.total}건\\)와 같습니다`));
  // ‘자동 판정이 어려운 것’: 세 칸 아래 접힌 넷째 칸, 짧은 안내 한 줄, 항목은 그대로(의견 열쇠 포함). 맨 위에도 따로 한 줄
  assert.deepEqual(reportUnsure(html), { n: c.fold.n, top: c.fold.n, items: c.fold.n, open: false });
  assert.match(html, /<h2 class="b-title">자동 판정이 어려운 것<\/h2><span class="b-count"><b data-cnt="4">4<\/b>건 · 조례 <span data-ords="4">1<\/span>개<\/span><span class="b-apart">세 칸과 따로 셈<\/span><span class="b-chev">눌러서 펼치기<\/span><span class="b-desc">자동 판정이 자주 틀리는 점검입니다\. 시간 날 때 훑어보세요\.<\/span>/);
  assert.doesNotMatch(html, /lowfold|더 보기 \(정확도 낮음\)/);
  assert.ok(its.filter((x) => x.b === 4).every((x) => x.attrs.fold && x.attrs.b === '2' && x.attrs.src === 'rights' && /^[12]$/.test(x.attrs.tier) && x.attrs.op && itemsOf(r).get(x.attrs.op).fold));
  // 권리 제한·의무 1단·2단은 ‘확인이 필요한 것’ 칸에도, 그 숫자에도 없다
  assert.ok(its.filter((x) => x.attrs.src === 'rights' && x.attrs.tier !== '3').every((x) => x.b === 4));
  assert.equal(its.filter((x) => x.b === 2 && x.attrs.src === 'rights').length, 0);
  assert.equal(reportCounts(html)[2], items.filter((x) => x.bucket === 2 && x.src !== 'rights').reduce((n, x) => n + x.n, 0));
});

test('칸 규칙(승인된 대응표): 등급을 칸으로 옮기기만 한다', () => {
  // 인용 오류: high → 1, medium → 2, low → 3
  for (const t of TYPES) assert.equal(issueBucket(ISSUE[t].level), { high: 1, medium: 2, low: 3 }[ISSUE[t].level], t);
  assert.deepEqual(TYPES.filter((t) => issueBucket(ISSUE[t].level) === 1).sort(), ['deletedArticle', 'deletedPart', 'localMissing', 'missingArticle', 'movedPart', 'notFound', 'renamed', 'renamedPart']);
  assert.deepEqual(TYPES.filter((t) => issueBucket(ISSUE[t].level) === 3).sort(), ['guide', 'joHo', 'namedPart', 'selfAbbrev', 'soleHang', 'soonGone', 'upcomingPart']);
  // 위임 공백: 의무 1 / 다른 이름·우리 지역 해당·다른 조례 2 / 나머지 위임·나중에 3
  const g = (o) => [gapKind(o), gapBucketNo(o)];
  assert.deepEqual(g({}), ['must', 1]);
  assert.deepEqual(g({ other: 'x', otherName: {} }), ['alias', 2]);
  assert.deepEqual(g({ ask: 'x' }), ['ask', 2]);
  assert.deepEqual(g({ other: 'x' }), ['other', 2]);
  assert.deepEqual(g({ optional: true, residual: true }), ['rest', 3]);
  assert.deepEqual(g({ optional: true }), ['opt', 3]);
  // 용어·충돌, 조례 안 인용: 틀림 1 / 확인 2 / 짝이 분명하지 않아 내려 적은 줄 3
  assert.deepEqual([rowBucket({ verdict: 'sure' }), rowBucket({ verdict: 'check' }), rowBucket({ verdict: 'check', low: true })], [1, 2, 3]);
  // 의무·불이익: 전수 점검 전이라 1(고쳐야 함)은 쓰지 않는다 — 1단(‘고칠 것’ 판정 포함)·2단 2 / 3단 3. 단이 없는 예전 결과는 2
  assert.deepEqual([rightsBucket({ tier: 1, verdict: 'sure' }), rightsBucket({ tier: 1, verdict: 'check', low: true }), rightsBucket({ tier: 2 }), rightsBucket({ tier: 3 }), rightsBucket({ verdict: 'check' }), rightsBucket({ verdict: 'sure' })], [2, 2, 2, 3, 2, 2]);
  // 화면 항목도 같은 값
  const items = checkupItems(result());
  for (const x of items.filter((i) => i.src === 'issue' || i.src === 'dir')) assert.equal(x.bucket, issueBucket(ISSUE[x.type].level), x.type);
  assert.deepEqual(items.filter((x) => x.src === 'gap').map((x) => [x.gapKind, x.bucket]), [['must', 1], ['ask', 2], ['other', 2], ['alias', 2], ['rest', 3], ['opt', 3]]);
  assert.deepEqual(items.filter((x) => x.src === 'rights').map((x) => x.bucket), [2, 2, 2, 3, 2]);
  assert.deepEqual(items.filter((x) => x.src === 'self').map((x) => x.bucket), [1, 2, 2, 2, 2, 2, 2, 3]);
  // 의견 쪽 셈(b3)도 같은 규칙
  const b3 = itemsOf(result());
  for (const x of items) assert.equal(b3.get(x.id).b3, x.bucket, `${x.src} ${x.where}`);
});

test('항목 틀: 종류마다 ‘무엇이 문제 한 줄’·근거·‘이렇게 하세요’가 있고, 꼬리표는 세 가지뿐, 단정하는 말·‘낮춤’은 쓰지 않는다', () => {
  const r = result(), items = checkupItems(r);
  for (const x of items) {
    assert.ok(x.prob && /[.?]$/.test(x.prob), `문제 한 줄: ${x.tag}`);
    assert.ok(x.todo && /[.?]$/.test(x.todo), `이렇게 하세요: ${x.tag}`);
    assert.ok(x.basis.length && x.basis.every(([k]) => k), `근거: ${x.tag}`);
    assert.ok(TAGS[x.tag], `꼬리표 도움말: ${x.tag}`);
    assert.ok(Object.values(LV_WORD).includes(x.lv), x.lv);
    // 화살표·가운뎃점 나열·단정하는 말을 문제 한 줄과 할 일에 쓰지 않는다
    assert.doesNotMatch(x.prob + x.todo, /→|위법|무효|문제\s*(?:없|아님)|틀렸습니다|낮춤|낮춰/, `${x.tag}: ${x.prob} / ${x.todo}`);
    assert.ok((x.prob + x.todo).split('·').length - 1 <= 2, `가운뎃점 나열: ${x.tag}`);
  }
  // 인용 오류 17종 모두 짧은 글과 긴 설명(자세히)이 있다
  assert.deepEqual(Object.keys(FIX_PLAIN).sort(), [...TYPES].sort());
  for (const t of TYPES) assert.ok(TAGS[t] && items.some((x) => x.tag === t && x.more.includes(FIX_PLAIN[t])), t);
  // 확인이 필요한 것·참고는 틀렸다고 말하지 않는다
  for (const x of items.filter((i) => i.bucket !== 1)) assert.doesNotMatch(x.prob, /틀린|잘못됐/, x.prob);
  // 같은 조례·같은 법령의 조 둘은 한 항목 2건
  const two = items.find((x) => x.tag === 'renamed' && x.n === 2);
  assert.equal(two.where, '제1조, 제30조');
  // 화면: 꼬리표는 ‘고쳐야 함 / 확인 필요 / 참고’ 세 가지에 넷째 칸의 ‘자동 판정 어려움’, 칸 이름과 짝이 맞는다
  const html = renderCheckupReport(r), its = reportItems(html);
  assert.deepEqual(GRADE, { 1: '고쳐야 함', 2: '확인 필요', 3: '참고', 4: '자동 판정 어려움' });
  assert.deepEqual([BUCKET_UI[1].title, BUCKET_UI[2].title, BUCKET_UI[3].title, BUCKET_UI[4].title], ['고쳐야 할 것', '확인이 필요한 것', '참고', '자동 판정이 어려운 것']);
  for (const x of its) assert.equal(x.grade, GRADE[x.b], x.where);
  const seen = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  assert.doesNotMatch(seen, /낮춤|낮춰|확인할 것 ·|손봐야 할 수 있음<\/span>|한번 살펴보기<\/span>|이것도 확인|주황 표시/);
  // 훈령·예규는 같은 기준으로 섞이고 이름 앞에 종류 표시, 위임 공백은 법령 이름에 ‘조례 없음’
  assert.deepEqual(its.filter((x) => x.attrs.src === 'dir').map((x) => [x.b, x.kind]), [[1, '훈령'], [2, '훈령'], [3, '훈령']]);
  assert.ok(its.filter((x) => x.attrs.src === 'gap').every((x) => x.kind === '조례 없음' && x.group.startsWith('「위임 법」')));
});

test('종류별 구분: 칸 안은 종류 → 조례 → 항목. 종류 숫자의 합은 칸 숫자와 같고, 요약에도 종류별 숫자가 한 줄에 하나씩 있다', () => {
  const r = result(), items = checkupItems(r), c = bucketCounts(items), g = bucketGroups(items);
  // 항목마다 종류가 하나 — 일곱 가지뿐
  assert.deepEqual(Object.keys(KINDS), ['cite', 'gap', 'org', 'term', 'self', 'fine', 'rights']);
  for (const x of items) assert.ok(KINDS[x.cat] && x.cat === catOf(x), `${x.src} ${x.tag}`);
  const catsOf = (f) => [...new Set(items.filter(f).map((x) => x.cat))];
  assert.deepEqual(catsOf((x) => x.src === 'issue' || x.src === 'dir'), ['cite']); // 훈령·예규의 인용 오류도 같은 종류
  assert.deepEqual(catsOf((x) => x.src === 'gap'), ['gap']);
  assert.deepEqual(Object.fromEntries(items.filter((x) => x.src === 'terms' || x.src === 'self').map((x) => [x.tag, x.cat])), { term: 'term', alias: 'term', pair: 'term', dup: 'term', ministry: 'org', org: 'org', self: 'self', other: 'self', fine: 'fine', penal: 'fine', fineLaw: 'fine', fineDecree: 'fine' });
  assert.deepEqual(catsOf((x) => x.src === 'rights'), ['rights']);
  // 놓침 금지: 칸마다 종류 숫자의 합 = 칸 숫자, 종류 안 조례 묶음의 합 = 종류 숫자
  assert.deepEqual(g.map((b) => b.bucket), [1, 2, 3, 4]);
  for (const b of g.slice(0, 3)) {
    assert.equal(b.kinds.reduce((n, k) => n + k.n, 0), c[b.bucket].n, `칸 ${b.bucket}`);
    for (const k of b.kinds) {
      assert.equal(k.groups.reduce((n, o) => n + o.n, 0), k.n);
      assert.equal(k.ords, k.groups.length);
      assert.ok(k.groups.every((o) => o.items.every((x) => x.cat === k.key && x.bucket === b.bucket && !x.fold)));
      assert.deepEqual([k.name, k.what], KINDS[k.key]);
    }
    // 같은 항목이 두 종류에 들지 않는다
    const ids = b.kinds.flatMap((k) => k.groups.flatMap((o) => o.items.map((x) => x.id + x.where)));
    assert.equal(ids.length, new Set(ids).size);
  }
  // 종류 차례: 정해 둔 차례. 다만 불이익이 따르는 조항(1단)이 든 종류는 ‘확인이 필요한 것’ 맨 앞
  assert.deepEqual(g[0].kinds.map((k) => k.key), ['cite', 'gap', 'org', 'term', 'self']);
  assert.deepEqual(g[1].kinds.map((k) => k.key), ['cite', 'gap', 'org', 'term', 'self', 'fine']);
  assert.deepEqual(g[2].kinds.map((k) => k.key), ['cite', 'gap', 'fine', 'rights']);
  // 넷째 칸: 불이익이 따르는 조항(1단)을 앞에, 나머지를 뒤에 — 종류 머리 둘로 나눈다. 숫자의 합은 따로 센 수와 같다
  assert.deepEqual(g[3].kinds.map((k) => [k.key, k.name, k.n]), [['rights', '권리 제한·의무 — 불이익이 따르는 조항', 2], ['rightsrest', '권리 제한·의무 — 그 밖의 의무 조항', 2]]);
  assert.equal(g[3].kinds.reduce((n, k) => n + k.n, 0), c.fold.n);
  assert.ok(g[3].kinds[0].groups.every((o) => o.items.every((x) => x.fold && x.tier === 1)) && g[3].kinds[1].groups.every((o) => o.items.every((x) => x.fold && x.tier === 2)));
  assert.deepEqual(g[3].kinds[0].groups[0].same, { rightsrest: 2 });
  // 같은 조례가 한 칸의 두 종류에 걸리면 종류마다 한 번씩 나오고 서로 이어 준다
  const term = g[0].kinds.find((k) => k.key === 'term').groups.find((o) => o.name === O(1).name);
  assert.deepEqual(term.same, { cite: items.filter((x) => x.group.name === O(1).name && x.bucket === 1 && x.cat === 'cite').reduce((n, x) => n + x.n, 0), org: 1 });
  // 화면: 종류 머리는 이름과 건수만(한 칸에 한 가지), 숫자는 자료와 같고, 모두 접혀 있다
  const html = renderCheckupReport(r), kinds = reportKinds(html), its = reportItems(html);
  assert.deepEqual(kinds.map((k) => [k.b, k.key, k.name, k.n, k.what]), g.flatMap((b) => b.kinds.map((k) => [b.bucket, k.key, k.name, k.n, k.what])));
  assert.deepEqual(kinds.filter((k) => k.b === 4).map((k) => k.key), ['rights', 'rightsrest']);
  assert.ok(kinds.every((k) => !k.open));
  for (const k of kinds) assert.match(k.head, /^<h3 class="k-name">[^<]+<\/h3><span class="k-n"><b data-kn>[\d,]+<\/b>건<\/span><span class="k-chev">펼치기<\/span>$/);
  // 항목은 제 종류 아래에 있다
  for (const x of its.filter((i) => !i.attrs.fold)) assert.equal(x.cat, items.find((i) => i.id === x.attrs.op).cat, x.where);
  assert.ok(its.filter((i) => i.attrs.fold).every((x) => x.b === 4 && x.cat === (x.attrs.tier === '1' ? 'rights' : 'rightsrest')));
  assert.ok(html.includes('<p class="o-also">이 칸의 ‘법령 인용 오류’에도'));
  // 맨 위 요약: 등급 숫자 아래 종류별 숫자, 누르면 그 종류(#b1-cite)로
  assert.deepEqual(reportKindSummary(html), Object.fromEntries(g.slice(0, 3).flatMap((b) => b.kinds.map((k) => [`b${b.bucket}-${k.key}`, k.n]))));
  assert.match(html, /if \(\/\^#b\[1234\]\(-\[a-z\]\+\)\?\$\/\.test\(hs\)\) openBucket/);
  // 위계: 칸 머리 > 종류 머리 > 조례 이름 > 항목 글 — 글자 크기가 차례로 작아지고, 머리마다 모양이 다르다
  const px = (sel) => +ITEMS_CSS.match(new RegExp(`\\n${sel.replace(/[.]/g, '\\.')}\\{[^}]*font-size:([\\d.]+)px`))[1];
  assert.deepEqual([px('.b-title'), px('.k-name'), px('.o-name'), px('.it-prob')], [22, 18, 16, 15]);
  assert.match(ITEMS_CSS, /\.b1 \.bk-d>summary\{background:var\(--k-red\)\}/); // 칸: 색을 채운 머리띠
  assert.match(ITEMS_CSS, /\.b1 \.kd>summary\{background:#fbeceb;border-color:var\(--k-red\)\}/); // 종류: 옅은 띠와 아래 굵은 줄
  assert.match(ITEMS_CSS, /\.kd>\.ord\{margin-left:14px\}/); // 조례: 종류 아래로 들여 쓴 흰 상자
  // 종류가 없는 묶음(예전 꼴)을 넘겨도 조례만 늘어놓아 그린다 — 결과 사이트가 따로 쓸 수 있게
  assert.doesNotMatch(bucketsHtml(g.map(({ kinds: _, ...b }) => b), { tags: TAGS, counts: c }), /class="kd"/);
});

test('종류별 구분의 숫자 다시 세기: 같은 조례가 한 칸의 두 종류에 나뉘어 있어도 칸의 조례 수는 한 번만 센다', () => {
  const r = result(), html = renderCheckupReport(r), its = reportItems(html), c = bucketCounts(checkupItems(r));
  const rows = its.map((x) => ({ b: x.b, group: x.group, cat: x.cat, depts: x.attrs.depts, n: x.attrs.n, text: x.text }));
  const all = runReportScript(html, rows, {});
  assert.deepEqual(all.cnt, { 1: String(c[1].n), 2: String(c[2].n), 3: String(c[3].n) });
  assert.deepEqual(all.ords, { 1: String(c[1].ords), 2: String(c[2].ords), 3: String(c[3].ords) });
  // 조례 줄 수는 조례 수보다 많다(두 종류에 걸린 조례가 있으므로) — 그래도 조례 수는 그대로
  const lines = new Set(rows.filter((x) => x.b === 1).map((x) => x.group + '|' + x.cat)).size;
  assert.ok(lines > c[1].ords, `${lines} > ${c[1].ords}`);
});

test('칸 안 차례와 접힘: 불이익이 따르는 조항(1단)이 ‘자동 판정이 어려운 것’ 맨 앞, 종류마다 ①은 앞의 조례만 펼치고 ③은 칸째 접는다, 다른 칸에도 있으면 이어 준다', () => {
  const r = result(), items = checkupItems(r), groups = bucketGroups(items);
  assert.equal(groups[3].groups[0].name, O(3).name); // 의무·불이익이 든 조례
  assert.deepEqual(groups[3].groups[0].items.map((x) => x.tier), [1, 1, 2, 2]); // 1단이 앞
  // 같은 조례가 세 칸에 가진 건수(넷째 칸 것은 빼고)
  const mine = (b) => items.filter((x) => x.group.name === O(3).name && x.bucket === b && !x.fold).reduce((n, x) => n + x.n, 0);
  const o3 = groups[1].groups.find((o) => o.name === O(3).name);
  assert.deepEqual(o3.also, { 1: mine(1), 3: mine(3) });
  assert.deepEqual(groups[3].groups[0].also, { 1: mine(1), 2: mine(2), 3: mine(3) });
  assert.ok(mine(1) > 0 && mine(2) > 0 && mine(3) > 0);
  const html = renderCheckupReport(r);
  assert.match(html, /<section class="bk b3" id="b3" data-b="3"><details class="bk-d">/); // 참고는 접힘
  assert.match(html, /<section class="bk b4" id="b4" data-b="4"><details class="bk-d">/); // 자동 판정이 어려운 것도 접힘, 참고 뒤
  assert.ok(html.indexOf('id="b4"') > html.indexOf('id="b3"'));
  assert.match(html, /<section class="bk b1" id="b1" data-b="1"><details class="bk-d" open>/);
  const its = reportItems(html);
  // 종류를 열면 앞의 조례 3개까지는 펼쳐진 채로 보인다
  for (const cat of new Set(its.filter((x) => x.b === 1).map((x) => x.cat))) {
    const mineOf = its.filter((x) => x.b === 1 && x.cat === cat);
    assert.equal(new Set(mineOf.filter((x) => x.open).map((x) => x.group)).size, Math.min(3, new Set(mineOf.map((x) => x.group)).size), cat);
  }
  assert.ok(its.filter((x) => x.b === 3).every((x) => !x.open));
  assert.ok(html.includes(`<p class="o-also">이 조례는 ‘고쳐야 할 것’에도 ${mine(1)}건, ‘참고’에도 ${mine(3)}건 있습니다.</p>`));
  // 표와 오른쪽 상세 패널(2026. 12. 11. 사용자 결정, checkup-items-panel.js)은 스크립트가 넓은 화면에서만 만든다 —
  // HTML에는 항목 카드가 그대로 있어 인쇄·좁은 화면·스크립트 없음에서 빠지는 내용이 없다. 자가진단 표(glist)는 쓰지 않는다
  assert.doesNotMatch(html, /class="glist|id="dp"|class="ghead"/);
  assert.match(html, /html\.ckt \.ord \.it\{/);
  assert.match(html, /function panelScript\(\)/);
  assert.match(html, /@media print\{\.dp,\.dp-handle,\.it-head\{display:none!important\}\}/);
});

test('거르기·해제: 화면 스크립트가 찾기·부서·새로 생긴 것만으로 세 칸 숫자를 다시 세고, 해제된 항목은 ‘검토 끝낸 것’으로 옮긴 뒤 숫자에서 빠진다', () => {
  const r = result(), html = renderCheckupReport(r), its = reportItems(html), c = bucketCounts(checkupItems(r));
  const rows = (gone = []) => its.map((x, i) => ({ b: x.b, group: x.group, depts: x.attrs.depts, n: x.attrs.n, text: x.text, gone: gone.includes(i) }));
  const all = runReportScript(html, rows(), {});
  assert.deepEqual([all.unsure, all.unsureOrds], [String(c.fold.n), String(c.fold.ords)]); // ‘자동 판정이 어려운 것’ 숫자는 따로, 세 칸 숫자에는 없다
  // 찾기로 거르면 세 칸 합과 따로 센 수를 나눠 적는다
  assert.equal(runReportScript(html, rows(), { q: '누구든지' }).shown, `거른 결과 1건 (자동 판정이 어려운 것 ${c.fold.n}건 따로)`); // 3단 1건은 ‘참고’, 1·2단 4건은 따로
  assert.deepEqual(all.cnt, { 1: String(c[1].n), 2: String(c[2].n), 3: String(c[3].n) });
  assert.deepEqual(all.ords, { 1: String(c[1].ords), 2: String(c[2].ords), 3: String(c[3].ords) });
  // 부서: 훈령(총무과) 3건만
  assert.deepEqual(runReportScript(html, rows(), { dept: '총무과' }).cnt, { 1: '1', 2: '1', 3: '1' });
  // 찾기: 조례 이름으로도, 항목 글로도
  assert.deepEqual(runReportScript(html, rows(), { q: '9 훈령' }).cnt, { 1: '1', 2: '1', 3: '1' }); // 낱말이 모두 들어 있는 것만(조례 이름 + 항목 글)
  assert.equal(runReportScript(html, rows(), { q: '어디에도없는말' }).hidden.length, its.length);
  // 해제: 조 둘짜리 항목(2건)을 해제하면 그 칸에서 2건이 빠진다
  const two = its.findIndex((x) => x.attrs.n === '2');
  assert.equal(runReportScript(html, rows([two]), {}).cnt[1], String(c[1].n - 2));
  // 의견 겹치기: 상태 자료를 넣는 자리, ‘검토 끝낸 것’, 의견·해제 줄 — 넣지 않은 보고서는 원 판정 그대로
  assert.match(html, /<details class="donebox" id="t-done" hidden><summary>검토 끝낸 것 <span id="opDoneN">0<\/span>건<\/summary>/);
  const withOp = injectOpinions(html, { org: '시험시', items: { [its[two].attrs.op]: { done: { why: '사유', at: '2026-12-01T00:00:00Z', who: '총괄' } } }, pending: 0, done: 2, minus: {}, minus3: { 1: 2 } });
  assert.match(withOp, /"done":\{"why":"사유"/);
  assert.match(withOp, /list\.append\(node\)/);
});

test('결과 사이트와 같이 쓰기: 항목은 글자만 담아 JSON으로 옮길 수 있고, 그리기 모듈은 바깥 것에 기대지 않는다', () => {
  const items = checkupItems(result());
  const round = JSON.parse(JSON.stringify(items));
  assert.deepEqual(round, items);
  for (const x of items) for (const s of [x.prob, x.todo, ...x.basis.flat(), ...x.more]) assert.doesNotMatch(String(s), /<\/?(?:b|span|a|p|em)\b/, '항목 글에 HTML을 넣지 않는다');
  // JSON으로 옮긴 항목으로도 똑같이 그려진다
  const tags = TAGS, counts = bucketCounts(round);
  assert.equal(bucketsHtml(bucketGroups(round), { tags, counts }), bucketsHtml(bucketGroups(items), { tags, counts }));
  assert.match(summaryHtml(counts), /<nav class="sum3"/);
  assert.match(itemHtml(round[0], { tags }), /^<article class="it" data-op="i[0-9a-f]{12}" data-b="1" data-n="2"/);
  // 글에 든 꺾쇠는 풀리지 않게 적는다
  assert.match(itemHtml({ ...round[0], prob: '<script>alert(1)</script>' }, { tags }), /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  const view = fs.readFileSync(new URL('../src/report/checkup-items-view.js', import.meta.url), 'utf8');
  assert.doesNotMatch(view, /^import /m, 'DOM도 다른 모듈도 쓰지 않는다 — 브라우저에 그대로 실을 수 있다');
  assert.doesNotMatch(view.slice(0, view.indexOf('function itemsScript')), /document\.|window\./);
});

test('확실도 등급: 검사 종류마다 등급을 두고, 적지 않은 새 검사는 ‘자동 판정이 어려운 것’ 칸으로 — 한 줄 바꾸면 위 칸으로 올라간다', () => {
  // 지금 등급: 권리 제한·의무만 unsure. 종류 묶음(KINDS)마다 등급이 적혀 있다
  assert.deepEqual(Object.keys(CERTAINTY), Object.keys(KINDS));
  assert.deepEqual(Object.entries(CERTAINTY).filter(([, v]) => v !== 'sure'), [['rights', 'unsure']]);
  // 적지 않은 종류(새 검사)는 unsure — ‘고쳐야 할 것·확인이 필요한 것’ 판정은 넷째 칸으로, ‘참고’ 판정은 참고 그대로
  assert.equal(certaintyOf('brandnew'), 'unsure');
  assert.deepEqual([1, 2, 3].map((b) => inUnsureBox('brandnew', b)), [true, true, false]);
  assert.deepEqual([1, 2, 3].map((b) => inUnsureBox('cite', b)), [false, false, false]);
  assert.deepEqual([1, 2, 3].map((b) => inUnsureBox('rights', b)), [true, true, false]);
  // 새 종류의 줄이 넷째 칸에 종류 머리 하나로 들어가고, 세 칸 숫자에는 없다
  const base = checkupItems(result());
  const fresh = [1, 2, 3].map((b, i) => ({ ...base.find((x) => x.src === 'terms'), id: 'new' + i, bucket: b, cat: 'brandnew', n: 1, front: false, ...(inUnsureBox('brandnew', b) ? { fold: true } : {}) }));
  const c0 = bucketCounts(base), c1 = bucketCounts([...base, ...fresh]), g1 = bucketGroups([...base, ...fresh]);
  assert.deepEqual([c1[1].n - c0[1].n, c1[2].n - c0[2].n, c1[3].n - c0[3].n, c1.fold.n - c0.fold.n], [0, 0, 1, 2]);
  assert.deepEqual(g1[3].kinds.map((k) => [k.key, k.n]), [['rights', 2], ['rightsrest', 2], ['brandnewrest', 2]]);
  assert.equal(g1[3].kinds[2].name, 'brandnew'); // 앞뒤로 나뉘지 않은 종류는 이름 그대로
  // 정확도가 확인되면 한 줄(sure)로 위 칸에 올린다 — 권리 제한을 올려 보면 예전처럼 ‘확인이 필요한 것’에 센다
  CERTAINTY.rights = 'sure';
  try {
    const r = result(), up = checkupItems(r), cu = bucketCounts(up);
    assert.ok(up.every((x) => !x.fold));
    assert.deepEqual([cu.fold.n, cu[2].n - c0[2].n], [0, 4]);
    assert.ok(bucketGroups(up)[1].kinds.some((k) => k.key === 'rights'));
    assert.equal([...itemsOf(r).values()].filter((x) => x.fold).length, 0);
    const html = renderCheckupReport(r);
    assert.doesNotMatch(html, /id="b4"|class="sum-u"/); // 든 것이 없으면 넷째 칸과 따로 적는 줄을 그리지 않는다
  } finally { CERTAINTY.rights = 'unsure'; }
  assert.equal(bucketCounts(checkupItems(result())).fold.n, 4);
});

test('자동 판정이 어려운 것 칸의 모양: 등급색을 쓰지 않고(흰 바탕·점선), 맨 위에는 세 칸 밖에 한 줄로 따로 적는다', () => {
  const html = renderCheckupReport(result());
  // 맨 위: 세 칸(nav.sum3) 안에는 없고 그 아래 한 줄
  const nav = html.match(/<nav class="sum3"[\s\S]*?<\/nav>/)[0];
  assert.doesNotMatch(nav, /자동 판정|data-cnt="4"/);
  assert.doesNotMatch(nav.slice(0, nav.indexOf('<div class="sc s3">')), /권리 제한/); // ‘고쳐야 할 것·확인이 필요한 것’ 종류 줄에 권리 제한이 없다(3단은 ‘참고’)
  assert.match(html, /<\/nav><a class="sum-u" href="#b4">[\s\S]*?<span class="u-lab">자동 판정이 어려운 것<\/span><span class="u-num"><b data-cnt="4">4<\/b>건 · 조례 <span data-ords="4">1<\/span>개<\/span><span class="u-what">위 세 칸 숫자에 넣지 않고 따로 셉니다<\/span><\/a>/);
  // 모양: 머리띠·종류 머리·꼬리표 모두 흰 바탕에 점선, 빨강·노랑·회색을 쓰지 않는다
  const rules = ITEMS_CSS.split('\n').filter((l) => /^\.(b4|bk\.b4|sum-u|gr\.g4|ico\.i4|b-apart)/.test(l)).join('\n');
  assert.match(rules, /\.b4 \.bk-d>summary\{background:#fff;color:var\(--k-navy\);border:1\.5px dashed var\(--k-u-line\)\}/);
  assert.match(rules, /\.b4 \.kd>summary\{background:#fff;border-bottom:2px dashed var\(--k-u-line\)\}/);
  assert.doesNotMatch(rules, /--k-red|--k-amber|--k-gray|#b8860b|#fbeceb|#fbf3dd/);
  // 항목 꼬리표도 ‘확인 필요’(노랑)가 아니라 ‘자동 판정 어려움’ 하나
  const its = reportItems(html).filter((x) => x.b === 4);
  assert.ok(its.length === 4 && its.every((x) => x.grade === '자동 판정 어려움' && /<span class="gr g4">/.test(x.html)));
  // 칸 머리 안내는 한 줄, 정확도 숫자는 적지 않는다
  assert.equal(BUCKET_UI[4].desc, '자동 판정이 자주 틀리는 점검입니다. 시간 날 때 훑어보세요.');
  assert.doesNotMatch(Object.values(BUCKET_UI[4]).join(' '), /\d\s*(%|할)/);
});

test('앱 검진 결과 숫자 칸·의견 화면: 보고서와 같은 세 칸 이름과 수, 해제는 세 칸에서 뺀다', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /label: '고쳐야 할 것', value: b3\[1\]\.n, unit: '건', tone: 'red'/);
  assert.match(app, /label: '확인이 필요한 것', value: b3\[2\]\.n/);
  assert.match(app, /label: '참고', value: b3\[3\]\.n/);
  assert.match(app, /cut\(stats\[0\], m3\[1\] \?\? 0\); cut\(stats\[1\], m3\[2\] \?\? 0\); cut\(stats\[2\], m3\[3\] \?\? 0\);/);
  const server = fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  assert.match(server, /checkup: \{ buckets: \{ 1: bc\[1\], 2: bc\[2\], 3: bc\[3\] \}/);
  const op = fs.readFileSync(new URL('../public/opinions.js', import.meta.url), 'utf8');
  assert.match(op, /const LV = \{ 1: \['red', '고쳐야 함'\], 2: \['orange', '확인 필요'\], 3: \['gray', '참고'\] \};/);
  for (const f of ['../public/app.js', '../public/opinions.js', '../public/opinions.html']) assert.doesNotMatch(fs.readFileSync(new URL(f, import.meta.url), 'utf8'), /낮춤/, f);
  // 서버가 주는 뺄 수: 해제한 항목의 무게가 그 칸에서 빠진다
  const r = result(), items = itemsOf(r);
  const it = [...items.values()].find((x) => x.weight === 2);
  assert.equal(it.b3, 1);
  assert.equal(typeof overlayFor, 'function');
});

test('자동 판정이 어려운 것: 의무·불이익 1단·2단은 ‘확인 필요’ 숫자(요약·세 칸 합·첫 화면·해제 뺄 수)에 들지 않고, 지우지 않으며 의견·해제 열쇠도 그대로', async () => {
  const { submitOpinion, decide } = await import('../src/opinions.js');
  const os = await import('node:os'), path = await import('node:path');
  const r = result(), items = checkupItems(r), c = bucketCounts(items), ops = itemsOf(r);
  const fold = items.filter((x) => x.fold), t1 = items.filter((x) => x.src === 'rights' && x.tier === 1);
  // 1단·2단 모두 넷째 칸으로(원 판정 칸 번호 2는 그대로), 3단은 그대로 ‘참고’
  assert.deepEqual(fold.map((x) => [x.where, x.tier, x.bucket]), [['제2조', 1, 2], ['제3조', 1, 2], ['제4조', 2, 2], ['제6조', 2, 2]]);
  assert.ok(t1.length === 2 && t1.every((x) => x.fold && x.bucket === 2));
  assert.deepEqual(items.filter((x) => x.src === 'rights' && !x.fold).map((x) => [x.tier, x.bucket]), [[3, 3]]);
  const g = bucketGroups(items);
  assert.ok(g.slice(0, 3).every((b) => b.groups.every((o) => o.items.every((x) => !x.fold))));
  assert.deepEqual(g[3].groups.flatMap((o) => o.items.map((x) => x.where)), ['제2조', '제3조', '제4조', '제6조']);
  // 권리 제한·의무는 ‘확인이 필요한 것’ 숫자에 없다
  assert.equal(c[2].n, items.filter((x) => x.bucket === 2 && x.src !== 'rights').reduce((a, x) => a + x.n, 0));
  assert.ok(!g[1].kinds.some((k) => k.key === 'rights'));
  // 세 칸의 다른 칸 건수(o-also)에도 넣지 않는다
  assert.ok(g.slice(0, 3).flatMap((b) => b.groups).every((o) => Object.values(o.also).reduce((a, n) => a + n, 0) === items.filter((x) => x.group.key === o.key && !x.fold).reduce((a, x) => a + x.n, 0) - o.n));
  // 의견 쪽: 열쇠는 그대로 있고 fold 표시가 붙는다. 해제해도 칸 숫자에서 빼지 않는다(애초에 세지 않았으므로)
  for (const x of fold) assert.equal(ops.get(x.id)?.fold, true);
  assert.equal([...ops.values()].filter((x) => x.fold).length, fold.length);
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fold-')), 'op');
  const term = items.find((x) => x.src === 'terms' && x.bucket === 2);
  for (const x of [fold[0], fold[2], term]) {
    submitOpinion('시험시', { item: x.id, reason: 'none', text: '해당 없습니다.' }, { items: ops, dir });
    decide('시험시', { item: x.id, action: 'approve', why: '확인함' }, { who: '총괄', items: ops, dir });
  }
  const o = overlayFor('시험시', r, { dir, items: ops });
  assert.deepEqual(o.minus3, { 2: 1, 4: 2 }, '의무·불이익 해제는 ‘확인 필요’에서 빼지 않고 따로 센 수(4)에서 뺀다');
  assert.ok(o.items[fold[0].id].done && o.items[fold[2].id].done, '넷째 칸 해제도 기록은 남는다');
  // 첫 화면 숫자(server.js가 bucketCounts로 셈)도 같은 기준
  assert.equal(c[2].n, items.filter((x) => x.bucket === 2 && !x.fold).reduce((a, x) => a + x.n, 0));
  // 해제된 것을 ‘검토 끝낸 것’으로 옮길 때 원래 자리를 밝힌다
  assert.match(fs.readFileSync(new URL('../src/report/opinion-overlay.js', import.meta.url), 'utf8'), /'fold' in node\.dataset \? '자동 판정이 어려운 것' : BT\[node\.dataset\.b\]/);
  // 첫 화면: 따로 센 수를 세 칸 숫자 밖에 한 줄로, 해제하면 그 줄에서 뺀다
  assert.match(fs.readFileSync(new URL('../src/server.js', import.meta.url), 'utf8'), /checkup: \{ buckets: \{ 1: bc\[1\], 2: bc\[2\], 3: bc\[3\] \}, unsure: bc\.fold,/);
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /자동 판정이 어려운 것 <b class="unsure-n">/);
  assert.match(app, /cut\(sum\.querySelector\('\.unsure-n'\), m3\[4\] \?\? 0\)/);
  // 전국 현황(src/checkup/stats.js, scripts/build-stats-snapshot.js)은 인용 오류(summary.medium)만 센다 — 의무·불이익은 1단·2단 모두 들지 않는다
  const { buildStats } = await import('../src/checkup/stats.js');
  const st = buildStats([{ result: r, source: { kind: 'batch' } }, { result: { ...r, home: { ...r.home, org: '견줌시' }, rights: [] }, source: { kind: 'batch' } }]);
  assert.deepEqual(st.orgs.map((x) => x.medium), [r.summary.medium, r.summary.medium]);
});
