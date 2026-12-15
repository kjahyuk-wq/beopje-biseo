// 2차 검토(2026. 11. 27.) 1·6 — 대전 입법예고문 관계법령 발췌
//   여러 항 인용(“제1항 및 제3항”, “제1항부터 제3항까지”)을 모두 싣고, “같은 법 시행령” 뒤의 조문은 법 몫으로 세지 않는다. 검토자가 다시 해 본 사례(rel1 A·D·E·E2·F) 그대로
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relatedLaws, citedHangs, citedParts, pickLines } from '../src/notice/related.js';
import { lawAbbrs, citedArticles, citedChains } from '../src/enact/check.js';

const art = (n, t) => ({ label: `제${n}조`, text: `제${n}조(${t})\n① 일항 글.\n1. 일호\n② 이항 글.\n③ 삼항 글.` });
const LAWS = {
  지방자치법: { name: '지방자치법', articles: [art(13, '사무'), art(28, '조례'), art(34, '과태료')] },
  지방재정법: { name: '지방재정법', articles: [art(13, '재정'), art(17, '보조')] },
  '지방자치법 시행령': { name: '지방자치법 시행령', articles: [art(13, '령')] },
};
const lookup = async (n) => LAWS[n];
const related = async (text, names) => Object.fromEntries((await relatedLaws(names, [text], { lookup })).map((l) => [l.name, l.articles.map((a) => a.lines.map((x) => x.trim()).join(' | '))]));
// 싣지 않은 항은 “(생 략)”으로 자리를 남긴다(법제업무편람 160~161쪽, 2026. 12. 15.)
const ONE = '제13조(사무) ① 일항 글. | 1. 일호', TWO = '② 이항 글.', THREE = '③ 삼항 글.';

test('관계법령 발췌: 한 조의 여러 항을 인용하면 그 항을 모두 싣는다 — “제1항 및 제3항”, “제1항부터 제3항까지”', async () => {
  // 검토 사례 E — 예전에는 ①만 실렸다
  assert.deepEqual(await related('「지방자치법」 제13조제1항 및 제3항', ['지방자치법']), { 지방자치법: [`${ONE} | ② (생 략) | ${THREE}`] });
  // 검토 사례 E2 — 범위는 그 사이 항 모두
  assert.deepEqual(await related('「지방자치법」 제13조제1항부터 제3항까지', ['지방자치법']), { 지방자치법: [`${ONE} | ${TWO} | ${THREE}`] });
  // 가운뎃점·쉼표·와/과로 이은 것, 조를 되풀이해 적은 범위
  for (const t of ['「지방자치법」 제13조제1항ㆍ제3항', '「지방자치법」 제13조제1항, 제3항', '「지방자치법」 제13조제1항과 제3항에 따라', '「지방자치법」 제13조제1항 또는 제3항']) {
    assert.deepEqual([...citedHangs(t, '지방자치법', new Map())], [['제13조', [1, 3]]], t);
  }
  assert.deepEqual([...citedHangs('「지방자치법」 제13조제2항부터 제13조제3항까지', '지방자치법', new Map())], [['제13조', [2, 3]]]);
  assert.deepEqual([...citedHangs('「지방자치법」 제13조제1항, 제2항 및 제3항', '지방자치법', new Map())], [['제13조', [1, 2, 3]]]);
  // 약칭 뒤에서도
  const abbrs = lawAbbrs('「지방자치법」(이하 “법”이라 한다) 제28조');
  assert.deepEqual([...citedHangs('법 제13조제2항 및 제3항에 따른', '지방자치법', abbrs)], [['제13조', [2, 3]]]);
  // 항 뒤의 호는 그 항에 딸려 실린다(항을 더하지 않음)
  assert.deepEqual([...citedHangs('「지방자치법」 제13조제1항제1호 및 제3호', '지방자치법', new Map())], [['제13조', [1]]]);
});

test('관계법령 발췌: 항을 확실히 읽지 못하면 조 전체를 싣는다 — 말없이 빠뜨리지 않음', async () => {
  // 조 범위의 양 끝, 항 없이도 인용한 조는 조 전체(예전 그대로)
  assert.equal(citedHangs('「지방자치법」 제13조제2항부터 제28조제1항까지', '지방자치법', new Map()).size, 0);
  assert.equal(citedHangs('「지방자치법」 제13조제2항. 또 「지방자치법」 제13조에 따라', '지방자치법', new Map()).size, 0);
  // 거꾸로 적힌 범위는 읽지 못한 것 — 조 전체
  assert.equal(citedHangs('「지방자치법」 제13조제3항부터 제1항까지', '지방자치법', new Map()).size, 0);
  // 인용한 항 가운데 조문에 없는 것이 섞여 있으면(①은 있고 ⑦은 없음) ①만 싣지 않고 조 전체
  assert.deepEqual(await related('「지방자치법」 제13조제1항 및 제7항', ['지방자치법']), { 지방자치법: [`${ONE} | ${TWO} | ${THREE}`] });
  assert.equal(pickLines(art(13, '사무').text, [1, 7]).length, 4);
  assert.equal(pickLines(art(13, '사무').text, [25]).length, 4);
  // 항 뒤에 이어 적은 조도 싣는다 — “제13조제1항 및 제3항, 제28조”의 제28조
  const r = await related('「지방자치법」 제13조제1항 및 제3항, 제28조', ['지방자치법']);
  assert.equal(r.지방자치법.length, 2);
  assert.equal(r.지방자치법[0], `${ONE} | ② (생 략) | ${THREE}`);
  assert.match(r.지방자치법[1], /^제28조\(조례\) ① 일항 글\. .*③ 삼항 글\.$/);
  assert.deepEqual([...citedParts('「지방자치법」 제13조제1항 및 제3항, 제28조', '지방자치법', new Map()).labels], ['제13조', '제28조']);
  // 다른 법령 뒤의 항은 여전히 끌려오지 않는다(검토 사례 A·D)
  assert.deepEqual(await related('「지방자치법」 제13조제2항 및 「지방재정법」 제13조에 따라', ['지방자치법', '지방재정법']), { 지방자치법: [`제13조(사무) ① (생 략) | ${TWO} | ③ (생 략)`], 지방재정법: [`제13조(재정) ① 일항 글. | 1. 일호 | ${TWO} | ${THREE}`] });
  assert.deepEqual(await related('「지방재정법」 제17조제1항 및 같은 법 제13조제3항', ['지방재정법']), { 지방재정법: [`제13조(재정) ① ~ ② (생 략) | ${THREE}`, '제17조(보조) ① 일항 글. | 1. 일호 | ② ~ ③ (생 략)'] });
});

test('관계법령 발췌: “같은 법 시행령 제13조제1항”은 그 법의 제13조가 아니다 — 법 쪽에 ①을 더하지 않음', async () => {
  const t = '「지방자치법」 제13조제2항 및 같은 법 시행령 제13조제1항';
  // 검토 사례 F — 예전에는 법 제13조에 ①②가 실렸다
  assert.deepEqual(await related(t, ['지방자치법', '지방자치법 시행령']), { 지방자치법: [`제13조(사무) ① (생 략) | ${TWO} | ③ (생 략)`], '지방자치법 시행령': ['제13조(령) ① 일항 글. | 1. 일호 | ② ~ ③ (생 략)'] });
  assert.deepEqual(citedChains(t, '지방자치법', new Map()), ['제13조제2항']);
  assert.deepEqual(citedChains(t, '지방자치법 시행령', new Map()), ['제13조제1항']);
  // 시행령의 조 번호가 법의 인용 조로 세어지지 않는다(다른 조 번호일 때 더 드러남)
  const u = '「지방자치법」 제13조 및 같은 법 시행령 제50조, 같은 법 시행규칙 제7조';
  assert.deepEqual([...citedArticles(u, '지방자치법', new Map())], ['제13조']);
  assert.deepEqual([...citedArticles('「지방자치법」 제13조 및 같은 영 제9조', '지방자치법', new Map())], ['제13조']);
  // “같은 법 제99조”는 예전처럼 그 법 몫
  assert.deepEqual([...citedArticles('「지방자치법」 제28조제2항 및 제34조, 같은 법 제99조', '지방자치법', new Map())], ['제28조', '제34조', '제99조']);
  // 시행령을 볼 때 “같은 영”은 자기 자신 — 그대로 잇는다
  assert.deepEqual([...citedArticles('「지방자치법 시행령」 제13조 및 같은 영 제20조', '지방자치법 시행령', new Map())], ['제13조', '제20조']);
});
