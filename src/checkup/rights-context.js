/**
 * 권리 제한 검사 — 누구에게(대상), 어떤 조례에서(성격) 하는 말인가 (2026. 12. 2.)
 *
 * 서울·수원·경산 재점검(regulation-review/정확도측정_2026-11/권리제한_재점검_2026-12-02.md)에서 틀린 줄의 절반이
 * “주민이 아닌 쪽에게 한 말”이었다. 문장 하나만 보면 알 수 없어서, 조례 전체에서 세 가지를 먼저 읽어 둔다.
 *   대상   명령·의무를 받는 쪽이 누구인가 — 문장의 “○○에게”, 주어, 같은 조의 다른 항, 조례의 정의 조항
 *          그쪽이 시와 맺은 관계(위탁·대행, 보조·지원, 계약·임대차, 공공시설 점용·사용 허가)이면 주민 일반에게 지운 것이 아니다
 *   조례   조례 이름·제1조로 본 성격 — 공사·공단·재단을 세운 조례(산하기관 감독), 시가 운영하는 시설의 조례(이용 조건),
 *          위탁·대행을 정한 조례, 조례가 아닌 규정·기준(훈령·예규)
 *   행위   시가 주는 것을 멈추는 것(개방·공급·급수·수거)인가, 시설 안에서의 이용(출입·주차·관람·행사·퇴장)인가
 * 낱말 목록을 늘리는 대신 이 세 가지를 따로 판단하고, 판단한 근거(어느 정의·어느 항을 보았는지)를 함께 돌려준다.
 * 여기서는 판단만 한다. 단을 정하는 것은 rights.js의 rightsItems다(찾은 줄은 지우지 않고 ‘참고’로만 내린다).
 */
import { ruleLowers } from './rights-basis.js';

const nsp = (x) => String(x ?? '').replace(/\s+/g, '');
const uniq = (xs) => [...new Set(xs.filter(Boolean))];
// 받침에 맞춘 조사 — “조례는”, “규정은”
const eun = (w) => { const c = String(w).charCodeAt(String(w).length - 1) - 0xac00; return c >= 0 && c <= 11171 && c % 28 ? '은' : '는'; };
const eul = (w) => (eun(w) === '은' ? '을' : '를');
const esc = (w) => String(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ── 시와 맺은 관계 ── 낱말(대상 이름), 뜻풀이(정의 조항), 조 제목에 같은 잣대를 쓴다
export const RELATIONS = [
  { rel: 'entrust', say: '시의 사무·시설을 위탁받거나 대행하는 쪽', re: /수탁|위탁\s*(?:을|를)?\s*받|위탁\s*(?:한|하는)\s*(?:자|기관|단체|법인)|위탁\s*운영|관리\s*위탁|대행(?:자|업체|기관|업자|계약|하는)/ },
  { rel: 'fund', say: '시의 보조·지원을 받는 쪽', re: /보조사업자|(?:보조금|지원금|사업비|출연금)(?:을|를)?\s*(?:지원|교부|지급)?\s*받|(?:지원|교부)(?:을|를)?\s*받(?:은|는|아)|보조\s*(?:또는|및|ㆍ)\s*융자/ },
  { rel: 'contract', say: '시와 계약을 맺은 쪽', re: /임차|임대차|대부(?:를|을)?\s*받|계약(?:을|를)?\s*(?:체결|맺)|계약\s*상대|협약(?:을|를)?\s*(?:체결|맺)|낙찰/ },
  { rel: 'occupy', say: '공공시설의 점용·사용 허가를 받은 쪽', re: /점용|(?:사용|사용ㆍ수익)\s*(?:허가|승인)(?:를|을)?\s*받/ },
];
const pick = (r) => ({ rel: r.rel, say: r.say });
export const relationOf = (text) => { const t = String(text ?? ''); return RELATIONS.find((r) => r.re.test(t)) ?? null; };
// 뜻풀이에 주민 쪽(소유자·점유자·주민)이 함께 들어 있으면 관계로 묶지 않는다(“관리주체란 시설을 소유 또는 관리하는 자”)
const MIXED_DEF = /소유|점유|주민|시민|입주자|사업자|영업자/;
// 어느 조례에나 나오는 넓은 말 — 조례의 다른 조에서 “보조금을 받은 ○○”라고 했다고 그 낱말 전체를 관계로 묶지는 않는다
const BROAD_WORD = /^(?:자|사람|주민|시민|구민|군민|도민|사업자|사업주|소유자|점유자|관리자|단체|법인|기관|업체|기업|개인|누구든지)$/;

// ── 조례의 성격 ──
// 공사·공단·재단을 세운 조례 — 이름에 “○○공사 설립”, 또는 이름이 그 기관이고 제1조가 설립을 말한다
const ENTITY = /(공사|공단|재단|법인|연구원|진흥원|의료원)/;
const ENTITY_NAME = new RegExp(`${ENTITY.source}\\s*[가-힣]{0,8}\\s*(?:의\\s*)?설립`);
const ENTITY_PURPOSE = new RegExp(`${ENTITY.source}[^.]{0,40}설립|설립[^.]{0,40}${ENTITY.source}`);
const ENTITY_NAME2 = /(?:공사|공단|주식회사)\s*(?:설립|설치)/;
// 세운 기관의 직원·그 기관이 돌리는 시설의 운영자 — 그 기관 안의 사람이다
const ENTITY_STAFF = /^(?:지출원|분임지출원|출납원|회계직원|임직원|직원|임원|사장|이사장|대표이사|시설운영자|운영자)$/;
// 시설 이름의 끝말 — 건물·터를 가리키는 말(사업장·공사장처럼 주민이 가진 곳은 뺀다)
const PLACE_NOUN = /(?:관|장|원|실|센터|시설|공원|회관|마을|숲|터|타운|청사|공간)$/;
const PRIVATE_NOUN = /(?:사업장|공사장|영업장|작업장|공장|매장|농장|목장|병원|의원|학원|유치원|직원|위원|정원|지원)$/;
const PUBLIC_PREFIX = /^(?:공공|공립|공영|시립|구립|군립|도립)/;
const NAME_VERB = /^(?:설치|설립|관리|조성|운영|사용|이용)/;
/**
 * 조례 이름·제1조로 본 성격
 * @returns { notOrdinance: 조례가 아닌 규정·기준인가, entity: 세운 기관을 가리키는 말들 | null, facility: 시설 이름 | null, entrust: 위탁·대행을 정한 조례인가 }
 */
export function ordNatureOf(name = '', purpose = '') {
  const n = String(name ?? '').trim(), p = String(purpose ?? '');
  const toks = n.replace(/^\S*(?:특별시|광역시|특별자치시|특별자치도|도)(?=\s|$)\s*/, '').split(/[\s,ㆍ·]+/).filter(Boolean);
  const out = { notOrdinance: !!n && !/조례/.test(n), entity: null, facility: null, entrust: /위탁|대행/.test(n) };
  if (ENTITY_NAME.test(n) || (ENTITY.test(n) && ENTITY_PURPOSE.test(p))) out.entity = uniq(['법인', ...(n.match(new RegExp(ENTITY.source, 'g')) ?? [])]);
  // 일반 규칙 affiliate-staff(2026. 12. 2., 지방공기업법 제73조제1항·출자출연법 제18조제1항) — “○○공사 설치 조례”, “○○ 주식회사 설립 및 운영 조례”도 세운 조례다
  else if (ruleLowers('affiliate-staff') && ENTITY_NAME2.test(n)) out.entity = uniq(['법인', ...(n.match(/공사|공단|회사/g) ?? [])]);
  // 시설 조례 — “○○관 관리 및 운영 조례”, “○○장 설치ㆍ운영 조례”, “○○실 운영 조례”: 시설 이름 바로 뒤에 설치·관리·운영이 오고, 이름에 ‘운영’이 있다
  const i = toks.findIndex((t) => NAME_VERB.test(t));
  if (i > 0 && /운영/.test(toks.slice(i).join(' '))) {
    const x = toks[i - 1].replace(/의$/, '');
    // 이름이 ‘공공·시립·공영’으로 시작하면 끝말이 무엇이든 시의 것이다(공공한옥·공영자전거)
    if ((PLACE_NOUN.test(x) || PUBLIC_PREFIX.test(x)) && !PRIVATE_NOUN.test(x)) out.facility = x;
  }
  return out;
}

/**
 * 조례에서 미리 읽어 두는 것 — 정의(낱말 → 뜻풀이), 조 전문, 조례의 성격, 항마다 호의 수
 * @param st structureOrdinance(ord) — 호의 수를 셀 때만 쓴다(없어도 된다)
 */
export function rightsContextOf(ord, st = null, name = ord?.name ?? '') {
  const arts = new Map(), defs = new Map(), hoCount = new Map();
  for (const a of ord?.articles ?? []) arts.set(a.label, { title: a.title ?? '', text: a.text ?? '' });
  const all = (ord?.articles ?? []).map((a) => a.text ?? '').join('\n');
  // “○○”(이)란 … 말한다
  for (const m of all.matchAll(/[“"]([^”"\n]{2,25})[”"]\s*(?:이?란|이?라\s*함은)\s*([^.]{0,220})/g)) if (!defs.has(nsp(m[1]))) defs.set(nsp(m[1]), m[2]);
  // … 하는 자(이하 “○○”라 한다) — 괄호 앞의 말이 뜻풀이다
  for (const m of all.matchAll(/([^.()\n]{2,90})\(이하\s*[“"]([^”"\n]{2,20})[”"]\s*(?:이?라|으로)\s*한다\)/g)) if (!defs.has(nsp(m[2]))) defs.set(nsp(m[2]), m[1]);
  for (const a of st?.articles ?? []) for (const u of a.units ?? []) {
    const m = String(u.key ?? '').match(/^(.*?)제\d+호/);
    if (m && !u.deleted) hoCount.set(m[1], (hoCount.get(m[1]) ?? 0) + 1);
  }
  const first = ord?.articles?.[0];
  return { name, arts, defs, hoCount, all, nature: ordNatureOf(name, /목적|제1조/.test(`${first?.title ?? ''}${first?.label ?? ''}`) ? first?.text : '') };
}

// ── 누구에게 ──
// “관리하는 자” ↔ “관리자”처럼 풀어 쓴 말을 정의된 낱말로
const asTerm = (w) => String(w ?? '').replace(/\s*등$/, '').replace(/(운영|관리|설치|점용|이용|사용|건립)(?:을\s*)?하는\s*자$/, '$1자');
const lastWord = (phrase) => asTerm(String(phrase ?? '').replace(/\(.*$/, '').trim()).split(/\s+/).pop() ?? '';
const AGENT = /공무원|직원|위원|담당/; // “관계 공무원으로 하여금” — 시키는 쪽이지 받는 쪽이 아니다
const NOT_PARTY = /^(?:시장|도지사|군수|구청장|교육감|필요|사유|지장|우려|위험|예산|결과|내용|사항|사무처리|민원|이의|하자|문제)$/;
const noParen = (s) => String(s ?? '').replace(/\([^()]*\)/g, '');
/** 문장에 적힌 상대 — “○○에게”, “○○에 대하여”(“평가대상업체의 장에게”는 그 업체) */
export const explicitRecipients = (sentence) => uniq([...noParen(sentence).matchAll(/([가-힣]+)(?:의\s*(?:장|대표|대표자)|\s*등)?\s*(?:에게|에\s*대하여|에\s*대해)/g)].map((m) => m[1]).filter((w) => PARTY_TAIL.test(w) && !AGENT.test(w) && !NOT_PARTY.test(w)));
/** 명령·제한을 받는 쪽 — 적힌 상대가 없으면 조건절의 주어(“재단이 … 경우”, “사업자가 … 때”) */
export function recipientsOf(sentence) {
  const to = explicitRecipients(sentence);
  if (to.length) return to;
  // 조건절의 주어는 사람·기관을 가리키는 말일 때만(“시정이 필요한 경우”의 시정은 상대가 아니다)
  return uniq([...noParen(sentence).matchAll(/([가-힣]{2,})(?:이|가)\s[^,.]{0,60}?(?:경우|때|하면|으면)/g)].map((m) => m[1]).filter((w) => PARTY_TAIL.test(w) && !AGENT.test(w) && !NOT_PARTY.test(w)));
}
// 사람·기관을 가리키는 말의 끝 — “평가결과에 대하여”, “시정이 필요한 경우”는 상대가 아니다
const PARTY_TAIL = /(?:자|인|민|주|원|람|단체|기관|업체|법인|재단|공사|공단|조합|회사|센터|주체|학교|시설|점|소|가구|세대)$/;
// 지원받는 그 사업을 두고 한 말 — 사업결과·사업계획·사업비·보조금·정산
const FUNDED_WORK = /사업\s*(?:결과|계획|비|기간|수행|의\s*수행)|사업(?:이|을)\s*(?:완료|중단|폐지|변경)|보조금|지원금|정산/;
/**
 * 한 낱말(대상)이 시와 맺은 관계
 *   ① 조례의 정의 조항(“운영주체란 … 위탁받은 자”)  ② 낱말 자체(수탁자·임차인·점용자)
 *   ③ 조례가 그 낱말을 꾸민 말 — 같은 조의 “보조금을 교부받은 추진주체”, 또는 지원받는 그 사업을 두고 한 말일 때 조례 어디서든
 *      (“시장은 자율상권조합의 사업비를 지원할 수 있다”, “지원사업을 시행할 경우 … 사업결과보고서”)
 * 넓은 말(사업자·단체)과, 조례가 주민 쪽을 섞어 정의한 말은 ①②로 묶지 않는다.
 * @returns { rel, say, word, via: 'def'|'word'|'text', def? } | null
 */
export function wordRelation(word, ctx, { sentence = '', label = '' } = {}) {
  const w = asTerm(word);
  if (!w) return null;
  const def = ctx?.defs?.get(nsp(w));
  const mixed = !!def && MIXED_DEF.test(def);
  if (def && !mixed) {
    const r = relationOf(def);
    if (r) return { ...pick(r), word: w, via: 'def', def: def.replace(/\s+/g, ' ').trim() };
  }
  if (!mixed) {
    const r = relationOf(w);
    if (r) return { ...pick(r), word: w, via: 'word' };
  }
  if (w.length < 3 || BROAD_WORD.test(w) || !ctx?.all) return null;
  const art = ctx.arts?.get(label)?.text ?? '', work = FUNDED_WORK.test(sentence);
  const phrase = new RegExp(`([^.\\n,①-⑳]{0,30}받(?:은|는))\\s*${esc(w)}`);
  const m = art.match(phrase) ?? (work ? ctx.all.match(phrase) : null);
  const t = m ? relationOf(m[1]) : null;
  if (t) return { ...pick(t), word: w, via: 'text', def: `${m[1].replace(/\s+/g, ' ').trim()} ${w}` };
  if (!work) return null;
  const f = ctx.all.match(new RegExp(`${esc(w)}(?:의|에|에게|에\\s*대하여)\\s[^.\\n]{0,40}(?:사업비|보조금|경비|비용)[^.\\n]{0,15}(?:지원|보조|교부)할\\s*수\\s*있`))
    ?? art.match(/[^.\n①-⑳]{0,20}(?:지원|보조)\s*사업을?\s*(?:시행|수행|추진)[^.\n,]{0,10}/);
  return f ? { ...pick(RELATIONS[1]), word: w, via: 'text', def: f[0].replace(/\s+/g, ' ').trim().slice(0, 70) } : null;
}


// 시가 세운 기관을 가리키는 말, 그리고 그렇게 정의한 뜻풀이
const AFFILIATE_WORD = /(?:재단|공단|진흥원|연구원|의료원|출연기관|출자기관|출자ㆍ출연기관|산하기관|소속기관)$/;
const AFFILIATE_DEF = /소속\s*(?:행정)?기관|출연\s*기관|출자\s*기관|출자ㆍ출연|투자\s*기관|산하\s*기관|지방공기업|공사ㆍ공단/;
// 시가 운영하는 시설을 맡아 돌리는 쪽 — “운영자·관리자·운영주체·○○을 운영하는 자”
const OPERATOR_WORD = /(?:운영|관리)(?:자|주체)$/;
/**
 * 이 줄의 대상이 시와 맺은 관계 안에 있는가 — 주민 일반에게 지운 것이 아니면 { rel, say, word, via, evidence }
 *   주어(의무·금지) 또는 “○○에게”(행정기관의 명령·제한)를 먼저 보고, 명령 대상이 문장에 없으면 같은 조의 다른 문장에서 찾는다.
 *   산하기관: 공사·공단·재단을 세운 조례 안에서 그 기관에게 한 말, 그 조례 안의 감독(명령·검사)
 * @param g { who, hits, sentences, title, label }
 */
export function targetRelation(g, ctx) {
  if (!ctx) return null;
  const sent = (g.sentences ?? []).join(' ');
  const admin = (g.hits ?? []).some((h) => h.admin);
  const to = admin ? recipientsOf(sent) : uniq((g.hits ?? []).map((h) => lastWord(h.who)));
  const nature = ctx.nature ?? {};
  // 산하기관 — 그 조례가 세운 기관에게 한 말이거나, 대상을 따로 적지 않은 감독 조항
  if (nature.entity) {
    const ent = nature.entity, hitEnt = to.find((w) => ent.some((e) => w.endsWith(e)) || (ruleLowers('affiliate-staff') && !admin && ENTITY_STAFF.test(w))), entName = ent.filter((e) => e !== '법인').join('·') || '법인';
    if (hitEnt || (admin && !to.length)) return { rel: 'affiliate', say: '시가 세운 기관(산하기관)', word: hitEnt ?? ent[ent.length - 1], via: 'name', evidence: `「${ctx.name}」${eun(ctx.name)} ${entName}${eul(entName)} 세우고 운영하는 조례입니다.` };
  }
  // 세운 조례가 아니어도, 명령·검사를 받는 쪽이 재단·공단·진흥원·출연기관이거나 조례가 그 낱말을 시 소속·출연·출자기관으로 정의했으면 산하기관이다
  // (“시장은 재단의 업무ㆍ회계 및 재산에 관한 사항을 검사할 수 있다”, “적용대상기관의 장에게 시정을 명령”). ‘공사’는 건설공사일 수 있어 여기서는 보지 않는다
  if (admin) {
    const owned = uniq([...to, ...[...noParen(sent).matchAll(/([가-힣]+)의\s*(?:업무|회계|재산|운영|사무|예산)/g)].map((m) => m[1])]);
    const w = owned.find((x) => AFFILIATE_WORD.test(x) || AFFILIATE_DEF.test(ctx.defs?.get(nsp(x)) ?? ''));
    if (w) return { rel: 'affiliate', say: '시가 세운 기관(산하기관)', word: w, via: AFFILIATE_WORD.test(w) ? 'word' : 'def', evidence: AFFILIATE_WORD.test(w) ? `명령·검사를 받는 쪽이 “${w}”입니다.` : `이 조례의 정의 조항에서 “${w}”의 뜻은 “${String(ctx.defs.get(nsp(w))).replace(/\s+/g, ' ').trim().slice(0, 80)}”입니다.` };
  }
  // 위탁·대행을 정한 조례 — 그 조례가 다루는 업체·기관에게 한 말이면 맡은 쪽이다
  if (nature.entrust) {
    const w = to.find((x) => /(?:업체|기관|단체|법인|사업자|업자)$/.test(x));
    if (w) return { rel: 'entrust', say: RELATIONS[0].say, word: w, via: 'name', evidence: `「${ctx.name}」${eun(ctx.name)} 위탁·대행을 정한 조례이고, “${w}”${eun(w)} 그 일을 맡은 쪽입니다.` };
  }
  for (const w of to) {
    const r = wordRelation(w, ctx, { sentence: sent, label: g.label });
    if (r) return { ...r, evidence: r.via === 'def' ? `이 조례의 정의 조항에서 “${r.word}”의 뜻은 “${r.def.slice(0, 80)}”입니다.` : r.via === 'text' ? `이 조례의 다른 문장: “${r.def}”.` : `“${r.word}”${eun(r.word)} ${r.say}입니다.` };
  }
  // 시설 조례에서 그 시설을 맡아 돌리는 쪽(운영자·관리자) — 조례가 주민 쪽(소유자)으로 정의했으면 아니다
  if (!admin && nature.facility) {
    const w = to.find((x) => OPERATOR_WORD.test(x));
    if (w && !MIXED_DEF.test(ctx.defs?.get(nsp(w)) ?? '')) return { rel: 'operator', say: '시가 운영하는 시설을 맡아 돌리는 쪽', word: w, via: 'name', evidence: `「${ctx.name}」${eun(ctx.name)} 시가 운영하는 시설(${nature.facility})을 정한 조례이고, “${w}”${eun(w)} 그 시설을 맡은 쪽입니다.` };
  }
  // 조 제목이 관계를 말한다(“임차권의 양도”, “보조 또는 융자의 대상”)
  const tr = relationOf(g.title);
  if (tr && !admin) return { ...pick(tr), word: g.title, via: 'title', evidence: `조 제목이 “${g.title}”입니다.` };
  // 명령 대상이 문장에 없다 — 같은 조의 다른 문장이 누구에게 하는 말인지 본다(“제1항에 따른 보고·검사 결과 … 조치를 명할 수 있다”)
  if (admin && !explicitRecipients(sent).length) {
    const art = ctx.arts?.get(g.label)?.text ?? '';
    const others = explicitRecipients(art);
    const rs = others.map((w) => wordRelation(w, ctx)).filter(Boolean);
    // 그 조에 적힌 상대가 모두 관계 안의 쪽일 때만. 상대가 안 적혀 있으면 그 조가 위탁을 말하는지 본다
    if (others.length ? rs.length === others.length : relationOf(art)?.rel === 'entrust') {
      const r = rs[0] ?? { ...pick(RELATIONS[0]), word: '수탁자' };
      return { ...r, via: 'article', evidence: `같은 조(${g.label})가 “${r.word}”에게 하는 말입니다.` };
    }
    if (nature.entrust && !others.length && !to.length) return { rel: 'entrust', say: RELATIONS[0].say, word: '수탁자', via: 'name', evidence: `「${ctx.name}」${eun(ctx.name)} 위탁·대행을 정한 조례입니다.` };
  }
  return null;
}

// ── 무엇을 멈추는가(행위의 성격) ──
// 시가 주는 것 — 멈추거나 줄여도 시가 하던 일을 그만두는 것이다
// 급수(수돗물) 정지는 넣지 않는다 — 「수도법」 제39조가 공급 거절 사유를 좁게 정해 두어, 조례가 사유를 더했으면 진짜 문제다(수원 수도급수 조례 제39조, 12. 1. 판정 ‘맞음’)
const PROVIDE_ACT = /개방|공급|수거|대출|대여|대관/;
// 시설 안에서의 이용 — 시가 운영하는 시설일 때만 이용 조건이다(퇴장·퇴관·퇴실·퇴원: 시설에서 나가게 하는 것)
const USE_ACT = /이용|사용|출입|입장|관람|주차|열람|행사|퇴[장관실원]/;
const OPEN_SPACE = /공원|숲|길|하천|녹지|산림|계곡|해변|해수욕장|유원지/;
const isAct = (re) => (a) => new RegExp(`^(?:${re.source})$`).test(a); // “의류수거함”은 수거가 아니다 — 낱말 전체가 그 행위일 때만
/** 행정기관이 제한·명령하는 대상 행위 — “○○을 제한/중지/명/거부”의 ○○ */
export function limitedActs(sentence) {
  return uniq([...noParen(sentence).matchAll(/([가-힣ㆍ·]+)(?:을|를)\s*(?:제한|금지|중지|정지|폐쇄|거부|명)(?:할|하게|시킬|하거나|하여야|령할)/g)].flatMap((m) => m[1].split(/[ㆍ·]/)));
}
/**
 * 시가 운영하는 시설·급부의 이용 조건인가
 * @param publicPlace 문장·조 제목에 공공시설 말이 있는가(rights.js의 PUBLIC_PLACE) @param privatePlace 주민이 가진 곳(사업장·건축물) 말이 있는가
 * @returns { kind: 'provide'|'use', act, facility } | null
 */
export function facilityNature(sentence, ctx, { publicPlace = false, privatePlace = false } = {}) {
  if (privatePlace) return null;
  const acts = limitedActs(sentence);
  const fac = ctx?.nature?.facility ?? null;
  const provide = acts.find(isAct(PROVIDE_ACT));
  if (provide) return { kind: 'provide', act: provide, facility: fac };
  const use = acts.find(isAct(USE_ACT));
  if (use && (fac || publicPlace)) return { kind: 'use', act: use, facility: fac };
  // 일반 규칙 facility-inside(2026. 12. 2., 지방자치법 제161조제2항) — 시설 조례에서 시설 안이나 그 이용객(관람객·참배객·이용자)의 행위를 제한하는 것
  // 공원·숲길·하천처럼 금지행위를 개별 법률이 정한 열린 곳은 빼고 건물형 시설만(법제처 의견제시 13-0261 둘레길 금지행위, 13-0053 공원 사용허가 — 위임 필요)
  if (fac && ruleLowers('facility-inside') && !OPEN_SPACE.test(fac) && acts.some((a) => /행위$|행동수칙$/.test(a))
    && /(?:내|안)에서|관람객|참배객|이용객|이용자|입장객|방문객/.test(noParen(sentence))) return { kind: 'use', act: '시설 안의 행위', facility: fac };
  return null;
}
