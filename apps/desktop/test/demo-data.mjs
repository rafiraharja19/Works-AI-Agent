/**
 * Data contoh untuk demo hidup (D1b). Dua langkah:
 *   1. runSeedScript(dataDir)           SEBELUM backend menyala: `seed_ui_audit.py --demo` menulis percakapan "[Demo] ..." (pesan, riwayat tool, side chat,
 *                                       chapters, checkpoints, memori, kanal asal) langsung ke folder data. Tidak ada API tanpa LLM yang bisa membuat pesan.
 *   2. seedDemo(baseUrl, { log, token }) SETELAH backend menyala: bintang, arsip, dan goal lewat API HTTP. Idempoten; melewati yang sudah ada.
 *   3. seedDemoRunning(dataDir)         SETELAH backend menyala: satu run subagen `running` (start backend menandai run `running` menjadi `cancelled`, jadi tidak bisa dari langkah 1).
 * Tidak memanggil endpoint yang memicu model. Jangan arahkan ke folder data nyata (skrip menolaknya).
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..", "..");
const DEMO = "[Demo] ";

/** Yang tidak bisa diisi lewat API atau skrip, dengan alasannya (dilaporkan di `unsupported`). */
export const UNSUPPORTED = [
  "tasks: hanya muncul dari run nyata (tidak ada API pembuatan)",
  "inbox: diturunkan dari pertanyaan/izin tertunda dan run, tidak diisi langsung",
  "percakapan Answered (kartu pertanyaan selesai): hanya state UI sesi, tidak dipersistenkan (izin Answered ada di baris approval riwayat tool)",
  "Cancelled untuk kartu pertanyaan/izin: skema pending_tool_calls tidak punya status itu (Expired lewat expires_at lampau)",
  "skills: hanya instal dari sumber luar (jaringan), dilewati",
];

export function findPython() {
  const found = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
  if (!found) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
  return found;
}

/** Jalankan skrip seed Python di `dataDir` (wajib; skrip menolak folder data nyata dan isi repo). Mengembalikan hitungan baris baru per kelompok. */
export function runSeedScript(dataDir, { log = console.log } = {}) {
  if (!dataDir) throw new Error("runSeedScript: dataDir wajib");
  const script = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
  const run = spawnSync(findPython(), ["-I", script, "--data-dir", dataDir, "--demo"], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, encoding: "utf8" });
  if (run.status !== 0) throw new Error(`seed_ui_audit.py gagal (${run.status}): ${(run.stderr || run.stdout || "").trim().split("\n").pop()}`);
  const counts = JSON.parse(run.stdout.trim().split("\n").pop());
  log(`seed demo (skrip): ${JSON.stringify(counts)}`);
  return counts;
}

/** Tambah run subagen yang berjalan; hanya setelah backend menyala. Idempoten (0 bila sudah ada yang running). */
export function seedDemoRunning(dataDir, { log = console.log } = {}) {
  if (!dataDir) throw new Error("seedDemoRunning: dataDir wajib");
  const script = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
  const run = spawnSync(findPython(), ["-I", script, "--data-dir", dataDir, "--demo-running"], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, encoding: "utf8" });
  if (run.status !== 0) throw new Error(`seed_ui_audit.py --demo-running gagal (${run.status}): ${(run.stderr || run.stdout || "").trim().split("\n").pop()}`);
  const counts = JSON.parse(run.stdout.trim().split("\n").pop());
  log(`seed demo (subagen berjalan): ${JSON.stringify(counts)}`);
  return counts;
}

export async function seedDemo(baseUrl, { log = console.log, token } = {}) {
  const base = baseUrl.replace(/\/$/, "");
  const headers = { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const call = async (method, path, body) => {
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
    return res.json();
  };
  const summary = { created: 0, skipped: 0, unsupported: [...UNSUPPORTED] };
  const done = (what, applied) => {
    summary[applied ? "created" : "skipped"] += 1;
    log(`demo: ${what} ${applied ? "diterapkan" : "sudah ada, dilewati"}`);
  };
  const find = async (title, archived) => (await call("GET", `/api/conversations?archived=${archived}&q=${encodeURIComponent(title)}&limit=100`)).conversations.find((c) => c.title === title);
  const missing = (title) => {
    summary.unsupported.push(`${title}: percakapan belum ada (jalankan runSeedScript dulu)`);
    log(`demo: "${title}" tidak ditemukan`);
  };

  const starTitle = `${DEMO}Berbintang`;
  const star = (await find(starTitle, false)) || (await find(starTitle, true));
  if (!star) missing(starTitle);
  else if (star.pinned) done("bintang", false);
  else {
    await call("PATCH", `/api/conversations/${star.id}`, { pinned: true });
    done("bintang", true);
  }

  const archTitle = `${DEMO}Diarsipkan`;
  if (await find(archTitle, true)) done("arsip", false);
  else {
    const conv = await find(archTitle, false);
    if (!conv) missing(archTitle);
    else {
      await call("POST", `/api/conversations/${conv.id}/archive`, { archived: true });
      done("arsip", true);
    }
  }

  const goalTitle = `${DEMO}Side chat dan chapters`;
  const goalConv = (await find(goalTitle, false)) || (await find(goalTitle, true));
  if (!goalConv) missing(goalTitle);
  else if ((await call("GET", `/api/conversations/${goalConv.id}/goal`)).goal) done("goal", false);
  else {
    await call("PUT", `/api/conversations/${goalConv.id}/goal`, { text: "Pilih database yang cocok untuk aplikasi desktop dan tulis ringkasannya." });
    done("goal", true);
  }
  return summary;
}
