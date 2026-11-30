/**
 * 같은 작업 요청 알아보기 — 화면에서 파일을 읽는 사이 단추를 두 번 눌러도 같은 작업(개정이면 AI 호출)이 둘 생기지 않게 (24차 K7).
 * 기관·종류·입력·올린 파일(이름과 내용)이 모두 같으면 같은 요청이다.
 */
import crypto from 'node:crypto';

export function jobFingerprint(org, body) {
  const files = (Array.isArray(body?.files) ? body.files : []).map((f) => [f?.path ?? f?.name, f?.data]);
  return crypto.createHash('sha1').update(JSON.stringify([org, body?.type, body?.params ?? {}, files])).digest('hex');
}

/** 진행 중인 같은 요청의 작업 (없으면 undefined) */
export const sameRunningJob = (jobs, fingerprint) => [...jobs.values()].find((j) => j.status === 'running' && j.fingerprint === fingerprint);
