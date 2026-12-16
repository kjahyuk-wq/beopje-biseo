/**
 * 법제처 「필수 자치법규 마련현황」을 위임 공백 후보에 더하기 (2026. 12. 16.)
 *
 * 우리 위임 공백 엔진(index.js runCheckup)은 우리 자치법규가 인용한 법령만 본다. 그래서
 *   · 우리 조례가 한 번도 인용하지 않은 법령(「지역 개발 및 지원에 관한 법률 시행령」 제47조),
 *   · 시행규칙(「주차장법 시행규칙」 제1조의2)·규칙 위임(「지방공무원 적극행정 운영규정」 제17조의2 “규칙으로 정한다”)
 * 은 처음부터 보지 못한다. 법제처가 지자체마다 낸 이 표(src/law/mandatory.js — 법제처 공식 집계)가 이 PC에 저장돼 있으면,
 * 법제처가 ‘미마련’으로 본 조를 후보로 더하고 우리 조례에 실제로 있는지 다시 본다.
 *   · 우리도 공백으로 잡은 것: 출처만 붙인다
 *   · 우리 조례가 그 조를 인용했거나 우리 검진이 ‘이미 정함’으로 본 것: 지우지 않고 ‘확인할 것’으로(놓침 금지) — 어느 조례를 보고 그렇게 봤는지 적는다
 *   · 그 밖: 의무 공백(근거: 법제처 마련현황)
 * 저장본이 없거나 오래됐으면(31일 넘음 — 우리 판단) 아무것도 하지 않는다. 법제처를 새로 부르지 않는다(받기는 화면·예약 작업이 맡는다).
 * AI는 쓰지 않는다.
 */
import { loadMandatory, missingOf, placeOfHome } from '../law/mandatory.js';
import { kstToday } from '../config.js';

export const MANDATORY_MAX_DAYS = 31;

/** “제18조의5” → { jo: 18, joSub: 5 } (못 읽으면 null) */
export function parseJo(at) {
  const m = String(at ?? '').replace(/\s+/g, '').match(/^제(\d+)조(?:의(\d+))?/);
  return m ? { jo: +m[1], joSub: +(m[2] ?? 0) } : null;
}
/** 위임 공백 이름표(“제47조제8항”, “제5조의5”)의 조 부분 → “제47조” */
export const joOf = (label) => String(label ?? '').replace(/\s+/g, '').match(/^제\d+조(?:의\d+)?/)?.[0] ?? '';

/**
 * 우리 기관(home)의 법제처 미마련 목록 — { day, items: [{ law, at, title, lawEffective, lawPromulgated }] } 또는 null
 * given: runCheckup에 넘긴 값. undefined면 저장본을 읽고, null이면 끔(정답지 채점), 배열이면 그 목록을 그대로(시험용)
 */
export function mandatoryMissing(home, { given, today = kstToday(), maxDays = MANDATORY_MAX_DAYS } = {}) {
  if (given === null) return null;
  if (Array.isArray(given)) return given.length ? { day: today, items: given } : null;
  // node --test 안(NODE_TEST_CONTEXT)에서는 이 PC 저장본을 읽지 않는다 — 가짜 법령으로 짠 시험에 실제 대전 목록이 섞이지 않게
  if (process.env.MANDATORY_GAPS === '0' || process.env.NODE_TEST_CONTEXT || !home?.sidoKey) return null;
  const data = loadMandatory(home.sidoKey, { any: true, today });
  if (!data) return null;
  const age = (Date.parse(today) - Date.parse(data.fetchedDay)) / 864e5;
  if (!(age <= maxDays)) return null;
  const items = missingOf(data, placeOfHome(home));
  return items.length ? { day: data.fetchedDay, items } : null;
}

/** “2026-12-16” → “2026. 12. 16.” */
export const dotDay = (d) => { const m = String(d ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[1]}. ${+m[2]}. ${+m[3]}.` : String(d ?? ''); };
/** 위임 공백 줄에 붙이는 출처 */
export const mandatoryRef = (mand, x) => ({ day: mand.day, law: x.law, at: x.at, ...(x.title ? { title: x.title } : {}), ...(x.lawEffective ? { lawEffective: x.lawEffective } : {}) });
/** 보고서 ‘자세히’에 적는 한 줄 */
export const mandatoryNote = (m) => `법제처 「필수 자치법규 마련현황」(${dotDay(m.day)} 받음)도 이 조를 ‘미마련’으로 봅니다${m.lawEffective ? ` (법령 시행일 ${dotDay(m.lawEffective)})` : ''}.`;

/**
 * 법제처는 미마련인데 우리 쪽에 흔적이 있을 때의 확인 안내
 *   cite: { ordinance, article, effective } 우리 자치법규가 그 조를 인용한 곳 | covered: 우리 검진이 이미 정했다고 본 것 | other: { ordinance } 그 법령을 인용한 조례에 같은 낱말
 */
export function mandatoryAsk({ cite = null, covered = false, other = null, noArticle = false, lawEffective = null } = {}) {
  if (cite) {
    const later = cite.effective && lawEffective && cite.effective >= lawEffective;
    return `법제처는 미마련으로 보지만 「${cite.ordinance}」 ${cite.article}에서 이 조를 인용합니다 — ${later ? '그 조례가 법령 시행 뒤에 고쳐져 법제처 집계가 아직 따라오지 못했을 수 있습니다. 법령이 정하라고 한 내용이 다 들었는지 확인하세요' : '법령이 바뀐 뒤 바뀐 내용까지 조례에 반영했는지 확인하세요'}`;
  }
  if (covered) return '법제처는 미마련으로 보지만 우리 검진은 이 내용이 우리 조례 어딘가에 있다고 보았습니다(낱말이 겹침) — 그 조례가 이 조를 정한 것인지 확인하세요';
  if (other) return `법제처는 미마련으로 봅니다. 이 법령을 인용한 「${other.ordinance}」에 같은 낱말이 있습니다 — 그 조례가 이 조를 정한 것인지 확인하세요`;
  if (noArticle) return '법제처는 미마련으로 보지만 지금 법령에서 이 조를 찾지 못했습니다(조 번호가 바뀌었을 수 있음) — 법령 원문에서 확인하세요';
  return null;
}
