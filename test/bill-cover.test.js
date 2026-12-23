// 개정안·제정안 한글 파일 맨 앞 “의안 앞장”(조례규칙심의회 의안 꼴) — 구역 수·secCnt가 맞고, 이유·주요내용·참고사항이 든다
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { writeAmendHwpx, writeEnactHwpx, billCover, upperLawNames } = await import('../src/hwpx/amend-doc.js');
const { readZipEntries } = await import('../src/extract/zip.js');
const { runAmend } = await import('../src/amend-cli.js');

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const texts = (xml) => [...xml.matchAll(/<hp:t>([^<]*)<\/hp:t>/g)].map((m) => m[1]);
function sections(file) {
  const buf = fs.readFileSync(file);
  assert.equal(buf.slice(30, 30 + buf.readUInt16LE(26)).toString(), 'mimetype', '첫 항목은 mimetype');
  const zip = readZipEntries(buf);
  const get = (k) => zip.get(k)().toString('utf8');
  const secs = [...zip.keys()].filter((k) => /^Contents\/section\d+\.xml$/.test(k)).sort();
  const secCnt = +get('Contents/header.xml').match(/secCnt="(\d+)"/)[1];
  const hpf = get('Contents/content.hpf');
  const rdf = get('META-INF/container.rdf');
  assert.equal(secCnt, secs.length, 'secCnt = 섹션 파일 수');
  assert.deepEqual(secs, secs.map((_, i) => `Contents/section${i}.xml`), '섹션 번호가 0부터 이어짐');
  assert.equal([...hpf.matchAll(/<opf:item id="section\d+"/g)].length, secs.length, 'manifest');
  assert.equal([...hpf.matchAll(/<opf:itemref idref="section\d+"/g)].length, secs.length, 'spine');
  assert.equal([...rdf.matchAll(/hasPart [^>]*rdf:resource="Contents\/section\d+\.xml"/g)].length, secs.length, 'container.rdf');
  assert.ok(zip.has('Preview/PrvText.txt'));
  return secs.map((k) => texts(get(k)));
}

test('billCover: 제안이유·주요내용(가. 나.)·참고사항, 값이 없을 때 빈칸', () => {
  const c = billCover({ mode: 'amend', reason: '사용료를 올리려는 것임.', mainPoints: ['1. 경감률을 올림(안 제8조제3호)', '생활관 사용료 인상(안 별표 1)'], laws: ['지방자치법', '지방자치법'], cost: '사용료', submitter: '대전광역시장' });
  assert.deepEqual(c.lines.filter(Boolean), [
    '의안번호  제      호', `제출연월일  ${new Date(Date.now() + 9 * 3600e3).getUTCFullYear()}.    .    .`, '제  출  자  대전광역시장',
    '1. 제안이유', '사용료를 올리려는 것임.',
    '2. 주요내용', '가. 경감률을 올림(안 제8조제3호)', '나. 생활관 사용료 인상(안 별표 1)', // 앞 번호(“1.”)는 겹쳐 달지 않고, 끝 “(안 …)”은 그대로
    '3. 참고사항', '가. 관계법령: 「지방자치법」', '나. 예산조치: 비용추계서(또는 미첨부 사유서) 첨부(확인)', '다. 합의사항: ', '라. 기타: 입법예고 기간(    .    .    . ~     .    .    .)',
  ]);
  const e = billCover({ mode: 'enact' });
  assert.ok(e.lines.includes('1. 제정이유'));
  assert.ok(e.lines.includes('제  출  자  ○○○장'));
  assert.ok(e.lines.includes('가. 관계법령: 해당 없음'));
  assert.ok(e.lines.includes('나. 예산조치: 별도 조치 필요 없음(확인)'));
  // 관계법령: 조례·우리 기관 규칙은 빼고, 기관 이름으로 시작하는 법률은 둔다
  assert.deepEqual(upperLawNames(['「건설기술 진흥법」 제5조 및 「대전광역시 회계관리 규칙」, 「대전광역시 ○○ 조례」', '「제주특별자치도 설치 및 국제자유도시 조성을 위한 특별법」', '「건설기술 진흥법 시행령」']),
    ['건설기술 진흥법', '제주특별자치도 설치 및 국제자유도시 조성을 위한 특별법', '건설기술 진흥법 시행령']);
});

test('개정안·제정안 한글: 앞장이 맨 앞 구역, 안·대비표 구역은 앞장이 없을 때와 글자까지 같다', () => {
  const dir = tmp('cover-');
  const doc = { title: '시험 조례 일부개정조례안', numberLine: '대전광역시조례 제        호', amendLines: ['시험 조례 일부를 다음과 같이 개정한다.', '제2조 중 “가”를 “나”로 한다.'], addenda: ['이 조례는 공포한 날부터 시행한다.'], compareRows: [[['제2조(정의) 가'], ['제2조(정의) 나']]] };
  const cover = billCover({ reason: '용어를 바로잡으려는 것임.', mainPoints: ['용어 정비(안 제2조)'], laws: ['지방자치법'], submitter: '대전광역시장' });
  writeAmendHwpx(path.join(dir, 'plain.hwpx'), doc);
  writeAmendHwpx(path.join(dir, 'cover.hwpx'), { ...doc, cover });
  const plain = sections(path.join(dir, 'plain.hwpx'));
  const withCover = sections(path.join(dir, 'cover.hwpx'));
  assert.equal(plain.length, 2);
  assert.equal(withCover.length, 3);
  const front = withCover[0].join('\n');
  assert.match(front, /시험 조례 일부개정조례안/);
  assert.match(front, /1\. 제안이유\n용어를 바로잡으려는 것임\./);
  assert.match(front, /2\. 주요내용\n가\. 용어 정비\(안 제2조\)/);
  assert.match(front, /가\. 관계법령: 「지방자치법」/);
  assert.deepEqual(withCover.slice(1), plain, '개정문·대비표 글자는 그대로');

  const e = { title: '대전광역시 시험 지원 조례안', numberLine: '대전광역시조례 제        호', lines: ['제1조(목적) 이 조례는 시험을 목적으로 한다.'], addenda: ['이 조례는 공포한 날부터 시행한다.'] };
  writeEnactHwpx(path.join(dir, 'e1.hwpx'), e);
  writeEnactHwpx(path.join(dir, 'e2.hwpx'), { ...e, cover: billCover({ mode: 'enact', reason: '시험을 지원하려는 것임.', mainPoints: ['목적을 정함(안 제1조)'] }) });
  const e1 = sections(path.join(dir, 'e1.hwpx')), e2 = sections(path.join(dir, 'e2.hwpx'));
  assert.equal(e1.length, 1);
  assert.equal(e2.length, 2);
  assert.match(e2[0].join('\n'), /1\. 제정이유\n시험을 지원하려는 것임\.[\s\S]*가\. 목적을 정함\(안 제1조\)/);
  assert.deepEqual(e2.slice(1), e1);
  // 새 눈 검토 4: 앞장은 국회 서식 누름틀 “법률제호”를 뺀다(비운 누름틀은 한글이 안내문 “법률 제 호”를 띄움), 본문 쪽은 그대로 번호를 채움
  const z = readZipEntries(fs.readFileSync(path.join(dir, 'e2.hwpx')));
  assert.doesNotMatch(z.get('Contents/section0.xml')().toString('utf8'), /name="법률제호"/);
  assert.match(z.get('Contents/section1.xml')().toString('utf8'), /name="법률제호"/);
});

test('조례 고치기(수정 지시 직접): 한글 파일 앞장에 edits.json의 이유·주요내용과 비용 판단이 든다', async () => {
  const out = tmp('cover-amend-');
  const edits = JSON.parse(fs.readFileSync(new URL('../examples/edits.json', import.meta.url), 'utf8'));
  const { pkg } = await runAmend({ query: '대전광역시인재개발원 시설사용료 징수조례', edits, outDir: out, useLlm: false, author: { org: '대전광역시', dept: '○○과', name: '○○○', phone: '000-0000-0000' } });
  assert.equal(pkg.check.summary.errors, 0, '자체 대조 그대로');
  const secs = sections(pkg.files.hwpx);
  assert.equal(secs.length, 3);
  const front = secs[0].join('\n');
  assert.ok(front.includes(edits.reason));
  edits.main_points.forEach((p, i) => assert.ok(front.includes(`${'가나다'[i]}. ${p}`), p));
  // 의안번호·제출연월일·제출자는 오른쪽 위 2열 표(24차 D43) — 칸마다 문단
  assert.match(front, /제  출  자\n대전광역시장/);
  assert.match(front, /나\. 예산조치: 비용추계서\(또는 미첨부 사유서\) 첨부\(확인\)/); // 절차 안내가 사용료 규정으로 비용추계 확인을 냈다
  assert.ok(secs[1].join('\n').includes('제8조제3호 중 “50퍼센트”를 “70퍼센트”로 하고'), '개정문 구역');
});

test('앞장 관계법령(17차 검토 1·3): 고친 뒤 글에서, 바꾸는 옛 이름은 빼고, 고친 조·제1조(목적)·고친 별표를 인용한 조만, 정식 이름으로, 많으면 “외 N개”', async () => {
  const { coverLawsFor } = await import('../src/amend-cli.js');
  const { structureOrdinance } = await import('../src/ordinance/structure.js');
  const { validateEdits, applyEdits } = await import('../src/ordinance/edits.js');
  const st = structureOrdinance({ name: '대전광역시 시험 조례', mst: 1, org: '대전광역시', articles: [
    { jo: 1, joSub: 0, label: '제1조', title: '목적', text: '제1조(목적) 이 조례는 「지방공무원교육훈련법」 및 「공원녹지법」에 따라 필요한 사항을 정한다.' },
    { jo: 2, joSub: 0, label: '제2조', title: '정의', text: '제2조(정의) 「민법」에 따른 법인을 말한다.' },
    { jo: 3, joSub: 0, label: '제3조', title: '지원', text: '제3조(지원) 「공원녹지법」 제2조에 따른 녹지와 「지방공무원 수당 등에 관한 규정」에 따른 수당' },
    { jo: 4, joSub: 0, label: '제4조', title: '사용료', text: '제4조(사용료) 사용료는 별표 1과 같다. 「국민기초생활 보장법」에 따른 수급자는 면제한다.' },
  ] });
  const edits = ['제1조', '제3조'].map((target) => ({ type: 'replace', target, find: '「공원녹지법」', replace: '「도시공원 및 녹지 등에 관한 법률」' }));
  const applied = applyEdits(st, validateEdits(st, edits).ok);
  const asked = [];
  const lookup = async (n) => { asked.push(n); return n.replace(/\s/g, '') === '지방공무원교육훈련법' ? { name: '지방공무원 교육훈련법' } : null; };
  const laws = await coverLawsFor(st, applied, edits, { trusted: ['도시공원 및 녹지 등에 관한 법률'], lookup });
  // 옛 이름(공원녹지법) 없음, 띄어쓰기는 정식 이름으로, 대통령령 “규정” 포함, 고치지 않은 제2조의 「민법」·별표를 안 고친 제4조는 빠짐
  // 18차 N1: 이번 정비의 새 이름이 맨 앞(“외 N개” 속에 숨지 않게)
  assert.deepEqual(laws, ['도시공원 및 녹지 등에 관한 법률', '지방공무원 교육훈련법', '지방공무원 수당 등에 관한 규정']);
  assert.ok(!asked.includes('도시공원 및 녹지 등에 관한 법률')); // 정비안이 넣은 새 이름은 조회하지 않음
  // 18차 N5: 정비안이 아닌 개정이 제3조의 「공원녹지법」 문구를 지워도, 제1조가 여전히 인용하므로 관계법령에 남김
  const drop = [{ type: 'replace', target: '제3조', find: '「공원녹지법」 제2조에 따른 ', replace: '' }];
  const kept = await coverLawsFor(st, applyEdits(st, validateEdits(st, drop).ok), drop, { lookup });
  assert.ok(kept.includes('공원녹지법'));
  // 별표 1을 고치면 그 별표를 인용한 제4조의 법령도
  assert.ok((await coverLawsFor(st, [], [], { annexLabels: ['별표 1'], lookup })).includes('국민기초생활 보장법'));
  // 많으면 5개 + “외 N개”
  const many = billCover({ laws: ['가법', '나법', '다법', '라법', '마법', '바법', '사법'] });
  assert.ok(many.lines.includes('가. 관계법령: 「가법」, 「나법」, 「다법」, 「라법」, 「마법」 외 2개'));
  const six = billCover({ laws: ['가법', '나법', '다법', '라법', '마법', '바법'] });
  assert.ok(six.lines.some((l) => l.endsWith('「바법」')));
  // 앞장이 몇 줄만 넘치면 빈 줄을 빼 한 쪽에, 더 넘치면 “3. 참고사항”부터 새 쪽 — 둘째 쪽에 “라. 기타”만 남지 않게(32차 뒤)
  const P = (n) => Array.from({ length: n }, (_, k) => `법령명 정정: 「가나다라마바사아자차카타파하 법률」 → 「가나다라마바사아자차카타파하 특별법」 (제${k + 1}조)`);
  assert.ok(billCover({ reason: '이유', mainPoints: P(1), laws: ['지방자치법'] }).blocks.some((b) => b.style === 'blank'));
  const tight = billCover({ reason: '이유', mainPoints: P(2), laws: ['지방자치법'] }).blocks;
  assert.ok(!tight.some((b) => b.style === 'blank') && !tight.some((b) => b.pageBreak));
  const over = billCover({ reason: '이유', mainPoints: P(4), laws: ['지방자치법'] }).blocks;
  assert.deepEqual(over.filter((b) => b.pageBreak).map((b) => b.text), ['3. 참고사항']);
  assert.ok(!billCover({ reason: '이유', mainPoints: P(12) }).blocks.some((b) => b.pageBreak)); // 원래 여러 쪽인 긴 앞장은 그대로
});

test('앞장 주요내용: 머리 번호만 떼고 “1.5배”ㆍ“2027. 1. 1.부터”의 숫자는 그대로 둔다', () => {
  const mainPoints = ['1.5배까지 가산함', '2027. 1. 1.부터 적용함', '10. 1.부터 시행함', '1. 위원 수를 늘림', '나. 회의 주기를 정함'];
  const want = ['가. 1.5배까지 가산함', '나. 2027. 1. 1.부터 적용함', '다. 10. 1.부터 시행함', '라. 위원 수를 늘림', '마. 회의 주기를 정함'];
  for (const lines of [billCover({ mainPoints }).lines, billCover({ mainPoints, kind: '훈령' }).lines]) {
    for (const w of want) assert.ok(lines.some((l) => l.startsWith(w)), `${w}\n${lines.join('\n')}`);
  }
});
