// MCP 등록소 신청서(server.json)와 npm 꾸러미(package.json)의 이름·판 번호가 어긋나면 등록이 거절된다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SERVER_INFO } from '../src/mcp/server.js';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const sj = JSON.parse(fs.readFileSync(new URL('../server.json', import.meta.url), 'utf8'));

test('server.json 이름·판 번호가 package.json과 같다', () => {
  assert.equal(sj.name, pkg.mcpName);
  assert.equal(sj.version, pkg.version);
  assert.equal(sj.packages[0].identifier, pkg.name);
  assert.equal(sj.packages[0].version, pkg.version);
  assert.ok(sj.description.length <= 100);
});

test('MCP 서버가 알리는 판 번호도 package.json을 따른다', () => {
  assert.equal(SERVER_INFO.version, pkg.version);
});
