/**
 * 위임조례 만들기 도우미 — 길라잡이 작성례 틀(「2022년 자치법규 입안 길라잡이」 부록 3 조례 작성례, 473~480쪽)
 *   작성례 머리말에 “반드시 이 작성례에 맞춰서 입안해야 하는 것은 아니”라고 적혀 있어 틀로만 쓴다.
 *   ○ 자리는 담당자가 정할 곳이다 — 조마다 marks(확인할 곳)를 함께 돌려준다.
 *
 * 위원회 설치 조(길라잡이 220~221쪽, 474쪽)
 *   법이 위원회를 “둔다”고 했으면 조례에 설치 조를 두지 않고 구성과 운영만 쓴다.
 *   법이 “둘 수 있다”고 했으면 근거 법령을 밝혀 “○○위원회를 둔다.”로 쓴다(“둘 수 있다”로 쓰지 않는다).
 */
import { eulReul, eunNeun, iGa } from '../ordinance/josa.js';

export const GUIDE = {
  purpose: '길라잡이 87~88쪽, 473쪽(위임조례 목적 조)',
  committee: '길라잡이 474쪽 이하 위원회 작성례, 220~221쪽(설치 조)',
  fund: '길라잡이 479~480쪽 기금 작성례',
  fee: '길라잡이 473쪽 사용료 작성례(산정기준은 별표)',
  blank: '담당자가 써야 할 조(다른 지자체 조문도 작성례 틀도 없음)',
  addenda: '길라잡이 부록 3 부칙 작성례, 286쪽 이하',
};

const mark = (kind, why, where = null) => ({ kind, why, ...(where ? { where } : {}) });
const TO_WRITE = '담당자가 써야 할 곳';

/** 기관장은 처음 나올 때 줄임말을 정한다 — “대전광역시장(이하 “시장”이라 한다)” */
const headOnce = (home, names) => { if (names.head) return home.headTitle; names.head = true; return `${home.head}(이하 “${home.headTitle}”${home.headTitle.endsWith('장') ? '이라' : '라'} 한다)`; };

/** 위원회 줄임 이름 — “처우개선위원회” → 위원회, “○○협의회” → 협의회 */
export const committeeShort = (head) => (/(위원회|협의회|심의회)$/.exec(head)?.[1] ?? '위원회');

/** 작성례 틀이 조례 안에서 이미 정한 줄임말 — 한 조례를 만드는 동안 함께 쓴다(2026. 12. 23.) */
export const newNames = () => ({ head: false, short: new Map() });
/** 가져온 조문이 이미 정한 줄임말(“(이하 “시장”이라 한다)”)을 적어 둔다 */
export const noteNames = (names, text, home) => {
  for (const [, w] of String(text).matchAll(/이하\s*[“"]([^”"]+)[”"]\s*(?:이)?라/g)) { if (w === home.headTitle) names.head = true; else if (![...names.short.values()].includes(w)) names.short.set(`가져온 조문 ${w}`, w); }
};
/** 묶음 이름의 줄임말 — 다른 묶음이 이미 쓴 줄임말이면 온 이름을 그대로 쓴다 */
const shortFor = (names, head, short) => {
  if (names.short.has(head)) return { short: names.short.get(head), defined: true, taken: names.short.get(head) === head };
  const taken = [...names.short.values()].includes(short);
  names.short.set(head, taken ? head : short);
  return { short: taken ? head : short, defined: taken, taken };
};

/**
 * 위원회 묶음 — parts(기능·구성·운영 …)에 든 것만
 * @param setup null(법이 이미 둠 — 설치 조 없음) | { law, at }(법이 둘 수 있다고 함 — 근거를 밝혀 “둔다”) | 'unknown'(법 문구를 못 읽음)
 * @returns [{ title, text, marks, src }]
 */
export function committeeArticles({ head, parts, home, setup, names = newNames() }) {
  let { short, defined, taken } = shortFor(names, head, committeeShort(head));
  const of = taken ? `${head} ` : ''; // 줄임말을 못 쓰는 둘째 위원회는 조 제목에 이름을 붙인다
  const out = [];
  const H = () => { if (defined) return short; defined = true; return `${head}(이하 “${short}”${short.endsWith('회') ? '라' : '이라'} 한다)`; };
  const has = (re) => parts.some((p) => re.test(p));
  if (setup && setup !== 'unknown') out.push({ title: `${head}의 설치`, text: `「${setup.law}」 ${setup.at}에 따라 ${home.head} 소속으로 ${H()}${eulReul(short)} 둔다.`, marks: [], src: `${GUIDE.committee} — 법이 둘 수 있다고 해 근거를 밝혀 “둔다”로 씀` });
  if (setup === 'unknown') out.push({ title: `${head}의 설치`, text: `${home.head} 소속으로 ${H()}${eulReul(short)} 둔다.`, marks: [mark('확인', '법령이 이 위원회를 이미 “둔다”고 정했으면 이 조를 빼세요(길라잡이 220쪽). “둘 수 있다”고 했으면 근거 조항을 적으세요.')], src: GUIDE.committee });
  if (has(/기능|업무|심의|사항/)) out.push({ title: `${head}의 기능`, text: `${H()}${eunNeun(short)} 다음 각 호의 사항을 심의한다.\n1. ○○에 관한 사항\n2. 그 밖에 위원장이 필요하다고 인정하여 회의에 부치는 사항`, marks: [mark(TO_WRITE, '심의할 사항을 적으세요(시행령이 정한 것은 되풀이하지 않음).')], src: GUIDE.committee });
  if (has(/구성|위원/) || !out.length) {
    out.push({ title: `${head}의 구성`, text: `① ${H()}${eunNeun(short)} 위원장 1명을 포함하여 ○명 이내의 위원으로 성별을 고려하여 구성한다.\n② 위원장은 위원 중에서 호선한다.\n③ 위원은 다음 각 호의 사람 중에서 ${home.head}${iGa(home.head)} 위촉하거나 임명한다.\n1. 관계 공무원\n2. ○○에 관한 학식과 경험이 풍부한 사람`, marks: [mark('숫자', '위원 수를 정하세요.', '○명 이내'), mark(TO_WRITE, '위원 자격을 적으세요.')], src: GUIDE.committee });
    out.push({ title: `${of}위원장의 직무`, text: `① 위원장은 ${short}${eulReul(short)} 대표하고, ${short}의 업무를 총괄한다.\n② 위원장이 부득이한 사유로 직무를 수행할 수 없을 때에는 위원장이 미리 지명한 위원이 그 직무를 대행한다.`, marks: [], src: GUIDE.committee });
    out.push({ title: `${of}위원의 임기`, text: '위촉위원의 임기는 ○년으로 하며, 한 차례만 연임할 수 있다.', marks: [mark('임기', '임기를 정하세요.', '○년')], src: GUIDE.committee });
    out.push({ title: `${of}위원의 제척ㆍ기피ㆍ회피`, text: `① 위원은 다음 각 호의 어느 하나에 해당하는 경우에는 그 안건의 심의ㆍ의결에서 제척된다.\n1. 위원 또는 그 배우자나 배우자였던 사람이 해당 안건의 당사자가 되거나 그 안건의 당사자와 공동권리자 또는 공동의무자인 경우\n2. 위원이 해당 안건의 당사자와 친족이거나 친족이었던 경우\n3. 위원이 해당 안건에 대하여 증언, 진술, 자문, 연구, 용역 또는 감정을 한 경우\n② 해당 안건의 당사자는 위원에게 공정한 심의ㆍ의결을 기대하기 어려운 사정이 있는 경우에는 ${short}에 기피 신청을 할 수 있고, ${short}${eunNeun(short)} 의결로 이를 결정한다.\n③ 위원은 제1항 각 호에 따른 제척 사유에 해당하는 경우에는 스스로 해당 안건의 심의ㆍ의결에서 회피하여야 한다.`, marks: [], src: GUIDE.committee });
  }
  if (has(/운영|회의/)) {
    out.push({ title: `${short}의 회의`, text: `① ${short}의 회의는 위원장이 필요하다고 인정하거나 재적위원 3분의 1 이상이 요구할 때 위원장이 소집한다.\n② ${short}의 회의는 재적위원 과반수의 출석으로 개의하고, 출석위원 과반수의 찬성으로 의결한다.`, marks: [], src: GUIDE.committee });
    out.push({ title: `${of}간사`, text: `${short}의 사무를 처리하기 위하여 간사 1명을 두며, 간사는 ${short} 업무를 담당하는 부서의 장이 된다.`, marks: [mark('부서', '담당 부서를 확인하세요.')], src: GUIDE.committee });
    out.push({ title: `${of}수당 등`, text: `${short}의 회의에 출석한 위원에게는 예산의 범위에서 수당과 여비를 지급할 수 있다. 다만, 공무원인 위원이 그 소관 업무와 직접 관련하여 출석하는 경우에는 그러하지 아니하다.`, marks: [], src: GUIDE.committee });
    out.push({ title: `${of}운영세칙`, text: `이 조례에서 정한 사항 외에 ${short}의 운영에 필요한 사항은 ${short}의 의결을 거쳐 위원장이 정한다.`, marks: [], src: GUIDE.committee });
  }
  return out;
}

/**
 * 기금 묶음 — parts에 든 것만(법령이 이미 정한 재원·용도는 되풀이하지 않는다 — 길라잡이 200쪽)
 * @param setup null(법이 이미 둠) | { law, at }(설치할 수 있다)
 */
export function fundArticles({ head, parts, home, setup, names = newNames() }) {
  const out = [];
  let { short, defined } = shortFor(names, head, '기금');
  const H = () => { if (defined) return short; defined = true; return `${home.org} ${head}(이하 “기금”이라 한다)`; };
  const HD = () => headOnce(home, names);
  const has = (re) => parts.some((p) => re.test(p));
  if (setup && setup !== 'unknown') out.push({ title: '기금의 설치', text: `${HD()}${eunNeun(home.headTitle)} 「${setup.law}」 ${setup.at}에 따라 ${H()}${eulReul('기금')} 설치한다.`, marks: [], src: GUIDE.fund });
  if (has(/조성|재원/)) out.push({ title: '기금의 조성', text: `${H()}${eunNeun('기금')} 다음 각 호의 재원으로 조성한다.\n1. ${home.org}의 출연금\n2. 기금의 운용수입금\n3. 그 밖의 수입금`, marks: [mark(TO_WRITE, '법령이 정한 재원과 겹치지 않게 확인하세요.')], src: GUIDE.fund });
  if (has(/용도|사용/)) out.push({ title: '기금의 용도', text: `${H()}${eunNeun('기금')} 다음 각 호의 용도로 사용한다.\n1. ○○\n2. 그 밖에 기금의 설치 목적을 달성하기 위하여 필요한 사업`, marks: [mark(TO_WRITE, '쓸 곳을 적으세요.')], src: GUIDE.fund });
  if (has(/관리|운용|운영/)) out.push({ title: '기금의 관리 및 운용', text: `① ${H()}${eunNeun('기금')} ${HD()}${iGa(home.headTitle)} 관리ㆍ운용한다.\n② ${home.headTitle}${eunNeun(home.headTitle)} 기금의 관리ㆍ운용에 관한 사무를 효율적으로 처리하기 위하여 기금운용관과 기금출납원을 둔다.`, marks: [mark('부서', '기금운용관을 맡을 부서를 확인하세요.')], src: GUIDE.fund });
  if (has(/결산/)) out.push({ title: '기금의 결산', text: `${HD()}${eunNeun(home.headTitle)} 회계연도마다 ${H()}의 결산보고서를 작성하여 결산서와 함께 지방의회에 제출하여야 한다.`, marks: [], src: GUIDE.fund });
  return out;
}

/** 사용료·수수료 — 금액은 별표(빈칸) */
export function feeArticles({ head, home, names = newNames() }) {
  return [{ title: `${head}의 징수`, text: `① ${headOnce(home, names)}${eunNeun(home.headTitle)} ${head}${eulReul(head)} 징수한다.\n② ${head}의 산정기준은 별표와 같다.`, marks: [mark('숫자', '별표에 금액을 정하세요.')], src: GUIDE.fee }];
}

/** 빈 틀 — 조 제목과 세부 담을 것을 호로 늘어놓고 ‘담당자가 써야 할 조’ */
export function blankArticle({ title, parts, ground = null }) {
  const list = parts.length ? parts.map((p, i) => `${i + 1}. ${p}: ○○`) : ['1. ○○', '2. ○○'];
  return { title, text: `${ground ? `${ground}에 따른 ` : ''}${title}에 필요한 사항은 다음 각 호와 같다.\n${list.join('\n')}`, marks: [mark('담당자가 써야 할 조', '다른 지자체 조문도 길라잡이 작성례도 없어 빈 틀만 두었습니다. 직접 쓰세요.')], src: GUIDE.blank, blank: { ground, parts } };
}
