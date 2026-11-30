/**
 * 의안원문 블록 목록에서 부분을 찾아 나눈다.
 *   제목·제안이유 / 개정문("○○ 일부를 다음과 같이 개정한다." 아래) / 부칙 / 신구조문대비표(표)
 * 의원발의안·정부제출안·개정령·지침 개정안 모두 서식이 조금씩 달라서 표지어로 경계를 잡는다.
 */
import { compact, escRe } from './text.js';

const AMEND_HEAD = /^(.+?)\s*(일부|전부)를\s*다음과\s*같이\s*개정한다\.?$/;
const ADDENDA = /^부\s*칙(?:\s*<.*>)?$/;
const TABLE_TITLE_IN = /신\s*[ㆍ·․]?\s*구\s*조\s*문\s*대\s*비\s*표/;
const PAGE_MARK = /^-\s*-$/;

function isCompareTable(t) {
  const head = (t.rows[0] ?? []).map((c) => compact(c.join(''))).filter(Boolean);
  return head[0] === '현행' && head[1] === '개정안';
}

export function splitBill(blocks) {
  const out = { lawName: null, amendKind: null, reason: [], amendLines: [], addenda: [], tables: [], meta: {} };
  const paras = blocks.map((b, i) => ({ ...b, i }));

  out.tables = blocks.filter((b) => b.type === 'table' && isCompareTable(b));

  const headIdx = paras.findIndex((b) => b.type === 'para' && AMEND_HEAD.test(b.text.trim()));
  if (headIdx >= 0) {
    const m = paras[headIdx].text.trim().match(AMEND_HEAD);
    out.lawName = m[1].trim();
    out.amendKind = m[2];
    let mode = 'amend';
    for (let k = headIdx + 1; k < paras.length; k++) {
      const b = paras[k];
      if (b.type === 'table') { if (isCompareTable(b)) break; continue; }
      const t = b.text.trim();
      if (TABLE_TITLE_IN.test(t)) break;
      if (PAGE_MARK.test(t)) continue;
      if (ADDENDA.test(t)) { mode = 'addenda'; continue; }
      (mode === 'amend' ? out.amendLines : out.addenda).push(...b.text.split('\n'));
    }
  }

  // 제안이유: '제안이유' 표지 뒤 문단들 (다음 번호 제목이나 법률안 머리까지)
  const reasonIdx = blocks.findIndex((b) => (b.type === 'para' ? b.text : b.rows?.flat(2).join(' ') ?? '').replace(/\s/g, '').includes('제안이유'));
  if (reasonIdx >= 0) {
    for (let k = reasonIdx + 1; k < blocks.length && out.reason.length < 30; k++) {
      const b = blocks[k];
      if (b.type !== 'para') { if (out.reason.length) break; continue; }
      const t = b.text.trim();
      if (/^\d+\.\s/.test(t) || AMEND_HEAD.test(t) || /^(법률|대통령령|조례|규칙)\s+제\s/.test(t) || /(일부|전부)개정(?:법률|조례|규칙)?(?:안|령)?$/.test(t.replace(/\s+/g, '')) && t.length < 60 && out.reason.length) break;
      if (/^주요내용$/.test(t.replace(/\s/g, ''))) continue;
      out.reason.push(t);
    }
  }

  // 의안 제목 ("공연법 일부개정법률안", "지방공무원 수당 등에 관한 규정 일부개정령")
  if (out.lawName) {
    const key = out.lawName.replace(/\s+/g, '');
    const t = blocks.find((b) => b.type === 'para' && new RegExp(`^${escRe(key)}(일부|전부)개정(법률안|법률|령안|령|조례안|조례|규칙안|규칙|안)$`).test(b.text.replace(/\s+/g, '')));
    out.title = t ? t.text.trim().replace(/\s+/g, ' ') : `${out.lawName} ${out.amendKind}개정안`;
  }

  const all = blocks.map((b) => (b.type === 'para' ? b.text : b.rows.map((r) => r.map((c) => c.join(' ')).join(' ')).join('\n'))).join('\n');
  const prop = all.match(/\(([^()\n]{2,20}의원\s*대표발의)\)/) || all.match(/발\s*의\s*자\s*:\s*([^\n]+)/);
  if (prop) out.meta.proposer = prop[1].replace(/\s+/g, ' ').trim();
  const date = all.match(/발의연월일\s*:\s*([\d.\s]+\d)/);
  // 날짜 끝 마침표까지 — 다른 날짜 표기(“2026. 10. 17.”)와 같게 “2026. 9. 11.”
  if (date) out.meta.date = date[1].replace(/\s+/g, ' ').trim().replace(/^(\d{4}\. ?\d{1,2}\. ?\d{1,2})$/, '$1.');
  if (/법제처 심사를 마침/.test(all)) out.meta.reviewed = '법제처 심사 완료';
  // 법령 번호가 채워져 있으면(“대통령령 제36701호”) 이미 공포된 개정 — 의견조회용 안은 “법률  제      호”로 비어 있다
  const promulgated = all.match(/(?:^|\n)\s*((?:법률|대통령령|총리령|[가-힣]+부령)\s*제\s*\d+호)\s*(?:\n|$)/);
  if (promulgated) out.meta.promulgated = promulgated[1].replace(/\s+/g, ' ');
  return out;
}
