/**
 * Sesi terminal renderer (34.5): satu instans xterm + satu PTY (IPC `terminal:*` dari 34.4) per tab.
 * Sesi hidup di modul ini agar bertahan saat tab tidak aktif (viewport hanya memasang tab aktif); dimatikan saat
 * tab ditutup atau menjadi dormant. Isi buffer HANYA di memori: tidak ke DB, log, localStorage, atau konteks agent.
 */
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import { collectAllLiveTabs, subscribeWorkspaceLayout, type WorkspaceShellId } from "@/lib/workspace";
import { clearAgentStatus, setAgentStatus } from "./agent-status";
import { createFlowControl } from "./flow";
import { terminalKeyAction } from "./keys";

export const PTY_LIMIT_MESSAGE = "Terminal limit reached (6 sessions). Close a terminal tab and try again.";
export const AGENT_MISSING_MESSAGE = "This CLI is not installed.";
const OPEN_FAILED_MESSAGE = "Could not start the terminal.";
const PASTE_SLICE = 16 * 1024; // 16K karakter <= 64 KiB (batas write 34.4)

/** Id shell di model tab -> id shell di IPC 34.4. */
export const PTY_SHELL: Partial<Record<WorkspaceShellId, string>> = {
  pwsh: "powershell",
  cmd: "cmd",
  "git-bash": "git-bash",
  wsl: "wsl",
};
export const SHELL_LABELS: Partial<Record<WorkspaceShellId, string>> = {
  pwsh: "PowerShell",
  cmd: "Command prompt",
  "git-bash": "Git Bash",
  wsl: "WSL",
};

export type TerminalStatus = "idle" | "starting" | "running" | "exited" | "failed";

export type TerminalSession = {
  tabId: string;
  shellId: WorkspaceShellId;
  /** Id agent katalog (34.5c) bila tab ini menjalankan agent CLI. */
  agentId: string | null;
  term: Terminal;
  fit: FitAddon;
  ptyId: string | null;
  status: TerminalStatus;
  exitCode: number | null;
  error: string | null;
  version: number;
  subscribe: (listener: () => void) => () => void;
};

const sessions = new Map<string, TerminalSession>();
const byPty = new Map<string, TerminalSession>();
const flows = new WeakMap<TerminalSession, ReturnType<typeof createFlowControl>>();
const listeners = new WeakMap<TerminalSession, Set<() => void>>();

const bridge = () => window.works?.desktop?.terminal;

export function getTerminalSession(tabId: string): TerminalSession | undefined {
  return sessions.get(tabId);
}
/** 36.10c: tab terminal dari id PTY yang dilaporkan resource manager. */
export function terminalTabByPty(ptyId: string): string | undefined {
  return byPty.get(ptyId)?.tabId;
}

export function activeTerminalCount(): number {
  return [...sessions.values()].filter((s) => s.status === "running" || s.status === "starting").length;
}

function touch(session: TerminalSession, patch: Partial<Pick<TerminalSession, "status" | "exitCode" | "error" | "ptyId">>) {
  Object.assign(session, patch);
  session.version += 1;
  listeners.get(session)?.forEach((fn) => fn());
}

// --- Tema & font dari token CSS saat runtime (tanpa hex di sumber) --------------------------------------------------------------------
function token(name: string): string | undefined {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || undefined;
}
export function applyAppearance(term: Terminal) {
  const size = Number.parseFloat(token("--code-font-size") ?? "");
  term.options.fontFamily = token("--font-code") ?? "monospace";
  if (Number.isFinite(size) && size > 0) term.options.fontSize = size;
  term.options.theme = {
    background: token("--bg"),
    foreground: token("--fg"),
    cursor: token("--fg"),
    cursorAccent: token("--bg"),
    selectionBackground: token("--selected"),
    red: token("--destructive-text"),
    green: token("--success"),
    yellow: token("--warning"),
    blue: token("--info"),
    brightBlack: token("--muted"),
  };
}
let observer: MutationObserver | null = null;
function watchAppearance() {
  if (observer || typeof MutationObserver === "undefined") return;
  observer = new MutationObserver(() => sessions.forEach((s) => applyAppearance(s.term)));
  observer.observe(document.documentElement, { attributes: true });
}

// --- Jembatan IPC (didaftarkan sekali) ------------------------------------------------------------------------------------------------
let wired = false;
function wire() {
  const api = bridge();
  if (wired || !api) return;
  wired = true;
  api.onData((id, data) => {
    const session = byPty.get(id);
    if (!session) return;
    session.term.write(data, flows.get(session)?.track(data.length));
  });
  api.onExit((id, code) => {
    const session = byPty.get(id);
    if (!session) return;
    byPty.delete(id);
    flows.set(session, createFlowControl(() => undefined));
    clearAgentStatus(session.tabId);
    touch(session, { ptyId: null, status: "exited", exitCode: code });
  });
  api.onAgentStatus?.((id, status, source) => {
    const session = byPty.get(id);
    if (session?.agentId) setAgentStatus(session.tabId, { status, source });
  });
}

let reaping = false;
/** Tab ditutup atau dormant -> matikan PTY-nya (tanpa proses yatim), menjaga tab Team latar tetap hidup (35.4b). */
function reap() {
  const live = new Set<string>();
  for (const tab of collectAllLiveTabs()) {
    if (tab.kind === "terminal") live.add(tab.id);
  }
  for (const tabId of [...sessions.keys()]) if (!live.has(tabId)) stopTerminalSession(tabId);
}

export function createTerminalSession(tabId: string, shellId: WorkspaceShellId, agentId: string | null = null): TerminalSession {
  const existing = sessions.get(tabId);
  if (existing) return existing;
  wire();
  watchAppearance();
  if (!reaping) {
    reaping = true;
    subscribeWorkspaceLayout(reap);
  }
  const term = new Terminal({ scrollback: 5000, cursorBlink: true, allowProposedApi: false });
  const fit = new FitAddon();
  term.loadAddon(fit);
  applyAppearance(term);
  const set = new Set<() => void>();
  const session: TerminalSession = {
    tabId,
    shellId,
    agentId,
    term,
    fit,
    ptyId: null,
    status: "idle",
    exitCode: null,
    error: null,
    version: 0,
    subscribe: (fn) => {
      set.add(fn);
      return () => set.delete(fn);
    },
  };
  listeners.set(session, set);
  flows.set(session, createFlowControl((paused) => void (session.ptyId && bridge()?.flow(session.ptyId, paused).catch(() => false))));

  term.onData((data) => {
    const id = session.ptyId;
    if (!id) return;
    for (let i = 0; i < data.length; i += PASTE_SLICE) void bridge()?.write(id, data.slice(i, i + PASTE_SLICE)).catch(() => false);
  });
  term.onResize(({ cols, rows }) => {
    if (session.ptyId) void bridge()?.resize(session.ptyId, Math.min(Math.max(cols, 2), 500), Math.min(Math.max(rows, 1), 200)).catch(() => false);
  });
  term.attachCustomKeyEventHandler((event) => {
    if (event.type !== "keydown") return terminalKeyAction(event) === "shell";
    const action = terminalKeyAction(event);
    if (action === "copy") {
      const text = term.getSelection();
      if (text) void navigator.clipboard?.writeText(text).catch(() => undefined);
      return false;
    }
    if (action === "paste") {
      event.preventDefault();
      void pasteIntoTerminal(session);
      return false;
    }
    return action === "shell"; // "app": dibiarkan naik ke pendengar global aplikasi
  });
  sessions.set(tabId, session);
  return session;
}

export async function pasteIntoTerminal(session: TerminalSession): Promise<void> {
  try {
    const text = await navigator.clipboard.readText();
    if (text) session.term.paste(text);
  } catch {
    /* izin clipboard ditolak */
  }
}

/** Pasang xterm ke wadah (pertama kali `open`, selanjutnya pindahkan elemennya) lalu sesuaikan ukuran. */
export function attachTerminal(session: TerminalSession, host: HTMLElement) {
  const { term } = session;
  if (term.element) {
    if (term.element.parentElement !== host) host.appendChild(term.element);
  } else {
    term.open(host);
  }
  fitTerminal(session);
}

export function fitTerminal(session: TerminalSession) {
  try {
    session.fit.fit(); // memicu term.onResize -> IPC resize
  } catch {
    /* wadah belum punya ukuran */
  }
}

/** Buka PTY baru. Mengembalikan teks galat (untuk toast) atau null. */
export async function startTerminalPty(session: TerminalSession, cwd?: string | null, resume = false): Promise<string | null> {
  const api = bridge();
  const shell = PTY_SHELL[session.shellId];
  if (!api || (!shell && !session.agentId)) {
    touch(session, { status: "failed", error: OPEN_FAILED_MESSAGE });
    return OPEN_FAILED_MESSAGE;
  }
  touch(session, { status: "starting", error: null, exitCode: null });
  try {
    const size = { cwd: cwd ?? null, cols: Math.max(session.term.cols, 2), rows: Math.max(session.term.rows, 1) };
    const { id } = await api.open(session.agentId ? { agent: session.agentId, resume, ...size } : { shell: shell as string, ...size });
    if (sessions.get(session.tabId) !== session) {
      void api.kill(id).catch(() => false); // tab ditutup selagi membuka
      return null;
    }
    byPty.set(id, session);
    if (session.agentId) setAgentStatus(session.tabId, { status: "unknown", source: null });
    touch(session, { ptyId: id, status: "running" });
    fitTerminal(session);
    return null;
  } catch (cause) {
    const raw = String((cause as Error)?.message);
    const message = /terlalu banyak terminal/.test(raw) ? PTY_LIMIT_MESSAGE : /agent tidak terpasang/.test(raw) ? AGENT_MISSING_MESSAGE : OPEN_FAILED_MESSAGE;
    touch(session, { status: "failed", error: message });
    return message;
  }
}

export function restartTerminalPty(session: TerminalSession, cwd?: string | null, resume = false): Promise<string | null> {
  session.term.reset();
  return startTerminalPty(session, cwd, resume);
}

export function stopTerminalSession(tabId: string) {
  const session = sessions.get(tabId);
  if (!session) return;
  sessions.delete(tabId);
  clearAgentStatus(tabId);
  if (session.ptyId) {
    byPty.delete(session.ptyId);
    void bridge()?.kill(session.ptyId).catch(() => false);
  }
  session.term.dispose();
}
