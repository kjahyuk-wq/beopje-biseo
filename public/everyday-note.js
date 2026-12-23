/**
 * 조례 찾기에서 일상어를 법령 용어로 바꿔 함께 찾았을 때 목록 위에 보일 한 줄 (2026. 12. 17.)
 *   ‘킥보드’ 대신 ‘개인형 이동장치’로도 찾았습니다
 * 서버(/api/ordinances)가 그렇게 찾은 줄에 via(법령 용어)·viaFrom(친 낱말)을 단다(src/law/everyday.js).
 */

/** 받침이 있으면(ㄹ 받침 빼고) ‘으로’, 아니면 ‘로’ */
export function ro(word) {
  const c = String(word ?? '').trim().slice(-1).charCodeAt(0);
  if (!(c >= 0xac00 && c <= 0xd7a3)) return '로';
  const jong = (c - 0xac00) % 28;
  return jong && jong !== 8 ? '으로' : '로';
}

/** 찾은 목록 → 안내 한 줄 (바꿔 찾은 것이 없으면 빈 글) */
export function everydayNote(rows) {
  const by = new Map();
  for (const r of rows ?? []) {
    if (!r?.via || !r?.viaFrom) continue;
    if (!by.has(r.viaFrom)) by.set(r.viaFrom, []);
    if (!by.get(r.viaFrom).includes(r.via)) by.get(r.viaFrom).push(r.via);
  }
  if (!by.size) return '';
  const parts = [...by].map(([from, tos]) => `‘${from}’ 대신 ${tos.map((t) => `‘${t}’`).join('ㆍ')}`);
  const last = [...by.values()].at(-1).at(-1);
  return `${parts.join(', ')}${ro(last)}도 찾았습니다`;
}
