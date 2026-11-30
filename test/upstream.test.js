// 상위법 확인 — AI에 주는 근거 글 (API 없이)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { upstreamContext } from '../src/upstream/index.js';

test('상위법 확인: 근거 글 — 인용한 조 먼저, 번호 이동·여러 번 개정·인용한 곳을 적는다', () => {
  const entry = {
    name: '공연법', cited: '공연법', renamedFrom: null, since: 3,
    revision: { effective: '2026-08-28', kind: '일부개정', before: '2025-03-25' },
    changes: [
      { label: '제4조의2', title: '부정판매 금지', old: '제4조의2(…) 옛', new: '제4조의2(…) 새', cited: false, movedTo: null },
      { label: '제4조의3', title: '신고기관의 지정', old: '제4조의3(온라인 공연예술의 지원) 옛', new: '제4조의3(신고기관의 지정) 새', cited: true, movedTo: '제4조의5(온라인 공연예술의 지원)' },
      { label: '제37조의2', title: '신고포상금', old: '', new: '제37조의2(신고포상금) 새', cited: false, movedTo: null },
    ],
    places: [{ article: '제5조(지원)', where: '제4조의3', context: '「공연법」 제4조의3에 따른 온라인 공연예술을 지원한다.' }],
  };
  const t = upstreamContext(entry, '대전광역시 공연 지원 조례');
  const lines = t.split('\n');
  assert.match(lines[0], /「공연법」 \(일부개정, 2026-08-28 시행/);
  assert.ok(t.indexOf('제4조의3') < t.indexOf('제4조의2'), '인용한 조가 먼저');
  assert.match(t, /← 이 조례가 인용한 조 — 옛 조는 제4조의5\(온라인 공연예술의 지원\)로 옮겨짐/);
  assert.match(t, /3번 개정됨/);
  assert.match(t, /개정 전: \(신설\)/);
  // 시행 예정 개정이 겹치면 알리고, 지금 법에 없는 인용도 적는다
  const t2 = upstreamContext({ ...entry, revision: { ...entry.revision, overlap: true }, broken: [{ where: '제9조', why: '삭제된 조' }] }, '가 조례');
  assert.match(t2, /시행 예정 개정이 겹쳐/);
  assert.match(t2, /지금 법에 없는 것: 제9조\(삭제된 조\)/);
  assert.match(t, /제5조\(지원\) — 제4조의3: 「공연법」 제4조의3에 따른/);
});
