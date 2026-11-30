#!/usr/bin/env node
/**
 * 법제처 저장본 만들기 — 인증키 없이(또는 IP가 등록되지 않은 PC에서) 예시 흐름이 돌게 한다.
 *
 *   1) LAW_RECORD=1 로 예시 흐름을 돌린다 → 쓴 응답의 열쇠가 out/law-record.txt에 쌓인다
 *   2) node scripts/build-snapshot.js     → 받아 둔 응답(out/.cache, LAW_CACHE_DIR이 있으면 그곳)에서 그 응답만 모아 snapshot/law-api.json.gz
 *      --merge          기존 저장본에 더한다 (기본은 새로 만든다)
 *      --allow-missing  캐시에 없는 열쇠가 있어도 만든다 (기본은 멈춘다 — 캐시 위치를 잘못 줘 거의 빈 저장본으로 덮어쓰지 않게)
 *   AI 답: LLM_RECORD=1로 함께 돌리면 out/llm-record의 요청·답을 snapshot/llm-replay.json.gz로 묶는다
 *   기록 파일의 “elis:” 줄(훈령·예규)은 여기서 묶지 않는다 — scripts/build-elis-snapshot.js가 따로 묶는다
 *
 * 응답에 든 인증키(OC=…)는 out/.cache에 쓸 때 이미 가려져 있고, 여기서도 한 번 더 확인한다.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ROOT, loadEnv, kstToday } from '../src/config.js';
import { SNAPSHOT_FILE, SNAPSHOT_META, RECORD_FILE, lawOc, maskOc } from '../src/law/api.js';
import { REPLAY_FILE, LLM_RECORD_DIR } from '../src/llm/replay.js';

/** 받아 둔 응답 위치 — api.js와 같게 LAW_CACHE_DIR를 따른다 */
export const cacheDir = (env = process.env) => (env.LAW_CACHE_DIR ? path.resolve(env.LAW_CACHE_DIR) : path.join(ROOT, 'out', '.cache'));

/**
 * 기록된 열쇠 → 저장본 내용 { data, annex, missing, elis }
 *   annex:열쇠 — 별표 첨부 파일(base64), elis:열쇠 — 훈령·예규(따로 묶으므로 세기만), 나머지 — 법제처 응답
 */
export function collectSnapshot(keys, cache, old = {}) {
  const data = { ...old.data }, annex = { ...old.annex };
  let missing = 0, elis = 0;
  for (const k of keys) {
    if (k.startsWith('elis:')) { elis++; continue; }
    if (k.startsWith('annex:')) {
      const f = path.join(cache, 'annex', k.slice(6) + '.bin');
      if (fs.existsSync(f)) annex[k.slice(6)] = fs.readFileSync(f).toString('base64'); else missing++;
      continue;
    }
    const f = path.join(cache, k + '.json');
    if (!fs.existsSync(f)) { missing++; continue; }
    data[k] = maskOc(fs.readFileSync(f, 'utf8'));
  }
  return { data, annex, missing, elis };
}

function main() {
  loadEnv();
  const CACHE = cacheDir();
  if (!fs.existsSync(RECORD_FILE)) { console.error(`${RECORD_FILE}이 없습니다. 먼저 LAW_RECORD=1 로 예시 흐름을 돌리세요.`); process.exit(1); }
  const keys = [...new Set(fs.readFileSync(RECORD_FILE, 'utf8').split(/\r?\n/).filter(Boolean))];
  const old = process.argv.includes('--merge') && fs.existsSync(SNAPSHOT_FILE) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(SNAPSHOT_FILE)).toString('utf8')) : {};
  const { data, annex, missing, elis } = collectSnapshot(keys, CACHE, old);
  if (missing && !process.argv.includes('--allow-missing')) {
    console.error(`받아 둔 응답에 없는 열쇠가 ${missing}건이라 저장본을 만들지 않았습니다 (찾은 곳: ${CACHE}). 캐시 위치(LAW_CACHE_DIR)를 확인하거나, 빠져도 되면 --allow-missing을 붙이세요.`);
    process.exit(1);
  }
  const text = JSON.stringify({ date: kstToday(), data, annex });
  // 인증키 글자 자체가 어디에든 있으면 멈춘다 (주소의 OC=… 꼴만이 아니라)
  const oc = lawOc();
  if (oc && oc.length >= 4 && text.includes(oc)) { console.error('저장본에 인증키 글자가 남아 있어 멈춥니다.'); process.exit(1); }
  fs.mkdirSync(path.dirname(SNAPSHOT_FILE), { recursive: true });
  const gz = zlib.gzipSync(text, { level: 9 });
  fs.writeFileSync(SNAPSHOT_FILE, gz);
  fs.writeFileSync(SNAPSHOT_META, JSON.stringify({ date: JSON.parse(text).date, count: Object.keys(data).length, annex: Object.keys(annex).length }) + '\n');
  console.log(`저장본 ${Object.keys(data).length}건 · 별표 파일 ${Object.keys(annex).length}개 (기록 ${keys.length}건, 캐시에 없음 ${missing}건${elis ? `, 훈령·예규 ${elis}건은 build-elis-snapshot.js 몫` : ''}) → ${path.relative(ROOT, SNAPSHOT_FILE)} ${(gz.length / 1048576).toFixed(1)}MB`);

  // 저장된 AI 답 — LLM_RECORD=1로 돌린 예시 흐름의 요청·답 (out/llm-record) → snapshot/llm-replay.json.gz
  if (fs.existsSync(LLM_RECORD_DIR)) {
    // 이번에 다시 받지 않은 예시의 답은 저장본에 남겨 둔다
    let ai = {};
    try { ai = JSON.parse(zlib.gunzipSync(fs.readFileSync(REPLAY_FILE))).data ?? {}; } catch { /* 저장본이 없으면 기록만으로 */ }
    for (const f of fs.readdirSync(LLM_RECORD_DIR).filter((n) => n.endsWith('.json'))) ai[f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(LLM_RECORD_DIR, f), 'utf8'));
    const models = [...new Set(Object.values(ai).map((x) => x.model))];
    const out = zlib.gzipSync(JSON.stringify({ date: kstToday(), model: models.join(', '), data: ai }), { level: 9 });
    fs.writeFileSync(REPLAY_FILE, out);
    console.log(`저장된 AI 답 ${Object.keys(ai).length}건 (${models.join(', ')}) → ${path.relative(ROOT, REPLAY_FILE)} ${(out.length / 1024).toFixed(0)}KB`);
  }
}

// 명령으로 돌릴 때만 (시험은 함수만 불러 쓴다)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
