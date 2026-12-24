/**
 * MCP — 조례안 붙임 서류: 비용추계서, 비용추계서 미첨부 사유서 (규칙만, 서버 AI 없음)
 *
 *   write_cost_docs_hwpx   조례안 이름과 제안이유로 두 서류(또는 하나)를 한글 파일로 out/mcp/에 만든다
 *   write_enactment_hwpx·write_amendment_hwpx 의 cost_docs 선택 칸도 이 파일의 costAttachments를 쓴다
 *
 * 근거 (법제처 원문으로 확인, 2026. 12. 3.)
 *   「지방자치법」 제78조 ① 지방자치단체의 장이 예산상 또는 기금상의 조치가 필요한 의안을 제출할 때는 비용 추계서와 재원조달방안 자료를 첨부한다.
 *                         ② 작성·제출절차 등은 그 지방자치단체의 조례로 정한다.
 *   그래서 서식은 기관 조례를 따른다 — 기관 조례는 절차 안내와 같은 찾기(src/procedure/local-rules.js findLocalRule 'cost')로 찾고,
 *   그 조례가 “비용추계서에는 … 다음 각 호의 사항”으로 정한 항목과 “작성하지 아니한다”로 정한 제외 사유를 원문 그대로 옮긴다.
 *   예) 「대전광역시 의안 비용추계조례」 제4조(작성제외 대상)·제5조(작성방법, 별지 서식).
 *   ※ 「지방자치단체 조례안 비용추계 등에 관한 규정」이라는 이름의 법령은 법제처에서 찾지 못했다(국회 「의안의 비용추계 등에 관한 규칙」만 있음).
 * 지어내지 않는 것: 별지 서식의 칸 배치(서식 파일은 읽지 않는다), 비용 숫자, 재원. 그 칸은 비워 두고 맨 위에 “서식 확인 필요”를 적는다.
 * 미첨부 사유서는 기관 조례에 서식이 없는 곳이 많아 서식 이름과 조례의 제외 사유만 적고 늘 “서식 확인 필요”로 둔다.
 */
import { findLocalRule } from '../procedure/local-rules.js';
import { getOrdinance } from '../law/api.js';
import { writeNoticeHwpx } from '../hwpx/amend-doc.js';
import { safeFileName } from '../bill/text.js';
import { emitHwpx, kstStamp, withFiles } from './amend.js';
import { ToolError, str, homeOf, withLaw, noteOf, COST_DOCS, RETURN_FILE } from './common.js';

export { COST_DOCS };
const LAW78 = '「지방자치법」 제78조';

/** “… 다음 각 호 …. 1. 가2. 나3. 다” → ['가', '나', '다'] (항 표시 ②가 나오면 멈춘다) */
export function numberedItems(text) {
  const s0 = String(text ?? '');
  const at = s0.search(/다음\s*각\s*호/);
  if (at < 0) return [];
  let s = s0.slice(at);
  const end = s.search(/다\.\s*/);
  if (end < 0) return [];
  s = s.slice(end + 2);
  const stop = s.search(/[②-⑳]/);
  if (stop >= 0) s = s.slice(0, stop);
  const find = (n, from) => { const re = new RegExp(`(?<!\\d|\\d의|(?:19|20)\\d\\d\\.\\s?(?:\\d{1,2}\\.\\s?)?)${n}\\.\\s*`, 'g'); /* 날짜(“2026. 2. 3.”)와 가지호(“2의2.”)의 숫자는 아니다 */ re.lastIndex = from; const m = re.exec(s); return m ? { i: m.index, j: m.index + m[0].length } : null; };
  const out = [];
  let cur = find(1, 0);
  for (let k = 1; cur && k <= 30; k++) {
    const next = find(k + 1, cur.j);
    for (const x of s.slice(cur.j, next ? next.i : undefined).split(/(?<!\d)\d+의\d+\.\s*/)) out.push(x.replace(/\s+/g, ' ').trim()); // 가지호(“1의2.”)도 한 항목
    cur = next;
  }
  return out.filter(Boolean);
}

const hangsOf = (t) => String(t).split(/(?=[①-⑳])/);
const skips = (h) => /다음\s*각\s*호/.test(h) && /비용\s*추계서?[^.]*(?:생략|작성하지\s*아니)/.test(h);
/** 기관 비용추계 조례 원문 → 작성 항목·제외 사유·서식 이름 (원문에 있는 것만) */
export function costRuleOf(rule, ord) {
  if (!rule || !ord) return null;
  const arts = ord.articles ?? [];
  const body = (a) => String(a.text ?? '').replace(/^제\d+조(?:의\d+)?\s*\([^)]*\)\s*/, '');
  const itemsArt = arts.find((a) => /비용\s*추계서에는[^.]*다음\s*각\s*호/.test(a.text));
  const exemptArt = arts.find((a) => a.label === rule.facts?.exemptArt) ?? arts.find((a) => /제외|예외/.test(a.title ?? '') && /비용\s*추계/.test(a.text))
    ?? arts.find((a) => hangsOf(body(a)).some(skips)); // “다음 각 호 … 비용추계서 작성을 생략할 수 있다”(충청북도 입법에 관한 조례 제11조제4항, 2026. 12. 23.)
  const exemptText = exemptArt ? hangsOf(body(exemptArt)).find(skips) ?? body(exemptArt) : '';
  // 각 호가 아니라 문장으로 적은 항목 — “비용추계서에는 비용발생 요인, 비용추계의 전제 및 결과, 재원조달방안, 작성자 등이 포함되어야 한다”
  const inline = itemsArt ? null : arts.map((a) => ({ a, m: body(a).match(/비용\s*추계서에는\s*([^.①-⑳]*?)\s*등?(?:이|을|를|가)\s*포함(?:되어야|하여야|한다|된다)/) })).find((x) => x.m && /,/.test(x.m[1]));
  const formAny = arts.map((a) => body(a).match(/비용\s*추계서[^.①-⑳]{0,60}?(별지\s*(?:제\s*\d+\s*호\s*)?서식)/)?.[1]).find(Boolean);
  const reasonAt = arts.map((a) => body(a).match(/(별지\s*(?:제\s*\d+\s*호\s*)?서식)[^.①-⑳]{0,10}사유서/)?.[1]).find(Boolean);
  const form = itemsArt ? body(itemsArt).match(/별지\s*(?:제\s*\d+\s*호\s*)?서식/)?.[0].replace(/\s+/g, ' ') ?? null : formAny?.replace(/\s+/g, ' ') ?? null;
  const reasonForm = (ord.annexes ?? []).find((t) => /미첨부|사유서/.test(`${t.title} ${t.text ?? ''}`));
  return {
    name: rule.name, link: rule.link,
    items: itemsArt ? numberedItems(body(itemsArt)) : inline ? inline.m[1].split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean) : [], itemsAt: itemsArt?.label ?? inline?.a.label ?? null, form,
    formLink: form ? (ord.annexes ?? []).find((t) => /서식/.test(t.kind ?? '') || /서식|별지/.test(t.title ?? ''))?.download ?? null : null,
    exempt: exemptArt ? numberedItems(exemptText) : [], exemptAt: exemptArt?.label ?? null,
    reasonForm: reasonForm ? reasonForm.title : reasonAt?.replace(/\s+/g, ' ') ?? null,
  };
}

const who = (a) => [a?.org, a?.dept, a?.rank, a?.name].map(str).filter(Boolean).join(' ');
/** 블록 → 미리보기 줄 */
const linesOf = (title, blocks) => [title, '', ...blocks.map((b) => b.text)];

/** 비용추계서 글 — 서식 칸 배치는 옮기지 않고 조례가 정한 항목만 */
export function costEstimateDoc({ org, bill, reason, author, rule }) {
  const B = [];
  const t = (text) => B.push({ style: 'text', text }), i = (text) => B.push({ style: 'indent', text }), hd = (text) => B.push({ style: 'head', text }), blank = () => B.push({ style: 'blank', text: '' });
  const ok = !!rule?.items.length;
  t(ok ? `※ 서식 확인 필요: 「${rule.name}」 ${rule.itemsAt}에서 정한 항목만 적었습니다. ${rule.form ? `${rule.form}의 칸 배치는 옮기지 않았으니 원문 서식에 맞춰 옮겨 쓰세요.` : '서식 칸 배치는 원문에서 확인하세요.'}`
    : `※ 서식 확인 필요: ${rule ? `「${rule.name}」에서 비용추계서 작성 항목을 읽지 못했습니다.` : `${org}의 비용추계 관련 자치법규를 찾지 못했습니다.`} 서식 이름만 적었습니다.`);
  blank();
  if (ok) {
    rule.items.forEach((item, k) => {
      hd(`${k + 1}. ${item}`);
      if (/의안\s*명|의안의\s*명칭/.test(item)) { i(`의안명: ${bill}`); if (/조문/.test(item)) i('관련 조문: '); }
      else if (/작성자/.test(item)) i(who(author) || '(부서, 직급, 이름)');
      else i('');
      blank();
    });
  } else {
    hd('의안명'); i(bill); blank();
  }
  hd('제안이유(참고)');
  t(str(reason) || '(제안이유)');
  blank();
  t(`근거: ${LAW78}${rule ? `, 「${rule.name}」${rule.itemsAt ? ' ' + rule.itemsAt : ''}` : ''}`);
  if (rule?.link) t(`조례 원문: ${rule.link}`);
  if (rule?.formLink) t(`서식 원문: ${rule.formLink}`);
  return { title: '비용추계서', blocks: B, lines: linesOf('비용추계서', B), checked: ok ? 'items' : 'none' };
}

/** 미첨부 사유서 글 — 서식은 늘 확인 필요, 제외 사유는 조례 원문 그대로 */
export function costReasonDoc({ org, bill, reason, author, rule }) {
  const B = [];
  const t = (text) => B.push({ style: 'text', text }), i = (text) => B.push({ style: 'indent', text }), hd = (text) => B.push({ style: 'head', text }), blank = () => B.push({ style: 'blank', text: '' });
  t(`※ 서식 확인 필요: ${rule?.reasonForm ? `「${rule.name}」의 서식 “${rule.reasonForm}”을 확인해 옮기세요.` : `${rule ? `「${rule.name}」에서` : `${org} 자치법규에서`} 미첨부 사유서 서식을 찾지 못해 서식 이름만 적었습니다.`} 기관에서 쓰는 서식이 있으면 그것을 따르세요.`);
  blank();
  hd('의안명'); i(bill); blank();
  hd('제안이유'); t(str(reason) || '(제안이유)'); blank();
  if (rule?.exempt.length) {
    hd(`미첨부 사유 (「${rule.name}」 ${rule.exemptAt} 각 호 가운데 해당하는 것에 표시)`);
    rule.exempt.forEach((x, k) => i(`□ ${k + 1}. ${x}`));
  } else {
    hd('미첨부 사유');
    i(rule ? `(「${rule.name}」에서 작성 제외 사유를 읽지 못했습니다. 조례를 확인해 적으세요.)` : '(기관 비용추계 조례의 작성 제외 사유를 확인해 적으세요.)');
  }
  blank();
  hd('사유 설명'); i(''); blank();
  hd('작성자'); i(who(author) || '(부서, 직급, 이름)'); blank();
  t(`근거: ${LAW78}${rule ? `, 「${rule.name}」${rule.exemptAt ? ' ' + rule.exemptAt : ''}` : ''}`);
  if (rule?.link) t(`조례 원문: ${rule.link}`);
  return { title: '비용추계서 미첨부 사유서', blocks: B, lines: linesOf('비용추계서 미첨부 사유서', B), checked: 'form' };
}

const DEFAULT_API = { findLocalRule, getOrdinance };

/**
 * 붙임 서류 만들기 — write_cost_docs_hwpx와 제정·개정 한글 도구의 cost_docs가 함께 쓴다
 * @returns { made: [만든 파일], out: 응답에 더할 칸, notes }
 */
export async function costAttachments({ home, bill, reason, which = '둘 다', author = {}, stem = null, inline = false }, api = DEFAULT_API) {
  if (!COST_DOCS.includes(which)) throw new ToolError(`붙임 서류는 ${COST_DOCS.join(', ')} 가운데 하나로 적어 주세요.`);
  const { result, notes } = await withLaw(async () => {
    const rule = await api.findLocalRule(home.org, 'cost');
    if (!rule) return null;
    return costRuleOf(rule, await api.getOrdinance(rule.mst));
  });
  const rule = result ?? null;
  const docs = [
    ...(which !== '미첨부 사유서' ? [costEstimateDoc({ org: home.org, bill, reason, author, rule })] : []),
    ...(which !== '비용추계서' ? [costReasonDoc({ org: home.org, bill, reason, author, rule })] : []),
  ];
  const base = stem ?? `${kstStamp()}_${safeFileName(bill).slice(0, 50)}`;
  const files = docs.map((d) => ({ 종류: d.title, name: `${base}_${d.title.replace(/\s+/g, '')}_서식확인필요.hwpx` }));
  const made = emitHwpx(files, (...tmps) => docs.forEach((d, k) => writeNoticeHwpx(tmps[k], { numberLine: '', title: d.title, blocks: d.blocks, lines: d.lines })), { inline });
  return {
    made, notes,
    out: {
      붙임_서류_근거: rule ? `${LAW78}, 「${rule.name}」${[rule.itemsAt, rule.exemptAt].filter(Boolean).length ? ' ' + [rule.itemsAt, rule.exemptAt].filter(Boolean).join('·') : ''}` : `${LAW78} (${home.org} 비용추계 조례를 찾지 못함)`,
      ...(rule?.link ? { 붙임_서류_조례_주소: rule.link } : {}),
      서식_확인: docs.map((d) => `${d.title}: ${d.checked === 'items' ? '조례가 정한 항목만 옮김, 서식 칸 배치는 확인 필요' : '서식 확인 필요(서식 이름만)'}`),
      ...(/규칙안$/.test(String(bill)) ? { 붙임_서류_알림: '규칙안은 의회에 내는 의안이 아니어서 보통 비용추계서를 붙이지 않습니다(우리 판단). 기관 조례를 확인하세요.' } : {}),
      빈칸: '비용 숫자, 연도별 표, 재원조달 방안, 미첨부 사유 표시는 비워 두었습니다. 담당자가 채웁니다.',
    },
  };
}

/** 의안명 — 조례·규칙 이름이면 끝에 “안” */
const billOf = (s) => { const n = str(s).replace(/^「|」$/g, ''); return /(조례|규칙)$/.test(n) ? `${n}안` : n; };

async function costDocsHwpx(args) {
  const home = homeOf(args.jurisdiction);
  const bill = billOf(args.name);
  if (!bill) throw new ToolError('조례안 이름(name)을 적어 주세요. 예) 대전광역시 경계선지능인 평생교육 지원 조례안');
  const which = str(args.docs) || '둘 다';
  const a = args.author && typeof args.author === 'object' ? args.author : {};
  const author = Object.fromEntries([['org', a.org], ['dept', a.dept], ['rank', a.rank], ['name', a.name]].map(([k, v]) => [k, str(v)]).filter(([, v]) => v));
  const { made, out, notes } = await costAttachments({ home, bill, reason: args.reason, which, author, inline: [true, 'true'].includes(args.return_file) });
  return withFiles({
    의안명: bill, 지자체: home.org, ...(home.note ? { 이름_읽은_방법: home.note } : {}),
    결과: `한글 파일 ${made.length}개를 만들었습니다.`,
    만든_파일: made,
    ...out,
    ...noteOf(notes),
    주의: '만든 파일은 초안입니다. 서식은 기관 조례 원문 서식에 맞춰 확인하세요. 법률 자문이 아닙니다.',
  }, made);
}

/** 원격 MCP(src/mcp/http.js)의 tools/list에서 쓰는 설명 — 서버에 저장하지 않고 한 번만 받는 주소를 준다 */
export const REMOTE_COST_DESCRIPTION = '파일을 만듭니다. 조례안 붙임 서류인 비용추계서와 비용추계서 미첨부 사유서 한글 파일을 만들고, 파일마다 한 번만 받을 수 있는 다운로드 주소(1시간 뒤 사라짐)를 돌려준다. 받는 주소를 사용자에게 그대로 보여 주세요. '
  + '근거는 「지방자치법」 제78조와 우리 기관 비용추계 조례이고, 의안명과 제안이유만 채운다. 서버 AI는 쓰지 않는다.';

export const COST_DOCS_SCHEMA = { type: 'string', enum: COST_DOCS, description: '붙임 서류 (선택). 비용추계서, 미첨부 사유서, 둘 다. 서식 칸 배치는 확인 필요로 표시하고 아는 값만 채운다' };

export const COST_TOOL = {
  name: 'write_cost_docs_hwpx',
  description: '파일을 만듭니다. 조례안을 낼 때 붙이는 비용추계서와 비용추계서 미첨부 사유서를 한글 파일로 out/mcp/에 만든다. 근거는 「지방자치법」 제78조와 우리 기관 비용추계 조례이고, 그 조례가 정한 항목과 작성 제외 사유만 옮긴다. 의안명과 제안이유만 채우고 비용 숫자와 재원은 비워 둔다. 서버 AI는 쓰지 않는다.',
  inputSchema: {
    type: 'object',
    properties: {
      return_file: RETURN_FILE,
      jurisdiction: { type: 'string', description: '조례안을 낼 지자체 이름. 예) 대전광역시, 대전 서구' },
      name: { type: 'string', description: '조례안 이름. 예) 대전광역시 경계선지능인 평생교육 지원 조례안' },
      reason: { type: 'string', description: '제안이유 (선택)' },
      docs: { ...COST_DOCS_SCHEMA, description: '만들 서류. 비용추계서, 미첨부 사유서, 둘 다(기본)' },
      author: { type: 'object', description: '작성자(모두 선택). 비우면 빈칸', properties: { org: { type: 'string', description: '기관' }, dept: { type: 'string', description: '부서' }, rank: { type: 'string', description: '직급' }, name: { type: 'string', description: '이름' } } },
    },
    required: ['jurisdiction', 'name'],
  },
  readOnly: false,
  run: costDocsHwpx,
};
