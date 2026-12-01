/**
 * 나뉜 법(분법, config/split-laws.json)에서 조례가 인용한 내용이 어느 새 법령으로 갔는지 고른다.
 *
 * 법제처 연혁은 옛 법을 이름을 이어받은 법 하나로만 잇는다. 그 이름만 “바꿀 이름”으로 내면
 * 내용이 다른 법으로 옮겨 간 인용(「부동산 가격공시 및 감정평가에 관한 법률」의 감정평가 → 「감정평가 및 감정평가사에 관한 법률」)에
 * 틀린 이름을 권하게 된다(2026. 12. 1. 다른 지역 표본 SH04·SH08·JH09).
 *
 *   ① 이름 — 조례 문장(낫표 안 이름은 뺌)의 낱말이 한 후보의 이름에만 있는 낱말과 같으면 그 법령
 *            (“감정평가 절차와 방법” → 「감정평가 및 감정평가사에 관한 법률」, “공무원 임용을 위한 시험” → 「지방공무원 임용령」)
 *   ② 조문 — 조례 문장의 핵심 낱말이 가장 많이 함께 나오는 조문(항·호 한 줄)을 후보마다 찾아 견준다.
 *            한 후보의 조문이 다른 후보를 「B」 제N조에 따른 …”으로 끌어와 쓴 대목은 B의 내용으로 센다
 *            (「민간임대주택에 관한 특별법」 제21조의2: “「공공주택 특별법」 제50조의3제1항에 따른 공공건설임대주택의 분양전환가격 산정기준”)
 *   옛 법 조문(저장본에 지난 판이 있을 때)의 제목·글도 낱말로 보탠다.
 * 하나로 뚜렷하지 않으면 고르지 않는다 — 후보를 모두 보이고 사람이 고르게 한다(놓치지 않기).
 * 판정(고쳐야 함 등급)은 바꾸지 않는다. 안내할 이름만 정한다.
 */
import { compact } from '../bill/text.js';
import { euroRo } from '../ordinance/josa.js';

// 어느 법에나 나오는 말 — 조문을 가리는 데 쓰지 않는다
const STOP = new Set(['따라', '따른', '따른다', '따르', '정하', '정하는', '정한', '정한다', '관한', '관하여', '대하여', '대한', '관련', '관련규정', '관계', '법령', '법률',
  '시행령', '시행규칙', '규정', '사항', '경우', '해당', '위하여', '위한', '그밖', '밖의', '각종', '필요', '필요한', '다음', '각호', '같은', '이하', '이상', '이내', '적용',
  '포함', '말한다', '한다', '하여야', '있다', '없다', '그러', '다만', '또는', '이나', '바에', '정하는바', '조례', '규칙', '시장', '도지사', '군수', '구청장', '시ㆍ도지사']);
const JOSA = /(?:으로서|으로써|에서는|에서의|에게는|으로는|에서|에게|으로|이란|이라|이나|라는|하는|하여|하고|하며|한다|되는|된|의|에|을|를|은|는|이|가|과|와|로|등|및|도|만)$/;
const SUFFIX = /(?:시행령|시행규칙|특별법|기본법|법률|규정|규칙|법|령)$/;

/**
 * 글 → 핵심 낱말. 낱말마다 [적힌 꼴, 조사를 뗀 꼴 …] — 조사처럼 보이는 끝 글자가 낱말의 일부일 수 있어(“감정평가”의 “가”) 둘 다 둔다.
 * 낫표 안 이름·조항 번호는 뺀다
 */
export function keywordsOf(text) {
  const t = String(text ?? '')
    .replace(/「[^」]*」/g, ' ')
    .replace(/제\s*\d+\s*조(?:\s*의\s*\d+)?(?:\s*제\s*\d+\s*항)?(?:\s*제\s*\d+\s*호)?/g, ' ')
    .replace(/[①-⑳]/g, ' ');
  const out = new Map();
  for (const raw of t.split(/[^가-힣ㆍ]+/)) {
    const forms = [raw.replace(/^ㆍ+|ㆍ+$/g, '')];
    for (let i = 0; i < 2 && JOSA.test(forms.at(-1)) && forms.at(-1).length > 2; i++) forms.push(forms.at(-1).replace(JOSA, ''));
    if (forms.some((w) => STOP.has(w))) continue;
    const ok = forms.filter((w) => w.length >= 2);
    if (ok.length && !out.has(ok.at(-1))) out.set(ok.at(-1), ok);
  }
  return [...out.values()];
}

/** 법령 이름 → 이름 낱말 (“지방공무원 임용령” → [지방공무원, 임용]) */
export function nameWordsOf(name) {
  return String(name ?? '').split(/[\sㆍ·,]+|및/).map((w) => w.replace(/(?:에관한|에|의|등)$/, '').replace(SUFFIX, '').replace(/(?:에관한|에|의|등)$/, ''))
    .filter((w) => w.length >= 2 && !STOP.has(w));
}

const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const flexName = (n) => new RegExp(`「${[...compact(n)].map((c) => (/[ㆍ·]/.test(c) ? '[ㆍ·]' : escRe(c))).join('\\s*')}」`, 'g');

/**
 * 조문 한 줄을 후보별 몫으로 나눈다 — 다른 후보를 낫표로 끌어온 대목(그 이름부터 다음 쉼표·마침표까지)은 그 후보 몫
 * @returns Map(후보 이름 → 글)
 */
export function shareLine(line, own, names) {
  const parts = new Map([[own, '']]);
  let rest = String(line);
  for (const n of names) {
    if (n === own) continue;
    rest = rest.replace(new RegExp(flexName(n).source + '[^,.]*', 'g'), (seg) => { parts.set(n, (parts.get(n) ?? '') + ' ' + seg.replace(/「[^」]*」/, ' ')); return ' '; });
  }
  parts.set(own, rest);
  return parts;
}

const linesOf = (law) => (law.articles ?? []).flatMap((a) => String(a.text ?? '').split('\n').map((l) => `${a.title ?? ''} ${l}`));

/**
 * @param sentence 조례 문장  @param extra 옛 법 조문 글(저장본에 있을 때 — 없으면 '')
 * @param laws [{ name, articles: [{ title, text }] }] — 본문을 못 읽은 후보는 articles 없이(이름으로만 본다)
 * @returns { pick: 이름 | null, by: 'name' | 'body' | null, candidates: [이름 — 맞는 쪽부터], scores: { 이름: 점수 }, words: 쓴 낱말 }
 */
export function pickSplitLaw({ sentence, extra = '', laws }) {
  const names = laws.map((l) => l.name);
  const groups = [...new Map([...keywordsOf(sentence), ...keywordsOf(extra)].map((g) => [g.at(-1), g])).values()];
  const words = groups.map((g) => g.at(-1));
  const own = new Set(keywordsOf(sentence).flat());
  const none = { pick: null, by: null, candidates: names, scores: {}, words };
  if (names.length < 2) return names.length ? { ...none, pick: names[0], by: 'only' } : none;

  // ① 이름: 한 후보 이름에만 있는 낱말이 조례 문장에 그대로 있으면
  const nw = new Map(names.map((n) => [n, nameWordsOf(n)]));
  const common = (w) => names.every((n) => nw.get(n).includes(w));
  const byName = names.filter((n) => nw.get(n).some((w) => !common(w) && own.has(w)));
  if (byName.length === 1) return { pick: byName[0], by: 'name', candidates: [byName[0], ...names.filter((n) => n !== byName[0])], scores: {}, words };

  // ② 조문: 후보마다 낱말이 가장 많이 함께 나오는 한 줄
  const best = new Map(names.map((n) => [n, 0]));
  const hits = (t) => { const c = compact(t); return groups.filter((g) => g.some((w) => c.includes(w))).length; };
  for (const law of laws) {
    for (const line of linesOf(law)) {
      for (const [n, t] of shareLine(line, law.name, names)) if (t.trim()) best.set(n, Math.max(best.get(n), hits(t)));
    }
  }
  const order = [...names].sort((a, b) => best.get(b) - best.get(a));
  const scores = Object.fromEntries(order.map((n) => [n, best.get(n)]));
  const [a, b] = order;
  // 셋 이상 맞고, 둘째보다 둘 이상 앞서야 하나로 본다
  if (best.get(a) >= 3 && best.get(a) - best.get(b) >= 2) return { pick: a, by: 'body', candidates: order, scores, words };
  return { ...none, candidates: order, scores };
}

/** 후보 이름 나열 — 「A」 또는 「B」, 셋 이상이면 「A」, 「B」 또는 「C」 */
export function orNames(names) {
  const q = names.map((n) => `「${n}」`);
  return q.length <= 1 ? q.join('') : `${q.slice(0, -1).join(', ')} 또는 ${q.at(-1)}`;
}
/** 「A」 또는 「B」로 — 끝 이름 받침에 맞춘 조사까지 */
export const orNamesRo = (names) => `${orNames(names)}${names.length ? euroRo(names.at(-1)) : ''}`;
