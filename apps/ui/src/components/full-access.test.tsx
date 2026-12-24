// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ChatModePicker } from "@/components/chat-mode-picker";
import { FullAccessBadge } from "@/components/chat-toolbar-actions";
import { ActivityGroup } from "@/components/activity/activity-group";
import { WorkModeControl } from "@/components/settings/team-controls";
import { refusalText } from "@/lib/activity/label";
import { isFullAccessChat } from "@/lib/full-access";
import { renderWithApp, stubBackend } from "@/test/render";

vi.mock("@/lib/api", async (original) => ({ ...(await original<typeof import("@/lib/api")>()), isRemoteBrowser: () => remote }));
let remote = false;

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
  Object.defineProperty(window, "matchMedia", { configurable: true, value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }) });
});
afterEach(() => {
  remote = false;
  cleanup();
  vi.unstubAllGlobals();
});

const chat = (over: object = {}) => ({ conversation: { id: "c1", work_mode: "manual", bot_id: null, origin_channel: "desktop", ...over } });
const TEAMS = (mode: string) => ({ teams: [{ id: "t1", default_work_mode: mode }] });
const BOTS = { bots: [{ id: "b1", team_id: "t1", policy: { work_mode: "full_access" } }] };
const open = async () => fireEvent.keyDown(await screen.findByRole("button", { name: /^Work mode:/ }), { key: "Enter" });
const fullItem = () => screen.getByRole("menuitemradio", { name: /^Full access/ });
const disabled = (el: HTMLElement) => el.getAttribute("aria-disabled") === "true";

describe("Full access in the mode picker", () => {
  it("offers a fourth option that states the shell limit and applies without a dialog", async () => {
    const calls = stubBackend({ "GET /api/conversations/c1/mode": { mode: "manual" }, "GET /api/conversations/c1": chat(), "PUT /api/conversations/c1/mode": { mode: "full_access" } });
    renderWithApp(<ChatModePicker conversationId="c1" streaming={false} />);
    await open();
    expect(await screen.findByText("Never asks before acting. Shell commands can reach anything your Windows account can.")).toBeTruthy();
    await waitFor(() => expect(disabled(fullItem())).toBe(false));
    fireEvent.click(fullItem());
    await waitFor(() => expect(calls.some((c) => c.key === "PUT /api/conversations/c1/mode" && (c.body as { mode: string }).mode === "full_access")).toBe(true));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is disabled for a new conversation", async () => {
    stubBackend({ "GET /api/work-mode/settings": { last_mode: "manual" } });
    renderWithApp(<ChatModePicker conversationId={null} streaming={false} />);
    await open();
    expect(disabled(fullItem())).toBe(true);
    expect(screen.getByText("Send a first message, then turn it on.")).toBeTruthy();
  });

  it("disables everything in Web Remote with a readable reason", async () => {
    remote = true;
    stubBackend({ "GET /api/conversations/c1": chat() });
    renderWithApp(<ChatModePicker conversationId="c1" streaming={false} />);
    await open();
    for (const item of screen.getAllByRole("menuitemradio")) expect(disabled(item)).toBe(true);
    expect(screen.getByText("Turn on from the desktop app.")).toBeTruthy();
  });

  // F2: backend menolak setiap PUT mode di chat Bot, jadi pemilih tidak menawarkan satu pun.
  it("is locked in a Bot chat at any mode", async () => {
    stubBackend({ "GET /api/conversations/c1/mode": { mode: "auto" }, "GET /api/conversations/c1": chat({ bot_id: "b1" }), "GET /api/bot-teams": TEAMS("auto"), "GET /api/bots": { bots: [] } });
    renderWithApp(<ChatModePicker conversationId="c1" streaming={false} />);
    await open();
    expect(await screen.findByText("Set on the Bot. Change it in Settings > Teams & bots.")).toBeTruthy();
    for (const item of screen.getAllByRole("menuitemradio")) expect(disabled(item)).toBe(true);
  });
});

// F1: Web Remote tidak boleh membaca rute Bot maupun `…/mode`; baris percakapan membawa mode yang berlaku.
describe("Bot chat in Web Remote", () => {
  const botRow = (effective: string, stored: string) => chat({ bot_id: "b1", work_mode: stored, effective_work_mode: effective });

  it("shows the full access badge the Bot gives it", async () => {
    remote = true;
    const calls = stubBackend({ "GET /api/conversations/c1": botRow("full_access", "manual") });
    renderWithApp(<FullAccessBadge conversationId="c1" />);
    expect(await screen.findByText("Full access")).toBeTruthy();
    expect(calls.every((c) => c.key === "GET /api/conversations/c1")).toBe(true);
    expect(isFullAccessChat({ work_mode: "manual", bot_id: "b1", effective_work_mode: "full_access" }, new Set())).toBe(true);
  });

  it("shows the mode that applies, not the stored one", async () => {
    remote = true;
    stubBackend({ "GET /api/conversations/c1": botRow("plan", "full_access") });
    renderWithApp(<ChatModePicker conversationId="c1" streaming={false} />);
    expect(await screen.findByRole("button", { name: "Work mode: Plan" })).toBeTruthy();
    expect(isFullAccessChat({ work_mode: "full_access", bot_id: "b1", effective_work_mode: "plan" }, new Set())).toBe(false);
  });
});

describe("Full access badge", () => {
  it("shows in the header for a full access conversation", async () => {
    stubBackend({ "GET /api/conversations/c1/mode": { mode: "full_access" }, "GET /api/conversations/c1": chat({ work_mode: "full_access" }) });
    renderWithApp(<FullAccessBadge conversationId="c1" />);
    expect((await screen.findByText("Full access")).closest("[data-mode-badge]")?.className).toContain("bg-status-warning-bg");
  });

  it("follows the Bot policy, not the stored mode", () => {
    const bots = new Set(["b1"]);
    expect(isFullAccessChat({ work_mode: "manual", bot_id: "b1" }, bots)).toBe(true);
    expect(isFullAccessChat({ work_mode: "full_access", bot_id: "b2" }, bots)).toBe(false);
    expect(isFullAccessChat({ work_mode: "full_access", origin_channel: "email" }, bots)).toBe(false);
    expect(isFullAccessChat({ work_mode: "full_access", origin_channel: "telegram" }, bots)).toBe(true);
  });
});

describe("Permission mode in Settings", () => {
  it("disables Full access with the reason when blocked", async () => {
    renderWithApp(<WorkModeControl value="auto" onChange={() => undefined} fullAccessBlocked="team is Auto" />);
    fireEvent.click(await screen.findByRole("combobox", { name: "Permission mode" }));
    const locked = screen.getByRole("option", { name: /^Full access.*Locked: team is Auto/ });
    expect(locked.getAttribute("aria-disabled")).toBe("true");
  });
});

describe("refusalText", () => {
  const item = (preview: string, code = "denied_in_full_access") => ({ error_code: code, result_preview: preview }) as never;
  it("explains outside content in plain words", () => {
    expect(refusalText(item("Refused: This turn has read untrusted outside content (web), so commands are refused."))).toBe(
      "Refused: this turn read web or other outside content, so commands and sending data out are blocked. Send a new message to run this step.",
    );
  });
  it("keeps other reasons without the note meant for the model", () => {
    expect(refusalText(item("Refused: It touches a path outside your allowed folders. Tell the owner why this step did not run."))).toBe("Refused: It touches a path outside your allowed folders.");
    expect(refusalText(item("x", "other"))).toBeNull();
  });
});

describe("Full access refusal in chat", () => {
  const item = { id: "1", name: "run_shell", kind: "shell", summary: "git push", target: "git push", status: "error", error_code: "denied_in_full_access", result_preview: "Refused: This turn has read untrusted outside content (web), so commands are refused." } as never;
  it.each([true, false])("is readable without opening anything (streaming=%s)", async (streaming) => {
    renderWithApp(<ActivityGroup items={[item]} streaming={streaming} />);
    expect(await screen.findByText(/blocked\. Send a new message/)).toBeTruthy();
  });

  const views = [["shell", true], ["shell", false], ["mcp", true], ["mcp", false]] as const;
  const toggle = () => document.querySelector("[data-activity-card] button[aria-expanded], [data-compact-row] button[aria-expanded]");
  it.each(views)("shows the plain sentence only, the technical text behind the toggle (%s, streaming=%s)", async (kind, streaming) => {
    renderWithApp(<ActivityGroup items={[{ ...(item as object), kind } as never]} streaming={streaming} />);
    await screen.findByText(/blocked\. Send a new message/);
    expect(screen.queryByText(/This turn has read untrusted/)).toBeNull();
    fireEvent.click(toggle()!);
    expect(screen.getByText(/This turn has read untrusted/)).toBeTruthy();
  });

  it.each([true, false])("does not repeat a reason that the plain sentence already says in full (streaming=%s)", async (streaming) => {
    const other = { ...(item as object), result_preview: "Refused: It touches a path outside your allowed folders. Tell the owner why this step did not run." } as never;
    renderWithApp(<ActivityGroup items={[other]} streaming={streaming} />);
    await screen.findByText(/outside your allowed folders/);
    const button = toggle();
    if (button) fireEvent.click(button);
    expect(screen.getAllByText(/outside your allowed folders/)).toHaveLength(1);
  });
});
