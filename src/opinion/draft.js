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
    // 줄 수가 다르면 줄 머리(①ㆍ1.ㆍ가.)가 같은 것끼리 — 차례로 짝지으면 한 줄이 빠진 뒤의 멀쩡한 줄이 모두 어긋난다
    const lead = (s) => compact(s).match(/^(?:제\d+조(?:의\d+)?|[①-⑳]|\d+(?:의\d+)?\.|[가-하]\.)/)?.[0] ?? '';
    const at = want.map((_, i) => i);
    if (want.length !== got.length) {
      const N = want.length, M = got.length, T = Array.from({ length: N + 1 }, () => Array(M + 1).fill(0));
      const score = (i, j) => (lead(want[i]) !== lead(got[j]) ? 0 : compact(want[i]) === compact(got[j]) ? 3 : 2);
      for (let i = N - 1; i >= 0; i--) for (let j = M - 1; j >= 0; j--) T[i][j] = Math.max(T[i + 1][j], T[i][j + 1], score(i, j) ? score(i, j) + T[i + 1][j + 1] : 0);
      at.fill(-1);
      for (let i = 0, j = 0; i < N && j < M;) { const s = score(i, j); if (s && T[i][j] === s + T[i + 1][j + 1]) at[i++] = j++; else if (T[i][j] === T[i + 1][j]) i++; else j++; }
      want.forEach((w, i) => { if (at[i] < 0) rowFor(locKey(locs[i]), w, w).reasons.push('개정문에 있는 이 줄이 신·구조문대비표에 없음 — 대비표에 넣을 필요'); });
      const extra = got.filter((_, j) => !at.includes(j));
      if (extra.length) { const row = rowFor(locKey(base ?? locs[0]), extra.join('\n'), '(개정문에 없는 줄)'); row.reasons.push('신·구조문대비표에만 있고 개정문에는 없는 줄 — 하나로 일치시킬 필요'); }
    }
    want.forEach((w, i) => {
      const g = got[at[i]];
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
      // 모법만 인용한 조례의 ‘확인’(impact/parent.js)은 부처에 낼 의견이 아니라 우리 조례 확인 일 — 회신 행을 만들지 않는다(판정은 ‘회신 여부 확인’)
      if (c.parent) continue;
      for (const t of c.targets ?? []) {
        const g = groups.get(t) ?? { target: t, items: [], high: false };
        g.items.push(`${o.org === home.org ? '' : orgLabel(o.org, home) + ' '}「${o.name}」 ${c.article.label}${c.article.title ? `(${c.article.title})` : ''}`);
        g.high ||= c.level === 'high';
        groups.set(t, g);
      }
    }
  }
  const rows = [...groups.values()].map((g) => {
    // 다른 법령(일괄개정ㆍ부칙의 다른 법률 개정)의 조는 “「○○법」 제12조”로 묶인다 — 그 법령의 지시에서 찾는다
    const other = (im.others ?? []).find((L) => g.target.startsWith(`「${L.lawName}」 `));
    const target = other ? g.target.slice(other.lawName.length + 3) : g.target;
    const ops = (other ? other.ops : result.amend.ops).filter((op) => op.loc && locKey(upTo({ ...op.loc, doc: null }, 'jo')) === target);
    const items = [...new Set(g.items)];
    // 이 조에서 조례 위임이 없어졌으면 사유에 적는다 — 조례 조문을 정비할 까닭
    const lostDeleg = (im.local ?? []).some((l) => l.kinds?.includes('위임 없어짐') && !other && locKey(upTo({ ...l.loc, doc: null }, 'jo')) === target);
    return {
      kind: '영향',
      label: g.target,
      provision: [`안 ${g.target}`, ...ops.slice(0, 3).map((op) => '· ' + describeOp({ ...op, loc: { ...op.loc, doc: null } }))].join('\n'),
      // 영향 중간은 부처에 고쳐 달라고 할 문구가 없다 — ‘원안 동의’라고 쓰면 의견과 모순되므로 우리 조례 정비로 대응한다고 적는다
      revision: g.high ? '부칙에 자치법규 정비를 위한 경과조치 또는 시행 유예 반영' : '수정 의견 없음(우리 조례 정비로 대응)',
      reason: `${home.org} 자치법규 ${items.length}건이 이 조항을 인용하고 있음\n` + items.map((s) => `· ${s}`).join('\n')
        + (lostDeleg ? '\n이 조의 조례 위임이 없어짐 — 위임에 기대어 정한 해당 조례 조문 정비 확인' : '')
        + (g.high ? '\n인용 조항의 번호가 바뀌거나 삭제되어 자치법규 인용 문구 정비가 필요함' : '\n개정 내용에 따라 자치법규 정비가 필요할 수 있으므로 시행일 전 정비 기간을 고려해 주기 바람'),
    };
  });
  return [...renameRows(result, home), ...wholeRows(result, home), ...rows];
}

/**
 * 전부개정안ㆍ폐지안 — 조 단위로 묶을 지시가 없으므로 인용 자치법규를 한 줄로(withWhole이 올린 인용).
 *   폐지: 인용 근거가 사라짐 → 경과조치나 대체 근거 요청
 *   전부개정: 조 번호ㆍ내용이 바뀌었을 수 있음 → 시행일 전 정비 기간 고려 요청
 */
function wholeRows(result, home) {
  const kind = result.impact.kind;
  if (kind !== '폐지' && kind !== '전부') return [];
  const hit = result.impact.ordinances.filter((o) => o.citations.some((c) => c.whole === kind && SEV[c.level] >= 2));
  if (!hit.length) return [];
  const law = result.bill.lawName;
  const list = hit.map((o) => `· ${o.org === home.org ? '' : orgLabel(o.org, home) + ' '}「${o.name}」 ${[...new Set(o.citations.filter((c) => c.whole === kind && SEV[c.level] >= 2).map((c) => c.article.label))].join(', ')}`).join('\n');
  return [kind === '폐지' ? {
    kind: '영향',
    label: '폐지',
    provision: `안 전체\n· 「${law}」 폐지`,
    revision: '부칙에 자치법규 정비를 위한 경과조치 반영 또는 대신할 근거 법령 명시',
    reason: `${home.org} 자치법규 ${hit.length}건이 「${law}」을(를) 인용하고 있어 법이 폐지되면 인용 근거가 사라짐 — 조례 정비(개정 또는 폐지) 필요\n${list}`,
  } : {
    kind: '영향',
    label: '전부개정',
    provision: `안 전체\n· 「${law}」 전부개정(조문 체계를 새로 짬)`,
    revision: '부칙에 자치법규 정비를 위한 경과조치 또는 시행 유예 반영',
    reason: `${home.org} 자치법규 ${hit.length}건이 「${law}」의 조를 번호로 인용하고 있음 — 전부개정으로 조 번호ㆍ내용이 바뀌었는지 확인하고 정비 필요\n${list}`,
  }];
}
const SEV = { high: 3, medium: 2, low: 1, none: 0 };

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

/**
 * 지자체에 닿는 조항 → 참고(회신서에는 넣지 않음). 조례 위임이 새로 생기거나 없어지면 우리 할 일(조례 제정ㆍ정비)을 앞에 적는다 —
 * 부처에 낼 의견은 아니지만 담당자가 놓치면 안 된다(입법예고 정답지 1차 d-01ㆍo-11, 2026. 12. 16. 판단).
 */
const KIND_TEXT = { 재정: '지방자치단체 재정에 닿음(보조ㆍ부담) — 재정 영향을 소관 부서가 판단', '사무 바뀜': '지방자치단체 사무ㆍ권한이 바뀜(바꾸기 전 글에만 있음) — 업무ㆍ조직ㆍ수입 영향을 소관 부서가 판단', '사무 없어짐': '지방자치단체에 닿는 조항이 삭제됨 — 업무ㆍ재정 영향을 소관 부서가 판단' };
function localRows(result) {
  return (result.impact?.local ?? []).map((l) => {
    const why = [l.todo ? `우리 할 일: ${l.todo}` : null, ...(l.kinds ?? []).map((k) => KIND_TEXT[k]).filter(Boolean)];
    return {
      kind: '참고',
      todo: !!l.todo,
      label: (l.loc.doc ? `「${l.loc.doc}」 ` : '') + locKey({ ...l.loc, doc: null }) + (l.part ? ` ${l.part}` : ''),
      provision: l.snippet,
      revision: '',
      // 종류를 알면 그 글만, 모르면 예전처럼 “지방자치단체를 직접 언급”
      reason: (why.some(Boolean) ? [...why, `(언급: ${l.keywords.join(', ')})`] : [`지방자치단체를 직접 언급(${l.keywords.join(', ')}) — 사무·재정 부담이 생기는지 소관 부서가 판단`]).filter(Boolean).join('\n'),
    };
  });
}

export function draftOpinions(result) {
  if (result.check.summary.mode !== 'article') return { rows: [], notes: [] };
  // 자구 오류는 부처 법제 심사에서 걸러지므로 회신 의견으로 내지 않는다 — 보고서 참고로만
  const wording = wordingRows(result).map((r) => ({ ...r, kind: '자구' }));
  return { rows: impactRows(result), notes: [...localRows(result), ...wording] };
}
