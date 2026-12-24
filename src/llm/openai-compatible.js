/**
 * OpenAI 호환 /chat/completions — Ollama, vLLM, 행안부 AI 공통기반(Gemma·EXAONE·GPT-OSS 등) 같은
 * 자체 호스팅 모델을 같은 방식으로 붙인다. 구조화 출력은 response_format json_schema로 요청하고,
 * 지원하지 않는 서버면 json_object + 프롬프트 안 스키마로 한 번 더 시도한다.
 */
export function openaiCompatibleProvider({ baseURL, model, apiKey }) {
  const url = baseURL.replace(/\/+$/, '') + '/chat/completions';
  const call = async (body) => {
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10 * 60 * 1000), // 로컬 모델은 느릴 수 있다
      });
    } catch (e) {
      // “fetch failed”만으로는 무엇을 볼지 모른다 — 어느 주소에 닿지 않았는지 알린다(29차 7-1)
      throw new Error(e.name === 'TimeoutError'
        ? `AI 서버(${baseURL})가 10분 안에 답하지 않았습니다 — 서버가 멈췄거나 모델이 이 PC에 너무 큰지 확인하세요.`
        : `AI 서버(${baseURL})에 연결하지 못했습니다 — 서버(Ollama 등)가 켜져 있는지, .env의 LLM_BASE_URL이 맞는지 확인하세요${e.cause?.code ? ` (${e.cause.code})` : ''}.`);
    }
    const text = await res.text();
    if (!res.ok) { const err = new Error(`LLM 서버 HTTP ${res.status}: ${(apiKey ? text.split(apiKey).join('(키 가림)') : text).slice(0, 200)}`); err.status = res.status; throw err; }
    let j;
    try { j = JSON.parse(text); } catch { throw new Error(`AI 서버(${baseURL})가 JSON이 아닌 답을 보냈습니다 — 주소(LLM_BASE_URL)가 /v1로 끝나는지 확인하세요.`); }
    if (j?.error && !j.choices) throw new Error(`AI 서버가 오류를 알렸습니다: ${String(j.error.message ?? j.error).split(apiKey || '\u0000').join('(키 가림)').slice(0, 200)}`);
    return j;
  };
  const parse = (content) => {
    const s = (Array.isArray(content) ? content.map((c) => c?.text ?? '').join('') : String(content)).replace(/^\uFEFF/, '').replace(/^\s*<think>[\s\S]*?<\/think>/i, '').replace(/^\s*```(?:json)?\s*|\s*```\s*$/gi, '');
    try { return JSON.parse(s); } catch (e) {
      // 앞뒤에 풀이 글을 붙인 답 — 바깥 중괄호만 읽어 본다
      const a = s.indexOf('{'), b = s.lastIndexOf('}');
      if (a > 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch { /* 아래에서 처음 오류로 */ } }
      throw e;
    }
  };

  return {
    name: 'openai',
    model,
    async generateJson({ system, user, schema, name = 'result' }) {
      const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
      const strictBody = { model, messages, response_format: { type: 'json_schema', json_schema: { name, schema, strict: true } } };
      let body = strictBody;
      let json;
      try {
        json = await call(body);
      } catch (e) {
        if (e.status !== 400 && e.status !== 422) throw e;
        const withSchema = [{ role: 'system', content: `${system}\n\n반드시 아래 JSON 스키마를 따르는 JSON 하나만 출력하세요.\n${JSON.stringify(schema)}` }, messages[1]];
        body = { model, messages: withSchema, response_format: { type: 'json_object' } };
        json = await call(body);
      }
      // 답이 JSON으로 읽히지 않으면 같은 요청을 한 번 더 보낸다 — Solar Pro 4 실측(2026. 11. 11.)에서 8번 중 2번
      // “Unterminated string in JSON …”으로 멈추던 것. 지시문·입력은 글자 하나 바꾸지 않고 그대로 다시 보낸다
      const read = (j) => {
        const choice = j.choices?.[0];
        if (choice?.finish_reason === 'length') throw new Error('AI 답이 길이 제한에 걸려 잘렸습니다 — 요청을 줄이거나 답 길이가 넉넉한 모델을 쓰세요.');
        if (choice?.message?.refusal || choice?.finish_reason === 'content_filter') throw new Error('모델이 응답을 거절했습니다.');
        return parse(choice?.message?.content ?? '');
      };
      let data;
      try {
        data = read(json);
      } catch (first) {
        if (!(first instanceof SyntaxError)) throw first;
        json = await call(body);
        try {
          data = read(json);
        } catch (second) {
          if (!(second instanceof SyntaxError)) throw second;
          throw new Error(`AI 답이 두 번 다 JSON 꼴이 아니어서(중간에 끊김 등) 문서를 만들지 않았습니다 — 잠시 뒤 다시 하거나 다른 모델을 쓰세요. (${second.message.slice(0, 80)})`);
        }
      }
      return { data, model: json.model ?? model, provider: 'openai', usage: { input: json.usage?.prompt_tokens, output: json.usage?.completion_tokens } };
    },
  };
}
