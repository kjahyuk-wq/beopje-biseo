// 내용 의견(LLM) — 모의 공급자로 근거 번호 검증·서식 행 변환·캐시를 확인한다 (API 호출 없음).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, evidenceLabel, OPINION_SCHEMA, draftContentOpinions } from '../src/opinion/ai-opinion.js';
import { checkRequired } from '../src/llm/index.js';

const EVIDENCE = {
  bill: { title: '재한외국인 처우 기본법 일부개정법률안', reason: '…' },
  items: [{ id: 'B1', where: '제11조의2', type: 'insert', text: '① 국가 및 지방자치단체는 … 센터를 설치 또는 지정ㆍ운영할 수 있다.', tags: ['시설·기관 설치'] }],
  ordinances: [{ id: 'O1', name: '대전광역시 외국인주민 지원 조례', org: '대전광역시', article: '제12조의2(외국인주민 통합지원센터 설치·운영)', text: '…', why: '주제어' }],
};
const op = (evidence, confidence = '높음') => ({
  provision_ref: '안 제11조의2제1항', provision_text: '센터를 설치 또는 지정ㆍ운영할 수 있다', revision: '기존 지원센터를 센터로 지정한 것으로 보는 경과조치 신설',
  reason: '대전시는 조례로 외국인주민 통합지원센터를 운영 중임.', category: '기존 사업·시설 중복', evidence, confidence,
});

test('검증: 없는 근거 번호·개정 조항 근거가 없는 의견은 버린다', () => {
  const r = validate({ data: { need_reply: true, summary: 's', departments: ['외국인 정책'], opinions: [op(['B1', 'O1']), op(['B1', 'O9']), op(['R', 'O1'])] }, model: 'm', provider: 'mock' }, EVIDENCE);
  assert.equal(r.opinions.length, 1);
  assert.deepEqual(r.dropped.map((d) => d.why), ['없는 근거 번호: O9', '개정 조항(B) 근거 없음']);
  assert.equal(r.needReply, true);
});

test('검증: 남은 의견이 없으면 회신 불필요', () => {
  const r = validate({ data: { need_reply: true, summary: 's', departments: [], opinions: [op(['O1'])] } }, EVIDENCE);
  assert.equal(r.needReply, false);
});

test('검증: 스키마 필수 항목이 빠지면 오류', () => {
  assert.throws(() => validate({ data: { need_reply: true, opinions: [] } }, EVIDENCE), /형식 오류/);
  assert.deepEqual(checkRequired({ need_reply: false, summary: '', departments: [], opinions: [{ ...op(['B1']), category: '엉뚱함' }] }, OPINION_SCHEMA), ['$.opinions[0].category: 허용값 아님 (엉뚱함)']);
});

test('근거 번호 → 출처 표기', () => {
  assert.equal(evidenceLabel('B1', EVIDENCE), '안 제11조의2');
  assert.equal(evidenceLabel('O1', EVIDENCE), '「대전광역시 외국인주민 지원 조례」 제12조의2');
});

test('같은 근거·모델이면 저장된 결과를 다시 쓴다 (API 한 번만)', async () => {
  let calls = 0;
  const llm = { name: 'mock', model: `m-${Date.now()}`, async generateJson() { calls++; return { data: { need_reply: true, summary: 's', departments: [], opinions: [op(['B1', 'O1'])] }, model: 'm', provider: 'mock' }; } };
  const a = await draftContentOpinions(EVIDENCE, llm);
  const b = await draftContentOpinions(EVIDENCE, llm);
  assert.equal(calls, 1);
  assert.equal(a.cached, false);
  assert.equal(b.cached, true);
});
