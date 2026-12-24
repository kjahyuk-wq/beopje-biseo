/**
 * 내용 의견의 근거 수집 — LLM에 넘길 자료를 코드가 모으고 번호(B·O·R)를 붙인다.
 * LLM은 이 번호로만 근거를 댈 수 있고, 없는 번호를 댄 의견은 버린다.
 *
 *   R   제안이유
 *   A   부칙 (시행일·경과조치·적용례)
 *   B#  개정 조항 (새 문구·현행 문구 + 성격 표시: 재정지원·지자체 의무·권한 위임 …)
 *   O#  관련 우리 기관 자치법규 조문 (① 이 법을 인용한 조문 ② 법령명·신설 조 제목의 주제어로 찾은 조례)
 */
import { locKey } from '../bill/location.js';
import { clip } from '../bill/text.js';
import { searchOrdinanceByTitle, getOrdinance } from '../law/api.js';
import { getHome, homeOnly } from '../home.js';
import { SEVERITY } from '../impact/assess.js';

const LOCAL_SUBJ = '(?:국가\\s*(?:및|와)\\s*)?지방자치단체(?:의\\s*장)?|시ㆍ도지사|시·도지사|시장ㆍ군수ㆍ구청장|시장·군수·구청장|특별시장|광역시장';
const TAGS = [
  ['재정 지원·부담', /지원할 수 있다|보조할 수 있다|비용의?\s*(?:전부|일부)|예산의 범위|부담한다|출연할 수/],
  ['지자체 의무', new RegExp(`(?:${LOCAL_SUBJ})[은는이가][^.]{0,80}(?:하여야|해야)\\s*한다`)],
  ['지자체 권한·재량', new RegExp(`(?:${LOCAL_SUBJ})[은는이가][^.]{0,80}할 수 있다`)],
  ['권한 위임·위탁', /위임할 수 있다|위탁할 수 있다|위임한다|위탁한다/],
  ['조례 위임', /조례로 정/],
  ['시설·기관 설치', /설치(?:하거나|ㆍ|·)?\s*(?:지정|운영)|설치ㆍ운영|지정ㆍ운영|센터/],
];
const GENERIC = new Set(['법', '법률', '기본법', '특별법', '관한', '관하여', '등', '및', '지원', '시행령', '시행규칙', '규정', '일부개정', '처우']);

/**
 * 주제어: 법령명 낱말 + 신설·개정 조 제목 낱말.
 * search — 제명 검색에 쓸 말, match — 조문 관련도를 잴 말 (“정착지원센터” → “센터”까지)
 */
function topicTerms(bill, ops) {
  const clean = (w) => w.replace(/(기본법|특별법|법률|법)$/, '');
  const ok = (w) => w.length >= 2 && !GENERIC.has(w);
  const lawWords = (bill.lawName ?? '').split(/\s+/).map(clean).filter(ok);
  const titleWords = [];
  for (const op of ops) {
    const m = op.body?.[0]?.match(/^제\d+조(?:의\d+)?\s*\(([^)]+)\)/);
    if (m) titleWords.push(...m[1].split(/\s+|ㆍ|·/).map(clean).filter(ok));
  }
  // “재한외국인”처럼 수식어가 붙은 법령명 낱말은 끝 3글자(“외국인”)로도 찾는다
  const search = [...new Set([...lawWords, ...lawWords.filter((w) => w.length >= 5).map((w) => w.slice(-3)), ...titleWords])].slice(0, 6);
  const suffixes = [...titleWords, ...lawWords].map((w) => w.match(/(센터|위원회|시설|기금|협의회|계획)$/)?.[1]).filter(Boolean);
  return { search, match: [...new Set([...search, ...suffixes])] };
}

const relevance = (text, words) => words.reduce((n, w) => n + (text.includes(w) ? 1 : 0), 0);

/** 개정 조항 목록 (새 문구·현행 문구·성격 표시) — 의견 초안과 조례 정비안 양쪽에서 쓴다 */
export function billItems(result) {
  const { amend, table } = result;
  const items = [];
  amend.ops.forEach((op, i) => {
    if (op.type === 'unknown' || !op.loc) return; // 별표·서식 지시는 조문 위치가 없다
    const loc = { ...op.loc, doc: null };
    const text = op.body?.length ? op.body.join('\n') : (op.pairs ?? []).map(([a, b]) => b ? `“${a}” → “${b}”` : `“${a}” 삭제`).join(', ');
    const chg = table.changes?.find((c) => c.loc && locKey(c.loc) === locKey(loc) && c.oldUnit?.kind === 'text');
    const tags = TAGS.filter(([, re]) => re.test(text)).map(([t]) => t);
    items.push({ id: `B${items.length + 1}`, op: i, where: locKey(loc) + (op.part ? ` ${op.part}` : ''), type: op.type, text: clip(text, 1500), old: chg ? clip(chg.oldUnit.text, 800) : null, tags });
  });
  return items;
}

export async function collectEvidence(result, { topicSearch = true, maxOrdinances = 10, home = getHome() } = {}) {
  const { bill, amend } = result;
  const items = billItems(result);

  const ordinances = [];
  const seen = new Set();
  const addOrd = (o) => { if (ordinances.length < maxOrdinances && !seen.has(o.key)) { seen.add(o.key); ordinances.push({ id: `O${ordinances.length + 1}`, ...o }); } };

  const LEVEL_KO = { high: '높음', medium: '중간', low: '낮음', none: '무관' };
  const citing = [...(result.impact?.ordinances ?? [])].sort((a, b) => SEVERITY[b.level] - SEVERITY[a.level] || (a.org === home.org ? -1 : 1));
  const citeEntry = (o, c) => ({ key: `${o.name}|${c.article.label}`, name: o.name, org: o.org, article: `${c.article.label}${c.article.title ? `(${c.article.title})` : ''}`, text: clip(c.article.text ?? c.context, 900), why: `이 법 인용 (영향 ${LEVEL_KO[c.level] ?? c.level})` });

  // ① 영향 높음·중간 인용 조문
  for (const o of citing) for (const c of o.citations) if (SEVERITY[c.level] >= SEVERITY.medium) addOrd(citeEntry(o, c));

  // ② 주제어로 찾은 우리 기관 조례의 관련 조문 — 이 법을 인용하지 않아도 같은 일을 하는 조례가 있는지
  const terms = topicSearch ? topicTerms(bill, amend.ops) : { search: [], match: [] };
  const checked = new Set();
  for (const term of terms.search) {
    if (ordinances.length >= maxOrdinances) break;
    let found = [];
    try { found = await searchOrdinanceByTitle(term, homeOnly(home)); } catch { continue; }
    for (const f of found.filter((x) => x.org === home.org && x.name.includes(term) && !checked.has(x.mst)).slice(0, 4)) {
      checked.add(f.mst);
      let ord;
      try { ord = await getOrdinance(f.mst); } catch { continue; }
      const arts = ord.articles.map((a) => ({ a, score: relevance(a.text, terms.match) }))
        .filter((x) => x.score >= 2).sort((x, y) => y.score - x.score).slice(0, 3);
      for (const { a } of arts) {
        const words = terms.match.filter((w) => a.text.includes(w));
        // mst·link·words는 보고서(“같은 일을 하는 우리 조례”)용 — AI에 보내는 글(renderEvidence)에는 쓰지 않는다
        addOrd({ key: `${ord.name}|${a.label}`, name: ord.name, org: ord.org, article: `${a.label}${a.title ? `(${a.title})` : ''}`, text: clip(a.text, 900), why: `주제어로 찾음 (${words.join(', ')})`, mst: ord.mst, link: ord.link, words });
      }
    }
  }

  // ③ 나머지 인용 — 조례당 한 조문만
  const usedOrd = new Set(ordinances.map((o) => o.name));
  for (const o of citing) {
    if (usedOrd.has(o.name)) continue;
    usedOrd.add(o.name);
    addOrd(citeEntry(o, o.citations[0]));
  }

  return {
    bill: { title: bill.title ?? bill.lawName, lawName: bill.lawName, proposer: bill.meta?.proposer ?? null, reason: clip((bill.reason ?? []).join('\n'), 2500), addenda: clip((bill.addenda ?? []).map((l) => l.trim()).filter(Boolean).join('\n'), 2000) },
    items,
    ordinances,
    // 이 법을 인용하지 않았어도 주제어로 찾아 AI에 근거로 넘긴 조문 — 보고서 영향 절에 따로 보인다
    related: ordinances.filter((o) => o.why.startsWith('주제어로 찾음')),
    terms: terms.search,
    home: home.org,
  };
}

/** 근거를 LLM이 읽을 글로 */
export function renderEvidence(ev) {
  const lines = [];
  lines.push(`# 의안: ${ev.bill.title}${ev.bill.proposer ? ` (${ev.bill.proposer})` : ''}`);
  lines.push('', '## [R] 제안이유', ev.bill.reason || '(없음)');
  lines.push('', '## [A] 부칙 (시행일·경과조치·적용례)', ev.bill.addenda || '(없음)');
  lines.push('', '## 개정 조항');
  for (const b of ev.items) {
    lines.push(`### [${b.id}] ${b.where} — ${b.type}${b.tags.length ? ` 〔${b.tags.join(', ')}〕` : ''}`);
    if (b.old) lines.push(`현행: ${b.old}`);
    lines.push(`개정: ${b.text}`);
  }
  const homeOrg = ev.home ?? '대전광역시';
  lines.push('', `## 관련 ${homeOrg} 자치법규`);
  if (!ev.ordinances.length) lines.push('(찾지 못함)');
  for (const o of ev.ordinances) lines.push(`### [${o.id}] ${o.org === homeOrg ? '' : o.org + ' '}「${o.name}」 ${o.article} — ${o.why}`, o.text);
  return lines.join('\n');
}
