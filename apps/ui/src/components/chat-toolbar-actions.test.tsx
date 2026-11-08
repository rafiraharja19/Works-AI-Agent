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

  it("Folder dan Terminal nonaktif tanpa folder kerja atau tanpa jembatan desktop", async () => {
    const openFolder = vi.fn();
    window.works = { desktop: { openFolder } as never };
    renderWithApp(<ChatToolbarActions conversationId={null} railOpen onToggleRail={() => {}} menu={menu} />);
    const folder = await screen.findByRole("button", { name: "Open work folder" });
    expect(folder.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(folder);
    expect(openFolder).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Open terminal" }).getAttribute("aria-disabled")).toBe("true");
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
    await waitFor(() => expect(screen.getByRole("button", { name: "Open work folder" }).getAttribute("aria-disabled")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Open work folder" }));
    fireEvent.click(screen.getByRole("button", { name: "Open terminal" }));
    await waitFor(() => expect(openFolder).toHaveBeenCalledWith("/kerja"));
    expect(openTerminal).toHaveBeenCalledWith("/kerja");
  });
});

describe("ChatModeBadge", () => {
  it("mode plan berwarna accent", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ last_mode: "plan", modes: ["manual", "plan", "auto"] }), { status: 200, headers: { "content-type": "application/json" } })));
    renderWithApp(<ChatModeBadge conversationId={null} />);
    const badge = await screen.findByText("Plan");
    expect(badge.className).toContain("text-accent-link");
  });
});
