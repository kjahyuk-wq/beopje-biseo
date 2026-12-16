/**
 * 내용을 기관의 장에게 맡기는 문장(“원장이 따로 정한다”, “시장이 정하는 바에 따른다”, “… 사항은 별도로 정한다”) 찾기
 * — 참고 점검(개정안의 새 문구, 제정안·초안). 결재 전 확인과 파일 이름(_검토필요)에는 넣지 않는다. 건강검진에는 쓰지 않는다.
 *
 * 근거: 법제처 「행정규칙 입안ㆍ심사기준」 ‘행정규칙의 종류 선택’(「행정업무 편람」 인용) — 법령에서 “…에 관한 사항은 ○○장관이 정한다.”로
 *   규정하면 행정규칙의 내용을 고려하여 그 형식을 판단해야 하고, 행정기관 내부를 직접적인 적용 대상으로 하면 훈령 또는 예규,
 *   일반인에게 알리는 것이 목적이면 고시 또는 공고의 형식으로 발령해야 한다.
 *   계기: 대전광역시 법제담당관 의견(2026. 12., 인재개발원 강사 규정 “내부심사의 기준과 절차 등에 필요한 사항은 원장이 따로 정한다”)
 *   — 내부결재로 정할 것이면 이 표현을 쓰지 않는다.
 *
 * 짚지 않는 것
 *   정할 규정 형식을 적은 것(“조례로 정한다”, “규칙으로”, “훈령으로 정한다”, “정하여 고시한다”, “학칙으로”, “규정으로 정한다”)
 *   그때그때 지정하는 관형어 꼴(“원장이 정하는 날”, “시장이 정하는 사람”) — 단 “정하는 바에 따른다/따라”는 짚는다
 *   의무 문장(“원장은 … 기준을 미리 정하여 알려야 한다”)
 */
import { eunNeun } from './josa.js';

export const DELEGATE_BASIS = '법제처 「행정규칙 입안ㆍ심사기준」 ‘행정규칙의 종류 선택’(「행정업무 편람」 인용): 법령에서 “…에 관한 사항은 ○○장관이 정한다.”로 규정하는 경우에는 행정규칙의 내용을 고려하여 그 형식을 판단해야 하고, “행정기관 내부를 직접적인 적용 대상으로 하는 경우에는 훈령 또는 예규의 형식으로” 발령해야 한다. 계기: 대전광역시 법제담당관 의견(2026. 12., 인재개발원 강사 규정 “원장이 따로 정한다” — 내부결재로 정할 것이면 이 표현을 쓰지 않음)';

// 맡는 사람 — “원장이”, “시장이”, “기관의 장이”, “위원장이”, “교육감이”, “도지사가”
const WHO = '(?:[가-힣]*장|교육감|[가-힣]*지사)';
// 맡기는 끝말 — 정한다, 정할 수 있다, 정하는 바에 따른다/따라
const END = '정(?:한다|할\\s*수\\s*있다|하는\\s*바에\\s*따(?:른다|라|르)|하(?:며|고)(?!\\s*(?:고시|공고)))';
// ① 장을 주어로: “원장이 (따로) 정한다”
const BY_HEAD = new RegExp(`(${WHO})(?:이|가)\\s*(?:따로\\s*|별도로\\s*)?${END}`, 'g');
// ② 주어 없이: “… 사항은 따로 정한다”, “별도로 정하는 바에 따른다”
const APART = new RegExp(`(?:따로|별도로)\\s*${END}`, 'g');
// 바로 앞에 정할 형식(또는 다른 법령)을 적었으면 짚지 않는다 — “조례로 따로 정한다”, “관계 법령에서 따로 정하는 바에 따른다”
const FORM_BEFORE = /(?:조례|규칙|령|훈령|예규|고시|공고|학칙|규정|세칙|지침|요령|정관|법률|법령|법)\s*(?:으로|로|에서|에)\s*$/;

const compact = (s) => String(s ?? '').replace(/\s+/g, '');
const sentences = (text) => String(text ?? '')
  .replace(/「[^「」]*」/g, (m) => m.replace(/[.]/g, ' ')) // 법령 이름 속 점에서 끊지 않게
  .split(/\n|(?<=[다음함됨임])\.(?=\s|$)/)
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * 글 속 맡기는 문장
 * @returns [{ phrase: '원장이 따로 정한다', who: '원장' | null, sentence }]
 */
export function delegateHeads(text) {
  const out = [];
  for (const s of sentences(text)) {
    const body = s.replace(/「[^「」]*」/g, '법령'); // 법령 이름 속 글자는 본문이 아니다(“「○○법」에서 따로 정한다”는 형식을 적은 것)
    let hit = null;
    for (const m of body.matchAll(BY_HEAD)) {
      // “담당 공무원의 장이” 같은 것도 맡는 사람이다 — 짚는다. 앞에 형식이 바로 붙은 꼴은 이 정규식에 걸리지 않는다
      hit = { phrase: m[0].trim(), who: m[1] }; break;
    }
    if (!hit) for (const m of body.matchAll(APART)) {
      if (FORM_BEFORE.test(body.slice(Math.max(0, m.index - 14), m.index))) continue;
      hit = { phrase: m[0].trim(), who: null }; break;
    }
    if (hit) out.push({ ...hit, sentence: s });
  }
  return out;
}

/** 참고 문구 */
export function delegateNote(hits) {
  const phrases = [...new Set(hits.map((h) => h.phrase.replace(/\s+/g, ' ')))];
  const who = hits.find((h) => h.who)?.who ?? '기관의 장';
  const quoted = phrases.map((p) => `“${p}”`).join(', ');
  return {
    title: `${quoted}처럼 쓰면 그 내용을 훈령이나 예규(주민에게 알리는 내용이면 고시나 공고)로 발령해야 합니다. 내부결재로만 정하려면 이 문장을 빼거나(${who}${eunNeun(who)} 원래 권한으로 정할 수 있습니다) 기준을 조문에 직접 적으세요. 훈령이나 예규를 따로 만들 계획이면 그대로 두어도 됩니다.`,
    detail: `근거: ${DELEGATE_BASIS}`,
  };
}

// 지시 안의 글을 모두 모은다
const strings = (v) => (v == null ? [] : typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : typeof v === 'object' ? Object.values(v).flatMap(strings) : []);

/**
 * 개정안의 새 문구에서 — 조문 지시의 새 글에 맡기는 문장이 새로 들어왔는지.
 * 바꾸기 전 글(find)과 고쳐 쓰는 조의 현행 글에 이미 있던 같은 문장은 빼고 본다.
 * @returns [{ level: 'info', kind: 'delegateHead', article, title, detail }]
 */
export function amendDelegateNotes(st, edits = []) {
  const groups = new Map();
  for (const e of edits) {
    if (!e || ['delete', 'name', 'title'].includes(e.type) || /^(?:annex|form)_/.test(e.type ?? '')) continue;
    const newText = strings([e.text, e.replace]).join('\n');
    const find = compact(e.find);
    let old = find;
    if (e.type === 'rewrite' && e.loc) {
      const a = (st?.articles ?? []).find((x) => x.jo === e.loc.jo && (x.joSub || 0) === (e.loc.joSub || 0));
      old += compact(strings([a?.text, (a?.units ?? []).map((u) => u.text)]).join('\n'));
    }
    const strip = (s) => compact(s).replace(/^(?:[①-⑳]|\d+\.|[가-하]\.)/, '');
    const hits = delegateHeads(newText).filter((h) => !old.includes(strip(h.sentence)) && !(find && find.includes(compact(h.phrase))));
    if (!hits.length) continue;
    const label = String(e.target ?? '').trim();
    const g = groups.get(label) ?? [];
    g.push(...hits);
    groups.set(label, g);
  }
  return [...groups].map(([label, hits]) => ({ level: 'info', kind: 'delegateHead', article: label ? `안 ${label}` : null, ...delegateNote(hits) }));
}

/**
 * 제정안·초안 점검에서 — 조문마다 맡기는 문장
 * @returns [{ article, title, detail }] — checkEnactment가 참고(info)로 넣는다
 */
export function draftDelegateNotes(draft) {
  const out = [];
  for (const a of draft.articles ?? []) {
    if (a.deleted) continue;
    const hits = delegateHeads(a.text);
    if (hits.length) out.push({ article: `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}${a.title ? `(${a.title})` : ''}`, ...delegateNote(hits) });
  }
  return out;
}
