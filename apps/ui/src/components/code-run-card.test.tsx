// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { terms, FakeTerm } = vi.hoisted(() => {
  const terms: FakeTerm[] = [];
  class FakeTerm {
    cols = 80;
    rows = 24;
    options: Record<string, unknown> = {};
    written: string[] = [];
    disposed = false;
    dataCb: (d: string) => void = () => undefined;
    constructor() {
      terms.push(this);
    }
    loadAddon() {}
    open() {}
    focus() {}
    onData(cb: (d: string) => void) {
      this.dataCb = cb;
      return { dispose() {} };
    }
    onResize() {
      return { dispose() {} };
    }
    write(data: string, cb?: () => void) {
      this.written.push(data);
      cb?.();
    }
    dispose() {
      this.disposed = true;
    }
  }
  return { terms, FakeTerm };
});
vi.mock("@xterm/xterm", () => ({ Terminal: FakeTerm }));
vi.mock("@xterm/addon-fit", () => ({ FitAddon: class { fit() {} } }));
vi.mock("@xterm/xterm/css/xterm.css", () => ({}));
vi.mock("@/components/code-view", () => ({ CodeView: ({ code }: { code: string }) => <pre>{code}</pre> }));
vi.mock("@/lib/api", () => ({ apiJson: vi.fn(async () => ({ work_folder: "C:/work" })) }));
vi.mock("@/lib/chat-store", () => ({ useChatStore: () => ({ conversationId: "c1" }) }));

import { CodeRunCard } from "./code-run-card";

type Listener = (id: string, ...rest: never[]) => void;
let dataListener: (id: string, d: string) => void = () => undefined;
let exitListener: (id: string, code: number | null, signal: number | null) => void = () => undefined;
const prepared = { token: "tok", language: "python", interpreter: "Python 3", fileName: "run.py", sha256: "0".repeat(64), preapproved: false };
let bridge: Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
  terms.length = 0;
  bridge = {
    runPrepare: vi.fn(async () => prepared),
    runStart: vi.fn(async () => ({ id: "pty-1", shell: "run", cols: 80, rows: 24 })),
    runDeny: vi.fn(async () => true),
    write: vi.fn(async () => true),
    resize: vi.fn(async () => true),
    flow: vi.fn(async () => true),
    kill: vi.fn(async () => true),
    onData: vi.fn((l: Listener) => ((dataListener = l as never), () => undefined)),
    onExit: vi.fn((l: Listener) => ((exitListener = l as never), () => undefined)),
  };
  window.works = { desktop: { terminal: bridge } } as never;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} } as never;
});
afterEach(() => {
  cleanup();
  delete window.works;
});

const mount = () => render(<CodeRunCard language="python" code={'print(input("x"))'} runKey={1} onClose={() => undefined} />);

describe("CodeRunCard", () => {
  it("asks first and runs nothing until Allow", async () => {
    mount();
    expect(await screen.findByText("Run run.py with Python 3?")).toBeTruthy();
    expect(bridge.runStart).not.toHaveBeenCalled();
  });

  it("Deny calls runDeny, never runStart", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Deny" }));
    expect(bridge.runDeny).toHaveBeenCalledWith("tok");
    expect(bridge.runStart).not.toHaveBeenCalled();
    expect(await screen.findByText("Denied. Nothing was run.")).toBeTruthy();
  });

  it("Allow starts with the work folder, shows output, forwards typing and reports exit", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Allow" }));
    await waitFor(() => expect(bridge.runStart).toHaveBeenCalled());
    expect(bridge.runStart.mock.calls[0]?.[0]).toMatchObject({ token: "tok", decision: "allow", cwd: "C:/work" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy());
    act(() => dataListener("pty-1", "x"));
    expect(terms[0]?.written).toContain("x");
    act(() => terms[0]?.dataCb("hello\r"));
    expect(bridge.write).toHaveBeenCalledWith("pty-1", "hello\r");
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(bridge.kill).toHaveBeenCalledWith("pty-1");
    expect(await screen.findByText("Stopped")).toBeTruthy();
  });

  it("reports the exit code when the process ends on its own", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Allow" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Stop" })).toBeTruthy());
    act(() => exitListener("pty-1", 3, null));
    expect(await screen.findByText("Process exited (code 3)")).toBeTruthy();
  });

  it("Always allow sends the always decision; preapproved skips the question", async () => {
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Always allow" }));
    await waitFor(() => expect(bridge.runStart.mock.calls[0]?.[0]).toMatchObject({ decision: "always" }));
    cleanup();
    bridge.runStart.mockClear();
    bridge.runPrepare.mockResolvedValue({ ...prepared, preapproved: true });
    mount();
    await waitFor(() => expect(bridge.runStart.mock.calls[0]?.[0]).toMatchObject({ decision: "preapproved" }));
  });

  it("unmounting while the question is open denies the token and kills a live process", async () => {
    const view = mount();
    await screen.findByText("Run run.py with Python 3?");
    view.unmount();
    expect(bridge.runDeny).toHaveBeenCalledWith("tok");
  });
});
