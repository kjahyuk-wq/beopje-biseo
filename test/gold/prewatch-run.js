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
 * 이름 고르기 정답 test/gold/prewatch/names.json — [{ bill: 의안명, law: 법령 제명, kind }] (법령 제명은 법제처 제명 그대로)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeFile } from '../../src/analyze.js';
import { compareBill, billLawName } from '../../src/prewatch.js';
import { lawKey } from '../../src/law/api.js';

export const GOLD_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'prewatch');
export const loadCases = () => JSON.parse(fs.readFileSync(path.join(GOLD_DIR, 'cases.json'), 'utf8'));
export const loadNames = () => JSON.parse(fs.readFileSync(path.join(GOLD_DIR, 'names.json'), 'utf8'));
const k = (x) => `${x.link}|${x.at}|${x.jo}`;

/** 사례 하나 채점 → { found, missed, changed, rows } */
export function runCase(c) {
  const file = path.join(GOLD_DIR, 'files', `${c.billNo}.hwp`);
  const res = analyzeFile(file);
  const { rows } = compareBill(res, c.law, c.entries);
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

/** 이름 고르기 채점 → { ok, fails: [{ bill, want, got }] } */
export function runNames(list = loadNames()) {
  const fails = [];
  for (const n of list) {
    const got = billLawName(n.bill);
    if (!got || lawKey(got.law) !== lawKey(n.law) || (n.kind && got.kind !== n.kind)) fails.push({ bill: n.bill, want: `${n.law}(${n.kind})`, got: got ? `${got.law}(${got.kind})` : null });
  }
  return { ok: list.length - fails.length, n: list.length, fails };
}
