/**
 * MCP 2단계 — 제정안·전부개정안 한글 파일(규칙만, 서버 AI 없음).
 *
 *   write_enactment_hwpx  조례 이름 + 조문 초안 글 → 조례안 한글 파일(의안 앞장·안)과 입법예고문 한글 파일을 out/mcp/에 새로 만든다
 *
 * 조문은 사용자 쪽 AI나 담당자가 쓴 글을 그대로 쓴다(웹의 제정안 만들기는 서버 AI가 초안을 쓰지만, 여기서는 부르지 않는다).
 * 글 읽기는 조례안 점검과 같은 함수(src/mcp/draft-check.js readDraftText), 조문 줄·의안 앞장·입법예고문은 웹의 제정안 만들기와 같은 함수
 * (src/enact-cli.js enactLines·tidyEnactDraft·composeEnactPackage·writeEnactPackageHwpx)를 쓴다. 대전광역시 본청은 본청 예고문 서식.
 * 파일 저장·내려받기 주소는 일부개정 한글 파일과 같다(src/mcp/amend.js emitHwpx). 담당자 정보는 인자로만 받는다(없으면 ○○).
 */
import { enactLines, tidyEnactDraft, composeEnactPackage, writeEnactPackageHwpx } from '../enact-cli.js';
import { parseArticle } from '../ordinance/structure.js';
import { enactTextPlaces } from '../ordinance/place-check.js';
import { searchOwnOrdinances, getLaw, lawKey } from '../law/api.js';
import { safeFileName } from '../bill/text.js';
import { validNoticeDate } from '../notice/index.js';
import { readDraftText, MAX_TEXT } from './draft-check.js';
import { emitHwpx, remoteFiles, kstStamp, OUT_DIR, withFiles } from './amend.js';
import { CAUTION, ToolError, str, homeOf, withLaw, noteOf, COST_DOCS, RETURN_FILE } from './common.js';
import { costAttachments } from './cost.js';

const MODES = ['제정', '전부개정'];
const FULL_TAIL = /\s*전부\s*개정\s*(?:조례|규칙)?\s*(?:\(\s*안\s*\)|안)?$/;
const lines = (v) => (Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean) : []);
const joName = (a) => `제${a.jo}조${a.joSub ? `의${a.joSub}` : ''}`;

/** 이름 다듬기 — “…안”, “(안)”, 전부개정안 꼬리를 뗀 자치법규 제명 */
export function lawNameOf(s) {
  let n = str(s).replace(/\s*\(\s*안\s*\)$/, '').replace(/\s+/g, ' ');
  if (FULL_TAIL.test(n) && /전부\s*개정/.test(n)) n = n.replace(FULL_TAIL, '');
  return n.replace(/(조례|규칙)\s*안$/, '$1').trim();
}

/** 입력 → 조례안 { title(제명), articles, addenda, reason, mainPoints } 과 조문 줄. 못 읽으면 ToolError */
export function enactDraftOf(args) {
  const text = typeof args.text === 'string' ? args.text : '';
  if (!text.trim()) throw new ToolError('조문 초안 글(text)을 넣어 주세요. “제1조(목적) …”부터 한 줄에 한 조, 끝에 “부칙”과 시행일 문장.');
  if (text.length > MAX_TEXT) throw new ToolError(`조문 글이 너무 깁니다(${text.length.toLocaleString()}자, 상한 ${MAX_TEXT.toLocaleString()}자).`);
  const given = lawNameOf(args.name);
  if (given && !/(조례|규칙)$/.test(given)) throw new ToolError(`이름 “${given}”이 조례나 규칙 이름이 아닙니다. 예) 대전광역시 경계선지능인 평생교육 지원 조례`);
  const read = readDraftText(text, given);
  // 제목 꼬리를 떼고 읽어도(cleanTitle) 받은 이름·글 머리에 “일부개정”이 있으면 거절한다
  if (/일부\s*개정/.test(`${read.title} ${args.name ?? ''} ${text.split("\n").find((l) => l.trim()) ?? ''}`)) throw new ToolError('일부개정안은 이 도구가 아니라 make_amendment_text와 write_amendment_hwpx로 만듭니다.');
  const name = given || lawNameOf(read.title);
  const odd = read.articles.filter((a) => a.deleted || a.joSub).map(joName);
  if (odd.length) throw new ToolError(`제정안·전부개정안은 조 번호를 1부터 차례로 매깁니다. 삭제 조나 가지조는 둘 수 없습니다: ${odd.slice(0, 10).join(', ')}`);
  const untitled = read.articles.filter((a) => !a.title).map(joName);
  if (untitled.length) throw new ToolError(`조 제목이 없습니다: ${untitled.slice(0, 10).join(', ')}. “제2조(정의) …”처럼 괄호에 적어 주세요.`);
  const addenda = read.addenda.length ? read.addenda : lines(args.addenda).length ? lines(args.addenda) : ['이 조례는 공포한 날부터 시행한다.'];
  // 전부개정하며 이름도 바꿀 때 — 개정문 아래 제명 줄에 쓴다(시·군 전부개정안 11건 가운데 4건이 이름을 바꿈)
  const newName = lawNameOf(args.new_name);
  if (newName && !/(조례|규칙)$/.test(newName)) throw new ToolError(`새 이름 “${newName}”이 조례나 규칙 이름이 아닙니다.`);
  const draft0 = tidyEnactDraft({ title: name, articles: read.articles.map((a) => ({ ...a, basis: [] })), addenda, reason: str(args.reason), mainPoints: lines(args.main_points) });
  const draft1 = newName && newName !== name ? { ...draft0, newTitle: newName } : draft0;
  const objs = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').map((x) => ({ label: str(x.label), title: str(x.title), text: typeof x.text === 'string' ? x.text : '' })) : []);
  const draft = { ...draft1, annexes: objs(args.annexes), forms: objs(args.forms) };
  const parsed = draft.articles.map((a) => parseArticle({ text: `${joName(a)}(${a.title}) ${a.text}` }));
  const wrong = enactTextPlaces({ articles: draft.articles, parsed, mainPoints: draft.mainPoints ?? [], reason: draft.reason ?? '' });
  return { draft, lines: enactLines(draft, parsed), chapters: read.chapters ?? [], wrong };
}

async function enactmentHwpx(args) {
  const home = homeOf(args.jurisdiction);
  const mode = str(args.mode) || '제정';
  if (!MODES.includes(mode)) throw new ToolError(`mode는 ${MODES.join(' 또는 ')}입니다. 일부개정은 write_amendment_hwpx를 쓰세요.`);
  const full = mode === '전부개정';
  const { draft, lines: body, chapters, wrong } = enactDraftOf(args);
  const a = args.author && typeof args.author === 'object' ? args.author : {};
  // 담당자 — 받은 칸만(author.json은 읽지 않는다). 비우면 서식의 빈칸(○○)
  const author = Object.fromEntries([['org', a.org], ['dept', a.dept], ['rank', a.rank], ['name', a.name]].map(([k, v]) => [k, str(v)]).filter(([, v]) => v));
  const givenDate = str(args.notice_date);
  const noticeDate = givenDate && validNoticeDate(givenDate) ? givenDate : null;
  const laws = lines(args.laws).map((n) => n.replace(/^「|」$/g, ''));
  // 우리 지자체에 같은 이름의 자치법규 — 제정이면 검토 필요 표시, 전부개정이면 현행이 있는지 알림. 앞장·예고문의 관계법령 발췌도 같은 묶음에서
  const { result, notes, failed } = await withLaw(async () => {
    let same = [];
    try { same = (await searchOwnOrdinances(draft.title, home, { limit: 30 })).filter((f) => f.org === home.org && lawKey(f.name) === lawKey(draft.title)).map((f) => f.name); } catch { same = []; }
    const pkg = await composeEnactPackage({ draft, lines: body, home, author, noticeDate, refsLaws: laws.map((name) => ({ name, provisions: [] })), existing: full ? [] : same, full, lookup: (n) => getLaw(n) });
    return { same, pkg };
  });
  if (!result) throw new ToolError(`한글 파일을 만들 자료를 준비하지 못했습니다. ${failed ?? ''}`.trim());
  const { same, pkg } = result;
  const kind = pkg.kind;
  const base = `${kstStamp()}_${safeFileName(draft.title).slice(0, 60)}`;
  const files = [
    { 종류: `${mode}안 — 의안 앞장, 조문, 부칙`, name: `${base}_${full ? '전부개정' : '제정'}${kind}안${pkg.review}.hwpx` },
    { 종류: pkg.notice.format === 'daejeon' ? '입법예고문 — 대전광역시 본청 서식(공고문, 의안, 조문, 관계법령)' : '입법예고문', name: `${base}_입법예고.hwpx` },
  ];
  // 붙임 서류(선택) — 받은 값부터 확인해 잘못 적었으면 파일을 하나도 만들지 않는다
  const costWant = str(args.cost_docs);
  if (costWant && !COST_DOCS.includes(costWant)) throw new ToolError(`cost_docs는 ${COST_DOCS.join(', ')} 가운데 하나입니다.`);
  const inline = [true, 'true'].includes(args.return_file);
  const made = emitHwpx(files, (billTmp, noticeTmp) => writeEnactPackageHwpx(pkg, billTmp, noticeTmp), { inline });
  // 비용추계서·미첨부 사유서 (src/mcp/cost.js)
  const cost = costWant ? await costAttachments({ home, bill: pkg.title, reason: draft.reason, which: costWant, author, stem: base, inline }) : null;
  if (cost) made.push(...cost.made);
  const remote = !!remoteFiles();
  const alert = full
    ? (same.length ? null : `${home.org} 자치법규에서 “${draft.title}”을(를) 찾지 못했습니다. 전부개정할 현행 이름이 맞는지 확인하세요.`)
    : (same.length ? `${home.org}에 같은 이름의 현행 자치법규가 있습니다. 제정이 아니라 개정·전부개정 대상인지 보세요. 파일 이름과 의안 앞장에 표시했습니다.` : null);
  return withFiles({
    자치법규: draft.title, 지자체: home.org, ...(home.note ? { 이름_읽은_방법: home.note } : {}),
    갈래: mode,
    결과: `한글 파일 ${made.length}개를 만들었습니다.`,
    만든_파일: made,
    ...(inline ? { 받는_방법: '파일을 응답에 담았습니다(MCP resource). 사용자가 받을 수 있게 그대로 전해 주세요.' } : remote ? { 받는_방법: '받는 주소를 사용자에게 그대로 보여 주세요. 주소마다 한 번만 받을 수 있고, 1시간이 지나면 사라집니다. 서버에는 파일을 남기지 않습니다.' } : { 폴더: OUT_DIR }),
    안_제목: pkg.title,
    조수: draft.articles.length,
    부칙: draft.addenda,
    ...(pkg.billDoc.annexPages?.length ? { 별표_별지: pkg.billDoc.annexPages.map((p) => `${p.label} ${p.title}`) } : {}),
    ...(cost ? cost.out : {}),
    ...(alert ? { 알림: alert } : {}),
    ...(chapters.length ? { 장_제목_알림: `장ㆍ절 제목 ${chapters.length}개는 한글 파일에 넣지 못했습니다. 한글에서 넣어 주세요: ${chapters.slice(0, 10).join(', ')}${chapters.length > 10 ? ' 등' : ''}` } : {}),
    ...(wrong.length ? { 의안_글_알림: wrong.map((x) => `${x.where}에 적은 ${x.at}이 조문에 없습니다: “${x.text.slice(0, 60)}”. 고친 뒤 다시 만드세요.`.replace(/(조(?:의\d+)?)이 조문/, '$1가 조문')) } : {}),
    담당자_칸: author.dept ? '입법예고문의 담당 부서 칸에 넣은 부서를 썼습니다. 전화·팩스·전자우편은 빈칸(000)입니다.' : '담당 부서를 넣지 않아 입법예고문의 담당자 칸은 빈칸(○○)입니다.',
    ...(givenDate && !noticeDate ? { 날짜_알림: `공고일 “${givenDate}”을(를) 읽지 못해 비워 두었습니다. YYYY-MM-DD로 적어 주세요.` } : {}),
    다음: '조문 점검은 start_draft_check에 같은 글을 넣어 받으세요. 이 도구는 글을 서식에 옮기기만 합니다.',
    ...noteOf([...new Set([...notes, ...(pkg.annexNotes ?? []), ...(cost?.notes ?? [])])]),
    주의: '만든 파일은 초안입니다. 한글에서 열어 조문과 예고문 내용을 확인한 뒤 쓰세요. 법률 자문이 아닙니다.',
  }, made);
}

const AUTHOR = {
  type: 'object',
  description: '담당자(모두 선택). 비우면 서식의 빈칸(○○)으로 둔다',
  properties: { org: { type: 'string', description: '기관' }, dept: { type: 'string', description: '부서. 예) 교육운영과' }, rank: { type: 'string', description: '직급' }, name: { type: 'string', description: '이름' } },
};
const SCHEMA = {
  type: 'object',
  properties: {
    jurisdiction: { type: 'string', description: '조례안을 낼 지자체 이름. 예) 대전광역시, 대전 서구' },
    mode: { type: 'string', enum: MODES, description: '제정(기본) 또는 전부개정' },
    name: { type: 'string', description: '조례 이름(제명). 전부개정이면 현행 이름. 예) 대전광역시 경계선지능인 평생교육 지원 조례. 비우면 글의 제명 줄을 쓴다' },
    new_name: { type: 'string', description: '전부개정하며 이름도 바꿀 때 새 이름(선택). 개정문 바로 아래 제명 줄에 쓴다. 비우면 현행 이름을 그대로 쓴다' },
    text: { type: 'string', description: '조문 초안 글. “제1조(목적) …”부터 한 줄에 한 조(항·호는 줄을 나눠도 됨), 끝에 “부칙”과 시행일 문장. 조 번호는 1부터 차례로' },
    reason: { type: 'string', description: '제정이유·제안이유(선택). 의안 앞장과 입법예고문에 쓴다' },
    main_points: { type: 'array', items: { type: 'string' }, description: '주요내용 줄(선택)' },
    laws: { type: 'array', items: { type: 'string' }, description: '근거 상위법 이름(선택). 의안 앞장의 관계법령에 더한다. 조문이 인용한 법령은 따로 넣지 않아도 된다' },
    addenda: { type: 'array', items: { type: 'string' }, description: '부칙 문장(선택). 글에 부칙이 없을 때만 쓴다. 없으면 “이 조례는 공포한 날부터 시행한다.”' },
    notice_date: { type: 'string', description: '입법예고 공고일(선택, YYYY-MM-DD). 없으면 날짜 칸을 비워 둔다' },
    author: AUTHOR,
    return_file: RETURN_FILE,
    annexes: { type: 'array', description: '별표 내용(선택). 조문이 인용한 별표인데 여기 없으면 제목과 빈 칸만 둔 쪽을 만든다', items: { type: 'object', properties: { label: { type: 'string', description: '예) 별표 1' }, title: { type: 'string', description: '예) 시설별 사용료(제5조 관련). “(제N조 관련)”이 없으면 처음 인용한 조를 붙인다' }, text: { type: 'string', description: '한 줄에 한 행, 칸은 “ | ”(첫 줄은 머리행). 표 뒤 칸 없는 줄(비고, 1. …)은 표 아래 문단' } }, required: ['label'] } },
    forms: { type: 'array', description: '별지 서식 내용(선택). 조문이 인용한 서식인데 여기 없으면 빈 쪽을 만든다', items: { type: 'object', properties: { label: { type: 'string', description: '예) 별지 제1호서식' }, title: { type: 'string', description: '예) 사용허가 신청서' }, text: { type: 'string', description: '표 줄은 칸을 “ | ”로, 그 밖의 줄은 문단(“위와 같이 신청합니다.”, “○○시장 귀하”)' } }, required: ['label'] } },
    cost_docs: { type: 'string', enum: COST_DOCS, description: '붙임 서류도 함께 만들기(선택). 비용추계서, 미첨부 사유서, 둘 다. 의안명과 제정이유만 채우고 서식은 확인 필요로 표시' },
  },
  required: ['jurisdiction', 'text'],
};

/** 원격 MCP(src/mcp/http.js)의 tools/list에서 쓰는 설명 — 서버에 저장하지 않고 한 번만 받는 주소를 준다 */
export const REMOTE_ENACT_DESCRIPTION = '파일을 만듭니다. 조례 이름과 조문 초안 글로 제정안 또는 전부개정안 한글 파일(의안 앞장, 조문, 부칙)과 입법예고문 한글 파일(hwpx)을 만들고, '
  + '파일마다 한 번만 받을 수 있는 다운로드 주소(1시간 뒤 사라짐)를 돌려준다. 받는 주소를 사용자에게 그대로 보여 주세요. 서버에는 파일을 남기지 않는다. '
  + '조문은 넣은 글 그대로 쓰고 서버 AI는 쓰지 않는다. 점검은 start_draft_check로.';

export const ENACT_TOOLS = [
  {
    name: 'write_enactment_hwpx',
    description: '파일을 만듭니다. 조례 이름과 조문 초안 글로 제정안 또는 전부개정안 한글 파일(의안 앞장, 조문, 부칙)과 입법예고문 한글 파일(hwpx)을 법제비서 폴더의 out/mcp/에 새로 만들고 저장 경로를 돌려준다. '
      + '조문은 넣은 글 그대로 쓰고 서버 AI는 쓰지 않는다(점검은 start_draft_check로). 같은 이름이 있으면 덮어쓰지 않고 번호를 붙인다. 대전광역시 본청은 본청 입법예고 서식. 담당자 정보는 넣은 값만 쓰고 없으면 빈칸(○○).',
    inputSchema: SCHEMA,
    readOnly: false,
    run: enactmentHwpx,
  },
];
