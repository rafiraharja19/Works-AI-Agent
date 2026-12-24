// PNG buatan sendiri: png(w,h,path)
import { deflateSync, crc32 } from "node:zlib";
import { writeFileSync } from "node:fs";
export function png(w, h, path, flat = false) {
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(8 + b.length); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc32(b), 4 + b.length); return o; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = 1 + w * 3, raw = Buffer.alloc(row * h);
  if (!flat) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * row + 1 + x * 3; raw[i] = (x * 255 / w) | 0; raw[i + 1] = (y * 255 / h) | 0; raw[i + 2] = ((x >> 5) + (y >> 5)) & 1 ? 220 : 60; }
  writeFileSync(path, Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}
