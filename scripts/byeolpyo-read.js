// 받은 별표 파일 읽기 — byeolpyo-collect.js와 byeolpyo-refresh.js가 함께 쓴다
import { extractBlocks } from '../src/extract/index.js';

/**
 * 한글(HWP 5.0·HWPX)은 기존 추출기로. 오래된 별표 가운데 EUC-KR 글 파일로 올라온 것(“[별표 1]”로 시작)은 줄마다 문단으로.
 * HWP 3.0(“HWP Document File”)·그림(JPEG)·안내 화면(HTML)은 읽지 못한 것으로 남긴다.
 */
export function readAnnex(buf) {
  try { return extractBlocks(buf, { imageTables: true, spreadsheet: true }); } catch (e) {
    const head = buf.subarray(0, 64).toString('latin1');
    if (/^HWP /.test(head)) throw new Error('HWP 3.0 형식(읽지 못함)');
    if (buf[0] === 0xff && buf[1] === 0xd8) throw new Error('그림(JPEG) 별표(읽지 못함)');
    if (/^\s*</.test(head)) throw new Error('법제처가 파일 대신 안내 화면을 돌려줌');
    const text = new TextDecoder('euc-kr').decode(buf);
    if (!/별표/.test(text.slice(0, 200))) throw e;
    return { format: 'text-euckr', blocks: text.split(/\r?\n/).map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim()).map((l) => ({ type: 'para', text: l })) };
  }
}
