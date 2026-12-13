// 저장본에 실린 문장만 두 판에 넣어 본다. 조례 전문으로 검진을 다시 돌리지는 않는다.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('../', import.meta.url));
const usage = 'node scripts/rights-diff.mjs --base <기준 판> [--head <비교 판>] [--out <새 파일>] [--only t1,t2]';

async function loadRules(ref, dir) {
  let folder = root;
  if (ref !== undefined) {
    // 판 이름을 먼저 커밋 번호로 확정해 판 이름이 명령 옵션으로 해석되지 않게 한다.
    const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' });
    const sha = git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').trim();
    folder = mkdtempSync(join(dir, '판-'));
    const archive = folder + '.tar';
    git('archive', '--format=tar', '--output=' + archive, sha, '--', 'src/', 'config/rights-basis.json');
    // 윈도에서 Git의 tar는 'C:'를 원격 주소로 읽으므로 드라이브 문자 없는 상대 경로로 푼다.
    execFileSync('tar', ['-xf', '../' + basename(archive)], { cwd: folder });
    // 각 판의 상대 경로와 근거 표 캐시가 섞이지 않도록 별도 모듈로 읽는다.
    writeFileSync(join(folder, 'package.json'), '{"type":"module"}');
  }
  const moduleAt = name => import(pathToFileURL(join(folder, 'src/checkup', name)).href);
  const { limitsIn, anyoneConcrete } = await moduleAt('rights.js');
  const { manualBasis } = await moduleAt('rights-basis.js');
  return (item, ordName) => {
    const { text, title, cite = '', laws = [] } = item;
    const hits = limitsIn(text, { ordName });
    const signature = hits.map(h => h.type + ':' + (h.staff ? 'staff' : 'resident')).sort();
    // 저장본에는 전문이 없어 인용 법령 목록과 해당 문장까지만 제공한다.
    const basis = manualBasis({ title, sentences: [text] }, {
      ordName, allText: laws.map(n => '「' + n + '」').join(' '), artText: text,
      money: /과태료/.test(text) || /금전\s*제재|과태료/.test(cite),
      anyone: anyoneConcrete?.(hits, text) ?? false,
    });
    return { signature, basisId: basis?.id ?? null };
  };
}

function compare(stats, before, after, tiers) {
  const groups = new Map();
  const changes = [];
  let total = 0;
  for (const result of stats.results) {
    for (const { ordinance, items } of result.rights ?? []) {
      const ordName = ordinance.name;
      for (const item of items) {
        const tier = item.tier ?? (item.verdict === 'sure' ? 1 : 2);
        if (tiers && !tiers.has('t' + tier)) continue;
        total++;
        const base = before(item, ordName), head = after(item, ordName);
        const diff = [];
        const a = base.signature.join(','), b = head.signature.join(',');
        if (a !== b) diff.push('제한 ' + (a || '없음') + ' → ' + (b || '없음'));
        if (base.basisId !== head.basisId) diff.push('근거 ' + (base.basisId ?? '없음') + ' → ' + (head.basisId ?? '없음'));
        if (!diff.length) continue;
        const basisKind = item.basisKind ?? '';
        const change = diff.join(' / ');
        const key = JSON.stringify([tier, basisKind, change]);
        if (!groups.has(key)) groups.set(key, { tier, basisKind, change, count: 0, examples: [] });
        const group = groups.get(key);
        const row = { org: result.home?.org, ordName, where: item.where, title: item.title ?? '',
          text: item.text, tier, basisKind, change, base, head };
        changes.push(row);
        group.count++;
        if (group.examples.length < 5) group.examples.push(row);
      }
    }
  }
  return { total, changes, groups: [...groups.values()].sort((a, b) => b.count - a.count) };
}

function report({ total, changes, groups }) {
  const lines = [`비교 ${total}건 / 달라짐 ${changes.length}건 / 묶음 ${groups.length}개`];
  if (!groups.length) return lines[0];
  lines.push('번호\t원래 단\t근거 종류\t건수\t바뀐 꼴');
  groups.forEach((g, i) => lines.push([i + 1, g.tier + '단', g.basisKind || '없음', g.count, g.change].join('\t')));
  groups.forEach((g, i) => {
    lines.push('\n' + (i + 1) + '번 묶음 예시');
    for (const r of g.examples) {
      const start = [...r.text].slice(0, 120).join('').replace(/\s+/g, ' ');
      lines.push(`- ${r.ordName} ${r.where} [${r.title}] ${start}`);
    }
  });
  return lines.join('\n');
}

async function main() {
  const string = { type: 'string' };
  const { values: { base, head, only, out, help } } = parseArgs({
    options: { base: string, head: string, only: string, out: string, help: { type: 'boolean' } },
  });
  if (help) return console.log(usage);
  if (!base || head === '' || out === '') throw new Error(usage);
  const tiers = only === undefined ? null : new Set(only.split(','));
  if (tiers && [...tiers].some(x => !/^t[123]$/.test(x))) throw new Error('--only에는 t1,t2,t3 중에서 골라 쓰세요.');
  const dir = mkdtempSync(join(tmpdir(), 'rights-diff-'));
  try {
    const before = await loadRules(base, dir);
    const after = await loadRules(head, dir);
    const stats = JSON.parse(gunzipSync(readFileSync(join(root, 'snapshot/stats.json.gz'))));
    const result = compare(stats, before, after, tiers);
    if (out) writeFileSync(resolve(out), result.changes.map(row => JSON.stringify(row) + '\n').join(''), { flag: 'wx' });
    console.log(`기준 ${base} / 비교 ${head ?? '작업 트리'} (저장된 문장 기준)`);
    console.log(report(result));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error('비교 실패 — ' + (error.code === 'EEXIST' ? '결과 파일이 이미 있습니다. 새 파일명을 쓰세요.' : error.message));
  process.exitCode = 1;
});
