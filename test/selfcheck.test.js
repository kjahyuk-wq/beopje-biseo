// 필수 위임조례 자가진단 — 대전 법무담당관-2411(2026. 10. 24.) 체크리스트의 위반사례로 확인 (결선 뒤 2026. 11. 26.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selfCheck, coreName } from '../src/enact/selfcheck.js';

const CARE = '의료ㆍ요양 등 지역 돌봄의 통합지원에 관한 법률';
const NATURE = '자연유산의 보존 및 활용에 관한 법률';
const refs = {
  home: '대전광역시',
  laws: [
    { name: CARE, provisions: [{ label: '제20조', title: '통합지원협의체',
      text: '① 시ㆍ도지사 및 시장ㆍ군수ㆍ구청장은 관할구역 내에서 통합지원의 원활한 추진과 통합지원ㆍ관련기관 등과의 연계ㆍ협력을 강화하기 위하여 통합지원협의체를 둔다.\n② (생략)\n③ 제1항 및 제2항에 규정된 사항 외에 통합지원협의체 구성 및 운영 등에 필요한 사항은 조례로 정한다.',
      delegation: ['③ 제1항 및 제2항에 규정된 사항 외에 통합지원협의체 구성 및 운영 등에 필요한 사항은 조례로 정한다.'] }] },
    { name: NATURE, provisions: [{ label: '제41조', title: '보호물 또는 보호구역의 지정',
      text: '① 시ㆍ도지사는 제40조에 따른 지정을 할 때 자연유산의 보호를 위하여 특히 필요하면 이를 위한 보호물 또는 보호구역을 지정할 수 있다.\n④ 제1항부터 제3항까지에 따른 지정, 조정 및 적정성 검토 등에 필요한 사항은 시ㆍ도 조례로 정한다.',
      delegation: ['④ 제1항부터 제3항까지에 따른 지정, 조정 및 적정성 검토 등에 필요한 사항은 시ㆍ도 조례로 정한다.'] }] },
  ],
};
const bad = {
  title: '대전광역시 지역 돌봄 통합지원에 관한 조례',
  articles: [
    { jo: 1, title: '목적', text: '이 조례는 노쇠, 장애 등으로 어려움을 겪는 사람이 건강한 생활을 영위할 수 있도록 돌봄 지원에 필요한 사항을 규정함을 목적으로 한다.' },
    { jo: 5, title: '협의체', text: '① 시장은 「의료ㆍ요양 등 지역 돌봄의 통합지원에 관한 법률」 제20조에 따라 대전광역시 돌봄협의체를 둘 수 있다.\n② 협의체의 기능은 대전광역시 사회보장위원회가 대신한다.' },
    { jo: 6, title: '보호구역', text: '④ 제1항부터 제3항까지에 따른 지정, 조정 및 적정성 검토 등에 필요한 사항은 규칙으로 정한다.' },
    { jo: 7, title: '시행규칙', text: '이 조례의 시행에 필요한 사항은 규칙으로 정한다.' },
  ],
};
const good = {
  title: '대전광역시 지역 돌봄 통합지원에 관한 조례',
  articles: [
    { jo: 1, title: '목적', text: '이 조례는 「의료ㆍ요양 등 지역 돌봄의 통합지원에 관한 법률」(이하 “법”이라 한다)에서 위임된 사항과 그 시행에 필요한 사항을 규정함을 목적으로 한다.' },
    { jo: 5, title: '통합지원협의체', text: '① 시장은 법 제20조에 따라 대전광역시 통합지원협의체(이하 “협의체”라 한다)를 둔다.\n② 협의체는 위원장 1명을 포함한 20명 이내의 위원으로 구성한다.' },
    { jo: 9, title: '시행규칙', text: '이 조례의 시행에 필요한 사항은 규칙으로 정한다.' },
  ],
};
const item = (r, no) => r.items.find((x) => x.no === no);

test('위반사례 조례안 — 1·3·6·7-1·7-2번을 짚고, 이 조례 시행 위임(제7조)은 재위임으로 보지 않음', () => {
  const r = selfCheck(bad, refs);
  assert.equal(item(r, '1').answer, 'N', '목적 조에 위임근거 없음');
  assert.equal(item(r, '2').answer, 'Y', '조례로 정함');
  assert.equal(item(r, '3').answer, 'Y');
  assert.deepEqual(item(r, '3').found.map((f) => f.article), ['제6조(보호구역)']);
  assert.equal(item(r, '6').answer, 'Y', '법은 “둔다”, 조례는 “둘 수 있다”');
  assert.equal(item(r, '7-1').answer, 'Y', '법령 근거 없이 사회보장위원회가 대신');
  assert.equal(item(r, '7-2').answer, 'Y', '“통합지원협의체”가 아니라 “돌봄협의체”');
  assert.match(item(r, '7-2').found[0].detail, /통합지원협의체/);
  assert.equal(item(r, '4').answer, null, '4·5번은 담당자 판단');
  assert.equal(item(r, '5').answer, null);
  assert.equal(item(r, '1').ok, false);
  assert.equal(item(r, '3').ok, false);
});

test('바르게 쓴 조례안 — 1·2번 Y, 3·6·7번 N (모두 적합)', () => {
  const r = selfCheck(good, refs);
  for (const no of ['1', '2', '3', '6', '7-1', '7-2']) assert.equal(item(r, no).ok, true, `${no}번: ${JSON.stringify(item(r, no))}`);
});

test('규칙(안)으로 조례 위임사항을 정하면 2번 N', () => {
  const r = selfCheck({ ...good, title: '대전광역시 지역 돌봄 통합지원에 관한 규칙' }, refs);
  assert.equal(item(r, '2').answer, 'N');
  assert.equal(r.kind, '규칙');
});

test('상위법에 조례 위임 조항이 없으면 판정하지 않고 담당자 확인(null)', () => {
  const r = selfCheck(good, { home: '대전광역시', laws: [] });
  for (const x of r.items) assert.equal(x.answer, null, x.no);
});

test('법령 문장을 지역 이름만 바꿔 옮기면 4번 후보로 보여 줌 (판정은 담당자)', () => {
  const copy = { ...good, articles: [...good.articles, { jo: 6, title: '보호구역', text: '① 시장은 제40조에 따른 지정을 할 때 자연유산의 보호를 위하여 특히 필요하면 이를 위한 보호물 또는 보호구역을 지정할 수 있다.' }] };
  const r = selfCheck(copy, refs);
  assert.equal(item(r, '4').found.length, 1);
  assert.equal(item(r, '4').answer, null);
});

test('위원회 이름 비교는 지역 이름·단위 말을 떼고', () => {
  assert.equal(coreName('시ㆍ도자연유산위원회'), '자연유산위원회');
  assert.equal(coreName('대전광역시 통합지원협의체'), '통합지원협의체');
});

test('체크리스트 한글 서식 — 판정한 쪽만 ■, 담당자 확인 항목은 빈칸 그대로', async () => {
  const { fillSelfCheckForm } = await import('../src/hwpx/selfcheck-form.js');
  const { readHwpx } = await import('../src/hwpx/package.js');
  const os = await import('node:os'), path = await import('node:path'), fs = await import('node:fs');
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'selfck-')), 'a.hwpx');
  fillSelfCheckForm(out, selfCheck(bad, refs), { date: '2026. 11. 26.' });
  const xml = readHwpx(out).get('Contents/section0.xml');
  const marks = [...xml.matchAll(/<hp:t>([□■])<\/hp:t>/g)].map((m) => m[1]).join('');
  // 1N 2Y 3Y 4- 5- 6Y 7-1Y 7-2Y (Y·N 순서)
  assert.equal(marks, '□■■□■□□□□□■□■□■□');
  assert.match(xml, /대전광역시 지역 돌봄 통합지원에 관한 조례안」 자동 점검\(2026\. 11\. 26\.\)/);
});

// 지금 자치법규 전체에 돌려 보고 다듬은 것 (대전 880건, 11. 26.)
const FUND = '지방자치단체 기금관리기본법';
const fundRefs = { home: '대전광역시', laws: [{ name: FUND, provisions: [{ label: '제13조', title: '기금운용심의위원회',
  text: '① 지방자치단체는 기금의 관리ㆍ운용에 관한 중요한 사항을 심의하기 위하여 기금별로 기금운용심의위원회(이하 "심의위원회"라 한다)를 설치ㆍ운영하여야 한다. 다만, 기금을 효율적으로 운용하기 위하여 필요한 경우에는 심의위원회를 통합하여 설치ㆍ운영할 수 있다.\n③ 심의위원회의 구성과 운영에 필요한 사항은 대통령령으로 정하는 바에 따라 지방자치단체의 조례로 정한다.',
  delegation: ['③ 심의위원회의 구성과 운영에 필요한 사항은 대통령령으로 정하는 바에 따라 지방자치단체의 조례로 정한다.'] }] }] };
const fundOrd = (extra = []) => ({ title: '대전광역시 재난관리기금 조례', articles: [
  { jo: 1, title: '목적', text: `이 조례는 「${FUND}」 제13조에 따라 재난관리기금의 운용에 필요한 사항을 규정함을 목적으로 한다.` },
  { jo: 5, title: '기금운용심의위원회', text: `① 「${FUND}」 제13조제1항에 따라 대전광역시 재난관리기금운용심의위원회를 둔다.\n② 대전광역시 재난관리기금운용심의위원회의 기능은 대전광역시 통합재정안정화기금운용심의위원회에서 대행한다.` },
  ...extra] });

test('법이 같은 종류끼리 통합을 허용하면(기금운용심의위원회) 다른 기금위원회의 대행은 적법 — 7-1 아님', () => {
  const r = selfCheck(fundOrd(), fundRefs);
  assert.equal(item(r, '7-1').answer, 'N');
  assert.equal(item(r, '1').answer, 'Y', '“「법」 제13조에 따라”도 위임근거 명시');
});

test('하부 위원회(분과·소·실무)는 위원회 명칭(7-2)·임의규정(6)으로 보지 않음, 흔한 말 겹침은 재위임(3)이 아님', () => {
  const r = selfCheck(fundOrd([{ jo: 6, title: '분과위원회', text: `① 위원회에 분과위원회를 둘 수 있다.\n② 분과위원회의 구성과 운영에 필요한 사항은 규칙으로 정한다.` }]), fundRefs);
  assert.equal(item(r, '7-2').answer, 'N');
  assert.equal(item(r, '6').answer, 'N');
  assert.deepEqual(item(r, '3').found.map((f) => f.article), []);
});

test('조례의 시행규칙·제명과 다른 일의 위임을 인용한 규칙은 2번을 판정하지 않음', () => {
  assert.equal(item(selfCheck({ ...fundOrd(), title: '대전광역시 재난관리기금 조례 시행규칙' }, fundRefs), '2').answer, null);
  assert.equal(item(selfCheck({ ...fundOrd(), title: '대전광역시 소청심사위원회 운영규칙' }, fundRefs), '2').answer, null);
});

test('지금 자치법규 전체 — 후보 목록 보고서', async () => {
  const { renderSelfCheckAll } = await import('../src/enact/selfcheck-all.js');
  const html = renderSelfCheckAll({ date: '2026-11-26', org: '대전광역시', total: 880, delegated: 267, counts: { 3: 1 }, errors: [],
    ordinances: [{ name: '대전광역시 시험 조례', link: 'https://www.law.go.kr/x', items: [{ no: '3', title: '포괄적 재위임 금지', answer: 'Y', found: [{ article: '제6조', detail: '“…규칙으로 정한다.”' }] }] }] });
  assert.match(html, /880건/);
  assert.match(html, /3\. 포괄적 재위임 금지 <b>1<\/b>/);
  assert.match(html, /대전광역시 시험 조례/);
});

test('서식 위반사례 6번 — 이름 없이 “위원회를 설치ㆍ운영할 수 있다”만 써도 법이 정한 위원회의 일(처우개선)과 같은 문장이면 잡음', () => {
  const LAW = '사회복지사 등의 처우 및 지위 향상을 위한 법률';
  const r = selfCheck({ title: '○○군 사회복지사 등의 처우 및 지위 향상에 관한 조례', articles: [
    { jo: 1, title: '목적', text: `이 조례는 「${LAW}」에서 위임된 사항을 규정함을 목적으로 한다.` },
    { jo: 10, title: '위원회의 설치', text: '군수는 사회복지사 등의 처우 개선을 위하여 「○○군 각종 위원회 구성 및 운영 조례」에 따라 위원회를 설치ㆍ운영할 수 있다.' },
  ] }, { home: '대전광역시', laws: [{ name: LAW, provisions: [{ label: '제3조의2', title: '처우개선위원회',
    text: '① 사회복지사 등의 처우개선 등에 관한 사항을 심의하기 위하여 보건복지부와 특별시ㆍ광역시ㆍ특별자치시ㆍ도ㆍ특별자치도(이하 “시ㆍ도”라 한다) 및 시ㆍ군ㆍ구(자치구를 말한다. 이하 같다)에 각각 처우개선위원회를 둔다.\n④ 위원회의 구성ㆍ운영 등에 필요한 사항은 조례로 정한다.',
    delegation: ['④ 위원회의 구성ㆍ운영 등에 필요한 사항은 조례로 정한다.'] }] }] });
  assert.equal(item(r, '6').answer, 'Y');
  assert.deepEqual(item(r, '6').found.map((f) => f.article), ['제10조(위원회의 설치)']);
});

test('서식 위반사례 7-2번 — 법의 “지역문화협력위원회”가 할 일(지역문화의 진흥)을 다른 이름의 위원회에 맡김', () => {
  const LAW = '지역문화진흥법';
  const r = selfCheck({ title: '○○시 문화도시 기본 조례', articles: [
    { jo: 1, title: '목적', text: `이 조례는 「${LAW}」에 따라 문화도시 조성에 필요한 사항을 규정함을 목적으로 한다.` },
    { jo: 15, title: '○○시 문화도시위원회의 설치 및 기능', text: '① 시장은 민간과 협력체계를 구축하여 문화도시 구현, 문화예술진흥, 역사문화유산의 보존 및 관리, 지역문화의 진흥 등을 추진하기 위하여 ○○시 문화도시위원회(이하 "위원회"이라 한다)를 설치ㆍ운영해야 한다.' },
  ] }, { home: '대전광역시', laws: [{ name: LAW, provisions: [{ label: '제6조의2', title: '지역문화협력위원회의 설치ㆍ운영 등',
    text: '① 지역문화의 진흥에 관한 사항을 심의하기 위하여 문화체육관광부장관 소속으로 지역문화협력위원회(이하 “협력위원회”라 한다)를 두고, 특별시ㆍ통합특별시ㆍ광역시ㆍ특별자치시ㆍ도 및 특별자치도(이하 “시ㆍ도”라 한다)에 시ㆍ도 지역문화협력위원회(이하 “시ㆍ도 협력위원회”라 한다)를 둔다.\n⑤ 시ㆍ도 협력위원회의 구성ㆍ운영 등에 필요한 사항은 조례로 정한다.',
    delegation: ['⑤ 시ㆍ도 협력위원회의 구성ㆍ운영 등에 필요한 사항은 조례로 정한다.'] }] }] });
  assert.equal(item(r, '7-2').answer, 'Y');
  assert.match(item(r, '7-2').found[0].detail, /문화도시위원회/);
});

test('후보 목록 보고서 — 판정 문장을 “무엇이 문제인지 / 조례 문장 / 법령 문장 / 이렇게 하세요”로 나눠 보여 주되 글자는 빠뜨리지 않음', async () => {
  const { splitDetail, renderSelfCheckAll } = await import('../src/enact/selfcheck-all.js');
  const one = splitDetail('목적 조에 「지방공기업법」 이름이 없습니다 — “이 조례는 「지방공기업법」에서 위임된 사항과 그 시행에 필요한 사항을 규정함을 목적으로 한다”처럼 밝히세요.');
  assert.deepEqual(one, { main: '목적 조에 「지방공기업법」 이름이 없습니다', quote: '', lawQuote: '', how: '“이 조례는 「지방공기업법」에서 위임된 사항과 그 시행에 필요한 사항을 규정함을 목적으로 한다”처럼 밝히세요.' });
  const two = splitDetail('상위법(「가법」 제3조)이 조례로 정하라고 합니다: “③ 필요한 사항은 조례로 정한다.” — 규칙이 아니라 조례로 정해야 합니다.');
  assert.deepEqual(two, { main: '상위법(「가법」 제3조)이 조례로 정하라고 합니다', quote: '', lawQuote: '“③ 필요한 사항은 조례로 정한다.”', how: '규칙이 아니라 조례로 정해야 합니다.' });
  const four = splitDetail('“시장은 계획을 세운다.” — 상위법(「가법」 제5조)과 같은 문장입니다. 상위법을 옮겨 적기만 했으면 “「가법」 제5조에 따른 …”으로 인용하거나 빼세요.');
  assert.deepEqual(four, { main: '상위법(「가법」 제5조)과 같은 문장입니다.', quote: '“시장은 계획을 세운다.”', lawQuote: '', how: '상위법을 옮겨 적기만 했으면 “「가법」 제5조에 따른 …”으로 인용하거나 빼세요.' });
  const six = splitDetail('“위원회를 둘 수 있다.” — 상위법(「가법」 제7조)은 “나위원회”를 두거나 세우라고 못 박았는데(강행규정) 조례는 “할 수 있다”(임의규정)로 썼습니다.');
  assert.equal(six.how, ''); assert.equal(six.quote, '“위원회를 둘 수 있다.”');
  assert.deepEqual(splitDetail(''), { main: '', quote: '', lawQuote: '', how: '' });
  // 보고서에 조각이 모두 실린다
  const html = renderSelfCheckAll({ date: '2026-11-26', org: '대전광역시', total: 880, delegated: 267, counts: { 4: 1 }, errors: [],
    ordinances: [{ name: '대전광역시 시험 조례', link: '', items: [{ no: '4', title: '단순 재기재 금지', answer: 'Y', found: [{ article: '제5조(계획)', detail: '“시장은 계획을 세운다.” — 상위법(「가법」 제5조)과 같은 문장입니다. 상위법을 옮겨 적기만 했으면 “「가법」 제5조에 따른 …”으로 인용하거나 빼세요.' }] }] }] });
  for (const part of [four.main, four.quote, four.how, '이렇게 하세요', '조례 문장', '제5조', '(계획)']) assert.ok(html.includes(part), part);
});
