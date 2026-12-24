// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CreateTeamModal } from "@/components/bots/create-team-modal";
import { resetWorkspaceStore } from "@/lib/workspace";
import { renderWithApp, stubBackend } from "@/test/render";

const bot = {
  name: "Narrator", role_tag: "writer", description: "Writes narration.", soul: "Keep it short.",
  color_from: "#636366", color_to: "#aeaeb2", avatar_ref: null, engine: "works", style: "balanced", work_mode: "manual",
  tools: ["web_search"], skills: [], mcp: [], folders: [], offers: [],
  schedule: { name: "Weekly upload reminder", instruction: "Remind the owner.", kind: "weekly", spec: { days: [0], time: "09:00" } },
};
const team = {
  id: "video", name: "Video Creation", description: "Video.", color_from: "#636366", color_to: "#aeaeb2",
  bots: [bot], warnings: [{ bot: 0, code: "not_installed", message: 'Tool "x" is not installed, so it was left out.' }],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  resetWorkspaceStore();
});

describe("template gallery (35.8b)", () => {
  it("shows the contents before saving and sends only the template id", async () => {
    const onOpenChange = vi.fn();
    const calls = stubBackend({
      "GET /api/bot-teams": { teams: [] },
      "GET /api/bot-templates": { teams: [team], bots: [] },
      "POST /api/bot-templates/video/use": { team: { id: "video-creation", bots: [] }, boss: null, warnings: [] },
    });
    renderWithApp(<CreateTeamModal open onOpenChange={onOpenChange} />, "/chat");
    fireEvent.click(await screen.findByRole("button", { name: /Use a template/ }));
    expect(screen.getByRole("dialog", { name: "Choose a template" })).toBeTruthy();
    // Back di kepala: rincian templat ke daftar, daftar ke langkah pertama.
    const use = await screen.findByRole("button", { name: "Use template: Video Creation" });
    expect(use.closest("[data-template]")?.className).toContain("bg-grouped-card");
    expect(use.closest("[data-template]")?.className).toContain("hover:bg-foreground/5");
    fireEvent.click(use);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("dialog", { name: "New team" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Use a template/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Use template: Video Creation" }));

    expect(screen.getByText("Keep it short.")).toBeTruthy();
    expect(screen.getByText("Weekly upload reminder (off)")).toBeTruthy();
    expect(screen.getByText("Weekly on Mon at 09:00: Remind the owner.")).toBeTruthy();
    expect(screen.getByText(/is not installed/)).toBeTruthy();
    expect(calls.some((call) => call.key.startsWith("POST"))).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Create team" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(calls.filter((call) => call.key === "POST /api/bot-templates/video/use")).toHaveLength(1);
  });
});
