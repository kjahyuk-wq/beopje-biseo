/**
 * MCP 도구 recent_law_changes — 바뀐 법령 알림 (읽기 전용, 서버 AI 없음)
 * “지난 30일 동안 개정·시행된 법령 가운데 우리 조례가 인용한 것은? 어디를 봐야 하나?”
 *
 * 자료 (새로 판정하지 않고 있는 것을 잇는다)
 *   바뀐 법령     저장된 검진 결과(out/stats, src/checkup/stats.js batchResult)의 lawVersions — 검진 때 본 법령마다 현행 판의 시행일.
 *                시행일이 기간 안인 것이 그 기간에 개정·시행된 법령이다(법제처 조회 없음).
 *   인용한 곳     영향 지도와 같은 역방향 색인(src/mcp/impact.js buildIndex·impactOf).
 *   고칠 필요     건강검진 판정(src/report/checkup-items.js checkupItems)을 그 법령 항목만 골라 같은 칸으로.
 *   새로 생긴 곳  알림판 ‘바뀐 것’(src/checkup/history.js weeklyChanges)을 같은 기간으로.
 *   바뀐 조문     법제처 신구법 비교(src/law/api.js getOldAndNew) — 보여 줄 법령만 부른다. 못 받으면 빼고 알린다.
 * 법령이 많으면 영향 큰 순(고쳐야 할 것 → 확인이 필요한 것 → 바뀐 조를 인용한 곳 → 인용한 자치법규 수)으로 자른다.
 * 내보내지 않는 것: 담당 부서, 작업 기록, 설정 파일 값.
 */
import { lawKey, getOldAndNew } from '../law/api.js';
import { batchResult } from '../checkup/stats.js';
import { weeklyChanges } from '../checkup/history.js';
import { checkupItems } from '../report/checkup-items.js';
import { BUCKET_UI } from '../report/checkup-items-view.js';
import { kstToday } from '../config.js';
import { buildIndex, impactOf } from './impact.js';
import { ToolError, str, clampInt, dot, homeOf, withLaw, noteOf } from './common.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (day, n) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const cut = (s, n = 300) => { const t = String(s ?? '').replace(/[ \t]+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
const lawLink = (name) => `https://www.law.go.kr/법령/${encodeURIComponent(name)}`;
const boxOf = (x) => (x.fold ? 4 : x.bucket);

/**
 * 기간 안에 시행된 법령 — lawVersions { 이름(띄어쓰기 없음): { v: 'm…', eff } } 에서 법령(m)만.
 * 옛 이름과 지금 이름이 같은 판(v)을 가리키면 한 법령으로 묶는다 → [{ keys: [이름 열쇠…], eff }]
 */
export function changedLaws(r, from, to) {
  const byV = new Map();
  for (const [key, v] of Object.entries(r?.lawVersions ?? {})) {
    if (!/^m/.test(String(v?.v ?? '')) || !v.eff || v.eff < from || v.eff > to) continue;
    const g = byV.get(v.v) ?? { keys: [], eff: v.eff };
    if (!g.keys.includes(lawKey(key))) g.keys.push(lawKey(key));
    byV.set(v.v, g);
  }
  return [...byV.values()];
}

/** 그 법령의 건강검진 항목 — 인용 오류·위임 공백·훈령 인용 가운데 이 법령 것만 골라 같은 판정 함수로 */
function itemsOf(r, keys) {
  const mine = (x) => keys.includes(lawKey(x.law));
  return checkupItems({
    issues: (r.issues ?? []).filter(mine), gaps: (r.gaps ?? []).filter(mine),
    ...(r.directives && !r.directives.error ? { directives: { issues: (r.directives.issues ?? []).filter(mine) } } : {}),
  });
}

/** 바뀐 조문 한 줄 — 신설·삭제·개정 */
const changeKind = (a) => (!a.old ? '신설' : /^\s*제\d+조(?:의\d+)?\s*삭제/.test(a.new) || /^\s*(?:제\d+조(?:의\d+)?\s*)?삭제\s*<[^>]*>\s*$/.test(a.new) ? '삭제' : '개정');

/** 법령 하나 → 응답 (detail: 바뀐 조문까지 받아 온 것) */
function lawOut(L, { per }) {
  const n = (b) => L.items.filter((x) => boxOf(x) === b).reduce((m, x) => m + x.n, 0);
  return {
    법령: L.name,
    ...(L.old.length ? { 옛_이름으로_인용: L.old } : {}),
    시행일: dot(L.eff),
    ...(L.diff?.after?.kind ? { 개정_구분: L.diff.after.kind } : {}),
    판단: L.verdict,
    영향받는_자치법규_수: L.groups.length,
    건강검진: { [BUCKET_UI[1].title]: n(1), [BUCKET_UI[2].title]: n(2), [BUCKET_UI[3].title]: n(3) },
    ...(L.diff ? {
      바뀐_조문: L.diff.articles.slice(0, per).map((a) => ({ 조문: a.label, ...(a.title ? { 제목: a.title } : {}), 바뀜: changeKind(a), 전: cut(a.old) || null, 후: cut(a.new) || null })),
      ...(L.diff.articles.length > per ? { 바뀐_조문_더_있음: `${L.diff.articles.length - per}개 조 더 있습니다.` } : {}),
      바뀐_조를_인용한_곳: L.hit.slice(0, per).map((h) => ({ 자치법규: h.ord.name, 조문: h.at, 인용한_조: h.law, 원문주소: h.ord.link })),
      ...(L.hit.length > per ? { 인용한_곳_더_있음: `${L.hit.length - per}곳 더 있습니다.` } : {}),
    } : { 바뀐_조문: null, 바뀐_조문_알림: L.diffNote }),
    영향받는_자치법규: L.groups.slice(0, per).map((g) => ({
      자치법규: g.ord.name,
      인용_조문: [...new Set(g.cites.map((c) => c.article.label))].slice(0, 10),
      ...(g.basis ? { 위임_조례: '목적 조에 이 법을 적은 자치법규' } : {}),
      원문주소: g.ord.link,
    })),
    ...(L.groups.length > per ? { 자치법규_더_있음: `${L.groups.length - per}건 더 있습니다. ordinance_impact로 이 법령을 넣어 보세요.` } : {}),
    ...(L.items.length ? {
      검진_항목: L.items.slice(0, per).map((x) => ({ 자치법규: x.group.name, 조문: x.where || null, 칸: BUCKET_UI[boxOf(x)].title, 문제: x.prob, 이렇게_하세요: x.todo })),
    } : {}),
    ...(L.fresh ? { 최근_검진에서_새로_생긴_곳: { 곳수: L.fresh.places, 까닭: L.fresh.reason } } : {}),
    원문주소: lawLink(L.name),
  };
}

const DEFAULT_API = { batchResult, buildIndex, getOldAndNew, weeklyChanges, today: kstToday };

/** 도구 본체 — api는 시험에서 가짜로 바꿔 넣는다 */
export async function recentLawChanges(args, api = DEFAULT_API) {
  const home = homeOf(args.jurisdiction);
  const today = api.today();
  const since = str(args.since);
  if (since && !DAY.test(since)) throw new ToolError(`since는 YYYY-MM-DD로 적어 주세요: “${since}”`);
  const days = clampInt(args.days, 30, 1, 365);
  const from = since || addDays(today, -days);
  const top = clampInt(args.max_laws, 10, 1, 30);
  const per = clampInt(args.max_items, 5, 1, 20);
  const only = str(args.law).replace(/^「|」$/g, '');
  const r = api.batchResult(home.org);
  if (!r) throw new ToolError(`“${home.org}”의 검진 결과가 저장본에 없습니다. 건강검진을 한 번 돌린 뒤 다시 불러 주세요.`);
  const base = { 지자체: home.org, ...(home.note ? { 이름_읽은_방법: home.note } : {}), 기간: `${dot(from)} ~ ${dot(today)}`, 검진일: dot(r.judgedAt ?? r.date) };
  if (!r.lawVersions) return { ...base, 결과: '이 검진 결과에는 법령 시행일 기록이 없어 바뀐 법령을 고르지 못했습니다. 건강검진을 다시 돌려 주세요.' };

  let changed = changedLaws(r, from, today);
  if (only) changed = changed.filter((c) => c.keys.some((k) => k.includes(lawKey(only))));
  const { result, notes, failed } = await withLaw(async () => {
    const src = await api.buildIndex(home);
    const byKey = new Map();
    for (const [k, list] of src.idx) byKey.set(lawKey(k), list);
    // 그 기간 알림판 ‘바뀐 것’ — 법령별로 새로 생긴 곳
    let week = null;
    try { week = api.weeklyChanges(home.org, { window: since ? Math.max(1, Math.round((Date.parse(today) - Date.parse(from)) / 864e5)) : days }); } catch { week = null; }
    const freshBy = new Map((week?.has ? week.groups : []).map((g) => [lawKey(g.law), g]));
    const laws = [];
    for (const c of changed) {
      // 옛 이름으로 인용한 법령 — 지금 이름(검진의 ‘이름 바뀜’ 판정)을 앞에 두고, 바뀐 조문도 지금 이름으로 찾는다
      const now = (r.issues ?? []).find((x) => c.keys.includes(lawKey(x.law)) && x.type === 'renamed' && x.current)?.current ?? null;
      const keys = now ? [lawKey(now), ...c.keys.filter((k) => k !== lawKey(now))] : c.keys;
      const idx = new Map(keys.map((k) => [k, byKey.get(k) ?? []]));
      const entries = keys.flatMap((k) => idx.get(k));
      const items = itemsOf(r, keys);
      if (!entries.length && !items.length) continue; // 우리 자치법규가 인용하지 않은 법령
      const named = (r.issues ?? []).concat(r.gaps ?? []).find((x) => keys.includes(lawKey(x.law)));
      const name = now ?? (idx.get(keys[0])[0]?.c.display ?? entries[0]?.c.display ?? named?.law ?? keys[0]);
      const old = now ? [...new Set(entries.filter((e) => lawKey(e.c.name) !== keys[0]).map((e) => e.c.display))] : [];
      const groups = impactOf(idx, keys, null).map((g) => ({ ...g, cites: g.cites.filter((x) => !x.kind) })).filter((g) => g.cites.length || g.basis);
      groups.sort((a, b) => b.basis - a.basis || b.cites.length - a.cites.length || a.ord.name.localeCompare(b.ord.name, 'ko'));
      const fresh = keys.map((k) => freshBy.get(k)).filter(Boolean);
      laws.push({
        eff: c.eff, keys, name, old, renamed: !!now, idx, groups, items, hit: [],
        fresh: fresh.length ? { places: fresh.reduce((m, g) => m + g.places, 0), reason: fresh.map((g) => g.reason).join(' · ') } : null,
      });
    }
    const n = (L, b) => L.items.filter((x) => boxOf(x) === b).reduce((m, x) => m + x.n, 0);
    const rank = (a, b) => n(b, 1) - n(a, 1) || n(b, 2) - n(a, 2) || b.hit.length - a.hit.length || b.groups.length - a.groups.length || a.name.localeCompare(b.name, 'ko');
    laws.sort(rank);
    // 보여 줄 만큼만 바뀐 조문을 받는다 (법제처 조회는 이것뿐)
    for (const L of laws.slice(0, top)) {
      try {
        const d = await api.getOldAndNew(L.name);
        if (!d) L.diffNote = '법제처 신구법 비교에서 이 법령을 찾지 못했습니다.';
        else if (d.after?.effective && d.after.effective !== L.eff) L.diffNote = `법제처 신구법 비교의 최근 개정(${dot(d.after.effective)} 시행)이 이 시행일과 달라 싣지 않았습니다. 원문주소에서 연혁을 보세요.`;
        else L.diff = d;
      } catch { L.diffNote = '바뀐 조문을 받지 못했습니다(법제처 연결 또는 인증키 필요).'; }
      if (L.diff) {
        for (const a of L.diff.articles.filter((x) => x.jo)) {
          for (const g of impactOf(L.idx, L.keys, { jo: a.jo, joSub: a.joSub || 0, hang: 0, ho: 0 })) {
            for (const x of g.cites.filter((y) => !y.kind)) {
              if (!L.hit.some((h) => h.ord.link === g.ord.link && h.at === x.article.label && h.law === a.label)) L.hit.push({ ord: g.ord, at: x.article.label, law: a.label });
            }
          }
        }
      }
      L.verdict = n(L, 1) ? '고칠 필요 있음 — 건강검진에서 고쳐야 할 것으로 판정'
        : n(L, 2) ? '확인 필요 — 건강검진에서 확인이 필요한 것으로 판정'
          : L.hit.length ? '바뀐 조를 인용한 곳 있음 — 개정 내용과 조례 문장을 대조하세요(우리 판단)'
            : L.diff ? '바뀐 조를 직접 인용한 곳이 없어 급하지 않아 보임(우리 판단)'
              : '건강검진 문제 없음. 바뀐 조문을 받지 못해 인용 대조는 못 함';
    }
    // 바뀐 조를 받은 뒤 다시 줄 세운다 (받지 않은 법령은 그대로 뒤에)
    const shown = laws.slice(0, top).sort(rank);
    return { laws, shown };
  });
  if (failed) return { ...base, 결과: `자치법규를 읽지 못했습니다. ${failed}`, ...noteOf(notes) };
  const { laws, shown } = result;
  const rest = laws.slice(top);
  const stale = (r.judgedAt ?? r.date) < today;
  return {
    ...base,
    ...(only ? { 거른_말: only } : {}),
    기간에_시행된_법령_수: changed.length,
    우리가_인용한_법령_수: laws.length,
    고칠_필요_있음: laws.filter((L) => L.items.some((x) => boxOf(x) === 1)).length,
    법령: shown.map((L) => lawOut(L, { per })),
    ...(rest.length ? {
      나머지: rest.slice(0, 50).map((L) => ({ 법령: L.name, 시행일: dot(L.eff), 영향받는_자치법규_수: L.groups.length, 검진_항목_수: L.items.reduce((m, x) => m + x.n, 0) })),
      더_있음: `영향 큰 순으로 ${shown.length}개만 자세히 보였습니다. max_laws를 늘리거나 law에 법령 이름을 넣어 보세요.${rest.length > 50 ? ` 나머지 목록도 50개만 실었습니다(모두 ${rest.length}개).` : ''}`,
    } : {}),
    ...(!laws.length ? { 결과: '이 기간에 시행된 법령 가운데 우리 자치법규가 인용한 것을 찾지 못했습니다.' } : {}),
    보는_법: '시행일은 검진 때 본 현행 판 기준입니다. 판단에 “우리 판단”이 붙은 것은 글자 규칙으로 인용을 맞댄 것이고, 나머지는 건강검진 판정 그대로입니다. 법령 하나를 깊게 보려면 ordinance_impact를 쓰세요.',
    ...(stale ? { 알림: `검진일(${dot(r.judgedAt ?? r.date)}) 뒤에 시행된 법령은 다음 검진 뒤에 나옵니다.` } : {}),
    ...noteOf(notes),
    주의: '자동 점검 결과이며 법률 자문이 아닙니다. 고치기 전에 개정 법령 원문과 조례를 대조하세요.',
  };
}

export const CHANGES_TOOL = {
  name: 'recent_law_changes',
  description: '바뀐 법령 알림. “최근 한 달 동안 바뀐 법령 가운데 우리 조례에 영향 있는 것은?”이라는 질문에 쓴다. 기간 안에 개정·시행된 법령 가운데 우리 자치법규가 인용한 것을 영향 큰 순으로, 법령마다 영향받는 조례·조문, 바뀐 조문(전·후), 고칠 필요가 있는지(건강검진 판정)를 돌려준다. 저장된 검진 결과로 고르고 바뀐 조문만 법제처에서 받는다. 서버 AI는 쓰지 않는다.',
  inputSchema: {
    type: 'object',
    properties: {
      jurisdiction: { type: 'string', description: '지자체 이름. 줄임말도 됨. 예) 대전광역시, 대전 서구' },
      days: { type: 'integer', description: '오늘부터 며칠 전까지 (기본 30, 최대 365)', minimum: 1, maximum: 365 },
      since: { type: 'string', description: '이날부터 (선택, YYYY-MM-DD). 넣으면 days 대신 쓴다' },
      law: { type: 'string', description: '이 이름이 든 법령만 (선택). 예) 건축법' },
      max_laws: { type: 'integer', description: '자세히 보일 법령 수 (기본 10, 최대 30)', minimum: 1, maximum: 30 },
      max_items: { type: 'integer', description: '법령마다 조례·조문을 몇 건까지 (기본 5, 최대 20)', minimum: 1, maximum: 20 },
    },
    required: ['jurisdiction'],
  },
  run: (args) => recentLawChanges(args),
};
