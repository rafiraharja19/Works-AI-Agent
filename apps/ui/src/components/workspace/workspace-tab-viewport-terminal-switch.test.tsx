// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceTab } from "@/lib/workspace";
import { WorkspaceTabViewport } from "./workspace-tab-viewport";

const mounts: string[] = [];
const unmounts: string[] = [];
vi.mock("@/components/terminal-tab-pane", () => ({
  TerminalTabPane: ({ tab }: { tab: WorkspaceTab }) => {
    useEffect(() => {
      mounts.push(tab.id);
      return () => void unmounts.push(tab.id);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps -- hanya mount/unmount sungguhan, bukan ganti props
    return <div data-testid="live-terminal" />;
  },
}));
vi.mock("@/components/side-chat-tab-pane", () => ({ SideChatTabPane: () => null }));

const term = (id: string): WorkspaceTab => ({ id, kind: "terminal", title: id, shellId: "cmd", dormant: false, status: "idle" }) as WorkspaceTab;

afterEach(() => {
  cleanup();
  mounts.length = 0;
  unmounts.length = 0;
});

describe("pindah antar tab terminal (uji live 34.15 B)", () => {
  it("memasang ulang panel terminal per tab, agar xterm tab lama tidak tertinggal di host yang sama", () => {
    const { rerender } = render(<WorkspaceTabViewport tab={term("t1")} onNewTab={() => undefined} onWakeTab={() => undefined} />);
    rerender(<WorkspaceTabViewport tab={term("t2")} onNewTab={() => undefined} onWakeTab={() => undefined} />);
    expect(mounts).toEqual(["t1", "t2"]);
    expect(unmounts).toEqual(["t1"]);
  });
});
