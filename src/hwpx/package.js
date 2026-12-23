/**
 * HWPX 읽기·쓰기 — 원본 파일 구성(순서·이름)은 그대로 두고 본문 XML만 바꿔 다시 묶는다.
 * mimetype은 맨 앞, 무압축이어야 한글이 HWPX로 인식한다.
 */
import fs from 'node:fs';
import zlib from 'node:zlib';
import { readZipEntries } from '../extract/zip.js';

/** XML 글자 이스케이프 (& < >) */
// XML에 쓸 수 없는 글자는 뺀다 — 한글ㆍ워드에서 붙여 넣은 글의 줄 나눔(U+000B)ㆍ쪽 나눔(U+000C)이 섞이면 한글 파일이 열리지 않았다(2026. 12. 22.). 두 글자는 빈칸으로
const xmlSafe = (s) => String(s).replace(/[\u000b\u000c]/g, ' ')
  .replace(/[\u0000-\u0008\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '');
export const xmlEsc = (s) => xmlSafe(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// zlib.crc32는 Node 20.15부터 — 그 전 버전에서도 한글 파일을 저장하도록 표로 계산한다
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf);
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function readHwpx(file) {
  const buf = fs.readFileSync(file);
  const zip = readZipEntries(buf);
  // 항목은 처음 쓸 때 푼다 — 서식 확인(inspectForm)은 본문 섹션만 풀고, 저장(writeHwpx)할 때 나머지를 푼다.
  // 푼 크기 합계는 readZipEntries가 막는다(200MB)
  const entries = [...zip.entries()].map(([name, get]) => {
    let data;
    return { name, get data() { return (data ??= get()); }, set data(v) { data = v; } };
  });
  return {
    entries,
    get(name) { return entries.find((e) => e.name === name)?.data.toString('utf8'); },
    set(name, text) { const e = entries.find((x) => x.name === name); e.data = Buffer.from(text, 'utf8'); },
  };
}

function dosTime(d = new Date()) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

export function writeHwpx(pkg, file) {
  fs.writeFileSync(file, zipBuffer(pkg.entries));
}

/** [{ name, data }] → zip 파일 내용(mimetype은 맨 앞에 압축 없이) — 한글 파일과 엑셀 파일(src/xlsx-write.js)이 함께 쓴다 */
export function zipBuffer(entries) {
  const locals = [], centrals = [];
  let offset = 0;
  const { time, date } = dosTime();
  const ordered = [...entries].sort((a, b) => (a.name === 'mimetype' ? -1 : b.name === 'mimetype' ? 1 : 0));
  for (const e of ordered) {
    const name = Buffer.from(e.name, 'utf8');
    const store = e.name === 'mimetype' || /\.(png|jpe?g|gif|bmp)$/i.test(e.name);
    const body = store ? e.data : zlib.deflateRawSync(e.data);
    const crc = crc32(e.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(store ? 0 : 8, 8); local.writeUInt16LE(time, 10); local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(e.data.length, 22);
    local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(store ? 0 : 8, 10); cen.writeUInt16LE(time, 12); cen.writeUInt16LE(date, 14);
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(body.length, 20); cen.writeUInt32LE(e.data.length, 24);
    cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42);
    locals.push(local, name, body);
    centrals.push(cen, name);
    offset += 30 + name.length + body.length;
  }
  const cenSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(ordered.length, 8); end.writeUInt16LE(ordered.length, 10);
  end.writeUInt32LE(cenSize, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}
