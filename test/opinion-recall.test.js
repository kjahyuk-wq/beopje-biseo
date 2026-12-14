// 권리 제한 검사 — 법제처 의견제시 사례 문장으로 놓침을 잰다(2026. 12. 14.)
// 자료: test/fixtures/opinion-rights-cases.json (정답은 원문 결론을 손으로 확인한 값, regulation-review/법제처_의견제시사례/정답지_권리제한.json)
// 숫자가 내려가면(놓침이 늘면) 실패한다. 규칙을 더 잘 고쳐 숫자가 오르면 아래 기준을 올린다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { limitsIn, rightsCollector } from '../src/checkup/rights.js';

const data = JSON.parse(readFileSync(new URL('./fixtures/opinion-rights-cases.json', import.meta.url), 'utf8'));

function tierOf(c) {
  const name = String(c.ordName || '가나시 사무에 관한 조례').replace(/\s*\((?:추정|조례명 미상|지역 미상|행정규칙)[^)]*\)/g, '')
    .replace(/\s*(?:일부|전부)?\s*개정\s*(?:조례)?\s*안$|\s*\(안\)$/, '').replace(/안$/, '').trim();
  const articles = c.sentences.map((s, i) => ({ label: `제${i + 5}조`, title: '사항', text: `제${i + 5}조(사항) ${s.text}` }));
  const ord = { name, mst: c.id, link: `x${c.id}`, articles, kind: /규칙$/.test(name) ? '규칙' : '조례', addenda: [], annexes: [] };
  const col = rightsCollector();
  col.add(ord, { name, mst: ord.mst, link: ord.link, department: '', kind: ord.kind });
  const items = col.groups(new Map()).flatMap((g) => g.items);
  return items.length ? Math.min(...items.map((i) => i.tier)) : 0;
}

test('법제처가 위임 없이 불가라 한 사례 문장을 찾는 수가 줄지 않는다(사례 199건, 2026. 12. 14. 기준 1ㆍ2단 42, 3단 24)', () => {
  const pos = data.cases.filter((c) => c.verdict === '불가' && c.basis === '없음').map(tierOf);
  assert.ok(pos.length >= 190, `사례 ${pos.length}`);
  const found = pos.filter((t) => t > 0).length, flagged = pos.filter((t) => t === 1 || t === 2).length;
  assert.ok(found >= 66, `찾음 ${found}`);
  assert.ok(flagged >= 42, `확인 필요 ${flagged}`);
});

test('법제처가 가능이라 한 사례를 확인 필요로 올리는 오탐이 늘지 않는다(가능ㆍ근거 불명 81건 중 3건)', () => {
  const neg = data.cases.filter((c) => c.verdict === '가능' && c.basis === '불명').map(tierOf);
  assert.ok(neg.filter((t) => t === 1 || t === 2).length <= 3);
});

test('“○○이 … 하려는 경우에는 … 하여야 한다”의 주어는 ○○이다(의견제시 26-0082)', () => {
  const h = limitsIn('관외 양봉인이 거창군에 벌통을 설치하려는 경우에는 군수에게 신고하여야 한다', {});
  assert.deepEqual(h.map((x) => [x.type, x.who]), [['duty', '관외 양봉인']]);
  // 행정청이 제한하는 문장에서 ○○은 받는 쪽이다 — 주어로 삼지 않는다(전국 저장본 208건이 빠질 뻔함)
  const a = limitsIn('장학생으로 선발된 사람이 다음 각 호의 어느 하나에 해당하는 경우에는 장학금 지급을 정지할 수 있다', {});
  assert.equal(a[0]?.who, '(행정청의 제한)');
  // 바라는 쪽의 신청 서류ㆍ위촉된 위원의 서약서는 잡지 않는다(대전 조례)
  assert.deepEqual(limitsIn('주민이 의견제출을 하려는 경우에는 별지 서식의 의견제출서를 작성하여 시장에게 제출해야 한다', {}), []);
  assert.deepEqual(limitsIn('이 경우 민간인이 위원으로 위촉되는 때에는 이에 대한 서약서를 작성하여 시장에게 제출하여야 한다', {}), []);
});

test('허가를 받으려는 사람은 혜택 관계가 아니다, 발전시설의 ‘전시’는 전시가 아니다(의견제시 17-0057ㆍ25-0269)', () => {
  assert.equal(limitsIn('태양광 발전시설에 대한 개발행위허가를 받으려는 자는 인근지역에 거주하는 주민 2분의 1 이상의 동의를 받아야 한다', {})[0]?.type, 'duty');
  assert.equal(limitsIn('공장의 설립 승인을 신청하려는 자는 주민설명회 개최 등 주민의견을 수렴하는 절차를 거쳐야 한다', {})[0]?.type, 'duty');
});

test('주어 없는 금지ㆍ요건, 입지 금지, 기본권 제한, 가산금(의견제시 22-0114ㆍ15-0139ㆍ19-0094ㆍ19-0344ㆍ25-0239ㆍ15-0193)', () => {
  assert.equal(limitsIn('군 관할 바다 전역에서는 골재채취를 금지한다', {})[0]?.type, 'ban');
  assert.equal(limitsIn('가축사육 제한지역에서 축사를 증축하려는 경우에는 해당 지역 세대주 총 수의 30퍼센트 이상의 동의를 받아야 한다', {})[0]?.type, 'duty');
  assert.equal(limitsIn('구청장이 지정한 용도의 시설물에는 기계식주차장을 설치할 수 없다', {})[0]?.type, 'ban');
  assert.equal(limitsIn('주민자치회 위원은 위촉된 다음날부터 그 직에 있는 동안은 당적을 가질 수 없다', {})[0]?.staff, undefined);
  assert.equal(limitsIn('속초시장에게 낚시어선업 신고를 한 낚시어선업자만 속초시 관할 수역에서 영업을 할 수 있다', {})[0]?.type, 'ban');
  assert.equal(limitsIn('노외주차장 주차요금을 납부하지 아니한 자에게는 가산금을 부과한다', {})[0]?.type, 'money');
  // 행정이 스스로 하는 일(회의 소집 통지)은 잡지 않는다
  assert.deepEqual(limitsIn('회의를 소집하고자 하는 경우에는 회의 개최일 5일 전까지 안건을 각 위원에게 통지하여야 한다', {}), []);
  // 조례가 두는 시설 자체의 설치 장소는 시가 정하는 일이다
  assert.deepEqual(limitsIn('야외 정자는 다음 각 호의 어느 하나에 해당하는 장소에는 설치할 수 없다', { ordName: '영주시 야외 정자 설치 및 관리 조례' }), []);
});

test('시설 이름의 ‘장’ㆍ‘센터’, 국가지원지방도, ‘~하려는 사항을’, ‘~자도’, 허용하지 않는다(의견제시 18-0120ㆍ15-0066ㆍ13-0028ㆍ24-0050ㆍ12-0065ㆍ18-0199ㆍ15-0301ㆍ16-0177ㆍ15-0154)', () => {
  const t = (s) => limitsIn(s, {}).map((h) => h.type + ':' + h.who);
  assert.deepEqual(t('노외주차장 및 부설주차장은 설치할 수 없다.'), ['ban:(그 일을 하려는 사람)']);
  assert.deepEqual(t('지식산업센터는 조례로 정한 설립 제한 기준을 넘어서 설립할 수 없다.'), ['ban:(그 일을 하려는 사람)']);
  assert.deepEqual(t('국도 및 국가지원지방도로부터 200미터 이내의 지역에서는 가축의 사육을 제한한다.'), ['ban:(주어 없음)']);
  assert.deepEqual(t('카지노 영업소 소재지 이전을 원천적으로 허용하지 않는다.'), ['ban:(주어 없음)']);
  assert.deepEqual(t('숙박업 신고를 하려는 자는 신고하려는 사항을 협회 지부에 미리 통보하여야 한다.'), ['duty:숙박업 신고를 하려는 자']);
  assert.equal(limitsIn('사업장 규모가 2,000제곱미터 미만인 자도 폐기물처리 신고를 하여야 한다.', {})[0]?.type, 'duty');
  assert.deepEqual(t('공동주택 및 오피스텔의 부설주차장은 별표의 설치기준에 따라 설치하여야 한다.'), ['duty:(시설을 설치하는 사람)']);
  assert.deepEqual(t('법인, 단체 또는 개인이 공공조형물을 건립하려는 경우에는 구청장의 허가를 받아야 한다.'), ['duty:(그 일을 하려는 사람)']);
  assert.deepEqual(t('분쟁조정위원회에 조정을 신청하려는 경우에는 입주자 10퍼센트 이상의 동의를 받아야 한다.'), ['duty:(그 일을 하려는 사람)']);
  // 행정 쪽 발주자의 의무는 주민 의무가 아니다(‘발주자도’)
  assert.equal(limitsIn('원도급자는 하도급자에게 대금을 지급하여야 하고, 발주자도 지급 여부를 확인하여 필요한 조치를 하여야 한다', {}).length, 1);
});

test('인용 법령 없는 경고 다듬기: 집행기관ㆍ공인 보관자ㆍ관제센터 출입ㆍ인터넷 민원인ㆍ주민참여 사업 주체(2026. 12. 14.)', () => {
  const t = (s, ordName) => limitsIn(s, { ordName }).map((h) => h.type + ':' + (h.staff ? 'staff' : 'resident'));
  // 정보공개 조례의 ‘집행기관’은 시장 등이다
  assert.deepEqual(t('집행기관은 공개대상 정보의 목록을 작성·비치하여야 한다.', '구리시 행정정보 공개 조례'), []);
  // 공인 조례의 보관자ㆍ간수자는 행정 쪽 사람 — 참고로 남긴다
  assert.deepEqual(t('보관자는 공인의 도난 사고가 발생하였을 때에는 지체 없이 총괄부서의 장에게 보고하여야 한다.', '가평군 공인 조례'), ['duty:staff']);
  assert.deepEqual(t('공인의 간수자는 사고가 발생하였을 때에는 공인 사고보고서를 등록기관에 제출하여야 한다.', '양평군 공인 조례'), ['duty:staff']);
  // 관제센터 출입 승인, 인터넷시스템 민원인의 비밀번호 관리 — 줄은 남기고 참고로(우리 판단)
  assert.deepEqual(t('업무담당자 외에 통합관제센터를 방문·출입하고자 하는 자는 군수의 사전 승인을 받아야 한다.', '양구군 영상정보처리기기 설치 및 통합관제센터 운영 조례'), ['duty:staff']);
  assert.deepEqual(t('민원인은 신청한 비밀번호가 노출되지 않도록 해야 한다.', '강원특별자치도 인터넷시스템 설치 및 운영에 관한 조례'), ['duty:staff']);
  // 다른 조례의 민원인은 그대로
  assert.deepEqual(t('민원인은 신청한 비밀번호가 노출되지 않도록 해야 한다.', '가나시 민원 처리 조례'), ['duty:resident']);
  // 주민참여 사업 주체: 버리지 않고 참고로(2026. 12. 15. 코덱스 검토)
  assert.deepEqual(t('사업 주체는 주민의 공감대가 형성되는 사업을 신청하여야 한다.', '부산광역시 남구 주민참여 기본 조례'), ['duty:staff']);
});

test('이용 관계ㆍ집행기관이라도 남아야 할 경고(코덱스 검토 2026. 12. 15.)', () => {
  const t = (s, ordName) => limitsIn(s, { ordName }).map((h) => h.type + ':' + (h.staff ? 'staff' : 'resident'));
  // 민간 집행기관은 행정 쪽이 아니다 — 의무ㆍ명령 모두 남는다
  assert.deepEqual(t('민간 집행기관은 사업과 무관한 모든 거래내역을 시장에게 제출하여야 한다.', '가나시 마을사업 지원 조례'), ['duty:resident']);
  assert.equal(limitsIn('시장은 민간 집행기관에 대하여 사업장 이전을 명할 수 있다.', { ordName: '가나시 마을사업 지원 조례' }).length, 1);
  // 관계를 넘는 무거운 의무는 경고로
  assert.deepEqual(t('민간 사업 주체는 모든 근로자에게 시가 정한 생활임금을 지급하여야 한다.', '가나시 주민참여 기본 조례'), ['duty:resident']);
  assert.deepEqual(t('보관자는 위임인의 주민등록번호를 시장에게 제출하여야 한다.', '가평군 공인 조례'), ['duty:resident']);
  assert.deepEqual(t('통합관제센터를 방문한 주민은 주소와 주민등록번호를 제출하여야 한다.', '양구군 영상정보처리기기 설치 및 통합관제센터 운영 조례').filter((x) => x === 'duty:resident').length, 1);
  assert.deepEqual(t('게시자는 주소와 주민등록번호를 공개하여야 한다.', '가나시 인터넷 홈페이지 운영 조례'), ['duty:resident']);
});
