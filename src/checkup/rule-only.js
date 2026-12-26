/**
 * 법이 “조례로 정한다”고 한 일을 규칙이 정하고 있는지(위임형식) — 후보만 찾아 ‘확인이 필요한 것’으로 보인다 (2026. 12. 1.)
 *
 * 대전광역시 자가진단 91건 전수 점검에서 검진이 놓친 것으로 나온 꼴 두 가지만 본다. 판정하지 않는다 — 조례가 규칙에 맡겼으면 문제가 아닐 수 있다.
 *   가. 규칙이 법 조문을 직접 끌어와 주민·사업자에게 할 일을 정함 — 그 조의 다른 항이 그 일을 조례에 맡겼을 때
 *       (「문화예술진흥법」 제9조의4제3항 “공모 절차·방법은 시ㆍ도의 조례로” ↔ 미술작품 조례 시행규칙 제2조 “건축주는 법 제9조의4제1항 및 제2항에 따라 … 게재하여야 한다”)
 *   나. 규칙이 요금·사용료·수수료를 정함 — 받아 둔 법령에 그 요금을 조례로 정하라는 문장이 있을 때
 *       (「주차장법」 제14조제2항 “주차요금의 요율과 징수방법은 조례로” ↔ 주차장 관리 및 운영 규칙 제5조 “별표에서 정한 기준으로 주차요금을 징수한다”)
 *
 * 한계: 조례가 그 일을 규칙에 맡겼는지는 보지 않는다(담당자가 조례에서 확인). 낱말이 겹치는지만 본다. 서식·제출 절차를 정한 문장은 보지 않는다.
 * runCheckup이 받아 둔 법령 본문(laws)만 읽는다 — 새로 조회하지 않는다. 이 묶음에서 난 오류는 검진의 다른 결과에 번지지 않게 삼킨다.
 */
import crypto from 'node:crypto';
import { lawAbbrs, citedChainSpans } from '../enact/check.js';

const compact = (s) => String(s ?? '').replace(/\s+/g, '');
const clip = (s, n = 220) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const HANG = /^[①-⑳➀-➉❶-❿]/;
const hangNo = (line) => { const c = String(line).trim().codePointAt(0); return c >= 0x2460 && c <= 0x2473 ? c - 0x245f : c >= 0x2780 && c <= 0x2789 ? c - 0x277f : c >= 0x2776 && c <= 0x277f ? c - 0x2775 : 0; };
const linesOf = (text) => String(text ?? '').replace(/(?<=[^\s(])\s*(?=[①-⑳➀-➉❶-❿])/g, '\n').split(/\n|(?<=다\.)\s+/).map((x) => x.trim()).filter(Boolean);
const TO_ORDINANCE = /조례로\s*정(?:한다|하는|할|하여야|하고|하며|하여|함)/;
// 주민·사업자가 할 일 — 시장·위원회·공무원이 스스로 할 일은 아니다
const INNER_SUBJECT = /^(?:[①-⑳➀-➉]\s*)?(?:[가-힣ㆍ]*(?:시장|도지사|군수|구청장|위원회|위원장|소장|관장|원장|본부장|공무원|담당관|부서의\s*장|기관의\s*장))(?:은|는)\s/;
const FORM_ONLY = /별지|서식|제출하여야|신청하여야|통보하여야|보고하여야/;
const FEE = /([가-힣]{1,6}(?:요금|사용료|수수료|이용료|점용료|관람료|입장료))/;

/** 의견·해제 열쇠 — 법령 조문과 규칙 조문으로 */
export const ruleOnlyItemId = (g) => 'g' + crypto.createHash('sha1').update(['rule', g.law ?? '', g.label ?? '', g.ruleOnly?.rule ?? ''].join('\n')).digest('hex').slice(0, 12);

/** 규칙 한 건에서 볼 문장을 뽑는다 — [{ where, title, text, kind: 'duty'|'fee', cites: [{ law, label, hangs }], word }] */
export function ruleSentences(ord) {
  const out = [];
  const all = (ord.articles ?? []).map((a) => a.text).join('\n');
  const abbrs = lawAbbrs(all);
  const lawNames = [...new Set([...all.matchAll(/「\s*([^」]{2,80}?(?:법|법률|령))\s*」/g)].map((m) => m[1].replace(/\s+/g, ' ').trim()))];
  for (const a of ord.articles ?? []) {
    if (/목적|정의/.test(a.title ?? '')) continue;
    for (const s of linesOf(a.text)) {
      const body = s.replace(/^제\s*\d+\s*조(?:의\s*\d+)?\s*(?:\([^)]*\))?\s*/, '');
      const hang = hangNo(body);
      const where = `${a.label}${hang ? `제${hang}항` : ''}`;
      // 가. 법 조문을 끌어와 주민·사업자에게 할 일을 정한 문장
      if (/하여야\s*한다/.test(body) && !INNER_SUBJECT.test(body) && !FORM_ONLY.test(body)) {
        const cites = [];
        for (const law of lawNames) for (const sp of citedChainSpans(body, law, abbrs)) for (const m of sp.chain.matchAll(/제(\d+)조(?:의(\d+))?((?:제\d+항|및|,|ㆍ|\s)*)/g)) {
          const label = `제${m[1]}조${m[2] ? '의' + m[2] : ''}`;
          const hangs = [...String(m[3] ?? '').matchAll(/제(\d+)항/g)].map((x) => +x[1]);
          const c = cites.find((x) => x.law === law && x.label === label);
          if (c) c.hangs.push(...hangs); else cites.push({ law, label, hangs });
        }
        if (cites.length) out.push({ where, title: a.title ?? '', text: clip(body), kind: 'duty', cites });
      }
      // 나. 요금·사용료·수수료를 정한 문장(별표나 금액으로)
      const fee = `${a.title ?? ''} ${body}`.match(FEE);
      if (fee && /별표|원(?:으로|을|의)|징수한다|부과한다|감면|면제/.test(body) && /요금|사용료|수수료|이용료|점용료|관람료|입장료/.test(a.title ?? '')) {
        if (!out.some((x) => x.kind === 'fee' && x.where.startsWith(a.label))) out.push({ where: a.label, title: a.title ?? '', text: clip(body), kind: 'fee', word: compact(fee[1]) });
      }
    }
  }
  return out;
}

/**
 * 건강검진(runCheckup)용 — 규칙을 읽을 때마다 add, 법령을 다 받은 뒤 list(laws)로 후보 목록.
 * @returns [{ law, label, title, sentence, link, ruleOnly: { rule, mst, ruleLink, department, where, title, text, kind } }] — r.ruleOnly
 */
export function ruleOnlyCollector() {
  const seen = [];
  const base = new Map(); // 조례 이름 → 조문 글 — 규칙이 다루는 요금을 본 조례가 이미 정했는지 본다
  return {
    add(ord, meta) {
      try {
        if (/조례$/.test(meta?.name ?? ord?.name ?? '')) base.set(compact(meta?.name ?? ord.name), (ord.articles ?? []).map((a) => String(a.text ?? '')));
        if (!/규칙$/.test(meta?.name ?? ord?.name ?? '')) return;
        // 의회 회의규칙은 의회 안의 일(「지방자치법」 제83조) — 의원이 발의할 때 적을 것 따위는 주민 의무가 아니다
        if (/의회\s*회의\s*규칙$/.test(meta?.name ?? ord?.name ?? '')) return;
        const list = ruleSentences(ord);
        if (list.length) seen.push({ meta, list });
      } catch { /* 참고 묶음 — 건너뜀 */ }
    },
    list(laws = new Map()) {
      const out = [];
      const lawOf = (name) => laws.get(compact(name))?.law ?? null;
      // 받아 둔 법령에서 “○○요금 … 조례로 정한다” 문장 — 한 번만 모은다
      let feeLines = null;
      const feeDelegs = () => (feeLines ??= [...new Set([...laws.values()].map((x) => x?.law).filter((l) => l?.articles?.length))].flatMap((law) => law.articles.flatMap((a) => linesOf(a.text).filter((l) => TO_ORDINANCE.test(l) && FEE.test(l)).map((l) => ({ law, a, line: l, c: compact(l) })))));
      for (const { meta, list } of seen) {
        try {
          const done = new Set();
          for (const s of list) {
            if (s.kind === 'duty') {
              for (const c of s.cites) {
                const law = lawOf(c.law), a = law?.articles?.find((x) => x.label === c.label);
                if (!a) continue;
                // 인용한 항이 아닌 다른 항이 “제○항에 따른 … 은 조례로 정한다”고 맡겼거나, 인용한 바로 그 항이 조례에 맡겼을 때
                const line = linesOf(a.text).find((l) => TO_ORDINANCE.test(l) && (c.hangs.includes(hangNo(l)) || c.hangs.some((h) => new RegExp(`제${h}항`).test(l)) || !c.hangs.length));
                const key = `${law.name}|${c.label}|${s.where}`;
                if (!line || done.has(key)) continue;
                done.add(key);
                out.push({ law: law.name, label: c.label, title: a.title ?? '', sentence: clip(line, 300), link: law.link ?? '', ruleOnly: { rule: meta.name, mst: meta.mst ?? '', ruleLink: meta.link ?? '', department: meta.department ?? '', where: s.where, title: s.title, text: s.text, kind: 'duty' } });
              }
            } else if (s.kind === 'fee' && s.word.length >= 4) {
              // 본 조례가 그 요금을 “징수할 수 있다”고 정했고 규칙은 걷는 때ㆍ고지서만 적은 것(대전 폐기물 관리조례 시행규칙 제2조 ← 조례 제4조②). 금액ㆍ별표ㆍ감면을 적은 규칙은 그대로 본다(2026. 12. 25.)
              const own = base.get(compact(meta.name ?? '').replace(/(?:시행)?규칙$/, ''));
              if (!/별표|\d\s*원|요율|금액|감면|면제/.test(s.text) && own?.some((t) => t.split(/(?<=다\.)\s*/).some((l) => compact(l).includes(s.word) && /(?:징수|부과)(?:한다|할\s*수\s*있다|하여야)/.test(l)))) continue;
              const ds = feeDelegs().filter((x) => x.c.includes(s.word));
              // 주차요금은 주차장 종류마다 맡긴 조가 다르다 — 노상은 「주차장법」 제9조, 노외는 제14조. 부설주차장은 맡긴 조가 없어 사용료 일반 근거(「지방자치법」 제156조)로 본다(2026. 12. 22.)
              const kind = s.word !== '주차요금' ? null : /부설\s*주차장/.test(meta.name ?? '') ? '부설' : /노상\s*주차장/.test(`${meta.name ?? ''} ${s.text}`) ? '노상' : /노외\s*주차장|공원/.test(meta.name ?? '') ? '노외' : null;
              const local = lawOf('지방자치법'), art = local?.articles?.find((x) => x.label === '제156조');
              const line = art && linesOf(art.text).find((l) => /사용료/.test(l) && TO_ORDINANCE.test(l));
              const general = line ? { law: local, a: art, line } : null;
              const d = (kind === '부설' ? general : kind ? ds.find((x) => x.law.name === '주차장법' && (x.a.title ?? '').includes(kind)) : null) ?? ds[0];
              const key = d && `${d.law.name}|${d.a.label}|${s.where}`;
              if (!d || done.has(key)) continue;
              done.add(key);
              const also = [...new Set(ds.filter((x) => x.law === d.law && x.a.label !== d.a.label).map((x) => x.a.label))];
              out.push({ law: d.law.name, label: d.a.label, ...(also.length ? { also } : {}), title: d.a.title ?? '', sentence: clip(d.line, 300), link: d.law.link ?? '', ruleOnly: { rule: meta.name, mst: meta.mst ?? '', ruleLink: meta.link ?? '', department: meta.department ?? '', where: s.where, title: s.title, text: s.text, kind: 'fee', word: s.word } });
            }
          }
        } catch { /* 건너뜀 */ }
      }
      const merged = new Map();
      for (const g of out) {
        const k = `${g.ruleOnly.rule}|${g.law}|${g.label}`;
        const m = merged.get(k);
        if (!m) { merged.set(k, { ...g, ruleOnly: { ...g.ruleOnly, wheres: [g.ruleOnly.where] } }); continue; }
        if (!m.ruleOnly.wheres.includes(g.ruleOnly.where)) m.ruleOnly.wheres.push(g.ruleOnly.where);
      }
      return [...merged.values()].map((g) => ({ ...g, ruleOnly: { ...g.ruleOnly, where: g.ruleOnly.wheres.join(', ') } })).sort((a, b) => a.ruleOnly.rule.localeCompare(b.ruleOnly.rule, 'ko'));
    },
  };
}
