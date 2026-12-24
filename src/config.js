/**
 * 저장소 루트 .env → process.env (이미 설정된 환경변수는 덮어쓰지 않는다).
 * 키·설정은 .env에만 두고 저장소에는 올리지 않는다 (.env.example 참고).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** 그 시각(ms)의 한국 날짜 'YYYY-MM-DD' */
export const kstDate = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);
/** 한국 시각의 오늘 'YYYY-MM-DD' */
export const kstToday = () => kstDate(Date.now());
/** 한국 시각의 올해 */
export const kstYear = () => new Date(Date.now() + 9 * 3600e3).getUTCFullYear();

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let loaded = false;
export function loadEnv() {
  if (loaded) return;
  loaded = true;
  const f = path.join(ROOT, '.env');
  if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env) && m[2] !== '') process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

/** 파일을 통째로 적는다 — 임시 이름에 쓰고 이름을 바꿔, 쓰다 끊기거나 다른 작업이 읽는 중이어도 반쪽 파일이 보이지 않게(2026. 12. 24.) */
export function writeWhole(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  try { fs.writeFileSync(tmp, data); fs.renameSync(tmp, file); } catch (e) {
    // 윈도우: 다른 작업이 그 파일을 읽는 중이면 이름을 못 바꾼다 — 임시 파일은 지우고 그대로 쓴다
    fs.rmSync(tmp, { force: true });
    if (!/^(EPERM|EACCES|EBUSY)$/.test(e.code)) throw e;
    fs.writeFileSync(file, data);
  }
}
/** 받아 둔 JSON — 없거나 깨졌으면 undefined(다시 받게) */
export function readWhole(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return undefined; }
}
