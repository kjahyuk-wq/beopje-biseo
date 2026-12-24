/**
 * 판례 인용 읽기와 대조 — verify_citations가 법령 인용과 함께 본다(2026. 12. 4.)
 *
 *   대법원 2018. 5. 15. 선고 2016두57984 판결      대법원 2016. 5. 19. 선고 2009다66549 전원합의체 판결
 *   헌법재판소 2019. 4. 11. 2017헌바127 결정       헌재 2017헌바127   (대법원 2016두57984)
 *   서울고등법원 2015. 1. 15. 선고 2014누12345 판결
 *
 * 찾는 곳: 법제처 판례 목록(target=prec, 사건번호)과 헌재결정례(target=detc).
 * 법제처 목록에 모든 판례가 실리지는 않는다(하급심은 일부만). 그래서 못 찾으면 ✗로 단정하지 않는다 — 우리 판단:
 *   대법원·헌재 사건을 못 찾음 → ⚠ 판례 못 찾음(지어낸 번호일 수 있으니 확인)
 *   하급심 사건을 못 찾음     → ? 확인 못 함
 *   찾았는데 법원·날짜·판결/결정이 다름 → ⚠ 내용 다를 수 있음
 */

// 사건부호(법원 사건별 부호 — 대법원 「법원재판사무 처리규칙」 별표 사건별 부호문자). 긴 것 먼저
const MARKS = ['헌가', '헌나', '헌다', '헌라', '헌마', '헌바', '헌사', '헌아',
  '가합', '가단', '가소', '구합', '구단', '고합', '고단', '고정', '고약', '카합', '카단', '카기', '재다', '재두', '재도', '재누',
  '다', '두', '도', '누', '구', '나', '가', '고', '노', '모', '오', '초', '마', '라', '카', '그', '스', '브', '므', '르', '드', '즈', '후', '허', '추', '무', '부', '수', '우', '머', '아'];
const COURT = '대법원|대판|대결|헌법재판소|헌재|[가-힣]{2,8}(?:고등|지방|행정|가정|특허|회생)법원(?:\\s*[가-힣]{2,6}지원)?';
const DATE = '(\\d{4})\\s*[.년]\\s*(\\d{1,2})\\s*[.월]\\s*(\\d{1,2})\\s*[.일]?\\s*(?:자\\s*)?';
const CASE_RE = new RegExp(
  `(?:(${COURT})\\s*)?(?:${DATE})?(?:선고\\s*)?(?<!\\d)((?:19|20)?\\d{2})\\s?(${MARKS.join('|')})\\s?(\\d{1,7})(?!\\d)(?:\\s*,\\s*\\d{1,7}(?!\\d|\\s?[가-힣]{1,2}\\s?\\d))*(?:\\s*\\(병합\\))?\\s*(전원합의체)?\\s*(판결|결정)?`,
  'g',
);

const dot8 = (d) => (d ? `${d.slice(0, 4)}. ${+d.slice(4, 6)}. ${+d.slice(6, 8)}.` : '');
const isConst = (mark) => mark.startsWith('헌');
const isTop = (court, mark) => isConst(mark) || /^(대법원|헌법재판소|헌재)$/.test(court ?? '') || (!court && /^(다|두|도|후|추|그|스|므|모|마|재다|재두|재도)$/.test(mark));

/** 줄 하나 → 판례 인용들 { caseNo, court, date('YYYYMMDD'|null), full(전원합의체), kind(판결|결정|null), shown } */
export function citedCases(line) {
  const out = [];
  for (const m of String(line ?? '').matchAll(CASE_RE)) {
    const [all, court, y, mo, d, yr, mark, no, full, kind] = m;
    // 법원 이름도 “판결·결정”도 없으면 판례 인용으로 보지 않는다(“2024다1” 같은 우연한 글자)
    if (!court && !kind && !/선고/.test(all)) continue;
    out.push({
      caseNo: `${yr}${mark}${no}`, mark,
      court: court ? (court === '헌재' ? '헌법재판소' : /^대[판결]$/.test(court) ? '대법원' : court.replace(/\s+/g, ' ')) : null,
      date: y ? `${y}${mo.padStart(2, '0')}${d.padStart(2, '0')}` : null,
      full: !!full, kind: kind ?? null, shown: all.trim(),
    });
    // 한 판결에 묶인 사건번호(“2016두57984, 57991(병합)”)도 하나씩 확인한다(2026. 12. 23.)
    const rest = all.slice(all.indexOf(no, all.indexOf(mark)) + no.length).match(/^(?:\s*,\s*\d{1,7}(?!\d|\s?[가-힣]{1,2}\s?\d))+/)?.[0].match(/\d+/g) ?? [];
    for (const n of rest) out.push({ ...out.at(-1), caseNo: `${yr}${mark}${n}` });
  }
  return out;
}

/** 인용 하나 맞대기 → { status, why, evidence, link } */
export async function checkCase(c, { findPrecedent, findConstDecision }) {
  const constCase = isConst(c.mark) || c.court === '헌법재판소';
  const hits = await (constCase ? findConstDecision(c.caseNo) : findPrecedent(c.caseNo));
  if (!hits.length) {
    return isTop(c.court, c.mark)
      ? { status: 'noCase', why: `법제처 ${constCase ? '헌재결정례' : '판례'} 목록에서 사건번호 ${c.caseNo}을(를) 찾지 못했습니다. 법제처에 실리지 않은 판례일 수도 있지만, 지어낸 사건번호일 수 있으니 대법원 종합법률정보나 원문에서 확인하세요.` }
      : { status: 'unknown', why: `법제처 판례 목록에 ${c.caseNo}이(가) 없습니다. 하급심 판결은 일부만 실려 있어 확인하지 못했습니다.` };
  }
  // 같은 번호가 여러 건이면(법원이 다른 하급심) 적은 법원과 맞는 것을
  const h = (c.court && hits.find((x) => x.court.replace(/\s+/g, '') === c.court.replace(/\s+/g, ''))) || hits[0];
  const evidence = `${h.court} ${dot8(h.date)} ${constCase ? '' : '선고 '}${h.caseNo} ${h.type || (constCase ? '결정' : '판결')}${h.name ? `(${h.name})` : ''}`.replace(/\s+/g, ' ');
  const whys = [];
  if (c.court && h.court && c.court.replace(/\s+/g, '') !== h.court.replace(/\s+/g, '')) whys.push(`적은 법원 “${c.court}”과(와) 실제 법원 “${h.court}”이(가) 다릅니다.`);
  if (c.date && h.date && c.date !== h.date) whys.push(`적은 날짜 ${dot8(c.date)}과(와) 실제 ${constCase ? '결정일' : '선고일'} ${dot8(h.date)}이(가) 다릅니다.`);
  if (c.kind && !constCase && h.type && !h.type.includes(c.kind)) whys.push(`“${c.kind}”(으)로 적었지만 실제는 “${h.type}”입니다.`);
  if (c.full && h.type && !h.type.includes('전원합의체')) whys.push('“전원합의체”로 적었지만 실제는 전원합의체 판결이 아닙니다.');
  return whys.length
    ? { status: 'drift', why: whys.join(' '), evidence, link: h.link }
    : { status: 'ok', why: `${constCase ? '헌재결정례' : '판례'}가 있습니다.`, evidence, link: h.link };
}
