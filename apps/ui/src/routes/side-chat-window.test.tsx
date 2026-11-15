// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { newTab } from "@/lib/side-chat/model";
import { __devSeedSideChat } from "@/lib/side-chat/store";
import { writeWindowHandoff } from "@/lib/side-chat/window-bridge";
import { renderWithApp } from "@/test/render";

vi.mock("@/lib/conversations", () => ({ getConversation: vi.fn().mockResolvedValue({ id: "c1", title: "Rencana pekan" }) }));
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const original = await importOriginal<typeof import("@tanstack/react-router")>();
  return { ...original, createFileRoute: () => (options: Record<string, unknown>) => ({ ...options, useSearch: () => ({ tab: "tab-1" }) }) };
});

import { Route } from "./side-chat-window";

const Page = (Route as unknown as { component: () => React.JSX.Element }).component;
const desktop = { setSideChatOnTop: vi.fn().mockResolvedValue(true), sendSideChatToMain: vi.fn().mockResolvedValue(true) };

beforeEach(() => {
  (window as unknown as { works: unknown }).works = { desktop };
  Element.prototype.scrollIntoView ??= () => {};
  Object.defineProperty(window, "matchMedia", { configurable: true, value: (q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }) });
  const now = new Date().toISOString();
  const tab = {
    ...newTab("tab-1", "m1"),
    messages: [
      { id: "u", role: "user" as const, text: "apa itu WAL", createdAt: now },
      { id: "a", role: "assistant" as const, text: "jawaban WAL", createdAt: now },
    ],
  };
  writeWindowHandoff("tab-1", { conversationId: "c1", tab });
});
vi.setConfig({ testTimeout: 60_000 });
afterEach(() => {
  cleanup();
  __devSeedSideChat(null);
  localStorage.clear();
  delete (window as unknown as { works?: unknown }).works;
  vi.clearAllMocks();
});

test("jendela menampilkan tab serahan, baris Reads, composer; Keep on top dan Send to main lewat IPC", async () => {
  renderWithApp(<Page />);
  expect(await screen.findByText("jawaban WAL", {}, { timeout: 20000 })).toBeTruthy();
  expect(await screen.findByText("Reads Rencana pekan · nothing here is added to it", {}, { timeout: 20000 })).toBeTruthy();
  expect(screen.getByRole("textbox")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Keep on top" }));
  await vi.waitFor(() => expect(desktop.setSideChatOnTop).toHaveBeenCalledWith(true));
  await vi.waitFor(() => expect(screen.getByRole("button", { name: "Keep on top" }).getAttribute("aria-pressed")).toBe("true"));

  fireEvent.click(screen.getByRole("button", { name: "Send to main chat" }));
  expect(desktop.sendSideChatToMain).toHaveBeenCalled();
});

test("tanpa serah-terima (rute dibuka manual): hanya pesan kosong, tanpa galat", async () => {
  localStorage.clear();
  renderWithApp(<Page />);
  expect(await screen.findByText(/side chat/i, {}, { timeout: 20000 })).toBeTruthy();
});
