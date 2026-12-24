// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SubagentsSection } from "@/components/settings/subagents-section";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const profile = { id: "peneliti", name: "Researcher", description: "Researches.", instruction: "Research.", model: null, tools: [], skills: [], max_seconds: 120, max_steps: 6, max_result_chars: 2000, icon: "microscope", tint: "blue", builtin: true, enabled: true, warnings: [], availability_warnings: [] };
const BACKEND = {
  "GET /api/subagents/settings": { enabled: true, max_parallel: 3, max_per_task: 6, max_items_per_call: 5, default_profile: "peneliti", max_tokens_per_subagent: 0, max_tokens_per_task: 0, skill_char_budget: 0 },
  "GET /api/subagents/tools": { tools: [] },
  "GET /api/skills": { skills: [] },
  "GET /api/models": [],
  "GET /api/subagents/tool-warnings": { warnings: [] },
  "GET /api/subagents/profiles": { profiles: [profile] },
  "PATCH /api/subagents/profiles/peneliti": profile,
};

async function openPicker() {
  const calls = stubBackend(BACKEND);
  renderWithApp(<SubagentsSection />);
  fireEvent.click(await screen.findByRole("button", { name: /^Researcher/ })); // klik baris membuka form (22.U-sa-1)
  // Ikon di balik Advanced (22.U-sa-2). Tunggu form profil: grup "How they run" di daftar punya tombol bernama sama.
  const form = (await screen.findByRole("textbox", { name: "Name" })).closest("form") as HTMLElement;
  fireEvent.click(within(form).getByRole("button", { name: "Advanced" }));
  fireEvent.click(await screen.findByRole("button", { name: "Change icon" }));
  await screen.findByRole("radiogroup", { name: "Icon" });
  return calls;
}

describe("Subagent icon picker", () => {
  it("shows the profile's current icon and tint as selected, with accessible names", async () => {
    await openPicker();
    expect(screen.getByRole("radio", { name: "microscope" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "Blue" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getAllByRole("radio", { name: "Orange" })).toHaveLength(1);
    expect(screen.getByRole("dialog", { name: "Choose icon" })).toBeTruthy();
  });

  it("saves the picked icon and tint with the profile after Done", async () => {
    const calls = await openPicker();
    fireEvent.click(screen.getByRole("radio", { name: "rocket" }));
    fireEvent.click(screen.getByRole("radio", { name: "Violet" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Choose icon" })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls.find((c) => c.key === "PATCH /api/subagents/profiles/peneliti")).toBeTruthy());
    const body = calls.find((c) => c.key === "PATCH /api/subagents/profiles/peneliti")?.body as { icon: string; tint: string };
    expect(body.icon).toBe("rocket");
    expect(body.tint).toBe("violet");
  });

  it("discards the choice on Cancel", async () => {
    const calls = await openPicker();
    fireEvent.click(screen.getByRole("radio", { name: "rocket" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel", hidden: false }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Choose icon" })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(calls.find((c) => c.key === "PATCH /api/subagents/profiles/peneliti")).toBeTruthy());
    expect((calls.find((c) => c.key === "PATCH /api/subagents/profiles/peneliti")?.body as { icon: string }).icon).toBe("microscope");
  });

  it("moves focus with arrow keys (roving tabindex) and closes on Escape", async () => {
    await openPicker();
    const start = screen.getByRole("radio", { name: "microscope" });
    expect(start.getAttribute("tabindex")).toBe("0");
    start.focus();
    fireEvent.keyDown(start, { key: "ArrowRight" });
    const next = screen.getByRole("radio", { name: "book" });
    expect(document.activeElement).toBe(next);
    fireEvent.keyDown(next, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: "cpu" }));
    fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Choose icon" })).toBeNull());
  });
});
