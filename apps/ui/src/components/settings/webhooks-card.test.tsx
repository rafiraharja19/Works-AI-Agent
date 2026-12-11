// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebhooksCard } from "@/components/settings/webhooks-card";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const HOOK = { id: "abcdEFGH12", name: "Deploy done", instruction: "Summarise the deploy.", enabled: true, created_at: "2026-10-25T00:00:00+00:00", last_triggered_at: null, last_status: null, trigger_count: 0, path: "/api/hooks/abcdEFGH12" };
const LIST = { hooks: [HOOK], rate_limit_per_minute: 30 };

describe("Incoming webhooks card", () => {
  it("lists the webhooks with their address and never a token", async () => {
    stubBackend({ "GET /api/hooks": LIST });
    renderWithApp(<WebhooksCard />);
    expect(await screen.findByText("Deploy done")).toBeTruthy();
    expect(screen.getByText(/POST .*\/api\/hooks\/abcdEFGH12/)).toBeTruthy();
    expect(screen.queryByText(/Authorization: Bearer/)).toBeNull();
  });

  it("shows the token once after creating and explains how to call it", async () => {
    const calls = stubBackend({ "GET /api/hooks": { hooks: [], rate_limit_per_minute: 30 }, "POST /api/hooks": { ...HOOK, token: "tok-SECRET-123" } });
    renderWithApp(<WebhooksCard />);
    await screen.findByText("No app triggers yet.");
    fireEvent.click(screen.getByRole("button", { name: "Add app trigger" }));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Deploy done" } });
    fireEvent.change(screen.getByLabelText(/What should Works do/), { target: { value: "Summarise the deploy." } });
    fireEvent.click(screen.getByRole("button", { name: "Create app trigger" }));
    expect(await screen.findByText("tok-SECRET-123")).toBeTruthy();
    expect(screen.getByText(/Token for Deploy done. It is shown only once./)).toBeTruthy();
    expect(screen.getByText(/30 requests per minute/)).toBeTruthy();
    expect(calls.find((call) => call.key === "POST /api/hooks")?.body).toEqual({ name: "Deploy done", instruction: "Summarise the deploy." });
    fireEvent.click(screen.getByRole("button", { name: "I saved it" }));
    await waitFor(() => expect(screen.queryByText("tok-SECRET-123")).toBeNull());
  });

  it("keeps Create disabled until both fields are filled", async () => {
    stubBackend({ "GET /api/hooks": LIST });
    renderWithApp(<WebhooksCard />);
    fireEvent.click(await screen.findByRole("button", { name: "Add app trigger" }));
    const create = (await screen.findByRole("button", { name: "Create app trigger" })) as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "x" } });
    expect(create.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/What should Works do/), { target: { value: "y" } });
    expect(create.disabled).toBe(false);
  });

  it("turns a webhook off", async () => {
    const calls = stubBackend({ "GET /api/hooks": LIST, "PATCH /api/hooks/abcdEFGH12": { ...HOOK, enabled: false } });
    renderWithApp(<WebhooksCard />);
    fireEvent.click(await screen.findByRole("switch", { name: "App trigger Deploy done" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/hooks/abcdEFGH12")?.body).toEqual({ enabled: false }));
  });

  it("shows the last result as a badge", async () => {
    stubBackend({ "GET /api/hooks": { hooks: [{ ...HOOK, last_status: "needs_approval", trigger_count: 3 }], rate_limit_per_minute: 30 } });
    renderWithApp(<WebhooksCard />);
    expect(await screen.findByText("Needs approval")).toBeTruthy();
    expect(screen.getByText("3 calls")).toBeTruthy();
  });

  it("shows mode and relative last-run time, and omits 'last' when never triggered", async () => {
    const recent = new Date(Date.now() - 2 * 3_600_000).toISOString();
    stubBackend({ "GET /api/hooks": { hooks: [{ ...HOOK, last_triggered_at: recent }, { ...HOOK, id: "zzzz", name: "Never", last_triggered_at: null }], rate_limit_per_minute: 30 } });
    renderWithApp(<WebhooksCard />);
    expect(await screen.findByText("runs in Manual · last 2h ago")).toBeTruthy();
    expect(screen.getByText("runs in Manual")).toBeTruthy();
  });

  describe("search (L3.7b)", () => {
    const many = (n: number) => ({ hooks: Array.from({ length: n }, (_, i) => ({ ...HOOK, id: `id${i}`, name: i === 3 ? "Alpha hook" : `Hook ${i}`, path: `/api/hooks/id${i}` })), rate_limit_per_minute: 30 });

    it("shows no search box at 10 rows", async () => {
      stubBackend({ "GET /api/hooks": many(10) });
      renderWithApp(<WebhooksCard />);
      await screen.findByText("Hook 0");
      expect(screen.queryByPlaceholderText("Search app triggers…")).toBeNull();
    });

    it("shows search at 11 rows, filters with N of M, and says No results", async () => {
      stubBackend({ "GET /api/hooks": many(11) });
      renderWithApp(<WebhooksCard />);
      const box = await screen.findByPlaceholderText("Search app triggers…");
      expect(screen.getByText("11 of 11")).toBeTruthy();
      fireEvent.change(box, { target: { value: "alpha" } });
      expect(screen.getByText("1 of 11")).toBeTruthy();
      expect(screen.queryByText("Hook 0")).toBeNull();
      fireEvent.change(box, { target: { value: "zzz" } });
      expect(screen.getByText("No results")).toBeTruthy();
    });

    it("filters by Last result and combines with search (R3)", async () => {
      const status = ["failed", "completed", null];
      stubBackend({ "GET /api/hooks": { hooks: Array.from({ length: 11 }, (_, i) => ({ ...HOOK, id: `id${i}`, name: `Hook ${i}`, last_status: status[i % 3], path: `/api/hooks/id${i}` })), rate_limit_per_minute: 30 } });
      renderWithApp(<WebhooksCard />);
      fireEvent.pointerDown(await screen.findByRole("button", { name: "Last result" }), { button: 0, ctrlKey: false });
      fireEvent.click(await screen.findByRole("menuitemradio", { name: "Failed" }));
      expect(screen.getByText("4 of 11")).toBeTruthy(); // i = 0,3,6,9
      fireEvent.pointerDown(screen.getByRole("button", { name: "Last result (filter active)" }), { button: 0, ctrlKey: false });
      fireEvent.click(await screen.findByRole("menuitemradio", { name: "Not run yet" }));
      expect(screen.getByText("3 of 11")).toBeTruthy(); // i = 2,5,8
      expect(screen.queryByText("Hook 0")).toBeNull();
    });
  });
});
