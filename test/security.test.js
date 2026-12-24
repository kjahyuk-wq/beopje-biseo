// 관리자 보안 — IP 제한·2단계 인증·접속 기록 (서버 없이)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseAllow, ipAllowed, base32Encode, base32Decode, totp, totpOk, newOtpSecret, accessLine, shouldLog, writeAccess, pruneAccess, requestAllowed } from '../src/security.js';
import { login, adminOf } from '../src/admin.js';

test('IP 제한: 목록이 비면 어디서나, 적으면 그 주소·대역과 이 PC만', () => {
  assert.equal(ipAllowed('10.1.2.3', ''), true);
  const list = '192.0.2.73, 198.51.100.0/24';
  assert.equal(ipAllowed('192.0.2.73', list), true);
  assert.equal(ipAllowed('::ffff:192.0.2.73', list), true); // IPv6 꼴로 온 IPv4
  assert.equal(ipAllowed('198.51.100.200', list), true);
  assert.equal(ipAllowed('198.51.101.1', list), false);
  assert.equal(ipAllowed('192.0.2.74', list), false);
  assert.equal(ipAllowed('127.0.0.1', list), true);
  assert.equal(ipAllowed('::1', list), true);
  assert.equal(ipAllowed(undefined, list), false);
  assert.deepEqual(parseAllow('10.0.0.0/33, 이상한값, 300.1.1.1').errors, ['10.0.0.0/33', '이상한값', '300.1.1.1']);
});

test('2단계 인증: RFC 6238 시험값과 같은 숫자, 앞뒤 30초까지, 같은 숫자는 한 번만', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  assert.equal(secret, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.deepEqual(base32Decode(secret), Buffer.from('12345678901234567890'));
  assert.equal(totp(secret, 59_000), '287082'); // RFC 6238 부록 B (94287082의 끝 6자리)
  assert.equal(totp(secret, 1111111109_000), '081804');
  const s2 = newOtpSecret().secret;
  const now = Date.now();
  assert.equal(totpOk(s2, 'abc'), false);
  assert.equal(totpOk(s2, totp(s2, now - 30_000), now), true); // 휴대폰 시계가 30초 늦어도
  assert.equal(totpOk(s2, totp(s2, now - 30_000), now), false); // 같은 숫자 다시 쓰기
  assert.equal(totpOk(s2, totp(s2, now - 90_000), now), false); // 너무 옛 숫자
  assert.throws(() => totp('짧음'));
});

test('관리자 로그인: 허용 안 된 PC는 거절, 2단계 인증을 켜면 숫자까지 맞아야 열림', () => {
  const keep = { ...process.env };
  try {
    process.env.ADMIN_KEY = '시험용-운영자-암호';
    process.env.ADMIN_ALLOW_IPS = '10.0.0.5';
    delete process.env.ADMIN_OTP_SECRET;
    assert.match(login('시험용-운영자-암호', '총괄', '10.0.0.9').error, /이 컴퓨터에서는/);
    const ok = login('시험용-운영자-암호', '총괄', '10.0.0.5');
    assert.ok(ok.token);
    // 열쇠를 받아도 다른 PC에서 쓰면 막힘
    assert.equal(adminOf({ headers: { 'x-admin-token': ok.token }, socket: { remoteAddress: '10.0.0.9' } }), null);
    assert.equal(adminOf({ headers: { 'x-admin-token': ok.token }, socket: { remoteAddress: '10.0.0.5' } }).who, '총괄');

    const { secret } = newOtpSecret();
    process.env.ADMIN_OTP_SECRET = secret;
    assert.match(login('시험용-운영자-암호', '총괄', '10.0.0.5').error, /인증 앱/);
    assert.match(login('시험용-운영자-암호', '총괄', '10.0.0.5', null, '000000').error, /인증 앱/);
    assert.ok(login('시험용-운영자-암호', '총괄', '10.0.0.5', null, totp(secret)).token);
    assert.match(login('틀린 암호', '총괄', '10.0.0.5', null, totp(secret, Date.now() + 30_000)).error, /맞지 않습니다/); // 숫자가 맞아도 암호가 틀리면
  } finally {
    for (const k of ['ADMIN_KEY', 'ADMIN_ALLOW_IPS', 'ADMIN_OTP_SECRET']) { if (k in keep) process.env[k] = keep[k]; else delete process.env[k]; }
  }
});

test('접속 기록: 검색어·본문은 남기지 않고, 13개월 지난 달 파일만 지움', () => {
  const line = JSON.parse(accessLine({ at: new Date('2026-12-10T01:00:00Z'), ip: '::ffff:10.0.0.5', method: 'GET', url: '/api/law?q=%EB%B9%84%EB%B0%80', status: 200, admin: '총괄' }));
  assert.deepEqual(line, { at: '2026-12-10T01:00:00.000Z', ip: '10.0.0.5', method: 'GET', path: '/api/law', status: 200, admin: '총괄' });
  assert.equal(shouldLog('/app.js?v=3'), false);
  assert.equal(shouldLog('/api/status'), true);
  assert.equal(shouldLog('/'), true);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'access-'));
  try {
    writeAccess(dir, { at: new Date('2026-12-09T16:00:00Z'), ip: '10.0.0.5', method: 'GET', url: '/', status: 200 }); // 한국 시각 12. 10.
    assert.ok(fs.existsSync(path.join(dir, 'access-2026-12.log')));
    for (const m of ['2025-11', '2025-12', '2026-01']) fs.writeFileSync(path.join(dir, `access-${m}.log`), '');
    fs.writeFileSync(path.join(dir, '다른파일.txt'), '');
    const gone = pruneAccess(dir, 13, new Date('2026-12-10T00:00:00Z'));
    assert.deepEqual(gone, ['access-2025-11.log']); // 2025. 12.부터 13개월은 남김
    // 3개월로 적어도 12개월은 남김 (2026. 1. 파일은 그대로)
    assert.deepEqual(pruneAccess(dir, 3, new Date('2026-12-10T00:00:00Z')), ['access-2025-12.log']);
    assert.ok(fs.existsSync(path.join(dir, 'access-2026-01.log')));
    assert.ok(fs.existsSync(path.join(dir, '다른파일.txt')));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('관리용 PC 제한은 같은 PC의 중계 서버를 거친 요청에도 듣는다 — 중계 서버가 적어 준 주소로 본다', () => {
  const ok = (headers, ip = '127.0.0.1') => requestAllowed({ headers, socket: { remoteAddress: ip } }, '10.0.0.5');
  assert.equal(ok({}), true, '이 PC에서 바로');
  assert.equal(ok({ 'x-forwarded-for': '10.0.0.9' }), false);
  assert.equal(ok({ 'x-forwarded-for': '10.0.0.9' }, '::ffff:127.0.0.1'), false);
  assert.equal(ok({ 'x-forwarded-for': '10.0.0.5' }), true);
  assert.equal(ok({ 'x-forwarded-for': '10.0.0.5, 10.0.0.9' }), false, '앞 값은 보낸 쪽이 꾸밀 수 있다');
  assert.equal(ok({ 'x-real-ip': '10.0.0.9' }), false);
  assert.equal(ok({ 'x-forwarded-for': '10.0.0.5', 'x-real-ip': '10.0.0.9' }), false);
  assert.equal(ok({ forwarded: 'for=10.0.0.9;proto=https' }), false);
  assert.equal(ok({ forwarded: 'for="10.0.0.5:4711";proto=https' }), true);
  assert.equal(ok({ 'x-forwarded-for': '' }), false, '주소를 못 읽으면 막는다');
  assert.equal(ok({ 'x-forwarded-for': '10.0.0.5' }, '10.0.0.9'), false, '다른 PC가 머리말을 꾸며도 접속 주소로 본다');
  assert.equal(requestAllowed({ headers: { 'x-forwarded-for': '10.0.0.9' }, socket: { remoteAddress: '127.0.0.1' } }, ''), true, '목록이 비면 어디서나');
});
