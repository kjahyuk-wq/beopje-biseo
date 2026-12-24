/**
 * 의안원문 블록 목록에서 부분을 찾아 나눈다.
 *   제목·제안이유 / 개정문("○○ 일부를 다음과 같이 개정한다." 아래) / 부칙 / 신구조문대비표(표)
 * 의원발의안·정부제출안·개정령·지침 개정안 모두 서식이 조금씩 달라서 표지어로 경계를 잡는다.
 * 일부개정안이 아닌 안도 읽는다(입법예고 정답지 1차, 2026. 12. 16.):
 *   전부개정안(“○○법 전부를 다음과 같이 개정한다.” 아래 새 조문), 제정안(“○○법안” + 제1조부터), 폐지안(“○○법은 폐지한다.”),
 *   일괄개정안(“제1조(○○법의 개정) ○○법 일부를 …”, 법령마다 나눔), 부칙의 “다른 법률의 개정”(others로 따로)
 */
import { compact, escRe } from './text.js';

const AMEND_HEAD = /^(.+?)\s*(일부|전부)를\s*다음과\s*같이\s*개정한다\.?$/;
const ADDENDA = /^부\s*칙(?:\s*(?:<.*>|\([^()]*\)|\[[^[\]]*\]))?$/;
const TABLE_TITLE_IN = /신\s*[ㆍ·․]?\s*구\s*조\s*문\s*대\s*비\s*표/;
const PAGE_MARK = /^-\s*\d*\s*-$/;
// 일괄개정안ㆍ부칙의 다른 법령 개정은 머리에 조나 항이 붙는다: “제1조(○○법의 개정) ○○법 일부를 …”, “② ○○법 일부를 …”
//   “제4조(다른 법률의 개정) ① ○○법 일부를 …”처럼 둘이 함께 붙기도 한다
const HEAD_PREFIX = /^(?:제\s*\d+\s*조(?:의\s*\d+)?\s*\([^)]*\)\s*)?(?:[①-⑳㉑-㉟㊱-㊿]\s*)?/;
// 부칙의 다른 법령 개정 덩이가 끝나는 곳 — 부칙의 다음 조(시행일ㆍ경과조치ㆍ적용례 등)
const ADDENDA_ARTICLE = /^제\s*\d+\s*조(?:의\s*\d+)?\s*\((?:시행일|유효기간|[^)]*(?:경과조치|적용례|특례|준비행위|다른\s*법(?:률|령)|법령과의\s*관계|의\s*개정))\)/;
// 제정안ㆍ폐지안 — 개정문 머리 줄이 없다(“○○법안”, “○○법 폐지법률안”, “○○법은 폐지한다.”)
const ENACT_TITLE = /^(.+?(?:법|법률|령|규칙|규정))안$/;
const REPEAL_TITLE = /^(.+?)폐지(?:법률|령|규칙|조례)?안$/;
const REPEAL_LINE = /^「?(.+?)」?\s*(?:은|는|을|를)\s*(?:이를\s*)?폐지한다\.?$/;
const ARTICLE_HEAD = /^제\s*(\d+)\s*조(?:의\s*(\d+))?\s*\(([^)]*)\)/;

/** 개정문 머리 줄 → { lawName, amendKind } (아니면 null). 앞에 붙은 조 머리(“제1조(○○법의 개정)”)ㆍ항 번호는 뗀다 */
export function amendHead(line) {
  const m = String(line ?? '').trim().match(AMEND_HEAD);
  if (!m) return null;
  const lawName = m[1].replace(HEAD_PREFIX, '').replace(/\s*(?:의|중)$/, '').replace(/^「(.+)」$/, '$1').trim();
  return lawName ? { lawName, amendKind: m[2] } : null;
}

/**
 * 전부개정안ㆍ제정안의 조문(새 법 전체) → 조마다 ‘신설’ 꼴의 지시(본문 = 그 조의 줄들, whole: true).
 * 개정 지시가 없는 안이라 이렇게 읽어야 새 조문의 조례 위임ㆍ지자체 사무를 볼 수 있다.
 */
export function articleOps(lines) {
  const ops = [];
  let cur = null;
  for (const raw of lines ?? []) {
    const s = String(raw).trim();
    if (!s) continue;
    const m = s.match(ARTICLE_HEAD);
    if (m) {
      cur = { type: 'insert', loc: { doc: null, jo: +m[1], joSub: +(m[2] || 0), hang: 0, ho: 0, hoSub: 0, mok: 0 }, part: null, body: [s], whole: true };
      ops.push(cur);
      continue;
    }
    if (/^제\s*\d+\s*(?:편|장|절|관)(?:\s|$)/.test(s)) { cur = null; continue; } // 장ㆍ절 제목
    if (cur) cur.body.push(s);
  }
  return ops;
}

function isCompareTable(t) {
  const head = (t.rows[0] ?? []).map((c) => compact(c.join(''))).filter(Boolean);
  return head[0] === '현행' && head[1] === '개정안';
}

const CUR_HEAD = /^(?:현행(?:조례|규칙|법령|규정)?|개정전)$/, NEW_HEAD = /^개정(?:안|\(안\)|조례안|규칙안|후)?$/;
/**
 * 머리 칸을 달리 적은 대비표(“현행 / 개정(안)”, “현행 / 개정조례안”, “연번 / 현행 / 개정안”) → 현행ㆍ개정안 칸만 남긴 표. 아니면 null(2026. 12. 23.)
 * 사용료 비교표 같은 다른 표를 잘못 읽지 않게, 조 머리나 별표가 있는 표만 받는다.
 */
function looseCompareTable(t) {
  const head = (t.rows[0] ?? []).map((c) => compact(c.join('')));
  const at = head.findIndex((h, i) => CUR_HEAD.test(h) && NEW_HEAD.test(head[i + 1] ?? ''));
  if (at < 0) return null;
  const rows = t.rows.slice(1).map((r) => (r.length === head.length ? r.slice(at) : r.length === head.length - at ? r : null)).filter(Boolean);
  if (!rows.some((r) => r.slice(0, 2).some((c) => c.some((p) => /^\s*(?:제\s*\d+\s*조|\[?\s*별[표지])/.test(p))))) return null;
  return { ...t, rows: [[['현행'], ['개정안'], ...t.rows[0].slice(at + 2)], ...rows] };
}

/**
 * 개정문 머리 줄이 없는 안 — 폐지안(“○○법 폐지법률안” + “○○법은 폐지한다.”), 제정안(“○○법안” + 제1조부터 조문).
 * 제목 줄이 있어야만 받는다 — 서식ㆍ검토의견 양식 같은 다른 한글 파일을 의안으로 잘못 읽지 않게.
 */
function enactOrRepeal(paras, out) {
  const texts = paras.filter((b) => b.type === 'para').map((b) => ({ ...b, t: b.text.trim(), c: b.text.replace(/\s+/g, '') }));
  const repealAt = texts.findIndex((b) => REPEAL_LINE.test(b.t));
  const repealTitle = texts.find((b) => REPEAL_TITLE.test(b.c) && b.c.length < 60);
  if (repealAt >= 0 && repealTitle) {
    out.lawName = texts[repealAt].t.match(REPEAL_LINE)[1].trim();
    out.amendKind = '폐지';
    out.title = repealTitle.t.replace(/\s+/g, ' ');
    out.amendLines = [texts[repealAt].t];
    let k = repealAt + 1;
    while (k < texts.length && !ADDENDA.test(texts[k].t)) k++;
    for (k++; k < texts.length && !TABLE_TITLE_IN.test(texts[k].t); k++) if (!PAGE_MARK.test(texts[k].t)) out.addenda.push(...texts[k].text.split('\n'));
    return;
  }
  const first = texts.findIndex((b) => /^제\s*1\s*조\s*\(/.test(b.t));
  if (first < 0) return;
  const title = texts.slice(0, first).reverse().find((b) => ENACT_TITLE.test(b.c) && !/(개정|폐지)/.test(b.c) && b.c.length < 60);
  if (!title) return;
  out.lawName = title.t.replace(/\s+/g, ' ').replace(/\s*안$/, '').replace(/^「(.+)」$/, '$1');
  out.amendKind = '제정';
  out.title = title.t.replace(/\s+/g, ' ');
  let mode = 'amend';
  for (let k = first; k < texts.length; k++) {
    const t = texts[k].t;
    if (TABLE_TITLE_IN.test(t)) break;
    if (PAGE_MARK.test(t)) continue;
    if (ADDENDA.test(t)) { mode = 'addenda'; continue; }
    (mode === 'amend' ? out.amendLines : out.addenda).push(...texts[k].text.split('\n'));
  }
}

/** 한 칸짜리 표(행마다 칸 하나)의 줄들 — 아니면 null */
const oneCellLines = (t) => (t.rows?.length && t.rows.every((r) => r.length === 1) ? t.rows.flatMap((r) => r[0].flatMap((p) => String(p).split('\n'))) : null);

export function splitBill(blocks) {
  const out = { lawName: null, amendKind: null, reason: [], amendLines: [], addenda: [], tables: [], others: [], meta: {} };
  let paras = blocks.map((b, i) => ({ ...b, i }));

  out.tables = blocks.filter((b) => b.type === 'table' && isCompareTable(b));
  if (!out.tables.length) out.tables = blocks.filter((b) => b.type === 'table').map(looseCompareTable).filter(Boolean);
  // 개정문 머리가 글상자(한 칸 표)나 제명과 한 문단에 든 파일 — 그 덩이만 줄로 푼다(2026. 12. 23.)
  if (!paras.some((b) => b.type === 'para' && amendHead(b.text))) {
    paras = paras.flatMap((b) => {
      const lines = b.type === 'table' ? oneCellLines(b) : b.text.split('\n');
      return lines?.some((l) => amendHead(l)) ? lines.map((text) => ({ type: 'para', text, i: b.i })) : [b];
    });
  }

  // 위원회 수정안에는 원안ㆍ수정안을 견준 “현행ㆍ개정안ㆍ수정안” 세 칸 표가 함께 붙는다. 개정문과 맞는 두 칸 대비표가 따로 있으면 그것만 본다(2026. 12. 22.)
  const threeCol = (t) => /^수정안/.test(compact((t.rows[0] ?? [])[2]?.join('') ?? ''));
  if (out.tables.some(threeCol) && out.tables.some((t) => !threeCol(t))) out.tables = out.tables.filter((t) => !threeCol(t));

  const headIdx = paras.findIndex((b) => b.type === 'para' && amendHead(b.text));
  if (headIdx >= 0) {
    const head = amendHead(paras[headIdx].text);
    out.lawName = head.lawName;
    out.amendKind = head.amendKind;
    let mode = 'amend';
    let other = null; // 지금 담는 다른 법령 덩이(일괄개정의 다음 법령, 부칙의 다른 법률 개정)
    stop: for (let k = headIdx + 1; k < paras.length; k++) {
      const b = paras[k];
      if (b.type === 'table' && (isCompareTable(b) || looseCompareTable(b))) break;
      // 한 칸짜리 표 — 의안 서식이 신설ㆍ개정 본문을 글상자(한 칸 표)에 담은 것(지방공무원 복무규정 일부개정령안, 2026. 12. 입법예고).
      // 본문 줄로 읽는다. 여러 칸 표(별표 내용 등)는 그대로 건너뛴다
      const lines = b.type === 'table' ? oneCellLines(b) : b.text.split('\n');
      if (!lines) continue;
      if (b.type !== 'table' && TABLE_TITLE_IN.test(b.text.trim())) break;
      for (const line of lines) {
        const t = line.trim();
        if (TABLE_TITLE_IN.test(t)) break stop;
        if (PAGE_MARK.test(t)) continue;
        if (ADDENDA.test(t)) { mode = 'addenda'; other = null; continue; }
        const h2 = amendHead(t);
        if (h2) {
          other = { lawName: h2.lawName, amendKind: h2.amendKind, amendLines: [], from: mode === 'addenda' ? 'addenda' : 'batch' };
          out.others.push(other);
          if (mode === 'addenda') out.addenda.push(line);
          continue;
        }
        if (other && mode === 'addenda' && ADDENDA_ARTICLE.test(t)) other = null;
        if (other) { other.amendLines.push(line); if (mode === 'addenda') out.addenda.push(line); continue; }
        (mode === 'amend' ? out.amendLines : out.addenda).push(line);
      }
    }
    // 일괄개정안 — 법령마다 대비표가 따로 있으면 제 표를 제 법령에(첫 법령 지시와 견주지 않게). 수가 맞을 때만
    const batch = out.others.filter((o) => o.from === 'batch' && o.amendLines.length);
    if (batch.length && out.tables.length === batch.length + 1) { batch.forEach((o, i) => { o.table = out.tables[i + 1]; }); out.tables = out.tables.slice(0, 1); }
    out.others = out.others.filter((o) => o.amendLines.length && compact(o.lawName) !== compact(out.lawName));
  } else {
    enactOrRepeal(paras, out);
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

  // 의안 제목 ("공연법 일부개정법률안", "지방공무원 수당 등에 관한 규정 일부개정령", 일괄개정 "○○법 등 일부개정법률안")
  if (out.lawName && !out.title) {
    const key = out.lawName.replace(/\s+/g, '');
    const t = blocks.find((b) => b.type === 'para' && new RegExp(`^${escRe(key)}(?:등)?(일부|전부)개정(법률안|법률|령안|령|조례안|조례|규칙안|규칙|안)$`).test(b.text.replace(/\s+/g, '')));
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
