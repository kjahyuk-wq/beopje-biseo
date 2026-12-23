// 위임 공백ㆍ제정안 점검ㆍ자가진단ㆍ공고ㆍMCP — 2026. 12. 22. 되짚어 찾은 결함
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveHome } from '../src/home.js';
import { delegations } from '../src/checkup/index.js';
import { checkEnactment, otherUnit } from '../src/enact/check.js';
import { selfCheck } from '../src/enact/selfcheck.js';
import { scrub, scrubReply } from '../src/mcp/http.js';
import { billCover } from '../src/hwpx/amend-doc.js';
import { bulkDoc } from '../src/checkup/bulk.js';
import { str } from '../src/mcp/common.js';

const art = (jo, title, text) => ({ jo, joSub: 0, label: `제${jo}조`, title, text: `제${jo}조(${title})\n${text}` });
const opt = (org, a) => delegations({ name: '시험생활법', articles: [a] }, resolveHome(org)).map((d) => !!d.optional);

test('위임 공백 — 법이 우리 단위에 “둔다”고 한 기관은 임의 기관과 한 문장에 묶여도 의무', () => {
  const a = art(11, '지역위원회', '① 지역별 안전관리에 관한 사항을 심의하기 위하여 시ㆍ도지사 소속으로 시ㆍ도 안전관리위원회(이하 “시ㆍ도위원회”라 한다)를 두고, 시장ㆍ군수ㆍ구청장 소속으로 시ㆍ군ㆍ구 안전관리위원회(이하 “시ㆍ군ㆍ구위원회”라 한다)를 둔다.\n② 시ㆍ도위원회와 시ㆍ군ㆍ구위원회(이하 “지역위원회”라 한다)의 회의에 부칠 의안을 검토하기 위하여 지역위원회에 안전정책실무조정위원회를 둘 수 있다.\n③ 지역위원회 및 제2항에 따른 안전정책실무조정위원회의 구성과 운영에 필요한 사항은 해당 지방자치단체의 조례로 정한다.');
  assert.deepEqual(opt('대전광역시', a), [false]);
  // 시ㆍ도는 “두어야 하고”, 시ㆍ군ㆍ구는 “둘 수 있다”
  const b = art(12, '재난방송협의회', '① 지역 차원의 재난방송을 위하여 시ㆍ도위원회에 시ㆍ도 재난방송협의회를 두어야 하고, 필요한 경우 시ㆍ군ㆍ구위원회에 시ㆍ군ㆍ구 재난방송협의회를 둘 수 있다.\n② 시ㆍ도 재난방송협의회와 시ㆍ군ㆍ구 재난방송협의회의 구성 및 운영에 필요한 사항은 해당 지방자치단체의 조례로 정한다.');
  assert.deepEqual(opt('대전광역시', b), [false]);
  assert.deepEqual(opt('대전광역시 유성구', b), [true]);
  // 중앙행정기관에 두는 것은 우리 의무가 아니다
  const c = art(32, '기획단', '① 사업의 지도를 위하여 국토교통부에 생활조사기획단을 둔다.\n② 시ㆍ도에 생활조사지원단을, 지적소관청에 생활조사추진단을 둘 수 있다.\n③ 제1항에 따른 생활조사기획단의 운영에 필요한 사항은 대통령령으로, 제2항에 따른 생활조사지원단과 생활조사추진단의 조직과 운영에 필요한 사항은 해당 지방자치단체의 조례로 정한다.');
  assert.deepEqual(opt('대전광역시', c), [true]);
});
test('위임 공백 — “시ㆍ도의 경우”는 조건이 아니고, “이 경우 …”는 앞 문장이 “할 수 있다”면 임의', () => {
  assert.deepEqual(opt('대전광역시', art(83, '검사위원의 선임', '① 검사위원의 수는 시ㆍ도의 경우 7명 이상, 시ㆍ군 및 자치구의 경우 3명 이상으로 하며, 그 수ㆍ선임방법에 필요한 사항은 해당 지방자치단체의 조례로 정한다.')), [false]);
  assert.deepEqual(opt('대전광역시', art(50, '재정 지원', '② 시ㆍ도는 여객자동차 운수사업자에게 필요한 자금의 일부를 보조하거나 융자할 수 있다. 이 경우 보조 또는 융자의 대상 및 방법에 필요한 사항은 해당 시ㆍ도의 조례로 정한다.')), [true]);
});
test('위임 공백 — 세종ㆍ제주는 시ㆍ도지사의 의무를 진다', () => {
  const a = art(28, '생활모델링기금의 조성', '① 시ㆍ도지사는 생활모델링기금을 설치하여야 하고, 시장ㆍ군수ㆍ구청장은 생활모델링기금을 설치할 수 있다.\n② 생활모델링기금의 운용 및 관리에 필요한 사항은 해당 지방자치단체의 조례로 정한다.');
  for (const o of ['대전광역시', '세종특별자치시', '제주특별자치도']) assert.deepEqual(opt(o, a), [false], o);
  assert.deepEqual(opt('대전광역시 유성구', a), [true]);
});

const P = { title: '목적', text: '이 조례는 시험 지원에 필요한 사항을 규정함을 목적으로 한다.' };
const T = { title: '지원', text: '① 시장은 지원할 수 있다.\n② 지원 절차는 규칙으로 정한다.\n③ 지원 대상은 위원회가 정한다.' };
const check = async (title, text, addenda = ['이 조례는 공포한 날부터 시행한다.']) => (await checkEnactment(
  { title: '대전광역시 시험 지원 조례', kind: '제정', articles: [P, T, { title, text }].map((a, i) => ({ jo: i + 1, joSub: 0, basis: [], ...a })), addenda, annexes: [], forms: [], reason: '', mainPoints: [], notes: '' },
  { home: '대전광역시', laws: [], similar: [], warnings: [] }, { verifyCitations: false })).issues;
const has = (is, level, re) => is.some((x) => x.level === level && re.test(x.title));

test('제정안 — 형벌ㆍ과징금을 사유로 든 문장은 오류가 아니고, 구류ㆍ과료도 형벌', async () => {
  for (const t of ['시장은 지방세, 과태료, 벌금 등을 체납한 자를 지원 대상에서 제외할 수 있다.', '시장은 포상 대상자가 벌금 이상의 형이 확정된 경우 포상을 취소할 수 있다.', '시장은 과징금 또는 이행강제금을 체납하고 있는 자를 제외할 수 있다.']) assert.ok(!(await check('지원 제외', t)).some((x) => x.level === 'error'), t);
  assert.ok(has(await check('제재', '제2조를 위반한 자는 구류 또는 과료에 처한다.'), 'error', /형벌/));
  assert.ok(has(await check('제재', '제2조를 위반한 자는 1년 이하의 징역 또는 1천만원 이하의 벌금에 처한다.'), 'error', /형벌/));
});
test('제정안 — 「지방자치법」 제34조를 들어도 1천만원 초과 과태료는 오류', async () => {
  assert.ok(has(await check('과태료', '제2조를 위반한 자에게는 「지방자치법」 제34조에 따라 3천만원 이하의 과태료를 부과한다.'), 'error', /1천만원 이하/));
});
test('제정안 — 주민의 의무ㆍ제한을 여러 주어에서 본다', async () => {
  for (const t of ['시설을 이용하는 사람은 관리자의 안내에 따라야 한다.', '도민은 도의 시책에 협력하여야 한다.', '관리주체는 안전점검을 실시하여야 한다.', '소유자등은 빈집을 관리하여야 한다.', '금연구역에서는 흡연할 수 없다.', '시장은 광고물을 설치한 자에게 그 제거를 명령할 수 있다.']) assert.ok(has(await check('준수사항', t), 'warn', /주민 등에게 의무/), t);
  for (const t of ['위원으로 위촉된 사람은 청렴서약서를 제출하여야 한다.', '위원과 그 밖에 위원회의 업무에 관여하였거나 관여하고 있는 사람은 비밀을 누설해서는 아니 된다.']) assert.ok(!has(await check('위원', t), 'warn', /주민 등에게 의무/), t);
});
test('제정안 — 다른 조례와 종전 조례의 조, 앞 문장 법령의 “같은 조 제4항”', async () => {
  for (const t of ['지원 대상은 대전광역시 주민참여예산 운영 조례 제12조에 따른 위원회의 심의를 거쳐 정한다.', '시장은 「평생교육법」 제5조제1항에 따라 계획을 세운다. 이 경우 같은 조 제4항에 따른 사항을 포함한다.', '「평생교육법」 제5조제1항 후단 및 제3항에 따른다.']) assert.ok(!(await check('심의', t)).some((x) => /없는 (?:조|제\d+항)/.test(x.title)), t);
  assert.ok(!(await check('신청', '신청한다.', ['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(경과조치) 종전의 제15조에 따라 받은 허가는 이 조례에 따라 받은 것으로 본다.'])).some((x) => /부칙이 없는 조/.test(x.title)));
  assert.ok((await check('신청', '신청한다.', ['제1조(시행일) 이 조례는 공포한 날부터 시행한다.', '제2조(적용례) 제15조는 이 조례 시행 후 신청하는 자부터 적용한다.'])).some((x) => /부칙이 없는 조/.test(x.title)));
});
test('위임의 몫 — “도시ㆍ군계획조례”의 군은 단위가 아니고, 교육감과의 협의는 교육청 몫이 아니다', () => {
  const at = (l, home) => otherUnit([l], { home });
  assert.equal(at('건폐율은 도시ㆍ군계획조례로 정한다.', '대전광역시'), false);
  assert.equal(at('지방자치단체의 장은 교육감과 협의하여 조례로 정하는 바에 따라 지원할 수 있다.', '대전광역시'), false);
  assert.equal(at('시ㆍ군ㆍ구의 조례로 정한다.', '대전광역시'), true);
  assert.equal(at('교육감은 조례로 정하는 바에 따라 지원한다.', '대전광역시'), true);
});
test('자가진단 6번 — “설치ㆍ운용할 수 있다”를 잡고, 다른 단위의 의무는 우리 것으로 보지 않는다', () => {
  const run = (home, law, text) => selfCheck({ title: `${home} 시험 조례`, articles: [{ jo: 1, joSub: 0, ...P }, { jo: 2, joSub: 0, title: '설치', text }] }, { home, laws: [{ name: '시험생활법', provisions: [{ id: 'a', label: '제5조', title: '', text: law, delegation: [] }] }] }).items.find((x) => x.no === '6').answer;
  assert.equal(run('대전광역시', '① 시ㆍ도지사는 생활진흥기금을 설치하여야 한다.', '시장은 생활진흥기금을 설치ㆍ운용할 수 있다.'), 'Y');
  assert.equal(run('대전광역시', '① 시ㆍ도지사는 생활진흥기본계획을 5년마다 수립하여야 한다.', '시장은 생활진흥기본계획을 5년마다 수립할 수 있다.'), 'Y');
  const law = '② 시ㆍ도위원회에 시ㆍ도 재난방송협의회를 두어야 하고, 필요한 경우 시ㆍ군ㆍ구위원회에 시ㆍ군ㆍ구 재난방송협의회를 둘 수 있다.';
  assert.notEqual(run('대전광역시 유성구', law, '구청장은 재난방송협의회를 둘 수 있다.'), 'Y');
  assert.equal(run('대전광역시', law, '시장은 재난방송협의회를 둘 수 있다.'), 'Y');
});

test('MCP — 짧은 키나 흔한 말이 키여도 응답 틀을 깨지 않는다', () => {
  const r = { jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: 'https://www.law.go.kr/?OC=law&a=1 content' }] } };
  assert.equal(scrubReply(r, ['law']).result.content[0].text, 'https://www.law.go.kr/?OC=***&a=1 content');
  const s = scrubReply(r, ['content']);
  assert.equal(s.result.content[0].text, 'https://www.law.go.kr/?OC=***&a=1 ***');
  assert.equal(scrub('키 mykey1 거부', ['mykey1']), '키 *** 거부');
  assert.equal(scrubReply({ jsonrpc: '2.0', id: 2, error: { code: -1, message: 'mykey1' } }, ['mykey1']).error.message, '***');
  assert.equal(str('가\u0000나'), '가 나');
});
test('의안 앞장 — 공고일의 해를 따르고, 규칙안에는 비용추계서를 말하지 않는다', () => {
  assert.ok(billCover({ year: 2027 }).lines.some((l) => /제출연월일\s+2027\./.test(l)));
  assert.ok(billCover({ cost: true, regs: true }).lines.includes('나. 예산조치: 비용 수반 여부 확인'));
  assert.ok(billCover({ cost: true }).lines.includes('나. 예산조치: 비용추계서(또는 미첨부 사유서) 첨부(확인)'));
});
test('일괄개정안 — 조ㆍ호 표기만 고쳐도 이유와 주요내용이 빈칸 없이 나온다', () => {
  const row = { ordinance: { name: '대전광역시 시험 조례' }, units: ['제2조'], from: '제2조1호', to: '제2조제1호', note: '', kind: '조례', fixKind: 'joHo', n: 1 };
  const d = bulkDoc([row], '조례', resolveHome('대전광역시'));
  assert.match(d.reason, /^인용 조문의 표기가 맞지 않는 곳이 있어, /);
  assert.ok(d.mainPoints.some((p) => /^인용 조문 표기 정정/.test(p)));
});
