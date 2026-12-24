/**
 * 건강검진을 서버와 다른 일꾼(worker thread)에서 돌린다 (2026. 11. 27.)
 * 판정 단계는 자치법규 수백~천 건을 한꺼번에 계산해, 서버 안에서 돌리면 그동안 화면 요청에 대답하지 못했다(1분쯤 접속 멈춤).
 * 판정 규칙·결과는 같다 — 같은 runCheckup을 그대로 부르고, 요청한 사람의 기관·담당자(context)만 넘겨받는다.
 */
import { parentPort, workerData, isMainThread, Worker } from 'node:worker_threads';
import { runWithContext } from '../context.js';

/** 서버 쪽: 일꾼을 띄워 { result, range }를 받는다. log는 진행 문구를, progress는 단계·몇 번째인지(진행 막대)를 화면으로 */
export function runCheckupInWorker({ ctx = null, log = () => {}, progress = () => {} } = {}) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { ctx } });
    let done = false;
    w.on('message', (m) => {
      if (m.log != null) return log(m.log);
      if (m.progress) return progress(...m.progress);
      done = true;
      if (m.error) { const e = new Error(m.error); if (m.stack) e.stack = m.stack; reject(e); } else resolve({ result: m.result, range: m.range, fallback: m.fallback });
    });
    w.on('error', (e) => { if (!done) { done = true; reject(e); } });
    w.on('exit', (code) => { if (!done) { done = true; reject(new Error(`건강검진 일꾼이 멈췄습니다(코드 ${code}).`)); } });
  });
}

if (!isMainThread && parentPort) {
  const { loadEnv } = await import('../config.js');
  loadEnv();
  const { runCheckup } = await import('./index.js');
  const { trackDataRange, trackFallback, useLawIndex } = await import('../law/api.js');
  const log = (s) => parentPort.postMessage({ log: s });
  useLawIndex({ log }); // 법령마다 하나씩 묻지 않고 전체 목록 한 번으로 — 판정은 같다
  const progress = (...a) => parentPort.postMessage({ progress: a });
  // 법제처에 닿지 못해 지난 자료로 답한 수도 여기서 세어 넘긴다(서버의 trackFallback은 이 일꾼 안을 못 본다)
  const go = () => trackFallback(() => trackDataRange(() => runCheckup({ log, progress }))).then(({ result, fallback }) => ({ ...result, fallback }));
  try {
    const { result, range, fallback } = await (workerData?.ctx ? runWithContext(workerData.ctx, go) : go());
    parentPort.postMessage({ result, range, fallback });
  } catch (e) {
    parentPort.postMessage({ error: e?.message ?? String(e), stack: e?.stack });
  }
}
