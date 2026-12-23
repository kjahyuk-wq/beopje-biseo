// 옛 중앙부처 이름(건강검진 용어·충돌 묶음, kind 'ministry') — 대전·충남 등의 실제 조문 문장으로 확인한다(법제처 조회 없음)
// 문장은 2026. 11. 법제처 자치법규 본문에서 따온 것이다. 정확도측정_2026-11 재현율 조사에서 놓친 9곳(잡을 8곳 + 정상 인용 1곳)을 모두 담았다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems } from './_report.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadMinistries, ministryRefsOf, ministryHits, ministryEdits, refineMinistries } from '../src/checkup/ministries.js';
import { citedLaws } from '../src/impact/citations.js';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { termsCollector, termCount, loadTerms } from '../src/checkup/terms.js';
import { ministryFixes, planCheckupFixes, editsFor, reasonFor, cautionOf, KIND_LABEL } from '../src/checkup/fix.js';
import { bulkDoc } from '../src/checkup/bulk.js';
import { renderCheckupReport } from '../src/report/checkup-html.js';
import { resolveHome } from '../src/home.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TABLE = loadMinistries();
const art = (jo, title, body) => ({ label: `제${jo}조`, title, text: `제${jo}조(${title}) ${body}` });
const ord = (articles, name = '대전광역시 시험 조례') => ({ name, mst: `m${name.length}${articles.length}`, link: 'https://example.test/x', articles, kind: /규칙$/.test(name) ? '규칙' : '조례' });
const refs = (body, prefixes = []) => ministryRefsOf(ord([art(2, '시험', body)]), TABLE, prefixes);
const one = (body) => { const r = refs(body); assert.equal(r.length, 1, `한 곳이어야: ${body} → ${JSON.stringify(r.map((x) => x.cite))}`); return r[0]; };
const none = (body, why) => assert.deepEqual(refs(body).map((x) => x.cite), [], why ?? body);

test('부처 개편 이력 표(config/ministries.json): 항목마다 옛 이름·지금 이름·개편일·근거가 있고, 지금도 쓰는 이름은 옛 이름이 아니다', () => {
  assert.ok(TABLE.length >= 25);
  for (const m of TABLE) {
    assert.match(m.old, /^[가-힣]{2,}(?:부|처|청)$/);
    assert.ok(m.new.length >= 1 && m.new.every((n) => /(?:부|처|청)$/.test(n)), m.old);
    assert.match(m.date, /^\d{4}-\d{2}-\d{2}$/, m.old);
    assert.match(m.basis, /정부조직법 \d{4}\. \d{1,2}\. \d{1,2}\./, `${m.old} — 근거에 정부조직법 개정일`);
    // 하나로 이어진 개편은 지금 이름이 하나
    if (m.single) assert.equal(m.new.length, 1, m.old);
  }
  const old = new Set(TABLE.map((m) => m.old));
  // 지금 이름(2025. 10. 1. · 2026. 1. 2. 개편 뒤)과 없어졌다가 다시 생긴 이름은 옛 이름 목록에 없어야 한다
  for (const now of ['행정안전부', '보건복지부', '해양수산부', '해양경찰청', '재정경제부', '기획예산처', '고용노동부', '성평등가족부', '기후에너지환경부', '산업통상부', '국가데이터처', '지식재산처', '국가유산청', '과학기술정보통신부', '국토교통부', '교육부']) assert.ok(!old.has(now), now);
  // 지금 이름으로 적은 new가 다시 옛 이름이면 안 된다(두 번 바뀐 이름은 끝 이름으로)
  for (const m of TABLE) for (const n of m.new) assert.ok(!old.has(n), `${m.old} → ${n}`);
  // 2025~2026 개편
  const by = Object.fromEntries(TABLE.map((m) => [m.old, m]));
  assert.deepEqual(by.여성가족부.new, ['성평등가족부']);
  assert.deepEqual(by.환경부.new, ['기후에너지환경부']);
  assert.deepEqual([by.기획재정부.single, by.기획재정부.date, by.기획재정부.new], [false, '2026-01-02', ['재정경제부', '기획예산처']]);
  assert.deepEqual([by.산업통상자원부.single, by.산업통상자원부.new], [false, ['산업통상부', '기후에너지환경부']]);
  assert.deepEqual([by.국민안전처.single, by.국민안전처.new], [false, ['행정안전부', '소방청', '해양경찰청']]);
});

test('잡을 것 — 재현율 조사에서 놓친 8곳: 하나로 이어진 개편은 “틀림”, 나뉜 개편은 “확인할 것”', () => {
  // 대전광역시 양성평등기본조례 시행규칙 제6조
  let x = one('저소득 한부모가족에 대한 직업훈련 및 생계비, 질병치료비, 주택임대지원금의 지원 대상은 여성가족부의 저소득 한부모가족 선정기준에 따른 한부모가족으로 하며 다음 각 호의 기준에 따라 지원한다.');
  assert.deepEqual([x.kind, x.cite, x.target, x.verdict], ['ministry', '여성가족부', '성평등가족부', 'sure']);
  assert.match(x.reason, /2025\. 10\. 1\. 정부조직 개편으로 없어진 이름이고 지금은 “성평등가족부”입니다/);
  // 대전광역시 외국인투자 지원조례 시행규칙 제2조 — 산업통상자원부는 산업통상부와 기후에너지환경부(에너지)로 나뉨
  x = one('다만, 제조업인 경우에는 「산업집적활성화 및 공장설립에 관한 법률」 제8조에 따라 산업통상자원부장관이 고시하는 업종별 기준공장면적률에 의한 공장입지기준 면적을 초과하여 지원할 수 없다.');
  assert.deepEqual([x.cite, x.target, x.verdict], ['산업통상자원부장관', '산업통상부 또는 기후에너지환경부', 'check']);
  assert.match(x.reason, /사무가 “산업통상부”·“기후에너지환경부”로 나뉘었습니다/);
  // 충청남도 공유재산 관리 조례 제32조
  x = one('지방자치단체의 재정자립 등에 상당한 기여를 하는 사업으로서 산업통상자원부장관이 외국인투자유치위원회의 심의를 거쳐 정하는 사업');
  assert.equal(x.verdict, 'check');
  // 대구광역시 수성구 건축물관리자의 제설 및 제빙에 관한 조례 제2조 — 부령
  x = one('보행자(유모차 및 행정자치부령으로 정하는 보행보조용 의자차를 포함한다, 이하 같다)의 통행에 사용되는 도로를 말한다.');
  assert.deepEqual([x.cite, x.target, x.verdict], ['행정자치부령', '행정안전부령', 'sure']);
  // 대구광역시 수성구 자율적 내부통제 운영에 관한 규칙 제9조·제19조·제21조 — “안전행정부 장관”처럼 띄어 쓴 것도
  x = one('구청장은 청백-e시스템의 예방행정 프로그램의 추가·변경·삭제가 필요한 경우 안전행정부 장관에게 수정을 요청하여야 한다.');
  assert.deepEqual([x.cite, x.target, x.verdict], ['안전행정부장관', '행정안전부장관', 'sure']);
  assert.match(x.reason, /인사혁신처/, '사무 일부가 간 곳을 알린다');
  assert.equal(one('구청장은 자율적 내부통제운영 결과에 대한 안전행정부의 확인·점검을 위한 자료제출 요구에 적극 응해야 한다.').target, '행정안전부');
  assert.equal(one('제도개선·지원 등이 필요할 경우 안전행정부장관에게 의견을 제출할 수 있다.').verdict, 'sure');
  // 함양군 여름철 물놀이 안전관리 조례 제22조 — 국민안전처는 셋으로 나뉨
  x = one('군수는 관할구역에서 물놀이 안전사고가 발생한 경우에 도지사 및 국민안전처장관에게 즉시 보고하여야 한다.');
  assert.deepEqual([x.cite, x.target, x.verdict], ['국민안전처장관', '행정안전부 또는 소방청 또는 해양경찰청', 'check']);
});

test('잡을 것 — 대전·충남의 다른 조문: 처장·청장은 지금 직위로, 한 조에 여러 곳은 한 건으로', () => {
  // 대전광역시 국가유공자 우선주차구역 설치 및 운영 조례 제5조 (두 곳)
  let x = one('① 우선주차구역을 이용하고자 하는 국가유공자는 국가보훈처장이 발행하는 신분증서 또는 확인서를 소지해야 한다.② 시장은 필요한 경우 우선주차구역 이용자에게 국가보훈처장이 발행하는 신분증서의 제시를 요구할 수 있다.');
  assert.deepEqual([x.cite, x.target, x.verdict], ['국가보훈처장', '국가보훈부장관', 'sure']);
  assert.match(x.reason, /이 조에 2곳/);
  // 대전광역시 지식재산 진흥조례 제18조
  assert.deepEqual([one('특별한 사유가 없으면 지체 없이 특허청장에게 특허출원을 하여야 한다.').target], ['지식재산처장']);
  // 충청남도 녹색제품 구매촉진 조례 제7조
  assert.equal(one('녹색제품 구매이행실적을 취합하여 매년 3월말까지 환경부장관에게 제출하여야 한다.').target, '기후에너지환경부장관');
  // 대전광역시 행정기구 및 정원 조례 시행규칙 제15조 — 직위 없이 쓴 이름
  assert.equal(one('2. 환경부 소관 국유재산 및 공유재산(하천, 구거 및 공유수면 점용) 관리 및 권리보전 조치').verdict, 'sure');
  // 충청남도 농어촌 주택사업 운용 및 관리 조례 제7조 — 기획재정부는 2026. 1. 2. 재정경제부·기획예산처로
  x = one('「공공자금관리기금법」 제10조에 따라 기획재정부장관이 정하는 이율중 혼합자금인 농촌주택자금의 전입금리');
  assert.deepEqual([x.target, x.verdict], ['재정경제부 또는 기획예산처', 'check']);
  assert.match(x.reason, /2026\. 1\. 2\./);
  // 여러 이름이 한 조에
  assert.deepEqual(refs('환경부, 국토해양부 및 문화재청장과 협의한다.').map((r) => `${r.cite}:${r.verdict}`).sort(), ['국토해양부:check', '문화재청장:sure', '환경부:sure']);
  // 중소기업청장 → 중소벤처기업부장관, 통계청 → 국가데이터처
  assert.equal(one('중소기업청장이 정하여 고시하는 기준').target, '중소벤처기업부장관');
  assert.equal(one('통계청장이 작성하는 인구 통계').target, '국가데이터처장');
});

test('거를 것 — 번호로 가리킨 옛 부령, 낫표 안, 다른 낱말 안, 옛 이름을 일부러 쓴 문장, 지난 일', () => {
  // 대전광역시 도시 및 주거환경정비 조례 제2조 — 재현율 조사 9곳 가운데 정상 인용 1곳
  none('1. “기존무허가건축물”이란 건설교통부령 제344호 부칙 제5조에 따른 1989년 1월 24일 당시의 무허가건축물을 말한다.');
  none('건설교통부고시 제2003-12호에 따른 기준', '번호로 가리킨 옛 고시');
  // 낫표 안 법령 제명 — 법령 인용 검진 몫
  none('「여성가족부와 그 소속기관 직제」에 따른다.');
  // 함양군 폐기물 관리에 관한 조례 제11조
  none('체계를 구축ㆍ운영하기 위하여「공동주택 재활용품 관리지침(환경부)」을 준수하도록 노력하여야 한다.');
  // 다른 낱말 안 — 충청남도 정보화 추진 조례 제5조, 충청남도 먹거리보장 기본 조례 제5조, 대전광역시 장애인 공무원 지원 조례 제6조
  none('도지사는 실행계획을 법 제7조제2항에 따라 과학기술정보통신부장관과 행정안전부장관에게 제출하여야 한다.');
  none('식품 폐기물 축소 및 재활용, 기후변화 대응, 환경부하 감소 등 환경 친화적 농업 확대에 관한 사항');
  none('필요한 지원을 고용노동부장관에게 신청할 수 있다.');
  none('시장은 기후에너지환경부장관ㆍ해양수산부장관과 협의한다.');
  none('환경부서의 장은 환경부담금과 농림부산물 처리 실적을 대전지방통계청장에게 알린다.');
  // 흔한 말과 겹치는 짧은 이름 — 직위·부령·고시가 붙은 곳만
  none('대회는 남성부와 여성부 경기로 나누어 연다.');
  none('노동부 문화 개선과 내무부서 협의');
  assert.equal(one('여성부장관이 정하는 기준').target, '성평등가족부장관');
  assert.equal(one('노동부 고시에 따른다.').target, '고용노동부');
  // 옛 이름을 일부러 쓴 문장
  none('종전의 행정자치부장관이 한 처분은 행정안전부장관이 한 것으로 본다.');
  none('2013년 3월 22일 이전에 국토해양부장관의 승인을 받은 사업');
  none('구 건설교통부 소관 재산');
  // 지난 일
  none('환경부와 체결한 협약에 따른 사업');
  none('환경부장관상을 받은 사람');
  // 따옴표로 따온 말(개정문 꼴), 우리 기관 이름을 앞에 붙인 것, 삭제된 조
  none('“여성가족부장관”을 “성평등가족부장관”으로 한다.');
  assert.deepEqual(refs('대전광역시 통계청장은 자료를 낸다.', ['대전광역시']).length, 0);
  assert.deepEqual(ministryRefsOf(ord([{ label: '제7조', title: '', text: '제7조 삭제 <2019. 1. 1. 환경부장관>' }]), TABLE), []);
  // 그 자치법규가 약칭으로 정한 말
  assert.deepEqual(ministryRefsOf(ord([art(2, '정의', '“환경부”란 대전광역시 환경녹지국(이하 “환경부”라 한다)을 말한다.'), art(3, '협의', '환경부와 협의한다.')]), TABLE), []);
});

test('확인으로 낮출 것 — 그때 한 고시·발급을 가리킨 문장, 다른 법령의 글귀를 따온 문장', () => {
  // 대전광역시 주차장 조례 제6조
  let x = one('고엽제후유증 2세환자로서 국가보훈처장이 발행한 증명서를 소지한 사람');
  assert.deepEqual([x.target, x.verdict], ['국가보훈부장관', 'check']);
  assert.match(x.reason, /원문을 보고 지금 이름으로 바꿀지 정하세요/);
  // 함양군 산업단지 폐수종말처리시설 운영 및 비용부담 조례 제3조
  assert.equal(one('처리시설의 처리구역은 법 제49조제3항에 따라 환경부장관이 고시한 공동처리구역으로 한다.').verdict, 'check');
  // 충청남도 수산물 공동브랜드 육성 및 관리에 관한 조례 제2조
  assert.equal(one('「상표법」에 따라 특허청에 출원 등록한 상표를 말한다.').verdict, 'check');
  // 준용 문장이 따온 글귀 — 그 법령의 지금 글귀와 맞춰야 한다
  assert.equal(one('영 제29조제1항 중 “인사혁신처장 및 환경부장관과 협의하여”는 “시장이”로 본다.').verdict, 'check');
  // 정비안에는 넣지 않는다
  const m = TABLE.find((t) => t.old === '국가보훈처');
  assert.equal(ministryEdits('국가보훈처장이 발행한 증명서를 소지한 사람', m), null);
  assert.equal(ministryHits('국가보훈처장이 발행한 증명서', m)[0].soft, true);
});

test('검진 묶음·보고서: 용어·충돌에 “옛 중앙부처 이름”으로 담기고 틀림이 먼저, 표를 비우면 보지 않는다', () => {
  const o = ord([art(9, '수정', '구청장은 안전행정부 장관에게 수정을 요청하여야 한다.'), art(22, '보고', '군수는 국민안전처장관에게 즉시 보고하여야 한다.')], '대전광역시 시험 규칙');
  const meta = { name: o.name, mst: o.mst, link: o.link, department: '', kind: o.kind };
  const c = termsCollector({ prefixes: ['대전광역시'], dict: loadTerms() });
  c.add(o, meta);
  const groups = c.groups();
  assert.equal(termCount(groups), 2);
  assert.deepEqual(groups[0].items.map((x) => [x.kind, x.verdict, x.where]), [['ministry', 'sure', '제9조'], ['ministry', 'check', '제22조']]);
  const off = termsCollector({ prefixes: ['대전광역시'], dict: loadTerms(), ministries: [] });
  off.add(o, meta);
  assert.equal(termCount(off.groups()), 0);
  const r = { home: { org: '대전광역시', level: 'sido' }, date: '2026-11-29', ordinances: 1, citations: 0, laws: 0, issues: [], gaps: [], covered: [], summary: { high: 0, medium: 0, gaps: 0, gapsMust: 0, ordinancesHit: 0, byType: {} }, errors: [], selfRefs: [], terms: groups };
  const html = renderCheckupReport(r);
  const its = reportItems(html);
  assert.deepEqual(its.map((x) => [x.b, x.where, x.tags[0]]), [[1, '제9조 수정', '옛 부처 이름'], [2, '제22조 보고', '옛 부처 이름']]); // 하나로 이어진 개편은 고쳐야 할 것, 사무가 나뉜 개편은 확인이 필요한 것
  assert.equal(its[0].prob, '“안전행정부장관”은 없어진 기관 이름입니다. 지금은 “행정안전부장관”입니다.');
  assert.match(its[1].prob, /“국민안전처장관”은 없어진 기관 이름입니다\. 다만 옛 일을 가리킨 문장이거나 사무가 나뉜 경우일 수 있습니다/);
  assert.match(html, /<li>옛 부처 이름: 정부조직 개편으로 없어진/);
});

test('정비안: 하나로 이어진 개편만 문구 바꾸기 — 직위·조사가 달라지면 그 글자까지, 그대로 둘 곳이 섞인 항은 사람이', () => {
  const o = ord([
    art(9, '수정', '구청장은 안전행정부 장관에게 수정을 요청하여야 한다.'),
    art(19, '점검', '구청장은 안전행정부의 확인·점검에 응해야 한다.'),
    art(22, '보고', '군수는 국민안전처장관에게 즉시 보고하여야 한다.'),
    art(23, '통계', '시장은 통계청이 작성한 자료를 쓰고, 통계청장과 협의한다.'),
    art(24, '기업', '시장은 중소기업청장에게 자료를 요청할 수 있다.'),
    art(25, '기준', '「환경부와 그 소속기관 직제」에 따라 환경부장관이 정하는 기준을 따른다.'),
  ], '대전광역시 시험 규칙');
  const meta = { name: o.name, mst: o.mst, link: o.link, department: '', kind: o.kind };
  const c = termsCollector({ prefixes: ['대전광역시'], dict: loadTerms() });
  c.add(o, meta);
  const checkup = { issues: [], terms: c.groups() };
  const plan = planCheckupFixes(checkup);
  assert.deepEqual(plan.manual, []);
  assert.equal(plan.groups.length, 1);
  // 나뉜 개편(국민안전처)은 정비안에 없다
  assert.deepEqual(plan.groups[0].fixes.map((f) => `${f.from}→${f.to}`).sort(), ['안전행정부→행정안전부', '중소기업청→중소벤처기업부', '통계청→국가데이터처', '환경부→기후에너지환경부']);
  assert.ok(plan.groups[0].fixes.every((f) => f.kind === 'ministry'));
  // 인용 이슈가 있는 자치법규면 그 묶음에 더한다
  const issue = { type: 'renamed', law: '옛 법', current: '새 법', ordinance: meta, article: { label: '제1조' } };
  const both = planCheckupFixes({ issues: [issue], terms: checkup.terms });
  assert.equal(both.groups.length, 1);
  assert.deepEqual(both.groups[0].fixes.map((f) => f.kind), ['renamed', 'ministry', 'ministry', 'ministry', 'ministry']);
  assert.deepEqual(ministryFixes([]), []);

  const st = { name: o.name, units: o.articles.map((a) => ({ key: a.label, text: a.text, loc: { jo: +a.label.match(/\d+/)[0], joSub: 0 } })) };
  const { edits, used } = editsFor(st, plan.groups[0].fixes);
  const by = (k) => edits.filter((e) => e.target === k).map((e) => `${e.find}→${e.replace}`);
  assert.deepEqual(by('제9조'), ['안전행정부→행정안전부']); // “안전행정부 장관” — 이름만 바꾸면 된다
  assert.deepEqual(by('제19조'), ['안전행정부→행정안전부']);
  assert.deepEqual(by('제22조'), []);
  // 청 → 처: 받침이 달라져 조사까지(“통계청이” → “국가데이터처가”), “통계청장”은 이름만 바꾸면 “국가데이터처장”. 긴 것부터
  assert.deepEqual(by('제23조'), ['통계청이→국가데이터처가', '통계청→국가데이터처']);
  // 청 → 부: 직위까지
  assert.deepEqual(by('제24조'), ['중소기업청장→중소벤처기업부장관']);
  // 낫표 안에 같은 글자가 있는 항은 글자 바꾸기가 낫표 안까지 바꾸므로 자동으로 하지 않는다
  assert.deepEqual(by('제25조'), []);
  assert.ok(!used.some((u) => u.name === '환경부'));
  const u = used.find((x) => x.from === '안전행정부');
  assert.deepEqual(u.units, ['제9조', '제19조']);
  assert.equal(cautionOf(u, []).tag, '소관 확인');
  assert.equal(cautionOf(used.find((x) => x.from === '통계청'), []), null);
  const { reason, mainPoints } = reasonFor('규칙', used);
  assert.match(reason, /이 규칙에서 정부조직 개편으로 바뀐 중앙행정기관의 명칭을 현행 명칭으로 정비하려는 것임\./);
  assert.ok(mainPoints.includes(`${KIND_LABEL.ministry}: “안전행정부” → “행정안전부” (제9조, 제19조)`));
  assert.ok(mainPoints.includes('중앙행정기관 명칭 변경: “중소기업청장” → “중소벤처기업부장관” (제24조)'));
});

test('정비안 글자 바꾸기(ministryEdits): 새 이름이 옛 이름을 품어도 한 번만 바뀐다, 다른 낱말 안에 같은 글자가 있으면 사람이', () => {
  const env = TABLE.find((t) => t.old === '환경부');
  assert.deepEqual(ministryEdits('환경부장관 및 환경부가 정한다.', env), [{ find: '환경부', replace: '기후에너지환경부' }]);
  assert.equal(ministryEdits('환경부장관은 환경부서의 장과 협의한다.', env), null);
  assert.deepEqual(ministryEdits('시장은 협의한다.', env), []);
  // 나뉜 개편은 바꿀 글이 없다
  assert.deepEqual(ministryEdits('국민안전처장관에게 보고한다.', TABLE.find((t) => t.old === '국민안전처')), []);
  // 처 → 부: “국가보훈처장” → “국가보훈부장관”
  assert.deepEqual(ministryEdits('국가보훈처장이 지정하는 국가유공자', TABLE.find((t) => t.old === '국가보훈처')), [{ find: '국가보훈처장', replace: '국가보훈부장관' }]);
});

test('일괄개정안: 옛 중앙부처 이름은 따옴표로 적고, 그것뿐이면 제목·목적을 “중앙행정기관 명칭 변경”으로', () => {
  const home = resolveHome('대전광역시');
  const row = (name, from, to, fixKind, note, units = ['제3조']) => ({ ordinance: { name, mst: name }, kind: /규칙$/.test(name) ? '규칙' : '조례', units, from, to, fixKind, note, caution: null });
  const only = bulkDoc([row('대전광역시 가 규칙', '안전행정부', '행정안전부', 'ministry', '중앙행정기관 명칭 변경 · 확인 필요(소관 확인)', ['제9조', '제19조']), row('대전광역시 나 규칙', '중소기업청장', '중소벤처기업부장관', 'ministry', '중앙행정기관 명칭 변경')], '규칙', home);
  assert.match(only.title, /^대전광역시 중앙행정기관 명칭 변경 반영을 위한 2개 규칙 일괄개정규칙안$/);
  assert.match(only.lines[0], /정부조직 개편에 따른 중앙행정기관의 명칭 변경을 반영하기 위하여 대전광역시 규칙에서 규정된 중앙행정기관의 명칭을 일괄 정비함을 목적으로 한다\./);
  assert.deepEqual(only.annex.rows[1].slice(3, 5), ['“안전행정부”', '“행정안전부”']);
  assert.match(only.reason, /정부조직 개편으로 “안전행정부” 등 중앙행정기관의 명칭이 변경되었으나 대전광역시 규칙에 반영되지 않아, 2개 규칙에서 규정된 중앙행정기관의 명칭을 일괄 정비하려는 것임\./);
  assert.ok(only.mainPoints[0].startsWith('중앙행정기관 명칭 변경 반영: 3곳'));
  // 법령 제명 변경과 함께면 제목은 그대로, 명칭 종류에 중앙행정기관을 더한다 — 오기로 세지 않는다
  const mixed = bulkDoc([row('대전광역시 가 조례', '옛 법', '새 법', 'renamed', '제명 변경'), row('대전광역시 나 조례', '여성가족부', '성평등가족부', 'ministry', '중앙행정기관 명칭 변경')], '조례', home);
  assert.match(mixed.title, /법령 제명 변경 등 반영을 위한 2개 조례 일괄개정조례안/);
  assert.match(mixed.lines[0], /인용하는 법령 및 중앙행정기관의 명칭을/);
  assert.deepEqual(mixed.annex.rows.slice(1).map((r) => r[3]), ['「옛 법」', '“여성가족부”']);
  assert.ok(!mixed.mainPoints.some((p) => /오기/.test(p)));
});

test('설정 › 검진 범위와 개선 계획: 옛 중앙부처 이름은 “지금 보는 것”에 있고 “다음에 더할 것”에는 없다', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const scope = html.slice(html.indexOf('id="ckScope"'), html.indexOf('</details>', html.indexOf('id="ckScope"')));
  const now = scope.slice(scope.indexOf('<b>지금 보는 것</b>'), scope.indexOf('<b>다음에 더할 것</b>'));
  assert.match(now, /<li>옛 기관과 옛 부처 이름<\/li>/);
  const next = scope.slice(scope.indexOf('<b>다음에 더할 것</b>'), scope.indexOf('<b>사람이 판단할 것</b>'));
  assert.doesNotMatch(next, /중앙부처/);
  assert.match(next, /<li>상위법 요건이나 금액이 바뀐 것 알리기<\/li>/); // “다른 이름으로 정해 둔 조례”(test/gap-other-name.test.js)와 과태료 시행령 별표(test/fines-decree.test.js)는 2026. 11. 30. “지금 보는 것”으로
});

// ── 근거 조항으로 좁히기(refineMinistries, 2026. 11. 30.) — 인용 검진이 받아 둔 법령 본문만 읽는다(법제처 조회 없음) ──
// 흉내 법령: 조문 글은 2026. 11. 현행 조문의 해당 구절만 옮긴 것
const lawOf = (name, arts) => ({
  law: {
    name, link: 'https://example.test/law',
    articles: arts.map(([jo, text]) => ({ jo, joSub: 0, label: `제${jo}조`, title: '', text })),
    structure: Object.fromEntries(arts.map(([jo, text, hangs = {}]) => [`${jo}-0`, { deleted: false, title: '', hangs: {}, deletedParts: [], moks: {}, texts: Object.fromEntries(Object.entries(hangs).map(([n, t]) => [`${n}-`, t])) }])),
  },
  renamedFrom: null,
});
/** 자치법규 한 건을 검진 묶음으로 — 인용을 모으고(citedLaws) 받아 둔 법령(laws)으로 좁힌다 */
function refined(o, laws) {
  const meta = { name: o.name, mst: o.mst, link: o.link, department: '', kind: o.kind };
  const c = termsCollector({ prefixes: ['대전광역시'], dict: loadTerms() });
  c.add(o, meta);
  const groups = c.groups();
  const cites = citedLaws(o).map((x) => ({ ord: meta, c: x }));
  const n = refineMinistries(groups, cites, new Map(Object.entries(laws).map(([k, v]) => [k.replace(/\s/g, ''), v])));
  return { groups, n, meta, items: groups.flatMap((g) => g.items.filter((x) => x.kind === 'ministry')) };
}
const ENERGY = lawOf('에너지이용 합리화법', [[25, '제25조(사용량의 신고) ① 에너지다소비사업자는 신고하여야 한다.\n② 기후에너지환경부장관은 필요한 조치를 할 수 있다.', { 1: '① 에너지다소비사업자는 신고하여야 한다.', 2: '② 기후에너지환경부장관은 필요한 조치를 할 수 있다.' }]]);

test('나뉜 개편 좁히기: 같은 문장에 적힌 상위법 조항의 지금 글귀에 후보 하나만 나오면 그 이름으로 “틀림”', () => {
  // 순천시 지속가능한 에너지 조례 제2조 꼴 — 에너지 사무는 기후에너지환경부로 갔다
  const o = ord([
    art(2, '정의', '“에너지다소비사업자”란 「에너지이용 합리화법」 제25조에 따라 산업통상자원부장관에게 신고한 자를 말한다.'),
    art(9, '협의', '시장은 투자유치를 위하여 산업통상자원부장관과 협의할 수 있다.'),
  ]);
  const { items, n, groups } = refined(o, { '에너지이용 합리화법': ENERGY });
  assert.equal(n, 1);
  const [x, y] = items;
  assert.deepEqual([x.where, x.verdict, x.target], ['제2조', 'sure', '기후에너지환경부장관']);
  assert.deepEqual([x.ministry.new, x.ministry.single, x.ministry.narrowed, x.ministry.among], [['기후에너지환경부'], true, true, ['산업통상부', '기후에너지환경부']]);
  assert.deepEqual([x.basis.law, x.basis.where], ['에너지이용 합리화법', '제25조']);
  assert.match(x.basis.quote, /기후에너지환경부장관은 필요한 조치/);
  assert.match(x.reason, /근거 조항 기준 “기후에너지환경부”입니다 — 「에너지이용 합리화법」 제25조 현행 “[^”]*기후에너지환경부장관/);
  // 근거 조항이 없는 다른 조는 그대로 확인할 것
  assert.deepEqual([y.where, y.verdict, y.target, y.basis], ['제9조', 'check', '산업통상부 또는 기후에너지환경부', undefined]);
  // 결과 파일에는 자리 정보(hits·entry)가 담기지 않는다
  assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(y))).sort(), ['cite', 'kind', 'ministry', 'reason', 'target', 'text', 'title', 'verdict', 'where']);
  // 정비안 — 근거가 있는 그 문장만 바꾸고(제9조는 그대로), 어느 조항을 보고 정했는지 적는다
  const plan = planCheckupFixes({ issues: [], terms: JSON.parse(JSON.stringify(groups)) });
  assert.deepEqual(plan.groups[0].fixes.map((f) => [f.from, f.to, f.narrowed]), [['산업통상자원부', '기후에너지환경부', true]]);
  const { edits, used } = editsFor(structureOrdinance(o), plan.groups[0].fixes);
  assert.deepEqual(edits.map((e) => [e.find, e.replace]), [['산업통상자원부', '기후에너지환경부']]);
  assert.equal(edits.length, 1);
  const c = cautionOf(used[0], []);
  assert.equal(c.tag, '근거 조항');
  assert.match(c.text, /근거: 「에너지이용 합리화법」 제25조 현행/);
});

test('나뉜 개편 좁히기를 하지 않는 곳: 법령을 받아 두지 않았거나, 그 조항에 후보가 둘 다 나오거나 옛 이름이 남았거나, 조항 없이 법 이름만 적은 곳', () => {
  const body = '“에너지다소비사업자”란 「에너지이용 합리화법」 제25조에 따라 산업통상자원부장관에게 신고한 자를 말한다.';
  const stay = (laws, text = body) => {
    const { items, n } = refined(ord([art(2, '정의', text)]), laws);
    assert.equal(n, 0);
    assert.deepEqual([items[0].verdict, items[0].target], ['check', '산업통상부 또는 기후에너지환경부']);
    assert.match(items[0].reason, /어느 기관이 맡는지 확인해/);
  };
  stay({});
  stay({ '에너지이용 합리화법': { failed: true } });
  stay({ '에너지이용 합리화법': lawOf('에너지이용 합리화법', [[25, '제25조 기후에너지환경부장관은 산업통상부장관과 협의하여 정한다.']]) });
  stay({ '에너지이용 합리화법': lawOf('에너지이용 합리화법', [[25, '제25조 산업통상자원부장관은 필요한 조치를 할 수 있다.']]) });
  stay({ '에너지이용 합리화법': lawOf('에너지이용 합리화법', [[24, '제24조 기후에너지환경부장관은 고시한다.']]) }); // 인용한 조가 아니다
  stay({ '에너지이용 합리화법': ENERGY }, '“에너지다소비사업자”란 「에너지이용 합리화법」에 따라 산업통상자원부장관에게 신고한 자를 말한다.');
  // 전부개정으로 조 번호가 바뀌었을 수 있는 법령은 읽지 않는다
  stay({ '에너지이용 합리화법': { ...ENERGY, renamedFrom: '옛 법', wholeRevision: true } });
  // 다른 문장에 적힌 조항은 근거가 아니다
  stay({ '에너지이용 합리화법': ENERGY }, '이 조례는 「에너지이용 합리화법」 제25조에서 위임한 사항을 정한다. 시장은 산업통상자원부장관과 협의할 수 있다.');
});

test('따온 글귀 자리: 등급은 그대로 두고 그 조항의 지금 글귀를 안내에 보여 준다(장이 장관인 처는 “○○처장관”)', () => {
  // 대전광역시 지방공무원 여비 조례 제5조
  const o = ord([
    art(1, '목적', '이 조례는 「공무원 여비 규정」(이하 “영”이라 한다)을 준용하는 데 필요한 사항을 정한다.'),
    art(5, '준용', '영 제29조제1항 중 “인사혁신처장 및 기획재정부장관과 협의하여”는 없는 것으로 본다.'),
  ]);
  const TRAVEL = lawOf('공무원 여비 규정', [[29, '제29조(여비의 특례) ① 소속 장관은 인사혁신처장 및 기획예산처장관과 협의하여 그 규정을 따로 정할 수 있다.', { 1: '① 소속 장관은 인사혁신처장 및 기획예산처장관과 협의하여 그 규정을 따로 정할 수 있다.' }]]);
  const { items, n, groups } = refined(o, { '공무원 여비 규정': TRAVEL });
  assert.equal(n, 1);
  const x = items[0];
  assert.deepEqual([x.verdict, x.target, x.ministry.single], ['check', '기획예산처장관', false]);
  assert.match(x.reason, /근거 조항 기준 “기획예산처”입니다 — 「공무원 여비 규정」 제29조제1항 현행 “[^”]*인사혁신처장 및 기획예산처장관과 협의하여[^”]*”\. 다른 법령의 글귀를 따온 자리이니/);
  // 정비안에는 넣지 않는다
  assert.deepEqual(planCheckupFixes({ issues: [], terms: groups }).groups, []);
});

test('그때 한 고시·지정: 같은 문장의 근거 조항이 지금 이름으로 적고 있으면 “틀림”으로 올리고 정비안에서 그 문장까지 바꾼다', () => {
  // 함양군 산업단지 폐수종말처리시설 운영 및 비용부담 조례 제3조 · 영등포구 공유재산 및 물품 관리 조례 제30조 꼴
  const o = ord([
    art(1, '목적', '이 조례는 「물환경보전법」(이하 “법”이라 한다)에서 위임한 사항을 정한다.'),
    art(3, '처리구역', '처리시설의 처리구역은 법 제49조제3항에 따라 환경부장관이 고시한 공동처리구역으로 한다.'),
    art(4, '분류', '업종은 「통계법」 제22조에 따라 통계청장이 고시한 한국표준산업분류에 따른다.'),
    art(5, '표지', '국가유공자로서 국가보훈처장이 발행한 증명서를 소지한 사람'),
  ]);
  const laws = {
    물환경보전법: lawOf('물환경보전법', [[49, '제49조(공공폐수처리시설의 설치) ③ 기후에너지환경부장관은 공동처리구역을 지정하여 고시한다.', { 3: '③ 기후에너지환경부장관은 공동처리구역을 지정하여 고시한다.' }]]),
    통계법: lawOf('통계법', [[22, '제22조(표준분류) ① 국가데이터처장은 표준분류를 작성하여 고시하여야 한다.']]),
  };
  const { items, n, groups } = refined(o, laws);
  assert.equal(n, 2);
  const by = Object.fromEntries(items.map((x) => [x.where, x]));
  assert.deepEqual([by['제3조'].verdict, by['제3조'].target, by['제3조'].ministry.narrowed], ['sure', '기후에너지환경부장관', undefined]);
  assert.match(by['제3조'].reason, /근거 조항도 지금 이름으로 적고 있습니다\(「물환경보전법」 제49조제3항 현행 “[^”]*기후에너지환경부장관은/);
  assert.deepEqual([by['제4조'].verdict, by['제4조'].target, by['제4조'].basis.where], ['sure', '국가데이터처장', '제22조']);
  // 근거 조항이 없는 “발행한”은 그대로 확인할 것
  assert.deepEqual([by['제5조'].verdict, by['제5조'].basis], ['check', undefined]);
  assert.equal(items[0].verdict, 'sure'); // 틀림이 먼저
  // 정비안 — 근거가 있는 문장의 “고시한” 자리는 바꾸고, 근거 없는 “발행한”은 바꾸지 않는다
  const plan = planCheckupFixes({ issues: [], terms: JSON.parse(JSON.stringify(groups)) });
  assert.deepEqual(plan.groups[0].fixes.map((f) => `${f.from}→${f.to}`).sort(), ['통계청→국가데이터처', '환경부→기후에너지환경부']);
  const { edits, used } = editsFor(structureOrdinance(o), plan.groups[0].fixes);
  assert.deepEqual(edits.map((e) => [e.find, e.replace]).sort(), [['통계청', '국가데이터처'], ['환경부', '기후에너지환경부']]);
  assert.match(cautionOf(used.find((u) => u.name === '환경부'), []).text, /제3조의 “환경부”는 .*근거: 「물환경보전법」 제49조제3항 현행/);
  // 글자 바꾸기 — 근거 조항으로 확인한 문장만 낮춘 자리까지, 따온 글귀 안은 여전히 사람 몫
  const m = TABLE.find((t) => t.old === '환경부');
  assert.equal(ministryEdits('환경부장관이 고시한 공동처리구역', m), null);
  assert.deepEqual(ministryEdits('환경부장관이 고시한 공동처리구역', m, { acted: true }), [{ find: '환경부', replace: '기후에너지환경부' }]);
  assert.equal(ministryEdits('영 제3조 중 “시장 및 환경부장관이 고시한”은 “시장이 고시한”으로 본다.', m, { acted: true }), null);
});

test('옛 유형 표본에서 나온 것: “○○부에서 마련한 ○○시스템”은 그때 한 일이라 확인할 것', () => {
  // 목포시 자율적 내부통제 운영에 관한 규칙 제2조
  const x = one('“자율적 내부통제활동”이란 공직비리 사전예방을 위하여 안전행정부에서 마련한 청백-e시스템에 의거 지방자치단체가 스스로 실시하는 활동을 말한다.');
  assert.deepEqual([x.cite, x.target, x.verdict], ['안전행정부', '행정안전부', 'check']);
  // 지금 하는 일은 그대로 틀림
  assert.equal(one('구청장은 안전행정부에서 정하는 기준에 따른다.').verdict, 'sure');
});

test('″…″(분·초 기호)로 따온 다른 법령의 글귀도 따온 자리로 — 충북 지방공무원 여비조례 제5조', () => {
  const old = loadMinistries().find((x) => x.old === '기획재정부');
  const at = (t) => ministryHits(t, old).map((h) => h.quoted);
  assert.deepEqual(at('7. 영 제29조제1항 중 ″인사혁신처장 및 기획재정부장관과 협의하여″, 같은 조 제2항 중 ″인사혁신처장 및 기획재정부장관의 의견을 들어″는 없는 것으로 본다.'), [true, true]);
  assert.deepEqual(at('도지사(이하 ″도지사″라 한다)는 기획재정부장관과 협의한다.'), [false]);
});
