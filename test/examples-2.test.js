// 예시 2(호 신설+부칙 경과조치 개정, 대전에 아직 없는 주제 제정)가 키 없이 저장본·저장된 AI 답으로 끝까지 도는지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (args) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ex2-'));
  const r = spawnSync(process.execPath, ['src/cli.js', ...args, '--out', out], {
    cwd: ROOT, encoding: 'utf8', timeout: 180000,
    env: { ...process.env, LAW_OFFLINE: '1', LLM_REPLAY: '1', LAW_OC: '', ANTHROPIC_API_KEY: '', LLM_PROVIDER: '' },
  });
  return { text: (r.stdout ?? '') + (r.stderr ?? ''), status: r.status, out };
};

test('예시 2 개정: 제8조에 호 신설 + 부칙 경과조치, 자체 대조 일치 (키 없이)', () => {
  const r = run(['amend', '대전광역시인재개발원 시설사용료 징수조례', '--intent', '다자녀가정이 시설을 사용하면 사용료의 30퍼센트를 감면하는 규정을 새로 두고, 이 조례 시행 전에 사용 허가를 받은 경우에는 종전 규정을 따르도록 경과조치를 둔다']);
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /제8조에 제5호를 다음과 같이 신설한다\./);
  assert.match(r.text, /경과조치/);
  assert.match(r.text, /자체 대조 1\/1 일치/);
});

test('예시 2 제정: 위임 조항이 없는 상위법도 정의·지자체 조문을 근거로 — 법을 인용하고 정의가 같다, 점검 오류 0 (키 없이)', () => {
  const r = run(['enact', '대전광역시 디지털 포용 촉진 조례', '--purpose', '고령자·장애인 등 디지털 취약계층이 디지털 기술을 쉽게 이용하도록 돕고 디지털 격차를 줄인다', '--law', '디지털포용법']);
  assert.equal(r.status, 0, r.text);
  // 확인할 것 1 — AI가 제16조③에 “사무의 민간위탁 또는 공공기관 위탁에 관한 대전광역시 조례”처럼 제명이 아닌 말을 씀(24차 L6 점검이 잡는다); 목적 조항 약칭 “법” 확인 하나 더(제정 정답지 f-04)
  assert.match(r.text, /조 18개 · 오류 0 · 확인할 것 2/);
  assert.match(r.text, /“사무의 민간위탁 또는 공공기관 위탁에 관한 대전광역시 조례”는 제명이 아닙니다/);
  assert.doesNotMatch(r.text, /인용하지 않았습니다|정의가 상위법/);
  const html = fs.readFileSync(path.join(r.out, fs.readdirSync(r.out).find((f) => f.endsWith('.html'))), 'utf8');
  assert.match(html, /「디지털포용법」 제2조/);
});

test('예시 1 제정: 대전에 없는 조례(분산에너지) — 법 제38조·시행령 제50조 위임 조항, 다른 시·도 5곳 비교, 점검 오류 0 (키 없이)', () => {
  const r = run(['enact', '대전광역시 분산에너지 활성화 지원 조례', '--purpose', '분산에너지 활성화를 통해 지역에서 에너지를 생산하고 소비하는 체계를 갖추어 에너지 자립과 전력계통 안정에 기여한다', '--law', '분산에너지 활성화 특별법', '--law', '분산에너지 활성화 특별법 시행령']);
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /조 16개 · 오류 0 · 확인할 것 3/);
  // 새 눈 검토 3: 낫표 없는 서술형 인용 “시의 사무위탁에 관한 조례”도 제명이 아니라고 짚음
  assert.match(r.text, /“시의 사무위탁에 관한 조례”는 제명이 아닙니다/);
  // 확인 2건: 제11조가 위원회를 두면서 다른 위원회가 대신한다고 함(38차 1-1), 요건이 붙은 임의 위임(법 제38조②)을 “위임”으로 적은 제정이유(36차 2-1)
  assert.match(r.text, /제11조\(분산에너지위원회\) 위원회를 두면서 다른 위원회가 대신한다고 합니다/);
  assert.match(r.text, /요건이 붙은 임의 위임을 근거로 적었습니다 — 「분산에너지 활성화 특별법」 제38조제2항/);
  assert.match(r.text, /유사 조례 5건 \(서울, 부산, 인천, 경기, 충남\)/);
  assert.doesNotMatch(r.text, /(?:비슷한|같은 이름의) 조례가 이미 있습니다/);
  const files = fs.readdirSync(r.out);
  assert.ok(!files.some((f) => f.includes('_검토필요')), files.join(', '));
  const html = fs.readFileSync(path.join(r.out, files.find((f) => f.endsWith('.html'))), 'utf8');
  assert.match(html, /제38조\(분산에너지특화지역 지정의 효과 등\)/);
  assert.match(html, /제50조\(분산에너지지원센터의 조직 등\)/);
});
