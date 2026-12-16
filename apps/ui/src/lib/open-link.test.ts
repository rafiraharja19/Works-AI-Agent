// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const openWorkspaceTab = vi.hoisted(() => vi.fn());
const layout = vi.hoisted(() => ({ groups: {} as Record<string, unknown> }));
const notifyError = vi.hoisted(() => vi.fn());
vi.mock("@/lib/workspace", () => ({ openWorkspaceTab, getWorkspaceLayout: () => layout }));
vi.mock("@/lib/notify", () => ({ notify: { error: notifyError } }));

import { LINK_TARGET_STORAGE_KEY, getLinkTarget, openLink, setLinkTarget } from "./open-link";

const check = vi.fn();
const winOpen = vi.fn();
const setDesktop = (on: boolean) => ((window as unknown as { works?: unknown }).works = on ? { desktop: { browser: { check } } } : undefined);

beforeEach(() => {
  localStorage.clear();
  layout.groups = {};
  check.mockResolvedValue({ ok: true });
  vi.stubGlobal("open", winOpen);
  setDesktop(true);
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  setDesktop(false);
});

describe("openLink", () => {
  it("bawaan Works: buka tab browser Works", async () => {
    expect(getLinkTarget()).toBe("works");
    expect(await openLink("https://example.com/a", { source: "t" })).toBe("works");
    expect(openWorkspaceTab).toHaveBeenCalledWith(expect.objectContaining({ kind: "browser", url: "https://example.com/a", dormant: false }), { openParallel: true });
    expect(openWorkspaceTab.mock.calls[0]?.[1]).toEqual({ openParallel: true }); // panel samping, chat tetap terlihat
    expect(winOpen).not.toHaveBeenCalled();
  });
  it("sudah ada tab browser: tambah di kelompok itu", async () => {
    layout.groups = { g1: { id: "g1", tabs: [{ kind: "browser" }] } };
    await openLink("https://example.com", { source: "t" });
    expect(openWorkspaceTab.mock.calls[0]?.[1]).toEqual({ groupId: "g1" });
  });
  it("preferensi System: browser sistem, tanpa tab", async () => {
    setLinkTarget("system");
    expect(localStorage.getItem(LINK_TARGET_STORAGE_KEY)).toBe("system");
    expect(await openLink("https://example.com", { source: "t" })).toBe("system");
    expect(openWorkspaceTab).not.toHaveBeenCalled();
    expect(winOpen).toHaveBeenCalledWith("https://example.com", "_blank", "noopener,noreferrer");
  });
  it("bukan desktop: browser sistem", async () => {
    setDesktop(false);
    expect(await openLink("https://example.com", { source: "t" })).toBe("system");
    expect(openWorkspaceTab).not.toHaveBeenCalled();
  });
  it.each([{ ctrlKey: true }, { metaKey: true }, { button: 1 }])("opt-out %j: browser sistem", async (click) => {
    expect(await openLink("https://example.com", { source: "t", click })).toBe("system");
    expect(openWorkspaceTab).not.toHaveBeenCalled();
  });
  it.each(["javascript:alert(1)", "file:///C:/x", "data:text/html,x", "example.com"])("skema tidak aman %s: tidak membuka apa pun", async (url) => {
    expect(await openLink(url, { source: "t" })).toBeNull();
    expect(openWorkspaceTab).not.toHaveBeenCalled();
    expect(winOpen).not.toHaveBeenCalled();
    expect(notifyError).toHaveBeenCalledTimes(1);
  });
  it.each(["blocked", "limit", "invalid"] as const)("ditolak main (%s): pesan, tanpa tab, tanpa jatuh ke sistem", async (reason) => {
    check.mockResolvedValue({ ok: false, reason });
    expect(await openLink("https://example.com", { source: "t" })).toBeNull();
    expect(openWorkspaceTab).not.toHaveBeenCalled();
    expect(winOpen).not.toHaveBeenCalled();
    expect(notifyError).toHaveBeenCalledTimes(1);
  });
  it("galat IPC: pesan, tanpa tab", async () => {
    check.mockRejectedValue(new Error("x"));
    expect(await openLink("https://example.com", { source: "t" })).toBeNull();
    expect(openWorkspaceTab).not.toHaveBeenCalled();
  });
});
