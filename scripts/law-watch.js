/**
 * 법령 개정 감시를 미리 계산해 둔다 — 새벽 예약 검진 뒤에 (scripts/dawn-checkup.cmd)
 *   node scripts/law-watch.js [기관]   (기관을 빼면 기관 설정의 우리 기관)
 * 정비안·개정안은 만들지 않는다. 바뀐 법령과 영향만 out/law-watch/에 둔다.
 */
import { buildWatch } from '../src/law-watch.js';
import { getHome } from '../src/home.js';

const org = process.argv[2] || getHome().org;
const t = Date.now();
const w = await buildWatch(org);
console.log(`${org} 법령 개정 감시 — 최근 ${w.days}일 시행 ${w.inForce}개, 우리가 인용 ${w.cited}개, 고칠 곳 있는 법령 ${w.toFix}개 (${Math.round((Date.now() - t) / 1000)}초)`);
