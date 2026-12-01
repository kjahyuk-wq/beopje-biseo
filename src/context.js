/**
 * 요청마다의 “우리 기관·담당자” — 전국 여러 기관이 한 서버를 함께 쓸 때.
 *
 * 화면은 요청마다 그 사람의 기관(x-home)과 담당자(x-author)를 보내고, 서버는 그 요청과 그 요청이 시작한 작업 전체를
 * 이 저장소 안에서 돌린다. getHome()·loadAuthor()가 여기서 먼저 읽으므로, 의견조회·개정·제정·건강검진 등 기관을 쓰는
 * 코드는 손대지 않아도 그 사람의 기관으로 돈다. 대전광역시를 고른 사람에게는 지금과 같은 AI 지시문이 간다.
 *
 * 명령줄(cli)·테스트는 이 저장소 밖이라 예전처럼 설정 파일(author.json)·환경변수로 정한다.
 * 정식 구축 때는 x-home·x-author 대신 통합 로그인(SSO)에서 소속 기관과 담당자를 받아 같은 자리에 넣는다.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

const store = new AsyncLocalStorage();

/** ctx: { home: resolveHome 결과, author: 담당자 정보 } 안에서 fn을 돌린다 */
export const runWithContext = (ctx, fn) => store.run(ctx, fn);
/** 지금 요청의 기관·담당자 (요청 밖이면 null) */
export const currentContext = () => store.getStore() ?? null;

/**
 * 요청한 사람의 “내 AI 키” — 화면이 작업을 시작할 때만 보낸다(x-ai-key 등, src/llm/personal.js).
 * 기관·담당자와 따로 둔다: 키는 그 작업이 도는 동안 메모리에만 있고, 작업 기록·로그·다른 작업 스레드로 넘기지 않는다.
 */
const aiStore = new AsyncLocalStorage();
/** ai: { provider, apiKey, model, baseURL }(없으면 null) 안에서 fn을 돌린다 */
export const runWithAi = (ai, fn) => (ai ? aiStore.run(ai, fn) : fn());
/** 지금 요청(과 그 요청이 시작한 작업)의 내 AI 키 설정 (없으면 null) */
export const currentAi = () => aiStore.getStore() ?? null;

/**
 * 예시 작업(‘예시로 해 보기’, ‘예시 넣기’로 넣은 입력 그대로) — 이 안에서는 내 AI 키나 서버 AI를 부르지 않고
 * 저장된 AI 답만 쓴다(src/llm/index.js llmFromEnv). 예시는 누가 눌러도 같은 결과가 나오고 AI 비용이 들지 않게 (2026. 11. 27. 결정)
 */
const exampleStore = new AsyncLocalStorage();
export const runAsExample = (on, fn) => (on ? exampleStore.run(true, fn) : fn());
/** 지금 도는 작업이 예시 작업인가 */
export const exampleRun = () => exampleStore.getStore() === true;

/**
 * 원격 MCP(src/mcp/http.js)로 들어온 요청 — 이 안에서는
 *   서버 AI를 부르지 않는다(src/llm/index.js가 막는다),
 *   법제처 키는 remote.oc(서버 운영자 키 또는 요청한 사람의 키, 하루 상한을 넘으면 null)를 쓰고 조회마다 remote.takeFetch()로 센다(src/law/api.js),
 *   한글 파일은 서버 디스크에 남기지 않고 remote.putFile(name, buf)로 한 번만 받을 수 있는 주소를 받는다(src/mcp/amend.js).
 */
const remoteStore = new AsyncLocalStorage();
export const runRemote = (remote, fn) => remoteStore.run(remote, fn);
/** 지금 요청이 원격 MCP 요청이면 그 설정, 아니면 null */
export const currentRemote = () => remoteStore.getStore() ?? null;
