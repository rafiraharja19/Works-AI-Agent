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

describe("ChatToolbarActions (5.6 / 33.2)", () => {
  it("hanya merender menu dan toggle session rail (tanpa tombol luar OS)", async () => {
    renderWithApp(<ChatToolbarActions railOpen={false} onToggleRail={() => {}} menu={menu} />);
    const names = (await screen.findAllByRole("button")).map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["More", "Show session rail"]);
  });

  it("tanpa onToggleRail hanya merender menu", async () => {
    renderWithApp(<ChatToolbarActions railOpen={false} menu={menu} />);
    const names = (await screen.findAllByRole("button")).map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["More"]);
  });

  it("titik aktivitas hanya saat ada run; rail pressed saat terbuka", async () => {
    const first = renderWithApp(<ChatToolbarActions railOpen onToggleRail={() => {}} menu={menu} />);
    const toggle = await screen.findByRole("button", { name: "Hide session rail" });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(first.container.querySelector("[data-activity-dot]")).toBeNull();
    cleanup();
    const second = renderWithApp(<ChatToolbarActions railOpen onToggleRail={() => {}} running menu={menu} />);
    await screen.findByRole("button", { name: "Hide session rail" });
    expect(second.container.querySelector("[data-activity-dot]")).not.toBeNull();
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
