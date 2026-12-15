/**
 * 조례 제정안 초안 (LLM) — 목적 + 상위법 위임 조항(L#) + 다른 시·도 유사 조례(S#)만 근거로
 * 조문 체계와 조문을 쓴다. 조마다 참고한 근거 번호를 단다.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT } from '../config.js';
import { checkRequired } from '../llm/index.js';
import { tocMatrix } from './reference.js';
import { resolveHome } from '../home.js';

/** 우리 기관에 맞춘 스키마 — 대전이면 지금까지와 같은 글자 (저장된 결과를 다시 쓰도록) */
export const enactSchema = (home) => ({
  type: 'object',
  additionalProperties: false,
  required: ['title', 'articles', 'addenda', 'reason', 'main_points', 'notes'],
  properties: {
    title: { type: 'string', description: `조례 제명 (예: ${home.org} ○○ 지원 조례)` },
    articles: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'text', 'basis'],
        properties: {
          title: { type: 'string', description: '조 제목 (괄호 없이)' },
          text: { type: 'string', description: '조 본문. 항은 ①②로, 호는 줄을 바꿔 “1.” “2.”로 시작. 조 번호·제목은 쓰지 않는다' },
          basis: { type: 'array', items: { type: 'string' }, description: '참고한 근거 번호 (P 목적, L1…, S1…)' },
        },
      },
    },
    addenda: { type: 'array', items: { type: 'string' }, description: '부칙 문장' },
    reason: { type: 'string', description: '제정 이유 — “~하려는 것임” 문체 3~5문장' },
    main_points: { type: 'array', items: { type: 'string' }, description: '주요내용 (가. 나. 없이 한 줄씩)' },
    notes: { type: 'string', description: '담당자 확인이 필요한 점 (재정 부담, 다른 조례와의 관계, 위임 근거가 약한 조항 등)' },
  },
});
export const ENACT_SCHEMA = enactSchema(resolveHome('대전광역시'));
// 비교 대상: 시·도면 다른 시·도, 시·군·구면 다른 지자체(기초 포함)
const others = (home) => (home.level === 'sido' ? '다른 시·도' : '다른 지자체');

export const systemFor = (home) => `당신은 ${home.legalOffice}에서 자치법규 입안을 맡은 주무관입니다.
제정 목적, 상위법의 위임 조항, ${others(home)}의 같은 주제 조례를 보고 ${home.org} 조례 제정안을 씁니다.

조문 체계 (자치법규 표준 구성)
- 제1조(목적) → 제2조(정의, 필요한 경우) → 책무·적용범위 → 계획 수립 → 사업·지원 → 위원회 등 추진체계 → 협력·위탁 → 포상 등 → 시행규칙 위임 순으로 짭니다. 필요 없는 조는 넣지 않습니다.
- 조 번호는 쓰지 않습니다 (프로그램이 제1조부터 매깁니다). 다른 조를 가리킬 때는 이 안의 순서대로 “제N조”로 씁니다.
- 항은 ①②, 호는 줄을 바꿔 “1.” “2.”로 씁니다.

입안 원칙
- 상위법이 조례로 정하도록 위임한 사항은 빠짐없이 담고, 위임 조항을 목적 조항이나 해당 조에 「법령명」 제N조로 인용합니다.
- 주민의 권리를 제한하거나 의무를 부과하는 규정, 벌칙·과태료는 상위법의 위임이 있을 때만 둡니다(지방자치법 제28조). 위임이 없으면 넣지 말고 notes에 적습니다.
- 지원 규정은 “예산의 범위에서 … 지원할 수 있다”처럼 재량 규정으로 씁니다.
- ${others(home)} 조례는 구성과 표현을 참고만 하고 그대로 베끼지 않습니다. ${home.org}에 맞게(“${home.headTitle}”, “${home.unit}”) 씁니다.
- 자료에 없는 사실(예산액, 기관명 등)을 지어내지 마세요. 필요하면 notes에 “확인 필요”로 적습니다.
- basis에는 그 조를 쓸 때 참고한 근거 번호를 적습니다 (목적 P, 위임 조항 L#, 유사 조례 S#).`;

const CACHE_DIR = path.join(ROOT, 'out', '.cache', 'llm-enact');
const clip = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);

export function renderReferences({ name, purpose }, refs, home = resolveHome(refs.home ?? '대전광역시')) {
  const lines = [`# 만들 조례: ${name}`, '', '## [P] 제정 목적', purpose];
  lines.push('', '## 상위법 조항 (위임 문구 포함)');
  if (!refs.laws.some((l) => l.provisions.length)) lines.push('(지정한 상위법 없음 또는 위임 조항 없음)');
  for (const l of refs.laws) for (const p of l.provisions) lines.push(`### [${p.id}] 「${l.name}」 ${p.label}(${p.title})${p.delegation.length ? ' 〔조례 위임〕' : ''}`, clip(p.text, 1200));
  lines.push('', `## ${others(home)}의 같은 주제 조례`);
  if (!refs.similar.length) lines.push('(찾지 못함)');
  for (const s of refs.similar) lines.push(`### [${s.id}] ${s.name} (시행 ${s.effective})`, `목차: ${s.toc.map((t) => `${t.label}(${t.title})`).join(', ')}`, clip(s.text, 3500));
  if (refs.similar.length) {
    const m = tocMatrix(refs.similar).filter((r) => r.count >= 2).map((r) => `${r.title} ${r.count}곳`);
    if (m.length) lines.push('', `여러 ${home.level === 'sido' ? '시·도' : '지자체'}에 공통으로 있는 조: ${m.join(', ')}`);
  }
  return lines.join('\n');
}

/**
 * 조 제목·나뉜 조 바로잡기 — 작은 모델(젬마 등)이 자주 그런다
 *   제목에 번호까지(“제1조 (목적)”) → “목적”
 *   한 조를 둘로 나눔(“제6조(…) (계속)”, 바로 앞 조와 같은 제목) → 앞 조에 붙임 (조례에 같은 제목의 조가 이어 나올 일은 없다)
 */
// 본문 앞에 조 머리를 또 붙인 것(“제1조(목적) 이 조례는 …”) — 조 머리는 제목에서 따로 찍으므로 떼어 낸다(전반검토3 안티그래비티 8)
//   제목 괄호가 있는 꼴만 — “제3조에 따른 …”처럼 본문이 조 인용으로 시작하는 것은 그대로
const stripHead = (t) => String(t ?? '').replace(/^\s*제\d+조(?:의\d+)?\s*\([^)\n]*\)\s*/, '');

export function tidyArticles(articles) {
  const out = [];
  for (const a of articles) {
    // 메모를 조로 쓴 것(“NOTES”·“확인 필요” — 젬마 10. 27. 실측 제정 1)은 조문이 아니다 — 확인할 것은 notes 칸에 따로 온다
    if (/^(?:notes?|memo|메모|비고|확인\s*(?:필요|사항))$/i.test(String(a.title ?? '').trim())) continue;
    const cont = /\(계속\)\s*$/.test(a.title);
    const title = a.title.replace(/\(계속\)\s*$/, '').trim().replace(/^제\d+조(?:의\d+)?\s*/, '').replace(/^\(|\)$/g, '').trim();
    const prev = out[out.length - 1];
    // 같은 제목은 앞 조가 문장 중간에서 끊겼을 때만 이어 붙인다 — 제목이 비었거나(“제3조”만) 내용이 다른 같은 제목 조는 그대로 둔다
    if (prev && (cont || (title && title === prev.title && !/다\.\s*$/.test(prev.text)))) {
      // 문장 중간에서 끊겼으면 그대로 잇고, 문장이 끝났으면 줄을 바꾼다
      const more = stripHead(a.text);
      //   뒤 조각이 항·호·목 번호(“②”·“2.”·“나.”)로 시작하면 호 중간에서 끊긴 것이라 줄을 바꾼다(정답지 t-03, 우리 판단)
      prev.text = /다\.\s*$/.test(prev.text) || /^\s*(?:[①-⑳]|\d+(?:의\d+)?\.\s|[가-하]\.\s)/.test(more) ?`${prev.text.trimEnd()}\n${more.trimStart()}` : prev.text + more;
      prev.basis = [...new Set([...prev.basis, ...a.basis])];
    } else out.push({ ...a, title, text: stripHead(a.text) });
  }
  return out;
}

export async function draftEnactment({ name, purpose }, refs, llm) {
  const home = resolveHome(refs.home ?? '대전광역시');
  const SYSTEM = systemFor(home);
  const schema = enactSchema(home);
  const user = `${renderReferences({ name, purpose }, refs, home)}\n\n위 자료로 「${name}」 제정안을 작성하세요.`;
  const key = crypto.createHash('sha1').update(JSON.stringify([llm.name, llm.model, SYSTEM, user, schema])).digest('hex');
  const f = path.join(CACHE_DIR, key + '.json');
  let res;
  if (fs.existsSync(f)) res = { ...JSON.parse(fs.readFileSync(f, 'utf8')), cached: true };
  else {
    res = await llm.generateJson({ system: SYSTEM, user, schema, name: 'ordinance_enactment' });
    const problems = checkRequired(res.data, ENACT_SCHEMA);
    if (problems.length) throw new Error(`LLM 응답 형식 오류: ${problems.slice(0, 3).join('; ')}`);
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(f, JSON.stringify(res));
  }
  const ids = new Set(['P', ...refs.laws.flatMap((l) => l.provisions.map((p) => p.id)), ...refs.similar.map((s) => s.id)]);
  const d = res.data;
  return {
    title: String(d.title || name).trim().replace(/\s*제정안$/, '') || name,
    articles: tidyArticles(d.articles).map((a, i) => ({ jo: i + 1, title: a.title, text: a.text.trim(), basis: a.basis.map((b) => b.replace(/^\[|\]$/g, '').trim()).filter((b) => ids.has(b)) })),
    addenda: d.addenda?.length ? d.addenda : ['이 조례는 공포한 날부터 시행한다.'],
    reason: d.reason, mainPoints: d.main_points, notes: d.notes,
    model: res.model, provider: res.provider, cached: !!res.cached, usage: res.usage,
  };
}
