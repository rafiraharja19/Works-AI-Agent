// Membuat assets/icon.png (256x256): kotak membulat gelap dengan huruf "W" ambar. Dijalankan sekali; hasilnya di-commit.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SIZE = 256;
const pixels = Buffer.alloc(SIZE * SIZE * 4);

const BACKGROUND = [38, 32, 28];
const FOREGROUND = [245, 166, 35];
const RADIUS = 52;

function roundedBoxCoverage(x, y) {
  const inset = 6;
  const cx = Math.min(Math.max(x, inset + RADIUS), SIZE - inset - RADIUS);
  const cy = Math.min(Math.max(y, inset + RADIUS), SIZE - inset - RADIUS);
  const distance = Math.hypot(x - cx, y - cy);
  return Math.min(1, Math.max(0, RADIUS + 0.5 - distance));
}

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

const STROKE = 15;
const W = [
  [58, 76, 94, 184],
  [94, 184, 128, 112],
  [128, 112, 162, 184],
  [162, 184, 198, 76],
];

for (let y = 0; y < SIZE; y += 1) {
  for (let x = 0; x < SIZE; x += 1) {
    const box = roundedBoxCoverage(x + 0.5, y + 0.5);
    const letter = Math.min(1, Math.max(0, STROKE + 0.5 - Math.min(...W.map(([ax, ay, bx, by]) => segmentDistance(x + 0.5, y + 0.5, ax, ay, bx, by)))));
    const offset = (y * SIZE + x) * 4;
    for (let channel = 0; channel < 3; channel += 1) {
      pixels[offset + channel] = Math.round(BACKGROUND[channel] * (1 - letter) + FOREGROUND[channel] * letter);
    }
    pixels[offset + 3] = Math.round(255 * box);
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header[8] = 8; // kedalaman bit
header[9] = 6; // RGBA
const rows = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y += 1) {
  rows[y * (SIZE * 4 + 1)] = 0; // filter none
  pixels.copy(rows, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);

const target = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "icon.png");
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, png);
console.log(`icon.png ${png.length} byte`);
