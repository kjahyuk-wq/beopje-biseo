/**
 * 건강검진 결과 → 화면에 그릴 ‘항목’ (2026. 12. 1. 보고서 개편)
 *
 * 검진 결과(r.issues, gaps, terms, rights, selfRefs, directives)를 모두 같은 꼴의 항목으로 바꾼다.
 * 판정 규칙과 결과 JSON은 건드리지 않는다 — 화면에서 나누는 방법만 여기서 정한다.
 *
 *   항목 = { id(의견·해제 열쇠 data-op), bucket(1 고쳐야 할 것 | 2 확인이 필요한 것 | 3 참고), n(곳 수 — 숫자에 더하는 무게),
 *           src('issue'|'dir'|'gap'|'terms'|'self'|'rights'), tag(꼬리표 열쇠 — TAGS), group{ key, name, kind, link, dept },
 *           where(조), sub(조 제목), prob(무엇이 문제 한 줄), basis[[이름, 글]], todo(이렇게 하세요), more[자세히 글],
 *           links[{ label, url }], isNew, newN, newIds[], depts[], front(칸 안에서 앞에 둘 것), lv(원 판정 말),
 *           cat(종류 묶음 열쇠 — KINDS: 칸 안에서 이 종류끼리 묶는다),
 *           fold?(true면 세 칸 숫자에 세지 않고 넷째 칸 ‘자동 판정이 어려운 것’에 둠 — 확실도 등급이 unsure인 종류의 줄. ../checkup/bucket.js CERTAINTY) }
 *
 * 글은 모두 꾸밈 없는 글자(HTML 아님)라 그대로 JSON에 담을 수 있다 — 결과 사이트(scripts/build-site.js)도 이 배열을 그대로 쓴다.
 * 그리기는 checkup-items-view.js (DOM 없이 문자열).
 *
 * 놓침 금지: 어떤 줄도 여기서 빠지지 않는다. sourceCount(r)와 항목 n의 합이 같은지 시험이 지킨다(test/checkup-items.test.js).
 */
import { ISSUE, placeKey, onlyForText, mayInstText, MAY_INST_MORE } from '../checkup/index.js';
import { issueItemId, gapItemId, rowItemId } from '../opinions.js';
import { ruleOnlyItemId } from '../checkup/rule-only.js';
import { mandatoryNote } from '../checkup/mandatory-gaps.js';
import { annexFeeItemId, feeWordOf, feeBasisLines } from '../checkup/byeolpyo-fees.js';
import { issueBucket, gapKind, gapBucketNo, rowBucket, rightsBucket, inUnsureBox } from '../checkup/bucket.js';
import { rightsTierOf, RIGHTS_TODO } from '../checkup/rights.js';
import { finalConsonant, euroRo } from '../ordinance/josa.js';
import { orNames, orNamesRo } from '../checkup/split-pick.js';

// 곧 바뀔 조문이 어떻게 되는지 — “삭제됩니다”, “제1조의5로 번호가 바뀝니다”
const soonWord = (s) => (s?.what === 'moved' ? `${s.to}로 번호가 바뀝니다` : /^deleted/.test(s?.what ?? '') ? '삭제됩니다' : '없어지거나 번호가 바뀝니다');
/** 꼬리표(규칙 종류)와 ‘?’ 도움말 — 예전 묶음 머리의 ‘무엇인가요’ 문단을 두세 문장으로 */
export const TAGS = {
  renamed: ['옛 법령 이름', '법령 이름이 바뀌었는데 조례에는 옛 이름이 남은 곳입니다. 법제처 법령 연혁으로 확인했습니다.'],
  deletedArticle: ['삭제된 조문', '조례가 인용한 조문이 법령에서 삭제된 곳입니다. 내용이 다른 조나 다른 법으로 옮겨 갔을 수 있습니다.'],
  deletedPart: ['삭제된 항·호', '조례가 인용한 항이나 호가 법령에서 삭제된 곳입니다. 내용이 다른 자리로 옮겨 갔을 수 있습니다.'],
  missingArticle: ['없는 조문', '인용한 조 번호가 지금 법령에 없는 곳입니다. 법이 고쳐지며 조 번호가 바뀌었을 수 있습니다.'],
  notFound: ['없는 법령 이름', '조례에 적힌 이름의 법령을 법제처 자료에서 찾지 못한 곳입니다. 폐지됐거나 이름을 잘못 적은 경우가 많습니다.'],
  localMissing: ['없는 자치법규 이름', '조례가 인용한 우리 조례나 규칙을 지금 목록에서 찾지 못한 곳입니다. 폐지됐거나 이름이 바뀐 경우가 많습니다.'],
  missingPart: ['없는 항·호', '인용한 조는 있는데 그 항이나 호가 지금 법령에 없는 곳입니다. 법이 고쳐지며 번호가 밀렸을 수 있습니다.'],
  changedPart: ['바뀐 항·호 내용', '인용한 항·호 번호는 지금도 있지만, 인용 뒤에 적은 이름이 그 자리에 없는 곳입니다. 법이 고쳐지며 번호가 밀렸을 수 있습니다.'],
  changedArticle: ['바뀐 조 내용', '조례로 정하는 근거로 든 조는 지금도 있지만, 지금 그 조는 조례를 말하지 않고 제목도 인용 문장과 맞지 않는 곳입니다. 법이 전부개정되며 조 번호가 바뀌었을 수 있습니다.'],
  movedPart: ['바뀐 조항 번호', '인용한 조·항·호가 지금 법령에 없고, 그 법령의 지난 판에서 그 자리에 있던 글이 지금 다른 번호에 있는 곳입니다. 법이 고쳐지며 조항 번호가 바뀌었습니다.'],
  renamedPart: ['바뀐 제도 이름', '인용 뒤에 적은 제도 이름이 지금 법령에는 없고, 그 법령의 지난 판에는 그 조에 있던 곳입니다. 법이 고쳐지며 제도 이름이나 항·호 번호가 바뀌었습니다.'],
  upcomingLaw: ['같은 이름의 새 법', '인용한 이름의 법이 지금은 없고, 같은 이름의 새 법이 시행을 기다리는 곳입니다.'],
  pastLaw: ['효력이 없어진 옛 법', '지금은 효력이 없는 법을 지난 일로 인용한 곳입니다. 뜻은 통하는 경우가 많습니다.'],
  adminNotFound: ['고시·지침', '조례가 인용한 고시나 지침을 법제처 행정규칙에서 찾지 못한 곳입니다. 책자나 공문으로만 내는 지침일 수도 있습니다.'],
  bracket: ['낫표 빠짐', '법령 이름 뒤에 닫는 낫표(」)가 빠진 곳입니다. 글자만 고치면 됩니다.'],
  abbrev: ['법령 줄임말', '낫표(「」) 안에 법령의 정식 이름 대신 줄임말을 쓴 곳입니다.'],
  nameTypo: ['잘못 적은 법령 이름', '낫표 안 법령 이름에서 글자가 빠졌거나 조사가 들어간 곳입니다.'],
  soleHang: ['항이 없는 조', '항으로 나뉘지 않은 조를 “제1항”으로 인용한 곳입니다. 뜻은 통합니다.'],
  joHo: ['조·호 표기', '“제2조의4호”처럼 조와 호를 잘못 이어 적은 곳입니다. 가리킨 곳은 지금 법령에 있습니다.'],
  selfAbbrev: ['정해 둔 줄임말', '이 자치법규가 스스로 정한 줄임말을 낫표 안에 쓴 곳입니다. 가리키는 법령은 분명합니다.'],
  guide: ['법제처에 없는 지침', '기관이 책자나 공문으로 내는 지침은 법제처 자료에 없어 현행 여부를 확인하지 못했습니다. 틀렸다는 뜻이 아닙니다.'],
  namedPart: ['인용 뒤에 적은 이름', '인용한 항·호는 지금 법령에 있지만, 뒤에 적은 이름이 그 자리에 글자 그대로는 없는 곳입니다. 조례가 알기 쉽게 붙인 이름일 수 있습니다.'],
  soonGone: ['곧 바뀔 조문', '인용한 조·항·호가 지금 법령에는 있지만, 공포되어 시행을 기다리는 개정에서 삭제되거나 번호가 바뀌는 곳입니다.'],
  upcomingPart: ['시행 예정 조문', '인용한 조·항·호가 지금 법령에는 없고, 공포되어 시행을 기다리는 판에 있는 곳입니다.'],
  gap: ['조례로 정할 일', '법령이 “조례로 정한다”고 맡겼는데, 그 내용을 정한 조례가 보이지 않는 것입니다. 이름이 다른 조례에 들어 있을 수 있습니다.'],
  term: ['바뀐 용어', '법령이 다른 말로 바꾼 용어가 조례에 그대로 남은 곳입니다. 정부가 쓰지 않기로 한 말도 여기서 봅니다.'],
  alias: ['줄임말 불일치', '“(이하 “시장”이라 한다)”처럼 줄임말을 정해 놓고 뒤에서 원래 이름을 그대로 쓴 곳입니다. 뜻은 같습니다.'],
  pair: ['조례와 규칙의 숫자', '조례와 그 시행규칙이 적은 위원 수나 임기가 서로 다른 곳입니다.'],
  dup: ['위원회 이름 겹침', '같은 이름의 위원회를 두 자치법규가 각각 두는 곳입니다.'],
  org: ['옛 기관 이름', '기구 개편으로 바뀐 우리 기관의 부서·기관 이름이 조문에 남은 곳입니다.'],
  ministry: ['옛 부처 이름', '정부조직 개편으로 없어진 중앙부처 이름이 조례에 남은 곳입니다.'],
  number: ['항·호 번호', '한 조 안에서 항(①, ②)이나 호(1., 2.) 번호가 빠지거나 두 번 나온 곳입니다. 항이나 호를 지우거나 끼워 넣을 때 번호를 함께 정리하지 못하면 생깁니다.'],
  self: ['조례 안 인용', '조례가 자기 조문을 가리켰는데, 가리킨 조·항·호가 지금 본문에 없는 곳입니다. 조를 삭제하거나 옮긴 뒤 인용을 함께 고치지 못하면 생깁니다.'],
  other: ['다른 우리 조례 인용', '다른 우리 조례를 가리켰는데, 가리킨 조·항·호가 그 조례에 없는 곳입니다.'],
  fine: ['과태료 한도', '조례로 정하는 과태료는 1천만원 이하여야 합니다(지방자치법 제34조). 다른 법률의 과태료를 옮겨 적은 것일 수 있습니다.'],
  penal: ['벌칙', '벌금·징역 같은 형벌은 법률이 맡긴 경우에만 조례로 정할 수 있습니다(지방자치법 제28조).'],
  fineLaw: ['과태료 금액', '조례의 과태료가 인용한 법의 과태료 상한과 다른 곳입니다.'],
  fineDecree: ['과태료 금액', '조례의 과태료가 시행령 부과기준과 다른 곳입니다. 조례로 달리 정할 수 있는 범위일 수도 있습니다.'],
  rights: ['주민 의무·불이익', '주민에게 의무를 지우거나 불이익을 주려면 법률이 맡겨야 합니다(지방자치법 제28조제1항 단서). 프로그램은 근거 법률이 조례 문장에 적혀 있는지만 봅니다. 법률이 실제로 맡겼는지는 담당자가 판단합니다.'],
  annexFee: ['규칙 별표의 요금', '요금·사용료는 조례로 정해야 합니다(지방자치법 제156조). 규칙 별표가 요금을 정했는데 조례가 맡기지 않았거나, 조례 별표 금액과 다른 곳입니다. 저장해 둔 별표 글로 맞댔습니다.'],
  rule: ['규칙이 정한 조례 사항','법이 “조례로 정한다”고 맡긴 일을 규칙이 정하고 있는 것으로 보이는 곳입니다. 조례가 그 일을 규칙에 맡겼는지는 담당자가 조례에서 확인합니다.'],
};
export const tagLabel = (k) => TAGS[k]?.[0] ?? k;

/**
 * 종류 묶음 — 칸(등급) 안에서 항목을 이 일곱 가지로 묶어 보여 준다. 적힌 차례가 화면 차례다. [이름, 한 줄 설명]
 * 꼬리표(TAGS)는 항목 하나의 세부 종류, 이것은 그 위의 큰 갈래다. 판정과는 상관없이 보여 주는 방법만 정한다.
 */
export const KINDS = {
  cite: ['법령 인용 오류', '조례가 인용한 법령의 이름이나 조 번호가 지금 법령과 맞지 않는 곳입니다.'],
  gap: ['위임 공백', '법령이 조례로 정하라고 맡겼는데, 그 내용을 정한 조례가 보이지 않는 것입니다.'],
  org: ['옛 기관·부처 이름', '개편으로 바뀐 기관이나 부처의 옛 이름이 조문에 남은 곳입니다.'],
  term: ['용어·충돌', '바뀐 용어나 줄임말, 조례와 규칙이 서로 다르게 적은 곳입니다.'],
  self: ['조례 안 인용', '조례가 자기 조문이나 다른 우리 조례를 가리켰는데, 가리킨 곳이 맞지 않는 것입니다.'],
  fine: ['과태료·벌칙', '과태료 금액이나 벌칙이 법령의 한도나 기준과 다른 곳입니다.'],
  rights: ['권리 제한·의무', '주민에게 의무를 지우거나 불이익을 주는 조항입니다. 법률 근거가 적혀 있는지 봅니다.'],
};
/** ‘자동 판정이 어려운 것’ 칸에서 종류를 둘로 나눠 보여 줄 때의 이름 — [앞에 둘 것(front), 나머지] */
export const KIND_PARTS = { rights: ['불이익이 따르는 조항', '그 밖의 의무 조항'] };
const CAT_OF_TAG = { annexFee: 'gap', org: 'org', ministry: 'org', term: 'term', alias: 'term', pair: 'term', dup: 'term', self: 'self', number: 'self', other: 'self', fine: 'fine', penal: 'fine', fineLaw: 'fine', fineDecree: 'fine', rights: 'rights' };
/** 항목이 드는 종류 묶음 — 인용 오류(훈령·예규 포함)는 cite, 위임 공백(규칙이 정한 것 포함)은 gap, 나머지는 꼬리표로 */
export const catOf = (x) => (x.src === 'issue' || x.src === 'dir' ? 'cite' : x.src === 'gap' ? 'gap' : CAT_OF_TAG[x.tag] ?? (x.src === 'rights' ? 'rights' : x.src === 'self' ? 'self' : 'term'));

const dot = (d) => (d ? String(d).split('-').map(Number).join('. ') + '.' : '');
const eunNeun = (w) => (finalConsonant(w) ? '은' : '는');
const iGa = (w) => (finalConsonant(w) ? '이' : '가');
const iraNeun = (w) => (finalConsonant(w) ? '이라는' : '라는');
const end = (s) => { const t = String(s ?? '').trim(); return !t || /[.?!]$|[.?!][”’")]$/.test(t) ? t : t + '.'; };
const cur = (x) => (x.current && x.current !== x.law ? `「${x.current}」 ${x.where} — ` : '');

// 법제처에 없는 지침으로 본 까닭 (src/checkup/index.js unregisteredGuide)
const GUIDE_WHY = {
  known: (g) => `${g.by ? `${g.by}이(가) ` : ''}책자·공문으로 내는 지침 — 법제처에 등록되지 않음${g.note ? ` (${g.note})` : ''}`,
  agency: (g) => `${g.by}의 지침으로 적혀 있음 — 법제처에 등록되지 않는 책자·공문 지침으로 보임`,
  otherLocal: (g) => `${g.by}의 내부 규정으로 보임 — 다른 지자체의 훈령·승인 규정은 법제처 자료에 없음`,
  toMake: () => '앞으로 제정할 내부 규정을 가리킨 것으로 보임',
  approved: (g) => `${g.by}이(가) 승인한 규정으로 적혀 있음 — 법인·단체가 승인을 받아 정한 규정은 법제처에 등록되지 않음(우리 판단)`,
};
/** 인용한 법령의 지금 상태 한 줄(판정 쪽 사실 그대로) */
export function state(x) {
  switch (x.type) {
    case 'notFound': return x.split && !x.successor ? `그런 이름의 법령은 없음 — ${orNamesRo(x.split.candidates ?? x.split.also)} 나뉘어 있음${x.split.pick ? `, 인용한 내용은 「${x.split.pick}」` : ''}` : x.successor ? `폐지된 법령 → 「${x.successor.to}」${x.successor.year ? `(${x.successor.year}년)` : ''}` : '현행 법령·행정규칙에서 이 이름을 찾지 못함';
    case 'adminNotFound': return x.successor ? `폐지됨 → 「${x.successor.to}」${x.successor.year ? `(${x.successor.year}년)` : ''}` : x.trimmed ? `행정규칙 「${x.trimmed.to}」은(는) 현행에 있음 — 낫표 안에 부처 이름·“고시”까지 넣은 표기` : '';
    case 'soleHang': return `${cur(x)}그 조는 항으로 나뉘어 있지 않음 — “제1항”을 빼고 조만 적으면 됨${x.lawTitle ? ` (그 조: “${x.lawTitle}”)` : ''}`;
    case 'joHo': return x.typo?.ambiguous ? `${cur(x)}“${x.typo.from}”는 “${x.typo.to}”(${x.typo.to.endsWith('항') ? '항' : '호'})인지 “${x.typo.alt}”(가지조)인지 알 수 없는 표기 — 둘 다 현행에 있으니 조례 내용과 맞는 쪽으로 고치세요`
      : `${cur(x)}“${x.typo?.from ?? x.where}”는 “${x.typo?.to ?? ''}”의 잘못된 표기 — ${x.typo?.branch ? `끝의 “${x.typo.from.endsWith('항') ? '항' : '호'}”${x.typo.from.endsWith('항') ? '을' : '를'} 잘못 붙임, 그 조는 현행에 있음` : `그 ${x.typo?.to?.endsWith('항') ? '항은' : '호는'} 현행에 있음`}`;
    case 'upcomingLaw': return `현행에는 없고, 같은 이름의 법${x.upcoming.number ? `(법률 제${x.upcoming.number}호)` : ''}이 ${dot(x.upcoming.promulgated)} 공포되어 ${dot(x.upcoming.effective)} ${x.begun ? '시행 — 자료를 받은 뒤 시행일이 지나, 지금은 이 이름이 새 법을 가리킵니다' : '시행 예정 — 시행 뒤에는 이 이름이 새 법을 가리킵니다'}`;
    case 'pastLaw': return !x.past?.length ? '효력이 없어진 법' : `효력이 없어진 법 (지난 판: ${x.past.map((p) => `${p.number ? `법률 제${p.number}호·` : ''}${dot(p.promulgated)}`).join(', ')})`;
    case 'renamed': return x.split?.pick ? `법령이 나뉨 → 인용한 내용은 「${x.split.pick}」` : x.split ? `법령이 나뉨 → ${orNames(x.split.candidates ?? [x.current, ...x.split.also])}` : `법령 이름이 바뀜 → 「${x.current}」`;
    case 'bracket': return `닫는 낫표가 빠짐 → ${x.unclosed.replace}`;
    case 'abbrev': return `약칭 — 정식 제명은 「${x.current}」`;
    case 'selfAbbrev': return `이 자치법규가 정한 약칭 — 정식 제명은 「${x.current}」`;
    case 'nameTypo': return x.typo?.josa ? `조사 “${x.typo.josa}”가 낫표 안에 들어감 → 「${x.current}」${x.typo.josa}` : `“법”이 빠진 이름 → 「${x.current}」`;
    case 'guide': return GUIDE_WHY[x.guide?.why]?.(x.guide) ?? '법제처에 올리지 않는 지침·내부 규정';
    case 'namedPart': return `${cur(x)}“${x.drift?.word ?? ''}”이(가) 그 항·호에 글자 그대로는 없음(같은 조의 다른 항·호에도 없음) — 지금 그 자리: “${x.drift?.now ?? ''}”`;
    case 'soonGone': return `${cur(x)}지금은 있음. ${dot(x.soon?.effective)}부터 ${soonWord(x.soon)}`;
    case 'upcomingPart': return `${cur(x)}현행에는 없고, ${dot(x.upcoming?.effective)} 시행 예정인 판에 있는 조·항·호`;
    case 'deletedArticle': return `${cur(x)}현행에서 “삭제”된 조문`;
    case 'deletedPart': return `${cur(x)}현행에서 “삭제”된 항·호`;
    case 'missingArticle': return `${cur(x)}현행 법령에 없는 조문`;
    case 'missingPart': return `${cur(x)}현행 법령에 없는 항·호${x.lawTitle ? ` (지금 그 조는 “${x.lawTitle}”)` : ''}`;
    case 'renamedPart': return `${cur(x)}${pastLine(x.past)}`;
    case 'movedPart': return `${cur(x)}${movedLine(x.moved)}`;
    case 'changedPart': return `${cur(x)}번호는 있지만 “${x.drift?.word ?? ''}”이(가) 지금 그 항·호에 없음 — 지금 그 자리: “${x.drift?.now ?? ''}”${x.drift?.elsewhere?.length ? ` (그 이름은 지금 같은 조 ${x.drift.elsewhere.join('·')}에 있음)` : ''}`;
    case 'changedArticle': return `${cur(x)}번호는 있지만 지금 그 조는 “${x.drift?.title ?? x.lawTitle ?? ''}”(조례를 말하지 않음)${x.drift?.elsewhere?.length ? ` — 제목이 인용 문장과 맞는 조: ${x.drift.elsewhere.join('·')}` : ''}`;
    case 'localMissing': return x.renamedLocal ? `제명이 바뀜 → 「${x.renamedLocal}」 (그 자치법규 부칙에 옛 이름이 남아 있음)` : '우리 기관 현행 자치법규 목록에 없는 이름';
    default: return '';
  }
}

/** 지난 판과 맞댄 한 줄 — “예전 제8항 자녀돌봄휴가 → 지금 제9항 가족돌봄휴가(2020. 10. 20. 개정)로 보입니다” */
export function pastLine(p) {
  if (!p) return '';
  const when = p.changed?.promulgated || p.changed?.effective;
  const date = when ? `${dot(when)} ${/전부개정/.test(p.changed?.kind ?? '') ? '전부개정' : '개정'}` : '';
  const was = `예전 ${p.was?.at ? p.was.at + ' ' : ''}${p.word}`;
  if (!p.now) return `${was} — 지금 같은 조에는 이 제도의 자리가 보이지 않습니다${date ? `(${date}으로 바뀜)` : ''}`;
  const now = `지금 ${p.now.at}${p.now.name ? ` ${p.now.name}` : ''}`;
  return `${was} → ${now}${date ? `(${date})` : ''}${euroRo(now)} 보입니다`;
}

/** 지난 판의 인용 자리와 맞댄 한 줄 — “예전 제11조의5제4항 → 지금 제11조의6제4항(2025. 3. 18. 개정)으로 보입니다” (날짜는 pastLine처럼 공포일) */
export function movedLine(m) {
  if (!m) return '';
  const c = m.changed ?? {}, when = c.promulgated || c.effective;
  const date = when ? `${dot(when)} ${/전부개정/.test(c.kind ?? '') ? '전부개정' : '개정'}` : '';
  const now = `지금 ${m.now?.at ?? ''}`;
  return `예전 ${m.was?.at ?? ''} → ${now}${date ? `(${date})` : ''}${euroRo(now)} 보입니다`;
}

/** 묶음(종류)마다 길게 풀어 쓴 설명 — 항목의 ‘자세히’에 그대로 넣는다 (판정 쪽 문구 ISSUE.fix는 그대로 두고 쉬운 말로) */
export const FIX_PLAIN = {
  renamed: '조례에 적힌 옛 법령 이름을 지금 이름으로 바꾸면 됩니다. 문구만 바꾸는 정비라, 입법예고를 생략할 수 있는지 법제 담당 부서와 확인해 보세요. “조 번호 확인”이 붙은 것은 그 법이 전부개정돼 같은 번호에 다른 내용이 들어섰을 수 있으니 조 번호까지 맞추세요.',
  deletedArticle: '인용한 조문이 법에서 삭제됐습니다. 법령 연혁에서 그 내용이 다른 조로 옮겨졌으면 조 번호를 고치고, 제도 자체가 없어졌으면 그 인용 문장을 고치세요.',
  deletedPart: '인용한 항·호가 삭제됐습니다. 그 내용이 어디로(다른 법령으로 옮겨 갔을 수도 있음) 갔는지 확인해 인용을 고치세요.',
  missingArticle: '인용한 조 번호가 지금 법에 없습니다. 조 번호가 바뀌었는지 법령 연혁에서 확인해 고치세요.',
  notFound: '이 이름의 법령을 찾지 못했습니다. 폐지됐거나 이름을 잘못 적었는지 확인하고, 대신하는 법령으로 고치세요. “폐지된 법령 →”이 붙은 것은 대체 법령이 알려진 것입니다 — 그 법령에서 같은 내용의 조문을 찾아 인용을 고치세요(조 번호가 달라 자동 정비에서는 뺐습니다).',
  soleHang: '그 조는 항으로 나뉘어 있지 않은데 “제1항”이라고 적었습니다. 틀린 인용은 아니라 급하지 않습니다. 다음에 그 조례를 고칠 때 “제1항”을 빼고 조만 적으세요.',
  joHo: '“제2조의4호”는 “제2조제4호”를 잘못 적은 것입니다(가리킨 호는 현행에 있습니다). 호는 없고 가지조가 있으면(“제44조의2호”) 끝의 “호”만 잘못 붙인 것이라 “제44조의2”로 고칩니다. 문구만 고치면 되는 정비라 정비안에 넣을 수 있습니다.',
  localMissing: '이 이름의 우리 조례·규칙이 없습니다. 폐지됐거나 이름이 바뀌었는지 확인해 고치세요.',
  missingPart: '인용한 항·호 번호가 지금 법에 없습니다. 번호가 바뀌었는지 확인해 인용 위치를 고치세요.',
  changedPart: '인용한 항·호 번호는 지금 법에도 있지만, 인용 뒤에 적은 이름이 그 자리에 없습니다. 법이 항을 끼워 넣어 번호가 밀렸거나 제도 이름이 바뀌었을 수 있습니다. 법령 연혁에서 그 내용이 지금 몇 항에 있는지 확인해 인용 위치와 이름을 고치세요. 같은 뜻을 다른 말로 적은 것뿐이면 그대로 두어도 됩니다.',
  changedArticle: '조례로 정하는 근거로 든 조는 지금 법에도 있지만, 지금 그 조는 조례를 말하지 않고 제목도 인용 문장과 맞지 않습니다. 법이 전부개정되며 조 번호가 바뀌었을 수 있습니다. 법령 연혁에서 그 내용이 지금 몇 조에 있는지 확인해 근거 조를 고치세요.',
  movedPart: '인용한 조·항·호 번호가 지금 법령에 없습니다. 그 법령의 지난 판에서 그 번호에 있던 글을 찾아 보니, 같은 글이 지금은 다른 번호에 있습니다. 법이 조나 항을 새로 끼워 넣어 번호가 밀린 것입니다. 지금 번호는 지난 판의 글과 가장 닮은 자리를 고른 것이니, 법령 연혁에서 한 번 더 보고 인용 조항 번호를 고치세요.',
  renamedPart: '인용 뒤에 적은 제도 이름이 지금 법령에는 없고, 그 법령의 지난 판에는 인용한 조에 있었습니다. 조례가 알기 쉽게 붙인 이름이 아니라 법령이 바꾸거나 없앤 제도 이름입니다. 법령 연혁에서 그 제도가 지금 몇 항에 어떤 이름으로 있는지 확인해, 인용 조항 번호와 제도 이름을 함께 고치세요. 지금 자리는 지난 판의 그 항과 가장 닮은 항을 고른 것이라 한 번 더 보세요.',
  upcomingLaw: '지금 시행 중인 같은 이름의 법은 없고, 같은 이름의 새 법이 만들어져 시행을 기다리고 있습니다. 옛 법을 가리킨 것이면 “법률 제○호”를 밝혀 적고, 새 법을 가리킨 것이면 새 법이 시행된 뒤 조 번호와 내용이 맞는지 확인하세요.',
  pastLaw: '지금은 효력이 없는 옛 법을 “○○년 이전”처럼 지난 일로 인용한 것입니다. 뜻은 통해 급하지 않지만, 다음에 조례를 고칠 때 “종전의 「…」(법률 제○호로 폐지되기 전의 것을 말한다)”처럼 분명히 적어 두세요.',
  adminNotFound: '법제처에 등록된 고시·지침에서 이 이름을 찾지 못했습니다. 이름을 잘못 적었거나(비슷한 이름을 함께 보여 드립니다), 폐지됐거나, 책자·공문으로만 나온 지침일 수 있습니다. 소관 부처에 확인해 보세요.',
  bracket: '「법령 이름 뒤에 닫는 낫표(」)가 빠졌습니다. 「법령 이름」 제○조처럼 고치세요. 글자만 고치면 되는 정비입니다.',
  abbrev: '낫표(「」) 안에는 법령의 정식 이름을 써야 합니다. 정식 이름으로 고치거나, 처음 인용할 때 “(이하 “○○법”이라 한다)”라고 줄임말을 정해 두세요.',
  nameTypo: '낫표 안 법령 이름에서 “법”이 빠졌거나, “에” 같은 조사가 낫표 안에 들어갔습니다. 옆에 보인 법령이 맞는지 확인하고 이름을 바로 적으세요. 글자만 고치면 되는 정비입니다.',
  selfAbbrev: '이 조례가 앞에서 “(이하 “○○법”이라 한다)”로 줄임말을 정해 놓고, 그 줄임말을 낫표(「」) 안에 썼습니다. 가리키는 법령은 분명해 급하지 않습니다. 다음에 고칠 때 낫표를 빼거나 낫표 안을 정식 이름으로 바꾸세요.',
  guide: '부처나 기관이 책자·공문으로 내는 지침, 공공기관이나 다른 지자체의 내부 규정은 법제처에 등록되지 않아 찾지 못한 것이 정상입니다. 틀린 인용이라는 뜻이 아닙니다. 그 지침이 지금도 같은 이름으로 나오는지만 소관 기관에서 확인하면 됩니다.',
  namedPart: '인용한 항·호는 지금 법에 있습니다. 다만 인용 뒤에 적은 이름이 그 항·호에(같은 조의 다른 항·호에도) 글자 그대로는 없습니다. 조례가 알기 쉽게 붙인 이름이거나 같은 뜻을 다른 말로 적은 것이면 그대로 두어도 됩니다. 법령이 예전에 쓰던 제도 이름이면 지금 이름으로 고치세요.',
  soonGone: '지금은 맞는 인용이라 당장 고칠 것은 없습니다. 다만 이미 공포된 개정이 시행되면 그 조·항·호가 삭제되거나 번호가 바뀝니다. 내용이 어디로 옮겨 가는지 확인해 시행일에 맞춰 조례를 고치세요.',
  upcomingPart: '인용한 조·항·호가 지금 시행 중인 법에는 없지만, 이미 공포되어 시행을 기다리는 판에는 있습니다. 그 법이 시행되면 맞는 인용이라 고칠 것은 없습니다. 시행일 전에는 근거가 비어 있다는 점만 알아 두세요.',
};

/**
 * 분법(config/split-laws.json) 안내 — 인용한 내용이 간 법령을 골랐으면(split.pick) 그 이름을, 못 골랐으면 후보를 모두 (2026. 12. 1. SH04·SH08·JH09)
 * @returns { to: 바꿀 이름 칸, todo: 할 일 한 줄, more: 자세히 한 줄 } | null
 */
export function splitGuide(x) {
  const sp = x.split;
  if (!sp) return null;
  const cands = sp.candidates ?? [sp.continued, ...(sp.also ?? [])].filter(Boolean);
  const when = sp.date ? `${sp.date} ` : '';
  const how = sp.by === 'name' ? '이름' : '조문';
  const loc = x.type === 'renamed' && x.locs?.length;
  if (sp.pick) {
    return {
      to: `「${sp.pick}」`,
      todo: `인용한 내용은 「${sp.pick}」${euroRo(sp.pick)} 갔습니다. ${loc ? '그 법령에서 같은 내용의 조문을 찾아 이름과 조 번호를 함께 고치세요.' : '그 이름으로 고치세요.'}`,
      more: `${sp.continued ? `이 법은 ${when}${orNamesRo(cands)} 나뉘었습니다.` : `「${x.law}」${iraNeun(x.law)} 법령은 없고, 그 내용은 ${orNamesRo(cands)} 나뉘어 있습니다.`} 조례 문장의 낱말을 각 법령의 ${how}과 맞대 보니 인용한 내용은 「${sp.pick}」에 있습니다. 조 번호와 내용은 그 법령에서 한 번 더 확인하세요.`,
    };
  }
  return {
    to: orNames(cands),
    todo: `${orNamesRo(cands)} 나뉘었습니다 — 인용한 내용에 맞는 쪽을 고르세요.`,
    more: `${sp.continued ? `이 법은 ${when}나뉘었습니다.` : `「${x.law}」${iraNeun(x.law)} 법령은 없고, 그 내용은 여러 법령에 나뉘어 있습니다.`} 조례 문장만으로는 어느 법령으로 갔는지 가리지 못해 후보를 모두 보였습니다.`,
  };
}

// 삭제된 조문이 옮겨 갔을 법령 — 고른 것이 있으면 그것, 없으면 옮겨 간 법(들)
const splitStart = (x) => (x.split.pick ? `「${x.split.pick}」` : x.split.also.map((n) => `「${n}」`).join('·'));

/** 인용 오류 한 줄: [무엇이 문제, 이렇게 하세요] — 항목 하나를 보고 바로 알게 짧게. 긴 설명은 FIX_PLAIN(자세히) */
const ISSUE_LINE = {
  renamed: (x, f) => (x.split
    ? [`법령이 ${x.split.date ? `${x.split.date} ` : ''}나뉘었는데 옛 이름으로 적혀 있습니다.`, splitGuide(x).todo]
    : f.whole
    ? ['법령 이름이 바뀌었고, 조 번호도 달라졌을 수 있습니다.', '이름을 바꾸고, 지금 그 조가 조례 내용과 맞는지 보고 조 번호까지 고치세요.']
    : f.guess ? ['법령 이름이 바뀐 것으로 보입니다. 바꿀 이름이 맞는지 확인이 필요합니다.', '아래 닮은 이름이 맞는지 확인하고, 맞으면 지금 이름으로 바꾸세요.']
    : ['법령 이름이 바뀌었는데 옛 이름으로 적혀 있습니다.', '조례의 법령 이름을 지금 이름으로 바꾸세요.']),
  deletedArticle: (x) => ['인용한 법 조문이 삭제됐습니다.', `이 내용이 옮겨 간 조문을 찾아 인용을 고치세요.${x.split?.also?.length ? ` ${splitStart(x)}부터 보세요.` : ' 제도가 없어졌으면 그 인용 문장을 고치세요.'}`],
  deletedPart: (x) => ['인용한 항이나 호가 삭제됐습니다.', `그 내용이 어디로 옮겨 갔는지 확인해 인용을 고치세요.${x.split?.also?.length ? ` ${splitStart(x)}부터 보세요.` : ' 다른 법령으로 옮겨 갔을 수도 있습니다.'}`],
  missingArticle: () => ['인용한 조 번호가 지금 법령에 없습니다.', '조 번호가 바뀌었는지 법령 연혁에서 확인해 고치세요.'],
  notFound: (x, f) => (x.successor ? ['폐지된 법령을 인용하고 있습니다.', `「${x.successor.to}」에서 같은 내용의 조문을 찾아 인용을 고치세요.`]
    : x.split ? [`「${x.law}」${iraNeun(x.law)} 법령은 없습니다. 그 내용은 여러 법령에 나뉘어 있습니다.`, splitGuide(x).todo]
    : x.groupWord ? ['법령 이름이 아니라 묶어 부르는 말을 낫표에 넣었습니다.', '낫표를 빼거나, 실제로 따르는 법률ㆍ시행령ㆍ시행규칙의 이름을 적으세요.']
    : f.guess ? ['이 이름의 법령을 찾지 못했습니다. 이름을 잘못 적은 것일 수 있습니다.', '닮은 이름의 현행 법령이 맞는지 확인하고 이름을 바로 적으세요.']
    : ['이 이름의 법령을 찾지 못했습니다.', '폐지됐는지, 이름을 잘못 적었는지 확인하고 대신하는 법령으로 고치세요.']),
  localMissing: (x, f) => (x.parentGone && !x.renamedLocal ? (f.guess
    ? ['이 시행규칙의 근거 조례가 현행 목록에 이 이름으로 없습니다. 조례 이름이 바뀌었거나 다른 조례에 합쳐졌을 수 있습니다.', '아래 후보가 근거 조례가 맞는지 확인하고, 맞으면 인용과 이 시행규칙의 제명을 함께 고치세요.']
    : ['이 시행규칙의 근거 조례가 현행 목록에 없습니다. 조례는 폐지되고 시행규칙만 남았을 수 있습니다.', '조례가 폐지됐으면 이 시행규칙도 폐지하고, 다른 조례에 합쳐졌으면 그 조례에 맞춰 제명과 인용을 고치세요.'])
    : x.renamedLocal ? ['우리 자치법규의 이름이 바뀌었는데 옛 이름으로 적혀 있습니다.', '인용한 이름을 지금 이름으로 바꾸세요.']
    : f.duty ? [`이 이름의 우리 조례나 규칙을 찾지 못했습니다. ${f.duty}에 관한 내용을 지금은 다른 이름의 자치법규가 정한 것으로 보입니다.`, '아래 후보에 인용하려던 내용이 있는지 확인하고, 맞으면 그 이름으로 고치세요.']
    : f.guess ? ['이 이름의 우리 조례나 규칙을 찾지 못했습니다. 이름을 잘못 적은 것일 수 있습니다.', '닮은 이름의 자치법규가 맞는지 확인하고 이름을 바로 적으세요.']
    : ['이 이름의 우리 조례나 규칙을 찾지 못했습니다.', '폐지됐는지, 이름이 바뀌었는지 확인해 인용을 고치세요.']),
  missingPart: () => ['인용한 항이나 호가 지금 법령에 없습니다.', '번호가 바뀌었는지 법령 연혁에서 확인하고 인용 위치를 고치세요.'],
  movedPart: () => ['인용한 조항 번호가 법령 개정으로 바뀌었습니다.', '인용 조항 번호를 지금 법령에 맞게 고치세요.'],
  renamedPart: () => ['인용한 제도의 이름이나 자리가 법령에서 바뀌었습니다.', '인용 조항 번호와 제도 이름을 지금 법령에 맞게 고치세요.'],
  changedArticle: (x) => ['인용한 조의 내용이 바뀌었을 수 있습니다.', `지금 그 조는 “${x.drift?.title ?? x.lawTitle ?? ''}”입니다. 법령 연혁에서 그 내용이 지금 몇 조에 있는지 확인해 인용 조를 고치세요.`],
  changedPart: () => ['인용한 항·호의 내용이 바뀌었을 수 있습니다.', '인용 뒤에 적은 이름이 지금 몇 항에 있는지 법령 연혁에서 확인하세요. 같은 뜻을 다른 말로 적은 것뿐이면 그대로 두어도 됩니다.'],
  upcomingLaw: (x) => x.begun ? ['같은 이름의 새 법이 시행일을 지났습니다. 지금은 이 이름이 새 법을 가리킵니다.', '옛 법을 가리킨 것이면 “법률 제○호”를 밝혀 적으세요. 새 법을 가리킨 것이면 조 번호가 맞는지 확인하세요.'] : ['지금 시행 중인 이 이름의 법은 없고, 같은 이름의 새 법이 시행을 기다리고 있습니다.', '옛 법을 가리킨 것이면 “법률 제○호”를 밝혀 적으세요. 새 법을 가리킨 것이면 시행된 뒤 조 번호가 맞는지 확인하세요.'],
  pastLaw: () => ['효력이 없어진 옛 법을 지난 일로 인용했습니다.', '뜻은 통해 급하지 않습니다. 다음에 고칠 때 “종전의 「…」”처럼 옛 법임을 분명히 적어 두세요.'],
  adminNotFound: (x) => [`「${x.law}」라는 이름의 고시·지침을 찾지 못했습니다.`, '이름을 정확히 적었는지, 지금도 같은 이름으로 나오는지 소관 부처에서 확인하세요.'],
  bracket: () => ['법령 이름 뒤에 닫는 낫표(」)가 빠졌습니다.', '「법령 이름」 제○조처럼 낫표를 닫아 적으세요.'],
  abbrev: () => ['낫표 안에 법령의 정식 이름이 아닌 줄임말이 적혀 있습니다.', '정식 이름으로 고치거나, 처음 인용할 때 줄임말을 정해 두세요.'],
  nameTypo: () => ['낫표 안 법령 이름을 잘못 적은 것으로 보입니다.', '옆에 보인 법령이 맞는지 확인하고 이름을 바로 적으세요.'],
  soleHang: () => ['항으로 나뉘지 않은 조를 “제1항”으로 인용했습니다.', '급하지 않습니다. 다음에 고칠 때 “제1항”을 빼고 조만 적으세요.'],
  joHo: () => ['조와 호를 잘못 이어 적었습니다.', '다음에 고칠 때 아래에 보인 바른 표기로 고치세요.'],
  selfAbbrev: () => ['이 자치법규가 정한 줄임말을 낫표 안에 썼습니다.', '급하지 않습니다. 다음에 고칠 때 낫표를 빼거나 정식 이름으로 바꾸세요.'],
  guide: () => ['법제처에 등록되지 않는 지침이라 현행 여부를 확인하지 못했습니다.', '지금 할 일은 없습니다. 그 지침이 같은 이름으로 나오는지만 알아 두세요.'],
  namedPart: () => ['인용 뒤에 적은 이름이 그 항·호에 글자 그대로는 없습니다.', '조례가 알기 쉽게 붙인 이름이면 그대로 두어도 됩니다. 법령이 예전에 쓰던 제도 이름이면 지금 이름으로 고치세요.'],
  soonGone: (x) => [`인용한 조문이 ${dot(x.soon?.effective)}부터 ${soonWord(x.soon)}.`, '지금은 맞는 인용입니다. 시행일에 맞춰 조례를 고칠 준비를 하세요.'],
  upcomingPart: () => ['인용한 조·항·호가 아직 시행 전인 판에 있습니다.', '지금 할 일은 없습니다. 시행일 전에는 근거가 비어 있다는 점만 알아 두세요.'],
};

/** 같은 자치법규가 같은 법령을 같은 이유로 잘못 인용한 것은 한 항목으로 — 조와 위치를 모은다 (곳 수 n = 조의 수) */
export function groupIssues(list) {
  const groups = new Map();
  for (const x of list ?? []) {
    const k = [x.type, x.ordinance.mst, x.law].join('|');
    if (!groups.has(k)) groups.set(k, { ...x, articles: [], wheres: [], aliasUses: [] });
    const g = groups.get(k);
    if (!g.articles.some((a) => a.label === x.article.label)) g.articles.push(x.article);
    for (const u of x.aliasUses ?? []) if (!g.aliasUses.some((y) => y.article.label === u.article.label)) g.aliasUses.push(u);
    if (x.where && !g.wheres.includes(x.where)) g.wheres.push(x.where);
  }
  return [...groups.values()].map((g) => ({ ...g, where: g.wheres.length > 3 ? `${g.wheres.slice(0, 2).join(', ')} 등 ${g.wheres.length}곳` : g.wheres.join(', ') }));
}

/** 약칭으로만 인용한 조 한 줄(글자) — 곳 수에는 넣지 않는다 */
export function aliasText(x) {
  const uses = (x.aliasUses ?? []).filter((u) => !(x.articles ?? [x.article]).some((a) => a.label === u.article.label));
  if (!uses.length) return '';
  const alias = [...new Set(uses.map((u) => u.alias))].map((a) => `“${a}”`).join('·');
  const tail = x.type === 'renamed' && x.wholeRevision && uses.some((u) => u.locs?.length) ? ' 다만 그 조들이 약칭으로 인용한 조 번호는 전부개정으로 바뀌었을 수 있으니 함께 맞춰 보세요.' : '';
  return `약칭(${alias})으로 인용한 조 ${uses.length}곳(${uses.map((u) => u.article.label).join('·')}) — 이름이 적힌 위 조를 고치면 함께 바뀌어, 고칠 곳 수에는 넣지 않았습니다.${tail}`;
}

/** 항목 꼬리표 — 세 칸과 같은 세 가지뿐 */
export const LV_WORD = { 1: '고쳐야 함', 2: '확인 필요', 3: '참고' };
const ordKind = (o) => (o?.directive ? (o.kind || '훈령·예규') : o?.kind || (/규칙$/.test(o?.name ?? '') ? '규칙' : '조례'));
const ordGroup = (o) => ({ key: (o?.directive ? 'd' : 'o') + (o?.mst || o?.name || ''), name: o?.name ?? '', kind: ordKind(o), link: o?.link ?? '', dept: o?.department ?? '' });

/** ‘정비안 만들기’가 이 인용을 다루는가(checkup/fix.js fixPlaces) — 모두 | 일부 | 사람 몫. 고칠 것이 없는 참고는 null */
function fixPlace(x, places) {
  const got = x.articles.map((a) => places.get(placeKey({ ...x, article: a }))).filter(Boolean);
  if (!got.length) return null;
  return got.every((v) => v === 'auto') ? '정비안 대상' : got.includes('auto') ? '일부만 정비안 대상' : '직접 고칠 곳';
}

const fixTag = (fix) => (fix ? { fix, fixTip: fix === '직접 고칠 곳' ? '문구만 바꿔서는 안 되는 곳이라 ‘정비안 만들기’에 들어가지 않습니다' : '‘정비안 만들기’가 한글 개정안으로 만듭니다. 만들 때 조문을 다시 확인해 안 되는 곳은 따로 알립니다' } : {});

function issueItem(x, fresh, places = null) {
  const dir = !!x.ordinance.directive;
  const whole = !!(x.wholeRevision && x.locs?.length);
  // 분법으로 후보를 정한 것은 이름이 닮은 법령(「지방공무원 교육훈련법 시행령」)을 후보로 내지 않는다
  const guess = !!(x.similar && !x.renamedLocal && !x.successor && !x.split);
  const duty = guess ? x.similar.find((n) => n.via === 'duty')?.duty ?? null : null; // 이름이 아니라 정한 일이 같은 후보 (same-duty.js)
  const sg = splitGuide(x);
  let [prob, todo] = (ISSUE_LINE[x.type] ?? (() => [ISSUE[x.type]?.title ?? x.type, ISSUE[x.type]?.fix ?? '']))(x, { whole, guess, duty });
  // 부칙이 조별 시행일을 새 법 시행일에 맞춰 둔 것(참고), “같은 영”처럼 앞 법령을 가리킨 말이라 대상을 확실히 못 정한 것(확인 필요) — 까닭을 앞에
  if (x.aligned) [prob, todo] = [x.aligned === 'purpose' ? '목적 조가 시행을 기다리는 새 법을 근거로 적었고, 부칙이 그 법 시행일에 맞춰 시행일을 정해 두었습니다.' : '부칙에서 이 조의 시행일을 새 법 시행일에 맞춰 두었습니다.', '지금 고칠 것은 없습니다. 새 법이 시행된 뒤 조 번호와 내용이 맞는지만 보세요.'];
  else if (x.sameRef) [prob, todo] = [`“${x.sameRef.word}”은(는) 앞에 나온 법령을 가리키는 말로 보입니다. ${prob}`, `앞에 나온 법령이 맞는지 원문에서 먼저 확인하세요. ${todo}`];
  const st = state(x);
  const basis = [];
  if (x.type === 'renamed') {
    basis.push(['옛 이름', `「${x.law}」${x.where ? ` ${x.where}` : ''}`]);
    basis.push([sg ? '이름을 이어받은 법' : '지금 이름', `「${x.current}」${x.locTitles?.length ? `. 인용한 조의 지금 제목은 ${x.locTitles.join(', ')}입니다.` : ''}`]);
  } else {
    basis.push(['인용한 곳', `「${x.law}」${x.where ? ` ${x.where}` : ''}`]);
    if (st) basis.push(['지금 상태', st]);
  }
  if (guess) basis.push([duty ? '확인할 후보' : '닮은 이름', x.similar.map((n) => `「${n.name}」`).join(', ')]);
  if (sg && (x.type === 'renamed' || x.type === 'notFound')) basis.push(['바꿀 이름', sg.to]);
  basis.push([dir ? '훈령·예규 문장' : '조례 문장', x.context ?? '']);
  const more = [
    ...(x.why ? [x.why] : []),
    ...(x.parentGone ? ['인용한 조례가 이 시행규칙의 근거 조례입니다. 이름만 바꾸는 정비안에는 시행규칙 제명 개정이 들어가지 않으니 따로 챙기세요. 법제처 자치법규 목록에서 빠진 것일 수도 있어 원문 보관본도 함께 확인하세요.'] : []),
    ...(x.successor ? [`${x.successor.year ? `${x.successor.year}년에 ` : ''}폐지된 법령입니다. 지금은 「${x.successor.to}」${x.successor.note ? ` (${x.successor.note})` : ''}입니다. 조 번호가 달라 이름만 바꾸는 자동 정비에서는 뺐습니다.`] : []),
    ...(whole ? ['이 법은 이름이 바뀐 뒤 전부개정되어 같은 번호에 다른 내용이 들어섰을 수 있습니다. 그래서 이름만 바꾸는 자동 정비에서는 뺐습니다.'] : []),
    ...(duty ? ['후보는 프로그램이 이름과 조 제목으로 찾은 것이라 자동 정비에는 넣지 않습니다. 옛 자치법규가 폐지되면서 내용이 나뉘어 옮겨 갔을 수 있으니, 폐지 부칙과 후보의 해당 조를 함께 보세요.'] : guess ? [`닮은 이름은 프로그램이 찾은 후보입니다. 지금 있는 ${x.type === 'localMissing' ? '자치법규' : x.type === 'adminNotFound' ? '행정규칙' : '법령'} 가운데 이름이 비슷한 것이라, 맞는지 확인이 필요합니다.`] : []),
    ...(sg ? [sg.more] : []),
    ...(aliasText(x) ? [aliasText(x)] : []),
    ...(FIX_PLAIN[x.type] && !x.begun ? [FIX_PLAIN[x.type]] : []),
    ...(dir ? ['훈령·예규는 입법예고 대상이 아니라 소관 부서가 직접 고칩니다. 정비안에는 넣지 않았습니다.'] : []),
  ];
  const newIds = fresh && !dir ? x.articles.map((a) => fresh.ids.get([x.type, x.ordinance.mst, x.law, a.label].join('|'))).filter(Boolean) : [];
  const bucket = issueBucket(x.level ?? ISSUE[x.type]?.level);
  return {
    id: issueItemId(x.type, x.ordinance, x.law, x.articles.map((a) => a.label)), bucket, n: x.articles.length, src: dir ? 'dir' : 'issue', tag: x.type, type: x.type,
    group: ordGroup(x.ordinance), where: x.articles.map((a) => a.label).join(', '), sub: x.articles.length === 1 ? x.article.title ?? '' : '',
    prob, basis, todo, more, links: x.link ? [{ label: '지금 법령 보기', url: x.link }] : [],
    ...(places && !dir && bucket < 3 ? fixTag(fixPlace(x, places)) : {}),
    isNew: newIds.length > 0, newN: newIds.length, newIds, depts: [x.ordinance.department ?? ''], lv: LV_WORD[bucket],
    // 예전 ‘주황 표시’(사람이 한 번 더 볼 것) — 빨간 칸에 있어도 확인할 말이 붙은 것
    check: x.level === 'medium' || guess || whole || !!x.successor,
  };
}

const GAP_LINE = {
  // 대상이 있을 때만 필요한 위임(도로법 제52조③) — 칸은 그대로, 어떤 대상을 맡을 때 필요한지 먼저 알린다
  must: (g) => (g.onlyFor?.length
    ? ['법이 조례로 정하라고 했는데, 그 내용을 정한 조례가 보이지 않습니다.', `${onlyForText(g.onlyFor)} 관리한다면 다른 이름의 조례에 이미 들어 있는지 확인하고, 없으면 조례를 만들거나 고칠지 검토하세요.`, '그 대상을 맡을 때 필요한 조례']
    : ['법이 조례로 정하라고 했는데, 그 내용을 정한 조례가 보이지 않습니다.', '다른 이름의 조례에 이미 들어 있는지 먼저 확인하고, 없으면 조례를 만들거나 고칠지 검토하세요.', '법이 조례로 정하라고 한 일']),
  alias: () => ['법이 조례로 정하라고 했는데, 이름이 비슷한 기구만 우리 조례에 보입니다.', '적힌 조문을 열어 그 기구가 법이 말한 기구인지 확인하세요. 아니면 조례를 만들거나 고칠지 검토하세요.', '다른 이름으로 정했을 수 있는 일'],
  // 전국 공통 미제정(src/checkup/common-gaps.js) — 법 문언은 의무지만 같은 급 대부분이 두지 않은 것
  ask: (g) => (g.common
    ? ['법이 조례로 정하라고 했지만, 같은 급 자치단체 대부분이 이 조례를 두지 않았습니다.', end(String(g.ask).replace(/\s+—\s+/g, '. ')), '전국 대부분이 두지 않은 일']
    : ['법이 조례로 정하라고 했는데, 우리 기관에 해당하는지는 확인이 필요합니다.', end(String(g.ask).replace(/\s+—\s+/g, '. ')), '우리 기관에 해당하는지 확인할 일']),
  other: () => ['법령의 위원회를 다른 조례에 따라 두도록 해 두었습니다.', '그 조례에 이 위원회가 실제로 있는지 확인하세요.', '다른 조례에 맡겨 둔 일'],
  rest: () => ['법령이 기관을 두게 하고 세부만 조례에 맡겼습니다. 그 기관이 우리 조례에 나오지 않습니다.', '조례가 꼭 있어야 하는 것은 아닙니다. 세부를 따로 정할 일이 생기면 그때 검토하세요.', '세부만 조례에 맡긴 일'],
  // 임의 제도(“기금을 설치할 수 있다”) — 그 제도를 두지 않았으면 조례가 없어도 된다
  opt: (g) => (g.mayInst
    ? [mayInstText(g.mayInst), MAY_INST_MORE, '두기로 할 때만 필요한 조례']
    : ['그 일을 하기로 할 때만 조례가 필요합니다.', '지금 할 일은 없습니다. 그 일을 하기로 하면 그때 조례로 정하세요.', '그 일을 하기로 할 때만 필요한 조례']),
  // 법이 조례로 정하라 한 것이 조례에는 없고 시행규칙에만 보이는 것 (src/checkup/rule-only.js)
  rule: (g) => (g.ruleOnly?.kind === 'fee'
    ? [`법이 조례로 정하라고 한 ${g.ruleOnly.word ?? '요금'}에 관한 내용을 이 규칙이 정하고 있습니다.`, '이 요금을 정한 조례가 따로 있는지, 그 조례가 규칙에 맡겼는지 확인하세요. 조례에 근거가 없으면 요금 기준을 조례로 올릴지 법무 담당 부서와 상의하세요.', '조례로 정할 요금을 규칙이 정함']
    : ['법이 조례로 정하라고 한 일과 이어진 조문을 이 규칙이 직접 끌어와 주민이나 사업자가 할 일을 정했습니다.', '조례에 이 내용이 있는지, 조례가 규칙에 맡겼는지 원문에서 확인하세요. 조례에 없으면 규칙의 내용을 조례로 올릴지 법무 담당 부서와 상의하세요.', '조례로 정할 일을 규칙이 정함']),
};
export const gapKindOf = gapKind;

function localText(g, local) {
  const c = local?.get?.(`${g.law}|${g.label}`);
  if (!c) return '';
  const list = (xs) => xs.slice(0, 6).join('·') + (xs.length > 6 ? ' 등' : '');
  const rest = c.all > c.of ? ` 나머지 ${c.all - c.of}곳은 이 법을 인용하지 않았거나 그 단계가 맡는 일이 아니어서 따져 볼 일이 없었습니다.` : '';
  return `관할 시·군·구: ${c.have.length ? `이 법을 인용한 ${c.of}곳 가운데 ${c.have.length}곳은 조례로 정해 두었습니다(${list(c.have)}). 시·군·구가 맡을 일인지, 시·도도 따로 정해야 하는지 법 문장으로 확인하세요.` : `이 법을 인용한 ${c.of}곳(${list(c.lack ?? [])})도 이 내용을 정한 조례가 아직 없습니다.`}${rest}`;
}

function gapItem(g, fresh, local) {
  const k = gapKindOf(g);
  // 법령이 규칙으로 정하라고 한 것(“해당 지방자치단체의 규칙으로 정한다”)은 글의 ‘조례’를 ‘규칙’으로
  const [prob, todo, gist] = GAP_LINE[k](g).map((t) => (g.form === '규칙' && k !== 'rule' ? String(t).replace(/조례로 정하라고/g, '규칙으로 정하라고').replace(/정한 조례가/g, '정한 규칙이').replace(/이 조례를 두지/g, '이 규칙을 두지').replace(/조례를 만들거나 고칠지/g, '규칙을 만들거나 고칠지').replace(/이름의 조례에/g, '이름의 규칙에') : t));
  const depts = g.citingDepts ?? [...new Set((g.citingOrdinances ?? []).map((o) => o.department).filter(Boolean))];
  const basis = [[/시행령|시행규칙|령$/.test(g.law ?? '') ? '법령 문장' : '법 문장', g.sentence ?? '']];
  if ((k === 'alias' || k === 'other') && g.other) basis.push(['확인할 것', g.other]);
  if (k === 'rule' && g.ruleOnly) {
    basis.length = 0;
    basis.push(['규칙 문장', g.ruleOnly.text ?? '']);
    basis.push(['법 문장', `「${g.law}」 ${g.label}: ${g.sentence ?? ''}${g.also?.length ? ` (같은 꼴의 조문: ${g.also.join(', ')})` : ''}`]);
  }
  const lt = localText(g, local);
  const more = [
    ...(g.mandatory ? [mandatoryNote(g.mandatory)] : []),
    ...(lt ? [lt] : []),
    ...(g.baseUnchecked ? ['본법을 확인하지 못해, 법이 그 기관을 꼭 두게 했는지는 보지 못했습니다.'] : []),
    ...(k === 'rule' ? ['조례가 이 내용을 규칙에 맡겼다면 문제가 아닐 수 있습니다. 다만 법이 “조례로 정한다”고 한 내용을 규칙이 정하면 위임형식에 맞지 않을 수 있어 따로 모았습니다. 프로그램은 규칙이 끌어온 법 조문과 낱말이 겹치는지만 보았고, 조례 본문과는 맞대지 않았습니다.'] : []),
    ...(k === 'must' || k === 'alias' ? ['법 문장은 의무지만 다른 이름의 조례에 이미 들어 있을 수 있어, 조례를 새로 만들기 전에 먼저 확인하도록 적었습니다.'] : []),
    ...(depts.length ? [`이 법령을 인용한 우리 자치법규의 담당 부서: ${depts.join(', ')}`] : []),
  ];
  const isNew = !!fresh?.gaps?.has?.(`${g.law}|${g.label}`);
  return {
    id: k === 'rule' ? ruleOnlyItemId(g) : gapItemId(g), bucket: gapBucketNo(g), n: 1, src: 'gap', tag: k === 'rule' ? 'rule' : 'gap', gapKind: k,
    // 규칙이 정한 것은 그 규칙 아래에, 조례가 없는 위임 공백은 법령 조문 아래에 묶는다
    group: k === 'rule' ? { key: 'o' + (g.ruleOnly.mst || g.ruleOnly.rule), name: g.ruleOnly.rule ?? '', kind: '규칙', link: g.ruleOnly.ruleLink ?? '', dept: g.ruleOnly.department ?? '' }
      : { key: `g${g.law}|${g.label}`, name: `「${g.law}」 ${g.label}`, kind: '조례 없음', link: g.link ?? '', dept: '', gist },
    where: k === 'rule' ? g.ruleOnly.where ?? '' : g.label ?? '', sub: k === 'rule' ? g.ruleOnly.title ?? '' : g.title ?? '', prob, basis, todo, more, links: k === 'rule' && g.link ? [{ label: '법령 보기', url: g.link }] : [],
    // 조례 만들기 도우미로 가는 열쇠 — 단추는 법제비서 서버에서 연 검진 보고서만 그린다(checkup-html.js). 누를 때만 계산
    ...(k !== 'rule' && g.law ? { kit: { law: g.law, at: g.label ?? '' } } : {}),
    isNew: k === 'rule' ? false : isNew, newN: k !== 'rule' && isNew ? 1 : 0, newIds: [], depts: k === 'rule' ? [g.ruleOnly.department ?? ''] : depts.length ? depts : [''], gapDepts: true, lv: LV_WORD[gapBucketNo(g)], check: k === 'alias' || k === 'ask' || k === 'other' || k === 'rule',
  };
}

/**
 * 규칙 별표의 요금 (src/checkup/byeolpyo-fees.js, 저장해 둔 별표 글이 있는 기관만) — ‘고쳐야 함’은 1, 나머지는 2.
 * 화면 글은 짧게, 금액 대조와 근거 법령 원문은 ‘자세히’에.
 */
const won = (ns, max = 8) => (ns?.length ? ns.slice(0, max).map((n) => n.toLocaleString('ko-KR')).join('·') + '원' + (ns.length > max ? ' 등' : '') : '금액 없음');
function annexFeeItem(f) {
  const r = f.rule ?? {}, rel = f.related ?? [], main = rel[0], word = feeWordOf(r.title);
  const fix = f.verdict === '고쳐야 함' && !!main;
  const bucket = fix ? 1 : 2;
  const deleg = (f.delegation ?? []).filter((d) => d.strength !== 'procedure');
  const prob = fix
    ? `규칙 별표가 ${word}${eulReul(word)} 직접 정했는데, 조례가 맡기지 않았고 「${main.name}」 ${main.label}${finalConsonant(main.label) ? '과' : '와'} 금액이 다릅니다.`
    : `규칙 별표가 ${word}${eulReul(word)} 직접 정했습니다. ${deleg.length ? '조례가 맡긴 범위가 분명하지 않습니다.' : main ? '같은 대상 요금을 정한 조례 별표와 견줘 볼 일이 있습니다.' : '조례의 위임 조문을 찾지 못했습니다.'}`;
  const todo = fix
    ? '요금은 조례로 정해야 합니다. 조례 별표를 따르도록 규칙을 고치거나, 조례에 규칙 위임 근거를 두세요.'
    : '조례가 이 요금을 규칙에 맡겼는지, 조례 별표 금액과 맞는지 원문에서 확인하세요.';
  const basis = [['규칙 별표', `${r.label ?? '별표'} ${r.title ?? ''} — ${won(r.amounts)}`]];
  if (main) basis.push(['조례 별표', `「${main.name}」 ${main.label} ${main.title} — ${won(main.amounts)}`]);
  const more = [
    `판정 이유: ${(f.reasons ?? []).join(' / ')}`,
    ...rel.map((x) => `「${x.name}」 ${x.label}에 없는 규칙 금액: ${won(x.ruleOnly, 12)}${x.ref ? ` (「${x.ref.from}」이 가리킴: “${String(x.ref.line).replace(/\s+/g, ' ').slice(0, 120)}”)` : ''}`),
    ...(r.feeLines ?? []).map((l) => `규칙 ${l.label}: “${String(l.line).slice(0, 200)}”`),
    ...(f.delegation ?? []).map((d) => `조례가 맡긴 문장(${{ amount: '금액', range: '범위 안', procedure: '징수·반환 절차만', unclear: '범위 불분명' }[d.strength] ?? d.strength}): 「${d.ordinance}」 ${d.label} “${String(d.line).slice(0, 200)}”`),
    ...(!(f.delegation ?? []).length ? ['조례가 이 요금을 규칙에 맡긴 문장을 찾지 못했습니다.'] : []),
    ...(main?.relief?.length && r.relief?.length ? [`감면 조항 견주기: 조례 ${main.relief.map((y) => y.label).join('·')} / 규칙 ${r.relief.map((y) => y.label).join('·')}`] : []),
    ...(f.lawLines ?? []).map((l) => `법 문장: ${l}`),
    ...feeBasisLines(f).map((l) => `근거: ${l}`),
    `같은 대상인지는 별표 제목 낱말(${(f.topics ?? []).join('·') || '없음'})로 고른 프로그램 판단입니다. 별표 글은 ${f.stored ?? ''} 저장본입니다.`,
  ];
  return {
    id: annexFeeItemId(f), bucket, n: 1, src: 'annex', tag: 'annexFee',
    group: { key: 'o' + (r.mst || r.name), name: r.name ?? '', kind: '규칙', link: r.mst ? `https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=${r.mst}` : '', dept: '' },
    where: r.label ?? '별표', sub: r.title ?? '', prob, basis, todo, more,
    links: main?.mst ? [{ label: '조례 보기', url: `https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=${main.mst}` }] : [],
    isNew: false, newN: 0, newIds: [], depts: [''], lv: LV_WORD[bucket], check: !fix,
  };
}

const q = (s) => `“${s}”`;
const TERM_LINE = {
  term: (x, sure) => (sure
    ? [`${q(x.cite)}${eunNeun(x.cite)} 법령이 ${q(x.target)}${euroRo(x.target)} 바꾼 말입니다.`, `다음에 이 자치법규를 고칠 때 ${q(x.target)}${euroRo(x.target)} 바꾸세요.`]
    : [`${q(x.cite)}${eunNeun(x.cite)} 지금 법령에서 ${q(x.target)}${euroRo(x.target)} 쓰는 말입니다. 일부러 쓴 말일 수 있습니다.`, `원문을 보고 ${q(x.target)}${euroRo(x.target)} 바꿀지 정하세요.`]),
  ministry: (x, sure) => (sure
    ? [`${q(x.cite)}${eunNeun(x.cite)} 없어진 기관 이름입니다. 지금은 ${q(x.target)}입니다.`, '다음에 이 자치법규를 고칠 때 지금 이름으로 바꾸세요.']
    : [`${q(x.cite)}${eunNeun(x.cite)} 없어진 기관 이름입니다. 다만 옛 일을 가리킨 문장이거나 사무가 나뉜 경우일 수 있습니다.`, `원문을 보고 지금 이름(${x.target})으로 바꿀지 정하세요.`]),
  org: (x) => [`${q(x.cite)}${eunNeun(x.cite)} 기구 개편으로 바뀐 것으로 보이는 이름입니다.`, `원문을 보고 지금 이름(${x.target})으로 바꿀지 정하세요.`],
  alias: () => ['줄임말을 정해 놓고 뒤에서 원래 이름을 그대로 썼습니다.', '급하지 않습니다. 뜻은 같으니 다음에 고칠 때 줄임말로 맞추세요.'],
  pair: () => ['조례와 시행규칙에 적힌 숫자가 서로 다릅니다.', '두 원문을 나란히 보고 어느 쪽이 맞는지 확인해 맞추세요.'],
  dup: () => ['같은 이름의 위원회를 두 자치법규가 각각 두고 있습니다.', '두 자치법규가 같은 위원회를 말하는지 확인하고, 같다면 한쪽으로 정리할지 검토하세요.'],
};
const SELF_LINE = {
  number: (x) => [`${x.where}의 항이나 호 번호가 이어지지 않습니다. ${x.reason}.`, '원문을 보고 다음에 고칠 때 번호를 바로잡으세요. 번호를 바꾸면 그 항이나 호를 가리킨 다른 조문도 함께 고쳐야 합니다.'],
  self: (x, sure) => (sure ? [`이 자치법규의 ${x.target}${eulReul(x.target)} 가리키는데, 그 조는 없거나 삭제된 조입니다.`, '가리킨 부분을 지금 맞는 조로 고치거나 지우세요.']
    : [`이 자치법규의 ${x.target}${eulReul(x.target)} 가리키는데, 그 항이나 호가 본문에 보이지 않습니다.`, '원문을 열어 가리킨 곳이 맞는지 확인하세요. 항을 빠뜨리고 적었거나 프로그램이 잘못 읽었을 수 있습니다.']),
  other: (x, sure) => (sure ? ['다른 우리 자치법규의 없는 조를 가리키고 있습니다.', '가리킨 자치법규를 열어 지금 맞는 조로 고치세요.']
    : ['다른 우리 자치법규를 가리키는데, 그 항이나 호가 보이지 않습니다.', '가리킨 자치법규를 열어 그 항·호가 있는지 확인하세요.']),
  fine: (x, sure) => (sure ? ['과태료가 조례로 정할 수 있는 한도(1천만원)를 넘고, 더 높은 금액을 맡긴 다른 법률도 조례에 적혀 있지 않습니다.', '과태료를 1천만원 이하로 고치세요. 다른 법률이 정한 과태료를 옮긴 것이면 그 법률 조문을 조례에 적으세요.']
    : ['과태료가 조례로 정할 수 있는 한도(1천만원)를 넘는 것으로 보입니다.', '다른 법률이 정한 과태료를 옮겨 적은 것인지 확인하세요.']),
  penal: () => ['벌금이나 징역을 정했는데, 그 조에 근거 법률이 적혀 있지 않습니다.', '형벌을 조례에 맡긴 법률이 있는지 확인하세요.'],
  fineLaw: () => ['과태료 금액이 인용한 법의 상한과 다를 수 있습니다.', '법의 과태료 조문과 맞대 보고, 금액을 다르게 둔 까닭이 있는지 확인하세요.'],
  fineDecree: (x) => x.share ? [`법이 시·도 몫 과태료를 조례로 정하게 했습니다(법 ${x.share}) — 시행령 금액에 묶이지 않습니다.`, '급하지 않습니다. 금액이 법 상한 안인지만 보세요.'] : [x.low ? '과태료 금액이 시행령 기준과 다르지만, 시행령 줄과 같은 위반행위인지 분명하지 않습니다.' : '과태료 금액이 시행령 기준과 다를 수 있습니다.', x.low ? '급하지 않습니다. 다음에 고칠 때 시행령 줄과 같은 위반행위인지 먼저 보고, 같다면 금액을 다르게 둔 까닭이 있는지 확인하세요.' : '금액을 다르게 둔 까닭이 있는지 확인하세요. 법이 과태료를 조례로 정하게 맡겼다면 달리 정할 수 있습니다.'],
};
function eulReul(w) { return finalConsonant(w) ? '을' : '를'; }

function rowItem(o, x, src) {
  const sure = x.verdict === 'sure';
  const line = (src === 'terms' ? TERM_LINE : SELF_LINE)[x.kind];
  const [prob, todo] = line ? line(x, sure) : [sure ? '틀린 곳으로 보입니다.' : '확인이 필요한 곳입니다.', '원문을 열어 확인하세요.'];
  const basis = [['조례 문장', x.text ?? '']];
  if (src === 'self') basis.push(['가리킨 곳', x.target ?? '']);
  else if (x.cite && x.kind !== 'term' && x.kind !== 'ministry') basis.push(['견준 것', `${x.cite} / ${x.target ?? ''}`]);
  if (x.reason) basis.push([src === 'self' ? '살펴본 결과' : '근거', x.reason]);
  const more = [
    ...(x.kind === 'ministry' && sure ? ['‘정비안 만들기’가 문구 바꾸기 초안을 함께 만들어 줍니다.'] : []),
    ...(x.kind === 'fineDecree' ? ['법이 과태료를 조례로 정하는 바에 따라 부과하게 맡긴 경우에는 조례로 달리 정할 수 있는 범위일 수 있습니다.'] : []),
    ...(x.low && !x.share && x.kind === 'fineDecree' ? ['시행령 줄이 특정 중앙행정기관의 처분·검사에만 적용되는 줄이거나, 조례가 법을 준용해 따로 둔 과태료일 수 있어 ‘참고’에 두었습니다.'] : []),
  ];
  const bucket = rowBucket(x);
  return {
    id: rowItemId(o, x), bucket, n: 1, src, tag: x.kind, group: ordGroup(o), where: x.where ?? '', sub: x.title ?? '', prob, basis, todo, more,
    links: x.targetLink ? [{ label: src === 'self' && !/^fine/.test(x.kind) ? '가리킨 조례 보기' : '견준 원문 보기', url: x.targetLink }] : [],
    isNew: false, newN: 0, newIds: [], depts: [o?.department ?? ''], lv: LV_WORD[bucket], check: bucket === 2,
  };
}

// 위임 문제가 아닌 꼴로 보고 낮춘 줄(rights.js basisKind)의 ‘이렇게 하세요’ — 짧은 한 줄
const RIGHTS_KIND_TODO = {
  facility: '급하지 않습니다. 주민 일반에게 새 의무를 지우는 내용이 섞였는지만 보세요.',
  directFine: '급하지 않습니다. 다음에 고칠 때 근거 법 조문을 적고, 금액이 법 상한 안인지 보세요.',
  directDuty: '급하지 않습니다. 다음에 고칠 때 근거 법 조문을 적어 두세요.',
  law156: '급하지 않습니다. 금액이 법이 정한 범위 안인지만 보세요.',
  // 2026. 12. 1. 전수 점검으로 낮춘 갈래
  deleg: '급하지 않습니다. 다음에 고칠 때 근거 법 조문을 조례 문장에 적어 두세요.',
  selfRel: '지금 할 일은 없습니다. 주민 누구에게나 지우는 의무가 섞였는지만 보세요.',
  staff: '지금 할 일은 없습니다.',
  internal: '지금 할 일은 없습니다. 주민에게 직접 의무를 지우는 문장이 섞였는지만 보세요.',
  council: '지금 할 일은 없습니다. 주민에게 직접 의무를 지우는 문장이 섞였는지만 보세요.',
  declare: '지금 할 일은 없습니다.',
};
function rightsItem(o, x) {
  const t = rightsTierOf(x), sure = x.verdict === 'sure';
  const [head, tail] = String(x.why ?? '').split(/\s+—\s+/);
  const prob = x.basisKind ? end(head)
    : t === 1
    ? (sure ? '과태료를 정했는데, 근거가 되는 법률 이름이 이 조례 어디에도 적혀 있지 않습니다.' : `${end(head || '어기면 불이익이 따르는 조항입니다')} 근거 법률 조문이 이 문장에 적혀 있지 않습니다.`)
    : end(head || (t === 2 ? '주민·사업자가 할 일을 정했습니다' : '안내·당부에 가까운 조항으로 보입니다'));
  const todo = t === 1 ? (x.todo ?? RIGHTS_TODO)
    : t === 2 ? '급하지 않습니다. 다음에 고칠 때 이 의무의 근거가 되는 법률이 있는지 살펴보세요.'
    : x.basisKind === 'law34' ? `과태료가 붙는 의무 조항(${(x.refs ?? []).join('·') || '따로 나온 항목'})을 보세요.`
    : RIGHTS_KIND_TODO[x.basisKind] ?? (x.cited ? '지금 할 일은 없습니다. 그 조문이 이 내용을 조례에 맡겼는지만 알아 두세요.' : '지금 할 일은 없습니다.');
  const basis = [['조례 문장', `${x.text ?? ''}${x.more ? ` (이 항에 같은 종류의 문장이 ${x.more}개 더 있습니다)` : ''}`]];
  if (tail) basis.push(['살펴본 결과', end(tail)]);
  const more = [
    ...(x.ground ? [`근거: ${x.ground}`] : []),
    ...(x.cands?.length && !String(x.ground ?? '').includes('근거 후보') ? [`근거 후보: ${x.cands.join(', ')} — 맞는 근거인지 확인하세요.`] : []),
    ...(x.reason ? [x.reason] : []),
    ...(t === 1 ? ['프로그램은 법률 이름이 적혀 있는지만 봅니다. 법률이 실제로 허락했는지는 소관 법률을 보고 판단해 주세요.', '살펴본 결과 해당이 없으면 ‘의견 보내기’로 알려 주세요.'] : []),
  ];
  const bucket = rightsBucket(x);
  return {
    id: rowItemId(o, x), bucket, n: 1, src: 'rights', tag: 'rights', tier: t, cite: x.cite ?? '', group: ordGroup(o), where: x.where ?? '', sub: x.title ?? '', prob, basis, todo, more, links: [],
    isNew: false, newN: 0, newIds: [], depts: [o?.department ?? ''], front: t === 1 && bucket === 2, lv: LV_WORD[bucket], check: t === 1,
  };
}

/**
 * 검진 결과 → 항목 배열. 순서: 인용 오류 → 위임 공백 → 용어·충돌 → 조례 안 인용 → 의무·불이익 → 훈령·예규
 * @param fresh 지난 검진과 견준 것(freshMarks) — ‘새로’ 표시
 * @param local 광역 본청의 위임 공백마다 산하 시·군·구 현황(localCoverage)
 * @param places 인용 오류마다 정비안이 다루는가(checkup/fix.js fixPlaces) — 꼬리표만 단다
 */
export function checkupItems(r, { fresh = null, local = null, places = null } = {}) {
  const out = [];
  if (!r) return out;
  const RANK = { high: 0, medium: 1, low: 2 };
  const types = Object.keys(ISSUE).filter((t) => t !== 'gap').sort((a, b) => (RANK[ISSUE[a].level] ?? 3) - (RANK[ISSUE[b].level] ?? 3));
  const byType = (list) => { const known = new Set(types); return [...types.flatMap((t) => groupIssues(list.filter((i) => i.type === t))), ...groupIssues(list.filter((i) => !known.has(i.type)))]; };
  for (const x of byType(r.issues ?? [])) out.push(issueItem(x, fresh, places));
  for (const g of r.gaps ?? []) out.push(gapItem(g, fresh, local));
  for (const g of r.ruleOnly ?? []) out.push(gapItem({ ...g, ruleOnly: g.ruleOnly ?? {} }, fresh, local));
  for (const f of r.annexFees ?? []) out.push(annexFeeItem(f));
  for (const g of r.terms ?? []) for (const x of g.items ?? []) out.push(rowItem(g.ordinance, x, 'terms'));
  for (const g of r.selfRefs ?? []) for (const x of g.items ?? []) out.push(rowItem(g.ordinance, x, 'self'));
  for (const g of r.rights ?? []) for (const x of g.items ?? []) out.push(rightsItem(g.ordinance, x));
  if (r.directives && !r.directives.error) for (const x of byType(r.directives.issues ?? [])) out.push(issueItem(x, null));
  // 확실도 등급이 unsure인 종류의 줄은 ‘자동 판정이 어려운 것’ 칸으로(fold) — 판정 칸(bucket)은 그대로 둔다
  out.forEach((x, i) => { x.order = i; x.cat = catOf(x); if (inUnsureBox(x.cat, x.bucket)) x.fold = true; });
  return out;
}

/**
 * 개편 전 화면의 모든 묶음 줄 수 — 항목 n의 합과 같아야 한다(놓침 금지).
 * 인용 오류는 ‘곳’(같은 조·같은 법령·같은 종류 = 한 곳), 나머지는 줄 수.
 */
export function sourceCount(r) {
  const rows = (groups) => (groups ?? []).reduce((n, g) => n + (g.items?.length ?? 0), 0);
  const places = (list) => new Set((list ?? []).map(placeKey)).size;
  const c = { issues: places(r?.issues), gaps: (r?.gaps ?? []).length + (r?.ruleOnly ?? []).length + (r?.annexFees ?? []).length, terms: rows(r?.terms), self: rows(r?.selfRefs), rights: rows(r?.rights), dir: r?.directives && !r.directives.error ? places(r.directives.issues) : 0 };
  return { ...c, total: c.issues + c.gaps + c.terms + c.self + c.rights + c.dir };
}

/**
 * 칸마다 건수와 조례 수(조례가 없는 위임 공백은 법령 조문 하나를 한 묶음으로 센다) — { 1: { n, ords }, 2: …, 3: …, total, fold: { n, ords }, 4: fold와 같은 것 }
 * fold(넷째 칸 ‘자동 판정이 어려운 것’)는 세 칸 숫자와 total에 넣지 않고 따로 센다. 놓침 금지: total + fold.n = 찾은 모든 줄 수
 */
export function bucketCounts(items) {
  const c = { 1: { n: 0, ords: 0 }, 2: { n: 0, ords: 0 }, 3: { n: 0, ords: 0 }, total: 0, fold: { n: 0, ords: 0 } };
  const seen = { 1: new Set(), 2: new Set(), 3: new Set(), fold: new Set() };
  for (const x of items) {
    if (x.fold) { c.fold.n += x.n; seen.fold.add(x.group.key); continue; }
    c[x.bucket].n += x.n; c.total += x.n; seen[x.bucket].add(x.group.key);
  }
  for (const b of [1, 2, 3, 'fold']) c[b].ords = seen[b].size;
  c[4] = c.fold;
  return c;
}

/**
 * 칸 → 조례별 묶음. 칸 안 순서: 앞에 둘 것(불이익이 따르는 조항)이 든 조례 먼저, 그다음 처음 나온 순서.
 * 묶음 안에서는 앞에 둘 것 먼저, 그다음 원래 순서. fold 항목은 세 칸에 넣지 않고 넷째 칸(bucket 4 ‘자동 판정이 어려운 것’)으로 따로 모은다.
 * 넷째 칸은 종류마다 앞에 둘 것(불이익이 따르는 조항)과 나머지를 따로 묶는다(KIND_PARTS) — 열쇠는 ‘rights’, ‘rightsrest’.
 * kinds는 같은 항목을 종류별로 다시 묶은 것 — 화면은 칸 → 종류 → 조례 → 항목으로 그린다. 종류 차례: 앞에 둘 것이 든 종류 먼저, 그다음 KINDS 차례.
 * @returns [{ bucket(1·2·3·4), groups: [{ ...group, n, items, also: { 1: n, 2: n, 3: n }(다른 칸에 있는 건수, fold 빼고) }],
 *             kinds: [{ key, name, what, n, ords, groups: [{ ...group, n, items, also, same: { 종류: n }(같은 칸 다른 종류에 있는 건수) }] }] }]
 */
export function bucketGroups(items) {
  const all = new Map(); // group.key → 칸별 건수(fold 빼고)
  for (const x of items) { if (x.fold) continue; const m = all.get(x.group.key) ?? { 1: 0, 2: 0, 3: 0 }; m[x.bucket] += x.n; all.set(x.group.key, m); }
  const gather = (list) => {
    const groups = new Map();
    for (const x of list) {
      let g = groups.get(x.group.key);
      if (!g) groups.set(x.group.key, (g = { ...x.group, n: 0, items: [], front: false, order: x.order }));
      g.items.push(x); g.n += x.n; if (x.front) g.front = true;
    }
    const out = [...groups.values()].sort((a, c) => (c.front ? 1 : 0) - (a.front ? 1 : 0) || a.order - c.order);
    for (const g of out) g.items.sort((a, c) => (c.front ? 1 : 0) - (a.front ? 1 : 0) || a.order - c.order);
    return out;
  };
  // 넷째 칸에서 쓰는 종류 열쇠 — 앞에 둘 것은 종류 그대로, 나머지는 뒤에 rest
  const partOf = (x) => { const cat = x.cat ?? catOf(x); return x.fold && !x.front ? cat + 'rest' : cat; };
  const partName = (key, mine) => {
    const rest = key.endsWith('rest') && !KINDS[key], cat = rest ? key.slice(0, -4) : key, name = KINDS[cat]?.[0] ?? cat;
    const split = mine.some((x) => partOf(x) === cat) && mine.some((x) => partOf(x) === cat + 'rest');
    return split && KIND_PARTS[cat] ? `${name} — ${KIND_PARTS[cat][rest ? 1 : 0]}` : name;
  };
  return [1, 2, 3, 4].map((b) => {
    const mine = b === 4 ? items.filter((x) => x.fold) : items.filter((x) => x.bucket === b && !x.fold);
    const kindOf = b === 4 ? partOf : (x) => x.cat ?? catOf(x);
    const groups = gather(mine);
    const alsoOf = (g) => { const m = all.get(g.key) ?? {}; return Object.fromEntries([1, 2, 3].filter((k) => k !== b && m[k]).map((k) => [k, m[k]])); };
    for (const g of groups) g.also = alsoOf(g);
    const cats = [...new Set(mine.map(kindOf))];
    const kinds = cats.map((cat) => {
      const gs = gather(mine.filter((x) => kindOf(x) === cat));
      for (const g of gs) {
        g.also = alsoOf(g);
        // 같은 칸의 다른 종류에도 이 조례가 있으면 이어 준다
        const whole = groups.find((o) => o.key === g.key);
        g.same = Object.fromEntries(cats.filter((c) => c !== cat).map((c) => [c, whole.items.filter((x) => kindOf(x) === c).reduce((n, x) => n + x.n, 0)]).filter(([, n]) => n));
      }
      const base = KINDS[cat] ? cat : cat.replace(/rest$/, '');
      return { key: cat, name: b === 4 ? partName(cat, mine) : KINDS[cat]?.[0] ?? cat, what: KINDS[base]?.[1] ?? '', n: gs.reduce((n, g) => n + g.n, 0), ords: gs.length, groups: gs, front: gs.some((g) => g.front) };
    });
    const rank = Object.keys(KINDS).flatMap((k) => [k, k + 'rest']);
    const at = (k) => { const i = rank.indexOf(k); return i < 0 ? rank.length : i; }; // 차례를 정해 두지 않은 새 종류는 맨 뒤
    kinds.sort((a, c) => (c.front ? 1 : 0) - (a.front ? 1 : 0) || at(a.key) - at(c.key));
    return { bucket: b, groups, kinds };
  });
}
