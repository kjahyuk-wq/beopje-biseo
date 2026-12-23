/**
 * 정비안 만들기를 서버와 다른 일꾼(worker thread)에서 돌린다 — 한글 파일 수십 개를 만드는 4~6초 동안 서버가 다른 사람 요청에 대답하지 못했다.
 * 만드는 것은 같다(runBulk·runFix 그대로). 까닭과 틀은 src/checkup/worker.js와 같다.
 */
import { parentPort, workerData, isMainThread, Worker } from 'node:worker_threads';
import { runWithContext } from '../context.js';

/** 서버 쪽: { bulk, fix, fallback }. log는 진행 문구를 화면으로 */
export function runFixInWorker(checkup, { ctx = null, bulkDir, fixDir, noticeDate = null, log = () => {} }) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { ctx, checkup, bulkDir, fixDir, noticeDate } });
    let done = false;
    w.on('message', (m) => {
      if (m.log != null) return log(m.log);
      done = true;
      if (m.error) { const e = new Error(m.error); if (m.stack) e.stack = m.stack; reject(e); } else resolve({ bulk: Object.assign(m.bulk, m.bulkMore), fix: m.fix, fallback: m.fallback });
    });
    w.on('error', (e) => { if (!done) { done = true; reject(e); } });
    w.on('exit', (code) => { if (!done) { done = true; reject(new Error(`정비안 일꾼이 멈췄습니다(코드 ${code}).`)); } });
  });
}

if (!isMainThread && parentPort && workerData?.bulkDir) {
  const { loadEnv } = await import('../config.js');
  loadEnv();
  const { runBulk } = await import('./bulk.js');
  const { runFix } = await import('./fix.js');
  const { trackFallback } = await import('../law/api.js');
  const { checkup, bulkDir, fixDir, noticeDate, ctx } = workerData;
  const log = (s) => parentPort.postMessage({ log: s });
  const go = () => trackFallback(async () => ({ bulk: await runBulk(checkup, { outDir: bulkDir, noticeDate, log }), fix: await runFix(checkup, { outDir: fixDir, noticeDate, log }) }));
  try {
    const { result: { bulk, fix }, fallback } = await (ctx ? runWithContext(ctx, go) : go());
    // 배열에 붙인 값(failed·council …)은 따로 넘긴다
    parentPort.postMessage({ bulk: [...bulk], bulkMore: Object.fromEntries(Object.entries(bulk).filter(([k]) => !/^\d+$/.test(k))), fix, fallback });
  } catch (e) {
    parentPort.postMessage({ error: e?.message ?? String(e), stack: e?.stack });
  }
}
