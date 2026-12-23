// 절차 안내ㆍ예고문ㆍ파일 읽기에서 빠지거나 틀리게 읽던 것 (2026. 12. 22. 검토)
import test from 'node:test';
import assert from 'node:assert/strict';
import { procedureFor } from '../src/procedure/index.js';
import { citedParts } from '../src/notice/related.js';
import { lawAbbrs } from '../src/enact/check.js';
import { hwpxBlocks } from '../src/extract/hwpx.js';
import { readXlsxRows, xlsxBlocks } from '../src/extract/xlsx.js';
import { unitsBefore } from '../src/delegate/mandate.js';
import { delegations } from '../src/checkup/index.js';
import { selfRefsOf } from '../src/checkup/selfref.js';
import { resolveHome } from '../src/home.js';
import { numberAddenda } from '../src/ordinance/render.js';
import { findAll } from '../src/ordinance/edits.js';
import { zipBuffer } from '../src/hwpx/package.js';

const zipOf = (files) => zipBuffer(Object.entries(files).map(([name, data]) => ({ name, data: Buffer.from(data) })));

const notice = (o) => { const p = procedureFor({ kind: '조례', mode: 'amend', org: '충청북도', edits: [], ...o }); return { ...p.steps.find((s) => s.id === 'notice'), flags: p.flags }; };

test('절차: 이유에 “상위법 개정”이 있어도 사용료 인상ㆍ과태료 신설은 예고 생략으로 안내하지 않는다', () => {
  const n = notice({ text: '제9조(사용료) 사용하려는 자는 사용료를 내야 한다.\n제12조(과태료) 50만원 이하의 과태료를 부과한다.', reason: '상위법령 개정사항을 반영하여 사용료 기준을 인상하려는 것임' });
  assert.equal(n.need, 'must');
  assert.equal(n.flags.exemptHint, false);
  const cite = notice({ text: '제15조', edits: [{ type: 'replace', target: '제3조', find: '「도로법」 제14조', replace: '「도로법」 제15조' }], reason: '상위법 개정에 따라 인용 조문을 정비하려는 것임' });
  assert.equal(cite.flags.exemptHint, true);
});

test('절차: “별도로”ㆍ“국토교통부장관”ㆍ“소방서장”은 예고 분야가 아니고 “전용도로”ㆍ“고속도로”는 도로다', () => {
  const s = (text) => notice({ text }).flags.subjects;
  assert.deepEqual(s('도지사가 별도로 정한다. 국토교통부장관이 고시하는 용도로 쓴다. 소방서장에게 알린다.'), []);
  assert.deepEqual(s('자전거전용도로를 둔다.'), ['도로·교통']);
  assert.deepEqual(s('고속도로 주변을 정비한다.'), ['도로·교통']);
});

test('관계법령 발췌: 떨어져 적은 “같은 조 제3항”도 싣고, 사이에 다른 조가 있으면 섞지 않는다', () => {
  const h = (t) => [...citedParts(t, '공유재산 및 물품 관리법', lawAbbrs(t)).hangs];
  assert.deepEqual(h('「공유재산 및 물품 관리법」 제20조제2항 및 같은 조 제3항에 따라'), [['제20조', [2, 3]]]);
  assert.deepEqual(h('「공유재산 및 물품 관리법」 제20조제2항에 따른 허가를 위하여 같은 조 제3항의 기준'), [['제20조', [2, 3]]]);
  assert.deepEqual(h('「공유재산 및 물품 관리법」 제20조제2항에 따른 허가와 이 조례 제5조에 따라 같은 조 제3항의 기준'), [['제20조', [2]]]);
});

const sec = (b) => zipOf({ 'Contents/section0.xml': `<hs:sec>${b}</hs:sec>` });
const p = (t) => `<hp:p><hp:run><hp:t>${t}</hp:t></hp:run></hp:p>`;
const tc = (b, c = 0) => `<hp:tc><hp:subList>${b}</hp:subList><hp:cellAddr colAddr="${c}" rowAddr="0"/></hp:tc>`;

test('HWPX: 표 캡션은 표 앞에 남고, 메모ㆍ숨은 설명은 본문이 아니며, 표 안의 표는 순서대로', () => {
  const cap = hwpxBlocks(sec(`<hp:p><hp:run><hp:tbl><hp:caption><hp:subList>${p('(단위: 천원)')}</hp:subList></hp:caption><hp:tr>${tc(p('구분'))}</hp:tr></hp:tbl></hp:run></hp:p>`));
  assert.deepEqual(cap.map((b) => b.text ?? b.type), ['(단위: 천원)', 'table']);
  const memo = hwpxBlocks(sec(`<hp:p><hp:run><hp:t>본문 앞</hp:t><hp:ctrl><hp:fieldBegin type="MEMO"><hp:subList>${p('삭제 검토 바람')}</hp:subList></hp:fieldBegin></hp:ctrl><hp:t> 본문 뒤</hp:t><hp:ctrl><hp:hiddenComment><hp:subList>${p('숨김')}</hp:subList></hp:hiddenComment></hp:ctrl></hp:run></hp:p>`));
  assert.deepEqual(memo, [{ type: 'para', text: '본문 앞 본문 뒤' }]);
  const nested = hwpxBlocks(sec(`<hp:p><hp:run><hp:tbl><hp:tr>${tc(`<hp:p><hp:run><hp:t>1. 감면</hp:t><hp:tbl><hp:tr>${tc(p('유공자'))}${tc(p('50퍼센트'), 1)}</hp:tr></hp:tbl><hp:t>2. 그 밖</hp:t></hp:run></hp:p>`)}</hp:tr></hp:tbl></hp:run></hp:p>`));
  assert.deepEqual([...nested[0].rows[0][0]], ['1. 감면', '유공자 | 50퍼센트', '2. 그 밖']);
});

test('엑셀: 높이만 준 빈 줄이 다음 행을 삼키지 않고, 퍼센트ㆍ날짜 칸은 보이는 대로', () => {
  const c = (ref, v, s) => `<c r="${ref}"${s ? ` s="${s}"` : ''}><v>${v}</v></c>`;
  const t = (ref, v) => `<c r="${ref}" t="inlineStr"><is><t/><t>${v}</t></is></c>`;
  const buf = zipOf({
    'xl/workbook.xml': '<workbook/>',
    'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="yyyy&quot;.&quot;m&quot;.&quot;d"/></numFmts><cellStyleXfs><xf numFmtId="0"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="9"/><xf numFmtId="170"/></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': `<worksheet><sheetData><row r="1">${t('A1', '법령명')}${t('B1', '감면율')}${t('C1', '시행일')}</row><row r="2" ht="6" customHeight="1"/><row r="3">${t('A3', '도로법')}${c('B3', '0.5', 1)}${c('C3', '46287', 2)}</row><row r="4">${c('B4', '0.125', 1)}${c('C4', '7')}</row></sheetData><mergeCells><mergeCell ref="A3:A4"/></mergeCells></worksheet>`,
  });
  assert.deepEqual(readXlsxRows(buf).map((r) => [...r]), [['법령명', '감면율', '시행일'], ['도로법', '50%', '46287'], ['도로법', '12.5%', '7']]);
  assert.deepEqual(xlsxBlocks(buf)[0].rows[1], [['도로법'], ['50%'], ['2026. 9. 22.']]);
});

test('위임 단계: “도시ㆍ군계획조례”ㆍ“시ㆍ군등의 조례”의 시ㆍ군은 단계 이름이 아니다', () => {
  for (const s of ['그 밖에 필요한 사항은 도시ㆍ군계획조례로 정한다.', '세부사항은 시ㆍ군등의 조례로 정한다.']) assert.ok(!unitsBefore(s)?.basic, s);
});

test('위임 공백: “시ㆍ군ㆍ구의 경우에는 둘 수 있다”면 시ㆍ군ㆍ구는 임의, 시ㆍ도는 의무 — 중앙 기관을 두는 항은 섞지 않는다', () => {
  const law = (text) => ({ name: '시험법', articles: [{ jo: 20, joSub: 0, label: '제20조', title: '지방위원회의 구성 등', text }] });
  const opt = (l, org) => delegations(l, resolveHome(org)).map((d) => d.optional);
  const a = law('제20조(지방위원회의 구성 등)\n① 지방자치단체의 장의 소속으로 지속발전 지방위원회를 둔다. 다만, 시ㆍ군ㆍ구의 경우에는 실정에 맞추어 지방위원회를 둘 수 있다.\n④ 지방위원회의 명칭ㆍ구성ㆍ운영 등에 필요한 사항은 조례로 정한다.');
  assert.deepEqual([opt(a, '대전광역시'), opt(a, '대전광역시 유성구')], [[false], [true]]);
  const b = { ...law('제12조(재난방송협의회)\n① 중앙위원회에 중앙재난방송협의회를 두어야 한다.\n② 시ㆍ도위원회에 시ㆍ도 재난방송협의회를 두어야 하고, 필요한 경우 시ㆍ군ㆍ구위원회에 시ㆍ군ㆍ구 재난방송협의회를 둘 수 있다.\n③ 시ㆍ도 재난방송협의회와 시ㆍ군ㆍ구 재난방송협의회의 구성 및 운영에 필요한 사항은 해당 지방자치단체의 조례로 정한다.') };
  b.articles[0].title = '재난방송협의회';
  assert.deepEqual([opt(b, '대전광역시'), opt(b, '대전광역시 유성구')], [[false], [true]]);
});

test('부칙 번호: 다른 조례를 고치는 조에는 개정 지시만 딸리고 경과조치는 새 조', () => {
  const r = numberAddenda(['이 조례는 공포한 날부터 시행한다.', '대전광역시 사무위임 조례 일부를 다음과 같이 개정한다.', '제3조 중 “청소년위원회”를 “청소년정책위원회”로 한다.', '종전의 규정에 따라 위촉된 위원은 이 조례에 따라 위촉된 것으로 본다.']);
  assert.match(r[1], /^제2조\(다른 조례의 개정\)/);
  assert.match(r[2], /^제3조 중/);
  assert.match(r[3], /^제3조\(경과조치\) 종전의/);
});

test('조문 인용: “제9항에도 불구하고 … 조례 제5조”의 제9항, 별표 뒤 새 구절의 호 인용도 점검한다', () => {
  const refs = (t) => selfRefsOf({ name: '○○시 시험 조례 시행규칙', articles: [{ text: '제1조(목적) 이 규칙은 시험을 목적으로 한다.' }, { text: t }] }).map((x) => x.cite);
  assert.deepEqual(refs('제2조(지원) ① 시장은 지원한다.\n② 제9항에도 불구하고 조례 제5조에 따른 심의를 거친 경우에는 그러하지 아니하다.'), ['제9항']);
  assert.equal(refs('제2조(분할) ① 분할을 제한할 수 있다.\n② 다음 각 호와 같다.\n1. 가\n2. 나\n3. 영 별표 1의2 제2호라목에 따른 기준을 회피하려는 경우에도 제7호부터 제9호까지의 규정을 적용한다.').length > 0, true);
});

test('찾기: 띄어 쓴 “10 일이내”ㆍ“별표 2중”을 붙여 적어도 찾고, “별표 22”는 “별표2”가 아니다', () => {
  assert.equal(findAll('신청일부터 10 일이내에 통보한다.', '10일').length, 1);
  assert.equal(findAll('영 별표 2중 평행식 주차장', '별표2').length, 1);
  assert.equal(findAll('별표 2부터 별표 22까지', '별표2').length, 1);
  assert.equal(findAll('수시 장부를 둔다.', '시장').length, 0);
});
