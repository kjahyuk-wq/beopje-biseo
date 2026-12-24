/**
 * 위임조례 만들기 도우미 — 한데 묶기(설계 7단계)
 *
 *   delegateKit({ law, at, on })  상위법이 맡긴 일 → 시행령 잇기 → 다른 지자체 조례 찾기·고르기 → 비교표 → 뼈대 초안 → 맡긴 일 대조 → 제정 점검
 *   writeKitHwpx(kit, outDir)     초안을 기존 제정안 한글 파일(의안 앞장, 안, 입법예고문)로. 안 끝에 붙임 한 쪽 “조문별 참고한 조례와 확인할 곳”
 *
 * 판정은 하나도 새로 하지 않는다. mandate·decree·peers·compare·skeleton·cover와 기존 제정 점검(checkEnactment),
 * 제정 한글 만들기(composeEnactPackage, writeEnactPackageHwpx)를 차례로 부를 뿐이다. AI는 부르지 않는다.
 * 법제처 조회는 한 번 실행에 예산 하나(newBudget)를 함께 쓴다(설계 3.3). 단추를 눌렀을 때만 돈다(새벽 작업에 넣지 않음).
 */
import { eulReul, iGa } from '../ordinance/josa.js';
import fs from 'node:fs';
import path from 'node:path';
import { mandates, KINDS, COUNTED } from './mandate.js';
import { lawBundle, linkDecree, baseLawName } from './decree.js';
import { gatherPeers, pickPeers, newBudget, PEER_CACHE } from './peers.js';
import { compareTable } from './compare.js';
import { buildSkeleton, DRAFT_NOTE } from './skeleton.js';
import { coverage } from './cover.js';
import { getHome } from '../home.js';
import { lawOc } from '../law/api.js';

export const KIT_CAUTION = '초안입니다. 법률 자문이 아닙니다. 맡긴 일, 다른 지자체 조례, 확인 표시를 모두 본 뒤 쓰세요.';
export const NO_DELEGATION = '이 법은 조례로 정하라고 맡긴 조문이 없습니다.';
const MAX_GROUPS = 4; // 다른 지자체를 찾는 맡긴 조 묶음 수 상한 — 조마다 찾는 말이 달라 호출이 늘어난다(설계 3.3)

const key = (s) => String(s ?? '').replace(/\s+/g, '');
const lawRank = (name) => (/시행규칙$/.test(name) ? 2 : /시행령$/.test(name) ? 1 : 0);
const joOf = (at) => String(at ?? '').match(/^제\d+조(?:의\d+)?/)?.[0] ?? '';

/** “고향사랑 기부금에 관한 법률 제11조제5항” → { law, at: '제11조' } · 조는 “11조”, “제11조의2”도 */
export function splitLawAt(lawIn, atIn = '') {
  let law = String(lawIn ?? '').replace(/[「」]/g, ' ').replace(/\s+/g, ' ').trim();
  let at = String(atIn ?? '').trim();
  const m = law.match(/\s*제?\s*(\d+)\s*조(?:\s*의\s*(\d+))?(?:\s*제?\s*\d+\s*항)?(?:\s*제?\s*\d+\s*호)?\s*$/);
  if (m && !at) { at = m[0]; law = law.slice(0, m.index).trim(); }
  const a = at.match(/제?\s*(\d+)\s*조(?:\s*의\s*(\d+))?/) ?? at.match(/^(\d+)$/);
  return { law, at: a ? `제${a[1]}조${a[2] ? `의${a[2]}` : ''}` : null };
}

/** 기본 조회 함수 — 시험에서는 바꿔 끼운다 */
async function defaultLookups() {
  const api = await import('../law/api.js');
  return { getLaw: api.getLaw, findLaw: api.findLaw, searchOrdinanceByTitle: api.searchOrdinanceByTitle, searchOrdinanceCandidates: api.searchOrdinanceCandidates, getOrdinance: api.getOrdinance, searchOwnOrdinances: api.searchOwnOrdinances };
}

/** 이 사항이 고른 조(at)의 것인가 — 본법 그 조, 또는 그 조를 “법 제N조”로 가리키는 시행령ㆍ시행규칙 조 */
function inFocus(item, at, laws) {
  if (!at) return true;
  if (lawRank(item.law) === 0) return joOf(item.at) === at;
  const art = laws.find((l) => key(l.name) === key(item.law))?.articles?.find((a) => a.label === joOf(item.at));
  const re = new RegExp(`(?<![가-힣])법\\s*${at}(?!의?\\d)`);
  return !!art && re.test(String(art.text ?? ''));
}

/**
 * 켜고 끄기 — 꼭 담을 것은 늘 켜짐(끌 수 없음). 해당하면 담을 것은 켜짐, 정할 수 있는 것은 꺼짐이 기본(사용자 결정 1번).
 * on: 켤 사항 번호 목록(화면에서 고친 것). 주면 꼭 담을 것 말고는 이 목록대로. 고른 조 밖의 사항은 목록에 있어야 켠다.
 */
function applyOn(items, on) {
  const want = Array.isArray(on) ? new Set(on.map(String)) : null;
  return items.map((x) => {
    const counted = COUNTED.has(x.kind);
    const locked = x.kind === 'must' && !x.outside;
    const dflt = !x.outside && (x.kind === 'must' || x.kind === 'cond');
    const isOn = counted && (locked || (want ? want.has(x.id) : dflt));
    return { ...x, on: isOn, locked, kindLabel: KINDS[x.kind] ?? x.kind };
  });
}

/** 다른 지자체 조례 모으기 — 맡긴 조 묶음마다(찾는 말이 다름), 예산 하나를 함께 쓴다. 후보는 합쳐서 한 번에 고른다 */
async function peersFor(items, { home, lookups, regions, cacheDir, budget, lawEffective }) {
  const groups = [];
  for (const x of items.filter((i) => COUNTED.has(i.kind) && !i.outside)) {
    const k = `${x.law}|${joOf(x.at)}`;
    if (!groups.some((g) => g.k === k)) groups.push({ k, law: x.law, at: x.at, title: x.title });
  }
  const cands = new Map(), ours = new Map(), notes = [];
  let fetched = 0, cached = 0;
  const used = groups.slice(0, MAX_GROUPS);
  if (groups.length > used.length) notes.push(`맡긴 조가 ${groups.length}곳이라 앞의 ${used.length}곳 조문으로만 다른 지자체 조례를 찾았습니다(법제처 호출 상한).`);
  for (const g of used) {
    const r = await gatherPeers({ law: g.law, at: g.at, title: g.title, home, lookups, regions, cacheDir, budget });
    fetched += r.fetched ?? 0; if (r.cached) cached++;
    for (const n of r.notes ?? []) if (!notes.includes(n)) notes.push(n);
    for (const c of r.candidates ?? []) { const ck = `${c.org}|${key(c.name)}`; if (!cands.has(ck)) cands.set(ck, c); }
    for (const o of r.ours ?? []) { const old = ours.get(o.name); if (!old || (!old.cites && o.cites)) ours.set(o.name, o); }
  }
  // 인증키 없이 저장본에 없는 조회는 지역마다 같은 말이 되풀이된다 — 한 줄로 묶는다
  const SNAP = /인증키가 없어 저장본|저장본에 없/;
  const snapMiss = notes.filter((x) => SNAP.test(x));
  if (snapMiss.length) {
    const kept = notes.filter((x) => !SNAP.test(x));
    notes.length = 0;
    notes.push(`법제처 인증키가 없어 저장본으로 찾았습니다. 저장본에 없는 조회 ${snapMiss.length}건은 빠졌으니 다른 지자체 조례가 더 있을 수 있습니다.`, ...kept);
  }
  const mandatesList = used.map((g) => ({ law: g.law, at: g.at }));
  const pick = pickPeers({ home, mandate: mandatesList[0] ?? { law: '', at: '' }, mandates: mandatesList, ours: [...ours.values()], candidates: [...cands.values()], lawEffective });
  return { ...pick, notes, fetched, cachedGroups: cached, groups: used.length, capped: !!budget.capped };
}

/** 점검(checkEnactment)에 넘길 근거 — 맡긴 조문을 ‘지정한 조’로 */
function refsOf(draft, laws, home) {
  const L = draft.refs?.L ?? [];
  const byLaw = new Map();
  for (const l of L) {
    const law = laws.find((x) => key(x.name) === key(l.law));
    const a = law?.articles?.find((x) => x.label === joOf(l.at));
    if (!a) continue;
    if (!byLaw.has(law.name)) byLaw.set(law.name, { name: law.name, effective: law.effective ?? null, link: law.link ?? null, provisions: [] });
    const ps = byLaw.get(law.name).provisions;
    if (!ps.some((p) => p.label === a.label)) ps.push({ id: l.id, law: law.name, label: a.label, title: a.title, text: a.text, delegation: String(a.text).split('\n').filter((s) => /조례/.test(s)), asked: true, role: 'asked' });
  }
  return { laws: [...byLaw.values()], similar: [], existing: null, warnings: [], home: home.org };
}

/**
 * 도우미 한 번
 * @param law 상위법 이름(조를 붙여 적어도 됨). 약칭ㆍ옛 이름은 findLaw로 정식 이름을 찾는다
 * @param at 조(선택). 주면 그 조와 그 조를 가리키는 시행령 조의 맡긴 일만 켜고, 나머지는 ‘다른 조가 맡긴 일’로 접어 둔다
 * @param on 켤 사항 번호(화면에서 고친 것)
 * @param verify 기존 제정 점검의 인용 법령 대조(법제처 조회)를 할지 — 시험에서는 끈다
 */
export async function delegateKit({ law: lawIn, at: atIn = null, on = null, home = getHome(), lookups = null, regions = null, cacheDir = PEER_CACHE, budget = null, verify = true, log = () => {} } = {}) {
  const L = { ...(await defaultLookups().catch(() => ({}))), ...(lookups ?? {}) };
  const { law: asked, at } = splitLawAt(lawIn, atIn);
  if (!asked) throw new Error('상위법 이름을 적어 주세요. 예) 고향사랑 기부금에 관한 법률');
  budget ??= newBudget();
  log(`상위법 읽기: 「${asked}」과 시행령, 시행규칙`);
  let bundle = await lawBundle(asked, L);
  let renamed = null;
  if (!bundle.laws.length && L.findLaw) {
    const f = await L.findLaw(baseLawName(asked)).catch(() => null);
    if (f?.law?.name) {
      if (key(f.law.name) !== key(asked)) renamed = { from: asked, to: f.law.name };
      // 이름으로는 못 받고 찾기로만 닿는 법령(키 없는 저장본)은 찾은 본문을 그대로 쓴다(2026. 12. 23.)
      bundle = await lawBundle(f.law.name, { getLaw: async (n) => (key(n) === key(f.law.name) && f.law.articles?.length ? f.law : L.getLaw(n)) });
    }
  }
  if (!bundle.laws.length) throw new Error(`「${asked}」${eulReul(asked)} 찾지 못했습니다. ${lawOc() ? '법령 이름을 확인해 주세요.' : '저장본에 없는 법령이거나 이름이 다릅니다. 법제처 인증키(LAW_OC)를 넣으면 모든 법령을 찾습니다.'}`);
  const laws = bundle.laws;
  const base = laws[0].name;
  let m = linkDecree(mandates(laws, home), laws);
  // 고른 조 밖의 사항은 지우지 않고 ‘다른 조가 맡긴 일’로(놓침 금지)
  let focusMiss = false;
  let items = m.items.map((x) => ({ ...x, ...(inFocus(x, at, laws) ? {} : { outside: true }) }));
  if (at && !items.some((x) => !x.outside && COUNTED.has(x.kind)) && items.some((x) => COUNTED.has(x.kind))) {
    focusMiss = true;
    items = items.map(({ outside, ...x }) => x);
  }
  items = applyOn(items, on);
  const counted = items.filter((x) => COUNTED.has(x.kind));
  const focus = counted.filter((x) => !x.outside);
  const n = (k) => focus.filter((x) => x.kind === k).length;
  const decreeRead = laws.some((l) => lawRank(l.name) === 1);
  const mandate = {
    summary: focus.length ? `「${base}」${at && !focusMiss ? ` ${at}` : ''}${laws.length > 1 && !at ? '과 하위 법령' : ''}${iGa(at && !focusMiss ? at : laws.length > 1 && !at ? '법령' : base)} 조례로 정하라고 한 일이 ${focus.length}가지 있습니다. ${[['must', '꼭 담을 것'], ['cond', '해당하면 담을 것'], ['may', '정할 수 있는 것']].filter(([k]) => n(k)).map(([k, t]) => `${t} ${n(k)}`).join(', ')}.` : null,
    note: !counted.length ? `${NO_DELEGATION}${decreeRead ? ' 시행령도 확인했습니다.' : ' 시행령은 읽지 못해 따로 확인하세요.'}` : focusMiss ? `「${base}」 ${at}에는 조례로 맡긴 문장이 없습니다. 이 법의 다른 조가 맡긴 일을 모두 보였습니다.` : null,
    outside: counted.length - focus.length,
    items, count: counted.length, focusCount: focus.length, errors: m.errors ?? [], missing: bundle.missing, laws: laws.map((l) => l.name), renamed,
  };
  const out = { law: base, at: focusMiss ? null : at, asked: lawIn, home: { org: home.org, level: home.level }, mandate, caution: KIT_CAUTION, made: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) };
  // 맡긴 것이 없는 법 — 위임조례 틀을 씌우지 않고 자치조례(조례 만들기)로 안내(설계 1.3)
  if (!counted.length) return { ...out, noDelegation: true };

  log('다른 지자체 조례 찾는 중(같은 조문을 인용했는지로)…');
  const lawEffective = laws[0].effective ?? null;
  const peers = await peersFor(items, { home, lookups: L, regions, cacheDir, budget, lawEffective });
  log(`  후보 가운데 ${peers.total}곳을 골랐습니다${peers.existing ? ` · 우리 기관에 「${peers.existing}」가 있음` : ''}`);
  const table = compareTable(focus, peers.listed);
  const draft = buildSkeleton({ home, items, allItems: counted.length, peers: peers.listed, laws });
  const cover = coverage(counted.filter((x) => !x.outside || x.on), draft);
  // 기존 제정 점검(번호, 인용 법령, 권리 제한, 과태료, 부칙 …) — 한글 파일과 같은 글로
  const { tidyEnactDraft } = await import('../enact-cli.js');
  const { checkEnactment } = await import('../enact/check.js');
  const tidy = tidyEnactDraft({ ...draft, notes: '' });
  const refs = refsOf(draft, laws, home);
  let check;
  try { check = await checkEnactment(tidy, refs, { verifyCitations: verify }); } catch (e) { check = { summary: { errors: 0, warnings: 1 }, issues: [{ level: 'warn', title: `제정 점검을 끝내지 못했습니다 — ${String(e.message).slice(0, 80)}`, detail: null, article: null }], parsed: null }; }
  return {
    ...out,
    peers: { ...peers, listed: peers.listed, regions: regions ?? null },
    table, draft: { ...draft, addenda: tidy.addenda, note: DRAFT_NOTE }, cover,
    check: { summary: check.summary, issues: check.issues.map(({ level, title, detail, article }) => ({ level, title, detail: detail ?? null, article: article ?? null })) },
    refs, laws: laws.map((l) => ({ name: l.name, effective: l.effective ?? null, link: l.link ?? null })),
    _parsed: check.parsed ?? null, _tidy: tidy,
  };
}

/** 화면ㆍMCP로 보내는 꼴 — 내부 칸(_로 시작)을 뺀다 */
export const kitView = (kit) => Object.fromEntries(Object.entries(kit).filter(([k]) => !k.startsWith('_')));

/** 붙임 한 쪽 “조문별 참고한 조례와 확인할 곳” — 한글 파일 안 끝(결재 전에 떼어 냄, 사용자 결정 2번) */
export function sourcesPage(draft) {
  const S = new Map((draft.refs?.S ?? []).map((s) => [s.id, s]));
  const L = new Map((draft.refs?.L ?? []).map((l) => [l.id, l]));
  const basisText = (b) => (b ?? []).map((id) => (L.has(id) ? `「${L.get(id).law}」 ${L.get(id).at}` : S.has(id) ? `${S.get(id).org} 「${S.get(id).name}」` : id === 'G' ? '길라잡이 작성례' : id)).join(', ');
  const rows = [['조', '어디서 왔나', '근거', '확인할 곳']];
  for (const s of draft.sources ?? []) {
    const marks = (s.marks ?? []).map((m) => `${m.kind}${m.where ? `(${m.where})` : ''}${m.values?.length ? `: ${m.values.join(', ')}` : ''}`).join('; ');
    rows.push([`제${s.jo}조(${s.title})`, s.src ?? '', basisText(s.basis), marks || '-']);
  }
  const notes = [
    ...(draft.skipped ?? []).map((x) => `가져오지 않은 조문: ${x.from} ${x.title} — ${x.why}`),
    ...(draft.notes ?? []).map((x) => `${x.kind}: ${x.why}`),
    ...(draft.refs?.S ?? []).map((s) => `참고한 조례 ${s.id}: ${s.org} 「${s.name}」${s.effective ? ` (${s.effective} 시행)` : ''}${s.link ? ` ${s.link}` : ''}`),
    '이 쪽은 담당자가 확인하는 쪽입니다. 결재 전에 떼어 내세요. 초안입니다. 법률 자문이 아닙니다.',
  ];
  return { label: '붙임', title: '조문별 참고한 조례와 확인할 곳', rows, notes, isNew: true, enact: true };
}

/**
 * 초안 → 한글 파일(안, 입법예고문). 기존 제정안 만들기와 같은 함수(composeEnactPackage, writeEnactPackageHwpx)를 쓴다.
 * 파일 이름에 ‘_검토필요’를 늘 붙이고, 안 끝에 붙임 한 쪽을 더한다(입법예고문에는 넣지 않음).
 * @returns { files: { hwpx, notice }, pkg, lines }
 */
export async function writeKitHwpx(kit, outDir, { author, noticeDate = null, home = getHome() } = {}) {
  if (!kit._tidy) throw new Error('만든 초안이 없습니다.');
  const { enactLines, composeEnactPackage, writeEnactPackageHwpx } = await import('../enact-cli.js');
  const { writeEnactHwpx } = await import('../hwpx/amend-doc.js');
  const { parseArticle } = await import('../ordinance/structure.js');
  const { safeFileName } = await import('../bill/text.js');
  const draft = kit._tidy;
  const parsed = kit._parsed ?? draft.articles.map((a) => parseArticle({ text: `제${a.jo}조(${a.title}) ${a.text}` }));
  const lines = enactLines(draft, parsed);
  const pkg = await composeEnactPackage({ draft, lines, home, ...(author ? { author } : {}), noticeDate, refsLaws: kit.refs?.laws ?? [], existing: kit.peers?.existingAll ?? [] });
  fs.mkdirSync(outDir, { recursive: true });
  const stem = path.join(outDir, safeFileName(pkg.title) + '_검토필요');
  const files = { hwpx: `${stem}.hwpx`, notice: path.join(outDir, `${safeFileName(pkg.notice.title)}_검토필요.hwpx`) };
  writeEnactPackageHwpx(pkg, files.hwpx, files.notice);
  // 안 끝에 붙임 한 쪽 — 같은 앞장(cover)으로 안만 다시 쓴다
  writeEnactHwpx(files.hwpx, { ...pkg.billDoc, annexPages: [...(pkg.billDoc.annexPages ?? []), sourcesPage(kit.draft)], cover: pkg.cover });
  return { files, pkg, lines };
}

/**
 * 명령줄과 웹 작업이 함께 쓰는 한 번 — 도우미를 돌리고 한글 파일(안, 입법예고문)과 보고서를 만든다
 * @returns { kit, files: { hwpx?, notice?, html } }
 */
export async function runDelegateKit({ law, at = null, on = null, outDir = 'out/delegate', home = getHome(), noticeDate = null, log = () => {} }) {
  const kit = await delegateKit({ law, at, on, home, log });
  fs.mkdirSync(outDir, { recursive: true });
  const { renderKitReport } = await import('../report/delegate-html.js');
  const { safeFileName } = await import('../bill/text.js');
  if (kit.noDelegation) {
    const html = path.join(outDir, `${safeFileName(kit.law)}_조례위임확인.html`);
    fs.writeFileSync(html, renderKitReport(kitView(kit)));
    log(kit.mandate.note);
    return { kit, files: { html } };
  }
  log('한글 파일 만드는 중(기존 제정안 서식)…');
  const { files } = await writeKitHwpx(kit, outDir, { home, noticeDate });
  const html = files.hwpx.replace(/\.hwpx$/, '.html');
  fs.writeFileSync(html, renderKitReport(kitView(kit)));
  return { kit, files: { ...files, html } };
}
