/**
 * 필수 위임조례 자가진단 — 대전광역시 법무담당관-2411(2026. 10. 24.) 「필수 위임조례 자가진단 체크리스트」의 항목을
 * 초안 검사(enact/inspect.js)가 읽은 조례안과 상위법 위임 조항(enact/reference.js)으로 규칙만 써서 본다(AI 없음).
 *
 *   1. 위임근거 명시      목적 조(제1조)에 상위법 이름과 “위임”을 밝혔는지
 *   2. 위임형식 준수      법령이 “조례로” 정하라는데 규칙(안)으로 정하는지
 *   3. 포괄적 재위임      법령이 조례에 맡긴 사항을 기준 없이 “…사항은 규칙으로 정한다”로 넘기는지
 *   4. 단순 재기재        상위법 문장을 그대로 옮긴 문장 — 후보만 보여 주고 판단은 담당자
 *   5. 위임사항 미기재    위임받지 않은 별개 내용 — 규칙으로 가를 수 없어 담당자 판단
 *   6. 위임내용 불일치    법령은 “둔다·설치하여야 한다”인데 조례는 “둘 수 있다·설치할 수 있다”
 *   7-1. 타 위원회 대행    법령이 정한 위원회를 법령 근거 없이 다른 위원회가 대신하게 함
 *   7-2. 위원회 명칭       법령이 정한 위원회와 다른 이름으로 둠
 *
 * 답(answer)은 체크리스트 물음 그대로 — 1·2번은 “하고 있는지?”라 Y가 맞는 것, 3번부터는 Y가 고칠 것이다.
 * 규칙으로 가를 수 없거나 위임 조항이 없어 볼 것이 없으면 null(담당자 확인)로 둔다. 자동 판정은 참고이고 서식 제출은 담당자가 확인한다.
 */
import { compact, escRe as esc } from '../bill/text.js';
import { eulReul } from '../ordinance/josa.js';
import { lawAbbrs, citedArticles, otherUnit, REGION_NAMES } from './check.js';

export const ITEMS = [
  { no: '1', title: '위임근거 명시', ask: '상위법령의 위임근거를 명시하고 있는지?', good: 'Y' },
  { no: '2', title: '위임형식 준수', ask: '법령에서 정한 위임형식을 준수하고 있는지?', good: 'Y' },
  { no: '3', title: '포괄적 재위임 금지', ask: '위임사항을 포괄적으로 재위임하고 있는지?', good: 'N' },
  { no: '4', title: '단순 재기재 금지', ask: '상위법령의 내용을 단순히 재기재하고 있는지?', good: 'N' },
  { no: '5', title: '위임사항 미기재', ask: '위임사항이 아닌 별개 내용을 정하고 있는지?', good: 'N' },
  { no: '6', title: '위임내용 불일치', ask: '강행규정임에도 임의규정으로 정하고 있는지?', good: 'N' },
  { no: '7-1', title: '타 위원회 대행', ask: '법령의 규정 없이 타 위원회가 대행하도록 정하고 있는지?', good: 'N' },
  { no: '7-2', title: '위원회 명칭', ask: '법령에서 정한 위원회와 다른 명칭으로 정하고 있는지?', good: 'N' },
];

const joName = (a) => `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}${a.title ? `(${a.title})` : ''}`;
// 괄호 안의 “다.”(“(자치구를 말한다. 이하 같다)”)에서는 문장을 끊지 않는다 — 잠시 다른 점으로 바꿨다가 되돌린다
const sentencesOf = (t) => String(t ?? '').replace(/\([^()]*\)/g, (m) => m.replace(/다\./g, '다․')).split(/\n|(?<=다\.)\s+/).map((s) => s.replace(/․/g, '.').trim()).filter(Boolean);
const clip = (s, n = 120) => (s.length > n ? s.slice(0, n) + '…' : s);
// 지자체가 하는 일인지 — 위임 조항 문장의 주어·단위
const LOCAL = /지방자치단체|시ㆍ도|시ㆍ군|자치구|특별시|광역시|특별자치|도지사|시장|군수|구청장/;
// 위원회 이름 앞의 단위 말(“시ㆍ도자연유산위원회” “지역통합지원협의체”)과 지역 이름을 떼고 비교한다
const UNIT_HEAD = /^(?:시ㆍ도|시ㆍ군ㆍ구|시ㆍ군|시ㆍ구|군ㆍ구|자치구|지방|지역|해당)/;
export const coreName = (name) => compact(String(name).replace(REGION_NAMES, '')).replace(UNIT_HEAD, '');
const COMMITTEE = '(?:위원회|협의회|심의회|협의체)';
// 하부 위원회 — 본 위원회 안에 두는 것이라 법이 정한 위원회와 이름을 맞대지 않는다
const SUB_BODY = /(?:소|분과|전문|실무|자문)(?:위원회|협의회)/;
// “○○위원회(이하 “위원회”라 한다)를 둔다” — 이름은 띄어 쓰지 않은 한 낱말만 (앞의 “대전광역시 ”는 지역 이름이라 어차피 뗀다)
const NAMED = (tail) => new RegExp(`(?<![가-힣ㆍ])([가-힣ㆍ]{0,30}${tail})(?:\\s*\\(이하[^)]*\\))?\\s*(?:를|을)\\s*`, 'g');


/**
 * 법 문장에서 위원회가 하는 일 — “사회복지사 등의 처우개선 등에 관한 사항을 심의하기 위하여” → [사회복지사등의처우개선, 처우개선]
 * 띄어쓰기를 지운 전체와, 마지막 “의” 뒤 낱말(네 글자 이상)
 */
function purposeKeys(s) {
  const m = String(s).match(/([가-힣ㆍ\s]{4,60}?)에\s*관한\s*사항을\s*(?:심의|자문|심의ㆍ의결|심의ㆍ자문)/);
  if (!m) return [];
  const full = compact(m[1]).replace(/등$/, '');
  const tail = full.split('의').pop().replace(/등$/, '');
  return [...new Set([full, tail])].filter((k) => k.length >= 4);
}

const allowSentencesOf = (lawTexts, re) => lawTexts.flatMap((x) => sentencesOf(x.text)).filter((s) => re.test(s));

function citedIn(text, lawName, abbrs) {
  return citedArticles(text, lawName, abbrs);
}

/** 위임 문장의 맡긴 사항 낱말 — “제1항부터 제3항까지에 따른 지정, 조정 및 적정성 검토 등에 필요한 사항은” → [지정, 조정, 적정성, 검토] */
const STOP = new Set(['필요한', '관한', '사항', '사항은', '그', '밖에', '밖의', '등', '및', '또는', '따른', '규정된', '외에', '이', '법', '조례', '규칙', '세부', '세부적인', '구체적인', '구성', '운영', '방법', '절차', '기준', '관리', '지원', '시행', '업무', '내용']);
function matterWords(s) {
  const lead = s.split(/사항은|사항을/)[0] ?? '';
  return lead.replace(/제\d+(?:조|항|호)(?:의\d+)?|부터|까지|[①-⑳]/g, ' ').split(/[^가-힣]+/)
    .map((w) => w.replace(/(?:에|의|을|를|은|는|과|와|에서|으로|로)$/, ''))
    .filter((w) => w.length >= 2 && !STOP.has(w));
}

/**
 * @param draft  { title, articles: [{ jo, joSub, title, text, deleted }] }
 * @param refs   collectReferences 결과 — { laws: [{ name, provisions: [{ label, title, text, delegation }] }], home }
 * @returns { items: [{ no, title, ask, answer: 'Y'|'N'|null, good, ok, auto, found: [{ article, detail, law }], note }], target, kind }
 */
export function selfCheck(draft, refs) {
  const articles = draft.articles.filter((a) => !a.deleted);
  const all = articles.map((a) => a.text).join('\n');
  const abbrs = lawAbbrs(all);
  const kind = /규칙$/.test(draft.title) ? '규칙' : '조례';
  // 우리 기관 단계에 조례로 맡긴 위임 조항 — 다른 단계(시·군·구·교육감) 몫은 뺀다
  const deleg = refs.laws.flatMap((l) => l.provisions.filter((p) => p.delegation?.length && !otherUnit(p.delegation, refs)).map((p) => ({ law: l.name, ...p })));
  const lawTexts = refs.laws.flatMap((l) => l.provisions.map((p) => ({ law: l.name, label: p.label, text: p.text })));
  const res = Object.fromEntries(ITEMS.map((it) => [it.no, { ...it, answer: null, auto: true, found: [], note: '' }]));
  const set = (no, answer, note = '') => Object.assign(res[no], { answer, note });
  const noDeleg = '인용한 상위법에서 조례로 정하라는 위임 조항을 찾지 못했습니다 — 위임조례가 아니면 해당 없음, 위임조례면 근거 법령을 조문에 「」로 인용했는지 확인하세요.';

  // 1. 위임근거 명시 — 목적 조에 위임한 법의 이름과 “위임”
  const purpose = articles.find((a) => /목적/.test(a.title ?? '')) ?? articles[0];
  if (!deleg.length) set('1', null, noDeleg);
  else {
    const lawsNamed = [...new Set(deleg.map((d) => d.law))];
    // 시행령이 맡겼어도 목적 조에 그 법률(또는 시행령)을 적었으면 된다 — 「건축물관리법」 ↔ 「건축물관리법 시행령」
    const base = (n) => n.replace(/\s*시행(?:령|규칙)$/, '');
    const inPurpose = [...String(purpose?.text ?? '').matchAll(/「\s*([^」]+?)\s*」/g)].map((m) => compact(base(m[1])));
    const named = lawsNamed.filter((n) => inPurpose.includes(compact(base(n))));
    // “위임된 사항” 말고 “「법」 제N조에 따라”·“근거하여”처럼 근거 조를 밝힌 꼴도 위임근거 명시로 본다(기존 조례 전체에 돌려 보고, 11. 26.)
    const ok = named.length > 0 && /위임|에\s*따라|에\s*근거/.test(purpose?.text ?? '');
    set('1', ok ? 'Y' : 'N', ok ? `목적 조에 「${named[0]}」의 위임을 밝혔습니다.` : '');
    if (!ok) res['1'].found.push({ article: purpose ? joName(purpose) : '제1조', detail: `목적 조에 ${named.length ? '“위임”이라는 말이' : `「${lawsNamed[0]}」 이름이`} 없습니다 — “이 조례는 「${lawsNamed[0]}」에서 위임된 사항과 그 시행에 필요한 사항을 규정함을 목적으로 한다”처럼 밝히세요.`, law: lawsNamed[0] });
  }

  // 2. 위임형식 준수 — 법령이 “조례로” 정하라는데 규칙(안)
  if (!deleg.length) set('2', null, noDeleg);
  else if (kind === '규칙' && /조례\s*시행규칙$/.test(draft.title)) set('2', null, '조례의 시행규칙입니다 — 상위법이 조례에 맡긴 사항을 조례가 정하고 규칙에는 세부만 맡겼는지 조례와 함께 확인하세요.');
  else if (kind === '규칙') {
    // 이미 있는 규칙을 볼 때 — 인용한 조에 다른 일의 조례 위임이 함께 있을 수 있다(「지방공무원법」 제14조⑤ 실비보상 ↔ 소청심사위원회 운영규칙).
    // 맡긴 사항 낱말이 규칙 제명에 나오는 위임만 본다. 새로 쓰는 규칙(안)도 같은 기준 — 제명과 무관한 위임은 이 규칙의 일이 아니다
    const titleC = compact(draft.title);
    // 낱말 앞 네 글자가 제명에 있으면(“통합지원협의체” ↔ 「… 통합지원에 관한 규칙」) 그 일의 위임
    const related = deleg.filter((d) => d.delegation.some((x) => matterWords(x).some((w) => w.length >= 3 && titleC.includes(compact(w).slice(0, 4)))));
    for (const d of related) res['2'].found.push({ article: null, detail: `상위법(「${d.law}」 ${d.label})이 조례로 정하라고 합니다: “${clip(d.delegation[0])}” — 규칙이 아니라 조례로 정해야 합니다.`, law: d.law });
    if (related.length) set('2', 'N');
    else set('2', null, '인용한 상위법 조에 조례 위임이 있지만 이 규칙의 제명과 다른 일로 보입니다 — 담당자가 확인하세요.');
  } else set('2', 'Y', '상위법이 조례로 정하라고 한 사항을 조례(안)로 정합니다.');

  // 3. 포괄적 재위임 — 위임받은 조의 “…에 필요한 사항은 규칙으로 정한다”
  const REDELEG = /사항은\s*(?:[가-힣ㆍ]+\s*){0,2}?규칙으로\s*정(?:한다|할\s*수\s*있다)/;
  for (const a of articles) {
    for (const s of sentencesOf(a.text)) {
      if (!REDELEG.test(s) || /이\s*조례(?:의)?\s*시행/.test(s)) continue;
      const mine = matterWords(s);
      // 이 조가 그 위임 조항을 인용했거나, 넘긴 사항 낱말이 위임 문장과 절반 이상 겹치면 위임받은 사항을 다시 넘긴 것
      const hit = deleg.find((d) => citedIn(a.text, d.law, abbrs).has(d.label)
        || d.delegation.some((x) => { const w = matterWords(x); return w.length && mine.filter((m) => w.includes(m)).length * 2 >= Math.max(2, w.length); }));
      if (hit) res['3'].found.push({ article: joName(a), detail: `“${clip(s)}” — 상위법(「${hit.law}」 ${hit.label})이 조례로 정하라고 한 사항을 기준 없이 규칙으로 넘긴 것으로 보입니다. 기준·절차의 골자는 조례에 쓰고 세부만 규칙에 맡기세요.`, law: hit.law });
    }
  }
  set('3', res['3'].found.length ? 'Y' : deleg.length ? 'N' : null, deleg.length ? '' : noDeleg);

  // 4. 단순 재기재 — 지역 이름·단체장 명칭을 같은 표시로 바꾸고 상위법 문장과 그대로 같은 문장(후보만)
  // 단체장 명칭은 조사까지 한 표시로 — 법 “시ㆍ도지사는” ↔ 조례 “시장은”
  const HEAD_WORD = /(?:시ㆍ도지사|시장ㆍ군수ㆍ구청장|지방자치단체의\s*장|특별시장|광역시장|특별자치시장|특별자치도지사|도지사|시장|군수|구청장)(?:은|는|이|가)?(?=\s)/g;
  const norm = (s) => compact(s.replace(HEAD_WORD, '@장 ').replace(REGION_NAMES, '@')).replace(/^[①-⑳]/, '');
  const lawNorm = lawTexts.map((x) => ({ ...x, t: norm(x.text) }));
  for (const a of articles) {
    for (const s of sentencesOf(a.text)) {
      const c = norm(s);
      if (c.length < 30) continue;
      const hit = lawNorm.find((x) => x.t.includes(c));
      if (hit) { res['4'].found.push({ article: joName(a), detail: `“${clip(s)}” — 상위법(「${hit.law}」 ${hit.label})과 같은 문장입니다. 상위법을 옮겨 적기만 했으면 “「${hit.law}」 ${hit.label}에 따른 …”으로 인용하거나 빼세요.`, law: hit.law }); break; }
    }
  }
  set('4', null, res['4'].found.length ? '상위법과 같은 문장이 있습니다 — 읽기 편하게 둔 것인지, 옮겨 적기만 한 것인지 담당자가 판단하세요.' : '상위법과 글자 그대로 같은 문장은 찾지 못했습니다 — 뜻만 같게 옮긴 문장은 담당자가 확인하세요.');
  res['4'].auto = false;

  // 5. 위임사항 미기재 — 규칙으로 가를 수 없다
  set('5', null, '위임받은 사항 말고 별개 내용을 정했는지는 규칙으로 가를 수 없습니다 — 담당자가 위임 조항과 맞대어 확인하세요.');
  res['5'].auto = false;

  // 6. 강행규정 → 임의규정: 법령 “…를 둔다·설치하여야 한다·수립하여야 한다” ↔ 조례 “…를 둘 수 있다·설치할 수 있다·수립할 수 있다”
  const MUST = [
    { re: NAMED(`(?:위원회|협의회|심의회|협의체|센터|지원단|기금)`), duty: /^(?:둔다|두며|두어야|설치하여야|설치한다|설치ㆍ운영하여야|설치ㆍ운영한다|구성ㆍ운영하여야|구성ㆍ운영한다)/, may: '(?:둘|두거나|설치할|설치ㆍ운영할|구성ㆍ운영할|구성할|운영할)\\s*수\\s*있' },
    { re: NAMED('계획'), duty: /^(?:수립하여야|수립한다|수립ㆍ시행하여야|수립ㆍ시행한다)/, may: '(?:수립할|수립ㆍ시행할)\\s*수\\s*있' },
  ];
  const mandated = new Map(); // 핵심 이름 → { name, law, label, may, keys }
  for (const x of lawTexts) for (const s of sentencesOf(x.text)) {
    if (!LOCAL.test(s)) continue;
    for (const m of MUST) for (const hit of s.matchAll(m.re)) {
      if (!m.duty.test(s.slice(hit.index + hit[0].length))) continue;
      const core = coreName(hit[1]);
      if (core.length >= 4 && !mandated.has(core)) mandated.set(core, { name: hit[1].trim(), law: x.law, label: x.label, may: m.may, keys: /위원회|협의회|심의회|협의체/.test(core) ? purposeKeys(s) : [] });
    }
  }
  // 이름 없이 “위원회를 설치ㆍ운영할 수 있다”고만 쓴 꼴(서식 6번 위반사례) — 법이 정한 위원회가 하는 일(“처우개선”)과 같은 문장이면 그 위원회
  const MAY_COMMITTEE = /(?:위원회|협의회)(?:를|을)[^.]{0,40}?(?:둘|설치할|설치ㆍ운영할|구성할|구성ㆍ운영할|운영할)수있/;
  for (const a of articles) for (const s of sentencesOf(a.text)) {
    const c = compact(s);
    for (const [core, m] of mandated) {
      // 그 위원회 이름으로 “둘 수 있다”, 또는 못 박은 그 조를 인용한 문장이 다른 이름으로 “둘 수 있다”
      const viaCite = citedIn(s, m.law, abbrs).has(m.label) && new RegExp(m.may).test(c) && !SUB_BODY.test(s);
      const viaPurpose = !viaCite && m.keys.some((k) => c.includes(k)) && MAY_COMMITTEE.test(c) && !SUB_BODY.test(s);
      if (!viaCite && !viaPurpose && !new RegExp(`${esc(core)}(?:\\(이하[^)]*\\))?(?:를|을)[^.]{0,40}?${m.may.replace(/\\s\*/g, '')}`).test(c)) continue;
      res['6'].found.push({ article: joName(a), detail: `“${clip(s)}” — 상위법(「${m.law}」 ${m.label})은 “${m.name}”${eulReul(m.name)} 두거나 세우라고 못 박았는데(강행규정) 조례는 “할 수 있다”(임의규정)로 썼습니다.`, law: m.law });
    }
  }
  set('6', res['6'].found.length ? 'Y' : mandated.size ? 'N' : null, mandated.size ? '' : '상위법에서 지자체에 “둔다·설치하여야 한다·수립하여야 한다”고 못 박은 위원회·센터·계획을 찾지 못했습니다 — 그 밖의 의무(“지원하여야 한다” 등)는 담당자가 확인하세요.');

  // 7. 위원회 — 법령이 정한 위원회 이름 (둔다·둘 수 있다 모두)
  const lawCommittees = new Map(); // 핵심 이름 → { name, law, label }
  for (const x of lawTexts) for (const s of sentencesOf(x.text)) {
    if (!LOCAL.test(s)) continue;
    for (const hit of s.matchAll(NAMED(COMMITTEE))) {
      if (!/^(?:둔다|두며|두어야|둘\s*수|설치|구성)/.test(s.slice(hit.index + hit[0].length))) continue;
      const core = coreName(hit[1]);
      if (core.length >= 4 && !lawCommittees.has(core)) lawCommittees.set(core, { name: hit[1].trim(), law: x.law, label: x.label, keys: purposeKeys(s) });
    }
  }
  // 법이 대신하게 허용한 문장 — “…위원회가 그 기능을 대신할 수 있다”, “…와 통합하여 운영할 수 있다”, “…로 갈음할 수 있다”
  const ALLOW = /(?:기능|역할|업무)[^.]{0,40}?(?:대신|대행|수행)할\s*수\s*있|통합하여\s*(?:설치ㆍ|설치·|설치\s*및\s*)?운영할\s*수\s*있|갈음할\s*수\s*있/;
  // 같은 종류끼리 통합해 둘 수 있게 한 법 — 「지방자치단체 기금관리기본법」 제13조① “심의위원회를 통합하여 설치ㆍ운영할 수 있다”
  //   (기금마다 둘 기금운용심의위원회를 다른 기금운용심의위원회가 대행하는 것은 적법)
  const mergeSameKind = allowSentencesOf(lawTexts, ALLOW).some((s) => /(?:위원회|협의회|협의체)를\s*통합하여/.test(s));
  const allowSentences = allowSentencesOf(lawTexts, ALLOW);
  // 아무 위원회나 — 이름을 정하지 않고 “다른 위원회”·“유사한 목적의 위원회”·“그 밖의 위원회” (예전 꼴 “다른 위원회 … 기능 … 수행”도)
  const allows = allowSentences.some((s) => /다른\s*(?:위원회|심의기구)|유사한[^.]{0,30}?위원회|그\s*밖의\s*위원회|위원회[^.]{0,60}?갈음/.test(s))
    || lawTexts.some((x) => /다른\s*위원회[^.]{0,100}?(?:기능|역할|업무)[^.]{0,60}?(?:수행|대신|대행)|위원회[^.]{0,60}?갈음/.test(x.text));
  // 이름을 정해 허용한 기구(“지역사회보장협의체와 통합하여 운영할 수 있다”) — 그 기구가 대신하면 적법
  const COMMITTEE_WORD = new RegExp(`([가-힣ㆍ]{2,30}${COMMITTEE})`, 'g');
  const allowedCores = allowSentences.flatMap((s) => [...s.matchAll(COMMITTEE_WORD)].map((h) => coreName(h[1])));
  // 7-1. 다른 위원회가 대신 — “…위원회가 그 기능을 대신한다”, “○○위원회(의 심의)로 갈음한다”, “기능은 ○○위원회가 수행한다”
  const REPLACE = /위원회(?:가|에서)\s*(?:그\s*)?(?:기능을\s*)?(?:대신|대행|갈음)|위원회(?:의\s*심의)?로\s*갈음|기능은[^.]{0,60}?위원회가\s*수행/;
  for (const a of articles) {
    const c = compact(a.text);
    // 그 위원회 이름이 든 조, 또는 위원회를 정한 상위법 조를 인용한 조
    const law = [...lawCommittees].find(([core, l]) => c.includes(core) || citedIn(a.text, l.law, abbrs).has(l.label));
    if (!law) continue;
    const s = sentencesOf(a.text).find((x) => REPLACE.test(x));
    if (!s) continue;
    // 대신하는 기구 — 그 문장의 위원회 이름 가운데 법이 정한 위원회가 아닌 마지막 것. 법이 이름을 정해 허용한 기구면 적법
    const lawCore = coreName(law[1].name);
    const sub = [...s.matchAll(COMMITTEE_WORD)].map((h) => coreName(h[1])).filter((n) => n !== lawCore && !lawCore.endsWith(n)).pop() ?? '';
    if (sub && mergeSameKind && sub.endsWith(lawCore.replace(/^.*?(?=[가-힣]{2}(?:심의)?(?:위원회|협의회|협의체)$)/, ''))) continue;
    if (sub && allowedCores.some((k) => k !== lawCore && (k === sub || k.endsWith(sub) || sub.endsWith(k)))) continue;
    if (allows) res['7-1'].note = '상위법에 다른 위원회가 기능을 대신할 수 있다는 규정이 있습니다 — 그 요건(구성 요건 등)을 갖췄는지 확인하세요.';
    else res['7-1'].found.push({ article: joName(a), detail: `“${clip(s)}” — 상위법(「${law[1].law}」 ${law[1].label})이 정한 “${law[1].name}”${eulReul(law[1].name)} 다른 위원회가 대신하게 했는데, 상위법에 대행 근거가 없습니다.`, law: law[1].law });
  }
  set('7-1', res['7-1'].found.length ? 'Y' : lawCommittees.size ? 'N' : null, res['7-1'].note || (lawCommittees.size ? '' : '상위법이 지자체에 두라고 정한 위원회를 찾지 못했습니다 — 위원회가 없으면 해당 없음.'));
  // 7-2. 다른 이름 — 상위법 조를 인용한 조(또는 그 위원회 낱말이 든 조)가 다른 이름의 위원회를 둠
  for (const a of articles) {
    for (const hit of a.text.matchAll(NAMED(COMMITTEE))) {
      if (!/^(?:둔다|두며|두어야|둘\s*수|설치|구성)/.test(a.text.slice(hit.index + hit[0].length))) continue;
      const mine = coreName(hit[1]);
      // 하부 위원회, 띄어 쓴 이름의 뒷부분(“○○기금 운용심의위원회”의 “운용심의위원회”)은 다른 이름이 아니다
      if (mine.length < 4 || SUB_BODY.test(mine) || [...lawCommittees.keys()].some((k) => mine.endsWith(k) || mine === k || k.endsWith(mine))) continue;
      // 이 조가 위원회를 정한 상위법 조를 인용했을 때만 — 조례가 따로 두는 위원회는 이름을 정할 수 있다
      // 인용하지 않았어도 그 위원회가 하는 일(“지역문화의 진흥”)을 맡기는 문장이면 같은 위원회 (서식 7-2번 위반사례 — 문화도시위원회)
      const sent = compact(sentencesOf(a.text).find((x) => x.includes(hit[1].trim())) ?? '');
      const law = [...lawCommittees.values()].find((l) => citedIn(a.text, l.law, abbrs).has(l.label))
        ?? [...lawCommittees.values()].find((l) => l.keys.some((k) => sent.includes(k)));
      if (law) res['7-2'].found.push({ article: joName(a), detail: `“${hit[1].trim()}” — 상위법(「${law.law}」 ${law.label})은 “${law.name}”입니다. 법령이 정한 이름으로 쓰세요.`, law: law.law });
    }
  }
  set('7-2', res['7-2'].found.length ? 'Y' : lawCommittees.size ? 'N' : null, lawCommittees.size ? '' : '상위법이 지자체에 두라고 정한 위원회를 찾지 못했습니다 — 위원회가 없으면 해당 없음.');

  const items = ITEMS.map((it) => ({ ...res[it.no], ok: res[it.no].answer == null ? null : res[it.no].answer === it.good }));
  return { target: `${draft.title}안`, kind, items, delegations: deleg.length };
}
