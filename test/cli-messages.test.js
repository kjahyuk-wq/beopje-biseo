// 명령줄·진행 로그·안내 문구 — 조사(을/를), 저장된 AI 답일 때의 기다림 안내, 괄호 한 번, 덮어쓰기 알림 (AI에 보내는 글과 무관)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eulReulOr } from '../src/ordinance/josa.js';
import { isReplay, aiWaitNote, aiStartLine, aiSourceTag, modelLabel, aiModeLine, aiLabel } from '../src/llm/replay.js';
import { authorMissingNote, runReview } from '../src/pipeline/review.js';
import { renderAmendReport } from '../src/report/amend-html.js';
import { renderEnactReport } from '../src/report/enact-html.js';
import { draftLogLine, existingFiles, overwriteNote } from '../src/amend-cli.js';

test('조사: 을(를) 대신 받침에 맞게 — 「」·“”는 안 마지막 글자로, 판단 못 하면 을(를)', () => {
  assert.equal(eulReulOr('재한외국인 처우 기본법'), '을');
  assert.equal(eulReulOr('「공연법」'), '을');
  assert.equal(eulReulOr('대전광역시 경계선지능인 평생교육 지원 조례'), '를');
  assert.equal(eulReulOr('제5조'), '를');
  assert.equal(eulReulOr('제12조제3항'), '을');
  assert.equal(eulReulOr('“인재개발원”'), '을');
  assert.equal(eulReulOr('???'), '을(를)');
});

test('진행 로그: 저장된 AI 답이면 “1~3분” 대신 저장된 답을 읽는 중', () => {
  assert.equal(isReplay({ name: 'replay' }), true);
  assert.equal(aiWaitNote({ name: 'replay' }), '저장된 AI 답을 읽는 중');
  assert.equal(aiWaitNote({ name: 'anthropic' }), 'AI가 쓰는 중 — 보통 1~3분');
});

test('eulReulOr: 끝 괄호 묶음은 떼고 앞말로 판단 (제3조(목적)를)', () => {
  assert.equal(eulReulOr('제3조(목적)'), '를');
  assert.equal(eulReulOr('제11조(건축허가)'), '를');
  assert.equal(eulReulOr('제12조제3항(위원회)'), '을');
  assert.equal(eulReulOr('「공연법」'), '을');
  assert.equal(eulReulOr('“인재개발원”'), '을');
});

test('eulReulOr: 값이 없으면(null·undefined·빈 글자) 을(를)', () => {
  assert.equal(eulReulOr(null), '을(를)');
  assert.equal(eulReulOr(undefined), '을(를)');
  assert.equal(eulReulOr(''), '을(를)');
});

test('진행 로그: 저장된 답 모드의 시작 줄은 출처를 미리 말하지 않음 (이 PC의 지난 결과가 먼저 쓰일 수 있어서)', () => {
  const r = aiStartLine('수정 지시 작성', { name: 'replay', model: '저장된 AI 답 (m, 2026-10-01)' });
  assert.equal(r, '수정 지시 작성: AI 답 읽는 중…');
  assert.doesNotMatch(r, /저장된|지난 결과/);
  assert.equal(aiStartLine('초안 작성', { name: 'anthropic', model: 'claude-x' }), '초안 작성: anthropic · claude-x… (AI가 쓰는 중 — 보통 1~3분)');
});

test('진행 로그: 수정 지시 줄의 괄호는 끝에 한 번만', () => {
  const edits = [{}, {}];
  assert.equal(draftLogLine({ edits, rejected: [], attempts: 1 }, { name: 'anthropic' }), '  수정 지시 2건');
  const a = draftLogLine({ edits, rejected: [], attempts: 2, cached: true }, { name: 'replay' });
  assert.equal(a, '  수정 지시 2건 · 첫 답이 코드 검증에 걸려 AI가 고쳐 쓴 답을 읽음 (정상 과정 · 지난 결과 재사용)');
  assert.doesNotMatch(a, /저장된/); // 출처는 하나만 — 지난 결과에서 읽었으면 “저장된 답”이라 하지 않는다
  const first = draftLogLine({ edits, rejected: [], attempts: 2 }, { name: 'replay' });
  assert.equal(first, '  수정 지시 2건 · 첫 답이 코드 검증에 걸려 AI가 고쳐 쓴 답을 읽음 (정상 과정 · 저장된 AI 답)');
  assert.doesNotMatch(first, /지난 결과/);
  assert.doesNotMatch(a, /\)\s*\(/);
  const b = draftLogLine({ edits, rejected: [{}], attempts: 2 }, { name: 'anthropic' });
  assert.match(b, /받음 \(거부 1\)$/);
  assert.doesNotMatch(b, /정상 과정/);
});

test('amend: 같은 이름의 지난 결과가 있으면 덮어쓴다고 알림 (파일 이름은 그대로)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'amend-over-'));
  const old = path.join(dir, '가_일부개정조례안.hwpx');
  fs.writeFileSync(old, 'x');
  const found = existingFiles([old, path.join(dir, '가_일부개정조례안.html')]);
  assert.deepEqual(found, [old]);
  assert.match(overwriteNote(found), /덮어썼습니다: 가_일부개정조례안\.hwpx/);
  assert.equal(overwriteNote([]), null);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('AI 답 출처는 하나만: 이 PC의 지난 결과가 먼저, 아니면 저장된 AI 답, 새로 썼으면 없음', () => {
  assert.equal(aiSourceTag({ cached: true }, { name: 'replay' }), '지난 결과 재사용');
  assert.equal(aiSourceTag({ cached: false }, { name: 'replay' }), '저장된 AI 답');
  assert.equal(aiSourceTag({ cached: true }, { name: 'anthropic' }), '지난 결과 재사용');
  assert.equal(aiSourceTag({}, { name: 'anthropic' }), null);
});

test('담당자 정보가 없을 때: 명령줄(author.json 없음)은 author.example.json 복사 안내, 화면은 설정', () => {
  assert.match(authorMissingNote({ missing: 'file' }), /author\.example\.json을 author\.json으로 복사/);
  assert.doesNotMatch(authorMissingNote({ missing: 'file' }), /설정에서/);
  assert.match(authorMissingNote({ missing: 'screen' }), /\(설정에서 입력\)$/);
  assert.equal(authorMissingNote({ name: '홍길동' }), null);
});

test('보고서 모델 이름: 지난 결과를 다시 썼으면 “· 저장된 답”을 떼어 출처를 하나만', () => {
  assert.equal(modelLabel({ model: 'claude-x · 저장된 답', cached: true }), 'claude-x');
  assert.equal(modelLabel({ model: 'claude-x · 저장된 답' }), 'claude-x · 저장된 답');
  assert.equal(modelLabel({ model: 'claude-x', cached: true }), 'claude-x');
});

test('담당자 안내: 화면(서버) 작업은 author.json이 없어도 “설정에서 입력” — 기관·담당자를 안 고른 화면은 헤더를 보내지 않아 file이 됨', () => {
  assert.match(authorMissingNote({ missing: 'file' }, { screen: true }), /\(설정에서 입력\)$/);
  assert.doesNotMatch(authorMissingNote({ missing: 'file' }, { screen: true }), /author\.json/);
  assert.match(authorMissingNote({ missing: 'screen' }, { screen: true }), /\(설정에서 입력\)$/);
  assert.match(authorMissingNote({ missing: 'file' }, { screen: false }), /author\.example\.json/);
});

test('runReview 작업 로그: screen이면 설정 안내, 명령줄(기본)이면 author.json 안내', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'review-author-'));
  try {
    const run = async (screen) => {
      const logs = [];
      await runReview({ target: dir, impact: null, opinionDir: path.join(dir, 'op'), useLlm: false, author: { name: '○○○', missing: 'file' }, ...(screen === undefined ? {} : { screen }), log: (m) => logs.push(m) });
      return logs.filter((m) => m.startsWith('※ 담당자'));
    };
    const scr = await run(true);
    assert.equal(scr.length, 1);
    assert.match(scr[0], /\(설정에서 입력\)$/);
    const cli = await run(undefined);
    assert.equal(cli.length, 1);
    assert.match(cli[0], /author\.example\.json을 author\.json으로 복사/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('AI 모드 줄: 저장된 답이면 “저장된 AI 답 모드”(출처 줄과 구분), 실제 AI는 이름 · 모델', () => {
  assert.equal(aiModeLine({ name: 'replay', model: '저장된 AI 답 (claude-x, 2026-10-07)' }), 'AI: 저장된 AI 답 모드 (claude-x, 2026. 10. 7.)'); // 사람이 읽는 날짜 꼴
  assert.doesNotMatch(aiModeLine({ name: 'replay', model: '저장된 AI 답 (claude-x, 2026-10-07)' }), /replay/);
  assert.equal(aiModeLine({ name: 'anthropic', model: 'claude-x' }), 'AI: anthropic · claude-x');
});

test('개정 보고서: 저장된 AI 답을 다시 써도 “저장된 AI 답 (모델)” — 키 없는 PC임이 남게(31차), “지난 결과 재사용”은 보고서에 없음(39차), 영어 “replay” 없이', () => {
  const base = { st: { name: '가 조례', org: '대전광역시', effective: '2026-01-01', link: '#' }, amendLines: [], compareRows: [], check: { summary: { ops: 0, errors: 0 }, issues: [] }, title: '가 조례 일부개정조례안', files: { hwpx: 'a.hwpx' } };
  const draft = (cached) => ({ provider: 'replay', model: 'claude-x · 저장된 답', cached, edits: [], rejected: [], summary: '요약', addenda: [] });
  const again = renderAmendReport({ ...base, draft: draft(true) });
  assert.match(again, /수정 지시: 저장된 AI 답 \(claude-x\)</);
  assert.doesNotMatch(again, /지난 결과 재사용/);
  assert.doesNotMatch(again, /replay/);
  assert.doesNotMatch(again, /· 저장된 답/);
  const first = renderAmendReport({ ...base, draft: draft(false) });
  assert.match(first, /수정 지시: 저장된 AI 답 \(claude-x\)</);
  assert.doesNotMatch(first, /replay/);
  assert.match(first, /시행 2026\. 1\. 1\.\)/); // 날짜는 사람이 읽는 꼴
  // --edits로 만든 보고서: “manual 수정 지시”가 아니라 지시 파일 이름
  const manual = renderAmendReport({ ...base, draft: { ...draft(false), provider: 'manual', model: '지시 파일(edits.json)', cached: false } });
  assert.match(manual, /수정 지시: 지시 파일\(edits\.json\)</);
  assert.doesNotMatch(manual, /manual/);
  assert.doesNotMatch(first, /지난 결과 재사용/);
});

test('제정 보고서: AI가 남긴 메모(draft.notes)는 “AI가 남긴 확인 사항” — 점검 숫자 “확인할 것”과 이름이 겹치지 않음', () => {
  const html = renderEnactReport({ name: '가', purpose: '목적', refs: { home: '대전광역시', laws: [], similar: [] }, draft: { title: '가 조례', articles: [], addenda: [], notes: '메모 내용', provider: 'replay', model: 'm', reason: '', mainPoints: [] }, check: { summary: { articles: 0, errors: 0, warnings: 2 }, issues: [], parsed: [] }, lines: [], matrix: [], files: { hwpx: 'a.hwpx' } });
  assert.match(html, /<b>AI가 남긴 확인 사항<\/b><p>메모 내용/);
  assert.match(html, /<b style="color:var\(--mid\)">2<\/b> 확인할 것/);
  assert.doesNotMatch(html, /<b>확인할 것<\/b>/);
});

test('명령줄 제정: AI 메모 제목은 [AI가 남긴 확인 사항] ([확인 필요] 아님)', () => {
  const src = fs.readFileSync(new URL('../src/enact-cli.js', import.meta.url), 'utf8');
  assert.match(src, /\[AI가 남긴 확인 사항\] \$\{draft\.notes\}/);
  assert.doesNotMatch(src, /\[확인 필요\]/);
});

test('보고서 “무엇으로 썼나”(aiLabel): 세 보고서가 같은 꼴 — 저장된 AI 답 (모델), 지난 결과를 다시 써도 같음(39차)', () => {
  assert.equal(aiLabel({ provider: 'replay', model: 'claude-x · 저장된 답' }), '저장된 AI 답 (claude-x)');
  assert.equal(aiLabel({ provider: 'replay', model: 'claude-x · 저장된 답', cached: true }), '저장된 AI 답 (claude-x)');
  assert.equal(aiLabel({ provider: 'anthropic', model: 'claude-x' }), 'anthropic claude-x');
  assert.equal(aiLabel({ provider: 'anthropic', model: 'claude-x', cached: true }), 'anthropic claude-x');
  assert.equal(aiLabel({ provider: 'manual', model: '지시 파일(edits.json)' }), '지시 파일(edits.json)');
  assert.equal(aiLabel(null), '');
});
