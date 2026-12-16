// Katalog agent CLI sebagai DATA (Fase 34.5c, KO-17). Menambah agent = satu entri di `AGENTS`.
// Data nama/deteksi/perintah jalan disalin sebagai fakta dari katalog Orca (MIT, stablyai/orca,
// src/shared/agent-launch/catalog/tui-agent-config.ts); lihat THIRD_PARTY_NOTICES.md.
// Keamanan: renderer hanya mengirim `id`; executable di-resolve dari PATH absolut (tanpa cwd), argv hanya dari konstanta di sini.
// TIDAK BOLEH ada flag lewati-izin/trust di katalog (dijaga tes `agent-catalog.test.mjs`).
import { statSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";

/**
 * @typedef {{ id: string, label: string, exes: string[], args?: string[], resumeArgs?: string[], hookProvider?: "claude" }} AgentEntry
 * `exes`: nama executable tanpa ekstensi (alias pertama yang ditemukan menang). `resumeArgs`: argv pengganti `args` untuk
 * melanjutkan sesi terakhir di folder kerja (diverifikasi lewat `--help` CLI nyata; tanpa menyimpan id sesi).
 */
/** @type {AgentEntry[]} */
export const AGENTS = [
  // Lengkap + teruji (resume diverifikasi lewat `--help` CLI terpasang).
  { id: "claude", label: "Claude Code", exes: ["claude"], resumeArgs: ["--continue"], hookProvider: "claude" },
  { id: "codex", label: "Codex", exes: ["codex"], resumeArgs: ["resume", "--last"] },
  { id: "antigravity", label: "Antigravity", exes: ["agy"], resumeArgs: ["--continue"] },
  { id: "gemini", label: "Gemini CLI", exes: ["gemini"], resumeArgs: ["--resume", "latest"] },
  // Data murni dari katalog Orca (nama, deteksi, perintah jalan); resume belum diverifikasi, jadi hanya "New session".
  { id: "hermes", label: "Hermes", exes: ["hermes"], args: ["--tui"] },
  { id: "openclaw", label: "OpenClaw", exes: ["openclaw"] },
  { id: "codebuddy", label: "CodeBuddy", exes: ["codebuddy", "cbc"] },
  { id: "openclaude", label: "OpenClaude", exes: ["openclaude"] },
  { id: "autohand", label: "Autohand", exes: ["autohand"] },
  { id: "ante", label: "Ante", exes: ["ante"] },
  { id: "trae", label: "TRAE", exes: ["traecli"] },
  { id: "opencode", label: "OpenCode", exes: ["opencode"] },
  { id: "opencode2", label: "OpenCode 2", exes: ["opencode2"], args: ["--standalone"] },
  { id: "mimo-code", label: "MiMo Code", exes: ["mimo"] },
  { id: "minimax-code", label: "MiniMax Code", exes: ["mcode"] },
  { id: "pi", label: "Pi", exes: ["pi"] },
  { id: "omp", label: "OMP", exes: ["omp"] },
  { id: "prime-agent", label: "Prime Agent", exes: ["prime-agent"] },
  { id: "qoder", label: "Qoder", exes: ["qodercli", "qoder"] },
  { id: "qoder-cn", label: "Qoder CN", exes: ["qoderclicn", "qodercn"] },
  { id: "aider", label: "Aider", exes: ["aider"] },
  { id: "goose", label: "Goose", exes: ["goose"] },
  { id: "amp", label: "Amp", exes: ["amp"] },
  { id: "kilo", label: "Kilo", exes: ["kilo"] },
  { id: "kiro", label: "Kiro", exes: ["kiro-cli"], args: ["chat", "--tui"] },
  { id: "crush", label: "Crush", exes: ["crush"] },
  { id: "aug", label: "Auggie", exes: ["auggie"] },
  { id: "cline", label: "Cline", exes: ["cline"] },
  { id: "freebuff", label: "Freebuff", exes: ["freebuff"] },
  { id: "codebuff", label: "Codebuff", exes: ["codebuff"] },
  { id: "command-code", label: "Command Code", exes: ["command-code"] },
  { id: "continue", label: "Continue", exes: ["cn"] },
  { id: "cursor", label: "Cursor Agent", exes: ["cursor-agent"] },
  { id: "droid", label: "Droid", exes: ["droid"] },
  { id: "kimi", label: "Kimi", exes: ["kimi", "kimi-code"] },
  { id: "mistral-vibe", label: "Mistral Vibe", exes: ["vibe", "mistral-vibe"] },
  { id: "qwen-code", label: "Qwen Code", exes: ["qwen"] },
  { id: "rovo", label: "Rovo Dev", exes: ["acli"], args: ["rovodev", "run"] },
  { id: "copilot", label: "GitHub Copilot", exes: ["copilot"] },
  { id: "grok", label: "Grok", exes: ["grok"] },
  { id: "muse", label: "Muse", exes: ["muse"] },
  { id: "zcode", label: "ZCode", exes: ["zcode"] },
  { id: "devin", label: "Devin", exes: ["devin"] },
  { id: "jcode", label: "JCode", exes: ["jcode"] },
  { id: "reasonix", label: "Reasonix", exes: ["reasonix"] },
];

const BY_ID = new Map(AGENTS.map((agent) => [agent.id, agent]));
export const AGENT_IDS = AGENTS.map((agent) => agent.id);

/** Entri katalog untuk id dari renderer; id tak dikenal (termasuk "__proto__") ditolak. */
export function getAgent(id) {
  const agent = typeof id === "string" ? BY_ID.get(id) : undefined;
  if (!agent) throw new Error("agent tidak dikenal");
  return agent;
}

// Urutan ekstensi Windows: biner asli lebih dulu, shim npm (.cmd) sesudahnya.
const WIN_EXTS = [".exe", ".com", ".cmd", ".bat"];

const isFile = (path) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

/**
 * Cari executable pertama di `PATH` TANPA mengeksekusi apa pun dan TANPA memakai cwd: entri PATH kosong/relatif dilewati.
 * @returns {string | null} jalur absolut atau null
 */
export function resolveExecutable(names, { env = process.env, platform = process.platform, exists = isFile } = {}) {
  const pathValue = env.PATH ?? env.Path ?? env.path ?? "";
  const dirs = pathValue.split(delimiter).map((dir) => dir.trim().replace(/^"(.*)"$/, "$1")).filter((dir) => dir && isAbsolute(dir));
  for (const name of names) {
    for (const dir of dirs) {
      const candidates = platform === "win32" ? WIN_EXTS.map((ext) => join(dir, name + ext)) : [join(dir, name)];
      const hit = candidates.find((file) => exists(file));
      if (hit) return hit;
    }
  }
  return null;
}

/** Agent terpasang: `[{ agent, file }]` dalam urutan katalog. Hanya mencari berkas; tidak menjalankan `--version`. */
export function detectAgents(options) {
  const found = [];
  for (const agent of AGENTS) {
    const file = resolveExecutable(agent.exes, options);
    if (file) found.push({ agent, file });
  }
  return found;
}

// Jalur hasil resolusi PATH boleh memuat spasi/kurung, tetapi tidak karakter kontrol atau tanda kutip ganda.
const SAFE_PATH = /^[^\0\r\n"]+$/;
const psQuote = (value) => `'${String(value).replace(/'/g, "''")}'`;

/**
 * Bangun `{ file, args }` untuk node-pty. `.exe/.com` dijalankan langsung. Shim `.cmd/.bat` dijalankan lewat PowerShell dengan
 * setiap argumen dikutip tunggal (tanpa interpolasi nilai dari renderer; hanya konstanta katalog + jalur settings sementara).
 */
export function buildAgentLaunch(agent, file, { resume = false, extraArgs = [], powershell = null } = {}) {
  if (resume && !agent.resumeArgs) throw new Error("agent tidak mendukung resume");
  if (!SAFE_PATH.test(file)) throw new Error("jalur agent tidak valid");
  const base = resume ? agent.resumeArgs : agent.args ?? [];
  const args = [...base, ...extraArgs];
  if (!/\.(cmd|bat)$/i.test(file)) return { file, args };
  if (!powershell) throw new Error("PowerShell tidak tersedia");
  return { file: powershell, args: ["-NoLogo", "-NoProfile", "-Command", `& ${[file, ...args].map(psQuote).join(" ")}`] };
}
