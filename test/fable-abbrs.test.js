// 페이블 검토 — 약칭ㆍ부칙ㆍ반각 낫표 인용, 재위임 짝짓기, 의무 문장의 주어 (2026. 12. 22.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { lawAbbrs, externalCite, checkEnactment } from '../src/enact/check.js';
import { maskExternal, internalCites, definitions } from '../src/ordinance/xref.js';
import { selfCheck } from '../src/enact/selfcheck.js';

const AT = { jo: 23, joSub: 0, hang: 1, ho: 0, hoSub: 0, mok: 0 };
const cites = (t) => internalCites(maskExternal(t, externalCite(lawAbbrs(t))), AT).length;

test('약칭: 반각 낫표, 뒤집힌 따옴표, 낫표 없이 쓴 법도 읽는다', () => {
  assert.equal(lawAbbrs('｢주택법｣(이하 “법”이라 한다)').get('법'), '주택법');
  assert.equal(lawAbbrs('「주택법」(이하 ”법“이라 한다)').get('법'), '주택법');
  const m = lawAbbrs('건축법(이하 "법"이라 한다), 같은 법 시행령(이하 "영"이라 한다)');
  assert.deepEqual([m.get('법'), m.get('영')], ['건축법', '건축법 시행령']);
  assert.equal(definitions('시장(이하 ”시장“이라 한다. 이하 같다)')[0]?.term, '시장');
});

test('법령 부칙의 조와 반각 낫표로 인용한 조는 이 조례의 조가 아니다', () => {
  assert.equal(cites('영 부칙 제13조제1항에 따라'), 0);
  assert.equal(cites('폐지법률 부칙 제3조에 따라'), 0);
  assert.equal(cites('｢문화기본법｣ 제5조제4항에 따른'), 0);
  assert.equal(cites('제5조에 따른'), 1);
});

const P = (label, text) => ({ label, title: '', text, delegation: [text] });
const three = (title, text, prov) => selfCheck({ title: '대전광역시 관광진흥조례', articles: [{ jo: 7, title, text }] }, { home: '대전광역시', existing: true, laws: [{ name: '관광진흥법', provisions: prov }] }).items.find((x) => x.no === '3').found;

test('재위임: 글자만 닮은 위임 조항은 참고로, 인용한 조항이 있으면 그 조항을 댄다', () => {
  const grant = P('제76조', '② 지방자치단체는 관광사업자 단체 또는 관광사업자에게 조례로 정하는 바에 따라 보조금을 지급할 수 있다.');
  assert.ok(three('관광안내소', '관광안내소의 명칭과 위치는 시장이 정한다.', [grant]).every((f) => f.lv === 3));
  const a = P('제2조', '1. 그 밖에 전문관리인의 선정 및 등록에 필요한 사항은 조례로 정한다.'), b = P('제41조', '⑤ 전문관리인의 선정 및 등록에 필요한 사항은 조례로 정한다.');
  assert.match(three('선정', '「관광진흥법」 제41조에 따른 전문관리인의 선정 및 등록에 필요한 사항은 규칙으로 정한다.', [a, b])[0].detail, /제41조/);
});

const titles = async (text) => (await checkEnactment({ title: '대전광역시 시험 조례', articles: [{ jo: 1, title: '목적', text: '이 조례는 시험을 목적으로 한다.' }, { jo: 2, title: '내용', text }], addenda: [] }, { laws: [], similar: [], home: '대전광역시' }, { verifyCitations: false })).issues.map((i) => `${i.level} ${i.title}`).join('\n');

test('의무를 진 쪽이 위원회나 당직자면 주민의 의무가 아니다', async () => {
  assert.doesNotMatch(await titles('당사자는 위원회에 기피 신청을 할 수 있고, 위원회는 의결로 기피 여부를 결정하여야 한다.'), /주민 등에게/);
  assert.doesNotMatch(await titles('당직근무자는 근무 시작 30분 전에 신고하여야 한다.'), /주민 등에게/);
  assert.doesNotMatch(await titles('당직 및 비상근무자는 근무 상황을 기록하여야 한다.'), /주민 등에게/);
  assert.match(await titles('이용자는 신청을 할 수 있으며, 사용료를 미리 납부하여야 한다.'), /주민 등에게/);
});

test('과징금: 재원이나 사유로 든 말은 확인, 매기는 문장은 오류', async () => {
  assert.match(await titles('기금은 배출부과금ㆍ과징금의 징수교부금으로 조성한다.'), /warn 과징금/);
  assert.match(await titles('시장은 위반한 자에게 과징금을 부과할 수 있다.'), /error 과징금/);
});
