import path from 'node:path';
import { extractBlocks } from './extract/index.js';
import { splitBill, articleOps } from './bill/sections.js';
import { parseAmendment } from './bill/amend-text.js';
import { parseCompareTables } from './bill/compare-table.js';
import { verifyBill } from './bill/verify.js';

/**
 * 제명이나 장·절 제목만 바꾸는 의안(“제명 “A”를 “B”로 한다.”, “제3장의 제목 “A”를 “B”로 한다.”뿐, 조문 지시 없음)은
 * 대비표에 조문이 없어도 지침형(행정규칙)이 아니다 — 제명·장 제목 행을 조문형으로 대조.
 * 조 없는 지침에 제명 개정이 섞인 것(“Ⅱ. 1. 중 …” 같은 다른 지시가 함께 있음)은 지침형 그대로.
 */
export const renameOnly = (amend) => amend.ops.length > 0 && amend.ops.every((op) => op.type === 'rename' || op.type === 'heading');

/** 일부개정안이 아닌 안(전부개정ㆍ제정ㆍ폐지) — 개정 지시로 읽지 않는다 */
export const wholeBill = (bill) => ['전부', '제정', '폐지'].includes(bill?.amendKind);

/**
 * 검토할 의안인지 — 신ㆍ구조문대비표가 있거나, 제정안ㆍ폐지안이거나, 대비표 없이 개정문(“○○ 일부를 다음과 같이 개정한다.”와 지시)만 있는 안.
 * 서식ㆍ검토의견 양식 같은 다른 한글 파일은 개정문 머리가 없어 빠진다.
 * 대비표 없는 개정안: 별표만 고치는 안(환경정책기본법 시행령)ㆍ대비표를 따로 낸 안(지방공무원 징계규칙) — 2026. 12. 입법예고
 */
export const reviewable = (bill, amend) => bill.tables.length > 0 || (!!bill.lawName && (bill.amendKind === '제정' || bill.amendKind === '폐지' || (amend?.ops?.length ?? 0) > 0));

/** 부칙이 “제○조의 개정규정”이라 한 조 가운데 개정문에 나오지 않는 조(2026. 12. 24.) */
function strayRefs(bill) {
  const body = (bill.amendLines ?? []).join('\n').replace(/\s+/g, ''), out = new Set();
  if (!body) return [];
  const spans = [...body.matchAll(/제(\d+)조(?:의\d+)?(?:제\d+[항호])*(?:부터|내지)제(\d+)조/g)].map((m) => [+m[1], +m[2]]);
  for (const m of (bill.addenda ?? []).join('\n').matchAll(/(?<!(?:법|법률|영|령|규칙|조례|부칙|」)\s*)제\s*(\d+)\s*조(?:\s*의\s*(\d+))?(?:\s*제\s*\d+\s*[항호](?:의\s*\d+)?)*\s*의\s*개정규정/g)) {
    const L = `제${m[1]}조${m[2] ? `의${m[2]}` : ''}`;
    if (!new RegExp(`${L}(?!의?\\d)`).test(body) && !spans.some(([a, b]) => +m[1] >= a && +m[1] <= b)) out.add(L);
  }
  return [...out];
}

/**
 * 나눈 의안 → 개정문 읽기ㆍ대비표 읽기ㆍ대조 { amend, table, check }
 *   전부개정ㆍ제정안: 새 조문을 조마다 ‘신설’로 읽는다(articleOps) — 조례 위임ㆍ지자체 사무를 보게. 대비표와 글자 대조는 하지 않는다
 *   폐지안: 지시 없음(폐지는 bill.amendKind로 본다). 제정ㆍ폐지안은 대비표가 없어도 조문형으로 둔다
 */
export function readBill(bill) {
  let amend = parseAmendment(bill.amendLines);
  if (!wholeBill(bill)) {
    let table = parseCompareTables(bill.tables);
    // 대비표 없이 개정문만 있는 안(별표만 고치는 안 등 — 환경정책기본법 시행령 일부개정령안, 2026. 12. 입법예고)도 조문형: 지침형으로 보면 의견ㆍ지자체 조항을 보지 않는다
    if (table.mode === 'guideline' && (renameOnly(amend) || (!bill.tables.length && amend.ops.length))) table = parseCompareTables(bill.tables, { article: true });
    const check = verifyBill(amend, table);
    if (!bill.others?.length) for (const at of strayRefs(bill)) {
      check.issues.push({ level: 'warn', title: `부칙의 “${at}의 개정규정”이 가리키는 조를 개정문이 고치지 않습니다`, detail: '조 번호를 확인하세요.', ops: [] });
      if (check.summary) check.summary.warnings = (check.summary.warnings ?? 0) + 1;
    }
    // 일괄개정안의 다른 법령 — 제 대비표가 있으면 따로 대조해 오류ㆍ경고를 함께 보인다
    for (const o of (bill.others ?? []).filter((x) => x.table)) {
      const c = verifyBill(parseAmendment(o.amendLines), parseCompareTables([o.table]));
      for (const x of c.issues.filter((y) => y.level !== 'info')) check.issues.push({ level: x.level, title: `「${o.lawName}」 ${x.title}`, detail: x.detail ?? null, context: x.context, ops: [] });
      if (check.summary) { check.summary.errors = (check.summary.errors ?? 0) + c.issues.filter((y) => y.level === 'error').length; check.summary.warnings = (check.summary.warnings ?? 0) + c.issues.filter((y) => y.level === 'warn').length; }
    }
    return { amend, table, check };
  }
  amend = { ...amend, ops: bill.amendKind === '폐지' ? [] : articleOps(bill.amendLines) };
  const table = parseCompareTables(bill.tables, { article: true });
  const check = verifyBill({ ...amend, ops: [] }, table);
  check.opStatus = amend.ops.map(() => ({ status: 'unverifiable', notes: [`${bill.amendKind === '제정' ? '제정' : '전부개정'}안 — 새 조문이라 대비표와 글자 대조 안 함`] }));
  check.summary = { ...check.summary, ops: amend.ops.length, opsUnverifiable: amend.ops.length };
  return { amend, table, check };
}

/** 파일 하나 → 해석·대조 결과 전체 */
export function analyzeFile(file) {
  const { format, blocks } = extractBlocks(file);
  const bill = splitBill(blocks);
  const { amend, table, check } = readBill(bill);
  return { file: path.basename(file), path: path.resolve(file), format, bill, amend, table, check };
}
