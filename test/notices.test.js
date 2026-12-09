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
