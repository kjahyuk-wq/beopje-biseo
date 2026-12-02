// 위임 공백 — 임의 제도(A)와 대상이 있을 때만 필요한 위임(B) (2026. 12. 2. 사용자 판단)
//   A. 같은 조가 그 제도 자체를 “설치할 수 있다”로 정하고 뒤 항이 그 제도의 운용을 조례에 맡기면 참고(optional). 그 제도를 둔 흔적이 있으면 확인 필요
//   B. “그 밖의 도로에 관하여는 해당 도로관리청이 속해 있는 지방자치단체의 조례로” — 등급은 그대로, 어떤 대상을 맡을 때 필요한지 안내
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { delegations, onlyForTargets, onlyForText, mayInstText, mayInstTrace, mayInstTraceText } from '../src/checkup/index.js';
import { resolveHome } from '../src/home.js';
import { checkupItems } from '../src/report/checkup-items.js';

const at = (law, org) => Object.fromEntries(delegations(law, resolveHome(org)).map((x) => [x.label, x]));

// 가짜 법령 — 옥외광고물법 제6조의2 꼴(“설치할 수 있다” → ④ 기금 운용은 조례로)
const FUND = { name: '가짜광고법', articles: [
  { jo: 6, joSub: 2, label: '제6조의2', title: '광고발전기금의 설치', text: '① 시ㆍ도지사 및 시장등은 광고물등의 정비를 위하여 광고발전기금(이하 "기금"이라 한다)을 설치할 수 있다.\n② 기금은 다음 각 호의 재원으로 마련한다.\n1. 수수료\n④ 기금의 운용 및 관리에 필요한 사항은 시ㆍ도 또는 시ㆍ군ㆍ자치구 조례로 정한다.' },
  // 같은 꼴인데 앞 항이 “설치ㆍ운영한다”(의무) — 그대로 의무
  { jo: 7, joSub: 0, label: '제7조', title: '정비기금의 설치', text: '① 시ㆍ도지사는 광고물 정비를 위하여 정비기금(이하 "기금"이라 한다)을 설치ㆍ운영한다.\n② 기금의 운용 및 관리에 필요한 사항은 시ㆍ도 조례로 정한다.' },
] };

test('A. 임의 제도: 앞 항이 “설치할 수 있다”면 참고 — 제도 이름을 붙인다. “설치ㆍ운영한다”는 의무 그대로', () => {
  const d = at(FUND, '대전광역시');
  assert.equal(d['제6조의2'].optional, true);
  assert.equal(d['제6조의2'].mayInst, '광고발전기금');
  assert.equal(d['제7조'].optional, false);
  assert.equal(d['제7조'].mayInst, undefined);
  assert.equal(mayInstText('광고발전기금'), '임의 제도입니다 — 광고발전기금을 두지 않았으면 조례가 없어도 됩니다.');
  assert.equal(mayInstText('지원센터'), '임의 제도입니다 — 지원센터를 두지 않았으면 조례가 없어도 됩니다.');
});

test('A. 녹색건축물법 제28조 꼴: 시·도는 “설치하여야” — 의무, 자치구는 “설치할 수 있다” — 참고', () => {
  const law = { name: '가짜건축법', articles: [{ jo: 28, joSub: 0, label: '제28조', title: '그린리모델링기금의 조성 등', text: '① 시ㆍ도지사는 그린리모델링기금(이하 "기금"이라 한다)을 설치하여야 하고, 시장ㆍ군수ㆍ구청장은 조례로 정하는 바에 따라 기금을 설치할 수 있다.\n③ 기금의 운용 및 관리에 필요한 사항은 해당 지방자치단체의 조례로 정한다.' }] };
  assert.equal(at(law, '대전광역시')['제28조'].optional, false);
  const gu = at(law, '대전광역시 유성구')['제28조'];
  assert.equal(gu.optional, true);
  assert.equal(gu.mayInst, '그린리모델링기금');
});

test('A. 놓침 막기: 제도 이름이 다른 자치법규 본문에 나오면 확인 필요로 남긴다', () => {
  assert.equal(mayInstTrace('광고발전기금', ['대전광역시광고물조례제10조광고발전기금의용도']), true);
  assert.equal(mayInstTrace('광고 발전기금', ['…광고발전기금…']), true); // 띄어쓰기 달라도
  assert.equal(mayInstTrace('광고발전기금', ['대전광역시광고물조례제10조수수료']), false);
  assert.equal(mayInstTraceText('광고발전기금'), '광고발전기금이 다른 자치법규에 나옵니다 — 근거 조례를 확인하세요');
  // 보고서: 흔적이 있으면(ask) 확인 필요 칸(2), 없으면 참고 칸(3)에 임의 제도 안내
  const base = { type: 'gap', law: '가짜광고법', label: '제6조의2', title: '광고발전기금의 설치', sentence: '④ 기금의 운용 및 관리에 필요한 사항은 조례로 정한다.', terms: ['광고발전기금'], mayInst: '광고발전기금' };
  const [opt] = checkupItems({ gaps: [{ ...base, optional: true }] }).filter((x) => x.src === 'gap');
  assert.equal(opt.bucket, 3);
  assert.equal(opt.prob, '임의 제도입니다 — 광고발전기금을 두지 않았으면 조례가 없어도 됩니다.');
  assert.equal(opt.todo, '두었다면 근거 조례가 있는지 확인하세요.');
  const [ask] = checkupItems({ gaps: [{ ...base, optional: false, ask: mayInstTraceText('광고발전기금') }] }).filter((x) => x.src === 'gap');
  assert.equal(ask.bucket, 2);
  assert.match(ask.todo, /광고발전기금이 다른 자치법규에 나옵니다/);
});

// 가짜 법령 — 도로법 제52조 꼴
const ROAD = { name: '가짜도로법', articles: [
  { jo: 52, joSub: 0, label: '제52조', title: '도로와 다른 시설의 연결', text: '① 도로관리청이 아닌 자는 고속국도, 자동차전용도로, 그 밖에 대통령령으로 정하는 도로에 다른 시설을 연결시키려는 경우에는 미리 도로관리청의 허가를 받아야 한다.\n③ 제1항에 따른 허가(이하 "연결허가"라 한다)의 기준ㆍ절차 등 필요한 사항은 고속국도 및 일반국도(제23조제2항에 따라 시ㆍ도지사가 도로관리청이 되는 일반국도는 제외한다)에 관하여는 국토교통부령으로 정하고, 그 밖의 도로에 관하여는 해당 도로관리청이 속해 있는 지방자치단체의 조례로 정한다.' },
] };

test('B. 대상이 있을 때만: 등급은 그대로, 대상 이름을 문장에서 뽑아 안내', () => {
  const d = at(ROAD, '서울특별시')['제52조'];
  assert.equal(d.optional, false);
  assert.deepEqual(d.onlyFor, ['자동차전용도로', '대통령령으로 정하는 도로']);
  assert.equal(onlyForText(d.onlyFor), '해당 대상(예: 자동차전용도로, 대통령령으로 정하는 도로)을 관리하는 경우에만 필요합니다 — 관리하지 않으면 해당 없음.');
  // 대상 목록이 조에 없으면 손대지 않는다
  assert.equal(onlyForTargets('① 도로관리청은 도로를 관리한다.', ROAD.articles[0].text.split('\n')[1]), null);
  assert.equal(onlyForTargets(ROAD.articles[0].text, '② 수수료는 조례로 정한다.'), null);
  // 보고서: 칸은 의무(1) 그대로, 할 일에 대상 안내
  const [it] = checkupItems({ gaps: [{ type: 'gap', law: '가짜도로법', label: '제52조', title: d.title, sentence: d.sentence, terms: d.terms, optional: false, onlyFor: d.onlyFor }] }).filter((x) => x.src === 'gap');
  assert.equal(it.bucket, 1);
  assert.match(it.todo, /^해당 대상\(예: 자동차전용도로, 대통령령으로 정하는 도로\)을 관리하는 경우에만 필요합니다 — 관리하지 않으면 해당 없음\./);
});

test('A. 제도 이름에 조사 “의”가 붙어 잡히면 떼어 보여 준다', () => {
  const law = { name: '가짜자치법', articles: [{ jo: 17, joSub: 2, label: '제17조의2', title: '주민자치회', text: '① 시장ㆍ군수ㆍ구청장 및 시ㆍ도지사는 읍ㆍ면ㆍ동에 주민자치회(이하 "자치회"라 한다)를 둘 수 있다.\n② 주민자치회의 구성ㆍ운영에 필요한 사항은 조례로 정한다.' }] };
  const d = at(law, '대전광역시')['제17조의2'];
  assert.equal(d.optional, true);
  assert.equal(d.mayInst, '주민자치회');
});
