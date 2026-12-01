// 과태료를 시행령 부과기준 별표와 맞대기 (2026. 11. 30.) — 실제 조문·별표에서 옮긴 것(대전·충남 저장본)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportItems } from './_report.js';
import fs from 'node:fs';
import { basisLocs, cellAmount, fineRows, compareRow, compareRows, bodyRows, leftToOrdinance, decreeFineAnnexes, fineDecreeItems, similar, withMarkedTables, nameCovers, agenciesIn, scopeNote, citedInProviso } from '../src/checkup/fines-decree.js';
import { fineLawItems } from '../src/checkup/fines.js';
import { renderCheckupReport } from '../src/report/checkup-html.js';

// 「무형유산의 보전 및 진흥에 관한 법률」 제58조 — 과태료를 대통령령 또는 조례로 정하는 바에 따라 부과
const heritageLaw = {
  name: '무형유산의 보전 및 진흥에 관한 법률', link: 'https://law.example/무형유산법',
  structure: { '58-0': { title: '과태료', texts: {
    '1-': '① 다음 각 호의 어느 하나에 해당하는 자에게는 1천만원 이하의 과태료를 부과한다.\n1. 제41조제4항을 위반한 자\n2. 제51조를 위반한 자',
    '2-': '② 제1항에 따른 과태료는 대통령령 또는 조례로 정하는 바에 따라 국가유산청장 또는 시ㆍ도지사가 부과ㆍ징수한다.',
  } } },
};
// 같은 법 시행령 [별표 2] 과태료의 부과기준(제37조 관련) — 표 맨 위에 제목·일반기준 줄이 가로로 합쳐져 온다
const heritageDecreeAnnex = {
  label: '별표 2', header: '[별표 2] 과태료의 부과기준(제37조 관련)', title: '', paras: [],
  tables: [[
    Array(5).fill('과태료의 부과기준(제37조 관련)'),
    Array(5).fill('1. 일반기준 가. 위반행위의 횟수에 따른 과태료의 부과기준은 최근 1년간 같은 위반행위로 과태료 부과처분을 받은 경우에 적용한다. (단위: 만원)'),
    ['위반행위', '근거 법조문', '과태료 금액', '과태료 금액', '과태료 금액'],
    ['', '', '1차 위반', '2차 위반', '3차 이상 위반'],
    ['가. 법 제41조제4항을 위반하여 인증을 받지 않은 상품에 국가유산청장이 정한 인증표시와 동일하거나 유사한 표시를 한 경우', '법 제58조제1항제1호', '300', '450', '600'],
    ['나. 법 제51조를 위반하여 보유자, 보유단체, 명예보유자, 전승교육사 및 이수자가 아닌 자가 보유자, 보유단체, 명예보유자, 전승교육사 및 이수자 또는 이와 유사한 명칭을 사용한 경우', '법 제58조제1항제2호', '400', '600', '800'],
  ]],
};
const heritageDecree = { name: '무형유산의 보전 및 진흥에 관한 법률 시행령', link: 'https://law.example/무형유산법시행령', structure: {}, annexes: [{ label: '별표 1', title: '국가무형유산의 지정 대상 및 기준(제14조제1항 관련)', download: 'x1' }, { label: '별표 2', title: '과태료의 부과기준(제37조 관련)', download: 'x2' }] };
// 「대전광역시 무형유산 보전 및 진흥 조례」 제27조·별표 — “법”을 약칭으로 풀지 못한 조문(다른 조에서 그 법을 인용)
const heritageOrd = { mst: '2177557', name: '대전광역시 무형유산 보전 및 진흥 조례' };
const heritageOrdAnnex = (a, b, c) => ({
  label: '별표', header: '[별표] <개정 2022.10.14.>', title: '', paras: [],
  tables: [[
    Array(5).fill('과태료의 부과기준(제27조 관련)'),
    Array(5).fill('1. 일반기준 가. 위반행위의 횟수에 따른 과태료의 부과기준은 최근 1년간 같은 위반행위로 과태료 부과처분을 받은 경우에 적용한다. (단위: 만원)'),
    ['위반행위', '근거 법조문', '과태료 금액', '과태료 금액', '과태료 금액'],
    ['', '', '1차 위반', '2차 위반', '3차 이상 위반'],
    ['「무형문화재 보전 및 진흥에 관한 법률」 제51조를 위반하여 보유자, 보유단체, 명예보유자, 전승교육사 및 이수자가 아닌 자가 보유자, 보유단체, 명예보유자, 전승교육사 및 이수자 또는 이와 유사한 명칭을 사용한 경우', '「무형문화재 보전 및 진흥에 관한 법률」 제58조제1항제2호', a, b, c],
  ]],
});
// 조례 별표와 시행령 별표를 함께 내주는 흉내 — 시행령 별표는 { annexes: [{ download }] }로 부른다
const loader = (ordAnnexes, decreeAnnexes) => async (o) => (o.annexes?.[0]?.download ? [decreeAnnexes[o.annexes[0].download]].filter(Boolean) : ordAnnexes);
const heritageRun = (amounts) => {
  const texts = new Map([[heritageOrd.mst, { arts: new Map([['제27조', '제27조(과태료의 부과기준) 법 제58조에 따른 과태료의 부과기준은 별표와 같다.[본조신설 2018.10.5.]']]), ord: heritageOrd }]]);
  // 제1조에서만 그 법을 인용했다 — 제27조의 “법 제58조”는 인용으로 잡히지 않았다
  const cites = [{ ord: heritageOrd, law: heritageLaw, c: { name: '무형유산의보전및진흥에관한법률', article: { label: '제1조', title: '목적' }, locs: [] } }];
  return fineDecreeItems(cites, texts, loader([heritageOrdAnnex(...amounts)], { x2: heritageDecreeAnnex }), async (name) => (name === heritageLaw.name ? heritageDecree : null));
};

test('근거 칸의 법 조문 — 호를 이어 적은 것, 조례·영 조문은 뺌', () => {
  assert.deepEqual(basisLocs('법 제20조제1항제1호 및 제1호의2').map((l) => `${l.jo}-${l.hang}-${l.ho}-${l.hoSub}`), ['20-1-1-0', '20-1-1-2']);
  assert.deepEqual(basisLocs('조례 제9조, 법 제34조제2항').map((l) => `${l.jo}-${l.hang}`), ['34-2']);
  assert.deepEqual(basisLocs('영 제55조'), []);
  assert.equal(basisLocs('「무형문화재 보전 및 진흥에 관한 법률」 제58조제1항제2호')[0].ho, 2);
});

test('금액 칸 읽기 — 맨 숫자는 단위가 있을 때만, 범위, 계산식, 조례로 정하는 금액', () => {
  assert.deepEqual(cellAmount('400', 1e4), { min: 4_000_000, max: 4_000_000 });
  assert.equal(cellAmount('400', 0), null);
  assert.deepEqual(cellAmount('장당 8천원 이상 5만원 이하'), { min: 8_000, max: 50_000 });
  assert.deepEqual(cellAmount('장당 5만원'), { min: 50_000, max: 50_000 });
  assert.deepEqual(cellAmount('개당 80만원+연면적 3㎡ 초과하는 면적의 0.5㎡당 8만원을 더한 금액 이하'), { complex: true });
  assert.deepEqual(cellAmount('10만원의 범위에서 해당 지방자치단체의 조례로 정하는 금액'), { local: true });
  assert.deepEqual(cellAmount('100만원 이하'), { min: 0, max: 1_000_000 });
});

test('시행령 별표를 줄로 읽기 — 맨 위 제목·일반기준 줄은 건너뛰고, 차수 칸과 근거 조문을 읽는다', () => {
  const rows = fineRows(heritageDecreeAnnex);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1].basis.map((b) => [b.jo, b.hang, b.ho]), [[58, 1, 2]]);
  assert.deepEqual(rows[1].cells.map((c) => [c.key, c.max]), [['n1', 4_000_000], ['n2', 6_000_000], ['n3', 8_000_000]]);
});

test('아랫줄은 윗줄의 근거와 위반행위를 이어받는다 — 「국민건강증진법 시행령」 별표 5 금연구역 흡연', () => {
  const annex = { label: '별표 5', header: '', title: '과태료의 부과기준(제33조제1항 관련)', paras: [], tables: [[
    ['위반행위', '근거 법조문', '과태료 금액(단위: 만원)', '과태료 금액(단위: 만원)', '과태료 금액(단위: 만원)'],
    ['', '', '1차 위반', '2차 위반', '3차 이상 위반'],
    ['바. 법 제9조제8항을 위반하여 금연구역에서 흡연을 한 경우', '법 제34조제3항제2호', '', '', ''],
    ['1) 법 제9조제4항에 따라 공중이 이용하는 시설의 소유자·점유자 또는 관리자가 지정한 금연구역에서 흡연을 한 경우', '', '10', '10', '10'],
    ['4) 법 제9조제7항에 따라 지방자치단체가 지정한 금연구역에서 흡연을 한 경우', '', '10만원의 범위에서 해당 지방자치단체의 조례로 정하는 금액', '10만원의 범위에서 해당 지방자치단체의 조례로 정하는 금액', '10만원의 범위에서 해당 지방자치단체의 조례로 정하는 금액'],
  ]] };
  const rows = fineRows(annex);
  assert.equal(rows.length, 2);
  assert.match(rows[0].text, /^바\. 법 제9조제8항을 위반하여 금연구역에서 흡연을 한 경우 1\) 법 제9조제4항/);
  assert.equal(rows[0].basis[0].ho, 2);
  assert.ok(rows[1].cells.every((c) => c.local));
  // 조례 본문 “법 제34조제3항에 따라 5만원의 과태료” — 조례로 정하게 맡긴 줄이 있으면 다르다고 하지 않는다 (대전광역시 금연구역 조례 제10조)
  const body = [{ text: '', basis: [{ jo: 34, joSub: 0, hang: 3, ho: 0, hoSub: 0 }], cells: [{ key: 'c0', label: '', min: 50_000, max: 50_000 }], body: true }];
  assert.equal(compareRows(body, rows).diffs.length, 0);
});

test('줄 견주기 — 큼·작음·차수 구조 다름·같음', () => {
  const row = (cells) => ({ text: '', basis: [], cells: cells.map(([key, v]) => ({ key, label: '', min: v, max: v })) });
  const dec = row([['n1', 400], ['n2', 600], ['n3', 800]]);
  assert.equal(compareRow(row([['n1', 400], ['n2', 600], ['n3', 800]]), dec), null);
  assert.equal(compareRow(row([['n1', 200], ['n2', 400], ['n3', 600]]), dec).type, 'under');
  assert.equal(compareRow(row([['n1', 500], ['n2', 600], ['n3', 800]]), dec).type, 'over');
  assert.equal(compareRow(row([['n1', 500], ['n2', 500], ['n3', 800]]), dec).type, 'mixed');
  assert.equal(compareRow(row([['n1', 400], ['n2', 600]]), dec).type, 'shape'); // 3차가 없다
  assert.equal(compareRow(row([['c0', 600]]), dec).type, 'shape'); // 차수 없이 한 금액
  assert.equal(compareRow(row([['c0', 900]]), dec).type, 'over');
  assert.equal(compareRow(row([['c0', 5]]), row([['n1', 5], ['n2', 5], ['n3', 5]])), null); // 차수마다 같은 금액이면 한 금액과 같다
  // 시행령이 범위(“8천원 이상 5만원 이하”)면 그 안인지
  const range = { text: '', basis: [], cells: [{ key: 'n1', label: '', min: 8_000, max: 50_000 }] };
  assert.equal(compareRow(row([['n1', 30_000]]), range), null);
  assert.equal(compareRow(row([['n1', 5_000]]), range).type, 'under');
  assert.equal(compareRow(row([['n1', 60_000]]), range).type, 'over');
});

test('조례 별표가 시행령 별표보다 낮아도, 법이 시·도 몫 과태료를 조례에 맡겼고 법 상한 안이면 참고 — 대전광역시 무형유산 조례 별표(200·400·600만원)와 시행령 별표 2(400·600·800만원)', async () => {
  const { items, stats } = await heritageRun(['200', '400', '600']);
  const list = items.get(heritageOrd.mst);
  assert.equal(list.length, 1);
  const x = list[0];
  assert.equal(x.kind, 'fineDecree');
  assert.equal(x.verdict, 'check');
  assert.equal(x.where, '제27조·별표');
  assert.match(x.target, /「무형유산의 보전 및 진흥에 관한 법률 시행령」 별표 2/);
  assert.equal(x.rows[0].type, 'under');
  assert.equal(x.rows[0].mine, '1차 200만원·2차 400만원·3차 600만원');
  assert.equal(x.rows[0].theirs[0].amounts, '1차 400만원·2차 600만원·3차 800만원');
  // 법이 과태료를 조례로 정하게 맡긴 것을 함께 알린다
  assert.equal(x.left, '제58조');
  // 법 제58조제2항: “대통령령 또는 조례로 정하는 바에 따라 국가유산청장 또는 시ㆍ도지사가 부과ㆍ징수” — 시·도 몫은 조례가 법 상한(1천만원) 안에서 정한다(2026. 12. 1.)
  assert.equal(x.low, true);
  assert.equal(x.share, '제58조제2항');
  assert.match(x.reason, /^법 제58조제2항이 지방자치단체 몫 과태료를 조례로 정하게 했습니다 — 조례 금액이 법 상한\(1,000만원\) 안이라 시행령 금액에 묶이지 않습니다/);
  assert.match(x.reason, /시행령보다 작음 1줄/);
  assert.match(x.reason, /법 제58조가 과태료를 조례로 정하는 바에 따라 부과하도록/);
  assert.equal(stats.compared, 1);
  assert.deepEqual(stats.unavailable, []);
});

test('시·도 몫이어도 법 상한(1천만원)을 넘는 칸이 있으면 지금처럼 확인할 것', async () => {
  const [x] = (await heritageRun(['400', '800', '1200'])).items.get(heritageOrd.mst);
  assert.equal(x.low, undefined);
  assert.equal(x.share, undefined);
  assert.doesNotMatch(x.reason, /묶이지 않습니다/);
});

test('시행령 별표와 금액이 같으면 조용히 — 법 상한 쪽 판정에도 걸리지 않는다', async () => {
  assert.equal((await heritageRun(['400', '600', '800'])).items.size, 0);
});

test('시행령보다 크면 확인할 것(법 상한 안이어도)', async () => {
  const x = (await heritageRun(['500', '700', '900'])).items.get(heritageOrd.mst)[0];
  assert.equal(x.rows[0].type, 'over');
  assert.match(x.reason, /시행령보다 큼 1줄/);
});

test('근거 조문이 옛 번호여도 위반행위 글이 뚜렷이 닮은 줄과 맞댄다', () => {
  const ord = fineRows(heritageOrdAnnex('400', '600', '800')).map((r) => ({ ...r, basis: [{ jo: 58, joSub: 0, hang: 1, ho: 1, hoSub: 0 }] })); // 호 번호가 밀린 조례
  assert.ok(similar(ord[0].text, fineRows(heritageDecreeAnnex)[1].text) >= 0.6);
  assert.equal(compareRows(ord, fineRows(heritageDecreeAnnex)).diffs.length, 0);
});

// 「지방의료원의 설립 및 운영에 관한 법률」 제29조, 시행령 [별표] — 「대전광역시의료원 설립 및 운영 조례」 제7조
const hospitalLaw = { name: '지방의료원의 설립 및 운영에 관한 법률', link: '', structure: { '29-0': { title: '과태료', texts: {
  '1-': '① 다음 각 호의 어느 하나에 해당하는 자에게는 300만원 이하의 과태료를 부과한다.\n1. 제5조제2항을 위반하여 유사명칭을 사용한 자\n2. 정당한 사유 없이 제23조제2항에 따른 검사를 거부ㆍ방해 또는 기피한 자',
  '2-': '② 제1항에 따른 과태료는 지방자치단체의 조례로 정하는 바에 따라 지방자치단체의 장이 부과ㆍ징수한다. 다만, 제1항제2호에 따른 과태료 중 보건복지부 소속 공무원의 검사를 거부ㆍ방해 또는 기피한 자에 대한 과태료는 대통령령으로 정하는 바에 따라 보건복지부장관이 부과ㆍ징수한다.',
} } } };
const hospitalDecree = { name: '지방의료원의 설립 및 운영에 관한 법률 시행령', link: '', structure: {}, annexes: [{ label: '별표', title: '과태료의 부과기준(제18조 관련)', download: 'h' }] };
const hospitalDecreeAnnex = { label: '별표', header: '', title: '과태료의 부과기준(제18조 관련)', paras: [], tables: [[
  ['위반행위', '근거 법조문', '과태료 금액(단위: 만원)', '과태료 금액(단위: 만원)', '과태료 금액(단위: 만원)'],
  ['', '', '1차 위반', '2차 위반', '3차 이상 위반'],
  ['정당한 사유 없이 법 제23조제2항에 따른 보건복지부 소속 공무원의 검사를 거부ㆍ방해 또는 기피한 경우', '법 제29조제1항제2호', '75', '150', '300'],
]] };
const hospitalText = '제7조(과태료) 시장은 법 제29조에 따라 다음 각 호의 어느 하나에 해당하는 자에게 과태료를 부과ㆍ징수한다.1. 의료원과 유사한 명칭을 사용한 자: 100만원2. 정당한 사유 없이 의료원에 대한 검사를 거부ㆍ방해하거나 기피한 자: 200만원';

test('본문의 호마다 적은 금액 — 과태료를 매기는 문장이 이끄는 호만, 포상금 호는 아님', () => {
  const rows = bodyRows(hospitalText, []);
  assert.deepEqual(rows.map((r) => r.cells[0].max), [1_000_000, 2_000_000]);
  assert.match(rows[1].text, /검사를 거부ㆍ방해하거나 기피한 자$/);
  // 「대전광역시 서구 폐기물관리 조례」 제29조(포상금 지급 등)
  const reward = '제29조(포상금 지급 등)① 법 제68조제3항제1호에 따른 불법투기 행위를 신고한 사람에 대하여는 「폐기물관리법 시행령」 제38조의4 별표 8에 따른 과태료 부과금액의 20퍼센트를 포상금으로 지급할 수 있다.② 종량제봉투에 대하여 다음 각 호의 사실을 신고한 사람에 대하여는 각각의 포상금을 지급할 수 있다.1. 불법 제작 사실 신고: 20만원2. 유통ㆍ판매 사실 신고: 10만원③ 제1항과 제2항의 포상금은 예산의 범위에서 지급한다.';
  assert.deepEqual(bodyRows(reward, []), []);
});

test('법이 과태료를 조례에 맡겼는지 — “조례로 정하는 바에 따라 … 부과ㆍ징수”', () => {
  assert.equal(leftToOrdinance(hospitalLaw, [{ jo: 29 }]), '제29조');
  assert.equal(leftToOrdinance(heritageLaw), '제58조');
  assert.equal(leftToOrdinance({ structure: { '57-0': { title: '과태료', texts: { '1-': '① 200만원 이하의 과태료를 부과한다.', '3-': '③ 과태료는 대통령령으로 정하는 바에 따라 시장이 부과ㆍ징수한다.' } } } }), '');
});

test('본문 호의 한 금액과 시행령의 차수별 금액 — 차수 구조가 다름으로 확인할 것, 시행령에 없는 위반행위(유사 명칭)는 견주지 않음', async () => {
  const ord = { mst: '1961009', name: '대전광역시의료원 설립 및 운영 조례' };
  const texts = new Map([[ord.mst, { arts: new Map([['제7조', hospitalText]]), ord }]]);
  const cites = [{ ord, law: hospitalLaw, c: { name: '지방의료원의설립및운영에관한법률', article: { label: '제7조', title: '과태료' }, locs: [{ jo: 29, joSub: 0, hang: 0, ho: 0 }] } }];
  const { items, stats } = await fineDecreeItems(cites, texts, loader([], { h: hospitalDecreeAnnex }), async () => hospitalDecree);
  const x = items.get(ord.mst)[0];
  assert.equal(x.where, '제7조');
  assert.equal(x.rows.length, 1);
  // 시행령 줄은 “보건복지부 소속 공무원의 검사” 전용인데 조례 호에는 누구의 검사인지 없다 — 빼지 않고 ‘같은 위반행위인지 확인 필요’로 낮춘다(낮추기 전 판정은 차수 구조가 다름)
  assert.equal(x.rows[0].type, 'scope');
  assert.equal(x.rows[0].was, 'shape');
  assert.match(x.rows[0].note, /‘보건복지부 소속 공무원’의 처분·검사에만 적용되는 줄일 수 있습니다\(조례 줄에는 그 기관이 적혀 있지 않습니다\) — 같은 위반행위인지 확인하세요/);
  assert.equal(x.rows[0].mine, '200만원');
  assert.equal(x.left, '제29조');
  assert.equal(x.verdict, 'check');
  assert.equal(x.low, true);
  assert.match(x.reason, /금액과 다를 수 있습니다\(같은 위반행위인지 확인 필요 1줄\)/);
  assert.match(x.reason, /시행령 줄과 같은 위반행위인지 먼저 확인하세요/);
  assert.doesNotMatch(x.reason, /문제\s*(?:가\s*)?(?:아님|아닙니다|없)/);
  assert.equal(stats.unmatched, 1);
  // 법 상한(300만원) 안이라 법 상한 쪽 판정은 그대로 조용하다
  assert.equal((await fineLawItems(cites, texts)).size, 0);
});

test('시행령이나 별표를 받지 못하면 항목을 내지 않고 받지 못한 것으로 적는다 — 다른 결과에 번지지 않음', async () => {
  const texts = new Map([[heritageOrd.mst, { arts: new Map([['제27조', '제27조(과태료의 부과기준) 법 제58조에 따른 과태료의 부과기준은 별표와 같다.']]), ord: heritageOrd }]]);
  const cites = [{ ord: heritageOrd, law: heritageLaw, c: { name: 'x', article: { label: '제27조', title: '과태료의 부과기준' }, locs: [{ jo: 58, joSub: 0, hang: 0, ho: 0 }] } }];
  const a = await fineDecreeItems(cites, texts, loader([heritageOrdAnnex('200', '400', '600')], {}), async () => { throw new Error('인터넷 끊김'); });
  assert.equal(a.items.size, 0);
  assert.deepEqual(a.stats.unavailable, ['「무형유산의 보전 및 진흥에 관한 법률 시행령」']);
  const b = await fineDecreeItems(cites, texts, loader([heritageOrdAnnex('200', '400', '600')], {}), async () => heritageDecree);
  assert.equal(b.items.size, 0);
  assert.deepEqual(b.stats.unavailable, ['「무형유산의 보전 및 진흥에 관한 법률 시행령」 별표 2']);
});

test('시행령에 과태료 별표가 없으면(조례에 맡긴 법 — 「지역보건법」) 맞대지 않는다 · 과태료 별표 고르기', async () => {
  assert.deepEqual(decreeFineAnnexes(heritageDecree).map((a) => a.label), ['별표 2']);
  assert.deepEqual(decreeFineAnnexes({ annexes: [{ label: '별표', title: '서비스대상자와 부양의무자 조사 관련 전산망 또는 자료(제22조의2제2항 관련)', download: 'x' }] }), []);
});

// 「옥외광고물 등의 관리와 옥외광고산업 진흥에 관한 법률 시행령」 [별표 8] — 범위(“○원 이상 ○원 이하”)로 정하고 세부 금액은 조례에 맡긴 줄들
const signDecreeAnnex = { label: '별표 8', header: '', title: '과태료의 부과기준(제55조 관련)', paras: [], tables: [[
  ['위반행위', '근거 법조문', '과태료 금액', '과태료 금액', '과태료 금액'],
  ['', '', '1차 위반', '2차 위반', '3차 이상 위반'],
  ['다. 법 제11조제1항 단서를 위반하여 변경등록을 하지 않은 경우', '법 제20조제1항제2호', '', '', ''],
  ['  1) 30일 이상 90일 미만', '', '15만원 이상 80만원 이하', '15만원 이상 80만원 이하', '15만원 이상 80만원 이하'],
  ['  2) 90일 이상 180일 미만', '', '80만원 이상 150만원 이하', '80만원 이상 150만원 이하', '80만원 이상 150만원 이하'],
  ['  3) 180일 이상 1년 미만', '', '150만원 이상 300만원 이하', '150만원 이상 300만원 이하', '150만원 이상 300만원 이하'],
  ['  4) 1년 이상', '', '300만원 이상 500만원 이하', '300만원 이상 500만원 이하', '300만원 이상 500만원 이하'],
  ['라. 법 제12조제2항을 위반하여 교육을 이수하지 않은 경우', '법 제20조제2항', '10만원 이상 30만원 이하', '30만원 이상 50만원 이하', '50만원 이상 100만원 이하'],
  ['마. 법 제16조를 위반하여 광고물에 허가 또는 신고번호 등의 표시를 하지 않거나 거짓으로 표시한 경우', '법 제20조제1항제5호', '20만원 이상 100만원 이하', '100만원 이상 250만원 이하', '250만원 이상 500만원 이하'],
]] };
// 「천안시 옥외광고물 등의 관리와 옥외광고산업 진흥에 관한 조례」 [별표 6] — 아랫줄 금액을 한 칸에 줄줄이 적었다
const signOrdAnnex = (edu1 = '25만원', late = '67만원 117만원 217만원 400만원') => ({ label: '별표 6', header: '[별표 6] <개정 2025.5.1.>', title: '과태료 부과기준(제27조 관련)', paras: [], tables: [[
  ['위반행위 (광고물의 종류)', '근 거 법조문', '1차 위반', '2차 위반', '3차 위반'],
  ['다. 법 제11조제1항 단서에 따른 변경등록을 하지 않은 경우 1) 30일 이상 90일 미만 2) 90일 이상 180일 미만 3) 180일 이상 1년 미만 4) 1년 이상', '법 제20조 제1항제2호', late, late, late],
  ['라. 법 제16조에 따른 광고물 실명제 표시를 하지 않거나 허위로 표시한 경우', '법 제20조 제1항제5호', '80만원', '200만원', '500만원'],
  ['마. 법 제12조제2항을 위반하여 교육을 이수하지 않은 경우', '법 제20조 제2항', edu1, '45만원', '100만원'],
]] });

test('시행령이 범위로 정한 줄 — 조례 금액이 그 안이면 조용히, 벗어나면 확인할 것. 한 칸에 줄줄이 적은 금액은 근거가 같은 시행령 줄 모두의 범위와', () => {
  assert.deepEqual(cellAmount('67만원 117만원 217만원 400만원'), { min: 670_000, max: 4_000_000, multi: true });
  assert.deepEqual(cellAmount('장당 8천원 장당 17천원 장당 25천원'), { min: 8_000, max: 25_000, multi: true });
  const dec = fineRows(signDecreeAnnex);
  assert.equal(dec.length, 6);
  assert.equal(compareRows(fineRows(signOrdAnnex()), dec).diffs.length, 0);
  // 교육 미이수 1차 35만원 — 시행령 1차는 10만원 이상 30만원 이하
  const over = compareRows(fineRows(signOrdAnnex('35만원')), dec).diffs;
  assert.equal(over.length, 1);
  assert.equal(over[0].type, 'over');
  // 변경등록 5만원~600만원 — 시행령 아랫줄 넷을 합친 범위(15만원~500만원)를 위아래로 벗어남
  const both = compareRows(fineRows(signOrdAnnex('25만원', '5만원 117만원 217만원 600만원')), dec).diffs;
  assert.equal(both.length, 1);
  assert.equal(both[0].type, 'mixed');
  assert.equal(both[0].ds.length, 4);
});

test('“영 제55조에 따른 과태료의 세부 부과기준은 별표 6과 같다” — 시행령 과태료 조를 인용하면 그 시행령의 과태료 별표와. “영”을 풀지 못했으면 이름이 같은 법의 시행령으로', async () => {
  const ord = { mst: '77', name: '천안시 옥외광고물 등의 관리와 옥외광고산업 진흥에 관한 조례' };
  const law = { name: '옥외광고물 등의 관리와 옥외광고산업 진흥에 관한 법률', link: '', structure: { '20-0': { title: '과태료', texts: { '1-': '① 다음 각 호의 어느 하나에 해당하는 자에게는 500만원 이하의 과태료를 부과한다.', '3-': '③ 과태료는 대통령령으로 정하는 바에 따라 시장등이 부과ㆍ징수한다.' } } } };
  const decree = { name: `${law.name} 시행령`, link: '', structure: { '55-0': { title: '과태료의 부과기준', texts: { '0-': '법 제20조제1항 및 제2항에 따른 과태료의 부과기준은 별표 8과 같다.' } } }, annexes: [{ label: '별표 5', title: '이행강제금 부과기준(제43조제1항 관련)', download: 'k5' }, { label: '별표 8', title: '과태료의 부과기준(제55조 관련)', download: 'k8' }] };
  const texts = new Map([[ord.mst, { arts: new Map([['제27조', '제27조(과태료의 부과기준) 영 제55조에 따른 과태료의 세부 부과기준은 별표 6과 같다.']]), ord }]]);
  const load = loader([signOrdAnnex('35만원')], { k8: signDecreeAnnex });
  // ① “영”이 약칭으로 풀린 경우 — 시행령 인용이 그 조문에 달려 있다
  const cited = [{ ord, law: decree, c: { name: 'x', article: { label: '제27조', title: '과태료의 부과기준' }, locs: [{ jo: 55, joSub: 0, hang: 0, ho: 0 }] } }];
  const a = await fineDecreeItems(cited, texts, load, async () => { throw new Error('부르지 않아야 한다'); });
  assert.equal(a.items.get(ord.mst)[0].where, '제27조·별표 6');
  assert.match(a.items.get(ord.mst)[0].target, /시행령」 별표 8/);
  // ② 풀리지 않은 경우 — 제1조에서 인용한 법(이름이 조례 이름에 들어 있다)의 시행령을 찾는다. 관계없는 법(민법)의 시행령은 찾지 않는다
  const asked = [];
  const other = { name: '민법', link: '', structure: {} };
  const bare = [{ ord, law, c: { name: 'y', article: { label: '제1조', title: '목적' }, locs: [] } }, { ord, law: other, c: { name: 'z', article: { label: '제3조', title: '' }, locs: [] } }];
  const b = await fineDecreeItems(bare, texts, load, async (name) => { asked.push(name); return name === law.name ? decree : null; });
  assert.deepEqual(asked, [law.name]);
  assert.equal(b.items.get(ord.mst)[0].rows[0].type, 'over');
  assert.equal(nameCovers('함양군 지하수 조례', '지하수법'), true);
  assert.equal(nameCovers('함양군 지하수 조례', '민법'), false);
});

test('가로로 합친 칸 — 머리 칸과 금액 칸의 너비가 어긋나도 칸이 시작하는 열의 차수로 읽는다 (「도로법 시행령」 별표 7)', () => {
  // 머리는 “1회 | 2회(2칸) | 3회 이상(2칸)”, 금액은 “100(2칸) | 150(2칸) | 200” — 뽑아 온 표에는 합친 칸이 열마다 되풀이된다
  const table = [
    ['위반행위', '근거 법조문', '과태료 금액', '과태료 금액', '과태료 금액', '과태료 금액', '과태료 금액'],
    ['', '', '1회 위반', '2회 위반', '2회 위반', '3회 위반 이상', '3회 위반 이상'],
    ['가. 법 제56조제3항을 위반하여 도로대장을 제출하지 않거나 거짓으로 제출한 경우', '법 제117조 제2항제1호', '200', '200', '200', '200', '200'],
    ['라. 법 제62조제1항을 위반하여 안전사고 방지대책을 마련하지 않은 경우', '법 제117조 제2항제4호', '100', '100', '150', '150', '200'],
    ['나. 보험에 가입하지 않은 경우', '법 제117조 제2항제9호', '1만원 초과 10만원 이하', '1만원 초과 10만원 이하', '1만원 초과 10만원 이하', '1만원 초과 10만원 이하', '1만원 초과 10만원 이하'],
  ];
  Object.defineProperty(table, 'cont', { value: [
    [false, false, false, true, true, true, true], [false, false, false, false, true, false, true],
    [false, false, false, false, true, false, true], // 200 | 200(2칸) | 200(2칸)
    [false, false, false, true, false, true, false], // 100(2칸) | 150(2칸) | 200
    [false, false, false, true, true, true, true], // 한 칸이 모든 차수에 걸침
  ] });
  const rows = fineRows({ label: '별표 7', header: '', title: '과태료의 부과기준(제105조제1항 관련)', paras: ['(단위: 만원)'], tables: [table] });
  assert.deepEqual(rows.map((r) => r.cells.map((c) => [c.key, c.max])), [
    [['n1', 2_000_000], ['n2', 2_000_000], ['n3', 2_000_000]],
    [['n1', 1_000_000], ['n2', 1_500_000], ['n3', 2_000_000]],
    [['n1', 100_000], ['n2', 100_000], ['n3', 100_000]],
  ]);
});

test('가로로 합친 칸 — 합친 칸을 하나로 센 금액 칸 수가 차수 수와 같으면 차례대로 짝짓는다 (동작구 옥외광고물 조례 별표 6)', () => {
  // 머리는 “1차(2칸) | 2차(2칸) | 3차”, 금액은 “80 | 200(2칸) | 500(2칸)” — 시작 열의 머리로 읽으면 2차가 500만원이 되어 시행령(100만원 이상 250만원 이하)보다 크다고 잘못 알린다
  const table = [
    ['위반행위(광고물의 종류)', '근 거 법조문', '1차 위반', '1차 위반', '2차 위반', '2차 위반', '3차 위반'],
    ['라. 법 제16조에 따른 광고물 실명제 표시를 하지 않거나 허위로 표시한 경우', '법 제20조제1항제5호', '80만원', '200만원', '200만원', '500만원', '500만원'],
    ['마. 법 제12조제2항을 위반하여 교육을 이수하지 않은 경우', '법 제20조제2항', '25만원', '45만원', '45만원', '100만원', '100만원'],
  ];
  Object.defineProperty(table, 'cont', { value: [
    [false, false, false, true, false, true, false],
    [false, false, false, false, true, false, true],
    [false, false, false, false, true, false, true],
  ] });
  const rows = fineRows({ label: '별표 6', header: '[별표 6] 과태료 부과기준', title: '', paras: [], tables: [table] });
  assert.deepEqual(rows.map((r) => r.cells.map((c) => [c.key, c.max])), [
    [['n1', 800_000], ['n2', 2_000_000], ['n3', 5_000_000]],
    [['n1', 250_000], ['n2', 450_000], ['n3', 1_000_000]],
  ]);
  // 시행령 별표 8 — 1차 20만원 이상 100만원 이하, 2차 100만원 이상 250만원 이하, 3차 250만원 이상 500만원 이하: 범위 안이라 다르지 않다
  const dec = [{ text: '마. 법 제16조를 위반하여 광고물에 허가 또는 신고번호 등의 표시를 하지 않거나 거짓으로 표시한 경우', own: '', basis: basisLocs('법 제20조제1항제5호'), cells: [
    { key: 'n1', label: '1차', min: 200_000, max: 1_000_000 }, { key: 'n2', label: '2차', min: 1_000_000, max: 2_500_000 }, { key: 'n3', label: '3차', min: 2_500_000, max: 5_000_000 }] }];
  assert.deepEqual(compareRows([rows[0]], dec).diffs, []);
});

test('“[별표 7]” 머리가 표 첫 줄에 든 첨부 — 표 안의 머리로 별표를 나눠 찾는다 (논산시 옥외광고물 등 관리 조례)', () => {
  const list = [{ label: '별표 3', header: '[별표 3]', title: '옥외광고사업 종사자 등의 교육', paras: [], tables: [
    [['종 류', '교육시간'], ['신규 교육', '6시간']],
    [['[별표 4]', '[별표 4]', '[별표 4]'], ['광고물등의 허가ㆍ신고 수수료(제26조제1항제1호 관련)', '광고물등의 허가ㆍ신고 수수료(제26조제1항제1호 관련)', '광고물등의 허가ㆍ신고 수수료(제26조제1항제1호 관련)'], ['광고물등', '수수료', '수수료'], ['벽면 이용 간판', '4,000원', '4,000원'],
      ['[별표 7]', '[별표 7]', '[별표 7]'], ['과태료 부과기준(제27조 관련)', '과태료 부과기준(제27조 관련)', '과태료 부과기준(제27조 관련)'], ['위반행위', '근거 법조문', '과태료 금액'], ['4. 법 제12조제2항을 위반하여 교육을 이수하지 않은 경우', '법 제20조제2항', '20만원 50만원 80만원']],
  ] }];
  const out = withMarkedTables(list);
  assert.deepEqual(out.map((x) => x.label), ['별표 3', '별표 4', '별표 7']);
  const seven = out.find((x) => x.label === '별표 7');
  assert.equal(seven.title, '과태료 부과기준(제27조 관련)');
  const rows = fineRows(seven);
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].cells[0].min, rows[0].cells[0].max], [200_000, 800_000]);
  // 차수별 금액을 한 칸에 줄줄이 적은 것은 ‘차수 구조가 다름’이 아니다 — 시행령 범위(10만원~100만원) 안이면 조용히
  assert.equal(compareRows(rows, fineRows(signDecreeAnnex)).diffs.length, 0);
});

// 전국 저장본으로 돌려 보고 잡은 잘못 맞댄 꼴 넷(2026. 11. 30.) — 모두 조용해야 한다
const roadDecreeAnnex = { label: '별표 7', header: '', title: '과태료의 부과기준(제105조제1항 관련)', paras: ['(단위: 만원)'], tables: [[
  ['위반행위', '근거 법조문', '1회 위반', '2회 위반', '3회 위반 이상'],
  ['가. 법 제56조제3항을 위반하여 도로대장을 제출하지 않거나 거짓으로 제출한 경우', '법 제117조 제2항제1호', '200', '200', '200'],
  ['나. 법 제61조제1항에 따른 도로점용허가 면적을 초과하여 점용한 경우', '법 제117조 제2항제2호', '제3호에 따른 금액', '제3호에 따른 금액', '제3호에 따른 금액'],
  ['다. 법 제61조제1항에 따른 도로점용허가를 받지 않고 물건 등을 도로에 일시 적치한 경우', '법 제117조 제2항제3호', '제3호에 따른 금액', '제3호에 따른 금액', '제3호에 따른 금액'],
  ['라. 법 제62조제1항을 위반하여 안전사고 방지대책을 마련하지 않은 경우', '법 제117조 제2항제4호', '100', '150', '200'],
  ['사. 법 제62조제5항에 따른 주요지하매설물 관리자의 참여 없이 굴착공사를 시행한 경우', '법 제117조 제2항제6호', '200', '200', '200'],
]] };

test('시행령이 금액을 따로 정한 줄(“제3호에 따른 금액”)도 짝 찾기에 남긴다 — 옛 호 번호를 적은 조례 줄이 엉뚱한 줄과 맞대어지지 않게 (영월군 도로점용료 조례 별표)', () => {
  const dec = fineRows(roadDecreeAnnex);
  assert.equal(dec.length, 5);
  assert.deepEqual(dec[1].cells, []);
  // 조례 줄의 근거는 옛 번호(제2항제1호 — 지금은 도로대장 줄), 위반행위는 면적 초과 점용
  const ord = fineRows({ label: '별표', header: '[별표]', title: '과태료 부과기준(제6조 관련)', paras: ['(단위 : 원)'], tables: [[
    ['위 반 행 위', '근거 법조문', '부 과 기 준', '과태료 상한금액'],
    ['법 제61조제1항에 따른 도로점용허가 면적을 초과하여 점용한 경우', '법 제117조 제2항제1호', '초과 점용면적 1제곱미터 이하 50,000원, 1제곱미터를 초과하는 매 1제곱미터 이내마다 100,000원 추가', '1,500,000원'],
  ]] });
  assert.equal(ord[0].cells.find((c) => c.max != null).max, 1_500_000);
  const r = compareRows(ord, dec);
  assert.equal(r.diffs.length, 0);
  assert.equal(r.compared, 0);
  assert.equal(r.unmatched, 1);
});

test('한쪽만 차수로 나눴어도 금액이 모두 같으면 같은 것 (평택시 도로점용 조례 별표 3 — 부과금액·상한 200만원, 시행령 1~3회 200만원)', () => {
  const ord = fineRows({ label: '별표 3', header: '', title: '과태료 부과기준', paras: [], tables: [[
    ['구분', '위반행위', '근거 법조문', '과태료 금액', '과태료 상한금액'],
    ['6.', '법 제62조제5항에 따른 관리자의 입회없이 굴착 공사를 시행한 경우', '법 제117조 제2항제5호', '2,000,000원', '2,000,000원'],
  ]] });
  assert.equal(ord[0].cells.length, 1); // 차수 머리가 없는 금액 칸에 같은 금액이 이어지면 한 번만
  assert.equal(compareRows(ord, fineRows(roadDecreeAnnex)).diffs.length, 0);
  const two = { text: ord[0].text, basis: ord[0].basis, cells: [{ key: 'c0', label: '', min: 2_000_000, max: 2_000_000 }, { key: 'c1', label: '', min: 2_000_000, max: 2_000_000 }] };
  assert.equal(compareRow(two, fineRows(roadDecreeAnnex)[4]), null);
});

test('아랫줄끼리는 아랫줄 글로 짝을 고른다 — 조례의 입간판 줄을 시행령의 벽보·전단 줄과 맞대지 않는다 (원주시 옥외광고물 조례 별표 6)', () => {
  const dec = fineRows({ label: '별표 8', header: '', title: '과태료의 부과기준(제55조 관련)', paras: [], tables: [[
    ['위반행위', '근거 법조문', '1차 위반', '2차 위반', '3차 이상 위반'],
    ['가. 법 제3조 또는 제3조의2를 위반하여 입간판ㆍ현수막ㆍ벽보 및 전단을 표시하거나 설치한 경우 또는 법 제5조제2항제3호를 위반하여 금지광고물을 제작ㆍ표시한 경우', '법 제20조제1항제1호 및 제1호의2', '', '', ''],
    ['  1) 입간판     가) 연면적 3㎡ 이하     나) 연면적 3㎡ 초과', '', '개당 14만원 이상 80만원 이하 개당 80만원+연면적 3㎡ 초과하는 면적의 0.5㎡당 8만원을 더한 금액 이하', '개당 18만원 이상 105만원 이하 개당 105만원+연면적 3㎡ 초과하는 면적의 0.5㎡당 10만원을 더한 금액 이하', '개당 23만원 이상 135만원 이하 개당 135만원+연면적 3㎡ 초과하는 면적의 0.5㎡당 13만원을 더한 금액 이하'],
    [' 3) 벽보', '', '장당 8천원 이상 5만원 이하', '장당 1만원 이상 6만원 이하', '장당 1만3천원 이상 8만원 이하'],
    [' 4) 전단', '', '장당 5천원 이상 5만원 이하', '장당 6천원 이상 6만원 이하', '장당 8천원 이상 8만원 이하'],
  ]] });
  assert.equal(dec.length, 3); // 머리 줄(가.)은 줄이 아니다
  const ord = fineRows({ label: '별표 6', header: '', title: '과태료 부과기준(제26조 관련)', paras: [], tables: [[
    ['위반행위', '근 거 법조문', '과태료', '과태료', '과태료'],
    ['', '', '1차', '2차', '3차'],
    ['가. 법 제3조를 위반하여 입간판ㆍ현수막ㆍ벽보ㆍ전단을 표시 또는 설치하거나, 법 제5조제2항제3호를 위반하여 금지광고물을 제작ㆍ표시한 경우', '법 제20조제1항제1호 및 제1호의2', '', '', ''],
    ['1) 입간판 가) 연면적 1㎡ 이하', '', '14만원', '18만원', '23만원'],
    ['3) 벽보', '', '장당 3만원', '장당 4만원', '장당 5만원'],
  ]] });
  const r = compareRows(ord, dec);
  assert.equal(r.diffs.length, 0); // 입간판 줄의 짝은 계산식 줄이라 견주지 않고, 벽보는 범위 안
  assert.equal(r.compared, 1);
  // 벽보 1차 6만원이면 시행령 1차(8천원 이상 5만원 이하)를 넘는다
  ord[1].cells[0] = { ...ord[1].cells[0], min: 60_000, max: 60_000 };
  assert.equal(compareRows(ord, dec).diffs[0].type, 'over');
});

test('본문 금액은 “○원의 과태료”로 못박은 것만 — “50만원을 넘을 수 없다”는 상한이라 맞대지 않는다 (춘천시 도로점용료 및 과태료 부과ㆍ징수 조례 제4조)', async () => {
  const ord = { mst: '1024827', name: '춘천시 도로점용료 및 과태료 부과ㆍ징수 조례' };
  const law = { name: '도로법', link: '', structure: { '117-0': { title: '과태료', texts: { '2-': '② 다음 각 호의 어느 하나에 해당하는 자에게는 300만원 이하의 과태료를 부과한다.' } } } };
  const decree = { name: '도로법 시행령', link: '', structure: {}, annexes: [{ label: '별표 7', title: '과태료의 부과기준(제105조제1항 관련)', download: 'r7' }] };
  const run = (text) => fineDecreeItems([{ ord, law, c: { name: '도로법', article: { label: '제4조', title: '과태료의 부과기준' }, locs: [{ jo: 117, joSub: 0, hang: 2, ho: 0 }] } }],
    new Map([[ord.mst, { arts: new Map([['제4조', text]]), ord }]]), loader([], { r7: roadDecreeAnnex }), async () => decree);
  assert.equal((await run('제4조(과태료의 부과기준) 「도로법」 제117조제2항 및 「농어촌도로 정비법」 제34조에 따른 과태료의 산정기준은 「도로법 시행령」 제105조 별표 7의 부과기준을 적용한다. 다만, 농어촌도로에 부과되는 금액은 50만원을 넘을 수 없다.')).items.size, 0);
  // 근거를 호까지 밝히고 못박은 금액이 그 시행령 줄(1회 100·2회 150·3회 200만원)의 어느 차수보다도 작으면 확인할 것. 항까지만 밝혔으면 금액을 따로 정한 줄이 섞여 있어 견주지 않는다
  assert.equal((await run('제4조(과태료) 시장은 「도로법」 제117조제2항에 따라 30만원의 과태료를 부과한다.')).items.size, 0);
  const x = (await fineDecreeItems([{ ord, law, c: { name: '도로법', article: { label: '제4조', title: '과태료' }, locs: [{ jo: 117, joSub: 0, hang: 2, ho: 4 }] } }], new Map([[ord.mst, { arts: new Map([['제4조', '제4조(과태료) 시장은 「도로법」 제117조제2항제4호에 따라 30만원의 과태료를 부과한다.']]), ord }]]), loader([], { r7: roadDecreeAnnex }), async () => decree)).items.get(ord.mst)[0];
  assert.equal(x.cite, '과태료 30만원');
  assert.equal(x.rows[0].type, 'under');
});

test('설정 › 검진 범위와 개선 계획: 과태료 시행령 별표는 “지금 보는 것”에 있고 “다음에 더할 것”에는 없다', () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const scope = html.slice(html.indexOf('id="ckScope"'));
  const now = scope.slice(scope.indexOf('<b>지금 보는 것</b>'), scope.indexOf('<b>다음에 더할 것</b>'));
  const next = scope.slice(scope.indexOf('<b>다음에 더할 것</b>'), scope.indexOf('<b>사람이 판단할 것</b>'));
  assert.match(now, /<li>과태료 금액<\/li>/);
  assert.doesNotMatch(next, /과태료/);
});

test('조문이 가리킨 조례 별표를 받지 못하면 맞대지 못한 것으로 적어 둔다 — 조용히 넘어가지 않는다 (수성구 옥외광고물 조례 별표 6)', async () => {
  const ord = { name: '시험구 무형유산 조례', mst: 'x1', annexes: [{ no: '1', title: '[별표] 과태료의 부과기준', kind: '별표', download: 'https://law.example/a' }] };
  const text = '제27조(과태료의 부과기준) 법 제58조에 따른 과태료의 부과기준은 별표와 같다.';
  const cites = [{ ord, c: { name: heritageLaw.name, locs: [{ jo: 58, joSub: 0 }], article: { label: '제27조', title: '과태료의 부과기준' } }, law: heritageLaw }];
  const fineTexts = new Map([['x1', { arts: new Map([['제27조', text]]), ord }]]);
  const decree = { name: `${heritageLaw.name} 시행령`, link: '', structure: {}, annexes: [{ label: '별표 2', title: '과태료의 부과기준(제37조 관련)', download: 'https://law.example/d' }] };
  const { items, stats } = await fineDecreeItems(cites, fineTexts, async () => { throw new Error('받지 못함'); }, async () => decree);
  assert.equal(items.size, 0);
  assert.deepEqual(stats.unavailable, ['시험구 무형유산 조례 별표']);
});

// ── 같은 위반행위인지 분명하지 않은 줄은 빼지 않고 낮춰 알린다 (2026. 11. 30. 전국 저장본 표본 30줄 원문 대조) ──
// 의료원 조례의 과태료 별표 — 윗줄(누구의 검사인지) 아래 아랫줄마다 금액 (경상남도의료원·충청북도·경상북도 조례 별표)
const hospitalOrdAnnex = (who) => ({ label: '별표 1', header: '[별표 1]', title: '과태료 부과기준', paras: [], tables: [[
  ['위 반 행 위', '근거법령', '과태료금액'],
  [`2. 법 제23조제2항의 규정에 의하여 ${who} 행하는 지방의료원의 업무․회계 및 재산에 관한 검사를 거부․방해 또는 기피한 자`, '법 제29조 제1항 제2호', ''],
  ['가. 검사를 정당한 사유없이 거부한 때', '', '300만원'],
  ['라. 검사원이 요구한 자료를 지정기일까지 제출하지 아니한 때', '', '50만원'],
]] });
const hospitalRun = async (who) => {
  const ord = { mst: '1255701', name: '경상남도의료원 설립 및 운영 조례' };
  const texts = new Map([[ord.mst, { arts: new Map([['제13조', '제13조(과태료) 법 제29조제1항에 따른 과태료 부과기준은 별표 1과 같다.']]), ord }]]);
  const cites = [{ ord, law: hospitalLaw, c: { name: '지방의료원의설립및운영에관한법률', article: { label: '제13조', title: '과태료' }, locs: [{ jo: 29, joSub: 0, hang: 1, ho: 0 }] } }];
  return (await fineDecreeItems(cites, texts, loader([hospitalOrdAnnex(who)], { h: hospitalDecreeAnnex }), async () => hospitalDecree)).items.get(ord.mst);
};

test('시행령 줄이 특정 기관 전용(“보건복지부 소속 공무원의 검사”)인데 조례 줄은 다른 주체(“지방자치단체 소속 공무원”) — 빼지 않고 낮추고 까닭을 붙인다 (경상남도의료원 조례 별표 1)', async () => {
  const items = await hospitalRun('지방자치 단체 소속 공무원이');
  assert.equal(items.length, 1); // 항목은 그대로 남는다
  const x = items[0];
  assert.equal(x.verdict, 'check');
  assert.equal(x.rows.length, 2); // 줄도 그대로
  assert.deepEqual(x.rows.map((r) => r.type), ['scope', 'scope']);
  assert.deepEqual(x.rows.map((r) => r.was), ['shape', 'under']); // 낮추기 전 판정을 남긴다
  assert.match(x.rows[0].note, /시행령 줄은 ‘보건복지부 소속 공무원’의 처분·검사에만 적용되는 줄일 수 있습니다\(조례 줄에는 ‘지방자치단체 소속 공무원’으로 적혀 있습니다\) — 같은 위반행위인지 확인하세요/);
  assert.equal(x.low, true);
  assert.match(x.reason, /다를 수 있습니다\(같은 위반행위인지 확인 필요 2줄\)/);
  assert.match(x.reason, /시행령 줄은 ‘보건복지부 소속 공무원’의 처분·검사에만 적용되는 줄일 수 있습니다/);
  // 단정하는 말을 쓰지 않는다
  assert.doesNotMatch(x.reason + x.rows.map((r) => r.note).join(' '), /문제\s*(?:가\s*)?(?:아님|아닙니다|없습니다)|해당\s*없음|오탐/);
});

test('보고서 — 모든 줄이 낮춘 줄인 항목은 “확인할 것 · 같은 위반행위인지 먼저 확인”, 단정한 줄이 있으면 “확인할 것”. 항목 수는 그대로', async () => {
  const ordinance = { mst: '1255701', name: '경상남도의료원 설립 및 운영 조례', link: 'https://law.example/o' };
  const base = { home: { org: '경상남도', level: 'sido' }, date: '2026-11-30', ordinances: 1, citations: 0, issues: [], gaps: [], errors: [], summary: { high: 0, medium: 0, byType: {}, ordinancesHit: 0 } };
  const low = renderCheckupReport({ ...base, selfRefs: [{ ordinance, items: await hospitalRun('지방자치단체 소속 공무원이') }] });
  // 시행령 줄과 같은 위반행위인지 분명하지 않은 줄은 빼지 않고 ‘참고’ 칸에 — 까닭을 한 줄로 적는다
  const [a] = reportItems(low);
  assert.equal(reportItems(low).length, 1); assert.equal(a.b, 3);
  assert.match(a.prob, /시행령 줄과 같은 위반행위인지 분명하지 않습니다/);
  assert.match(a.todo, /같은 위반행위인지 먼저 보고/);
  assert.match(low, /조례 줄에는 ‘지방자치단체 소속 공무원’으로 적혀 있습니다/);
  const plain = renderCheckupReport({ ...base, selfRefs: [{ ordinance, items: await hospitalRun('보건복지부 및 지방자치단체 소속공무원이') }] });
  const [b] = reportItems(plain);
  assert.equal(reportItems(plain).length, 1); assert.equal(b.b, 2); // 단정한 줄이 있으면 ‘확인이 필요한 것’
  assert.doesNotMatch(b.text, /같은 위반행위인지/);
  for (const h of [low, plain]) assert.doesNotMatch(h.replace(/<script[\s\S]*?<\/script>/g, ''), /낮춤|낮춰/); // 화면 글에 ‘낮춤’이라는 말을 쓰지 않는다
});

test('조례 줄에 그 기관이 함께 적혀 있으면(“보건복지부 및 지방자치단체 소속공무원”) 낮추지 않는다 (경상북도 지방의료원 조례 별표 1)', async () => {
  const [x] = await hospitalRun('보건복지부 및 지방자치단체 소속공무원이');
  assert.deepEqual(x.rows.map((r) => r.type), ['shape', 'under']);
  assert.ok(x.rows.every((r) => !r.note && !r.was));
  assert.equal(x.low, undefined);
  assert.match(x.reason, /금액과 다릅니다\(시행령보다 작음 1줄, 차수 구조가 다름 1줄\)/);
});

test('특정 기관 찾기 — 중앙행정기관의 장·소속 공무원만. 시장·군수·구청장, 소방본부는 아니다. 옛 부처 이름으로 적은 조례 줄은 같은 주체로 본다', () => {
  assert.deepEqual(agenciesIn('정당한 사유 없이 법 제23조제2항에 따른 보건복지부 소속 공무원의 검사를 거부ㆍ방해 또는 기피한 경우'), [{ name: '보건복지부', shown: '보건복지부 소속 공무원' }]);
  assert.deepEqual(agenciesIn('가. 법 제41조제4항을 위반하여 인증을 받지 않은 상품에 국가유산청장이 정한 인증표시와 동일하거나 유사한 표시를 한 경우').map((a) => a.name), ['국가유산청']);
  assert.deepEqual(agenciesIn('환경부장관에게 통보하지 않은 경우').map((a) => a.name), ['환경부']);
  assert.deepEqual(agenciesIn('시장ㆍ군수ㆍ구청장의 명령을 위반한 경우, 자치구청장의 처분, 소방본부 소속 공무원의 검사, 교육청 소속 공무원, 사업의 일부 또는 전부'), []);
  const d = [{ text: '법 제23조제2항에 따른 보건복지부 소속 공무원의 검사를 거부ㆍ방해 또는 기피한 경우' }];
  assert.equal(scopeNote({ text: '보건복지가족부 소속 공무원의 검사를 거부한 자' }, d), '');
  assert.match(scopeNote({ text: '법 제23조제2항에 따른 검사를 거부․방해 또는 기피한 자' }, d), /조례 줄에는 그 기관이 적혀 있지 않습니다/);
  // 조례 줄의 다른 주체는 “소속 공무원”으로 적은 것만 옮긴다 — “전통시장”의 시장을 주체로 읽지 않는다
  assert.match(scopeNote({ text: '전통시장에 대한 검사를 거부한 자' }, d), /조례 줄에는 그 기관이 적혀 있지 않습니다/);
  assert.match(scopeNote({ text: '시장 소속 공무원의 검사를 거부한 자' }, d), /조례 줄에는 ‘시장 소속 공무원’으로 적혀 있습니다/);
  // 시행령 줄에 기관이 없으면 조례 줄에 무엇이 적혀 있든 낮추지 않는다
  assert.equal(scopeNote({ text: '군수의 시정명령을 따르지 아니한 자' }, [{ text: '법 제14조의4제3항에 따른 시정명령을 따르지 않은 경우' }]), '');
  // 짝 후보가 여럿이면 모두 그 기관 전용일 때만
  assert.equal(scopeNote({ text: '검사를 거부한 자' }, [...d, { text: '법 제23조제1항에 따른 보고를 하지 않은 경우' }]), '');
});

test('조례가 법을 준용하거나 조례 자체 조문 위반으로 적은 줄 — 낮추고 까닭을 붙인다 (전북특별자치도 환경영향평가 조례 별표 4 ↔ 「환경영향평가법 시행령」 별표 10)', () => {
  const staged = (a, b, c) => [a, b, c].map((v, k) => ({ key: `n${k + 1}`, label: `${k + 1}차`, min: v * 1e4, max: v * 1e4 }));
  const dec = [
    { text: '나. 법 제35조제2항(법 제52조의3제7항제1호에 따라 준용되는 경우를 포함한다)을 위반하여 관리대장에 협의 내용의 이행 상황을 기록하지 않거나 공사현장에 관리대장을 갖추어 두지 않은 경우', own: '', basis: basisLocs('법 제76조제4항 제1호'), cells: staged(200, 300, 500) },
    { text: '카. 법 제41조제3항에 따른 조치명령을 이행하지 않은 경우', own: '', basis: basisLocs('법 제76조제1항 제3호'), cells: staged(2000, 3500, 5000) },
  ].map((r) => ({ ...r, own: r.text }));
  const ord = [
    { text: '바. 제18조에 따라 준용하는 법 제41조제3항에 따른 조치명령을 이행하지 아니한 자', basis: basisLocs('제19조제1항제6호'), cells: staged(500, 700, 1000) },
    { text: '카. 제14조제2항을 위반하여 관리대장을 갖추어 두지 아니하거나 협의내용의 이행상황을 기록하지 아니한 자', basis: basisLocs('제19조제3항제1호'), cells: staged(100, 150, 200) },
  ].map((r) => ({ ...r, own: r.text }));
  const { diffs } = compareRows(ord, dec);
  assert.equal(diffs.length, 2); // 빼지 않는다
  assert.deepEqual(diffs.map((x) => x.type), ['scope', 'scope']);
  assert.equal(diffs[0].was, 'under'); // 글이 뚜렷이 닮아 ‘시행령보다 작음’으로 단정하던 줄
  assert.match(diffs[0].note, /법을 준용해 조례가 따로 둔 의무를 위반한 행위일 수 있습니다 — 시행령 금액이 그대로 적용되는 위반행위인지 확인하세요/);
  assert.match(diffs[1].note, /조례 자체 조문을 위반한 행위로 적혀 있습니다 — 시행령 줄과 같은 위반행위인지 확인하세요/);
  // “법 제○조를 위반하여”로 적은 조례 줄은 낮추지 않는다
  const plain = compareRows([{ ...ord[0], text: '바. 법 제41조제3항에 따른 조치명령을 이행하지 아니한 자', own: '' }], dec).diffs;
  assert.deepEqual(plain.map((x) => [x.type, x.note]), [['under', undefined]]);
});

test('근거 조문 번호만 같고 위반행위 글이 전혀 다른 줄 — 단정하지 않고 낮춘다 (영도구 전통시장 조례 별표: 법 제74조제2항제2호가 자료 제출 거부에서 온누리상품권 결제 거절로)', () => {
  const basis = basisLocs('법 제74조제2항제2호');
  const head = '나. 법 제26조의5제1항제1호를 위반하여 온누리상품권 결제를 거절하거나 온누리상품권 사용자를 불리하게 대우한 경우';
  const dec = [
    { text: '가. 법 제14조제1항을 위반하여 신고를 하지 않고 임시시장을 개설하거나, 거짓이나 그 밖의 부정한 방법으로 임시시장 개설신고를 한 경우 1) 1차 위반', own: '1) 1차 위반', basis: basisLocs('법 제74조제2항제1호'), cells: [{ key: 'c0', label: '', min: 1e6, max: 1e6 }] },
    ...[10, 20, 30].map((v, k) => ({ text: `${head} ${k + 1}) ${k + 1}차 위반`, own: `${k + 1}) ${k + 1}차 위반`, basis, cells: [{ key: 'c0', label: '', min: v * 1e4, max: v * 1e4 }] })),
  ];
  const ord = [{ text: '3. 법 제69조제2항을 위반하여 허위보고를 한 자', own: '3. 법 제69조제2항을 위반하여 허위보고를 한 자', basis, cells: [{ key: 'c0', label: '', min: 3e6, max: 3e6 }] }];
  const { diffs } = compareRows(ord, dec);
  assert.equal(diffs.length, 1); // 빼지 않는다 — 조례의 근거 조문 번호가 옛 것일 수 있어 확인할 값이 있다
  assert.equal(diffs[0].type, 'scope'); // 고치기 전에는 ‘시행령보다 큼’으로 단정했다
  assert.match(diffs[0].note, /근거 조문 번호는 같지만 위반행위 글이 다릅니다 — 법 개정으로 조문 번호가 바뀌었는지, 같은 위반행위인지 확인하세요/);
  // 글이 닮은 줄은 그대로 단정한다
  const same = compareRows([{ ...ord[0], text: '2. 법 제26조의5제1항제1호를 위반하여 온누리상품권 결제를 거절한 자', own: '' }], dec).diffs;
  assert.deepEqual(same.map((x) => x.type), ['over']);
});

test('본문 금액 뒤의 단서에서야 인용한 법 — 본문 금액을 그 법 시행령과 맞댄 줄은 낮춘다 (성주군 금연 조례 제17조: 5만원은 앞 문장, 「문화유산법」은 단서)', async () => {
  const law = { name: '문화유산의 보존 및 활용에 관한 법률', link: '', structure: { '103-0': { title: '과태료', texts: { '5-': '⑤ 제14조의4제5항을 위반하여 금연구역에서 흡연을 한 사람에게는 10만원 이하의 과태료를 부과한다.', '6-': '⑥ 과태료는 대통령령으로 정하는 바에 따라 국가유산청장, 시ㆍ도지사 또는 시장ㆍ군수ㆍ구청장이 부과ㆍ징수한다.' } } } };
  const decree = { name: `${law.name} 시행령`, link: '', structure: {}, annexes: [{ label: '별표 4', title: '과태료의 부과기준(제48조제1항 관련)', download: 'c4' }] };
  const annex = { label: '별표 4', header: '[별표 4] 과태료의 부과기준(제48조제1항 관련)', title: '', paras: [], tables: [[
    ['위반행위', '근거 법조문', '과태료 (단위: 만원)', '과태료 (단위: 만원)', '과태료 (단위: 만원)'],
    ['', '', '1차 위반', '2차 위반', '3차 이상 위반'],
    ['나. 법 제14조의4제5항을 위반하여 금연구역에서 흡연을 한 경우', '법 제103조 제5항', '10', '10', '10'],
  ]] };
  const ord = { mst: '2168567', name: '성주군 금연 환경조성 및 간접흡연 피해방지 조례' };
  const run = async (text) => {
    const texts = new Map([[ord.mst, { arts: new Map([['제17조', text]]), ord }]]);
    const cites = [{ ord, law, c: { name: 'x', article: { label: '제17조', title: '과태료' }, locs: [{ jo: 103, joSub: 0, hang: 5, ho: 0 }] } }];
    return (await fineDecreeItems(cites, texts, loader([], { c4: annex }), async () => decree)).items.get(ord.mst);
  };
  const proviso = '제17조(과태료)① 군수는 제4조에 따른 금연구역에서 흡연을 한 사람에게 법 제34조제3항 및 영 제33조에 따라 5만원의 과태료를 부과ㆍ징수 한다. 단, 제4조제1항제4호에 따른 문화유산보호구역에서 흡연을 한 사람에게는 「문화유산의 보존 및 활용에 관한 법률」 제103조제5항 및 같은 법 시행령 제48조제1항 및 제2항에 따라 과태료를 부과ㆍ징수한다.';
  const [x] = await run(proviso);
  assert.equal(x.rows.length, 1); // 빼지 않는다
  assert.equal(x.rows[0].type, 'scope');
  assert.equal(x.rows[0].was, 'under');
  assert.match(x.rows[0].note, /본문 금액은 앞 문장의 과태료이고 「문화유산의 보존 및 활용에 관한 법률」은 그 뒤 단서에서 따로 인용했습니다 — 본문 금액이 이 법에 따른 과태료인지 확인하세요/);
  assert.equal(x.low, true);
  // 같은 문장에서 그 법에 따라 금액을 못박았으면 그대로 단정한다
  const [y] = await run('제17조(과태료) 군수는 문화유산보호구역에서 흡연을 한 사람에게 「문화유산의 보존 및 활용에 관한 법률」 제103조제5항에 따라 5만원의 과태료를 부과ㆍ징수한다.');
  assert.equal(y.rows[0].type, 'under');
  assert.equal(y.low, undefined);
  assert.equal(citedInProviso(proviso, law.name, proviso.indexOf('5만원')), true);
  assert.equal(citedInProviso('「가나법」 제3조에 따라 5만원의 과태료를 부과한다. 다만, 감경할 수 있다.', '가나법', 12), false);
});

test('시행령의 아랫줄은 아랫줄 글만으로도 짝짓는다 — 윗줄 글이 길어 닮은 정도가 묻히던 줄을 놓치지 않는다 (진안군 폐기물 조례 별표 3 ↔ 「폐기물관리법 시행령」 별표 8)', () => {
  const dec = fineRows({ label: '별표 8', header: '[별표 8] 과태료의 부과기준(제38조의4 관련)', title: '', paras: ['(단위: 만원)'], tables: [[
    ['위반행위', '근거 법조문', '과태료 부과금액', '과태료 부과금액', '과태료 부과금액'],
    ['', '', '1차 위반', '2차 위반', '3차 이상 위반'],
    ['가. 법 제8조제1항 또는 제2항을 위반하여 생활폐기물을 버리거나 매립 또는 소각한 경우', '법 제68조 제3항제1호', '', '', ''],
    ['1) 생활폐기물을 버린 경우', '', '', '', ''],
    ['가) 담배꽁초, 휴지 등 휴대하고 있는 생활폐기물을 버린 경우', '', '5', '5', '5'],
    ['나) 비닐봉지, 천보자기 등 간이보관 기구를 이용하여 생활폐기물을 버린 경우', '', '20', '20', '20'],
    ['다) 휴식 또는 행락 중 발생한 쓰레기를 버린 경우', '', '20', '20', '20'],
    ['라) 차량, 손수레 등 운반장비를 이용하여 생활폐기물을 버린 경우', '', '50', '50', '50'],
  ]] });
  const ord = fineRows({ label: '별표 3', header: '[별표 3] 쓰레기무단투기 신고대상 행위 및 포상금 지급기준', title: '', paras: [], tables: [[
    ['신 고 대 상 행 위', '과 태 료 부과기준', '포 상 금 지급기준'],
    ['□ 폐기물의 수집장소.설비 또는 허가.승인받은 매립 시설외의 곳에 생활폐기물을 버리거나 매립한 자 (법제7조제1항또는 제2항)', '', ''],
    ['1. 별도기구없이 휴대하고 있는 폐기물(담배꽁초,휴지)을 버리는 행위', '5만원', '과태료부과 금액의 10%'],
    ['2. 간이보관기구(비닐봉지,천보자기등)를 이용하여 폐기물을 버리는 행위', '10만원', '과태료부과 금액의 20%'],
    ['3. 휴식 또는 행락 중 발생한 쓰레기를 수거하지 아니하는 경우', '10만원', '과태료부과 금액의 20%'],
    ['4. 차량, 손수레등 별도 운반장비를 이용하여 폐기물을 버리는 행위', '50만원', '과태료부과 금액의 20%'],
  ]] });
  const { diffs, compared } = compareRows(ord, dec);
  assert.equal(compared, 4);
  // 시행령은 20만원인데 조례는 10만원 — 고치기 전에는 2번 줄만 ‘짝이 분명하지 않음’으로 나오고 3번 줄은 놓쳤다. 같은 금액인 1·4번 줄은 조용하다
  assert.deepEqual(diffs.map((x) => [x.type, x.o.text.slice(0, 2), x.ds[0].own.slice(0, 2)]), [['under', '2.', '나)'], ['under', '3.', '다)']]);
});

test('구간만 적은 아랫줄끼리는 아랫줄 글로 짝짓지 않는다 — “8㎡ 이상 10㎡ 미만”과 “180일 이상 1년 미만”은 구간 말만 닮았다 (연수구 옥외광고물 조례 별표 6)', () => {
  const range = (lo, hi) => [1, 2, 3].map((n) => ({ key: `n${n}`, label: `${n}차`, min: lo * 1e4, max: hi * 1e4 }));
  const dec = [
    { text: '다. 법 제11조제1항 단서를 위반하여 변경등록을 하지 않은 경우 3) 180일 이상 1년 미만', own: '3) 180일 이상 1년 미만', basis: basisLocs('법 제20조제2항제1호'), cells: range(150, 300) },
    { text: '다. 법 제11조제1항 단서를 위반하여 변경등록을 하지 않은 경우 4) 1년 이상', own: '4) 1년 이상', basis: basisLocs('법 제20조제2항제1호'), cells: range(300, 500) },
  ];
  // 조례 별표는 근거 칸이 두 줄로 나뉘어 읽히지 않았다 — 글로만 짝을 찾는다
  const ord = [{ text: '벽보․전단을 표시한 경우 - 8㎡ 이상 10㎡ 미만', own: '- 8㎡ 이상 10㎡ 미만', basis: [], cells: [{ key: 'c0', label: '', min: 750_000, max: 750_000 }] }];
  const { diffs, compared, unmatched } = compareRows(ord, dec);
  assert.deepEqual([diffs.length, compared, unmatched], [0, 0, 1]);
});

test('근거 조문 번호가 옛 것이라 엉뚱한 줄이 걸릴 때 — 글이 조금 닮은 줄이 따로 있으면 그 줄과 ‘짝이 분명하지 않음’으로 맞댄다(놓치지 않기), 없으면 짝 없음 (제주 지적측량업 조례 별표 4)', () => {
  const dec = fineRows({ label: '별표 13', header: '[별표 13] 과태료의 부과기준(제105조 관련)', title: '', paras: [], tables: [[
    ['위반행위', '근거 법조문', '과태료 금액', '과태료 금액', '과태료 금액'],
    ['', '', '1차 위반', '2차 위반', '3차 이상 위반'],
    ['가. 정당한 사유 없이 측량을 방해한 경우', '법 제111조 제2항제1호', '40만원', '75만원', '150만원'],
    ['나. 법 제13조제4항을 위반하여 고시된 측량성과에 어긋나는 측량성과를 사용한 경우', '법 제111조 제1항', '60만원', '120만원', '230만원'],
    ['타. 정당한 사유 없이 법 제99조제1항에 따른 조사를 거부ㆍ방해 또는 기피한 경우', '법 제111조 제2항제4호', '30만원', '60만원', '120만원'],
    ['파. 정당한 사유 없이 법 제101조제7항을 위반하여 토지ㆍ건물ㆍ공유수면 등에의 출입 등을 방해하거나 거부한 경우', '법 제111조 제2항제5호', '40만원', '75만원', '150만원'],
  ]] });
  // 조례는 옛 번호(“법 제111조 제1항제17호”)를 적었다 — 지금 제1항은 측량성과 사용 줄 하나뿐이라 근거로는 그 줄만 걸린다
  const ord = fineRows({ label: '별표 4', header: '[별표 4] 과태료의 부과기준', title: '', paras: [], tables: [[
    ['위반행위', '근거 법조문', '과태료 금액', '과태료 금액', '과태료 금액'],
    ['', '', '1차', '2차', '3차 이상'],
    ['가. 정당한 사유 없이 측량을 방해한 경우', '법 제111조 제1항제1호', '25만원', '50만원', '100만원'],
    ['마. 측량업자, 지적측량수행자가 고의나 중대한 과실에 따른 조사를 거부ㆍ방해 또는 기피한 경우', '법 제111조 제1항제17호', '25만원', '50만원', '100만원'],
    ['바. 토지소유자는 정당한 사유 없이 측량 또는 토지의 이동조사 출입을 위해 토지 등에의 출입 등을 방해하거나 거부한 경우', '법 제111조 제1항제18호', '25만원', '50만원', '100만원'],
    ['라. 본인, 배우자 또는 직계 존속ㆍ비속이 소유한 토지에 대한 지적측량을 한 경우', '법 제111조 제1항제11호', '10만원', '20만원', '40만원'],
  ]] });
  const { diffs, unmatched } = compareRows(ord, dec);
  assert.deepEqual(diffs.map((x) => [x.type, x.o.text.slice(0, 2), x.ds[0].text.slice(0, 2)]), [['under', '가.', '가.'], ['unsure', '마.', '타.'], ['unsure', '바.', '파.']]);
  assert.equal(unmatched, 1); // 시행령에 없는 위반행위(라.)는 여전히 견주지 않는다
});

test('단정하는 줄을 앞에, 낮춘 줄을 뒤에 — 섞여 있으면 항목은 낮춘 것으로 치지 않는다', () => {
  const staged = (a, b, c) => [a, b, c].map((v, k) => ({ key: `n${k + 1}`, label: `${k + 1}차`, min: v * 1e4, max: v * 1e4 }));
  const dec = [
    { text: '가. 법 제10조에 따른 환경부장관의 조치명령을 이행하지 않은 경우', basis: basisLocs('법 제50조제1항제1호'), cells: staged(100, 200, 300) },
    { text: '나. 법 제12조를 위반하여 변경신고를 하지 않은 경우', basis: basisLocs('법 제50조제1항제2호'), cells: staged(50, 70, 100) },
  ].map((r) => ({ ...r, own: r.text }));
  const ord = [
    { text: '1. 법 제10조에 따른 조치명령을 이행하지 않은 경우', basis: basisLocs('법 제50조제1항제1호'), cells: staged(50, 100, 150) },
    { text: '2. 법 제12조를 위반하여 변경신고를 하지 않은 경우', basis: basisLocs('법 제50조제1항제2호'), cells: staged(30, 50, 70) },
  ].map((r) => ({ ...r, own: r.text }));
  const { diffs } = compareRows(ord, dec);
  assert.deepEqual(diffs.map((x) => x.type), ['under', 'scope']);
  assert.match(diffs[1].note, /‘환경부장관’의 처분·검사에만 적용되는 줄일 수 있습니다/);
});
