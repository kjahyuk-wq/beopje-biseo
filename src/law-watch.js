/**
 * 법령 개정 감시 — 알림판 ‘법이 바뀌었습니다’ 칸 (서버 AI 없음)
 * 새벽 예약 검진이 끝나면 최근 30일에 시행된 법령 가운데 우리 자치법규가 인용한 것을 골라 영향 큰 순으로 둔다.
 * 고르고 줄 세우는 일은 MCP 도구 recent_law_changes(src/mcp/changes.js)를 그대로 쓰고, 여기서는 화면에 맞는 꼴로 줄여 파일로 둔다.
 * 정비안·개정안은 미리 만들지 않는다 — 담당자가 단추를 누를 때만 만든다(2026. 12. 11. 사용자 결정).
 *
 * 파일: out/law-watch/<기관>.json — 그 검진 날짜(checkupDay)와 오늘(day)이 맞으면 다시 계산하지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { recentLawChanges } from './mcp/changes.js';
import { batchResult } from './checkup/stats.js';
import { kstToday, ROOT, writeWhole } from './config.js';

export const WATCH_DIR = process.env.LAW_WATCH_DIR || path.join(ROOT, 'out', 'law-watch');
export const WATCH_DAYS = 30;
const safe = (s) => String(s).replace(/[\\/:*?"<>|]/g, '_');
export const watchFile = (org, dir = WATCH_DIR) => path.join(dir, `${safe(org)}.json`);

/** 2026. 11. 13. → 2026-11-13 */
const iso = (d) => { const m = String(d ?? '').match(/(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\./); return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null; };
/** 판단 글 → 1 고쳐야 함, 2 확인, 3 대조(우리 판단)·참고 */
const levelOf = (v) => (/^고칠 필요/.test(v ?? '') ? 1 : /^확인 필요/.test(v ?? '') ? 2 : 3);
const RENAMED = /법령 이름이 바뀌었는데 옛 이름으로/;

/** 검진 항목 한 줄 → 무엇이 바뀌었는지 */
function whatOf(L) {
  const items = L.검진_항목 ?? [];
  const hits = L.바뀐_조를_인용한_곳 ?? [];
  const parts = [];
  if (L.시행_예정) parts.push(`${L.시행_예정}${L.바뀔_이름 ? `, 이름이 「${L.바뀔_이름}」으로 바뀝니다` : ''}.`);
  if (items.length && items.every((x) => RENAMED.test(x.문제))) parts.push(`법령 이름이 바뀌었습니다${L.옛_이름으로_인용?.length ? `. 옛 이름 「${L.옛_이름으로_인용[0]}」으로 적혀 있습니다` : ''}.`);
  else if (items.length) parts.push((items.find((x) => x.칸 === '고쳐야 할 것') ?? items.find((x) => x.칸 === '확인이 필요한 것') ?? items[0]).문제);
  if (hits.length) {
    // 몇 곳인지는 다섯 건으로 자르기 전 수로 센다
    const laws = [...new Set(hits.map((h) => h.인용한_조))].slice(0, 3);
    parts.push(`바뀐 조(${laws.join(', ')})를 인용한 곳이 ${L.바뀐_조를_인용한_곳_수 ?? hits.length}곳 있습니다.`);
  }
  parts.push(...(L.알림 ?? []));
  if (!parts.length || (parts.length === 1 && L.시행_예정)) parts.push(L.판단 ?? '');
  return parts.join(' ');
}

/** 다 보지 못한 것 — [{ what, count, names }] (없으면 null) */
const UNCHECKED = [['바뀐_조를_대조하지_못한_법령', '바뀐 조문을 대조하지 못한 법령'], ['인용한_곳을_다_찾지_못한_법령', '인용한 곳을 다 찾지 못한 법령'], ['조례_위임을_보지_못한_새_법', '조례에 맡긴 것이 있는지 보지 못한 새 법'], ['읽지_못한_자치법규', '읽지 못한 자치법규']];
const uncheckedOf = (u) => {
  const list = u ? UNCHECKED.filter(([k]) => u[k]).map(([k, what]) => ({ what, count: u[k].건수 ?? null, names: u[k].이름 ?? [] })) : [];
  return list.length ? list : null;
};

/** recent_law_changes 응답 → 화면 꼴 */
export function shapeWatch(r, { org, day, checkupDay }) {
  const laws = (r.법령 ?? []).map((L) => {
    const items = (L.검진_항목 ?? []).map((x) => ({ ord: x.자치법규, at: x.조문, box: x.칸, prob: x.문제, todo: x.이렇게_하세요 }));
    return {
      name: L.법령,
      old: L.옛_이름으로_인용 ?? [],
      eff: iso(L.시행일),
      future: !!L.시행_예정,
      nextName: L.바뀔_이름 ?? null,
      kind: L.개정_구분 ?? null,
      level: levelOf(L.판단),
      verdict: L.판단,
      what: whatOf(L),
      ords: (L.영향받는_자치법규 ?? []).map((g) => ({ name: g.자치법규, at: g.인용_조문 ?? [], link: g.원문주소 })),
      // 웹 화면에는 MCP 도구 이름(ordinance_impact)을 보이지 않는다
      ordsMore: L.자치법규_더_있음 ? L.자치법규_더_있음.replace(/ *ordinance_impact로.*$/, ' 위 우리 조문 목록에서 모두 볼 수 있습니다.') : null,
      counts: L.건강검진 ?? {},
      renamedOnly: items.length > 0 && items.every((x) => RENAMED.test(x.prob)),
      items,
      changed: (L.바뀐_조문 ?? []).map((a) => ({ label: a.조문, title: a.제목 ?? '', kind: a.바뀜, before: a.전, after: a.후 })),
      changedMore: L.바뀐_조문_더_있음 ?? null,
      changedNote: L.바뀐_조문_알림 ?? null,
      hits: (L.바뀐_조를_인용한_곳 ?? []).map((h) => ({ ord: h.자치법규, at: h.조문, law: h.인용한_조, link: h.원문주소 })),
      fresh: L.최근_검진에서_새로_생긴_곳 ?? null,
      link: L.원문주소,
    };
  });
  return {
    org, day, checkupDay, days: WATCH_DAYS,
    period: r.기간 ?? null,
    inForce: r.기간에_시행된_법령_수 ?? 0,
    upcoming: r.시행_예정_법령_수 ?? 0,
    cited: r.우리가_인용한_법령_수 ?? 0,
    toFix: r.고칠_필요_있음 ?? 0,
    laws,
    rest: (r.나머지 ?? []).map((x) => ({ name: x.법령, eff: iso(x.시행일), ...(x.시행_예정 ? { future: true } : {}), ...(x.바뀐_조_대조 ? { undone: !/^바뀐 조를/.test(x.바뀐_조_대조) } : {}), ords: x.영향받는_자치법규_수, items: x.검진_항목_수 })),
    unchecked: uncheckedOf(r.확인하지_못한_것), // “영향이 없다”와 “보지 못했다”는 다르다 — 화면에도 그대로 보인다(2026. 12. 22.)
    note: r.결과 ?? null,
    stale: r.알림 ?? null,
    listNote: (r.목록_알림 ?? []).join(' ') || null,
  };
}

/** 저장해 둔 것 — 오늘·그 검진 날짜와 맞을 때만 */
export function readWatch(org, { dir = WATCH_DIR, day = kstToday(), checkupDay } = {}) {
  try {
    const w = JSON.parse(fs.readFileSync(watchFile(org, dir), 'utf8'));
    if (w.day !== day) return null;
    if (checkupDay && w.checkupDay !== checkupDay) return null;
    return w;
  } catch { return null; }
}

/** 그 기관 검진 결과의 날짜(없으면 null) */
export function checkupDayOf(org, find = batchResult) {
  try { const r = find(org); return r ? (r.judgedAt ?? r.date ?? null)?.slice(0, 10) ?? null : null; } catch { return null; }
}

/** 계산해서 파일로 — 법제처 신구법 비교를 법령 열 개쯤 부르므로 1분 안팎 */
export async function buildWatch(org, { dir = WATCH_DIR, run = recentLawChanges, day = kstToday(), checkupDay = checkupDayOf(org) } = {}) {
  const r = await run({ jurisdiction: org, days: WATCH_DAYS, max_laws: 10, max_items: 5 });
  const w = shapeWatch(r, { org, day, checkupDay });
  fs.mkdirSync(dir, { recursive: true });
  writeWhole(watchFile(org, dir), JSON.stringify(w));
  return w;
}
