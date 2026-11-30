// 23차 독립 검토(2026. 10. 26.)에서 고친 것 — 훈령·예규(ELIS) 저장본·화면 읽기, 부칙 조 나누기, 목록 머리 규제 판단, “제N조의M호” 가지조, 용어·위원회 거름
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseList, parseBody } from '../src/law/elis.js';
import { numberAddenda } from '../src/ordinance/render.js';
import { procedureFor } from '../src/procedure/index.js';
import { branchTypo } from '../src/checkup/index.js';
import { termRefsOf, termsCollector, loadTerms } from '../src/checkup/terms.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('E1: 법제처 키가 없으면 인터넷이 돼도 ELIS를 부르지 않고 저장본으로 대전 151건 (LAW_OFFLINE 없이)', () => {
  // 새 프로세스: 법제처 키 비움, ELIS로 가는 요청은 세어서 막는다
  const code = `
    let calls = 0; globalThis.fetch = async () => { calls++; throw new Error('blocked'); };
    const { listOrgDirectives, getDirective } = await import('./src/law/elis.js');
    const { resolveHome } = await import('./src/home.js');
    const l = await listOrgDirectives(resolveHome('대전광역시'));
    const d = await getDirective(l.find((x) => x.name === '대전광역시 비상대비훈련 예규'));
    console.log(JSON.stringify({ n: l.length, calls, hidden: d.hidden }));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    cwd: ROOT, encoding: 'utf8', timeout: 120000,
    env: { ...process.env, LAW_OC: '', LAW_OFFLINE: '', LAW_CACHE_DIR: path.join(ROOT, 'out', '.cache-none-23') },
  });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout.trim().split('\n').at(-1));
  assert.equal(out.n, 151);
  assert.equal(out.calls, 0, 'ELIS로 요청하지 않음');
  // E15: 본문 대신 첫 화면을 주는 문서는 “본문을 보여 주지 않음”으로 저장본에 들어 있다
  assert.equal(out.hidden, true);
});

test('E2: 목록 화면에 “총 N건”이 없거나 줄을 못 읽으면 0건이 아니라 오류', () => {
  assert.throws(() => parseList('<html><table><tr><td>바뀐 화면</td></tr></table></html>'), /목록 화면을 읽지 못했습니다/);
  assert.throws(() => parseList('<p>총 <span>3</span> 건</p><table><tr><td>링크 모양이 바뀜</td></tr></table>'), /줄을 읽지 못했습니다/);
  assert.deepEqual(parseList('<p>총 <span>0</span> 건</p>'), { total: 0, rows: [] }); // 정말 0건은 그대로
});

test('E15: 본문 대신 첫 화면이면 “본문 비공개”, 본문 화면인데 조문이 없으면 화면 구조가 바뀐 것', () => {
  assert.deepEqual(parseBody('<title>자치법규정보시스템</title><div class="title-area"><strong id="x">대한민국</strong></div>'), { name: '', articles: [], hidden: true });
  assert.throws(() => parseBody('<title>자치법규정보시스템 > 자치법규 본문</title><div class="title-area"><strong class="tit">시험 규정</strong></div>'), /조문을 찾지 못했습니다/);
});

test('E3: 부칙 조 나누기 — “다만,” 단서는 앞 조에, ①·② 항은 한 조로', () => {
  assert.deepEqual(numberAddenda(['이 조례는 공포한 날부터 시행한다.', '다만, 제5조제2항의 개정규정은 2027년 1월 1일부터 시행한다.']),
    ['이 조례는 공포한 날부터 시행한다. 다만, 제5조제2항의 개정규정은 2027년 1월 1일부터 시행한다.']);
  assert.deepEqual(numberAddenda(['이 조례는 2027년 1월 1일부터 시행한다.', '① 이 조례 시행 당시 종전의 규정에 따라 허가를 받은 자는 이 조례에 따라 허가를 받은 것으로 본다.', '② 이 조례 시행 전에 신청한 경우에는 종전의 규정에 따른다.']), [
    '제1조(시행일) 이 조례는 2027년 1월 1일부터 시행한다.',
    '제2조(경과조치) ① 이 조례 시행 당시 종전의 규정에 따라 허가를 받은 자는 이 조례에 따라 허가를 받은 것으로 본다.',
    '② 이 조례 시행 전에 신청한 경우에는 종전의 규정에 따른다.',
  ]);
  assert.deepEqual(numberAddenda(['이 조례는 공포한 날부터 시행한다. ', '다만, 제3조는 2027년부터 시행한다.', '이 조례 시행 전에 받은 허가는 종전의 규정에 따른다.']).map((s) => s.match(/^제\d+조\([^)]*\)/)?.[0]), ['제1조(시행일)', '제2조(경과조치)']);
});

test('E4: 목록 머리 문장 — 기관 안의 “포함하여야/보고하여야/제출하여야”는 권리 제한이 아니고, 주민에게 거는 “제출하여야”·금연구역은 맞다', () => {
  const p = (lead) => procedureFor({ kind: '조례', mode: 'amend', org: '대구광역시', text: '5. 디지털 격차 해소에 관한 사항', lead, edits: [{ type: 'insert' }] }).steps.map((s) => s.id);
  assert.ok(!p('시장은 기본계획을 수립하는 경우 다음 각 호의 사항을 포함하여야 한다.').includes('delegation'));
  assert.ok(!p('센터장은 다음 각 호의 사항을 매년 시장에게 보고하여야 한다.').includes('delegation'));
  assert.ok(!p('센터장은 다음 각 호의 서류를 시장에게 제출하여야 한다.').includes('delegation'));
  assert.ok(p('보조금을 받으려는 자는 다음 각 호의 서류를 제출하여야 한다.').includes('delegation'));
  assert.ok(p('시장은 다음 각 호의 구역을 금연구역으로 지정한다.').includes('delegation'));
});

test('E5: “제44조의2호” — 제44조제2호는 없고 제44조의2가 있으면 끝의 “호”만 뺀 표기 오류, 제2호가 있으면 원래대로', () => {
  const law = { structure: { '44-0': { title: '아동복지시설', hangs: { 0: ['1'] } }, '44-2': { title: '다함께돌봄센터', hangs: { 1: [] } } } };
  const loc = { jo: 44, joSub: 0, hang: 0, ho: 2, hoSub: 0, typo: { from: '제44조의2호', to: '제44조제2호' } };
  assert.deepEqual(branchTypo(law, loc), { from: '제44조의2호', to: '제44조의2', branch: true });
  const withHo = { structure: { '44-0': { title: '', hangs: { 0: ['1', '2'] } }, '44-2': { title: '', hangs: { 1: [] } } } };
  assert.equal(branchTypo(withHo, loc), null); // 제44조제2호가 있으면 원래 joHo(“제44조제2호”)로
});

test('E7·E8: “3급 이상이”·“보상금을 받는 사람”의 장애등급은 잡고, 「노사민정협의회 조례」는 의회 자치법규가 아니다', () => {
  const art = (jo, body) => ({ label: `제${jo}조`, title: '', text: `제${jo}조 ${body}` });
  const refs = termRefsOf({ name: '대전광역시 시험 조례', articles: [
    art(1, '장애등급이 3급 이상이거나 65세 이상인 사람은 사용료를 면제한다.'),
    art(2, '장애등급 1~3급 장애인. 다만, 보상금을 받는 사람은 제외한다.'),
    art(3, '2. 장애보상 : 해당 단원의 장애등급이 확정된 날'),
  ] }, loadTerms()).filter((x) => x.cite === '장애등급');
  assert.deepEqual(refs.map((x) => x.where), ['제1조', '제2조']);
  // 「대전광역시 노사민정협의회 조례」와 다른 조례가 같은 “대전광역시 ○○위원회”를 두면 중복으로 잡힌다(의회 쪽으로 따로 빠지지 않음)
  const c = termsCollector({ prefixes: ['대전광역시'], dict: { terms: [] } });
  const o = (name, body) => ({ name, mst: name, link: '', kind: '조례', articles: [art(3, body)] });
  for (const x of [o('대전광역시 노사민정협의회 조례', '시장은 대전광역시 고용안정위원회를 둔다.'), o('대전광역시 일자리 기본 조례', '시장은 대전광역시 고용안정위원회를 둔다.')]) c.add(x, { name: x.name, mst: x.mst, link: '', department: '', kind: '조례' });
  assert.equal(c.groups().flatMap((g) => g.items).filter((i) => i.kind === 'dup').length, 2);
});

test('이름이 빈 자치법규가 섞여도 묶음(groups)이 멈추지 않는다 — 충남 금산군·태안군 전국 재검진 실패 (2026. 11. 27.)', () => {
  const c = termsCollector({ prefixes: ['금산군'], dict: { terms: [] } });
  c.add({ mst: 'a', articles: [] }, { mst: 'a', link: '', department: '', kind: '조례' });
  c.add({ name: '금산군 위원회 조례 시행규칙', mst: 'b', articles: [] }, { name: '금산군 위원회 조례 시행규칙', mst: 'b', link: '', department: '', kind: '규칙' });
  assert.doesNotThrow(() => c.groups());
});
