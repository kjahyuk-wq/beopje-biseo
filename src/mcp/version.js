/**
 * MCP 도구 applicable_version — 시점별 적용 법령 (읽기 전용)
 * “2024년 3월 처분 당시 이 조례 제12조와 과태료 기준은?” — 연혁에서 기준일에 시행 중이던 판을 골라 그 조문을 돌려준다.
 *
 * 자료 (새로 조회 규칙을 만들지 않고 기존 것을 쓴다)
 *   법령     src/law/api.js findLaw(약칭·옛 이름 풀기) → pastVersions(지난 판) · upcomingVersions(시행 예정 판) · loadVersion(판 본문)
 *            — 건강검진의 연혁 대조(src/checkup/index.js pastName)가 쓰는 것과 같다. 판 본문의 조별 시행일·부칙은 loadLaw가 담는다.
 *   자치법규 searchOwnOrdinances(이름 찾기) → ordinanceVersions(연혁, 옛 기관 이름 찾기와 같은 것) · getOrdinance(판 본문)
 *            조별 시행일은 부칙에서 읽는다(src/checkup/index.js addendaStarts).
 *   법제처 키가 없으면 저장본에 있는 판만 쓴다 — 저장본에는 대개 현행 판뿐이라, 기준일이 현행 시행일보다 앞이면 “저장본에 없음”으로 안내한다.
 * 내보내지 않는 것: 담당 부서·소관 부처 연락처, 작업 기록, 설정 파일 값.
 */
import { findLaw, pastVersions, upcomingVersions, loadVersion, searchOwnOrdinances, ordinanceVersions, getOrdinance, lawKey } from '../law/api.js';
import { addendaStarts } from '../checkup/index.js';
import { kstToday } from '../config.js';
import { resolveHome } from '../home.js';
import { ToolError, str, clampInt, dot, homeOf, withLaw, noteOf } from './common.js';

const pad = (n) => String(n).padStart(2, '0');
export const validDay = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };

/**
 * 기준일 읽기 — 2024-03-15, 2024.3.15., 2024. 3. 15., 2024년 3월 15일, 20240315. 달까지만(2024-03, 2024년 3월)이면 그달 1일로 보고 monthOnly
 * @returns { day: 'YYYY-MM-DD', monthOnly }
 */
export function parseDay(input) {
  const s = str(input);
  if (!s) throw new ToolError('기준일을 적어 주세요. 예) 2024-03-15, 2024년 3월 15일');
  let m = s.match(/^(\d{4})\s*(?:[-./년]\s*)(\d{1,2})\s*(?:[-./월]\s*)(\d{1,2})\s*(?:일자?|\.)?\s*(?:\([월화수목금토일]\))?$/) ?? s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    if (!validDay(y, mo, d)) throw new ToolError(`없는 날짜입니다: “${s}”`);
    return { day: `${y}-${pad(mo)}-${pad(d)}`, monthOnly: false };
  }
  m = s.match(/^(\d{4})\s*(?:[-./년]\s*)(\d{1,2})\s*(?:월|\.)?$/);
  if (m && +m[2] >= 1 && +m[2] <= 12) return { day: `${m[1]}-${pad(+m[2])}-01`, monthOnly: true };
  throw new ToolError(`기준일을 읽지 못했습니다: “${s}”. 2024-03-15처럼 적어 주세요.`);
}

/** 판 목록에서 기준일에 시행 중이던 판과 그다음 판 — 같은 시행일이면 나중에 공포한 것 */
export function pickVersion(versions, day) {
  const sorted = [...versions].filter((v) => v.effective).sort((a, b) => b.effective.localeCompare(a.effective) || String(b.promulgated ?? '').localeCompare(String(a.promulgated ?? '')));
  const chosen = sorted.find((v) => v.effective <= day) ?? null;
  const next = chosen ? sorted.filter((v) => v.effective > chosen.effective).at(-1) ?? null : sorted.at(-1) ?? null;
  const prev = chosen ? sorted.find((v) => v.effective < chosen.effective) ?? null : null;
  return { chosen, next, prev, first: sorted.at(-1) ?? null };
}

const dayBefore = (ymd) => { const t = new Date(ymd + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };

// 경과규정·적용례 문장 — “종전의 규정에 따른다”, “이 조례 시행 전에 … 한 행위”, “이 법 시행 당시 …”
const TRANSIT = /종전의?\s*(?:규정|예|조례|규칙|법|기준|부과기준)|시행\s*(?:전|당시|이전)|경과\s*조치|적용\s*례|에\s*관한\s*(?:경과|적용)|적용한다/;
const OTHER_AMEND = /다른\s*(?:법률|법령|조례|규칙)의\s*개정|일부를\s*다음과\s*같이\s*개정|전부를\s*다음과\s*같이\s*개정/;

/** 부칙 줄 → 경과규정 줄만 (다른 법령을 고치는 조부터는 보지 않는다) */
export function transitLines(lines) {
  const out = [];
  for (const raw of lines) {
    const t = String(raw).replace(/\s+/g, ' ').trim();
    if (!t) continue;
    if (OTHER_AMEND.test(t)) break;
    if (/^부\s*칙\s*(?:\(|<)/.test(t) && t.length < 80) continue; // 머리 줄
    if (TRANSIT.test(t) && !/^제\d+조\s*\(시행일\)/.test(t)) out.push(t.length > 400 ? t.slice(0, 400) + '…' : t);
  }
  return out;
}

/** 자치법규 부칙 한 덩이 → 줄 (조 머리·항 머리·문장 끝에서 나눈다) */
const ordAddendumLines = (seg) => String(seg).split(/(?=제\s*\d+\s*조\s*\()|(?=[①-⑳])|(?<=다\.)\s+/).map((x) => x.trim()).filter(Boolean);

/** 자치법규 부칙 머리 “부칙 <조례 제5432호, 2024. 3. 15.>” → { no, date } */
export function addendumHead(seg) {
  const m = String(seg).match(/^부\s*칙\s*(?:\([^()]{0,120}\)\s*)?<\s*([^<>,]*?)\s*,\s*(\d{4})\s*[.-]\s*(\d{1,2})\s*[.-]\s*(\d{1,2})\s*\.?\s*>/);
  return m ? { no: m[1].trim(), date: `${m[2]}-${pad(+m[3])}-${pad(+m[4])}` } : null;
}

/**
 * 자치법규 부칙 덩이 나누기 — 법제처 본문은 제·개정 부칙을 오래된 것부터 이어 붙여 준다.
 * 머리에 “<조례 제N호, 날짜>”가 있으면 getOrdinance가 이미 나눴고, 없으면(“부칙  이 조례는 …부칙  제1조(시행일) …”) 여기서 “부칙” 머리로 나눈다
 */
export function splitOrdAddenda(addenda) {
  return (addenda ?? []).flatMap((s) => String(s).split(/(?<=(?:^|[.)>])\s*)(?=부\s*칙(?:\s|<|\())/)).map((x) => x.trim()).filter((x) => /^부\s*칙/.test(x) || x.length > 5);
}

/** 그 판의 부칙 — 차례상 마지막 덩이 가운데 머리 날짜가 판 시행일을 넘지 않는 것 */
function ownOrdAddendum(addenda, effective) {
  const segs = splitOrdAddenda(addenda).map((seg) => ({ seg, head: addendumHead(seg) }));
  return segs.filter((x) => !x.head || !effective || x.head.date <= effective).at(-1) ?? null;
}
function ownLawAddendum(addenda, v) {
  const list = addenda ?? [];
  return list.find((a) => v.promulgated && a.promulgated === v.promulgated)
    ?? [...list].filter((a) => !v.effective || a.promulgated <= v.effective).sort((a, b) => b.promulgated.localeCompare(a.promulgated))[0] ?? null;
}

const isLabel = (a) => /^제?\d+조(?:의\d+)?|^\d+$/.test(a.replace(/\s+/g, ''));
const labelOf = (a) => { const m = a.replace(/\s+/g, '').match(/^제?(\d+)(?:조(?:의(\d+))?)?/); return `제${+m[1]}조${m[2] ? '의' + +m[2] : ''}`; };

/** 조문 고르기 — 조 번호(“제12조제2항”이면 제12조)와 낱말(“과태료”: 제목·글에 그 말이 든 조) */
function pickArticles(articles, wants) {
  if (!wants.length) return { list: articles, missing: [] };
  const labels = wants.filter(isLabel).map(labelOf);
  const words = wants.filter((w) => !isLabel(w));
  const list = articles.filter((a) => labels.includes(a.label) || words.some((w) => `${a.title} ${a.text}`.includes(w)));
  const missing = [...labels.filter((l) => !articles.some((a) => a.label === l)), ...words.filter((w) => !articles.some((a) => `${a.title} ${a.text}`.includes(w)))];
  return { list, missing };
}

/** 대상이 자치법규인지 — 지자체를 적었거나 “조례”로 끝나면 */
function ordinanceHome(target, jurisdiction) {
  const j = str(jurisdiction);
  // “주차장법”에 지자체를 습관처럼 함께 적어도 법령이다(2026. 12. 22.)
  if (!/조례/.test(target) && /(?:법|법률|령|(?:법|법률)시행규칙)$/.test(target.replace(/\s+/g, '')) && !/(?:훈령|강령)$/.test(target)) return null;
  if (j) return homeOf(j);
  const flatName = target.replace(/\s+/g, ''), rule = /규칙$/.test(flatName) && !/조례시행규칙$/.test(flatName); // “… 운영 규칙”은 머리에 지자체 이름이 있을 때만
  if (!/(?:조례(?:시행규칙)?|규칙)$/.test(flatName)) return null;
  // 이름 머리의 지자체(“대전광역시 주차장 조례”, “대전광역시 서구 …”)
  const w = target.split(' ');
  for (const n of [2, 1]) {
    if (w.length <= n) continue;
    try { const h = resolveHome(w.slice(0, n).join(' ')); if (h && target.replace(/\s+/g, '').startsWith(h.org.replace(/\s+/g, ''))) return h; } catch { /* 다음 */ }
  }
  if (rule) return null;
  throw new ToolError('자치법규면 지자체(jurisdiction)를 적어 주세요. 예) 대전광역시');
}

const DEFAULT_API = { findLaw, pastVersions, upcomingVersions, loadVersion, searchOwnOrdinances, ordinanceVersions, getOrdinance, today: kstToday };
const NEED_KEY = '저장본에 없음 — 법제처 키(LAW_OC)가 필요합니다.';

/** 도구 본체 — api는 시험에서 가짜 연혁으로 바꿔 넣는다 */
export async function applicableVersion(args, api = DEFAULT_API) {
  const target = str(args.target).replace(/[「」]/g, '');
  if (!target) throw new ToolError('법령 이름이나 자치법규 이름을 적어 주세요. 예) 주차장법, 대전광역시 주차장 조례');
  const { day, monthOnly } = parseDay(args.date);
  const wants = (Array.isArray(args.articles) ? args.articles : typeof args.articles === 'string' ? [args.articles] : []).map((a) => str(String(a))).filter(Boolean);
  const maxChars = clampInt(args.max_chars, 15000, 500, 60000);
  const home = ordinanceHome(target, args.jurisdiction);
  const today = api.today();
  const base = { 대상: target, 구분: home ? '자치법규' : '법령', ...(home ? { 지자체: home.org } : {}), 기준일: dot(day), ...(monthOnly ? { 기준일_알림: '달까지만 적어 그달 1일로 봤습니다.' } : {}) };

  const { result, notes, failed } = await withLaw(() => (home ? ordinanceSide(target, home, day, api) : lawSide(target, day, today, api)));
  if (failed) return { ...base, 결과: `연혁을 가져오지 못했습니다. ${failed}`, ...noteOf(notes) };
  if (result.message) return { ...base, ...result.fields, 결과: result.message, ...noteOf(notes) };

  const { name, versions, historyKnown, chosenBody, chosen, next, prev, prevBody, nextBody, link, about, starts, annexes, ownAdd, nextAdd, oldText, upcomingUnknown } = result;
  // 달까지만 적었으면 그달 안에 바뀐 판이 있는지 알려 준다
  const ym = day.slice(0, 7);
  const inMonth = monthOnly ? versions.filter((v) => v.effective?.startsWith(ym) && v.effective > day) : [];

  // 조문 — 조별 시행일이 기준일 뒤면(그 판에서도 아직 시행 전) 앞 판 글을 함께
  const { list, missing } = pickArticles(chosenBody.articles, wants);
  const shown = [];
  let used = 0;
  for (const a of list) {
    if (shown.length && used + a.text.length > maxChars) break;
    const start = starts(a.label);
    const o = { 조: a.label, 제목: a.title || null, 글: a.text.length > maxChars ? a.text.slice(0, maxChars) + ' …(잘림)' : a.text };
    if (start && start !== chosen.effective) o.조별_시행일 = dot(start);
    if (start && start > day) {
      o.알림 = `이 조는 ${dot(start)}부터 시행 — 기준일에는 아직 시행 전이라 앞 판의 글이 적용됩니다.`;
      const before = oldText?.has(a.label) ? oldText.get(a.label) : prevBody?.articles.find((x) => x.label === a.label);
      if (before) o.앞_판_글 = before.text;
      else if (!prevBody) o.앞_판_글 = historyKnown ? '앞 판 본문을 가져오지 못했습니다.' : NEED_KEY;
    }
    shown.push(o);
    used += a.text.length;
  }
  const rest = list.slice(shown.length).map((a) => a.label);
  const annexHits = wants.filter((w) => !isLabel(w));
  const annexOut = (annexes ?? []).filter((t) => !annexHits.length || annexHits.some((w) => (t.title ?? '').includes(w)));

  const transit = {
    ...(ownAdd ? { 이_판의_부칙: { 머리: ownAdd.head, 경과규정: ownAdd.lines.length ? ownAdd.lines : '경과규정·적용례 문장이 없습니다.' } } : {}),
    ...(nextAdd ? { 다음_판의_부칙: { 머리: nextAdd.head, 경과규정: nextAdd.lines.length ? nextAdd.lines : '경과규정·적용례 문장이 없습니다.', 뜻: '다음 판 시행 뒤에도 기준일의 행위에는 이 판이 적용되는지 이 문장으로 판단합니다.' } }
      : next ? { 다음_판의_부칙: historyKnown ? '다음 판 본문을 가져오지 못했습니다.' : NEED_KEY } : {}),
  };

  return {
    ...base,
    이름: name,
    ...(about ? { 알림: about } : {}),
    적용_판: {
      시행일: dot(chosen.effective),
      공포일: dot(chosen.promulgated) ?? null,
      ...(chosen.no ? { 공포번호: chosen.no } : {}),
      ...(chosen.kind ? { 제개정구분: chosen.kind } : {}),
      유효기간: next ? `${dot(chosen.effective)} ~ ${dot(dayBefore(next.effective))}` : `${dot(chosen.effective)} ~ ${historyKnown ? '현행' : '현행(저장본 기준)'}`,
      다음_개정_시행일: next ? dot(next.effective) : upcomingUnknown ? '시행 예정 판을 조회하지 못해 확인하지 못했습니다.' : (historyKnown ? (chosen.effective > today ? '없음(그 뒤로 공포된 개정 없음)' : '없음(기준일 판이 지금도 시행 중)') : '저장본에는 다음 판이 없습니다(현행 판).'),
      원문주소: link,
    },
    ...(inMonth.length ? { 같은_달_개정: `이 달 안에 ${inMonth.map((v) => dot(v.effective)).join(', ')} 시행 판이 있습니다. 날짜를 일까지 적어 다시 확인하세요.` } : {}),
    ...(day > today ? { 미래_알림: upcomingUnknown ? '기준일이 오늘 뒤인데 시행 예정 판을 조회하지 못했습니다. 그 사이 시행될 개정이 있을 수 있어 현행 판으로 답합니다.' : '기준일이 오늘 뒤입니다. 시행 예정 판까지 보고 골랐습니다.' } : {}),
    연혁_판수: historyKnown ? versions.length : `저장본에는 ${versions.length}개 판만 있습니다`,
    조문: shown,
    ...(rest.length ? { 더_있음: `글이 길어 ${rest.length}개 조는 뺐습니다. articles에 조 번호를 넣어 다시 불러 주세요: ${rest.slice(0, 40).join(', ')}${rest.length > 40 ? ' 등' : ''}` } : {}),
    ...(missing.length ? { 없는_조문: `요청한 것(${missing.join(', ')})이 이 판에 없습니다.` } : {}),
    ...(annexOut.length ? { 별표: annexOut.slice(0, 20).map((t) => ({ 번호: t.no ?? t.label ?? null, 제목: t.title, ...(t.download ? { 파일주소: t.download } : {}) })) } : {}),
    ...(Object.keys(transit).length ? { 부칙_경과규정: transit } : {}),
    ...noteOf(notes),
    주의: '연혁에서 시행일로 고른 판입니다. 처분·행위에 어느 판이 적용되는지는 부칙의 경과규정과 함께 판단하세요. 법률 자문이 아닙니다.',
  };
}

/** 지난 판 목록에 옛 이름으로 찾은 판을 보탠다(같은 법령ID만) */
export async function withOldNames(past, cur, names, load) {
  const out = [...past], tried = new Set([lawKey(cur.name)]);
  if (!cur.lawId) return out;
  const todo = [...names, ...past.map((v) => v.name)].filter(Boolean);
  while (todo.length && tried.size < 6) {
    const n = todo.shift();
    if (tried.has(lawKey(n))) continue;
    tried.add(lawKey(n));
    let more = [];
    try { more = (await load({ ...cur, name: n })) ?? []; } catch { continue; }
    for (const v of more) {
      if (String(v.lawId) !== String(cur.lawId) || String(v.mst) === String(cur.mst) || out.some((x) => String(x.mst) === String(v.mst))) continue;
      out.push(v);
      if (v.name) todo.push(v.name);
    }
  }
  return out.sort((a, b) => String(b.effective).localeCompare(String(a.effective)) || String(b.promulgated ?? '').localeCompare(String(a.promulgated ?? '')));
}

/** 법령 쪽 — 현행 + 지난 판 + (기준일이 앞날이면) 시행 예정 판 */
async function lawSide(target, day, today, api) {
  const found = await api.findLaw(target);
  if (!found?.law) return { message: '이 이름의 현행 법령을 찾지 못했습니다. 이름을 다시 확인해 주세요(폐지된 법령은 찾지 못합니다).' };
  const cur = found.law;
  const about = found.abbrev ? `“${found.abbrev}”은(는) 약칭입니다. 정식 이름은 「${cur.name}」입니다.`
    : found.renamedFrom && lawKey(found.renamedFrom) !== lawKey(cur.name) ? `“${found.renamedFrom}”은(는) 옛 이름입니다. 지금 이름은 「${cur.name}」입니다.` : null;
  let past = null;
  try { past = await api.pastVersions(cur); } catch { past = null; }
  // 법제처 연혁은 이름으로 찾아서 제명이 바뀐 법령은 옛 이름의 판이 빠진다 — 옛 이름으로도 받아 법령ID로 잇는다
  if (past) past = await withOldNames(past, cur, [found.renamedFrom, cur.previousName], (l) => api.pastVersions(l));
  let upcoming = [], upcomingUnknown = false;
  if (day >= cur.effective) { try { upcoming = await api.upcomingVersions(cur, today); } catch { upcomingUnknown = true; } } // 못 받은 것을 ‘없음’이라 하지 않는다(2026. 12. 25.)
  const curV = { mst: String(cur.mst), name: cur.name, lawId: cur.lawId, effective: cur.effective, promulgated: cur.promulgated, kind: cur.kind, body: cur };
  const versions = [curV, ...(past ?? []), ...upcoming.map((b) => ({ mst: String(b.mst), name: b.name, lawId: b.lawId, effective: b.effective, promulgated: b.promulgated, kind: b.kind, body: b }))];
  const historyKnown = !!past;
  const { chosen, next, prev, first } = pickVersion(versions, day);
  if (!chosen) {
    const oldest = versions.filter((v) => v.effective).sort((a, b) => a.effective.localeCompare(b.effective))[0];
    if (historyKnown && oldest?.kind && oldest.kind !== '제정') return { message: `기준일 판을 찾지 못했습니다. 받은 연혁에서 가장 이른 판(시행일 ${dot(oldest.effective)})이 제정이 아니라 ‘${oldest.kind}’이라 그 앞 판이 더 있습니다. 제명이 바뀐 법령이면 옛 이름을 넣어 다시 찾아 주세요.`, fields: { 이름: cur.name } };
    return historyKnown
      ? { message: `기준일에는 이 법령이 아직 시행되지 않았습니다(가장 이른 판 시행일 ${dot(first?.effective)}).`, fields: { 이름: cur.name } }
      : { message: `기준일에 시행 중이던 판이 ${NEED_KEY} 저장본에는 현행 판(시행일 ${dot(cur.effective)})만 있습니다.`, fields: { 이름: cur.name, 현행_시행일: dot(cur.effective) } };
  }
  const load = async (v) => { if (!v) return null; if (v.body) return v.body; try { return await api.loadVersion(v); } catch { return null; } };
  const chosenBody = await load(chosen);
  if (!chosenBody) {
    return { message: `기준일 판(시행일 ${dot(chosen.effective)})은 찾았지만 조문 글이 ${NEED_KEY}`, fields: { 이름: cur.name, 적용_판: { 시행일: dot(chosen.effective), 공포일: dot(chosen.promulgated), 다음_개정_시행일: next ? dot(next.effective) : null } } };
  }
  const starts = (label) => chosenBody.articleStarts?.[label] ?? null;
  const needPrev = chosenBody.articles.some((a) => (starts(a.label) ?? '') > day);
  const [prevBody, nextBody] = [needPrev ? await load(prev) : null, await load(next)];
  const addOf = (body, v) => { const a = body && ownLawAddendum(body.addenda, v); return a ? { head: `부칙 (공포 ${dot(a.promulgated)})`, lines: transitLines(a.lines) } : null; };
  return {
    name: chosenBody.name ?? cur.name, versions, historyKnown, upcomingUnknown, chosen, next, prev, chosenBody, prevBody, nextBody, about,
    link: chosen === curV ? cur.link : `https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=${encodeURIComponent(chosen.mst)}`,
    starts, annexes: (chosenBody.annexes ?? []).map((t) => ({ label: t.label, title: t.title, download: t.download })),
    ownAdd: addOf(chosenBody, chosen), nextAdd: addOf(nextBody, next),
  };
}

/** 자치법규 쪽 — 이름 찾기 → 연혁(없으면 현행 판만) */
async function ordinanceSide(target, home, day, api) {
  const found = (await api.searchOwnOrdinances(target, home, { limit: 30 })).filter((f) => f.org === home.org);
  if (!found.length) return { message: '이 이름이 든 자치법규를 찾지 못했습니다. 이름을 다시 확인해 주세요.' };
  const key = lawKey(target);
  const pick = found.find((f) => lawKey(f.name) === key) ?? (found.length === 1 ? found[0] : null);
  if (!pick) return { message: `이름에 “${target}”이(가) 든 자치법규가 ${found.length}건입니다. 이름을 그대로 적어 다시 불러 주세요.`, fields: { 후보: found.slice(0, 20).map((f) => f.name) } };
  let cur;
  try { cur = await api.getOrdinance(pick.mst); } catch { return { message: `자치법규는 찾았지만 조문 글이 ${NEED_KEY}`, fields: { 이름: pick.name } }; }
  let list = null;
  try { list = await api.ordinanceVersions(cur.name, home.org); } catch { list = null; }
  const historyKnown = !!list?.length;
  const versions = [...(list ?? [])];
  if (!versions.some((v) => String(v.mst) === String(cur.mst))) versions.push({ mst: cur.mst, effective: cur.effective, revision: '' });
  for (const v of versions) if (String(v.mst) === String(cur.mst)) v.body = cur;
  const { chosen, next, prev, first } = pickVersion(versions, day);
  if (!chosen) {
    return historyKnown
      ? { message: `기준일에는 이 자치법규가 아직 시행되지 않았습니다(가장 이른 판 시행일 ${dot(first?.effective)}).${list.length >= 80 ? ' 연혁이 길어 80개 판까지만 봤습니다.' : ''}`, fields: { 이름: cur.name } }
      : { message: `기준일에 시행 중이던 판이 ${NEED_KEY} 저장본에는 현행 판(시행일 ${dot(cur.effective)})만 있습니다.`, fields: { 이름: cur.name, 현행_시행일: dot(cur.effective) } };
  }
  const load = async (v) => { if (!v) return null; if (v.body) return v.body; try { return (v.body = await api.getOrdinance(v.mst)); } catch { return null; } };
  const chosenBody = await load(chosen);
  if (!chosenBody) return { message: `기준일 판(시행일 ${dot(chosen.effective)})은 찾았지만 조문 글이 ${NEED_KEY}`, fields: { 이름: cur.name } };
  const own = ownOrdAddendum(chosenBody.addenda, chosen.effective);
  // 조별 시행일 — 그 판의 부칙에서. 같은 조가 여러 번 나오면 가장 늦은 날
  const startMap = new Map();
  // 앞선 개정 부칙이 미룬 조도 이 판에 함께 실려 있다 — 이 판 시행일 뒤로 미룬 것만 본다(다른 자치법규를 고친 부칙은 뺌)
  const earlier = splitOrdAddenda(chosenBody.addenda).filter((seg) => seg !== own?.seg && !/^부\s*칙\s*\([^)]*(?:조례|규칙)\)/.test(seg) && (addendumHead(seg)?.date ?? '') <= chosen.effective);
  for (const s of [...addendaStarts(own ? [own.seg] : []), ...addendaStarts(earlier).filter((x) => x.date > chosen.effective)]) {
    if (!s.date) continue;
    for (const p of s.parts) { const l = `제${p.jo}조${p.joSub ? '의' + p.joSub : ''}`; if (!startMap.has(l) || startMap.get(l) < s.date) startMap.set(l, s.date); }
  }
  const starts = (label) => startMap.get(label) ?? null;
  const needPrev = [...startMap.values()].some((d) => d > day);
  // 앞선 개정이 미룬 조는 바로 앞 판에도 새 글이 실려 있다 — 그 개정 전 판까지 거슬러 올라가 글을 찾는다
  const oldText = new Map();
  for (const seg of earlier) {
    const at = addendumHead(seg)?.date;
    const v = at && [...versions].filter((x) => x.effective && x.effective < at).sort((a, b) => b.effective.localeCompare(a.effective))[0];
    for (const s of addendaStarts([seg])) for (const p of s.parts) { const l = `제${p.jo}조${p.joSub ? '의' + p.joSub : ''}`; if (s.date > day && startMap.get(l) === s.date) oldText.set(l, v ? (await load(v))?.articles.find((x) => x.label === l) ?? null : null); }
  }
  const [prevBody, nextBody] = [needPrev ? await load(prev) : null, await load(next)];
  const nextOwn = nextBody ? ownOrdAddendum(nextBody.addenda, next.effective) : null;
  const headText = (o) => (o?.head ? `부칙 <${o.head.no}, ${dot(o.head.date)}>` : '부칙');
  // 공포일·번호 — 연혁 목록 → 그 판 본문 기본정보 → 부칙 머리 차례로
  const no = chosen.no || chosenBody.promulgationNo || own?.head?.no || null;
  const info = {
    ...chosen,
    promulgated: chosen.promulgated || chosenBody.promulgated || own?.head?.date || null,
    no: no && /^\d+$/.test(no) ? `${chosenBody.kind ?? '조례'} 제${no}호` : no,
    kind: chosen.revision || null,
  };
  return {
    name: chosenBody.name, versions, historyKnown, chosen: info, next, prev, chosenBody, prevBody, nextBody, oldText, about: null,
    link: chosenBody.link, starts,
    annexes: (chosenBody.annexes ?? []).map((t) => ({ no: t.no || null, title: t.title, download: t.download })),
    ownAdd: own ? { head: headText(own), lines: transitLines(ordAddendumLines(own.seg)) } : null,
    nextAdd: nextOwn ? { head: headText(nextOwn), lines: transitLines(ordAddendumLines(nextOwn.seg)) } : null,
  };
}

export const VERSION_TOOL = {
  name: 'applicable_version',
  description: '기준일(처분일·행위일)에 시행 중이던 법령·자치법규의 판과 그 조문을 돌려주는 시점별 적용 법령 조회. “2024년 3월 처분 당시 이 조례 제12조는?”처럼 지난 날짜에 어느 판이 적용됐는지 물을 때 쓴다. 그 판의 공포일·시행일·다음 개정 시행일(언제까지 유효했는지), 조별 시행일, 부칙의 경과규정을 함께 준다. 법제처 키가 없으면 저장본에 있는 판(대개 현행)만 쓴다.',
  inputSchema: {
    type: 'object',
    properties: {
      target: { type: 'string', description: '법령 이름 또는 자치법규 이름. 예) 주차장법, 대전광역시 주차장 조례' },
      date: { type: 'string', description: '기준일. 예) 2024-03-15, 2024년 3월 15일 (달까지만 적으면 그달 1일로 봄)' },
      articles: { type: 'array', items: { type: 'string' }, description: '이 조만 (선택). 조 번호나 낱말. 예) ["제12조", "과태료"] — 낱말은 제목·글에 그 말이 든 조와 별표' },
      jurisdiction: { type: 'string', description: '자치법규일 때 지자체 이름. 예) 대전광역시, 대전 서구' },
      max_chars: { type: 'integer', description: '조문 글을 몇 자까지 (기본 15000, 최대 60000)', minimum: 500, maximum: 60000 },
    },
    required: ['target', 'date'],
  },
  run: (args) => applicableVersion(args),
};
