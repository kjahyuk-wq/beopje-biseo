/**
 * 처음 설치할 때 한 번 — npm run setup
 *   1) Node.js 버전 확인 (20 이상)
 *   2) .env 만들기: 법제처 인증키(LAW_OC)·Claude API 키·관리자 암호(ADMIN_KEY)를 물어서 채운다 (이미 있으면 Enter로 그대로 둠)
 *   3) 법제처 연결 확인
 * 키·암호 값은 화면에 다시 보여 주지 않는다. .env는 저장소에 올라가지 않는다(.gitignore).
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { envGet, envSet, isKeyless, finishMessage, adminKeyProblem } from './setup-env.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV = path.join(ROOT, '.env');
const EXAMPLE = path.join(ROOT, '.env.example');

const major = +process.versions.node.split('.')[0];
if (major < 20) {
  console.error(`Node.js ${process.versions.node} — 20 이상이 필요합니다. https://nodejs.org 에서 LTS를 설치하세요.`);
  process.exit(1);
}

let text = fs.existsSync(ENV) ? fs.readFileSync(ENV, 'utf8') : fs.readFileSync(EXAMPLE, 'utf8');
const get = (k) => envGet(text, k);
const set = (k, v) => { text = envSet(text, k, v); };

// 줄을 받아 두는 방식 — 붙여 넣기·파이프로 여러 줄이 한꺼번에 와도 질문마다 한 줄씩 쓴다
const rl = readline.createInterface({ input: process.stdin });
const lines = [];
let waiter = null, closed = false;
rl.on('line', (l) => (waiter ? (waiter(l), waiter = null) : lines.push(l)));
rl.on('close', () => { closed = true; waiter?.(''); });
const nextLine = () => (lines.length ? Promise.resolve(lines.shift()) : closed ? Promise.resolve('') : new Promise((r) => { waiter = r; }));

console.log('법제비서(규정 제·개정 에이전트) — 처음 설정\n');
// check(값) → 문제 안내('' 이면 통과). 문제가 있으면 세 번까지 다시 묻고, 그래도 안 되면 넣지 않는다
const ask = async (k, label, help, check = () => '') => {
  const has = !!get(k);
  console.log(`${label}${has ? ' (이미 있음 — Enter면 그대로)' : ''}\n  ${help}`);
  for (let tries = 0; tries < 3; tries++) {
    process.stdout.write('  > ');
    const v = (await nextLine()).trim();
    const problem = v && check(v);
    if (!problem) { if (v) set(k, v); break; }
    console.log(`  ${problem}${tries < 2 ? '' : ' — 이번에는 넣지 않았습니다.'}`);
  }
  console.log('');
};
await ask('LAW_OC', '법제처 OPEN API 인증키(OC)', 'open.law.go.kr → 로그인 → OPEN API 신청에서 받은 OC 값 (보통 가입 이메일의 @ 앞부분)\n  (없으면 Enter — 대전광역시·충청북도 예시는 저장해 둔 법제처 자료로 동작)');
await ask('ANTHROPIC_API_KEY', 'Claude API 키', 'console.anthropic.com → API Keys\n  (없으면 Enter — 예시 입력은 저장된 AI 답으로 끝까지 되고, 대조·영향 찾기·건강검진 같은 규칙 기능도 된다. 새 입력의 개정·제정·검토의견만 키가 필요)');
await ask('ADMIN_KEY', '관리자 암호(기관 설정을 화면에서 고칠 때)', '설정 › 기관 설정에서 절차·심의회 일정, 기관별 암호, AI 모델을 고칠 때 여는 운영자 암호\n  (없으면 Enter — 기관 설정은 보기만 되고 나머지 기능은 그대로. 나중에 npm run setup으로 넣을 수 있음)\n  (8자 이상)', adminKeyProblem);
rl.close();

// 키를 넣지 않아도 .env를 만든다(키 칸은 빈 채로) — start.bat·start.command는 .env가 있으면 다시 묻지 않는다.
// LLM_PROVIDER(Ollama 등)로 AI를 쓰는 .env는 키 없이가 아니다
const keyless = isKeyless(text);
fs.writeFileSync(ENV, text);
console.log(keyless
  ? `키 없이 쓰기로 저장했습니다: ${ENV} (키 칸은 비어 있음 — 다음부터 묻지 않습니다. 키를 넣으려면 npm run setup)`
  : `.env 저장: ${ENV}`);

// 법제처 연결 확인 — 조례 한 건 검색
const oc = get('LAW_OC');
if (!oc) console.log(fs.existsSync(path.join(ROOT, 'snapshot', 'law-api.json.gz'))
  ? '※ 법제처 인증키가 없어 저장본으로 동작합니다 — 예시(examples/)와 대전광역시·충청북도 기준 흐름(개정·제정·위임사항·건강검진)만 됩니다.'
  : '※ 법제처 인증키가 없어 영향 조례 찾기·조례 개정·제정은 쓸 수 없습니다.');
else {
  try {
    const u = new URL('https://www.law.go.kr/DRF/lawSearch.do');
    for (const [k, v] of Object.entries({ OC: oc, target: 'ordin', type: 'JSON', query: '행정기구', display: 1 })) u.searchParams.set(k, v);
    const t = await (await fetch(u, { signal: AbortSignal.timeout(20000) })).text();
    if (t.trim().startsWith('{') && JSON.parse(t).OrdinSearch) console.log('법제처 연결: 정상');
    else console.log('법제처 연결: 인증 실패 — 인증키가 맞는지, open.law.go.kr의 OPEN API 신청 정보에 이 PC의 IP(또는 도메인)가 등록되어 있는지 확인하세요.');
  } catch (e) {
    console.log(`법제처 연결: 확인 못 함 (${e.message}) — 인터넷 연결·방화벽을 확인하세요.`);
  }
}
console.log(finishMessage(text));
