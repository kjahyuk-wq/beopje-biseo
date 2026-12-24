/**
 * 이 작업이 AI를 부르는가 — 서버(src/server.js planAi)와 화면(public/app.js, 내 AI 키를 실어 보낼지)이 같은 규칙을 쓴다.
 *   개정안(수정 지시를 직접 준 것 빼고)·제정안 초안, 의견조회의 검토의견·조례마다 고칠지 판단.
 *   초안 검사·자가진단·위임사항·건강검진·정비안은 AI를 부르지 않는다.
 */
export function jobNeedsAi(type, p = {}) {
  p = p ?? {};
  // 이어서 고치기에서 지시만 뺀 것(고칠 글 없음)은 남은 지시로 다시 만들 뿐 AI를 부르지 않는다
  if (type === 'amend') return !p.edits && !(p.base != null && !String(p.intent ?? '').trim());
  if (type === 'enact') return !p.inspect && !p.selfcheckAll && !p.delegate; // 조례 만들기 도우미는 규칙으로만
  if (type === 'review' && p.base != null) return false; // 고른 의견으로 서식만 다시 채운다
  if (type === 'review') return p.opinion !== false || !!p.amend;
  return false;
}

/**
 * 화면이 보내는 요청에 내 AI 키를 실을 것인가 — 작업을 시작하는 요청(POST /api/jobs) 가운데 AI를 부르는 작업에만.
 * 건강검진·위임사항처럼 AI를 쓰지 않는 작업에는 키를 보내지 않는다(쓸 일 없는 키가 서버로 가지 않게).
 * ‘연결 확인’(POST /api/ai/test)은 화면이 그 요청에만 따로 싣는다.
 * 예시 작업(example·demo)에도 싣지 않는다 — 예시는 저장된 AI 답으로만 돌아 키를 쓸 일이 없다(서버도 키가 와도 쓰지 않는다).
 */
export function wantsAiKey(url, opts = {}) {
  if (url !== '/api/jobs' || String(opts?.method ?? '').toUpperCase() !== 'POST') return false;
  try {
    const b = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body;
    return !!b && b.example !== true && b.params?.demo !== true && jobNeedsAi(b.type, b.params);
  } catch { return false; }
}
