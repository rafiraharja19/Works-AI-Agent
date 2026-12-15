/**
 * Uji 34.4 di Electron nyata: PTY `node-pty` lewat preload.cjs + IPC asli (tanpa backend/UI): buka cmd, tulis perintah, baca keluaran, resize,
 * tolak id shell/jalur bebas, batas 6 PTY, kill menghabiskan pohon proses, reload & penutupan jendela tidak meninggalkan proses yatim.
 *
 *   node test/terminal-pty-interaksi.mjs   (hanya Windows; satu proses Electron)
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const harness = join(dirname(fileURLToPath(import.meta.url)), "terminal-pty-harness");
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [harness], { env, stdio: ["ignore", "pipe", "inherit"] });
let failed = 0;
let finished = false;
const timer = setTimeout(() => {
  console.log("  GAGAL waktu habis (90 detik)");
  failed++;
  electron.kill();
}, 90_000);
let buffer = "";
electron.stdout.on("data", (chunk) => {
  buffer += chunk;
  const lines = buffer.split(/\r?\n/);
  buffer = lines.pop();
  for (const line of lines) {
    if (line.startsWith("GAGAL")) failed++;
    if (line === "SELESAI") finished = true;
    console.log(`  ${line}`);
  }
});
electron.on("exit", () => {
  clearTimeout(timer);
  if (!finished) failed++;
  console.log(failed ? `\n${failed} GAGAL` : "\nsemua OK");
  process.exit(failed ? 1 : 0);
});
