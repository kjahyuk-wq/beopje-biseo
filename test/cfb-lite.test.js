// 부품 cfb가 없을 때 쓰는 OLE 복합문서 읽기(src/extract/cfb-lite.js) — 저장본의 HWP 5.0 별표 전부에서 cfb와 같은 스트림을 읽는지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import * as lite from '../src/extract/cfb-lite.js';
import { ROOT } from '../src/config.js';

const require = createRequire(import.meta.url);
let CFB = null;
try { CFB = require('cfb'); } catch { /* 부품이 없으면 비교는 건너뛴다 */ }

const snap = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'snapshot', 'law-api.json.gz'))).toString('utf8'));
const hwp5 = Object.values(snap.annex ?? {}).map((b) => Buffer.from(b, 'base64')).filter((b) => b.length >= 8 && b.readUInt32LE(0) === 0xe011cfd0);
const streams = (c) => c.FullPaths.map((p, i) => [p.replace(/^[^/]*\//, ''), c.FileIndex[i]]).filter(([, e]) => e.type === 2)
  .map(([p, e]) => [p, Buffer.from(e.content ?? []).toString('base64')]).sort((a, b) => (a[0] < b[0] ? -1 : 1));

test('cfb-lite: 저장본의 HWP 5.0 별표마다 cfb와 같은 경로·내용', { skip: !CFB && '부품 cfb 없음' }, () => {
  assert.ok(hwp5.length >= 1, `저장본에 HWP 5.0 별표가 있다 (${hwp5.length})`);
  for (const b of hwp5) {
    const a = CFB.read(b, { type: 'buffer' });
    const l = lite.read(b);
    assert.deepEqual(streams(l), streams(a));
    assert.ok(Buffer.from(lite.find(l, 'FileHeader').content).equals(Buffer.from(CFB.find(a, 'FileHeader').content)));
    assert.ok(l.FullPaths.some((p) => /BodyText\/Section0$/.test(p)));
  }
});

test('cfb-lite: OLE가 아니거나 섹터 연결이 고장 난 파일은 알기 쉬운 오류', () => {
  assert.throws(() => lite.read(Buffer.alloc(600)), /OLE 복합문서가 아닙니다/);
  const b = Buffer.from(hwp5[0]);
  // 디렉터리 섹터의 FAT 칸이 자기 자신을 가리키게 — 끝없는 연결
  const ssz = 1 << b.readUInt16LE(0x1e), dir = b.readUInt32LE(0x30), fat0 = b.readUInt32LE(0x4c);
  assert.ok(dir < ssz / 4);
  b.writeUInt32LE(dir, (fat0 + 1) * ssz + dir * 4);
  assert.throws(() => lite.read(b), /섹터 연결이 고장/);
});

test('cfb-lite: DIFAT 연결이 고리면 곧바로 거절 (끝없는 반복 없음)', () => {
  // 4KB짜리 가짜 파일 — FAT 섹터 5개라 하고, DIFAT 섹터 0번이 다음 DIFAT로 자기 자신을 가리킨다
  const b = Buffer.alloc(512 * 8, 0xff);
  b.writeUInt32LE(0xe011cfd0, 0); b.writeUInt32LE(0xe11ab1a1, 4); b.fill(0, 8, 0x4c);
  b.writeUInt16LE(0x3e, 0x18); b.writeUInt16LE(3, 0x1a); b.writeUInt16LE(0xfffe, 0x1c); b.writeUInt16LE(9, 0x1e); b.writeUInt16LE(6, 0x20);
  b.writeUInt32LE(5, 0x2c); b.writeUInt32LE(4096, 0x38); b.writeUInt32LE(0xfffffffe, 0x3c);
  b.writeUInt32LE(0, 0x44); b.writeUInt32LE(3, 0x48);
  b.writeUInt32LE(0, 512 + 127 * 4);
  const t0 = Date.now();
  assert.throws(() => lite.read(b), /DIFAT 연결이 고장/);
  // 머리의 FAT·DIFAT 수가 파일 크기로 정해지는 최대치를 넘어도 곧바로 거절
  b.writeUInt32LE(0xfffffffe, 0x48);
  assert.throws(() => lite.read(b), /머리\(FAT 수\)가 고장/);
  assert.ok(Date.now() - t0 < 500);
});

test('cfb-lite: 스트림 크기가 상한(60MB)을 넘으면 거절', () => {
  const b = Buffer.from(hwp5[0]);
  const ssz = 1 << b.readUInt16LE(0x1e), dir = b.readUInt32LE(0x30);
  b.writeUInt32LE(0x7fffffff, (dir + 1) * ssz + 120); // 루트 항목(작은 스트림)의 크기
  assert.throws(() => lite.read(b), /스트림 크기가 고장/);
});
