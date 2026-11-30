// 조례 제정안 — 이름 유사도·조문 구성 비교·점검 규칙·한글 파일 (API·LLM 없이)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { coreTerms, nameScore, tocMatrix } from '../src/enact/reference.js';
import { checkEnactment, maxWon } from '../src/enact/check.js';
import { enactLines } from '../src/enact-cli.js';
import { writeEnactHwpx } from '../src/hwpx/amend-doc.js';
import { extractBlocks } from '../src/extract/index.js';
import { readZipEntries } from '../src/extract/zip.js';

test('이름 핵심어와 유사도', () => {
  assert.deepEqual(coreTerms('대전광역시 경계선지능인 평생교육 지원 조례'), ['경계선지능인', '평생교육', '지원']);
  assert.equal(nameScore('대전광역시 경계선지능인 평생교육 지원 조례', '서울특별시 경계선지능인 평생교육 지원 조례'), 1);
  assert.ok(nameScore('대전광역시 경계선지능인 평생교육 지원 조례', '서울특별시 성인 문해교육 지원에 관한 조례') < 0.5);
});

test('유사 조례 조문 구성 비교: 비슷한 제목끼리 묶고 많이 가진 순', () => {
  const m = tocMatrix([
    { id: 'S1', toc: [{ label: '제1조', title: '목적' }, { label: '제2조', title: '정의' }, { label: '제5조', title: '실태조사' }] },
    { id: 'S2', toc: [{ label: '제1조', title: '목적' }, { label: '제3조', title: '실태조사 등' }] },
  ]);
  assert.deepEqual(m.slice(0, 2).map((r) => [r.title, r.count]), [['목적', 2], ['실태조사', 2]]);
});

const REFS = {
  laws: [{ name: '평생교육법', provisions: [{ id: 'L1', label: '제16조', title: '경비보조 및 지원', text: '② 지방자치단체의 장은 조례로 정하는 바에 따라 …', delegation: ['② 지방자치단체의 장은 조례로 정하는 바에 따라 …'], asked: true }] }],
  similar: [{ id: 'S1', name: '서울특별시 시험 지원 조례', text: '제3조(책무) 서울특별시장은 경계선지능인의 평생교육 기회를 보장하기 위하여 필요한 시책을 마련하여야 한다.' }],
};
const draft = (articles) => ({ title: '대전광역시 시험 지원 조례', articles: articles.map((a, i) => ({ jo: i + 1, basis: ['P'], ...a })), addenda: ['이 조례는 공포한 날부터 시행한다.'] });

test('점검: 번호 건너뜀·없는 조 참조·제재 종류별 근거·권리 제한', async () => {
  const d = draft([
    { title: '목적', text: '이 조례는 「평생교육법」 제16조에 따라 필요한 사항을 규정함을 목적으로 한다.' },
    { title: '지원', text: '① 시장은 제9조에 따른 계획을 세운다.\n③ 시장은 예산의 범위에서 지원할 수 있다.' },
    { title: '과태료', text: '제2조를 위반한 자에게는 50만원 이하의 과태료를 부과한다.' },
    { title: '의무', text: '사업자는 매년 실적을 시장에게 보고하여야 한다.' },
    { title: '벌칙', text: '제4조를 위반한 자는 100만원 이하의 벌금에 처한다.' },
    { title: '과태료 한도', text: '제4조를 위반한 자에게는 2천만원 이하의 과태료를 부과한다.' },
  ]);
  const { issues } = await checkEnactment(d, REFS, { verifyCitations: false });
  const titles = issues.map((x) => `${x.level}:${x.article?.match(/제\d+조/)?.[0]}:${x.title}`);
  assert.ok(titles.some((t) => t.includes('error') && t.includes('항 번호가 이어지지')));
  assert.ok(titles.some((t) => t.includes('error') && t.includes('없는 조(제9조)')));
  // 과태료는 조례로 정할 수 있다(지방자치법 제34조) — 50만원이면 확인만, 2천만원이면 한도 초과 오류
  assert.ok(titles.some((t) => t.startsWith('warn:제3조:과태료 — 조례 위반')));
  assert.ok(titles.some((t) => t.startsWith('error:제6조:조례로 정하는 과태료는 1천만원 이하')));
  // 형벌은 법률 위임이 있어야 한다(제28조)
  assert.ok(titles.some((t) => t.startsWith('error:제5조:벌금·징역 등 형벌은 법률의 위임')));
  assert.ok(!titles.some((t) => t.startsWith('error:제3조')));
  assert.equal(maxWon('1,000만원 이하 또는 2천만원, 1억원'), 1e8);
  // 뒤 절의 사업자 의무는 잡고, 시장의 의무만 있는 문장은 그대로 둔다. 제목이 과태료라도 본문이 벌금이면 과태료 확인을 붙이지 않는다(새 눈 4회 3·4)
  const second = await checkEnactment(draft([
    { title: '목적', text: '이 조례는 시험을 목적으로 한다.' },
    { title: '조사', text: '시장은 실태를 조사하여야 하며, 사업자는 그 조사에 협조하여야 한다.' },
    { title: '계획', text: '시장은 계획을 수립하고, 그 결과를 공개하여야 한다.' },
    { title: '과태료', text: '제2조를 위반한 자는 300만원 이하의 벌금에 처한다.' },
  ]), REFS, { verifyCitations: false });
  const t2 = second.issues.map((x) => `${x.article?.match(/제\d+조/)?.[0]}:${x.title}`);
  assert.ok(t2.some((t) => t.startsWith('제2조:주민 등에게 의무')));
  assert.ok(!t2.some((t) => t.startsWith('제3조:주민 등에게 의무')));
  assert.ok(!t2.some((t) => t.startsWith('제4조:과태료')));
  const third = await checkEnactment(draft([
    { title: '목적', text: '이 조례는 시험을 목적으로 한다.' },
    { title: '조사', text: '시장은 조사할 수 있으며, 사업자는 그 조사에 협조하여야 한다.' },
    { title: '과태료', text: '① 제2조를 위반한 자는 300만원 이하의 벌금에 처한다.\n② 제2조를 어긴 자에게 2천만원을 부과한다.' },
  ]), REFS, { verifyCitations: false });
  const t3 = third.issues.map((x) => `${x.article?.match(/제\d+조/)?.[0]}:${x.title}`);
  assert.ok(t3.some((t) => t.startsWith('제2조:주민 등에게 의무')));
  assert.ok(t3.some((t) => t.startsWith('제3조:') && t.includes('과태료')));
  assert.ok(titles.some((t) => t.startsWith('warn:제4조:주민 등에게 의무')));
  assert.ok(!titles.some((t) => t.includes('위임 조항 반영 확인'))); // 목적 조항에서 「평생교육법」 제16조를 인용했으므로
});

test('점검: 지역명만 바꾼 유사 조례 문장은 참고로 알림', async () => {
  const d = draft([{ title: '책무', text: '대전광역시장은 경계선지능인의 평생교육 기회를 보장하기 위하여 필요한 시책을 마련하여야 한다.' }]);
  const { issues } = await checkEnactment(d, REFS, { verifyCitations: false });
  assert.ok(issues.some((x) => x.level === 'info' && /다른 지자체 조례 문장과 같습니다/.test(x.title)));
});

test('한글 파일: 조문 줄(조 머리에 ① 붙임) + 섹션 하나, 다시 읽기', async () => {
  const d = draft([
    { title: '목적', text: '이 조례는 시험을 목적으로 한다.' },
    { title: '지원', text: '① 시장은 다음 각 호의 사업을 할 수 있다.\n1. 교육\n2. 상담\n② 지원 절차는 규칙으로 정한다.' },
  ]);
  const { parsed } = await checkEnactment(d, REFS, { verifyCitations: false });
  const lines = enactLines(d, parsed);
  assert.deepEqual(lines, ['제1조(목적) 이 조례는 시험을 목적으로 한다.', '제2조(지원) ① 시장은 다음 각 호의 사업을 할 수 있다.', '    1. 교육', '    2. 상담', '  ② 지원 절차는 규칙으로 정한다.']); // 항 아래 호는 두 칸 더(개정안과 같은 깊이)
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'enact-')), 'e.hwpx');
  writeEnactHwpx(out, { title: `${d.title}안`, numberLine: '대전광역시조례 제        호', lines, addenda: d.addenda });
  const zip = readZipEntries(fs.readFileSync(out));
  assert.deepEqual([...zip.keys()].filter((k) => /section/.test(k)), ['Contents/section0.xml']);
  assert.match(zip.get('Contents/header.xml')().toString('utf8'), /secCnt="1"/);
  const paras = extractBlocks(out).blocks.filter((b) => b.type === 'para').map((b) => b.text.trim());
  assert.ok(paras.includes('대전광역시 시험 지원 조례안'));
  assert.ok(paras.includes('제2조(지원) ① 시장은 다음 각 호의 사업을 할 수 있다.'));
});

test('점검: 도 소속 시·군 조례 문장도 지역명·단체장만 바꾼 것이면 알림 (수원시장·양평군수)', async () => {
  const refs = { ...REFS, similar: [
    { id: 'S2', name: '수원시 시험 지원 조례', text: '제3조(책무) 수원시장은 경계선지능인의 평생교육 기회를 보장하기 위하여 필요한 시책을 마련하여야 한다.' },
    { id: 'S3', name: '양평군 시험 조례', text: '제4조(보고) 사업자는 경계선지능인 지원 사업의 추진 실적을 매년 양평군수에게 보고하여야 한다.' },
  ] };
  const d = draft([
    { title: '책무', text: '대전광역시장은 경계선지능인의 평생교육 기회를 보장하기 위하여 필요한 시책을 마련하여야 한다.' },
    { title: '보고', text: '사업자는 경계선지능인 지원 사업의 추진 실적을 매년 대전광역시장에게 보고하여야 한다.' },
  ]);
  const { issues } = await checkEnactment(d, refs, { verifyCitations: false });
  const hits = issues.filter((x) => x.level === 'info' && /다른 지자체 조례 문장과 같습니다/.test(x.title)).map((x) => x.title.match(/\(「([^」]+)」\)/)[1]);
  // 안쪽 번호(S2)는 받는 사람에게 뜻이 없어 조례 이름만(39차 2-2)
  assert.deepEqual(hits, ['수원시 시험 지원 조례', '양평군 시험 조례']);
});

test('초안 정리: 제목의 조 번호 떼기, 나뉜 조(‘(계속)’·같은 제목) 앞 조에 붙이기 — 젬마 실측', async () => {
  const { tidyArticles } = await import('../src/enact/draft.js');
  const t = tidyArticles([
    { title: '제1조 (목적)', text: '목적으로 한다.', basis: ['P'] },
    { title: '제2조 (정의)', text: '용어의 뜻은 다음과 같다.\n1. ', basis: ['S1'] },
    { title: '제3조 (정의)', text: '“경계선지능인”이란 …을 말한다.', basis: ['S2'] },
    { title: '제6조(지원계획의 수립 등)', text: '계획(이하 ', basis: ['L1'] },
    { title: '제6조(지원계획의 수립 등) (계속)', text: '“지원계획”이라 한다)을 수립하여야 한다.', basis: ['L1'] },
    { title: '(시행규칙)', text: '규칙으로 정한다.', basis: [] },
  ]);
  assert.deepEqual(t.map((a) => a.title), ['목적', '정의', '지원계획의 수립 등', '시행규칙']);
  assert.equal(t[1].text, '용어의 뜻은 다음과 같다.\n1. “경계선지능인”이란 …을 말한다.');
  assert.deepEqual(t[1].basis, ['S1', 'S2']);
  assert.equal(t[2].text, '계획(이하 “지원계획”이라 한다)을 수립하여야 한다.');
});

test('초안 정리: 제목이 비었거나 내용이 다른 같은 제목 조는 합치지 않음 (9차 검토)', async () => {
  const { tidyArticles } = await import('../src/enact/draft.js');
  const t = tidyArticles([
    { title: '제3조', text: '가 조항이다.', basis: [] },
    { title: '제4조', text: '나 조항이다.', basis: [] },
    { title: '제5조(지원)', text: '시장은 지원할 수 있다.', basis: [] },
    { title: '제6조(지원)', text: '지원 대상은 다음과 같다.', basis: [] },
  ]);
  assert.equal(t.length, 4);
});

test('점검: ②가 빠진 초안(①·③)도 “항 번호가 이어지지 않습니다” — 구조화가 빈 번호를 건너뛰어 읽어도 점검은 잡는다', async () => {
  const d = draft([
    { title: '목적', text: '이 조례는 「평생교육법」 제16조에 따라 필요한 사항을 규정함을 목적으로 한다.' },
    { title: '지원', text: '① 시장은 계획을 세운다.\n③ 시장은 제3항에 따라 지원할 수 있다.' },
  ]);
  const { issues } = await checkEnactment(d, REFS, { verifyCitations: false });
  const hit = issues.find((x) => x.title === '항 번호가 이어지지 않습니다');
  assert.ok(hit && /②이 빠짐/.test(hit.detail ?? hit.why ?? JSON.stringify(hit)));
  // ③이 실제로 있으니 “이 조에 없는 제3항” 경고는 내지 않는다
  assert.ok(!issues.some((x) => /없는 제3항/.test(x.title)));
  // 34차 2-2~2-4: 조 번호 빠짐(제2조 → 제4조), 부칙·시행일 없음, 지난 시행일, “…인은 …하여서는 아니 된다”
  const t = (x) => issues.some((y) => y.title === x);
  assert.ok(!t('조 번호가 이어지지 않습니다') && !t('시행일이 없습니다'));
  const bad = { ...draft([{ title: '목적', text: '이 조례는 시험을 목적으로 한다.' }, { title: '협조', text: '임대인은 청년의 임대차 계약 체결을 정당한 사유 없이 거부하여서는 아니 된다.' }]), addenda: [] };
  bad.articles.push({ jo: 4, title: '시행규칙', text: '이 조례의 시행에 필요한 사항은 규칙으로 정한다.', basis: [] });
  const r = (await checkEnactment(bad, REFS, { verifyCitations: false })).issues;
  assert.ok(r.some((x) => x.title === '조 번호가 이어지지 않습니다' && /제3조가 없음/.test(x.detail)));
  assert.ok(r.some((x) => x.title === '시행일이 없습니다'));
  assert.ok(r.some((x) => /주민 등에게 의무/.test(x.title) && x.article === '제2조(협조)'));
  const old = (await checkEnactment({ ...bad, addenda: ['이 조례는 2026년 1월 1일부터 시행한다.'] }, REFS, { verifyCitations: false })).issues;
  assert.ok(old.some((x) => x.title === '시행일이 이미 지났습니다') && !old.some((x) => x.title === '시행일이 없습니다'));
  // 35차 1-1~1-4: “제N조 삭제” 줄, 부칙 머리에 문장을 이은 꼴·괄호 머리, “…시행하되,”, 제목 없는 옛 꼴 조, 빈 호 — 멀쩡한 안에 오류가 붙지 않게
  const { draftFromBlocks } = await import('../src/enact/inspect.js');
  const read = (lines) => { const x = draftFromBlocks(lines.map((text) => ({ type: 'para', text }))); return { ...x, articles: x.articles.map((a) => ({ ...a, basis: [] })) }; };
  const head = ['대전광역시 시험 조례안', '제1조(목적) 이 조례는 시험을 목적으로 한다.'];
  for (const lines of [
    [...head, '제2조 삭제 <2020. 1. 1.>', '제3조(지원) 시장은 다음 각 호를 지원할 수 있다.', '1. 교육', '2.', '3. 홍보', '제4조(시행규칙) 이 조례의 시행에 필요한 사항은 제3조와 제4조에 따라 규칙으로 정한다.', '부칙 이 조례는 공포한 날부터 시행한다.'],
    [...head, '제2조 시장은 시험을 할 수 있다.', '부칙(제정 2026. . .)', '이 조례는 공포한 날부터 시행하되, 제2조는 2027년 1월 1일부터 적용한다.'],
  ]) {
    const d = read(lines);
    const errs = (await checkEnactment(d, REFS, { verifyCitations: false })).issues.filter((x) => x.level === 'error');
    assert.deepEqual(errs, [], lines.join(' / '));
  }
  const del = read([...head, '제2조 삭제', '제3조(시행규칙) 이 조례의 시행에 필요한 사항은 규칙으로 정한다.', '부칙', '이 조례는 2020. 1. 1.부터 시행한다.']);
  assert.deepEqual(del.articles.map((a) => [a.jo, !!a.deleted]), [[1, false], [2, true], [3, false]]);
  const c = await checkEnactment(del, REFS, { verifyCitations: false });
  assert.equal(c.summary.articles, 2);
  assert.ok(c.issues.some((x) => x.title === '시행일이 이미 지났습니다'));
  const ho = (await checkEnactment(read([...head, '제2조(지원) 시장은 다음 각 호를 지원한다.', '1. 교육', '3. 홍보', '부칙', '이 조례는 공포한 날부터 시행한다.']), REFS, { verifyCitations: false })).issues;
  assert.ok(ho.some((x) => x.title === '호 번호가 이어지지 않습니다' && x.detail === '제2호가 빠짐'), JSON.stringify(ho));
  // 36차 1-1~1-5: 본문 줄이 “제3조 제1항에 따라”·“부칙 제2조의 개정규정은”으로 시작해도 조·부칙 머리로 읽지 않음, 범위 삭제, 삭제한 조 인용, 번호 건너뛴 옛 꼴 조
  const A2 = '제2조(정의) 이 조례에서 “시험”이란 검사를 말한다.', END = ['부칙', '이 조례는 공포한 날부터 시행한다.'];
  const ref = read([...head, A2, '제3조 제1항에 따라 시장이 정한 기준은 공고한다.', '제3조(기준) ① 시장은 기준을 정한다.', '부칙 제2조의 개정규정은 2027년 1월 1일 이후 신청분부터 적용한다.', '제4조(시행규칙) 이 조례의 시행에 필요한 사항은 규칙으로 정한다.', ...END]);
  assert.deepEqual(ref.articles.map((a) => a.jo), [1, 2, 3, 4]);
  assert.deepEqual((await checkEnactment(ref, REFS, { verifyCitations: false })).issues.filter((x) => x.level === 'error'), []);
  const range = read([...head, A2, '제3조부터 제5조까지 삭제', '제6조(기준) 제4조에 따른 기준은 시장이 정한다.', ...END]);
  const ri = (await checkEnactment(range, REFS, { verifyCitations: false })).issues;
  assert.ok(!ri.some((x) => x.level === 'error') && ri.some((x) => x.title === '삭제한 조(제4조)를 가리킵니다'), JSON.stringify(ri));
  const skip = (await checkEnactment(read([...head, A2, '제4조 시장은 시험을 할 수 있다.', '제5조(시행규칙) 이 조례의 시행에 필요한 사항은 규칙으로 정한다.', ...END]), REFS, { verifyCitations: false })).issues;
  assert.ok(skip.some((x) => x.title === '조 번호가 이어지지 않습니다' && /제3조가 없음/.test(x.detail)), JSON.stringify(skip));
  // 37차 1-1~1-3: 제목 없는 옛 꼴만으로 된 안, 되돌린 줄은 삭제 아닌 앞 조로, 가지조 범위 삭제
  const oldForm = read(['대전광역시 시험 조례안', '제1조 이 조례는 시험을 목적으로 한다.', '제2조 시장은 시험을 할 수 있다.', ...END]);
  assert.deepEqual(oldForm.articles.map((a) => [a.jo, a.title]), [[1, ''], [2, '']]);
  const oi = (await checkEnactment({ ...oldForm, source: 'file' }, REFS, { verifyCitations: false })).issues;
  assert.ok(!oi.some((x) => x.level === 'error') && oi.some((x) => x.title === '조 제목이 없습니다' && /제1조·제2조/.test(x.detail)), JSON.stringify(oi));
  const back = read([...head, A2, '제3조 삭제', '제4조 시장은 기준을 정한다.', '제4조(기준) 시장은 기준을 공고한다.', '제5조의2부터 제5조의4까지 삭제', ...END]);
  assert.match(back.articles.find((a) => a.jo === 2).text, /제4조 시장은 기준을 정한다/);
  assert.deepEqual(back.articles.filter((a) => a.deleted).map((a) => `${a.jo}-${a.joSub}`), ['3-0', '5-2', '5-3', '5-4']);
  // 38·39차 1-1: 위원회를 “둔다” + 다른 위원회가 “대신한다”(단정)면 확인, “다만 … 대신할 수 있다”(조건부·임의)는 흔한 꼴이라 뜨지 않음
  const committee = async (t) => (await checkEnactment(read([...head, `제2조(위원회) ① 시험을 심의하기 위하여 대전광역시 시험위원회(이하 “위원회”라 한다)를 둔다. ${t}`, ...END]), REFS, { verifyCitations: false })).issues.some((x) => /위원회를 두면서/.test(x.title));
  assert.equal(await committee('② 위원회의 기능은 다른 조례에 따라 설치된 위원회가 대신한다.'), true);
  assert.equal(await committee('다만, 기능이 유사한 다른 위원회가 그 기능을 대신할 수 있다.'), false);
  assert.equal(await committee('② 다른 위원회가 그 기능을 대신하는 경우에는 그 위원회가 대신한다.'), false);
  // 40차 1-1: 다른 단정 꼴도
  assert.equal(await committee('② 위원회의 기능은 대전광역시 에너지위원회가 수행한다.'), true);
  assert.equal(await committee('② 위원회의 심의는 대전광역시 에너지위원회의 심의로 갈음한다.'), true);
});

test('점검: 앞서 인용한 조를 받는 “같은 조 제3항”은 이 조의 항이 아님 — 충청북도 노후계획도시 예시 제13조', async () => {
  const d = draft([
    { title: '목적', text: '이 조례는 「평생교육법」 제16조에 따라 필요한 사항을 규정함을 목적으로 한다.' },
    { title: '통보', text: '① 시장은 「평생교육법 시행령」 제24조제2항에 따라 결정한 경우에는 같은 조 제3항에 따라 통보하여야 한다.\n② 시장은 같은 조 제3항의 사항을 공개한다.' },
  ]);
  const { issues } = await checkEnactment(d, REFS, { verifyCitations: false });
  // ①은 시행령 제24조제3항 — 경고 없음. ②는 앞에 인용한 조가 없는 문장이라 이 조의 제3항으로 읽어 경고
  assert.equal(issues.filter((x) => /없는 제3항/.test(x.title)).length, 1);
});

test('제정: 메모를 조로 쓴 답(“NOTES”)은 조에서 뺀다 — 젬마 10. 27. 실측 제정 1', async () => {
  const { tidyArticles } = await import('../src/enact/draft.js');
  const t = tidyArticles([
    { title: '목적', text: '이 조례는 …을 목적으로 한다.', basis: [] },
    { title: 'NOTES', text: '확인 필요: 예산 규모', basis: [] },
    { title: '확인 사항', text: '…', basis: [] },
  ]);
  assert.deepEqual(t.map((a) => a.title), ['목적']);
});

test('점검: 법률이 대통령령에 맡긴 “동의자 수 산정 방법”을 조례가 정하면 확인할 것 — 충청북도 노후계획도시 예시 제13조② (25차 1-1)', async () => {
  const { reservedToDecree } = await import('../src/enact/check.js');
  const law = [
    { label: '제18조의4', text: '④ 제1항 및 제2항에 따른 토지등소유자의 동의자 수 산정 방법ㆍ절차 및 제1항에 따른 전자서명동의서의 본인확인 방법 등에 필요한 사항은 대통령령으로 정한다.' },
    { label: '제20조', text: '④ 제1항 및 제2항에 따른 총괄사업관리자의 지정 방법 및 업무 범위, 제3항에 따른 지정 제안의 절차 및 방법 등에 필요한 사항은 대통령령으로 정한다.' },
  ];
  // 셈의 방식(“동의자 수 산정”)만 — “지정 방법”“업무 범위”처럼 조례가 흔히 쓰는 말은 아니다
  assert.deepEqual(reservedToDecree(law).map(([, x]) => x), ['동의자 수 산정']);
});

test('점검: 대통령령 사항 — 이 법 시행령을 따른 문장(“같은 법 시행령”·줄인 제명)은 괜찮고, “동의자 수는 … 산정한다”는 잡는다 (26차 1-1·1-2)', async () => {
  process.env.LAW_OFFLINE = '1';
  const L = '노후계획도시 정비 및 지원에 관한 특별법';
  const warn = async (t) => {
    const draft = { articles: [{ jo: 1, title: '목적', text: `「${L}」 제18조의4에 따른 총괄사업관리자 지정 제안에 관한 사항을 정한다.` }, { jo: 2, title: '동의', text: t }] };
    const c = await checkEnactment(draft, { laws: [{ name: L, provisions: [] }], similar: [] }, { verifyCitations: true });
    return c.issues.some((x) => /대통령령에 맡긴/.test(x.title));
  };
  assert.equal(await warn('동의자 수 산정 방법은 같은 법 시행령 제21조의4에 따른다.'), false);
  assert.equal(await warn('동의자 수 산정 방법은 「노후계획도시특별법 시행령」 제21조의4에 따른다.'), false);
  assert.equal(await warn('토지등소유자의 동의자 수는 「도시 및 주거환경정비법 시행령」 제33조에 따라 산정한다.'), true);
  // “같은 법”이 앞서 인용한 다른 법(도정법)이면 이 법의 시행령이 아니다
  assert.equal(await warn('「도시 및 주거환경정비법」 제36조를 참고하되, 동의자 수 산정 방법은 같은 법 시행령 제33조에 따른다.'), true);
});
