// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GoalDivider } from "@/components/activity/goal-divider";
import { LearningRows } from "@/components/activity/learning-rows";
import { parseLearned } from "@/lib/activity/learned";
import { recalledCount, type ToolActivityItem } from "@/lib/activity/model";
import { renderWithApp, stubBackend } from "@/test/render";

const mocks = vi.hoisted(() => ({ undo: vi.fn() }));
vi.mock("@/lib/account-memory", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/account-memory")>()), undoPreference: mocks.undo }));

const pref = { type: "preference_saved" as const, key: "language", label: "Language", value: "Indonesian", previous_value: "English", version: 3 };

beforeEach(() => {
  stubBackend({});
  mocks.undo.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.location.hash = "";
});

describe("LearningRows (14b.9f)", () => {
  it("preferensi tersimpan: 'Saved preference: …' dengan Undo yang memanggil undo dengan versi dan nilai lama, lalu 'restored'", async () => {
    mocks.undo.mockResolvedValue({ key: "language", value: "English", removed: false });
    renderWithApp(<LearningRows preferences={[pref]} />);
    expect(await screen.findByText("Saved preference: Language: Indonesian")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(screen.getByText("Preference restored: Language: Indonesian")).toBeTruthy());
    expect(mocks.undo).toHaveBeenCalledWith("language", 3, "English");
  });

  it("Undo ditolak backend (preferensi sudah berubah): baris tetap dan Undo bisa dicoba lagi", async () => {
    mocks.undo.mockRejectedValue(new Error("conflict"));
    renderWithApp(<LearningRows preferences={[pref]} />);
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(mocks.undo).toHaveBeenCalled());
    await waitFor(() => expect((screen.getByRole("button", { name: "Undo" }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.getByText("Saved preference: Language: Indonesian")).toBeTruthy();
  });

  it("memori tersimpan otomatis: 'Remembered: …' dengan Undo = DELETE /api/memories/{id}", async () => {
    const calls = stubBackend({ "DELETE /api/memories/m1": { removed: true } });
    renderWithApp(<LearningRows learned={[{ proposalId: 1, kind: "memory", summary: "Suka kopi", status: "approved", memoryId: "m1" }]} />);
    expect(await screen.findByText("Remembered: Suka kopi")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(screen.getByText("Forgot: Suka kopi")).toBeTruthy());
    expect(calls.some((call) => call.key === "DELETE /api/memories/m1")).toBe(true);
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith("/api/memories/m1?undo=true"))).toBe(true); // bukan lupakan seluruh riwayat
  });

  it("ingatan yang menggantikan yang lama: 'Updated: …', dan Undo menampilkan 'Restored: <yang lama>'", async () => {
    stubBackend({ "DELETE /api/memories/m2": { removed: true } });
    const learned = parseLearned([{ proposal_id: 4, kind: "memory", summary: "You now use pnpm, not npm.", status: "approved", memory_id: "m2", replaced: "You use npm for every project." }]);
    renderWithApp(<LearningRows learned={learned} />);
    expect(await screen.findByText("Updated: You now use pnpm, not npm.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(screen.getByText("Restored: You use npm for every project.")).toBeTruthy());
  });

  it.each([
    ["usulan memori ke halaman Memory bagian usulan", [{ proposalId: 3, kind: "memory", summary: "Rapat Senin", status: "pending" }], "#/memory?section=suggested"],
    ["usulan skill yang belum diajukan ke antrean Skills & tools (Inbox tidak memuatnya)", [{ proposalId: 2, kind: "skill", summary: "deploy", status: "pending" }], "#/skills-tools?section=waiting"],
    ["usulan skill yang sudah diajukan tetap ke Inbox", [{ proposalId: 2, kind: "skill", summary: "deploy", status: "approved" }], "#/inbox"],
    ["gabungan dengan usulan memori ke Memory", [{ proposalId: 1, kind: "skill", summary: "a", status: "approved" }, { proposalId: 2, kind: "memory", summary: "b", status: "pending" }], "#/memory?section=suggested"],
    ["gabungan memori tersimpan saja ke Memory", [{ proposalId: 1, kind: "memory", summary: "a", status: "approved", memoryId: "m1" }, { proposalId: 2, kind: "memory", summary: "b", status: "approved", memoryId: "m2" }], "#/memory"],
  ] as const)("Review: %s", async (_name, learned, hash) => {
    renderWithApp(<LearningRows learned={learned} />);
    fireEvent.click(await screen.findByRole("button", { name: "Review" }));
    expect(window.location.hash).toBe(hash);
  });

  it("lebih dari satu hasil digabung: 'Learned 2 things · Review'", async () => {
    renderWithApp(
      <LearningRows
        learned={[
          { proposalId: 1, kind: "memory", summary: "a", status: "approved", memoryId: "m1" },
          { proposalId: 2, kind: "skill", summary: "b", status: "pending" },
        ]}
      />,
    );
    expect(await screen.findByText("Learned 2 things")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("yang sudah di-Undo (catatan server) tampil Restored atau Forgot tanpa tombol Undo", async () => {
    const base = { proposal_id: 1, kind: "memory", status: "approved", memory_id: "m", undone: true };
    renderWithApp(<LearningRows learned={parseLearned([{ ...base, summary: "Uses pnpm", replaced: "Uses npm" }])} />);
    expect(await screen.findByText("Restored: Uses npm")).toBeTruthy();
    cleanup();
    renderWithApp(<LearningRows learned={parseLearned([{ ...base, summary: "Likes tea" }])} />);
    expect(await screen.findByText("Forgot: Likes tea")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("kosong tidak merender apa pun", () => {
    const { container } = renderWithApp(<LearningRows preferences={[]} learned={[]} />);
    expect(container.querySelector("[data-learning-rows]")).toBeNull();
  });
});

describe("parseLearned dan recalledCount", () => {
  it("entri rusak dibuang; kosong menjadi undefined", () => {
    expect(parseLearned([{ proposal_id: 1, kind: "memory", summary: "x", status: "approved", memory_id: "m" }, { proposal_id: "x" }, { proposal_id: 2, kind: "memory", status: "rejected" }])).toEqual([
      { proposalId: 1, kind: "memory", summary: "x", status: "approved", memoryId: "m" },
    ]);
    expect(parseLearned([])).toBeUndefined();
    expect(parseLearned("x")).toBeUndefined();
  });

  it("recalledCount: dari JSON hasil, dari preview terpotong, dan 0 untuk tool lain atau gagal", () => {
    const base: ToolActivityItem = { id: "a", name: "memory_search", kind: "search", summary: "s", status: "ok", result_preview: JSON.stringify({ memories: [{ content: "a" }, { content: "b" }] }) };
    expect(recalledCount(base)).toBe(2);
    expect(recalledCount({ ...base, result_preview: '{"memories": [{"id": "1", "content": "a"}, {"id": "2", "content": "b' })).toBe(2);
    expect(recalledCount({ ...base, name: "web_search" })).toBe(0);
    expect(recalledCount({ ...base, status: "error" })).toBe(0);
    expect(recalledCount({ ...base, result_preview: JSON.stringify({ memories: [] }) })).toBe(0);
  });
});

describe("GoalDivider", () => {
  it("tampil dengan alasan lanjut, tanpa alasan, dan tersembunyi saat selesai atau langkah 0", async () => {
    renderWithApp(<GoalDivider goal={{ phase: "continue", step: 3, maxSteps: 30, reason: "tes belum lulus" }} />);
    expect(await screen.findByText("Goal · step 3/30 · continue: tes belum lulus")).toBeTruthy();
    cleanup();
    renderWithApp(<GoalDivider goal={{ phase: "working", step: 1, maxSteps: 5, reason: "" }} />);
    expect(await screen.findByText("Goal · step 1/5")).toBeTruthy();
    cleanup();
    const { container } = renderWithApp(<GoalDivider goal={{ phase: "done", step: 4, maxSteps: 5, reason: "" }} />);
    expect(container.querySelector("[data-goal-divider]")).toBeNull();
    const zero = renderWithApp(<GoalDivider goal={{ phase: "working", step: 0, maxSteps: 5, reason: "" }} />);
    expect(zero.container.querySelector("[data-goal-divider]")).toBeNull();
  });
});
