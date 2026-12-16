/**
 * 법령 개정 감시(알림판 ‘법이 바뀌었습니다’) — src/law-watch.js, /api/law-watch, 새벽 작업
 * 실제 법제처·AI를 부르지 않는다(recent_law_changes 응답을 가짜로).
 * 정비안·개정안은 미리 만들지 않는다 — 단추를 눌러야 만든다(2026. 12. 11. 사용자 결정).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { shapeWatch, readWatch, buildWatch, watchFile } from '../src/law-watch.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8').replace(/\r\n/g, '\n');

/** recent_law_changes 응답 꼴(src/mcp/changes.js lawOut) */
const FAKE = {
  지자체: '대전광역시', 기간: '2026. 11. 11. ~ 2026. 12. 11.', 검진일: '2026. 12. 11.',
  기간에_시행된_법령_수: 173, 우리가_인용한_법령_수: 152, 고칠_필요_있음: 17,
  법령: [
    {
      법령: '산림보호법', 시행일: '2026. 11. 13.', 판단: '고칠 필요 있음 — 건강검진에서 고쳐야 할 것으로 판정', 영향받는_자치법규_수: 1,
      건강검진: { '고쳐야 할 것': 1, '확인이 필요한 것': 0, 참고: 0 }, 바뀐_조문: null, 바뀐_조문_알림: '받지 못했습니다',
      영향받는_자치법규: [{ 자치법규: '대전광역시 산불방지 및 지원 조례', 인용_조문: ['제4조'], 원문주소: 'https://www.law.go.kr/x' }],
      검진_항목: [{ 자치법규: '대전광역시 산불방지 및 지원 조례', 조문: '제4조', 칸: '고쳐야 할 것', 문제: '인용한 법 조문이 삭제됐습니다.', 이렇게_하세요: '옮겨 간 조문을 찾으세요.' }],
      원문주소: 'https://www.law.go.kr/법령/산림보호법',
    },
    {
      법령: '대한민국재향경찰회법', 옛_이름으로_인용: ['대한민국재향경우회법'], 시행일: '2026. 11. 20.', 개정_구분: '일부개정', 판단: '고칠 필요 있음 — 건강검진에서 고쳐야 할 것으로 판정', 영향받는_자치법규_수: 1,
      건강검진: { '고쳐야 할 것': 2 },
      바뀐_조문: [{ 조문: '제1조', 제목: '목적', 바뀜: '개정', 전: '옛 글', 후: '새 글' }],
      바뀐_조를_인용한_곳: [{ 자치법규: '대전광역시 재향경우회 지원 조례', 조문: '제2조', 인용한_조: '제5조', 원문주소: 'u' }],
      영향받는_자치법규: [{ 자치법규: '대전광역시 재향경우회 지원 조례', 인용_조문: ['제1조', '제2조'], 원문주소: 'u' }],
      검진_항목: [{ 자치법규: '대전광역시 재향경우회 지원 조례', 조문: '제1조, 제2조', 칸: '고쳐야 할 것', 문제: '법령 이름이 바뀌었는데 옛 이름으로 적혀 있습니다.', 이렇게_하세요: '지금 이름으로 바꾸세요.' }],
      원문주소: 'u',
    },
    {
      법령: '전자정부법', 시행일: '2026. 12. 3.', 판단: '바뀐 조를 인용한 곳 있음 — 개정 내용과 조례 문장을 대조하세요(우리 판단)', 영향받는_자치법규_수: 2,
      바뀐_조문: [], 바뀐_조를_인용한_곳: [], 영향받는_자치법규: [], 원문주소: 'u',
    },
  ],
  나머지: [{ 법령: '건축법', 시행일: '2026. 11. 12.', 영향받는_자치법규_수: 11, 검진_항목_수: 1 }],
};

test('shapeWatch: 판단을 세 칸으로, 이름만 바뀐 법령은 정비안 단추감, 날짜는 YYYY-MM-DD', () => {
  const w = shapeWatch(FAKE, { org: '대전광역시', day: '2026-12-11', checkupDay: '2026-12-11' });
  assert.equal(w.inForce, 173); assert.equal(w.cited, 152); assert.equal(w.toFix, 17); assert.equal(w.days, 30);
  const [a, b, c] = w.laws;
  assert.equal(a.level, 1); assert.equal(a.renamedOnly, false); assert.equal(a.eff, '2026-11-13');
  assert.match(a.what, /삭제됐습니다/);
  assert.equal(a.changedNote, '받지 못했습니다');
  assert.equal(b.renamedOnly, true);
  assert.match(b.what, /옛 이름 「대한민국재향경우회법」/);
  assert.match(b.what, /바뀐 조\(제5조\)를 인용한 곳이 1곳/);
  assert.deepEqual(b.changed[0], { label: '제1조', title: '목적', kind: '개정', before: '옛 글', after: '새 글' });
  assert.equal(c.level, 3, '우리 판단(대조)은 고쳐야 함으로 올리지 않는다');
  assert.deepEqual(w.rest, [{ name: '건축법', eff: '2026-11-12', ords: 11, items: 1 }]);
});

test('buildWatch → readWatch: 오늘·같은 검진 날짜일 때만 다시 쓰고, 정비안 파일은 만들지 않는다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-'));
  let asked = null;
  const w = await buildWatch('대전광역시', { dir, day: '2026-12-11', checkupDay: '2026-12-11', run: async (args) => { asked = args; return FAKE; } });
  assert.deepEqual(asked, { jurisdiction: '대전광역시', days: 30, max_laws: 10, max_items: 5 });
  assert.equal(w.laws.length, 3);
  assert.deepEqual(fs.readdirSync(dir), [path.basename(watchFile('대전광역시', dir))], '감시 파일 하나만 — 정비안·개정안은 미리 만들지 않는다');
  assert.ok(readWatch('대전광역시', { dir, day: '2026-12-11', checkupDay: '2026-12-11' }));
  assert.equal(readWatch('대전광역시', { dir, day: '2026-12-12', checkupDay: '2026-12-11' }), null, '날이 바뀌면 다시 계산');
  assert.equal(readWatch('대전광역시', { dir, day: '2026-12-11', checkupDay: '2026-12-12' }), null, '새 검진이 있으면 다시 계산');
  assert.equal(readWatch('세종특별자치시', { dir, day: '2026-12-11' }), null);
});

test('새벽 작업: 검진 뒤 감시만 계산하고 정비안은 만들지 않는다', () => {
  const cmd = read('scripts', 'dawn-checkup.cmd');
  assert.ok(cmd.indexOf('checkup-batch.js') < cmd.indexOf('scripts\\law-watch.js'), '검진 다음에 감시');
  assert.ok(!/fix|정비안 만들|runFix|runBulk/.test(read('scripts', 'law-watch.js').replace(/정비안·개정안은 만들지 않는다/, '')), '감시 스크립트는 정비안을 만들지 않는다');
  assert.ok(!/runFix|runBulk/.test(read('src', 'law-watch.js')));
});

test('서버·화면: /api/law-watch, 새벽 검진으로 정비안(누를 때만), 조례 고치기 채우기, 지난 검진 비교를 한 칸에', () => {
  const server = read('src', 'server.js'), index = read('public', 'index.html'), app = read('public', 'app.js'), css = read('public', 'ehojo.css');
  assert.match(server, /p === '\/api\/law-watch'\) return send\(res, 200, lawWatchFor\(getHome\(\)\.org\)\)/);
  assert.match(server, /params\.from === 'batch' \? batchResult\(getHome\(\)\.org\)/);
  assert.match(server, /if \(p\.from === 'batch'\) \{\n\s+if \(!batchResult\(getHome\(\)\.org\)\) throw/);
  // 한 칸: 감시 목록 + 지난 검진 비교(자세히) + 초안까지만
  assert.match(index, /<h2 id="hbChgT">법이 바뀌었습니다<\/h2>/);
  assert.ok(index.indexOf('id="hbWatchList"') < index.indexOf('id="hbWeek"'), '감시가 위, 지난 검진 비교가 아래');
  assert.match(index, /<h3>지난 검진과 비교<\/h3>/);
  assert.match(index, /초안까지만 만듭니다\. 고칠지 정하고 확정하는 일은 담당자가 합니다\./);
  assert.ok(!/id="hbChgList"/.test(index), '법령별 줄은 감시 목록 하나로');
  assert.match(app, /fetch\('\/api\/law-watch'\)/);
  assert.match(app, /function showWatchBox\(\) \{ \$\('#hbChg'\)\.hidden = !watch\?\.laws\?\.length && \$\('#hbWeek'\)\.hidden; \}/);
  // 정비안은 단추를 눌렀을 때만 — 불러올 때 작업을 시작하지 않는다
  const load = app.slice(app.indexOf('async function loadWatch'), app.indexOf('const shortOrd'));
  assert.ok(!/startJob/.test(load));
  assert.match(app, /if \(e\.target\.closest\('\[data-watch-fix\]'\)\) \{[\s\S]{0,200}startJob\('조례 정비안', \{ type: 'fix', params: \{ from: 'batch' \} \}\)/);
  assert.match(app, /async function watchAmend\(L, item\) \{/);
  assert.match(app, /개정\(\$\{upDot\(L\.eff\)\} 시행\)에 맞춰/);
  assert.match(app, /if \(from === 'batch'\) \{ window\.open\(`\/stats\/report\//);
  // 기본은 접힘, 법령은 ‘바뀐 것’과 같은 hb-grid 표 한 줄씩, 줄을 누르면 맞대 보기(2026. 12. 16.)
  assert.match(index, /<div class="hb-fold-body" id="hbChgBody" hidden>/);
  assert.match(index, /id="hbChgToggle" aria-expanded="false" aria-controls="hbChgBody">펼치기</);
  assert.match(app, /localStorage\.getItem\(CHG_OPEN_KEY\) === '1'/, '펼친 적이 없으면 접힘');
  assert.match(app, /<table class="hb-grid wl-grid">/);
  assert.match(app, /L\.future \? \['b', '시행 예정'\]/, '시행 전 개정은 파란 시행 예정');
  assert.match(app, /바뀐 조문과 우리 조문 맞대 보기/);
  assert.match(app, /data-watch-amend="\$\{i\}" data-item="\$\{k\}">이 조례 초안 쓰기/);
  assert.ok(!/그 밖에 우리가 인용한 법령/.test(app), '나머지 법령은 줄글 대신 접은 격자 표');
  assert.match(app, /<ul class="wl-rest">/);
  assert.match(css, /\.wl-grid td\{height:28px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:0\}/);
});
