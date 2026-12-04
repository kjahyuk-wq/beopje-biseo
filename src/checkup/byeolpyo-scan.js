/**
 * 별표 글에 본문 검사를 그대로 — 저장해 둔 별표 글(scripts/byeolpyo-collect.js)이 있는 기관만 (대전 시범, 2026. 12. 3.)
 *
 *   A. 법령 인용: 별표 하나를 조 하나처럼(label “별표 1”) 만들어 본문과 같은 인용 읽기(citedLaws)·판정에 넣는다.
 *      표에서 뽑은 글이라 칸·줄이 끊겨 이름이 갈라질 수 있다 — 별표에서 난 ‘고쳐야 함’은 ‘확인 필요’로 낮춘다(놓침 우선, 지우지 않음).
 *      다만 법령 이름 전체가 옛 제명과 맞은 것(renamed)은 그대로 ‘고쳐야 함’ — 아래 annexLevel.
 *   B. 옛 기관·부처 이름: 본문과 같은 orgRefsOf·ministryRefsOf. 같은 까닭으로 모두 ‘확인 필요’.
 *   C. 과태료 상한: 과태료 별표의 가장 큰 금액이 지방자치법 제34조제1항 한도(1천만원)를 넘는데, 그 조례가 과태료 근거로
 *      다른 법률을 적지 않았으면 ‘고쳐야 함’. 다른 법률을 적었으면 그 법 과태료 조의 가장 큰 상한(원문)과 맞대 넘으면 ‘고쳐야 함’,
 *      상한을 못 찾았는데 1천만원을 넘으면 ‘확인 필요’. 기존 fineLawItems가 이미 맞댄 자치법규는 건너뛴다.
 * AI·인터넷 없음. 저장본이 없으면 모두 빈 결과.
 */
import { loadStoredOrdinances } from './byeolpyo-fees.js';
import { splitSections } from './byeolpyo-fees.js';
import { citedLaws } from '../impact/citations.js';
import { annexFineWon, won, lawFineCap, locText } from './fines.js';
import { fineWon } from '../enact/check.js';

const nameKey = (s) => String(s ?? '').replace(/[\s·ㆍ.‧]/g, '');

/** 별표 → 조처럼 읽을 글. 표 칸은 “ | ”로, 칸 안 줄바꿈은 띄어쓰기로 이어 이름이 갈라지지 않게 */
export function annexArticles(stored) {
  const out = [];
  for (const blocks of stored?.annexBlocks ?? []) {
    for (const s of splitSections(blocks)) {
      const text = [s.title, s.text].join('\n').replace(/[ \t]*\n[ \t]*/g, ' ').replace(/\s{2,}/g, ' ')
        // 한글 파일의 가운뎃점 대용 글자(한 점 지시선 ․, 하이픈 점 ‧) — 법제처 본문은 ㆍ로 온다
        .replace(/[․‧]/g, 'ㆍ')
        // 낫표 안에 표 칸 경계가 끼면(「대전광역시 동구 지방 | | | 공무원 복무조례」) 이어 붙인다
        .replace(/「[^「」]{0,150}」/g, (m) => m.replace(/\s*\|\s*/g, ' ').replace(/\s{2,}/g, ' '))
        .trim();
      if (text.length < 4) continue;
      out.push({ label: s.label, title: s.title.replace(/\s+/g, ' ').slice(0, 80), text, annex: true });
    }
  }
  return out;
}

/** 저장본 찾기 — 법제처 일련번호(mst)가 같거나, 이름이 같으면(개정으로 번호만 바뀐 것) */
export function storedIndex(org, opts = {}) {
  let list = [];
  try { list = loadStoredOrdinances(org, opts); } catch { list = []; }
  const byMst = new Map(list.map((o) => [String(o.mst), o])), byName = new Map(list.map((o) => [nameKey(o.name), o]));
  return { size: list.length, of: (ord) => byMst.get(String(ord?.mst)) ?? byName.get(nameKey(ord?.name)) ?? null };
}

/**
 * 별표에서 읽은 인용 — citedLaws 결과에 fromAnnex 표시.
 * 표를 한 줄로 이으면 “같은 법 제69조”가 앞 줄(다른 칸)의 법령을 가리키게 돼 엉뚱한 법의 없는 조문으로 읽힌다
 * (대전 사무위임 조례 별표: 「산지관리법」 줄의 “같은 법 제37조”를 「산림보호법」으로 읽음) — 낫표로 이름을 적은 인용만 쓴다
 */
export const fromSameRef = (c) => /같은|동\s*법/.test(c?.via ?? '') || !!c?.sameRef;
export function annexCitations(ord, stored) {
  const articles = annexArticles(stored);
  if (!articles.length) return [];
  return citedLaws({ ...ord, articles }).filter((c) => !fromSameRef(c)).map((c) => ({ ...c, fromAnnex: true }));
}

/**
 * 별표에서 읽은 인용의 등급 (2026. 12. 3.)
 * 표를 한 줄로 이어 읽으면 칸·줄이 끊겨 조·항·호 번호가 엉뚱한 법에 붙거나 번호가 잘린다. 그래서 별표에서 난 ‘고쳐야 함’은
 * 원칙적으로 ‘확인 필요’로 낮춘다(지우지 않음). 다만 아래 종류는 표 글이라 생길 오독 위험이 낮아 본문과 같이 ‘고쳐야 함’에 둔다.
 *   renamed: 낫표 안 법령 이름 전체가 법제처 연혁의 옛 제명과 글자대로 맞은 것(「입양특례법」 → 「국내입양에 관한 특별법」).
 *     줄이 끊긴 이름은 옛 제명과 맞지 않아 이 종류가 되지 않고(잘림·오타는 notFound 쪽), 낫표 안에 낀 칸 경계는 annexArticles가 붙인다.
 *     “종전의 「…」”, “구 「…」”처럼 옛 법을 일부러 쓴 곳과 “같은 법”은 이미 빠진다(citedLaws, fromSameRef).
 * 그대로 ‘확인 필요’에 두는 것: 조·항·호 번호를 맞댄 것(deletedArticle, missingArticle, deletedPart 등), 이름이 잘렸을 수 있는 notFound, localMissing.
 */
export const ANNEX_SURE_TYPES = new Set(['renamed']);
export const annexLevel = (type, level) => (level === 'high' && !ANNEX_SURE_TYPES.has(type) ? 'medium' : level);

const LAW34 ='지방자치법 제34조제1항: “지방자치단체는 조례를 위반한 행위에 대하여 조례로써 1천만원 이하의 과태료를 정할 수 있다.”';
const CAP34 = 10_000_000;

/**
 * C. 과태료 별표 금액 대 지방자치법 제34조 한도
 * @param ord 자치법규(조문 articles)
 * @param tables loadAnnexTables 결과(저장본에서)
 * @param cites 이 자치법규 본문·별표에서 읽은 인용(citedLaws) — 과태료 근거 법률을 적었는지 본다
 * @returns [{ kind: 'fine', where, title, text, cite, target, verdict, reason, fromAnnex }]
 */
export function annexFineItems(ord, tables, cites = [], capOf = () => null) {
  const out = [];
  if (/규칙$/.test(ord?.name ?? '') && !/과태료/.test((ord.articles ?? []).map((a) => a.text).join(' '))) return out;
  const fineArts = new Set((ord.articles ?? []).filter((a) => /과태료/.test(a.text ?? '')).map((a) => a.label));
  for (const t of tables ?? []) {
    // “[별표]”처럼 번호 없는 머리는 제목이 첫 문단으로 간다
    const caption = [t.header, t.title, ...(/^\[?\s*별\s*표[^\]]*\]?$/.test(String(t.title ?? '').trim()) ? (t.paras ?? []).slice(0, 1) : [])].join(' ');
    if (!/과태료/.test(caption) || /삭\s*제/.test(t.title ?? '')) continue;
    const shownTitle = caption.replace(/^\s*\[?\s*별\s*표[^\]]*\]?\s*/g, '').replace(/\[?\s*별\s*표[^\]]*\]\s*/g, '').trim();
    let max = 0;
    try { max = annexFineWon(t); } catch { max = 0; }
    if (!max) continue;
    // 과태료 근거로 적은 법률 — 과태료 조나 이 별표가 인용한 것 가운데 지방자치법·질서위반행위규제법(절차법)·자치법규가 아닌 것
    const lawCites = cites.filter((c) => (fineArts.has(c.article?.label) || c.article?.label === t.label)
      && c.display && !/^(?:지방자치법|질서위반행위규제법)(?:시행령)?$/.test(c.display.replace(/\s/g, '')) && !/(조례|규칙)$/.test(c.display));
    const laws = [...new Set(lawCites.map((c) => c.display))];
    const base = { kind: 'fine', where: t.label, title: shownTitle.slice(0, 80), fromAnnex: true, text: `${t.label} ${shownTitle} — 가장 큰 금액 ${won(max)}`, cite: `과태료 ${won(max)}` };
    if (!laws.length) {
      if (max <= CAP34) continue;
      out.push({ ...base, target: '지방자치법 제34조제1항(1천만원 이하)', verdict: 'sure',
        reason: `별표의 과태료(${won(max)})가 조례로 정할 수 있는 한도(1천만원 이하)를 넘고, 과태료 조나 별표에 다른 근거 법률이 적혀 있지 않습니다 — ${LAW34}` });
      continue;
    }
    // 인용한 법률 조문의 과태료 상한(원문으로) — 가장 넉넉한 것과 맞댄다
    const caps = lawCites.map((c) => capOf(c)).filter(Boolean);
    const top = caps.reduce((m, x) => (!m || x.won > m.won ? x : m), null);
    if (top) {
      if (max <= top.won) continue;
      out.push({ ...base, target: `${top.where}(${won(top.won)} 이하)`, targetLink: top.link, verdict: 'sure',
        reason: `별표의 과태료(${won(max)})가 근거로 적은 ${top.where}의 상한(${won(top.won)} 이하)보다 큽니다 — 원문: “${top.line}”` });
      continue;
    }
    if (max <= CAP34) continue;
    out.push({ ...base, target: `${laws.slice(0, 3).map((n) => `「${n}」`).join(', ')}의 과태료 상한`, verdict: 'check',
      reason: `별표의 과태료(${won(max)})가 지방자치법 제34조 한도(1천만원)를 넘습니다. 인용한 법률(${laws.slice(0, 3).join(', ')})에서 과태료 상한 조문을 찾지 못했으니 원문으로 확인하세요 — ${LAW34}` });
  }
  return out;
}

/**
 * 인용 한 건 → 그 법 조문의 과태료 상한 { won, where, line, link } | null
 * @param lawOf (정규화한 이름) → findLaw 결과의 law (structure 있어야)
 */
export function lawCapFinder(lawOf) {
  return (c) => {
    const law = lawOf(c.name);
    if (!law?.structure) return null;
    let best = null;
    // 별표 줄마다 근거 항이 달라(옥외광고물법 제20조 ①은 500만원, ②는 100만원) 인용한 항 하나와 맞대면 잘못 걸린다(동구 옥외광고물 조례 별표 6)
    // — 그 법의 과태료 조 전체에서 가장 큰 상한과 맞댄다. 줄마다 맞대는 것은 이미 있는 fineLawItems(annexRowsOver)가 한다
    for (const k of Object.keys(law.structure)) {
      const [jo, joSub] = k.split('-').map(Number);
      const l = { jo, joSub };
      const cap = lawFineCap(law, l);
      if (!cap || (best && best.won >= cap.won)) continue;
      const hangs = Object.entries(law.structure[k]?.texts ?? {}).filter(([h]) => /^\d+-$/.test(h));
      const [h, line] = hangs.find(([, t]) => fineWon(t) === cap.won) ?? hangs.find(([, t]) => /과태료/.test(t)) ?? ['', ''];
      best = { won: cap.won, where: `「${law.name}」 ${locText({ ...l, hang: Number(String(h).replace('-', '')) || 0 })}`, line: String(line).replace(/\s+/g, ' ').slice(0, 200), link: law.link ?? '' };
    }
    return best;
  };
}

/** 저장본 별표 블록을 loadAnnexTables에 넘길 함수 — 첨부(flSeq)로 찾는다 */
export function storedBlocksOf(stored) {
  const by = new Map((stored?.annexFiles ?? []).map((f) => [String(f.flSeq), f.blocks]));
  return (a) => by.get(String(a?.flSeq ?? String(a?.download ?? '').match(/flSeq=(\d+)/)?.[1] ?? '')) ?? null;
}
