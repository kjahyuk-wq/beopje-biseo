/**
 * MCP — 조례 만들기 도우미(읽기 전용, 서버 AI 없음)
 *
 *   delegated_ordinance_kit  상위법이 조례에 맡긴 일, 같은 위임으로 만든 다른 지자체 조례와 조문 비교, 우리 기관 이름으로 바꾼 뼈대 초안 글,
 *                            맡긴 일을 다 담았는지 대조를 돌려준다(src/delegate/index.js). 파일은 만들지 않는다.
 *   한글 파일은 write_enactment_hwpx에 초안 글(text)을, 점검은 start_draft_check에 같은 글을 넣어 잇는다.
 * 판정은 웹 화면의 도우미와 같은 함수다. 응답은 아래에서 고른 칸만 담는다(받은 객체를 통째로 넘기지 않는다).
 */
import { delegateKit } from '../delegate/index.js';
import { ToolError, str, homeOf, withLaw, noteOf } from './common.js';

const clip = (s, n = 300) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const TIER = { 가: '맡긴 그 조를 직접 인용', 나: '같은 법을 인용(맡긴 조는 아님)', 다: '이름만 비슷함' };

/** 초안 → write_enactment_hwpx에 그대로 넣을 글 */
export const draftText = (d) => [...d.articles.map((a) => `제${a.jo}조(${a.title}) ${a.text}`), '부칙', ...(d.addenda ?? [])].join('\n');

/** deps.delegateKit: 시험에서 바꿔 끼운다(법제처를 부르지 않게) */
export async function kitTool(args, deps = {}) {
  const run = deps.delegateKit ?? delegateKit;
  const home = homeOf(args.jurisdiction);
  const law = str(args.law);
  if (!law) throw new ToolError('상위법 이름을 적어 주세요. 예) 고향사랑 기부금에 관한 법률');
  const on = Array.isArray(args.turn_on) ? args.turn_on.map((x) => str(String(x))).filter(Boolean).slice(0, 100) : null;
  const { result: k, notes, failed } = await withLaw(() => run({ law, at: str(args.article) || null, on, home, verify: false }));
  if (!k) throw new ToolError(`자료를 가져오지 못했습니다. ${failed ?? ''}`.trim());
  const m = k.mandate;
  const item = (x) => ({ 번호: x.id, 법령: x.law, 조문: x.at, 갈래: x.kindLabel, 초안에_넣음: !!x.on, ...(x.locked ? { 끌_수_없음: true } : {}), ...(x.outside ? { 고른_조_밖: true } : {}), 세부_담을_것: x.parts ?? [], 문장: clip(x.sentence, 240), 까닭: x.why, 근거: x.basis, ...(x.decreeNote ? { 시행령: x.decreeNote } : {}), ...(x.duty ? { 의무_안내: '주민에게 의무를 지우는 내용이니 법률이 맡긴 범위를 넘지 않게 쓰세요.' } : {}) });
  const counted = m.items.filter((x) => ['must', 'cond', 'may'].includes(x.kind));
  const base = {
    지자체: home.org, 상위법: k.law, ...(k.at ? { 고른_조: k.at } : {}), 읽은_법령: m.laws,
    ...(m.renamed ? { 알림: `“${m.renamed.from}”을(를) 「${m.renamed.to}」로 찾았습니다.` } : {}),
  };
  if (k.noDelegation) {
    return { ...base, 결과: m.note, 다음: '맡긴 것이 없는 법입니다. 자치조례로 만들려면 조례 이름과 조문 글을 직접 써서 write_enactment_hwpx로 만드세요.', 맡긴_것으로_보지_않은_문장: m.items.map((x) => ({ 조문: x.at, 문장: clip(x.sentence, 200), 까닭: x.why })), ...noteOf(notes), 주의: k.caution };
  }
  const p = k.peers, d = k.draft;
  const col = (o) => (k.table.rows.filter((r) => !r.part).map((r) => ({ 맡긴_일: r.title, 조: (r.cells[o] ?? []).map((a) => `${a.label}${a.title ? `(${a.title})` : ''}`).join(', ') || '따로 쓰지 않음' })));
  return {
    ...base,
    요약: m.summary,
    ...(m.note ? { 알림_조: m.note } : {}),
    맡긴_일: counted.map(item),
    접어_둔_문장: m.items.filter((x) => !counted.includes(x)).map((x) => ({ 조문: x.at, 갈래: x.kindLabel, 문장: clip(x.sentence, 160), 까닭: x.why })),
    다른_지자체: {
      안내: p.message,
      ...(p.existing ? { 우리_기관에_이미_있는_조례: p.existingAll, 할_일: '새로 만들기보다 이 조례를 고치는 일일 수 있습니다. 고칠 때는 make_amendment_text를 쓰세요.' } : {}),
      처음_만드는_조례: !!p.firstMade,
      고른_조례: p.listed.map((c) => ({ 지자체: c.org, 자치법규: c.name, 시행일: c.effective ?? null, 고른_까닭: TIER[c.tier] ?? '', ...(c.flag ? { 알림: c.flag } : {}), 원문주소: c.link ?? null, 조문_비교: col(k.table.orgs[p.listed.indexOf(c)] ?? c.org) })),
      ...(p.similar?.length ? { 비슷한_조례_참고만: p.similar.map((s) => ({ 지자체: s.org, 자치법규: s.name, 까닭: s.why, 원문주소: s.link })) } : {}),
      여러_곳이_더_둔_조: (k.table.extras ?? []).map((x) => `${x.title}(${x.count}곳)`),
      ...(p.notes?.length ? { 조회_알림: p.notes } : {}),
    },
    초안: {
      이름: d.title,
      글: draftText(d),
      제정이유: d.reason,
      주요내용: d.mainPoints,
      조문별_출처와_확인할_곳: d.sources.map((s) => ({ 조: `제${s.jo}조(${s.title})`, 출처: s.src, 확인할_곳: (s.marks ?? []).map((x) => `${x.kind}${x.where ? `(${x.where})` : ''}: ${x.why}${x.values?.length ? ` — 다른 지자체 ${x.values.join(', ')}` : ''}`) })),
      ...(d.skipped?.length ? { 가져오지_않은_조문: d.skipped.map((x) => `${x.from} ${x.title}: ${x.why}`) } : {}),
      ...(d.notes?.length ? { 알림: d.notes.map((x) => `${x.kind}: ${x.why}`) } : {}),
    },
    맡긴_일_대조: k.cover.filter((c) => c.cover).map((c) => ({ 번호: c.id, 조문: c.at, 결과: c.cover, 까닭: c.why })),
    다음: '한글 파일은 write_enactment_hwpx에 초안.이름(name)과 초안.글(text), 초안.제정이유(reason), 초안.주요내용(main_points)을 넣어 만드세요. 점검은 start_draft_check에 같은 글을 넣으세요. 정할 수 있는 것을 넣으려면 그 번호를 turn_on에 넣어 다시 부르세요.',
    ...noteOf(notes),
    주의: k.caution,
  };
}

export const DELEGATE_TOOL = {
  name: 'delegated_ordinance_kit',
  description: '조례 만들기 도우미. 상위법(법률ㆍ시행령) 이름을 받아 조례로 정하라고 맡긴 일(꼭 담을 것, 해당하면 담을 것, 정할 수 있는 것)과 '
    + '같은 위임으로 만든 다른 지자체 조례, 조문 비교, 우리 지자체 이름으로 바꾼 뼈대 초안 글(출처와 확인할 곳 포함), 맡긴 일을 다 담았는지 대조를 돌려준다. '
    + '우리 지자체에 이미 관련 조례가 있으면 개정을 안내한다. 서버 AI는 쓰지 않고 파일도 만들지 않는다. '
    + '한글 파일은 write_enactment_hwpx로, 점검은 start_draft_check로 잇는다. 법제처 키가 없으면 저장본만 본다. 처음은 1분쯤 걸릴 수 있다.',
  inputSchema: {
    type: 'object',
    properties: {
      jurisdiction: { type: 'string', description: '조례를 만들 지자체 이름. 예) 대전광역시, 대전 서구' },
      law: { type: 'string', description: '상위법 이름. 조까지 적어도 된다. 예) 고향사랑 기부금에 관한 법률, 고향사랑 기부금에 관한 법률 제11조' },
      article: { type: 'string', description: '조(선택). 예) 제11조. 비우면 그 법과 시행령이 맡긴 일을 모두 본다' },
      turn_on: { type: 'array', items: { type: 'string' }, description: '초안에 넣을 맡긴 일 번호(선택, 예: ["M1"]). 꼭 담을 것은 늘 넣는다. 정할 수 있는 것은 여기 넣어야 들어간다' },
    },
    required: ['jurisdiction', 'law'],
  },
  run: (args) => kitTool(args),
};
