// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatModeBadge, ChatToolbarActions } from "@/components/chat-toolbar-actions";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete window.works;
});

const menu = <button aria-label="More">⋯</button>;

describe("ChatToolbarActions (5.6)", () => {
  it("urutan tetap: Show browser, Open work folder, Open terminal, menu, rail", async () => {
    renderWithApp(<ChatToolbarActions conversationId={null} railOpen={false} onToggleRail={() => {}} menu={menu} />);
    const names = (await screen.findAllByRole("button")).map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["Show browser", "Open work folder", "Open terminal", "More", "Show session rail"]);
  });

  it("tanpa jembatan desktop Folder dan Terminal nonaktif", async () => {
    renderWithApp(<ChatToolbarActions conversationId={null} railOpen onToggleRail={() => {}} menu={menu} />);
    const folder = await screen.findByRole("button", { name: "Open work folder" });
    expect(folder.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("button", { name: "Open terminal" }).getAttribute("aria-disabled")).toBe("true");
  });

  it("tanpa folder kerja (landing) tombol aktif dan memanggil jembatan tanpa jalur (home oleh proses utama)", async () => {
    const openFolder = vi.fn(async () => "");
    const openTerminal = vi.fn(async () => ({ pid: 1 }));
    window.works = { desktop: { openFolder, openTerminal } as never };
    renderWithApp(<ChatToolbarActions conversationId={null} railOpen onToggleRail={() => {}} menu={menu} />);
    const folder = await screen.findByRole("button", { name: "Open work folder" });
    expect(folder.getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(folder);
    fireEvent.click(screen.getByRole("button", { name: "Open terminal" }));
    await waitFor(() => expect(openFolder).toHaveBeenCalledWith(undefined));
    expect(openTerminal).toHaveBeenCalledWith(undefined);
  });

  it("titik aktivitas hanya saat ada run; rail pressed saat terbuka", async () => {
    const first = renderWithApp(<ChatToolbarActions conversationId={null} railOpen onToggleRail={() => {}} menu={menu} />);
    const toggle = await screen.findByRole("button", { name: "Hide session rail" });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(first.container.querySelector("[data-activity-dot]")).toBeNull();
    cleanup();
    const second = renderWithApp(<ChatToolbarActions conversationId={null} railOpen onToggleRail={() => {}} running menu={menu} />);
    await screen.findByRole("button", { name: "Hide session rail" });
    expect(second.container.querySelector("[data-activity-dot]")).not.toBeNull();
  });

  it("Folder dan Terminal membuka folder kerja lewat jembatan desktop", async () => {
    stubBackend({ "GET /api/conversations/c1/work-folder": { work_folder: "/kerja", is_default: false } });
    const openFolder = vi.fn(async () => "");
    const openTerminal = vi.fn(async () => ({ pid: 1 }));
    window.works = { desktop: { openFolder, openTerminal } as never };
    renderWithApp(<ChatToolbarActions conversationId="c1" railOpen={false} onToggleRail={() => {}} menu={menu} />);
    // Tombol aktif sebelum query folder selesai (jatuh ke home); klik diulang sampai folder percakapan terbaca.
    await waitFor(() => {
      fireEvent.click(screen.getByRole("button", { name: "Open work folder" }));
      fireEvent.click(screen.getByRole("button", { name: "Open terminal" }));
      expect(openFolder).toHaveBeenCalledWith("/kerja");
      expect(openTerminal).toHaveBeenCalledWith("/kerja");
    });
  });
});

describe("ChatModeBadge", () => {
  it("mode plan berwarna accent", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ last_mode: "plan", modes: ["manual", "plan", "auto"] }), { status: 200, headers: { "content-type": "application/json" } })));
    renderWithApp(<ChatModeBadge conversationId={null} />);
    const badge = await screen.findByText("Plan");
    expect(badge.className).toContain("text-accent-link");
  });

  it("mode manual tidak menampilkan lencana; auto tampil", async () => {
    const reply = (mode: string) => vi.fn(async () => new Response(JSON.stringify({ last_mode: mode, modes: ["manual", "plan", "auto"] }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", reply("manual"));
    const { container, unmount } = renderWithApp(<ChatModeBadge conversationId={null} />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(container.querySelector("[data-mode-badge]")).toBeNull();
    unmount();
    vi.stubGlobal("fetch", reply("auto"));
    renderWithApp(<ChatModeBadge conversationId={null} />);
    expect(await screen.findByText("Auto")).toBeTruthy();
  });
});
