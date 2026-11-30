// 법령 이름 바뀜 추적(findLaw) — 같은 법의 새 판이 시행돼도 옛 이름에서 현행 이름으로 잇는다.
// 법제처 응답(out/.cache에 쌓이는 모양 그대로)을 흉내 낸 고정 입력으로, 인터넷·실제 저장본 없이 돈다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 흉내 응답은 임시 폴더에만 쌓는다 (실제 out/.cache와 섞지 않는다)
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'law-renamed-'));
process.env.LAW_CACHE_DIR = dir;
process.env.LAW_OC = 'test';
delete process.env.LAW_OFFLINE;
delete process.env.LAW_CACHE_ANY;

const search = (rows) => ({ LawSearch: { totalCnt: String(rows.length), law: rows } });
const row = (id, mst, name, eff, kind = '일부개정') => ({ 법령ID: id, 법령일련번호: mst, 법령명한글: name, 시행일자: eff, 제개정구분명: kind, 소관부처명: '가상부' });
const body = (name, extra = {}) => ({ 법령: { 기본정보: { 법령명_한글: name, ...extra }, 조문: { 조문단위: [
  { 조문여부: '전문', 조문번호: '1', 조문내용: '제1장 총칙' },
  { 조문여부: '조문', 조문번호: '1', 조문제목: '목적', 조문내용: '제1조(목적) 이 법은 …을 목적으로 한다.' },
  { 조문여부: '조문', 조문번호: '7', 조문내용: '제7조 삭제 <2025. 5. 27.>' },
] } } });

// 열쇠: target|query·ID·MST|nw|page — 없는 조회는 빈 검색 결과
const routes = new Map();
const on = (k, v) => routes.set(k, v);
globalThis.fetch = async (url) => {
  const p = new URL(url).searchParams;
  const k = [p.get('target'), p.get('query') ?? (p.get('ID') ? 'ID=' + p.get('ID') : 'MST=' + p.get('MST')), p.get('nw') ?? '', p.get('page') ?? ''].join('|');
  const v = routes.get(k) ?? (p.get('ID') || p.get('MST') ? { 법령: {} } : search([]));
  return new Response(JSON.stringify(v), { status: 200 });
};
const { findLaw } = await import('../src/law/api.js');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('이름 바뀜: 이름을 바꾼 뒤 타법개정 판이 시행돼 ID 조회가 옛 이름을 돌려줘도 현행 이름으로 잇는다', async () => {
  const OLD = '가나분권 및 지역발전에 관한 특별법', NEW = '가나분권 및 균형성장에 관한 특별법';
  // 옛 이름 현행 검색 — 현행 법령만 오고, 옛 이름으로도 걸린다
  on(`law|${OLD}||`, search([row('900001', '5003', NEW, '20261015', '타법개정'), row('900002', '5101', OLD + ' 시행령', '20260102')]));
  // 옛 이름 연혁 — 이름 바꾼 판(새 이름)과 옛 이름의 판들
  on(`eflaw|${OLD}|1|1`, search([
    row('900001', '5002', NEW, '20260701', '타법개정'),
    row('900001', '5001', OLD, '20260102', '타법개정'),
    row('900001', '5000', OLD, '20230710', '제정'),
  ]));
  // 법령ID 조회: 새 판(타법개정, 2026-10-15 시행)인데 이름이 옛 이름으로 온다 — 어제까지는 새 이름이었다
  on('law|ID=900001||', body(OLD, { 제개정구분: '타법개정', 시행일자: '20261015' }));
  on('law|MST=5003||', body(NEW, { 제개정구분: '타법개정', 시행일자: '20261015' })); // 이전법령명 없음 (이름 바꾼 판이 아니므로)
  on(`eflaw|${NEW}|1|1`, search([row('900001', '5002', NEW, '20260701', '타법개정')]));
  const r = await findLaw(OLD);
  assert.ok(r, '찾을 수 없음으로 떨어지면 안 된다');
  assert.equal(r.law.name, NEW);
  assert.equal(r.law.mst, '5003');
  assert.equal(r.renamedFrom, OLD);
  assert.equal(r.wholeRevision, false);
  assert.equal(r.law.previousName, OLD, '직전 이름은 연혁에서 채운다');
  assert.equal(r.law.structure['7-0'].deleted, true);
});

test('이름 바뀜: 옛 이름 현행 검색에 안 걸려도 ID 조회가 옛 이름이면 연혁의 뒤 이름으로 잇는다', async () => {
  const OLD = '다라 진흥법', NEW = '다라 산업 진흥법';
  on(`eflaw|${OLD}|1|1`, search([row('900011', '6001', NEW, '20250101'), row('900011', '6000', OLD, '20200101', '제정')]));
  on('law|ID=900011||', body(OLD, { 제개정구분: '타법개정' }));
  on(`law|${NEW}||`, search([row('900011', '6002', NEW, '20261015', '타법개정')]));
  on('law|MST=6002||', body(NEW));
  const r = await findLaw(OLD);
  assert.equal(r?.law.name, NEW);
  assert.equal(r.law.mst, '6002');
});

test('이름 바뀜: 두 번 바뀐 뒤 타법개정 판(이전법령명 빔)도 사이 이름을 연혁에서 보아 조 번호 확인 대상으로', async () => {
  const A = '마바 관리법', B = '마바 관리 및 지원법', C = '마바 지원에 관한 법률';
  on(`law|${A}||`, search([row('900021', '7003', C, '20261015', '타법개정')]));
  on(`eflaw|${A}|1|1`, search([
    row('900021', '7002', C, '20220101'), row('900021', '7001', B, '20180101'), row('900021', '7000', A, '20100101', '제정'),
  ]));
  on('law|ID=900021||', body(A));
  on('law|MST=7003||', body(C));
  const r = await findLaw(A);
  assert.equal(r?.law.name, C);
  assert.equal(r.wholeRevision, true);
});

test('이름 바뀜: 폐지된 법(현행에 같은 법령ID 없음, ID 조회 본문 없음)은 잇지 않는다', async () => {
  const OLD = '사아 특별조치법', OTHER = '사아 특별조치법 시행령';
  on(`eflaw|${OLD}|1|1`, search([row('900031', '8000', OLD, '20000101', '제정')]));
  on(`law|${OLD}||`, search([row('900032', '8100', OTHER, '20000101')]));
  const r = await findLaw(OLD);
  assert.equal(r, null);
});

test('이름 바뀜: 현행 이름(“○○부 소관” 앞머리)의 연혁이 0건이어도 앞머리 뗀 이름의 연혁에서 옛 이름 뒤 전부개정을 본다', async () => {
  const OLD = '자차농업육성법 시행규칙', BARE = '자차농어업 육성에 관한 법률 시행규칙', NEW = '가상부 소관 ' + BARE;
  on(`law|${OLD}||`, search([row('900041', '9003', NEW, '20260629')]));
  // 옛 이름 연혁 — 부분 일치라 옛 이름 행만 온다
  on(`eflaw|${OLD}|1|1`, search([row('900041', '9000', OLD, '20090101', '제정')]));
  on('law|ID=900041||', body(NEW));
  on(`law|${NEW}||`, search([row('900041', '9003', NEW, '20260629')]));
  on('law|MST=9003||', body(NEW)); // 이전법령명 없음
  // 현행 이름 연혁은 0건(라우트 없음), 앞머리 없는 이름 연혁에 전부개정 두 번
  on(`eflaw|${BARE}|1|1`, search([
    row('900041', '9002', BARE, '20201201', '전부개정'), row('900041', '9001', BARE, '20130612', '전부개정'),
  ]));
  const r = await findLaw(OLD);
  assert.equal(r?.law.name, NEW);
  assert.equal(r.wholeRevision, true);
});

test('이름 바뀜: 옛 이름 뒤 판을 연혁에서 한 줄도 못 보면 전부개정 여부를 알 수 없어 조 번호 확인 대상으로', async () => {
  const OLD = '차카 보호법', NEW = '차카 보호 및 지원에 관한 법률';
  on(`law|${OLD}||`, search([row('900051', '9103', NEW, '20250101')]));
  on(`eflaw|${OLD}|1|1`, search([row('900051', '9100', OLD, '20100101', '제정')]));
  on('law|ID=900051||', body(NEW));
  on(`law|${NEW}||`, search([row('900051', '9103', NEW, '20250101')]));
  on('law|MST=9103||', body(NEW));
  const r = await findLaw(OLD);
  assert.equal(r?.law.name, NEW);
  assert.equal(r.wholeRevision, true);
});

test('이름 바뀜: 옛 이름 검색과 현행 이름 검색을 받은 날이 달라도(지난 판이 남은 응답) 같은 법령ID의 가장 늦은 판을 고른다', async () => {
  const OLD = '타파 사무처리 규칙', NEW = '타파 운영규칙';
  // 옛 이름 검색 — 먼저 받아 둔 응답이라 지난 판
  on(`law|${OLD}||`, search([row('900061', '9201', NEW, '20240119')]));
  on(`eflaw|${OLD}|1|1`, search([row('900061', '9201', NEW, '20240119', '전부개정'), row('900061', '9200', OLD, '20200101', '제정')]));
  on('law|ID=900061||', body(NEW));
  // 현행 이름 검색 — 나중에 받은 응답이라 새 판
  on(`law|${NEW}||`, search([row('900061', '9202', NEW, '20261012')]));
  on('law|MST=9202||', body(NEW));
  on('law|MST=9201||', body(NEW));
  const r = await findLaw(OLD);
  assert.equal(r?.law.mst, '9202');
  assert.equal(r.law.effective, '2026-10-12');
});
