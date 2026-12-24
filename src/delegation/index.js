/**
 * 자치법규 위임사항 통보 처리 — 법무담당관이 돌리는 “상위법령 제정·개정에 따른 자치법규 위임사항 알림”의
 * 목록(엑셀)을 받아 항목마다:
 *   1) 우리 기관 해당 여부 (자치법규 마련주체: 시·도 / 시·군·구)
 *   2) 위임 문구 — 위임사항 글에서 “조례로 정하는 …” 문장
 *   3) 그 위임 조항에 딱 맞는 조례 — 그 법(령)의 그 조를 직접 인용한 조례와,
 *      “○○조례로 정하는”처럼 위임 문구가 이름을 댄 그 조례. 법령만 같이 쓰거나(다른 조만 인용) 제목 낱말만 겹치는
 *      조례는 그 위임을 정한 조례가 아니라 헷갈리기만 해서 띄우지도, 판정 근거로 쓰지도 않는다
 *   4) 판정 — 해당 없음 / 반영된 것으로 보임 / 관련 조례 개정 검토(딱 맞는 조례가 있을 때만) / 제정 검토(임의)·제정 필요(필수), 시행일까지 남은 날
 *   5) 다음 할 일 — 개정안(조례·요청 미리 채움) 또는 제정안(제명·목적·상위법 미리 채움)
 * AI 없이 규칙과 법제처 조회만 쓴다 (같은 목록이면 결과가 같다).
 */
import { readXlsxRows, excelDate } from '../extract/xlsx.js';
import { LIMIT } from '../extract/limits.js';
import { searchOrdinanceCandidates, searchOrdinanceByTitle, searchOwnOrdinances, getOrdinance, snapshotOnlyDay, REGIONS } from '../law/api.js';
import { findCitations } from '../impact/citations.js';
import { getHome, homeScope } from '../home.js';
import fs from 'node:fs';
import path from 'node:path';
import { renderDelegationReport } from '../report/delegation-html.js';
import { eulReulOr, iGa } from '../ordinance/josa.js';
import { kstToday } from '../config.js';
import { nospace as norm } from '../bill/text.js';

/**
 * 목록 파일 하나 — 명령줄과 웹이 함께 쓴다.
 * @returns { result, files: { html, json } }
 */
export async function runDelegation({ file, outDir = 'out/delegation', home = getHome(), log = () => {} }) {
  const items = parseDelegationList(fs.readFileSync(file));
  log(`위임사항 ${items.length}건 — 우리 기관: ${home.org}`);
  const result = await reviewDelegations(items, { home, log });
  const c = (re) => result.items.filter((x) => re.test(x.verdict)).length;
  log(`판정: 제정 필요·검토 ${c(/^제정/)} · 관련 조례 개정 검토 ${c(/^관련/)} · 확인 ${c(/^반영|^해당 조례 없음/)} · 해당 없음 ${c(/^해당 없음/)}`);
  const failed = result.items.filter((x) => x.error).length;
  if (failed) log(`⚠ 법제처 조회 실패 ${failed}건 — 그 항목의 판정은 확인 필요`);
  fs.mkdirSync(outDir, { recursive: true });
  const files = { html: path.join(outDir, 'delegation.html'), json: path.join(outDir, 'delegation.json') };
  // 인증키 없이 법제처 저장본으로만 판정했으면 보고서에 그 날짜를 (오늘 조회한 것처럼 보이지 않게)
  fs.writeFileSync(files.html, renderDelegationReport(result, { source: path.basename(file), lawSnapshot: snapshotOnlyDay() }));
  fs.writeFileSync(files.json, JSON.stringify(result, null, 1));
  return { result, files };
}

const HEAD = { no: /연번|번호/, law: /법령명/, ministry: /소관/, text: /위임사항|위임\s*내용/, form: /형식/, required: /필수/, maker: /마련\s*주체|주체/, promulgated: /공포일/, effective: /시행일/, note: /비고/ };

/** 목록(엑셀) → 항목. 머리행 글자로 칸을 찾으므로 칸 순서가 달라도 된다 */
export function parseDelegationList(buf) {
  let rows;
  try { rows = readXlsxRows(buf).filter((r) => r.some((c) => c)); }
  catch (e) {
    if (e?.code === LIMIT) throw e; // 크기·칸 수 상한에 걸린 것은 그 안내 그대로
    throw new Error(`엑셀(.xlsx) 파일로 읽을 수 없습니다 — 파일이 깨졌거나 .xls·csv의 이름만 .xlsx로 바꾼 것일 수 있습니다. 엑셀에서 “다른 이름으로 저장 → Excel 통합 문서(*.xlsx)”로 저장해 다시 올리세요 (${e.message})`);
  }
  const hi = rows.findIndex((r) => r.some((c) => HEAD.law.test(c)) && r.some((c) => HEAD.text.test(c)));
  if (hi < 0) throw new Error('위임사항 목록 형식이 아닙니다 (법령명·자치법규 위임사항 칸을 찾지 못함)');
  const head = rows[hi].map((c) => c.replace(/\s+/g, ' '));
  const col = Object.fromEntries(Object.entries(HEAD).map(([k, re]) => [k, head.findIndex((c) => re.test(c))]));
  const kindCols = ['법률', '대통령령', '총리령ㆍ부령'].map((k) => [k, head.findIndex((c) => c.replace(/[·ㆍ]/g, 'ㆍ') === k)]);
  const at = (r, k) => (col[k] >= 0 ? String(r[col[k]] ?? '').trim() : '');
  // 두 줄 머리(세로 병합한 머리칸이 아래 줄에도 채워진 것)는 항목이 아니다 — 둘째 줄에 “조문·내용”처럼 다른 글이 있어도
  // 법령명 칸이 머리 글자(“법령명”) 그대로면 머리
  const headLaw = norm(rows[hi][col.law]);
  const isHead = (r) => (HEAD.law.test(at(r, 'law')) && HEAD.text.test(at(r, 'text'))) || norm(at(r, 'law')) === headLaw;
  // 법령명·위임사항(과 연번)이 모두 위 행 병합으로 채워진 행 — 한 항목이 물리적으로 두 행(비고 등만 따로)이라 새 항목이 아니다
  const merged = (r, k) => col[k] >= 0 && r.mergedCols?.has(col[k]);
  // 단 병합되지 않은 칸(비고 빼고)에 첫 행과 다른 글이 있으면(마련주체·시행일만 다른 위임) 따로 된 항목이다
  const cell = (r, i) => String(r[i] ?? '').trim();
  const sameItem = (r, first) => merged(r, 'law') && merged(r, 'text') && (col.no < 0 || !at(r, 'no') || merged(r, 'no'))
    && Array.from({ length: Math.max(r.length, first.length) }, (_, i) => i)
      .every((i) => i === col.note || r.mergedCols?.has(i) || !cell(r, i) || cell(r, i) === cell(first, i));
  const groups = [];
  for (const r of rows.slice(hi + 1)) {
    if (!at(r, 'law') || !at(r, 'text') || isHead(r)) continue;
    if (groups.length && sameItem(r, groups.at(-1)[0])) groups.at(-1).push(r); else groups.push([r]);
  }
  return groups.map(([r, ...more]) => {
    // 둘째 행부터 병합이 아닌 새 글(비고 등)은 앞 항목의 그 칸에 덧붙인다
    const plus = (k) => more.filter((x) => !merged(x, k)).map((x) => at(x, k)).filter((v) => v && v !== at(r, k));
    const text = at(r, 'text');
    // 앞 글머리(○·•·-·□ 등)가 붙은 꼴도 조 번호를 읽는다(전반검토3 안티그래비티 11)
    const art = text.match(/^\s*(?:[○●•·◦▪□■◇◆※\-–]\s*)*(제\d+조(?:의\d+)?)\s*(?:\(([^)]*)\))?/);
    return {
      no: at(r, 'no'), law: at(r, 'law'), ministry: at(r, 'ministry'), text,
      article: art?.[1] ?? '', articleTitle: art?.[2] ?? '',
      form: at(r, 'form') || '조례', required: /필수/.test(at(r, 'required')), requiredText: at(r, 'required'),
      maker: at(r, 'maker').replace(/\s+/g, ' '),
      promulgated: excelDate(at(r, 'promulgated')), effective: excelDate(at(r, 'effective')),
      lawKind: kindCols.find(([, i]) => i >= 0 && /o|○|O|●|v/i.test(r[i] ?? ''))?.[0] ?? '',
      note: [at(r, 'note'), ...plus('note')].filter(Boolean).join('\n'),
    };
  });
}

// 마련주체에 적힌 특정 시·도 이름(“제주특별자치도”만의 위임) → 지금 이름. 옛 이름도 받는다
const SIDO_NAME = new Map([
  ...Object.values(REGIONS).map((R) => [R.name, R.name]),
  ['강원도', '강원특별자치도'], ['전라북도', '전북특별자치도'], ['광주광역시', '전남광주통합특별시'], ['전라남도', '전남광주통합특별시'],
]);
const SIDO_NAMED = new RegExp(`(?<![가-힣])(${[...SIDO_NAME.keys()].join('|')})`, 'g');

// 일반 주체 낱말 — 광역(시·도)·기초(시·군·구). “시도, 시군구”처럼 가운뎃점 없이 쓴 꼴도 받는다
const SIDO_WORD = /특별시|광역시|특별자치시|특별자치도|광역(?:지방)?자치단체|(^|ㆍ|\s)도(ㆍ|\s|$)|(?<![가-힣])시도(?![가-힣])/;
const SIGUNGU = /시ㆍ군ㆍ구|시ㆍ군|자치구|시군구|기초/;

/** 마련주체 글에 우리 기관 단계가 들어 있는지 */
export const appliesTo = (maker, home) => readMaker(maker, home).applies;

/** 마련주체 읽기 — applies: 해당 여부, judge: 해당으로 봤지만 법무 판단이 필요한 까닭(없으면 null) */
export function readMaker(maker, home) {
  // 기관장으로 적은 주체(“특별자치시장ㆍ특별자치도지사ㆍ시장ㆍ군수ㆍ구청장”)는 단계 이름으로 바꿔 읽는다(2026. 12. 23.).
  //   “시ㆍ도지사”, “시장ㆍ군수ㆍ구청장”만 적힌 것은 전처럼 모든 기관에 해당으로 둔다(놓침 금지)
  const dots = maker.replace(/[·,]/g, 'ㆍ');
  const m = !/(?:특별시|광역시|특별자치시)장|특별자치도지사/.test(dots) ? dots : dots.replace(/(특별시|광역시|특별자치시)장/g, '$1').replace(/(특별자치도|시\s*ㆍ\s*도|(?<![가-힣])도)지사/g, '$1')
    .replace(/(?<![가-힣])시장(\s*ㆍ\s*)군수(?:(\s*ㆍ\s*)(자치구의?\s*)?구청장)?/g, (_, a, b, c) => `시ㆍ군${b ? `ㆍ${c ? '자치구' : '구'}` : ''}`).replace(/(?<![가-힣])(?:자치구의?\s*)?구청장/g, '자치구');
  // 특정 시·도 이름: “(제주특별자치도 제외)”·“제주특별자치도를 제외”는 뺄 시·도, 그 밖(“(세종특별자치시 포함)”, “시ㆍ도, 제주특별자치도”)은 더할 시·도
  // 괄호는 바로 앞 주체에만 걸린다 — “시ㆍ도 및 시ㆍ군ㆍ구(세종특별자치시 제외)”의 제외는 시ㆍ군ㆍ구에만(시ㆍ도인 세종은 해당)
  const parens = [...m.matchAll(/\(([^)]*)\)/g)].map((x) => {
    const subj = maker.slice(0, x.index).split(/\s+(?:및|또는)\s+|,/).at(-1).replace(/[·,]/g, 'ㆍ');
    const basicOnly = SIGUNGU.test(subj) && !SIDO_WORD.test(subj);
    // 괄호 속 제외 대상이 일반 주체인 경우: “시ㆍ군(자치구 제외)”, “시ㆍ도(특별자치시 제외)” — 시·도 이름(“세종특별자치시”)은 빼고 본다
    let kinds = x[1];
    for (const k of SIDO_NAME.keys()) kinds = kinds.split(k).join(' ');
    const out = /제외/.test(x[1]);
    return { start: x.index, end: x.index + x[0].length, out, basicOnly, exGu: out && /자치구/.test(kinds), exSjs: out && /특별자치시/.test(kinds), exSjd: out && /특별자치도/.test(kinds), inSjs: !out && /포함/.test(x[1]) && /특별자치시/.test(kinds), inSjd: !out && /포함/.test(x[1]) && /특별자치도/.test(kinds) };
  });
  // 광역시 등의 자치구(도의 일반구는 시로 본다), 특별자치시·특별자치도 — 괄호 속 일반 주체 “제외”로 빠지는 기관
  if (home.level === 'sigungu' && /구$/.test(home.sigungu ?? '') && !/도$/.test(home.sidoName) && parens.some((q) => q.exGu)) return { applies: false, judge: null };
  if (home.level === 'sido' && /특별자치시$/.test(home.sidoName) && parens.some((q) => q.exSjs && !q.basicOnly)) return { applies: false, judge: null };
  if (home.level === 'sido' && /특별자치도$/.test(home.sidoName) && parens.some((q) => q.exSjd && !q.basicOnly)) return { applies: false, judge: null };
  // “시ㆍ군ㆍ구(특별자치시ㆍ특별자치도 포함)”
  if (home.level === 'sido' && parens.some((q) => (q.inSjs && /특별자치시$/.test(home.sidoName)) || (q.inSjd && /특별자치도$/.test(home.sidoName)))) return { applies: true, judge: null };
  const named = [...m.matchAll(SIDO_NAMED)].map((x) => {
    const p = parens.find((q) => x.index > q.start && x.index < q.end);
    const out = p ? p.out : /^(?:은|는|을|를)?\s*제외/.test(m.slice(x.index + x[1].length));
    return { name: SIDO_NAME.get(x[1]), out, basicOnly: !!p?.basicOnly };
  });
  // 시·도 단계에서 뺄 시·도 — 기초 주체(시ㆍ군ㆍ구)에만 걸린 괄호의 “제외”는 시·도 단계와 상관없다
  const excluded = named.filter((x) => x.out && !x.basicOnly).map((x) => x.name), added = named.filter((x) => !x.out).map((x) => x.name);
  // 일반 주체(시ㆍ도·시ㆍ군ㆍ구 등)는 괄호와 시·도 이름을 뺀 나머지 글에서 — “세종특별자치시”의 “특별자치시”를 일반 주체로 읽지 않게
  let g = m.replace(/\([^)]*\)/g, ' ');
  for (const k of SIDO_NAME.keys()) g = g.split(k).join(' ');
  // 괄호를 지운 자리의 빈칸이 가운뎃점 앞뒤에 남지 않게(“시(특별자치시 제외)ㆍ군” → “시ㆍ군”)
  g = g.replace(/\s*ㆍ\s*/g, 'ㆍ');
  // “광역시의 군”, “특별시ㆍ광역시의 자치구” — 광역시에 속한 군ㆍ구만
  const inner = g.trim().match(/^(?:(?:특별시|광역시)\s*(?:ㆍ|및|또는)\s*)*(?:특별시|광역시)의\s*((?:군|자치구|구)(?:\s*(?:ㆍ|및|또는)\s*(?:군|자치구|구))*)$/);
  if (inner && !named.length) return { applies: home.level === 'sigungu' && !/도$/.test(home.sidoName) && (/구$/.test(home.sigungu ?? '') ? /구/ : /군/).test(inner[1]), judge: null };
  // “시도, 시군구”처럼 가운뎃점 없이 쓴 꼴도 받는다
  const sido = SIDO_WORD.test(g);
  const sigungu = SIGUNGU.test(g);
  // (전반검토3 안티그래비티 11)
  // 교육감·교육청만 적힌 위임 — 교육·학예 사무는 시·도 교육감 소관(「지방교육자치에 관한 법률」 제2조·제20조)이라 일반 지자체 몫이 아닐 수 있다
  //   “해당 없음”으로 단정하지 않고 확인 필요로 둔다(놓침 금지) — 교육청 규칙이 아니라 시·도 조례로 정하는 교육 관련 사무도 있다
  if (!sido && !sigungu && !named.length && /교육감|교육청/.test(g)) return { applies: true, judge: `마련주체 “${maker}” — 교육·학예 사무는 시·도 교육감 소관(지방교육자치에 관한 법률 제20조)이라 ${home.org} 몫인지 확인 필요`, check: '교육청 소관' };
  // 특례시·대도시(인구 50만 이상 시)만 적힌 위임 — 그 시만의 특례(「지방자치법」 제198조)라 해당 여부를 확인한다
  if (!sido && !sigungu && !named.length && /특례시|대도시|인구\s*\d+\s*만/.test(g)) {
    const gu = home.level === 'sigungu' && /구$/.test(home.sigungu ?? '') && !/도$/.test(home.sidoName);
    return { applies: true, judge: `마련주체 “${maker}” — 특례시·대도시 특례(지방자치법 제198조)라 ${home.org}${gu || home.level === 'sido' ? '는 대상이 아닐 수 있어' : '가 인구 요건에 드는지'} 확인 필요`, check: '특례시·대도시 특례' };
  }
  // 자치구만 적힌 위임 — 광역시·특별시의 자치구에만 해당(도의 시 안의 일반구·도 소속 시는 아님, 「지방자치법」 제2조제2항)
  if (!sido && !named.length && /자치구/.test(g) && !/시ㆍ군|시군구|기초|군ㆍ구|(^|ㆍ|\s)(?:시|군)(ㆍ|\s|$)/.test(g.replace(/자치구/g, ' '))) {
    return { applies: home.level === 'sigungu' && /구$/.test(home.sigungu ?? '') && !/도$/.test(home.sidoName), judge: null };
  }
  if (!sido && !sigungu && !named.length) return { applies: true, judge: null }; // 적혀 있지 않으면 해당으로 본다
  const mine = home.sidoName && added.includes(home.sidoName);
  if (home.level === 'sido' && home.sidoName && excluded.includes(home.sidoName)) return { applies: false, judge: null };
  // 시·도 이름만 적혀 있으면(다른 일반 주체 없이) 그 시·도만 해당
  // — 다만 “대전광역시는 제외”처럼 제외만 적혔으면 시·도·시·군·구 모두 해당하고 그 기관만 뺀다(그 시·도는 위에서 이미 해당 없음)
  if (!sido && !sigungu) {
    if (added.length) return { applies: home.level === 'sido' && !!mine, judge: null };
    // 우리 시·도만 뺀 위임을 그 소속 시·군·구에도 해당으로 본다 — 그 시·도의 사무로 빼려는 뜻일 수도 있어 법무 판단이 필요
    const judge = home.level === 'sigungu' && excluded.includes(home.sidoName) ? `마련주체 “${maker}” — ${home.sidoName} 소속 ${home.sigungu}도 해당으로 보았음(판단 필요)` : null;
    return { applies: true, judge };
  }
  // 시ㆍ도 가운데 몇 가지만 적힌 위임 — “특별자치시ㆍ특별자치도ㆍ시ㆍ군ㆍ구”(기초 사무)는 다른 시ㆍ도 몫이 아니다. 그 밖에 우리 종류가 빠진 것은 빼지 않고 확인으로 둔다(놓침 금지)
  if (home.level === 'sido' && sido && !mine && !/광역(?:지방)?자치단체|(?<![가-힣])시도(?![가-힣])|시ㆍ도/.test(g)) {
    const has = (w) => new RegExp(`(?<![가-힣])${w}(?![가-힣])`).test(g), kind = home.sidoName.match(/통합특별시|특별자치시|특별자치도|특별시|광역시|도$/)?.[0];
    if (kind && kind !== '통합특별시' && !has(kind)) return sigungu && !has('특별시') && !has('광역시') && !has('도') ? { applies: false, judge: null } : { applies: true, judge: `마련주체 “${maker}”에 ${kind}${iGa(kind)} 적혀 있지 않아 ${home.org} 몫인지 확인 필요` };
  }
  return { applies: home.level === 'sido' ? sido || !!mine : sigungu, judge: null };
}

/** 위임 문구: “조례로 정하는/정한다/정하는 바에 따라” 들어간 문장 — 형식이 규칙이면 “규칙으로 정한다” 문장도(전반검토3 안티그래비티 11) */
export function delegationSentences(text, form = '조례') {
  const re = /규칙/.test(form) ? /조례|규칙/ : /조례/;
  const parts = [];
  for (const s of text.split(/((?<=[.다])\s+|(?=[②-⑳]\s)|(?=\s\d+\.\s)|(?=\s[가-하]\.\s))/).filter(Boolean)) {
    // 괄호 안 문장(“수수료(…을 말한다. 이하 같다)의 금액을 조례로 정한다”)에서는 끊지 않는다
    const prev = parts.at(-1);
    if (prev && !/[②-⑳]/.test(s[0]) && (prev.match(/\(/g) ?? []).length > (prev.match(/\)/g) ?? []).length && prev.length < 600) parts[parts.length - 1] = prev + s;
    else parts.push(s);
  }
  return parts
    .map((s) => s.trim()).filter((s) => re.test(s));
}

/** 위임 문구가 이름을 댄 조례: “건축조례로 정하는” → 건축 */
function namedOrdinance(text) {
  const m = text.match(/(?<![가-힣])([가-힣]{2,6})조례로\s*정/);
  return m && !/^(해당|시ㆍ도의|시ㆍ도|지방자치단체의|자치단체의|도의|시의|군의|구의|각)$/.test(m[1]) && !/의$/.test(m[1]) ? m[1] : null;
}

// 오늘 날짜는 한국 시각으로 (toISOString은 UTC라 한국 0~9시에 하루 앞날이 된다)
const daysLeft = (ymd, today) => Math.round((new Date(ymd + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
const lawSpec = (item) => `${item.law.replace(/\s*시행규칙$/, ' 시행규칙')}${item.article ? ' ' + item.article : ''}`;

/**
 * @returns { home, items: [{ …항목, applies, sentences, citing:[{name,org,mst,link,articles}], related:[…], verdict, level, dday, action }] }
 */
export async function reviewDelegations(items, { home = getHome(), today = kstToday(), log = () => {} } = {}) {
  const out = [];
  const lawCache = new Map(); // 같은 법이 여러 줄이면 한 번만 찾는다 — { found, error } (조회 실패도 둘째 줄에 그대로 알린다)
  for (const item of items) {
    const maker = readMaker(item.maker, home);
    const r = { ...item, applies: maker.applies, ...(maker.judge ? { makerJudge: maker.judge } : {}), sentences: delegationSentences(item.text, item.form), citing: [], related: [] };
    r.dday = /^\d{4}-\d{2}-\d{2}$/.test(item.effective) ? daysLeft(item.effective, today) : null;
    if (!r.applies) {
      r.verdict = '해당 없음'; r.level = 'none';
      r.why = `자치법규 마련주체가 ${item.maker} — ${home.level === 'sido' ? '시·도' : '시·군·구'}가 아님`;
      out.push(r); continue;
    }
    log(`${item.no}. ${item.law} ${item.article} — 우리 조례 찾는 중…`);
    // ① 그 법(령)을 인용한 우리 조례 → 같은 조를 인용했는가
    if (!lawCache.has(item.law)) {
      const found = [];
      let error = null;
      try {
        for (const c of (await searchOrdinanceCandidates(item.law, homeScope(home))).slice(0, 60)) {
          const ord = await getOrdinance(c.mst);
          const cites = findCitations(ord, item.law);
          if (cites.length) found.push({ ord, cites });
        }
      } catch (e) { error = e.message; }
      lawCache.set(item.law, { found, error });
    }
    const looked = lawCache.get(item.law);
    if (looked.error) { r.error = looked.error; log(`  ⚠ 법제처 조회 실패: ${looked.error}`); }
    const jo = item.article.match(/제(\d+)조(?:의(\d+))?/);
    // 그 조를 직접 인용한 조례만 — 같은 법의 다른 조만 인용한 조례는 이 위임과 상관없을 수 있어 띄우지 않는다
    for (const { ord, cites } of looked.found) {
      const same = jo ? cites.filter((c) => c.locs.some((l) => l.jo === +jo[1] && (l.joSub || 0) === +(jo[2] || 0))) : [];
      if (same.length) r.citing.push({ name: ord.name, org: ord.org, mst: ord.mst, link: ord.link, articles: [...new Set(same.map((c) => c.article.label))].slice(0, 4), why: `${item.article} 인용` });
    }
    // ② 위임 문구가 이름을 댄 조례: “건축조례로 정하는” → 「○○ 건축 조례」 그 자체 (건축기본조례·건축물관리 조례가 아니라)
    const named = namedOrdinance(item.text);
    if (named) {
      let hits = [];
      // 시·도는 본청 것이 시·군 조례에 밀려 빠지지 않게 (「충청북도 건축 조례」 — 10. 27.)
      try { hits = await searchOwnOrdinances(named, home, { limit: 30 }); } catch { /* 없음 */ }
      // 제명에서 기관명(“대전광역시”, 시·군은 “수원시”처럼 시·도 없이도 씀)을 떼고 “건축조례”와 같은지
      const bare = (h) => { const n = norm(h.name); const p = [norm(h.org), norm(h.org.split(' ').slice(1).join(''))].find((x) => x && n.startsWith(x)); return p ? n.slice(p.length) : n; };
      const exact = hits.filter((h) => bare(h) === norm(named) + '조례');
      for (const h of exact) r.related.push({ name: h.name, org: h.org, mst: h.mst, named: true, why: `위임 문구가 이름을 댄 ${named}조례` });
      if (!exact.length) r.namedMissing = `${named}조례`;
      // 시·군·구에 없으면 시·도 조례가 그 사무에 적용되는지 — 광역시 자치구는 「대전광역시 건축 조례」가 건축조례 (24차 L23)
      if (!exact.length && home.level === 'sigungu') {
        let up = [];
        try { up = await searchOrdinanceByTitle(named, { region: home.sidoKey, scope: 'city', limit: 30 }); } catch { /* 없음 */ }
        const sido = up.find((h) => h.org === home.sidoName && bare(h) === norm(named) + '조례');
        if (sido) r.sidoOrd = { name: sido.name, org: sido.org, mst: sido.mst };
      }
    }
    // 법령·조 제목의 낱말만 겹치는 조례(“시설의” → 「공공시설의 개방 및 이용조례」)는 찾지 않는다 — 위임을 정한 조례가 아니다
    const ours = (a, b) => (a.org === home.org ? -1 : 0) - (b.org === home.org ? -1 : 0);
    r.citing.sort(ours);
    // related에는 위임 문구가 이름을 댄 조례만 남는다 — 우리 기관 것 먼저
    r.related = r.related.sort(ours).slice(0, 6);

    // 판정
    const mine = (x) => x.org === home.org;
    if (r.citing.some(mine)) {
      r.verdict = '반영된 것으로 보임'; r.level = 'low';
      r.why = `우리 조례가 이미 「${item.law}」${item.article ? ` ${item.article}` : ''}${eulReulOr(item.article || `「${item.law}」`)} 인용 — 위임 내용(개정 여부)이 반영됐는지 확인`;
      r.action = { type: 'amend', mst: r.citing.find(mine).mst, name: r.citing.find(mine).name };
    } else if (r.related.some(mine) || r.citing.length) {
      // 근거는 딱 맞는 조례뿐 — 위임 문구가 이름을 댄 우리 조례, 또는 그 조를 직접 인용한 조례
      const t = r.related.find(mine) ?? r.citing[0];
      r.verdict = '관련 조례 개정 검토'; r.level = 'medium';
      r.why = `「${t.name}」(${t.why}) — 위임 사항을 이 조례에 더할지 검토`;
      r.action = { type: 'amend', mst: t.mst, name: t.name };
    } else if (r.namedMissing && r.sidoOrd) {
      r.verdict = '해당 없음 — 시·도 조례 적용'; r.level = 'none';
      r.why = `위임 문구의 “${r.namedMissing}”는 ${home.org}에 따로 없고 ${home.sidoName}의 「${r.sidoOrd.name}」가 적용 — ${home.sidoName} 개정 때 협의`;
      r.action = null;
    } else if (r.namedMissing) {
      // “건축조례로 정하는”인데 우리 기관에 그 조례가 없다 — 광역시 자치구처럼 그 사무가 시·도 몫일 수 있다
      r.verdict = '해당 조례 없음 — 확인'; r.level = 'low';
      r.why = `위임 문구가 “${r.namedMissing}”를 가리키는데 ${home.org}에 그 조례가 없음 — ${home.level === 'sigungu' ? '시·도 조례 사무인지' : '다른 이름의 조례인지'} 확인`;
      r.action = null;
    } else {
      r.verdict = item.required ? '제정 필요(필수)' : '제정 검토(임의)'; r.level = item.required ? 'high' : 'medium';
      r.why = `위임 사항을 담은 ${home.org} 조례를 찾지 못함${item.required ? ' — 필수 자치법규' : ' — 임의 사항이라 정책 판단'}`;
      r.action = { type: 'enact' };
    }
    // 교육감 소관으로 보이는 위임인데 우리 조례가 없으면 “제정 필요”로 단정하지 않고 확인으로 낮춘다(놓침 금지 — 빼지 않음, 전반검토3 안티그래비티 11)
    if (maker.check && /^제정/.test(r.verdict)) { r.verdict = `해당 조례 없음 — 확인(${maker.check})`; r.level = 'low'; }
    // 인용 조례 조회가 실패했으면 판정이 “조례 없음” 쪽으로 기울 수 있다 — 판정은 두되 드러낸다
    if (r.error) r.why += ` · ⚠ 법제처 조회 실패 — 판정 확인 필요 (${r.error})`;
    // 마련주체를 해당으로 읽었지만 법무 판단이 필요한 경우(“대전광역시는 제외”만 적힌 칸을 대전 자치구가 받을 때)
    if (r.makerJudge) r.why += ` · ⚠ ${r.makerJudge}`;
    if (!r.action) { out.push(r); continue; }
    // 다음 할 일에 미리 채울 내용
    const deleg = r.sentences.join(' ') || item.text.slice(0, 300);
    if (r.action.type === 'amend') {
      r.action.intent = `「${item.law}」 ${item.article}${item.articleTitle ? `(${item.articleTitle})` : ''}의 위임 사항을 반영한다. 위임 문구: ${deleg}`;
    } else {
      // 제명 제안 (담당자가 고쳐 씀): 특별회계·기금은 “○○ 설치 및 운용 조례”, 나머지는 법 이름을 따라 “○○ 조례”
      const core = item.law.replace(/\s*시행(령|규칙)$/, '').replace(/(에\s*관한\s*)?(특별법|법률|법)$/, '').trim();
      const fund = item.articleTitle.match(/^(.*?(?:특별회계|기금))/)?.[1];
      // 형식이 규칙이면 규칙 제정안으로(「지방자치법」 제29조 — 법령·조례가 위임한 범위에서 단체장이 규칙을 정함, 전반검토3 안티그래비티 11)
      const kind = /규칙/.test(item.form ?? '') ? '규칙' : '조례';
      r.action.kind = kind;
      r.action.name = (fund ? `${home.ordPrefix} ${fund} 설치 및 운용 ${kind}` : `${home.ordPrefix} ${core} ${kind}`).replace(/\s+/g, ' ');
      r.action.purpose = `「${item.law}」 ${item.article}에서 ${kind}${kind === '규칙' ? '으로' : '로'} 정하도록 위임한 사항을 규정한다. 위임 문구: ${deleg}`;
      r.action.laws = [lawSpec(item)];
    }
    out.push(r);
  }
  // 같은 법의 제정 제안이 여러 줄이면 한 조례로 묶을 수 있다고 알린다 (위임 조항을 모두 상위법에 넣어 둔다)
  for (const r of out.filter((x) => x.action?.type === 'enact')) {
    const same = out.filter((x) => x !== r && x.action?.type === 'enact' && x.law === r.law);
    if (!same.length) continue;
    r.sameLaw = same.map((x) => x.no);
    r.action.laws = [...new Set([r.action.laws[0], ...same.map((x) => x.action.laws[0])])];
  }
  return { home: home.org, level: home.level, today, items: out };
}
