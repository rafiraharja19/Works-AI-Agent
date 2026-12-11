// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToolHooksCard } from "@/components/settings/tool-hooks-card";
import { splitCommand } from "@/lib/tool-hooks-api";
import { renderWithApp, stubBackend } from "@/test/render";

vi.mock("@/lib/confirm", () => ({ confirmAction: vi.fn(async () => true) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const HOOK = { id: "h1", name: "Block deletes", event: "pre_tool", tools: ["run_shell"], argv: ["python", "C:\\Scripts\\check.py"], timeout: 5, enabled: false, approved_at: null, script_hashes: {} };

describe("splitCommand", () => {
  it("splits on spaces and keeps quoted parts whole", () => {
    expect(splitCommand('python "C:\\My Scripts\\check.py" --fast')).toEqual(["python", "C:\\My Scripts\\check.py", "--fast"]);
    expect(splitCommand("node 'a b.js'")).toEqual(["node", "a b.js"]);
    expect(splitCommand("   ")).toEqual([]);
  });
});

describe("Scripts around tools card", () => {
  it("is off by default and explains that hooks can only tighten", async () => {
    stubBackend({ "GET /api/tool-hooks": { enabled: false, hooks: [], max_hooks: 20 } });
    renderWithApp(<ToolHooksCard />);
    expect((await screen.findByRole("switch", { name: "Run tool hooks" })).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/never allow what your approval rules/)).toBeTruthy();
    expect(screen.getByText("No hooks yet.")).toBeTruthy();
  });

  it("turns the global switch on", async () => {
    const calls = stubBackend({ "GET /api/tool-hooks": { enabled: false, hooks: [], max_hooks: 20 }, "PUT /api/tool-hooks/settings": { enabled: true } });
    renderWithApp(<ToolHooksCard />);
    fireEvent.click(await screen.findByRole("switch", { name: "Run tool hooks" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/tool-hooks/settings")?.body).toEqual({ enabled: true }));
  });

  it("adds a hook with the command split into parts and keeps Add disabled until it is filled", async () => {
    const calls = stubBackend({ "GET /api/tool-hooks": { enabled: true, hooks: [], max_hooks: 20 }, "POST /api/tool-hooks": HOOK });
    renderWithApp(<ToolHooksCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Add hook" }));
    const add = (await screen.findByRole("button", { name: "Save hook" })) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Block deletes" } });
    fireEvent.change(screen.getByLabelText(/^For tools/), { target: { value: "run_shell, mcp*" } });
    fireEvent.change(screen.getByLabelText(/^Command/), { target: { value: 'python "C:\\Scripts\\check.py"' } });
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/tool-hooks")?.body).toEqual({ name: "Block deletes", event: "pre_tool", argv: ["python", "C:\\Scripts\\check.py"], tools: ["run_shell", "mcp*"] }));
  });

  it("shows an unapproved hook with its exact command and approves it after confirmation", async () => {
    const calls = stubBackend({ "GET /api/tool-hooks": { enabled: true, hooks: [HOOK], max_hooks: 20 }, "POST /api/tool-hooks/h1/approve": { ...HOOK, enabled: true } });
    renderWithApp(<ToolHooksCard />);
    expect(await screen.findByText(/Not approved/)).toBeTruthy();
    expect(screen.getByText("python C:\\Scripts\\check.py")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Test" })).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "Hook Block deletes" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/tool-hooks/h1/approve")).toBe(true));
  });

  it("tests an approved hook and reports what it would do", async () => {
    stubBackend({
      "GET /api/tool-hooks": { enabled: true, hooks: [{ ...HOOK, enabled: true }], max_hooks: 20 },
      "POST /api/tool-hooks/h1/test": { decision: "block", reason: "no deletes", exit: 0, ok: true, note: "", output: "" },
    });
    renderWithApp(<ToolHooksCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Test" }));
    expect(await screen.findByText(/Would block the tool: no deletes/)).toBeTruthy();
  });

  describe("search (L3.7b)", () => {
    const many = (n: number) => ({ enabled: true, max_hooks: 20, hooks: Array.from({ length: n }, (_, i) => ({ ...HOOK, id: `h${i}`, name: i === 3 ? "Alpha guard" : `Hook ${i}` })) });

    it("shows no search box at 10 rows", async () => {
      stubBackend({ "GET /api/tool-hooks": many(10) });
      renderWithApp(<ToolHooksCard />);
      await screen.findByText("Hook 0");
      expect(screen.queryByPlaceholderText("Search hooks…")).toBeNull();
    });

    it("shows search at 11 rows, filters with N of M, and says No results", async () => {
      stubBackend({ "GET /api/tool-hooks": many(11) });
      renderWithApp(<ToolHooksCard />);
      const box = await screen.findByPlaceholderText("Search hooks…");
      expect(screen.getByText("11 of 11")).toBeTruthy();
      fireEvent.change(box, { target: { value: "alpha" } });
      expect(screen.getByText("1 of 11")).toBeTruthy();
      fireEvent.change(box, { target: { value: "zzz" } });
      expect(screen.getByText("No results")).toBeTruthy();
    });

    it("filters by Event (R3)", async () => {
      const list = { enabled: true, max_hooks: 20, hooks: Array.from({ length: 11 }, (_, i) => ({ ...HOOK, id: `h${i}`, name: `Hook ${i}`, event: i % 2 ? "post_tool" : "pre_tool" })) };
      stubBackend({ "GET /api/tool-hooks": list });
      renderWithApp(<ToolHooksCard />);
      fireEvent.pointerDown(await screen.findByRole("button", { name: "Event" }), { button: 0, ctrlKey: false });
      fireEvent.click(await screen.findByRole("menuitemradio", { name: "After a tool" }));
      expect(screen.getByText("5 of 11")).toBeTruthy();
      expect(screen.queryByText("Hook 0")).toBeNull();
      expect(screen.getByText("Hook 1")).toBeTruthy();
    });
  });
});
