import { readFileSync, writeFileSync } from "node:fs";
import { unzipSync, zipSync } from "./app/node_modules/fflate/esm/index.mjs";
import { png } from "./png.mjs";
png(15800, 15800, "samples/besar-px.png", true);
const p = unzipSync(readFileSync("samples/contoh.docx"));
p["word/media/image1.png"] = new Uint8Array(readFileSync("samples/besar-px.png"));
writeFileSync("samples/gambar-249mp.docx", zipSync(p));
