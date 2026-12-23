// 초안 검사 — 부서 초안·의원 발의안을 만들지 않고 제정안 점검 규칙으로 검사 (enact/inspect.js)
// 예시 파일(examples/초안검사_지역돌봄통합지원조례안.hwpx)은 법제처 저장본으로 읽으므로 LAW_OFFLINE을 api.js보다 먼저 정한다
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { ROOT } = await import('../src/config.js');
const { draftFromBlocks, runDraftCheck } = await import('../src/enact/inspect.js');
const { resolveHome } = await import('../src/home.js');

const para = (text) => ({ type: 'para', text });

test('조례안 읽기: 의안 앞장·장 제목은 건너뛰고 제명·조문·호·부칙을 나눈다', () => {
  const d = draftFromBlocks([
    { type: 'table', rows: [[['의안번호'], ['제   호']]] },
    para('제정이유'), para('제1조에 따라 …'),
    para('○○시 청년 지원 조례안'),
    para('제1장 총칙'),
    para('제1조(목적) 이 조례는 청년 지원에 필요한 사항을 규정함을 목적으로 한다.'),
    para('제2조(정의) 이 조례에서 사용하는 용어의 뜻은 다음과 같다.'),
    para('1. “청년”이란 19세 이상 39세 이하인 사람을 말한다.'),
    para('제2조의2(책무) ① 시장은 청년 정책을 마련하여야 한다.'),
    para('부      칙'),
    para('이 조례는 공포한 날부터 시행한다.'),
  ]);
  assert.equal(d.title, '○○시 청년 지원 조례');
  assert.deepEqual(d.articles.map((a) => `${a.jo}-${a.joSub} ${a.title}`), ['1-0 목적', '2-0 정의', '2-2 책무']);
  assert.match(d.articles[1].text, /\n1\. “청년”/);
  assert.deepEqual(d.addenda, ['이 조례는 공포한 날부터 시행한다.']);
});

test('조례안이 아니면 알기 쉬운 말로 거절', () => {
  assert.throws(() => draftFromBlocks([para('검토의견서'), para('1. 의견 없음')]), /제1조\(목적\)/);
  assert.throws(() => draftFromBlocks([para('제1조(목적) 이 조례는 …')]), /제명/);
});

test('예시 초안: 넣어 둔 고칠 곳 7개를 모두 찾는다 (키 없이)', async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inspect-'));
  const r = await runDraftCheck({ file: path.join(ROOT, 'examples', '초안검사_지역돌봄통합지원조례안.hwpx'), outDir, home: resolveHome('대전광역시') });
  const got = r.check.issues.filter((x) => x.level !== 'info').map((x) => `${x.level} ${x.article?.match(/제\d+조/)?.[0]} ${x.title}`);
  const LAW = '「의료ㆍ요양 등 지역 돌봄의 통합지원에 관한 법률」';
  for (const re of [/^error 제4조 항 번호/, /^error 제7조 없는 조\(제15조\)/, /^error 제11조 조례로 정하는 과태료는 1천만원 이하/, /^warn 제8조 주민 등에게 의무/, /^error 제10조 「대전광역시 행정사무의 민간위탁 조례」를 찾지 못했습니다/, new RegExp(`^warn 제9조 ${LAW} 제45조가 현행 법령에 없습니다`), new RegExp(`^warn 제2조 “통합지원 대상자”의 정의가 상위법\\(${LAW} 제2조\\)과 다릅니다 .*대상자”로 쓰세요`)]) {
    assert.ok(got.some((g) => re.test(g)), `${re} 없음 — ${got.join(' / ')}`);
  }
  assert.equal(got.length, 7);
  // 위임조례안이라 필수 위임조례 자가진단도 판정한다 — 1번 N(위임근거 없음), 2번 Y, 3·6·7-1·7-2번 Y(고칠 것), 4번 후보 1건
  const ans = Object.fromEntries(r.self.items.map((x) => [x.no, x.answer]));
  assert.deepEqual(ans, { 1: 'N', 2: 'Y', 3: 'Y', 4: null, 5: null, 6: 'Y', '7-1': 'Y', '7-2': 'Y' });
  assert.deepEqual(r.self.items.find((x) => x.no === '4').found.map((f) => f.article), ['제4조(지역계획)']);
  assert.ok(fs.existsSync(r.files.checklist));
  const html = fs.readFileSync(r.files.html, 'utf8');
  assert.match(html, /초안 검사/);
  assert.doesNotMatch(html, /제정 이유 · 주요내용/);
});

test('조 제목 안에 괄호가 또 있어도 제목을 끝까지 읽는다 (단양군 군계획 조례 제47조, 충주시 도시계획 조례 제46조의 꼴)', () => {
  const d = draftFromBlocks([para('○○군 군계획 조례안'), para('제1조(중요시설물 보호지구(공용)의 건축제한) 영 제76조에 따라 다음 건축물을 건축할 수 없다.'), para('제2조(특정용도(학교 제한지구) 영 제76조에 따른다.'), para('부칙'), para('이 조례는 공포한 날부터 시행한다.')]);
  assert.deepEqual(d.articles.map((a) => [a.title, a.text.slice(0, 6)]), [['중요시설물 보호지구(공용)의 건축제한', '영 제76조'], ['특정용도(학교 제한지구', '영 제76조']]);
});

test('반각 낫표(｢ ｣)로 쓴 법령도 인용으로 읽는다 — 이 안의 없는 조로 세지 않게 (충청북도 공동주택 관리 조례 제2조의 꼴)', async () => {
  const { checkEnactment } = await import('../src/enact/check.js');
  const d = draftFromBlocks([para('○○도 공동주택 관리 조례안'), para('제1조(목적) 이 조례는 ｢공동주택관리법｣ 제85조에 따라 필요한 사항을 규정함을 목적으로 한다.'), para('부칙'), para('이 조례는 공포한 날부터 시행한다.')]);
  assert.match(d.articles[0].text, /「공동주택관리법」 제85조/);
  const c = await checkEnactment({ ...d, articles: d.articles.map((a) => ({ ...a, basis: [] })) }, { laws: [], similar: [], home: '충청북도' }, { verifyCitations: false });
  assert.deepEqual(c.issues.filter((x) => /없는 조/.test(x.title)), []);
});
