// 24차 독립 검토 ① 법령 반영 — 제정 근거·점검 (L3·L4·L12·L22)
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { titleKey, sameTitle, nameScore, tocMatrix } = await import('../src/enact/reference.js');
const { checkEnactment } = await import('../src/enact/check.js');
const { resolveHome } = await import('../src/home.js');
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('L3: 조 제목 맞추기 — 낱말 가운데 “의·등”은 그대로, 짧은 제목은 똑같을 때만', () => {
  assert.equal(titleKey('정의'), '정의');
  assert.equal(titleKey('의견수렴'), '의견수렴');
  assert.equal(titleKey('위원회의 구성 및 운영'), '위원회구성운영');
  assert.equal(titleKey('재정지원 등'), '재정지원');
  assert.equal(sameTitle(titleKey('정의'), titleKey('재정지원')), false);
  assert.equal(sameTitle(titleKey('기본계획'), titleKey('기본계획의 수립')), true);
  const rows = tocMatrix([
    { id: 'S1', toc: [{ label: '제2조', title: '정의' }, { label: '제9조', title: '재정지원' }] },
    { id: 'S2', toc: [{ label: '제2조', title: '정의' }, { label: '제8조', title: '재정지원 등' }] },
  ]);
  assert.deepEqual(rows.map((r) => [r.title, r.count]), [['정의', 2], ['재정지원', 2]]);
});

test('L4: 유사 조례 점수 — 일반어(촉진)만 같은 다른 주제 조례는 0.7 아래', () => {
  const home = resolveHome('대전광역시');
  assert.ok(nameScore('대전광역시 디지털 포용 촉진 조례', '경기도 디지털포용 조례', home) >= 0.7);
  assert.ok(nameScore('대전광역시 디지털 포용 촉진 조례', '부산광역시 산업 디지털 전환 촉진에 관한 조례', home) < 0.7);
});

test('L12: 시·도 조례에 시·군·구·교육감이 맡을 위임은 “반영 확인”으로 띄우지 않는다', async () => {
  const refs = { home: '대전광역시', similar: [], laws: [{ name: '평생교육법', provisions: [
    { id: 'L1', label: '제21조', title: '시ㆍ군ㆍ구평생학습관 등의 설치ㆍ운영 등', delegation: ['④ 시ㆍ군ㆍ구평생학습관의 설치ㆍ운영 등에 필요한 사항은 해당 지방자치단체의 조례로 정한다.'], asked: true },
    { id: 'L2', label: '제20조', title: '시ㆍ도평생교육진흥원', delegation: ['③ 시ㆍ도진흥원의 운영에 필요한 사항은 시ㆍ도의 조례로 정한다.'], asked: true },
  ] }] };
  const draft = { title: '대전광역시 평생교육 진흥 조례', articles: [{ jo: 1, title: '목적', text: '이 조례는 「평생교육법」에 따라 평생교육 진흥에 필요한 사항을 규정함을 목적으로 한다.', basis: [] }], addenda: [] };
  const c = await checkEnactment(draft, refs, { verifyCitations: false });
  const titles = c.issues.map((x) => x.title).join(' / ');
  assert.doesNotMatch(titles, /제21조/);
  assert.match(titles, /제20조/);
});

test('L22: 의안 문구의 입안 형식 — “다음” 없는 “각 호의”, 쉼표 없는 “다만”은 참고(오류·경고 숫자는 그대로) — 의견조회 예시', () => {
  const r = spawnSync(process.execPath, ['src/cli.js', 'examples/의견조회_재한외국인처우기본법'], { cwd: ROOT, encoding: 'utf8', timeout: 180000, env: { ...process.env, LAW_OFFLINE: '1', LLM_REPLAY: '1', LAW_OC: '', ANTHROPIC_API_KEY: '' } });
  const out = (r.stdout ?? '') + (r.stderr ?? '');
  assert.match(out, /· 입안 형식: “다음 각 호의”의 “다음”이 빠진 것 같습니다 — 개정문 제11조의2/);
  assert.match(out, /· 입안 형식: “다만” 뒤에 쉼표\(“다만,”\)가 빠졌습니다/);
  assert.match(out, /오류 2 · 경고 2/);
});
