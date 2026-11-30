// Edge(없으면 Chrome) 실행 파일 찾기 — 화면 그림 찍기(manual-shots.js)와 PDF 만들기(build-manual.js)가 함께 쓴다
import fs from 'node:fs';

const PATHS = [
  process.env.EDGE_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium',
].filter(Boolean);
export const findEdge = () => PATHS.find((p) => fs.existsSync(p)) ?? null;
