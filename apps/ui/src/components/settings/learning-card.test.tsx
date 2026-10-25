// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LearningCard } from "@/components/settings/learning-card";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const OVERVIEW = { enabled: false, quota: { day: "2026-10-25", used: 3, limit: 20 }, pending: 2 };
const PROPOSALS = {
  proposals: [
    { id: 1, kind: "memory", trigger_kind: "correction", status: "pending", payload: { content: "Pengguna lebih suka laporan singkat.", kind: "preference", importance: 4 } },
    { id: 2, kind: "skill", trigger_kind: "multi_step", status: "pending", payload: { name: "laporan-jumat", description: "Menyusun laporan mingguan", instructions: "1. Kumpulkan data." } },
  ],
};

describe("Learning suggestions card", () => {
  it("shows the switch, today's quota and the waiting suggestions", async () => {
    stubBackend({ "GET /api/learning": OVERVIEW, "GET /api/learning/proposals": PROPOSALS });
    renderWithApp(<LearningCard />);
    expect(await screen.findByText("Pengguna lebih suka laporan singkat.")).toBeTruthy();
    expect(screen.getByText("laporan-jumat")).toBeTruthy();
    expect(screen.getByText(/Uses 3 of 20 background calls today/)).toBeTruthy();
    expect((screen.getByRole("checkbox", { name: "Review finished tasks in the background" }) as HTMLInputElement).checked).toBe(false);
  });

  it("turns background learning on", async () => {
    const calls = stubBackend({ "GET /api/learning": OVERVIEW, "GET /api/learning/proposals": { proposals: [] }, "PUT /api/learning/settings": OVERVIEW });
    renderWithApp(<LearningCard />);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Review finished tasks in the background" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/learning/settings")?.body).toEqual({ enabled: true }));
    expect(await screen.findByText("No suggestions waiting for you.")).toBeTruthy();
  });

  it("approves and rejects suggestions", async () => {
    const calls = stubBackend({
      "GET /api/learning": OVERVIEW,
      "GET /api/learning/proposals": PROPOSALS,
      "POST /api/learning/proposals/1/approve": {},
      "POST /api/learning/proposals/2/reject": {},
    });
    renderWithApp(<LearningCard />);
    await screen.findByText("laporan-jumat");
    const [approve] = screen.getAllByRole("button", { name: "Approve" });
    const rejects = screen.getAllByRole("button", { name: "Reject" });
    fireEvent.click(approve!);
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/learning/proposals/1/approve")).toBe(true));
    fireEvent.click(rejects[1]!);
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/learning/proposals/2/reject")).toBe(true));
  });
});
