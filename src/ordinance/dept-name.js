/**
 * 과 이름을 적은 장(“교학과장”, “법무담당관”, “교육운영팀장”) 찾기 — 참고 점검(개정안의 새 문구, 제정안·초안).
 *
 * 조직개편으로 과 이름이 바뀌면 그 이름을 적은 자치법규도 고쳐야 한다. 그래서
 *   조문: “교육 운영 업무를 담당하는 과장(이하 “주관과장”이라 한다)”처럼 업무로 정한 뒤 줄여 부르고
 *   별지 서식: 칸이 좁으니 “○○과장”으로 비워 두고 쓸 때 채우게 한다(법령 서식의 “○○시장 귀하” 꼴).
 * 근거: 우리 판단(길라잡이에 적힌 원칙은 아님). 사례 — 국가공무원인재개발원 학칙(2026. 1. 19.) 제8조제1항
 *   “교육운영부서의 장(이하 ‘주관과장’이라 한다)”, 자치법규 입안 길라잡이 위원회 조례 예시 “간사는 사회복지 관련 업무를
 *   담당하는 공무원 중에서 군수가 지명하는 사람”, 대전광역시 법제담당관 의견(2026. 12., 인재개발원 학칙 개정안).
 * 건강검진(현행 조례 전체)에는 쓰지 않는다 — 현행 조례에는 과 이름이 많아 참고 줄이 너무 늘어난다.
 */
export const DEPT_BASIS = '우리 판단 — 국가공무원인재개발원 학칙(2026. 1. 19.) 제8조제1항 “교육운영부서의 장(이하 ‘주관과장’이라 한다)”, 자치법규 입안 길라잡이 위원회 조례 예시 “사회복지 관련 업무를 담당하는 공무원 중에서 군수가 지명하는 사람”, 대전광역시 법제담당관 의견(2026. 12.)';

// 이미 일반화한 말 — “소관 과장”을 붙여 쓴 꼴, 정의로 줄인 “주관과장”, “담당과장” 등
const GENERIC = /^(?:소관|주관|주무|담당|해당|관계|관련|소속|각|전담|업무|실국|실과|부서|기관|그|이|같은|다른|해당부서|소관부서|주관부서|담당부서|관계부서)$/;
// 장 앞의 과 이름(붙여 쓴 한글 2~12자) + 과장·담당관·팀장. 뒤에는 조사나 한글 아닌 글자만 — “과장하여”, “과장된”, “과장급”, “성과장려금”은 빼려고
const HEAD = /(?<![가-힣○◯△□OoＯ0-9])([가-힣]{2,12}?)(과장|담당관|팀장)(?=$|[^가-힣]|(?:은|는|이|가|을|를|과|와|의|에|으로|로|도|만|께))/g;
// 정의로 줄인 말 — (이하 “교육과장”이라 한다)
const DEF = /\(이하\s*[“"‘']([^”"’']{1,20})[”"’']\s*(?:이)?라\s*한다\)/g;

/**
 * 글 속 과 이름을 적은 장
 * @param text 조문·별표·서식 글
 * @param opts.defined 다른 곳에서 정의로 줄인 말(이 말은 빼고 본다)
 * @returns [{ word: '교학과장', dept: '교학', head: '과장', unsure: bool }]
 */
export function deptHeads(text, { defined = [] } = {}) {
  let s = String(text ?? '');
  const def = new Set(defined);
  for (const m of s.matchAll(DEF)) def.add(m[1].replace(/\s+/g, ''));
  // 법령·자치법규 이름 속 글자와 정의한 말 자체(따옴표 안)는 본문이 아니다
  s = s.replace(/「[^「」]*」/g, ' ').replace(DEF, ' ');
  const out = [], seen = new Set();
  for (const m of s.matchAll(HEAD)) {
    const [word, dept, head] = m;
    if (GENERIC.test(dept) || def.has(word) || seen.has(word)) continue;
    // “… 업무를 담당하는 과장”은 앞에 띄어 쓰므로 여기 오지 않는다. “담당하는과장”처럼 붙여 쓴 것도 뺀다
    if (/(?:하는|담당|소관|주관)$/.test(dept)) continue;
    seen.add(word);
    // 팀은 조례가 직접 두는 추진팀일 수 있다 — 빼지 않고 확인을 붙인다(놓침 금지)
    out.push({ word, dept, head, unsure: head === '팀장' });
  }
  return out;
}

/**
 * 참고 문구 — where: 'article'(조문) | 'annex'(별표) | 'form'(별지 서식)
 * @returns { title, detail }
 */
export function deptNote(hits, where = 'article') {
  const words = hits.map((h) => `“${h.word}”`).join(', ');
  const unsure = hits.some((h) => h.unsure) ? ' 조례가 직접 두는 팀이면 그대로 두어도 됩니다. 확인하세요' : '';
  const why = `${words}처럼 과 이름을 적었습니다 — 조직개편으로 과 이름이 바뀌면 이 글도 고쳐야 합니다.`;
  const fix = where === 'form'
    ? ` 서식은 칸이 좁으니 “○○과장”으로 비워 두고 쓸 때 채우게 해 보세요.`
    : where === 'annex'
      ? ` 조문에서 “교육 운영 업무를 담당하는 과장(이하 “주관과장”이라 한다)”처럼 정하고 별표에는 줄인 말을 써 보세요.`
      : ` “교육 운영 업무를 담당하는 과장(이하 “주관과장”이라 한다)”처럼 업무로 정해 보세요.`;
  return { title: `${why}${fix}${unsure}`, detail: `근거: ${DEPT_BASIS}` };
}

// 지시·별표 안의 글을 모두 모은다(표 줄·서식 블록은 배열·객체 속 글)
const strings = (v) => (v == null ? [] : typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : typeof v === 'object' ? Object.values(v).flatMap(strings) : []);

/**
 * 개정안의 새 문구에서 — 조문·별표·별지 서식 지시의 새 글에 과 이름을 적은 장이 새로 들어왔는지.
 * 바꾸기 전 글(find, 고쳐 쓰는 조의 현행 글, 고쳐 쓰는 별표)에 이미 있던 이름은 이번 개정이 넣은 것이 아니라 빼고 본다.
 * @returns [{ level: 'info', kind: 'deptName', article, title, detail }] — 참고(결재 전 확인 목록에는 넣지 않는다)
 */
export function amendDeptNotes(st, edits = [], annexes = []) {
  const defined = [];
  const allNew = edits.flatMap((e) => strings([e.text, e.replace, e.title, e.rows, e.blocks]));
  for (const t of [...(st?.units ?? []).map((u) => u.text), ...allNew]) for (const m of String(t ?? '').matchAll(DEF)) defined.push(m[1].replace(/\s+/g, ''));
  const groups = new Map();
  for (const e of edits) {
    if (!e || e.type === 'delete' || e.type === 'name' || e.type === 'annex_delete' || e.type === 'form_delete') continue;
    const form = /^form_/.test(e.type ?? ''), annex = /^annex_/.test(e.type ?? '');
    const newText = strings([e.text, e.replace, e.title, e.rows, e.blocks]).join('\n');
    let oldText = String(e.find ?? '');
    if (e.type === 'rewrite' && e.loc) {
      const a = (st?.articles ?? []).find((x) => x.jo === e.loc.jo && (x.joSub || 0) === (e.loc.joSub || 0));
      oldText += '\n' + strings([a?.title, (a?.units ?? []).map((u) => u.text)]).join('\n');
    }
    if (e.type === 'annex_rewrite') oldText += '\n' + strings((annexes ?? []).find((x) => x.label === (e.label ?? e.target))).join('\n');
    const hits = deptHeads(newText, { defined }).filter((h) => !deptHeads(oldText, { defined }).some((o) => o.word === h.word));
    if (!hits.length) continue;
    const where = form ? 'form' : annex ? 'annex' : 'article';
    const label = String(form || annex ? e.label ?? e.target : e.target ?? '').trim();
    const k = `${where}|${label}`;
    const g = groups.get(k) ?? { where, label, hits: [] };
    for (const h of hits) if (!g.hits.some((x) => x.word === h.word)) g.hits.push(h);
    groups.set(k, g);
  }
  return [...groups.values()].map((g) => ({ level: 'info', kind: 'deptName', article: g.label ? `안 ${g.label}` : null, ...deptNote(g.hits, g.where) }));
}

/**
 * 제정안·초안 점검에서 — 조문, 별표, 별지 서식 글마다 과 이름을 적은 장
 * @param draft { articles: [{ jo, joSub, title, text, deleted }], annexes: [{ label, text }], forms: [{ label, title, text }] }
 * @returns [{ article, title, detail }] — checkEnactment가 참고(info)로 넣는다
 */
export function draftDeptNotes(draft) {
  const all = [...(draft.articles ?? []).map((a) => a.text), ...(draft.annexes ?? []).map((x) => x.text), ...(draft.forms ?? []).map((f) => strings(f))].flat();
  const defined = all.flatMap((t) => [...String(t ?? '').matchAll(DEF)].map((m) => m[1].replace(/\s+/g, '')));
  const out = [];
  for (const a of draft.articles ?? []) {
    if (a.deleted) continue;
    const hits = deptHeads(a.text, { defined });
    if (hits.length) out.push({ article: `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}${a.title ? `(${a.title})` : ''}`, ...deptNote(hits, 'article') });
  }
  for (const x of draft.annexes ?? []) { const hits = deptHeads(x.text, { defined }); if (hits.length) out.push({ article: x.label ?? '별표', ...deptNote(hits, 'annex') }); }
  for (const f of draft.forms ?? []) { const hits = deptHeads(strings([f.title, f.text, f.blocks, f.rows]).join('\n'), { defined }); if (hits.length) out.push({ article: f.label ?? '별지 서식', ...deptNote(hits, 'form') }); }
  return out;
}
