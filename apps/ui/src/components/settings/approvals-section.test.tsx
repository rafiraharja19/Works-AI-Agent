// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ApprovalsSection } from "@/components/settings/approvals-section";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const POLICY = {
  settings: { timeout_minutes: 10, smart_approval: false },
  rules: [{ id: 1, created_at: "2026-10-24T00:00:00Z", action: "allow", tool: "run_shell", pattern: "^git status", note: "Safe", enabled: true }],
  blocklist: [{ id: "delete_root", description: "Recursive delete of a drive root" }],
  session_allowances: 2,
};

describe("Approvals & safety pane", () => {
  it("shows rules, the locked blocklist and session approvals", async () => {
    stubBackend({ "GET /api/approval-policy": POLICY });
    renderWithApp(<ApprovalsSection />);
    expect(await screen.findByText("^git status")).toBeTruthy();
    expect(screen.getByText("Recursive delete of a drive root")).toBeTruthy();
    expect(screen.getByText(/2 session approvals/)).toBeTruthy();
  });

  it("adds a rule and sends the fields", async () => {
    const calls = stubBackend({ "GET /api/approval-policy": POLICY, "POST /api/approval-rules": { rule: POLICY.rules[0] } });
    renderWithApp(<ApprovalsSection />);
    fireEvent.change(await screen.findByLabelText(/^Pattern/), { target: { value: "^npm test" } });
    fireEvent.click(screen.getByRole("button", { name: "Add rule" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/approval-rules")?.body).toMatchObject({ action: "allow", tool: "run_shell", pattern: "^npm test" }));
  });

  it("turns smart approval on", async () => {
    const calls = stubBackend({ "GET /api/approval-policy": POLICY, "PUT /api/approval-policy/settings": {} });
    renderWithApp(<ApprovalsSection />);
    fireEvent.click(await screen.findByRole("switch", { name: "Smart approval" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/approval-policy/settings")?.body).toEqual({ smart_approval: true }));
  });

  it("toggles a rule and clears session approvals", async () => {
    const calls = stubBackend({ "GET /api/approval-policy": POLICY, "PATCH /api/approval-rules/1": {}, "DELETE /api/approval-session": { cleared: 2 } });
    renderWithApp(<ApprovalsSection />);
    fireEvent.click(await screen.findByRole("switch", { name: "Enabled" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/approval-rules/1")?.body).toEqual({ enabled: false }));
    fireEvent.click(screen.getByRole("button", { name: "Clear session approvals" }));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/approval-session")).toBe(true));
  });
});

describe("Learning moved out of Approvals (8.2d)", () => {
  it("no longer shows the Learning card", async () => {
    stubBackend({ "GET /api/approval-policy": POLICY });
    renderWithApp(<ApprovalsSection />);
    await screen.findByText("Always blocked");
    expect(screen.queryByText("Learning")).toBeNull();
    expect(screen.queryByRole("switch", { name: "Learn from my work in the background" })).toBeNull();
  });
  it("searches and filters rules only when there are more than 10", async () => {
    const rule = (id: number, over: Record<string, unknown> = {}) => ({ ...POLICY.rules[0], id, pattern: `^cmd${id}`, note: "", ...over });
    const ten = Array.from({ length: 10 }, (_, i) => rule(i + 1));
    stubBackend({ "GET /api/approval-policy": { ...POLICY, rules: ten } });
    renderWithApp(<ApprovalsSection />);
    await screen.findByText("^cmd1");
    expect(screen.queryByRole("searchbox", { name: "Search rules" })).toBeNull();
    cleanup();
    const many = [...ten, rule(11, { pattern: "rm -rf build", action: "deny" })];
    stubBackend({ "GET /api/approval-policy": { ...POLICY, rules: many } });
    renderWithApp(<ApprovalsSection />);
    const box = await screen.findByRole("searchbox", { name: "Search rules" });
    expect(screen.getByRole("status").textContent).toBe("11 of 11");
    fireEvent.change(box, { target: { value: "build" } });
    expect(screen.getByText("rm -rf build")).toBeTruthy();
    expect(screen.queryByText("^cmd1")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("1 of 11");
    fireEvent.change(box, { target: { value: "zzz" } });
    expect(screen.getByText("No results")).toBeTruthy();
  });
});
