// Server hook loopback + status agent di terminal (Fase 34.5b, ADR docs/ARCHITECTURE.md 15.3 butir 2, KO-2, KO-17, T-6).
// Hook HANYA melapor keadaan: tidak memutuskan izin, tidak mengubah argumen tool, respons selalu `{}`. Nama event dibawa oleh JALUR URL
// (`/hook/<provider>/<Event>`), badan permintaan dibuang tanpa diparse, jadi prompt/argumen tool/isi berkas tidak pernah dibaca, dicatat,
// disimpan, atau diteruskan. Token hanya hidup di memori proses main dan di env PTY; tidak pernah ke disk atau renderer.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { chmodSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const MAX_BODY_BYTES = 64 * 1024;
export const RATE_LIMIT_PER_SEC = 30; // per pane
export const STALE_MS = 10 * 60 * 1000; // hook/OSC "working"/"waiting" tanpa kabar selama ini dianggap basi
export const STATUSES = ["idle", "working", "waiting", "done", "error", "unknown"];
const SOURCE_RANK = ["hook", "osc", "title"]; // prioritas: hook > OSC 7501 > glyph judul
const PANE_ID = /^[0-9a-f-]{36}$/;

// --- Registri provider hook (KO-17: hanya agent yang punya provider hook; sisanya cadangan OSC/judul) -----------------------------------

/** event -> status; `null` = hook hilang (sesi agent berakhir, turun ke sumber berikutnya). Nama event Claude Code diverifikasi dengan peluncuran nyata. */
export const PROVIDERS = {
  claude: {
    events: {
      SessionStart: "idle",
      UserPromptSubmit: "working",
      PreToolUse: "working",
      PostToolUse: "working",
      PermissionRequest: "waiting",
      Notification: "waiting",
      Stop: "done",
      SessionEnd: null,
    },
  },
  // Codex & Antigravity: tidak ada mekanisme per peluncuran yang aman (lihat docs/status/fase-34-5b-agent-hooks.md); memakai OSC/judul.
};

/**
 * Perintah hook Claude (PowerShell, dipilih lewat `shell: "powershell"` agar tidak bergantung pada Git Bash): `curl.exe` bawaan Windows, tanpa
 * dependensi. Nilai hanya dari env (`$env:WORKS_*`) dalam tanda kutip ganda; id pane = UUID, port = angka, token = hex, nama event konstanta
 * dari tabel di atas, jadi tidak ada injeksi shell. Tidak ada stdin/payload yang dikirim. Fail-open: timeout 2 dtk, `exit 0` apa pun hasilnya.
 */
export const claudeHookCommand = (event) =>
  `curl.exe -s -m 2 -o NUL -X POST -H "Content-Type: application/json" -H "X-Works-Token: $env:WORKS_AGENT_HOOK_TOKEN" -H "X-Works-Pane: $env:WORKS_PANE_KEY" -d "{}" "http://127.0.0.1:$($env:WORKS_AGENT_HOOK_PORT)/hook/claude/${event}"; exit 0`;

export function claudeSettings() {
  const hooks = {};
  for (const event of Object.keys(PROVIDERS.claude.events)) hooks[event] = [{ hooks: [{ type: "command", shell: "powershell", async: true, command: claudeHookCommand(event), timeout: 5 }] }];
  return { hooks };
}

// --- Pengurai aliran PTY (OSC 7501 + judul), tanpa menyimpan keluaran --------------------------------------------------------------

const MAX_OSC = 256;
const OSC_PAYLOAD = /^(7501);(idle|working|waiting|done|error)$/;
const BRAILLE = /[⠀-⣿]/;
const IDLE_GLYPH = /[✳✱✴✻]/; // ✳ ✱ ✴ ✻

/** Status dari judul jendela: glyph braille (spinner) = bekerja, bintang ✳ = diam. Selain itu `null`. */
export function statusFromTitle(title) {
  if (BRAILLE.test(title)) return "working";
  if (IDLE_GLYPH.test(title)) return "idle";
  return null;
}

/** Pengurai OSC bertahap; hanya menahan urutan OSC yang belum selesai (maks 256 karakter), sisanya dibuang. */
export function createOscScanner(onOsc) {
  let buf = null; // null = di luar OSC
  let pendingEsc = false;
  return (chunk) => {
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];
      if (buf === null) {
        if (pendingEsc && ch === "]") buf = "";
        pendingEsc = ch === "\x1b";
        continue;
      }
      if (ch === "\x07" || (pendingEsc && ch === "\\")) {
        onOsc(buf);
        buf = null;
        pendingEsc = false;
      } else if (ch === "\x1b") {
        pendingEsc = true;
      } else {
        if (pendingEsc) pendingEsc = false;
        buf += ch;
        if (buf.length > MAX_OSC) buf = null;
      }
    }
  };
}

// --- Server + status ---------------------------------------------------------------------------------------------------------------

/**
 * @param {object} deps
 * @param {string} deps.dataDir  folder data Works (berkas settings sementara di `<dataDir>/agent-hooks`)
 * @param {(line: string) => void} [deps.log]  HANYA id pane, nama event, status
 * @param {() => number} [deps.now]
 */
export function createAgentHooks({ dataDir, log = () => {}, now = Date.now }) {
  const settingsDir = join(dataDir, "agent-hooks");
  const token = randomBytes(24).toString("hex"); // 192 bit
  const tokenDigest = createHash("sha256").update(token).digest();
  const panes = new Map(); // id -> { owner, sources: {hook,osc,title}, last, rate:{t,n}, files:Set, scan }
  let server = null;
  let starting = null;
  let port = 0;
  let timer = null;

  const effective = (pane) => {
    const t = now();
    for (const name of SOURCE_RANK) {
      const entry = pane.sources[name];
      if (!entry) continue;
      const transient = entry.status === "working" || entry.status === "waiting";
      if (transient && t - entry.at > STALE_MS) continue; // basi: turun ke sumber berikutnya
      return { status: entry.status, source: name };
    }
    return { status: "unknown", source: null };
  };
  const refresh = (id, pane) => {
    const next = effective(pane);
    if (next.status === pane.last.status && next.source === pane.last.source) return;
    pane.last = next;
    log(`agent-status pane=${id} status=${next.status} source=${next.source ?? "-"}`);
    if (!pane.owner.isDestroyed()) pane.owner.send("terminal:agent-status", id, next.status, next.source);
  };
  const setSource = (id, pane, name, status) => {
    pane.sources[name] = status === null ? null : { status, at: now() };
    refresh(id, pane);
  };

  const rejected = (res) => {
    res.writeHead(403, { "Content-Length": "0", Connection: "close" });
    res.end();
  };

  const tokenOk = (value) => {
    if (typeof value !== "string") return false;
    return timingSafeEqual(createHash("sha256").update(value).digest(), tokenDigest);
  };

  const handle = (req, res) => {
    const reject = () => {
      req.resume();
      rejected(res);
    };
    // Urutan: metode, Host (anti DNS rebinding), tipe isi, token, pane, laju. Semua penolakan sama (403 kosong).
    if (req.method !== "POST") return reject();
    if (req.headers.host !== `127.0.0.1:${port}`) return reject();
    if (!/^application\/json\s*(;|$)/i.test(String(req.headers["content-type"] ?? ""))) return reject();
    if (!tokenOk(req.headers["x-works-token"])) return reject();
    const paneId = req.headers["x-works-pane"];
    const pane = typeof paneId === "string" && PANE_ID.test(paneId) ? panes.get(paneId) : undefined;
    if (!pane) return reject();
    const m = /^\/hook\/([a-z]+)\/([A-Za-z]+)$/.exec(req.url ?? "");
    const provider = m && Object.hasOwn(PROVIDERS, m[1]) ? PROVIDERS[m[1]] : null;
    if (!provider || !Object.hasOwn(provider.events, m[2])) return reject();
    const t = now();
    if (t - pane.rate.t >= 1000) pane.rate = { t, n: 0 };
    if (++pane.rate.n > RATE_LIMIT_PER_SEC) return reject();
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length; // badan dibuang, tidak pernah diparse atau disimpan
      if (size > MAX_BODY_BYTES) req.destroy();
    });
    req.on("end", () => {
      if (size > MAX_BODY_BYTES) return;
      log(`agent-hook pane=${paneId} event=${m[2]}`);
      setSource(paneId, pane, "hook", provider.events[m[2]]);
      res.writeHead(200, { "Content-Type": "application/json", "Content-Length": "2", Connection: "close" });
      res.end("{}");
    });
  };

  const sweepOldFiles = () => {
    try {
      for (const name of readdirSync(settingsDir)) rmSync(join(settingsDir, name), { force: true });
    } catch {
      /* belum ada */
    }
  };

  const api = {
    /** Mulai server (malas, sekali per proses); aman dipanggil berulang. */
    ensure() {
      if (server) return Promise.resolve();
      starting ??= new Promise((resolve, reject) => {
        const s = createServer({ maxHeaderSize: 8 * 1024 }, handle);
        s.headersTimeout = 5000;
        s.requestTimeout = 5000;
        s.on("error", reject);
        s.listen(0, "127.0.0.1", () => {
          port = s.address().port;
          server = s;
          sweepOldFiles(); // sisa proses sebelumnya yang mati paksa
          timer = setInterval(() => panes.forEach((pane, id) => refresh(id, pane)), 15000);
          timer.unref();
          resolve();
        });
      }).catch((error) => {
        starting = null;
        throw error;
      });
      return starting;
    },
    get port() {
      return port;
    },
    /** Daftarkan pane (id sesi PTY) milik `owner`; mengembalikan env yang disuntik SETELAH filter E-1 (kosong bila server belum jalan). */
    attach(id, owner) {
      if (!server) return {};
      panes.set(id, { owner, sources: { hook: null, osc: null, title: null }, last: { status: "unknown", source: null }, rate: { t: 0, n: 0 }, files: new Set(), scan: null });
      const pane = panes.get(id);
      pane.scan = createOscScanner((osc) => {
        const [code, ...rest] = osc.split(";");
        if (code === "0" || code === "2") {
          const status = statusFromTitle(rest.join(";"));
          if (status) setSource(id, pane, "title", status);
        } else if (OSC_PAYLOAD.test(osc)) {
          setSource(id, pane, "osc", osc.split(";")[1]);
        }
      });
      return { WORKS_PANE_KEY: id, WORKS_AGENT_HOOK_PORT: String(port), WORKS_AGENT_HOOK_TOKEN: token };
    },
    /** Dipanggil untuk tiap potongan keluaran PTY; tidak menyimpan keluaran. */
    observe(id, data) {
      panes.get(id)?.scan(data);
    },
    /** PTY berakhir: status dibersihkan dan berkas settings pane dihapus. */
    detach(id) {
      const pane = panes.get(id);
      if (!pane) return;
      panes.delete(id);
      for (const file of pane.files) rmSync(file, { force: true });
    },
    /** Berkas settings Claude sementara untuk pane; TIDAK memuat token. Mengembalikan argumen `--settings` untuk peluncuran 34.5c. */
    claudeLaunchArgs(id) {
      const pane = panes.get(id);
      if (!pane) throw new Error("pane tidak dikenal");
      mkdirSync(settingsDir, { recursive: true });
      const file = join(settingsDir, `${id}.claude.json`);
      writeFileSync(file, JSON.stringify(claudeSettings(), null, 2), { mode: 0o600 });
      try {
        chmodSync(file, 0o600);
      } catch {
        /* Windows: ACL folder data pengguna */
      }
      pane.files.add(file);
      return ["--settings", file];
    },
    status(id) {
      const pane = panes.get(id);
      return pane ? effective(pane) : { status: "unknown", source: null };
    },
    /** `before-quit`/`will-quit`: tutup server, hapus semua berkas sementara. */
    dispose() {
      if (timer) clearInterval(timer);
      timer = null;
      for (const id of [...panes.keys()]) api.detach(id);
      server?.closeAllConnections?.();
      server?.close();
      server = null;
      starting = null;
      port = 0;
      sweepOldFiles();
    },
  };
  return api;
}
