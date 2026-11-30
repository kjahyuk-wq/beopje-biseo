/**
 * AI 답 캐시 — 같은 공급자·모델·지시문·입력·스키마면 저장해 둔 답을 다시 쓴다 (비용·재현성).
 *   위치: LLM_CACHE_DIR(있으면) / 자동 시험(node --test) 중이면 임시 폴더 / 보통은 out/.cache/<종류>
 *         — 시험이 저장소 out/.cache에 흉내 AI 답을 쌓지 않게 (24차 K12)
 *   읽기: 반쯤 쓴 파일·깨진 JSON은 캐시가 없는 것으로 본다 (그 입력이 영영 실패하지 않게)
 *   쓰기: 형식 검사를 통과한 답만, 임시 파일에 쓴 뒤 이름을 바꾼다 (24차 K3·D7)
 * 열쇠 계산은 예전과 같다 — 저장된 답을 그대로 다시 쓴다.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT } from '../config.js';

let testDir;
/** 캐시 폴더 (sub: 'llm' 의견조회 · 'llm-amend' 개정 · 'llm-enact' 제정) */
export function llmCacheDir(sub) {
  if (process.env.LLM_CACHE_DIR) return path.join(path.resolve(process.env.LLM_CACHE_DIR), sub);
  if (process.env.NODE_TEST_CONTEXT) {
    if (!testDir) {
      testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'regulation-agent-test-llm-'));
      process.once('exit', () => { try { fs.rmSync(testDir, { recursive: true, force: true }); } catch { /* 임시 폴더 — 못 지워도 괜찮음 */ } });
    }
    return path.join(testDir, sub);
  }
  return path.join(ROOT, 'out', '.cache', sub);
}

/** 열쇠 = [공급자 이름, 모델, 지시문, 입력, 스키마]의 sha1 */
export const llmCacheKey = (parts) => crypto.createHash('sha1').update(JSON.stringify(parts)).digest('hex');

/** 저장된 답 { ...답, cached: true } 또는 null (없거나 깨졌으면) */
export function readLlmCache(dir, key) {
  try { return { ...JSON.parse(fs.readFileSync(path.join(dir, key + '.json'), 'utf8')), cached: true }; } catch { return null; }
}

/** 답 저장 — 임시 파일에 쓰고 이름을 바꿔, 쓰다 끊겨도 반쪽 파일이 남지 않게 */
export function writeLlmCache(dir, key, res) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, key + '.json');
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(res));
  fs.renameSync(tmp, file);
}
