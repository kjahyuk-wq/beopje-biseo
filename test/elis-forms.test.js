// 훈령·예규 서식 읽기(2026. 12. 11.) — 법제처에는 훈령·예규 첨부가 없어 ELIS 본문 화면의 첨부 목록과 2단계 내려받기로 받는다
// 인터넷 없이: 첨부 목록 읽기(같은 고리가 두 번 걸린 화면), ELIS 훈령의 서식 글 나누기·번호 읽기, 서식 파일을 받을 곳이 있는지
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.fetch = async () => { throw new Error('시험: 인터넷 호출 금지'); };
const { parseAttachments } = await import('../src/law/elis.js');
const { loadFormTexts, existingFormLabels, checkForms, hasFormSource } = await import('../src/ordinance/forms.js');

test('ELIS 첨부 목록: 순번마다 한 번, 앞 구분 표시는 뗀다', () => {
  const html = `<a href="#" onclick="fnAttListDown('30000014001009','016','001'); return false;">[별표 ] 별표</a>
    <a href="#" onclick="fnAttListDown('30000014001009','016','002'); return false;">[서식 ] 별지</a>
    <button onclick="fnAttListDown('30000014001009','016','001')">별표</button>
    <button onclick="fnAttListDown('30000014001009','016','002')">별지</button>`;
  assert.deepEqual(parseAttachments(html), [{ seq: '001', title: '별표' }, { seq: '002', title: '별지' }]);
});

test('ELIS 훈령: 첨부 “별지” 파일을 읽어 서식마다 나누고, 번호를 읽고, 바꿀 글자를 찾는다', async () => {
  const ord = { mst: 'elis:30000014001009', source: 'ELIS', link: 'https://www.elis.go.kr/allalr/selectAlrBdtOne?alrNo=30000014001009&histNo=016&menuNm=allAlr', annexes: [] };
  assert.equal(hasFormSource(ord), true);
  assert.equal(hasFormSource({ annexes: [] }), false);
  const attachments = [
    { title: '별표', kind: '별표', download: 'elis:30000014001009/016/001' },
    { title: '별지', kind: '서식', download: 'elis:30000014001009/016/002' },
  ];
  const got = [];
  const get = async (u) => { got.push(u); return [
    { type: 'para', text: '[별지 제1호서식] <개정 2019.12.20.>' }, { type: 'para', text: '허 가 원' }, { type: 'table', rows: [['담 당 자', '…', '교학과장']] },
    { type: 'para', text: '[별지 제2호서식] <개정 2016.2.19.>' }, { type: 'para', text: '교육태도 감점 통지서' },
  ]; };
  const t = await loadFormTexts(ord, { get, attachments });
  assert.deepEqual(got, ['elis:30000014001009/016/002']); // 별표 파일은 받지 않는다
  assert.deepEqual([...t.forms.keys()], ['별지 제1호서식', '별지 제2호서식']);
  const c = checkForms([{ label: '별지 제1호서식', find: '교학과장' }, { label: '별지 제2호서식', find: '교학과장' }], t);
  assert.deepEqual(c.map((x) => x.state), ['found', 'notFound']);
  const labels = await existingFormLabels(ord, { get, attachments });
  assert.deepEqual(labels.labels.map((x) => x.label), ['별지 제1호서식', '별지 제2호서식']);
  assert.equal(labels.unsure, false);
});

test('ELIS 훈령 별표: 첨부 “별표” 파일 하나에 든 별표 1·2를 문단 머리로 나눠 표로 읽는다(서식 파일은 받지 않음)', async () => {
  const { loadAnnexTables, hasAttachmentSource } = await import('../src/ordinance/annex.js');
  const ord = { mst: 'elis:30000014001009', source: 'ELIS', link: 'https://www.elis.go.kr/allalr/selectAlrBdtOne?alrNo=30000014001009&histNo=016&menuNm=allAlr', annexes: [] };
  assert.equal(hasAttachmentSource(ord), true);
  const attachments = [
    { title: '별표', kind: '별표', download: 'elis:30000014001009/016/001' },
    { title: '별지', kind: '서식', download: 'elis:30000014001009/016/002' },
  ];
  const seen = [];
  const blocksOf = (a) => { seen.push(a.download); return [
    { type: 'para', text: '[별표 1] <개정 2019.12.20.>' }, { type: 'para', text: '감점 기준표(제11조제1항 관련)' }, { type: 'table', rows: [['구분', '감점'], ['지각', '0.4점']] },
    { type: 'para', text: '[별표 2] <개정 2019.12.20.>' }, { type: 'para', text: '가점기준(제11조제3항 관련)' }, { type: 'table', rows: [['구분', '가점'], ['학생장', '1.5']] },
  ]; };
  const t = await loadAnnexTables(ord, { attachments, blocksOf });
  assert.deepEqual(seen, ['elis:30000014001009/016/001']);
  assert.deepEqual(t.map((a) => [a.label, a.title]), [['별표 1', '감점 기준표(제11조제1항 관련)'], ['별표 2', '가점기준(제11조제3항 관련)']]);
  assert.deepEqual(t[1].tables[0][1], ['학생장', '1.5']);
});
