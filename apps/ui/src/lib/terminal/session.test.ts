// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { terms, FakeTerm } = vi.hoisted(() => {
const terms: Array<{ disposed: boolean; element: HTMLElement | null; written: string[]; dataCb: (d: string) => void; resizeCb: (s: { cols: number; rows: number }) => void; write: (d: string, cb?: () => void) => void }> = [];
class FakeTerm {
  cols = 80;
  rows = 24;
  options: Record<string, unknown> = {};
  element: HTMLElement | null = null;
  written: string[] = [];
  disposed = false;
  dataCb: (d: string) => void = () => undefined;
  resizeCb: (s: { cols: number; rows: number }) => void = () => undefined;
  constructor() {
    terms.push(this);
  }
  loadAddon() {}
  open(host: HTMLElement) {
    this.element = document.createElement("div");
    host.appendChild(this.element);
  }
  onData(cb: (d: string) => void) {
    this.dataCb = cb;
  }
  onResize(cb: (s: { cols: number; rows: number }) => void) {
    this.resizeCb = cb;
  }
  attachCustomKeyEventHandler() {}
  write(data: string, cb?: () => void) {
    this.written.push(data);
    cb?.();
  }
  reset() {
    this.written = [];
  }
  focus() {}
  paste() {}
  getSelection() {
    return "";
  }
  dispose() {
    this.disposed = true;
  }
}
return { terms, FakeTerm };
});
vi.mock("@xterm/xterm", () => ({ Terminal: FakeTerm }));
vi.mock("@xterm/addon-fit", () => ({ FitAddon: class { fit() {} } }));

import { resetWorkspaceStore } from "@/lib/workspace";
import {
  attachTerminal,
  createTerminalSession,
  getTerminalSession,
  PTY_LIMIT_MESSAGE,
  restartTerminalPty,
  startTerminalPty,
  stopTerminalSession,
} from "./session";

type Bridge = NonNullable<NonNullable<Window["works"]>["desktop"]>["terminal"];
let dataListener: (id: string, d: string) => void = () => undefined;
let exitListener: (id: string, code: number | null, signal: number | null) => void = () => undefined;
let bridge: NonNullable<Bridge>;
let n = 0;

beforeEach(() => {
  terms.length = 0;
  localStorage.clear();
  bridge = {
    shells: vi.fn(async () => []),
    open: vi.fn(async (req) => ({ id: `pty-${++n}`, shell: req.shell, cols: 80, rows: 24 })),
    write: vi.fn(async () => true),
    resize: vi.fn(async () => true),
    flow: vi.fn(async () => true),
    kill: vi.fn(async () => true),
    onData: (l) => ((dataListener = l), () => undefined),
    onExit: (l) => ((exitListener = l), () => undefined),
  };
  window.works = { desktop: { terminal: bridge } as never };
});
afterEach(() => {
  for (const id of ["t1", "t2"]) stopTerminalSession(id);
  delete window.works;
});

describe("sesi terminal", () => {
  it("membuka PTY dengan id shell IPC dan cwd; tidak menyimpan apa pun ke localStorage", async () => {
    const s = createTerminalSession("t1", "pwsh");
    attachTerminal(s, document.body.appendChild(document.createElement("div")));
    expect(await startTerminalPty(s, "D:\\work")).toBeNull();
    expect(bridge.open).toHaveBeenCalledWith(expect.objectContaining({ shell: "powershell", cwd: "D:\\work" }));
    dataListener(s.ptyId!, "rahasia-keluaran");
    expect(terms[0]!.written).toContain("rahasia-keluaran");
    expect(JSON.stringify({ ...localStorage })).not.toContain("rahasia-keluaran");
    expect(localStorage.length).toBe(0);
  });

  it("input dan resize diteruskan ke PTY; input besar dipotong", async () => {
    const s = createTerminalSession("t1", "cmd");
    await startTerminalPty(s);
    terms[0]!.dataCb("ls\r");
    expect(bridge.write).toHaveBeenCalledWith(s.ptyId, "ls\r");
    terms[0]!.dataCb("x".repeat(40 * 1024));
    expect(vi.mocked(bridge.write).mock.calls.every(([, d]) => d.length <= 16 * 1024)).toBe(true);
    terms[0]!.resizeCb({ cols: 100, rows: 30 });
    expect(bridge.resize).toHaveBeenCalledWith(s.ptyId, 100, 30);
  });

  it("flow control: keluaran besar menjeda PTY lalu melanjutkan", async () => {
    const s = createTerminalSession("t1", "pwsh");
    await startTerminalPty(s);
    const pending: (() => void)[] = [];
    terms[0]!.write = (_d: string, cb?: () => void) => void (cb && pending.push(cb));
    dataListener(s.ptyId!, "a".repeat(600 * 1024));
    expect(bridge.flow).toHaveBeenCalledWith(s.ptyId, true);
    pending.forEach((cb) => cb());
    expect(bridge.flow).toHaveBeenLastCalledWith(s.ptyId, false);
  });

  it("exit menandai sesi selesai; restart membuka PTY baru", async () => {
    const s = createTerminalSession("t1", "pwsh");
    await startTerminalPty(s);
    const first = s.ptyId!;
    exitListener(first, 3, null);
    expect(s.status).toBe("exited");
    expect(s.exitCode).toBe(3);
    await restartTerminalPty(s);
    expect(s.status).toBe("running");
    expect(s.ptyId).not.toBe(first);
  });

  it("batas 6 PTY: galat jelas, tidak ada sesi hidup", async () => {
    vi.mocked(bridge.open).mockRejectedValueOnce(new Error("terlalu banyak terminal (maks 6)"));
    const s = createTerminalSession("t1", "pwsh");
    expect(await startTerminalPty(s)).toBe(PTY_LIMIT_MESSAGE);
    expect(s.status).toBe("failed");
    expect(s.ptyId).toBeNull();
  });

  it("menutup tab memanggil kill dan membuang sesi", async () => {
    resetWorkspaceStore();
    const s = createTerminalSession("t1", "pwsh");
    await startTerminalPty(s);
    const id = s.ptyId!;
    stopTerminalSession("t1");
    expect(bridge.kill).toHaveBeenCalledWith(id);
    expect(getTerminalSession("t1")).toBeUndefined();
    expect(terms[0]!.disposed).toBe(true);
  });
});
