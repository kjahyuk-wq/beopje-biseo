// ③ 의견조회 — 이 법을 인용하지 않았지만 같은 일을 하는 우리 조례(주제어로 찾음)를 보고서 영향 절에 보인다
// 재한외국인 처우 기본법 예시: AI 의견 5건 중 3건이 「대전광역시 외국인주민 지원 조례」 제12조의2를 근거로 드는데 영향 표는 그 조례를 ‘무관’으로만 적었다
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { ROOT } = await import('../src/config.js');
const { analyzeFile } = await import('../src/analyze.js');
const { collectEvidence, renderEvidence } = await import('../src/opinion/evidence.js');
const { relatedSection } = await import('../src/report/html.js');

test('주제어로 찾은 조례: 근거 수집 결과에 남고, 보고서 묶음에 조·찾은 낱말·원문·검토의견 번호가 붙는다', async () => {
  const dir = path.join(ROOT, 'examples', '의견조회_재한외국인처우기본법');
  const file = path.join(dir, fs.readdirSync(dir).find((n) => /의안원문/.test(n)));
  const r = analyzeFile(file);
  const ev = await collectEvidence(r);
  // AI에 보내는 글은 그대로 — 새 칸(mst·link·words·related)은 renderEvidence에 나오지 않는다
  assert.doesNotMatch(renderEvidence(ev), /ordinInfoP|찾은 낱말/);
  const hit = ev.related.find((o) => o.name === '대전광역시 외국인주민 지원 조례' && /^제12조의2\(/.test(o.article));
  assert.ok(hit, ev.related.map((o) => `${o.name} ${o.article}`).join(' / '));
  assert.ok(hit.why.startsWith('주제어로 찾음') && hit.words.includes('센터') && /^https?:/.test(hit.link));
  assert.ok(ev.related.every((o) => ev.ordinances.includes(o)), 'AI에 근거로 넘긴 조문만');

  const rows = [
    { kind: '내용', reason: '경과조치 필요\n(근거: 부칙, 「대전광역시 외국인주민 지원 조례」 제12조의2)', provision: '부칙', revision: '…' },
    { kind: '내용', reason: '국비 지원 명시 필요', provision: '안 제11조의2제5항', revision: '…' },
    { kind: '내용', reason: '「대전광역시 외국인주민 지원 조례」 제12조의2의 센터 명칭 정비 기간 필요', provision: '부칙', revision: '…' },
    { kind: '조례 영향', reason: '「대전광역시 외국인주민 지원 조례」 제12조의2', provision: '', revision: '' },
  ];
  const view = { bill: r.bill, opinion: { rows, related: ev.related }, impact: { ordinances: [{ name: '대전광역시 외국인주민 지원 조례', level: 'none' }] } };
  const html = relatedSection(view);
  assert.match(html, /이 법을 인용하지 않았지만 같은 일을 하는 우리 조례\(주제어로 찾음\)/);
  const li = html.split('<li>').find((x) => x.includes('제12조의2'));
  assert.match(li, /검토의견 1·3번 근거/); // 조례 영향 행(4번)과 조례를 대지 않은 2번은 빼고
  assert.match(li, /찾은 낱말: [^<]*센터/);
  assert.match(li, /href="https?:[^"]+"[^>]*>원문/);
  assert.match(li, /영향 표에 ‘무관’/);
  // 조문 자체가 이 법을 「」로 인용하면 이 묶음에 넣지 않는다(영향 표 몫)
  assert.doesNotMatch(html, /세계인의 날 기념\)/);
  // 0건이면 묶음을 숨긴다
  assert.equal(relatedSection({ bill: r.bill, opinion: { rows, related: [] } }), '');
  assert.equal(relatedSection({ bill: r.bill, opinion: null }), '');
});
