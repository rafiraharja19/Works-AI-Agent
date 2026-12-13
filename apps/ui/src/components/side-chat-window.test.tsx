// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { APPEARANCE_STORAGE_KEY, TEXT_SIZE_VAR } from "@/lib/appearance";
import { newTab } from "@/lib/side-chat/model";
import { __devSeedSideChat } from "@/lib/side-chat/store";
import { writeWindowHandoff } from "@/lib/side-chat/window-bridge";
import { THEME_STORAGE_KEY } from "@/lib/theme";
import { UI_SIZE_STORAGE_KEY } from "@/lib/ui-size";

vi.mock("@/lib/conversations", () => ({ getConversation: vi.fn().mockResolvedValue({ id: "c1", title: "Rencana pekan" }) }));
import { SideChatWindow } from "@/components/side-chat-window";

const Page = () => <SideChatWindow tabId="tab-1" />;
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
afterEach(() => {
  cleanup();
  __devSeedSideChat(null);
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  document.documentElement.removeAttribute("data-ui-size");
  document.documentElement.removeAttribute("data-text-size");
  document.documentElement.style.removeProperty(TEXT_SIZE_VAR);
  document.documentElement.removeAttribute("data-ui-font");
  document.documentElement.style.colorScheme = "";
  delete (window as unknown as { works?: unknown }).works;
  vi.clearAllMocks();
});

// Render dibungkus `await act`: komponen yang suspend di render sinkron membuat akar tersangkut kosong (dulu terlihat sebagai tes "lambat").
test("jendela menampilkan tab serahan, baris Reads, composer; Keep on top dan Send to main lewat IPC", async () => {
  await act(async () => void render(<Page />));
  expect(await screen.findByText("jawaban WAL")).toBeTruthy();
  expect(await screen.findByText("Reads this conversation · nothing here is added to it")).toBeTruthy();
  expect(screen.getByRole("textbox")).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Keep on top" }));
  await vi.waitFor(() => expect(desktop.setSideChatOnTop).toHaveBeenCalledWith(true));
  await vi.waitFor(() => expect(screen.getByRole("button", { name: "Keep on top" }).getAttribute("aria-pressed")).toBe("true"));

  fireEvent.click(screen.getByRole("button", { name: "Send to main chat" }));
  expect(desktop.sendSideChatToMain).toHaveBeenCalled();
});

test("tanpa serah-terima (rute dibuka manual): hanya pesan kosong, tanpa galat", async () => {
  localStorage.clear();
  render(<Page />);
  expect(await screen.findByText(/side chat/i)).toBeTruthy();
});

test("sinkron Appearance lewat event storage dan bersih saat unmount", async () => {
  let rendered!: ReturnType<typeof render>;
  await act(async () => {
    rendered = render(<Page />);
  });
  expect(await screen.findByText("jawaban WAL")).toBeTruthy();

  localStorage.setItem(THEME_STORAGE_KEY, "dark");
  window.dispatchEvent(new StorageEvent("storage", { key: THEME_STORAGE_KEY, storageArea: window.localStorage }));
  expect(document.documentElement.getAttribute("data-theme")).toBe("dark");

  localStorage.setItem(UI_SIZE_STORAGE_KEY, "large");
  window.dispatchEvent(new StorageEvent("storage", { key: UI_SIZE_STORAGE_KEY, storageArea: window.localStorage }));
  expect(document.documentElement.getAttribute("data-ui-size")).toBe("large");

  localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: "lg", uiFont: "serif" }));
  window.dispatchEvent(new StorageEvent("storage", { key: APPEARANCE_STORAGE_KEY, storageArea: window.localStorage }));
  expect(document.documentElement.getAttribute("data-text-size")).toBe("18");
  expect(document.documentElement.style.getPropertyValue(TEXT_SIZE_VAR)).toBe("18px");
  expect(document.documentElement.getAttribute("data-ui-font")).toBe("serif");

  localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ textSize: 15, uiFont: "serif" }));
  window.dispatchEvent(new StorageEvent("storage", { key: APPEARANCE_STORAGE_KEY, storageArea: window.localStorage }));
  expect(document.documentElement.getAttribute("data-text-size")).toBe("15");
  expect(document.documentElement.style.getPropertyValue(TEXT_SIZE_VAR)).toBe("15px");

  rendered.unmount();
  localStorage.setItem(THEME_STORAGE_KEY, "light");
  window.dispatchEvent(new StorageEvent("storage", { key: THEME_STORAGE_KEY, storageArea: window.localStorage }));
  expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
});
