// 제정안ㆍ전부개정안 별표ㆍ별지 쪽(src/enact/annex-pages.js), 일부개정 별표ㆍ별지 쪽 서식(쪽 나눔, 비고는 표 아래) — 2026. 12. 14.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { citedAnnexes, enactAnnexPages } from '../src/enact/annex-pages.js';
import { writeEnactHwpx } from '../src/hwpx/amend-doc.js';
import { readZipEntries } from '../src/extract/zip.js';

const LINES = [
  '제2조(사용신청) 청년공간을 사용하려는 사람은 별지 제1호서식의 사용신청서를 시장에게 내야 한다.',
  '제3조(사용료) ① 사용료는 별표 1과 같다.',
  '  ② 사용료의 감면 기준은 별표 2와 같다.',
  '제4조(준용) 그 밖의 사항은 「공유재산 및 물품 관리법 시행령」 별표 1에 따른다.',
  '제5조(결과보고) 사용자는 같은 법 시행령 별표 3에 따라 별지 제2호서식의 결과보고서를 내야 한다.',
];
const ANN = '구 분 | 사용료\n대강당 | 250,000원\n비고\n1. 4시간 미만은 4시간으로 본다.';

test('인용한 별표ㆍ별지를 처음 인용한 조와 함께 — 다른 법령의 별표는 뺀다', () => {
  const c = citedAnnexes(LINES);
  assert.deepEqual([...c.annex], [['별표 1', '제3조'], ['별표 2', '제3조']]);
  assert.deepEqual([...c.form], [['별지 제1호서식', '제2조'], ['별지 제2호서식', '제5조']]);
});

test('받은 내용은 싣고, 받지 않은 것은 빈 쪽 + 알림, 제목에 (제N조 관련)', () => {
  const r = enactAnnexPages(LINES, { annexes: [{ label: '별표1', title: '사용료', text: ANN }], forms: [{ label: '별지 제1호 서식', title: '사용신청서', text: '성명 | |\n위와 같이 신청합니다.' }], lawName: '대전광역시 청년공간 운영 조례' });
  assert.deepEqual(r.pages.map((p) => `${p.label}|${p.title}`), ['별표 1|사용료(제3조 관련)', '별표 2|(제목)(제3조 관련)', '별지 제1호서식|사용신청서', '별지 제2호서식|(서식 제목)']);
  assert.deepEqual(r.empty, ['별표 2', '별지 제2호서식']);
  assert.ok(r.notes.some((n) => /별표 2, 별지 제2호서식: 내용을 받지 않아/.test(n)));
  assert.equal(r.pages[0].enact, true);
  // 인용하지 않은 별표를 받으면 싣고 알린다
  const r2 = enactAnnexPages(['제1조(목적) 이 조례는 …'], { annexes: [{ label: '별표', title: '기준표(제1조 관련)', text: 'a | b' }] });
  assert.equal(r2.pages[0].title, '기준표(제1조 관련)');
  assert.ok(r2.notes.some((n) => /인용하지 않았습니다/.test(n)));
});

test('제정안 한글 파일: 별표ㆍ별지는 새 쪽에서, <신설> 표시 없이, 비고는 표 아래 문단', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'enact-annex-'));
  try {
    const { pages } = enactAnnexPages(LINES, { annexes: [{ label: '별표 1', title: '사용료', text: ANN }], lawName: '대전광역시 청년공간 운영 조례' });
    const f = path.join(dir, 'a.hwpx');
    writeEnactHwpx(f, { title: '대전광역시 청년공간 운영 조례안', numberLine: '대전광역시조례 제        호', lines: LINES, addenda: ['이 조례는 공포한 날부터 시행한다.'], annexPages: pages });
    const sec = readZipEntries(fs.readFileSync(f)).get('Contents/section0.xml')().toString('utf8');
    const text = sec.replace(/<[^>]+>/g, ' ');
    assert.match(text, /\[별표 1\]/);
    assert.match(text, /대전광역시 청년공간 운영 조례 \[별지 제1호서식\]/);
    assert.doesNotMatch(text, /신설/);
    // 별표 머리 줄 문단은 쪽 나눔
    const head = sec.match(/<hp:p [^>]*>(?:(?!<\/hp:p>)[\s\S])*?\[별표 1\]/)[0];
    assert.match(head.slice(0, head.indexOf('>') + 1), /pageBreak="1"/);
    // 비고 줄은 표 밖
    const tbl = sec.slice(sec.indexOf('사용료(제3조 관련)'));
    const tEnd = tbl.indexOf('</hp:tbl>');
    assert.ok(tbl.indexOf('4시간 미만') > tEnd);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('별지 서식: 표와 뒤 문단을 테두리 하나(한 표) 안에, 날짜ㆍ서명 줄은 오른쪽', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'enact-form-'));
  try {
    const { pages } = enactAnnexPages(['제2조(신청) 별지 제1호서식의 신청서를 낸다.'], { forms: [{ label: '별지 제1호서식', title: '신청서', text: '성명 | | 생년월일 |\n주소 |\n위와 같이 신청합니다.\n년 월 일\n신청인 (서명 또는 인)\n대전광역시장 귀하' }], lawName: '가 조례' });
    const f = path.join(dir, 'f.hwpx');
    writeEnactHwpx(f, { title: '가 조례안', numberLine: 'x', lines: ['제2조(신청) 별지 제1호서식의 신청서를 낸다.'], addenda: ['이 조례는 공포한 날부터 시행한다.'], annexPages: pages });
    const e = readZipEntries(fs.readFileSync(f));
    const sec = e.get('Contents/section0.xml')().toString('utf8');
    const header = e.get('Contents/header.xml')().toString('utf8');
    const form = sec.slice(sec.indexOf('[별지 제1호서식]'));
    const tbl = form.slice(form.indexOf('<hp:tbl'), form.indexOf('</hp:tbl>'));
    assert.equal((form.match(/<hp:tbl\b/g) ?? []).length, 1);
    for (const w of ['위와 같이 신청합니다.', '년 월 일', '대전광역시장 귀하']) assert.ok(tbl.includes(w), w);
    const paraOf = (w) => tbl.split('<hp:p ').find((x) => x.includes(w)).match(/paraPrIDRef="(\d+)"/)[1];
    const alignOf = (id) => header.match(new RegExp(`<hh:paraPr id="${id}"[\\s\\S]*?<hh:align horizontal="(\\w+)"`))[1];
    assert.equal(alignOf(paraOf('년 월 일')), 'RIGHT');
    assert.equal(alignOf(paraOf('신청인 (서명 또는 인)')), 'RIGHT');
    assert.equal(alignOf(paraOf('대전광역시장 귀하')), 'LEFT');
    // 머리 줄은 9pt 작은 글자(한 줄에)
    const headRun = form.slice(0, 0) || sec.slice(sec.lastIndexOf('<hp:run', sec.indexOf('[별지 제1호서식]')), sec.indexOf('[별지 제1호서식]')).match(/charPrIDRef="(\d+)"/)[1];
    assert.match(header.match(new RegExp(`<hh:charPr id="${headRun}"[^>]*>`))[0], /height="900"/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
