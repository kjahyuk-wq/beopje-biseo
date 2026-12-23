// 법제처 법령 본문의 항·호·목 번호 읽기 — 응답은 실제 저장본(2026. 11. 26.)의 꼴을 줄여 옮긴 것
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'law-parts-'));
process.env.LAW_CACHE_DIR = cache;
process.env.LAW_OC = 'test';
delete process.env.LAW_OFFLINE;
after(() => fs.rmSync(cache, { recursive: true, force: true }));
const bodies = new Map(); // MST → 조문단위
globalThis.fetch = async (url) => Response.json({ 법령: { 기본정보: {}, 조문: { 조문단위: bodies.get(new URL(url).searchParams.get('MST')) } } });
const { loadVersion } = await import('../src/law/api.js');
const { checkLoc } = await import('../src/checkup/index.js');
let seq = 0;
const load = (name, 조문단위) => { const mst = String(++seq); bodies.set(mst, 조문단위); return loadVersion({ mst, name, effective: '2026-01-01' }); };
const L = (jo, hang = 0, ho = 0, mok = 0, hoSub = 0) => ({ jo, joSub: 0, hang, ho, hoSub, mok });

test('열여섯째 항부터 “<16>”으로 오는 항 번호를 동그라미 번호로 읽는다 (「화물자동차 운수사업법」 제11조제20항)', async () => {
  const 항 = [
    { 항번호: '①', 항내용: '① 운송사업자는 허가받은 사항의 범위에서 사업을 성실하게 수행하여야 한다.' },
    { 항번호: '⑮', 항내용: '⑮ 운송사업자는 계약을 체결하여야 한다.' },
    { 항번호: '<16>', 항내용: '<16> 삭제 <2018.2.13>' },
    { 항번호: '<20>', 항내용: '<20> 운송사업자는 적재된 화물이 떨어지지 아니하도록 덮개ㆍ포장ㆍ고정장치 등 필요한 조치를 하여야 한다.' },
    { 항번호: '<24>', 항내용: '<24> 다음 각 호의 사항을 국토교통부령으로 정할 수 있다.', 호: [{ 호번호: '1.', 호내용: '1. 차고지 이용에 관한 사항' }] },
  ];
  const law = await load('화물자동차 운수사업법', [{ 조문여부: '조문', 조문번호: '11', 조문제목: '운송사업자의 준수사항', 조문내용: '제11조(운송사업자의 준수사항)', 항 }]);
  assert.equal(checkLoc(law, L(11, 20)), null, '있는 항을 없는 항으로 띄우지 않는다');
  assert.equal(checkLoc(law, L(11, 24, 1)), null);
  assert.equal(checkLoc(law, L(11, 16)), 'deletedPart');
  assert.equal(checkLoc(law, L(11, 25)), 'missingPart');
  assert.match(law.articles[0].text, /\n⑳ 운송사업자는 적재된/);
  assert.match(law.articles[0].text, /\n㉔ 다음 각 호/);
});

test('“가. 삭제”만 남은 목을 인용하면 삭제된 항·호로 (「의료법」 제2조제2항제5호, 계산증명규칙의 “(삭제)” 꼴)', async () => {
  const 항 = [
    { 항번호: '①', 항내용: '① "의료인"이란 면허를 받은 의사ㆍ간호사를 말한다.' },
    { 항번호: '②', 항내용: '② 의료인은 다음 각 호의 임무를 수행한다.', 호: [{ 호번호: '5.', 호내용: '5. 간호사는 다음 각 목의 업무를 임무로 한다.', 목: [
      { 목번호: '가.', 목내용: '가. 삭제 <2024.9.20>' }, { 목번호: '나.', 목내용: '나. 진료의 보조' }, { 목번호: '다.', 목내용: '다. 기록의 정정 및 삭제' },
    ] }] },
    { 항번호: '③', 항내용: '③ (삭제)' },
  ];
  const law = await load('의료법', [{ 조문여부: '조문', 조문번호: '2', 조문제목: '의료인', 조문내용: '제2조(의료인)', 항 }]);
  assert.equal(checkLoc(law, L(2, 2, 5, 1)), 'deletedPart');
  assert.equal(checkLoc(law, L(2, 2, 5, 2)), null);
  assert.equal(checkLoc(law, L(2, 2, 5, 3)), null, '글 속에 “삭제”가 든 목은 삭제된 것이 아니다');
  assert.equal(checkLoc(law, L(2, 3)), 'deletedPart');
});

test('항 없이 호만 있는 조는 항 0으로 — “제1항” 인용은 없는 항이 아니라 표기 문제(참고) (「경제교육지원법」 제2조제1항)', async () => {
  const { soleHangItems } = await import('../src/checkup/index.js');
  const 호 = [{ 호번호: '1.', 호내용: '1. "경제교육"이란 경제와 관련된 모든 교육을 말한다.' }, { 호번호: '2.', 호내용: '2. 삭제 <2021.1.5>' }];
  const law = await load('경제교육지원법', [{ 조문여부: '조문', 조문번호: '2', 조문제목: '정의', 조문내용: '제2조(정의) 이 법에서 사용하는 용어의 뜻은 다음과 같다.', 항: { 호 } }]);
  assert.deepEqual(Object.keys(law.structure['2-0'].hangs), ['0']);
  assert.equal(checkLoc(law, L(2, 0, 1)), null);
  assert.equal(checkLoc(law, L(2, 1)), 'soleHang');
  assert.equal(checkLoc(law, L(2, 1, 1)), 'soleHang');
  assert.equal(checkLoc(law, L(2, 1, 2)), 'deletedPart', '삭제된 호는 삭제로');
  assert.equal(checkLoc(law, L(2, 1, 3)), 'missingPart', '없는 호는 없는 호로');
  assert.equal(checkLoc(law, L(2, 2)), 'missingPart');
  assert.equal(soleHangItems(law, L(2, 1), '같은 법 제2조제1항 각 호(같은 항 제6호는 제외한다)에 따른 금액'), true);
  assert.equal(soleHangItems(law, L(2, 1), '같은 법 제2조제1항에 따른 금액'), false);
});
