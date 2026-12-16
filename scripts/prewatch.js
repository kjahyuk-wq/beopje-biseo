/**
 * 예고 중인 상위법(국회 쪽)을 미리 계산해 둔다 — 새벽 작업에서 법령 개정 감시 뒤에 (scripts/dawn-checkup.cmd)
 *   node scripts/prewatch.js [기관]   (기관을 빼면 기관 설정의 우리 기관)
 * 국회 본회의를 통과했지만 아직 공포되지 않은 법률 가운데 우리가 인용한 것만 out/law-watch/<기관>.pre.json에 둔다.
 */
import { buildPre } from '../src/prewatch.js';
import { getHome } from '../src/home.js';

const org = process.argv[2] || getHome().org;
const t = Date.now();
const w = await buildPre(org);
console.log(`${org} 예고 중인 상위법(국회) — 공포 전 법률 ${w.counts.items}건, 우리 조례 ${w.counts.ords}건, 고칠 곳 후보 있는 법률 ${w.counts.fix}건, 원문 확인 필요 ${w.counts.check}건, 참고 ${w.pending.length}건 (${Math.round((Date.now() - t) / 1000)}초)${w.notes.length ? '\n' + w.notes.join('\n') : ''}`);
