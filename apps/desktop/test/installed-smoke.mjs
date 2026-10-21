/**
 * Uji instalasi bersih: memasang `dist-installer/Works-Setup-*.exe` secara senyap ke folder sementara (per-pengguna, tanpa admin),
 * menjalankan uji asap pada Works.exe terpasang dengan PATH tanpa Python/Node, lalu melepas pemasangan dan memastikan
 * folder aplikasi hilang. Jalankan: `npm run dist` lalu `npm run test:installed`.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..", "dist-installer");
const installer = existsSync(outDir) ? readdirSync(outDir).find((name) => /^Works-Setup-.*\.exe$/.test(name)) : null;
if (!installer) {
  console.error("Installer belum dibuat: jalankan `npm run dist`.");
  process.exit(2);
}
const installDir = join(mkdtempSync(join(tmpdir(), "works-install-")), "Works");
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
async function waitFor(check, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) return true;
    await sleep(500);
  }
  return false;
}

let failed = false;
const report = (ok, name) => {
  console.log(`  ${ok ? "ok  " : "FAIL"} ${name}`);
  if (!ok) failed = true;
};

console.log(`Memasang ${installer} ke ${installDir}`);
spawnSync(join(outDir, installer), ["/S", `/D=${installDir}`], { stdio: "ignore", windowsHide: true, timeout: 300_000 });
const exe = join(installDir, "Works.exe");
report(await waitFor(() => existsSync(exe), 120_000), "instalasi senyap menghasilkan Works.exe tanpa admin");
report(existsSync(join(installDir, "resources", "python", "python.exe")) && existsSync(join(installDir, "resources", "agent", "main.py")) && existsSync(join(installDir, "resources", "ui", "index.html")), "resources python, agent, ui ikut terpasang");

if (existsSync(exe)) {
  const system = process.env.SystemRoot ?? "C:\Windows";
  const result = spawnSync(process.execPath, [join(here, "packaged-smoke.mjs")], {
    env: { ...process.env, WORKS_APP_EXE: exe, WORKS_SMOKE_PATH: `${system}\System32;${system}` },
    stdio: "inherit",
    timeout: 240_000,
  });
  report(result.status === 0, "uji asap pada aplikasi terpasang (PATH tanpa Python/Node)");
}

const uninstaller = join(installDir, "Uninstall Works.exe");
if (existsSync(uninstaller)) {
  spawnSync(uninstaller, ["/S"], { stdio: "ignore", windowsHide: true, timeout: 120_000 });
  report(await waitFor(() => !existsSync(exe), 60_000), "uninstall senyap menghapus aplikasi");
}
rmSync(dirname(installDir), { recursive: true, force: true });
process.exit(failed ? 1 : 0);
