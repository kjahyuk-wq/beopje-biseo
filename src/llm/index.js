/**
 * LLM 연결부 — 공급자를 설정으로 바꿔 끼운다 (특정 모델에 종속되지 않게).
 *
 *   LLM_PROVIDER=anthropic   Claude API (ANTHROPIC_API_KEY, LLM_MODEL 기본 claude-opus-5-5)
 *   LLM_PROVIDER=openai      OpenAI 호환 /chat/completions — Ollama·vLLM·행안부 AI 공통기반 등
 *                            (LLM_BASE_URL 예: http://localhost:11434/v1, LLM_MODEL 예: gemma3:12b, 키는 LLM_API_KEY)
 *
 * 모든 공급자가 같은 함수 하나만 제공한다:
 *   generateJson({ system, user, schema, name }) → { data, model, provider, usage }
 * AI 키가 없으면 저장된 AI 답(snapshot/llm-replay.json.gz — 예시 입력만)으로 동작한다 (replay.js).
 * AI_MODE=off(서버 AI 끄기)면 서버 키를 쓰지 않고, 작업을 시작한 사람이 보낸 ‘내 AI 키’로만 AI를 부른다 (personal.js).
 * 예시 작업(예시로 해 보기·예시 넣기 그대로)은 내 AI 키나 서버 키가 있어도 저장된 AI 답만 쓴다 — 저장된 답이 없으면 AI를 부르지 않고 멈춘다 (context.js exampleRun).
 * 결과는 JSON 스키마를 따르도록 요청하고, 받은 뒤 다시 한 번 필수 필드를 확인한다.
 */
import { loadEnv } from '../config.js';
import { anthropicProvider } from './anthropic.js';
import { openaiCompatibleProvider } from './openai-compatible.js';
import { withHiddenContacts } from './outbound.js';
import { replayProvider, recordingProvider } from './replay.js';
import { orgSettings } from '../admin.js';
import { currentAi, exampleRun, currentRemote } from '../context.js';
import { aiOff, byokOff, personalProvider } from './personal.js';

/** 원격 MCP 요청(src/mcp/http.js) 안에서는 어떤 AI도 부르지 않는다 — 서버 키·저장된 답 모두 */
const REMOTE_NO_AI = '원격 MCP에서는 서버 AI를 쓰지 않습니다.';

export function llmFromEnv(overrides = {}) {
  if (currentRemote()) throw new Error(REMOTE_NO_AI);
  loadEnv();
  // AI 키가 없으면 저장된 AI 답(예시 입력만) — LLM_REPLAY=1이면 키가 있어도 저장된 답만 (심사 PC 재현)
  if (process.env.LLM_REPLAY && !overrides.provider) {
    const r = replayProvider();
    if (!r) throw new Error('LLM_REPLAY=1인데 저장된 AI 답(snapshot/llm-replay.json.gz)이 없습니다.');
    return r;
  }
  // 예시 작업은 내 AI 키·서버 키가 있어도 저장된 AI 답만 — 실제 AI를 부르지 않는다. 저장된 답이 없는 요청은 replay가 까닭을 적고 멈춘다
  //   (LLM_RECORD=1은 저장할 답을 새로 받는 때라 예외 — 그때는 아래 설정대로 AI를 부르고 기록한다)
  if (exampleRun() && !overrides.provider && !process.env.LLM_RECORD) {
    const r = replayProvider({ example: true });
    if (!r) throw new Error('예시는 저장된 AI 답으로만 만듭니다 — 그런데 이 서버에 저장된 AI 답(snapshot/llm-replay.json.gz)이 없습니다. AI는 부르지 않았습니다.');
    return r;
  }
  // 내 AI 키(화면에서 작업을 시작한 사람이 보낸 키)가 있으면 그것만 쓴다 — 서버 설정은 보지 않는다 (personal.js)
  const mine = byokOff() ? null : currentAi();
  if (mine && !overrides.provider) return personalProvider(mine);
  // 서버 AI 끄기(AI_MODE=off): 서버 키가 있어도 쓰지 않는다 — 내 키가 없으면 저장된 AI 답(예시 입력)만
  if (aiOff()) return replayProvider({ aiOff: true });
  // 법제 담당자가 기관 설정(화면)에서 고른 모델이 있으면 .env보다 앞선다
  const chosen = overrides.provider ? overrides : orgSettings().llm?.provider ? orgSettings().llm : overrides;
  const p = llmFrom(chosen);
  if (!p) return overrides.provider ? null : replayProvider();
  return process.env.LLM_RECORD ? recordingProvider(p) : p;
}

/** 설정 하나({ provider, model, baseURL, apiKey } — 빈 칸은 .env 값)로 공급자 만들기 (기관 설정의 ‘연결 시험’에도 쓴다) */
export function llmFrom(overrides = {}) {
  if (currentRemote()) throw new Error(REMOTE_NO_AI);
  loadEnv();
  const provider = overrides.provider ?? process.env.LLM_PROVIDER ?? (process.env.ANTHROPIC_API_KEY ? 'anthropic' : null);
  if (!provider) return null;
  if (provider === 'anthropic') {
    const apiKey = overrides.apiKey || process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error('Claude를 쓰려면 API 키가 필요합니다 (기관 설정 또는 .env의 ANTHROPIC_API_KEY).');
    return withHiddenContacts(anthropicProvider({ model: overrides.model || process.env.LLM_MODEL || 'claude-opus-5-5', apiKey: overrides.apiKey || undefined }));
  }
  if (provider === 'openai') {
    const baseURL = overrides.baseURL || process.env.LLM_BASE_URL;
    if (!baseURL) throw new Error('OpenAI 호환 서버에는 주소가 필요합니다 (예: http://localhost:11434/v1).');
    return withHiddenContacts(openaiCompatibleProvider({ baseURL, model: overrides.model || process.env.LLM_MODEL, apiKey: overrides.apiKey || process.env.LLM_API_KEY }));
  }
  throw new Error(`알 수 없는 LLM_PROVIDER: ${provider} (anthropic | openai)`);
}

/** JSON 스키마의 required 필드가 있는지 (공급자마다 스키마 준수 수준이 달라 받은 뒤 다시 본다) */
export function checkRequired(data, schema, path = '$') {
  const errs = [];
  if (schema.type === 'object') {
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return [`${path}: 객체가 아님`];
    for (const k of schema.required ?? []) if (!(k in data)) errs.push(`${path}.${k}: 없음`);
    for (const [k, s] of Object.entries(schema.properties ?? {})) if (k in data && !(data[k] === null && !(schema.required ?? []).includes(k))) errs.push(...checkRequired(data[k], s, `${path}.${k}`));
  } else if (schema.type === 'array') {
    if (!Array.isArray(data)) return [`${path}: 배열이 아님`];
    data.forEach((d, i) => errs.push(...checkRequired(d, schema.items ?? {}, `${path}[${i}]`)));
  } else if (schema.type === 'string' && (data === null || typeof data === 'object')) errs.push(`${path}: 글이 아님`);
  else if (schema.type === 'boolean' && typeof data !== 'boolean') errs.push(`${path}: 참ㆍ거짓이 아님`);
  else if (['number', 'integer'].includes(schema.type) && typeof data !== 'number') errs.push(`${path}: 수가 아님`);
  else if (schema.enum && !schema.enum.includes(data)) errs.push(`${path}: 허용값 아님 (${data})`);
  return errs;
}
