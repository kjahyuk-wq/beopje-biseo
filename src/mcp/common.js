/**
 * MCP 도구가 함께 쓰는 것 — 1단계(tools.js)와 2단계(draft-check.js, amend.js).
 * 오류 종류, 입력 다듬기, 지자체 이름 읽기, 법제처 조회 감싸기(키 없음·연결 실패 안내, 인증키 가리기).
 */
import { resolveHome } from '../home.js';
import { lawOc, maskOc, dotDate, snapshotInfo, trackFallback } from '../law/api.js';

export const CAUTION = '자동 점검 결과이며 법률 자문이 아닙니다. 고치기 전에 원문과 현행 법령을 확인하세요.';
export const NO_KEY = '법제처 키가 없어 저장본만 봤습니다';

/** 도구가 사용자에게 그대로 알릴 오류(이름을 못 읽음 등) — 서버가 isError 응답으로 바꾼다 */
export class ToolError extends Error {}

export const str = (v) => (typeof v === 'string' ? v.replace(/[\s\u0000-\u001f\u007f]+/g, ' ').trim() : '');
export const clampInt = (v, d, lo, hi) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
export const dot = (d) => (d ? dotDate(d) : null);

/** 지자체 이름 읽기 — 줄임말·옛 이름은 src/home.js resolveHome 이 푼다. 빈 이름은 받지 않는다(조용히 대전으로 돌리지 않게) */
export function homeOf(input) {
  const name = str(input);
  if (!name) throw new ToolError('지자체 이름을 적어 주세요. 예) 대전광역시, 대전 서구, 경기도 수원시');
  try { return resolveHome(name); } catch (e) {
    throw new ToolError(`${e.message}. 시·도 이름부터 적어 주세요(시·군·구는 “대전 서구”처럼 시·도 뒤에).`);
  }
}

/** 법제처 조회를 돌리고 키 없음·연결 실패 안내를 붙인다. 오류 글의 인증키는 가린다 */
export async function withLaw(fn) {
  const keyless = !lawOc();
  const notes = [];
  if (keyless) notes.push(`${NO_KEY}${snapshotInfo()?.date ? ` (저장본 ${dotDate(snapshotInfo().date)} 기준)` : ''}. 저장본에 없는 자료는 나오지 않습니다.`);
  try {
    const { result, fallback } = await trackFallback(fn);
    if (!keyless && fallback.count) notes.push('법제처에 닿지 못해 일부는 지난 조회 저장본으로 답했습니다.');
    return { result, notes, keyless };
  } catch (e) {
    if (e instanceof ToolError) throw e;
    return { result: null, notes, keyless, failed: keyless ? '저장본에 이 자료가 없습니다. 법제처 인증키(LAW_OC)를 설정하면 조회할 수 있습니다.' : maskOc(e.message) };
  }
}
/** 조례안 붙임 서류 갈래 (src/mcp/cost.js) — 제정·개정 한글 도구의 cost_docs 칸이 함께 쓴다 */
export const COST_DOCS = ['비용추계서', '미첨부 사유서', '둘 다'];
export const noteOf = (notes) => (notes.length ? { 안내: notes.join(' ') } : {});

/** 한글 파일을 응답에 담아 받기(write_*_hwpx) — 받는 주소가 막히는 곳에서 */
export const RETURN_FILE = { type: 'boolean', description: '참이면 한글 파일을 응답에 바로 담아 준다(선택, 파일 하나 2MB까지). 받는 주소가 막히는 곳(허용 도메인만 되는 클라우드·행정망 PC)에서 쓴다' };
