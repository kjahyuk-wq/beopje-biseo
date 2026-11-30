// 화면별 도움말(?)과 사용자 매뉴얼 — 화면마다 매뉴얼 쪽이 있고, 쪽 안의 링크·그림이 모두 있는 파일을 가리키는지.
// 매뉴얼은 scripts/manual/content.js 를 고친 뒤 `node scripts/build-manual.js` 로 다시 만든다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREENS } from '../scripts/manual/content.js';
import { OUT, PDF_NAME, render } from '../scripts/build-manual.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8').replace(/\r\n/g, '\n');
const index = read('public', 'index.html');

test('도움말: 화면마다 ? 단추가 있고 그 화면의 매뉴얼 쪽이 있다', () => {
  const panels = [...index.matchAll(/data-panel="([a-z]+)"/g)].map((m) => m[1]);
  assert.ok(panels.length >= 9);
  for (const name of ['home', ...panels]) {
    const a = index.match(new RegExp(String.raw`<a class="help" href="/manual/${name}\.html" target="_blank" rel="noopener" data-help="${name}" aria-label="([^"]+) 도움말\(새 창\)"`));
    assert.ok(a, `${name} 화면에 ? 단추가 없다`);
    assert.ok(fs.existsSync(path.join(OUT, `${name}.html`)), `매뉴얼 쪽이 없다: ${name}.html`);
    const s = SCREENS.find((x) => x.id === name);
    assert.ok(s, `매뉴얼 내용이 없다: ${name}`);
    assert.equal(a[1], s.name, '단추 이름과 매뉴얼의 화면 이름이 같아야 한다');
  }
  // 업무 화면의 단추는 제목(h2) 앞 — 제목 바로 뒤 요소를 짚는 꾸밈(h2+.group)과 제목 읽기를 건드리지 않는다
  assert.equal([...index.matchAll(/data-panel="[a-z]+" hidden>\s*<a class="help"[^>]*>\?<\/a>\s*<h2>/g)].length, panels.length);
  assert.match(read('public', 'app.js'), /a\.help[\s\S]{0,600}window\.open\([\s\S]{0,60}'_blank', 'noopener/);
});

test('도움말: 매뉴얼 쪽의 링크와 그림이 모두 있는 파일을 가리킨다', () => {
  const pages = fs.readdirSync(OUT).filter((f) => f.endsWith('.html'));
  assert.deepEqual(pages.sort(), [...SCREENS.map((s) => `${s.id}.html`), 'index.html', 'all.html'].sort());
  for (const page of pages) {
    const html = read('public', 'manual', page);
    const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    for (const [, ref] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^(data:|https?:)/.test(ref)) continue;
      const [file, hash] = ref.split('#');
      if (file) assert.ok(fs.existsSync(path.join(OUT, file)), `${page}: 없는 파일 ${file}`);
      else assert.ok(ids.has(hash), `${page}: 없는 자리 #${hash}`);
    }
  }
});

test('도움말: 그림마다 번호 자리와 설명 수가 맞다', () => {
  const marks = JSON.parse(read('scripts', 'manual', 'marks.json'));
  for (const s of SCREENS) {
    for (const key of ['path', 'before', 'when', 'after']) assert.ok(s[key], `${s.id}: ${key}`);
    assert.ok(s.tasks.length && s.sections.length);
    for (const sec of s.sections.filter((x) => x.shot)) {
      const m = marks[sec.shot.id];
      assert.ok(m, `번호 자리가 없다: ${sec.shot.id}`);
      assert.equal(m.marks.length, sec.steps.length, `${sec.shot.id}: 번호와 설명 수`);
      assert.ok(m.marks.every((r) => r && r.every((v) => v >= 0 && v <= 100)), `${sec.shot.id}: 그림 밖 번호`);
    }
  }
});

test('도움말: 올라 있는 쪽이 지금 내용으로 만든 것과 같다 (build-manual.js 다시 돌렸는지)', () => {
  const pdf = fs.existsSync(path.join(OUT, PDF_NAME));
  for (const [name, html] of Object.entries(render({ pdf }))) assert.equal(read('public', 'manual', name), html, `${name} — node scripts/build-manual.js 를 다시 돌리세요`);
  // 내려받기가 서버에서 제 형식으로 나가게
  assert.match(read('src', 'server.js'), /'\.png': 'image\/png', '\.pdf': 'application\/pdf'/);
});
