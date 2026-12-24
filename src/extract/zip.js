/**
 * 최소 ZIP 리더 — HWPX는 zip 컨테이너라 섹션 XML만 꺼내면 된다.
 * 로컬 헤더의 크기 필드는 데이터 디스크립터를 쓰면 0일 수 있어 중앙 디렉터리를 기준으로 읽는다.
 * 일부 프로그램은 작은 파일도 ZIP64 형식으로 저장하므로 ZIP64 끝 레코드·확장 필드도 읽는다.
 */
import zlib from 'node:zlib';
import { limitError } from './limits.js';

const SIG_EOCD = 0x06054b50;
const SIG_CEN = 0x02014b50;
const SIG_EOCD64_LOC = 0x07064b50;
const SIG_EOCD64 = 0x06064b50;
const MAX32 = 0xffffffff;

const u64 = (buf, off) => Number(buf.readBigUInt64LE(off));

// 압축 폭탄·고장 난 파일 막기 — node는 한 줄로 돌아, 파일 하나가 서버 전체를 멈추거나 끌 수 있다
// 항목 하나 50MB(한글 문서 한 섹션은 보통 수 MB 이하), 한 파일에서 푼 크기 합계 200MB, 항목 수 1만 개
export const ZIP_LIMITS = { entry: 50 * 1024 * 1024, total: 200 * 1024 * 1024, entries: 10000 };
const tooBig = (what) => limitError(`${what} 너무 커서 읽지 않았습니다 — 한글·엑셀에서 다시 저장해 올려 주세요.`);

export function readZipEntries(buf, limits = ZIP_LIMITS) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === SIG_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('파일을 읽지 못했습니다. 깨졌거나 한글(.hwpx)·엑셀(.xlsx) 형식이 아닙니다. 원래 프로그램에서 열어 다시 저장한 뒤 올려 주세요.');
  let count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  if ((count === 0xffff || off === MAX32) && eocd >= 20 && buf.readUInt32LE(eocd - 20) === SIG_EOCD64_LOC) {
    const e64 = u64(buf, eocd - 12);
    if (buf.readUInt32LE(e64) !== SIG_EOCD64) throw new Error('ZIP64 끝 레코드를 찾지 못했습니다.');
    count = u64(buf, e64 + 32);
    off = u64(buf, e64 + 48);
  }
  if (count > limits.entries) throw limitError(`압축 파일 안 항목이 너무 많아(${count}개) 읽지 않았습니다 — 한글·엑셀 문서가 맞는지 확인해 주세요.`);
  const entries = new Map();
  let used = 0; // 이 파일에서 지금까지 푼 크기 합계
  for (let n = 0; n < count && off + 46 <= buf.length && buf.readUInt32LE(off) === SIG_CEN; n++) {
    const method = buf.readUInt16LE(off + 10);
    let csize = buf.readUInt32LE(off + 20);
    const usize = buf.readUInt32LE(off + 24);
    const nlen = buf.readUInt16LE(off + 28);
    const xlen = buf.readUInt16LE(off + 30);
    const clen = buf.readUInt16LE(off + 32);
    let local = buf.readUInt32LE(off + 42);
    const name = buf.toString('utf8', off + 46, off + 46 + nlen);
    if (csize === MAX32 || local === MAX32) {
      // ZIP64 확장 필드(0x0001): 32비트 칸이 가득 찬 값만 순서대로(원래 크기, 압축 크기, 로컬 헤더 위치) 들어 있다
      for (let x = off + 46 + nlen, end = x + xlen; x + 4 <= end;) {
        const id = buf.readUInt16LE(x), len = buf.readUInt16LE(x + 2);
        if (id === 1) {
          let p = x + 4;
          if (usize === MAX32) p += 8;
          if (csize === MAX32) { csize = u64(buf, p); p += 8; }
          if (local === MAX32) local = u64(buf, p);
          break;
        }
        x += 4 + len;
      }
    }
    entries.set(name, () => {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + csize);
      // 압축 폭탄 방지: 항목 하나 상한과 남은 합계 예산 중 작은 쪽까지만 푼다
      const room = limits.total - used;
      if (room <= 0) throw tooBig('파일을 풀면(합계 200MB 넘음)');
      let out;
      try {
        out = method === 8 ? zlib.inflateRawSync(data, { maxOutputLength: Math.min(limits.entry, room) }) : Buffer.from(data);
      } catch (e) {
        if (e?.code === 'ERR_BUFFER_TOO_LARGE') throw tooBig(room < limits.entry ? '파일을 풀면(합계 200MB 넘음)' : '파일 안 항목 하나가(50MB 넘음)');
        throw e;
      }
      used += out.length;
      if (used > limits.total) throw tooBig('파일을 풀면(합계 200MB 넘음)');
      return out;
    });
    off += 46 + nlen + xlen + clen;
  }
  return entries;
}
