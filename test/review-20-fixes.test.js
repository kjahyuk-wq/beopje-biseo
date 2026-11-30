// 20차 검토 반영 — N13(키 없이 시·군·구 목록), N12(19차 N9·N11 되돌림 시험)
process.env.LAW_OFFLINE = '1';
import test from 'node:test';
import assert from 'node:assert/strict';

test('N13: 키 없는 PC의 기관 고르기 — 전국 저장본에서 시·도 소속 시·군·구 이름', async () => {
  const { snapshotSigungu } = await import('../src/checkup/stats.js');
  assert.deepEqual(snapshotSigungu('대전광역시'), ['대전광역시 대덕구', '대전광역시 동구', '대전광역시 서구', '대전광역시 유성구', '대전광역시 중구']);
  assert.equal(snapshotSigungu('경기도').length, 31);
  assert.deepEqual(snapshotSigungu('세종특별자치시'), []); // 기초자치단체 없음
});

test('19차 N9: 함께 고칠 곳의 “제1항의 … 제2호”는 고치기 전 구조로 — 호를 모두 지워도 이 항의 제2호로 읽음', async () => {
  const { structureOrdinance } = await import('../src/ordinance/structure.js');
  const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
  const { findRelatedFixes } = await import('../src/ordinance/xref.js');
  const st = structureOrdinance({ name: '대전광역시 시험 조례', mst: 1, org: '대전광역시', articles: [
    { jo: 5, joSub: 0, label: '제5조', title: '지원', text: '제5조(지원) ① 시장은 신청을 받는다.\n② 시장은 심사한다.\n③ 제1항의 신청을 받은 시장은 제2호에 해당하면 우선 지원한다.\n1. 청년\n2. 노인' },
  ] });
  // 제3항의 호를 모두 지우면: 제3항 머리의 “제2호”는 (현행 구조상) 제3항제2호 — 지워지므로 “고쳐야 함”
  // 고친 뒤 구조로 보면 제3항에 호가 없어 제1항제2호로 읽혀 놓쳤다
  const del = [{ type: 'delete', target: '제5조제3항제1호' }, { type: 'delete', target: '제5조제3항제2호' }];
  const r = findRelatedFixes(st, applyEdits(st, validateEdits(st, del).ok), { edits: del });
  assert.ok(r.some((x) => /제2호/.test(x.text ?? x.cite ?? '') && x.verdict === 'fix'), JSON.stringify(r));
});

test('19차 N11: 앞장 정식 이름 — 이름이 다른 법으로 확인되면 적힌 그대로, 찾지 못하면 적힌 그대로', async () => {
  const { coverLawsFor } = await import('../src/amend-cli.js');
  const { structureOrdinance } = await import('../src/ordinance/structure.js');
  const st = structureOrdinance({ name: '대전광역시 시험 조례', mst: 1, org: '대전광역시', articles: [
    { jo: 1, joSub: 0, label: '제1조', title: '목적', text: '제1조(목적) 이 조례는 「가법」, 「나법」 및 「다 법」에 따라 필요한 사항을 정한다.' },
  ] });
  const lookup = async (n) => (n === '가법' ? { name: '가법 시행령' } : n === '다 법' ? { name: '다법' } : null);
  assert.deepEqual(await coverLawsFor(st, [], [], { lookup }), ['가법', '나법', '다법']);
});

test('시연 장면 4: AI 첫 답이 코드 검증에 걸리면 진행 기록에 무엇을 왜 거부했는지 한 줄', async () => {
  const { firstRejectLine } = await import('../src/amend-cli.js');
  assert.equal(firstRejectLine({ firstRejected: [] }), null);
  const line = firstRejectLine({ firstRejected: [
    { type: 'annex_replace', target: '별표 1', row: '대강당란', message: '별표 1에 “대강당란”란이 없습니다' },
    { type: 'annex_replace', target: '별표 1', row: '소강당란', message: '별표 1에 “소강당란”란이 없습니다' },
  ] });
  assert.equal(line.trim(), 'AI 첫 답 거부: 별표 1 대강당란 — 별표 1에 “대강당란”이 없습니다 (외 1건) → 사유를 붙여 다시 쓰게 함');
});

test('입법예고문: 개정이유 문단은 내어쓰지 않음(번호 붙은 주요내용만 내어쓰기)', async () => {
  const { buildNotice } = await import('../src/notice/index.js');
  const n = buildNotice({ lawName: '충청북도 시험 조례', billTitle: '충청북도 시험 조례 일부개정조례안', mode: 'amend', kind: '조례', org: '충청북도', reason: '사용료를 현실화하려는 것임.', mainPoints: ['사용료 인상'] }); // 공통 틀(대전광역시 본청은 본청 서식)
  assert.equal(n.blocks.find((b) => b.text === '사용료를 현실화하려는 것임.').style, 'text');
  assert.equal(n.blocks.find((b) => /^가\. 사용료 인상/.test(b.text)).style, 'indent');
});

test('22차 N16: 검토의견서 미리보기 글이 빈 서식이 아니라 채운 글, 옛 미리보기 그림은 뺌', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { writeHwpx } = await import('../src/hwpx/package.js');
  const { fillOpinionForm } = await import('../src/hwpx/opinion-form.js');
  const { readZipEntries } = await import('../src/extract/zip.js');
  const P = (t) => `<hp:p id="0" paraPrIDRef="1" styleIDRef="0"><hp:run charPrIDRef="2">${t == null ? '' : `<hp:t>${t}</hp:t>`}</hp:run></hp:p>`;
  const TC = (c, r, t, cs = 1, rs = 1) => `<hp:tc name=""><hp:subList id="">${P(t)}</hp:subList><hp:cellAddr colAddr="${c}" rowAddr="${r}"/><hp:cellSpan colSpan="${cs}" rowSpan="${rs}"/><hp:cellSz width="20000" height="${r === 2 ? 30000 : 2000}"/></hp:tc>`;
  const SEC = `<?xml version="1.0" encoding="UTF-8"?><hs:sec>${P('“000”에 대한 검토의견서')}<hp:p id="0"><hp:run charPrIDRef="2"><hp:tbl id="1" rowCnt="3" colCnt="3"><hp:sz width="60000" widthRelTo="ABSOLUTE" height="34000"/><hp:tr>${TC(0, 0, '개 정 안', 1, 2)}${TC(1, 0, '검 토 의 견', 2, 1)}</hp:tr><hp:tr>${TC(1, 1, '수정안')}${TC(2, 1, '검토사유')}</hp:tr><hp:tr>${TC(0, 2)}${TC(1, 2)}${TC(2, 2)}</hp:tr></hp:tbl></hp:run></hp:p></hs:sec>`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'form-'));
  const file = path.join(dir, 'form.hwpx'), out = path.join(dir, 'out.hwpx');
  writeHwpx({ entries: [
    { name: 'mimetype', data: Buffer.from('application/hwp+zip') },
    { name: 'Contents/section0.xml', data: Buffer.from(SEC) },
    { name: 'Preview/PrvText.txt', data: Buffer.from('“000”에 대한 검토의견서') },
    { name: 'Preview/PrvImage.png', data: Buffer.from('png') },
  ] }, file);
  fillOpinionForm(file, out, [{ provision: '안 제3조', revision: '원안 동의', reason: '사유' }], { org: '대전광역시' }, { title: '공연법 일부개정법률안', lawName: '공연법', amendKind: '일부' });
  const z = readZipEntries(fs.readFileSync(out));
  const prv = z.get('Preview/PrvText.txt')().toString('utf8');
  assert.match(prv, /“공연법 일부개정법률안”에 대한 검토의견서/);
  assert.match(prv, /원안 동의/);
  assert.equal(z.get('Preview/PrvImage.png'), undefined);
});
