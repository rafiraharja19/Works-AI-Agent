// Mengunggah hasil `npm run dist` ke sumber pembaruan di Cloudflare R2 dan memverifikasinya dari alamat publik (docs/updates.md).
//
//   node scripts/publish-update.mjs --bucket works-updates [--url https://updates.test48957390457093.sbs] [--dry-run]
//
// Prasyarat: `npx wrangler login` sekali (OAuth di browser; tidak ada kunci/token yang disimpan di repo). Urutan unggah: .exe dan .blockmap dulu,
// `latest.yml` TERAKHIR, supaya klien tidak pernah melihat latest.yml yang menunjuk ke installer yang belum ada. Setelah itu `latest.yml` dibaca
// kembali lewat alamat publik dan hash installer diperiksa.
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "dist-installer");
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const bucket = option("--bucket");
const publicUrl = (option("--url") ?? "https://updates.test48957390457093.sbs").replace(/\/+$/, "");
const dryRun = args.includes("--dry-run");
if (!bucket || !/^https:\/\//.test(publicUrl)) {
  console.error("Pakai: node scripts/publish-update.mjs --bucket <nama> [--url https://<alamat-publik>] [--dry-run]");
  process.exit(2);
}

const latestPath = join(out, "latest.yml");
if (!existsSync(latestPath)) {
  console.error("latest.yml tidak ada: jalankan `npm run dist` dulu.");
  process.exit(2);
}
const latest = readFileSync(latestPath, "utf8");
const installerName = latest.match(/^path:\s*(\S+)/m)?.[1];
const expectedSha = latest.match(/^sha512:\s*(\S+)/m)?.[1];
if (!installerName || !expectedSha || !existsSync(join(out, installerName))) {
  console.error("latest.yml tidak cocok dengan installer di dist-installer.");
  process.exit(2);
}
const files = [
  [installerName, "application/octet-stream"],
  ...(existsSync(join(out, `${installerName}.blockmap`)) ? [[`${installerName}.blockmap`, "application/octet-stream"]] : []),
  ["latest.yml", "text/yaml"], // terakhir
];

const hash = await new Promise((resolve, reject) => {
  const h = createHash("sha512");
  createReadStream(join(out, installerName)).on("data", (chunk) => h.update(chunk)).on("end", () => resolve(h.digest("base64"))).on("error", reject);
});
if (hash !== expectedSha) {
  console.error("Hash installer berbeda dengan latest.yml: build tidak konsisten, unggahan dibatalkan.");
  process.exit(1);
}

const npx = process.platform === "win32" ? "npx.cmd" : "npx";
for (const [name, type] of files) {
  const command = ["wrangler", "r2", "object", "put", `${bucket}/${name}`, "--file", join(out, name), "--content-type", type, "--remote"];
  console.log(`${dryRun ? "[dry-run] " : ""}unggah ${name}`);
  if (dryRun) continue;
  const result = spawnSync(npx, command, { stdio: "inherit", shell: process.platform === "win32" });
  if (result.status !== 0) {
    console.error(`Gagal mengunggah ${name}.`);
    process.exit(1);
  }
}
if (dryRun) process.exit(0);

const remote = await fetch(`${publicUrl}/latest.yml?verify=${Date.now()}`);
const remoteText = await remote.text(); // body selalu dihabiskan agar koneksi tidak menahan proses
const ok = remote.ok && remoteText.includes(expectedSha);
console.log(`${ok ? "OK  " : "GAGAL"} latest.yml dari ${publicUrl} memuat hash installer yang baru diunggah`);
// Bukan process.exit(): sesudah fetch ia dapat menjatuhkan Node di Windows (UV_HANDLE_CLOSING, -1073740791), nodejs/node#56645.
process.exitCode = ok ? 0 : 1;
