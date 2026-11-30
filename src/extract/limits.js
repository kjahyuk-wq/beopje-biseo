/**
 * 올린 문서(HWPX·HWP·엑셀)를 읽을 때의 상한 — 파일 속 숫자 하나(칸 병합 값, 병합 범위, 칸 주소)로
 * 메모리가 폭주하거나 서버가 멈추지 않게. 실제 문서는 이 값에 한참 못 미친다(대비표는 2~4열, 위임사항 엑셀은 열 수십 개).
 */
/** 표 한 행의 칸 수 (한글 표 열 주소 + 병합 폭, 엑셀 열 번호) */
export const MAX_COLS = 512;
/** 한 문서에서 펼친 표 칸 수 합계 */
export const MAX_CELLS = 2_000_000;

/** 상한에 걸린 오류 표시 — 부르는 쪽이 “파일이 깨졌을 수 있습니다” 같은 다른 안내로 감싸지 않게 */
export const LIMIT = 'DOC_LIMIT';
export const limitError = (msg) => Object.assign(new Error(msg), { code: LIMIT });
export const tableError = (why) => limitError(`표 형식이 이상해서 읽지 않았습니다(${why}) — 한글·엑셀에서 다시 저장해 올려 주세요.`);

/** 열 자리(0부터)와 병합 폭이 상한 안인지 — 넘으면 오류 */
export function checkCols(col, span = 1) {
  if (!Number.isFinite(col) || col < 0 || col + span > MAX_COLS) throw tableError(`한 행이 ${MAX_COLS}칸을 넘음`);
}

/** 펼친 칸 수를 세다가 합계 상한을 넘으면 오류 — cellBudget() 하나를 문서 하나에 쓴다 */
export function cellBudget(max = MAX_CELLS) {
  let n = 0;
  return (k) => { n += k; if (n > max) throw tableError(`표 칸이 모두 ${max.toLocaleString('ko-KR')}개를 넘음`); };
}
