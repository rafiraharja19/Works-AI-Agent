// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CreateTeamModal } from "@/components/bots/create-team-modal";
import { assignLooks } from "@/components/bots/team-draft-review";
import { resetWorkspaceStore } from "@/lib/workspace";
import { renderWithApp, stubBackend } from "@/test/render";

const bot = (name: string, role: string) => ({
  name,
  role_tag: role,
  description: "",
  soul: "Do the work.",
  color_from: "#636366",
  color_to: "#aeaeb2",
  avatar_ref: null,
  engine: "works",
  style: "balanced",
  work_mode: "auto",
  tools: ["web_search"],
  skills: [],
  mcp: [],
  folders: [],
});
const draft = {
  team: { name: "Science Videos", description: "Videos.", color_from: "#636366", color_to: "#aeaeb2" },
  bots: [bot("Narrator", "writer"), bot("Cutter", "editor")],
};
const warnings = [{ bot: 1, code: "not_installed", message: 'Tool "premiere_mcp" is not installed, so it was left out.' }];
const jsonError = (status: number, code: string, message: string) =>
  new Response(JSON.stringify({ detail: { code, message } }), { status, headers: { "Content-Type": "application/json" } });

async function describeAndDraft() {
  fireEvent.click(await screen.findByRole("button", { name: /Describe it instead/ }));
  fireEvent.change(screen.getByLabelText("What should this team do?"), { target: { value: "Make science videos." } });
  fireEvent.click(screen.getByRole("button", { name: "Draft team" }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  resetWorkspaceStore();
});

describe("team draft from a description (35.6d)", () => {
  it("picks photos by role tag and never repeats one", () => {
    const looks = assignLooks([bot("Narrator", "writer"), bot("Other", "writer"), bot("Cutter", "editor")]);
    expect(looks.map((item) => item.avatar_ref)).toEqual(["bot-avatar-35-heart", "bot-avatar-00-truffle", "bot-avatar-36-drop"]);
  });

  it("reviews the draft with warnings, edits it, and saves once", async () => {
    const onOpenChange = vi.fn();
    const calls = stubBackend({
      "GET /api/bot-teams": { teams: [] },
      "POST /api/bot-teams/draft": { draft, warnings },
      "POST /api/bot-teams/from-draft": { team: { id: "science-videos", bots: [] }, boss: null },
    });
    renderWithApp(<CreateTeamModal open onOpenChange={onOpenChange} />, "/chat");
    await describeAndDraft();

    expect(await screen.findByText(/premiere_mcp/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit Cutter" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Permission mode" }));
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual(["Plan", "Manual", "Auto"]);
    fireEvent.click(screen.getByRole("option", { name: "Auto" }));
    await waitFor(() => expect(screen.queryByRole("option")).toBeNull());
    fireEvent.change(screen.getByLabelText("Bot name"), { target: { value: "Editor" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove web_search" }));
    const save = screen.getByRole("button", { name: "Save team and 2 bots" });
    fireEvent.click(save);
    fireEvent.click(save);

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    const saves = calls.filter((call) => call.key === "POST /api/bot-teams/from-draft");
    expect(saves).toHaveLength(1);
    const sent = (saves[0]!.body as { draft: typeof draft }).draft;
    expect(sent.bots.map((item) => [item.name, item.tools])).toEqual([["Narrator", ["web_search"]], ["Editor", []]]);
    expect(Object.keys(sent)).toEqual(["team", "bots"]);
  });

  it("keeps the description after a failed draft and after Back", async () => {
    let fail = true;
    stubBackend({
      "GET /api/bot-teams": { teams: [] },
      "POST /api/bot-teams/draft": () => (fail ? jsonError(503, "draft_model_unavailable", "The model is not available right now. Try again.") : { draft, warnings: [] }),
    });
    renderWithApp(<CreateTeamModal open onOpenChange={vi.fn()} />, "/chat");
    await describeAndDraft();
    expect((await screen.findByRole("alert")).textContent).toContain("not available");
    const box = () => screen.getByLabelText("What should this team do?") as HTMLTextAreaElement;
    expect(box().value).toBe("Make science videos.");

    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Draft team" }));
    await screen.findByRole("dialog", { name: "Review draft" });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(box().value).toBe("Make science videos.");
    expect(screen.getByRole("dialog", { name: "Describe the team" })).toBeTruthy();
  });

  it("keeps the manual fields through the description step and Back", async () => {
    stubBackend({ "GET /api/bot-teams": { teams: [] } });
    renderWithApp(<CreateTeamModal open onOpenChange={vi.fn()} />, "/chat");
    fireEvent.change(await screen.findByLabelText("Team name"), { target: { value: "Physics" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Weekly videos." } });
    fireEvent.click(screen.getByRole("button", { name: "Orange" }));
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Describe it instead/ }));
    fireEvent.change(screen.getByLabelText("What should this team do?"), { target: { value: "Videos." } });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect((screen.getByLabelText("Team name") as HTMLInputElement).value).toBe("Physics");
    expect((screen.getByLabelText("Description") as HTMLTextAreaElement).value).toBe("Weekly videos.");
    expect(screen.getByRole("button", { name: "Orange" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /Describe it instead/ }));
    expect((screen.getByLabelText("What should this team do?") as HTMLTextAreaElement).value).toBe("Videos.");
  });

  it("cancels a running draft and returns to the description", async () => {
    stubBackend({ "GET /api/bot-teams": { teams: [] } });
    const real = globalThis.fetch;
    let signal: AbortSignal | undefined;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).endsWith("/api/bot-teams/draft")) return real(input, init);
      signal = init?.signal ?? undefined;
      return new Promise((_resolve, reject) => signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
    });
    renderWithApp(<CreateTeamModal open onOpenChange={vi.fn()} />, "/chat");
    await describeAndDraft();
    fireEvent.click(await screen.findByRole("button", { name: "Stop drafting" }));
    expect(signal?.aborted).toBe(true);
    expect((screen.getByRole("button", { name: "Draft team" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
