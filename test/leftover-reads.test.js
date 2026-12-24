// 남은 의심점(2026. 12. 23.) — 한 조 안에서만 쓰는 약칭, 띄어 쓴 조 번호, 잘린 별표 알림
import test from 'node:test';
import assert from 'node:assert/strict';
import { definitions } from '../src/ordinance/xref.js';
import { lawAbbrs } from '../src/enact/check.js';
import { collectReferences } from '../src/enact/reference.js';
import { annexesCut } from '../src/ordinance/annex.js';

test('“(이하 이 조에서 “X”라 한다)”도 약칭 정의로 읽는다', () => {
  assert.deepEqual(definitions('공개 공간(이하 이 조에서 “공개공지등”이라 한다)을 확보한다').map((d) => d.term), ['공개공지등']);
  assert.equal(lawAbbrs('「박물관 및 미술관 진흥법 시행규칙」(이하 이 조에서 “규칙”이라 한다) 제4조의2').get('규칙'), '박물관 및 미술관 진흥법 시행규칙');
});

test('근거 법령 칸의 “제 12 조의 2”처럼 띄어 쓴 번호도 읽는다', async () => {
  const law = (name) => ({ name, articles: [5, 12, 13].map((n) => ({ label: `제${n}조`, title: '', text: '글' })).concat({ label: '제12조의2', title: '', text: '글' }) });
  const asked = async (spec) => (await collectReferences({ name: '대전광역시 시험 조례', laws: [spec], regions: [], lookups: { getLaw: async (n) => law(n), searchOrdinanceByTitle: async () => [], getOrdinance: async () => null } })).laws.map((l) => [l.name, l.provisions.filter((p) => p.asked).map((p) => p.label).join()]);
  assert.deepEqual(await asked('가나법 제 12 조의 2'), [['가나법', '제12조의2']]);
  assert.deepEqual(await asked('「가나법」 제 5 조, 제 13조 제 2 항'), [['가나법', '제5조,제13조']]);
  assert.deepEqual(await asked('가나법 제 5 조 및 다라법 제 13 조'), [['가나법', '제5조'], ['다라법', '제13조']]);
});

test('별표가 길어 AI에게 잘려 보이는지 안다 — 고칠 란을 적어 좁혀지면 잘리지 않는다', () => {
  const rows = [['구분', '금액'], ...Array.from({ length: 400 }, (_, i) => [`시설${i}호실`, `${i}000원`])];
  const a = [{ label: '별표 1', title: '사용료', tables: [rows], paras: [] }];
  assert.equal(annexesCut(a, '별표 1의 사용료를 올려 줘'), true);
  assert.equal(annexesCut(a, '별표 1의 시설399호실 금액을 올려 줘'), false);
  assert.equal(annexesCut([], '별표'), false);
});
