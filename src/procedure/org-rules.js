/**
 * 기관별 입법 절차 파일 — config/procedure/<기관명>.json
 *   법무담당관이 공문으로 알린 실제 절차(단계·담당·기한·처리기간)와 조례규칙심의회 일정.
 *   파일이 있는 기관은 일반 절차 대신 이 단계로 안내하고, 안의 문구로 판단한 점검(위임·과태료·비용추계 등)을 단계에 붙인다.
 *   다른 기관도 같은 모양의 파일을 넣으면 된다 (코드 수정 없이) — 빈 서식은 config/procedure/_빈서식.json ('_'로 시작하는 파일은 기관으로 읽지 않음).
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, kstToday } from '../config.js';
import { isHoliday } from '../notice/index.js';
import { orgSetting } from '../admin.js';

const DIR = path.join(ROOT, 'config', 'procedure');
/**
 * 기관 절차 파일 경로 — '_'로 시작하는 파일(_빈서식.json 등 서식·예시)은 기관으로 읽지 않는다.
 * 기관 이름에 경로 글자(/ \ ..)가 섞이면 폴더 밖을 가리키지 않게 없는 것으로 본다
 */
const orgFile = (org) => {
  const n = String(org ?? '').trim();
  return !n || n.startsWith('_') || /[\\/]|\.\./.test(n) ? null : path.join(DIR, `${n}.json`);
};
const readOrgFile = (org) => { const f = orgFile(org); try { return f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; } catch { return null; } };

/**
 * 기관 절차 — 법제 담당자가 화면(기관 설정)에서 고친 것이 있으면 그것, 없으면 config/procedure/<기관>.json
 * 기관 설정의 법제심사 부서(legalReviewer)도 그 기관 것을 붙여 준다 (기관마다 따로 — 여러 기관이 한 서버를 함께 씀)
 */
export function loadOrgProcedure(org) {
  const s = orgSetting(org);
  let rules = s.procedure ?? null;
  if (!rules) rules = readOrgFile(org);
  if (s.legalReviewer) return { ...(rules ?? {}), legalReviewer: s.legalReviewer };
  return rules;
}
/** 화면에서 고칠 때 처음 보여 줄 값 — 고친 것이 없으면 기관 파일 */
export const defaultOrgProcedure = (org) => readOrgFile(org);

/**
 * 심의회 일정표에서 단계별 마감이 남았는지 — 오늘 기준으로 “아직 맞출 수 있는” 가장 이른 심의회
 * @returns { rows: [{ ...row, status: 'past'|'late'|'ok', missed: [단계] }], next: row|null }
 */
export function planSchedule(rules, today = kstToday() /* 한국 시각 */) {
  const rows = (rules?.schedule?.rows ?? []).map((r) => {
    const deadlines = [['사전심사 요청', r.pre], ['1차 심사 요청', r.review1], ['입법예고', r.notice], ['2차 심사 요청', r.review2]];
    const missed = deadlines.filter(([, d]) => d && d < today).map(([n]) => n);
    const status = r.board < today ? 'past' : missed.length ? 'late' : 'ok';
    return { ...r, status, missed };
  });
  return { year: rules?.schedule?.year ?? null, rows, next: rows.find((r) => r.status === 'ok') ?? null, sessions: planSessions(rules, today) };
}

const addDays = (iso, n) => { const t = new Date(`${iso}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
/** 마감이 토ㆍ일ㆍ공휴일이면 앞선 근무일로 — 그날 받는 곳이 없으니 늦추지 않는다(우리 판단) */
const backToWorkday = (iso) => { let x = iso; const off = (s) => { const d = new Date(`${s}T00:00:00`); return d.getDay() === 0 || d.getDay() === 6 || isHoliday(d); }; while (off(x)) x = addDays(x, -1); return x; };
/**
 * 시의회 회기 일정(회기운영 기본계획) — 아직 열리지 않은 회기마다 단계별 ‘의회 ○일 전’ 마감을 셈한다.
 * 심의회 일정표가 아직 없는 회기도 볼 수 있게 한 것으로, 법무담당관 일정표가 나오면 그 날짜가 우선한다.
 * @returns { source, rows: [{ name, start, end, submit?, steps: [{ title, due, passed }], next }] } | null
 */
export function planSessions(rules, today = kstToday()) {
  const list = rules?.schedule?.sessions?.rows ?? [];
  if (!list.length) return null;
  const stages = (rules.stages ?? []).filter((s) => Number.isInteger(s.council));
  const rows = list.filter((s) => s.start && s.start >= today).map((s) => {
    const steps = stages.map((st) => { const due = backToWorkday(addDays(s.start, -st.council)); return { title: st.title, council: st.council, due, passed: due < today }; });
    return { ...s, steps };
  });
  return { source: rules.schedule.sessions.source ?? '', rows, next: rows.find((r) => r.steps.length && !r.steps[0].passed) ?? null };
}

// 규칙 절차에서 뺄 의회 쪽 일 — 기관 파일·화면에서 고친 절차 모두 글자로 고른다(24차 L8)
// “조례규칙심의회 제출”은 남긴다(심의회는 의회가 아님)
const COUNCIL_ITEM = /(?<!심)의회\s*(?:상정안|안건|제출)|시의원|전문위원실/;
const COUNCIL_TITLE = /\s*및\s*(?:시)?의회\s*안건\s*제출$/;

/**
 * 일반 절차 단계 → 기관 절차 단계로 바꾼다.
 * @param generic procedureFor가 만든 단계들
 */
export function applyOrgStages(generic, rules, { isOrd, exemptHint, today }) {
  const g = (id) => generic.find((s) => s.id === id);
  const short = rules.source.replace(/\s*\(.*\)\s*$/, '');
  const extra = { plan: [], notice: [], review1: [] };
  if (g('cost') && g('cost').need !== 'skip') extra.plan.push(`비용추계서 — ${g('cost').why}`);
  if (exemptHint) extra.plan.push(rules.approval?.minor ? `${rules.approval.minor} — 이 안이 그렇다면 실·국·본부장 전결` : '경미한 사항이면 전결 규정 확인');
  if (g('regulation')) extra.notice.push(`※ 규제심사: 안에 규제 문구가 있습니다 — ${g('regulation').why}`);
  if (g('corruption')) extra.notice.push(`※ 부패영향평가: ${g('corruption').why}`);
  // 규칙은 의회에 내지 않는다(지방자치법 제29조·제32조⑧) — 의회 안건·상정안·시의원 사전설명 할 일과 제목의 “및 의회 안건 제출”은 뺀다(24차 L8)
  const forRule = (s) => (isOrd ? s : { ...s, title: s.title.replace(COUNCIL_TITLE, ''), items: (s.items ?? []).filter((x) => !COUNCIL_ITEM.test(x)) });
  const stages = rules.stages.filter((s) => (isOrd || !s.ordinanceOnly) && (isOrd || s.board != null)).map(forRule).map((s) => ({
    id: `org-${s.id}`, title: s.title, need: 'must', owner: s.owner, period: s.period,
    due: isOrd ? `의회 ${s.council}일 전${s.board != null ? ` (심의회 ${s.board ? s.board + '일 전' : '당일'})` : ''}` : `심의회 ${s.board ? s.board + '일 전' : '당일'}`,
    why: s.id === 'notice' && g('notice') ? g('notice').why : s.items[0],
    items: [...(s.id === 'notice' ? s.items : s.items.slice(1)), ...(extra[s.id] ?? [])],
    basis: [short],
  }));
  // 안의 문구로 판단한 점검(위임·과태료)은 1차 법제심사 앞에
  const checks = ['delegation', 'fine'].map(g).filter(Boolean);
  const at = stages.findIndex((s) => s.id === 'org-review1');
  stages.splice(at < 0 ? 0 : at, 0, ...checks);
  if (rules.approval?.rule) stages.find((s) => s.id === 'org-plan')?.items.push(rules.approval.rule);
  // 의회 제출 뒤의 보고·공포는 일반 절차 그대로
  return [...stages, ...['report', 'promulgate'].map(g).filter(Boolean)];
}
