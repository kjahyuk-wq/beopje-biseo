/** 법령 문자열 정규화 도구. 같은 뜻의 글자가 문서마다 다르게 찍혀 오므로 비교 전에 맞춘다. */
/** 공백을 모두 지운 글 (따옴표·가운뎃점은 그대로 — 그것까지 통일하려면 compact) */
export const nospace = (s) => String(s ?? '').replace(/\s+/g, '');
/** n글자가 넘으면 잘라 … (AI에 주는 근거 글 길이 제한) */
export const clip = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);
/** 파일 이름에 쓸 수 있게 — 윈도우가 막는 글자를 지우고 빈칸은 _ (여는 방식에 따라 경로가 빈칸에서 끊기지 않게) */
export const safeFileName = (s) => s.replace(/[\\/:*?"<>|]/g, '').trim().replace(/\s+/g, '_');
/** 글을 정규식 안에 그대로 넣을 수 있게 특수문자 앞에 \\ */
export const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ①∼⑳, ㉑∼㉟, ㊱∼㊿ (유니코드에서 세 덩어리로 떨어져 있다)
export const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳㉑㉒㉓㉔㉕㉖㉗㉘㉙㉚㉛㉜㉝㉞㉟㊱㊲㊳㊴㊵㊶㊷㊸㊹㊺㊻㊼㊽㊾㊿';
export const MOK = '가나다라마바사아자차카타파하';

export const circledNum = (ch) => CIRCLED.indexOf(ch) + 1;
export const mokNum = (ch) => MOK.indexOf(ch) + 1;

/** 대비표의 '현행과 같음' 표시 줄(-----). 하이픈 계열 문자를 모두 받는다. */
// 글 끝의 “--.”처럼 두 개짜리도 끝자리에서는 줄표로 본다 — 실제 의안(2216765) 대비표의 끝 “--.”(2026. 12. 22.)
export const DASH_RUN = /[-－‐‑–—―─]{3,}|(?<![-－‐‑–—―─])[-－‐‑–—―─]{2}(?=[.\s]*$)/g;
export const hasDash = (s) => /[-－‐‑–—―─]{3,}/.test(s);

/**
 * 편ㆍ장ㆍ절ㆍ관 제목 줄(“제2장의2 보칙”, “제1관 통칙”)인지 — “제3장 및 제4장에 따른 사항을 정한다.”처럼 줄이 바뀐 본문은 아니다(2026. 12. 23.)
 */
export const isUnitHead = (l) => {
  const m = String(l ?? '').trim().match(/^제\s*\d+\s*(?:편|장|절|관)(?:\s*의\s*\d+)?(?:\s+(.*))?$/);
  if (!m) return false;
  const t = (m[1] ?? '').replace(/\s*<[^<>]*>\s*$/, '').trim();
  return t.length <= 40 && !/^(?:및|또는|부터|까지|내지|과|와|의|에|을|를|은|는|이|가)(?:\s|$)|^제\s*\d+\s*[조항호]|[다음함][.]$|(?:따른|따라|하는|있는|관한|대한|및|또는)$/.test(t);
};

/** 줄바꿈 없이 붙여 넣은 조례 글 → 조ㆍ장ㆍ부칙 앞에서 줄을 나눈다. “제5조(정의)에 따른”처럼 인용한 조에서는 나누지 않는다(2026. 12. 23.) */
export const splitJoLines = (s) => s
  .replace(/\s+(?=제\d+조(?:의\d+)?\s*\()(?!제\d+조(?:의\d+)?\s*\([^)]*\)(?:에|의\s|[을를와과은는]\s|부터|까지|제|ㆍ|,|\s*(?:및|또는)\s))/g, '\n')
  .replace(/(?<=다\.|>|\])\s+(?=제\d+(?:편|장|절|관)(?:의\d+)?\s)/g, '\n')
  .replace(/\s+(?=부\s*칙(?:\s|$))/g, '\n');

export function normSpace(s) {
  return s.replace(/\s+/g, ' ').trim(); // \s가 줄바꿈 없는 빈칸(U+00A0)·전각 빈칸(U+3000)까지 포함
}

/** 공백을 모두 없애고 따옴표·가운뎃점·물결표 이형을 통일한다. 내용 동일성 비교용. */
export function compact(s) {
  return s
    .replace(/\s+/g, '')
    .replace(/[“”„‟"]/g, '"')
    .replace(/[‘’‚‛']/g, "'")
    .replace(/[·‧∙・•]/g, 'ㆍ')
    .replace(/[～~〜]/g, '∼')
    .replace(/[｢]/g, '「').replace(/[｣]/g, '」');
}

/**
 * 현행 조문 끝에 붙는 연혁 표시(<개정 2020. 3. 24.>)는 내용이 아니므로 떼어 낸다.
 * 법제처 원문에는 전각 꺾쇠가 섞인 꼴도 있다 — “＜개정 2005.5.10., 2018.12.28.>”·“＜신설 2005.5.10＞”·“＜개정 2009. 10. 9 조례 제3800호＞”,
 * “＜개정 2000.8.10., 2016.12.30.〉”(홑화살괄호 〉), 날짜만 적은 “＜2010.12.31＞”(전각이 낀 것만 — 반각 “<2010.12.31>”은 전처럼 둔다),
 * 숫자만 든 꺾쇠(“〈1〉”·“<1>”)는 꼬리표가 아니라 그대로 둔다
 */
const HIST = String.raw`\s*(?:(?:개정|신설|본조신설|전문개정|삭제|타법개정)\s*)?[\s\d.,]*(?:조례\s*제\s*\d+\s*호\s*)?`;
const WIDE_HIST = new RegExp(`[＜〈]${HIST}[>＞〉]|<${HIST}[＞〉]`, 'g');
export function stripHistoryTags(s) {
  return s
    .replace(/<\s*(?:개정|신설|본조신설|전문개정|삭제|타법개정)[\s\d.,]*>/g, '')
    // “삭제 <2019.12.20.>” — 삭제 뒤 날짜만 든 꺾쇠는 지움(다른 데 날짜만 든 꺾쇠는 전처럼 둠, review2 2번), “<단서신설 …>”·“<제목개정 …>” 꼴도(전반검토3 페이블 5)
    .replace(/(?<=삭\s*제\.?\s*)<\s*\d{4}\s*\.\s*\d{1,2}\s*\.\s*\d{1,2}\s*\.?(?:\s*,\s*\d{4}\s*\.\s*\d{1,2}\s*\.\s*\d{1,2}\s*\.?)*\s*>/g, '')
    .replace(/<\s*[가-힣]{0,4}(?:개정|신설|삭제)[\s\d.,]*>/g, '')
    // 연혁 꼬리표만 — 개정·신설·삭제 낱말이나 날짜(2005.5.10)가 든 것. 숫자만 든 꺾쇠(“〈1〉”·“＜2＞”)는 그대로
    .replace(WIDE_HIST, (m) => (/개정|신설|삭제/.test(m) || /\d{4}\s*\.\s*\d{1,2}/.test(m) ? '' : m))
    .trim();
}

/**
 * 곧은따옴표 짝("…", '…')을 조문 표기인 “…”·‘…’로 바꾼다 — AI가 쓴 조문·부칙을 한글 파일·보고서·대비표에 넣기 전에.
 * 짝이 맞지 않는 따옴표는 그대로 둔다(한 줄 안에서만 짝을 찾는다).
 * 따옴표가 아닌 것은 짝에서 뺀다:
 *   - 글자 사이의 아포스트로피 — “시장's”, “'Smart's'”의 가운데 '
 *   - 숫자 뒤 인치 표기 — “5" 모니터” (열린 큰따옴표 안이 아닐 때만; “"5"”의 닫는 "는 따옴표)
 * 큰따옴표 안의 작은따옴표 짝("…'…'…")도 그대로 ‘…’로.
 */
export function curlyQuotes(s) {
  if (typeof s !== 'string') return s;
  return s.split('\n').map((line) => {
    const ch = [...line];
    const pair = (q, open, close, skip) => {
      let at = -1;
      for (let i = 0; i < ch.length; i++) {
        if (ch[i] !== q || skip(i, at >= 0)) continue;
        if (at < 0) at = i; else { ch[at] = open; ch[i] = close; at = -1; }
      }
    };
    pair('"', '“', '”', (i, inside) => !inside && /\d/.test(ch[i - 1] ?? ''));
    pair("'", '‘', '’', (i) => /[A-Za-z0-9가-힣]/.test(ch[i - 1] ?? '') && /[A-Za-z]/.test(ch[i + 1] ?? ''));
    return ch.join('');
  }).join('\n');
}

/** 글에서 at 근처 max자 — 앞뒤를 자르면 “…” (건강검진 카드의 인용 글) */
export const snippet = (text, at = 0, max = 160) => {
  const s = String(text ?? '').replace(/\s+/g, ' ');
  if (s.length <= max) return s.trim();
  const from = Math.max(0, Math.min(at - 50, s.length - max));
  return (from > 0 ? '…' : '') + s.slice(from, from + max).trim() + (from + max < s.length ? '…' : '');
};
/** 낫표 안(법령·자치법규 이름)을 같은 길이 공백으로 — 자리(위치)는 그대로 두고 본문 낱말만 찾을 때 */
export const blankBrackets = (s) => s.replace(/「[^」]*」/g, (m) => ' '.repeat(m.length));
/** “제7조 삭제”·“제7조(…) 삭제”처럼 번호만 남은 조 */
export const isDeletedArticle = (a) => /^제\s*\d+\s*조(?:\s*의\s*\d+)?\s*(?:\([^)]*\)\s*)?삭\s*제/.test(String(a.text ?? '').trim());

// 주요내용의 머리 번호(“가.”, “1.”, “2)”)만 뗀다 — “1.5배”, “2027. 1. 1.부터”, “10. 1.부터”의 숫자는 번호가 아니다(떼면 예고문ㆍ의안 앞장의 수치ㆍ날짜가 바뀐다)
export const unnumber = (p) => p.replace(/^\s*(?:[①-⑳]|[-•○❍ㆍ·▪]\s|\((?:\d{1,2}|[가-하])\))\s*/, '').replace(/^(?:[가-하]|\d{1,2})[.)](?!\d)(?!\s*\d{1,2}\.\s*(?:부터|까지|이후|이전|자로|현재|기준|시행|에\s))\s*/, '');
