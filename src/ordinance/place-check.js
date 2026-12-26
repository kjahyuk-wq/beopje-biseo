/**
 * 요청과 다르게 잡은 곳 (2026. 12. 15.)
 * 담당자가 “제10조제9호에 넣어 줘”처럼 자리를 말했는데 수정 지시가 다른 자리(가지번호 신설 등)를 고친 경우를 찾아
 * 결과 화면에 따로 보인다. 판단은 코드로만 하고(AI 호출 없음), 까닭은 AI가 지시마다 적은 why를 그대로 쓴다.
 * 놓침 금지: 확실하지 않으면 빼지 않고 ‘확인할 것’으로 둔다.
 */

import { hangInsertsToRewrite } from './edits.js';
import { eulReul, iGa } from './josa.js';

// 가지번호 “의2” 뒤에 단위 말이 붙으면(“제6조의 1주일”) 가지번호가 아니다(전반검토3 페이블 19)
const LOC = /제\s*(\d+)\s*조(?:\s*의\s*(\d+)(?![\d.]|(?:주일|주|개월|월|일|년|명|회|시간|분|번|차|개|건|원|퍼센트|%)))?(?:\s*제\s*(\d+)\s*항)?(?:\s*제\s*(\d+)\s*호(?:\s*의(\d+))?)?/g;
const sq = (s) => String(s ?? '').replace(/\s+/g, '');
const LOC1 = String.raw`제\s*\d+\s*조(?:\s*의\s*\d+)?(?:\s*제\s*\d+\s*항)?(?:\s*제\s*\d+\s*호(?:\s*의\d+)?)?`;
const LAW_LOC = new RegExp(String.raw`(?:「(?!\s*(?:[가-힣]{2,}(?:시|도|군|구)|[동서남북중]구)\s)[^」]*(?:법|법률|령|규정)」|(?<![가-힣])(?:(?:상위|같은|동)\s*)?(?:법|영|시행령)|[가-힣]*(?:(?<!방)법|법률)(?:\s*시행(?:령|규칙))?)\s*${LOC1}(?:\s*(?:및|ㆍ|·)\s*${LOC1})*`, 'g');
/** “및 제7조의 위원회를 …”처럼 이어진 자리 목록이 인용(“에 따라”)이나 범위로 끝나지 않는 것 */
const LISTED = new RegExp(String.raw`^(?:\s*(?:및|ㆍ|·)\s*${LOC1})+(?!\s*(?:\d|에\s*따[라른]|부터|까지|및|ㆍ|·|제\s*\d))`);

/** 글에서 조·항·호 자리 → [{ text, jo, joSub, hang, ho, hoSub, key }] (같은 자리는 한 번) */
export function mentionedPlaces(text, { request = false } = {}) {
  const out = new Map();
  let t = String(text ?? '');
  // 상위법 조문(“「지방자치법」 제28조가 개정되어”, “법 제12조제3항이 바뀌었으니”)은 우리 조례의 자리가 아니다(2026. 12. 23.)
  if (request) t = t.replace(LAW_LOC, (m) => ' '.repeat(m.length));
  for (const m of t.matchAll(LOC)) {
    // 요청 글에서는 ‘고칠 자리’만 — 따옴표 안 글자, 서식·별표 안 글자, “제9조에 따라”처럼 인용한 조는 자리가 아니다
    if (request) {
      const before = t.slice(0, m.index), after = t.slice(m.index + m[0].length);
      const open = (before.match(/[“‘]/g) ?? []).length - (before.match(/[”’]/g) ?? []).length;
      if (open > 0 || (before.match(/"/g) ?? []).length % 2) continue;
      if (/(?:별지|별표|서식)[^,.\n]{0,12}$/.test(before)) continue;
      // “제9조 및 제11조에 따라”는 인용이고 “제3조 및 제7조의 위원회를 바꿔 줘”는 두 곳 다 고칠 자리다
      if (/^\s*(?:에\s*따[라른]|부터|까지)/.test(after)) continue;
      if (/^\s*(?:및|ㆍ|·)/.test(after) && !LISTED.test(after)) continue;
    }
    const [, jo, joSub, hang, ho, hoSub] = m;
    const key = `제${jo}조${joSub ? `의${joSub}` : ''}${hang ? `제${hang}항` : ''}${ho ? `제${ho}호${hoSub ? `의${hoSub}` : ''}` : ''}`;
    if (!out.has(key)) out.set(key, { text: key, jo: +jo, joSub: joSub ? +joSub : 0, hang: hang ? +hang : 0, ho: ho ? +ho : 0, hoSub: hoSub ? +hoSub : 0, key });
  }
  return [...out.values()];
}

const placeOf = (target) => mentionedPlaces(target)[0] ?? null;
const sameJo = (a, b) => a.jo === b.jo && a.joSub === b.joSub;
/** b가 a 자리이거나 a 아래(항·호) */
const within = (a, b) => sameJo(a, b) && (!a.hang || a.hang === b.hang) && (!a.ho || (a.ho === b.ho && a.hoSub === b.hoSub));
const ARTICLE = new Set(['replace', 'rewrite', 'insert', 'delete', 'title']);

/** 가지번호로 새로 둔 자리인가(제9호의2, 제10조의2) — 요청한 자리 a 바로 뒤 */
const branchOf = (a, b) => (a.ho && b.ho === a.ho && b.hoSub > a.hoSub && sameJo(a, b) && a.hang === b.hang)
  || (!a.hang && !a.ho && b.jo === a.jo && b.joSub > a.joSub && !b.hang && !b.ho);

/**
 * @param intent 이번 요청 글
 * @param edits  검증을 통과한 수정 지시(type, target, why)
 * @returns [{ asked, made: [자리], kind: 'branch'|'elsewhere'|'untouched', why, rule }]
 *   rule: 근거 표의 열쇠(config/drafting-basis.json) — 없으면 화면이 ‘우리 판단’으로 적는다
 */
export function placeDeviations(intent, edits = []) {
  const asked = mentionedPlaces(intent, { request: true });
  if (!asked.length) return [];
  const arts = edits.filter((e) => ARTICLE.has(e.type)).map((e) => ({ e, p: placeOf(e.target) })).filter((x) => x.p);
  const out = [];
  for (const a of asked) {
    const here = arts.filter((x) => within(a, x.p));
    const branch = arts.filter((x) => x.e.type === 'insert' && branchOf(a, x.p));
    if (branch.length) {
      out.push({ asked: a.key, made: [...here, ...branch].map((x) => sq(x.e.target)), kind: 'branch', why: branch[0].e.why ?? '', rule: a.ho ? 'branch-item' : 'branch-article' });
      continue;
    }
    if (here.length) continue; // 요청한 자리를 고쳤다
    const near = arts.filter((x) => sameJo(a, x.p));
    if (near.length) out.push({ asked: a.key, made: near.map((x) => sq(x.e.target)), kind: 'elsewhere', why: near[0].e.why ?? '', rule: null });
    else out.push({ asked: a.key, made: [], kind: 'untouched', why: '', rule: null });
  }
  return out;
}

/** 요청한 자리로 되돌리기 — 이어서 고치기 칸에 넣을 글 */
export function revertRequest(d) {
  // 요청한 자리 안에 이미 들어간 지시(제6조제2항)는 되돌릴 것이 아니다 — 가지번호로 새로 둔 자리만 적는다(전반검토3 7번)
  const a0 = placeOf(d.asked);
  const off = d.made.filter((m) => { const p = placeOf(m); return m !== sq(d.asked) && !(a0 && p && within(a0, p)); });
  // 조사는 마지막 자리 이름의 받침으로 — “제4조의2를”(전반검토3 Codex 17)
  const list = off.length ? off : d.made.filter((m) => m !== sq(d.asked));
  if (d.kind === 'branch') return `${list.join(', ')}${eulReul(String(list.at(-1) ?? ''))} 새로 두지 말고, 요청한 대로 ${d.asked}에 넣는다.`;
  if (d.kind === 'elsewhere') return `${d.made.join(', ')} 대신 요청한 대로 ${d.asked}${eulReul(String(d.asked))} 고친다.`;
  return `${d.asked}도 요청한 대로 고친다.`;
}

/*
 * 요청한 자리로 되돌리기를 프로그램이 직접 — “제4조의2를 새로 두지 말고, 요청한 대로 제4조에 넣는다.”(revertRequest)가 요청에 있으면
 * AI가 또 가지번호 조를 새로 두어도 그 조의 글을 요청한 조의 새 항으로 옮긴다(2026. 12. 15. — 되돌리기를 눌렀는데 다시 제4조의2로 잡혀 헷갈림)
 * 항이 없던 조면 “제4조를 제1항으로 하고, 같은 조에 제2항을 신설”이 된다(개정문 쪽에서 처리)
 * 호만 있는 조면 조 전체 고쳐 쓰기(rewrite 제4조 — ①은 현행 본문과 각 호, ②부터 옮긴 글)로 만든다(edits.js hangInsertsToRewrite).
 *   전에는 새 항 지시가 검증에서 모두 거부되어 옮기려던 내용이 통째로 빠졌다(강사 규정 제4조)
 */
// 자리는 조 가지번호뿐 아니라 항·호 가지번호까지(“제10조제9호의2를 새로 두지 말고, 요청한 대로 제10조제9호에 넣는다.”) — 전에는 조만 읽어
//   호 가지번호 되돌리기가 먹지 않고 같은 내용이 단서와 제9호의2에 두 번 실렸다(전반검토3 Antigravity 4)
const PLACE_RE = '제\\s*\\d+\\s*조(?:\\s*의\\s*\\d+)?(?:\\s*제\\s*\\d+\\s*항)?(?:\\s*제\\s*\\d+\\s*호(?:\\s*의\\s*\\d+)?)?';
const PIN = new RegExp(`((?:${PLACE_RE}(?:\\s*,\\s*)?)+)\\s*(?:을|를)\\s*새로\\s*두지\\s*말고\\s*,?\\s*요청한\\s*대로\\s*(${PLACE_RE})\\s*에\\s*넣는다\\.?`, 'g');
// “제10조제9호 대신 요청한 대로 제10조제9호의2를 고친다.”(revertRequest elsewhere) — 앞 자리는 물린 자리
const ELSE = new RegExp(`((?:${PLACE_RE}(?:\\s*,\\s*)?)+)\\s*대신\\s*요청한\\s*대로\\s*(${PLACE_RE})\\s*(?:을|를)\\s*고친다\\.?`, 'g');
const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
// 담당자가 직접 쓴 말 — “4조의2말고 4조 밑에 항으로”, “제4조의2 대신 제4조에”, “제4조의2를 두지 말고 제4조에”(‘제’ 빠져도)
const SAY = /(?:제\s*)?(\d+)\s*조\s*의\s*(\d+)\s*(?:(?:을|를)\s*)?(?:(?:새로\s*)?(?:두지|만들지|신설하지)\s*)?(?:말고|대신(?:에)?)\s*,?\s*[^.\n]{0,20}?(?:제\s*)?(\d+)\s*조(?!\s*의\s*\d)/g;
export function pinnedPlaces(intent) {
  const t = String(intent ?? '');
  const out = [...t.matchAll(PIN)].map((m) => ({ asked: sq(m[2]), made: [...m[1].matchAll(new RegExp(PLACE_RE, 'g'))].map((x) => sq(x[0])) }));
  for (const m of t.matchAll(SAY)) if (m[1] === m[3]) out.push({ asked: `제${m[3]}조`, made: [`제${m[1]}조의${m[2]}`] });
  return out;
}
/**
 * 글이 대부분 같은가 — 자리를 옮기면서 AI가 글을 조금 줄이거나 바꿔 적어도 같은 내용으로 본다(전반검토3 7번, 2026. 12. 15.)
 *   숫자·빈칸·문장 부호를 뺀 글에서 차례대로 겹치는 글자가 두 글 길이 합의 80% 이상(우리 판단). 10자 미만은 견주지 않는다
 */
const bareText = (x) => String(x ?? '').replace(/[\s\d.,·ㆍ“”"'()\[\]①-⑳]/g, '');
export function alikeText(a0, b0) {
  const a = bareText(a0), b = bareText(b0);
  if (a.length < 10 || b.length < 10) return false;
  if (a.includes(b) || b.includes(a)) return true;
  if (Math.min(a.length, b.length) * 2 < (a.length + b.length) * 0.8) return false;
  let prev = new Uint16Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Uint16Array(b.length + 1);
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  return (prev[b.length] * 2) / (a.length + b.length) >= 0.8;
}
/** 지시의 글을 항·줄로 나눈 조각 */
const textParts = (e) => `${e?.text ?? ''}\n${e?.replace ?? ''}`.split(/(?=[①-⑳])|\n/).map((x) => x.trim()).filter(Boolean);
/**
 * 요청 글에서 “○○ 말고”, “○○ 대신”, “○○가 아니라”로 물린 자리 — 담당자가 다른 자리로 옮겨 달라고 한 앞선 자리 (‘제’가 빠져도 읽는다)
 * @returns ['제6조의2', '제4조제3항' …]
 */
const AWAY = /(?:제\s*)?(\d+)\s*조(?:\s*의\s*(\d+))?(?:\s*제?\s*(\d+)\s*항)?(?:\s*제?\s*(\d+)\s*호(?:\s*의\s*(\d+))?)?\s*(?:(?:(?:을|를|은|는|이|가)\s*)?(?:(?:새로\s*)?(?:두지|만들지|신설하지|넣지)\s*)?|에\s*(?:새로\s*)?(?:두지|만들지|신설하지|넣지)\s*)(?:말고|대신|아니라|아니고)/g;
export function movedAwayPlaces(intent) {
  const out = new Set(pinnedPlaces(intent).flatMap((x) => x.made));
  for (const m of String(intent ?? '').matchAll(ELSE)) for (const x of m[1].matchAll(new RegExp(PLACE_RE, 'g'))) out.add(sq(x[0]));
  for (const m of String(intent ?? '').matchAll(AWAY)) out.add(`제${m[1]}조${m[2] ? `의${m[2]}` : ''}${m[3] ? `제${m[3]}항` : ''}${m[4] ? `제${m[4]}호${m[5] ? `의${m[5]}` : ''}` : ''}`);
  return [...out];
}

/** 되돌리기 글을 뺀 요청 — 요청과 다르게 잡은 곳을 다시 셀 때 “제4조의2”를 요청한 자리로 보지 않게 */
export const withoutPins = (intent) => String(intent ?? '').replace(PIN, (m, made, asked) => `${asked}에 넣는다.`).replace(ELSE, (m, made, asked) => `${asked}${eulReul(sq(asked))} 고친다.`).replace(SAY, (m, a, b, c) => (a === c ? `제${c}조` : m));

/** @returns { edits, moved: [{ from, to: [자리] }] } — edits는 검증 전 지시(toEdit 꼴) */
export function foldPinned(st, edits, intent) {
  const pins = pinnedPlaces(intent);
  if (!pins.length) return { edits, moved: [] };
  let out = [...edits];
  const moved = [];
  for (const pin of pins) {
    const a = placeOf(pin.asked);
    if (!a || a.hang || a.ho) continue; // 항·호 자리로 되돌리는 것(단서 등)은 옮겨 적지 않고, 앞선 가지번호 신설을 빼는 일(dropRepeatedInserts)로
    const same = (p) => p && p.jo === a.jo && p.joSub === a.joSub;
    // 지금 그 조의 마지막 항 번호(항이 없으면 1 — 본문이 제1항이 된다), 이미 새로 두는 항까지
    let n = Math.max(1, ...(st.units ?? []).filter((u) => u.level === 'hang' && same(u.loc)).map((u) => u.loc.hang),
      ...out.filter((e) => e.type === 'insert').map((e) => placeOf(e.target)).filter((p) => same(p) && p.hang && !p.ho).map((p) => p.hang));
    for (const from of pin.made) {
      const fp = placeOf(from);
      if (fp && (fp.hang || fp.ho)) continue;
      const i = out.findIndex((e) => e.type === 'insert' && sq(e.target) === from);
      if (i < 0) continue;
      const e = out[i];
      const body = String(e.text ?? '').trim();
      const parts = new RegExp(`^[${CIRCLED}]`).test(body) ? body.split(new RegExp(`(?=[${CIRCLED}])`)).map((x) => x.replace(new RegExp(`^[${CIRCLED}]\\s*`), '').trim()).filter(Boolean) : [body];
      // 요청한 조에 같은 내용이 이미 들어가 있으면(앞선 지시가 남은 경우 — 제4조 ②③④와 제4조의2 ①②③) 옮기지 않고 뺀다.
      //   견줄 때는 숫자·빈칸·문장 부호를 뺀다(“제2항에 따른”과 “제3항에 따른”이 같게)
      const bare = (x) => String(x ?? '').replace(/[\s\d.,·ㆍ“”"'()\[\]①-⑳]/g, '');
      const there = bare(out.filter((x, k) => k !== i && same(placeOf(x.target))).map((x) => `${x.text ?? ''}${x.replace ?? ''}`).join(''));
      // 항 번호가 붙어 온 글이면 옛 항 번호를 기억한다 — 옮긴 글 안의 “제2항에 따른”을 새 항 번호로 고치려고
      const numbered = new RegExp(`^[${CIRCLED}]`).test(body);
      // 글을 조금 바꿔 적은 것도 같은 내용으로 본다(“다음 연도 강사 선정에” ↔ “강사 선정에”) — 같은 내용이 ②와 ③으로 두 번 실리지 않게(전반검토3 7번)
      const thereParts = out.filter((x, k) => k !== i && same(placeOf(x.target))).flatMap(textParts);
      const fresh = parts.map((text, k) => ({ text, k: k + 1 })).filter((p) => !(bare(p.text).length >= 10 && (there.includes(bare(p.text)) || thereParts.some((q) => alikeText(p.text, q)))));
      if (!fresh.length) { out.splice(i, 1); moved.push({ from, to: [], dropped: true }); continue; }
      const newNo = new Map(fresh.map((p, x) => [p.k, n + x + 1]));
      n += fresh.length;
      // 옮긴 글 안에서 그 조의 항을 가리키던 말은 새 항 번호로(제4조의2 ③ “제2항에 따른” → 제4조 ④ “제3항에 따른”).
      //   다른 조·법령의 항(“제7조제2항”, “같은 조 제2항”, “「…법」 제2항”)은 그대로 둔다
      let shifted = false;
      // 조를 앞세운 인용 줄(“「지방공무원 교육훈련법」 제10조제1항 및 제2항”, “제7조제2항ㆍ제3항”)은 통째로 감싸 두고 바꾸지 않는다 —
      //   바로 앞 한 글자만 보던 때는 “및 제2항”을 이 조의 항으로 알고 다른 법률의 항 번호를 밀었다(전반검토3 Antigravity 3)
      const CHAIN = /제\s*\d+\s*조(?:\s*의\s*\d+)?(?:\s*제\s*\d+\s*[항호목](?:\s*의\s*\d+)?)*(?:\s*(?:및|ㆍ|,|또는|부터|까지|와|과|이나|나)\s*(?:제\s*\d+\s*조(?:\s*의\s*\d+)?)?(?:\s*제\s*\d+\s*[항호목](?:\s*의\s*\d+)?)+)*/g;
      const shift = (t) => {
        if (!numbered) return t;
        const kept = [];
        const masked = t.replace(CHAIN, (m) => { kept.push(m); return `\u0000${kept.length - 1}\u0000`; });
        return masked.replace(/(^|\S)(\s*)제(\d+)항/g, (m, pre, sp, k) => {
          if (/[조」\d법령칙례]/.test(pre) || !newNo.has(+k) || newNo.get(+k) === +k) return m;
          shifted = true;
          return `${pre}${sp}제${newNo.get(+k)}항`;
        }).replace(/\u0000(\d+)\u0000/g, (m, i) => kept[+i]);
      };
      const texts = fresh.map((p) => shift(p.text));
      const to = fresh.map((p) => `${pin.asked}제${newNo.get(p.k)}항`);
      // 옮긴 새 항은 그 조에 이미 있는 새 항 지시 뒤에 둔다 — 번호 차례대로 검증받게(앞에 두면 제3항이 제2항보다 먼저 와 “번호가 비어 있습니다”로 거부됐다, 전반검토3 7번)
      out.splice(i, 1);
      let at = i;
      out.forEach((x, k) => { const q = x.type === 'insert' ? placeOf(x.target) : null; if (q && same(q) && q.hang && !q.ho && k >= at) at = k + 1; });
      out.splice(at, 0, ...texts.map((text, k) => ({ type: 'insert', target: to[k], text, ...(e.why ? { why: e.why } : {}) })));
      // 다른 지시의 글·까닭에서 옮긴 조를 가리키면 새 항으로(“제4조의2제1항” → “제4조제2항”, 항 없이 “제4조의2” → 첫 새 항)
      const point = (t) => String(t).replace(new RegExp(`${from}제(\\d+)항`, 'g'), (m, k) => (newNo.has(+k) ? `${pin.asked}제${newNo.get(+k)}항` : m)).split(from).join(to[0]);
      out = out.map((x) => (x.type === 'insert' && to.includes(sq(x.target)) ? x : { ...x, ...(x.text ? { text: point(x.text) } : {}), ...(x.replace ? { replace: point(x.replace) } : {}), ...(x.why ? { why: point(x.why) } : {}) }));
      moved.push({ from, to, ...(shifted ? { shifted: true } : {}) });
    }
  }
  // 호만 있는 조로 옮긴 새 항은 조 전체 고쳐 쓰기로 — 현행 조문을 아는 때만(st.articles)
  const lifted = moved.some((m) => m.to?.length) ? hangInsertsToRewrite(st, out) : { edits: out, converted: [] };
  return { edits: lifted.edits, moved, rewritten: lifted.converted };
}

/**
 * 이어서 고치기에서 앞선 지시가 새로 둔 조·항의 글이 이번 지시에 다른 자리로 다 들어가 있으면 앞선 지시는 뺀다 — 같은 글이 두 번 실리지 않게
 * (2026. 12. 15. — 제4조를 통째로 다시 쓰며 ②③④를 넣었는데 앞선 ‘제4조의2 신설’이 남아 같은 내용이 두 번 나옴)
 */
export function dropRepeatedInserts(kept, fresh, { away = [] } = {}) {
  const bare = (x) => String(x ?? '').replace(/[\s\d.,·ㆍ“”"'()\[\]①-⑳]/g, '');
  const freshText = bare(fresh.map((e) => `${e.text ?? ''}${e.replace ?? ''}`).join(''));
  const dropped = [];
  // 다른 조의 비슷한 맺음말(“그 밖에 필요한 사항은 …”)이나 기간만 다른 글(2년ㆍ3년)은 옮긴 것이 아니다 — 같은 조 안에서 옮긴 때만, 숫자까지 같을 때만(2026. 12. 22.)
  const strict = (x) => String(x ?? '').replace(/제\s*\d+\s*[조항호](?:\s*의\s*\d+)?|^\s*\d+\.|[\s.,·ㆍ“”"'()\[\]①-⑳]/gm, '');
  const sameJoText = (e) => { const p = placeOf(e.target); return strict(fresh.filter((x) => { const q = placeOf(x.target); return p && q && p.jo === q.jo && !(p.ho && q.hang && p.hang !== q.hang); }).map((x) => `${x.text ?? ''}\n${x.replace ?? ''}`).join('\n')); };
  // 요청이 “○○ 말고”로 물린 자리(away)의 앞선 신설 — 다른 자리의 신설·고쳐 쓰기에 대부분 같은 글이 있으면 옮긴 것으로 보고 뺀다(전반검토3 7번)
  //   “6조의2 말고 제6조 밑에 항으로” → AI가 글을 조금 줄여 제6조제2항으로 신설. 전에는 글이 꼭 같을 때만 빼서 제6조 ②와 제6조의2가 둘 다 실렸다
  //   견줄 곳은 이번 지시와, 앞선 지시 가운데 물린 자리 밖의 것(되돌리기를 다시 눌렀을 때 이미 옮겨져 있는 글)
  const awayP = away.map((k) => placeOf(k)).filter(Boolean);
  const isAway = (e) => { const p = placeOf(e.target); return !!p && awayP.some((a) => within(a, p)); };
  const similar = []; // [{ from, to }] — 글이 꼭 같지는 않아 확인을 부탁할 것
  const out = kept.filter((e) => {
    if (e.type !== 'insert' || !e.text) return true;
    const parts = String(e.text).split(/(?=[①-⑳])|\n/).map(bare).filter((p) => p.length >= 10);
    if (!parts.length) return true;
    if (isAway(e) ? parts.every((p) => freshText.includes(p)) : (() => { const near = sameJoText(e); return String(e.text).split(/(?=[①-⑳])|\n/).map(strict).filter((p) => p.length >= 10).every((p) => near.includes(p)); })()) { dropped.push(sq(e.target)); return false; }
    if (!isAway(e)) return true;
    // 글자 바꾸기(replace)로 요청한 자리에 넣은 것도 견준다 — 제9호에 단서를 덧붙인 답(“다만, 12주 초과 과정은 …”)이면 앞선 제9호의2는 뺀다(Antigravity 4)
    const others = [...fresh, ...kept.filter((x) => x !== e)].filter((x) => ['insert', 'rewrite', 'replace'].includes(x.type) && (x.text || x.replace) && !isAway(x));
    const to = new Set();
    const all = parts.every((p) => { const hit = others.find((x) => textParts(x).some((q) => alikeText(p, q))); if (hit) to.add(sq(hit.target)); return !!hit; });
    if (!all) return true;
    dropped.push(sq(e.target));
    similar.push({ from: sq(e.target), to: [...to] });
    return false;
  });
  return { kept: out, dropped, similar };
}

/**
 * 검증에서 거부되어 결과에서 통째로 빠진 자리 — 그 조(별표·서식)를 고치려던 지시가 모두 거부되고 통과한 지시가 하나도 없는 곳 (2026. 12. 15.)
 * 놓침 금지: 다른 곳만 고친 개정문을 말없이 내지 않고, 빠진 자리와 까닭을 맨 앞에 알린다(강사 규정 제4조 — 새 항 3건이 모두 거부되고 제5조 약칭 정비만 남음).
 * @param ok       검증을 통과한 지시
 * @param rejected 거부된 지시 [{ edit, message }]
 * @returns [{ place: '제4조', targets: ['제4조제2항', …], reasons: [거부 사유(같은 글은 한 번)] }]
 */
export function lostRequests(ok = [], rejected = []) {
  const placeKey = (e) => {
    const p = placeOf(e?.target);
    return p ? `제${p.jo}조${p.joSub ? `의${p.joSub}` : ''}` : sq(e?.label ?? e?.target);
  };
  // 같은 조에서 다른 지시가 통과했어도, 거부된 자리(제4조제3항)를 덮는 지시가 없으면 빠진 것으로 본다 —
  //   조 제목만 바뀌고 새 항은 거부된 때 경고가 사라지던 것(전반검토3 Antigravity 5). 조 제목 지시는 아래 자리를 덮지 않는다
  const covered = (r) => ok.some((o) => {
    if (placeKey(o) !== placeKey(r)) return false;
    const po = placeOf(o?.target), pr = placeOf(r?.target);
    if (!po || !pr) return sq(o?.target) === sq(r?.target) || (!po && !pr);
    if (o.type === 'title' && r.type !== 'title') return false;
    return within(po, pr) || within(pr, po);
  });
  const out = new Map();
  for (const r of rejected) {
    const k = placeKey(r.edit);
    if (!k || covered(r.edit)) continue;
    if (!out.has(k)) out.set(k, { place: k, targets: [], reasons: [] });
    const x = out.get(k);
    x.targets.push(sq(r.edit.target));
    const why = String(r.message ?? '').replace(new RegExp(`^${sq(r.edit.target)}\\s*[:：]\\s*`), '');
    if (why && !x.reasons.includes(why)) x.reasons.push(why);
  }
  return [...out.values()];
}

/** 빠진 자리를 알리는 글 — 결재 전 확인의 맨 앞에 둔다 */
export const lostLine = (x) => `요청한 내용이 빠졌습니다 — ${x.place}${eulReul(x.place)} 고치려던 지시 ${x.targets.length}건(${[...new Set(x.targets)].join(', ')})이 검증에서 모두 거부되어 아래 개정문에 없습니다. 이대로 쓰지 말고 ‘이어서 고치기’로 다시 요청하거나 직접 써 넣으세요${x.reasons.length ? ` (까닭: ${x.reasons[0]}${x.reasons.length > 1 ? ` 외 ${x.reasons.length - 1}가지` : ''})` : ''}`;

/**
 * 의안 글(주요내용·제·개정 이유·요약)이 실제 지시와 맞는지 — 거부되거나 뺀 지시, 없는 조·항을 말하면 알린다(전반검토3: Codex 4·7·9, 페이블 3)
 *   전에는 개정문은 제4조제1항만 고쳤는데 주요내용과 입법예고문은 “제1항 및 제9항을 3분으로”라고 그대로 실었다.
 *   글을 몰래 고치지 않고(놓침 금지) 결재 전 확인에 올린다.
 * @param texts { mainPoints: [], reason, summary }
 * @param places 최종 조문에 있는 자리 열쇠 Set(제4조, 제4조제1항 …) — 개정은 structureWith(st, edits), 제정은 새 조문
 * @param gone 거부되거나 뺀 지시 [{ target }]
 */
/** 지시의 행 이름·바꿀 글 가운데 상대 쪽 지시에는 없는 말 — 같은 별표의 두 행을 같은 금액으로 고치면 금액으로는 가리지 못한다 */
const ownWords = (e, others = []) => {
  const w = (x) => [x.row, x.find].map(sq).filter((s) => s.length >= 2), taken = new Set(others.flatMap(w));
  return w(e).filter((s) => !taken.has(s));
};
/** 주요내용에서 뺀 지시의 항목만 덜어 낸다 — 뺀 지시와 남은 지시를 함께 말하는 항목은 둔다(결재 전 확인에 뜬다) (2026. 12. 24.) */
export function pointsWithout(points, kept, dropped) {
  // 자리(“(안 제5조제2항 신설)”)를 먼저 본다 — 뺀 지시의 흔한 낱말(“시장”)이 남은 지시의 항목에 나온다고 지우지 않게. 자리를 적지 않은 항목은 둔다
  const covers = (at, e) => { const t = sq(e.target); return t === at || (t.startsWith(at) && !/^의\d/.test(t.slice(at.length))); };
  return (points ?? []).filter((p) => {
    const t = sq(p), says = (list, other) => list.some((e) => ownWords(e, other).some((w) => t.includes(w)));
    const at = sq(String(p).match(/\(안\s*([^()]*)\)\s*\.?\s*$/)?.[1]).replace(/(?:신설|삭제|개정)$/, '');
    if (!at || !dropped.some((e) => covers(at, e))) return true;
    if (!kept.some((e) => covers(at, e))) return false;
    return says(kept, dropped) || !says(dropped, kept);
  });
}
export function billTextPlaces({ mainPoints = [], reason = '', summary = '' } = {}, places, gone = [], removed = new Set(), kept = []) {
  const out = [];
  const say = (where, text) => {
    // 상위법 조문(“민원 처리에 관한 법률 제20조”, “법 제12조 제2항”)은 자리로 읽지 않는다(2026. 12. 23.)
    const t0 = String(text ?? ''), t = t0.replace(LAW_LOC, (m) => ' '.repeat(m.length));
    // “(안 제4조)”가 붙은 항목은 그 안의 “제9항”도 그 조의 항으로 읽는다
    const jo = t.match(/안\s*(제\s*\d+\s*조(?:\s*의\s*\d+)?)/)?.[1]?.replace(/\s+/g, '');
    const keys = new Set(mentionedPlaces(t).map((p) => p.key));
    if (jo) for (const m of t.matchAll(/(?<![조\d]|같은\s*조\s*)제\s*(\d+)\s*항/g)) keys.add(`${jo}제${m[1]}항`);
    for (const k of keys) {
      // 상위 법령 인용(「…」 제38조, 법 제38조, 영 제50조, 시행규칙 제3조)은 이 자치법규 자리가 아니다 — 나온 곳이 모두 그러면 뺀다
      const jk = k.replace(/^(제\d+조(?:의\d+)?).*$/, '$1');
      const ats = [...t.matchAll(new RegExp(jk.replace(/(\d+)/g, '\\s*$1\\s*'), 'g'))].map((m) => m.index);
      const outside = (i) => !/(?<![가-힣])이\s*(?:조례|규칙|규정)\s*$/.test(t.slice(Math.max(0, i - 12), i)) && /(?:」|법|영|령|규칙|조례|규정)\s*$|부\s*칙\s*$/.test(t.slice(Math.max(0, i - 12), i));
      if (ats.length && ats.every(outside)) continue;
      // 이번에 삭제하는 조ㆍ항을 삭제한다고 적은 글(“규정 삭제(안 제3조)”)은 맞는 글이다(2026. 12. 22.)
      if (removed.has(k) && /삭제|폐지|없앰|없앤/.test(t)) continue;
      if (!places.has(k)) out.push({ where, place: k, text: t0, kind: 'missing' });
    }
    for (const g of gone) {
      const gk = sq(g.target);
      if (!gk) continue;
      // 별표 행·글자 바꾸기는 그 행 이름이나 바꿀 글이 의안 글에 나오면
      const word = ownWords(g, kept).find((w) => sq(t).includes(w));
      // 별표·별지 서식 자리 이름(“(안 별표 1)”)이 의안 글에 나와도 — 별표 지시를 뺐는데 주요내용에 남던 것(Antigravity 5)
      //   같은 별표에 남은 지시가 있으면 자리 이름만으로는 뺀 내용이라 할 수 없다
      const annexAt = /^별[표지]/.test(gk) && !kept.some((e) => sq(e.target) === gk) && sq(t).includes(gk.replace(/[“”"]/g, ''));
      if ((gk === '제명' && /제명|명칭/.test(t)) || (gk !== '제명' && keys.has(gk)) || word || annexAt) {
        out.push({ where, place: g.target, text: t0, kind: 'gone' });
      }
    }
  };
  mainPoints.forEach((p) => say('주요내용', p));
  say('제·개정 이유', reason);
  say('요약', summary);
  // 같은 자리·같은 곳은 한 번
  const seen = new Set();
  const goneAt = new Set(out.filter((x) => x.kind === 'gone').map((x) => `${x.where}|${sq(x.place)}`));
  return out.filter((x) => { const k = `${x.where}|${x.place}|${x.kind}`; if (seen.has(k) || (x.kind === 'missing' && goneAt.has(`${x.where}|${sq(x.place)}`))) return false; seen.add(k); return true; });
}

/** 제정안ㆍ전부개정안의 의안 글이 안에 없는 조ㆍ항을 말하는 곳 — articles(삭제 조 제외)와 그 조를 parseArticle로 읽은 parsed. 항 표시가 없는 조의 “제1항”은 넘긴다(2026. 12. 26.) */
export function enactTextPlaces({ articles, parsed, mainPoints = [], reason = '' }) {
  const places = new Set();
  articles.forEach((a, i) => {
    if (a.deleted) return;
    const jo = `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}`, hangs = (parsed[i]?.units ?? []).filter((u) => u.level === 'hang').map((u) => u.loc.hang);
    places.add(jo);
    for (const h of hangs.length ? hangs : [1]) places.add(`${jo}제${h}항`);
  });
  return billTextPlaces({ mainPoints, reason }, places).map((x) => ({ ...x, jo: x.place.match(/^제\d+조(?:의\d+)?/)?.[0] ?? '', hang: x.place.match(/^제\d+조(?:의\d+)?제\d+항/)?.[0] ?? '' }))
    .filter((x) => x.jo && (!places.has(x.jo) || (x.hang && !places.has(x.hang)))).map((x) => ({ ...x, at: places.has(x.jo) ? x.hang : x.jo }));
}
export const billTextPlaceLine = (x) => (x.kind === 'gone'
  ? `${x.where}에 빠진 지시(${x.place})의 내용이 남아 있습니다 — “${x.text.slice(0, 60)}${x.text.length > 60 ? '…' : ''}”. 개정문에 없는 내용이니 의안 글에서 고치세요`
  : `${x.where}${iGa(x.where)} ${x.place}${eulReul(x.place)} 말하는데 개정 뒤 조문에 그 자리가 없습니다 — “${x.text.slice(0, 60)}${x.text.length > 60 ? '…' : ''}”. 의안 글을 고치세요`);
