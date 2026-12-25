// Mesin terminal PTY di proses main (Fase 34.4, ADR docs/ARCHITECTURE.md 15.1.B E-1/E-2, 15.3 butir 2). `node-pty` hanya hidup di sini.
// Renderer cuma mengirim id shell dari daftar tetap (bukan jalur/argumen), cwd (divalidasi), dan byte input. Keluaran terminal TIDAK PERNAH
// dicatat, disimpan, atau dikirim ke backend/agent: hanya diteruskan ke webContents pemilik sesi. Dependensi diinjeksi agar bisa diuji tanpa Electron.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { validatePath } from "./path-ipc.mjs";
import { buildAgentLaunch, detectAgents, getAgent } from "./agent-catalog.mjs";

export const MAX_PTYS = 6; // E-2: global, dipakai bersama kartu Run code block (34.11)
export const MAX_WRITE_BYTES = 64 * 1024;
export const MAX_COLS = 500;
export const MAX_ROWS = 200;
export const DEFAULT_COLS = 80;
export const DEFAULT_ROWS = 24;
export const AGENT_CACHE_MS = 15000;

// --- Env (E-1) -------------------------------------------------------------------------------------------------------------------

// Awalan penyedia/rahasia Works yang selalu dibuang (dibandingkan huruf besar; env Windows tidak peka huruf besar-kecil).
export const SECRET_ENV_PREFIXES = [
  "WORKS_", "OPENAI_", "ANTHROPIC_", "GEMINI_", "GOOGLE_API", "GOOGLE_APPLICATION_CREDENTIALS", "AZURE_OPENAI_", "OPENROUTER_", "MISTRAL_",
  "COHERE_", "GROQ_", "XAI_", "DEEPSEEK_", "TOGETHER_", "PERPLEXITY_", "REPLICATE_", "FIREWORKS_", "CEREBRAS_", "MOONSHOT_", "DASHSCOPE_",
  "HF_", "HUGGINGFACE_", "TELEGRAM_", "WHATSAPP_", "AWS_SECRET", "AWS_SESSION_TOKEN", "AWS_ACCESS_KEY", "GITHUB_TOKEN", "GH_TOKEN",
  "NPM_TOKEN", "SUPABASE_", "STRIPE_",
];
// Akhiran nama yang menandakan rahasia, untuk kunci penyedia lain yang tidak ada di daftar awalan.
const SECRET_ENV_SUFFIX = /(^|_)(API_?KEY|ACCESS_?KEY|PRIVATE_?KEY|SECRET(_?KEY)?|TOKEN|PASSWORD|PASSWD|CREDENTIALS?)$/;

// G-7: nama yang MEMUAT kata rahasia (bukan hanya berakhiran), mis. GITHUB_TOKEN_FOR_CI, MY_SECRET_KEY_2.
const SECRET_ENV_WORD = /SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE_?KEY|CREDENTIAL/;
// G-7: variabel bertipe URL/DSN/connection string hanya dibuang bila NILAINYA memuat kredensial (user:pass@ atau password=); `sqlite:///x.db` tetap.
const URLISH_ENV_NAME = /_(URL|URI|DSN)$|^(URL|URI|DSN)$|CONNECTION_?STRING/;
const URL_CREDENTIALS = /:\/\/[^/\s@]*@|(^|;)\s*(password|pwd)\s*=/i;

export const isSecretEnvName = (name, value) => {
  const upper = String(name).toUpperCase();
  if (SECRET_ENV_PREFIXES.some((prefix) => upper.startsWith(prefix)) || SECRET_ENV_SUFFIX.test(upper) || SECRET_ENV_WORD.test(upper)) return true;
  return typeof value === "string" && URLISH_ENV_NAME.test(upper) && URL_CREDENTIALS.test(value);
};

/** Env pengguna dikurangi variabel rahasia/Works (E-1); nilai bukan string dibuang. Rahasia di `secret_store` tidak pernah ada di env proses utama. */
export function sanitizeEnv(env) {
  const out = {};
  for (const [name, value] of Object.entries(env ?? {})) {
    if (typeof value !== "string" || isSecretEnvName(name, value)) continue;
    out[name] = value;
  }
  out.TERM = "xterm-256color";
  out.COLORTERM = "truecolor";
  return out;
}

// --- Daftar shell tetap ------------------------------------------------------------------------------------------------------------

export const SHELL_IDS = ["powershell", "cmd", "git-bash", "wsl"];

let cachedGitRoots;
/** InstallPath Git for Windows dari registri (reg.exe sistem, jalur tetap; bukan PATH). Hasil di-cache; gagal = kosong. */
function registeredGitRoots(sys32) {
  if (cachedGitRoots) return cachedGitRoots;
  cachedGitRoots = [];
  for (const hive of ["HKLM", "HKCU"]) {
    try {
      const out = spawnSync(join(sys32, "reg.exe"), ["query", `${hive}\\SOFTWARE\\GitForWindows`, "/v", "InstallPath"], { encoding: "utf8", timeout: 3000, windowsHide: true }).stdout ?? "";
      const root = /InstallPath\s+REG_SZ\s+(.+?)\s*$/m.exec(out)?.[1];
      if (root && /^[A-Za-z]:\\/.test(root)) cachedGitRoots.push(root);
    } catch { /* tanpa registri: hanya lokasi standar */ }
  }
  return cachedGitRoots;
}

/** Shell terpasang. Jalur berasal dari konstanta + variabel sistem (bukan PATH dan bukan renderer); hanya yang ada yang dikembalikan. */
export function detectShells({ env = process.env, platform = process.platform, exists = existsSync, gitRoots } = {}) {
  if (platform !== "win32") return [];
  const root = env.SystemRoot || env.windir || "C:\\Windows";
  const sys32 = join(root, "System32");
  // Git for Windows bisa dipasang di folder bebas (mis. D:\\Git): ikut jalur terpasang dari registri (hanya untuk env nyata; uji menyuntik `gitRoots`).
  const registered = gitRoots ?? (env === process.env ? registeredGitRoots(sys32) : []);
  const gitBases = [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Programs")].filter(Boolean);
  const candidates = [
    { id: "powershell", label: "PowerShell", files: [join(sys32, "WindowsPowerShell", "v1.0", "powershell.exe")], args: ["-NoLogo"] },
    { id: "cmd", label: "Command Prompt", files: [join(sys32, "cmd.exe")], args: [] },
    { id: "git-bash", label: "Git Bash", files: [...gitBases.map((base) => join(base, "Git", "bin", "bash.exe")), ...registered.map((root) => join(root, "bin", "bash.exe"))], args: ["--login", "-i"] },
    { id: "wsl", label: "WSL", files: [join(sys32, "wsl.exe")], args: [] },
  ];
  const found = [];
  for (const item of candidates) {
    const file = item.files.find((path) => exists(path));
    if (file) found.push({ id: item.id, label: item.label, file, args: item.args });
  }
  return found;
}

// --- Penyewaan slot (E-2) ----------------------------------------------------------------------------------------------------------

/** Penghitung global PTY serentak. Kartu Run code block (34.11) memakai instance yang sama lewat `acquire`. */
export function createPtyLeases(max = MAX_PTYS) {
  let active = 0;
  return {
    /** Sewa satu slot; mengembalikan fungsi pelepas (aman dipanggil berulang). Melempar bila penuh. */
    acquire() {
      if (active >= max) throw new Error(`terlalu banyak terminal (maks ${max})`);
      active++;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        active--;
      };
    },
    get active() {
      return active;
    },
    max,
  };
}

// --- Validasi argumen --------------------------------------------------------------------------------------------------------------

const intIn = (value, min, max, label) => {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${label} tidak valid`);
  return value;
};
export const validateSize = (cols, rows) => [intIn(cols, 2, MAX_COLS, "cols"), intIn(rows, 1, MAX_ROWS, "rows")];

const SESSION_ID = /^[0-9a-f-]{36}$/;
const validateId = (id) => {
  if (typeof id !== "string" || !SESSION_ID.test(id)) throw new Error("id sesi tidak valid");
  return id;
};

/** Hentikan pohon proses (shell + anak-anaknya); `pty.kill()` saja bisa meninggalkan proses yatim di Windows. */
export function killProcessTree(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return;
  try {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true, timeout: 5000 });
  } catch {
    /* proses sudah hilang */
  }
}

/**
 * @param {object} deps
 * @param {{ spawn: Function }} deps.pty  modul `node-pty` (atau tiruan)
 * @param {ReturnType<typeof createPtyLeases>} deps.leases
 * @param {(event: any) => void} deps.assertTrusted  melempar bila bukan jendela Works; frame non-utama ditolak lagi di sini
 * @param {(line: string) => void} [deps.log]  HANYA metadata (id sesi, kode keluar), tidak pernah isi terminal/cwd
 * @param {() => object} [deps.env]  env mentah proses utama (disaring di sini)
 * @param {((id: string, data: string) => void)|null} [deps.tap]  34.7b: pembaca baca-saja keluaran (URL dev server); dipanggil SETELAH data dikirim ke renderer, galatnya ditelan
 * @param {object|null} [deps.agentHooks]  server hook 34.5b (`attach`/`observe`/`detach`); env hook disuntik SETELAH filter E-1
 */
export function createTerminalPty({ pty, leases, assertTrusted, log = () => {}, env = () => process.env, detect = detectShells, home = homedir, killTree = killProcessTree, agentHooks = null, detectAgentList = detectAgents, now = Date.now, tap = null }) {
  const sessions = new Map(); // id -> { term, owner (webContents), release, pid }
  const wired = new WeakSet();
  let agentCache = null; // cache singkat hasil deteksi agent (menu `+`); `open` selalu mendeteksi ulang

  const trusted = (event) => {
    assertTrusted(event);
    if (event.senderFrame?.parent) throw new Error("hanya frame utama"); // iframe tidak boleh mengendalikan PTY
    return event.sender;
  };
  const owned = (event, idValue) => {
    const sender = trusted(event);
    const session = sessions.get(validateId(idValue));
    if (!session || session.owner !== sender) throw new Error("sesi tidak ditemukan");
    return session;
  };

  const forget = (id, session) => {
    if (sessions.get(id) === session) sessions.delete(id);
    agentHooks?.detach(id); // status agent dibersihkan + berkas settings sementara dihapus
    session.release();
  };
  // Berkas sementara Run code block (34.11) dihapus SETELAH proses mati (Windows mengunci berkas/cwd yang masih dipakai).
  const cleanup = (session) => {
    try {
      session.cleanup?.();
    } catch {
      /* pembersihan best-effort */
    }
  };
  const destroy = (id, session) => {
    forget(id, session);
    try {
      session.term.kill();
    } catch {
      /* sudah keluar */
    }
    killTree(session.pid);
    cleanup(session);
  };
  const destroyOwner = (owner) => {
    for (const [id, session] of [...sessions]) if (session.owner === owner) destroy(id, session);
  };
  const destroyAll = () => {
    for (const [id, session] of [...sessions]) destroy(id, session);
  };

  // Tab/jendela ditutup, renderer reload atau crash: seluruh PTY milik webContents itu dibersihkan.
  const wire = (owner) => {
    if (wired.has(owner)) return;
    wired.add(owner);
    owner.once("destroyed", () => destroyOwner(owner));
    owner.on("render-process-gone", () => destroyOwner(owner));
    owner.on("did-start-navigation", (details) => {
      if (details?.isMainFrame && !details.isSameDocument) destroyOwner(owner); // reload / navigasi; ubah hash tidak
    });
  };

  const send = (owner, channel, ...args) => {
    if (!owner.isDestroyed()) owner.send(channel, ...args);
  };

  return {
    /** `[{ id, label }]` shell terpasang; jalur biner tidak dikirim ke renderer. */
    shells(event) {
      trusted(event);
      return detect({ env: env() }).map(({ id, label }) => ({ id, label }));
    },
    /** `[{ id, label, resume }]` agent CLI terpasang (hanya pencarian berkas di PATH); jalur biner tidak dikirim ke renderer. */
    agents(event, refresh = false) {
      trusted(event);
      if (refresh === true || !agentCache || now() - agentCache.at > AGENT_CACHE_MS) {
        agentCache = { at: now(), list: detectAgentList({ env: env() }).map(({ agent }) => ({ id: agent.id, label: agent.label, resume: Boolean(agent.resumeArgs) })) };
      }
      return agentCache.list;
    },
    /** @returns {{ id: string, shell: string, cols: number, rows: number }} */
    open(event, request, launch = null) {
      const owner = trusted(event);
      if (request === null || typeof request !== "object" || Array.isArray(request)) throw new Error("argumen tidak valid");
      const { shell: shellId, agent: agentId, resume = false, cwd, cols = DEFAULT_COLS, rows = DEFAULT_ROWS } = request;
      if (typeof resume !== "boolean") throw new Error("argumen tidak valid");
      // Agent CLI (34.5c): renderer hanya mengirim id dari katalog; executable + argv dipetakan di sini, tidak pernah dari renderer.
      let agent = null;
      let shell;
      if (launch) {
        // Run code block (34.11): `launch` hanya diberikan modul main (code-run.mjs), tidak pernah dari IPC; renderer tidak memilih file/argumen.
        if (shellId !== undefined || agentId !== undefined) throw new Error("argumen tidak valid");
        shell = { id: "run", file: launch.file, args: launch.args };
      } else if (agentId !== undefined) {
        if (shellId !== undefined) throw new Error("argumen tidak valid");
        const entry = getAgent(agentId);
        const hit = detectAgentList({ env: env() }).find((item) => item.agent.id === entry.id);
        if (!hit) throw new Error("agent tidak terpasang");
        const powershell = detect({ env: env() }).find((item) => item.id === "powershell")?.file ?? null;
        agent = { entry, file: hit.file, powershell };
        shell = { id: `agent:${entry.id}` };
      } else {
        if (typeof shellId !== "string" || !SHELL_IDS.includes(shellId)) throw new Error("shell tidak dikenal");
        shell = detect({ env: env() }).find((item) => item.id === shellId);
        if (!shell) throw new Error("shell tidak terpasang");
        if (resume) throw new Error("argumen tidak valid");
      }
      const [c, r] = validateSize(cols, rows);
      let dir;
      try {
        dir = validatePath(cwd, "dir");
      } catch {
        dir = validatePath(home(), "dir"); // cwd tidak sah/tidak ada: folder home pemilik
      }
      const release = leases.acquire(); // melempar bila sudah 6
      const id = randomUUID();
      let term;
      try {
        // Env hook (token) hanya untuk tab agen CLI; shell biasa & run block tidak boleh memegang token (bisa memalsukan status).
        const hookEnv = agent ? (agentHooks?.attach(id, owner) ?? {}) : {};
        let file = shell.file;
        let args = shell.args;
        if (agent) {
          const extraArgs = agent.entry.hookProvider === "claude" && hookEnv.WORKS_PANE_KEY ? agentHooks.claudeLaunchArgs(id) : [];
          ({ file, args } = buildAgentLaunch(agent.entry, agent.file, { resume, extraArgs, powershell: agent.powershell }));
        }
        term = pty.spawn(file, args, { name: "xterm-256color", cols: c, rows: r, cwd: dir, env: { ...sanitizeEnv(env()), ...hookEnv }, useConpty: true });
      } catch (error) {
        agentHooks?.detach(id);
        release();
        try {
          launch?.cleanup?.();
        } catch {
          /* best-effort */
        }
        throw new Error(`terminal gagal dibuka: ${error?.code ?? "spawn"}`); // pesan asli bisa memuat jalur; tidak diteruskan
      }
      const session = { term, owner, release, pid: term.pid, startedAt: Date.now(), cleanup: launch?.cleanup ?? null, busy: Boolean(agent || launch) };
      sessions.set(id, session);
      wire(owner);
      term.onData((data) => {
        if (sessions.get(id) !== session) return;
        agentHooks?.observe(id, data); // hanya OSC 7501/judul; keluaran tidak disimpan
        send(owner, "terminal:data", id, data); // isi tidak pernah dicatat
        try {
          tap?.(id, data);
        } catch {
          /* tap tidak boleh mengubah perilaku terminal */
        }
      });
      term.onExit(({ exitCode, signal }) => {
        if (sessions.get(id) !== session) return;
        forget(id, session);
        cleanup(session);
        log(`terminal ${id} exit code=${exitCode ?? "?"}`);
        send(owner, "terminal:exit", id, exitCode ?? null, signal ?? null);
      });
      log(`terminal ${id} open ${launch ? "run" : agent ? `agent=${agent.entry.id} resume=${resume}` : `shell=${shellId}`}`);
      return { id, shell: agent || launch ? shell.id : shellId, cols: c, rows: r };
    },
    write(event, id, data) {
      const session = owned(event, id);
      if (typeof data !== "string" || data.length === 0 || Buffer.byteLength(data, "utf8") > MAX_WRITE_BYTES) throw new Error("data tidak valid");
      session.term.write(data);
      return true;
    },
    resize(event, id, cols, rows) {
      const session = owned(event, id);
      const [c, r] = validateSize(cols, rows);
      session.term.resize(c, r);
      return true;
    },
    /** Flow control (34.5): renderer menjeda/melanjutkan pembacaan PTY saat antrean xterm penuh. */
    flow(event, id, paused) {
      const session = owned(event, id);
      if (typeof paused !== "boolean") throw new Error("argumen tidak valid");
      if (paused) session.term.pause?.();
      else session.term.resume?.();
      return true;
    },
    kill(event, id) {
      const session = owned(event, id);
      destroy(id, session);
      log(`terminal ${id} killed`);
      return true;
    },
    /** 36.10b: BUKAN IPC. Stop dari panel resource; pemilik tab diberi tahu seperti proses yang keluar sendiri. */
    stopById(id) {
      const session = sessions.get(id);
      if (!session) return false;
      destroy(id, session);
      log(`terminal ${id} stopped`);
      send(session.owner, "terminal:exit", id, null, null);
      return true;
    },
    /** Internal (bukan IPC): sesi hidup untuk atribusi port aplikasi lokal (34.7b) dan panel resource (36.10a). Hanya id, webContents pemilik, PID shell, waktu mulai, dan tanda sibuk (agent CLI / run block). */
    sessionList() {
      return [...sessions].map(([id, session]) => ({ id, owner: session.owner, pid: session.pid, startedAt: session.startedAt, busy: session.busy }));
    },
    /** Dipanggil dari `before-quit`/`will-quit`: tanpa proses yatim. */
    dispose: destroyAll,
    get active() {
      return sessions.size;
    },
  };
}
