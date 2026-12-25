/**
 * 건강검진 → 일괄개정조례안. 정비안(자치법규마다 하나)을 의회에 한 번에 올리는 형식으로 묶는다.
 *
 * 형식은 실제 의결된 일괄개정조례를 따른다 (광주 동구 2025 「…41개 조례 일괄개정조례」, 부산 사하구 2021, 대전 2014 일괄정비규칙):
 *   제1조(목적) … 일괄 정비함을 목적으로 한다.
 *   제2조(정비대상) 정비대상 조례와 그 내용은 별표와 같다.
 *   부칙 제1조(시행일) · 제2조(유효기간 — 반영이 끝나면 효력을 다한다)
 *   [별표] 연번 | 자치법규명 | 조·항·호 | 현행 | 개정 | 비고
 * 조례는 의회 의결, 규칙은 단체장이 정하므로 조례안과 규칙안을 따로 만든다.
 * 고칠 것·위치·확인 사항은 정비안(fix.js)과 같은 규칙으로 정한다(AI 없음).
 */
import fs from 'node:fs';
import path from 'node:path';
import { getOrdinance } from '../law/api.js';
import { safeFileName } from '../bill/text.js';
import { structureOrdinance } from '../ordinance/structure.js';
import { planCheckupFixes, editsFor, cautionOf, writtenForms, KIND_LABEL } from './fix.js';
import { resolveHome } from '../home.js';
import { numberPrefix } from '../amend-cli.js';
import { writeBulkHwpx, billCover, upperLawNames } from '../hwpx/amend-doc.js';
import { buildNotice, councilOwned, councilSubmitCheck, COUNCIL_NOTE, submitterOf, daejeonSheet } from '../notice/index.js';
import { relatedNamesOnly } from '../notice/related.js';
import { writeDaejeonNoticeHwpx } from '../hwpx/daejeon-notice.js';
import { writeOrgNoticeHwpx } from '../hwpx/org-notice.js';
import { findLocalRules } from '../procedure/local-rules.js';
import { loadAuthor } from '../opinion/index.js';
import { iGa } from '../ordinance/josa.js';
import { h, page, tiles, checkBadge, callout, PRINT_OPEN_JS } from '../report/style.js';

// “곳” = 실제로 고치는 자리(행의 조·항·호 수) — 한 행에 여러 자리를 모아 적은 것도 자리마다 센다 (검진 보고서의 “곳”처럼)
const places = (rows) => rows.reduce((n, r) => n + (r.units?.length || 1), 0);

const safe = safeFileName;

/**
 * 이름이 바뀌며 뒤 조사도 달라지는 곳(“「○○법」과” → “「○○ 특례」와”)은 조사까지 적은 행으로 나눈다 —
 * 이름만 적으면 별표대로 고친 글이 “「○○ 특례」과”가 된다(2026. 12. 25.)
 */
export function josaRows(row, edits) {
  const own = edits.filter((e) => row.units.includes(e.target) && e.find?.startsWith(`「${row.from}」`) && e.replace?.startsWith(`「${row.to}」`) && /^[가-힣]{1,3}$/.test(e.find.slice(row.from.length + 2)));
  if (!own.length) return [row];
  const by = new Map();
  for (const e of own) (by.get(e.find) ?? by.set(e.find, { ...row, units: [], cells: [e.find, e.replace] }).get(e.find)).units.push(e.target);
  // 같은 자리에 조사가 그대로인 곳도 있으면 이름만 적은 행도 남긴다
  const rest = row.units.filter((u) => !own.some((e) => e.target === u) || edits.some((e) => e.target === u && e.find === `「${row.from}」`));
  return [...(rest.length ? [{ ...row, units: rest }] : []), ...by.values()];
}

/** 검진 결과 → 정비 행 [{ ordinance, kind(조례|규칙), units, from, to, fixKind, note }] — 실제 조문에서 그 이름이 나오는 곳만 */
async function bulkRows(checkup) {
  const { groups, manual } = planCheckupFixes(checkup); // 인용 이슈 + 옛 중앙부처 이름(하나로 이어진 개편)
  const rows = [];
  const failed = []; // 조문을 받지 못한 자치법규 — 전체를 멈추지 않고 따로 알린다
  for (const { ordinance, fixes } of groups) {
    let st;
    try { st = structureOrdinance(await getOrdinance(ordinance.mst), { glued: true }); } catch (e) { failed.push({ ordinance, error: e.message }); continue; }
    const { used, edits } = editsFor(st, fixes);
    const other = manual.filter((m) => m.ordinance.mst === ordinance.mst);
    for (const u of used) {
      const c = cautionOf(u, other);
      // 제명 변경·약칭은 법제처 자료로 확인한 것, 오기·자치법규명 정정은 닮은 이름으로 고친 것이라 늘 확인
      // 옛 중앙부처 이름은 정부조직법 연혁으로 확인한 것 — 사무 일부가 다른 기관으로 간 이름만 확인 표시
      const sure = ['renamed', 'abbrev', 'bracket', 'localRenamed', 'ministry', 'joHo'].includes(u.kind);
      const note = sure ? (c ? `${KIND_LABEL[u.kind]} · 확인 필요(${c.tag})` : KIND_LABEL[u.kind]) : `${KIND_LABEL[u.kind]} · 확인 필요`;
      const caution = c?.text ?? (sure ? null : `「${u.to}」${iGa(u.to)} 맞는지 확인하세요 — 이름이 아주 닮은 현행 명칭으로 고친 것입니다`);
      // “현행” 칸은 조례에 실제로 적힌 글자 — 곳마다 다르게 적혔으면 행을 나눈다
      for (const w of writtenForms(u)) {
        const row = { ordinance: { ...ordinance, name: st.name }, kind: /규칙$/.test(st.name) ? '규칙' : '조례', units: w.units, from: w.from, to: u.to, fixKind: u.kind, note, caution };
        rows.push(...josaRows(row, edits));
      }
    }
  }
  rows.sort((a, b) => a.ordinance.name.localeCompare(b.ordinance.name, 'ko'));
  rows.failed = failed;
  return rows;
}

/** 한 종류(조례 또는 규칙)의 일괄개정안 내용 */
export function bulkDoc(rows, kind, home) {
  const ords = [...new Set(rows.map((r) => r.ordinance.name))];
  const n = ords.length;
  const org = home.ordPrefix ?? home.org;
  const eun = kind === '규칙' ? '은' : '는';
  // 옛 중앙부처 이름(낫표 밖 글자) — 법령 이름이 아니라 따옴표로 적고, 목적·이유도 따로 쓴다
  const ministry = rows.filter((r) => r.fixKind === 'ministry');
  const onlyMinistry = ministry.length === rows.length;
  const subject = onlyMinistry ? '중앙행정기관 명칭 변경' : '법령 제명 변경 등';
  const title = `${org} ${subject} 반영을 위한 ${n}개 ${kind} 일괄개정${kind}안`;
  // 목적·제안이유는 실제로 든 정비 종류에 맞춰 쓴다 (제명 변경이 없으면 “제명이 변경되었으나”라고 쓰지 않는다)
  const renamed = rows.filter((r) => r.fixKind === 'renamed');
  const abbrev = rows.filter((r) => r.fixKind === 'abbrev');
  const bracket = rows.filter((r) => r.fixKind === 'bracket');
  // 자치법규 제명 변경(그 자치법규 부칙으로 확인된 것)은 오기가 아니다 — 별표 비고와 같게 따로 센다
  const localRenamed = rows.filter((r) => r.fixKind === 'localRenamed');
  const joHo = rows.filter((r) => r.fixKind === 'joHo');
  const typo = rows.filter((r) => !['renamed', 'abbrev', 'bracket', 'localRenamed', 'ministry', 'joHo'].includes(r.fixKind));
  const purposes = [
    ...(renamed.length && localRenamed.length ? ['상위 법령 및 자치법규의 제명 변경을 반영하'] : renamed.length ? ['상위 법령 등의 제명 변경을 반영하'] : localRenamed.length ? ['인용하는 자치법규의 제명 변경을 반영하'] : []),
    ...(abbrev.length ? ['약칭으로 인용한 법령을 정식 제명으로 고치'] : []),
    ...(typo.length ? ['인용 명칭의 오기를 바로잡'] : []),
    ...(bracket.length ? ['낫표가 빠진 인용을 바로잡'] : []),
    ...(joHo.length ? ['인용 조문의 표기를 바로잡'] : []),
    ...(ministry.length ? ['정부조직 개편에 따른 중앙행정기관의 명칭 변경을 반영하'] : []),
  ];
  const purpose = purposes.map((p, i) => (i < purposes.length - 1 ? p + '고' : p + '기')).join(' ');
  // 정비하는 명칭의 종류도 실제로 든 것만 — 자치법규 행이 없으면 “법령의 명칭”
  const hasLocal = rows.some((r) => ['local', 'localRenamed'].includes(r.fixKind));
  const hasAdmin = rows.some((r) => r.fixKind === 'admin');
  const hasLaw = rows.some((r) => !['local', 'localRenamed', 'ministry'].includes(r.fixKind)); // 자치법규·부처 이름만 고치면 ‘법령’을 쓰지 않는다
  const named = [...(hasLaw ? ['법령'] : []), ...(hasAdmin ? ['행정규칙'] : []), ...(hasLocal ? ['자치법규'] : []), ...(ministry.length ? ['중앙행정기관'] : [])];
  const names = named.length > 1 ? `${named.slice(0, -1).join('ㆍ')} 및 ${named.at(-1)}의 명칭` : `${named[0]}의 명칭`;
  // 옛 중앙부처 이름은 조문에 그냥 적은 글자라 “인용하는”이 아니라 “규정된”
  const usedAs = onlyMinistry ? '규정된' : '인용하는';
  const lines = [
    `제1조(목적) 이 ${kind}${eun} ${purpose} 위하여 ${org} ${kind}에서 ${usedAs} ${names}을 일괄 정비함을 목적으로 한다.`,
    `제2조(정비대상) 정비대상 ${kind}${kind === '규칙' ? '과' : '와'} 그 내용은 별표와 같다.`,
  ];
  const addenda = [`제1조(시행일) 이 ${kind}${eun} 공포한 날부터 시행한다.`, `제2조(유효기간) 이 ${kind}${eun} 공포 후 1개월까지 효력을 가진다.`];
  const table = [['연번', '자치법규명', '조ㆍ항ㆍ호', '현  행', '개  정', '비 고']];
  // 낫표 누락은 적힌 글자 그대로(「…법률 제38조 → 「…법률」 제38조)
  const cite = (r, n) => (r.fixKind === 'bracket' ? n : r.fixKind === 'ministry' || r.fixKind === 'joHo' ? `“${n}”` : `「${n}」`);
  rows.forEach((r, i) => table.push([String(i + 1), r.ordinance.name, r.units.join(', '), r.cells ? `“${r.cells[0]}”` : cite(r, r.from), r.cells ? `“${r.cells[1]}”` : cite(r, r.to), r.note]));
  const annex = {
    label: '별표', title: `${subject} 반영을 위한 ${org} ${kind} 정비대상(제2조 관련)`, rows: table,
    widths: [7, 18, 13, 22, 22, 18], // 연번 | 자치법규명 | 조ㆍ항ㆍ호 | 현행 | 개정 | 비고 — 한글 파일은 11pt 표(24차 D6): “연번”이 한 줄에, 법령 이름 칸은 넓게
    warn: rows.map((r) => /확인 필요/.test(r.note)),
    // “확인 필요” 이유(※ 연번 …) — 담당자용 메모라 의안 한글 파일 본문에는 넣지 않고(runBulk), 별표 미리 보기·정비안 보고서에만 보인다
    notes: rows.map((r, i) => (r.caution ? `※ 연번 ${i + 1}: ${r.caution}` : null)).filter(Boolean),
  };
  // [이어질 때, 끝날 때] 어미
  const causes = [
    ...(renamed.length ? [[`「${renamed[0].from}」 등 상위 법령의 제명이 변경되었으나 이를 인용하는 ${org} ${kind}에 반영되지 않았고`, `「${renamed[0].from}」 등 상위 법령의 제명이 변경되었으나 이를 인용하는 ${org} ${kind}에 반영되지 않아`]] : []),
    ...(abbrev.length ? [['법령을 약칭으로 인용한 곳이 있고', '법령을 약칭으로 인용한 곳이 있어']] : []),
    ...(localRenamed.length ? [['인용하는 자치법규 가운데 제명이 변경된 것이 있고', '인용하는 자치법규 가운데 제명이 변경된 것이 있어']] : []),
    ...(typo.length ? [['인용 명칭에 오기가 있고', '인용 명칭에 오기가 있어']] : []),
    ...(bracket.length ? [['인용 법령명의 낫표가 빠진 곳이 있고', '인용 법령명의 낫표가 빠진 곳이 있어']] : []),
    ...(joHo.length ? [['인용 조문의 표기가 맞지 않는 곳이 있고', '인용 조문의 표기가 맞지 않는 곳이 있어']] : []),
    ...(ministry.length ? [[`정부조직 개편으로 “${ministry[0].from}” 등 중앙행정기관의 명칭이 변경되었으나 ${org} ${kind}에 반영되지 않았고`, `정부조직 개편으로 “${ministry[0].from}” 등 중앙행정기관의 명칭이 변경되었으나 ${org} ${kind}에 반영되지 않아`]] : []),
  ];
  const reason = `${causes.map((c, i) => c[i < causes.length - 1 ? 0 : 1]).join(', ')}, ${n}개 ${kind}에서 ${usedAs} ${names}을 일괄 정비하려는 것임.`;
  const mainPoints = [
    ...(renamed.length ? [`법령 제명 변경 반영: ${places(renamed)}곳 (${[...new Set(renamed.map((r) => `「${r.from}」→「${r.to}」`))].slice(0, 3).join(', ')} 등)`] : []),
    ...(abbrev.length ? [`약칭을 정식 제명으로: ${places(abbrev)}곳`] : []),
    ...(localRenamed.length ? [`자치법규 제명 변경 반영: ${places(localRenamed)}곳`] : []),
    ...(typo.length ? [`인용 명칭 오기 정정: ${places(typo)}곳`] : []),
    ...(bracket.length ? [`낫표 누락 정정: ${places(bracket)}곳`] : []),
    ...(joHo.length ? [`인용 조문 표기 정정: ${places(joHo)}곳`] : []),
    ...(ministry.length ? [`중앙행정기관 명칭 변경 반영: ${places(ministry)}곳 (${[...new Set(ministry.map((r) => `“${r.from}”→“${r.to}”`))].slice(0, 3).join(', ')} 등)`] : []),
    `정비대상 ${kind}${kind === '규칙' ? '과' : '와'} 그 내용은 별표와 같음 (제2조)`,
  ];
  return { title, numberLine: `${numberPrefix(home.org)}${kind} 제        호`, lines, addenda, annex, reason, mainPoints, count: n, rows };
}

/** 의안 한글 파일에 쓸 내용 — 법규 문언만. 표 아래 ※ 메모(담당자용)는 빼고(서식 배치는 그대로, 메모 문단만 넣지 않음) 별표 미리 보기·정비안 보고서에만 남긴다 */
export const billDoc = (doc) => ({ ...doc, annex: { ...doc.annex, notes: [] } });

function renderBulkHtml(doc) {
  const review = places(doc.rows.filter((r) => /확인 필요/.test(r.note)));
  // 노란 줄(별표 행) 수와 확인할 곳(자리) 수 — 한 줄에 여러 조·항을 모은 행이 있으면 다르다
  const yellow = doc.rows.filter((r) => /확인 필요/.test(r.note)).length;
  // 비고의 “확인 필요”는 주황 표시로, 그 이유는 바로 아래 줄에
  const note = (t) => (/확인 필요/.test(t) ? `${h(t.replace(/\s*·?\s*확인 필요(\([^)]*\))?/, ''))}<br>${checkBadge(t.match(/확인 필요(\([^)]*\))?/)[0])}` : h(t));
  const body = `<p class="eyebrow">별표 미리 보기 · 한글 파일과 같은 내용</p>
<h1>${h(doc.title)}</h1>
<p class="lead">${h(doc.numberLine)}</p>
${tiles([
    { label: '정비대상', value: doc.count, unit: `개 ${doc.title.match(/개 (조례|규칙)/)?.[1] ?? ''}`, tone: 'blue' },
    { label: '고치는 곳', value: places(doc.rows), unit: '곳' },
    { label: '확인할 곳', value: review, unit: '곳', tone: review ? 'orange' : 'green' },
  ])}
${review ? callout([`노란 줄 ${yellow}줄(확인할 곳 ${review}곳${yellow !== review ? ' — 한 줄에 여러 조·항을 모은 줄이 있음' : ''})은 담당자가 확인할 곳입니다. 아래 줄의 설명을 보고, 맞으면 한글 파일 비고의 “확인 필요”를 지우고, 아니면 그 줄을 빼세요.`, '이 설명(※ 연번 …)은 담당자용이라 의안 한글 파일에는 넣지 않았습니다.'], '결재 전에 확인할 것') : ''}
<section class="card doc" style="margin-top:10px">
${doc.lines.map((l) => `<p>${h(l)}</p>`).join('')}
<p style="text-align:center;letter-spacing:.6em;margin:14px 0 6px;font-weight:700">부칙</p>${doc.addenda.map((l) => `<p>${h(l)}</p>`).join('')}
</section>
<h2>[${h(doc.annex.label)}] ${h(doc.annex.title)}</h2>
<div class="table-wrap"><table style="min-width:760px"><colgroup>${doc.annex.widths.map((w) => `<col style="width:${w}%">`).join('')}</colgroup><tr>${doc.annex.rows[0].map((c) => `<th>${h(c)}</th>`).join('')}</tr>${doc.annex.rows.slice(1).map((r, i) => {
    const needs = /확인 필요/.test(r[5]);
    return `<tr class="${needs ? 'needs' : ''}"><td class="num">${h(r[0])}</td><td>${h(r[1])}</td><td>${h(r[2])}</td><td>${h(r[3])}</td><td><b>${h(r[4])}</b></td><td>${note(r[5])}</td></tr>${doc.rows[i].caution ? `<tr class="needs note"><td></td><td colspan="5">${callout([doc.rows[i].caution])}</td></tr>` : ''}`;
  }).join('')}</table></div>
<footer>제명 변경은 법제처 법령 연혁으로, 약칭은 법제처 “법령약칭명”으로, 중앙행정기관 명칭은 정부조직법 연혁으로 확인한 것이고, 오기·명칭 정정은 이름이 아주 닮은 현행 명칭으로 고친 것입니다.</footer>`;
  return page(doc.title, body, PRINT_OPEN_JS);
}

/**
 * @returns [{ kind, title, count, rows: 별표 행 수, places: 고치는 자리 수, review: 확인 필요 자리 수, reviewRows: 확인 필요 별표 행(노란 줄) 수, files: { hwpx, notice, html } }]
 *   .council: 의회 소관이라 단체장 일괄개정안에서 뺀 자치법규 [{ name, kind, places, review: 확인 필요 자리 수, rows }],
 *   .submitCheck: 일괄개정안에 두되 제출 주체를 확인할 의정활동비·월정수당 조례 이름, .failed
 */
export async function runBulk(checkup, { outDir, noticeDate = null, author = loadAuthor(), log = () => {} } = {}) {
  const home = resolveHome(checkup.home.org);
  log('일괄개정안: 자치법규 조문에서 고칠 위치를 모으는 중…');
  const all = await bulkRows(checkup);
  // 의회 소관 자치법규(「○○의회 …」)는 단체장이 일괄개정안으로 올리지 않는다 — 따로 묶어 보고서에 “의회 소관이라 따로 정비”로
  const rows = all.filter((r) => !councilOwned(r.ordinance.name));
  const councilRows = all.filter((r) => councilOwned(r.ordinance.name));
  const local = await findLocalRules(home.org).catch(() => null);
  fs.mkdirSync(outDir, { recursive: true });
  const out = [];
  for (const kind of ['조례', '규칙']) {
    const list = rows.filter((r) => r.kind === kind);
    if (!list.length) continue;
    const doc = bulkDoc(list, kind, home);
    const base = path.join(outDir, safe(doc.title));
    const notice = buildNotice({ lawName: doc.title.replace(/안$/, ''), billTitle: doc.title, mode: 'amend', attachCompare: false, kind, org: home.org, reason: doc.reason, mainPoints: doc.mainPoints, author, noticeDate, local });
    // 의안 앞장 — 개별 개정안과 같은 틀(24차 D7). 이유·주요내용은 입법예고문과 같은 값, 관계법령은 별표 개정 칸의 상위 법령
    const laws = upperLawNames(list.filter((r) => r.fixKind !== 'ministry').map((r) => `「${r.to}」`));
    const cover = billCover({ mode: 'amend', reason: doc.reason, mainPoints: doc.mainPoints, submitter: submitterOf(home.org, notice), council: !!notice.council, laws, year: notice.year, period: { start: notice.start, end: notice.deadline }, regs: kind === '규칙' });
    // 노란 줄(확인 필요)이 있으면 한글 파일 이름에 _검토필요 — 노란 칠·“확인 필요”를 지우지 않은 채 결재에 올라가지 않게(24차 D44, 개별 정비안과 같은 규칙)
    const hwpx = base + (list.some((r) => /확인 필요/.test(r.note)) ? '_검토필요' : '') + '.hwpx';
    writeBulkHwpx(hwpx, { ...billDoc(doc), cover });
    const noticeFile = path.join(outDir, safe(notice.title) + '.hwpx');
    // 대전광역시 본청은 본청 서식으로 한 파일에(공고문 상자 + 의안 + 안·별표 + 관계법령 이름) — 일괄개정안은 대비표가 없고(별표가 현행·개정을 보여 줌),
    // 고치는 것이 인용한 법령 이름이라 조문 발췌 대신 이름과 확인 표시만 둔다
    if (notice.format === 'daejeon') {
      const sheet = daejeonSheet({ mode: 'amend', kind, reason: doc.reason, mainPoints: doc.mainPoints, laws, compare: false, submitter: submitterOf(home.org, notice), year: notice.year, month: notice.month });
      writeDaejeonNoticeHwpx(noticeFile, notice, { type: 'bulk', doc: billDoc(doc), sheet, related: relatedNamesOnly(laws) });
    } else writeOrgNoticeHwpx(noticeFile, notice, { org: home.org, type: 'bulk', doc: billDoc(doc) });
    fs.writeFileSync(base + '.html', renderBulkHtml(doc));
    out.push({ kind, title: doc.title, count: doc.count, rows: list.length, places: places(list), review: places(list.filter((r) => /확인 필요/.test(r.note))), reviewRows: list.filter((r) => /확인 필요/.test(r.note)).length, notes: doc.annex.notes, files: { hwpx, notice: noticeFile, html: base + '.html' } });
    log(`  ${doc.title} — ${out.at(-1).places}곳 (확인 필요 ${out.at(-1).review}곳)`);
  }
  out.failed = all.failed ?? [];
  out.council = [...new Set(councilRows.map((r) => r.ordinance.name))].map((name) => {
    const list = councilRows.filter((r) => r.ordinance.name === name);
    return { name, kind: list[0].kind, places: places(list), review: places(list.filter((r) => /확인 필요/.test(r.note))), rows: list.map((r) => ({ units: r.units, from: r.from, to: r.to, note: r.note })) };
  });
  out.councilNote = COUNCIL_NOTE;
  out.submitCheck = [...new Set(rows.filter((r) => councilSubmitCheck(r.ordinance.name)).map((r) => r.ordinance.name))];
  if (out.council.length) log(`  의회 소관이라 따로 정비: ${out.council.map((c) => c.name).join(', ')}`);
  if (out.submitCheck.length) log(`  제출 주체 확인(일괄개정안에 둠): ${out.submitCheck.join(', ')}`);
  if (out.failed.length) log(`  조문을 받지 못해 빠진 자치법규 ${out.failed.length}건`);
  return out;
}
