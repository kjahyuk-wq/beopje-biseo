// 보고서에서 다음 할 일로 바로 가는 길(2026. 12. 23.) — ‘이 조례 고치기’, 정비안 대상 표시, 알림판에서 누른 법령, 새로 생긴 것 시트. 속도 수정의 회귀도 함께
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fixPlaces } from '../src/checkup/fix.js';
import { checkupItems } from '../src/report/checkup-items.js';
import { itemHtml } from '../src/report/checkup-items-view.js';
import { renderFixReport, amendHref } from '../src/report/checkup-html.js';
import { deptRows, deptSheetXlsx } from '../src/checkup/dept-sheet.js';
import { validateAnnexEdits } from '../src/ordinance/annex.js';
import { checkEnactment } from '../src/enact/check.js';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ord = (mst, name) => ({ mst, name, kind: '조례', link: '' });
const issue = (type, o, law, label, more = {}) => ({ type, ordinance: o, law, article: { label, title: '' }, locs: [], context: `「${law}」에 따른다.`, ...more });
const A = ord('1', '시험시 가 조례'), B = ord('2', '시험시 나 조례');
const issues = [issue('renamed', A, '옛법', '제1조', { current: '새법' }), issue('missingArticle', B, '다른법', '제3조', { where: '제99조' })];
const r = { home: { org: '시험시' }, date: '2026-12-23', issues, gaps: [], terms: [], rights: [], selfRefs: [] };

test('항목마다 정비안이 다루는지 밝힌다 — 판정과 숫자는 그대로', () => {
  const places = fixPlaces(r);
  assert.deepEqual([...places.values()].sort(), ['auto', 'manual']);
  const plain = checkupItems(r), marked = checkupItems(r, { places });
  assert.deepEqual(marked.map(({ fix, fixTip, ...x }) => x), plain);
  assert.deepEqual(marked.map((x) => x.fix).sort(), ['정비안 대상', '직접 고칠 곳']);
  assert.match(itemHtml(marked[0]), /정비안 대상|직접 고칠 곳/);
  assert.doesNotMatch(itemHtml(plain[0]), /class="kt fx"/);
});

test('정비안 보고서: 누른 법령이 든 조례를 맨 위에, 사람이 고칠 인용마다 조례 고치기', () => {
  const pk = (o, to) => ({ ordinance: o, used: [{ kind: 'renamed', from: '옛법', to, units: ['제1조'] }], files: { hwpx: 'a', notice: 'b', html: 'c' }, warnings: [], check: { ops: 1, opsOk: 1 } });
  const fix = { packages: [pk(A, '새법'), pk(B, '그법')], manual: [issues[1]], failed: [] };
  const html = renderFixReport(fix, { home: { org: '시험시' }, date: '2026-12-23' }, (u) => u, [], { law: '새법' });
  const box = html.slice(html.indexOf('id="focusLaw"'), html.indexOf('바로 검토 가능 2건'));
  assert.match(html, /「새법」 개정으로 고칠 자치법규 1건/);
  assert.ok(box.includes('시험시 가 조례') && !box.includes('시험시 나 조례'));
  assert.ok(html.includes(amendHref('시험시 나 조례', '').split('&')[0]));
  assert.doesNotMatch(renderFixReport(fix, { home: { org: '시험시' }, date: '2026-12-23' }, (u) => u, []), /개정으로 고칠 자치법규/);
});

test('화면: 주소로 받은 조례는 채우기만 하고 작업은 시작하지 않는다', () => {
  const fn = app.slice(app.indexOf('function amendFromQuery'), app.indexOf("document.addEventListener('click', (e) => {\n  const b = e.target.closest('button[data-kit-law]')"));
  assert.match(fn, /watchAmend\(null, /);
  assert.doesNotMatch(fn, /startJob/);
  assert.doesNotMatch(app.slice(app.indexOf('async function watchAmend'), app.indexOf("/** ‘바뀐 것’의 줄")), /startJob/);
});

test('부서별 배정표: 새로 생긴 줄이 있으면 따로 모은 시트', () => {
  const items = checkupItems(r).map((x, i) => (i ? x : { ...x, isNew: true }));
  assert.equal(deptRows(r, { items }).filter((x) => x.isNew).length, 1);
  assert.ok(deptSheetXlsx(r, { items }).length > deptSheetXlsx(r).length);
});

test('별표: 진짜 조사는 거르고 도로명ㆍ부서 이름은 넘긴다', () => {
  const annexes = [{ label: '별표 1', title: '가', paras: [], tables: [[['구분', '내용'], ['보증료', '보증료로 100만원을 낸다'], ['납부자', '사용료를 내는 자가'], ['주소', '동구 산내로 1328'], ['부서', '도시재생과']]] }];
  const errs = (find, replace) => validateAnnexEdits(annexes, [{ type: 'annex_replace', target: '별표 1', find, replace }]).errors.length;
  assert.equal(errs('보증료', '보증금'), 1);
  assert.equal(errs('내는 자', '내는 사람'), 1);
  assert.equal(errs('산내', '계족'), 0);
  assert.equal(errs('도시재생', '도시정비계획'), 0);
});

test('부칙 조 번호: 남의 조문을 고치는 글은 세지 않고, 진짜 겹침은 잡는다', async () => {
  const hit = async (addenda) => (await checkEnactment({ title: '시험시 다 조례', articles: [{ jo: 1, title: '목적', text: '제1조(목적) 이 조례는 목적을 정한다.' }], addenda }, { laws: [], similar: [], warnings: [] }, { verifyCitations: false })).issues.some((x) => /부칙의 조 번호/.test(x.title));
  assert.equal(await hit(['제1조(시행일) 이 조례는 공포한 날부터 시행한다.\n제1조(경과조치) 종전의 규정에 따른다.']), true);
  assert.equal(await hit(['제1조(시행일) 이 조례는 공포한 날부터 시행한다.\n제2조(다른 조례의 개정) 시험시 라 조례 일부를 다음과 같이 개정한다.\n제9조를 다음과 같이 한다.\n제9조(수당) 위원에게는 수당을 준다.']), false);
});

// 목록은 프로세스마다 한 번 정해지므로 새 프로세스에서 본다
function run(dir, body, env = {}) {
  const code = `
    const row=(m,n,e,id)=>({법령일련번호:String(m),법령ID:id??'id'+m,법령명한글:n,시행일자:e,공포일자:e,제개정구분명:'일부개정'});
    const laws=[row(1,'가나 다라법','20260101'),...Array.from({length:3000},(_,i)=>row(i+10,'빈법'+i,'20200101'))];
    const soon=Array.from({length:250},(_,i)=>i===100?row(2,'가나 다라법','29990101','id1'):row(5000+i,'예정법'+i,'29990101'));
    const T={down:false,shift:false};let pass=0;const calls=[];
    globalThis.fetch=async(u)=>{const p=Object.fromEntries(new URL(u).searchParams);if(T.down)throw new Error('fetch failed');calls.push(p);
      if(!p.query&&p.target==='eflaw'&&p.page==='1')pass++;
      const late=soon.filter((_,i)=>i!==5).concat(row(9999,'새법','29990101'));
      const src=p.target==='law'?laws:T.shift&&(pass>1||+p.page>1)?late:soon;
      const got=p.query?src.filter((r)=>r.법령명한글.replace(/\\s/g,'')===p.query.replace(/\\s/g,'')):src;
      const b=p.MST?{법령:{기본정보:{},조문:{조문단위:[{조문번호:'1',조문여부:'조문',조문내용:'제1조(목적) 글'}]}}}:{LawSearch:{resultCode:'00',totalCnt:String(got.length),law:p.query?got:got.slice((p.page-1)*100,p.page*100)}};
      return {ok:true,status:200,text:async()=>JSON.stringify(b)}};
    const A=await import(${JSON.stringify(new URL('../src/law/api.js', import.meta.url).href)});A.useLawIndex();${body}`;
  const e = { ...process.env, LAW_CACHE_DIR: dir, LAW_OC: 'dummy', ...env };
  for (const k of ['LAW_OFFLINE', 'LAW_RECORD', 'LAW_INDEX']) delete e[k];
  const p = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env: e, encoding: 'utf8' });
  return JSON.parse(p.stdout);
}
const ASK = "const l=await A.findExactLaw('가나다라법');const up=await A.upcomingVersions(l);console.log(JSON.stringify({mst:l.mst,up:up.map((x)=>x.mst),n:calls.length,fb:A.lawFallback()?.count??0}))";

test('법령 전체 목록: 받는 사이 한 줄이 밀려도 시행 예정 판을 놓치지 않고, 끊기면 지난 조회로, 판정만 다시 하면 그때 본 판으로', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'law-ix-'));
  try {
    assert.deepEqual(run(path.join(dir, 'a'), `T.shift=true;${ASK}`).up, ['2']);
    const d = path.join(dir, 'b');
    assert.deepEqual(run(d, ASK).up, ['2']);
    // 하루 지난 것으로
    const past = Date.now() - 864e5;
    for (const n of fs.readdirSync(d)) {
      const f = path.join(d, n), j = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (j.at) fs.writeFileSync(f, JSON.stringify({ ...j, at: past }));
      fs.utimesSync(f, new Date(past), new Date(past));
    }
    const down = run(d, `T.down=true;${ASK}`);
    assert.deepEqual([down.mst, down.up], ['1', ['2']]);
    assert.ok(down.fb > 0, '지난 조회로 답했다고 남긴다');
    // 다른 기관 검진이 목록을 새로 받은 뒤(그 법이 개정됨) 판정만 다시
    run(d, "laws[0]=row(3,'가나 다라법','20261220','id1');await A.findExactLaw('빈법1');console.log('{}')");
    const again = run(d, `laws[0]=row(3,'가나 다라법','20261220','id1');${ASK}`, { LAW_CACHE_ANY: '1' });
    assert.deepEqual([again.mst, again.up, again.n], ['1', ['2'], 0]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
