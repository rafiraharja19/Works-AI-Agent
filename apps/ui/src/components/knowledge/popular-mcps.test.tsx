// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CatalogTab } from "@/components/knowledge/catalog-tab";
import { renderWithApp, stubBackend } from "@/test/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const entry = (id: string, state = "available", extra: object = {}) => ({
  id,
  kind: "mcp",
  repo: "https://github.com/acme/servers",
  path: "",
  commit_sha: "a".repeat(40),
  license: "MIT",
  tier: 1,
  windows: "ok",
  summary: `Summary of ${id}`,
  suggested_profiles: [],
  state,
  catalog_id: state === "available" ? null : `cat-${id}`,
  installable: true,
  unmet: [],
  ...extra,
});

// Urutan katalog sengaja beda dari urutan tampil.
const ITEMS = [entry("ref-git"), entry("google-workspace", "approved"), entry("ref-time"), entry("github"), entry("ref-context7", "queued"), entry("ref-fetch")];

function backend(handlers: Record<string, unknown> = {}, items: object[] = ITEMS) {
  return stubBackend({ "GET /api/catalog/recommended": { items }, "GET /api/catalog": { items: [] }, ...handlers });
}

const section = async () => screen.findByRole("region", { name: "Popular MCPs" });
const card = (region: HTMLElement, name: string) => within(region).getByRole("article", { name });
const INSTALL = "POST /api/catalog/recommended/github/install";
const ADVISORY = "POST /api/mcp/servers/github/advisory";
const queued = { queued: [{ id: "cat-gh" }] };

describe("Catalog: Popular MCPs", () => {
  it("shows the five curated servers in a fixed 3-column grid with friendly names", async () => {
    backend();
    renderWithApp(<CatalogTab view="catalog" />);
    const region = await section();
    expect(within(region).getAllByRole("article").map((node) => node.getAttribute("aria-label"))).toEqual(["GitHub", "Google Workspace", "Context7", "Fetch", "Git"]);
    expect(within(card(region, "GitHub")).getByText("Summary of github").className).toContain("line-clamp-2");
    expect(within(card(region, "Context7")).getByText("By Upstash")).toBeTruthy();
    expect(within(region).getByRole("list").className).toContain("@xl:md:grid-cols-3");
    // Entri yang sama tetap ada di Recommended.
    expect(screen.getByRole("button", { name: "Details for github" })).toBeTruthy();
  });

  it("shows set up, waiting and installed states", async () => {
    backend();
    renderWithApp(<CatalogTab view="catalog" />);
    const region = await section();
    expect(within(card(region, "GitHub")).getByRole("button", { name: "Set up GitHub" })).toBeTruthy();
    expect(within(card(region, "Context7")).getByRole("button", { name: "Review Context7" })).toBeTruthy();
    expect(within(card(region, "Google Workspace")).getByText("Installed")).toBeTruthy();
    expect(within(card(region, "Google Workspace")).getByRole("button", { name: "Manage Google Workspace" })).toBeTruthy();
  });

  it("is hidden while searching", async () => {
    backend();
    renderWithApp(<CatalogTab view="catalog" />);
    await section();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search the catalog" }), { target: { value: "git" } });
    await waitFor(() => expect(screen.queryByRole("region", { name: "Popular MCPs" })).toBeNull());
  });

  it("Set up queues, runs the package check, then opens the review page without approving", async () => {
    let release = () => {};
    const calls = backend({ [INSTALL]: queued, [ADVISORY]: () => new Promise((resolve) => (release = () => resolve({ status: "clean", package: null, advisories: [] }))) });
    const { router } = renderWithApp(<CatalogTab view="catalog" />);
    const region = await section();
    fireEvent.click(within(card(region, "GitHub")).getByRole("button", { name: "Set up GitHub" }));
    expect(await within(card(region, "GitHub")).findByText("Checking…")).toBeTruthy();
    await waitFor(() => expect(calls.some((call) => call.key === ADVISORY)).toBe(true));
    release();
    await waitFor(() => expect(router.state.location.pathname).toContain("/skills-tools"));
    expect(calls.some((call) => call.key.includes("approve"))).toBe(false);
  });

  it("shows a failed state with the reason and lets you try again", async () => {
    const calls = backend({ [INSTALL]: new Response(JSON.stringify({ detail: { code: "x", message: "Download failed." } }), { status: 409, headers: { "Content-Type": "application/json" } }) });
    renderWithApp(<CatalogTab view="catalog" />);
    const region = await section();
    fireEvent.click(within(card(region, "GitHub")).getByRole("button", { name: "Set up GitHub" }));
    expect(await within(card(region, "GitHub")).findByRole("alert")).toBeTruthy();
    expect(within(card(region, "GitHub")).getByRole("button", { name: "Set up GitHub" }).textContent).toBe("Try again");
    expect(calls.some((call) => call.key === ADVISORY)).toBe(false);
  });

  it("stops on a malware report instead of opening the review page", async () => {
    backend({ [INSTALL]: queued, [ADVISORY]: { status: "malware", package: "x", advisories: [] } });
    const { router } = renderWithApp(<CatalogTab view="catalog" />);
    const region = await section();
    fireEvent.click(within(card(region, "GitHub")).getByRole("button", { name: "Set up GitHub" }));
    expect((await within(card(region, "GitHub")).findByRole("alert")).textContent).toContain("malware");
    expect(router.state.location.pathname).toBe("/");
  });
});
