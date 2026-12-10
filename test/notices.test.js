// 입법예고 모아보기(2026. 12. 9.) — ELIS 목록 읽기, 마감일 찾기·추정, 거르기, 구독 주소·달력. 실제 ELIS는 부르지 않는다
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { zipBuffer } = await import('../src/hwpx/package.js');
const { ordCore, sameOrdinance, noticeMatcher } = await import('../src/law/notices.js');
const { groupHtml } = await import('../src/report/checkup-items-view.js');
const { parseNoticeList, deadlineIn, placeOf, kindOf, refreshNotices, loadNotices, queryNotices, noticePlaces, noticesRss, noticesIcs, noticeUrl } = await import('../src/law/notices.js');

const row = (sn, c, s, org, title, no, day) => `<tr><td>${org}</td><td><a href="#" onclick="fnSrchDtls('${sn}','${c}','${s}')">${title}</a></td><td>${no}</td><td>${day}</td></tr>`;
const LIST = `<p>총 <strong>3</strong>건</p><table>${[
  row('839', '30', '170', '대전광역시 서구', '「대전광역시 서구 후생복지에 관한 조례」 일부개정조례안 입법예고', '서구 공고 제2026-2202호', '2026-12-08'),
  row('1588', '30', '000', '대전광역시', '대전광역시 지방공무원 인사 규칙 일부개정규칙안 입법예고', '대전광역시 입법예고 제2026-76호', '2026-12-04'),
  row('901', '30', '140', '대전광역시 중구', '대전광역시 중구 주차장 설치 및 관리 조례 일부개정조례안 입법예고', '중구 공고 제2026-1000호', '2026-11-01'),
].join('')}</table>`;

test('목록 읽기·장소·종류', () => {
  const { rows, total } = parseNoticeList(LIST);
  assert.equal(total, 3);
  assert.equal(rows.length, 3);
  assert.deepEqual([rows[0].id, rows[0].org, rows[0].noticedAt], ['839-30-170', '대전광역시 서구', '2026-12-08']);
  assert.deepEqual(placeOf('대전광역시 중구'), { sido: '대전', sigungu: '중구' });
  assert.deepEqual(placeOf('대전광역시'), { sido: '대전', sigungu: '' });
  assert.equal(placeOf('전라남도 순천시').sido, '전남광주');
  assert.equal(kindOf(rows[0].title), '조례');
  assert.equal(kindOf(rows[1].title), '규칙');
  assert.equal(kindOf('○○ 복무 규정 일부개정훈령안 입법예고'), '훈령');
  assert.match(noticeUrl(rows[0]), /lgsltNtcDtl\?pbancSn=839&srchCtpvCd=30&srchSggCd=170$/);
});

test('마감일: 본문의 “까지”, 공고일보다 앞선 날짜는 버림', () => {
  assert.equal(deadlineIn('의견이 있는 분은 2026. 12. 28.까지 제출', '2026-12-08'), '2026-12-28');
  assert.equal(deadlineIn('2026년 12월 30일(수)까지 의견서를 제출', '2026-12-08'), '2026-12-30');
  assert.equal(deadlineIn('2025. 1. 1.까지 시행한 … 2026. 12. 28.까지', '2026-12-08'), '2026-12-28');
  assert.equal(deadlineIn('다음과 같이 공고합니다.', '2026-12-08'), null);
});

test('받아 오기(흉내) → 거르기·마감 추정·구독 주소·달력', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'notices-')), 'n.json');
  const asked = [];
  const request = async (method, p, form) => {
    asked.push(p);
    if (p.endsWith('lgsltNtcList')) return form.curPage === '1' ? LIST : '<table></table>';
    if (form.pbancSn === '1588') return `<a onclick="fnFileDown('(입법예고)인사 규칙.hwpx','6110000_인사_1.hwpx');">붙임</a>`;
    return form.pbancSn === '839' ? '<div>부서</div><div>운영지원과</div><p>2026. 12. 28.까지 의견 제출</p>' : '<p>다음과 같이 공고합니다.</p>';
  };
  // 붙임 한글 파일(흉내) — 본청 예고는 본문에 마감일이 없고 붙임에만 있다
  // 입법예고문 서식은 대개 표 한 칸 안에 글이 다 들어 있다
  const section = '<hs:sec><hp:p><hp:run><hp:tbl><hp:tr><hp:tc><hp:subList><hp:p><hp:run><hp:t>의견이 있는 분은 2026년 12월 26일까지 의견서를 제출하여 주시기 바랍니다.</hp:t></hp:run></hp:p></hp:subList></hp:tc></hp:tr></hp:tbl></hp:run></hp:p></hs:sec>';
  const download = async (name, real) => { asked.push(real); return zipBuffer([{ name: 'mimetype', data: Buffer.from('application/hwp+zip') }, { name: 'Contents/section0.xml', data: Buffer.from(section) }]); };
  const r = await refreshNotices({ request, download, file, now: new Date('2026-12-09T10:00:00+09:00') });
  assert.equal(r.count, 3);
  const data = loadNotices(file);
  const open = queryNotices(data, { sido: '대전', today: '2026-12-09' });
  // 서구(본문 마감 12. 28.)와 본청(붙임 마감 12. 26.) — 마감이 가까운 순. 11. 1. 중구는 마감 지남
  assert.deepEqual(open.map((x) => [x.org, x.deadline, x.estimated]), [['대전광역시', '2026-12-26', false], ['대전광역시 서구', '2026-12-28', false]]);
  assert.equal(open[0].dday, 17);
  assert.ok(asked.includes('6110000_인사_1.hwpx'));
  assert.equal(data.items.find((x) => x.pbancSn === '1588').deadlineFrom, 'attach');
  assert.deepEqual(queryNotices(data, { sido: '대전', sigungu: '본청', today: '2026-12-09' }).map((x) => x.org), ['대전광역시']);
  assert.deepEqual(queryNotices(data, { q: '주차장', status: 'closed', today: '2026-12-09' }).map((x) => [x.sigungu, x.estimated]), [['중구', true]]);
  assert.deepEqual(queryNotices(data, { kind: '규칙', status: '', today: '2026-12-09' }).length, 1);
  assert.deepEqual(noticePlaces(data), { 대전: ['서구', '중구'] });
  const rss = noticesRss(open, { title: '입법예고 대전', link: 'http://x/notices.html' });
  assert.match(rss, /<rss version="2.0">[\s\S]*<item><title>대전광역시 지방공무원 인사 규칙/);
  assert.match(rss, /의견 마감 2026-12-26/);
  const ics = noticesIcs(open, { title: '입법예고 대전' });
  assert.match(ics, /BEGIN:VCALENDAR[\s\S]*DTSTART;VALUE=DATE:20261226[\s\S]*END:VCALENDAR/);
});

test('같은 이름 자치법규의 다른 지자체 예고 — 이름 앞 지자체를 떼고, 더 긴 이름·시행규칙에는 걸지 않음', () => {
  assert.equal(ordCore('대전광역시 중구 주차장 설치 및 관리 조례', '대전광역시 중구'), '주차장설치및관리조례');
  const core = '주차장설치및관리조례';
  const n = (org, title) => ({ org, title });
  assert.ok(sameOrdinance(n('강원특별자치도 원주시', '원주시 주차장 설치 및 관리 조례 일부개정조례안 입법예고'), core));
  assert.ok(sameOrdinance(n('경기도 안성시', '「안성시 주차장 설치 및 관리조례」 일부개정조례안 입법예고'), core));
  assert.ok(sameOrdinance(n('부산광역시 북구', '「부산광역시 북구 주차장 설치 및 관리 조례」 일부개정조례안'), core));
  assert.ok(!sameOrdinance(n('부산광역시 북구', '부산광역시 북구 공영주차장 설치 및 관리 조례 일부개정조례안'), core));
  assert.ok(!sameOrdinance(n('부산광역시 북구', '부산광역시 북구 주차장 설치 및 관리 조례 시행규칙 일부개정규칙안'), core));
  assert.ok(sameOrdinance(n('부산광역시 북구', '부산광역시 북구 주차장 설치 및 관리 조례 시행규칙 일부개정규칙안'), core + '시행규칙'));
  const data = { items: [
    n('강원특별자치도 원주시', '원주시 주차장 설치 및 관리 조례 일부개정조례안 입법예고'),
    n('경기도 안성시', '「안성시 주차장 설치 및 관리조례」 일부개정조례안 입법예고'),
    n('경기도 안성시', '「안성시 주차장 설치 및 관리조례」 일부개정조례안 입법예고(추가공고)'),
    n('대전광역시 중구', '대전광역시 중구 주차장 설치 및 관리 조례 일부개정조례안 입법예고'),
  ] };
  const m = noticeMatcher(data, { exceptOrg: '대전광역시 중구' })('대전광역시 중구 주차장 설치 및 관리 조례');
  assert.deepEqual([m.n, m.orgs, m.same], [2, ['강원특별자치도 원주시', '경기도 안성시'], '주차장 설치 및 관리 조례']);
  assert.equal(noticeMatcher(data, { exceptOrg: '대전광역시 중구' })('대전광역시 중구 청년 기본 조례'), null);
  const html = groupHtml({ key: 'o1', kind: '조례', name: '대전광역시 중구 주차장 설치 및 관리 조례', n: 1, items: [], notices: { ...m, href: '/notices.html?same=' + encodeURIComponent(core) + '&status=all' } });
  assert.match(html, /다른 지자체 2곳이 같은 이름의 자치법규를 최근 입법예고했습니다\(강원특별자치도 원주시, 경기도 안성시\)/);
  assert.match(html, /href="\/notices.html\?same=/);
});

test('입법예고 거르기 — same(같은 이름)과 status 전체', () => {
  const data = { items: [
    { id: '1', org: '경기도 안성시', title: '「안성시 주차장 설치 및 관리조례」 일부개정조례안 입법예고', noticedAt: '2026-11-01' },
    { id: '2', org: '경기도 안성시', title: '안성시 공영주차장 설치 및 관리 조례 일부개정조례안 입법예고', noticedAt: '2026-11-02' },
  ] };
  assert.deepEqual(queryNotices(data, { same: '주차장 설치 및 관리 조례', status: 'all', today: '2026-12-10' }).map((x) => x.id), ['1']);
});

// 2026. 12. 11. 교차 검수(코덱스·클로드)에서 나온 것 — 재현한 예를 그대로 시험으로
test('마감일: 의견 문장 근처 날짜 먼저, 기간(~) 꼴, 없는 날·너무 먼 날 버림', () => {
  // 다른 날짜(효력)가 앞에 있어도 의견 제출 날짜를 고른다
  assert.equal(deadlineIn('이 조례의 효력은 2026. 12. 20.까지로 한다. 의견은 2026. 12. 28.까지 제출', '2026-12-08'), '2026-12-28');
  assert.equal(deadlineIn('효력은 2027. 12. 31.까지 … 의견은 2026. 12. 28.까지', '2026-12-08'), '2026-12-28');
  // 기간 꼴 — 끝에 해가 없으면 시작 해, 해를 넘기면 다음 해
  assert.equal(deadlineIn('의견제출기간: 2026. 12. 1. ~ 12. 18.', '2026-12-01'), '2026-12-18');
  assert.equal(deadlineIn('예고기간 : 2026. 12. 15. ~ 2027. 1. 5.', '2026-12-15'), '2027-01-05');
  assert.equal(deadlineIn('예고기간 : 2026. 12. 15.(화) ～ 1. 4.(월)', '2026-12-15'), '2027-01-04');
  // 없는 날은 버린다
  assert.equal(deadlineIn('의견은 2027. 2. 30.까지', '2027-02-01'), null);
  // 근처에 의견 말이 없어도 날짜가 하나면 그 날(놓치지 않게)
  assert.equal(deadlineIn('2026. 12. 28.까지 보내 주십시오', '2026-12-08'), '2026-12-28');
});

test('종류: 조례 시행규칙(안)은 규칙', () => {
  assert.equal(kindOf('대전광역시 주차장 설치 및 관리 조례 시행규칙안 입법예고'), '규칙');
  assert.equal(kindOf('대전광역시 주차장 설치 및 관리 조례 시행규칙(안) 입법예고'), '규칙');
  assert.equal(kindOf('대전광역시 주차장 설치 및 관리 조례 일부개정조례안 입법예고'), '조례');
});

test('같은 이름 링크 — 이름이 ‘중구 …’로 시작해도 건수와 링크가 같은 결과', () => {
  const data = { items: [{ id: '7', org: '부산광역시 중구', title: '부산광역시 중구 주차장 설치 및 관리 조례 일부개정조례안 입법예고', noticedAt: '2026-12-01' }] };
  const m = noticeMatcher(data, { exceptOrg: '대전광역시 중구' })('중구 주차장 설치 및 관리 조례', '대전광역시 중구');
  assert.equal(m.n, 1);
  assert.equal(m.same, '주차장 설치 및 관리 조례');
  assert.deepEqual(queryNotices(data, { same: m.same, status: 'all', today: '2026-12-10' }).map((x) => x.id), ['7']);
});

test('공고일 빈 줄 — 남은 날은 비우고, 달력은 그 줄을 빼고 만든다. 긴 줄은 75바이트로 접는다', () => {
  const data = { items: [
    { id: '1', pbancSn: '1', ctpv: '30', sgg: '000', org: '대전광역시', title: '공고일 없는 예고', noticedAt: '' },
    { id: '2', pbancSn: '2', ctpv: '30', sgg: '000', org: '대전광역시', title: '대전광역시 '.repeat(10) + '아주 긴 제목의 조례 일부개정조례안 입법예고', noticedAt: '2026-12-01', deadline: '2026-12-21' },
  ] };
  const list = queryNotices(data, { status: 'all', today: '2026-12-10' });
  assert.equal(list.find((x) => x.id === '1').dday, null);
  const ics = noticesIcs(list, { title: '입법예고' });
  assert.ok(!/공고일 없는 예고/.test(ics));
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.match(ics.replace(/\r\n /g, ''), /SUMMARY:의견 마감: 대전광역시 대전광역시/);
  assert.match(noticesRss(list, { title: 't', link: 'http://x' }), /의견 마감 미상/);
});

test('받아 오기 — 목록을 하나도 못 받으면 저장하지 않음, 붙임 실패는 다음에 다시 읽음', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'notices-')), 'n.json');
  await assert.rejects(refreshNotices({ request: async () => '<table></table>', download: async () => Buffer.alloc(0), file }), /받지 못했습니다/);
  assert.equal(loadNotices(file).updated, null);
  const one = `<p>총 1건</p><table>${row('5', '30', '000', '대전광역시', '대전광역시 ○○ 조례 일부개정조례안 입법예고', '제1호', '2026-12-08')}</table>`;
  let fail = true, downloads = 0;
  const request = async (m, p) => (p.endsWith('lgsltNtcList') ? one : `<a onclick="fnFileDown('예고문.hwpx','a.hwpx');">붙임</a>`);
  const section = '<hs:sec><hp:p><hp:run><hp:t>의견은 2026. 12. 28.까지 제출</hp:t></hp:run></hp:p></hs:sec>';
  const download = async () => { downloads++; if (fail) throw new Error('끊김'); return zipBuffer([{ name: 'mimetype', data: Buffer.from('application/hwp+zip') }, { name: 'Contents/section0.xml', data: Buffer.from(section) }]); };
  const now = new Date('2026-12-09T10:00:00+09:00');
  await refreshNotices({ request, download, file, now });
  assert.equal(loadNotices(file).items[0].deadline, null);
  assert.equal(loadNotices(file).items[0].attachFail, 1);
  fail = false;
  await refreshNotices({ request, download, file, now });
  const x = loadNotices(file).items[0];
  assert.deepEqual([x.deadline, x.deadlineFrom, x.attachFail, downloads], ['2026-12-28', 'attach', undefined, 2]);
});

test('날짜는 한국 시각 — UTC 새벽(한국 오전)에도 오늘이 하루 밀리지 않음', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'notices-')), 'n.json');
  const forms = [];
  const one = `<p>총 1건</p><table>${row('5', '30', '000', '대전광역시', '대전광역시 ○○ 조례 일부개정조례안 입법예고', '제1호', '2026-12-08')}</table>`;
  await refreshNotices({ request: async (m, p, f) => { if (p.endsWith('lgsltNtcList')) { forms.push(f); return one; } return '<p>없음</p>'; }, file, now: new Date('2026-12-09T23:30:00Z') });
  assert.equal(forms[0].prmlgtYmdEnd, '2026-12-10'); // UTC 12. 9. 23:30 = 한국 12. 10. 08:30
});
