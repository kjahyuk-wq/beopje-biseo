/**
 * 입법예고문 초안 — 입법예고 조례 별표(입법예고 예시)의 공통 틀 (대전·수원 등 대부분 같은 구성):
 *   공고 번호 → 제목 → 공고 문장 → 날짜·단체장 → 1. 이유 2. 주요내용 3. 의견제출 4. 그 밖의 사항 → 붙임
 * 이유·주요내용은 조례안을 만들 때 나온 것(LLM)을 그대로 쓰고, 나머지는 코드가 채운다.
 * 공고 문장의 근거는 그 기관의 입법예고 조례(찾았으면 예고 대상 조), 없으면 「행정절차법」 제41조.
 * 날짜: 공고일을 주면 의견제출 마감을 공고일 + 예고기간(기관 조례의 기간, 없으면 20일)으로 계산, 없으면 빈칸.
 */

import { eulReul, euroRo } from '../ordinance/josa.js';
import { resolveHome } from '../home.js';
import { orgSetting } from '../admin.js';
import { kstYear } from '../config.js';
import { unnumber } from '../bill/text.js';

// 공고 번호 머리 — 확인된 곳만 (대전: “대전광역시 입법예고 제2026-52호”), 나머지는 “○○ 공고”
const NUMBER_HEAD = { 대전광역시: '대전광역시 입법예고', 경기도: '경기도 입법예고', 서울특별시: '서울특별시공고', '대전광역시 서구': '대전광역시 서구 공고' }; // 경기도ㆍ서울ㆍ대전 서구는 2026. 12. 25.에 받은 공고본의 글자 그대로
// 의견 제출처 기본 주소 — 설정(author.json)에 주소가 없을 때
// 예시를 함께 싣는 기관만(33차 3-1: 충북 예고문이 “(충청북도 주소)” 자리 글로 나가던 것). 나머지는 자리 글 — 설정에서 채운다
const OFFICE = { 대전광역시: '대전광역시 서구 둔산로 100 (대전광역시청)', 충청북도: '충청북도 청주시 상당구 상당로 82 (충청북도청)' };
// 누리집 주소 — 예시를 함께 싣는 기관만. 나머지는 이름만 적는다
const SITE = { 대전광역시: 'www.daejeon.go.kr', 충청북도: 'www.chungbuk.go.kr' };
const COUNCIL_SITE = { 대전광역시: 'council.daejeon.go.kr' };

const GA = '가나다라마바사아자차카타파하';
/**
 * 대전광역시 본청 서식 — 본청의 실제 입법예고문(2025~2026년 21건)을 견주어 가장 흔한 꼴로 맞춘다. 자치구·의회 소관·다른 기관은 공통 틀 그대로.
 *   한 파일: “입 법 예 고” + 테두리 상자(공고문) → 의안(제안이유·주요내용·참고사항) → 안(본문·부칙·신ㆍ구조문대비표) → 관계법령 발췌
 *   (한글 파일은 src/hwpx/daejeon-notice.js)
 */
export const isDaejeonHq = (home) => !!home && home.level === 'sido' && home.org === '대전광역시';
const DJ_BASIS = '「대전광역시 자치법규안 입법예고에 관한 조례」 제3조';
const DJ_ADDRESS = '우 ③⑤②④② / 대전광역시 서구 둔산로 100(둔산동)';
/** 공고문에 의견서 서식을 함께 싣는 기관 — 시ㆍ군과 세종(2026. 12. 25. 실측: 수원ㆍ청주ㆍ옥천ㆍ홍성ㆍ세종 모두 있고, 시ㆍ도 본청ㆍ자치구는 없음) */
export const hasOpinionForm = (home) => !!home && (home.org === '세종특별자치시' || (home.level === 'sigungu' && /[시군]$/.test(home.org)));
/** 공고본에 관계법령 발췌를 함께 싣는 기관(대전 본청 외) — 같은 날 실측: 유성구ㆍ세종ㆍ수원ㆍ옥천. 의회 소관은 제외 */
const RELATED_ORGS = new Set(['대전광역시 유성구', '세종특별자치시', '경기도 수원시', '충청북도 옥천군']);
export const hasRelatedLaws = (org, notice) => !notice?.council && RELATED_ORGS.has(resolveHome(org).org);
const dot =(d) => `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
const long = (d) => `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
/**
 * 「관공서의 공휴일에 관한 규정」(2026. 4. 30. 개정) 제2조·제3조 그대로 — 일요일은 따로 본다
 *   토·일 겹치면 대체: 국경일·부처님 오신 날·노동절·어린이날·기독탄신일 / 일요일 겹치면 대체: 설·추석 연휴
 *   평일에 공휴일끼리 겹치면 대체(겹친 날 하나에 하루), 대체공휴일은 다음 첫 비공휴일이고 토요일이면 그다음으로 / 1월 1일·현충일·선거일은 대체 없음
 *   음력 날짜는 한국천문연구원 월력자료(2026~2028)로 — 표에 없는 해는 음력 공휴일을 몰라 knowsLunar로 알린다. 임시공휴일(제2조제11호)은 넣지 않는다(새 눈 3회 2)
 */
const WITH_SUB = ['03-01', '05-01', '05-05', '07-17', '08-15', '10-03', '10-09', '12-25'];
const NO_SUB = ['01-01', '06-06'];
const LUNAR = {
  2026: { seol: '2026-02-17', chuseok: '2026-09-25', buddha: '2026-05-24', election: ['2026-06-03'] }, // 제9회 전국동시지방선거
  2027: { seol: '2027-02-07', chuseok: '2027-09-15', buddha: '2027-05-13' },
  2028: { seol: '2028-01-27', chuseok: '2028-10-03', buddha: '2028-05-02', election: ['2028-04-12'] }, // 제23대 국회의원선거
};
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shift = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
const dow = (s) => new Date(s + 'T00:00:00').getDay();
const holidayCache = new Map();
export function holidaysOf(year) {
  if (holidayCache.has(year)) return holidayCache.get(year);
  const L = LUNAR[year];
  // 종류: a 토·일 겹치면 대체, b 일요일 겹치면 대체(설·추석), n 대체 없음
  const days = [...WITH_SUB.map((m) => [`${year}-${m}`, 'a']), ...NO_SUB.map((m) => [`${year}-${m}`, 'n']), ...(L ? [[L.buddha, 'a'], ...[L.seol, L.chuseok].flatMap((c) => [-1, 0, 1].map((k) => [shift(c, k), 'b']))] : [])];
  const set = new Set([...days.map(([d]) => d), ...(L?.election ?? [])]);
  const nextFree = (s) => { let x = shift(s, 1); while (set.has(x) || dow(x) === 0 || dow(x) === 6) x = shift(x, 1); return x; };
  const by = new Map();
  for (const [d, k] of days) by.set(d, [...(by.get(d) ?? []), k]);
  for (const d of [...by.keys()].sort()) {
    const ks = by.get(d), w = dow(d);
    const lost = w === 6 ? ks.filter((k) => k === 'a').length : w === 0 ? ks.filter((k) => k !== 'n').length : ks.length - 1;
    for (let i = 0; i < lost; i++) set.add(nextFree(d));
  }
  holidayCache.set(year, set);
  return set;
}
export const isHoliday = (d) => holidaysOf(d.getFullYear()).has(ymd(d));
/** 그해 음력 공휴일 표가 있는지 — 없으면 마감일 안내에 “공휴일인지 확인”을 붙인다 */
export const knowsLunar = (d) => !!LUNAR[d.getFullYear()];
// 기간 말일이 토요일·공휴일이면 그 다음 날 만료(민법 제161조, 「행정기본법」 제6조제2항)
export const nextWeekday = (d) => { const x = new Date(d); while (x.getDay() === 0 || x.getDay() === 6 || isHoliday(x)) x.setDate(x.getDate() + 1); return x; };

/** 공고일 입력 검사 — YYYY-MM-DD이고 실제 있는 날짜만 (화면의 validDate와 같은 꼴). 아니면 null */
export function validNoticeDate(s) {
  const m = String(s ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(`${m[0]}T00:00:00`);
  return d.getFullYear() === +m[1] && d.getMonth() + 1 === +m[2] && d.getDate() === +m[3] ? m[0] : null;
}

/**
 * 의회 소관 자치법규인지 — 이름으로만 가린다(판정 규칙은 건드리지 않고 예고문 명의·절차 안내·일괄개정안 묶기에만 쓴다).
 *   · 기관 이름에 “의회”가 붙은 것: 「대전광역시의회 인사청문회 조례」, 「대전광역시의회사무처 직무대리 규칙」, 「대전광역시 유성구의회 …」,
 *     붙여 쓴 「강원특별자치도의회사무기구 설치 및 직원 정수 조례」
 *   · 기관 이름 바로 다음 낱말이 “의회…”(의회의 일): 「대전광역시 중구 의회보 조례」, 「대전광역시 동구 의회기 및 의원배지 등에 관한 규칙」
 * 근거: 의회 내부 조직·운영 자치법규는 실무상 의원이나 위원회(운영위원회)가 발의하고(지방자치법 제76조) 의장이 예고한다(같은 법 제77조).
 * 기관의 입법예고 조례는 단체장이 하는 예고의 근거라 이런 자치법규에 그대로 쓰기 어렵다.
 * 의회 소관으로 보지 않는 것:
 *   · 특정 의회가 아닌 “구의회·자치구의회·시ㆍ군의회”와 의원 선거구·지역구·의원정수 조례
 *     (「대전광역시 자치구의회 지역구의 명칭ㆍ구역 및 의원정수조례」 — 공직선거법 제26조에 따라 시·도 조례로 정하고 시·도지사가 제출)
 *   · “…협의회·심의회”
 *   · 의정활동비·월정수당 조례 — 의정비심의위원회 결정을 반영한 개정은 단체장 제출이 흔해 councilSubmitCheck로 따로 “제출 주체 확인”
 * (2026. 10. 7. 저장본의 자치법규 이름 가운데 “의회”가 든 1,611개를 모두 맞춰 봄)
 */
const ELECTION = /선거구|지역구|의원\s*정수/;
const GENERIC = /^(?:자치구|시[ㆍ·]?군(?:[ㆍ·]?구)?|구|군|시)의회/; // 특정 의회가 아닌 “자치구의회·시ㆍ군의회”
const PAY = /의정활동비|월정수당|의정비/;
function councilNamed(name = '') {
  const s = String(name).trim();
  if (ELECTION.test(s)) return false;
  const t = s.split(/\s+/);
  let i = 0;
  // 앞의 기관 이름(대전광역시 · 유성구) — 붙여 쓴 “…도의회사무기구”는 “구”로 끝나도 기관 이름이 아님
  while (i < t.length - 1 && /^[가-힣]+(?:시|도|군|구)$/.test(t[i]) && !/의회/.test(t[i])) i++;
  if (i === 0) return /^[가-힣]+(?:시|도|군|구)의회/.test(t[0]); // 대전광역시의회 … · 강원특별자치도의회사무기구 …
  return /^(?:[가-힣]+(?:시|도|군|구))?의회/.test(t[i]) && !GENERIC.test(t[i]); // 대전광역시 유성구의회 … · 대전광역시 중구 의회보 …
}
export function councilOwned(name = '') {
  return councilNamed(name) && !PAY.test(String(name));
}
/** 의회 이름이 붙은 의정활동비·월정수당 조례 — 의회 소관으로 단정하지 않고 “제출 주체 확인”(단체장 일괄개정안에는 그대로 둔다) */
export function councilSubmitCheck(name = '') {
  return councilNamed(name) && PAY.test(String(name));
}
export const COUNCIL_NOTE = '의회 소관 — 의회사무처와 협의(의원·위원회 발의)';
export const SUBMIT_CHECK_NOTE = '제출 주체 확인 — 의정비심의위원회 결정을 반영한 개정은 단체장 제출이 일반적';
/** 의회규칙 — 지방의회가 내부운영에 관하여 정하는 규칙(지방자치법 제52조). 조례안 예고(제77조)·단체장 공포(제32조)와 절차가 다르다 */
export const COUNCIL_RULE_NOTE = '의회규칙 — 의회사무처 확인';
/** 명령줄 [절차] 머리 — COUNCIL_NOTE가 이미 “의회 소관 — ”으로 시작하므로 겹쳐 붙이지 않는다(24차 L18) */
export const councilLabel = (council) => {
  const n = council.ruleNote ?? council.note ?? COUNCIL_NOTE;
  return /^의회 소관/.test(n) ? n : `의회 소관 — ${n}`;
};

/**
 * 의안 앞장(한글 파일)의 제출자 — 기관장 직함(“대전광역시장”). 의회 소관(notice.council)이거나 기관을 모르면 빈칸(○○○장)
 */
export function submitterOf(org, notice = null) {
  if (notice?.council) return '';
  try { const h = resolveHome(org); return h.invalid ? '' : h.head ?? ''; } catch { return ''; }
}

/** “~하려는 것임.” 두세 문장을 한 덩어리로, 앞뒤 공백 정리 */
const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/**
 * @param o {
 *   lawName: 자치법규 제명 (예: 대전광역시 ○○ 조례),
 *   billTitle: 안 제목 (예: 대전광역시 ○○ 조례 일부개정조례안),
 *   mode: 'enact'|'amend', kind: '조례'|'규칙', org,
 *   reason, mainPoints: [..], author: { org, dept, name, phone, fax, email, address },
 *   noticeDate?: 'YYYY-MM-DD', days?: 예고기간(없으면 기관 조례 → 20일, 의회 소관은 회의규칙으로 정하므로 계산하지 않음),
 *   local?: findLocalRules(org) 결과
 * }
 * @returns { numberLine, title, blocks: [{ style: 'text'|'indent'|'center'|'blank', text }], lines(미리보기용), deadline }
 */
export function buildNotice({ lawName, billTitle, mode = 'amend', attachCompare = mode === 'amend', kind = '조례', org = '대전광역시', reason, mainPoints = [], author = {}, noticeDate = null, days, local = null, regulation = false }) {
  const home = resolveHome(org);
  // 그 기관 법제 담당자가 기관 설정에 적은 공고번호 앞부분·기관 주소
  const fixed = orgSetting(home.org);
  const rule = local?.notice;
  // 의회 소관 자치법규는 단체장 명의로 예고하지 않는다 — 의장 명의, 제출처는 의회 사무기구.
  // 조례는 지방자치법 제77조(5일 이상, 방법·절차는 회의규칙), 의회규칙(같은 법 제52조)은 조례안 예고 조항이 없어 의회사무처 확인
  // 도 소속 시·군 의회는 도 이름을 붙이지 않는다(수원시의회, 울릉군의회)
  const councilName = `${home.level === 'sigungu' && /^\S+도\s/.test(home.org) ? home.sigungu : home.org}의회`;
  // 시ㆍ군ㆍ자치구의회는 사무국이나 사무과를 둔다(지방자치법 제102조제2항) — 군의회는 사무과로 적는 곳이 있어(영동군의회) 군은 사무과로 둔다(2026. 12. 23.)
  const council = councilOwned(lawName) ? { name: councilName, office: `${councilName}${home.level === 'sigungu' ? (/군$/.test(home.sigungu ?? '') ? '사무과' : '사무국') : '사무처'}`, note: COUNCIL_NOTE, rule: kind === '규칙' } : null;
  if (council?.rule) council.ruleNote = COUNCIL_RULE_NOTE;
  // 의회 예고기간은 회의규칙으로 정한다 — 일수를 모르면(따로 주지 않으면) 마감일을 계산하지 않는다
  days ??= council ? null : rule?.facts.days ?? 20;
  const verb = mode === 'enact' ? '제정' : '개정';
  const verbStem = mode === 'enact' ? '제정함' : '개정함';
  const head = home.head;
  // 없는 날짜(2026-13-45)는 비워 둔다 — 예고 기간에 NaN이 찍히지 않게 (시연 점검 2026. 11. 21.)
  const start = validNoticeDate(noticeDate) ? new Date(noticeDate.trim() + 'T00:00:00') : null;
  // 날 수는 달력으로 더한다 — 밀리초로 더하면 서머타임이 있는 시간대에서 하루 당겨질 수 있다(24차 K10)
  const end = start && days ? nextWeekday(new Date(start.getFullYear(), start.getMonth(), start.getDate() + days)) : null;
  const year = start ? start.getFullYear() : kstYear(); // 공고일이 없으면 한국 시각의 올해

  // 공고 번호 머리: 도 소속 시·군은 “수원시 공고”, 광역시 자치구는 “유성구 공고”(실제 공고 예: 동구 공고 제2026-1177호)
  const numberLine = `${fixed.noticeHead ?? NUMBER_HEAD[home.org] ?? `${home.level === 'sigungu' ? home.sigungu : home.org} 공고`} 제${year}-     호`;
  const title = `${billTitle.replace(/안$/, '')}안 입법예고`;
  const dept = [author.dept].filter(Boolean).join(' ') || '○○과';
  // 참조: “교육운영과장”, 담당관·실은 그대로(“법무담당관”)
  const ref = /(?:과|팀|센터|단|국|소|원|본부|도서관|박물관|미술관|회관|체육관)$/.test(dept) ? `${dept}장` : dept;
  const phone = author.phone || '000-000-0000';
  // 팩스·전자우편은 여러 시·도 예고문에 공통으로 있다(대전·인천·충북·부산·서울·충남 실제 예고문 비교) — 설정에 없으면 빈칸으로 남긴다
  const fax = author.fax || '000-000-0000', email = author.email || '○○○@○○.go.kr';
  const contact = `전화 ${phone}, 팩스 ${fax}, 전자우편 ${email}`;
  const address = author.address || fixed.officeAddress || OFFICE[home.org] || `(${home.org} 주소)`;
  let basis = rule ? `「${rule.name}」${rule.facts.targetArt ? ' ' + rule.facts.targetArt : ''}` : '「행정절차법」 제41조';
  // 의회 소관이면 문단 수·순서는 그대로 두고(한글 서식 같음) 명의·근거·제출처 글자만 바꾼다
  let signer = head, refTo = ref, place = `${address} ${dept}`, contactLine = contact, askTo = `${dept}(전화 ${phone})`;
  let numberOut = numberLine;
  if (council) {
    basis = council.rule ? `${council.name} 관련 규정` : `「지방자치법」 제77조 및 「${council.name} 회의규칙」`; // 의회규칙 제명이라 낫표(24차 L19)
    signer = `${council.name} 의장`;
    refTo = `${council.office} 담당 부서`;
    place = `${council.office} ○○담당관`; // 연락처 괄호와 겹치지 않게 자리 글은 괄호 없이(38차 2-2)
    contactLine = '전화 000-000-0000, 팩스 000-000-0000, 전자우편 ○○○@○○.go.kr';
    askTo = `${council.office}(전화 000-000-0000)`;
    numberOut = `${council.name} 공고 제${year}-     호`;
  }

  // 머리 번호(“가.”·“1.”)가 붙어 오면 떼고 다시 붙인다 — “가. 가. …”가 되지 않게(전반검토3 페이블 25)
  const points = mainPoints.map(tidy).filter(Boolean).map(unnumber);
  // 대전광역시 본청(의회 소관 제외)은 본청 서식으로 — 아래 공통 틀은 그대로 둔다
  if (isDaejeonHq(home) && !council) {
    const blocks = daejeonBlocks({ lawName, kind, verb, verbStem, basis: rule ? basis : DJ_BASIS, reason: tidy(reason), points, head, ref, dept, phone, fax, email,
      address: author.address || fixed.officeAddress || DJ_ADDRESS, site: fixed.homepage ?? SITE[home.org], org: home.org,
      dateText: start ? long(start) : `${year}년    월    일`, endText: end ? long(end) : `${year}년    월    일` });
    return { format: 'daejeon', numberLine: numberOut, council, submitCheck: councilSubmitCheck(lawName) ? SUBMIT_CHECK_NOTE : null, regulationAttach: false, title, blocks, lines: [numberOut, title, ...blocks.map((b) => b.text)],
      deadline: end ? dot(end) : null, deadlineUnsure: !!end && !knowsLunar(end), start: start ? dot(start) : null, days, verbStem, year, month: start ? start.getMonth() + 1 : null };
  }
  const B = [];
  const t = (text) => B.push({ style: 'text', text });
  const i = (text) => B.push({ style: 'indent', text });
  const c = (text) => B.push({ style: 'center', text });
  const blank = () => B.push({ style: 'blank', text: '' });

  // 대전광역시 중구 서식 — 중구 실제 입법예고문 18건(2026. 8.~11.)의 가장 흔한 꼴. 문단 모양은 공통 틀과 같고 글자만 다르다
  if (isDaejeonJunggu(home)) {
    const jg = junguBlocks({ lawName, billTitle, kind, verb, verbStem, mode, reason: tidy(reason), points, ref, dept, phone, fax, email, council,
      address: author.address || fixed.officeAddress || JG_ADDRESS, site: fixed.homepage ?? JG_SITE,
      dateText: start ? long(start) : `${year}년    월    일`, endText: end ? long(end) : `${year}년    월    일` });
    const jgNumber = fixed.noticeHead ? numberLine : council ? `${council.name} 제${year}-     호` : `${home.org} 공고 제${year}-     호`;
    return { numberLine: jgNumber, council, submitCheck: councilSubmitCheck(lawName) ? SUBMIT_CHECK_NOTE : null, regulationAttach: false, title, blocks: jg, lines: [jgNumber, title, ...jg.map((b) => b.text)],
      deadline: end ? dot(end) : null, deadlineUnsure: !!end && !knowsLunar(end), start: start ? dot(start) : null, days, verbStem };
  }

  t(`  ${lawName}${eulReul(lawName)} ${verbStem}에 있어 그 내용과 취지를 주민에게 미리 알려 이에 대한 의견을 듣고자 ${basis}에 따라 다음과 같이 공고합니다.`);
  blank();
  c(start ? long(start) : `${year}년    월    일`);
  blank();
  c(signer.replace(/\s+/g, '').split('').join(' ')); // “대 전 광 역 시 장”, 의회 소관이면 “대 전 광 역 시 의 회 의 장”
  blank();
  t(`1. ${verb}이유`);
  t(tidy(reason) || '(제·개정 이유)'); // 이유 문단은 “가.” 같은 번호가 없어 내어쓰지 않는다(의안 앞장과 같게)
  blank();
  t('2. 주요내용');
  if (points.length) points.forEach((p, k) => i(`${GA[k] ?? '-'}. ${p}`));
  else i('(주요내용)');
  blank();
  t('3. 의견제출');
  i(`가. 이 ${kind} ${verb}안에 대하여 의견이 있는 기관·단체 또는 개인은 ${end ? long(end) : `${year}년    월    일`}까지 다음 사항을 적은 의견서를 ${signer}(참조: ${refTo})에게 제출하여 주시기 바랍니다.`);
  i('  1) 예고사항에 대한 항목별 의견(찬성 또는 반대 의견과 그 이유)');
  i('  2) 의견제출자의 성명(단체인 경우 단체명과 대표자 성명), 주소, 전화번호');
  i(`나. 의견 제출할 곳: ${place}`);
  i(`   (${contactLine})`);
  i('다. 제출 방법: 서면, 팩스, 전자우편, 직접 방문 등');
  blank();
  t('4. 그 밖의 사항');
  // 부서에는 “에게”가 아니라 “로” — “○○과(전화 …)로 문의”(새 눈 검토 7). 조사는 괄호 앞 부서 이름의 받침으로
  i(`${kind} ${verb}안 전문은 붙임과 같으며, 자세한 사항은 ${askTo}${euroRo(council ? council.office : dept)} 문의하여 주시기 바랍니다.`);
  // 누리집 주소는 확인된 기관만 — 나머지는 설정(homepage)이 없으면 이름만 (38차 2-2)
  // 도 소속 시ㆍ군은 도 이름 없이(“수원시 누리집”)
  const site = council ? council.name : home.level === 'sigungu' && /^\S+도\s/.test(home.org) ? home.sigungu : home.org;
  const url = fixed.homepage ?? (council ? COUNCIL_SITE : SITE)[home.org];
  i(`이 ${kind} ${verb}안은 ${site} 누리집(${url ?? '홈페이지'})에도 게재하였으니 참고하시기 바랍니다.`);
  blank();
  // 붙임: 개정안이면 신·구조문대비표, 규제 신설·강화 가능성이 있으면 규제영향분석서(해당 시)도 — 실제 예고문들의 붙임 구성
  // 공고문은 그대로 공보에 실리므로 조건 괄호를 달지 않는다 — “해당할 때만”은 보고서 안내(noticeSection)에 (38차 2-1)
  const attach = [`${billTitle} 1부`, attachCompare && '신ㆍ구조문대비표 1부', regulation && '규제영향분석서 1부', !council && hasOpinionForm(home) && '의견서 서식 1부'].filter(Boolean);
  if (attach.length === 1) t(`붙임  ${attach[0]}.  끝.`);
  else attach.forEach((a, k) => t(`${k ? '      ' : '붙임  '}${k + 1}. ${a}.${k === attach.length - 1 ? '  끝.' : ''}`));

  const lines = [numberOut, title, ...B.map((b) => b.text)];
  // 의정활동비·월정수당 조례 — 단체장 명의 그대로 두되 제출 주체 확인 표시
  const submitCheck = councilSubmitCheck(lawName) ? SUBMIT_CHECK_NOTE : null;
  return { numberLine: numberOut, council, submitCheck, regulationAttach: !!regulation, title, blocks: B, lines, deadline: end ? dot(end) : null, deadlineUnsure: !!end && !knowsLunar(end), start: start ? dot(start) : null, days, verbStem, year, month: start ? start.getMonth() + 1 : null };
}

/**
 * 대전광역시 중구 공고문 — 실제 18건(구청장 명의 5건, 의회 명의 13건)을 견준 꼴:
 *   앞글(근거: 집행부는 「대전광역시 중구 법제사무 운영 조례」 제5조, 의회는 「대전광역시 중구의회 회의 규칙」 제20조의5 — 둘 다 2026. 12. 9. 현행 확인)
 *   → 날짜 → 대전광역시 중구청장(의회는 의장) → 1. 자치법규명 2. 제정·개정이유 3. 주요내용 4. 의견제출(가~라) 5. 기타 → 붙임(의견서·안)
 *   의견제출은 “가. 의견 나. 성명·주소 다. 제출할 곳 라. 제출방법” 꼴이 18건 가운데 가장 많다
 */
export const isDaejeonJunggu = (home) => !!home && home.level === 'sigungu' && home.org === '대전광역시 중구';
const JG_BASIS = '「대전광역시 중구 법제사무 운영 조례」 제5조';
const JG_COUNCIL_BASIS = '「대전광역시 중구의회 회의 규칙」 제20조의5';
const JG_ADDRESS = '우) 34939 대전광역시 중구 중앙로 100(대흥동)';
const JG_SITE = 'www.djjunggu.go.kr';
function junguBlocks({ lawName, billTitle, kind, verb, verbStem, mode, reason, points, ref, dept, phone, fax, email, council, address, site, dateText, endText }) {
  const B = [];
  const t = (text) => B.push({ style: 'text', text });
  const i = (text) => B.push({ style: 'indent', text });
  const c = (text) => B.push({ style: 'center', text });
  const blank = () => B.push({ style: 'blank', text: '' });
  const signer = council ? '대전광역시 중구의회 의장' : '대전광역시 중구청장';
  const name = `「${lawName}」`;
  t(`  ${name}${eulReul(name)} ${verbStem}에 있어 그 내용과 취지를 주민에게 미리 알려 의견을 듣고자 ${council ? JG_COUNCIL_BASIS : JG_BASIS}에 따라 다음과 같이 ${council ? '입법예고' : '공고'}합니다.`);
  blank();
  c(dateText);
  blank();
  c(signer);
  blank();
  t(`1. 자치법규명: ${billTitle}`);
  t(`2. ${mode === 'enact' ? '제정' : '개정'}이유`);
  t(`  ${reason || `(${verb} 이유)`}`);
  t('3. 주요내용');
  if (points.length) points.forEach((p, k) => i(`${GA[k] ?? '-'}. ${p}`));
  else i('(주요내용)');
  t('4. 의견제출');
  i(`이 ${kind}안에 대하여 의견이 있는 단체 또는 개인은 ${endText}까지 다음의 사항을 기재한 의견서를 작성하여 ${signer}(참조: ${council ? '의회사무국' : ref})에게 제출하여 주시기 바랍니다.`);
  i('가. 입법예고 사항에 대한 의견(찬ㆍ반 여부 및 그 사유)');
  i('나. 성명(단체의 경우에는 단체명과 그 대표자 성명), 주소 및 전화번호');
  i(`다. 의견 제출할 곳: ${address} ${council ? '대전광역시 중구의회 의회사무국' : `중구청 ${dept}`}`);
  i(`   (전화 ${council ? '000-000-0000' : phone}, 팩스 ${council ? '000-000-0000' : fax}, 전자우편 ${council ? '○○○@○○.go.kr' : email})`);
  i(`라. 의견 제출방법: 우편, 전화, 팩스, 전자우편, 홈페이지(${site}), 직접방문 등`);
  t('5. 기타');
  i(`기타 자세한 사항은 대전광역시 중구 ${council ? '의회사무국' : dept} 담당자(전화: ${council ? '000-000-0000' : phone})에게 문의하시기 바랍니다.`);
  blank();
  t('붙임  1. 입법예고사항에 대한 의견서 1부.');
  t(`      2. ${billTitle} 1부.  끝.`);
  // 붙임 1 — 중구 예고문은 모두 의견서 서식을 함께 싣는다(실제 서식의 찬반·의견 표는 줄 글로)
  blank(); blank();
  c('입법예고사항에 대한 의견서');
  blank();
  t(`□ 자치법규명: ${billTitle}`);
  i('○ 성명(단체명):                          (서명 또는 날인)');
  i('○ 주       소:');
  i('○ 전 화 번 호:');
  i('○ 찬성 여부:  찬성 [  ]   반대 [  ]');
  i('○ 의       견:');
  return B;
}

/**
 * 대전광역시 본청 공고문(테두리 상자 안) — 1. 자치법규명 2. 이유 3. 주요내용 4. 의견제출(가~라) 5. 공청회 개최계획 6. 기 타
 *   style은 보고서 미리보기용(공통 틀과 같은 네 가지), dj는 한글 파일의 문단 모양, segs는 굵은 글자(b)·확인 표시(w) 조각
 *   실제 21건 가운데: “5. 공청회 개최계획”을 둔 것 13건(나머지는 “5. 기 타”), 의견제출 방법은 모두 두 줄, 문의는 “로”(바른 조사)
 */
function daejeonBlocks({ lawName, kind, verb, verbStem, basis, reason, points, head, ref, dept, phone, fax, email, address, site, org, dateText, endText }) {
  const B = [];
  const add = (style, dj, text, segs) => B.push({ style, dj, text, ...(segs ? { segs } : {}) });
  const blank = (dj = 'body') => add('blank', dj, '');
  // “1. 자치법규명 : …”처럼 번호·제목만 굵게
  const item = (dj, label, rest = '') => add('text', dj, `   ${label}${rest}`, [{ s: '   ' }, { s: label, b: true }, ...(rest ? [{ s: rest }] : [])]);
  const office = dept.startsWith(org) ? dept : `${org} ${dept}`;
  add('text', 'body', `  ${lawName}${eulReul(lawName)} ${verbStem}에 있어 그 내용과 취지를 주민에게 미리 알려 이에 대한 의견을 듣고자 ${basis}에 따라 다음과 같이 공고합니다.`);
  blank();
  add('center', 'center', dateText);
  blank('center');
  add('center', 'sign', head.replace(/\s+/g, '').split('').join(' '));
  blank('center');
  item('body', '1. 자치법규명', ` : ${lawName}`);
  item('reason', `2. ${verb}하고자 하는 이유`, ` : ${reason || `(${verb} 이유)`}`);
  item('body', '3. 주요내용');
  if (points.length) points.forEach((p, k) => add('indent', 'point', `     ${GA[k] ?? '-'}. ${p}`));
  else add('indent', 'point', '     (주요내용)');
  item('body', '4. 의견제출');
  add('indent', 'point', `     가. 이 ${kind} ${verb}안에 대하여 의견이 있는 단체나 개인은 ${endText}까지 다음 사항을 기재한 의견서를 ${head}(참조 : ${ref})에게 제출하여 주시기 바랍니다.`);
  add('indent', 'body', '     나. 의견제출 사항');
  add('indent', 'body', '       1) 입법예고 사항에 대한 항목별 의견(찬성 및 반대의견과 그 사유)');
  add('indent', 'body', '       2) 의견제출자의 성명(단체인 경우 단체명과 대표자명)․주소․전화번호');
  add('indent', 'body', `     다. 의견 제출할 곳 : ${address}`);
  add('indent', 'contact', `       ${office}(전화 ${phone}, FAX ${fax}, E-Mail ${email})`);
  add('indent', 'body', '     라. 의견제출 방법');
  add('indent', 'body', `        서면, 전화, FAX, ${org} 홈페이지(${site ?? '홈페이지'}), 직접방문 등`);
  // 공청회는 여는 경우에만 「행정절차법」 제38조의 공고사항을 적는다 — 기본값 “해당 없음”은 확인 표시
  B.push({ style: 'text', dj: 'body', text: '   5. 공청회 개최계획 : 해당 없음', segs: [{ s: '   ' }, { s: '5. 공청회 개최계획', b: true }, { s: ' : ' }, { s: '해당 없음', w: true }] });
  item('body', '6. 기 타');
  add('indent', 'etc', `      그 밖의 자세한 사항은 ${office}(전화 ${phone})${euroRo(dept)} 문의하시기 바랍니다.`);
  return B;
}

/**
 * 대전광역시 본청 의안 쪽(공고문 다음 쪽) — 제명 / 의안번호·제출연월일·제출자 / 1. 제안이유 2. 주요내용 3. 참고사항
 *   실제 21건: 조례는 모두 “제안이유”, 규칙은 “개정이유”·“제정이유” / 조례에만 “라. 비용추계서”(규칙은 “라. 기 타”) /
 *   기타는 신ㆍ구조문대비표(개정만)·규제심사·부패영향평가·성별영향평가·자치영향평가·입법예고 차례
 *   담당자가 판단할 값(예산조치·합의·비용추계서·규제심사·평가 일정)은 기본 문구를 넣되 확인 표시(w — 한글 파일에서 노란 바탕 빨간 글자)
 * @param o { mode, kind, reason, mainPoints, laws: [법령명], cost, regulation, compare: 신ㆍ구조문대비표를 붙이는가, submitter, year, month: 공고일의 달(없으면 빈칸) }
 * @returns { blocks: [{ style: 'meta'|'head'|'text'|'point'|'ref'|'sub'|'blank', text, segs? }], lines, checks: [확인할 항목 이름] }
 */
export function daejeonSheet({ mode = 'amend', kind = '조례', reason = '', mainPoints = [], laws = [], cost = false, regulation = false, compare = mode === 'amend', submitter = '대전광역시장', year = kstYear(), month = null } = {}) {
  const B = [], checks = [];
  const add = (style, text, segs) => B.push({ style, text, ...(segs ? { segs } : {}) });
  // 값만 확인 표시: “나. 예산조치 : ” + [별도조치 필요 없음]
  const check = (style, label, value) => { checks.push(label.replace(/^\s*(?:[가-하]\.|\d\))\s*/, '').replace(/\s+/g, '')); add(style, `${label} : ${value}`, [{ s: `${label} : ` }, { s: value, w: true }]); };
  const why = kind === '규칙' ? (mode === 'enact' ? '제정이유' : '개정이유') : '제안이유';
  B.push({ style: 'meta', label: '의안번호', value: '제      호', text: '의안번호  제      호' });
  B.push({ style: 'meta', label: '제출연월일', value: `${year}.    .    .`, text: `제출연월일  ${year}.    .    .` });
  B.push({ style: 'meta', label: '제  출  자', value: submitter || '대전광역시장', text: `제  출  자  ${submitter || '대전광역시장'}` });
  add('blank', '');
  add('head', `1. ${why}`);
  const paras = String(reason ?? '').split(/\n+/).map(tidy).filter(Boolean);
  if (paras.length) paras.forEach((p) => add('text', `  ${p}`)); else add('text', `  (${why})`);
  add('blank', '');
  add('head', '2. 주요내용');
  const points = mainPoints.map(tidy).filter(Boolean).map(unnumber);
  // 한 가지면 번호 없이 한 문단, 여럿이면 가. 나. … (실제 예고문과 같게)
  if (points.length === 1) add('text', `  ${points[0]}`);
  else if (points.length) points.forEach((p, k) => add('point', `${GA[k] ?? '-'}. ${p}`));
  else add('text', '  (주요내용)');
  add('blank', '');
  add('head', '3. 참고사항');
  const names = [...new Set(laws.map(tidy).filter(Boolean))];
  add('ref', `가. 관계법령 : ${names.length ? names.map((n) => `「${n}」`).join(', ') : '해당 없음'}`);
  // 비용 낱말이 보이면 앞장(비용추계서 첨부)과 어긋나지 않게 — 비용이 드는데 ‘별도조치 필요 없음’으로 두지 않는다(전반검토3 페이블 28)
  check('sub', '나. 예산조치', cost ? '비용 수반 — 예산 반영 여부 확인' : '별도조치 필요 없음');
  check('sub', '다. 합    의', '해당기관 없음');
  // 비용추계서 줄은 조례에만 — 비용 낱말이 보이면 첨부 쪽으로 적되 어느 쪽이든 확인
  if (kind !== '규칙') check('sub', '라. 비용추계서', cost ? '첨부(또는 미첨부 사유서)' : '해당 없음');
  add('sub', `${kind === '규칙' ? '라' : '마'}. 기    타`);
  let n = 0;
  const when = `${year}년 ${month ?? '○'}월 중`;
  if (compare) add('sub', `  ${++n}) 신ㆍ구조문대비표 : 별첨`);
  check('sub', `  ${++n}) 규제심사`, regulation ? when : '규제 신설ㆍ강화 등 없음');
  check('sub', `  ${++n}) 부패영향평가`, when);
  check('sub', `  ${++n}) 성별영향평가`, when);
  check('sub', `  ${++n}) 자치영향평가`, when);
  // 공고일을 받았으면 그 달 — 받지 않았으면 빈칸이라 확인 표시
  if (month) add('sub', `  ${++n}) 입법예고 : ${when}`); else check('sub', `  ${++n}) 입법예고`, when);
  return { blocks: B, lines: B.map((b) => b.text), checks };
}

