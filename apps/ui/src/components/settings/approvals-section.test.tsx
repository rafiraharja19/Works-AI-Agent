// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ApprovalsSection } from "@/components/settings/approvals-section";
import { renderWithApp, stubBackend } from "@/test/render";
import { pickOption } from "@/test/pick-option";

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

  it("builds the regex from plain words: Deny contains, and sends the fields", async () => {
    const calls = stubBackend({ "GET /api/approval-policy": POLICY, "POST /api/approval-rules": { rule: POLICY.rules[0] } });
    renderWithApp(<ApprovalsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Add rule" }));
    await screen.findByLabelText(/^Command/);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    pickOption("Rule action", "Deny");
    pickOption("Match", "Command contains");
    fireEvent.change(screen.getByLabelText(/^Command/), { target: { value: "rm -rf /" } });
    fireEvent.click(screen.getByRole("button", { name: "Save rule" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/approval-rules")?.body).toMatchObject({ action: "deny", tool: "run_shell", pattern: "rm -rf /" }));
  });

  it("Allow shell starts-with refuses chained commands; contains is not offered for Allow", async () => {
    const calls = stubBackend({ "GET /api/approval-policy": POLICY, "POST /api/approval-rules": { rule: POLICY.rules[0] } });
    renderWithApp(<ApprovalsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Add rule" }));
    fireEvent.change(await screen.findByLabelText(/^Command/), { target: { value: "npm test" } });
    fireEvent.click(screen.getByRole("combobox", { name: "Match" }));
    expect(screen.queryByRole("option", { name: "Command contains" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Save rule" }));
    await waitFor(() => {
      const body = calls.find((call) => call.key === "POST /api/approval-rules")?.body as { pattern: string };
      expect(body.pattern.startsWith("^npm test")).toBe(true);
      expect(new RegExp(body.pattern, "i").test("npm test; rm -rf x")).toBe(false);
      expect(new RegExp(body.pattern, "i").test("npm test -- a")).toBe(true);
    });
  });

  it("raw regular expressions only in Developer mode", async () => {
    stubBackend({ "GET /api/approval-policy": POLICY });
    window.localStorage.setItem("works.developerMode", "0");
    const { unmount } = renderWithApp(<ApprovalsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Add rule" }));
    await screen.findByLabelText(/^Command/);
    fireEvent.click(screen.getByRole("combobox", { name: "Match" }));
    expect(screen.queryByRole("option", { name: "Regular expression" })).toBeNull();
    unmount();
    cleanup();
    window.localStorage.setItem("works.developerMode", "1");
    stubBackend({ "GET /api/approval-policy": POLICY });
    renderWithApp(<ApprovalsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Add rule" }));
    await screen.findByLabelText(/^Command/);
    fireEvent.click(screen.getByRole("combobox", { name: "Match" }));
    expect(screen.getByRole("option", { name: "Regular expression" })).toBeTruthy();
    window.localStorage.setItem("works.developerMode", "0");
  });

  it("describes builder rules in words and keeps hand-written regex as is", async () => {
    const built = { ...POLICY.rules[0], id: 2, action: "deny", pattern: "^git push", note: "" };
    stubBackend({ "GET /api/approval-policy": { ...POLICY, rules: [POLICY.rules[0], built] } });
    renderWithApp(<ApprovalsSection />);
    expect(await screen.findByText("^git status")).toBeTruthy();
    expect(screen.getByText("git push")).toBeTruthy();
    expect(screen.getAllByText(/Command starts with/).length).toBeGreaterThan(0); // baris aturan + pilihan Match
  });

  it("keeps the rule form closed until Add rule is pressed", async () => {
    stubBackend({ "GET /api/approval-policy": POLICY });
    renderWithApp(<ApprovalsSection />);
    await screen.findByText("^git status");
    expect(screen.queryByLabelText(/^Command/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add rule" }));
    expect(screen.getByLabelText(/^Command/)).toBeTruthy();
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
