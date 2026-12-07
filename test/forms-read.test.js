// 별지 서식 파일 읽기(2026. 12. 4.) — 가짜 첨부로 본다(인터넷·AI 호출 없음)
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.fetch = async () => { throw new Error('시험: 인터넷 호출 금지'); };
const { loadFormTexts, checkForms, formCheckLines, validateForms } = await import('../src/ordinance/forms.js');

// 법제처 첨부 모양: 서식마다 한 파일인 것과, “별지서식” 한 파일에 여러 서식을 담은 것
const FILES = {
  a1: [{ type: 'para', text: '[별지 제1호서식]' }, { type: 'table', rows: [[['신청인'], ['성명']], [['교학과장'], ['  (서명)']]] }],
  all: [{ type: 'para', text: '[별지 제2호서식] 허가원' }, { type: 'para', text: '교학과장 귀하' }, { type: 'para', text: '[별지 제3호서식] 수료증' }, { type: 'para', text: '원장' }],
  pool: [{ type: 'para', text: '등록신청서' }, { type: 'para', text: '담당 부서장 확인' }],
};
const get = async (u) => { if (u === 'bad') throw new Error('못 읽음'); return FILES[u]; };
const ord = (annexes) => ({ annexes });
const edits = (list) => validateForms(list.map(([target, find]) => ({ type: 'form_replace', target, find, replace: '새 글자' }))).ok;

test('서식마다 한 파일, 여러 서식을 담은 파일 모두 문단 머리로 나눠 읽는다(표 칸 글자도)', async () => {
  const L = await loadFormTexts(ord([
    { title: '[별지 제1호서식] 신청서', kind: '서식', download: 'a1' },
    { title: '별지서식', kind: '서식', download: 'all' },
    { title: '[별표 1] 사용료', kind: '별표', download: 'x' }, // 별표는 읽지 않는다
  ]), { get });
  assert.deepEqual([...L.forms.keys()].sort(), ['별지 제1호서식', '별지 제2호서식', '별지 제3호서식']);
  assert.match(L.forms.get('별지 제2호서식'), /교학과장 귀하/);
  assert.doesNotMatch(L.forms.get('별지 제3호서식'), /교학과장/);
  const c = checkForms(edits([['별지 제1호서식', '교학과장'], ['별지 제2호서식', '교학과장'], ['별지 제3호서식', '교학과장'], ['별지 제9호서식', '원장']]), L);
  assert.deepEqual(c.map((x) => x.state), ['found', 'found', 'notFound', 'missing']);
});

test('띄어쓰기가 달라도 찾고, 여러 곳이면 몇 곳인지 알린다', async () => {
  const L = await loadFormTexts(ord([{ title: '별지서식', download: 'all' }]), { get });
  const [c] = checkForms(edits([['별지 제2호서식', '교학 과장']]), L);
  assert.equal(c.state, 'found');
  const { warn, info } = formCheckLines(checkForms(edits([['별지 제1호서식', '신청인']]), await loadFormTexts(ord([{ title: '[별지 제1호서식]', download: 'a1' }]), { get })));
  assert.deepEqual(warn, []);
  assert.match(info[0], /“신청인” 1곳 있음/);
});

test('번호 머리가 없는 서식 파일은 한데 모아 찾고, 어느 서식인지 확인하라고 알린다', async () => {
  const L = await loadFormTexts(ord([{ title: '[별지 서식] 등록신청서 등', download: 'pool' }]), { get });
  const c = checkForms(edits([['별지 제4호서식', '담당 부서장']]), L);
  assert.equal(c[0].state, 'found');
  assert.ok(c[0].pooled);
  assert.match(formCheckLines(c).info[0], /그 서식에 있는지 확인/);
});

test('못 찾은 글자·없는 서식은 검토할 것(경고), 서식 파일이 없거나 못 읽으면 예전처럼 “읽지 못함”', async () => {
  const L = await loadFormTexts(ord([{ title: '[별지 제1호서식]', download: 'a1' }]), { get });
  const { warn } = formCheckLines(checkForms(edits([['별지 제1호서식', '없는 글자'], ['별지 제5호서식', '신청인']]), L));
  assert.match(warn[0], /“없는 글자”를 찾지 못했습니다/);
  assert.match(warn[1], /별지 제5호서식: 현행 자치법규에 이 서식이 없습니다/);
  const bad = await loadFormTexts(ord([{ title: '[별지 제1호서식]', download: 'bad' }]), { get });
  assert.equal(checkForms(edits([['별지 제1호서식', '신청인']]), bad)[0].state, 'unread');
  assert.equal(checkForms(edits([['별지 제1호서식', '신청인']]), null)[0].state, 'unread');
  assert.match(formCheckLines(checkForms(edits([['별지 제1호서식', '신청인']]), null)).warn[0], /서식 파일을 읽지 못했습니다/);
});
