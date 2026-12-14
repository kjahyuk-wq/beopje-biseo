/**
 * 권리 제한 검사 — 손으로 확인한 근거 표(config/rights-basis.json, 2026. 12. 2.)
 *
 * 사용자가 보고서 항목을 하나씩 열어 “근거가 어딘가에 있는데 못 찾는” 것을 찾던 일을 표로 옮겼다.
 * 표의 줄(entries)은 사람이 법령 저장본 원문을 읽고 확인한 조문이다 — 법령명·조문·확인한 원문 한 줄·의무 핵심어.
 * 조례가 그 법령을 인용하고, 그 조의 제목·문장에 핵심어 묶음 하나가 모두 있으면 근거가 있는 것으로 본다(특정 조례·지역 이름은 쓰지 않는다).
 * 일반 규칙(rules)은 근거 칸(① 법령 원문 ② 법제처 자치법규 의견제시 ③ 대법원 판례)을 함께 적고, 근거가 ‘우리 판단’뿐이면 lower: false — 낮추지 않는다.
 * 표가 없거나 깨졌으면 아무것도 낮추지 않는다(놓침 금지).
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../config.js';

export const RIGHTS_BASIS_FILE = path.join(ROOT, 'config', 'rights-basis.json');
const nspc = (x) => String(x ?? '').replace(/\s+/g, '');
let cache = null;
/** 표 읽기 — { entries, rules } (못 읽으면 빈 표) */
export function loadRightsBasis(file = RIGHTS_BASIS_FILE) {
  if (cache && cache.file === file) return cache.table;
  let table;
  try { table = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { table = null; }
  const ok = table && Array.isArray(table.entries) ? table : { entries: [], rules: [] };
  cache = { file, table: ok };
  return ok;
}
/** 그 일반 규칙으로 낮춰도 되는가 — 표에 lower: true로 적혀 있을 때만 */
export const ruleLowers = (id, table = loadRightsBasis()) => !!(table.rules ?? []).find((r) => r.id === id)?.lower;
/** 그 규칙의 근거 글(① 줄 먼저) */
export const ruleBasis = (id, table = loadRightsBasis()) => ((table.rules ?? []).find((r) => r.id === id)?.basis ?? []).join(' ');

// 시ㆍ도 조례인가 — 이름 첫 낱말이 시ㆍ도이고 그 뒤에 시ㆍ군ㆍ구 이름이 오지 않는다(“경기도 수원시 …”는 시ㆍ군 조례)
export const isSidoOrdinance = (name) => {
  const m = String(name ?? '').trim().match(/^[가-힣]+?(?:특별시|광역시|특별자치시|특별자치도|도)/);
  if (!m) return false;
  return !/^\s*[가-힣]+[시군구](?:\s|$)/.test(String(name).trim().slice(m[0].length));
};
// 문장에 적힌 금액(원) 가운데 가장 큰 것 — 못 읽으면 0
const AMOUNT = /(\d[\d,]*)\s*(천만|백만|십만|만|천)?\s*원/g;
const maxAmount = (t) => Math.max(0, ...[...String(t ?? '').matchAll(AMOUNT)].map((m) => +m[1].replace(/,/g, '') * ({ 천만: 1e7, 백만: 1e6, 십만: 1e5, 만: 1e4, 천: 1e3 }[m[2]] ?? 1)));

// 부담금 줄로 낮추지 않는 금전 문장 — 과태료·가산금·연체금은 법이 따로 정해야 한다(수도법 제68조처럼 법이 정한 것은 다른 줄로)
const CHARGE_NOT = /과태료|과징금|이행강제금|가산금|연체금/;
/**
 * 이 조례 조항의 근거가 표에 있는가 — 애매하면 null
 * @param g { title, sentences } @param opt { ordName, allText(조례 전문), artText(그 조 전문), money(금전 제재 문장인가) }
 * @returns 표의 줄 | null
 */
export function manualBasis(g, { ordName = '', allText = '', artText = '', money = false, anyone = false } = {}, table = loadRightsBasis()) {
  if (!ruleLowers('basis-table', table)) return null;
  const item = nspc(`${g.title ?? ''} ${(g.sentences ?? []).join(' ')}`), all = nspc(allText), art = nspc(artText);
  for (const e of table.entries ?? []) {
    // 과태료 줄은 과태료 문장에만, 의무 줄은 의무 문장에만. 부담금 줄(charge)은 부담금을 부과·납부하게 한 문장이면 금전 문장이든 의무 문장이든 맞춘다
    if (e.kind === 'charge') { if (CHARGE_NOT.test((g.sentences ?? []).join(' '))) continue; } else if ((e.kind === 'fine') !== !!money) continue;
    if (anyone && !e.anyone) continue; // ‘누구든지’ 구체적 금지는 법률이 ‘누구든지’ 금지를 직접 정한 줄(anyone: true)로만 낮춘다(놓침 금지)
    // 조례가 그 법령을 인용해야. ordNameAlone: 조례 이름(ordName)만으로 주제가 분명하면 인용이 없어도 맞춘다
    // (옥외행사 안전관리 조례는 재난안전법을 적지 않은 것이 많다 — 2026. 12. 9.)
    const byName = e.ordNameAlone && e.ordName && new RegExp(e.ordName).test(ordName);
    if (!byName && !(e.cite ?? [e.law]).some((n) => all.includes(nspc(n)))) continue;
    if (e.ordName && !new RegExp(e.ordName).test(ordName)) continue;
    if (e.level === 'sido' && !isSidoOrdinance(ordName)) continue; // 시ㆍ도지사 권한·시ㆍ도 조례 위임
    if (!(e.keys ?? []).some((ks) => ks.every((k) => item.includes(nspc(k))))) continue;
    // each: 조 제목과 여러 문장을 합쳐 맞추지 않고, 문장마다 핵심어 묶음이 있어야 한다 — 한 항에 다른 의무(우선구매 등)가 섞이면 낮추지 않는다(코덱스 검토 2026. 12. 15.)
    if (e.each && !(g.sentences ?? []).every((s) => (e.keys ?? []).some((ks) => ks.every((k) => nspc(s).includes(nspc(k)))))) continue;
    if ((e.artKeys ?? []).some((k) => !art.includes(nspc(k)) && !item.includes(nspc(k)))) continue;
    if ((e.notIf ?? []).some((k) => item.includes(nspc(k)))) continue;
    if (e.kind === 'fine') {
      // 과태료: 법이 정한 상한(cap) 안이어야 한다. 금액을 못 읽으면 “법령에 따른 과태료”처럼 법을 따른다고 적은 것만
      const won = maxAmount(`${(g.sentences ?? []).join(' ')} ${artText}`);
      if (e.cap ? !(won > 0 && won <= e.cap) : won > 0 || !/법령에\s*따른|법에\s*따른|법률에\s*따른/.test((g.sentences ?? []).join(' '))) continue;
    }
    return e;
  }
  return null;
}
/** 화면 글 — 까닭 한 줄(why)과 ‘자세히’(ground) */
export function manualText(e) {
  const at = `「${e.law}」 ${e.at}`;
  const why = e.kind === 'fine' ? `법률이 조례에 정하게 한 과태료로 보입니다(근거: ${at}).`
    : e.kind === 'charge' ? `법률이 부과·징수를 정한 부담금·사용료로 보입니다(근거: ${at}).`
    : e.kind === 'deleg' ? `법률이 조례에 맡긴 내용으로 보입니다(근거: ${at}).`
      : `법률이 직접 정한 의무·권한으로 보입니다(근거: ${at}).`;
  const ground = `${at}: “${e.quote}”${e.ours ? ` (${e.ours})` : ''} — 사람이 법령 원문을 읽고 확인한 근거 표(config/rights-basis.json)에 있는 조문입니다. 조례가 법보다 대상·사유·의무를 더하지 않았는지만 보고, 조례 문장에 그 조문을 근거로 적어 두면 좋습니다.`;
  return { why, ground };
}
