/**
 * 자치법규 위임사항 통보 검토 보고서 — 항목마다 해당 여부·위임 문구·우리 조례·판정·시행일·다음 할 일
 */
import { dotDate } from '../law/api.js';
import { h, REPORT_TOKENS, REPORT_UNIFY, PRINT_OPEN } from './style.js';

const TONE = { high: 'high', medium: 'mid', low: 'low', none: 'none' };
const dday = (d) => (d == null ? '' : d > 0 ? `시행 D-${d}` : d === 0 ? '오늘 시행' : `시행 중 (${-d}일 지남)`);

// lawSnapshot: 법제처 저장본 날짜('2026-10-07') — 인증키 없이 저장본으로만 판정했을 때
export function renderDelegationReport(result, { source = '', lawSnapshot = null } = {}) {
  const items = result.items;
  const count = (v) => items.filter((x) => x.verdict.startsWith(v)).length;
  const failed = items.filter((x) => x.error).length;
  const cards = items.map((x) => {
    const ords = [...x.citing, ...x.related];
    return `<article class="item ${TONE[x.level]}">
  <header><span class="no">${h(x.no)}</span><b>「${h(x.law)}」 ${h(x.article)}${x.articleTitle ? `(${h(x.articleTitle)})` : ''}</b>
    <span class="badge ${TONE[x.level]}">${h(x.verdict)}</span><span class="sub">${h(x.requiredText || (x.required ? '필수' : '임의'))} · ${h(x.form)} · ${h(dday(x.dday))}</span></header>
  <p class="why">${h(x.why)}</p>
  ${x.sentences.length ? `<div class="deleg">${x.sentences.map((s) => `<p>${h(s)}</p>`).join('')}</div>` : ''}
  ${ords.length ? `<ul class="ords">${ords.map((o) => `<li>${o.link ? `<a href="${h(o.link)}" target="_blank" rel="noopener">${h(o.name)}</a>` : h(o.name)}${o.articles?.length ? ` ${h(o.articles.join(', '))}` : ''} <span class="sub">— ${h(o.why)}</span></li>`).join('')}</ul>` : ''}
  ${x.action?.type === 'enact' ? `<p class="next">다음 할 일: <b>제정안</b> — 제명(제안) 「${h(x.action.name)}」, 상위법 ${h(x.action.laws.join(', '))}${x.sameLaw ? ` <span class="sub">(같은 법 위임 ${h(x.sameLaw.join(', '))}번과 한 조례로 묶을 수 있음)</span>` : ''}</p>` : ''}
  ${x.action?.type === 'amend' ? `<p class="next">다음 할 일: <b>개정 검토</b> — 「${h(x.action.name)}」</p>` : ''}
  <details><summary>위임사항 원문</summary><p class="sub">${h(x.text)}</p><p class="sub">소관: ${h(x.ministry)} · 마련주체: ${h(x.maker)} · 공포 ${h(dotDate(x.promulgated))} · 시행 ${h(dotDate(x.effective))}</p></details>
</article>`;
  }).join('');
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>위임사항 통보 검토</title>
<style>
${REPORT_TOKENS}
*{box-sizing:border-box}
${REPORT_UNIFY}
.stats{margin:8px 0 12px}
.item{margin:-1px 0 0;padding:10px 12px;border:1px solid var(--line);border-left:3px solid var(--line);background:#fff}
.item.high{border-left-color:var(--high)}.item.mid{border-left-color:var(--mid)}.item.low{border-left-color:var(--low)}.item.none{background:var(--stripe);color:var(--fg-head)}
.item header{display:flex;flex-wrap:wrap;gap:2px 8px;align-items:center}.item header>b{color:var(--navy);font-size:14px}
.no{display:inline-grid;place-items:center;min-width:22px;height:20px;padding:0 5px;border-radius:2px;background:var(--head);color:var(--fg-head);font-size:12px;font-weight:700;font-variant-numeric:tabular-nums}
.badge.high{background:var(--high-bg);color:var(--high)}.badge.mid{background:var(--mid-bg);color:var(--mid)}.badge.low{background:var(--low-bg);color:var(--low)}
.why{margin:6px 0 0;font-size:13.5px;font-weight:700}
.deleg{margin:6px 0 0;padding:6px 10px;border-left:3px solid #a9bbdb;background:var(--stripe)}.deleg p{margin:2px 0;font-size:13px;line-height:1.7}
.ords{margin:6px 0 0;padding-left:20px;font-size:13px}.next{margin:8px 0 0;padding:5px 10px;border:1px solid var(--line-weak);border-left:3px solid var(--accent);font-size:13px}
.item details{margin-top:6px}.item details summary{cursor:pointer;color:var(--accent);font-size:12.5px}.item details p{margin:4px 0 0}
main>p.sub:last-of-type{margin-top:12px}
</style></head><body><main>
<h1>자치법규 위임사항 통보 검토</h1>
<p class="sub">${h(result.home)} 기준 · ${h(dotDate(result.today))}${source ? ` · ${h(source)}` : ''} · ${lawSnapshot ? `법제처 저장본(${h(dotDate(lawSnapshot))}) 자치법규로 판정` : '법제처 자치법규 조회로 판정'} (AI 사용 안 함)</p>
<div class="stats"><span><b>${items.length}</b>건</span><span><b style="color:var(--high)">${count('제정 필요')}</b> 제정 필요(필수)</span><span><b style="color:var(--mid)">${count('제정 검토') + count('관련 조례')}</b> 제정·개정 검토</span><span><b style="color:var(--low)">${count('반영') + count('해당 조례 없음')}</b> 확인</span><span><b>${count('해당 없음')}</b> 해당 없음</span>${failed ? `<span><b style="color:var(--high)">${failed}</b> 법제처 조회 실패 — 판정 확인 필요</span>` : ''}</div>
${cards}
<p class="sub" title="판정은 제명·인용 조문으로 찾은 결과입니다. 제명은 제안일 뿐입니다.">다른 이름의 조례에 이미 있을 수 있으니 담당 부서가 확인하세요.</p>
</main>${PRINT_OPEN}</body></html>`;
}
