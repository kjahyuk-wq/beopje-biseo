// 법제처가 IP 미등록 등으로 "사용자 정보 검증에 실패"를 돌려주면 저장본에 남기지 않는다
// (2026. 12. 2. — 이 응답을 정상으로 저장해 서울 자치법규 목록이 0건으로 굳은 사고)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'law-auth-'));
process.env.LAW_CACHE_DIR = dir;
process.env.LAW_OC = 'test';
let calls = 0;
globalThis.fetch = async () => {
  calls++;
  return new Response(JSON.stringify({ result: '사용자 정보 검증에 실패하였습니다.', msg: 'OPEN API 호출 시 사용자 검증을 위하여 정확한 서버장비의 IP주소 및 도메인주소를 등록해 주세요.' }), { status: 200 });
};
const api = await import('../src/law/api.js');

test('검증 실패 응답은 오류로 알리고 저장하지 않는다', async () => {
  await assert.rejects(() => api.searchOrdinanceByTitle('주차장', { region: '서울' }), /검증에 실패|인증/);
  const saved = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.equal(saved.filter((f) => fs.readFileSync(path.join(dir, f), 'utf8').includes('검증에 실패')).length, 0, '실패 응답이 저장본에 남으면 안 된다');
  assert.ok(calls >= 1);
});
