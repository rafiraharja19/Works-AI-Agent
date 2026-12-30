// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatLandingState } from "@/components/chat-landing-state";
import { getActiveRuntimeKey, getConversationRuntime, sendChatMessage, startNewConversation, toggleIncognito } from "@/lib/chat-store";
import { createDefaultWorkspaceLayout, resetWorkspaceStore } from "@/lib/workspace";
import { renderWithApp, stubBackend } from "@/test/render";

const RECENT = {
  folders: [
    { path: "D:\\Projects\\Toko", name: "Toko", missing: false },
    { path: "D:\\Projects\\Lama", name: "Lama", missing: true },
    { path: "D:\\Projects\\Blog", name: "Blog", missing: false },
  ],
};

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
});
beforeEach(() => {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
  resetWorkspaceStore(createDefaultWorkspaceLayout({ initialTab: { id: "tab-1", kind: "chat", title: "New chat" } }));
  startNewConversation();
  stubBackend({ "GET /api/work-folders/recent": RECENT, "POST /api/permissions/folders/prepare": { needs_confirmation: false } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (window as { works?: unknown }).works;
  resetWorkspaceStore(createDefaultWorkspaceLayout());
});

const trigger = () => screen.getByRole("button", { name: /^Project: |^Select project/ });
const ready = () => screen.findByRole("button", { name: /^Project: |^Select project/ });
const openMenu = async () => {
  fireEvent.click(await ready());
  await screen.findByRole("option", { name: /Toko/ });
  return screen.getByRole("combobox", { name: "Search projects" });
};
const pending = () => getConversationRuntime(getActiveRuntimeKey()).pendingWorkFolder;

describe("project picker (38.2m)", () => {
  it("New chat composer is always open and shows the strip with This computer, no Plugins or Skills", async () => {
    const { container } = renderWithApp(<ChatLandingState />);
    await screen.findByRole("textbox");
    expect(container.querySelector<HTMLElement>(".composer-shell")?.dataset.composerState).toBe("open");
    expect(trigger().textContent).toContain("Select project");
    expect(screen.getByText("This computer")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Plugins|Skills/ })).toBeNull();
  });

  it("picks with the keyboard, skips a missing folder, unpicks by picking again", async () => {
    renderWithApp(<ChatLandingState />);
    let search = await openMenu();
    const missing = screen.getByRole("option", { name: /Lama/ });
    expect(missing.getAttribute("aria-disabled")).toBe("true");
    expect(missing.textContent).toContain("Folder not found");
    fireEvent.keyDown(search, { key: "ArrowDown" }); // Toko -> Blog, Lama dilewati
    fireEvent.keyDown(search, { key: "Enter" });
    await waitFor(() => expect(pending()).toBe("D:\\Projects\\Blog"));
    expect(trigger().textContent).toContain("Blog");

    search = await openMenu();
    expect(screen.getByRole("option", { name: /Blog/ }).getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("option", { name: /Blog/ }));
    expect(pending()).toBeNull();
  });

  it("filters, ignores Enter while an IME composes, and No project clears", async () => {
    renderWithApp(<ChatLandingState />);
    const search = await openMenu();
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText("No project matches")).toBeTruthy();
    fireEvent.change(search, { target: { value: "blog" } });
    fireEvent.keyDown(search, { key: "Enter", isComposing: true });
    expect(pending()).toBeNull();
    fireEvent.keyDown(search, { key: "Enter" });
    await waitFor(() => expect(pending()).toBe("D:\\Projects\\Blog"));
    await openMenu();
    fireEvent.click(screen.getByRole("option", { name: /No project/ }));
    expect(pending()).toBeNull();
  });

  it("explains an empty list", async () => {
    stubBackend({ "GET /api/work-folders/recent": { folders: [] } });
    renderWithApp(<ChatLandingState />);
    fireEvent.click(await ready());
    expect(await screen.findByText(/A project is a folder that Works may read and change/)).toBeTruthy();
  });

  it("Choose folder goes through the Windows dialog and the Access grant; cancel picks nothing", async () => {
    const pickFolder = vi.fn(async () => "D:\\Projects\\Baru");
    const grantFolder = vi.fn().mockResolvedValueOnce({ cancelled: true }).mockResolvedValue({ ok: true });
    (window as { works?: unknown }).works = { desktop: { pickFolder, grantFolder } };
    renderWithApp(<ChatLandingState />);
    await openMenu();
    fireEvent.click(screen.getByRole("option", { name: /Choose folder/ }));
    await waitFor(() => expect(grantFolder).toHaveBeenCalledWith({ kind: "allowed", path: "D:\\Projects\\Baru", access: "readwrite" }));
    expect(pending()).toBeNull();
    await openMenu();
    fireEvent.click(screen.getByRole("option", { name: /Choose folder/ }));
    await waitFor(() => expect(pending()).toBe("D:\\Projects\\Baru"));
  });

  it("asks for Access before using a recent folder that is not allowed yet", async () => {
    stubBackend({ "GET /api/work-folders/recent": RECENT, "POST /api/permissions/folders/prepare": { needs_confirmation: true } });
    const grantFolder = vi.fn().mockResolvedValueOnce({ cancelled: true }).mockResolvedValue({ ok: true });
    (window as { works?: unknown }).works = { token: "t", desktop: { grantFolder } };
    renderWithApp(<ChatLandingState />);
    await openMenu();
    fireEvent.click(screen.getByRole("option", { name: /Toko/ }));
    await waitFor(() => expect(grantFolder).toHaveBeenCalledWith({ kind: "allowed", path: "D:\\Projects\\Toko", access: "readwrite" }));
    expect(pending()).toBeNull();
    await openMenu();
    fireEvent.click(screen.getByRole("option", { name: /Toko/ }));
    await waitFor(() => expect(pending()).toBe("D:\\Projects\\Toko"));
  });

  it("keeps the choice per pane", async () => {
    renderWithApp(
      <>
        <ChatLandingState runtimeKey="draft:a" />
        <ChatLandingState runtimeKey="draft:b" />
      </>,
    );
    const [first] = await screen.findAllByRole("button", { name: "Select project" });
    fireEvent.click(first!);
    fireEvent.click(await screen.findByRole("option", { name: /Toko/ }));
    await waitFor(() => expect(getConversationRuntime("draft:a").pendingWorkFolder).toBe("D:\\Projects\\Toko"));
    expect(getConversationRuntime("draft:b").pendingWorkFolder).toBeNull();
  });

  it("is dimmed with a reason in incognito and on the web remote", async () => {
    toggleIncognito(true);
    renderWithApp(<ChatLandingState />);
    await ready();
    expect(trigger().getAttribute("aria-disabled")).toBe("true");
    expect(trigger().textContent).toContain("Incognito chats are not saved");
    fireEvent.click(trigger());
    expect(screen.queryByRole("listbox")).toBeNull();
    cleanup();

    toggleIncognito(false);
    vi.stubEnv("DEV", false);
    vi.stubEnv("VITE_WORKS_API_BASE", "");
    renderWithApp(<ChatLandingState />);
    await ready();
    expect(trigger().getAttribute("aria-disabled")).toBe("true");
    expect(trigger().textContent).toContain("Choose this in the desktop app");
    expect(screen.queryByText("This computer")).toBeNull();
    vi.unstubAllEnvs();
  });

  it("sends work_folder; a rejected folder keeps text and choice and shows the reason", async () => {
    const calls: FormData[] = [];
    const backend = globalThis.fetch; // stubBackend; body FormData ditangani di sini
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).includes("/api/chat/stream")) return backend(input, init);
      calls.push(init!.body as FormData);
      return new Response(JSON.stringify({ detail: { code: "folder_not_allowed", message: "That folder is not allowed." } }), { status: 400 });
    }));
    (window as { works?: unknown }).works = { token: "t" };
    const view = renderWithApp(<ChatLandingState />);
    await openMenu();
    fireEvent.click(screen.getByRole("option", { name: /Toko/ }));
    await waitFor(() => expect(pending()).toBe("D:\\Projects\\Toko"));
    await sendChatMessage({ text: "buat laporan", userName: "u", errorText: "x" });
    expect(calls[0]!.get("work_folder")).toBe("D:\\Projects\\Toko");
    const runtime = getConversationRuntime(getActiveRuntimeKey());
    expect(runtime.messages).toHaveLength(0);
    await waitFor(() => expect(within(view.container).getByRole("textbox").textContent).toContain("buat laporan"));
    expect(runtime.pendingWorkFolder).toBe("D:\\Projects\\Toko");
    expect(await within(view.container).findByText("That folder is not allowed.")).toBeTruthy();
  });
});
