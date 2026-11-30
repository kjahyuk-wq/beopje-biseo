// 입법예고문 한글 파일 — 공고번호 줄이 제목 앞에 들어가는지 (틀의 첫 문단 “법률 제 호” 입력란 자리에 들어간다 — 10. 24. 확인)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildNotice } from '../src/notice/index.js';
import { writeNoticeHwpx } from '../src/hwpx/amend-doc.js';
import { readHwpx } from '../src/hwpx/package.js';

// 맨 바깥 문단 단위로 글자를 모은다 — 첫 문단(쪽 설정)은 머리글·바닥글 문단을 품고 있어 안쪽 <hp:p>만 잡으면 “-  -”(쪽번호)만 보인다
const topParas = (xml) => { const out = []; let depth = 0, start = 0; for (const m of xml.matchAll(/<hp:p\b[^>]*>|<\/hp:p>/g)) { if (m[0] !== '</hp:p>') { if (depth === 0) start = m.index; depth++; } else if (--depth === 0) out.push(xml.slice(start, m.index + 7)); } return out; };
const textsOf = (pkg) => [...pkg.entries].filter((e) => /^Contents\/section\d+\.xml$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name))
  .flatMap((e) => topParas(String(e.data)).map((p) => [...p.matchAll(/<hp:t[^>]*>([^<]*)<\/hp:t>/g)].map((t) => t[1]).join('').replace(/^-\s*-\s*/g, '').trim()).filter(Boolean));

test('입법예고문 한글: 첫 줄에 “대전광역시 입법예고 제2026-     호”, 그다음 제목 — 미리보기(lines)와 같은 순서', () => {
  const n = buildNotice({ lawName: '대전광역시 시험 조례', billTitle: '대전광역시 시험 조례 일부개정조례안', mode: 'amend', kind: '조례', org: '대전광역시', reason: '시험을 위한 개정', mainPoints: ['제3조를 고침'], author: {}, noticeDate: null });
  assert.match(n.numberLine, /^대전광역시 입법예고 제\d{4}-\s+호$/);
  assert.equal(n.lines[0], n.numberLine);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notice-'));
  const out = path.join(dir, 'n.hwpx');
  writeNoticeHwpx(out, { title: n.title, numberLine: n.numberLine, blocks: n.blocks, lines: n.lines });
  const texts = textsOf(readHwpx(out));
  const iNum = texts.findIndex((t) => t.includes(n.numberLine)), iTitle = texts.findIndex((t) => t === n.title);
  assert.ok(iNum >= 0, `공고번호 줄이 없음: ${texts.slice(0, 4).join(' | ')}`);
  assert.ok(iTitle > iNum, '공고번호 줄이 제목보다 앞이어야 한다');
  // 본문 첫 문장(공고합니다)이 제목 뒤에
  assert.ok(texts.findIndex((t) => /공고합니다\.$/.test(t)) > iTitle);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('입법예고문 한글: 자치구(유성구)는 “유성구 공고 제…호”', () => {
  const n = buildNotice({ lawName: '대전광역시 유성구 시험 조례', billTitle: '대전광역시 유성구 시험 조례안', mode: 'enact', kind: '조례', org: '대전광역시 유성구', reason: '시험', mainPoints: [], author: {}, noticeDate: null });
  assert.match(n.numberLine, /^유성구 공고 제\d{4}-\s+호$/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notice-'));
  const out = path.join(dir, 'n.hwpx');
  writeNoticeHwpx(out, { title: n.title, numberLine: n.numberLine, blocks: n.blocks, lines: n.lines });
  assert.ok(textsOf(readHwpx(out)).some((t) => t.includes(n.numberLine)));
  fs.rmSync(dir, { recursive: true, force: true });
});
