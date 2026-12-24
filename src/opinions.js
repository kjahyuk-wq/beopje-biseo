/**
 * 의견·해제 — 건강검진 항목에 담당자가 의견을 내고, 총괄(관리자 암호)이 ‘검토 완료(해당 없음)’로 해제하거나 반려한다.
 *
 * 지키는 것
 *   · 검진 판정은 건드리지 않는다. 해제는 화면·보고서를 그릴 때만 겹쳐 놓는다(원 판정·전국 통계 숫자는 그대로).
 *   · 해제해도 항목을 지우지 않는다 — ‘검토 완료(해당 없음)’ 묶음으로 옮겨 사유·날짜와 함께 계속 보인다.
 *   · 이력은 덧붙이기만 한다(JSON Lines). 고치거나 지우는 함수가 없다.
 *   · 해제 당시 근거 법령의 판 식별값(검진 결과의 lawVersions)과 지금이 다르면 해제를 자동으로 풀어 다시 올린다(‘자동 되살림’).
 *     판을 알 수 없으면 해제를 유지하지 않고 되살린다(놓침 금지). 검진 규칙만 바뀐 것은 해제를 유지한다.
 *
 * 저장: out/stats/opinions/<기관>/events.jsonl — 한 줄에 사건 하나. 저장소에 올라가지 않는다(out/).
 *   { seq, at, org, kind: opinion|approve|reject|undo|revive, item, label, who, reason?, text?, why?, basis?, asOf? }
 *   who: 의견은 부서명 또는 ‘익명’, 결정은 관리자 암호로 연 사람이 적은 이름, 되살림은 ‘시스템’. 접속 주소(IP)는 적지 않는다.
 * 지금 상태(대기·해제됨)는 파일을 처음부터 읽어 셈한다 — 상태 파일을 따로 두지 않아 이력과 어긋나지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT } from './config.js';
import { safeFileName } from './bill/text.js';
import { ISSUE } from './checkup/index.js';
import { issueBucket, gapBucketNo, rowBucket, rightsBucket, rightsFold } from './checkup/bucket.js';
import { ruleOnlyItemId } from './checkup/rule-only.js';
import { annexFeeItemId } from './checkup/byeolpyo-fees.js';

// OPINIONS_DIR: 시험·시연 때 다른 곳에 둘 수 있게 (STATS_HISTORY_DIR·JOBS_DIR과 같은 쓰임)
export const opinionsDir = () => (process.env.OPINIONS_DIR ? path.resolve(process.env.OPINIONS_DIR) : path.join(ROOT, 'out', 'stats', 'opinions'));

export const REASONS = { none: '우리 기관 사정에 해당 없음', misread: '시스템이 잘못 읽음', progress: '이미 개정 추진 중', etc: '기타' };
export const KIND_LABEL = { opinion: '의견 제출', approve: '해제 승인', reject: '반려', undo: '되돌림', revive: '자동 되살림' };
export const LIMITS = { text: 200, dept: 30, why: 200, perItem: 20, perMinute: 10, perDay: 100 };
const ITEM_ID = /^[igr][0-9a-f]{12}$/;

/* ── 항목 열쇠 ─────────────────────────────────────
   보고서의 한 줄(카드·줄글 한 칸)이 항목 하나. 자치법규 일련번호가 아니라 이름으로 만들어, 조례가 개정돼도 이어진다.
   조 묶음이 달라지면(새 조가 같은 문제로 더해짐) 다른 항목이 된다 — 해제가 이어지지 않고 다시 보이는 쪽으로 틀린다. */
const sha = (parts) => crypto.createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 12);
/** 인용 점검 카드 — 문제 종류·자치법규 이름·인용한 법령·조 묶음 (훈령·예규는 따로) */
export const issueItemId = (type, ordinance, law, labels) => 'i' + sha([ordinance?.directive ? 'dir' : 'iss', type, ordinance?.name ?? '', law ?? '', [...labels].sort().join(',')]);
/** 위임 공백 카드 — 법령·조 */
export const gapItemId = (g) => 'g' + sha([g.law ?? '', g.label ?? '']);
/** 줄글 한 칸(용어·충돌, 조례 안 인용·과태료, 권리 제한·의무 부과) — 종류·자치법규 이름·조·적힌 말·가리킨 곳 */
export const rowItemId = (ordinance, x) => 'r' + sha([x.kind ?? '', ordinance?.name ?? '', x.where ?? '', x.cite ?? '', x.target ?? '']);

const ROW_KIND = { term: '바뀐 용어', alias: '약칭 불일치', pair: '조례·규칙 불일치', dup: '위원회 중복', org: '옛 기관 이름', ministry: '옛 중앙부처 이름', self: '조례 안 인용', other: '다른 조례 인용', fine: '과태료 — 지방자치법 한도', penal: '벌칙', fineLaw: '과태료 — 법 상한', fineDecree: '과태료 — 시행령 별표', rights: '법률 위임 없는 권리 제한·의무 부과' };
const GAP_KIND = { must: '위임 공백 — 의무', alias: '위임 공백 — 다른 이름 확인', ask: '위임 공백 — 우리 지역 해당 확인', other: '위임 공백 — 다른 조례 확인', rest: '위임 공백 — 참고', opt: '위임 공백 — 나중에' };
export const gapBucket = (g) => (g.optional ? (g.residual ? 'rest' : 'opt') : g.ask ? 'ask' : g.other ? (g.otherName ? 'alias' : 'other') : 'must');
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const vkey = (n) => String(n ?? '').replace(/\s+/g, '');

/**
 * 검진 결과 → 의견을 낼 수 있는 항목들 Map(id → 항목)
 *   항목: { id, kind: issue|dir|gap|row, bucket(예전 숫자 칸), b3(세 칸: 1 고쳐야 할 것 · 2 확인이 필요한 것 · 3 참고 — src/checkup/bucket.js), fold?(세 칸 숫자에 세지 않는 ‘자동 판정이 어려운 것’ 칸), level: high|medium|low, weight(곳 수), label, title, state, quote, dept, basis }
 *   basis: 되살림을 가리는 근거 판 [{ t: 'law'|'ord', name, v, eff? }] — v가 null이면 판을 알 수 없음
 */
export function itemsOf(r, issueTitle = (t) => ISSUE[t]?.title ?? t) {
  const out = new Map();
  if (!r) return out;
  const V = r.lawVersions ?? null;
  const ver = (name) => (V ? V[vkey(name)] ?? null : null);
  const lawBasis = (names) => {
    const uniq = [...new Set(names.filter(Boolean))];
    const known = uniq.filter((n) => ver(n));
    // 하나도 모르면 판을 알 수 없는 것으로 남긴다 — 다음 검진에서 되살린다
    return known.length ? known.map((n) => ({ t: 'law', name: n, ...ver(n) })) : [{ t: 'law', name: uniq[0] ?? '(근거 법령)', v: null }];
  };
  const ordBasis = (o) => [{ t: 'ord', name: o?.name ?? '', v: o?.mst ? `o${o.mst}` : null }];
  const groupIssues = (list, dir) => {
    const groups = new Map();
    for (const x of list ?? []) {
      const k = [x.type, x.ordinance.mst, x.law].join('|');
      const g = groups.get(k) ?? { x, labels: [] };
      if (!g.labels.includes(x.article.label)) g.labels.push(x.article.label);
      groups.set(k, g);
    }
    for (const { x, labels } of groups.values()) {
      const id = issueItemId(x.type, x.ordinance, x.law, labels);
      out.set(id, {
        id, kind: dir ? 'dir' : 'issue', bucket: dir ? 'dir' : x.level, b3: issueBucket(x.level), level: x.level, type: x.type, weight: labels.length,
        label: `${x.ordinance.name} ${labels.join('·')}`, title: issueTitle(x.type, x),
        state: clip(`「${x.law}」${x.where ? ` ${x.where}` : ''}${x.current && x.current !== x.law ? ` → 「${x.current}」` : ''}`, 160),
        quote: clip(x.context, 400), dept: x.ordinance.department ?? '', link: x.ordinance.link ?? '',
        basis: lawBasis([x.law, x.current]),
      });
    }
  };
  groupIssues(r.issues, false);
  groupIssues(r.directives?.issues, true);
  for (const g of r.gaps ?? []) {
    const id = gapItemId(g), b = gapBucket(g);
    out.set(id, { id, kind: 'gap', bucket: b, b3: gapBucketNo(g), level: b === 'must' ? 'high' : b === 'rest' || b === 'opt' ? 'low' : 'medium', weight: 1,
      label: `「${g.law}」 ${g.label}`, title: GAP_KIND[b], state: clip(g.title ?? '', 160), quote: clip(g.sentence, 400), dept: (g.citingDepts ?? []).join(', '), link: g.link ?? '', basis: lawBasis([g.law]) });
  }
  // 법이 조례로 정하라 한 일을 규칙이 정한 것(후보) — 확인이 필요한 것
  for (const g of r.ruleOnly ?? []) {
    const id = ruleOnlyItemId(g);
    out.set(id, { id, kind: 'gap', bucket: 'rule', b3: 2, level: 'medium', weight: 1, label: `${g.ruleOnly?.rule ?? ''} ${g.ruleOnly?.where ?? ''}`.trim(), title: '조례로 정할 일을 규칙이 정함', state: clip(`「${g.law}」 ${g.label}`, 160), quote: clip(g.ruleOnly?.text, 400), dept: g.ruleOnly?.department ?? '', link: g.ruleOnly?.ruleLink ?? '', basis: lawBasis([g.law]) });
  }
  // 규칙 별표의 요금(저장해 둔 별표 글이 있는 기관만) — 고쳐야 함 1, 나머지 2
  for (const f of r.annexFees ?? []) {
    const id = annexFeeItemId(f), fix = f.verdict === '고쳐야 함' && !!f.related?.length;
    const main = f.related?.[0];
    out.set(id, { id, kind: 'gap', bucket: 'rule', b3: fix ? 1 : 2, level: fix ? 'high' : 'medium', weight: 1, label: `${f.rule?.name ?? ''} ${f.rule?.label ?? ''}`.trim(), title: '규칙 별표의 요금', state: clip(main ? `「${main.name}」 ${main.label}` : (f.reasons ?? [])[0] ?? '', 160), quote: clip(`${f.rule?.title ?? ''} ${(f.rule?.amounts ?? []).join(', ')}`, 400), dept: '', link: f.rule?.mst ? `https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=${f.rule.mst}` : '', basis: lawBasis(['지방자치법']) });
  }
  const rows = (groups, bucket) => {
    for (const g of groups ?? []) for (const x of g.items ?? []) {
      const id = rowItemId(g.ordinance, x);
      // 과태료를 법·시행령과 맞댄 것은 그 법령의 판, 나머지(조례 안 인용·용어·옛 부처 이름)는 그 자치법규의 판
      const named = /^fine(Law|Decree)$/.test(x.kind ?? '') ? [...String(x.target ?? '').matchAll(/「([^」]+)」/g)].map((m) => m[1]).slice(0, 1) : [];
      out.set(id, { id, kind: 'row', bucket, b3: bucket === 'rights' ? rightsBucket(x) : rowBucket(x), ...(bucket === 'rights' && rightsFold(x) ? { fold: true } : {}), level: x.verdict === 'sure' && bucket !== 'rights' ? 'high' : 'medium', weight: 1,
        label: `${g.ordinance.name} ${x.where ?? ''}`.trim(), title: ROW_KIND[x.kind] ?? x.kind ?? '', state: clip(`${x.cite ?? ''} → ${x.target ?? ''}`, 160), quote: clip(x.text, 400),
        dept: g.ordinance.department ?? '', link: g.ordinance.link ?? '', basis: named.length ? lawBasis(named) : ordBasis(g.ordinance) });
    }
  };
  rows(r.terms, 'terms');
  rows(r.selfRefs, 'self');
  rows(r.rights, 'rights');
  return out;
}

/* ── 입력 다듬기 ───────────────────────────────────── */
/** 저장 전 가림 — 주민등록번호·전화번호·전자우편 꼴 */
export function mask(s) {
  return String(s ?? '')
    .replace(/(?<!\d)\d{6}\s*[-–—]?\s*[1-8]\d{6}(?!\d)/g, '[주민번호 가림]')
    .replace(/[A-Za-z0-9._%+-]+\s*@\s*[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, '[전자우편 가림]')
    .replace(/(?<![\d-])(?:\+?82[-.\s]?\d{1,2}|\(?0\d{1,2})[-.\s)]{1,2}\d{3,4}[-.\s]\d{4}(?![\d-])/g, '[전화번호 가림]')
    .replace(/(?<![\d-])01[016789]\d{7,8}(?!\d)/g, '[전화번호 가림]')
    .replace(/(?<![\d-])0\d{1,2}\d{3,4}\d{4}(?!\d)/g, '[전화번호 가림]')
    // 국번 없는 번호(270-1234) — 공고·의안 번호(“제2026-1234호”)는 그대로
    .replace(/(?<![\d-])(?!(?:19|20)\d{2}-)\d{3,4}-\d{4}(?![\d-]|\s*호)/g, '[전화번호 가림]');
}
/** 글자로만 — 보이지 않는 제어 글자는 빼고, 빈칸은 하나로 */
const plain = (s) => String(s ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();
const tooLong = (raw, max, name) => { if ([...String(raw ?? '')].length > max) throw new Error(`${name}은(는) ${max}자까지 적을 수 있습니다.`); };
/** 길이를 넘으면 받지 않고, 받은 글은 가림을 거쳐 저장한다(가림 표시로 길어져도 한도에서 자른다) */
export const clean = (raw, max, name) => { const t = plain(raw); tooLong(t, max, name); return [...mask(t)].slice(0, max + 20).join(''); };

/* ── 전송 횟수 제한 — 접속지(IP)마다 메모리에만 센다(파일에 남기지 않음) ── */
const hits = new Map(); // ip → [시각…]
export function rateOk(ip, now = Date.now(), lim = LIMITS) {
  const day = 24 * 3600e3;
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > day) hits.delete(k);
  const list = (hits.get(ip) ?? []).filter((t) => now - t < day);
  const ok = list.filter((t) => now - t < 60_000).length < lim.perMinute && list.length < lim.perDay;
  if (ok) list.push(now);
  hits.set(ip, list);
  return ok;
}
export const rateReset = () => hits.clear();

/* ── 이력 ─────────────────────────────────────────── */
const fileOf = (org, dir = opinionsDir()) => path.join(dir, safeFileName(org), 'events.jsonl');
const cache = new Map(); // 파일 → { sig, events }
/** 기관의 이력(오래된 것부터). 깨진 줄은 건너뛴다 */
export function readEvents(org, { dir } = {}) {
  const f = fileOf(org, dir);
  const st = fs.statSync(f, { throwIfNoEntry: false });
  if (!st) return [];
  const sig = `${st.mtimeMs}|${st.size}`, hit = cache.get(f);
  if (hit?.sig === sig) return hit.events;
  const events = [];
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { const e = JSON.parse(line); if (e && KIND_LABEL[e.kind] && ITEM_ID.test(e.item ?? '')) events.push(e); } catch { /* 반쯤 쓰인 줄 */ }
  }
  cache.set(f, { sig, events });
  return events;
}
/** 한 줄 덧붙이기 — 이 파일을 쓰는 곳은 여기 하나뿐이다(고치기·지우기 없음) */
function append(org, ev, { dir, now = new Date() } = {}) {
  const f = fileOf(org, dir);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const seen = readEvents(org, { dir });
  const e = { seq: seen.reduce((m, x) => Math.max(m, +x.seq || 0), seen.length) + 1, at: now.toISOString(), org, ...ev };
  // 앞 줄이 쓰다 끊겼으면 줄부터 바꾼다 — 그 뒤에 붙으면 이번 것까지 못 읽는 줄이 된다(2026. 12. 24.)
  const cutOff = fs.existsSync(f) && fs.statSync(f).size > 0 && fs.readFileSync(f).at(-1) !== 10;
  fs.appendFileSync(f, (cutOff ? '\n' : '') + JSON.stringify(e) + '\n');
  cache.delete(f);
  return e;
}

/**
 * 이력 → 항목마다 지금 상태 Map(item → { label, opinions: [{ seq, at, reason, text, dept, status: wait|approved|rejected }], released, back, lastReject })
 *   released: { at, who, why, basis, asOf } | null     back: 다시 올라온 까닭 { kind: undo|revive, at, why } | null
 */
export function stateOf(events) {
  const m = new Map();
  for (const e of events) {
    const s = m.get(e.item) ?? { item: e.item, label: e.label ?? '', opinions: [], released: null, back: null, lastReject: null };
    if (e.label) s.label = e.label;
    const settle = (status) => { for (const o of s.opinions) if (o.status === 'wait') o.status = status; };
    if (e.kind === 'opinion') s.opinions.push({ seq: e.seq, at: e.at, reason: e.reason, text: e.text, dept: e.who, status: 'wait' });
    else if (e.kind === 'approve') { settle('approved'); s.released = { at: e.at, who: e.who, why: e.why, basis: e.basis ?? [], asOf: e.asOf ?? null }; s.back = null; }
    else if (e.kind === 'reject') { settle('rejected'); s.lastReject = { at: e.at, who: e.who, why: e.why }; }
    else if ((e.kind === 'undo' || e.kind === 'revive') && s.released) { s.back = { kind: e.kind, at: e.at, why: e.why, was: s.released }; s.released = null; }
    m.set(e.item, s);
  }
  return m;
}
export const stateFor = (org, opts) => stateOf(readEvents(org, opts));

/** 담당자 의견 한 건 — 로그인 없이. items: 지금 검진 결과의 항목들(itemsOf) */
export function submitOpinion(org, body, { items, dir, now } = {}) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const id = String(b.item ?? '');
  if (!ITEM_ID.test(id) || !items?.has(id)) throw new Error('지금 검진 결과에 없는 항목입니다. 보고서를 새로 고친 뒤 다시 보내 주세요.');
  if (!Object.hasOwn(REASONS, String(b.reason ?? ''))) throw new Error('사유를 골라 주세요.');
  const text = clean(b.text, LIMITS.text, '한 줄 설명');
  if (!text) throw new Error('한 줄 설명을 적어 주세요.');
  const dept = clean(b.dept, LIMITS.dept, '부서명') || '익명';
  const s = stateFor(org, { dir }).get(id);
  if (s?.released) throw new Error('이미 검토 완료(해당 없음)로 옮겨진 항목입니다.');
  const waiting = (s?.opinions ?? []).filter((o) => o.status === 'wait');
  if (waiting.length >= LIMITS.perItem) throw new Error('이 항목에는 검토를 기다리는 의견이 이미 많습니다. 총괄 검토 뒤에 다시 보내 주세요.');
  if (waiting.some((o) => o.text === text && o.dept === dept && o.reason === b.reason)) throw new Error('같은 의견이 이미 접수되어 있습니다.');
  return append(org, { kind: 'opinion', item: id, label: items.get(id).label, who: dept, reason: String(b.reason), text }, { dir, now });
}

/**
 * 총괄 결정 — approve(해당 없음으로 해제) · reject(반려) · undo(해제 되돌리기). 사유는 모두 꼭 적는다.
 * @param who 관리자 암호로 열 때 적은 이름 (이력에 남는다)
 * @param asOf 지금 검진 결과가 판정된 날 — 그보다 옛 결과로는 되살림을 따지지 않는다
 */
export function decide(org, body, { who, items, asOf = null, dir, now } = {}) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const id = String(b.item ?? ''), action = String(b.action ?? '');
  if (!ITEM_ID.test(id)) throw new Error('항목을 알 수 없습니다.');
  if (!['approve', 'reject', 'undo'].includes(action)) throw new Error('알 수 없는 결정입니다.');
  const name = plain(who).slice(0, 40);
  if (!name) throw new Error('검토하는 사람 이름이 없습니다. 관리자 암호로 다시 여세요.');
  const why = clean(b.why, LIMITS.why, '검토 사유');
  if (!why) throw new Error('검토 사유를 적어 주세요.');
  const s = stateFor(org, { dir }).get(id);
  const it = items?.get(id);
  const label = it?.label ?? s?.label ?? '';
  if (action === 'undo') {
    if (!s?.released) throw new Error('해제된 항목이 아닙니다.');
    return { event: append(org, { kind: 'undo', item: id, label, who: name, why }, { dir, now }) };
  }
  if (s?.released) throw new Error('이미 검토 완료(해당 없음)로 옮겨진 항목입니다.');
  const waiting = (s?.opinions ?? []).filter((o) => o.status === 'wait').length;
  if (!waiting) throw new Error('검토를 기다리는 의견이 없습니다.');
  // 화면에서 본 의견 수(seen)와 다르면 멈춘다 — 못 본 의견까지 함께 처리되지 않게(2026. 12. 24.)
  if (b.seen != null && +b.seen !== waiting) throw new Error(`화면을 연 뒤 의견이 바뀌었습니다(지금 ${waiting}건). 새로 고쳐 의견을 확인한 뒤 다시 결정하세요.`);
  if (action === 'reject') return { event: append(org, { kind: 'reject', item: id, label, who: name, why }, { dir, now }) };
  if (!it) throw new Error('지금 검진 결과에 없는 항목이라 해제할 수 없습니다. 반려하거나 다음 검진 뒤에 다시 보세요.');
  const event = append(org, { kind: 'approve', item: id, label, who: name, why, basis: it.basis, ...(asOf ? { asOf } : {}) }, { dir, now });
  const unknown = it.basis.some((x) => x.v == null);
  return { event, ...(unknown ? { note: '근거 법령의 판을 확인할 수 없는 항목입니다. 다음 검진 때 다시 올라옵니다.' } : {}) };
}

const dot = (d) => (d ? String(d).slice(0, 10).split('-').map(Number).join('. ') + '.' : '');
/** 해제 당시 근거 판(old)과 지금(cur)이 다른가 → null(같음) | { name, t, unknown?, eff? } */
export function basisChanged(old, cur) {
  if (!old?.length) return { name: '', t: 'law', unknown: true };
  for (const b of old) {
    if (b.v == null) return { name: b.name, t: b.t, unknown: true };
    const c = (cur ?? []).find((x) => x.t === b.t && vkey(x.name) === vkey(b.name));
    if (!c || c.v == null) return { name: b.name, t: b.t, unknown: true };
    if (c.v !== b.v) return { name: b.name, t: b.t, eff: c.eff ?? null };
  }
  return null;
}
const reviveWhy = (c) => (c.unknown
  ? `근거 ${c.t === 'ord' ? '자치법규' : '법령'}${c.name ? ` 「${c.name}」` : ''}의 판을 확인할 수 없어 다시 올림`
  : c.t === 'ord' ? `자치법규 「${c.name}」이(가) 개정되어 다시 올림`
    : `상위법 개정으로 다시 올림 — 근거 법령 「${c.name}」이(가) 바뀜${c.eff ? `(${dot(c.eff)} 시행)` : ''}`);

/**
 * 새 검진 결과가 나올 때마다 부른다 — 해제된 항목의 근거 판이 달라졌으면 ‘자동 되살림’ 사건을 덧붙인다.
 * 검진 규칙만 바뀐 것은 판이 그대로라 해제가 유지된다. 지금 검진에 없는 항목은 그대로 둔다(다시 나타나면 그때 견준다).
 * @returns 되살린 사건들
 */
export function syncRevive(org, r, { dir, now } = {}) {
  const out = [];
  try {
    const items = itemsOf(r), asOf = r?.judgedAt ?? r?.date ?? null;
    for (const [id, s] of stateFor(org, { dir })) {
      if (!s.released || !items.has(id)) continue;
      // 해제할 때 본 결과보다 옛 결과(지난 작업 다시 보기)로는 따지지 않는다
      if (s.released.asOf && asOf && asOf < s.released.asOf) continue;
      const c = basisChanged(s.released.basis, items.get(id).basis);
      if (c) out.push(append(org, { kind: 'revive', item: id, label: items.get(id).label, who: '시스템', why: reviveWhy(c), basis: items.get(id).basis }, { dir, now }));
    }
  } catch { /* 되살림을 따지지 못해도 검진은 그대로 */ }
  return out;
}

/* ── 화면에 줄 것 ──────────────────────────────────── */
const opView = (o) => ({ at: o.at, reason: o.reason, text: o.text, dept: o.dept, status: o.status });
/**
 * 보고서에 겹칠 것 — 그 검진 결과(r)에 있는 항목만
 * @returns { org, items: { id: { n(기다리는 의견 수), done?: { why, at, who }, back?: { kind, why, at } } }, minus: { 예전 숫자 칸: 뺄 곳 수 }, minus3: { 칸 번호(1·2·3, 4는 따로 세는 ‘자동 판정이 어려운 것’): 뺄 건수 }, done(곳), pending(건) }
 */
export function overlayFor(org, r, { dir, items = itemsOf(r) } = {}) {
  const out = { org, items: {}, minus: {}, minus3: {}, done: 0, pending: 0 };
  for (const [id, s] of stateFor(org, { dir })) {
    const it = items.get(id);
    if (!it) continue;
    const n = s.opinions.filter((o) => o.status === 'wait').length;
    const o = {};
    if (n) { o.n = n; out.pending += n; }
    if (s.released) { o.done = { why: s.released.why, at: s.released.at, who: s.released.who }; out.done += it.weight; out.minus[it.bucket] = (out.minus[it.bucket] ?? 0) + it.weight; { const b = it.fold ? 4 : it.b3; out.minus3[b] = (out.minus3[b] ?? 0) + it.weight; } /* 더 보기(정확도 낮음)는 칸 숫자에 없으므로 빼지 않는다 */ }
    else if (s.back) o.back = { kind: s.back.kind, why: s.back.why, at: s.back.at };
    if (Object.keys(o).length) out.items[id] = o;
  }
  return out;
}

/** 의견·검토 화면에 줄 목록 — 의견이나 결정이 한 번이라도 있었던 항목. items(지금 검진)에 없으면 present: false */
export function listFor(org, { items = new Map(), dir, only = null } = {}) {
  const st = stateFor(org, { dir });
  const view = (id) => {
    const s = st.get(id), it = items.get(id);
    return {
      id, label: it?.label ?? s?.label ?? '', present: !!it, kind: it?.kind ?? null, level: it?.level ?? null, b3: it?.b3 ?? null, title: it?.title ?? '', state: it?.state ?? '', quote: it?.quote ?? '', dept: it?.dept ?? '', link: it?.link ?? '',
      status: s?.released ? 'released' : 'open',
      released: s?.released ? { at: s.released.at, who: s.released.who, why: s.released.why } : null,
      back: s?.back && !s.released ? { kind: s.back.kind, at: s.back.at, why: s.back.why } : null,
      lastReject: s?.lastReject ?? null,
      waiting: (s?.opinions ?? []).filter((o) => o.status === 'wait').length,
      opinions: (s?.opinions ?? []).map(opView),
    };
  };
  if (only) return ITEM_ID.test(only) && (items.has(only) || st.has(only)) ? [view(only)] : [];
  return [...st.keys()].map(view);
}

/** 기록 표 — 최근 것부터. kind로 거른다 */
export function logRows(org, { kind = '', dir } = {}) {
  return readEvents(org, { dir }).filter((e) => !kind || e.kind === kind).map((e) => ({
    at: e.at, kind: e.kind, kindLabel: KIND_LABEL[e.kind], item: e.item, label: e.label ?? '', who: e.who ?? '',
    why: e.kind === 'opinion' ? `${REASONS[e.reason] ?? e.reason}. ${e.text ?? ''}` : e.why ?? '',
  })).reverse();
}
const kst = (iso) => { const d = new Date(new Date(iso).getTime() + 9 * 3600e3); const p = (n) => String(n).padStart(2, '0'); return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };
/** 엑셀용 CSV — 칸 첫 글자가 = + - @ 탭이면 수식으로 읽히지 않게 앞에 ' 를 붙인다 */
export function toCsv(rows) {
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  return String.fromCharCode(0xfeff) + [['언제', '종류', '항목', '누가', '사유'], ...rows.map((r) => [kst(r.at), r.kindLabel, r.label, r.who, r.why])].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
