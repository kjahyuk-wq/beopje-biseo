/**
 * 부서별 배정표 — 건강검진 결과를 소관 부서별로 나눈 엑셀(2026. 12. 9.).
 * 보고서와 같은 항목(src/report/checkup-items.js)으로 만든다: ‘고칠 곳’(1)과 ‘확인할 곳’(2)만, 참고(3)는 넣지 않는다.
 * 보고서가 접어 두는 ‘자동 판정이 어려운 것’(권리 제한·의무)은 부서가 볼 일이라 ‘확인할 곳’에 넣는다.
 * 한 항목에 부서가 여럿이면(위임 공백 — 그 법령을 인용한 조례마다 부서) 부서마다 한 줄.
 * 부서를 모르는 항목은 ‘(부서 모름)’ — 법제처 자료에 부서가 비어 있는 기관이 많다.
 */
import { checkupItems } from '../report/checkup-items.js';
import { xlsxBuffer } from '../xlsx-write.js';

const BUCKET = { 1: '고칠 곳', 2: '확인할 곳' };
export const NO_DEPT = '(부서 모름)';
const ko = (a, b) => String(a).localeCompare(String(b), 'ko');

/** 배정표 줄 [{ dept, bucket, name, where, prob, todo, basis }] — 부서, 구분, 조례 이름 순 */
export function deptRows(r, opts = {}) {
  const rows = [];
  for (const x of opts.items ?? checkupItems(r, opts)) {
    if (!BUCKET[x.bucket]) continue;
    const depts = [...new Set((x.depts ?? []).filter((d) => typeof d === 'string' && d))];
    const basis = (x.basis ?? []).map(([k, v]) => `${k}: ${v}`).join('\n');
    for (const dept of depts.length ? depts : [NO_DEPT]) {
      rows.push({ dept, bucket: BUCKET[x.bucket], name: x.group?.name ?? '', where: [x.where, x.sub].filter(Boolean).join(' '), prob: x.prob ?? '', todo: x.todo ?? '', basis, ...(x.isNew ? { isNew: true } : {}) });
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

const dotted = (d) => String(d ?? '').replace(/^(\d{4})-0?(\d+)-0?(\d+).*$/, '$1. $2. $3.');
/** 소관 부서에 보내는 검토 요청 공문 문안 — 문서번호와 기한은 담당자가 채운다. 배정표와 같은 줄에서 센 수만 쓴다 */
export function requestText(r, rows) {
  const n = (f) => rows.filter(f).length, ords = new Set(rows.map((x) => x.name)).size;
  const depts = new Set(rows.map((x) => x.dept).filter((d) => d !== NO_DEPT)).size, none = n((x) => x.dept === NO_DEPT);
  return [
    '제목  자치법규 점검 결과 검토 요청',
    '',
    '1. 관련: (관련 문서번호)',
    `2. ${r.home?.org ?? '우리 기관'} 자치법규를 현행 법령과 대조하여 점검한 결과를 알려 드리니, 소관 부서에서는 붙임 배정표의 해당 항목을 검토하고 ‘처리 결과’ 칸을 작성하여 20○○. ○. ○.까지 제출하여 주시기 바랍니다.`,
    `  가. 점검 기준일: ${dotted(r.dataMain ?? r.date) || '20○○. ○. ○.'} (법제처 국가법령정보센터 자료)`,
    `  나. 검토 대상: 자치법규 ${ords.toLocaleString()}건의 ${rows.length.toLocaleString()}개 항목(고칠 곳 ${n((x) => x.bucket === '고칠 곳').toLocaleString()}, 확인할 곳 ${n((x) => x.bucket !== '고칠 곳').toLocaleString()})${depts ? `, ${depts.toLocaleString()}개 부서` : ''}`,
    '  다. 제출 내용: 개정 필요 여부와 개정 예정 시기. 개정하지 않는 경우 그 사유와 근거 조문',
    '  라. 유의 사항: 자동 점검 결과이므로 법령 원문을 확인한 뒤 판단하여 주시기 바랍니다.',
    ...(none ? [`      ※ 소관 부서가 확인되지 않은 ${none.toLocaleString()}개 항목은 해당 부서에서 부서명을 적어 함께 제출`] : []),
    '',
    '붙임  부서별 배정표 1부.  끝.',
  ];
}

/** 엑셀 내용(Buffer) — opts.reply: 줄 → 받은 회신(법제 담당자가 받을 때만, dept-map.js replyOf). 시트: 부서별 요약, 배정표, (새로 생긴 것), 안내(요청 공문 문안 포함) */
export function deptSheetXlsx(r, opts = {}) {
  const rows = deptRows(r, opts), reply = opts.reply ?? (() => '');
  const sum = deptSummary(rows);
  const org = r.home?.org ?? '';
  const fresh = rows.filter((x) => x.isNew); // 지난 검진 뒤 새로 생긴 것만 따로 — 두 번째 검진부터는 이 시트만 보내면 된다
  const day = r.dataMain ?? r.date ?? '';
  return xlsxBuffer([
    { name: '부서별 요약', widths: [24, 10, 10, 12, 10], rows: [['부서', '조례·규칙 수', '고칠 곳', '확인할 곳', '합계'],
      ...sum.map((m) => [m.dept, m.ords, m.fix, m.check, m.fix + m.check]),
      ['합계', new Set(rows.map((x) => x.name)).size, rows.filter((x) => x.bucket === '고칠 곳').length, rows.filter((x) => x.bucket !== '고칠 곳').length, rows.length]] },
    { name: '배정표', widths: [18, 11, 38, 16, 44, 40, 50, 22], fill: 7, filter: true, rows: [['부서', '구분', '조례·규칙', '조', '무엇이 문제인가', '할 일', '근거', '처리 결과(부서 기재)'],
      ...rows.map((x) => [x.dept, x.bucket, x.name, x.where, x.prob, x.todo, x.basis, reply(x)])] },
    ...(fresh.length ? [{ name: '새로 생긴 것', widths: [18, 11, 38, 16, 44, 40, 50, 22], fill: 7, filter: true, rows: [['부서', '구분', '조례·규칙', '조', '무엇이 문제인가', '할 일', '근거', '처리 결과(부서 기재)'],
      ...fresh.map((x) => [x.dept, x.bucket, x.name, x.where, x.prob, x.todo, x.basis, reply(x)])] }] : []),
    { name: '안내', widths: [100], rows: [['안내'],
      [`${org} 자치법규 건강검진(법제비서) 결과를 소관 부서별로 나눈 표입니다. 법제처 자료 기준일: ${day}`],
      ['고칠 곳: 옛 법령 이름, 삭제된 조문 인용처럼 고쳐야 할 곳입니다.'],
      ['확인할 곳: 담당 부서가 법령을 보고 판단할 곳입니다(권리 제한 조항은 법률 위임 근거 확인).'],
      ['참고 등급(띄어쓰기, 약칭 등)은 넣지 않았습니다. 전체는 건강검진 보고서에서 볼 수 있습니다.'],
      ['건강검진 보고서와 숫자가 다른 까닭: 이 표는 줄 수를 셉니다(보고서는 한 항목 안의 곳 수). 보고서가 따로 접어 두는 ‘자동 판정이 어려운 것’(권리 제한·의무 조항)도 여기서는 ‘확인할 곳’에 넣었습니다. 부서가 여럿인 항목은 부서마다 한 줄입니다.'],
      [`부서를 모르는 항목은 ‘${NO_DEPT}’으로 모았습니다. 법제처 자료에 담당 부서가 비어 있는 자치법규입니다.`],
      ...(fresh.length ? [[`‘새로 생긴 것’ 시트: 지난 검진 뒤 새로 나온 ${fresh.length}줄만 모았습니다(배정표에도 들어 있습니다).`]] : []),
      ['부서가 비었거나 틀리면 배정표의 ‘부서’ 칸을 고쳐 법제비서 설정 → 기관 설정 → 소관 부서에 올리세요. 다음 검진부터 그대로 나눕니다(법제 담당자).'],
      ['처리 결과 칸(노란 칸)에 “개정 예정(○월)”, “문제 없음(사유)” 등을 적어 회신하면 됩니다.'],
      ...(rows.length ? [[''], ['소관 부서에 보낼 공문 문안(문서번호와 기한을 채워 쓰세요)'], ...requestText(r, rows).map((t) => [t])] : [])] },
  ]);
}
