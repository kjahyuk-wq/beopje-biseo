/**
 * 부서별 배정표 — 건강검진 결과를 소관 부서별로 나눈 엑셀(2026. 12. 9.).
 * 보고서와 같은 항목(src/report/checkup-items.js)으로 만든다: ‘고칠 곳’(1)과 ‘확인할 곳’(2)만, 참고(3)·접어 둔 것은 넣지 않는다.
 * 한 항목에 부서가 여럿이면(위임 공백 — 그 법령을 인용한 조례마다 부서) 부서마다 한 줄.
 * 부서를 모르는 항목은 ‘(부서 모름)’ — 법제처 자료에 부서가 비어 있는 기관이 많다.
 */
import { checkupItems } from '../report/checkup-items.js';
import { xlsxBuffer } from '../xlsx-write.js';

const BUCKET = { 1: '고칠 곳', 2: '확인할 곳' };
const NO_DEPT = '(부서 모름)';
const ko = (a, b) => String(a).localeCompare(String(b), 'ko');

/** 배정표 줄 [{ dept, bucket, name, where, prob, todo, basis }] — 부서, 구분, 조례 이름 순 */
export function deptRows(r, opts = {}) {
  const rows = [];
  for (const x of checkupItems(r, opts)) {
    if (!BUCKET[x.bucket]) continue;
    const depts = [...new Set((x.depts ?? []).filter((d) => typeof d === 'string' && d))];
    const basis = (x.basis ?? []).map(([k, v]) => `${k}: ${v}`).join('\n');
    for (const dept of depts.length ? depts : [NO_DEPT]) {
      rows.push({ dept, bucket: BUCKET[x.bucket], name: x.group?.name ?? '', where: [x.where, x.sub].filter(Boolean).join(' '), prob: x.prob ?? '', todo: x.todo ?? '', basis });
    }
  }
  return rows.sort((a, b) => (a.dept === NO_DEPT) - (b.dept === NO_DEPT) || ko(a.dept, b.dept) || ko(a.bucket, b.bucket) || ko(a.name, b.name));
}

/** 부서별 요약 [{ dept, ords, fix, check }] — 많은 순 */
export function deptSummary(rows) {
  const by = new Map();
  for (const x of rows) {
    const m = by.get(x.dept) ?? { dept: x.dept, ords: new Set(), fix: 0, check: 0 };
    m.ords.add(x.name);
    if (x.bucket === '고칠 곳') m.fix++; else m.check++;
    by.set(x.dept, m);
  }
  return [...by.values()].map((m) => ({ ...m, ords: m.ords.size })).sort((a, b) => (a.dept === NO_DEPT) - (b.dept === NO_DEPT) || b.fix + b.check - (a.fix + a.check) || ko(a.dept, b.dept));
}

/** 엑셀 내용(Buffer) — 시트: 부서별 요약, 배정표, 안내 */
export function deptSheetXlsx(r, opts = {}) {
  const rows = deptRows(r, opts);
  const sum = deptSummary(rows);
  const org = r.home?.org ?? '';
  const day = r.dataMain ?? r.date ?? '';
  return xlsxBuffer([
    { name: '부서별 요약', widths: [24, 10, 10, 12, 10], rows: [['부서', '조례·규칙 수', '고칠 곳', '확인할 곳', '합계'],
      ...sum.map((m) => [m.dept, m.ords, m.fix, m.check, m.fix + m.check]),
      ['합계', new Set(rows.map((x) => x.name)).size, rows.filter((x) => x.bucket === '고칠 곳').length, rows.filter((x) => x.bucket !== '고칠 곳').length, rows.length]] },
    { name: '배정표', widths: [18, 11, 38, 16, 44, 40, 50, 22], fill: 7, filter: true, rows: [['부서', '구분', '조례·규칙', '조', '무엇이 문제인가', '할 일', '근거', '처리 결과(부서 기재)'],
      ...rows.map((x) => [x.dept, x.bucket, x.name, x.where, x.prob, x.todo, x.basis, ''])] },
    { name: '안내', widths: [100], rows: [['안내'],
      [`${org} 자치법규 건강검진(법제비서) 결과를 소관 부서별로 나눈 표입니다. 법제처 자료 기준일: ${day}`],
      ['고칠 곳: 옛 법령 이름, 삭제된 조문 인용처럼 고쳐야 할 곳입니다.'],
      ['확인할 곳: 담당 부서가 법령을 보고 판단할 곳입니다(권리 제한 조항은 법률 위임 근거 확인).'],
      ['참고 등급(띄어쓰기, 약칭 등)은 넣지 않았습니다. 전체는 건강검진 보고서에서 볼 수 있습니다.'],
      [`부서를 모르는 항목은 ‘${NO_DEPT}’으로 모았습니다. 법제처 자료에 담당 부서가 비어 있는 자치법규입니다.`],
      ['처리 결과 칸(노란 칸)에 “개정 예정(○월)”, “문제 없음(사유)” 등을 적어 회신하면 됩니다.']] },
  ]);
}
