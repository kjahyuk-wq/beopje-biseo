/**
 * 자가진단 회귀 시험 — 대전광역시 후보 91건 전수 점검(2026. 12. 1.)의 판정을 기대값으로 고정한다.
 *   맞음 10건은 ‘확인 필요’로 남고, 틀림 70건은 지우지 않고 ‘참고’로, 애매 11건은 어느 쪽이든 된다.
 *   24번(도시 및 주거환경정비 조례 제60조④)은 처음 ‘맞음’이었으나 2026. 12. 2. 사용자 판단으로 ‘틀림’ — 골자는 ①~③에 있고 세부만 규칙에 맡겼다.
 *   놓침 금지: 91줄 가운데 사라지는 줄이 없어야 한다.
 * 자료(test/fixtures/selfcheck-daejeon91.json.gz)는 그때 판정에 쓴 자치법규 조문과 인용한 법령 조(법제처 공개 자료)다.
 * 법제처·AI를 부르지 않는다.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { selfCheck } from '../src/enact/selfcheck.js';
import { renderSelfCheckAll } from '../src/enact/selfcheck-all.js';

const data = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./fixtures/selfcheck-daejeon91.json.gz', import.meta.url))).toString('utf8'));
// 사용자 판단으로 바뀐 판정(2026. 12. 2.) — 자료 파일은 그때 판정 그대로 두고 여기서 고친다
const REJUDGED = { 24: '틀림' };
for (const e of data.expected) if (REJUDGED[e.n]) e.verdict = REJUDGED[e.n];
const jo = (a) => String(a ?? '').replace(/\(.*$/, '').replace(/\s+/g, '');
// 자치법규마다 판정 — 이미 있는 자치법규를 훑는 방식(existing)
const run = (existing = true) => new Map(data.cases.map((c) => [c.draft.title, selfCheck(c.draft, { home: data.home, laws: c.laws, existing })]));
const results = run();
const rowsOf = (name) => results.get(name).items.flatMap((x) => x.found.map((f) => ({ no: x.no, jo: jo(f.article), lv: f.lv, why: f.why ?? '', detail: f.detail, answer: x.answer })));
const pick = (e) => rowsOf(e.name).find((r) => r.no === e.no && r.jo === jo(e.jo));
const D = (short) => `대전광역시 ${short}`;
const one = (short, no, joLabel = '제1조') => rowsOf(D(short)).find((r) => r.no === no && (!joLabel || r.jo === joLabel));

test('전수 점검 91건: 사라지는 줄이 없고, 맞음은 ‘확인 필요’·틀림은 ‘참고’ — 틀림은 모두 참고로 간다', () => {
  assert.equal(data.expected.length, 91); assert.equal(data.cases.length, 87);
  const got = data.expected.map((e) => ({ ...e, row: pick(e) }));
  assert.deepEqual(got.filter((e) => !e.row).map((e) => e.n), [], '놓침 금지 — 후보를 지우지 않는다');
  const fit = (e) => (e.verdict === '맞음' ? e.row.lv === 2 : e.verdict === '틀림' ? e.row.lv === 3 : true);
  // 맞음 10건은 모두 ‘확인 필요’
  assert.deepEqual(got.filter((e) => e.verdict === '맞음').map((e) => [e.n, e.row.lv]), [11, 33, 46, 53, 66, 73, 74, 78, 81, 91].map((n) => [n, 2]));
  // 틀림 70건은 모두 ‘참고’로 간다.
  //   68 절수설비 조례는 재점검(2026. 12. 2.)에서 풀었다 — 제4조의 인용은 법의 대상을 “제외한” 곳을 가리킨 것이라 위임을 받은 조로 세지 않는다
  //   26 도시개발체비지 관리 조례는 2026. 12. 4.에 풀었다 — “영 제38조제1항 각 호의 어느 하나에 해당하는 경우”는 경우만 빌린 것이고,
  //   “영 제38조제1항제20호”는 조례에 맡긴 제28호가 아니다
  assert.deepEqual(got.filter((e) => !fit(e)).map((e) => e.n), []);
  assert.equal(got.filter(fit).length, 91);
  // 등급은 ‘확인 필요(2)’와 ‘참고(3)’뿐이고, 참고에는 까닭 한 줄이 붙는다. ‘낮춤’이라는 말은 쓰지 않는다
  for (const e of got) {
    assert.ok(e.row.lv === 2 || e.row.lv === 3, `#${e.n}`);
    if (e.row.lv === 3) assert.ok(e.row.why && e.row.detail.includes(' — '), `#${e.n} 참고에는 까닭`);
    assert.doesNotMatch(e.row.detail + e.row.why, /낮춤|낮춰/, `#${e.n}`);
  }
  // 점검 항목별 수(91줄): 1번 75줄 가운데 확인 필요 10, 참고 65
  const by = {}; for (const e of got) { by[e.no] ??= { 2: 0, 3: 0 }; by[e.no][e.row.lv]++; }
  assert.deepEqual(by, { 1: { 2: 10, 3: 65 }, 2: { 2: 0, 3: 2 }, 3: { 2: 1, 3: 7 }, 4: { 2: 0, 3: 2 }, 6: { 2: 0, 3: 1 }, '7-1': { 2: 1, 3: 0 }, '7-2': { 2: 2, 3: 0 } });
});

test('1번 위임근거 명시: 본문에 이름만 나온 법은 위임 근거로 보지 않고 참고로 — 법인 종류, 정의에서 빌린 용어, “제외한다” 괄호, 지원 수단', () => {
  // 갑천생태호수공원 주차장 규칙 / 「지방공기업법」 — 위탁받을 법인 종류를 가리킨 것뿐
  const a = one('갑천생태호수공원 주차장 관리 및 운영 규칙', '1');
  assert.equal(a.lv, 3); assert.match(a.detail, /「지방공기업법」 이름이 없지만, 이 법은 본문\(제3조\)에서 다른 뜻으로 언급된 것일 수 있습니다/);
  assert.equal(a.answer, null, '참고만 남으면 판정하지 않는다');
  // 건축물 해체공사 안전관리 지원 조례 / 「건축물관리법」 — 정의에서 용어를 빌림
  const b = one('건축물 해체공사 안전관리 지원 조례', '1');
  assert.equal(b.lv, 3); assert.match(b.detail, /정의 조\(제2조\)에서만 인용했습니다 — 정의에서 용어를 빌린 법은 위임 근거가 아닐 수 있습니다\. 이 조례가 법의 위임 없이 만든 자치조례라면 그대로 두어도 됩니다/);
  // 골목상권 조례 / 전통시장법 — “제외한다” 괄호의 인용이고, 그 위임은 시ㆍ군ㆍ구 조례 몫
  const c = one('골목상권 공동체 육성 및 활성화 지원 조례', '1');
  assert.equal(c.lv, 3); assert.match(c.detail, /시ㆍ군ㆍ구 조례 몫으로 보입니다/);
  // 공공기관등의 유치 및 지원에 관한 조례 / 공유재산법 — 지원 수단으로 여러 번 든 것(인용 횟수가 많다고 위임 근거가 아니다)
  assert.equal(one('공공기관등의 유치 및 지원에 관한 조례', '1').lv, 3);
  // 과학기술진흥 조례 / 기금관리기본법 — 일부 조문만 그 법에 기댄다. 조례 전체를 위임조례처럼 고치라는 안내는 내지 않는다
  const e = one('과학기술진흥 조례', '1');
  assert.equal(e.lv, 3); assert.match(e.detail, /일부 조문\(제5조·제15조·제18조의2\)만 이 법에 기대고 있습니다 — 해당 조문에 근거를 밝혔다면 그대로 두어도 됩니다/);
  assert.doesNotMatch(e.detail, /처럼 밝혀 두는 것이 바람직합니다/);
});

test('1번: 규칙이 목적 조에 상위 조례를 밝혔으면 충분하다 · 목적 조에 이미 근거를 적었으면 ‘위임’이라는 낱말이 없어도 참고', () => {
  // 광역교통시설 부담금 및 특별회계 조례 시행규칙 — 본문의 시행령 인용(서식·절차)은 위임 근거가 아니다
  const a = one('광역교통시설 부담금 및 특별회계 조례 시행규칙', '1');
  assert.equal(a.lv, 3); assert.match(a.detail, /이 규칙은 목적 조에 「대전광역시 광역교통시설 부담금 및 특별회계 조례」를 밝혔습니다 — 규칙은 상위 조례\(또는 부령\)를 밝혔으면 충분합니다\. 법률 이름까지 적을 필요는 없습니다/);
  // 안전관리자문단 조례 — “「재난 및 안전관리 기본법」제75조의 규정에 의하여”
  const b = one('안전관리자문단 구성 및 운영에 관한 조례', '1');
  assert.equal(b.lv, 3); assert.match(b.detail, /이미 적었습니다\. “위임”이라는 낱말만 없습니다 — 그대로 두어도 됩니다\.$/);
  // 도로점용허가 조례 — 법 이름만 있고 조 번호가 없으면 한마디 덧붙인다
  assert.match(one('도로점용허가 및 점용료 등 징수 조례', '1').detail, /조 번호까지 적으면 근거가 더 분명해집니다/);
  // 목적 조에 다른 근거가 따로 있으면(「도시공원 및 녹지 등에 관한 법률」에서 위임) 본문의 「건축법」을 대라고 하지 않는다
  assert.match(one('도시녹화 등에 관한 조례', '1').detail, /목적 조에 다른 근거\(「도시공원 및 녹지 등에 관한 법률」\)를 이미 밝혔습니다/);
});

test('1번: 진짜 위임조례는 그대로 ‘확인 필요’ — 공유재산 관리 조례는 법률과 시행령을 함께 적게 안내하고, 주어는 자치법규 종류에 맞춘다', () => {
  const a = one('공유재산 관리 조례', '1');
  assert.equal(a.lv, 2); assert.equal(a.answer, 'N');
  assert.match(a.detail, /^목적 조에 「공유재산 및 물품 관리법 시행령」 이름이 없습니다 — “이 조례는 「공유재산 및 물품 관리법」 및 같은 법 시행령에서 위임된 사항과 그 시행에 필요한 사항을 규정함을 목적으로 한다”처럼 밝혀 두는 것이 바람직합니다\(법제처 의견제시 사례 18-0093\)\. 위반은 아닙니다\.$/);
  for (const n of ['물품관리 조례', '지방공무원 복무 조례', '치매관리 및 광역치매센터 설치ㆍ운영 조례']) assert.equal(one(n, '1').lv, 2, n);
  // 규칙을 볼 때는 “이 규칙은” — 초안 검사(existing 아님)에서도 같다
  const rule = data.cases.find((c) => c.draft.title === D('갑천생태호수공원 주차장 관리 및 운영 규칙'));
  const draft = selfCheck(rule.draft, { home: data.home, laws: rule.laws }).items.find((x) => x.no === '1');
  assert.equal(draft.answer, 'N'); assert.equal(draft.found[0].lv, 2); // 새로 쓰는 안은 예전처럼 엄격하게
  assert.match(draft.found[0].detail, /“이 규칙은 「지방공기업법」에서 위임된 사항과/);
});

test('3번 재위임: 골자는 조례에 두고 나머지·세부만 규칙에 맡긴 문장, 시청 내부 사무는 참고 — 기준 없이 통째로 넘기면 그대로 확인 필요', () => {
  const art = D('건축물 미술작품 설치 및 관리에 관한 조례');
  // 제4조제3항 “그 밖에 … 공모 및 선정 대행에 필요한 사항은 규칙으로 정한다” — 제1·2항이 신청·기한·심의를 정했다
  const a = rowsOf(art).find((r) => r.no === '3' && r.jo === '제4조');
  assert.equal(a.lv, 3); assert.match(a.detail, /^“➂ 그 밖에 건축물 미술작품의 공모 및 선정 대행에 필요한 사항은 규칙으로 정한다\.”/);
  assert.match(a.detail, /앞 항에서 골자를 정했으면 대체로 괜찮습니다\. 규칙이 주민에게 새 의무를 지우는지만 보세요\.$/);
  // 제10조제4항 “… 위원별 실명 채점으로 하되, … 자세한 사항은 규칙으로 정한다” — 같은 문장에서 원칙을 정했다
  const b = rowsOf(art).find((r) => r.no === '3' && r.jo === '제10조');
  assert.equal(b.lv, 3); assert.equal(b.why, '같은 문장에서 원칙을 정하고 세부만 규칙에 맡김');
  // 공유재산 관리 조례 제2조제4항 — 재산관리관 지정은 시청 내부 사무
  const c = rowsOf(D('공유재산 관리 조례')).find((r) => r.no === '3');
  assert.equal(c.lv, 3); assert.equal(c.why, '시청 내부 사무'); assert.match(c.detail, /시청 내부 사무라 대체로 괜찮습니다/);
  assert.equal(rowsOf(D('행정기구 및 정원 조례')).find((r) => r.no === '3').why, '시청 내부 사무');
  // 도시 및 주거환경정비 조례 제60조제4항 — 조 제목의 핵심(지급기준)이 있어도 ①~③에 대상·요건·절차·제외 사유가 있고 “세부적인 사항”만 넘김: 참고(2026. 12. 2. 사용자 판단)
  const d = rowsOf(D('도시 및 주거환경정비 조례')).find((r) => r.no === '3' && r.jo === '제60조');
  assert.equal(d.lv, 3); assert.equal(d.why, '골자(대상·요건·절차)는 조례에 있고 세부만 규칙에 맡겼습니다');
  assert.match(d.detail, /금액 상한\(지급한도 등\)이 규칙에만 있으면 조례에 두는 것도 검토하세요\.$/);
  // 항 번호 앞에서 끊어 그 항만 인용한다(조 전체를 한 문장으로 읽지 않는다)
  assert.ok(a.detail.indexOf('”') < 60);
});

test('2·4·6번: 법령이 골라 쓰게 한 위임, 어느 법령에나 있는 흔한 문장, 다른 항의 “할 수 있다”는 참고로 남긴다', () => {
  const two = (n) => rowsOf(D(n)).find((r) => r.no === '2');
  assert.equal(two('예산성과금심사위원회 등 구성ㆍ운영에 관한 규칙').why, '법령이 골라 쓰게 한 일');
  assert.equal(two('적극행정 추진 공무원의 소송수행 지원 등에 관한 규칙').lv, 3);
  const four = rowsOf(D('건축 조례')).find((r) => r.no === '4' && r.jo === '제42조');
  assert.equal(four.lv, 3); assert.equal(four.why, '어느 법령에나 있는 흔한 문장');
  assert.equal(rowsOf(D('환경친화적 자동차 보급 촉진 조례')).find((r) => r.no === '4').why, '법령이 고르라고 한 목록');
  const six = rowsOf(D('재난관리자원의 통합 관리 등에 관한 조례')).find((r) => r.no === '6');
  assert.equal(six.lv, 3); assert.match(six.detail, /이 조의 다른 항에 “할 수 있다”가 있습니다/);
});

test('후보 목록 보고서: 줄마다 ‘확인 필요’ 또는 ‘참고’, 확인 필요가 먼저, 참고는 감출 수 있다', () => {
  const ordinances = [...results].map(([name, r]) => ({ name, link: '', kind: '조례', items: r.items.filter((x) => x.ok === false || x.found.length).map((x) => ({ no: x.no, title: x.title, answer: x.answer, found: x.found })) })).filter((o) => o.items.length);
  const html = renderSelfCheckAll({ date: '2026-12-01', org: data.home, total: 880, delegated: 266, ordinances, counts: { 1: 75 }, errors: [] });
  const lvs = [...html.matchAll(/<article class="card[^"]*" data-no="[^"]+" data-lv="(\d)"/g)].map((m) => m[1]);
  assert.ok(lvs.length >= 91);
  assert.deepEqual(lvs, [...lvs].sort(), '확인 필요(2)가 먼저, 참고(3)가 뒤');
  assert.match(html, /<span class="tag lvm chk">확인 필요<\/span>/); assert.match(html, /<span class="tag lvm ref">참고<\/span>/);
  assert.match(html, /<p class="state"><span class="sc-no">1\. 위임근거 명시<\/span>/); // 점검 항목은 문제 칸 윗줄 — 등급 칸에 겹쳐 붙이지 않는다
  // 참고는 처음에 감춘 채 연다(단추가 켜진 상태) — 줄은 그대로 들어 있고 단추를 끄면 보인다
  assert.match(html, /id="hideRef" checked> 참고 \d+줄 감추기/);
  assert.match(html, /if \(hideRef\?\.checked\) apply\(\);/);
  assert.match(html, /1\. 위임근거 명시 <b>10<\/b><small>건 · 참고 65<\/small>/);
  assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, ''), /낮춤|낮춰/);
});
