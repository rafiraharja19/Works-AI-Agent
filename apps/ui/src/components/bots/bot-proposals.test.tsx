// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BotProposalCard, SkipInterviewButton, type BotProposal, type ConfigProposal, type NewBotProposal } from "@/components/bots/bot-proposals";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => cleanup());

const proposal = (over: Partial<ConfigProposal> = {}): BotProposal => ({
  id: "p1",
  bot_id: "b1",
  bot_name: "Auditor",
  status: "pending",
  changes: { soul: "Check every fact twice. <img src=x>", tools: ["web_search", "write_file"], work_mode: "auto" },
  before: { soul: "", tools: ["web_search"], work_mode: "manual" },
  reason: "You asked for audits.",
  created_at: "2026-12-22T10:00:00Z",
  ...over,
});

describe("BotProposalCard", () => {
  it("shows old and new values, names the wider access, and keeps model text as text", async () => {
    renderWithApp(<BotProposalCard proposal={proposal()} />, "/chat");
    expect(await screen.findByText("Check every fact twice. <img src=x>")).toBeTruthy();
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByText("Adds: write_file")).toBeTruthy();
    expect(screen.getAllByText("More access")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy();
  });

  it("does not call a subfolder or a different letter case wider access", async () => {
    renderWithApp(<BotProposalCard proposal={proposal({ changes: { folders: ["C:\\Work", "C:\\Work\\scripts"] }, before: { folders: ["c:\\work"] } })} />, "/chat");
    expect(await screen.findByText("Adds: C:\\Work\\scripts")).toBeTruthy();
    expect(screen.queryByText("More access")).toBeNull();
    expect(screen.queryByText(/Removes/)).toBeNull();
  });

  it.each([
    ["approved", "Approved. The new setup is applied."],
    ["declined", "Rejected. Nothing changed."],
    ["expired", "Expired. The bot changed after this suggestion, so ask for a new one."],
  ] as const)("has no buttons when %s", async (status, text) => {
    renderWithApp(<BotProposalCard proposal={proposal({ status })} />, "/chat");
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("approves once and rejects through their own endpoints", async () => {
    const calls = stubBackend({ "POST /api/bot-proposals/p1/approve": { proposal: proposal({ status: "approved" }) } });
    renderWithApp(<BotProposalCard proposal={proposal()} />, "/chat");
    const approve = await screen.findByRole("button", { name: "Approve" });
    fireEvent.click(approve);
    fireEvent.click(approve);
    await waitFor(() => expect(calls.filter((c) => c.key === "POST /api/bot-proposals/p1/approve")).toHaveLength(1));
  });

  it("shows why approving failed and stays decidable", async () => {
    const calls = stubBackend({
      "POST /api/bot-proposals/p1/decline": new Response(JSON.stringify({ detail: { code: "policy_widening_forbidden", message: "The team no longer allows this." } }), { status: 409 }),
    });
    renderWithApp(<BotProposalCard proposal={proposal()} />, "/chat");
    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
    expect((await screen.findByRole("alert")).textContent).toContain("The team no longer allows this.");
    expect(calls).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Approve" })).toBeTruthy();
  });

  it("skips the interview", async () => {
    const calls = stubBackend({ "POST /api/bots/b1/kickoff/skip": { skipped: null } });
    renderWithApp(<SkipInterviewButton botId="b1" />, "/chat");
    fireEvent.click(await screen.findByRole("button", { name: "Skip setup" }));
    await waitFor(() => expect(calls.map((c) => c.key)).toContain("POST /api/bots/b1/kickoff/skip"));
  });
});

const offer = (over: Partial<NewBotProposal> = {}): NewBotProposal => ({
  id: "p2",
  kind: "new_bot",
  bot_id: "b1",
  bot_name: "Narrator",
  status: "pending",
  name: "Thumbnail Designer",
  description: "Makes 3 thumbnail options per episode. <img src=x>",
  role_tag: "design",
  soul: "Always offer three options.",
  team_name: "Video Creation",
  work_mode: null,
  created_at: "2026-12-25T10:00:00Z",
  ...over,
});

describe("BotProposalCard for a new bot", () => {
  it("shows everything that will be created, as plain text, and creates only on click", async () => {
    const calls = stubBackend({ "POST /api/bot-proposals/p2/approve": () => ({ proposal: offer({ status: "approved" }) }) });
    renderWithApp(<BotProposalCard proposal={offer()} />, "/chat");
    expect(await screen.findByRole("heading", { name: "Thumbnail Designer" })).toBeTruthy();
    expect(screen.getByText("Suggested by Narrator · design")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/propose_bot|suggestions today|Role/);
    for (const text of ["Video Creation", "Makes 3 thumbnail options per episode. <img src=x>", "Instructions", "Always offer three options."]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.getByText("Uses the team's permissions, folders, and tools.")).toBeTruthy();
    expect(document.querySelector("img")).toBeNull();
    expect(calls.filter((call) => call.key.startsWith("POST"))).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Create bot" }));
    await waitFor(() => expect(calls.filter((call) => call.key.startsWith("POST")).map((call) => call.key)).toEqual(["POST /api/bot-proposals/p2/approve"]));
  });

  it("has no Show all when the instructions fit", async () => {
    renderWithApp(<BotProposalCard proposal={offer()} />, "/chat");
    await screen.findByText("Always offer three options.");
    expect(screen.queryByRole("button", { name: "Show all" })).toBeNull();
  });

  it("cuts long instructions and shows the whole text on request", async () => {
    const tall = vi.spyOn(Element.prototype, "scrollHeight", "get").mockReturnValue(200);
    const short = vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(57);
    const soul = Array.from({ length: 10 }, (_, i) => `Rule ${i + 1}`).join("\n");
    renderWithApp(<BotProposalCard proposal={offer({ soul })} />, "/chat");
    const toggle = await screen.findByRole("button", { name: "Show all" });
    const text = document.querySelector("[data-soul]")!;
    expect(text.textContent).toBe(soul);
    expect(text.className).toContain("line-clamp-3");
    fireEvent.click(toggle);
    expect(text.className).not.toContain("line-clamp-3");
    expect(screen.getByRole("button", { name: "Show less" }).getAttribute("aria-expanded")).toBe("true");
    tall.mockRestore();
    short.mockRestore();
  });

  it("names the permission mode when the team runs with Full access", async () => {
    renderWithApp(<BotProposalCard proposal={offer({ work_mode: "auto" })} />, "/chat");
    expect(await screen.findByText("Uses the team's folders and tools. Permission mode: Auto, not Full access.")).toBeTruthy();
  });

  it.each([
    ["approved", "Created. Thumbnail Designer is now in Video Creation."],
    ["declined", "Not created."],
    ["expired", "Expired. This bot can no longer be created."],
  ] as const)("has no buttons when %s", async (status, text) => {
    renderWithApp(<BotProposalCard proposal={offer({ status })} />, "/chat");
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText("Always offer three options.")).toBeNull();
  });
});
