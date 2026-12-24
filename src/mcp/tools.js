/**
 * MCP 도구 1단계(읽기 전용) — 다른 AI(Claude Desktop·Claude Code·ChatGPT 등)가 법제비서의 근거 자료를 불러 쓴다.
 * 판정은 법제비서 규칙이 하고(여기서는 저장된 결과를 읽어 전달만), 문장은 사용자 쪽 AI가 쓴다. 이 서버의 AI 키는 쓰지 않는다.
 *
 *   checkup_summary          지자체 검진 결과 요약 (저장본만 — 법제처 키 없이). 받아 둔 법제처 필수 자치법규 마련현황이 있으면 덧붙임
 *   ordinance_checkup_detail 조례 하나의 항목별 판정 (저장본만)
 *   get_ordinance_text       자치법규 원문 (법제처, 키 없으면 저장본)
 *   find_delegation_clauses  상위법의 조례 위임 조항 (법제처, 키 없으면 저장본)
 *   compare_other_regions    다른 시·도의 비슷한 조례 (법제처, 키 없으면 저장본)
 *   (2단계 — 규칙으로 점검·작성, 서버 AI 없음)
 *   start_draft_check / get_draft_check_result  조례안 점검 시작 → 진행률·결과 조회 (src/mcp/draft-check.js)
 *   make_amendment_text      개정문·신구조문대비표 글 (src/mcp/amend.js)
 *   write_amendment_hwpx     개정안·입법예고문 한글 파일을 out/mcp/에 만든다 (src/mcp/amend.js)
 *   write_enactment_hwpx     제정안·전부개정안과 입법예고문 한글 파일을 out/mcp/에 만든다 (src/mcp/enact.js)
 *   write_cost_docs_hwpx     비용추계서·미첨부 사유서 한글 파일을 out/mcp/에 만든다 (src/mcp/cost.js)
 *   delegated_ordinance_kit  조례 만들기 도우미 — 상위법이 맡긴 일, 다른 지자체 조례, 뼈대 초안 글, 대조 (src/mcp/delegate.js, 읽기 전용)
 *   (영향·시점 — 읽기 전용)
 *   ordinance_impact         법령(조)이 바뀔 때 영향받는 우리 자치법규·위임 공백 (src/mcp/impact.js)
 *   applicable_version       기준일에 시행 중이던 판과 조문·경과규정 (src/mcp/version.js)
 *   recent_law_changes       기간 안에 개정·시행된 법령 가운데 우리 자치법규가 인용한 것과 영향 (src/mcp/changes.js)
 *   verify_citations         AI가 쓴 글의 법령·자치법규 인용 대조 — 있음·없음·삭제·이름 바뀜·분법·내용 다를 수 있음 (src/mcp/verify.js)
 *
 * 등급·칸·종류 말은 src/checkup/bucket.js 와 src/report/checkup-items*.js 의 것을 그대로 쓴다(여기서 다시 정하지 않는다).
 * 내보내지 않는 것: 의견·해제 기록(out/stats/opinions), 담당 부서, 작업 기록(작업 번호), .env 값, 담당자 정보(author.json).
 *   — 응답은 아래 함수들이 고른 칸만 담는다(받은 객체를 통째로 넘기지 않는다). test/mcp.test.js 가 지킨다.
 */
import { resolveHome } from '../home.js';
import { batchResult, snapshotSigungu } from '../checkup/stats.js';
import { checkupItems, bucketCounts, bucketGroups, KINDS, tagLabel } from '../report/checkup-items.js';
import { BUCKET_UI, GRADE } from '../report/checkup-items-view.js';
import { CERTAINTY } from '../checkup/bucket.js';
import { delegationSourcesOf } from '../checkup/rights.js';
import { storedFeeFindings } from '../checkup/byeolpyo-fees.js';
import { maskOc, lawKey, searchOwnOrdinances, getOrdinance, findLaw } from '../law/api.js';
import { CAUTION, NO_KEY, ToolError, squeeze, str, clampInt, dot, homeOf, withLaw, noteOf } from './common.js';
import { collectReferences } from '../enact/reference.js';
import { runWithContext } from '../context.js';
import { DRAFT_TOOLS } from './draft-check.js';
import { AMEND_TOOLS } from './amend.js';
import { ENACT_TOOLS } from './enact.js';
import { IMPACT_TOOL } from './impact.js';
import { VERSION_TOOL } from './version.js';
import { VERIFY_TOOLS } from './verify.js';
import { CHANGES_TOOL } from './changes.js';
import { COST_TOOL } from './cost.js';
import { DELEGATE_TOOL } from './delegate.js';
import { loadMandatory, mandatoryView, placeOfHome } from '../law/mandatory.js';

export { CAUTION, NO_KEY, ToolError };

/** 저장된 검진 결과 — 없으면 그 시·도에서 결과가 있는 곳을 알려 준다 */
function checkupOf(home) {
  const r = batchResult(home.org);
  if (r) return withAnnexFees(home, r);
  const around = [...(batchResult(home.sidoName) ? [home.sidoName] : []), ...snapshotSigungu(home.sidoName)];
  throw new ToolError(`“${home.org}”의 검진 결과가 저장본에 없습니다.`
    + (around.length ? ` ${home.sidoName}에서 결과가 있는 곳: ${around.slice(0, 40).join(', ')}${around.length > 40 ? ' 등' : ''}` : ' 시·군·구 이름을 다시 확인해 주세요.'));
}

// ── 별표 판정 ──────────────────────────────────────────────────────────────
// 건강검진의 별표 판정(src/checkup/byeolpyo-fees.js 요금 annexFees, src/checkup/byeolpyo-scan.js 별표 글의 법령 인용·옛 이름·과태료)은
// 보고서와 같은 항목(checkupItems)으로 들어온다. 별표에서 나온 항목은 자리(where)가 “별표 N”이거나 요금 항목(annexFee)이다.
const ANNEX_AT = /별표(?:\s*\d+(?:의\s*\d+)?)?/g;
export const isAnnexItem = (x) => x.tag === 'annexFee' || /(?:^|,\s*)별표/.test(x.where ?? '');
const feeMemo = new Map(); // 기관 → { at, list } — 저장해 둔 별표 글로 판정하는 데 몇 초 걸려 10분 기억한다
const FEE_TTL = 10 * 60e3;
function storedFees(org) {
  const m = feeMemo.get(org);
  if (m && Date.now() - m.at < FEE_TTL) return m.list;
  const list = storedFeeFindings(org); // 저장본이 없거나 읽지 못하면 []
  feeMemo.set(org, { at: Date.now(), list });
  return list;
}
/**
 * 검진 결과에 별표 요금 판정 칸(annexFees)이 없으면(별표 판정을 붙이기 전 검진) 저장해 둔 별표 글로 그때 판정해 더한다.
 * 별표 저장본이 없는 기관은 결과를 그대로 둔다(아무 말 없이). 별표 글의 인용·옛 이름·과태료는 검진을 다시 해야 들어온다.
 */
export function withAnnexFees(home, r) {
  if (!r || Array.isArray(r.annexFees)) return r;
  const list = storedFees(home.org);
  return list.length ? { ...r, annexFees: list } : r;
}
const annexKind = (x) => (x.tag === 'annexFee' ? tagLabel(x.tag) : `별표 ${KINDS[x.cat]?.[0] ?? x.cat}`);

// 담당 부서를 적은 줄은 내보내지 않는다(위임 공백의 “… 담당 부서: ○○과”)
const noDept = (lines) => (lines ?? []).filter((l) => !/담당\s*부서\s*:/.test(String(l)));
const boxOf = (x) => (x.fold ? 4 : x.bucket);

/** 항목 하나 → 응답에 담을 칸만 (등급·종류 말은 보고서와 같은 것) */
function itemOut(x, { full = false } = {}) {
  const o = {
    자치법규: x.group.name,
    구분: x.group.kind,
    조문: [x.where, x.sub ? `(${x.sub})` : ''].filter(Boolean).join('') || null,
    칸: BUCKET_UI[boxOf(x)].title,
    등급: GRADE[boxOf(x)],
    종류: KINDS[x.cat]?.[0] ?? x.cat,
    세부종류: tagLabel(x.tag),
    문제: x.prob,
    이렇게_하세요: x.todo,
    원문주소: x.group.link || null,
  };
  if (x.n > 1) o.곳수 = x.n;
  if (isAnnexItem(x)) o.별표 = [...new Set(String(x.where ?? '').match(ANNEX_AT) ?? ['별표'])].map((s) => s.replace(/\s+/g, ' ')).join(', ');
  if (full) {
    o.근거 = (x.basis ?? []).map(([k, v]) => ({ 이름: k, 내용: v }));
    o.자세히 = noDept(x.more);
    o.관련주소 = (x.links ?? []).map((l) => ({ 이름: l.label, 주소: l.url }));
  }
  return o;
}

const dataDay = (r) => ({
  검진일: dot(r.judgedAt ?? r.date),
  법제처_자료: r.dataFrom && r.dataTo && r.dataFrom !== r.dataTo ? `${dot(r.dataFrom)} ~ ${dot(r.dataTo)} (주로 ${dot(r.dataMain ?? r.dataTo)})` : dot(r.dataTo ?? r.date),
});

/** 1. 검진 결과 요약 */
function checkupSummary(args) {
  const home = homeOf(args.jurisdiction);
  return { ...summaryFrom(home, checkupOf(home), args), ...mandatoryOut(home) };
}
/**
 * 법제처 ‘필수 자치법규 마련현황’ 요약 — 이 PC에 받아 둔 것(7일 안)만 덧붙인다. 여기서 법제처를 부르지 않는다(src/law/mandatory.js).
 * 법제처 집계라 우리 위임 공백 판정과 다를 수 있다.
 */
export function mandatoryOut(home, data = loadMandatory(home.sidoKey)) {
  if (!data) return {};
  const place = placeOfHome(home);
  const v = mandatoryView(data, place);
  if (v.pickSummary?.place !== place) return {};
  const p = v.pickSummary;
  return {
    법제처_필수_자치법규_마련현황: {
      기관: p.place === '본청' ? `${v.sidoName} 본청` : `${v.sidoName} ${p.place}`,
      마련률: `${p.rate}%`, 대상: p.total, 마련: p.done, 미마련: p.missing,
      미마련_목록: v.missing.slice(0, 30).map((x) => ({ 법령: x.law, 조문: x.at, 조문_제목: x.title || null })),
      ...(v.missing.length > 30 ? { 더_있음: `미마련 ${v.missing.length}건 가운데 30건만 보였습니다.` } : {}),
      받은_날: dot(v.fetchedDay),
      출처: `${v.source.name} (${v.source.page})`,
      주의: '법제처 집계를 옮긴 것입니다. 우리 건강검진의 위임 공백 판정과 기준이 달라 서로 다를 수 있습니다.',
      ...(v.note ? { 안내: v.note.text, 옛_표: v.note.old.map((o) => `${o.name} (${o.page})`) } : {}),
    },
  };
}
/** 검진 결과(r) → 요약 응답. 시험에서 꾸민 결과를 넣어 볼 수 있게 따로 둔다 */
export function summaryFrom(home, r, args = {}) {
  const top = clampInt(args.top, 10, 1, 30);
  const items = checkupItems(r);
  const c = bucketCounts(items);
  const groups = bucketGroups(items);
  const box = (b) => ({ 건수: c[b].n, 자치법규수: c[b].ords, 뜻: BUCKET_UI[b].what });
  // 종류별 건수 — 종류 차례는 보고서(KINDS)와 같게
  const kinds = Object.keys(KINDS).map((k) => {
    const mine = items.filter((x) => x.cat === k);
    const n = (b) => mine.filter((x) => boxOf(x) === b).reduce((m, x) => m + x.n, 0);
    return { 종류: KINDS[k][0], 뜻: KINDS[k][1], [BUCKET_UI[1].title]: n(1), [BUCKET_UI[2].title]: n(2), [BUCKET_UI[3].title]: n(3), [BUCKET_UI[4].title]: n(4), 확실도: CERTAINTY[k] === 'sure' ? '원문 대조로 확인한 점검' : '자동 판정이 자주 틀리는 점검' };
  }).filter((k) => [1, 2, 3, 4].some((b) => k[BUCKET_UI[b].title]));
  // 급한 것 — 고쳐야 할 것부터, 모자라면 확인이 필요한 것 (칸 안 차례는 보고서와 같게)
  const urgentAll = [1, 2].flatMap((b) => groups.find((g) => g.bucket === b).groups.flatMap((g) => g.items));
  const urgent = urgentAll.slice(0, top).map((x) => itemOut(x));
  const out = {
    지자체: home.org,
    ...(home.note ? { 이름_읽은_방법: home.note } : {}),
    자료_기준일: dataDay(r),
    점검한_자치법규: r.ordinances,
    ...(r.kinds && Object.keys(r.kinds).length ? { 종류별_자치법규: r.kinds } : {}),
    세_칸: { [BUCKET_UI[1].title]: box(1), [BUCKET_UI[2].title]: box(2), [BUCKET_UI[3].title]: box(3), 합계: c.total },
    [BUCKET_UI[4].title]: { ...box(4), 셈: BUCKET_UI[4].apart },
    종류별_건수: kinds,
    급한_것: urgent,
    ...annexOut(items, r),
    ...(urgentAll.length > urgent.length ? { 더_있음: `급한 것 ${urgentAll.length}건 가운데 ${urgent.length}건만 보였습니다. top을 늘리거나 ordinance_checkup_detail로 조례 이름을 넣어 보세요.` } : {}),
    ...(r.home?.partial ? { 알림: '이 지자체는 자치법규 목록이 덜 들어온 상태로 점검했습니다. 건수가 실제보다 적을 수 있습니다.' } : {}),
    주의: CAUTION,
  };
  return out;
}

/** 요약의 별표 판정 칸 — 별표에서 나온 항목이 없으면 칸째 뺀다 */
function annexOut(items, r) {
  const annex = items.filter(isAnnexItem).sort((a, b) => boxOf(a) - boxOf(b) || a.order - b.order);
  if (!annex.length) return {};
  const n = (list, b) => list.filter((x) => boxOf(x) === b).reduce((m, x) => m + x.n, 0);
  const kinds = [...new Set(annex.map(annexKind))].map((k) => ({ 갈래: k, 건수: annex.filter((x) => annexKind(x) === k).reduce((m, x) => m + x.n, 0) }));
  const stored = r.annexFees?.[0]?.stored;
  return {
    별표_판정: {
      칸별_건수: Object.fromEntries([1, 2, 3, 4].map((b) => [BUCKET_UI[b].title, n(annex, b)]).filter(([, v]) => v)),
      갈래별_건수: kinds,
      ...(stored ? { 별표_글_저장일: dot(stored) } : {}),
      앞의_것: annex.slice(0, 5).map((x) => itemOut(x)),
      보는_법: '저장해 둔 별표 글로 본 판정입니다. 위 건수에 이미 들어 있습니다. ordinance_checkup_detail에 자치법규 이름을 넣으면 별표 위치와 근거를 봅니다.',
    },
  };
}

/** 2. 조례 하나 자세히 */
function ordinanceDetail(args) {
  const home = homeOf(args.jurisdiction);
  const want = str(args.ordinance).replace(/[「」]/g, '').trim();
  if (!want) throw new ToolError('자치법규 이름(일부만 적어도 됨)을 적어 주세요. 예) 건축 조례');
  return detailFrom(home, checkupOf(home), args);
}
/** 검진 결과(r) → 조례 하나의 항목별 응답 */
export function detailFrom(home, r, args = {}) {
  const want = str(args.ordinance).replace(/[「」]/g, '');
  const max = clampInt(args.max_items, 30, 1, 100);
  const items = checkupItems(r);
  const key = lawKey(want);
  const hit = items.filter((x) => lawKey(x.group.name).includes(key));
  const names = [...new Map(hit.map((x) => [x.group.key, x.group.name])).values()];
  const base = { 지자체: home.org, ...(home.note ? { 이름_읽은_방법: home.note } : {}), 자료_기준일: dataDay(r), 찾은_말: want };
  if (!names.length) {
    return { ...base, 결과: '검진 결과에 이 이름이 든 항목이 없습니다. 찾은 문제가 없는 자치법규이거나 이름이 다를 수 있습니다.', 주의: CAUTION };
  }
  // 이름이 꼭 같은 것이 있으면 그것만, 아니면 셋까지는 함께 보여 주고 더 많으면 이름을 고르게 한다
  const exact = names.filter((n) => lawKey(n) === key);
  const pickNames = exact.length ? exact : names;
  if (pickNames.length > 3) {
    const count = (n) => hit.filter((x) => x.group.name === n).reduce((m, x) => m + x.n, 0);
    return {
      ...base, 결과: `이름에 “${want}”이(가) 든 자치법규가 ${pickNames.length}건입니다. 이름을 더 적어 다시 불러 주세요.`,
      후보: pickNames.slice(0, 30).map((n) => ({ 자치법규: n, 건수: count(n) })),
      ...(pickNames.length > 30 ? { 더_있음: `${pickNames.length - 30}건 더 있습니다.` } : {}),
      주의: CAUTION,
    };
  }
  const mine = hit.filter((x) => pickNames.includes(x.group.name)).sort((a, b) => boxOf(a) - boxOf(b) || a.order - b.order);
  // 이 조례 별표와 금액을 맞댄 규칙 별표(요금) — 항목은 규칙 쪽에 있어 따로 보여 준다
  const feeRel = items.filter((x) => x.tag === 'annexFee' && !pickNames.includes(x.group.name) && (x.basis ?? []).some(([k, v]) => k === '조례 별표' && pickNames.some((nm) => String(v).includes(`「${nm}」`))));
  const annexN = mine.filter(isAnnexItem).reduce((m, x) => m + x.n, 0);
  const n = (b) => mine.filter((x) => boxOf(x) === b).reduce((m, x) => m + x.n, 0);
  return {
    ...base,
    자치법규: pickNames,
    칸별_건수: { [BUCKET_UI[1].title]: n(1), [BUCKET_UI[2].title]: n(2), [BUCKET_UI[3].title]: n(3), [`${BUCKET_UI[4].title}(${BUCKET_UI[4].apart})`]: n(4) },
    항목: mine.slice(0, max).map((x) => itemOut(x, { full: true })),
    ...(mine.length > max ? { 더_있음: `${mine.length - max}건 더 있습니다. max_items를 늘려 다시 불러 주세요.` } : {}),
    ...(annexN ? { 별표_항목: `${annexN}건은 저장해 둔 별표 글에서 나왔습니다. 항목의 ‘별표’ 칸이 자리입니다.` } : {}),
    ...(feeRel.length ? { 이_조례_별표와_맞댄_규칙_별표: feeRel.slice(0, 10).map((x) => itemOut(x, { full: true })) } : {}),
    주의: CAUTION,
  };
}

/** 3. 조례 원문 */
async function ordinanceText(args) {
  const home = homeOf(args.jurisdiction);
  const want = str(args.ordinance).replace(/[「」]/g, '');
  if (!want) throw new ToolError('자치법규 이름(일부만 적어도 됨)을 적어 주세요. 예) 건축 조례');
  const maxChars = clampInt(args.max_chars, 20000, 500, 60000);
  const only = (Array.isArray(args.articles) ? args.articles : ['string', 'number'].includes(typeof args.articles) ? String(args.articles).split(/[,ㆍ]/) : []).map((a) => String(a).replace(/\s+/g, '')).filter(Boolean)
    .map((a) => { const m = a.match(/^제?(\d+)(?:조(?:의(\d+))?.*)?$/); return m ? `제${+m[1]}조${m[2] ? `의${+m[2]}` : ''}` : a; }); // “3”ㆍ“3조”ㆍ“제3조제1항”도 제3조로
  const base = { 지자체: home.org, ...(home.note ? { 이름_읽은_방법: home.note } : {}), 찾은_말: want };
  const { result, notes, failed, keyless } = await withLaw(async () => {
    const found = (await searchOwnOrdinances(want, home, { limit: 30 })).filter((f) => f.org === home.org);
    if (!found.length) return { none: true };
    const key = lawKey(want);
    const exact = found.filter((f) => lawKey(f.name) === key);
    const pick = exact[0] ?? (found.length === 1 ? found[0] : null);
    if (!pick) return { cands: found };
    // 이름은 찾았는데 원문이 저장본에 없을 수 있다(키 없는 PC) — 찾은 이름과 원문 주소는 알려 준다
    try { return { ord: await getOrdinance(pick.mst) }; } catch (e) { return { pick, why: e.message }; }
  });
  if (failed) return { ...base, 결과: `원문을 가져오지 못했습니다. ${failed}`, ...noteOf(notes) };
  if (result.none) return { ...base, 결과: '이 이름이 든 자치법규를 찾지 못했습니다. 이름을 다시 확인해 주세요.', ...noteOf(notes) };
  if (result.pick) {
    return {
      ...base, 자치법규: result.pick.name, 시행일: dot(result.pick.effective), 원문주소: `https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=${encodeURIComponent(result.pick.mst)}`,
      결과: `자치법규는 찾았지만 조문 글을 가져오지 못했습니다. ${keyless ? '저장본에 이 원문이 없습니다. 법제처 인증키(LAW_OC)를 설정하면 가져옵니다.' : maskOc(result.why)} 원문 주소에서 직접 볼 수 있습니다.`,
      ...noteOf(notes),
    };
  }
  if (result.cands) {
    return { ...base, 결과: `이름에 “${want}”이(가) 든 자치법규가 ${result.cands.length}건입니다. 이름을 그대로 적어 다시 불러 주세요.`, 후보: result.cands.map((f) => ({ 자치법규: f.name, 시행일: dot(f.effective) })), ...noteOf(notes) };
  }
  const o = result.ord;
  const arts = only.length ? o.articles.filter((a) => only.includes(a.label)) : o.articles;
  const shown = [];
  let used = 0;
  for (const a of arts) {
    if (shown.length && used + a.text.length > maxChars) break;
    shown.push({ 조: a.label, 제목: a.title || null, 글: a.text.length > maxChars ? a.text.slice(0, maxChars) + ' …(잘림)' : a.text });
    used += a.text.length;
  }
  const rest = arts.slice(shown.length).map((a) => a.label);
  return {
    ...base,
    자치법규: o.name, 구분: o.kind, 시행일: dot(o.effective), 원문주소: o.link,
    조문수: o.articles.length,
    조문: shown,
    ...(rest.length ? { 더_있음: `글이 길어 ${rest.length}개 조는 뺐습니다. articles에 조 번호를 넣어 다시 불러 주세요: ${rest.join(', ')}` } : {}),
    ...(only.some((x) => !o.articles.some((a) => a.label === x)) ? { 알림: `요청한 조(${only.filter((x) => !o.articles.some((a) => a.label === x)).join(', ')})가 이 자치법규에 없습니다.` } : {}),
    별표_목록: o.annexes.map((t) => ({ 번호: t.no || null, 제목: t.title, 구분: t.kind || null, 파일주소: t.download || null })),
    부칙수: o.addenda.length,
    ...noteOf(notes),
  };
}

const DELEG_KIND = { deleg: '조례로 정하게 한 조항', rule: '업무규정·공급규정에 맡긴 조항', mirror: '다른 조를 준하게 한 조항' };

/** 4. 상위법 위임 조항 찾기 — 조례 위임 조문 색인(src/checkup/rights.js delegationSourcesOf)을 그대로 쓴다 */
async function delegationClauses(args) {
  const want = str(args.law).replace(/[「」]/g, '').replace(/\s*제\s*\d+\s*조[제\d조항호의\s]*$/, '').trim(); // “「건축법」 제5조”로 적어도 법 이름만
  if (!want) throw new ToolError('법령 이름을 적어 주세요. 예) 평생교육법, 건축법 시행령');
  const word = str(args.keyword);
  const max = clampInt(args.max_items, 40, 1, 100);
  const base = { 찾은_법령: want };
  const { result, notes, failed } = await withLaw(() => findLaw(want));
  if (failed) return { ...base, 결과: `법령을 가져오지 못했습니다. ${failed}`, ...noteOf(notes) };
  if (!result?.law) return { ...base, 결과: '이 이름의 현행 법령을 찾지 못했습니다. 이름을 다시 확인해 주세요.', ...noteOf(notes) };
  const law = result.law;
  const seen = new Set();
  const all = delegationSourcesOf(law).index.filter((x) => { const k = `${x.at}|${x.show}`; if (seen.has(k)) return false; seen.add(k); return true; });
  const list = word ? all.filter((x) => `${x.title} ${x.show} ${x.line}`.includes(word)) : all;
  return {
    법령: law.name,
    ...(result.renamedFrom && lawKey(result.renamedFrom) !== lawKey(law.name) ? { 알림: `“${result.renamedFrom}”은(는) 옛 이름입니다. 지금 이름은 「${law.name}」입니다.` } : result.abbrev ? { 알림: `“${result.abbrev}”은(는) 약칭입니다. 정식 이름은 「${law.name}」입니다.` } : {}),
    시행일: dot(law.effective), 원문주소: law.link ?? null,
    ...(word ? { 거른_말: word } : {}),
    위임_조항수: list.length,
    위임_조항: list.slice(0, max).map((x) => ({ 조문: x.at, 조_제목: x.title || null, 갈래: DELEG_KIND[x.kind] ?? x.kind, 글: x.show })),
    ...(list.length > max ? { 더_있음: `${list.length - max}건 더 있습니다. keyword로 거르거나 max_items를 늘려 주세요.` } : {}),
    ...(!list.length ? { 결과: word ? `“${word}”이(가) 든 조례 위임 조항이 없습니다.` : '이 법령에서 “조례로 정한다”류 조항을 찾지 못했습니다. 시행령·시행규칙도 따로 찾아보세요.' } : {}),
    ...noteOf(notes),
    주의: '글자 규칙으로 찾은 조항입니다. 우리 지자체에 해당하는 위임인지는 조문을 읽고 판단하세요. 법률 자문이 아닙니다.',
  };
}

/** 5. 다른 시·도 비교 — 제정 지원의 유사 조례 찾기(src/enact/reference.js collectReferences)를 그대로 쓴다 */
async function compareRegions(args) {
  const want = str(args.topic);
  if (!want) throw new ToolError('주제나 조례 이름을 적어 주세요. 예) 경계선지능인 평생교육 지원 조례');
  const given = str(args.jurisdiction);
  const home = homeOf(given || '대전광역시');
  const max = clampInt(args.max_items, 5, 1, 10);
  const base = { 찾은_말: want, 기준_지자체: given ? home.org : `${home.org}(지정하지 않아 기본값)` };
  const { result, notes, failed, keyless } = await withLaw(() => collectReferences({ name: want, laws: [], maxSimilar: max, home }));
  if (failed) return { ...base, 결과: `비교 자료를 가져오지 못했습니다. ${failed}`, ...noteOf(notes) };
  const list = result.similar.map((s) => ({
    지자체: s.region, 자치법규: s.name, 시행일: dot(s.effective), 원문주소: s.link,
    이름_닮은_정도: Math.round(s.score * 100) + '%',
    조문_목차: s.toc.slice(0, 40).map((t) => `${t.label}${t.title ? `(${t.title})` : ''}`),
  }));
  return {
    ...base,
    ...(result.existing?.length ? { 우리_지자체에_이미_있는_것: result.existing.slice(0, 5), 알림: '우리 지자체에 비슷한 이름의 조례가 이미 있습니다. 새로 만들기보다 개정이 맞는지 보세요.' } : {}),
    다른_지자체_조례: list,
    ...(!list.length ? { 결과: keyless ? '저장본에서 비슷한 조례를 찾지 못했습니다. 법제처 인증키(LAW_OC)를 설정하면 전국에서 찾습니다.' : '이름이 비슷한 다른 지자체 조례를 찾지 못했습니다. 주제어를 바꿔 보세요.' } : {}),
    ...(list.length ? { 더_보기: '조문 글은 get_ordinance_text로 지자체와 조례 이름을 넣어 가져오세요.' } : {}),
    ...noteOf(notes),
    주의: '이름이 비슷한 조례를 고른 것입니다. 내용이 같은 주제인지는 원문을 보고 판단하세요. 법률 자문이 아닙니다.',
  };
}

const JUR = { type: 'string', description: '지자체 이름. 시·도 또는 시·도 + 시·군·구. 줄임말·옛 이름도 됨. 예) 대전광역시, 대전 서구, 경기도 수원시, 전라남도' };

export const TOOLS = [
  {
    name: 'checkup_summary',
    description: '지자체 자치법규(조례·규칙) 건강검진 결과 요약. 고쳐야 할 것 / 확인이 필요한 것 / 참고 세 칸과 따로 세는 ‘자동 판정이 어려운 것’, 종류별 건수, 자료 기준일, 급한 것 상위 몇 건을 돌려준다. 이 PC에 받아 둔 법제처 ‘필수 자치법규 마련현황’(마련률과 미마련 법령 조문)이 있으면 함께 붙인다. 저장된 결과만 읽는다(법제처 키 필요 없음).',
    inputSchema: { type: 'object', properties: { jurisdiction: JUR, top: { type: 'integer', description: '급한 것을 몇 건 보일지 (기본 10, 최대 30)', minimum: 1, maximum: 30 } }, required: ['jurisdiction'] },
    run: checkupSummary,
  },
  {
    name: 'ordinance_checkup_detail',
    description: '자치법규 하나의 검진 결과를 항목별로 자세히. 조문, 등급(칸), 무엇이 문제인지, 근거, ‘이렇게 하세요’ 문구, 원문 주소를 돌려준다. 저장된 검진 결과만 읽는다(법제처 키 필요 없음).',
    inputSchema: { type: 'object', properties: { jurisdiction: JUR, ordinance: { type: 'string', description: '자치법규 이름. 일부만 적어도 됨. 예) 건축 조례' }, max_items: { type: 'integer', description: '항목을 몇 건까지 보일지 (기본 30, 최대 100)', minimum: 1, maximum: 100 } }, required: ['jurisdiction', 'ordinance'] },
    run: ordinanceDetail,
  },
  {
    name: 'get_ordinance_text',
    description: '자치법규 원문(조문 글, 별표 목록, 원문 주소)을 가져온다. 법제처 키가 있으면 법제처에서, 없으면 저장본에서만 찾는다.',
    inputSchema: { type: 'object', properties: { jurisdiction: JUR, ordinance: { type: 'string', description: '자치법규 이름. 일부만 적으면 후보를 보여 준다. 예) 대전광역시 건축 조례' }, articles: { type: 'array', items: { type: 'string' }, description: '이 조만 가져오기. 예) ["제3조", "제5조의2"]' }, max_chars: { type: 'integer', description: '조문 글을 몇 자까지 (기본 20000, 최대 60000)', minimum: 500, maximum: 60000 } }, required: ['jurisdiction', 'ordinance'] },
    run: ordinanceText,
  },
  {
    name: 'find_delegation_clauses',
    description: '법령(법률·시행령·시행규칙) 이름을 받아 “조례로 정한다”처럼 조례에 맡긴 조항을 찾아 준다. 조례를 새로 만들거나 근거를 확인할 때 쓴다. 법제처 키가 있으면 법제처에서, 없으면 저장본에서만 찾는다.',
    inputSchema: { type: 'object', properties: { law: { type: 'string', description: '법령 이름. 약칭·옛 이름도 됨. 예) 평생교육법, 건축법 시행령' }, keyword: { type: 'string', description: '이 말이 든 조항만 (선택). 예) 사용료' }, max_items: { type: 'integer', description: '조항을 몇 건까지 보일지 (기본 40, 최대 100)', minimum: 1, maximum: 100 } }, required: ['law'] },
    run: delegationClauses,
  },
  {
    name: 'compare_other_regions',
    description: '주제나 조례 이름을 받아 다른 지자체의 비슷한 조례 목록(이름, 시행일, 조문 목차, 원문 주소)을 돌려준다. 법제처 키가 있으면 전국에서, 없으면 저장본에서만 찾는다. 전국을 찾을 때는 1분쯤 걸릴 수 있다.',
    inputSchema: { type: 'object', properties: { topic: { type: 'string', description: '주제나 조례 이름. 예) 경계선지능인 평생교육 지원 조례, 청년 기본 조례' }, jurisdiction: { ...JUR, description: '우리 지자체(이곳 조례는 빼고 찾는다). 비우면 대전광역시 기준. 시·군·구를 적으면 다른 시·군·구 조례까지 본다.' }, max_items: { type: 'integer', description: '몇 곳까지 보일지 (기본 5, 최대 10)', minimum: 1, maximum: 10 } }, required: ['topic'] },
    run: compareRegions,
  },
  // 2단계 — 조례안 점검(시작 → 결과 조회), 개정문·대비표, 한글 파일
  ...DRAFT_TOOLS,
  ...AMEND_TOOLS,
  ...ENACT_TOOLS,
  // 조례 만들기 도우미(읽기 전용) — 한글 파일은 write_enactment_hwpx, 점검은 start_draft_check로 잇는다 (src/mcp/delegate.js)
  DELEGATE_TOOL,
  COST_TOOL,
  // 영향 지도·시점별 적용 법령 (읽기 전용, src/mcp/impact.js·version.js)
  IMPACT_TOOL,
  CHANGES_TOOL,
  VERSION_TOOL,
  // AI 초안 인용 검증
  ...VERIFY_TOOLS,
];

/**
 * 도구 부르기 — 결과 객체를 돌려준다. 이름을 못 읽은 것 같은 사용자 쪽 문제는 ToolError
 * 도구 안에서 쓰는 “우리 기관·담당자”는 요청 저장소(src/context.js)에 넣어 둔다 — 그래야 getHome()·loadAuthor()가
 * 설정 파일(author.json)을 읽지 않는다. 기관은 넣은 지자체 이름(없으면 대전광역시), 담당자는 비워 둔다(○○).
 */
export async function callTool(name, args = {}) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) throw new ToolError(`모르는 도구입니다: ${name}`);
  const a = args && typeof args === 'object' ? squeeze(args) : {};
  let home;
  try { home = resolveHome(str(a.jurisdiction) || '대전광역시'); } catch { home = resolveHome('대전광역시'); }
  return runWithContext({ home, author: null }, () => tool.run(a));
}
