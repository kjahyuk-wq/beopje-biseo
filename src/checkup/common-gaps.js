/**
 * 전국 공통 미제정 위임 — “법은 조례로 정하라(의무)고 했는데 같은 급 자치단체가 거의 다 안 만든 것”
 *
 * 옥외광고물법 제6조의2(옥외광고발전기금)처럼 법 문언은 의무지만 같은 급 대부분이 조례를 두지 않은 위임은
 * ‘고쳐야 함’ 대신 ‘확인할 것’으로 낮추고 전국 현황을 이유로 보인다. 지우지 않는다(놓침 막기).
 *
 * 전국 현황은 저장된 전국 검진 결과에서 미리 센 작은 표(config/common-gaps.json)를 쓴다 — 검진 때마다 전국 파일을 읽지 않게.
 * 표 만들기: node scripts/build-common-gaps.js (전국 재판정 뒤 다시)
 *
 * 표 모양: { built, source, levels: { sido: { total, singleTier: [...] }, sigungu: { total } },
 *           items: { sido: { '법령|조': [공백 수, 조례로 정한 수, 정한 단층제 수] }, sigungu: { … } } }
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../config.js';

export const COMMON_GAPS_FILE = path.join(ROOT, 'config', 'common-gaps.json');
/** 같은 급에서 공백인 곳이 이 비율 이상이면 낮춘다 */
export const COMMON_GAP_MIN = 0.8;
/** 같은 급에서 이미 조례로 정한 곳이 이 비율을 넘으면 낮추지 않는다 */
export const COMMON_HAVE_MAX = 0.2;
export const LEVEL_WORD = { sido: '시·도 본청', sigungu: '시·군·구' };

let cached;
/** 표 읽기 — 없거나 깨졌으면 null (그러면 아무것도 낮추지 않는다). COMMON_GAPS_FILE 환경변수로 다른 파일(시험), 'none'이면 표 없음 */
export function loadCommonGaps() {
  const f = process.env.COMMON_GAPS_FILE;
  if (f === 'none') return null;
  const file = f ? path.resolve(f) : COMMON_GAPS_FILE;
  if (cached?.file === file) return cached.table;
  let table = null;
  try { table = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { table = null; }
  if (!table?.items || !table?.levels) table = null;
  cached = { file, table };
  return table;
}

/** 이 위임이 같은 급 전국 공통 미제정인지 — 맞으면 { level, gap, have, total }, 아니면 null */
export function commonGapOf(table, level, law, label) {
  const lv = table?.levels?.[level], row = table?.items?.[level]?.[`${law}|${label}`];
  if (!lv?.total || !Array.isArray(row)) return null;
  const [gap, have = 0] = row;
  if (!(gap / lv.total >= COMMON_GAP_MIN) || have / lv.total > COMMON_HAVE_MAX) return null;
  return { level, gap, have, total: lv.total };
}

export const commonGapText = (c) => `법 문언상 의무입니다. 다만 전국 ${LEVEL_WORD[c.level] ?? c.level} ${c.total}곳 중 ${c.gap}곳이 이 위임을 조례로 정하지 않았습니다 — 재원·사무가 있으면 제정을 검토하세요`;

/**
 * ‘고쳐야 함’ 위임 공백(조건부·확인할 것·다른 조례에 맡긴 것이 아닌 것) 중 전국 공통 미제정인 것을 ‘확인할 것’으로 낮춘다.
 * 목록에서 빼지 않는다. 표가 없으면 그대로. @returns 낮춘 수
 */
export function applyCommonGaps(gaps, level, table = loadCommonGaps()) {
  if (!table || !Array.isArray(gaps)) return 0;
  let n = 0;
  for (const g of gaps) {
    if (g.optional || g.ask || g.other || g.ruleOnly) continue;
    const c = commonGapOf(table, level, g.law, g.label);
    if (!c) continue;
    g.ask = commonGapText(c);
    g.common = c;
    n++;
  }
  return n;
}
