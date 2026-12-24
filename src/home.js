/**
 * 우리 기관 — 이 도구를 쓰는 지자체. 영향 조례 찾기·개정·제정·절차·입법예고문·검토의견이 모두 이걸 따른다.
 *
 * 정하는 순서: 인자 > 환경변수 JURISDICTION(명령줄 --org) > 단독 설치 기관(운영자가 정함, org-settings.json) > 요청한 사람의 기관(화면, src/context.js) > author.json의 jurisdiction > author.json의 org > 대전광역시
 * 예: '대전광역시', '경기도', '경기도 수원시', '대전광역시 유성구', '세종특별자치시'
 * 테스트(node --test)에서는 설정 파일을 읽지 않고 대전광역시로 고정한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { REGIONS } from './law/api.js';
import { singleOrg } from './admin.js';
import { currentContext } from './context.js';

const DEFAULT = '대전광역시';

/** 기관 이름 + 단체장: 대전광역시 → 대전광역시장, 경기도 → 경기도지사, 가평군 → 가평군수, 유성구 → 유성구청장 */
const headOf = (name) => name + ({ 시: '장', 도: '지사', 군: '수', 구: '청장' }[name.at(-1)] ?? '장');

/** 광역: 단체장·줄임 이름·소속 기초단체를 부르는 말 */
function sidoInfo(name) {
  const isDo = /도$/.test(name); // 경기도·강원특별자치도 등
  const head = isDo ? '도지사' : '시장';
  const unit = isDo ? '도' : '시';
  const short = name.replace(/(특별자치시|특별자치도|통합특별시|특별시|광역시)$/, (m) => (m.endsWith('도') ? '도' : '시'));
  const local = { 서울특별시: '자치구', 대전광역시: '자치구', 부산광역시: '자치구·군', 대구광역시: '자치구·군', 인천광역시: '자치구·군', 울산광역시: '자치구·군', 전남광주통합특별시: '시·군·구' }[name]
    ?? (isDo && name !== '제주특별자치도' ? '시·군' : null); // 세종·제주는 기초단체 없음
  return { head, unit, short, local };
}

/** 기초: 시·군·구 이름 → 단체장·단위 */
function sigunguInfo(name) {
  const last = name.at(-1);
  return { head: { 시: '시장', 군: '군수', 구: '구청장' }[last] ?? '단체장', unit: last, short: name };
}

/**
 * @param input 기관 이름 (없으면 설정에서)
 * @returns {
 *   org: '경기도 수원시', level: 'sido'|'sigungu', sidoKey: '경기', sidoName: '경기도', sigungu: '수원시'|null,
 *   head: '수원시장', headTitle: '시장', unit: '시', short: '수원시', local: 소속 기초단체 말('자치구'…)|null,
 *   superior: '경기도지사'|'행정안전부장관', legalOffice: 프롬프트용 입안 부서
 * }
 */
// 옛 이름·약칭 → 지금 시·도 이름 (“경기도 광주시”의 광주는 건드리지 않게 “광주광역시”만)
const ALIAS = [
  [/^강원도(?=\s|$)/, '강원특별자치도'], [/^(?:전라북도|전북)(?!특별자치도)(?=\s|$)/, '전북특별자치도'],
  [/^(?:광주광역시|전라남도|전남)(?=\s|$)/, '전남광주통합특별시'],
  [/^서울시(?=\s|$)/, '서울특별시'], [/^부산시(?=\s|$)/, '부산광역시'], [/^대구시(?=\s|$)/, '대구광역시'], [/^인천시(?=\s|$)/, '인천광역시'],
  [/^대전시(?=\s|$)/, '대전광역시'], [/^울산시(?=\s|$)/, '울산광역시'], [/^세종시(?=\s|$)/, '세종특별자치시'], [/^제주도(?=\s|$)/, '제주특별자치도'],
  [/^충북(?=\s|$)/, '충청북도'], [/^충남(?=\s|$)/, '충청남도'], [/^경북(?=\s|$)/, '경상북도'], [/^경남(?=\s|$)/, '경상남도'],
];
// 제주특별자치도의 제주시·서귀포시는 자치단체가 아닌 행정시 — 조례는 도가 만든다
const ADMIN_CITY = new Set(['제주시', '서귀포시']);

export function resolveHome(input) {
  let raw = String(input ?? '').replace(/\s+/g, ' ').trim() || DEFAULT;
  const notes = [];
  for (const [re, to] of ALIAS) if (re.test(raw)) { const from = raw.match(re)[0]; raw = raw.replace(re, to); notes.push(`“${from}”을(를) “${to}”(으)로 읽음`); break; }
  const entry = Object.entries(REGIONS).find(([, R]) => raw.startsWith(R.name))
    ?? Object.entries(REGIONS).find(([k]) => raw.startsWith(k));
  if (!entry) throw new Error(`시·도를 알 수 없습니다: “${raw}” — 예) 대전광역시, 경기도 수원시`);
  const [sidoKey, R] = entry;
  const rest = raw.startsWith(R.name) ? raw.slice(R.name.length).trim() : raw.slice(sidoKey.length).trim();
  // 첫 낱말이 시·군·구. “수원시 장안구”처럼 뒤에 붙은 일반구는 자치단체가 아니므로 시로 본다
  const words = rest.split(' ').filter(Boolean);
  // 시·군·구 이름은 한글만 (“../x구”처럼 경로 글자가 든 이름은 받지 않는다 — 파일 이름에 쓰인다)
  let sigungu = /^[가-힣]+[시군구]$/.test(words[0] ?? '') ? words[0] : null;
  const unread = rest && !sigungu ? rest : null;
  if (sigungu && words[1] && /구$/.test(words[1]) && /시$/.test(sigungu)) notes.push(`${words[1]}은(는) 일반구라 ${sigungu}(으)로 봄`);
  if (sigungu && ADMIN_CITY.has(sigungu) && R.name === '제주특별자치도') { notes.push(`${sigungu}는 행정시라 ${R.name}(으)로 봄`); sigungu = null; }
  if (unread) notes.push(`“${rest}”을(를) 시·군·구로 읽지 못해 ${R.name}(으)로 봄`);
  const sido = sidoInfo(R.name);
  const note = notes.length ? notes.join(' · ') : null;
  if (!sigungu) {
    return {
      org: R.name, level: 'sido', sidoKey, sidoName: R.name, sigungu: null, note, unread,
      ordPrefix: R.name,
      head: headOf(R.name), headTitle: sido.head, unit: sido.unit, short: sido.short, local: sido.local,
      superior: '행정안전부장관',
      // 대전은 지금까지 써 온 표현 그대로 (LLM 프롬프트가 바뀌면 저장된 결과를 다시 쓰지 못한다)
      legalOffice: R.name === DEFAULT ? '대전광역시 법무담당관실' : `${R.name} 법무 담당 부서`,
    };
  }
  const g = sigunguInfo(sigungu);
  return {
    org: `${R.name} ${sigungu}`, level: 'sigungu', sidoKey, sidoName: R.name, sigungu, note,
    head: headOf(sigungu), headTitle: g.head, unit: g.unit, short: sigungu, local: null,
    // 조례 제명 머리: 광역시 자치구는 “대전광역시 유성구 ○○ 조례”, 도 소속 시·군은 “수원시 ○○ 조례”
    // 통합특별시(전남광주) 소속 시·군도 “순천시 ○○ 조례”로 쓴다 (자치구만 시·도 이름을 붙임)
    ordPrefix: /도$/.test(R.name) || (/통합특별시$/.test(R.name) && /[시군]$/.test(sigungu)) ? sigungu : `${R.name} ${sigungu}`,
    superior: headOf(R.name),
    legalOffice: `${R.name} ${sigungu} 법무 담당 부서`,
  };
}

/** 설정에 저장된 우리 기관 */
export function getHome() {
  if (process.env.JURISDICTION) return resolveHome(process.env.JURISDICTION);
  // 단독 설치(운영자가 “이 서버는 ○○만 씀”으로 정함)면 누가 접속하든 그 기관
  const fixed = singleOrg();
  if (fixed) { try { return { ...resolveHome(fixed), fixed: true }; } catch { /* 아래로 */ } }
  // 여러 기관이 함께 쓰는 서버: 요청한 사람의 기관 (화면이 보낸 x-home — src/context.js)
  const ctx = currentContext();
  if (ctx?.home) return ctx.home;
  // 테스트(node --test)는 설정 파일을 읽지 않고 대전광역시
  if (process.env.NODE_TEST_CONTEXT) return resolveHome(DEFAULT);
  const f = path.join(ROOT, 'author.json');
  let a = {};
  try { if (fs.existsSync(f)) a = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* 깨진 설정은 기본값 */ }
  const want = a.jurisdiction || a.org || DEFAULT;
  try { return resolveHome(want); } catch {
    // 모르는 이름이면 조용히 대전으로 바꾸지 않고, 대전으로 돌린 사실을 화면·로그에 알린다
    return { ...resolveHome(DEFAULT), invalid: want, note: `설정의 기관 “${want}”을(를) 알 수 없어 ${DEFAULT}(으)로 돌렸습니다 — 설정 탭에서 다시 고르세요` };
  }
}

/** 검색 범위: 시·도면 본청 + 소속 시·군·구, 시·군·구면 그 기관만 */
export const homeScope = (home) => (home.level === 'sido' ? { region: home.sidoKey, scope: 'all' } : { region: home.sidoKey, only: home.org });
/** 본청(시·도)만 또는 기초 자신만 */
export const homeOnly = (home) => (home.level === 'sido' ? { region: home.sidoKey, scope: 'city' } : { region: home.sidoKey, only: home.org });

/** 목록에 보일 짧은 기관 이름: 우리 기관은 ‘본청’, 같은 시·도의 기초는 이름만 */
export function orgLabel(org, home) {
  if (!org) return '';
  if (org === home.org) return home.level === 'sido' ? '본청' : home.sigungu;
  if (org.startsWith(home.sidoName + ' ')) return org.slice(home.sidoName.length + 1);
  if (org === home.sidoName) return `${home.sidoName} 본청`;
  return org;
}
