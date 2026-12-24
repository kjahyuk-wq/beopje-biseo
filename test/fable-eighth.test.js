// 페이블 8차 점검에서 재현한 결함(2026. 12. 23.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitParts, mandates } from '../src/delegate/mandate.js';
import { decreeArticlesFor } from '../src/delegate/decree.js';
import { citedAnnexes } from '../src/enact/annex-pages.js';
import { nearLoc } from '../src/mcp/verify.js';
import { resolveHome } from '../src/home.js';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { validateEdits } from '../src/ordinance/edits.js';

const parts = (s) => splitParts(`${s} 조례로 정한다.`).parts;

test('맡긴 사항: “종전과 달리”는 맡긴 것이고 “종전의 예에 따르되”는 아니다', () => {
  assert.deepEqual(parts('수당의 지급기준은 종전과 달리'), ['지급기준']);
  assert.deepEqual(parts('수당의 지급기준 및 지급방법은 종전의 규정에도 불구하고'), ['지급기준', '지급방법']);
  assert.deepEqual(parts('그 명칭과 구역은 종전의 예에 따르되, 변경에 필요한 사항은'), ['변경']);
});

test('맡긴 사항: 이은 말 앞쪽을 버리지 않는다', () => {
  assert.deepEqual(parts('토지 소유자 동의 방법 및 회의 소집 절차에 필요한 사항은'), ['토지 소유자 동의 방법', '회의 소집 절차']);
  assert.deepEqual(parts('재심의 절차 및 이의신청의 방법에 필요한 사항은'), ['절차', '방법']);
  assert.deepEqual(parts('수수료 감면 및 부과 절차에 필요한 사항은'), ['수수료 감면', '부과 절차']);
  assert.deepEqual(parts('위원회의 구성과 운영에 필요한 사항은'), ['구성', '운영']);
  assert.deepEqual(parts('건축주 및 관계자의 의무에 필요한 사항은'), ['의무']);
});

test('각 호가 심의사항ㆍ신청서 기재사항이면 담을 것이 아니다', () => {
  const p = (t) => mandates([{ name: '생활시설 관리법', articles: [{ jo: 4, joSub: 0, label: '제4조', title: '시설', text: `제4조(시설) ${t}` }] }], resolveHome('대전광역시')).items.map((x) => x.parts);
  assert.deepEqual(p('① 다음 각 호의 사항을 심의하기 위하여 조례로 정하는 바에 따라 시ㆍ도에 위원회를 둔다.\n1. 기본계획의 수립\n2. 예산의 편성'), [[]]);
  assert.deepEqual(p('① 시ㆍ도지사는 다음 각 호의 사항을 포함하여 지원에 필요한 사항을 조례로 정하여야 한다.\n1. 지원 대상\n2. 지원 절차'), [['대상', '절차']]);
});

test('“같은 법” 바로 앞이 “법 제10조”면 우리 법이다', () => {
  const m = (text) => decreeArticlesFor({ name: '고향사랑 기부금에 관한 법률 시행령', articles: [{ label: '제7조', title: '', text }] }, '제11조제5항').map((x) => x.match);
  assert.deepEqual(m('「지방재정법」 제3조에 따른다. 이 경우 법 제10조 및 같은 법 제11조제5항에 따른 기금을 포함한다.'), ['exact']);
});

test('가지번호 별표의 범위, “(적용 제외)”라는 조 제목', () => {
  assert.deepEqual([...citedAnnexes(['제9조(기준) 별표 1의2부터 별표 1의4까지와 같다.']).annex.keys()].sort(), ['별표 1의2', '별표 1의3', '별표 1의4']);
  assert.deepEqual(nearLoc('「건축법」 제3조(적용 제외)에 따른다.', { jo: 3 }, '건축법').map((x) => x.title), ['적용 제외']);
});

test('현행에 같은 조 번호가 둘일 때 앞의 조를 고치라면 까닭을 바로 말한다', () => {
  const st = structureOrdinance({ name: '시험 조례', articles: [{ jo: 3, joSub: 0, title: '지원', text: '제3조(지원) 시장은 지원할 수 있다.' }, { jo: 3, joSub: 0, title: '위원회', text: '제3조(위원회) 시장은 위원회를 둔다.' }] });
  const v = validateEdits(st, [{ type: 'replace', target: '제3조', find: '지원할 수 있다', replace: '지원하여야 한다' }]);
  assert.equal(v.ok.length, 0);
  assert.match(v.errors[0].message, /제3조가 둘 있어/);
});
