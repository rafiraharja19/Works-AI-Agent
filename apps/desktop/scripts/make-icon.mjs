// Membuat ikon Works (opsi A, keputusan D7: huruf W putih di atas systemBlue) dari geometri assets/icon.svg:
//   assets/icon.png (256), assets/icon.ico (16, 24, 32, 48, 64, 128, 256; entri PNG), assets/tray-16.png dan assets/tray-32.png.
// Tanpa dependensi: rasterisasi supersampling lalu PNG/ICO ditulis sendiri. Dijalankan sekali; hasilnya di-commit.
// Ukuran kecil (<= 32 px, termasuk tray) memakai goresan W lebih tebal dan lebih lebar supaya tetap terbaca.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const GRID = 1024; // koordinat master SVG
const RADIUS = 230;
const TOP = [0x0a, 0x84, 0xff];
const BOTTOM = [0x00, 0x66, 0xd6];
const MASTER = { stroke: 112, points: [[250, 290], [380, 730], [512, 440], [644, 730], [774, 290]] };
const SMALL = { stroke: 132, points: [[220, 270], [372, 750], [512, 430], [652, 750], [804, 270]] };

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function insideRoundedSquare(x, y) {
  const cx = Math.min(Math.max(x, RADIUS), GRID - RADIUS);
  const cy = Math.min(Math.max(y, RADIUS), GRID - RADIUS);
  return Math.hypot(x - cx, y - cy) <= RADIUS;
}

/** RGBA (tidak premultiplied) ukuran `size` x `size`. */
function render(size) {
  const shape = size <= 32 ? SMALL : MASTER;
  const segments = shape.points.slice(1).map((point, index) => [...shape.points[index], ...point]);
  const samples = size <= 64 ? 8 : 4;
  const scale = GRID / size;
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let covered = 0;
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const gx = (x + (sx + 0.5) / samples) * scale;
          const gy = (y + (sy + 0.5) / samples) * scale;
          if (!insideRoundedSquare(gx, gy)) continue;
          const letter = segments.some(([ax, ay, bx, by]) => segmentDistance(gx, gy, ax, ay, bx, by) <= shape.stroke / 2);
          const mix = gy / GRID;
          covered += 1;
          for (let channel = 0; channel < 3; channel += 1) {
            const value = letter ? 255 : TOP[channel] + (BOTTOM[channel] - TOP[channel]) * mix;
            if (channel === 0) red += value;
            else if (channel === 1) green += value;
            else blue += value;
          }
        }
      }
      const offset = (y * size + x) * 4;
      if (covered) {
        pixels[offset] = Math.round(red / covered);
        pixels[offset + 1] = Math.round(green / covered);
        pixels[offset + 2] = Math.round(blue / covered);
      }
      pixels[offset + 3] = Math.round((255 * covered) / (samples * samples));
    }
  }
  return pixels;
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

function encodePng(size) {
  const pixels = render(size);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // kedalaman bit
  header[9] = 6; // RGBA
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    rows[y * (size * 4 + 1)] = 0; // filter none
    pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

function encodeIco(sizes) {
  const images = sizes.map((size) => ({ size, data: encodePng(size) }));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2); // tipe: ikon
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const entry = Buffer.alloc(16);
    entry[0] = size === 256 ? 0 : size;
    entry[1] = size === 256 ? 0 : size;
    entry.writeUInt16LE(1, 4); // bidang warna
    entry.writeUInt16LE(32, 6); // bit per piksel
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    return entry;
  });
  return Buffer.concat([header, ...entries, ...images.map((image) => image.data)]);
}

const assets = join(dirname(fileURLToPath(import.meta.url)), "..", "assets");
mkdirSync(assets, { recursive: true });
const outputs = {
  "icon.png": encodePng(256),
  "icon.ico": encodeIco([16, 24, 32, 48, 64, 128, 256]),
  "tray-16.png": encodePng(16),
  "tray-32.png": encodePng(32),
};
for (const [name, data] of Object.entries(outputs)) {
  writeFileSync(join(assets, name), data);
  console.log(`${name} ${data.length} byte`);
}
