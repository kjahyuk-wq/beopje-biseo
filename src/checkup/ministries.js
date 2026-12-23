/**
 * 옛 중앙부처 이름 찾기 — 건강검진의 ‘용어·충돌’ 묶음에 덧붙인다(2026. 11. 29.)
 *
 * 정부조직 개편으로 없어진 부·처·청 이름(“안전행정부장관”, “중소기업청장”, “여성가족부”)이 자치법규 조문에 남은 곳을 찾는다.
 * 개편 이력은 config/ministries.json — 정부조직법 연혁(법제처)의 부칙 ‘다른 법률의 개정’으로 확인한 것만 담는다.
 *   하나로 이어진 개편(안전행정부 → 행정안전부)  → 틀림(sure). 정비안에서 문구만 바꾼다(fix.js)
 *   나뉜 개편(국민안전처 → 행정안전부·소방청·해양경찰청) → 확인할 것(check). 그 사무를 누가 맡는지는 사람이 본다
 * 거르는 곳
 *   낫표 안(「여성가족부와 그 소속기관 직제」 — 법령 인용 검진 몫), 다른 낱말 안(“과학기술정보통신부”의 “정보통신부”, “환경부서”, “농림부산물”)
 *   옛 이름을 일부러 쓴 문장(“종전의 ○○부”, “○○년 이전”, “구 ○○부”), 번호로 가리킨 옛 부령·고시(“건설교통부령 제344호”)
 *   지난 일(“○○부와 체결한 협약”, “○○부장관상을 받은”), 우리 기관 이름을 앞에 붙인 것, 그 자치법규가 약칭으로 정한 말
 * 부칙은 조문 목록에 들지 않아 보지 않는다(경과조치의 “종전의 ○○부”).
 *
 * 근거 조항으로 좁히기(refineMinistries, 2026. 11. 30.) — ‘확인할 것’인 곳의 같은 문장에 상위법 조항(“법 제25조에 따라”)이 적혀 있으면
 * 인용 검진이 이미 받아 둔 그 법령 본문에서 그 조항의 지금 글귀를 읽는다(새로 조회하지 않는다).
 *   나뉜 개편: 그 조항에 후보 가운데 하나만 나오면 그 이름으로 좁혀 틀림으로(정비안은 그 문장만 바꾸고 근거를 적는다)
 *   그때 한 고시·지정(“○○청장이 고시한”): 그 조항이 지금 이름으로 적고 있으면 틀림으로
 *   다른 법령의 글귀를 따온 자리: 등급은 그대로 두고 그 조항의 지금 글귀를 안내에 보여 준다
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compact, snippet, blankBrackets, isDeletedArticle as isDeleted } from '../bill/text.js';
import { definitions } from '../ordinance/xref.js';
import { finalConsonant, euroRo } from '../ordinance/josa.js';
import { dotDate } from '../law/api.js';
import { sentenceAround, gluedItemCuts } from '../impact/citations.js';

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'config', 'ministries.json');
let cached = null;
/** config/ministries.json — 없거나 깨졌으면 빈 목록(검진은 계속). 긴 이름부터(“보건복지가족부”가 먼저 자리를 차지하게) */
export function loadMinistries(file = FILE) {
  if (cached && file === FILE) return cached;
  let out = [];
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    out = (Array.isArray(j.ministries) ? j.ministries : [])
      .filter((m) => typeof m?.old === 'string' && /^[가-힣]{2,}(?:부|처|청)$/.test(m.old.trim()) && Array.isArray(m.new) && m.new.length && m.new.every((n) => typeof n === 'string' && n.trim()))
      .map((m) => ({ ...m, old: m.old.trim(), new: m.new.map((n) => n.trim()), single: m.single === true && m.new.length === 1 }))
      .sort((a, b) => b.old.length - a.old.length);
  } catch { /* 표가 없어도 검진은 돈다 */ }
  if (file === FILE) cached = out;
  return out;
}

const eunNeun = (w) => (finalConsonant(w) ? '은' : '는');
const kindOf = (name) => name.at(-1); // 부·처·청
// 이름 바로 뒤의 직위·부령 — 부: 장관·차관·령, 처·청: 장·차장(국민안전처·기획예산처처럼 처의 장이 장관인 곳도 있다)
const HEAD = { 부: /^(\s?장관|\s?차관|령)/, 처: /^(\s?장관|\s?차관|장|차장)/, 청: /^(장|차장)/ };
// 이름 뒤에 붙여 쓰는 말 — “환경부 고시”, “행정자치부 소속”
const ATTR = /^\s?(?:고시|훈령|예규|지침|공고|소관|소속|산하|주관)/;
const JOSA = /^(?:으로부터|로부터|에서는|에서의|에서도|에서|에게|에는|에도|으로|와의|과의|이나|은|는|이|가|을|를|의|에|와|과|로|도|만|나|등)(?![가-힣])/;
// 번호로 가리킨 옛 부령·고시 — 그때의 이름이 맞다
const NUMBERED = /^\s?(?:고시|훈령|예규|공고|지침)?\s*제\s*\d[\d\-ㆍ·]*\s*호/;
// 옛 이름을 일부러 쓴 문장 — 경과조치·연혁 설명
const PAST = /종전|이전의|당시|\d{4}\s*년[^.]{0,40}?(?:이전|전에|까지)|폐지/;
// 지난 일 — 그 이름으로 한 일이라 그대로 둔다 / 지금도 효력이 이어지는 일이라 확인으로 낮춘다
//   “○○부와 체결한 협약”, “○○부장관상을 받은”, “○○부장관이 수여한” / “○○부장관이 고시한”, “○○청으로부터 인증을 받은”
const DONE = /^(?:(?:과|와)\s?[^.,;]{0,14}?(?:체결한|체결된|체결하였|맺은)|\s?(?:상|표창장?|포상|상장|훈장)(?:을|\s)[^.,;]{0,10}?(?:받은|수상한)|(?:이|가)\s?[^.,;]{0,10}?(?:수여한|시상한))/;
const ACTED = /^(?:[^.,;]{0,24}?(?:고시한|공고한|지정한|인증한|승인한|인가한|허가한|발급한|발행한|등록한|수립한|선정한|정한\s)|(?:으로부터|로부터|에서)\s?[^.,;]{0,16}?(?:받은|선정된|지정된|마련한))/; // “○○부에서 마련한 ○○시스템” — 그때 만든 일(옛 유형 표본 측정, 11. 30.)

/** 직위 꼬리를 새 이름에 맞춘다 — 청장·처장이 부가 되면 장관(“중소기업청장” → “중소벤처기업부장관”), 나머지는 그대로 */
// 장이 장관인 처(정부조직법) — 직위를 맞출 때 부처럼 다룬다(“기획재정부장관” → “기획예산처장관”)
const MINISTER_CHEO = new Set(['기획예산처', '국민안전처']);
const rankOf = (name) => (MINISTER_CHEO.has(name) ? '부' : kindOf(name));
const headFor = (head, from, to) => {
  if (!head || rankOf(from) === rankOf(to)) return head;
  const sp = /^\s/.test(head) ? ' ' : '';
  const h = head.trim();
  if (rankOf(to) === '부') return sp + (h === '장' ? '장관' : h === '차장' ? '차관' : h);
  return sp + (h === '장관' ? '장' : h === '차관' ? '차장' : h); // 부·처 → 처·청
};
const JOSA_PAIRS = [['이', '가'], ['은', '는'], ['을', '를'], ['과', '와'], ['과의', '와의'], ['이나', '나']];
const josaFor = (j, word) => {
  if (!j) return j;
  const f = finalConsonant(word);
  if (f == null) return j;
  if (j === '으로' || j === '로') return euroRo(word);
  if (j === '으로부터' || j === '로부터') return euroRo(word) + '부터';
  const pair = JOSA_PAIRS.find((p) => p.includes(j));
  return pair ? (f ? pair[0] : pair[1]) : j;
};

/**
 * 글에서 옛 부처 이름이 쓰인 자리
 * @param taken 긴 이름이 먼저 차지한 자리 [[시작, 끝]] — “보건복지가족부” 안의 … 를 다시 세지 않게(앞 글자 검사로도 걸러지지만 겹침 방지)
 * @returns [{ at, name, head(“장관”·“ 장관”·“령”·“장”·''), josa, written(이름+직위), soft(확인으로 낮출 곳), quoted(따온 글귀 안) }]
 */
export function ministryHits(text, m, { prefixes = [], taken = [] } = {}) {
  const raw = String(text ?? '');
  const body = blankBrackets(raw);
  const out = [];
  for (let i = body.indexOf(m.old); i >= 0; i = body.indexOf(m.old, i + 1)) {
    if (taken.some(([s, e]) => i >= s && i < e)) continue;
    const before = body.slice(0, i), after = body.slice(i + m.old.length);
    // 다른 낱말의 일부(“과학기술정보통신부”, “지방통계청”)
    if (/[가-힣A-Za-z0-9]$/.test(before)) continue;
    // 따옴표로 따온 말(““여성가족부장관”을 …로 한다”)과 “구 ○○부”
    if (/[“"‘']$/.test(before) || /(?:^|[\s(])구\s?$/.test(before) || /\(\s*구\s*\)\s?$/.test(before)) continue;
    // 우리 기관 이름을 앞에 붙인 것(“○○시 환경부…”)은 중앙부처가 아니다
    if (prefixes.some((p) => p && compact(before).endsWith(p))) continue;
    const head = after.match(HEAD[kindOf(m.old)])?.[1] ?? '';
    const rest = after.slice(head.length);
    if (head) {
      // “부령”·“청장” 뒤는 끝·조사·비한글만(“환경부령으로”), 장관·차관 뒤는 무엇이 와도(“장관상”, “장관이”)
      if (!/장관$|차관$/.test(head) && /^[가-힣]/.test(rest) && !JOSA.test(rest)) continue;
    } else if (m.strict) {
      if (!ATTR.test(rest)) continue;
    } else if (/^[가-힣]/.test(rest) && !JOSA.test(rest) && !ATTR.test(rest)) continue; // “환경부서”, “환경부담금”
    if (NUMBERED.test(rest)) continue;
    const s = raw.lastIndexOf('.', i - 1) + 1, e = (raw.indexOf('.', i) + 1) || raw.length;
    if (PAST.test(raw.slice(s, e))) continue;
    if (DONE.test(rest)) continue;
    const josa = head ? '' : rest.match(JOSA)?.[0] ?? '';
    // 다른 법령의 글귀를 따옴표로 따온 자리(“영 제29조제1항 중 “… 기획재정부장관과 협의하여”는 …로 본다”) — 그 법령의 지금 글귀와 맞춰야 해서 확인으로
    const sent = raw.slice(s, i);
    const quoted = (sent.match(/“/g) ?? []).length > (sent.match(/”/g) ?? []).length
      || (sent.match(/"/g) ?? []).length % 2 === 1 || (sent.match(/″/g) ?? []).length % 2 === 1; // ″…″(분·초 기호)를 따옴표로 쓴 조례도 있다 (충북 지방공무원 여비조례 제5조)
    out.push({ at: i, name: m.old, head, josa, written: m.old + head, soft: quoted || ACTED.test(rest), quoted });
  }
  return out;
}

/** 안내 문장 — basis: 근거 조항으로 좁힌 결과({ law, where, quote, name }), quoted: 따온 글귀 안이라 등급은 그대로 둔 곳 */
function reasonOf(m, { count = 1, sure = false, basis = null, quoted = false } = {}) {
  const to = m.new[0];
  const many = count > 1 ? ` (이 조에 ${count}곳)` : '';
  const when = dotDate(m.date);
  const note = m.note ? ` (${m.note})` : '';
  const by = basis ? `「${basis.law}」 ${basis.where} 현행 “${basis.quote}”` : '';
  if (m.single) {
    const tail = basis
      ? (quoted ? `다른 법령의 글귀를 따온 자리입니다 — 근거 조항의 지금 글귀는 ${by}이니 따온 글귀를 이것과 맞추세요` : `그때 한 고시·지정을 가리킨 문장이지만 근거 조항도 지금 이름으로 적고 있습니다(${by}) — 다음에 고칠 때 지금 이름으로 바꾸세요`)
      : sure ? '다음에 고칠 때 지금 이름으로 바꾸세요' : '그때 한 고시·지정을 가리켰거나 다른 법령의 글귀를 따온 문장일 수 있으니 원문을 보고 지금 이름으로 바꿀지 정하세요';
    return `“${m.old}”${eunNeun(m.old)} ${when} 정부조직 개편으로 없어진 이름이고 지금은 “${to}”입니다${many} — ${m.basis ?? '정부조직법 연혁'}. ${tail}${note}`;
  }
  const tail = basis
    ? `근거 조항 기준 “${basis.name}”입니다 — ${by}. ${quoted ? '다른 법령의 글귀를 따온 자리이니 따온 글귀를 이것과 맞추세요' : '다음에 고칠 때 이 이름으로 바꾸세요'}`
    : '이 조문의 사무를 지금 어느 기관이 맡는지 확인해 그 이름으로 바꾸세요';
  return `“${m.old}”${eunNeun(m.old)} ${when} 정부조직 개편으로 없어졌고 사무가 ${m.new.map((n) => `“${n}”`).join('·')}${m.new.length > 1 ? euroRo(m.new.at(-1)) + ' 나뉘었습니다' : euroRo(to) + ' 갔습니다'}${many} — ${m.basis ?? '정부조직법 연혁'}. ${tail}${note}`;
}

/**
 * 법령 글에서 부처 이름이 낱말로 쓰인 자리(없으면 -1) — 낫표 안·다른 낱말 안은 세지 않는다
 * @param head 조례에 적힌 직위(“장관”·“령”) — 같은 직위로 적힌 자리가 있으면 그 자리를 먼저(보여 줄 글귀가 조례 문장과 맞게)
 */
function nameAt(text, name, head = '') {
  const body = blankBrackets(String(text ?? ''));
  let first = -1;
  for (let i = body.indexOf(name); i >= 0; i = body.indexOf(name, i + 1)) {
    if (/[가-힣]$/.test(body.slice(0, i))) continue;
    const after = body.slice(i + name.length, i + name.length + 8);
    if (!(HEAD[kindOf(name)].test(after) || !/^[가-힣]/.test(after) || JOSA.test(after))) continue;
    if (!head || after.replace(/^\s/, '').startsWith(head)) return i;
    if (first < 0) first = i;
  }
  return first;
}
const around = (text, at, len, pad = 26) => {
  const s = String(text);
  const a = Math.max(0, at - pad), b = Math.min(s.length, at + len + pad);
  return ((a > 0 ? '…' : '') + s.slice(a, b) + (b < s.length ? '…' : '')).replace(/\s+/g, ' ').trim();
};
const locLabel = (l, hang) => `제${l.jo}조${l.joSub ? '의' + l.joSub : ''}${hang ? `제${l.hang}항` : ''}`;

/**
 * 인용한 조항의 지금 글귀에서 부처 이름 읽기 — 항까지 적었으면 그 항부터, 거기 없으면 그 조 전체
 * 그 글에 옛 이름이 아직 있거나 후보가 둘 이상 나오면 근거로 쓰지 않는다
 * @returns { name, law, where, quote } | null
 */
function basisIn(m, law, loc, head = '') {
  const st = law?.structure?.[`${loc.jo}-${loc.joSub || 0}`];
  if (!st || st.deleted || st.moved) return null;
  const art = law.articles?.find((a) => a.jo === loc.jo && (a.joSub || 0) === (loc.joSub || 0))?.text;
  for (const [text, hang] of [[loc.hang ? st.texts?.[`${loc.hang}-`] : null, true], [art, false]]) {
    if (!text) continue;
    if (nameAt(text, m.old) >= 0) return null;
    const found = m.new.map((n) => [n, nameAt(text, n, headFor(head, m.old, n).trim())]).filter(([, at]) => at >= 0);
    if (found.length > 1) return null;
    if (found.length === 1) {
      const [name, at] = found[0];
      const tail = text.slice(at + name.length).match(HEAD[kindOf(name)])?.[0] ?? '';
      return { name, law: law.name, where: locLabel(loc, hang), quote: around(text, at, name.length + tail.length) };
    }
  }
  return null;
}

/**
 * 근거 조항으로 좁히기 — 검진이 인용을 현행 법령과 맞댄 뒤에 부른다. 새로 조회하지 않고 받아 둔 법령 본문만 읽는다
 * @param groups termsCollector().groups() 결과(이 안의 항목을 고쳐 쓴다)
 * @param cites  [{ ord: { mst }, c: citedLaws 한 건 }] — 자치법규에서 모은 인용
 * @param laws   Map(인용 이름 → { law, renamedFrom, wholeRevision } | …) — 인용 검진이 찾아 둔 현행 법령
 * @returns 좁힌 곳 수
 */
export function refineMinistries(groups, cites, laws) {
  const byArt = new Map(); // mst|조 → 인용들
  for (const x of cites ?? []) {
    const k = `${x.ord.mst}|${x.c.article.label}`;
    byArt.set(k, [...(byArt.get(k) ?? []), x.c]);
  }
  let n = 0;
  for (const g of groups ?? []) {
    let changed = false;
    for (const it of g.items ?? []) {
      if (it.kind !== 'ministry' || it.verdict !== 'check' || !it.hits?.length || !it.entry) continue;
      const m = it.entry;
      const here = byArt.get(`${g.ordinance.mst}|${it.where}`) ?? [];
      // 하나로 이어진 개편은 낮춘 자리(고시한·따온 글귀)만, 나뉜 개편은 모든 자리에 근거가 있어야 한다
      const need = it.hits.filter((h) => !m.single || h.soft);
      const found = need.map((h) => {
        const picks = [];
        for (const c of here) {
          if (c.context !== h.sentence || c.pastVersion) continue;
          const r = laws?.get(c.name);
          if (!r?.law || (r.renamedFrom && r.wholeRevision)) continue; // 전부개정으로 조 번호가 바뀌었을 수 있으면 읽지 않는다
          for (const loc of c.locs ?? []) {
            if (!loc.jo || loc.annex || loc.inRange) continue;
            const b = basisIn(m, r.law, loc, h.head);
            if (b) picks.push(b);
          }
        }
        return new Set(picks.map((p) => p.name)).size === 1 ? picks[0] : null;
      });
      if (!need.length || found.some((b) => !b) || new Set(found.map((b) => b.name)).size !== 1) continue;
      const b = found[0], quoted = need.some((h) => h.quoted);
      it.basis = { law: b.law, where: b.where, quote: b.quote, sentences: [...new Set(need.map((h) => h.sentence))] };
      it.reason = reasonOf(m, { count: it.hits.length, basis: b, quoted });
      it.target = b.name + headFor(it.hits[0].head, m.old, b.name).trim();
      // 따온 글귀는 이름만 바꾸면 그 법령의 지금 글귀와 어긋날 수 있어 등급을 그대로 둔다
      if (!quoted) {
        it.verdict = 'sure';
        if (!m.single) it.ministry = { ...it.ministry, new: [b.name], single: true, narrowed: true, among: m.new };
      }
      n++; changed = true;
    }
    if (changed) g.items.sort((a, b) => (a.verdict === 'sure' ? 0 : 1) - (b.verdict === 'sure' ? 0 : 1));
  }
  return n;
}

/**
 * 자치법규 한 건에서 옛 중앙부처 이름
 * @returns [{ kind: 'ministry', where, title, text, cite, target, verdict: 'sure'|'check', reason, ministry: { old, new, single } }]
 */
export function ministryRefsOf(ord, list = loadMinistries(), prefixes = []) {
  if (!list?.length) return [];
  const defined = new Set((ord.articles ?? []).flatMap((a) => definitions(a.text ?? '').map((d) => compact(d.term))));
  const names = list.filter((m) => !defined.has(m.old));
  const out = [];
  for (const a of ord.articles ?? []) {
    if (!a.text || isDeleted(a)) continue;
    const taken = [];
    for (const m of names) {
      if (!a.text.includes(m.old)) continue;
      const hits = ministryHits(a.text, m, { prefixes, taken });
      if (!hits.length) continue;
      hits.forEach((h) => taken.push([h.at, h.at + m.old.length]));
      const first = hits[0];
      const sure = m.single && !hits.some((h) => h.soft);
      const to = m.new[0];
      const reason = reasonOf(m, { count: hits.length, sure });
      const cuts = gluedItemCuts(a.text);
      const item = {
        kind: 'ministry', where: a.label, title: a.title || '', text: snippet(a.text, first.at),
        cite: first.written.replace(/\s/g, ''), target: m.single ? to + headFor(first.head, m.old, to).trim() : m.new.join(' 또는 '),
        verdict: sure ? 'sure' : 'check', reason,
        ministry: { old: m.old, new: m.new, single: m.single, ...(m.note ? { note: m.note } : {}) },
      };
      // 근거 조항으로 좁힐 때 쓰는 자리 정보 — 결과 파일에는 담기지 않는다(열거하지 않는 속성)
      Object.defineProperty(item, 'hits', { enumerable: false, value: hits.map((h) => ({ head: h.head, soft: h.soft, quoted: h.quoted, sentence: sentenceAround(a.text, h.at, h.at + h.written.length, cuts) })) });
      Object.defineProperty(item, 'entry', { enumerable: false, value: m });
      out.push(item);
    }
  }
  return out;
}

/**
 * 정비안용 — 한 항·호의 글에서 옛 이름을 지금 이름으로 바꾸는 수정 지시
 * 글자 그대로 바꿔도 되는 곳만 낸다: 그 글에 든 옛 이름이 모두 걸러지지 않은 자리이고(낫표 안·다른 낱말 안·옛 부령 번호가 섞이면 사람 몫),
 * 직위·조사가 달라지면 그것까지 함께 바꾼다(“중소기업청장은” → “중소벤처기업부장관은”, “통계청이” → “국가데이터처가”).
 * @param acted 근거 조항으로 확인한 문장 — “○○청장이 고시한”처럼 낮췄던 자리도 바꾼다(따온 글귀 안은 여전히 사람 몫)
 * @returns [{ find, replace }] | null(이 글은 자동으로 못 고침) — 없으면 []
 */
export function ministryEdits(text, m, { prefixes = [], acted = false } = {}) {
  const raw = String(text ?? '');
  if (!m?.single || !raw.includes(m.old)) return [];
  const hits = ministryHits(raw, m, { prefixes });
  let all = 0;
  for (let i = raw.indexOf(m.old); i >= 0; i = raw.indexOf(m.old, i + 1)) all++;
  if (!hits.length) return [];
  if (hits.length !== all || hits.some((h) => (acted ? h.quoted : h.soft))) return null;
  const to = m.new[0];
  const pairs = new Map();
  for (const h of hits) {
    const nh = headFor(h.head, m.old, to), nj = josaFor(h.josa, to);
    // 바뀌는 데까지만 적는다 — 직위도 조사도 그대로면 이름만
    const [find, replace] = nh !== h.head ? [m.old + h.head, to + nh] : nj !== h.josa ? [m.old + h.josa, to + nj] : [m.old, to];
    pairs.set(find, replace);
  }
  // 이름만 바꾸는 지시가 직위·조사까지 바꾼 자리를 다시 건드리지 않게 긴 것부터.
  // 새 이름이 옛 이름을 품으면(“환경부” ⊂ “기후에너지환경부”) 지시는 하나뿐이어야 한다 — 둘이면 두 번 바뀐다
  const edits = [...pairs].map(([find, replace]) => ({ find, replace })).sort((a, b) => b.find.length - a.find.length);
  if (edits.length > 1 && to.includes(m.old)) return null;
  // 짧은 지시(“통계청”)가 긴 지시의 대상(“통계청이”)까지 바꾸는 것은 긴 것을 먼저 하면 생기지 않는다. 다만 긴 지시가 다른 자리의 앞머리와 겹치면(“통계청이” ⊂ “통계청이사”) 사람 몫
  for (const e of edits) {
    let n = 0;
    for (let i = raw.indexOf(e.find); i >= 0; i = raw.indexOf(e.find, i + 1)) n++;
    const mine = hits.filter((h) => (m.old + h.head + (h.head ? '' : h.josa)).startsWith(e.find)).length;
    if (n !== mine) return null;
  }
  return edits;
}
