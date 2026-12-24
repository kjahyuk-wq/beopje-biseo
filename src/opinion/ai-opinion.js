/**
 * 내용 의견 초안 (LLM) — 코드가 모은 근거(evidence.js)만 보고 “회신할 의견이 있는지”와 의견 문장을 쓴다.
 *
 * 안전장치
 *   - 근거 번호(B·O·R)를 반드시 대게 하고, 실제로 없는 번호를 댄 의견은 버린다
 *   - 개정 조항(B) 근거가 없는 의견도 버린다 (무엇에 대한 의견인지 불분명)
 *   - 오타·자구는 의견으로 내지 않게 지시 (부처 법제 심사 몫)
 *   - 같은 근거·같은 모델이면 결과를 저장해 두고 다시 쓴다 (비용·재현성)
 */
import { checkRequired } from '../llm/index.js';
import { llmCacheDir, llmCacheKey, readLlmCache, writeLlmCache } from '../llm/cache.js';
import { renderEvidence } from './evidence.js';
import { resolveHome, orgLabel } from '../home.js';
import { finalConsonant } from '../ordinance/josa.js';

export const CATEGORIES = ['재정 부담', '사무·인력', '자치법규 정합성', '기존 사업·시설 중복', '시행 준비', '현장 적용', '기타'];

const josaGa = (w) => (finalConsonant(w) ? '이' : '가');

/** 우리 기관에 맞춘 스키마·지시문 — 대전이면 지금까지와 글자 하나 다르지 않게 (저장된 결과를 다시 쓰도록) */
export const opinionSchema = (home) => ({
  type: 'object',
  additionalProperties: false,
  required: ['need_reply', 'summary', 'departments', 'opinions'],
  properties: {
    need_reply: { type: 'boolean', description: `${home.org}${josaGa(home.org)} 회신할 내용 의견이 있으면 true` },
    summary: { type: 'string', description: `담당자용 한두 문장 요약: 이 개정이 ${home.short}에 무엇을 바꾸는지와 회신 필요 여부` },
    departments: { type: 'array', items: { type: 'string' }, description: `검토가 필요한 ${home.short} 소관 분야(부서명을 모르면 업무 분야로)` },
    opinions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['provision_ref', 'provision_text', 'revision', 'reason', 'category', 'evidence', 'confidence'],
        properties: {
          provision_ref: { type: 'string', description: '예: 안 제11조의2제1항' },
          provision_text: { type: 'string', description: '의견 대상 개정안 문구 (필요한 부분만)' },
          revision: { type: 'string', description: '수정안 문구. 문구 수정이 아니면 “원안 동의” 또는 요청 사항을 짧게' },
          reason: { type: 'string', description: `검토 사유 — ${home.short} 관점, 근거 조례·현황을 들어 3~6문장` },
          category: { type: 'string', enum: CATEGORIES },
          evidence: { type: 'array', items: { type: 'string' }, description: '근거 번호 (R, A, B1, O2 …)' },
          confidence: { type: 'string', enum: ['높음', '중간', '낮음'] },
        },
      },
    },
  },
});
export const OPINION_SCHEMA = opinionSchema(resolveHome('대전광역시'));

export const systemFor = (home) => `당신은 ${home.legalOffice}에서 정부 부처·국회의 법령 제·개정안 의견조회를 검토하는 주무관입니다.
각 부서가 회신할 의견 초안을 씁니다.

회신 의견은 "이 개정이 ${home.org}${home.local ? `(본청·${home.local})` : ''}의 업무·예산·자치법규·기존 사업에 어떤 영향을 주는가"에 관한 것이어야 합니다.
- 오타, 띄어쓰기, 개정문과 신·구조문대비표의 자구 불일치는 의견으로 쓰지 마세요 (부처 법제 심사에서 걸러집니다).
- 개정 취지에 대한 일반적 찬반이나 감상은 쓰지 마세요.
- 의견이 될 만한 것: 지방비 부담이 생기는데 국비 지원 근거·비율이 없음 / 지자체에 새 사무·권한이 생기는데 범위·인력·예산이 불명확함 / ${home.short}${josaGa(home.short)} 이미 조례로 운영하는 시설·사업과 명칭·기능이 겹쳐 전환·인정 규정(경과조치)이 필요함 / 인용하는 자치법규 정비에 시간이 필요함 / 현장에서 적용하기 어려운 기준.
- 반드시 주어진 자료만 근거로 삼고, 근거 번호(R, A, B#, O#)를 evidence에 적으세요. 자료에 없는 사실(예산 규모, 시설 수 등)을 지어내지 마세요. 필요하면 "확인 필요"라고 쓰세요.
- 영향이 없거나 자료만으로 판단할 수 없으면 need_reply를 false로, opinions를 빈 배열로 두세요. 억지로 의견을 만들지 마세요.
- 문체는 공문 검토의견 문체(개조식이 아닌 "~함", "~필요함")로 씁니다.
- 근거 번호(R, A, B#, O#)는 evidence에만 적고 provision_text·revision·reason 본문에는 쓰지 마세요. 본문에서는 "제안이유", "부칙", "「${home.org} ○○ 조례」 제○조"처럼 이름으로 가리키세요.`;

export async function draftContentOpinions(evidence, llm, { useCache = true, home = resolveHome(evidence.home ?? '대전광역시') } = {}) {
  const SYSTEM = systemFor(home);
  const schema = opinionSchema(home);
  const user = `${renderEvidence(evidence)}\n\n위 자료를 검토해 ${home.org}의 회신 의견 초안을 작성하세요.`;
  const dir = llmCacheDir('llm');
  const key = llmCacheKey([llm.name, llm.model, SYSTEM, user, schema]);
  let res = useCache ? readLlmCache(dir, key) : null;
  if (!res) {
    res = await llm.generateJson({ system: SYSTEM, user, schema, name: 'review_opinion' });
    // 형식 검사를 통과한 답만 저장한다 — 틀린 답을 저장하면 같은 의안은 다시 돌려도 영영 같은 오류 (24차 K3)
    checkShape(res);
    writeLlmCache(dir, key, res);
  }
  return validate(res, evidence);
}

function checkShape(res) {
  const problems = checkRequired(res.data, OPINION_SCHEMA);
  if (problems.length) throw new Error(`LLM 응답 형식 오류: ${problems.slice(0, 3).join('; ')}`);
}

/** 스키마·근거 번호 확인. 통과하지 못한 의견은 버리고 이유를 남긴다 */
export function validate(res, evidence) {
  checkShape(res);
  const ids = new Set(['R', 'A', ...evidence.items.map((b) => b.id), ...evidence.ordinances.map((o) => o.id)]);
  const kept = [], dropped = [];
  for (const o of res.data.opinions) {
    // “B1, O1”을 한 칸에 적거나 “B1(안 제5조)”ㆍ“b1”로 적은 것도 그 번호로 읽는다(2026. 12. 22.)
    //   “B1 및 O1”ㆍ“[B1] 안 제5조”ㆍ“안 제5조(B1)”도 — 번호만 뽑는다. 괄호 밖에 번호가 있으면 괄호 안은 풀이로 본다. 번호가 하나도 없으면 적은 글 그대로(없는 근거로 걸린다)
    const pick = (s) => (s.toUpperCase().match(/(?<![A-Z0-9])(?:[A-Z]\d+|[RA])(?![A-Z0-9])/g) ?? []).map((x) => x.replace(/^([A-Z])0+(?=\d)/, '$1'));
    const ev = [...new Set(o.evidence.flatMap((e) => { const s = String(e), out = pick(s.replace(/[(（][^()（）]*[)）]/g, ' ')), all = out.length ? out : pick(s); return all.length ? all : [s.trim()]; }).filter(Boolean))];
    const unknown = ev.filter((e) => !ids.has(e));
    if (unknown.length) { dropped.push({ ...o, why: `없는 근거 번호: ${unknown.join(', ')}` }); continue; }
    if (!ev.some((e) => /^B\d+$/.test(e))) { dropped.push({ ...o, why: '개정 조항(B) 근거 없음' }); continue; }
    // 지시를 어기고 본문에 근거 번호를 남긴 경우 지운다: “(B2)”, “(A, O3)”
    //   따옴표 안은 조문 글이다 — “등급(A)”의 (A)를 지우면 수정안이 달라진다
    const scrub = (s) => String(s).split(/(“[^”]*”)/).map((x, i) => (i % 2 ? x : x.replace(/\s*[(（]\s*(?:[RA]|[BO]\d+)(?:\s*[,·ㆍ]\s*(?:[RA]|[BO]\d+))*\s*[)）]/g, ''))).join('');
    kept.push({ ...o, provision_text: scrub(o.provision_text), revision: scrub(o.revision), reason: scrub(o.reason), evidence: ev });
  }
  return {
    needReply: res.data.need_reply && kept.length > 0,
    summary: res.data.summary,
    departments: res.data.departments,
    opinions: kept,
    dropped,
    model: res.model,
    provider: res.provider,
    usage: res.usage,
    cached: !!res.cached,
  };
}

/** 근거 번호 → 사람이 읽는 출처 (서식 사유 칸 끝에 붙인다) */
export function evidenceLabel(id, evidence) {
  if (id === 'R') return '제안이유';
  if (id === 'A') return '부칙';
  const b = evidence.items.find((x) => x.id === id);
  if (b) return `안 ${b.where}`;
  const o = evidence.ordinances.find((x) => x.id === id);
  if (o) return `${o.org === (evidence.home ?? '대전광역시') ? '' : orgLabel(o.org, resolveHome(evidence.home ?? '대전광역시')) + ' '}「${o.name}」 ${o.article.replace(/\(.*\)$/, '')}`;
  return id;
}
