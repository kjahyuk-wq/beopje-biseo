/**
 * 별표 요금 비교 (대전 시범 — 2026. 12. 3. 건강검진에 붙임: 저장해 둔 별표 글이 있는 기관만, r.annexFees)
 *
 * 규칙의 별표가 요금·사용료·수수료·이용료를 직접 정했는데
 *   (a) 같은 기관 조례 별표도 같은 대상의 요금을 정했거나(금액 비교),
 *   (b) 조례가 그 요금을 규칙에 맡기지(위임) 않았으면
 * 후보로 올린다. AI는 쓰지 않는다 — 별표에서 뽑은 문단·표(src/extract)와 조문 글만 본다.
 *
 * 판정 근거
 *   지방자치법 제156조제1항 “사용료ㆍ수수료 또는 분담금의 징수에 관한 사항은 조례로 정한다.”
 *   지방자치법 제29조 규칙은 “법령 또는 조례의 범위에서” 제정
 *   주차장법 제9조제2항·제14조제2항 주차요금의 요율·징수방법은 “해당 지방자치단체의 조례로 정한다.”
 * 놓침 우선: 확실하지 않으면 빼지 않고 ‘확인 필요’로 남긴다.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/** 문단·표 블록 → 사람이 읽는 글 (표는 칸을 | 로) */
export function blocksToText(blocks) {
  return blocks.map((b) => (b.type === 'para' ? b.text : b.rows.map((r) => r.map(cellText).join(' | ')).join('\n'))).join('\n');
}
const cellText = (c) => (Array.isArray(c) ? c.join(' ') : String(c ?? ''));

export const FEE_RE = /요금|사용료|수수료|이용료|관람료|입장료|대여료|대관료|수강료|교육비|참가비|점용료|광고료|게재료|이용요금|사용요금|입장요금/;
const NOT_FEE_RE = /과태료|과징금|가산금|이행강제금|포상금|수당|보수|여비|보상금|지원금|장려금|보조금|위원회/;

/**
 * 별표 첨부(별표 여러 개가 한 파일로 옴)를 “[별표 N] 제목” 단위로 나눈다.
 * @returns [{ label, title, blocks, text }]
 */
export function splitSections(blocks) {
  const secs = [];
  let cur = null;
  // 머리 꼴: “[별표 1]”, “〔별표 1〕”, “【별표 1】”, “■ OO 규칙 [별표] <개정 …>”
  const head = /^\s*(?:■[^[〔【]{0,60})?[[〔【]\s*별표\s*(\d+(?:의\s*\d+)?)?\s*[\]〕】]/;
  for (const b of blocks) {
    const t = b.type === 'para' ? b.text.trim() : '';
    const m = t.match(head) || (t.length < 40 && t.match(/^\s*별표\s*(\d+(?:의\s*\d+)?)?\s*$/));
    if (m) {
      const title = t.slice(m[0].length).replace(/<[^>]*>/g, '').replace(/^[\s(]*(?:개정|신설|전문개정)[^)]*\)/, '').trim();
      cur = { label: `별표${m[1] ? ' ' + m[1].replace(/\s/g, '') : ''}`, title, blocks: [] };
      secs.push(cur);
      continue;
    }
    if (!cur) { cur = { label: '별표', title: '', blocks: [] }; secs.push(cur); }
    if (!cur.title && t) { cur.title = t; continue; }
    cur.blocks.push(b);
  }
  for (const s of secs) s.text = blocksToText(s.blocks);
  return secs;
}

/** 요금을 정한 별표인가 — 제목에 요금 낱말이 있고 금액이 있어야 */
export function isFeeSection(sec) {
  if (NOT_FEE_RE.test(sec.title)) return false;
  if (FEE_RE.test(sec.title)) return amountsOf(sec).length > 0 || /무료/.test(sec.text);
  // 제목엔 요금 낱말이 없어도(“주차장 유료 운영시간”, “대형폐기물 스티커”) 표 머리에 요금 낱말과 “N원”이 있으면 — 놓침 우선
  return FEE_RE.test(String(sec.text ?? '').slice(0, 500)) && /\d\s*원/.test(sec.text ?? '');
}

/** 별표에 적힌 금액(원) — 숫자만 든 표 칸(10 이상)과 “N원” */
export function amountsOf(sec) {
  const set = new Set();
  const num = (s) => Number(String(s).replace(/,/g, ''));
  for (const b of sec.blocks ?? []) {
    if (b.type !== 'table') continue;
    for (const r of b.rows) for (const c of r) {
      const t = cellText(c).trim();
      if (/^[\d,]+$/.test(t) && (t.includes(',') || num(t) >= 10) && !/^(19|20)\d\d$/.test(t)) set.add(num(t));
    }
  }
  for (const m of String(sec.text ?? '').matchAll(/(\d{1,3}(?:,\d{3})+|\d+)\s*원/g)) set.add(num(m[1]));
  return [...set].filter((n) => n > 0).sort((a, b) => a - b);
}

/** 같은 대상인지 볼 낱말 — 시설·분야 */
export const TOPICS = ['주차', '수영', '체육', '야영', '캠핑', '공원', '운동장', '테니스', '축구', '야구', '골프', '파크골프', '게이트볼', '족구', '풋살', '배드민턴', '탁구', '볼링', '빙상', '썰매', '물놀이', '휴양림', '수목원', '농장', '동물원', '오월드', '공연', '문화예술', '예술의전당', '회관', '문화원', '문화센터', '도서관', '박물관', '미술관', '전시', '기념관', '과학관', '청소년', '수련', '유스호스텔', '복지관', '경로', '노인', '장애인', '어린이', '육아', '보육', '평생학습', '강좌', '주민자치', '자치회관', '행정복지센터', '묘지', '장사', '봉안', '화장', '자연장', '하수', '상수', '수도', '폐기물', '종량제', '음식물', '분뇨', '도로', '점용', '시장', '상가', '창업', '자전거', '공유재산', '광고', '옥외광고', '증명', '발급', '열람', '측량', '지적', '건축', '위생', '검사', '시험', '교육', '연수', '인재개발', '공용차량', '버스', '견인', '보관', '정원', '숲', '목재', '캠프', '마을', '센터', '홀', '광장', '천문대', '드론', '영화', '스튜디오', '촬영'];
const GENERIC = new Set(['센터', '홀', '교육', '검사', '시험', '마을', '보관', '발급', '열람']);
export function topicsOf(...texts) {
  const s = texts.join(' ');
  return TOPICS.filter((w) => s.includes(w));
}

const DELEGATE_RE = /규칙으로\s*정|규칙에서\s*정|규칙으로\s*따로|(시장|구청장|군수)이\s*(?:따로\s*)?(?:정(?:한|하는|할)|결정)/;
const sentences = (text) => String(text ?? '').split(/(?<=[.다])\s+|\n|(?=[①-⑳])/).map((s) => s.trim()).filter(Boolean);

/**
 * 조례 조문 가운데 요금을 규칙(또는 장)에 맡긴 문장 — [{ label, line, strength }]
 *   strength 'amount'    요금 금액·요율 자체를 맡김 (“사용료는 규칙으로 정한다”)
 *            'range'     조례가 정한 범위 안에서 맡김 (“별표 1 … 범위에서 … 정한다”)
 *            'procedure' 징수·반환 방법 등 “그 밖에 필요한 사항”만 맡김 — 금액 위임으로 보지 않는다
 * @param org 규칙을 만든 기관 — 시 조례가 “구청장이 정한다”고 한 것은 시 규칙의 위임이 아니다
 */
export function feeDelegations(ord, topics = [], org = ord.org) {
  const head = /구$/.test(org ?? '') ? '구청장' : /군$/.test(org ?? '') ? '군수' : '시장';
  const out = [];
  for (const a of ord.articles ?? []) for (const line of sentences(a.text)) {
    if (!FEE_RE.test(line)) continue;
    const m = line.match(DELEGATE_RE);
    if (!m || (m[1] && m[1] !== head)) continue;
    if (topics.length && !topics.some((t) => line.includes(t) || (ord.name ?? '').includes(t))) continue;
    const amountWord = /(요금|사용료|수수료|이용료|관람료|입장료|대여료|대관료)(?:의\s*(?:금액|요율|기준액|산정기준|징수기준))?\s*(?:은|는|및)\s/.test(line);
    // “징수 … 구청장이 결정한다”처럼 금액까지 맡겼는지 글만으로 갈리지 않는 것은 'unclear'
    const strength = /범위/.test(line) ? 'range'
      : /결정/.test(m[0]) ? 'unclear'
      : /그\s*밖에|징수\s*(?:방법|절차|및\s*반환)|반환에|시행에\s*관하여/.test(line) && !amountWord ? 'procedure' : 'amount';
    out.push({ label: a.label, line, strength });
  }
  return out;
}

/** 조례 조문 가운데 요금을 별표·조례로 직접 정한 문장(“별표 N과 같다”, “조례로 정한다”) — [{ label, line }] */
export function feeOwnLines(ord) {
  const out = [];
  for (const a of ord.articles ?? []) for (const line of sentences(a.text)) {
    if (FEE_RE.test(line) && /별표|조례로\s*정/.test(line) && !NOT_FEE_RE.test(line.replace(FEE_RE, ''))) out.push({ label: a.label, line });
  }
  return out;
}

/** 감면을 정한 조 — [{ label, title }] */
export const reliefArticles = (ord) => (ord.articles ?? []).filter((a) => /감면|면제|경감|할인/.test(a.title ?? '') || /(요금|사용료|수수료|이용료)[^.]{0,40}(감면|면제|경감|할인)/.test(a.text ?? '')).map((a) => ({ label: a.label, title: a.title }));

/** 글에서 「…조례」 이름들 */
export const citedOrdinances = (text) => [...String(text ?? '').matchAll(/「([^」]{2,80}?조례)」/g)].map((m) => m[1]);
const key = (s) => String(s ?? '').replace(/[\s·ㆍ‧∙]/g, '');

/**
 * @param ords [{ mst, name, kind: '조례'|'규칙', org, articles: [{label,title,text}], annexBlocks: [[block…]…] }]
 * @returns { findings: [...], ok: [...] }  ok는 조례 위임을 찾았고 다른 조례 요금과 겹치지 않은 규칙
 */
export function findFeeIssues(ords) {
  const byOrg = new Map();
  for (const o of ords) {
    o.sections ??= (o.annexBlocks ?? []).flatMap(splitSections);
    o.feeSections ??= o.sections.filter(isFeeSection);
    if (!byOrg.has(o.org)) byOrg.set(o.org, []);
    byOrg.get(o.org).push(o);
  }
  const findings = [], ok = [];
  for (const [org, list] of byOrg) {
    const byName = new Map(list.map((o) => [key(o.name), o]));
    const ordinances = list.filter((o) => o.kind === '조례');
    for (const rule of list.filter((o) => o.kind === '규칙' && o.feeSections.length)) {
      const allText = (rule.articles ?? []).map((a) => a.text).join('\n');
      const parents = [...new Set(citedOrdinances(allText).map(key))].map((k) => byName.get(k)).filter((o) => o && o.kind === '조례');
      // 규칙 이름이 “OO 조례 시행규칙”이면 그 조례가 모법
      const own = byName.get(key(rule.name.replace(/\s*시행규칙$/, '')));
      if (own && own.kind === '조례' && !parents.includes(own)) parents.unshift(own);
      const ruleFeeLines = (rule.articles ?? []).flatMap((a) => sentences(a.text).filter((l) => FEE_RE.test(l) && /별표/.test(l)).map((line) => ({ label: a.label, line })));
      for (const sec of rule.feeSections) {
        const topics = topicsOf(sec.title, rule.name).filter((t) => !GENERIC.has(t));
        const amts = amountsOf(sec);
        // 위임: 모법 조례의 요금 위임 문장 → 없으면 같은 기관 조례 가운데 같은 대상 요금을 규칙에 맡긴 문장
        let delegation = parents.flatMap((p) => feeDelegations(p).map((d) => ({ ...d, ordinance: p.name, mst: p.mst, via: '모법 조례' })));
        if (!delegation.some((d) => d.strength !== 'procedure') && topics.length) {
          delegation = delegation.concat(ordinances.filter((p) => !parents.includes(p)).flatMap((p) => feeDelegations(p, topics).filter((d) => rule.name.split(/\s+/).some((w) => w.length >= 3 && !/대전광역시|관리|운영|규칙|조례|설치/.test(w) && (d.line.includes(w) || p.name.includes(w)))).map((d) => ({ ...d, ordinance: p.name, mst: p.mst, via: '같은 대상 조례' }))));
        }
        const amountDel = delegation.filter((d) => d.strength === 'amount'), rangeDel = delegation.filter((d) => d.strength === 'range' || d.strength === 'unclear');
        // 같은 대상의 요금을 정한 조례 별표
        // 무엇의 요금인지는 별표 제목 낱말로 맞춘다 — 체육시설 부설주차장 규칙의 주차요금을 체육시설 사용료 별표와 맞대지 않게
        const titleTopics = topicsOf(sec.title).filter((t) => !GENERIC.has(t));
        const matchTopics = titleTopics.length ? titleTopics : topics;
        const related = [];
        const addRel = (p, via, ref = null) => {
          for (const ps of p.feeSections) {
            const pt = topicsOf(ps.title).filter((t) => !GENERIC.has(t));
            if (!matchTopics.some((t) => pt.includes(t))) continue;
            const seen = related.find((r) => r.mst === p.mst && r.label === ps.label);
            if (seen) { if (ref && !seen.ref) seen.ref = ref; continue; }
            const pa = amountsOf(ps);
            const only = amts.filter((n) => !pa.includes(n));
            related.push({ name: p.name, mst: p.mst, label: ps.label, title: ps.title, amounts: pa, ruleOnly: only, via, ref, own: feeOwnLines(p).slice(0, 3), relief: reliefArticles(p) });
          }
        };
        for (const p of parents) addRel(p, '모법 조례');
        // 모법 별표·조문이 다른 조례를 따르라고 한 것(“주차요금 징수는 「대전광역시 주차장조례」에 따른다”)
        for (const p of [...parents, ...ordinances.filter((p) => topics.some((t) => p.name.includes(t)))]) {
          const txt = [p.sections.map((s) => s.text).join('\n'), (p.articles ?? []).map((a) => a.text).join('\n')].join('\n');
          for (const line of sentences(txt)) {
            if (!FEE_RE.test(line) || !/따른다|따라/.test(line)) continue;
            if (!topics.some((t) => line.includes(t))) continue;
            for (const n of citedOrdinances(line)) {
              const q = byName.get(key(n)) ?? [...byName.values()].find((o) => key(o.name).replace(/조례$/, '') === key(n).replace(/조례$/, ''));
              if (q && q !== p && q.kind === '조례') addRel(q, '다른 조례가 가리킴', { from: p.name, line });
            }
          }
        }
        // 주차요금: 주차장법 제9조제2항·제14조제2항이 “해당 지방자치단체의 조례”로 정하게 했으니 그 기관 주차장 조례가 기준
        const parkingOrd = matchTopics.includes('주차') ? ordinances.find((p) => /주차장/.test(p.name) && !/부설/.test(p.name) && /조례$/.test(p.name)) : null;
        if (parkingOrd) addRel(parkingOrd, '주차장법 근거 조례');
        for (const p of ordinances) if (!parents.includes(p)) addRel(p, '주제');
        const relief = reliefArticles(rule);
        const differs = related.filter((r) => r.ruleOnly.length);
        const strong = related.filter((r) => r.via !== '주제');
        const reasons = [];
        let verdict;
        const strongDiff = strong.filter((r) => r.ruleOnly.length);
        const relNames = (rs) => rs.map((r) => `「${r.name}」 ${r.label}`).join(', ');
        if (!amountDel.length && !rangeDel.length) {
          reasons.push(delegation.length ? '조례가 규칙에 맡긴 것은 징수·반환 절차 등뿐이고 요금 금액은 맡기지 않음' : '조례가 이 요금을 규칙에 맡긴 조문을 찾지 못함');
          if (strongDiff.length && /부설주차장/.test(rule.name)) {
            // 부설주차장은 주차장법 제14조제2항(시장 등이 설치한 노외주차장)의 대상이 아니어서 조례 별표가 곧바로 적용되는지 갈린다
            verdict = '확인 필요';
            reasons.push(`부설주차장 요금 — 조례 별표(${relNames(strongDiff)})와 금액이 다르나, 부설주차장에 그 별표가 곧바로 적용되는지(조례의 부설주차장 개방·요금 범위 조항) 확인`);
          } else if (strongDiff.length) {
            verdict = '고쳐야 함';
            reasons.push(`같은 대상 요금을 이미 조례 별표가 정했고(${relNames(strongDiff)}) 규칙 별표 금액이 그와 다름`);
          } else {
            verdict = '확인 필요';
            if (strong.length) reasons.push(`같은 대상 요금을 조례 별표도 정함(${relNames(strong)}) — 금액은 같음`);
            else if (related.length) reasons.push(`이름·주제가 겹치는 조례 요금 별표가 있음(${relNames(related)}) — 같은 대상인지 확인`);
            else reasons.push('같은 대상 요금을 정한 조례 별표도 찾지 못함 — 위임 조례가 다른 이름이거나 개별 법령 근거일 수 있음');
          }
        } else if (!amountDel.length) {
          verdict = '확인 필요';
          if (rangeDel.some((d) => d.strength === 'range')) reasons.push('조례가 정한 범위 안에서 정하도록 맡김 — 규칙 금액이 그 범위 안인지 확인');
          if (rangeDel.some((d) => d.strength === 'unclear')) reasons.push('조례가 징수 등을 기관장이 “결정”하게 했으나 금액까지 맡긴 것인지 글만으로는 갈리지 않음 — 지방자치법 제156조제1항에 비추어 확인');
          if (strongDiff.length) reasons.push(`조례 별표(${relNames(strongDiff)})에 없는 금액이 규칙 별표에 있음`);
        } else if (strongDiff.some((r) => r.via !== '모법 조례' || r.ref)) {
          verdict = '확인 필요';
          reasons.push('위임 조문은 있으나 같은 대상 요금을 정한 다른 조례 별표와 금액이 다름');
        } else {
          ok.push({ org, rule: rule.name, mst: rule.mst, label: sec.label, title: sec.title, delegation: delegation.slice(0, 2) });
          continue;
        }
        findings.push({
          verdict, org, reasons,
          rule: { name: rule.name, mst: rule.mst, effective: rule.effective, label: sec.label, title: sec.title, amounts: amts, feeLines: ruleFeeLines.slice(0, 3), relief },
          topics, parents: parents.map((p) => p.name), delegation: delegation.slice(0, 3),
          related: related.sort((a, b) => (a.via === '주제') - (b.via === '주제') || b.ruleOnly.length - a.ruleOnly.length).slice(0, 3),
        });
      }
    }
  }
  const rank = { '고쳐야 함': 0, '확인 필요': 1 };
  findings.sort((a, b) => rank[a.verdict] - rank[b.verdict] || a.org.localeCompare(b.org) || a.rule.name.localeCompare(b.rule.name));
  return { findings, ok };
}

// ── 건강검진에 붙이기: 저장해 둔 별표 글(scripts/byeolpyo-collect.js)로 판정 ─────────────────────
// 별표를 검진마다 받지 않는다 — 대전 시범으로 모아 둔 곳만 본다. 저장본이 없는 기관·PC는 조용히 건너뛴다.
export const byeolpyoDir = () => process.env.BYEOLPYO_DIR || 'D:/법제비서_보관/별표_대전_2026-12';

/** 의견·해제 열쇠 — 규칙 이름과 별표 번호로 (mst는 개정마다 바뀌므로 쓰지 않는다) */
export const annexFeeItemId = (f) => 'f' + crypto.createHash('sha1').update(['fee', key(f?.rule?.name), f?.rule?.label ?? ''].join('\n')).digest('hex').slice(0, 12);

/**
 * 저장본에서 한 기관의 자치법규(조문 + 별표 블록)를 읽는다. 저장본이 없거나 그 기관이 없으면 [].
 * 별표 블록은 text/<flSeq>.json — 자치법규마다 [{ flSeq, title, blocks }]
 */
const loaded = new Map();
// 기관 → 그 기관 줄들의 [시작 바이트, 길이]. 전국 저장본은 1GB가 넘어 글자로 한 번에 읽으면 멈추므로(문자열 길이 한도)
// 16MB씩 읽으며 줄 머리의 "org"만 보고 자리를 적어 둔다 — 파일이 바뀌면(mtimeㆍ크기ㆍ파일 번호) 다시 (2026. 12. 4., 15.)
const fileKey = (file, st) => `${file}|${st.ino}|${st.size}|${st.mtimeMs}`;
const indexes = new Map();
function orgIndex(file, st) {
  const k = fileKey(file, st);
  if (indexes.has(k)) return indexes.get(k);
  const idx = new Map();
  const add = (data, s, e, base) => {
    const m = data.toString('utf8', s, Math.min(e, s + 4000)).match(/"org":("(?:[^"\\]|\\.)*")/);
    if (!m) return;
    const org = JSON.parse(m[1]);
    if (!idx.has(org)) idx.set(org, []);
    idx.get(org).push([base + s, e - s]);
  };
  const fd = fs.openSync(file, 'r');
  try {
    const CH = 16 << 20, buf = Buffer.alloc(CH);
    let pos = 0, carry = Buffer.alloc(0);
    for (;;) {
      const n = fs.readSync(fd, buf, 0, CH, pos);
      if (!n) break;
      const data = carry.length ? Buffer.concat([carry, buf.subarray(0, n)]) : buf.subarray(0, n);
      const base = pos - carry.length;
      let s = 0, i;
      while ((i = data.indexOf(10, s)) !== -1) { add(data, s, i, base); s = i + 1; }
      carry = Buffer.from(data.subarray(s));
      pos += n;
    }
    if (carry.length) add(carry, 0, carry.length, pos - carry.length);
  } finally { fs.closeSync(fd); }
  indexes.clear();
  loaded.clear(); // 색인을 새로 만들었으면 읽어 둔 조례도 옛 것이다
  indexes.set(k, idx);
  return idx;
}
const readLine = (file, [p, len]) => {
  const fd = fs.openSync(file, 'r');
  try { const b = Buffer.alloc(len); fs.readSync(fd, b, 0, len, p); return b.toString('utf8'); } finally { fs.closeSync(fd); }
};

export function loadStoredOrdinances(org, { dir = byeolpyoDir() } = {}) {
  const file = path.join(dir, 'ordinances.jsonl');
  if (!org || !fs.existsSync(file)) return [];
  const st = fs.statSync(file), memoKey = `${fileKey(file, st)}|${org}`;
  if (loaded.has(memoKey)) return loaded.get(memoKey);
  // 일괄 검진은 한 기관씩 차례로 본다 — 앞 기관 것은 버려 메모리가 쌓이지 않게(전국 별표 글은 수 GB)
  if (loaded.size > 2) loaded.clear();
  const ords = [];
  let missing = false;
  for (const at of orgIndex(file, st).get(org) ?? []) {
    const line = readLine(file, at).replace(/\r$/, '');
    if (!line.trim()) continue;
    const o = JSON.parse(line);
    if (o.org !== org) continue;
    o.annexFiles = (o.annexes ?? []).filter((a) => /별표/.test(a.title ?? '') && a.flSeq).map((a) => {
      const f = path.join(dir, 'text', a.flSeq + '.json');
      try { if (fs.existsSync(f)) return { flSeq: a.flSeq, title: a.title, blocks: JSON.parse(fs.readFileSync(f, 'utf8')).blocks }; } catch { /* 아래 */ }
      missing = true;
      return null;
    }).filter(Boolean);
    o.annexBlocks = o.annexFiles.map((a) => a.blocks);
    o.stored = st.mtime.toISOString().slice(0, 10);
    ords.push(o);
  }
  // 아직 받지 못한 별표가 있으면 캐시하지 않는다 — 별표를 뒤늦게 받으면 다음 검진에서 읽게(2026. 12. 15.)
  if (!missing) loaded.set(memoKey, ords);
  return ords;
}

/**
 * 한 기관의 별표 요금 판정 — 저장본에 그 기관 자치법규가 있을 때만. 오류는 삼키고 []를 낸다(검진의 다른 결과에 번지지 않게).
 * @returns findFeeIssues의 findings에 stored(저장한 날)를 단 것
 */
export function storedFeeFindings(org, opts = {}) {
  try {
    const ords = loadStoredOrdinances(org, opts).map((o) => ({ ...o, sections: undefined, feeSections: undefined }));
    return ords.length ? findFeeIssues(ords).findings.map((f) => ({ ...f, stored: ords[0].stored })) : [];
  } catch { return []; }
}

/** 별표 제목에서 요금 이름(“주차요금”, “사용료”) */
export const feeWordOf = (title) => String(title ?? '').match(/[가-힣]{0,4}(?:요금|사용료|수수료|이용료|관람료|입장료|대여료|대관료|수강료|점용료|광고료|게재료)/)?.[0] ?? '요금';

/** 근거 법령 원문 — 보고서·자세히에 그대로 싣는다 */
export const FEE_BASIS = {
  local156: '지방자치법 제156조제1항: “사용료ㆍ수수료 또는 분담금의 징수에 관한 사항은 조례로 정한다.”',
  local29: '지방자치법 제29조: “지방자치단체의 장은 법령 또는 조례의 범위에서 그 권한에 속하는 사무에 관하여 규칙을 제정할 수 있다.”',
  park9: '주차장법 제9조제2항: “제1항에 따른 주차요금의 요율 및 징수방법 등은 해당 지방자치단체의 조례로 정한다.”',
  park14: '주차장법 제14조제2항: “특별시장ㆍ광역시장, 시장ㆍ군수 또는 구청장이 설치한 노외주차장의 주차요금의 요율과 징수방법에 관하여 필요한 사항은 해당 지방자치단체의 조례로 정한다.”',
};
export const feeBasisLines = (f) => [FEE_BASIS.local156, FEE_BASIS.local29, ...((f?.topics ?? []).includes('주차') ? [FEE_BASIS.park9, FEE_BASIS.park14] : [])];
