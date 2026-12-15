/**
 * 법령 개정 감시 정답지 채점용 — 훈령·예규(자치법규정보시스템 ELIS) 읽기를 사례가 적어 둔 훈령으로 바꿔 끼운다.
 * 사례에 훈령(dirs)이 있을 때만 켜지고, 없으면 훈령은 보지 않는다(네트워크를 쓰지 않는다).
 */
export * from '../../src/law/elis.js';

const S = () => globalThis.__upstreamGold ?? null;
export const elisEnabled = () => !!S()?.dirs?.length;
export const listOrgDirectives = async () => (S()?.dirs ?? []).map((d) => ({ alrNo: d.mst.replace(/^elis:/, ''), histNo: '1', name: d.name, kind: d.kind, org: d.org, revisedAt: d.effective, department: d.department }));
export const getDirective = async (item) => S().dirs.find((d) => d.mst === 'elis:' + item.alrNo);
