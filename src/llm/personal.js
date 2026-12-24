/**
 * 서버 AI 끄기와 “내 AI 키” — 여러 기관이 함께 쓰는 서버에서 외부 AI를 서버 키로 쓰지 않게 하고,
 * 쓰려는 사람은 자기 키를 브라우저에 넣어 작업을 시작할 때만 보낸다.
 *
 *   서버 AI 끄기   .env의 AI_MODE=off (또는 운영자가 기관 설정 › AI 모델에서 ‘서버 AI 끄기’)
 *                  → 서버의 ANTHROPIC_API_KEY·LLM_*·기관 설정의 AI 모델을 쓰지 않는다 (src/llm/index.js llmFromEnv)
 *   내 AI 키       요청 머리 x-ai-key(키) · x-ai-provider(anthropic|openai) · x-ai-model · x-ai-base
 *                  → 그 작업이 도는 동안 메모리에만 둔다(src/context.js runWithAi). 파일·작업 기록·로그·응답에 적지 않는다
 *   OpenAI 호환    서버 주소는 운영자가 .env의 BYOK_BASE_URLS(쉼표)로 허락한 것만 — 아무 주소나 받으면
 *                  서버가 내부망의 다른 곳으로 요청을 보내는 데 쓰일 수 있다
 *   내 AI 키 막기  .env의 BYOK=off → x-ai-key를 읽지 않고 화면의 내 AI 키 칸도 감춘다. AI_MODE=off와 함께 쓰면 외부 AI로 나가는 길이 없다
 */
import { loadEnv } from '../config.js';
import { orgSettings } from '../admin.js';
import { anthropicProvider } from './anthropic.js';
import { openaiCompatibleProvider } from './openai-compatible.js';
import { withHiddenContacts } from './outbound.js';

export const DEFAULT_MODEL = 'claude-opus-5-5';

const isOff = (v) => /^(off|0|false|no|끔)$/i.test(String(v ?? '').trim());
/** 서버 AI가 꺼져 있으면 무엇으로 껐는지 ('env' = .env의 AI_MODE, 'setting' = 운영자 화면), 켜져 있으면 null */
export function aiOffBy() {
  loadEnv();
  if (isOff(process.env.AI_MODE)) return 'env';
  return orgSettings().aiOff ? 'setting' : null;
}
export const aiOff = () => !!aiOffBy();

/** 직원의 ‘내 AI 키’를 받지 않는 서버인가 (.env BYOK=off). 적지 않으면 받는다 */
export function byokOff() { loadEnv(); return isOff(process.env.BYOK); }

/** 내 키로 쓸 수 있게 운영자가 허락한 OpenAI 호환 서버 주소들 (.env BYOK_BASE_URLS, 쉼표) */
export function byokBases() {
  loadEnv();
  return String(process.env.BYOK_BASE_URLS ?? '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter((s) => /^https?:\/\//i.test(s));
}

/**
 * 요청 머리에서 내 AI 키 읽기 → { value: { provider, apiKey, model, baseURL } | null, error }
 * BYOK=off면 머리말을 보지 않고 늘 키 없음으로 답한다. 키가 없으면 value null (오류 아님). 꼴이 틀리면 error — 키 글자는 오류 글에 넣지 않는다
 */
export function readPersonalAi(headers = {}) {
  if (byokOff()) return { value: null, error: null };
  const one = (k) => { const v = headers[k]; return String(Array.isArray(v) ? v[0] : v ?? '').trim(); };
  const apiKey = one('x-ai-key');
  if (!apiKey) return { value: null, error: null };
  if (apiKey.length < 8 || apiKey.length > 400 || !/^[\x21-\x7e]+$/.test(apiKey)) return { value: null, error: '내 AI 키의 꼴이 올바르지 않습니다 — 설정 › 내 AI 키에서 키를 다시 붙여 넣으세요.' };
  const provider = one('x-ai-provider') === 'openai' ? 'openai' : 'anthropic';
  const model = one('x-ai-model');
  if (model && !/^[\w.:/@-]{1,80}$/.test(model)) return { value: null, error: '모델 이름에 쓸 수 없는 글자가 있습니다 — 설정 › 내 AI 키에서 모델 이름을 확인하세요.' };
  if (provider === 'anthropic') return { value: { provider, apiKey, model: model || DEFAULT_MODEL, baseURL: null }, error: null };
  const baseURL = one('x-ai-base').replace(/\/+$/, '');
  if (!byokBases().includes(baseURL)) return { value: null, error: '이 서버에서 허락하지 않은 AI 서버 주소입니다 — 운영자가 허락한 주소만 고를 수 있습니다.' };
  if (!model) return { value: null, error: '모델 이름을 적어 주세요.' };
  return { value: { provider, apiKey, model, baseURL }, error: null };
}

/** 글에서 키를 가린다 — 상대 서버가 오류 글에 키를 되돌려 보내도 화면·작업 기록에 남지 않게 */
export const redactor = (secret) => (text) => {
  let s = String(text ?? '');
  if (secret) s = s.split(secret).join('[키 가림]');
  return s.replace(/\b(sk|key)-[A-Za-z0-9_-]{12,}/g, '[키 가림]');
};

/** AI 회사가 돌려준 오류를 담당자가 알아듣는 말로 (키 글자는 가린다) */
export function plainAiError(e, ai = null) {
  const raw = `${e?.message ?? e ?? ''} ${e?.cause?.code ?? ''}`;
  const status = e?.status ?? +(raw.match(/HTTP (\d{3})/)?.[1] ?? 0);
  if (/fetch failed|연결하지 못했습니다|ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|certificate|self.signed/i.test(raw)) return '서버에서 AI 회사로 나가는 길이 막혀 있습니다(방화벽·망 분리일 수 있음) — 운영자나 전산 담당에게 알려 주세요.';
  if (status === 401 || /키가 올바르지 않습니다|invalid.{0,12}api.?key|authentication/i.test(raw)) return '내 AI 키가 올바르지 않습니다 — 키를 다시 붙여 넣으세요(앞뒤 빈칸, 빠진 글자, 지운 키인지 확인).';
  if (status === 402 || /credit|billing|insufficient_quota|payment/i.test(raw)) return '결제 수단이나 잔액(크레딧)이 없어 AI 회사가 요청을 받지 않았습니다 — AI 회사 콘솔의 결제 화면을 확인하세요.';
  if (status === 429 || /요청 한도 초과|rate.?limit/i.test(raw)) return '요청 한도(또는 월 사용 한도)를 넘었습니다 — 잠시 뒤 다시 하거나 AI 회사 콘솔에서 한도를 확인하세요.';
  if (status === 404 || /not_found|model.{0,40}(not exist|not found)/i.test(raw)) return '그 모델을 찾지 못했습니다 — 모델 이름을 확인하세요.';
  if (status === 403 || /permission/i.test(raw)) return '이 키로는 그 모델을 쓸 권한이 없습니다 — AI 회사 콘솔에서 키의 권한을 확인하세요.';
  // 그 밖의 오류: 상대 서버가 돌려준 본문({…}·<html…)은 떼고 앞부분만
  return redactor(ai?.apiKey)(String(e?.message ?? e).split(/\s*[—:]\s*(?=[{<])/)[0]).slice(0, 200);
}

/** 내 키로 만든 공급자 — 서버 설정(.env·기관 설정)은 하나도 쓰지 않는다. 오류는 쉬운 말로 바꾸고 키를 가린다 */
export function personalProvider(ai) {
  const inner = withHiddenContacts(ai.provider === 'openai'
    ? openaiCompatibleProvider({ baseURL: ai.baseURL, model: ai.model, apiKey: ai.apiKey })
    : anthropicProvider({ model: ai.model || DEFAULT_MODEL, apiKey: ai.apiKey }));
  // 형식 오류(잘린 답·JSON 아님·거절)는 원래 글 그대로 — 키와 상관없는 것
  const own = /길이 제한|JSON 꼴|거절했습니다|설치되지 않았습니다|10분 안에 답하지/;
  return {
    name: inner.name, model: inner.model, personal: true,
    async generateJson(req) {
      try { return await inner.generateJson(req); } catch (e) { throw new Error(own.test(e?.message ?? '') ? redactor(ai.apiKey)(e.message) : plainAiError(e, ai)); }
    },
  };
}

/** 연결 확인 — 짧은 요청 하나 (기관 설정의 ‘연결 시험’과 같은 요청) */
export async function testAi(llm, timeoutMs = 60_000) {
  const t = Date.now();
  const r = await Promise.race([
    llm.generateJson({ system: '연결 시험입니다.', user: '{"ok":"네"} 형식으로 “네”라고만 답하세요.', schema: { type: 'object', properties: { ok: { type: 'string' } }, required: ['ok'], additionalProperties: false }, name: 'connection_test', effort: 'low' }),
    new Promise((_, no) => setTimeout(() => no(new Error(`${Math.round(timeoutMs / 1000)}초 안에 답이 없습니다`)), timeoutMs)),
  ]);
  return { model: r.model, ms: Date.now() - t };
}
