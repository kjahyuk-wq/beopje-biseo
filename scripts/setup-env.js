/**
 * npm run setup이 .env 글을 읽고 쓰는 순수 함수 (파일·화면을 건드리지 않아 테스트할 수 있다)
 */

import { ADMIN_KEY_MIN } from '../src/security.js';

/** 키 값 — 한 줄 안에서만 맞춘다 (\s는 줄바꿈까지 넘어가 다음 줄을 값으로 읽는다). 없거나 주석이면 '' */
export const envGet = (text, k) => text.match(new RegExp(`^[ \\t]*${k}[ \\t]*=[ \\t]*(.*)$`, 'm'))?.[1].trim().replace(/^["']|["']$/g, '') ?? '';

/** 키 값을 넣은 새 글 — 주석 처리된 줄(#KEY=)이 있으면 그 자리에, 없으면 끝에 */
export const envSet = (text, k, v) => {
  const re = new RegExp(`^[ \\t]*#?[ \\t]*${k}[ \\t]*=.*$`, 'm');
  // 바꿀 글은 함수로 넘긴다 — 글로 넘기면 값 속 $$·$&·$'가 특수 기호로 바뀐다(관리자 암호 pa$$word → pa$word)
  return re.test(text) ? text.replace(re, () => `${k}=${v}`) : `${text.trimEnd()}\n${k}=${v}\n`;
};

/** 관리자 암호(ADMIN_KEY) 길이 안내 — 기관 암호와 같게 8자 이상. 문제가 없으면 '' */
export { ADMIN_KEY_MIN };
export const adminKeyProblem = (v) => (v && v.length < ADMIN_KEY_MIN ? `관리자 암호는 ${ADMIN_KEY_MIN}자 이상으로 넣으세요 (숫자·기호를 섞으면 더 안전합니다).` : '');

/**
 * “키 없이 쓰기”인가 — 법제처 인증키도, AI 설정도 없을 때만.
 * AI는 Claude 키(ANTHROPIC_API_KEY) 말고 LLM_PROVIDER(예: Ollama 같은 OpenAI 호환 서버)로도 쓸 수 있다.
 */
export const isKeyless = (text) => !['LAW_OC', 'ANTHROPIC_API_KEY', 'LLM_PROVIDER'].some((k) => envGet(text, k));

/** 다 켠 뒤 열 주소 — PORT(환경 변수가 먼저, 다음 .env) 반영 */
export const startUrl = (text, env = process.env) => `http://localhost:${env.PORT || envGet(text, 'PORT') || 3000}`;

/**
 * 설정 끝 안내 — start.bat·start.command가 부를 때(SETUP_FROM_START=1)는 바로 서버를 켜므로 “실행하세요” 대신 “곧 켜집니다”
 * 관리자 암호(ADMIN_KEY)를 넣었으면 어디서 여는지 한 줄 앞에 (암호 값은 보이지 않는다). 비웠으면 예전과 같은 안내
 */
export const finishMessage = (text, env = process.env) => (envGet(text, 'ADMIN_KEY')
  ? '\n관리자 암호를 넣었습니다 — 화면의 설정 › 기관 설정 맨 아래에서 그 암호로 엽니다.'
  : '') + (env.SETUP_FROM_START === '1'
  ? `\n설정을 마쳤습니다 — 곧 서버가 켜지고 브라우저가 열립니다 → ${startUrl(text, env)}`
  : `\n이제 npm start (또는 start.bat / start.command)로 실행하세요 → ${startUrl(text, env)}`)
  // 공용 서버(start-server — HOST=0.0.0.0)로 켤 때: 위 주소는 이 PC용 — 다른 PC가 열 IP 주소는 server.js가 켜질 때 알린다
  + (String(env.HOST ?? '').trim() === '0.0.0.0' ? '\n(이 PC에서 여는 주소입니다 — 다른 PC는 서버 창에 나오는 http://IP:포트 주소로 엽니다)' : '');
