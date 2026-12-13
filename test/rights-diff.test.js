import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

// 실제 작업 트리와 전국 자료를 건드리지 않고 판을 푸는 과정부터 명령 출력까지 확인한다.
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'rights-fixture-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (cmd, ...args) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
  const git = (...args) => run('git', ...args);
  const write = (file, data) => writeFileSync(join(cwd, file), data);
  for (const dir of ['scripts', 'src/checkup', 'config', 'snapshot']) mkdirSync(join(cwd, dir), { recursive: true });
  copyFileSync(new URL('../scripts/rights-diff.mjs', import.meta.url), join(cwd, 'scripts/rights-diff.mjs'));
  write('package.json', '{"type":"module"}');
  git('init', '-q');
  write('src/checkup/rights-basis.js', `
    import { readFileSync } from 'node:fs';
    const table = JSON.parse(readFileSync(new URL('../../config/rights-basis.json', import.meta.url)));
    export function manualBasis(g, { money, allText }) {
      if (money && allText.includes('가상법') && g.title === '시험') return table;
    }
  `);
  function version(staff, id) {
    write('src/checkup/rights.js', `
      export function limitsIn(text, { ordName }) {
        if (ordName !== '가상 조례') return [];
        if (text === '순서') return ${staff ? "[{type:'b'}, {type:'a'}]" : "[{type:'a'}, {type:'b'}]"};
        return text.startsWith('의무') ? [{type:'duty', staff:${staff}}] : [];
      }
    `);
    write('config/rights-basis.json', JSON.stringify({ id }));
    git('add', 'src', 'config');
    git('-c', 'user.name=시험', '-c', 'user.email=test@example.invalid', 'commit', '-qm', '가짜 규칙 ' + id);
    return git('rev-parse', 'HEAD');
  }
  const base = version(false, '첫판'), head = version(true, '둘째판');
  const item = (text, tier, cite = '의무') => ({ text, where: '제1조', title: '시험', laws: ['가상법'], tier, cite });
  const items = [
    ...Array.from({ length: 6 }, (_, i) => item('의무' + i + '가'.repeat(130), 1)),
    item('순서', 1), item('의무와 과태료', 2),
    { ...item('벌칙', 3, '금전 제재'), basisKind: 'manual' },
    { ...item('과태료', 1), laws: ['다른법'] },
  ];
  const rights = [{ ordinance: { name: '가상 조례' }, items }];
  write('snapshot/stats.json.gz', gzipSync(JSON.stringify({ results: [{ rights }, { rights: [] }] })));
  const compare = (...args) => run(process.execPath, 'scripts/rights-diff.mjs', '--base', base, ...args);
  return { base, head, compare, cwd, write };
}

test('두 판의 차이를 원래 단과 근거 종류별로 묶고 예시 5개와 전체 문장을 구분한다', t => {
  const { compare, head, cwd } = fixture(t);
  const output = compare('--head', head, '--out', '변경.jsonl');
  assert.match(output, /비교 10건 \/ 달라짐 8건 \/ 묶음 3개/);
  assert.match(output, /1단\t없음\t6\t제한 duty:resident → duty:staff/);
  assert.match(output, /2단\t없음\t1\t제한 duty:resident → duty:staff \/ 근거 첫판 → 둘째판/);
  assert.match(output, /3단\tmanual\t1\t근거 첫판 → 둘째판/);
  assert.equal(output.split('\n').filter(s => s.startsWith('- 가상 조례 제1조 [시험] 의무')).length, 6);
  assert.ok(output.includes('의무0' + '가'.repeat(117)));
  assert.ok(!output.includes('가'.repeat(118)) && !output.includes('의무5'));
  const rows = readFileSync(join(cwd, '변경.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(rows.length, 8);
  assert.equal(rows[5].text, '의무5' + '가'.repeat(130));
  assert.equal(rows[7].head.basisId, '둘째판');
});

test('같은 판은 차이가 없고 기본 비교 대상은 커밋하지 않은 작업 트리다', t => {
  const { base, compare, write } = fixture(t);
  assert.match(compare('--head', base), /비교 10건 \/ 달라짐 0건 \/ 묶음 0개/);
  write('config/rights-basis.json', '{"id":"작업중"}');
  const result = compare('--only', 't1,t2');
  assert.match(result, /비교 9건 \/ 달라짐 7건 \/ 묶음 2개/);
  assert.match(result, /근거 첫판 → 작업중/);
  assert.doesNotMatch(result, /3단/);
  assert.throws(() => compare('--only', 't9'), /--only/);
});
