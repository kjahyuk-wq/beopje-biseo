// 권리 제한 검사 — 손으로 확인한 근거 표(config/rights-basis.json)와 근거를 단 일반 규칙(2026. 12. 2.)
// 실제 조례 문형을 지역 이름만 바꿔 쓴다(법제처·AI 조회 없음). 사례: regulation-review/정확도측정_2026-11/권리제한_근거수작업_2026-12-02.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rightsCollector } from '../src/checkup/rights.js';
import { loadRightsBasis, manualBasis, ruleLowers, isSidoOrdinance } from '../src/checkup/rights-basis.js';

const art = (jo, title, body) => ({ label: `제${jo}조`, title, text: `제${jo}조(${title}) ${body}` });
const ord = (articles, name) => ({ name, mst: String(name.length * 100 + articles.length), link: `https://example.test/${name.length}`, articles, kind: '조례', addenda: [], annexes: [] });
const meta = (o) => ({ name: o.name, mst: o.mst, link: o.link, department: '', kind: o.kind });
const collect = (o) => { const c = rightsCollector(); c.add(o, meta(o)); const gs = c.groups(new Map()); return gs.flatMap((g) => g.items); };
// 한 항만 있는 조는 ‘제N조’로 잡힌다
const at = (items, where) => items.find((x) => x.where === where) ?? items.find((x) => where.startsWith(`${x.where}제`));
const purpose = (law) => art(1, '목적', `이 조례는 「${law}」에서 위임된 사항과 그 시행에 필요한 사항을 규정함을 목적으로 한다.`);

test('근거 표: 모든 줄에 법령·조문·확인한 원문·핵심어가 있고, 일반 규칙마다 근거 칸이 있다', () => {
  const t = loadRightsBasis();
  assert.ok(t.entries.length >= 30);
  for (const e of t.entries) {
    assert.ok(e.id && e.law && e.at && e.quote && e.keys?.length, e.id);
    assert.match(e.at, /^제\d+조/, e.id);
    assert.ok(['direct', 'deleg', 'fine', 'charge'].includes(e.kind), e.id);
  }
  for (const r of t.rules) {
    assert.ok(r.basis?.length, r.id);
    // 근거가 ‘우리 판단’뿐인 규칙은 낮추지 않는다
    if (r.basis.every((b) => /우리 판단/.test(b))) assert.equal(r.lower, false, r.id);
    if (r.lower) assert.ok(r.basis.some((b) => /^[①②③]/.test(b)), `${r.id}: 낮추는 규칙은 ①②③ 근거가 있어야`);
  }
  assert.equal(ruleLowers('applicant'), false);
  assert.equal(ruleLowers('basis-table'), true);
});

test('근거 표가 없으면 아무것도 낮추지 않는다(놓침 금지)', () => {
  const empty = { entries: [], rules: [] };
  const g = { title: '저공해조치 명령', sentences: ['시장은 저공해조치대상자동차를 소유한 자에게 저공해조치를 하도록 명령할 수 있다'] };
  assert.equal(manualBasis(g, { ordName: '가나광역시 자동차 배출가스 저감에 관한 조례', allText: '「대기환경보전법」' }, empty), null);
});

test('시ㆍ도 조례 가리기', () => {
  assert.equal(isSidoOrdinance('가나광역시 위험물안전관리 조례'), true);
  assert.equal(isSidoOrdinance('가나특별시무형유산 보전 및 진흥에 관한 조례'), true);
  assert.equal(isSidoOrdinance('경기도 가나시 수도 조례'), false);
  assert.equal(isSidoOrdinance('가나시 수도 조례'), false);
  assert.equal(isSidoOrdinance('가나광역시 다라구 주차장 조례'), false);
});

test('대기환경보전법 제58조제1항: 저공해조치 명령은 법률이 조례에 맡긴 것 — 참고로 내리고 근거와 원문을 보인다(부산·수원·서울·대전 같은 문형)', () => {
  const o = ord([purpose('대기환경보전법'), art(7, '저공해조치 명령', '① 시장은 저공해조치대상자동차를 소유한 자에게 저공해조치를 하도록 명령할 수 있다.')], '가나광역시 자동차 배출가스 저감에 관한 조례');
  const x = at(collect(o), '제7조제1항');
  assert.equal(x.tier, 3);
  assert.equal(x.basisKind, 'manual');
  assert.equal(x.basisId, 'air-58-1');
  assert.equal(x.why, '법률이 조례에 맡긴 내용으로 보입니다(근거: 「대기환경보전법」 제58조제1항).');
  assert.match(x.ground, /“시ㆍ도지사 또는 시장ㆍ군수는 … 자동차 및 건설기계의 소유자에게 그 시ㆍ도 또는 시ㆍ군의 조례에 따라/);
  assert.match(x.ground, /config\/rights-basis\.json/);
  // 조례가 그 법령을 인용하지 않았으면 표를 쓰지 않는다
  const o2 = ord([art(7, '저공해조치 명령', '① 시장은 저공해조치대상자동차를 소유한 자에게 저공해조치를 하도록 명령할 수 있다.')], '가나광역시 자동차 배출가스 저감에 관한 조례');
  assert.notEqual(at(collect(o2), '제7조제1항')?.basisKind, 'manual');
});

test('물환경보전법 제51조: 공공폐수처리시설 유입처리 승인·배수설비 승인은 법률이 직접 정함', () => {
  const o = ord([purpose('물환경보전법'),
    art(4, '유입처리 승인', '① 공공폐수처리시설에 오수ㆍ폐수를 유입 처리하고자 하는 사업자는 별지 제1호서식에 따라 시장에게 유입처리 승인을 받아야 한다.'),
    art(5, '배수설비 설치', '② 제1항에 따른 배수설비를 설치하고자 하는 자는 별지 제3호서식에 따라 시장의 사전 승인을 받아야 한다.')], '가나광역시 공공폐수처리시설 운영 및 비용부담 조례');
  const items = collect(o);
  assert.equal(at(items, '제4조제1항').basisId, 'water-51-3');
  assert.equal(at(items, '제5조제2항').basisId, 'water-51-5');
  assert.match(at(items, '제4조제1항').why, /직접 정한 의무·권한.*「물환경보전법」 제51조제3항/);
});

test('놓침 막기: 법 이름만 같고 조례가 넓힌 것은 표로 내리지 않는다', () => {
  // 비산먼지 조례의 개선명령(수원 W1-058, 진짜 문제) — 소음ㆍ진동관리법 제38조는 운행차 개선명령이다
  const dust = ord([purpose('소음ㆍ진동관리법'), art(13, '개선명령', '③ 시장은 제8조 및 제9조를 위반한 공사장의 사업자에게 개선명령을 할 수 있다.')], '가나시 생활소음ㆍ진동과 비산먼지 저감에 관한 조례');
  assert.notEqual(at(collect(dust), '제13조제3항')?.basisKind, 'manual');
  // 시지정문화유산을 시 밖으로 반출하는 허가(부산 B1-054, 애매) — 제74조제1항은 국외 수출·반출만 준용
  const out = ord([purpose('문화유산의 보존 및 활용에 관한 법률'), art(12, '반출 허가', '② 시지정문화유산을 시 관할구역 밖으로 반출하려는 자는 시장의 허가를 받아야 한다.')], '가나광역시 문화유산의 보존 및 활용에 관한 조례');
  assert.notEqual(at(collect(out), '제12조제2항')?.basisKind, 'manual');
  // 도로법 제35조 공사시행 명령에 조례가 더한 기한(“20일 이내에 완료”)
  const road = ord([purpose('도로법'), art(3, '횡단차도 설치', '① 시장은 보도구역 내에 횡단차도를 설치할 때 해당 원인자에게 횡단차도설치공사의 시행을 명할 수 있다. ② 제1항의 공사시행명령을 받은 원인자는 명령서 접수일부터 20일 이내에 횡단차도설치공사를 완료하여야 한다.')], '가나광역시 보도구역 내 횡단차도 설치에 관한 조례');
  const items = collect(road);
  assert.equal(at(items, '제3조제1항').basisId, 'road-35-1');
  assert.notEqual(at(items, '제3조제2항')?.basisKind, 'manual', '조례가 더한 기한은 남긴다');
});

test('‘누구든지’ 금지: 법률이 ‘누구든지’ 금지를 직접 정한 줄로만 내린다', () => {
  const smoke = ord([purpose('국민건강증진법'), art(5, '금연구역의 지정', '④ 누구든지 제1항에 따라 지정된 금연구역에서 흡연을 해서는 아니된다.')], '가나특별시 금연환경 조성 및 간접흡연 피해방지조례');
  const x = at(collect(smoke), '제5조제4항');
  assert.equal(x.basisId, 'smoke-9-7');
  assert.equal(x.tier, 3);
  // 같은 도로법을 인용해도 ‘누구든지 방치 금지’는 표에 없다 — 그대로 둔다
  const pm = ord([purpose('도로법'), art(3, '이용자의 준수사항', '③ 누구든지 개인형 이동장치를 보도에 방치하여서는 아니 된다. 도로를 점용하는 경우 원상회복하여야 한다.')], '가나시 개인형 이동장치 안전 조례');
  assert.notEqual(at(collect(pm), '제3조제3항')?.basisKind, 'manual');
});

test('과태료 줄: 법이 정한 상한 안이고 시ㆍ도 조례일 때만(위험물안전관리법 제39조제6항 200만원)', () => {
  const body = (won) => [purpose('위험물안전관리법'), art(8, '과태료', `① 소방본부장은 다음 각 호의 어느 하나에 해당하는 자에 대하여 ${won} 이하의 과태료를 부과한다. 1. 제4조를 위반하여 승인을 받지 아니한 자`)];
  assert.equal(at(collect(ord(body('100만원'), '가나광역시 위험물안전관리 조례')), '제8조제1항').basisId, 'danger-39-6');
  assert.notEqual(at(collect(ord(body('300만원'), '가나광역시 위험물안전관리 조례')), '제8조제1항')?.basisKind, 'manual', '상한을 넘으면 남긴다');
  assert.notEqual(at(collect(ord(body('100만원'), '경기도 가나시 위험물안전관리 조례')), '제8조제1항')?.basisKind, 'manual', '시ㆍ도 조례가 아니면');
});

test('일반 규칙 affiliate-staff: 공사 설치 조례의 지출원, 주식회사 설립 조례의 회사(지방공기업법 제73조·출자출연법 제18조)', () => {
  const a = ord([art(16, '회계처리', '② 지출원은 회계업무 처리 시 제1항에 따른 전자적 회계시스템을 이용하여야 한다.')], '가나교통공사 설치 조례');
  assert.deepEqual([at(collect(a), '제16조제2항').tier, at(collect(a), '제16조제2항').basisKind], [3, 'staff']);
  const b = ord([art(6, '사업계획', '① 회사는 회계연도마다 사업계획 등을 작성하고, 그에 따른 예산을 회계연도 개시 전까지 편성하여야 한다.')], '가나그린에너지 주식회사 설립 및 운영에 관한 조례');
  assert.deepEqual([at(collect(b), '제6조제1항').tier, at(collect(b), '제6조제1항').basisKind], [3, 'staff']);
  // 세운 조례가 아니면 ‘직원’이라도 묶지 않는다
  const c = ord([art(6, '준수사항', '① 사업자는 회계연도마다 사업계획을 작성하여 시장에게 제출하여야 한다.')], '가나시 에너지 조례');
  assert.notEqual(at(collect(c), '제6조제1항')?.basisKind, 'staff');
});

test('일반 규칙 civil-servant: 공무국외출장 조례의 출장자 의무는 공무원 복무(지방공무원법 제59조)', () => {
  const o = ord([art(11, '출장 중 보고', '① 공무국외출장자는 국외에서 업무 수행 중 특수한 사정이 발생하였을 때에는 즉시 시장에게 보고하여야 한다.')], '가나광역시 공무국외출장 조례');
  const x = at(collect(o), '제11조제1항');
  assert.deepEqual([x.tier, x.basisKind], [3, 'internal']);
  assert.match(x.ground, /지방공무원법 제59조: 공무원의 복무에 필요한 사항은/);
});

test('일반 규칙 facility-inside: 시설 조례 안의 행위 제한, 공중화장실 개방시간(지방자치법 제161조제2항)', () => {
  const m = ord([art(6, '관람 제한', '② 시장은 박물관 내에서 다음 각 호의 행위를 제한할 수 있다. 1. 흡연 2. 음식물 반입')], '가나근현대역사관 운영 조례');
  assert.deepEqual([at(collect(m), '제6조제2항').tier, at(collect(m), '제6조제2항').basisKind], [3, 'facility']);
  const t = ord([art(11, '개방시간', '② 다만, 공중화장실의 상시 개방이 어려운 경우에는 다음 각 호와 같이 개방시간을 제한할 수 있다.')], '가나시 공중화장실 설치 및 관리 조례');
  assert.deepEqual([at(collect(t), '제11조제2항').tier, at(collect(t), '제11조제2항').basisKind], [3, 'facility']);
  // 시설 조례가 아니면 ‘행위 제한’을 내리지 않는다
  const n = ord([art(6, '행위 제한', '② 시장은 하천구역 내에서 다음 각 호의 행위를 제한할 수 있다.')], '가나시 하천 관리 조례');
  assert.notEqual(at(collect(n), '제6조제2항')?.basisKind, 'facility');
});

test('일반 규칙 fee-evasion: 부정한 방법으로 사용료를 내지 아니한 자의 3배 과태료(지방자치법 제156조제2항)', () => {
  const o = ord([art(69, '과태료', '② 시장은 거짓 그 밖의 부정한 방법으로 제33조에 따른 사용료를 내지 아니한 자에게는 내야 할 사용료의 3배에 해당하는 과태료를 부과한다.')], '가나특별시 국가유산 보존 및 활용에 관한 조례');
  const x = at(collect(o), '제69조제2항');
  assert.deepEqual([x.tier, x.basisKind], [3, 'law156']);
  // 6배는 범위 밖 — 1단
  const o6 = ord([art(69, '과태료', '② 시장은 거짓 그 밖의 부정한 방법으로 제33조에 따른 사용료를 내지 아니한 자에게는 내야 할 사용료의 6배에 해당하는 과태료를 부과한다.')], '가나특별시 국가유산 보존 및 활용에 관한 조례');
  assert.equal(at(collect(o6), '제69조제2항').tier, 1);
});

test('부담금 줄(charge): 법이 정한 부담금 부과·납부는 금전 문장이어도 낮추고, 가산금·하수도/상수도 혼동은 막는다(2026. 12. 8.)', () => {
  const pay = { title: '유지관리비의 부과 및 납부', sentences: ['사업자는 제1항에 따른 부담금을 매월 25일까지 납부하여야 한다'] };
  const opt = { ordName: '가나시 농공단지 공공폐수처리시설 운영 및 비용부담 조례', allText: '「물환경보전법」 제48조의3', money: true };
  assert.equal(manualBasis(pay, opt)?.id, 'water-48-2-charge');
  assert.ok(['water-48-1', 'water-48-2-charge'].includes(manualBasis(pay, { ...opt, money: false })?.id), '의무 문장으로 잡혀도 맞춘다(먼저 있는 운영비 줄이 맞아도 된다)');
  const late = { title: '가산금', sentences: ['부담금을 납부기한까지 납부하지 아니한 때에는 가산금을 부과하여야 한다'] };
  assert.equal(manualBasis(late, opt), null, '가산금은 법이 따로 정해야 한다');
  const sewer = { title: '건축물 등에 대한 원인자부담금', sentences: ['하수발생량을 초과하는 경우에는 원인자부담금을 부과할 수 있다'] };
  assert.equal(manualBasis(sewer, { ordName: '가나시 하수도 사용 조례', allText: '「하수도법」 「수도법」', money: true })?.id, 'sewer-61-charge');
  const water = { title: '부담금 부과대상 및 범위', sentences: ['용도를 변경하였을 경우에는 원인자부담금을 부과한다'] };
  assert.equal(manualBasis(water, { ordName: '가나시 상수도원인자부담금 산정ㆍ징수 등에 관한 조례', allText: '「수도법」 제71조', money: true })?.id, 'waterworks-71-1-charge');
  const hide = { title: '원인자 등의 의무', sentences: ['수도시설을 손괴한 자는 시장에게 신고하여야 하며, 이를 은폐하여서는 아니 된다'] };
  assert.equal(manualBasis(hide, { ordName: '가나시 상수도 원인자부담금 징수 조례', allText: '「수도법」', money: false }), null, '손괴 신고·은폐 금지는 법에 없다');
});

test('자연재해대책법 제15조ㆍ제27조: 위험개선지구 안 행위 제한과 건축물관리자 제설ㆍ제빙은 법률이 조례에 맡긴 것(2026. 12. 12.)', () => {
  const law = '「자연재해대책법」 제15조';
  const zone = { title: '자연재해위험개선지구 관리의 일반원칙', sentences: ['자연재해위험개선지구 안에서는 자연재해의 피해 증가 및 확산을 유발하는 건축 행위 및 토지의 형질변경 등을 할 수 없다'] };
  assert.equal(manualBasis(zone, { ordName: '가나시 자연재해위험개선지구 안에서의 행위제한에 관한 조례', allText: law })?.id, 'natdis-15-3');
  assert.equal(manualBasis(zone, { ordName: '가나군 자연재해 위험지구에서의 행위제한에 관한 조례', allText: law })?.id, 'natdis-15-3', '조례 이름의 띄어쓰기');
  const flood = { title: '침수위험지구에서의 행위제한', sentences: ['침수위험지구에서는 건축행위 및 토지의 형질변경을 할 수 없다'] };
  assert.equal(manualBasis(flood, { ordName: '가나시 자연재해위험지구 안에서의 행위제한에 관한 조례', allText: law })?.id, 'natdis-15-3', '침수위험지구는 시행령 제8조제1항제1호의 한 갈래');
  assert.equal(manualBasis(zone, { ordName: '가나시 자연재해위험개선지구 안에서의 행위제한에 관한 조례', allText: '' }), null, '법을 인용하지 않으면 맞추지 않는다');
  assert.equal(manualBasis({ ...zone, sentences: ['누구든지 ' + zone.sentences[0]] }, { ordName: '가나군 자연재해위험개선지구 안에서의 행위제한에 관한 조례', allText: law, anyone: true }), null, '‘누구든지’는 이 줄로 내리지 않는다');
  const snow = { title: '제설ㆍ제빙작업의 시기', sentences: ['건축물관리자는 제설ㆍ제빙작업을 눈이 그친 때부터 3시간 이내에 완료하여야 한다'] };
  assert.equal(manualBasis(snow, { ordName: '가나시 건축물관리자의 제설 및 제빙 책임에 관한 조례', allText: '「자연재해대책법」 제27조' })?.id, 'natdis-27-2');
  assert.equal(manualBasis({ title: '과태료', sentences: ['제설 의무를 위반한 건축물관리자에게는 과태료를 부과한다'] }, { ordName: '가나시 건축물관리자의 제설 및 제빙 책임에 관한 조례', allText: '「자연재해대책법」', money: true }), null);
});

test('교통약자법 제16조제12항: 특별교통수단 운전자 준수사항은 조례에 맡긴 운영 사항, 교육 이수ㆍ택시는 내리지 않는다(2026. 12. 12.)', () => {
  const opt = { ordName: '가나시 교통약자의 이동편의 증진에 관한 조례', allText: '「교통약자의 이동편의 증진법」 제16조' };
  const drv = { title: '특별교통수단등 운전자의 준수사항', sentences: ['특별교통수단등의 운전자는 휠체어 이용자의 안전을 위하여 출발 전 휠체어 고정장치의 체결 및 안전띠의 착용을 도와주어야 한다'] };
  assert.equal(manualBasis(drv, opt)?.id, 'mobility-16-12');
  const edu = { title: '교육', sentences: ['특별교통수단을 운행하는 운전자 및 택시운수종사자는 교통약자서비스 교육을 연 1회 이수해야 한다'] };
  assert.equal(manualBasis(edu, opt), null);
  assert.equal(manualBasis(drv, { ...opt, allText: '' }), null);
});

test('장사법 제8조제4항ㆍ제23조제1항: 공설장사시설 사용신고ㆍ변경신고는 낮추고, 허가ㆍ사설ㆍ개인묘지ㆍ형태변경은 남긴다(2026. 12. 12.)', () => {
  const opt = { ordName: '가나시 장사시설의 설치 및 관리 조례', allText: '「장사 등에 관한 법률」 제13조' };
  const use = { title: '사용신고', sentences: ['공설장사시설을 사용하고자 하는 자는 시장에게 신고하여야 한다'] };
  assert.equal(manualBasis(use, opt)?.id, 'funeral-8-4');
  const change = { title: '연고자의 신고의무', sentences: ['공설장사시설의 연고자는 다음 각 호에 해당하는 사유가 발생하였을 때에는 지체 없이 시장에게 신고하여야 한다'] };
  assert.equal(manualBasis(change, opt)?.id, 'funeral-8-4');
  assert.equal(manualBasis({ title: '유골의 안치', sentences: ['봉안당에 유골을 안치하고자 하는 자는 시장의 허가를 받아야 한다'] }, opt), null, '법은 신고 — 허가로 바꾼 것은 남긴다');
  assert.equal(manualBasis({ title: '사설화장시설 등의 설치기준', sentences: ['사설봉안시설의 설치ㆍ사용 신고를 하려는 자는 다음 기준을 갖추어 신고하여야 한다'] }, opt), null);
  assert.equal(manualBasis({ title: '분묘등의 형태변경', sentences: ['분묘의 형태를 변경하고자 하는 자는 시장에게 변경신고를 하여야 한다'] }, opt), null);
  assert.equal(manualBasis(use, { ...opt, ordName: '가나시 주차장 조례' }), null);
});

// 2026. 12. 12. 추가한 25줄: 줄마다 첫 핵심어 묶음으로 만든 문장이 그 줄(또는 앞서 맞는 다른 줄)로 내려가고, 법을 인용하지 않으면 내려가지 않는다
test('2026. 12. 12. 추가 줄: 핵심어 문장은 맞고, 법 인용이 없으면 맞지 않는다', () => {
  const t = loadRightsBasis();
  const added = t.entries.filter((e) => e.checked === '2026-12-12' && !['natdis-15-3', 'natdis-27-2', 'mobility-16-12', 'funeral-8-4'].includes(e.id));
  assert.ok(added.length >= 25);
  for (const e of added) {
    const ordName = (e.seen?.[0] ?? '').replace(/\s*제\d+조.*$/, '') || '가나시 조례';
    const g = { title: '', sentences: [`${e.keys[0].join(' ')} 하여야 한다`] };
    const opt = { ordName, allText: `「${(e.cite ?? [e.law])[0]}」`, money: e.kind === 'fine' };
    assert.ok(manualBasis(g, opt), `${e.id}: 핵심어 문장이 맞지 않는다 (${ordName})`);
    assert.equal(manualBasis(g, { ...opt, allText: '' })?.id === e.id && !e.ordNameAlone, false, `${e.id}: 인용 없이 맞았다`);
  }
});

test('2026. 12. 12. 걸러 낸 문형: 법을 넘는 것은 내리지 않는다', () => {
  const sw = { ordName: '가나군 소규모수도시설 관리 조례', allText: '「수도법」' };
  assert.equal(manualBasis({ title: '시설의 관리', sentences: ['관리자는 분기마다 시설을 점검하고 개ㆍ보수하여야 한다'] }, sw), null, '주민 관리자의 점검ㆍ보수는 넣지 않았다');
  assert.equal(manualBasis({ title: '정수처분', sentences: ['시장은 수도요금을 체납한 자에 대하여 급수를 정지할 수 있다'] }, { ordName: '가나시 수도 급수 조례', allText: '「수도법」' }), null, '시행령 제53조의3 밖의 급수정지');
  assert.equal(manualBasis({ title: '경관지구 안의 건축제한', sentences: ['경관지구 안에서는 건축물 외벽에 실외기를 설치할 수 없다'] }, { ordName: '가나시 도시계획 조례', allText: '「국토의 계획 및 이용에 관한 법률」' }), null);
});

test('버스 공공관리제: 재정지원금 관리ㆍ정산ㆍ보고만 법 제50조(보조 방법)로 낮추고 안전운행 준수는 그대로(의견제시 26-0251, 2026. 12. 14.)', () => {
  const opt = { ordName: '수원시 시내버스 공공관리제 운영에 관한 조례', allText: '' };
  const b = (s) => manualBasis({ title: '', sentences: [s] }, opt)?.id ?? null;
  assert.equal(b('운송사업자는 별도의 수입금관리 계정을 설치ㆍ운영하고, 재정지원금 및 운송수입금 등을 공정하고 투명하게 처리하여야 한다'), 'bus-50-2');
  assert.equal(b('운송사업자는 중지일로부터 1년 이내에 재정지원금 정산을 완료하여야 한다'), 'bus-50-2');
  // 한 항에 지원과 무관한 의무가 섞이면 낮추지 않는다(문장마다 맞춤, 코덱스 검토 2026. 12. 15.)
  assert.equal(manualBasis({ title: '재정지원금의 정산', sentences: ['운송사업자는 재정지원금을 정산하여야 한다', '운송사업자는 노선별 운행 기록을 보관하여야 한다'] }, opt), null, '둘째 문장에 핵심어가 없다');
  assert.equal(b('운송사업자는 재정지원금을 정산하여야 한다. 운송사업자는 지역 업체의 부품을 우선 구매하여야 한다'), null);
  assert.equal(b('운송사업자는 재정지원금을 정산하고 그 결과를 지역 업체 우선구매 실적과 함께 보고하여야 한다'), null);
  assert.equal(b('운송사업자는 안전운행을 위하여 다음 각 호의 내용을 준수하여야 한다'), null);
  // 다른 조례에서는 맞추지 않는다
  assert.equal(manualBasis({ title: '', sentences: ['운송사업자는 재정지원금 정산을 완료하여야 한다'] }, { ordName: '가나시 택시 조례', allText: '' })?.id ?? null, null);
});
