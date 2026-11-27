// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SubagentsSection } from "@/components/settings/subagents-section";
import { renderWithApp, stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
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

/** Buka menu ⋯ (Radix) lewat keyboard, seperti dropdown-menu.test. */
async function openMenu(name: string) {
  const trigger = await screen.findByRole("button", { name });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "Enter" });
}
const pickItem = async (name: string) => fireEvent.click(await screen.findByRole("menuitem", { name }));
/** Klik baris profil supaya terbuka (satu baris terbuka sekaligus). */
const openRow = async (name: string) => fireEvent.click(await screen.findByRole("button", { name: new RegExp(`^${name}`) }));

const openAdvanced = async () => fireEvent.click(await screen.findByRole("button", { name: "Advanced" }));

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
    await openRow("Researcher");
    expect(await screen.findByRole("region", { name: "Built-in" })).toBeTruthy();
    const builtinToggle = screen.getByRole("button", { name: /^Built-in/ });
    const lockedToggle = screen.getByRole("button", { name: /^Not available to subagents/ });
    expect(builtinToggle.getAttribute("aria-expanded")).toBe("false");
    expect(lockedToggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(builtinToggle);
    fireEvent.click(lockedToggle);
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
    await openRow("Researcher");
    await openAdvanced();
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
    await openRow("Researcher");
    await openAdvanced();
    expect(await screen.findByText("not available")).toBeTruthy();
    expect((screen.getByRole("checkbox", { name: /gone-skill/ }) as HTMLInputElement).checked).toBe(true);
  });

  it("uses the backend id rule: an underscore is not accepted for a new profile", async () => {
    stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile()] } });
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "New profile" }));
    await openAdvanced();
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

  it("shows the reason as plain text with the similar profile and the warnings, and has the pane primary button only", async () => {
    stubBackend(base([suggestion()]));
    renderWithApp(<SubagentsSection />);
    expect(await screen.findByText("<b>Asked every week</b> by the owner.")).toBeTruthy(); // teks polos: tag tidak dijalankan
    expect(screen.getByText("Similar to peringkas")).toBeTruthy();
    expect(screen.getByText(/The subagent does not run these actions/)).toBeTruthy();
    expect(screen.getByText(/Skill 'sp-writing-plans' cannot be loaded/)).toBeTruthy();
    expect(screen.getByText("Email summarizer")).toBeTruthy();
    expect(screen.getByText("Suggested by Works")).toBeTruthy();
    expect(screen.getByText(/1 suggestion · a profile you create starts turned off/)).toBeTruthy();
  });

  it("shows no strip at all when there are no suggestions", async () => {
    stubBackend(base([]));
    renderWithApp(<SubagentsSection />);
    await screen.findByRole("button", { name: "New profile" });
    expect(screen.queryByText("Suggested by Works")).toBeNull();
    expect(screen.queryByText("No suggestions right now.")).toBeNull();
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
    await openMenu("More actions for Email summarizer");
    await pickItem("Edit then create…");
    await openAdvanced();
    const id = (await screen.findByLabelText(/^ID/)) as HTMLInputElement;
    expect(id.value).toBe("perangkum-email");
    expect(id.disabled).toBe(false); // profil baru: id boleh diganti
    fireEvent.change(id, { target: { value: "email-ringkas" } });
    expect(screen.queryByRole("button", { name: "Change icon" })).toBeNull(); // usulan tidak membawa ikon
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Mail summarizer" } });
    fireEvent.click(screen.getByRole("button", { name: "Create turned-off profile" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/subagents/proposals/prop1/create")).toBeTruthy());
    expect(calls.find((call) => call.key === "POST /api/subagents/proposals/prop1/create")?.body).toMatchObject({ id: "email-ringkas", name: "Mail summarizer", tools: ["web_search"], skills: ["sp-writing-plans"] });
    expect(calls.some((call) => call.key === "PATCH /api/subagents/profiles/perangkum-email")).toBe(false);
  });

  it("Dismiss calls the dismiss route", async () => {
    const calls = stubBackend({ ...base([suggestion()]), "POST /api/subagents/proposals/prop1/dismiss": { dismissed: true, id: "prop1" } });
    renderWithApp(<SubagentsSection />);
    await openMenu("More actions for Email summarizer");
    await pickItem("Dismiss");
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/subagents/proposals/prop1/dismiss")).toBe(true));
  });

  it("Forget dismissed asks first and does nothing when declined", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const calls = stubBackend({ ...base([]), "POST /api/subagents/proposals-reset-dismissed": { cleared: 2 } });
    renderWithApp(<SubagentsSection />);
    await openMenu("More actions");
    await pickItem("Forget dismissed suggestions…");
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(confirm.mock.calls[0]?.[0]).toMatch(/Forget dismissed suggestions\?/);
    expect(calls.some((call) => call.key === "POST /api/subagents/proposals-reset-dismissed")).toBe(false);
  });
});
describe("Subagents: per-profile switch", () => {
  const second = () => profile({ id: "analis-kode", name: "Code analyst", builtin: false, enabled: false });

  it("shows the count, dims turned-off rows to 70% and filters Active/All", async () => {
    stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile(), second()] } });
    renderWithApp(<SubagentsSection />);
    await screen.findByText("2 profiles");
    const off = screen.getByRole("switch", { name: /Code analyst: turned on/ });
    expect(off.getAttribute("aria-checked")).toBe("false");
    expect(off.className).toContain("opacity-70"); // keputusan pemilik (A): sakelar, avatar, nama 70%
    expect(screen.getByText("Code analyst").className).toContain("opacity-70");
    expect(within(off.closest("[data-profile-row]") as HTMLElement).getByText(/Default model/).className).not.toContain("opacity-70"); // teks abu penuh
    expect(screen.getByRole("switch", { name: /Researcher: turned on/ }).className).not.toContain("opacity-70");
    fireEvent.click(screen.getByRole("radio", { name: "Active" }));
    await waitFor(() => expect(screen.queryByRole("switch", { name: /Code analyst: turned on/ })).toBeNull());
    expect(screen.getByText("1 of 2")).toBeTruthy();
    expect(screen.getByRole("switch", { name: /Researcher: turned on/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "All" }));
    expect(await screen.findByRole("switch", { name: /Code analyst: turned on/ })).toBeTruthy();
  });

  it("turns a profile on with one click, without a Save step", async () => {
    const calls = stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile(), second()] }, "PATCH /api/subagents/profiles/analis-kode": { ...second(), enabled: true } });
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("switch", { name: /Code analyst: turned on/ }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/subagents/profiles/analis-kode")?.body).toEqual({ enabled: true }));
  });

  it("does not let the default profile be turned off and offers only active profiles as default", async () => {
    stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile(), second()] } });
    renderWithApp(<SubagentsSection />);
    const toggle = (await screen.findByRole("switch", { name: /Researcher: turned on/ })) as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
    expect(screen.getByText("Default")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Settings" }));
    fireEvent.click(await screen.findByRole("combobox", { name: "Default profile" }));
    const options = within(screen.getByRole("listbox")).getAllByRole("option").map((option) => option.textContent);
    expect(options).toEqual(["Researcher"]); // analis-kode mati: tidak ditawarkan sebagai default
  });
});
describe("Subagents: import profiles", () => {
  it("previews a file, skips unavailable tools, warns about missing skills and creates the profile", async () => {
    const calls = stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile()] }, "POST /api/subagents/profiles": profile({ id: "analis-kode" }) });
    renderWithApp(<SubagentsSection />);
    await screen.findByRole("button", { name: "New profile" });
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
    await screen.findByRole("button", { name: "New profile" });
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
    await screen.findByRole("button", { name: "New profile" });
    pick(draft([{ ...imported, id: "peneliti" }]));
    fireEvent.click(await screen.findByRole("button", { name: "Import 1 profile" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PATCH /api/subagents/profiles/peneliti")).toBeTruthy());
    expect(calls.some((call) => call.key.startsWith("DELETE "))).toBe(false);
  });

  it("shows file errors and disables import when nothing valid is left", async () => {
    stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile()] } });
    renderWithApp(<SubagentsSection />);
    await screen.findByRole("button", { name: "New profile" });
    pick(new File(["{ nope"], "bad.json", { type: "application/json" }));
    const preview = await screen.findByRole("region", { name: "Import preview" });
    expect(within(preview).getByRole("alert").textContent).toMatch(/not valid JSON/);
    expect((within(preview).getByRole("button", { name: "Import 0 profiles" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(preview).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Import preview" })).toBeNull());
  });
});

describe("Subagents: 22.U-sa-1 frame and list", () => {
  const second = () => profile({ id: "analis-kode", name: "Code analyst", description: "Reads code.", builtin: false, enabled: true, tools: ["read_file", "web_search"], model: "claude-haiku-5-5", warnings: [{ code: "read_and_outbound", message: "x" }] });
  const third = () => profile({ id: "penulis", name: "Writer", description: "Writes mail.", builtin: false, enabled: false, tools: [] });
  const three = { ...BASE, "GET /api/subagents/profiles": { profiles: [profile(), second(), third()] }, "GET /api/subagents/proposals": { proposals: [], max_open: 3 } };

  it("shows one line per profile with model and tool count, no ids, one primary button", async () => {
    stubBackend(three);
    renderWithApp(<SubagentsSection />);
    await screen.findByText("3 profiles");
    expect(screen.getByText("Default model · 1 tool")).toBeTruthy();
    expect(screen.getByText("claude-haiku-5-5 · 2 tools")).toBeTruthy();
    expect(screen.getByText("Default model · no tools")).toBeTruthy();
    expect(screen.queryByText("peneliti")).toBeNull();
    expect(screen.queryByText("Researches.")).toBeNull(); // deskripsi hanya di form
    expect(screen.getByRole("img", { name: "Risky tool mix" }).querySelector("svg")).toBeTruthy();
    expect(document.body.textContent).not.toContain("⚠");
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^More actions for/ })).toBeNull(); // ⋯ baris hanya di baris terbuka
    expect(screen.getAllByRole("button").filter((b) => b.getAttribute("data-variant") === "primary")).toHaveLength(1);
  });

  it("opens one row at a time with the form under it and a row menu", async () => {
    stubBackend(three);
    renderWithApp(<SubagentsSection />);
    await openRow("Researcher");
    expect(await screen.findByLabelText("Name")).toBeTruthy();
    expect(screen.getByRole("button", { name: "More actions for Researcher" })).toBeTruthy();
    await openRow("Code analyst");
    await waitFor(() => expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Code analyst"));
    expect(screen.getAllByLabelText("Name")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "More actions for Researcher" })).toBeNull();
    await openMenu("More actions for Code analyst");
    expect(await screen.findByRole("menuitem", { name: "Make default" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Duplicate…" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Delete…" })).toBeTruthy();
  });

  it("Make default saves the settings with the new default profile", async () => {
    const calls = stubBackend({ ...three, "PUT /api/subagents/settings": settings });
    renderWithApp(<SubagentsSection />);
    await openRow("Code analyst");
    await openMenu("More actions for Code analyst");
    await pickItem("Make default");
    await waitFor(() => expect(calls.some((call) => call.key === "PUT /api/subagents/settings")).toBe(true));
    expect(calls.find((call) => call.key === "PUT /api/subagents/settings")?.body).toMatchObject({ default_profile: "analis-kode", enabled: true });
  });

  it("searches by name and description, shows the filtered count and a no-results state with Clear search", async () => {
    stubBackend(three);
    renderWithApp(<SubagentsSection />);
    await screen.findByText("3 profiles");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search profiles" }), { target: { value: "mail" } });
    await screen.findByText("1 of 3");
    expect(screen.getByRole("switch", { name: /Writer: turned on/ })).toBeTruthy();
    expect(screen.queryByRole("switch", { name: /Code analyst: turned on/ })).toBeNull();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search profiles" }), { target: { value: "invoice" } });
    expect(await screen.findByText("No profiles match “invoice”.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    await screen.findByText("3 profiles");
  });

  it("says so when no profile is active", async () => {
    stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [profile({ enabled: false })] }, "GET /api/subagents/proposals": { proposals: [], max_open: 3 } });
    renderWithApp(<SubagentsSection />);
    await screen.findByText("1 profile");
    fireEvent.click(screen.getByRole("radio", { name: "Active" }));
    expect(await screen.findByText("No active profiles. Turn one on to offer it to Works.")).toBeTruthy();
  });

  it("says so when there are no profiles at all and offers a restore", async () => {
    stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [] }, "GET /api/subagents/proposals": { proposals: [], max_open: 3 } });
    renderWithApp(<SubagentsSection />);
    expect(await screen.findByText("No profiles yet. Works has nothing to hand tasks to.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Restore built-in profiles" })).toBeTruthy();
    expect(screen.queryByRole("searchbox", { name: "Search profiles" })).toBeNull();
  });

  it("New profile opens the form at the top of the list", async () => {
    stubBackend(three);
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "New profile" }));
    expect(await screen.findByRole("button", { name: "Create profile" })).toBeTruthy();
    const first = document.querySelector("[data-profile-row]");
    const form = document.querySelector("form");
    expect(form && first && (form.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(true);
  });

  it("when subagents are off, Profiles shows a notice with Turn on", async () => {
    const calls = stubBackend({ ...three, "GET /api/subagents/settings": { ...settings, enabled: false }, "PUT /api/subagents/settings": { ...settings, enabled: true } });
    renderWithApp(<SubagentsSection />);
    expect(await screen.findByText(/Subagents are turned off/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/subagents/settings")?.body).toMatchObject({ enabled: true }));
  });

  it("when subagents are off, Settings disables the other rows instead of hiding them", async () => {
    stubBackend({ ...three, "GET /api/subagents/settings": { ...settings, enabled: false } });
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("radio", { name: "Settings" }));
    expect(((await screen.findByRole("button", { name: "Advanced" })) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByLabelText("Run in parallel") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByRole("switch", { name: "Let Works use subagents" }).getAttribute("aria-checked")).toBe("false");
  });
});

describe("Subagents: 22.U-sa-2 form basics and Advanced", () => {
  const risky = () => profile({ id: "triase", name: "Inbox triage", builtin: false, tools: ["read_file", "web_search"], warnings: [{ code: "read_and_outbound", message: "It can read files and use the web." }] });
  const clean = { ...BASE, "GET /api/subagents/profiles": { profiles: [profile({ id: "peneliti", name: "Web researcher" }), profile({ id: "peneliti-lokal", name: "Local researcher", tools: ["read_file"] })] }, "GET /api/subagents/proposals": { proposals: [], max_open: 3 } };

  it("shows only Name, Description, Instruction, Model and Tools until Advanced is opened", async () => {
    stubBackend(clean);
    renderWithApp(<SubagentsSection />);
    await openRow("Web researcher");
    for (const label of ["Name", "Description", "Model"]) expect(await screen.findByLabelText(label)).toBeTruthy();
    expect(screen.getByLabelText(/^Instruction/)).toBeTruthy();
    expect(screen.getByText("Tools")).toBeTruthy();
    for (const hidden of [/^Time limit/, /^Steps/, /^Result length/, /^ID/]) expect(screen.queryByLabelText(hidden)).toBeNull();
    expect(screen.queryByRole("button", { name: "Change icon" })).toBeNull();
    expect(screen.queryByText("Skills")).toBeNull();
    const toggle = screen.getByRole("button", { name: "Advanced" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    for (const shown of [/^Time limit/, /^Steps/, /^Result length/]) expect(screen.getByLabelText(shown)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change icon" })).toBeTruthy();
    expect(screen.getByText("Skills")).toBeTruthy();
    expect(screen.queryByLabelText(/^ID/)).toBeNull(); // profil yang ada: tanpa ID
  });

  it("makes the ID of a new profile from its name until the owner edits it", async () => {
    const calls = stubBackend({ ...clean, "POST /api/subagents/profiles": profile({ id: "table-extractor", name: "Table extractor", builtin: false }) });
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "New profile" }));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "Table  Extractor!" } });
    fireEvent.change(screen.getByLabelText(/^Instruction/), { target: { value: "Extract tables." } });
    await openAdvanced();
    expect((screen.getByLabelText(/^ID/) as HTMLInputElement).value).toBe("table-extractor");
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Table extractor 2" } });
    expect((screen.getByLabelText(/^ID/) as HTMLInputElement).value).toBe("table-extractor-2");
    fireEvent.change(screen.getByLabelText(/^ID/), { target: { value: "my-id" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Other" } });
    expect((screen.getByLabelText(/^ID/) as HTMLInputElement).value).toBe("my-id");
    fireEvent.click(screen.getByRole("button", { name: "Create profile" }));
    await waitFor(() => expect(calls.some((call) => call.key.startsWith("POST /api/subagents/profiles"))).toBe(true));
  });

  it("opens Advanced by itself when the name gives no valid ID, so the cause is visible", async () => {
    stubBackend(clean);
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("button", { name: "New profile" }));
    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "日本語" } });
    expect(await screen.findByLabelText(/^ID/)).toBeTruthy();
  });

  it("shows no warning for Web researcher and Local researcher", async () => {
    stubBackend(clean);
    renderWithApp(<SubagentsSection />);
    await screen.findByText("2 profiles");
    expect(screen.queryByRole("img", { name: "Risky tool mix" })).toBeNull();
    await openRow("Local researcher");
    await screen.findByLabelText("Name");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the risky-mix marker in the row and the message inside the form", async () => {
    stubBackend({ ...BASE, "GET /api/subagents/profiles": { profiles: [risky()] }, "GET /api/subagents/proposals": { proposals: [], max_open: 3 }, "GET /api/subagents/tool-warnings": { warnings: [{ code: "read_and_outbound", message: "It can read files and use the web." }] } });
    renderWithApp(<SubagentsSection />);
    expect(await screen.findByRole("img", { name: "Risky tool mix" })).toBeTruthy();
    await openRow("Inbox triage");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("It can read files and use the web.");
    expect(alert.closest("form")).toBeTruthy();
  });

  it("a suggestion edited then created is a turned-off profile, with the form under the suggestion", async () => {
    const calls = stubBackend({
      ...clean,
      "GET /api/subagents/proposals": { proposals: [{ id: "p1", profile_id: "ringkas-email", fields: { name: "Email summarizer", instruction: "Summarize.", tools: [] }, reason: "Often asked.", similar_to: null, status: "pending", created_at: "2026-11-19T08:00:00+00:00", warnings: [], availability_warnings: [] }], max_open: 3 },
      "POST /api/subagents/proposals/p1/create": profile({ id: "ringkas-email", enabled: false }),
    });
    renderWithApp(<SubagentsSection />);
    await openMenu("More actions for Email summarizer");
    await pickItem("Edit then create…");
    const submit = await screen.findByRole("button", { name: "Create turned-off profile" });
    const form = submit.closest("form") as HTMLFormElement;
    expect(form.closest("section")?.getAttribute("aria-label")).toBe("Suggested profiles");
    expect(within(form).queryByLabelText(/^Time limit/)).toBeNull();
    fireEvent.click(submit);
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/subagents/proposals/p1/create")?.body).toMatchObject({ id: "ringkas-email", name: "Email summarizer" }));
    expect(calls.some((call) => call.key.startsWith("PATCH"))).toBe(false); // tidak pernah dinyalakan
  });
});

describe("Subagents: Settings segment", () => {
  const rows = { ...BASE, "GET /api/subagents/profiles": { profiles: [profile()] }, "GET /api/subagents/proposals": { proposals: [], max_open: 3 } };

  it("has no New profile button and hides numeric limits behind Advanced", async () => {
    stubBackend(rows);
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("radio", { name: "Settings" }));
    await screen.findByText("Run in parallel");
    expect(screen.queryByRole("button", { name: "New profile" })).toBeNull();
    expect(screen.queryByText("Per task")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Advanced" }));
    expect(screen.getByText("Per task")).toBeTruthy();
    expect(screen.getByText("Skill text limit")).toBeTruthy();
  });

  it("remembers the chosen segment for the session", async () => {
    stubBackend(rows);
    renderWithApp(<SubagentsSection />);
    fireEvent.click(await screen.findByRole("radio", { name: "Settings" }));
    cleanup();
    renderWithApp(<SubagentsSection />);
    expect(await screen.findByText("Run in parallel")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Settings" }).getAttribute("aria-checked")).toBe("true");
  });
});
