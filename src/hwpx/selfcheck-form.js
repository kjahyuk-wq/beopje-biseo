/**
 * 필수 위임조례 자가진단 체크리스트(대전광역시 법무담당관-2411, 2026. 10. 24. 배포 서식)에 자동 점검 결과를 채운다.
 * 서식은 templates/selfcheck-template.hwpx — 배포한 한글 파일 그대로. 바꾸는 곳은 두 군데뿐이다:
 *   ① 체크 칸 “( □ / □ )” 16개(1·2·3·4·5·6·7-1·7-2번 × Y·N, 서식 순서대로) — 판정한 쪽만 ■
 *   ② 맨 위 안내 문단(☞ …) 자리에 점검 대상·날짜 (줄을 더하면 첫 쪽 표가 다음 쪽으로 밀린다)
 * 판정하지 않은 항목(null — 4·5번과 위임 조항이 없어 볼 것이 없는 항목)은 빈칸 그대로 두어 담당자가 채운다.
 */
import path from 'node:path';
import { ROOT } from '../config.js';
import { readHwpx, writeHwpx, xmlEsc } from './package.js';
import { ITEMS } from '../enact/selfcheck.js';

export const SELFCHECK_TEMPLATE = path.join(ROOT, 'templates', 'selfcheck-template.hwpx');
const BOX = '<hp:t>□</hp:t>';

/** result: selfCheck() 결과, date: “2026. 11. 26.” */
export function fillSelfCheckForm(outFile, result, { date, template = SELFCHECK_TEMPLATE } = {}) {
  const pkg = readHwpx(template);
  const name = 'Contents/section0.xml';
  let xml = pkg.get(name);
  const boxes = xml.split(BOX).length - 1;
  if (boxes !== ITEMS.length * 2) throw new Error(`체크리스트 서식의 체크 칸이 ${boxes}개입니다(${ITEMS.length * 2}개여야 함) — 서식이 바뀌었는지 확인하세요.`);
  const byNo = new Map(result.items.map((x) => [x.no, x.answer]));
  let k = 0;
  xml = xml.replace(/<hp:t>□<\/hp:t>/g, () => {
    const it = ITEMS[Math.floor(k / 2)], side = k % 2 === 0 ? 'Y' : 'N';
    k++;
    return byNo.get(it.no) === side ? '<hp:t>■</hp:t>' : BOX;
  });
  // 맨 위 안내 문단(☞ …확인하시기 바랍니다.) 자리에 점검 대상 — 첫 쪽이 꽉 차 있어 줄을 더하면 표가 다음 쪽으로 밀린다.
  // 같은 문단 모양·글자 모양을 쓰고, 줄 배치(linesegarray)는 한글이 다시 계산하게 뺀다
  const at = xml.indexOf('☞');
  if (at >= 0) {
    const start = xml.lastIndexOf('<hp:p ', at), end = xml.indexOf('</hp:p>', at) + '</hp:p>'.length;
    const head = xml.slice(start, end).match(/^<hp:p [^>]*>/)[0];
    const run = xml.slice(start, end).match(/<hp:run charPrIDRef="(\d+)"/)?.[1] ?? '0';
    const line = `☞ 「${result.target}」 자동 점검(${date}) — 빈칸은 담당자 확인`;
    xml = xml.slice(0, start) + `${head}<hp:run charPrIDRef="${run}"><hp:t>${xmlEsc(line)}</hp:t></hp:run></hp:p>` + xml.slice(end);
  }
  pkg.set(name, xml);
  writeHwpx(pkg, outFile);
  return outFile;
}
