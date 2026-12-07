// Generates simple PNG app icons (dark background + green heatmap grid) without dependencies.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size) {
  const bg = [11, 11, 15];
  const levels = [[30, 41, 35], [14, 68, 41], [0, 109, 50], [38, 166, 65], [57, 211, 83]];
  const pattern = [
    [1, 3, 4, 2],
    [4, 2, 0, 4],
    [2, 4, 3, 1],
    [3, 0, 4, 4],
  ];
  const pad = size * 0.16, gap = size * 0.04;
  const cell = (size - 2 * pad - 3 * gap) / 4, r = cell * 0.22;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let col = bg;
      const gx = Math.floor((x - pad) / (cell + gap)), gy = Math.floor((y - pad) / (cell + gap));
      if (gx >= 0 && gx < 4 && gy >= 0 && gy < 4) {
        const lx = x - pad - gx * (cell + gap), ly = y - pad - gy * (cell + gap);
        if (lx < cell && ly < cell) {
          const dx = Math.max(r - lx, lx - (cell - r), 0), dy = Math.max(r - ly, ly - (cell - r), 0);
          if (dx * dx + dy * dy <= r * r) col = levels[pattern[gy][gx]];
        }
      }
      raw.set(col, y * (size * 3 + 1) + 1 + x * 3);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}
writeFileSync('public/icons/icon-192.png', png(192));
writeFileSync('public/icons/icon-512.png', png(512));
writeFileSync('public/icons/apple-touch-icon.png', png(180));
console.log('icons written');
