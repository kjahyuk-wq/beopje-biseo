// 2026. 12. 1. 다른 지역 표본 점검에서 나온 틀림 — 가짜 조례 글로 확인한다(실제 AI·네트워크 부르지 않음)
//   1. “같은 영”을 없는 「○○ 시행령」 이름으로 지어냄 (서울 SH06·SH18)
//   2. 부칙이 조별 시행일을 새 법 시행일에 맞춰 두었는데 ‘확인 필요’ (전남광주 JM03·JM04·JM06·JM08)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { citedLaws } from '../src/impact/citations.js';
import { addendaStarts, startsAligned, ALIGNED_WHY, SAME_REF_WHY } from '../src/checkup/index.js';
import { checkupItems } from '../src/report/checkup-items.js';

const ordOf = (arts) => ({ name: '가짜 조례', mst: '1', articles: arts.map(([label, title, text]) => ({ label, title, text })) });
const cite = (text, label = '제2조') => citedLaws(ordOf([[label, '정의', text]])).map((c) => ({ name: c.name, display: c.display, via: c.via, sameRef: c.sameRef ?? null }));

// ── 1. “같은 영” ────────────────────────────────────────────────────────────
test('“같은 영”은 바로 앞 대통령령 그 자체 — 「지방공무원 임용령」 뒤에 「…임용령 시행령」을 지어내지 않는다 (서울 SH06)', () => {
  const c = cite('「지방공무원 임용령」 제3조의2제2호에 따른 시간선택제임기제공무원, 같은 조 제3호에 따른 한시임기제공무원, 같은 영 제3조의5제1항에 따른 시간선택제채용공무원 및 같은 영 제38조의15제1항 본문에 따른 시간선택제전환공무원', '제24조의2');
  assert.deepEqual(c.map((x) => x.name), ['지방공무원임용령', '지방공무원임용령', '지방공무원임용령']);
  assert.ok(c.every((x) => !/시행령/.test(x.display)));
  assert.deepEqual(c[1].sameRef, { word: '같은 영', guessed: false });
});

test('“같은 영”: 앞이 「…에 관한 규정」(대통령령)이면 그 규정 (서울 SH18)', () => {
  const c = cite('가. 「지방자치단체의 행정기구와 정원기준 등에 관한 규정」 제2조제3호에 따른 서울특별시(이하 “시”라 한다)의 본청 안에 같은 영 제6조에 따라 설치된 과 및 담당관');
  assert.deepEqual(c.map((x) => x.name), ['지방자치단체의행정기구와정원기준등에관한규정', '지방자치단체의행정기구와정원기준등에관한규정']);
});

test('“같은 영”: 앞이 「…시행령」이면 그 시행령, 법률만 있으면 그 법률의 시행령으로 짐작(guessed)', () => {
  const dec = cite('「건축법」 제11조 및 「건축법 시행령」 제8조, 같은 영 제9조에 따른 허가');
  assert.deepEqual(dec.map((x) => x.name), ['건축법', '건축법시행령', '건축법시행령']);
  assert.equal(dec[2].sameRef.guessed, false);
  const law = cite('「건축법」 제11조 및 같은 영 제9조에 따른 허가');
  assert.deepEqual(law.map((x) => [x.name, x.sameRef?.guessed ?? null]), [['건축법', null], ['건축법시행령', true]]);
  // 시행령 뒤에 다른 법률이 끼면 어느 쪽 영인지 확실하지 않다
  const mixed = cite('「건축법 시행령」 제8조, 「주택법」 제15조 및 같은 영 제27조');
  assert.deepEqual(mixed.map((x) => [x.name, x.sameRef?.guessed ?? null]), [['건축법시행령', null], ['주택법', null], ['건축법시행령', true]]);
});

test('“같은 법 시행령”은 앞 법률의 시행령, “같은 규칙”은 앞 규칙 — 앞이 법률이 아니면 짐작', () => {
  const s = cite('「도로법」 제61조 및 같은 법 시행령 제55조에 따른 점용');
  assert.deepEqual(s.map((x) => [x.name, x.sameRef?.guessed ?? null]), [['도로법', null], ['도로법시행령', false]]);
  const r = cite('「도로법 시행규칙」 제3조 및 같은 규칙 제5조에 따른 서식');
  assert.deepEqual(r.map((x) => [x.name, x.via]), [['도로법시행규칙', '직접 인용'], ['도로법시행규칙', '“같은 규칙”']]);
  const odd = cite('「지방공무원 임용령」 제3조 및 같은 법 시행령 제5조');
  assert.deepEqual(odd.map((x) => [x.name, x.sameRef?.guessed ?? null]), [['지방공무원임용령', null], ['지방공무원임용령시행령', true]]);
});

// 판정 쪽: 이어 붙인 이름이 현행에 없거나 짐작이면 ‘고쳐야 함’이 아니라 ‘확인 필요’로 — 지우지 않고 까닭을 붙인다
test('보고서: “같은 영”으로 확실히 못 정한 것은 확인 필요 칸에 “앞에 나온 법령을 가리키는 말로 보입니다”', () => {
  const issue = {
    type: 'notFound', level: 'medium', title: '법령을 찾을 수 없음', law: '지방공무원 임용령 시행령', ordinance: { name: '가짜 조례', mst: '1', link: '' },
    article: { label: '제2조', title: '정의' }, articles: [{ label: '제2조', title: '정의' }], context: '…', sameRef: { word: '같은 법 시행령', guessed: true }, why: SAME_REF_WHY('같은 법 시행령'),
  };
  const [item] = checkupItems({ issues: [issue] }).filter((x) => x.src === 'issue');
  assert.equal(item.lv, '확인 필요');
  assert.match(item.prob, /앞에 나온 법령을 가리키는 말로 보입니다/);
  assert.match(item.more[0], /확실히 정하지 못해/);
});

// ── 2. 부칙 조별 시행일 ─────────────────────────────────────────────────────
const SCI = ['부칙  제1조(시행일) 이 조례는 공포한 날부터 시행한다. 다만, 제4조 및 제5조제2항은「지역주도 과학기술혁신 촉진에 관한 법률」의 시행일인 2027년 1월 1일부터 시행한다.제2조(다른 조례의 폐지) 이 조례 시행과 동시에 다음 각 호의 조례는 폐지한다.'];
const SUN = ['부 칙  이 조례는 공포한 날부터 시행한다. 다만, 제8조의 규정은 2026년 12월 17일부터 시행한다.'];
const SCI_LAW = '지역주도 과학기술혁신 촉진에 관한 법률';

test('부칙 조별 시행일 읽기 — 부칙 자체의 “제1조(시행일)”·낫표 법령의 조는 빼고', () => {
  assert.deepEqual(addendaStarts(SCI), [{ parts: [{ jo: 4, joSub: 0, hang: 0 }, { jo: 5, joSub: 0, hang: 2 }], date: '2027-01-01', laws: ['지역주도과학기술혁신촉진에관한법률'] }]);
  assert.deepEqual(addendaStarts(SUN), [{ parts: [{ jo: 8, joSub: 0, hang: 0 }], date: '2026-12-17', laws: [] }]);
  assert.deepEqual(addendaStarts(['부칙 이 조례는 2027년 1월 1일부터 시행한다.']), []); // 조례 전체 시행일은 조별이 아니다
  assert.deepEqual(addendaStarts(['부칙 제1조(시행일) 이 조례는 공포한 날부터 시행한다. 다만, 제3조부터 제5조까지는 2027. 7. 1.부터 시행한다.'])[0].parts.map((p) => p.jo), [3, 4, 5]);
  // 다른 자치법규를 고친 부칙은 보지 않는다
  assert.deepEqual(addendaStarts(['부칙 <조례 제1호, 2026.1.1.> (가짜 다른 조례) 다만, 제8조는 2027년 1월 1일부터 시행한다.']), []);
});

test('인용한 조가 부칙에서 새 법 시행일(또는 그 뒤)부터 시행이면 참고 (전남광주 JM03·JM04·JM06)', () => {
  const at = (label, title, context, addenda = SCI, law = SCI_LAW, eff = '2027-01-01') => startsAligned({ addenda, article: { label, title }, context, law, lawEffective: eff });
  assert.equal(at('제4조', '지역과학기술혁신계획의 수립 및 시행', `① 통합특별시장은 「${SCI_LAW}」 제6조에 따라 …`), 'article');
  assert.equal(at('제5조', '과학기술진흥위원회', `② 위원회는 「${SCI_LAW}」 제10조제1항 단서에 따라 …`), 'article');
  assert.equal(at('제8조', '영농형 태양광 종합지원센터 지정 확대 등', '① 통합특별시장은 「영농형 태양광 발전사업의 활성화 및 지원에 관한 법률」 제25조에 따른 …', SUN, '영농형 태양광 발전사업의 활성화 및 지원에 관한 법률', '2026-12-17'), 'article');
  // 목적 조: 부칙이 그 법 이름과 시행일을 밝혀 다른 조를 맞춤 (JM08)
  assert.equal(at('제1조', '목적', `이 조례는 「과학기술기본법」 및 「${SCI_LAW}」에 따라 …`), 'purpose');
  // 그대로 확인 필요: 단서에 없는 조(JM07 제23조), 단서와 다른 항(제5조①), 새 법보다 이른 시행일, 부칙 없음
  assert.equal(at('제23조', '전담기관', `「${SCI_LAW}」 제11조에 따른 …`), null);
  assert.equal(at('제5조', '과학기술진흥위원회', `① 「${SCI_LAW}」 제10조에 따라 …`), null);
  assert.equal(at('제8조', '센터', '…', SUN, '영농형 태양광 발전사업의 활성화 및 지원에 관한 법률', '2027-01-01'), null);
  assert.equal(at('제4조', '계획', '…', []), null);
  // 목적 조라도 부칙이 다른 법을 밝혔으면 아니다
  assert.equal(at('제1조', '목적', '…', SCI, '다른 새 법률'), null);
  assert.match(ALIGNED_WHY.article('2027-01-01'), /부칙에서 이 조의 시행일을 새 법 시행일\(2027\. 1\. 1\.\)에 맞춤/);
});

test('보고서: 부칙으로 맞춘 새 법 인용은 참고 칸, 할 일 없음과 까닭', () => {
  const issue = {
    type: 'upcomingLaw', level: 'low', title: '같은 이름의 법이 새로 제정됨', law: SCI_LAW, ordinance: { name: '가짜 조례', mst: '1', link: '' },
    article: { label: '제4조', title: '계획' }, articles: [{ label: '제4조', title: '계획' }], context: '…',
    upcoming: { number: 1, promulgated: '2026-01-01', effective: '2027-01-01' }, aligned: 'article', why: ALIGNED_WHY.article('2027-01-01'),
  };
  const [item] = checkupItems({ issues: [issue] }).filter((x) => x.src === 'issue');
  assert.equal(item.lv, '참고');
  assert.match(item.prob, /부칙에서 이 조의 시행일을 새 법 시행일에 맞춰/);
  assert.match(item.more[0], /2027\. 1\. 1\./);
});

test('바로 앞이 「…시행령」인데 “같은 법 제N조” — 시행령을 뜻했을 수 있어 짐작(guessed, 확인할 곳) (대전 중구 아동복지심의위원회 운영 조례 제5조의2)', () => {
  const sub = cite('「아동복지법 시행령」에 따른 소위원회를 둘 경우 같은 법 제13조의2에 따른다.', '제5조의2');
  assert.deepEqual(sub.map((x) => [x.name, x.sameRef?.guessed ?? null]), [['아동복지법시행령', null], ['아동복지법', true]]);
  // 앞이 법률이면 그대로 확실하다
  const law = cite('「아동복지법」 제12조 및 같은 법 제15조에 따른다.', '제6조');
  assert.deepEqual(law.map((x) => [x.name, x.sameRef?.guessed ?? null]), [['아동복지법', null], ['아동복지법', false]]);
});
