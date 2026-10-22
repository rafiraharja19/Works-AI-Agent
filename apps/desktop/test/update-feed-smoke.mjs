/**
 * Uji asap pembaruan pada aplikasi TERPAKET (bukan hanya unit): dengan WORKS_UPDATE_FEED menunjuk server lokal, aplikasi harus meminta
 * `latest.yml` sendiri (±30 dtk setelah mulai) dan, karena versinya sama, TIDAK menampilkan dialog apa pun.
 * Memakai `dist-installer/win-unpacked/Works.exe` (hasil `npm run dist`), folder data sementara, dan TIDAK memasang apa pun ke Windows
 * (jadi aman dijalankan di komputer yang Works-nya terpasang). Jalankan: `node test/update-feed-smoke.mjs`.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const exe = process.env.WORKS_APP_EXE ?? join(here, "..", "dist-installer", "win-unpacked", "Works.exe");
if (!existsSync(exe)) {
  console.error("Belum dibangun: jalankan `npm run dist`.");
  process.exit(2);
}
const version = JSON.parse(readFileSync(join(here, "..", "package.json"), "utf8")).version;
const requests = [];
const feed = createServer((request, response) => {
  requests.push(request.url);
  if (request.url?.startsWith("/latest.yml")) {
    response.writeHead(200, { "Content-Type": "text/yaml" });
    response.end(`version: ${version}\nfiles:\n  - url: Works-Setup-${version}.exe\n    sha512: AAAA\n    size: 1\npath: Works-Setup-${version}.exe\nsha512: AAAA\nreleaseDate: '2026-01-01T00:00:00.000Z'\n`);
  } else {
    response.writeHead(404);
    response.end();
  }
});
await new Promise((resolveListen) => feed.listen(0, "127.0.0.1", resolveListen));
const feedUrl = `http://127.0.0.1:${feed.address().port}/works/`;

const dataDir = mkdtempSync(join(tmpdir(), "works-update-"));
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_UPDATE_FEED: feedUrl };
for (const name of ["WORKS_PYTHON", "WORKS_UI_URL", "WORKS_UI_DIR", "WORKS_DEBUG_PORT", "GEMINI_API_KEY"]) delete env[name];
const child = spawn(exe, ["--hidden"], { env, stdio: "ignore", windowsHide: true });

let ok = false;
const deadline = Date.now() + 100_000;
while (Date.now() < deadline && !ok) {
  ok = requests.some((url) => url.startsWith("/works/latest.yml"));
  if (!ok) await new Promise((resolveSleep) => setTimeout(resolveSleep, 500));
}
spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
feed.close();
await new Promise((resolveSleep) => setTimeout(resolveSleep, 1500));
rmSync(dataDir, { recursive: true, force: true });
console.log(`  ${ok ? "ok  " : "FAIL"} aplikasi terpaket meminta latest.yml dari sumber yang ditetapkan (${requests.join(", ") || "tidak ada permintaan"})`);
process.exit(ok ? 0 : 1);
