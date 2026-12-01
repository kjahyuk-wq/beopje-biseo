// MCP 영향 지도(ordinance_impact)·시점별 적용 법령(applicable_version) — 실제 AI·인터넷 없이 저장본과 가짜 연혁으로 본다
// LAW_OFFLINE은 api.js를 불러오기 전에 정해야 한다 (node --test는 파일마다 따로 돈다)
process.env.LAW_OFFLINE = '1';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { handle } = await import('../src/mcp/server.js');
const { ordinanceImpact, parseArticle, impactOf } = await import('../src/mcp/impact.js');
const { applicableVersion, parseDay, pickVersion, transitLines, splitOrdAddenda, addendumHead } = await import('../src/mcp/version.js');
const { resolveHome } = await import('../src/home.js');

let seq = 0;
const call = async (name, args) => {
  const res = await handle({ jsonrpc: '2.0', id: ++seq, method: 'tools/call', params: { name, arguments: args } });
  assert.ok(res.result, `도구 응답이 있어야 함: ${JSON.stringify(res.error)}`);
  const text = res.result.content[0].text;
  return { text, isError: !!res.result.isError, data: res.result.isError ? null : JSON.parse(text) };
};
// 응답에 섞이면 안 되는 것 — 담당 부서·작업 기록·설정 값
const noInternal = (text) => {
  assert.ok(!/담당\s*부서|담당부서|department|jobId|작업\s*번호|author\.json|LAW_OC=|OC=[^*]/.test(text), '내부 기록이 응답에 없어야 함');
};

test('도구 목록: 두 도구가 읽기 전용으로, 한국어 설명과 필수 입력을 갖고 나간다', async () => {
  const list = (await handle({ jsonrpc: '2.0', id: ++seq, method: 'tools/list' })).result.tools;
  for (const name of ['ordinance_impact', 'applicable_version']) {
    const t = list.find((x) => x.name === name);
    assert.ok(t, name);
    assert.deepEqual(t.annotations, { readOnlyHint: true });
    assert.match(t.description, /쓴다\./, '언제 쓰는지 한 줄');
    assert.equal(t.run, undefined);
  }
  assert.deepEqual(list.find((x) => x.name === 'ordinance_impact').inputSchema.required, ['law', 'jurisdiction']);
  assert.deepEqual(list.find((x) => x.name === 'applicable_version').inputSchema.required, ['target', 'date']);
});

test('ordinance_impact: 대전광역시 저장본 — 주차장법 제14조를 인용한 조례·위임 조례·이미 정한 위임', async () => {
  const { data, text, isError } = await call('ordinance_impact', { law: '주차장법', article: '제14조', jurisdiction: '대전' });
  assert.equal(isError, false, text);
  assert.equal(data.지자체, '대전광역시');
  assert.equal(data.법령, '주차장법');
  assert.equal(data.조문, '제14조');
  assert.match(data.찾은_방법, /전체를 읽어/);
  const fund = data.자치법규.find((o) => o.자치법규 === '대전광역시 교통사업특별회계 설치 조례');
  assert.ok(fund, '교통사업특별회계 조례가 영향 목록에 있어야 함');
  const c = fund.인용.find((x) => x.인용한_곳.includes('제14조제1항'));
  assert.ok(c, '인용 위치(제14조제1항)');
  assert.match(c.문장, /주차장법/);
  assert.match(fund.원문주소, /^https:\/\/www\.law\.go\.kr\/LSW\/ordinInfoP\.do\?ordinSeq=\d+$/);
  const park = data.자치법규.find((o) => o.자치법규 === '대전광역시 주차장 조례');
  assert.ok(park?.위임_조례, '목적 조에 주차장법이 있는 조례는 위임 조례로 표시');
  assert.ok(data.위임_조례_수 >= 1);
  assert.ok(data.이미_정한_위임.includes('제14조'), '검진 결과의 이미 정한 위임');
  assert.ok(Array.isArray(data.위임_공백));
  assert.match(data.안내, /저장본/);
  noInternal(text);
});

test('ordinance_impact: 약칭 풀기·시행령 인용·“더 있음” 자르기·다른 지자체(키 없음)', async () => {
  const { data, text } = await call('ordinance_impact', { law: '공원녹지법', jurisdiction: '대전광역시', max_items: 2, include_other_regions: 2 });
  assert.equal(data.법령, '도시공원 및 녹지 등에 관한 법률');
  assert.match(data.알림, /약칭/);
  assert.equal(data.자치법규.length, 2);
  assert.match(data.더_있음, /건 더 있습니다/);
  const all = data.자치법규.flatMap((o) => o.인용);
  assert.ok(all.some((x) => x.갈래 === '시행령 인용' && x.인용한_곳.startsWith('「도시공원 및 녹지 등에 관한 법률 시행령」')), '시행령 인용은 시행령 이름을 붙여');
  assert.equal(data.다른_지자체, null);
  assert.match(data.다른_지자체_알림, /법제처 키/);
  noInternal(text);
  // 조를 고르면 시행령 인용은 빼고, 그 조 전체 인용(항 없음)은 넣는다
  const one = (await call('ordinance_impact', { law: '도시공원 및 녹지 등에 관한 법률', article: '제41조제2항', jurisdiction: '대전광역시' })).data;
  assert.ok(one.자치법규.flatMap((o) => o.인용).every((x) => !x.갈래 && /제41조/.test(x.인용한_곳)));
});

test('ordinance_impact: 잘못 적은 조문·빈 법령 이름은 알림', async () => {
  assert.throws(() => parseArticle('십사조'), /조문을 읽지 못했습니다/);
  assert.deepEqual(parseArticle('14조 2항'), { jo: 14, joSub: 0, hang: 2, ho: 0, label: '제14조제2항' });
  assert.equal(parseArticle(''), null);
  const r = await call('ordinance_impact', { law: '', jurisdiction: '대전광역시' });
  assert.equal(r.isError, true);
  assert.match(r.text, /법령 이름/);
});

// 가짜 자치법규 — 담당 부서가 들어 있어도 응답에 나가지 않아야 한다
const fakeOrd = (mst, name, articles, extra = {}) => ({ mst, name, kind: '조례', org: '대전광역시', effective: '2025-01-01', department: '주차관리과', articles, annexes: [], addenda: [], link: `https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=${mst}`, ...extra });
const art = (label, title, text) => ({ label, title, text });

test('ordinance_impact(가짜 자료): 항 고르기·“같은 법”·옛 이름·위임 공백, 부서 이름은 빠진다', async () => {
  const ords = {
    1: fakeOrd('1', '대전광역시 가 조례', [art('제1조', '목적', '이 조례는 「주차장법」에서 위임한 사항을 규정함을 목적으로 한다.'), art('제3조', '요금', '「주차장법」 제14조제2항에 따른 요금은 별표와 같다.')]),
    2: fakeOrd('2', '대전광역시 나 조례', [art('제2조', '정의', '「도로교통법」 제2조에 따른 도로와 같은 법 제3조… 「주차장법」 제14조에 따른 노외주차장')]),
    3: fakeOrd('3', '대전광역시 다 조례', [art('제4조', '감면', '「주차장법」 제14조제3항에 따라 강제징수한다.')]),
    4: fakeOrd('4', '대전광역시 라 조례', [art('제5조', '옛 이름', '「옛주차법」 제14조제2항에 따른 요율')]),
  };
  const api = {
    hasKey: () => false,
    findLaw: async () => ({ law: { name: '주차장법', previousName: '옛주차법' } }),
    listOrgOrdinances: async () => Object.values(ords).map((o) => ({ mst: o.mst, name: o.name })),
    getOrdinance: async (mst) => ords[mst],
    searchOrdinanceCandidates: async () => { throw new Error('부르지 않아야 함'); },
    batchResult: () => ({ dataTo: '2026-11-29', covered: ['주차장법|제9조'], gaps: [{ law: '주차장법', label: '제14조', title: '노외주차장', sentence: '조례로 정한다.', link: 'https://www.law.go.kr/x', citingDepts: ['교통건설국 주차관리과'] }, { law: '건축법', label: '제1조', sentence: 'x' }] }),
  };
  const home = resolveHome('대전광역시 동구'); // 시험마다 다른 색인 열쇠를 쓰게
  const r = await ordinanceImpact({ law: '주차장법', article: '제14조제2항', jurisdiction: home.org }, api);
  const names = r.자치법규.map((o) => o.자치법규);
  assert.deepEqual(names, ['대전광역시 가 조례', '대전광역시 나 조례', '대전광역시 라 조례'], '제14조제3항만 인용한 다 조례는 빠지고, 조 전체 인용(나)·옛 이름(라)은 들어간다');
  assert.ok(r.자치법규[0].위임_조례);
  assert.match(r.자치법규[2].인용[0].알림, /옛 이름/);
  assert.deepEqual(r.위임_공백.map((g) => g.조문), ['제14조']);
  assert.deepEqual(r.이미_정한_위임, [], '제9조 위임은 제14조와 무관');
  const text = JSON.stringify(r);
  assert.ok(!text.includes('주차관리과'), '담당 부서는 내보내지 않는다');
  noInternal(text);
  // 법 전체 — 다 조례도 들어오고 이미 정한 위임 제9조
  const whole = await ordinanceImpact({ law: '주차장법', jurisdiction: home.org }, api);
  assert.equal(whole.영향받는_자치법규_수, 4);
  assert.deepEqual(whole.이미_정한_위임, ['제9조']);
  // impactOf: 같은 문장은 한 번만
  assert.equal(impactOf(new Map(), ['주차장법'], null).length, 0);
});

// ── 시점별 적용 법령 ──

test('parseDay: 여러 날짜 표기와 달까지만 적은 것', () => {
  assert.deepEqual(parseDay('2024-03-15'), { day: '2024-03-15', monthOnly: false });
  assert.deepEqual(parseDay('2024. 3. 15.'), { day: '2024-03-15', monthOnly: false });
  assert.deepEqual(parseDay('2024년 3월 15일'), { day: '2024-03-15', monthOnly: false });
  assert.deepEqual(parseDay('20240315'), { day: '2024-03-15', monthOnly: false });
  assert.deepEqual(parseDay('2024년 3월'), { day: '2024-03-01', monthOnly: true });
  assert.throws(() => parseDay('2024-02-30'), /없는 날짜/);
  assert.throws(() => parseDay('지난봄'), /읽지 못했습니다/);
});

test('기준일 판 고르기: 시행일 당일은 그 판, 전날은 앞 판, 같은 날 두 판이면 나중 공포', () => {
  const vs = [
    { mst: 'a', effective: '2023-01-01', promulgated: '2022-12-01' },
    { mst: 'b', effective: '2024-03-15', promulgated: '2024-03-01' },
    { mst: 'c', effective: '2024-03-15', promulgated: '2024-03-10' },
    { mst: 'd', effective: '2025-07-01', promulgated: '2025-06-01' },
  ];
  assert.equal(pickVersion(vs, '2024-03-14').chosen.mst, 'a');
  assert.equal(pickVersion(vs, '2024-03-14').next.effective, '2024-03-15');
  assert.equal(pickVersion(vs, '2024-03-15').chosen.mst, 'c', '시행일 당일부터 시행, 같은 날이면 나중 공포');
  assert.equal(pickVersion(vs, '2025-06-30').chosen.mst, 'c');
  assert.equal(pickVersion(vs, '2025-07-01').chosen.mst, 'd');
  assert.equal(pickVersion(vs, '2025-07-01').next, null);
  assert.equal(pickVersion(vs, '2022-12-31').chosen, null);
});

// 가짜 법령 연혁 — 현행(2025. 7. 1.) + 지난 판 둘
const lawBody = (mst, effective, promulgated, text, extra = {}) => ({
  name: '가상주차법', mst, effective, promulgated, kind: '일부개정', ministry: '국토교통부', lawId: '9', link: 'https://www.law.go.kr/법령/가상주차법',
  articles: [art('제14조', '요금', text), art('제20조', '과태료', `제20조(과태료) 과태료는 ${extra.fine ?? '10만원'} 이하로 한다.`)],
  articleStarts: extra.starts ?? {}, annexes: [{ label: '별표 1', title: '과태료의 부과기준', download: '' }],
  addenda: extra.addenda ?? [], ...extra.more,
});
const lawApi = (over = {}) => {
  const cur = lawBody('300', '2025-07-01', '2025-01-01', '제14조 현행 글', {
    addenda: [{ promulgated: '2025-01-01', lines: ['부칙 <제300호,2025.1.1>', '제1조(시행일) 이 법은 2025년 7월 1일부터 시행한다.', '제2조(과태료에 관한 경과조치) 이 법 시행 전의 위반행위에 대한 과태료의 적용은 종전의 규정에 따른다.', '제3조(다른 법률의 개정) 가법 일부를 다음과 같이 개정한다.', '종전의 규정 어쩌고(다른 법률 개정 속 글 — 보이면 안 됨)'] }],
  });
  const bodies = {
    200: lawBody('200', '2024-03-15', '2024-03-01', '제14조 2024년 판 글', { fine: '5만원', starts: { 제20조: '2024-09-01' }, addenda: [{ promulgated: '2024-03-01', lines: ['부칙 <제200호,2024.3.1>', '제1조(시행일) 이 법은 2024년 3월 15일부터 시행한다. 다만, 제20조의 개정규정은 2024년 9월 1일부터 시행한다.', '제2조(적용례) 제14조의 개정규정은 이 법 시행 이후 신청하는 경우부터 적용한다.'] }] }),
    100: lawBody('100', '2023-01-01', '2022-12-01', '제14조 2023년 판 글', { fine: '3만원' }),
  };
  return {
    today: () => '2026-12-02',
    findLaw: async () => ({ law: cur }),
    pastVersions: async () => [
      { mst: '200', name: '가상주차법', lawId: '9', effective: '2024-03-15', promulgated: '2024-03-01', kind: '일부개정' },
      { mst: '100', name: '가상주차법', lawId: '9', effective: '2023-01-01', promulgated: '2022-12-01', kind: '제정' },
    ],
    upcomingVersions: async () => [],
    loadVersion: async (v) => bodies[v.mst],
    ...over,
  };
};

test('applicable_version(가짜 법령 연혁): 경계일 판·유효기간·조별 시행일·앞 판 글·다음 판 경과규정', async () => {
  // 시행일 전날 → 2023년 판, 다음 개정 시행일 2024. 3. 15.
  const a = await applicableVersion({ target: '가상주차법', date: '2024-03-14', articles: ['제14조'] }, lawApi());
  assert.equal(a.적용_판.시행일, '2023. 1. 1.');
  assert.equal(a.적용_판.유효기간, '2023. 1. 1. ~ 2024. 3. 14.');
  assert.equal(a.적용_판.다음_개정_시행일, '2024. 3. 15.');
  assert.equal(a.조문[0].글, '제14조 2023년 판 글');
  assert.equal(a.연혁_판수, 3);
  // 시행일 당일 → 2024년 판. 과태료 조는 9. 1.부터라 아직 시행 전 → 앞 판 글
  const b = await applicableVersion({ target: '가상주차법', date: '2024-03-15', articles: ['제14조', '과태료'] }, lawApi());
  assert.equal(b.적용_판.시행일, '2024. 3. 15.');
  assert.equal(b.적용_판.공포일, '2024. 3. 1.');
  assert.equal(b.조문[0].글, '제14조 2024년 판 글');
  const fine = b.조문.find((x) => x.조 === '제20조');
  assert.equal(fine.조별_시행일, '2024. 9. 1.');
  assert.match(fine.알림, /아직 시행 전/);
  assert.match(fine.앞_판_글, /3만원/);
  assert.equal(b.별표[0].제목, '과태료의 부과기준', '낱말로 고르면 별표도');
  // 이 판의 부칙 적용례, 다음 판 부칙의 경과규정(다른 법률 개정 조부터는 뺀다)
  assert.deepEqual(b.부칙_경과규정.이_판의_부칙.경과규정, ['제2조(적용례) 제14조의 개정규정은 이 법 시행 이후 신청하는 경우부터 적용한다.']);
  assert.deepEqual(b.부칙_경과규정.다음_판의_부칙.경과규정, ['제2조(과태료에 관한 경과조치) 이 법 시행 전의 위반행위에 대한 과태료의 적용은 종전의 규정에 따른다.']);
  // 현행 판 — 다음 개정 없음
  const c = await applicableVersion({ target: '가상주차법', date: '2026-01-01', articles: ['제14조'] }, lawApi());
  assert.equal(c.적용_판.유효기간, '2025. 7. 1. ~ 현행');
  assert.match(c.적용_판.다음_개정_시행일, /없음/);
  const text = JSON.stringify([a, b, c]);
  assert.ok(!text.includes('국토교통부'), '소관 부처는 내보내지 않는다');
  noInternal(text);
});

test('applicable_version: 없는 판 안내 — 키 없음(저장본에 없음)·첫 판보다 이른 날·판 본문 없음', async () => {
  const keyless = lawApi({ pastVersions: async () => { throw new Error('법제처 인증키가 없어 저장본으로 동작 중인데, 이 조회는 저장본에 없습니다.'); } });
  const a = await applicableVersion({ target: '가상주차법', date: '2024-03-15' }, keyless);
  assert.match(a.결과, /저장본에 없음 — 법제처 키\(LAW_OC\)가 필요/);
  assert.equal(a.현행_시행일, '2025. 7. 1.');
  const now = await applicableVersion({ target: '가상주차법', date: '2025-08-01', articles: ['제14조'] }, keyless);
  assert.equal(now.적용_판.유효기간, '2025. 7. 1. ~ 현행(저장본 기준)', '키 없어도 현행 판 기간이면 답한다');
  const early = await applicableVersion({ target: '가상주차법', date: '2020-01-01' }, lawApi());
  assert.match(early.결과, /아직 시행되지 않았습니다/);
  const nobody = await applicableVersion({ target: '가상주차법', date: '2023-06-01' }, lawApi({ loadVersion: async () => { throw new Error('저장본에 없음'); } }));
  assert.match(nobody.결과, /조문 글이 저장본에 없음/);
  assert.equal(nobody.적용_판.시행일, '2023. 1. 1.');
  // 진짜 저장본(대전) — 현행보다 이른 날은 저장본에 없음
  const real = await call('applicable_version', { target: '대전광역시 주차장 조례', date: '2024-03-15', articles: ['제12조'] });
  assert.equal(real.isError, false, real.text);
  assert.match(real.data.결과, /저장본에 없음 — 법제처 키/);
  assert.equal(real.data.지자체, '대전광역시', '이름 머리에서 지자체를 읽는다');
});

test('applicable_version(가짜 조례 연혁): 부칙 머리 없는 부칙 나누기·조별 시행일·다음 판 경과규정', async () => {
  const add2024 = '부칙  이 조례는 공포한 날부터 시행한다.부칙  제1조(시행일) 이 조례는 2024년 1월 1일부터 시행한다. 다만, 제12조의 개정규정은 2024년 7월 1일부터 시행한다.제2조(적용례) 제5조의 개정규정은 이 조례 시행 이후 신청하는 경우부터 적용한다.';
  const add2025 = add2024 + '부칙 <조례 제6000호, 2025. 3. 1.> 제1조(시행일) 이 조례는 공포한 날부터 시행한다.제2조(과태료에 관한 경과조치) 이 조례 시행 전에 한 위반행위에 대하여 과태료를 적용할 때에는 종전의 규정에 따른다.제3조(다른 조례의 개정) 대전광역시 마 조례 일부를 다음과 같이 개정한다. 종전의 규정(보이면 안 됨)';
  const bodies = {
    10: fakeOrd('10', '대전광역시 바 조례', [art('제12조', '과태료', '제12조(과태료) 10만원')], { effective: '2023-01-01', promulgated: '2022-12-20', promulgationNo: '5000', addenda: ['부칙  이 조례는 공포한 날부터 시행한다.'] }),
    20: fakeOrd('20', '대전광역시 바 조례', [art('제12조', '과태료', '제12조(과태료) 20만원')], { effective: '2024-01-01', promulgated: '2023-12-29', promulgationNo: '5500', addenda: [add2024] }),
    30: fakeOrd('30', '대전광역시 바 조례', [art('제12조', '과태료', '제12조(과태료) 30만원')], { effective: '2025-03-01', addenda: [add2025] }),
  };
  const api = {
    today: () => '2026-12-02',
    searchOwnOrdinances: async () => [{ mst: '30', name: '대전광역시 바 조례', org: '대전광역시' }],
    getOrdinance: async (mst) => bodies[mst],
    ordinanceVersions: async () => [{ mst: '30', effective: '2025-03-01', revision: '일부개정' }, { mst: '20', effective: '2024-01-01', revision: '일부개정' }, { mst: '10', effective: '2023-01-01', revision: '제정' }],
  };
  assert.equal(splitOrdAddenda([add2024]).length, 2);
  assert.deepEqual(addendumHead('부칙 <조례 제6000호, 2025. 3. 1.> 제1조'), { no: '조례 제6000호', date: '2025-03-01' });
  const r = await applicableVersion({ target: '바 조례', jurisdiction: '대전광역시', date: '2024-03-15', articles: ['제12조'] }, api);
  assert.equal(r.적용_판.시행일, '2024. 1. 1.');
  assert.equal(r.적용_판.공포일, '2023. 12. 29.');
  assert.equal(r.적용_판.공포번호, '조례 제5500호');
  assert.equal(r.적용_판.유효기간, '2024. 1. 1. ~ 2025. 2. 28.');
  assert.equal(r.적용_판.제개정구분, '일부개정');
  const a12 = r.조문[0];
  assert.equal(a12.조별_시행일, '2024. 7. 1.');
  assert.match(a12.알림, /아직 시행 전/);
  assert.equal(a12.앞_판_글, '제12조(과태료) 10만원');
  assert.deepEqual(r.부칙_경과규정.이_판의_부칙.경과규정, ['제2조(적용례) 제5조의 개정규정은 이 조례 시행 이후 신청하는 경우부터 적용한다.']);
  assert.equal(r.부칙_경과규정.다음_판의_부칙.머리, '부칙 <조례 제6000호, 2025. 3. 1.>');
  assert.deepEqual(r.부칙_경과규정.다음_판의_부칙.경과규정, ['제2조(과태료에 관한 경과조치) 이 조례 시행 전에 한 위반행위에 대하여 과태료를 적용할 때에는 종전의 규정에 따른다.']);
  // 7월 1일 뒤면 조별 시행일이 지나 알림 없음
  const later = await applicableVersion({ target: '바 조례', jurisdiction: '대전광역시', date: '2024-07-01', articles: ['제12조'] }, api);
  assert.equal(later.조문[0].알림, undefined);
  // 달까지만: 같은 달 안에 바뀐 판 알림
  const midMonth = { ...api, ordinanceVersions: async () => [{ mst: '30', effective: '2025-03-10', revision: '일부개정' }, { mst: '20', effective: '2024-01-01', revision: '일부개정' }, { mst: '10', effective: '2023-01-01', revision: '제정' }] };
  const month = await applicableVersion({ target: '바 조례', jurisdiction: '대전광역시', date: '2025년 3월' }, midMonth);
  assert.equal(month.기준일_알림, '달까지만 적어 그달 1일로 봤습니다.');
  assert.equal(month.적용_판.시행일, '2024. 1. 1.');
  assert.match(month.같은_달_개정, /2025\. 3\. 10\./);
  const text = JSON.stringify([r, later, month]);
  assert.ok(!text.includes('주차관리과'));
  noInternal(text);
});

test('transitLines: 경과규정·적용례만, 다른 법령 개정 조부터는 보지 않는다', () => {
  assert.deepEqual(transitLines(['부칙 <제1호,2020.1.1>', '제1조(시행일) 이 법은 공포한 날부터 시행한다.', '제2조(경과조치) 이 법 시행 당시 종전의 규정에 따라 한 처분은 이 법에 따른 처분으로 본다.', '제3조(다른 법률의 개정) ①', '종전의 규정']),
    ['제2조(경과조치) 이 법 시행 당시 종전의 규정에 따라 한 처분은 이 법에 따른 처분으로 본다.']);
});
