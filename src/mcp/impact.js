/**
 * MCP 도구 ordinance_impact — 영향 지도 (읽기 전용)
 * “주차장법 제14조가 바뀌면 우리 기관 조례 중 어디가 영향받나?” — 그 지자체 자치법규 가운데 이 법(조)을 인용한 조문을 모두 찾는다.
 *
 * 자료
 *   인용 찾기   건강검진과 같은 인용 읽기(src/impact/citations.js citedLaws)를 자치법규마다 돌려 “법령 → 인용한 곳” 역방향 색인을 만든다.
 *              색인은 지자체마다 한 번 만들어 프로세스 안에 둔다(저장본 대전 941건 0.5초 남짓).
 *              법제처 키가 있으면 본문검색으로 후보만 받아(전체 목록을 받지 않게) 같은 인용 읽기로 확인한다.
 *   위임 공백   저장된 검진 결과(out/stats·snapshot/stats.json.gz, src/checkup/stats.js batchResult)의 gaps·covered.
 *   ※ 바뀐 것 알림(src/checkup/history.js)은 문제 항목만 기록하고 인용 전체 색인은 두지 않아 여기서 쓰지 않는다.
 * 내보내지 않는 것: 담당 부서(자치법규 담당부서명·위임 공백의 인용 부서), 작업 기록, 설정 파일 값.
 */
import { lawKey, findLaw, listOrgOrdinances, getOrdinance, searchOrdinanceCandidates, lawOc, REGIONS } from '../law/api.js';
import { currentRemote } from '../context.js';
import { citedLaws } from '../impact/citations.js';
import { locText, locIssue } from '../checkup/index.js';
import { rangeOf } from './verify.js';
import { batchResult } from '../checkup/stats.js';
import { homeOnly } from '../home.js';
import { compact } from '../bill/text.js';
import { ToolError, str, clampInt, dot, homeOf, withLaw, noteOf } from './common.js';

const norm = (s) => compact(String(s ?? '')).replace(/[「」]/g, '');
const isPurpose = (a) => a?.label === '제1조' || /^목적$/.test(a?.title ?? '');
const oneLine = (s, n = 160) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

/** “제14조제2항”, “14조 2항”, “제14조의2” → { jo, joSub, hang, label } (없으면 null, 못 읽으면 ToolError) */
export function parseArticle(input) {
  const s = str(input).replace(/\s+/g, '');
  if (!s) return null;
  const m = s.match(/^제?(\d+)조(?:의(\d+))?(?:제?(\d+)항)?(?:제?(\d+)호(?:의(\d+))?)?$/);
  if (!m) throw new ToolError(`조문을 읽지 못했습니다: “${input}”. “제14조” 또는 “제14조제2항”처럼 적어 주세요.`);
  const jo = +m[1], joSub = +(m[2] || 0), hang = +(m[3] || 0), ho = +(m[4] || 0), hoSub = +(m[5] || 0);
  return { jo, joSub, hang, ho, ...(hoSub ? { hoSub } : {}), label: `제${jo}조${joSub ? '의' + joSub : ''}${hang ? `제${hang}항` : ''}${ho ? `제${ho}호${hoSub ? `의${hoSub}` : ''}` : ''}` };
}

/** 인용 위치가 요청한 조(항)에 닿는지 — 조 전체를 인용한 곳(항 없음)은 그 조의 어느 항이 바뀌어도 영향이 있다 */
const hits = (loc, want) => !loc.annex && loc.jo === want.jo && (loc.joSub || 0) === want.joSub
  && (!want.hang || !loc.hang || loc.hang === want.hang) && (!want.ho || !loc.ho || (loc.ho === want.ho && (loc.hoSub || 0) === (want.hoSub || 0)));

/* 역방향 색인 — 지자체마다 { 법령 이름(띄어쓰기 지움) → [{ ord, c }] } 와 근거(목적 조) 표시. 프로세스 안에만 둔다 */
const INDEX = new Map();
const BUILDING = new Map(); // 지금 만드는 중인 색인 — 같은 지자체를 잇달아 부르면 처음부터 다시 받지 않고 함께 기다린다
export const clearImpactIndex = () => { INDEX.clear(); BUILDING.clear(); };
// 법제처 키가 다르면(원격 MCP에서 자기 키를 넣은 사람) 따로 만든다 — 남의 키가 막혀 못 읽은 색인을 받지 않게
const buildKey = (home) => `${home.org}|${currentRemote()?.oc ?? ''}`;
/** 만드는 중인 색인의 지금까지 — { idx, total(목록을 아직 못 받았으면 null), failed, left(아직 안 읽은 이름들) } | null */
export function indexProgress(home) {
  const b = BUILDING.get(buildKey(home));
  return b ? { idx: new Map([...b.idx].map(([k, v]) => [k, [...v]])), total: b.list?.length ?? null, failed: [...b.failed], left: (b.list ?? []).slice(b.read).map((x) => x.name) } : null;
}

/** 자치법규 하나 → 색인에 넣기 */
function addOrdinance(idx, ord) {
  const meta = { name: ord.name, kind: ord.kind, effective: ord.effective, link: ord.link }; // 담당 부서는 담지 않는다
  for (const c of citedLaws(ord)) {
    if (c.pastVersion) continue; // 공포번호를 밝혀 옛 판을 가리킨 인용은 지금 법 개정의 영향이 아니다
    const k = norm(c.name);
    const list = idx.get(k) ?? [];
    list.push({ ord: meta, c });
    idx.set(k, list);
  }
}

/** 지자체 전체 색인 (저장본·지난 조회 원문으로) — api는 시험에서 바꿔 넣는다 */
export async function buildIndex(home, api = null) {
  const cached = INDEX.get(home.org);
  if (cached) return cached;
  if (api) return readAll(home, api, { idx: new Map(), failed: [], read: 0, list: null });
  const key = buildKey(home);
  const now = BUILDING.get(key);
  if (now) return now.done;
  const b = { idx: new Map(), failed: [], read: 0, list: null };
  BUILDING.set(key, b);
  b.done = readAll(home, { listOrgOrdinances, getOrdinance }, b).finally(() => { if (BUILDING.get(key) === b) BUILDING.delete(key); });
  return b.done;
}
async function readAll(home, api, b) {
  const { idx, failed } = b;
  const list = b.list = await api.listOrgOrdinances(home.org, home.sidoKey);
  for (const [i, item] of list.entries()) {
    try { addOrdinance(idx, await api.getOrdinance(item.mst)); } catch { failed.push(item.name); }
    b.read = i + 1;
    if ((i + 1) % 50 === 0) await new Promise((r) => setImmediate(r));
  }
  const out = { idx, total: list.length, failed, via: 'index' };
  if (list.length && failed.length * 2 < list.length) INDEX.set(home.org, out); // 절반 넘게 못 읽은 색인은 남기지 않는다
  return out;
}

/** 키가 있을 때 — 본문검색 후보만 읽어 같은 규칙으로 확인 (전체 목록을 받지 않게) */
async function searchIndex(home, lawName, api, max = 300) {
  const cands = (await api.searchOrdinanceCandidates(lawName, homeOnly(home))).filter((c) => c.org === home.org);
  const idx = new Map();
  const failed = [];
  for (const c of cands.slice(0, max)) {
    try { addOrdinance(idx, await api.getOrdinance(c.mst)); } catch { failed.push(c.name); }
  }
  return { idx, total: cands.length, failed, via: 'search', truncated: cands.length > max || !!cands.truncated };
}

/** 색인에서 이 법(조)을 인용한 곳 → 자치법규별로 묶기 */
export function impactOf(idx, names, want) {
  const byOrd = new Map();
  const [now, ...old] = names;
  const targets = [now, ...old].map(norm);
  for (const t of targets) {
    for (const kind of ['', '시행령', '시행규칙']) {
      for (const { ord, c } of idx.get(t + kind) ?? []) {
        const g = byOrd.get(ord.link) ?? { ord, cites: [], basis: false };
        byOrd.set(ord.link, g);
        // 목적 조에 이 법(본법)이 있으면 이 법에 근거한 조례 — 조를 고르지 않았어도, 골랐어도 표시
        if (!kind && isPurpose(c.article)) g.basis = true;
        let where = [];
        if (want) {
          if (kind) continue; // 시행령·시행규칙의 조는 이 법의 조가 아니다
          const locs = c.locs.filter((l) => hits(l, want));
          if (!locs.length) continue;
          where = locs;
        } else where = c.locs;
        // 같은 문장이라도 본법ㆍ시행령은 따로, 같은 법의 다른 조는 한 줄에 모은다 — 전에는 둘째 인용이 빠졌다(대전 427곳, 2026. 12. 22.)
        const key = `${kind}|${c.article.label}|${c.context}`;
        const at = where.map((l) => (l.annex ? l.annex : locText(l)));
        const had = g.cites.find((x) => x.key === key);
        if (had) { had.where = [...new Set([...had.where, ...at])]; continue; }
        g.cites.push({
          key, article: c.article, kind, old: t !== norm(now) ? c.display ?? c.name : null, guessed: !!c.sameRef?.guessed,
          where: [...new Set(at)],
          line: oneLine(c.context),
        });
      }
    }
  }
  return [...byOrd.values()].filter((g) => g.cites.length || g.basis);
}

/** 다른 지자체 몇 곳 — 법제처 본문검색 후보를 같은 인용 읽기로 확인한다(키 없으면 건너뜀) */
async function otherRegions(home, law, want, count, api) {
  const keys = Object.keys(REGIONS).filter((k) => k !== home.sidoKey && REGIONS[k].org);
  const out = [];
  // 시·군·구면 같은 시·도의 다른 시·군·구부터, 시·도면 다른 시·도 본청
  const plan = home.level === 'sido' ? keys.map((k) => ({ region: k, scope: 'city' })) : [{ region: home.sidoKey, scope: 'all', notOrg: home.org }];
  for (const p of plan) {
    if (out.length >= count) break;
    const cands = (await api.searchOrdinanceCandidates(law.name, { region: p.region, scope: p.scope, maxPages: 1 })).filter((c) => c.org !== p.notOrg);
    const orgs = [...new Set(cands.map((c) => c.org))];
    for (const org of orgs) {
      if (out.length >= count) break;
      const idx = new Map();
      for (const c of cands.filter((x) => x.org === org).slice(0, 8)) {
        try { addOrdinance(idx, await api.getOrdinance(c.mst)); } catch { /* 한 건 못 읽어도 나머지로 */ }
      }
      const found = impactOf(idx, [law.name, law.previousName].filter(Boolean), want);
      if (found.length) out.push({ 지자체: org, 자치법규: found.slice(0, 5).map((g) => ({ 자치법규: g.ord.name, 인용_조문: [...new Set(g.cites.map((x) => x.article.label))], 원문주소: g.ord.link })), ...(found.length > 5 ? { 더_있음: `${found.length - 5}건 더 있습니다.` } : {}) });
    }
  }
  return out;
}

const DEFAULT_API = { findLaw, listOrgOrdinances, getOrdinance, searchOrdinanceCandidates, batchResult, hasKey: () => !!lawOc() };

/** 도구 본체 — api는 시험에서 가짜로 바꿔 넣는다 */
export async function ordinanceImpact(args, api = DEFAULT_API) {
  const home = homeOf(args.jurisdiction);
  // “「주차장법」 제19조”처럼 조까지 한 칸에 적은 것은 조문 칸으로 나눈다
  const [, given, inJo] = str(args.law).replace(/[「」]/g, '').trim().match(/^(.*?)(?:\s*(제\s*\d+\s*조[제\d조항호의\s]*))?$/);
  if (!given) throw new ToolError('법령 이름을 적어 주세요. 예) 주차장법, 공원녹지법(약칭도 됨)');
  const want = parseArticle(typeof args.article === 'number' ? `제${args.article}조` : str(args.article) || inJo);
  const top = clampInt(args.max_items, 30, 1, 100);
  const others = args.include_other_regions === true ? 3 : clampInt(args.include_other_regions, 0, 0, 5);
  const base = { 지자체: home.org, ...(home.note ? { 이름_읽은_방법: home.note } : {}), 찾은_법령: given, ...(want ? { 조문: want.label } : { 조문: '법 전체' }) };

  const { result, notes, failed, keyless } = await withLaw(async () => {
    // 약칭·옛 이름 풀기 — 저장본에 없는 법령이면 적은 이름 그대로 찾는다
    let law = null, about = null;
    try {
      const r = await api.findLaw(given);
      if (r?.law) {
        law = r.law;
        if (r.abbrev) about = `“${r.abbrev}”은(는) 약칭입니다. 정식 이름은 「${law.name}」입니다.`;
        else if (r.renamedFrom && lawKey(r.renamedFrom) !== lawKey(law.name)) about = `“${r.renamedFrom}”은(는) 옛 이름입니다. 지금 이름은 「${law.name}」입니다(옛 이름으로 인용한 곳도 함께 찾았습니다).`;
      }
    } catch { /* 아래에서 적은 이름으로 */ }
    if (!law) {
      law = { name: given, previousName: null };
      about = '법제처에서 이 법령 이름을 확인하지 못해 적은 이름 그대로 찾았습니다. 약칭이면 정식 이름으로 다시 불러 주세요.';
    }
    const names = [law.name, law.previousName, ...(law.name !== given && lawKey(given) !== lawKey(law.name) ? [given] : [])].filter(Boolean);
    // 키가 있으면 본문검색 후보만, 없거나 검색이 막히면 저장본 전체 색인
    let src;
    if (api.hasKey()) { try { src = await searchIndex(home, law.name, api); } catch { src = null; } }
    if (!src) src = await buildIndex(home, api);
    let groups = impactOf(src.idx, names, want);
    // 법에 없는 조를 물으면 그렇다고 알리고, 그 조를 인용하지 않은 자치법규는 늘어놓지 않는다(2026. 12. 23.)
    if (want && law.articles?.length && !law.articles.some((a) => a.jo === want.jo && (a.joSub || 0) === (want.joSub || 0))) {
      const last = law.articles.reduce((m, a) => Math.max(m, a.jo || 0), 0);
      about = [about, `「${law.name}」에는 제${want.jo}조${want.joSub ? `의${want.joSub}` : ''}가 없습니다(제${last}조까지 있음). 조 번호를 확인하세요. 아래는 이 번호로 인용한 자치법규만입니다.`].filter(Boolean).join(' ');
      groups = groups.filter((g) => g.cites.length);
    } else if (want && (want.hang || want.ho) && law.structure) {
      // 조는 있는데 그 항ㆍ호가 없거나 삭제된 것도 알린다 — 전에는 조 전체를 인용한 곳만 말없이 내주었다(2026. 12. 26.)
      const t = locIssue(law, want);
      if (t === 'missingPart') about = [about, `「${law.name}」에 ${want.label}${want.ho ? '가' : '이'} 없습니다. ${rangeOf(law, want, t)} 번호를 확인하세요. 아래는 그 조를 통째로 인용했거나 이 번호로 인용한 자치법규입니다.`].filter(Boolean).join(' ');
      else if (t === 'deletedPart') about = [about, `「${law.name}」 ${want.label}${want.ho ? '는' : '은'} 삭제되었습니다. 아래는 그 조를 통째로 인용했거나 이 번호로 인용한 자치법규입니다.`].filter(Boolean).join(' ');
    }
    let more = [];
    if (others) { try { more = await otherRegions(home, law, want, others, api); } catch { more = null; } }
    return { law, about, src, groups, more };
  });
  if (failed) return { ...base, 결과: `자치법규를 읽지 못했습니다. ${failed}`, ...noteOf(notes) };
  const { law, about, src, groups, more } = result;
  if (!src.total) return { ...base, 결과: '이 지자체의 자치법규 목록을 받지 못했습니다.', ...noteOf(notes) };

  // 근거(위임) 조례 먼저, 그다음 인용 곳 수, 이름
  groups.sort((a, b) => b.basis - a.basis || b.cites.length - a.cites.length || a.ord.name.localeCompare(b.ord.name, 'ko'));
  const shown = groups.slice(0, top).map((g) => ({
    자치법규: g.ord.name,
    구분: g.ord.kind,
    시행일: dot(g.ord.effective),
    ...(g.basis ? { 위임_조례: '목적 조에 이 법을 적은 자치법규(이 법에 근거해 만든 것으로 보임)' } : {}),
    인용: g.cites.slice(0, 10).map((x) => ({
      조문: x.article.label + (x.article.title ? `(${x.article.title})` : ''),
      인용한_곳: x.kind ? `「${law.name} ${x.kind}」${x.where.length ? ' ' + x.where.join(', ') : ''}` : x.where.length ? x.where.join(', ') : '법 이름만(조 번호 없음)',
      ...(x.kind ? { 갈래: `${x.kind} 인용` } : {}),
      ...(x.old ? { 알림: `옛 이름 「${x.old}」로 인용` } : {}),
      ...(x.guessed ? { 확인: '“같은 법”이 가리키는 법령을 짐작한 인용입니다. 원문을 확인하세요.' } : {}),
      문장: x.line,
    })),
    ...(g.cites.length > 10 ? { 인용_더_있음: `${g.cites.length - 10}곳 더 있습니다.` } : {}),
    ...(!g.cites.length && want ? { 알림: `${want.label}를 직접 인용한 곳은 없지만 목적 조에 이 법이 있습니다.` } : {}),
    원문주소: g.ord.link,
  }));

  // 위임 공백(아직 안 정한 것)과 이미 정한 위임 — 저장된 검진 결과
  let gapPart = {};
  const r = api.batchResult(home.org);
  if (r) {
    const k = new Set([law.name, law.previousName].filter(Boolean).map(lawKey));
    const sameJo = (label) => { if (!want) return true; const m = String(label).match(/^제(\d+)조(?:의(\d+))?/); return !!m && +m[1] === want.jo && +(m[2] || 0) === want.joSub; };
    const gaps = (r.gaps ?? []).filter((g) => k.has(lawKey(g.law)) && sameJo(g.label));
    const covered = (r.covered ?? []).map((x) => String(x).split('|')).filter(([l, label]) => k.has(lawKey(l)) && sameJo(label));
    gapPart = {
      위임_공백: gaps.slice(0, 20).map((g) => ({
        조문: g.label, 조_제목: g.title || null, 위임_문장: oneLine(g.sentence, 200),
        ...(g.optional ? { 갈래: '필요할 때 정하는 위임(조건부)' } : {}),
        원문주소: g.link || null,
      })),
      ...(gaps.length > 20 ? { 위임_공백_더_있음: `${gaps.length - 20}건 더 있습니다.` } : {}),
      이미_정한_위임: covered.map(([, label]) => label),
      위임_자료_기준일: dot(r.dataTo ?? r.date),
    };
  } else gapPart = { 위임_공백: null, 위임_알림: '이 지자체의 저장된 검진 결과가 없어 위임 공백은 보지 못했습니다.' };

  const missed = src.failed.length, read = src.total - missed; // 못 읽은 것이 있으면 ‘없음’이라 하지 않는다(2026. 12. 24.)
  const cites = groups.reduce((n, g) => n + g.cites.length, 0);
  return {
    ...base,
    법령: law.name,
    ...(about ? { 알림: about } : {}),
    찾은_방법: missed * 10 > src.total ? `${src.via === 'search' ? '법제처 본문검색 후보' : '자치법규'} ${src.total}건 가운데 ${read}건만 읽어 인용을 확인` : src.via === 'search' ? `법제처 본문검색 후보 ${src.total}건을 읽어 인용을 확인` : `자치법규 ${src.total}건 전체를 읽어 인용을 확인${missed ? `(${missed}건은 읽지 못함)` : ''}`,
    ...(src.failed.length ? { 읽지_못한_자치법규: `${src.failed.length}건 (${src.failed.slice(0, 5).join(', ')}${src.failed.length > 5 ? ' 등' : ''})` } : {}),
    ...(src.truncated ? { 잘림: '본문검색 후보가 많아 일부만 확인했습니다. 빠진 조례가 있을 수 있습니다.' } : {}),
    영향받는_자치법규_수: groups.length,
    인용한_곳_수: cites,
    위임_조례_수: groups.filter((g) => g.basis).length,
    자치법규: shown,
    ...(groups.length > shown.length ? { 더_있음: `${groups.length - shown.length}건 더 있습니다. max_items를 늘려 다시 불러 주세요.` } : {}),
    ...(!groups.length ? { 결과: missed ? `확인하지 못했습니다. ${src.total}건 가운데 ${missed}건을 읽지 못해, 인용한 자치법규가 없다고 할 수 없습니다.` : want ? `${want.label}를 인용한 자치법규를 찾지 못했습니다. 조를 빼고 법 전체로 찾아보세요.` : '이 법을 인용한 자치법규를 찾지 못했습니다.' } : {}),
    ...gapPart,
    ...(others ? (more === null || (keyless && !more.length)
      ? { 다른_지자체: null, 다른_지자체_알림: '다른 지자체는 법제처 키(LAW_OC)가 있어야 찾습니다.' }
      : { 다른_지자체: more }) : {}),
    ...noteOf(notes),
    주의: '글자 규칙으로 찾은 인용입니다. 실제 영향은 개정 내용과 조문을 대조해 판단하세요. 법률 자문이 아닙니다.',
  };
}

export const IMPACT_TOOL = {
  name: 'ordinance_impact',
  description: '법령(또는 그 조·항)이 바뀔 때 우리 지자체 자치법규 가운데 영향받는 곳을 찾는 영향 지도. “○○법 제N조가 바뀌면 우리 조례 어디를 봐야 하나?”라는 질문에 쓴다. 그 법(조)을 인용한 자치법규·조문·인용 문장·원문 주소, 목적 조에 그 법을 적은 위임 조례 표시, 그 법을 근거로 한 위임 공백(아직 정하지 않은 것)을 돌려준다. 법제처 키가 없으면 저장본으로 찾는다.',
  inputSchema: {
    type: 'object',
    properties: {
      law: { type: 'string', description: '법령 이름. 약칭·옛 이름도 됨. 예) 주차장법, 공원녹지법, 주차장법 시행령' },
      article: { type: 'string', description: '조·항 (선택). 비우면 법 전체. 예) 제14조, 제14조제2항, 제5조의2' },
      jurisdiction: { type: 'string', description: '지자체 이름. 줄임말도 됨. 예) 대전광역시, 대전 서구, 경기도 수원시' },
      include_other_regions: { type: 'integer', description: '다른 지자체도 몇 곳 보여 줄지 (선택, 0~5, 기본 0). 법제처 키가 있어야 찾는다.', minimum: 0, maximum: 5 },
      max_items: { type: 'integer', description: '자치법규를 몇 건까지 보일지 (기본 30, 최대 100)', minimum: 1, maximum: 100 },
    },
    required: ['law', 'jurisdiction'],
  },
  run: (args) => ordinanceImpact(args),
};
