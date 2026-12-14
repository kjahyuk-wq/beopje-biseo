import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { procedureFor, dropNegated } from '../src/procedure/index.js';
import { buildNotice } from '../src/notice/index.js';
import { noticeSection } from '../src/report/procedure-html.js';
import { resolveHome } from '../src/home.js';
import { structureOrdinance } from '../src/ordinance/structure.js';
import { validateEdits } from '../src/ordinance/edits.js';
import { amendClauseText, amendTargetText } from '../src/amend-cli.js';

const ids = (p) => p.steps.map((s) => s.id);
const step = (p, id) => p.steps.find((s) => s.id === id);

test('절차: 사용료 감면 개정 — 입법예고 필수, 비용추계 확인, 의회·보고·공포 순', () => {
  const p = procedureFor({ kind: '조례', mode: 'amend', text: '출자·출연 기관이 주관하는 교육행사 : 50퍼센트 경감', edits: [{ type: 'insert', target: '제8조제5호' }], reason: '사용료를 경감하려는 것임' });
  assert.equal(step(p, 'notice').need, 'must');
  assert.ok(p.flags.subjects.includes('지방세·사용료·수수료'));
  assert.equal(step(p, 'cost').need, 'check');
  assert.ok(!ids(p).includes('delegation'));
  assert.deepEqual(ids(p).slice(-3), ['assembly', 'report', 'promulgate']);
});

test('절차: 과태료는 조례로 1천만원 이하(제34조) — 법률 위임 필수 아님, 규칙이면 조례로', () => {
  const p = procedureFor({ kind: '조례', mode: 'enact', text: '제10조(과태료) 시장은 … 과태료를 부과한다.' });
  assert.ok(!ids(p).includes('delegation'));
  assert.equal(step(p, 'fine').need, 'check');
  assert.deepEqual(step(p, 'fine').basis, ['지방자치법 제34조']);
  assert.ok(ids(p).includes('regulation'));
  const r = procedureFor({ kind: '규칙', mode: 'amend', text: '과태료를 부과한다.' });
  assert.equal(step(r, 'fine').need, 'must');
  assert.match(step(r, 'fine').why, /조례로만/);
});

test('절차: 형벌은 법률 위임 필수(제28조), 규칙의 권리 제한은 제29조', () => {
  const p = procedureFor({ kind: '조례', mode: 'enact', text: '위반한 자는 100만원 이하의 벌금에 처한다.' });
  assert.equal(step(p, 'delegation').need, 'must');
  assert.match(step(p, 'delegation').why, /형벌은 법률의 위임/);
  assert.ok(step(p, 'delegation').basis.includes('지방자치법 제28조제1항'));
  const r = procedureFor({ kind: '규칙', mode: 'amend', text: '신청인은 서류를 제출하여서는 아니 된다.' });
  assert.ok(step(r, 'delegation').basis.includes('지방자치법 제29조'));
});

test('절차: 인용 조문 정비(문구만) — 입법예고 생략 가능성', () => {
  const p = procedureFor({ kind: '조례', mode: 'amend', text: '제15조', edits: [{ type: 'replace', target: '제3조', find: '제14조', replace: '제15조' }], reason: '상위법 개정에 따라 인용 조문을 정비하려는 것임' });
  assert.equal(step(p, 'notice').need, 'maybe');
  assert.equal(step(p, 'cost').need, 'skip');
});

test('절차: 규칙 — 의회 단계 없음, 공포 15일 전 보고', () => {
  const p = procedureFor({ kind: '규칙', mode: 'amend', text: '서식 변경' });
  assert.ok(!ids(p).includes('assembly'));
  assert.ok(!ids(p).includes('cost'));
  assert.match(step(p, 'report').why, /15일 전/);
});

test('절차: 자치구 — 시장 보고·구의회, 기관 조례를 못 찾으면 “확인 필요”', () => {
  const p = procedureFor({ kind: '조례', mode: 'amend', org: '대전광역시 유성구', text: '수수료' });
  assert.equal(step(p, 'report').title, '시장 보고');
  assert.match(step(p, 'report').why, /대전광역시장에게/);
  assert.equal(step(p, 'assembly').title, '구의회 제출·의결');
  const basis = p.steps.flatMap((s) => s.basis);
  assert.ok(!basis.some((b) => /^대전광역시 (자치법규안|의안|성별|조례ㆍ규칙|행정규제)/.test(b)));
  assert.ok(basis.includes('대전광역시 유성구 입법예고 관련 자치법규 확인 필요'));
});

test('절차: 도 소속 군 — 도지사 보고·군의회, 기관 조례에서 읽은 기준을 씀', () => {
  // findLocalRules 결과 모양 (법제처 조회 없이)
  const local = {
    notice: { name: '경기도 가평군 자치법규 입법예고 조례', facts: { days: 20, periodArt: '제5조', shortDays: 10, shortWith: '기획예산담당관', targetArt: '제2조' } },
    cost: { name: '경기도 가평군 의안의 비용추계 조례', facts: { annual: '1억원', oneOff: '3억원', exemptArt: '제3조', consult: '예산담당부서', consultArt: '제5조' } },
    council: { name: '경기도 가평군 조례·규칙심의회 규칙', facts: { monthly: 1, meetArt: '제5조', distDays: 5, secretary: '기획예산담당관' } },
  };
  const p = procedureFor({ kind: '조례', mode: 'amend', org: '경기도 가평군', text: '보조금을 지원할 수 있다. 수수료', local });
  assert.equal(step(p, 'report').title, '도지사 보고');
  assert.equal(step(p, 'assembly').title, '군의회 제출·의결');
  assert.match(step(p, 'notice').why, /20일 이상이며.*기획예산담당관.*10일 이상/);
  assert.ok(step(p, 'notice').basis.includes('경기도 가평군 자치법규 입법예고 조례 제2조·제5조'));
  assert.match(step(p, 'cost').why, /연평균 1억원 미만\(한시적 경비는 총 3억원 미만\).*예산담당부서/);
  assert.match(step(p, 'council').why, /매월 1회이고, 의안은 회의 5일 전까지 배부/);
  assert.match(step(p, 'review').why, /기획예산담당관에게/);
  assert.deepEqual(p.missing, ['성별영향평가', '규제']);
  // 37차 2-2: 조례 글귀의 협의 부서가 옛 법제 부서명이면 지금 부서명을 앞에 적고 원문을 괄호로
  const old = procedureFor({ kind: '조례', mode: 'amend', org: '경기도 가평군', text: '수수료', local: { ...local, notice: { ...local.notice, facts: { ...local.notice.facts, shortWith: '법무통계담당관' } }, council: { ...local.council, facts: { ...local.council.facts, secretary: '법무담당관' } } } });
  assert.match(step(old, 'notice').why, /조례상 법무담당관\(조례 원문: 법무통계담당관\)과 협의해 10일 이상/);
});

test('절차: 기관 절차 파일(대전) — 사전심사·1·2차 법제심사·심의회 단계와 기한, 안의 점검은 1차 심사 앞', async () => {
  const { loadOrgProcedure, planSchedule } = await import('../src/procedure/org-rules.js');
  const rules = loadOrgProcedure('대전광역시');
  const p = procedureFor({ kind: '조례', mode: 'enact', text: '위반한 자는 100만원 이하의 벌금에 처한다. 예산의 범위에서 지원할 수 있다.', orgRules: rules, today: '2026-09-29' });
  const titles = p.steps.map((s) => s.title);
  assert.deepEqual(titles.slice(0, 5), ['사전심사 요청 및 사전심사', '입법계획 방침결정', '상위법 위임 확인', '1차 법제심사', '입법예고 등 행정절차 이행']);
  assert.ok(titles.includes('2차 법제심사') && titles.includes('시의회 제출'));
  assert.equal(step(p, 'org-pre').due, '의회 110일 전 (심의회 90일 전)');
  assert.ok(step(p, 'org-plan').items.some((x) => x.startsWith('비용추계서')));
  assert.ok(step(p, 'org-notice').items.some((x) => x.includes('자치영향평가')));
  // 규칙: 의회 단계 없이 심의회 기준
  const r = procedureFor({ kind: '규칙', mode: 'amend', text: '서식 변경', orgRules: rules });
  assert.ok(!r.steps.some((s) => s.title === '시의회 제출'));
  assert.equal(step(r, 'org-pre').due, '심의회 90일 전');
  // 일정: 9/29 기준 12/3 심의회는 사전심사·1차 심사 요청 마감이 지남
  const sch = planSchedule(rules, '2026-09-29');
  assert.deepEqual(sch.rows.at(-1).missed, ['사전심사 요청', '1차 심사 요청']);
  assert.equal(sch.next, null);
  assert.equal(planSchedule(rules, '2026-08-01').next.board, '2026-12-03');
});

test('우리 기관: 이름 → 단체장·단위·보고처', () => {
  const t = (org) => { const h = resolveHome(org); return [h.org, h.level, h.head, h.unit, h.short, h.superior, h.local]; };
  assert.deepEqual(t('대전광역시'), ['대전광역시', 'sido', '대전광역시장', '시', '대전시', '행정안전부장관', '자치구']);
  assert.deepEqual(t('대전 유성구'), ['대전광역시 유성구', 'sigungu', '유성구청장', '구', '유성구', '대전광역시장', null]);
  assert.deepEqual(t('경기도 가평군'), ['경기도 가평군', 'sigungu', '가평군수', '군', '가평군', '경기도지사', null]);
  assert.deepEqual(t('강원특별자치도'), ['강원특별자치도', 'sido', '강원특별자치도지사', '도', '강원도', '행정안전부장관', '시·군']);
  assert.deepEqual(t('세종특별자치시'), ['세종특별자치시', 'sido', '세종특별자치시장', '시', '세종시', '행정안전부장관', null]);
  assert.equal(resolveHome('전남광주통합특별시 여수시').head, '여수시장');
  assert.throws(() => resolveHome('가나다도'));
});

test('입법예고문: 다른 기관 — 단체장·공고 번호·기관 조례 근거·예고기간', () => {
  const local = { notice: { name: '수원시 자치법규안 입법예고에 관한 조례', facts: { days: 20, targetArt: '제2조' } } };
  const n = buildNotice({ lawName: '수원시 청년 기본 조례', billTitle: '수원시 청년 기본 조례 일부개정조례안', org: '경기도 수원시', reason: '…', mainPoints: ['…'], noticeDate: '2026-10-06', local });
  assert.equal(n.numberLine, '수원시 공고 제2026-     호');
  const text = n.lines.join('\n');
  assert.match(text, /「수원시 자치법규안 입법예고에 관한 조례」 제2조에 따라/);
  assert.match(text, /수 원 시 장/);
  assert.match(text, /수원시장\(참조:/);
  assert.match(text, /2026년 10월 26일까지/);
});

// 공통 틀은 충청북도로 확인한다 — 대전광역시 본청은 본청 서식(test/daejeon-notice.test.js)
test('입법예고문: 별표 틀 — 번호·제목·조사·마감일(공고일+20일)·붙임', () => {
  const dj = buildNotice({ lawName: '대전광역시인재개발원 시설사용료 징수조례', billTitle: '대전광역시인재개발원 시설사용료 징수조례 일부개정조례안', mode: 'amend', reason: '경감하려는 것임.', mainPoints: ['감면 대상 추가(안 제8조제5호)'], author: { dept: '인재개발원 교육운영과', phone: '042-270-0000' }, noticeDate: '2026-10-06' });
  assert.equal(dj.numberLine, '대전광역시 입법예고 제2026-     호');
  assert.equal(dj.title, '대전광역시인재개발원 시설사용료 징수조례 일부개정조례안 입법예고');
  const n = buildNotice({ lawName: '충청북도자치연수원 시설사용료 징수조례', billTitle: '충청북도자치연수원 시설사용료 징수조례 일부개정조례안', mode: 'amend', org: '충청북도', reason: '경감하려는 것임.', mainPoints: ['감면 대상 추가(안 제8조제5호)'], author: { dept: '인재개발원 교육운영과', phone: '042-270-0000' }, noticeDate: '2026-10-06' });
  assert.equal(n.numberLine, '충청북도 공고 제2026-     호');
  assert.equal(n.title, '충청북도자치연수원 시설사용료 징수조례 일부개정조례안 입법예고');
  assert.equal(n.format, undefined);
  const text = n.lines.join('\n');
  assert.match(text, /징수조례를 개정함에 있어/);
  assert.match(text, /2026년 10월 26일까지/);
  assert.match(text, /참조: 인재개발원 교육운영과장/);
  assert.match(text, /가\. 감면 대상 추가/);
  // 여러 시·도 예고문의 공통 항목: 개정안은 신·구조문대비표를 붙이고, 팩스·전자우편·누리집 게재 안내(설정에 없으면 빈칸)
  assert.match(text, /붙임 {2}1\. .*일부개정조례안 1부\.\n {6}2\. 신ㆍ구조문대비표 1부\. {2}끝\./);
  assert.match(text, /전화 042-270-0000, 팩스 000-000-0000, 전자우편 ○○○@○○\.go\.kr/);
  assert.match(text, /충청북도 누리집\(www\.chungbuk\.go\.kr\)에도 게재/);
  // 새 눈 검토 7: 부서에는 “에게”가 아니라 “로”
  assert.match(text, /인재개발원 교육운영과\(전화 042-270-0000\)로 문의하여/);
  const reg = buildNotice({ lawName: '충청북도 시험 조례', billTitle: '충청북도 시험 조례안', mode: 'enact', org: '충청북도', reason: '', mainPoints: [], regulation: true }).lines.join('\n');
  assert.match(reg, /붙임 {2}1\. 충청북도 시험 조례안 1부\.\n {6}2\. 규제영향분석서 1부\. {2}끝\./);
  // 38차 2-1: 공고문에는 조건 괄호를 달지 않고, “해당할 때만”은 보고서 안내에
  assert.match(noticeSection(buildNotice({ lawName: '충청북도 시험 조례', billTitle: '충청북도 시험 조례안', mode: 'enact', org: '충청북도', reason: '', mainPoints: [], regulation: true })), /규제 신설·강화에 해당할 때만 붙입니다/);
});

test('일괄개정 입법예고문: 개정 문형, 대비표는 안 속 표라 붙임에 없음', () => {
  const n = buildNotice({ lawName: '대전광역시 시험 일괄개정조례', billTitle: '대전광역시 시험 일괄개정조례안', mode: 'amend', attachCompare: false, reason: '', mainPoints: [] });
  const text = n.lines.join('\n');
  assert.match(text, /개정함에 있어/);
  assert.doesNotMatch(text, /제정|신ㆍ구조문대비표/);
});

test('입법예고문: 제정·받침 있는 제명·날짜 없음', () => {
  const n = buildNotice({ lawName: '대전광역시 경계선지능인 지원 조례', billTitle: '대전광역시 경계선지능인 지원 조례안', mode: 'enact', reason: '', mainPoints: [] });
  assert.equal(n.title, '대전광역시 경계선지능인 지원 조례안 입법예고');
  assert.match(n.lines.join('\n'), /조례를 제정함에 있어/);
  assert.equal(n.deadline, null);
});

test('우리 기관: 옛 이름·약칭, 일반구, 행정시, 모르는 이름', () => {
  const t = (n) => { const h = resolveHome(n); return `${h.org}|${h.level}`; };
  assert.equal(t('강원도 춘천시'), '강원특별자치도 춘천시|sigungu');
  assert.equal(t('서울시 강남구'), '서울특별시 강남구|sigungu');
  assert.equal(t('전라북도 전주시'), '전북특별자치도 전주시|sigungu');
  assert.equal(t('광주광역시 북구'), '전남광주통합특별시 북구|sigungu');
  assert.equal(t('경기도 광주시'), '경기도 광주시|sigungu'); // 경기도 광주는 그대로
  assert.equal(t('경기도 수원시 장안구'), '경기도 수원시|sigungu'); // 일반구는 시로
  assert.equal(t('제주특별자치도 제주시'), '제주특별자치도|sido'); // 행정시는 도로
  assert.match(resolveHome('경기도 수원시 장안구').note, /일반구/);
  assert.throws(() => resolveHome('가나다도 어딘가'));
});

test('입법예고문: 참조 부서 — 과는 “과장”, 담당관은 그대로', () => {
  const n1 = buildNotice({ lawName: 'x 조례', billTitle: 'x 조례 일부개정조례안', org: '충청북도', author: { dept: '교육운영과' } });
  const n2 = buildNotice({ lawName: 'x 조례', billTitle: 'x 조례 일부개정조례안', org: '충청북도', author: { dept: '법무담당관' } });
  // 대전광역시 본청 서식은 “참조 : ○○과장”(쌍점 앞뒤를 띄움)
  assert.match(buildNotice({ lawName: 'x 조례', billTitle: 'x 조례 일부개정조례안', author: { dept: '교육운영과' } }).lines.join('\n'), /참조 : 교육운영과장\)/);
  assert.match(n1.lines.join('\n'), /참조: 교육운영과장\)/);
  assert.match(n2.lines.join('\n'), /참조: 법무담당관\)/);
  assert.equal(buildNotice({ lawName: 'x 조례', billTitle: 'x 조례안', org: '대전광역시 유성구' }).numberLine.split(' 제')[0], '유성구 공고');
});

test('절차: AI 메모의 부정문(“벌칙·과태료는 두지 않았음”)·설명은 단계를 고르지 않는다 — 조문만 본다', () => {
  const text = '제7조(지원사업) 시장은 예산의 범위에서 다음 각 호의 사업을 지원할 수 있다.\n제9조(위탁) 시장은 사무를 법인에 위탁할 수 있다.\n이 조례는 공포한 날부터 시행한다.';
  const notes = '1. 같은 항 후단의 교육감 협의 의무를 안 제5조제4항에 반영함. 3. 권리 제한·의무 부과·벌칙·과태료는 상위법 위임이 없어 두지 않았음. 5. 재정 부담: 예산액은 자료에 없어 비용추계서 작성 확인 필요.';
  const p = procedureFor({ kind: '조례', mode: 'enact', text, reason: '경계선지능인의 평생교육을 지원하려는 것임.', summary: notes });
  for (const id of ['delegation', 'fine', 'regulation']) assert.ok(!ids(p).includes(id), id);
  assert.equal(p.flags.penalty, null);
  assert.equal(p.flags.regulation, null);
  assert.equal(step(p, 'cost').need, 'check'); // 메모의 재정 판단은 그대로 쓴다
});

test('절차: 과태료·벌칙이 조문(본문·부칙)에 실제로 있으면 메모와 상관없이 단계가 나온다', () => {
  const notes = '과태료는 상위법 위임이 없어 두지 않았음.';
  const p = procedureFor({ kind: '조례', mode: 'enact', text: '제15조(과태료) ① 제10조를 위반한 자에게는 50만원 이하의 과태료를 부과한다.', summary: notes });
  assert.equal(step(p, 'fine').need, 'check');
  assert.ok(ids(p).includes('regulation'));
  const q = procedureFor({ kind: '조례', mode: 'enact', text: '제1조(목적) …\n제2조(벌칙에 관한 경과조치) 이 조례 시행 전의 행위에 대한 벌칙의 적용은 종전의 규정에 따른다.' });
  assert.equal(step(q, 'delegation').need, 'must');
  // 메모·이유에만 과태료가 있고 조문에 없으면 단계가 없다
  const r = procedureFor({ kind: '조례', mode: 'amend', text: '70퍼센트', reason: '과태료 부과 기준을 정비하려는 것임', summary: '과태료 규정을 함께 검토함' });
  assert.ok(!ids(r).includes('fine'));
});

test('절차: dropNegated — 부정문 절만 빼고 확인을 당부하는 말은 남긴다', () => {
  const s = dropNegated('벌칙·과태료는 두지 않았음. 재정 부담은 없음. 예산액은 자료에 없어 비용추계서 작성 확인 필요. 감면을 새로 둠.');
  assert.ok(!/과태료|부담은 없음/.test(s));
  assert.match(s, /비용추계서 작성 확인 필요/);
  assert.match(s, /감면을 새로 둠/);
});

// 개정: 과태료 조문의 금액만 바꾸면 새 문구에 ‘과태료’가 없다 — 고치는 대상 조문의 현행 글(target)로 단계를 고른다
const fineOrd = () => structureOrdinance({ name: '대전광역시 시험 조례', org: '대전광역시', articles: [
  { jo: 5, text: '제5조(사용의 허가) 시설을 사용하려는 자는 시장의 허가를 받아야 한다.' },
  { jo: 8, text: '제8조(사용료의 감면) 시장은 다음 각 호의 경우 사용료를 감면할 수 있다. 1. 국가가 주관하는 행사 : 50퍼센트 경감' },
  { jo: 20, text: '제20조(과태료) ① 다음 각 호의 어느 하나에 해당하는 자에게는 다음 금액을 부과한다. 1. 제5조를 위반한 자 : 100만원 2. 제6조를 위반한 자 : 50만원 ② 제1항에 따른 부과·징수는 시장이 한다.' },
] });
const amendProc = (st, edits, extra = {}) => {
  const v = validateEdits(st, edits);
  assert.equal(v.errors.length, 0, JSON.stringify(v.errors));
  const draft = { edits: v.ok, addenda: ['이 조례는 공포한 날부터 시행한다.'], ...extra };
  return procedureFor({ kind: '조례', mode: 'amend', text: amendClauseText(draft), target: amendTargetText(st, draft.edits), edits: draft.edits, reason: draft.reason, summary: draft.summary });
};

test('절차(개정): 과태료 조문의 금액만 바꿔도(“100만원”→“200만원”) 과태료 한도 확인이 나온다 — 대상 조문의 현행 글을 본다', () => {
  const st = fineOrd();
  const p = amendProc(st, [{ type: 'replace', target: '제20조제1항제1호', find: '100만원', replace: '200만원' }]);
  assert.equal(step(p, 'fine').need, 'check');
  assert.ok(ids(p).includes('regulation'));
  assert.equal(p.flags.penalty, '과태료');
  // 대상 조문 글: 조 제목과 대상 호·그 위 항 머리 — 같은 조의 다른 호(제2호)는 넣지 않는다
  const t = amendTargetText(st, validateEdits(st, [{ type: 'replace', target: '제20조제1항제1호', find: '100만원', replace: '200만원' }]).ok);
  assert.match(t, /과태료/);
  assert.match(t, /100만원/);
  assert.doesNotMatch(t, /50만원/);
});

test('절차(개정): 과태료가 메모·이유에만 있으면(부정문 포함) 단계가 없다', () => {
  const p = amendProc(fineOrd(), [{ type: 'replace', target: '제8조제1호', find: '50퍼센트', replace: '70퍼센트' }], { reason: '행사 사용료 부담을 덜려는 것임.', summary: '과태료는 상위법 위임이 없어 두지 않았음. 과태료 규정은 고치지 않음.' });
  for (const id of ['delegation', 'fine', 'regulation']) assert.ok(!ids(p).includes(id), id);
  assert.equal(p.flags.penalty, null);
});

test('절차(개정): 과태료와 무관한 조문 개정은 과태료·규제 단계가 없다 (남는 “허가”도 새 규제가 아니다)', () => {
  const st = fineOrd();
  const p = amendProc(st, [{ type: 'replace', target: '제5조', find: '시설을', replace: '인재개발원 시설을' }]);
  for (const id of ['delegation', 'fine', 'regulation']) assert.ok(!ids(p).includes(id), id);
  const q = amendProc(st, [{ type: 'insert', target: '제8조제2호', text: '출자·출연기관이 주관하는 교육 : 50퍼센트 경감' }]);
  assert.ok(!ids(q).includes('fine'));
  // 별표 지시면 그 별표 제목·본문을 본다
  const annexes = [{ label: '별표 3', header: '[별표 3]', title: '과태료의 부과기준(제20조 관련)', tables: [[['위반행위', '금액'], ['제5조 위반', '100만원']]], paras: [] }];
  assert.match(amendTargetText(st, [{ type: 'annex_replace', label: '별표 3', target: '별표 3', find: '100만원', replace: '200만원' }], annexes), /과태료/);
  assert.equal(amendTargetText(st, [{ type: 'annex_replace', label: '별표 1', target: '별표 1', find: '1만원', replace: '2만원' }], annexes), '');
});

// 부정문은 문장이 아니라 절 단위로 뺀다 — 옛 규칙(ad3ec8f, 부정문을 빼지 않음)·문장 단위(6056e97)와 비교한 표
// [AI 메모, 새 규칙의 비용추계·부패유발 점검, 옛 규칙(ad3ec8f) 결과 — 옛 규칙의 과태료·규제 단계는 메모 오탐]
const NEG_TABLE = [
  ['감면 대상이 늘어 재정 부담이 생기며, 과태료는 두지 않았음.', 'check', true, '옛: 비용 확인·부패 점검·과태료 한도·규제 심사 / 문장 단위: 해당 없음 추정'],
  ['재정 부담이 생기나 크지 않음.', 'check', false, '옛: 비용 확인 / 문장 단위: 해당 없음 추정'],
  ['보조금 지원 대상이 확인되지 않았음, 담당자 확인 필요.', 'check', true, '옛: 비용 확인·부패 점검 / 문장 단위: 해당 없음 추정'],
  ['재정 부담은 없으며 감면을 새로 둠.', 'check', true, '옛: 비용 확인·부패 점검 / 문장 단위: 해당 없음 추정'],
  ['과태료는 두지 않았음.', 'skip', false, '옛: 과태료 한도·규제 심사(오탐)'],
  ['보조금을 지급하고 관리하는 규정은 두지 않았음.', 'skip', false, '옛: 비용 확인·부패 점검(오탐)'],
  ['재정 부담이 없고, 위탁 규정은 두지 않았음.', 'skip', false, '옛: 비용 확인·부패 점검(오탐)'],
];

test('절차: dropNegated는 절 단위 — 같은 문장의 긍정 절은 남고 부정 절만 빠진다 (옛 규칙 비교 표)', () => {
  for (const [memo, cost, corr, note] of NEG_TABLE) {
    const p = procedureFor({ kind: '조례', mode: 'amend', text: '70퍼센트', summary: memo });
    assert.equal(step(p, 'cost').need, cost, `${memo} (${note})`);
    assert.equal(ids(p).includes('corruption'), corr, `${memo} (${note})`);
    for (const id of ['delegation', 'fine', 'regulation']) assert.ok(!ids(p).includes(id), `${memo}: ${id}`);
  }
  assert.equal(dropNegated('감면 대상이 늘어 재정 부담이 생기며, 과태료는 두지 않았음.'), '감면 대상이 늘어 재정 부담이 생기며');
  assert.equal(dropNegated('과태료를 부과하고 징수하는 규정은 두지 않았음.'), ''); // “-하는” 관형어 앞에서는 나누지 않음
  assert.equal(dropNegated('벌칙이나 보조금은 두지 않았음.'), '');
  assert.equal(dropNegated('감면을 새로 두고 과태료는 두지 않음.'), '감면을 새로 두고');
});

test('절차: dropNegated — 확인 당부(“확인 필요/바람/할 것”)가 있는 절과 그 바로 앞 절은 부정 낱말이 있어도 남긴다', () => {
  assert.match(dropNegated('위임 범위가 명확하지 않음 — 확인 필요.'), /위임 범위가 명확하지 않음.*확인 필요/);
  assert.match(dropNegated('보조금 지원 대상이 확인되지 않았음, 담당자 확인 필요.'), /보조금 지원 대상이 확인되지 않았음/);
  assert.match(dropNegated('지급 기준이 정해지지 않았음, 확인 바람.'), /지급 기준/);
  assert.match(dropNegated('위탁 범위는 정하지 않았으므로 확인할 것.'), /위탁 범위/);
  // 괄호 속 쉼표·목록 쉼표는 절 경계가 아니다 — 목록이 주어인 부정 절은 통째로 빠진다
  assert.equal(dropNegated('L1(협의회 구성·운영), L8(시설 보조금)은 대상 조례에 담기에 적절하지 않아 제외함.'), '');
});

test('절차: 실제 제정 예시(분산에너지 조례) AI 메모 — 10단계, 과태료·규제 단계 없음, 비용추계 확인·부패유발 점검', () => {
  const saved = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('../snapshot/llm-replay.json.gz', import.meta.url))).toString('utf8'));
  const en = Object.values(saved.data).find((v) => v.name === 'ordinance_enactment' && /분산에너지/.test(v.data.title)).data;
  const text = [...en.articles.map((a, i) => `제${i + 1}조(${a.title}) ${a.text}`), ...(en.addenda ?? [])].join('\n');
  const p = procedureFor({ kind: '조례', mode: 'enact', text, reason: en.reason, summary: en.notes });
  assert.equal(p.steps.filter((s) => s.need !== 'skip').length, 10);
  for (const id of ['delegation', 'fine', 'regulation']) assert.ok(!ids(p).includes(id), id);
  assert.equal(step(p, 'cost').need, 'check');
  assert.equal(step(p, 'corruption').need, 'maybe');
  const kept = dropNegated(en.notes);
  assert.match(kept, /비용추계서 작성과 예산 부서 협의가 필요함/);
  assert.match(kept, /특화지역이 지정된 경우에 적용되도록/);
  assert.doesNotMatch(kept, /두지 않음|두지 않았음|대상이 아님/);
  // 옛 규칙(ad3ec8f)은 메모의 “벌칙·과태료는 … 두지 않았음”에 걸려 13단계(상위법 위임·과태료 한도·규제 심사)였다
});

test('절차(개정): 「벌칙 적용에서 공무원 의제」 조를 고쳐도 형벌·규제 단계가 없다', () => {
  const st = structureOrdinance({ name: '대전광역시 시험위원회 조례', org: '대전광역시', articles: [
    { jo: 3, text: '제3조(위원회) 시장은 위원회를 둔다.' },
    { jo: 9, text: '제9조(벌칙 적용 시의 공무원 의제) 위원회의 위원 중 공무원이 아닌 위원은 「형법」 제129조부터 제132조까지의 규정을 적용할 때에는 공무원으로 본다.' },
  ] });
  for (const e of [{ type: 'title', target: '제9조', replace: '(벌칙 적용에서 공무원 의제)' }, { type: 'replace', target: '제9조', find: '위원회의 위원', replace: '위원회 위원' }]) {
    const p = amendProc(st, [e]);
    for (const id of ['delegation', 'fine', 'regulation']) assert.ok(!ids(p).includes(id), `${e.type}: ${id}`);
    assert.equal(p.flags.penalty, null);
  }
  // 진짜 벌칙 조는 그대로 잡는다
  const q = procedureFor({ kind: '조례', mode: 'enact', text: '제9조(벌칙 적용에서 공무원 의제) … 공무원으로 본다.\n제10조(벌칙) 위반한 자는 100만원 이하의 벌금에 처한다.' });
  assert.equal(step(q, 'delegation').need, 'must');
});

test('절차(개정): 과태료 조·호를 삭제하면 과태료 한도 확인·규제 심사가 없다 (금액 변경은 그대로 나온다)', () => {
  const st = fineOrd();
  for (const target of ['제20조', '제20조제1항제2호']) {
    const p = amendProc(st, [{ type: 'delete', target }]);
    for (const id of ['delegation', 'fine', 'regulation']) assert.ok(!ids(p).includes(id), `${target}: ${id}`);
  }
  assert.equal(amendTargetText(st, validateEdits(st, [{ type: 'delete', target: '제20조' }]).ok), '');
  assert.equal(step(amendProc(st, [{ type: 'replace', target: '제20조제1항제1호', find: '100만원', replace: '200만원' }]), 'fine').need, 'check');
});

test('절차: 「」로 감싼 법령·자치법규 제명 안의 낱말(“징수”·“보조”)은 권리 제한·비용·예고 분야로 잡지 않는다', () => {
  const p = procedureFor({ kind: '조례', mode: 'amend', text: '「고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률」', edits: [{ type: 'replace', target: '제2조', find: '「고용보험법」', replace: '「고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률」' }], reason: '인용 법령의 제명이 바뀌어 정비하려는 것임' });
  for (const id of ['delegation', 'regulation']) assert.ok(!ids(p).includes(id), id);
  assert.equal(p.flags.regulation, null);
  assert.deepEqual(p.flags.subjects, []);
  const q = procedureFor({ kind: '조례', mode: 'amend', text: '「장애인ㆍ노인 등을 위한 보조기기 지원 및 활용촉진에 관한 법률」' });
  assert.equal(step(q, 'cost').need, 'skip');
  // 제명 밖의 낱말은 그대로 잡는다
  const r = procedureFor({ kind: '조례', mode: 'amend', text: '「지방세법」에 따라 사용료를 징수한다.' });
  assert.equal(r.flags.regulation, '징수');
});

test('절차: 닫는 낫표가 빠진 인용(“「도로법 에 따른”)이 줄을 넘어 뒤 조문의 과태료·허가를 지우지 않는다 (제정·개정)', () => {
  const broken = '제3조(정의) 「도로법 에 따른 도로를 말한다.\n';
  const fineText = `${broken}제10조(과태료) 제6조를 위반한 자에게는 100만원 이하의 과태료를 부과한다.\n제11조(준용) 「질서위반행위규제법」에 따른다.`;
  const p = procedureFor({ kind: '조례', mode: 'enact', text: fineText });
  assert.equal(step(p, 'fine').need, 'check');
  assert.ok(ids(p).includes('regulation'));
  const q = procedureFor({ kind: '조례', mode: 'enact', text: `${broken}제5조(허가) 점용하려는 자는 시장의 허가를 받아야 한다.\n제11조(준용) 「행정절차법」에 따른다.` });
  assert.equal(step(q, 'delegation').need, 'must');
  assert.equal(q.flags.regulation, '허가');
  // 개정: 고치는 대상 조문의 현행 글에 닫는 낫표가 빠진 인용이 있어도 그 뒤 과태료 항을 본다
  const st = structureOrdinance({ name: '대전광역시 시험 조례', org: '대전광역시', articles: [
    { jo: 20, text: '제20조(과태료) ① 「도로법 제2조의 도로에서 제5조를 위반한 자에게는 100만원 이하의 과태료를 부과한다. ② 제1항의 과태료는 「질서위반행위규제법」에 따라 부과한다.' },
  ] });
  const r = amendProc(st, [{ type: 'replace', target: '제20조제1항', find: '100만원', replace: '200만원' }]);
  assert.equal(step(r, 'fine').need, 'check');
  // 겹친 낫표(「「도로법」 시행령」)·한 줄 안의 제명은 그대로 뺀다
  const s = procedureFor({ kind: '조례', mode: 'enact', text: '제3조 「「도로법」 시행령」에 따른다.\n제10조(과태료) 100만원 이하의 과태료를 부과한다.' });
  assert.equal(step(s, 'fine').need, 'check');
  assert.equal(procedureFor({ kind: '조례', mode: 'amend', text: '「고용보험 및 산업재해보상보험의 보험료징수 등에 관한 법률」' }).flags.regulation, null);
  // 이유·메모의 절 나누기도 닫는 낫표가 빠진 인용에 막히지 않는다
  assert.equal(dropNegated('「도로법 에 따라 점용료를 감면하며, 과태료는 두지 않았음.'), '「도로법 에 따라 점용료를 감면하며');
});

test('절차(개정): 과태료 면제·예외 항을 지우는 삭제(제재 강화)는 과태료 한도·규제 심사가 나오고, 과태료 조·부과 항 삭제는 없다', () => {
  const st = structureOrdinance({ name: '대전광역시 시험 조례', org: '대전광역시', articles: [
    { jo: 5, text: '제5조(사용의 허가) 시설을 사용하려는 자는 시장의 허가를 받아야 한다.' },
    { jo: 20, text: '제20조(과태료) ① 제5조를 위반한 자에게는 100만원 이하의 과태료를 부과한다. ② 제1항에도 불구하고 국가기관에는 과태료를 부과하지 아니한다. ③ 제1항에 따른 과태료는 시장이 부과·징수한다.' },
    { jo: 21, text: '제21조(과태료의 감경) ① 시장은 다음 각 호의 어느 하나에 해당하면 과태료를 2분의 1까지 감경할 수 있다. 1. 기초생활수급자 2. 장애인' },
  ] });
  const sanction = (p) => ['fine', 'regulation'].filter((id) => ids(p).includes(id));
  // 면제·예외 항, 감경 조, 감경 대상 호 삭제 → 단계 나옴
  for (const target of ['제20조제2항', '제21조', '제21조제1항제2호']) {
    const p = amendProc(st, [{ type: 'delete', target }]);
    assert.deepEqual(sanction(p), ['fine', 'regulation'], target);
    assert.equal(step(p, 'fine').need, 'check', target);
  }
  // 과태료 조 전체·부과 항 삭제 → 단계 없음
  for (const target of ['제20조', '제20조제1항', '제20조제3항']) {
    const p = amendProc(st, [{ type: 'delete', target }]);
    assert.deepEqual(sanction(p), [], target);
    assert.equal(amendTargetText(st, validateEdits(st, [{ type: 'delete', target }]).ok), '', target);
  }
  // 금액 변경 → 나옴, 조를 지우고 새 조로 다시 두면(삭제 후 신설) 새 조문으로 나옴
  assert.equal(step(amendProc(st, [{ type: 'replace', target: '제20조제1항', find: '100만원', replace: '200만원' }]), 'fine').need, 'check');
  const re = amendProc(st, [{ type: 'delete', target: '제20조' }, { type: 'insert', target: '제20조의2', title: '과태료', text: '제5조를 위반한 자에게는 200만원 이하의 과태료를 부과한다.' }]);
  assert.equal(step(re, 'fine').need, 'check');
  // 과태료와 무관한 조의 삭제는 무엇이 있든 제재 단계가 없다
  assert.deepEqual(sanction(amendProc(st, [{ type: 'delete', target: '제5조' }])), []);
});

test('절차: dropNegated — 명사 “감면·보고” 끝에서 나누지 않고, 정한 사실의 부정 절은 당부 앞이라도 빼며, 부정된 당부는 당부가 아니다', () => {
  for (const memo of ['사용료 감면, 수수료 면제는 두지 않았음.', '보조금 정산 보고 규정은 두지 않았음.', '감면 규정은 두지 않았음, 확인 필요는 없음.', '감면 규정은 두지 않았음 - 검토 필요는 없음.']) {
    assert.equal(dropNegated(memo), '', memo);
    const p = procedureFor({ kind: '조례', mode: 'amend', text: '70퍼센트', summary: memo });
    assert.equal(step(p, 'cost').need, 'skip', memo);
    assert.ok(!ids(p).includes('corruption'), memo);
    assert.deepEqual(p.flags.subjects, [], memo);
  }
  // 앞 절이 “두지 않았음”(정한 사실)이면 당부가 따라와도 뺀다 — 같은 문장의 긍정 절(수수료 인상)은 남는다
  const kept = dropNegated('수수료를 인상하고 감면은 두지 않았음 - 검토 필요');
  assert.doesNotMatch(kept, /감면/);
  assert.match(kept, /수수료를 인상하고/);
  const p = procedureFor({ kind: '조례', mode: 'amend', text: '70퍼센트', summary: '수수료를 인상하고 감면은 두지 않았음 - 검토 필요' });
  assert.equal(step(p, 'cost').need, 'skip');
  assert.ok(!ids(p).includes('corruption'));
  assert.deepEqual(p.flags.subjects, ['지방세·사용료·수수료']);
  // 불확실함을 말하는 앞 절은 당부와 함께 남는다 (지난 커밋 동작 유지)
  assert.match(dropNegated('위임 범위가 명확하지 않음 — 확인 필요'), /위임 범위가 명확하지 않음/);
  assert.match(dropNegated('지원 근거를 마련하였으나 예산 확보는 확인되지 않았음, 담당자 확인 필요.'), /예산 확보는 확인되지 않았음/);
  // 동사 “-고”·“-면”은 그대로 나눈다
  assert.equal(dropNegated('보조금을 살펴보고 과태료는 두지 않았음.'), '보조금을 살펴보고');
  assert.equal(dropNegated('감면 대상이 늘면, 과태료는 두지 않았음.'), '감면 대상이 늘면');
});

test('절차: 조문 본문은 부정문을 빼지 않는다 — “과태료를 부과하지 아니한다”가 있는 과태료 조도 단계가 나온다', () => {
  const p = procedureFor({ kind: '조례', mode: 'enact', text: '제10조(과태료) ① 제6조를 위반한 자에게는 10만원 이하의 과태료를 부과한다. ② 다만, 경미한 경우에는 과태료를 부과하지 아니한다.', summary: '과태료는 두지 않았음.' });
  assert.equal(step(p, 'fine').need, 'check');
  assert.ok(ids(p).includes('regulation'));
});

test('절차: 기관 절차 빈 서식(_빈서식.json) — 대전 파일과 같은 칸, 기관으로는 읽지 않음', async () => {
  const { loadOrgProcedure, defaultOrgProcedure } = await import('../src/procedure/org-rules.js');
  const read = (n) => JSON.parse(fs.readFileSync(new URL(`../config/procedure/${n}.json`, import.meta.url), 'utf8'));
  const blank = read('_빈서식');
  const dj = read('대전광역시');
  const keys = (o) => Object.keys(o).sort();
  assert.deepEqual(keys(blank), keys(dj));
  assert.equal(Object.keys(blank)[0], 'note'); // 설명은 맨 위
  assert.deepEqual(blank.stages.map((s) => s.id), dj.stages.map((s) => s.id));
  blank.stages.forEach((s, i) => assert.deepEqual(keys(s), keys(dj.stages[i])));
  assert.deepEqual(keys(blank.approval), keys(dj.approval));
  assert.deepEqual(keys(blank.schedule), keys(dj.schedule));
  assert.deepEqual(keys(blank.schedule.rows[0]), keys(dj.schedule.rows[0]));
  // '_'로 시작하는 파일은 기관이 아니다 — 그 이름을 기관으로 물어도 없음
  assert.equal(loadOrgProcedure('_빈서식'), null);
  assert.equal(defaultOrgProcedure('_빈서식'), null);
  // 기관 이름에 경로 글자가 섞여도 폴더 밖 파일을 읽지 않는다
  assert.equal(defaultOrgProcedure('../procedure/대전광역시'), null);
  assert.equal(defaultOrgProcedure('a/b'), null);
  assert.match(defaultOrgProcedure('대전광역시').source, /대전광역시 법무담당관/);
});

test('절차 낱말 규칙: 100자를 넘는 「제명」 안의 “허가·정지 처분”도 조문의 규제로 세지 않는다 (검토 남은 일 — 낫표 가림 160자)', () => {
  const longTitle = `「${'가'.repeat(60)} 허가 및 영업정지 처분의 ${'나'.repeat(50)}에 관한 특별법」`;
  assert.ok(longTitle.length > 100 && longTitle.length < 160);
  const a = procedureFor({ kind: '조례', mode: 'amend', text: `${longTitle} 제3조에 따른 교육을 지원한다.` });
  const b = procedureFor({ kind: '조례', mode: 'amend', text: '「짧은 허가 및 영업정지 처분에 관한 특별법」 제3조에 따른 교육을 지원한다.' });
  assert.deepEqual(a.steps.map((s) => [s.id, s.need]), b.steps.map((s) => [s.id, s.need]));
  // 닫는 낫표가 빠진 채 줄을 넘는 인용은 여전히 가리지 않는다 (다음 줄의 과태료 조문을 삼키지 않게)
  const c = procedureFor({ kind: '조례', mode: 'amend', text: '「도로법 에 따른 점용.\n제4조를 위반한 자에게는 100만원 이하의 과태료를 부과한다.」' });
  assert.ok(c.steps.some((s) => ['fine', 'regulation'].includes(s.id) && s.need !== 'skip'));
  // 긴 제명을 가리기 전(100자)에는 a에 규제 단계가 생겼다 — 지금은 b와 같이 없다
  assert.ok(!a.steps.some((s) => s.id === 'regulation'));
});

test('절차: 제출일을 정한 심의회(충청북도 — 개회일 3일 전까지 법무혁신담당관에게 제출)는 그 기한을 안내 (25차 1-3)', async () => {
  process.env.LAW_OFFLINE = '1';
  const { findLocalRules } = await import('../src/procedure/local-rules.js');
  const local = await findLocalRules('충청북도');
  assert.equal(local.council.facts.submitDays, 3);
  assert.equal(local.council.facts.submitTo, '법무혁신담당관');
  const p = procedureFor({ kind: '조례', mode: 'amend', org: '충청북도', text: '사용료를 감경할 수 있다.', local });
  assert.match(step(p, 'council').why, /정례회의는 매월 1회 열리며, 의안은 심의회 개회일 3일 전까지 법무혁신담당관에게 제출합니다\./);
  assert.doesNotMatch(step(p, 'council').why, /그보다 앞서/);
});

test('절차: 심의회 규정이 제출 기한과 배부 기한을 둘 다 두면 제출 기한을 먼저 안내 (26차 2-1·2-2)', async () => {
  process.env.LAW_OFFLINE = '1';
  const { findLocalRules } = await import('../src/procedure/local-rules.js');
  const local = await findLocalRules('충청북도');
  local.council = { ...local.council, facts: { ...local.council.facts, submitDays: 5, submitTo: '법무담당관', distDays: 3 } };
  const p = procedureFor({ kind: '조례', mode: 'amend', org: '충청북도', text: '사용료를 감경할 수 있다.', local });
  assert.match(step(p, 'council').why, /개회일 5일 전까지 법무담당관에게 제출합니다\. 위원에게는 회의 3일 전까지 배부됩니다\./);
  assert.doesNotMatch(step(p, 'council').why, /그보다 앞서/);
});

test('절차(개정): “과태료는 시장이 부과ㆍ징수한다” 조를 지우는 것은 제재를 없애는 삭제 — 같은 조의 “불구하고”로 강화로 보지 않는다 (검토 남은 일, 11. 26.)', () => {
  const st = structureOrdinance({ name: '대전광역시 시험 조례', org: '대전광역시', articles: [
    { jo: 20, text: '제20조(과태료) 제5조를 위반한 자에게는 100만원 이하의 과태료를 부과한다.' },
    { jo: 21, text: '제21조(과태료의 부과ㆍ징수) ① 제20조에 따른 과태료는 시장이 부과ㆍ징수한다. ② 제1항에도 불구하고 시장은 위반 정도를 고려하여 그 금액을 줄일 수 있다.' },
    { jo: 22, text: '제22조(과태료의 감경) 시장은 제20조에도 불구하고 다음 각 호의 경우 과태료를 감경한다. 1. 처음 위반한 경우' },
  ] });
  const del = (target) => amendTargetText(st, validateEdits(st, [{ type: 'delete', target }]).ok);
  assert.equal(del('제21조'), '', '부과ㆍ징수 조 삭제');
  assert.equal(del('제20조'), '', '부과 조 삭제');
  assert.match(del('제22조'), /감경/, '감경 조 삭제는 제재 강화 — 대상 글로 넘긴다');
});

test('시의회 회기 일정: 열리지 않은 회기마다 단계별 ‘의회 ○일 전’ 마감을 셈하고, 관리 화면 저장에서도 남는다(2027 회기운영 기본계획)', async () => {
  const { loadOrgProcedure, planSchedule } = await import('../src/procedure/org-rules.js');
  const { checkProcedure } = await import('../src/admin.js');
  const rules = loadOrgProcedure('대전광역시');
  const p = planSchedule(rules, '2026-12-04');
  assert.deepEqual(p.sessions.rows.map((r) => r.name), ['제301회 임시회', '제302회 임시회', '제303회 제1차 정례회', '제304회 임시회', '제305회 임시회', '제306회 제2차 정례회']);
  const s303 = p.sessions.rows[2];
  assert.equal(s303.steps[0].due, '2027-02-11', '6. 1.의 110일 전');
  assert.equal(s303.steps[0].passed, false);
  assert.equal(p.sessions.rows[0].steps[0].passed, true, '제301회 사전심사 마감은 지남');
  assert.equal(p.sessions.next.name, '제303회 제1차 정례회', '사전심사부터 맞출 수 있는 가장 이른 회기');
  assert.match(p.sessions.rows[0].submit, /57부.*1\. 8\./);
  const saved = checkProcedure(rules, '대전광역시');
  assert.deepEqual(saved.errors, []);
  assert.equal(saved.value.schedule.sessions.rows.length, 6);
  const bad = checkProcedure({ ...rules, schedule: { ...rules.schedule, sessions: { rows: [{ name: '가', start: '2027/01/01' }] } } }, '대전광역시');
  assert.ok(bad.errors.some((e) => /회기 1번째 줄/.test(e)));
});

// 2026. 12. 11. 중구 효문화마을 조례: 구민 요금 대상을 넓히면 사용료 수입이 준다 — 비용추계를 ‘해당 없음’으로 두지 않는다
// 근거: 대전광역시 중구 의안의 비용추계에 관한 조례 제2조제1호(비용 = 세출 순증가액 또는 세입 순감소액), 제3조제2항(미첨부 사유서)
test('절차: 사용료를 덜 받게 되는 개정(구민 요금 대상 확대, 인하)은 비용추계 확인, 인상은 아님', () => {
  const text = '2의2. 뿌리공원에 성씨 조형물을 설치한 문중의 회원';
  for (const summary of ['구민 요금 적용 대상에 문중의 회원을 추가', '시설 사용료를 낮춘다', '대관료 할인 대상을 늘린다']) {
    const c = step(procedureFor({ kind: '조례', mode: 'amend', text, summary }), 'cost');
    assert.equal(c.need, 'check', summary);
    assert.match(c.why, /세입이 줄 수 있는.*미첨부 사유서/, summary);
  }
  assert.equal(step(procedureFor({ kind: '조례', mode: 'amend', text: '70퍼센트', summary: '수수료를 인상' }), 'cost').need, 'skip');
});

test('절차 단계 없이 회기 일정만 받은 기관(대전 중구)은 회기 표만 — 마감은 지어내지 않는다(2026. 12. 14.)', async () => {
  const { loadOrgProcedure } = await import('../src/procedure/org-rules.js');
  const { procedureSection } = await import('../src/report/procedure-html.js');
  const p = procedureFor({ kind: '조례', mode: 'amend', org: '대전광역시 중구', text: '제1조', orgRules: loadOrgProcedure('대전광역시 중구'), today: '2026-12-14' });
  assert.equal(p.orgSource, null); // 단계는 일반 절차 그대로
  assert.equal(p.schedule.sessions.rows.length, 6);
  const html = procedureSection(p);
  assert.match(html, /의회 회기 일정/);
  assert.match(html, /제278회 임시회/);
  assert.doesNotMatch(html, /시의회 회기별 마감/);
});
