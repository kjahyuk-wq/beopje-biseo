/**
 * 위임조례 만들기 도우미 — 맡긴 사항을 다 담았는지 대조(설계 5장)
 *   뼈대 초안이든, AI가 다듬은 초안이든, 담당자가 올린 조례안이든 같은 함수로 본다.
 *
 *   담음      조문이 맡긴 조를 인용했다. 또는 세부 담을 것의 낱말이 조 제목이나 본문에 모두 있다          등급 없음
 *   확인      세부 낱말 가운데 일부만 있다. 또는 그 사항을 통째로 규칙에 넘겼다(재위임)                   warn
 *   빠짐      인용도 낱말도 없다 — must면 고칠 것(error), cond면 확인(warn), may면 참고(info)
 *   ○ 자리(“○○”, “○명”)가 남은 조는 다 쓴 것으로 보지 않는다 — 쓴 줄에 낱말이 있으면 확인, 빈 틀(○ 줄ㆍ제목)에만 있으면 빠짐(Codex 검토 3).
 *   다른 항ㆍ호를 분명히 적은 인용은 담은 근거로 보지 않는다(citingLabels, Codex 검토 4).
 *   notOurs·ref·named는 대조하지 않는다.
 * 근거: 길라잡이 9쪽(필수적 조례), 14쪽(법제처 2014. 1. 15. 회신 13-0413 — 위임 사항은 조례로 정하여야 함), 79쪽(포괄 재위임).
 * 목적 조가 법 이름만 든 것으로는 담았다고 보지 않는다. 낱말로 ‘담음’을 보는 기준은 우리 판단.
 */
import { iGa, eunNeun } from '../ordinance/josa.js';
import { citingLabels } from './compare.js';
import { COUNTED } from './mandate.js';

export const COVER_BASIS = '길라잡이 9쪽(필수적 조례), 14쪽(법제처 2014. 1. 15. 회신 13-0413 의견제시 사례). 낱말로 담음을 보는 기준은 우리 판단';
const MISSING_LEVEL = { must: 'error', cond: 'warn', may: 'info' };
const nsp = (s) => String(s ?? '').replace(/\s+/g, '');
const REDELEGATE = /규칙으로\s*정(?:한다|할\s*수\s*있다)/;
const TITLE_STOP = /^(?:설치|운영|관리|지원|등|사항|기준|절차)$/;

/**
 * @param items 맡긴 사항 [{ id, law, at, title, kind, parts }]
 * @param draft { title, articles: [{ title, text, jo? }] }
 * @returns [{ id, at, kind, cover: '담음'|'확인'|'빠짐'|null, level: 'error'|'warn'|'info'|null, why, articles: [조 제목…] }]
 */
export function coverage(items, draft) {
  const arts = (draft.articles ?? []).map((a, i) => ({ ...a, label: a.label ?? `제${a.jo ?? i + 1}조`, title: a.title ?? '', text: a.text ?? '' }));
  const body = arts.filter((a) => !/^목적$/.test(a.title.trim()));
  // ○ 자리(“○○”, “○명”)가 남은 조 — said: ○가 든 줄과 “다음 각 호와 같다”만 있는 머리 줄을 뺀 나머지(담당자가 실제로 쓴 글).
  //   쓴 줄이 하나라도 있으면 조 제목도 함께 본다. 쓴 줄이 없는 빈 틀은 제목도 보지 않는다
  const HOLE = /○/;
  const written = body.filter((a) => !HOLE.test(a.title + a.text));
  const unfilled = body.filter((a) => HOLE.test(a.title + a.text)).map((a) => {
    const said = String(a.text).split('\n').filter((l) => !HOLE.test(l) && !/다음\s*각\s*호와\s*같다\.?\s*$/.test(l)).join('\n');
    return { ...a, said: said.trim() ? `${a.title}\n${said}` : '' };
  });
  return items.map((it) => {
    if (!COUNTED.has(it.kind)) return { id: it.id, at: it.at, kind: it.kind, cover: null, level: null, why: '맡긴 사항으로 세지 않아 대조하지 않았습니다.', articles: [] };
    const cited = citingLabels({ articles: written }, it);
    const words = (it.parts?.length ? it.parts : String(it.title ?? '').split(/\s+|의\s/).map((w) => w.replace(/(?:의|등)$/, '')).filter((w) => w.length >= 2 && !TITLE_STOP.test(w)));
    // 다 쓴 조(○ 자리 없음)에 있으면 담음, ○ 자리가 남은 조의 쓴 줄에만 있으면 채울 곳이 남은 것(확인), ○ 줄과 빈 틀 제목에만 있으면 없는 것(Codex 검토 3)
    const has = (w) => written.filter((a) => nsp(a.title + a.text).includes(nsp(w)));
    const hasPartly = (w) => unfilled.filter((a) => nsp(a.said).includes(nsp(w)));
    const found = words.filter((w) => has(w).length);
    const partly = words.filter((w) => !found.includes(w) && hasPartly(w).length);
    const blankOnly = words.filter((w) => !found.includes(w) && !partly.includes(w) && unfilled.some((a) => nsp(a.title + a.text).includes(nsp(w))));
    // 그 낱말을 담은 문장이 “규칙으로 정한다”면 통째로 넘긴 것으로 본다
    const handedOff = body.some((a) => String(a.text).split(/(?<=다\.)\s*|\n/).some((s) => REDELEGATE.test(s) && words.some((w) => nsp(s).includes(nsp(w)))));
    const where = [...new Set([...written.filter((a) => cited.has(a.label)), ...found.flatMap(has), ...partly.flatMap(hasPartly), ...blankOnly.flatMap((w) => unfilled.filter((a) => nsp(a.title + a.text).includes(nsp(w))))].map((a) => a.title))];
    let cover, why;
    if ((cited.size || (words.length && found.length === words.length)) && !handedOff) { cover = '담음'; why = cited.size ? '맡긴 조를 인용한 조문이 있습니다.' : '세부 담을 것을 모두 조문에 썼습니다.'; }
    else if (handedOff) { cover = '확인'; why = '법이 조례로 정하라고 한 사항을 통째로 규칙에 넘겼습니다. 중요한 내용은 조례에 쓰세요(길라잡이 79쪽, 14쪽 법제처 13-0413).'; }
    else if (found.length || partly.length) { cover = '확인'; why = [partly.length ? `${partly.join(', ')}${eunNeun(partly.at(-1))} 틀만 있고 ○ 자리를 아직 채우지 않았습니다.` : '', words.some((w) => !found.includes(w) && !partly.includes(w)) ? `세부 담을 것 가운데 ${((x) => x.join(', ') + iGa(x.at(-1)))(words.filter((w) => !found.includes(w) && !partly.includes(w)))} 보이지 않습니다${blankOnly.length ? '(빈 틀에만 있음)' : ''}.` : ''].filter(Boolean).join(' '); }
    else if (blankOnly.length) { cover = '빠짐'; why = `${blankOnly.join(', ')}${eunNeun(blankOnly.at(-1))} 빈 틀(○○)만 있고 내용을 쓰지 않았습니다.${it.kind === 'must' ? ' 꼭 담을 것이니 채우세요.' : ''}`; }
    else { cover = '빠짐'; why = it.kind === 'must' ? '꼭 담을 것인데 조문에 없습니다.' : it.kind === 'cond' ? '해당하면 담을 것인데 조문에 없습니다 — 해당하는지 확인하세요.' : '정할 수 있는 것이라 참고로만 알립니다(정책 판단).'; }
    // 끈 항목은 다른 조에 같은 낱말(“운영”)이 있다고 담은 것이 아니다 — 맡긴 조를 인용한 조문이 있을 때만 담음(2026. 12. 24.)
    if (it.on === false && !cited.size && cover === '담음') { cover = '빠짐'; why = '초안에 넣지 않기로 한 사항입니다. 같은 낱말이 다른 조에 있을 뿐입니다.'; }
    const level = cover === '담음' ? null : cover === '확인' ? 'warn' : MISSING_LEVEL[it.kind];
    return { id: it.id, at: it.at, kind: it.kind, cover, level, why, articles: where, basis: COVER_BASIS };
  });
}
