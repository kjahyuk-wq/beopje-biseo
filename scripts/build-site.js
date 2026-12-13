#!/usr/bin/env node
/**
 * 결과 사이트 만들기 — 전국 조례 건강검진 결과를 설치 없이 링크 하나로 보는 정적 사이트(site/)를 만든다.
 *
 *   node scripts/build-site.js                       out/stats(없으면 snapshot/stats.json.gz) → site/
 *   node scripts/build-site.js --stats <폴더> --out <폴더> --url https://… --index
 *
 * 만드는 것: site/index.html(화면·스크립트를 한 파일에 — 외부 CDN 없음), site/data/<기관 번호>.json(기관마다 한 조각, 고를 때만 받음)
 * 지키는 것
 *   - 판정을 새로 하지 않는다. 보고서와 같은 코드로 칸을 나누고 그린다:
 *     항목·칸 숫자는 src/report/checkup-items.js(checkupItems·bucketCounts·bucketGroups), 그리기는 src/report/checkup-items-view.js 를
 *     그대로 브라우저에 넣어 쓴다(베껴 만들지 않음). 칸 규칙은 src/checkup/bucket.js CERTAINTY.
 *   - 기관끼리 견주는 숫자(순위·100건당·시도별)는 내보내지 않는다. 첫 화면에는 전국 합계만.
 *   - 공개 자료(법령·자치법규에서 나온 검진 결과)만 내보낸다. 결과 파일에서 정해 둔 칸만 골라 쓰고(PUBLIC_KEYS),
 *     담당 부서·의견·해제 기록·오류 기록은 넣지 않는다. 조례 문장의 전화번호·주민등록번호·전자우편 꼴은 가린다(maskPii).
 * 다시 돌리면 site/index.html 과 site/data/*.json 을 새로 쓴다(없어진 기관의 조각은 지운다).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkupItems, bucketCounts, bucketGroups, TAGS } from '../src/report/checkup-items.js';
import { ITEMS_CSS } from '../src/report/checkup-items-view.js';
import { ITEMS_PANEL_CSS, itemsPanelJs } from '../src/report/checkup-items-panel.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'scripts', 'site');
const VIEW = path.join(ROOT, 'src', 'report', 'checkup-items-view.js');
export const REPO_URL = 'https://github.com/kjahyuk-wq/beopje-biseo';
export const ISSUES_URL = `${REPO_URL}/issues`;
// 화면의 시·도 순서(행정구역 순)
const SIDO_ORDER = ['서울특별시', '부산광역시', '대구광역시', '인천광역시', '광주광역시', '대전광역시', '울산광역시', '세종특별자치시', '경기도', '강원특별자치도', '충청북도', '충청남도', '전북특별자치도', '전라남도', '전남광주통합특별시', '경상북도', '경상남도', '제주특별자치도'];
// 정확도 표를 읽지 못했을 때 쓰는 값 (public/index.html #ckScope, 2026. 11. 30. 현재)
const ACCURACY_FALLBACK = {
  caption: '정확도 (2026. 11. 28. 표본 측정 · 7개 기관 표본 원문 대조)',
  rows: [['고쳐야 할 곳', '98.9%', '178곳 중 176곳 맞음', '96.0 ~ 99.7%'], ['확인할 곳', '81.3%', '32곳 중 26곳 맞음', '64.7 ~ 91.1%'], ['위임 공백(의무)', '82.5%', '40건 중 33건 맞음', '68.0 ~ 91.3%']],
};
// 위 표를 잰 범위 — 첫 화면에 숫자와 함께 적어 어디서 잰 값인지 드러낸다
const ACC_SCOPE = '대전 등 7개 기관';
/**
 * 다른 지역 표본(‘고쳐야 할 것’만, 2026. 12. 1. 원문 대조) — 근거: regulation-review/정확도측정_2026-11/
 *   서울: 서울_고쳐야함_추가점검_2026-12-01.md(68건 중 67건, 수정 반영) · 수원·전남광주: 다른지역_표본점검_2026-12-01.md(각 20건 중 19건)
 * main: 첫 화면 정확도 줄에도 적는다. 나머지는 ‘정확도 자세히 보기’에만.
 * ‘자동 판정이 어려운 것’(권리 제한·의무)에는 정확도 숫자를 적지 않는다(사용자 결정, 2026. 12. 1.).
 */
export const ACC_OTHER = {
  caption: '다른 지역 표본 · 고쳐야 할 것 (2026. 12. 1. 표본 원문 대조)',
  rows: [
    { org: '서울', pct: '98.5%', n: 68, sample: '68건 중 67건 맞음', ci: '92.1 ~ 99.7%', main: true },
    { org: '수원', pct: '95%', n: 20, sample: '20건 중 19건 맞음', ci: '76.4 ~ 99.1%' },
    { org: '전남광주', pct: '95%', n: 20, sample: '20건 중 19건 맞음', ci: '76.4 ~ 99.1%' },
  ],
};
export const UNSURE_NOTE = '자동 판정이 자주 틀리는 점검이라 따로 셉니다.';

const dot = (d) => (d ? String(d).split('-').map(Number).join('. ') + '.' : ''); // 2026-11-27 → 2026. 11. 27.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** 기관 번호 — 이름에서 만든 8글자(주소에 한글이 들어가지 않게, 다시 만들어도 같게) */
export const orgId = (name) => crypto.createHash('sha1').update(String(name)).digest('hex').slice(0, 8);
/** 공개 원문 주소만 내보낸다(법제처·자치법규정보시스템) — 다른 주소가 섞였으면 뺀다 */
const publicLink = (u) => (/^https?:\/\/(www\.)?(law\.go\.kr|elis\.go\.kr)\//.test(String(u ?? '')) ? String(u) : '');

// ── 개인정보 꼴 가리기 ──────────────────────────────────────────
const PII = [
  ['주민등록번호', /(?<!\d)\d{6}\s?-\s?[1-8]\d{6}(?!\d)/g, '******-*******'],
  ['전자우편', /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, '(전자우편 가림)'],
  ['전화번호', /(?<![\d-])(?:0\d{1,2}[-.)\s]\s?\d{3,4}[-.\s]\d{4}|1[5-9]\d{2}-\d{4})(?![\d-])/g, '(전화번호 가림)'],
];
/**
 * 글에서 전화번호·주민등록번호·전자우편 꼴을 가린다.
 * @param tally { 종류: 횟수, samples: [가리기 전 글 앞뒤] } — 주면 몇 번 가렸는지 적는다(보고용, 사이트에는 넣지 않는다)
 */
export function maskPii(text, tally = null) {
  let out = String(text ?? '');
  for (const [kind, re, to] of PII) {
    out = out.replace(re, (m, at, whole) => {
      if (tally) {
        tally[kind] = (tally[kind] ?? 0) + 1;
        (tally.samples ??= []).length < 20 && tally.samples.push(`${kind}: …${whole.slice(Math.max(0, at - 15), at)}[가림]${whole.slice(at + m.length, at + m.length + 15)}…`);
      }
      return to;
    });
  }
  return out;
}

// ── 자료 읽기 ──────────────────────────────────────────────────
/** out/stats 폴더(있으면)나 전국 저장본에서 기관별 결과를 읽는다 → { results, source }. 폴더 안의 하위 폴더(의견·이력)는 읽지 않는다 */
export function loadResults({ statsDir = path.join(ROOT, 'out', 'stats'), snapshot = path.join(ROOT, 'snapshot', 'stats.json.gz') } = {}) {
  const ok = (r) => r?.summary && r.home?.org && Array.isArray(r.issues);
  if (fs.existsSync(statsDir)) {
    const results = [];
    for (const f of fs.readdirSync(statsDir, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith('.json')).map((e) => e.name).sort()) {
      try { const r = JSON.parse(fs.readFileSync(path.join(statsDir, f), 'utf8')); if (ok(r)) results.push(r); } catch { console.error(`읽지 못해 뺌: ${f}`); }
    }
    if (results.length) return { results, source: statsDir };
  }
  const b = JSON.parse(zlib.gunzipSync(fs.readFileSync(snapshot)).toString('utf8'));
  return { results: (b.results ?? []).filter(ok), source: snapshot, meta: readMeta(snapshot) };
}

/** 저장본 옆의 stats.meta.json(법제처 자료 날짜 { main, from, to }) — 없거나 읽지 못하면 null */
export function readMeta(snapshot = path.join(ROOT, 'snapshot', 'stats.json.gz')) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(path.dirname(snapshot), 'stats.meta.json'), 'utf8'));
    const day = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d ?? ''));
    return day(m.main) && day(m.from) && day(m.to) ? { main: m.main, from: m.from, to: m.to } : null;
  } catch { return null; }
}

/** 앱 화면(public/index.html #ckScope)의 정확도 표를 그대로 읽는다 — 숫자를 두 군데서 따로 고치지 않게 */
export function readAccuracy(file = path.join(ROOT, 'public', 'index.html')) {
  try {
    const html = fs.readFileSync(file, 'utf8');
    const box = html.slice(html.indexOf('id="ckScope"'));
    const caption = box.match(/<caption>([^<]+)<\/caption>/)?.[1];
    const rows = [...box.slice(0, box.indexOf('</table>')).matchAll(/<tr><th scope="row">([^<]+)<\/th><td class="n"><b>([^<]+)<\/b><\/td><td>([^<]+)<\/td><td>([^<]+)<\/td><\/tr>/g)].map((m) => m.slice(1, 5));
    if (caption && rows.length >= 3) return { caption, rows };
  } catch { /* 아래 기본값 */ }
  return ACCURACY_FALLBACK;
}

// ── 공개할 것만 고르기 ──────────────────────────────────────────
/** 결과 파일에서 사이트에 쓰는 칸 — 이 밖의 칸(errors, laws, covered, lawVersions, judgedAt, 의견 등)은 읽지도 않는다 */
export const PUBLIC_KEYS = ['home', 'date', 'dataFrom', 'dataTo', 'dataMain', 'ordinances', 'citations', 'truncated', 'summary', 'issues', 'gaps', 'ruleOnly', 'terms', 'selfRefs', 'rights', 'directives'];
// 사람(담당자)에 관한 칸 — 어느 깊이에 있든 지운다
const PERSON_KEYS = new Set(['department', 'citingDepts', 'dept', 'depts', 'manager', 'contact', 'phone', 'email', 'opinion', 'opinions', 'dismissed', 'dismiss']);
const dropPersonal = (v) => (Array.isArray(v) ? v.map(dropPersonal) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !PERSON_KEYS.has(k)).map(([k, x]) => [k, dropPersonal(x)])) : v);
/** 결과 하나 → 공개해도 되는 칸만 */
export function publicResult(r) {
  const out = {};
  for (const k of PUBLIC_KEYS) if (r[k] !== undefined) out[k] = dropPersonal(r[k]);
  if (out.directives?.error) out.directives = { error: true };
  return out;
}

// 앱에서만 되는 일(의견 보내기·정비안 만들기)이나 담당 부서를 말하는 ‘자세히’ 줄 — 사이트에서는 뺀다
const APP_ONLY = /의견 보내기|정비안 만들기|담당 부서:/;
// 항목·묶음·종류에서 화면에 쓰는 칸만 (checkup-items-view.js 가 읽는 것)
const ITEM_KEYS = ['bucket', 'n', 'src', 'tag', 'tier', 'fold', 'check', 'cite', 'where', 'sub', 'prob', 'basis', 'todo', 'more', 'links'];
const GROUP_KEYS = ['key', 'name', 'kind', 'link', 'gist', 'n', 'items', 'also', 'same'];
const KIND_KEYS = ['key', 'name', 'what', 'n', 'ords', 'groups'];
/** 사이트 조각에 들어갈 수 있는 열쇠 모두 — 시험이 이 밖의 열쇠가 없는지 본다 */
export const PIECE_KEYS = new Set([...ITEM_KEYS, ...GROUP_KEYS, ...KIND_KEYS, 'label', 'url', 'org', 'level', 'partial', 'truncated', 'read', 'total', 'data', 'main', 'from', 'to', 'ordinances', 'citations', 'dirs', 'counts', 'buckets', 'b', 'g', '1', '2', '3', '4', 'ords', 'kinds']);

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined && o[k] !== '' && o[k] !== false).map((k) => [k, o[k]]));

/** 한 기관 결과 → 사이트용 조각 { org, …, counts, buckets: [{ b, g(묶음 수), kinds: [{ …, groups: [{ …, items }] }] }] } */
export function orgPiece(raw, { tally = null } = {}) {
  const r = publicResult(raw);
  const m = (s) => maskPii(s, tally);
  const items = checkupItems(r).map((x) => {
    const it = pick(x, ITEM_KEYS);
    for (const k of ['where', 'sub', 'prob', 'todo', 'cite']) if (it[k]) it[k] = m(it[k]);
    it.basis = (x.basis ?? []).filter(([, v]) => v).map(([k, v]) => [k, m(v)]);
    it.more = (x.more ?? []).filter((t) => !APP_ONLY.test(t)).map(m);
    it.links = (x.links ?? []).filter((l) => publicLink(l.url)).map((l) => ({ label: l.label, url: l.url }));
    for (const k of ['basis', 'more', 'links']) if (!it[k].length) delete it[k];
    // 묶음(조례) 정보 — 그리기 전에 묶는 데 쓰고, 부서는 넣지 않는다
    return { ...it, group: { key: x.group.key, name: m(x.group.name), kind: x.group.kind, link: publicLink(x.group.link), ...(x.group.gist ? { gist: m(x.group.gist) } : {}) }, order: x.order, cat: x.cat, front: x.front };
  });
  const counts = bucketCounts(items);
  const buckets = bucketGroups(items).map((b) => ({
    b: b.bucket, g: b.groups.length,
    kinds: b.kinds.map((k) => ({ ...pick(k, ['key', 'name', 'what', 'n', 'ords']), groups: k.groups.map((g) => ({ ...pick(g, GROUP_KEYS), items: g.items.map((x) => pick(x, ITEM_KEYS)) })) })),
  }));
  const s = (k) => ({ n: counts[k].n, ords: counts[k].ords });
  const d = r.directives;
  return {
    org: r.home.org, level: r.home.level, partial: !!r.home.partial, ...(r.truncated ? { truncated: { read: r.truncated.read, total: r.truncated.total } } : {}),
    data: { main: r.dataMain ?? r.dataFrom ?? r.date, from: r.dataFrom ?? r.date, to: r.dataTo ?? r.date },
    ordinances: r.ordinances ?? 0, citations: r.citations ?? 0, ...(d && !d.error && d.count ? { dirs: d.count } : {}),
    counts: { 1: s(1), 2: s(2), 3: s(3), 4: s(4), total: counts.total }, buckets,
  };
}

/** 보고서 그리기 코드(checkup-items-view.js)를 브라우저에서 쓰게 — export 만 떼고 그대로 넣는다(아무것도 import 하지 않는 파일) */
export function viewScript(file = VIEW) {
  const src = fs.readFileSync(file, 'utf8');
  if (/^\s*import\s/m.test(src)) throw new Error('checkup-items-view.js 가 다른 파일을 import 합니다 — 결과 사이트에 그대로 넣을 수 없습니다.');
  const body = src.replace(/^export (const|function) /gm, '$1 ');
  if (/^export\s/m.test(body)) throw new Error('checkup-items-view.js 에 떼지 못한 export 가 있습니다.');
  return `const CKV = (() => {\n${body}\nreturn { BUCKET_UI, bucketsHtml, summaryHtml, itemsScript };\n})();\n`;
}

const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, '');

/**
 * 사이트를 만든다.
 * @param results 기관별 검진 결과 @param outDir 만들 폴더 @param accuracy readAccuracy() 꼴 @param url 공개 주소(있으면 og:url) @param index 검색 엔진에 드러낼지(기본: 드러내지 않음)
 * @param meta 저장본의 법제처 자료 날짜 { main, from, to }(snapshot/stats.meta.json) — 주면 자료 기준일을 이것으로 쓴다(없으면 결과에서 셈)
 * @returns { orgs, files, bytes, firstBytes, pii, total, data }
 */
export function buildSite({ results, outDir, accuracy = readAccuracy(), meta = null, url = '', index = false, built = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) }) {
  const tally = {};
  const list = [...results].sort((a, b) => a.home.org.localeCompare(b.home.org, 'ko'));
  const dataDir = path.join(outDir, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const keep = new Set();
  const total = { orgs: list.length, ordinances: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
  const usedTags = new Set();
  let bytes = 0, files = 0;
  for (const r of list) {
    const piece = orgPiece(r, { tally });
    total.ordinances += piece.ordinances;
    for (const b of [1, 2, 3, 4]) total[b] += piece.counts[b].n;
    for (const b of piece.buckets) for (const k of b.kinds) for (const g of k.groups) for (const x of g.items) usedTags.add(x.tag);
    const id = orgId(r.home.org), text = JSON.stringify(piece);
    fs.writeFileSync(path.join(dataDir, `${id}.json`), text);
    keep.add(`${id}.json`); bytes += Buffer.byteLength(text); files++;
  }
  // 지난번에 만든 조각 가운데 이제 없는 기관 것은 지운다 (우리가 만든 이름 꼴만)
  for (const f of fs.readdirSync(dataDir)) if (/^[0-9a-f]{8}\.json$/.test(f) && !keep.has(f)) fs.rmSync(path.join(dataDir, f));

  // 법제처 자료 날짜: 기관마다 주로 쓴 날 가운데 가장 많은 날, 범위는 따로 (build-stats-snapshot.js 와 같게)
  const days = list.flatMap((r) => [r.dataFrom ?? r.date, r.dataTo ?? r.date]).filter(Boolean).sort();
  const cnt = new Map();
  for (const r of list) { const d = r.dataMain ?? r.date; cnt.set(d, (cnt.get(d) ?? 0) + 1); }
  const calc = { main: [...cnt].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '', from: days[0] ?? '', to: days.at(-1) ?? '' };
  const data = meta?.main ? { main: meta.main, from: meta.from, to: meta.to } : calc;
  const metaDiffers = !!meta?.main && JSON.stringify(data) !== JSON.stringify(calc);
  const dataText = `법제처 자료 ${dot(data.main)} 기준${data.from !== data.to ? `(일부 ${dot(data.from)} ~ ${dot(data.to)})` : ''}`;

  const sidos = [...new Set(list.map((r) => r.home.org.split(' ')[0]))].sort((a, b) => (SIDO_ORDER.indexOf(a) + 100) % 100 - (SIDO_ORDER.indexOf(b) + 100) % 100 || a.localeCompare(b, 'ko'));
  const tags = Object.fromEntries([...usedTags].filter((k) => TAGS[k]).sort().map((k) => [k, TAGS[k]]));
  const boot = { orgs: list.map((r) => [orgId(r.home.org), r.home.org, r.home.level === 'sido' ? 1 : 0]), sidos, tags, dataText, built };

  // 정확도 표의 구분 이름을 보고서 칸 이름으로 (앱 표는 ‘고쳐야 할 곳·확인할 곳’)
  const rowName = (s) => String(s).replace(/^고쳐야 할 곳$/, '고쳐야 할 것').replace(/^확인할 곳$/, '확인이 필요한 것');
  // 첫 화면 정확도 — 칸마다 한 줄, 잰 범위를 함께 적는다. 표본 수는 표의 ‘178곳 중 …’에서
  const sampleN = (s) => String(s).match(/^([\d,]+)/)?.[1] ?? '';
  const [r1, r2, r3] = accuracy.rows;
  const others = ACC_OTHER.rows.filter((o) => o.main).map((o) => `, ${o.org} ${o.pct}(${o.n}건)`).join('');
  const accMain = [
    ['고쳐야 할 것', `${ACC_SCOPE} ${r1[1]}${sampleN(r1[2]) ? `(${sampleN(r1[2])}건)` : ''}${others} — 표본 원문 대조`],
    ['확인이 필요한 것', `${ACC_SCOPE} ${r2[1]}`],
    [rowName(r3[0]), r3[1]],
    ['자동 판정이 어려운 것', UNSURE_NOTE],
  ].map(([k, v]) => `<li><b>${esc(k)}</b> ${esc(v)}</li>`).join('');
  const n = (v) => v.toLocaleString('ko-KR');
  const fill = {
    CSS: ITEMS_CSS + fs.readFileSync(path.join(SRC, 'style.css'), 'utf8') + ITEMS_PANEL_CSS,
    // 표와 오른쪽 패널(보고서와 같은 것) — 먼저 차려 두고, 기관 화면을 그릴 때마다 app.js 가 window.ckPanel.refresh() 를 부른다
    JS: viewScript() + itemsPanelJs() + fs.readFileSync(path.join(SRC, 'app.js'), 'utf8'),
    BOOT: json(boot),
    ROBOTS: index ? '' : '<meta name="robots" content="noindex">',
    OG_URL: url ? `<meta property="og:url" content="${esc(url)}"><link rel="canonical" href="${esc(url)}">` : '',
    TOTAL_ORGS: n(total.orgs), TOTAL_ORD: n(total.ordinances), TOTAL_1: n(total[1]), TOTAL_2: n(total[2]), TOTAL_3: n(total[3]), TOTAL_4: n(total[4]),
    DATA_TEXT: esc(dataText), BUILT: esc(dot(built)),
    ACC_MAIN: accMain, ACC_CAPTION: esc(accuracy.caption), ACC_OTHER_CAPTION: esc(ACC_OTHER.caption),
    ACC_OTHER_ROWS: ACC_OTHER.rows.map((o) => `<tr><th scope="row">${esc(o.org)}</th><td><b>${esc(o.pct)}</b></td><td>${esc(o.sample)}</td><td>${esc(o.ci)}</td></tr>`).join(''),
    ACC_ROWS: accuracy.rows.map(([a, b, c, d]) => `<tr><th scope="row">${esc(rowName(a))}</th><td><b>${esc(b)}</b></td><td>${esc(c)}</td><td>${esc(d)}</td></tr>`).join(''),
    REPO_URL, ISSUES_URL,
  };
  const html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8').replace(/\{\{([A-Z_0-9]+)\}\}/g, (all, k) => (k in fill ? fill[k] : all));
  fs.writeFileSync(path.join(outDir, 'index.html'), html);
  fs.writeFileSync(path.join(outDir, '.nojekyll'), ''); // GitHub Pages 가 파일을 손대지 않고 그대로 내보내게
  const firstBytes = Buffer.byteLength(html);
  return { orgs: list.length, files: files + 2, bytes: bytes + firstBytes, firstBytes, firstGzip: zlib.gzipSync(html).length, pii: tally, total, data, calc, metaDiffers };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
  const outDir = path.resolve(arg('--out') ?? path.join(ROOT, 'site'));
  const loaded = loadResults(arg('--stats') ? { statsDir: path.resolve(arg('--stats')) } : {});
  const { results, source } = loaded;
  // 자료 기준일은 저장본 메타(snapshot/stats.meta.json)를 따른다 — 결과 폴더(--stats, out/stats)로 만들 때도. 결과와 날짜가 다르면 알린다
  const meta = loaded.meta ?? readMeta();
  if (!results.length) { console.error('검진 결과가 없습니다. out/stats 나 snapshot/stats.json.gz 가 있어야 합니다.'); process.exit(1); }
  const r = buildSite({ results, outDir, meta, url: arg('--url') ?? '', index: process.argv.includes('--index') });
  const kb = (n) => `${(n / 1024).toFixed(0)}KB`;
  console.log(`자료: ${path.relative(ROOT, source) || source}`);
  console.log(`기관 ${r.orgs}곳 → ${path.relative(process.cwd(), outDir) || outDir} (파일 ${r.files}개, 모두 ${(r.bytes / 1e6).toFixed(1)}MB, 첫 화면 ${kb(r.firstBytes)} · 압축하면 ${kb(r.firstGzip)})`);
  console.log(`전국 합계: 자치법규 ${r.total.ordinances.toLocaleString()}건, 고쳐야 할 것 ${r.total[1].toLocaleString()}건, 확인이 필요한 것 ${r.total[2].toLocaleString()}건, 참고 ${r.total[3].toLocaleString()}건 (따로: 자동 판정이 어려운 것 ${r.total[4].toLocaleString()}건) · 법제처 자료 ${r.data.main} (${r.data.from} ~ ${r.data.to})`);
  if (r.metaDiffers) console.error(`주의: 저장본 메타의 자료 날짜(${r.data.main}, ${r.data.from} ~ ${r.data.to})가 결과에서 센 날짜(${r.calc.main}, ${r.calc.from} ~ ${r.calc.to})와 다릅니다. 저장본을 새로 만들었는지 확인하세요.`);
  const lacks = ['terms', 'selfRefs', 'rights'].filter((k) => !results.some((x) => Array.isArray(x[k])));
  if (lacks.length) console.error(`주의: 자료에 ${lacks.join('·')} 묶음이 없습니다(2026. 12. 1. 이전 저장본은 이 묶음을 빼고 만듦). 용어·충돌, 조례 안 인용, 자동 판정이 어려운 것 칸이 비어 나옵니다. 저장본을 다시 만들거나(scripts/build-stats-snapshot.js) 일괄 검진 결과 폴더(--stats out/stats)로 만드세요.`);
  const { samples = [], ...kinds } = r.pii;
  console.log(Object.keys(kinds).length ? `개인정보 꼴을 가렸습니다: ${Object.entries(kinds).map(([k, n]) => `${k} ${n}곳`).join(', ')}\n${samples.join('\n')}` : '개인정보 꼴(전화번호·주민등록번호·전자우편)은 나오지 않았습니다.');
}
