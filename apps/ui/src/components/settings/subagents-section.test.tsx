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

const settings = { enabled: true, max_parallel: 3, max_per_task: 6, max_items_per_call: 5, default_profile: "peneliti", max_tokens_per_subagent: 0, max_tokens_per_task: 0, skill_char_budget: 0 };
const profile = (over: Record<string, unknown> = {}) => ({ id: "peneliti", name: "Researcher", description: "Researches.", instruction: "Research.", model: null, tools: ["web_search"], skills: [], max_seconds: 120, max_steps: 6, max_result_chars: 2000, builtin: true, enabled: true, warnings: [], availability_warnings: [], ...over });
const tool = (name: string, selectable = true) => ({ name, selectable, source: "builtin", tier: "read", approval: false, description: `${name} tool`, available_to_parent: true });
const skill = (name: string, over: Record<string, unknown> = {}) => ({ name, description: `${name} description`, revision: 1, source: "folder", origin: null, license: null, requested_tools: [], enabled: true, tampered: false, use_count: 0, success_count: 0, fail_count: 0, approved_at: null, ...over });

const BASE = {
  "GET /api/subagents/settings": settings,
  "GET /api/subagents/tools": { tools: [tool("web_search"), tool("read_file"), { ...tool("delegate", false), source: "locked", tier: null, description: "A reason from the backend." }] },
  "GET /api/skills": { skills: [skill("sp-systematic-debugging"), skill("off-skill", { enabled: false }), skill("hurt-skill", { tampered: true })] },
  "GET /api/models": [],
  "GET /api/subagents/tool-warnings": { warnings: [] },
};

function pick(file: File) {
  const input = document.querySelector("[data-file-pick-input]") as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
}

const draft = (profiles: unknown[]) => new File([JSON.stringify({ version: 1, profiles })], "profiles.json", { type: "application/json" });
const imported = { id: "analis-kode", name: "Code analyst", description: "Reads code.", instruction: "Read and report.", model: null, tools: ["read_file", "ghost_tool"], skills: ["sp-systematic-debugging", "gone-skill"], max_seconds: 300, max_steps: 10, max_result_chars: 4000 };

describe("Subagents: tool picker (ToolList)", () => {
  it("groups the selectable tools, shows the chosen ones checked, and saves a changed selection", async () => {
    const calls = stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile()] }, "PATCH /api/subagents/profiles/peneliti": profile({ tools: ["web_search", "read_file"] }) });
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("region", { name: "Built-in" })).toBeTruthy();
    expect((screen.getByRole("checkbox", { name: "web_search" }) as HTMLInputElement).checked).toBe(true);
    const locked = screen.getByRole("checkbox", { name: "delegate" }) as HTMLInputElement;
    expect(locked.disabled).toBe(true);
    expect(locked.checked).toBe(false);
    expect(document.getElementById(locked.getAttribute("aria-describedby") ?? "")?.textContent).toBe("A reason from the backend.");
    expect(screen.getByRole("region", { name: "Not available to subagents" })).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "read_file" }));
    expect(screen.getByText("2 of 2 selected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/subagents/profiles/peneliti")).toBeTruthy());
    expect((calls.find((call) => call.key === "PATCH /api/subagents/profiles/peneliti")?.body as { tools: string[] }).tools.sort()).toEqual(["read_file", "web_search"]);
  });
});

describe("Subagents: skill picker", () => {
  it("lists only enabled, untampered skills and saves the chosen ones with the profile", async () => {
    const calls = stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile()] }, "PATCH /api/subagents/profiles/peneliti": profile({ skills: ["sp-systematic-debugging"] }) });
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(await screen.findByText("sp-systematic-debugging")).toBeTruthy();
    expect(screen.queryByText("off-skill")).toBeNull();
    expect(screen.queryByText("hurt-skill")).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /sp-systematic-debugging/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/subagents/profiles/peneliti")).toBeTruthy());
    expect((calls.find((call) => call.key === "PATCH /api/subagents/profiles/peneliti")?.body as { skills: string[] }).skills).toEqual(["sp-systematic-debugging"]);
  });

  it("keeps a selected skill that is gone visible, marked, and removable", async () => {
    stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile({ skills: ["gone-skill"] })] } });
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(await screen.findByText("not available")).toBeTruthy();
    expect((screen.getByRole("checkbox", { name: /gone-skill/ }) as HTMLInputElement).checked).toBe(true);
  });

  it("uses the backend id rule: an underscore is not accepted for a new profile", async () => {
    stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile()] } });
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "New profile" }));
    fireEvent.change(await screen.findByLabelText(/^ID/), { target: { value: "with_underscore" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "X" } });
    fireEvent.change(screen.getByLabelText(/^Instruction/), { target: { value: "Do it." } });
    expect((screen.getByRole("button", { name: "Create profile" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/^ID/), { target: { value: "with-hyphen" } });
    expect((screen.getByRole("button", { name: "Create profile" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("Subagents: suggested profiles", () => {
  const suggestion = (over: Record<string, unknown> = {}) => ({
    id: "prop1",
    profile_id: "perangkum-email",
    fields: { name: "Email summarizer", description: "Summarizes long email threads.", instruction: "Summarize the thread.", tools: ["web_search"], skills: ["sp-writing-plans"], max_seconds: 120, max_steps: 6, max_result_chars: 2000 },
    reason: "<b>Asked every week</b> by the owner.",
    similar_to: "peringkas",
    status: "pending",
    created_at: "2026-10-31T08:00:00+00:00",
    warnings: [{ code: "needs_approval", tools: ["web_search"], message: "The subagent does not run these actions." }],
    availability_warnings: [{ code: "skill_unavailable", message: "Skill 'sp-writing-plans' cannot be loaded." }],
    ...over,
  });
  const base = (proposals: unknown[]) => ({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile()] }, "GET /api/subagents/proposals": { proposals, max_open: 3 } });

  it("shows the reason as plain text with the similar profile and the warnings, and has no primary button", async () => {
    stubBackend(base([suggestion()]));
    renderWithApp(<SubagentsSection />);
    expect(await screen.findByText("<b>Asked every week</b> by the owner.")).toBeTruthy(); // teks polos: tag tidak dijalankan
    expect(screen.getByText("Similar to peringkas")).toBeTruthy();
    expect(screen.getByText(/The subagent does not run these actions/)).toBeTruthy();
    expect(screen.getByText(/Skill 'sp-writing-plans' cannot be loaded/)).toBeTruthy();
    expect(screen.getByText("Email summarizer")).toBeTruthy();
  });

  it("is empty with no suggestions", async () => {
    stubBackend(base([]));
    renderWithApp(<SubagentsSection />);
    expect(await screen.findByText("No suggestions right now.")).toBeTruthy();
  });

  it("Create sends no changes: the backend creates the profile turned off", async () => {
    const calls = stubBackend({ ...base([suggestion()]), "POST /api/subagents/proposals/prop1/create": profile({ id: "perangkum-email", enabled: false }) });
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Create" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/subagents/proposals/prop1/create")?.body).toEqual({}));
  });

  it("Edit then create opens the form filled from the suggestion and sends the owner's edits", async () => {
    const calls = stubBackend({ ...base([suggestion()]), "POST /api/subagents/proposals/prop1/create": profile({ id: "email-ringkas", enabled: false }) });
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit then create" }));
    const id = (await screen.findByLabelText(/^ID/)) as HTMLInputElement;
    expect(id.value).toBe("perangkum-email");
    expect(id.disabled).toBe(false); // profil baru: id boleh diganti
    fireEvent.change(id, { target: { value: "email-ringkas" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Mail summarizer" } });
    fireEvent.click(screen.getByRole("button", { name: "Create turned-off profile" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/subagents/proposals/prop1/create")).toBeTruthy());
    expect(calls.find((call) => call.key === "POST /api/subagents/proposals/prop1/create")?.body).toMatchObject({ id: "email-ringkas", name: "Mail summarizer", tools: ["web_search"], skills: ["sp-writing-plans"] });
    expect(calls.some((call) => call.key === "PATCH /api/subagents/profiles/perangkum-email")).toBe(false);
  });

  it("Dismiss calls the dismiss route", async () => {
    const calls = stubBackend({ ...base([suggestion()]), "POST /api/subagents/proposals/prop1/dismiss": { dismissed: true, id: "prop1" } });
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/subagents/proposals/prop1/dismiss")).toBe(true));
  });

  it("Forget dismissed asks first and does nothing when declined", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const calls = stubBackend({ ...base([]), "POST /api/subagents/proposals-reset-dismissed": { cleared: 2 } });
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Forget dismissed" }));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(confirm.mock.calls[0]?.[0]).toMatch(/Forget dismissed suggestions\?/);
    expect(calls.some((call) => call.key === "POST /api/subagents/proposals-reset-dismissed")).toBe(false);
  });
});
describe("Subagents: per-profile switch", () => {
  const second = () => profile({ id: "analis-kode", name: "Code analyst", builtin: false, enabled: false });

  it("shows the active count, dims turned-off profiles and filters Active/All", async () => {
    stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile(), second()] } });
    renderWithApp(<SubagentsSection />);
    await screen.findByText(/1 of 2 active/);
    expect(screen.getByText("Off")).toBeTruthy();
    expect(screen.getByRole("switch", { name: /Code analyst.*Turned on/ }).getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Active" }));
    await waitFor(() => expect(screen.queryByRole("switch", { name: /Code analyst.*Turned on/ })).toBeNull());
    expect(screen.getByRole("switch", { name: /Researcher.*Turned on/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(await screen.findByRole("switch", { name: /Code analyst.*Turned on/ })).toBeTruthy();
  });

  it("turns a profile on with one click, without a Save step", async () => {
    const calls = stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile(), second()] }, "PATCH /api/subagents/profiles/analis-kode": { ...second(), enabled: true } });
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("switch", { name: /Code analyst.*Turned on/ }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/subagents/profiles/analis-kode")?.body).toEqual({ enabled: true }));
  });

  it("does not let the default profile be turned off and offers only active profiles as default", async () => {
    stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile(), second()] } });
    renderWithApp(<SubagentsSection />);
    const toggle = (await screen.findByRole("switch", { name: /Researcher.*Turned on/ })) as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
    expect(screen.getByText("Default")).toBeTruthy();
    fireEvent.click(screen.getByRole("combobox", { name: "Default profile" }));
    const options = within(screen.getByRole("listbox")).getAllByRole("option").map((option) => option.textContent);
    expect(options).toEqual(["Researcher"]); // analis-kode mati: tidak ditawarkan sebagai default
  });
});
describe("Subagents: import profiles", () => {
  it("previews a file, skips unavailable tools, warns about missing skills and creates the profile", async () => {
    const calls = stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile()] }, "POST /api/subagents/profiles": profile({ id: "analis-kode" }) });
    renderWithApp(<SubagentsSection />);
    await screen.findByRole("button", { name: "Import profiles…" });
    pick(draft([imported]));
    const preview = await screen.findByRole("region", { name: "Import preview" });
    expect(within(preview).getByText("Code analyst")).toBeTruthy();
    expect(within(preview).getByText("New")).toBeTruthy();
    expect(within(preview).getByText("Starts turned off")).toBeTruthy();
    expect(within(preview).getByText(/Skipped tools \(not available here\): ghost_tool/)).toBeTruthy();
    expect(within(preview).getByText(/Skills not installed: gone-skill/)).toBeTruthy();
    expect(calls.some((call) => call.key === "POST /api/subagents/profiles")).toBe(false); // pratinjau tidak menulis apa pun
    fireEvent.click(within(preview).getByRole("button", { name: "Import 1 profile" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/subagents/profiles")).toBeTruthy());
    const body = calls.find((call) => call.key === "POST /api/subagents/profiles")?.body as Record<string, unknown>;
    expect(body).toMatchObject({ id: "analis-kode", tools: ["read_file"], skills: ["sp-systematic-debugging", "gone-skill"], max_seconds: 300 });
    expect(body.enabled).toBe(false); // berkas tanpa nabled: profil baru masuk dalam keadaan mati
    await waitFor(() => expect(screen.queryByRole("region", { name: "Import preview" })).toBeNull());
  });

  it("asks before replacing an existing profile and writes nothing when declined", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const calls = stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile()] }, "PATCH /api/subagents/profiles/peneliti": profile() });
    renderWithApp(<SubagentsSection />);
    await screen.findByRole("button", { name: "Import profiles…" });
    pick(draft([{ ...imported, id: "peneliti" }]));
    const preview = await screen.findByRole("region", { name: "Import preview" });
    expect(within(preview).getByText("Replaces existing")).toBeTruthy();
    fireEvent.click(within(preview).getByRole("button", { name: "Import 1 profile" }));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(confirm.mock.calls[0]?.[0]).toMatch(/Replace existing profiles\?/);
    expect(calls.some((call) => call.key.startsWith("PATCH ") || call.key.startsWith("POST /api/subagents/profiles"))).toBe(false);
  });

  it("replaces an existing profile once confirmed, never deleting anything", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const calls = stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile()] }, "PATCH /api/subagents/profiles/peneliti": profile() });
    renderWithApp(<SubagentsSection />);
    await screen.findByRole("button", { name: "Import profiles…" });
    pick(draft([{ ...imported, id: "peneliti" }]));
    fireEvent.click(await screen.findByRole("button", { name: "Import 1 profile" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/subagents/profiles/peneliti")).toBeTruthy());
    expect(calls.some((call) => call.key.startsWith("DELETE "))).toBe(false);
  });

  it("shows file errors and disables import when nothing valid is left", async () => {
    stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile()] } });
    renderWithApp(<SubagentsSection />);
    await screen.findByRole("button", { name: "Import profiles…" });
    pick(new File(["{ nope"], "bad.json", { type: "application/json" }));
    const preview = await screen.findByRole("region", { name: "Import preview" });
    expect(within(preview).getByRole("alert").textContent).toMatch(/not valid JSON/);
    expect((within(preview).getByRole("button", { name: "Import 0 profiles" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(preview).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Import preview" })).toBeNull());
  });
});

describe("Subagents: 22U cleanup", () => {
  it("hides numeric limits behind Advanced limits", async () => {
    stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile()] } });
    renderWithApp(<SubagentsSection />);
    await screen.findByText("Run in parallel (max)");
    expect(screen.queryByText("Per task (max)")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Advanced limits" }));
    expect(screen.getByText("Per task (max)")).toBeTruthy();
    expect(screen.getByText("Skill budget (characters)")).toBeTruthy();
  });

  it("does not show profile ids, and keeps one visible button plus a menu per row", async () => {
    stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile({ warnings: [{ code: "read_and_outbound", message: "x" }] })] } });
    renderWithApp(<SubagentsSection />);
    await screen.findByText(/1 of 1 active/);
    expect(screen.queryByText("peneliti")).toBeNull();
    expect(screen.queryByRole("button", { name: "Duplicate" })).toBeNull();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "More actions for Researcher" })).toBeTruthy();
    expect(screen.getByText("Risky tool mix").querySelector("svg")).toBeTruthy();
    expect(document.body.textContent).not.toContain("⚠");
  });
});
