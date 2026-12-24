/**
 * AI로 보내기 전 가림 — 의안·조례 글에 든 주민등록번호·전화번호·전자우편 꼴을 〔전화번호1〕 같은 표시로 바꿔 보내고,
 * 받은 답에 그 표시가 있으면 원래 글로 되돌린다(조문의 번호가 가림 표시로 바뀐 채 개정안에 들어가지 않게).
 * 되돌릴 짝은 요청 하나가 도는 동안 메모리에만 둔다. 이름·주소는 꼴로 가려낼 수 없어 가리지 않는다.
 * 저장된 답(replay)과 답 저장 열쇠(cache)는 이 앞에서 정해지므로 바뀌지 않는다.
 */
import { CONTACTS } from '../contacts.js';

export function hideContacts(text) {
  const back = new Map(), seen = new Map();
  let out = String(text ?? ''), n = 0;
  const src = out;
  for (const [label, re] of CONTACTS) {
    out = out.replace(re, (raw) => {
      if (seen.has(raw)) return seen.get(raw);
      let mark;
      do { mark = `〔${label}${++n}〕`; } while (src.includes(mark)); // 원문에 같은 글이 있으면 다음 번호로
      seen.set(raw, mark); back.set(mark, raw);
      return mark;
    });
  }
  return { text: out, back };
}

function restore(v, back) {
  if (typeof v === 'string') return v.replace(/〔(?:주민번호|전자우편|전화번호)\d+〕/g, (m) => back.get(m) ?? m);
  if (Array.isArray(v)) return v.map((x) => restore(x, back));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, restore(x, back)]));
  return v;
}

/** 실제 AI 공급자를 감싼다 */
export function withHiddenContacts(inner) {
  return {
    ...inner,
    async generateJson(req) {
      const { text, back } = hideContacts(req.user);
      if (!back.size) return inner.generateJson(req);
      const res = await inner.generateJson({ ...req, user: text, system: `${req.system}\n\n자료의 〔전화번호1〕처럼 〔 〕로 묶은 표시는 개인정보를 가린 자리입니다. 옮겨 적을 때는 표시를 글자 그대로 두세요.` });
      return { ...res, data: restore(res.data, back) };
    },
  };
}
