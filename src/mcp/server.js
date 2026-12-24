#!/usr/bin/env node
/**
 * 법제비서 MCP 서버 — 표준 입출력(stdio)으로 JSON-RPC 2.0 한 줄에 한 건.
 * 1단계는 읽기 전용, 2단계는 조례안 점검·개정문·대비표(글)와 한글 파일 만들기(out/mcp/에만 씀). 서버 AI는 어느 도구도 부르지 않는다.
 *   실행: node src/mcp/server.js   (또는 npm run mcp)
 * 새 꾸러미 없이 Node 내장 기능만 쓴다(MCP SDK 없음). 지원: initialize, ping, tools/list, tools/call.
 * 표준 출력에는 JSON-RPC 응답만 나가야 하므로 다른 코드의 console.log는 표준 오류로 돌린다.
 * 도구는 src/mcp/tools.js(1단계), src/mcp/draft-check.js·amend.js(2단계), src/mcp/verify.js(인용 검증).
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { TOOLS, callTool, ToolError } from './tools.js';
import { maskOc } from '../law/api.js';

// 판 번호는 package.json 하나만 고치면 따라온다.
const PKG_VERSION = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
export const SERVER_INFO = { name: 'regulation-agent', title: '법제비서', version: PKG_VERSION };
export const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const INSTRUCTIONS = '법제비서: 지자체 자치법규(조례·규칙) 건강검진 결과와 근거 자료를 읽어 주는 도구입니다. 판정은 법제비서의 규칙이 한 것이고, 자동 점검 결과이며 법률 자문이 아닙니다. '
  + '검진 요약은 checkup_summary, 조례 하나는 ordinance_checkup_detail, 원문은 get_ordinance_text, 조례를 새로 만들 때는 find_delegation_clauses와 compare_other_regions를 쓰세요. '
  + '조례안 초안 점검은 start_draft_check로 시작해 get_draft_check_result로 결과를 받고, 일부개정은 make_amendment_text로 개정문·신구조문대비표를 만든 뒤 write_amendment_hwpx로 한글 파일을 만드세요. 제정안·전부개정안 한글 파일은 write_enactment_hwpx로, 비용추계서·미첨부 사유서는 write_cost_docs_hwpx로 만듭니다(파일을 만드는 도구는 이 셋). '
  + '최근 바뀐 법령 가운데 우리 조례에 영향 있는 것은 recent_law_changes, 법령 하나가 우리 조례에 미치는 영향은 ordinance_impact, 지난 날짜에 적용된 법령·조례 판은 applicable_version으로 찾으세요. '
  + 'AI가 쓴 조례안·검토의견에 법령 인용이 있으면 마지막에 verify_citations로 인용이 실제로 있는지 꼭 확인하세요. '
  + '문장은 당신이 쓰고, 판정·서식은 법제비서 결과를 그대로 전하세요.';

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
// 파일을 담은 결과(return_file, src/mcp/amend.js withFiles)는 글 뒤에 MCP resource(base64)로 덧붙인다
const HWPX_MIME = 'application/hwp+zip';
const textResult = (obj, isError = false) => ({
  content: [
    { type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 1) },
    ...((obj && obj.__files) || []).map((f) => ({ type: 'resource', resource: { uri: `file:///${encodeURIComponent(f.name)}`, mimeType: HWPX_MIME, blob: f.buf.toString('base64') } })),
  ],
  ...(isError ? { isError: true } : {}),
});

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
      // 파일을 만드는 도구(readOnly: false)만 readOnlyHint false — 지우거나 덮어쓰지는 않는다
      return ok(id, { tools: TOOLS.map(({ name, description, inputSchema, readOnly = true }) => ({ name, description, inputSchema, annotations: readOnly ? { readOnlyHint: true } : { readOnlyHint: false, destructiveHint: false, idempotentHint: false } })) });
    case 'tools/call': {
      const name = params?.name;
      if (typeof name !== 'string' || !TOOLS.some((t) => t.name === name)) return fail(id, -32602, `모르는 도구입니다: ${String(name)}`);
      try {
        return ok(id, textResult(await callTool(name, params.arguments)));
      } catch (e) {
        // 사용자에게 알릴 말은 그대로, 그 밖의 오류는 인증키를 가리고 짧게
        const text = e instanceof ToolError ? e.message : `도구를 돌리다 오류가 났습니다: ${maskOc(e?.message ?? e).slice(0, 300)}`;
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
