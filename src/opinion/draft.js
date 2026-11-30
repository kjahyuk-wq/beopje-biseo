/**
 * 검토의견 초안 — 규칙으로 뽑을 수 있는 의견만 만든다. 사람이 고쳐 쓰는 출발점이다.
 *
 *   영향  개정 조항을 인용한 우리 기관 조례·규칙(영향 높음·중간) — 자치법규 정비 기간 고려 요청  → 서식에 넣음
 *   참고  지자체를 직접 언급하는 조항, 자구 오류(개정문↔대비표 불일치·깨진 글자·대통령령 오기)
 *         → 보고서에만. 자구는 부처 법제 심사에서 걸러지므로 회신 의견감이 아니다.
 *
 * 의견이 하나도 없으면 회신하지 않는다 (의견조회 공문: 기한 내 미회신 시 의견 없음으로 처리).
 */
import { compact, normSpace, circledNum } from '../bill/text.js';
import { locKey, upTo } from '../bill/location.js';
import { describeOp } from '../bill/amend-text.js';
import { resolveHome, orgLabel } from '../home.js';

const JAMO = /[ᄀ-ᇿ]+/;
const TYPO_DECREE = /대통령으로(\s*정(?:하|한|함))/g;

/** 신설 본문 줄의 위치 (조 머리·①·1.·가.를 따라가며) */
function lineLocs(lines, base) {
  let cur = { ...base };
  return lines.map((line) => {
    const s = line.trim();
    let m;
    if ((m = s.match(/^제(\d+)조(?:의(\d+))?\s*\([^)]*\)\s*([①-⑳㉑-㉟㊱-㊿])?/))) cur = { ...upTo(base, 'jo'), jo: +m[1], joSub: +(m[2] || 0), hang: m[3] ? circledNum(m[3]) : 0 };
    else if ((m = s.match(/^([①-⑳㉑-㉟㊱-㊿])/))) cur = { ...upTo(cur, 'jo'), hang: circledNum(m[1]) };
    else if ((m = s.match(/^(\d+)(?:의(\d+))?\.\s/))) cur = { ...upTo(cur, 'hang'), ho: +m[1], hoSub: +(m[2] || 0) };
    else if ((m = s.match(/^([가나다라마바사아자차카타파하])\.\s/))) cur = { ...upTo(cur, 'ho'), mok: '가나다라마바사아자차카타파하'.indexOf(m[1]) + 1 };
    return { ...cur };
  });
}

const shortDiff = (a, b) => {
  // 서로 다른 부분만 앞뒤 몇 글자와 함께
  let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let q = 0; while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
  const ctx = 6;
  const cut = (s) => (p > ctx ? '…' : '') + s.slice(Math.max(0, p - ctx), s.length - q + ctx) + (q > ctx ? '…' : '');
  return [cut(a), cut(b)];
};

/** 자구 의견: 줄 단위로 모은다 (같은 줄의 여러 문제는 한 행으로) */
function wordingRows(result) {
  const rows = new Map(); // label → row
  const rowFor = (label, provision, revision) => {
    if (!rows.has(label)) rows.set(label, { kind: '자구', label, provision: `안 ${label}\n${provision}`, revision, reasons: [] });
    return rows.get(label);
  };
  for (const x of result.check.issues) {
    if (!x.lines) continue;
    const { want, got, base } = x.lines;
    const locs = lineLocs(want, base);
    want.forEach((w, i) => {
      const g = got[i];
      if (g == null || compact(w) === compact(g)) return;
      const label = locKey(locs[i]);
      const row = rowFor(label, g, w);
      const [a, b] = shortDiff(normSpace(g), normSpace(w));
      if (JAMO.test(g)) row.reasons.push(`신·구조문대비표에 깨진 글자(‘${g.match(JAMO)[0]}’)가 있음 — 개정문(‘${b}’)에 맞춰 정정 필요`);
      else row.reasons.push(`개정문(‘${b}’)과 신·구조문대비표(‘${a}’)의 문구가 서로 다름 — 하나로 일치시킬 필요`);
    });
  }
  // “대통령으로 정하는” — 개정문 본문 기준
  result.amend.ops.forEach((op) => {
    if (!op.body?.length) return;
    const locs = lineLocs(op.body, op.loc);
    op.body.forEach((line, i) => {
      if (!TYPO_DECREE.test(line)) return;
      TYPO_DECREE.lastIndex = 0;
      const label = locKey(locs[i]);
      const row = rowFor(label, line, line);
      row.revision = row.revision.replace(TYPO_DECREE, '대통령령으로$1');
      row.reasons.push('“대통령으로 정하는” — 하위법령 위임 문구이므로 “대통령령으로 정하는”의 오기로 보임');
    });
  });
  // 그 밖의 대조 오류 (적용 결과 불일치·누락 등) — 줄 짝이 없는 것
  for (const x of result.check.issues) {
    if (x.lines || x.level !== 'error' || /깨진 글자/.test(x.title)) continue;
    rows.set(x.title, { kind: '자구', label: x.title.split(':')[0], provision: x.context ?? '', revision: '(확인 필요)', reasons: [`${x.title}${x.detail ? ' — ' + x.detail : ''}`] });
  }
  return [...rows.values()].map((r) => ({ ...r, reason: [...new Set(r.reasons)].join('\n') }));
}

/** 영향 의견: 인용된 개정 조항별로 조례를 묶는다 */
function impactRows(result) {
  const im = result.impact;
  if (!im?.ordinances?.length) return [];
  const home = resolveHome(im.home ?? '대전광역시');
  const groups = new Map(); // 개정 조항(조 단위) → { ords: [], high }
  for (const o of im.ordinances) {
    for (const c of o.citations) {
      if (c.level !== 'high' && c.level !== 'medium') continue;
      for (const t of c.targets ?? []) {
        const g = groups.get(t) ?? { target: t, items: [], high: false };
        g.items.push(`${o.org === home.org ? '' : orgLabel(o.org, home) + ' '}「${o.name}」 ${c.article.label}(${c.article.title})`);
        g.high ||= c.level === 'high';
        groups.set(t, g);
      }
    }
  }
  const rows = [...groups.values()].map((g) => {
    const ops = result.amend.ops.filter((op) => op.loc && locKey(upTo({ ...op.loc, doc: null }, 'jo')) === g.target);
    const items = [...new Set(g.items)];
    return {
      kind: '영향',
      label: g.target,
      provision: [`안 ${g.target}`, ...ops.slice(0, 3).map((op) => '· ' + describeOp({ ...op, loc: { ...op.loc, doc: null } }))].join('\n'),
      revision: g.high ? '부칙에 자치법규 정비를 위한 경과조치 또는 시행 유예 반영' : '원안 동의',
      reason: `${home.org} 자치법규 ${items.length}건이 이 조항을 인용하고 있음\n` + items.map((s) => `· ${s}`).join('\n')
        + (g.high ? '\n인용 조항의 번호가 바뀌거나 삭제되어 자치법규 인용 문구 정비가 필요함' : '\n개정 내용에 따라 자치법규 정비가 필요할 수 있으므로 시행일 전 정비 기간을 고려해 주기 바람'),
    };
  });
  return [...renameRows(result, home), ...rows];
}

/**
 * 제명 개정: 법 이름이 바뀌면 인용한 자치법규는 어느 조를 인용했든 제명을 고쳐야 한다 — withRename이 높음으로 올린 인용을 한 줄로.
 * (조 단위로 묶는 영향 행에는 묶을 조가 없어 빠지던 것)
 */
function renameRows(result, home) {
  const rename = result.amend.ops.find((op) => op.type === 'rename');
  if (!rename) return [];
  const renamed = result.impact.ordinances.filter((o) => o.citations.some((c) => c.level === 'high' && /^인용한 법령의 제명이 바뀜/.test(c.reasons?.[0] ?? '')));
  if (!renamed.length) return [];
  const [from, to] = rename.pairs[0];
  // 실제 범위대로 — 시·도면 소속 시·군·구 자치법규도 섞인다: “대전광역시·자치구 자치법규 11건(시 3·자치구 8)”
  const own = renamed.filter((o) => o.org === home.org).length, others = renamed.length - own;
  const local = home.local ?? '시·군·구';
  const scope = others ? `${home.org}·${local} 자치법규 ${renamed.length}건(${own ? `${home.unit ?? '본청'} ${own}·` : ''}${local} ${others})` : `${home.org} 자치법규 ${renamed.length}건`;
  return [{
    kind: '영향',
    label: '제명',
    provision: `안 제명\n· 제명: “${from}” → “${to}”`,
    revision: '부칙에 자치법규 정비를 위한 경과조치 또는 시행 유예 반영',
    reason: `인용 자치법규 ${renamed.length}건 제명 정비 필요 — ${scope}이 「${from}」을(를) 인용하고 있음\n`
      + renamed.map((o) => `· ${o.org === home.org ? '' : orgLabel(o.org, home) + ' '}「${o.name}」`).join('\n'),
  }];
}

function localRows(result) {
  return (result.impact?.local ?? []).map((l) => ({
    kind: '참고',
    label: locKey(l.loc) + (l.part ? ` ${l.part}` : ''),
    provision: l.snippet,
    revision: '',
    reason: `지방자치단체를 직접 언급(${l.keywords.join(', ')}) — 사무·재정 부담이 생기는지 소관 부서가 판단`,
  }));
}

export function draftOpinions(result) {
  if (result.check.summary.mode !== 'article') return { rows: [], notes: [] };
  // 자구 오류는 부처 법제 심사에서 걸러지므로 회신 의견으로 내지 않는다 — 보고서 참고로만
  const wording = wordingRows(result).map((r) => ({ ...r, kind: '자구' }));
  return { rows: impactRows(result), notes: [...localRows(result), ...wording] };
}
