// 2026. 12. 25. 위임 공백ㆍ자기 조문 인용ㆍ규칙에만 있는 것 점검에서 찾아 고친 결함
import test from 'node:test';
import assert from 'node:assert/strict';
import { selfRefsOf } from '../src/checkup/selfref.js';
import { ruleOnlyCollector } from '../src/checkup/rule-only.js';
import { delegations } from '../src/checkup/index.js';
import { resolveHome } from '../src/home.js';

const art = (jo, title, text) => ({ jo, joSub: 0, label: `제${jo}조`, title, text: `제${jo}조(${title}) ${text}` });

test('“제6조 및 제1항의 규정에 의거” — 제6조에 항이 없으면 이 조의 제1항이다', () => {
  const ord = (t) => ({ name: '가상시 회관 조례', articles: [art(6, '사용료', '사용료는 시장이 정한다.'), art(7, '감면', `① 사용료를 감면할 수 있다.\n② ${t}`)] });
  assert.equal(selfRefsOf(ord('제6조 및 제1항의 규정에 의거 납부한 사용료는 반환하지 아니한다.')).length, 0);
  assert.equal(selfRefsOf(ord('제6조 및 제5항의 규정에 의거 납부한 사용료는 반환하지 아니한다.')).length, 1, '이 조에도 없는 항은 그대로 짚는다');
});

test('자기 조를 준용한 뒤 “이 경우 제1항제4호의” — 준용한 조의 호로 본다', () => {
  const ord = (n) => ({ name: '가상시 유산 조례', articles: [art(42, '행정명령', '① 시장은 다음 각 호를 명할 수 있다.\n1. 가\n2. 나\n② 끝낸다.'), art(71, '준용', `① 신고한다.\n② 행정명령은 제42조를 준용한다. 이 경우 제1항제${n}호의 “제37조”는 “제62조”로 본다.`)] });
  assert.equal(selfRefsOf(ord(2)).length, 0);
  assert.equal(selfRefsOf(ord(9)).length, 1);
});

test('본 조례가 정한 요금의 징수 시기만 적은 규칙은 ‘규칙에만’이 아니다 — 금액을 적은 규칙은 그대로', () => {
  const law = { name: '가상법', link: '', articles: [art(5, '수수료', '반입수수료는 해당 지방자치단체의 조례로 정한다.')] };
  const run = (text) => {
    const c = ruleOnlyCollector();
    c.add({ name: '가상시 폐기물 조례', articles: [art(4, '수수료', '시장은 반입수수료를 징수할 수 있다.')] }, { name: '가상시 폐기물 조례' });
    c.add({ name: '가상시 폐기물 조례 시행규칙', articles: [art(2, '반입수수료 징수', text)] }, { name: '가상시 폐기물 조례 시행규칙' });
    return c.list(new Map([['가상법', { law }]])).length;
  };
  assert.equal(run('반입수수료는 매월 말일까지 고지서로 징수한다.'), 0);
  assert.equal(run('반입수수료는 별표 1에 따라 징수한다.'), 1);
});

test('주차장ㆍ도시교통정비 위임은 도 본청 몫이 아니다 — 시ㆍ군에는 그대로 뜬다', () => {
  const law = { name: '주차장법', articles: [{ ...art(17, '노외주차장관리자의 책임 등', '① 노외주차장관리자는 조례로 정하는 바에 따라 주차장을 성실히 관리ㆍ운영하여야 한다.') }] };
  const n = (org) => delegations(law, resolveHome(org)).length;
  assert.equal(n('충청북도'), 0);
  assert.ok(n('충청북도 청주시') > 0);
});
