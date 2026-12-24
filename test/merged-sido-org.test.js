// 전남광주통합특별시 — 새 기관코드(6130000)로 찾아 제명에 기관명이 없는 조례도 빠뜨리지 않는다(2026. 12. 23. 28곳에서 241건을 놓치던 것)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.LAW_CACHE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'merged-org-'));
process.env.LAW_OC = 'test';
const { listOrgOrdinances, isMerging, REGIONS } = await import('../src/law/api.js');
const { resolveHome } = await import('../src/home.js');

test('목포시 — 기관코드로 한 번에 받아 이름에 “목포시”가 없는 조례도 들어온다', async () => {
  const asked = [], old = globalThis.fetch;
  const row = (no, name, org) => ({ 자치법규일련번호: String(no), 자치법규ID: String(no), 자치법규명: name, 자치법규종류: '조례', 지자체기관명: org, 시행일자: '20260101' });
  globalThis.fetch = async (u) => {
    asked.push(new URL(u).searchParams);
    return new Response(JSON.stringify({ OrdinSearch: { totalCnt: '3', law: [
      row(1, '목포시 주차장 조례', '전남광주통합특별시 목포시'),
      row(2, '재단법인 목포국제축구센터 설립 및 운영 지원 조례', '전남광주통합특별시 목포시'),
      row(3, '여수시 주차장 조례', '전남광주통합특별시 여수시')] } }), { status: 200 });
  };
  try {
    const list = await listOrgOrdinances('전남광주통합특별시 목포시', '전남광주');
    assert.deepEqual(list.map((x) => x.mst), ['1', '2']);
    assert.deepEqual(asked.map((p) => [p.get('org'), p.get('query')]), [['6130000', null]]);
  } finally { globalThis.fetch = old; }
});

test('모든 시·도에 기관코드가 있고, 통합 직후 안내는 전남광주 본청에만', () => {
  assert.ok(Object.values(REGIONS).every((r) => /^\d{7}$/.test(r.org)));
  assert.equal(isMerging(resolveHome('전남광주통합특별시')), true);
  for (const o of ['전남광주통합특별시 목포시', '대전광역시', '대전광역시 중구']) assert.equal(isMerging(resolveHome(o)), false);
});
