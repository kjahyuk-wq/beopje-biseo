import path from 'node:path';
import { extractBlocks } from './extract/index.js';
import { splitBill } from './bill/sections.js';
import { parseAmendment } from './bill/amend-text.js';
import { parseCompareTables } from './bill/compare-table.js';
import { verifyBill } from './bill/verify.js';

/**
 * 제명이나 장·절 제목만 바꾸는 의안(“제명 “A”를 “B”로 한다.”, “제3장의 제목 “A”를 “B”로 한다.”뿐, 조문 지시 없음)은
 * 대비표에 조문이 없어도 지침형(행정규칙)이 아니다 — 제명·장 제목 행을 조문형으로 대조.
 * 조 없는 지침에 제명 개정이 섞인 것(“Ⅱ. 1. 중 …” 같은 다른 지시가 함께 있음)은 지침형 그대로.
 */
export const renameOnly = (amend) => amend.ops.length > 0 && amend.ops.every((op) => op.type === 'rename' || op.type === 'heading');

/** 파일 하나 → 해석·대조 결과 전체 */
export function analyzeFile(file) {
  const { format, blocks } = extractBlocks(file);
  const bill = splitBill(blocks);
  const amend = parseAmendment(bill.amendLines);
  let table = parseCompareTables(bill.tables);
  if (table.mode === 'guideline' && renameOnly(amend)) table = parseCompareTables(bill.tables, { article: true });
  const check = verifyBill(amend, table);
  return { file: path.basename(file), path: path.resolve(file), format, bill, amend, table, check };
}
