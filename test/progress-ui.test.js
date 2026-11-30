// 진행 화면 다듬기(2026. 11. 27.) — 오래 걸리는 작업은 단계·몇 번째인지를 화면에 알리고, 펼쳐 보던 ‘진행 기록’은 뺀다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOrgDict } from '../src/checkup/orgnames.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('옛 기관 이름 모으기: 읽은 판 수와 몇 번째 자치법규인지를 진행으로 알린다(결과는 그대로)', async () => {
  const list = [{ name: '가나시 행정기구 및 정원 조례', mst: 'a' }, { name: '가나시 행정기구 및 정원 조례 시행규칙', mst: 'b' }, { name: '가나시 주차장 조례', mst: 'c' }];
  const api = {
    getOrdinance: async (mst) => ({ mst, name: list.find((o) => o.mst === mst[0])?.name ?? mst, articles: [{ title: '', text: '' }], addenda: [] }),
    ordinanceVersions: async (name) => (name.endsWith('시행규칙') ? ['b', 'b1', 'b2'] : ['a', 'a1']).map((mst, i) => ({ mst, effective: `2020010${i + 1}` })),
  };
  const seen = [];
  const withProgress = await buildOrgDict({ home: { org: '가나시' }, list, api, progress: (...a) => seen.push(a) });
  const without = await buildOrgDict({ home: { org: '가나시' }, list, api });
  assert.deepEqual(seen, [['read', 0, 2, [0, 2]], ['read', 1, 2, [0, 2]], ['read', 0, 3, [1, 2]], ['read', 1, 3, [1, 2]], ['read', 2, 3, [1, 2]], ...[0, 1, 2, 3, 4].map((k) => ['pick', k, 5])]);
  assert.equal(withProgress.versions, without.versions);
  assert.deepEqual([...withProgress.dict], [...without.dict]);
});

test('화면: 펼쳐 보는 ‘진행 기록’은 없고, 단계 줄·진행 막대·알림 칸이 있다', () => {
  const html = read('public/index.html');
  assert.ok(!/log-wrap|id="log"|진행 기록/.test(html), '진행 기록 칸이 남아 있음');
  for (const id of ['jobSteps', 'jobBar', 'jobNow', 'jobCount', 'jobPct', 'jobTip', 'jobNotes']) assert.ok(html.includes(`id="${id}"`), `${id} 없음`);
  const js = read('public/app.js');
  assert.ok(!/['"`]#log['"`]|appendLog/.test(js), '화면 코드가 아직 진행 기록 칸을 씀');
});

test('화면: 서버가 알리는 단계를 모두 그릴 수 있다(모르는 단계가 오면 막대가 멈춘다)', () => {
  const js = read('public/app.js');
  const plan = js.slice(js.indexOf('const PROGRESS = {'), js.indexOf('const TIP_EVERY'));
  const stagesOf = (src, re) => [...new Set([...src.matchAll(re)].map((m) => m[1]))];
  // 옛 기관 이름 묶음은 두 단계(받기 orgnames · 가려내기 orgdict)를 한 줄에서 골라 알린다
  const checkup = [...stagesOf(read('src/checkup/index.js') + read('src/server.js').replace(/progressOf\('selfcheck'\)/g, ''), /progress(?:Of\('checkup'\))?\('([a-z]+)'/g), ...stagesOf(read('src/checkup/index.js'), /'(org(?:dict|names))'/g)];
  const self = stagesOf(read('src/enact/selfcheck-all.js'), /progress\('([a-z]+)'/g);
  assert.deepEqual(checkup.sort(), ['directives', 'gaps', 'judge', 'laws', 'list', 'orgdict', 'orgnames', 'read', 'report']);
  assert.deepEqual(self.sort(), ['check', 'list', 'report']);
  const [ck, sc] = plan.split('selfcheck: {');
  for (const s of checkup) assert.ok(new RegExp(`\\b${s}: \\[`).test(ck), `건강검진 단계 ${s}를 화면이 모름`);
  for (const s of self) assert.ok(new RegExp(`\\b${s}: \\[`).test(sc), `자가진단 단계 ${s}를 화면이 모름`);
});

test('움직임 줄이기: 진행 막대의 빛·숨 쉬는 점·안내 글 효과를 끈다', () => {
  const css = read('public/app.css').replace(/\r/g, '');
  const reduce = css.slice(css.lastIndexOf('@media (prefers-reduced-motion:reduce){\n  .progress span'));
  assert.match(reduce, /\.progress\.det span::after,\.steps li\.now i::after,\.job-tip\.in\{animation:none\}/);
  assert.match(reduce, /\.progress\.det span\{[^}]*transition:none/);
});
