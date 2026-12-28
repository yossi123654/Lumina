// Draws the app's icons, a burst of light, without any image tools: npm run icons
import { writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const PETALS = [
  [0.1, 0.2, 1],
  [0.34, 0.08, 1],
  [0.85, 0.08, 0.75],
  [1, 0.3, 0.22],
  [1, 0.72, 0.25],
];

function pixel(x, y) {
  const r = Math.hypot(x, y);
  const c = [0.004, 0.003, 0.014];
  PETALS.forEach((p, i) => {
    const a = (i / PETALS.length) * Math.PI * 2 - Math.PI / 2;
    const [dx, dy] = [x - Math.cos(a) * 0.3, y - Math.sin(a) * 0.3];
    const g = 1.5 * Math.exp(-(dx * dx + dy * dy) * 17);
    p.forEach((v, k) => (c[k] += v * g));
  });
  const ring = 0.5 * Math.exp(-(((r - 0.6) / 0.018) ** 2)) + 3 * Math.exp(-r * r * 55);
  return c.map((v) => Math.round(255 * (1 - Math.exp(-(v + ring) * 1.3)) ** (1 / 2.2)));
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

for (const size of [180, 192, 512]) {
  const rows = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      rows.set(pixel(((x + 0.5) / size) * 2 - 1, ((y + 0.5) / size) * 2 - 1), y * (size * 3 + 1) + 1 + x * 3);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  writeFileSync(
    new URL(`../public/icon-${size}.png`, import.meta.url),
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", head),
      chunk("IDAT", deflateSync(rows, { level: 9 })),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}
