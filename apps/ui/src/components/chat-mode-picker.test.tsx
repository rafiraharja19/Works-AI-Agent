// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { ChatModePicker } from "@/components/chat-mode-picker";
import { parseModeCommand } from "@/lib/work-mode";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const MODE = (mode: string, last = mode) => ({ mode, last_mode: last, modes: ["manual", "plan", "auto"] });

describe("parseModeCommand", () => {
  it("accepts only the three commands, case-insensitively", () => {
    expect(parseModeCommand("/plan")).toEqual({ mode: "plan" });
    expect(parseModeCommand("  /AUTO ")).toEqual({ mode: "auto" });
    expect(parseModeCommand("/manual")).toEqual({ mode: "manual" });
    for (const text of ["/planx", "/plan now", "plan", "/modelx", ""]) expect(parseModeCommand(text)).toBeNull();
  });
});

describe("Chat mode picker (14b.10a-R)", () => {
  it("shows the conversation mode on the trigger, icons per mode, 236px width, and checkmark on the active option", async () => {
    stubBackend({ "GET /api/conversations/c1/mode": MODE("plan") });
    renderWithApp(<ChatModePicker conversationId="c1" streaming={false} />);
    const trigger = await screen.findByRole("button", { name: "Work mode: Plan" });
    fireEvent.keyDown(trigger, { key: "Enter" });
    const menu = await screen.findByRole("menu");
    expect(menu.className).toContain("w-[236px]");
    expect(menu.className).toContain("bg-pop");
    expect(await screen.findByText(/only researches and writes a plan/)).toBeTruthy();

    const manual = screen.getByRole("menuitemradio", { name: /^Manual/ });
    const plan = screen.getByRole("menuitemradio", { name: /^Plan/ });
    const auto = screen.getByRole("menuitemradio", { name: /^Auto/ });
    expect(plan.getAttribute("aria-checked")).toBe("true");
    expect(manual.getAttribute("aria-checked")).toBe("false");
    expect(auto.getAttribute("aria-checked")).toBe("false");

    // Ikon di kiri tiap mode + ikon centang hanya di mode terpilih.
    expect(manual.querySelector('[data-mode-icon="manual"]')).not.toBeNull();
    expect(plan.querySelector('[data-mode-icon="plan"]')).not.toBeNull();
    expect(auto.querySelector('[data-mode-icon="auto"]')).not.toBeNull();
    expect(manual.querySelector("[data-mode-check]")).toBeNull();
    expect(plan.querySelector("[data-mode-check]")).not.toBeNull();
    expect(auto.querySelector("[data-mode-check]")).toBeNull();
  });

  it("changes the mode of a saved conversation and updates the shared work-mode query", async () => {
    const calls = stubBackend({ "GET /api/conversations/c1/mode": MODE("manual"), "PUT /api/conversations/c1/mode": { mode: "plan" } });
    const { client } = renderWithApp(<ChatModePicker conversationId="c1" streaming={false} />);
    fireEvent.keyDown(await screen.findByRole("button", { name: /^Work mode:/ }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /^Plan/ }));
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/conversations/c1/mode" && (call.body as { mode: string }).mode === "plan")).toBe(true));
    await waitFor(() => expect(client.getQueryData(["work-mode", "c1"])).toBe("plan"));
  });

  it("uses the last mode for a new conversation and sets it for the next one", async () => {
    const calls = stubBackend({ "GET /api/work-mode/settings": { last_mode: "auto", modes: ["manual", "plan", "auto"] }, "PUT /api/work-mode/settings": { last_mode: "plan" } });
    renderWithApp(<ChatModePicker conversationId={null} streaming={false} />);
    const trigger = await screen.findByRole("button", { name: "Work mode: Auto" });
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect((await screen.findByRole("menuitemradio", { name: /^Auto/ })).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: /^Plan/ }));
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/work-mode/settings")).toBe(true));
  });

  const openAuto = async () => {
    fireEvent.keyDown(await screen.findByRole("button", { name: /^Work mode:/ }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /^Auto/ }));
  };
  const BASE = { "GET /api/conversations/c1/mode": MODE("manual"), "PUT /api/conversations/c1/mode": { mode: "auto" } };

  it("warns when the server has no ack, and writes the ack to the server only after the owner confirms", async () => {
    const calls = stubBackend({ ...BASE, "GET /api/ui-settings": { auto_mode_warning_ack: false }, "PUT /api/ui-settings": { auto_mode_warning_ack: true } });
    renderWithApp(<ChatModePicker conversationId="c1" streaming={false} />);
    await openAuto();
    expect(await screen.findByText("Turn on Auto mode?")).toBeTruthy();
    expect(calls.some((call) => call.key.startsWith("PUT"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Turn on Auto" }));
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/conversations/c1/mode")).toBe(true));
    expect(calls.find((call) => call.key === "PUT /api/ui-settings")?.body).toEqual({ auto_mode_warning_ack: true });
    expect(window.localStorage.getItem("works.auto-mode-warned")).toBeNull();
  });

  it("does not warn again when the server already has the ack, and drops the stale local key", async () => {
    window.localStorage.setItem("works.auto-mode-warned", "1");
    const calls = stubBackend({ ...BASE, "GET /api/ui-settings": { auto_mode_warning_ack: true } });
    renderWithApp(<ChatModePicker conversationId="c1" streaming={false} />);
    await openAuto();
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/conversations/c1/mode")).toBe(true));
    expect(screen.queryByText("Turn on Auto mode?")).toBeNull();
    expect(calls.some((call) => call.key === "PUT /api/ui-settings")).toBe(false);
    expect(window.localStorage.getItem("works.auto-mode-warned")).toBeNull();
  });

  it("moves a local \"1\" to the server once, then skips the warning", async () => {
    window.localStorage.setItem("works.auto-mode-warned", "1");
    const calls = stubBackend({ ...BASE, "GET /api/ui-settings": { auto_mode_warning_ack: false }, "PUT /api/ui-settings": { auto_mode_warning_ack: true } });
    renderWithApp(<ChatModePicker conversationId="c1" streaming={false} />);
    await openAuto();
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/conversations/c1/mode")).toBe(true));
    expect(calls.find((call) => call.key === "PUT /api/ui-settings")?.body).toEqual({ auto_mode_warning_ack: true });
    expect(screen.queryByText("Turn on Auto mode?")).toBeNull();
    expect(window.localStorage.getItem("works.auto-mode-warned")).toBeNull();
  });

  it("still warns, without crashing, when the settings endpoint is unreachable", async () => {
    window.localStorage.setItem("works.auto-mode-warned", "1");
    stubBackend({ ...BASE, "GET /api/ui-settings": new Response("{}", { status: 503 }) });
    renderWithApp(<ChatModePicker conversationId="c1" streaming={false} />);
    await openAuto();
    expect(await screen.findByText("Turn on Auto mode?")).toBeTruthy();
    expect(window.localStorage.getItem("works.auto-mode-warned")).toBe("1");
  });

  it("renders nothing when the backend cannot say (older backend)", async () => {
    stubBackend({});
    const { container } = renderWithApp(<ChatModePicker conversationId="c1" streaming={false} />);
    await waitFor(() => expect(container.querySelector("[data-mode-picker]")).toBeNull());
  });
});

describe("Composer mode commands", () => {
  it("lists /plan, /manual and /auto and runs the command instead of sending it", async () => {
    const onMode = vi.fn(async () => undefined);
    const onSend = vi.fn(async () => true);
    renderWithApp(<ChatComposer attachments={[]} prefill="/plan" onSend={onSend} onMode={onMode} />);
    const editor = await screen.findByRole("textbox");
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(onMode).toHaveBeenCalledWith("plan"));
    expect(onSend).not.toHaveBeenCalled();
  });

  it("sends the text as is when mode commands are not enabled", async () => {
    const onSend = vi.fn(async () => true);
    renderWithApp(<ChatComposer attachments={[]} prefill="/plan" onSend={onSend} />);
    fireEvent.keyDown(await screen.findByRole("textbox"), { key: "Enter" });
    await waitFor(() => expect(onSend).toHaveBeenCalledWith("/plan"));
  });
});

describe("Composer menempatkan pemilih mode di baris kontrol", () => {
  it("tampil di baris kontrol, tidak di atas composer, dan disembunyikan saat incognito", async () => {
    stubBackend({ "GET /api/conversations/c1/mode": MODE("manual") });
    const { container } = renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={async () => true} modeConversationId="c1" />);
    const trigger = await screen.findByRole("button", { name: "Work mode: Manual" });
    expect(trigger.closest("[data-composer-controls]")).not.toBeNull();
    expect(container.querySelector("[aria-label='Work mode']")).toBeNull();
    cleanup();
    const hidden = renderWithApp(<ChatComposer attachments={[]} prefill={null} onSend={async () => true} />);
    await screen.findByRole("textbox");
    expect(hidden.container.querySelector("[data-mode-picker]")).toBeNull();
  });
});
