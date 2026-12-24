/**
 * 저장된 AI 답 — AI 키가 없는 PC(심사·시연)에서 예시 입력의 개정·제정·검토의견을 보여 주기 위한 것.
 *
 * 같은 지시문·입력이면 요청이 글자까지 같으므로(날짜·담당자 정보가 들어가지 않는다), 요청을 열쇠로 답을 찾는다.
 *   기록: LLM_RECORD=1 로 예시 흐름을 돌리면 out/llm-record/<열쇠>.json 에 요청 이름과 답이 쌓인다
 *   묶기: node scripts/build-snapshot.js → snapshot/llm-replay.json.gz
 *   쓰기: AI 키가 없으면 저장된 답으로 동작 (LLM_REPLAY=1 이면 키가 있어도 저장된 답만)
 * 저장본에 없는 요청(예시와 다른 입력)은 “저장된 답이 없습니다”로 멈춘다 — 새 입력에는 AI 키가 필요하다.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { ROOT } from '../config.js';
import { byokOff } from './personal.js';

export const REPLAY_FILE = path.join(ROOT, 'snapshot', 'llm-replay.json.gz');
export const LLM_RECORD_DIR = path.join(ROOT, 'out', 'llm-record');

// 띄어쓰기·줄바꿈 차이는 같은 요청으로 (화면에서 붙여 넣은 입력의 줄 끝 차이 등)
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const replayKey = ({ system, user, schema, name }) =>
  crypto.createHash('sha1').update([name ?? '', norm(system), norm(user), JSON.stringify(schema ?? {})].join('\u0000')).digest('hex');

let saved;
function loadReplay() {
  if (saved !== undefined) return saved;
  saved = null;
  try { if (fs.existsSync(REPLAY_FILE)) saved = JSON.parse(zlib.gunzipSync(fs.readFileSync(REPLAY_FILE)).toString('utf8')); } catch { saved = null; }
  return saved;
}

export function replayProvider({ aiOff = false, example = false } = {}) {
  const s = loadReplay();
  if (!s) return null;
  return {
    name: 'replay',
    model: `저장된 AI 답 (${s.model}, ${s.date})`,
    async generateJson(req) {
      // “N번 개정됨”은 현행 판까지 세도록 바로잡아 하나 늘었다(2026. 12. 23.) — 그 전에 받아 둔 답도 찾게 하나 적은 수로 한 번 더
      const fewer = String(req.user ?? '').replace(/(이 조례 시행 뒤 이 법령은 )(\d+)(번 개정됨)/, (_, a, n, b) => `${a}${n - 1}${b}`);
      const hit = s.data[replayKey(req)] ?? s.data[replayKey({ ...req, user: fewer })];
      // 시연 점검(2026. 11. 21.): ④ 결과의 “제정안 만들기 →”, ① 다른 법의 “이 개정에 맞춰 고치기”처럼 예시 밖 요청은 여기서 끝난다 — 무엇을 하면 되는지 짧게
      // 서버 AI를 꺼 둔 서버(AI_MODE=off): 새 요청은 설치한 분이 아니라 본인 키로
      // 예시 작업(키가 있어도 저장된 답만): 저장된 답이 없으면 AI를 부르지 않고 까닭을 알린다
      if (!hit && example) throw new Error('예시는 저장된 AI 답으로만 만듭니다(내 AI 키나 서버 AI를 부르지 않습니다). 이 입력은 저장된 AI 답이 없어 만들지 않았습니다 — 대전광역시·충청북도 예시만 저장되어 있고, 법령 자료가 저장한 때와 달라졌어도 이렇게 됩니다. 예시 글을 고쳐 내 요청으로 시작하면 AI가 새로 씁니다(AI 연결이 있을 때).');
      if (!hit && aiOff) throw new Error('이 서버는 AI를 꺼 두어 예시와 같은 입력만 만들 수 있습니다. 이 요청은 저장된 AI 답이 없어 만들지 않았습니다 — ' + (byokOff() ? '‘예시 넣기’로 해 보세요.' : '‘예시 넣기’로 해 보시거나, 새 요청은 설정 › 내 AI 키에 본인 키를 연결한 뒤 하세요.'));
      if (!hit) throw new Error('키 없는 시연 모드라 예시와 같은 입력만 만들 수 있습니다. 이 요청은 저장된 AI 답이 없어 만들지 않았습니다 — ‘예시 넣기’로 해 보시거나, 새 요청은 AI 키를 넣고 하세요(설치한 분께 ‘npm run setup’ 부탁).');
      return { ...hit, provider: 'replay', model: `${hit.model} · 저장된 답`, usage: { input: 0, output: 0 } };
    },
  };
}

/** 실제 공급자를 감싸 요청·답을 out/llm-record에 남긴다 */
export function recordingProvider(inner) {
  return {
    ...inner,
    // 이름을 달리해 지난 AI 답 캐시(out/…/llm)를 건너뛴다 — 캐시에서 나온 답은 기록되지 않으므로
    name: inner.name + '·기록',
    async generateJson(req) {
      const res = await inner.generateJson(req);
      fs.mkdirSync(LLM_RECORD_DIR, { recursive: true });
      fs.writeFileSync(path.join(LLM_RECORD_DIR, replayKey(req) + '.json'), JSON.stringify({ name: req.name, data: res.data, model: res.model }));
      return res;
    },
  };
}

/** 저장된 AI 답으로 도는 공급자인가 */
export const isReplay = (llm) => llm?.name === 'replay';
/** 진행 로그의 기다림 안내 — 저장된 답은 바로 읽으므로 “1~3분”이라 하지 않는다 (로그 표시만, AI에 보내는 글과 무관) */
export const aiWaitNote = (llm) => (isReplay(llm) ? '저장된 AI 답을 읽는 중' : 'AI가 쓰는 중 — 보통 1~3분');
/**
 * AI 작업 시작 로그 한 줄. 저장된 답으로 돌 때는 출처를 미리 말하지 않는다 — 이 PC가 같은 요청에 받아 둔 답(out/.cache)을
 * 먼저 보고 없을 때만 저장된 AI 답을 읽으므로, 두 번째 실행부터는 지난 결과가 쓰인다. 실제 출처는 끝 줄에 aiSourceTag로 하나만.
 */
export const aiStartLine = (what, llm) => (isReplay(llm) ? `${what}: AI 답 읽는 중…` : `${what}: ${llm.name} · ${llm.model}… (${aiWaitNote(llm)})`);
/** 어떤 AI로 도는지 한 줄 — 저장된 답이면 “모드”라고 밝혀 끝 줄의 출처(지난 결과 재사용·저장된 AI 답)와 둘로 읽히지 않게 (로그 표시만) */
export const aiModeLine = (llm) => `AI: ${isReplay(llm) ? dotDates(String(llm.model).replace(/^저장된 AI 답/, '저장된 AI 답 모드')) : `${llm.name} · ${llm.model}`}`;
/** AI 답이 실제로 어디서 왔는지 한 낱말 — 이 PC의 지난 결과(cached)가 먼저, 아니면 저장된 AI 답, AI가 새로 썼으면 null */
export const aiSourceTag = (res, llm) => (res?.cached ? '지난 결과 재사용' : isReplay(llm) ? '저장된 AI 답' : null);
/** 보고서의 모델 이름 — 이 PC의 지난 결과를 다시 썼으면 “· 저장된 답”을 떼어 출처(지난 결과 재사용)를 하나만 */
export const modelLabel = (res) => (res?.cached ? String(res.model ?? '').replace(/ · 저장된 답$/, '') : res?.model ?? '');
/**
 * 보고서에 적는 “무엇으로 썼나” 한 줄 — 검토의견·개정·제정 보고서가 같은 꼴로 (영어 공급자 이름 “replay”·“manual”을 보이지 않게)
 *   AI가 새로 씀: “anthropic claude-opus-5-5” / 저장된 AI 답: “저장된 AI 답 (claude-opus-5-5)” / 수정 지시 파일: 그 이름(“지시 파일(edits.json)”)
 *   이 PC의 지난 결과를 다시 썼는지는 보고서에 적지 않는다 — 받는 사람에게는 뜻이 없어 진행 기록(aiSourceTag)에만(39차 2-2).
 *   저장된 AI 답이면 “저장된 AI 답”은 남긴다(키 없는 PC임이 보이게, 31차)
 */
export function aiLabel(res) {
  if (!res) return '';
  const model = String(res.model ?? '').replace(/ · 저장된 답$/, '');
  if (res.provider === 'manual') return model;
  return res.provider === 'replay' ? `저장된 AI 답 (${model})` : [res.provider, model].filter(Boolean).join(' ');
}
/** 사람이 읽는 날짜 꼴 — 글 속의 2026-10-07을 2026. 10. 7.로 (로그·화면 표시만, 캐시 열쇠인 llm.model 자체는 그대로) */
const dotDates = (s) => String(s ?? '').replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, y, m, d) => `${y}. ${+m}. ${+d}.`);

/**
 * AI가 쓴 결과인가 — 서버 AI·내 키·저장된 AI 답(replay)이면 참. 수정 지시 파일·MCP 수정 목록(provider 'manual')처럼 규칙(코드)만으로 만든 결과는 거짓
 * 「공공 AI 서비스 UI/UX 가이드라인」(행정안전부·NIA, 2026. 11.) 4-3-a·4-4-b, 「공공부문 인공지능 윤리기준」(행정안전부, 2026. 10.) 22 — AI가 만든 결과임을 표시
 */
export const isAiDraft = (res) => !!res?.provider && res.provider !== 'manual';
/** 보고서·한글 파일에 붙이는 AI 표시 문구 */
export const AI_NOTE = 'AI가 쓴 초안입니다. 확정된 사실이 아니니 담당자가 확인하세요.';
export const AI_NOTE_HWPX = `※ ${AI_NOTE} 확인한 뒤 이 줄은 지우세요.`;
