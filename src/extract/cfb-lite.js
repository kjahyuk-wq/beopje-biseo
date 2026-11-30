/**
 * OLE 복합문서(CFB) 읽기 — 부품 cfb가 설치되지 않은 PC를 위한 작은 대체본 (읽기만, HWP 5.0에 쓰는 만큼).
 * 인터넷이 막혀 npm install을 못 해도 법제처 별표(대개 HWP 5.0)를 읽어 ① 조례 고치기 예시가 끝까지 되게.
 * 부품 cfb가 있으면 그것을 쓰고(hwp5.js), 이 파일은 없을 때만 쓴다. 결과 모양은 cfb와 같게: { FullPaths, FileIndex[{ name, type, content }] }
 *
 * 형식(MS-CFB): 512바이트 머리 → 섹터(512 또는 4096바이트) 연결 목록(FAT) → 디렉터리(128바이트 항목, 레드블랙 트리) →
 * 4096바이트보다 작은 스트림은 루트 항목의 ‘작은 스트림’ 안에 64바이트 작은 섹터(miniFAT)로 들어 있다.
 *
 * 고장 난(또는 일부러 꾸민) 파일 막기: node는 한 줄로 돌아가므로 끝없는 반복·메모리 폭주는 서버의 모든 작업을 멈춘다.
 * 그래서 섹터 수는 파일 크기로 정해지는 최대치를 넘지 못하게, 연결에서 이미 지난 섹터를 다시 만나면 멈추고,
 * 스트림 크기·디렉터리 항목 수·읽은 바이트 합계에 상한을 둔다. 이상하면 부품 cfb처럼 곧바로 오류를 낸다.
 */
const END = 0xfffffffe;
const FREE = 0xffffffff;
const MAX_STREAM = 60 * 1024 * 1024; // 스트림 하나의 크기 상한 = 업로드 상한(server.js MAX_BODY 60MB)
const MAX_ENTRIES = 1 << 16; // 디렉터리 항목 수 상한 (HWP 파일은 수십 개)
const broken = (what) => new Error(`OLE 복합문서의 ${what} 고장 났습니다.`);

export function read(buf) {
  if (buf.length < 512 || buf.readUInt32LE(0) !== 0xe011cfd0 || buf.readUInt32LE(4) !== 0xe11ab1a1) throw new Error('OLE 복합문서가 아닙니다.');
  const shift = buf.readUInt16LE(0x1e);
  const mshift = buf.readUInt16LE(0x20);
  if ((shift !== 9 && shift !== 12) || mshift !== 6) throw broken('머리(섹터 크기)가');
  const ssz = 1 << shift;
  const msz = 1 << mshift;
  const maxSectors = Math.ceil(buf.length / ssz); // 파일 크기로 정해지는 섹터 수 최대치
  const nFat = buf.readUInt32LE(0x2c);
  const dirStart = buf.readUInt32LE(0x30);
  const cutoff = buf.readUInt32LE(0x38);
  const miniFatStart = buf.readUInt32LE(0x3c);
  let difatNext = buf.readUInt32LE(0x44);
  const difatCount = buf.readUInt32LE(0x48);
  if (nFat > maxSectors || difatCount > maxSectors) throw broken('머리(FAT 수)가');
  const sector = (n) => {
    const off = (n + 1) * ssz;
    if (n >= maxSectors || off >= buf.length) throw broken('섹터 번호가');
    return buf.subarray(off, Math.min(off + ssz, buf.length));
  };

  // FAT 섹터 번호: 머리의 109개 + DIFAT 섹터 연결 (이미 지난 DIFAT 섹터를 다시 만나면 멈춘다)
  const fatSectors = [];
  for (let i = 0; i < 109 && fatSectors.length < nFat; i++) { const s = buf.readUInt32LE(0x4c + i * 4); if (s !== FREE) fatSectors.push(s); }
  const per = ssz / 4;
  const difatSeen = new Set();
  while (difatNext !== END && difatNext !== FREE && fatSectors.length < nFat) {
    if (difatSeen.has(difatNext) || difatSeen.size >= difatCount) throw broken('DIFAT 연결이');
    difatSeen.add(difatNext);
    const d = sector(difatNext);
    for (let i = 0; i < per - 1 && fatSectors.length < nFat; i++) { const s = d.readUInt32LE(i * 4); if (s !== FREE) fatSectors.push(s); }
    difatNext = d.readUInt32LE((per - 1) * 4);
  }
  const fat = [];
  for (const s of fatSectors) { const d = sector(s); for (let i = 0; i + 4 <= d.length; i += 4) fat.push(d.readUInt32LE(i)); }

  const chain = (start, table, limit) => {
    const out = [];
    const seen = new Set();
    for (let s = start; s !== END && s !== FREE && s < table.length; s = table[s]) {
      if (seen.has(s) || out.length >= limit) throw broken('섹터 연결이');
      seen.add(s); out.push(s);
    }
    return out;
  };
  // 읽은 바이트 합계 상한 — 정상 파일은 파일 크기 안팎. 같은 큰 스트림을 수천 항목이 가리키는 파일이 메모리를 다 쓰지 않게
  const budget = buf.length * 4 + (1 << 20);
  let spent = 0;
  const spend = (n) => { spent += n; if (spent > budget) throw broken('스트림 크기가'); };
  const chainCache = new Map(); // 같은 시작 섹터는 한 번만 읽는다
  const readChain = (start) => {
    let b = chainCache.get(start);
    if (b) return b;
    const secs = chain(start, fat, maxSectors);
    spend(secs.length * ssz);
    b = Buffer.concat(secs.map(sector));
    chainCache.set(start, b);
    return b;
  };

  // 디렉터리 항목
  const dirBuf = readChain(dirStart);
  if (dirBuf.length / 128 > MAX_ENTRIES) throw broken('디렉터리(항목 수)가');
  const entries = [];
  for (let off = 0; off + 128 <= dirBuf.length; off += 128) {
    const e = dirBuf.subarray(off, off + 128);
    const nameLen = e.readUInt16LE(64);
    entries.push({
      name: e.subarray(0, Math.max(0, Math.min(64, nameLen) - 2)).toString('utf16le'),
      type: e[66],
      left: e.readUInt32LE(68), right: e.readUInt32LE(72), child: e.readUInt32LE(76),
      start: e.readUInt32LE(116), size: e.readUInt32LE(120),
    });
  }
  const root = entries[0];
  if (!root || root.type !== 5) throw new Error('OLE 복합문서의 루트 항목이 없습니다.');
  if (root.size > MAX_STREAM) throw broken('스트림 크기가');
  const miniStream = root.start === END ? Buffer.alloc(0) : readChain(root.start).subarray(0, root.size);
  const miniFat = [];
  if (miniFatStart !== END && miniFatStart !== FREE) { const d = readChain(miniFatStart); for (let i = 0; i + 4 <= d.length; i += 4) miniFat.push(d.readUInt32LE(i)); }
  const maxMini = Math.ceil(miniStream.length / msz);
  const content = (e) => {
    if (e.type !== 2) return null;
    if (e.size > MAX_STREAM) throw broken('스트림 크기가');
    if (e.size < cutoff) {
      const secs = chain(e.start, miniFat, maxMini);
      spend(secs.length * msz);
      return Buffer.concat(secs.map((s) => miniStream.subarray(s * msz, s * msz + msz))).subarray(0, e.size);
    }
    return readChain(e.start).subarray(0, e.size);
  };

  // 트리를 따라 경로를 붙인다 (storage 아래 자식은 child에서 시작하는 left·right 트리)
  const FullPaths = [];
  const FileIndex = [];
  const visited = new Set();
  const walk = (id, prefix) => {
    const stack = [id];
    const kids = [];
    while (stack.length) {
      const i = stack.pop();
      if (i === FREE || i >= entries.length || visited.has(i)) continue;
      visited.add(i);
      kids.push(i);
      stack.push(entries[i].left, entries[i].right);
    }
    for (const i of kids.sort((a, b) => a - b)) {
      const e = entries[i];
      const isDir = e.type === 1;
      FullPaths.push(prefix + e.name + (isDir ? '/' : ''));
      FileIndex.push({ name: e.name, type: e.type, size: e.size, content: content(e) });
      if (isDir) walk(e.child, prefix + e.name + '/');
    }
  };
  visited.add(0);
  FullPaths.push(root.name + '/');
  FileIndex.push({ name: root.name, type: 5, size: root.size, content: null });
  walk(root.child, root.name + '/');
  return { FullPaths, FileIndex };
}

/** 이름(또는 경로 끝)으로 항목 하나 — cfb.find와 같은 쓰임 */
export function find(cfb, name) {
  const want = String(name).toUpperCase();
  const i = cfb.FullPaths.findIndex((p) => { const u = p.toUpperCase(); return u === want || u.endsWith('/' + want); });
  return i < 0 ? null : cfb.FileIndex[i];
}
