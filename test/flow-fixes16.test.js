// 지운 뒤 남는 말, 지난 시행일, 도우미의 기관장 줄임말 (2026. 12. 24.)
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const { runAmend } = await import('../src/amend-cli.js');
const { checkAddenda } = await import('../src/ordinance/addenda-check.js');

const run = (edits, addenda) => runAmend({ query: '대전광역시인재개발원 시설사용료 징수조례', edits: { edits, addenda }, outDir: fs.mkdtempSync(path.join(os.tmpdir(), 'f16-')), log: () => {} });

test('호를 모두 지우면 남은 “다음 각 호”를 알린다 — 하나라도 남으면 알리지 않는다', async () => {
  const { st } = await run([{ type: 'delete', target: '제1조' }], []);
  const a = st.articles.find((x) => x.units.some((u) => u.level === 'ho') && x.units.some((u) => /다음\s*각\s*호/.test(u.text ?? '')));
  assert.ok(a, '호가 있는 조');
  const hos = a.units.filter((u) => u.level === 'ho'), top = hos.filter((u) => u.loc.hang === hos[0].loc.hang);
  const del = top.map((u) => ({ type: 'delete', target: `제${a.jo}조${u.loc.hang ? `제${u.loc.hang}항` : ''}제${u.loc.ho}호` }));
  const said = (r) => r.pkg.warnings.filter((w) => /모두 지웠는데/.test(w));
  assert.equal(said(await run(del, [])).length, 1);
  assert.equal(said(await run(del.slice(1), [])).length, 0);
});

test('이미 지난 시행일을 알린다', () => {
  const keys = (d) => checkAddenda({ kind: '조례', today: '2026-12-24', addenda: [`이 조례는 ${d}부터 시행한다.`] }).map((x) => x.key);
  assert.deepEqual(keys('2026년 1월 1일'), ['past-effective']);
  assert.deepEqual(keys('2027. 1. 1.'), []);
  assert.deepEqual(keys('공포한 날'), []);
});

test('이어서 고치기: 앞에서 새로 둔 조의 항을 고치고, 도로 지우고, 지운 호를 다시 넣는다', async () => {
  const { mergeBase } = await import('../src/amend-cli.js');
  const { st } = await run([{ type: 'delete', target: '제1조' }], []);
  const last = st.articles.filter((a) => !a.deleted).at(-1).jo, T = `제${last}조의2`;
  const base = () => ({ edits: [{ type: 'insert', target: T, title: '지원', text: '① 비용을 지원한다.\n② 비용을 줄인다.' }], addenda: [] });
  const go = (b, e) => mergeBase(st, [], b, { edits: [e] }, {});
  const a = go(base(), { type: 'replace', target: `${T}제1항`, find: '비용', replace: '비용의 일부' });
  assert.deepEqual(a.rejected.map((x) => x.message), []);
  assert.equal(a.edits[0].text, '① 비용의 일부를 지원한다.\n② 비용을 줄인다.');
  const d = go(base(), { type: 'delete', target: T });
  assert.deepEqual([d.rejected.length, d.edits.length], [0, 0]);
});

test('초안 검사에 일부개정안을 올리면 의견조회로 안내한다', async () => {
  const { draftFromBlocks } = await import('../src/enact/inspect.js');
  const p = (text) => ({ type: 'para', text });
  assert.throws(() => draftFromBlocks([p('○○시 가 조례 일부개정조례안'), p('○○시 가 조례 일부를 다음과 같이 개정한다.'), p('제3조를 다음과 같이 한다.'), p('제1조(목적) 이 조례는 …')]), /일부개정안입니다/);
});

test('의견조회: 빠진 단서 삭제, 자리를 잘못 적은 지시, 부칙의 엉뚱한 조를 알린다', async () => {
  const { readBill } = await import('../src/analyze.js');
  const cell = (s) => [[s]];
  const read = (line, o, n, addenda = []) => readBill({ amendKind: '일부', amendLines: [line], addenda, others: [], meta: {}, reason: [],
    tables: [{ type: 'table', rows: [[['현      행'], ['개  정  안']], [[o], [n]]] }] }).check.issues.filter((x) => x.level !== 'info').map((x) => `${x.title} ${x.detail ?? ''}`.trim()).join(' / ');
  const o = '제3조(지원) 시장은 비용을 지원한다. 다만, 예산이 없으면 그러하지 아니하다.';
  assert.match(read('제3조 본문 중 “비용”을 “경비”로 한다.', o, '제3조(지원) ------ 경비를 -----. <단서 삭제>'), /단서를 삭제하는데 개정문에 그 지시가 없습니다/);
  assert.equal(read('제3조 본문 중 “비용을”을 “경비를”로 하고, 같은 조 단서를 삭제한다.', o, '제3조(지원) ------ 경비를 -----. <단서 삭제>', ['제3조의 개정규정은 2027년부터 적용한다.']), '');
  assert.match(read('제3조 단서 중 “비용을”을 “경비를”로 한다.', o, '제3조(지원) ------ 경비를 -----. ------------.'), /다른 문장에 있습니다/);
  assert.match(read('제3조 본문 중 “비용을”을 “경비를”로 한다.', o, '제3조(지원) ------ 경비를 -----. ------------.', ['제5조의 개정규정은 2027년부터 적용한다.']), /제5조의 개정규정/);
});

const L1 = '생활시설 관리법', drafted = async (items, peers = []) => {
  const { buildSkeleton } = await import('../src/delegate/skeleton.js');
  const { resolveHome } = await import('../src/home.js');
  return buildSkeleton({ home: resolveHome('대전광역시'), laws: [], peers, items: items.map((x, i) => ({ id: `M${i}`, law: L1, kind: 'must', on: true, ...x })) });
};

test('위임조례 초안: 제목이 같은 빈 틀은 맡긴 조항마다 항 하나로 합치고 근거 조항을 적는다', async () => {
  const d = await drafted([{ at: '제6조제1항', title: '시설의 표지 등', parts: [] }, { at: '제6조제2항', title: '시설의 표지 등', parts: [] }, { at: '제9조', title: '시설의 점검', parts: ['주기'] }]);
  assert.deepEqual(d.articles.map((a) => a.title), ['목적', '시설의 표지', '시설의 점검']);
  assert.match(d.articles[1].text, /^① 「생활시설 관리법」 제6조제1항에 따라[\s\S]*\n② 「생활시설 관리법」 제6조제2항에 따라/);
  assert.match(d.articles[2].text, /^「생활시설 관리법」 제9조에 따른 시설의 점검에 필요한 사항은/);
  assert.equal(d.articles[1].basis.length, 2);
  assert.ok(!('blank' in d.articles[1]));
});

test('위임조례 초안: 뜻이 없는 머리말은 제목으로 쓰지 않고, 여러 낱말은 쉼표로 잇는다', async () => {
  const d = await drafted([{ at: '제13조제3항', title: '시설의 관리', heads: [{ head: '자', parts: ['자격'] }] },
    { at: '제14조', title: '포상', heads: [{ head: '포상', parts: ['기준', '방법', '절차'] }] },
    { at: '제15조', title: '부담금 등', heads: [{ head: '부담금', parts: ['기준'] }, { head: '밖', parts: ['필요한 사항'] }] },
    { at: '제16조', title: '설치 제한', heads: [{ head: '제한', parts: ['기준'] }] }]);
  assert.deepEqual(d.articles.slice(1).map((a) => a.title), ['시설의 관리', '포상의 기준, 방법 및 절차', '부담금의 기준', '제한의 기준']);
});

test('위임조례 초안: 가져온 조문이 정하지 않고 쓴 “시장”은 처음 나오는 곳에서 정한다', async () => {
  const d = await drafted([{ at: '제6조', title: '시설의 운영', parts: ['운영'] }], [{ org: '부산광역시', name: '부산광역시 시설 조례', articles: [
    { label: '제5조', title: '시설의 운영', text: '「생활시설 관리법」 제6조에 따라 전통 시장의 시설은 시장이 운영한다. 시장은 매년 점검한다.' }] }]);
  const t = d.articles.at(-1).text;
  assert.match(t, /대전광역시장\(이하 “시장”이라 한다\)이 운영한다\. 시장은 매년/);
  assert.match(t, /전통 시장의 시설/);
});
