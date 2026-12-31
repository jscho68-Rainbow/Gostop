// 앱 아이콘(PNG)을 외부 도구 없이 만든다: node tools/make-icons.mjs
import fs from 'node:fs';
import zlib from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc(body));
  return Buffer.concat([head, body, tail]);
};

const inCircle = (x, y, cx, cy, r) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
// 좌표는 0~1. 중요한 그림은 가운데 60% 안에 두어 둥글게 잘려도 남게 한다.
function colorAt(x, y) {
  if (inCircle(x, y, 0.5, 0.48, 0.24) && !inCircle(x, y, 0.6, 0.42, 0.2)) return [245, 213, 122];
  for (const [sx, sy, r] of [[0.66, 0.38, 0.024], [0.72, 0.55, 0.015], [0.57, 0.3, 0.012]]) {
    if (inCircle(x, y, sx, sy, r)) return [255, 245, 204];
  }
  const t = Math.min(1, Math.hypot(x - 0.5, y - 0.3) / 0.8);
  return [29, 46, 92].map((v, i) => Math.round(v + ([11, 17, 36][i] - v) * t));
}

function png(size) {
  const SS = 3;
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const sum = [0, 0, 0];
      for (let i = 0; i < SS; i++) {
        for (let j = 0; j < SS; j++) {
          colorAt((px + (i + 0.5) / SS) / size, (py + (j + 0.5) / SS) / size).forEach((v, k) => (sum[k] += v));
        }
      }
      sum.forEach((v, k) => (raw[py * (size * 3 + 1) + 1 + px * 3 + k] = Math.round(v / (SS * SS))));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(new URL('../icons/', import.meta.url), { recursive: true });
for (const size of [180, 192, 512]) {
  fs.writeFileSync(new URL(`../icons/icon-${size}.png`, import.meta.url), png(size));
}
console.log('icons ok');
