// 대전 본청이 아닌 기관의 입법예고문 한글 파일 — 공고문 + 안 + 대비표(+ 의견서 서식)를 한 파일로, 기관마다 잰 글자 크기ㆍ자리로 (2026. 12. 25.)
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { buildNotice, hasRelatedLaws } = await import('../src/notice/index.js');
const { writeOrgNoticeHwpx, noticeLook } = await import('../src/hwpx/org-notice.js');
const { writeAmendHwpx } = await import('../src/hwpx/amend-doc.js');
const { readHwpx } = await import('../src/hwpx/package.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'org-notice-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
// 첫 문단은 머리말ㆍ꼬리말(쪽번호) 문단을 품고 있어 모양을 볼 때는 뺀다
const noFoot = (x) => x.replace(/<hp:(header|footer)\b[\s\S]*?<\/hp:\1>/g, '');
const docOf = (org) => ({ title: `${org} 시험 조례 일부개정조례안`, numberLine: `${org.replace(/\s/g, '')}조례 제        호`, amendLines: [`${org} 시험 조례 일부를 다음과 같이 개정한다.`, '제3조 중 “5명”을 “7명”으로 한다.'], addenda: ['이 조례는 공포한 날부터 시행한다.'], compareRows: [[['제3조(구성) 위원은 5명으로 한다.'], ['제3조(구성) 위원은 7명으로 한다.']]] });
const make = (org, { lawName = `${org} 시험 조례`, ...o } = {}) => {
  const doc = docOf(org), file = path.join(tmp, `${Math.random()}.hwpx`);
  const notice = buildNotice({ lawName, billTitle: doc.title, mode: 'amend', kind: '조례', org, reason: '시험을 위한 개정임.', mainPoints: ['위원 수를 늘림(안 제3조)'], author: { dept: '법무과' }, noticeDate: '2026-12-28' });
  writeOrgNoticeHwpx(file, notice, { org, doc, ...o });
  const pkg = readHwpx(file), header = pkg.get('Contents/header.xml');
  const secs = pkg.entries.filter((e) => /^Contents\/section\d+\.xml$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name)).map((e) => e.data.toString('utf8'));
  // 한글이 여는 최소 조건 — 구역 수, 문단ㆍ표 여닫기 짝, 모양 목록 개수, 쓰는 모양 번호가 모두 있음
  assert.equal(+header.match(/secCnt="(\d+)"/)[1], secs.length);
  for (const [list, tag, ref] of [['charProperties', 'charPr', 'charPrIDRef'], ['paraProperties', 'paraPr', 'paraPrIDRef'], ['borderFills', 'borderFill', 'borderFillIDRef']]) {
    const ids = new Set([...header.matchAll(new RegExp(`<hh:${tag} id="(\\d+)"`, 'g'))].map((m) => m[1]));
    assert.equal(+header.match(new RegExp(`<hh:${list} itemCnt="(\\d+)"`))[1], ids.size, list);
    for (const x of secs) for (const m of x.matchAll(new RegExp(`${ref}="(\\d+)"`, 'g'))) assert.ok(ids.has(m[1]), `${org} ${ref} ${m[1]}`);
  }
  for (const x of secs) for (const t of ['hp:p', 'hp:tbl', 'hp:tr', 'hp:tc']) assert.equal([...x.matchAll(new RegExp(`<${t}[ >]`, 'g'))].length, x.split(`</${t}>`).length - 1, `${org} ${t}`);
  const text = secs.map((x) => [...x.matchAll(/<hp:t>([^<]*)<\/hp:t>/g)].map((m) => m[1]).join('\n')).join('\n');
  // 글이 든 문단의 글자 크기ㆍ굵기ㆍ맞춤
  const look = (s) => {
    const x = noFoot(secs.join('')), at = x.indexOf(`<hp:t>${s}`); assert.ok(at > 0, `${org}: “${s}” 없음`);
    const c = x.slice(0, at).match(/.*charPrIDRef="(\d+)"/s)[1], p = x.slice(0, at).match(/.*paraPrIDRef="(\d+)"/s)[1];
    const cx = header.match(new RegExp(`<hh:charPr id="${c}"[\\s\\S]*?</hh:charPr>`))[0], px = header.match(new RegExp(`<hh:paraPr id="${p}"[\\s\\S]*?</hh:paraPr>`))[0];
    return [+cx.match(/height="(\d+)"/)[1] / 100, /<hh:bold\/>/.test(cx), px.match(/horizontal="(\w+)"/)[1]];
  };
  return { secs, text, look, notice };
};
const order = (text, marks) => { let at = -1; for (const m of marks) { const i = text.indexOf(m, at + 1); assert.ok(i > at, `차례가 어긋나거나 없음: “${m}”`); at = i; } };

test('공고문 뒤에 안ㆍ대비표를 한 파일로 싣는다', () => {
  for (const org of ['충청북도', '경기도', '세종특별자치시', '경상북도 안동시', '대전광역시 유성구']) {
    const r = make(org);
    assert.equal(r.secs.length, 3, org);
    order(r.text, [r.notice.numberLine, '1. 개정이유', '붙임  1.', `${org.replace(/\s/g, '')}조례 제        호`, '부      칙', '신ㆍ구조문대비표', '현      행']);
    assert.ok(!r.text.includes('제목 자리'));
  }
});

test('안을 따로 내는 기관(대전 서구ㆍ서울)은 공고문만', () => {
  for (const org of ['대전광역시 서구', '서울특별시']) { const r = make(org); assert.equal(r.secs.length, 1, org); assert.ok(!r.text.includes('부      칙')); }
});

test('기관마다 잰 자리와 크기 — 수원은 기관장 다음에 제목, 충북은 상자', () => {
  const s = make('경기도 수원시');
  order(s.text, ['수원시 공고 제2026-', '2026년 12월 28일', '수 원 시 장', '일부개정조례안 입법예고', '1. 개정이유', '입법예고 사항에 대한 의견서', '일부를 다음과 같이 개정한다']);
  assert.deepEqual(s.look('수원시 공고'), [14, true, 'JUSTIFY']);
  assert.deepEqual(s.look('수 원 시 장'), [20, true, 'RIGHT']);
  assert.deepEqual(s.look('1. 개정이유'), [15, true, 'JUSTIFY']);
  assert.equal(s.look('      2. 신ㆍ구조문대비표')[1], false); // 붙임 목록은 항목 이름이 아니다
  const c = make('충청북도');
  assert.match(c.secs[0], /<hp:tbl\b/);
  assert.deepEqual(c.look('입법예고문'), [18, true, 'CENTER']);
  assert.deepEqual(c.look('충 청 북 도 지 사'), [15, true, 'RIGHT']);
});

test('공고번호 머리 — 공고본으로 확인한 경기도ㆍ대전 서구', () => {
  assert.match(make('경기도').notice.numberLine, /^경기도 입법예고 제2026-/);
  assert.match(make('대전광역시 서구').notice.numberLine, /^대전광역시 서구 공고 제2026-/);
});

test('의견서 서식은 시ㆍ군과 세종에만, 붙임 목록에도 적는다', () => {
  for (const [org, has] of [['경상북도 안동시', true], ['충청남도 홍성군', true], ['세종특별자치시', true], ['충청북도', false], ['대전광역시 유성구', false]]) {
    const r = make(org);
    assert.equal(r.text.includes('입법예고 사항에 대한 의견서'), has, org);
    assert.equal(r.notice.lines.some((l) => /의견서 서식 1부/.test(l)), has, org);
  }
  // 의회 소관은 집행부 모양ㆍ서식을 따르지 않는다
  assert.ok(!make('경기도 수원시', { lawName: '수원시의회 시험 조례' }).text.includes('입법예고 사항에 대한 의견서'));
  assert.equal(noticeLook('경기도 수원시', { council: true }).titleLast, undefined);
  // 중구 공고문은 줄 글에 의견서가 이미 있다 — 두 번 싣지 않는다
  assert.equal(make('대전광역시 중구').text.split(/의견서\n/).length, 2);
});

test('관계법령 발췌는 싣는 기관만, 안ㆍ대비표 뒤 의견서 앞', () => {
  assert.deepEqual(['경기도 수원시', '충청북도 옥천군', '충청북도', '대전광역시 서구'].map((o) => hasRelatedLaws(o, {})), [true, true, false, false]);
  assert.equal(hasRelatedLaws('경기도 수원시', { council: {} }), false);
  const related = [{ name: '지방자치법', articles: [{ label: '제28조', lines: ['제28조(조례) ① 조례를 제정할 수 있다.'] }] }];
  order(make('충청북도 옥천군', { related }).text, ['신ㆍ구조문대비표', '관계법령', '□ 지방자치법', '입법예고 사항에 대한 의견서']);
  assert.ok(make('경기도 수원시').notice.lines.some((l) => l.includes('이 조례 개정안은 수원시 누리집')));
});

test('AI 초안 표시와 표에 없는 기관ㆍ모르는 기관', () => {
  assert.ok(make('충청북도', { aiNote: 'AI가 쓴 초안' }).text.includes('AI가 쓴 초안'));
  assert.equal(noticeLook('없는 기관').line, 180);
});

test('대비표 제목과 머리행은 줄 간격 160%, 데이터 칸은 180%', () => {
  const file = path.join(tmp, 'bill.hwpx');
  writeAmendHwpx(file, docOf('충청북도'));
  const pkg = readHwpx(file), x = noFoot(pkg.get('Contents/section1.xml')), h = pkg.get('Contents/header.xml');
  const line = (s) => { const p = x.slice(0, x.indexOf(s)).match(/.*paraPrIDRef="(\d+)"/s)[1]; return [...h.match(new RegExp(`<hh:paraPr id="${p}"[\\s\\S]*?</hh:paraPr>`))[0].matchAll(/lineSpacing type="PERCENT" value="(\d+)"/g)].at(-1)[1]; };
  assert.deepEqual(['신ㆍ구조문대비표', '현      행', '제3조(구성)'].map(line), ['160', '160', '180']);
});
