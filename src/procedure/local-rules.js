/**
 * 우리 기관의 절차 자치법규 찾기 — 입법예고·비용추계·성별영향평가·조례규칙심의회·규제 조례를 제명으로 찾고,
 * 조문에서 절차 안내에 쓸 사실(예고기간, 비용추계 제외 기준, 심의회 개최 주기, 간사 부서 등)을 뽑는다.
 *
 * 지자체마다 조례 이름·조 번호·기준이 달라서 추측하지 않고 “찾은 조문에 실제로 있는 것”만 쓴다.
 * 못 찾으면 그 항목은 null — 절차 안내는 법률 근거만 적고 “우리 기관 조례 확인”으로 표시한다.
 */
import { searchOrdinanceByTitle, getOrdinance, listOrgOrdinances, snapshotOnlyDay } from '../law/api.js';
import { resolveHome } from '../home.js';

// 입법예고는 따로 조례가 있는 곳(대전·수원 등)과 「자치법규 입법에 관한 조례」 안에 두는 곳(경기·세종·전북 등)이 있다
const RULES = {
  // 이름에 “자치법규”가 없는 곳도 있다 — 「충청북도 입법에 관한 조례」 제4조~제7조(2026. 12. 22.)
  notice: { queries: ['입법예고', '자치법규 입법', '자치법규의 입법', '입법에 관한', '법제사무', '법제업무'], name: /입법예고|자치법규의?\s*입법에\s*관한|(?<![가-힣])(?:자치)?입법에\s*관한|법제\s*(?:사무|업무)/ },
  // 비용추계도 「자치법규 입법에 관한 조례」 안에 두는 곳이 있다(전남광주 제16조∼제19조)
  cost: { queries: ['비용추계', '비용 추계', '자치법규 입법', '자치법규의 입법', '입법에 관한'], name: /비용\s*추계|자치법규의?\s*입법에\s*관한|(?<![가-힣])(?:자치)?입법에\s*관한/ },
  gender: { queries: ['성별영향'], name: /성별영향/ },
  council: { queries: ['조례규칙심의회', '조례ㆍ규칙심의회', '조례·규칙심의회', '심의회 운영'], name: /조례\s*[ㆍ·]?\s*규칙\s*심의회/ },
  regulation: { queries: ['행정규제', '규제개혁', '규제 혁신'], name: /규제/ },
};

const art = (o, re) => o.articles.find((a) => re.test(a.title ?? ''));
const tidy = (s) => s.replace(/\s+/g, ' ').replace(/ㆍ/g, '·').trim();
// 법제심사 부서: “법무담당관의 법제심사” (한 낱말만 — “○○ 과장의 심사”처럼 부서명이 떨어져 있으면 쓰지 않는다)
const REVIEWER = /(?<![가-힣])([가-힣]{2,}(?:담당관|과장|팀장))의\s*(?:법제\s*)?심사/;

function facts(kind, ord) {
  let o = ord;
  const f = {};
  const find = (titleRe, textRe) => { for (const a of o.articles) if ((!titleRe || titleRe.test(a.title ?? '')) && textRe.test(a.text)) return { a, m: a.text.match(textRe) }; return null; };
  if (kind === 'notice') {
    // 입법 전반을 다루는 조례면 “예고”가 들어간 조만 본다 (적용 대상·방법 같은 다른 조와 섞이지 않게)
    const whole = !/입법예고/.test(o.name);
    if (whole) o = { ...o, articles: o.articles.filter((a) => /예고/.test(a.title ?? '')) };
    const period = find(/기간/, /(\d+)\s*일\s*이상/) ?? find(null, /예고\s*기간[^.]{0,30}?(\d+)\s*일\s*이상/);
    if (period) {
      // 의견 제출 기간(“7일 이상의 기간을 정하여”)이나 긴급할 때 줄인 기간이 앞에 적혀 있어도 예고기간을 읽는다(2026. 12. 23.)
      const sents = period.a.text.split(/(?<=다\.)\s*|\n/);
      const all = [...sents.filter((x) => /예고\s*기간/.test(x)), ...sents].flatMap((x) => [...x.matchAll(/(\d+)\s*일(?:\s*이상|로\s*한다)(?!의\s*기간)(?!(?:\s*\d+\s*일\s*미만)?으로\s*(?:할|단축))/g)]);
      f.days = +(all[0] ?? period.m)[1]; f.periodArt = period.a.label;
      // “10일 이상으로 할 수 있다” / “10일 이상 20일 미만으로 단축할 수 있다”
      const short = period.a.text.match(/(\d+)\s*일\s*이상(?:\s*\d+\s*일\s*미만)?으로\s*(?:할|단축)/);
      if (short && +short[1] < f.days) { f.shortDays = +short[1]; f.shortWith = period.a.text.match(/(\S+?(?:담당관|과장|과))(?:과|와)\s*협의/)?.[1] ?? null; }
    }
    f.targetArt = (art(o, /대상/) ?? art(o, /^입법예고$/))?.label ?? null;
    f.methodArt = art(o, /방법/)?.label ?? null;
    f.exemptExplain = o.articles.find((a) => /소명/.test(a.text))?.label ?? null;
    f.consultFirst = o.articles.find((a) => /협의/.test(a.text) && /예고/.test(a.text) && /후에|먼저|전에/.test(a.text))?.label ?? null;
    f.resultArt = o.articles.find((a) => /처리결과/.test(a.text))?.label ?? null;
    const rv = find(null, REVIEWER);
    if (rv) f.reviewer = tidy(rv.m[1]);
  }
  if (kind === 'cost') {
    // 입법 전반을 다루는 조례면 비용추계·재원 조만 본다
    if (!/비용\s*추계/.test(o.name)) o = { ...o, articles: o.articles.filter((a) => /비용\s*추계|재원/.test(a.title ?? '') || /비용\s*추계서/.test(a.text)) };
    // 제외 기준은 “작성제외” 조에 따로 두기도, “제출 범위” 조 단서에 두기도 한다
    // 금액: “1억원”, “3천만원”, “1억5천만원”, “5,000만원”
    const WON = '[\\d,.]+\\s*(?:억\\s*(?:[\\d,.]+\\s*천\\s*)?(?:만\\s*)?|천\\s*만\\s*|백\\s*만\\s*|만\\s*)?원';
    const ex = find(null, new RegExp(`연평균\\s*(${WON})\\s*미만`));
    if (ex) { f.annual = ex.m[1].replace(/\s+/g, ''); f.exemptArt = ex.a.label; f.oneOff = ex.a.text.match(new RegExp(`총\\s*(${WON})\\s*미만`))?.[1].replace(/\s+/g, '') ?? null; }
    // “예산담당관과 사전 협의” “예산담당부서와 사전협의” “예산담당부서의 장과 협의” “예산담당부서의 사전협의를 거쳐야”
    const pre = find(null, /(예산[^,.()]{0,8}?(?:담당관|부서|과)(?:의\s*장)?)(?:(?:과|와)\s*(?:사전\s*)?|의\s*사전\s*)협의/);
    if (pre) { f.consult = tidy(pre.m[1]); f.consultArt = pre.a.label; }
  }
  if (kind === 'council') {
    // “매월 1회”·“월 1회” (“매 2개월 1회”의 “월 1회”는 아님)
    // “필요하면 매월 1회 이상 개최할 수 있다”는 정례 횟수가 아니다
    const meet = find(/회의|개최|소집|운영/, /(?<![\d개매])(?<!필요(?:하면|한\s*경우(?:에는)?|시)\s*)(?:매월|월)\s*(\d+)\s*회/);
    if (meet) { f.monthly = +meet.m[1]; f.meetArt = meet.a.label; }
    // 의안 배부일: “배부”라는 말이 같은 문장에 있는 것만 (제출 기한을 배부일로 읽지 않게)
    // 제목에 “배부”가 든 조(“의안 제출 및 배부”)라도 제출 문장의 기한은 아니다 (26차 전국 비교: 증평군)
    const dist = find(/배부/, /개최일?\s*(\d+)\s*일\s*전까지(?![^.]*?제출)/) ?? find(null, /(?:배부|송부)[^.]{0,40}?개최일?\s*(\d+)\s*일\s*전까지|개최일?\s*(\d+)\s*일\s*전까지[^.]{0,40}?(?:배부|송부)/);
    if (dist && !dist.m[1]) dist.m[1] = dist.m[2];
    if (dist) { f.distDays = +dist.m[1]; f.distArt = dist.a.label; }
    // 제출 기한: “심의회의 개회일 3일전까지 법무혁신담당관에게 제출” (충청북도 — 배부일 대신 제출일을 정한 기관)
    // “의안을”이 사이에 오거나 “소관 실ㆍ과장”“법제업무 담당 부서의 장”처럼 띄어 쓴 부서, “회의일”, “상정 의뢰”도 (26차 2-2)
    // 문장마다 보고, 긴급한 경우의 예외(“다만, 긴급한 경우에는 3일 전까지”)와 위원이 의견을 내는 기한은 뺀다 (26차 전국 비교: 증평군·순창군)
    const DUE = /(?:개회|개최|회의)일?\s*(\d+)\s*일\s*전까지\s*(?:(?:의안|안건)[을를]\s*)?(?:([가-힣](?:[가-힣ㆍ·]|\s(?=[가-힣]))*?(?:담당관|과장|팀장|과|팀|실|부서의\s*장))(?:에게|에)\s*)?(?:(?:의안|안건)[을를]\s*)?(?:제출|상정\s*의뢰)/;
    let due = null;
    for (const a of o.articles) {
      // “긴급한 의안을 제외하고는 3일 전까지 제출하여야 한다”(보은군)는 본 규정이다
      const s = a.text.split(/\n|(?<=다\.)\s*/).find((x) => DUE.test(x) && !/다만|할\s*수\s*있다|위원은|의견/.test(x));
      if (s) { due = { a, m: s.match(DUE) }; break; }
    }
    if (due) { f.submitDays = +due.m[1]; f.submitTo = due.m[2] ? tidy(due.m[2]).replace(/^.*(?:하여|[을를])\s+/, '').replace(/^(\S+)\s*업무\s*담당\s*(?:담당관|과장)(?:·(?:담당관|과장))?$/, '$1 업무 담당 부서') : null; f.submitArt = due.a.label; }
    // “간사는 법무담당관이 된다” “간사는 법무 업무담당 담당관ㆍ과장이 되고”
    const sec = find(null, /간사는\s*([^,.]+?)(?:이|가)\s*(?:된다|되고|되며)/);
    // 부서 이름이 아니라 “법무 업무담당 담당관ㆍ과장”처럼 직위를 풀어 쓴 곳은 “법무 업무 담당 부서”로
    if (sec) f.secretary = tidy(sec.m[1]).replace(/^(\S+)\s*업무\s*담당\s*(?:담당관|과장)(?:·(?:담당관|과장))?$/, '$1 업무 담당 부서');
    f.submitArt ??= art(o, /의안\s*제출|제출/)?.label ?? null;
    const review = o.articles.find((a) => /법제\s*심사/.test(a.text));
    if (review) f.reviewArt = review.label;
    const rv = find(null, REVIEWER);
    if (rv) f.reviewer = tidy(rv.m[1]);
  }
  return f;
}

/**
 * 절차 자치법규 하나 찾기 (findLocalRules의 한 갈래) — MCP 비용추계서 서식(src/mcp/cost.js)도 쓴다
 * @param kind 'notice'|'cost'|'gender'|'council'|'regulation'
 * @returns { name, mst, link, effective, facts } | null
 */
export async function findLocalRule(org, kind) {
  const home = resolveHome(org);
  const spec = RULES[kind];
  if (!spec) return null;
  for (const q of spec.queries) {
    let found = [];
    try { found = await searchOrdinanceByTitle(q, { region: home.sidoKey, only: home.org, limit: 30 }); } catch {
      // 키 없는 저장본에 이 검색어가 없으면 저장본의 우리 기관 자치법규 목록에서 제명으로 찾는다
      if (!snapshotOnlyDay()) continue;
      found = await listOrgOrdinances(home.org, home.sidoKey).catch(() => null) ?? [];
    }
    // 시행규칙보다 조례·규칙 본체, 이름이 짧은 것 먼저
    const pick = found.filter((f) => spec.name.test(f.name)).sort((a, b) => /시행규칙/.test(a.name) - /시행규칙/.test(b.name) || a.name.length - b.name.length)[0];
    if (!pick) continue;
    try {
      const o = await getOrdinance(pick.mst);
      const f = facts(kind, o);
      // 입법 전반 조례에 예고 조항이 없으면 입법예고 근거로 쓰지 않는다
      if (kind === 'notice' && !/입법예고/.test(o.name) && !f.days && !f.targetArt) continue;
      // 입법 전반 조례에 비용추계 조항이 없으면 비용추계 근거로 쓰지 않는다
      if (kind === 'cost' && !/비용\s*추계/.test(o.name) && !f.annual && !f.consult && !f.reviewArt) continue;
      return { name: o.name, mst: o.mst, link: o.link, effective: o.effective, facts: f };
    } catch { /* 본문 실패는 없는 것으로 */ }
    return null;
  }
  return null;
}

/**
 * @param org 기관 이름 (예: '대전광역시', '경기도 수원시')
 * @returns { notice|cost|gender|council|regulation: { name, mst, link, effective, facts, } | null }
 */
export async function findLocalRules(org) {
  const home = resolveHome(org);
  const out = { org: home.org };
  for (const kind of Object.keys(RULES)) out[kind] = await findLocalRule(home.org, kind);
  return out;
}
