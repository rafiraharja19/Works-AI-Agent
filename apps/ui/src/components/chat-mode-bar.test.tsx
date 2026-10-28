// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "@/components/chat-composer";
import { ChatModeBar } from "@/components/chat-mode-bar";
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

describe("Chat mode bar", () => {
  it("shows the conversation mode with a hint", async () => {
    stubBackend({ "GET /api/conversations/c1/mode": MODE("plan") });
    renderWithApp(<ChatModeBar conversationId="c1" streaming={false} />);
    expect(await screen.findByText(/only researches and writes a plan/)).toBeTruthy();
    expect((screen.getByRole("radio", { name: "Plan" }) as HTMLElement).getAttribute("aria-checked")).toBe("true");
  });

  it("changes the mode of a saved conversation", async () => {
    const calls = stubBackend({ "GET /api/conversations/c1/mode": MODE("manual"), "PUT /api/conversations/c1/mode": { mode: "plan" } });
    renderWithApp(<ChatModeBar conversationId="c1" streaming={false} />);
    fireEvent.click(await screen.findByRole("radio", { name: "Plan" }));
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/conversations/c1/mode" && (call.body as { mode: string }).mode === "plan")).toBe(true));
  });

  it("uses the last mode for a new conversation and sets it for the next one", async () => {
    const calls = stubBackend({ "GET /api/work-mode/settings": { last_mode: "auto", modes: ["manual", "plan", "auto"] }, "PUT /api/work-mode/settings": { last_mode: "plan" } });
    renderWithApp(<ChatModeBar conversationId={null} streaming={false} />);
    await waitFor(() => expect(screen.getByRole("radio", { name: "Auto" }).getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByTestId("work-mode-hint").textContent).toMatch(/safe actions on its own/);
    fireEvent.click(screen.getByRole("radio", { name: "Plan" }));
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/work-mode/settings")).toBe(true));
  });

  it("asks once before turning on Auto, and only changes the mode after the owner confirms", async () => {
    const calls = stubBackend({ "GET /api/conversations/c1/mode": MODE("manual"), "PUT /api/conversations/c1/mode": { mode: "auto" } });
    renderWithApp(<ChatModeBar conversationId="c1" streaming={false} />);
    fireEvent.click(await screen.findByRole("radio", { name: "Auto" }));
    expect(await screen.findByText("Turn on Auto mode?")).toBeTruthy();
    expect(calls.some((call) => call.key.startsWith("PUT"))).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Turn on Auto" }));
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/conversations/c1/mode")).toBe(true));
    expect(window.localStorage.getItem("works.auto-mode-warned")).toBe("1");
  });

  it("does not warn again after the first time", async () => {
    window.localStorage.setItem("works.auto-mode-warned", "1");
    const calls = stubBackend({ "GET /api/conversations/c1/mode": MODE("manual"), "PUT /api/conversations/c1/mode": { mode: "auto" } });
    renderWithApp(<ChatModeBar conversationId="c1" streaming={false} />);
    fireEvent.click(await screen.findByRole("radio", { name: "Auto" }));
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/conversations/c1/mode")).toBe(true));
    expect(screen.queryByText("Turn on Auto mode?")).toBeNull();
  });

  it("renders nothing when the backend cannot say (older backend)", async () => {
    stubBackend({});
    const { container } = renderWithApp(<ChatModeBar conversationId="c1" streaming={false} />);
    await waitFor(() => expect(container.querySelector("[aria-label='Work mode']")).toBeNull());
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
