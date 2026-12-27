/**
 * 새로 쓴 조문 속 인용 확인 — 제정안 점검(src/enact/check.js)과 개정안의 새 문구(src/amend-cli.js)가 함께 쓴다.
 *   자치법규 「대전광역시 ○○ 조례」  우리 기관(같은 시·도) 현행 목록과 맞댄다. 없으면 가장 닮은 이름을 붙여 알린다
 *   법령 「○○법」 제N조제M항제K호   현행 법령에 있는지, 그 조·항·호가 있는지(삭제되지 않았는지)
 *   조회가 정말 실패하면 “확인하지 못함”으로 알린다 — 조용히 통과시키지 않는다
 *
 * 결과: [{ level: 'error'|'warn'|'info', kind, name, title, detail, article, similar? }]
 *   error: 우리 시·도 현행 목록에 없는 자치법규(목록 전체와 맞댔으므로 없는 것이 확실 — 24차 L6)
 *   kind: notFound(이름을 찾지 못함) · location(없는·삭제된 조·항·호) · unverified(조회 실패)
 */
import { compact } from '../bill/text.js';
import { getLaw, findLaw, similarLaw, listOrgOrdinances, searchOrdinanceByTitle, findAdminRule, nameSimilarity, REGIONS } from '../law/api.js';
import { citedLaws } from '../impact/citations.js';
import { resolveHome } from '../home.js';
import { eulReulOr, iGa } from './josa.js';

// 「」 안이 법령·규범 이름일 때만 본다 — 「경계」처럼 강조로 쓴 낱말은 빼고
const LEGAL_NAME = /(법|법률|령|규칙|규정|조례|기준|지침|고시|훈령|예규|요령)$/;
const NOT_LAW = /(방법|기법|용법|수법|해법|편법|요법|어법|문법|비법|화법)$/;
const STATUTE = /(법|법률|(?<![훈요])령|시행규칙)$/;
// 자치법규 이름: “○○ 조례”, “○○ 조례 시행규칙”, 지자체 이름으로 시작하는 “○○ 규칙”
const SIGUNGU_HEAD = /^[가-힣]+(?:특별시|광역시|특별자치시|특별자치도|통합특별시|도|시|군|구)\s/;
const isLocal = (nm) => /조례(?:\s*시행규칙)?$/.test(nm) || (/규칙$/.test(nm) && !/시행규칙$/.test(nm) && SIGUNGU_HEAD.test(nm) && !/^도시\s/.test(nm));
// 자치법규 이름 맞대기: 띄어쓰기·가운뎃점 차이는 같은 이름으로
const nameKey = (n) => compact(n).replace(/[ㆍ·•․]/g, '');
const kindOf = (n) => (/시행규칙$/.test(compact(n)) ? '시행규칙' : /규칙$/.test(compact(n)) ? '규칙' : '조례');
const hoKey = (l) => `${l.ho}${l.hoSub ? '의' + l.hoSub : ''}`;
const locText = (l) => `제${l.jo}조${l.joSub ? '의' + l.joSub : ''}${l.hang ? `제${l.hang}항` : ''}${l.ho ? `제${l.ho}호${l.hoSub ? '의' + l.hoSub : ''}` : ''}`;

/**
 * 자치법규 이름의 기관: “대전광역시 사무의 민간위탁 조례” → { sidoKey: '대전', org: '대전광역시' },
 * “대전광역시 유성구 ○○ 조례” → { sidoKey: '대전', org: '대전광역시 유성구' }
 */
export function localOrgOf(nm) {
  const t = nm.replace(/\s+/g, ' ').trim();
  const hit = Object.entries(REGIONS).find(([, R]) => t.startsWith(R.name + ' ') || compact(t).startsWith(compact(R.name)));
  if (!hit) return null;
  const [sidoKey, R] = hit;
  // “대전광역시교육청 …조례”, “대전광역시교육감 소관 …조례”는 교육청 자치법규 목록에 있다(2026. 12. 23.)
  if (new RegExp(`^${compact(R.name)}교육(?:청|감|지원청)`).test(compact(t))) return { sidoKey, sido: R.name, org: `${R.name}교육청` };
  const rest = t.startsWith(R.name) ? t.slice(R.name.length).trim() : '';
  const gu = rest.match(/^([가-힣]{1,4}[시군구])\s/)?.[1];
  return { sidoKey, sido: R.name, org: gu ? `${R.name} ${gu}` : R.name };
}

/** 목록에서 가장 닮은 이름 (같은 종류끼리, 기관 이름은 빼고 맞댐) */
export function closestName(nm, list, prefix = '') {
  const p = compact(prefix);
  const core = (n) => { const c = compact(n); return (p && c.startsWith(p) ? c.slice(p.length) : c).replace(/설치및운영|운영및지원|에관한|등에관한|시행규칙|조례|규칙/g, ''); };
  return list.filter((n) => kindOf(n) === kindOf(nm)).map((n) => ({ name: n, score: nameSimilarity(core(nm), core(n)) }))
    .filter((x) => x.score >= 0.6).sort((a, b) => b.score - a.score)[0] ?? null;
}

const unverified = (nm, article, why = '') => ({ level: 'info', kind: 'unverified', name: nm, article, title: `확인하지 못함: 인용한 「${nm}」${eulReulOr(nm)} 조회하지 못해 있는지 확인하지 못했습니다 — 제명을 직접 확인하세요`, detail: why || null });

/**
 * @param articles [{ label, title?, text }] — 새로 쓴 글만 (제정안은 모든 조, 개정안은 새 문구)
 * @param opts { home, known: 이미 확인한 법령 이름들(이름은 건너뛰고 조·항·호는 본다), trusted: 이름·조·항·호 모두 건너뛸 이름들
 *   (건강검진 정비안이 넣은 새 이름 — 검진이 법제처 자료로 이미 확인), lookups: 시험용 조회 함수 바꿔 끼우기 }
 */
export async function checkCitations(articles, { home = null, known = [], trusted = [], lookups = {} } = {}) {
  const L = { getLaw, listOrgOrdinances, searchOrdinanceByTitle, findAdminRule, ...(lookups.getLaw ? {} : { findLaw, similarLaw }), ...lookups };
  home ??= resolveHome('대전광역시');
  const out = [];
  const trustedSet = new Set(trusted.map(compact));
  const knownSet = new Set([...known, ...trusted].map(compact));
  const lists = new Map(); // 기관 → 현행 자치법규 이름 목록 (한 번만 받는다)
  const orgList = async (org, sidoKey) => {
    if (!lists.has(org)) lists.set(org, L.listOrgOrdinances(org, sidoKey).then((l) => l.map((x) => x.name)));
    return lists.get(org);
  };
  const laws = new Map(); // compact 이름 → 법령 본문 | null(없음) | undefined(조회 실패)
  const lawOf = async (nm) => {
    const k = compact(nm);
    if (!laws.has(k)) laws.set(k, L.getLaw(nm).then((x) => x ?? null, () => undefined));
    return laws.get(k);
  };

  // 이름 — 처음 나온 조와 함께
  const firstAt = new Map();
  for (const a of articles) {
    for (const m of String(a.text ?? '').matchAll(/「([^「」]{2,100})」/g)) {
      const nm = m[1].replace(/\s+/g, ' ').trim();
      if (!LEGAL_NAME.test(nm) || NOT_LAW.test(nm) || firstAt.has(nm)) continue;
      firstAt.set(nm, a.label ?? null);
    }
  }
  const missing = new Set(); // 없다고 알린 이름 — 조·항 검사는 하지 않는다
  for (const [nm, article] of firstAt) {
    if (knownSet.has(compact(nm))) continue;
    try {
      if (isLocal(nm)) {
        const where = localOrgOf(nm);
        if (where && where.sidoKey === home.sidoKey) {
          // 우리 시·도 자치법규: 그 기관의 현행 목록과 맞댄다
          // “대전광역시 자치구 ○○ 조례”처럼 시·도 이름 뒤 낱말이 기관이 아닐 수도 있어, 그 기관 목록이 비면 시·도 목록으로
          let list = await orgList(where.org, where.sidoKey);
          //   교육청 자치법규는 시·도 목록에 없다 — 목록을 못 받았으면 ‘없다’가 아니라 확인하지 못한 것(대전광역시의회 사무처 정원 조례 제5조, 2026. 12. 25.)
          if (!list.length && where.org !== where.sido && !/교육청$/.test(where.org)) { where.org = where.sido; list = await orgList(where.sido, where.sidoKey); }
          if (!list.length) { out.push(unverified(nm, article, `${where.org} 자치법규 목록을 받지 못함`)); continue; }
          if (list.some((n) => nameKey(n) === nameKey(nm))) continue;
          const best = closestName(nm, list, where.org);
          out.push({ level: 'error', kind: 'notFound', name: nm, article, similar: best?.name ?? null,
            title: best ? `「${nm}」${eulReulOr(nm)} 찾지 못했습니다 — 「${best.name}」인지 확인` : `「${nm}」${eulReulOr(nm)} ${where.org} 현행 자치법규에서 찾지 못했습니다 — 제명 확인`, detail: null });
          missing.add(nm);
        } else if (where) {
          // 다른 시·도 자치법규: 그 지역에서 제명으로 찾는다
          const found = (await L.searchOrdinanceByTitle(nm.replace(new RegExp(`^${where.sido}\\s*`), ''), { region: where.sidoKey, scope: 'all' })).some((f) => nameKey(f.name) === nameKey(nm));
          if (!found) { out.push({ level: 'warn', kind: 'notFound', name: nm, article, title: `인용한 「${nm}」${eulReulOr(nm)} 찾지 못했습니다 — 제명 확인`, detail: null }); missing.add(nm); }
        } else if (/^(광주광역시|전라남도|전라북도|강원도)/.test(nm)) {
          // 통합·전환 전 이름 — 판단 보류
        } else if (/^[가-힣]{1,6}[시군구]\s/.test(nm)) {
          // 도 소속 시·군 조례는 “수원시 ○○ 조례”처럼 시·도 없이 쓴다 — 우리 시·도 안에서 찾고, 없으면 참고로만
          const found = (await L.searchOrdinanceByTitle(nm.replace(/^\S+\s*/, ''), { region: home.sidoKey, scope: 'all', limit: 50 })).some((f) => nameKey(f.name) === nameKey(nm));
          if (!found) { out.push({ level: 'info', kind: 'notFound', name: nm, article, title: `인용한 「${nm}」${eulReulOr(nm)} ${home.sidoName} 자치법규에서 찾지 못했습니다 — 제명 확인`, detail: null }); missing.add(nm); }
        } else {
          const law = await lawOf(nm);
          if (law === undefined) out.push(unverified(nm, article));
          else if (!law) { out.push({ level: 'warn', kind: 'notFound', name: nm, article, title: `인용한 「${nm}」${eulReulOr(nm)} 찾지 못했습니다 — 법령명 확인`, detail: null }); missing.add(nm); }
        }
        continue;
      }
      const law = await lawOf(nm);
      if (law) continue;
      // 법률·대통령령이 아니면(규정·지침·고시 등) 행정규칙에서도 찾는다
      if (!STATUTE.test(nm) && (await L.findAdminRule(nm))) continue;
      if (law === undefined) { out.push(unverified(nm, article)); continue; }
      // 이름이 바뀐 법령ㆍ약칭이면 지금 이름을 알린다 — “「저출산ㆍ고령사회기본법」을 찾지 못했습니다”로만 떠 폐지된 법처럼 보였다(2026. 12. 26.)
      const now = L.findLaw ? await L.findLaw(nm).catch(() => null) : null;
      if (now?.law?.name && nameKey(now.law.name) !== nameKey(nm)) out.push({ level: 'warn', kind: 'renamed', name: nm, article, similar: now.law.name, title: now.abbrev ? `「${nm}」은 약칭입니다 — 정식 제명 「${now.law.name}」으로 적으세요` : `「${nm}」은 이름이 바뀌었습니다 — 지금은 「${now.law.name}」입니다. 조 번호도 함께 확인하세요`, detail: null });
      else {
        const near = STATUTE.test(nm) && L.similarLaw ? await L.similarLaw(nm).catch(() => null) : null;
        out.push({ level: 'warn', kind: 'notFound', name: nm, article, similar: near, title: `인용한 「${nm}」${eulReulOr(nm)} 찾지 못했습니다 — ${near ? `「${near}」인지 확인` : '법령명 확인'}`, detail: null });
      }
      missing.add(nm);
    } catch (e) {
      out.push(unverified(nm, article, String(e?.message ?? '').slice(0, 80) || null));
    }
  }

  // 「」 없이 “사무의 민간위탁 등에 관한 대전광역시 조례”처럼 제명이 아닌 말로 자치법규를 가리킨 곳 — 어느 조례인지 제명을 적게 (24차 L6)
  for (const a of articles) {
    const plain = String(a.text ?? '').replace(/「[^」]*」/g, '「」');
    const m = plain.match(/[가-힣ㆍ·]+(?:\s[가-힣ㆍ·]+){0,6}\s*에\s*관한\s*[가-힣]+(?:특별시|광역시|특별자치시|특별자치도|도|시|군|구)\s*(?:조례|규칙)/);
    if (!m) continue;
    // 앞에 붙어 잡힌 주어·목적어(“시장은 …”)는 뗀다 — 조사로 끝나는 마지막 낱말 다음부터
    const words = m[0].split(/\s+/);
    const from = words.findLastIndex((w, i) => i < words.length - 1 && /(?:은|는|가|을|를|로|에서|하여|하고|며|면)$/.test(w) && !/에$/.test(w) && !/^(?:또는|및|그리고)$/.test(w)) + 1;
    const said = words.slice(from).join(' ');
    out.push({ level: 'warn', kind: 'notFound', name: said, article: a.label ?? null, title: `“${said}”는 제명이 아닙니다 — 인용할 자치법규의 제명을 「」로 적으세요`, detail: null });
  }
  // “시의 사무위탁에 관한 조례에서 정하는 바에 따른다”처럼 기관을 앞에 둔 서술형 인용도(새 눈 검토 3) — “다른·관계·이” 조례 같은 일반 지칭은 뺀다
  for (const a of articles) {
    const plain = String(a.text ?? '').replace(/「[^」]*」/g, '「」');
    for (const m of plain.matchAll(/(?<![가-힣])(?:시|도|군|구)의\s+((?:[가-힣ㆍ·]+\s+){0,6}?[가-힣ㆍ·]*(?:에\s*관한|관리|운영|지원|설치|위탁)[가-힣ㆍ·]*)\s*(조례|규칙)(?=에서|에|로|을|를|이|가|와|및|\s|$)/g)) {
      if (/^(?:다른|관계|관련|이|해당|그)\b/.test(m[1])) continue;
      const said = `${m[0].trim()}`;
      if (out.some((x) => x.kind === 'notFound' && x.name === said)) continue;
      out.push({ level: 'warn', kind: 'notFound', name: said, article: a.label ?? null, title: `“${said}”는 제명이 아닙니다 — 인용할 자치법규의 제명을 「」로 적으세요`, detail: null });
    }
  }

  // 조·항·호 — 「법령」 제N조(제M항·제K호)가 현행 법령에 있는지
  const { locIssue } = await import('../checkup/index.js');
  const seen = new Set();
  const cites = citedLaws({ articles: articles.map((a) => ({ label: a.label ?? '', title: a.title ?? '', text: String(a.text ?? '') })) });
  for (const c of cites) {
    const shown = c.display ?? c.name;
    if (!c.locs?.length || isLocal(shown) || missing.has(shown) || !LEGAL_NAME.test(shown) || trustedSet.has(compact(shown))) continue;
    const law = await lawOf(shown);
    if (law === undefined) {
      // 조회하지 못한 법령의 조·항·호 인용은 그 조마다 '확인할 것'으로 — 참고로 한 번만 남기면 다른 조의 인용을 놓친다(전반검토3 Codex 15)
      const label = c.article?.label ?? null;
      const locs = [...new Set(c.locs.filter((l) => !l.annex && l.jo).map(locText))].join(', '); // “제1호가목 및 다목”은 한 번만
      if (locs && !out.some((x) => x.kind === 'unverifiedLoc' && compact(x.name) === compact(shown) && x.article === label)) {
        out.push({ level: 'warn', kind: 'unverifiedLoc', name: shown, article: label, title: `「${shown}」 ${locs}${eulReulOr(locs)} 확인하지 못했습니다 — 법령을 조회하지 못했으니 조 번호를 직접 확인하세요`, detail: null });
      } else if (!out.some((x) => x.kind === 'unverified' && compact(x.name) === compact(shown))) out.push(unverified(shown, label));
      continue;
    }
    if (!law?.structure) continue;
    for (const loc of c.locs) {
      if (loc.annex || !loc.jo) continue;
      const t = locIssue(law, loc);
      const key = `${compact(shown)}|${locText(loc)}`;
      if (!t || seen.has(key)) continue;
      seen.add(key);
      const at = `「${law.name}」 ${locText(loc)}`;
      const title = {
        missingArticle: `${at}${iGa(locText(loc))} 현행 법령에 없습니다 — 조 번호 확인`,
        deletedArticle: `${at}${iGa(locText(loc))} 삭제된 조입니다 — 인용 조문 확인`,
        missingPart: `${at}${iGa(locText(loc))} 현행 법령에 없습니다 — 항·호 번호 확인`,
        deletedPart: `${at}${iGa(locText(loc))} 삭제된 항·호입니다 — 인용 위치 확인`,
      }[t];
      out.push({ level: 'warn', kind: 'location', name: law.name, loc: locText(loc), article: c.article?.label || null, title, detail: c.context ? String(c.context).slice(0, 120) : null });
    }
  }
  return out;
}
