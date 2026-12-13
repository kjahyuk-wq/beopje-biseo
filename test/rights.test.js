// 법률 위임 없는 권리 제한·의무 부과(규칙) — 건강검진 r.rights 묶음. 가짜 조례로 확인한다(법제처·AI 조회 없음)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems, reportCounts, runReportScript, reportUnsure } from './_report.js';
import fs from 'node:fs';
import { limitsIn, subjectBefore, subjectClass, rightsCandidatesOf, rightsItems, rightsCollector, rightsCount, rightsLevels, rightsTiers, rightsTierOf, sanctionsOf, RIGHTS_BASIS, RIGHTS_ASK, RIGHTS_TODO } from '../src/checkup/rights.js';
import { renderCheckupReport } from '../src/report/checkup-html.js';
import { itemsOf, rowItemId } from '../src/opinions.js';
import { rightsBucket } from '../src/checkup/bucket.js';

const art = (jo, title, body) => ({ label: `제${jo}조`, title, text: `제${jo}조(${title}) ${body}` });
const ord = (articles, name = '대전광역시 시험 조례') => ({ name, mst: String(name.length * 100 + articles.length), link: `https://example.test/${name.length}`, articles, kind: /규칙$/.test(name) ? '규칙' : '조례', addenda: [], annexes: [] });
const meta = (o) => ({ name: o.name, mst: o.mst, link: o.link, department: '', kind: o.kind });
const types = (s) => limitsIn(s).map((h) => h.type);
const collect = (o, laws = new Map()) => { const c = rightsCollector(); c.add(o, meta(o)); return c.groups(laws); };

test('근거와 안내문: 지방자치법 제28조제1항 단서, 단정하는 말을 쓰지 않는다', () => {
  assert.equal(RIGHTS_BASIS, '지방자치법 제28조제1항 단서');
  assert.equal(RIGHTS_ASK, '법률 위임 근거를 확인하세요(지방자치법 제28조제1항 단서)');
});

test('찾는 문장: 주민·사업자의 의무, 금지, 행정청의 명령·조사·제한, 금전 제재', () => {
  assert.deepEqual(types('사업자는 영업을 시작하기 전에 시장에게 신고하여야 한다'), ['duty']);
  assert.deepEqual(types('건축주는 공사를 시작하기 전에 시장의 승인을 받아야 한다'), ['duty']);
  assert.deepEqual(types('주택의 소유자는 빗물이용시설을 설치하여야 한다'), ['duty']);
  assert.deepEqual(types('누구든지 공원에서 흡연을 하여서는 아니 된다'), ['ban']);
  assert.deepEqual(types('금연구역에서는 흡연을 할 수 없다'), ['ban']);
  assert.deepEqual(types('시장은 제5조를 위반한 자에게 시설의 철거를 명할 수 있다'), ['order']);
  assert.deepEqual(types('시장은 관계 공무원으로 하여금 사업장에 출입하여 장부를 검사하게 할 수 있다'), ['order']);
  assert.deepEqual(types('시장은 보호구역에서 차량의 통행을 제한할 수 있다'), ['ban']);
  assert.deepEqual(types('제5조를 위반한 자에게는 50만원 이하의 과태료를 부과한다'), ['money']);
  assert.deepEqual(types('시장은 의무를 이행하지 아니한 자에게 이행강제금을 부과할 수 있다'), ['money']);
});

test('빼는 문장: 행정기관 자신의 의무, 내부 사람, 노력·협조, 지원·위탁·시설 사용 관계, 받는 쪽으로 적은 말', () => {
  for (const s of [
    '시장은 조례의 시행을 위하여 필요한 계획을 수립하여야 한다',
    '위원장은 회의를 소집하고 그 의장이 되어야 한다',
    '시민은 시의 시책에 적극 협조하여야 한다',
    '사업자는 환경을 보전하기 위하여 노력하여야 한다',
    '수탁자는 시설을 성실히 관리하여야 한다',
    '보조금을 받으려는 자는 신청서를 시장에게 제출하여야 한다',
    '주민은 지원을 받으려면 신청서를 제출하여야 한다',
    '위원회의 위원이나 그 직에 있었던 사람은 비밀을 누설하여서는 아니 된다',
    '노인은 존경받으며 건강하고 안정된 생활을 보장받아야 한다',
    '물품출납원은 장부를 갖추어 두어야 한다',
    '공인은 항상 견고한 용기에 넣어 두어야 한다',
    '시장은 필요한 자료를 제공하여 주는 등 지원하여야 한다',
    '시장은 시설의 사용을 제한할 수 있다',
    '과태료의 부과ㆍ징수 절차는 규칙으로 정한다',
  ]) assert.deepEqual(types(s), [], s);
});

test('주어 읽기: “건축주는·회사는”은 주어, “하여 주는”은 주어가 아니다 · 누구든지가 목적어 자리면 앞 주어를 쓴다', () => {
  const s = '회사는 매년 실적을 시장에게 보고하여야 한다';
  assert.equal(subjectBefore(s, s.indexOf('여야')).phrase, '회사');
  assert.equal(subjectClass({ phrase: '건축주', tail: '건축주' }), 'resident');
  assert.equal(subjectClass({ phrase: '시장', tail: '시장' }), 'admin');
  assert.equal(subjectClass({ phrase: '소방본부장등', tail: '소방본부장' }), 'admin');
  assert.equal(subjectClass({ phrase: '누구든지', tail: '누구든지' }), 'resident');
  assert.deepEqual(types('시장은 누구든지 공공데이터를 편리하게 이용할 수 있도록 하여야 한다'), []);
});

test('등급: 법률 인용이 전혀 없으면 확인할 것, 목적 조에 법률이 있으면 한 단계 아래(low), 문장에 근거가 있으면 참고', () => {
  // ① 법률 인용 없음 → 확인할 것
  const a = ord([art(1, '목적', '이 조례는 쾌적한 생활환경 조성을 목적으로 한다.'), art(5, '신고', '사업자는 영업을 시작하기 전에 시장에게 신고하여야 한다.')]);
  const ga = collect(a);
  assert.equal(ga.length, 1);
  assert.deepEqual(ga[0].items.map((x) => [x.kind, x.where, x.verdict, !!x.low, x.cite, x.target]), [['rights', '제5조', 'check', false, '의무', RIGHTS_BASIS]]);
  assert.match(ga[0].items[0].reason, /^법률 위임 근거를 확인하세요\(지방자치법 제28조제1항 단서\)/);
  // ② 목적 조가 법률을 인용 → low, 그 법률 이름을 근거로 보여 준다
  const b = ord([art(1, '목적', '이 조례는 「폐기물관리법」에 따라 필요한 사항을 정한다.'), art(5, '신고', '사업자는 영업을 시작하기 전에 시장에게 신고하여야 한다.')]);
  const xb = collect(b)[0].items[0];
  assert.equal(xb.verdict, 'check');
  assert.equal(xb.low, true);
  assert.deepEqual(xb.laws, ['폐기물관리법']);
  assert.match(xb.reason, /목적 조에서 「폐기물관리법」/);
  // ③ 문장에 근거가 적혀 있음 → 지우지 않고 3단(참고)으로 보인다. 적힌 조문을 까닭에 적는다
  const c = ord([art(1, '목적', '이 조례는 생활환경 조성을 목적으로 한다.'), art(5, '신고', '사업자는 「폐기물관리법」 제46조에 따라 시장에게 신고하여야 한다.')]);
  const xc = collect(c)[0].items[0];
  assert.deepEqual([xc.tier, xc.cited, xc.verdict, xc.low], [3, '「폐기물관리법」 제46조', 'check', true]);
  assert.match(xc.why, /^문장에 「폐기물관리법」 제46조가 적혀 있습니다 — 그 조문이 이 내용을 조례에 맡겼는지만 확인하면 됩니다/);
  // ④ 같은 조의 다른 문장이 법률을 인용 → low
  const d = ord([art(5, '신고', '① 시장은 「폐기물관리법」 제46조에 따른 신고를 받는다. ② 사업자는 영업을 시작하기 전에 시장에게 신고하여야 한다.')]);
  const xd = collect(d)[0].items[0];
  assert.equal(xd.low, true);
  assert.match(xd.reason, /같은 조의 다른 문장이 「폐기물관리법」/);
});

test('등급: 조례를 어긴 행위에 물리는 과태료(1천만원 이하)는 지방자치법 제34조제1항이 허용 — 과태료 조항은 참고로, 그 과태료가 붙는 의무 조항을 보게 한다', () => {
  const a = ord([art(1, '목적', '이 조례는 깨끗한 거리 조성을 목적으로 한다.'), art(4, '금지행위', '누구든지 거리에 광고물을 붙여서는 아니 된다.'), art(9, '과태료', '제4조를 위반한 자에게는 50만원 이하의 과태료를 부과한다.')]);
  const items = collect(a)[0].items;
  assert.deepEqual(items.map((x) => `${x.where}:${x.tier}:${x.verdict}:${x.cite}`), ['제4조:1:check:금지·제한', '제9조:3:check:금전 제재']);
  // 화면에는 짧은 한 줄, 조문은 근거(‘자세히’)에
  assert.equal(items[1].why, '조례 위반에 물리는 과태료입니다. 볼 곳은 그 의무 조항입니다.');
  assert.match(items[1].ground, /^지방자치법 제34조제1항: 조례를 위반한 행위에 1천만원 이하의 과태료를 조례로 정할 수 있습니다\. 법률 위임이 필요한지는 과태료가 붙는 의무 조항\(제4조\)에서 보세요\.$/);
  // 1천만원을 넘으면 1단(확인 필요의 맨 앞) — 그래도 ‘고쳐야 함’ 칸에는 두지 않는다
  const over = collect(ord([art(1, '목적', '이 조례는 깨끗한 거리 조성을 목적으로 한다.'), art(4, '금지행위', '누구든지 거리에 광고물을 붙여서는 아니 된다.'), art(9, '과태료', '제4조를 위반한 자에게는 2천만원 이하의 과태료를 부과한다.')]))[0].items.find((x) => x.where === '제9조');
  assert.deepEqual([over.tier, over.verdict, rightsBucket(over)], [1, 'sure', 2]); assert.match(over.why, /한도\(1천만원 이하\)를 넘는 것으로 보입니다/); assert.match(over.ground, /지방자치법 제34조제1항/);
  assert.doesNotMatch(items.map((x) => x.reason).join(' '), /위법|무효|문제\s*(?:없|아님)/);
  const b = ord([art(1, '목적', '이 조례는 「옥외광고물 등의 관리와 옥외광고산업 진흥에 관한 법률」에서 위임한 사항을 정한다.'), art(9, '과태료', '제4조를 위반한 자에게는 50만원 이하의 과태료를 부과한다.')]);
  const xb = collect(b)[0].items[0];
  assert.equal(xb.verdict, 'check');
  assert.equal(xb.low, true);
});

test('받아 둔 법령 본문에 “조례로 정한다”가 있는지를 안내에 덧붙인다 — 새로 조회하지 않는다', () => {
  const o = ord([art(1, '목적', '이 조례는 「시험법」에 따라 필요한 사항을 정한다.'), art(5, '신고', '사업자는 영업을 시작하기 전에 시장에게 신고하여야 한다.')]);
  const yes = new Map([['시험법', { law: { name: '시험법', articles: [{ label: '제3조', text: '신고에 필요한 사항은 조례로 정한다.' }] } }]]);
  const no = new Map([['시험법', { law: { name: '시험법', articles: [{ label: '제3조', text: '시장은 계획을 세운다.' }] } }]]);
  assert.match(collect(o, yes)[0].items[0].reason, /조례로 정하게 한 조문이 있습니다/);
  assert.match(collect(o, no)[0].items[0].reason, /“조례로 정한다”는 조문을 찾지 못했습니다/);
  assert.doesNotMatch(collect(o)[0].items[0].reason, /조문이 있습니다|찾지 못했습니다/);
});

test('규칙(시행규칙)과 정의·준용 조는 보지 않는다 · 조 제목이 위탁·시설 사용 관계면 “누구든지”와 금전 제재만 남긴다', () => {
  const rule = ord([art(5, '신고', '사업자는 영업을 시작하기 전에 시장에게 신고하여야 한다.')], '대전광역시 시험 조례 시행규칙');
  assert.deepEqual(rightsCandidatesOf(rule), []);
  const o = ord([
    art(2, '정의', '“사업자”란 영업을 하는 자를 말하며, 사업자는 신고하여야 한다.'),
    art(6, '사용 제한', '사용자는 시설을 훼손하여서는 아니 된다. 누구든지 시설에서 음주를 하여서는 아니 된다.'),
  ]);
  assert.deepEqual(rightsCandidatesOf(o).map((c) => `${c.where}:${c.who}`), ['제6조:누구든지']);
});

test('한 항에 문장이 여럿이면 한 줄로 묶고 갈래를 함께 적는다 · 수 세기', () => {
  const o = ord([art(5, '준수사항', '사업자는 영업을 시작하기 전에 시장에게 신고하여야 한다. 사업자는 영업장 밖에 물건을 쌓아 두어서는 아니 된다.')]);
  const items = rightsItems(rightsCandidatesOf(o));
  assert.equal(items.length, 1);
  assert.equal(items[0].cite, '금지·제한·의무');
  assert.equal(items[0].more, 1);
  const groups = [{ ordinance: meta(o), items }, { ordinance: meta(o), items: [{ verdict: 'sure' }, { verdict: 'check', low: true }] }];
  assert.equal(rightsCount(groups), 3);
  assert.deepEqual(rightsLevels(groups), { sure: 1, check: 1, low: 1 });
  assert.equal(rightsCount(undefined), 0);
});

const R = (rights) => ({ home: { org: '대전광역시', level: 'sido' }, date: '2026-11-30', ordinances: 2, citations: 0, laws: 0, issues: [], gaps: [], covered: [], errors: [], summary: { high: 0, medium: 0, byType: {}, ordinancesHit: 0, gaps: 0, gapsMust: 0, gapsAsk: 0, gapsOther: 0, gapsRest: 0, fixable: 0 }, selfRefs: [], terms: [], rights, directives: null });

test('보고서: 새 묶음이 접힌 칸으로 나오고, 줄마다 의견 열쇠가 붙는다 · 걸린 것이 없으면 칸이 없다', () => {
  const a = ord([art(1, '목적', '이 조례는 깨끗한 거리 조성을 목적으로 한다.'), art(4, '금지행위', '누구든지 거리에 광고물을 붙여서는 아니 된다.'), art(9, '과태료', '제4조를 위반한 자에게는 50만원 이하의 과태료를 부과한다.')]);
  const groups = collect(a);
  const html = renderCheckupReport(R(groups));
  // 금지 조(제4조)는 제9조 과태료와 이어져 1단 — 세 칸 아래 ‘자동 판정이 어려운 것’ 칸에(원 판정 칸은 2 그대로). 과태료 조는 지방자치법 제34조제1항이 조례에 맡긴 꼴이라 ‘참고’에
  // 이 검사는 전수 점검 전이라 ‘고쳐야 함’ 칸은 쓰지 않는다
  const its = reportItems(html);
  assert.deepEqual(its.map((x) => [x.b, x.attrs.b, x.attrs.tier, x.grade]), [[3, '3', '3', '참고'], [4, '2', '1', '자동 판정 어려움']]);
  assert.deepEqual(reportCounts(html), { 1: 0, 2: 0, 3: 1 });
  assert.equal(reportUnsure(html).n, 1);
  assert.match(html, /주민에게 의무·불이익을 주는 조항에 법률 근거가 적혀 있는지 봅니다\(지방자치법 제28조제1항 단서\)\.<\/p><ul><li>아직 전수 점검 전이라 ‘고쳐야 할 것’에는 두지 않습니다/);
  for (const x of groups[0].items) assert.ok(html.includes(`data-op="${rowItemId(groups[0].ordinance, x)}"`), x.where);
  assert.equal(reportItems(renderCheckupReport(R([]))).length, 0);
  assert.equal(reportItems(renderCheckupReport({ ...R([]), rights: undefined })).length, 0); // 예전 검진 결과
});

test('의견·해제: 이 묶음의 줄도 의견을 낼 수 있는 항목이다(자치법규 판을 근거로)', () => {
  const a = ord([art(1, '목적', '이 조례는 깨끗한 거리 조성을 목적으로 한다.'), art(4, '금지행위', '누구든지 거리에 광고물을 붙여서는 아니 된다.')]);
  const groups = collect(a);
  const items = itemsOf(R(groups));
  const it = items.get(rowItemId(groups[0].ordinance, groups[0].items[0]));
  assert.ok(it);
  assert.deepEqual([it.kind, it.bucket, it.level, it.title], ['row', 'rights', 'medium', '법률 위임 없는 권리 제한·의무 부과']);
  assert.deepEqual(it.basis, [{ t: 'ord', name: a.name, v: `o${a.mst}` }]);
  assert.match(it.label, /대전광역시 시험 조례 제4조/);
});

test('설정 › 검진 범위와 개선 계획: 권리 제한·의무 부과는 “지금 보는 것”에 있고 “다음에 더할 것”에는 없다', () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const scope = html.slice(html.indexOf('id="ckScope"'), html.indexOf('</details>', html.indexOf('id="ckScope"')));
  const now = scope.slice(scope.indexOf('<b>지금 보는 것</b>'), scope.indexOf('<b>다음에 더할 것</b>'));
  assert.match(now, /<li>법률 근거 없는 권리 제한과 의무<\/li>/);
  assert.doesNotMatch(scope.slice(scope.indexOf('<b>다음에 더할 것</b>')), /권리 제한/);
});

test('이 묶음에서 난 오류는 검진의 다른 결과에 번지지 않는다', () => {
  const c = rightsCollector();
  c.add({ name: '깨진 조례', kind: '조례' }, { name: '깨진 조례', mst: '1' }); // articles 없음
  assert.deepEqual(c.groups(), []);
});

test('허가·신고 의무: “~하려는 자”도 허가·신고를 하게 한 문장은 잡는다 · 신청서 내는 절차와 시설 사용허가는 넣지 않는다', () => {
  assert.deepEqual(types('영업을 하려는 자는 시장에게 신고하여야 한다'), ['duty']);
  assert.deepEqual(types('공공하수도를 일시 사용하고자 하는 자는 시장에게 신고하여야 한다'), ['duty']);
  assert.deepEqual(types('시등록문화유산의 현상을 변경하려는 자는 시장의 허가를 받아야 한다'), ['duty']);
  assert.deepEqual(types('분석을 의뢰하고자 하는 자는 의뢰서를 제출하여야 한다'), []);
  assert.deepEqual(types('시설을 사용하려는 자는 사용료를 납부하여야 한다'), []);
  assert.deepEqual(types('수탁자는 시장의 승인을 받아야 한다'), []);
  // 회관·공연장 사용허가 조는 시설 사용 관계 — 조 제목으로 거른다
  const hall = ord([art(7, '사용허가', '회관의 시설을 사용하려는 자는 시장의 허가를 받아야 한다.'), art(8, '일시사용 신고', '공공하수도를 일시 사용하고자 하는 자는 시장에게 신고하여야 한다.')]);
  assert.deepEqual(rightsCandidatesOf(hall).map((c) => c.where), ['제8조']);
});

test('홀로 쓴 “관리자·운영자”는 공공시설을 맡은 쪽으로 보아 뺀다 — 조례가 주민 쪽으로 정의해 두었으면 남긴다', () => {
  assert.deepEqual(types('관리자는 주차료 및 주차시간 등의 안내판을 이용자가 잘 볼 수 있는 곳에 게시하여야 한다'), []);
  assert.deepEqual(types('운영자는 입욕권 대장을 작성하여 비치하여야 한다'), []);
  assert.deepEqual(types('사유지의 소유자 또는 관리자는 수도시설이 파손되지 않도록 조치하여야 한다'), ['duty']);
  const village = ord([art(2, '정의', '이 조례에서 사용하는 용어의 정의는 다음과 같다. 1. “관리자”란 마을상수도의 해당 지역 사용자협의회의 대표자를 말한다.'), art(4, '관리', '관리자는 마을급수시설의 관리대장을 작성·보관하여야 한다.')]);
  assert.deepEqual(rightsCandidatesOf(village).map((c) => `${c.where}:${c.who}`), ['제4조:관리자']);
  const hall = ord([art(2, '정의', '이 조례에서 사용하는 용어의 정의는 다음과 같다. 1. “관리자”란 시장 또는 시장으로부터 위탁받은 자를 말한다.'), art(4, '관리', '관리자는 관리대장을 작성·보관하여야 한다.')]);
  assert.deepEqual(rightsCandidatesOf(hall), []);
});

test('표본 대조에서 본 것: 발주자·공개대상기관·위원 구성에서 빼는 사람·혜택 신청·책무 선언은 넣지 않는다', () => {
  for (const s of [
    '발주자는 매년 건설사업자를 대상으로 불법하도급 전력을 평가하여 관리하여야 한다',
    '공개대상기관은 비공개대상정보 세부기준을 지속적으로 수정하고 보완하여야 한다',
    '다만, 해당 시범사업에 직접 관여하였거나 이해관계가 있다고 인정되는 자는 제외하여야 한다',
    '명장으로 선정되려는 사람은 다음 각 호의 어느 하나에 해당하는 사람의 추천을 받아 신청하여야 한다',
    '시민은 자전거 이용과 관련하여 다음 각 호의 권리와 책무를 진다',
    '제5조에 따라 경비를 지원받은 박물관 및 미술관, 관련법인ㆍ단체는 도지사의 자료 제출요구가 있을 경우에는 필요한 자료를 제출해야 한다',
    '회의에 참석한 사람은 업무상 알게 된 비밀을 누설하여서는 아니 된다',
    '노상주차장은 평행주차방식으로 설치하여야 한다',
  ]) assert.deepEqual(types(s), [], s);
  assert.deepEqual(types('고객은 감정노동자에게 다음 각 호의 어느 하나에 해당하는 행위를 하여서는 아니 된다'), ['ban']);
  assert.deepEqual(types('레저세 납세의무자는 다음 각 호의 사항을 장부에 기재하고 5년간 비치하여야 한다'), ['duty']);
  assert.deepEqual(types('누구든지 도로, 공공장소 등과 같은 다수가 이용하는 곳에 자전거를 무단 방치해서는 안 된다'), ['ban']);
});

test('측정 뒤 고친 것: 문장이 “시행규칙 제○조”를 적었으면 근거가 보이는 것 · 내부 사람에게 하는 명령 · 사물 주어(가이드라인)', () => {
  const o = ord([art(1, '목적', '이 조례는 「폐기물관리법」에서 위임한 사항을 정한다.'), art(14, '안전기준', '생활폐기물을 수집ㆍ운반하는 자는 시행규칙 제16조의3제2항의 안전기준을 준수해야 한다.')]);
  assert.equal(rightsCandidatesOf(o)[0].sentCite, true);
  assert.deepEqual(collect(o)[0].items.map((x) => [x.where, x.tier, x.cited]), [['제14조', 3, '시행규칙 제16조의3제2항']]); // 근거가 적힌 문장은 3단(참고)
  assert.deepEqual(types('시장은 제22조의 보고를 받았을 때에는 보관책임자에게 기한을 정하여 변상을 명하여야 한다'), []);
  assert.deepEqual(types('소방서장은 다음 각 호의 수상구조대원에 대하여 근무중지를 명할 수 있다'), []);
  assert.deepEqual(types('시장은 시설물의 소유자에게 철거를 명할 수 있다'), ['order']);
  assert.deepEqual(types('공공디자인 가이드라인은 진흥계획의 세부실행 방안 등을 반영하여야 한다'), []);
});

// ── 세 단(2026. 11. 30.) — 찾은 줄은 지우지 않고 단과 자리로만 가른다 ──
const tierOrd = () => ord([
  art(1, '목적', '이 조례는 「시험법」에 따라 필요한 사항을 정한다.'),
  art(4, '금지행위', '누구든지 거리에 광고물을 붙여서는 아니 된다.'),
  art(5, '준수사항', '① 사업자는 영업장을 청결하게 유지하여야 한다. ② 사업자는 매년 실적을 시장에게 보고하여야 한다.'),
  art(6, '고객의 금지행위', '고객은 종사자에게 폭언을 하여서는 아니 된다.'),
  art(7, '비밀 유지', '이 조례에 따른 업무에 종사하였던 사람은 직무상 알게 된 비밀을 누설하여서는 아니 된다.'),
  art(8, '허가 취소', '시장은 사업자가 제5조제1항을 위반한 경우 영업의 허가를 취소할 수 있다.'),
  art(9, '과태료', '제4조를 위반한 자에게는 50만원 이하의 과태료를 부과한다.'),
]);
const byWhere = (groups) => new Map(groups[0].items.map((x) => [x.where, x]));

test('세 단: 어기면 불이익이 따르는 조는 1단 — 제재 문장이 그 조를 조 번호로 가리키는지로 잇는다', () => {
  const o = tierOrd();
  assert.deepEqual(sanctionsOf(o), [
    { where: '제8조', text: '허가 취소', cite: false, refs: [{ jo: '제5조', hang: '1' }] },
    { where: '제9조', text: '과태료(50만원 이하)', cite: false, refs: [{ jo: '제4조', hang: null }] },
  ]);
  const m = byWhere(collect(o));
  assert.deepEqual([...m].map(([w, x]) => `${w}:${x.tier}`).sort(), ['제4조:1', '제5조제1항:1', '제5조제2항:2', '제6조:3', '제7조:3', '제9조:3']);
  // 1단 — 까닭을 쉬운 말로, 할 일 한 줄
  assert.match(m.get('제4조').why, /^제4조를 어기면 제9조에 따라 과태료\(50만원 이하\) 대상입니다 — 이렇게 정해도 된다는 법률 조문이 이 문장에는 안 적혀 있습니다\(조례의 목적 조에 「시험법」만 적혀 있음\)/);
  assert.deepEqual(m.get('제4조').sanction, [{ where: '제9조', text: '과태료(50만원 이하)' }]);
  assert.equal(m.get('제4조').todo, RIGHTS_TODO);
  assert.match(m.get('제5조제1항').why, /^제5조제1항을 어기면 제8조에 따라 허가 취소 대상입니다/);
  assert.equal(m.get('제9조').why, '조례 위반에 물리는 과태료입니다. 볼 곳은 그 의무 조항입니다.'); // 과태료 조항은 참고, 의무 조항(제4조)은 1단 그대로
  assert.match(m.get('제9조').ground, /지방자치법 제34조제1항.*의무 조항\(제4조\)/);
  // 2단 — 할 일만 정함 · 3단 — 불이익 없는 금지, 흔한 조항
  assert.match(m.get('제5조제2항').why, /할 일을 정했지만, 어겼을 때의 불이익을 정한 조항은 이 조례에 안 보입니다/);
  assert.match(m.get('제6조').why, /당부에 가까운 조항으로 보입니다/);
  assert.match(m.get('제7조').why, /비밀 유지나 목적 외 사용 금지처럼 여러 조례에 흔히 있는 조항/);
  for (const x of m.values()) if (x.tier !== 1) assert.equal(x.todo, undefined);
  // 까닭 글에는 법 조문 이름·단정하는 말을 쓰지 않는다
  // (과태료의 일반 근거를 알려 주는 줄만 지방자치법 조문을 적는다)
  assert.doesNotMatch([...m.values()].filter((x) => x.where !== '제9조').map((x) => x.why + (x.todo ?? '')).join(' '), /지방자치법|위법|무효|문제\s*(?:없|아님)|권리 제한/);
  assert.doesNotMatch(m.get('제9조').why, /위법|무효|문제\s*(?:없|아님)/);
  // 예전 등급(verdict·low)과 의견 열쇠에 쓰는 값은 그대로
  assert.deepEqual([m.get('제4조').verdict, m.get('제4조').low, m.get('제4조').cite, m.get('제4조').target], ['check', true, '금지·제한', RIGHTS_BASIS]);
  assert.deepEqual(rightsTiers(collect(o)), { t1: 2, t2: 1, t3: 3, sure: 0 });
  // 단 순서로 늘어놓는다
  assert.deepEqual(collect(o)[0].items.map((x) => x.tier), [1, 1, 2, 3, 3, 3]);
});

test('세 단: 다른 법령의 조(“법 제10조”)나 요금을 안 낸 경우는 제재로 잇지 않는다 · “제4조부터 제6조까지”, “이 조례를 위반”', () => {
  const o = ord([
    art(4, '금지행위', '누구든지 거리에 광고물을 붙여서는 아니 된다.'),
    art(8, '납부', '사업자는 매월 점용료를 내야 한다. 사업자는 장부를 갖추어 두어야 한다.'),
    art(10, '권한의 위임', '법 제4조를 위반한 자에 대한 과태료의 부과ㆍ징수 권한은 구청장에게 위임한다.'),
    art(11, '급수정지', '시장은 제8조에 따른 요금을 납부하지 않는 경우 사용을 정지할 수 있다.'),
    art(12, '다른 조례', '「대전광역시 시험 조례」 제4조를 위반한 자에게는 과태료를 부과한다.'),
  ]);
  assert.deepEqual(sanctionsOf(o), []);
  const range = ord([art(9, '과태료', '제4조부터 제6조까지의 규정을 위반한 자에게는 과태료를 부과한다.')]);
  assert.deepEqual(sanctionsOf(range)[0].refs.map((r) => r.jo).sort(), ['제4조', '제5조', '제6조']);
  const list = ord([art(9, '과태료', '제4조, 제5조제2항 또는 제7조를 위반한 자에게는 10만원의 과태료를 부과한다.')]);
  assert.deepEqual(sanctionsOf(list)[0].refs, [{ jo: '제7조', hang: null }, { jo: '제5조', hang: '2' }, { jo: '제4조', hang: null }]);
  assert.equal(sanctionsOf(list)[0].text, '과태료(10만원)');
  const whole = ord([art(1, '목적', '이 조례는 「시험법」에 따라 필요한 사항을 정한다.'), art(4, '금지행위', '누구든지 거리에 광고물을 붙여서는 아니 된다.'), art(9, '과태료', '이 조례를 위반한 자에게는 과태료를 부과한다.')]);
  assert.match(byWhere(collect(whole)).get('제4조').why, /^이 조례를 어기면 제9조에 따라 과태료 대상입니다/);
});

test('세 단: 문장에 법 조문이 적힌 과태료는 3단, 그 과태료와 이어진 금지 조는 1단(제재 문장에 법 조문이 있다고 알려 준다)', () => {
  const o = ord([
    art(1, '목적', '이 조례는 「대기환경보전법」에 따라 필요한 사항을 정한다.'),
    art(4, '공회전의 제한', '자동차 운전자는 제한장소에서 5분을 초과하여 공회전을 하여서는 아니 된다.'),
    art(9, '과태료', '제4조를 위반한 자동차의 운전자에게는 법 제94조에 따라 5만원의 과태료를 부과한다.'),
  ]);
  const m = byWhere(collect(o));
  assert.equal(m.get('제4조').tier, 1);
  assert.match(m.get('제4조').why, /제4조를 어기면 제9조에 따라 과태료\(5만원\) 대상입니다.*제9조 문장에는 법 조문이 적혀 있습니다\.$/);
  assert.deepEqual([m.get('제9조').tier, m.get('제9조').cited, m.get('제9조').cite], [3, '법 제94조', '금전 제재']);
});

test('세 단: 괄호 안에만 적힌 법 조문은 근거로 치지 않는다(개인형 이동장치 조례 제3조제3항 놓침 사례) — 예전에는 알리지 않던 줄', () => {
  const s = '누구든지 개인형 이동장치를 주차가 허용되는 곳(법 제34조의2제1항제2호에 따른 장소를 말한다) 외의 장소에 무단으로 방치하여서는 아니 된다.';
  const o = ord([art(1, '목적', '이 조례는 「도로교통법」에 따라 필요한 사항을 정한다.'), art(3, '책무', s)]);
  const c = rightsCandidatesOf(o)[0];
  assert.deepEqual([c.sentCite, c.parenCite], [false, true]);
  const x = collect(o)[0].items[0];
  // 누구든지 구체적 행위(방치)를 막은 문장 — 불이익 조항이 없어도 확인 필요(2026. 12. 1. 전수 점검 놓침 사례)
  assert.equal(x.tier, 2);
  assert.match(x.why, /^누구든지 하지 못하게 막은 구체적 행위입니다/);
  assert.match(x.why, /괄호 안에 적힌 법 조문은 다른 내용을 설명한 말일 수 있어 근거로 치지 않았습니다/);
  // 제재 조가 있으면 1단으로 올라간다
  const o2 = ord([...o.articles, art(9, '과태료', '제3조를 위반한 자에게는 과태료를 부과한다.')]);
  assert.equal(byWhere(collect(o2)).get('제3조').tier, 1);
});

test('세 단: 허가·신고를 받아야만 할 수 있게 한 조항과 행정기관의 명령·제한은 1단 — 일이 생긴 뒤의 신고, 주던 지원의 중지·반환은 2단', () => {
  const one = (title, body) => collect(ord([art(1, '목적', '이 조례는 「시험법」에 따라 필요한 사항을 정한다.'), art(5, title, body)]))[0].items[0];
  assert.match(one('영업 신고', '영업을 하려는 자는 시장에게 신고하여야 한다.').why, /^허가를 받거나 신고를 해야만 할 수 있게 한 조항입니다/);
  assert.equal(one('현상변경', '건축주는 공사를 시작하기 전에 시장의 승인을 받아야 한다.').tier, 1);
  assert.equal(one('변경 신고', '사업자는 등록사항이 변경된 경우에는 그 사실을 시장에게 신고하여야 한다.').tier, 2);
  assert.match(one('조치 명령', '시장은 시설물의 소유자에게 철거를 명할 수 있다.').why, /^행정기관이 주민·사업자에게 직접 명령하거나 출입·검사할 수 있게 한 조항입니다/);
  assert.match(one('통행 제한', '시장은 보호구역에서 차량의 통행을 제한할 수 있다.').why, /^행정기관이 주민·사업자에게 직접 제한·중지할 수 있게 한 조항입니다/);
  // 주던 지원의 중지·반환은 지원 관계 안의 조건 — 2026. 12. 1. 전수 점검 뒤 참고로, 까닭은 ‘자세히’에
  const back = one('수당의 환수', '시장은 양육수당이 잘못 지급되었을 때에는 기한을 정하여 그 반환을 명할 수 있다.');
  assert.deepEqual([back.tier, back.basisKind], [3, 'selfRel']);
  assert.match(back.ground, /주던 지원을 멈추거나 돌려받는 것처럼/);
});

test('세 단: 법률 인용이 전혀 없는 조례가 행위와 과태료를 한 문장에 정하면 1단 안에서 ‘고칠 것’ · 한 줄도 사라지지 않는다(후보의 조·항마다 한 줄)', () => {
  const a = ord([art(1, '목적', '이 조례는 깨끗한 거리 조성을 목적으로 한다.'), art(4, '금지행위', '누구든지 거리에 광고물을 붙여서는 아니 된다.'), art(9, '과태료', '제4조를 위반한 자에게는 50만원 이하의 과태료를 부과한다.')]);
  const items = collect(a)[0].items;
  // 의무 조항을 따로 두고 그 위반에 과태료를 물리는 꼴 — 의무 조항(제4조)이 1단, 과태료 조항은 참고
  assert.deepEqual(items.map((x) => `${x.where}:${x.tier}:${x.verdict}`), ['제4조:1:check', '제9조:3:check']);
  assert.deepEqual(rightsTiers(collect(a)), { t1: 1, t2: 0, t3: 1, sure: 0 });
  // 행위와 과태료를 한 문장에 정한 꼴 — 의무 조항이 따로 없으므로 그 문장이 1단이고 ‘고칠 것’
  const direct = collect(ord([art(1, '목적', '이 조례는 깨끗한 거리 조성을 목적으로 한다.'), art(9, '과태료', '거리에 광고물을 붙인 자에게는 50만원 이하의 과태료를 부과한다.')]))[0].items;
  assert.deepEqual(direct.map((x) => `${x.where}:${x.tier}:${x.verdict}`), ['제9조:1:sure']);
  assert.match(direct[0].why, /이렇게 정해도 된다는 법률이 이 조례 어디에도 안 적혀 있습니다/);
  assert.deepEqual(rightsTiers(collect(ord([art(1, '목적', '이 조례는 깨끗한 거리 조성을 목적으로 한다.'), art(9, '과태료', '거리에 광고물을 붙인 자에게는 50만원 이하의 과태료를 부과한다.')]))), { t1: 1, t2: 0, t3: 0, sure: 1 });
  const o = tierOrd();
  const cands = rightsCandidatesOf(o);
  assert.equal(rightsItems(cands).length, new Set(cands.map((c) => c.where)).size);
  // 단이 없는 예전 검진 결과 — ‘고칠 것’만 1단, 나머지는 2단으로 본다
  assert.deepEqual([{ verdict: 'sure' }, { verdict: 'check', low: true }, { verdict: 'check', tier: 3 }].map(rightsTierOf), [1, 2, 3]);
});

test('보고서: 1단만 펼쳐 맨 위에, 2·3단은 접어서 — 맨 위 한 줄 요약, 쉬운 말, 법 조문 이름은 ‘왜 이걸 보나요?’에만', () => {
  const groups = collect(tierOrd());
  const html = renderCheckupReport(R(groups));
  const its = reportItems(html);
  // 3단 3건(과태료 조 포함)은 ‘참고’, 1단(어기면 불이익) 2건과 2단 1건은 세 칸 아래 ‘자동 판정이 어려운 것’ 칸(1단이 앞)
  assert.deepEqual(its.map((x) => [x.b, x.attrs.tier, !!x.attrs.fold]), [[3, '3', false], [3, '3', false], [3, '3', false], [4, '1', true], [4, '1', true], [4, '2', true]]);
  // 1단·2단은 ‘확인 필요’ 숫자에 세지 않는다
  assert.deepEqual(reportCounts(html), { 1: 0, 2: 0, 3: 3 });
  assert.deepEqual(reportUnsure(html), { n: 3, top: 3, items: 3, open: false });
  // 색만으로 가르지 않는다 — 꼬리표를 글자로 함께
  assert.deepEqual([...new Set(its.map((x) => x.grade))], ['참고', '자동 판정 어려움']);
  assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, ''), /낮춤|손봐야 할 수 있음<\/span>|한번 살펴보기<\/span>/);
  // 항목: 무엇이 문제 한 줄, 근거, 이렇게 하세요 — 2단·3단에도 할 일을 적는다
  const p4 = its.find((x) => x.where.startsWith('제4조'));
  assert.match(p4.prob, /^제4조를 어기면 제9조에 따라 과태료\(50만원 이하\) 대상입니다\. 근거 법률 조문이 이 문장에 적혀 있지 않습니다\.$/);
  assert.match(p4.todo, /^소관 법률에 “조례로 정한다”는 조문이 있는지 확인하고/);
  assert.ok(its.every((x) => x.prob && x.todo && x.basis.startsWith('조례 문장')));
  assert.match(its.find((x) => x.attrs.tier === '2').todo, /^급하지 않습니다\. 다음에 고칠 때 이 의무의 근거가 되는 법률이 있는지 살펴보세요/);
  assert.match(its.find((x) => x.attrs.tier === '3').todo, /^지금 할 일은 없습니다/);
  // 법 조문 이름은 ? 도움말과 맨 아래 설명에만 — 항목 글에는 되풀이하지 않는다
  assert.ok(its.every((x) => !/지방자치법 제28조/.test(x.prob + x.todo)));
  assert.match(html, /주민에게 의무·불이익을 주는 조항에 법률 근거가 적혀 있는지 봅니다/);
  assert.match(html, /"rights":\["주민 의무·불이익","[^"]*지방자치법 제28조제1항 단서/);
  assert.ok(its.every((x) => !/위법|무효|문제\s*(?:없|아님)/.test(x.prob + x.todo + x.basis)));
  // 세 단의 줄 모두 의견 열쇠가 붙는다(의견·해제 대상)
  for (const x of groups[0].items) assert.ok(html.includes(`data-op="${rowItemId(groups[0].ordinance, x)}"`), x.where);
  assert.equal(itemsOf(R(groups)).size, 6);
  // 1단·2단이 없으면 ‘참고’에만
  const calm = renderCheckupReport(R(collect(ord([art(6, '고객의 금지행위', '고객은 종사자에게 폭언을 하여서는 아니 된다.')]))));
  assert.deepEqual(reportCounts(calm), { 1: 0, 2: 0, 3: 1 });
  // 단이 없는 예전 검진 결과도 그대로 그린다(2단으로 본다)
  const old = renderCheckupReport(R([{ ordinance: groups[0].ordinance, items: [{ kind: 'rights', where: '제4조', title: '금지행위', text: '누구든지 …', cite: '금지·제한', target: RIGHTS_BASIS, verdict: 'check', low: true, reason: '법률 위임 근거를 확인하세요' }] }]));
  assert.deepEqual(reportItems(old).map((x) => [x.b, x.attrs.b, x.attrs.tier]), [[4, '2', '2']]);
});

test('의견·해제 겹치기: 해제된 줄은 단마다 따로 빼서 첫 화면의 1단 숫자를 맞춘다', () => {
  const html = renderCheckupReport(R(collect(tierOrd())));
  // 해제된 항목은 통째로 ‘검토 끝낸 것’으로 옮기고, 세 칸 숫자는 남은 항목의 칸(data-b)·곳 수(data-n)로 다시 센다
  const its = reportItems(html);
  assert.ok(its.every((x) => x.attrs.b && x.attrs.n && x.attrs.op));
  const run = (done) => runReportScript(html, its.map((x, i) => ({ b: x.b, group: x.group, depts: x.attrs.depts, n: x.attrs.n, text: x.text, gone: done.includes(i) })), {});
  assert.deepEqual([run([]).cnt, run([]).unsure], [{ 1: '0', 2: '0', 3: '3' }, '3']);
  assert.deepEqual(run([0]).cnt, { 1: '0', 2: '0', 3: '2' }); // 3단 한 건을 해제하면 ‘참고’가 2건
  // 1단·2단(자동 판정이 어려운 것)을 해제하면 따로 센 수만 줄고 세 칸 숫자는 그대로
  assert.deepEqual([run([3]).unsure, run([3, 5]).unsure, run([3, 5]).cnt], ['2', '1', { 1: '0', 2: '0', 3: '3' }]);
});

test('세 단 측정 뒤 고친 것: 줄여 부른 법 이름 인용 · 조례 시행규칙은 법령이 아님 · 시설 이용·입학 절차와 인사 명령·대부 물건 반환은 2단', () => {
  const one = (title, body) => collect(ord([art(1, '목적', '이 조례는 「시험법」에 따라 필요한 사항을 정한다.'), art(5, title, body)]))[0].items[0];
  // “근대문화유산법 제16조제1항에 따라” — 문장에 법 조문이 적힌 것(3단)
  const a = one('신고', '근대문화유산법 제16조제1항에 따라 신고하려는 자는 그 사실을 도지사에게 신고하여야 한다.');
  assert.deepEqual([a.tier, a.cited], [3, '근대문화유산법 제16조제1항']);
  assert.equal(one('방법', '사업자는 시장이 정한 방법 제3조의 예에 따라 신고하여야 한다.').cited, undefined);
  // 그 지자체의 조례 시행규칙을 적은 것은 법률 근거가 아니다 — 묻히지 않게 1단
  const b = one('일시사용 신고', '공공하수도를 일시 사용하고자 하는 자는 「함양군 하수도 사용 조례 시행규칙」에 따라 군수에게 신고하여야 한다.');
  assert.equal(b.tier, 1);
  assert.equal(one('일시사용 신고', '공공하수도를 일시 사용하고자 하는 자는 「하수도법 시행규칙」에 따라 군수에게 신고하여야 한다.').tier, 3);
  // 공공시설 이용·입학·회원 가입 절차
  for (const s of [
    '아트피아의 시설을 사용하고자 하는 자는 관장의 허가를 받아야 한다.',
    '대학에 입학하고자 하는 사람은 다음 각 호의 서류를 갖추어 등록하여야 한다.',
    '장난감도서관을 이용하려는 사람은 회원으로 등록하여야 한다.',
    '통합관제센터를 방문·출입하고자 하는 자는 군수의 사전 승인을 받아야 한다.',
  ]) {
    const x = one('절차', s);
    assert.equal(x.tier, 2, s);
    assert.match(x.why, /공공시설을 쓰거나 강좌·모임에 들어가려는 사람이 밟는 절차로 보입니다/);
  }
  assert.equal(one('일시사용 신고', '공공하수도를 일시 사용하고자 하는 자는 시장에게 신고하여야 한다.').tier, 1);
  // 인사 명령, 빌려준 물건의 반환 — 지원·대부·고용 관계 안의 조건(2026. 12. 1. 전수 점검 뒤 참고로)
  assert.equal(one('휴직', '도지사는 근로자가 질병 등의 사유로 휴직을 원하는 경우 휴직을 명할 수 있다.').tier, 3);
  assert.equal(one('관리', '군수는 관리를 소홀히 한다고 인정할 때에는 양수기의 반환 또는 시정을 명할 수 있다.').tier, 3);
});

test('안내문: 다른 조에 나온 법령은 이 조의 내용과 이어지는 위임 조문이 있을 때만 이름을 든다 — 신고자 비밀보장 조에 「지방공기업법」을 대지 않는다', async () => {
  const { delegationLinked } = await import('../src/checkup/rights.js');
  const { rightsBucket } = await import('../src/checkup/bucket.js');
  const o = ord([
    art(1, '목적', '이 조례는 공익신고를 활성화하기 위하여 필요한 사항을 정한다.'),
    art(3, '적용 범위', '이 조례는 「지방공기업법」 제49조에 따라 설립한 공사에도 적용한다.'),
    art(9, '신고자 비밀보장', '① 시장은 신고자의 신분을 보호하여야 한다.\n② 신고자 외의 사람은 신고자를 알아내기 위한 탐문을 하여서는 아니 된다.'),
    art(12, '경영평가 자료 제출', '사업자는 경영평가에 필요한 자료를 시장에게 제출하여야 한다.'),
  ]);
  // 지방공기업법의 위임 문장은 경영평가 이야기 — 비밀보장과 이어지지 않는다
  const laws = new Map([['지방공기업법', { law: { name: '지방공기업법', articles: [{ label: '제78조', title: '경영평가', text: '① 경영평가에 필요한 자료의 제출에 관한 사항은 조례로 정한다.' }] } }]]);
  const items = collect(o, laws)[0].items;
  const secret = items.find((x) => x.where.startsWith('제9조')), eva = items.find((x) => x.where.startsWith('제12조'));
  assert.ok(secret && eva, '항목은 빼지 않는다(놓침 금지)');
  assert.doesNotMatch(secret.reason + secret.why, /지방공기업법/);
  assert.match(secret.reason, /이 조에는 근거 법령이 적혀 있지 않습니다\. 이 조와 이어지는 위임 조문은 찾지 못했습니다 — 소관 법률\(이 조례의 주제와 같은 법\)에서 확인하세요\./);
  assert.deepEqual(secret.laws, []);
  // 제재 없는 금지는 3단 — 새 세 칸에서는 ‘참고’
  assert.equal(secret.tier, 3); assert.equal(rightsBucket(secret), 3);
  // 이어지는 조(경영평가 자료 제출)에는 그 법령 이름과 함께 알려 준다
  assert.match(eva.reason, /다른 조에서 「지방공기업법」을\(를\) 인용했습니다\. 그 법령에는 이 조와 이어져 보이는, 조례로 정하게 한 조문이 있습니다/);
  // 잇는 기준: 조 제목의 낱말, 또는 낱말 둘 이상(네 글자 이상이면 하나)이 한 위임 문장에 함께 나올 때. 애매하면 잇지 않는다
  assert.equal(delegationLinked('신고자 비밀보장', '신고자를 알아내기 위한 탐문', ['경영평가 ① 경영평가에 필요한 자료의 제출에 관한 사항은 조례로 정한다.']), false);
  assert.equal(delegationLinked('주차요금', '주차요금을 내야 한다', ['주차요금 ② 주차요금의 요율과 징수방법은 조례로 정한다.']), true);
  assert.equal(delegationLinked('지원', '사업자를 지원할 수 있다', ['지원 ① 지원에 필요한 사항은 조례로 정한다.']), false, '어느 법에나 있는 조 제목(지원)만으로는 잇지 않는다');
});

test('법률이 직접 정한 제재: 금주구역 음주 과태료는 「국민건강증진법」 제34조가 정한 것 — 빼지 않고 참고로, 법률에 과태료 조항이 없으면 그대로 1단', async () => {
  const { directFine } = await import('../src/checkup/rights.js');
  const { rightsBucket } = await import('../src/checkup/bucket.js');
  const o = ord([
    art(1, '목적', '이 조례는 「국민건강증진법」에 따라 건전한 음주문화 환경조성에 필요한 사항을 정한다.'),
    art(4, '금주구역의 지정', '① 구청장은 다음 각 호의 장소를 금주구역으로 지정할 수 있다.'),
    art(12, '과태료', '구청장은 제4조제1항에 따라 지정된 금주구역에서 음주행위를 한 자에게 5만원의 과태료를 부과ㆍ징수한다.'),
  ], '대전광역시 서구 건전한 음주문화 환경조성 및 지원에 관한 조례');
  const law = (articles) => new Map([['국민건강증진법', { law: { name: '국민건강증진법', articles } }]]);
  const withFine = law([
    { label: '제8조의4', title: '금주구역 지정', text: '① 지방자치단체는 조례로 다수인이 모이거나 오고가는 관할구역 안의 일정한 장소를 금주구역으로 지정할 수 있다.\n② 누구든지 금주구역에서 음주를 하여서는 아니 된다.' },
    { label: '제34조', title: '과태료', text: '① 다음 각 호의 자에게는 500만원 이하의 과태료를 부과한다.\n③ 다음 각 호의 어느 하나에 해당하는 자에게는 10만원 이하의 과태료를 부과한다.\n1. 제8조의4제2항을 위반하여 금주구역에서 음주를 한 사람\n④ 제1항부터 제3항까지의 규정에 따른 과태료는 대통령령으로 정하는 바에 따라 시장ㆍ군수ㆍ구청장이 부과ㆍ징수한다.' },
  ]);
  const fine = collect(o, withFine)[0].items.find((x) => x.where.startsWith('제12조'));
  assert.ok(fine, '항목은 빼지 않는다');
  assert.equal(fine.tier, 3); assert.equal(rightsBucket(fine), 3);
  assert.deepEqual(fine.direct, { law: '국민건강증진법', label: '제34조', hang: 3, cap: '10만원 이하' });
  assert.equal(fine.why, '법률이 직접 정한 과태료를 옮겨 적은 조항으로 보입니다.');
  assert.equal(fine.ground, '「국민건강증진법」 제34조제3항(10만원 이하)이 같은 행위에 과태료를 직접 정했습니다. 조례 문장에 그 조문을 근거로 적어 두면 좋습니다.');
  assert.equal(fine.todo, undefined);
  // 법률에 과태료 조항이 전혀 없으면 예전 그대로 1단(확인이 필요한 것의 맨 앞)
  const noFine = law([{ label: '제8조의4', title: '금주구역 지정', text: '① 지방자치단체는 조례로 금주구역을 지정할 수 있다.' }]);
  const plain = collect(o, noFine)[0].items.find((x) => x.where.startsWith('제12조'));
  assert.equal(plain.tier, 1); assert.equal(rightsBucket(plain), 2); assert.match(plain.why, /직접 물리는 조항입니다/);
  // 과태료 조가 있어도 그 행위가 적혀 있지 않으면 잇지 않는다
  assert.equal(directFine('금주구역에서 음주행위를 한 자에게 5만원의 과태료를 부과한다', [{ law: '가법', label: '제9조', text: '① 신고를 하지 아니한 자에게는 100만원 이하의 과태료를 부과한다.' }]), null);
});

// ── 위임 문제가 아닌 꼴은 지우지 않고 ‘참고’에 까닭과 함께 (2026. 12. 1.) — 빨강(고쳐야 함)은 0건이어야 한다 ──
// 보고서로 그려 ‘고쳐야 함’이 없고, 그 조가 ‘참고’에 한 줄 까닭과 ‘자세히’의 근거를 달고 남았는지 본다
const lowered = (groups, where) => {
  const html = renderCheckupReport(R(groups));
  assert.equal(reportCounts(html)[1], 0, '고쳐야 함(빨강)은 0건');
  const its = reportItems(html);
  assert.equal(its.length, groups.reduce((n, g) => n + g.items.length, 0), '찾은 줄은 하나도 빠지지 않는다');
  const it = its.find((x) => x.where.startsWith(where));
  assert.ok(it, `${where} 줄이 남아 있다`);
  assert.deepEqual([it.b, it.grade], [3, '참고'], where);
  assert.ok(it.prob && it.todo, '까닭 한 줄과 할 일');
  assert.doesNotMatch(it.prob + it.todo, /위법|무효|문제\s*(?:없|아님)|틀렸/);
  return it;
};

test('참고로 내림 ① 공공시설 운영상 제한(개방·출입 제한) — 불이익 조항이 가리키면 그대로 확인 필요', () => {
  const o = ord([
    art(1, '목적', '이 조례는 반려동물공원의 운영에 필요한 사항을 정한다.'),
    art(8, '출입 제한', '시장은 시설 보수 등 필요한 경우 반려동물공원의 출입을 제한할 수 있다.'),
    art(9, '개방시간', '시장은 기상 악화 등의 경우 공원의 개방시간을 제한할 수 있다.'),
  ]);
  const groups = collect(o);
  for (const w of ['제8조', '제9조']) {
    const x = groups[0].items.find((i) => i.where === w);
    assert.deepEqual([x.tier, x.basisKind, x.why], [3, 'facility', '시가 운영하는 시설의 이용 조건으로 보입니다(지방자치법 제161조제2항).']);
    const it = lowered(groups, w);
    assert.match(it.more, /근거: 시설의 개방·이용 시간이나 출입·이용 제한·정지는 시설 관리 조항/);
  }
  // 과태료 조항이 그 제한을 가리키면 낮추지 않는다(놓침 금지)
  const sanctioned = collect(ord([art(8, '출입 제한', '시장은 공원의 출입을 제한할 수 있다.'), art(12, '과태료', '제8조를 위반한 자에게는 10만원의 과태료를 부과한다.')]))[0].items.find((i) => i.where === '제8조');
  assert.equal(sanctioned.tier, 1); assert.equal(rightsBucket(sanctioned), 2);
});

test('참고로 내림 ② 법률이 직접 정한 금지·과태료를 옮겨 적은 것 — 「국민건강증진법」 제8조의4제2항, 제34조제3항제1호', () => {
  const o = ord([
    art(1, '목적', '이 조례는 「국민건강증진법」 제8조의4에 따라 금주구역 지정에 필요한 사항을 정한다.'),
    art(5, '금주구역에서의 금지', '누구든지 금주구역에서 음주를 하여서는 아니 된다.'),
    art(12, '과태료', '제5조를 위반하여 금주구역에서 음주를 한 사람에게는 5만원의 과태료를 부과한다.'),
  ], '대전광역시 시험 금주구역 조례');
  const LAW = new Map([['국민건강증진법', { law: { name: '국민건강증진법', articles: [
    { label: '제8조의4', title: '금주구역 지정', text: '① 지방자치단체는 조례로 다수인이 모이거나 오고가는 관할구역 안의 일정한 장소를 금주구역으로 지정할 수 있다.\n② 제1항에 따라 지정된 금주구역에서는 음주를 하여서는 아니 된다.' },
    { label: '제34조', title: '과태료', text: '③ 다음 각 호의 어느 하나에 해당하는 자에게는 10만원 이하의 과태료를 부과한다.\n1. 제8조의4제2항을 위반하여 금주구역에서 음주를 한 사람\n④ 제1항부터 제3항까지의 규정에 따른 과태료는 대통령령으로 정하는 바에 따라 시장ㆍ군수ㆍ구청장이 부과ㆍ징수한다.' },
  ] } }]]);
  const groups = collect(o, LAW);
  const m = byWhere(groups);
  assert.deepEqual([m.get('제5조').tier, m.get('제5조').basisKind, m.get('제5조').why], [3, 'directDuty', '법률이 직접 정한 의무를 옮겨 적은 조항으로 보입니다.']);
  assert.equal(m.get('제5조').ground, '「국민건강증진법」 제8조의4제2항과 같은 내용입니다. 그 조문(또는 그 조문을 준용하는 규정)이 직접 정한 것인지 보고, 조례 문장에 근거로 적어 두면 좋습니다.');
  assert.deepEqual([m.get('제12조').tier, m.get('제12조').basisKind], [3, 'directFine']);
  assert.match(m.get('제12조').ground, /^「국민건강증진법」 제34조제3항\(10만원 이하\)이 같은 행위에 과태료를 직접 정했습니다/);
  assert.match(lowered(groups, '제5조').more, /근거: 「국민건강증진법」 제8조의4제2항/);
  assert.match(lowered(groups, '제12조').more, /근거: 「국민건강증진법」 제34조제3항/);
  // 법률에 그런 금지 문장이 없으면 잇지 않는다 — 제5조는 과태료가 붙는 1단 그대로
  const bare = byWhere(collect(o, new Map([['국민건강증진법', { law: { name: '국민건강증진법', articles: [{ label: '제8조의4', title: '금주구역 지정', text: '① 지방자치단체는 조례로 금주구역을 지정할 수 있다.' }] } }]])));
  assert.equal(bare.get('제5조').tier, 1);
});

test('참고로 내림 ③ 지방자치법 제156조제2항 — 사용료 부정 면탈 5배 이내, 공공시설 부정사용 50만원 이하 · 넘으면 확인 필요', () => {
  const o = ord([
    art(1, '목적', '이 조례는 체육시설의 사용료 징수에 필요한 사항을 정한다.'),
    art(10, '과태료', '① 사기나 그 밖의 부정한 방법으로 사용료의 징수를 면한 자에게는 그 징수를 면한 금액의 5배 이내의 과태료를 부과한다. ② 공공시설을 부정사용한 자에게는 50만원 이하의 과태료를 부과한다.'),
  ]);
  const groups = collect(o);
  for (const w of ['제10조제1항', '제10조제2항']) {
    const x = groups[0].items.find((i) => i.where === w);
    assert.deepEqual([x.tier, x.basisKind, x.why], [3, 'law156', '지방자치법이 조례로 정하게 한 과태료로 보입니다.'], w);
    assert.match(lowered(groups, w).more, /근거: 지방자치법 제156조제2항: 사용료·수수료·분담금을 부정하게 면한 자에게는 면한 금액의 5배 이내/);
  }
  const over = collect(ord([art(10, '과태료', '부정한 방법으로 사용료의 징수를 면한 자에게는 그 징수를 면한 금액의 10배 이내의 과태료를 부과한다.')]))[0].items[0];
  assert.deepEqual([over.tier, over.basisKind, rightsBucket(over)], [1, 'over', 2]);
  assert.match(over.ground, /이 조항은 10배입니다/);
});

test('참고로 내림 ④ 지방자치법 제34조제1항 — 조례 위반 1천만원 이하 과태료는 그 의무 조항을 보게 한다', () => {
  const o = ord([
    art(1, '목적', '이 조례는 옥외 영업행위 정비에 필요한 사항을 정한다.'),
    art(4, '준수사항', '영업자는 보도에 물건을 쌓아 두어서는 아니 된다.'),
    art(11, '과태료', '제4조를 위반한 자에게는 100만원 이하의 과태료를 부과한다.'),
  ]);
  const groups = collect(o);
  const m = byWhere(groups);
  assert.deepEqual([m.get('제11조').tier, m.get('제11조').basisKind], [3, 'law34']);
  const it = lowered(groups, '제11조');
  assert.equal(it.todo, '과태료가 붙는 의무 조항(제4조)을 보세요.');
  assert.match(it.more, /근거: 지방자치법 제34조제1항: 조례를 위반한 행위에 1천만원 이하의 과태료를 조례로 정할 수 있습니다/);
  // 의무 조항은 낮추지 않는다 — 확인 필요의 맨 앞
  assert.deepEqual([m.get('제4조').tier, rightsBucket(m.get('제4조'))], [1, 2]);
});

test('참고로 내림 ⑤ 「질서위반행위규제법」은 절차 근거일 뿐 — 위임 근거로 치지 않고, 실제 근거가 지방자치법이면 참고', () => {
  const o = ord([
    art(1, '목적', '이 조례는 공원 질서 유지에 필요한 사항을 정한다.'),
    art(4, '금지행위', '누구든지 공원에서 노점을 하여서는 아니 된다.'),
    art(9, '과태료', '제4조를 위반한 자에게는 「질서위반행위규제법」에 따라 50만원 이하의 과태료를 부과한다.'),
    art(10, '부과ㆍ징수', '과태료는 「질서위반행위규제법」에서 정하는 바에 따라 시장이 부과ㆍ징수한다.'),
  ]);
  const groups = collect(o);
  const m = byWhere(groups);
  const fine = m.get('제9조');
  assert.deepEqual([fine.tier, fine.basisKind, fine.cited], [3, 'law34', undefined], '문장에 법 이름이 있어도 ‘근거가 적힌 것’으로 치지 않는다');
  assert.match(fine.ground, /「질서위반행위규제법」은 부과·징수 절차의 근거이고 위임 근거는 아닙니다/);
  assert.match(lowered(groups, '제9조').more, /질서위반행위규제법」은 부과·징수 절차의 근거/);
  // 조례의 다른 조에 질서위반행위규제법만 있으면 법률 인용이 없는 것으로 본다
  assert.deepEqual(m.get('제4조').laws, []);
  assert.doesNotMatch(m.get('제4조').reason + m.get('제4조').why, /질서위반행위규제법/);
  // 일반 근거(지방자치법)가 안 보이면 내리지 않는다 — 확인 필요, 까닭에 절차법이라는 말을 붙인다
  const plain = collect(ord([art(9, '과태료', '공원에서 노점을 한 자에게는 「질서위반행위규제법」에 따라 10만원의 과태료를 부과한다.')]))[0].items[0];
  assert.deepEqual([plain.tier, rightsBucket(plain)], [1, 2]);
  assert.match(plain.why, /질서위반행위규제법」은 부과·징수 절차의 근거이고 위임 근거는 아닙니다/);
});

test('참고로 내림 ⑥ 제재 없는 선언·권고형 금지 — 감정노동자 보호 조례의 “고객은 …하여서는 아니 된다”, 정보화 조례의 비슷한 문장', () => {
  const emo = ord([
    art(1, '목적', '이 조례는 「산업안전보건법」에 따라 감정노동자의 권리를 보호하는 데 필요한 사항을 정한다.'),
    art(5, '고객의 책무', '고객은 감정노동자에게 폭언, 폭행 등을 하여서는 아니 된다.'),
  ], '대전광역시 감정노동자 권리보호 등에 관한 조례');
  const info = ord([
    art(1, '목적', '이 조례는 「지능정보화 기본법」에 따라 시의 정보화 추진에 필요한 사항을 정한다.'),
    art(12, '건전한 정보문화', '누구든지 정보통신망을 이용하여 다른 사람의 명예를 훼손하는 정보를 유통하여서는 아니 된다.'),
  ], '대전광역시 정보화 조례');
  for (const [o, w] of [[emo, '제5조'], [info, '제12조']]) {
    const groups = collect(o);
    const x = groups[0].items.find((i) => i.where === w);
    assert.equal(x.tier, 3, o.name);
    assert.match(x.why, /당부에 가까운 조항으로 보입니다/);
    lowered(groups, w);
  }
});

test('근거 후보에서 뺌 ⑦ 정의 조항에서 이름만 빌린 법률, 조항 내용과 무관한 법령(지방공기업법)', () => {
  const def = ord([
    art(1, '목적', '이 조례는 경로당 운영에 필요한 사항을 정한다.'),
    art(2, '정의', '“노인”이란 「노인복지법」 제1조의2에 따른 노인을 말한다.'),
    art(5, '신고', '경로당을 운영하려는 자는 시장에게 신고하여야 한다.'),
  ]);
  const xd = collect(def, new Map([['노인복지법', { law: { name: '노인복지법', articles: [{ label: '제37조', title: '노인복지시설의 설치', text: '경로당의 운영에 필요한 사항은 조례로 정한다.' }] } }]]))[0].items[0];
  assert.deepEqual(xd.laws, []);
  assert.doesNotMatch(xd.reason + xd.why, /노인복지법/);
  const pub = ord([
    art(1, '목적', '이 조례는 공익신고자 보호에 필요한 사항을 정한다.'),
    art(3, '적용 범위', '이 조례는 시와 「지방공기업법」에 따른 지방공사에 적용한다.'),
    art(6, '신고자 비밀보장', '누구든지 신고자의 인적사항을 공개하여서는 아니 된다.'),
    art(9, '과태료', '제6조를 위반한 자에게는 100만원 이하의 과태료를 부과한다.'),
  ]);
  const laws = new Map([['지방공기업법', { law: { name: '지방공기업법', articles: [{ label: '제49조', title: '설립', text: '② 공사의 설립·운영에 필요한 사항은 조례로 정한다.' }] } }]]);
  const groups = collect(pub, laws);
  const x6 = byWhere(groups).get('제6조');
  assert.deepEqual(x6.laws, []);
  assert.doesNotMatch(x6.reason + x6.why, /지방공기업법/);
  // 지우지 않는다 — 과태료가 붙는 의무라 ‘자동 판정이 어려운 것’ 칸에 남는다, 빨강은 없음
  const html = renderCheckupReport(R(groups));
  assert.equal(reportCounts(html)[1], 0);
  assert.equal(reportItems(html).find((i) => i.where.startsWith('제6조')).b, 4);
});

// 2026. 12. 12. 조례가 설치ㆍ운영하는 공공시설 자체가 주어인 문장은 시가 하는 일 — 주민 의무로 잡지 않는다(전국 저장본 57건: 통합관제센터ㆍ공공승마장ㆍ복지관)
test('공공시설이 주어인 문장: 그 시설을 둔 조례이면 의무로 잡지 않고, 남의 시설ㆍ다른 조례면 그대로', async () => {
  const { limitsIn } = await import('../src/checkup/rights.js');
  const types = (s, ordName) => limitsIn(s, { ordName }).map((x) => x.type);
  assert.deepEqual(types('통합관제센터의 장소와 시설은 향후 확장성을 고려하여 구축하여야 한다', '가나시 영상정보처리기기 설치 및 통합관제센터 운영 조례'), []);
  assert.deepEqual(types('승마장 시설은 특별한 사유가 없으면 주민에게 개방하여야 한다', '가나군 공공승마장 관리ㆍ운영 조례'), []);
  assert.deepEqual(types('공동주택의 시설은 관리주체가 점검하여야 한다', '가나시 공동주택관리 조례'), ['duty']);
  assert.deepEqual(types('통합관제센터의 장소와 시설은 향후 확장성을 고려하여 구축하여야 한다', '가나시 개인정보 보호 조례'), ['duty']);
});

// 2026. 12. 12. 권리 선언 “차별받지 않아야 한다”는 의무가 아니다(고령친화도시 조례 기본이념 64건). 남에게 차별하지 말라는 금지는 그대로
test('“노인은 … 차별받지 않아야 한다”는 의무로 잡지 않는다', async () => {
  const { limitsIn } = await import('../src/checkup/rights.js');
  const types = (s) => limitsIn(s, { ordName: '가나시 고령친화도시 조성에 관한 조례' }).map((x) => x.type);
  assert.deepEqual(types('노인은 사회경제적ㆍ신체적 조건 때문에 차별받지 않아야 한다'), []);
  assert.deepEqual(types('노인은 존경받고 안정된 생활을 보장받아야 하며, 성별 조건 때문에 차별을 받지 않아야 한다'), []);
  assert.deepEqual(types('사업주는 노인을 이유로 고용에서 차별하여서는 아니 된다'), ['ban']);
});

// 2026. 12. 12. 주어 규칙 3차: 위촉ㆍ내부 사람과 지방자치단체 시설이 주어인 문장
test('선정 대리인ㆍ요금 수납 관리인ㆍ민간운영자ㆍ전세자ㆍ이ㆍ통장 인계ㆍ시설 개방은 주민 의무로 잡지 않는다', async () => {
  const { limitsIn } = await import('../src/checkup/rights.js');
  const resident = (s, ordName = '가나시 조례') => limitsIn(s, { ordName }).filter((x) => !x.staff).map((x) => x.type);
  assert.deepEqual(resident('선정 대리인은 임기가 종료하더라도 임기 중 맡은 사건의 대리 업무를 계속 수행하여야 한다', '가나시 시세 기본 조례'), []);
  assert.deepEqual(resident('제1항의 요금을 수납한 관리인은 전표를 읍ㆍ면장으로부터 발부받아 이용자에게 교부하고 다음날까지 세입조치하여야 한다'), []);
  assert.deepEqual(resident('이장이 그 직을 상실하였을 때에는 전임자는 7일 이내에 후임자에게 사무를 인계하여야 한다'), []);
  assert.deepEqual(resident('체육시설은 특별한 사유가 없는 한 지역 주민이 이용할 수 있도록 개방하여야 한다', '가나시 체육시설 관리 및 운영 조례'), []);
  // 사유 시설ㆍ학교를 열게 하는 문장은 그대로
  assert.notDeepEqual(resident('공동주택의 주민공동시설은 입주자 외의 주민에게 개방하여야 한다', '가나시 공동주택 관리 조례'), []);
  // 남이 선정한 대리인은 여전히 따로 본다(납세자의 대리인을 일반 규칙으로 거르지 않음)
  assert.notDeepEqual(resident('납세자는 대리인을 선임한 경우 위임장을 제출하여야 한다'), []);
});

// 2026. 12. 12. 인용 법령 없는 미해결 항목 정리(4차): 행정 쪽 사람ㆍ행정청 자기 사업ㆍ선언 문장
test('행정청 자기 사업 제한ㆍ위원 제척ㆍ시민 책임 선언ㆍ점검요원은 주민 의무로 잡지 않고, 포상금 신고자ㆍ관제센터 출입은 그대로', async () => {
  const { limitsIn } = await import('../src/checkup/rights.js');
  const res = (s, ordName = '가나시 조례') => limitsIn(s, { ordName }).filter((x) => !x.staff).map((x) => x.type);
  assert.deepEqual(res('다만, 시장은 재정여건을 고려하여 해당 연도의 지급대상을 제한할 수 있다', '가나시 청년기본소득 지급 조례'), []);
  assert.deepEqual(res('군수는 조명시설의 무분별한 설치를 억제하기 위하여 다음 각 호의 장소에는 설치를 제한할 수 있다', '가나군 가로등 및 보안등 설치ㆍ관리 조례'), []);
  assert.deepEqual(res('시민은 지역사회 구성원으로서 책임과 역할을 다하여야 한다'), []);
  assert.deepEqual(res('점검요원은 점검을 마친 날부터 7일 이내에 점검결과보고서를 시장에게 제출하여야 한다'), []);
  assert.deepEqual(res('구청장은 지도ㆍ감독 결과 시정이 필요한 경우 적절한 조치를 명할 수 있다', '가나구 스포츠클럽 육성 및 지원에 관한 조례'), []);
  // 포상금을 받으려는 신고자의 요건은 기존 판정(관계)대로, 관제센터 출입 승인은 공공시설 절차로 남긴다
  assert.notDeepEqual(limitsIn('신고자는 본인의 인적사항과 신고취지를 기재하여야 한다', { ordName: '가나시 부조리 행위 신고 포상금 지급 조례' }), []);
  assert.notDeepEqual(res('업무담당자 외에 통합관제센터를 방문ㆍ출입하고자 하는 자는 군수의 사전 승인을 받아야 한다'), []);
  // 시설 소유자에게 하는 시정 명령은 지원 조례라도 남긴다
  assert.notDeepEqual(res('구청장은 점검 결과 체육시설 소유자에게 시정을 명할 수 있다', '가나구 체육시설 안전 지원 조례'), []);
});

test('선량한 이용자로서의 의무ㆍ폭염 행동요령은 선언, 물가대책위 안건 제출 기관의 제안설명은 참고', async () => {
  const { limitsIn } = await import('../src/checkup/rights.js');
  const res = (s, ordName = '가나시 조례') => limitsIn(s, { ordName }).filter((x) => !x.staff).map((x) => x.type);
  assert.deepEqual(res('주민은 자치센터의 시설 등을 이용할 수 있으며, 선량한 이용자로서의 의무를 다하여야 한다'), []);
  assert.deepEqual(res('시민은 폭염특보가 발령한 경우 시에서 제공하는 폭염행동요령에 따라 행동하여야 한다'), []);
  assert.deepEqual(res('심의안건을 제출한 기관ㆍ단체는 그 대표 또는 대리인이 위원회에 출석하여 제출안건에 대한 제안설명을 하여야 한다', '가나구 물가대책위원회 설치 및 운영에 관한 조례'), []);
  // 구체적 행위를 정한 이용자 의무는 그대로
  assert.notDeepEqual(res('토지의 소유자는 도로를 훼손한 경우 원상복구하여야 한다'), []);
});

test('종량제봉투 판매인 준수사항은 참고(대행 관계), 전용수거용기 판매인은 그대로', async () => {
  const { limitsIn } = await import('../src/checkup/rights.js');
  const res = (s, ordName) => limitsIn(s, { ordName }).filter((x) => !x.staff).map((x) => x.type);
  assert.deepEqual(res('판매인은 종량제봉투의 판매가격을 판매소에 게시하여야 한다', '가나구 폐기물 관리 조례'), []);
  assert.notDeepEqual(res('전용수거용기의 판매인은 구청장에게 신고하여야 한다', '가나구 폐기물 관리 조례'), []);
});

test('지정 해제 뒤 지정서 반납ㆍ축제 추진주체ㆍ농업인대학 입학 등록ㆍ시험 의뢰인ㆍ융자 조기상환은 주민 의무로 잡지 않는다', async () => {
  const { limitsIn } = await import('../src/checkup/rights.js');
  const res = (s, ordName) => limitsIn(s, { ordName }).filter((x) => !x.staff).map((x) => x.type);
  assert.deepEqual(res('지정이 해제된 때에는 소유자는 지정서를 시장에게 지체 없이 반납하여야 한다', '가나시 향토문화유산 보호 조례'), []);
  assert.deepEqual(res('축제 추진주체는 축제 종료 후 30일 이내에 결과보고서를 제출하여야 한다', '가나시 축제 육성 및 지원 조례'), []);
  assert.deepEqual(res('분석을 의뢰하려는 자는 의뢰서와 시료를 제출하여야 한다', '가나군 농업기술센터 토양 분석 조례'), []);
  // 향토유산 소유자의 보존 의무는 그대로(법률 근거 확인 필요)
  assert.notDeepEqual(res('향토문화유산의 소유자는 원형을 보존하여야 한다', '가나시 향토문화유산 보호 조례'), []);
});

test('지원금ㆍ보조금 신청서ㆍ청구서 제출은 받는 쪽의 절차라 의무로 잡지 않는다', async () => {
  const { limitsIn } = await import('../src/checkup/rights.js');
  const res = (s) => limitsIn(s, { ordName: '가나군 행복택시 운행 지원 조례' }).filter((x) => !x.staff).map((x) => x.type);
  assert.deepEqual(res('운행자는 탑승비용 지원신청서를 작성하여 매월 군수에게 제출하여야 한다'), []);
  assert.notDeepEqual(res('운행자는 운행일지를 작성하여 매월 군수에게 제출하여야 한다'), []);
});

test('2026. 12. 13. 묶음 규칙: 부과권자ㆍ담배소매인 조사 기관ㆍ금연지도원ㆍ공영주차장 관리자ㆍ시설 주어 행정 의무ㆍ되려는 사람 신청서ㆍ분쟁조정 신청ㆍ집합건물 감독 중지ㆍ감사반원', async () => {
  const { limitsIn } = await import('../src/checkup/rights.js');
  const res = (s, ordName) => limitsIn(s, { ordName }).filter((x) => !x.staff).map((x) => x.type);
  assert.deepEqual(res('부과권자는 과태료를 부과하려는 경우에는 당사자에게 미리 통지하여야 한다', '가나시 수도 급수 조례'), []);
  assert.deepEqual(res('금연지도원은 직무를 수행할 때 증표를 지니고 관계인에게 보여주어야 한다', '가나시 금연환경 조성 조례'), []);
  assert.deepEqual(res('공영주차장 관리자는 주차장을 항상 청결하게 유지하여야 한다', '가나시 주차장 설치 및 관리 조례'), []);
  assert.deepEqual(res('가축분뇨 공공처리시설은 시장이 직접 관리ㆍ운영하여야 한다', '가나시 가축분뇨 관리 조례'), []);
  assert.deepEqual(res('가맹점이 되려는 자는 가맹점 등록신청서를 작성하여 시장에게 제출해야 한다', '가나시 가나사랑상품권 조례'), []);
  assert.deepEqual(res('분쟁의 조정을 원하는 자는 조정신청서를 위원회에 제출하여야 한다', '가나시 공동주택 관리 조례'), []);
  assert.deepEqual(res('감사반원은 감사 결과를 반장에게 보고하여야 한다', '가나시 공동주택 관리 조례'), []);
  // 동의 요건을 더한 분쟁조정 신청, 시설 소유자의 의무는 그대로
  assert.notDeepEqual(res('분쟁의 조정을 원하는 자는 입주자 2분의 1 이상의 동의를 받아 조정신청서를 제출하여야 한다', '가나시 공동주택 관리 조례'), []);
  assert.notDeepEqual(res('사업자는 운행일지를 작성하여 매월 시장에게 제출하여야 한다', '가나시 대중교통 조례'), []);
});

test('흡연자의 간접흡연 피해 방지 당부는 의무로 잡지 않고, 금연구역 흡연 금지는 남긴다', async () => {
  const { limitsIn } = await import('../src/checkup/rights.js');
  const res = (s) => limitsIn(s, { ordName: '가나시 금연환경 조성 및 간접흡연 피해방지 조례' }).filter((x) => !x.staff).map((x) => x.type);
  assert.deepEqual(res('흡연자는 다른 사람에게 간접흡연의 피해를 입히지 않도록 하여야 한다'), []);
  assert.deepEqual(res('흡연자는 다른 사람에게 간접흡연의 피해가 없도록 하여야 한다'), []);
  assert.notDeepEqual(res('흡연자는 금연구역에서 흡연하여서는 아니 된다'), []);
});
