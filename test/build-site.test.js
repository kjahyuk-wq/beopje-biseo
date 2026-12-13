// 결과 사이트(scripts/build-site.js) — 가짜 자료로: 보고서와 같은 칸 구조인지, 줄 세우기 문구가 없는지, 공개 자료만 들어가는지
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildSite, maskPii, orgId, orgPiece, readAccuracy, readMeta, ACC_OTHER, UNSURE_NOTE, loadResults, publicResult, viewScript, PIECE_KEYS, PUBLIC_KEYS, REPO_URL, ISSUES_URL } from '../scripts/build-site.js';
import { checkupItems, bucketCounts, KINDS } from '../src/report/checkup-items.js';
import { BUCKET_UI } from '../src/report/checkup-items-view.js';

const SECRET = '담당자홍길동-비공개-7f3a';
const ord = (name, mst) => ({ name, mst, link: `https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=${mst}`, department: `안전과 재난계(042-123-4567) ${SECRET}`, kind: '조례' });
const fake = (org, level, extra = {}) => ({
  home: { org, level, partial: false }, date: '2026-11-27', dataFrom: '2026-11-26', dataTo: '2026-11-27', dataMain: '2026-11-27',
  ordinances: 100, citations: 500,
  issues: [
    { type: 'renamed', level: 'high', law: '옛이름법', current: '새이름법', link: 'https://www.law.go.kr/법령/새이름법', ordinance: ord(`${org} 가나다 조례`, '1'), article: { label: '제3조', title: '정의' }, context: '「옛이름법」 제2조에 따른다. 문의 042-270-1234, 담당 hong@example.go.kr, 주민등록번호 900101-1234567' },
    { type: 'renamed', level: 'high', law: '옛이름법', current: '새이름법', link: 'https://evil.example/x', ordinance: ord(`${org} 가나다 조례`, '1'), article: { label: '제5조', title: '위원회' }, context: '「옛이름법」 제9조' },
    { type: 'missingPart', level: 'medium', law: '어떤법', current: '어떤법', where: '제5조제2항', lawTitle: '공청회', ordinance: ord(`${org} 라마바 조례`, '2'), article: { label: '제8조', title: '' }, context: '법 제5조제2항에 따른' },
  ],
  gaps: [{ type: 'gap', law: '지방공무원법', label: '제58조', title: '집단행위의 금지', link: 'https://www.law.go.kr/법령/지방공무원법', sentence: '범위는 조례로 정한다.', optional: false, residual: false, citingOrdinances: [ord(`${org} 복무 조례`, '3')], citingDepts: [`총무과 ${SECRET}`], citingCount: 1 }],
  terms: [{ ordinance: ord(`${org} 사바 조례`, '4'), items: [{ kind: 'ministry', where: '제2조', text: '안전행정부장관이 정한다', cite: '안전행정부', target: '행정안전부', verdict: 'sure' }] }],
  rights: [{ ordinance: ord(`${org} 아자 조례`, '5'), items: [{ kind: 'rights', where: '제7조', text: '사업자는 신고하여야 한다', cite: '의무', verdict: 'check', tier: 2, why: '주민·사업자가 할 일을 정했습니다' }] }],
  covered: [], summary: { high: 2, medium: 1, ordinancesHit: 2, byType: { renamed: 2, missingPart: 1 } },
  // 공개하면 안 되는 것 — 의견·해제 기록, 오류 기록(내부 경로), 그 밖의 칸
  opinions: [{ id: 'x', text: `의견 ${SECRET}`, by: 'hong@example.go.kr' }], dismissed: { x: SECRET }, errors: [`C:\\Users\\someone\\out ${SECRET}`], judgedAt: SECRET,
  ...extra,
});

function build() {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-test-'));
  const results = [fake('가상도', 'sido'), fake('가상도 하늘시', 'sigungu', { covered: ['지방공무원법|제58조'], gaps: [] }), fake('가상도 바다군', 'sigungu')];
  const r = buildSite({ results, outDir });
  const files = fs.readdirSync(path.join(outDir, 'data')).map((f) => fs.readFileSync(path.join(outDir, 'data', f), 'utf8'));
  return { outDir, r, files, html: fs.readFileSync(path.join(outDir, 'index.html'), 'utf8'), piece: (org) => JSON.parse(fs.readFileSync(path.join(outDir, 'data', `${orgId(org)}.json`), 'utf8')) };
}

test('결과 사이트: 줄 세우기 화면·문구와 기관끼리 견주는 숫자가 없다', () => {
  const { outDir, html, files } = build();
  const all = [html, ...files].join('\n');
  assert.doesNotMatch(all, /순위|랭킹|최다|가장 많|100건당|번째로 많|평균|꼴찌|상위 \d+곳|1위|줄 세/);
  // 첫 화면에는 기관 이름과 번호만 — 기관별 숫자는 고를 때 받는 조각에만 있다
  const boot = JSON.parse(html.match(/<script id="boot" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.deepEqual(Object.keys(boot).sort(), ['built', 'dataText', 'orgs', 'sidos', 'tags']);
  assert.equal(boot.orgs.length, 3);
  for (const o of boot.orgs) assert.deepEqual(o.map((v) => typeof v), ['string', 'string', 'number']);
  fs.rmSync(outDir, { recursive: true, force: true });
});

test('결과 사이트: 공개 자료만 — 의견·해제 기록, 담당자·부서, 오류 기록, 환경변수 값이 들어가지 않는다', () => {
  process.env.SITE_TEST_FAKE_API_KEY = 'sk-site-test-should-never-appear-91c2';
  const { outDir, r, html, files } = build();
  const all = [html, ...files].join('\n');
  assert.ok(!all.includes(SECRET), '심어 둔 비공개 글이 나옴');
  assert.doesNotMatch(all, /042-270-1234|hong@example|900101-1234567|042-123-4567|재난계|총무과|담당 부서:/);
  assert.doesNotMatch(all, /의견 보내기|정비안 만들기|opinion|dismiss|judgedAt/i);
  // 환경변수(.env 가 들어왔다면 그 값도) 가운데 비밀스러운 이름의 값은 어디에도 없다 — 값은 출력하지 않는다
  for (const [k, v] of Object.entries(process.env)) if (/KEY|TOKEN|SECRET|PASS|OC$|CRED/i.test(k) && String(v).length >= 8) assert.ok(!all.includes(v), `환경변수 ${k}의 값이 사이트에 들어감`);
  delete process.env.SITE_TEST_FAKE_API_KEY;
  assert.match(all, /전화번호 가림/);
  assert.equal(r.pii['주민등록번호'], 3);
  // 조각의 열쇠는 정해 둔 것뿐 (also·same 안은 칸 번호와 종류 열쇠)
  const walk = (v, where) => {
    if (Array.isArray(v)) return v.forEach((x) => walk(x, where));
    if (!v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) {
      if (where === 'also' || where === 'same') { assert.match(k, /^([123]|[a-z]+)$/); continue; }
      assert.ok(PIECE_KEYS.has(k), `정해 두지 않은 열쇠: ${k}`);
      walk(x, k);
    }
  };
  for (const f of files) walk(JSON.parse(f), '');
  // 주소는 공개 원문(법제처·자치법규정보시스템), 공개 저장소, 공개 원격 MCP 주소뿐
  for (const u of all.match(/https?:\/\/[^\s"'<>)]+/g) ?? []) assert.match(u, /^https:\/\/(www\.)?(law\.go\.kr|elis\.go\.kr|github\.com\/kjahyuk-wq\/beopje-biseo|211-233-218-7\.sslip\.io\/mcp$)/, u);
  // 결과 파일에서 정해 둔 칸만 읽는다
  assert.deepEqual(Object.keys(publicResult(fake('가상도', 'sido'))).filter((k) => !PUBLIC_KEYS.includes(k)), []);
  fs.rmSync(outDir, { recursive: true, force: true });
});

test('결과 사이트: 저장 폴더의 하위 폴더(의견·이력)와 결과가 아닌 파일은 읽지 않는다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-stats-'));
  fs.writeFileSync(path.join(dir, '가상도.json'), JSON.stringify(fake('가상도', 'sido')));
  fs.mkdirSync(path.join(dir, 'opinions')); fs.writeFileSync(path.join(dir, 'opinions', '가상도.json'), JSON.stringify(fake('의견도', 'sido')));
  fs.mkdirSync(path.join(dir, 'history.json')); // 폴더 이름이 .json 이어도
  fs.writeFileSync(path.join(dir, 'dismissed.json'), JSON.stringify({ x: SECRET }));
  const { results } = loadResults({ statsDir: dir });
  assert.deepEqual(results.map((r) => r.home.org), ['가상도']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('결과 사이트: 보고서와 같은 칸 구조와 등급 말 — 세 칸 + 따로 세는 ‘자동 판정이 어려운 것’, 칸 안은 종류 → 조례 → 항목', () => {
  const { outDir, piece } = build();
  const d = piece('가상도');
  const items = checkupItems(fake('가상도', 'sido'));
  const c = bucketCounts(items);
  for (const b of [1, 2, 3, 4]) assert.deepEqual(d.counts[b], { n: c[b].n, ords: c[b].ords }, `칸 ${b}`);
  assert.equal(d.counts.total, c.total);
  assert.deepEqual(d.buckets.map((b) => b.b), [1, 2, 3, 4]);
  // 권리 제한·의무(unsure)는 넷째 칸에만, 세 칸 합에는 없다
  const b4 = d.buckets.find((b) => b.b === 4);
  assert.ok(b4.kinds.length && b4.kinds.every((k) => k.key.startsWith('rights')));
  assert.equal(d.counts[4].n, 1);
  assert.ok(d.buckets.filter((b) => b.b < 4).every((b) => b.kinds.every((k) => !k.key.startsWith('rights') || b.b === 3)));
  const b1 = d.buckets.find((b) => b.b === 1);
  assert.deepEqual(b1.kinds.map((k) => k.key), ['cite', 'gap', 'org']); // KINDS 차례
  const cite = b1.kinds[0];
  assert.equal(cite.name, KINDS.cite[0]);
  const g = cite.groups[0];
  assert.equal(g.name, '가상도 가나다 조례');
  assert.equal(g.n, 2); // 두 조 = 2건
  assert.equal(g.items[0].where, '제3조, 제5조');
  assert.ok(!JSON.stringify(d).includes('evil.example'));
  // 옛 등급 말은 쓰지 않는다
  const all = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8') + JSON.stringify(d);
  assert.doesNotMatch(all, /손봐야 할 수 있음|낮춤|고쳐야 할 곳 후보|위임 공백 후보/);
  for (const b of [1, 2, 3, 4]) assert.ok(viewScript().includes(BUCKET_UI[b].title));
  fs.rmSync(outDir, { recursive: true, force: true });
});

test('결과 사이트: 보고서 그리기 코드를 그대로 넣는다 — 브라우저에서 같은 HTML이 나온다', async () => {
  const { outDir, html, piece } = build();
  const view = await import('../src/report/checkup-items-view.js');
  // 사이트에 넣은 스크립트를 따로 돌려 본다(DOM 없이 문자열 함수만)
  const CKV = new Function(`${viewScript()}return CKV;`)();
  const d = piece('가상도');
  const buckets = d.buckets.map((b) => ({ bucket: b.b, groups: new Array(b.g), kinds: b.kinds.map((k) => ({ ...k, groups: k.groups.map((g) => ({ ...g, items: g.items.map((x) => ({ ...x, group: { link: g.link } })) })) })) }));
  assert.equal(CKV.bucketsHtml(buckets, { counts: d.counts }), view.bucketsHtml(buckets, { counts: d.counts }));
  const out = CKV.summaryHtml(d.counts, buckets);
  for (const w of ['고쳐야 할 것', '확인이 필요한 것', '참고', '자동 판정이 어려운 것']) assert.ok(out.includes(w), w);
  assert.ok(html.includes('const CKV = (() => {'));
  assert.ok(html.includes('.sum3{')); // 보고서 모양(ITEMS_CSS)
  fs.rmSync(outDir, { recursive: true, force: true });
});

test('결과 사이트: 첫 화면은 짧게, 안내문과 공유 미리보기', () => {
  const { outDir, html } = build();
  const acc = readAccuracy();
  for (const s of ['자동 점검 결과이며 법률 자문이 아닙니다', '최종 판단은 담당 부서가 합니다', '법제처 자료 2026. 11. 27. 기준', '구자혁', '2026 공공 AI 대전환 챌린지 최우수상(행정안전부 장관상)', '법제처 국가법령정보센터 Open API', '법제비서 받기', REPO_URL, ISSUES_URL, 'property="og:title"', 'property="og:description"', acc.rows[0][1], '고쳐야 할 것', '확인이 필요한 것', '자동 판정이 어려운 것']) assert.ok(html.includes(s), `없음: ${s}`);
  // 첫 화면 안내는 한두 줄 — #home 안의 줄글(p)은 짧게
  const home = html.slice(html.indexOf('<section id="home">'), html.indexOf('<section id="org"'));
  const paras = [...home.matchAll(/<p class="lead">([\s\S]*?)<\/p>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  assert.equal(paras.length, 1);
  assert.ok(paras[0].length <= 70, paras[0]);
  assert.doesNotMatch(home, /class="about"/);
  assert.doesNotMatch(html, /og:image/);
  assert.match(html, /name="robots" content="noindex"/); // 기본은 검색에 드러내지 않음
  // 밖에서 받는 것이 없다 (글꼴·스크립트·모양 모두 한 파일 안에)
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+rel="stylesheet"|@import|url\(/);
  assert.doesNotMatch(html, /\{\{[A-Z_0-9]+\}\}/);
  fs.rmSync(outDir, { recursive: true, force: true });
});

test('결과 사이트: 정확도는 잰 범위와 함께, ‘자동 판정이 어려운 것’에는 숫자를 적지 않는다', () => {
  const { outDir, html } = build();
  const acc = readAccuracy();
  const list = html.match(/<ul class="acc-list">([\s\S]*?)<\/ul>/)[1];
  const lines = [...list.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  assert.equal(lines.length, 4);
  assert.match(lines[0], new RegExp(`^고쳐야 할 것 대전 등 7개 기관 ${acc.rows[0][1].replace('.', '\\.')}\\(\\d+건\\), 서울 98\\.5%\\(68건\\) — 표본 원문 대조$`));
  assert.equal(lines[1], `확인이 필요한 것 대전 등 7개 기관 ${acc.rows[1][1]}`);
  assert.equal(lines[2], `위임 공백(의무) ${acc.rows[2][1]}`);
  assert.equal(lines[3], `자동 판정이 어려운 것 ${UNSURE_NOTE}`);
  assert.doesNotMatch(lines[3], /\d/);
  // 다른 지역 표본은 ‘자세히’ 안에만
  const det = html.slice(html.indexOf('<details class="acc">'), html.indexOf('</details>'));
  for (const o of ACC_OTHER.rows) assert.ok(det.includes(`<th scope="row">${o.org}</th>`), o.org);
  assert.doesNotMatch(det, /자동 판정이 어려운|권리 제한/);
  fs.rmSync(outDir, { recursive: true, force: true });
});

test('결과 사이트: 자료 기준일은 저장본 메타(stats.meta.json)를 따른다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-meta-'));
  fs.writeFileSync(path.join(dir, 'stats.meta.json'), JSON.stringify({ from: '2026-11-26', to: '2026-12-01', main: '2026-11-27', count: 1 }));
  const meta = readMeta(path.join(dir, 'stats.json.gz'));
  assert.deepEqual(meta, { main: '2026-11-27', from: '2026-11-26', to: '2026-12-01' });
  const r = buildSite({ results: [fake('가상도', 'sido')], outDir: path.join(dir, 'site'), meta });
  assert.deepEqual(r.data, meta);
  assert.ok(fs.readFileSync(path.join(dir, 'site', 'index.html'), 'utf8').includes('법제처 자료 2026. 11. 27. 기준(일부 2026. 11. 26. ~ 2026. 12. 1.)'));
  fs.writeFileSync(path.join(dir, 'stats.meta.json'), '{"main":"어제"}');
  assert.equal(readMeta(path.join(dir, 'stats.json.gz')), null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('결과 사이트: 개인정보 꼴 가리기 — 날짜·조문 번호는 건드리지 않는다', () => {
  assert.equal(maskPii('2012-12-31 이전, 법률 제3533호, 제31조의4, 1천만원 이하'), '2012-12-31 이전, 법률 제3533호, 제31조의4, 1천만원 이하');
  assert.equal(maskPii('전화 02)123-4567, 1588-1234'), '전화 (전화번호 가림), (전화번호 가림)');
  assert.ok(!JSON.stringify(orgPiece(fake('가상도 바다군', 'sigungu'))).includes('hong@example'));
});

test('결과 사이트: 다시 만들면 없어진 기관의 조각을 지운다', () => {
  const { outDir } = build();
  buildSite({ results: [fake('가상도', 'sido')], outDir });
  assert.deepEqual(fs.readdirSync(path.join(outDir, 'data')), [`${orgId('가상도')}.json`]);
  fs.rmSync(outDir, { recursive: true, force: true });
});

test('결과 사이트: 보고서와 같은 표와 오른쪽 패널 — 먼저 차려 두고 기관 화면을 그릴 때마다 다시 맞춘다', () => {
  const { html } = build();
  assert.match(html, /function panelScript\(\)/);
  assert.match(html, /html\.ckt \.ord \.it\{/);
  // 패널 스크립트가 사이트 스크립트보다 앞에, 사이트는 그린 뒤 refresh 를 부른다
  assert.ok(html.indexOf('function panelScript()') < html.indexOf('window.ckPanel?.refresh()'));
});
