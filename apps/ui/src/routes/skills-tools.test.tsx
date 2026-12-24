// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { routeTree } from "@/routeTree.gen";
import { stubBackend } from "@/test/render";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => undefined;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (window as { works?: unknown }).works;
});

const skill = (name: string, extra: Record<string, unknown> = {}) => ({ name, description: `About ${name}`, revision: 1, enabled: true, tampered: false, source: "user", origin: null, license: null, use_count: 0, success_count: 0, fail_count: 0, requested_tools: [], approved_at: null, ...extra });
const SKILLS = ["pdf", "s2", "s3", "s4", "s5", "s6", "s7"].map((name) => skill(name));
const plugin = { name: "kitchen-pack", version: "1.2", description: "Kitchen work", license: "MIT", origin: null, components: { commands: [{ name: "waste", description: "Log waste" }] } };
const queuedPlugin = { ...plugin, name: "queued-plugin", kind: "new" };
const skillProposal = { name: "queued-skill", description: "Wait", kind: "new", proposed_by: "user", source: "folder", origin: null, requested_tools: ["read_file"], warnings: ["Mentions a folder outside your work folder."], diff: null, created_at: "" };
const toolCard = {
  name: "rounder", version: 1, description: "Round totals", active_version: null, runs_now: true, unsupported: null, env_set: {}, blockers: [] as string[], tests: [{ stage: "static", passed: true, detail: "" }],
  permissions: { network: ["api.example.com"], mounts: [], env: [], limits: {}, functions: ["round"] },
  changes: { is_new: true, widens: false, has_rw_mount: false, network_added: [], network_removed: [], mounts_added: [], env_added: [], limits_increased: {} },
};
const lesson = { id: 10, kind: "skill", trigger_kind: "success", status: "pending", payload: { name: "label-allergens", description: "Add allergens", instructions: "Add the allergen line." } };

function backend(extra: Record<string, unknown> = {}) {
  return {
    "GET /api/skills": { skills: SKILLS },
    "GET /api/tools-catalog": { items: [{ name: "web_fetch", source: "builtin", status: "available", description: "Fetch a page" }, { name: "github__list_issues", source: "mcp", status: "available", description: "List issues" }], counts: { builtin: 1, mcp: 1, authored: 0 } },
    "GET /api/plugins": { installed: [plugin], proposals: [queuedPlugin] },
    "GET /api/skill-proposals": { proposals: [skillProposal] },
    "GET /api/skill-proposals/queued-skill": { ...skillProposal, content: "# Queued skill", files: [{ path: "SKILL.md", size: 14 }] },
    "GET /api/supervisor/tools": { tools: [{ name: "csv-merge", kind: "tool", versions: [{ version: 1, status: "aktif" }] }], waiting: [toolCard] },
    "GET /api/catalog": { items: [] },
    "GET /api/learning/proposals": { proposals: [lesson] },
    "GET /api/catalog/recommended": { items: [], manifest: undefined },
    "GET /api/catalog/auto-approve": { enabled: false, folder: "C:/cat", folder_exists: true, items: 0, errors: [], sync: { status: "idle", total: 0, done: 0, results: [], error: null } },
    ...extra,
  };
}

async function renderAt(url: string, extra: Record<string, unknown> = {}) {
  const calls = stubBackend(backend(extra));
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [url] }) });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, calls };
}

const path = (router: Awaited<ReturnType<typeof renderAt>>["router"]) => router.state.location.pathname;
const card = (name: RegExp) => screen.getByRole("heading", { level: 2, name }).closest("section") as HTMLElement;
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("Skills & tools page", () => {
  it("has no tabs: waiting on top, then Skills, Plugins, Tools, Connectors; five rows with Show all", async () => {
    await renderAt("/skills-tools");
    await screen.findByText("kitchen-pack");
    await screen.findByText("queued-plugin");
    await screen.findByText("label-allergens");
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((node) => node.textContent);
    expect(headings).toEqual(["Waiting for your approval", "Skills", "Plugins", "Tools", "Connectors"]);
    expect(screen.queryByText("s7")).toBeNull();
    fireEvent.click(within(card(/^Skills/)).getByRole("button", { name: "Show all 7" }));
    expect(screen.getByText("s7")).toBeTruthy();
    expect(within(card(/^Connectors/)).getByText("github")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  it("a skill suggested by Learning: Review opens its page, Reject rejects it", async () => {
    const { router, calls } = await renderAt("/skills-tools", { "POST /api/learning/proposals/10/reject": {} });
    fireEvent.click(await screen.findByRole("button", { name: "Reject label-allergens" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/learning/proposals/10/reject")).toBe(true));
    fireEvent.click(button("Review label-allergens"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/skills-tools/review/lesson/10"));
  });

  it("hides the waiting card when nothing waits", async () => {
    await renderAt("/skills-tools", { "GET /api/plugins": { installed: [plugin], proposals: [] }, "GET /api/skill-proposals": { proposals: [] }, "GET /api/supervisor/tools": { tools: [], waiting: [] }, "GET /api/learning/proposals": { proposals: [] } });
    await screen.findByText("kitchen-pack");
    expect(screen.queryByRole("heading", { name: /Waiting for your approval/ })).toBeNull();
  });

  it("keeps the group gap between the waiting card and the search box, not above a lone search box", async () => {
    await renderAt("/skills-tools");
    await screen.findByText("queued-plugin");
    expect(screen.getByRole("search").className).toContain("[*+&]:mt-10");
  });

  it("one search box for every group; a menu filters by type", async () => {
    await renderAt("/skills-tools");
    await screen.findByText("kitchen-pack");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search skills and tools" }), { target: { value: "s7" } });
    expect(screen.getByText("s7")).toBeTruthy();
    expect(screen.queryByText("kitchen-pack")).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: /^Plugins/ })).toBeNull();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    fireEvent.keyDown(button("Type"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /^Plugins/ }));
    await waitFor(() => expect(screen.queryByRole("heading", { level: 2, name: /^Skills/ })).toBeNull());
    expect(screen.getByText("kitchen-pack")).toBeTruthy();
  });
});

describe("item pages", () => {
  it("skill: opens from the list, shows tampered warning, toggles, Delete last and confirmed", async () => {
    const tampered = skill("pdf", { tampered: true, revision: 2, requested_tools: ["read_file"], use_count: 3 });
    const { router, calls } = await renderAt("/skills-tools", { "GET /api/skills": { skills: [tampered] }, "GET /api/skills/pdf": { ...tampered, versions: [{ revision: 1 }], content: { instructions: "Read it." } }, "POST /api/skills/pdf/enabled": {}, "DELETE /api/skills/pdf": {} });
    fireEvent.click(await screen.findByRole("button", { name: /pdf/ }));
    await waitFor(() => expect(path(router)).toBe("/skills-tools/skill/pdf"));
    expect((await screen.findByRole("alert")).textContent).toContain("no longer match");
    expect(screen.getByText(/Used 3×/)).toBeTruthy();
    expect(await screen.findByText("Revision 1 (kept for roll back)")).toBeTruthy();
    expect(button("Roll back").disabled).toBe(false);
    fireEvent.click(screen.getByRole("switch", { name: "Enabled" }));
    await waitFor(() => expect(calls.find((call) => call.key === "POST /api/skills/pdf/enabled")?.body).toEqual({ enabled: false }));
    const buttons = screen.getAllByRole("button");
    expect(buttons[buttons.length - 1]!.textContent).toBe("Delete skill");
    fireEvent.click(button("Delete skill"));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(path(router)).toBe("/skills-tools"));
    expect(calls.some((call) => call.key === "DELETE /api/skills/pdf")).toBe(true);
  });

  it("plugin: components and Remove at the bottom", async () => {
    await renderAt("/skills-tools/plugin/kitchen-pack");
    expect(await screen.findByText("/waste")).toBeTruthy();
    const buttons = screen.getAllByRole("button");
    expect(buttons[buttons.length - 1]!.textContent).toBe("Remove plugin");
  });

  it("made tool: Withdraw at the bottom", async () => {
    await renderAt("/skills-tools/tool/csv-merge");
    expect((await screen.findByRole("button", { name: "Withdraw tool" })).textContent).toBe("Withdraw tool");
    expect(screen.getByText("v1")).toBeTruthy();
  });

  it("adds a skill and a plugin from their own pages", async () => {
    await renderAt("/skills-tools/add/skill");
    expect(await screen.findByRole("button", { name: "Check and queue" })).toBeTruthy();
    cleanup();
    await renderAt("/skills-tools/add/plugin");
    expect(await screen.findByRole("button", { name: "Review plugin" })).toBeTruthy();
  });
});

describe("review pages", () => {
  it("a waiting row only reviews or rejects; Approve lives on the review page", async () => {
    const { router, calls } = await renderAt("/skills-tools", { "POST /api/skill-proposals/queued-skill/approve": {} });
    fireEvent.click(await screen.findByRole("button", { name: "Review queued-skill" }));
    await waitFor(() => expect(path(router)).toBe("/skills-tools/review/skill/queued-skill"));
    expect(await screen.findByText(/asks for tools: read_file/i)).toBeTruthy();
    expect(screen.getByText(/outside your work folder/)).toBeTruthy();
    await waitFor(() => expect(button("Approve").disabled).toBe(false));
    fireEvent.click(button("Approve"));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/skill-proposals/queued-skill/approve")).toBe(true));
    await waitFor(() => expect(path(router)).toBe("/skills-tools"));
  });

  it("skill: Approve stays off when the contents fail to load", async () => {
    await renderAt("/skills-tools/review/skill/queued-skill", { "GET /api/skill-proposals/queued-skill": new Response("{}", { status: 500 }) });
    expect(await screen.findByRole("button", { name: /retry/i })).toBeTruthy();
    expect(button("Approve").disabled).toBe(true);
  });

  it("tool: permissions and checks shown; a blocked tool cannot be approved", async () => {
    await renderAt("/skills-tools/review/tool/rounder", { "GET /api/supervisor/tools": { tools: [], waiting: [{ ...toolCard, blockers: ["review"] }] } });
    expect(await screen.findByText("api.example.com")).toBeTruthy();
    expect(screen.getByText(/missing or failed checks: review/)).toBeTruthy();
    expect(button("Approve").disabled).toBe(true);
  });

  it("tool: check labels and blockers read in English; unknown codes stay; a failed check says so", async () => {
    const tests = [["gerbang:layout", true], ["gerbang:kontainer", true], ["dependensi", true], ["uji-fungsi", false], ["penilai", true], ["uji-independen", true], ["gerbang:new-check", true]].map(([stage, passed]) => ({ stage, passed, detail: "" }));
    await renderAt("/skills-tools/review/tool/rounder", { "GET /api/supervisor/tools": { tools: [], waiting: [{ ...toolCard, tests, blockers: ["uji-fungsi"] }] } });
    for (const label of ["Layout", "Container", "Dependencies", "Function tests failed", "Reviewer", "Independent tests", "gerbang:new-check"]) expect(await screen.findByText(label)).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("missing or failed checks: Function tests.");
    expect(document.body.textContent).not.toMatch(/uji-|penilai|dependensi/);
  });

  it("plugin: components, then confirm before install", async () => {
    const { calls } = await renderAt("/skills-tools/review/plugin/queued-plugin", { "POST /api/plugins/queued-plugin/approve": {} });
    expect(await screen.findByText("/waste")).toBeTruthy();
    fireEvent.click(button("Approve and install"));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/plugins/queued-plugin/approve")).toBe(true));
  });

  it("Learning suggestion: full instructions, sends to safety checks only", async () => {
    const { calls } = await renderAt("/skills-tools/review/lesson/10", { "POST /api/learning/proposals/10/approve": {} });
    expect(await screen.findByText("Add the allergen line.")).toBeTruthy();
    fireEvent.click(button("Send to safety checks"));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/learning/proposals/10/approve")).toBe(true));
  });

  it("says so when the item is no longer waiting", async () => {
    await renderAt("/skills-tools/review/tool/gone");
    expect(await screen.findByText("This item is no longer waiting.")).toBeTruthy();
  });
});

describe("old addresses", () => {
  it.each([
    ["/skills-tools?tab=installed", "/skills-tools", {}],
    ["/skills-tools?tab=waiting", "/skills-tools", { section: "waiting" }],
    ["/skills-tools?tab=catalog", "/skills-tools/catalog", {}],
    ["/skills-tools?tab=catalog&item=github", "/skills-tools/catalog/github", {}],
    ["/skills-tools?tab=sources", "/skills-tools/catalog/sources", {}],
    ["/knowledge?tab=skills", "/skills-tools", {}],
    ["/knowledge?tab=skills&view=waiting", "/skills-tools", { section: "waiting" }],
    ["/knowledge?tab=skills&view=sources", "/skills-tools/catalog/sources", {}],
    ["/knowledge?tab=catalog&item=github", "/skills-tools/catalog/github", {}],
    ["/settings?section=plugins", "/skills-tools", { type: "plugin" }],
  ])("%s", async (from, to, search) => {
    const { router } = await renderAt(from);
    await waitFor(() => expect(path(router)).toBe(to));
    expect(router.state.location.search).toEqual(search);
  });

  it("Catalog and Sources keep their cards, with a trail back", async () => {
    const { router } = await renderAt("/skills-tools/catalog");
    expect(await screen.findByText("Recommended")).toBeTruthy();
    const trail = screen.getByRole("navigation", { name: "Breadcrumb" });
    fireEvent.click(within(trail).getByRole("button", { name: "Skills & tools" }));
    await waitFor(() => expect(path(router)).toBe("/skills-tools"));
    cleanup();
    await renderAt("/skills-tools/catalog/sources");
    expect(await screen.findByText("Your manifest folder")).toBeTruthy();
    expect(screen.getByText("Import from a repository")).toBeTruthy();
  });

  // Jarak kartu datang dari pemilih saudara di styles.css: kartu harus bersaudara langsung, dan kartu pertama tanpa saudara di depannya.
  it("spaces cards by sibling rules: Catalog sources follows the list card, a first card has nothing before it", async () => {
    await renderAt("/skills-tools/catalog");
    const sources = (await screen.findByText("Catalog sources")).closest("section") as HTMLElement;
    expect(sources.previousElementSibling).toBe(card(/^Recommended$/));
    cleanup();
    await renderAt("/skills-tools/add/skill");
    const first = (await screen.findByRole("heading", { level: 2, name: "Add skill" })).closest("section") as HTMLElement;
    expect(first.previousElementSibling).toBeNull();
  });
});

const rec = (id: string, extra: Record<string, unknown> = {}) => ({ id, kind: "skill", repo: "https://github.com/acme/skills", path: id, commit_sha: "0123456789abcdef0123456789abcdef01234567", license: "MIT", tier: 1, windows: "ok", summary: `Summary of ${id}`, suggested_profiles: [], state: "available", installable: true, unmet: [], ...extra });
const row = (name: string, extra: Record<string, unknown> = {}) => ({ id: `row-${name}`, kind: "skill", name, source: "git", url: "https://github.com/acme/skills", subdir: name, commit_sha: "abcdef1234567890", license: "Apache-2.0", tree_hash: "h", risk: "medium", categories: [], runtimes: [], env_names: [], api_hosts: ["example.com"], has_scripts: false, summary: "Reads pages.", review_status: "approved", image: null, updated_at: "", ...extra });
const RECS = [rec("hermes-docx", { windows: "needs_bins", unmet: [{ kind: "bin", name: "pandoc", hint: "winget install pandoc" }] }), rec("github", { kind: "mcp", state: "approved", catalog_id: "row-github", source: "folder", auto_approved: true })];

describe("Catalog", () => {
  it("compact rows only; details, upstream updates and missing programs live on the item page", async () => {
    const { router, calls } = await renderAt("/skills-tools/catalog", {
      "GET /api/catalog/recommended": { items: RECS },
      "POST /api/catalog/recommended/check-updates": { items: [{ id: "hermes-docx", update_available: true, error: null }] },
    });
    await screen.findByText("hermes-docx");
    expect(screen.queryByText(/Installed from the catalog/)).toBeNull();
    expect(screen.queryByText("Tier 1")).toBeNull();
    expect(screen.getByText("Connector")).toBeTruthy();
    fireEvent.click(button("Check for updates"));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/catalog/recommended/check-updates")).toBe(true));
    fireEvent.click(button("Details for hermes-docx"));
    await waitFor(() => expect(path(router)).toBe("/skills-tools/catalog/hermes-docx"));
    expect(await screen.findByText("Tier 1")).toBeTruthy();
    expect(screen.getByText(/@ 0123456/)).toBeTruthy();
    expect(screen.getByText("Needs extra programs")).toBeTruthy();
    expect(screen.getByText(/Missing: pandoc \(winget install/)).toBeTruthy();
    expect(screen.getByText(/A newer version exists upstream/)).toBeTruthy();
    expect(button("Install")).toBeTruthy();
    expect(calls.some((call) => call.key.includes("/install"))).toBe(false);
  });

  it("item page: an approved connector shows what it got and can leave the catalog", async () => {
    const { calls } = await renderAt("/skills-tools/catalog/github", {
      "GET /api/catalog/recommended": { items: RECS },
      "GET /api/catalog": { items: [row("github", { kind: "mcp", auto_approved: true })] },
      "DELETE /api/catalog/row-github": {},
    });
    expect(await screen.findByText("From your folder")).toBeTruthy();
    expect(await screen.findByRole("heading", { level: 2, name: "From the catalog" })).toBeTruthy();
    fireEvent.click(button("Remove from catalog"));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/catalog/row-github")).toBe(true));
  });

  it("an unknown item says so and leads back to the Catalog", async () => {
    const { router } = await renderAt("/skills-tools/catalog/nope");
    expect(await screen.findByText("Not in the catalog.")).toBeTruthy();
    // Kembali ada di kepala halaman dan di kartu; yang terakhir milik kartu.
    fireEvent.click(screen.getAllByRole("button", { name: "Back to Catalog" }).at(-1)!);
    await waitFor(() => expect(path(router)).toBe("/skills-tools/catalog"));
  });

  it("nothing matching offers Clear filters", async () => {
    await renderAt("/skills-tools/catalog", { "GET /api/catalog/recommended": { items: RECS } });
    await screen.findByText("hermes-docx");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search the catalog" }), { target: { value: "zzz" } });
    expect(await screen.findByText("Nothing matches.")).toBeTruthy();
    fireEvent.click(button("Clear filters"));
    expect(await screen.findByText("hermes-docx")).toBeTruthy();
  });

  it("skill page: From the catalog card; Remove from catalog keeps the skill", async () => {
    const pdf = skill("pdf", { source: "git", origin: "https://github.com/acme/skills@abcdef1234567890" });
    const { router, calls } = await renderAt("/skills-tools/skill/pdf", { "GET /api/skills": { skills: [pdf] }, "GET /api/skills/pdf": { ...pdf, versions: [], content: { instructions: "Read it." } }, "GET /api/catalog": { items: [row("pdf")] }, "DELETE /api/catalog/row-pdf": {} });
    const from = (await screen.findByRole("heading", { level: 2, name: "From the catalog" })).closest("section") as HTMLElement;
    for (const text of ["Medium risk", "Instructions only", "Apache-2.0", "example.com (only inside the sandbox)", "Nothing", "Approved by you"]) expect(within(from).getByText(text)).toBeTruthy();
    expect(within(from).getByText(/skills\/?.*@ abcdef1/)).toBeTruthy();
    // Kartu Delete paling bawah: lupakan dari katalog dulu, hapus skill terakhir.
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings[headings.length - 1]!.textContent).toBe("Delete");
    const danger = headings[headings.length - 1]!.closest("section") as HTMLElement;
    expect(within(danger).getAllByRole("button").map((entry) => entry.textContent)).toEqual(["Remove from catalog", "Delete skill"]);
    fireEvent.click(button("Remove from catalog"));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/catalog/row-pdf")).toBe(true));
    expect(path(router)).toBe("/skills-tools/skill/pdf");
    expect(calls.some((call) => call.key.startsWith("DELETE /api/skills"))).toBe(false);
  });

  it("a skill of the same name from elsewhere gets no catalog card", async () => {
    const { calls } = await renderAt("/skills-tools/skill/pdf", { "GET /api/catalog": { items: [row("pdf")] } });
    await screen.findByText(/Used 0×/);
    await waitFor(() => expect(calls.some((call) => call.key === "GET /api/catalog")).toBe(true));
    expect(screen.queryByRole("heading", { name: "From the catalog" })).toBeNull();
  });

  it("Catalog sources keeps a way to remove approved items that have no page", async () => {
    const pdf = skill("pdf", { origin: "https://github.com/acme/skills@abc" });
    const { calls } = await renderAt("/skills-tools/catalog/sources", {
      "GET /api/skills": { skills: [pdf] },
      "GET /api/catalog": { items: [row("pdf"), row("gone-skill"), row("github", { kind: "mcp" })] },
      "GET /api/catalog/recommended": { items: RECS },
      "DELETE /api/catalog/row-gone-skill": {},
    });
    const left = (await screen.findByRole("heading", { level: 2, name: "Left in the catalog" })).closest("section") as HTMLElement;
    expect(within(left).getByText("gone-skill")).toBeTruthy();
    expect(within(left).queryByText("pdf")).toBeNull();
    expect(within(left).queryByText("github")).toBeNull();
    fireEvent.click(within(left).getByRole("button", { name: "Remove gone-skill from catalog" }));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/catalog/row-gone-skill")).toBe(true));
  });
});
