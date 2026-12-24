/**
 * 소관 부서 대응표 — 법제처 자료에는 자치법규의 담당 부서가 대부분 비어 있다(대전 배정표 178줄 중 152줄이 ‘부서 모름’, 2026. 12. 23.).
 * 법제 담당자가 부서별 배정표(엑셀)의 ‘부서’ 칸을 채워 올리면 기관마다 기억해 두고, 다음 검진부터 배정표와 보고서가 그대로 나눈다.
 *   · 판정과 숫자는 바꾸지 않는다 — 항목의 부서 칸만 채운다
 *   · 같은 조례를 조마다 다른 부서가 맡으면(제3조 가과, 제7조 나과) 그 조 줄은 적은 대로, 처음 나온 조는 두 부서 모두
 *   · ‘처리 결과’ 칸에 적힌 회신도 항목(조례ㆍ조ㆍ문제ㆍ근거ㆍ부서)마다 기억해 법제 담당자가 받는 배정표에 채운다. 내부 사정이 적힐 수 있어 누구나 받는 배정표ㆍ보고서에는 넣지 않는다.
 *     문제나 근거가 달라지면(법령이 또 바뀜) 옛 회신은 붙지 않는다
 *   · 저장: out/stats/depts/<기관>.json (이 서버에만, 결과 사이트에 넣지 않는다). 고치기는 법제 담당자(src/server.js /api/admin/depts)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readXlsxRows, xlsxSheetNames } from '../extract/xlsx.js';
import { NO_DEPT } from './dept-sheet.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dirOf = () => (process.env.DEPTS_DIR ? path.resolve(process.env.DEPTS_DIR) : path.join(ROOT, 'out', 'stats', 'depts'));
const fileOf = (org) => path.join(dirOf(), `${String(org).replace(/[^가-힣A-Za-z0-9 ]/g, '').trim().replace(/\s+/g, '_') || '기관'}.json`);
const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const MAX_NAMES = 20000, MAX_DEPT = 40, MAX_REPLY = 1000;
// 같은 조가 법률과 시행령을 함께 인용하면 근거만 다른 줄이 둘 생긴다(전국 저장본 1,591줄) — 근거까지 넣어 가린다. 부서는 그 안에서 따로
const replyKey = (name, where, prob, basis) => [name, where, prob, basis].map(squash).join('|');

// 처음 며칠은 근거 없이 ‘조례|조|문제|부서’: '글'로 적었다 — 어느 근거의 줄인지 모르니 OLD로 두고, 새 회신이 없는 줄에 보인다(2026. 12. 24.)
const OLD = '*';
function repliesIn(saved) {
  const out = {};
  for (const [k, v] of Object.entries(saved ?? {})) {
    if (v && typeof v === 'object') { out[k] = { ...(out[k] ?? {}), ...v }; continue; }
    if (typeof v !== 'string') continue;
    const cut = k.lastIndexOf('|'), key = `${k.slice(0, cut)}|${OLD}`;
    out[key] = { ...(out[key] ?? {}), [k.slice(cut + 1)]: v };
  }
  return out;
}
const oldKey = (k) => `${k.split('|').slice(0, 3).join('|')}|${OLD}`;
const replyAt = (replies, k, dept) => { for (const x of [k, oldKey(k)]) { const v = Object.hasOwn(replies ?? {}, x) ? replies[x] : null, r = v?.[dept] ?? v?.[NO_DEPT]; if (r != null) return r; } };
/** { names: { 조례 이름: [부서] }, rows: { '조례 이름|조': [부서] }, at, who } — 없으면 빈 대응표 */
export function loadDepts(org) {
  if (process.env.NODE_TEST_CONTEXT && !process.env.DEPTS_DIR) return { names: {}, rows: {}, replies: {} };
  try { const v = JSON.parse(fs.readFileSync(fileOf(org), 'utf8')); return { names: v.names ?? {}, rows: v.rows ?? {}, replies: repliesIn(v.replies), at: v.at ?? null, who: v.who ?? null }; } catch { return { names: {}, rows: {}, replies: {} }; }
}

const DROP = '지움';
const isBad = (v) => /^#[A-Z0-9/]+[!?]?$/i.test(v) || /^\d+$/.test(v); // 안 맞은 수식(#N/A, #REF!)과 빈 칸을 가리킨 수식(0)
/** 머리줄에 부서와 조례 이름이 있는 시트의 줄들 */
function tableOf(rows) {
  const isName = (c) => /^(?:조례|자치법규)/.test(squash(c)) && !/수$/.test(squash(c));
  const head = rows.slice(0, 20).findIndex((r) => r.some((c) => squash(c) === '부서') && r.some(isName));
  if (head < 0) return null;
  const cols = rows[head].map(squash);
  const at = { d: cols.indexOf('부서'), n: cols.findIndex(isName), w: cols.indexOf('조'), p: cols.indexOf('무엇이 문제인가'), g: cols.indexOf('근거'), a: cols.findIndex((c) => /^처리 결과/.test(c)) };
  return rows.slice(head + 1).map((r) => ({ name: squash(r[at.n]), dept: squash(r[at.d]), where: at.w >= 0 ? squash(r[at.w]) : '', prob: at.p >= 0 ? squash(r[at.p]) : '', basis: at.g >= 0 ? squash(r[at.g]) : '', reply: at.a >= 0 && at.p >= 0 ? String(r[at.a] ?? '').trim() : '' })).filter((x) => x.name);
}

/**
 * 배정표 엑셀 → { names, rows, replies, drop: [지울 조례], blank(부서가 빈 줄), bad(오류 값이라 넘긴 줄) }
 * 시트 이름과 상관없이 부서ㆍ조례 칸이 있는 시트를 모두 읽는다(‘새로 생긴 것’ 시트만 채워 올리거나 시트를 복사한 파일도).
 * 같은 줄의 부서가 시트마다 다르면 어느 쪽이 맞는지 알 수 없어 받지 않는다
 */
export function parseDeptSheet(buf) {
  const sheets = xlsxSheetNames(buf).map((name) => ({ name, rows: tableOf(readXlsxRows(buf, { name }) ?? []) })).filter((s) => s.rows);
  if (!sheets.length) throw new Error('‘부서’ 칸과 ‘조례·규칙’ 칸이 있는 표를 찾지 못했습니다. 부서별 배정표(엑셀)의 ‘부서’ 칸만 채워 올리세요.');
  const names = new Map(), at = new Map(), replies = new Map(), inMain = new Set(), drop = new Set(), lines = new Map(), blanks = new Set(), bads = new Set();
  const put = (m, k, v) => { const s = m.get(k) ?? []; if (!s.includes(v)) s.push(v); m.set(k, s); };
  for (const s of sheets) {
    const here = new Map(); // 이 시트의 줄 → 부서들
    const said = new Map(); // 이 시트의 회신 — 똑같은 줄이 둘이면 이어 적는다
    s.rows.forEach((x) => {
      const id = `${x.name}|${x.where}|${x.prob}|${x.basis}`;
      if (x.reply) put(said, JSON.stringify([replyKey(x.name, x.where, x.prob, x.basis), x.dept && !isBad(x.dept) && x.dept !== DROP ? x.dept : NO_DEPT]), x.reply);
      if (s.name !== '새로 생긴 것') inMain.add(x.name);
      if (isBad(x.dept)) { bads.add(id); return; }
      if (!x.dept || x.dept === NO_DEPT) { blanks.add(id); return; }
      if (x.dept.length > MAX_DEPT) throw new Error(`부서 이름이 너무 깁니다(${MAX_DEPT}자까지): ${x.dept.slice(0, 30)}…`);
      if (x.dept.includes('|')) throw new Error(`부서 이름에 ‘|’는 쓸 수 없습니다: ${x.dept}. 부서가 둘이면 줄을 나눠 적으세요.`);
      put(here, id, x.dept);
      if (x.dept === DROP) { drop.add(x.name); return; }
      put(names, x.name, x.dept);
      if (x.where) put(at, `${x.name}|${x.where}`, x.dept);
    });
    for (const [k, v] of said) put(replies, k, v.join('\n').slice(0, MAX_REPLY));
    for (const [id, got] of here) {
      const was = lines.get(id);
      if (was && was.depts.slice().sort().join('|') !== got.slice().sort().join('|')) {
        const [name, where] = id.split('|');
        throw new Error(`같은 줄의 부서가 시트마다 다릅니다: ${name} ${where} (${was.sheet} 시트 ${was.depts.join(', ')}, ${s.name} 시트 ${got.join(', ')}). 하나로 맞춰 올리세요.`);
      }
      if (!was) lines.set(id, { sheet: s.name, depts: got });
    }
  }
  const both = [...drop].find((n) => names.has(n));
  if (both) throw new Error(`${both}: 한 줄은 ‘${DROP}’, 다른 줄은 부서가 적혀 있습니다. 하나로 맞춰 올리세요.`);
  for (const id of lines.keys()) { blanks.delete(id); bads.delete(id); }
  if (!names.size && !replies.size && !drop.size) throw new Error(bads.size ? '부서 칸이 모두 수식 오류 값입니다. 부서 이름을 글자로 채워 올리세요.' : '부서가 적힌 줄이 없습니다. ‘부서’ 칸을 채워 올리세요.');
  // 부서가 하나뿐인 조례는 이름만으로 충분하다
  const many = new Map([...at].filter(([k]) => names.get(k.slice(0, k.lastIndexOf('|'))).length > 1));
  return { names: Object.fromEntries(names), rows: Object.fromEntries(many), replies: [...replies].map(([k, v]) => [...JSON.parse(k), v]),
    part: [...names.keys()].filter((n) => !inMain.has(n)), partRows: Object.fromEntries([...at].filter(([k]) => !inMain.has(k.slice(0, k.lastIndexOf('|'))))), drop: [...drop], blank: blanks.size, bad: bads.size };
}

/** 올린 배정표를 더한다 — 이번에 적힌 조례는 새 값으로, 적히지 않은 조례는 전에 적은 값 그대로, ‘지움’이라 적은 조례는 지운다 */
export function saveDepts(org, parsed, { who = null } = {}) {
  const old = loadDepts(org);
  // ‘새로 생긴 것’ 시트만 올린 조례는 그 조만 더한다 — 이미 정한 다른 조의 부서는 그대로
  const add = new Set((parsed.part ?? []).filter((n) => Object.hasOwn(old.names, n)));
  parsed = { ...parsed, names: Object.fromEntries(Object.entries(parsed.names).filter(([n]) => !add.has(n))), rows: { ...parsed.rows, ...Object.fromEntries(Object.entries(parsed.partRows ?? {}).filter(([k]) => add.has(k.slice(0, k.lastIndexOf('|'))))) } };
  const replies = structuredClone(old.replies);
  for (const [k, dept, vals] of parsed.replies ?? []) {
    // 시트마다 회신이 다르면 전에 받은 것(미리 채워 준 옛 회신)이 아닌 쪽이 새 회신이다
    const had = replyAt(old.replies, k, dept);
    const fresh = vals.length > 1 ? vals.filter((v) => v !== had) : vals;
    if (fresh.length > 1) { const [name, where] = k.split('|'); throw new Error(`같은 줄의 처리 결과가 시트마다 다릅니다: ${name} ${where}. 하나로 맞춰 올리세요.`); }
    replies[k] = { ...(Object.hasOwn(replies, k) ? replies[k] : {}), [dept]: fresh[0] };
    delete replies[oldKey(k)];
  }
  const gone = new Set([...Object.keys(parsed.names), ...(parsed.drop ?? [])]);
  const rows = Object.fromEntries(Object.entries(old.rows).filter(([k]) => !gone.has(k.slice(0, k.lastIndexOf('|')))));
  const kept = Object.fromEntries(Object.entries(old.names).filter(([k]) => !gone.has(k)));
  const next = { names: { ...kept, ...parsed.names }, rows: { ...rows, ...parsed.rows }, replies, at: new Date().toISOString(), who };
  if (Object.keys(next.names).length > MAX_NAMES) throw new Error('조례가 너무 많아 저장하지 않았습니다.');
  const f = fileOf(org), tmp = `${f}.${crypto.randomUUID()}.tmp`;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(next));
  fs.renameSync(tmp, f);
  return next;
}
export function clearDepts(org) { fs.rmSync(fileOf(org), { force: true }); }

/** 항목에 부서를 채운다 — 담당자가 적은 것이 법제처 값보다 먼저. 적은 것이 없는 항목은 그대로 */
export function withDepts(items, map) {
  const has = (o, k) => (Object.hasOwn(o ?? {}, k) && Array.isArray(o[k]) && o[k].length ? o[k] : null);
  return items.map((x) => {
    const name = squash(x.group?.name);
    const depts = has(map?.rows, `${name}|${squash([x.where, x.sub].filter(Boolean).join(' '))}`) ?? has(map?.names, name);
    return depts ? { ...x, depts: [...depts], group: { ...x.group, dept: has(map.names, name).join(', ') } } : x;
  });
}

/** 이 줄에 받은 회신 — 배정표 줄({ name, where, prob, basis, dept })마다. 부서를 비운 채 적은 회신은 그 줄의 어느 부서에나. 없으면 '' */
export const replyOf = (map) => (x) => replyAt(map?.replies, replyKey(x.name, x.where, x.prob, x.basis), x.dept) ?? '';
export const replyCount = (map) => Object.values(map?.replies ?? {}).reduce((n, v) => n + Object.keys(v).length, 0);
