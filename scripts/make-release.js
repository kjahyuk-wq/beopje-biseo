#!/usr/bin/env node
// 배포 꾸러미 만들기 — 지금 master(커밋된 것)만 zip 하나로 묶고, 바뀐 내용 한 장을 같이 쓴다.
//   node scripts/make-release.js                 (지난 꾸러미 뒤로 바뀐 것)
//   node scripts/make-release.js --since 2026-11-01
// 결과: release/법제비서_YYYYMMDD_<커밋>.zip, release/법제비서_YYYYMMDD_바뀐내용.txt
// git archive 를 쓰므로 .env·out/·node_modules·author.json·org-settings.json 등 커밋 안 된 파일은 들어가지 않는다.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();

const dirty = git('status', '--porcelain', '--untracked-files=no');
if (dirty) {
  console.error('커밋하지 않은 변경이 있습니다. 꾸러미에는 커밋된 것만 들어갑니다:\n' + dirty);
}

const args = process.argv.slice(2);
const sinceArg = args.includes('--since') ? args[args.indexOf('--since') + 1] : null;
const outDir = join(root, 'release');
mkdirSync(outDir, { recursive: true });
const lastFile = join(outDir, '.last-release');
const lastCommit = existsSync(lastFile) ? readFileSync(lastFile, 'utf8').trim() : '';

const head = git('rev-parse', '--short', 'HEAD');
const now = new Date();
const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
const dotted = `${now.getFullYear()}. ${now.getMonth() + 1}. ${now.getDate()}.`;

const zip = join(outDir, `법제비서_${ymd}_${head}.zip`);
git('archive', '--format=zip', `--prefix=법제비서/`, '-o', zip, 'HEAD');

const range = sinceArg ? ['--since', sinceArg, 'HEAD'] : lastCommit ? [`${lastCommit}..HEAD`] : ['-30', 'HEAD'];
const log = git('log', '--no-merges', '--date=short', '--pretty=format:%ad\t%s', ...range)
  .split('\n').filter(Boolean)
  .map((l) => {
    const [d, s] = l.split('\t');
    const [y, m, dd] = d.split('-').map(Number);
    return `  - ${s} (${y}. ${m}. ${dd}.)`;
  });
const basis = sinceArg ? `${sinceArg} 이후` : lastCommit ? `지난 꾸러미(${lastCommit}) 이후` : '최근 30건';

const note = [
  `법제비서 배포 꾸러미 — ${dotted}`,
  '',
  `□ 판: ${head} (파일 ${zip.split(/[\\/]/).pop()})`,
  `□ 바뀐 내용: ${basis} ${log.length}건`,
  ...(log.length ? log : ['  - 없음']),
  '',
  '□ 설치·갱신 방법',
  '  1. zip 을 풀고, 기존 폴더라면 .env·org-settings.json·out 폴더는 그대로 둡니다(꾸러미에 들어 있지 않음).',
  '  2. 처음 설치라면 폴더에서 npm ci --omit=dev 를 한 번 실행하고, start.bat 으로 켭니다.',
  '  3. 켜진 서버는 껐다가 다시 켜야 새 판이 적용됩니다.',
  '',
].join('\r\n');
const noteFile = join(outDir, `법제비서_${ymd}_바뀐내용.txt`);
writeFileSync(noteFile, '﻿' + note);
writeFileSync(lastFile, head + '\n');

console.log(`만듦: ${zip}\n만듦: ${noteFile}\n바뀐 내용 ${log.length}건 (${basis})`);
