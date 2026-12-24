/**
 * Claude API — 공식 SDK(@anthropic-ai/sdk), 구조화 출력(output_config.format json_schema).
 * 안전 분류기가 요청을 거절하면 서버가 다른 모델로 이어 받도록 fallbacks: 'default'를 켠다.
 *
 * SDK는 Claude를 실제로 부를 때만 불러온다 — 부품 설치(npm install)가 인터넷 차단으로 막힌 PC에서도
 * 키 없이 해 보기(저장된 AI 답)·규칙 기능은 켜지게. 요청 내용·순서는 그대로다.
 */
let sdk;
async function loadSdk() {
  if (sdk) return sdk;
  try {
    sdk = (await import('@anthropic-ai/sdk')).default;
  } catch (e) {
    if (e?.code !== 'ERR_MODULE_NOT_FOUND') throw e;
    throw new Error('Claude 연결 부품(@anthropic-ai/sdk)이 설치되지 않았습니다 — 인터넷이 되는 곳에서 start.bat(맥은 start.command) 또는 npm ci --omit=dev를 다시 실행하세요. 키 없이 해 보기는 그대로 됩니다.');
  }
  return sdk;
}

export function anthropicProvider({ model, apiKey }) {
  let client;
  return {
    name: 'anthropic',
    model,
    async generateJson({ system, user, schema, effort = 'high' }) {
      const Anthropic = await loadSdk();
      client ??= new Anthropic(apiKey ? { apiKey } : undefined); // 키를 따로 주지 않으면 ANTHROPIC_API_KEY
      let res;
      try {
        // 상위법 근거가 많은 제정안은 답이 길다 — 한도를 넉넉히, 긴 답에서 요청 시간이 끊기지 않게 흘려 받아 끝에 모은다
        res = await client.beta.messages.stream({
          model,
          max_tokens: 32000,
          system,
          messages: [{ role: 'user', content: user }],
          output_config: { effort, format: { type: 'json_schema', schema } },
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
        }).finalMessage();
      } catch (e) {
        if (e instanceof Anthropic.AuthenticationError) throw new Error('Claude API 키가 올바르지 않습니다 (ANTHROPIC_API_KEY 확인).');
        if (e instanceof Anthropic.RateLimitError) throw new Error('Claude API 요청 한도 초과 — 잠시 후 다시 실행하세요.');
        if (e instanceof Anthropic.APIConnectionError) throw new Error('Claude API에 연결하지 못했습니다 (네트워크·방화벽 확인).');
        if (/overloaded/i.test(String(e?.message)) || e?.status === 529) throw new Error('Claude API가 지금 붐빕니다 — 잠시 후 다시 실행하세요.');
        throw e;
      }
      if (res.stop_reason === 'refusal') throw new Error(`모델이 응답을 거절했습니다 (${res.stop_details?.category ?? '사유 미상'}).`);
      if (['max_tokens', 'model_context_window_exceeded'].includes(res.stop_reason)) throw new Error('응답이 길이 제한에 걸려 잘렸습니다.');
      const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      let data;
      try { data = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')); } catch { throw new Error(`AI 답을 읽지 못했습니다(${text.trim() ? '정한 꼴이 아닌 글' : '빈 답'}, 멈춘 까닭: ${res.stop_reason ?? '알 수 없음'}) — 잠시 후 다시 실행하세요.`); }
      return { data, model: res.model, provider: 'anthropic', usage: { input: res.usage.input_tokens, output: res.usage.output_tokens } };
    },
  };
}
