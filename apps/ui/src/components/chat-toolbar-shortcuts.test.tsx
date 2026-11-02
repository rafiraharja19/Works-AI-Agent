// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatToolbarShortcuts } from "@/components/chat-toolbar-shortcuts";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  delete (window as { works?: unknown }).works;
});

describe("ChatToolbarShortcuts (pintasan bilah ikon, 14b.5)", () => {
  it("di browser biasa hanya Globe dan Export; Folder dan Terminal butuh Electron", async () => {
    stubBackend({});
    renderWithApp(<ChatToolbarShortcuts conversationId="c1" title="Rencana" />, "/chat");
    expect(await screen.findByRole("button", { name: "Show browser" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Export conversation" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open environment folder" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Open PowerShell" })).toBeNull();
  });

  it("Export disembunyikan tanpa percakapan (landing, incognito)", async () => {
    stubBackend({});
    renderWithApp(<ChatToolbarShortcuts conversationId={null} title="" />, "/chat");
    await screen.findByRole("button", { name: "Show browser" });
    expect(screen.queryByRole("button", { name: "Export conversation" })).toBeNull();
  });

  it("Globe memanggil POST /api/browser/show", async () => {
    const show = vi.fn(() => ({ shown: true }));
    stubBackend({ "POST /api/browser/show": show });
    renderWithApp(<ChatToolbarShortcuts conversationId="c1" title="" />, "/chat");
    fireEvent.click(await screen.findByRole("button", { name: "Show browser" }));
    await waitFor(() => expect(show).toHaveBeenCalledTimes(1));
  });

  it("di Electron Folder dan Terminal memanggil jembatan tanpa argumen", async () => {
    const openEnvironmentFolder = vi.fn(async () => "ok");
    const openTerminal = vi.fn(async () => "ok");
    (window as { works?: unknown }).works = { desktop: { openEnvironmentFolder, openTerminal } };
    stubBackend({});
    renderWithApp(<ChatToolbarShortcuts conversationId="c1" title="" />, "/chat");
    fireEvent.click(await screen.findByRole("button", { name: "Open environment folder" }));
    fireEvent.click(screen.getByRole("button", { name: "Open PowerShell" }));
    await waitFor(() => expect(openTerminal).toHaveBeenCalledTimes(1));
    expect(openEnvironmentFolder).toHaveBeenCalledWith();
    expect(openTerminal).toHaveBeenCalledWith();
  });

  it("Export membuka dialog format", async () => {
    stubBackend({});
    renderWithApp(<ChatToolbarShortcuts conversationId="c1" title="Rencana" />, "/chat");
    fireEvent.click(await screen.findByRole("button", { name: "Export conversation" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
  });
});
