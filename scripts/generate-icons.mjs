// 生成最简单的 PNG 图标（纯色方块），无需任何依赖
import { writeFileSync, mkdirSync } from "fs";

// zlib deflate 的最小实现
function deflate(data) {
  // 使用 raw deflate (no header/trailer)
  // 这里用简单的未压缩块格式
  let out = Buffer.alloc(data.length + Math.ceil(data.length / 16385) * 5 + 10);
  let pos = 0;
  let offset = 0;
  while (offset < data.length) {
    const chunk = Math.min(16383, data.length - offset);
    const isLast = offset + chunk >= data.length ? 1 : 0;
    // BFINAL + BTYPE=00 (no compression)
    out[pos++] = isLast;
    // LEN
    out[pos++] = chunk & 0xff;
    out[pos++] = (chunk >> 8) & 0xff;
    // NLEN
    out[pos++] = (~chunk & 0xff);
    out[pos++] = ((~chunk >> 8) & 0xff);
    // data
    data.copy(out, pos, offset, offset + chunk);
    pos += chunk;
    offset += chunk;
  }
  return out.subarray(0, pos);
}

function crc32(buf) {
  let crc = 0xffffffff;
  const table = crc32.table;
  if (!table) {
    crc32.table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      crc32.table[i] = c;
    }
  }
  for (let i = 0; i < buf.length; i++) {
    crc = crc32.table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(type.length + data.length);
  Buffer.from(type).copy(crcBuf);
  data.copy(crcBuf, type.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcBuf), 0);
  return Buffer.concat([len, Buffer.from(type), data, crc]);
}

function createPng(size, r, g, b) {
  // IDAT: filter byte (0) + row data (RGBA per pixel)
  const rawRows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    rawRows[y * (size * 4 + 1)] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const idx = y * (size * 4 + 1) + 1 + x * 4;
      rawRows[idx] = r;
      rawRows[idx + 1] = g;
      rawRows[idx + 2] = b;
      rawRows[idx + 3] = 255;
    }
  }
  const compressed = deflate(rawRows);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const header = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    header,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

mkdirSync("public/icons", { recursive: true });

for (const size of [16, 48, 128]) {
  const png = createPng(size, 37, 99, 235);
  writeFileSync(`public/icons/icon${size}.png`, png);
  console.log(`Generated public/icons/icon${size}.png`);
}
