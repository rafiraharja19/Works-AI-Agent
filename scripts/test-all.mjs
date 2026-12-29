// Menjalankan SEMUA suite otomatis (tanpa uji live/Docker): backend offline, typecheck + lint + vitest UI, unit desktop.
// Pemakaian: `npm run test:all` dari root. Berhenti di kegagalan pertama dan melaporkan suite yang gagal.
// `node scripts/test-all.mjs backend --shard 1/2` menjalankan separuh suite backend (CI memecahnya jadi job paralel).
// `node scripts/test-all.mjs vitest --shard 1/2` sama untuk vitest UI.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const win = process.platform === "win32";
const venvPython = join(root, "services", "agent", ".venv", win ? "Scripts/python.exe" : "bin/python");
const python = process.env.WORKS_PYTHON || (existsSync(venvPython) ? venvPython : null);
const npm = win ? "npm.cmd" : "npm";
const env = { ...process.env, NO_PROXY: "127.0.0.1,localhost" }; // uji loopback HTTP tidak boleh lewat proxy

const suites = [
  { name: "backend (offline)", cmd: python, args: ["run_offline_tests.py"], cwd: join(root, "services", "agent") },
  { name: "ui typecheck", cmd: npm, args: ["run", "typecheck", "-w", "@works/ui"], cwd: root },
  { name: "ui lint", cmd: npm, args: ["run", "lint", "-w", "@works/ui"], cwd: root }, // 0 galat; peringatan boleh (belum dibersihkan)
  { name: "ui vitest", cmd: npm, args: ["test", "-w", "@works/ui"], cwd: root },
  { name: "desktop unit", cmd: npm, args: ["test", "-w", "@works/desktop"], cwd: root },
  // Electron nyata (CDP), data seed sementara; butuh build UI dan venv backend (lihat job ui-desktop di CI).
  { name: "desktop activity-interaksi", cmd: npm, args: ["run", "test:activity-interaksi", "-w", "@works/desktop"], cwd: root },
  { name: "desktop chat-16-lanjut-interaksi", cmd: npm, args: ["run", "test:chat-16-lanjut-interaksi", "-w", "@works/desktop"], cwd: root },
  { name: "desktop terminal-pty-interaksi", cmd: npm, args: ["run", "test:terminal-pty-interaksi", "-w", "@works/desktop"], cwd: root }, // 34.4: node-pty asli di Electron (tanpa backend/UI)
  { name: "desktop agent-hooks-interaksi", cmd: npm, args: ["run", "test:agent-hooks-interaksi", "-w", "@works/desktop"], cwd: root }, // 34.5b: server hook loopback + curl dari PTY asli
  { name: "desktop fase-34-5-terminal-tab", cmd: npm, args: ["run", "test:fase-34-5-terminal-tab", "-w", "@works/desktop"], cwd: root }, // 34.5: tab terminal xterm di Electron nyata
];

const only = process.argv.slice(2);
const shardAt = only.indexOf("--shard");
let shard;
if (shardAt >= 0) {
  shard = only.splice(shardAt, 2)[1]; // validasi I/N dilakukan run_offline_tests.py / vitest
  if (!shard) {
    console.error("--shard butuh nilai I/N, mis. --shard 1/2.");
    process.exit(2);
  }
}
const selected = suites.filter((suite) => !only.length || only.some((word) => suite.name.includes(word)));
if (shard) {
  const backend = selected.find((suite) => suite.name.startsWith("backend"));
  const vitest = selected.find((suite) => suite.name === "ui vitest");
  if (backend) backend.args.push("--shard", shard);
  else if (vitest) vitest.args.push("--", `--shard=${shard}`);
  else {
    console.error("--shard hanya berlaku untuk suite backend atau vitest: `node scripts/test-all.mjs backend|vitest --shard I/N`.");
    process.exit(2);
  }
}
// Python hanya diperlukan bila suite backend dipilih (job UI/desktop di CI tidak membangun venv).
if (selected.some((suite) => suite.cmd === python) && !python) {
  console.error("Python proyek tidak ditemukan: buat services/agent/.venv (pip install -r requirements.lock) atau set WORKS_PYTHON.");
  process.exit(2);
}
for (const suite of selected) {
  console.log(`\n=== ${suite.name} ===`);
  const result = spawnSync(suite.cmd, suite.args, { cwd: suite.cwd, env, stdio: "inherit", shell: win });
  if (result.status !== 0) {
    console.error(`\nGAGAL: ${suite.name} (kode ${result.status})`);
    process.exit(result.status ?? 1);
  }
}
console.log("\nSEMUA SUITE LULUS");
