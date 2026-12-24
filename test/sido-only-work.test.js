// 시ㆍ군ㆍ구에 잘못 붙던 위임 공백 — 소방ㆍ교육은 시ㆍ도 사무, 행정기구 조례가 이미 정한 기구 설치(2026. 12. 24.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { sidoOnlyWork, orgSetupCovered } from '../src/checkup/index.js';

const gu = { level: 'sigungu', org: '강원특별자치도 삼척시' }, sido = { level: 'sido', org: '대전광역시' };
const fire = '② 제1항에 따른 과태료는 조례로 정하는 바에 따라 관할 소방본부장 또는 소방서장이 부과ㆍ징수한다.';
const edu = '①제36조의 규정에 따른 특별부과금은 특별한 재정수요가 있는 때에 조례로 정하는 바에 따라 부과ㆍ징수한다.';

test('소방본부장ㆍ소방서장만 맡는 일과 교육ㆍ학예 사무는 시ㆍ군ㆍ구 몫이 아니다', () => {
  assert.equal(sidoOnlyWork('소방기본법', fire, gu), true);
  assert.equal(sidoOnlyWork('소방기본법', fire, sido), false);
  assert.equal(sidoOnlyWork('소방기본법', fire, { level: 'sigungu', org: '경상남도 창원시' }), false, '창원시는 소방본부를 직접 둔다');
  assert.equal(sidoOnlyWork('재난 및 안전관리 기본법', '시장ㆍ군수ㆍ구청장 또는 소방서장은 조례로 정하는 바에 따라 지원한다.', gu), false);
  assert.equal(sidoOnlyWork('지방교육자치에 관한 법률', edu, gu), true);
  assert.equal(sidoOnlyWork('지방교육자치에 관한 법률', edu, sido), false);
});

test('행정기구 조례와 규칙: 실제로 국ㆍ과를 두거나 사무를 나눈 조문이 있을 때만 정한 것으로 본다', () => {
  const law = '지방자치단체의 행정기구와 정원기준 등에 관한 규정';
  const set = { jo: 13, joSub: 0, sentence: '① 시ㆍ군ㆍ구 본청의 실ㆍ국이나 과ㆍ담당관의 설치에 관한 사항은 해당 지방자치단체의 조례로 정하되, 자체감사기구를 두어야 한다.' };
  const work = { jo: 13, joSub: 0, sentence: '② 시ㆍ군ㆍ구 본청의 실장ㆍ국장의 직급과 실ㆍ과ㆍ담당관의 사무분장 등에 관한 사항은 해당 지방자치단체의 규칙으로 정한다.' };
  const o = { name: '삼척시 행정기구 및 정원 조례', texts: ['국의설치시의행정사무를분장하기위하여행정복지국,경제산업국을둔다.'] };
  const rule = { name: '삼척시 행정기구 및 정원 조례 시행규칙', texts: ['사무분장각과의분장사무는별표와같다.'] };
  assert.equal(orgSetupCovered(law, set, [o]), true);
  assert.equal(orgSetupCovered(law, work, [o]), false, '사무분장은 규칙이 있어야 한다');
  assert.equal(orgSetupCovered(law, work, [o, rule]), true);
  assert.equal(orgSetupCovered(law, set, [{ ...o, texts: ['목적이조례는행정기구에관한사항을정한다.'] }]), false, '이름만 같고 두는 조문이 없으면 공백으로 남긴다');
  assert.equal(orgSetupCovered(law, set, [{ ...o, name: '삼척시의회 행정기구 설치 조례' }]), false);
  assert.equal(orgSetupCovered(law, { jo: 8, joSub: 0, sentence: '④ 한시기구의 존속기한은 조례로 정한다.' }, [o]), false);
});
