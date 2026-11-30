/**
 * 글자 단위 차이. 법령 문구 비교는 대개 앞뒤가 같고 가운데 몇 글자만 다르므로
 * 공통 앞·뒤를 먼저 잘라 낸 뒤 가운데만 LCS로 맞춘다.
 * 반환: [{ t: 'eq'|'del'|'ins', s }]  (del = a에만, ins = b에만)
 */
export function diffChars(a, b) {
  const A = [...a], B = [...b];
  let p = 0;
  while (p < A.length && p < B.length && A[p] === B[p]) p++;
  let q = 0;
  while (q < A.length - p && q < B.length - p && A[A.length - 1 - q] === B[B.length - 1 - q]) q++;
  const midA = A.slice(p, A.length - q), midB = B.slice(p, B.length - q);
  const out = [];
  const push = (t, s) => { if (!s) return; const last = out.at(-1); if (last?.t === t) last.s += s; else out.push({ t, s }); };
  push('eq', A.slice(0, p).join(''));
  if (midA.length * midB.length > 4_000_000) { push('del', midA.join('')); push('ins', midB.join('')); }
  else {
    const n = midA.length, m = midB.length;
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
      L[i][j] = midA[i] === midB[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (midA[i] === midB[j]) { push('eq', midA[i]); i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) push('del', midA[i++]);
      else push('ins', midB[j++]);
    }
    push('del', midA.slice(i).join(''));
    push('ins', midB.slice(j).join(''));
  }
  push('eq', A.slice(A.length - q).join(''));
  return out;
}
