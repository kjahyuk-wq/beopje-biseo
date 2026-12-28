/**
 * 조례 건강검진 — 우리 기관 자치법규 전부를 현행 법령과 맞대어, 깨진 인용과 위임 공백을 찾는다.
 *
 * 판정은 모두 규칙으로 한다(AI 없음). 같은 입력엔 늘 같은 결과, 결과마다 근거(조례 문장·법령 원문)를 붙인다.
 *   법령을 찾을 수 없음   인용한 법령이 현행에 없음 — 폐지됐거나 이름이 틀림
 *   법령 이름이 바뀜      옛 이름으로 인용 — 법제처 법령 연혁(옛 판의 이름)으로 확인한 것만
 *   없는·삭제된 조문     인용한 조·항·호가 현행 법령에 없거나 “삭제”됨
 *   우리 자치법규 없음    「대전광역시 ○○ 조례」를 인용했는데 현행 목록에 없음
 *   위임 공백  인용 중인 법령이 “조례로 정한다”고 한 조를 우리 자치법규 어디도 인용하지 않음
 */
import { finalConsonant } from '../ordinance/josa.js';
import { listOrgOrdinances, getOrdinance, ordinanceVersions, findLaw, findExactLaw, upcomingVersions, pastVersions, loadVersion, findAdminRule, collectiveLaws, lawStatus, typoLaws, similarLaws, similarAdminRules, searchOrdinanceByTitle, nameSimilarity, isMerging } from '../law/api.js';
import { citedLaws, bareNameCandidates, unquotedCites, hasBareCite, withPlainQuotes, looseAliases, inheritedCites, readLocs } from '../impact/citations.js';
import { elisEnabled, listOrgDirectives, getDirective } from '../law/elis.js';
import { delegationSentences } from '../delegation/index.js';
import { getHome } from '../home.js';
import { compact, escRe } from '../bill/text.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planFixes, ministryFixes } from './fix.js';
import { gapKind } from './bucket.js';
import { selfRefCollector } from './selfref.js';
import { termsCollector } from './terms.js';
import { rightsCollector } from './rights.js';
import { ruleOnlyCollector } from './rule-only.js';
import { storedFeeFindings } from './byeolpyo-fees.js';
import { storedIndex, annexArticles, annexCitations, annexFineItems, storedBlocksOf, lawCapFinder, annexLevel } from './byeolpyo-scan.js';
import { refineMinistries, ministryRefsOf, loadMinistries } from './ministries.js';
import { buildOrgDict, orgRefsOf } from './orgnames.js';
import { fineLawItems } from './fines.js';
import { fineDecreeItems } from './fines-decree.js';
import { loadAnnexTables } from '../ordinance/annex.js';
import { kstToday } from '../config.js';
import { pickSplitLaw } from './split-pick.js';
import { parentCandidates, sameDuty } from './same-duty.js';
import { applyCommonGaps, applyProvisoGaps } from './common-gaps.js';
import { mandatoryMissing, mandatoryRef, mandatoryAsk, parseJo, joOf } from './mandatory-gaps.js';

// 보고서도 이 순서로 보여 준다 — 확실한 것(법제처가 확인해 준 이름 변경·삭제)부터
export const ISSUE = {
  renamed: { level: 'high', title: '법령 이름이 바뀜', fix: '인용한 법령명을 현행 이름으로 고칩니다(문구만 바꾸는 정비 — 입법예고 생략 가능성 검토).' },
  deletedArticle: { level: 'high', title: '삭제된 조문을 인용', fix: '그 내용이 어느 조로 옮겨졌는지 법령 연혁에서 찾아 인용 조문을 고칩니다.' },
  deletedPart: { level: 'high', title: '삭제된 항·호를 인용', fix: '그 항·호의 내용이 어디로 옮겨졌는지(다른 법령으로 옮겨 갔는지) 확인해 인용을 고칩니다.' },
  missingArticle: { level: 'high', title: '없는 조문을 인용', fix: '조 번호가 바뀌었는지 법령 연혁에서 확인해 인용 조문을 고칩니다.' },
  notFound: { level: 'high', title: '법령을 찾을 수 없음', fix: '폐지됐거나 이름을 잘못 적었는지 확인하고, 대체 법령으로 인용을 고칩니다.' },
  localMissing: { level: 'high', title: '없는 자치법규를 인용', fix: '폐지·제명 변경된 우리 조례·규칙인지 확인해 인용을 고칩니다.' },
  missingPart: { level: 'medium', title: '없는 항·호를 인용', fix: '항·호 번호가 바뀌었는지 확인해 인용 위치를 고칩니다.' },
  changedPart: { level: 'medium', title: '인용한 항·호의 내용이 바뀌었을 수 있음', fix: '항·호 번호는 현행에 있지만, 인용 뒤에 적은 이름이 지금 그 항·호에 없습니다. 항이 끼워져 번호가 밀렸거나 제도 이름이 바뀌었는지 법령 연혁에서 확인해 인용 위치·이름을 고칩니다.' },
  // 조만 인용해 조례로 정하는 근거로 들었는데 지금 그 조가 조례를 말하지 않고 제목도 맞지 않는 곳 — 전부개정 등으로 조 번호가 바뀌었을 수 있다(정답지 b-11)
  changedArticle: { level: 'medium', title: '조례 근거로 든 조의 내용이 바뀌었을 수 있음', fix: '조례로 정하는 근거로 든 조는 현행에 있지만, 지금 그 조는 조례를 말하지 않고 제목도 인용 문장과 맞지 않습니다. 법이 전부개정되며 조 번호가 바뀌었는지 법령 연혁에서 확인해 근거 조를 고칩니다.' },
  upcomingLaw: { level: 'medium', title: '같은 이름의 법이 새로 제정됨', fix: '인용한 이름의 현행 법령은 없고, 같은 이름의 법이 새로 제정되어 시행을 기다립니다. 옛 법(한시법 등)을 뜻한 인용이면 시행 전에 “법률 제○호”를 밝혀 적고, 새 법을 뜻하면 시행 뒤 조 번호·내용이 맞는지 확인합니다.' },
  pastLaw: { level: 'medium', title: '옛 법을 과거 사실로 인용', fix: '효력이 없어진 법을 법률 번호나 “○○년 이전”처럼 과거 사실로 인용했습니다. 뜻은 통해 급하지 않지만, 정비할 때 “종전의 「…」(법률 제○호로 폐지되기 전의 것을 말한다)”처럼 분명히 적었는지 확인합니다.' },
  adminNotFound: { level: 'medium', title: '고시·지침 등을 찾을 수 없음', fix: '법제처 행정규칙에서 이 이름을 찾지 못했습니다. 이름을 잘못 적었거나(닮은 이름을 함께 보여 줍니다), 폐지됐거나, 책자·공문으로만 내는 지침(법제처 미등록)일 수 있습니다 — 소관 부처에 확인합니다.' },
  bracket: { level: 'medium', title: '낫표 닫힘 누락', fix: '「법령명 뒤에 닫는 낫표(」)가 빠졌습니다. 「법령명」 제○조처럼 고칩니다(문구만 고치는 정비).' },
  soleHang: { level: 'low', title: '항이 하나뿐인 조를 “제1항”으로 인용', fix: '그 조는 항으로 나뉘어 있지 않아 “제1항”이 없습니다. 뜻은 통하므로 급하지 않지만, 다음에 고칠 때 “제1항”을 빼고 조만 적습니다(문구만 고치는 정비).' },
  joHo: { level: 'low', title: '조·호 표기 오류(“제N조의M호”)', fix: '“제2조의4호”는 가지조(제2조의4)가 아니라 제2조의 제4호를 뜻하는 잘못된 표기입니다. “제2조제4호”로 고칩니다. 그 호는 없고 가지조가 있으면(“제44조의2호” — 다함께돌봄센터) 끝의 “호”만 빼 “제44조의2”로 고칩니다(문구만 고치는 정비).' },
  abbrev: { level: 'medium', title: '법령 약칭으로 인용', fix: '낫표(「」) 안에는 정식 제명을 씁니다. 약칭을 정식 제명으로 고치거나, 처음 인용할 때 “(이하 “○○법”이라 한다)”로 약칭을 정합니다.' },
  // 법령 이름에서 글자가 빠졌거나(「국가기술자격」 — “법” 빠짐) 조사가 낫표 안에 든 것(「주민등록법에」) — 붙이거나 떼면 현행 법령과 꼭 맞을 때만
  nameTypo: { level: 'medium', title: '법령 이름을 잘못 적음', fix: '낫표 안 이름에서 “법”이 빠졌거나 조사가 낫표 안에 들어갔습니다. 함께 보인 현행 법령이 맞는지 확인하고 이름을 바로 적습니다(문구만 고치는 정비).' },
  // ── 아래 넷은 참고(2026. 11. 정확도 측정에서 “확인할 곳”의 절반이 고칠 것이 아니어서 내린 것)
  // 이 자치법규가 스스로 정한 약칭을 낫표에 넣은 것 — 가리키는 법령은 분명하다
  selfAbbrev: { level: 'low', title: '정해 둔 약칭을 낫표 안에 씀', fix: '이 자치법규가 “(이하 “○○”이라 한다)”로 정한 약칭을 낫표(「」) 안에 썼습니다. 정의한 약칭은 낫표 없이 쓰거나, 낫표 안에는 정식 제명을 씁니다(문구만 고치는 정비).' },
  // 법제처에 올리지 않는 지침·편람·기관 내부 규정 — 찾지 못한 것이 정상이다
  guide: { level: 'low', title: '법제처에 없는 지침·내부 규정', fix: '부처·기관이 책자나 공문으로 내는 지침, 공공기관·다른 지자체의 내부 규정은 법제처 자료에 없어 현행 여부를 확인하지 못했습니다. 틀린 인용이라는 뜻이 아닙니다 — 그 지침이 지금도 같은 이름으로 나오는지만 소관 기관에서 확인합니다.' },
  // 인용 뒤에 적은 이름이 그 항·호에도 같은 조의 다른 항·호에도 없음 — 조례가 붙인 부름말일 수 있다
  namedPart: { level: 'low', title: '인용 뒤에 적은 이름이 그 항·호에 없음', fix: '인용한 항·호는 현행에 있고, 그 뒤에 적은 이름이 그 항·호에(같은 조의 다른 항·호에도) 글자 그대로는 없습니다. 조례가 붙인 부름말이거나 같은 뜻을 다른 말로 적은 것이면 그대로 두어도 됩니다. 법령이 쓰던 제도 이름이 바뀐 것이면 지금 이름으로 고칩니다.' },
  // 인용 뒤에 적은 이름이 지금은 없지만 그 법령의 지난 판에는 그 조에 있던 것 — 법령이 제도 이름·자리를 바꿨다 (namedPart 가운데 연혁으로 확인된 것)
  renamedPart: { level: 'high', title: '인용한 제도의 이름·자리가 법령에서 바뀜', fix: '인용 뒤에 적은 이름은 그 법령의 지난 판에 있던 제도 이름입니다. 법령이 고쳐지며 그 제도의 이름이나 항·호 번호가 바뀌었으니, 인용 조항 번호와 제도 이름을 지금 법령에 맞게 고칩니다.' },
  // 현행에 없는 항·호인데 그 법령의 지난 판에서 그 자리 글이 지금 다른 번호에 있는 것 — 법령이 조·항을 끼워 넣어 번호가 밀렸다 (missingPart 가운데 연혁으로 확인된 것)
  movedPart: { level: 'high', title: '인용한 조항 번호가 법령 개정으로 바뀜', fix: '인용한 자리의 글은 그 법령의 지난 판에 있던 것이고, 지금은 다른 번호에 있습니다. 법령이 고쳐지며 조·항 번호가 밀렸으니 인용 조항 번호를 지금 법령에 맞게 고칩니다.' },
  // 현행에는 없지만 공포되어 시행을 기다리는 판에는 있는 조·항·호
  upcomingPart: { level: 'low', title: '시행 예정인 조·항·호를 인용', fix: '인용한 조·항·호가 현행 법령에는 없지만, 이미 공포되어 시행을 기다리는 판에는 있습니다. 그 법령이 시행되면 맞는 인용이라 고칠 것은 없습니다 — 시행일 전까지는 근거가 비어 있다는 점만 알아 둡니다.' },
  // 지금은 맞는 인용이지만, 공포되어 시행을 기다리는 판에서 삭제되거나 번호가 바뀌는 조·항·호(2026. 12. 23.)
  soonGone: { level: 'low', title: '곧 바뀔 조·항·호를 인용', fix: '지금은 맞는 인용입니다. 다만 이미 공포된 개정이 시행되면 그 조·항·호가 삭제되거나 번호가 바뀝니다. 시행일에 맞춰 조례를 고칠 준비를 합니다.' },
  gap: { level: 'low', title: '위임 공백', fix: '상위법이 조례로 정하라고 한 사항입니다. 다른 이름의 조례에 이미 있는지 확인하고, 없으면 정비를 검토합니다.' },
};

// 같은 카드 종류에서 상황에 맞춘 고칠 방법
const BARE_ALIAS_TAIL = /^(?:법|영|조례)\s*시행(?:령|규칙)$/; // 「법 시행령」「법 시행규칙」
/** 자치법규가 정한 약칭을 낫표에 넣은 것의 종류 — 「법 시행령」처럼 뜻 없는 약칭에 꼬리를 붙인 것만 확인할 곳(abbrev), 나머지는 참고(selfAbbrev) */
export const selfAliasType = (selfAlias) => (BARE_ALIAS_TAIL.test(String(selfAlias).trim()) ? 'abbrev' : 'selfAbbrev');
const MISPLACED_FIX = '낫표 안에 약칭 괄호까지 넣었습니다. 「법령명」(이하 “○○”이라 한다)처럼 법령명 바로 뒤에서 낫표를 닫습니다(문구만 고치는 정비).';

// 낱말마다 만드는 정규식은 한 번만 만들어 다시 쓴다 (대전 한 번에 같은 식을 수만 번 만들던 것)
const RE = new Map();
const re = (src) => { let r = RE.get(src); if (!r) { if (RE.size > 20000) RE.clear(); RE.set(src, (r = new RegExp(src))); } return r; };

// 자치법규 이름 맞대기: 띄어쓰기·가운뎃점(ㆍ·) 차이는 같은 이름으로
// 마침표·‧로 가운뎃점을 대신 적은 제명도 같게(「대전광역시 동구 오수.분뇨 관리에 관한 조례」 — 24차 C16)
const nameKey = (n) => compact(n).replace(/[ㆍ·•․.‧]/g, '');
/** 의회 자치법규인지 — 기관 이름 바로 뒤의 “의회”(「공주시의회 …」). “노사민정협의회 조례”는 아니다 */
export const isCouncilName = (n) => /^[가-힣]+?(?:특별시|광역시|특별자치시|특별자치도|도|시|군|구)의회/.test(compact(n));
// 「」 안이 법령·규범 이름일 때만 검사한다 — 「경계」 「좋은 일터」처럼 강조로 쓴 낱말은 빼고, 조약·협약·규약은 판단하지 않는다
const LEGAL_NAME = /(법|법률|령|규칙|규정|조례|기준|지침|고시|훈령|예규|요령|분류|분류표)$/;
// 「사용방법」·「유동성배열법」처럼 강조로 쓴 낱말일 수 있는 끝말, 이름 없이 「특별법」만.
// 끝말만으로는 진짜 법령(「지방세징수법」「농어촌정비법」「결핵예방법」「우편법」「지하수법」)과 가를 수 없다 — 검진은 이런 이름을
// 현행 법령에서 찾아보고, 있으면 법령으로 검사하고 없으면 강조로 쓴 낱말로 보아 넘긴다
// (2026. 11. 정확도 측정: 이 끝말의 법령이 통째로 검사에서 빠져 「지방세징수법」 제30조(삭제) 인용을 놓쳤다)
const NOT_LAW = /(방법|기법|용법|수법|해법|편법|요법|어법|문법|비법|화법|배열법|^특별법)$/;
const TREATY = /(협약|조약|협정|규약|의정서)$/;
// (“…요령”은 예규·지침이지 대통령령이 아니다 — 강릉 건축 조례 「무허가 축사 개선 세부실시 요령」을 법령으로 보고 고칠 곳에 올리던 것)
export const isStatute = (n) => /(법|법률|(?<!요)령|시행규칙)$/.test(n);
/**
 * 자치법규 이름인지 (display: 조례에 적힌 표기, 띄어쓰기 있음)
 *   “○○ 조례”, “○○ 조례 시행규칙” — 늘 자치법규
 *   “○○ 규칙” — 지자체 이름으로 시작할 때만 (“건축물의 설비기준 등에 관한 규칙”은 부령)
 */
const SIGUNGU_HEAD = /^[가-힣]+(?:특별시|광역시|특별자치시|특별자치도|통합특별시|도|시|군|구)(?:\s|$)/;
// 시·도 이름(옛 이름 포함) — 띄어 쓰지 않은 「광주광역시동구재무회계규칙」도 자치법규로 알아보게
const SIDO_HEAD = /^(?:서울특별시|부산광역시|대구광역시|인천광역시|광주광역시|대전광역시|울산광역시|세종특별자치시|경기도|강원도|강원특별자치도|충청북도|충청남도|전라북도|전북특별자치도|전라남도|경상북도|경상남도|제주도|제주특별자치도)/;
export const isLocalName = (display) => {
  const n = compact(display);
  if (/조례$|조례시행규칙$/.test(n)) return true;
  if (!/규칙$/.test(n) || /시행규칙$/.test(n)) return false;
  return (SIGUNGU_HEAD.test(display.trim()) && !/^도시\s/.test(display.trim())) || SIDO_HEAD.test(n);
};
/**
 * 우리 기관 이름으로 시작하는 자치법규·훈령인지 (name: 띄어쓰기 지운 이름, prefixes: 띄어쓰기 지운 우리 기관 이름들)
 * 지자체 이름으로 시작해도 “…법·…법률·…시행령”으로 끝나면 국가 법령이다 — 「강원특별자치도 설치 및 … 특별법」을
 * 강원 자기 훈령으로 읽어 조문·위임 검사에서 통째로 빼지 않게. 교육감 소속(교육청 자료)은 우리 목록에 없어 뺀다
 */
export const ownName = (name, prefixes) => prefixes.some((p) => name.startsWith(p)) && !/교육감|교육청/.test(name)
  && !(/(?:법|법률|시행령)$/.test(name) && !NOT_LAW.test(name));
/**
 * 우리 자치법규를 기관 이름 머리를 줄이거나 빼고 적은 이름 — 그 머리를 채웠을 때 우리 목록의 제명과 꼭 맞는 것이 하나일 때만. 없으면 null
 * (법령ㆍ행정규칙에서 못 찾은 이름에만 쓴다. 전국 결과에서 의회 회의 규칙 등이 ‘고시ㆍ지침을 찾을 수 없음’으로 나오던 것, 2026. 12. 22.)
 */
export function ownByShortName(name, ownNames, orgs = []) {
  if (!/(?:조례|규칙|규정)$/.test(compact(name))) return null;
  const heads = new Set(['']);
  for (const o of orgs.filter(Boolean)) { const w = String(o).trim().split(/\s+/); for (let i = 1; i <= w.length; i++) heads.add(w.slice(0, i).join('')); }
  const hits = new Set([...heads].map((h) => ownNames.get(nameKey(h + compact(name)))).filter(Boolean));
  return hits.size === 1 ? [...hits][0] : null;
}
const hoKey = (l) => `${l.ho}${l.hoSub ? '의' + l.hoSub : ''}`;
// 셈 단위 “곳”: 한 자치법규의 한 조가 한 법령을 잘못 인용한 것 (범위 인용 “제1호부터 제9호까지”도 한 곳)
export const placeKey = (x) => [x.type, x.ordinance.mst, x.law, x.article.label].join('|');
/**
 * 약칭으로만 인용한 자리인지 가리는 함수를 만든다 — cites: [{ ord: { mst }, c: 인용(citedLaws) }]
 * 그 조에 그 법령(시행령·시행규칙은 본법과 한 묶음) 이름 글자가 있으면 약칭으로만 인용한 것이 아니다
 */
export function aliasOnlyFinder(cites) {
  const fam = (n) => compact(n).replace(/시행(?:령|규칙)$/, '');
  const at = (x) => [x.ord.mst, x.c.article.label, fam(x.c.name)].join('|');
  const named = new Set(cites.filter((x) => !/^약칭/.test(x.c.via)).map(at));
  return (x) => /^약칭/.test(x.c.via) && !named.has(at(x));
}
/**
 * 낫표 안 이름을 법령으로 검사할지 — 'yes' 법령·규범 이름, 'soft' 강조로 쓴 낱말일 수도 있어 찾아봐야 아는 이름, 'no' 검사하지 않음
 * (n: 띄어쓰기 지운 이름) — 「지방세징수법」「농어촌정비법」「결핵예방법」「우편법」「지하수법」은 'soft'(현행 법령에서 찾아지면 검사), 「사용방법」도 'soft'(못 찾아 넘김)
 */
export const lawNameKind = (n) => (!LEGAL_NAME.test(n) || TREATY.test(n) || /^특별법$/.test(n) ? 'no' : NOT_LAW.test(n) ? 'soft' : 'yes');
/**
 * 자치법규 이름인지를 그 이름을 적은 표기 전부로 가린다 — 한 곳이 「함양군재무회계 규칙」처럼 기관 이름 뒤를 붙여 써도
 * 다른 곳의 바른 표기(「함양군 재무회계 규칙」)나 우리 기관 이름으로 시작하는 “…규칙”이면 자치법규다 (own: ownName 결과)
 */
export const localByAny = (displays, name, own) => [...displays].some(isLocalName) || (own && /규칙$/.test(name) && !/시행규칙$/.test(name));
/** 저장본에서는 시행 예정인데 시행일이 이미 온 새 법 — { begun, why }, 아직이면 null */
export const begunLaw = (effective, today = kstToday()) => (effective && effective <= today
  ? { begun: true, why: `법제처 자료를 받은 날에는 시행 전이었으나 시행일(${dotDate(effective)})이 되었습니다. 지금은 이 이름이 새 법을 가리키니, 새 법을 뜻한 인용인지와 조 번호를 원문에서 확인하세요.` } : null);
/**
 * 아직 시행 전인 자치법규 판이, 그 판이 시행되는 날까지는 시행되는 새 법을 인용했는지 — 그러면 맞는 인용이라 “같은 이름의 법이 새로 제정됨”으로 내지 않는다
 * (ordEffective: 자치법규 판의 시행일, lawEffective: 새 법의 시행일, 'YYYY-MM-DD')
 */
export const futureOrdinanceOk = (ordEffective, lawEffective, today = kstToday()) => !!ordEffective && !!lawEffective && ordEffective > today && ordEffective >= lawEffective;

/**
 * 부칙의 조별 시행일 — “다만, 제4조 및 제5조제2항은 「○○법」의 시행일인 2027년 1월 1일부터 시행한다”, “제8조의 규정은 2026년 12월 17일부터 시행한다”
 * 다른 자치법규를 고친 부칙(머리에 “(○○ 조례)”가 붙은 것)은 뺀다.
 * @returns [{ parts: [{ jo, joSub, hang }], date: 'YYYY-MM-DD' | null, laws: [띄어쓰기 지운 낫표 이름] }]
 *   date가 없으면 “「○○법」 시행일부터 시행한다”처럼 법 시행일에 맞춘 것
 */
export function addendaStarts(addenda) {
  const out = [];
  for (const seg of addenda ?? []) {
    if (/^부\s*칙\s*(?:<[^<>]{0,60}>\s*)?\([^()]{2,80}(?:조례|규칙)\)/.test(seg)) continue;
    // 부칙 자체의 조 머리 “제1조(시행일)”는 자치법규 조가 아니다
    for (const sent of String(seg).replace(/제\s*\d+\s*조(?:\s*의\s*\d+)?\s*\([^()]{0,20}(?:시행일|유효기간|경과조치|적용례|폐지|개정)[^()]{0,10}\)/g, ' ').split(/(?<=다\.)/)) {
      if (!/시행한다/.test(sent)) continue;
      // “…부터” 끝마다 한 덩이 — “제3조는 2027년 1월 1일부터, 제5조는 2027년 7월 1일부터 시행한다”
      const END = /(?:(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일|(\d{4})\s*\.\s*(\d{1,2})\s*\.\s*(\d{1,2})\s*\.?|시행일)\s*부터/g;
      let from = 0;
      for (const m of sent.matchAll(END)) {
        const chunk = sent.slice(from, m.index + m[0].length);
        from = m.index + m[0].length;
        const laws = [...chunk.matchAll(/「([^「」]{2,100})」/g)].map((q) => compact(q[1]));
        // 낫표 법령 뒤의 조 번호(「○○법」 제6조)는 그 법의 조라 뺀다
        const own = chunk.replace(/「[^「」]*」\s*(?:제\s*\d+\s*조(?:\s*의\s*\d+)?(?:\s*제\s*\d+\s*항)?)?/g, ' ');
        const parts = [];
        for (const p of own.matchAll(/제\s*(\d+)\s*조(?:\s*의\s*(\d+))?(?:\s*제\s*(\d+)\s*항)?(?:\s*부터\s*제\s*(\d+)\s*조\s*까지)?/g)) {
          const to = p[4] ? Math.min(+p[4], +p[1] + 50) : +p[1];
          for (let jo = +p[1]; jo <= to; jo++) parts.push({ jo, joSub: jo === +p[1] ? +(p[2] || 0) : 0, hang: jo === +p[1] && !p[4] ? +(p[3] || 0) : 0 });
        }
        if (!parts.length) continue; // “이 조례는 공포한 날부터 시행한다” — 조별 시행일이 아니다
        const date = m[1] ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : m[4] ? `${m[4]}-${m[5].padStart(2, '0')}-${m[6].padStart(2, '0')}` : null;
        out.push({ parts, date, laws });
      }
    }
  }
  return out;
}

const CIRCLED = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';
const dotDate = (d) => (d ? d.split('-').map(Number).join('. ') + '.' : '');
/**
 * 시행 예정인 새 법을 인용한 조가 부칙에서 그 법 시행일(또는 그 뒤)부터 시행하도록 맞춰 두었는지 — 그러면 문제가 아니라 참고로 내린다.
 *   'article'  인용한 조(항)가 부칙의 조별 시행일에 들어 있고, 그날이 새 법 시행일과 같거나 그 뒤
 *   'purpose'  목적 조가 새 법을 근거로 적었고, 부칙이 그 법 이름과 시행일을 밝혀 다른 조의 시행일을 맞춤(새 법을 알고 쓴 인용)
 *   null       맞춘 흔적 없음 — 그대로 확인 필요
 * (전남광주 과학기술진흥 조례 제4조·제5조②: 부칙 단서로 2027. 1. 1. 시행 / 영농형 태양광 조례 제8조: 2026. 12. 17. 시행)
 */
export function startsAligned({ addenda, article, context, law, lawEffective }) {
  if (!lawEffective) return null;
  const starts = addendaStarts(addenda);
  const label = String(article?.label ?? '').match(/^제(\d+)조(?:의(\d+))?/);
  const lawKey = compact(law ?? '');
  const onTime = (s) => (s.date ? s.date >= lawEffective : s.laws.includes(lawKey));
  if (label) {
    const jo = +label[1], joSub = +(label[2] || 0);
    // 항까지 적은 단서(“제5조제2항은”)는 인용 문장이 그 항일 때만 — 문장 머리의 ①②로 가린다
    const hang = CIRCLED.indexOf(String(context ?? '').trim()[0]) + 1;
    if (starts.some((s) => onTime(s) && s.parts.some((p) => p.jo === jo && p.joSub === joSub && (!p.hang || p.hang === hang)))) return 'article';
  }
  const purpose = article?.label === '제1조' || /^목적$/.test(article?.title ?? '');
  if (purpose && starts.some((s) => s.laws.includes(lawKey) && onTime(s))) return 'purpose';
  return null;
}
export const ALIGNED_WHY = {
  article: (d) => `부칙에서 이 조의 시행일을 새 법 시행일(${dotDate(d)})에 맞춤 — 새 법이 시행될 때 함께 시행되는 조라 지금 고칠 것은 없습니다.`,
  purpose: (d) => `목적 조가 새 법을 근거로 적었고, 부칙이 그 법의 시행일(${dotDate(d)})에 맞춰 다른 조의 시행일을 정해 두었습니다 — 새 법을 알고 쓴 인용으로 보입니다.`,
};
/** 낫표 안에 넣은 말이 법령 이름이 아니라 묶어 부르는 말인지 — 「지방재정법령」, 「영유아보육 관계법령」, 「환경부령」, 「대통령령」 (전국 결과에서 90여 곳, 2026. 12. 22.) */
export const groupWord = (name) => /법령$|(?:관계|관련)법$|^(?:대통령령|총리령|[가-힣]{2,12}부령)$/.test(compact(name));
export const GROUP_WHY = (name) => `“${name}”${finalConsonant(name) ? '은' : '는'} 법령 하나의 이름이 아니라 묶어 부르는 말이어서 법제처에 그 이름의 법령이 없습니다 — 낫표를 빼거나, 실제로 따르는 법률ㆍ시행령ㆍ시행규칙의 이름을 적으세요.`;
/** “같은 영”·“같은 법 시행령”이 가리킨 법령을 확실히 정하지 못했을 때 붙이는 말 */
export const SAME_REF_WHY = (word) => `“${word}”은(는) 앞에 나온 법령을 가리키는 말로 보입니다. 가리키는 법령을 확실히 정하지 못해 ‘고쳐야 함’ 대신 확인할 곳으로 두었습니다 — 원문에서 앞에 나온 법령이 맞는지 보세요.`;
/**
 * 약칭으로만 인용한 조의 이름 문제(aliasOnly 표시)를 이름이 실제로 적힌 조의 이슈 아래로 묶는다 — issues를 그 자리에서 고친다.
 *   제2조 「데이터기반행정 활성화에 관한 법률」(이하 “법”이라 한다) … 제6조 “법 제8조”, 제16조 “법 제14조”
 *   → 고칠 곳은 제2조 하나. 제6조·제16조는 그 이슈의 aliasUses [{ article, alias, locs, locTitles }]로 (곳 수에 넣지 않는다)
 * 묶을 곳(같은 자치법규·같은 종류·같은 법령 묶음의 이름이 적힌 조)이 없으면 그대로 한 곳으로 남긴다(개정문 조에서만 약칭을 정한 경우 등).
 * 묶인 조가 인용한 조 번호(locs·locTitles)는 이름이 적힌 조의 것에 합친다 — 전부개정된 법이면 약칭으로 인용한 조 번호도 맞춰 봐야 해서
 * 정비안의 “조 번호 확인” 판단(fix.js)이 묶기 전과 같게.
 * (2026. 11. 정확도 측정: 고쳐야 할 곳 표본 200곳 중 14곳이 이름 글자가 없는 조였다)
 */
export function mergeAliasUses(issues) {
  const fam = (n) => compact(n).replace(/시행(?:령|규칙)$/, '');
  const keyOf = (x) => [x.type, x.ordinance.mst, fam(x.law)].join('|');
  const anchors = new Map();
  for (const x of issues) if (!x.aliasOnly && !anchors.has(keyOf(x))) anchors.set(keyOf(x), x);
  for (let i = issues.length - 1; i >= 0; i--) {
    const x = issues[i];
    if (!x.aliasOnly) continue;
    const a = anchors.get(keyOf(x));
    if (!a) { delete x.aliasOnly; continue; }
    issues.splice(i, 1);
    a.aliasUses ??= [];
    const u = a.aliasUses.find((y) => y.article.label === x.article.label);
    if (u) { u.locs = [...new Set([...(x.locs ?? []), ...u.locs])]; u.locTitles = [...new Set([...(x.locTitles ?? []), ...u.locTitles])]; } // 뒤에서부터 도므로 앞에 붙인다
    else a.aliasUses.unshift({ article: x.article, alias: x.aliasOnly, locs: x.locs ?? [], locTitles: x.locTitles ?? [], context: x.context });
    if (x.locs?.length) { a.locs = [...new Set([...(a.locs ?? []), ...x.locs])]; a.locTitles = [...new Set([...(a.locTitles ?? []), ...(x.locTitles ?? [])])]; }
    if (x.annex) a.annex = true;
  }
  return issues;
}
// 호의 가지번호는 “제1호의2”(“제1의2호”가 아니다 — 24차 C19), 목은 “가목”
export const locText = (l) => `제${l.jo}조${l.joSub ? '의' + l.joSub : ''}${l.hang ? `제${l.hang}항` : ''}${l.ho ? `제${l.ho}호${l.hoSub ? '의' + l.hoSub : ''}` : ''}${l.ho && l.mok ? `${'가나다라마바사아자차카타파하'[l.mok - 1] ?? ''}목` : ''}`;

/**
 * 현행에 없는 법령을 인용한 문장이 어떤 경우인지 — status: lawStatus() 결과
 *   upcomingLaw  같은 이름의 법이 시행 예정인데 법률 번호 없이 이름만 적음 (시행되면 새 법을 가리키게 된다)
 *   pastLaw      법률 번호를 적었거나(“법률 제3533호 「…」”) 지난 판이 있는 법을 과거 사실로 적음(“2012년 12월 31일 이전”, “종전의”, “폐지되기 전”)
 *   notFound     그 밖 — 지금도 그 법을 따르라는 인용, 오기
 */
export function goneLawKind(context, display, status) {
  const t = String(context ?? ''), at = t.indexOf(display);
  // “법률 제6252호 「토지구획정리사업법」 폐지법률 부칙 제3조” — 폐지한 법률을 바로 가리킨 것이라 연혁을 조회하지 못해도 틀린 이름이 아니다
  if (at >= 0 && !status?.upcoming && /법률\s*제\s*\d+\s*호\s*「?\s*$/.test(t.slice(0, at)) && /^\s*」\s*폐지\s*법률/.test(t.slice(at + display.length))) return 'pastLaw';
  if (!status || (!status.past.length && !status.upcoming)) return 'notFound';
  const near = at < 0 ? t : t.slice(Math.max(0, at - 30), at + display.length + 40);
  const numbered = /법률\s*제\s*\d+\s*호/.test(near);
  if (status.upcoming) return numbered ? 'pastLaw' : 'upcomingLaw';
  // “「토지구획정리사업법」 폐지 법률에 따라”처럼 폐지 사실을 적은 것도 과거 사실(서울 표본 N46, 2026. 12. 1.)
  const pastFact = numbered || /종전의|폐지되기\s*전|폐지된|구\s*「|」\s*폐지|폐지\s*법률/.test(near)
    // 날짜는 오늘보다 앞일 때만 과거 사실 (“2026년 12월 31일 전에 마쳐야 한다”는 앞으로의 기한)
    || [...t.matchAll(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일[^.]{0,80}?(?:이전|당시|전에)/g)]
      .some((m) => `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` < kstToday());
  return pastFact ? 'pastLaw' : 'notFound';
}

/**
 * 옛 법을 판(법률 번호)까지 밝혀 적었거나 “폐지 법률”이라고 적은 인용인지 — 이런 인용은 이미 옛 법을 분명히 가리켜 고칠 것이 없다(참고로 낮춤, 지우지 않음)
 *   “「특정건축물정리에 관한 특별조치법」(법률 제12649호 …)”, “법률 제6252호 「토지구획정리사업법」 폐지법률 부칙 제3조에 따라”
 * 근거: 법제처 「법령 입안ㆍ심사 기준」이 폐지 법령을 “구 「국가연구개발사업의 관리 등에 관한 규정」(2020. 12. 29. 대통령령 제31297호로 폐지되기 전의 것을 말함)”처럼
 *   판을 밝혀 적는다(입안심사기준.md 10736줄, 각주 444). 판을 밝혀 적은 꼴이면 확인할 곳에 둘 까닭이 없다 (2026. 12. 16. 정확도 재측정 M254·M255 틀림)
 */
export function pastLawDated(context, display) {
  const t = String(context ?? ''), at = t.indexOf(display);
  const near = at < 0 ? t : t.slice(Math.max(0, at - 30), at + String(display ?? '').length + 40);
  return /법률\s*제\s*\d+\s*호|폐지\s*법률/.test(near);
}
export const PAST_DATED_WHY = '옛 법을 법률 번호나 “폐지 법률”로 밝혀 적어 가리키는 법이 분명합니다 — 고칠 것은 없어 참고로 둡니다(법제처 「법령 입안ㆍ심사 기준」도 폐지 법령을 판을 밝혀 적습니다).';
/**
 * 낫표 안 이름에서 “법”이 빠졌거나 조사가 낫표 안에 든 것의 바로잡을 후보 — 없으면 null
 *   「주민등록법에」따른                                  → { to: '주민등록법', josa: '에' }
 *   「국가기술자격」 그 밖의 법령에 따른, 「지방공기업」에 따라 → { to: '국가기술자격법' }
 * “법”을 붙이는 쪽은 법령을 가리키는 글이 바로 뒤에 있을 때만(“에 따라·따른”, “에 의하여”, “에서 정한”, 조 번호, “그 밖의 법령”) —
 * 「청소년 보호」에 관한 사항처럼 강조로 쓴 낱말에 “법”을 붙여 보지 않게. 후보가 현행 법령에 꼭 그 이름으로 있는지는 부르는 쪽이 확인한다
 */
const TYPO_JOSA = /^(.+(?:법|법률|시행령|시행규칙))\s*(에서|에|의|을|를|과|와|및)$/;
const LAW_AFTER = /^\s*(?:에\s*따[라른]|에\s*의(?:하여|한|거)|에서\s*정|제\s*\d+\s*조|그\s*밖의\s*(?:법령|법률))/;
export function nameTypoCandidate(display, context) {
  const d = String(display ?? '').trim();
  if (!/^[가-힣ㆍ·\s]{3,40}$/.test(d)) return null;
  const j = d.match(TYPO_JOSA);
  if (j) return { to: j[1].trim(), josa: j[2] };
  // 법령 이름일 수 없는 끝말(지침서·매뉴얼·계획 …)에는 “법”을 붙여 찾아보지 않는다
  if (LEGAL_NAME.test(compact(d)) || TREATY.test(compact(d)) || /(?:매뉴얼|가이드라인|지침서|안내서?|편람|계획|대장|보고서|서식|약관|준칙|목록|사업|센터|위원회|기간)$/.test(compact(d))) return null;
  const t = String(context ?? '');
  const m = t.match(new RegExp(`「\\s*${[...d].map((c) => (/\s/.test(c) ? '\\s*' : escRe(c))).join('')}\\s*」`));
  if (!m || !LAW_AFTER.test(t.slice(m.index + m[0].length))) return null;
  return { to: d + '법' };
}

/**
 * 법제처에 올리지 않는 지침·내부 규정으로 볼 수 있는지 — { why, by } | null  (name: 조례에 적힌 이름, context: 그 문장)
 *   known      config/unregistered-guides.json 에 적어 둔 이름 (법제처가 책자로 내는 「법령 입안ㆍ심사 기준」 등)
 *   toMake     “「기업관리규정」을 제정할 경우”처럼 앞으로 만들 내부 규정을 가리킨 것
 *   approved   “○○부장관이 승인한 「…규정」” — 법인·단체가 장관 승인을 받아 정한 규정(우리 판단)
 *   otherLocal 다른 시·도 이름으로 시작하는 규정·지침(조례·규칙이 아닌 것) — 그 지자체의 훈령이나 승인 규정이라 법제처 자료에 없다
 *   agency     부처·공공기관 이름을 낫표 바로 앞에 붙여 적은 지침·기준·요령 — “질병관리청 「…관리지침」”, “법제처의 「…기준」”
 *              · “○○부장관이 고시한 「…」”, “장관이 정하는 「…」”는 고시라 법제처에 있어야 한다 — 넣지 않는다
 *              · 이름에 고시·훈령·예규가 들었거나, 닮은 이름의 현행 행정규칙이 있으면(오기일 수 있다) 넣지 않는다
 *              · 「…규정」은 공단·공사 같은 공공기관 것만 (부처의 규정은 훈령이라 법제처에 있어야 한다)
 */
const GUIDE_END = /(?:지침|기준|요령|규정)$/;
const PUBLIC_BODY = '(?:공단|공사|진흥원|재단|연구원|관리원|협회|중앙회|은행|개발원|평가원|정보원)';
const AGENCY_BEFORE = new RegExp(`(?:^|[\\s,(ㆍ])((?:[가-힣]{2,12}(?:부|처|청|위원회)|[가-힣]{2,14}${PUBLIC_BODY}))(?:의)?\\s*$`);
export function unregisteredGuide(name, context, { similar = [], known = loadGuides(), ownPrefixes = [] } = {}) {
  const k = known.get(succKey(name));
  if (k) return { why: 'known', by: k.by ?? null, note: k.note ?? null };
  const n = compact(name);
  if (!GUIDE_END.test(n) || /(?:고시|훈령|예규)/.test(n)) return null;
  const t = String(context ?? ''), at = t.indexOf('「' + String(name).trim());
  const before = at < 0 ? '' : t.slice(Math.max(0, at - 40), at), after = at < 0 ? '' : t.slice(t.indexOf('」', at) + 1);
  if (/^\s*(?:을|를)\s*제정/.test(after)) return { why: 'toMake', by: null };
  if (SIDO_HEAD.test(n) && !ownPrefixes.some((p) => n.startsWith(p))) return { why: 'otherLocal', by: n.match(SIDO_HEAD)[0] };
  // “문화체육관광부장관이 승인한 「공공저작권 사용료 징수규정」”처럼 장관 승인을 받아 법인·단체가 정한 규정 — 법령도 행정규칙도 아니라 법제처에 없다
  // (「저작권법」 제105조제9항: 저작권신탁관리업자가 장관 승인을 받아 정하는 사용료. 그 규정이 이것이라는 연결은 우리 판단 — 2026. 12. 16. 정확도 재측정 M227)
  const ap = /규정$/.test(n) && before.match(/([가-힣]{2,14}(?:장관|청장|처장|위원장))(?:이|의)?\s*(?:승인한|승인을\s*받은|승인받은)\s*$/);
  if (ap) return { why: 'approved', by: ap[1] };
  const a = before.match(AGENCY_BEFORE);
  if (!a || similar.length) return null;
  if (/규정$/.test(n) && !new RegExp(`${PUBLIC_BODY}$`).test(a[1])) return null;
  return { why: 'agency', by: a[1] };
}

/**
 * 낫표 안 행정규칙 이름 앞에 붙인 부처 이름과 “고시·훈령·예규”(번호까지)를 뗀 이름 — 뗄 것이 없으면 null
 *   「국토교통부 고시 조경기준」 → 조경기준, 「환경부고시 제2020-1호 ○○기준」 → ○○기준
 * (부처 이름만 붙인 것은 findAdminRule이 떼어 찾는다. “고시”까지 넣은 것은 2026. 12. 16. 정확도 재측정 M229 — 확인할 곳에 두던 것, 우리 판단)
 */
export function adminBareName(name) {
  const m = String(name ?? '').trim().match(/^[가-힣]{2,14}(?:부|처|청|위원회)(?:장관|장)?\s*(?:고시|훈령|예규|공고)\s*(?:제\s*[\d-]+\s*호\s*)?(.{2,})$/);
  return m ? m[1].trim() : null;
}
export const TRIMMED_WHY = (to, head) => `낫표 안의 부처 이름과 “고시” 등을 떼면 법제처 행정규칙 「${to}」이(가) 있습니다 — 가리키는 규칙은 분명해 참고로 둡니다. 다음에 고칠 때 낫표 안에는 행정규칙 이름만 적으세요(예: ${head} 「${to}」).`;

/**
 * 지금은 있는 인용 위치가 시행 예정 판에서 사라지거나 번호가 바뀌는지 — { what, to? } 또는 null
 *   「평생교육법」 제20조의2: 2027. 5. 12. 삭제, 「대기환경보전법 시행령」 제1조의4: 2027. 1. 8. 제1조의5로 밀림
 */
export function soonIssue(now, next, loc) {
  if (!loc.jo || loc.annex || loc.inRange) return null;
  const t = locIssue(next, loc);
  if (t && t !== 'soleHang') return { what: t };
  const key = `${loc.jo}-${loc.joSub || 0}`, title = now.structure?.[key]?.title;
  if (!title || next.structure?.[key]?.title === title) return null;
  const to = Object.keys(next.structure ?? {}).filter((k) => next.structure[k].title === title && now.structure?.[k]?.title !== title);
  if (to.length !== 1) return null;
  const [jo, sub] = to[0].split('-');
  return { what: 'moved', to: `제${jo}조${+sub ? `의${sub}` : ''}` };
}

const START_AFTER = /공포\s*후\s*(?:(\d+)\s*년)?\s*(?:(\d+)\s*(?:개월|월))?\s*(?:(\d+)\s*일)?\s*(?:이|을)?\s*경과한\s*날부터\s*시행/;
const pendingMemo = new WeakMap();
/**
 * 아직 시행 전인 삭제인지 — 저장본(공포 기준 본문)에는 먼저 공포된 개정의 “삭제”가 벌써 적혀 온다. 부칙이 그 조ㆍ항ㆍ호를 삭제하라 했고
 * 그 부칙의 시행일이 오늘 뒤면 지금은 살아 있는 조문이다(2026. 12. 25.)
 *   「평생교육법」 제20조의2: 장애인평생교육법 부칙(2025. 11. 11. 공포, 공포 후 1년 6개월) → 2027. 5. 12. 삭제
 * @returns 삭제되는 날 'YYYY-MM-DD' | null. 시행일에 단서가 있으면 어느 쪽인지 몰라 null
 */
export function pendingDeletion(law, loc, today = kstToday()) {
  if (!pendingMemo.has(law)) {
    const list = [];
    for (const b of law.addenda ?? []) {
      const at = b.lines.findIndex((l) => /시행한다/.test(l)), head = b.lines[at] ?? '';
      const m = head.match(START_AFTER);
      if (!m || /다만/.test(`${head} ${b.lines[at + 1] ?? ''}`) || !b.promulgated) continue;
      const [y, mo, d] = b.promulgated.split('-').map(Number);
      const start = new Date(Date.UTC(y + +(m[1] ?? 0), mo - 1 + +(m[2] ?? 0), d + +(m[3] ?? 0) + 1)).toISOString().slice(0, 10);
      let mine = false;
      for (const line of b.lines) {
        const t = line.match(/([가-힣ㆍ·「」\s]+?(?:법|법률|령|규칙|규정))」?\s*일부를\s*다음과\s*같이\s*개정/);
        if (t) mine = nameKey(t[1].replace(/[「」]/g, '')) === nameKey(law.name);
        else if (mine && /^제\s*\d+조.*삭제한다\.?$/.test(line.trim())) for (const l of readLocs(line.trim())) list.push({ l, start });
      }
    }
    pendingMemo.set(law, list);
  }
  const same = ['jo', 'joSub', 'hang', 'ho', 'hoSub', 'mok'];
  // 지운 자리가 인용한 자리와 같거나 그 위(조를 지우면 항도)
  const hit = pendingMemo.get(law).filter(({ l }) => l.jo && same.every((k, i) => (l[k] || 0) === (loc[k] || 0) || (i > 1 && !same.slice(i).some((q) => l[q])))).map((x) => x.start);
  return hit.length && hit.every((d) => d > today) ? hit.sort()[0] : null;
}

/** 인용 위치가 현행 법령에 있는지 — 없으면 이슈 종류 */
export function checkLoc(law, loc) {
  // 범위 인용(“제10조부터 제12조까지”)의 사이 번호는 삭제돼 있어도 정상 — 양 끝만 본다
  if (!loc.jo || loc.annex || loc.inRange) return null;
  const a = law.structure?.[`${loc.jo}-${loc.joSub || 0}`];
  // 번호만 남은 빈 조(“[종전 제12조는 제24조로 이동]”)는 그 번호에 조문이 없는 것
  if (!a || a.moved) return 'missingArticle';
  if (a.deleted) return 'deletedArticle';
  if (loc.hang && !(loc.hang in a.hangs)) {
    // 항으로 나뉘지 않은 조(항 번호 없음 — 호만 있으면 항 0)를 “제1항”으로 가리킨 것은 없는 항이 아니라 표기 문제 (「혈액관리법」 제4조제1항)
    // “제1항제2호”는 그 호가 있으면 같은 표기 문제, 그 호가 없거나 삭제됐으면 그쪽을 알린다
    if (loc.hang === 1 && Object.keys(a.hangs).every((n) => n === '0')) return (loc.ho && checkLoc(law, { ...loc, hang: 0 })) || 'soleHang';
    return 'missingPart';
  }
  const del = a.deletedParts ?? [];
  if (loc.hang && del.includes(`${loc.hang}-`)) return 'deletedPart';
  if (loc.ho) {
    // 항 없이 호만 쓴 인용(“제2조제3호”)은 어느 항이든 그 호가 있으면 맞는 것으로 본다
    const pool = loc.hang ? a.hangs[loc.hang] ?? [] : Object.values(a.hangs).flat();
    if (!pool.includes(hoKey(loc))) return 'missingPart';
    const hangsWith = loc.hang ? [loc.hang] : Object.keys(a.hangs).filter((n) => a.hangs[n].includes(hoKey(loc)));
    if (hangsWith.every((n) => del.includes(`${n}-${hoKey(loc)}`))) return 'deletedPart';
    // 목: 그 호에 그 목이 있는지 (24차 C6 — 「재난안전법 시행령」 제74조제1호마목: 그 호엔 가·나목뿐). 목이 없는 호를 “가목”으로 가리킨 것도
    if (loc.mok && a.moks) {
      const moks = hangsWith.flatMap((n) => a.moks[`${n}-${hoKey(loc)}`] ?? []);
      if (!moks.includes(loc.mok)) return 'missingPart';
      if (hangsWith.every((n) => del.includes(`${n}-${hoKey(loc)}-${loc.mok}`))) return 'deletedPart';
    }
  }
  return null;
}
/** 붙어 온 호 머리를 가지번호로 읽었을 수 있는 위치(“제43조의2”+“3.”)는 뗀 읽기(loc.alt)가 현행에 있으면 맞는 인용 */
export const locIssue = (law, loc) => {
  const t = checkLoc(law, loc);
  return t && loc.alt && !checkLoc(law, loc.alt) ? null : t;
};
/** 항 없이 호만 있는 조를 “제1항제2호”(그 호가 있음)나 “제1항 각 호”로 인용했는지 */
export const soleHangItems = (law, loc, context) => !!law.structure?.[`${loc.jo}-${loc.joSub || 0}`]?.hangs?.[0]?.length
  && (!!loc.ho || new RegExp(`${locPattern(loc)}\\s*각\\s*호`).test(String(context ?? '')));
// 내용을 말해 주지 않는 조 제목 — 이런 조는 제목으로 맞는 조인지 가릴 수 없어 그대로 둔다
const TITLE_GENERIC = /^(?:목적|정의|적용범위|기본원칙|다른법률과의관계|다른법령과의관계|시행일|권한의위임|권한의위임ㆍ위탁|위임ㆍ위탁|벌칙|과태료|양벌규정|규제의재검토)$/;
const TITLE_STOP = new Set(['관한', '대한', '위한', '따른', '사항', '경우', '설치', '운영', '기준', '방법', '절차', '구성', '등']);
/** 인용 문장에 지금 그 조 제목의 낱말이 있는지 — 없으면 조 번호가 바뀌어 다른 조를 가리킬 수 있다 (제목이 없거나 흔한 제목이면 true) */
export function titleFits(title, context) {
  const t = compact(title ?? '').replace(/[()「」]/g, '');
  if (!t || TITLE_GENERIC.test(t)) return true;
  const ctx = compact(context ?? '');
  const words = String(title).split(/[\sㆍ·,()「」]+|및|또는/).map((w) => w.replace(/(?:에서|에게|으로|에|의|과|와|을|를|은|는|이|가|등)$/, '')).filter((w) => w.length >= 2 && !TITLE_STOP.has(w));
  return !words.length || words.some((w) => ctx.includes(w));
}
// “제○항에 따른 ○○”의 ○○로 내용을 맞대기엔 너무 흔한 말 — 이런 말이면 맞대지 않는다
const CONTENT_GENERIC = /^(?:사항|경우|기준|범위|방법|절차|내용|업무|사업|시설|기관|단체|법인|비용|금액|서류|신청|결정|계획|대상자?|사람|자|것|등|바|때|외|중|후|전|이|그|해당|각|같은|다음|소관|관계|관련|위원회|협의회|심의회|지원|요건|조치|사유|목적|기간|명령|처분|허가|신고|등록|승인|지정|인가|면허)$/;
const PARTICLE_END = /(?:으로서|으로써|에서는|에서|에게|으로|이나|에는|과는|와는|로서|로써|부터|까지|마다|만큼|처럼|을|를|이|가|은|는|에|의|로|과|와|도|만|나|및|등)$/;
const locPattern = (l) => `제\\s*${l.jo}\\s*조${l.joSub ? `\\s*의\\s*${l.joSub}` : ''}${l.hang ? `\\s*제\\s*${l.hang}\\s*항` : ''}${l.ho ? `\\s*제\\s*${l.ho}\\s*호${l.hoSub ? `\\s*의\\s*${l.hoSub}` : ''}` : ''}`;
/** 인용 바로 뒤의 이름 — “제7조의7제8항에 따른 자녀돌봄휴가” → “자녀돌봄휴가” (없으면 null) */
export function citedNoun(context, loc) {
  const m = String(context ?? '').match(new RegExp(`${locPattern(loc)}(?![\\d조항호의])\\s*(?:에\\s*따른|에서\\s*정한|에서\\s*정하는|에\\s*규정된|의)\\s+([가-힣ㆍ·]+)`));
  if (!m) return null;
  const raw = m[1].replace(/[·]/g, 'ㆍ');
  // 제도 이름으로 끝나면 그대로(“자녀돌봄휴가”의 “가”는 조사가 아니다), 아니면 끝 조사를 뗀 말
  let w = raw;
  for (let i = 0; i < 2 && !NAMED_END.test(w) && w.length > 3 && PARTICLE_END.test(w); i++) w = w.replace(PARTICLE_END, '');
  return w.length >= 4 && !CONTENT_GENERIC.test(w) && NAMED_END.test(w) ? { word: w, forms: [...new Set([raw, w])] } : null;
}
// 제도·자격·기구 이름의 끝 — 이런 이름만 맞댄다(“규정에”, “신청이”, “대전광역시”처럼 이름이 아닌 말은 같은 뜻을 다르게 적은 것이 많다)
const NAMED_END = /(?:휴가|휴직|수당|급여|연금|보험|보조금|지원금|장려금|부담금|분담금|기금|사용료|수수료|이행강제금|과징금|위원회|협의회|심의회|센터|자격증?|면허|시험|등급|구역|지구|단지|사업자|시행자|사업주|임용|교육|훈련|제도)$/;
/**
 * 번호는 현행에 있는데 그 항·호가 지금 다른 내용인지 — 인용 뒤 이름이 그 항·호 본문에도, 조 제목에도 없으면
 * { word, now: 지금 그 항·호 첫머리, elsewhere: 같은 조에서 그 이름이 나오는 항 } — 아니면 null.
 * 항·호까지 밝힌 인용만 본다(조 전체 인용은 제목 대조 몫). 사람이 볼 “확인할 것” 수준이다.
 */
export function contentDrift(law, loc, context) {
  if (!loc.jo || loc.annex || loc.inRange || (!loc.hang && !loc.ho)) return null;
  const a = law.structure?.[`${loc.jo}-${loc.joSub || 0}`];
  if (!a?.texts) return null;
  const hangKey = loc.hang || (loc.ho ? Object.keys(a.hangs).find((n) => a.hangs[n].includes(hoKey(loc))) : null);
  if (hangKey == null) return null;
  const own = loc.ho ? a.texts[`${hangKey}-${hoKey(loc)}`] : a.texts[`${hangKey}-`];
  if (!own) return null;
  const cn = citedNoun(context, loc);
  if (!cn) return null;
  const { word } = cn;
  const key = (s) => compact(s).replace(/[·]/g, 'ㆍ');
  // 호를 인용했으면 그 항의 머리말도 함께 본다(“경력경쟁임용시험으로 임용할 수 있는 경우는 다음 각 호와 같다” — 이름은 머리말에)
  const body = key([loc.ho ? (a.texts[`${hangKey}-`] ?? '').split('\n')[0] : '', own].join(' '));
  const unit = body + ' ' + key(a.title);
  const has = (f) => unit.includes(key(f));
  if (cn.forms.some(has)) return null;
  // 앞에 지역 이름 등을 붙인 이름(“대전광역정신건강복지센터” ↔ “광역정신건강복지센터”): 여섯 자 넘는 뒷부분이 있으면 같은 것
  const w = key(word);
  for (let i = 1; w.length - i >= 6; i++) if (unit.includes(w.slice(i))) return null;
  // 앞말과 제도 끝말을 나눠 쓴 것(“유학휴직” ↔ 머리말 “휴직”, 호 “해외유학”)
  const tail = w.match(NAMED_END)?.[0];
  if (tail && w.length - tail.length >= 2 && body.includes(w.slice(0, -tail.length)) && body.includes(tail)) return null; // 조 제목(“특별휴가”)의 끝말은 치지 않는다 — 학칙 사례
  // 조례가 붙인 부름말 — 법 조문에 글자 그대로 없어도 같은 것을 가리킨다 (2026. 11. 정확도 측정: 이 종류 표본 5곳 중 4곳이 맞는 인용이었다)
  //   지역·단계 말을 앞에 붙인 이름: “영주시방위협의회” ↔ “방위협의회”(「예비군법」 제14조의3②), “시ㆍ군위원회” ↔ “위원회”(「유통산업발전법」 제37조②)
  for (let i = 2; w.length - i >= 3; i++) if (REGION_HEAD.test(w.slice(0, i)) && unit.includes(w.slice(i))) return null;
  //   그 항이 정한 일에 “자격·제도”를 붙여 부른 말: “대행자격” ↔ “…건축사사무소개설신고를 한 자에게 대행하게 할 수 있다”(「건축법」 제27조①)
  if (tail && /^(?:자격증?|제도)$/.test(tail) && w.length - tail.length >= 2 && body.includes(w.slice(0, -tail.length))) return null;
  // 같은 조에서 그 이름이 나오는 다른 자리 — 호를 인용했으면 같은 항의 다른 호, 아니면 다른 항
  // 그 이름을 정의하는 자리(“"사업시행자"란”)가 있으면 그곳만, 없으면 두 곳 이하일 때만 보인다(여러 곳에 흔히 나오는 이름은 길잡이가 안 된다)
  const spots = loc.ho
    ? (a.hangs[hangKey] ?? []).filter((k) => k !== hoKey(loc)).map((k) => [`제${k}호`, key(a.texts[`${hangKey}-${k}`] ?? '')])
    : Object.keys(a.texts).filter((k) => k.endsWith('-') && k !== `${hangKey}-` && k !== '0-').map((k) => [`제${k.slice(0, -1)}항`, key(a.texts[k])]);
  // 다른 항이 인용한 항을 되짚거나(“제1항에 따라 지정ㆍ고시한 구역(이하 “가축사육제한구역”이라 한다)”) 인용한 항이 그 항을 받으면(“제1항에 따른 …”)
  // 그 이름이 가리키는 곳은 인용한 항이다 — 번호가 밀린 흔적으로 치지 않는다(가축분뇨법 제8조①, 2026. 12. 22.)
  const refers = (t, h) => new RegExp(`(?<!조)제${h}항에(?:따라|따른|의하여|의한)`).test(t);
  const linked = (at, t) => !loc.ho && (refers(t, hangKey) || refers(key(own), at.match(/\d+/)[0]));
  const found = spots.filter(([at, t]) => t.includes(w) && !linked(at, t));
  const defines = found.filter(([, t]) => new RegExp(`["“]${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["”]이?란`).test(t));
  const elsewhere = (defines.length ? defines : found.length <= 2 ? found : []).map(([at]) => at);
  const first = own.split('\n')[0];
  // 같은 조의 다른 항·호에 그 이름이 있으면(known) 번호가 밀린 뚜렷한 흔적이라 확인할 곳, 없으면 조례가 붙인 부름말이거나
  // (“영아수당” — 「아동수당법」 제4조⑤) 같은 뜻을 다른 말로 적은 것(“국고보조금” ↔ “국고에서 보조”)이 대부분이라 참고로만 보인다 (부르는 쪽이 가른다)
  // — 2026. 11. 정확도 측정: 이 종류 표본 5곳 중 4곳이 맞는 인용이었고, 다시 돌린 7개 기관의 남은 8곳도 다른 항·호에 이름이 있는 2곳만 번호가 밀린 것이었다
  const known = elsewhere.length > 0;
  return { word, now: first.length > 90 ? first.slice(0, 90) + '…' : first, elsewhere, known };
}
// 인용한 조를 ‘조례로 정하는’ 근거로 든 문장 — “제22조에 따라 … 조례로 정함을 목적으로”, “… 조례를 제정”
const DELEG_CLAIM = /조례로\s*정|조례로써\s*정|조례를\s*제정|조례에\s*위임/;
/**
 * 인용한 그 조를 조례 근거로 든 문장인지 — 그 조 바로 뒤에 “에서·에 따라 …”가 오고, 이어지는 말에서 처음 나오는 ‘정하는’ 말이 “조례로 정하는”일 때만.
 * 가리는 것(2026. 12. 16. 정확도 재측정, 우리 판단):
 *   “법 제118조제1항에서 “…조례로 정하는 정비사업”이란 법 제25조에 따라 …” — 조례 말이 앞의 다른 근거 조에 걸림(인용 조가 뒤에 옴)
 *   “법 제25조부터 제27조까지” — 범위의 처음·끝
 *   “「건축법 시행령」 제80조에서 정하는 면적 미만인 경우에도 … 조례로 정하는 면적” — 그 조에 걸린 말은 ‘정하는 면적’이고 조례 말은 다른 근거(영 제62조제2항) 이야기
 *   “영 제14조 관련 별표 9 …에서”, “영 제3조의5 및 별표 1 …에서” — 조례 말은 뒤에 함께 든 별표·조에 걸림
 *   “법 제87조의2에 따라 … 영 제119조의3에 따라 조례로 정하는” — 조례 말 앞에 다른 조가 끼면 그 조에 걸림
 * 이 꼴이 아니어도 인용 뒤 제도 이름이 지금 그 법령 어디에도 없으면(lostNoun, “「하천법」 제10조에 따른 연안구역”) 그대로 짚는다 — 놓침 금지
 */
function claimsBasis(context, loc) {
  const s = String(context ?? '');
  const re = new RegExp(`제\\s*${loc.jo}\\s*조${loc.joSub ? `\\s*의\\s*${loc.joSub}` : '(?!\\s*의\\s*\\d)'}(?!\\s*제\\s*\\d+\\s*[항호])(?!\\d)`, 'g');
  for (const m of s.matchAll(re)) {
    if (/부터\s*$/.test(s.slice(0, m.index))) continue; // 범위의 끝
    const after = s.slice(m.index + m[0].length);
    const c = after.match(/^\s*(?:(?:각\s*호\s*외의\s*부분|본문|단서|전단|후단)\s*)?(?:에서|에\s*따라|에\s*따른|에\s*의하여|에\s*의한|의\s*규정에\s*따라|의\s*규정에\s*의하여|에\s*근거하여)/);
    if (!c) continue; // “부터”, “및 별표 …”, “관련 별표 …” 등
    const rest = after.slice(c[0].length);
    const d = rest.match(DELEG_CLAIM);
    if (!d || d.index > 80) continue;
    // 조례 말 앞에 다른 ‘정하는’ 말·조건·정의가 끼면 그 조에 걸린 말이 아니다
    if (/정하|정한|정해|규정하|경우|이란|\s란\s|다음\s*각\s*호|제\s*\d+\s*조/.test(rest.slice(0, d.index))) continue;
    return true;
  }
  return false;
}
/** 인용 바로 뒤의 제도 이름(“제10조에 따른 연안구역”)이 지금 그 법령 어디에도 없는지 — 있으면 null, 없으면 그 이름 */
function lostNoun(law, loc, context) {
  const n = citedNoun(context, loc);
  if (!n) return null;
  const all = compact((law.articles ?? []).map((x) => `${x.title ?? ''} ${x.text ?? ''}`).join(' ') + ' ' + Object.values(law.structure ?? {}).flatMap((b) => [b?.title ?? '', ...Object.values(b?.texts ?? {})]).join(' '));
  return n.forms.some((f) => all.includes(compact(f))) ? null : n.word;
}
/** 조 제목의 낱말(흔한 제목이면 []) — titleFits와 같은 방식 */
const titleWords = (title) => {
  const t = compact(title ?? '').replace(/[()「」]/g, '');
  if (!t || TITLE_GENERIC.test(t)) return [];
  return String(title).split(/[\sㆍ·,()「」]+|및|또는/).map((w) => w.replace(/(?:에서|에게|으로|에|의|과|와|을|를|은|는|이|가|등)$/, '')).filter((w) => w.length >= 2 && !TITLE_STOP.has(w));
};
/**
 * 조만 인용해 ‘조례로 정하는’ 근거로 든 곳(“「지방자치법」 제22조에 따라 … 조례로 정함을 목적으로”) — 그 조의 제목·본문에 “조례”가 한 번도 없고
 * 지금 그 조 제목의 낱말도 인용 문장에 없으면, 조 번호가 바뀌어(전부개정 등) 다른 조를 가리키는 것일 수 있다(확인할 곳).
 * { title: 지금 그 조 제목, elsewhere: 제목 낱말이 인용 문장에 모두 든 같은 법의 다른 조(두 곳까지, 길잡이로만) } — 아니면 null.
 * (「지방자치법」 2021. 1. 12. 전부개정: 조례 제정 근거가 제22조에서 제28조로 옮겨 가고 지금 제22조는 ‘주민소송’ — 길라잡이 410쪽 3. 마., 정답지 b-11)
 * 좁힌 까닭(2026. 12. 16. 대전광역시 저장본 검진, 우리 판단): 조만 인용한 곳을 제목으로만 견준 처음 꼴은 130곳, 다른 조 제목이 맞는 곳으로 좁혀도 68곳이 났고
 *   거의 모두 맞는 인용이었다(조 제목과 인용 문장의 말은 흔히 다르다). 조례 위임 근거로 든 문장 + 그 조에 “조례”가 없음으로 좁히자 대전광역시 0곳,
 *   서구·유성구 각 1곳(제목에 ‘조례’가 든 「주민조례발안에 관한 법률」 제2조 — 제목도 보게 해 뺐다)
 * 다른 조 제목의 낱말은 법령 이름에 든 말을 빼고 맞대고, 인용 문장이 함께 인용한 조는 길잡이에서 뺀다.
 */
export function titleDrift(law, loc, context) {
  if (!loc.jo || loc.annex || loc.inRange || loc.hang || loc.ho) return null;
  const a = law.structure?.[`${loc.jo}-${loc.joSub || 0}`];
  if (!a || a.deleted || a.moved || !titleWords(a.title).length || titleFits(a.title, context)) return null;
  // 조 본문 전체도 본다 — 항 번호가 없는 조는 첫 문장이 항·호 글(texts)에 들지 않는다
  // (2026. 12. 16. 정확도 재측정: 「빈집 및 소규모주택 정비에 관한 특례법 시행령」 제19조, 「건축법 시행령」 제119조의3은 본문에 “조례로 정하는”이 있는데 texts가 비어 짚었다)
  const whole = (law.articles ?? []).find((x) => x.jo === loc.jo && (x.joSub || 0) === (loc.joSub || 0))?.text ?? '';
  if (/조례/.test(`${a.title ?? ''} ${Object.values(a.texts ?? {}).join(' ')} ${whole}`)) return null;
  if (!DELEG_CLAIM.test(String(context ?? ''))) return null;
  if (!claimsBasis(context, loc) && !lostNoun(law, loc, context)) return null;
  const ctx = compact(context ?? ''), lawName = compact(law.name ?? '');
  const cites = new Set([...String(context ?? '').matchAll(/제\s*(\d+)\s*조(?:\s*의\s*(\d+))?/g)].map((m) => `${m[1]}-${m[2] ?? 0}`));
  const elsewhere = Object.entries(law.structure ?? {}).filter(([k, b]) => k !== `${loc.jo}-${loc.joSub || 0}` && b && !b.deleted && !b.moved)
    .filter(([k, b]) => { const ws = titleWords(b.title).filter((w) => !lawName.includes(compact(w))); return ws.length && ws.every((w) => ctx.includes(compact(w))) && !cites.has(k); })
    .map(([k, b]) => { const [jo, sub] = k.split('-'); return `제${jo}조${+sub ? `의${sub}` : ''}(${b.title})`; });
  return { title: a.title, elsewhere: elsewhere.length <= 2 ? elsewhere : [] };
}
// 지난 판을 몇 개까지 거슬러 볼지 — 판마다 본문을 한 번 받는다(7일 저장). 그보다 오래된 이름은 지금처럼 참고로 둔다
export const PAST_MAX = 40;
const pastKey = (s) => compact(s ?? '').replace(/[·]/g, 'ㆍ');
// 항·호 글끼리 얼마나 닮았는지(두 글자 묶음 겹침, 0~1) — 항 번호(①)·호 번호(1.)와 띄어쓰기는 빼고 본다
const bigrams = (s) => { const t = pastKey(s).replace(/[①-⑳㉑-㉟㊱-㊿]|\d+\./g, ''); const m = new Map(); for (let i = 0; i < t.length - 1; i++) { const g = t.slice(i, i + 2); m.set(g, (m.get(g) ?? 0) + 1); } return m; };
export function textSimilarity(a, b) {
  const A = bigrams(a), B = bigrams(b);
  let both = 0, na = 0, nb = 0;
  for (const [g, n] of A) { na += n; both += Math.min(n, B.get(g) ?? 0); }
  for (const n of B.values()) nb += n;
  return na + nb ? (2 * both) / (na + nb) : 0;
}
// 지난 판의 그 자리와 이만큼 닮아야 지금 그 자리로 본다 (자녀돌봄휴가 ⑧ ↔ 가족돌봄휴가 ⑨ 0.6 안팎, 다른 항은 0.3 아래)
const SAME_SPOT = 0.4;
const spotLabel = (k, loc) => { const [h, o] = k.split('-'); return o ? `${loc.hang && h !== '0' ? `제${h}항` : ''}제${o}호` : h === '0' ? '' : `제${h}항`; };
/** 글 속 제도 이름들(NAMED_END로 끝나는 낱말, 끝 조사를 뗀 것) */
function namedWords(text) {
  const out = [];
  for (const raw of String(text ?? '').replace(/[·]/g, 'ㆍ').split(/[^가-힣ㆍ]+/)) {
    let w = raw;
    for (let i = 0; i < 2 && !NAMED_END.test(w) && w.length > 3 && PARTICLE_END.test(w); i++) w = w.replace(PARTICLE_END, '');
    if (w.length >= 3 && NAMED_END.test(w) && !out.includes(w)) out.push(w);
  }
  return out;
}
/**
 * 옛 글이 마지막으로 있던 판(list[i]) 바로 뒤 — 글을 바꾼 개정 { effective, promulgated, kind }
 * 한 판에 시행일이 여럿이면 목록에는 가장 이른 날이 남는다. 그 조의 시행일(조문시행일자)이 더 늦으면 그날로,
 * 그날 시행된 전부개정이 먼저 공포돼 있었으면 그 전부개정으로 본다
 * (「지방자치법」 제104조 → 제117조: 2021. 10. 19. 일부개정이 아니라 2021. 1. 12. 전부개정, 2022. 1. 13. 시행)
 */
async function changedBy(law, list, i, load, label) {
  const next = i > 0 ? list[i - 1] : law;
  const pick = (v, effective = v.effective) => ({ effective: effective ?? null, promulgated: v.promulgated ?? null, kind: v.kind ?? '' });
  const start = (i > 0 ? await load(next) : law)?.articleStarts?.[label];
  if (!start || !next.effective || start <= next.effective) return pick(next);
  const whole = [law, ...list].find((v) => v.effective === start && /전부개정/.test(v.kind ?? '') && String(v.promulgated ?? '') < String(next.promulgated ?? ''));
  return whole ? pick(whole) : pick(next, start);
}
/**
 * 인용 뒤에 적은 제도 이름이 지금 그 조 어디에도 없을 때(namedPart) — 그 법령의 지난 판에서 그 조에 그 이름이 있었는지 본다.
 * 있었으면 조례가 알기 쉽게 붙인 이름이 아니라 법령이 바꾸거나 없앤 제도이므로 고쳐야 할 곳이다.
 * 지난 판에도 없던 이름(“영아수당”)은 null — 지금처럼 참고로 둔다(놓침 금지: 지난 판을 못 받아도 참고로 남는다).
 *   학칙 「지방공무원 복무규정」 제7조의7제8항 “자녀돌봄휴가”: 2020. 1. 16. 시행 판까지 제8항, 2020. 10. 20. 개정으로
 *   제5항이 끼워지며 제9항 “가족돌봄휴가”가 되었고 제8항은 지금 육아시간이다.
 * @param law 현행 본문(structure)  @param loc 인용 위치  @param word 인용 뒤 이름(drift.word)
 * @param versions 지난 판 목록(늦게 시행된 것부터 — api.pastVersions)  @param load 판 → 본문(api.loadVersion)
 * @returns { word, was: { at, effective }, changed: { effective, promulgated, kind }, now: { at, name, other } | null } | null
 */
export async function pastName(law, loc, word, { versions, load, max = PAST_MAX }) {
  if (!loc?.jo || loc.annex || loc.inRange || (!loc.hang && !loc.ho)) return null;
  const art = `${loc.jo}-${loc.joSub || 0}`, w = pastKey(word);
  if (!w) return null;
  // 지금 그 조 어디에든(다른 항의 호, 조 제목 포함) 그 이름이 있으면 법령이 이름을 바꾼 것이 아니다
  const curArt = law.structure?.[art];
  if (!curArt?.texts || [curArt.title, ...Object.values(curArt.texts)].some((t) => pastKey(t).includes(w))) return null;
  // 인용과 같은 크기의 자리(항을 인용했으면 항, 호를 인용했으면 호)
  const unitKeys = (a) => Object.keys(a?.texts ?? {}).filter((k) => (loc.ho ? !k.endsWith('-') : k.endsWith('-')));
  const citedKey = (a) => {
    if (!loc.ho) return `${loc.hang}-`;
    const h = loc.hang || Object.keys(a.hangs ?? {}).find((n) => (a.hangs[n] ?? []).includes(hoKey(loc)));
    return h == null ? null : `${h}-${hoKey(loc)}`;
  };
  const list = (versions ?? []).slice(0, max);
  for (let i = 0; i < list.length; i++) {
    const a = (await load(list[i]))?.structure?.[art];
    if (!a?.texts) continue;
    const ck = citedKey(a);
    const keys = unitKeys(a);
    // 인용한 자리에 있었으면 그곳, 아니면 같은 조의 다른 자리
    const was = ck && pastKey(a.texts[ck]).includes(w) ? ck : keys.find((k) => pastKey(a.texts[k]).includes(w));
    if (!was) continue;
    // 그 이름이 처음 빠진 판 — 바로 뒤(늦은) 판, 없으면 현행
    const changed = await changedBy(law, list, i, load, `제${loc.jo}조${loc.joSub ? '의' + loc.joSub : ''}`);
    // 지금 그 자리: 같은 조에서 지난 판의 그 자리 글과 가장 닮은 곳
    const cur = law.structure?.[art];
    const oldText = a.texts[was];
    let best = null;
    for (const k of unitKeys(cur)) {
      const s = textSimilarity(oldText, cur.texts[k]);
      if (!best || s > best.s) best = { k, s };
    }
    let now = null;
    if (best && best.s >= SAME_SPOT) {
      // 새 이름: 그 자리에 있는 제도 이름 가운데 지난 판의 그 자리에 없던 것 — 끝말(휴가·수당 …)이 같은 것을 먼저
      const tail = w.match(NAMED_END)?.[0];
      const fresh = namedWords(cur.texts[best.k]).filter((x) => !pastKey(oldText).includes(pastKey(x)));
      const name = fresh.find((x) => tail && x.endsWith(tail)) ?? null;
      now = { at: spotLabel(best.k, loc), name, other: null };
    } else {
      // 같은 조에 닮은 자리가 없으면, 그 이름이 지금 다른 조에 있는지(조가 옮겨 간 것)
      for (const [k, b] of Object.entries(law.structure ?? {})) {
        if (k === art || !b?.texts) continue;
        const hit = Object.keys(b.texts).find((t) => t.endsWith('-') && pastKey(b.texts[t]).includes(w));
        if (hit) { const [jo, sub] = k.split('-'); now = { at: `제${jo}조${+sub ? '의' + sub : ''}${spotLabel(hit, { hang: 1 })}`, name: word, other: true }; break; }
      }
    }
    return { word, was: { at: spotLabel(was, loc), effective: list[i].effective ?? null }, changed, now };
  }
  return null;
}
// 지난 판의 인용 자리 글과 지금 어느 자리 글이 이만큼 닮아야 옮겨 간 것으로 본다 — 둘째로 닮은 자리보다 이만큼 앞서야 한다
// (서울시립대 조례 「교육공무원법」 제11조의5제4항 ↔ 지금 제11조의6제4항은 글이 거의 같다. 다른 조의 항끼리는 0.3 안팎)
const MOVED_SPOT = 0.6, MOVED_MARGIN = 0.1;
const KEY_STOP = /^(?:부터|까지|따른|따라|관한|대한|위한|의한|정하는|정한|정한다|정하여|규정|규정된|해당|해당하는|같이|같은|한다|하는|있는|있다|별표|별지|서식|별지서식|다음|각호|이|그|및|또는|조례|법|영|규칙)$/;
/** 인용 바로 뒤 조례 글의 핵심 낱말(“제11조의5제4항에 따른 교원의 성별 구성에 관한 연도별 목표비율은” → 교원·성별·구성·연도별·목표비율) */
export function citeKeywords(context, loc) {
  const t = String(context ?? '');
  const m = loc ? t.match(new RegExp(`${locPattern(loc)}(?![\\d조항호의])`)) : null;
  const after = (m ? t.slice(m.index + m[0].length) : t.replace(/「[^」]*」/g, ' ')).split('「')[0]
    .replace(/제\s*\d+\s*(?:조|항|호|목)(?:\s*의\s*\d+)?(?:\s*[가-하]\s*목)?/g, ' ').slice(0, 60); // 이어진 인용(“제1항제1호부터 제5호까지”)의 “항제”ㆍ“조의” 조각은 낱말이 아니다
  const out = [];
  for (const raw of after.replace(/[·]/g, 'ㆍ').split(/[^가-힣ㆍ]+/)) {
    let w = raw;
    for (let i = 0; i < 2 && w.length > 2 && PARTICLE_END.test(w); i++) w = w.replace(PARTICLE_END, '');
    if (w.length >= 2 && !KEY_STOP.test(w) && !CONTENT_GENERIC.test(w) && !out.includes(w)) out.push(w);
  }
  return out;
}
/**
 * 없는 항·호(missingPart) — 그 법령의 지난 판에서 인용한 자리의 글을 찾아, 지금 법령에서 그 글과 가장 닮은 자리로 옮겨 갔는지 본다.
 * 글이 거의 같고(MOVED_SPOT), 둘째 후보보다 뚜렷이 앞서고(MOVED_MARGIN), 인용 뒤 조례 글의 핵심 낱말이 그 자리에도 있으면 옮겨 간 것.
 *   서울시립대학교 운영에 관한 조례 제9조①: 「교육공무원법」 제11조의5제4항(교원 성별 구성 목표비율) — 2025. 3. 18. 개정(2025. 9. 19. 시행)으로
 *   제11조의5가 새로 들어오며 원래 조가 제11조의6이 되었다.
 * 확실하지 않거나 지난 판에서 그 자리를 못 찾으면 null — 부르는 쪽이 지금처럼 확인 필요로 둔다(올리기만 하고 내리지 않는다).
 * @param law 현행 본문(structure)  @param loc 인용 위치  @param context 조례 문장
 * @param versions 지난 판 목록(늦게 시행된 것부터 — api.pastVersions)  @param load 판 → 본문(api.loadVersion)
 * @returns { was: { at, effective }, changed: { effective, promulgated, kind }, now: { at, score, words } } | null
 */
export async function pastSpot(law, loc, context, { versions, load, max = PAST_MAX }) {
  if (!loc?.jo || loc.annex || loc.inRange || loc.mok || (!loc.hang && !loc.ho)) return null;
  const art = `${loc.jo}-${loc.joSub || 0}`;
  const keys = citeKeywords(context, loc);
  const artLabel = (k) => { const [jo, sub] = k.split('-'); return `제${jo}조${+sub ? '의' + sub : ''}`; };
  // 지금 법령 전체에서 같은 크기의 자리(항이면 항, 호면 호)마다 지난 판 글과의 닮음 점수 — 기준을 넘고 둘째보다 뚜렷이 앞선 곳만
  const rank = (oldText, ho) => {
    const scored = [];
    for (const [k, b] of Object.entries(law.structure ?? {})) {
      if (!b?.texts || b.deleted || b.moved) continue;
      for (const u of Object.keys(b.texts)) {
        if ((ho ? u.endsWith('-') : !u.endsWith('-') || u === '0-') || (b.deletedParts ?? []).includes(u)) continue;
        scored.push({ k, u, s: textSimilarity(oldText, b.texts[u]) });
      }
    }
    scored.sort((p, q) => q.s - p.s);
    const [best, second] = scored;
    return best && best.s >= MOVED_SPOT && best.s - (second?.s ?? 0) >= MOVED_MARGIN ? best : null;
  };
  // 조례 글의 핵심 낱말이 그 자리에도 있는지 — 없어도 글이 아주 같으면(0.85) 옮겨 간 것으로 본다
  const fits = (best) => {
    const body = pastKey(law.structure[best.k].texts[best.u]);
    const words = keys.filter((w) => body.includes(pastKey(w)));
    return { words, ok: words.length >= 2 || words.some((w) => w.length >= 4) || best.s >= 0.85 };
  };
  const list = (versions ?? []).slice(0, max);
  for (let i = 0; i < list.length; i++) {
    const a = (await load(list[i]))?.structure?.[art];
    if (!a?.texts || a.deleted || a.moved) continue;
    const del = a.deletedParts ?? [];
    let hit = null;
    // 항 단위: 지난 판의 그 항(호까지 담은 글)과 지금 가장 닮은 항 — 조는 그대로 두고 항만 밀린 것도 잡는다
    // (서울 도시숲 조례 「도시숲법」 제12조제2항제1호: 2024. 1. 23. 개정으로 ② 진단조사가 끼워져 승인 항이 ③으로). 호를 인용했으면 그 호 글끼리도 맞댄다
    const oldHang = loc.hang && !del.includes(`${loc.hang}-`) ? a.texts[`${loc.hang}-`] : null;
    const hb = oldHang && rank(oldHang, false);
    if (hb) {
      const h2 = hb.u.slice(0, -1);
      if (!loc.ho) { const f = fits(hb); if (f.ok) hit = { was: locText(loc), now: `${artLabel(hb.k)}제${h2}항`, s: hb.s, words: f.words }; }
      else {
        const hk = `${loc.hang}-${hoKey(loc)}`, oldHo = a.texts[hk], newHo = law.structure[hb.k].texts[`${h2}-${hoKey(loc)}`];
        if (oldHo && newHo && !del.includes(hk) && textSimilarity(oldHo, newHo) >= MOVED_SPOT)
          hit = { was: locText({ ...loc, ho: 0, hoSub: 0 }), now: `${artLabel(hb.k)}제${h2}항`, s: hb.s, words: fits(hb).words };
      }
    }
    // 호 단위: 지난 판의 그 호와 지금 가장 닮은 호
    if (!hit && loc.ho) {
      const h = loc.hang || Object.keys(a.hangs ?? {}).find((n) => (a.hangs[n] ?? []).includes(hoKey(loc)));
      const ck = h == null ? null : `${h}-${hoKey(loc)}`;
      const oldText = ck && !del.includes(ck) ? a.texts[ck] : null;
      const best = oldText && rank(oldText, true);
      const f = best && fits(best);
      // 다른 조로 갔으면 그 조에 항이 하나뿐일 때 항 번호를 붙이지 않는다(「지방공무원 징계 및 소청 규정」 제1조의2제1호 → 지금 제1조의3제1호)
      const sole = Object.keys(law.structure[best?.k]?.hangs ?? {}).length <= 1;
      if (f?.ok) hit = { was: locText(loc), now: `${artLabel(best.k)}${spotLabel(best.u, best.k === art ? loc : { ...loc, hang: sole ? 0 : loc.hang || 1 })}`, s: best.s, words: f.words };
    }
    // 그 판의 그 자리가 조례가 뜻한 글이 아닐 수 있다(번호만 남고 내용이 바뀐 판) — 더 지난 판을 본다
    if (!hit) continue;
    return {
      was: { at: hit.was, effective: list[i].effective ?? null },
      changed: await changedBy(law, list, i, load, hit.now.match(/^제\d+조(?:의\d+)?/)?.[0]),
      now: { at: hit.now, score: Math.round(hit.s * 100) / 100, words: hit.words },
    };
  }
  return null;
}
// 이름 앞에 붙이는 지역·단계 말 — “영주시”, “대전광역시”, “시ㆍ군”, “읍ㆍ면ㆍ동”, “지방”
const REGION_HEAD = /^(?:[가-힣]{1,5}(?:특별자치시|특별자치도|특별시|광역시|도|시|군|구)|(?:시|도|군|구|읍|면|동)(?:ㆍ(?:시|도|군|구|읍|면|동))+|지방|지역)$/;
/**
 * “제44조의2호”: 호(제44조제2호)로 읽었는데 그 호는 없고 가지조(제44조의2)가 현행에 있으면 — 끝의 “호”만 잘못 붙인 것
 * (「아동복지법」 제44조의2 다함께돌봄센터, 홍성·예산 — 23차 E5). 표기 오류(joHo)로 고칠 꼴 { from, to: “제44조의2”, branch } — 아니면 null
 */
export function branchTypo(law, loc) {
  const n = loc.typo && (loc.typo.to.endsWith('항') ? loc.hang : loc.ho); // “제53조의1항”도
  if (!loc.typo || loc.hoSub || !locIssue(law, loc)) return null;
  const a = law.structure?.[`${loc.jo}-${n}`];
  return a && !a.moved && !a.deleted ? { from: loc.typo.from, to: `제${loc.jo}조의${n}`, branch: true } : null;
}

/**
 * 법령 조문 중 우리 기관 단계에 조례로 “정하라”고 못 박은 문장 → [{ jo, joSub, label, title, sentence }]
 * “조례로 정하는 바에 따라 …할 수 있다”처럼 조례를 둘지 말지 고를 수 있는 위임은 공백으로 보지 않는다.
 */
const MUST = /조례로\s*(?:정한다|정하여야\s*한다|정하되)/;
// “조례로 정하는 바에 따라 … 하여야 한다”, “조례가 정하는 바에 의하여 … 지급한다”, “조례로 정하는 거리 이상을 띄어 … 하여야 한다”처럼
// 조례가 정한 내용대로 해야 하는 일은 조례 없이 이행할 수 없어 의무 위임이다 — 끝 말이 “할 수 있다”면 예전처럼 고를 수 있는 위임으로 보고 넘긴다.
// 근거: 법제처 「필수 자치법규 마련현황」(2026. 12. 16. 받음)이 이 꼴을 필수 자치법규로 든다 — 「공공기록물 관리에 관한 법률」 제11조①,
// 「건축법」 제61조①, 「지방공무원 수당 등에 관한 규정」 제18조의5①, 「동ㆍ서ㆍ남해안 및 내륙권 발전 특별법」 제39조②, 「지방공무원 교육훈련법 시행령」 제35조①
const BY_ORD = /조례(?:로|가|에서)\s*정하는\s*(?:바에\s*(?:따라|따른다|의하여|의해)|(?:거리|기간|금액|비율|요율|기준|범위|규모|면적|높이|횟수|일수|인원|한도|요금|수수료|사용료)(?:\s*(?:이상|이하|이내|미만|초과|까지|동안))?(?:을|를|이|가|에|으로|로|의)?\s)/;
// 끝 말이 의무(“하여야 한다”, “지급한다”, “둔다”, “조례로 정하는 바에 따른다” …) — “아니한다”·“할 수 있다”·“본다”는 아니다
const DUTY_END = /(?:(?:하여야|해야|되어야|두어야)\s*한다|(?<!아니)한다|둔다|따른다)\.?\s*$/;
// 지자체가 아닌 쪽이 “조례로 정하는 바에 따라 이의신청·청구를 할 수 있다” — 지자체가 절차를 정해야 그 권리를 쓸 수 있다 (고등교육법 시행령 제71조의8③)
const BY_ORD_RIGHT = /조례(?:로|가)\s*정하는\s*바에\s*(?:따라|의하여)\s*(?:이의신청|이의를\s*신청|청구)[^.]{0,20}?할\s*수\s*있다\.?\s*$/;
const HEAD_SUBJ = /(?:지방자치단체(?:의\s*장)?|시ㆍ도지사|도지사|시장|군수|구청장|교육감)(?:은|는)\s/;
/** “… 조례로 정하는 바에 따라 … 하여야 한다” 꼴의 의무 위임인지 (MUST가 못 보는 꼴) */
// 법령이 그 지자체의 규칙으로 정하라고 한 것 — “… 구성 및 운영에 필요한 사항은 해당 지방자치단체의 규칙으로 정한다”(지방공무원 적극행정 운영규정 제17조의2②).
// 법제처 「필수 자치법규 마련현황」은 규칙 위임도 필수 자치법규로 든다(2026. 12. 16.). 국회규칙·대법원규칙 같은 다른 기관 규칙은 아니다
const RULE_MUST = /(?:해당\s*|소속\s*)?(?:지방자치단체|시ㆍ도|시ㆍ군ㆍ구|특별시ㆍ광역시ㆍ특별자치시ㆍ도\s*또는\s*특별자치도)의\s*규칙으로\s*(?:정한다|정하여야\s*한다)/;
export function byOrdinanceDuty(s) {
  const t = String(s ?? '').replace(/·/g, 'ㆍ').trim();
  if (!BY_ORD.test(t)) return false;
  // 조례 몫이 아닌 것: “… 부령 또는 조례로 정하는”은 아래 optional에서 거른다. 교육감·학교 몫은 eduOnly가 거른다
  if (DUTY_END.test(t)) return true;
  return BY_ORD_RIGHT.test(t) && !HEAD_SUBJ.test(t.slice(0, t.search(/조례(?:로|가)\s*정하는/)));
}
// 그 제도를 두거나 하는 것 자체를 고를 수 있음: “설치할 수 있다”, “설치할 수 있으며”, “부과ㆍ징수할 수 있다”
// 주제어가 두 글자뿐이라 아래 canOwn으로 볼 수 없을 때만, 위임 문장이 든 항 전체에 쓰는 넓은 목록 (개최·지원·선정까지)
const CAN = /(?:설치|조성|설립|지정|개최|운영|두거나|둘|부과|징수|실시|도입|시행|지원|대행하게|선정)\S{0,6}\s*수\s*있(?:다|으며|고)/;
// 그 제도(주제어) 자체를 “둘 수 있다” — 항·문장에서 볼 때는 이것만. “회의를 추가로 개최할 수 있다”, “국가는 비용을 지원할 수 있다”는
// 그 기관을 둘지 말지가 아니다. 쉼표 뒤에 새 주어(“…은/는”)가 오면 다른 주어의 절이다
// (“시ㆍ도지사는 그린리모델링기금을 설치하여야 하고, 시장ㆍ군수ㆍ구청장은 … 기금을 설치할 수 있다” — 시·도는 의무).
// 나열 쉼표(“지역지원센터, 그 밖의 시설을 설치할 수 있다”)와 괄호 속 쉼표는 넘는다
// 구성: “헌혈추진협의회를 구성할 수 있다”, 개최: “국제영화제를 개최할 수 있다”
// “○○를 개최하거나 … 지원을 할 수 있다”처럼 “하거나” 뒤의 “할 수 있다”도 앞 일을 고를 수 있다는 뜻 (영화비디오법 제28조의5)
// 위촉·발행: “명예지도원으로 위촉할 수 있다”, “도시개발채권을 발행할 수 있다”
// “○○으로 지정하여 … 할 수 있다”도 지정을 고를 수 있다는 뜻 (대기관리권역법 제29조의2 저공해운행지역, 낚시관리법 제6조)
// “하거나·지정하여” 뒤 구간에는 의무 동사(하여야·둔다 …)가 끼지 않게 (“설치하거나 지정하여야 하며, 필요하면 분소를 둘 수 있다”는 의무)
const DUTY_AHEAD = '(?!하여야|두어야|두고|두며|둔다|설치하고|설치하며|설치하되|설치한다|설립하고|설립한다)';
// (구간 검사는 글자마다가 아니라 한 번에 — 글자마다 하면 정규식이 커져 대전 검진 메모리가 두 배가 된다)
const DUTY_WORDS = '하여야|두어야|두고|두며|둔다|설치하고|설치하며|설치하되|설치한다|설립하고|설립한다';
const CAN_OWN = new RegExp(`(?:(?:설치|조성|설립|지정|운영|구성|두거나|둘|도입|개최|위촉|발행)\\S{0,6}|(?:설치|조성|설립|지정|구성|개최)하거나(?![^.]{0,120}?(?:${DUTY_WORDS}))[^.]{0,120}?|(?:지정|설정)하여(?![^.]{0,80}?(?:${DUTY_WORDS}))[^.]{0,80}?(?:할|하게\\s*할))\\s*수\\s*있(?:다|으며|고)`);
// 부과·징수·실시·시행은 주제어가 목적어일 때만 (“통행료를 부과ㆍ징수할 수 있다”, “청년지원사업을 실시할 수 있다”)
// 체결: “필요한 경우에는 … 녹지활용계약을 체결할 수 있다”, 받을: “주차요금을 받을 수 있다”(주차장법 제9조① — 요금을 받을지 고름)
// 부담시킬: “개축비용의 전부 또는 일부를 부담시킬 수 있다”(하수도법 제61조)
const CAN_DO = /(?:부과|징수|실시|시행|체결|(?<=\s)받을|부담시킬|부담하게\s*할)\S{0,6}\s*수\s*있(?:다|으며|고)/;
/**
 * 지자체가 “… 감면할 수 있다”고 한 글 — 감면을 조례로 넘긴 위임(감면대상·감면율)은 감면하기로 한 곳만 (조건부)
 * 감면·경감은 위임 문장이 그 감면을 넘길 때만 본다 — “점용료ㆍ사용료를 징수하여야 한다 … 다만, … 감면할 수 있다”(공유수면법 제13조①)에
 * 기대어 점용료 자체를 정하라는 위임(시행령 제13조③)까지 조건부로 보지 않게 (재량 동사 목록 CAN_DO에는 넣지 않는다)
 *   “국가 및 지방자치단체는 … 공유 재산의 임대료를 … 감면할 수 있다”(소부장법 제48조③ ← 시행령 제71조③ “법 제48조제3항에 따른 … 감면율 … 조례로”)
 *   “… 사용료ㆍ대부료를 감면할 수 있다. 이 경우 … 감면율 등 세부적인 사항은 … 조례로”(반도체특별법 제15조④)
 * 주어에 지방자치단체(장)이 있어야 한다 — “국가는 … 감면할 수 있다”는 지자체가 고르는 것이 아니다
 */
// (“국가 및 지방자치단체가 … 국공유 재산을 임대하는 경우 해당 … 사용료 또는 대부료는 … 감면할 수 있다”처럼 “…가 …하는 경우”도 — 새만금법 제58조④)
const RELIEF_MAY = /(?:지방자치단체(?:의\s*장)?|시ㆍ도지사|도지사|시장|군수|구청장)(?:은|는|이|가)\s[^.]{0,400}?(?:감면|경감)할\s*수\s*있(?:다|으며|고)/;
const reliefMay = (t) => RELIEF_MAY.test(unparen(String(t)).replace(/·/g, 'ㆍ')) && !/(?:감면|경감)하여야/.test(String(t));
const unparen = (t) => { let s = String(t), prev; do { prev = s; s = s.replace(/\([^()]*\)/g, ''); } while (s !== prev); return s; };
/**
 * 주어가 바뀌는 곳에서 나눈 절 — 쉼표나 “하며·하고” 뒤에 새 주어(“…은/는 ”)가 오면 다른 절이다. 주어 길이는 따지지 않는다
 * (“…설치하여야 하고, 특별자치시장ㆍ특별자치도지사 및 시장ㆍ군수ㆍ구청장은 …”, 쉼표 없는 “…하여야 하며 시장ㆍ군수ㆍ구청장은 …”).
 * “할 수 있는 시설”의 “있는 ”은 주어가 아니다
 */
const SUBJ = '(?=[^,.]*?(?<![있하되없않또])(?:은|는)\\s)'; // “또는”의 “는”은 주어 끝이 아니다
// 기관장 이름만으로 된 토막 — “시ㆍ도지사, 시장ㆍ군수ㆍ구청장은 …”의 “시ㆍ도지사”는 한 주어의 나열이라 나누지 않는다
const HEAD_ONLY = /^[\s①-⑳]*[가-힣ㆍ\s,]{1,60}?(?:장|지사|청장|장관|교육감|국가|지방자치단체)$/;
// 마침표 뒤에 새 주어가 와도 다른 절 (“① 시ㆍ도지사는 … 설치하여야 한다. 시장 또는 군수는 … 설치할 수 있다.”)
const CLAUSE_CUT = new RegExp(`\\s*(?=[①-⑳]\\s)|(?:,\\s*|(?<=하며|하고|이며|다\\.)\\s+)${SUBJ}`);
// 앞에 근거 조항·꾸밈말이 붙어도 기관장 이름으로 끝나고 그 안에 주어(“…은/는 ”)가 없으면 주어 나열의 앞 토막이다
// (“① 제8조제1항에 따라 노상주차장을 관리하는 특별시장ㆍ광역시장, 시장ㆍ군수 또는 구청장이나 … 수탁자는 … 받을 수 있다” — 주차장법 제9조)
const HEAD_END = /(?:^|[\sㆍ,])(?:특별시장|광역시장|특별자치시장|특별자치도지사|시ㆍ도지사|도지사|시장|군수|구청장|교육감|[가-힣]{0,10}장관|[가-힣]{0,10}청장)$/;
const headOnly = (p) => HEAD_ONLY.test(p) || (HEAD_END.test(p.trim()) && !/(?<![있하되없않또])(?:은|는)\s/.test(p));
const subjectClauses = (t) => {
  const parts = unparen(t).split(CLAUSE_CUT);
  const out = [];
  for (const p of parts) {
    if (out.length && headOnly(out.at(-1))) out[out.length - 1] += ', ' + p; else out.push(p);
  }
  // 주어 없이 둘 곳으로 가른 글 — “시ㆍ도위원회에 시ㆍ도 재난방송협의회를 두어야 하고, 필요한 경우 시ㆍ군ㆍ구위원회에 … 둘 수 있다”(재난안전법 제12조②, 2026. 12. 22.)
  return out.flatMap((c) => (LOW_PLACE.test(c) ? c.split(/(?<=(?:두어야|하여야)\s*하고|(?<=[을를]\s)(?:두고|두며)),?\s+(?=[^.]*?(?:시ㆍ군ㆍ구[가-힣]*에|시장ㆍ군수ㆍ구청장\s*소속으로)\s)/) : [c]));
};
// 두는 곳: “시ㆍ도위원회에”, “시ㆍ군ㆍ구위원회에”, “시ㆍ도지사 소속으로”. 두 단위를 나란히 적었으면(“시ㆍ도 및 시ㆍ군ㆍ구에”) 가르지 않는다
const UP_PLACE = /(?:시ㆍ도(?!지사)[가-힣]*에|시ㆍ도지사\s*소속으로)\s/, LOW_PLACE = /(?:시ㆍ군ㆍ구[가-힣]*에|시장ㆍ군수ㆍ구청장\s*소속으로)\s/;
const placeOf = (c) => {
  const up = UP_PLACE.test(c), low = LOW_PLACE.test(c);
  return up === low || /시ㆍ도(?:지사)?\s*(?:및|와|과|또는|ㆍ|,)\s*시(?:장)?ㆍ군/.test(c) ? null : up ? 'up' : 'low';
};
// 주제어로 쓸 만한 말 — 두 글자 말(“전략”, “분석”)·흔한 말은 엉뚱한 “실시할 수 있다”에 걸린다
const topicOk = (w) => w.length >= 3 && !GENERIC.test(w);
// 다른 이름 속 글자에 걸리지 않게 (“센터”가 “아동학대상담센터” 안에, “본부”가 “재난안전본부” 안에)
const wordRe = (w) => '(?<![가-힣])' + escRe(w);
// 절의 주어가 우리 몫이 아닌 기관이면(시·도라면 “시장ㆍ군수ㆍ구청장은”, 단독 “국가는”) 그 절은 우리 몫이 아니다.
// 주어에 우리 단계 말이 하나라도 있으면(“시ㆍ도지사, 시장ㆍ군수ㆍ구청장은”, “국가와 지방자치단체는”) 우리 몫
const otherLevel = (clause, home) => {
  if (!home) return false;
  const subj = clause.match(/^([^.]*?)(?<![있하되없않또])(?:은|는)\s/)?.[1];
  if (subj && /^[\s①-⑳]*국가$/.test(subj)) return true;
  // 교육감이 “설치ㆍ운영할 수 있다”는 교육청 몫 — 시·도가 “설치ㆍ운영하여야 한다”를 고를 수 있게 하지 않는다 (공공기록물법 제11조②, 2026. 12. 16.)
  if (subj && /교육감$/.test(unparen(subj).replace(/\(이하[^)]*$/, '').trim())) return true;
  if (singleTier(home)) return false;
  if (!subj) { const p = placeOf(clause.replace(/·/g, 'ㆍ')); return !!p && (home.level === 'sido') !== (p === 'up'); }
  const lv = wordsLevel(subj.replace(/·/g, 'ㆍ'));
  if (lv?.single) return false;
  // “…시장 또는 군수는”처럼 기초 기관장을 따로 적은 주어도 시·군·구 몫 (wordsLevel은 “시장ㆍ군수” 붙여 쓴 것만 읽는다)
  const up = !!lv?.up, low = !!lv?.low || /(?:^|[ㆍ\s])(?:시장|군수|구청장)(?=[ㆍ\s,]|$)/.test(subj);
  if (!up && !low) return false; // 단계 말이 없는 주어(“위원회는”)는 빼지 않는다
  return home.level === 'sido' ? !up : !low;
};
/** 그 제도를 “둘 수 있다” — words: 주제어(걸러 씀), shorts: 법령이 정한 그 제도의 줄임말(“센터”, “위원회” — 거르지 않음) */
// 괄호를 지우기 전에 “(이하 “○○”라 한다)”의 이름은 그 자리에 남긴다 — “전담하는 기구(이하 “사회보장사무 전담기구”라 한다)를
// 별도로 설치할 수 있다”에서 괄호째 지우면 “설치할 수 있다”가 그 기구 얘기인 줄 모른다 (사회보장급여법 제42조①)
const keepDefined = (t) => String(t).replace(/\(이하\s*["“]([^"”]{2,30})["”]\s*(?:이)?라\s*한다\)/g, ' $1');
// 띄어 쓴 이름도 (“식생활교육위원회” ↔ “식생활 교육 위원회”)
const spaced = (w) => [...w].map(escRe).join('\\s?');
// 나열: “○○ 및 △△”, “○○, 그 밖의 시설”, “○○이나 △△” — 항목은 낱말 셋까지 띄어 써도 된다(“사무국 또는 전담 사무 인력을”, 전남광주특별법 제44조)
const LIST = '(?:\\s*(?:및|와|과|ㆍ|,|또는|이나|나)\\s*(?:그\\s*밖[의에]\\s*)?[가-힣ㆍ]{1,20}(?:\\s[가-힣ㆍ]{1,10}){0,2})*';
// 목적어와 “할 수 있다” 사이: 쉼표·마침표를 넘지 않고, 의무 동사(하여야·두고·설치하되 …)가 끼지 않게
const NOT_DUTY = `(?:${DUTY_AHEAD}[^.,])`;
/**
 * 그 제도를 “둘 수 있다” — words: 주제어(걸러 씀), shorts: 법령이 정한 그 제도의 줄임말(“센터”, “위원회” — 거르지 않음)
 *   목적어  “○○(및 나열)(등)을/를 … 설치·지정·구성할 수 있다”
 *   ~로     “기관 또는 단체를 지역공동주택관리지원센터로 지정할 수 있다”
 *   주어    “○○는 시ㆍ도에 둘 수 있다” — 사이에 다른 목적어(“분과위원회를”)가 없을 때만
 *   부과·징수·실시·시행·체결은 목적어 뒤 40자 안, 사이에 다른 목적어가 없을 때만 (“관리비를 부과함에 있어서는 … 달리 부과할 수 있다”는 아님)
 * 주제어 앞에는 글자가 붙어도 되고(“체험시설” ↔ “안전체험시설”) 뒤에는 나열·조사만(“평생교육진흥원협의회”는 다른 기관), 줄임말은 앞에도 글자가 붙지 않게
 */
// 주제어가 기관 이름의 앞부분일 때 바로 붙는 기관 꼬리 (“지역인적자원개발” + “협의회를 구성할 수 있다”, “재난안전산업진흥” + “시설 및 …단지를”)
// 주제어가 이미 기관 이름이면 붙이지 않는다 — “평생교육진흥원” + “협의회”는 다른 기관
const TAIL = '(?:위원회|협의회|심의회|센터|단지|시설|기구|지원단|추진단|사업단)?';
const INSTITUTION_END = /(?:회|센터|단지|시설|기구|단|원|관|소|금)$/;
// 따로 두는 기관 이름의 꼬리 — “육성지원”(…원)·“사용시설”처럼 일 이름에 붙는 꼬리는 넣지 않는다
const NAMED_BODY = /(?:위원회|협의회|협의체|센터|기구|[가-힣]{2,}단|본부|기금)$/;
// 나열 쉼표: “○○를, △△ 소속으로 □□를 둘 수 있다” — 쉼표 뒤 40자 안에 다음 목적어(을/를)가 오면 넘는다 (건축기본법 제18조)
const OWN = `(?:${NOT_DUTY}|,(?=[^.,]{1,40}?[을를]\\s)){0,80}?${CAN_OWN.source}`;
// 부과·징수 사이의 다른 목적어는 막되, “…을 …로부터·에게 징수”는 같은 구문이다 (폐기물관리법 제6조 “비용을 폐기물을 반입하는 자로부터 징수할 수 있다”)
// 체납 징수(“체납처분의 예에 따라 … 징수”, “강제징수”)는 받을지 고르는 것이 아니다 (주차장법 제9조④·제14조③)
const DO = `(?:(?![을를]\\s(?![^.,]{0,20}?(?:로부터|에게)))(?!체납)${NOT_DUTY}){0,40}?(?<!강제)${CAN_DO.source}`;
const AS_SUBJ = `\\s*(?:은|는)(?:(?![을를]\\s)${NOT_DUTY}){0,60}?(?:둘|설치할|설립할|지정할)\\s*수\\s*있`;
const canOwn = (text, words, shorts = [], home = null) => {
  // 괄호 속 “(이하 “○○”라 한다)”는 지운 글과 이름을 그 자리에 남긴 글을 둘 다 본다 — 원래 이름 뒤 조사도, 괄호에서 붙인 이름도 살리려고
  const variants = [...new Set([unparen(String(text).replace(/\(이하[^()]*\)/g, '')), keepDefined(text)])];
  // “○○기구·○○기관”은 “○○하는 기구”로 풀어 쓰기도 한다 (청소년 기본법 제26조 “청소년육성에 관한 업무를 전담하는 기구를 따로 설치할 수 있다” ↔ “청소년육성 전담기구”)
  const ws = [...words.filter(topicOk).map((w) => {
    const m = w.match(/^([가-힣]{2,})(기구|기관)$/);
    return '(?:' + spaced(w) + (INSTITUTION_END.test(w) ? '' : TAIL) + (m ? `|${escRe(m[1])}하는\\s*${m[2]}` : '') + ')';
  }), ...shorts.map(wordRe)];
  const raws = [...words.filter(topicOk), ...shorts];
  // 낱말마다 세 문형 — 목적어·~로 “둘 수 있다” / 목적어 “부과·징수할 수 있다” / 주어
  // 부과·징수는 “그 ○○을”처럼 앞서 정한 것을 되받으면 아니다 — 주차장법 제9조④ “그 주차요금등을 징수할 수 있다”는 체납 징수
  // (소하천정비법 제22조① “… 채취료 등(이하 “점용료등”이라 한다)을 징수할 수 있다”는 받을지 고르는 것이라 조건)
  const pats = ws.map((w, i) => [re(w + LIST + '\\s*(?:등)?\\s*(?:을|를|으로|로)' + OWN), re('(?<!그\\s)' + w + LIST + '\\s*(?:등)?\\s*(?:을|를)' + DO), re(w + AS_SUBJ),
    // “공영자전거 운영사업(…)을 할 수 있다”, “인사교류를 할 수 있다” — 주제어 바로 뒤의 “을 할 수 있다”만
    // (“시행승인을 할 수 있다”처럼 신청을 받아 해 주는 처분은 제도를 둘지 고르는 것이 아니다)
    ...(/(?:승인|허가|인가|신고|처분|명령|취소|등록|면허)$/.test(raws[i]) ? [] : [re(w + LIST + '\\s*(?:을|를)\\s*할\\s*수\\s*있(?:다|으며|고)')]),
    // “농어촌유학의 활성화를 위하여 행정적ㆍ재정적 지원을 할 수 있다”(인구감소지역법 제22조의2①) — 그 일을 도울지 고르는 것(2026. 12. 25.)
    re('^\\s*[①-⑳]?\\s*(?:국가와\\s*)?지방자치단체는\\s*' + w + '의\\s*활성화를\\s*위하여\\s*(?:행정적ㆍ재정적\\s*)?지원을\\s*할\\s*수\\s*있')]);
  // 세종ㆍ제주는 시ㆍ도지사이기도 하다 — 시ㆍ도지사에게 “하여야 한다”고 한 일이면 “시장ㆍ군수ㆍ구청장은 … 할 수 있다”로 내리지 않는다(녹색건축물 조성 지원법 제28조①, 2026. 12. 22.)
  const lvOf = (c) => wordsLevel((c.match(/^([^.]*?)(?<![있하되없않또])(?:은|는)\s/)?.[1] ?? '').replace(/·/g, 'ㆍ'));
  const upDuty = (v) => !!home && singleTier(home) && subjectClauses(v).some((c) => { const l = lvOf(c); return l?.up && !l.low && !l.single && /하여야|두어야|둔다|설치한다/.test(c) && ws.some((w) => re(w).test(c)); });
  const lowOnly = (c) => { const l = lvOf(c); return !!l && !l.up && !l.single && l.low; };
  // “… 공동으로 설치ㆍ운영할 수 있다”는 함께 둘지를 고르는 것이지 둘지 말지를 고르는 것이 아니다 (공공기록물법 제11조⑤ — ①은 시ㆍ도에 의무, 2026. 12. 16.)
  return variants.some((v) => subjectClauses(v).filter((c) => !otherLevel(c, home) && !(lowOnly(c) && upDuty(v)) && !/공동으로\s*(?:설치|운영|구성|두)/.test(c)).some((c) => pats.some((ps) => ps.some((p) => p.test(c)))));
};
/**
 * 같은 조가 우리 단위에 그 기관을 “둔다ㆍ두어야 한다”고 못 박았는가 — 위임이 임의 기관과 한 문장에 묶였어도 의무다
 *   (재난안전법 제11조⑤ “지역위원회 및 제3항에 따른 안전정책실무조정위원회의 구성과 운영 …” — ①은 안전관리위원회를 “둔다”, 2026. 12. 22.)
 */
// 다만 단서가 우리 단위를 “둘 수 있다”로 풀었으면 의무가 아니다(지속가능발전 기본법 제20조① 단서 “시ㆍ군ㆍ구의 경우에는 … 둘 수 있다”)
const LOW_MAY = /다만,?\s*(?:시ㆍ군ㆍ구|시ㆍ군(?:\s*및\s*|ㆍ)자치구|시장ㆍ군수ㆍ구청장)의\s*경우(?:에는|에)?\s[^.]{0,120}?(?:둘|설치할|구성할)\s*수\s*있다/;
const mustOwn = (text, words, home) => !(home?.level === 'sigungu' && LOW_MAY.test(unparen(text).replace(/·/g, 'ㆍ'))) && [...new Set([unparen(String(text).replace(/\(이하[^()]*\)/g, '')), keepDefined(text)])].some((v) => subjectClauses(v).filter((c) => !otherLevel(c, home) && !/(?:[가-힣]{2,}(?:부|처|청)에|(?<![가-힣])중앙[가-힣]+에|(?:장관|총리|대통령)\s*소속(?:으로)?)\s/.test(c)) // 중앙행정기관에 두는 것은 뺀다
  .some((c) => words.filter((w) => w.length >= 4 && NAMED_BODY.test(w)).some((w) => re(spaced(w) + '\\s*(?:등)?\\s*[을를]\\s[^.,을를]{0,30}?(?:둔다|두고|두며|두어야|설치하여야|구성하여야|설치한다)').test(c))));
/**
 * 그 기관을 통합해 둘 수 있게 한 새 기관 이름 — texts: 법령 묶음 조문
 * “센터와 … 다문화가족지원센터를 통합하여 가족센터를 설치” → [가족센터] (“센터”는 법령이 정한 줄임말, “하나의·새로운”이 끼어도)
 */
export function successorsOf(texts, terms) {
  const ab = shortNames(texts);
  const names = new Set(terms.flatMap((w) => [w, ...(ab.get(w) ?? [])]));
  const out = [];
  for (const t of texts) for (const m of String(t).matchAll(/([가-힣]{2,30})(?:와|과)\s[^.]{0,80}?통합하여\s*(?:하나의\s*|새로운\s*)?([가-힣]{2,30})(?:을|를)\s*설치/g)) if (names.has(m[1])) out.push(m[2]);
  return out;
}
/**
 * 시행령 위임의 근거 본법 조항이 그 기관을 “할 수 있다”고 했는지 — articles: 본법 조문, lawRefs: “조-가지-항”
 * (재난안전법 시행령 제73조의9 지역안전협의회 ← 법 제66조의11⑥ “… 구성ㆍ운영할 수 있다”)
 */
export function baseMayFor(articles, lawRefs, terms, home, sentence = '') {
  // 본법이 정한 줄임말로만 쓴 항도 본다 (“협의회를 구성ㆍ운영할 수 있다”)
  const ab = shortNames(articles.map((a) => a.text));
  const shorts = terms.flatMap((w) => ab.get(w) ?? []);
  // 시행령이 감면(감면대상·감면율)을 조례로 넘겼고, 근거로 든 본법 항이 지자체가 “감면할 수 있다”고 한 항이면 조건부
  const relief = /감면|경감/.test(String(sentence).slice(0, Math.max(0, String(sentence).search(/조례로/))));
  for (const ref of lawRefs ?? []) {
    const [jo, sub, hang] = ref.split('-');
    const art = articles.find((x) => String(x.jo) === jo && String(x.joSub || 0) === sub);
    if (!art) continue;
    const text = hang ? (art.text.split(/(?=[①-⑳])/).find((p) => p.startsWith(String.fromCharCode(0x2460 + Number(hang) - 1))) ?? art.text) : art.text;
    if (canOwn(text, terms, shorts, home)) return true;
    // 기금의 재원ㆍ비율을 넘긴 위임이고 같은 조가 그 기금을 “설치할 수 있다”고 했으면 조건부 (공유재산법 시행령 제10조의4 ← 법 제18조의2②3호, ①이 “설치할 수 있다”, 2026. 12. 24.)
    const funds = terms.filter((w) => /[가-힣]{3,}기금$/.test(w));
    if (hang && funds.length && canOwn(art.text, funds, shorts.filter((w) => /기금$/.test(w)), home) && !mustOwn(art.text, funds, home)) return true;
    if (relief && hang && reliefMay(text)) return true;
  }
  // 시행령이 근거 조항을 적지 않았으면(“지방자치단체에 설치하는 과학기술전문 자문기구 … 의 구성 및 운영에 관한 사항은 … 조례로”, 과학기술기본법 시행령 제9조)
  // 본법에서 그 기관 이름을 그대로 적은 조가 그 기관을 “둘 수 있다”고 했는지 본다 (법 제8조의4① “… 자문기구(이하 “과학기술전문 자문기구”라 한다)를 설치ㆍ운영할 수 있다”).
  // 흔한 꼬리(“자문기구”)만 겹치는 다른 기관에 걸리지 않게, 위임 문장의 기관 이름(띄어쓰기를 지우고 “지방·지역”을 뗀 것, 여섯 글자 이상)이 그 조에 그대로 있어야 한다
  if (!(lawRefs ?? []).length && sentence) {
    const names = [...compact(unparen(sentence)).matchAll(/[가-힣]{2,}?(?:위원회|협의회|심의회|센터|기구|기금|지원단|추진단|사업단)/g)]
      .map((m) => m[0].replace(/^.*?(?:하는|설치한|두는|둔)/, '').replace(/^(?:지방|지역)/, '')).filter((w) => w.length >= 6);
    if (!names.length) return false;
    return articles.some((a) => names.some((w) => compact(a.text).includes(w)) && canOwn(a.text, terms, shorts, home));
  }
  return false;
}
/**
 * 다른 조가 “다음 각 호의 ○○를 두어 운영할 수 있다”며 목록 항목으로 그 기관을 들었는지 — texts: 법령 묶음 조문
 * (건축법 제4조② “… 다음 각 호의 전문위원회를 두어 운영할 수 있다 … 2. 건축민원전문위원회” → 제4조의4 조례 위임은 조건부)
 * “다음 각 호”가 든 머리 문장만, 그 문장에 “하여야”가 없을 때만, 항목이 그 이름으로 시작할 때만 본다
 */
export function listedMay(texts, terms) {
  const names = terms.filter(topicOk);
  if (!names.length) return false;
  return texts.some((t) => String(t).split(/(?=[①-⑳])/).some((p) => {
    const [head, ...items] = p.split(/\n(?=\s*\d+\.\s)/);
    if (!items.length) return false;
    const lead = head.split(/(?<=다\.)\s*/).find((s) => /다음\s*각\s*호/.test(s));
    if (!lead || !CAN_OWN.test(lead) || /하여야|두어야/.test(lead)) return false;
    // 항목이 그 이름 하나여야 (“1. 지역지원센터 운영사업”은 아님)
    return items.some((it) => names.some((w) => re('^\\s*\\d+\\.\\s*' + escRe(w) + '\\s*$').test(unparen(it).split('\n')[0])));
  }));
}
/** 법령이 정한 줄임말: 원래 이름 → [줄임말] (“지역아동보호센터(이하 “센터”라 한다)”) */
// “원래 이름(이하 “줄임말”이라 한다)” — 줄임말 읽기(shortNames)와 “둔다” 확인(mandatedIn)이 같이 쓴다
const DEFINED = /([가-힣ㆍ]{3,})\(이하\s*["“]([^"”]{2,20})["”]\s*(?:이)?라\s*한다\)/g;
// 두 이름 사이에 “제N항에 따른”이 끼어도 (“제1항에 따른 광역환경교육센터 및 제2항에 따른 기초환경교육센터(이하 “지역환경교육센터”라 한다)”, 환경교육법 제25조③)
const PAIR_DEFINED = /([가-힣ㆍ]{3,})\s*(?:및|와|과|또는)\s*(?:제\d+항(?:제\d+호)?에\s*따른\s*)?[가-힣ㆍ]{3,}\(이하\s*["“]([^"”]{2,20})["”]\s*(?:이)?라\s*한다\)/g;
const shortCache = new WeakMap(); // 같은 법령 묶음 조문(배열)은 한 번만 읽는다
const shortNames = (texts) => {
  if (shortCache.has(texts)) return shortCache.get(texts);
  const m = new Map();
  const add = (o, s) => m.set(o, [...new Set([...(m.get(o) ?? []), s])]);
  for (const t of texts) if (String(t).includes('(이하')) {
    for (const x of String(t).matchAll(DEFINED)) add(x[1], x[2]);
    // 묶어 부른 이름: “광역환경교육센터 및 기초환경교육센터(이하 “지역환경교육센터”라 한다)” → 앞 이름도 그 줄임말로
    for (const x of String(t).matchAll(PAIR_DEFINED)) add(x[1], x[2]);
  }
  shortCache.set(texts, m);
  return m;
};
/**
 * 법령이 정의한 기관 줄임말 → 원래 말: “특별자치시장ㆍ특별자치도지사 및 시장ㆍ군수ㆍ구청장(이하 “시장등”이라 한다)”
 * 위임 문장에 “시장등”만 적혀 있어도 어느 단계 사무인지 읽을 수 있게 펼친다
 */
const HEADS_ONLY = /^(?:(?:특별시장|광역시장|특별자치시장|특별자치도지사|도지사|시ㆍ도지사|시장|군수|(?:자치구의\s*)?구청장|시ㆍ군ㆍ구청장|시ㆍ도|시ㆍ군ㆍ구)(?:\s*(?:ㆍ|,|및|또는|와|과)\s*)?)+$/;
function headTerms(law) {
  const defs = new Map();
  // “(이하”가 없는 조문은 건너뛴다 — 정규식이 그 글자를 꼭 요구해 결과는 같고, 글자 범위 {4,90}를 모든 자리에서 맞춰 보는 시간을 던다
  for (const a of law.articles.filter((x) => x.text.includes('(이하'))) {
    for (const m of a.text.matchAll(/([가-힣ㆍ·\s]{4,90})\(이하\s*["“]([^"”]{2,12})["”]\s*(?:이)?라\s*한다\)/g)) {
      const full = m[1].replace(/^.*?(?=(?:특별시|광역시|특별자치|시ㆍ도|도지사|시장|군수|구청장))/, '').trim();
      // 정의 본문이 기관장 낱말과 이음말로만 이뤄진 것만 — “… 시ㆍ도지사 소속 위원회의 위원장(이하 “위원장”…)”의 “위원장”은 기관장 줄임말이 아니다
      if (/(장|지사)(등)?$/.test(m[2]) && !/(위원|사업|의|본부|소|원|센터|회)장(등)?$/.test(m[2]) && HEADS_ONLY.test(full.replace(/·/g, 'ㆍ')) && wordsLevel(full.replace(/·/g, 'ㆍ'))) defs.set(m[2], full);
    }
  }
  // 정의 조항의 “관리청”: “"관리청"이란 해수욕장이 소재한 지역을 관할하는 특별자치도지사 또는 시장ㆍ군수ㆍ구청장(…)을 말한다”
  // (해수욕장법 제20조 “해수욕장협의회를 관리청 소속으로 둔다” — 광역시·도 본청 몫이 아니다)
  for (const a of law.articles.filter((x) => /이란/.test(x.text))) {
    for (const m of a.text.matchAll(/["“]([가-힣]{2,8}청)["”](?:이)?란\s+((?:[^.()]|\([^()]*\)){4,160}?)(?:을|를)\s*말한다/g)) {
      const full = unparen(m[2]).replace(/^.*?(?=(?:특별시|광역시|특별자치|시ㆍ도|도지사|시장|군수|구청장))/, '').trim().replace(/·/g, 'ㆍ');
      if (HEADS_ONLY.test(full) && wordsLevel(full)) defs.set(m[1], full);
    }
  }
  return defs;
}
/** 법령이 넓혀 정의한 기관장 줄임말 — 정의 앞 120자 안에 구청장·도지사가 든 것 (“… 시장ㆍ군수 또는 자치구의 구청장(이하 “시장ㆍ군수”라 한다)”, 온천법 제5조) */
const wideCache = new WeakMap();
function wideHeads(law) {
  if (wideCache.has(law)) return wideCache.get(law);
  const wide = { gu: [], do: [] };
  for (const a of law.articles ?? []) {
    const t = String(a.text).replace(/·/g, 'ㆍ');
    for (let i = t.indexOf('(이하'); i >= 0; i = t.indexOf('(이하', i + 3)) {
      const name = t.slice(i, i + 24).match(/^\(이하\s*["“]([^"”]{2,12})["”]/)?.[1];
      if (!name || !/(?:장|지사|수)(?:등)?$/.test(name)) continue;
      const before = t.slice(Math.max(0, i - 120), i).split(/[()]/).pop();
      if (/구청장/.test(before)) wide.gu.push(name);
      if (/도지사/.test(before)) wide.do.push(name);
    }
  }
  wideCache.set(law, wide);
  return wide;
}
const expandHeads = (t, defs) => (defs.size ? t.replace(new RegExp([...defs.keys()].sort((a, b) => b.length - a.length).map(escRe).join('|'), 'g'), (k) => defs.get(k)) : t);

export function delegations(law, home) {
  // 다른 지역의 설치 특별법(「제주특별자치도 설치 및 …」, 「전북특별자치도 설치 및 …」)은 그 지역 기관에만 — 우리 기관의 “도조례”가 아니다
  const region = (law?.name ?? '').match(/^(\S+(?:특별자치도|특별자치시|통합특별시))\s*설치/)?.[1];
  if (region && home?.org && !home.org.startsWith(region)) return [];
  const out = [];
  const defs = headTerms(law);
  const abbr = shortNames(law.articles.map((a) => a.text));
  // “… 또는 대통령령으로 정하는 시의 시장(이하 “공원녹지기본계획 수립권자”라 한다)” — 시는 대통령령에 든 시만 의무를 진다
  const decreeHeads = law.articles.flatMap((a) => [...a.text.matchAll(/대통령령으로\s*정하는\s*시의\s*시장\(이하\s*["“]([^"”]{2,30})["”]/g)].map((m) => compact(m[1])));
  // 법령이 넓혀 정의한 기관장 줄임말 — 정의 앞부분에 구청장·도지사가 들어 있는 것 (“… 시장ㆍ군수 또는 자치구의 구청장(이하 “시장ㆍ군수”라 한다)”)
  const wide = wideHeads(law);
  for (const a of law.articles) {
    const sentences = a.text.split(/(?<=다\.)\s*|\n/).map((x) => x.trim()).filter(Boolean);
    // 한 조에서 같은 일을 다시 맡기면 첫 항에 묶고, 서로 다른 일만 항으로 나눈다.
    const targets = new Set();
    const byHang = new Map();
    for (const s of delegationSentences(a.text, '규칙')) {
      const ruleForm = !/조례/.test(s) && RULE_MUST.test(s);
      if (!MUST.test(s) && !byOrdinanceDuty(s) && !ruleForm) continue;
      // 조례가 필요한 문장만 (앞 호 글자가 붙어 오는 것을 뗀다)
      const sentence = (s.split('\n').filter((l) => /조례/.test(l)).at(-1) ?? s).trim();
      // 같은 조에서 그 제도 이름이 든 다른 문장 — 단계·조건을 문장에 적지 않았을 때 여기서 읽는다
      const named = topicTerms(a.title, sentence);
      const others = sentences.filter((x) => !x.includes(sentence.slice(0, 30)) && named.some((w) => x.includes(w))
        // “둔다. 다만, 시ㆍ군ㆍ구의 경우에는 … 둘 수 있다” — 단서가 부른 단계는 앞 문장(지방자치단체 모두)의 단계가 아니다(지속가능발전 기본법 제20조①, 2026. 12. 22.)
        && !(LOW_MAY.test(x) && /지방자치단체/.test(sentences[sentences.indexOf(x) - 1] ?? '')));
      // 위임 문장이 “제4항 단서에 따라”처럼 같은 조의 항을 가리키면 단계는 그 항에서 읽는다 — 다른 항의 기관(“시의 부시장, 군의 부군수나 자치구의 부구청장”)은
      // 그 위임의 몫이 아니다 (지방자치법 시행령 제71조⑤ 정무부시장ㆍ정무부지사 명칭). 그 항에 단계 말이 없으면 예전처럼 같은 이름이 든 문장에서
      const refs = refParas(a.text, sentence);
      // (괄호 속 덧붙임 — “(… 특별시장ㆍ광역시장 … 이 도로관리청이 되는 일반국도는 제외한다)” — 은 그 항의 주체가 아니라 빼고 읽는다, 도로법 시행령 제69조①)
      const refText = expandHeads(unparen(refs.join(' ')), defs);
      const ctx = refText && wordsLevel(refText.replace(/[·,]/g, 'ㆍ')) ? refText : expandHeads(others.join(' '), defs);
      if (!levelFits(expandHeads(sentence, defs), home, a.title, ctx)) continue;
      // 교육감·교육청 사무는 교육청 조례 몫 (조례 문장에 “교육감”이 없어도 그 일을 맡은 항의 주어로 가린다)
      if (eduOnly(a.text, sentence)) continue;
      if (sidoOnlyWork(law.name, sentence, home)) continue;
      const merged = mergedCity(sentence);
      if (merged && !(home.level === 'sigungu' ? /시$/.test(home.org) : /통합/.test(home.org))) continue;
      // 가리킨 항의 주어로 나열한 기관장에 도지사가 없고 특별시장·광역시장만 있으면 시·군을 둔 도 본청 몫이 아니고,
      // 구청장(자치구)이 없고 시장·군수만 있으면 자치구 몫이 아니다
      // (주차장법 제9조① “… 특별시장ㆍ광역시장, 시장ㆍ군수 또는 구청장이나 … 수탁자는” — 도지사 없음,
      //  지속가능 교통물류 발전법 제37조② “특별시장ㆍ광역시장ㆍ특별자치시장ㆍ시장 또는 군수는” — 도지사·구청장 없음)
      // (법령이 “시장ㆍ군수”를 “… 시장ㆍ군수 또는 자치구의 구청장(이하 “시장ㆍ군수”라 한다)”처럼 넓혀 정의했으면 그 말에 구청장이 든다 — 온천법 제5조)
      const refHeads = refs.map((p) => expandHeads(subjOf(p), defs)).join(' ').replace(/[·,]/g, 'ㆍ');
      if (refHeads && !/지방자치단체|시ㆍ도/.test(refHeads)) {
        if (home.level === 'sido' && !singleTier(home) && !/(?:특별시|광역시)$/.test(home.org) && /특별시장|광역시장/.test(refHeads) && !(generalDo(home) ? /(?<!특별자치)도지사/ : /도지사/).test(refHeads) // “특별자치도지사”는 도지사가 아니다(여객자동차법 제49조②, 충북, 2026. 12. 25.)
         
          && !wide.do.some((w) => refHeads.includes(w))) continue;
        if (autonomousGu(home) && /(?:^|[ㆍ\s])(?:시장|군수)(?=[ㆍ\s]|$)/.test(refHeads) && !/구청장|자치구/.test(refHeads)
          && !wide.gu.some((w) => refHeads.includes(w))) continue;
      }
      // 주어도 “제N항에 따른”도 없는 위임은 그 법이 정한 설치ㆍ부과 주체로 본다 — 주차장(제7조①ㆍ제12조ㆍ제21조의2①)과 도시교통정비(제5조① “시장(특별시장ㆍ광역시장ㆍ
      // 특별자치시장 및 특별자치도지사를 포함한다)이나 군수”)는 도지사의 일이 아니다. 같은 조에 도지사ㆍ시ㆍ도가 나오면 그대로 둔다 (충북 7건, 2026. 12. 25.)
      if (((generalDo(home) || siGunSpecialDo(home)) && /^주차장법/.test(law.name ?? '') || generalDo(home) && /^도시교통정비\s*촉진법/.test(law.name ?? ''))
        && !/(?<!특별자치)도지사|시ㆍ도(?!로)/.test(a.text.replace(/[·‧]/g, 'ㆍ'))) continue;
      // 위임 문장의 주어가 기관장을 나열했으면 거기 없는 기관의 몫이 아니다 — 국토계획법 제70조①(구청장 없음, 자치구 63곳에 떴다), 수도법 제55조③(구청장 없음ㆍ광역시의 군수 제외),
      // 주차장법 제15조① “특별시장ㆍ광역시장, 시장ㆍ군수 또는 구청장이 설치한 노외주차장의 관리ㆍ운영”(도지사 없음) (2026. 12. 24.)
      const heads = headList(sentence, defs);
      if (heads && !wide.do.concat(wide.gu).some((w) => heads.names.includes(w))) {
        if ((generalDo(home) || siGunSpecialDo(home)) && !/도지사/.test(heads.names)) continue;
        if (generalDo(home) && /특별자치도지사/.test(heads.names) && !/(?<!특별자치)도지사/.test(heads.names)) continue;
        if (autonomousGu(home) && /시장|군수/.test(heads.names) && !/구청장/.test(heads.names)) continue;
        if (metroGun(home) && heads.noMetroGun) continue;
      }
      // “문화관광형시장의 신청절차, 지정대상 및 지정절차 … 조례로”(전통시장법 제13조④) — 같은 조가 시장ㆍ군수ㆍ구청장만 지정하게 했으면 시ㆍ군을 둔 도 몫이 아니다
      const picked = sentence.match(/^[①-⑳]?\s*([가-힣]{4,})의\s[^.]{0,40}?지정절차/)?.[1];
      if (picked && home.level === 'sido' && !singleTier(home) && !/(?:특별시|광역시)$/.test(home.org)
        && new RegExp(`(?:^|[①-⑳]\\s*)시장ㆍ군수ㆍ구청장은\\s[^.]{0,120}?${escRe(picked)}을\\s*지정할\\s*수\\s*있`).test(a.text.replace(/·/g, 'ㆍ'))) continue;
      // 자치구는 도시·군계획조례·건축조례를 두지 않고(광역시·특별시 조례가 정함), “…시 또는 군의 조례”처럼 구를 뺀 위임도 자치구 몫이 아니다
      // (전국 실측: 국토계획법 시행령 제82조·건축법 시행령 제24조·제81조·도시공원법 제12조가 자치구 65곳에 거의 모두 걸림)
      if (autonomousGu(home) && notForGu(sentence)) continue;
      if (home.level === 'sigungu' && /군$/.test(home.org) && notForGun(sentence)) continue;
      // 광역시 관할 군(달성·기장·강화·옹진)은 도시ㆍ군계획에서 빠진다 — 국토계획법 제2조 “시 또는 군(광역시의 관할 구역에 있는 군은 제외한다)”.
      // 그 군의 도시계획은 광역시 도시계획 조례가 정한다 (건축조례는 군도 둔다)
      if (metroGun(home) && /도시ㆍ군계획\s*조례/.test(sentence.replace(/[·,]/g, 'ㆍ'))) continue;
      // 시·군을 둔 강원·전북특별자치도: 단위 나열의 “특별자치도”가 시·군과 나란하면(“…특별자치도ㆍ시 또는 군의 도시ㆍ군계획조례”,
      // “…특별자치도 또는 시의 조례”) 기초가 없는 제주를 뜻한다 — 시·군 몫은 그 시·군이 정한다 (국토계획법 시행령 제82조, 도시공원법 제11조)
      // “특별자치시ㆍ특별자치도의 조례”만 적었어도 같은 조에 시장ㆍ군수가 함께 맡으면 시·군 몫이다 (가축분뇨법 제5조 세부계획)
      if (siGunSpecialDo(home)) {
        const u = unitTokens(sentence.replace(/[·,]/g, 'ㆍ').match(GOV_UNITS)?.[1] ?? '');
        const special = u.some((x) => /^특별자치(?:시|도)$/.test(x)), basic = u.some((x) => /^(?:시|군|시ㆍ군|시ㆍ군ㆍ구)$/.test(x)), anyDo = u.some((x) => /^(?:도|시ㆍ도)$/.test(x));
        const withSiGun = /시장ㆍ군수|시장\s*또는\s*군수/.test(expandHeads(a.text, defs).replace(/[·,]/g, 'ㆍ'));
        if (special && !anyDo && (basic || (u.every((x) => /^특별자치(?:시|도)$/.test(x)) && withSiGun))) continue;
        // “다만, 특별자치시ㆍ특별자치도의 가축분뇨관리세부계획 수립절차에 관하여는 해당 지방자치단체의 조례로” — 조례 앞에 단위가 없어도 문장이 특별자치시·도만 가리키면 같다
        if (!u.length && withSiGun && levelOf(expandHeads(sentence, defs), a.title).single) continue;
      }
      // 건축법령에서 “허가권자”가 정하는 일(맞벽 구역·기준 — 건축법 시행령 제81조)은 시·군을 둔 도의 본청 몫이 아니다.
      // 허가권자는 특별시장·광역시장·특별자치시장·특별자치도지사 또는 시장·군수·구청장 — 도지사는 아니다(도 건축 조례에는 맞벽 조가 없다)
      // “광역시ㆍ특별자치도 또는 시ㆍ군ㆍ구”는 기초가 없는 특별자치도(제주)를 뜻한다 — 시·군을 둔 강원·전북특별자치도 본청에는
      // 어항관리 조례가 없다(어촌ㆍ어항법 제36조 어항관리규정은 강릉시 등 시·군이 둔다)
      if (home.level === 'sido' && !singleTier(home) && /특별자치도$/.test(home.org) && /광역시ㆍ특별자치도\s*또는\s*시ㆍ군ㆍ구/.test(a.text.replace(/[·,]/g, 'ㆍ'))) continue;
      // 주어로 나열한 단위도 같다 — “광역시ㆍ특별자치도 또는 시ㆍ군ㆍ구(자치구를 말한다. …)는 … 조례로 정하여야 한다”(어촌ㆍ어항법 제36조)에 도가 없으면 도 본청 몫이 아니다
      // (“… 해당 시ㆍ도 또는 대도시의 조례로”처럼 조례 앞에 단위를 따로 적었으면 그쪽이 먼저 — 국토계획법 제52조의2⑤)
      if (generalDo(home) && !GOV_UNITS.test(sentence.replace(/[·,]/g, 'ㆍ'))) {
        const para = a.text.replace(/^제\d+조(?:의\d+)?\([^)]*\)\s*/, '').split(/(?=[①-⑳])/).find((h) => h.includes(sentence.slice(-40))) ?? '';
        if (lacksDo(unparen(para).replace(/[·,]/g, 'ㆍ').trim().match(SUBJ_UNITS)?.[1] ?? '')) continue;
      }
      // 공공하수도는 관리청(특별시장·광역시장·특별자치시장·특별자치도지사·시장·군수)의 일 — 「하수도 사용 조례」는 자치구·도에 없다.
      // 하수도법령의 공공하수도 위임(원인자부담금·사용료 등)은 자치구와 시·군을 둔 도 본청 몫이 아니다 (개인하수처리시설 위임은 그대로)
      if (/^하수도법/.test(law.name ?? '') && /공공하수도/.test(a.text) && !/개인하수/.test(a.title + sentence)
        && (autonomousGu(home) || (home.level === 'sido' && !singleTier(home) && !/(?:특별시|광역시)$/.test(home.org)))) continue;
      // (같은 조에 도지사가 직접 나오면 — “시ㆍ도지사가 설치하는 건축민원전문위원회”(제4조의4) — 도 몫으로 둔다)
      if (/^건축법/.test(law.name ?? '') && home.level === 'sido' && !singleTier(home) && !/(?:특별시|광역시)$/.test(home.org)
        && /허가권자/.test(a.text) && !/(?<!특별자치)도지사/.test(a.text)) continue;
      // 조 제목이 단계를 못 박은 경우(“시ㆍ군ㆍ구평생학습관”, “읍ㆍ면ㆍ동 평생학습센터”, “시ㆍ도재난심리회복지원단”) — 단층제는 둘 다 해당
      // 제목이 두 단계를 함께 적었으면(“시ㆍ도 및 시ㆍ군ㆍ구 식생활 교육 위원회”) 못 박은 것이 아니다
      if (!singleTier(home) && !/^시ㆍ도\s*(?:및|와|또는)\s*시ㆍ군/.test(a.title) && (home.level === 'sido' ? /^(시ㆍ군ㆍ구|시ㆍ군|읍ㆍ면ㆍ동)/.test(a.title) : /^(시ㆍ도|광역)/.test(a.title))) continue;
      // 조건이 있을 때만 조례가 필요한 위임:
      //   그 제도를 “둘 수 있다”고 함 (기금·센터·위원회 설치, 통행료 부과 등) — 같은 항, 또는 그 제도 이름이 든 문장에서만 본다
      //   “~하려는 경우에는”, “새로이 도달하게 된 사업에 대하여는”, “~하는 지방자치단체의”처럼 상황이 생겨야 정하는 것
      //   “이 경우 … 조례로 정한다”의 “이 경우”는 앞 문장을 받는 말이라 조건이 아니다
      const hang = a.text.split(/(?=[①-⑳])/).find((h) => h.includes(sentence.slice(0, 40))) ?? sentence;
      const lead = sentence.slice(0, Math.max(0, sentence.search(/(?:조례(?:로|가|에서)|규칙으로)\s*정/))).replace(/^[\s\S]*이\s*경우\s*/, '');
      // 나머지 위임: 조례로 넘긴 절이 “제1항부터 제4항까지에서 규정한 사항 외에 …”, “그 밖에 …”로 시작 — 법령이 핵심을 이미 정했다.
      // 그 기관을 법령이 “둔다”고 못 박지 않았으면 조례가 없어도 공백이 아니다(청소년상담복지센터). 못 박았는지는 법령 묶음 전체를 봐야 해서 runCheckup에서 판단
      // (절 맨 앞만 본다 — “기금의 조성·운용과 그 밖에 필요한 사항은”의 “그 밖에”는 나머지 위임이 아니다). 남더라도 의무 위임은 아니다
      const residualClause = RESIDUAL.test(clauseOf(sentence));
      const terms = clauseTerms(a.title, sentence);
      // 그 제도를 “둘 수 있다”고 한 항 — 문장을 “다.”로 나누면 괄호 속 “…을 말한다.”에서 끊기므로(소방기본법 제5조 소방체험관) 항 단위로 이름 뒤를 본다
      // 법령은 이름을 한 번 적고 “(이하 “센터”라 한다)” 뒤로는 줄임말만 쓴다 — 그 줄임말도 그 제도로 본다
      // 띄어 쓴 조 제목 전체도 그 제도 이름으로 (“생태관광 활성화 전략 수립” → “생태관광 활성화 전략을 수립ㆍ시행할 수 있다”, 자연환경보전법 제41조의2)
      const phrase = /\s/.test(a.title) ? compact(a.title).replace(/(?:의)?(?:수립|설치|운영|지정|조성|구성|설립|관리|지원)(?:등)?$/, '') : '';
      // 조례로 넘긴 이름이 법령이 정한 줄임말·묶음 이름이면 원래 이름들도 (“지역환경교육센터” ← 광역·기초환경교육센터 — “기초환경교육센터를 지정할 수 있다”)
      const base = [...named, ...terms, ...(phrase.length >= 6 ? [phrase] : [])];
      const longs = [...abbr].filter(([o, ss]) => !base.includes(o) && ss.some((s) => base.includes(s))).map(([o]) => o);
      // 위임 문장에 적힌 지정 기관 이름(“제1항에 따른 대체부품인증기관의 지정 절차 …”, 전북특별법 제39조④)도 “지정할 수 있다”를 볼 때 쓴다 (주제어로는 넣지 않는다)
      // 위임 문장이 법령이 정한 줄임말로 적었으면 그 줄임말도 (“시ㆍ도위원회 및 시ㆍ군ㆍ구위원회의 구성과 운영 …”, 식생활교육지원법 제20조④)
      // 다만 위임이 그 기관을 넘어 “… 구성ㆍ운영과 그 밖에 필요한 사항”까지 넘기고 같은 조가 지자체에 “… 하여야 한다”는 일을 지우면,
      // 그 기관을 둘지 고를 수 있어도 조례 자체는 있어야 한다 (지방재정법 제39조 “① 지방자치단체의 장은 … 주민참여예산제도를 마련하여 시행하여야 한다”,
      // “⑤ 주민참여예산기구의 구성ㆍ운영과 그 밖에 필요한 사항은 … 조례로”) — 이때는 위임 문장에서 이름을 더 뽑지 않는다
      const beyond = /(?:과|와)\s*그\s*밖에\s*필요한\s*사항/.test(sentence)
        && /(?:지방자치단체(?:의\s*장)?|시ㆍ도지사|시장|군수|구청장)(?:은|는)\s[^.]{0,300}?하여야\s*한다/.test(unparen(a.text).replace(/·/g, 'ㆍ'));
      const agencies = beyond ? [] : [...String(sentence).matchAll(/([가-힣]{2,}기관)(?=[의을를은는이가에과와\s,ㆍ]|$)/g)].map((m) => m[1]).filter((w) => w.length >= 5 && !GENERIC.test(w) && !base.includes(w));
      const said = beyond ? [] : [...new Set([...abbr.values()].flat())].filter((s) => !COMMON_SHORT.test(s) && s.length >= 3 && /(?:회|센터|기구|기관|단)$/.test(s) && re('(?<![가-힣ㆍ])' + escRe(s) + '(?=[의을를은는이가에과와및\\s,ㆍ]|$)').test(sentence));
      const words = [...base, ...longs, ...agencies], shorts = [...new Set([...words.flatMap((w) => abbr.get(w) ?? []), ...said])];
      const canPara = a.text.split(/(?=[①-⑳])/).some((p) => canOwn(p, words, shorts, home));
      // 같은 항도 그 제도 자체의 “할 수 있다”만 — 주제어도 줄임말도 없는 항(“…을 부과ㆍ징수할 수 있다. 그 기준은 조례로”)은 예전처럼 항 전체로
      // 걸러서 남는 주제어도 줄임말도 없으면(두 글자 주제어뿐) 예전처럼 항 전체로
      const usable = [...words.filter(topicOk), ...shorts];
      const hangCan = usable.some((w) => hang.includes(w)) ? canOwn(hang, words, shorts, home) : CAN.test(hang);
      const residual = residualClause;
      // 나머지 위임인데 같은 조가 그 기관을 “둘 수 있다”고 했으면 법령이 못 박지 않은 것 — 본법을 못 읽었어도 공백이 아니다 (24차 C9 — 「지하수법 시행령」 제40조 지역지하수관리위원회)
      const selfMay = residualClause && (canPara || hangCan);
      // 위임 문장에 적힌 기관을 같은 조가 우리 단위에 “둔다”고 했으면 임의 제도가 아니다
      const stated = [...words, ...shorts].filter((w) => compact(sentence).includes(compact(w)));
      const fixed = !residualClause && mustOwn(a.text, stated.flatMap((w) => [w, ...[...abbr].filter(([, ss]) => ss.includes(w)).map(([o]) => o)]), home);
      const ownMay = !fixed && (canPara || hangCan || others.some((x) => canOwn(x, words, shorts, home)));
      // 임의 제도 — 같은 조가 그 제도 자체를 “설치할 수 있다”·“둘 수 있다”·“지정·운영·지원·조성할 수 있다”로 정한 것 (2026. 12. 2. 사용자 판단)
      // 그 제도를 두지 않았으면 조례가 없어도 된다. 보여 줄 이름은 위임 문장·조 제목에서 잡은 주제어 (옥외광고물법 제6조의2 옥외광고발전기금 꼴)
      const firstName = [...terms, ...named].find(topicOk) ?? null;
      const instName = (firstName && NAMED_BODY.test(firstName) ? null : mayBody(terms, sentence, a.text)) ?? firstName;
      // 주제어에 조사 “의”가 붙어 잡힌 것(“주민자치회의 구성” → 주민자치회의)은 떼어 보여 준다 — 본문에 뗀 이름이 따로 나올 때만
      const mayInst = !residualClause && ownMay && instName && MAY_INST.test(unparen(a.text))
        ? (/의$/.test(instName) && new RegExp(escRe(instName.slice(0, -1)) + '(?:을|를|은|는|이|가|에|\\()').test(a.text) ? instName.slice(0, -1) : instName) : null;
      const optional = residualClause || ownMay
        // “농림축산식품부장관이 정하거나 해당 지방자치단체의 조례로 정한다” — 장관이 정하면 조례가 없어도 된다 (24차 C11, 「김치산업 진흥법 시행령」 제8조)
        || /(?:장관|청장|도지사|시장)이\s*정하거나\s*[^.]{0,40}?조례로/.test(sentence)
        || (MUST.test(sentence) ? /경우|때에는|하려는|새로이|도달|하는\s*지방자치단체/ : /하려는|하고자|필요한\s*경우|필요하다고\s*인정|있는\s*때|때에는|새로이|도달|하는\s*지방자치단체/).test(unparen(lead).replace(TOPIC_CASE, ' '))
        // “○○을 둘 수 있으며, 그 분장사무는 … 규칙(조례)으로 정한다” — 두기로 한 곳만 (행정기구 정원기준 규정 제18조②)
        || /수\s*있(?:으며|고),?\s*(?:그|이)\s/.test(lead)
        // (괄호 속 “(대부기간을 연장한 경우에는 …을 말한다)”의 “경우”는 조건이 아니다 — 초지법 제18조, 2026. 12. 16.)
        // (“조례로 정하는 바에 따라 … 하여야 한다” 꼴은 “…에 해당하게 된 경우에는”처럼 일이 생긴 경우도 의무다 — 지방공무원 교육훈련법 시행령 제35조①)
        // “수도사업자가 지방자치단체이면 그 지방자치단체의 조례로”(수도법 제38조) — 그 일을 맡은 곳만
        || /(?:이|이라)면\s/.test(lead)
        // 위탁받은 자(수탁자)에 관한 위임은 맡기기로 한 곳만 — “직접 관리하거나 … 위탁받은 자(노상주차장관리 수탁자)가 관리한다”(주차장법 제8조)
        || /수탁자|수탁기관|위탁받은/.test(lead)
        // “제1항에 따른 수수료와 진료비는 … 조례로” — 그 앞 항이 지자체·기관이 “… 할 수 있다”고 한 것이면 그 일을 하는 곳만 (지역보건법 제25조, 청년기본법 제26조 포상)
        // (앞 항 주어가 주민·사업자면 지자체는 절차를 정해야 하므로 의무로 둔다 — 지방자치법 “주민은 … 청구할 수 있다”)
        || prevMay(a.text, sentence)
        // “시ㆍ도는 … 보조하거나 융자할 수 있다. 이 경우 보조 또는 융자의 대상 …은 … 조례로 정한다” — 항을 나누지 않았을 뿐 위와 같다(여객자동차법 제50조②, 2026. 12. 22.)
        || sameHangMay(hang, sentence)
        // 조의 주체가 “○○사업자”면 그 사업을 맡은 지자체만 — “①수도사업자는 … 원인자부담금을 …”(수도법 시행령 제65조⑥ 세부기준). 수도사업을 하지 않는 도 본청은 아니다
        // (위임 문장이 “제N항에 따른 비용”처럼 앞 항의 부담금을 가리킬 때만 — 같은 조의 다른 항이 시·도지사 사무를 조례에 맡기면 그대로)
        || (!/(?:시ㆍ도지사|도지사|시장|군수|구청장|지방자치단체의\s*장)(?:은|는)\s/.test(sentence) && /제\d+항/.test(sentence) && /^\s*①?\s*[가-힣]{0,8}사업자(?:는|가)\s[^.]{0,200}?(?:부담하게|징수|부과|요금)/.test(a.text.replace(/^제\d+조(?:의\d+)?\([^)]*\)/, '')))
        // 그 시설·제도를 둔 곳만 — “시장ㆍ군수가 직접 설치하는 터미널을 관리ㆍ운영 …”, “지방자치단체가 … 시행하는 표창제도에 관하여 …”
        // “지방자치단체가 설립한 생물자원관의 … 운영 등에 필요한 사항은 … 조례로”(생물자원관법 제6조④)
        || /직접\s*(?:설치|운영)(?:ㆍ운영)?하는|지방자치단체가\s[^,]{0,40}?(?:(?:시행|실시)하는|(?:설립|설치|조성)한)\s/.test(lead) // “직접 설치ㆍ운영하여야”는 의무
        // “농림축산식품부령 또는 지방자치단체의 조례로 정한다” — 부령이 정하면 조례가 없어도 된다(도시숲법 제22조③, 자동차관리법 제67조⑤)
        // (“국회규칙, 대법원규칙, … 대통령령 또는 지방자치단체의 조례로”는 기관마다 자기 규범으로 — 지자체는 조례가 있어야 한다)
        || /(?<![,ㆍ]\s?)(?:[가-힣]+부령|총리령)\s*또는\s*(?:해당\s*)?(?:지방자치단체의\s*)?조례로/.test(sentence)
        // 같은 항 앞 문장이 지자체가 “… 감면할 수 있다”이고 위임이 그 감면(감면대상·감면율)을 넘긴 것 (반도체특별법 제15조④)
        // (위임 문장이 “제2항에 따른 부담금이 경감되는 …”처럼 그 감면 항을 가리켜도 — 도시교통정비 촉진법 시행령 제24조⑦)
        || (/감면|경감/.test(lead) && (reliefMay(hang.slice(0, Math.max(0, hang.indexOf(sentence.slice(0, 20))))) || refs.some(reliefMay)))
        // “다만, … 도, 구 및 광역시의 군의 경우에는 위원회를 두지 아니할 수 있다” — 우리 단위가 들면 (도시숲법 제13조①)
        || exemptUnit(a.text, sentence, home);
      // 우리 지역에 해당하는지는 현장 사실에 달린 것 — 규칙으로 정하지 않고 담당자가 확인하게 질문을 붙인다 (의무 숫자에는 넣지 않음)
      //   의무 주체가 “대통령령으로 정하는 시의 시장”: 공원녹지기본계획 수립권자(도시공원법 제5조 → 시행령 제4조: 도시·군기본계획을 세워야 하는 시) → 도시녹화계획(제11조)
      //   장관·도지사가 “지정·설정할 수 있다”는 구역의 관할 관리: 농어촌정비법 시행령 제24조 농어촌용수구역 — 지정권자가 정해 해마다 바뀔 수 있다
      const ask = optional ? null
        : home.level === 'sigungu' && decreeHeads.some((d) => compact(a.text).includes(d))
          ? '의무를 지는 “대통령령으로 정하는 시”에 우리 시가 드는지 확인하세요 (예: 도시·군기본계획 수립 대상 시 — 수도권 밖·광역시와 붙지 않은 인구 10만 이하 시는 아님)'
          : /관할\s*구역/.test(sentence) && /(?:장관|시ㆍ도지사|도지사)[^.]{0,80}?(?:지정|설정)할\s*수\s*있/.test(a.text)
            ? '우리 관할에 그 구역이 지정·설정돼 있는지 확인하세요 (장관·도지사가 정하는 것이라 해마다 바뀔 수 있습니다)'
            //   “해당 ○○관리청이 속해 있는 지방자치단체의 조례”: 군·자치구는 그 대상의 관리청인지 확인 (ownerAsk)
            //   “제N항 단서에 규정된 ○○의 범위는 조례로”이고 그 단서가 예외: 예외에 드는 사람·대상이 있는지 확인 (exceptionAsk)
            : merged ?? noSchoolAsk(a.text, sentence, home) ?? ownerAsk(sentence, home) ?? exceptionAsk(a.text, sentence)
              // “제2항에 따라 지정된 지질공원은 … 조례로 정하는 바에 따라 관리ㆍ운영한다”(자연공원법 제36조의3③) — 지정된 것이 있는 곳만
              ?? (!MUST.test(sentence) && /에\s*따라\s*(?:지정|인증|선정|고시)된\s/.test(unparen(lead)) ? '이 위임은 그 대상이 우리 관할에 지정·인증돼 있을 때 필요합니다 — 있는지 확인하세요' : null);
      // 시행령이 근거로 든 본법 조항 (“법 제66조의11제6항에 따라 … 지역안전협의회를 둔다”) — 본법이 “할 수 있다”면 조건부 (runCheckup에서 본다)
      // 위임 문장이 든 항의 참조를 먼저, 없으면 조 전체(지역안전협의회는 ⑪ 위임, 근거 “법 제66조의11제6항”은 ⑨). “같은 법 제N조”는 다른 법이다
      // “법 제8조” 또는 본법 정식 이름 “「건전가정의례의 정착 및 지원에 관한 법률」 제8조” (시행령이 본법을 낫표로 인용하기도 한다)
      const baseName = /시행령$/.test(law.name ?? '') ? law.name.replace(/\s*시행령$/, '') : '';
      const REFS = new RegExp(`(?:(?<![가-힣])(?<!같은\\s?)법${baseName ? `|「${escRe(baseName)}」` : ''})\\s*제(\\d+)조(?:의(\\d+))?(?:제(\\d+)항)?`, 'g');
      const refsIn = (t) => [...new Set([...t.matchAll(REFS)].map((m) => `${m[1]}-${m[2] ?? 0}-${m[3] ?? ''}`))];
      const lawRefs = refsIn(hang).length ? refsIn(hang) : refsIn(a.text);
      // “다만, … 다른 위원회가 … 기능을 수행할 수 있다” — 이름이 달라도 같은 일을 하는 위원회가 있으면 둔 것 (사회복지사법 제3조의2 처우개선위원회)
      const substitutable = /다른\s*위원회[^.]{0,80}?(?:기능|역할|업무)[^.]{0,40}?(?:수행|대신|대행)/.test(a.text);
      // 대상이 있을 때만 필요한 위임 — 등급은 두고 어떤 대상을 맡을 때 필요한지 안내한다 (도로법 제52조③ “그 밖의 도로에 관하여는 해당 도로관리청이 속해 있는 …”)
      const only = optional ? null : onlyForTargets(a.text, sentence);
      // 앞 항을 가리키는 말과 조사만 걷어 낸다. “기준 및 절차”는 한 문장 그대로 한 건이다.
      const mark = hang.match(/[①-⑳]/)?.[0];
      const number = mark ? mark.codePointAt(0) - 0x245f : 0;
      const target = compact(clauseOf(sentence)).split('조례로')[0]
        .replace(/^[①-⑳]/, '').replace(/^제\d+항에따른/, '').replace(/(?:해당)?(?:지방자치단체의|시ㆍ도의|시ㆍ군ㆍ구의)$/, '').replace(/[은는]$/, '');
      if (byHang.has(number) || targets.has(target)) continue;
      targets.add(target);
      const object = residualClause ? null : mayObject(a, sentence, home);
      const item = { ...(MUST.test(sentence) || ruleForm ? {} : { byOrd: true }), jo: a.jo, joSub: a.joSub, label: a.label, title: a.title, sentence: sentence.slice(0, 300), optional, residual, ...(selfMay ? { selfMay } : {}), ...(optional && mayInst ? { mayInst } : {}), ...(only ? { onlyFor: only } : {}), ...(object ? { object } : {}), terms, lawRefs, ...(substitutable ? { substitutable } : {}), ...(ask ? { ask } : {}), ...(ruleForm ? { form: '규칙' } : {}) };
      byHang.set(number, item);
    }
    // 조 안에서 구분할 항 번호가 있어야 기존 보고서와 의견 이력의 열쇠도 서로 달라진다.
    // 첫 항은 조 라벨을 그대로 둔다 — 의견 이력(gapItemId)과 전국 공통 공백 표가 ‘법령|조’로 이어져 있어서다(2026. 12. 12. 리더 검토)
    let first = true;
    // “바에 따라” 꼴(byOrd)을 더해 항이 둘이 되어도 예전 위임의 이름표·항은 그대로 둔다 — 행정기구 정원기준 규정 제9조①이 ② 때문에 ‘항 위임’으로 바뀌지 않게
    const plain = [...byHang.values()].filter((x) => !x.byOrd).length;
    let firstPlain = true;
    for (const [number, item] of byHang) {
      if (number && byHang.size > 1 && (item.byOrd || plain > 1)) {
        item.hang = number;
        // 조 이름표(‘법령|조’)는 예전 위임이 먼저 갖는다 — 바에 따라 꼴은 예전 위임이 있으면 늘 항을 붙인다
        if (item.byOrd ? !(first && !plain) : !firstPlain) item.label += `제${number}항`;
      }
      first = false;
      if (!item.byOrd) firstPlain = false;
      out.push(item);
    }
  }
  return out;
}

/**
 * 관리청이 속한 지자체만 조례로 정하는 위임 — “그 밖의 도로에 관하여는 해당 도로관리청이 속해 있는 지방자치단체의 조례로 정한다”(예: 도로법 제52조③).
 * 군·자치구(광역시 관할 군 포함)가 맡는 것(예: 군도·구도)은 대개 법령이 정한 대상(예: 시행령 제49조 연결허가 대상 — 일반국도·지방도·4차로 이상 도로)에
 * 들지 않아 의무로 단정하지 않고 담당자가 확인하게 한다. 시·광역은 그 대상의 관리청이 되는 일이 흔해 지금처럼 의무로 둔다
 */
function ownerAsk(sentence, home) {
  const m = String(sentence ?? '').replace(/·/g, 'ㆍ').match(AUTHORITY_ORD);
  if (!m || home?.level !== 'sigungu' || !(/군$/.test(home.org) || autonomousGu(home))) return null;
  const name = m[0].match(/(?:해당|그)\s*([가-힣ㆍ]{1,15}(?:청|권자|기관))/)?.[1] ?? '관리청';
  return `우리 기관이 이 위임 대상의 ${name}인지 확인하세요 — 법령은 그 ${name}이 속한 지방자치단체에만 조례를 맡깁니다. 우리가 맡은 것이 법령(시행령 등)이 정한 대상에 들면 조례로 정해야 합니다`;
}
const HEAD_WORD = '(?:특별시장|광역시장|통합특별시장|특별자치시장|특별자치도지사|도지사|시장|군수|(?:자치구의\\s*)?구청장)';
const HEAD_LIST = new RegExp(`^(${HEAD_WORD}(?:\\s*(?:ㆍ|,|및|또는)\\s*${HEAD_WORD})+)\\s*(?:은|는|(?:이|가)\\s*설치한)\\s`);
/** 위임 문장이 기관장 나열로 시작하면 { names, noMetroGun: “광역시의 군수는 제외한다” } — 하나만 적었거나 다른 말이 섞이면 null */
function headList(sentence, defs) {
  const raw = String(sentence).replace(/[·‧]/g, 'ㆍ').replace(/^\s*[①-⑳]?\s*/, '');
  const m = unparen(expandHeads(raw, defs)).match(HEAD_LIST);
  return m ? { names: m[1], noMetroGun: /^[^.]{0,120}?군수\(광역시의\s*군수는\s*제외한다\)/.test(raw) } : null;
}
/** “제2항에 따른 통합교육훈련의 방법 … 관계 시ㆍ도의 조례로”(지방공무원 교육훈련법 제8조④) — 가리킨 항이 “○○을 설치하지 아니한 시ㆍ도의 경우”로 시작하면 그런 곳인지 묻는다 */
function noSchoolAsk(text, sentence, home) {
  if (home?.level !== 'sido') return null;
  const m = refParas(text, sentence).map((p) => String(p).match(/^\s*[①-⑳]?\s*([가-힣]{3,20})(?:을|를)\s*설치하지\s*아니한\s*시[ㆍ·]도의\s*경우/)).find(Boolean);
  return m ? `${m[1]}${josa(m[1], '을', '를')} 두지 않은 시·도나 다른 시·도의 교육을 함께 맡은 시·도에 필요한 위임입니다 — 우리가 해당하는지 확인하세요` : null;
}
/**
 * 통합ㆍ구 폐지로 생긴 시에만 맡긴 위임 — “도농 복합형태의 시, 자치구가 아닌 구를 폐지한 시 또는 2개 이상의 지방자치단체가 하나로 합쳐져 … 된 시에 설치하는 한시기구”
 * (행정기구 정원기준 규정 제32조①). 도ㆍ군ㆍ자치구에는 해당이 없고, 시도 대부분 해당하지 않아 물어본다. 전국 208곳에 떴다(2026. 12. 24. 재검진)
 */
function mergedCity(sentence) {
  return /합쳐져[^.]{0,40}?된\s*시에\s*(?:설치|두)/.test(String(sentence ?? ''))
    ? '통합으로 생긴 시이거나 자치구가 아닌 구를 폐지한 시에만 필요합니다 — 우리 시가 해당하고 그 특례에 따른 한시기구나 한시정원을 두었는지 확인하세요' : null;
}
/** 그 제도 자체를 두는 일을 고를 수 있게 한 말 — 임의 제도 (설치·둘·지정·운영·지원·조성할 수 있다) */
/**
 * “○○위원회를 둘 수 있다”의 그 기관 이름 — 조 제목의 앞 낱말(“지방자치단체에 가장 유리하게 입찰한 자 …”, “아동학대의 예방과 …”)을 제도 이름으로 잡으면
 * 어느 조례에나 나오는 말이라 전국 모두에 ‘확인할 것’으로 떴다(지방계약법 시행령 제42조의3⑤ 243곳, 아동복지법 제22조⑥ 241곳, 2026. 12. 24. 재검진).
 * 위임 문장에 나온 기관 이름 가운데 같은 조가 둘 수 있다고 한 것만. “청소년육성 전담기구”처럼 띄어 쓴 이름은 앞 낱말까지
 */
function mayBody(terms, sentence, text) {
  for (const w of terms) {
    if (w.length < 4 || !NAMED_BODY.test(w) || !sentence.includes(w)) continue;
    const front = sentence.match(new RegExp(`([가-힣]{2,})\\s+${escRe(w)}`))?.[1];
    const name = front && terms.includes(front) ? `${front} ${w}` : w;
    if (new RegExp(`${escRe(name)}(?:\\([^)]*\\))?(?:을|를)\\s[^.]{0,40}?(?:둘|설치|운영|지정|구성)[^.]{0,8}수\\s*있`).test(text)) return name;
  }
  return null;
}
const MAY_INST = /(?:설치|둘|두거나|지정|운영|지원|조성|설립)\S{0,6}\s*수\s*있(?:다|으며|고)/;
/**
 * 위임 대상을 특정 대상으로 좁힌 위임에서 그 대상 이름 — 도로법 제52조
 *   ① “… 고속국도, 자동차전용도로, 그 밖에 대통령령으로 정하는 도로에 … 연결시키려는 경우에는 … 허가를 받아야”
 *   ③ “… 고속국도 및 일반국도(…)에 관하여는 국토교통부령으로 정하고, 그 밖의 도로에 관하여는 해당 도로관리청이 속해 있는 지방자치단체의 조례로”
 *   → [자동차전용도로, 대통령령으로 정하는 도로]. 문장에 대상이 적힌 이 꼴만 본다 (없으면 null)
 */
export function onlyForTargets(text, sentence) {
  const s = String(sentence ?? '').replace(/·/g, 'ㆍ');
  const m = s.match(/그\s*밖의\s*([가-힣]{1,10})에\s*관하여는\s*(?:해당|그)\s*[가-힣ㆍ]{1,15}(?:청|권자|기관)(?:이|가)\s*(?:속해\s*있는|속하는|속한|소속된)/);
  if (!m) return null;
  const noun = m[1];
  // 부령 등에 맡긴 앞쪽 대상(“고속국도 및 일반국도(…)에 관하여는 …으로 정하고”)은 조례 몫이 아니다
  const head = unparen(s.slice(0, m.index));
  const ruled = [...head.matchAll(/([가-힣ㆍ,\s]{2,60}?)에\s*관하여는/g)].flatMap((x) => x[1].split(/\s*(?:및|또는|,|ㆍ)\s*/)).map((w) => w.trim().split(/\s+/).pop()).filter(Boolean);
  const list = unparen(String(text ?? '')).replace(/·/g, 'ㆍ').match(new RegExp(`((?:[가-힣]{2,15}\\s*,\\s*)+)그\\s*밖에\\s*(대통령령|[가-힣]+부령|조례)으로\\s*정하는\\s*${noun}`));
  if (!list) return null;
  const items = list[1].split(/\s*,\s*/).map((w) => w.trim()).filter((w) => w && !ruled.includes(w));
  return [...items, `${list[2]}으로 정하는 ${noun}`];
}
/**
 * 위임 문장이 맡긴 제도의 이름 — 조 제목과 다르고 같은 조가 “지정ㆍ구축할 수 있다”고 한 것만
 * (“제10항에 따른 자동경고발신시스템의 구축ㆍ운영에 필요한 사항은 …” — 조 제목은 “위반 등에 대한 조치”, 옥외광고물법 제10조⑪).
 * 제목 낱말(“위반ㆍ조치”)이 나오는 조례가 있어도 이 이름이 자치법규 어디에도 없으면 정한 것이 아니다. 시장ㆍ군수ㆍ구청장만 할 수 있는 일이면 시ㆍ도 몫이 아니다 (2026. 12. 28.)
 */
export function mayObject(a, sentence, home) {
  const act = '(?:지정|구축|설치|조성)';
  const name = unparen(String(sentence).split(/조례로/)[0]).match(new RegExp(`(?<![가-힣ㆍ])([가-힣]{5,})의\\s*${act}`))?.[1];
  if (!name || GENERIC.test(name) || compact(a.title ?? '').includes(name)) return null;
  const may = new RegExp(`${name}(?:을|를|으로|\\s)[^.]{0,60}?${act}[^.]{0,20}?할\\s*수\\s*있다`);
  // 이름을 “…하는 시스템(이하 “자동경고발신시스템”이라 한다)을”처럼 괄호 속에서만 붙이기도 한다
  const named = String(a.text ?? '').replace(/\(이하\s*["“']([가-힣]+)["”']\s*(?:이)?라\s*한다\)/g, ' $1');
  const paras = unparen(named).replace(/[·‧]/g, 'ㆍ').split(/(?=[①-⑳])/).filter((p) => may.test(p));
  if (!paras.length) return null;
  const low = (p) => /^[①-⑳]?\s*(?:시장ㆍ군수(?:ㆍ구청장|\s*또는\s*(?:자치구의\s*)?구청장)?)(?:은|는)\s/.test(p);
  return home?.level === 'sido' && !singleTier(home) && paras.every(low) ? null : name;
}
/** 대상이 있을 때만 필요한 위임의 안내 — “해당 대상(예: 자동차전용도로)을 관리하는 경우에만 필요합니다 — 관리하지 않으면 해당 없음.” */
export const onlyForText = (targets) => `해당 대상(예: ${targets.join(', ')})을 관리하는 경우에만 필요합니다 — 관리하지 않으면 해당 없음.`;
const josa = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? a : b; };
/** 임의 제도 안내 — 까닭(짧게)과 자세히 */
export const mayInstText = (name) => `임의 제도입니다 — ${name}${josa(name, '을', '를')} 두지 않았으면 조례가 없어도 됩니다.`;
export const MAY_INST_MORE = '두었다면 근거 조례가 있는지 확인하세요.';
/** 임의 제도를 둔 흔적 — 그 제도 이름이 우리 자치법규 본문(nameKey로 띄어쓰기·가운뎃점 지운 글)에 나오는지 */
export const mayInstTrace = (name, texts) => {
  const k = nameKey(name ?? '');
  return k.length >= 3 && (texts ?? []).some((t) => String(t).includes(k));
};
export const mayInstTraceText = (name) => `${name}${josa(name, '이', '가')} 다른 자치법규에 나옵니다 — 근거 조례를 확인하세요`;
/**
 * 단서 예외의 범위를 조례에 맡긴 위임 — “① … 하여서는 아니 된다. 다만, ○○는 예외로 한다. ② 제1항 단서에 규정된 ○○의 범위는 조례로 정한다”(예: 지방공무원법 제58조).
 * 그 예외에 드는 사람·대상이 우리 기관에 있어야 정할 것이 생긴다 — 담당자가 확인하게 한다.
 * 가리킨 단서가 예외(“예외로 한다”·“그러하지 아니하다”)가 아니면(“다만, … 할 수 있다”) 그대로 둔다
 */
function exceptionAsk(text, sentence) {
  // 같은 조의 항만 — “제7조제1항 단서”, 시행령의 “법 제58조제1항 단서”는 다른 조의 단서라 지금 조의 ①을 볼 수 없다
  const m = String(sentence ?? '').replace(/·/g, 'ㆍ').match(/(?<!제\d+조(?:의\d+)?\s*)제(\d+)항\s*단서에\s*(?:규정된|따른)\s*([^.]{1,60}?)의\s*범위(?:는|를)[^.]{0,40}?조례로/);
  if (!m || +m[1] < 1 || +m[1] > 20) return null;
  const mark = String.fromCharCode(0x2460 + +m[1] - 1);
  const para = String(text ?? '').split(/(?=[①-⑳])/).find((p) => p.startsWith(mark)) ?? '';
  if (!/다만,[^.]*?(?:예외로\s*한다|그러하지\s*아니하다)/.test(para)) return null;
  return `제${m[1]}항 단서의 예외(${m[2].trim()})에 해당하는 사람·대상이 우리 기관에 있는지 확인하세요 — 있으면 그 범위를 조례로 정해야 합니다`;
}

/** 광역시·특별시의 자치구 (“대전광역시 유성구”, “전남광주통합특별시 광산구”) — 일반시의 구는 기관이 아니라 여기 오지 않는다 */
const autonomousGu = (home) => home?.level === 'sigungu' && /^\S+(?:특별시|광역시)\s\S+구$/.test(home.org);
/** 광역시 관할 군 (대구광역시 달성군, 부산광역시 기장군 …) */
const metroGun = (home) => home?.level === 'sigungu' && /^\S+광역시\s\S+군$/.test(home.org);
/** 시·군을 둔 특별자치도 (강원·전북) — 제주는 기초가 없다 */
const siGunSpecialDo = (home) => home?.level === 'sido' && !singleTier(home) && /특별자치도$/.test(home.org);
/** 단위 나열 글 → 낱말 목록 (“특별시ㆍ광역시 또는 시ㆍ군ㆍ구” → [특별시, 광역시, 시ㆍ군ㆍ구]) */
const unitTokens = (units) => [...String(units).matchAll(/통합특별시|특별자치시|특별자치도|특별시|광역시|시ㆍ군ㆍ구|시ㆍ군|시ㆍ도|자치구|특례시|도|시|군|구/g)].map((m) => m[0]);
/**
 * “제1항에 따른 …은 … 조례로” — 그 앞 항이 지자체·기관이 “… 할 수 있다”고 한 것인지
 * (“① 지역보건의료기관은 … 수수료와 진료비를 징수할 수 있다 ② 제1항에 따른 수수료와 진료비는 … 조례로 정한다”)
 */
function prevMay(text, sentence) {
  const n = Number(sentence.replace(/^\s*[①-⑳]?\s*/, '').match(/^제(\d+)항(?:\s*(?:및|또는|부터)\s*제\d+항(?:까지)?)?(?:에\s*따른|의)/)?.[1] ?? 0);
  if (!n || n > 20) return false;
  const para = text.split(/(?=[①-⑳])/).find((p) => p.startsWith(String.fromCharCode(0x2460 + n - 1))) ?? '';
  return /(?:지방자치단체(?:의\s*장)?|시ㆍ도지사|시장|군수|구청장|[가-힣]*기관)(?:은|는)\s[^.]{0,300}?할\s*수\s*있다/.test(para.replace(/[·,]/g, 'ㆍ'))
    && !/하여야\s*한다/.test(para);
}
// “검사위원의 수는 시ㆍ도의 경우 7명 이상, 시ㆍ군ㆍ구의 경우 …”(지방자치법 시행령 제83조①)의 “경우”는 조건이 아니라 단위를 나눈 말
const TOPIC_CASE = /(?:시ㆍ도|시ㆍ군ㆍ구|시ㆍ군|자치구|특별시|광역시|특별자치시|특별자치도|[가-힣]{2,}위원회)의\s*경우(?:에는|에)?/g;
/** “이 경우 …”로 시작하는 위임 문장의 바로 앞 문장이 우리 지자체가 “… 할 수 있다”고 한 것인가 */
function sameHangMay(hang, sentence) {
  if (!/^\s*이\s*경우/.test(sentence)) return false;
  const at = hang.indexOf(sentence.trim().slice(0, 40));
  if (at < 1) return false;
  const prev = unparen(hang.slice(0, at)).replace(/·/g, 'ㆍ').trim().split(/(?<=다\.)\s+/).at(-1) ?? '';
  return /수\s*있다\.?$/.test(prev) && !/하여야/.test(prev) && !/^\s*다만/.test(prev)
    && /(?:지방자치단체(?:의\s*장)?|시ㆍ도|시ㆍ도지사|시ㆍ군ㆍ구|시ㆍ군|시장|군수|구청장)(?:은|는)\s/.test(prev);
}
/**
 * 위임 문장이 맨 앞에서 가리키는 같은 조의 항들 — “제1항에 따른”, “제2항 및 제3항에 따른”, “제1항부터 제3항까지에 따른”, “제4항 단서에 따라”
 */
function refParas(text, sentence) {
  const m = String(sentence).replace(/^\s*[①-⑳]?\s*/, '')
    .match(/^제(\d+)항(?:\s*(?:본문|단서))?(?:\s*(및|또는|,|부터)\s*제(\d+)항(?:\s*(?:본문|단서))?(?:까지)?)?(?:의\s*규정)?(?:에\s*따[른라]|의)/);
  if (!m) return [];
  const a = Number(m[1]), b = Number(m[3] ?? a);
  const nums = m[2] === '부터' ? Array.from({ length: Math.max(0, Math.min(b, 20) - a + 1) }, (_, i) => a + i) : [...new Set([a, b])];
  const paras = String(text).split(/(?=[①-⑳])/);
  return nums.filter((n) => n >= 1 && n <= 20).map((n) => paras.find((p) => p.startsWith(String.fromCharCode(0x2460 + n - 1)))).filter(Boolean);
}
/** 항(또는 문장)의 주어 — “① 교육감은 …” → “교육감” (“관리하는 ”의 “는”은 주어 끝이 아니다) */
const subjOf = (p) => unparen(String(p)).replace(/^\s*[①-⑳]?\s*/, '').replace(/·/g, 'ㆍ').match(/^([^.]{0,120}?)(?<![있하되없않또])(?:은|는)\s/)?.[1] ?? '';
/**
 * 교육감 사무 — 위임 문장이 가리키는 항(없으면 ①항)의 주어가 교육감·교육청뿐이면 교육청 조례 몫이다
 * (학원법 제17조 “① 교육감은 … 등록을 말소하거나 …”·“④ 제1항부터 제3항까지에 따른 행정처분의 기준 … 조례로”,
 *  직업교육훈련 촉진법 제7조의4 “① 시ㆍ도교육감은 … 취업전담교사를 둘 수 있다”·“③ … 시ㆍ도의 조례로”,
 *  “시ㆍ도 교육청에 두는 지방공무원 정원의 총수는 … 시ㆍ도의 조례로”). 지자체장이 함께 맡으면 그대로 둔다
 * (평생교육법 제21조 “시ㆍ도교육감 및 시장ㆍ군수ㆍ자치구의 구청장은”)
 */
/**
 * 법률이 시ㆍ도의 일로 못 박은 사무 — 시ㆍ군ㆍ구 몫이 아니다(2026. 12. 24. 전국 판정에서 시ㆍ군ㆍ구에 붙었다)
 *   · 「지방교육자치에 관한 법률」 제2조: 교육ㆍ학예 사무는 시ㆍ도의 사무로 한다 (제40조 특별부과금)
 *   · 「소방기본법」 제3조②④: 소방본부는 시ㆍ도지사 직속이고 소방본부장ㆍ소방서장은 시ㆍ도지사의 지휘를 받는다 (제57조② 과태료).
 *     소방본부를 직접 두는 창원시는 그대로 둔다
 */
export function sidoOnlyWork(lawName, sentence, home) {
  if (home?.level !== 'sigungu') return false;
  if (/^지방교육자치에\s*관한\s*법률/.test(lawName ?? '')) return true;
  return /소방본부장|소방서장/.test(sentence) && !/시장|군수|구청장|지방자치단체의\s*장/.test(sentence) && !/창원시$/.test(home.org ?? '');
}
/**
 * 「지방자치단체의 행정기구와 정원기준 등에 관한 규정」 제13조(시ㆍ군ㆍ구)ㆍ제9조(시ㆍ도) — 실ㆍ국ㆍ과 설치는 조례, 직급과 사무분장은 규칙으로 정한다.
 * 「○○시 행정기구 및 정원 조례」는 “기구설치기준”이라는 말 없이 “… 국을 둔다”고 적어 전국 229곳이 공백으로 나왔다(2026. 12. 24.).
 * 이름만 보지 않고, 실제로 국ㆍ과를 두거나 사무를 나눈 조문이 있을 때만 정한 것으로 본다. 의회 사무기구 조례는 아니다
 * @param ords [{ name, texts: 조마다 띄어쓰기를 지운 글 }]
 */
export function orgSetupCovered(lawName, d, ords) {
  if (!/행정기구와\s*정원기준/.test(lawName ?? '') || ![9, 13].includes(Number(d.jo)) || d.joSub) return false;
  const byRule = /사무분장[^.]*규칙으로\s*정한다/.test(d.sentence);
  if (!byRule && !/설치[^.]*조례로\s*정/.test(d.sentence)) return false;
  return [...ords].some(({ name, texts }) => !/의회/.test(name)
    && (byRule ? /(?:행정기구|기구설치|사무분장|직제).*규칙$/.test(name.replace(/\s+/g, '')) : /(?:행정기구|기구설치|기구및정원).*조례$/.test(name.replace(/\s+/g, '')))
    && (texts ?? []).some((t) => (byRule ? /사무분장|분장사무|분장한다/.test(t) : /(?:국|실|본부|과|담당관|단)(?:을|를)(?:각각)?(?:둔다|두며|두고|설치한다)/.test(t))));
}
const EDU_HEAD = /교육감|교육청|교육장/;
const LOCAL_HEAD = /지방자치단체|시ㆍ도지사|도지사|시장|군수|구청장/;
function eduOnly(text, sentence) {
  const own = subjOf(sentence);
  if (LOCAL_HEAD.test(own)) return false;
  if (EDU_HEAD.test(own)) return true;
  const refs = refParas(text, sentence);
  const paras = refs.length ? refs : [String(text).replace(/^제\d+조(?:의\d+)?\([^)]*\)\s*/, '').split(/(?=[①-⑳])/)[0]];
  const subs = paras.map(subjOf).filter(Boolean);
  return subs.length > 0 && subs.some((s) => EDU_HEAD.test(s)) && !subs.some((s) => LOCAL_HEAD.test(s));
}
/**
 * “다만, 지방자치단체 중 도, 구 및 광역시의 군의 경우에는 위원회를 두지 아니할 수 있다”(도시숲법 제13조①) — 우리 단위가 그 나열에 들면
 * 그 기관을 두지 않아도 되므로 그 기관의 조례 위임은 조건부. 두지 않아도 되는 것(“위원회”)이 위임 문장에 나와야 한다
 */
function exemptUnit(text, sentence, home) {
  if (!home) return false;
  for (const m of unparen(String(text)).replace(/·/g, 'ㆍ').matchAll(/다만,?\s*([^.]{0,80}?)의\s*경우에는\s*([^.]{0,40}?)(?:을|를)\s*(?:두지|설치하지|구성하지)\s*아니할\s*수\s*있다/g)) {
    const obj = m[2].trim().split(/\s+/).pop();
    if (!obj || !compact(sentence).includes(obj)) continue;
    const units = m[1].replace(/^.*?중\s*/, '').replace(/광역시의\s*군/g, '광역시군').split(/\s*(?:,|및|또는|와|과)\s*/).map((s) => s.trim());
    const si = home.level === 'sigungu' && /시$/.test(home.org), gun = home.level === 'sigungu' && /군$/.test(home.org);
    if (units.some((u) => (u === '도' && generalDo(home)) || ((u === '구' || u === '자치구') && autonomousGu(home)) || (u === '광역시군' && metroGun(home))
      || (u === '군' && gun) || (u === '시' && si) || (u === '시ㆍ군' && (si || gun)) || (u === '시ㆍ군ㆍ구' && home.level === 'sigungu') || (u === '시ㆍ도' && home.level === 'sido')
      || ((u === '특별시' || u === '광역시') && home.level === 'sido' && home.org.endsWith(u)))) return true;
  }
  return false;
}
/** 자치구 몫이 아닌 위임: 도시·군계획조례·건축조례, 또는 “조례” 앞 단위 나열에 시·군은 있는데 구·자치구가 없음 */
// “조례” 바로 앞에 나열한 단위 (“특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도 또는 시의 조례” → [특별시, 광역시, 특별자치시, 특별자치도, 시])
function unitsBeforeOrdinance(s) {
  const n = s.replace(/[·,]/g, 'ㆍ');
  const at = n.search(/조례로\s*정/);
  if (at < 0) return [];
  const mod = n.slice(Math.max(0, at - 60), at).match(/((?:(?:시ㆍ도|시ㆍ군ㆍ구|시ㆍ군|자치구|특별자치시|특별자치도|특별시|광역시|도|시|군|구)(?:의)?\s*(?:또는|및|ㆍ)?\s*)+)$/)?.[1] ?? '';
  return [...mod.matchAll(/시ㆍ군ㆍ구|시ㆍ군|시ㆍ도|자치구|특별자치시|특별자치도|특별시|광역시|도|시|군|구/g)].map((m) => m[0]);
}
function notForGu(s) {
  if (/도시ㆍ군계획\s*조례|건축조례/.test(s.replace(/[·,]/g, 'ㆍ'))) return true;
  const units = unitsBeforeOrdinance(s);
  return units.some((u) => u === '시' || u === '군' || u === '시ㆍ군') && !units.some((u) => u === '구' || u === '자치구' || u === '시ㆍ군ㆍ구');
}
/** 군 몫이 아닌 위임: “…특별자치도 또는 시의 조례”처럼 시는 있는데 군이 없음 (도시공원법 제11조 도시녹화계획) */
const notForGun = (s) => { const u = unitsBeforeOrdinance(s); return u.includes('시') && !u.some((x) => x === '군' || x === '시ㆍ군' || x === '시ㆍ군ㆍ구'); };
// 세종·제주는 기초자치단체가 없어 시·도 몫과 시·군·구 몫을 모두 맡는다
const singleTier = (home) => home.level === 'sido' && !home.local;

// 문장 아무 데서나 읽는 단계 말 (한 글자 “도·시·군·구”는 “도시·시설”과 헷갈려 “조례” 바로 앞에서만 읽는다)
const UP_WORDS = /시ㆍ도|특별시|광역시|시ㆍ도지사|(?<![가-힣])도지사/;
const LOW_WORDS = /시ㆍ군ㆍ구|시ㆍ군|자치구|시장ㆍ군수|군수ㆍ구청장|시장\s*또는\s*군수|군수\s*또는\s*구청장/;
const SINGLE_WORDS = /특별자치시|특별자치도/;
function wordsLevel(t) {
  const x = t.replace(/특별자치시|특별자치도/g, '');
  const up = UP_WORDS.test(x), low = LOW_WORDS.test(x);
  if (up || low) return { up, low };
  return SINGLE_WORDS.test(t) ? { single: true } : null;
}

/**
 * 위임 문장이 어느 단계 몫인지 → { up, low } 또는 { single } (특별자치시·도만)
 *   1) “조례” 바로 앞 수식어: “시ㆍ도조례” “시ㆍ군ㆍ구의 조례” “시ㆍ군 또는 광역시 자치구의 조례”(광역시 본청 몫 아님)
 *   2) 그 문장의 단계 말·기관장: “각 시ㆍ도의 … 여건을 고려하여 조례로”, “시장ㆍ군수ㆍ구청장은 … 조례로 정한다”
 *   3) 같은 조에서 그 제도 이름이 든 다른 문장(context): “시ㆍ도에 지방산업입지심의회를 둔다”, “해당 시장등에게 재교부받아”
 *      (법령이 정의한 “시장등”·“시ㆍ도지사” 같은 줄임말은 delegations에서 원래 말로 펼쳐 넘긴다)
 *   4) 조 제목의 “광역”(광역도서관위원회)은 시·도
 *   그 밖(“조례로 정한다”, “해당 지방자치단체의 조례”)은 모든 단계
 */
export function levelOf(s, title = '', context = '') {
  // “도시ㆍ군계획조례”의 “시ㆍ군”은 단계 말이 아니다 — 국토계획법 시행령 제72조②ㆍ제114조가 시ㆍ도에서 빠졌다(2026. 12. 26.)
  const norm = (t) => t.replace(/[·,]/g, 'ㆍ').replace(/도시ㆍ군(?=계획|관리계획|기본계획)/g, '도시').replace(/(?:특별시|광역시)\s*(?:의\s*)?(자치구|군)/g, '$1');
  const n = norm(s);
  const at = n.search(/조례로\s*정/);
  const before = n.slice(Math.max(0, at - 40), at);
  // 조례를 둘 나열해도 앞쪽 단위까지 (“시ㆍ도의 조례 및 시ㆍ군ㆍ구의 조례로”(기초연금법 제25조②), “시ㆍ도 조례 또는 시ㆍ군ㆍ구 조례로”(옥외광고물법 시행령 제32조⑩))
  const mod = before.match(/(?:^|[\s(])((?:(?:시ㆍ도|시ㆍ군ㆍ구|시ㆍ군|자치구|특별자치시|특별자치도|특별시|광역시|도|시|군|구)(?:의)?\s*(?:조례\s*(?=또는|및))?(?:또는|및|ㆍ)?\s*)+)$/)?.[1] ?? '';
  let up = false, low = false, single = false;
  for (const [w] of mod.matchAll(/시ㆍ군ㆍ구|시ㆍ군|시ㆍ도|자치구|특별자치시|특별자치도|특별시|광역시|도|시|군|구/g)) {
    if (/^(특별자치시|특별자치도)$/.test(w)) single = true;
    else if (/^(시ㆍ도|특별시|광역시|도)$/.test(w)) up = true;
    // 한 글자 “시”는 특별시·광역시일 수도 있지만 “시 또는 군의 조례”처럼 군·구와 나란하면 기초 시
    else if (w === '시') { low = true; if (!/(?:^|[\sㆍ])(?:군|구|자치구)(?:의)?(?:\s|$)/.test(mod)) up = true; } else low = true;
  }
  if (up || low) return { up, low };
  if (single) return { single: true };
  // 같은 조에서 읽을 때는 거쳐 가는 기관(“시ㆍ도지사를 거쳐 보건복지부장관에게 제출”)을 뺀다 — 그 일을 맡은 기관이 아니다 (국민영양관리법 제8조①)
  // (“해당 시장등에게 재교부받아야 한다”처럼 받는 기관은 그 일을 하는 기관일 수 있어 그대로 둔다)
  const via = (t) => t.replace(/[가-힣ㆍ]+(?:을|를)\s*거쳐/g, ' ');
  const found = wordsLevel(n) ?? wordsLevel(via(norm(context)));
  // 도시ㆍ군계획조례는 시ㆍ군도 둔다(“…ㆍ시 또는 군의 도시ㆍ군계획조례”) — 기초 몫은 늘 살리고 광역 몫인지만 앞뒤 말로 가린다
  if (/도시(?:ㆍ군)?계획\s*조례/.test(n)) return { up: found?.up ?? true, low: true };
  if (found) return found;
  if (/광역/.test(title)) return { up: true, low: false };
  return { up: true, low: true };
}
// “…시 또는 군의 도시ㆍ군계획조례로”(국토계획법 시행령 제82조)처럼 조례 앞에 그 조례의 종류가 붙어도 단위 나열로 읽는다
const GOV_UNITS = /((?:(?:특별시|광역시|특별자치시|특별자치도|통합특별시|시ㆍ도|시ㆍ군ㆍ구|시ㆍ군|자치구|특례시|도|시|군|구)(?:\([^()]*\))?(?:\s*(?:ㆍ|또는|및)\s*(?:인구\s*\d+만\s*명?\s*이상의\s*)?)?)+)(?:의)?\s*(?:도시ㆍ군계획|건축)?\s*조례로\s*정/;
// 문장 주어로 나열한 단위: “광역시ㆍ특별자치도 또는 시ㆍ군ㆍ구는 … 조례로 정하여야 한다”(어촌ㆍ어항법 제36조)
const SUBJ_UNITS = /^(?:[①-⑳]\s*)?((?:(?:특별시|광역시|특별자치시|특별자치도|시ㆍ도|시ㆍ군ㆍ구|시ㆍ군|자치구|도|시|군|구)(?:\s*(?:ㆍ|또는|및)\s*)?)+)(?:은|는)\s/;
// 단위 나열에 광역 단위는 있는데 도(시ㆍ도)가 없음 — 일반 도 본청 몫이 아니다
const lacksDo = (units) => /특별시|광역시|특별자치시|특별자치도/.test(units) && !/시ㆍ도|(?:^|[ㆍ\s])도(?![가-힣])/.test(units);
const generalDo = (home) => home.level === 'sido' && !/(?:특별시|광역시|특별자치시|특별자치도)$/.test(home.org);
function levelFits(s, home, title, context = '') {
  const l = levelOf(s, title, context);
  // “특별자치시ㆍ특별자치도의 조례”는 세종·제주만이 아니라 시·군을 둔 강원·전북특별자치도 본청에도 해당한다
  if (l.single) return home.level === 'sido' && /특별자치(시|도)$/.test(home.org);
  // 광역 단위를 나열했는데 우리 단위가 없으면 우리 몫이 아니다 — 제주(자치구 없음)에 “자치구 조정교부금 … 특별시ㆍ광역시의 조례로”(지방재정법 시행령 제36조의2),
  // 대전에 “특별시의 조례로”(지방세기본법 제10조, 서울 자치구 재산세 공동과세). 묶음 말(시ㆍ도)과, 단층제는 기초 몫(시ㆍ군ㆍ구·시·군)도 우리 단위로 본다
  if (home.level === 'sido' && !generalDo(home)) {
    const u = unitTokens(s.replace(/[·,]/g, 'ㆍ').match(GOV_UNITS)?.[1] ?? '');
    const own = singleTier(home)
      ? ['특별자치시', '특별자치도', '시ㆍ도', /특별자치도$/.test(home.org) ? '도' : '시', '시ㆍ군ㆍ구', '시ㆍ군', '시', '군'] // 제주특별법은 “도조례로”
      // 「전남광주통합특별시 설치를 위한 특별법」 제11조①: 다른 법령의 “광역시 또는 도”에 통합특별시를 포함 — “특별시”는 포함하지 않는다
      : /통합특별시$/.test(home.org) ? ['통합특별시', '광역시', '도', '시ㆍ도', '시']
        : /특별자치도$/.test(home.org) ? ['특별자치도', '도', '시ㆍ도']
          : [home.org.match(/(특별시|광역시)$/)?.[1], '시ㆍ도', '시'].filter(Boolean);
    if (u.some((x) => /^(?:통합특별시|특별자치시|특별자치도|특별시|광역시|시ㆍ도|도)$/.test(x)) && !u.some((x) => own.includes(x))) return false;
  }
  if (singleTier(home)) return true;
  // 일반 도(경기도·충청북도 …)는 “특별시ㆍ광역시ㆍ특별자치시ㆍ특별자치도 또는 시의 조례”처럼 단위를 나열하면서 도를 뺀 위임의 몫이 아니다 (도시공원법 제11조④)
  // (“…특별자치시ㆍ도(특별자치도를 포함한다) 또는 … 시”, “시ㆍ도 또는 특례시”처럼 도가 들어 있으면 그대로)
  // “조례” 바로 앞에 나열한 단위만 (괄호 덧붙임·“인구 50만명 이상의”는 넘는다, “특별시장”처럼 장은 단위가 아니다)
  if (generalDo(home) && lacksDo(s.replace(/[·,]/g, 'ㆍ').match(GOV_UNITS)?.[1] ?? '')) return false;
  return home.level === 'sido' ? l.up : l.low;
}

/**
 * 위임 공백을 지울 주제어 — 우리 자치법규 어딘가에 나오면 “이미 정한 것”으로 본다.
 *   조 제목에서: “지역문화진흥기금의 조성” → [지역문화진흥기금], “시ㆍ도지정문화유산의 지정” → [지정문화유산]
 *   위임 문장에서 제도 이름: “○○위원회”, “○○센터”, “○○기금”
 * “위원회”·“수수료”처럼 어디에나 있는 말은 주제어로 쓰지 않는다 (공백이 늘 지워진다).
 */
const GENERIC = /^(설치|운영|설립|구성|지정|관리|지원|등|사항|기준|절차|방법|범위|조성|위임|위탁|기능|업무|시행|실시|제정|조례|의|및|위원회|협의회|심의회|수수료|사용료|기금|센터|과태료|보조금|지원금|포상|시설|사업|계획|공무원|직원|정원|보수|수당|비용|징수|부과|감면|면제|대상|종류|자격|요건|신청|승인|허가|신고|보고|협약|교육|평가|점검|조사|위원|임기|회의|운용|용도|조직|위임규정|시행규정|보칙)$/; // “위임규정”·“보칙”은 제목일 뿐 — 그 법을 근거로 삼은 조례가 있는지(implementing)로 본다
export const topicTerms = (title, sentence = '') => {
  // “⑤ 아동학대전담공무원은 … 자격을 가진 사람으로 하고 그 임용 등에 필요한 사항은 … 조례로” — 맡긴 것은 그 공무원의 임용이지
  //   조 제목(“아동학대의 예방과 방지 의무”)이 아니다. 제목 낱말로 찾으면 아동학대를 말하는 아무 조례나 덮은 것이 된다(아동복지법 제22조⑤, 2026. 12. 28.)
  const officer = /조례/.test(sentence) && String(sentence).match(/(?:^|[①-⑳\s])([가-힣]{2,}전담공무원)(?:은|는|의)\s/)?.[1];
  if (officer) return [officer];
  const fromTitle = String(title ?? '').replace(/^(?:시ㆍ도|시ㆍ군ㆍ자치구|시ㆍ군ㆍ구|시ㆍ군|읍ㆍ면ㆍ동)\s*/, '') // “시ㆍ군ㆍ자치구평생교육협의회” → 평생교육협의회
    .split(/\s+|ㆍ|및|·/).map((w) => (/회의$/.test(w) && !/(위원|협의|심의|자문|연합|협)회의$/.test(w) ? w : w.replace(/(안에서의|안에서|에서의|에서|안의|의|에|과|와|을|를|등)$/, ''))).filter((w) => w.length >= 2 && !GENERIC.test(w)); // “용도지구안에서의” → 용도지구, “지역대책본부회의”의 “의”는 조사가 아니다
  const fromSentence = [...String(sentence).matchAll(/([가-힣]{2,}(?:위원회|협의회|심의회|센터|기금|지원단|추진단|사업단))(?=[의을를은는이가에과와\s,ㆍ]|$)/g)]
    .map((m) => m[1].replace(/^(?:시ㆍ도|시ㆍ군ㆍ자치구|시ㆍ군ㆍ구|시ㆍ군)/, '')).filter((w) => w.length >= 4 && !GENERIC.test(w));
  return [...new Set([...fromTitle, ...fromSentence])];
};
/** 조례로 넘긴 절 (“…두며, 위원회의 구성ㆍ운영에 필요한 사항은 조례로 정한다”에서 쉼표 뒤) */
const clauseOf = (sentence) => String(sentence).split(/(?<=(?:하고|하며|이고|두며|두고)),\s*/).find((p) => /조례로/.test(p)) ?? String(sentence);
// 나머지 위임의 머리말 — 절 맨 앞(항 번호 다음)에 오고, 그 뒤가 “… 필요한·관한 (세부·구체적인) 사항”일 때만
// (“제1항에서 정한 사항 외에 지역지원센터를 설치하여야 하고 …”처럼 사이에 다른 의무가 끼면 아니다. “설치, 운영 및 관리에”처럼 쉼표는 넘는다)
const RESIDUAL = /^[\s①-⑳]*(?:[^.]{0,50}?(?:규정|정)(?:한|된|하는)\s*(?:사항|것)\s*(?:외|이외)에|그\s*밖(?:에|의))(?:(?!하여야|두어야|하고|하며|한다)[^.])*?(?:필요한|관한)\s*(?:(?:세부|구체)(?:적인|적)?\s*)?사항/;
/**
 * 법령이 그 기관을 “둔다”고 못 박았는지 — 나머지 위임을 남길지 판단할 때. texts: 법령 묶음(본법·시행령)의 조문
 * 괄호(“(이하 “발전위원회”라 한다)”, “(… 말한다. 이하 같다)”)는 지우고 보고, 줄임말·표기 변형(의정비심의회 ↔ 의정비심의위원회)도 함께 본다
 */
const MANDATE = /(?:둔다|두며|두어야|설치한다|설치하여야|설치해야|설치하되|설치ㆍ운영한다|설치ㆍ운영하여야|설치ㆍ운영해야|설립한다|설립하여야|조성한다|조성하여야|구성ㆍ운영한다|구성ㆍ운영하여야)/;
// 줄임말로 쓰면 다른 기관과 겹치는 흔한 말 — “(이하 “위원회”라 한다)”는 법령마다 1,000곳이 넘는다
const COMMON_SHORT = /^(?:위원회|센터|기금|심의회|협의회|지원단|추진단|사업단|회계|특별회계|기관|법인|재단|공단|공사)$/;
export function mandatedIn(texts, terms) {
  const full = new Map(); // 줄임말 → 원래 이름
  for (const t of texts) if (t.includes('(이하')) for (const m of t.matchAll(DEFINED)) full.set(m[2], m[1]);
  // 기관 이름만 — 조사가 붙은 제목 낱말(“관한”, “등에”)·흔한 말·두 글자 말은 엉뚱한 기관 문장에 걸린다
  const ok = (w) => w.length >= 3 && !GENERIC.test(w) && !COMMON_SHORT.test(w) && !/(?:관한|등에|에서|으로|에게|하는|하여)$/.test(w);
  // 표기 변형은 “심의회 ↔ 심의위원회”만 — “지역”·“지방”을 떼면 “지역진흥위원회”가 “중앙진흥위원회를 둔다”에 걸린다(조례 대조에서만 뗀다)
  const variants = (w) => [w, ...(/(심의|협의)회$/.test(w) ? [w.replace(/회$/, '위원회')] : [])];
  let names = [...new Set(terms.filter(ok).flatMap((w) => [...variants(w), ...(full.has(w) ? [full.get(w)] : []),
    ...[...full].filter(([, f]) => f === w).map(([s]) => s)]))].filter(ok);
  // 주제어가 “공단”·“재단”뿐인 조(“공단의 설립”)는 그 말로라도 본다
  if (!names.length) names = terms.filter((w) => w.length >= 2 && !GENERIC.test(w) && !/(?:관한|등에)$/.test(w));
  // 주어가 바뀌는 곳에서 나눈 절마다, 그 기관을 두는 문장인지:
  //   목적어 “○○(및 △△)을/를 … 둔다·설치하여야 한다”, 주어 “○○은 … 소속으로 둔다”
  //   사이에 “할 수 있”이 끼면 아니다(“○○을 둘 수 있으며, 위원회에 위원장 1명을 둔다”).
  //   “○○에는 장 1명을 두고”, “○○의 업무를 지원하기 위하여 지원단을 둔다”는 그 기관을 두는 문장이 아니다.
  //   같은 조문에 다른 단계의 “둘 수 있다”가 있어도(“시ㆍ도에 둔다 … 시ㆍ군ㆍ구에 둘 수 있다”) 둔다는 문장이 있으면 둔 것으로 본다
  const clauses = texts.flatMap((t) => subjectClauses(t));
  const LIST = '(?:\\s*(?:및|와|과|ㆍ|,)\\s*[가-힣ㆍ]{2,30})*';
  const GAP = '(?:(?!수\\s*있)[^.,])*?';
  // 이름 앞에 다른 글자가 붙지 않게 (“시ㆍ도문해교육센터”가 “국가문해교육센터를 둔다”에, “본부”가 “재난안전본부를 둔다”에 걸리지 않게)
  //   단계 머리말(“시ㆍ도문해교육센터”)은 붙어도 된다
  const at = (w) => '(?:(?<![가-힣])|(?<=시ㆍ도|시ㆍ군ㆍ구|시ㆍ군))' + escRe(w);
  return names.some((w) => {
    const obj = re(at(w) + LIST + '\\s*(?:을|를)' + GAP + MANDATE.source), subj = re(at(w) + '\\s*(?:은|는)' + GAP + '(?:둔다|설치한다|설립한다)');
    return clauses.some((c) => obj.test(c) || subj.test(c));
  });
}
/**
 * 한 문장에 위임이 둘 붙은 경우 조례로 넘긴 쪽의 주제어만 — 「소방기본법」 제5조
 * “소방박물관의 … 사항은 행정안전부령으로 정하고, 소방체험관의 … 사항은 … 시ㆍ도의 조례로 정한다” → [소방체험관]
 */
export const clauseTerms = (title, sentence) => {
  const clause = clauseOf(sentence);
  if (clause === String(sentence)) return topicTerms(title, sentence);
  const t = topicTerms(title, clause);
  const inClause = t.filter((w) => compact(clause).includes(w));
  if (inClause.length) return inClause;
  const subj = clause.match(/([가-힣]{3,})의\s*(?:설립|설치|운영|조성|구성|지정|관리)/)?.[1];
  return subj && !GENERIC.test(subj) ? [subj] : t;
};
/**
 * 위원회 이름 사이에 말이 끼어든 것 — 이름 핵심(8글자 이상)을 앞·뒤 두 토막(각 4글자 이상)으로 나눠, 두 토막이 순서대로
 * 짧은 말(10~12자 안)만 끼고 한 위원회 이름 안에 있는지. t는 띄어쓰기를 지운 글 (24차 C10: 지역혁신중심 대학지원체계(RISE) 위원회)
 */
export function splitBodyMatch(w, t) {
  const m = compact(w).match(/^(.+?)(위원회|협의회)$/);
  if (!m || m[1].length < 8) return false;
  for (let i = 4; i <= m[1].length - 4; i++) {
    if (re(`${escRe(m[1].slice(0, i))}[^.]{0,10}?${escRe(m[1].slice(i))}[^.]{0,12}?${m[2]}`).test(t)) return true;
  }
  return false;
}
// “지방성별영향평가위원회”가 우리 조례에는 “성별영향평가위원회”로, “대한민국체육상”은 “체육상”으로 적히기도 한다
// “의정비심의회”는 “의정비심의위원회”로 두기도 한다
const termVariants = (w) => [w, ...(/^(지방|지역)/.test(w) && w.length >= 6 ? [w.replace(/^(지방|지역)/, '')] : []), ...(/^대한민국/.test(w) && w.length >= 6 ? [w.replace(/^대한민국/, '')] : []),
  ...(/(심의|협의)회$/.test(w) ? [w.replace(/회$/, '위원회')] : []),
  // “지방도시교통사업특별회계” → 「대전광역시 교통사업특별회계 설치 조례」 — 특별회계·기금은 앞의 지역 말(지방·도시·광역)을 떼고도 (24차 C10)
  ...(/^(?:지방|지역)?(?:도시|광역)[가-힣]{4,}(?:특별회계|기금)$/.test(w) ? [w.replace(/^(?:지방|지역)?(?:도시|광역)/, '')] : []),
  // 문화유산위원회·자연유산위원회는 「국가유산기본법」에 따라 국가유산위원회로 묶어 두기도 한다 (부산·서울)
  ...(/^(?:시ㆍ도)?(?:문화|자연)유산위원회$/.test(w) ? ['국가유산위원회'] : []),
  // 시·군·구 평생학습관을 “평생학습센터”로, 평생교육협의회를 “평생학습협의회”로 부르는 곳이 많다 (안양시 「평생학습센터 등 설치 및 운영 조례」)
  // (“동 평생학습센터”처럼 읍·면·동 센터는 시·군·구 평생학습관이 아니다 — 아래 coveredBy에서 앞 글자를 본다. 평생교육원·평생학습원으로 두기도 한다(노원구))
  ...(/평생학습관$/.test(w) ? ['평생학습센터', '평생교육원', '평생학습원'].map((x) => w.replace(/평생학습관$/, x)) : []),
  ...(/평생교육협의회$/.test(w) ? [w.replace(/평생교육협의회$/, '평생학습협의회')] : []),
  // “농어촌용수구역”을 조례는 “농촌용수구역”으로 — 농어촌·농어업·농어민은 농/어 한쪽으로도 (진천·김제·천안 「농촌용수구역 관리 조례」)
  ...(/농어(?:촌|업|민)/.test(w) ? [w.replace(/농어(촌|업|민)/, '농$1'), w.replace(/농어(촌|업|민)/, '어$1')] : []),
  // “○○기구”는 실제 조직 이름(“○○단”·“○○본부”)으로 두기도 한다 (제주 자치경찰기구 → 자치경찰단)
  ...(/^[가-힣]{3,}기구$/.test(w) && !/자문기구$/.test(w) ? ['단', '본부'].map((x) => w.replace(/기구$/, x)) : [])];
/**
 * 주제어가 자치법규 글에 있나 — 시·군·구 평생학습관을 바꿔 부른 “평생학습센터”(hall)는 앞에 동·읍·면·권역이 붙은 것(읍·면·동 센터)은 빼고 본다
 * (읍·면·동 평생학습센터 위임 자체를 찾을 때는 그대로)
 */
const coveredBy = (t, k, hall = false) => (hall ? new RegExp(`(?<!동|읍|면|권역)${escRe(k)}`).test(t) : t.includes(k));
/**
 * 안내에 보기로 들 조례 하나 — 제명에 그 법령의 이름(「주차장법」→주차장)이 든 것, 목적 조에서 근거로 든 것 차례로 고른다.
 * 처음 나온 것을 들어 「주차장법」 제17조에 「고성군 건축 조례」를 확인하라고 하던 것(2026. 12. 24.)
 */
export function bestCiting(citing, lawName) {
  const stem = nameKey(lawName).replace(/(?:시행령|시행규칙)$/, '').replace(/(?:등)?(?:에관한)?(?:특별법|기본법|법률|법|규정)$/, '');
  const score = ({ ord, c }) => (stem.length >= 2 && nameKey(ord.name).includes(stem) ? 4 : 0) + (isPurposeArticle(c.article) ? 2 : 0) + (/특별회계|기금/.test(ord.name) ? 0 : 1);
  return citing.reduce((best, x) => (!best || score(x) > score(best) ? x : best), null);
}
// 법이 붙인 두루 이름(“지역위원회”)을 조례는 제 이름으로 둔다 — 「재난 및 안전관리 기본법」 제11조⑤의 지역위원회는 안전관리위원회(①)이고, 실무조정위원회(③)는 “둘 수 있다”
// (태백시·고양시 「안전관리위원회 운영 조례」 제1조가 제11조를 들고 실무위원회까지 정했는데 공백이라 하던 것, 전국 약 100곳, 2026. 12. 24.)
// 옥외광고발전기금(옥외광고물법 제6조의2)은 옛 이름 옥외광고정비기금 조례로 남아 있는 곳이 많다
const LOCAL_NAME = { 재난및안전관리기본법: { '11-0': '안전관리위원회' }, 옥외광고물등의관리와옥외광고산업진흥에관한법률: { '6-2': '옥외광고정비기금' } };
/** “인구 50만명 이상의 시의 조례로 정한다”(자동차관리법 제53조③) — 인구 자료가 없어 빼지 않고 조건을 적는다. 도·광역시·군·자치구에는 붙이지 않는다 (삼척시·태백시 등 32곳, 2026. 12. 24.) */
export const bigCityOnly = (sentence, org) => /시$/.test(org ?? '') && !/(?:특별|광역|특별자치|통합특별)시$/.test(org) && /인구\s*50만\s*명?\s*이상(?:인|의)\s*시의\s*조례/.test(sentence ?? '');
/** 위임을 정한 조례인가 — 그 조를 인용한 조례의 제명이나 인용한 조의 제목에 제 이름의 기관이 든 것 (민관협력위원회는 다른 기관이다) */
export function localNamed(lawName, d, ordName, head = '') {
  const name = LOCAL_NAME[nameKey(lawName)]?.[`${d.jo}-${d.joSub || 0}`];
  return !!name && [ordName, head].some((t) => nameKey(t ?? '').includes(name));
}
/**
 * 여비 가산징수의 절차(「지방공무원 수당 등에 관한 규정」 제18조의8②)는 여비 조례가 정한다 — 국외출장 규칙이 그 조를 인용했다고 그 규칙을 확인하라 하던 것(전국 100여 곳, 2026. 12. 24.)
 * 절차(고지·통지·납부기한)까지 있으면 done, 5배 가산만 있으면 그 조를 짚어 확인할 것으로 둔다 (춘천·태백·정선 여비 조례는 가산만 정함)
 * @param {{name: string, arts: string[], heads: [string, string][]}[]} ords
 */
export function travelPenalty(lawName, d, ords) {
  if (nameKey(lawName) !== '지방공무원수당등에관한규정' || d.jo !== 18 || d.joSub !== 8) return null;
  const hits = ords.filter((o) => /여비.*조례$/.test(nameKey(o.name)))
    .flatMap((o) => o.arts.map((t, i) => ({ ordinance: o.name, article: o.heads[i]?.[0] ?? '', text: nameKey(t) })).filter((x) => /가산(?:하여)?징수/.test(x.text)));
  if (!hits.length) return null;
  const full = hits.find((x) => /절차|고지|통지|통보|납부기한|납입기한/.test(x.text));
  const { ordinance, article } = full ?? hits[0];
  return { done: !!full, ordinance, article };
}
const isPurposeArticle = (a) => a?.label === '제1조' || /^목적$/.test(a?.title ?? '');

/**
 * 다른 이름으로 둔 기구 찾기 — 위원회·센터·기금 이름의 핵심어 (2026. 11. 측정: 유산위원회, 행복학습센터)
 *   “시ㆍ도문화유산위원회”·“시ㆍ도자연유산위원회” → 유산위원회 (「국가유산기본법」에 따라 묶어 둔 “경기도유산위원회”)
 *   “읍ㆍ면ㆍ동 평생학습센터” → 학습센터 (“행복학습센터”, “주민자치학습센터”)
 * 핵심어는 기구 종류 말(위원회·센터 …) 바로 앞 두 글자 + 종류 말. 그 두 글자가 어느 기구에나 붙는 말(정책·지원·교육 …)이면
 * 네 글자까지 늘리고(“지방분쟁조정위원회” → 분쟁조정위원회), 늘린 것이 이름 전체면 다른 이름을 찾을 수 없으므로 null
 * (“처우개선위원회” — “개선위원회”로 줄이면 아무 위원회에나 맞는다)
 */
const BODY_KIND = /^(.+?)(위원회|협의회|심의회|센터|기금|지원단|추진단|사업단)$/;
const BODY_HINT = /위원회|협의회|심의회|센터|기금|지원단|추진단|사업단/;
const BODY_COMMON = /^(?:정책|육성|심의|진흥|자문|협의|실천|대응|예방|지원|운영|관리|조정|개선|결정|발전|추진|평가|보상|지정|지도|조성|설치|심사|선정|교육|복지|사업|계획|활동|보호|안전|정비|문화|체육|환경|보건|경제|자치|참여|협력|상담|정보|종합|통합|공동|중앙|지방|지역|광역)$/;
export function bodyCore(term) {
  const m = nameKey(term).match(BODY_KIND);
  if (!m) return null;
  const stem = m[1].replace(/^(?:지방|지역)/, '');
  if (stem.length < 3) return null;
  const wide = BODY_COMMON.test(stem.slice(-2));
  if (wide && stem.length < 5) return null;
  return stem.slice(wide ? -4 : -2) + m[2];
}
/**
 * 자치법규 하나에서 핵심어가 든 기구를 “두는” 곳 — { label, title } 목록 (조 제목에 든 것, 본문에서 정한 것, 조례 이름에만 든 것(label 없음) 순서)
 *   조 제목(“읍ㆍ면 행복학습센터의 운영”), “… 유산위원회(이하 “위원회”라 한다)”, “… 행복학습센터를 설치ㆍ운영할 수 있다”
 *   지나가며 적은 이름(“세계유산위원회의 권고사항을 이행”)과 삭제된 조는 아니다
 * ord: { name, articles: [{ label, title, text }] }
 */
export function otherNameBodies(ord, core) {
  const k = escRe(nameKey(core));
  const out = [];
  const named = nameKey(ord.name ?? '').includes(nameKey(core));
  const set = re(k + '(?:["“”\'‘’]?\\(이하|(?:을|를)(?:둔다|두며|두고|두어|둘수|설치|구성|조성|지정))');
  for (const a of ord.articles ?? []) {
    const text = String(a.text ?? '');
    if (/삭\s*제/.test(text) && compact(text).length < 60) continue;
    const inTitle = nameKey(a.title ?? '').includes(nameKey(core));
    if (inTitle || set.test(nameKey(text))) out.push({ label: a.label ?? '', title: a.title ?? '', inTitle });
  }
  // 그 기구를 두는 조(제목에 이름이 든 조)를 앞에 — “제42조(경기도유산위원회의 설치)”가 그 위원회의 심의를 받게 한 조보다 먼저
  return [...out.filter((x) => x.inTitle), ...out.filter((x) => !x.inTitle), ...(named ? [{ label: '', title: '' }] : [])].map(({ label, title }) => ({ label, title }));
}
// 읍·면·동에 두는 기구 — 위임이 “읍ㆍ면ㆍ동 ○○”일 때 다른 이름의 기구도 읍·면·동에 두는 것인지
const DONG_LEVEL = /읍면동|읍면|동별|각동|동마다|동주민센터|행정복지센터|주민자치센터|주민센터/;
/**
 * 위임받은 기구를 다른 이름으로 두었을 수 있는 우리 자치법규 — { basis, ordinance, article, articleTitle } 또는 null
 *   basis 'purpose': 그 법령을 목적 조에서 근거로 삼은 조례가 핵심어가 든 기구를 둠 (가장 믿을 만함)
 *         'citing' : 그 법령을 인용한 조례가 둠
 *         'level'  : 위임이 “읍ㆍ면ㆍ동 ○○”이고, 읍·면·동에 두는 기구로 정한 다른 조례가 있음
 *         'named'  : 그 법령을 인용하지 않아도 조례 이름에 그 위원회 이름(핵심어)이 들고 그 위원회를 두는 조례 — 목적 조 근거만 있는 후보보다 먼저
 *   그 법령과 이어지지 않는 조례의 비슷한 이름(“영어학습센터”)은 후보로 삼지 않는다.
 * 어느 쪽이든 공백 목록에서 빼지 않고 ‘확인할 것’으로만 낮춘다 — 판단은 사람이 한다
 * ords: [mst, { name, articles }] 묶음, inPurpose·inCiting: (mst) => boolean
 */
export function otherNameCandidate({ terms = [], wording = '', ords = [], inPurpose = () => false, inCiting = () => false } = {}) {
  const cores = [...new Set(terms.map(bodyCore).filter(Boolean))];
  if (!cores.length) return null;
  const dong = /읍ㆍ면ㆍ동|읍ㆍ면/.test(wording);
  const rank = { purpose: 3, named: 3, citing: 2, level: 1 };
  // 조례 이름에 그 위원회·협의회·심의회 이름(핵심어)이 든 것을 갈래와 상관없이 먼저(센터는 갈래가 먼저 — G277 이천), 같은 갈래면 이름에 핵심어나 기구 종류 말(위원회·센터 …)이 든 것을 먼저 — 그 기구를 두려고 만든 조례일 가능성이 크다
  // (2026. 12. 16. 정확도 재측정 G285 세종: 「…자연유산의 보존 및 활용에 관한 조례」보다 「…유산위원회 구성 및 운영에 관한 조례」, 우리 판단)
  const named = (o) => { const n = nameKey(o.name ?? ''); return cores.some((c) => n.includes(nameKey(c))) ? 2 : cores.some((c) => n.includes(c.match(BODY_KIND)?.[2] ?? '\u0000')) ? 1 : 0; };
  const committee = (o) => cores.some((c) => /(?:위원회|협의회|심의회)$/.test(c) && nameKey(o.name ?? '').includes(nameKey(c)));
  let best = null, bestScore = -1;
  for (const [mst, o] of ords) {
    const at = cores.flatMap((c) => otherNameBodies(o, c))[0];
    if (!at) continue;
    const basis = inPurpose(mst) ? 'purpose' : inCiting(mst) ? 'citing'
      : dong && (o.articles ?? []).some((a) => DONG_LEVEL.test(nameKey(`${a.title} ${a.text}`))) ? 'level'
        // 조례 이름에 그 위원회 이름이 든 것(「세종특별자치시 유산위원회 구성 및 운영에 관한 조례」 — 근거는 다른 법 「국가유산기본법」) — 위원회·협의회·심의회만
        // (센터는 “영어학습센터”처럼 이름만 닮은 것이 많아 넣지 않는다)
        : committee(o) ? 'named' : null;
    if (!basis) continue;
    // 조례 이름에 그 기구 이름이 든 것이 갈래보다 먼저 — 세종 유산위원회 조례는 그 법령을 인용한 조례(citing)로 잡혀 목적 조 후보(자연유산 조례)에 밀렸다
    const score = committee(o) ? 100 + rank[basis] : rank[basis] * 10 + named(o);
    if (score > bestScore) { best = { basis, ordinance: o.name, article: at.label, articleTitle: at.title }; bestScore = score; }
    if (score >= 100 + rank.purpose) break;
  }
  return best;
}
/**
 * 다른 이름 후보 안내 — 공백이 아니라고 단정하지 않는다(“정했을 수 있습니다 … 아니면 정비를 검토”)
 * o: { basis, ordinance, article, articleTitle }
 */
export function otherNameAsk(o) {
  const at = `「${o.ordinance}」${o.article ? ` ${o.article}${o.articleTitle ? `(${o.articleTitle})` : ''}` : ''}`;
  return o.basis === 'bare'
    ? `다른 이름으로 정했을 수 있습니다 — ${at}에서 이 법령 조항을 낫표 없이 적었습니다. 그 조가 위임받은 사항을 정한 것인지 확인하고, 아니면 정비를 검토하세요`
    : `다른 이름으로 정했을 수 있습니다 — ${at}. 이 기구가 상위법이 말한 기구의 구실을 하는지 확인하고, 아니면 정비를 검토하세요`;
}
/**
 * 법령 이름과 조 번호를 낫표 없이 붙여 적은 인용 — “평생교육법 제21조의3에 따라” (t는 띄어쓰기를 지운 글)
 * 조를 나열한 것도 — “청소년기본법 제11조, 제27조 및 아동복지법 제6조의 규정에 의하여” (구로구 「지방청소년 육성위원회 및 동 청소년ㆍ아동협의회 설치 조례」 제1조)
 */
export const bareCites = (t, lawName, label) => re(escRe(nameKey(lawName)) + '(?:제\\d+조(?:의\\d+)?(?:제\\d+항)?(?:,|및|와|과)?)*?' + escRe(compact(label)) + '(?!의?\\d)').test(t);

/**
 * 자치법규 하나의 위원회·협의회 목록 { name, lead, ord } — 이름이 다른 같은 일 위원회를 찾을 때
 *   조 제목(“처우개선위원회의 설치”), 또는 어느 조든 본문에서 “… 자문하기 위하여 ○○위원회(이하 …)를 둔다”로 정한 것
 *   (제목이 “기능”인 조에서 정하기도 한다 — 계룡시 「보건의료 및 건강생활실천 심의위원회 설치 및 운영 조례」 제2조)
 *   이름은 “위하여·위해·따라 …” 뒤 마지막 덩어리(30자 안), lead는 같은 문장의 앞부분(120자 안)
 *   응모·수상자를 고르는 심사·선정 위원회는 뺀다 (「안양시의회 청소년의회 운영에 관한 조례」 “청소년의회활동 심사위원회”)
 */
export function committeesOf(ord) {
  const out = [
    ...ord.articles.filter((a) => /위원회|협의회/.test(a.title ?? '')).map((a) => ({ name: compact(a.title ?? '').match(/^.*?(?:위원회|협의회)/)?.[0] ?? '', lead: '' })),
    // 장·절 제목 — “제2장 영천시 장애인복지위원회 설치 및 운영” 아래 조들은 이름 없이 “위원회”라고만 쓴다
    //   “○○과 △△위원회”의 “과·와”는 띄어 쓴 자리에서만 자른다 — 붙여 쓴 “과학기술위원회”·“과천시 …”·“성과평가위원회”는 낱말 속 글자다
    ...(ord.chapters ?? []).filter((t) => /위원회|협의회/.test(t)).map((t) => ({ name: compact((String(t).replace(/^\s*(?:\[(?:장|절)\])?\s*제\s*\d+\s*(?:장|절)(?:\s*의\s*\d+)?\s*/, '').match(/^.*?(?:위\s*원\s*회|협\s*의\s*회)/)?.[0] ?? '')
      .split(/및|(?<=[가-힣])[과와]\s+(?=[가-힣\s]{2,}?(?:위원회|협의회))/).pop()), lead: '' })),
    ...ord.articles.flatMap((a) => [...a.text.matchAll(/([^.]{0,120}?(?:위원회|협의회))["”]?\s*\(이하/g)].map((m) => {
      const lead = compact(m[1]);
      return { name: lead.split(/위하여|위해|위한|의하여|따라|따른|에게|하는|두는|소속으로|설치하는|규정에/).pop().slice(-30), lead };
    })),
  ];
  return out.filter((c) => c.name && !/심사|선정|공모|수상/.test(c.name)).map((c) => ({ ...c, ord: compact(ord.name ?? '') }));
}
// 위원회 이름에서 같은 일로 보는 기능 낱말 — “지방청소년정책위원회”는 옛 이름 “청소년육성위원회”로 두기도 한다
const BODY_FN = '정책|육성|심의|진흥|자문|협의|실천|대응|예방';
/**
 * 법령의 위원회·협의회 이름(term)과 우리 조례의 위원회(c)가 같은 일인가
 *   이름에서 기관명 뒤 core(“청소년”, “보건의료”, “건강생활실천”)를 찾고, core와 “위원회” 사이가
 *   기능 낱말뿐(청소년육성위원회·청소년위원회)이거나 다른 위원회와 합친 이름(“보건의료 및 건강생활실천 심의위원회”)이면 같다.
 *   다른 대상 낱말이 끼면 다르다 (청소년참여위원회·청소년복지심의위원회·난독증 아동ㆍ청소년 지원위원회)
 *   substitutable(법령이 “다른 위원회가 그 기능을 수행할 수 있다”고 함)이면 더 넓게:
 *   앞 두 글자가 위원회 이름과 그 조례 이름에 함께 들거나(“처우 및 지위향상위원회” ← 처우개선위원회),
 *   그 위원회를 두는 문장에 “처우 개선 … 을 자문하기 위하여”처럼 같은 일이 적혀 있으면 (서대문구 “사회복지사 등 지원위원회”)
 */
export function committeeMatch(term, c, { substitutable = false } = {}) {
  const b = compact(term).replace(/(?:(?:전문)?(?:자문)?기구|위원회|협의회)$/, '').replace(/^(?:지방|지역)/, '');
  const m = b.match(new RegExp(`^(.{2,}?)(?:${BODY_FN})$`));
  const core = m ? m[1] : b;
  if (core.length < 3) return false; // “운영위원회” → “운영”처럼 짧으면 아무 위원회에나 맞는다
  const at = c.name.lastIndexOf(core);
  if (at >= 0) {
    const middle = c.name.slice(at + core.length).replace(/(?:위원회|협의회)$/, '');
    if (new RegExp(`^(?:${BODY_FN}|및|ㆍ|·)*$`).test(middle) || new RegExp(`^(?:${BODY_FN})*(?:및|ㆍ|·)`).test(middle)) return true;
  }
  if (!substitutable || m) return false;
  return (c.name.includes(core.slice(0, 2)) && c.ord.includes(core.slice(0, 2))) || (/위하여|위해/.test(c.lead) && c.lead.includes(core));
}
// 주제어가 흔한 말뿐이면(“수수료”) 법령 이름의 첫 낱말과 함께 나올 때만 이미 정한 것으로 본다 — 「주차장법」 수수료 → 주차장 + 수수료
const lawHead = (name) => name.replace(/\s*시행(령|규칙)$/, '').replace(/(에\s*관한\s*)?(특별법|법률|법)$/, '').trim().split(/\s+/)[0].replace(/(의|에)$/, '');
const plainWords = (title) => String(title ?? '').split(/\s+|ㆍ|및|·/).map((w) => w.replace(/(의|에|과|와|을|를|등)$/, '')).filter((w) => w.length >= 2 && GENERIC.test(w) && !/^(설치|운영|등|사항|기준|절차|방법|범위|의|및|관리|지원|위임규정|시행규정|보칙)$/.test(w)); // “위임규정”(이 법 시행에 필요한 사항은 …)은 주제가 없다

/**
 * 위임 문장이 조례로 넘긴 대상 — “○○은/는 (…) 조례로 정한다”의 주어 명사구와 그 머리 명사
 * 조 제목은 그 조의 첫 항 이야기일 때가 많아(“집단행위의 금지”, “국립수목원 등”, “도로와 다른 시설의 연결”),
 * 위임한 항이 다른 대상을 말하면 제목 낱말로는 이미 정했는지 알 수 없다
 *   own        제목과 다른 고유한 대상 — “공립수목원의 운영 등에 필요한 사항은”, “허가(이하 “연결허가”라 한다)의 기준ㆍ절차 등 필요한 사항은”
 *   described  흔한 명사에 꾸밈말이 붙은 대상 — “사실상 노무에 종사하는 공무원의 범위는” (낱말로는 찾을 수 없다)
 *   generic    앞 항을 받는 흔한 명사 — “제1항에 따른 수수료는” (제목 낱말과 한 조 안에 함께 있어야)
 *   back       기관 줄임말·절차 낱말 — “기금의 운용 및 관리에”, “위원회의 구성” (제목 낱말 그대로)
 * “조례로 정하는 바에 따라 …할 수 있다”처럼 주어가 하는 사람인 문장, 나머지 위임(“그 밖에 …”)은 보지 않는다
 */
const OBJ_STRUCT = /^(?:설치|운영|설립|구성|관리|지원|등|사항|기준|절차|방법|범위|조성|위임|위탁|기능|업무|시행|실시|운용|용도|조직|위원회|협의회|심의회|센터|기금|시설|조례|내용)$/;
export function delegTarget(sentence, articleText = '') {
  const raw = String(sentence ?? '');
  if (!/조례로\s*(?:정한다|정하되|정하여야)/.test(raw)) return null;
  // 조례로 넘긴 절의 주어 — “조례로” 앞의 마지막 “…은/는”. 그 앞 절(“…정하고,” “…하되,”)은 떼고 본다.
  // “그 밖의 도로에 관하여는 … 조례로”처럼 범위만 말하는 말은 건너뛰고 그 앞 주어(“연결허가의 기준ㆍ절차 등 필요한 사항은”)
  const s = unparen(keepDefined(raw)).replace(/^[\s①-⑳]+/, '');
  const end = s.search(/조례로\s*(?:정한다|정하되|정하여야)/);
  const tops = [...s.slice(0, end).matchAll(/(?<![하있되없않라또])(?:은|는)\s/g)].map((m) => m.index);
  let phrase = null;
  for (let i = tops.length - 1; i >= 0; i--) {
    const before = s.slice(0, tops[i]);
    const cut = Math.max(i ? tops[i - 1] + 2 : 0, ...[...before.matchAll(/(?:하되|하고|하며|이며|으며|이고|따르고|두며|두고),\s*/g)].map((m) => m.index + m[0].length));
    const p = before.slice(cut).trim();
    if (/(?:관하여|대하여|경우에|경우)$/.test(p)) continue;
    phrase = p;
    break;
  }
  if (!phrase || phrase.length > 80 || /그\s*밖|(?:외|이외)에/.test(phrase)) return null;
  // “시ㆍ도자연유산위원회의”·“시ㆍ군ㆍ구협의회의” — 단계 머리말은 떼고 본다
  const of = phrase.match(/([가-힣ㆍ]{2,})의\s+([가-힣]{2,})?/);
  const noun = (of ? of[1] : (phrase.split(/\s+/).pop() ?? '')).replace(/^(?:시ㆍ도|시ㆍ군ㆍ자치구|시ㆍ군ㆍ구|시ㆍ군|읍ㆍ면ㆍ동)/, '').replace(/[^가-힣]/g, '');
  if (noun.length < 2 || /(?:장|지사|청장|장관|교육감|국가|지방자치단체)$/.test(noun)) return null;
  const pre = (of ? phrase.slice(0, of.index) : phrase.slice(0, phrase.length - noun.length)).trim().split(/\s+/).pop() ?? '';
  // 그 조의 앞 항에서 줄여 부르기로 한 이름(“(이하 “조합등”이라 한다)”), “○○등”은 제목의 기관을 받는 말이다
  // (위임한 문장 안에서 새로 줄여 부른 이름 — “허가(이하 “연결허가”라 한다)” — 은 그 항의 대상이다)
  const defined = (t) => new RegExp(`\\(이하\\s*["“]${escRe(noun)}["”]`).test(String(t ?? ''));
  const short = /등$/.test(noun) || (defined(articleText) && !defined(raw));
  const common = GENERIC.test(noun) || COMMON_SHORT.test(noun) || short;
  // 고유한 대상은 “○○의 (운영·기준 …)”으로 적은 것만 — 꾸밈 없는 주어는 맡는 쪽이다
  //   (“관람료 등에 관하여 국립문학관은 대통령령으로 정하고, 공립문학관은 조례로”, “구체적인 감면율은 조례로”)
  if (!common && !of) return null;
  // 여러 대상을 늘어놓은 주어(“사용료ㆍ수수료 또는 분담금의 징수에 관한 사항”)는 마지막 낱말 하나가 대상이 아니다
  if (of && (/ㆍ/.test(of[1].replace(/^(?:시ㆍ도|시ㆍ군ㆍ자치구|시ㆍ군ㆍ구|시ㆍ군|읍ㆍ면ㆍ동)/, '')) ||/(?:ㆍ|,|및|또는|이나|과|와)\s*$/.test(phrase.slice(0, of.index)))) return null;
  const kind = !common ? 'own' : OBJ_STRUCT.test(noun) || COMMON_SHORT.test(noun) || short ? 'back' : /(?:하는|되는|있는|없는|받는)$/.test(pre) ? 'described' : 'generic';
  const circled = raw.match(/^\s*([①-⑳])/)?.[1];
  return { phrase, noun, act: of?.[2] ?? '', kind, hang: circled ? circled.charCodeAt(0) - 0x2460 + 1 : 0 };
}
/**
 * 이미 정했는지 찾을 낱말 — 조 제목 주제어(terms)를 위임한 항의 대상에 맞춘다
 *   { terms: 찾을 낱말, with: 그 낱말과 한 조에 함께 있어야 할 말, bare/act: 앞 꾸밈(공립·시립 …)을 뗀 이름과 동작(자치법규 이름에 함께),
 *     hangOnly: 이 항을 집어 인용한 것만 그 조를 인용한 것으로 }
 */
export function searchPlan(terms, sentence, { articleText = '', df = () => 0 } = {}) {
  const t = delegTarget(sentence, articleText);
  if (!t || !terms.length) return { terms };
  const ph = nameKey(t.phrase), inPhrase = (w) => ph.includes(nameKey(w));
  // “제1항 단서에 따른 … 공무원”을 인용한 직장협의회 조례는 그 범위를 정한 조례가 아니다 — 위임한 항을 집어 인용한 것만
  if (t.kind === 'described') return { terms: terms.filter(inPhrase), hangOnly: t.hang };
  if (terms.some(inPhrase)) return { terms };
  if (t.kind === 'own') {
    if (t.noun.length < 3 || terms.some((w) => w.includes(t.noun) || t.noun.includes(w))) return { terms };
    // 머리(세 글자 이상)는 같고 앞 두 글자만 다르면(국립수목원 ↔ 공립수목원) 제목은 다른 대상 — 위임한 항의 대상으로 바꾼다.
    // “공립수목원”을 조례는 “○○ 수목원”으로 — 세운 주체(공립·시립 …)를 떼면 흔해지므로 자치법규 이름에 위임 문장의 동작(운영)과 함께 있어야
    // (「광명시 가학산 수목원 관리 및 운영 조례」. 정원문화 조례의 정의 조항·행정기구 규칙의 분장 사무는 아니다)
    if (terms.some((w) => w.length >= 5 && t.noun.length === w.length && t.noun.slice(2) === w.slice(2))) {
      // 본문 낱말로는 찾지 않는다 — “공립수목원”은 교통유발부담금 조례의 면제 시설 목록에도 나온다
      const bare = t.noun.slice(2);
      return { terms: [], ...(t.act && !GENERIC.test(bare) ? { bare, act: t.act } : { bare: t.noun, act: '' }) };
    }
    // 제목 낱말이 그 기관 자치법규 곳곳에 나오는 흔한 말이면(“도로”·“금지”, 자치법규의 3% 이상) 그 낱말로는 정했는지 알 수 없다 —
    // 위임한 항의 대상(“연결허가”)으로 찾는다. 제목에 드문 낱말이 하나라도 있거나 그 대상도 흔한 말이면 바꾸지 않는다
    if (terms.every((w) => df(w) >= COMMON_DF) && df(t.noun) < COMMON_DF) return { terms: [t.noun] };
    return { terms };
  }
  if (t.kind === 'generic') return { terms, with: t.noun };
  return { terms };
}
const COMMON_DF = 0.03;
// 이 비율 넘게 우리 자치법규에 나오는 낱말은 위임을 정했다는 증거로 쓰지 않는다 (runCheckup — 우리 판단)
const WEAK_DF = 0.2;
/**
 * 법령이 그 위원회를 두는 문장의 목적 — “…주요 정책 및 계획과 그 시행에 관한 사항을 심의ㆍ의결하기 위하여 … 지방기후위기대응위원회(이하 …)를 둘 수 있다”
 * 법이 위원회 이름만 바꾸고 조례는 옛 이름(“2050 탄소중립녹색성장위원회”)으로 같은 목적 문장을 두었는지 볼 때
 */
export function bodyPurpose(articleText, bodies) {
  const names = bodies.map((w) => compact(w).replace(/^(?:지방|지역)/, '')).filter((w) => w.length >= 4);
  for (const sen of String(articleText ?? '').split(/(?<=다\.)\s*/)) {
    const c = compact(unparen(sen)).replace(/^[①-⑳]/, '');
    const at = c.search(/위하여|위해/);
    if (at < 20 || !names.some((w) => c.slice(at, at + 80).includes(w))) continue;
    return c.slice(0, at);
  }
  return '';
}
const commonRun = (a, b) => {
  let best = 0, at = 0;
  const prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let diag = 0;
    for (let j = 1; j <= b.length; j++) {
      const keep = prev[j];
      prev[j] = a[i - 1] === b[j - 1] ? diag + 1 : 0;
      if (prev[j] > best) { best = prev[j]; at = i; }
      diag = keep;
    }
  }
  return a.slice(at - best, at);
};
/**
 * 목적 문장이 20자 넘게 그대로 같고, 그 같은 부분에 법령 이름의 낱말(“탄소중립”·“녹색성장”)이 들어야 같은 위원회다 —
 * “…의 보존ㆍ관리와 활용에 관한 사항을 조사ㆍ심의하기”처럼 대상만 다른(자연유산 ↔ 국가유산) 틀 문장으로는 같다고 보지 않는다
 */
export const samePurpose = (purpose, lead, lawName = '') => {
  if (!purpose || !lead) return false;
  const run = commonRun(purpose, compact(lead));
  const words = String(lawName).split(/[\sㆍ·]+/).map((w) => w.replace(/(?:에관한|을위한|의|에|을|를|과|와|및|등)$/, ''))
    .filter((w) => w.length >= 3 && !/^(?:기본법|법률|특별법|시행령)$/.test(w)); // 세 글자 이상 낱말만 — “보존”·“활용”은 어느 법에나 있다
  return run.length >= 20 && words.some((w) => run.includes(w));
};
/**
 * 광역시 자치구: 상위 시 조례가 그 조를 조 번호로 인용해 정했나 (「대전광역시 건축 조례」 제23조 “법 제17조제2항 … 수수료는 별표 1과 같다”)
 *   상위 시 자치법규 가운데 이름에 법령 이름의 첫 낱말(건축)이 들고, 우리 구에는 같은 이름(기관명을 뗀)의 자치법규가 없는 것만 본다 —
 *   구마다 두는 조례(「○○구 주차장 설치 및 관리 조례」)가 있으면 그 일은 구가 정할 몫이다
 *   citesOf(mst) → 그 자치법규의 citedLaws
 */
export async function parentCovers({ homeOrg, parentOrg, ownNames, parentList, citesOf, lawName, jo, joSub = 0 }) {
  const head = compact(lawHead(lawName));
  if (head.length < 2) return false;
  const gu = compact(homeOrg.split(/\s+/).pop());
  const ownCores = new Set(ownNames.map((n) => compact(n).replace(compact(homeOrg), '').replace(new RegExp(`^${escRe(gu)}`), '')));
  const fam = (n) => compact(n).replace(/시행령$/, '');
  for (const it of parentList) {
    const n = compact(it.name);
    if (!n.includes(head) || ownCores.has(n.replace(new RegExp(`^${escRe(compact(parentOrg))}`), ''))) continue;
    if ((await citesOf(it.mst)).some((c) => fam(c.name) === fam(lawName) && c.locs.some((l) => l.jo === jo && (l.joSub || 0) === (joSub || 0)))) return true;
  }
  return false;
}
/**
 * 위임 문장이 조례 주체를 그 일을 맡은 기관으로 적었나 — “해당 도로관리청이 속해 있는 지방자치단체의 조례로 정한다”(도로법 제52조③).
 * 법령 묶음이 그 일을 구청장에게도 맡기면(“시장ㆍ군수ㆍ구청장이 도로관리청이 되는”) 구가 맡은 몫은 구 조례로 정해야 하므로,
 * 상위 시 조례가 같은 조를 인용했다고(시가 맡은 도로만 정한 「○○광역시 도로와 다른 시설의 연결에 관한 조례」) 구 몫을 정한 것으로 보지 않는다
 */
const AUTHORITY_ORD = /(?:해당|그)\s*[가-힣ㆍ]{1,15}(?:청|권자|기관)(?:이|가)\s*(?:속해\s*있는|속하는|속한|소속된)\s*(?:지방자치단체|시ㆍ도|시ㆍ군ㆍ구)의\s*조례/;
const SUCCESSORS_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'config', 'successors.json');
let successorsCache = null;
const succKey = (n) => compact(String(n ?? '')).replace(/[ㆍ·•․「」]/g, '');
/** 폐지 법령 → 대체 법령 목록 (config/successors.json). 없거나 깨졌으면 빈 목록 */
export function loadSuccessors(file = SUCCESSORS_FILE) {
  if (successorsCache && file === SUCCESSORS_FILE) return successorsCache;
  const map = new Map();
  try {
    for (const e of JSON.parse(fs.readFileSync(file, 'utf8')).laws ?? []) for (const o of e.old ?? []) map.set(succKey(o), { to: e.to, year: e.year ?? '', note: e.note ?? '' });
  } catch { /* 목록이 없어도 검진은 돈다 */ }
  if (file === SUCCESSORS_FILE) successorsCache = map;
  return map;
}
/** 조례가 인용한 이름이 폐지 법령이면 { to, year, note } */
export const successorFor = (name, map = loadSuccessors()) => map.get(succKey(name)) ?? null;

// 분법 목록 (config/split-laws.json) — 연혁은 이름을 이어받은 법 하나로만 이으므로, 내용 일부가 옮겨 간 법을 함께 알린다(41차 2-1)
const SPLIT_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'config', 'split-laws.json');
let splitCache = null;
export function loadSplits(file = SPLIT_FILE) {
  if (splitCache && file === SPLIT_FILE) return splitCache;
  const map = new Map();
  try {
    for (const e of JSON.parse(fs.readFileSync(file, 'utf8')).laws ?? []) map.set(succKey(e.from), { continued: e.continued, also: e.also ?? [], date: e.date ?? '', basis: e.basis ?? '' });
  } catch { /* 목록이 없어도 검진은 돈다 */ }
  if (file === SPLIT_FILE) splitCache = map;
  return map;
}
// 법제처에 올리지 않는 지침·책자 목록 (config/unregistered-guides.json) — “고시·지침 등을 찾을 수 없음” 대신 참고로 보인다
const GUIDES_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'config', 'unregistered-guides.json');
let guidesCache = null;
export function loadGuides(file = GUIDES_FILE) {
  if (guidesCache && file === GUIDES_FILE) return guidesCache;
  const map = new Map();
  try {
    for (const e of JSON.parse(fs.readFileSync(file, 'utf8')).guides ?? []) for (const n of [e.name, ...(e.also ?? [])]) map.set(succKey(n), { by: e.by ?? '', note: e.note ?? '' });
  } catch { /* 목록이 없어도 검진은 돈다 */ }
  if (file === GUIDES_FILE) guidesCache = map;
  return map;
}
/** 옛 법령 이름이 분법된 법이면 { continued, also, date, basis } */
export const splitFor = (name, map = loadSplits()) => map.get(succKey(name)) ?? null;

/**
 * 낫표 없이 적은 이름으로 정한 약칭의 법령 이름을 바로 정한다 — 짐작한 이름을 찾지 못했을 때만, 앞 글(nameRaw)의 낱말마다 거기서 시작한 이름을
 * 긴 것부터 현행(약칭ㆍ옛 이름 포함)과 지난 판에 맞댄다. “이란국어기본법” → 「국어기본법」, “운영에관한법률” → 「공무원직장협의회의 설립ㆍ운영에 관한 법률」
 * 전국 재판정(2026. 12. 24.)에서 이렇게 잘린 이름이 ‘없는 법령’으로 고칠 곳에 340여 건 올랐다
 * @param opts { find, status } (시험에서 흉내)
 */
export async function resolveBareNames(allCites, laws, names = [], mainNames = new Set(), { find = findLaw, status = lawStatus } = {}) {
  const tried = new Map(); // 앞 글 → { name, hit } | null
  const flat = (s) => compact(s).replace(/[·‧∙•]/g, 'ㆍ');
  const resolve = async (raw, guess) => {
    const cands = bareNameCandidates(raw);
    // 짐작한 이름 그대로 지난 판이 있으면(폐지ㆍ이름 바뀜) 그 이름이다 — 뒷부분만 같은 현행 법으로 넘어가지 않는다. 조회를 못 하면 짐작한 대로 둔다(2026. 12. 24.)
    for (const n of cands) {
      let hit;
      try {
        hit = await find(n);
        if (!hit && flat(n) === flat(guess)) { const st = await status(n); if (st && (st.past.length || st.upcoming)) return { name: n, hit: null }; }
      } catch { return null; }
      if (hit) return { name: hit.renamedFrom || hit.abbrev ? n : hit.law.name, hit };
    }
    // 현행에 없으면 지난 판이 있는 이름으로 — 폐지된 「토지구획정리사업법」, 「도시저소득주민의 주거환경개선을 위한 임시조치법」
    for (const n of cands) { const st = await status(n).catch(() => null); if (st && (st.past.length || st.upcoming)) return { name: n, hit: null }; }
    // 끝내 없으면 조례가 적은 글자대로 — “운영에관한법률”처럼 잘라 보이지 않게(“공무원직장협의회설립·운영에관한법률”: “의”를 빠뜨린 것)
    const written = cands.findLast((n) => flat(n).endsWith(flat(guess)));
    return written ? { name: written.replace(/[·‧∙•]/g, 'ㆍ'), hit: null } : null;
  };
  for (const x of allCites) {
    if (!x.c.nameRaw || laws.get(x.c.name) !== null) continue;
    if (!tried.has(x.c.nameRaw)) tried.set(x.c.nameRaw, await resolve(x.c.nameRaw, x.c.name.replace(/시행(?:령|규칙)$/, '')));
    const got = tried.get(x.c.nameRaw);
    if (!got) continue;
    const tail = x.c.name.match(/시행(?:령|규칙)$/)?.[0], display = tail ? `${got.name} ${tail}` : got.name, name = compact(display);
    if (name === x.c.name) continue;
    if (!laws.has(name)) {
      try { laws.set(name, tail ? await find(display) : got.hit); } catch { continue; } // 조회를 못 하면 그대로
      names.push(name);
    }
    if (mainNames.has(x.c.name)) mainNames.add(name);
    Object.assign(x.c, { name, display });
  }
  // 아무도 쓰지 않게 된 짐작 이름은 법령 수에서 뺀다
  const used = new Set(allCites.map((x) => x.c.name));
  for (const n of [...mainNames]) if (!used.has(n)) mainNames.delete(n);
}

/**
 * 분법 이슈마다 인용한 내용이 간 법령을 고른다 (split-pick.js) — x.split에 pick(하나로 뚜렷할 때만)·candidates·by를 붙인다.
 * 등급은 건드리지 않는다. 안내할 “바꿀 이름”만 정한다 (2026. 12. 1. 다른 지역 표본 SH04·SH08·JH09)
 * 옛 이름으로 조를 인용한 것(renamed)은 옛 법 마지막 판의 그 조 제목·글을 낱말로 보탠다 — 받지 못하면 조례 문장만으로
 * @param opts { load: 이름 → 현행 본문, past: 옛 이름 → 지난 판 목록, loadPast: 판 → 본문 } (시험에서 흉내)
 */
export async function pickSplitTargets(issues, { load = findExactLaw, past = (name) => pastVersions({ name }), loadPast = loadVersion } = {}) {
  const bodies = new Map(), olds = new Map();
  const body = async (n) => { if (!bodies.has(n)) { try { bodies.set(n, await load(n)); } catch { bodies.set(n, null); } } return bodies.get(n); };
  const oldLaw = async (n) => {
    if (!olds.has(n)) { try { const v = (await past(n))?.[0]; olds.set(n, v ? await loadPast(v) : null); } catch { olds.set(n, null); } }
    return olds.get(n);
  };
  for (const x of issues) {
    if (!x.split) continue;
    const names = [...new Set([x.split.continued, ...(x.split.also ?? [])].filter(Boolean))];
    if (!names.length) continue;
    const laws = [];
    for (const n of names) laws.push({ name: n, articles: (await body(n))?.articles });
    let extra = '';
    const at = (x.locs ?? []).map((l) => String(l).match(/^제(\d+)조(?:의(\d+))?/)).filter(Boolean);
    if (x.type === 'renamed' && at.length) {
      const old = await oldLaw(x.law);
      extra = at.map((m) => old?.articles?.find((a) => a.jo === +m[1] && (a.joSub || 0) === +(m[2] ?? 0))).filter(Boolean).map((a) => `${a.title} ${a.text}`).join('\n');
    }
    const r = pickSplitLaw({ sentence: x.context, extra, laws });
    // 조·항이 삭제된 인용은 그 법에서 내용이 빠져나간 것 — 같은 법(이름을 이어받은 법)을 고르면 옮겨 간 법들을 그대로 보인다
    const gone = /^deleted/.test(x.type) && r.pick === x.split.continued;
    x.split = { ...x.split, pick: gone ? null : r.pick, candidates: r.candidates, by: gone ? null : r.by };
  }
}

/** 자치법규 본문을 절반 넘게 못 읽었을 때의 오류 문구 — 아니면 null. 첫 실패 이유(인증키 없음 등)를 그대로 붙인다 */
export function readFailureError(total, errors) {
  if (!total || errors.length * 2 <= total) return null;
  const why = String(errors[0] ?? '').replace(/^[^:]*:\s*/, '');
  return `자치법규 ${total}건 중 ${errors.length}건의 본문을 읽지 못해 검진을 멈췄습니다 — 결과를 믿을 수 없습니다. ${why}`;
}

export const authorityOwnOrdinance = (sentence, texts = []) => AUTHORITY_ORD.test(String(sentence ?? '')) && texts.some((t) => /구청장/.test(t));
// 그 조의 그 항을 집어 인용했나 — “제47조부터 제58조까지”처럼 범위 속 조는 아니다
export const citesHang = (locs, d, hang) => locs.some((l) => !l.inRange && l.jo === d.jo && (l.joSub || 0) === (d.joSub || 0) && l.hang === hang);
// “제6조의 2”처럼 띄어 쓴 가지 조 — 인용 위치가 제6조로만 읽힌 것도 있어 그 인용 문맥에서 가지 번호를 다시 본다 (청도군 옥외광고정비기금 조례 제1조)
export const spacedSubJos = (context, locs) => locs.filter((l) => l.jo)
  .flatMap((l) => [...String(context ?? '').matchAll(new RegExp(`제\\s*${l.jo}\\s*조의\\s+(\\d+)(?![\\d.])`, 'g'))].map((m) => `${l.jo}-${m[1]}`));

/** 종류별 건수 — { 조례: 397, 규칙: 68, 의회규칙: 15 } (법제처 목록의 자치법규종류, 조례·규칙·의회규칙 차례로) */
export function kindCounts(list) {
  const out = {};
  for (const x of list ?? []) { const k = String(x?.kind ?? '').trim() || '기타'; out[k] = (out[k] ?? 0) + 1; }
  const rank = (k) => { const i = ['조례', '규칙', '의회규칙'].indexOf(k); return i < 0 ? 99 : i; };
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, 'ko')));
}
/** 종류별 건수 → “조례 397, 규칙 68, 의회규칙 15” (없으면 빈 글) */
export const kindsText = (k) => (k && typeof k === 'object' ? Object.entries(k).filter(([, n]) => n > 0).map(([t, n]) => `${t} ${Number(n).toLocaleString()}`).join(', ') : '');
/**
 * @param opts { home, limit: 앞에서 몇 건만(시험용), mandatory: 법제처 필수 자치법규 미마련 목록(없으면 저장본, null이면 끔 — ./mandatory-gaps.js), log, progress(stage, done, total, part): 화면 진행 막대용 — 어느 단계의 몇 번째인지(판정에는 쓰지 않는다). part는 한 단계가 여러 묶음일 때 [몇 번째 묶음, 묶음 수] }
 * @returns { home, ordinances: 검사한 수, citations, laws, issues, gaps, errors }
 */
export async function runCheckup({ home = getHome(), limit = 0, log = () => {}, progress = () => {}, orgNamesOn = true, mandatory = undefined } = {}) {
  progress('list', 0, 0);
  log(`${home.org} 자치법규 목록을 받는 중…`);
  let list = await listOrgOrdinances(home.org, home.sidoKey, { onPage: (p, n) => { progress('list', p, n); log(`  목록 ${p}/${n}쪽 — 시·도 전체 목록에서 우리 기관 것을 고르는 중`); } });
  if (!list.length) throw new Error(`${home.org} 자치법규 목록을 받지 못했습니다.`);
  // 지자체 자치법규는 적어도 수백 건 — 이보다 훨씬 적으면 법제처 자료가 덜 찼거나(통합 직후 이관 중) 기관명이 다르게 등록된 것
  if (list.length < 100 && !limit) throw new Error(`${home.org} 자치법규가 ${list.length}건만 조회됐습니다. 법제처 자료가 아직 덜 찼거나 기관명이 다르게 등록된 것으로 보여 검진을 멈췄습니다 — 결과를 믿기 어렵습니다.`);
  if (list.truncated) log(`⚠ 목록이 커서 ${list.truncated.read}/${list.truncated.total}건까지만 봤습니다`);
  // 우리 자치법규 이름표는 시험으로 일부만 검사할 때도 전체로 만든다
  const ownNames = new Map(list.map((o) => [nameKey(o.name), o]));
  if (limit) list = list.slice(0, limit);
  log(`자치법규 ${list.length}건 — 조문을 받아 인용을 모읍니다`);
  progress('read', 0, list.length);

  const cites = []; // { ord, c }
  const texts = []; // 자치법규마다 제명+조문 (띄어쓰기 지움) — 위임 공백 판단에서 주제어가 이미 있는지 본다
  const titlesOf = new Map(); // 자치법규 mst → 위원회 목록 (committeesOf) — 이름이 다른 같은 일 위원회가 있는지 본다
  const purposeTexts = new Map(); // 자치법규 mst → 목적 조 본문 (띄어쓰기 지움) — 낫표 없이 적은 근거 법령을 찾는다
  const artHeads = new Map(); // 자치법규 mst → 조마다 [조 번호, 제목] (artsOf와 같은 순서)
  const ordBodies = new Map(); // 자치법규 mst → { name, 기구 이름이 든 조 } — 위임 공백에서 다른 이름으로 둔 기구를 찾는다 (otherNameBodies)
  const artsOf = new Map(); // 자치법규 mst → 조마다 제목+본문 (띄어쓰기 지움) — 위임 대상과 동작이 한 조에 함께 있는지 본다
  const errors = [];
  // 조례 안 인용·충돌(참고) — 자치법규가 자기 조문·다른 우리 자치법규를 가리킨 곳. 위 판정·숫자와 따로 r.selfRefs에만 담는다
  const selfRefs = selfRefCollector();
  // 용어·충돌(규칙) — 약칭 불일치·바뀐 용어·조례↔시행규칙 숫자·같은 이름 위원회. 위 판정·숫자와 따로 r.terms에만 담는다
  const prefixes = [...new Set([home.org, home.ordPrefix].filter(Boolean).map(compact))];
  // 옛 기관 이름 — 행정기구 조례·시행규칙의 지난 판 부칙에서 바꾼 이름을 모은다(법제처 연혁 조회가 판 수만큼 늘어 처음 한 번은 1~2분).
  // 못 받으면(저장본에 없는 판 등) 이 묶음만 건너뛴다 — 다른 검진 결과는 그대로
  let orgNames = null, orgDict = null;
  if (orgNamesOn) {
    try {
      const b = await buildOrgDict({ home, list: [...ownNames.values()], api: { getOrdinance, ordinanceVersions }, prefixes, log, progress: (step, k, n, part) => progress(step === 'pick' ? 'orgdict' : 'orgnames', k, n, part) });
      orgDict = b.dict;
      orgNames = { names: b.dict.size, sources: b.sources, versions: b.versions };
      log(`  옛 기관 이름 ${b.dict.size}개 (지난 판 ${b.versions}개의 부칙에서)`);
    } catch (e) { orgNames = { error: e.message }; log(`  옛 기관 이름 찾기는 건너뜀 — ${e.message}`); }
  }
  const terms = termsCollector({ prefixes, orgDict });
  // 법률 위임 없는 권리 제한·의무 부과(규칙) — 지방자치법 제28조제1항 단서. 위 판정·숫자와 따로 r.rights에만 담는다
  const rights = rightsCollector();
  const ruleOnly = ruleOnlyCollector(); // 법이 조례로 정하라 한 일을 규칙이 정하는지(후보) — 위 숫자·정비안·전국 현황에는 넣지 않는다
  // 부칙에 남은 옛 이름: “대전광역시 재무회계규칙 일부를 다음과 같이 개정한다”가 「대전광역시 회계관리 규칙」의 부칙에 여러 번 → 옛 이름
  const oldNames = new Map(); // nameKey(옛 이름) → [{ name: 지금 이름, count }]
  const effectiveOf = new Map(); // 자치법규 mst → 시행일 (시행 전인 판인지 볼 때)
  const addendaOf = new Map(); // 자치법규 mst → 부칙 (조별 시행일을 새 법 시행일에 맞췄는지 볼 때)
  const fineTexts = new Map(); // 자치법규 mst → { arts: Map(조 label → 조문 글), ord: 별표 목록 } — 과태료를 적은 조만 (개별 법 상한과 맞대기, fines.js)
  // 별표 글(저장해 둔 곳만 — 대전 시범, ./byeolpyo-scan.js): 인용(A)·옛 이름(B)·과태료 한도(C)를 별표에도. 저장본이 없으면 모두 건너뛴다
  const stored = storedIndex(home.org);
  const looseRules = []; // 정하지 않은 약칭을 쓴 시행규칙 — 다 읽은 뒤 본 조례의 약칭으로 읽는다
  const bareOrds = []; // 낫표 없이 법령을 적은 조가 있는 자치법규 — 다 읽은 뒤 우리 자치법규가 낫표로 적은 이름과 맞댄다
  const annexCites = [], annexTerms = new Map(), annexFineOrds = [];
  let ministryList = null;
  const unread = []; // 본문을 못 읽은 자치법규 이름
  for (const [i, item] of list.entries()) {
    try {
      const ord = withPlainQuotes(await getOrdinance(item.mst)); // 반각 낫표(｢주택법｣)도 보통 낫표처럼 — 아래 묶음들이 모두 이 글을 본다
      const meta = { name: ord.name, mst: ord.mst, link: ord.link, department: ord.department, kind: ord.kind };
      effectiveOf.set(ord.mst, ord.effective ?? '');
      if (ord.addenda?.length) addendaOf.set(ord.mst, ord.addenda);
      // 장·절 제목은 넣지 않는다 — 조문을 다 삭제해도 장 제목은 남아(“제4장 양성평등기금” 아래 조 전부 삭제) “지금 정하고 있다”는 증거가 못 된다
      texts.push(nameKey(ord.name + ' ' + ord.articles.map((a) => `${a.title} ${a.text}`).join(' ')));
      titlesOf.set(ord.mst, committeesOf(ord));
      const purpose = ord.articles.find(isPurposeArticle);
      // 낫표 안(「공유재산 및 물품 관리법」)은 지운다 — “및” 뒤 “물품관리법”이 낫표 없는 근거로 잡히지 않게
      if (purpose) purposeTexts.set(ord.mst, compact(purpose.text.replace(/「[^」]*」/g, ' ')));
      artsOf.set(ord.mst, ord.articles.map((a) => nameKey(`${a.title} ${a.text}`)));
      artHeads.set(ord.mst, ord.articles.map((a) => [a.label, a.title]));
      ordBodies.set(ord.mst, { name: ord.name, articles: ord.articles.filter((a) => BODY_HINT.test(a.title ?? '') || BODY_HINT.test(a.text ?? '')).map((a) => ({ label: a.label, title: a.title, text: a.text })) });
      const fines = ord.articles.filter((a) => /과태료/.test(a.text));
      if (fines.length) fineTexts.set(ord.mst, { arts: new Map(fines.map((a) => [a.label, a.text])), ord: { name: ord.name, annexes: ord.annexes } });
      const seenOld = new Map();
      const add = (ord.addenda ?? []).join(' ');
      // 다른 자치법규가 이 자치법규를 고친 부칙만 센다 — 머리에 그 자치법규 이름이 붙은 “부칙 (대전광역시 행정기구설치조례 시행규칙)”.
      // 이름 없는 부칙은 이 자치법규 자신의 부칙이라, 그 안의 “○○ 조례 일부를 다음과 같이 개정한다”는 다른 조례를 고친 것이다
      // (행정기구 설치 조례가 부칙에서 교통약자 조례를 고친 것을 제명 변경으로 읽지 않게).
      // 머리에 이름이 없어도 “① ~ ⑦ 생략”처럼 줄여 옮긴 부칙은 다른 자치법규의 부칙에서 이 자치법규 몫만 옮겨 온 것이다
      const heads = [...add.matchAll(/부\s*칙\s*(?:<[^<>]{0,60}>\s*)?(\([^()]{2,80}\))?/g)].map((h) => ({ at: h.index, other: /(조례|규칙)\)$/.test(h[1] ?? '') }));
      for (const m of add.matchAll(/([가-힣][^「」.,()]{3,60}?(?:조례|규칙))\s*(?:일부|전부)를\s*다음과\s*같이\s*개정/g)) {
        const h = heads.findLast((x) => x.at < m.index);
        if (!h || !(h.other || /생\s*략/.test(add.slice(h.at, m.index)))) continue;
        const k = nameKey(m[1].replace(/^.*?(?=\S+(?:특별시|광역시|특별자치시|특별자치도|도|시|군|구)\s)/, ''));
        if (k !== nameKey(ord.name)) seenOld.set(k, (seenOld.get(k) ?? 0) + 1);
      }
      for (const [k, count] of seenOld) oldNames.set(k, [...(oldNames.get(k) ?? []), { name: ord.name, count }]);
      for (const c of citedLaws(ord)) cites.push({ ord: meta, c });
      if (/시행\s*규칙$/.test(ord.name)) { const words = looseAliases(ord); if (words.length) looseRules.push({ meta, words, ord: { name: ord.name, articles: ord.articles } }); }
      const bareArts = ord.articles.filter((a) => hasBareCite(a.text));
      if (bareArts.length) bareOrds.push({ meta, arts: bareArts });
      selfRefs.add(ord, meta);
      terms.add(ord, meta);
      rights.add(ord, meta);
      ruleOnly.add(ord, meta);
      if (stored.size) {
        try {
          const so = stored.of(ord);
          const arts = so ? annexArticles(so) : [];
          if (arts.length) {
            const pseudo = { ...ord, articles: arts };
            for (const c of annexCitations(ord, so)) annexCites.push({ ord: meta, c });
            const t = [...orgRefsOf(pseudo, orgDict, prefixes), ...ministryRefsOf(pseudo, (ministryList ??= loadMinistries()), prefixes)];
            // 표에서 뽑은 글이라 ‘확실’로 두지 않는다
            if (t.length) annexTerms.set(ord.mst, { meta, items: t.map((x) => ({ ...x, fromAnnex: true, verdict: 'check' })) });
            if (arts.some((a) => /과태료/.test(a.title))) annexFineOrds.push({ ord, meta, so });
          }
        } catch { /* 별표 묶음 — 건너뜀 */ }
      }
    } catch (e) { errors.push(`${item.name}: ${e.message}`); unread.push(item.name); }
    if ((i + 1) % 50 === 0) log(`  ${i + 1}/${list.length}건 읽음 · 인용 ${cites.length}곳`);
    if ((i + 1) % 5 === 0 || i + 1 === list.length) progress('read', i + 1, list.length);
    // 저장본으로 돌 때는 조회가 모두 메모리 안에서 끝나 마이크로태스크만 이어진다 — 가끔 이벤트 루프에 양보해 웹 서버가 응답·진행 기록 요청을 받게 한다
    if ((i + 1) % 20 === 0) await new Promise((r) => setImmediate(r));
  }

  // 자치법규를 절반 넘게 못 읽었으면 결과를 내지 않는다 — 키 없는 PC에서 대전광역시가 아닌 기관(저장본에 없음)을 고르면
  // 577건 중 572건 조회 실패인 채 “고쳐야 할 곳 0”으로 끝나 깨끗한 것처럼 보였다
  const stop = readFailureError(list.length, errors);
  if (stop) throw new Error(stop);

  // 훈령·예규 — 법제처 자료에 없어 자치법규정보시스템(ELIS)에서 읽는다. 인용은 같은 규칙으로 맞대되 결과는 r.directives에만 담는다
  // (위 자치법규 수·큰 숫자·위임 공백·정비안과 따로 — 훈령·예규는 입법예고 대상이 아니다). ELIS를 못 읽어도 본 검진은 그대로
  const dirCites = [];
  let directives = null;
  if (elisEnabled() && !limit) {
    try {
      const dl = await listOrgDirectives(home);
      if (dl) {
        log(`훈령·예규 ${dl.length}건 — 자치법규정보시스템(ELIS)에서 읽는 중…`);
        progress('directives', 0, dl.length);
        const dirErrors = [], hidden = [];
        for (const [i, item] of dl.entries()) {
          try {
            const d = await getDirective(item);
            // ELIS가 본문을 보여 주지 않는 문서(비공개로 보임)는 오류가 아니라 따로 센다
            if (d.hidden) hidden.push(item.name);
            const meta = { name: d.name, mst: d.mst, link: d.link, department: d.department, kind: d.kind, directive: true };
            for (const c of citedLaws(d)) dirCites.push({ ord: meta, c });
          } catch (e) { dirErrors.push(`${item.name}: ${e.message}`); }
          if ((i + 1) % 30 === 0) log(`  훈령·예규 ${i + 1}/${dl.length}건 읽음`);
          if ((i + 1) % 5 === 0 || i + 1 === dl.length) progress('directives', i + 1, dl.length);
          if ((i + 1) % 20 === 0) await new Promise((r) => setImmediate(r));
        }
        const kinds = {};
        for (const x of dl) kinds[x.kind] = (kinds[x.kind] ?? 0) + 1;
        // 본문을 절반 넘게 못 읽었으면(인터넷 없는 PC에서 저장본에 없는 기관) “손볼 곳 없음”처럼 보이지 않게 칸 전체를 읽지 못함으로
        if (dirErrors.length * 2 > dl.length) throw new Error(`훈령·예규 ${dl.length}건 중 ${dirErrors.length}건의 본문을 읽지 못했습니다 — ${dirErrors[0].replace(/^[^:]*:\s*/, '')}`);
        directives = { source: 'ELIS', count: dl.length, kinds, errors: dirErrors, hidden };
      }
    } catch (e) {
      dirCites.length = 0;
      directives = { source: 'ELIS', error: e.message };
      log(`⚠ 훈령·예규(ELIS)를 읽지 못해 건너뜁니다: ${e.message}`);
    }
  }
  for (const { meta, words, ord } of looseRules) {
    // 규칙 이름은 “… 지원 조례 시행규칙”, 조례는 “… 지원에 관한 조례”처럼 다를 수 있다
    const bareName = (n) => nameKey(n).replace(/에관한(?=조례$)/, '');
    const base = ord.name.replace(/\s*시행\s*규칙$/, '');
    const parent = ownNames.get(nameKey(base)) ?? [...ownNames.values()].find((o) => bareName(o.name) === bareName(base));
    if (!parent) continue;
    try { for (const c of inheritedCites(ord, await getOrdinance(parent.mst), words)) cites.push({ ord: meta, c }); } catch { /* 본 조례를 못 읽었으면 그대로(위에서 따로 알린다) */ }
  }
  // 별표에서 읽은 인용은 훈령·예규처럼 판정에만 넣는다 — 위임 공백·법령 수(mainNames)에는 넣지 않는다
  // 낫표 없이 적은 인용(“지방공기업법 제35조”)도 같다. 이름은 다른 곳에 낫표로 적힌 것과 글자까지 같을 때만 읽는다
  const quoted = new Map(cites.filter((x) => lawNameKind(x.c.name) === 'yes' && x.c.via === '직접 인용').map((x) => [x.c.name, x.c.display]));
  const bare = bareOrds.flatMap(({ meta, arts }) => unquotedCites(arts, quoted).map((c) => ({ ord: meta, c })));
  const allCites = dirCites.length || annexCites.length || bare.length ? [...cites, ...bare, ...annexCites, ...dirCites] : cites;
  // “…수법·…비법·…방법”처럼 강조로 쓴 낱말일 수도, 진짜 법령일 수도 있는 이름(soft)은 찾아보고 있을 때만 법령으로 본다
  const isName = (n) => lawNameKind(n) !== 'no';
  const soft = (n) => lawNameKind(n) === 'soft';
  const names = [...new Set(allCites.map((x) => x.c.name))].filter(isName);
  const mainNames = new Set(cites.map((x) => x.c.name).filter((n) => isName(n) && !soft(n)));
  // 같은 이름을 적은 표기 전부 — 한 곳이 「함양군재무회계 규칙」처럼 붙여 써도 다른 곳의 바른 표기로 자치법규인지 가린다
  const displaysOf = new Map();
  for (const x of allCites) (displaysOf.get(x.c.name) ?? displaysOf.set(x.c.name, new Set()).get(x.c.name)).add(x.c.display);
  const dirLookupErrors = []; // 훈령·예규만 인용한 이름의 조회 실패 — 본 결과의 “조회하지 못한 것”에 섞지 않는다
  // 진행 줄의 “N/전체종”은 훈령·예규만 인용한 이름까지 센다 — 처음 줄도 같은 수로(“1121종” 뒤에 “/1274종”이 나오지 않게)
  log(`인용 ${cites.length}곳 · 법령·자치법규 ${mainNames.size}종${names.length > mainNames.size ? `(훈령·예규만 인용한 ${names.length - mainNames.size}종 더해 ${names.length}종)` : ''} — 현행과 맞대는 중…`);
  const laws = new Map(); // name → { law, renamedFrom } | { admin } | { local } | null
  const ownPrefixes = [...new Set([home.org, home.ordPrefix].filter(Boolean).map(compact))];
  let done = 0;
  progress('laws', 0, names.length);
  for (const name of names) {
    // 같은 이름을 띄어쓰기만 다르게 적은 표기들 — 처음 표기로 조회하지 못하면(저장본에 그 열쇠가 없는 등) 다음 표기로
    const shown = [...displaysOf.get(name)];
    for (const [di, display] of shown.entries()) {
      try {
        // 우리 기관 이름: 도 소속 시·군은 시·도 없이 “익산시 ○○ 조례”로 쓴다
        const own = ownName(name, ownPrefixes); // 교육감 소속 조례는 교육청 자료라 우리 목록에 없다
        // 강조로 쓴 낱말일 수 있는 이름: 현행·옛 법령으로 찾아질 때만 법령으로 (못 찾으면 판단하지 않는다 — 「사용방법」)
        if (soft(name)) {
          // 조회를 못 해도(키 없는 PC의 저장본에 없는 낱말) 오류로 올리지 않는다 — 강조로 쓴 낱말이 대부분이다
          // 다만 “…법 제N조”로 조까지 적은 것은 법령이다 — 조회를 못 했으면 검사하지 못했다고 알린다(「도시 및 주거환경정비법」 등, 2026. 12. 25.)
          let miss = null;
          const hit = own ? null : await findLaw(display).catch((e) => { miss = e; return null; });
          if (miss && di + 1 === shown.length && /법$/.test(name) && cites.some((x) => x.c.name === name && x.c.locs.some((l) => l.jo))) { mainNames.add(name); throw miss; }
          // 현행에는 없어도 연혁(지난 판·시행 예정 판)이 있으면 법령 이름이다 — 폐지된 「소방법」「토지수용법」을 지금도 인용한 것
          const was = hit || own ? null : await lawStatus(display).catch(() => null);
          if (hit) laws.set(name, hit);
          else if (was && (was.past.length || was.upcoming)) laws.set(name, null);
          if (laws.has(name) && cites.some((x) => x.c.name === name)) mainNames.add(name);
        }
        // 우리 기관 이름으로 시작하는 “…규칙”은 붙여 썼어도(「함양군재무회계 규칙」) 자치법규 — 표기 하나로 훈령으로 넘기지 않는다
        else if (localByAny(displaysOf.get(name), name, own)) {
          let local = ownNames.get(nameKey(name)) ?? null;
          // 목록에 없으면 제명으로 한 번 더 찾는다 — 교육감 소속 조례(교육청으로 등록), 통합 직후 이관 중인 자료 등
          if (own && !local) {
            const hit = (await searchOrdinanceByTitle(display, { region: home.sidoKey, scope: 'all', limit: 50 })).find((f) => nameKey(f.name) === nameKey(name));
            if (hit) local = hit;
          }
          laws.set(name, { local, own });
        }
        // 우리 기관 훈령·예규(「대전광역시 ○○ 운영규정」 「익산시 공무원 행동강령」)는 법제처 자치법규 자료에 없어 판단하지 않는다
        else if (own) laws.set(name, { admin: true });
        else laws.set(name, (await findLaw(display)) ?? ((await findAdminRule(display)) ? { admin: true } : null));
        // 시ㆍ도 이름을 뺀 우리 자치법규(「금천구의회 회의 규칙」), 앞 이름이 우리 기관 머리와 다른 우리 자치법규(「강화군의회 회의 규칙」), 기관 이름을 뺀 자기 이름(본 「사무전결처리규칙」)
        if (laws.get(name) === null) { const local = ownByShortName(name, ownNames, [home.org, home.ordPrefix]); if (local) laws.set(name, { local, own: true }); }
        // 「(중앙행정기관별) 비영리법인의 설립 및 감독에 관한 규칙」 — 부처마다 “○○부 소관”이 붙은 같은 이름의 부령을 묶어 부른 것은 정상
        // (이 조회만 실패해도 확정된 “찾을 수 없음”이 조회 실패로 바뀌어 사라지지 않게 따로 감싼다)
        if (laws.get(name) === null && (await collectiveLaws(display).catch(() => [])).length) laws.set(name, { admin: true });
        break;
      } catch (e) {
        if (di + 1 < shown.length) continue;
        (mainNames.has(name) ? errors : dirLookupErrors).push(`「${shown[0]}」 조회 실패: ${e.message}`); laws.set(name, { failed: true });
      }
    }
    if (++done % 50 === 0) log(`  ${done}/${names.length}종 확인`);
    if (done % 5 === 0 || done === names.length) progress('laws', done, names.length);
    if (done % 20 === 0) await new Promise((r) => setImmediate(r));
  }
  await resolveBareNames(allCites, laws, names, mainNames);
  // 찾지 못한 법률·시행령은 지난 판·시행 예정 판이 있는지 — 옛 법을 과거 사실로 인용했거나, 같은 이름의 새 법이 시행을 기다리는 경우
  // “…규칙”·“…규정”도 본다: 「지하수의 수질보전 등에 관한 규칙」(환경부령, 폐지)·폐지된 대통령령 「…규정」처럼 연혁이 있으면 고시·지침이 아니다
  const gone = new Map();
  progress('judge', 0, allCites.length);
  for (const name of names.filter((n) => laws.get(n) === null && (isStatute(n) || /(?:규칙|규정)$/.test(n)))) {
    try { gone.set(name, await lawStatus(allCites.find((x) => x.c.name === name).c.display)); } catch { /* 모르면 그대로 “찾을 수 없음” */ }
  }

  // 낫표 안 이름에서 “법”이 빠졌거나(「국가기술자격」) 조사가 든 것(「주민등록법에」) — 붙이거나 떼면 현행 법령과 꼭 맞을 때만
  // 그 법령으로 검사한다. 인용 자리마다 따로 본다(같은 낱말을 다른 곳에서 강조로 쓴 것까지 걸지 않게). 조회를 못 하면 그냥 넘긴다
  const typoOf = new Map(); // 인용(c) → { law, nameTypo }
  const typoTried = new Map(); // 후보 이름 → 법령 | null
  for (const x of allCites) {
    if (laws.has(x.c.name) || x.c.via !== '직접 인용') continue;
    const cand = nameTypoCandidate(x.c.display, x.c.context);
    if (!cand || ownName(compact(cand.to), ownPrefixes)) continue;
    if (!typoTried.has(cand.to)) {
      let hit = null;
      try { hit = await findExactLaw(cand.to); } catch { /* 조회 실패 — 판단하지 않음 */ }
      typoTried.set(cand.to, hit);
    }
    const law = typoTried.get(cand.to);
    if (law) typoOf.set(x.c, { law, renamedFrom: null, nameTypo: { to: law.name, ...(cand.josa ? { josa: cand.josa } : {}) } });
  }

  // 약칭으로만 인용한 조(“법 제7조”)인지 — 그 조에 그 법령 이름 글자가 없으면 이름을 고칠 곳이 아니다.
  // 이름 글자가 있는 조: 낫표로 직접 적었거나(닫는 낫표가 빠진 것 포함) “같은 법 시행령”처럼 그 조 안의 이름에 기대어 적은 것
  const aliasOnly = aliasOnlyFinder(allCites);
  // 이름 자체의 문제(바뀜·오기·없음) — 약칭으로만 인용한 조는 따로 세지 않고 이름이 적힌 조 아래에 묶는다 (아래 mergeAliasUses)
  const NAME_ISSUES = new Set(['renamed', 'notFound', 'localMissing', 'adminNotFound', 'upcomingLaw', 'pastLaw']);

  // 깨진 인용: 같은 조례·같은 조·같은 이슈는 한 번만
  const issues = [];
  const seen = new Set();
  const locOf = new Map(); // 이슈 → 인용 위치(시행 예정 판과 다시 맞댈 때)
  const push = (type, x, extra = {}, loc = null) => {
    const key = [type, x.ord.mst, x.c.article.label, x.c.name, extra.where ?? ''].join('|');
    if (seen.has(key)) return;
    seen.add(key);
    const issue = { type, ...ISSUE[type], law: x.c.display, ordinance: x.ord, article: x.c.article, context: x.c.context, ...extra };
    if (NAME_ISSUES.has(type) && aliasOnly(x)) issue.aliasOnly = x.c.via.match(/“(.+)”/)?.[1] ?? '약칭';
    // “같은 영”·“같은 법 시행령”으로 적어 이름을 앞 인용에서 가져온 것 — 가리킨 법령을 확실히 못 정했으면(짐작: 앞이 법률뿐인 “같은 영”,
    // 앞이 법률이 아닌 “같은 법 시행령” 등) ‘고쳐야 함’으로 띄우지 않고 확인할 곳으로, 까닭을 붙여 (지우지 않는다).
    // 확실히 정한 것(「지방공무원법」 … 같은 법 시행령 — 그런 시행령은 없음)은 진짜 틀린 인용이라 그대로
    const sr = x.c.sameRef;
    if (sr?.guessed && (issue.level === 'high' || issue.level === 'medium')) Object.assign(issue, { level: 'medium', sameRef: sr, why: SAME_REF_WHY(sr.word) });
    // 낫표 없이 적은 인용은 다른 이름의 일부였을 수 있어 ‘고쳐야 함’으로 띄우지 않고 확인할 곳으로
    if (x.c.bare) Object.assign(issue, { bare: true, ...(issue.level === 'high' ? { level: 'medium' } : {}), why: issue.why ?? '법령 이름을 낫표(「」) 없이 적은 인용입니다. 가리킨 법령이 맞는지 원문에서 확인하고, 고칠 때 낫표도 붙이세요.' });
    // 낫표 없이 적은 이름으로 약칭을 정했는데 그런 법령을 끝내 찾지 못한 것 — 이름을 잘못 끊어 읽었을 수 있어 확인할 곳으로(지우지 않음, 2026. 12. 24.)
    if (type === 'notFound' && x.c.nameRaw && !gone.get(x.c.name)?.past.length && issue.level === 'high') Object.assign(issue, { level: 'medium', why: issue.why ?? `약칭을 정한 곳에 법령 이름을 낫표(「」) 없이 적어(“${x.c.nameRaw}”) 이름을 정확히 읽지 못했을 수 있습니다. 원문에서 확인하고, 고칠 때 낫표도 붙이세요.` });
    // 별표(표)에서 읽은 인용 — 칸·줄이 끊겨 잘못 읽었을 수 있어 ‘고쳐야 함’으로 띄우지 않는다(지우지 않음).
    // 다만 법령 이름 전체가 옛 제명과 맞은 것(renamed)은 표 글이라도 오독 위험이 낮아 본문과 같이 둔다 — byeolpyo-scan.js annexLevel
    if (x.c.fromAnnex) {
      issue.fromAnnex = true;
      const lv = annexLevel(type, issue.level);
      if (lv !== issue.level) Object.assign(issue, { level: lv, why: issue.why ?? '별표 표에서 읽은 인용입니다. 표 칸이나 줄이 끊겨 잘못 읽었을 수 있으니 원문 별표에서 확인하세요.' });
    }
    if (loc) locOf.set(issue, loc);
    issues.push(issue);
  };
  let judged = 0;
  const okLocs = []; // 지금 법령에 있는 인용 위치 — 곧 바뀌는지 본다
  for (const x of allCites) {
    if (++judged % 100 === 0 || judged === allCites.length) progress('judge', judged, allCites.length);
    if (x.c.unclosed) push('bracket', x, { where: x.c.unclosed.find, unclosed: x.c.unclosed, ...(x.c.misplaced ? { fix: MISPLACED_FIX } : {}) });
    const r = laws.has(x.c.name) ? laws.get(x.c.name) : typoOf.get(x.c);
    if (r === undefined) continue; // 법령 이름이 아닌 것
    if (!r || r.failed) {
      if (!r) {
        const st = gone.get(x.c.name), kind = isStatute(x.c.name) || st?.past.length || st?.upcoming ? goneLawKind(x.c.context, x.c.display, st) : 'adminNotFound';
        // 시행 전인 자치법규 판이 같은 날(또는 그 뒤) 시행되는 새 법을 인용한 것은 맞는 인용이다 — 자치법규가 시행될 때는 그 법이 현행
        // (대구 수성구 자원봉사 지원 조례: 2027. 5. 20. 시행 판이 같은 날 시행되는 「자원봉사기본법」을 인용)
        // 지난 판이 있는 이름(한시법 「특정건축물 정리에 관한 특별조치법」)은 옛 법을 뜻했을 수 있어 그대로 낸다 — 처음 생기는 이름일 때만
        if (kind === 'upcomingLaw' && !st.past.length && futureOrdinanceOk(effectiveOf.get(x.ord.mst), st.upcoming.effective)) continue;
        // 부칙이 인용한 조의 시행일을 새 법 시행일(또는 그 뒤)로 맞춰 두었으면 문제가 아니다 — 지우지 않고 참고로, 까닭을 붙여
        // (지난 판이 있는 이름은 옛 법을 뜻했을 수 있어 그대로 확인 필요)
        const aligned = kind === 'upcomingLaw' && !st.past.length
          ? startsAligned({ addenda: addendaOf.get(x.ord.mst), article: x.c.article, context: x.c.context, law: x.c.display, lawEffective: st.upcoming.effective }) : null;
        // 저장본이 오래되면 ‘시행 예정’이던 법의 시행일이 이미 지났을 수 있다 — 기다린다고만 하지 않고 밝힌다
        const begun = kind === 'upcomingLaw' ? begunLaw(st.upcoming.effective) : null;
        push(kind, x, kind === 'upcomingLaw' ? { upcoming: st.upcoming, ...(begun ?? {}), ...(aligned ? { level: 'low', aligned, why: ALIGNED_WHY[aligned](st.upcoming.effective) } : {}) } : kind === 'pastLaw' ? { past: st?.past.slice(0, 5) ?? [], ...(pastLawDated(x.c.context, x.c.display) ? { level: 'low', dated: true, why: PAST_DATED_WHY } : {}) } : {});
      }
      continue;
    }
    if (r.nameTypo) push('nameTypo', x, { current: r.law.name, link: r.law.link, typo: r.nameTypo });
    if (r.local !== undefined) { if (r.own && !r.local) push('localMissing', x); continue; }
    if (r.admin) continue;
    // 공포번호로 옛 판을 밝혀 가리킨 인용(「주택건설촉진법」(법률 제6852호) 제20조)은 이름·조문을 현행과 맞대지 않는다
    if (x.c.pastVersion) continue;
    const titleOf = (l) => r.law.structure?.[`${l.jo}-${l.joSub || 0}`]?.title ?? null;
    const split = splitFor(x.c.name) ?? splitFor(x.c.display);
    if (r.renamedFrom) {
      // 인용한 조의 현행 제목을 나란히 — 전부개정·분법으로 같은 번호에 다른 내용이 들어섰는지 사람이 보게
      const at = x.c.locs.filter((l) => l.jo && !l.annex && !l.inRange);
      push('renamed', x, {
        current: r.law.name, link: r.law.link, wholeRevision: !!r.wholeRevision, annex: x.c.locs.some((l) => l.annex),
        locs: at.map(locText), locTitles: at.map((l) => `${locText(l)}${titleOf(l) ? `(${titleOf(l)})` : ''}`),
        // 분법된 법이면 내용 일부가 옮겨 간 법을 함께 (판정은 그대로, 안내만 — 41차 2-1)
        ...(split ? { split } : {}),
      });
    }
    if (r.abbrev) push('abbrev', x, { current: r.law.name, link: r.law.link });
    // 이 자치법규가 정한 약칭을 낫표에 넣은 것(「특별법」, 「법 시행령」) — 법령은 분명하니 표기만 알린다
    // (약칭을 “「특별법」”처럼 낫표째 정했으면 정의 문장까지 바뀌므로 정비안이 이름을 자동으로 바꾸지 않는다)
    // 가리키는 법령이 분명해 참고로만 보인다 (2026. 11. 정확도 측정: 확인할 곳 표본 12곳이 모두 이 가벼운 표기 문제였다)
    // 다만 「법 시행령」처럼 뜻 없는 약칭(“법”)에 꼬리를 붙여 낫표에 넣은 것은 이름으로 읽히지 않아 그대로 확인할 곳 (서울 김치산업 진흥 조례 제2조 — 표본에서 맞음)
    if (x.c.selfAlias) push(selfAliasType(x.c.selfAlias), x, { law: x.c.selfAlias, current: r.law.name, link: r.law.link, fix: ISSUE.selfAbbrev.fix, aliasQuoted: !!x.c.aliasQuoted });
    for (const loc of x.c.locs) {
      // “제44조의2호”인데 그 호는 없고 가지조가 있으면 끝의 “호”만 잘못 붙인 표기 (branchTypo)
      const bt = branchTypo(r.law, loc);
      if (bt) { push('joHo', x, { where: bt.from, current: r.law.name, link: r.law.link, typo: bt }); continue; }
      // “제1항”만 빼면 되는 조(soleHang)인지: 지금 그 조의 제목 낱말이 인용 문장에 있어야 — 조 번호가 바뀌어 다른 내용이 된 조(「수도법」 제51조
      // = 국가 전용수도)를 “표기만 다듬으면 됨”으로 덮지 않게, 아니면 없는 항·호(확인할 것)로 (24차 C5)
      const t0 = locIssue(r.law, loc);
      // 다만 “제1항제2호”의 그 호가 있거나 “제1항 각 호”로 적고 조에 호가 있으면 짜임이 맞으니 제목이 달라도 표기 문제로 둔다
      // (충북 도시정비 조례 제35조의2: 「공동주택 분양가격의 산정 등에 관한 규칙」 제9조제1항 각 호 — 그 조는 항 없이 호만 아홉)
      const t = t0 === 'soleHang' && !soleHangItems(r.law, loc, x.c.context) && !titleFits(r.law.structure?.[`${loc.jo}-${loc.joSub || 0}`]?.title, x.c.context) ? 'missingPart' : t0;
      const movedTo = r.law.structure?.[`${loc.jo}-${loc.joSub || 0}`]?.movedTo;
      const until = /^deleted/.test(t ?? '') ? pendingDeletion(r.law, loc) : null;
      if (until) { push('soonGone', x, { where: locText(loc), current: r.law.name, link: r.law.link, lawTitle: null, soon: { what: t, effective: until } }); continue; }
      if (t) push(t, x, { where: locText(loc), current: r.law.name, link: r.law.link, lawTitle: r.law.structure?.[`${loc.jo}-${loc.joSub || 0}`]?.title ?? null, ...(movedTo ? { movedTo } : {}), ...(split && t !== 'soleHang' ? { split } : {}), ...(loc.typo ? { typo: loc.typo } : {}) }, { law: r.law, loc });
      // 번호는 있는데 내용이 바뀐 항·호 (학칙 「지방공무원 복무규정」 제7조의7제8항 — 자녀돌봄휴가가 지금은 육아시간)
      // 같은 조의 다른 항·호에 그 이름이 있으면 번호가 밀렸을 수 있어 확인할 곳, 없으면 조례가 붙인 부름말일 수 있어 참고
      else if (!loc.typo) {
        okLocs.push({ x, law: r.law, loc });
        const d = contentDrift(r.law, loc, x.c.context);
        if (d) push(d.known ? 'changedPart' : 'namedPart', x, { where: locText(loc), current: r.law.name, link: r.law.link, lawTitle: r.law.structure?.[`${loc.jo}-${loc.joSub || 0}`]?.title ?? null, drift: d }, { law: r.law, loc });
        // 조만 인용해 조례로 정하는 근거로 든 곳 — 지금 그 조가 조례를 말하지 않고 제목도 맞지 않으면 확인할 곳(「지방자치법」 제22조 = 지금 주민소송, 정답지 b-11)
        else {
          const td = titleDrift(r.law, loc, x.c.context);
          if (td) push('changedArticle', x, { where: locText(loc), current: r.law.name, link: r.law.link, lawTitle: td.title, drift: td }, { law: r.law, loc });
        }
      }
      // “제2조의4호”로 적었지만 제2조제4호가 현행에 있으면 — 표기만 고치면 되는 것
      else if (loc.typo) {
        // 그 호(제31조제4호)도 가지조(제31조의4)도 현행에 있으면 어느 쪽인지 모른다 — 고치지 않고 두 후보를 보여 확인할 것으로 (24차 C7, 삼척 「식물방역법」)
        const sub = loc.typo.to.endsWith('항') ? loc.hang : loc.ho; // “제53조의1항”(항으로 읽음)도
        const br = !loc.hoSub && r.law.structure?.[`${loc.jo}-${sub}`];
        const both = br && !br.moved && !br.deleted;
        push('joHo', x, { where: loc.typo.from, current: r.law.name, link: r.law.link, typo: both ? { ...loc.typo, alt: `제${loc.jo}조의${sub}`, ambiguous: true } : loc.typo, ...(both ? { level: 'medium' } : {}) });
      }
    }
  }

  const nextOf = new Map(); // 법령 mst → 시행 예정 판들
  const nextsOf = async (law) => {
    if (!nextOf.has(law.mst)) { try { nextOf.set(law.mst, await upcomingVersions(law)); } catch { nextOf.set(law.mst, []); } }
    return nextOf.get(law.mst);
  };
  // 지금은 맞지만 공포된 개정이 시행되면 사라지거나 번호가 바뀌는 인용 — 참고로 미리 알린다. 조회를 못 하면 알리지 않는다
  // 법령마다 모아 보고 다 본 판은 바로 비운다 — 인용한 법령 모두의 예정 판을 쥐고 있으면 조례가 많은 곳(제주)에서 메모리가 모자란다(2026. 12. 23.)
  const soonOf = new Map(), okByLaw = new Map();
  for (const o of okLocs) if (o.loc.jo && !o.loc.annex) (okByLaw.get(o.law.mst) ?? okByLaw.set(o.law.mst, []).get(o.law.mst)).push(o);
  for (const [mst, list] of okByLaw) {
    const nexts = await nextsOf(list[0].law);
    for (const o of list) for (const next of nexts) {
      const soon = soonIssue(o.law, next, o.loc);
      if (soon) { soonOf.set(o, { ...soon, effective: next.effective }); break; }
    }
    if (nexts.length) nextOf.delete(mst); // 아래에서 또 필요하면 받아 둔 응답을 다시 읽는다
  }
  for (const o of okLocs) {
    const { x, law, loc } = o, soon = soonOf.get(o);
    if (soon) push('soonGone', x, { where: locText(loc), current: law.name, link: law.link, lawTitle: law.structure?.[`${loc.jo}-${loc.joSub || 0}`]?.title ?? null, soon });
  }

  mergeAliasUses(issues);

  // 현행에 없는 조·항·호가 시행 예정 판에는 있는지 — 있으면 곧 신설될 자리를 먼저 인용한 것이라 참고로 내린다
  // (서울 탄소중립 조례 제16조의2: 「탄소중립기본법」 제2조제12호의2는 2026. 9. 8. 공포, 2027. 3. 9. 시행). 조회를 못 하면 그대로 둔다
  for (const x of issues.filter((i) => ['missingPart', 'missingArticle'].includes(i.type) && locOf.has(i))) {
    const { law, loc } = locOf.get(x);
    const next = (await nextsOf(law)).find((v) => !locIssue(v, loc));
    if (next) Object.assign(x, { type: 'upcomingPart', ...ISSUE.upcomingPart, upcoming: { effective: next.effective } });
  }

  // 인용 뒤에 적은 이름이 지금 그 조에 없는 곳(참고) — 그 법령의 지난 판에서 그 조에 그 이름이 있었으면 법령이 바꾸거나 없앤 제도라 고쳐야 할 곳으로 올린다
  // (학칙 「지방공무원 복무규정」 제7조의7제8항 자녀돌봄휴가 → 지금 제9항 가족돌봄휴가). 지난 판에도 없던 이름, 연혁을 받지 못한 것은 그대로 참고
  const pastOf = new Map(), bodyOf = new Map();
  const loadPast = (v) => { if (!bodyOf.has(v.mst)) bodyOf.set(v.mst, loadVersion(v)); return bodyOf.get(v.mst); };
  for (const x of issues.filter((i) => i.type === 'namedPart' && locOf.has(i))) {
    const { law, loc } = locOf.get(x);
    try {
      if (!pastOf.has(law.mst)) pastOf.set(law.mst, pastVersions(law));
      const p = await pastName(law, loc, x.drift.word, { versions: await pastOf.get(law.mst), load: loadPast });
      if (p) Object.assign(x, { type: 'renamedPart', ...ISSUE.renamedPart, past: p });
    } catch { /* 연혁을 받지 못하면 참고 그대로 */ }
  }
  // 없는 항·호(확인 필요) — 지난 판의 그 자리 글이 지금 다른 번호에 거의 그대로 있으면 번호가 밀린 것이라 고쳐야 할 곳으로 올린다
  // (서울시립대 조례 「교육공무원법」 제11조의5제4항 → 지금 제11조의6제4항, 서울 도시숲 조례 「도시숲법」 제12조제2항 → 지금 제3항).
  // 확실하지 않거나 연혁을 받지 못하면 확인 필요 그대로(올리기만 하고 내리지 않는다)
  for (const x of issues.filter((i) => i.type === 'missingPart' && locOf.has(i))) {
    const { law, loc } = locOf.get(x);
    try {
      if (!pastOf.has(law.mst)) pastOf.set(law.mst, pastVersions(law));
      const m = await pastSpot(law, loc, x.context, { versions: await pastOf.get(law.mst), load: loadPast });
      if (m) Object.assign(x, { type: 'movedPart', ...ISSUE.movedPart, moved: m });
    } catch { /* 연혁을 받지 못하면 확인 필요 그대로 */ }
  }

  // 위임 공백 후보: 인용 중인 법률·시행령이 우리 단계에 조례로 정하라고 했는데, 그 조를 인용한 우리 자치법규가 없음
  // 우리 기관이 실제로 맡은 사무의 법령만 본다 — 어느 자치법규든 목적 조(제1조)에서 근거로 삼았거나, 자치법규 둘 이상이 인용한 법령
  // (시행령은 본법과 한 묶음). 자치법규 하나가 정의·준용으로 한 번 끌어 쓴 법령(재난 경보시설 조례의 「영화비디오법」,
  // 상수도 원인자부담금 조례의 「어촌·어항법」)은 그 사무를 맡는다는 뜻이 아니라서, 그 법령의 위임 조항을 공백 후보로 올리지 않는다
  const family = (n) => compact(n).replace(/시행령$/, '');
  const isPurpose = (a) => a?.label === '제1조' || /^목적$/.test(a?.title ?? '');
  const famOf = (x) => [x.c.name, laws.get(x.c.name)?.law?.name].filter(Boolean).map(family);
  // 기관·시설 이름이 아니라 그 사무의 내용(기준·범위·정원 …)을 가리키는 주제어
  const FEE_WORD = /과태료|사용료|수수료|점용료|대부료|이용료/;
  const ABSTRACT = /(기준|범위|정원|사항|방법|절차|요건|대상|종류|비율|한도|기간|분장사무)$/;
  // 법령 묶음(본법·시행령)의 조문 — 나머지 위임의 기관을 법령이 “둔다”고 못 박았는지 볼 때
  // 묶음마다 한 번만 모은다 (위임 조항마다 법령 전체를 다시 거르지 않게)
  const famCache = new Map();
  const familyOf = (lawName) => {
    const k = family(lawName);
    if (!famCache.has(k)) {
      const ls = [...new Map([...laws].filter(([n]) => mainNames.has(n)).map(([, v]) => v).filter((v) => v?.law && family(v.law.name) === k).map((v) => [v.law.name, v.law])).values()];
      famCache.set(k, { laws: ls, texts: ls.flatMap((l) => l.articles.map((a) => a.text)) });
    }
    return famCache.get(k);
  };
  // 그 기관을 통합해 둘 수 있게 한 새 기관 이름 (“센터와 … 를 통합하여 가족센터를 설치” — “센터”는 법령이 정한 줄임말)
  const successors = (lawName, terms) => successorsOf(familyOf(lawName).texts, terms);
  // 법령이 그 기관을 둔다고 했는지: 볼 수 있으면 true/false, 본법을 아무 자치법규도 인용하지 않아 묶음에 없으면 null(판단 못 함)
  const mandated = (lawName, terms) => {
    const { laws: fam, texts: famTexts } = familyOf(lawName);
    if (mandatedIn(famTexts, terms)) return true;
    return fam.some((l) => !/시행령$/.test(l.name)) ? false : null;
  };
  const purposeLaws = new Set(cites.filter((x) => isPurpose(x.c.article)).flatMap(famOf));
  const purposeOrds = new Map(); // 법령 묶음 → 그 법령을 목적 조에서 근거로 삼은 자치법규
  for (const x of cites.filter((y) => isPurpose(y.c.article))) for (const k of famOf(x)) purposeOrds.set(k, (purposeOrds.get(k) ?? new Set()).add(x.ord.mst));
  const baseLaws = new Set(purposeLaws);
  const citingOrds = new Map(); // 법령 묶음 → 인용한 자치법규
  for (const x of cites) for (const k of famOf(x)) citingOrds.set(k, (citingOrds.get(k) ?? new Set()).add(x.ord.mst));
  for (const [k, o] of citingOrds) if (o.size >= 2) baseLaws.add(k);
  // 낫표 없이 적은 근거 법령 — “이 조례는 지역보건법시행령 제2조 … 의 규정에 의하여”, “청소년기본법(이하 “법”이라 한다) 제11조”.
  // 다른 자치법규가 낫표로 인용한 법령 이름과 글자가 그대로 맞을 때만 근거 조례로 넣는다 (어느 법령을 볼지는 위에서 이미 정했다)
  const bareKeys = [...citingOrds.keys()].filter((k) => k.length >= 3).map((k) => [k, new RegExp(`(?<=^|[^가-힣]|는|은|및|과|와|고)${escRe(k)}(?=시행령|시행규칙|[^가-힣]|제\\d|에|의|및|과|와|$)`)]);
  for (const [mst, t] of purposeTexts) {
    for (const [k, rx] of bareKeys) {
      if (!rx.test(t)) continue;
      purposeOrds.set(k, (purposeOrds.get(k) ?? new Set()).add(mst));
      citingOrds.get(k).add(mst);
    }
  }
  let arts = null; // 모든 자치법규의 조 (제목+본문) — 낱말 둘이 한 조에 함께 있는지 볼 때
  const allArts = () => (arts ??= [...artsOf.values()].flat());
  // 낱말이 든 자치법규의 비율 — 그 기관 어디에나 나오는 흔한 말인지
  const dfMemo = new Map();
  const df = (w) => { const k = nameKey(w); if (!dfMemo.has(k)) dfMemo.set(k, texts.length ? texts.filter((t) => t.includes(k)).length / texts.length : 0); return dfMemo.get(k); };
  // 광역시 자치구: 상위 시 자치법규 — 그 조를 상위 시 조례가 정했는지 볼 때만, 처음 필요할 때 한 번 받는다
  const parentOrg = autonomousGu(home) ? home.org.split(/\s+/)[0] : null;
  let parentList = null;
  const parentOrds = new Map();
  const parentCites = async (lawName, d) => {
    if (!parentOrg) return false;
    if (!parentList) { try { parentList = await listOrgOrdinances(parentOrg, home.sidoKey); } catch { parentList = []; } }
    const citesOf = async (mst) => {
      if (!parentOrds.has(mst)) { try { parentOrds.set(mst, citedLaws(await getOrdinance(mst))); } catch { parentOrds.set(mst, []); } }
      return parentOrds.get(mst);
    };
    return parentCovers({ homeOrg: home.org, parentOrg, ownNames: [...ownNames.values()].map((o) => o.name), parentList, citesOf, lawName, jo: d.jo, joSub: d.joSub });
  };
  const gaps = [];
  // 우리 단계 몫인 위임 중 조례에 이미 있어 넘긴 것 — 광역 보고서에서 “산하 시·군·구 N곳은 조례에 있음”을 보일 때 쓴다
  const covered = new Set();
  let incidental = 0;
  // 인용을 적힌 이름별·찾은 법령 이름별로 미리 묶어 둔다 — 법령마다 인용 전체를 다시 훑지 않게(같은 원소, 같은 순서)
  const byCitedName = new Map(), byLawName = new Map();
  const group = (m, k, i) => { if (k == null) return; if (!m.has(k)) m.set(k, []); m.get(k).push(i); };
  cites.forEach((x, i) => { group(byCitedName, x.c.name, i); group(byLawName, laws.get(x.c.name)?.law?.name, i); });
  const citingOf = (name, lawName) => [...new Set([...(byCitedName.get(name) ?? []), ...(byLawName.get(lawName) ?? [])])].sort((a, b) => a - b).map((i) => cites[i]);
  let gapTick = 0, orgList = null;
  const orgOrds = () => (orgList ??= [...ordBodies].filter(([, o]) => /기구|사무분장|직제/.test(o.name)).map(([mst, o]) => ({ name: o.name, texts: artsOf.get(mst) })));
  progress('gaps', 0, laws.size);
  for (const [name, r] of laws) {
    if ((gapTick + 1) % 5 === 0 || gapTick + 1 === laws.size) progress('gaps', gapTick + 1, laws.size);
    if (++gapTick % 20 === 0) await new Promise((r) => setImmediate(r)); // 이벤트 루프 양보 (저장본 모드)
    // 훈령·예규만 인용한 이름은 위임 공백에서 뺀다 — 본 숫자와 따로라는 설계 (23차 E9)
    if (!r?.law || /시행규칙$/.test(name) || !mainNames.has(name)) continue;
    if (!baseLaws.has(family(name)) && !baseLaws.has(family(r.law.name))) { incidental++; continue; }
    const citing = citingOf(name, r.law.name);
    // 이 법령을 목적 조에서 근거로 삼은 자치법규(「행정기구 및 정원 조례」 ← 「행정기구와 정원기준 등에 관한 규정」)
    const implementing = purposeLaws.has(family(name)) || purposeLaws.has(family(r.law.name));
    const shown = citing.some((x) => isPurpose(x.c.article)) ? citing.filter((x) => isPurpose(x.c.article)) : citing;
    const citedJo = new Set(citing.flatMap((x) => [...x.c.locs.map((l) => `${l.jo}-${l.joSub || 0}`), ...spacedSubJos(x.c.context, x.c.locs)]));
    const citedLocs = citing.flatMap((x) => x.c.locs);
    for (const d of delegations(r.law, home)) {
      const ck = `${r.law.name}|${d.label}`;
      const plan = d.residual ? null : searchPlan(d.terms ?? topicTerms(d.title, d.sentence), d.sentence, { articleText: r.law.articles?.find((a) => a.jo === d.jo && (a.joSub || 0) === (d.joSub || 0))?.text, df });
      const jk = `${d.jo}-${d.joSub || 0}`;
      // 꾸밈말로 적은 대상(“사실상 노무에 종사하는 공무원의 범위”)은 낱말로 찾을 수 없어 인용만 본다 — 위임한 항을 집어 인용한 것만
      // (“제58조제1항 단서에 따라 노동운동이 허용되는 공무원”, “「지방공무원법」 제58조에 따른 공무원을 말한다”는 그 범위를 정한 것이 아니다)
      // 위임한 항을 집어 인용한 것은 다른 항의 공백까지 가리지 않는다.
      const requiredHang = plan?.hangOnly || d.hang;
      if (requiredHang && citesHang(citedLocs, d, requiredHang)) { covered.add(ck); continue; }
      const sameArticle = (l) => l.jo === d.jo && (l.joSub || 0) === (d.joSub || 0);
      if (!requiredHang && citedJo.has(jk) && (d.optional || citedLocs.some((l) => sameArticle(l) && l.hang && !l.inRange))) {
        covered.add(ck);
        continue;
      }
      if (gaps.some((g) => g.law === r.law.name && g.label === d.label)) continue;
      // “이 법 시행에 필요한 사항은 … 조례로 정한다” — 무엇을 정하라는 위임이 아니라, 그 법을 목적 조에서 근거로 삼은 조례가 있으면 정한 것이다(공직자윤리법 제21조, 2026. 12. 24.)
      if (/이\s*(?:법|영)(?:의)?\s*시행에\s*(?:관하여\s*)?필요한\s*사항은/.test(d.sentence) && purposeOrds.get(family(r.law.name))?.size) { covered.add(ck); continue; }
      // 주제어가 우리 자치법규(제명·조문 어디든)에 이미 나오면 조 번호만 안 적었을 가능성이 커서 공백으로 보지 않는다
      // (자치법규 목록을 시험으로 일부만 읽었으면 판단하지 않는다)
      if (limit) continue;
      if (orgSetupCovered(r.law.name, d, orgOrds())) { covered.add(ck); continue; }
      const travel = travelPenalty(r.law.name, d, d.joSub === 8 ? [...ordBodies].map(([mst, o]) => ({ name: o.name, arts: artsOf.get(mst) ?? [], heads: artHeads.get(mst) ?? [] })) : []);
      if (travel?.done) { covered.add(ck); continue; }
      let terms = d.terms ?? topicTerms(d.title, d.sentence), plainOnly = false, otherAsk = null, otherName = null, weakAsk = null;
      // 조 번호만 적었다면 인용한 조례 안에 대상도 있어야 한다. 다른 조례의 같은 말로 넘기지 않는다.
      const articleCites = !plan?.hangOnly && !d.optional && citedJo.has(jk)
        ? citing.filter(({ c }) => c.locs.some((l) => sameArticle(l) && !l.hang) || spacedSubJos(c.context, c.locs).includes(jk))
        : [];
      const ref = bestCiting(articleCites, r.law.name);
      // 같은 제도의 기준과 절차는 제도 이름만으로 구분할 수 없다. 서로 다른 항에만 대상 낱말을 더 본다.
      const detail = d.hang && compact(d.sentence).match(/(기준|절차|방법|범위|요건|대상|비율|한도|기간|이율|상환|기한|정원)[은는].*조례로/)?.[1];
      if (ref || detail || terms.length) {
        // 법령이 그 기관을 다른 기관과 통합해 새 기관을 둘 수 있게 했으면 새 기관이 있어도 정한 것
        // (건강가정기본법 제35조의2 “센터와 … 다문화가족지원센터를 통합하여 가족센터를 설치ㆍ운영할 수 있다” → 가족센터 조례가 있으면 건강가정지원센터도)
        // 법령 이름이 바뀌었으면 옛 이름의 낱말로도 — 「성별영향분석평가법」→「성별영향평가법」: 관악구는 “성별영향분석평가위원회”로 둔다
        const oldStem = (n) => compact(n ?? '').replace(/(?:에관한)?(?:특별법|기본법|법률|법)(?:시행령)?$/, '');
        const [nowS, oldS] = [oldStem(r.law.name), oldStem(r.law.previousName)];
        // (“주택”처럼 짧은 이름은 다른 낱말 속에도 들어 있어 4글자 이상일 때만)
        const renamed = (w) => (oldS && nowS.length >= 4 && oldS !== nowS && w.includes(nowS) ? [w.replace(nowS, oldS)] : []);
        // 찾는 낱말은 위임한 항의 대상에 맞춘다(searchPlan) — 조 제목이 첫 항 이야기면(“집단행위의 금지”) 그 낱말로는 정했는지 알 수 없다
        const look = plan?.terms ?? terms;
        const keys = [...new Map([...look, ...successors(r.law.name, look)].flatMap((w) => termVariants(w).flatMap((v) => [v, ...renamed(v)])
          .map((v) => [nameKey(v), /평생학습관$/.test(w) && /평생학습센터$/.test(v)]))).entries()];
        const hit = (t) => keys.some(([k, hall]) => coveredBy(t, k, hall));
        // 기관 이름(…위원회·…센터·…단·…기금)을 정하라는 위임은 그 기관 이름이 나와야 정한 것 — 앞 낱말(“적극행정”)만 든 조례는 그 기관을 둔 조례가 아니다
        // (「지방공무원 적극행정 운영규정」 제17조의2 적극행정 보호지원단 ← 「대전광역시 적극행정 운영 조례」, 법제처 마련현황 미마련 2026. 12. 16.).
        // 여기서 넘기지 않으면 아래 위원회 이름 맞대기·다른 이름 후보(확인할 것)로 간다
        // “지방위원회”처럼 법이 붙인 두루 이름은 지자체가 제 이름(대전광역시 지속가능발전위원회)으로 두므로 기관 이름으로 보지 않는다
        const inst = look.filter((w) => w.length >= 4 && NAMED_BODY.test(w) && !/^(?:지방|지역|시ㆍ도|시ㆍ군ㆍ구)(?:위원회|협의회|협의체|센터|기구)$/.test(w));
        const instKeys = inst.length ? [...new Map([...inst, ...successors(r.law.name, inst)].flatMap((w) => termVariants(w).flatMap((v) => [v, ...renamed(v)]).map((v) => [nameKey(v), /평생학습관$/.test(w) && /평생학습센터$/.test(v)]))).entries()] : null;
        // 자치법규 다섯 건 중 한 건 넘게 나오는 낱말(“관한”·“따른”·“구축”·“규정”)은 그 위임을 정했다는 증거가 못 된다 — 그런 낱말로만 겹치면 넘기지 않는다
        // (우리 판단 — 2026. 12. 16. 대전 본청에서 이런 낱말로만 ‘이미 정함’으로 본 위임 19건: 「고등교육법 시행령」 제71조의8 “구축”·“대한”, 「지속가능발전 기본법」 제14조 “따른”)
        const strongKeys = keys.filter(([k]) => df(k) < WEAK_DF);
        // (흔한 낱말뿐인데 그 법령을 목적 조에서 근거로 삼은 조례가 있으면 예전대로 — 「행정기구와 정원기준 등에 관한 규정」 제30조 “규정”, 법제처도 마련으로 봄)
        const textHit = instKeys ? (t) => instKeys.some(([k, hall]) => coveredBy(t, k, hall)) : strongKeys.length || !implementing ? (t) => strongKeys.some(([k, hall]) => coveredBy(t, k, hall)) : hit;
        const matches = (t) => (!detail || t.includes(detail)) && (!plan?.with || t.includes(plan.with))
          && (hit(t) || (!keys.length && detail && !plan?.bare));
        if (ref) {
          // 조 제목과 위임한 항의 대상이 다를 수 있다(119구조대와 119시민수상구조대).
          const subject = d.sentence.match(/([가-힣0-9]{4,})의\s*(?:운영|설치|구성|관리)/)?.[1];
          // “연간 회의 총일수와 … 회기는 … 조례로” ← 「○○시의회 회기운영 등에 관한 조례」 — 정하라는 대상이 그 조를 인용한 조례의 제명에 있다(지방자치법 제56조②)
          const given = d.sentence.match(/([가-힣]{2,})(?:은|는)\s*(?:해당\s*|그\s*)?(?:지방자치단체의\s*)?조례로\s*정/)?.[1];
          const found = articleCites.some(({ ord, c }) => {
            const title = nameKey(ord.name);
            if (localNamed(r.law.name, d, ord.name, (artHeads.get(ord.mst) ?? []).find(([l]) => l === c.article?.label)?.[1])) return true;
            if (given && !GENERIC.test(given) && !ABSTRACT.test(given) && title.includes(given)) return true;
            // “공무원종류별 정원책정기준은 … 조례로” ← 인용한 정원 조례의 “제3조(정원책정기준)” (정원기준 규정 제24조, 원주시·통영시·가평군, 2026. 12. 24.)
            if (given?.length >= 5 && !GENERIC.test(given) && (artHeads.get(ord.mst) ?? []).some(([, t]) => nameKey(t ?? '').includes(given))) return true;
            // 조 제목이 흔한 말뿐이면(“과태료의 부과”, “사용료”) 그 조를 인용한 우리 조의 제목이 같은 말인지로 (옥외광고물법 시행령 제55조, 공유재산법 시행령 제14조)
            if (!d.hang && !keys.length && FEE_WORD.test(d.title)) {
              const head = nameKey((artHeads.get(ord.mst) ?? []).find(([l]) => l === c.article?.label)?.[1] ?? '');
              if (head.includes(d.title.match(FEE_WORD)[0])) return true;
            }
            if (plan?.bare) return title.includes(plan.bare) && title.includes(plan.act);
            // 찾을 낱말이 없는 위임은 문장의 대상(“공무원의 복무에 필요한 사항” → 복무)이 인용한 조례 제명에 들었는지로 본다
            // (지방공무원법 제59조 “위임규정” ← 「대전광역시의회 지방공무원 복무 조례」 오탐, 2026. 12. 12. 리더 검토)
            const about = !keys.length && !detail ? d.sentence.match(/([가-힣]{2,})에\s*(?:필요한|관한|관하여)/)?.[1] : null;
            if (about && title.includes(about)) return true;
            const articles = artsOf.get(ord.mst) ?? [];
            if (subject && !detail && title.includes(subject)) return true;
            // “실ㆍ국ㆍ본부의 설치와 그 분장사무는 조례로” ← 인용한 조례에 “실ㆍ국ㆍ본부의 설치” 조가 있으면 정한 것
            const listed = d.sentence.match(/([가-힣]+(?:ㆍ[가-힣]+)+)의\s*(?:설치|구성)/)?.[1];
            if (listed && !detail && (artHeads.get(ord.mst) ?? []).some(([, t]) => nameKey(t ?? '').includes(`${nameKey(listed)}의설치`))) return true;
            // “비용”처럼 앞 항을 받는 말은 제목의 구체적인 대상이 조례 제명에도 쓰였는지 본다.
            if (plan?.with && !detail && look.some((w) => w.length >= 4 && title.includes(w))) return true;
            return matches(title) || articles.some(matches);
          });
          // “조례로 정하는 바에 따라 … 하여야 한다” 꼴은 그 조를 인용한 조례가 그 의무를 이행하는 조례다 (「지방소방기관 설치에 관한 규정」 제5조 ← 행정기구 및 정원 조례, 법제처도 마련으로 봄)
          if (found || d.byOrd) { covered.add(ck); continue; }
          const before = d.ask; // 앞에서 붙인 물음(“교육원을 두지 않은 시·도에 필요한 위임입니다”)을 지우지 않는다(2026. 12. 25.)
          d.ask = travel ? `「${travel.ordinance}」 ${travel.article}에 가산징수는 있지만 징수 절차는 보이지 않습니다. 절차까지 정했는지 확인하세요.`
            : `「${ref.ord.name}」 ${ref.c.article.label}에서 인용했습니다. 이 조례에 위임한 내용까지 정했는지 확인하세요.`;
          if (before && !d.ask.includes(before)) d.ask = `${before.replace(/[.\s]+$/, '')}. ${d.ask}`;
        }
        // “제1항에 따른 수수료”처럼 흔한 말을 받는 위임은 제목 낱말(건축허가)과 그 말이 한 조 안에 함께 있어야 — 공무원 행동강령의 “건축허가”는 아니다
        // 낱말은 겹치는데 기관 이름이 없거나 흔한 낱말뿐이면 지우지 않고 ‘확인할 것’으로 (놓침 금지) — 아래에서 다른 근거를 찾으면 그쪽이 먼저
        if (!ref && !(plan?.with || detail) && !texts.some(textHit)) {
          const seen = keys.filter(([k, hall]) => texts.some((t) => coveredBy(t, k, hall))).map(([k]) => k);
          if (seen.length) weakAsk = `우리 자치법규에 ‘${seen.slice(0, 3).join('’, ‘')}’${instKeys ? ` 낱말은 나오지만 ‘${inst[0]}’ 같은 기관 이름은 보이지 않습니다` : '만 겹칩니다(자치법규 곳곳에 나오는 낱말)'} — 이 위임을 정한 조례가 있는지 확인하세요`;
          // 회계감사인은 지방직영기업에만 둔다(지방공기업법 제2조①·제35조의2①) — 직영기업이 없는 곳에도 뜨므로 그 조건을 함께 적는다 (2026. 12. 24.)
          if (weakAsk && nameKey(r.law.name) === '지방공기업법' && d.jo === 35 && d.joSub === 2) weakAsk += '. 지방직영기업(상하수도 등)을 운영하지 않으면 해당이 없습니다';
        }
        if (!ref && travel) weakAsk = `「${travel.ordinance}」 ${travel.article}에 가산징수는 있지만 징수 절차는 보이지 않습니다. 절차까지 정했는지 확인하세요`;
        // 제목 낱말만 겹치고 맡긴 제도의 이름은 우리 자치법규 어디에도 없다 — 임의 제도라 참고로 남긴다 (mayObject)
        if (!ref && (plan?.with || detail ? allArts().some(matches) : texts.some(textHit))) {
          if (!d.object || texts.some((t) => t.includes(nameKey(d.object)))) { covered.add(ck); continue; }
          d.optional = true;
          d.mayInst = d.object;
        }
        if (!ref && plan?.bare && [...ownNames.keys()].some((n) => n.includes(plan.bare) && n.includes(plan.act))) { covered.add(ck); continue; }
        // 위임 문장이 조례로 넘긴 대상으로도 — “지방의회나 그 위원회에 출석하여 답변할 수 있는 관계 공무원은 조례로 정한다”(지방자치법 제51조③)
        // → 우리 조례에 “관계공무원”과 “출석”·“답변”이 함께 있으면 정한 것 (서울 중구의회 기본 조례 제49조③). 조 제목(“행정사무처리상황의 보고와 질의응답”)만으로는 못 찾는다
        const subj = d.sentence.match(/([가-힣\s]{4,80}?)(?:은|는)\s*(?:해당\s*)?(?:지방자치단체의\s*)?조례로\s*정/)?.[1]?.trim() ?? '';
        // 대상은 마지막 꾸밈말(…하는·…있는·…한) 뒤의 명사구 — “출석하여 답변할 수 있는 관계 공무원” → 관계공무원 (“… 대신하는 경우 위원장” → 위원장, 너무 짧아 쓰지 않음)
        const head = compact(subj.split(/(?:하는|있는|되는|한|된|경우)\s+/).pop() ?? '');
        const acts = [...subj.matchAll(/([가-힣]{2})(?:하여|할\s*수|하는)/g)].map((m) => m[1]).filter((v) => !GENERIC.test(v));
        // 대상과 동작은 한 조 안에 함께 있어야 하고, 그 조례가 같은 법령(묶음)을 인용해야 한다 — 「서초구 지하수 조례」의 “위원회가 … 관계공무원에게 출석하여 답변하게”는 아니다
        if (head.length >= 4 && !/(?:사항|것|등|기준|방법|절차|범위|내용)$/.test(head) && acts.length
          && [...(citingOrds.get(family(r.law.name)) ?? [])].some((m) => (artsOf.get(m) ?? []).some((t) => t.includes(head) && acts.every((v) => t.includes(v))))) { covered.add(ck); continue; }
        // “청사의 면적기준은 … 대통령령으로 정하는 범위에서 … 조례로”(공유재산법 제94조의3②) — 조 제목(“지방자치단체의 청사운영”)에는 흔한 말뿐이다.
        // 그 법을 근거로 삼은 조례의 한 조에 대상ㆍ항목ㆍ기준이 함께 있으면 정한 것(충북 공유재산 관리 조례 제46조② “청사 … 면적 … 기준 면적”, 2026. 12. 25.)
        const std = d.sentence.match(/([가-힣]{2,})의\s*([가-힣]{2,4})기준은\s[^.]{5,90}?범위에서\s*(?:해당\s*)?(?:지방자치단체의\s*)?조례로\s*정/);
        // 목적 조에 법 이름을 적지 않은 조례는 제명으로 맞댄다(「대전광역시 공유재산 관리 조례」 제40조① “청사 … 표준설계면적기준”)
        const kin = (word) => [...new Set([...(purposeOrds.get(family(r.law.name)) ?? []), ...[...ownNames].filter(([n]) => n.includes(word) && /조례$/.test(n)).map(([, o]) => o.mst)])];
        if (std && kin(String(r.law.name).match(/^[가-힣]{4,}(?=\s)/)?.[0] ?? '\0').some((m) => (artsOf.get(m) ?? []).some((t) => t.includes(std[1]) && t.includes(std[2]) && t.includes('기준')))) { covered.add(ck); continue; }
        // 표창은 조례에서 “포상”ㆍ“시상”으로도 적는다 — 그 법을 근거로 삼은 조례에 그런 조가 있으면 정한 것(국민체육진흥법 시행령 제13조③ ← 충청북도 체육진흥 조례 제23조)
        if (/표창제도/.test(d.sentence) && kin(/^국민체육진흥법/.test(r.law.name) ? '체육진흥' : '\0').some((m) => (artHeads.get(m) ?? []).some(([, t]) => /표창|포상|시상/.test(t ?? '')))) { covered.add(ck); continue; }
        // 법령이 다른 위원회가 그 기능을 대신할 수 있게 했으면, 그 법령을 근거로 삼은(제1조에서 인용한) 우리 조례의 위원회 조에
        // 같은 일의 이름이 위원회 이름(조 제목, 또는 본문에서 “○○위원회(이하 …)를 둔다”로 정한 이름)에 들면 둔 것으로 본다 —
        // 이름 전체(처우개선위원회 → “처우개선”, 지역보건의료심의위원회 → “보건의료”), 또는 앞 두 글자가 위원회 이름과 그 조례 이름 둘 다에 들 때
        // (하동군 「사회복지사 등의 처우 및 지위 향상에 관한 조례」 제10조 “사회복지사 등 처우 및 지위향상위원회”).
        // 응모·수상자를 고르는 심사·선정 위원회는 정책 위원회의 일을 대신하지 않는다 (「안양시의회 청소년의회 운영에 관한 조례」 “청소년의회활동 심사위원회”)
        // 기능 낱말(정책·심의 …)이 붙은 이름은 그 낱말까지 들어야 한다 — “청소년정책위원회”는 “청소년” 들어간 위원회(난독증 아동ㆍ청소년 지원위원회)면 다 되는 것이 아니다
        // 근거 조례는 법령 묶음으로 — 지역보건법 위임을 「지역보건법 시행령」을 근거로 든 조례가 맡기도 한다 (낫표 없이 적은 근거도)
        // 위원회·협의회 이름은 옛 이름·합친 이름으로 두기도 해서 모든 위원회 위임에 이름 규칙을 쓰고, 다른 위원회가 대신할 수 있는 위임만 더 넓게 본다
        // “○○전문 자문기구”처럼 주제어가 둘로 나뉘면 붙여서 — 그 기구를 조례는 “○○진흥협의회”로 두기도 한다 (경남 과학기술진흥조례)
        const bodies = terms.map((w, i) => (/^(?:자문)?기구$/.test(w) && i > 0 ? terms[i - 1] + w : w)).filter((w) => /(?:위원회|협의회|기구)$/.test(w));
        if (bodies.length && [...(purposeOrds.get(family(r.law.name)) ?? [])].some((m) => (titlesOf.get(m) ?? []).some((c) => bodies.some((w) => committeeMatch(w, c, { substitutable: !!d.substitutable }))))) { covered.add(ck); continue; }
        // 이름 사이에 말이 끼어든 위원회 — “지역혁신대학지원위원회” ↔ 「대전광역시 지역혁신중심 대학지원체계(RISE) 위원회 설치 및 운영 조례」 (24차 C10)
        if (bodies.length && texts.some((t) => bodies.some((w) => splitBodyMatch(w, t)))) { covered.add(ck); continue; }
        // 근거 법령을 적지 않은 조례도 — 조례 이름에 그 일의 낱말이 들고 위원회 이름이 엄격히 맞으면 (「경상남도 과학기술진흥조례」 제1조는 법을 인용하지 않는다)
        if (bodies.length && [...titlesOf.values()].some((cs) => cs.some((c) => bodies.some((w) => {
          const core = compact(w).replace(/(?:(?:전문)?(?:자문)?기구|위원회|협의회)$/, '').replace(/^(?:지방|지역)/, '').replace(new RegExp(`(?:${BODY_FN})$`), '');
          return core.length >= 3 && c.ord.includes(core) && committeeMatch(w, c);
        })))) { covered.add(ck); continue; }
        // 법이 위원회 이름만 바꾼 경우(탄소중립기본법 제22조 “지방기후위기대응위원회” ← 조례 “2050 탄소중립녹색성장위원회”) —
        // 그 법령을 근거로 삼은 조례가 법과 같은 목적 문장(“…에 관한 사항을 심의ㆍ의결하기 위하여”)으로 위원회를 두었으면 같은 위원회다
        const purpose = bodies.length ? bodyPurpose(r.law.articles?.find((a) => a.label === d.label)?.text, bodies) : '';
        if (purpose && [...(purposeOrds.get(family(r.law.name)) ?? [])].some((m) => (titlesOf.get(m) ?? []).some((c) => samePurpose(purpose, c.lead, r.law.name)))) { covered.add(ck); continue; }
        // “처우 개선을 위하여 「해남군 각종 위원회 구성 및 운영 조례」에 따라 위원회를 설치·운영할 수 있다” — 위원회를 다른 조례에 맡겨 두었다.
        // 그 조례에 이 위원회가 있는지는 프로그램이 이름으로 가릴 수 없어 담당자 확인으로 돌린다
        // 다른 위원회 조례의 기능 조가 이 법의 심의사항을 맡았으면 대신하게 한 것 — 「대전광역시 사회보장위원회 운영 조례」 제2조 “「국민기초생활 보장법 시행령」 제29조제1항에 해당하는 사항”(2026. 12. 26.)
        if (d.substitutable && [...(citingOrds.get(family(r.law.name)) ?? [])].some((m) => (artHeads.get(m) ?? []).some(([, t], i) => /기능|심의\s*사항|업무/.test(t ?? '') && ((x) => /위원회/.test(x) && /심의|자문|의결/.test(x) && x.includes(nameKey(r.law.name.replace(/\s*시행(?:령|규칙)$/, ''))))((artsOf.get(m) ?? [])[i] ?? '')))) { covered.add(ck); continue; }
        if (d.substitutable && bodies.length) {
          const core2 = compact(bodies[0]).replace(/(?:위원회|협의회)$/, '').replace(/^(?:지방|지역)/, '').slice(0, 2);
          const ref = [...(purposeOrds.get(family(r.law.name)) ?? [])].flatMap((m) => artsOf.get(m) ?? [])
            .map((t) => (t.includes(core2) ? t.match(/「([^」]{2,60}조례)」에따라[^.]{0,30}?위원회를(?:설치|두)/)?.[1] : null)).find(Boolean);
          if (ref) otherAsk = `이 일을 맡을 위원회를 「${ownNames.get(nameKey(ref))?.name ?? ref}」에 따라 두도록 해 두었습니다 — 그 조례에 이 위원회가 실제로 있는지 확인하세요`;
        }
        // “○○규정을 조례로” — 그 규정은 보통 “○○ 조례”라는 이름으로 둔다(「강릉시 어항 관리 조례」, 「고흥군 어항관리 및 사용료 징수에 관한 조례」).
        // 그 법령을 인용한 우리 조례의 이름에 “○○”가 들 때만 (「사무위임 조례」·「공공급식 … 공급 지원 조례」에 우연히 걸리지 않게)
        const stems = terms.filter((w) => /^[가-힣]{2,}규정$/.test(w)).map((w) => w.replace(/규정$/, ''));
        if (stems.length && citing.some((x) => /조례$/.test(nameKey(x.ord.name)) && stems.some((st) => nameKey(x.ord.name).includes(st)))) { covered.add(ck); continue; }
      } else {
        const plain = plainWords(d.title), head = lawHead(r.law.name);
        if (!plain.length || head.length < 2) continue; // 주제를 잡을 말이 없으면 판단하지 않는다
        if (texts.some((t) => t.includes(nameKey(head)) && plain.some((w) => t.includes(w)))) { covered.add(ck); continue; }
        terms = [head, ...plain];
        plainOnly = true;
      }
      // 나머지 위임(“그 밖에 …”, “…에서 규정한 사항 외에 …”)은 법령이 그 기관을 “둔다”고 못 박았을 때만 공백 후보
      // (혁신도시발전위원회 — 법 제31조가 시·도에 둔다). “둘 수 있다”면 조례가 없어도 된다. 본법을 못 보면 판단하지 않고 남긴다
      const mandate = d.residual && terms.length && !plainOnly ? mandated(r.law.name, terms) : undefined;
      if (d.residual && (d.selfMay || !terms.length || plainOnly || mandate === false)) continue;
      // 기관·시설 이름이 아니라 기구 설치기준·사업범위·정원처럼 그 법령의 사무 자체를 정하라는 위임은,
      // 그 법령을 근거로 삼은 자치법규가 있으면 거기서 정한 것으로 본다 (「행정기구 및 정원 조례」가 실·국을 정함).
      // 고유한 기관 이름(소방체험관·○○센터)이 잡히면 꼬리와 상관없이 후보로 남긴다
      // 목적 조에 법 이름을 쓴 것만으로 각 항의 기준과 절차까지 정했다고 볼 수 없다.
      if (!ref && (!d.hang || d.byOrd) && implementing && (plainOnly || terms.every((w) => ABSTRACT.test(w)))) continue;
      // 학교·교육감 사무는 교육청 조례 몫
      if (/교육감|학교|유치원|교육비특별회계|교육지원청|하급교육행정기관/.test(d.sentence + d.title)) continue;
      // 시행령이 “둔다”고 해도, 근거로 든 본법 조항이 “필요한 경우 … 구성ㆍ운영할 수 있다”면 조건부 — 상위법이 우선
      // (재난안전법 시행령 제73조의9 지역안전협의회 ← 법 제66조의11⑥ “… 구성ㆍ운영할 수 있다”)
      let baseMay = false;
      if (!d.optional && /시행령$/.test(r.law.name) && terms.length && !plainOnly) {
        const base = familyOf(r.law.name).laws.find((l) => !/시행(령|규칙)$/.test(l.name));
        if (base) baseMay = baseMayFor(base.articles, d.lawRefs ?? [], terms, home, d.sentence);
      }
      // 같은 법령 묶음의 다른 조가 그 기관을 목록으로 들며 “… 두어 운영할 수 있다”고 한 경우도 조건부
      if (!d.optional && !baseMay && terms.length && !plainOnly) baseMay = listedMay(familyOf(r.law.name).texts, terms);
      // 광역시 자치구: 그 일을 상위 시 조례가 조 번호로 인용해 정했으면(「대전광역시 건축 조례」 제23조 “법 제17조제2항 … 수수료는 별표 1과 같다”)
      // 자치구 몫의 공백이 아니다. 우리 구에 같은 이름의 자치법규가 없을 때만, 위원회·센터처럼 기관을 두는 위임은 구마다 두므로 보지 않는다.
      // 의무 위임만 — 조건부(“…하려는 경우”, “할 수 있다”)는 구가 그 일을 맡을 때의 이야기라 상위 시 조례로 가리지 않는다
      // 위임 문장이 “해당 ○○청이 속해 있는 지방자치단체의 조례”로 정하라 했고 그 일을 구청장도 맡으면, 구 몫은 상위 시 조례로 가리지 않는다
      // 상위 시의 조 번호만으로 구의 개별 위임이 이행됐는지 알 수 없다.
      if (!ref && !d.hang && parentOrg && !d.optional && !baseMay && !terms.some((w) => INSTITUTION_END.test(w)) && !authorityOwnOrdinance(d.sentence, familyOf(r.law.name).texts) && await parentCites(r.law.name, d)) { covered.add(ck); continue; }
      // 다른 이름으로 이미 두었을 수 있는 기구 — 공백 목록에서 빼지 않고 ‘확인할 것’으로만 낮춘다
      // (진짜 공백을 가리면 영영 못 찾는다 — 아무리 확실해 보여도 어느 조례를 보고 낮췄는지 적어 사람이 판단하게 한다)
      //   ① 이름의 핵심어(유산위원회·학습센터)가 든 기구를 그 법령을 목적 조에서 근거로 삼은 조례가 두고 있음 (basis: 'purpose')
      //      「경기도 문화유산과 자연유산의 보존 및 활용에 관한 조례」 제42조 경기도유산위원회, 「인제군 평생교육진흥 조례」 제23조 읍ㆍ면 행복학습센터
      //   ② 그 법령을 인용한 조례가 두고 있음 (basis: 'citing'), ③ 읍·면·동에 두는 기구로 정한 다른 조례 (basis: 'level') — 「이천시 주민자치학습센터 설치 및 운영 조례」
      //   ④ 법령 이름과 조 번호를 낫표 없이 적은 조가 있음 (basis: 'bare') — “평생교육법 제21조의3에 따라”
      if (!otherAsk && !d.optional && !baseMay && !d.ask) {
        const fams = [family(name), family(r.law.name)];
        const inSet = (m, mst) => fams.some((k) => m.get(k)?.has(mst));
        if (!plainOnly) otherName = otherNameCandidate({ terms, wording: d.title + ' ' + d.sentence, ords: ordBodies, inPurpose: (mst) => inSet(purposeOrds, mst), inCiting: (mst) => inSet(citingOrds, mst) });
        if (!otherName && !plan?.hangOnly) {
          for (const [mst, ts] of artsOf) {
            const i = ts.findIndex((t) => bareCites(t, r.law.name, d.label));
            if (i < 0) continue;
            const [label, title] = artHeads.get(mst)?.[i] ?? [];
            otherName = { basis: 'bare', ordinance: ordBodies.get(mst)?.name ?? '', article: label ?? '', articleTitle: title ?? '' };
            break;
          }
        }
        if (otherName) otherAsk = otherNameAsk(otherName);
      }
      // 통합 직후라 자료가 덜 들어온 기관(전남광주 본청)은 옛 광역시 조례(「광주광역시 건축 조례」)를 못 봤을 수 있다 — 의무는 확인할 것으로 (24차 C12)
      const partialAsk = isMerging(home) && !d.optional && !d.ask ? { ask: '통합 직후 자료라 옛 광역시·도 조례를 보지 못했을 수 있습니다 — 옛 조례에 이미 정해져 있는지 확인하세요' }
        : weakAsk && !d.optional && !baseMay && !d.ask && !otherAsk ? { ask: weakAsk, weakAsk: true }
        // “조례로 정하는 바에 따라 … 지급한다ㆍ관리하여야 한다” 꼴은 그 일을 다루는 다른 조례(복무ㆍ주차장 조례)에 이미 들어 있기 쉽다 — 이 법령을 인용한 조례가 있으면 확인할 것으로
        //   법제처가 ‘미마련’으로 본 것은 아래 마련현황 대조에서 다시 고칠 것으로 (우리 판단 — 2026. 12. 16. 구 대조: 「지방공무원 수당 등에 관한 규정」 제18조의5는 복무 조례 제19조, 「주차장법」 제17조는 주차장 조례 제8조로 법제처가 마련 처리)
        : d.byOrd && !d.optional && !baseMay && !d.ask && !otherAsk && citing.length ? { ask: `법이 “조례로 정하는 바에 따라” 하라고 한 일입니다. 이 법령을 인용한 「${bestCiting(citing, r.law.name).ord.name}」 같은 조례에 이미 들어 있을 수 있으니 확인하세요`, byOrdAsk: true } : {};
      if (!d.optional && !d.ask && !otherAsk && bigCityOnly(d.sentence, home?.org)) partialAsk.ask = `${partialAsk.ask ? `${partialAsk.ask}. ` : ''}인구 50만명 이상의 시만 해당합니다. 그보다 작으면 시ㆍ도 조례를 따릅니다`;
      // 임의 제도인데 그 제도 이름이 우리 다른 자치법규 본문에 나오면(둔 흔적) 참고로 내리지 않고 확인할 것으로 둔다 — 놓침 막기
      const traced = d.optional && d.mayInst && mayInstTrace(d.mayInst, texts);
      const guide = traced ? { ask: mayInstTraceText(d.mayInst) }
        : d.optional && d.mayInst ? { fix: `${mayInstText(d.mayInst)} ${MAY_INST_MORE}` }
          : d.onlyFor ? { fix: `${onlyForText(d.onlyFor)} 관리한다면 다른 이름의 조례에 이미 있는지 확인하고, 없으면 정비를 검토합니다.` } : {};
      // 본문을 못 읽은 자치법규의 제명이 이 법령이나 위임 낱말과 맞으면 거기서 정했을 수 있다 — 못 읽은 것을 두고 ‘고쳐야 함’으로 단정하지 않는다
      if (!d.optional && !baseMay && !d.ask && !otherAsk && !partialAsk.ask) {
        const loose = (n) => nameKey(n).replace(/[의및와과]/g, '');
        const stem = loose(compact(r.law.name).replace(/시행령$/, '').replace(/(?:에관한)?(?:특별법|기본법|법률|법)$/, ''));
        const miss = unread.find((n) => (stem.length >= 2 && loose(n).includes(stem)) || terms.some((w) => w.length >= 3 && loose(n).includes(loose(w))));
        if (miss) d.ask = `「${miss}」의 본문을 읽지 못했습니다. 이 위임을 그 자치법규가 이미 정했는지 확인하세요.`;
      }
      gaps.push({ type: 'gap', ...ISSUE.gap, law: r.law.name, link: r.law.link, ...d, ...guide, ...partialAsk, ...(otherAsk && !d.ask ? { other: otherAsk, ...(otherName ? { otherName } : {}) } : {}), optional: !traced && (d.optional || baseMay), ...(baseMay ? { baseMay: true } : {}), terms, ...(d.residual ? { baseUnchecked: mandate === null } : {}), citingBase: shown !== citing, citingOrdinances: [...new Map(shown.map((x) => [x.ord.mst, x.ord])).values()].slice(0, 5), /* 보고서 “외 N건”·부서 거르기는 자르기 전 전체로 */ citingCount: new Set(shown.map((x) => x.ord.mst)).size, citingDepts: [...new Set(shown.map((x) => x.ord.department).filter(Boolean))] });
    }
  }

  // 법제처 「필수 자치법규 마련현황」(이 PC에 저장본이 있을 때만, ./mandatory-gaps.js) — 법제처가 ‘미마련’으로 본 조를 위임 공백 후보에 더한다.
  // 위 엔진은 우리 자치법규가 인용한 법령만 보아, 인용하지 않은 법령·시행규칙·규칙 위임은 처음부터 못 본다(2026. 12. 16. 대조: 대전 본청 미마련 20건 중 11건).
  // 우리도 공백이면 출처만 붙이고, 우리 조례가 그 조를 인용했거나 ‘이미 정함’으로 본 것은 지우지 않고 ‘확인할 것’으로 (놓침 금지)
  const mand = limit ? null : mandatoryMissing(home, { given: mandatory });
  if (mand) {
    const lk = (n) => compact(n ?? '').replace(/[·‧∙•ㆍ]/g, '');
    for (const x of mand.items) {
      const k = lk(x.law), at = parseJo(x.at);
      if (!at) continue;
      const mine = gaps.filter((g) => lk(g.law) === k && joOf(g.label) === x.at);
      // 법제처도 미마련으로 본 “바에 따라” 꼴과 흔한 낱말만 겹친 것은 확인에서 고칠 것으로 되돌린다
      if (mine.length) { for (const g of mine) { g.mandatory = mandatoryRef(mand, x); if (g.byOrdAsk || g.weakAsk) { delete g.ask; delete g.byOrdAsk; delete g.weakAsk; } } continue; }
      // 그 법령: 우리 자치법규가 인용해 이미 읽은 것, 없으면 저장본(없으면 법제처에서 한 번)
      let law = [...laws.values()].find((v) => v?.law && lk(v.law.name) === k)?.law ?? null;
      if (!law) { try { const hit = await findLaw(x.law); law = hit?.law ?? hit ?? null; } catch { law = null; } }
      if (law && !law.articles) law = null;
      const art = law?.articles?.find((a) => a.jo === at.jo && (a.joSub || 0) === at.joSub && !/^제\d+조(?:의\d+)?\s*삭제/.test(a.text)) ?? null;
      const lines = art ? delegationSentences(art.text, '규칙').filter((t) => /(?:조례|규칙)/.test(t)) : [];
      const sentence = (lines.find((t) => /조례/.test(t)) ?? lines[0] ?? (art ? art.text : '')).trim().slice(0, 300);
      const form = lines.length && !lines.some((t) => /조례/.test(t)) ? '규칙' : null;
      const terms = art ? topicTerms(art.title, sentence) : [];
      const fam = law ? family(law.name) : family(x.law);
      const citing = cites.filter((y) => famOf(y).includes(fam));
      // 우리 자치법규가 그 조를 인용한 곳 (본법·시행령 묶음 이름까지 맞는 것만)
      const named = citing.filter((y) => [y.c.name, laws.get(y.c.name)?.law?.name].some((n) => lk(n) === k));
      const citeHit = named.find((y) => y.c.locs.some((l) => l.jo === at.jo && (l.joSub || 0) === at.joSub));
      const covKeys = [...covered].filter((c) => { const [l, a] = String(c).split('|'); return lk(l) === k && joOf(a) === x.at; });
      // 그 법령을 인용한 우리 조례에 그 조의 주제어(두 글자 넘는 것)가 있는지 — 다른 이름으로 정했을 수 있다
      const strong = terms.filter((w) => w.length >= 3).map(nameKey);
      const otherMst = !citeHit && !covKeys.length && strong.length ? [...new Set(citing.map((y) => y.ord.mst))].find((m) => (artsOf.get(m) ?? []).some((t) => strong.some((w) => t.includes(w)))) : null;
      const ask = mandatoryAsk({
        cite: citeHit ? { ordinance: citeHit.ord.name, article: citeHit.c.article?.label ?? '', effective: effectiveOf.get(citeHit.ord.mst) ?? '' } : null,
        covered: covKeys.length > 0, other: otherMst ? { ordinance: ordBodies.get(otherMst)?.name ?? '' } : null, noArticle: !!law && !art, lawEffective: x.lawEffective,
      });
      for (const c of covKeys) covered.delete(c);
      const shown = citeHit ? [citeHit] : citing;
      gaps.push({
        type: 'gap', ...ISSUE.gap, law: law?.name ?? x.law, link: law?.link ?? `https://www.law.go.kr/법령/${encodeURIComponent(x.law)}`,
        jo: at.jo, joSub: at.joSub, label: x.at, title: art?.title ?? x.title ?? '', sentence, optional: false, residual: false, terms, lawRefs: [],
        ...(form ? { form } : {}), ...(ask ? { ask } : {}), mandatory: mandatoryRef(mand, x), fromMandatory: true,
        citingBase: false, citingOrdinances: [...new Map(shown.map((y) => [y.ord.mst, y.ord])).values()].slice(0, 5), citingCount: new Set(shown.map((y) => y.ord.mst)).size,
        citingDepts: [...new Set(shown.map((y) => y.ord.department).filter(Boolean))],
      });
    }
  }

  // 폐지·통합·분법으로 없어진 법령은 대체 법령을 붙인다 (config/successors.json — 법령ID가 끊겨 연혁으로 못 잇는 것)
  for (const x of issues.filter((i) => i.type === 'notFound' || i.type === 'adminNotFound')) {
    // 목록(unregistered-guides.json)에 올린 기관 내부 규정은 이름이 「…규칙」이어도 참고로 — 대한적십자사봉사회시행규칙처럼 법령이 아닌 것(중구 강의 준비 2026. 12. 9.)
    const listed = !x.successor && loadGuides().get(succKey(x.law));
    if (listed) { delete x.similar; Object.assign(x, { type: 'guide', ...ISSUE.guide, guide: { why: 'known', by: listed.by ?? null, note: listed.note ?? null } }); continue; }
    const s = successorFor(x.law);
    if (s) x.successor = s;
    // 「지방재정법령」·「환경부령」은 법령 하나의 이름이 아니라 묶어 부르는 말이다 — 없어진 법이 아니므로 ‘고쳐야 함’에서 내린다
    else if (x.type === 'notFound' && x.level === 'high' && groupWord(x.law)) Object.assign(x, { level: 'medium', groupWord: true, why: GROUP_WHY(x.law) });
  }
  // 그런 이름의 법령이 없고 위임 사항이 여러 법령에 나뉜 것(「지방공무원법 시행령」 → 임용령·보수규정 …, config/split-laws.json)
  for (const x of issues.filter((i) => i.type === 'notFound' && !i.successor && !i.split)) {
    const sp = splitFor(x.law);
    if (sp) x.split = sp;
  }
  // 분법이면 인용한 내용이 간 법령을 고른다 — 안내만, 등급은 그대로
  await pickSplitTargets(issues);
  // 찾지 못한 법령은 이름이 비슷한 현행 법령을 “혹시 이것?”으로 붙인다 (확정 아님)
  // 고시·지침으로 본 것도(「…규정」은 대통령령일 수 있다) 법령 후보를 함께 찾아, 법령 쪽이 더 닮았으면 “법령을 찾을 수 없음”으로 올린다
  const similar = new Map();
  const lookup = async (key, fn) => { if (!similar.has(key)) { try { similar.set(key, await fn()); } catch { similar.set(key, []); } } return similar.get(key); };
  const knownLaws = [...laws.values()].map((r) => r?.law?.name).filter(Boolean);
  for (const x of issues.filter((i) => i.type === 'notFound' || i.type === 'adminNotFound')) {
    let laws = await lookup('law|' + x.law, () => similarLaws(x.law));
    if (!laws.length && x.type === 'notFound') laws = typoLaws(x.law, knownLaws);
    const admins = x.type === 'adminNotFound' ? await lookup('admin|' + x.law, () => similarAdminRules(x.law)) : [];
    // 지침·기준·요령·고시·훈령·예규로 끝나는 이름은 법령(법률·대통령령·부령)일 수 없다 — 닮은 법령이 있어도 “법령을 찾을 수 없음”(고칠 곳)으로 올리지 않는다
    // (강릉 건축 조례 「무허가 축사 개선 세부실시 요령」이 고칠 곳으로 올라가던 것). 「…규정」「…규칙」만 대통령령·부령일 수 있다
    const lawLike = /(?:규정|규칙)$/.test(compact(x.law));
    if (x.type === 'adminNotFound' && lawLike && laws.length && laws[0].score > (admins[0]?.score ?? 0)) Object.assign(x, { type: 'notFound', ...ISSUE.notFound });
    const c = x.type === 'notFound' ? laws : admins;
    if (c.length) x.similar = c;
    // 법제처에 올리지 않는 지침·내부 규정이면 참고로 — 목록에 있는 이름, 기관 이름을 앞에 붙여 적은 지침, 다른 시·도의 규정, 앞으로 만들 내부 규정
    if (x.type === 'adminNotFound' && !x.successor) {
      const g = unregisteredGuide(x.law, x.context, { similar: admins, ownPrefixes });
      if (g) { delete x.similar; Object.assign(x, { type: 'guide', ...ISSUE.guide, guide: g }); }
    }
    // 낫표 안에 부처 이름과 “고시”까지 넣은 것(「국토교통부 고시 조경기준」) — 떼고 다시 찾아 있으면 표기만 다듬을 것이라 참고로(지우지 않음, 우리 판단)
    if (x.type === 'adminNotFound' && !x.successor) {
      // 「한국표준산업분류표」의 “표”처럼 이름 끝에 덧붙인 말도 (고시 이름은 「한국표준산업분류」)
      const table = /분류표$/.test(compact(x.law)), bare = table ? String(x.law).replace(/\s*표\s*$/, '') : adminBareName(x.law);
      const hit = bare ? (await lookup('bare|' + bare, async () => [await findAdminRule(bare)].filter(Boolean)))[0] : null;
      if (hit) { delete x.similar; Object.assign(x, { level: 'low', trimmed: { to: hit.name, kind: hit.kind ?? '', ministry: hit.ministry ?? '' }, why: table ? `법제처 행정규칙의 이름은 「${hit.name}」입니다. 가리키는 규칙은 분명해 참고로 둡니다. 다음에 고칠 때 “표”를 빼세요.` : TRIMMED_WHY(hit.name, String(x.law).slice(0, String(x.law).lastIndexOf(bare)).trim()) }); }
    }
  }
  // 없는 우리 자치법규는 우리 현행 자치법규 중 이름이 닮은 것을 붙인다 (「수원시 보조금 관리 조례」 → 「수원시 지방보조금 관리 조례」)
  // 기관명과 “설치 및 운영”·“에 관한”·“조례” 같은 공통 부분은 떼고 핵심어끼리 — 「청년센터」와 「청소년센터」가 꼬리 덕에 닮아 보이지 않게
  const core = (n) => ownPrefixes.reduce((s, p) => (compact(s).startsWith(p) ? compact(s).slice(p.length) : s), n)
    .replace(/설치및운영|운영및지원|에관한|등에관한|시행규칙|조례|규칙|\s/g, '');
  const ownList = [...ownNames.values()].map((o) => o.name);
  for (const x of issues.filter((i) => i.type === 'localMissing')) {
    // 종류가 같은 것끼리만 (조례 ↔ 그 조례의 시행규칙을 닮은 이름으로 잇지 않게)
    const kindOf = (n) => (/시행규칙$/.test(compact(n)) ? '시행규칙' : /규칙$/.test(compact(n)) ? '규칙' : '조례');
    // 시행규칙이 자기 근거 조례를 인용했는데 그 조례가 현행 목록에 없음 — 조례만 폐지됐거나 제명이 바뀐 것이라 규칙 자체를 정비할 일이다
    if (/시행규칙$/.test(compact(x.ordinance.name)) && nameKey(`${x.law} 시행규칙`) === nameKey(x.ordinance.name)) x.parentGone = true;
    // 부칙으로 확인되는 제명 변경이 먼저: 옛 이름이 그 자치법규 부칙에 두 번 이상 나오고, 다른 후보보다 뚜렷이 많을 때만
    // (한 번만 나오면 그 자치법규가 다른 자치법규를 고친 부칙일 수 있다)
    const by = (oldNames.get(nameKey(x.law)) ?? []).sort((a, b) => b.count - a.count);
    if (by[0]?.count >= 2 && (!by[1] || by[1].count < by[0].count) && kindOf(by[0].name) === kindOf(x.law)) {
      x.renamedLocal = by[0].name;
      x.similar = [{ name: by[0].name, score: 1, via: 'addenda' }];
      continue;
    }
    // 의회 자치법규와 집행기관 자치법규는 서로 후보로 두지 않는다 — 「공주시 각종 위원회 실비 변상 조례」를 「공주시의회 …」로 고치던 것 (24차 C3)
    const c = ownList.filter((n) => kindOf(n) === kindOf(x.law) && isCouncilName(n) === isCouncilName(x.law)).map((n) => ({ name: n, score: nameSimilarity(core(x.law), core(n)) })).filter((y) => y.score >= 0.6).sort((a, b) => b.score - a.score).slice(0, 2);
    if (c.length) { x.similar = c; continue; }
    // 이름은 닮지 않았어도 같은 일을 정한 것 — 「수원시 재무회계 규칙」 → 「수원시 회계관리에 관한 규칙」. 자동으로 고치지 않고 확인할 후보로만
    const duty = sameDuty(x.law, [...ownNames.values()].filter((o) => kindOf(o.name) === kindOf(x.law) && isCouncilName(o.name) === isCouncilName(x.law)), ownPrefixes, (o) => (artHeads.get(o.mst) ?? []).map(([, t]) => t));
    if (duty.length) { x.similar = duty; continue; }
    if (x.parentGone) { const p = parentCandidates(x.law, ownList.filter((n) => isCouncilName(n) === isCouncilName(x.law)), core); if (p.length) x.similar = p; }
  }

  // 훈령·예규에서 나온 것은 따로 떼어 둔다 — 큰 숫자·정비안에 넣지 않는다
  const dirIssues = issues.filter((x) => x.ordinance.directive);
  if (dirIssues.length) issues.splice(0, issues.length, ...issues.filter((x) => !x.ordinance.directive));
  const order = Object.keys(ISSUE);
  const byOrder = (a, b) => order.indexOf(a.type) - order.indexOf(b.type) || a.ordinance.name.localeCompare(b.ordinance.name, 'ko');
  issues.sort(byOrder);
  // 법은 의무인데 같은 급 자치단체 대부분(80% 이상)이 조례를 두지 않은 위임(옥외광고발전기금 등)은 ‘확인할 것’으로 — 지우지 않고 전국 현황을 까닭으로 (config/common-gaps.json)
  if (!limit) applyProvisoGaps(gaps);
  if (!limit) applyCommonGaps(gaps, home.level);
  gaps.sort((a, b) => a.optional - b.optional);
  // 셈은 “곳” 단위 — 한 자치법규에서 같은 법령·같은 위치를 여러 조가 인용한 것은 한 곳
  const placesIn = (list, f) => new Set(list.filter(f).map(placeKey)).size;
  const places = (f) => placesIn(issues, f);
  if (directives && !directives.error) {
    dirIssues.sort(byOrder);
    Object.assign(directives, {
      citations: dirCites.length, issues: dirIssues, lookupErrors: dirLookupErrors,
      summary: { high: placesIn(dirIssues, (x) => x.level === 'high'), medium: placesIn(dirIssues, (x) => x.level === 'medium'), hit: new Set(dirIssues.map((x) => x.ordinance.mst)).size },
    });
    log(`훈령·예규 ${directives.count}건(따로): 고쳐야 할 인용 ${directives.summary.high}곳 · 확인 ${directives.summary.medium}곳`);
  }
  const summary = {
    high: places((x) => x.level === 'high'), medium: places((x) => x.level === 'medium'),
    byType: Object.fromEntries(Object.keys(ISSUE).filter((t) => t !== 'gap').map((t) => [t, places((x) => x.type === t)])),
    ordinancesHit: new Set(issues.map((x) => x.ordinance.mst)).size,
    gaps: gaps.length, gapsMust: gaps.filter((g) => !g.optional && !g.ask && !g.other).length,
    // 확인할 것 = 우리 지역 해당 확인(ask) + 다른 조례에 맡긴 것(other) — 전국 현황은 둘을 함께, 보고서는 나눠 보인다
    gapsAsk: gaps.filter((g) => (g.ask || g.other) && !g.optional).length, gapsOther: gaps.filter((g) => g.other && !g.optional).length, gapsOtherName: gaps.filter((g) => g.otherName && g.other && !g.ask && !g.optional).length /* 의무 공백 중 다른 이름 후보가 있어 확인할 것으로 낮춘 수 */, gapsRest: gaps.filter((g) => gapKind(g) === 'rest').length /* 보고서 칸(bucket.js gapKind)과 같은 갈래 — 의무·확인할 것·나중에와 겹치지 않게(전반검토3 안티그래비티 15) */, gapsSkippedLaws: incidental /* 근거 법령이 아니라 위임 공백을 보지 않은 법령 수 */,
    // 정비안으로 자동으로 고칠 수 있는 곳 (화면의 ‘정비안 만들기’ 단추는 이 값으로)
    fixable: new Set(planFixes(issues).groups.flatMap((g) => g.fixes.flatMap((f) => f.issues)).map(placeKey)).size,
  };
  // 위임 공백은 결과 화면 큰 숫자와 같은 기준(의무+확인할 것+참고)으로, 조건부는 따로
  const gapSeen = summary.gapsMust + summary.gapsAsk + summary.gapsRest, gapOpt = Math.max(0, gaps.length - gapSeen);
  log(`고쳐야 할 인용 ${summary.high}곳 · 확인 ${summary.medium}곳 · 위임 공백 후보 ${gapSeen}건${gapOpt ? ` · 나중에 할 것 ${gapOpt}건 따로` : ''}`);
  // 옛 중앙부처 이름 ‘확인할 것’ — 같은 문장에 적힌 상위법 조항의 지금 글귀로 좁힌다. 위에서 받아 둔 법령 본문(laws)만 읽고 새로 조회하지 않는다
  const termGroups = terms.groups();
  // 별표의 옛 기관·부처 이름(B) — 그 자치법규 묶음에 더한다(where가 “별표 N”)
  for (const [mst, { meta, items }] of annexTerms) {
    const g = termGroups.find((x) => x.ordinance.mst === mst);
    if (g) g.items.push(...items); else termGroups.push({ ordinance: meta, items });
  }
  if (annexTerms.size) termGroups.sort((a, b) => a.ordinance.name.localeCompare(b.ordinance.name, 'ko'));
  try { refineMinistries(termGroups, annexCites.length ? [...cites, ...annexCites] : cites, laws); } catch { /* 참고 묶음 — 좁히지 못하면 그대로 */ }
  // 정비안 만들기(runFix·runBulk)는 planCheckupFixes — 인용 정비에 옛 중앙부처 이름 정비를 더한다. 단추 숫자도 같은 기준으로(전반검토3 안티그래비티 15)
  //   옛 이름 정비는 자치법규·이름마다 한 곳. fixableCites는 인용 정비만(예전 fixable)
  summary.fixableCites = summary.fixable;
  try { summary.fixable += ministryFixes(termGroups).reduce((n, g) => n + g.fixes.length, 0); } catch { /* 옛 이름 표를 못 읽으면 인용 정비만 */ }
  // 통합 직후인 본청(전남광주)은 옛 광역시·도 조례가 아직 다 옮겨지지 않아 목록이 덜 찼을 수 있다(isMerging)
  // 과태료 맞대기에서 따로 찾은 시행령도 판 식별값에 싣는다(아래 lawVersions)
  const decreeLaws = [];
  const fine = await withFineLaw(selfRefs.groups(cites), cites, laws, fineTexts, decreeLaws);
  // 과태료 별표 대 지방자치법 제34조 한도(C) — 저장해 둔 별표 글로. 개별 법 상한(fineLaw)을 이미 알린 자치법규의 ‘확인’ 줄은 겹치므로 뺀다
  for (const { ord, meta, so } of annexFineOrds) {
    try {
      const tables = await loadAnnexTables({ name: ord.name, annexes: so.annexes }, { blocksOf: storedBlocksOf(so) });
      const cs = [...cites, ...annexCites].filter((x) => x.ord.mst === ord.mst).map((x) => x.c);
      const g = fine.selfRefs.find((x) => x.ordinance.mst === ord.mst);
      const hasLaw = g?.items.some((x) => x.kind === 'fineLaw');
      // 개별 법 상한(fineLaw)을 이미 알렸으면 겹치므로 더하지 않는다
      const items = hasLaw ? [] : annexFineItems(ord, tables, cs, lawCapFinder((n) => laws.get(n)?.law));
      if (!items.length) continue;
      if (g) g.items.unshift(...items); else fine.selfRefs.push({ ordinance: meta, items });
    } catch { /* 별표 묶음 — 건너뜀 */ }
  }
  // 별표 요금(저장해 둔 별표 글이 있는 기관만 — 대전 시범, ./byeolpyo-fees.js). 저장본이 없으면 빈 목록
  // 같은 규칙의 요금을 ‘규칙이 정한 조례 사항’(ruleOnly)이 법 조문으로 잡았으면 그 줄은 별표 요금 줄에 법 문장으로 옮긴다(두 번 세지 않게)
  let ruleOnlyList = ruleOnly.list(laws), annexFees = [];
  try {
    annexFees = storedFeeFindings(home.org);
    if (annexFees.length) {
      const nk = (s) => String(s ?? '').replace(/\s/g, '');
      const byRule = new Map(annexFees.map((f) => [nk(f.rule.name), f]));
      ruleOnlyList = ruleOnlyList.filter((g) => {
        const f = g.ruleOnly?.kind === 'fee' && byRule.get(nk(g.ruleOnly.rule));
        if (!f) return true;
        (f.lawLines ??= []).push(`「${g.law}」 ${g.label}: ${g.sentence ?? ''}`);
        return false;
      });
      log(`  별표 요금 ${annexFees.length}건 (저장한 별표 글 ${annexFees[0].stored})`);
    }
  } catch { annexFees = []; }
  return { home: { org: home.org, level: home.level, partial: isMerging(home) }, date: kstToday() /* 한국 시간 */, ordinances: list.length, kinds: kindCounts(list), truncated: list.truncated ?? null, citations: cites.length, laws: mainNames.size, issues, gaps, covered: [...covered], summary, errors, ...fine, terms: termGroups, rights: rights.groups(laws), ruleOnly: ruleOnlyList, annexFees, orgNames, directives, lawVersions: lawVersions(laws, allCites, typoOf, decreeLaws) };
}

/**
 * 인용한 이름마다 지금 판 식별값 — { 이름(빈칸 뺌): { v, eff? } }. 판정에는 쓰지 않는다.
 * 의견·해제(src/opinions.js)가 해제 당시와 지금을 견줘, 상위법이 바뀌면 해제를 풀어 다시 올린다.
 *   v: 법령은 'm'+법령일련번호(개정될 때마다 바뀜), 우리 자치법규는 'o'+자치법규일련번호, 현행에 없으면 'none', 행정규칙은 'admin'
 *   id: 법령ID(판이 바뀌어도 그대로) — 법령 개정 감시가 이름이 바뀔 시행 예정 판을 이 법령에 잇는 데 쓴다(src/mcp/changes.js upcomingLaws)
 *   조회에 실패한 이름은 싣지 않는다 — 판을 알 수 없는 것으로 다뤄, 해제를 유지하지 않고 다시 올린다(놓침 금지)
 */
export const verKey = (n) => String(n ?? '').replace(/\s+/g, '');
export function lawVersions(laws, allCites = [], typoOf = new Map(), more = []) {
  const V = {};
  const put = (name, v) => { const k = verKey(name); if (k && !(k in V)) V[k] = v; };
  const lawVer = (l) => ({ v: `m${l.mst}`, ...(l.effective ? { eff: l.effective } : {}), ...(l.lawId ? { id: String(l.lawId) } : {}) });
  const displayOf = new Map();
  for (const x of allCites) if (!displayOf.has(x.c.name)) displayOf.set(x.c.name, x.c.display);
  for (const [name, hit] of laws) {
    const ver = hit === null ? { v: 'none' } : !hit || hit.failed ? null : hit.law?.mst ? lawVer(hit.law) : 'local' in hit ? { v: hit.local?.mst ? `o${hit.local.mst}` : 'none' } : hit.admin ? { v: 'admin' } : null;
    if (!ver) continue;
    put(name, ver); put(displayOf.get(name), ver);
    if (hit?.law?.name) put(hit.law.name, ver);
  }
  for (const t of typoOf.values()) if (t?.law?.mst) put(t.law.name, lawVer(t.law));
  for (const l of more) if (l?.mst) put(l.name, lawVer(l));
  return V;
}

/**
 * 과태료 금액을 개별 법 상한과 맞댄 결과(fines.js)와 시행령 부과기준 별표와 맞댄 결과(fines-decree.js)를 ‘조례 안 인용·충돌’ 묶음에 더한다
 *   — 여기서 난 오류는 다른 결과에 번지지 않게 삼킨다. 시행령 쪽이 실패해도 법 상한 쪽 결과는 그대로 낸다
 * @returns { selfRefs: 묶음, fineDecree: 시행령 별표와 맞댄 수(조문·시행령·별표·견준 줄·받지 못한 것) | null }
 */
async function withFineLaw(groups, allCites, laws, fineTexts, decreeLaws = []) {
  const extra = new Map();
  let fineDecree = null, cites = [];
  try {
    cites = allCites.filter((x) => fineTexts.has(x.ord.mst) && laws.get(x.c.name)?.law).map((x) => ({ ...x, law: laws.get(x.c.name).law }));
    for (const [mst, items] of await fineLawItems(cites, fineTexts, loadAnnexTables)) extra.set(mst, items);
  } catch { return { selfRefs: groups, fineDecree }; }
  try {
    // 그 법의 시행령 — 조례가 이미 인용해 받아 둔 것이면 그대로, 아니면 꼭 그 이름(“○○법 시행령”)으로만 찾는다(없으면 null)
    const findDecree = async (lawName) => { const d = laws.get(compact(`${lawName} 시행령`))?.law ?? (await findExactLaw(`${lawName} 시행령`)); if (d) decreeLaws.push(d); return d; };
    const d = await fineDecreeItems(cites, fineTexts, loadAnnexTables, findDecree, process.env.CHECKUP_TRACE ? (m) => console.error(`[과태료·시행령] ${m}`) : undefined);
    for (const [mst, items] of d.items) extra.set(mst, [...(extra.get(mst) ?? []), ...items]);
    fineDecree = d.stats;
  } catch { /* 참고 묶음 — 시행령 쪽만 건너뜀 */ }
  if (!extra.size) return { selfRefs: groups, fineDecree };
  const out = groups.map((g) => (extra.has(g.ordinance.mst) ? { ...g, items: [...extra.get(g.ordinance.mst), ...g.items] } : g));
  const have = new Set(groups.map((g) => g.ordinance.mst));
  for (const [mst, items] of extra) if (!have.has(mst)) out.push({ ordinance: allCites.find((x) => x.ord.mst === mst).ord, items });
  return { selfRefs: out.sort((a, b) => a.ordinance.name.localeCompare(b.ordinance.name, 'ko')), fineDecree };
}
