#!/usr/bin/env node
/**
 * 대전 별표 요금 비교 보고서 — scripts/byeolpyo-collect.js로 모은 보관 폴더를 읽어 마크다운으로
 *
 *   node scripts/byeolpyo-report.js <보관 폴더> <보고서.md>
 *
 * 인터넷·AI 호출 없음. 건강검진 본 흐름·사이트에는 연결하지 않은 시범.
 */
import fs from 'node:fs';
import path from 'node:path';
import { findFeeIssues } from '../src/checkup/byeolpyo-fees.js';

const [dir, outFile] = process.argv.slice(2);
if (!dir || !outFile) { console.error('보관 폴더와 보고서 경로를 주세요'); process.exit(1); }
const ords = fs.readFileSync(path.join(dir, 'ordinances.jsonl'), 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
const blocksOf = (flSeq) => { const f = path.join(dir, 'text', flSeq + '.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).blocks : null; };
for (const o of ords) o.annexBlocks = o.annexes.filter((a) => /별표/.test(a.title) && a.flSeq).map((a) => blocksOf(a.flSeq)).filter(Boolean);

const { findings, ok } = findFeeIssues(ords);
const fmt = (ns, max = 12) => (ns.length ? ns.slice(0, max).map((n) => n.toLocaleString('ko-KR')).join(', ') + (ns.length > max ? ` 외 ${ns.length - max}개` : '') : '(금액 숫자 없음)');
const link = (mst) => `https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=${mst}`;
const BASIS = {
  local156: '지방자치법 제156조제1항: “사용료ㆍ수수료 또는 분담금의 징수에 관한 사항은 조례로 정한다.”',
  local29: '지방자치법 제29조: “지방자치단체의 장은 법령 또는 조례의 범위에서 그 권한에 속하는 사무에 관하여 규칙을 제정할 수 있다.”',
  park9: '주차장법 제9조제2항: “제1항에 따른 주차요금의 요율 및 징수방법 등은 해당 지방자치단체의 조례로 정한다.”',
  park14: '주차장법 제14조제2항: “특별시장ㆍ광역시장, 시장ㆍ군수 또는 구청장이 설치한 노외주차장의 주차요금의 요율과 징수방법에 관하여 필요한 사항은 해당 지방자치단체의 조례로 정한다.”',
};
const counts = { '고쳐야 함': 0, '확인 필요': 0 };
for (const f of findings) counts[f.verdict]++;
const feeRules = new Set([...findings.map((f) => f.rule.mst), ...ok.map((o) => o.mst)]);

const L = [];
L.push('# 대전 자치법규 별표 요금 비교 (시범, 2026-12-03)', '');
L.push('규칙 별표가 요금·사용료·수수료·이용료를 직접 정한 것을 찾아, 같은 기관 조례가 그 요금을 규칙에 맡겼는지와 같은 대상 요금을 정한 조례 별표가 있는지, 금액이 다른지를 코드로 대조했다(AI 호출 없음). 놓침 우선이라 확실하지 않은 것은 빼지 않고 ‘확인 필요’로 두었다.', '');
L.push(`- 대상: 대전광역시 본청과 동구·중구·서구·유성구·대덕구 자치법규 ${ords.length}건`);
L.push(`- 요금 별표가 있는 규칙: ${feeRules.size}건 (별표 단위 ${findings.length + ok.length}개)`);
L.push(`- 올린 것: 고쳐야 함 ${counts['고쳐야 함']}건, 확인 필요 ${counts['확인 필요']}건 / 조례 위임을 찾아 넘긴 것 ${ok.length}건(맨 끝 목록)`, '');
L.push('## 판정 기준', '');
L.push(`- ${BASIS.local156}`, `- ${BASIS.local29}`, `- 주차요금은 개별법도 조례로 정하게 했다. ${BASIS.park9} / ${BASIS.park14}`);
L.push('- 고쳐야 함: 조례가 요금 금액을 규칙에 맡긴 조문이 없고(징수·반환 절차만 맡긴 것은 금액 위임으로 보지 않음), 규칙이 인용하거나 다른 조례가 가리킨 조례 별표가 같은 대상 요금을 이미 정했는데 규칙 별표 금액이 그와 다른 것.');
L.push('- 확인 필요: 위임 조문을 찾지 못했지만 같은 대상 조례 별표도 못 찾은 것, 이름·주제만 겹치는 조례 별표가 있는 것, 조례가 “범위에서” 맡긴 것, 위임은 있으나 다른 조례 별표 금액과 다른 것.');
L.push('- “같은 대상”을 고르는 것(시설·분야 낱말 겹침)과 위임 문장을 읽는 것은 우리 코드의 판단이다. 법령 근거는 위 원문이고, 개별 건의 결론은 **우리 판단**이므로 조문을 열어 확인해야 한다.', '');

let i = 0;
for (const verdict of ['고쳐야 함', '확인 필요']) {
  const list = findings.filter((f) => f.verdict === verdict);
  L.push(`## ${verdict} (${list.length}건)`, '');
  for (const f of list) {
    i++;
    const r = f.rule;
    L.push(`### ${i}. 「${r.name}」 ${r.label} — ${verdict}`, '');
    L.push(`- 기관: ${f.org} / 시행 ${r.effective ?? ''} / [법제처](${link(r.mst)}) (mst ${r.mst})`);
    L.push(`- 규칙 별표: ${r.title}`);
    L.push(`- 규칙 별표 금액(원): ${fmt(r.amounts)}`);
    for (const l of r.feeLines) L.push(`- 규칙 ${l.label}: “${l.line.slice(0, 160)}”`);
    if (r.relief.length) L.push(`- 규칙 감면 조항: ${r.relief.map((x) => `${x.label}(${x.title})`).join(', ')}`);
    if (f.parents.length) L.push(`- 규칙이 인용한 조례: ${f.parents.map((n) => `「${n}」`).join(', ')}`);
    if (f.delegation.length) for (const d of f.delegation) L.push(`- 위임 문장(${{ amount: '금액 위임', range: '범위 안 위임', procedure: '절차만 위임', unclear: '맡긴 범위 불분명' }[d.strength]}): 「${d.ordinance}」 ${d.label} “${d.line.slice(0, 160)}”`);
    else L.push('- 위임 문장: 찾지 못함');
    for (const x of f.related) {
      L.push(`- 대조 조례 별표: 「${x.name}」 ${x.label} ${x.title} (${{ '모법 조례': '규칙이 인용한 조례', '다른 조례가 가리킴': '다른 조례가 가리킨 조례', '주제': '이름·주제 겹침', '주차장법 근거 조례': '주차장법이 정하게 한 그 기관 주차장 조례' }[x.via]}) — [법제처](${link(x.mst)})`);
      L.push(`  - 조례 별표 금액(원): ${fmt(x.amounts)}`);
      L.push(`  - 규칙에만 있는 금액(원): ${fmt(x.ruleOnly)}`);
      for (const l of x.own) L.push(`  - 조례 ${l.label}: “${l.line.slice(0, 160)}”`);
      if (x.ref) L.push(`  - 가리킨 줄(「${x.ref.from}」 별표·조문): “${x.ref.line.replace(/\s+/g, ' ').slice(0, 160)}”`);
      if (x.relief.length && r.relief.length) L.push(`  - 감면 대조: 조례 ${x.relief.map((y) => `${y.label}(${y.title})`).join(', ')} 대 규칙 ${r.relief.map((y) => y.label).join(', ')} — 항목이 같은지 확인`);
    }
    L.push(`- 판정 이유: ${f.reasons.join('; ')}`);
    const basis = [BASIS.local156, BASIS.local29, ...(f.topics.includes('주차') ? [BASIS.park9, BASIS.park14] : [])];
    L.push(`- 근거 법령: ${basis.join(' / ')}`);
    L.push(`- 같은 대상으로 본 근거: 낱말 ${f.topics.join('·') || '(없음)'} — 우리 판단`, '');
  }
}
L.push(`## 조례 위임을 찾아 넘긴 것 (${ok.length}건)`, '');
for (const o of ok) L.push(`- ${o.org} 「${o.rule}」 ${o.label} ${o.title} ← ${o.delegation.map((d) => `「${d.ordinance}」 ${d.label} “${d.line.slice(0, 120)}”`).join(', ')}`);
// 수집 결과와 읽지 못한 별표 — 이 별표들은 비교하지 못했다
const sumFile = path.join(dir, 'summary.json'), logFile = path.join(dir, 'log.jsonl');
if (fs.existsSync(sumFile)) {
  const s = JSON.parse(fs.readFileSync(sumFile, 'utf8'));
  L.push('', '## 모은 자료', '');
  L.push(`- 기관별 자치법규: ${Object.entries(s.orgs).map(([k, v]) => `${k.replace('대전광역시 ', '') || k} ${v}`).join(', ')} (합계 ${s.ordinances})`);
  L.push(`- 별표 첨부가 있는 자치법규 ${s.withAnnex}건, 별표 첨부 파일 ${s.annexFiles}개: 받아 읽음 ${s.ok}, 실패 ${s.fail} / 걸린 시간 ${Math.round(s.seconds / 60)}분(1초 간격)`);
  L.push(`- 보관: ${dir} (files/ 원본, text/ 뽑은 글)`);
  const fails = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.step === 'annex') : [];
  if (fails.length) {
    L.push('', `### 읽지 못한 별표 (${fails.length}개) — 비교에서 빠짐`, '');
    // 손으로 열어 본 것: 유성구 폐기물 조례의 그림 별표는 [별표1] 쓰레기봉투 판매소표시 — 요금 별표가 아니고, 수수료 별표 2·3은 읽혔다
    const NOT_FEE = { '171142061': '[별표1] 쓰레기봉투 판매소표시(그림) — 요금 별표 아님, 수수료 별표 2·3은 읽힘' };
    for (const x of fails) L.push(`- 「${x.name}」 flSeq ${x.flSeq}: ${x.error}${NOT_FEE[x.flSeq] ? ` — 확인함: ${NOT_FEE[x.flSeq]}` : ''}`);
    L.push('', '손으로 볼 것: 읽지 못한 별표 가운데 요금과 관계있어 보이는 것은 「대전광역시 유성구 공공시설물 광고표시에 따른 사용료징수조례」 별표(HWP 3.0)다. 옛 EUC-KR 글 파일 별표 11개는 줄 글로 읽었다(표 칸은 없고 “N원”만 금액으로 셈).');
  }
}
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, L.join('\n') + '\n');
console.log(JSON.stringify({ ordinances: ords.length, feeRules: feeRules.size, ...counts, ok: ok.length }));
