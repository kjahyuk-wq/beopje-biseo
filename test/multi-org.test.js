// 여러 기관이 한 서버를 함께 쓸 때 — 요청별 기관·담당자, 기관별 설정·암호 (임시 설정 파일로)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'org-settings-')), 'org-settings.json');
process.env.ORG_SETTINGS_FILE = tmp; // admin.js를 부르기 전에 (정적 import는 먼저 실행되므로 아래에서 동적으로)
process.env.ADMIN_KEY = 'operator-test-key';
const admin = await import('../src/admin.js');
const { runWithContext } = await import('../src/context.js');
const { getHome, resolveHome } = await import('../src/home.js');
const { loadAuthor } = await import('../src/opinion/index.js');
const { loadOrgProcedure } = await import('../src/procedure/org-rules.js');
const { buildNotice } = await import('../src/notice/index.js');

test('여러 기관: 요청마다 그 사람의 기관·담당자로 (요청 밖은 대전 기본값)', () => {
  assert.equal(getHome().org, '대전광역시');
  runWithContext({ home: resolveHome('경기도 수원시'), author: { name: '홍길동', dept: '법무과' } }, () => {
    assert.equal(getHome().org, '경기도 수원시');
    const a = loadAuthor();
    assert.equal(a.name, '홍길동');
    assert.equal(a.org, '경기도 수원시'); // 비운 칸은 그 기관 기본값
  });
  // xxx로 채운 칸은 자리표시 — 비운 칸처럼 기관 기본값 (검토의견서 파일 이름에 xxx가 찍히던 것)
  runWithContext({ home: resolveHome('경기도 수원시'), author: { org: 'xxxxxxxxxx', dept: '법무과' } }, () => {
    assert.equal(loadAuthor().org, '경기도 수원시');
    assert.equal(loadAuthor().dept, '법무과');
  });
  // 담당자를 보내지 않은 요청은 서버 주인의 정보 대신 빈 기본값
  runWithContext({ home: null, author: null }, () => assert.equal(loadAuthor().missing, 'screen'));
});

test('여러 기관: 설정은 기관마다 따로 — 대전 공고번호·절차가 광주에 섞이지 않음', () => {
  admin.saveOrg('경기도 수원시', { noticeHead: '수원시 입법예고', legalReviewer: '법무담당관' }, { who: '시험', what: '기본값' });
  const proc = admin.checkProcedure({ source: '수원 안내', stages: [{ title: '사전심사', council: 100 }], schedule: { rows: [{ board: '2026-12-01' }] } }, '경기도 수원시').value;
  admin.saveOrg('경기도 수원시', { procedure: proc }, { who: '시험', what: '절차' });
  assert.equal(loadOrgProcedure('경기도 수원시').source, '수원 안내');
  assert.equal(loadOrgProcedure('경기도 수원시').legalReviewer, '법무담당관');
  assert.match(loadOrgProcedure('대전광역시').source, /대전광역시 법무담당관/); // 대전은 기관 파일 그대로
  const n = (org) => buildNotice({ lawName: `${org} 가 조례`, billTitle: `${org} 가 조례 일부개정조례안`, org, reason: '가', mainPoints: [] }).numberLine;
  assert.match(n('경기도 수원시'), /^수원시 입법예고 제/);
  assert.match(n('대전광역시'), /^대전광역시 입법예고 제/);
  assert.equal(admin.orgSettings().audit[0].org, '경기도 수원시');
});

test('여러 기관: 기관 암호는 그 기관만, 운영자 암호는 모두 — 암호는 그대로 저장하지 않음', () => {
  admin.setOrgKey('경기도 수원시', 'suwon-pass-1', { who: '운영자' });
  assert.ok(!fs.readFileSync(tmp, 'utf8').includes('suwon-pass-1'));
  const g = admin.login('suwon-pass-1', '수원 담당', 'ip-a', '경기도 수원시');
  assert.equal(g.role, 'org');
  assert.equal(g.org, '경기도 수원시');
  assert.equal(admin.login('suwon-pass-1', '수원 담당', 'ip-a', '대전광역시').error, '관리자 암호가 맞지 않습니다.'); // 다른 기관 이름으로는 안 됨
  const o = admin.login('operator-test-key', '운영', 'ip-b', '대전광역시');
  assert.equal(o.role, 'operator');
  const ses = { role: 'org', org: '경기도 수원시' };
  assert.equal(admin.canEditOrg(ses, '경기도 수원시'), true);
  assert.equal(admin.canEditOrg(ses, '대전광역시'), false);
  assert.equal(admin.canEditOrg({ role: 'operator' }, '대전광역시'), true);
  assert.deepEqual(admin.keyedOrgs(), ['경기도 수원시']);
});

test('여러 기관: 기관 암호를 바꾸거나 지우면 옛 암호로 열어 둔 그 기관 관리자만 끊긴다', () => {
  const who = (r) => admin.adminOf({ headers: { 'x-admin-token': r.token }, socket: { remoteAddress: '127.0.0.1' } })?.role ?? null;
  const [org, other] = ['경기도 수원시', '대전광역시 중구'];
  admin.setOrgKey(org, 'suwon-pass-1', { who: '운영자' });
  admin.setOrgKey(other, 'junggu-pass-1', { who: '운영자' });
  const op = admin.login('operator-test-key', '운영', 'ip-c', org);
  const a = admin.login('suwon-pass-1', '수원 담당', 'ip-c', org), b = admin.login('junggu-pass-1', '중구 담당', 'ip-c', other);
  assert.deepEqual([who(op), who(a), who(b)], ['operator', 'org', 'org']);
  admin.setOrgKey(org, 'suwon-pass-2', { who: '운영자' });
  assert.deepEqual([who(op), who(a), who(b)], ['operator', null, 'org']);
  const a2 = admin.login('suwon-pass-2', '수원 담당', 'ip-c', org);
  assert.equal(who(a2), 'org');
  admin.setOrgKey(org, null, { who: '운영자' });
  assert.equal(who(a2), null);
  admin.setOrgKey(other, null, { who: '운영자' });
});

test('여러 기관: 예전(기관 하나) 설정 파일은 단독 설치로 옮겨 읽는다', () => {
  fs.writeFileSync(tmp, JSON.stringify({ org: '대전광역시', noticeHead: '대전광역시 입법예고', procedure: { org: '대전광역시', source: '옛 절차', stages: [] } }));
  const s = admin.orgSettings();
  assert.equal(s.single, '대전광역시');
  assert.equal(s.orgs['대전광역시'].noticeHead, '대전광역시 입법예고');
  assert.equal(s.orgs['대전광역시'].procedure.source, '옛 절차');
  assert.equal(getHome().org, '대전광역시');
  assert.equal(getHome().fixed, true);
  // 단독 설치면 요청이 다른 기관을 보내도 그 기관
  runWithContext({ home: resolveHome('경기도 수원시'), author: null }, () => assert.equal(getHome().org, '대전광역시'));
  fs.rmSync(tmp, { force: true });
});
