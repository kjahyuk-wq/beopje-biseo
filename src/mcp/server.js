#!/usr/bin/env node
/**
 * 법제비서 MCP 서버 (1단계, 읽기 전용) — 표준 입출력(stdio)으로 JSON-RPC 2.0 한 줄에 한 건.
 *   실행: node src/mcp/server.js   (또는 npm run mcp)
 * 새 꾸러미 없이 Node 내장 기능만 쓴다(MCP SDK 없음). 지원: initialize, ping, tools/list, tools/call.
 * 표준 출력에는 JSON-RPC 응답만 나가야 하므로 다른 코드의 console.log는 표준 오류로 돌린다.
 * 도구는 src/mcp/tools.js.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { TOOLS, callTool, ToolError } from './tools.js';
import { maskOc } from '../law/api.js';

export const SERVER_INFO = { name: 'regulation-agent', title: '법제비서', version: '0.1.0' };
export const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const INSTRUCTIONS = '법제비서: 지자체 자치법규(조례·규칙) 건강검진 결과와 근거 자료를 읽어 주는 도구입니다. 판정은 법제비서의 규칙이 한 것이고, 자동 점검 결과이며 법률 자문이 아닙니다. '
  + '검진 요약은 checkup_summary, 조례 하나는 ordinance_checkup_detail, 원문은 get_ordinance_text, 조례를 새로 만들 때는 find_delegation_clauses와 compare_other_regions를 쓰세요.';

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
const textResult = (obj, isError = false) => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 1) }], ...(isError ? { isError: true } : {}) });

/**
 * 요청 하나 처리 → 응답 객체 (알림이면 null)
 * @param msg JSON-RPC 요청 객체
 */
export async function handle(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return fail(msg?.id ?? null, -32600, '잘못된 요청입니다(JSON-RPC 2.0 아님)');
  }
  const { id, method, params } = msg;
  const isNote = id === undefined || id === null;
  if (isNote) return null; // notifications/initialized 등 — 답하지 않는다
  switch (method) {
    case 'initialize':
      return ok(id, {
        protocolVersion: PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    case 'ping':
      return ok(id, {});
    case 'tools/list':
      return ok(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema, annotations: { readOnlyHint: true } })) });
    case 'tools/call': {
      const name = params?.name;
      if (typeof name !== 'string' || !TOOLS.some((t) => t.name === name)) return fail(id, -32602, `모르는 도구입니다: ${String(name)}`);
      try {
        return ok(id, textResult(await callTool(name, params.arguments)));
      } catch (e) {
        // 사용자에게 알릴 말은 그대로, 그 밖의 오류는 인증키를 가리고 짧게
        const text = e instanceof ToolError ? e.message : `도구를 돌리다 오류가 났습니다: ${maskOc(e?.message ?? e)}`;
        return ok(id, textResult(text, true));
      }
    }
    default:
      return fail(id, -32601, `지원하지 않는 요청입니다: ${method}`);
  }
}

/** 표준 입출력으로 서버 돌리기 */
export function serve({ input = process.stdin, output = process.stdout } = {}) {
  // 표준 출력은 JSON-RPC 전용 — 다른 코드가 남기는 글은 표준 오류로
  console.log = console.info = console.debug = (...a) => console.error(...a);
  const send = (o) => { if (o) output.write(JSON.stringify(o) + '\n'); };
  let chain = Promise.resolve(); // 요청은 온 차례대로 답한다
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { send(fail(null, -32700, 'JSON을 읽지 못했습니다')); return; }
    chain = chain.then(() => handle(msg)).then(send, (e) => send(fail(msg?.id ?? null, -32603, maskOc(e?.message ?? e))));
  });
  // 입력이 닫히면(상대 AI가 끝냄) 남은 답을 보내고 끝낸다
  rl.on('close', () => { chain.finally(() => { if (input === process.stdin) output.write('', () => process.exit(0)); }); });
  return rl;
}

// 직접 실행했을 때만 서버를 띄운다(시험은 handle만 불러 쓴다). npm bin 연결(심볼릭 링크)로 불러도 되게 실제 경로로 견준다
const realOf = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
if (process.argv[1] && realOf(process.argv[1]) === realOf(fileURLToPath(import.meta.url))) serve();
