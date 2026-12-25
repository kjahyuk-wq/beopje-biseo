// 화면(public/*.js)이 늦게 온 응답·끊긴 서버·다시 누르기에 버티는지 — 함수 글을 떼어 가짜 화면과 가짜 서버로 돌려 본다(브라우저 없이)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n'); // 윈도우에서 받은 파일은 CRLF
const app = read('public/app.js');
/** 이름 있는 함수 하나의 글 */
const fnSrc = (name, src = app) => {
  const m = src.match(new RegExp(`^(?:async )?function ${name}\\([\\s\\S]*?^}`, 'm'));
  assert.ok(m, `${name} 함수를 찾지 못했습니다`);
  return m[0];
};
/** $('#x').addEventListener(…) 한 덩어리의 글 */
const handlerSrc = (start, src = app) => {
  const i = src.indexOf(start);
  assert.ok(i >= 0, `${start} 를 찾지 못했습니다`);
  return src.slice(i, src.indexOf('\n});', i) + 4);
};
/** 가짜 화면: $('#id')마다 칸 하나. fetch는 reply[주소]를 부를 때까지 기다린다 */
function stage(over = {}) {
  const els = new Map(), reply = {};
  const make = () => ({ innerHTML: '', textContent: '', value: '', hidden: false, disabled: false, dataset: {}, on: {}, focus() {}, querySelector: () => null, querySelectorAll: () => [], getAttribute: () => null, setAttribute() {}, addEventListener(t, f) { this.on[t] = f; } });
  const $ = (s) => { if (!els.has(s)) els.set(s, make()); return els.get(s); };
  const env = { $, $$: () => [], esc: String, orgRo: new Function(`${app.match(/^const orgRo = .*;$/m)[0]} return orgRo;`)(), make, reply, me: {}, status: { home: { org: '대전광역시' }, sidos: [] }, current: null,
    fetch: (url) => new Promise((ok, no) => { (reply[url] ??= []).push({ ok: (v, status = 200) => ok({ ok: status < 400, status, json: async () => v }), no: () => no(new TypeError('Failed to fetch')) }); }), ...over };
  env.run = (src) => new Function('env', `with (env) { return (${src}); }`)(env);
  env.exec = (src) => new Function('env', `with (env) { ${src} }`)(env);
  return env;
}
const tick = () => new Promise((r) => setImmediate(r));

test('조례 만들기 도우미 — 휴대폰 폭 표 모양이 화면과 보고서에 모두 있다', async () => {
  const { KIT_CSS } = await import('../src/report/delegate-html.js');
  for (const css of [read('public/ehojo.css'), KIT_CSS]) {
    assert.match(css, /\.dk\{grid-template-columns:minmax\(0,1fr\)\}/, '비교표가 화면 전체를 넓히지 않게');
    assert.match(css, /@media screen and \(max-width:640px\)\{\n\.dk-cmp\{table-layout:auto\}\n\.dk-tbl,[\s\S]*?\.dk-tbl td:not\(\.c\)\{order:1;flex:1 1 100%/);
  }
});

test('알림판 ‘법이 바뀌었습니다’ — 좁은 폭에서는 눌리는 칸(무엇이 바뀌었나)을 빼고 예고 표는 그대로 둔다', () => {
  assert.match(read('public/ehojo.css'), /@media \(max-width:680px\)\{\.wl-grid:not\(\.pre-grid\)\{table-layout:auto\}.*\.wl-row>td:nth-child\(4\)\{display:none\}\}/);
  assert.match(fnSrc('renderWatch'), /무엇이 바뀌었나/);
});

test('필수 자치법규 마련현황 — 휴대폰 폭에서 머리는 줄을 바꾸고 목록은 표 안에서 민다', () => {
  assert.match(read('public/ehojo.css'), /@media \(max-width:640px\)\{\n\.hb-mand \.hb-cap\{flex-wrap:wrap;[^\n]*\n\.mand-grid\{min-width:560px\}/);
});

test('검진 보고서의 ‘조례 만들기 도우미’ — 결과 화면 안(sandbox)에서는 새 창으로 연다', () => {
  const box = read('public/index.html').match(/<iframe id="report"[^>]*sandbox="([^"]*)"/)[1].split(' ');
  assert.ok(box.includes('allow-popups') && box.includes('allow-popups-to-escape-sandbox'));
  assert.ok(!box.some((x) => x.startsWith('allow-top-navigation')), '바깥 화면을 옮기는 권한은 주지 않는다');
  assert.match(read('src/report/checkup-html.js'), /l\.target = window\.self === window\.top \? '_top' : '_blank'/);
});

test('시·군·구 목록 — 앞 시·도의 늦은 응답은 버린다', async () => {
  const s = stage({ sigunguSeq: 0, status: { sidos: [{ key: 'gg', name: '경기도' }, { key: 'cb', name: '충청북도' }] } });
  const load = s.run(fnSrc('loadSigungu'));
  load('gg'); load('cb');
  s.reply['/api/sigungu?sido=cb'][0].ok(['충청북도 청주시']); await tick();
  s.reply['/api/sigungu?sido=gg'][0].ok(['경기도 가평군']); await tick();
  assert.match(s.$('#hSigungu').innerHTML, /충청북도 본청.*청주시/);
});

test('작업 결과 — 받는 사이 다른 결과를 열거나 다른 화면으로 옮기면 앞 결과는 버린다', async () => {
  const shown = [];
  const s = stage({ openSeq: 0, viewing: null, resultId: null, alert: (m) => shown.push(m), openPanel() { s.openSeq++; }, showJob: (j) => shown.push(j.id) });
  const open = s.run(fnSrc('openJob'));
  open('a'); const b = open('b');
  s.reply['/api/jobs/b'][0].ok({ id: 'b', status: 'done' });
  assert.equal(await b, true);
  s.reply['/api/jobs/a'][0].ok({ id: 'a', status: 'done' }); await tick();
  const again = open('a');
  s.openSeq++; // 다른 메뉴로 옮김
  s.reply['/api/jobs/a'][1].no();
  assert.equal(await again, false);
  assert.deepEqual(shown, ['b']);
  for (const f of ['openPanel', 'goHome']) assert.match(fnSrc(f), /openSeq\+\+/);
});

test('비슷한 조례 시·도 — 상태를 다시 읽어도 빼 둔 곳은 빠진 채로', () => {
  const src = fnSrc('loadStatus').match(/^ {2}const unpicked = [\s\S]*?el\.checked = false;/m)[0];
  let boxes = [{ value: '서울특별시', checked: true }, { value: '경기도', checked: false }];
  const s = stage({ status: { regions: ['서울특별시', '경기도'] }, $$: () => boxes });
  Object.defineProperty(s.$('#regions'), 'innerHTML', { set(v) { boxes = [...v.matchAll(/value="([^"]+)" checked/g)].map((m) => ({ value: m[1], checked: true })); } });
  s.exec(src);
  assert.deepEqual(boxes.map((b) => b.checked), [true, false]);
});

test('담당자 — 저장하지 않은 글이 있으면 상태를 다시 읽어도 덮지 않는다', () => {
  const line = fnSrc('loadStatus').match(/^ {2}if \(status\.author .*$/m)[0];
  const s = stage({ status: { author: { dept: '총무과' } }, authorDirty: true });
  s.$('#authorForm [name=dept]').value = '회계과';
  s.exec(line);
  assert.equal(s.$('#authorForm [name=dept]').value, '회계과');
  s.authorDirty = false; s.exec(line);
  assert.equal(s.$('#authorForm [name=dept]').value, '총무과');
  assert.match(handlerSrc("$('#authorForm').addEventListener('submit'"), /authorDirty = false/);
});

test('의견조회 파일 — 고른 뒤 칸을 비워 같은 파일을 다시 고를 수 있다', () => {
  for (const id of ['dir', 'files']) {
    const s = stage({ reviewFiles: [], got: [] });
    s.setReviewFiles = (l) => s.got.push(...l);
    s.exec(app.match(new RegExp(`^\\$\\('#${id}'\\)\\.addEventListener\\('change'.*$`, 'm'))[0]);
    const target = { files: [{ name: '가.hwpx' }], value: '가.hwpx' };
    s.$(`#${id}`).on.change({ target });
    assert.equal(s.got[0].path, '가.hwpx');
    assert.equal(target.value, '');
  }
});

test('예시 넣기 — 두 번 누르면 나중 예시가 남고, 초기화한 뒤에는 채우지 않는다', async () => {
  const ex = [{ query: '가', name: '가 조례', intent: '가 요청' }, { query: '나', name: '나 조례', intent: '나 요청' }];
  const s = stage({ fillSeq: 0, chosen: null, keylessOther: () => false, KEYLESS_ONLY: '', nextExample: () => ex.shift(), fieldError() {}, unchoose() {}, showOrdinance() {}, setBusy() {}, pollers: new Map() });
  s.$('#ordChosen button');
  s.exec(handlerSrc("$('#amExample').addEventListener('click'"));
  const click = s.$('#amExample').on.click;
  click(); click();
  s.reply[`/api/ordinances?q=${encodeURIComponent('나')}`][0].ok([{ name: '나 조례', mst: 2 }]); await tick();
  s.reply[`/api/ordinances?q=${encodeURIComponent('가')}`][0].ok([{ name: '가 조례', mst: 1 }]); await tick();
  assert.equal(s.$('#intent').value, '나 요청');
  assert.equal(s.chosen.mst, 2);
  assert.match(fnSrc('resetPanel'), /name === 'amend'\) \{ fillSeq\+\+/);
  assert.match(fnSrc('watchAmend'), /if \(seq !== fillSeq \|\| chosen !== was\) return;/);
});

test('조문 보기 — 앞 조례의 늦은 오류는 버린다', async () => {
  const s = stage({ chosen: { mst: 1, name: '가 조례' }, loadUpstream() {}, lookSummary() {} });
  const show = s.run(fnSrc('showOrdinance'));
  show(1);
  s.chosen = { mst: 2, name: '나 조례' };
  s.$('#ovMeta').textContent = '본청 · 10개 조';
  s.reply['/api/ordinance/1'][0].ok({ error: '앞 조례 오류' }); await tick();
  assert.equal(s.$('#ovMeta').textContent, '본청 · 10개 조');
});

test('마련현황 — 앞에 고른 곳의 늦은 응답은 버리고, 기관을 바꾸면 볼 곳을 되돌린다', async () => {
  const seen = [];
  const s = stage({ mandPlace: '중구', mandTimer: null, mandTry: 0, renderMandatory: (r) => seen.push(r.v) });
  const load = s.run(fnSrc('loadMandatory'));
  load(); s.mandPlace = '서구'; load();
  s.reply[`/api/mandatory?place=${encodeURIComponent('서구')}`][0].ok({ v: '서구' }); await tick();
  s.reply[`/api/mandatory?place=${encodeURIComponent('중구')}`][0].ok({ v: '중구' }); await tick();
  assert.deepEqual(seen, ['서구']);
  assert.match(handlerSrc("$('#homeForm').addEventListener('submit'"), /org !== prevOrg\) mandPlace = ''/);
});

test('조례 만들기 도우미 — 앞 요청의 늦은 응답은 버린다', async () => {
  const s = stage({ kitSeq: 0, kitNow: null, fieldError() {}, aiUsable: () => false });
  s.$('#dkLaw').value = '평생교육법';
  const run = s.run(fnSrc('runKit'));
  run(['a']); run(['a', 'b']);
  const [one, two] = s.reply['/api/delegate-kit'];
  two.ok({ html: '둘', kit: { on: [{ id: 'a' }, { id: 'b' }] } }); await tick();
  one.ok({ html: '하나', kit: { on: [{ id: 'a' }] } }); await tick();
  assert.equal(s.$('#dkOut').innerHTML, '둘');
  assert.deepEqual(s.kitNow.on, ['a', 'b']);
});

test('조례 만들기 도우미 — 초기화(기관 바꾸기 포함)하면 결과를 비우고 오던 응답도 버린다', () => {
  const s = stage({ kitSeq: 3, kitNow: { law: '가' }, exampleTurn: {}, work: {}, rememberWork() {}, viewing: null, setBusy() {}, pollers: new Map(), snapshotWork() {}, window: { scrollTo() {} } });
  s.$('#dkOut').innerHTML = '대전광역시 가 조례';
  s.$('#job').classList = { contains: () => false };
  s.document = { querySelector: () => s.make() };
  s.run(fnSrc('resetPanel'))('enact');
  assert.equal(s.$('#dkOut').innerHTML, '');
  assert.deepEqual([s.kitNow, s.kitSeq], [null, 4]);
});

test('작업 기록 — 없음·찾는 것 없음·불러오지 못함을 나눠 알린다', async () => {
  const s = stage({ TYPE_LABEL: {}, AI_USED: {}, kindOf: (j) => j.type, when: String, loadChanges() {}, loadWatch() {}, loadPre() {}, loadMandatory() {}, showLastCheckup() {} });
  const load = s.run(fnSrc('loadHistory'));
  const say = async (f) => { load(); f(s.reply['/api/jobs'].at(-1)); await tick(); return s.$('#history').innerHTML; };
  assert.match(await say((r) => r.ok([])), /아직 기록이 없습니다/);
  s.$('#histQ').value = '없는 낱말';
  assert.match(await say((r) => r.ok([{ id: 'a', type: 'amend', title: '가 조례' }])), /찾는 기록이 없습니다/);
  assert.match(await say((r) => r.no()), /불러오지 못했습니다/);
  assert.match(s.$('#recentList').innerHTML, /불러오지 못했습니다/);
});

test('작업 기록 지우기 — 서버가 끊기면 지우지 못했다고 알린다', async () => {
  const said = [];
  const s = stage({ confirm: () => true, alert: (m) => said.push(m), loadHistory() {}, openJob() {}, adToken: () => null, adMem: null });
  s.exec(handlerSrc("$('#history').addEventListener('click'"));
  s.$('#history').on.click({ target: { closest: (q) => (q === '.hist-del' ? { dataset: { id: 'a' } } : null) } });
  s.reply['/api/jobs/a'][0].no(); await tick();
  assert.match(said[0], /지우지 못했습니다/);
});

test('기관 설정 — 서버가 끊기면 오류를 돌려준다(던지지 않음)', async () => {
  const s = stage({ adToken: () => null, adMem: null, adSetToken() {}, adDirty: true });
  const api = s.run(fnSrc('adApi'));
  const r = api('/api/admin/basics', {});
  s.reply['/api/admin/basics'][0].no();
  const got = await r;
  assert.equal(got.ok, false);
  assert.match(got.error, /서버에 연결하지 못했습니다/);
  assert.equal(s.adDirty, true, '저장하지 못했으니 고치던 표시는 남는다');
});

test('심의회 일정 — 날짜 칸 이름이 표 머리글과 같은 차례로 붙는다', () => {
  const src = app.match(/const SCHED_DATES = [\s\S]*?<\/tr>`;/)[0];
  const row = new Function('adVal', `${src} return schedRow({});`)((v) => v ?? '');
  const names = [...row.matchAll(/type="date"[^>]*aria-label="([^"]+)"/g)].map((m) => m[1]);
  const head = read('public/index.html').match(/id="adRows"><thead><tr>(.*?)<\/tr>/)[1];
  assert.deepEqual(names, [...head.matchAll(/scope="col">([^<]+)</g)].map((m) => m[1]).slice(0, 5));
});

test('우리 기관 바꾸기 — 서버가 끊기면 알리고 전 기관으로 되돌린다', async () => {
  const btn = { disabled: false, textContent: '저장' };
  const s = stage({ me: { home: '대전광역시', author: { org: '대전광역시' } }, authorDirty: false, FormData: class { * [Symbol.iterator]() {} }, loadStatus: async () => { throw new TypeError('Failed to fetch'); } });
  s.status.sidos = [{ key: 'cb', name: '충청북도' }];
  s.saveMe = (p) => { s.me = { ...s.me, ...p }; };
  s.$('#hSido').value = 'cb';
  s.exec(handlerSrc("$('#homeForm').addEventListener('submit'"));
  await s.$('#homeForm').on.submit({ preventDefault() {}, submitter: btn });
  assert.equal(s.me.home, '대전광역시');
  assert.match(s.$('#homeSaved').textContent, /바꾸지 못했습니다/);
  assert.deepEqual(btn, { disabled: false, textContent: '저장' });
});

test('저장을 막은 브라우저 — ‘그대로 두기’ 기억을 못 읽어도 결과를 보인다', () => {
  const line = app.match(/^const devKept = .*$/m)[0];
  const read1 = (localStorage) => new Function('localStorage', `${line} return devKept();`)(localStorage);
  assert.equal(read1({ getItem() { throw new Error('SecurityError'); } }).size, 0);
  assert.equal(read1({ getItem: () => '깨진 글' }).size, 0);
  assert.ok(read1({ getItem: () => '["a:0"]' }).has('a:0'));
  assert.equal(app.match(/localStorage\.getItem\('devKept'\)/g).length, 1, '읽는 곳은 하나');
});

/** 입법예고 화면을 통째로 돌린다 */
function notices() {
  const s = stage();
  s.location = { search: '', pathname: '/notices.html', origin: 'http://x' }; s.history = { replaceState() {} };
  s.document = { getElementById: (id) => { const el = s.$(id); el.options ??= []; return el; }, querySelectorAll: () => [], documentElement: { classList: { contains: () => false } } };
  s.exec(read('public/notices.js'));
  const sido = (v) => s.$('sido').on.change({ target: { value: v } });
  return { s, sido, url: (v) => `/api/notices?sido=${encodeURIComponent(v)}` };
}
const one = (title) => ({ updated: '2026-12-22', list: [{ title, org: title }] });

test('입법예고 모아보기 — 앞 조건의 늦은 응답은 버린다', async () => {
  const { s, sido, url } = notices();
  sido('대전'); sido('경기');
  s.reply[url('경기')][0].ok(one('경기 예고')); await tick();
  s.reply[url('대전')][0].ok(one('대전 예고')); await tick();
  assert.match(s.$('list').innerHTML, /경기 예고/);
});

test('입법예고 모아보기 — 불러오지 못하면 ‘없습니다’를 함께 보이지 않는다', async () => {
  const { s, sido, url } = notices();
  sido('대전');
  s.reply[url('대전')][0].ok({ updated: '2026-12-22', list: [] }); await tick();
  assert.equal(s.$('empty').hidden, false);
  sido('경기');
  s.reply[url('경기')][0].no(); await tick();
  assert.equal(s.$('count').textContent, '불러오지 못했습니다');
  assert.equal(s.$('empty').hidden, true);
});

test('의견·해제 — 서버가 끊기면 오류를 돌려준다(던지지 않음)', async () => {
  const s = stage({ wantOrg: '', adminOn: () => false });
  const r = s.run(fnSrc('api', read('public/opinions.js')))('/api/opinions', {});
  s.reply['/api/opinions'][0].no();
  const got = await r;
  assert.equal(got.ok, false);
  assert.match(got.error, /서버에 연결하지 못했습니다/);
});

test('의견·해제 — 받는 사이 다른 항목을 고르면 앞 항목으로 다시 그리지 않는다', async () => {
  const items = new Map([['b', { status: 'open', present: true }]]), wait = {};
  let drawn = 0;
  const s = stage({ sel: null, formOpen: false, sentMsg: '', itemOf: (id) => items.get(id), loadOne: (id) => new Promise((ok) => { wait[id] = ok; }), renderA: () => { drawn++; } });
  const pick = s.run(read('public/opinions.js').match(/^const pick = (.*);$/m)[1]);
  const a = pick('a'); await pick('b', true);
  wait.a(); await a;
  assert.deepEqual([s.sel, s.formOpen, drawn], ['b', true, 1]);
});
