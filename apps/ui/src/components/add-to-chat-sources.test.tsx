// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodeSelectionMenu } from "@/components/code-selection-menu";
import { TerminalTabPane } from "@/components/terminal-tab-pane";
import type { WorkspaceTab } from "@/lib/workspace";

const addText = vi.fn();
vi.mock("@/lib/add-to-chat", () => ({ addTextToChat: (...a: unknown[]) => addText(...a) }));

let selected = true;
let selectionCb: () => void = () => undefined;
const fakeSession = {
  status: "running", version: 0, error: null, exitCode: null,
  subscribe: () => () => undefined,
  term: {
    hasSelection: () => selected, getSelection: () => "FAIL a\nExpected 2", focus: vi.fn(), selectAll: vi.fn(), clear: vi.fn(),
    onSelectionChange: (cb: () => void) => { selectionCb = cb; return { dispose: vi.fn() }; },
  },
};
vi.mock("@/lib/terminal/session", () => ({
  getTerminalSession: () => fakeSession, createTerminalSession: () => fakeSession, attachTerminal: vi.fn(), fitTerminal: vi.fn(),
  pasteIntoTerminal: vi.fn(), restartTerminalPty: vi.fn(), startTerminalPty: vi.fn(), PTY_SHELL: { powershell: "pwsh" }, SHELL_LABELS: { powershell: "PowerShell" },
}));
vi.mock("@/lib/chat-store", () => ({ useChatStore: () => ({ conversationId: null }) }));

(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };

afterEach(() => {
  selected = true;
  cleanup();
  vi.clearAllMocks();
});

describe("Add to chat sources", () => {
  it("code: selection becomes a text attachment with its line range", () => {
    render(
      <CodeSelectionMenu name="db.py">
        <div>
          <span data-line="2">conn = connect()</span>
          <span data-line="3">conn.close()</span>
        </div>
      </CodeSelectionMenu>,
    );
    const first = screen.getByText("conn = connect()");
    const last = screen.getByText("conn.close()");
    const range = document.createRange();
    range.setStart(first.firstChild!, 0);
    range.setEnd(last.firstChild!, 12);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    fireEvent.contextMenu(first);
    fireEvent.click(screen.getByRole("menuitem", { name: "Add to chat" }));
    expect(addText).toHaveBeenCalledTimes(1);
    expect(addText.mock.calls[0].slice(0, 2)).toEqual(["code", "db.py"]);
    expect(addText.mock.calls[0][2]).toContain("conn.close()");
    expect(addText.mock.calls[0][3]).toBe("lines 2-3");
  });

  it("terminal: selection is added as terminal data", () => {
    (window as unknown as { works: unknown }).works = { desktop: { terminal: {} } };
    const tab = { id: "t1", kind: "terminal", shellId: "powershell", title: "Terminal" } as unknown as WorkspaceTab;
    const { container } = render(<TerminalTabPane tab={tab} />);
    fireEvent.contextMenu(container.querySelector("[aria-label$='terminal']")!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Add to chat" }));
    expect(addText).toHaveBeenCalledWith("terminal", "Terminal output", "FAIL a\nExpected 2", "2 lines");
  });

  it("terminal: menu items enable when text is selected after the pane rendered", () => {
    (window as unknown as { works: unknown }).works = { desktop: { terminal: {} } };
    selected = false;
    const tab = { id: "t1", kind: "terminal", shellId: "powershell", title: "Terminal" } as unknown as WorkspaceTab;
    const { container } = render(<TerminalTabPane tab={tab} />);
    selected = true;
    act(() => selectionCb());
    fireEvent.contextMenu(container.querySelector("[aria-label$='terminal']")!);
    const item = screen.getByRole("menuitem", { name: "Add to chat" });
    expect(item.hasAttribute("data-disabled")).toBe(false);
    selected = false;
    act(() => selectionCb());
    expect(screen.getByRole("menuitem", { name: "Add to chat" }).hasAttribute("data-disabled")).toBe(true);
  });
});
