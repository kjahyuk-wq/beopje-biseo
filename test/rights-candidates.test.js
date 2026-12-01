// 권리 제한 검사 — 조례 위임 조문 색인과 근거 후보(2026. 12. 1. 사용자 사례 1~7). 가짜 조례·가짜 법령으로만 확인한다(법제처·AI 조회 없음)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rightsCollector, delegationSourcesOf, delegCandidates, facilityLimit } from '../src/checkup/rights.js';
import { checkupItems } from '../src/report/checkup-items.js';

const art = (jo, title, body) => ({ label: `제${jo}조`, title, text: `제${jo}조(${title}) ${body}` });
const ord = (articles, name = '대전광역시 시험 조례') => ({ name, mst: String(name.length * 100 + articles.length), link: `https://example.test/${name.length}`, articles, kind: '조례', addenda: [], annexes: [] });
const meta = (o) => ({ name: o.name, mst: o.mst, link: o.link, department: '', kind: o.kind });
const lawMap = (...laws) => new Map(laws.map((l) => [l.name.replace(/\s+/g, ''), { law: l }]));
const collect = (o, laws = new Map()) => { const c = rightsCollector(); c.add(o, meta(o)); return c.groups(laws)[0]?.items ?? []; };
const at = (items, where) => items.find((x) => x.where === where);
const purpose = (...laws) => art(1, '목적', `이 조례는 ${laws.map((l) => `「${l}」`).join('와 ')}에 따라 필요한 사항을 정함을 목적으로 한다.`);
const report = (o, items) => checkupItems({ home: { org: '대전광역시' }, issues: [], gaps: [], terms: [], selfRefs: [], rights: [{ ordinance: meta(o), items }] }).filter((x) => x.src === 'rights');

test('사례 1: “제15조부터 제17조까지의 규정에 준하여 … 조례에 따라” — 범위 안 조문과 같은 문장이면 참고(자연환경보전조례 제8조)', () => {
  const law = { name: '시험자연환경보전법', articles: [
    art(17, '중지명령 등', '환경부장관은 생태ㆍ경관보전지역안에서 제15조제1항에 위반되는 행위를 한 사람에 대하여 그 행위의 중지를 명하거나 상당한 기간을 정하여 원상회복을 명할 수 있다.'),
    art(26, '시ㆍ도 생태ㆍ경관보전지역의 행위제한 등', '시ㆍ도지사는 제15조부터 제17조까지의 규정에 준하여 해당 지방자치단체가 정하는 조례에 따라 시ㆍ도 생태ㆍ경관보전지역의 보전ㆍ관리를 위하여 필요한 조치를 할 수 있다.'),
  ] };
  assert.deepEqual(delegationSourcesOf(law).mirrors.map((m) => [m.label, m.targets.map((t) => t.label)]), [['제26조', ['제17조']]]);
  const o = ord([purpose('시험자연환경보전법'), art(8, '중지명령 등', '시장은 생태ㆍ경관보전지역 안에서 제6조제1항에 위반되는 행위를 한 자에 대하여 그 행위의 중지를 명하거나 상당한 기간을 정하여 원상회복을 명할 수 있다.')], '대전광역시 자연환경보전조례');
  const x = at(collect(o, lawMap(law)), '제8조');
  assert.deepEqual([x.tier, x.basisKind], [3, 'deleg']);
  assert.equal(x.why, '「시험자연환경보전법」 제26조(제17조 준용)가 조례에 맡긴 내용으로 보입니다.');
  assert.match(x.ground, /제17조\(중지명령 등\)와 내용이 같아/);
  // 법 본문을 받아 두지 않았으면 예전 그대로(1단)
  assert.equal(at(collect(o), '제8조').tier, 1);
  // 과태료가 이 조를 가리키면 내리지 않는다
  const fined = ord([...o.articles, art(20, '과태료', '제8조에 따른 명령을 위반한 자에게는 100만원 이하의 과태료를 부과한다.')], '대전광역시 자연환경보전조례');
  assert.equal(at(collect(fined, lawMap(law)), '제8조').tier, 1);
});

test('사례 2: 시가 설치한 처리시설의 반입 제한 — 시설의 이용 조건(지방자치법 제161조제2항)으로 참고, 불이익 조항이 가리키면 그대로', () => {
  const s = '제4조에 따라 설치한 광역시설에 폐기물을 반입하고자 하는 자가 다음 각 호의 어느 하나에 해당하는 경우에는 폐기물의 반입을 제한할 수 있다';
  assert.equal(facilityLimit(s), true);
  assert.equal(facilityLimit('「폐기물관리법」 제29조에 따라 설치승인을 받은 처리시설의 반입을 제한할 수 있다'), false, '남이 설치승인을 받은 시설은 아니다');
  const o = ord([art(4, '광역시설의 설치', '시장은 「시험폐기물관리법」 제5조제1항에 따라 광역 폐기물처리시설을 설치ㆍ운영한다.'), art(5, '반입 제한', `① 시장은 ${s}.`)], '대전광역시 폐기물 관리 조례');
  const x = at(collect(o), '제5조제1항');
  assert.deepEqual([x.tier, x.basisKind, x.why], [3, 'facility', '시가 운영하는 시설의 이용 조건으로 보입니다(지방자치법 제161조제2항).']);
  assert.match(x.ground, /지방자치법 제161조제2항: 공공시설의 설치와 관리에 관하여 다른 법령에 규정이 없으면 조례로 정합니다/);
  const fined = ord([...o.articles, art(9, '과태료', '제5조제1항을 위반한 자에게는 50만원의 과태료를 부과한다.')], '대전광역시 폐기물 관리 조례');
  assert.equal(at(collect(fined), '제5조제1항').tier, 1);
});

// 「농수산물 유통 및 가격안정에 관한 법률」 제17조·같은 법 시행규칙 제16조(업무규정에 정할 사항)를 줄인 것
const marketLaw = { name: '시험농수산물유통법', articles: [art(17, '도매시장의 개설 등', '④ 광역시가 도매시장을 개설하려면 미리 업무규정과 운영관리계획서를 작성하여야 한다.\n⑦ 업무규정으로 정할 사항은 농림축산식품부령으로 정한다.')] };
const marketRule = { name: '시험농수산물유통법 시행규칙', articles: [art(16, '업무규정', '① 법 제17조제7항에 따라 도매시장의 업무규정에 정할 사항은 다음 각 호와 같다.\n1. 도매시장의 명칭ㆍ장소 및 면적\n12. 법 제32조 및 제37조에 따른 도매시장법인 또는 시장도매인의 매매방법에 관한 사항\n24. 법 제74조제1항에 따른 시설물의 사용기준 및 조치에 관한 사항\n37. 그 밖에 도매시장 개설자가 도매시장의 효율적인 관리ㆍ운영을 위하여 필요하다고 인정하는 사항')] };

test('사례 3: 업무규정 위임 — 경매·입찰 중지 명령은 ‘매매방법’ 후보로 참고, 시설 손상 보수·변상 명령은 시설 관리 조치로 참고(2026. 12. 1. 사용자 판단)', () => {
  const o = ord([purpose('시험농수산물유통법', '시험농수산물유통법 시행규칙'),
    art(45, '부정거래에 대한 조치', '시장은 경매 또는 입찰할 때 담합 등의 부정행위가 있거나, 매우 부당하다고 인정될 경우에는 이를 중지, 재경매 또는 재입찰을 명할 수 있다.'),
    art(68, '보수명령', '시장은 도매시장시설을 손상하게 한 자에 대하여 보수를 명하거나 그 소요경비의 변상을 명할 수 있다.')], '대전광역시 농수산물도매시장 관리ㆍ운영 조례');
  const items = collect(o, lawMap(marketLaw, marketRule));
  const a = at(items, '제45조');
  assert.deepEqual([a.tier, a.basisKind], [3, 'deleg']);
  assert.equal(a.why, '업무규정으로 정할 사항으로 보입니다(「시험농수산물유통법 시행규칙」 제16조제1항).');
  assert.match(a.ground, /^근거 후보: 「시험농수산물유통법 시행규칙」 제16조제1항제12호\(“법 제32조 및 제37조에 따른 도매시장법인 또는 시장도매인의 매매방법에 관한 사항”\)/);
  const b = at(items, '제68조');
  assert.deepEqual([b.tier, b.basisKind], [3, 'facility']);
  assert.equal(b.why, '시가 운영하는 시설의 관리 조치로 보입니다(지방자치법 제161조제2항, 「시험농수산물유통법 시행규칙」 제16조제1항제24호).');
  assert.match(b.ground, /“법 제74조제1항에 따른 시설물의 사용기준 및 조치에 관한 사항”/);
  // 업무규정 색인이 없는 조례(공급규정뿐)이거나, 과태료가 그 조를 가리키면 내리지 않는다
  const fined = ord([...o.articles, art(80, '과태료', '제68조에 따른 명령을 위반한 자에게는 50만원의 과태료를 부과한다.')], '대전광역시 농수산물도매시장 관리ㆍ운영 조례');
  assert.equal(at(collect(fined, lawMap(marketLaw, marketRule)), '제68조').tier, 1);
  assert.equal(at(collect(o), '제68조').tier, 1, '법 본문을 받아 두지 않았으면 예전 그대로');
});

test('사례 5: 재정 내부 관리 조례의 막연한 “…하려는 자” — 시 세입 관리 내부 사무로 참고(2026. 12. 1. 사용자 판단). 판매인·구입한 자는 그대로', () => {
  const o = ord([art(1, '목적', '이 조례는 「지방자치법」 제156조에 따라 수입증지에 관한 사항을 정함을 목적으로 한다.'),
    art(4, '계기의 사용 등', '① 계기를 사용하거나 폐기하려는 자는 시장에게 인가요청서를 제출하여 시장으로부터 계기의 사용인가 또는 폐기인가를 받아야 한다.'),
    art(5, '계기 관리책임자', '본청 또는 소속기관에서 계기를 사용하는 경우 해당 부서의 장은 소속공무원 중에서 계기 관리책임자를 지정하여야 한다.'),
    art(7, '판매인의 의무', '① 수입증지 판매인은 판매대장을 비치하고 판매 현황을 기록하여야 한다.')], '대전광역시 수입증지 조례');
  const x = at(collect(o, lawMap({ name: '지방자치법', articles: [art(156, '사용료의 징수조례 등', '① 사용료ㆍ수수료 또는 분담금의 징수에 관한 사항은 조례로 정한다.')] })), '제4조제1항');
  assert.deepEqual([x.tier, x.basisKind, x.why], [3, 'internal', '시 세입 관리 내부 사무로 보입니다(지방자치법 제156조제1항).']);
  assert.match(x.ground, /“소속공무원”·“관리책임자”|“관리책임자”/);
  assert.equal(x.cands, undefined, '지방자치법 같은 일반법은 근거 후보로 들지 않는다');
  // 주어가 판매인으로 분명하면 내리지 않는다
  assert.notEqual(at(collect(o), '제7조제1항').tier, 3);
  // 같은 조례에 행정 내부 사람이 나오지 않으면 내리지 않는다
  const bare = ord([o.articles[0], o.articles[1]], '대전광역시 수입증지 조례');
  assert.notEqual(at(collect(bare), '제4조제1항').tier, 3);
  // 재정 내부 관리 조례가 아니면 내리지 않는다
  const other = ord([art(1, '목적', '이 조례는 옥외광고물에 관한 사항을 정함을 목적으로 한다.'), ...o.articles.slice(1)], '대전광역시 옥외광고물 조례');
  assert.notEqual(at(collect(other), '제4조제1항').tier, 3);
});

test('사례 6: 지방세 신고·계량기 의무 — 같은 세목의 “조례로 정하는 바에 따라 신고하고 납부” 조문을 근거 후보로 참고(시세 조례 제13조제5항)', () => {
  const tax = { name: '시험지방세법', articles: [art(147, '부과ㆍ징수', '① 특정자원분 지역자원시설세의 납기와 징수방법은 다음 각 호에서 정하는 바와 같다.\n1. 지역자원시설세는 신고납부의 방법으로 징수한다.\n2. 제1호에 따라 지역자원시설세를 신고납부하는 경우 납세의무자는 산출한 세액을 지방자치단체의 장에게 조례로 정하는 바에 따라 신고하고 납부하여야 한다.\n⑥ 지역자원시설세를 부과할 지역과 부과ㆍ징수에 필요한 사항은 해당 지방자치단체의 조례로 정하는 바에 따른다.')] };
  const o = ord([art(13, '지하수에 대한 지역자원시설세의 신고납부 및 부과징수', '① 「시험지방세법」 제147조제1항제2호에 따른 납세의무자는 세액을 다음 달 말일까지 시장에게 신고하고 납부하여야 한다. ② 지하수를 채수하여 먹는 물로 제조ㆍ판매하거나 목욕용수로 이용하려는 자는 채수공과 연결되는 채수관에 사용량을 확인할 수 있는 채수계량기를 설치하고 시장에게 신고하여야 한다.')], '대전광역시 시세 조례');
  const x = at(collect(o, lawMap(tax)), '제13조제2항');
  assert.deepEqual([x.tier, x.basisKind], [3, 'deleg']);
  assert.match(x.why, /^법률이 조례에 맡긴 내용으로 보입니다\(「시험지방세법」 제147조제1항제2호(?: 등)?\)\.$/);
  assert.match(x.ground, /근거 후보: 「시험지방세법」 제147조제1항제2호/);
});

test('사례 7: 공공하수도 일시사용 신고 — 「하수도법」 제65조제1항(사용료 징수는 조례로)을 근거 후보로 참고, 보고서 ‘자세히’에 후보 조문', () => {
  const law = { name: '시험하수도법', articles: [
    art(27, '배수설비의 설치 등', '⑥ 제5항에 따라 배수설비의 준공검사를 받은 자는 다음 각 호의 어느 하나에 해당하는 경우에는 지방자치단체의 조례로 정하는 바에 따라 공공하수도관리청에 신고하여야 한다.'),
    art(65, '사용료 등', '①공공하수도관리청은 공공하수도를 점용 또는 사용하는 자로부터 점용료 또는 사용료를 징수할 수 있다. 이 경우 점용료 또는 사용료의 징수에 관하여는 대통령령으로 정하는 기준에 따라 해당 지방자치단체의 조례로 정한다.'),
  ] };
  const o = ord([purpose('시험하수도법'), art(6, '일시사용 신고', '토목공사 또는 건축공사, 그 밖의 사유로 공공하수도를 일시 사용하고자 하는 자는 시장에게 신고하여야 한다.')], '대전광역시 하수도 사용 조례');
  const x = at(collect(o, lawMap(law)), '제6조');
  assert.deepEqual([x.tier, x.basisKind], [3, 'deleg']);
  assert.equal(x.why, '법률이 조례에 맡긴 내용으로 보입니다(「시험하수도법」 제65조제1항 등).');
  assert.match(x.cands[0], /^「시험하수도법」 제65조제1항\(“공공하수도관리청은 공공하수도를 점용 또는 사용하는 자로부터/);
  const [it] = report(o, [x]);
  assert.equal(it.bucket, 3);
  assert.equal(it.prob, '법률이 조례에 맡긴 내용으로 보입니다(「시험하수도법」 제65조제1항 등).');
  assert.ok(it.more.some((m) => /^근거: 근거 후보: 「시험하수도법」 제65조제1항/.test(m)));
});

test('놓침 막기: 불이익 조항이 가리키는 조는 근거 후보가 있어도 확인 필요 — 후보 조문만 보여 준다', () => {
  const law = { name: '시험하수도법', articles: [art(65, '사용료 등', '① 공공하수도관리청은 공공하수도를 사용하는 자로부터 사용료를 징수할 수 있다. 이 경우 사용료의 징수에 관하여는 조례로 정한다.')] };
  const o = ord([purpose('시험하수도법'), art(6, '일시사용 신고', '공공하수도를 일시 사용하고자 하는 자는 시장에게 신고하여야 한다.'), art(20, '과태료', '제6조를 위반하여 신고하지 아니한 자에게는 20만원의 과태료를 부과한다.')], '대전광역시 하수도 사용 조례');
  const x = at(collect(o, lawMap(law)), '제6조');
  assert.equal(x.tier, 1);
  assert.match(x.cands[0], /^「시험하수도법」 제65조제1항/);
  const [it] = report(o, [x]);
  assert.equal(it.bucket, 2);
  assert.ok(it.more.some((m) => /^근거 후보: 「시험하수도법」 제65조제1항.*맞는 근거인지 확인하세요/.test(m)));
});

test('근거 후보 맞대기 — 행위 낱말과 대상 낱말이 같은 문장에 함께 나올 때만. 조 제목의 넓은 말·한 항의 다른 문장으로는 잇지 않는다', () => {
  // 「건축법」 제22조제2항 — 조례 문장은 단서(“조례로 정하는 건축물”)에만 있다. 사전검사 결과 반영 후 사용승인 신청(전수 점검 맞음)은 잇지 않는다
  const law = { name: '시험건축법', articles: [art(22, '건축물의 사용승인', '② 허가권자는 사용승인신청을 받은 경우 검사를 실시하고, 검사에 합격된 건축물에 대하여는 사용승인서를 내주어야 한다. 다만, 해당 지방자치단체의 조례로 정하는 건축물은 사용승인을 위한 검사를 실시하지 아니하고 사용승인서를 내줄 수 있다.')] };
  const src = (n) => (n === '시험건축법' ? delegationSourcesOf(law) : null);
  assert.deepEqual(delegCandidates({ title: '건축물 시설주의 의무', sentence: '시설주는 시장으로부터 통보받은 사전검사 결과 내용을 반영한 후 결과보고서를 첨부하여 시장에게 사용 승인을 신청하여야 한다' }, { laws: ['시험건축법'], sources: src }), []);
  // 과태료·벌칙 조는 색인에 넣지 않는다
  const fine = { name: '시험법', articles: [art(30, '과태료', '① 공공하수도를 무단 사용한 자에게는 조례로 정하는 바에 따라 과태료를 부과한다.')] };
  assert.deepEqual(delegationSourcesOf(fine).index, []);
});
