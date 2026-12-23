#!/usr/bin/env node
/**
 * ‘예고 중인 상위법’(국회 쪽) 정답지 채점 — 공포된 법률로 거꾸로 맞춘 사례와 이름 고르기
 *
 *   node scripts/gold-prewatch.js            채점(네트워크 없음, AI 없음)
 *   node scripts/gold-prewatch.js --show 민법  그 사례의 놓침ㆍ공포 때 바뀜을 줄마다
 *   LAW_CACHE_ANY=1 node scripts/gold-prewatch.js --build
 *        사례 파일을 새로 만든다 — 아래 SEEDS의 의안을 국회에서 받고(저장본 우선), 법제처 신구법 비교와 대전광역시 인용 색인은 저장본으로.
 *        의안번호는 열린국회정보 본회의 처리안건을 공포일(ANNOUNCE_DT)과 소관위(CURR_COMMITTEE_ID)로 걸러 찾았다(2026. 12. 17.).
 *        손으로 넣은 것(사례의 addenda, 부칙 타법개정 사례 target)은 지난 cases.json에서 그대로 옮겨 싣는다.
 * 형식과 세는 법은 test/gold/prewatch-run.js 머리에 있다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { GOLD_DIR, loadCases, runCase, runNames, runAddenda } from '../test/gold/prewatch-run.js';

// 대전광역시가 인용한 법률 가운데 최근 공포된 것과 그 의안 — 공포번호는 법제처 신구법 비교의 공포번호와 맞춰 확인한다
const SEEDS = [
  { law: '지방자치법', billNo: '2214884' },
  { law: '초ㆍ중등교육법', billNo: '2218524' },
  { law: '개인정보 보호법', billNo: '2216765' },
  { law: '상법', billNo: '2205704' },
  { law: '사회적기업 육성법', billNo: '2218544' },
  { law: '평생교육법', billNo: '2218525' },
  { law: '지방공무원법', billNo: '2218560' },
  { law: '민법', billNo: '2216589' },
  { law: '고등교육법', billNo: '2205866' },
  { law: '도로교통법', billNo: '2218551' },
  { law: '근로기준법', billNo: '2218542' },
  // 이름이 바뀐 법률 — 의안은 옛 이름(대한민국재향경우회법)으로 냈고, 우리 조례도 옛 이름으로 인용한다
  { law: '대한민국재향경찰회법', billNo: '2218550', alias: '대한민국재향경우회법' },
  { law: '자원봉사활동 기본법', billNo: '2218556' },
];

const args = process.argv.slice(2);
const take = (flag) => { const i = args.indexOf(flag); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v ?? true; };
const show = take('--show');

if (args.includes('--build')) {
  const asm = await import('../src/law/assembly.js');
  const { getOldAndNew, lawKey } = await import('../src/law/api.js');
  const { buildIndex } = await import('../src/mcp/impact.js');
  const { homeOf } = await import('../src/mcp/common.js');
  const { analyzeFile } = await import('../src/analyze.js');
  const { billChanges } = await import('../src/impact/assess.js');
  const { partsOf } = await import('../src/mcp/changes.js');
  // 인용한 항ㆍ호의 글이 공포 전후로 같은지 — 같으면 그 인용은 바뀐 곳이 아니다(같은 조의 다른 호만 신설된 경우 등)
  const flat = (t) => String(t ?? '').replace(/\s+/g, '');
  const partText = (text, l) => { const P = partsOf(text); const H = P.get(l.hang || (P.has(0) ? 0 : 1)); if (!H) return null; if (!l.ho) return H.text; return H.hos.get(l.hoSub ? `${l.ho}의${l.hoSub}` : String(l.ho)) ?? null; };
  // 대비표가 줄여 쓴 자리(“1. ∼ 22. (현행과 같음)”, “①ㆍ② (현행과 같음)”)에 든 항ㆍ호는 바뀌지 않은 것
  const CIR = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
  const same = (text, l) => {
    const t = String(text ?? '');
    if (l.ho) for (const m of t.matchAll(/(\d+)\.\s*(?:[∼~ㆍ·,]\s*(\d+)\.)?\s*\((?:생\s*략|현행과\s*같음)\)/g)) if (l.ho >= +m[1] && l.ho <= +(m[2] ?? m[1])) return true;
    if (l.hang && !l.ho) for (const m of t.matchAll(new RegExp(`([${CIR}])\\s*(?:[∼~ㆍ·,]\\s*([${CIR}]))?\\s*\\((?:생\\s*략|현행과\\s*같음)\\)`, 'g'))) { const x = CIR.indexOf(m[1]) + 1, y = CIR.indexOf(m[2] ?? m[1]) + 1; if (l.hang >= x && l.hang <= y) return true; }
    return false;
  };
  const touched = (a, l) => !(l.hang || l.ho) || (!same(a.new, l) && flat(partText(a.old, l)) !== flat(partText(a.new, l)));
  const src = await buildIndex(homeOf('대전광역시'));
  const byKey = new Map([...src.idx].map(([key, list]) => [lawKey(key), list]));
  fs.mkdirSync(path.join(GOLD_DIR, 'files'), { recursive: true });
  const cases = [];
  for (const s of SEEDS) {
    const one = await asm.billInfo(s.billNo);
    if (!one) { console.log(`건너뜀 ${s.law}: 의안 ${s.billNo}을 찾지 못함`); continue; }
    let diff = null;
    try { diff = await getOldAndNew(s.law); } catch { diff = null; }
    if (!diff || String(diff.after.promulgation) !== String(one.PROM_NO)) { console.log(`건너뜀 ${s.law}: 공포번호가 다름(의안 ${one.PROM_NO}, 법제처 최근 개정 ${diff?.after.promulgation})`); continue; }
    const docs = asm.pickDocs(await asm.billDocs(one.BILL_ID));
    let file = null, doc = null;
    for (const d of docs) {
      if (!d.hwp) continue;
      try { const f = await asm.billFile(d.hwp); const r = analyzeFile(f); if (r.bill.lawName && r.amend.ops.length) { file = f; doc = d.title; break; } } catch { /* 다음 문서 */ }
    }
    if (!file) { console.log(`건너뜀 ${s.law}: 원문을 읽지 못함`); continue; }
    const dest = path.join(GOLD_DIR, 'files', `${s.billNo}.hwp`);
    fs.copyFileSync(file, dest);
    const res = analyzeFile(dest);
    const all = [s.law, s.alias].filter(Boolean).flatMap((n) => byKey.get(lawKey(n)) ?? []);
    const billJos = new Set(billChanges(res.amend.ops.filter((op) => op.loc), null).map((ch) => `${ch.loc.jo}-${ch.loc.joSub || 0}`));
    const diffJos = new Set(diff.articles.filter((a) => a.jo).map((a) => `${a.jo}-${a.joSub || 0}`));
    const near = (e) => (e.c.locs ?? []).some((l) => !l.annex && l.jo && (billJos.has(`${l.jo}-${l.joSub || 0}`) || diffJos.has(`${l.jo}-${l.joSub || 0}`)));
    const entries = all.filter(near).map((e) => ({ ord: { name: e.ord.name, link: e.ord.link }, c: { article: e.c.article, locs: e.c.locs, context: e.c.context, unsure: !!e.c.unsure } }));
    const truth = [];
    for (const a of diff.articles.filter((x) => x.jo)) {
      for (const e of entries) {
        if (!e.c.locs.some((l) => !l.annex && l.jo === a.jo && (l.joSub || 0) === (a.joSub || 0) && touched(a, l))) continue;
        const t = { link: e.ord.link, ord: e.ord.name, at: e.c.article.label, jo: a.label };
        if (!truth.some((x) => x.link === t.link && x.at === t.at && x.jo === t.jo)) truth.push(t);
      }
    }
    cases.push({ id: s.billNo, law: s.law, ...(s.alias ? { alias: s.alias } : {}), billNo: s.billNo, billName: one.BILL_NM, doc, voted: one.RGS_RSLN_DT, transferred: one.GVRN_TRSF_DT, promulgated: one.PROM_DT, promNo: one.PROM_NO, entries, truth });
    console.log(`○ ${s.law} ${s.billNo} — 정답 ${truth.length}곳, 인용 ${entries.length}건 (${doc})`);
  }
  // 손으로 넣은 정답(부칙 타법개정 — 공포본 확인)은 다시 만들 때도 남긴다
  const kept = loadCases();
  for (const c of cases) { const o = kept.find((x) => x.id === c.id); if (o?.addenda) c.addenda = o.addenda; }
  cases.push(...kept.filter((x) => x.target));
  fs.writeFileSync(path.join(GOLD_DIR, 'cases.json'), JSON.stringify(cases, null, 1) + '\n');
  process.exit(0);
}

let F = 0, M = 0, C = 0, T = 0;
for (const c of loadCases().filter((x) => !show || show === true || x.law.includes(show) || x.id === show)) {
  const r = runCase(c);
  F += r.found.length; M += r.missed.length; C += r.changed.length; T += c.truth.length;
  console.log(`${r.missed.length ? '✗' : '○'} ${c.law}${c.target ? ` (부칙 타법개정, 「${c.carrier}」 개정안)` : ''} (${c.billNo}, ${c.promulgated} 공포) — 정답 ${c.truth.length}곳, 미리 찾음 ${r.found.length}, 놓침 ${r.missed.length}, 공포 때 바뀜 ${r.changed.length}`);
  if (show) {
    for (const x of r.missed) console.log(`     놓침 ${x.ord} ${x.at} ← 법 ${x.jo}`);
    for (const x of r.changed) console.log(`     공포 때 바뀜 ${x.ord} ${x.at} ← 법 ${x.jo} (${x.level})`);
  }
}
console.log(`\n모두: 정답 ${T}곳 가운데 미리 찾음 ${F}곳(${T ? Math.round((F / T) * 100) : '-'}%), 놓침 ${M}곳, 공포 때 바뀜 ${C}곳`);
const a = runAddenda();
console.log(`부칙 타법개정 읽기: ${a.ok}/${a.n}${a.fails.length ? '\n' + a.fails.map((f) => `  ✗ ${f.bill} ${f.want ?? ''} → ${f.got}`).join('\n') : ''}`);
const n = runNames();
console.log(`이름 고르기: ${n.ok}/${n.n}${n.fails.length ? '\n' + n.fails.map((f) => `  ✗ ${f.bill} → ${f.got} (정답 ${f.want})`).join('\n') : ''}`);
process.exit(0);
