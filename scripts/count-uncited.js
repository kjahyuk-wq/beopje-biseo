#!/usr/bin/env node
/**
 * 법령을 인용하지 않는 자치법규 세기 (2026. 12. 16.) — 측정만, 엔진은 건드리지 않는다.
 * 받아 둔 본문 저장본(out/.cache, 법제처 lawService ordin 응답)만 읽는다. 법제처를 새로 부르지 않는다.
 *
 * 왜: 위임 공백 검사는 우리 자치법규가 인용한 법령에서 위임 조문 후보를 찾는다. 법령을 하나도 인용하지 않거나
 *     「지방자치법」만 인용한 자치법규는 그 분야 법령의 위임 공백을 엔진만으로는 찾을 길이 없다
 *     (정확도측정_2026-11/위임공백_놓침분석_2026-12-16.md 갈래 (가)).
 *
 * 셈: 자치법규ID 하나에 가장 최근 공포 판 하나(저장본에 여러 판이 있으면). 교육감 소속은 뺀다.
 *   (가) 본문(조문)에 법령 「」 인용이 하나도 없음 — 「」 안 이름이 “…법·법률·령·시행규칙·(부령)규칙”이고 자치법규 이름이 아닌 것만 법령으로 본다.
 *        “같은 법” 같은 약칭 인용도 citedLaws가 읽은 대로 센다. 별표는 보지 않는다.
 *   (나) 인용한 법령이 「지방자치법」(같은 법 시행령 포함)뿐
 *   그리고 필수 자치법규 마련현황 저장본(out/mandatory)이 있는 시·도는, 법제처가 정한 의무 가운데 그 기관 자치법규가 그 법령을
 *   한 건도 인용하지 않은 것의 수 — “저장본이 없으면 위임 공백 후보로 못 보는 몫”에 가장 가까운 숫자다.
 * 쓰는 법: node scripts/count-uncited.js [--json 결과.json]  (저장본 20만 개를 다 읽어 15분쯤 걸린다)
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../src/config.js';
import { citedLaws } from '../src/impact/citations.js';
import { isLocalName } from '../src/checkup/index.js';
import { REGIONS } from '../src/law/api.js';
import { loadMandatory, mandatoryPlaces } from '../src/law/mandatory.js';

const CACHE = process.env.LAW_CACHE_DIR ? path.resolve(process.env.LAW_CACHE_DIR) : path.join(ROOT, 'out', '.cache');
const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const stripTags = (s) => String(s ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, '&');
const compact = (s) => String(s ?? '').replace(/\s+/g, '');
const STATUTE = /(법|법률|령|시행규칙|규칙)$/;
const LOCAL_ACT = /^지방자치법(시행령|시행규칙)?$/;

/** 이름 → 갈래(대략, 이름 낱말로만 — 우리 판단) */
export const KINDS = [
  ['행정 내부(조직·정원·공무원·사무 위임)', /정원|조직|행정기구|공무원|수당|여비|복무|사무(?:의)?\s*위임|위임\s*및\s*위탁|사무\s*전결|직제|보수|당직|공무국외/],
  ['의회 관련', /(?:시|도|군|구)의회/],
  ['명예·기념·상·표창', /명예|기념|시민의\s*날|시민상|문화상|대상\s*(?:조례|운영)|포상|표창|휘장|상징/],
  ['위원회·협의회 설치', /위원회|협의회|심의회/],
  ['수수료·사용료·이용료', /수수료|사용료|이용료|관람료|입장료|점용료/],
  ['기금', /기금/],
  ['시설 설치·운영·관리', /설치|운영|관리\s*(?:및|에\s*관한)|센터|회관|공원|도서관|체육|시설/],
  ['지원·육성·진흥', /지원|육성|진흥|활성화|장려|보조/],
  ['그 밖의 것', /./],
];
export const kindOf = (name) => KINDS.find(([, re]) => re.test(name))[0];

/** 본문 JSON 한 개 → { id, name, org, kind, promulgated, laws:Set } 또는 null */
export function readBody(text) {
  if (!text.includes('"자치법규기본정보"')) return null;
  let j; try { j = JSON.parse(text); } catch { return null; }
  const svc = j?.LawService; const info = svc?.자치법규기본정보;
  if (!info?.자치법규명) return null;
  const articles = arr(svc.조문?.조).filter((a) => a.조문여부 !== 'N').map((a) => ({ label: String(a.조문번호 ?? ''), title: a.조제목 ?? '', text: stripTags(a.조내용).trim() })).filter((a) => a.text);
  const laws = new Set();
  let cites = [];
  try { cites = citedLaws({ articles }); } catch { cites = []; }
  for (const c of cites) {
    const n = compact(c.name);
    if (!STATUTE.test(n) || isLocalName(c.display ?? c.name) || /조례/.test(n)) continue;
    // 지자체 이름으로 시작하는 “…규칙”(띄어 쓰지 않은 자치법규 규칙)은 isLocalName이 거른다
    laws.add(n);
  }
  const name = String(info.자치법규명).trim();
  // 낫표 없이 적은 법령 인용(“지방자치법 제9조”) — 엔진도 읽지 않지만 사람 눈에는 인용이라 따로 센다
  const bare = !laws.size && articles.some((a) => /[가-힣]{2,}(?:법|법률)(?:\s*시행(?:령|규칙))?\s*제\d+조/.test(a.text.replace(/「[^」]*」/g, '')));
  return {
    id: String(info.자치법규ID ?? info.자치법규일련번호), mst: String(info.자치법규일련번호 ?? ''), name, org: String(info.지자체기관명 ?? '').trim(),
    kind: /규칙$/.test(name) ? '규칙' : '조례', promulgated: String(info.공포일자 ?? ''), articleCount: articles.length, laws: [...laws], bare,
  };
}

const SIDO = ['서울특별시', '부산광역시', '대구광역시', '인천광역시', '광주광역시', '대전광역시', '울산광역시', '세종특별자치시', '경기도', '강원특별자치도', '강원도', '충청북도', '충청남도', '전북특별자치도', '전라북도', '전라남도', '경상북도', '경상남도', '제주특별자치도', '전남광주통합특별시'];
const sidoOf = (org) => SIDO.find((s) => org.startsWith(s)) ?? '기타';

function main() {
  const out = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
  const files = fs.readdirSync(CACHE).filter((f) => f.endsWith('.json'));
  const best = new Map();
  let bodies = 0;
  for (const [i, f] of files.entries()) {
    if (i % 20000 === 0) process.stderr.write(`${i}/${files.length}\n`);
    let text; try { text = fs.readFileSync(path.join(CACHE, f), 'utf8'); } catch { continue; }
    const r = readBody(text);
    if (!r) continue;
    bodies++;
    if (/교육감|교육청/.test(r.org + r.name)) continue;
    const o = best.get(r.id);
    if (!o || r.promulgated > o.promulgated) best.set(r.id, r);
  }
  const all = [...best.values()].filter((r) => r.articleCount > 0);
  const tag = (r) => (r.laws.length === 0 ? 'none' : r.laws.every((n) => LOCAL_ACT.test(n)) ? 'localAct' : 'cites');
  const groups = {
    '대전 본청': (r) => r.org === '대전광역시',
    ...Object.fromEntries(['동구', '중구', '서구', '유성구', '대덕구'].map((g) => [`대전 ${g}`, (r) => r.org === `대전광역시 ${g}`])),
    '대전 합계': (r) => r.org.startsWith('대전광역시'),
    '전국(저장본 전체)': () => true,
  };
  const table = [];
  for (const [g, fn] of Object.entries(groups)) for (const kind of ['조례', '규칙']) {
    const xs = all.filter((r) => fn(r) && r.kind === kind);
    const none = xs.filter((r) => tag(r) === 'none').length, la = xs.filter((r) => tag(r) === 'localAct').length;
    const bare = xs.filter((r) => tag(r) === 'none' && r.bare).length;
    table.push({ group: g, kind, total: xs.length, none, localAct: la, bare });
  }
  // 시·도별(전국) — 저장본이 얼마나 덮는지도 함께
  const bySido = {};
  for (const r of all) {
    const s = sidoOf(r.org); const b = (bySido[s] ??= { 조례: { total: 0, none: 0, localAct: 0 }, 규칙: { total: 0, none: 0, localAct: 0 } });
    const t = tag(r); b[r.kind].total++; if (t === 'none') b[r.kind].none++; if (t === 'localAct') b[r.kind].localAct++;
  }
  // 갈래별 — 조례만, (가)+(나)
  const kinds = {};
  for (const scope of ['대전', '전국']) {
    const xs = all.filter((r) => r.kind === '조례' && (scope === '전국' || r.org.startsWith('대전광역시')));
    const k = {};
    for (const r of xs) {
      const g = kindOf(r.name); const b = (k[g] ??= { total: 0, none: 0, localAct: 0, ex: [] });
      const t = tag(r); b.total++;
      if (t !== 'cites') { if (t === 'none') b.none++; else b.localAct++; if (scope === '대전' && b.ex.length < 4) b.ex.push(`${r.name}${t === 'localAct' ? '(지방자치법만)' : ''}`); }
    }
    kinds[scope] = k;
  }
  // 한 줄에 한 자치법규: [기관, 조례·규칙, 이름, 갈래(none·localAct·cites), 낫표 없는 인용, 인용 법령들] — 필수 자치법규 마련현황과 맞대기(--mandatory)에 쓴다
  const records = all.map((r) => [r.org, r.kind, r.name, tag(r), r.bare ? 1 : 0, r.laws]);
  // 필수 자치법규 마련현황(저장본이 있는 시·도)과 맞대기 — 법제처가 셈한 의무(같은 곳·법령·조는 하나로) 가운데
  // 그 기관의 자치법규가 그 법령을 한 건도 인용하지 않은 것. 시행령·시행규칙 의무는 본법을 인용했으면 ‘본법만 인용’으로 따로 센다
  const mandatory = {};
  const key = (n) => compact(n).replace(/[ㆍ·•․‧]/g, '');
  const fam = (n) => key(n).replace(/시행(?:령|규칙)$/, '');
  for (const sido of Object.keys(REGIONS)) {
    const d = loadMandatory(sido, { any: true });
    if (!d) continue;
    for (const p of mandatoryPlaces(d)) {
      const org = p.place === '본청' ? d.sidoName : `${d.sidoName} ${p.place}`;
      const mine = all.filter((r) => r.org === org);
      if (!mine.length) continue;
      const cited = new Set(mine.flatMap((r) => r.laws.map(key))), citedFam = new Set(mine.flatMap((r) => r.laws.map(fam)));
      const seen = new Set(); const b = { org, ordinances: mine.length, duties: 0, notCited: 0, familyOnly: 0, missing: 0, missingNotCited: 0, ex: [] };
      for (const x of d.items.filter((y) => y.place === p.place)) {
        const k = `${x.law}|${x.at}`; if (seen.has(k)) continue; seen.add(k);
        b.duties++; if (!x.done) b.missing++;
        if (cited.has(key(x.law))) continue;
        if (citedFam.has(fam(x.law))) { b.familyOnly++; continue; }
        b.notCited++; if (!x.done) { b.missingNotCited++; if (b.ex.length < 5) b.ex.push(`${x.law} ${x.at}`); }
      }
      mandatory[org] = b;
    }
  }
  const result = { scannedFiles: files.length, bodies, ordinances: all.length, table, bySido, kinds, mandatory, records };
  for (const b of Object.values(mandatory)) console.log(`${b.org}\t의무 ${b.duties}\t인용 없는 법령의 의무 ${b.notCited}(${(b.notCited / b.duties * 100).toFixed(1)}%)\t본법만 인용 ${b.familyOnly}\t미마련 ${b.missing} 중 인용 없음 ${b.missingNotCited}`);
  if (out) fs.writeFileSync(out, JSON.stringify(result, null, 1));
  console.log(JSON.stringify({ scannedFiles: files.length, bodies, ordinances: all.length }));
  for (const t of table) console.log(`${t.group}\t${t.kind}\t${t.total}\t(가)${t.none}\t${t.total ? (t.none / t.total * 100).toFixed(1) : 0}%\t(가 중 낫표 없는 인용)${t.bare}\t(나)${t.localAct}\t${t.total ? (t.localAct / t.total * 100).toFixed(1) : 0}%`);
}
if (process.argv[1]?.endsWith('count-uncited.js')) main();
