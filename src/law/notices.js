/**
 * 입법예고 모아보기 — 전국 자치법규 입법예고를 자치법규정보시스템(ELIS)에서 받아 모아 둔다(2026. 12. 9.). AI는 쓰지 않는다.
 *
 * 받는 것: ELIS 입법예고 목록(전국, 한 쪽 20건) — 자치단체·제목·공고번호·공고일. 지난 한 달이 1,461건(2026. 12. 9. 실측).
 * 의견 마감일: ELIS 화면 본문에 “○○까지”가 있으면 그 날, 없으면 붙임 한글 파일(hwp·hwpx, 두 개까지)을 받아 읽고, 그래도 없으면
 *   공고일 + 20일로 짐작하고 ‘추정’으로 표시한다 — 「행정절차법」 제43조: 자치법규 입법예고기간은 특별한 사정이 없으면 20일 이상.
 *   기관 조례가 더 길게 정한 곳이 있어 실제 마감은 원문으로 확인하라고 화면에 안내한다.
 * 원문 주소: https://www.elis.go.kr/lgsltntc/lgsltNtcDtl?pbancSn=…&srchCtpvCd=…&srchSggCd=… (주소로 바로 열림, 2026. 12. 9. 확인)
 *
 * 저장: out/notices/notices.json — { updated, items: [...] }, 공고일이 120일 넘게 지난 것은 지운다. 이 PC 안에만.
 * 주민 연락처는 받지 않는다 — 알림은 구독 주소(RSS)와 달력(ics)으로, 받는 사람이 자기 앱에서 구독한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../config.js';
import { REGIONS } from './api.js';
import { elisRequest, elisText, elisEnabled, elisNoticeFile } from './elis.js';
import { extractBlocks } from '../extract/index.js';

const DIR = process.env.NOTICES_DIR ? path.resolve(process.env.NOTICES_DIR) : path.join(ROOT, 'out', 'notices');
const FILE = path.join(DIR, 'notices.json');
const KEEP_DAYS = 120;
const MIN_DAYS = 20;
const PAGE = 100; // 한 쪽 건수(화면의 ‘100건씩’) // 「행정절차법」 제43조 자치법규
const HOST = 'https://www.elis.go.kr';

// 날짜는 늘 한국 시각으로 센다 — 서버가 UTC여도 새벽 0~9시에 ‘오늘’이 어긋나지 않게(server.js 자동 받기와 같은 기준)
const ymd = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
const iso = (d) => ymd(new Date(d.getTime() + 9 * 3600e3));
const addDays = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return ymd(d); };
/** 있는 날인지 — 2027. 2. 30. 같은 날짜를 버린다 */
const realDate = (y, m, d) => { const t = new Date(Date.UTC(+y, +m - 1, +d)); return t.getUTCFullYear() === +y && t.getUTCMonth() === +m - 1 && t.getUTCDate() === +d; };
const strip = (s) => elisText(s).replace(/\s+/g, ' ').trim();

/** 자치단체 이름 → { sido: '대전', sigungu: '중구' | '' } (ELIS는 “대전광역시 중구”, 본청은 “대전광역시”) */
export function placeOf(org) {
  const t = String(org ?? '').trim();
  for (const [k, r] of Object.entries(REGIONS)) {
    if (t.startsWith(r.name)) return { sido: k, sigungu: t.slice(r.name.length).trim() };
  }
  // 옛 이름(강원도·전라북도·광주광역시·전라남도)으로 적힌 것
  const old = { 강원도: '강원', 전라북도: '전북', 광주광역시: '전남광주', 전라남도: '전남광주' };
  for (const [n, k] of Object.entries(old)) if (t.startsWith(n)) return { sido: k, sigungu: t.slice(n.length).trim() };
  return { sido: '', sigungu: '' };
}

/** 제목 → 종류 (조례·규칙·훈령·예규·기타) */
export function kindOf(title) {
  const t = String(title ?? '');
  // 괄호 밖 본제목이 “… 조례 일부개정조례안”·“… 조례안”이면 괄호 속 ‘시행규칙’(“(시행규칙 폐지 포함)”)보다 조례가 먼저(전반검토3 안티그래비티 22, 우리 판단)
  const main = t.replace(/\([^)]*\)/g, ' ');
  if (!/시행규칙/.test(main) && /조례\s*(?:(?:일부|전부)\s*)?개정\s*조례\s*안|조례\s*(?:\(\s*안\s*\)|안)/.test(main)) return '조례';
  // ‘○○ 조례 시행규칙안’·‘… 시행규칙(안)’은 규칙 — 이름에 ‘조례’가 들어 있어도 먼저 본다
  if (/시행규칙/.test(t)) return '규칙';
  if (/조례\s*(?:\S*안)/.test(t) || /조례안/.test(t)) return '조례';
  if (/규칙\s*(?:\S*안)/.test(t) || /규칙안/.test(t)) return '규칙';
  if (/훈령/.test(t)) return '훈령';
  if (/예규/.test(t)) return '예규';
  if (/조례/.test(t)) return '조례';
  if (/규칙/.test(t)) return '규칙';
  return '기타';
}

/** 목록 화면 HTML → 줄 */
export function parseNoticeList(html) {
  const rows = [];
  for (const m of String(html).matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
    const id = m[1].match(/fnSrchDtls\('(\d+)','(\d*)','(\d*)'\)/);
    if (!id) continue;
    const td = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => strip(x[1]));
    if (td.length < 3) continue;
    const [org, title, noticeNo, noticedAt] = td;
    rows.push({ id: `${id[1]}-${id[2]}-${id[3]}`, pbancSn: id[1], ctpv: id[2], sgg: id[3], org, title, noticeNo, noticedAt: (noticedAt ?? '').trim().replace(/^(\d{4})\s*[./]\s*(\d{1,2})\s*[./]\s*(\d{1,2}).*$/, (_, y, a, b) => `${y}-${a.padStart(2, '0')}-${b.padStart(2, '0')}`).slice(0, 10) });
  }
  const total = +(String(html).match(/총\s*(?:<[^>]*>\s*)*([\d,]+)/)?.[1] ?? '0').replace(/,/g, '');
  return { rows, total };
}

/**
 * 본문 글 → 의견 마감일(YYYY-MM-DD)
 *   읽는 꼴: “2026. 12. 28.까지”, “2026년 12월 28일(월)까지”, 기간 “2026. 12. 1. ~ 2026. 12. 18.”·“2026. 12. 1. ~ 12. 18.”
 *   고르는 순서: 바로 앞에 ‘의견·제출·예고기간’ 같은 말이 있는 날짜 → 없으면 첫 날짜.
 *   버리는 것: 없는 날(2월 30일), 공고일보다 앞선 날, 공고일에서 100일 넘게 뒤인 날(“효력은 2027. 12. 31.까지” 같은 다른 날짜)
 */
const DATE = String.raw`(\d{4})\s*(?:\.|년)\s*(\d{1,2})\s*(?:\.|월)\s*(\d{1,2})\s*(?:\.|일)?\s*(?:\([^)]{1,4}\)\s*)?(?:\d{1,2}\s*:\s*\d{2}\s*)?`;
const SHORT = String.raw`(?:(\d{4})\s*(?:\.|년)\s*)?(\d{1,2})\s*(?:\.|월)\s*(\d{1,2})\s*(?:\.|일)?\s*(?:\([^)]{1,4}\)\s*)?(?:\d{1,2}\s*:\s*\d{2}\s*)?`;
const OPINION = /의견|제출|예고\s*기간|입법\s*예고/;
export function deadlineIn(text, noticedAt = '') {
  // “2026-12-29까지”도 점으로 바꿔 읽는다(2026. 12. 23.)
  const t = String(text ?? '').replace(/\s+/g, ' ').replace(/(?<![\d-])(20\d{2})-(\d{1,2})-(\d{1,2})(?![\d-])/g, '$1. $2. $3.');
  const found = [];
  const add = (at, y, m, d) => {
    if (!realDate(y, m, d)) return;
    const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (noticedAt && (s < noticedAt || s > addDays(noticedAt, 100))) return;
    // 날짜 바로 앞 마디(앞 쉼표·마침표 뒤)에 ‘의견’이 있으면 가장 먼저, ‘제출·예고기간’이면 다음 — 같은 글의 설명회 신청일 같은 다른 기한을 고르지 않게(전반검토3 Codex 12)
    const before = t.slice(Math.max(0, at - 60), at);
    const clause = before.split(/[.,，、;]/).pop();
    const rank = /의견/.test(clause) ? 3 : OPINION.test(clause) ? 2 : OPINION.test(before) ? 1 : 0;
    found.push({ at, s, rank });
  };
  // ① “…까지”
  for (const m of t.matchAll(new RegExp(DATE + '까지', 'g'))) add(m.index, m[1], m[2], m[3]);
  // ② 기간 “시작 ~ 끝” — 끝에 해가 없으면 시작 해(끝 달이 더 작으면 다음 해)
  for (const m of t.matchAll(new RegExp(DATE + String.raw`[~∼～〜–-]\s*` + SHORT, 'g'))) {
    const y = m[4] ? +m[4] : +m[5] < +m[2] ? +m[1] + 1 : +m[1];
    add(m.index, y, m[5], m[6]);
  }
  found.sort((a, b) => b.rank - a.rank || a.at - b.at);
  return found[0]?.s ?? null;
}

/** 상세 화면의 붙임 [{ name, real }] — fnFileDown('보이는 이름','저장 이름') */
export const noticeFiles = (html) => [...String(html).matchAll(/fnFileDown\('([^']+)','([^']+)'\)/g)].map((m) => ({ name: m[1], real: m[2] }));

/** 한글 파일 → 글(문단과 표 칸) */
function hwpText(buf) {
  const { blocks } = extractBlocks(buf);
  return blocks.map((b) => (b.type === 'table' ? (b.rows ?? []).map((r) => r.map((c) => (Array.isArray(c) ? c.join('\n') : typeof c === 'string' ? c : c?.text ?? '')).join(' ')).join('\n') : b.text ?? '')).join('\n');
}

/** 원문 주소 */
export const noticeUrl = (x) => `${HOST}/lgsltntc/lgsltNtcDtl?pbancSn=${encodeURIComponent(x.pbancSn)}&srchCtpvCd=${encodeURIComponent(x.ctpv)}&srchSggCd=${encodeURIComponent(x.sgg)}`;

export function loadNotices(file = FILE) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { updated: null, items: [] }; }
}
function saveNotices(data, file = FILE) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}

/** 한 줄에 마감일·장소·종류를 붙인다 (마감일을 본문에서 못 찾으면 공고일 + 20일, estimated) */
function enrich(x) {
  const p = placeOf(x.org);
  const deadline = x.deadline ?? (x.noticedAt ? addDays(x.noticedAt, MIN_DAYS) : null);
  return { ...x, ...p, kind: kindOf(x.title), deadline, estimated: !x.deadline };
}

/**
 * 받아 오기 — 지난 days일 목록 전체(전국), 새로 본 예고는 본문을 열어 마감일을 찾는다(한 번에 detailMax건까지, 나머지는 다음 번에)
 * @param opts { days, detailMax, request(테스트용 흉내), now, log }
 */
export async function refreshNotices({ days = 45, detailMax = 200, request = elisRequest, download = elisNoticeFile, now = new Date(), log = () => {}, file = FILE } = {}) {
  if (!elisEnabled() && request === elisRequest) throw new Error('ELIS를 쓰지 않도록 설정되어 있습니다(ELIS=0)');
  const old = loadNotices(file);
  const byId = new Map(old.items.map((x) => [x.id, x]));
  const to = iso(now), from = addDays(to, -days);
  const form = (page) => ({ ctpvCd: '', sggCd: '', srchCtpvCd: '', srchSggCd: '', srchKwd: '', curPage: String(page), pageSize: String(PAGE), prmlgtYmdSt: from, prmlgtYmdEnd: to });
  let page = 1, pages = 1, got = 0, total = 0;
  do {
    // 빈 쪽이 오면(세션이 잠깐 끊긴 때 등) 한 번 더 받아 본다
    let got1 = parseNoticeList(await request('POST', '/lgsltntc/lgsltNtcList', form(page)));
    if (!got1.rows.length && page <= pages) got1 = parseNoticeList(await request('POST', '/lgsltntc/lgsltNtcList', form(page)));
    if (page === 1) { total = got1.total; pages = Math.min(100, Math.max(1, Math.ceil(total / PAGE))); if (!total && got1.rows.length >= PAGE) pages = 100; } // 총수를 못 읽었는데 한 쪽이 꽉 찼으면 빈 쪽까지
    for (const r of got1.rows) { byId.set(r.id, { ...(byId.get(r.id) ?? {}), ...r }); got++; }
    if (!got1.rows.length) { log(`입법예고 목록 ${page}쪽이 비어 그만 받습니다`); break; }
    page++;
  } while (page <= pages);
  // 하나도 못 받았으면 저장하지 않는다 — 받은 시각을 남기면 서버가 그날은 다시 받지 않아 하루 동안 새 예고가 빠진다
  if (!got) throw new Error('입법예고 목록을 받지 못했습니다(ELIS 응답이 비어 있음) — 다음 시각에 다시 받습니다');
  if (got < total) log(`입법예고 목록 ${total}건 가운데 ${got}건만 받았습니다`);
  log(`입법예고 목록 ${got}건 (${from} ~ ${to})`);
  // 본문 — 아직 열어 보지 않은(붙임을 읽기 전에 열어 마감일을 못 찾은 것 포함), 의견을 받고 있을 만한(공고 30일 안) 것만
  //   붙임 받기가 실패해 마감일을 못 찾은 것도 다시(세 번까지)
  const fresh = [...byId.values()].filter((x) => (!x.checked || (!x.deadline && (x.deadlineFrom === undefined || (x.attachFail > 0 && x.attachFail < 3)))) && x.noticedAt >= addDays(to, -30)).sort((a, b) => b.noticedAt.localeCompare(a.noticedAt)).slice(0, detailMax);
  for (const x of fresh) {
    try {
      const html = await request('POST', '/lgsltntc/lgsltNtcDtl', { pbancSn: x.pbancSn, srchCtpvCd: x.ctpv, srchSggCd: x.sgg, curPage: '1' });
      const text = elisText(html);
      const dept = text.match(/부서\s*\n(?:부서\s*\n)?([^\n]{2,40})/)?.[1]?.replace(/^부서\s*/, '').trim() || null;
      let deadline = deadlineIn(text, x.noticedAt), from = deadline ? 'body' : null, failed = false;
      // 본문에 없으면 붙임 한글 파일에서 — 입법예고문은 대부분 붙임에 “○○까지 의견 제출”이 있다
      for (const file of noticeFiles(html).filter((a) => /\.hwpx?$/i.test(a.name)).slice(0, 2)) {
        if (deadline) break;
        try { deadline = deadlineIn(hwpText(await download(file.name, file.real)), x.noticedAt); if (deadline) from = 'attach'; }
        catch (e) { failed = true; log(`붙임을 읽지 못함 ${file.name}: ${e.message}`); }
      }
      Object.assign(x, { checked: true, deadline: deadline ?? null, deadlineFrom: from, dept });
      if (!deadline && failed) x.attachFail = (x.attachFail ?? 0) + 1; else delete x.attachFail;
    } catch (e) { log(`본문을 읽지 못함 ${x.title}: ${e.message}`); }
  }
  const keep = addDays(to, -KEEP_DAYS);
  const items = [...byId.values()].filter((x) => x.noticedAt >= keep).sort((a, b) => b.noticedAt.localeCompare(a.noticedAt) || b.pbancSn - a.pbancSn);
  const data = { updated: new Date(now).toISOString(), items };
  saveNotices(data, file);
  return { count: items.length, fetched: got, detailed: fresh.length };
}

/**
 * 거르기 — { sido, sigungu, q(낱말, 띄어 쓰면 모두 들어간 것), status: 'open'|'closed'|'', kind }
 *   sigungu '본청'이면 시·도 본청만. 마감이 가까운 순(의견 받는 중), 지난 것은 최근 순
 */
export function queryNotices(data, { sido = '', sigungu = '', q = '', same = '', except = '', status = 'open', kind = '', today = iso(new Date()), limit = 300 } = {}) {
  const words = String(q).trim().split(/\s+/).filter(Boolean).map((w) => w.toLowerCase());
  const list = data.items.map(enrich).filter((x) => (!sido || x.sido === sido)
    && (!sigungu || (sigungu === '본청' ? !x.sigungu : x.sigungu === sigungu))
    && (!kind || x.kind === kind)
    && (!same || sameOrdinance(x, flat(same)))
    // 건강검진 보고서의 “다른 지자체 N곳” 링크 — 보고서가 뺀 우리 기관(exceptOrg)을 목록에서도 뺀다(전반검토3 안티그래비티 22)
    && (!except || x.org !== except)
    && words.every((w) => `${x.title} ${x.org}`.toLowerCase().includes(w))
    // 마감일을 모르는 줄(공고일이 비어 deadline null)은 ‘진행’ 쪽에 ‘마감일 미상’으로 둔다 — 진행·마감 어디에도 안 보이던 것(전반검토3 안티그래비티 22, 놓침 금지)
    && (status === 'open' ? !x.deadline || x.deadline >= today : status === 'closed' ? !!x.deadline && x.deadline < today : true));
  // 공고일이 빈 줄은 마감일도 없다(deadline null) — 정렬·남은 날 계산에서 오류가 나지 않게(미상은 진행 목록 맨 뒤)
  list.sort(status === 'open' ? (a, b) => String(a.deadline ?? '9999').localeCompare(String(b.deadline ?? '9999')) || String(b.noticedAt ?? '').localeCompare(String(a.noticedAt ?? '')) : (a, b) => String(b.noticedAt ?? '').localeCompare(String(a.noticedAt ?? '')));
  return list.slice(0, limit).map((x) => ({ ...x, url: noticeUrl(x), dday: x.deadline ? Math.round((new Date(x.deadline + 'T00:00:00Z') - new Date(today + 'T00:00:00Z')) / 864e5) : null }));
}

/** 시·도별 시·군·구 이름(자료에 있는 것만) — 화면의 고르기 칸 */
export function noticePlaces(data) {
  const m = {};
  for (const x of data.items) { const p = placeOf(x.org); if (!p.sido) continue; (m[p.sido] ??= new Set()); if (p.sigungu) m[p.sido].add(p.sigungu); }
  return Object.fromEntries(Object.keys(REGIONS).filter((k) => m[k]).map((k) => [k, [...m[k]].sort((a, b) => a.localeCompare(b, 'ko'))]));
}

const xml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** 구독 주소(RSS 2.0) */
export function noticesRss(list, { title, link }) {
  const items = list.slice(0, 300).map((x) => `<item><title>${xml(x.title)}</title><link>${xml(x.url)}</link><guid isPermaLink="false">elis-${xml(x.id)}</guid>${x.noticedAt ? `<pubDate>${new Date(x.noticedAt + 'T09:00:00+09:00').toUTCString()}</pubDate>` : ''}<description>${xml(`${x.org} · 공고 ${x.noticedAt || '미상'} · 의견 마감 ${x.deadline ? x.deadline + (x.estimated ? '(추정)' : '') : '미상'}`)}</description></item>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${xml(title)}</title><link>${xml(link)}</link><description>자치법규 입법예고 (자료: 자치법규정보시스템 ELIS, 법제비서)</description><language>ko</language>${items}</channel></rss>`;
}

/** 달력(ics) — 의견 마감일을 하루 일정으로 */
export function noticesIcs(list, { title }) {
  const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/[,;]/g, (c) => '\\' + c).replace(/\r?\n/g, '\\n');
  const d = (s) => s.replace(/-/g, '');
  const ev = list.filter((x) => x.deadline && x.noticedAt).slice(0, 2000).map((x) => ['BEGIN:VEVENT', `UID:elis-${x.id}@beopje-biseo`, `DTSTAMP:${d(x.noticedAt)}T000000Z`, `DTSTART;VALUE=DATE:${d(x.deadline)}`, `DTEND;VALUE=DATE:${d(addDays(x.deadline, 1))}`,
    `SUMMARY:${esc(`의견 마감${x.estimated ? '(추정)' : ''}: ${x.title}`)}`, `DESCRIPTION:${esc(`${x.org} · 공고 ${x.noticedAt}\n${x.url}`)}`, `URL:${x.url}`, 'END:VEVENT'].join('\r\n'));
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//beopje-biseo//notices//KO', `X-WR-CALNAME:${esc(title)}`, ...ev, 'END:VCALENDAR'].join('\r\n').split('\r\n').map(fold).join('\r\n') + '\r\n';
}
/** 달력 줄 접기(RFC 5545 3.1) — 75바이트가 넘으면 줄을 나누고 다음 줄을 빈칸으로 시작한다. 한글 한 글자(3바이트)를 가르지 않는다 */
function fold(line) {
  if (Buffer.byteLength(line) <= 75) return line;
  const out = [];
  let cur = '', n = 0, max = 75;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (n + b > max) { out.push(cur); cur = ''; n = 0; max = 74; }
    cur += ch; n += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

/* ── 같은 이름 자치법규의 다른 지자체 입법예고 ─────────────────────────────
 * 건강검진에서 고칠 곳이 나온 우리 조례·규칙과 이름이 같은(지자체 이름을 뗀) 자치법규를 다른 지자체가 최근 입법예고했는지 —
 * 같은 상위법 개정을 먼저 반영하는 곳의 예고문을 참고로 열어 보게 한다. 판정에는 쓰지 않는다(참고 연결) */
const flat = (s) => String(s ?? '').replace(/[\s「」『』"“”'‘’]/g, '');
/** 자치법규 이름에서 앞의 지자체 이름을 뗀 것(띄어쓰기·낫표 없이) — '대전광역시 중구 주차장 설치 및 관리 조례' → '주차장설치및관리조례' */
export function ordCore(name, org = '') {
  const n = flat(name);
  for (const head of [flat(org), flat(String(org).trim().split(/\s+/).at(-1))]) if (head && n.startsWith(head)) return n.slice(head.length);
  return n;
}
/** 예고 제목이 그 자치법규(core)를 고치는 것인지 — 제목에서 지자체 이름 바로 뒤나 맨 앞에 core가 와야 한다.
 *  ‘주차장 설치 및 관리 조례’가 ‘공영주차장 설치 및 관리 조례’나 ‘… 조례 시행규칙’ 예고에 걸리지 않게 */
export function sameOrdinance(x, core) {
  if (!core || core.length < 4) return false;
  const t = flat(x.title);
  const heads = [flat(x.org), flat(String(x.org ?? '').trim().split(/\s+/).at(-1)), ''];
  for (const head of heads) {
    if (head && !t.includes(head + core)) continue;
    const at = head ? t.indexOf(head + core) + head.length + core.length : t.startsWith(core) ? core.length : -1;
    if (at < 0) continue;
    if (!/시행규칙$/.test(core) && t.slice(at).startsWith('시행규칙')) continue;
    return true;
  }
  return false;
}
/** 이름 → { n: 예고한 다른 지자체 수, orgs, same(화면 주소의 same 값) } — 우리 기관(exceptOrg) 예고는 세지 않는다 */
export function noticeMatcher(data, { exceptOrg = '' } = {}) {
  const items = (data?.items ?? []).filter((x) => x.org !== exceptOrg);
  return (name, org = exceptOrg) => {
    const core = ordCore(name, org);
    if (core.length < 4) return null;
    const orgs = [...new Set(items.filter((x) => sameOrdinance(x, core)).map((x) => x.org))];
    // same는 화면에 그대로 보이므로 띄어쓰기를 살린 이름(지자체 이름만 뗌) — 거를 때는 띄어쓰기를 무시한다
    //   ordCore와 같은 규칙으로 뗀다(전체 이름 → 끝 낱말 ‘중구’ 순) — 다르게 떼면 보고서엔 1곳인데 링크는 0건이 된다
    const nm = String(name).trim(), o = String(org ?? '').trim();
    const head = [o, o.split(/\s+/).at(-1)].find((hd) => hd && nm.startsWith(hd));
    const label = head ? nm.slice(head.length).trim() : nm;
    return orgs.length ? { n: orgs.length, orgs, same: label || core, ...(exceptOrg ? { except: exceptOrg } : {}) } : null;
  };
}
