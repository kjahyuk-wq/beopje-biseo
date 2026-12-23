/**
 * ‘예고 중인 상위법’(국회 쪽) 정답지 — 공포된 법률로 거꾸로 맞추기 (설계서 6장)
 *
 * 사례 하나 = 최근 본회의 가결 뒤 공포된 법률 한 건(대전광역시가 인용한 법률)
 *   정답  공포된 판의 법제처 신구법 비교(getOldAndNew)에서 바뀐 조를 인용한 우리 조문 [{ link, ord, at, jo }] — 항ㆍ호까지 인용했으면 그 항ㆍ호 글이 전후로 달라진 것만
 *   시험  국회 의안 원문(files/<의안번호>.hwp)만으로 src/prewatch.js compareBill이 찾은 곳
 *   센 것  미리 찾음(정답 ∩ 시험), 놓침(정답 − 시험), 공포 때 바뀜(시험 − 정답: 오탐이 아니라 의안과 공포안이 달라진 것으로 따로 센다)
 * 사례 파일 test/gold/prewatch/cases.json — scripts/gold-prewatch.js --build가 만든다(받은 응답과 저장본으로). 채점은 네트워크를 쓰지 않는다.
 *   { id, law, billNo, billName, doc, promulgated, promNo, entries: [{ ord: { name, link }, c: { article, locs, context } }], truth: [...] }
 *   entries는 정답이나 의안이 건드린 조를 인용한 것만 담는다(파일을 줄이려고 — 다른 인용은 어느 쪽에도 걸리지 않는다)
 *   부칙 타법개정 사례 — target(부칙이 함께 고치는 법)이 있으면 그 법의 개정 지시로 맞댄다(compareAddenda). 정답은 같은 뜻
 *   addenda — 그 의안 부칙이 함께 고치는 법과 조 [{ law, jos }]. 공포된 판(법제처 현행 본문의 <개정 날짜>나 그 법률 부칙)으로 확인한 것
 * 이름 고르기 정답 test/gold/prewatch/names.json — [{ bill: 의안명, law: 법령 제명, kind }] (법령 제명은 법제처 제명 그대로)
 *   이름 맞추기 — cited(조례가 인용한 이름)가 있으면 의안 법령 이름과 맞춰 match(exact|similar|none)를 본다.
 *   sameLaw: true는 법제처가 같은 법령(옛 이름)으로 잇는 것 — 검진 결과 lawVersions가 두 이름을 같은 법령ID로 싣는 경우를 흉내 낸다
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeFile } from '../../src/analyze.js';
import { compareBill, compareAddenda, addendaTargets, billLawName, matchLaw } from '../../src/prewatch.js';
import { lawKey } from '../../src/law/api.js';

export const GOLD_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'prewatch');
export const loadCases = () => JSON.parse(fs.readFileSync(path.join(GOLD_DIR, 'cases.json'), 'utf8'));
export const loadNames = () => JSON.parse(fs.readFileSync(path.join(GOLD_DIR, 'names.json'), 'utf8'));
const k = (x) => `${x.link}|${x.at}|${x.jo}`;

/** 사례 하나 채점 → { found, missed, changed, rows } */
export function runCase(c) {
  const file = path.join(GOLD_DIR, 'files', `${c.billNo}.hwp`);
  const res = analyzeFile(file);
  const { rows } = c.target ? compareAddenda(res, c.target, c.entries) : compareBill(res, c.law, c.entries);
  const got = new Map();
  for (const r of rows) for (const jo of r.jos ?? []) got.set(k({ link: r.link, at: r.at, jo }), { link: r.link, ord: r.ord, at: r.at, jo, level: r.level });
  const truth = new Map(c.truth.map((t) => [k(t), t]));
  return {
    found: [...truth.keys()].filter((x) => got.has(x)).map((x) => got.get(x)),
    missed: [...truth.keys()].filter((x) => !got.has(x)).map((x) => truth.get(x)),
    changed: [...got.keys()].filter((x) => !truth.has(x)).map((x) => got.get(x)),
    rows,
  };
}

/** 부칙 타법개정 읽기 채점 — addenda가 있는 사례마다 의안 부칙에서 읽은 법ㆍ조를 정답과 견준다 → { ok, n, fails } (법 하나가 한 건) */
export function runAddenda(cases = loadCases()) {
  const fails = [];
  let n = 0;
  for (const c of cases.filter((x) => x.addenda && !x.target)) {
    const got = addendaTargets(analyzeFile(path.join(GOLD_DIR, 'files', `${c.billNo}.hwp`)));
    for (const a of c.addenda) {
      n++;
      const g = got.find((x) => lawKey(x.law) === lawKey(a.law));
      if (!g || a.jos.some((jo) => !g.jos.includes(jo))) fails.push({ bill: c.billNo, want: `${a.law} ${a.jos.join('ㆍ')}`, got: g ? `${g.law} ${g.jos.join('ㆍ')}` : null });
    }
    for (const g of got) if (!c.addenda.some((a) => lawKey(a.law) === lawKey(g.law))) fails.push({ bill: c.billNo, want: null, got: `${g.law}(정답지에 없음)` });
  }
  return { ok: n - fails.filter((f) => f.want).length, n, fails };
}

/** 이름 맞추기 — 조례가 인용한 이름 하나만 있는 가짜 목록으로 matchLaw → 'exact'|'similar'|'none' */
export function nameMatch(billLaw, cited, sameLaw = false) {
  const k = lawKey(cited);
  const groups = new Map(sameLaw ? [[lawKey(billLaw), 'g'], [k, 'g']] : []);
  const hits = matchLaw(billLaw, { cited: new Set([k]), keys: [k], groups, names: new Map([[k, cited]]) });
  return hits.find((h) => h.key === k)?.match ?? 'none';
}

/** 이름 고르기 채점 → { ok, fails: [{ bill, want, got }] } — cited가 있는 항목은 이름 맞추기까지 본다 */
export function runNames(list = loadNames()) {
  const fails = [];
  for (const n of list) {
    const got = billLawName(n.bill);
    if (!got || lawKey(got.law) !== lawKey(n.law) || (n.kind && got.kind !== n.kind)) { fails.push({ bill: n.bill, want: `${n.law}(${n.kind})`, got: got ? `${got.law}(${got.kind})` : null }); continue; }
    if (n.cited) {
      const m = nameMatch(got.law, n.cited, !!n.sameLaw);
      if (m !== n.match) fails.push({ bill: n.bill, want: `「${n.cited}」 인용과 ${n.match}`, got: m });
    }
  }
  return { ok: list.length - fails.length, n: list.length, fails };
}
