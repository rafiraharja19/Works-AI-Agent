// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { __devSeedChatState } from "@/lib/chat-store";
import { createDefaultWorkspaceLayout, openTab, resetWorkspaceStore, type WorkspaceTab } from "@/lib/workspace";
import { WorkspaceTabContextMenu } from "./workspace-tab-context-menu";
import { WorkspaceTabHoverCard } from "./workspace-tab-hover-card";
import { WorkspaceTabPill } from "./workspace-tab-pill";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
});

afterEach(() => {
  cleanup();
  __devSeedChatState({ conversations: [], conversationId: null, messages: [] });
  resetWorkspaceStore(createDefaultWorkspaceLayout());
});

function renderHoverPill(tab: WorkspaceTab, active = true) {
  let model = createDefaultWorkspaceLayout({ initialTab: tab });
  if (tab.id !== "tab-1") {
    model = openTab(model, { id: "extra", kind: "chat", title: "Other" });
  }
  resetWorkspaceStore(model);

  return render(
    <TooltipProvider delayDuration={0} skipDelayDuration={0}>
      <WorkspaceTabContextMenu groupId="g0" tab={tab} hasClosableOtherTabs>
        <WorkspaceTabHoverCard tab={tab} active={active}>
          <WorkspaceTabPill tab={tab} active={active} onActivate={() => {}} onClose={() => {}} />
        </WorkspaceTabHoverCard>
      </WorkspaceTabContextMenu>
    </TooltipProvider>,
  );
}

describe("WorkspaceTabHoverCard (Fase 33.5)", () => {
  it.each([true, false])("tab berkas sementara=%s: petunjuk klik dua kali hanya untuk yang sementara (34.18c)", async (isPreview) => {
    const tab: WorkspaceTab = { id: "tab-file", kind: "file-preview", title: "a.ts", filePath: "D:\\a.ts", isPreview, isPinned: false, color: null, status: "idle" };
    const { container } = renderHoverPill(tab, true);
    fireEvent.focus(container.querySelector('[data-tab-id="tab-file"]')!);
    await waitFor(() => expect(document.querySelector('[data-tab-hover-card="tab-file"]')).not.toBeNull());
    const text = document.querySelector('[data-tab-hover-card="tab-file"]')!.textContent;
    expect(text?.includes("Double-click to keep open")).toBe(isPreview);
  });

  it("menampilkan pratinjau hover di side='bottom' dengan judul penuh, judul asli, status, dan detail URL", async () => {
    const tab: WorkspaceTab = {
      id: "tab-web",
      kind: "browser",
      title: "Very long documentation title",
      customTitle: "Docs mirror",
      url: "https://docs.example.com/reference/workspace-tabs",
      isPinned: true,
      color: "blue",
      status: "unread",
      dormant: true,
    };
    const { container } = renderHoverPill(tab, true);
    const pill = container.querySelector<HTMLElement>('[data-tab-id="tab-web"]')!;

    // Tidak ada atribut title HTML bawaan di [role="tab"]
    expect(pill.querySelector('[role="tab"]')?.hasAttribute("title")).toBe(false);

    fireEvent.focus(pill);

    const card = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('[data-tab-hover-card="tab-web"]');
      expect(el).not.toBeNull();
      return el!;
    });

    expect(card.getAttribute("data-side")).toBe("bottom");
    expect(card.className).toContain("bg-pop");
    expect(card.className).toContain("rounded-xl");
    expect(card.className).toContain("shadow-popover");
    expect(card.textContent).toContain("Docs mirror");
    expect(card.textContent).toContain("Original: Very long documentation title");
    expect(card.textContent).toContain("Works browser");
    expect(card.textContent).toContain("Pinned");
    expect(card.textContent).toContain("Unread");
    expect(card.textContent).toContain("Dormant");
    expect(card.textContent).toContain("https://docs.example.com/reference/workspace-tabs");
  });

  it("menampilkan detail filePath, terminal shell, dan percakapan induk side-chat", async () => {
    const now = "2026-12-13T00:00:00Z";
    __devSeedChatState({
      conversations: [
        {
          id: "conv-parent",
          title: "Architecture review thread",
          archived: false,
          pinned: false,
          unread: false,
          ai_status: "idle",
          ai_status_at: now,
          running_summary: null,
          summary_upto: null,
          last_message_at: now,
          created_at: now,
          updated_at: now,
        },
      ],
      conversationId: "conv-parent",
      messages: [],
    });

    const fileTab: WorkspaceTab = {
      id: "tab-file",
      kind: "file-preview",
      title: "notes.md",
      filePath: "D:/workspace/docs/notes.md",
      isPinned: false,
      color: null,
      status: "idle",
    };
    const r1 = renderHoverPill(fileTab);
    fireEvent.focus(r1.container.querySelector('[data-tab-id="tab-file"]')!);
    const fileCard = await waitFor(() => document.querySelector('[data-tab-hover-card="tab-file"]')!);
    expect(fileCard.textContent).toContain("File preview");
    expect(fileCard.textContent).toContain("D:/workspace/docs/notes.md");
    r1.unmount();

    const termTab: WorkspaceTab = {
      id: "tab-term",
      kind: "terminal",
      title: "PowerShell",
      shellId: "git-bash",
      isPinned: false,
      color: null,
      status: "working",
      dormant: true,
    };
    const r2 = renderHoverPill(termTab);
    fireEvent.focus(r2.container.querySelector('[data-tab-id="tab-term"]')!);
    const termCard = await waitFor(() => document.querySelector('[data-tab-hover-card="tab-term"]')!);
    expect(termCard.textContent).toContain("Git Bash · Dormant");
    expect(termCard.textContent).toContain("Working");
    r2.unmount();

    const sideTab: WorkspaceTab = {
      id: "tab-side",
      kind: "side-chat",
      title: "Quick check",
      conversationId: "conv-parent",
      isPinned: false,
      color: "green",
      status: "done",
    };
    const r3 = renderHoverPill(sideTab);
    fireEvent.focus(r3.container.querySelector('[data-tab-id="tab-side"]')!);
    const sideCard = await waitFor(() => document.querySelector('[data-tab-hover-card="tab-side"]')!);
    expect(sideCard.textContent).toContain("Side chat");
    expect(sideCard.textContent).toContain("Architecture review thread");
    expect(sideCard.textContent).toContain("Unread");
  });

  it("menutup hover card saat contextMenu atau dragStart dipicu dan tetap membuka ContextMenu", async () => {
    const tab: WorkspaceTab = {
      id: "tab-ctx",
      kind: "chat",
      title: "Context target",
      providerId: "anthropic",
      isPinned: false,
      color: null,
      status: "idle",
    };
    const { container } = renderHoverPill(tab);
    const pill = container.querySelector<HTMLElement>('[data-tab-id="tab-ctx"]')!;

    fireEvent.focus(pill);
    await waitFor(() => expect(document.querySelector('[data-tab-hover-card="tab-ctx"]')).not.toBeNull());

    fireEvent.contextMenu(pill);
    await waitFor(() => {
      expect(document.querySelector('[data-tab-hover-card="tab-ctx"]')).toBeNull();
      expect(document.querySelector("[data-tab-ctx-rename]")).not.toBeNull();
    });

    // Tutup menu lalu buka hover lagi & cek dragStart menutup hover card
    fireEvent.keyDown(document.activeElement || document.body, { key: "Escape" });
    fireEvent.focus(pill);
    await waitFor(() => expect(document.querySelector('[data-tab-hover-card="tab-ctx"]')).not.toBeNull());
    fireEvent.dragStart(pill);
    await waitFor(() => expect(document.querySelector('[data-tab-hover-card="tab-ctx"]')).toBeNull());
  });
});
