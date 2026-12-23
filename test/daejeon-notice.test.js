// 대전광역시 본청 입법예고문 — 본청 서식(공고문 상자 → 의안 → 안·대비표 → 관계법령)으로 한 파일, 다른 기관은 공통 틀 그대로
// 법제처는 저장본만 (api.js를 불러오기 전에 정한다)
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { ROOT } = await import('../src/config.js');
const { resolveHome } = await import('../src/home.js');
const { buildNotice, daejeonSheet, isDaejeonHq, isDaejeonJunggu } = await import('../src/notice/index.js');
const { relatedLaws, relatedNamesOnly, pickLines, RELATED_MAX } = await import('../src/notice/related.js');
const { writeDaejeonNoticeHwpx } = await import('../src/hwpx/daejeon-notice.js');
const { writeNoticeHwpx } = await import('../src/hwpx/amend-doc.js');
const { readHwpx } = await import('../src/hwpx/package.js');
const { bulkDoc, billDoc } = await import('../src/checkup/bulk.js');
const { runAmend } = await import('../src/amend-cli.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dj-notice-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const BASE = { lawName: '대전광역시 시험 조례', billTitle: '대전광역시 시험 조례 일부개정조례안', mode: 'amend', kind: '조례', reason: '「지방자치법」 개정에 따라 위임된 사항을 반영하려는 것임.', mainPoints: ['위원회 구성을 정함(안 제3조)', '수수료 감면 대상을 넓힘(안 제5조)'], author: { dept: '교육운영과', phone: '042-000-0000' }, noticeDate: '2026-10-06' };
const DOC = { title: BASE.billTitle, numberLine: '대전광역시조례 제        호', amendLines: ['대전광역시 시험 조례 일부를 다음과 같이 개정한다.', '제3조 중 “5명”을 “7명”으로 한다.'], addenda: ['이 조례는 공포한 날부터 시행한다.'], compareRows: [[['제3조(위원회) 위원회는 5명으로 구성한다.'], ['제3조(위원회) 위원회는 7명으로 구성한다.']]], annexPages: [] };
const LAW = { name: '지방자치법', articles: [{ label: '제28조', title: '조례', text: '제28조(조례)\n① 지방자치단체는 법령의 범위에서 그 사무에 관하여 조례를 제정할 수 있다.\n② 법령에서 조례로 정하도록 위임한 사항은 그 법령의 하위 법령에서 직접 규정할 수 없다.' }, { label: '제34조', title: '과태료', text: '제34조(조례 위반에 대한 과태료) 지방자치단체는 조례를 위반한 행위에 대하여 조례로써 1천만원 이하의 과태료를 정할 수 있다.' }] };

// 구역 XML과 맨 바깥 문단 글(표 안 글 포함, 차례대로)
const sectionsOf = (file) => { const pkg = readHwpx(file); return { pkg, secs: pkg.entries.filter((e) => /^Contents\/section\d+\.xml$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name)).map((e) => e.data.toString('utf8')) }; };
const plain = (xml) => [...xml.matchAll(/<hp:t>([^<]*)<\/hp:t>/g)].map((m) => m[1]).join(''); // 굵게·밑줄로 조각이 나뉘어도 이어서 본다
const order = (text, marks) => { let at = -1; for (const m of marks) { const i = text.indexOf(m, at + 1); assert.ok(i > at, `차례가 어긋나거나 없음: “${m}”`); at = i; } };
/** 한글이 손상된 파일로 보지 않는 최소 조건 — mimetype이 맨 앞·무압축, 구역 수(secCnt)·구역 파일·목록이 서로 같음, 문단 여닫기 짝 */
function assertPackage(file, sections) {
  const buf = fs.readFileSync(file);
  assert.equal(buf.toString('latin1', 30, 38), 'mimetype');
  assert.equal(buf.readUInt16LE(8), 0, 'mimetype은 압축하지 않는다');
  const { pkg, secs } = sectionsOf(file);
  assert.equal(secs.length, sections);
  assert.equal(+pkg.get('Contents/header.xml').match(/secCnt="(\d+)"/)[1], sections);
  const hpf = pkg.get('Contents/content.hpf');
  assert.equal([...hpf.matchAll(/<opf:item id="section\d+"/g)].length, sections);
  assert.equal([...hpf.matchAll(/<opf:itemref idref="section\d+"/g)].length, sections);
  for (const x of secs) {
    assert.equal([...x.matchAll(/<hp:p\b/g)].length, [...x.matchAll(/<\/hp:p>/g)].length);
    assert.equal([...x.matchAll(/<hp:tbl\b/g)].length, [...x.matchAll(/<\/hp:tbl>/g)].length);
    assert.match(x, /<\/hs:sec>\s*$/);
  }
  // 글자·문단 모양 목록의 개수(itemCnt)가 실제와 같다 — 어긋나면 한글이 열지 못한다
  const header = pkg.get('Contents/header.xml');
  for (const [list, tag] of [['charProperties', 'charPr'], ['paraProperties', 'paraPr'], ['borderFills', 'borderFill']]) {
    assert.equal(+header.match(new RegExp(`<hh:${list} itemCnt="(\\d+)"`))[1], [...header.matchAll(new RegExp(`<hh:${tag} id="`, 'g'))].length, list);
  }
  return { pkg, secs, header };
}

test('대전광역시 본청만 본청 서식 — 자치구·다른 시·도·의회 소관은 공통 틀', () => {
  assert.equal(isDaejeonHq(resolveHome('대전광역시')), true);
  for (const org of ['대전광역시 유성구', '충청북도', '세종특별자치시', '경기도 수원시']) assert.equal(isDaejeonHq(resolveHome(org)), false, org);
  assert.equal(buildNotice(BASE).format, 'daejeon');
  assert.equal(buildNotice({ ...BASE, org: '대전시' }).format, 'daejeon'); // 약칭도 본청
  assert.equal(buildNotice({ ...BASE, lawName: '대전광역시 유성구 시험 조례', org: '대전광역시 유성구' }).format, undefined);
  assert.equal(buildNotice({ ...BASE, lawName: '충청북도 시험 조례', org: '충청북도' }).format, undefined);
  // 의회 소관은 의장 명의 예고라 본청(시장) 서식이 아니다
  const council = buildNotice({ ...BASE, lawName: '대전광역시의회 시험 조례' });
  assert.equal(council.format, undefined);
  assert.ok(council.lines.some((l) => l === '대 전 광 역 시 의 회 의 장'));
});

test('다른 기관 예고문은 글자 하나 바뀌지 않는다 — 유성구 공통 틀 전문', () => {
  const n = buildNotice({ lawName: '대전광역시 유성구 시험 조례', billTitle: '대전광역시 유성구 시험 조례 일부개정조례안', org: '대전광역시 유성구', reason: '시험을 위한 개정', mainPoints: ['제3조를 고침'], author: { dept: '기획과', phone: '042-000-0000' }, noticeDate: '2026-10-06' });
  assert.deepEqual(n.lines, [
    '유성구 공고 제2026-     호', '대전광역시 유성구 시험 조례 일부개정조례안 입법예고',
    '  대전광역시 유성구 시험 조례를 개정함에 있어 그 내용과 취지를 주민에게 미리 알려 이에 대한 의견을 듣고자 「행정절차법」 제41조에 따라 다음과 같이 공고합니다.',
    '', '2026년 10월 6일', '', '유 성 구 청 장', '',
    '1. 개정이유', '시험을 위한 개정', '',
    '2. 주요내용', '가. 제3조를 고침', '',
    '3. 의견제출',
    '가. 이 조례 개정안에 대하여 의견이 있는 기관·단체 또는 개인은 2026년 10월 26일까지 다음 사항을 적은 의견서를 유성구청장(참조: 기획과장)에게 제출하여 주시기 바랍니다.',
    '  1) 예고사항에 대한 항목별 의견(찬성 또는 반대 의견과 그 이유)',
    '  2) 의견제출자의 성명(단체인 경우 단체명과 대표자 성명), 주소, 전화번호',
    '나. 의견 제출할 곳: (대전광역시 유성구 주소) 기획과',
    '   (전화 042-000-0000, 팩스 000-000-0000, 전자우편 ○○○@○○.go.kr)',
    '다. 제출 방법: 서면, 팩스, 전자우편, 직접 방문 등', '',
    '4. 그 밖의 사항',
    '조례 개정안 전문은 붙임과 같으며, 자세한 사항은 기획과(전화 042-000-0000)로 문의하여 주시기 바랍니다.',
    '이 조례 개정안은 대전광역시 유성구 누리집(홈페이지)에도 게재하였으니 참고하시기 바랍니다.', '',
    '붙임  1. 대전광역시 유성구 시험 조례 일부개정조례안 1부.', '      2. 신ㆍ구조문대비표 1부.  끝.',
  ]);
  // 블록에 본청 서식용 표시(dj·segs)가 섞이지 않는다 — 한글 파일도 예전 틀(한 구역) 그대로
  assert.ok(n.blocks.every((b) => !('dj' in b) && !('segs' in b)));
  const file = path.join(tmp, 'yuseong.hwpx');
  writeNoticeHwpx(file, n);
  const { secs } = assertPackage(file, 1);
  assert.doesNotMatch(plain(secs[0]), /입 법 예 고|관계법령|제안이유/);
});

test('대전 본청 공고문: 항목 차례와 문구 — 자치법규명 → 이유 → 주요내용 → 의견제출(가~라) → 공청회 → 기 타, 붙임 줄 없음', () => {
  const n = buildNotice(BASE);
  assert.equal(n.numberLine, '대전광역시 입법예고 제2026-     호');
  assert.equal(n.title, '대전광역시 시험 조례 일부개정조례안 입법예고');
  const text = n.lines.join('\n');
  order(text, ['대전광역시 입법예고 제2026-', '일부개정조례안 입법예고', '대전광역시 시험 조례를 개정함에 있어', '「대전광역시 자치법규안 입법예고에 관한 조례」 제3조에 따라 다음과 같이 공고합니다.', '2026년 10월 6일', '대 전 광 역 시 장',
    '1. 자치법규명 : 대전광역시 시험 조례', '2. 개정하고자 하는 이유 : 「지방자치법」 개정에 따라', '3. 주요내용', '가. 위원회 구성을 정함(안 제3조)', '나. 수수료 감면 대상을 넓힘(안 제5조)',
    '4. 의견제출', '가. 이 조례 개정안에 대하여 의견이 있는 단체나 개인은 2026년 10월 26일까지 다음 사항을 기재한 의견서를 대전광역시장(참조 : 교육운영과장)에게', '나. 의견제출 사항', '1) 입법예고 사항에 대한 항목별 의견(찬성 및 반대의견과 그 사유)', '2) 의견제출자의 성명(단체인 경우 단체명과 대표자명)․주소․전화번호',
    '다. 의견 제출할 곳 : 우 ③⑤②④② / 대전광역시 서구 둔산로 100(둔산동)', '대전광역시 교육운영과(전화 042-000-0000, FAX 000-000-0000, E-Mail ○○○@○○.go.kr)', '라. 의견제출 방법', '서면, 전화, FAX, 대전광역시 홈페이지(www.daejeon.go.kr), 직접방문 등',
    '5. 공청회 개최계획 : 해당 없음', '6. 기 타', '그 밖의 자세한 사항은 대전광역시 교육운영과(전화 042-000-0000)로 문의하시기 바랍니다.']);
  assert.doesNotMatch(text, /붙임|누리집|팩스/); // 공통 틀의 줄이 섞이지 않는다
  assert.equal(n.regulationAttach, false);
  assert.equal(n.deadline, '2026. 10. 26.');
  // 보고서 미리보기가 쓰는 네 가지 모양만
  assert.ok(n.blocks.every((b) => ['text', 'indent', 'center', 'blank'].includes(b.style)));
  // 공청회 기본값은 확인 표시
  assert.deepEqual(n.blocks.find((b) => /공청회/.test(b.text)).segs.filter((g) => g.w).map((g) => g.s), ['해당 없음']);
  // 제정·규칙·날짜 없음
  const e = buildNotice({ lawName: '대전광역시 새 규칙', billTitle: '대전광역시 새 규칙안', mode: 'enact', kind: '규칙', reason: '', mainPoints: [] }).lines.join('\n');
  order(e, ['대전광역시 새 규칙을 제정함에 있어', '년    월    일', '2. 제정하고자 하는 이유 : (제정 이유)', '(주요내용)', '가. 이 규칙 제정안에 대하여', '(참조 : ○○과장)', '○○과(전화 000-000-0000)로 문의']);
});

test('대전 본청 의안 쪽: 조례는 제안이유·비용추계서 줄, 규칙은 개정이유·제정이유에 비용추계서 줄 없음, 제정은 대비표 줄 없음', () => {
  const a = daejeonSheet({ mode: 'amend', kind: '조례', reason: '이유', mainPoints: ['하나', '둘'], laws: ['지방자치법', '지방자치법'], year: 2026, month: 10 });
  order(a.lines.join('\n'), ['의안번호', '제출연월일  2026.', '제  출  자  대전광역시장', '1. 제안이유', '  이유', '2. 주요내용', '가. 하나', '나. 둘', '3. 참고사항', '가. 관계법령 : 「지방자치법」', '나. 예산조치 : 별도조치 필요 없음', '다. 합    의 : 해당기관 없음', '라. 비용추계서 : 해당 없음', '마. 기    타',
    '1) 신ㆍ구조문대비표 : 별첨', '2) 규제심사 : 규제 신설ㆍ강화 등 없음', '3) 부패영향평가 : 2026년 10월 중', '4) 성별영향평가 : 2026년 10월 중', '5) 자치영향평가 : 2026년 10월 중', '6) 입법예고 : 2026년 10월 중']);
  assert.equal(a.lines.filter((l) => /지방자치법/.test(l)).length, 1); // 같은 법령은 한 번
  // 담당자가 판단할 값은 모두 확인 표시(w) — 관계법령·대비표·날짜를 받은 입법예고는 표시하지 않는다
  assert.deepEqual(a.checks, ['예산조치', '합의', '비용추계서', '규제심사', '부패영향평가', '성별영향평가', '자치영향평가']);
  const marked = a.blocks.filter((b) => b.segs?.some((g) => g.w)).map((b) => b.segs.filter((g) => g.w).map((g) => g.s).join(''));
  assert.deepEqual(marked, ['별도조치 필요 없음', '해당기관 없음', '해당 없음', '규제 신설ㆍ강화 등 없음', '2026년 10월 중', '2026년 10월 중', '2026년 10월 중']);
  // 주요내용이 하나면 번호 없이 한 문단, 비용·규제 낱말이 보이면 그쪽 문구로(그래도 확인 표시), 공고일이 없으면 달은 빈칸에 확인 표시
  const b = daejeonSheet({ mode: 'amend', kind: '조례', reason: '이유', mainPoints: ['가. 하나만'], cost: true, regulation: true, year: 2026 });
  order(b.lines.join('\n'), ['2. 주요내용', '  하나만', '라. 비용추계서 : 첨부(또는 미첨부 사유서)', '2) 규제심사 : 2026년 ○월 중', '6) 입법예고 : 2026년 ○월 중']);
  assert.ok(b.checks.includes('입법예고'));
  const r = daejeonSheet({ mode: 'amend', kind: '규칙', reason: '이유', mainPoints: [], year: 2026 }).lines.join('\n');
  order(r, ['1. 개정이유', '다. 합    의', '라. 기    타', '1) 신ㆍ구조문대비표']);
  assert.doesNotMatch(r, /비용추계서|마\. 기/);
  const e = daejeonSheet({ mode: 'enact', kind: '규칙', reason: '', mainPoints: [], compare: false, year: 2026 }).lines.join('\n');
  order(e, ['1. 제정이유', '(제정이유)', '라. 기    타', '1) 규제심사', '5) 입법예고']);
  assert.doesNotMatch(e, /대비표/);
  assert.match(daejeonSheet({ mode: 'enact', kind: '조례', compare: false, year: 2026 }).lines.join('\n'), /1\. 제안이유/);
});

test('관계법령 발췌: 인용한 조만, 항을 적었으면 그 항만 — 받지 못한 조문은 지어내지 않고 확인 줄', async () => {
  let calls = 0;
  const lookup = async (n) => { calls++; return n === '지방자치법' ? LAW : null; };
  const r = await relatedLaws(['지방자치법', '시험법'], ['이 조례는 「지방자치법」 제28조제2항 및 제34조, 같은 법 제99조에 따라 정한다.', '「시험법」에 따른다.'], { lookup });
  assert.equal(r[0].name, '지방자치법');
  assert.deepEqual(r[0].articles.map((a) => a.label), ['제28조', '제34조']);
  assert.deepEqual(r[0].articles[0].lines, ['제28조(조례) ① (생 략)', '  ② 법령에서 조례로 정하도록 위임한 사항은 그 법령의 하위 법령에서 직접 규정할 수 없다.']);
  assert.match(r[0].articles[1].lines[0], /^제34조\(조례 위반에 대한 과태료\) 지방자치단체는/);
  assert.match(r[0].note, /제99조의 현행 조문을 받지 못했습니다.*확인 필요/);
  // 조 번호 없이 이름만 인용한 법령 — 조회하지 않고 확인 줄
  assert.deepEqual(r[1], { name: '시험법', articles: [], note: '인용한 조문을 찾지 못했습니다 — 관계 조문을 붙이세요(확인 필요)' });
  assert.equal(calls, 1);
  // 약칭(이하 “법”이라 한다)으로 인용한 조
  const ab = await relatedLaws(['지방자치법'], ['법 제34조에 따른 과태료'], { abbrText: '「지방자치법」(이하 “법”이라 한다)', lookup });
  assert.deepEqual(ab[0].articles.map((a) => a.label), ['제34조']);
  // 조회가 실패해도 멈추지 않는다
  const fail = await relatedLaws(['지방자치법'], ['「지방자치법」 제28조'], { lookup: async () => { throw new Error('오프라인'); } });
  assert.deepEqual(fail[0].articles, []);
  assert.match(fail[0].note, /제28조의 현행 조문을 받지 못했습니다/);
  // 이미 받아 둔 조문(제정안의 근거 조문)은 조회 없이 쓴다
  calls = 0;
  const g = await relatedLaws(['시험법'], [], { given: [{ law: '시험법', label: '제3조', text: '제3조(위임) 필요한 사항은 조례로 정한다.' }], lookup });
  assert.deepEqual(g[0].articles[0].lines, ['제3조(위임) 필요한 사항은 조례로 정한다.']);
  assert.equal(calls, 0);
  // 많으면 앞의 몇 조만 싣고 나머지는 조 번호만
  const many = { name: '큰법', articles: Array.from({ length: 12 }, (_, i) => ({ label: `제${i + 1}조`, text: `제${i + 1}조(제목) 본문` })) };
  const m = await relatedLaws(['큰법'], [`「큰법」 ${many.articles.map((a) => a.label).join(', ')}`], { lookup: async () => many });
  assert.equal(m[0].articles.length, RELATED_MAX);
  assert.match(m[0].note, /그 밖의 인용 조문 제9조ㆍ제10조ㆍ제11조ㆍ제12조/);
  assert.deepEqual(pickLines('제5조(정의)\n① 가\n1. 호\n② 나', [1]), ['제5조(정의) ① 가', '  1. 호', '  ② (생 략)']);
  assert.deepEqual(pickLines('제5조(정의)\n① 가\n② 나', []), ['제5조(정의) ① 가', '  ② 나']);
  assert.deepEqual(relatedNamesOnly(['가법']), [{ name: '가법', articles: [], note: '관계 조문을 붙이세요(확인 필요)' }]);
});

test('대전 본청 한글 파일(개정): 입 법 예 고 → 공고문 상자 → 의안 → 안 → 신ㆍ구조문대비표 → 관계법령, 구역 셋', async () => {
  const notice = buildNotice(BASE);
  const sheet = daejeonSheet({ mode: 'amend', kind: '조례', reason: BASE.reason, mainPoints: BASE.mainPoints, laws: ['지방자치법'], year: notice.year, month: notice.month });
  const related = await relatedLaws(['지방자치법'], ['「지방자치법」 제28조제1항 및 제99조'], { lookup: async () => LAW });
  const file = path.join(tmp, 'amend.hwpx');
  writeDaejeonNoticeHwpx(file, notice, { type: 'amend', doc: DOC, sheet, related });
  const { secs, header, pkg } = assertPackage(file, 3);
  const all = secs.map(plain).join('\n');
  order(all, ['입 법 예 고', '대전광역시 입법예고 제2026-', '대전광역시 시험 조례 일부개정조례안 입법예고', '다음과 같이 공고합니다.', '대 전 광 역 시 장', '1. 자치법규명', '4. 의견제출', '5. 공청회 개최계획', '6. 기 타',
    '대전광역시 시험 조례 일부개정조례안', '의안번호', '1. 제안이유', '2. 주요내용', '3. 참고사항', '가. 관계법령 : 「지방자치법」', '마. 기    타', '6) 입법예고 : 2026년 10월 중',
    '대전광역시 조례 제        호', '대전광역시 시험 조례 일부를 다음과 같이 개정한다.', '제3조 중 “5명”을 “7명”으로 한다.', '부      칙', '이 조례는 공포한 날부터 시행한다.',
    '신ㆍ구조문대비표', '현      행', '위원회는 5명으로 구성한다.', '관계법령', '□ 지방자치법', '제28조(조례)', '① 지방자치단체는 법령의 범위에서', '제99조의 현행 조문을 받지 못했습니다']);
  // 구역: 공고문·의안 / 안 / 대비표·관계법령 — 공고문은 표 한 칸 안에, 의안 제명과 관계법령 상자는 새 쪽에서
  assert.match(plain(secs[0]), /입 법 예 고[\s\S]*3\. 참고사항/);
  assert.doesNotMatch(plain(secs[0]), /다음과 같이 개정한다/);
  assert.match(plain(secs[1]), /^[\s\S]*다음과 같이 개정한다[\s\S]*부      칙/);
  assert.match(plain(secs[2]), /신ㆍ구조문대비표[\s\S]*관계법령[\s\S]*□ 지방자치법/);
  const box = secs[0].slice(secs[0].indexOf('<hp:tbl'), secs[0].indexOf('</hp:tbl>'));
  assert.match(plain(box), /대전광역시 입법예고 제2026-[\s\S]*6\. 기 타[\s\S]*문의하시기 바랍니다\./);
  assert.doesNotMatch(plain(box), /제안이유/);
  assert.equal([...secs[0].matchAll(/pageBreak="1"/g)].length, 1);
  assert.match(secs[2], /pageBreak="1"[^>]*>(?:(?!<hp:p\b)[\s\S])*<hp:tbl[\s\S]*?관계법령/);
  // 확인 표시: 노란 바탕 빨간 글자 모양으로 적힌 조각만 모으면 기본 문구들
  const warn = [...header.matchAll(/<hh:charPr id="(\d+)"[^>]*textColor="#C00000"[^>]*shadeColor="#FFFF00"/g)].map((m) => m[1]);
  assert.ok(warn.length >= 2);
  const marked = secs.flatMap((x) => [...x.matchAll(/<hp:run charPrIDRef="(\d+)"><hp:t>([^<]*)<\/hp:t>/g)]).filter((m) => warn.includes(m[1])).map((m) => m[2].trim());
  assert.deepEqual(marked, ['해당 없음', '별도조치 필요 없음', '해당기관 없음', '해당 없음', '규제 신설ㆍ강화 등 없음', '2026년 10월 중', '2026년 10월 중', '2026년 10월 중', '※ 제99조의 현행 조문을 받지 못했습니다 — 법제처 본문에서 붙이세요(확인 필요)']);
  // 한글 미리보기 글도 같은 차례
  order(pkg.get('Preview/PrvText.txt'), ['대전광역시 입법예고', '1. 제안이유', '다음과 같이 개정한다', '관계법령', '□ 지방자치법']);
});

test('대전 본청 한글 파일(제정·일괄개정): 대비표 없이 구역 둘 — 관계법령은 안 뒤에', async () => {
  const notice = buildNotice({ ...BASE, lawName: '대전광역시 새 조례', billTitle: '대전광역시 새 조례안', mode: 'enact' });
  const sheet = daejeonSheet({ mode: 'enact', kind: '조례', reason: BASE.reason, mainPoints: BASE.mainPoints, laws: ['지방자치법'], compare: false, year: notice.year, month: notice.month });
  const file = path.join(tmp, 'enact.hwpx');
  writeDaejeonNoticeHwpx(file, notice, { type: 'enact', doc: { title: '대전광역시 새 조례안', numberLine: '대전광역시조례 제        호', lines: ['제1조(목적) 이 조례는 시험을 목적으로 한다.', '  ① 항'], addenda: ['이 조례는 공포한 날부터 시행한다.'] }, sheet, related: relatedNamesOnly(['지방자치법']) });
  const { secs } = assertPackage(file, 2);
  order(secs.map(plain).join('\n'), ['입 법 예 고', '대전광역시 새 조례를 제정함에 있어', '2. 제정하고자 하는 이유', '6. 기 타', '대전광역시 새 조례안', '1. 제안이유', '마. 기    타', '1) 규제심사', '5) 입법예고', '대전광역시 조례 제        호', '제1조(목적)', '부      칙', '관계법령', '□ 지방자치법', '관계 조문을 붙이세요(확인 필요)']);
  assert.doesNotMatch(secs.map(plain).join('\n'), /신ㆍ구조문대비표/);

  const row = (name, from, to) => ({ ordinance: { name }, units: ['제2조'], from, to, fixKind: 'renamed', note: '제명 변경', caution: null });
  const d = bulkDoc([row('대전광역시 가 조례', '옛 법', '새 법'), row('대전광역시 나 조례', '옛 법', '새 법')], '조례', resolveHome('대전광역시'));
  const bn = buildNotice({ lawName: d.title.replace(/안$/, ''), billTitle: d.title, mode: 'amend', attachCompare: false, kind: '조례', reason: d.reason, mainPoints: d.mainPoints, noticeDate: '2026-10-06' });
  assert.equal(bn.format, 'daejeon');
  const bfile = path.join(tmp, 'bulk.hwpx');
  writeDaejeonNoticeHwpx(bfile, bn, { type: 'bulk', doc: billDoc(d), sheet: daejeonSheet({ mode: 'amend', kind: '조례', reason: d.reason, mainPoints: d.mainPoints, laws: ['새 법'], compare: false, year: bn.year, month: bn.month }), related: relatedNamesOnly(['새 법']) });
  const b = assertPackage(bfile, 2);
  order(b.secs.map(plain).join('\n'), ['입 법 예 고', '일괄개정조례안 입법예고', '1. 제안이유', '3. 참고사항', '제1조(목적)', '부      칙', '[별표]', '대전광역시 가 조례', '관계법령', '□ 새 법']);
});

test('개인정보가 들어가지 않는다 — 틀과 만든 파일에 실제 전화번호·전자우편·사람 이름 자리가 없다(자리 글 ○○·000만)', () => {
  const notice = buildNotice({ ...BASE, author: {} });
  const file = path.join(tmp, 'pii.hwpx');
  writeDaejeonNoticeHwpx(file, notice, { type: 'amend', doc: DOC, sheet: daejeonSheet({ year: 2026 }), related: [] });
  const files = [file, path.join(ROOT, 'templates', 'amend-template.hwpx')];
  for (const f of files) {
    const pkg = readHwpx(f);
    for (const e of pkg.entries.filter((x) => /\.(xml|txt|hpf|rdf)$/.test(x.name))) {
      const text = e.data.toString('utf8').replace(/<[^>]+>/g, ' ');
      for (const m of text.matchAll(/\d{2,4}[-)]\s?\d{3,4}-\d{4}/g)) assert.equal(m[0], '000-000-0000', `${path.basename(f)} ${e.name}: 전화번호 꼴 “${m[0]}”`);
      for (const m of text.matchAll(/[^\s(,]*@[^\s),]*/g)) assert.equal(m[0], '○○○@○○.go.kr', `${path.basename(f)} ${e.name}: 전자우편 꼴 “${m[0]}”`);
      assert.doesNotMatch(text, /korea\.kr|담당자\s*[가-힣]{2,4}\s*\(/, `${path.basename(f)} ${e.name}`);
    }
  }
  // 코드에도 실제 연락처가 없다(자리 글만)
  for (const rel of ['src/notice/index.js', 'src/notice/related.js', 'src/hwpx/daejeon-notice.js']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of src.matchAll(/\d{2,4}-\d{3,4}-\d{4}/g)) assert.ok(/^(000-000-0000|\d{4}-\d{2}-\d{2}.*)$/.test(m[0]) || /^20\d\d-/.test(m[0]), `${rel}: “${m[0]}”`);
    assert.doesNotMatch(src, /[A-Za-z0-9._-]+@[A-Za-z0-9-]+\.[a-z]/, rel);
  }
});

test('개정 흐름 끝까지(저장본·AI 없음): 대전 조례를 고치면 입법예고문은 본청 서식 묶음, 따로 내는 개정안 파일은 그대로', async () => {
  const edits = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', 'edits.json'), 'utf8'));
  const outDir = path.join(tmp, 'flow');
  const res = await runAmend({ query: '대전광역시인재개발원 시설사용료 징수조례', edits, outDir, useLlm: false, noticeDate: '2026-10-06' });
  const pkg = res.pkg ?? res;
  assert.equal(pkg.notice.format, 'daejeon');
  const n = assertPackage(pkg.files.notice, 3);
  const text = n.secs.map(plain).join('\n');
  order(text, ['입 법 예 고', '대전광역시 입법예고 제2026-', '1. 자치법규명 : 대전광역시인재개발원 시설사용료 징수조례', '6. 기 타', '1. 제안이유', '3. 참고사항', '가. 관계법령 : 「', '마. 기    타', '조례 제        호', '일부를 다음과 같이 개정한다.', '부      칙', '신ㆍ구조문대비표', '관계법령', '□ ']);
  // 따로 내는 개정안 파일: 예전처럼 의안 앞장 + 안 + 대비표 (공고문·관계법령 발췌는 없다)
  const bill = assertPackage(pkg.files.hwpx, 3);
  const billText = bill.secs.map(plain).join('\n');
  order(billText, ['의안번호', '1. 제안이유', '3. 참고사항', '라. 기타: 입법예고 기간(2026. 10. 6. ~ 2026. 10. 26.)', '일부를 다음과 같이 개정한다.', '신ㆍ구조문대비표']);
  assert.doesNotMatch(billText, /입 법 예 고|□ |5\. 공청회/);
  // 안·부칙·대비표 글은 두 파일이 같다
  const body = (t) => t.slice(t.indexOf('일부를 다음과 같이 개정한다.'), t.indexOf('관계법령□') > 0 ? t.indexOf('관계법령□') : undefined).replace(/\s+/g, '');
  assert.equal(body(text), body(billText));
});

// 독립 검토(2026. 11. 27.) — 관계법령이 말없이 빠지거나, 다른 법령의 항 번호에 끌려가던 것
test('관계법령 발췌: 항 고르기는 법령마다 — 다른 법령의 “제13조제2항”이 이 법령 제13조를 제2항만 싣게 하지 않음', async () => {
  const { citedHangs } = await import('../src/notice/related.js');
  const art13 = (n) => ({ label: '제13조', text: `제13조(${n})\n① ${n} 첫째 항\n② ${n} 둘째 항\n③ ${n} 셋째 항` });
  const laws = { 가법: { name: '가법', articles: [art13('가')] }, 나법: { name: '나법', articles: [art13('나')] } };
  const lookup = async (n) => laws[n] ?? null;
  const r = await relatedLaws(['가법', '나법'], ['이 조례는 「가법」 제13조 및 「나법」 제13조제2항에 따라 정한다.'], { lookup });
  assert.deepEqual(r[0].articles[0].lines, ['제13조(가) ① 가 첫째 항', '  ② 가 둘째 항', '  ③ 가 셋째 항']);
  assert.deepEqual(r[1].articles[0].lines, ['제13조(나) ① (생 략)', '  ② 나 둘째 항', '  ③ (생 략)']);
  // 약칭으로 인용한 항도 그 법령 몫으로
  const ab = await relatedLaws(['가법', '나법'], ['법 제13조제3항에 따른 사항과 「나법」 제13조제1항'], { abbrText: '「가법」(이하 “법”이라 한다)', lookup });
  assert.deepEqual(ab[0].articles[0].lines, ['제13조(가) ① ~ ② (생 략)', '  ③ 가 셋째 항']);
  assert.deepEqual(ab[1].articles[0].lines, ['제13조(나) ① 나 첫째 항', '  ② ~ ③ (생 략)']);
  // 같은 조를 항 없이도 인용했으면 조 전체, 여러 항이면 그 항들
  const abbrs = new Map();
  assert.deepEqual([...citedHangs('「가법」 제13조제2항 … 「가법」 제13조', '가법', abbrs)], []);
  assert.deepEqual([...citedHangs('「가법」 제13조제1항 및 제13조제3항, 「나법」 제13조제2항', '가법', abbrs)], [['제13조', [1, 3]]]);
  assert.deepEqual([...citedHangs('「가법」 제5조제2항부터 제7조까지', '가법', abbrs)], []);
});

test('관계법령 발췌를 만들지 못하면 빈 채로 두지 않고 법령 이름만 싣고 확인 표시 — 개정·제정 입법예고문', async () => {
  const { relatedOrNames } = await import('../src/notice/related.js');
  // 만들다 오류가 나면(글이 깨져 옴 등) 이름만
  const fell = await relatedOrNames(['지방자치법', '시험법'], null, { lookup: async () => LAW });
  assert.deepEqual(fell, relatedNamesOnly(['지방자치법', '시험법']));
  assert.ok(fell.every((x) => /확인 필요/.test(x.note)));
  const thrown = await relatedOrNames(['지방자치법'], ['「지방자치법」 제28조'], { get abbrText() { throw new Error('깨짐'); } });
  assert.deepEqual(thrown, relatedNamesOnly(['지방자치법']));
  // 평소에는 발췌 그대로
  const ok = await relatedOrNames(['지방자치법'], ['「지방자치법」 제34조'], { lookup: async () => LAW });
  assert.deepEqual(ok, await relatedLaws(['지방자치법'], ['「지방자치법」 제34조'], { lookup: async () => LAW }));
  assert.equal(ok[0].articles.length, 1);
  // 이름만 실은 관계법령도 한글 파일에 “□ 법령명”과 확인 줄로 들어간다
  const notice = buildNotice(BASE);
  const sheet = daejeonSheet({ mode: 'amend', kind: '조례', reason: BASE.reason, mainPoints: BASE.mainPoints, laws: ['지방자치법'], year: notice.year, month: notice.month });
  const file = path.join(tmp, 'amend-names-only.hwpx');
  writeDaejeonNoticeHwpx(file, notice, { type: 'amend', doc: DOC, sheet, related: fell });
  const all = sectionsOf(file).secs.map(plain).join('\n');
  assert.match(all, /지방자치법/);
  assert.match(all, /관계 조문을 붙이세요\(확인 필요\)/);
  // 두 명령 모두 실패를 빈 목록으로 삼키지 않는다
  for (const f of ['src/amend-cli.js', 'src/enact-cli.js']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.match(src, /(?:const )?related = await relatedOrNames\(/, f);
    assert.doesNotMatch(src, /relatedLaws\([^\n]*\.catch\(\(\) => \[\]\)/, f);
  }
});

test('대전광역시 중구 서식(2026. 12. 9.) — 중구 실제 예고문 18건의 꼴: 중구 법제사무 운영 조례 제5조, 1~5 문단, 의견서 붙임', () => {
  assert.ok(isDaejeonJunggu(resolveHome('대전광역시 중구')));
  const n = buildNotice({ lawName: '대전광역시 중구 구세 감면 조례', billTitle: '대전광역시 중구 구세 감면 조례 일부개정조례안', mode: 'amend', org: '대전광역시 중구',
    reason: '세액공제를 늘리려는 것임.', mainPoints: ['세액공제 금액 인상'], author: { dept: '세정과', phone: '042-000-0000' }, noticeDate: '2026-12-10' });
  assert.equal(n.numberLine, '대전광역시 중구 공고 제2026-     호');
  const text = n.lines.join('\n');
  assert.match(text, /「대전광역시 중구 법제사무 운영 조례」 제5조에 따라 다음과 같이 공고합니다/);
  assert.match(text, /^대전광역시 중구청장$/m);
  for (const h of ['1. 자치법규명: 대전광역시 중구 구세 감면 조례 일부개정조례안', '2. 개정이유', '3. 주요내용', '4. 의견제출', '5. 기타']) assert.ok(n.lines.includes(h), h);
  assert.match(text, /라\. 의견 제출방법/);
  assert.match(text, /입법예고사항에 대한 의견서/);
  // 다른 자치구는 공통 틀 그대로
  const y = buildNotice({ lawName: 'x 조례', billTitle: 'x 조례안', org: '대전광역시 유성구' });
  assert.equal(y.numberLine.split(' 제')[0], '유성구 공고');
  assert.doesNotMatch(y.lines.join('\n'), /법제사무 운영 조례/);
  // 한글 파일도 공통 쓰기로 열린다
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jg-')), 'n.hwpx');
  writeNoticeHwpx(out, n);
  assert.ok(fs.statSync(out).size > 1000);
});

test('법령이 아닌 기관 내부 규정은 참고(지침 목록) — 중구 강의 준비(2026. 12. 9.)', async () => {
  const { unregisteredGuide } = await import('../src/checkup/index.js');
  for (const n of ['대한적십자사봉사회시행규칙', '민방위교육 추진지침', '여신관리규정']) assert.equal(unregisteredGuide(n, '')?.why, 'known', n);
});

test('주요내용 머리 번호 떼기 — “1.5배”, “2027. 1. 1.부터”의 숫자는 번호로 보고 떼지 않는다(예고문의 수치ㆍ날짜가 바뀜)', () => {
  const mainPoints = ['1.5배 이내로 이용료를 올림', '2027. 1. 1.부터 새 요금을 적용함', '10. 1.부터 접수를 받음', '0.5퍼센트를 감면함', '1. 위원 수를 늘림', '가. 목적을 정함', '2) 정의를 둠', '3. 2명으로 줄임'];
  const want = ['가. 1.5배 이내로 이용료를 올림', '나. 2027. 1. 1.부터 새 요금을 적용함', '다. 10. 1.부터 접수를 받음', '라. 0.5퍼센트를 감면함', '마. 위원 수를 늘림', '바. 목적을 정함', '사. 정의를 둠', '아. 2명으로 줄임'];
  for (const org of ['대전광역시', '충청북도', '대전광역시 중구']) {
    const lines = buildNotice({ lawName: `${org} 시설 조례`, billTitle: `${org} 시설 조례 일부개정조례안`, org, reason: 'x', mainPoints }).lines.map((l) => l.trim());
    for (const w of want) assert.ok(lines.includes(w), `${org}: ${w}`);
  }
  const sheet = daejeonSheet({ mainPoints }).lines;
  for (const w of want) assert.ok(sheet.includes(w), `의안 쪽: ${w}`);
});
