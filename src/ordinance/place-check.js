/**
 * 요청과 다르게 잡은 곳 (2026. 12. 15.)
 * 담당자가 “제10조제9호에 넣어 줘”처럼 자리를 말했는데 수정 지시가 다른 자리(가지번호 신설 등)를 고친 경우를 찾아
 * 결과 화면에 따로 보인다. 판단은 코드로만 하고(AI 호출 없음), 까닭은 AI가 지시마다 적은 why를 그대로 쓴다.
 * 놓침 금지: 확실하지 않으면 빼지 않고 ‘확인할 것’으로 둔다.
 */

const LOC = /제\s*(\d+)\s*조(?:\s*의\s*(\d+))?(?:\s*제\s*(\d+)\s*항)?(?:\s*제\s*(\d+)\s*호(?:\s*의\s*(\d+))?)?/g;
const sq = (s) => String(s ?? '').replace(/\s+/g, '');

/** 글에서 조·항·호 자리 → [{ text, jo, joSub, hang, ho, hoSub, key }] (같은 자리는 한 번) */
export function mentionedPlaces(text, { request = false } = {}) {
  const out = new Map();
  const t = String(text ?? '');
  for (const m of t.matchAll(LOC)) {
    // 요청 글에서는 ‘고칠 자리’만 — 따옴표 안 글자, 서식·별표 안 글자, “제9조에 따라”처럼 인용한 조는 자리가 아니다
    if (request) {
      const before = t.slice(0, m.index), after = t.slice(m.index + m[0].length);
      const open = (before.match(/[“‘]/g) ?? []).length - (before.match(/[”’]/g) ?? []).length;
      if (open > 0 || (before.match(/"/g) ?? []).length % 2) continue;
      if (/(?:별지|별표|서식)[^,.\n]{0,12}$/.test(before)) continue;
      if (/^\s*(?:에\s*따[라른]|및|ㆍ|·|부터|까지)/.test(after)) continue;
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
  if (d.kind === 'branch') return `${d.made.filter((m) => m !== sq(d.asked)).join(', ')}${d.made.length > 1 ? '를' : '을'} 새로 두지 말고, 요청한 대로 ${d.asked}에 넣는다.`;
  if (d.kind === 'elsewhere') return `${d.made.join(', ')} 대신 요청한 대로 ${d.asked}를 고친다.`;
  return `${d.asked}도 요청한 대로 고친다.`;
}
