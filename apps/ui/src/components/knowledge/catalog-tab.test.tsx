// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CatalogTab } from "@/components/knowledge/catalog-tab";
import { WaitingTab } from "@/components/knowledge/waiting-tab";
import { catalogApprovalText } from "@/lib/catalog";
import type { CatalogDetail, CatalogItem, RecommendedItem } from "@/lib/knowledge-api";
import { renderWithApp, stubBackend } from "@/test/render";

const confirmAction = vi.hoisted(() => vi.fn().mockResolvedValue(true));
vi.mock("@/lib/confirm", () => ({ confirmAction }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  confirmAction.mockClear();
});

const ITEM: CatalogItem = {
  id: "item-1",
  kind: "skill",
  name: "weather",
  source: "git",
  url: "https://github.com/acme/skills",
  subdir: "skills/weather",
  commit_sha: "abcdef1234567890abcdef1234567890abcdef12",
  license: "MIT",
  tree_hash: "h".repeat(64),
  risk: "high",
  categories: ["exec", "network", "secret_env"],
  runtimes: ["bash"],
  env_names: ["WEATHER_TOKEN"],
  api_hosts: ["api.example.com"],
  has_scripts: true,
  summary: "Runs commands, talks to the network (api.example.com); reads WEATHER_TOKEN.",
  review_status: "queued",
  image: null,
  updated_at: "2026-10-25T00:00:00Z",
};
const DETAIL: CatalogDetail = {
  ...ITEM,
  content: "---\nname: weather\n---\n# Weather\nLook up the forecast.\n",
  files: [{ path: "SKILL.md", size: 60 }, { path: "scripts/forecast.sh", size: 120 }],
  findings: [{ category: "network", file: "scripts/forecast.sh", line: 3 }],
  installed_revision: 2,
};

const REC: RecommendedItem = {
  id: "hermes-docx",
  kind: "skill",
  repo: "https://github.com/acme/skills",
  path: "docx",
  commit_sha: "0123456789abcdef0123456789abcdef01234567",
  license: "MIT",
  tier: 1,
  windows: "needs_bins",
  summary: "Edit Word documents.",
  suggested_profiles: [],
  state: "available",
  installable: true,
  unmet: [{ kind: "bin", name: "pandoc", hint: "winget install JohnMacFarlane.Pandoc" }],
};

const AUTO = {
  enabled: false,
  folder: "C:\\Users\\me\\Works\\catalog",
  folder_exists: true,
  items: 2,
  errors: [{ file: "broken.json", id: "bad", message: "Curated catalog item 'bad': commit_sha must be a full 40-character lowercase SHA." }],
  sync: { status: "done", started_at: "x", finished_at: "y", total: 2, done: 2, results: [{ id: "alpha", kind: "skill", status: "approved", detail: "" }, { id: "docs", kind: "mcp", status: "failed", detail: "G8: docs: package was published less than 14 days ago" }], error: null },
};

/** `fetch` palsu yang memperhatikan `?status=` (stubBackend bersama mengabaikan query). */
function backend(approved: CatalogItem[] = [], detail: CatalogDetail = DETAIL, manifest: { source: string; sequence: number; bundled_sequence: number; refresh_available: boolean } | undefined = undefined) {
  const calls: { key: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), "http://backend.test");
      const key = `${(init?.method ?? "GET").toUpperCase()} ${url.pathname}`;
      calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const status = url.searchParams.get("status");
      const answers: Record<string, unknown> = {
        "GET /api/catalog": { items: status === "approved" ? approved : status === "queued" ? [ITEM] : [] },
        "GET /api/catalog/recommended": { items: [REC, { ...REC, id: "alpha", tier: 2, windows: "ok", source: "folder", auto_approved: true, state: "approved", unmet: [] }, { ...REC, id: "skill-x", tier: 3, windows: "ok", state: "rejected", catalog_id: "cat-rej", unmet: [] }], manifest },
        "POST /api/catalog/recommended/refresh": { updated: true, sequence: 3, added: ["x", "y"], removed: ["z"], items: 12 },
        "GET /api/catalog/auto-approve": AUTO,
        "DELETE /api/catalog/cat-rej": { removed: true },
        "PUT /api/catalog/auto-approve": { ...AUTO, enabled: true },
        "POST /api/catalog/sync": { ...AUTO.sync, status: "running" },
        "POST /api/catalog/revoke-auto": { revoked: ["alpha"], kept: [] },
        "POST /api/catalog/recommended/hermes-docx/install": { queued: [ITEM] },
        "POST /api/catalog/recommended/check-updates": { items: [{ id: "hermes-docx", kind: "skill", pinned_commit: REC.commit_sha, upstream_commit: "f".repeat(40), update_available: true, error: null }] },
        "GET /api/catalog/item-1": detail,
        "POST /api/catalog/item-1/approve": { ...ITEM, review_status: "approved" },
        "POST /api/catalog/item-1/reject": { ...ITEM, review_status: "rejected" },
        "POST /api/catalog/import": { repo: "https://github.com/acme/skills", commit: "abc", queued: [ITEM], skipped: [{ path: "bad", code: "credential_found", message: "x" }], truncated: false },
      };
      if (!(key in answers)) return new Response(JSON.stringify({ detail: { code: "not_found", message: "Not found." } }), { status: 404, headers: { "Content-Type": "application/json" } });
      return new Response(JSON.stringify(answers[key]), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
  return calls;
}

describe("Catalog tab: your manifest folder", () => {
  it("shows the folder, per-file errors and the last sync, with auto-approve off by default", async () => {
    backend();
    renderWithApp(<><CatalogTab view="sources" /><CatalogTab view="catalog" /></>);
    expect(await screen.findByText(/Off by default/)).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Approve verified items automatically" }).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/2 valid items/)).toBeTruthy();
    expect(screen.getByText(/broken\.json/)).toBeTruthy();
    expect(screen.getByText(/Approved automatically/)).toBeTruthy();
    expect(screen.getByText(/published less than 14 days ago/)).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Details for alpha" }));
    expect(screen.getByText("From your folder")).toBeTruthy();
    expect(screen.getByText("Auto-approved")).toBeTruthy();
  });

  it("asks before turning auto-approve on, and does nothing when declined", async () => {
    const calls = backend();
    renderWithApp(<CatalogTab view="sources" />);
    confirmAction.mockResolvedValueOnce(false);
    fireEvent.click(await screen.findByRole("switch", { name: "Approve verified items automatically" }));
    await waitFor(() => expect(confirmAction).toHaveBeenCalled());
    expect(calls.some((call) => call.key === "PUT /api/catalog/auto-approve")).toBe(false);
    fireEvent.click(screen.getByRole("switch", { name: "Approve verified items automatically" }));
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/catalog/auto-approve")?.body).toEqual({ enabled: true }));
  });

  it("saves the manifest folder by itself when the field loses focus, and not when nothing changed", async () => {
    const calls = backend();
    renderWithApp(<CatalogTab view="sources" />);
    const input = (await screen.findByLabelText("Your own catalog folder")) as HTMLInputElement;
    expect(screen.queryByRole("button", { name: "Save folder" })).toBeNull();
    fireEvent.focus(input);
    fireEvent.blur(input);
    expect(calls.some((call) => call.key === "PUT /api/catalog/auto-approve")).toBe(false);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "D:/manifests" } });
    fireEvent.blur(input);
    await waitFor(() => expect(calls.find((call) => call.key === "PUT /api/catalog/auto-approve")?.body).toEqual({ folder: "D:/manifests" }));
  });

  it("starts a sync and revokes auto-approved items after confirming", async () => {
    const calls = backend();
    renderWithApp(<CatalogTab view="sources" />);
    fireEvent.click(await screen.findByRole("button", { name: "Sync now" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/catalog/sync")).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/catalog/revoke-auto")).toBe(true));
    expect(confirmAction.mock.calls.at(-1)?.[0]).toContain("not touched");
  });
});

describe("Catalog tab: rejected items", () => {
  it("lets you reset an item you rejected so it can be installed again", async () => {
    const calls = backend();
    renderWithApp(<CatalogTab view="catalog" />);
    expect(await screen.findByText("skill-x")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    await waitFor(() => expect(calls.some((call) => call.key === "DELETE /api/catalog/cat-rej")).toBe(true));
  });
});

describe("Catalog tab: same name from another source", () => {
  it("shows the install name, does not claim to replace the owner's skill, and confirms with the alias", async () => {
    const calls = backend([], { ...DETAIL, installed_revision: 2, will_install_as: "acme-weather" });
    renderWithApp(<WaitingTab />);
    await screen.findByText("weather");
    fireEvent.click(screen.getByRole("button", { name: "Review contents" }));
    expect(await screen.findByText(/installs as/)).toBeTruthy();
    expect(screen.queryByText(/approving replaces it/)).toBeNull();
    await waitFor(() => expect((screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/catalog/item-1/approve")).toBe(true));
    const text = confirmAction.mock.calls.at(-1)?.[0] as string;
    expect(text).toContain('installed as "acme-weather"');
    expect(text).not.toContain("replaces the installed version");
  });

  it("cannot approve when no free install name exists", async () => {
    backend([], { ...DETAIL, install_problem: "Skills named 'weather' and 'acme-weather' are both already installed from other sources." });
    renderWithApp(<WaitingTab />);
    await screen.findByText("weather");
    fireEvent.click(screen.getByRole("button", { name: "Review contents" }));
    expect(await screen.findByText(/are both already installed/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("Catalog tab", () => {
  it("shows the risk, what the code does, and where the skill comes from", async () => {
    backend();
    renderWithApp(<WaitingTab />);
    expect(await screen.findByText("weather")).toBeTruthy();
    expect(screen.getByText(/High risk/)).toBeTruthy();
    expect(screen.getByText(/Runs commands, talks to the network/)).toBeTruthy();
    expect(screen.getByText("Talks to: api.example.com")).toBeTruthy();
    expect(screen.getByText("Reads: WEATHER_TOKEN")).toBeTruthy();
    expect(screen.getByText(/skills\/weather @ abcdef1/)).toBeTruthy();
  });

  it("cannot approve before the contents are reviewed, then approves after confirming the risk", async () => {
    const calls = backend();
    renderWithApp(<WaitingTab />);
    await screen.findByText("weather");
    const approve = screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement;
    expect(approve.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Review contents" }));
    expect(await screen.findByText("What the scripts do")).toBeTruthy();
    expect(screen.getByText(/A version is already installed \(revision 2\)/)).toBeTruthy();
    expect(screen.getByText(/Look up the forecast/)).toBeTruthy();
    await waitFor(() => expect((screen.getByRole("button", { name: "Approve" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/catalog/item-1/approve")).toBe(true));
    const text = confirmAction.mock.calls[0][0] as string;
    expect(text).toContain("High risk: Runs commands");
    expect(text).toContain("api.example.com");
    expect(text).toContain("revision 2");
  });

  it("rejects without reviewing", async () => {
    const calls = backend();
    renderWithApp(<WaitingTab />);
    await screen.findByText("weather");
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/catalog/item-1/reject")).toBe(true));
  });

  it("imports a repository and lists what was skipped", async () => {
    const calls = backend();
    renderWithApp(<CatalogTab view="sources" />);
    await screen.findByText("Your manifest folder");
    fireEvent.change(screen.getByLabelText(/Repository URL/), { target: { value: "https://github.com/acme/skills" } });
    fireEvent.click(screen.getByRole("button", { name: "Scan repository" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/catalog/import")).toBe(true));
    expect(calls.find((call) => call.key === "POST /api/catalog/import")?.body).toEqual({ url: "https://github.com/acme/skills" });
    expect(await screen.findByText("Skipped (1)")).toBeTruthy();
    expect(screen.getByText(/credential found/)).toBeTruthy();
  });

  it("lists approved items separately and offers to remove them from the catalog", async () => {
    backend([{ ...ITEM, id: "item-2", name: "converter", review_status: "approved", risk: "low", summary: "No scripts.", has_scripts: false, api_hosts: [], env_names: [] }]);
    renderWithApp(<CatalogTab view="catalog" />);
    expect(await screen.findByText("Installed from the catalog (1)")).toBeTruthy();
    expect(screen.getByText("converter")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove from catalog" })).toBeTruthy();
    expect(screen.getByText("Low risk")).toBeTruthy();
  });

  it("opens on the recommended list with tier, license, Windows status and missing programs", async () => {
    backend();
    renderWithApp(<CatalogTab view="catalog" />);
    expect(await screen.findByText("hermes-docx")).toBeTruthy();
    expect(screen.queryByText("Tier 1")).toBeNull();
    expect(screen.queryByText(/@ 0123456/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Details for hermes-docx" }));
    expect(screen.getByText("Tier 1")).toBeTruthy();
    expect(screen.getByText(/@ 0123456/)).toBeTruthy();
    expect(screen.getByText("Needs extra programs")).toBeTruthy();
    expect(screen.getByText(/Missing: pandoc \(winget install/)).toBeTruthy();
  });

  it("?item=<id> menggulir dan menyorot baris itu sekejap, hanya itu", async () => {
    backend();
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    renderWithApp(<CatalogTab view="catalog" />, "/skills-tools?tab=catalog&item=alpha");
    await screen.findByText("alpha");
    const active = (id: string) => document.querySelector(`[data-catalog-item="${id}"]`)?.hasAttribute("data-active");
    await waitFor(() => expect(active("alpha")).toBe(true));
    expect(active("hermes-docx")).toBe(false);
    expect(scroll).toHaveBeenCalledWith({ block: "nearest" });
    await waitFor(() => expect(active("alpha")).toBe(false), { timeout: 2500 });
  });

  it("says where the list comes from and has no separate Refresh list button", async () => {
    backend([], undefined, { source: "bundled", sequence: 0, bundled_sequence: 0, refresh_available: false });
    renderWithApp(<CatalogTab view="catalog" />);
    expect(await screen.findByText("List shipped with this version of Works.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Refresh list" })).toBeNull();
    expect(screen.getByRole("button", { name: "Check for updates" })).toBeTruthy();
  });

  it("checking for updates also refreshes the signed list, and never installs anything", async () => {
    const calls = backend([], undefined, { source: "remote", sequence: 2, bundled_sequence: 0, refresh_available: true });
    renderWithApp(<CatalogTab view="catalog" />);
    expect(await screen.findByText(/List #2, updated from the web/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/catalog/recommended/refresh")).toBe(true));
    expect(calls.some((call) => call.key.includes("/install") || call.key.endsWith("/approve"))).toBe(false);
  });

  it("installing a recommended item only queues it", async () => {
    const calls = backend();
    renderWithApp(<CatalogTab view="catalog" />);
    await screen.findByText("hermes-docx");
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /api/catalog/recommended/hermes-docx/install")).toBe(true));
    expect(calls.some((call) => call.key.endsWith("/approve"))).toBe(false);
  });

  it("checks for updates without installing anything", async () => {
    const calls = backend();
    renderWithApp(<CatalogTab view="catalog" />);
    await screen.findByText("hermes-docx");
    fireEvent.click(screen.getByRole("button", { name: "Check for updates" }));
    fireEvent.click(await screen.findByRole("button", { name: "Details for hermes-docx" }));
    expect(await screen.findByText(/A newer version exists upstream/)).toBeTruthy();
    expect(calls.some((call) => call.key.includes("/install"))).toBe(false);
  });

  it("searches and filters the compact list, and shows 30 rows first", async () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ ...REC, id: `item-${String(i).padStart(2, "0")}`, summary: i === 7 ? "Needle summary" : "Plain", kind: i % 2 ? "mcp" : "skill", state: i === 3 ? "approved" : "available", unmet: [] }));
    stubBackend({ "GET /api/catalog/recommended": { items: many, manifest: undefined } });
    renderWithApp(<CatalogTab view="catalog" />);
    expect(await screen.findByText("item-00")).toBeTruthy();
    expect(screen.queryByText("item-35")).toBeNull();
    expect(screen.getByText("40 of 40")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show more (30 of 40)" }));
    expect(await screen.findByText("item-35")).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search the catalog" }), { target: { value: "needle" } });
    await waitFor(() => expect(screen.queryByText("item-00")).toBeNull());
    expect(screen.getByText("item-07")).toBeTruthy();
    expect(screen.getByText("1 of 40")).toBeTruthy();
  });

  it("is empty when nothing is waiting", async () => {
    stubBackend({ "GET /api/catalog": { items: [] }, "GET /api/skill-proposals": { proposals: [] }, "GET /api/supervisor/tools": { tools: [], waiting: [] }, "GET /api/plugins": { installed: [], proposals: [] } });
    renderWithApp(<WaitingTab />);
    expect(await screen.findByText("Nothing is waiting.")).toBeTruthy();
  });
});

describe("approval text", () => {
  it("states the risk, the hosts the sandbox may reach, and what it replaces", () => {
    const text = catalogApprovalText(ITEM, 3);
    expect(text).toContain('"weather" will be installed');
    expect(text).toContain("High risk: Runs commands");
    expect(text).toContain("Network (only after this approval, inside the sandbox): api.example.com");
    expect(text).toContain("revision 3");
    expect(catalogApprovalText({ ...ITEM, api_hosts: [], env_names: [] }, null)).not.toContain("Network");
  });
});
