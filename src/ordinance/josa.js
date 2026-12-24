/**
 * 조사 고르기 — 개정문은 “50퍼센트”를 “80퍼센트”로, 제4호를, 제2항을 처럼 앞말 받침에 따라 조사가 바뀐다.
 * 숫자로 끝나면 읽는 소리로 판단한다 (1 일·3 삼·6 육·7 칠·8 팔·0 영은 받침 있음, 2 이·4 사·5 오·9 구는 없음).
 */
const DIGIT_FINAL = { 0: 'ㅇ', 1: 'ㄹ', 2: '', 3: 'ㅁ', 4: '', 5: '', 6: 'ㄱ', 7: 'ㄹ', 8: 'ㄹ', 9: '' };
// 숫자 뒤 단위는 읽는 소리로: 10kg(킬로그램) → 을, 5km(킬로미터) → 를
const UNIT_FINAL = {
  kg: 'ㅁ', g: 'ㅁ', mg: 'ㅁ', '㎏': 'ㅁ',                         // 그램
  km: '', m: '', cm: '', mm: '', '㎞': '', '㎝': '', '㎜': '',   // 미터
  '㎡': '', 'm²': '', m2: '', '㎥': '', 'm³': '', m3: '',        // 제곱미터·세제곱미터
  ha: '', l: '', L: '', mL: '', ml: '', '㎖': '',                // 헥타르·리터
  t: 'ㄴ', W: '', kW: '', MW: '', kWh: '', dB: 'ㄹ', cc: '', '℃': '',
};
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

/** 마지막 소리의 받침 ('' = 없음). 판단할 수 없으면 null */
export function finalConsonant(word) {
  // 끝의 괄호 묶음은 떼고 그 앞말로 — “사용자(법인)를”, “위원회(심의회)를” (전반검토3 Antigravity 20, 괄호로 덧붙인 말 뒤 조사는 앞말을 따름 — 관행, 우리 판단)
  const s = String(word).replace(/(\S)\s*\([^()]*\)\s*$/, '$1').replace(/[\s”"’')\]」』>.,·ㆍ]+$/, '');
  const ch = s.at(-1);
  if (!ch) return null;
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return JONG[(code - 0xac00) % 28];
  const unit = s.match(/\d\s*([a-zA-Z㎏㎞㎝㎜㎡㎥㎖℃²³]+[23]?)$/)?.[1];
  if (unit && UNIT_FINAL[unit] !== undefined) return UNIT_FINAL[unit];
  const alone = s.match(/(?:^|[^a-zA-Z\d])(kg|mg|km|cm|mm|ha|mL|ml|kW|MW|kWh|dB)$/)?.[1]; // 숫자 없이 단위만
  if (alone) return UNIT_FINAL[alone];
  if (/\d/.test(ch)) return DIGIT_FINAL[ch];
  // 영문 끝 글자: l·r(엘·알)은 ㄹ, m(엠)은 ㅁ, n(엔)은 ㄴ — “URL로”, “CCTV를”, “PDF를”
  if (/[a-zA-Z]/.test(ch)) return /[lr]/i.test(ch) ? 'ㄹ' : /m/i.test(ch) ? 'ㅁ' : /n/i.test(ch) ? 'ㄴ' : '';
  if (ch === '%') return '';            // 퍼센트
  return null;
}

/** 을/를 */
export const eulReul = (w) => (finalConsonant(w) ? '을' : '를');
/** 으로/로 — ㄹ 받침은 “로” */
export const euroRo = (w) => { const f = finalConsonant(w); return f && f !== 'ㄹ' ? '으로' : '로'; };
/** 이/가 */
export const iGa = (w) => (finalConsonant(w) ? '이' : '가');
/** 은/는 */
export const eunNeun = (w) => (finalConsonant(w) ? '은' : '는');
/**
 * 을/를 — 받침을 판단할 수 없으면(기호로 끝남·값 없음 등) “을(를)”. 화면·보고서 안내 문구용 (「…법」은 낫표 안 마지막 글자로 판단).
 * 끝의 괄호 묶음은 떼고 그 앞말로 판단한다 — “제3조(목적)를”
 */
export const eulReulOr = (w) => {
  if (w == null) return '을(를)';
  const f = finalConsonant(String(w).replace(/\s*\([^)]*\)\s*$/, ''));
  return f == null ? '을(를)' : f ? '을' : '를';
};
