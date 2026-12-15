// 두 번째 기관 충청북도 — 화면 ‘예시 넣기’(public/app.js EXAMPLES.충청북도)와 같은 입력이 키 없이 저장본·저장된 AI 답으로 끝까지 도는지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (args) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-'));
  const r = spawnSync(process.execPath, ['src/cli.js', ...args, '--org', '충청북도', '--out', out], {
    cwd: ROOT, encoding: 'utf8', timeout: 180000,
    env: { ...process.env, LAW_OFFLINE: '1', LLM_REPLAY: '1', LAW_OC: '', ANTHROPIC_API_KEY: '', LLM_PROVIDER: '' },
  });
  return { text: (r.stdout ?? '') + (r.stderr ?? ''), status: r.status, out };
};

test('충북 개정: 자치연수원 시설사용료 — 제7조제2항에 감경 대상 호 신설, 자체 대조 일치 (키 없이)', () => {
  const r = run(['amend', '충청북도자치연수원 시설사용료 징수 조례', '--intent', '도내 대학이 교육·행사의 목적으로 직접 사용하는 경우에도 사용료의 100분의 50을 감경할 수 있도록 감경 대상에 추가한다']);
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /제7조제2항에 제5호를 다음과 같이 신설한다\./);
  assert.match(r.text, /자체 대조 1\/1 일치/);
});

test('충북 제정: 충북에 없는 노후계획도시 조례 — 다른 시·도 5곳 비교, 점검 오류 0 · 확인할 것 2 (키 없이)', () => {
  const r = run(['enact', '충청북도 노후계획도시 정비 및 지원에 관한 조례', '--purpose', '노후계획도시의 정비와 지원에 필요한 사항을 정하여 노후계획도시를 체계적으로 정비하고 도민의 주거환경을 개선한다', '--law', '노후계획도시 정비 및 지원에 관한 특별법', '--law', '노후계획도시 정비 및 지원에 관한 특별법 시행령']);
  assert.equal(r.status, 0, r.text);
  // 제13조 “영 제24조제2항에 따라 … 같은 조 제3항”은 시행령의 항 — 이 조의 없는 항으로 읽지 않는다
  // 제13조②가 법 제18조의4제4항이 대통령령에 맡긴 동의자 수 산정을 도정법 시행령 준용으로 정함 — 확인할 것 하나 (25차 1-1); 목적 조항 약칭 “법” 확인 하나 더(제정 정답지 f-04)
  assert.match(r.text, /조 20개 · 오류 0 · 확인할 것 2/);
  assert.match(r.text, /제13조\(총괄사업관리자 지정 제안\) 상위법이 대통령령에 맡긴 사항을 조례가 정합니다 — 「노후계획도시 정비 및 지원에 관한 특별법」 제18조의4: “동의자 수 산정”/);
  assert.match(r.text, /유사 조례 5건 \(서울, 부산, 인천, 대전, 경기\)/);
  assert.doesNotMatch(r.text, /(?:비슷한|같은 이름의) 조례가 이미 있습니다/);
});

test('충북 위임사항: 농지법 시행규칙 “건축조례로 정하는” → 「충청북도 건축 조례」 개정 검토 (본청 조례가 시·군 조례에 밀리지 않게)', () => {
  const r = run(['delegation', 'examples/위임사항통보_목록_2026-09-22.xlsx']);
  assert.equal(r.status, 0, r.text);
  assert.match(r.text, /판정: 제정 필요·검토 4 · 관련 조례 개정 검토 2/);
  assert.match(r.text, /「충청북도 건축 조례」\(위임 문구가 이름을 댄 건축조례\)/);
});

test('충북 조례 찾기: “건축”이면 본청 「충청북도 건축 조례」가 앞에 (키 없이)', async () => {
  process.env.LAW_OFFLINE = '1';
  const { searchOwnOrdinances } = await import('../src/law/api.js');
  const { resolveHome } = await import('../src/home.js');
  const rows = await searchOwnOrdinances('건축', resolveHome('충청북도'));
  assert.ok(rows.some((r) => r.name === '충청북도 건축 조례'), rows.map((r) => r.name).join(', '));
  assert.equal(rows[0].org, '충청북도');
});
