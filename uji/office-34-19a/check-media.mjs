// Jalankan pemeriksaan Works (file-media.mjs) pada semua contoh: node check-media.mjs <folder-repo>
import { readFileSync, readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
const { checkMedia, mediaByName } = await import(pathToFileURL(`${process.argv[2]}/apps/desktop/src/file-media.mjs`));
for (const f of readdirSync(new URL("samples", import.meta.url))) {
  const media = mediaByName(f);
  console.log(f, media ? checkMedia(media, readFileSync(new URL(`samples/${f}`, import.meta.url))) : "-");
}
